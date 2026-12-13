# Davapprove engine and MCP

The Hetzner Node container and Cloudflare Worker share the JavaScript assessment and report issuance modules. Caddy routes the engine paths on `api.davapprove.com` to Node and routes other API paths to the existing FastAPI service. The MCP endpoint is `https://mcp.davapprove.com/mcp`.

The public MCP returns the free screening summary. Full reports require an authenticated account with the applicable report entitlement. Report APIs take the account access token as an Authorization bearer header. The dedicated MCP hostname accepts anonymous, rate-limited connections over stateless Streamable HTTP. Browser origins are validated.

| Request | Result |
| --- | --- |
| `GET /api/v1/engine/meta` | Supported counties, project defaults, and scope choices |
| `GET /api/v1/engine/counties` | Census county selector |
| `POST /api/v1/engine/search` | Parcel matches for `{query}` |
| `POST /api/v1/engine/coverage` | Coverage for `{county_code}` |
| `POST /api/v1/estimate` | Basic estimate and account-bound reference for `{county, parcel, project}` |
| `POST /api/v1/reports` | Issue once with `{estimate_ref, publisher?, confirmed?}`, or reopen an authorized `{draft_id}` |

If issuance returns `status: "confirm"`, a beta tester can repeat it with `confirmed: true`. New reports from a direct workspace lookup use a stable `report_request` UUID. Saved reports use their original screening snapshot unless the user requests an explicit refresh.

For Claude Code, add the dedicated hostname with the HTTP transport:

```sh
claude mcp add --transport http davapprove https://mcp.davapprove.com/mcp
```

The [public setup guide](https://davapprove.com/docs/mcp/) describes the transport and supported workflows. MCP tools list coverage, search for parcels, and return a basic estimate with map coverage and quote-needed caveats. The estimate links to the app with the parcel and project prefilled in the URL fragment. The app applies its beta or paid report-access policy when a user opens a detailed report. Supplying an unsupported Census county code records only state and county in Supabase. Supported screenings write the same event fields as the website.

A successful MCP estimate can carry one `source_preview` for a priced agency-fee component of the base allowance. The server chooses the same source for identical results and projects only the payee, claim, jurisdiction, official link, source date or check date when available, and a scope qualifier. A null preview means the screen could not substantiate an eligible example. The price breakdown, source register, and fee calculations are part of the full report. Source selection is an internal MCP option and has no pagination or client-selectable source ID.

## MCP capacity and progress

Independent of the website’s existing five guest attempts, the anonymous MCP budget defaults to 60 successful parcel screenings per egress network in a rolling hour. Set `MCP_ESTIMATES_PER_HOUR` to a positive integer in the engine environment. Hosted clients can share an egress network. Their User-Agent string and client name cannot be used to claim extra capacity. Confirmed account access retains its existing behavior. The request burst limit (`MCP_REQUESTS_PER_MINUTE`, default 60) applies to the transport before the body is parsed, including unsuccessful requests.

`estimate_permit_costs` and `professionals_needed` share one budget. Coverage, search, clarification and issuing-authority routing do not use it. After resolving a parcel, the server reserves a place before running the expensive screen. A successful result charges the place. A failed, unsupported or ambiguous operation releases it. Parallel operations cannot oversubscribe a shared budget. `estimate_limit` includes a retry delay in its message. A transport-level limit returns HTTP 429 and `Retry-After`.

Enable persistent accounting with `GUEST_ESTIMATE_QUOTA_DB` on the deployment's quota volume. Website and MCP counters use separate SQLite tables. Successful MCP uses survive restart. A running process renews its reservation every 30 seconds, and an interrupted reservation expires after 90 seconds without renewal. This bounds lost capacity after a crash. Nodes sharing no SQLite volume have separate budgets.

The MCP POST responds with SSE when a tool request supplies `params._meta.progressToken`. Long-running tools send a progress notification when work begins and an update approximately every eight seconds while active. The value counts updates and has no estimated completion percentage. Ordinary requests still receive a JSON response. Clients can set their own transport timeout and must read the final result to determine the screening outcome. [MCP progress specification](https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/progress)

## Operator measurement

The engine emits one structured `mcp_tool_invocation` event when a tool-call response closes. Group by `tool`, `status` and `client_family` to see calls, errors and budget hits; compute latency percentiles from `duration_ms`. A coarse client family is present only when the request carries a recognized User-Agent prefix. Other clients are grouped as `unknown`. Unauthenticated client labels are observational. The server is stateless and cannot safely join an initialization name to a later tool call. A rejected transport burst is a separate `mcp_transport_limit` event because the handler has not yet read the tool name.

For each successful `estimate_permit_costs` response, `attempted_layer_ids` contains the IDs from that screening pack's coverage projection and `layer_failures` lists partial or unavailable layers. To obtain a layer's failure rate, count successful estimate responses listing it in `layer_failures` and divide by successful estimate responses listing it in `attempted_layer_ids`. This measures screening responses affected, including cached results. It does not count outbound GIS HTTP attempts. Routing and professional lookups expose coarse unread counts when available; they do not contribute to this layer-rate denominator. These invocation records exclude addresses, parcel keys, URLs, raw User-Agent strings, account IDs, search terms, provider errors and request bodies. Rate-limit accounting uses only the network-derived hash in the local quota database.

To summarize a bounded window from the engine service, run this from the deployed Compose directory. The p95 uses the nearest-rank method and reports milliseconds.

```sh
docker compose logs --no-log-prefix --since 1h engine |
  jq -R 'fromjson? | select(.event == "mcp_tool_invocation")' |
  jq -s 'group_by([.client_family,.tool]) | map(
    (map(.duration_ms) | sort) as $times |
    {client: .[0].client_family, tool: .[0].tool, calls: length,
     quota_hits: (map(select(.status == "estimate_limit")) | length),
     outcomes: (group_by(.status) | map({status: .[0].status, calls: length})),
     p95_ms: $times[(length * 0.95 | ceil) - 1]})'
```

Observed calls reveal usage on clients that reached the service. A selection rate needs the number of eligible prompts where the tool was available, including prompts that never reached Davapprove. Record that denominator and false activations in the [interview scorecard](../docs/mcp/interview-scorecard.md).

## Development

Run `npm ci`, `npm test` and `npm start` from this directory. Use a test Supabase project with the beta migrations applied for signed-in HTTP calls. Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and the server-only `SUPABASE_SERVICE_ROLE_KEY` in the protected environment. See [deployment operations](../docs/operations.md#hetzner-api-and-mcp).
