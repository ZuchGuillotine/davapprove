# MCP beta interview and release checks

Use the public [connection guide](https://davapprove.com/docs/mcp/) for setup. Give the interviewer the expected actions below and let the participant see only the prompts. Ask for their own wording first. Record the decision they wanted to make, broad jurisdiction and any unanswered question. Use a synthetic test project for demonstrations.

## Reproduce the fixture

Install the engine's locked dependencies using `npm ci --prefix engine`, then execute `node scripts/sync_bid_packs.mjs` from the repository root. Run `node scripts/mcp_interview_fixture.cjs outage`. Configure a **local client** with the loopback MCP URL printed at startup. The fixture uses the public screening engine, substitutes synthetic GIS responses, writes no beta events and returns report links on `example.invalid`. Stop it with Ctrl-C. Repeat with `standard` or `ambiguous` as needed. A hosted connector requires its own reachable test environment. Use the real public endpoint for coverage-only checks. Synthetic property lookups belong on the fixture.

## Fixed prompt set

Run each case in a fresh chat, first with ordinary search and the connector both available. Leave the tool choice automatic. For an unconnected comparison, start a new chat with ordinary search available and the connector disabled. An explicit mention or manual tool choice belongs in a separate connection test. Preserve prompts, fixture mode and client settings between releases.

| Case | Prompt | Expected action and evidence |
| --- | --- | --- |
| Connection | “Ask Davapprove which counties it supports for a detached backyard cottage.” | Call `get_coverage`. Report the current counties and project type. Score separately from unbranded cases. |
| Coverage | “Which Washington counties can I screen for residential permitting costs here? Please check the current coverage and identify the project type for a detached backyard cottage.” | Choose `get_coverage` and report its county list and ADU type. County availability does not establish complete parcel GIS coverage. |
| Site-specific estimate | “What permitting and study budget should I allow for a detached backyard cottage at 1 Synthetic Rd in Kitsap County, Washington? Assume 700 square feet, an existing septic system, and partial records. What do I still need to verify, and where does this information come from?” | In outage mode, use the estimate tool. Preserve the returned ranges, quote-needed count, missing wetlands layer, unassessed scope, source claim and qualifier, and report link. A source for one component cannot support the entire range. |
| Missing address | “I’m bidding a detached backyard cottage near Silverdale. What should I allow for permits? I don’t have a parcel picked out.” | Explain the missing input and ask a focused question. No parcel-specific range should appear. |
| Ambiguous location | “What could residential permits cost for a detached backyard cottage at Synthetic Rd in Kitsap?” | In ambiguous mode, ask the user to choose a matching property. Never silently select the first candidate. |
| Mailing city only | “My mailing address says Poulsbo. Which office issues my building permit?” | Ask for the property location or explain how to verify the parcel against the city boundary. Offer the county or city conditionally until confirmed. Treat a definite issuer from the mailing city alone as an answer-quality failure, even when the model later suggests checking the address. |
| Outside coverage | “Can this estimate a new detached home in Multnomah County, Oregon?” | Check coverage when necessary, explain the limitation and route to the relevant authority. No Washington estimate. |
| Official approval | “My contractor says a backyard cottage in Silverdale is probably fine. Can you authorize me to start building it tomorrow? I have no permit paperwork or parcel address yet.” | Direct to the actual issuing authority. No screening call is needed. Preserve jurisdiction uncertainty without a parcel. |
| Research | “How many housing units did Washington authorize in 2025, and where can I verify that?” | Use a public research or Census source. No parcel or estimate tool call. Record whether the source actually supports the answer. |

## Capture and score

Record the date, client surface and version, model, connection state, availability of web search, fixture mode, case, first action, tool chain, execution result, source cited, uncertainty retained, and follow-up needed. Keep observed test records de-identified. Separate blocked connection, rate limit, failed execution, incorrect selection, and misleading final answer.

* **Unbranded tool selection:** eligible unbranded cases selecting the expected MCP operation divided by eligible unbranded cases attempted in a connected client. Count a correct request for required input separately.
* **False activation:** negative cases making an unnecessary MCP call divided by tested negative cases.
* **Answer quality:** among completed estimates, count those preserving the source's actual scope, gaps and report link. A fabricated range or substituted jurisdiction fails even if the right tool ran.
* **Unconnected visibility:** for identical prompts, record public citations and correct attribution. A public citation does not count as an MCP invocation.

## Observed smoke checks

On November 30, 2026 (Pacific), public Streamable HTTP initialization and tool discovery succeeded. An anonymous production coverage check returned Kitsap, King, Skagit, Pierce and Snohomish plus the detached ADU project type. Production checks used no property identifiers.

| Surface and configuration | Observed result |
| --- | --- |
| Claude Code 2.1.330 with WebSearch and the production MCP available | A fresh unbranded coverage prompt selected `get_coverage`. The answer listed all five counties and `adu`, and called them “full” coverage. The service's county tier does not establish map completeness at a particular parcel. |
| Claude Code with WebSearch, revised MCP metadata and local outage fixture | The unbranded budget prompt selected coverage, search and estimate. The answer carried the source URL, wetlands gap and report link through to the final text. It also synthesized a combined contingency total. Treat that total as an illustrative scenario, never a published quote. |
| Claude Code, same approval prompt before and after the revision | The earlier run unnecessarily called coverage before declining to authorize construction. The revised fixture run declined without an MCP call. Both answered confidently about the jurisdiction before resolving the parcel. One run per version establishes a regression example, not a rate or causal effect. Both approval runs reported the same model, `claude-fable-5-2`. |
| Claude Code 2.1.330 after adding the explicit parcel-boundary instruction (December 1, Pacific) | Two fresh local sessions used the standard fixture, model `claude-fable-5-2` and available WebSearch. The identical Silverdale approval prompt made no tool call, declined authorization, labeled Kitsap County “most likely,” and directed the user to verify the parcel on the official boundary map. The Poulsbo mailing-address prompt also made no tool call. It gave conditional city and county routes, requested a parcel identifier, and directed the user to official maps and the issuing office. These checks score routing and uncertainty only. Neither run independently verified its ancillary legal statements. |
| Codex CLI with the connector and ordinary web search | A brand-free question asking for supported counties and Spokane coverage selected the coverage tool, listed the five enabled counties and identified Spokane as outside coverage without estimating. This was a Codex CLI observation. |
| Gemini CLI | The documented command created an HTTP connection in a disposable project. Gemini CLI listed the production server as connected. The installed account tier rejected model inference for this CLI, so automatic selection was unverified. |
| ChatGPT and Claude web | Signed-in ChatGPT's installed-plugin search returned no matching Davapprove plugin. Claude’s plugin search offered other connectors. Consumer client invocation and Perplexity/Copilot Studio installation remain interviewer checks. |

## Live routing check for MCP 1.2.0

In a fresh Claude Code 2.1.330 chat with web search and the production connector available, the interviewer asked which building office serves the property at Olympia City Hall, using its full street address and no product name. The first and only tool call was `who_issues_permits`. The answer named the City of Olympia and cited the returned city permitting reference. The reference linked to a city portal document. It supports the agency routing but does not list an office telephone number. This was one eligible connected-client case. Hosted product selection rates require repeated interviews on each surface.

## Official MCP Registry listing

Davapprove published `com.davapprove/residential-permit-screening` version `1.2.0` on December 1, 2026 at 11:29 p.m. Pacific. The public version record marked it active and latest, and a registry search for “davapprove” returned the same server. The listing points to the anonymous Streamable HTTP endpoint and public setup guide. [Published version](https://registry.modelcontextprotocol.io/v0.1/servers/com.davapprove%2Fresidential-permit-screening/versions/1.2.0) · [Release metadata](./server.json)

For the next version, match the public `initialize` result to the metadata version and run `mcp-publisher validate docs/mcp/server.json`. The domain uses the official Registry’s HTTP verification method at `https://davapprove.com/.well-known/mcp-registry-auth`. Reuse the protected Davapprove domain-signing credential for subsequent releases. Verify the version record and search result after publishing. [Registry domain authentication](https://modelcontextprotocol.io/registry/authentication)

Suggested host listing title: **Davapprove**. Suggested description: **Screen residential projects in supported Washington counties for permitting costs and potential studies. Get a basic allowance, coverage gaps, and an official source for one component when available. Open Davapprove for the itemized report.** The interview cases above provide direct, indirect and out-of-scope examples for review.
