import {PDFDocument,StandardFonts,rgb} from "pdf-lib";
import sharp from "sharp";
import {fitName,validateNameField,type NameField} from "@/lib/certificates/certificate-config";
export type Background={bytes:Uint8Array;mime:"application/pdf"|"image/jpeg"};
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
export async function renderCertificate(background:Background,field:NameField,employeeName:string){
 const config=validateNameField(field),name=employeeName.trim();
 if(!name||name.length>160||/[\r\n\u0000-\u001f]/.test(name))throw Error("Invalid employee name");
 const doc=await PDFDocument.create();
 // pdf-lib misreads small images that share a larger memory block, so it gets its own copy.
 let width:number,height:number;
 if(background.mime==="application/pdf"){
  const source=await PDFDocument.load(background.bytes,{updateMetadata:false}),p=source.getPage(0);
  const box=p.getCropBox();width=box.width;height=box.height;
  const embedded=await doc.embedPage(p,{left:box.x,bottom:box.y,right:box.x+width,top:box.y+height});
  doc.addPage([width,height]).drawPage(embedded,{x:0,y:0,width,height});
 }else{
  const image=await doc.embedJpg(Uint8Array.from(background.bytes));
  const scale=Math.min(1,842/Math.max(image.width,image.height));
  width=image.width*scale;height=image.height*scale;
  doc.addPage([width,height]).drawImage(image,{x:0,y:0,width,height});
 }
 const font=await doc.embedFont(config.font==="serif"?StandardFonts.TimesRomanBold:StandardFonts.HelveticaBold);
 try{font.encodeText(name);}catch{throw Error("This first release supports Latin-script names only. Ask the manager for an alternative certificate for other scripts.");}
 const initial=width*config.size/100,maxWidth=width*config.width;
 const size=fitName(n=>font.widthOfTextAtSize(name,n),maxWidth,initial,Math.min(initial,width*.012));
 const tw=font.widthOfTextAtSize(name,size),anchor=width*config.x;
 const x=config.alignment==="left"?anchor:config.alignment==="right"?anchor-tw:anchor-tw/2;
 const y=height*(1-config.y)-size*.35;
 if(y<0||y+size>height)throw Error("Name text is outside the page. Adjust its position.");
 const hex=config.color;doc.getPage(0).drawText(name,{x,y,size,font,color:rgb(parseInt(hex.slice(1,3),16)/255,parseInt(hex.slice(3,5),16)/255,parseInt(hex.slice(5,7),16)/255)});
 doc.setTitle("Volunteer participation certificate");
 return doc.save();
}
