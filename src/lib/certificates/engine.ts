import {PDFDocument} from "pdf-lib";
import sharp from "sharp";
import type {Background} from "./render";
export {renderCertificate} from "./render";
export type {Background} from "./render";
export async function prepareBackground(bytes:Uint8Array):Promise<Background>{
 if(bytes.length<16||bytes.length>2800000)throw Error("Upload a PNG, JPG or single-page PDF up to 2.8 MB.");
 const b=Buffer.from(bytes);
 if(b.subarray(0,5).toString()==="%PDF-"){
  const source=await PDFDocument.load(bytes,{updateMetadata:false});
  if(source.getPageCount()!==1||source.getPage(0).getRotation().angle!==0)throw Error("Use one flat, non-rotated PDF page.");
  const {width,height}=source.getPage(0).getCropBox();
  if(width<100||height<100||width>3000||height>3000)throw Error("PDF page size is outside the supported range.");
  // Embed only page drawing content in a new document; do not preserve original catalog, links or annotations.
  const clean=await PDFDocument.create(),p=source.getPage(0),box=p.getCropBox();
  const embedded=await clean.embedPage(p,{left:box.x,bottom:box.y,right:box.x+box.width,top:box.y+box.height});
  clean.addPage([width,height]).drawPage(embedded,{x:0,y:0,width,height});
  const safe=await clean.save();if(safe.length>3000000)throw Error("Processed PDF exceeds 3 MB.");
  return {bytes:safe,mime:"application/pdf"};
 }
 const png=b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),jpg=b[0]===255&&b[1]===216&&b[2]===255;
 if(!png&&!jpg)throw Error("Only PNG, JPG and PDF templates are supported.");
 const image=sharp(b,{limitInputPixels:16000000,failOn:"error"});
 const meta=await image.metadata();
 if(!meta.width||!meta.height||meta.width<300||meta.height<200)throw Error("Upload a higher-resolution certificate design.");
 const out=await image.rotate().resize({width:3508,height:3508,fit:"inside",withoutEnlargement:true}).flatten({background:"#ffffff"}).jpeg({quality:95}).toBuffer();
 if(out.length>3000000)throw Error("Processed image exceeds 3 MB.");
 return {bytes:out,mime:"image/jpeg"};
}
