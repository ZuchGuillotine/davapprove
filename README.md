# davapprove

December 27, 2026 — [Ten-county bidding coverage and source register](docs/TEN_COUNTIES.md) with all 73 municipalities, fee scopes and remaining quote requests.

December 13, 2026: [Yakima, Whatcom and Benton source/coverage audit](docs/YAKIMA_WHATCOM_BENTON_COVERAGE.md), including all 26 municipalities, fee gaps and verification.

Property-development feasibility and approval coordination, starting with Kitsap County, Washington.

## Public estimates and beta reports

The professional and homeowner landing pages offer free parcel estimates in Kitsap, King, Skagit, Pierce and Snohomish counties. A confirmed account can open the cited report free during beta. Invited testers can save and share bids. [Davapprove](https://davapprove.com) · [Beta operations](docs/operations.md#public-estimates-and-beta-reports)

## Bid-first workflow

The hosted workspace screens parcel maps and permit summaries, ties agency requirements to their sources, and saves editable cost allowances to the tester's account. It can export a client memo and a preliminary parcel map. The separate project workflow remains behind its feature flag. The [Bid Assistant documentation](docs/BID_ASSISTANT.md) describes source coverage and verification limits.

## Start here

- **[Product strategy and beta plan](docs/PRODUCT_STRATEGY.md)**: beachhead, deferred features, MCP and public-view plans, beta metrics and national expansion approach.
- **[Bid Assistant](docs/BID_ASSISTANT.md)**: put in a Kitsap, King, Skagit, Pierce or Snohomish parcel and a project type, get the agencies involved, a sourced permitting cost range and a provisional constraint map. See [Pierce and Kirkland source review](docs/PIERCE_KIRKLAND_SOURCES.md) for the preceding expansion. Run `node bid-assistant/server.js` and open http://localhost:8080.

- [Snohomish bid coverage: municipal sources, limits and verification](docs/SNOHOMISH_SOURCES.md)

- [Automation-first permitting pre-check direction](docs/AUTOMATED_PRECHECK_PIPELINE.md)
- [Test-parcel pipeline results and AI costs](docs/CASCADE_RUN_RESULTS.md)

- [MVP product requirements](docs/MVP_REQUIREMENTS.md)
- [Feature 1 sprint plan and source coverage](docs/FEATURE_1_SPRINT_PLAN.md)
- [Application architecture and hosting budget](docs/APP_ARCHITECTURE.md)
- [Development agent prompts](docs/DEVELOPMENT_PROMPTS.md)
- [Project context and desktop handoff](docs/PROJECT_CONTEXT.md)
- [Interactive Kitsap approval dependency report](docs/research/Davapprove_Kitsap_Approval_Dependency_Graph.html)
- [Node register and sources (JSON)](docs/research/kitsap-node-register.json)
- [Agent project guidance](AGENTS.md)

The report includes 43 node templates, four graph views, three synthetic blocker demonstrations, professional-versus-owner requirements and 60 linked primary references. Research date: November 5, 2026. It distinguishes documented requirements, proposed workflow rules and items needing agency confirmation.

Download or open the HTML locally in a browser to use the diagrams and interactive demonstrations; GitHub's file view displays source. The report is self-contained and makes no runtime network requests. It is a research reference, not parcel-specific approval software.

## Rebuild and check the research report

Requires Python 3, Graphviz (`dot` on PATH), and a modern Node.js version (18 or newer). The research generator needs no Python or npm packages; the application has separate dependencies described in the operations guide.

```sh
python3 scripts/build_kitsap_report.py
node tests/report_logic.test.cjs
```

The generator writes the HTML and JSON under `docs/research/`. The checks verify synthetic blocker behavior, IDs, source references, internal links and consistency between embedded and exported data. They do not validate law or browser layout.

Bid assistant checks (no dependencies; the last one needs network):

```sh
node tests/bid_assistant_geo.test.cjs
node tests/bid_assistant_engine.test.cjs
node tests/bid_assistant_drafts.test.cjs
node tests/bid_assistant_regions.test.cjs
node tests/bid_assistant_snohomish.test.cjs
node tests/bid_assistant_ui.test.cjs # requires web dependencies
node tests/bid_assistant_live.cjs
node tests/bid_assistant_regions_live.cjs # optional regional GIS checks
```

## Sync the existing desktop checkout

Use the existing local Davapprove folder. First inspect:

```sh
git remote -v
git status --short --branch
git fetch origin
```

The intended remote is `https://github.com/ZuchGuillotine/davapprove.git`.
If the checkout is on `main`, has no conflicting local work, and can fast-forward:

```sh
git pull --ff-only origin main
```

If local commits or changes exist, reconcile them before integrating. Do not reset or overwrite the desktop work. Have desktop Codex read `AGENTS.md` and `docs/PROJECT_CONTEXT.md` after syncing.

Repository files and durable guidance are shared through Git. This does not merge separate app projects or chat histories. See [OpenAI's project documentation](https://learn.chatgpt.com/docs/projects) for the distinction between conversation sync and local folder access.
