const assert=require('node:assert/strict');
const build=require('../bid-assistant/build.js'),Factory=require('../bid-assistant/packs/wa-regional.js'),Engine=require('../bid-assistant/lib/engine.js'),Screen=require('../bid-assistant/lib/screen.js'),Regional=require('../bid-assistant/rules/wa-regional.js'),Arc=require('../bid-assistant/lib/arcgis.js');
const rules=[...require('../bid-assistant/rules/federal.js').rules,...require('../bid-assistant/rules/wa-state.js').rules,...Regional.rules];
const base=build.load(),outputs=build.regionOutputs();
function setup(id){const supp=Object.values(outputs).filter(s=>s.startsWith('{')).map(JSON.parse).find(p=>p.region.id===id);return {...base,region:supp.region,routing:supp.routing,citations:{...base.citations,...supp.citations},fees:{...base.fees,...supp.fees},agencies:{...base.agencies,...supp.agencies}};}
const all=['wa-yakima','wa-whatcom','wa-benton'].map(setup);
function sample(d,city,mutate=()=>{}){
 const pack=Factory.create(d.region),[lat,lon]=d.region.center;
 const parcel=Screen.buildParcel([{geometry:{rings:[[[lon,lat],[lon+.001,lat],[lon+.001,lat+.001],[lon,lat+.001],[lon,lat]]]}}],{parcel_key:'SYNTHETIC',situs:'Synthetic test'});
 const layers=Object.fromEntries(pack.layers.map(layer=>[layer.id,{id:layer.id,layer,status:'none',features:[],classes:{},near_classes:[]}]));
 if(city)Object.assign(layers.city,{status:'on_parcel',features:[{attrs:{[d.region.city.name_field]:city},on_parcel:true}]});
 mutate(layers);const screening={pack_id:pack.id,parcel,layers,tables:{},screened_at:'2026-12-13T20:00:00Z'};return {screening,facts:pack.deriveFacts(screening)};
}
function report(d,city,p={},mutate){const {facts}=sample(d,city,mutate);return Engine.evaluate({facts,project:{type:'new_sfr',construction_value:550000,...p},rules,data:d});}
function price(id,key,value=550000,p={}){const d=all.find(d=>d.region.id===id);return Regional.price(d.fees[id+'-'+key],Engine.normaliseProject({type:'new_sfr',construction_value:value,...p}));}
assert.deepEqual(all.map(d=>Object.keys(d.region.profiles).length),[15,8,6]);
for(const d of all){
 assert(!base.fees[d.region.id+'-unpriced-local'],'regional data must remain lazy loaded');
 for(const city of Object.keys(d.region.profiles))for(const type of Object.keys(Engine.PROJECT_TYPES)){
  const route=city==='County'?(d.region.city.uninc_values?.[0]||null):city;
  const r=report(d,route,{type});assert(!JSON.stringify(r).includes('Rule could not be evaluated'),d.region.id+' '+city+' '+type);
  for(const f of r.findings){assert(d.agencies[f.agency],f.agency);for(const c of f.citations)assert(d.citations[c],c);}
  if(city!=='County')assert.equal(sample(d,city.toUpperCase()).facts.jurisdiction.city,city);
  for(const c of r.costs.items.filter(c=>!c.unpriced&&['impact_fee','utility'].includes(c.kind)))assert.equal(c.bucket,'contingent');
 }
 const route=d.region.city.uninc_values?.[0]||null;
 assert.equal(sample(d,route).facts.jurisdiction.city,null);
 const bad=[l=>{l.city.status='unknown';},l=>{l.city.truncated=true;},l=>{l.census_trust.status='unknown';},l=>{l.census_reservation.truncated=true;},l=>{l.census_state_reservation.status='unknown';},l=>{l.census_reservation.features=[{attrs:{NAME:'Reservation'},on_parcel:true}];}];
 for(const mutate of bad){
  const r=report(d,route,{wastewater:'septic_new',land_status:'state_local'},mutate);
  assert(!r.costs.items.some(c=>!c.unpriced&&(c.fee.endsWith('-building')||c.fee===d.region.id+'-septic'||c.fee==='lni-electrical')),d.region.id+' uncertain authority priced');
 }
 const city=Object.keys(d.region.profiles)[1];
 assert.equal(sample(d,city,l=>{l.zoning.features=[{attrs:{[d.region.zoning.code_field]:'COUNTY-ZONE'}}];}).facts.parcel.zone_code,null);
 assert.equal(report(d,city,{type:'rebuild'}).findings.find(f=>f.title==='Regional demolition / asbestos review').agency,d.region.air_agency);
 assert(!report(d,city,{type:'rebuild'}).costs.items.some(c=>c.fee==='pscaa-notification'));
 const dock=report(d,route,{type:'shoreline_structure',waterbody:'river',in_water:true});
 for(const a of ['usace','wdfw',...d.region.routing.tribal_contacts.map(c=>c.agency)])assert(dock.findings.some(f=>f.agency===a),a);
 assert.equal(Factory.create(d.region).tables.length,0,'lightweight packs must not ingest permit history');
 for(const l of Factory.create(d.region).layers)assert(!(l.fields||[]).some(f=>/owner|applicant|\*/i.test(f)));
 for(const f of Object.values(d.fees).filter(f=>f.region===d.region.id))assert(f.source?.url&&f.source.checked==='2026-12-13'&&f.work_stage==='early_bid');
 for(const p of Object.values(d.region.profiles))for(const entry of p.fees){const f=d.fees[entry.fee];if(f.method&&['valuation','valuation_ratio'].includes(f.method.type))assert.equal(Regional.price(f,{construction_value:0}).unpriced,true);}
}
// Independent calculations from source tables, including actual jurisdiction differences.
assert.equal(price('wa-yakima','county-building',100000).low,1982.95); // (777.85 + 50*8.4)*1.65 + 6.5
assert.equal(price('wa-yakima','moxee-building',100000).low,1982.95);
assert.equal(price('wa-yakima','yakima-building',550000).low,5409.74); // (2924.74 + 50*4.48)*1.65*1.04 + 6.5
assert.equal(price('wa-yakima','toppenish-building',550000).low,6733.55); // (3827 + 50*5)*1.65 + 6.5
assert.equal(price('wa-yakima','sunnyside-building',550000).low,5734.06);
assert.equal(price('wa-yakima','grandview-building',550000).low,5754.06);
assert.equal(price('wa-yakima','zillah-building',550000).low,3477.75); // plan review explicitly unpriced
assert.equal(price('wa-yakima','wapato-building',550000).low,3869.53); // plan review explicitly unpriced
assert.equal(price('wa-whatcom','bellingham-building',550000).low,4310.53);
assert.equal(price('wa-whatcom','blaine-building',550000).low,5734.06);
assert.equal(price('wa-whatcom','ferndale-building',1100000).low,9780.69);
assert.equal(price('wa-whatcom','lynden-building',5000).low,121.5);
assert.equal(price('wa-whatcom','lynden-building',5001).low,220.18);
assert.equal(price('wa-whatcom','county-site',10000).low,73.5);
assert.equal(price('wa-whatcom','county-site',550000).low,750.75);
assert.equal(price('wa-whatcom','county-site',5000000).low,3465);
assert.equal(price('wa-benton','kennewick-building',550000).low,5734.06);
assert.equal(price('wa-benton','richland-building',550000).low,5734.06);
assert.equal(price('wa-benton','richland-building',70000).low,1299.69); // literal city row 783.75 plus plan review and state surcharge
assert.equal(price('wa-benton','west-richland-building',550000).low,6233.48);
assert.equal(price('wa-benton','prosser-building',550000).low,6020.44);
assert.equal(price('wa-benton','benton-city-park',550000,{new_sqft:2000}).low,3540);
assert.equal(price('wa-benton','benton-city-transport-adu',550000,{type:'adu',new_sqft:800}).low,360);
const whatcom=all[1],benton=all[2];
const septic=report(whatcom,'County',{wastewater:'septic_new'});
assert(septic.costs.items.some(c=>c.fee==='wa-whatcom-septic'&&c.low===1099.35));
assert(septic.costs.items.some(c=>c.fee==='wa-whatcom-septic-design'&&c.low===1500&&c.high===2000));
assert(!report(whatcom,'County',{wastewater:'sewer'}).costs.items.some(c=>c.fee==='wa-whatcom-septic-design'));
const sumas=report(whatcom,'Sumas',{},l=>{l.flood.status='on_parcel';l.flood.features=[{attrs:{FLD_ZONE:'AE',SFHA_TF:'T'},on_parcel:true}];l.stream.features=[{attrs:{},on_parcel:true}];});
assert(sumas.costs.items.some(c=>c.fee==='wa-whatcom-sumas-critical'&&c.low===250&&c.bucket==='contingent'));
assert(sumas.costs.items.some(c=>c.fee==='wa-whatcom-sumas-flood'&&c.low===300&&c.bucket==='contingent'));
assert(report(whatcom,'Bellingham').findings.some(f=>f.title==='Bellingham electrical permit and inspection'));
assert(!report(whatcom,'Bellingham').costs.items.some(c=>c.fee==='lni-electrical'&&!c.unpriced));
for(const mutate of [l=>{l.federal_land.status='unknown';},l=>{l.federal_land.truncated=true;},l=>{l.federal_land.features=[{attrs:{Name:'Hanford'},on_parcel:true}];}])assert(!report(benton,'Richland',{land_status:'state_local'},mutate).costs.items.some(c=>c.fee==='wa-benton-richland-building'&&!c.unpriced));
assert(report(whatcom,'Nooksack').costs.items.some(c=>c.fee==='wa-whatcom-nooksack-remaining'&&c.unpriced));
assert(!report(whatcom,'Nooksack').costs.items.some(c=>c.fee.startsWith('wa-whatcom-county-')));
const smp=sample(whatcom,'Bellingham',l=>{l.smp.status='on_parcel';l.smp.features=[{attrs:{SMPD_Descr:'Rural'},on_parcel:true,shape:{rings:[]}}];});
assert.equal(smp.facts.shoreline.status,'unknown');assert.equal(smp.facts.shoreline.in_jurisdiction,false);
const shape=sample(benton,'Richland',l=>{l.flood.status='unknown';l.geohazard.features=[{attrs:{},on_parcel:true,shape:{rings:[]}}];});
assert.equal(shape.facts.flood.status,'unknown');assert(Regional.constraints(shape.screening).every(c=>c.buffer_ft===0));
assert.throws(()=>build.validateMethod({id:'bad',method:{type:'valuation_ratio',ratio:.1,minimum:100,maximum:50,technology_ratio:0,flat:0}}),/Invalid/);
// Address adapter contract: never search Whatcom's direction field as the street.
(async()=>{
 const original=Arc.query;let calls=[];
 try{
  Arc.query=async(url,options)=>{calls.push(options);return {features:[{attributes:url.includes('Whatcom')?{geo_id:'123456',situs_num:'210',situs_street_prefix:'N',situs_street:'LOTTIE ST',situs_city:'BELLINGHAM'}:{Parcel_ID:'111111',situs_address:'625 SWIFT BLVD \r\nRICHLAND, WA 99352'}}],exceeded:false};};
  const w=await Factory.create(whatcom.region).search('210 N Lottie St',{verifyExact:true,allCandidates:true});assert.match(calls[0].where,/UPPER\(situs_street\)/);assert(!calls[0].where.includes('situs_street_prefix'));assert.equal(w[0].street,'210 N LOTTIE ST');
  const b=await Factory.create(benton.region).search('625 Swift Blvd',{verifyExact:true,allCandidates:true});assert.equal(b[0].street,'625 SWIFT BLVD');assert.equal(b[0].city,'RICHLAND');assert.equal(b[0].zip,'99352');assert(calls.every(c=>!/owner|applicant|\*/i.test(c.outFields)));
 }finally{Arc.query=original;}
 console.log('PASS: 29 new profiles, source fee fixtures, address adapters, city/tribal/federal routing, clean-air authorities and provisional map failures.');
})().catch(e=>{console.error(e);process.exitCode=1;});
