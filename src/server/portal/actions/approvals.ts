/** Approving or rejecting signup requests. */
import {sqlPool, hashToken, logAudit} from "@/server/db/server";
import {error, text, denied} from "@/server/portal/responses";
import {requireAdmin} from "@/server/portal/access";
import {resolveCountry,resolveState} from "@/server/portal/default-location";
import {getSnapshot} from "@/server/portal/snapshot-response";
import type {ActionContext} from "@/server/portal/action-context";

export async function handleApprovalsAction({action,args,user}:ActionContext){
  const pool=sqlPool();
  if(action==="approveUser"||action==="rejectUser"){
    if(!requireAdmin(user))return denied();
    const id=text(args.userId,120),reference=text(args.reference,40).toUpperCase();
    const client=await pool.connect();
    try{
     await client.query("BEGIN");
     const target=(await client.query("SELECT id,email,role,organization_id,verified,status,approval_reference_hash,requested_invitation_id,approval_expires_at<=now() AS expired FROM users WHERE id=$1 FOR UPDATE",[id])).rows[0];
     if(!target||target.role!=="employee"||target.verified||!target.organization_id){await client.query("ROLLBACK");return error("No pending account request found",409);}
     if(action==="rejectUser"){
      await client.query("DELETE FROM users WHERE id=$1 AND verified=false",[id]);
      await logAudit(client,user,"user.request_rejected",id,target.organization_id);
     }else{
      if(target.status!=="active"||target.expired||!target.approval_reference_hash||args.identityConfirmed!==true||!/^[0-9A-F]{18}$/.test(reference)||hashToken(reference)!==target.approval_reference_hash){await client.query("ROLLBACK");return error("Confirm the requester’s identity and enter their matching request reference. Old requests must be rejected and resubmitted.",403);}
      const org=(await client.query("SELECT o.id FROM organizations o JOIN organization_domains d ON d.organization_id=o.id WHERE o.id=$1 AND o.status='active' AND d.domain=$2 FOR UPDATE OF o FOR SHARE OF d",[target.organization_id,target.email.split("@")[1]])).rows[0];
      if(!org){await client.query("ROLLBACK");return error("The company or work email domain is no longer active",409);}
      if(target.requested_invitation_id){
       const invite=(await client.query("SELECT id,manager_name,country_code FROM invitations WHERE id=$1 AND email=$2 AND organization_id=$3 AND accepted=false AND manager_name IS NOT NULL FOR UPDATE",[target.requested_invitation_id,target.email,target.organization_id])).rows[0];
       if(!invite){await client.query("ROLLBACK");return error("Manager invitation was revoked or changed. Reject this request and create a new invitation.",409);}
       if(process.env.PORTAL_V3_ENABLED==="true"){
        const country=await client.query("SELECT 1 FROM v3_countries WHERE organization_id=$1 AND code=$2 FOR SHARE",[target.organization_id,invite.country_code]);
        if(!country.rowCount){await client.query("ROLLBACK");return error("The assigned country no longer exists",409);}
        await client.query("INSERT INTO v3_memberships(user_id,organization_id,country_code,level) VALUES($1,$2,$3,'country_admin')",[id,target.organization_id,invite.country_code]);
       }
       await client.query("UPDATE users SET role='company_admin',full_name=$2,department='Management' WHERE id=$1",[id,invite.manager_name]);
       await client.query("UPDATE invitations SET accepted=true WHERE id=$1",[invite.id]);
      }else if(process.env.PORTAL_V3_ENABLED==="true"){
       const askedCountry=text(args.countryCode,2).toUpperCase(),askedState=text(args.stateId,120)||null,branch=text(args.branchId,120)||null;
       // An existing location must be named on purpose. Only a company with none gets a default one.
       if(!askedState&&(await client.query("SELECT 1 FROM v3_states WHERE organization_id=$1 LIMIT 1",[target.organization_id])).rowCount){await client.query("ROLLBACK");return error("Assign a country and state before approving an employee.",400);}
       const countryFound=await resolveCountry(client,target.organization_id,askedCountry);
       if("error" in countryFound){await client.query("ROLLBACK");return error(countryFound.error,askedCountry?403:400);}
       const country=countryFound.value,stateFound=await resolveState(client,target.organization_id,country,askedState);
       if("error" in stateFound){await client.query("ROLLBACK");return error(stateFound.error,askedState?403:400);}
       const state=stateFound.value;
       const location=await client.query("SELECT 1 FROM v3_states WHERE id=$1 AND organization_id=$2 AND country_code=$3 AND ($4::text IS NULL OR EXISTS(SELECT 1 FROM v3_branches b WHERE b.id=$4 AND b.state_id=$1 AND b.organization_id=$2 AND b.country_code=$3)) FOR SHARE",[state,target.organization_id,country,branch]);
       if(!location.rowCount){await client.query("ROLLBACK");return error("Choose a valid state and branch in this employee’s company.",403);}
       await client.query("INSERT INTO v3_memberships(user_id,organization_id,country_code,state_id,branch_id,level) VALUES($1,$2,$3,$4,$5,'employee')",[id,target.organization_id,country,state,branch]);
      }
      await client.query("UPDATE users SET verified=true,approval_reference_hash=NULL,requested_invitation_id=NULL,approval_expires_at=NULL,failed_attempts=0,locked_until=NULL WHERE id=$1",[id]);
      await logAudit(client,user,"user.request_approved",id,target.organization_id);
     }
     await client.query("COMMIT");
    }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
    return getSnapshot(user);
   }
  return null;
}
