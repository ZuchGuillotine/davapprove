"""Public read-only MCP access to Davapprove's permitting cost screen."""

import asyncio
import json
from typing import Annotated, Any, Literal

from fastapi import HTTPException
from mcp.server.mcpserver import Context, MCPServer
from mcp.server.transport_security import TransportSecuritySettings
from mcp_types import CallToolResult, TextContent, ToolAnnotations
from pydantic import BaseModel, ConfigDict, Field

from . import bid_screening
from .config import Settings


class PropertyLocation(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)

    address: str | None = Field(default=None, min_length=3, max_length=160,
                                description='Property street address. Put the city and state in their own fields if known.')
    parcel_number: str | None = Field(default=None, min_length=1, max_length=40, pattern=r'^[A-Za-z0-9 -]+$',
                                     description='Parcel or assessor account number. Include county when known.')
    city: str | None = Field(default=None, min_length=1, max_length=80, description='City or locality the user gave.')
    county: str | None = Field(default=None, min_length=1, max_length=80,
                               description='County if known. Use wa-kitsap, wa-king or wa-skagit for a returned candidate.')
    state: str | None = Field(default=None, min_length=2, max_length=40)
    no_parcel_yet: bool = Field(default=False, description='True if the user wants a preview without a specific property.')
    jurisdiction_type: Literal['unincorporated'] | None = Field(
        default=None, description='Set only if the user wants an unincorporated-county scenario or knows the site is outside city limits.'
    )


ProjectType = Literal['adu', 'detached_adu', 'attached_adu', 'adu_conversion', 'remodel', 'interior_remodel',
                      'addition', 'new_home', 'garage_or_shop', 'rebuild', 'other']
Area = Annotated[float, Field(gt=0, le=1_000_000, allow_inf_nan=False)]
Quantity = Annotated[float, Field(ge=0, le=10_000_000, allow_inf_nan=False)]
Valuation = Annotated[float, Field(gt=0, le=1_000_000_000, allow_inf_nan=False)]


class ProjectScope(BaseModel):
    model_config = ConfigDict(extra='forbid')

    type: ProjectType | None = Field(
        default=None, description='Use adu or remodel if the subtype is unclear. A backyard cottage in a separate new building is detached_adu.'
    )
    new_sqft: Area | Literal['unknown'] | None = Field(
        default=None, description='Approximate floor area of new construction in square feet. Use unknown only if the user does not know.'
    )
    construction_value: Valuation | Literal['unknown'] | None = Field(
        default=None, description='Estimated permit/construction valuation in USD. Use unknown if the user has no estimate.'
    )
    wastewater: Literal['sewer', 'septic_existing', 'septic_new', 'unknown'] | None = Field(
        default=None, description='Existing or proposed sewer/septic service, if known.'
    )
    water: Literal['public', 'well_existing', 'well_new', 'unknown'] | None = None
    bedrooms: Annotated[int, Field(ge=0, le=100)] | Literal['unknown'] | None = None
    hard_surface_sqft: Quantity | Literal['unknown'] | None = None
    disturbance_sqft: Quantity | Literal['unknown'] | None = None
    grading_cy: Quantity | Literal['unknown'] | None = None


class FollowUp(BaseModel):
    field: str
    prompt: str
    why: str
    if_unknown: str


class MoneyRange(BaseModel):
    low: float
    high: float


class EstimateTotals(BaseModel):
    base: MoneyRange | None
    contingent: MoneyRange | None
    by_kind: dict[str, dict[str, MoneyRange]]
    basis: Literal['planning_allowance', 'historical_allowance']


class EstimateResult(BaseModel):
    status: Literal['needs_input', 'choose_parcel', 'parcel_lookup_incomplete', 'outside_coverage',
                    'scope_not_priced', 'jurisdiction_preview', 'partial_estimate', 'estimate',
                    'temporarily_unavailable', 'rate_limited']
    summary: str
    next_questions: list[FollowUp]
    candidates: list[dict[str, str]] | None = None
    jurisdiction: dict[str, str] | None = None
    property: dict[str, str | None] | None = None
    reference: dict[str, Any] | None = None
    currency: Literal['USD'] | None = None
    totals: EstimateTotals | None = None
    items: list[dict[str, Any]] | None = None
    findings: list[dict[str, Any]] | None = None
    sources: list[dict[str, Any]] | None = None
    assumptions: list[dict[str, Any]] | None = None
    reported_scope: dict[str, Any] | None = None
    coverage: dict[str, Any] | None = None
    retry_after_seconds: int | None = None


def permit_mcp_app(settings: Settings, slots: asyncio.Semaphore):
    server = MCPServer(
        'Davapprove',
        instructions=(
            'Use the Davapprove estimate tool for residential permit budgets in supported Washington jurisdictions. '
            'Pass details already given by the user and ask only the returned question that matters most. '
            'Resend prior scope and location with new answers. State the priced subtotal, potential extras and '
            'unpriced items separately. Cite the links provided and distinguish reported inputs, assumptions, '
            'mapped jurisdiction and agency confirmation. A partial estimate is useful even when the user cannot answer.'
        ),
    )

    @server.tool(
        title='Estimate permitting costs',
        description=(
            'Estimate published permit fees and identify potential review, utility and study costs for a backyard cottage '
            '(ADU), home addition, garage, rebuild or new home in Kitsap, King or Skagit County, Washington. '
            'Can start from an address, parcel number or city/county and partial project details. '
            'Returns targeted questions, parcel choices, or cited planning estimates with unpriced costs and map gaps. '
            'For a vague remodel or ADU, pass the broad type to get a scope question. If the user has no parcel yet, '
            'request a jurisdiction preview. Reuse the location and project the homeowner has already described.'
        ),
        annotations=ToolAnnotations(read_only_hint=True, destructive_hint=False, open_world_hint=True),
    )
    async def estimate_permitting_costs(
        ctx: Context, location: PropertyLocation | None = None, project: ProjectScope | None = None,
    ) -> Annotated[CallToolResult, EstimateResult]:
        address_present = location and (location.address or location.parcel_number)
        does_lookup = address_present and project and project.new_sqft is not None and project.type in {
            'detached_adu', 'addition', 'new_home', 'garage_or_shop', 'rebuild',
        }
        try:
            await asyncio.wait_for(slots.acquire(), timeout=1)
        except TimeoutError:
            result = EstimateResult(status='temporarily_unavailable',
                                    summary='Estimate screening is busy. Please try again shortly.', next_questions=[])
        else:
            try:
                if does_lookup:
                    request = ctx.request_context.request
                    visitor = bid_screening.guest_key(request, settings.bid_client_ip_header)
                    retry_after = await asyncio.to_thread(bid_screening.reserve_guest_estimate, settings.data_dir, visitor)
                    if retry_after:
                        raise HTTPException(429, 'The guest estimate limit was reached. Please try again later.',
                                            headers={'Retry-After': str(retry_after)})
                payload = {
                    'location': location.model_dump(exclude_none=True) if location else {},
                    'project': project.model_dump(exclude_none=True) if project else {},
                }
                result = EstimateResult.model_validate(await bid_screening.run_bid_script(json.dumps(payload).encode(), 'mcp'))
            except HTTPException as exc:
                result = EstimateResult(
                    status='rate_limited' if exc.status_code == 429 else 'temporarily_unavailable',
                    summary=exc.detail, next_questions=[],
                    retry_after_seconds=int(exc.headers['Retry-After']) if exc.headers else None,
                )
            finally:
                slots.release()
        return CallToolResult(
            content=[TextContent(type='text', text=result.summary)],
            structured_content=result.model_dump(exclude_none=True),
        )

    return server.streamable_http_app(
        stateless_http=True, json_response=True, max_request_body_size=16 * 1024,
        transport_security=TransportSecuritySettings(
            allowed_hosts=['localhost', 'localhost:*', '127.0.0.1', '127.0.0.1:*', *(
                host.strip() for host in settings.mcp_hosts.split(',') if host.strip()
            )],
            allowed_origins=[origin.strip() for origin in settings.cors_origins.split(',') if origin.strip()],
        ),
    )
