import "server-only";
import type {NextRequest} from "next/server";
import {trackingScope} from "@/server/modules/speakers/scope";
import {connectionId} from "@/server/modules/speakers/connections";
/** Who may connect a mailbox: the platform administrator for the portal, a country admin for their own company. */
export async function googleMailAdmin(req:NextRequest){
 const scope=await trackingScope(req);
 if("error" in scope||!scope.root&&scope.user.role!=="company_admin")return null;
 const organizationId=scope.root?null:scope.user.companyId;
 return {user:scope.user,organizationId,connection:connectionId(organizationId)};
}
/** The checked claims of an ID token received directly from Google, or null if any is wrong. */
export function googleClaims(token:unknown,clientId:string):{email:string;sub:string;name:string;nonce:string|null;hosted:boolean}|null{
 if(typeof token!=="string")return null;
 try{
  const c=JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8"));
  const issued=["https://accounts.google.com","accounts.google.com"].includes(c.iss);
  return issued&&c.aud===clientId&&c.exp*1000>Date.now()&&c.email_verified===true&&typeof c.email==="string"&&typeof c.sub==="string"&&c.sub
   ?{email:c.email.toLowerCase(),sub:c.sub,name:typeof c.name==="string"?c.name.slice(0,100):"",nonce:typeof c.nonce==="string"?c.nonce:null,hosted:typeof c.hd==="string"&&Boolean(c.hd)}:null;
 }catch{return null;}
}
