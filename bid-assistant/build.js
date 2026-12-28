#!/usr/bin/env node
/*
 * Bundles the research data (JSON, the reviewable source of truth) into data/data.js so the
 * page works from a plain file or any static host, and validates it on the way.
 *
 *   node bid-assistant/build.js           write data/data.js
 *   node bid-assistant/build.js --check   fail if data/data.js is out of date
 */
const fs = require('node:fs');
const path = require('node:path');
const D = path.join(__dirname, 'data');
const read = (f) => JSON.parse(fs.readFileSync(path.join(D, f), 'utf8'));

function validateMethod(f) {
  const m = f.method;
  if (!m) return;
  const number = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  const requireNumbers = (obj, keys) => { for (const key of keys) if (!number(obj[key])) throw new Error('Invalid fee method '+f.id+': '+key); };
  if (m.type === 'valuation') {
    requireNumbers(m, ['plan_ratio','technology_ratio','flat']);
    if (!Array.isArray(m.brackets) || !m.brackets.length) throw new Error('Missing valuation brackets '+f.id);
    let previous = 0;
    m.brackets.forEach((b,i) => {
      requireNumbers(b, ['over','base','step','rate']);
      // Some published whole-dollar tables charge excess above the first dollar
      // of the new band. Preserve that threshold instead of rewriting the source.
      if (!b.step || b.over > previous + (i ? 1 : 0) || (b.up_to === null ? i !== m.brackets.length-1 : !number(b.up_to) || b.up_to <= previous)) throw new Error('Invalid valuation bands '+f.id);
      previous = b.up_to;
    });
    for(const a of m.plan_adjustments||[]){requireNumbers(a,['max_sqft','ratio']);if(!Array.isArray(a.project_types)||!a.project_types.length||a.project_types.some(t=>!['new_sfr','rebuild','adu'].includes(t)))throw new Error('Invalid plan adjustment '+f.id);}
    for(const area of (m.unpriced_areas||[]).concat(m.unpriced_values||[]))if(!number(area))throw new Error('Invalid unpriced area '+f.id);
    for (const k of ['permit_factor','new_dwelling_factor','automation_min','automation_ratio','plan_min','plan_over','technology_min']) if (m[k] != null) requireNumbers(m,[k]);
  } else if(m.type==='valuation_ratio') {
    requireNumbers(m,['ratio','minimum','technology_ratio','flat']);
    if(m.maximum!=null){requireNumbers(m,['maximum']);if(m.maximum<m.minimum)throw new Error('Invalid valuation ratio cap '+f.id);}
  } else if(m.type==='valuation_lookup') {
    requireNumbers(m,['technology_ratio','flat','permit_ratio','review_ratio']);
    if(!Array.isArray(m.rows)||!m.rows.length)throw new Error('Missing valuation rows '+f.id);
    let last=0;for(const row of m.rows){requireNumbers(row,['up_to','permit','review']);if(row.up_to<=last)throw new Error('Invalid valuation rows '+f.id);last=row.up_to;}
  } else if (m.type === 'area') { requireNumbers(m,['base','per_sqft']); if(m.cap!=null) requireNumbers(m,['cap']); if(m.minimum!=null) requireNumbers(m,['minimum']); }
  else if(m.type === 'area_tiers') {
    if(!Array.isArray(m.rows)||!m.rows.length)throw new Error('Missing area tiers '+f.id);
    let previous=0;
    m.rows.forEach((row,i)=>{
      requireNumbers(row,['fee']);
      if(i===m.rows.length-1 ? row.up_to!==null : !number(row.up_to)||row.up_to<=previous)
        throw new Error('Invalid area tiers '+f.id);
      previous=row.up_to;
    });
  }
  else if(m.type === 'area_table') {
    requireNumbers(m,['technology_ratio']);
    if(!Array.isArray(m.rows)||m.rows.length<2)throw new Error('Missing area examples '+f.id);
    let last=0;
    for(const row of m.rows){requireNumbers(row,['sqft','fee']);if(row.sqft<=last)throw new Error('Invalid area examples '+f.id);last=row.sqft;}
  }
  else if (m.type === 'hourly_allowance') {
    requireNumbers(m,['rate','hours_low','hours_high']);
    if (m.hours_high < m.hours_low) throw new Error('Invalid hourly range '+f.id);
  } else if (m.type === 'skagit_disturbance') {
    requireNumbers(m,['technology_ratio']);
    if (!m.levels.length) throw new Error('Missing disturbance levels '+f.id);
    for (const b of m.levels) requireNumbers(b,b.fee == null ? ['surface','volume','drainage','grading','both'] : ['surface','volume','fee']);
  } else throw new Error('Unknown fee method '+f.id);
}

function load(region) {
  const inRegion = record => !record.region || (Array.isArray(record.region) ? record.region.includes(region) : record.region === region);
  const meta = read('meta.json');
  const citations = {}, fees = {}, agencies = {};
  const seen = {citations:new Set(),fees:new Set(),agencies:new Set()};
  for (const c of read('citations.json')) {
    if (seen.citations.has(c.id)) throw new Error('Duplicate citation id ' + c.id);
    seen.citations.add(c.id);
    for (const k of ['id', 'jurisdiction', 'citation', 'url', 'fetched']) if (!c[k]) throw new Error('Citation ' + c.id + ' is missing ' + k);
    if (!/^https:\/\//.test(c.url)) throw new Error('Citation ' + c.id + ' needs an https URL');
    if (c.verified && !c.excerpt) throw new Error('Citation ' + c.id + ' is marked verified but has no excerpt');
    if (inRegion(c)) citations[c.id] = c;
  }
  for (const f of read('fees.json')) {
    if (seen.fees.has(f.id)) throw new Error('Duplicate fee id ' + f.id);
    seen.fees.add(f.id);
    for (const k of ['id', 'label', 'kind', 'basis', 'payee']) if (!f[k]) throw new Error('Fee ' + f.id + ' is missing ' + k);
    if (!(typeof f.low === 'number' && typeof f.high === 'number' && f.low >= 0 && f.high >= f.low)) throw new Error('Fee ' + f.id + ' has a bad range');
    if (!['agency_fee', 'professional', 'impact_fee', 'utility'].includes(f.kind)) throw new Error('Fee ' + f.id + ' has unknown kind ' + f.kind);
    if (!['published', 'market'].includes(f.basis)) throw new Error('Fee ' + f.id + ' has unknown basis ' + f.basis);
    if (f.basis === 'published' && !(f.source && /^https:\/\//.test(f.source.url || ''))) throw new Error('Published fee ' + f.id + ' needs a source URL');
    if (f.region) validateMethod(f);
    if (inRegion(f)) fees[f.id] = f;
  }
  for (const a of read('agencies.json')) {
    if (seen.agencies.has(a.id)) throw new Error('Duplicate agency id ' + a.id);
    seen.agencies.add(a.id);
    if (!['local', 'tribal', 'state', 'federal', 'utility', 'professional'].includes(a.tier)) throw new Error('Agency ' + a.id + ' has unknown tier');
    if (inRegion(a)) agencies[a.id] = a;
  }
  const routing = read('agency-routing.json');
  for (const contact of routing.tribal_contacts) {
    if (!agencies[contact.agency] || !citations[contact.citation]) throw new Error('Unresolved tribal contact source: ' + contact.agency);
  }
  const result = { meta, citations, fees, agencies, routing };
  meta.shared_revision = require('node:crypto').createHash('sha256').update(JSON.stringify(result)).digest('hex').slice(0,16);
  return result;
}

function render(data) {
  return '/* Generated by build.js from data/*.json. Do not edit by hand. */\n' +
    '(function (root, factory) {\n  if (typeof module === \'object\' && module.exports) module.exports = factory();\n  else root.BID_DATA = factory();\n})(typeof self !== \'undefined\' ? self : this, function () {\n  return ' +
    JSON.stringify(data, null, 1) + ';\n});\n';
}

function regionOutputs() {
  const crypto = require('node:crypto');
  const outputs = {}, manifest = { schema_version: 1, regions: {} };
  for (const file of fs.readdirSync(path.join(D, 'regions')).filter(x => x.endsWith('.json')).sort()) {
    const region = read('regions/' + file), full = load(region.id), base = load();
    if (region.schema_version !== 1 || !region.id || !region.checked || !region.valid_through) throw new Error('Invalid county profile');
    const pack = { schema_version: 1, shared_revision: base.meta.shared_revision, region };
    for (const key of ['citations','fees','agencies']) pack[key] = Object.fromEntries(Object.entries(full[key]).filter(([id]) => !base[key][id]));
    for(const check of region.checks||[]){
      if(!check.id||!check.title||!check.why||!['structure','home','development','critical','flood','shoreline'].includes(check.trigger)||!['required','likely','possible','unknown'].includes(check.level)||!['documented','workflow','confirm'].includes(check.basis))throw new Error('Invalid regional check '+region.id);
      if(check.agency&&!full.agencies[check.agency])throw new Error('Missing regional check agency '+check.agency);
      if(!check.citations?.length||check.citations.some(id=>!full.citations[id]))throw new Error('Missing regional check citation '+check.id);
      for(const cost of check.costs||[])if(!full.fees[cost.fee])throw new Error('Missing regional check fee '+check.id);
    }
    if (region.parcel?.fips && !/^\d{3}$/.test(region.parcel.fips)) throw new Error('Invalid parcel FIPS '+region.id);
    if (region.zoning?.authority_field && (!full.citations[region.zoning_citation] || !region.layers.some(l=>l.id==='zoning' && l.fields.includes(region.zoning.authority_field)))) throw new Error('Missing zoning authority or source '+region.id);
    if(region.air_agency&&(!full.agencies[region.air_agency]||!full.citations[region.air_citation]||!full.fees[region.air_fee]))throw new Error('Missing regional air authority references '+region.id);
    if(region.septic_professional_fee&&(!full.fees[region.septic_professional_fee]||!full.citations[region.septic_professional_citation]))throw new Error('Missing regional septic professional references '+region.id);
    for (const p of Object.values(region.profiles)) {
      if (region.zoning_citation && !p.siting) throw new Error('Missing local zoning check '+p.id);
      if (!full.agencies[p.agency]) throw new Error('Missing profile agency '+p.id);
      for (const id of p.citations) if (!full.citations[id]) throw new Error('Missing citation '+id);
      for (const example of p.comparison_fees || []) {
        const fee = pack.fees[example.fee], source = pack.citations[example.citation];
        const other = Object.values(region.profiles).some(q => q !== p &&
          q.fees.some(row => row.fee === example.fee && ['structure','home','new_home'].includes(row.trigger)));
        if (!other || !example.fee.endsWith('-building') || !source?.url || source.url !== fee?.source?.url ||
            !['valuation','valuation_ratio'].includes(fee.method?.type) || p.fees.some(row => row.fee.endsWith('-building'))) {
          throw new Error('Invalid local building comparison '+p.id+' '+example.fee);
        }
      }
      for (const check of p.checks || []) {
        if(check.agency&&!full.agencies[check.agency])throw new Error("Missing local check agency "+check.agency);
        if (!check.id || !check.title || !check.why || !['required','likely','possible','unknown'].includes(check.level) || !['documented','workflow','confirm'].includes(check.basis)) throw new Error('Invalid local check '+p.id);
        if (!['structure','home','new_home','adu','addition','development','critical','flood','shoreline'].includes(check.trigger)) throw new Error('Invalid local check trigger '+check.id);
        if (!check.citations?.length || check.citations.some(id=>!full.citations[id])) throw new Error('Missing local check citation '+check.id);
        for (const cost of check.costs || []) if (!full.fees[cost.fee]) throw new Error('Missing local check fee '+check.id);
      }
      for (const row of p.fees) {
        if (!full.fees[row.fee]) throw new Error('Missing fee '+row.fee);
        if (!['structure','home','new_home','sewer_home','public_water_home','adu','addition','other_structure','new_structure','development','critical','wetland','geohazard','flood','shoreline'].includes(row.trigger.replace(/^conditional_/,''))) throw new Error('Unknown fee trigger '+row.trigger);
      }
    }
    if (!full.fees[region.fallback_fee] || !full.agencies[region.health_agency]) throw new Error('Missing county fallback or health agency '+region.id);
    if (region.routing) {
      for (const contact of region.routing.tribal_contacts) if (!full.agencies[contact.agency] || !full.citations[contact.citation]) throw new Error('Unresolved regional tribal contact '+contact.agency);
      for (const match of region.routing.tribal_name_matches) { if (!full.agencies[match.agency]) throw new Error('Unresolved tribal match '+match.agency); new RegExp(match.pattern,'i'); }
      pack.routing = region.routing;
    }
    const revision = crypto.createHash('sha256').update(JSON.stringify(pack)).digest('hex').slice(0,16);
    pack.revision = revision;
    const name = region.id + '.' + revision + '.json';
    outputs['bundles/' + name] = JSON.stringify(pack);
    manifest.regions[region.id] = { revision, url: 'data/bundles/' + name, checked: region.checked };
  }
  outputs['regions.js'] = '/* Generated county manifest. */\n(function(root){if(typeof module==="object"&&module.exports)module.exports='+JSON.stringify(manifest)+';else root.BID_REGIONS='+JSON.stringify(manifest)+';})(typeof self!=="undefined"?self:this);\n';
  return outputs;
}

if (require.main === module) {
  for (const [name, text] of Object.entries(regionOutputs())) {
    const file = path.join(D,name);
    if (process.argv.includes('--check')) { if (!fs.existsSync(file) || fs.readFileSync(file,'utf8') !== text) throw new Error('Stale county bundle: '+name); }
    else { fs.mkdirSync(path.dirname(file), { recursive:true }); fs.writeFileSync(file,text); }
  }
  const out = path.join(D, 'data.js');
  const text = render(load());
  if (process.argv.includes('--check')) {
    const cur = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
    if (cur !== text) { console.error('data/data.js is out of date. Run: node bid-assistant/build.js'); process.exit(1); }
    console.log('data/data.js is up to date.');
  } else {
    fs.writeFileSync(out, text);
    const d = load();
    console.log('Wrote data/data.js: ' + Object.keys(d.citations).length + ' citations, ' + Object.keys(d.fees).length + ' fee lines, ' + Object.keys(d.agencies).length + ' agencies.');
  }
}
module.exports = { load, render, regionOutputs, validateMethod };
