import {PDFDocument,StandardFonts,rgb,PDFName,PDFString} from "pdf-lib";
const ink=rgb(.07,.18,.2), muted=rgb(.28,.37,.39), accent=rgb(.01,.39,.35), pale=rgb(.9,.96,.94), warn=rgb(.64,.26,.06);
const safe=v=>String(v??"").normalize("NFKC").replace(/[‐‑–—]/g,"-").replace(/[^\x20-\x7e\xa0-\xff‘’“”•]/g," ").replace(/\s+/g," ").trim();
const usd=n=>Number(n).toLocaleString("en-US",{style:"currency",currency:"USD"});
const range=c=>c.unpriced?"Quote required":c.excluded?"Excluded":usd(c.low)+(c.low===c.high?"":" to "+usd(c.high));
export async function renderPdf(r,grid){
 const doc=await PDFDocument.create(), regular=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
 doc.setTitle("Davapprove | "+r.project.label+" | "+r.parcel);doc.setAuthor("Davapprove");
 let page,y,section;
 function next(title=section){
  section=title;page=doc.addPage([612,792]);
  page.drawRectangle({x:0,y:734,width:612,height:58,color:ink});
  page.drawText("Davapprove",{font:bold,size:19,x:46,y:756,color:rgb(1,1,1)});
  page.drawText(safe(section.toUpperCase()),{font:bold,size:10,x:302,y:759,color:pale});
  page.drawLine({start:{x:46,y:48},end:{x:565,y:48},thickness:.6,color:accent});
  page.drawText(safe(r.county+"   /   "+r.parcel+"   /   Screening only   /   "+r.screenedAt.slice(0,10)),{x:46,y:30,font:regular,size:8,color:muted});
  page.drawText(String(doc.getPageCount()).padStart(2,"0"),{x:548,y:30,font:bold,size:10,color:ink});y=705;
 }
 function room(n){if(y-n<56)next()}
 function line(value,size=10,font=regular,color=ink,url){
  let s=safe(value);if(!s)return;
  while(s){
   let stop=Math.min(s.length,Math.floor(1150/size));
   while(stop>1&&font.widthOfTextAtSize(s.slice(0,stop),size)>516)stop--;
   let last=s.lastIndexOf(" ",stop);
   if(stop<s.length&&last>stop*.5)stop=last;
   room(size*1.45);const text=s.slice(0,stop);s=s.slice(stop).trimStart();
   page.drawText(text,{x:46,y,font,size,color});
   if(typeof url==="string"&&/^https:\/\//.test(url)){
     const link=doc.context.obj({Type:"Annot",Subtype:"Link",Rect:[46,y-3,46+font.widthOfTextAtSize(text,size),y+size],Border:[0,0,0],A:{Type:"Action",S:PDFName.of("URI"),URI:PDFString.of(encodeURI(url).replaceAll("(","%28").replaceAll(")","%29"))}});
     page.node.addAnnot(doc.context.register(link));
   }
   y-=size*1.42;
  }y-=3;
 }
 const title=t=>{room(56);line(t,15,bold,ink)};
 const label=t=>line(t,9,bold,accent);
 const gap=()=>{y-=11};
 next("01    /    Project brief");
 line("Permitting assessment",25,bold);line(r.project.label,15,bold,accent);
 line([r.jurisdiction.city||r.jurisdiction.county||"Washington",r.county.toUpperCase(),"Parcel "+r.parcel].join("   /   "),11);
 line("Screened "+r.screenedAt+"   /   Reference "+r.revision,9,regular,muted);gap();
 const totals=r.fees.totals;
 for(const [name,c] of [["BASE ALLOWANCES",totals.base],["ADDITIONAL CONTINGENCIES",totals.contingent]]){
   page.drawRectangle({x:45,y:y-39,width:520,height:54,color:pale});
   page.drawText(name,{x:58,y:y-5,font:bold,size:9,color:accent});page.drawText(range(c),{x:58,y:y-27,font:bold,size:17,color:ink});y-=68;
 }
 line(r.notice,10,bold,warn);gap();
 title("Scope assumptions");
 for(const [k,v] of Object.entries(r.project).filter(([k,v])=>!["label","type"].includes(k)&&v!=null&&v!==""&&(!Array.isArray(v)||v.length)))line(k.replaceAll("_"," ").replace(/^./,m=>m.toUpperCase())+"   /   "+(typeof v==="boolean"?(v?"Yes":"No"):v),9);
 gap();label("SOURCE COVERAGE   /   "+r.coverage.toUpperCase());
 for(const item of r.unavailable)line("Unresolved: "+item.label,10,bold,warn,item.url);
 for(const item of r.unassessedScope)line("Unassessed scope: "+(item.label||item),10,bold,warn);
 next("02    /    Fees and allowances");
 for(const c of r.fees.items){
  room(88);label(c.bucket.toUpperCase()+"    /    "+c.kind.replaceAll("_"," ")+"    /    "+c.basis);
  line(c.label+"   |   "+range(c),12,bold);line([c.payee,c.confidence,c.note].filter(Boolean).join(" - "));
  line([c.source.title,c.source.date,c.source.url].filter(Boolean).join("   /   ")||"Confirm pricing directly with provider.",8,regular,accent,c.source.url);gap();
 }
 next("03    /    Agencies and findings");
 const index=new Map(Object.keys(r.sources).map((id,i)=>[id,i+1]));
 const refs=a=>(a||[]).map(id=>"["+index.get(id)+"]").join(" ");
 for(const agency of r.routing.agencies){room(50);line(agency.name,12,bold,accent,agency.url);line([agency.level,agency.role].filter(Boolean).join("   /   "));}
 gap();for(const f of r.findings){room(82);label([f.level,f.basis,f.jurisdiction,f.work_stage,f.research_date].filter(Boolean).join("   /   "));title(f.title+" "+refs(f.citations));line(f.why);line(f.confirm,10,bold,warn);gap();}
 title("Independent checks");for(const c of r.routing.independentChecks)line(c.label+"   /   "+c.status.replaceAll("_"," ")+" "+refs(c.citations));
 next("04    /    Site constraints");title("Parcel inventory");line(r.site.caution,10,bold,warn);
 const cells=grid?.cells||[];
 if(cells.length&&cells.length<60000){
  const xx=cells.map(c=>c.x), yy=cells.map(c=>c.y),left=Math.min(...xx),bottom=Math.min(...yy),step=grid.step_ft;
  const w=Math.max(...xx)-left+step,h=Math.max(...yy)-bottom+step,k=Math.min(490/w,216/h);
  const palette={core:rgb(.71,.16,.14),buffer:rgb(.95,.57,.12),review:rgb(.46,.28,.66),clear:rgb(.63,.75,.72)};
  y-=230;
  for(const c of cells)page.drawRectangle({x:306-w*k/2+(c.x-left)*k,y:y+(c.y-bottom)*k,width:k*step+.04,height:k*step+.04,color:palette[c.cls]||muted});
  y-=18;line("Red: feature   /   Orange: buffer   /   Purple: review   /   Gray-green: no mapped overlap",9);
 }
 for(const l of r.site.layers){room(30);line((l.label||l.id)+"    /    "+l.status.replaceAll("_"," ")+(l.truncated?" (incomplete)":""),10,bold,l.status==="unknown"?warn:ink,l.url);line(l.caveat,9,regular,muted);}
 next("05    /    Sources and code excerpts");
 for(const [id,c] of Object.entries(r.sources)){room(83);label("["+index.get(id)+"]   "+c.jurisdiction+"   /   Checked "+c.fetched+"   /   "+(c.verified?"Source matched":"Verify current text"));line([c.citation,c.title].filter(Boolean).join("   "),11,bold);line(c.excerpt,9);line(c.url,8,regular,accent,c.url);gap();}
 return doc.save({objectsPerTick:Infinity});
}
