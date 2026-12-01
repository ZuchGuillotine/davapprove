# Thurston bid coverage — December 1, 2026

This is an early-bid reference pack, separate from the approval/workflow model. It covers unincorporated Thurston and Olympia, Lacey, Tumwater, Yelm, Tenino, Rainier and Bucoda. Rochester, Grand Mound and other unincorporated communities use county routing when actual municipal and land-status probes support it. A mailing city or UGA does not establish municipal authority.

## Published fee evidence

Source URLs, dates, scope, formula parameters and caveats are in `bid-assistant/data/citations.json` and `fees.json`; the regional profile only references those records. The PDF/HTML retrieval hashes are in `THURSTON_SOURCE_AUDIT.json`.

| Authority | Integrated components | Limits |
|---|---|---|
| County | Current residential guide, exact building/review chart, technology/state charges, land-use/development review, associated mechanical/plumbing, septic health components and HCP program review | The current landing page links a chart with an older file path. Its 867 contiguous valuation rows end at $853,000; larger valuations remain unpriced. No inferred extension of an older UBC formula. Additional hourly work, water, impacts, habitat mitigation and specialist studies require scope confirmation. |
| Olympia | Building/review, small-new-home review rate, technology, staff design review, critical-area confirmation, park/transport impacts, standard water/sewer/LOTT capacity allowances | July 2026 impact publication; school district, bedrooms, downtown rates, credits, stormwater and installation remain separate. A printed building worked example conflicts with the table; the table controls this provisional calculation. |
| Lacey | July 2026 IRC/ADU fees, review, energy, whole-house mechanical/plumbing, design and minor clearing | Supersedes January schedule. Overlapping valuation endpoints with conflicting prices are unpriced. Excess valuation is prorated as printed, pending city rounding confirmation. School, utilities and other reviews remain unpriced. |
| Tumwater | Adopted R2025-018 building/review table, small-dwelling review, energy, conditional Type I site application | Income-qualified discounts are not assumed. Exactly 1,200 square feet is ambiguous in the published review bands and needs a quote. Literal published band bases retained; additions/accessory scope, impacts and utility charges require quotes. |
| Yelm | Unambiguous building bands/review, ministerial site and civil bases, critical report base, fire/transport/school impacts and water/sewer SDC allowances | $50,001–$500,000 building bands are unpriced because the web table contains conflicting/malformed entries. Site/civil bases exclude consultant and hourly charges. City HCP adoption and fee status need confirmation. |
| Tenino | Resolution 2026-02 expressly adopts the county building/review table and adds its own base; design/site/critical-area charges and initial deposits | County technology is not automatically imported into city fees. Planner technology is scoped separately. Engineering deposits are not caps; wetland review can require another deposit. |
| Rainier | Correct city authority, critical-area/prairie/engineering scope, county health and L&I routing | Official November 2025 minutes confirm Ordinance 740 changed fees. Its adopted rate exhibit was not recovered. Building/planning/engineering remain explicit quote gaps; Rainier, Oregon fees are excluded. |
| Bucoda | Town-posted scanned fee table in permit application, residential review | Effective November 12, 2024, still posted on official Files page at retrieval. Confirm no superseding rate. Planning, floodplain and engineering are separate quote gaps. |

Fees are components, not total project bids. Conditional impacts, capacity charges, design routes and deposits stay in contingency. User quotes/overrides remain supported. Septic pricing separates health components from county land-use/development review to avoid automatically charging those reviews twice. The ecological consultant range is explicitly a King/Snohomish provider's regional market proxy, not a Thurston quote; geotechnical work remains unpriced without a defensible local proposal.

## Independent agencies and habitat

Nisqually, Chehalis and Squaxin Island official sources establish starting contacts. They are not an exhaustive affected-Tribe list or a claim that each approves every off-reservation project. Federal Census current reservation, state-reservation and off-reservation trust boundaries are queried independently alongside county government-land polygons. A failed/truncated boundary probe withholds ordinary local and septic rates. Census geography is not a parcel-title determination.

Existing independent FEMA, USACE, WDFW, DNR, Ecology, DAHP and other state/federal rules remain active. Olympia and Lacey issue their own electrical permits; ordinary land in other municipalities routes to L&I. Tribal/federal or unresolved land status suppresses that assumption.

The county HCP and USFWS decision apply to eligible unincorporated projects, including UGAs. They do not automatically cover city projects. Yelm's separate HCP and Tumwater/Port Bush Prairie HCP require their own current coverage checks. Gopher, sparrow, butterfly, frog, species-screen and preferred-soil inventories flag review. Actual occupancy, species surveys, impacted habitat area and authorization remain unresolved. Published mitigation unit rates are attached, but neither parcel area nor building floor area is substituted for habitat impact. City parcels never receive the county HCP program fee automatically.

## Storage, latency and visual limits

A content-addressed county supplement keeps fees/citations out of the shared base. The manifest drives both Worker and engine availability, including FIPS 53067. Existing server caching and bounded parallel GIS queries remain in use; no permit-history documents or owner/applicant names are requested. Current GeoData services replace inactive legacy map services. The federal tribal layers avoid the state compilation timeout observed during this verification.

County zoning is not presented as a city's regulatory zone. Municipal tree, design, shoreline, habitat and critical-area requirements need project-specific review. No fixed city buffer is invented. The map shows inventory footprints with unresolved buffers; habitat/soil polygons are review areas, not confirmed construction exclusions. Geological hazards, high groundwater and unmapped constraints remain open. Existing approvals and permit reuse are outside this lightweight screen.

## Verification

- All eight jurisdiction profiles across every supported project type, independent agency citations and fee provenance.
- Exact county lookup rows, missing/out-of-range valuations, literal municipal brackets, small-home review rates, ambiguous thresholds and conditional impact/capacity costs.
- Mixed/missing city polygons, county UGA, tribal/federal land, failed/truncated federal boundary services, municipal electrical routing and septic withholding.
- Habitat failures, municipal HCP separation, trade-only scope, review-only map geometry, saved reports and private report access.
- Live public civic parcel boundaries in all seven municipalities and unincorporated Rochester; full Olympia and Rainier screens completed without unread layers in approximately 6–10 seconds during this run. These checks establish retrieval/routing, not regulatory approval.

Run `node tests/bid_assistant_thurston.test.cjs` offline and `node tests/bid_assistant_regions_live.cjs wa-thurston` for the opt-in public GIS smoke tests. The offline test is in CI. No new account, purchase or owner/applicant data is needed.
