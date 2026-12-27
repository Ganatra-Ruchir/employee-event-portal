import {randomUUID} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {googleMailAdmin} from "@/server/modules/speakers/google-auth";
import {testAddress} from "@/server/modules/speakers/config";
import {record} from "@/server/modules/speakers/queue";
import {sqlPool} from "@/server/db/server";
import {takeRequestBudget} from "@/server/db/request-limit";
import {sameOrigin} from "@/server/http";
import {runEmailWorker} from "@/server/workers/email-worker";
export const maxDuration=60;
const fail=(error:string,status=409)=>NextResponse.json({error},{status});
/** Sends one real email through the same worker as every other email. */
export async function POST(req:NextRequest){
 if(!sameOrigin(req))return fail("Invalid request origin",403);
 const admin=await googleMailAdmin(req);
 if(!admin)return fail("Unauthorized",403);
 const db=sqlPool(),c=(await db.query("SELECT account_email FROM google_mail_connection WHERE id=$1",[admin.connection])).rows[0];
 if(!c)return fail("Connect a Google account first.");
 const to=testAddress(c.account_email);
 if(!to)return fail("Reconnect the Google account so the portal knows its address.");
 if(!await takeRequestBudget("google-test:"+admin.user.id,5,600))return fail("You've sent several tests. Try again in 10 minutes.",429);
 const id=randomUUID();
 const client=await db.connect();
 try{
  await client.query("BEGIN");
  await client.query("INSERT INTO speaker_email_jobs(id,recipient_email,dedupe_key,kind,priority,connection_id) VALUES($1,$2,$3,'test',0,$4)",[id,to,"test:"+id,admin.connection]);
  await record(client,"queued",{jobId:id,actorId:admin.user.id},"Test email");
  await client.query("COMMIT");
 }catch(e){await client.query("ROLLBACK").catch(()=>{});console.error("Test email queue error",e);return fail("The test could not be queued.",503);}finally{client.release();}
 try{
  const result=await runEmailWorker({jobId:id,max:1,testOnly:true}),job=(await db.query("SELECT status,last_error FROM speaker_email_jobs WHERE id=$1",[id])).rows[0];
  if(job?.status==="sent")return NextResponse.json({ok:true,message:"Gmail accepted a test email to "+to+". Check that inbox."});
  if(job?.status==="uncertain"||job?.status==="sending")return fail("Gmail did not confirm delivery. Check the inbox before trying again.");
  return fail(result.stopped==="daily_limit"?"Today's email limit is used up.":job?.last_error||(result.stopped==="reconnect"?"Google access expired or was removed. Reconnect the account.":"Google could not be reached. Try again shortly."));
 }catch(e){console.error("Test email worker error",e);return fail("The test could not be confirmed. Check the inbox before trying again.",503);}
 finally{
  // Only an explicit test request may claim these jobs. A failed test must not arrive later.
  await db.query("WITH changed AS (UPDATE speaker_email_jobs SET status='superseded',last_error='Test ended without sending' WHERE id=$1 AND status='queued' RETURNING id) INSERT INTO speaker_email_history(job_id,action,detail) SELECT id,'superseded','Test ended without sending' FROM changed",[id]).catch(e=>console.error("Test cleanup error",e));
 }
}
