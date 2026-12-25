import {NextRequest,NextResponse} from "next/server";
import {googleMailAdmin} from "@/server/modules/speakers/google-auth";
import {googleUrl} from "@/server/modules/speakers/config";
import {decryptToken} from "@/server/modules/speakers/token-encryption";
import {logAudit,sqlPool} from "@/server/db/server";
import {sameOrigin} from "@/server/http";
export async function POST(req:NextRequest){
 if(!sameOrigin(req))return NextResponse.json({error:"Invalid request origin"},{status:403});
 const admin=await googleMailAdmin(req);
 if(!admin)return NextResponse.json({error:"Unauthorized"},{status:403});
 const removed=(await sqlPool().query("DELETE FROM google_mail_connection WHERE id='primary' RETURNING encrypted_refresh_token")).rows[0];
 let revoked=false;
 // The saved access is already gone; also ask Google to cancel it.
 if(removed)try{revoked=(await fetch(googleUrl("revoke"),{method:"POST",body:new URLSearchParams({token:decryptToken(removed.encrypted_refresh_token)}),signal:AbortSignal.timeout(10000)})).ok;}catch{}
 await logAudit(sqlPool(),admin,"google_mail.disconnect");
 return NextResponse.json({ok:true,message:revoked||!removed?"Google account disconnected.":"Disconnected here, but Google didn't confirm it. You can also remove access at myaccount.google.com/permissions."});
}
