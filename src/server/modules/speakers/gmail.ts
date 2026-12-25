import "server-only";
export class GmailError extends Error {
 constructor(public status:number,public uncertain:boolean){super("Gmail request failed: "+status);}
}
export async function gmailAccessToken(refreshToken:string){
 const clientId=process.env.GOOGLE_CLIENT_ID,secret=process.env.GOOGLE_CLIENT_SECRET;
 if(!clientId||!secret||!refreshToken)throw Error("Gmail connection is not configured");
 const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({client_id:clientId,client_secret:secret,refresh_token:refreshToken,grant_type:"refresh_token"}),signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw new GmailError(r.status,false);
 const data=await r.json();if(typeof data.access_token!=="string")throw Error("Invalid token response");
 return data.access_token as string;
}
export async function sendGmail(accessToken:string,to:string,subject:string,body:string,messageId:string){
 if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(to)||/[\r\n]/.test(to)||!/^[a-zA-Z0-9-]+$/.test(messageId))throw Error("Invalid email headers");
 const encodedSubject=Buffer.from(subject,"utf8").toString("base64");
 const raw=Buffer.from(["To: "+to,"Subject: =?UTF-8?B?"+encodedSubject+"?=","Message-ID: <"+messageId+"@portal.invalid>","MIME-Version: 1.0","Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",Buffer.from(body,"utf8").toString("base64")].join("\r\n")).toString("base64url");
 let r:Response;
 try{r=await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send",{method:"POST",headers:{Authorization:"Bearer "+accessToken,"Content-Type":"application/json"},body:JSON.stringify({raw}),signal:AbortSignal.timeout(20000)});}catch{throw new GmailError(0,true);}
 if(!r.ok)throw new GmailError(r.status,r.status>=500);
 const data=await r.json();if(typeof data.id!=="string")throw new GmailError(0,true);
 return data.id as string;
}
