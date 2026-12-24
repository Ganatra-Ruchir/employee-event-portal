import type {NextRequest} from "next/server";

/** PostgreSQL text cannot hold NUL; reject it up front instead of failing with a server error. */
export function hasNullByte(value:unknown,depth=0):boolean{
 if(typeof value==="string")return value.includes("\u0000");
 if(!value||typeof value!=="object"||depth>12)return false;
 return Object.entries(value).some(([k,v])=>k.includes("\u0000")||hasNullByte(v,depth+1));
}

/** Return false for malformed or cross-origin browser requests without throwing. */
export function sameOrigin(req:NextRequest){
 const origin=req.headers.get("origin");
 // Browsers label cross-site requests even when they omit Origin (e.g. some form posts).
 if(!origin)return req.headers.get("sec-fetch-site")!=="cross-site";
 try{
  const url=new URL(origin);
  return (url.protocol==="https:"||url.protocol==="http:")&&url.host===req.headers.get("host");
 }catch{return false;}
}
