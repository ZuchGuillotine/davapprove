from concurrent.futures import ThreadPoolExecutor

import httpx
import pytest
from fastapi.testclient import TestClient

from app import bid_screening
from app.config import Settings
from app.main import create_app


ESTIMATE = '/api/v1/bid-estimates'
REPORT = '/api/v1/bid-reports'
INPUT = {'county': 'wa-kitsap', 'parcel': '1224310', 'project': {'type': 'adu', 'bedrooms': '2'}}


@pytest.fixture
def api(tmp_path, monkeypatch):
    calls = []

    async def screen(body, full):
        calls.append((body, full))
        return {'screening': {'layers': {}}} if full else {'base': {'low': 100, 'high': 350}}

    async def auth_user(self, url, **kwargs):
        token = kwargs['headers']['Authorization']
        users = {
            'Bearer confirmed': {'id': 'account', 'email_confirmed_at': '2026-11-01'},
            'Bearer unconfirmed': {'id': 'account'},
            'Bearer anonymous': {'id': 'account', 'is_anonymous': True},
        }
        user = users.get(token)
        return httpx.Response(200 if user else 401, json=user)

    monkeypatch.setattr(bid_screening, 'run_screening', screen)
    monkeypatch.setattr(httpx.AsyncClient, 'get', auth_user)
    settings = Settings(
        mode='supabase', data_dir=tmp_path, supabase_url='https://auth.example',
        publishable_key='fixture', bid_client_ip_header='CF-Connecting-IP',
    )
    with TestClient(create_app(settings)) as client:
        yield client, calls


def test_sixth_guest_attempt_is_blocked_in_a_rolling_window(api, monkeypatch):
    client, calls = api
    now = 10_000
    monkeypatch.setattr(bid_screening.time, 'time', lambda: now)
    headers = {'CF-Connecting-IP': '203.0.113.4'}
    for offset in range(5):
        now = 10_000 + offset * 60
        response = client.post(ESTIMATE, headers=headers, json=INPUT)
        assert response.json() == {'base': {'low': 100, 'high': 350}}
        assert response.headers['Cache-Control'] == 'no-store'
    now = 13_599
    response = client.post(ESTIMATE, headers={**headers, 'X-Forwarded-For': '203.0.113.7'}, json=INPUT)
    assert response.status_code == 429
    assert response.headers['Retry-After'] == '1'
    assert len(calls) == 5
    assert client.post(ESTIMATE, headers={'CF-Connecting-IP': '203.0.113.7'}, json=INPUT).status_code == 200
    now = 13_600
    assert client.post(ESTIMATE, headers=headers, json=INPUT).status_code == 200
    assert client.post(ESTIMATE, headers=headers, json=INPUT).status_code == 429
    assert all(not full for _, full in calls)


def test_full_report_requires_confirmed_auth_and_accounts_bypass_guest_quota(api):
    client, calls = api
    for headers in ({}, {'X-Demo-User': 'alice'}, *(
        {'Authorization': f'Bearer {token}'} for token in ['bad', 'anonymous', 'unconfirmed']
    )):
        assert client.post(REPORT, headers=headers, json=INPUT).status_code == 401
    assert calls == []
    headers = {'Authorization': 'Bearer confirmed'}
    for _ in range(6):
        assert client.post(ESTIMATE, headers=headers, json=INPUT).status_code == 200
    result = client.post(REPORT, headers=headers, json=INPUT)
    assert result.json() == {'screening': {'layers': {}}}
    assert result.headers['Cache-Control'] == 'no-store'
    assert calls[-1][1] is True


def test_failed_screening_counts_as_an_attempt(api, monkeypatch):
    client, _ = api

    async def unavailable(*args):
        raise bid_screening.HTTPException(502, 'Map unavailable')

    monkeypatch.setattr(bid_screening, 'run_screening', unavailable)
    headers = {'CF-Connecting-IP': '203.0.113.4'}
    for _ in range(5):
        assert client.post(ESTIMATE, headers=headers, json=INPUT).status_code == 502
    assert client.post(ESTIMATE, headers=headers, json=INPUT).status_code == 429


def test_concurrent_attempts_cannot_overshoot_the_guest_limit(tmp_path):
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda _: bid_screening.reserve_guest_estimate(tmp_path, 'guest'), range(10)))
    assert results.count(0) == 5
    assert results.count(3600) == 5
