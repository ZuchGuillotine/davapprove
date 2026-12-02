'use strict';

const { z } = require('zod');
const { EngineError } = require('./engine');
const { areaFor } = require('./location');

const countyInputs = {
  county: z.string().max(80).optional().describe('County ID from get_coverage, such as wa-kitsap.'),
  county_code: z.string().regex(/^\d{5}$/).optional().describe('US county FIPS code. An unsupported county returns coverage guidance.'),
};
const locationInputs = { ...countyInputs,
  parcel_key: z.string().min(1).max(40).optional().describe('Parcel key from search_parcels, paired with its county.'),
  address: z.string().min(3).max(120).optional().describe('Street address, optionally with postal city, state and ZIP.'),
};
const hitSchema = z.object({ label: z.string(), sublabel: z.string().nullable(), parcel_key: z.string(), county: z.string(),
  county_name: z.string(), city: z.string().optional(), zip: z.string().optional() });
const resolutionOutput = {
  candidates: z.array(hitSchema).optional(), code: z.string().optional(), message: z.string().optional(),
  coverage_url: z.string().optional(), government_directory: z.string().optional(), next_step: z.string().optional(), retry_after_seconds: z.number().int().positive().optional(),
};
const brief = (structuredContent, text) => ({ content: [{ type: 'text', text }], structuredContent });
const describeHit = h => [h.label, h.sublabel, h.county_name, 'county: ' + h.county + ', parcel_key: ' + h.parcel_key].filter(Boolean).join(' — ');

async function resolveArea(ctx, input) {
  const area = areaFor(input.county, input.county_code, ctx.engine.counties);
  if (area.invalid) throw new EngineError(400, 'invalid_county', area.invalid);
  if (area.supported !== false) return { county: area.id };
  if (ctx.beta && area.state) await ctx.beta.record({ state: area.state, county: area.name, supported: false }, false);
  const message = (area.state ? area.name + ', ' + area.state : area.name) + ' is outside current Davapprove coverage.';
  const next = 'Confirm city limits with the local assessor’s parcel map, then contact the city or county building department.';
  const url = 'https://davapprove.com/coverage/';
  // Checked public handoff pages. County coverage is separate from city permitting authority.
  const permitOffices = new Map([
    ['WA:Clark County', 'https://clark.wa.gov/community-development/permit-center-locations-and-agency-contacts'],
    ['WA:Spokane County', 'https://www.spokanecounty.gov/5492/Building-Planning'],
  ]);
  const directory = permitOffices.get(area.state + ':' + area.name) || 'https://www.usa.gov/local-governments';
  return { response: brief({ status: 'unsupported', code: 'unsupported_county', message, next_step: next, coverage_url: url, government_directory: directory }, message + ' ' + next + ' Official local government directory: ' + directory + ' Current coverage: ' + url) };
}

async function resolveTarget(ctx, input) {
  const area = await resolveArea(ctx, input);
  if (area.response) return area;
  if (input.parcel_key) {
    if (!area.county) throw new EngineError(400, 'missing_county', 'Supply the county for this parcel key.');
    return { target: { county: area.county, parcel: input.parcel_key, label: '' } };
  }
  if (!input.address) throw new EngineError(400, 'missing_location', 'Give a county and parcel_key from search_parcels or a street address.');
  const results = await ctx.engine.search(input.address, area.county, { verifyExact: true });
  const incomplete = results.truncated || results.failed_counties.length > 0;
  let hit = results.exact_match;
  if (!hit && results.hits.length === 1 && !incomplete && !results.unverified_locality) hit = results.hits[0];
  if (hit) return { target: { county: hit.county, parcel: hit.parcel_key, label: hit.label } };
  if (!results.hits.length) {
    if (incomplete) throw new EngineError(503, 'search_incomplete', 'Some county search results were unavailable. Retry before drawing a conclusion about this property.');
    const message = 'No matching parcel was found. Check the street address, supported county or assessor parcel number.';
    return { response: brief({ status: 'no_match', message }, message) };
  }
  const message = incomplete ? 'County results are incomplete. Confirm the intended parcel from the suggestions.'
    : 'Confirm the intended parcel using its county and parcel key.';
  return { response: brief({ status: 'ambiguous', message, candidates: results.hits }, message + '\n' + results.hits.map(describeHit).join('\n')) };
}

module.exports = { countyInputs, locationInputs, hitSchema, resolutionOutput, resolveArea, resolveTarget, brief, describeHit };
