import "server-only";
import {googleUrl} from "@/server/modules/speakers/config";
/**
 * What a failed request means for the email:
 * auth = the account must be reconnected; temporary = Gmail refused it for now, safe to retry;
 * permanent = Gmail refused it; uncertain = Gmail may have accepted it, so never retry automatically.
 */
export type GmailFailure="auth"|"temporary"|"permanent"|"uncertain";
export class GmailError extends Error {
 constructor(public kind:GmailFailure,message:string){super(message);}
}
export async function gmailAccessToken(refreshToken:string){
 const clientId=process.env.GOOGLE_CLIENT_ID,secret=process.env.GOOGLE_CLIENT_SECRET;
 if(!clientId||!secret)throw new GmailError("auth","Google sign-in keys are missing on the server");
 let r:Response;
 try{r=await fetch(googleUrl("token"),{method:"POST",body:new URLSearchParams({client_id:clientId,client_secret:secret,refresh_token:refreshToken,grant_type:"refresh_token"}),signal:AbortSignal.timeout(15000)});}
 catch{throw new GmailError("temporary","Google could not be reached");}
 const data=await r.json().catch(()=>null) as {access_token?:unknown;error?:unknown}|null;
 if(r.ok&&typeof data?.access_token==="string")return data.access_token;
 if(r.status===429||r.status>=500)throw new GmailError("temporary","Google is temporarily unavailable ("+r.status+")");
 throw new GmailError("auth",data?.error==="invalid_grant"?"Google access expired or was removed":data?.error==="invalid_client"?"Google rejected the portal's client ID or secret":"Google rejected the connection ("+r.status+")");
}
const wrap=(s:string)=>Buffer.from(s,"utf8").toString("base64").replace(/.{76}/g,"$&\r\n");
const word=(s:string)=>"=?UTF-8?B?"+Buffer.from(s.replace(/[\r\n]+/g," "),"utf8").toString("base64")+"?=";
/** Long headers must be split into encoded words of at most 75 characters. */
const header=(s:string)=>{const out:string[]=[];let part="";for(const c of s.replace(/[\r\n]+/g," ")){if(Buffer.byteLength(part+c)>42){out.push(word(part));part="";}part+=c;}out.push(word(part));return out.join("\r\n ");};
const address=(s:string)=>{if(!/^[^\s@<>",;:]+@[^\s@<>",;:]+\.[^\s@<>",;:]+$/.test(s))throw new GmailError("permanent","The email address is not valid");return s;};
export type OutgoingEmail={to:string;fromName:string;fromEmail?:string|null;replyTo?:string;subject:string;text:string;html:string;messageId:string};
export function buildMime(m:OutgoingEmail){
 const boundary="evs-"+m.messageId;
 return [
  ...(m.fromEmail?["From: "+header(m.fromName)+" <"+address(m.fromEmail)+">"]:[]),
  "To: "+address(m.to),...(m.replyTo?["Reply-To: "+address(m.replyTo)]:[]),"Subject: "+header(m.subject),
  "Message-ID: <"+m.messageId+"@employee-event-portal>","MIME-Version: 1.0",'Content-Type: multipart/alternative; boundary="'+boundary+'"',"",
  "--"+boundary,"Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",wrap(m.text),
  "--"+boundary,"Content-Type: text/html; charset=UTF-8","Content-Transfer-Encoding: base64","",wrap(m.html),"--"+boundary+"--",""
 ].join("\r\n");
}
export async function sendGmail(accessToken:string,message:OutgoingEmail){
 const raw=Buffer.from(buildMime(message)).toString("base64url");
 let r:Response;
 try{r=await fetch(googleUrl("send"),{method:"POST",headers:{Authorization:"Bearer "+accessToken,"Content-Type":"application/json"},body:JSON.stringify({raw}),signal:AbortSignal.timeout(20000)});}
 catch{throw new GmailError("uncertain","No reply from Gmail");}
 const data=await r.json().catch(()=>null) as {id?:unknown;error?:{errors?:{reason?:string}[];status?:string;details?:{reason?:string}[]}}|null;
 if(r.ok){if(typeof data?.id==="string")return data.id;throw new GmailError("uncertain","Gmail's reply could not be read");}
 const reason=[data?.error?.status,...(data?.error?.errors||[]).map(e=>e.reason),...(data?.error?.details||[]).map(e=>e.reason)].join(" ");
 if(r.status===401)throw new GmailError("auth","Gmail no longer accepts this connection");
 if(r.status===429||r.status===403&&/rateLimit|quota|dailyLimit/i.test(reason))throw new GmailError("temporary","Gmail's own sending limit was reached");
 if(r.status===403)throw new GmailError("auth",/accessNotConfigured|SERVICE_DISABLED/i.test(reason)?"The Gmail API is not switched on in Google Cloud":"Gmail sending permission is missing");
 if(r.status>=500)throw new GmailError("uncertain","Gmail had a problem ("+r.status+")");
 throw new GmailError("permanent","Gmail refused the message ("+r.status+")");
}
