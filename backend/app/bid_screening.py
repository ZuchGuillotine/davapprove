import asyncio
import hashlib
import ipaddress
import json
import math
import sqlite3
import time
from contextlib import closing
from pathlib import Path
from typing import Literal

from fastapi import HTTPException, Request
from pydantic import BaseModel, Field, model_validator


GUEST_ESTIMATE_LIMIT = 5
ESTIMATE_WINDOW_SECONDS = 3600
BID_SCRIPT = Path(__file__).resolve().parents[2] / 'bid-assistant' / 'api-screening.cjs'


class MapPoint(BaseModel):
    longitude: float = Field(ge=-180, le=180)
    latitude: float = Field(ge=-90, le=90)


class BidScreeningInput(BaseModel):
    county: Literal['wa-kitsap', 'wa-king', 'wa-skagit']
    parcel: str | None = Field(default=None, min_length=1, max_length=40, pattern=r'^[A-Za-z0-9-]+$')
    point: MapPoint | None = None
    project: dict[str, str | bool] = Field(max_length=40)

    @model_validator(mode='after')
    def validate_selection(self):
        if (self.parcel is None) == (self.point is None):
            raise ValueError('Select one parcel or map point.')
        if any(len(key) > 40 or (isinstance(value, str) and len(value) > 80) for key, value in self.project.items()):
            raise ValueError('Project details exceed allowed length.')
        return self


def guest_key(request: Request, trusted_header: str) -> str:
    # Use a forwarding header only when the origin is private and its ingress overwrites it.
    address = request.headers.get(trusted_header) if trusted_header else request.client and request.client.host
    if not address and trusted_header:
        raise HTTPException(503, 'Estimate screening is temporarily unavailable.')
    try:
        ip = ipaddress.ip_address(address)
        if isinstance(ip, ipaddress.IPv6Address):
            address = str(ip.ipv4_mapped or ipaddress.ip_network((ip, 64), strict=False))
        else:
            address = str(ip)
    except ValueError:
        if trusted_header:
            raise HTTPException(503, 'Estimate screening is temporarily unavailable.')
        address = 'local'
    return hashlib.sha256(address.encode()).hexdigest()


def reserve_guest_estimate(data_dir: Path, visitor: str) -> int:
    """Reserve an attempt atomically, or return the retry delay in seconds."""
    data_dir.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(data_dir / 'bid-estimate-limits.sqlite3')) as db, db:
        db.execute('CREATE TABLE IF NOT EXISTS attempts (visitor TEXT NOT NULL, requested_at REAL NOT NULL)')
        db.execute('CREATE INDEX IF NOT EXISTS attempts_time ON attempts (requested_at)')
        db.execute('CREATE INDEX IF NOT EXISTS attempts_visitor_time ON attempts (visitor, requested_at)')
        db.execute('BEGIN IMMEDIATE')
        now = time.time()
        db.execute('DELETE FROM attempts WHERE requested_at <= ?', (now - ESTIMATE_WINDOW_SECONDS,))
        count, oldest = db.execute(
            'SELECT count(*), min(requested_at) FROM attempts WHERE visitor = ?', (visitor,)
        ).fetchone()
        if count >= GUEST_ESTIMATE_LIMIT:
            return max(1, math.ceil(oldest + ESTIMATE_WINDOW_SECONDS - now))
        db.execute('INSERT INTO attempts VALUES (?, ?)', (visitor, now))
        return 0


async def run_screening(body: BidScreeningInput, full: bool) -> dict:
    return await run_bid_script(body.model_dump_json().encode(), 'report' if full else 'estimate')


async def run_bid_script(payload: bytes, mode: Literal['report', 'estimate', 'mcp']) -> dict:
    try:
        process = await asyncio.create_subprocess_exec(
            'node', str(BID_SCRIPT), mode,
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
        )
    except OSError as exc:
        raise HTTPException(503, 'Estimate screening is temporarily unavailable.') from exc
    try:
        output, _ = await asyncio.wait_for(process.communicate(payload), timeout=85)
    except (TimeoutError, asyncio.CancelledError) as exc:
        if process.returncode is None:
            process.kill()
        await process.wait()
        if isinstance(exc, asyncio.CancelledError):
            raise
        raise HTTPException(504, 'Map sources are taking too long. Please try again.') from exc
    if process.returncode == 2:
        raise HTTPException(404, 'No tax parcel was found. Check the address or select a point inside the parcel.')
    if process.returncode != 0:
        raise HTTPException(502, 'Could not complete the screening. Check the parcel and try again.')
    return json.loads(output)
