import {NextRequest,NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {databaseEnabled,getSessionWithMembership,sqlPool,passwordHash,makeToken,logAudit} from "@/server/db/server";
import {normalizeLocationName,validLocationName,validWorkEmail,normalizeWorkEmail,validDisplayName,validPhone} from "@/lib/people/location-validation";
import {validateBulkEmployees} from "@/lib/people/bulk-employees";
import {certificateEligibilitySql} from "@/server/db/certificate-eligibility";
import {sameOrigin,hasNullByte} from "@/server/http";
import {resolveState,firstPassword} from "@/server/portal/default-location";
import {validWalkInEmployeeId,validWalkInPhone} from "@/lib/events/attendance-validation";
import {canAssign,canManageScope,type V3Actor,type V3Membership,type V3Scope} from "@/lib/access/v3-permissions";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store"}});
const fail=(error:string,status=400)=>reply({error},status);
const txt=(v:unknown,n=160)=>typeof v==="string"?v.trim().slice(0,n):"";
async function context(req:NextRequest){
 if(process.env.PORTAL_V3_ENABLED!=="true"||!databaseEnabled())return null;
 const session=await getSessionWithMembership(req.cookies.get("elixir_session")?.value);
 const user=session?.user;
 if(!user||!user.verified||user.mustChangePassword)return null;
 const db=sqlPool();
 const membership=session?.membership as V3Membership|null;
 const actor:V3Actor=user.role==="platform_admin"?{level:"root",scope:null}:
  {level:membership?.level==="country_admin"&&user.role==="company_admin"?"country_admin":membership?.level==="state_admin"&&user.role==="employee"?"state_admin":"employee",scope:membership||null};
 return {user,actor,db};
}
export async function GET(req:NextRequest){
 try{
  const c=await context(req);if(!c)return fail("V3 is not enabled or sign-in is required",404);
  const {user,actor,db}=c;
  if(actor.level==="employee"){
   const result=await db.query(`SELECT e.id,e.title,e.starts_at,e.ends_at,e.payload->>'category' AS category,e.payload->>'primarySdg' AS primary_sdg,c.volunteer_minutes,c.contribution,c.verified_at,CASE WHEN ${certificateEligibilitySql} THEN 1 ELSE 0 END AS certificate_eligible FROM v3_contributions c JOIN events e ON e.id=c.event_id WHERE c.user_id=$1 AND e.organization_id=$2 AND e.status=\'published\' ORDER BY e.starts_at DESC`,[user.id,user.companyId]);
   const marks=await db.query("SELECT a.event_id,a.user_id,a.status FROM v3_attendance_marks a JOIN events e ON e.id=a.event_id WHERE a.user_id=$1 AND e.organization_id=$2 AND e.status='published' AND e.ends_at<=now()",[user.id,user.companyId]);
   return reply({level:actor.level,scope:actor.scope,contributions:result.rows,attendanceMarks:marks.rows});
  }
  const root=actor.level==="root",s=actor.scope;
  const args=[root?null:s?.organization_id||null,root?null:s?.country_code||null,actor.level==="state_admin"?s?.state_id||null:null];
  const [countries,states,branches,members,attendance,attendanceMarks,attendanceExtras,attendanceSubmissions]=await Promise.all([
   db.query("SELECT c.*,o.name AS organization_name FROM v3_countries c JOIN organizations o ON o.id=c.organization_id WHERE ($1::text IS NULL OR c.organization_id=$1) AND ($2::text IS NULL OR c.code=$2) ORDER BY o.name,c.name",args.slice(0,2)),
   db.query("SELECT * FROM v3_states WHERE ($1::text IS NULL OR organization_id=$1) AND ($2::text IS NULL OR country_code=$2) AND ($3::text IS NULL OR id=$3) ORDER BY name",args),
   db.query("SELECT * FROM v3_branches WHERE ($1::text IS NULL OR organization_id=$1) AND ($2::text IS NULL OR country_code=$2) AND ($3::text IS NULL OR state_id=$3) ORDER BY name",args),
   db.query("SELECT m.*,u.full_name,u.email,u.department,u.status,u.job_title,u.phone FROM v3_memberships m JOIN users u ON u.id=m.user_id AND u.organization_id=m.organization_id WHERE ($1::text IS NULL OR m.organization_id=$1) AND ($2::text IS NULL OR m.country_code=$2) AND ($3::text IS NULL OR m.state_id=$3) ORDER BY u.full_name",args),
   root?Promise.resolve({rows:[]}):db.query("SELECT r.event_id,r.user_id,e.title,u.full_name,c.volunteer_minutes,c.contribution,COALESCE(a.status,'unmarked') AS attendance_status FROM registrations r JOIN events e ON e.id=r.event_id JOIN users u ON u.id=r.user_id JOIN v3_memberships m ON m.user_id=u.id AND m.organization_id=e.organization_id AND u.organization_id=m.organization_id LEFT JOIN v3_contributions c ON c.event_id=r.event_id AND c.user_id=r.user_id LEFT JOIN v3_attendance_marks a ON a.event_id=r.event_id AND a.user_id=r.user_id WHERE m.organization_id=$1 AND m.country_code=$2 AND ($3::text IS NULL OR m.state_id=$3) AND m.level='employee' AND r.status='going' AND e.status='published' AND e.ends_at<=now() AND (e.payload->>'countryCode' IS NULL OR e.payload->>'countryCode'=$2) AND ($3::text IS NULL OR e.payload->>'stateId'=$3) ORDER BY e.ends_at DESC",args),
   root?Promise.resolve({rows:[]}):db.query("SELECT x.event_id,x.user_id,x.status FROM v3_attendance_marks x JOIN events e ON e.id=x.event_id JOIN v3_memberships m ON m.user_id=x.user_id AND m.organization_id=e.organization_id WHERE m.organization_id=$1 AND m.country_code=$2 AND (e.payload->>'countryCode' IS NULL OR e.payload->>'countryCode'=$2) AND ($3::text IS NULL OR m.state_id=$3) AND ($3::text IS NULL OR e.payload->>'stateId'=$3)",args),
   root?Promise.resolve({rows:[]}):db.query("SELECT w.event_id,w.employee_id,w.phone FROM v3_attendance_walkins w JOIN events e ON e.id=w.event_id WHERE e.organization_id=$1 AND ($2::text IS NULL OR (w.state_id=$2 AND e.payload->>'stateId'=$2)) AND (w.state_id IS NULL OR EXISTS(SELECT 1 FROM v3_states ws WHERE ws.id=w.state_id AND ws.country_code=$3)) AND (e.payload->>'countryCode' IS NULL OR e.payload->>'countryCode'=$3) ORDER BY w.added_at", [args[0],actor.level==="state_admin"?s?.state_id:null,args[1]]),
   root?Promise.resolve({rows:[]}):db.query("SELECT sub.event_id FROM v3_attendance_submissions sub JOIN events e ON e.id=sub.event_id WHERE e.organization_id=$1 AND (e.payload->>'countryCode' IS NULL OR e.payload->>'countryCode'=$2) AND EXISTS(SELECT 1 FROM v3_countries c WHERE c.organization_id=e.organization_id AND c.code=$2) AND ($3::text IS NULL OR e.payload->>'stateId'=$3)",args)
  ]);
  const impact=await db.query("SELECT e.id AS event_id, count(*)::int AS registered, count(*) FILTER (WHERE a.status='present')::int AS present, count(*) FILTER (WHERE a.status='absent')::int AS absent, count(*) FILTER (WHERE a.status IS NULL)::int AS unmarked, COALESCE(sum(c.volunteer_minutes) FILTER (WHERE a.status='present'),0)::int AS minutes FROM registrations r JOIN events e ON e.id=r.event_id JOIN v3_memberships m ON m.user_id=r.user_id AND m.organization_id=e.organization_id JOIN users u ON u.id=m.user_id AND u.organization_id=m.organization_id LEFT JOIN v3_attendance_marks a ON a.event_id=e.id AND a.user_id=r.user_id LEFT JOIN v3_contributions c ON c.event_id=e.id AND c.user_id=r.user_id WHERE r.status='going' AND e.status='published' AND e.ends_at<=now() AND m.level='employee' AND ($1::text IS NULL OR m.organization_id=$1) AND ($2::text IS NULL OR (m.country_code=$2 AND (e.payload->>'countryCode' IS NULL OR e.payload->>'countryCode'=$2))) AND ($3::text IS NULL OR (m.state_id=$3 AND e.payload->>'stateId'=$3)) GROUP BY e.id",args);
  return reply({impact:impact.rows,level:actor.level,scope:s,countries:countries.rows,states:states.rows,branches:branches.rows,members:members.rows,attendance:attendance.rows,attendanceMarks:attendanceMarks.rows,attendanceExtras:attendanceExtras.rows,attendanceSubmissions:attendanceSubmissions.rows});
 }catch(e){console.error("V3 read failed",e);return fail("Workspace unavailable. Retry or contact your administrator.",503);}
}
export async function POST(req:NextRequest){
 if(!sameOrigin(req))return fail("Invalid request origin",403);
 try{
  const c=await context(req);if(!c)return fail("V3 is not enabled or sign-in is required",404);
  const {user,actor,db}=c;
  if(actor.level==="employee")return fail("Not authorized",403);
  // Only an attendance list for a large event may be big.
  const size=Number(req.headers.get("content-length")||0);if(size>4_000_000)return fail("Request too large",413);
  const a=await req.json().catch(()=>null);if(!a||typeof a!=="object"||Array.isArray(a)||hasNullByte(a))return fail("Invalid request");
  const action=txt(a.action,40);if(size>120_000&&action!=="attendanceSubmit")return fail("Request too large",413);
  const org=txt(a.organization_id),country=txt(a.country_code,20).toUpperCase(),branch=txt(a.branch_id)||null;
  let state=txt(a.state_id)||null;
  const scope:V3Scope={organization_id:org,country_code:country,state_id:state,branch_id:branch};
  if(!org||!/^[A-Z]{2}$/.test(country)||!canManageScope(actor,scope))return fail("Invalid or unauthorized scope",403);
  const name=normalizeLocationName(a.name);
  const client=await db.connect();
  try{
   await client.query("BEGIN");
   let credentials:Record<string,string>|undefined;
   let createdEmployees:Record<string,string>[]|undefined;
   let subject="";
   if(action==="country"&&actor.level==="root"){
    if(!validLocationName(a.name))return fail("Enter country name");
    const region=new Intl.DisplayNames(["en"],{type:"region"}).of(country);
    if(!region||region===country||region==="Unknown Region")return fail("Enter a valid two-letter country code");
    const inserted=await client.query("INSERT INTO v3_countries(organization_id,code,name) SELECT id,$2,$3 FROM organizations WHERE id=$1 AND status='active' RETURNING code",[org,country,name]);if(!inserted.rowCount)return fail("Company is unavailable",404);subject=country;
   }else if(["state","stateRename","branch","branchRename"].includes(action)&&actor.level==="country_admin"){
    const isState=action==="state"||action==="stateRename",rename=action.endsWith("Rename");
    if(!validLocationName(a.name,isState?100:160))return fail("Enter a valid "+(isState?"state":"branch")+" name");
    // Serialize location changes per country; case/spacing duplicates must not race.
    const lock=await client.query("SELECT 1 FROM v3_countries WHERE organization_id=$1 AND code=$2 FOR UPDATE",[org,country]);
    if(!lock.rowCount)return fail("Country not found",404);
    if((!isState||rename)&&!(await client.query("SELECT 1 FROM v3_states WHERE id=$1 AND organization_id=$2 AND country_code=$3",[state,org,country])).rowCount)return fail("Select an existing state in your country",403);
    if(isState){
     const duplicate=await client.query("SELECT 1 FROM v3_states WHERE organization_id=$1 AND country_code=$2 AND lower(regexp_replace(btrim(name),'[[:space:]]+',' ','g'))=lower($3) AND ($4::text IS NULL OR id<>$4)",[org,country,name,rename?state:null]);
     if(duplicate.rowCount)return fail("A state with this name already exists (case and spacing ignored).",409);
     if(rename){subject=state!;await client.query("UPDATE v3_states SET name=$1 WHERE id=$2 AND organization_id=$3 AND country_code=$4",[name,state,org,country]);}
     else{subject=randomUUID();await client.query("INSERT INTO v3_states(id,organization_id,country_code,name) VALUES($1,$2,$3,$4)",[subject,org,country,name]);}
    }else{
     if(rename&&!(await client.query("SELECT 1 FROM v3_branches WHERE id=$1 AND organization_id=$2 AND country_code=$3 AND state_id=$4",[branch,org,country,state])).rowCount)return fail("Branch not found in this state",403);
     const duplicate=await client.query("SELECT 1 FROM v3_branches WHERE organization_id=$1 AND country_code=$2 AND state_id=$3 AND lower(regexp_replace(btrim(name),'[[:space:]]+',' ','g'))=lower($4) AND ($5::text IS NULL OR id<>$5)",[org,country,state,name,rename?branch:null]);
     if(duplicate.rowCount)return fail("A branch with this name already exists in this state.",409);
     if(rename){subject=branch!;await client.query("UPDATE v3_branches SET name=$1 WHERE id=$2 AND organization_id=$3 AND country_code=$4 AND state_id=$5",[name,branch,org,country,state]);}
     else{subject=randomUUID();await client.query("INSERT INTO v3_branches(id,organization_id,country_code,state_id,name) VALUES($1,$2,$3,$4,$5)",[subject,org,country,state,name]);}
    }
   }else if(["stateDelete","branchDelete","branchMove"].includes(action)&&actor.level==="country_admin"){
    const lock=await client.query("SELECT 1 FROM v3_countries WHERE organization_id=$1 AND code=$2 FOR UPDATE",[org,country]);
    if(!lock.rowCount)return fail("Country not found",404);
    if(!(await client.query("SELECT 1 FROM v3_states WHERE id=$1 AND organization_id=$2 AND country_code=$3 FOR UPDATE",[state,org,country])).rowCount)return fail("State not found in your country",404);
    if(action==="stateDelete"){
     const d=(await client.query("SELECT (SELECT count(*) FROM v3_memberships WHERE state_id=$1)::int AS accounts,(SELECT count(*) FROM v3_branches WHERE state_id=$1)::int AS branches,(SELECT count(*) FROM events WHERE organization_id=$2 AND payload->>'stateId'=$1)::int AS events,(SELECT count(*) FROM v3_attendance_walkins WHERE state_id=$1)::int AS walkins",[state,org])).rows[0];
     if(d.accounts||d.branches||d.events||d.walkins)return fail("Cannot delete state: "+d.accounts+" accounts, "+d.branches+" branches, "+d.events+" events and "+d.walkins+" walk-in records remain. Reassign accounts and branches first; historical events must be retained.",409);
     subject=state!;await client.query("DELETE FROM v3_states WHERE id=$1 AND organization_id=$2 AND country_code=$3",[state,org,country]);
    }else{
     const b=(await client.query("SELECT id,name FROM v3_branches WHERE id=$1 AND state_id=$2 AND organization_id=$3 AND country_code=$4 FOR UPDATE",[branch,state,org,country])).rows[0];
     if(!b)return fail("Branch not found in this state",404);
     const used=(await client.query("SELECT count(*)::int AS n FROM v3_memberships WHERE branch_id=$1",[branch])).rows[0].n;
     if(used)return fail("Reassign the "+used+" assigned accounts before moving or deleting this branch.",409);
     if((await client.query("SELECT 1 FROM events WHERE organization_id=$1 AND payload->>'branchId'=$2 LIMIT 1",[org,branch])).rowCount)return fail("This branch has event history and must be retained.",409);
     subject=branch!;
     if(action==="branchDelete")await client.query("DELETE FROM v3_branches WHERE id=$1 AND state_id=$2 AND organization_id=$3 AND country_code=$4",[branch,state,org,country]);
     else{
      const destination=txt(a.target_state_id);
      if(!destination||destination===state)return fail("Choose a different destination state");
      if(!(await client.query("SELECT 1 FROM v3_states WHERE id=$1 AND organization_id=$2 AND country_code=$3 FOR UPDATE",[destination,org,country])).rowCount)return fail("Destination state is outside your country",403);
      if((await client.query("SELECT 1 FROM v3_branches WHERE state_id=$1 AND lower(regexp_replace(btrim(name),'[[:space:]]+',' ','g'))=lower($2)",[destination,b.name])).rowCount)return fail("Destination already has a branch with this name",409);
      await client.query("UPDATE v3_branches SET state_id=$1 WHERE id=$2 AND organization_id=$3 AND country_code=$4",[destination,branch,org,country]);
     }
    }
   }else if(action==="assignCountryAdmin"&&canAssign(actor,"country_admin",scope)){
    const email=txt(a.email,255).toLowerCase();
    const target=(await client.query("SELECT id FROM users WHERE email=$1 AND organization_id=$2 AND role='company_admin' AND status='active' AND verified=true FOR UPDATE",[email,org])).rows[0];
    if(!target)return fail("Create or activate the company admin first",404);
    subject=target.id;await client.query("INSERT INTO v3_memberships(user_id,organization_id,country_code,level) VALUES($1,$2,$3,'country_admin')",[subject,org,country]);
   }else if(action==="bulkProvision"||action==="bulkPreview"){
    if(!state||!canAssign(actor,"employee",scope))return fail("Unauthorized employee assignment",403);
    const checked=validateBulkEmployees(a.rows);if(checked.error)return fail(checked.error);
    const location=await client.query("SELECT 1 FROM v3_states s WHERE s.id=$1 AND s.organization_id=$2 AND s.country_code=$3 AND ($4::text IS NULL OR EXISTS(SELECT 1 FROM v3_branches b WHERE b.id=$4 AND b.state_id=s.id AND b.organization_id=s.organization_id AND b.country_code=s.country_code))",[state,org,country,branch]);
    if(!location.rowCount)return fail("Invalid state or branch",403);
    const domains=await client.query("SELECT domain FROM organization_domains WHERE organization_id=$1",[org]),allowed=new Set(domains.rows.map(r=>r.domain.toLowerCase()));
    if(checked.rows.some(r=>!allowed.has(r.email.split("@")[1])))return fail("All employees must use an approved company domain",403);
    const duplicates=await client.query("SELECT lower(email) AS email FROM users WHERE lower(email)=ANY($1::text[])",[checked.rows.map(r=>r.email)]);
    if(duplicates.rowCount)return fail("An account in this batch already exists. No accounts were created.",409);
    if(action==="bulkPreview"){await client.query("ROLLBACK");return reply({success:true,count:checked.rows.length});}
    createdEmployees=[];
    for(const row of checked.rows){
     const id="EMP-"+randomUUID().toUpperCase(),temporaryPassword=makeToken().slice(0,24);
     await client.query("INSERT INTO users(id,full_name,email,password_hash,department,role,organization_id,verified,status,must_change_password,v3_temporary_password_expires_at) VALUES($1,$2,$3,$4,$5,'employee',$6,true,'active',true,now()+interval '24 hours')",[id,row.name,row.email,await passwordHash(temporaryPassword),row.department,org]);
     await client.query("INSERT INTO v3_memberships(user_id,organization_id,country_code,state_id,branch_id,level) VALUES($1,$2,$3,$4,$5,'employee')",[id,org,country,state,branch]);
     createdEmployees.push({employeeId:id,email:row.email,temporaryPassword,expiresIn:"24 hours"});
    }
    subject=state+":"+checked.rows.length;
   }else if(action==="provision"){
    const level=a.level==="state_admin"?"state_admin":a.level==="employee"?"employee":null;
    if(level==="employee"&&!state&&!branch&&actor.level==="country_admin"){
     if(!(await client.query("SELECT 1 FROM organizations WHERE id=$1 AND status='active' FOR UPDATE",[org])).rowCount)return fail("Company is unavailable",404);
     const found=await resolveState(client,org,country,null);if("error" in found)return fail(found.error);
     state=found.value;scope.state_id=state;
    }
    const first=firstPassword(a.password,()=>makeToken().slice(0,24));if("error" in first)return fail(first.error);
    if(!level||!canAssign(actor,level,scope)||!state||(level==="state_admin"&&branch))return fail("Invalid or unauthorized account scope",403);
    const email=normalizeWorkEmail(a.email);
    if(!validDisplayName(name)||!validWorkEmail(email))return fail("Enter name and valid work email");
    const valid=await client.query("SELECT 1 FROM organization_domains d JOIN organizations o ON o.id=d.organization_id WHERE d.organization_id=$1 AND d.domain=$2 AND o.status='active'",[org,email.split("@")[1]]);
    if(!valid.rowCount)return fail("Use an approved company email domain",403);
    const location=await client.query("SELECT 1 FROM v3_states s WHERE s.id=$1 AND s.organization_id=$2 AND s.country_code=$3 AND ($4::text IS NULL OR EXISTS(SELECT 1 FROM v3_branches b WHERE b.id=$4 AND b.state_id=s.id AND b.organization_id=s.organization_id AND b.country_code=s.country_code))",[state,org,country,branch]);
    if(!location.rowCount)return fail("Select a valid existing state or branch",403);
    const jobTitle=txt(a.job_title,100),phone=txt(a.phone,25);
    if(phone&&!validPhone(phone))return fail("Enter a valid phone number");
    subject="EMP-"+randomUUID().toUpperCase();const temporaryPassword=first.value;
    await client.query("INSERT INTO users(id,full_name,email,password_hash,department,role,organization_id,verified,status,must_change_password,v3_temporary_password_expires_at,job_title,phone) VALUES($1,$2,$3,$4,$5,'employee',$6,true,'active',true,now()+interval '24 hours',$7,$8)",[subject,name,email,await passwordHash(temporaryPassword),txt(a.department,100),org,jobTitle,phone]);
    await client.query("INSERT INTO v3_memberships(user_id,organization_id,country_code,state_id,branch_id,level) VALUES($1,$2,$3,$4,$5,$6)",[subject,org,country,state,branch,level]);
    credentials={employeeId:subject,email,temporaryPassword,expiresIn:"24 hours"};
   }else if(["employeeUpdate","employeeStatus","employeeReset","stateAdminUpdate","stateAdminStatus","stateAdminReset","employeeDelete","stateAdminDelete"].includes(action)&&(actor.level==="country_admin"||actor.level==="state_admin")){
    const adminAction=action.startsWith("stateAdmin");if(adminAction&&actor.level!=="country_admin")return fail("Only the country administrator can manage state administrators",403);
    const targetLevel=adminAction?"state_admin":"employee";
    // The server chooses the employee's actual membership; callers cannot
    // elevate themselves by passing another organization's state or branch.
    const employeeId=txt(a.user_id,120);
    const found=await client.query<V3Membership&{email:string;status:string;phone:string|null}>(
     "SELECT m.*,u.email,u.status,u.phone FROM v3_memberships m JOIN users u ON u.id=m.user_id AND u.organization_id=m.organization_id WHERE m.user_id=$1 AND m.organization_id=$2 AND m.level=$3 FOR UPDATE OF m,u",
     [employeeId,org,targetLevel]
    );
    const target=found.rows[0];
    if(!target||employeeId===user.id||!canManageScope(actor,target))return fail("This account is outside your assigned state or country",403);
    subject=employeeId;
    if(action==="employeeDelete"||action==="stateAdminDelete"){
     if(target.status!=="suspended")return fail("Suspend this account before permanent deletion.",409);
     const used=(await client.query("SELECT EXISTS(SELECT 1 FROM registrations WHERE user_id=$1 UNION ALL SELECT 1 FROM events WHERE created_by=$1 UNION ALL SELECT 1 FROM v3_attendance_marks WHERE user_id=$1 OR marked_by=$1 UNION ALL SELECT 1 FROM v3_contributions WHERE user_id=$1 OR verified_by=$1 UNION ALL SELECT 1 FROM v3_attendance_submissions WHERE submitted_by=$1 UNION ALL SELECT 1 FROM evs_certificate_templates WHERE created_by=$1 UNION ALL SELECT 1 FROM company_applications WHERE reviewed_by=$1 UNION ALL SELECT 1 FROM audit_logs WHERE actor_user_id=$1 UNION ALL SELECT 1 FROM v3_attendance_walkins WHERE added_by=$1 OR upper(employee_id)=upper($1) OR upper(employee_id)=upper('EMP-'||left($1,8))) AS used",[employeeId])).rows[0].used;
     if(used)return fail("This account has participation or audit history. Keep it suspended to preserve records.",409);
     await client.query("DELETE FROM users WHERE id=$1 AND organization_id=$2 AND status='suspended'",[employeeId,org]);
    }else if(action==="employeeUpdate"||action==="stateAdminUpdate"){
     const fullName=normalizeLocationName(a.name),newEmail=normalizeWorkEmail(a.email),department=txt(a.department,100),jobTitle=txt(a.job_title,100),phone=txt(a.phone,25);
     if(fullName.length>100||[a.department,a.job_title].some(v=>typeof v==="string"&&v.trim().length>100)||typeof a.phone==="string"&&a.phone.trim().length>25)return fail("Profile fields exceed the allowed length");
     if(!validDisplayName(fullName)||!validWorkEmail(newEmail)||phone&&phone!==target.phone&&!validPhone(phone))return fail("Enter a valid employee name, work email and phone");
     const domain=newEmail.split("@")[1];
     const valid=await client.query("SELECT 1 FROM organization_domains WHERE organization_id=$1 AND domain=$2",[org,domain]);
     if(!valid.rowCount&&newEmail!==target.email)return fail("Use an approved company email domain",403);
     const destinationState=a.target_state_id===undefined?target.state_id:txt(a.target_state_id)||null;
     const destinationBranch=adminAction?null:a.target_branch_id===undefined?target.branch_id:txt(a.target_branch_id)||null;
     if(!destinationState||!canAssign(actor,targetLevel,{organization_id:org,country_code:country,state_id:destinationState,branch_id:destinationBranch}))return fail("Destination is outside your assigned scope",403);
     if(!(await client.query("SELECT 1 FROM v3_states s WHERE s.id=$1 AND s.organization_id=$2 AND s.country_code=$3 AND ($4::text IS NULL OR EXISTS(SELECT 1 FROM v3_branches b WHERE b.id=$4 AND b.state_id=s.id AND b.organization_id=s.organization_id AND b.country_code=s.country_code))",[destinationState,org,country,destinationBranch])).rowCount)return fail("Choose a valid destination state and branch",400);
     const moved=destinationState!==target.state_id||destinationBranch!==target.branch_id;
     if(destinationState!==target.state_id){
      const conflict=(await client.query("SELECT count(*)::int AS n FROM registrations r JOIN events e ON e.id=r.event_id WHERE r.user_id=$1 AND r.status IN ('going','waitlisted') AND e.status='published' AND e.ends_at>now() AND e.payload->>'stateId' IS NOT NULL AND e.payload->>'stateId'<>$2",[employeeId,destinationState])).rows[0].n;
      if(conflict)return fail("Resolve "+conflict+" active or future registrations in the previous state before transferring this account.",409);
     }
     await client.query("UPDATE users SET full_name=$1,email=$2,department=$3,job_title=$4,phone=$5 WHERE id=$6",[fullName,newEmail,department,jobTitle,phone,employeeId]);
     if(moved)await client.query("UPDATE v3_memberships SET state_id=$1,branch_id=$2 WHERE user_id=$3 AND organization_id=$4",[destinationState,destinationBranch,employeeId,org]);
     if(newEmail!==target.email||moved)await client.query("DELETE FROM sessions WHERE user_id=$1",[employeeId]);
    }else if(action==="employeeStatus"||action==="stateAdminStatus"){
     const status=a.status==="active"?"active":a.status==="suspended"?"suspended":null;
     if(!status)return fail("Choose active or suspended status");
     await client.query("UPDATE users SET status=$1 WHERE id=$2",[status,employeeId]);
     if(status==="suspended")await client.query("DELETE FROM sessions WHERE user_id=$1",[employeeId]);
    }else{
     const password=makeToken().slice(0,24);
     await client.query("UPDATE users SET password_hash=$1,must_change_password=true,v3_temporary_password_expires_at=now()+interval '24 hours',failed_attempts=0,locked_until=NULL WHERE id=$2",[await passwordHash(password),employeeId]);
     await client.query("DELETE FROM sessions WHERE user_id=$1",[employeeId]);
     credentials={employeeId,email:target.email,temporaryPassword:password,expiresIn:"24 hours"};
    }
   }else if(action==="attendanceSubmit"&&(actor.level==="country_admin"||actor.level==="state_admin")){
    const eventId=txt(a.event_id,120);
    const rows=Array.isArray(a.rows)?a.rows:null;
    if(!eventId||!rows||rows.length>50_000)return fail("Invalid attendance roster");
    const event=(await client.query("SELECT id,payload FROM events WHERE id=$1 AND organization_id=$2 AND status='published' AND starts_at<=now() FOR SHARE",[eventId,org])).rows[0];
    if(!event)return fail("Event is unavailable for attendance",404);
     if(event.payload?.countryCode&&event.payload.countryCode!==country)return fail("Event is outside your country",403);
     if(actor.level==="state_admin"&&event.payload?.stateId!==actor.scope?.state_id)return fail("Only events assigned to your state can be marked",403);
    const expected=await client.query<V3Membership>("SELECT m.* FROM registrations r JOIN users u ON u.id=r.user_id JOIN v3_memberships m ON m.user_id=u.id AND m.organization_id=u.organization_id WHERE r.event_id=$1 AND r.status='going' AND u.organization_id=$2 AND m.country_code=$3 AND ($4::text IS NULL OR m.state_id=$4) AND m.level='employee'",[eventId,org,country,actor.level==="state_admin"?actor.scope?.state_id:null]);
    const eligible=new Set(expected.rows.filter(m=>canManageScope(actor,m)).map(m=>m.user_id));
    if(rows.length!==eligible.size)return fail("Submit the complete registered employee roster",400);
    const seen=new Set<string>(),present:string[]=[],absent:string[]=[];
    for(const item of rows){
     if(typeof item?.present!=="boolean")return fail("Every attendance row must contain a true or false present value");
     const id=txt(item?.user_id,120),status=item.present?"present":"absent";
     if(!eligible.has(id)||seen.has(id))return fail("Invalid or duplicate attendee",403);
     seen.add(id);
     (status==="present"?present:absent).push(id);
    }
    // Whole lists at once, so a large event doesn't need thousands of round trips.
    await client.query("INSERT INTO v3_attendance_marks(event_id,user_id,status,marked_by) SELECT $1,x.id,x.status,$4 FROM (SELECT unnest($2::text[]) AS id,'present' AS status UNION ALL SELECT unnest($3::text[]),'absent') x ON CONFLICT(event_id,user_id) DO UPDATE SET status=excluded.status,marked_by=excluded.marked_by,marked_at=now()",[eventId,present,absent,user.id]);
    await client.query("INSERT INTO v3_contributions(event_id,user_id,volunteer_minutes,contribution,verified_by) SELECT $1,unnest($2::text[]),0,'',$3 ON CONFLICT(event_id,user_id) DO NOTHING",[eventId,present,user.id]);
    await client.query("DELETE FROM v3_contributions WHERE event_id=$1 AND user_id=ANY($2::text[])",[eventId,absent]);
    await client.query("INSERT INTO v3_attendance_submissions(event_id,submitted_by) VALUES($1,$2) ON CONFLICT(event_id) DO UPDATE SET submitted_by=excluded.submitted_by,submitted_at=now()",[eventId,user.id]);
    subject=eventId;
   }else if(action==="attendanceExtra"&&(actor.level==="country_admin"||actor.level==="state_admin")){
    const eventId=txt(a.event_id,120),employeeId=txt(a.employee_id,80).toUpperCase(),phone=txt(a.phone,25);
    if(!validWalkInEmployeeId(employeeId)||!validWalkInPhone(phone))return fail("Enter valid employee ID and phone");
    const event=(await client.query("SELECT id,payload FROM events WHERE id=$1 AND organization_id=$2 AND status='published' AND starts_at<=now()",[eventId,org])).rows[0];
    if(!event)return fail("Event unavailable",404);
     if(event.payload?.countryCode&&event.payload.countryCode!==country)return fail("Event is outside your country",403);
     if(actor.level==="state_admin"&&event.payload?.stateId!==actor.scope?.state_id)return fail("Only your state events accept extra attendees",403);
    const submitted=await client.query("SELECT 1 FROM v3_attendance_submissions WHERE event_id=$1",[eventId]);
    if(!submitted.rowCount)return fail("Submit registered attendance before adding extras",409);
    const person=await client.query("SELECT u.id,m.* FROM users u JOIN v3_memberships m ON m.user_id=u.id AND m.organization_id=u.organization_id WHERE (upper(u.id)=$1 OR upper('EMP-'||left(u.id,8))=$1) AND u.organization_id=$2 AND u.status='active' AND m.level='employee' AND m.country_code=$3",[employeeId,org,country]);
    if(!person.rowCount)return fail("Select an existing company employee",404);
    // One person has a short and a long ID; always store the same one so nobody is added twice.
    const personId=String(person.rows[0].user_id),shortId="EMP-"+personId.slice(0,8).toUpperCase(),walkInId=personId.toUpperCase().startsWith("EMP-")?personId.toUpperCase():shortId;
    if((await client.query("SELECT 1 FROM v3_attendance_walkins WHERE event_id=$1 AND upper(employee_id)=ANY($2::text[])",[eventId,[walkInId,personId.toUpperCase(),shortId]])).rowCount)return fail("This employee has already been added",409);
    {
     const m=person.rows[0] as V3Membership;
     if(!canManageScope(actor,m))return fail("Employee is outside your attendance scope",403);
     if((await client.query("SELECT 1 FROM registrations WHERE event_id=$1 AND user_id=$2 AND status='going'",[eventId,m.user_id])).rowCount)return fail("Employee is registered; use the checkbox roster",409);
    }
    await client.query("INSERT INTO v3_attendance_walkins(event_id,employee_id,phone,added_by,state_id) VALUES($1,$2,$3,$4,$5)",[eventId,walkInId,phone,user.id,person.rows[0].state_id]);
    subject=eventId+":"+walkInId;
   }else if(action==="verify"&&(actor.level==="country_admin"||actor.level==="state_admin")){
    const eventId=txt(a.event_id),userId=txt(a.user_id),minutes=typeof a.volunteer_minutes==="number"?a.volunteer_minutes:NaN;
    if(!Number.isInteger(minutes)||minutes<0||minutes>10080)return fail("Enter valid volunteer minutes");
    const target=(await client.query<V3Membership>("SELECT m.* FROM v3_memberships m JOIN users u ON u.id=m.user_id AND u.organization_id=m.organization_id JOIN registrations r ON r.user_id=u.id JOIN events e ON e.id=r.event_id AND e.organization_id=m.organization_id WHERE u.id=$1 AND e.id=$2 AND m.level='employee' AND r.status='going' AND e.status='published' AND e.ends_at<=now() FOR UPDATE OF r,m",[userId,eventId])).rows[0];
    if(!target||!canManageScope(actor,target))return fail("No eligible registration in your scope",403);
     const eventOwner=await client.query("SELECT payload FROM events WHERE id=$1",[eventId]);
     if(eventOwner.rows[0]?.payload?.countryCode&&eventOwner.rows[0].payload.countryCode!==country)return fail("Event is outside your country",403);
     if(actor.level==="state_admin"&&eventOwner.rows[0]?.payload?.stateId!==actor.scope?.state_id)return fail("Cannot verify another state's event",403);
     const attendanceMark=await client.query("SELECT status FROM v3_attendance_marks WHERE event_id=$1 AND user_id=$2 FOR UPDATE",[eventId,userId]);
     if(attendanceMark.rows[0]?.status!=="present")return fail("Mark this employee present and submit attendance before verifying volunteer hours",409);
    subject=eventId+":"+userId;
    await client.query("INSERT INTO v3_contributions(event_id,user_id,volunteer_minutes,contribution,verified_by) VALUES($1,$2,$3,$4,$5) ON CONFLICT(event_id,user_id) DO UPDATE SET volunteer_minutes=excluded.volunteer_minutes,contribution=excluded.contribution,verified_by=excluded.verified_by,verified_at=now()",[eventId,userId,minutes,txt(a.contribution,1000),user.id]);
   }else return fail("Not authorized",403);
   await logAudit(client,user,"v3."+action,subject,org);
   await client.query("COMMIT");
   return reply({success:true,id:subject,...credentials,...(createdEmployees?{createdEmployees}: {})});
  }catch(e){await client.query("ROLLBACK");const code=(e as {code?:string}).code;if(code==="23505")return fail("This record or account already exists",409);if(code==="23503"||code==="23514")return fail("Invalid organization or location assignment");throw e;}
  finally{await client.query("ROLLBACK").catch(()=>{});client.release();}
 }catch(e){console.error("V3 write failed",e);return fail("V3 operation unavailable",503);}
}
