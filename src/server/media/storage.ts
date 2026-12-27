import "server-only";
import {randomUUID} from "node:crypto";
import {S3Client,PutObjectCommand,GetObjectCommand,DeleteObjectCommand,ListObjectsV2Command} from "@aws-sdk/client-s3";
import sharp from "sharp";
import type {PortalEvent,Speaker} from "@/lib/portal-model";

const BUCKET="event-media";
/** Images are served through /api/portal/media, which checks the viewer's session and organization.
 * Presigned storage links failed to load in browsers, so the browser never talks to object storage directly. */
const EVENT_KEY=/^organizations\/([A-Za-z0-9%._-]+)\/events\/([A-Za-z0-9%._-]+)\/(banner|speakers)\/[a-f0-9-]+\.(jpg|png|webp)$/;
const PROFILE_KEY=/^profiles\/([A-Za-z0-9_-]+)\/[a-f0-9-]+\.png$/;
function mediaUrl(key:string){return "/api/portal/media?key="+encodeURIComponent(key);}
/** Returns who may view a stored object: an organization's members, or a profile's owner and colleagues. */
export function mediaOwner(key:string):{kind:"organization";organizationId:string;eventId:string}|{kind:"profile";userId:string}|null{
 const event=EVENT_KEY.exec(key);
 if(event)return {kind:"organization",organizationId:decodeURIComponent(event[1]),eventId:decodeURIComponent(event[2])};
 const profile=PROFILE_KEY.exec(key);
 if(profile)return {kind:"profile",userId:profile[1]};
 return null;
}
export async function readMedia(key:string){
 const object=await s3().send(new GetObjectCommand({Bucket:BUCKET,Key:key}));
 if(!object.Body)throw new Error("Empty object");
 const bytes=await object.Body.transformToByteArray();
 const type=key.endsWith(".png")?"image/png":key.endsWith(".webp")?"image/webp":"image/jpeg";
 return {bytes,type};
}
let client:S3Client|undefined;
const storageConfigured=()=>Boolean(process.env.AWS_ACCESS_KEY_ID&&process.env.AWS_SECRET_ACCESS_KEY&&process.env.AWS_ENDPOINT_URL_S3&&process.env.AWS_REGION);
function s3(){
 if(!storageConfigured())throw Error("Neon private object storage is not configured");
 if(!client)client=new S3Client({
   region:process.env.AWS_REGION!,
   endpoint:process.env.AWS_ENDPOINT_URL_S3!,
   forcePathStyle:true,
   credentials:{accessKeyId:process.env.AWS_ACCESS_KEY_ID!,secretAccessKey:process.env.AWS_SECRET_ACCESS_KEY!}
 });
 return client;
}
const prefix="data:image/";
/** The upload itself is unusable (as opposed to storage being unavailable). */
export class MediaInputError extends Error{}
function parseImage(value:string){
 if(!value.startsWith(prefix))throw new MediaInputError("Expected an uploaded image");
 const match=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(value);
 if(!match)throw new MediaInputError("Only JPEG, PNG and WebP uploads are supported");
 const bytes=Buffer.from(match[2],"base64");
 if(!bytes.length||bytes.length>5_000_000)throw new MediaInputError("Image must be between 1 byte and 5 MB");
 const real=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?"png":bytes[0]===255&&bytes[1]===216&&bytes[2]===255?"jpeg":bytes.toString("latin1",0,4)==="RIFF"&&bytes.toString("latin1",8,12)==="WEBP"?"webp":null;
 if(real!==match[1])throw new MediaInputError("This file is not a valid image");
 const mime="image/"+match[1];
 const type=match[1]==="jpeg"?"jpg":match[1];
 return {bytes,mime,type};
}
async function writeImage(value:string,org:string,event:string,part:string){
 const img=parseImage(value);
 const key="organizations/"+encodeURIComponent(org)+"/events/"+encodeURIComponent(event)+"/"+part+"/"+randomUUID()+"."+img.type;
 await s3().send(new PutObjectCommand({Bucket:BUCKET,Key:key,Body:img.bytes,ContentType:img.mime,CacheControl:"private, max-age=3600"}));
 return key;
}
export async function storeEventImages(event:PortalEvent,previous?:PortalEvent):Promise<PortalEvent>{
 // Check every image before storing any, so a bad one doesn't leave the others behind.
 for(const image of [event.bannerDataUrl,...(event.speakers||[]).map(s=>s.photoDataUrl)])if(image?.startsWith(prefix))parseImage(image);
 const next={...event};
 // Never accept storage object keys from the client. Existing keys are taken from DB.
 next.bannerStorageKey=event.bannerDataUrl===""?undefined:previous?.bannerStorageKey;
 if(next.bannerDataUrl?.startsWith(prefix)){
  next.bannerStorageKey=await writeImage(next.bannerDataUrl,next.companyId,next.id,"banner");
 }
 delete next.bannerDataUrl;
 const before=new Map((previous?.speakers||[]).map(s=>[s.id,s]));
 next.speakers=await Promise.all((event.speakers||[]).map(async(sp):Promise<Speaker>=>{
  const prior=before.get(sp.id);
  const item={...sp,photoStorageKey:sp.photoDataUrl===""?undefined:prior?.photoStorageKey};
  if(sp.photoDataUrl?.startsWith(prefix)){
   item.photoStorageKey=await writeImage(sp.photoDataUrl!,next.companyId,next.id,"speakers");
  }
  delete item.photoDataUrl;
  return item;
 }));
 return next;
}
export async function hydrateEventImages(event:PortalEvent):Promise<PortalEvent>{
 const next={...event};
 if(next.bannerStorageKey)next.bannerDataUrl=mediaUrl(next.bannerStorageKey);
 next.speakers=(event.speakers||[]).map((s):Speaker=>{
  // Older events were saved before speaker text was trimmed.
  const sp={...s,name:(s.name||"").trim(),jobTitle:(s.jobTitle||"").trim(),company:(s.company||"").trim(),talkTitle:(s.talkTitle||"").trim()};
  if(sp.photoStorageKey)sp.photoDataUrl=mediaUrl(sp.photoStorageKey);
  return sp;
 });
 return next;
}

export async function checkMediaStorage(){
 if(!storageConfigured())return false;
 try{await s3().send(new ListObjectsV2Command({Bucket:BUCKET,Prefix:"_health/",MaxKeys:1}));return true;}catch{return false;}
}


// Only authenticated users may upload their own photo through /api/portal/avatar.
// Verify magic bytes and PNG dimensions; do not trust Content-Type or extension.
export async function uploadAvatarPng(userId:string,png:Buffer,oldKey?:string|null){
 if(png.length>Math.floor(2.5*1024*1024)||png.length<45)throw new Error("Processed PNG exceeds the 2.5 MB storage limit.");
 const signature=Buffer.from([137,80,78,71,13,10,26,10]);
 if(!png.subarray(0,8).equals(signature)||png.toString("ascii",12,16)!=="IHDR")throw new Error("Invalid PNG image");
 const width=png.readUInt32BE(16),height=png.readUInt32BE(20);
 if(width<16||height<16||width>2048||height>2048)throw new Error("PNG dimensions must be between 16 and 2048 pixels.");
 // Decode and re-encode: proves the whole file is an image and drops any hidden data or location metadata.
 let clean:Buffer;
 try{clean=await sharp(png,{limitInputPixels:2048*2048,failOn:"error"}).png().toBuffer();}catch{throw new Error("Invalid PNG image");}
 const key="profiles/"+encodeURIComponent(userId)+"/"+randomUUID()+".png";
 await s3().send(new PutObjectCommand({Bucket:BUCKET,Key:key,Body:clean,ContentType:"image/png",CacheControl:"private, max-age=3600"}));
 if(oldKey?.startsWith("profiles/"+encodeURIComponent(userId)+"/")){
  await s3().send(new DeleteObjectCommand({Bucket:BUCKET,Key:oldKey})).catch(()=>{});
 }
 return key;
}
export async function avatarSignedUrl(key:string|null|undefined){
 if(!key)return undefined;
 if(!PROFILE_KEY.test(key))return undefined;
 return mediaUrl(key);
}
export async function deleteAvatar(key:string|null|undefined){
 if(key?.startsWith("profiles/")){
  await s3().send(new DeleteObjectCommand({Bucket:BUCKET,Key:key}));
 }
}
