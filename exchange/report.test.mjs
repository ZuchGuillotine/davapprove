import test from "node:test";
import assert from "node:assert/strict";
import {PDFDocument} from "pdf-lib";
import {projectResult,validate} from "./project.mjs";
import {renderPdf} from "./report-pdf.mjs";
import {assess} from "../web/worker/assessment.mjs";
import packs from "../web/worker/packs.generated.mjs";
import Regional from "../bid-assistant/packs/wa-regional.js";
const input={county:"wa-snohomish",parcel:"123456",project:{type:"new_sfr",new_sqft:2400,construction_value:550000}};
test("only parcel keys and structured project parameters reach screening",()=>{
 validate(input);
 for(const v of [{snapshot:{}},{owner:"x"},{parcel:"unverified"},{county:"ca-other"},{project:{...input.project,notes:"x"}},{project:{type:"adu",construction_value:-20}}])assert.throws(()=>validate({...input,...v}));
});
test("cited assessment, PDF, independent paid sections and coverage gaps",async()=>{
 const {region}=packs.find(p=>p.region.id===input.county);
 const pack=Regional.create(region);
 const layers=Object.fromEntries(pack.layers.map(layer=>[layer.id,{id:layer.id,status:"none",features:[],classes:{},near_classes:[]}]));
 layers.city={...layers.city,status:"on_parcel",features:[{attrs:{[region.city.name_field||"NAME"]:"Granite Falls",UNINC:0}}]};
 const snapshot={parcel:{parcel_key:input.parcel,situs:"NEVER_INCLUDE_ADDRESS",geometry:{rings:[[[-122.4,47.1],[-122.399,47.1],[-122.399,47.101],[-122.4,47.101],[-122.4,47.1]]]}},screening:{pack_id:input.county,layers,tables:{},screened_at:"2026-11-23T00:00:00Z"}};
 const x=await assess({...input,snapshot},{source:"web",detailed:true,record:()=>assert.fail()});
 const full=projectResult(x,"full",input);
 assert.ok(full.memo.length>500&&full.findings.length&&Object.keys(full.sources).length);
 assert.doesNotMatch(JSON.stringify(full),/NEVER_INCLUDE_ADDRESS/);
 const pdf=await PDFDocument.load(await renderPdf(full,x.grid));
 assert.ok(pdf.getPageCount()>=5);
 for(const [kind,keep,block] of [["fees","fees",["routing","site","sources"]],["agencies","routing",["fees","site"]],["site","site",["routing","fees","sources"]]]){
   const part=projectResult(x,kind,input);
   assert.deepEqual(part[keep],full[keep]);
   for(const name of [...block,"findings","pdf","memo","screening","facts","geometry"])assert.equal(part[name],undefined);
 }
 assert.equal(full.fees.items.find(v=>v.fee==="wa-snohomish-granite-falls-building").low,8448.5);
 assert.throws(()=>projectResult({...x,screening:{...x.screening,layers:{}}},"site",input));
 assert.throws(()=>projectResult({...x,report:{...x.report,costs:{items:[]}}},"fees",input));
});

import {findParcels} from "./parcels.mjs";
test("parcel RPC bounds matches, suppresses private fields and fails on incomplete search",async()=>{
 const county="wa-kitsap", query="123456", request={query,county,limit:1};
 const hit={county,parcel_key:query,label:"sample"};
 const result=await findParcels({...request,extra:true},async input=>{
   assert.deepEqual(input,{query,county});
   return {failed:[],hits:[{...hit,county:"wa-king"},{...hit,private:"hidden"},hit]};
 });
 assert.deepEqual(result,[{county,parcel_key:query,address:"sample"}]);
 await assert.rejects(findParcels(request,async()=>({hits:[],failed:[county]})),/Incomplete/);
 await assert.rejects(findParcels({...request,limit:11}),/Invalid/);
});
