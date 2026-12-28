# Exchange report service

This private Cloudflare Worker exposes the named ReportService entrypoint to HAIDAA through a service binding. The default HTTP handler returns 404. Keep public routes, previews and workers.dev disabled. The worker needs no Stripe credentials, HAIDAA owner keys or customer beta sessions.

Run npm ci and npm test in this directory. The build and test hooks synchronize the shared county packs. Deploy the provider before enabling the Exchange binding. Confirm that describe returns davapprove.report.v1 and all four products. A metadata check alone does not exercise report generation.

The Exchange reserves a specific purchase and calls issue with order, kind and input. Submit a parcel key, county and structured project fields. The worker performs its own assessment with tracking disabled. It does not accept uploaded snapshots, arbitrary URLs, free-form notes or contact fields. A parcel key can identify property, so keep order inputs and results out of logs.

Each section has a separate output projection. Fees require a priced item. Site constraints require a readable map layer. The full report includes explanations, the memo and a generated PDF. Output includes source gaps and unassessed scope. Failed assessments return null and must not settle the purchase. Never broaden the projection without updating the Exchange validator and testing the affected sections.

The tests use a local snapshot to check filtering, section boundaries, fees, missing data and PDF parsing. For a real county lookup and a test Connect transfer, see docs/DAVAPPROVE.md in the Exchange package of haidaa-server.

The private searchParcels method reuses county search with a query, optional county and a maximum of ten results. Confirm the parcel before placing an order. An incomplete lookup without hits is unavailable.
