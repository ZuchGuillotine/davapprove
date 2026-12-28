/*
 * Server-side screening engine. Loads ../bid-assistant unchanged (the same modules the web
 * workspace and CLI use), so every figure still traces to data/fees.json and citations.json.
 *
 *   search(query)                   parcel suggestions across supported counties
 *   estimate({county, parcel, project})  basic summary (BidQuick.summarize): open, no line items
 *   report({county, parcel, project})    full findings, costs, agencies and citations: signed-in only
 */
'use strict';
const { parseAddress, placeMatch } = require('./location');
const fs = require('node:fs/promises');
const path = require('node:path');

const BID = process.env.BID_ASSISTANT_DIR || path.join(__dirname, '../../bid-assistant');
const load = (file) => require(path.join(BID, file));

const SCREEN_TTL_MS = Number(process.env.SCREEN_CACHE_TTL_MS || 60 * 60 * 1000);
const SCREEN_CACHE_MAX = Number(process.env.SCREEN_CACHE_MAX || 200);
const MAX_CONCURRENT_SCREENS = Number(process.env.MAX_CONCURRENT_SCREENS || 4);

class EngineError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

// Publish provenance for a single priced base allowance. Only the MCP caller can opt in.
// Keep this projection separate from the detailed report and its entitlement checks.
function selectSourcePreview({ facts, screening, report }, summary, data) {
  const jurisdiction = facts.jurisdiction;
  if (!jurisdiction?.county || jurisdiction.status === 'unknown' || jurisdiction.trust_status !== 'none' ||
      jurisdiction.military || jurisdiction.tribal_zoning || jurisdiction.reservation ||
      jurisdiction.off_reservation_trust || jurisdiction.tribal_names?.length) return null;

  // Regional packs use different authority layers. A truncated layer can still carry features.
  const boundaryLayers = ['city', 'tribal_lands', 'reservation', 'military', 'zoning'];
  if (boundaryLayers.some(id => screening.layers[id]?.truncated ||
      screening.layers[id]?.status === 'unknown')) return null;

  const profile = data.region?.profiles?.[jurisdiction.city || 'County'];
  const profileFees = new Set((profile?.fees || []).map(entry => entry.fee));
  // Authorize the exact publication curated on this jurisdiction's verified profile,
  // including official city .us/.org sites and documents on municipal code hosts.
  const profileUrls = new Set((profile?.citations || []).map(id => data.citations[id])
    .filter(record => record?.verified).flatMap(record => [record.url, record.verified_against])
    .filter(url => typeof url === 'string' && url.startsWith('https://')));
  const localPayees = jurisdiction.city
    ? [jurisdiction.city, `City of ${jurisdiction.city}`]
    : [`${jurisdiction.county} County`, `${jurisdiction.county} County DCD`, `${jurisdiction.county} DCD`];

  let item;
  let bestRank = Infinity;
  for (const row of report.costs.items) {
    if (row.kind !== 'agency_fee' || row.basis !== 'published' || row.unpriced || row.excluded ||
        row.bucket !== 'base' || !['required', 'likely'].includes(row.level) ||
        !(row.high > 0) || !row.payee || !(row.source?.date || row.source?.checked) ||
        !URL.canParse(row.source.url)) continue;
    const url = new URL(row.source.url);
    if (url.protocol !== 'https:' || url.username || url.password) continue;
    const profileFee = profileFees.has(row.fee);
    const curated = profileFee && profileUrls.has(row.source.url);
    if (!url.hostname.endsWith('.gov') && !curated) continue;
    let rank = 2;
    if (profileFee || localPayees.includes(row.payee)) {
      const label = data.fees[row.fee]?.label || '';
      rank = /\b(building|plan review|plan check|planning|zoning)\b/i.test(label) ? 0 : 1;
    }
    if (rank < bestRank) {
      item = row;
      bestRank = rank;
    }
    if (rank === 0) break;
  }
  if (!item) return null;
  return {
    claim: bestRank === 0
      ? `The base estimate includes a local building or planning allowance based on a fee payable to ${item.payee}.`
      : `The base estimate includes an agency-fee allowance payable to ${item.payee}.`,
    authority: item.payee,
    jurisdiction: summary.parcel.jurisdiction,
    url: item.source.url,
    source_date: item.source.date || null,
    checked: item.source.checked || null,
    qualifier: 'This source supports one component. The issuing authority confirms applicability and the amount due.',
  };
}

// Match the visible homeowner preview. Quote categories are drawn only from those
// same labels, and only when an actually unpriced component is linked to that group.
const PUBLIC_PREVIEW_LIMIT = 6;

function estimatePreview(summary, result, data, pack) {
  summary.agencies.list = summary.agencies.list.slice(0, PUBLIC_PREVIEW_LIMIT);
  summary.professionals = summary.professionals.slice(0, PUBLIC_PREVIEW_LIMIT);
  summary.issues = summary.issues.slice(0, PUBLIC_PREVIEW_LIMIT);
  const quoteFindingIds = new Set(result.report.costs.items
    .filter(item => item.unpriced && !item.excluded)
    .flatMap(item => item.findings));
  const quoteFindings = result.report.findings.filter(finding => quoteFindingIds.has(finding.id));
  const quoteAgencies = new Set(quoteFindings.map(finding => data.agencies[finding.agency]?.name));
  const quoteTitles = new Set(quoteFindings.map(finding => finding.title));
  summary.quote_categories = [...new Set([
    ...summary.professionals.filter(pro => quoteAgencies.has(pro.name)).map(pro => pro.name),
    ...summary.issues.filter(issue => quoteTitles.has(issue.title)).map(issue => issue.title),
  ])].slice(0, PUBLIC_PREVIEW_LIMIT);
  summary.coverage.layers = pack.layers.map(layer => {
    const read = result.screening.layers[layer.id];
    let status = 'unavailable';
    if (read && ['none', 'nearby', 'on_parcel'].includes(read.status)) {
      status = read.truncated ? 'partial' : 'read';
    }
    const health = { id: layer.id, label: layer.label || layer.id, status };
    if (layer.id === 'flood' && read?.secondary_check) health.secondary_check = read.secondary_check;
    return health;
  });
  summary.coverage.unread_layers = summary.coverage.layers.filter(layer => layer.status !== 'read')
    .map(layer => layer.label);
  if (summary.coverage.unread_layers.length) summary.coverage.complete = false;
  for (const range of [summary.estimate, summary.possible]) {
    if (range) {
      range.low = Math.round(range.low);
      range.high = Math.round(range.high);
    }
  }
  summary.source_preview = selectSourcePreview(result, summary, data);
}

/** A small FIFO-limited semaphore so a burst of estimates cannot flood county map servers. */
function limiter(max) {
  let active = 0;
  const waiting = [];
  return async function run(task) {
    if (active >= max) await new Promise((resolve) => waiting.push(resolve));
    active++;
    try { return await task(); } finally { active--; const next = waiting.shift(); if (next) next(); }
  };
}

/**
 * deps (optional, for tests): { Screen } replacing the map screening, { preparePack(pack) } to
 * stub a pack's county lookups, { now } for the clock.
 */
function createEngine(deps = {}) {
  const Geo = load('lib/geo.js');
  const Screen = deps.Screen || load('lib/screen.js');
  const Engine = load('lib/engine.js');
  const Quick = load('lib/quick.js');
  const BASE = load('data/data.js');
  const regionManifest = load('data/regions.js');
  const RegionalPack = load('packs/wa-regional.js');
  const packs = { 'wa-kitsap': load('packs/wa-kitsap.js') };
  const rulesets = {
    federal: load('rules/federal.js'),
    'wa-state': load('rules/wa-state.js'),
    'wa-kitsap': load('rules/wa-kitsap.js'),
    'wa-regional': load('rules/wa-regional.js'),
  };
  const regions = load('lib/regions.js').create(BASE, regionManifest, async (url) => ({
    ok: true,
    json: async () => JSON.parse(await fs.readFile(path.join(BID, url), 'utf8')),
  }));
  const now = deps.now || Date.now;
  const counties = BASE.meta.jurisdictions.filter((j) => j.available).map((j) => ({ id: j.id, name: j.name }));
  const contexts = new Map();
  const screens = new Map();
  const throttle = limiter(MAX_CONCURRENT_SCREENS);

  function context(id) {
    if (!counties.some((c) => c.id === id)) throw new EngineError(422, 'unsupported_county', `Unsupported county "${id}". Supported: ${counties.map((c) => c.id).join(', ')}.`);
    if (!contexts.has(id)) {
      contexts.set(id, regions.load(id).then((data) => {
        const pack = id === 'wa-kitsap' ? packs['wa-kitsap'] : RegionalPack.create(data.region);
        return { data, pack: deps.preparePack ? deps.preparePack(pack) : pack };
      }).catch((error) => { contexts.delete(id); throw error; }));
    }
    return contexts.get(id);
  }

  /** Screening depends only on the parcel, so it is cached; project-specific steps always rerun. */
  function cachedScreen(pack, parcel, options) {
    const key = `${pack.id}:${parcel.parcel_key}`;
    const hit = screens.get(key);
    if (hit && now() - hit.at < SCREEN_TTL_MS) return hit.promise;
    const promise = throttle(() => Screen.screenParcel(pack, parcel, { ...options, signal: AbortSignal.timeout(70_000) }));
    screens.set(key, { at: now(), promise });
    promise.catch(() => screens.delete(key));
    // A screen with an unread layer is not reused: a retry may read it.
    promise.then((s) => { if ([...Object.values(s.layers || {}), ...Object.values(s.tables || {})].some((l) => l.status === 'unknown' || l.truncated)) screens.delete(key); }, () => {});
    if (screens.size > SCREEN_CACHE_MAX) screens.delete(screens.keys().next().value);
    return promise;
  }

  async function search(query, countyId, { verifyExact = false } = {}) {
    const raw = String(query || '').trim();
    if (raw.length < 3) throw new EngineError(400, 'query_too_short', 'Enter at least 3 characters of an address or parcel number.');
    if (raw.length > 120) throw new EngineError(400, 'query_too_long', 'Search text is too long.');
    const queryPlace = parseAddress(raw);
    const wanted = countyId ? counties.filter(county => county.id === countyId) : counties;
    if (!wanted.length) throw new EngineError(422, 'unsupported_county', 'This county is outside current coverage.');
    if (queryPlace.outside) return { hits: [], failed_counties: [], truncated: false };
    const parcelSearch = /^(?=.*\d{3})[A-Z0-9.-]{3,24}$/i.test(raw);
    const matchesStreet = row => parcelSearch ? raw.toUpperCase() === String(row.parcel_key).toUpperCase()
      : queryPlace.street === parseAddress(row.street || row.label).street;
    const settled = await Promise.allSettled(wanted.map(async county => {
      const { pack } = await context(county.id);
      const rows = await pack.search(parcelSearch ? raw : queryPlace.street, { allCandidates: true });
      const source = { rows, fuzzyCapped: !!rows.truncated, exactVerified: !rows.truncated };
      if (!rows.truncated || !verifyExact || parcelSearch || !/^\d+\s+\S/.test(queryPlace.street)) return source;
      // A county may have many fuzzy suggestions for a house number. A second,
      // bounded query includes the complete street and checks every candidate in
      // that smaller result. An outage leaves the original suggestions intact.
      let precise;
      try { precise = await pack.search(queryPlace.street, { allCandidates: true, verifyExact: true }); }
      catch { return source; }
      const exactRows = precise.filter(matchesStreet);
      const exactIds = new Set(exactRows.map(row => String(row.parcel_key)));
      source.exactVerified = !precise.truncated && rows.filter(matchesStreet).every(row => exactIds.has(String(row.parcel_key)));
      source.rows = [...exactRows, ...rows];
      return source;
    }));
    const failed = [], matches = [];
    let incomplete = false, exactVerified = true;
    settled.forEach((result, index) => {
      const county = wanted[index];
      if (result.status === 'rejected') { failed.push(county.id); return; }
      incomplete ||= result.value.fuzzyCapped;
      exactVerified &&= result.value.exactVerified;
      for (const row of result.value.rows) {
        const place = placeMatch(queryPlace, row);
        if (place === 'conflict') continue;
        const exactStreet = matchesStreet(row);
        const hit = { label: row.label, sublabel: row.sublabel || null, parcel_key: String(row.parcel_key), county: county.id, county_name: county.name };
        if (row.city) hit.city = row.city;
        if (row.zip) hit.zip = row.zip;
        matches.push({ hit, exactStreet, localityKnown: place === 'match', score: row.score || 0 });
      }
    });
    if (failed.length === wanted.length) throw new EngineError(503, 'search_unavailable', 'County parcel search is unavailable right now. Retry shortly.');
    matches.sort((a, b) => Number(b.exactStreet) - Number(a.exactStreet) || Number(b.localityKnown) - Number(a.localityKnown) || b.score - a.score);
    // One assessor parcel may carry several situs rows. Keep the strongest
    // compatible address for each parcel after exactness and locality ranking.
    const byParcel = new Map();
    for (const match of matches) {
      const key = match.hit.county + ':' + match.hit.parcel_key;
      if (!byParcel.has(key)) byParcel.set(key, match);
    }
    const distinct = [...byParcel.values()];
    const exact = distinct.filter(match => match.exactStreet);
    const unique = !failed.length && exactVerified && exact.length === 1 && exact[0].localityKnown;
    return { hits: distinct.slice(0, 10).map(match => match.hit), failed_counties: failed,
      truncated: incomplete || distinct.length > 10, ...(unique ? { exact_match: exact[0].hit } : {}),
      ...(distinct.length && !distinct[0].localityKnown ? { unverified_locality: true } : {}) };
  }

  function checkProject(project) {
    if (!project || typeof project !== 'object' || Array.isArray(project)) throw new EngineError(400, 'invalid_project', 'project must be an object with a type.');
    if (!Engine.PROJECT_TYPES[project.type]) throw new EngineError(400, 'invalid_project_type', `Unknown project type. Use one of: ${Object.keys(Engine.PROJECT_TYPES).join(', ')}.`);
    if (project.scope_items != null && !Array.isArray(project.scope_items)) throw new EngineError(400, 'invalid_scope_items', 'scope_items must be an array.');
    // Only fields the engine understands survive; scope_items are filtered to the known catalog.
    const normal = Engine.normaliseProject(project);
    const scope = Quick.scopeItems(project.scope_items);
    if (scope.length) normal.scope_items = scope;
    return normal;
  }

  async function resolveParcel(pack, parcel) {
    const key = String(parcel || '').trim();
    if (!key || key.length > 40) throw new EngineError(400, 'invalid_parcel', 'parcel must be a parcel key from search.');
    let parcelRecord;
    try {
      parcelRecord = await pack.parcelById(key);
    } catch (error) {
      const message = String(error && error.message);
      if (/^Invalid (assessor account ID|parcel identifier)/.test(message)) throw new EngineError(400, 'invalid_parcel', 'That is not a parcel key for this county. Use a parcel_key from search.');
      if (/truncated|incomplete/i.test(message)) throw new EngineError(422, 'parcel_incomplete', 'The county returned an incomplete parcel boundary. Confirm the parcel with the assessor.');
      throw new EngineError(503, 'county_unavailable', `County parcel records are unavailable right now (${message.slice(0, 120)}). Retry shortly.`);
    }
    if (!parcelRecord) throw new EngineError(404, 'parcel_not_found', 'No tax parcel matched that key. It may be right-of-way, water or an untaxed tract.');
    return parcelRecord;
  }

  async function jurisdiction({ county, parcel }) {
    const { pack, data } = await context(county);
    const record = await resolveParcel(pack, parcel);
    const boundaryIds = new Set(['city', 'tribal_lands', 'reservation', 'military', 'zoning',
      'census_state_reservation', 'census_trust', 'census_reservation', 'government_land']);
    if (county === 'wa-kitsap') boundaryIds.add('smp');
    const boundaryPack = { ...pack, tables: [], layers: pack.layers.filter(layer => boundaryIds.has(layer.id)).map(layer => ({ ...layer, whole_parcel: true })) };
    const screening = await throttle(() => Screen.screenParcel(boundaryPack, record, { signal: AbortSignal.timeout(30000) }));
    const facts = pack.deriveFacts(screening);
    const j = facts.jurisdiction;
    const missing = boundaryPack.layers.filter(layer => !screening.layers[layer.id] ||
      screening.layers[layer.id].status === 'unknown' || screening.layers[layer.id].truncated).map(layer => layer.label);
    const cityLayer = screening.layers.city;
    const overlays = [];
    if (j.reservation || j.tribal_zoning || j.off_reservation_trust || j.tribal_names?.length || j.trust_status === 'on_parcel' ||
        screening.layers.reservation?.status === 'on_parcel') overlays.push('Tribal land or reservation boundary');
    if (j.military) overlays.push('Military land');
    const mixedCity = data.region?.city?.uninc_field && j.city &&
      cityLayer?.features.some(feature => Number(feature.attrs[data.region.city.uninc_field]) === 1);
    const unresolved = missing.length || j.status === 'unknown' || j.trust_status === 'unknown' || mixedCity || overlays.length;
    const kitsapCityIds = { Poulsbo: 'city-poulsbo', Bremerton: 'city-bremerton', 'Port Orchard': 'city-port-orchard', 'Bainbridge Island': 'city-bainbridge' };
    const agencyId = data.region ? data.region.profiles[j.city || 'County']?.agency : (j.city ? kitsapCityIds[j.city] : 'kitsap-dcd');
    const agency = data.agencies[agencyId];
    return {
      status: unresolved ? 'confirm' : 'ok',
      local_authority: unresolved ? null : { name: agency?.name || (j.city || j.county + ' County') + ' permitting office', url: agency?.url || null },
      county: j.county, mapped_city: j.city || null, overlapping_land: overlays, unread_boundaries: missing,
      boundary_source: cityLayer?.layer?.url || null, screened_at: screening.screened_at,
      next_step: unresolved ? 'Confirm the parcel boundary and applicable authority with local planning and any affected tribal or federal jurisdiction.'
        : 'Start with this local office for building and land-use review. Confirm the project scope directly; health, utility, trade and other agencies may have separate authority.',
    };
  }

  async function analyze({ county, parcel, project }) {
    const normal = checkProject(project);
    const { pack, data } = await context(county);
    const parcelRecord = await resolveParcel(pack, parcel);
    const result = await Quick.analyze({ pack, data, rulesets, Screen: { screenParcel: cachedScreen }, Geo, Engine }, parcelRecord, normal);
    return { result, project: normal, data, pack };
  }

  async function estimate(input, { includeMcpSource = false } = {}) {
    const { result, project, data, pack } = await analyze(input);
    const summary = { county: input.county, ...Quick.summarize(result, project, data) };
    if (includeMcpSource) estimatePreview(summary, result, data, pack);
    return summary;
  }

  /** The full report: what the signed-in workspace shows, as data. No geometry or owner fields. */
  async function report(input) {
    const { result, project, data } = await analyze(input);
    const { report: r, facts, screening, grid } = result;
    const citationIds = new Set();
    r.findings.forEach((f) => f.citations.forEach((id) => citationIds.add(id)));
    (r.independent_checks || []).forEach((c) => (c.citations || []).forEach((id) => citationIds.add(id)));
    const citations = {};
    citationIds.forEach((id) => {
      const c = data.citations[id];
      if (c) citations[id] = { citation: c.citation, title: c.title || null, url: c.url, verified: !!c.verified, verified_against: c.verified_against || null, excerpt: c.excerpt || null, excerpt_kind: c.excerpt_kind || null, summary: c.summary || null, fetched: c.fetched || null, source_currency: c.source_currency || null };
    });
    const j = facts.jurisdiction || {};
    return {
      county: input.county,
      summary: Quick.summarize(result, project, data),
      project,
      parcel: { key: facts.parcel.key, account_no: facts.parcel.account_no || null, situs: facts.parcel.situs || null, area_sqft: facts.parcel.area_sqft, zone_code: facts.parcel.zone_code || null, zone_name: facts.parcel.zone_name || null, vacant: facts.parcel.vacant },
      jurisdiction: { label: Quick.jurisdictionLabel(facts), status: j.status, county: j.county || null, city: j.city || null, uga: j.uga || null, fire_district: j.fire_district || null },
      findings: r.findings.map((f) => ({ id: f.id, agency: f.agency, level: f.level, basis: f.basis || 'documented', title: f.title, why: f.why, confirm: f.confirm || null, authority_role: f.authority_role || null, research_date: f.research_date || null, citations: f.citations, costs: f.costs.filter(Boolean).map((c) => ({ fee: c.fee, label: c.label, low: c.unpriced ? null : c.low, high: c.unpriced ? null : c.high, unpriced: !!c.unpriced, bucket: c.bucket, note: c.note || null })) })),
      agencies: r.agencies.map((a) => ({ name: a.name, tier: a.tier, level: a.level, role: a.role || null, url: a.url || null, phone: a.phone || null, findings: a.findings })),
      costs: { items: r.costs.items.map((c) => ({ fee: c.fee, label: c.label, kind: c.kind, payee: c.payee || null, bucket: c.bucket, low: c.unpriced ? null : c.low, high: c.unpriced ? null : c.high, unpriced: !!c.unpriced, basis: c.basis || null, source: c.source ? { title: c.source.title || null, url: c.source.url || null, date: c.source.date || null, checked: c.source.checked || null } : null, note: c.note || null })), totals: { base: r.costs.totals.base, contingent: r.costs.totals.contingent, unpriced: r.costs.totals.unpriced } },
      independent_checks: (r.independent_checks || []).map((c) => ({ id: c.id, label: c.label, status: c.status, citations: c.citations || [] })),
      citations,
      map_layers: Object.values(screening.layers).map((l) => ({ id: l.id, label: (l.layer && l.layer.label) || l.id, publisher: (l.layer && l.layer.publisher) || null, status: l.truncated ? 'partial' : l.status, error: l.error || null })),
      constrained: { core_pct: grid.totals.core.pct, buffer_pct: grid.totals.buffer.pct, review_pct: grid.totals.review.pct, unresolved: Quick.incomplete(facts, screening, project) },
      sources: { reference_revision: data.meta.reference_revision || data.meta.research_date, research_date: data.meta.research_date, screened_at: screening.screened_at },
      limits: 'Screening for bids and early planning. Agencies decide; maps are approximate at lot scale. Not an approval, a determination, legal advice or a quote.',
    };
  }

  function coverage() {
    return {
      counties: counties.map((c) => ({ ...c, state: 'WA', tier: 'deep' })),
      project_types: Object.fromEntries(Object.entries(Engine.PROJECT_TYPES).map(([id, t]) => [id, t.label])),
      project_type_defaults: Engine.PROJECT_TYPES,
      scope_items: Object.fromEntries(Object.entries(Quick.SCOPE_ITEMS).map(([id, s]) => [id, s.label])),
      reference_revision: BASE.meta.reference_revision || BASE.meta.research_date,
    };
  }

  return { search, jurisdiction, estimate, report, coverage, counties, projectTypes: Engine.PROJECT_TYPES, scopeItems: Quick.SCOPE_ITEMS };
}

module.exports = { createEngine, EngineError };
