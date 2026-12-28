const assert=require('node:assert/strict');
const build=require('../bid-assistant/build.js'),Factory=require('../bid-assistant/packs/wa-regional.js'),Engine=require('../bid-assistant/lib/engine.js'),Screen=require('../bid-assistant/lib/screen.js'),Regional=require('../bid-assistant/rules/wa-regional.js'),Arc=require('../bid-assistant/lib/arcgis.js');
const rules=[...require('../bid-assistant/rules/federal.js').rules,...require('../bid-assistant/rules/wa-state.js').rules,...Regional.rules];
const base=build.load(),outputs=build.regionOutputs();
// OFM April 1, 2026. Keep the expected roster independent of the production profiles.
const cities = {
  'wa-spokane': ['Airway Heights', 'Cheney', 'Deer Park', 'Fairfield', 'Latah', 'Liberty Lake', 'Medical Lake', 'Millwood', 'Rockford', 'Spangle', 'Spokane', 'Spokane Valley', 'Waverly'],
  'wa-clark': ['Battle Ground', 'Camas', 'La Center', 'Ridgefield', 'Vancouver', 'Washougal', 'Woodland', 'Yacolt'],
  'wa-cowlitz': ['Castle Rock', 'Kalama', 'Kelso', 'Longview', 'Woodland'],
  'wa-grant': ['Coulee City', 'Coulee Dam', 'Electric City', 'Ephrata', 'George', 'Grand Coulee', 'Hartline', 'Krupp', 'Mattawa', 'Moses Lake', 'Quincy', 'Royal City', 'Soap Lake', 'Warden', 'Wilson Creek'],
  'wa-franklin': ['Connell', 'Kahlotus', 'Mesa', 'Pasco'],
  'wa-island': ['Coupeville', 'Langley', 'Oak Harbor'],
  'wa-lewis': ['Centralia', 'Chehalis', 'Morton', 'Mossyrock', 'Napavine', 'Pe Ell', 'Toledo', 'Vader', 'Winlock'],
  'wa-chelan': ['Cashmere', 'Chelan', 'Entiat', 'Leavenworth', 'Wenatchee'],
  'wa-clallam': ['Forks', 'Port Angeles', 'Sequim'],
  'wa-grays-harbor': ['Aberdeen', 'Cosmopolis', 'Elma', 'Hoquiam', 'McCleary', 'Montesano', 'Oakville', 'Ocean Shores', 'Westport'],
};
const packs = Object.values(outputs).filter(s=>s.startsWith('{')).map(JSON.parse);
const all=Object.keys(cities).map(id=>{
 const pack = packs.find(p=>p.region.id===id);
 return {...base,region:pack.region,routing:pack.routing,
  citations:{...base.citations,...pack.citations}, fees:{...base.fees,...pack.fees}, agencies:{...base.agencies,...pack.agencies}};
});
function sample(d,city,mutate=()=>{}){
 const pack=Factory.create(d.region),[lat,lon]=d.region.center;
 const parcel=Screen.buildParcel([{geometry:{rings:[[[lon,lat],[lon+.001,lat],[lon+.001,lat+.001],[lon,lat+.001],[lon,lat]]]}}],{parcel_key:'SYNTHETIC',situs:'Synthetic test'});
 const layers=Object.fromEntries(pack.layers.map(layer=>[layer.id,{id:layer.id,layer,status:'none',features:[],classes:{},near_classes:[]}]));
 if(city)Object.assign(layers.city,{status:'on_parcel',features:[{attrs:{[d.region.city.name_field]:city},on_parcel:true}]});
 mutate(layers);const screening={pack_id:pack.id,parcel,layers,tables:{},screened_at:'2026-12-13T20:00:00Z'};return {screening,facts:pack.deriveFacts(screening)};
}
function report(d,city,p={},mutate){const {facts}=sample(d,city,mutate);return Engine.evaluate({facts,project:{type:'new_sfr',construction_value:550000,...p},rules,data:d});}
function price(id,key,value=550000,p={}){const d=all.find(d=>d.region.id===id);return Regional.price(d.fees[id+'-'+key],Engine.normaliseProject({type:'new_sfr',construction_value:value,...p}));}
assert.equal(new Set(Object.values(cities).flat()).size,73);
for(const d of all){
 const id=d.region.id;
 assert.deepEqual(Object.keys(d.region.profiles),['County',...cities[id]]);
 const {parcel}=d.region;
 assert.deepEqual(parcel.fields,['ORIG_PARCEL_ID','SITUS_ADDRESS']);
 assert.match(parcel.fips,/^\d{3}$/);
 for(const [name,p] of Object.entries(d.region.profiles)){
  const city=name==='County'?null:name;
  const home=report(d,city);
  const gap=p.fees.find(row=>row.fee.endsWith('-remaining'));
  assert(home.costs.items.some(x=>x.fee===gap.fee&&x.unpriced),id+' '+name+' quote gap');
  assert.equal(home.costs.items.some(x=>x.fee.endsWith('-building')),p.fees.some(row=>row.fee.endsWith('-building')),name);
  assert(home.findings.some(f=>f.agency===p.agency&&f.title==='Local zoning and overlay check'&&f.level==='unknown'));
  assert(!city||!home.costs.items.some(x=>x.fee.startsWith(id+'-county-')),name);
  for(const check of p.checks)assert(home.findings.some(f=>f.title===check.title&&f.agency===(check.agency||p.agency)));
  const zone=authority=>sample(d,city,l=>Object.assign(l.zoning,{status:'on_parcel',features:[
   {attrs:{Jurisdiction:authority,ZoneID:'TEST',ZoneName:'Synthetic'}}]}));
  assert.equal(zone(city||'Unincorporated '+d.region.county+' County').facts.parcel.zone_code,'TEST');
  assert.equal(zone('Wrong jurisdiction').screening.layers.zoning.status,'unknown');
 }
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
 for(const f of Object.values(d.fees).filter(f=>f.region===d.region.id))assert(f.source?.url&&f.source.checked==='2026-12-27'&&f.work_stage==='early_bid');
 for(const p of Object.values(d.region.profiles))for(const entry of p.fees){const f=d.fees[entry.fee];if(f.method&&['valuation','valuation_ratio'].includes(f.method.type))assert.equal(Regional.price(f,{construction_value:0}).unpriced,true);}
}
// Verify each local fee in the evidence register against the pack shipped to that county.
const audit=require('../docs/research/2026-12-27-local-fees.json');
assert.equal(audit.profiles.length,42);
assert.equal(audit.profiles.filter(q=>q.new_fees.length).length,29);
assert.equal(new Set(audit.profiles.flatMap(q=>q.new_fees)).size,100);
for(const record of audit.profiles){
 const d=all.find(d=>Object.values(d.region.profiles).some(p=>p.id===record.profile));
 const p=Object.values(d.region.profiles).find(p=>p.id===record.profile);
 assert.equal(p.coverage,record.coverage);
 for(const key of record.new_fees){
  const fee=d.fees[key],row=p.fees.find(x=>x.fee===key);
  assert(row&&fee.note&&fee.source.checked===audit.researched_on,key);
  assert(record.sources.some(s=>s.url===fee.source.url),key);
  assert(p.citations.some(id=>d.citations[id].url===fee.source.url),key);
  if(/conditional_/.test(row.trigger))continue;
  assert(key.endsWith('-building')||key.endsWith('-city-application'),key);
 }
}
// Historical exhibits and ambiguous schedules must stay outside the base bid.
const conditionalBuildings = new Set([
 'wa-franklin-county','wa-clallam-county','wa-clark-camas','wa-lewis-chehalis',
 'wa-chelan-chelan','wa-chelan-leavenworth','wa-spokane-spangle','wa-lewis-morton',
 'wa-lewis-mossyrock','wa-lewis-pe-ell','wa-lewis-toledo','wa-grays-harbor-ocean-shores'
]);
const quoteOnly=[],counts=[0,0,0,0];
for(const d of all)for(const [name,p] of Object.entries(d.region.profiles)){
 const city=name==='County'?null:name;
 const bid=report(d,city),items=bid.costs.items;
 const row=items.find(x=>x.fee.endsWith('-building'));
 const conditional=conditionalBuildings.has(p.id.replace(/-profile$/,''));
 if(conditional)assert.equal(row?.bucket,'contingent',p.id);
 if(row&&!conditional)assert.equal(row.bucket,'base',p.id);
 counts[row?Number(conditional):p.fees.length>1?2:3]++;
 if(p.fees.length===1)quoteOnly.push(name);
 if(!p.comparison_fees)continue;
 const quote=items.find(x=>x.fee.endsWith('-remaining'));
 assert(quote.unpriced&&quote.note.includes('For comparison only'),p.id);
 for(const example of p.comparison_fees){
  assert(quote.note.includes(d.fees[example.fee].payee+' $'));
  assert(!items.some(x=>x.fee===example.fee));
  assert(bid.findings.some(f=>f.agency===p.agency&&f.citations.includes(example.citation)));
 }
 const plain={...d,region:{...d.region,profiles:{...d.region.profiles,[name]:{...p,comparison_fees:[]}}}};
 const without=report(plain,city);
 for(const k of ['base','contingent'])assert.deepEqual(bid.costs.totals[k],without.costs.totals[k]);
 for(const project of [{type:'addition'},{construction_value:0},{type:'rebuild'}])
  assert(!JSON.stringify(report(d,city,project).costs).includes('For comparison only'));
 assert(!JSON.stringify(report(d,city,{},l=>{l.census_trust.status='unknown';}).costs).includes('For comparison only'));
}
assert.deepEqual(counts,[38,12,21,13]);
assert.deepEqual(quoteOnly.sort(),['Cashmere','Coulee Dam','Grand Coulee','Hartline','Hoquiam','Kahlotus','Krupp','Latah','Mesa','Montesano','Oakville','Warden','Waverly']);
for(const [region,city,amount] of [
 ['spokane','millwood',4866.25],['spokane','spangle',1171.37],['cowlitz','kalama',8219.38],
 ['island','coupeville',9228.84],['lewis','morton',7524.46],['lewis','mossyrock',7524.46],
 ['lewis','pe-ell',7524.46],['lewis','toledo',8219.38],['clallam','forks',4083.50],
 ['grays-harbor','elma',5095.43],['grays-harbor','mccleary',9081.50],
 ['grays-harbor','westport',10244.75],['grays-harbor','ocean-shores',3477.75]
]) assert.equal(price('wa-'+region,city+'-building',550000,{new_sqft:1824}).low,amount,city);
assert.equal(price('wa-cowlitz','kalama-building',500000).low,7641.88);
assert.equal(price('wa-cowlitz','kalama-building',500001).low,7653.43);
assert.equal(price('wa-lewis','mossyrock-city-application',5000).unpriced,true);
assert.equal(price('wa-lewis','mossyrock-city-application',5001).low,100);
assert.equal(price('wa-lewis','toledo-building',1000000).unpriced,true);
for(const [key,before,after] of [['kalama-combination',300,400],['kalama-mechanical',200,300]]){
 assert.equal(price('wa-cowlitz',key,550000,{new_sqft:3000}).low,before);
 assert.equal(price('wa-cowlitz',key,550000,{new_sqft:3001}).low,after);
 assert(Regional.price(all.find(d=>d.region.id==='wa-cowlitz').fees['wa-cowlitz-'+key],{new_sqft:0}).unpriced);
}
const spokane=all.find(d=>d.region.id==='wa-spokane');
assert(report(spokane,'Millwood').findings.some(x=>x.agency==='wa-spokane-spokane-valley'&&x.citations.includes('wa-spokane-millwood-contract')));
assert.equal(spokane.fees['wa-spokane-airway-heights-traffic'].low,3346);
assert.equal(spokane.fees['wa-spokane-fairfield-application'].low,45);
assert.match(spokane.fees['wa-spokane-fairfield-application'].source.url,/^https:\/\/fairfieldwa\.com\//);
const noService=report(spokane,'Fairfield',{water:'well',wastewater:'septic_new'});
assert(!noService.costs.items.some(x=>/^wa-spokane-fairfield-(sewer|water)$/.test(x.fee)));
const connected=report(spokane,'Fairfield',{water:'public',wastewater:'sewer'});
assert.equal(connected.costs.items.find(x=>x.fee==='wa-spokane-fairfield-water').low,2000);
assert.equal(connected.costs.items.find(x=>x.fee==='wa-spokane-fairfield-sewer').low,3500);
assert.equal(price('wa-clark','county-building',550000).low,2868.38);
assert.equal(price('wa-clark','county-combo',550000).low,671);
assert.equal(price('wa-clallam','county-building',99999).unpriced,true);
assert.equal(price('wa-franklin','connell-building',1200000).low,10465.44);
assert.equal(price('wa-chelan','wenatchee-building',1200000).low,10300.44);
assert.equal(price('wa-chelan','chelan-building',550000).low,8174);
// Independently sum the source rows, including unusual thresholds and separate reviews.
assert.equal(price('wa-spokane','county-building',0,{new_sqft:3450}).low,1171.37);
assert.equal(price('wa-spokane','county-building',0,{new_sqft:5000}).low,1384.49);
assert.equal(price('wa-spokane','spokane-valley-building',100000,{new_sqft:3500}).low,1397.75);
assert.equal(price('wa-spokane','spokane-valley-building',100000,{new_sqft:7999}).unpriced,true);
assert.equal(price('wa-spokane','spokane-valley-building',100000,{new_sqft:8000}).low,1646.19);
assert.equal(price('wa-clark','vancouver-building',550000).low,10989.73);
assert.equal(price('wa-cowlitz','county-building',100000).low,2744.77);
assert.equal(price('wa-grant','county-building',100000).low,1491.5);
assert.equal(price('wa-franklin','pasco-building',550000).low,3527.75);
assert.equal(price('wa-island','langley-building',550000).low,7075.1);
assert.equal(price('wa-lewis','county-building',100000).low,2158.66);
assert.equal(price('wa-clallam','port-angeles-planning',550000).low,1199.72);
assert.equal(price('wa-grays-harbor','aberdeen-building',550000).low,8621.5);
assert.equal(all.find(d=>d.region.id==='wa-chelan').fees['wa-chelan-county-zoning'].low,193);
(async()=>{
 const query=Arc.query;
 try{
  for(const d of all){
   const {parcel,examples}=d.region, key=examples[0].parcel_key;
   const pack=Factory.create(d.region);
   const calls=[];
   Arc.query=async (url,args)=>{assert.equal(url,parcel.url);calls.push(args);return {features:[]};};
   await pack.search(key.toLowerCase());
   await pack.parcelById(key);
   await pack.search('400 test street');
   for(const x of calls.slice(0,2))assert.equal(x.where,"PARCEL_ID_NR = '"+parcel.fips+"-"+key+"'");
   assert(calls[2].where.includes("PARCEL_ID_NR LIKE '"+parcel.fips+"-%'"));
   assert(calls[2].where.includes("SITUS_ADDRESS LIKE '400 %'"));
   assert(calls.every(c=>!/(owner|applicant|\*)/i.test(c.outFields)));
  }
 }finally{Arc.query=query;}
 console.log('PASS ten counties, 84 local routes, pricing, zoning and parcel lookup');
})().catch(e=>{console.error(e);process.exitCode=1;});
