/*
 * Engine HTTP service. Routes (Caddy sends these paths here; everything else goes to the API):
 *
 *   GET  /health
 *   GET  /api/v1/engine/coverage
 *   GET  /api/v1/engine/search?q=
 *   POST /api/v1/estimate          {county, parcel, project}  basic summary, open, rate-limited
 *   POST /api/v1/reports           {county, parcel, project}  full report, Supabase sign-in required
 *   POST /mcp                      MCP Streamable HTTP (stateless)
 *
 * Errors use {detail, code}, matching the existing API so the web client reads them unchanged.
 */
'use strict';
const http = require('node:http');
const { loadBeta } = require('./beta');
const { createEngine, EngineError } = require('./engine');
const { createAuth, entitlement, createRateLimiter, createEvents } = require('./support');
const { createMcpServer } = require('./mcp');
const { createGuestEstimateQuota } = require('./guest-estimates');

const { clientFamily, quotaError, createOperation, ScreeningTransport } = require('./mcp-operations');

const MCP_LEASE_MS = 90_000;
const MAX_BODY = 32 * 1024;

function config(env = process.env) {
  const mcpEstimatesPerHour = Number(env.MCP_ESTIMATES_PER_HOUR ?? 60);
  if (!Number.isSafeInteger(mcpEstimatesPerHour) || mcpEstimatesPerHour < 1) {
    throw new Error('MCP_ESTIMATES_PER_HOUR must be a positive integer.');
  }
  return {
    mcpEstimatesPerHour,
    port: Number(env.PORT || 8080),
    host: env.HOST || '0.0.0.0',
    corsOrigins: (env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map((s) => s.trim()).filter(Boolean),
    trustProxy: env.TRUST_PROXY === 'true',
    guestQuotaPath: env.GUEST_ESTIMATE_QUOTA_DB || ':memory:',
    appUrl: env.PUBLIC_APP_URL || 'https://davapprove.com',
    mcpHostname: (env.MCP_DOMAIN || 'mcp.davapprove.com').toLowerCase(),
    supabaseUrl: (env.SUPABASE_URL || '').replace(/\/$/, ''),
    publishableKey: env.SUPABASE_PUBLISHABLE_KEY || '',
    freeReports: Number(env.FREE_REPORTS || 1),
    requirePayment: env.REPORTS_REQUIRE_PAYMENT === 'true',
    limits: {
      report: { limit: Number(env.REPORTS_PER_HOUR || 30), windowMs: 3600_000 },
      search: { limit: Number(env.SEARCHES_PER_MINUTE || 60), windowMs: 60_000 },
      mcp: { limit: Number(env.MCP_REQUESTS_PER_MINUTE || 60), windowMs: 60_000 },
    },
  };
}

class HttpError extends Error { constructor(status, code, message, headers) { super(message); this.status = status; this.code = code; this.headers = headers; } }

function createApp(options = {}) {
  const beta = options.beta;
  const cfg = { ...config(options.env), ...(options.config || {}) };
  const engine = options.engine || createEngine();
  const events = options.events || createEvents();
  const auth = options.auth || createAuth({ supabaseUrl: cfg.supabaseUrl, publishableKey: cfg.publishableKey, requireInvite: !!beta });
  const accountAuth = options.accountAuth || createAuth({ supabaseUrl: cfg.supabaseUrl, publishableKey: cfg.publishableKey, requireConfirmed: true });
  const limiter = createRateLimiter();
  const guestQuota = createGuestEstimateQuota(cfg.guestQuotaPath);

  function accountToken(req) {
    const token = /^Bearer ([\w.-]+)$/i.exec(req.headers.authorization || '')?.[1];
    if (!token && req.headers.authorization) throw new HttpError(401, 'sign_in_required', 'Sign in again to continue.');
    return token;
  }

  async function verifiedAccount(req) {
    const token = accountToken(req);
    if (!token) return null;
    const user = await accountAuth.verify(token);
    if (!user) throw new HttpError(401, 'sign_in_required', 'Sign in with a confirmed account to continue.');
    return { token, user };
  }

  function clientKey(req) {
    const forwarded = cfg.trustProxy && req.headers['x-forwarded-for'];
    return (forwarded ? String(forwarded).split(',').at(-1).trim() : req.socket.remoteAddress) || 'unknown';
  }
  function limit(req, name, key = clientKey(req)) {
    const { limit: max, windowMs } = cfg.limits[name];
    const result = limiter.take(`${name}:${key}`, max, windowMs);
    if (!result.allowed) throw new HttpError(429, 'rate_limited', 'Too many requests. Try again shortly.', { 'Retry-After': String(result.retryAfter) });
  }

  function limitEstimate(req, account) {
    if (account) return;
    const result = guestQuota.take(clientKey(req));
    if (!result.allowed) throw new HttpError(429, 'estimate_limit', 'You’ve used five guest estimates in the past hour. Sign in to continue.', { 'Retry-After': String(result.retryAfter) });
  }

  function allowsOrigin(origin, isMcp) {
    return cfg.corsOrigins.includes(origin) || (isMcp && origin === `https://${cfg.mcpHostname}`);
  }

  function cors(req, res, isMcp) {
    const origin = req.headers.origin;
    if (isMcp && !beta) res.setHeader('Access-Control-Allow-Origin', '*');
    else if (origin && allowsOrigin(origin, isMcp)) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin'); }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', isMcp ? 'Content-Type,Authorization,Mcp-Session-Id,Mcp-Protocol-Version,Last-Event-ID' : 'Content-Type,Authorization');
    res.setHeader('Access-Control-Expose-Headers', isMcp ? 'Mcp-Session-Id,Retry-After' : 'Retry-After');
  }
  function send(res, status, body, headers = {}) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
    res.end(JSON.stringify(body));
  }
  async function readJson(req) {
    if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'json_required', 'Send JSON with Content-Type: application/json.');
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY) throw new HttpError(413, 'body_too_large', 'Request body is too large.');
      chunks.push(chunk);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw new HttpError(400, 'invalid_json', 'Request body is not valid JSON.'); }
  }
  function estimateInput(body) {
    if (!body || typeof body !== 'object') throw new HttpError(400, 'invalid_request', 'Expected {county, parcel, project}.');
    return { county: String(body.county || ''), parcel: String(body.parcel || ''), project: body.project };
  }
  function audience(body) { return body && body.audience === 'homeowner' ? 'homeowner' : 'pro'; }

  async function betaUser(req) {
    const token = /^Bearer ([\w.-]+)$/i.exec(req.headers.authorization || '')?.[1];
    const user = token && await auth.verify(token);
    if (!user) throw new HttpError(401, 'sign_in_required', 'Sign in with your beta invitation to continue.', { 'WWW-Authenticate': 'Bearer' });
    return { ...user, token };
  }

  async function handleMcp(req, res) {
    try {
      limit(req, 'mcp');
    } catch (error) {
      // Enforce the burst limit before parsing the body, including for malformed clients.
      events.log({ event: 'mcp_transport_limit', source: 'mcp', status: 'rate_limited', client_family: clientFamily(req.headers['user-agent']) });
      throw error;
    }
    const hostname = (req.headers.host || '').split(':', 1)[0].toLowerCase();
    const account = beta && hostname !== cfg.mcpHostname ? await betaUser(req) : await verifiedAccount(req);
    if (req.method !== 'POST') return send(res, 405, { jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed. This server is stateless: use POST.' }, id: null }, { Allow: 'POST' });
    const body = await readJson(req);
    const operation = createOperation({ body, req, res, events, progressIntervalMs: options.progressIntervalMs });
    const toolLimit = (name) => {
      try {
        limit(req, name);
        return null;
      } catch (error) {
        if (!(error instanceof HttpError)) throw error;
        return { isError: true, content: [{ type: 'text', text: error.message }], structuredContent: { status: 'error', code: error.code, message: error.message } };
      }
    };
    async function withEstimateBudget(run) {
      operation.setStage('Screening the parcel against agency records.');
      if (account) return run();
      const slot = guestQuota.reserveMcp(clientKey(req), cfg.mcpEstimatesPerHour, MCP_LEASE_MS);
      if (!slot.allowed) return quotaError(slot.retryAfter);
      const renewal = setInterval(() => {
        try { slot.renew(); } catch { /* Completion checks ownership before returning a successful result. */ }
      }, MCP_LEASE_MS / 3);
      renewal.unref();
      let pendingResponse = false;
      try {
        const result = await run();
        if (!res.destroyed && !result?.isError && result?.structuredContent?.status === 'ok') {
          operation.hold(slot);
          pendingResponse = true;
        }
        return result;
      } finally {
        clearInterval(renewal);
        if (!pendingResponse) slot.release();
      }
    }
    const server = createMcpServer({ engine, events, appUrl: cfg.appUrl, limit: toolLimit, withEstimateBudget, operation, beta });
    // The SDK advertises dynamic registries by default. This stateless server rebuilds
    // a static registry per POST and never publishes change notifications.
    for (const name of ['tools', 'prompts', 'resources']) {
      if (server.server.getCapabilities()[name]) server.server.registerCapabilities({ [name]: { listChanged: false } });
    }
    const transport = new ScreeningTransport(body, operation);
    res.on('close', () => { transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
  }

  async function route(req, res) {
    const url = new URL(req.url, 'http://engine.local');
    const path = url.pathname;
    const isMcp = path === '/mcp';
    const origin = req.headers.origin;
    if (isMcp && beta && origin && !allowsOrigin(origin, true))
      throw new HttpError(403, 'invalid_origin', 'Origin is not allowed.');
    cors(req, res, isMcp);
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    if (isMcp) return handleMcp(req, res);

    if (req.method === 'GET' && path === '/health') return send(res, 200, { ok: true, counties: engine.counties.map((c) => c.id) });
    if (req.method === 'POST' && path === '/api/v1/estimate' && beta) {
      const account = await verifiedAccount(req);
      const body = await readJson(req);
      limitEstimate(req, account);
      if (account?.user.invited) return send(res, 200, await beta.invitedEstimate(body, account.user));
      return send(res, 200, await beta.estimate(body));
    }
    if (req.method === 'POST' && path === '/api/v1/engine/report' && beta) {
      const account = await verifiedAccount(req);
      if (!account) throw new HttpError(401, 'sign_in_required', 'Sign in with a confirmed account to continue.');
      if (account.user.invited) throw new HttpError(403, 'report_issuance_required', 'Open the report from your bid workspace.');
      limit(req, 'report', account.user.id);
      const body = await readJson(req);
      return send(res, 200, await beta.accountReport({ ...estimateInput(body), point: body.point, publisher:body.publisher }, account.user));
    }
    if (beta) {
      const user = await betaUser(req);
      if (req.method === 'GET' && path === '/api/v1/engine/meta') return send(res, 200, await beta.metadata());
      if (req.method === 'GET' && path === '/api/v1/engine/counties') return send(res, 200, beta.countyOptions);
      if (req.method === 'GET' && path === '/api/v1/engine/coverage') return send(res, 200, engine.coverage());
      if (req.method === 'POST' && path === '/api/v1/engine/search') {
        limit(req, 'search');
        return send(res, 200, await beta.search(await readJson(req)));
      }
      if (req.method === 'POST' && path === '/api/v1/engine/coverage') {
        limit(req, 'search');
        return send(res, 200, await beta.coverage(await readJson(req)));
      }
      if (req.method === 'POST' && path === '/api/v1/reports') {
        limit(req, 'report');
        return send(res, 200, await beta.report(await readJson(req), user));
      }
      throw new HttpError(404, 'not_found', 'Not found.');
    }
    if (req.method === 'GET' && path === '/api/v1/engine/coverage') return send(res, 200, engine.coverage(), { 'Cache-Control': 'public, max-age=300' });
    if (req.method === 'GET' && path === '/api/v1/engine/search') {
      limit(req, 'search');
      const result = await engine.search(url.searchParams.get('q'));
      events.log({ event: 'search_run', source: 'web', status: result.hits.length ? 'match' : 'no_match' });
      return send(res, 200, result);
    }
    if (req.method === 'POST' && path === '/api/v1/estimate') {
      const account = await verifiedAccount(req);
      const body = await readJson(req);
      limitEstimate(req, account);
      const input = estimateInput(body);
      try {
        const summary = await engine.estimate(input);
        events.log({ event: 'estimate_run', source: 'web', audience: audience(body), status: 'ok', ...events.fromSummary(summary, input.project) });
        return send(res, 200, summary);
      } catch (error) {
        events.log({ event: 'estimate_failed', source: 'web', audience: audience(body), status: error.code || 'engine_error', county: input.county || undefined, project_type: input.project && input.project.type });
        throw error;
      }
    }
    if (req.method === 'POST' && path === '/api/v1/reports') {
      limit(req, 'report');
      const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      if (!auth.configured) throw new HttpError(503, 'auth_unavailable', 'Sign-in is not configured on this server.');
      const user = token ? await auth.verify(token) : null;
      if (!user) throw new HttpError(401, 'sign_in_required', 'Sign in to open the full report.', { 'WWW-Authenticate': 'Bearer' });
      const body = await readJson(req);
      const input = estimateInput(body);
      const used = await auth.ownedReports(token, user.id);
      const access = entitlement(used, { freeReports: cfg.freeReports, requirePayment: cfg.requirePayment });
      if (!access.allowed) {
        events.log({ event: 'paywall_blocked', source: 'web', audience: audience(body), user_id: user.id, county: input.county, project_type: input.project && input.project.type });
        throw new HttpError(402, 'payment_required', 'You have used your free report. Choose a plan to open more.');
      }
      const report = await engine.report(input);
      events.log({ event: 'report_served', source: 'web', audience: audience(body), user_id: user.id, status: access.would_require_payment ? 'beta_would_require_payment' : 'free', ...events.fromSummary({ ...report.summary, county: input.county }, input.project) });
      return send(res, 200, { ...report, entitlement: access });
    }
    throw new HttpError(404, 'not_found', 'Not found.');
  }

  return async function handler(req, res) {
    const started = Date.now();
    try {
      await route(req, res);
    } catch (error) {
      const known = error instanceof HttpError || error instanceof EngineError || (beta && error instanceof beta.ClientError);
      if (!known) process.stderr.write('Engine request could not be completed\n');
      if (!res.headersSent) send(res, known ? error.status : 500, { detail: known ? error.message : 'The engine could not complete this request. Retry shortly.', code: known ? error.code : 'engine_error' }, (error && error.headers) || {});
      else res.end();
    } finally {
      if (options.accessLog !== false) process.stdout.write(JSON.stringify({ type: 'request', at: new Date().toISOString(), method: req.method, status: res.statusCode, ms: Date.now() - started }) + '\n');
    }
  };
}

if (require.main === module) {
  loadBeta(process.env).then(beta => {
    const cfg = config();
    const server = http.createServer(createApp({ beta }));
    server.requestTimeout = 120_000;
    server.listen(cfg.port, cfg.host, () => process.stdout.write(JSON.stringify({ type: 'start', port: cfg.port }) + '\n'));
    const stop = () => server.close(() => process.exit(0));
    process.on('SIGTERM', stop);
    process.on('SIGINT', stop);
  }).catch(() => {
    process.stderr.write('Could not start the beta engine\n');
    process.exitCode = 1;
  });
}

module.exports = { createApp, config, HttpError };
