import {PDFDocument,StandardFonts,rgb} from "pdf-lib";
import {renderCertificate,type Background} from "./render";
import {defaultNameField,validateNameField,type NameField} from "./certificate-config";

type Template={id:string;background:Background;field:NameField};
const open=()=>new Promise<IDBDatabase>((resolve,reject)=>{
 const r=indexedDB.open("evs-preview-certificates-v1",1);
 r.onupgradeneeded=()=>r.result.createObjectStore("templates",{keyPath:"id"});
 r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error("Certificate storage unavailable"));
});
export async function getPreviewTemplate(id:string):Promise<Template|undefined>{
 const db=await open();
 try{const saved=await new Promise<Template|undefined>((resolve,reject)=>{const r=db.transaction("templates").objectStore("templates").get(id);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});if(saved)return saved;const match=/^(elixir|micron|microsoft)-event-(4|5|6)$/.exec(id);if(match)return {id,background:await createDemoCertificateBackground(id),field:defaultNameField};return undefined;}finally{db.close();}
}
export async function activatePreviewTemplate(id:string,background:Background,field:NameField){
 const db=await open();
 try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction("templates","readwrite");tx.objectStore("templates").add({id,background,field:validateNameField(field)});tx.oncomplete=()=>resolve();tx.onerror=()=>reject(Error("Unable to save template. It may already be active or browser storage is full."));tx.onabort=()=>reject(Error("Certificate template was not saved."));});}finally{db.close();}
}
export async function preparePreviewBackground(file:File):Promise<Background>{
 if(file.size<16||file.size>2800000)throw Error("Upload a PNG, JPG or single-page PDF up to 2.8 MB.");
 const bytes=new Uint8Array(await file.arrayBuffer());
 if(new TextDecoder().decode(bytes.slice(0,5))==="%PDF-"){
  const source=await PDFDocument.load(bytes,{updateMetadata:false});
  if(source.getPageCount()!==1||source.getPage(0).getRotation().angle!==0)throw Error("Use one flat, non-rotated PDF page.");
  const p=source.getPage(0),box=p.getCropBox(),{width,height}=box;
  if(width<100||height<100||width>3000||height>3000)throw Error("PDF page size is outside the supported range.");
  const clean=await PDFDocument.create(),embedded=await clean.embedPage(p,{left:box.x,bottom:box.y,right:box.x+width,top:box.y+height});
  clean.addPage([width,height]).drawPage(embedded,{x:0,y:0,width,height});
  const safe=await clean.save();if(safe.length>3000000)throw Error("Processed PDF exceeds 3 MB.");
  return {bytes:safe,mime:"application/pdf"};
 }
 const png=bytes.slice(0,8).every((b,i)=>b===[137,80,78,71,13,10,26,10][i]),jpg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 if(!png&&!jpg)throw Error("Only PNG, JPG and PDF templates are supported.");
 const image=await createImageBitmap(file);
 try{
  if(image.width<300||image.height<200||image.width*image.height>16000000)throw Error("Use a certificate image at least 300 × 200 pixels and no more than 16 megapixels.");
  const scale=Math.min(1,3508/Math.max(image.width,image.height)),canvas=document.createElement("canvas");
  canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);
  const ctx=canvas.getContext("2d");if(!ctx)throw Error("Image processing unavailable.");
  ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const output=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Unable to process image")),"image/jpeg",.95));
  if(output.size>3000000)throw Error("Processed image exceeds 3 MB.");
  return {bytes:new Uint8Array(await output.arrayBuffer()),mime:"image/jpeg"};
 }finally{image.close();}
}
export async function downloadPreviewCertificate(id:string,employeeName:string){
 const template=await getPreviewTemplate(id);if(!template)throw Error("The event organizer has not activated a certificate template.");
 const bytes=await renderCertificate(template.background,template.field,employeeName);
 const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:"application/pdf"}));
 const a=document.createElement("a");a.href=url;a.download="volunteer-certificate-"+id.replace(/[^a-zA-Z0-9_-]/g,"")+".pdf";a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}

/** Fictional blank design for the browser-only demo. Name is added by the common PDF renderer. */
export async function createDemoCertificateBackground(id:string):Promise<Background>{
 const doc=await PDFDocument.create(),page=doc.addPage([842,595]),font=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
 const green=rgb(.10,.30,.18),pink=rgb(.74,.10,.33),muted=rgb(.30,.34,.32);
 page.drawRectangle({x:0,y:0,width:842,height:595,color:rgb(.98,.99,.97)});
 page.drawRectangle({x:24,y:24,width:794,height:547,borderColor:green,borderWidth:2});
 page.drawRectangle({x:24,y:565,width:794,height:6,color:pink});
 const center=(value:string,y:number,size:number,f=font,color=green)=>page.drawText(value,{x:(842-f.widthOfTextAtSize(value,size))/2,y,size,font:f,color});
 const org=id.startsWith("elixir-")?"Elixir Foundation":id.startsWith("micron-")?"Micron":id.startsWith("microsoft-")?"Microsoft":"Employee Volunteer System";
 const event=({"4":"Community Health Awareness","5":"Library and Book Donation Drive","6":"Career Mentoring Workshop"} as Record<string,string>)[id.split("-").at(-1)||""];
 center(org,500,19,bold);center("CERTIFICATE OF PARTICIPATION",433,30,bold);
 center("This certificate is presented to",375,15,font,muted);
 page.drawLine({start:{x:150,y:260},end:{x:692,y:260},thickness:1,color:green});
 center(event?"For verified participation in "+event:"For verified participation in the volunteer activity",216,14,font,muted);
 center("Employee Volunteer System | DEMONSTRATION ONLY",74,11,bold,pink);
 doc.setTitle("Demo volunteer certificate");
 return {bytes:await doc.save(),mime:"application/pdf"};
}
