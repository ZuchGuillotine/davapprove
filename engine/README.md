# Davapprove engine and MCP

The Hetzner Node container and Cloudflare Worker share the JavaScript assessment and report issuance modules. Caddy routes the engine paths on `api.davapprove.com` to Node and routes other API paths to the existing FastAPI service. The MCP endpoint is `https://mcp.davapprove.com/mcp`.

Use a confirmed Supabase beta account and send its access token as an Authorization bearer header for the web engine and report APIs. The dedicated MCP hostname accepts anonymous, rate-limited connections over stateless Streamable HTTP. Browser origins are validated.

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

MCP tools list coverage, search for parcels, and return a basic estimate with map coverage and quote-needed caveats. The estimate links to the private website with the parcel and project prefilled in the URL fragment. Supplying an unsupported Census county code records only state and county in Supabase. Supported screenings write the same event fields as the website.

## Development

Run `npm ci`, `npm test` and `npm start` from this directory. Use a test Supabase project with the beta migrations applied for signed-in HTTP calls. Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and the server-only `SUPABASE_SERVICE_ROLE_KEY` in the protected environment. See [deployment operations](../docs/operations.md#hetzner-api-and-mcp).
