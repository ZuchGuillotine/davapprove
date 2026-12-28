# Ten additional Washington counties

Reviewed December 27, 2026 for early bidding. No approved design revision or permission to build is implied. Recheck the fee year before issuing a bid.

## Selection and limits

Ranked counties outside the nine existing service areas using [Washington OFM’s April 1, 2026 final estimates](https://ofm.wa.gov/wp-content/uploads/sites/default/files/public/dataresearch/pop/april1/ofm_april1_population_final.pdf). The municipal roster includes each incorporated part, even the zero-population Grant portion of Coulee Dam. Woodland has profiles in both Clark and Cowlitz. Krupp is also known as Marlin. There are 73 distinct cities and towns, 74 municipal routes and 10 unincorporated routes.

The final four columns count all local routes, including each unincorporated area. Base includes explicitly dated allowances and some building-only charges. Contingent amounts require confirmation of adoption, interpretation or currency. Other components include a planning charge, deposit or impact fee without a building calculation. Quote-only refers to the local profile. State, regional and health charges can still apply.

| County | Population | City and town routes | Building in base | Building contingent | Other components only | Quote only |
|---|---:|---:|---:|---:|---:|---:|
| Spokane | 570,600 | 13 | 6 | 0 | 0 | 8 |
| Clark | 550,000 | 8 | 5 | 1 | 1 | 2 |
| Cowlitz | 114,900 | 5 | 4 | 0 | 1 | 1 |
| Grant | 107,500 | 15 | 4 | 0 | 1 | 11 |
| Franklin | 105,900 | 4 | 2 | 1 | 0 | 2 |
| Island | 89,000 | 3 | 3 | 0 | 0 | 1 |
| Lewis | 86,550 | 9 | 3 | 1 | 0 | 6 |
| Chelan | 83,525 | 5 | 1 | 2 | 2 | 1 |
| Clallam | 79,250 | 3 | 2 | 1 | 0 | 1 |
| Grays Harbor | 78,150 | 9 | 1 | 0 | 0 | 9 |

## How to use the evidence

* [Statewide parcels](https://services.arcgis.com/jsIt88o09Q0r1j8h/arcgis/rest/services/Current_Parcels/FeatureServer/0) use a county-prefixed index. The local assessor key preserves punctuation and leading zeroes. Only parcel key, situs fields and geometry are requested. County selection restricts point, address and ID searches. The statewide publication can lag subdivisions and annexations.
* [WSDOT city limits](https://data.wsdot.wa.gov/arcgis/rest/services/Shared/CityLimits/MapServer/2) matched all 73 municipality names. Postal city, urban growth areas and the [Commerce zoning atlas](https://www.commerce.wa.gov/growth-management/data-research/waza/) do not choose fees. Missing, truncated or mismatched zoning remains unknown. Confirm district, overlays, setbacks and buffers with local planning. Directory links identify where to check the code. They do not establish site-specific legal requirements.
* [DNR hydrography](https://gis.dnr.wa.gov/site2/rest/services/Public_Forest_Practices/WADNR_PUBLIC_FP_Hydro/MapServer/0) and [compiled landslide polygons](https://gis.dnr.wa.gov/site3/rest/services/Geology/Landslide_Inventory_Database/MapServer/131) supplement flood and wetland screening. Inventories are incomplete. Map search distances do not establish regulatory setbacks. No permit history or reuse is inferred.
* Reservations and off-reservation trust status are checked separately. Tribal contacts are starting points only. No automatic treaty, title or consultation determination is possible here. Check affected governments, health, air, fire, water, utility, shoreline and federal authority for the actual site.
* [Spokane County](https://www.spokanecounty.gov/3201/Apply-for-a-Permit) lists intake for some permits in Rockford and Spangle. Verify the Millwood arrangement. [Lewis County](https://lewiscountywa.gov/departments/community-development/how-to-training-and-resources/) identifies a City Approval Form for Morton, Mossyrock and Pe Ell. The extra contact does not assign the county fee schedule.
* The [download register](research/2026-12-27-ten-counties-sources.json) records file hashes where available. The links below include browser and indexed official publications. The City of Chelan replaces its PDF at the same URL. The 2026 text formula conflicts with a separate table, so treat it as a contingency. Chelan County uses only the FY 2026 review lines. Clallam County has misaligned text in Schedule 310-A. Only values above the documented lower bands get a conditional estimate from explicit excess clauses. Franklin County and Chehalis have historical contingencies. Camas and Leavenworth council exhibits require adoption checks. Grays Harbor County’s older planning handout was excluded. Its separately linked health schedule is historical.
* Fees and source dates are in `bid-assistant/data/fees.json` and `citations.json`. Every profile leaves a quote request for remaining work. Confirm the authority’s valuation basis, separately billed trades and impacts, creditable deposits and professional scopes. No county building fee is copied into a municipal bid. Project-specific consultant quotes stay editable.

## Verification

`node tests/bid_assistant_ten_counties.test.cjs` checks the roster, all project types, quote gaps, map failures, agency routing, parcel filters and independent fee examples. The optional `node tests/bid_assistant_regions_live.cjs wa-spokane` accepts any of the new county IDs. The civic parcel in each county returned the expected municipality and address during local live testing. Other municipalities were verified by roster and synthetic routing, not by a real bid in every town.

## Jurisdiction register

| County | Authority | Pricing scope and source | Planning reference |
|---|---|---|---|
| Spokane | Spokane County | [building + review](https://mrsc.org/getmedia/01efca27-0085-4d0d-bfb5-9a38aaec3621/s72buildingPermitFee.pdf.aspx) | [code index](https://library.municode.com/wa/spokane_county/codes/code_of_ordinances) |
| Spokane | Airway Heights | [Quote required](https://cawh.org/building-department-information/) | [code index](https://ecode360.com/AI4333) |
| Spokane | Cheney | [building + review](https://www.cityofcheney.org/DocumentCenter/View/112/2026-Governmental-Charges-and-Fees---effective-January-1-2026?bidId=) | [code index](https://library.municode.com/wa/cheney/codes/code_of_ordinances) |
| Spokane | Deer Park | [dated building + review](https://www.cityofdeerparkwa.com/vertical/sites/%7B5711725D-ADD8-4687-A4C9-BFEFE3686970%7D/uploads/Signed_Resolution_2025-001.pdf) | [code index](https://ecode360.com/DE4407) |
| Spokane | Fairfield | [Quote required](https://fairfieldwa.com/contact-us/) | [confirm locally](https://mrsc.org/research-tools/washington-city-and-town-profiles) |
| Spokane | Latah | [Quote required](https://mrsc.org/research-tools/washington-city-and-town-profiles) | [confirm locally](https://mrsc.org/research-tools/washington-city-and-town-profiles) |
| Spokane | Liberty Lake | [building + review](https://www.libertylakewa.gov/DocumentCenter/View/9526/2026-Fee-Schedule) | [code index](https://codelibrary.amlegal.com/codes/libertylakewa/latest/libertylake_wa/0-0-0-1) |
| Spokane | Medical Lake | [Quote required](https://medical-lake.org/city-government/building-department/) | [code index](https://library.municode.com/wa/medical_lake/codes/municipal_code) |
| Spokane | Millwood | [Quote required](https://www.millwoodwa.us/applications/page/building-permits) | [code index](https://library.municode.com/wa/millwood/codes/code_of_ordinances) |
| Spokane | Rockford | [Quote required](https://www.spokanecounty.gov/3201/Apply-for-a-Permit) | [confirm locally](https://mrsc.org/research-tools/washington-city-and-town-profiles) |
| Spokane | Spangle | [Quote required](https://www.spanglewa.com/) | [confirm locally](https://mrsc.org/research-tools/washington-city-and-town-profiles) |
| Spokane | Spokane | [building only](https://my.spokanecity.org/smc/?Find=ation&Section=08.02.031) | [code index](https://my.spokanecity.org/smc/) |
| Spokane | Spokane Valley | [building + review](https://spokanevalleyed.org/DocumentCenter/View/448/Permits-Master-Fee-Schedule-PDF?bidId=) | [code index](https://ecode360.com/SP4654) |
| Spokane | Waverly | [Quote required](https://mrsc.org/research-tools/washington-city-and-town-profiles) | [confirm locally](https://mrsc.org/research-tools/washington-city-and-town-profiles) |
| Clark | Clark County | [building + review](https://ecode360.com/50916401) | [code index](https://www.codepublishing.com/WA/ClarkCounty/) |
| Clark | Battle Ground | [building + review](https://www.cityofbg.org/DocumentCenter/View/562/2026-Fee-Schedule) | [code index](https://ecode360.com/BA4347) |
| Clark | Camas | [packet allowance](https://mccmeetings.blob.core.usgovcloudapi.net/camaswa-pubu/MEET-Packet-d9dd8d5bf6694982ba2b1b3f77687778.pdf) | [code index](https://library.municode.com/wa/camas/codes/code_of_ordinances) |
| Clark | La Center | [Quote required](https://ecode360.com/46860012) | [code index](https://ecode360.com/LA4502) |
| Clark | Ridgefield | [building + review](https://ridgefieldwa.us/DocumentCenter/View/2575/2026-Master-Fee-Schedule-PDF?bidId=) | [code index](https://library.municode.com/wa/ridgefield/codes/code_of_ordinances) |
| Clark | Vancouver | [building + review](https://www.cityofvancouver.us/wp-content/uploads/2025/12/Building-Permit-Fees-2026.pdf) | [code index](https://vancouver.municipal.codes) |
| Clark | Washougal | [building + review](https://ecode360.com/49434677) | [code index](https://ecode360.com/WA4687) |
| Clark | Woodland | [Park impact only](https://www.ci.woodland.wa.us/building/page/building-permit-and-impact-fees) | [code index](https://library.municode.com/wa/woodland/codes/code_of_ordinances) |
| Clark | Yacolt | [Quote required](https://www.townofyacolt.com/sites/default/files/fileattachments/ordinance/17471/resolution_594.pdf) | [code index](https://www.codepublishing.com/WA/Yacolt/) |
| Cowlitz | Cowlitz County | [building + review](https://www.co.cowlitz.wa.us/DocumentCenter/View/38932/APPROVED-FEES---JULY-1-2026) | [code index](https://www.codepublishing.com/WA/CowlitzCounty/) |
| Cowlitz | Castle Rock | [building + review](https://www.ci.castle-rock.wa.us/download/Master-Fee-Schedule.pdf) | [code index](https://ecode360.com/CA4379) |
| Cowlitz | Kalama | [Quote required](https://library.municode.com/wa/kalama/codes/municipal_code) | [code index](https://library.municode.com/wa/kalama/codes/municipal_code) |
| Cowlitz | Kelso | [building + review](https://www.kelso.gov/DocumentCenter/View/1851/Master-Fee-Schedule?bidId=) | [code index](https://ecode360.com/KE4491) |
| Cowlitz | Longview | [building + review](https://www.mylongview.com/DocumentCenter/View/4759/_Community-Development-Master-Fee-Schedule-COMPLETE) | [code index](https://ecode360.com/LO4519) |
| Cowlitz | Woodland | [Park impact only](https://www.ci.woodland.wa.us/building/page/building-permit-and-impact-fees) | [code index](https://library.municode.com/wa/woodland/codes/code_of_ordinances) |
| Grant | Grant County | [dated building + review](https://www.grantcountywa.gov/DocumentCenter/View/9741/2024-Adopted-Fee-Schedule-Building--Fire?bidId=) | [code index](https://library.municode.com/wa/grant_county/codes/code_of_ordinances) |
| Grant | Coulee City | [Quote required](https://couleecitywa.org/building-permits-and-inspections) | [code index](https://mrsc.org/getmedia/28710be8-1d4f-470d-98b5-45e370c4715e/c68municode2019.pdf) |
| Grant | Coulee Dam | [Quote required](https://townofcouleedam.org/forms) | [code index](https://ecode360.com/CO4799) |
| Grant | Electric City | [Quote required](https://cms3.revize.com/revize/electriccity/Building%20Permit%20042024.pdf) | [code index](https://electriccity.municipal.codes) |
| Grant | Ephrata | [dated building + review](https://www.ephrata.org/DocumentCenter/View/532) | [code index](https://ecode360.com/EP4430) |
| Grant | George | [Quote required](https://www.cityofgeorge.org/wp-content/uploads/Bldg-Permit-application.pdf) | [code index](https://george.municipal.codes/) |
| Grant | Grand Coulee | [Quote required](https://gccitywa.org/) | [code index](https://gccitywa.org/documents/grand-coulee-municipal-code-book/) |
| Grant | Hartline | [Quote required](https://www.grantcountywa.gov/1310/Hartline) | [confirm locally](https://mrsc.org/research-tools/washington-city-and-town-profiles) |
| Grant | Krupp | [Quote required](https://mrsc.org/research-tools/washington-city-and-town-profiles) | [confirm locally](https://mrsc.org/research-tools/washington-city-and-town-profiles) |
| Grant | Mattawa | [Planning only](https://ecode360.com/MA4530/laws/LF2588595.pdf) | [code index](https://ecode360.com/MA4530) |
| Grant | Moses Lake | [building + review](https://www.cityofml.com/DocumentCenter/View/4898/2026-Fee-Schedule?bidId=) | [code index](https://moseslake.municipal.codes) |
| Grant | Quincy | [building + review](https://quincywashington.us/DocumentCenter/View/1781/2026-Rate-Resolution-PDF) | [code index](https://ecode360.com/QU4602) |
| Grant | Royal City | [Quote required](https://royalcitywa.org/contact-us) | [code index](https://library.municode.com/wa/royal_city/codes/code_of_ordinances) |
| Grant | Soap Lake | [Quote required](https://www.soaplakewa.gov/planning) | [code index](https://ecode360.com/SO4646) |
| Grant | Warden | [Quote required](https://cityofwarden.org/building-permits-and-inspections) | [code index](https://library.municode.com/wa/warden/codes/code_of_ordinances) |
| Grant | Wilson Creek | [Quote required](https://ecode360.com/52080163) | [code index](https://www.wilsoncreekwa.com/documents/) |
| Franklin | Franklin County | [dated building + review](https://content.franklincountywa.gov/commissioners/pdf/agenda/20210316/20210316-04%20Adoption%20of%20Building%20Code%20Ordinance%2002-2021.pdf) | [code index](https://library.municode.com/wa/franklin_county/codes/code) |
| Franklin | Connell | [dated building + review](https://www.cityofconnell.com/vertical/sites/%7B5EC177C6-8A65-48BE-BB20-78D21372A172%7D/uploads/Master_Fee_Schedule_-_Resolution_2025-05_Final%281%29.pdf) | [code index](https://ecode360.com/CO4394) |
| Franklin | Kahlotus | [Quote required](https://mrsc.org/research-tools/washington-city-and-town-profiles) | [confirm locally](https://mrsc.org/research-tools/washington-city-and-town-profiles) |
| Franklin | Mesa | [Quote required](https://mrsc.org/research-tools/washington-city-and-town-profiles) | [confirm locally](https://mrsc.org/research-tools/washington-city-and-town-profiles) |
| Franklin | Pasco | [dated building + review](https://www.pasco-wa.gov/DocumentCenter/View/9/Building-Permit-Fee-Schedule-PDF) | [code index](https://pasco.municipal.codes/) |
| Island | Island County | [building only](https://islandcountywa.gov/DocumentCenter/View/12246/C-65-25---REVISED-FEE-SCHEDULE-Public) | [code index](https://library.municode.com/wa/island_county/codes/code_of_ordinances) |
| Island | Coupeville | [Quote required](https://townofcoupeville.org/wp-content/uploads/2025/04/04.22.2025-Packet.pdf) | [code index](https://library.municode.com/wa/coupeville/codes/code_of_ordinances) |
| Island | Langley | [building + review](https://cms4files1.revize.com/langleywa/Documents/Departments/Administration/Community%20Planning%20and%20Building/Forms%20and%20Permits/Building%20Permit%20Fees%202026%20approved.pdf) | [code index](https://ecode360.com/LA4512) |
| Island | Oak Harbor | [building only](https://www.oakharbor.gov/DocumentCenter/View/796/Master-Fee-Schedule-effective-1152025-PDF?bidId=) | [code index](https://www.codepublishing.com/WA/OakHarbor/) |
| Lewis | Lewis County | [building + review](https://lewiscountywa.gov/media/documents/Exhibit_A_-_2026_Fee_Schedule_Final_Version.pdf) | [code index](https://www.codepublishing.com/WA/LewisCounty/) |
| Lewis | Centralia | [dated building + review](https://www.cityofcentralia.com/DocumentCenter/View/4319/Master-Fee-Schedule) | [code index](https://ecode360.com/CE4380) |
| Lewis | Chehalis | [historical contingency](https://www.ci.chehalis.wa.us/media/35386) | [code index](https://ecode360.com/CH4382) |
| Lewis | Morton | [Quote required](https://lewiscountywa.gov/departments/community-development/how-to-training-and-resources/) | [code index](https://library.municode.com/wa/morton/codes/code_of_ordinances) |
| Lewis | Mossyrock | [Quote required](https://lewiscountywa.gov/departments/community-development/how-to-training-and-resources/) | [confirm locally](https://mrsc.org/research-tools/washington-city-and-town-profiles) |
| Lewis | Napavine | [dated building + review](https://www.cityofnapavine.com/sites/default/files/fileattachments/community_development/page/2335/copy_of_comdevfeeschedule_2024_final.pdf) | [code index](https://library.municode.com/wa/napavine/codes/code_of_ordinances) |
| Lewis | Pe Ell | [Quote required](https://lewiscountywa.gov/departments/community-development/how-to-training-and-resources/) | [code index](https://library.municode.com/wa/pe_ell/codes/code_of_ordinances) |
| Lewis | Toledo | [Quote required](https://www.toledowa.us/1382/Ordinances-Agreements) | [confirm locally](https://mrsc.org/research-tools/washington-city-and-town-profiles) |
| Lewis | Vader | [Quote required](https://www.vaderwa.org/home/permit-application-forms) | [code index](https://library.municode.com/wa/vader/codes/code_of_ordinances) |
| Lewis | Winlock | [Quote required](https://www.cityofwinlock.com/187/Permit-Checklist-FAQs) | [code index](https://ecode360.com/WI4696) |
| Chelan | Chelan County | [Zoning review](https://www.co.chelan.wa.us/files/community-development/documents/FEE%20SCHEDULE%20RESOLUTION%202025.pdf) | [code index](https://www.codepublishing.com/WA/ChelanCounty/) |
| Chelan | Cashmere | [Quote required](https://www.cityofcashmere.org/services/building/faq-s) | [code index](https://ecode360.com/CA4378) |
| Chelan | Chelan | [formula contingency](https://www.cityofchelan.gov/DocumentCenter/View/1568/2026-Rate-and-Fee-Schedule) | [code index](https://library.municode.com/wa/chelan/codes/code_of_ordinances) |
| Chelan | Entiat | [Review deposit only](https://cms2.revize.com/revize/cityofentiat/RES%202026-540%2C%20Amending%202025-436%20Rate%20and%20Fee%20Schedule%20Fees%20to%20be%20charged%20for%20water%20and%20sewer%20rates%20%26%20utilities.pdf?t=202604011109110) | [code index](https://ecode360.com/EN4428) |
| Chelan | Leavenworth | [packet allowance](https://cityofleavenworth.com/wp-content/uploads/2026/05/05.12.2026-CC_Packet.pdf) | [code index](https://ecode360.com/LE4514) |
| Chelan | Wenatchee | [building + review](https://ecode360.com/51240304) | [code index](https://ecode360.com/WE4690) |
| Clallam | Clallam County | [formula contingency](https://www.clallamcountywa.gov/DocumentCenter/View/26183/Ord1036) | [code index](https://clallam.county.codes/) |
| Clallam | Forks | [Quote required](https://forkswashington.org/city-government/departments/building-permits/) | [code index](https://ecode360.com/FO4446) |
| Clallam | Port Angeles | [building + review](https://www.cityofpa.us/DocumentCenter/View/17994/Final-Master-Fee-Scehdule-Adopted-by-Council-12-2-25) | [code index](https://library.municode.com/wa/port_angeles/codes/code_of_ordinances) |
| Clallam | Sequim | [building + review](https://www.sequimwa.gov/DocumentCenter/View/3449/2026-Building-Permit-Fees-) | [code index](https://ecode360.com/SE4638) |
| Grays Harbor | Grays Harbor County | [Quote required](https://co-graysharbor-wa.smartgovcommunity.com/Public/PortalDashboard) | [code index](https://library.municode.com/wa/grays_harbor_county/codes/code_of_ordinances) |
| Grays Harbor | Aberdeen | [dated building only](https://www.aberdeenwa.gov/DocumentCenter/View/1593/Building-Permit-Fees-Schedule-PDF) | [code index](https://aberdeen.municipal.codes/) |
| Grays Harbor | Cosmopolis | [Quote required](https://www.cosmopoliswa.gov/assets/files/16/Handouts/Building_Permit_Requirements.pdf) | [code index](https://library.municode.com/wa/cosmopolis/codes/code_of_ordinances) |
| Grays Harbor | Elma | [Quote required](https://www.cityofelma.com/255/Building-Community-Development) | [code index](https://library.municode.com/wa/elma/codes/municipal_code) |
| Grays Harbor | Hoquiam | [Quote required](https://www.cityofhoquiam.com/page/building-planning) | [code index](https://hoquiam.municipal.codes/) |
| Grays Harbor | McCleary | [Quote required](https://mcclearywa.govoffice2.com/vertical/sites/%7B6900A7D9-59CE-4612-823A-FA3E5F25F431%7D/uploads/Development_Fee_Schedule_2022.pdf) | [code index](https://library.municode.com/wa/mccleary/codes/code_of_ordinances) |
| Grays Harbor | Montesano | [Quote required](https://ecode360.com/MO4546) | [code index](https://ecode360.com/MO4546) |
| Grays Harbor | Oakville | [Quote required](https://www.oakvillecityhall.com/city-hall/page/residential-permit) | [code index](https://library.municode.com/wa/oakville/codes/code_of_ordinances) |
| Grays Harbor | Ocean Shores | [Quote required](https://ecode360.com/51232969) | [code index](https://ecode360.com/OC4569) |
| Grays Harbor | Westport | [Quote required](https://ecode360.com/50303553) | [code index](https://ecode360.com/WE4693) |
