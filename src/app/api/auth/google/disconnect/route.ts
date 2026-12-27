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
 let removed,shared=false;
 try{
  await client.query("BEGIN");
  removed=(await client.query("DELETE FROM google_mail_connection WHERE id=$1 RETURNING encrypted_refresh_token,account_email",[admin.connection])).rows[0];
  // Google cancels an account's access everywhere at once, so leave it if this address still sends elsewhere.
  shared=Boolean(removed&&(await client.query("SELECT 1 FROM google_mail_connection WHERE account_email=$1",[removed.account_email])).rowCount);
  await logAudit(client,admin.user,"google_mail.disconnect",admin.connection);
  await client.query("COMMIT");
 }catch(e){await client.query("ROLLBACK").catch(()=>{});console.error("Google disconnect failed",e);return NextResponse.json({error:"The connection could not be removed. Try again."},{status:503});}finally{client.release();}
 let revoked=false;
 // The saved access is already gone; also ask Google to cancel it.
 if(removed&&!shared)try{revoked=(await fetch(googleUrl("revoke"),{method:"POST",body:new URLSearchParams({token:decryptToken(removed.encrypted_refresh_token)}),signal:AbortSignal.timeout(10000)})).ok;}catch{}
 return NextResponse.json({ok:true,message:revoked||shared||!removed?"Google account disconnected.":"Disconnected here, but Google didn't confirm it. You can also remove access at myaccount.google.com/permissions."});
}
