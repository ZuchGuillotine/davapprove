# Snohomish bidding coverage — November 28, 2026

This is an early-bid source pack, not an approval model. It uses public parcel geometry and situs, municipal boundaries and screening inventories. It does not load permit documents, owners or applicants, or decide whether old approvals can be reused.

## Coverage

All twenty incorporated municipalities route to their own authority. County rates apply only to a resolved unincorporated parcel with ordinary local land jurisdiction. Mailing cities and urban-growth areas are not municipal boundaries. Bothell uses the same city records in the King and Snohomish packs.

The county and eleven cities have transcribed residential building calculations: Everett, Marysville, Lynnwood, Mukilteo, Mill Creek, Mountlake Terrace, Arlington, Monroe, Snohomish, Stanwood and Bothell. Planning/site components are separately priced where verified. Edmonds and Lake Stevens have source-backed local checks but unresolved building calculations, as described below. Brier, Darrington, Gold Bar, Granite Falls, Index, Sultan and Woodway are authority-routing entries with explicit quote gaps; their municipal ordinances and fees still need research.

Published fees are components, not total project costs. Entered construction value is a proxy for agency-assessed valuation. The agency may use ICC valuation, regional modifiers or the higher of submitted and calculated value. Impact credits, dwelling classifications, school/fire/utility service territories and prior payments are not resolved. User overrides retain the source and can replace allowances or fill quote gaps.

## Local rules that can change a bid

| Authority | Specific follow-up retained in the assessment |
| --- | --- |
| County | Designated-farmland dwelling setbacks under SCC 30.32B.130; forest-resource siting; county critical areas; watershed-specific water availability. Agricultural proximity-notification zones are **not** construction buffers. |
| Everett | Current Title 19, constrained residential zones and neighborhood standards; current city zoning map rather than older zoning labels. Separate planning review. |
| Marysville | Middle-housing exceptions, critical-area/urban-separator limitations and secondary emergency access in affected NR4.5 areas. |
| Lynnwood | Adopted Title 8, administrator clarifications for units/ADUs/design, and current critical-area and tree/landscape requirements. |
| Edmonds | North Edmonds Earth Subsidence and Landslide Hazard Area, special geotechnical peer review/deposits, tree and design review. Applicability is a question, not a positive map finding. |
| Lake Stevens | Critical-area buffers plus applicable building setbacks; shoreline-specific critical-area provisions. |
| Mukilteo | Critical-area update, bluff/slope and shoreline investigation; fee schedule's separate Good Construction valuation adjustment. |
| Mill Creek | Design Review Board routing, deposits against actual hourly work, separate civil review and inspection. |
| Mountlake Terrace | Updated regulatory zoning map and zone-specific housing/park/mixed-use provisions; separate city electrical permit. |
| Arlington | Adopted residential sprinkler checklist, including new dwellings and conditional addition/ADU triggers and exceptions; fire-flow/access and water-service implications. |
| Monroe | Downtown permit-fee waiver expired August 2, 2026; no obsolete discount. City site review and external fire-district scope remain separate. |
| Snohomish city | New-construction and exterior/site design review, including Historic District Design Review Board routing. |
| Stanwood | Architectural standards, floodplain and dike/drainage district coordination. |
| Bothell | Current city zoning and Ecology-approved shoreline/critical-area amendments; shared schedule across the county boundary. |

Each follow-up is stored in the jurisdiction profile with citations, applicability trigger, confidence level and documented/confirmation basis. It is not an assertion that every listed local review applies to the parcel. Sources retain review date, early-bid stage and null approved-design revision. No fixed buffer is generated from these checks.

## Fee transcription decisions

- County: use SCC 30.86.400 and the currently published residential bulletin (August 18, 2026), including new R-3 mechanical/plumbing inspection allowance. County ADU/addition/accessory building calculation remains quote-needed because the combined new-home scope is not interchangeable.
- Everett: use the **2026** residential schedule, not the older PDF returned by similar search links. Building review and planning percentage are separate.
- Lynnwood: use the **2026 code column** for valuation rates. Supporting older handout is used only for its technology-fee provision.
- Mukilteo: downloaded schedule is Resolution **2026-08**, effective **October 12, 2026**, replacing the older April search result.
- Mountlake Terrace: downloaded schedule is effective **June 1, 2026** and uses **$218/hour**, not the older $200/hour table.
- Mill Creek: excess-valuation rates are **percentages**, not dollars per thousand. Initial Design Review Board deposit is a conditional allowance, not a price ceiling.
- Arlington: Resolution **2026-007** contains a building table whose column still says 2024. Preserve the adopted document's printed rates; do not invent inflation adjustments.
- Monroe: use Schedule A effective **July 1, 2026**. The printed `$5000,001` lower-bound typo is interpreted as `$500,001` from the preceding band and explicit first-$500,000 formula. Other published bases are preserved.
- Several city tables contain discontinuous printed bases. Preserve source values and identify the need for city confirmation rather than silently smoothing the table.
- Edmonds: the current city-linked guide's cover still says **draft**. Building totals remain **quote needed** until the adopted schedule is confirmed. The guide is a research lead, not proof of enactment.
- Lake Stevens: Resolution **2026-02** has inconsistent first-dollar thresholds/bases in Table 1A. Building and percentage-based trade totals remain **quote needed** pending a city calculation. Published site-plan and shoreline alternatives are included conditionally.
- Health: the live Health Department fee webpage provides septic review and permit amounts. The downloaded BOH26-03 proposal was marked draft; it was not used as an adopted schedule.
- Ecological consultant: Everett-based Wetlands & Wildlife publishes **$210/hour** and explicitly serves Snohomish. **12–30 hours** is an editable workflow assumption, producing **$2,520–$6,300**, not the provider's estimate for this parcel. Geotechnical work remains quote-needed; no unsupported fixed local report price was added.

Full fee formulas, URLs and assumptions are in `bid-assistant/data/fees.json`; code/source excerpts and review dates are in `citations.json`. The source manifest below records hashes for the downloaded official PDFs, including the excluded draft. It allows a later reviewer to detect changed content behind stable URLs without putting bulk permit documents into the bidding path.

## Maps, agencies and limits

The county's ArcGIS hosted services provide parcel ID/situs and municipal boundaries; county zoning is discarded for incorporated or unresolved locations. Wetland/stream and shoreline inventory footprints feed the existing provisional map. Landslide susceptibility uses a lightweight attribute probe because its county-wide multipolygon can be large; it creates a geotechnical follow-up but not an invented polygon or precise slope exclusion. Agricultural proximity, UGA and dike/drainage polygons are also attribute checks, not no-build areas.

Tulalip's reservation boundary supplements the statewide reservation/trust compilation. Tulalip, Stillaguamish and Sauk-Suiattle contacts supplement independent Corps, FEMA/floodplain, Ecology, WDFW, DNR, DAHP, highway and electrical checks. These are starting contacts, not a complete affected-Tribe determination or automatic tribal permits. Unknown/truncated municipal or reservation requests withhold ordinary local prices; tribal/uncertain sewage authority withholds county septic pricing. Off-reservation treaty interests still require lead-agency and tribal confirmation.

Everett, Marysville, Lynnwood and Mountlake Terrace route electrical work to the city under L&I's published list. Other ordinary local locations route to L&I. Dike/drainage district hits require separate scope confirmation even inside a city. Stillaguamish water restrictions are flagged as a watershed question; no county-wide water-right conclusion is made.

All regional maps remain **Early bid — buffers and layout unconfirmed**. County inventories do not resolve municipal parcel zoning, recorded plats/easements, legal lot status, rated wetland/stream edges, historic district boundaries, geotechnical setbacks or permit reuse. No absence of map features is reported as clearance.

## Storage and latency

The existing content-addressed county bundles remain the retrieval unit. Common state/federal sources stay shared; only the selected county supplement loads. Bothell records are shared across King and Snohomish rather than copied into conflicting schedules. Local ordinance checks are data, validated at build time, not hard-coded city branches in the evaluator. No migration, new database or live code/PDF scraping is needed on a bid request.

GIS queries request allowlisted public fields and use bounded concurrency/timeouts. A live Everett civic parcel completed the full 17-layer screen in approximately four seconds during verification; this is an observation, not a service guarantee. Municipal routing probes completed in under one second each in that run. Failed/truncated sources remain unknown.

## Verification

- `node bid-assistant/build.js` and `--check` validate sources, fee formulas, local-check references/triggers and generated bundles.
- `node tests/bid_assistant_snohomish.test.cjs` covers every project type and municipality, unknown/split/tribal routing, city-vs-county zoning, UGA behavior, agricultural-notice geometry exclusion, dike failures, city electrical authority, source-backed prices, conditional impacts, local ordinance checks and retained independent agencies.
- Existing engine, geometry and regional tests remain required.
- `node tests/bid_assistant_regions_live.cjs wa-snohomish` checks public civic parcel routing using ID, situs and city names only.
- Worker tests check authenticated metadata/coverage and source-preserving calculations; frontend tests and production build check integration.

Release state: implementation prepared in an isolated checkout to preserve newer uncommitted desktop work. This change does not by itself establish deployment to the live site.
