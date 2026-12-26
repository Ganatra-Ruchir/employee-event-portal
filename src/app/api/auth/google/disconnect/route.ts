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
 const client=await sqlPool().connect();
 let removed;
 try{
  await client.query("BEGIN");
  removed=(await client.query("DELETE FROM google_mail_connection WHERE id='primary' RETURNING encrypted_refresh_token")).rows[0];
  await logAudit(client,admin,"google_mail.disconnect");
  await client.query("COMMIT");
 }catch(e){await client.query("ROLLBACK").catch(()=>{});console.error("Google disconnect failed",e);return NextResponse.json({error:"The connection could not be removed. Try again."},{status:503});}finally{client.release();}
 let revoked=false;
 // The saved access is already gone; also ask Google to cancel it.
 if(removed)try{revoked=(await fetch(googleUrl("revoke"),{method:"POST",body:new URLSearchParams({token:decryptToken(removed.encrypted_refresh_token)}),signal:AbortSignal.timeout(10000)})).ok;}catch{}
 return NextResponse.json({ok:true,message:revoked||!removed?"Google account disconnected.":"Disconnected here, but Google didn't confirm it. You can also remove access at myaccount.google.com/permissions."});
}
