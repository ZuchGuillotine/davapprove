const assert=require('node:assert/strict');
const build=require('../bid-assistant/build.js');
const Factory=require('../bid-assistant/packs/wa-regional.js');
const Engine=require('../bid-assistant/lib/engine.js');
const Screen=require('../bid-assistant/lib/screen.js');
const Regional=require('../bid-assistant/rules/wa-regional.js');
const State=require('../bid-assistant/rules/wa-state.js');
const Federal=require('../bid-assistant/rules/federal.js');
const Quick=require('../bid-assistant/lib/quick.js');
const base=build.load(),supp=Object.values(build.regionOutputs()).filter(s=>s.startsWith('{')).map(JSON.parse).find(p=>p.region.id==='wa-snohomish');
const data={...base,region:supp.region,routing:supp.routing,citations:{...base.citations,...supp.citations},fees:{...base.fees,...supp.fees},agencies:{...base.agencies,...supp.agencies}};
const pack=Factory.create(data.region);
function sample(city,mutate=()=>{}){
 const parcel=Screen.buildParcel([{geometry:{rings:[[[-122.2,48],[-122.199,48],[-122.199,48.001],[-122.2,48.001],[-122.2,48]]]}}],{parcel_key:'SYNTHETIC',situs:'Synthetic site'});
 const layers=Object.fromEntries(pack.layers.map(layer=>[layer.id,{id:layer.id,layer,status:'none',features:[],classes:{},near_classes:[]}]));
 if(city)Object.assign(layers.city,{status:'on_parcel',features:[{attrs:{name:city}}]});
 mutate(layers);
 const screening={pack_id:pack.id,parcel,layers,tables:{},screened_at:'2026-11-28T20:00:00Z'};
 return {screening,facts:pack.deriveFacts(screening)};
}
function report(city,p={},mutate){const s=sample(city,mutate);return Engine.evaluate({facts:s.facts,project:{type:'new_sfr',construction_value:550000,...p},rules:[...Federal.rules,...State.rules,...Regional.rules],data});}
function priced(city,p={},mutate){return report(city,p,mutate).costs.items.filter(c=>!c.unpriced);}
assert(!base.fees['wa-snohomish-county-building'],'county records remain lazy supplements');
assert.equal(Object.keys(data.region.profiles).length,21);
for(const city of [null,...Object.keys(data.region.profiles).filter(n=>n!=='County'),'Sultan','Darrington','Gold Bar','Index','Woodway']){
 for(const type of Object.keys(Engine.PROJECT_TYPES)){
  const r=report(city,{type});
  assert(!JSON.stringify(r).includes('Rule could not be evaluated'),city+' '+type);
  for(const f of r.findings){assert(data.agencies[f.agency],f.agency);for(const c of f.citations)assert(data.citations[c],c);}
 }
}
for(const city of ['EVERETT','MARYSVILLE','LYNNWOOD','MOUNTLAKE TERRACE','BOTHELL'])assert.equal(sample(city).facts.jurisdiction.city,city.toLowerCase().replace(/\b\w/g,c=>c.toUpperCase()));
const z=l=>{l.zoning.features=[{attrs:{zone_cd:'R-5',label:'Rural'}}];};
assert.equal(sample(null,z).facts.parcel.zone_code,'R-5');
assert.equal(sample('Everett',z).facts.parcel.zone_code,null,'county zoning must not leak into a city');
for(const mutate of [l=>{l.city.status='unknown';},l=>{l.city.truncated=true;},l=>{l.city.features=[{attrs:{name:'Everett'}},{attrs:{name:'Marysville'}}];},l=>{l.reservation.status='unknown';},l=>{l.reservation.features=[{attrs:{name:'Tulalip Reservation'},on_parcel:true}];},l=>{l.tribal_lands.status='unknown';}]){
 assert(!priced(null,{wastewater:'septic_new'},mutate).some(c=>['wa-snohomish-county-building','wa-snohomish-septic','lni-electrical'].includes(c.fee)),'uncertain/tribal boundary withholds ordinary fees');
}
assert(report('Sultan').findings.some(f=>f.agency==='wa-snohomish-sultan'));
assert(!priced('Sultan').some(c=>c.fee==='wa-snohomish-county-building'));
const uga=sample(null,l=>{l.uga.features=[{attrs:{uga_name:'Everett UGA'}}];});
assert.equal(uga.facts.jurisdiction.city,null);assert.equal(uga.facts.jurisdiction.uga,'Everett UGA');
const notice=sample(null,l=>{l.agriculture_notice.features=[{attrs:{label:'Agriculture notification'},on_parcel:true,shape:{rings:[]}}];});
assert(notice.facts.regional.agriculture_notice);assert(!Regional.constraints(notice.screening).some(c=>c.id==='agriculture_notice'));
assert(report(null,{},l=>{l.dike.status='unknown';}).findings.some(f=>f.title==='Dike / drainage district coordination'&&f.level==='unknown'));
assert(report(null,{},l=>{l.dike.features=[{attrs:{name:'Test district'},on_parcel:true}];}).costs.items.some(c=>c.fee==='wa-snohomish-district'&&c.unpriced));
for(const city of ['Everett','Lynnwood','Marysville','Mountlake Terrace']){
 const r=report(city);assert(r.findings.some(f=>f.title===city+' electrical permit and inspection'));assert(!r.costs.items.some(c=>c.fee==='lni-electrical'&&!c.unpriced));
}
assert(!report('Mountlake Terrace').costs.items.some(c=>c.fee==='wa-snohomish-electrical'));
for(const city of ['Edmonds','Bothell','Mukilteo'])assert(report(city).findings.some(f=>f.agency==='lni'&&f.title==='Electrical permit and inspection'));
const price=(key,v=550000)=>Regional.price(data.fees['wa-snohomish-'+key],Engine.normaliseProject({type:'new_sfr',construction_value:v}));
// Independent hand calculations at representative valuations and exact bands.
assert.equal(price('county-building',391155).low,5983.3); // bulletin example $5976.80 plus state $6.50
assert.equal(price('county-building',0).unpriced,true);
assert.equal(price('everett-building').low,11009.63);
assert.equal(price('everett-planning').low,628.75);
assert.equal(price('mill-creek-building',550001).low,8866.57); // continuous 0.7% excess, not per-thousand ceiling
assert.equal(price('mountlake-terrace-building').low,11069.81);
assert.equal(price('marysville-building').low,5727.56);
assert.equal(price('bothell-building').low,9225.13);
assert.equal(price('arlington-building').low,8621.55);
assert.equal(price('monroe-building').low,8104.36);
assert.equal(price('stanwood-building').low,6658.06);
assert.equal(price('ecologist').low,2520);
assert.equal(price('ecologist').high,6300);
assert.equal(price('edmonds-building').unpriced,true);
assert.equal(price('lake-stevens-building').unpriced,true);
assert.equal(report('Bothell').costs.items.find(c=>c.fee==='wa-snohomish-bothell-planning-home').low,242.55);
assert(report('Snohomish').findings.some(f=>/Historic District/.test(f.title)));
assert(report('Arlington').costs.items.some(c=>c.fee==='wa-snohomish-arlington-sprinkler'&&c.unpriced));
assert(report('Marysville').findings.some(f=>/emergency access/.test(f.title)));
assert(!report('Snohomish',{type:'rebuild'}).costs.items.some(c=>c.kind==='impact_fee'&&!c.unpriced));
const dock=report(null,{type:'shoreline_structure',waterbody:'marine',in_water:true});
for(const agency of ['usace','wdfw','tulalip','stillaguamish','sauk-suiattle'])assert(dock.findings.some(f=>f.agency===agency),agency);
assert(report(null,{water:'well_new'}).findings.some(f=>/watershed-specific/.test(f.title)));
assert(!report(null,{water:'public'}).findings.some(f=>/watershed-specific/.test(f.title)));
assert(Quick.incomplete(sample(null).facts,sample(null).screening,{type:'new_sfr'}));
assert.equal(pack.tables.length,0,'lightweight bid does not fetch permit records');
for(const layer of pack.layers)assert(!(layer.fields||[]).some(f=>/owner|applicant|\*/i.test(f)));
for(const f of Object.values(supp.fees))assert(f.source?.url&&f.source.checked==='2026-11-28',f.id);
console.log('PASS: Snohomish municipality/tribal routing, fee calculations, local ordinances, independent agencies, failure handling and provisional map.');
