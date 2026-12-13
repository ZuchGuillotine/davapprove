'use strict';

const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { performance } = require('node:perf_hooks');

const OUTCOMES = new Set(['ok', 'ambiguous', 'no_match', 'unsupported', 'confirm', 'unknown', 'error', 'partial']);
const LONG_TOOLS = new Set(['estimate_permit_costs', 'professionals_needed', 'who_issues_permits', 'search_parcels']);
const CLIENTS = [
  ['chatgpt', /^(?:chatgpt(?:-user)?|openai-mcp)(?:[ /]|$)/i],
  ['codex', /^(?:codex|codex[_-]cli)(?:[ /]|$)/i],
  ['claude', /^(?:claude(?:-code|-desktop|-user|-cli)?|claude\.ai)(?:[ /]|$)/i],
  ['gemini', /^gemini(?:-cli)?(?:[ /]|$)/i],
  ['perplexity', /^perplexity(?:-user)?(?:[ /]|$)/i],
  ['copilot', /^(?:microsoft[- ]copilot|copilot[- ]studio)(?:[ /]|$)/i],
];

function clientFamily(agent = '') {
  return CLIENTS.find(([, matches]) => matches.test(agent))?.[0] || 'unknown';
}

function hasProgressToken(body) {
  const token = body?.params?._meta?.progressToken;
  return body?.method === 'tools/call' && (typeof token === 'string' || Number.isFinite(token));
}

function quotaError(retryAfter) {
  const message = `The shared MCP screening budget is currently full. Retry after ${retryAfter} seconds. Coverage and parcel search remain available.`;
  return { isError: true, content: [{ type: 'text', text: message }], structuredContent: { status: 'error', code: 'estimate_limit', message, retry_after_seconds: retryAfter } };
}

// One stateless HTTP request has a single MCP call and progress token. The SDK
// attaches each notification to that request's POST stream through sendNotification.
function createOperation({ body, req, res, events, progressIntervalMs = 8000 }) {
  const started = performance.now();
  const registered = new Set();
  const requested = body?.params?.name;
  const fields = { client_family: clientFamily(req.headers['user-agent']) };
  let outcome = 'invalid_request';
  let stage = 'Checking the request.';
  let enteredHandler = false;
  let pendingSlot;
  let charged = false;

  const isCall = body?.method === 'tools/call' && body.id !== undefined;
  if (isCall) {
    res.once('close', () => {
      if (pendingSlot && !(charged && res.writableFinished)) pendingSlot.release();
      const status = res.writableFinished ? outcome : 'disconnected';
      events.log({
        event: 'mcp_tool_invocation', source: 'mcp', tool: registered.has(requested) ? requested : 'unknown',
        status, ...fields, duration_ms: Math.round(performance.now() - started),
      });
    });
  }

  function recordResult(result) {
    const data = result?.structuredContent;
    const code = data?.code;
    if (code === 'estimate_limit' || code === 'rate_limited') outcome = code;
    else if (code === 'unsupported_county') outcome = 'unsupported';
    else if (result?.isError) outcome = 'error';
    else outcome = OUTCOMES.has(data?.status) ? data.status : 'ok';
    if (Array.isArray(data?.unread_boundaries)) fields.unread_layers = data.unread_boundaries.length;
    if (Array.isArray(data?.unread_layers)) fields.unread_layers = data.unread_layers.length;
    if (data?.coverage) {
      fields.unread_layers = data.coverage.unread_layers?.length || 0;
      fields.unread_records = data.coverage.unread_records?.length || 0;
      // Only stable IDs from the server-generated pack projection reach logs.
      // Never copy labels, errors, tool arguments, result text, or returned property details.
      const layers = data.coverage.layers || [];
      fields.attempted_layer_ids = layers.map(({ id }) => id);
      const affected = layers.filter(layer => layer.status === 'partial' || layer.status === 'unavailable');
      if (affected.length) fields.layer_failures = affected.map(({ id, status }) => ({ layer: id, status }));
    }
  }

  function observe(name, handler) {
    registered.add(name);
    return async (...args) => {
      enteredHandler = true;
      outcome = 'error';
      const extra = args.at(-1);
      const progress = LONG_TOOLS.has(name) && hasProgressToken(body);
      let messageCount = 0;
      let timer;
      const notify = async () => {
        if (extra.signal.aborted || res.destroyed) return;
        await extra.sendNotification({
          method: 'notifications/progress',
          params: { progressToken: extra._meta.progressToken, progress: ++messageCount, message: stage },
        });
      };
      try {
        if (progress) {
          await notify();
          stage = 'Checking parcel and permitting information.';
          timer = setInterval(() => { notify().catch(() => {}); }, progressIntervalMs);
          timer.unref();
        }
        return await handler(...args);
      } finally {
        clearInterval(timer);
      }
    };
  }
  // The SDK validates a handler's output before constructing its final JSON-RPC
  // response. A callback that returned data rejected by the SDK must not spend quota.
  function finalize(message) {
    if (!isCall || message.id !== body.id || (!message.result && !message.error)) return message;
    let response = message;
    if (pendingSlot && !res.destroyed && !message.result?.isError && message.result?.structuredContent?.status === 'ok') {
      charged = pendingSlot.commit();
      if (!charged) response = { jsonrpc: '2.0', id: body.id, result: quotaError(1) };
    }
    if (enteredHandler && response.result) recordResult(response.result);
    return response;
  }
  return { observe, finalize, hold: slot => { pendingSlot = slot; }, setStage: value => { stage = value; } };
}

class ScreeningTransport extends StreamableHTTPServerTransport {
  constructor(body, operation) {
    super({ sessionIdGenerator: undefined, enableJsonResponse: !hasProgressToken(body) });
    this.operation = operation;
  }
  send(message, options) {
    return super.send(this.operation.finalize(message), options);
  }
}

module.exports = { clientFamily, quotaError, createOperation, ScreeningTransport };
