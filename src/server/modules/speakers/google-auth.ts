import "server-only";
import type {NextRequest} from "next/server";
import {sqlPool} from "@/server/db/server";
import {trackingScope} from "@/server/modules/speakers/scope";
import {connectionId} from "@/server/modules/speakers/connections";
/** Only a company's handler, chosen by the website admin, may connect its mailbox. */
export async function googleMailAdmin(req:NextRequest){
 const scope=await trackingScope(req);
 if("error" in scope||scope.root||!scope.user.companyId||!await isHandler(scope.user.id,scope.user.companyId))return null;
 return {user:scope.user,organizationId:scope.user.companyId,connection:connectionId(scope.user.companyId)};
}
export const isHandler=async(userId:string,organizationId:string)=>Boolean((await sqlPool().query("SELECT 1 FROM organizations o JOIN users u ON u.id=o.mail_handler_id WHERE o.id=$1 AND u.id=$2 AND u.role='company_admin' AND u.organization_id=o.id",[organizationId,userId])).rowCount);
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
