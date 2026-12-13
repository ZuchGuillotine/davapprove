# Yakima, Whatcom and Benton coverage audit

Research and implementation checked December 13, 2026. This adds three county jurisdictions and all 26 incorporated municipalities (29 profiles), bringing address-first screening to nine counties. It is early bid screening, not an approval decision or complete permit estimate. Prices and citations retain their jurisdiction, source, retrieval date, review date and early-bid stage; no approved design revision is claimed.

## Fee coverage by jurisdiction

“Calculated” means a verified building/review component at the entered valuation, not the whole cost of developing a lot. Impact fees, utility connection charges, civil engineering, special reviews and professional work remain separate. Conditional charges are contingencies. User overrides remain available. A missing price is a quote gap, never a zero-cost approval.

| County | Jurisdiction | Building fee coverage | Official source |
| --- | --- | --- | --- |
| Yakima | Unincorporated county | Calculated building + review component | [Source](https://www.yakimacounty.us/DocumentCenter/View/45108/Building-and-Fire-Fees-2026-Schedule--Effective-4126) |
| Yakima | Yakima | Calculated building + review component | [Source](https://www.yakimawa.gov/services/finance/files/26-Fee-Schedule-8.6.26.pdf) |
| Yakima | Selah | Building quote required; verified other components retained where available | [Source](https://selahwa.gov/193/Building-Permit-Fees) |
| Yakima | Union Gap | Building quote required; verified other components retained where available | [Source](https://uniongapwa.gov/community-development/building/) |
| Yakima | Moxee | Calculated building + review component | [Source](https://cityofmoxee.us/wp-content/uploads/2026/10/Ord-866-Amending-15.03.030-Building-Permit-Fees-1.pdf) |
| Yakima | Tieton | Building quote required; verified other components retained where available | [Source](https://www.cityoftieton.gov/media/106) |
| Yakima | Naches | Building quote required; verified other components retained where available | [Source](https://www.townofnaches.com/municipalcode/level2/TIT17ZO_CH17.08ADEN.html) |
| Yakima | Granger | Building quote required; verified other components retained where available | [Source](https://www.grangerwashington.org/DocumentCenter/View/301/City-of-Granger-Full-Municipal-Code-October-2023-PDF) |
| Yakima | Zillah | Calculated building component; plan review remains a quote gap | [Source](https://ecode360.com/46433862) |
| Yakima | Toppenish | Calculated building + review component | [Source](https://mrsc.org/getmedia/2514ecd4-3cc0-4f4d-b813-d9a68a036b6e/t65masterfee.pdf) |
| Yakima | Wapato | Calculated building component; plan review remains a quote gap | [Source](https://ecode360.com/46665483) |
| Yakima | Harrah | Building quote required; verified other components retained where available | [Source](https://www.harrahwa.us/) |
| Yakima | Mabton | Building quote required; verified other components retained where available | [Source](https://www.cityofmabton.com/sites/g/files/vyhlif16071/files/media/ordinances-and-resolutions/file/501/ordinance-2024-1186.pdf) |
| Yakima | Sunnyside | Calculated building + review component | [Source](https://www.sunnyside-wa.gov/DocumentCenter/View/2120/Building-Department-Fee-Schedule) |
| Yakima | Grandview | Calculated building + review component | [Source](https://ecode360.com/46301308) |
| Whatcom | Unincorporated county | Building quote required; verified other components retained where available | [Source](https://www.whatcomcounty.us/DocumentCenter/View/92553/2025-2026-UFS-for-Planning-Health-PW-Eng-DevFlood) |
| Whatcom | Bellingham | Calculated building + review component | [Source](https://cob.org/wp-content/uploads/064-permit-fee-worksheet.pdf?ver=1) |
| Whatcom | Blaine | Calculated building + review component | [Source](https://ci.blaine.wa.us/DocumentCenter/View/23622/2026-Unifed-Fee-Schedule?bidId=) |
| Whatcom | Ferndale | Calculated building + review component | [Source](https://www.cityofferndale.org/finance/FeeCode.pdf) |
| Whatcom | Lynden | Calculated building + review component | [Source](https://lyndenwa.org/DocumentCenter/View/2946/2026-Unified-Fee-Rate-Schedule-V3-PDF---Effective-July-1-2026) |
| Whatcom | Everson | Building quote required; verified other components retained where available | [Source](https://cieversonwa.civicweb.net/document/19861/) |
| Whatcom | Nooksack | Building quote required; verified other components retained where available | [Source](https://webgen1files1.revize.com/nooksackwa/Documents/About%20Us/Public%20Works/Permits-Residential_Permit_Requirements.pdf) |
| Whatcom | Sumas | Building quote required; verified other components retained where available | [Source](https://ecode360.com/SU4662/laws/LF2906422.pdf) |
| Benton | Unincorporated county | Building quote required; verified other components retained where available | [Source](https://www.bentoncountywa.gov/departments/community_development/building_division/fee_schedule.php) |
| Benton | Kennewick | Calculated building + review component | [Source](https://www.go2kennewick.org/1630/Master-Fee-Schedule) |
| Benton | Richland | Calculated building + review component | [Source](https://www.richlandwa.gov/home/showpublisheddocument/17333/639033926029470000) |
| Benton | West Richland | Calculated building + review component | [Source](https://www.westrichland.org/DocumentCenter/View/150/Master-Fee-Schedule-PDF) |
| Benton | Prosser | Calculated building + review component | [Source](https://cityofprosser.com/ArchiveCenter/ViewFile/Item/604) |
| Benton | Benton City | Building quote required; verified other components retained where available | [Source](https://bentoncitywa.municipalone.com/files/documents/CityFeeSchedule20261754043609031326PM.pdf) |

## What was retrieved and what remains unresolved

Downloaded fee schedules were parsed with PDF text extraction. Moxee's rotated scan, Sunnyside's scanned schedule and Benton City's scanned resolution also required OCR and page-image inspection. Richland's document was obtained through its municipal publication link. Whatcom's forms page and linked handbook were inspected in the browser after direct retrieval failures; indexed official UFS text and its appendix were cross-checked. Sumas's signed November 9, 2026 Ordinance 1838 was downloaded from the city's official code publisher; its current critical-area, flood and SEPA fees supersede older indexed schedules. No code-site bot protection was bypassed. [Retrieval audit](research/2026-12-13-three-counties-sources.json) retains successful download hashes and failed attempts separately. A failed download is not evidence that a fee is absent.

Specific building-calculation gaps:

- **Selah:** official examples establish that fees exist, but do not establish a general valuation formula. **Union Gap:** building/code references found; a retrieved 2026 packet did not supply the necessary building table. **Tieton:** an older official application supplies a dated land-use component, not a current building formula. **Naches:** code directs applicants to the clerk for the current schedule. **Granger:** the official code was downloaded, but the current numeric building schedule was not verified. **Harrah, Washington:** no verified current building table was retrieved; similarly named Oklahoma material was excluded. **Mabton:** Ordinance 2024-1186 explicitly leaves building/contract review as TBD.
- **Whatcom County:** the UFS provides building valuation rates but the applicable excess-value basis across its published bands was not resolved. Do not infer a standard UBC table. The separately explicit site-plan formula, critical-area reviews and health application charge are included. **Everson:** Resolution 584-23's building-code fee reference does not establish an unambiguous numeric table; verified dated planning components are labeled. **Nooksack:** the official requirements direct applicants to call for an estimate. **Sumas:** current planning/flood charges are verified; a building valuation table remains unverified.
- **Benton County:** building valuation data and a review percentage do not supply the missing permit-fee conversion table. **Benton City:** Resolution 2026-15 labels the building fee TBD; the referenced residential building attachment was not recovered. Verified floor-area impact fees and selected trade components remain available.

Yakima County/Moxee, Wapato and Lynden publish apparent discontinuities at valuation-band boundaries. Calculations preserve the printed bases and warn that the agency should confirm them; they do not silently repair the ordinance. Richland's lower-valuation lookup rows are also retained literally. Lynden's plan-review threshold, West Richland's minimum technology charge, and Whatcom's capped site-plan percentage are modeled separately. Zillah's new-construction grading exception does not establish a plan-review exemption.

## Independent authority and location checks

Municipal authority is selected by parcel geometry, not the postal city. County zoning is withheld inside municipalities. Reservation and off-reservation trust boundaries are checked against federal Census layers independently of county records. A failed, truncated or positive tribal-land check withholds ordinary local building/electrical/septic prices pending authority confirmation, including when the user selected ordinary state/local land status. These layers are screening evidence, not a title or jurisdiction determination.

Yakima adds Yakama Nation contacts and Yakima Basin water-right/mitigation questions. Whatcom distinguishes the city of Nooksack from the Nooksack Indian Tribe and includes Lummi and Nooksack contacts, Nooksack Basin water questions, county agricultural restrictions and distinct county/Bellingham Lake Whatcom watershed requirements. Benton screens the Hanford boundary independently and adds DOE, tribal coordination and rural water-supply mitigation questions. Hanford hits or failed boundary retrieval withhold ordinary local fees. Tribal contacts are starting points, not an exhaustive treaty-interest list or an assertion that tribal approval applies to every parcel.

Federal/state screening remains independent: USACE, FEMA-related flood review, Ecology, WDFW, DNR and applicable electrical authority. A dock does not rely on a county permit list to discover these agencies. Bellingham electrical work routes to the city. Demolition/asbestos reviews route to Yakima Regional Clean Air Agency, Northwest Clean Air Agency or Benton Clean Air Agency as appropriate; Puget Sound Clean Air Agency charges are not copied into these counties.

Maps show parcel, available zoning/hazard/water overlays and unresolved areas. Whatcom county shoreline designations are not applied as municipal designations. Failed map retrieval remains unknown. No unsourced municipal setback or buffer widths are manufactured. Parcel-level allowed use, agricultural buffers, water eligibility, fire/irrigation districts, utility capacity and prior-permit reuse still require the relevant authority's confirmation. Professional geotechnical/ecological costs remain quote-needed where no suitable local published source was verified. Whatcom's provider-published septic-design range is separately sourced and editable; installation is excluded.

## Storage, retrieval and verification

Source records remain normalized in `citations.json` and `fees.json`; regional files reference their IDs. The build validates these references and emits content-addressed county supplements. Runtime requests load the selected county and reuse cached data; they do not download or parse research PDFs, fetch permit-history documents or collect owner/applicant fields. Existing approval/dependency workflows are retained.

Automated verification covers all 29 profiles across every supported project type, independent fee calculations, missing valuations, conditional impact fees, exact-address adapters, city/tribal/federal routing, wrong-authority suppression, map failures, shoreline scope and the lightweight no-permit-history contract. New tests run in CI alongside existing county and geometry regressions. Synthetic cases verify behavior, not legal applicability.

Live GIS checks verified configured fields and searched/screened public civic parcels: Yakima 129 N 2nd St, Bellingham 210 Lottie St, and Richland 625 Swift Blvd. All three resolved to the expected municipality with no tribal-boundary retrieval failures during those runs. This is a retrieval check, not a residential feasibility claim for those civic properties. GIS services can fail on later requests; unknown results remain visible.

The 2026 schedules have a January 1, 2027 review date. Until updated, any expired references display the existing historical-allowance warning. No 2027 rates are asserted.

## Production-host retrieval correction

Benton’s county-hosted city-boundary service passed local checks but timed out from the production host. Municipal routing therefore uses the independently published WSDOT/OFM incorporated-boundary polygon layer, with the actual publisher and source attached. All five municipality names were verified; feature update dates extend into 2026, though the service description still refers to 2024. Recent annexations remain a confirmation item. This is a verified replacement source, not a successful response inferred from a timeout. County zoning remains separately queried and is unknown when its server cannot be reached.
