/*
 * MCP server: distribution for the basic estimate (docs/PRODUCT_STRATEGY.md, decision 3).
 *
 * Tools return the ungated summary and at most one official source for a base allowance. Caveats travel
 * as fields (coverage, quotes_needed, unassessed scope), not only as prose an agent can drop.
 * The report link opens the estimate in the app. Full reports follow account and billing entitlements.
 */
'use strict';
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { z } = require('zod');
const { EngineError } = require('./engine');

const VERSION = '1.1.0';

function money(n) { return '$' + Math.round(n).toLocaleString('en-US'); }

/** Open the estimate in the app, where account and billing entitlements govern full reports. */
function reportUrl(appUrl, { county, parcel, label, project }) {
  const payload = Buffer.from(JSON.stringify({ county, parcel, label, project })).toString('base64url');
  return `${appUrl.replace(/\/$/, '')}/#estimate=${payload}`;
}

function estimateText(s, url) {
  const lines = [
    `${s.project_label} at ${s.parcel.label} (${s.parcel.jurisdiction}${s.parcel.zoning ? `, zoning ${s.parcel.zoning}` : ''}).`,
    `Permitting and pre-construction allowance: ${money(s.estimate.low)} to ${money(s.estimate.high)}.`,
  ];
  if (s.possible) lines.push(`Possible additional allowances if site conditions trigger them: up to ${money(s.possible.high)}.`);
  lines.push(`Agencies and districts: ${s.agencies.firm} required or likely, ${s.agencies.possible} possible.`);
  if (s.quotes_needed) lines.push(`${s.quotes_needed} cost item(s) have no published price and are NOT included; they need quotes.`);
  if (s.coverage.unread_layers.length) lines.push('Map checks incomplete for ' + s.coverage.unread_layers.join(', ') + '. Related permits and studies may add costs.');
  if (s.coverage.unread_records?.length) lines.push('Record checks incomplete for ' + s.coverage.unread_records.join(', ') + '. Confirm permit reuse with the issuing agency.');
  if (!s.coverage.complete && !s.coverage.unread_layers.length && !s.coverage.unread_records?.length) lines.push('Confirm local buffers and permitting authority.');
  if (s.unassessed_scope.length) lines.push(`Not separately estimated: ${s.unassessed_scope.map((x) => x.label).join(', ')}.`);
  if (s.source_preview) {
    const { claim, url: sourceUrl, source_date, checked, qualifier } = s.source_preview;
    const dates = [source_date, checked && `checked ${checked}`].filter(Boolean).join(', ');
    lines.push(`${claim} Public source: ${sourceUrl}${dates ? ` (${dates})` : ''}. ${qualifier}`);
  }
  lines.push(`Full cited report (every agency, study and fee with its source): ${url}`);
  lines.push(`Screening estimate from public maps and published fee schedules${s.checked ? ` (sources checked ${s.checked})` : ''}. Not an approval, a determination or a quote.`);
  return lines.join('\n');
}

const projectShape = {
  type: z.string().describe('Project type id from get_coverage, e.g. new_sfr, adu, addition, accessory, rebuild, shoreline_structure, short_plat, clearing.'),
  new_sqft: z.number().min(0).max(100000).optional().describe('New building floor area in sq ft. Omit to use the project-type default.'),
  bedrooms: z.number().int().min(0).max(20).optional(),
  lots: z.number().int().min(0).max(50).optional().describe('New lots, for short_plat.'),
  hard_surface_sqft: z.number().min(0).max(1000000).optional().describe('New or replaced hard surface (roof, driveway, paving).'),
  disturbance_sqft: z.number().min(0).max(5000000).optional().describe('Land disturbed.'),
  grading_cy: z.number().min(0).max(1000000).optional().describe('Grading, cut plus fill, cubic yards.'),
  construction_value: z.number().min(0).max(100000000).optional().describe('Estimated construction valuation in dollars, if known.'),
  hvac_value: z.number().min(0).max(100000000).optional().describe('HVAC bid valuation in dollars, if known.'),
  water: z.enum(['public', 'well_existing', 'well_new', 'unknown']).optional(),
  wastewater: z.enum(['sewer', 'septic_existing', 'septic_new', 'unknown']).optional(),
  demo: z.boolean().optional().describe('Demolition of an existing structure.'),
  tree_clearing: z.boolean().optional().describe('Clearing of forested land.'),
  in_water: z.boolean().optional().describe('Work at or below the ordinary high water line.'),
  state_highway_access: z.boolean().optional(),
  federal_nexus: z.boolean().optional().describe('Other federal permit, funding or action.'),
  common_plan: z.boolean().optional().describe('Part of a larger common development plan.'),
  floodplain_modification: z.boolean().optional(),
  scope_items: z.array(z.string()).max(20).optional().describe('Systems and upgrades from get_coverage. Select electrical_service with ev_charger when a service change may be needed.'),
};

/**
 * One server per request (stateless Streamable HTTP). ctx: { engine, events, appUrl, limit(name) }.
 */
function createMcpServer(ctx) {
  const server = new McpServer({ name: 'davapprove', version: VERSION }, {
    instructions: 'Use these tools for prospective residential project budgeting in supported Washington counties. For a parcel estimate, obtain an address or parcel identification. A mailing city may cross jurisdictional boundaries. Until parcel routing is verified, give conditional guidance and ask the user to check the official boundary map before naming the issuing authority. Preserve quote-needed items, incomplete coverage and unassessed scope in your answer. When available, cite source_preview only for its stated claim. Share report_url for the detailed report. For standalone requests for permission to start work, an existing permit’s status or historical statistics, refer to the issuing agency or published data without calling these tools.',
  });
  const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  function failure(error) {
    const code = error instanceof EngineError ? error.code : 'engine_error';
    const message = error instanceof EngineError ? error.message : 'The estimate could not be completed. Retry shortly.';
    return { isError: true, content: [{ type: 'text', text: message }], structuredContent: { status: 'error', code, message } };
  }

  server.registerTool('get_coverage', {
    title: 'Coverage, project types and scope items',
    description: 'Check whether Davapprove can screen a residential project, or look up supported county, project and scope identifiers for a prospective estimate. County coverage alone cannot determine the issuing authority for a mailing address. This directory does not verify an existing permit or grant permission to build.',
    annotations: { ...readOnly, openWorldHint: false },
    outputSchema: { counties: z.array(z.object({ id: z.string(), name: z.string(), state: z.string(), tier: z.string() })), project_types: z.record(z.string(), z.string()), scope_items: z.record(z.string(), z.string()), reference_revision: z.string().nullable() },
  }, async () => {
    ctx.events.log({ event: 'mcp_tool_call', source: 'mcp', status: 'get_coverage' });
    const { project_type_defaults: _defaults, ...coverage } = ctx.engine.coverage();
    return { content: [{ type: 'text', text: `Supported: ${coverage.counties.map((c) => c.name).join('; ')}. Project types: ${Object.keys(coverage.project_types).join(', ')}.` }], structuredContent: coverage };
  });

  server.registerTool('search_parcels', {
    title: 'Find a parcel',
    description: 'Searches county parcel records in supported counties by street address or parcel number. Returns parcel keys for estimate_permit_costs. Never returns owner names.',
    inputSchema: { query: z.string().min(3).max(120).describe('Street address (house number and street) or parcel number.') },
    annotations: readOnly,
    outputSchema: { status: z.enum(['ok', 'no_match', 'error']), hits: z.array(z.object({ label: z.string(), sublabel: z.string().nullable(), parcel_key: z.string(), county: z.string(), county_name: z.string() })).optional(), failed_counties: z.array(z.string()).optional(), truncated: z.boolean().optional(), code: z.string().optional(), message: z.string().optional() },
  }, async ({ query }) => {
    const gate = ctx.limit('search');
    if (gate) return gate;
    try {
      const result = await ctx.engine.search(query);
      ctx.events.log({ event: 'search_run', source: 'mcp', status: result.hits.length ? 'match' : 'no_match' });
      const status = result.hits.length ? 'ok' : 'no_match';
      const text = result.hits.length
        ? result.hits.map((h) => `${h.label} — ${h.county_name} (county: ${h.county}, parcel_key: ${h.parcel_key})`).join('\n')
        : 'No parcel matched in the supported Washington counties. The address may be outside current coverage, or try the house number and street name only.';
      return { content: [{ type: 'text', text: text + (result.failed_counties.length ? `\nCould not search: ${result.failed_counties.join(', ')} (retry later).` : '') }], structuredContent: { status, ...result } };
    } catch (error) { return failure(error); }
  });

  server.registerTool('estimate_permit_costs', {
    title: 'Estimate permitting costs for a project',
    description: 'Estimate likely permit, pre-construction study and agency-fee allowances before bidding or planning a residential project in a supported Washington county. Requires an address or a county and parcel key, plus project type. Report the range with quote-needed, unassessed and incomplete-coverage caveats. One official source may support a single allowance. Use the report link for a detailed breakdown. Existing permit status, binding quotes and authorization to begin work require the responsible agency.',
    inputSchema: {
      county_code: z.string().regex(/^\d{5}$/).optional().describe('Five-digit U.S. Census county FIPS code, including outside coverage.'),
      county: z.string().optional().describe('County id from search_parcels or get_coverage, e.g. wa-kitsap.'),
      parcel_key: z.string().max(40).optional().describe('parcel_key from search_parcels.'),
      address: z.string().min(3).max(120).optional().describe('Street address, used when county and parcel_key are not given.'),
      project: z.object(projectShape).describe('What is being built.'),
    },
    annotations: readOnly,
    outputSchema: {
      status: z.enum(['ok', 'ambiguous', 'no_match', 'error']),
      estimate: z.object({ low: z.number(), high: z.number() }).optional(),
      possible_additional: z.object({ low: z.number(), high: z.number() }).nullable().optional(),
      quotes_needed: z.number().optional(),
      coverage: z.object({ complete: z.boolean(), unread_layers: z.array(z.string()), unread_records: z.array(z.string()).optional() }).optional(),
      unassessed_scope: z.array(z.object({ id: z.string(), label: z.string() })).optional(),
      agencies: z.object({ firm: z.number(), possible: z.number(), professionals: z.number() }).optional(),
      parcel: z.object({ label: z.string(), jurisdiction: z.string(), zoning: z.string().nullable() }).optional(),
      project_label: z.string().optional(),
      report_url: z.string().optional(),
      sources_checked: z.string().nullable().optional(),
      source_preview: z.object({
        claim: z.string(), authority: z.string(), jurisdiction: z.string(), url: z.url(),
        source_date: z.string().nullable(), checked: z.string().nullable(), qualifier: z.string(),
      }).nullable().optional().describe('One public source for the stated claim in this estimate, or null when no eligible record can be shared.'),
      candidates: z.array(z.object({ label: z.string(), sublabel: z.string().nullable(), parcel_key: z.string(), county: z.string(), county_name: z.string() })).optional(),
      code: z.string().optional(),
      message: z.string().optional(),
      disclaimer: z.string().optional(),
    },
  }, async ({ county, county_code: countyCode, parcel_key: parcelKey, address, project }) => {
    const gate = ctx.limit('estimate');
    if (gate) return gate;
    try {
      if (countyCode && ctx.beta) {
        const area = ctx.beta.coverageRequest(countyCode);
        if (!area.supported) {
          await ctx.beta.record(area, true);
          return { content: [{ type: 'text', text: `Davapprove has no estimate coverage for ${area.county}, ${area.state}.` }],
            structuredContent: { status: 'error', code: 'unsupported_county', message: `${area.county}, ${area.state} is outside coverage.` } };
        }
        county = ctx.beta.countyIdForCode(countyCode);
      }
      let target = county && parcelKey ? { county, parcel: parcelKey, label: '' } : null;
      if (!target) {
        if (!address) return failure(new EngineError(400, 'missing_location', 'Give county and parcel_key from search_parcels, or an address.'));
        const found = await ctx.engine.search(address);
        const incompleteSearch = found.truncated || found.failed_counties.length > 0;
        if (!found.hits.length && incompleteSearch) {
          return failure(new EngineError(503, 'search_incomplete', 'Some county search results were unavailable. Retry before drawing a conclusion about this property.'));
        }
        if (!found.hits.length) {
          ctx.events.log({ event: 'search_run', source: 'mcp', status: 'no_match' });
          return { content: [{ type: 'text', text: 'No parcel matched in the supported Washington counties. The address may be outside current coverage.' }], structuredContent: { status: 'no_match', message: 'No parcel matched in supported counties.' } };
        }
        if (found.hits.length > 1 || incompleteSearch) {
          const message = incompleteSearch ? 'County search results are incomplete. Confirm the intended parcel before estimating.' : 'Several parcels match. Ask which one.';
          return { content: [{ type: 'text', text: message + ' Call again with the confirmed county and parcel_key:\n' + found.hits.map((h) => `${h.label} — ${h.county_name} (county: ${h.county}, parcel_key: ${h.parcel_key})`).join('\n') }], structuredContent: { status: 'ambiguous', message, candidates: found.hits } };
        }
        target = { county: found.hits[0].county, parcel: found.hits[0].parcel_key, label: found.hits[0].label };
      }
      const summary = await ctx.engine.estimate({ county: target.county, parcel: target.parcel, project }, { includeMcpSource: true });
      const normalProject = { ...project };
      const url = reportUrl(ctx.appUrl, { county: target.county, parcel: target.parcel, label: summary.parcel.label || target.label, project: normalProject });
      if (ctx.beta) await ctx.beta.record({
        ...ctx.beta.countyArea(target.county), source: 'mcp', project_type: project.type,
        upgrades: [...new Set(project.scope_items || [])].filter(id => Object.hasOwn(ctx.engine.scopeItems, id)), coverage: summary.coverage.complete ? 'complete' : 'partial',
      });
      else ctx.events.log({ event: 'estimate_run', source: 'mcp', status: 'ok', ...ctx.events.fromSummary(summary, project) });
      return {
        content: [{ type: 'text', text: estimateText(summary, url) }],
        structuredContent: {
          status: 'ok',
          estimate: summary.estimate,
          possible_additional: summary.possible,
          quotes_needed: summary.quotes_needed,
          coverage: summary.coverage,
          unassessed_scope: summary.unassessed_scope,
          agencies: { firm: summary.agencies.firm, possible: summary.agencies.possible, professionals: summary.agencies.professionals },
          parcel: { label: summary.parcel.label, jurisdiction: summary.parcel.jurisdiction, zoning: summary.parcel.zoning },
          project_label: summary.project_label,
          report_url: url,
          sources_checked: summary.checked,
          source_preview: summary.source_preview,
          disclaimer: 'Screening estimate from public maps and published fee schedules. Not an approval, a determination or a quote. Items needing quotes are excluded from the range.',
        },
      };
    } catch (error) {
      ctx.events.log({ event: 'estimate_failed', source: 'mcp', status: error instanceof EngineError ? error.code : 'engine_error' });
      return failure(error);
    }
  });

  return server;
}

module.exports = { createMcpServer, reportUrl, estimateText, VERSION };
