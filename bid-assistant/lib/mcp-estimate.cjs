const Arc = require('./arcgis.js');
const Engine = require('./engine.js');
const { price: regionalPrice } = require('../rules/wa-regional.js');
const { estimateBuildingPermit, cityBuildingPermit } = require('../rules/wa-kitsap.js');

const COUNTIES = ['wa-kitsap', 'wa-king', 'wa-skagit'];
const KITSAP_SCHEDULES = {
  'Bainbridge Island': { prefix: 'bi', citation: 'bi-fees-2026', review: 'bi-plan-check' },
  Bremerton: { prefix: 'br', citation: 'br-fees-2026', review: 'br-plan-review' },
  'Port Orchard': { prefix: 'po', citation: 'po-fees', review: 'po-plan-review' },
  Poulsbo: { prefix: 'pb', citation: 'pb-building-fees', review: 'pb-plan-review' }
};
const PROJECT_TYPES = {
  detached_adu: 'adu',
  addition: 'addition',
  new_home: 'new_sfr',
  garage_or_shop: 'accessory',
  rebuild: 'rebuild'
};
const SCOPE_FIELDS = ['new_sqft', 'construction_value', 'wastewater', 'water', 'bedrooms',
  'hard_surface_sqft', 'disturbance_sqft', 'grading_cy'];
const SCENARIO_FIELDS = ['new_sqft', 'bedrooms', 'hard_surface_sqft', 'disturbance_sqft', 'grading_cy'];
const COUNTY_KEYS = { 'wa-kitsap': /^\d{1,7}$/, 'wa-king': /^\d{10}$/, 'wa-skagit': /^P\d+$/ };

function question(field, prompt, why, ifUnknown) {
  return { field, prompt, why, if_unknown: ifUnknown };
}

const LOCATION_QUESTION = question('location',
  'What is the property address or parcel number? If you are still looking, what city or county are you considering?',
  'Local permit schedules and site reviews depend on where the work will take place.',
  'Explain the cost categories and ask the user to return when they have a location.');
const AREA_QUESTION = question('project.new_sqft', 'About how many square feet of new space are you planning?',
  'Floor area can affect building and impact fees. A rough size is enough for a planning estimate.',
  'Pass "unknown" to see a partial estimate using a clearly labeled example size, or provide a scenario size.');
const VALUE_QUESTION = question('project.construction_value',
  'Do you have a rough construction value for the work, such as a contractor’s bid?',
  'The building fee schedule uses permit valuation. The agency may determine a different value.',
  'Pass "unknown" and show the priced subtotal with valuation-based fees still open.');

function citation(data, id) {
  const c = data.citations[id];
  return c && { id, title: c.title, url: c.verified_against || c.url, checked_on: c.fetched,
    verified: c.verified, currency_note: c.source_currency || null };
}

function feeSources(fee) {
  if (!fee?.source) return [];
  return [{ title: fee.source.title, url: fee.source.url, schedule_date: fee.source.date || null },
    ...(fee.components || []).filter(c => c.source_url).map(c => ({
      title: c.item, url: c.source_url, schedule_date: c.effective || null
    }))];
}

function money(value) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(value);
}

function amount(range) {
  return range.low === range.high ? money(range.low) : `${money(range.low)}–${money(range.high)}`;
}

function previewLine(fee, price) {
  const range = price.unpriced ? null : { low: Engine.roundMoney(price.low), high: Engine.roundMoney(price.high) };
  return { id: fee.id, label: fee.label, kind: fee.kind, payee: fee.payee, range,
    note: price.note || fee.note, sources: feeSources(fee) };
}

async function selectParcel(location, counties, loadCounty) {
  const input = location.parcel_number || location.address;
  const results = await Promise.allSettled(counties.map(async county => {
    const { pack } = await loadCounty(county);
    const id = location.parcel_number?.replace(/\s/g, '').toUpperCase();
    const key = id?.replace(/-/g, '');
    if (key && COUNTY_KEYS[county].test(key)) {
      const parcel = await pack.parcelById(key);
      return { candidates: parcel ? [{ county, parcel_number: parcel.parcel_key,
        label: parcel.situs || `${pack.county} parcel ${parcel.parcel_key}`, exact: true, parcel }] : [] };
    }
    // Regional keys vary by county. County adapters own normalization and identity lookup.
    const hits = await pack.search(id || input);
    return {
      truncated: hits.truncated === true,
      candidates: hits.map(hit => ({
        county, parcel_number: hit.parcel_key, label: hit.label, detail: hit.sublabel,
        exact: id ? hit.score === 1 : Arc.normalizeAddress(input) === Arc.normalizeAddress(hit.label)
      }))
    };
  }));
  const candidates = results.flatMap(result => result.status === 'fulfilled' ? result.value.candidates : []);
  const exact = candidates.filter(hit => hit.exact);
  const incomplete = results.some(result => result.status === 'rejected' || result.value.truncated);
  let selected = !incomplete && exact.length === 1 ? exact[0] : null;
  if (selected && !selected.parcel) {
    try {
      const { pack } = await loadCounty(selected.county);
      const parcel = await pack.parcelById(selected.parcel_number);
      selected = parcel ? { ...selected, parcel } : null;
    } catch {
      return { candidates: [], incomplete: true };
    }
  }
  return { selected, candidates: (exact.length ? exact : candidates).slice(0, 8), incomplete };
}

function scopeInput(project) {
  return { type: PROJECT_TYPES[project.type], ...Object.fromEntries(SCOPE_FIELDS
    .filter(key => project[key] != null && project[key] !== 'unknown').map(key => [key, project[key]])) };
}

function reference(data, screenedAt = null) {
  const asOf = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Los_Angeles', dateStyle: 'short' }).format(new Date());
  return {
    revision: data.meta.reference_revision || data.meta.shared_revision,
    research_date: data.region?.checked || data.meta.research_date,
    municipal_fees_checked_on: data.meta.municipal_fees_checked || null,
    review_due_on: data.region?.valid_through || null,
    review_overdue: Boolean(data.region?.valid_through && asOf > data.region.valid_through),
    map_checked_at: screenedAt
  };
}

function scheduleNotice(data, city) {
  const source = city === 'Port Orchard' ? citation(data, 'po-fee-change') : null;
  return source && { source, message: 'Port Orchard announced new permit fees. Check when the city will assess the fee and which schedule applies.' };
}

function jurisdictionPreview(data, county, location, project) {
  const city = location.city?.trim();
  const assumedCounty = location.jurisdiction_type === 'unincorporated';
  const countyName = data.meta.jurisdictions.find(item => item.id === county).name.split(',')[0];
  const cityNames = Object.keys(data.region?.profiles || KITSAP_SCHEDULES).filter(name => name !== 'County');
  const cityName = cityNames.find(name => name.toLowerCase() === city?.toLowerCase());
  const profile = data.region?.profiles[assumedCounty ? 'County' : cityName];
  const citySchedule = assumedCounty ? null : KITSAP_SCHEDULES[cityName];
  const sources = (profile?.citations || [citySchedule?.citation]).map(id => citation(data, id)).filter(Boolean);
  const priceLines = [];
  const ref = reference(data);
  const notice = scheduleNotice(data, assumedCounty ? null : cityName);
  if (notice) sources.push(notice.source);
  const p = Engine.normaliseProject(scopeInput(project));
  const scopeSupported = Object.hasOwn(PROJECT_TYPES, project.type);
  if (!ref.review_overdue && scopeSupported) {
    if (assumedCounty && county === 'wa-kitsap' && project.new_sqft > 0) {
      priceLines.push(previewLine(data.fees['dcd-building-permit'], estimateBuildingPermit(data, p)));
    }
    if (citySchedule) {
      const { prefix, review } = citySchedule;
      const permit = cityBuildingPermit(data.fees, prefix, p.construction_value);
      const reviewFee = data.fees[review];
      const reviewPrice = permit * reviewFee.method.rate;
      const unpriced = !p.construction_value;
      priceLines.push(previewLine(data.fees[`${prefix}-building`], { low: permit, high: permit, unpriced }),
        previewLine(reviewFee, { low: reviewPrice, high: reviewPrice, unpriced }));
    }
    for (const line of profile?.fees || []) {
      const fee = data.fees[line.fee];
      if (fee.method?.type !== 'valuation' || !['structure', 'home'].includes(line.trigger)) continue;
      if (line.trigger === 'home' && !['new_home', 'rebuild'].includes(project.type)) continue;
      priceLines.push(previewLine(fee, regionalPrice(fee, p)));
    }
  }
  if (!sources.length && assumedCounty && data.region) {
    sources.push(citation(data, `${county}-county-source`));
  }
  const priced = priceLines.filter(line => line.range);
  const valuationMissing = priceLines.some(line => !line.range) && project.construction_value == null;
  const place = assumedCounty ? `unincorporated ${countyName}` : cityName;
  const summary = priced.length
    ? `For a project in ${place}, the published schedule gives ${priced.map(line => `${line.label.toLowerCase()} at ${amount(line.range)}`).join(' and ')}. This preview excludes parcel checks and other fees that depend on the site or scope.`
    : place ? `Here is the available permit fee reference for ${place}. A parcel and project details help determine which charges apply.`
      : `Start with the actual city limits or unincorporated area in ${countyName}. A mailing city can use a different permitting authority.`;
  return {
    status: 'jurisdiction_preview', summary: [summary, notice?.message,
      ref.review_overdue ? 'The source pack is past its review date. Verify current fees with the jurisdiction.' : null].filter(Boolean).join(' '),
    reference: ref,
    jurisdiction: { county, name: place || countyName, status: 'unverified' },
    sources: sources.filter(Boolean), items: priceLines, currency: 'USD',
    coverage: { parcel_screened: false, local_authority_mapped: false },
    next_questions: [
      ...(valuationMissing ? [VALUE_QUESTION] : []),
      ...(scopeSupported && assumedCounty && county === 'wa-kitsap' && project.new_sqft == null ? [AREA_QUESTION] : []),
      ...(location.no_parcel_yet ? [] : [LOCATION_QUESTION])
    ]
  };
}

function parcelEstimate(data, county, screening, result, project) {
  const { facts, report, gaps } = result;
  const authority = Engine.landContext(facts, report.project, data);
  const localMapped = facts.jurisdiction.status !== 'unknown' && authority.mode === 'state';
  const localName = localMapped ? (facts.jurisdiction.city || `${facts.jurisdiction.county} County`) : 'Local authority to confirm';
  const ref = reference(data, screening.screened_at);
  const assumptions = SCENARIO_FIELDS.filter(field => project[field] == null || project[field] === 'unknown')
    .map(field => ({ field: `project.${field}`, value: report.project[field], basis: 'engine_scenario' }));
  const findings = report.findings.map(f => ({
    id: f.id, title: f.title, why: f.why, level: f.level, basis: f.basis,
    jurisdiction: f.jurisdiction, agency: f.agency, confirm: f.confirm || null,
    work_stage: f.work_stage, approved_revision: f.approved_revision, research_date: f.research_date, citations: f.citations
  }));
  const citations = [...new Set(findings.flatMap(f => f.citations))].map(id => citation(data, id)).filter(Boolean);
  const notice = scheduleNotice(data, facts.jurisdiction.city);
  if (notice && !citations.some(c => c.id === notice.source.id)) citations.push(notice.source);
  const localFindings = new Set(findings.filter(f => data.agencies[f.agency]?.tier === 'local').map(f => f.id));
  const pricingItems = report.costs.items.map(item => {
    const authorityOpen = !localMapped && item.findings.some(id => localFindings.has(id));
    return authorityOpen ? { ...item, unpriced: true, authorityOpen } : item;
  });
  const items = pricingItems.map(item => ({
    id: item.fee, label: item.label, kind: item.kind, payee: item.payee, price_basis: item.basis,
    applicability_level: item.level, bucket: item.bucket, finding_ids: item.findings,
    note: item.authorityOpen ? 'Confirm the local permitting authority before applying this fee schedule.' : item.note,
    range: item.unpriced ? null : { low: Engine.roundMoney(item.low), high: Engine.roundMoney(item.high) },
    pricing_status: item.authorityOpen ? 'authority_to_confirm' : item.unpriced ? 'quote_or_input_needed'
      : ref.review_overdue ? 'historical_allowance' : 'priced',
    sources: feeSources(data.fees[item.fee])
  }));
  const valuationMissing = project.construction_value == null && items.some(item =>
    item.pricing_status === 'quote_or_input_needed' && data.fees[item.id].method &&
    (data.fees[item.id].method.type === 'valuation' || /valuation/i.test(item.note || '')));
  const wastewaterOpen = project.type === 'detached_adu' && project.wastewater == null &&
    findings.some(item => /septic|on-site sewage/i.test(item.title)) &&
    !['sewer', 'septic_existing', 'septic_new'].includes(report.project.wastewater);
  const subtotal = Engine.totals(pricingItems);
  const pricedBase = items.some(item => item.range && item.bucket === 'base');
  const pricedContingent = items.some(item => item.range && item.bucket === 'contingent');
  const rounded = r => ({ low: Engine.roundMoney(r.low), high: Engine.roundMoney(r.high) });
  const totals = {
    base: pricedBase ? rounded(subtotal.base) : null, contingent: pricedContingent ? rounded(subtotal.contingent) : null,
    by_kind: Object.fromEntries(Object.entries(subtotal.by_kind).map(([kind, r]) =>
      [kind, { base: rounded(r.base), contingent: rounded(r.contingent) }])),
    basis: ref.review_overdue ? 'historical_allowance' : 'planning_allowance'
  };
  const incomplete = assumptions.length > 0 || items.some(item => !item.range) || !localMapped ||
    gaps.maps.length > 0 || gaps.records.length > 0 || ref.review_overdue || notice ||
    findings.some(item => item.level === 'unknown');
  const summary = [
    project.new_sqft === 'unknown' ? `This is an example scenario using ${report.project.new_sqft.toLocaleString('en-US')} square feet.` : '',
    pricedBase ? `The ${ref.review_overdue ? 'historical' : 'priced planning'} subtotal is ${amount(totals.base)} for ${report.project.label.toLowerCase()}.`
      : 'There is no priced base subtotal yet.',
    pricedContingent ? `Separately, potential extras with prices total ${amount(totals.contingent)} if all apply.` : '',
    incomplete ? 'Review the open fee lines, site assumptions and coverage before budgeting.' : '',
    notice?.message
  ].filter(Boolean).join(' ');
  return {
    status: incomplete ? 'partial_estimate' : 'estimate', summary, currency: 'USD',
    property: { parcel_number: screening.parcel.parcel_key, address: facts.parcel.situs, county },
    jurisdiction: { county, name: localName, status: localMapped ? 'mapped' : 'unresolved' },
    reference: ref, totals, items, findings, sources: citations, assumptions, reported_scope: project,
    coverage: { parcel_screened: true, local_authority_mapped: localMapped, ...gaps },
    next_questions: [
      ...(valuationMissing ? [VALUE_QUESTION] : []),
      ...(wastewaterOpen ? [question('project.wastewater', 'Does the property use public sewer or a septic system?',
        'An additional home can require a septic capacity check or utility fees.', 'Pass "unknown" and keep utility costs open.')] : [])
    ].slice(0, 1)
  };
}

async function estimate({ location = {}, project = {} }, { loadCounty, fetchScreening, evaluate }) {
  const label = location.county?.toLowerCase().replace(/^wa-/, '').replace(/ county$/, '');
  const county = COUNTIES.find(id => id === `wa-${label}`);
  if ((location.state && !['wa', 'washington'].includes(location.state.toLowerCase())) || (label && !county)) {
    return { status: 'outside_coverage', summary: 'Davapprove currently screens supported jurisdictions in Washington’s Kitsap, King and Skagit counties.', next_questions: [] };
  }
  if (!location.address && !location.parcel_number && !location.county && !location.city) {
    return { status: 'needs_input', summary: 'Where are you thinking of building?', next_questions: [LOCATION_QUESTION] };
  }
  if (!project.type || ['adu', 'remodel'].includes(project.type)) {
    const prompt = project.type === 'adu' ? 'Will the small dwelling be a separate backyard building, attached to the house, or a conversion of existing space?'
      : project.type === 'remodel' ? 'Are you changing the interior, adding new space, or creating a separate dwelling?'
        : 'What are you planning to build or change? For example, a backyard cottage, an addition, a remodel, or a new home.';
    return { status: 'needs_input', summary: prompt, next_questions: [question('project.type', prompt,
      'The project type determines which permit and fee schedules apply.', 'Describe the options you are comparing and run each supported scenario separately.')] };
  }
  const hasParcelInput = Boolean(location.parcel_number || location.address);
  const supportedScope = Object.hasOwn(PROJECT_TYPES, project.type);
  if (hasParcelInput && supportedScope && project.new_sqft == null) {
    return { status: 'needs_input', summary: AREA_QUESTION.prompt, next_questions: [AREA_QUESTION] };
  }
  if (!hasParcelInput || !supportedScope) {
    const counties = await Promise.all((county ? [county] : COUNTIES).map(loadCounty));
    const matching = counties.filter(({ data }) => county || Object.keys(data.region?.profiles || KITSAP_SCHEDULES)
      .some(name => name !== 'County' && name.toLowerCase() === location.city?.toLowerCase()));
    if (matching.length !== 1) {
      const summary = 'Which Washington county is the property in?';
      return { status: 'needs_input', summary, next_questions: [question('location.county', summary,
        'The place name does not identify a supported fee schedule by itself.', 'Share a street address if you have one.')] };
    }
    const { data, pack } = matching[0];
    const preview = jurisdictionPreview(data, pack.id, location, project);
    if (supportedScope) return preview;
    return { ...preview, status: 'scope_not_priced',
      summary: 'This project type needs a scope-specific permit review. Davapprove can share available jurisdiction references for your planning.',
      next_questions: [] };
  }
  const resolved = await selectParcel(location, county ? [county] : COUNTIES, loadCounty);
  if (!resolved.selected) {
    const candidates = resolved.candidates.map(({ exact, parcel, ...candidate }) => candidate);
    const summary = candidates.length ? 'Which of these properties is the right one?'
      : resolved.incomplete ? 'Part of the parcel lookup could not be checked. Try a county and parcel number, or retry the address.'
        : 'No matching property came back from the checked sources. Check the street address or enter the county and parcel number.';
    return { status: candidates.length ? 'choose_parcel' : resolved.incomplete ? 'parcel_lookup_incomplete' : 'needs_input',
      summary, candidates, coverage: { parcel_lookup_incomplete: resolved.incomplete },
      next_questions: [question('location.parcel_number', summary,
        'The exact property determines which authority and site conditions to check.', 'Use a city or county preview until the parcel is known.')] };
  }
  const { parcel, county: parcelCounty } = resolved.selected;
  const { data, pack } = await loadCounty(parcelCounty);
  const screening = await fetchScreening(data, pack, parcel);
  return parcelEstimate(data, parcelCounty, screening, evaluate(data, pack, screening, scopeInput(project)), project);
}

module.exports = { estimate };
