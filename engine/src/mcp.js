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
const { credentialReference } = require('./professional-credentials');
const { countyInputs, locationInputs, hitSchema, resolutionOutput, resolveArea, resolveTarget, brief, describeHit } = require('./mcp-location');
const { EngineError } = require('./engine');

const VERSION = '1.2.0';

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
  lines.push(`Agencies and districts: ${s.agencies.firm} required or likely, ${s.agencies.possible} possible or unresolved.`);
  if (s.agencies.list.length) lines.push('Agency preview: ' + s.agencies.list.map(a => `${a.name} (${a.level})`).join('; ') + '.');
  if (s.professionals.length) lines.push('Professional categories: ' + s.professionals.map(p => `${p.name} (${p.level})`).join('; ') + '.');
  if (s.issues.length) lines.push('Project issues: ' + s.issues.map(i => `${i.title} (${i.level}, ${i.basis})`).join('; ') + '.');
  if (s.quotes_needed) lines.push(`${s.quotes_needed} cost item(s) have no published price and are NOT included; they need quotes.`);
  if (s.quote_categories?.length) lines.push('Examples of areas with costs still needing quotes: ' + s.quote_categories.join('; ') + '.');
  if (s.screened_at) lines.push('Map screen performed at ' + s.screened_at + '.');
  if (s.coverage.unread_layers.length) lines.push('Map checks incomplete for ' + s.coverage.unread_layers.join(', ') + '. Related permits and studies may add costs.');
  const backup = s.coverage.layers?.find(layer => layer.id === 'flood')?.secondary_check;
  if (backup) {
    const observations = { on_parcel: 'shows a mapped flood hazard intersecting the parcel', nearby: 'shows a mapped flood hazard nearby',
      none: 'returned no mapped match in the search area', unresolved: 'also returned incomplete information' };
    lines.push(`Flood screening: the Esri-hosted copy of the FEMA map ${observations[backup.observation]}. The effective FEMA map still needs verification with the local floodplain administrator.`);
  }
  if (s.coverage.unread_records?.length) lines.push('Record checks incomplete for ' + s.coverage.unread_records.join(', ') + '. Confirm permit reuse with the issuing agency.');
  if (!s.coverage.complete && !s.coverage.unread_layers.length && !s.coverage.unread_records?.length) lines.push('Confirm local buffers and permitting authority.');
  if (s.unassessed_scope.length) lines.push(`Not separately estimated: ${s.unassessed_scope.map((x) => x.label).join(', ')}.`);
  if (s.source_preview) {
    const { claim, url: sourceUrl, source_date, checked, qualifier } = s.source_preview;
    const dates = [source_date, checked && `checked ${checked}`].filter(Boolean).join(', ');
    lines.push(`${claim} Public source: ${sourceUrl}${dates ? ` (${dates})` : ''}. ${qualifier}`);
  }
  lines.push(`Full cited report (every agency, study and fee with its source): ${url}`);
  lines.push(`Screening estimate from public maps and published fee schedules${s.checked ? ` (reference fees/research checked ${s.checked})` : ''}. Not an approval, a determination or a quote.`);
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

  function registerTool(name, definition, handler) {
    server.registerTool(name, definition, ctx.operation ? ctx.operation.observe(name, handler) : handler);
  }

  function failure(error) {
    const code = error instanceof EngineError ? error.code : 'engine_error';
    const message = error instanceof EngineError ? error.message : 'The estimate could not be completed. Retry shortly.';
    return { isError: true, content: [{ type: 'text', text: message }], structuredContent: { status: 'error', code, message } };
  }

  registerTool('get_coverage', {
    title: 'Coverage, project types and scope items',
    description: 'Check whether Davapprove can screen a residential project, or look up supported county, project and scope identifiers for a prospective estimate. County coverage alone cannot determine the issuing authority for a mailing address. This directory does not verify an existing permit or grant permission to build.',
    annotations: { ...readOnly, openWorldHint: false },
    outputSchema: { counties: z.array(z.object({ id: z.string(), name: z.string(), state: z.string(), tier: z.string() })), project_types: z.record(z.string(), z.string()), scope_items: z.record(z.string(), z.string()), reference_revision: z.string().nullable() },
  }, async () => {
    const { project_type_defaults: _defaults, ...coverage } = ctx.engine.coverage();
    return { content: [{ type: 'text', text: `Supported: ${coverage.counties.map((c) => c.name).join('; ')}. Project types: ${Object.keys(coverage.project_types).join(', ')}.` }], structuredContent: coverage };
  });

  registerTool('search_parcels', {
    title: 'Find a parcel',
    description: 'Searches county parcel records in supported counties by street address or parcel number. Returns parcel keys for estimate_permit_costs. Never returns owner names.',
    inputSchema: { ...countyInputs, query: z.string().min(3).max(120).describe('Street address (house number and street) or parcel number.') },
    annotations: readOnly,
    outputSchema: { ...resolutionOutput, status: z.enum(['ok', 'no_match', 'unsupported', 'error']), hits: z.array(hitSchema).optional(),
      exact_match: hitSchema.optional(), truncated: z.boolean().optional(), failed_counties: z.array(z.string()).optional() },
  }, async ({ query, ...location }) => {
    const gate = ctx.limit('search');
    if (gate) return gate;
    try {
      const area = await resolveArea(ctx, location);
      if (area.response) return area.response;
      const result = await ctx.engine.search(query, area.county, { verifyExact: true });
      if (!result.hits.length && (result.truncated || result.failed_counties.length)) throw new EngineError(503, 'search_incomplete', 'Some county searches are incomplete. Retry before treating this as no match.');
      ctx.events.log({ event: 'search_run', source: 'mcp', status: result.hits.length ? 'match' : 'no_match' });
      const status = result.hits.length ? 'ok' : 'no_match';
      const exact = result.exact_match ? 'Unique normalized match: ' + describeHit(result.exact_match) + '\n' : 'Confirm the intended parcel before using a suggested parcel key.\n';
      const text = result.hits.length
        ? exact + result.hits.map(describeHit).join('\n')
        : 'No parcel matched in the supported Washington counties. The address may be outside current coverage, or try the house number and street name only.';
      return { content: [{ type: 'text', text: text + (result.failed_counties.length ? `\nCould not search: ${result.failed_counties.join(', ')} (retry later).` : '') }], structuredContent: { status, ...result } };
    } catch (error) { return failure(error); }
  });

  registerTool('estimate_permit_costs', {
    title: 'Estimate permitting costs for a project',
    description: 'Estimate likely permit, pre-construction study and agency-fee allowances before bidding or planning a residential project in a supported Washington county. Requires an address or a county and parcel key, plus project type. Report the range with quote-needed, unassessed and incomplete-coverage caveats. One official source may support a single allowance. Use the report link for a detailed breakdown. Existing permit status, binding quotes and authorization to begin work require the responsible agency.',
    inputSchema: {
      ...locationInputs,
      project: z.object(projectShape).describe('What is being built.'),
    },
    annotations: readOnly,
    outputSchema: {
      status: z.enum(['ok', 'ambiguous', 'no_match', 'unsupported', 'error']),
      ...resolutionOutput,
      estimate: z.object({ low: z.number(), high: z.number() }).optional(),
      possible_additional: z.object({ low: z.number(), high: z.number() }).nullable().optional(),
      quotes_needed: z.number().optional(),
      quote_categories: z.array(z.string()).max(6).optional().describe('Examples from the public professional or issue preview linked to unpriced work. Several items can share a category; some have no public category.'),
      screened_at: z.string().nullable().optional().describe('When this map screen was performed; cached screens retain their original timestamp.'),
      coverage: z.object({
        complete: z.boolean(), unread_layers: z.array(z.string()), unread_records: z.array(z.string()).optional(),
        layers: z.array(z.object({ id: z.string(), label: z.string(), status: z.enum(['read', 'partial', 'unavailable']), secondary_check: z.object({ source: z.url(), observation: z.enum(['unresolved', 'none', 'on_parcel', 'nearby']), checked_at: z.string() }).optional() }))
          .describe('Read status of each configured map layer. A successful read alone does not indicate presence or absence of a constraint.'),
      }).optional(),
      unassessed_scope: z.array(z.object({ id: z.string(), label: z.string() })).optional(),
      agencies: z.object({
        firm: z.number(), possible: z.number(), professionals: z.number(),
        list: z.array(z.object({ name: z.string(), tier: z.string(), level: z.string(), role: z.string() })).max(6),
      }).optional(),
      professionals: z.array(z.object({ name: z.string(), level: z.string(), role: z.string() })).max(6).optional(),
      issues: z.array(z.object({ title: z.string(), level: z.string(), basis: z.string() })).max(6).optional(),
      parcel: z.object({ label: z.string(), jurisdiction: z.string(), zoning: z.string().nullable() }).optional(),
      project_label: z.string().optional(),
      report_url: z.string().optional(),
      sources_checked: z.string().nullable().optional(),
      source_preview: z.object({
        claim: z.string(), authority: z.string(), jurisdiction: z.string(), url: z.url(),
        source_date: z.string().nullable(), checked: z.string().nullable(), qualifier: z.string(),
      }).nullable().optional().describe('One public source for the stated claim in this estimate, or null when no eligible record can be shared.'),
      disclaimer: z.string().optional(),
    },
  }, async ({ project, ...location }) => {
    try {
      const { target, response } = await resolveTarget(ctx, location);
      if (response) return response;
      return await ctx.withEstimateBudget(async () => {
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
            agencies: summary.agencies,
            professionals: summary.professionals,
            issues: summary.issues,
            quote_categories: summary.quote_categories,
            screened_at: summary.screened_at || null,
            parcel: { label: summary.parcel.label, jurisdiction: summary.parcel.jurisdiction, zoning: summary.parcel.zoning },
            project_label: summary.project_label,
            report_url: url,
            sources_checked: summary.checked,
            source_preview: summary.source_preview,
            disclaimer: 'Screening estimate from public maps and published fee schedules. Not an approval, a determination or a quote. Items needing quotes are excluded from the range.',
          },
        };
      });
    } catch (error) {
      ctx.events.log({ event: 'estimate_failed', source: 'mcp', status: error instanceof EngineError ? error.code : 'engine_error' });
      return failure(error);
    }
  });

  registerTool('who_issues_permits', {
    title: 'Identify the local permitting office',
    description: 'Find the likely local building and land-use office using parcel geometry and published boundary maps. Unknown, mixed and overlapping jurisdictions need agency confirmation. Appropriate for routing questions without a cost estimate.',
    inputSchema: locationInputs,
    annotations: readOnly,
    outputSchema: { ...resolutionOutput, status: z.enum(['ok', 'confirm', 'ambiguous', 'no_match', 'unsupported', 'error']),
      local_authority: z.object({ name: z.string(), url: z.string().nullable() }).nullable().optional(),
      county: z.string().optional(), mapped_city: z.string().nullable().optional(), overlapping_land: z.array(z.string()).optional(),
      unread_boundaries: z.array(z.string()).optional(), boundary_source: z.string().nullable().optional(), screened_at: z.string().optional() },
  }, async location => {
    const gate = ctx.limit('search');
    if (gate) return gate;
    try {
      const { target, response } = await resolveTarget(ctx, location);
      if (response) return response;
      const route = await ctx.engine.jurisdiction(target);
      const office = route.local_authority;
      const text = office ? 'Local building and land-use contact: ' + office.name + (office.url ? '. Agency reference: ' + office.url : '')
        : 'Local issuing authority needs confirmation.' + (route.overlapping_land.length ? ' ' + route.overlapping_land.join(', ') + '.' : '');
      return brief(route, [text, ...route.unread_boundaries.map(name => 'Incomplete boundary: ' + name), route.next_step, route.boundary_source].filter(Boolean).join('\n'));
    } catch (error) { return failure(error); }
  });

  registerTool('professionals_needed', {
    title: 'Identify professional disciplines',
    description: 'Screen a residential parcel and project scope for professional categories such as a septic designer or wetland specialist. Returns a brief scope-based list with uncertainty. Individual practices, bids and binding requirements require direct confirmation.',
    inputSchema: { ...locationInputs, project: z.object(projectShape) },
    annotations: readOnly,
    outputSchema: { ...resolutionOutput, status: z.enum(['ok', 'ambiguous', 'no_match', 'unsupported', 'error']),
      professionals: z.array(z.object({ name: z.string(), level: z.string(), role: z.string(), credential_reference: z.object({ authority: z.string(), url: z.url() }).nullable() })).max(6).optional(),
      total_categories: z.number().int().optional(), coverage_complete: z.boolean().optional(), unread_layers: z.array(z.string()).optional(),
      unread_records: z.array(z.string()).optional(),
      unassessed_scope: z.array(z.object({ id: z.string(), label: z.string() })).optional(), disclaimer: z.string().optional() },
  }, async ({ project, ...location }) => {
    try {
      const { target, response } = await resolveTarget(ctx, location);
      if (response) return response;
      return await ctx.withEstimateBudget(async () => {
        const summary = await ctx.engine.estimate({ county: target.county, parcel: target.parcel, project });
        const professionals = summary.professionals.slice(0, 6).map(({ name, level, role }) => ({
          name, level, role: role || '', credential_reference: credentialReference(name),
        }));
        const disclaimer = 'The scoped screening suggests disciplines for follow-up. Confirm needs, qualifications and scope with the responsible authority.';
        const text = professionals.length ? professionals.map(row => row.name + ' (' + row.level + ')' + (row.credential_reference ? ' — credential information: ' + row.credential_reference.url : '')).join('\n') : 'No professional categories surfaced in this screening.';
        return brief({ status: 'ok', professionals, total_categories: summary.agencies.professionals, coverage_complete: summary.coverage.complete,
          unread_layers: summary.coverage.unread_layers, unread_records: summary.coverage.unread_records || [], unassessed_scope: summary.unassessed_scope, disclaimer },
          [text, summary.agencies.professionals > professionals.length && ('Showing ' + professionals.length + ' of ' + summary.agencies.professionals + ' professional categories.'), !summary.coverage.complete && 'Map or record coverage is incomplete.', summary.coverage.unread_records?.length && ('Unread records: ' + summary.coverage.unread_records.join(', ')), summary.unassessed_scope.length > 0 && 'Some project scope was not assessed.', disclaimer].filter(Boolean).join('\n'));
      });
    } catch (error) { return failure(error); }
  });

  server.registerPrompt('adu_budget_walkthrough', {
    title: 'Davapprove detached ADU budget walkthrough',
    description: 'Plan the questions to ask about a detached backyard cottage in Washington.',
  }, () => ({
    messages: [{ role: 'user', content: { type: 'text', text: 'Help me budget for permitting a detached ADU. Check county coverage, then ask for the project location and any missing scope. Verify the parcel before naming an issuing office. Use the estimate only when the location is resolved. Explain the preliminary range, likely agencies and professionals, quote categories, and map checks needing confirmation. Cite any source preview only for its stated claim and offer the full report link privately.' } }],
  }));
  return server;
}

module.exports = { createMcpServer, reportUrl, estimateText, VERSION };
