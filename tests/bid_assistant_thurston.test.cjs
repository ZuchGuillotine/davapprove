const assert=require('node:assert/strict');
const build=require('../bid-assistant/build.js');
const Factory=require('../bid-assistant/packs/wa-regional.js');
const Engine=require('../bid-assistant/lib/engine.js');
const Screen=require('../bid-assistant/lib/screen.js');
const Regional=require('../bid-assistant/rules/wa-regional.js');
const State=require('../bid-assistant/rules/wa-state.js');
const Federal=require('../bid-assistant/rules/federal.js');
const Quick=require('../bid-assistant/lib/quick.js');
const base=build.load(),supp=Object.values(build.regionOutputs()).filter(s=>s.startsWith('{')).map(JSON.parse).find(p=>p.region.id==='wa-thurston');
const data={...base,region:supp.region,routing:supp.routing,citations:{...base.citations,...supp.citations},fees:{...base.fees,...supp.fees},agencies:{...base.agencies,...supp.agencies}};
const pack=Factory.create(data.region);
function sample(city='COUNTY',mutate=()=>{}){
 const parcel=Screen.buildParcel([{geometry:{rings:[[[-122.8,46.9],[-122.799,46.9],[-122.799,46.901],[-122.8,46.901],[-122.8,46.9]]]}}],{parcel_key:'SYNTHETIC',situs:'Synthetic site'});
 const layers=Object.fromEntries(pack.layers.map(layer=>[layer.id,{id:layer.id,layer,status:'none',features:[],classes:{},near_classes:[]}]));
 if(city)Object.assign(layers.city,{status:'on_parcel',features:[{attrs:{JurisdictionName:city},on_parcel:true}]});
 mutate(layers);
 const screening={pack_id:pack.id,parcel,layers,tables:{},screened_at:'2026-12-01T20:00:00Z'};
 return {screening,facts:pack.deriveFacts(screening)};
}
function report(city='COUNTY',p={},mutate){const s=sample(city,mutate);return Engine.evaluate({facts:s.facts,project:{type:'new_sfr',construction_value:550000,...p},rules:[...Federal.rules,...State.rules,...Regional.rules],data});}
const price=(key,v=550000,extra={})=>Regional.price(data.fees['wa-thurston-'+key],Engine.normaliseProject({type:'new_sfr',construction_value:v,...extra}));
assert(!base.fees['wa-thurston-county-building']);assert.equal(Object.keys(data.region.profiles).length,8);
for(const city of ['COUNTY',...Object.keys(data.region.profiles).filter(n=>n!=='County')])for(const type of Object.keys(Engine.PROJECT_TYPES)){
 const r=report(city,{type});assert(!JSON.stringify(r).includes('Rule could not be evaluated'),city+' '+type);
 for(const f of r.findings){assert(data.agencies[f.agency],f.agency);for(const c of f.citations)assert(data.citations[c],c);}
}
for(const city of ['OLYMPIA','LACEY','TUMWATER','YELM','TENINO','RAINIER','BUCODA'])assert.equal(sample(city).facts.jurisdiction.city,city.charAt(0)+city.slice(1).toLowerCase());
assert.equal(sample().facts.jurisdiction.city,null);
const bad=[l=>{l.city.status='unknown';},l=>{l.city.truncated=true;},l=>{l.city.features=[];},l=>{l.city.features.push({attrs:{JurisdictionName:'OLYMPIA'}});},l=>{l.city.features=[{attrs:{JurisdictionName:'STATE'}}];},l=>{l.government_land.status='unknown';},l=>{l.government_land.features=[{attrs:{Name:'Nisqually Reservation',SUBTYPE:3},on_parcel:true}];},l=>{l.government_land.features=[{attrs:{Name:'Military',SUBTYPE:2},on_parcel:true}];},l=>{l.census_trust.status='unknown';},l=>{l.census_reservation.truncated=true;},l=>{l.census_trust.features=[{attrs:{NAME:'Chehalis Trust Land'},on_parcel:true}];}];
for(const mutate of bad)assert(!report('COUNTY',{wastewater:'septic_new'},mutate).costs.items.some(c=>['wa-thurston-county-building','wa-thurston-septic','lni-electrical'].includes(c.fee)&&!c.unpriced));
const uga=sample('COUNTY',l=>{l.uga.features=[{attrs:{Name:'Olympia UGA'}}];l.zoning.features=[{attrs:{ZoneCode:'R 1/5',Name:'Rural'}}];});
assert.equal(uga.facts.jurisdiction.city,null);assert.equal(uga.facts.jurisdiction.uga,'Olympia UGA');assert.equal(uga.facts.parcel.zone_code,'R 1/5');
assert.equal(sample('Olympia',l=>{l.zoning.features=[{attrs:{ZoneCode:'R 1/5'}}];}).facts.parcel.zone_code,null);
for(const city of ['Olympia','Lacey']){const r=report(city);assert(r.findings.some(f=>f.title===city+' electrical permit and inspection'));assert(!r.costs.items.some(c=>c.fee==='lni-electrical'&&!c.unpriced));}
for(const city of ['Tumwater','Yelm','Tenino','Rainier','Bucoda'])assert(report(city).findings.some(f=>f.agency==='lni'&&f.title==='Electrical permit and inspection'));
// Independent published rows and hand calculations; preserve literal discontinuities.
assert.equal(price('county-building',25000).low,730.25); // (417.75+271.54)*1.05 +6.50
assert.equal(price('county-building',25001).low,748.62); // (428.35+278.43)*1.05 +6.50
assert.equal(price('county-building',900000).unpriced,true);
assert.equal(price('tenino-building',25000).low,920.79);
assert.equal(price('olympia-building').low,10029.65); // (5317.68+50*8.27)*1.68*1.041 +6.5
assert.equal(price('olympia-building',550000,{new_sqft:1500}).low,7464.2);
assert.equal(price('lacey-building').low,6946.25);
assert.equal(price('lacey-building',10000).low,885.5);
for(const v of [25000,50000,500000])assert.equal(price('lacey-building',v).unpriced,true);
assert.equal(price('lacey-adu',550000,{type:'adu'}).low,4633);
assert.equal(price('tumwater-building').low,17183.15);
assert.equal(price('tumwater-building',550000,{new_sqft:1199}).low,14320.38);
assert.equal(price('tumwater-building',550000,{new_sqft:1200}).unpriced,true);
assert.equal(price('yelm-building').low,5734.06);
assert.equal(price('yelm-building',75000).unpriced,true);assert.equal(price('yelm-building',250000).unpriced,true);
assert.equal(price('bucoda-building').low,5128.38);
for(const key of ['county-building','olympia-building','lacey-building','tumwater-building','yelm-building','tenino-building','bucoda-building'])assert.equal(price(key,0).unpriced,true);
assert(report('Rainier').costs.items.some(c=>c.fee==='wa-thurston-rainier-remaining'&&c.unpriced));
assert(!report('Rainier').costs.items.some(c=>c.fee==='wa-thurston-county-building'));
assert.equal(report('Lacey',{type:'addition'}).costs.items.filter(c=>c.fee.startsWith('wa-thurston-lacey-building')).length,1);
for(const c of report('Olympia').costs.items.filter(c=>!c.unpriced&&['impact_fee','utility'].includes(c.kind)))assert.equal(c.bucket,'contingent');
assert(!report('Yelm',{water:'well_new'}).costs.items.some(c=>c.fee==='wa-thurston-yelm-water'));
assert.equal(price('olympia-parks',550000,{new_sqft:4000}).low,13720);
const habitat=l=>{l.habitat_gopher.features=[{attrs:{CommonName:'Mazama pocket gopher'},on_parcel:true,shape:{rings:[]}}];};
const h=report('COUNTY',{},habitat);assert(h.findings.some(f=>f.agency==='usfws'&&/Prairie species/.test(f.title)&&f.level==='likely'));assert(h.costs.items.some(c=>c.fee==='wa-thurston-habitat-review'&&!c.unpriced));assert(h.costs.items.some(c=>c.fee==='wa-thurston-habitat-mitigation'&&c.unpriced));
assert(!report('Yelm',{},habitat).costs.items.some(c=>c.fee==='wa-thurston-habitat-review'));
assert(!report('COUNTY',{type:'trade_only',hvac:true},habitat).costs.items.some(c=>c.fee==='wa-thurston-habitat-review'));
assert(report('COUNTY',{},l=>{l.habitat_frog.status='unknown';}).findings.some(f=>/Prairie species/.test(f.title)&&f.level==='unknown'));
assert(Regional.constraints(sample('COUNTY',habitat).screening).some(c=>c.id==='habitat_gopher'&&c.tier==='review'&&c.buffer_ft===0));
const dock=report('COUNTY',{type:'shoreline_structure',waterbody:'marine',in_water:true});
for(const agency of ['usace','wdfw','nisqually','chehalis','squaxin'])assert(dock.findings.some(f=>f.agency===agency),agency);
assert(Quick.incomplete(sample().facts,sample().screening,{type:'new_sfr'}));assert.equal(pack.tables.length,0);
for(const l of pack.layers)assert(!(l.fields||[]).some(f=>/owner|applicant|\*/i.test(f)));
for(const f of Object.values(supp.fees))assert(f.source?.url&&f.source.checked==='2026-12-01');
assert.throws(()=>build.validateMethod({id:'bad',method:{...data.fees['wa-thurston-county-building'].method,rows:[{up_to:500,permit:10,review:5},{up_to:500,permit:10,review:5}]}}),/Invalid valuation rows/);
console.log('PASS: Thurston jurisdiction, published fee tables, contingencies, tribal/state/federal routing, habitat screening and provisional map.');
