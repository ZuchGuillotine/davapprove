import { assess, supportedCounties } from "../web/worker/assessment.mjs";
import Engine from "../bid-assistant/lib/engine.js";
import Quick from "../bid-assistant/lib/quick.js";
import Report from "../bid-assistant/lib/report.js";
import { renderPdf } from "./report-pdf.mjs";
import { Buffer } from "node:buffer";

export const contract="davapprove.report.v1";
export const products=["full","fees","agencies","site"];
const pick=(obj,fields)=>Object.fromEntries(fields.split(" ").filter(k=>obj?.[k]!=null).map(k=>[k,obj[k]]));
const valid=(ok)=>{if(!ok)throw Error("Report unavailable")};
const projectNumbers=["new_sqft","construction_value","hard_surface_sqft","disturbance_sqft","grading_cy","bedrooms","lots"];
export function validate(input){
  valid(input && Object.keys(input).every(k=>["county","parcel","project"].includes(k)));
  const {county,parcel,project}=input;
  valid(supportedCounties.some(x=>x.id===county) && typeof parcel==="string" && /^[a-zA-Z0-9][a-zA-Z0-9 .-]{2,49}$/.test(parcel) && /[0-9]/.test(parcel));
  valid(project && Object.hasOwn(Engine.PROJECT_TYPES,project.type));
  for (const [key,value] of Object.entries(project)){
    if(key==="type") continue;
    if(key==="scope_items")valid(Array.isArray(value)&&value.length<=12&&value.every(v=>typeof v==="string"&&Object.hasOwn(Quick.SCOPE_ITEMS,v)));
    else valid(projectNumbers.includes(key)&&Number.isSafeInteger(value)&&value>=0&&value<=100000000);
  }
}
const source = item => pick(item,"title url date excerpt fetched");
function projectFees(report,requirePriced=true) {
  const items=report.costs.items.map(i=>({
    ...pick(i,"fee label kind basis payee low high qty unit note confidence unpriced bucket level excluded"),
    source:source(i.source)
  }));
  if(requirePriced)valid(items.length && items.some(i=>!i.unpriced&&!i.excluded&&i.high>0));
  return {items,totals:pick(report.costs.totals,"base contingent by_kind")};
}
function projectAgencies(report){
  return {agencies:report.agencies.map(a=>pick(a,"id name role tier url level findings")),
    checklist:report.findings.map(f=>pick(f,"id title agency level basis jurisdiction work_stage research_date citations")),
    independentChecks:report.independent_checks.map(c=>pick(c,"id label status citations source_checked"))};
}
function projectSite(x){
  const {screening,grid}=x;
  const layers=Object.entries(screening.layers).map(([id,l])=>({id,...pick(l,"status truncated"),...pick(l.layer,"label publisher url caveat")}));
  valid(layers.some(l=>l.status!=="unknown"&&!l.truncated));
  return {layers, constraints:x.constraints.map(c=>pick(c,"label tier basis citation")),
    inventory:grid?{totals:grid.totals,quadrants:grid.quadrants, affected:grid.constraints.map(c=>pick(c,"label pct sqft"))}:null,
    caution:"Map inventory only. Unmapped areas and unread layers do not establish buildable area. Confirm boundaries, setbacks and buffers locally."};
}
export function projectResult(x,kind,input){
  valid(products.includes(kind)&&x.report?.findings?.length&&x.screening?.pack_id===input.county);
  const {report,screening,data,facts}=x;
  const full=kind==="full";
  const gaps=Report.sourceGaps(screening);
  const out={contract,kind,county:input.county,parcel:input.parcel,project:report.project,
    screenedAt:screening.screened_at, revision:data.meta.reference_revision||data.meta.shared_revision,
    jurisdiction:pick(facts.jurisdiction,"status county city"),coverage:x.coverage,
    unavailable:[...gaps.maps,...gaps.records].map(g=>pick(g,"label url")),unassessedScope:x.unassessed_scope||[],
    notice:"Early bid screening. No approved design or permission to build. Unknowns require verification. Excludes construction, unpriced work and any agency changes after the cited dates."};
  valid(out.revision && Number.isFinite(Date.parse(out.screenedAt)));
  if(kind==="fees")out.fees=projectFees(report);
  if(kind==="agencies"||full)out.routing=projectAgencies(report);
  if(kind==="site"||full)out.site=projectSite(x);
  if(full){
    // Unlike a standalone fee purchase, a full assessment may include quote-only schedules.
    out.fees=projectFees(report,false);
    out.findings=report.findings.map(f=>pick(f,"id title jurisdiction work_stage approved_revision agency authority_role level basis topic why confirm research_date citations"));
    out.sources=Object.fromEntries(Object.entries(data.citations).map(([id,c])=>[id,pick(c,"citation jurisdiction title url fetched excerpt verified source_currency")]));
    const safeFacts={...facts,parcel:{...facts.parcel,situs:undefined,account_no:undefined,key:input.parcel},permits:undefined};
    const memo=Report.memo(report,safeFacts,x.grid,screening,data,{agency:"Davapprove",title:"Parcel "+input.parcel});
    out.memo=memo.split("\n").filter(s=>!s.startsWith("- Tax account:")).join("\n");
  } else if(kind==="agencies"){
    out.sources=Object.fromEntries(Object.entries(data.citations).map(([id,c])=>[id,pick(c,"citation jurisdiction url fetched verified")]));
  }
  return out;
}
export async function deliver(kind,input){
  validate(input);
  valid(products.includes(kind));
  const x=await assess({...input,track:false},{source:"web",detailed:true,record:async()=>{}});
  const result=projectResult(x,kind,input);
  if(kind==="full")result.pdf=Buffer.from(await renderPdf(result,x.grid)).toString("base64");
  const content=JSON.stringify(result);
  valid(Buffer.byteLength(content)<900000);
  return content;
}
