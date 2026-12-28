/* Optional network smoke test. Queries public parcel IDs, situs and boundary fields only. */
const assert = require('node:assert/strict');
const Factory = require('../bid-assistant/packs/wa-regional.js');
const Arc = require('../bid-assistant/lib/arcgis.js');
const fixtures = [
 ['wa-spokane','35183.1501','Spokane'], ['wa-clark','48620000','Vancouver'],
 ['wa-cowlitz','01690','Longview'], ['wa-grant','311023000','Moses Lake'],
 ['wa-franklin','112028298','Pasco'], ['wa-island','R13202-319-2800','Oak Harbor'],
 ['wa-lewis','004055000000','Chehalis'], ['wa-chelan','222010600080','Wenatchee'],
 ['wa-clallam','063000017040','Port Angeles'], ['wa-grays-harbor','029301000700','Aberdeen'],
 ['wa-thurston','78200500100','Olympia'], ['wa-thurston','11816320200','Lacey'],
 ['wa-thurston','82700200000','Tumwater'], ['wa-thurston','64400700102','Yelm'],
 ['wa-thurston','54900800500','Tenino'], ['wa-thurston','70202302000','Rainier'],
 ['wa-thurston','73000500100','Bucoda'], ['wa-thurston','13632330000',null],
 ['wa-king','0942000810','Seattle'], ['wa-king','3225059199','Bellevue'],
 ['wa-king','7202030010','Redmond'], ['wa-king','3885808355','Kirkland'],
 ['wa-king','9265000290','Federal Way'], ['wa-king','7816200060','Auburn'],
 ['wa-king','2923039044',null], ['wa-skagit','P54174','Mount Vernon'],
 ['wa-skagit','P55008','Anacortes'], ['wa-skagit','P72740','Burlington'],
 ['wa-skagit','P100062','Sedro-Woolley'], ['wa-skagit','P73175',null],
 ['wa-pierce','2008070030','Tacoma'], ['wa-pierce','5745000960','Puyallup'],
 ['wa-pierce','0221083155','Gig Harbor'], ['wa-pierce','4001880100','Lakewood'],
 ['wa-pierce','9009660010','University Place'], ['wa-pierce','5640001601','Bonney Lake'],
 ['wa-pierce','0420072130','Fife'], ['wa-pierce','7985000770','Sumner'],
 ['wa-pierce','0418166026',null],
 ['wa-snohomish','00644968301801','Everett'], ['wa-snohomish','00576200600100','Marysville'],
 ['wa-snohomish','00501900200101','Lynnwood'], ['wa-snohomish','27060100301900','Monroe'],
 ['wa-snohomish','31051100103500','Arlington']
];
(async()=>{
 for (const [id,key,expected] of fixtures.filter(f=>!process.argv[2]||f[0]===process.argv[2])) {
  const config = require('../bid-assistant/data/regions/'+id+'.json'), pack = Factory.create(config), start = Date.now();
  const parcel = await pack.parcelById(key); assert(parcel,key);
  if(config.parcel.fips){
   assert.equal(parcel.parcel_key,key);
   assert((await pack.search(parcel.situs)).some(hit=>hit.parcel_key===key),'county address lookup '+id);
  }
  const response = await Arc.query(config.city.url,{geometry:{points:parcel.interior_points},geometryType:'esriGeometryMultipoint',outFields:config.city.fields.join(','),returnGeometry:false},{timeoutMs:8000});
  assert(!response.exceeded,'truncated boundary lookup');
  const names = response.features.map(f=>f.attributes).filter(a=>!config.city.uninc_field||Number(a[config.city.uninc_field])!==1).map(a=>a[config.city.name_field||'NAME']).filter(n=>!(config.city.uninc_values||[]).includes(n));
  if(expected)assert.deepEqual(names.map(n=>n.toLowerCase()),[expected.toLowerCase()]);else assert.equal(names.length,0);
  console.log('PASS',id,key,expected||'unincorporated',Date.now()-start+'ms');
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
