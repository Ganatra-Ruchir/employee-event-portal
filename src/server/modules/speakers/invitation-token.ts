import {randomBytes,createHash} from "node:crypto";
export function hashInvitationToken(token:string){return createHash("sha256").update(token).digest("hex");}
export function createInvitationToken(){
 const token=randomBytes(32).toString("base64url");
 return {token,hash:hashInvitationToken(token)};
}
export function validInvitationToken(token:unknown):token is string{
 return typeof token==="string"&&/^[A-Za-z0-9_-]{43}$/.test(token);
}
