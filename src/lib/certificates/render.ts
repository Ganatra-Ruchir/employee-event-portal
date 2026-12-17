import {PDFDocument,StandardFonts,rgb} from "pdf-lib";
import {fitName,validateNameField,type NameField} from "./certificate-config";
export type Background={bytes:Uint8Array;mime:"application/pdf"|"image/jpeg"};
export async function renderCertificate(background:Background,field:NameField,employeeName:string){
 const config=validateNameField(field),name=employeeName.trim();
 if(!name||name.length>160||/[\r\n\u0000-\u001f]/.test(name))throw Error("Invalid employee name");
 const doc=await PDFDocument.create();
 let width:number,height:number;
 if(background.mime==="application/pdf"){
  const source=await PDFDocument.load(background.bytes,{updateMetadata:false}),p=source.getPage(0);
  const box=p.getCropBox();width=box.width;height=box.height;
  const embedded=await doc.embedPage(p,{left:box.x,bottom:box.y,right:box.x+width,top:box.y+height});
  doc.addPage([width,height]).drawPage(embedded,{x:0,y:0,width,height});
 }else{
  const image=await doc.embedJpg(background.bytes);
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
