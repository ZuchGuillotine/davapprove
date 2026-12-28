# Davapprove pilot operations

Updated November 29, 2026. See [implementation status](IMPLEMENTATION_STATUS.md) for release limits. Store secrets in ignored, permission-restricted files and on the dedicated host.

## Deployed resources

- Private beta: https://davapprove.com and https://davapprove-preview.delicacybydesign.workers.dev — Cloudflare Worker `davapprove-preview`.
- Supabase: project `znoysvmruyzlfllqblpi`, **Davapprove**, HAIDAA organization, `us-west-1`. Currently Free, not the proposed Pro tier. Migrations have been applied and security/performance advisors returned no notices.
- Hetzner: server `175016728`, **davapprove-beta**, `178.105.77.156`, CX23 in Falkenstein. Ubuntu 24.04, 2 vCPU, 4 GB RAM, 40 GB disk. Firewall `davapprove-beta` allows SSH and Caddy HTTP/HTTPS.
- Server login: `ssh -i ~/.ssh/hetzner root@178.105.77.156`. Application directory `/opt/davapprove`. This is separate from Orbitfleet; do not deploy to `5.78.196.181`.
- API and MCP: https://api.davapprove.com and https://mcp.davapprove.com/mcp. The existing Quick Tunnel is kept as a rollback path.

Verified account quote: server $6.49/month + IPv4 $0.60/month = **$7.09/month**, excluding usage outside included allowances. Supabase and static hosting currently use free tiers. Platform OpenAI processing is enabled with a $5/month application allowance. A future $25 Supabase Pro subscription would bring the base to $32.09, leaving room within the $50 budget for bounded AI and backups. No Pro or Workers paid-plan upgrade was activated.

## Runtime and deployment

`deploy/compose.yaml` runs isolated API and worker containers. `--profile preview` also runs a Cloudflare Quick Tunnel; `--profile domain` runs Caddy instead when a controlled hostname is available. Do not activate both profiles accidentally. API has only the publishable key; worker has the service-role key. Both use `DAVAPPROVE_MODE=supabase` in hosted deployment.

Required protected environment in `deploy/.env`: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CORS_ORIGINS`. Current `MAX_PDF_BYTES=52428800` matches the Free storage limit. `EMAIL_DELIVERY_ENABLED=true` now uses the configured Cloudflare Auth email hook; see the delivery verification status below. OpenAI configuration is documented below. The legacy proxy remains deployed for rollback but is no longer the default processing provider. Do not set guessed model prices.

On the dedicated host:

```sh
cd /opt/davapprove
docker compose -p davapprove --env-file deploy/.env -f deploy/compose.yaml --profile preview up -d --build api worker
docker compose -p davapprove --env-file deploy/.env -f deploy/compose.yaml ps
docker compose -p davapprove --env-file deploy/.env -f deploy/compose.yaml logs --tail=100 api worker
```

Rebuilding only API/worker preserves the tunnel process. Never run `down -v` during a routine deployment. Before a future release, retain the previous API/worker image IDs and source archive, apply compatible migrations, then rebuild. Rollback retags the retained images and recreates API/worker without rebuilding; it does not roll back database migrations or evidence. A full rollback/restore drill remains a pilot acceptance task.

## Public estimates and beta reports

The professional and homeowner landing pages show public address search and free estimates for Kitsap, King, Skagit, Pierce and Snohomish counties. The Cloudflare Worker serves the React UI, county metadata and fuzzy address search. The Hetzner Node engine processes the estimates, limited to five per hour for a guest. A confirmed Supabase account can open a cited full report free during beta. The Worker forwards a fresh full report request to the same screening engine used for the estimate. Saved bid issuance and the deferred project workspace require the server-controlled `davapprove_beta` app metadata flag.

Supabase Auth uses `https://davapprove.com` as its Site URL. Public signup is enabled and requires email confirmation. The allowed redirects include the production root, recovery and pending-report URLs and `https://davapprove-preview.delicacybydesign.workers.dev/**`. One-time email sign-in uses the existing signed [Send Email hook](../auth-email/README.md), which accepts both app origins. Account holders can also sign in with a password.

To provision a tester, load the server-only Supabase URL and service role into the operator environment and generate a link:

```sh
python3 scripts/create_beta_link.py person@example.com --output .data/private-beta-access.html
```

This grants beta access and produces a private, one-use HTML link without sending an email. Share it only with its intended recipient. The invitation grants no project or bid membership. Supabase Auth email links expire after one hour. Use a new output path when issuing a replacement link.

### Report issuance

For invited testers, the estimate endpoint returns an account-bound reference valid for 30 minutes. Opening the full report sends this reference to the issuance endpoint and saves a bid from the existing map snapshot. Supabase checks that the tester remains entitled, serializes issuance for each account, and records the reference on the bid. Retries return the same bid ID, including after the temporary reference expires. Existing saved bids still trigger the beta pricing preview after the first owned bid. **Continue free** uses the same reference to complete issuance.

The workspace reopens reports using the saved bid and the existing owner and collaborator permissions. Reopening and editing assumptions reuse the map snapshot. **Refresh maps** fetches current GIS data for the existing bid. These actions do not issue another report. New assessments created directly in the workspace also get a server-issued bid.

Unused snapshots live in a private Supabase table, separate from beta events. The Worker runs a cleanup every 15 minutes. The project data retention for an issued bid follows account bid storage.

### Metrics and MCP

`public.beta_events` records state, county, support status, project type, selected upgrades, map coverage and web or MCP source for supported screenings. Unsupported locations get only state and county, a timestamp and the unsupported flag. The event schema has no fields for address, parcel, account ID, names or free-form feedback. A failed GIS lookup is `unavailable`; an incomplete screen stays `partial`. Failed or empty autocomplete responses do not log unsupported demand. The web county selector uses the [Census Bureau national county codes](https://www2.census.gov/geo/docs/reference/codes2020/national_county2020.txt).

The public Streamable HTTP MCP endpoint is `https://mcp.davapprove.com/mcp`. Anonymous clients use its rate-limited coverage, parcel search and basic estimate tools. Estimates include coverage gaps and allowances that require quotes, and link to the website for the signed-in full report. The API hostname’s MCP alias and the Worker MCP endpoint require invited sessions.

### Deploying the beta

Apply the Supabase migrations for beta events and report issuance before deploying a new beta environment. Configure the Worker secrets `SUPABASE_PUBLISHABLE_KEY` and `BETA_EVENTS_SERVICE_KEY` through Wrangler. The latter is the server credential for writing metrics and running report issuance and snapshot cleanup. Row-level security and grants prevent browser access to the table.

Run `npm --prefix web test`, `npm --prefix web run build`, and `node --test tests/private_beta_worker.test.mjs`. Then run `npx wrangler deploy --dry-run` and `npx wrangler deploy` from `web/`. The same Worker serves both hostnames. Use a rollback version with server-side screening and the confirmed-account report gate.

The November 29 release uses Cloudflare Worker version `3f5cb3e6-0f7b-4963-95df-e267773060e6` from commit `1e7f67d` and Hetzner image `davapprove-engine:bid-reports-5dcffa5`. The prior engine image is tagged `davapprove-engine:before-bid-reports-5dcffa5` and its source archive is in `/opt/davapprove-releases/bid-reports-5dcffa5/`.

### Hetzner API and MCP

DNS-only records point the API and MCP hostnames to the Hetzner origin. Caddy obtains and renews HTTPS certificates with TCP 80 and 443 open. The `domain` Compose profile starts Caddy and the engine alongside the API and worker. Keep `API_DOMAIN`, `MCP_DOMAIN`, `PUBLIC_APP_URL` and `CORS_ORIGINS` in the protected `deploy/.env`. Allow the apex and preview origins. The engine uses the server-only Supabase service role for issuance and beta events.

Deploy the engine and proxy without rebuilding the existing background worker. On an actively running host use `docker compose -p davapprove --env-file deploy/.env -f deploy/compose.yaml --profile domain up -d --build --no-deps engine proxy`. Recreate the API from its existing image when applying its CORS environment. Verify both HTTPS health endpoints, preflight from the app origin, and Supabase-authenticated report issuance before deploying the web build.

Build with `VITE_ENGINE_API=true VITE_API_URL=https://api.davapprove.com npm --prefix web run build`, then deploy the Worker from `web/`. `PROJECT_API_ORIGIN` points the Worker’s project endpoints to the same API host. The previous release and Quick Tunnel provide a rollback path. Do not publish any service-role key through Vite.

## Health and recovery

- Check `/health`, container status and worker logs. A healthy API is not proof that a public records portal is responding.
- Source failures appear in project coverage and jobs; retry only transient failures. Manual-access sources stay manual until their adapter is verified.
- Originals and project records live in private Supabase storage/database; the VM is replaceable compute. Free Supabase does not provide the planned paid backup retention. Before private client use, configure independent database/object backups and perform a restore drill; no automatic backup or restore claim is made for this preview.
- Keep one worker process. Heavy PDF parsing has a hard subprocess deadline and memory limit; duplicate imports are keyed by project/document hash. Review processing errors rather than increasing limits without checking memory and cost.
- Monitor Free database/storage/egress usage. Uploads above 50 MiB are rejected; upgrade and retest before promising the planned 250 MB/100 MB stress-case support.

## Local checks

```sh
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r backend/requirements.lock
PYTHONPATH=backend .venv/bin/pytest backend/tests -q
node tests/report_logic.test.cjs
npm --prefix web ci
npm --prefix web test
npm --prefix web run build
```

For a local live-source workspace, start API and worker with `DAVAPPROVE_MODE=demo`, the same `DATA_DIR`, and `PYTHONPATH=backend`; use `uvicorn app.main:app` and `python -m app.worker`. Bind to loopback. Demo authentication is not safe for public deployment. `npm --prefix web run dev` proxies the local API; the separate synthetic sample never stores real files.

Database checks use `tests/supabase_bootstrap.sql`, all migrations in filename order, then `tests/rls_assertions.sql` against a disposable empty PostgreSQL database. The bootstrap creates test auth/storage surfaces and must never run on a hosted Supabase project. CI includes these checks.

## OpenAI processing configuration

The platform credential is `OPENAI_API_KEY` in protected `deploy/.env`; it is passed only to the worker container. `AI_PROVIDER=openai` selects the Responses adapter, with `AI_MODEL=gpt-4.1-mini-2025-04-14`, input $0.40/M tokens and output $1.60/M tokens ([official pricing](https://developers.openai.com/api/docs/pricing), verified November 7, 2026). Keep `AI_MONTHLY_USD=5`; the database also enforces this pilot cap. The legacy Cloudflare adapter remains available for rollback; no user-model connection UI is exposed.

OpenAI requests use `store:false`, no external tools and bounded text/image inputs. This setting is not a claim of zero provider retention. Originals remain in private Supabase Storage; rendered images are temporary worker files. Model proposals, source pages and processing checkpoints are project-scoped data.

Resume processing uses `POST /api/v1/projects/{project_id}/documents/{document_id}/process` as an owner/editor. Completed chunks are reused; unresolved possibly-billed requests are not blindly resent. An incomplete run remains visibly partial. Reprocessing adds versioned proposals and preserves prior accepted evidence. Model interpretation alone does not supply calibrated geometry.


## November 7 site-envelope v1 release

Deployed frontend version `fa3e16de-2de5-48cb-be81-fa6eba9dec75` and updated API/worker with drawing calibration and reconciliation. Previous frontend version: `a4c6dc2a-96f0-4981-ac76-ae5a9f3ba622`. Backend rollback source archive and image IDs: `/opt/davapprove-releases/site-viewer-v1-before/`; retained image tags: `davapprove-api:before-site-viewer-v1`, `davapprove-worker:before-site-viewer-v1`. No database migration or infrastructure change. Tunnel preserved.

Verified live frontend asset hashes against the release build, public API health and synthetic calibration inside the deployed worker. Predeployment checks passed: 69 backend tests, 14 frontend tests, build and Wrangler dry-run. Real-document extraction accuracy remains for beta benchmarking. Prompt version: `facts-drawings-2026-11-07-v3`; explicitly reprocess existing documents to generate new proposals. See [viewer behavior and limits](SITE_ENVELOPE_VIEWER.md).

## November 7 workflow evidence release

Deployed frontend version `d1f8f187-0310-4a9d-aa57-ebf5360f78cb` with status highlighting, node evidence inspection and electrical utility coverage. Previous version: `fa3e16de-2de5-48cb-be81-fa6eba9dec75`. Updated API/worker include X0 extraction and the current checked-in-workspace drawing/classification support. Backend rollback source and image IDs: `/opt/davapprove-releases/workflow-evidence-before/`; tags `davapprove-api:before-workflow-evidence` and `davapprove-worker:before-workflow-evidence`. Tunnel preserved; no schema migration or document reprocessing queued. Validated 75 backend tests, 20 frontend tests, production build, research checks, Wrangler dry-run, public API health and deployed utility evaluation smoke check.

## November 7 fact-classification release

Deployed the review classifier API and current frontend build as Cloudflare version `6368a82a-940e-4e34-8062-93f896c7c4d9`. The previous observed frontend version was `fa3e16de-2de5-48cb-be81-fa6eba9dec75`. API rollback source and image ID are in `/opt/davapprove-releases/fact-classification-v1-before/`, with retained image tag `davapprove-api:before-fact-classification-v1`. No database migration; tunnel preserved.

Checks: 75 backend tests, 20 frontend tests, production build and Wrangler dry run passed. Public API health and a classifier smoke test inside the deployed API passed. See [classification behavior and remaining verification UI](FACT_CLASSIFICATION.md).

Retroactive review UI follow-up: frontend version `a3f20190-0c48-496a-b77a-674684621ec0` adds Reclassify existing facts, queue counts and direct/uncertain relevance filters. Previous version `6368a82a-940e-4e34-8062-93f896c7c4d9`. Existing API already classifies historical imports on read; no backend deployment or data migration required. Verified 17 API/classifier tests (including 540 legacy facts), 20 frontend tests, build and dry run.


## November 7 project UX release

Applied hosted `rename_project` migration and deployed editable names and in-place fact review as frontend version `227a5d74-3f68-482b-8631-bed2504e3f7a` (previous `a3f20190-0c48-496a-b77a-674684621ec0`). Updated only API `main.py` and `store.py` after comparing host copies; worker and tunnel preserved. API rollback archive and image ID: `/opt/davapprove-releases/project-ux-before/`; retained tag `davapprove-api:before-project-ux`.

Verified 77 backend tests, 21 frontend tests, build and Wrangler dry run; live API health, rename endpoint and frontend asset hashes. Hosted rename smoke check used a rolled-back transaction and preserved the design revision. Security advisor reports leaked-password protection disabled; Auth configuration was unchanged. Remediation: https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection.


Project rename CORS hotfix: the first UX deployment omitted PATCH from allowed CORS methods, causing browsers to report Failed to fetch despite the installed migration. Added PATCH, verified 14 API tests including browser preflight regression, redeployed only API, and verified the hosted OPTIONS request returns 200 with PATCH and the frontend origin allowed. Prior API retained as `davapprove-api:before-rename-cors`; source backup `/opt/davapprove-releases/rename-cors-before/`.

## November 7 county discovery / draft geometry correction

Frontend version `95b1571f-402f-4d20-89a4-76421ff36beb`; API/worker updated with `county_records.py`, the corrected formatted-parcel search and selected county PDF import, draft line/point support and document geometry diagnostics. Backend rollback retained under `/opt/davapprove-releases/discovery-drafts-before/` and image tags `before-discovery-drafts`. 83 backend tests and 21 frontend tests passed, plus build/dry-run. Added 115 unselected county attachment candidates to the test project; no model processing was queued. Original evidence and accepted facts were preserved. Automatic drawing alignment is still limited to supported control fits.

## November 8 shared survey alignment release

Applied hosted `sheet_alignment` migration and deployed frontend version `bbec51ba-37b5-4098-9eab-e6592364f0a2` (previous `95b1571f-402f-4d20-89a4-76421ff36beb`). API now supports deterministic per-sheet registration and authenticated cached page previews. Updated only `main.py`, `evaluation.py`, `alignment.py` and `page_preview.py` on the host after comparing its existing files. Worker and tunnel were preserved. API rollback source/image ID: `/opt/davapprove-releases/sheet-alignment-before/`; retained tag `davapprove-api:before-sheet-alignment`.

Validation: 95 backend tests, 23 frontend tests, production build, Wrangler dry-run, research/report checks, public API health, installed alignment routes and Poppler, and a rolled-back hosted revision-RPC save. Synthetic browser QA verified source-page selection, control matching controls, residual display and raster overlay preview. Real survey registration accuracy remains unbenchmarked. No survey controls or accepted facts were written to the test parcel; no source imports or model jobs were queued. Local database RLS suite was not run because the local PostgreSQL instance requires credentials; hosted RPC smoke validation preserved project state.


## $25 test AI budget and model plan — November 7 follow-up

Authorized cap: $25 shared per UTC calendar month across the hosted test projects, including existing usage/reservations. Local settings, OpenAI admission and SQLite reservation guard now support that cap; lower configured limits remain enforceable. Applied hosted migration `raise_test_ai_budget` (local file `20261108075249_raise_test_ai_budget.sql`) changes the worker-only database hard ceiling to $25 without resetting the ledger. Rollback-only SQL checks verified $6 + $19 reservations succeed and an additional microdollar or oversized limit fails. All 97 backend tests passed.

**Historical activation status (superseded by the cascade release below):** hosted source files and protected `deploy/.env` are staged for $25, but the running worker still has its prior $5 configuration. One active import and ten queued imports were present at the deployment check, so the worker was not restarted mid-parse. The budget increase is not fully effective until the worker is recreated at a safe job boundary. Do not describe this as a live $25 worker limit yet. No new imports or reprocessing jobs were queued by this change.

Only narrow replacements were applied to host `config.py`, `openai_processing.py`, `store.py` and Compose; existing host work was retained. Rollback files (including a protected environment backup) are under `/opt/davapprove-releases/test-budget-25-before`; previous worker image is tagged `davapprove-worker:before-test-budget-25`. When active processing has drained, recreate only the worker using the existing Compose deployment, preserving API and tunnel. Verify `Settings().ai_monthly_usd == 25` inside the new worker and confirm API health. Do not print credentials. The database accepts lower runtime caps, so leaving the old worker temporarily running does not break reservation calls.

Jev + GPT-6.1 Sol low is the revised architecture target, not deployed routing. See `AUTOMATED_PRECHECK_PIPELINE.md` for evaluation and funding decisions. No private documents were sent to Jev and no paid model benchmark ran during this planning/budget change. The security advisor reported an existing leaked-password-protection warning; no database privilege warning was reported for this migration. No authentication settings were changed.


## Jev / Sol cascade — November 8, 2026

The previous import queue drained before deployment (51 completed jobs and one previously failed job; no active queued/running jobs). The fixed reprocessing manifest contains 44 existing originals / 774 pages for test parcel 04260110252000; no new source discovery is part of this run.

Deployed `AI_PROVIDER=cascade`, `AI_MODEL=gpt-6.1-sol`, `AI_MONTHLY_USD=25`; confirmed both provider credentials are present only in the worker. The Jev key is passed as `TYPESAFE_API_KEY`. The OpenAI and TypeSafe ledger uses shared reservations, actual usage reconciliation, and retained uncertain reservations. Reprocessing and comparisons share this cap. The running Cloudflare frontend is `3ba29129-9d65-4d2f-9d6b-96e824c59a48`; public asset hashes match the release build. The API health endpoint returned 200. The existing tunnel was preserved.

See [cascade release](CASCADE_RELEASE.md) for implemented behavior, comparisons and remaining geometry/code-check limits. Source/image extraction uses `precheck-cascade-2026-11-08-v2`, with `source-verification-2026-11-08-v3` for ambiguous source checks. Request hashes include the full prompts/schema, so verification refinements cannot silently reuse an incompatible answer. Paid responses are retained separately from published facts.

Reprocessing: `scripts/reprocess_cascade.py PROJECT_ID /data/cascade-v2-manifest.json` on the protected worker. Supplemental verification: `scripts/verify_cascade.py PROJECT_ID`. Existing document/fact identities, immutable originals and human overlays are retained. Do not clear ledger entries or request caches to force a rerun. Inspect uncertain requests before any retry; source-equivalent cached responses may be reused only after checking the complete request identity. Never restart the worker while either explicit runner is active.

Rollback copies are `/opt/davapprove-releases/cascade-before/source.tgz` and protected `env`; retained image tags are `davapprove-api:before-cascade` and `davapprove-worker:before-cascade`. Recreating only API/worker preserves the tunnel and data volume. Rollback must not erase new evidence or accounting rows. The run is stopped with no active paid requests. See [final corpus results and exact costs](CASCADE_RUN_RESULTS.md): $22.383749 metered corpus processing; $24.929126 shared-ledger total including earlier work, tests and the held uncertain reservation. All 774 pages were extracted; 240 page verification requests await a budget decision. The $25 cap remains unchanged.


### Authorized verification continuation: $35 cap

The user explicitly authorized raising the shared test cap to $35 after the first run stopped at $24.929126. Migration `20261108201906_raise_test_ai_budget_35.sql` preserves the atomic ledger and service-role-only grants while raising the database ceiling. Runtime configuration and its upper bound are updated; the default remains $25 unless configured. The verification/reprocessing runners now read the configured allowance rather than hardcoding $25. Existing usage and uncertain reservations were retained. Thirty-five targeted budget/processing tests passed. Only the idle worker was rebuilt/recreated; API, frontend and tunnel remain unchanged. Pending verification resumes from existing source/fact records and request caches; it does not rerun document extraction.


The $35 continuation finished: all 240 formerly paused source-verification requests completed, all 1,692 blocked observations were checked, and no processing backlog or active requests remain. Incremental model cost was $3.844441. Corpus cost is $26.228190; shared ledger total is $28.773567 / $35, including the unchanged $0.228185 uncertain timeout reservation. All 35 targeted tests passed and API health returned 200. Final snapshot event: `7478141a-8188-4b60-b7b1-d6627f9a9ea4`. See [completed run results](CASCADE_RUN_RESULTS.md). The snapshot writer now stores compact source/validation references and uses an insert with `return=minimal`; larger upsert/returned snapshot writes hit database statement timeouts. Original evidence and provider responses remain retained.

## Provisional drawing rendering — November 8, 2026

Frontend version `17755608-ff96-4190-8523-b56321288372` and API now render grouped native-sheet outlines before review and propose conservative GIS parcel-shape registration. Live corpus: 328 outlines / 133 pages; 22 provisional geographic features. Geometry remains excluded from calculations until the existing reviewed-control requirements are met. Authenticated browser verification showed the original approved site-plan page with five extracted overlays and the geographic barn/access layers. No document reprocessing, paid model calls, database migration or fact-status changes were required. API corpus computation took 0.52 seconds; health returned 200. Production assets match the build (`index-B6LnRMv1.js`, `index-DdZ-Xt37.css`).

Validation: 121 backend tests and 25 frontend tests passed before the final warning-grouping adjustment; 37 targeted geometry/evaluation tests passed after that adjustment. TypeScript/production build, Wrangler dry-run, report regressions and diff checks passed. API rollback image: `davapprove-api:before-provisional-viewer`; prior evaluation module saved under `/opt/davapprove-releases/provisional-viewer-before/`. Worker and tunnel were not restarted. See `SITE_ENVELOPE_VIEWER.md` for remaining registration limitations.


## November 14 beta accounts and bid workspace release

Frontend version `0e5733d7-a8d8-46a3-abc0-37685cb22c03` adds email/password account screens and the separate lightweight bid workspace, including independent agency checks. Initial authentication release: `11a00816-e3ba-4a42-9ebd-a309f1992f19`; previous deployed frontend before this work: `17755608-ff96-4190-8523-b56321288372`. API, worker, database schema, project memberships and email-confirmation policy were not changed.

Both existing confirmed beta accounts retain their original IDs. The requested existing-account password was updated through the Auth admin API and verified by an actual hosted password sign-in, existing-project load and sign-out. No credential is stored in the repository. Operator-generated private links remain available for existing users to choose their own password in **Account & password**.

Validation: 42 frontend tests pass, including registration/confirmation messaging, password recovery, rejected credentials, existing-user password changes, session restoration, logout and stale project/document/image response isolation. Production build and Wrangler dry-run pass; the hosted page loads the final build asset `/assets/index-CmILt4hM.js`. Direct automated HTTP verification returned 403, so browser verification was used; a remote byte-for-byte comparison was not completed. At this initial release, live signup and emailed recovery were not enabled; the Cloudflare email release below supersedes that configuration.

Build note: iCloud offloaded files in the Documents workspace during this release and stalled file reads in Git and Wrangler. The release was built from an isolated temporary local checkout outside iCloud, with the same pinned dependencies and public frontend configuration. Only static production assets were deployed.

## November 14 Cloudflare authentication email release

Deployed `davapprove-auth-email` version `962d77ae-e669-4ea2-ab43-7c3f2a2725e3` and connected the signed Supabase Send Email hook. The existing `haidaa.com` sender is verified and permits arbitrary recipients. Sender: **Davapprove <davapprove@haidaa.com>**. No new domain, DNS changes or billing-plan upgrade. Cloudflare Email Sending uses the account's existing allowances and quotas; see [email operations and pricing sources](../auth-email/README.md).

Frontend version `37fc6b72-3e96-4846-85c3-46f4fc1766ab` enables the email-delivery fallback; prior version `0e5733d7-a8d8-46a3-abc0-37685cb22c03`. Added the missing Compose mapping for `EMAIL_DELIVERY_ENABLED` and recreated only the API container. The background worker and tunnel container IDs stayed unchanged. Protected host rollback configuration is under `/opt/davapprove-releases/auth-email-before/`. The pre-change Supabase configuration and hook secret are stored only in ignored, permission-restricted operator files. No migration, account deletion, password change or project-membership change occurred in this release. Both existing confirmed beta account IDs were checked and preserved.

Validation: 30 hook tests, TypeScript, a successful local Workers-runtime message handoff, 42 frontend tests, production build and deployment dry-run. Hosted hook health and rejection of invalid/incorrectly signed requests pass; valid signatures with invalid payloads return 422 without sending. API health and `email_delivery_enabled=true` verified. Hosted registration/recovery forms are available, and `/assets/index-7LRpzaBc.js` matches the local release bytes. No test email was sent during the configuration release itself. The authorized delivery test and recipient confirmation are recorded below.


### Authorized email test — November 14, 2026

Sent one password-recovery email to the existing user after explicit permission, using the same Supabase client method and production redirect as the app. Supabase returned success at 18:17:58 UTC, and the live Worker logged `auth_email_accepted` for `recovery` with a provider message ID. No password was changed, no recovery link was redeemed, and no test account was created. Protected test records are under ignored `.data/auth-email-delivery-test-*`; no login link or code was printed. The recipient subsequently confirmed receipt in chat. Mail delivery is now verified by the recipient; completing signup confirmation or a password change has not been verified.

## November 14 Bainbridge bid-fee correction

Frontend version `099e4564-314e-4f16-a896-3c50d0e6b10f` (previous `37fc6b72-3e96-4846-85c3-46f4fc1766ab`) adds sourced Bainbridge building, planning/engineering, grading and transportation fee allowances. It introduces editable construction valuation and prior-review inputs, retained in browser-local bids, plus explicit unpriced trade, additional land-use and utility scope. See [bid verification details](BID_ASSISTANT.md#november-14-bainbridge-city-fee-coverage). API, Auth, project records and background worker were unchanged. Validation: engine and valuation-band regressions, geometry, drafts, synthetic DOM, production build/dry-run and live Alder Avenue public screening. The public lookup identified the correct city; fee applicability and the city's final construction valuation remain unconfirmed.

## November 14 municipal bid-fee coverage

Frontend version `e2a755f9-43e6-483f-9c55-9ce9f608cfbf` adds selected Poulsbo, Port Orchard and Bremerton fee schedules, retaining Bainbridge. Silverdale and Kingston stay on county pricing. Poulsbo UTA adds a development-standards check; ambiguous city boundaries withhold local fee calculations. Review [coverage and source limits](BID_ASSISTANT.md#november-14-remaining-municipal-coverage), especially Poulsbo's school-fee conflict and January 2027 impact-fee transition. Quotes remain editable and missing scope remains visible.

Validation: data bundle check, city/UGA and fee-formula regressions, geometry, drafts, synthetic DOM, production TypeScript/Vite build and Wrangler deployment dry-run. Live GIS returned the expected four city codes and unincorporated UGA/UTA names, using only jurisdiction attributes. The six changed hosted bid assets matched local release bytes. The main application bundle remains `index-7LRpzaBc.js`; API, auth, accounts, records, background processing and approval workflow were not modified. Prior frontend version `099e4564-314e-4f16-a896-3c50d0e6b10f` is the rollback target; a frontend rollback does not erase browser-local bids.

## November 15 King and Skagit bid release

Live frontend version `49a4e242-8829-4984-b24b-6c019ee2c927` adds King and Skagit county packs, selected municipal fee schedules, independent agency routing, regional map footprints and explicit unconfirmed siting. The pre-release rollback version is `e2a755f9-43e6-483f-9c55-9ce9f608cfbf`. The main React bundle remains `index-7LRpzaBc.js`; no API, authentication, database or approval-workflow deployment was needed.

Public reference supplements are content-addressed and cached immutably; the manifest and shared data revalidate. Verified hosted cache headers and byte equality for the manifest, shared library, both county bundles and regional client modules. The current King supplement is `e65bed8578186e06` and Skagit is `eee08df0c079f82e`. See [coverage, limits and storage design](BID_ASSISTANT.md#november-15-2026-king-and-skagit-beta-packs). Kirkland building/planning rates and untranscribed municipalities remain quote-needed; these are not complete municipal cost catalogs.

Validation: 42 application tests; bid engine, geometry, saved drafts, regional routing/fee/source-revision tests, synthetic DOM and report checks; production build and pinned Wrangler dry-run. Twelve live parcel/boundary fixtures passed, including unincorporated areas in each county. Live browser checks verified Seattle screening, switching to Skagit, normalized Burlington address search, editable valuation, saved-bid reload and explicit unconfirmed map labels. The unavailable FEMA service stayed unknown. Full fixed regulatory buffers and permit-status reconciliation remain outside these packs. Tests for regional packs are included in CI; the public GIS smoke test is opt-in to avoid making CI depend on agency uptime.

### Account-backed bids — November 15, 2026

Migration `20261116071352_account_bids.sql` adds private bid snapshots, version-checked saves and owner-managed sharing with existing confirmed accounts. The frontend uses the signed-in Supabase client through a same-origin frame bridge; no new API/server service, paid plan or email setup is required. Existing projects and memberships are unchanged. Do not remove the migration as a frontend rollback: keep saved account bids and memberships intact. Earlier clients still use their browser drafts; ask testers to refresh before editing and explicitly import those drafts once.

Validation: 66 frontend tests, all bid/research checks, disposable-database migrations and project/bid RLS checks. Hosted transactional checks passed for creation, collaboration, stale saves, revocation and anonymous denial; test data was rolled back. Signed-in Chrome verification showed the private bid selector, prior-project access and explicit legacy-import control. All five GitHub checks passed. No actual collaborator invitations or email were sent. The security advisor adds no new findings; its pre-existing leaked-password-protection warning is unchanged ([Supabase guidance](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)).

## November 23 private beta release

Production and preview serve Worker version `53be96cc-254c-45f6-a4a8-d1abfb4f3eca`. The Auth Email Worker uses version `3785716b-c6f0-4dcc-ba47-9b8f8dae7276` and sender `davapprove@davapprove.com`. Cloudflare verified the sending domain and published SPF, DKIM, DMARC and bounce MX records.

Live checks exercised one-time links on both hosts, rejected a reused link, enforced the invitation on an authenticated account, served a Kitsap estimate and cited report, reopened its stored map snapshot, and logged county-only demand from both web and MCP. The sample report reported partial map coverage. Synthetic accounts and event rows were removed. No delivery test email was sent to a tester.

## Pierce and Kirkland bid release — November 23, 2026

Production and preview served Worker version `d087b1fb-440c-43b3-afb8-c3342653213d`, based on the deployed private-beta source `445824d`. Rollback target: `53be96cc-254c-45f6-a4a8-d1abfb4f3eca`. This release adds Pierce County routing, nine municipal profiles including shared Auburn, independent authority/hazard screens and Kirkland fee formulas. [Source review and limits](PIERCE_KIRKLAND_SOURCES.md) documents each schedule and unresolved scope.

Current regional revisions are bundled into the Worker by the existing build step. Pierce FIPS `53053` is supported in the web coverage selector and MCP. Hosted source packs remain inaccessible, while applicable citations and editable allowances appear in detailed reports. No database migration, account provisioning, email, backend container or authentication-policy change was made by this release.

Validation: all bid data, engine, regional, geometry, drafts, search, guidance, exports, summary and DOM checks; 79 frontend tests; two private-worker integration tests; TypeScript/Vite build and Wrangler dry-run. Nine live civic parcel boundary fixtures passed across Pierce jurisdictions. Full upstream screening was checked for Tacoma and Graham, including explicit unknown status when a tribal-land service timed out. Live production/preview HTML and application script match the local release bytes, anonymous API requests are rejected, and rule/pack URLs return 404. Browser inspection confirmed the sign-in page; no authenticated end-to-end browser report was run in this release. Server report tests cover Pierce/Kirkland amounts, attached citations and provisional geometry without changing account data.

Worker version `a5f5d2d3-fbcd-46f6-a9a3-4139e9e8a00b` moved report issuance to Supabase. A live Kitsap estimate produced one saved bid from two concurrent issue requests. A second invited account could not use the reference or open the bid. Reopening twice preserved the estimate and map timestamp and left the account with one saved bid.

The Hetzner domain release uses Cloudflare Worker version `39b9a59d-f7bb-4dc5-ac04-4f52d0d83a29`. Both HTTPS health endpoints and app-origin preflight passed. A real invited Supabase session screened a Kitsap parcel, issued one report from concurrent requests, and reopened the original snapshot. The MCP listed all three tools, produced an estimate link, and recorded confirmed unsupported geography in the shared table. Synthetic accounts, bids, and events from the checks were removed.

## November 28 public estimate gate release

The hosted site at https://davapprove.com opens on the estimate form. The browser uses the engine at https://api.davapprove.com for estimates and shares its rolling hourly guest quota with the public MCP endpoint. The engine stores the quota on the named `guest_estimate_quota` volume. Address lookups do not use this quota.

The Worker requires a confirmed account for detailed and saved reports. Saved reports are read with the user's bearer token and existing row-level access rules. The Worker still enforces the invitation requirement on the private project API. Confirmed email signup is enabled through the existing Auth email hook.

Cloudflare version `f086b215-d061-4c9a-bc70-c5a64add44e4` is the final landing update. The pre-release Worker version is `39b9a59d-f7bb-4dc5-ac04-4f52d0d83a29`. The retained engine image is `davapprove-engine:before-guest-estimates`, with the pre-release source and image ID at `/opt/davapprove-releases/guest-estimates-20261129/base/`. A full rollback restores the previous Worker, engine image and Compose configuration, and sets Supabase Auth `disable_signup` back to true. Retain the quota volume and existing accounts.

## Report purchases and account deletion

The production app is the Cloudflare Worker `davapprove-preview` on davapprove.com. It uses the dedicated Hetzner screening engine for fresh reports and Supabase for report ownership and payment grants. Account settings lists owned report titles for deletion even after paid access expires. Deleting an account cancels its app-specific Stripe customer’s subscriptions, removes project storage through the Storage API, then deletes the Auth identity and dependent database rows.

The Stripe account is brickedy. The report and monthly products are `prod_davapprove_full_report` and `prod_davapprove_monthly`. Live prices and the dedicated cancellation portal configuration are in the Worker configuration. The sandbox equivalents are `price_1UhOHrAsuvb7IMOUypGvZVy1` and `price_1UhOHsAsuvb7IMOUWP4KTmvV`. Use independent database and Stripe environments for test traffic.

The Worker accepts signed Stripe events at `/beta-api/stripe-webhook`. It grants purchases after successful payment and uses the paid invoice timestamp for the 30-day cancellation cutoff. Standalone purchases are scoped to the buyer, parcel and project inputs. The buyer can reopen that scope after subscription expiry. Beta invitations use the existing operator-issued sign-in link and server-managed beta entitlement.

The live webhook endpoint is `we_1UhOeSA6ktvpKM8HT5MvYrZb`. Configure its signing secret as `STRIPE_WEBHOOK_SECRET` and the live restricted Stripe API key as `STRIPE_API_KEY` on the Worker. Grant the key access for customers (including deletion), Checkout Sessions, subscription reads and Billing Portal sessions. The engine uses its existing Supabase service credential and does not need the Stripe key.

The deletion release was verified on davapprove.com with a disposable account. For paid checkout rollout, deploy the engine with the permission check before directing traffic to the purchase Worker. Verify that the selected Worker version binds both secrets, since adding a secret creates a new version. An unentitled confirmed account should receive 402 at both the Worker and direct engine report endpoints.

Paid checkout is live on davapprove.com as of November 29, 2026. Worker version `c3ca0c9c-c656-4986-ba17-e01b6907004a` serves the purchase flow, and the production screening engine runs the verified `report-payments` image. A confirmed disposable account received HTTP 402 from both full-report entry points before purchasing, opened separate live Checkout sessions for the $39 report and $79 monthly subscription and opened the billing portal. The test ended by deleting the account through the production endpoint without submitting a payment.

## Snohomish fee follow-up — November 30, 2026

PR 3 was already merged. PR 4 merged as `07018d0`. Release `4b965700fd97f294c497ae62cfc2c99a1aa1d4d0` combines that fee update with the already-live billing/account-deletion commits through `001e5ef`, which had not reached remote main. Both histories are now on main. No new website copy, database migration, account changes or billing configuration changes were deployed.

The active Worker is `0a5cada9-42ab-4b7c-a63b-f63086784d4b` on davapprove.com and the workers.dev preview. Its compiled code contains `wa-snohomish.5ff243828408c435.json`; the existing billing bindings and secrets remain attached. Frontend assets were retained from the verified live billing build (`index-B9_w9h5q.js`, `index-dLuO1tWY.css`), while Worker reference packs were regenerated. Production and preview JavaScript bytes were compared with the pre-release live asset. No frontend copy/layout change was needed.

Hetzner runs `davapprove-engine:snohomish-fees-4b96570`, image `sha256:35bd65eef3deeddb113f23b1cb71f497cdc0fc71ccb0c56f0bc47040ded9b8e9`. The image was built from an exact Git archive under `/opt/davapprove-releases/snohomish-fees-4b96570/source/`. Only the engine container was recreated; the API, background worker, proxy, environment and persistent quota volume were preserved. The changed bid data/build files were also applied to `/opt/davapprove` for subsequent builds.

Validation: 85 frontend tests, 19 hosted-engine tests, four Worker tests, data freshness check, bid engine/geometry/Snohomish/quick-summary tests, production build and Wrangler dry-run. Synthetic reports executed inside the running production engine at a $550,000 construction valuation returned building/review components of $11,340.15 for Edmonds, $8,310.26 for Sultan, $8,448.50 for Granite Falls and $9,855.76 for Woodway, with citations and map results present. These are component checks, not complete project bids or new live GIS screenings. Public app/preview and API/MCP health checks passed. Private reference-pack URLs remained unavailable and unauthenticated report access remained rejected. No purchase or account mutation was used for these checks.

Rollback targets: Worker `c3ca0c9c-c656-4986-ba17-e01b6907004a`; engine tag `davapprove-engine:before-snohomish-fees-4b96570`. The release directory holds the previous image ID, source archive, build log and `previous-bid-data.tar.gz`. Restore the retained image and prior bid data for an engine rollback; preserve environment, accounts, billing records and volumes.

## Public discovery and limited MCP evidence · December 1, 2026

The public homepage, coverage and MCP guide run on the application Worker. Its version `65569f4a-5883-448f-8ce7-64c10f3d9222` includes paid reports and the Snohomish fee release. The research Worker version is `47e7efeb-2d96-41de-9669-4c09f3b018f1`. The research builder lives in the separate research checkout. The exact change for that checkout is preserved in [the navigation patch](../distribution/research-mcp-navigation.patch).

MCP 1.1.0 runs in the healthy engine image with ID prefix `67814740929a`, built on the deployed Snohomish image. Estimates return at most one official source for an eligible priced base agency allowance. Selection uses the underlying fee record, suppresses unresolved authority and preserves missing-evidence warnings. The full report still requires an entitlement. The [MCP guide](https://davapprove.com/docs/mcp/) describes public access. The [interview scorecard](mcp/interview-scorecard.md) records observed client behavior and open client tests.

Run `node scripts/check_public_discovery.mjs` after deploying either site or the engine. It reads public URLs, checks private-route exclusion and anonymous report denial, and reconciles the coverage page with the live protocol. For a local estimate that exercises the source and uncertainty fields without recording test demand, use the synthetic interview fixture in the scorecard.

Pre-release rollback points are application Worker `0a5cada9-42ab-4b7c-a63b-f63086784d4b`, research Worker `559d712f-16a2-4781-9b6e-192c320f942c`, and engine image `davapprove-engine:before-public-search-v110`. The original two engine source files and proxy configuration are retained under `/opt/davapprove-releases/public-search-mcp-v110/before/`. The Caddy config is a single-file bind mount. Preserve the mount inode when restoring its content and validate before reload. A rollback decision must account for any subsequent deployments.

The owner will verify the Google and Bing properties and submit the [apex sitemap](https://davapprove.com/sitemap.xml) and [research sitemap](https://research.davapprove.com/sitemap.xml). Record each engine’s first indexed date and selected canonical. The prepared registry metadata remains a draft until public distribution is requested.

## Thurston county and municipalities — December 1, 2026

[PR 5](https://github.com/ZuchGuillotine/davapprove/pull/5) merged as `c829cc0913a8892fe34b2b22794519254ec4b06c`. It adds the county and all seven municipal authority profiles, sourced fee components, independent federal tribal-boundary probes and prairie/habitat review overlays. [Source review](THURSTON_SOURCES.md) and [retrieval hashes](THURSTON_SOURCE_AUDIT.json) document the limits, including Rainier's missing adopted fee exhibit and ambiguous published valuation bands. The county supplement is `wa-thurston.ec38da15fff7a6fd.json`.

The deployment preserves the already-live public discovery/MCP source through `c153d57`; that committed local release was incorporated before building so it could not be rolled back by a main-based deployment. Main now contains both releases. Existing application JavaScript/CSS and MCP guide matched live bytes before deployment. Only the automatically generated supported-county listings changed in the public HTML; no additional marketing copy was authored.

Cloudflare application Worker version: `4c749b10-0f2b-4ca8-9e80-05012eb05df2`, on davapprove.com and preview. Existing Stripe, Supabase and other bindings remain attached. No database migration, account modification, email, purchase or billing change was needed.

Engine image: `davapprove-engine:thurston-4c900bc`, ID `sha256:063200bd989abf1413f6216a1bfbb99a3acde92ccbd6f262c00cacfdc654ca9d`. Built from the exact tested Git archive at `/opt/davapprove-releases/thurston-4c900bc/source/`; the merge commit has the same runtime tree. Only the engine container was recreated. API, background worker, tunnel, proxy and persistent quota volume were preserved. Bid reference data and regional adapters in `/opt/davapprove` were updated for future builds.

Validation: 86 frontend tests, 22 engine tests, eight Worker tests, county/bid/geometry/summary/draft/export regressions, the new Thurston tests in CI, production build and Wrangler dry-run. All eight live jurisdiction fixtures passed. Post-deployment synthetic component checks in the running image verified Olympia, Lacey, Tumwater, Yelm and Bucoda calculations and citation/map output. A fresh Olympia public civic parcel screen executed inside the production engine returned the expected $10,029.65 building/review component for the synthetic $550,000 / 2,400-square-foot new-home scope, with 42 citations and 20 map layers in about 12 seconds. This validates retrieval/calculation, not a permit determination or complete project cost. No tester account or saved report was changed.

Production/preview metadata exposes Thurston FIPS 53067 without private fee/citation packs. API and MCP health pass. `scripts/check_public_discovery.mjs` verifies all six supported counties, MCP 1.1.0, public routes and anonymous full-report rejection. Direct pack URLs remain 404. Both PR CI runs and the merged-main run passed.

Rollback: Worker `65569f4a-5883-448f-8ce7-64c10f3d9222`; engine tag `davapprove-engine:before-thurston-4c900bc`, ID `sha256:67814740929aabe6d980925a07d61364757b25707917ce2bf4281e858a04216b`. The release directory contains `previous-image.txt`, `previous-bid-data.tar.gz`, build log and pre-deployment container IDs. Restore the retained image/reference data without replacing environment files or deleting account, billing or quota data. Consider any newer deployment before rolling back.

## Public MCP 1.2.0 and registry publication · December 1, 2026 (Pacific)

The [official registry record](https://registry.modelcontextprotocol.io/v0.1/servers/com.davapprove%2Fresidential-permit-screening/versions/1.2.0) is active and discoverable by name. The canonical site serves the public domain verification record. The owner submitted the search sitemaps. Indexing and host marketplace approvals are separate outcomes. The [public guide](https://davapprove.com/docs/mcp/) describes the five tools, ADU prompt, scoped source preview, progress, and free screening budget.

The application Worker is `e23cd561-bf3d-46ab-89f0-e0e42705cdaf`. The running image is `davapprove-engine:mcp-beta-ed2d116`, ID `sha256:3541903fc093868eee1414aaa207e88b2f85fcb15686a667c0face0830ab81ae`. The tested runtime is in commit `ed2d116`. The proxy was validated and reloaded in place. Only the engine container was recreated. Successful anonymous MCP screens use a separate SQLite counter in the existing quota volume. The initial budget is 60 successful screens per outgoing network per rolling hour. Coarse tool and client-family events include outcomes, quota hits and duration. Estimate events include attempted layer IDs and failed checks for calculating layer failure rates. The service cannot observe questions that never invoke a tool.

Live verification covered six counties, nine project types, five tools, the ADU prompt, registry/version/transport parity, public canonicals and anonymous full-report denial. A hypothetical ADU at Olympia City Hall resolved from a spelled-out address. The issuing-office call returned Olympia in 3.8 seconds. The estimate streamed its first progress notification after 0.6 seconds and finished in 9.1 seconds. Its 20 map statuses retained the unread FEMA layer and recorded that the secondary published copy returned no mapped feature. This left flood status unresolved. The professional screen took 20.8 seconds. These are single-call observations. At Port Orchard City Hall, a hypothetical scoped ADU returned [the city fee reference](https://www.portorchardwa.gov/DocumentCenter/View/550), a null city zoning designation and five quote-needed items. A partial street address asked for confirmation. The [interview scorecard](mcp/interview-scorecard.md) records an unbranded client selection.

To roll back the full release, the prior application Worker is `4c749b10-0f2b-4ca8-9e80-05012eb05df2` and the prior engine tag is `davapprove-engine:before-mcp-beta-8a801c6`. The original runtime files, proxy configuration, source manifest and additions list are retained at `/opt/davapprove-releases/mcp-beta-8a801c6/`. The exact final engine build is under `/opt/davapprove-releases/mcp-beta-ed2d116/source/`. Retain account and quota volumes. Preserve the bind-mounted Caddyfile inode when restoring its content. Coordinate any service rollback with the public registry record and domain proof. Check for newer deployments before using these targets.

## Estimate page motion — December 13, 2026

Commit `d34bf1e` adds motion to the public estimate pages: view-transition hand-offs between the project brief, its summary and the result; cross-document transitions between `/`, `/homeowner` and `/coverage/`; scroll-linked survey contours, header and card motion; pointer spotlight and press feedback; and a tweened estimate range. All of it is off under `prefers-reduced-motion`. No copy, data, API, engine, database or billing change.

The live Worker carried the unpushed `codex/mcp-beta-feedback` release (`19fde43`, MCP Registry proof and address confirmation), which was not on main. It was merged into main as `d03762c` before building, so this main-based deployment kept it. `/.well-known/mcp-registry-auth` still serves the proof.

Build note: the current frontend is built **without** `VITE_ENGINE_API` or `VITE_API_URL`; estimates use the same-origin `/beta-api`. A rebuild of `19fde43` with no engine variables reproduced the live `main-CnQddlq5.js` and `main-Bs-T29Lq.css` byte for byte. The engine variables in the older Hetzner section produce a different bundle.

Cloudflare application Worker version: `ae28b2e4-b818-4a5f-86ae-72fc012eaf6b`, on davapprove.com and preview. Live `main-DsUOejBF.js` matches the release build.

Validation: 86 frontend tests, nine Worker tests, 46 engine tests, report logic and bid-assistant engine/geo/quick regressions, production build and Wrangler dry-run. After deployment, `scripts/check_public_discovery.mjs` verified public routes, account gates and MCP 1.2.0 coverage for six counties and nine project types.

Rollback: Worker `e23cd561-bf3d-46ab-89f0-e0e42705cdaf`. Engine, API and data were not changed. Consider any newer deployment before rolling back.

## Yakima, Whatcom and Benton — December 13, 2026

[PR 6](https://github.com/ZuchGuillotine/davapprove/pull/6) adds three counties and all 26 incorporated municipalities (29 jurisdiction profiles); [PR 7](https://github.com/ZuchGuillotine/davapprove/pull/7) replaces Benton's production-inaccessible municipal boundary endpoint with the independently verified WSDOT/OFM polygon service. Final runtime source is `33c3e3d`, merged as `4e17e7e` with the same runtime tree. Both PR and merged-main checks passed. The existing estimate-motion and public MCP Registry releases were incorporated before deployment.

The [coverage audit](YAKIMA_WHATCOM_BENTON_COVERAGE.md) records sources, retrieval/OCR methods, independent authority checks and fee gaps. Fourteen profiles have verified building/review calculations; two more have building-only calculations; thirteen retain explicit building quote gaps and any separately verified components. These are component subtotals, not complete project costs. Source packs are content-addressed and loaded by county; no permit-history ingestion or database migration was added.

Application Worker: `02cc067b-d71f-49ab-9cdc-4e4486f8d91e`, serving davapprove.com and preview. It preserves the existing account/billing bindings and estimate-page motion. Engine: `davapprove-engine:three-counties-33c3e3d`, image `sha256:35a294c7b36c016eb280b903f04e32183c09eccebc8cba07c74151056aecf94e`. The exact Git archive was built under `/opt/davapprove-releases/three-counties-33c3e3d/source/`. Only the engine container was recreated; API, background worker, proxy, tunnel, environment and persistent quota data were preserved. Runtime source was overlaid into `/opt/davapprove` for future builds after taking a backup.

Validation: 86 application tests, 46 hosted-engine tests, nine Worker tests, all bid/geometry/county/UI regressions, the new 29-profile project-type and authority tests, production build and deployment dry-run. Live GIS contracts and all 26 city names were verified. Fresh civic-parcel reports inside the deployed engine resolved Yakima, Bellingham and Richland. At a hypothetical $550,000 construction valuation their building/review components were $5,409.74, $4,310.53 and $5,734.06, respectively. These checks took approximately 8.1, 4.1 and 16.8 seconds in one observed run. Flood retrieval failed for those production checks and remained unknown; Benton county zoning also timed out and remained unknown. These fixtures verify retrieval/calculation, not residential eligibility of civic properties.

Production and preview expose nine county records without private fees or citations. Direct private bundle URLs return 404, anonymous detailed-report access remains denied, and API/MCP health checks pass. `scripts/check_public_discovery.mjs` verified public routes, account gates, the registry record, MCP 1.2.0, nine counties and nine project types. No tester account, saved bid, purchase or email was changed.

Rollback targets preceding this work: Worker `ae28b2e4-b818-4a5f-86ae-72fc012eaf6b`; engine tag `davapprove-engine:before-three-counties-33c3e3d`, image `sha256:3541903fc093868eee1414aaa207e88b2f85fcb15686a667c0face0830ab81ae`. The final release directory contains `previous-runtime.tar.gz`, previous image/container records, build log, and pre/post deployment verification output. Restore the retained image and source together, preserving environment and account/quota volumes. Check for subsequent releases before rollback.

## December 27, 2026 — first report and live pricing

Worker 99437dde-74ca-40da-a1f6-605d60536f58 uses Stripe Checkout inline USD prices on the existing Davapprove products. The report is $19 and unlimited monthly access is $49. The monthly price ID in Wrangler is retained for legacy invoices only. Existing signed $39 purchases are still honored. Two live Checkout sessions verified the amounts and were expired without payment. Fulfillment was tested with fixtures.

The first_report migration records one free scope per confirmed account in private.first_reports when the saved report is issued under the account lock. Reopening that scope is free. Deletion does not reset the allowance. Prior purchases, paid subscriptions and operator-issued invitations retain their own access rules.

## December 27, 2026 — ten more Washington counties

The [coverage register](TEN_COUNTIES.md) lists 84 new local profiles, including both portions of Woodland. Of those, 31 include a base building component, six have a building contingency only, five include other local components alone, and 42 require a local quote. The fee year needs review on January 1, 2027.

Runtime commit `df2812a` on `codex/next-ten-wa` extends the deployed checkout `e269cab`. [Push checks](https://github.com/ZuchGuillotine/davapprove/actions/runs/52227333098) passed. The Worker on davapprove.com and preview is `2b55b4f2-e379-4f13-91aa-eebfaf136847`. The engine uses `davapprove-engine:ten-df2812a`, image `sha256:a5c520d866dcd1785f48326c8aaabe5f694f9baee350ac8d4c26c746054621a0`. The deployment only recreated the engine and preserved the guest quota volume. Billing bindings were retained.

All ten public civic parcel lookups passed on the site. Before and after promotion, the engine resolved each expected city, preliminary zone and address. The primary FEMA request failed on the host for all ten, although successful locally. Flood status stayed unknown. The public directory, MCP and preview reported 19 counties. Anonymous full reports returned 401 and private bundles returned 404. The application, engine and Worker suites passed 88, 46 and 11 tests respectively, in addition to the bid regression scripts.

The previous Worker is `5d1ff21a-4ac0-426b-8325-7c29bfb876a1`. Engine rollback materials are under `/opt/davapprove-releases/ten-df2812a/`, including `previous-runtime.tar.gz`, image and volume identifiers, verification and build logs. The previous image has tag `davapprove-engine:before-ten-df2812a`. Check for later releases before restoring either service.

## December 27, 2026 — local fee follow-up

Release `5644730` on `codex/next-ten-wa` added 100 fee items in 29 of the 42 previously quote-only jurisdictions. The [jurisdiction register](TEN_COUNTIES.md) and [evidence register](research/2026-12-27-local-fees.json) distinguish the seven base building calculations, six conditional calculations, 16 partial schedules and 13 outstanding local quotes. Examples from other cities stay outside both totals.

[Push checks](https://github.com/ZuchGuillotine/davapprove/actions/runs/52237444658) passed. The release image passed the synthetic test across all 84 routes. The production engine resolved a civic sample in each new county before and after promotion. The FEMA layer failed on all ten post-release samples and the reports returned unknown for flood review. Verify flood exposure manually before relying on a flood-related cost. All ten live public searches passed. Site, preview and MCP retained 19 counties. Anonymous report access returned 401 and the private bundle returned 404.

The Worker moved from `56f609bf-4c11-478f-8bda-1e6f37c5a949` to `a5d91ecb-3f38-4cc3-91ff-f91a14be2638`. The engine image is `sha256:fa8e9f7cbac6cd4085724d0315cd1568da58fe30397f2abded92f8632cf6ef00`. The previous image is tagged `davapprove-engine:before-ten-5644730`. Runtime backup, build and verification logs are in `/opt/davapprove-releases/ten-5644730/`. The quota volume stayed attached.
