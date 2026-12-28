/* County adapters share statewide evidence, never Kitsap fee jurisdiction or buffer rules. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('../lib/arcgis.js'),require('../lib/screen.js'),require('./wa-kitsap.js'));
 else root.BidRegionalPack=factory(root.BidArcgis,root.BidScreen,root.BidPacks['wa-kitsap']);
})(typeof self!=='undefined'?self:this,function(Arc,Screen,Base){
 'use strict';
 function create(config){
  var shared=['tribal_lands','state_route','arch_risk','nwi','aquatic_own','flood'];
  var layers=[Object.assign({id:'city',label:'Municipal boundaries',kind:'attributes',group:'jurisdiction',publisher:config.county+' County GIS'},config.city)]
   .concat(config.layers).concat(Base.layers.filter(function(l){return shared.indexOf(l.id)>=0&&(config.exclude_shared_layers||[]).indexOf(l.id)<0;}))
   .map(function(l){return Object.assign({},l,{timeout_ms:8000});});
  var pc=config.parcel, fields=pc.fields.join(',');
  function situs(a){
   var value=pc.address.map(function(k){return a[k];}).filter(Boolean).join(' ');
   return pc.multiline_situs?value.split(/[\r\n]+/)[0].trim():value;
  }
  function from(features){
   if(!features.length)return null;
   var a=features[0].attributes;
   // Some condominium tax IDs repeat the same ground polygon for stacked records.
   // Duplicate rings cancel under even/odd containment and would erase district probes.
   var seen={};features=features.filter(function(f){var key=JSON.stringify(f.geometry);if(seen[key])return false;seen[key]=true;return true;});
   var parcel=Screen.buildParcel(features,{parcel_key:String(a[pc.key]),county:config.county,state:'WA',situs:situs(a)});
   if(!parcel.interior_points.length)throw new Error('Parcel geometry could not establish an interior location. Select another parcel or confirm the county geometry before estimating jurisdiction fees.');
   return parcel;
  }
  // The statewide layer indexes the FIPS-prefixed key. Keep the local assessor
  // number on screen, including significant punctuation and leading zeroes.
  function parcelWhere(id){
   var key=String(id).toUpperCase();
   if(pc.fips)return "PARCEL_ID_NR = '"+pc.fips+"-"+Arc.sqlString(key)+"'";
   return pc.key+" = '"+Arc.sqlString(key)+"'";
  }
  function scoped(where){
   return pc.fips?"PARCEL_ID_NR LIKE '"+pc.fips+"-%' AND ("+where+")":where;
  }
  function parcelById(id){
   if(!(pc.fips?/^[A-Za-z0-9.-]{1,20}$/:/^[A-Za-z0-9-]+$/).test(String(id)))return Promise.reject(new Error('Invalid parcel identifier'));
   return Arc.query(pc.url,{where:parcelWhere(id),outFields:fields}).then(function(r){if(r.exceeded)throw new Error('Parcel geometry was truncated');return from(r.features);});
  }
  function parcelAtPoint(lon,lat){return Arc.query(pc.url,{geometry:{x:lon,y:lat},where:scoped("1=1"),outFields:pc.key,returnGeometry:false}).then(function(r){if(r.exceeded||r.features.length!==1)throw new Error('Select an unambiguous point inside the parcel');return parcelById(r.features[0].attributes[pc.key]);});}
  function search(input,options){
   var raw=String(input||'').trim().toUpperCase(), s=Arc.normalizeAddress(raw);
   if(s.length<3)return Promise.resolve([]);
   var isId=/^(P\d+|\d[\d-]{5,})$/.test(raw), where;
   if(pc.fips)isId=/^(?=.*\d{3})[A-Z0-9.-]{3,20}$/.test(raw);
   if(isId&&pc.fips)where=parcelWhere(raw);
   else if(isId)where=pc.key+" = '"+Arc.sqlString(raw.replace(/-/g,''))+"'";
   else {
    var house=/^(\d+)\s/.exec(s);
    var words=house?s.split(' ').slice(1).filter(function(w){return !/^(N|S|E|W|NE|NW|SE|SW|AVE|ST|RD|DR|CT|PL|BLVD|LN|HWY|PKWY|CIR|TER)$/.test(w);}):[];
    var street=words.length?"%"+Arc.sqlString(words.join('%')):"";
    if(pc.address.length===1)where="UPPER("+pc.address[0]+") LIKE '"+Arc.sqlString(house?house[1]+' ':s)+street+"%'";
    else if(house)where=pc.address[0]+" = '"+house[1]+"'"+(words.length?" AND UPPER("+(pc.search_street||pc.address[1])+") LIKE '"+street+"%'":"");
    else where="UPPER("+(pc.search_street||pc.address[1])+") LIKE '"+Arc.sqlString(s)+"%'";
   }
   var precise=!!(options&&options.verifyExact);
   if(precise){
    // Split-address services can put direction in a third field. Query the real
    // street field, then let exact local equality verify the complete address.
    var exactFields=pc.search_street?[pc.address[0],pc.search_street]:pc.address;
    var exactInput=pc.search_street?s.replace(/^(\d+) (N|S|E|W|NE|NW|SE|SW) /,'$1 '):s;
    where=Arc.exactAddressWhere(exactFields,exactInput);
   }
   function query(w){
    // Preserve the address index on statewide searches while matching mixed-case streets.
    if(pc.fips&&house&&!precise)w=pc.address[0]+" LIKE '"+house[1]+" %' AND ("+w+")";
    return Arc.query(pc.url,{where:pc.fips&&isId&&!precise?w:scoped(w),outFields:pc.fields.concat(Object.values(pc.situs_locality||{})).join(','),returnGeometry:false,resultRecordCount:precise?250:100},{timeoutMs:5000,noRetry:true});}
   return query(where).then(function(r){
    if(!precise && !isId && house && words.length && !r.features.length && !r.exceeded)return query(pc.address.length===1?"UPPER("+pc.address[0]+") LIKE '"+house[1]+" %'":pc.address[0]+" = '"+house[1]+"'");
    return r;
   }).then(function(r){
    var seen={},hits=r.features.map(function(f){var label=situs(f.attributes);var schema=pc.situs_locality||{}, a=f.attributes;
     var city=String(a[schema.city]||'').trim(), zip=String(a[schema.zip]||'').trim();
     if(pc.multiline_situs){
      var tail=String(a[pc.address[0]]||'').split(/[\r\n]+/).slice(1).join(' ').trim();
      var localityMatch=tail.match(/^(.+?),?\s+WA(?:SHINGTON)?\s+(\d{5})(?:-\d{4})?$/i);
      if(localityMatch){city=localityMatch[1].replace(/,$/,'').trim();zip=localityMatch[2];}
     }
     if(schema.combined && a[schema.combined]){
      var parts=String(a[schema.combined]).trim().match(/^(.+?)[, ]+WA(?:SHINGTON)?(?:[, ]+(\d{5})(?:-\d{4})?)?$/i);
      if(parts){city=parts[1].trim();zip=parts[2]||'';}
     }
     var locality=[city,zip].filter(Boolean).join(' ');
     return {parcel_key:String(a[pc.key]),label:label||'Parcel '+a[pc.key],street:label,city:city||null,zip:zip||null,sublabel:(locality?locality+' · ':'')+config.county+' parcel '+a[pc.key],score:isId?1:Arc.addressScore(s,label)};})
     .filter(function(h){if((seen[h.parcel_key]&&!(options&&options.allCandidates))||h.score<.65)return false;seen[h.parcel_key]=true;return true;}).sort(function(a,b){return b.score-a.score;});
    if(!options||!options.allCandidates){var limited=r.exceeded||hits.length>12;hits=hits.slice(0,12);hits.truncated=limited;}
    else hits.truncated=r.exceeded||r.features.length>=(precise?250:100);
    return hits;
   });
  }
  function deriveFacts(s){
   // Reuse the established neutral fact shape for shared state/federal layers. Replace all
   // county-specific interpretations before rules can see them.
   var f=Base.deriveFacts(s),c=s.layers.city,attrs=(c&&c.features||[]).map(function(x){return x.attrs;}),names=[];
   attrs.forEach(function(a){if(config.city.uninc_field&&Number(a[config.city.uninc_field])===1)return;var n=String(a[config.city.name_field||'NAME']||'').trim();if((config.city.uninc_values||[]).indexOf(n)>=0)return;n=Object.keys(config.profiles).find(function(k){return k.toLowerCase()===n.toLowerCase();})||n;if(names.indexOf(n)<0)names.push(n);});
   var unknown=!c||c.status==='unknown'||c.truncated||names.length>1||names.indexOf('')>=0||names.some(function(n){return (config.city.unknown_values||[]).indexOf(n)>=0;});
   if(config.city.coverage_required&&(!attrs.length||(names.length&&attrs.some(function(a){return (config.city.uninc_values||[]).indexOf(a[config.city.name_field])>=0;}))))unknown=true;
   // King's layer includes unincorporated polygons. No response cannot establish county authority.
   if(config.city.uninc_field&&(!attrs.length||attrs.some(function(a){return a.UNINC==null||(Number(a.UNINC)===1&&a.NAME!==config.county+' County');})))unknown=true;
   f.jurisdiction.county=config.county;f.jurisdiction.city=names.length===1?names[0]:null;f.jurisdiction.status=unknown?'unknown':names.length?'on_parcel':'none';
   f.jurisdiction.reservation=null;f.jurisdiction.tribal_zoning=false;f.jurisdiction.uga=null;
   f.jurisdiction.military=false;f.jurisdiction.fire_district=null;f.jurisdiction.water_district=null;
   var z=(s.layers.zoning&&s.layers.zoning.features||[]).map(function(x){return x.attrs;});
   if(config.zoning&&config.zoning.authority_field){
    var zone=s.layers.zoning,expected=f.jurisdiction.city||'Unincorporated '+config.county+' County';
    var conflict=unknown||!zone||zone.status==='unknown'||zone.truncated||!z.length||z.some(function(a){
     return a[config.zoning.authority_field]!==expected||!a[config.zoning.code_field];
    });
    if(conflict){
     z=[];
     if(zone&&zone.status!=='unknown'){
      zone.status='unknown';
      zone.error='No complete zoning designation matching the parcel jurisdiction. Confirm with local planning.';
     }
    }
   }
   f.parcel.zone_code=z.map(function(a){return config.zoning?a[config.zoning.code_field]:a.CURRZONE||a.ZONING_CODE||a.LUD_ZONING||a.ZONING;}).filter(Boolean).join(' / ')||null;
   f.parcel.zone_name=z.map(function(a){return config.zoning?a[config.zoning.name_field]:a.ZONING_LABEL;}).filter(Boolean).join(' / ')||null;
   if(config.zoning&&config.zoning.county_only&&(unknown||f.jurisdiction.city)){f.parcel.zone_code=null;f.parcel.zone_name=null;}
   f.parcel.situs=s.parcel.situs||null;f.parcel.vacant=null;f.parcel.dwellings=null;f.parcel.improvements=null;
   var military=s.layers.military;
   f.jurisdiction.military=!!(military&&military.features.some(function(x){return x.on_parcel;}))||z.some(function(a){return /military/i.test(String(a.ZONING_LABEL||''));});
   // A failed military boundary check cannot establish an ordinary local fee route.
   if(config.layers.some(function(l){return l.id==='military';})&&(!military||military.status==='unknown'||military.truncated))f.jurisdiction.status='unknown';
   f.stream.streams=(s.layers.stream&&s.layers.stream.features||[]).map(function(x){return {type:x.attrs.StreamType||x.attrs.FP_WTRTY_CD||'unknown',on_parcel:x.on_parcel,distance_ft:x.distance_ft,bearing:x.bearing};});
   f.stream.nearest=f.stream.streams[0]||null;f.stream.types=f.stream.streams.map(function(x){return x.type;});
   // No mapped waterbody/SMP/landslide source is not a negative result.
   f.stream.status=s.layers.stream?s.layers.stream.status:'unknown';
   var g=s.layers.geohazard;f.geohazard.status=g?g.status:'unknown';f.geohazard.high=!!(g&&g.features.some(function(x){return x.on_parcel;}));f.geohazard.classes=f.geohazard.high?['Potential landslide']:[];
   f.permits={status:'unknown',items:[],error:'Permit history is outside this lightweight regional screening.'};
   f.regional={id:config.id,unconfirmed_buffers:true,districts:['dike','drainage'].reduce(function(out,k){var l=s.layers[k];if(l&&l.features.length)out.push(k);return out;},[])};
   if(config.tribal_boundary_sources){
    var tribalSources=config.tribal_boundary_sources||[], tribalFailed=false;
    f.jurisdiction.tribal_names=[];f.jurisdiction.off_reservation_trust=null;
    tribalSources.forEach(function(id){
     var l=s.layers[id];if(!l||l.status==='unknown'||l.truncated)tribalFailed=true;
     (l&&l.features||[]).forEach(function(x){var name=x.attrs.NAME||'Unresolved tribal land';if(f.jurisdiction.tribal_names.indexOf(name)<0)f.jurisdiction.tribal_names.push(name);if(id==='census_trust')f.jurisdiction.off_reservation_trust=name;});
    });
    f.jurisdiction.trust_status=tribalFailed?'unknown':f.jurisdiction.tribal_names.length?'on_parcel':'none';
    if(tribalFailed&&config.strict_land_checks)f.jurisdiction.status='unknown';
   }
   if(config.layers.some(function(l){return l.id==='federal_land';})){
    var federal=s.layers.federal_land;
    f.jurisdiction.federal_land=!!(federal&&(federal.features||[]).some(function(x){return x.on_parcel;}));
    if(!federal||federal.status==='unknown'||federal.truncated)f.jurisdiction.status='unknown';
   }
   if(config.id==='wa-thurston'){
    var land=s.layers.government_land;
    if(!land||land.status==='unknown'||land.truncated)f.jurisdiction.status='unknown';
    (land&&land.features||[]).forEach(function(x){
     if(!x.on_parcel)return;
     if(Number(x.attrs.SUBTYPE)===2)f.jurisdiction.military=true;
     if([3,4].indexOf(Number(x.attrs.SUBTYPE))>=0){
      var name=x.attrs.Name||'Unresolved tribal land';
      if(f.jurisdiction.tribal_names.indexOf(name)<0)f.jurisdiction.tribal_names.push(name);
     }
    });
    f.jurisdiction.uga=(s.layers.uga&&s.layers.uga.features||[]).map(function(x){return x.attrs.Name;}).filter(Boolean).join(' / ')||null;
    var habitatIds=config.layers.filter(function(l){return l.id.indexOf('habitat_')===0||l.id==='gopher_soils';}).map(function(l){return l.id;});
    f.regional.habitat=habitatIds.some(function(id){return (s.layers[id]&&s.layers[id].features||[]).some(function(x){return x.on_parcel;});});
    f.regional.habitat_status=habitatIds.some(function(id){var l=s.layers[id];return !l||l.status==='unknown'||l.truncated;})?'unknown':'checked';
    f.shoreline.status='unknown';f.shoreline.in_jurisdiction=false;f.shoreline.designations=[];f.shoreline.upland_designations=[];
   }
   if(config.shoreline){
    var smp=s.layers.smp;
    f.shoreline.designations=(smp&&smp.features||[]).filter(function(x){return x.on_parcel;}).map(function(x){return x.attrs[config.shoreline.name_field];}).filter(Boolean);
    f.shoreline.in_jurisdiction=f.shoreline.designations.length>0;
    f.shoreline.upland_designations=f.shoreline.designations.filter(function(x){return !/aquatic/i.test(x);});
    f.shoreline.status=(!config.shoreline.county_only||!f.jurisdiction.city)&&smp&&!smp.truncated?smp.status:'unknown';
    if(config.shoreline.county_only&&(unknown||f.jurisdiction.city)){
     f.shoreline.in_jurisdiction=false;f.shoreline.designations=[];f.shoreline.upland_designations=[];f.shoreline.status='unknown';
    }
   }
   if(config.id==='wa-snohomish'){
    var reservation=s.layers.reservation,smp=s.layers.smp,ag=s.layers.agriculture_notice,uga=s.layers.uga;
    var reservations=(reservation&&reservation.features||[]).map(function(x){return x.attrs.name;}).filter(Boolean);
    reservations.forEach(function(n){if(f.jurisdiction.tribal_names.indexOf(n)<0)f.jurisdiction.tribal_names.push(n);});
    if(reservations.length)f.jurisdiction.reservation={name:reservations.join(' / '),tribe:'tulalip'};
    // A missing reservation probe must not silently select ordinary county or city rates.
    if(!reservation||reservation.status==='unknown'||reservation.truncated)f.jurisdiction.status='unknown';
    f.jurisdiction.uga=(uga&&uga.features||[]).map(function(x){return x.attrs.uga_name;}).filter(Boolean).join(' / ')||null;
    f.regional.agriculture_notice=!!(ag&&ag.features.length);
    f.regional.agriculture_status=ag&&!ag.truncated?ag.status:'unknown';
    f.regional.district_status=['dike','drainage'].some(function(k){var l=s.layers[k];return !l||l.status==='unknown'||l.truncated;})?'unknown':'checked';
    f.regional.districts=['dike','drainage'].reduce(function(out,k){var l=s.layers[k];return out.concat((l&&l.features||[]).map(function(x){return k+': '+(x.attrs.name||x.attrs.number||'mapped district');}));},[]);
    f.shoreline.designations=(smp&&smp.features||[]).filter(function(x){return x.on_parcel;}).map(function(x){return x.attrs.label;}).filter(Boolean);
    f.shoreline.in_jurisdiction=f.shoreline.designations.length>0;
    f.shoreline.upland_designations=f.shoreline.designations.filter(function(x){return !/aquatic/i.test(x);});
    f.shoreline.status=!f.jurisdiction.city&&smp&&!smp.truncated?smp.status:'unknown';
   }
   if(config.id==='wa-pierce'){
    var volcanic=s.layers.volcanic,electric=s.layers.electric,smp=s.layers.smp;
    f.regional.volcanic=!!(volcanic&&volcanic.features.some(function(x){return x.on_parcel;}));
    f.regional.volcanic_status=volcanic&&!volcanic.truncated?volcanic.status:'unknown';
    f.regional.military_status=military&&!military.truncated?military.status:'unknown';
    var providers=electric?(electric.features||[]).map(function(x){return x.attrs.PURVEYOR;}).filter(Boolean):[];
    f.regional.electrical_provider=electric&&electric.status!=='unknown'&&!electric.truncated&&providers.length===1?providers[0]:null;
    f.shoreline.designations=(smp&&smp.features||[]).filter(function(x){return x.on_parcel;}).map(function(x){return x.attrs.ENV_DES;}).filter(Boolean);
    f.shoreline.in_jurisdiction=f.shoreline.designations.length>0;
    f.shoreline.upland_designations=f.shoreline.designations.filter(function(x){return x!=='Aquatic';});
    // County SMP inventory does not settle a city's shoreline jurisdiction.
    f.shoreline.status=!f.jurisdiction.city&&smp&&!smp.truncated?smp.status:'unknown';
   }
   return f;
  }
  return {id:config.id,name:config.county+' County, Washington',county:config.county,state:'WA',center:config.center,zoom:config.zoom,rule_sets:['federal','wa-state','wa-regional'],constraint_ruleset:'wa-regional',layers:layers,tables:[],search:search,parcelById:parcelById,parcelAtPoint:parcelAtPoint,deriveFacts:deriveFacts,examples:config.examples||[]};
 }
 return {create:create};
});
