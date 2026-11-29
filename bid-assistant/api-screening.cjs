const fs = require('node:fs/promises');
const path = require('node:path');
const Geo = require('./lib/geo.js');
const Screen = require('./lib/screen.js');
const Engine = require('./lib/engine.js');
const Report = require('./lib/report.js');
const base = require('./data/data.js');
const regions = require('./lib/regions.js').create(base, require('./data/regions.js'), async url => {
  const json = await fs.readFile(path.join(__dirname, url), 'utf8');
  return { ok: true, json: () => JSON.parse(json) };
});
const kitsap = require('./packs/wa-kitsap.js');
const regional = require('./packs/wa-regional.js');
const rulesets = {
  federal: require('./rules/federal.js'),
  'wa-state': require('./rules/wa-state.js'),
  'wa-kitsap': require('./rules/wa-kitsap.js'),
  'wa-regional': require('./rules/wa-regional.js')
};

async function loadCounty(county) {
  const data = await regions.load(county);
  return { data, pack: data.region ? regional.create(data.region) : kitsap };
}

async function fetchScreening(data, pack, parcel) {
  const signal = AbortSignal.timeout(70_000);
  const screening = await Screen.screenParcel(pack, parcel, { signal });
  screening.reference_revision = data.meta.reference_revision || data.meta.shared_revision;
  return screening;
}

function evaluate(data, pack, screening, inputProject) {
  const parcel = screening.parcel;
  const facts = pack.deriveFacts(screening);
  const project = { ...inputProject };
  if (!Object.hasOwn(Engine.PROJECT_TYPES, project.type)) delete project.type;
  const constraints = rulesets[pack.constraint_ruleset || pack.id].constraints(screening, facts, data, Engine.normaliseProject(project));
  const grid = Geo.gridAnalyze(parcel.shape, constraints, { targetSamples: 3000 });
  const rules = pack.rule_sets.flatMap(id => rulesets[id].rules);
  const report = Engine.evaluate({ facts, project, grid, rules, data });
  return { facts, report, gaps: Report.sourceGaps(screening) };
}

async function screen(input, full) {
  const { data, pack } = await loadCounty(input.county);
  const parcel = input.parcel
    ? await pack.parcelById(input.parcel)
    : await pack.parcelAtPoint(input.point.longitude, input.point.latitude);
  if (!parcel) return null;

  const screening = await fetchScreening(data, pack, parcel);
  if (full) return { screening };

  const { facts, report, gaps } = evaluate(data, pack, screening, input.project);
  const totals = report.costs.totals;
  const sources = new Map();
  for (const item of report.costs.items) {
    if (item.source && !item.unpriced) sources.set(item.source.url, item.source.title || item.source.url);
  }
  return {
    parcel: { parcel_key: parcel.parcel_key, situs: facts.parcel.situs, geometry: parcel.geometry },
    base: totals.base,
    contingent: totals.contingent,
    quoteNeeded: totals.unpriced.length,
    incomplete: facts.jurisdiction.status === 'unknown' || gaps.maps.length > 0 || gaps.records.length > 0,
    coverage: { maps: gaps.maps.map(gap => gap.label), records: gaps.records.map(gap => gap.label),
      jurisdictionUnresolved: facts.jurisdiction.status === 'unknown' },
    sources: Array.from(sources, ([url, title]) => ({ url, title }))
  };
}

async function main() {
  let input = '';
  for await (const chunk of process.stdin.setEncoding('utf8')) input += chunk;
  const body = JSON.parse(input);
  const result = process.argv[2] === 'mcp'
    ? await require('./lib/mcp-estimate.cjs').estimate(body, { loadCounty, fetchScreening, evaluate })
    : await screen(body, process.argv[2] === 'report');
  if (result) process.stdout.write(JSON.stringify(result));
  else process.exitCode = 2;
}

if (require.main === module) main().catch(() => { process.exitCode = 1; });
module.exports = { screen };
