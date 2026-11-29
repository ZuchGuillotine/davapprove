# Davapprove distribution research

## Current direction — statewide expansion, November 28, 2026

The research page now leads with Washington statewide evidence, while retaining Kitsap, King and Skagit as featured counties. This supersedes the geographic prioritization in the November 20 baseline below. Research reach is not a claim that the product is available or legally verified statewide.

### Evidence added

- All 39 Washington counties for calendar years 2024 and 2025 from the original U.S. Census Bureau Building Permits Survey annual files. Four original files (two county and two state) are retained with retrieval dates and SHA-256 fingerprints in `research/permit-statistics/sources/` and the manifest `washington.json`.
- Each structure category and reported-only total reconciles to the independently published state files for both years. Statewide housing units authorized: 37,778 in 2024; 34,913 in 2025; calculated change −7.6%. Authorizations are not completed homes or permit-document counts.
- New fixed study name: **Davapprove Washington Housing Authorization Monitor**. The 2026 edition finds 24,255 of 34,913 authorized units (69.5%) outside the initial three focus counties. Census owns the underlying measurements; Davapprove owns the grouping/calculation, without claiming exclusivity of the idea.
- All-county comparison table, county search, permanent county anchors, 2024–2025 CSV, calculation/provenance JSON, focus-county cards and a chart of the five largest county totals. Zero values remain visible, and undefined denominator percentages are not converted to zero.
- Reported-only units are displayed beside estimates that include imputation. The statewide difference is 4,582 units; this is not an error bar, a failed-request count, or missing permit applications.
- Commerce’s March 2, 2023 housing-need projection adds statewide context, with its original date and horizon retained. No annual shortfall calculation combines it with authorizations.
- The older **Davapprove Permit Reporting Mix** remains a separate Kitsap case study with its original November 20 research date and permanent anchors. It measures a different cohort. Its original generated data is archived under `research/permit-statistics/editions/`.

### Sources read on November 28

[Census 2025 county file](https://www2.census.gov/econ/bps/County/co2025a.txt), [2024 county file](https://www2.census.gov/econ/bps/County/co2024a.txt), [2025 state file](https://www2.census.gov/econ/bps/State/st2025a.txt), [2024 state file](https://www2.census.gov/econ/bps/State/st2024a.txt), [county record layout](https://www.census.gov/construction/bps/sample/cntyasc.pdf), [state record layout](https://www.census.gov/construction/bps/sample/stateasc.pdf), [methodology](https://www.census.gov/construction/bps/methodology.html), [release notes](https://www.census.gov/construction/bps/index.html), [classification exclusions](https://www.census.gov/construction/bps/faqs/class_faq.html), [Commerce housing projections](https://www.commerce.wa.gov/washington-state-will-need-more-than-1-million-homes-in-next-20-years/), [Commerce local project review](https://www.commerce.wa.gov/growth-management/gma-topics/local-project-review/), [Clark data/report directory](https://clark.wa.gov/community-development/data-and-reports), [Spokane County report directory](https://www.spokanecounty.gov/2375/Reports-Ordinances), and [Skagit planning](https://www.skagitcountywa.gov/services/planning-and-building/).

The old Skagit historical-report URL redirected to the new planning site. We do not infer current review times from its indexed legacy text. Clark’s directory links a rolling review-time measure; numerical dashboard data was not extracted. No individual permit details or applicant/owner names were requested. County statistical geography includes cities; county-government permitting authority is narrower.

### Statewide keyword expansion

Live web searches on November 28; results were combined by the search provider within batches. These are discovery observations, not verified Google ranks, keyword volumes or difficulty estimates.

| Queries searched | Observed sources/results | Editorial use |
| --- | --- | --- |
| Washington state building permit statistics county 2025 data; Washington housing permits by county 2025 statistics | Census, UW WCRER, [Statnorth](https://statnorth.us/housing/building-permits/wa), [Home Value Trail](https://homevaluetrail.com/state/washington/2025/), [Buildstats](https://buildstats.com/data/washington) | Primary page cluster: statewide totals, county comparison, annual changes. Competitor definitions differ; all numerical evidence here comes from Census, not these aggregators. |
| Washington permit processing times statistics Spokane Clark county 2026; Washington permit timeline statistics 2026 | Clark official reporting, Commerce program, historical APA material, and unrelated permit topics | Distinguish housing volume from review speed. Do not republish old surveys as current benchmarks. Qualify “permit” with residential/building to reduce unrelated intent. |
| Washington land feasibility study permit cost statistics statewide; Washington land development feasibility checklist | Mixed relevance, unrelated large-project feasibility reports, local land-buying video material | Future state-level educational guide with county-specific follow-through; no invented statewide cost average or measured demand claim. |

Further headings to test after product positioning is settled: “Which Washington counties are adding housing?”, “Why do permit statistics differ?”, “What must I check before buying buildable land in Washington?” These are editorial hypotheses, not independently measured phrases. Ahrefs/Trends remain optional; no traffic or backlink result is claimed.

### Content and expansion priorities

Keep one permanent `/permit-statistics/` hub. Use substantial county sections before creating separate county pages. New guides should cite statistic anchors and feed new verified evidence into the same change. The statewide distribution plan can address builders/designers across Washington even while beta screening remains limited.

Next research: a consistently defined review-time audit across urban and rural jurisdictions; fee scenarios with fixed scope across counties and cities; consented beta preparation-time studies. Census authorization volume alone must not decide rollout: assess source accessibility, jurisdictional complexity, beta demand and validation effort separately. Keep adopted requirements, proposed workflows and agency-confirmation questions distinct.

Rebuild using `python3 scripts/build_permit_statistics.py`; this calls `scripts/washington_permit_research.py`. The rebuild is offline. Updating source files requires deliberate review and a matching manifest fingerprint; schema changes, missing/duplicated counties or state reconciliation failures stop the build. Retain historical snapshots before replacing them. The noindex draft status and source-link policy are unchanged; nothing was deployed or sent.

### Validation of the statewide update

Four automated tests pass: calculation/provenance/link checks, statewide totals and denominator handling, source-change detection, and missing/duplicate-county rejection. All county category totals and reported-only counts reconcile with the state files for both years. Browser checks passed at the existing narrow viewport (396px) and a temporary desktop viewport (1280px): county search, no-match status, Clear, navigation, county cards and contained horizontal table scrolling. The viewport override was reset and the existing preview refreshed. No full application build was rerun for this static-content-only update; the historical build limitation below remains distinct.

## November 20 baseline (historical)

Research date: November 20, 2026 (America/Los_Angeles). Status: unpublished foundation; product line, domain and social accounts remain undecided. Applies the supplied black-hole-seo strategy to Davapprove; its InfiniOffice names, automation URL and repository instructions do not apply here.

## Positioning and page

Audience hypothesis: small residential builders, architects/designers and prospective land buyers preparing early bids in Washington. Lead with questions about parcel feasibility, cost scope and permit reporting, without promising automated approval or quantified savings. Kitsap is the first evidence cohort; King and Skagit are expansion priorities, not interchangeable jurisdictions.

Permanent intended route: `/permit-statistics/`. H1/title contain the edition year; URL does not. The static, readable-without-JavaScript draft is in `web/public/permit-statistics/index.html`, with CSV and JSON downloads. It ships with `noindex, nofollow`; no domain, canonical URL or sitemap has been invented. The application footer links to the page. Nothing was deployed or sent to anyone.

Study name: **Davapprove Permit Reporting Mix**. The first calculation groups two categories in the county table, with full attribution to Kitsap for the counts. This is original working, not a claim that nobody has ever computed the same statistic. Stronger differentiated research is still needed before outreach.

## Search observations

Method: live web searches on November 20, 2026 using the literal queries below. Queries were searched in batches; the provider combined results. These are observed result examples, not certified Google positions, a complete top ten, search-volume estimates or keyword-difficulty scores. Smaller sites appearing is an opportunity signal, not proof that ranking will be easy. No Ahrefs, Google Trends or Search Console data was used. Priorities are editorial judgments based on audience fit and evidence availability.

| Query searched | Observed result examples in the query batch | Intent and decision |
| --- | --- | --- |
| Kitsap County building permit statistics processing time | [County statistics](https://kitsap.gov/dcd/Pages/DeptStats.aspx), [Igni](https://igni.pro/states/washington/kitsap-county), [Contractor Records](https://contractorrecords.com/kitsap-county/) | High priority: evidence page, explain denominator and clock. Specialists already compete; do not repeat their numbers. |
| Washington building permit statistics 2026 | [PermitBase](https://permitbase.app/washington/building-activity/), [UW housing report](https://wcrer.be.uw.edu/wp-content/uploads/sites/60/2026/05/Washington-Housing-Market-Report-Q1-2026.pdf) | High priority umbrella; distinguish units authorized from permit decisions. Current draft is Kitsap-first, not statewide coverage. |
| Kitsap County site feasibility study cost | County documents and unrelated utility feasibility results | Medium priority; ambiguous intent. Add residential/land-purchase qualifiers; avoid utility-study costs. |
| King County permit review time data benchmarks | [King dashboard](https://kingcounty.gov/en/dept/local-services/certificates-permits-licenses/permits/permits-inspections-codes-buildings-land-use/permit-forms-application-materials/reports/permit-times-dashboard), [Seattle performance](https://www.seattle.gov/construction-and-inspections/about-us/construction-permit-performance) | High priority next research; keep city and unincorporated county separate. |
| "land development statistics" Washington | ArcGIS viewer and irrelevant Idaho/public-health material | Low priority exact phrase: weak audience match in observed results. |
| "Kitsap" "feasibility study" cost land | [Studio Kamppari FAQ](https://studiokamppari.squarespace.com/faq), trails and utility studies | Medium priority scoped cost guide; one provider’s offer is not a regional average. |
| "Skagit" "permit" "statistics" | [MMCG](https://mmcganalytics.com/washington/skagit-county/), [Local Factbook](https://localfactbook.com/states/washington/counties/skagit), [Preview Skagit](https://previewskagit.com/skagit-county-real-estate/skagit-new-construction-permits-buyers/) | Medium priority expansion; primary Census files must be read before reuse. |
| "permit statistics 2026" Washington | [Contractor Records Everett](https://contractorrecords.com/everett/permit-statistics), international permit pages | Medium priority; prefer geography and permit category in headings. |
| "land feasibility" "benchmarks" | Malaysian feasibility software and overseas planning reports | Low priority; no dependable local benchmark surfaced. |
| "how many" "builders" "feasibility software" | No useful adoption measurement surfaced in combined results | Defer; never manufacture adoption percentages. |
| "Kitsap" "ADU" "permit cost" | [State Data Index](https://statedataindex.com/building-permits/adu-construction/washington/kitsap), [Port Orchard program coverage](https://citizenportal.ai/articles/6212348/Port-Orchard/Kitsap-County/Washington/Port-Orchard-launches-preapproved-ADU-plans-600squarefoot-option-shows-571924-baseline-permit-cost), [Alliance Permitting](https://alliancepermitting.com/guides/washington/poulsbo-building-permit) | High buyer intent, later article. Validate official city/county schedules and project assumptions; third-party totals are not evidence. |

Additional discovery searches sought the original Commerce report and Kitsap reported counts; they are source research, not keyword opportunities. Search suggestions below have **not** been independently researched as exact phrases: “is my land buildable in Kitsap County”, “septic approval before building permit”, “wetland study cost Kitsap County”, “land feasibility checklist Washington”, “building permit fees vs impact fees Washington”.

Question headings used now: What types of permits are included in Kitsap’s reported decisions? How many permit decisions does Kitsap’s annual report count? How long does it take to get a permit in Kitsap County? Where can I find local permit timeline data? What does a land feasibility study cost in Washington? These are editorial formulations of observed intents, not measured query volumes.

## Evidence decisions and open issues

- Original county PDF was opened, downloaded and visually checked. Snapshot: `research/permit-statistics/kitsap-2025-source.pdf`; SHA-256 is included in the generated JSON. Transcription retains all five categories; counts sum to 46 decisions and 41 exceeding deadlines.
- [News coverage](https://westsoundnews.com/state-report-kitsap-county-missed-permit-deadlines-on-40-of-46-decisions-in-2025/) and [BIAW](https://www.biaw.com/news/new-state-permitting-report-reveals-faster-reviews-but-challenges-remain) describe 40 exceeding deadlines. The current county PDF shows 41, including 7 construction-permit decisions. Do not resolve the version discrepancy by silently changing the PDF. We use the dated county snapshot and avoid a headline delay percentage. Confirm the difference before outreach.
- The PDF labels 570 total average days “without pauses” and 405 “with pauses”; rows have the same apparent inversion. No duration or pause-share finding is published. Ask DCD to confirm labels and cohort definitions before adding one; no message has been sent.
- Preserve the county’s favorable context about newer-process projects meeting timelines. No independent verification of that statement is claimed.
- [Commerce’s original report directory](https://www.commerce.wa.gov/growth-management/gma-topics/local-project-review/) was opened. Its linked Box PDF was not successfully read; statewide numerical claims from secondary coverage are excluded. Seattle’s performance page returned 403; no attempt was made to bypass it. King’s landing page was read, but embedded numerical data was not extracted.
- [Bremerton’s official page](https://www.bremertonwa.gov/310/Permit-Statistics) reports corrections to prior reports. A downloaded edition must retain its retrieval date and fingerprint. Never compare revised and unrevised series silently.
- No applicant, owner, beta-customer or private project data is part of this research. No approval model, legal rule, fee pack or numeric screening rule was changed.

## Content loop and research queue

1. **Reading a permit timeline before bidding.** Explain start/stop events, mean vs median, completed-only selection and legacy projects. Cite `/permit-statistics/#kitsap-multifamily-subdivision-share`. Before writing a full SEO guide, inspect the top ten pages and available relevant videos, plus public questions; do not claim that sweep has already been completed.
2. **What an early feasibility budget includes.** Separate permit fees, studies, impact charges and utilities. Fix hypothetical project assumptions before comparing schedules; attach jurisdiction, effective dates, exclusions and applicability. Feed only verified figures back into the permanent page in the same change.
3. **Reporting comparability audit.** Pre-register a rubric: cohort dates, geographic authority, permit types, clock start/end, pause treatment, denominator, revision policy and downloadable aggregate data. Score Kitsap/King/Skagit official publications against the same rubric. Missing/inaccessible stays unknown, not absent. Publish the rubric and source captures before any score claim.
4. **Consented beta assessment study.** Fix task and timing definitions in advance, separate professional experience and case difficulty, retain failures, publish n and collection dates. Do not infer avoided rework or project savings from preparation-time measurements.

Use relevant articles to quote the fixed study name and link to a permanent statistic anchor. Do not turn every keyword into a thin page. No article traffic, backlinks or AI citations exist for this unpublished draft.

## Publication and maintenance

Before launch: choose the domain and final public brand; recheck source issues; preserve `/permit-statistics/`; add canonical/og:url and sitemap URLs on that domain; review headline scope; remove the draft label and noindex only when ready to publish; verify public route response, footer navigation, downloads and mobile layout. Publish only claims supported by the retained evidence. Retain ordinary Article metadata; do not claim review stars, proprietary source data, guaranteed rich results or AI inclusion.

Outbound policy: source attribution in the sentence plus clickable `rel="nofollow"` links, following the supplied strategy’s default. Do not promise that nofollow guarantees preservation of ranking credit or prevents crawlers from following a URL. Verification is the reason to link.

Quarterly editorial task: rerun the calculation, check original source versions and dates, document revisions and update the log. January: review and update edition year only after checking the sources; never change the route or imply the underlying period became current. Keep retired anchors with a retirement explanation so citations do not break. Archive old data snapshots when replacing them. This is a maintenance plan, not a scheduled automation.

Outreach starts after a few useful articles cite the page and the original finding is strong enough. Potential audiences: local housing/development reporters, building associations, architect newsletters and people already citing the official reports. Lead with one attributed finding, anchor, method and limits; establish a real contact address first. Do not pitch the preliminary mix calculation as proof of permitting failure. No outreach is authorized by this plan alone.

Measure referring domains to this route, independent mentions of the exact study name, and dated AI-answer checks for the question headings. Record prompt/model/date/source attribution; distinguish mentions from links. Use Search Console after domain ownership is established. Visits are secondary.

## Optional tools

Ahrefs would help compare referring domains, competitor citation patterns and keyword variants once a domain/positioning is chosen. Google Trends could help compare broader terminology and seasonality; county-level phrases may be too sparse. Neither is required for the foundation delivered here. A connected browser is most valuable for a future location-consistent Google results check and dashboard inspection. Do not confuse tool estimates with market size.

## Rebuild

`python3 scripts/build_permit_statistics.py` regenerates HTML, CSV and JSON. Edit the source JSON and generator, not generated files. `python3 tests/permit_statistics_test.py` validates calculations, provenance and link structure. `cd web && npm run build` includes the generated static route in the existing application build. This research is separate from the permit dependency report and bid rule packs.

## Verification of this change

The calculation/provenance/link checks passed, and the static page returned HTTP 200. Desktop browser inspection confirmed the rendered page and its content. Responsive styles are implemented; a separate mobile-viewport check has not been completed. The application build completed its asset-copy and TypeScript phases, then remained in Vite transformation without completing during the roughly six-minute check window; it was stopped. A completed full application bundle is not verified. The research route itself was served and checked independently. No production deployment, domain registration, social account creation, outreach or background schedule was performed.

## Public research release — November 28, 2026

The current public bundle has a Research & Updates landing page, shared public navigation and the statewide statistics report. It is deployed independently from the beta application; see [public-site operations](../public-site/README.md). This supersedes the earlier draft-only deployment guidance for this explicit public bundle. The underlying `web/public/permit-statistics/` artifact remains a local noindex draft; use the public builder for release.

Canonical paths are `/research/` and `/permit-statistics/`, initially on the dedicated research Workers hostname. Rebuild canonicals and sitemap and redirect the temporary hostname when a brand domain is chosen. No fabricated articles or empty county SEO pages are published.

The [private editorial queue](../editorial/code-updates/README.md) accepts reviewed regulatory evidence, deduplicates intake and retains revisions. It generates internal article briefs and distribution outlines, with publication disabled. It does not yet receive an automated monitoring feed. Public updates must retain authority, legal status, effective date, geographic scope, applicability trigger, uncertainty and primary-source links; related statistics cite stable report anchors. Product releases remain separate.
