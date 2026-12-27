/** Creating, editing, suspending and resetting accounts. */
import {randomUUID} from "node:crypto";
import {resolveCountry,resolveState,firstPassword} from "@/server/portal/default-location";
import {validWorkEmail, normalizeWorkEmail, validDisplayName, validPhone} from "@/lib/people/location-validation";
import {sqlPool, passwordHash, makeToken, snapshot, logAudit} from "@/server/db/server";
import {isPersonalDomain} from "@/lib/portal-model";
import {error, ok, text, denied} from "@/server/portal/responses";
import {requireAdmin, requireCompanyAdmin} from "@/server/portal/access";
import {getSnapshot} from "@/server/portal/snapshot-response";
import type {ActionContext} from "@/server/portal/action-context";

export async function handleAccountsAction({action,args,user}:ActionContext){
  const pool=sqlPool();
  if(action==="rootAccountUpdate"){
   if(!requireAdmin(user))return denied();
   const id=text(args.userId,120),name=typeof args.fullName==="string"?args.fullName.trim():"",email=normalizeWorkEmail(args.email),department=typeof args.department==="string"?args.department.trim():"",jobTitle=typeof args.jobTitle==="string"?args.jobTitle.trim():"",phone=typeof args.phone==="string"?args.phone.trim():"";
   if(!validDisplayName(name)||!validWorkEmail(email)||department.length>100||jobTitle.length>100||phone.length>25)return error("Check name, work email, department, job title and phone");
   const client=await pool.connect();try{
    await client.query("BEGIN");
    const target=(await client.query("SELECT id,organization_id,email,role,verified,phone FROM users WHERE id=$1 FOR UPDATE",[id])).rows[0];
    if(!target||!target.verified||target.role==="platform_admin"||!target.organization_id){await client.query("ROLLBACK");return denied();}
    // An old number saved under earlier rules must not block other changes.
    if(phone&&phone!==target.phone&&!validPhone(phone)){await client.query("ROLLBACK");return error("Enter a valid phone number");}
    if(email!==target.email&&!(await client.query("SELECT 1 FROM organization_domains WHERE organization_id=$1 AND domain=$2",[target.organization_id,email.split("@")[1]])).rowCount){await client.query("ROLLBACK");return error("Use an approved company email domain",403);}
    await client.query("UPDATE users SET full_name=$1,email=$2,department=$3,job_title=$4,phone=$5 WHERE id=$6",[name,email,department,jobTitle,phone,id]);
    if(email!==target.email)await client.query("DELETE FROM sessions WHERE user_id=$1",[id]);
    await logAudit(client,user,"root.account_update",id,target.organization_id);await client.query("COMMIT");
   }catch(e){await client.query("ROLLBACK");if((e as {code?:string}).code==="23505")return error("Another account already uses this email",409);throw e;}finally{client.release();}
   return getSnapshot(user);
  }
  if(action==="editEmployee"||action==="changeEmployeeStatus"){
   if(process.env.PORTAL_V3_ENABLED==="true")return error("Manage employee profiles and status through scoped People in V3.",409);
   if(user.role!=="company_admin"||!user.companyId)return denied();
   const id=text(args.userId,120);
   const db=sqlPool(),client=await db.connect();
   try{
    await client.query("BEGIN");
    const found=await client.query("SELECT id,role,email,status FROM users WHERE id=$1 AND organization_id=$2 FOR UPDATE",[id,user.companyId]);
    const target=found.rows[0];
    if(!target||target.role!=="employee"){await client.query("ROLLBACK");return denied();}
    if(action==="changeEmployeeStatus"){
     const next=args.status;if(next!=="active"&&next!=="suspended"){await client.query("ROLLBACK");return error("Choose active or suspended status");}
     await client.query("UPDATE users SET status=$1 WHERE id=$2",[next,id]);
     if(next==="suspended")await client.query("DELETE FROM sessions WHERE user_id=$1",[id]);
     await logAudit(client,user,"employee.status",id,user.companyId);
     await client.query("COMMIT");
     return getSnapshot(user);
    }
    const fullName=text(args.fullName,100),department=text(args.department,100),jobTitle=text(args.jobTitle,100),phone=text(args.phone,25);
    const email=text(args.email,255).toLowerCase();
    if(fullName.length<2||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||phone&&!/^[+0-9()\s-]{7,25}$/.test(phone)){
     await client.query("ROLLBACK");return error("Check employee name, work email, and contact number");
    }
    if(email!==target.email){
     const valid=await client.query("SELECT 1 FROM organization_domains WHERE organization_id=$1 AND domain=$2",[user.companyId,email.split("@")[1]]);
     if(!valid.rowCount){await client.query("ROLLBACK");return error("Work email must use an approved company domain",403);}
     const duplicate=await client.query("SELECT 1 FROM users WHERE email=$1 AND id<>$2",[email,id]);
     if(duplicate.rowCount){await client.query("ROLLBACK");return error("Another account already uses this email",409);}
    }
    await client.query("UPDATE users SET full_name=$1,email=$2,department=$3,job_title=$4,phone=$5 WHERE id=$6",[fullName,email,department,jobTitle,phone,id]);
    if(email!==target.email)await client.query("DELETE FROM sessions WHERE user_id=$1",[id]);
    await logAudit(client,user,"employee.details_updated",id,user.companyId);
    await client.query("COMMIT");
    return getSnapshot(user);
   }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
  }
  if(action==="createEmployee"){
   if(user.role!=="company_admin"||!user.companyId)return denied();
   if(process.env.PORTAL_V3_ENABLED==="true")return error("Use scoped People → Create employee after country assignment. Unscoped employee accounts are disabled in V3.",409);
   const name=text(args.name,100),email=text(args.email,255).toLowerCase(),department=text(args.department,100);
   if(name.length<2||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return error("Enter an employee name and valid company email");
   const domain=email.split("@")[1];
   if(isPersonalDomain(domain))return error("Use the employee's company email address, not a personal mailbox",403);
   const owned=await pool.query("SELECT 1 FROM organization_domains d JOIN organizations o ON o.id=d.organization_id WHERE d.organization_id=$1 AND d.domain=$2 AND o.status='active'",[user.companyId,domain]);
   if(!owned.rowCount)return error("Employee email must use an approved domain of your company",403);
   const id=randomUUID();
   // Generated credentials are shown to the manager once, never logged or emailed.
   // Privileged organization admins may provision employees directly; enforce password rotation at first login.
   const initialPassword=makeToken().slice(0,22);
   const client=await pool.connect();
   try{
    await client.query("BEGIN");
    const inserted=await client.query("INSERT INTO users(id,full_name,email,password_hash,department,role,organization_id,verified,status,must_change_password) VALUES($1,$2,$3,$4,$5,'employee',$6,true,'active',true) ON CONFLICT(email) DO NOTHING RETURNING id",[id,name,email,await passwordHash(initialPassword),department,user.companyId]);
    if(!inserted.rowCount){await client.query("ROLLBACK");return error("This email already has an employee account",409);}
    await logAudit(client,user,"employee.provisioned",id,user.companyId);
    await client.query("COMMIT");
   }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
   // Login uses company email and temporary password. The employee must rotate it at first sign-in.
   return ok({success:true,email,employeeId:"EMP-"+id.slice(0,8).toUpperCase(),temporaryPassword:initialPassword,data:await snapshot(user)});
  }
  if(action==="resetPassword"){
   if(process.env.PORTAL_V3_ENABLED==="true"&&user.role!=="platform_admin")return error("Reset employee passwords from scoped People in V3.",409);
   // There is no email service, so "forgot password" is handled by an administrator:
   // company admins reset their own employees, platform admins reset anyone except other platform admins.
   const id=text(args.userId,120);
   const target=(await pool.query("SELECT id,email,role,organization_id,status,verified FROM users WHERE id=$1",[id])).rows[0];
   const allowed=target&&target.id!==user.id&&target.role!=="platform_admin"&&target.verified===true&&target.status==="active"&&
    (requireAdmin(user)||(user.role==="company_admin"&&target.role==="employee"&&target.organization_id===user.companyId));
   if(!allowed)return denied();
   const temporaryPassword=makeToken().slice(0,22);
   const client=await pool.connect();
   try{
    await client.query("BEGIN");
    await client.query("UPDATE users SET password_hash=$1,must_change_password=true,failed_attempts=0,locked_until=NULL"+(process.env.PORTAL_V3_ENABLED==="true"?",v3_temporary_password_expires_at=now()+interval '24 hours'":"")+" WHERE id=$2",[await passwordHash(temporaryPassword),id]);
    await client.query("DELETE FROM sessions WHERE user_id=$1",[id]);
    await logAudit(client,user,"user.password_reset",id,target.organization_id);
    await client.query("COMMIT");
   }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
   // Shown to the administrator once, never logged or stored in plain text.
   return ok({success:true,email:target.email,temporaryPassword,data:await snapshot(user)});
  }
  if(action==="provisionAccount"){
   if(!requireAdmin(user))return denied();
   const email=normalizeWorkEmail(args.email),name=text(args.name,100),requestedOrg=text(args.companyId,120),requestedCountry=text(args.countryCode,2).toUpperCase(),requestedState=text(args.stateId,120)||null,branch=text(args.branchId,120)||null,level=args.level,google=args.googleOnly===true;
   if(!validWorkEmail(email)||!validDisplayName(name)||!["country_admin","state_admin","employee"].includes(String(level))||level==="state_admin"&&branch||(level==="country_admin"&&(requestedState||branch))||branch&&!requestedState)return error("Enter a name and a valid work email");
   if(process.env.PORTAL_V3_ENABLED!=="true")return error("Hierarchy must be enabled",409);
   if(google&&!requestedOrg)return error("Choose a company");
   // With Google there is no password to share: the stored one is random and nobody ever sees it.
   const first=google?{value:makeToken()}:firstPassword(args.password,()=>makeToken().slice(0,24));
   if("error" in first)return error(first.error);
   const id=randomUUID(),temporaryPassword=first.value,hash=await passwordHash(temporaryPassword),client=await pool.connect();
   try{
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1)::bigint)",[email]);
    // Locks the company, so default locations are created only once.
    // Google proves who owns the address, so only password accounts must use the company's own domain.
    const company=(google?await client.query("SELECT id FROM organizations WHERE id=$1 AND status='active' FOR UPDATE",[requestedOrg]):await client.query("SELECT o.id FROM organization_domains d JOIN organizations o ON o.id=d.organization_id WHERE d.domain=$1 AND o.status='active' AND ($2='' OR o.id=$2) FOR UPDATE OF o",[email.split("@")[1],requestedOrg])).rows[0];
    if(!company){await client.query("ROLLBACK");return error(google?"That company is not active":"No active company uses this email domain",403);}
    const org=String(company.id),countryResult=await resolveCountry(client,org,requestedCountry);
    if("error" in countryResult){await client.query("ROLLBACK");return error(countryResult.error,requestedCountry?403:400);}
    const country=countryResult.value,stateResult=level!=="country_admin"?await resolveState(client,org,country,requestedState):null;
    if(stateResult&&"error" in stateResult){await client.query("ROLLBACK");return error(stateResult.error,requestedState?403:400);}
    const state=stateResult?stateResult.value:null;
    if(branch&&!(await client.query("SELECT 1 FROM v3_branches WHERE id=$1 AND state_id=$2 AND organization_id=$3",[branch,state,org])).rowCount){await client.query("ROLLBACK");return error("Invalid branch",403);}
    const created=await client.query("INSERT INTO users(id,full_name,email,password_hash,department,role,organization_id,verified,status,must_change_password,v3_temporary_password_expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,true,'active',NOT $8::boolean,CASE WHEN $8::boolean THEN NULL ELSE now()+interval '24 hours' END) ON CONFLICT(email) DO NOTHING RETURNING id",[id,name,email,hash,level==="country_admin"?"Management":text(args.department,100),level==="country_admin"?"company_admin":"employee",org,google]);
    if(!created.rowCount){await client.query("ROLLBACK");return error("Account or pending request already exists. Review it in Companies.",409);}
    await client.query("INSERT INTO v3_memberships(user_id,organization_id,country_code,state_id,branch_id,level) VALUES($1,$2,$3,$4,$5,$6)",[id,org,country,state,branch,level]);
    await client.query("UPDATE invitations SET accepted=true WHERE email=$1 AND organization_id=$2 AND NOT accepted",[email,org]);
    // A company's first manager becomes its handler. The website admin can choose another in Tracking.
    if(level==="country_admin")await client.query("UPDATE organizations SET mail_handler_id=$2 WHERE id=$1 AND mail_handler_id IS NULL",[org,id]);
    await client.query("UPDATE access_requests SET status='approved',reviewed_by=$2,reviewed_at=now() WHERE email=$1",[email,user.id]);
    await logAudit(client,user,"account.provisioned",id,org);
    await client.query("COMMIT");
   }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
   return ok(google?{success:true,email,googleOnly:true,data:await snapshot(user)}:{success:true,email,temporaryPassword,expiresIn:"24 hours",data:await snapshot(user)});
  }
   if(action==="grantCompanyAdmin"){
   if(process.env.PORTAL_V3_ENABLED==="true")return error("Use the V3 country hierarchy to assign managers.",409);
   if(!requireAdmin(user))return denied();
   const id=text(args.userId,120);
   const client=await pool.connect();
   try{
    await client.query("BEGIN");
    const target=await client.query("SELECT id,email,organization_id,role,verified,status FROM users WHERE id=$1 FOR UPDATE",[id]);
    const person=target.rows[0];
    if(!person||person.role!=="employee"||person.verified!==true||person.status!=="active"||!person.organization_id){await client.query("ROLLBACK");return denied();}
    const invite=await client.query("SELECT id FROM invitations WHERE email=$1 AND organization_id=$2 AND accepted=false FOR UPDATE",[person.email,person.organization_id]);
    if(!invite.rowCount){await client.query("ROLLBACK");return error("An approved pending company-admin invitation is required",409);}
    await client.query("UPDATE users SET role='company_admin' WHERE id=$1",[id]);
    await client.query("UPDATE invitations SET accepted=true WHERE id=$1",[invite.rows[0].id]);
    await logAudit(client,user,"membership.grant_company_admin",id,person.organization_id);
    await client.query("COMMIT");
   }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
   return getSnapshot(user);
  }
  if(action==="role"){
   if(process.env.PORTAL_V3_ENABLED==="true")return error("Role promotions require platform administrator approval and V3 hierarchy assignment.",403);
   const id=text(args.userId,120);
   const person=await pool.query("SELECT id,role,organization_id,status,verified FROM users WHERE id=$1",[id]);
   const target=person.rows[0];
   if(!target||!requireCompanyAdmin(user,target.organization_id)||target.id===user.id||target.status!=="active"||!target.verified||target.role==="platform_admin")return denied();
   await pool.query("UPDATE users SET role=CASE WHEN role='employee' THEN 'company_admin' ELSE 'employee' END WHERE id=$1",[id]);
   await logAudit(pool,user,"membership.role",id,target.organization_id);
   return getSnapshot(user);
  }
   if(action==="userStatus"){
    if(!requireAdmin(user))return denied();
    const id=text(args.userId,120),status=args.status;
    if(status!=="active"&&status!=="suspended")return error("Choose active or suspended status");
    const client=await pool.connect();
    try{await client.query("BEGIN");const target=(await client.query("SELECT id,role,organization_id,verified FROM users WHERE id=$1 FOR UPDATE",[id])).rows[0];
     if(!target||target.role==="platform_admin"||!target.verified){await client.query("ROLLBACK");return denied();}
     await client.query("UPDATE users SET status=$1 WHERE id=$2",[status,id]);if(status==="suspended")await client.query("DELETE FROM sessions WHERE user_id=$1",[id]);await logAudit(client,user,"user.status",id,target.organization_id);await client.query("COMMIT");
    }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
    return getSnapshot(user);
   }
  return null;
}
