import Link from "next/link";
import {cookies} from "next/headers";
import {notFound,redirect} from "next/navigation";
import {databaseEnabled,getSessionWithMembership,sqlPool} from "@/server/db/server";
import {certificateEligibilitySql} from "@/server/db/certificate-eligibility";
import PrintCertificate from "@/features/certificates/print-certificate";
import "@/styles/features/certificate.css";

export const runtime="nodejs";
export const dynamic="force-dynamic";

export default async function CertificatePage({params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 if(process.env.PORTAL_V3_ENABLED!=="true"||!databaseEnabled()||!id||id.length>200)notFound();
 const session=await getSessionWithMembership((await cookies()).get("elixir_session")?.value);
 if(!session)redirect("/profile");
 const user=session.user;
 if(user.role!=="employee"||!user.verified||user.mustChangePassword||!user.companyId||session.membership?.level!=="employee")notFound();
 const result=await sqlPool().query(`SELECT e.title,e.starts_at,c.volunteer_minutes,c.verified_at,o.name AS organization_name
 FROM v3_contributions c JOIN events e ON e.id=c.event_id JOIN organizations o ON o.id=e.organization_id
 WHERE e.id=$1 AND c.user_id=$2 AND e.organization_id=$3 AND ${certificateEligibilitySql} LIMIT 1`,[id,user.id,user.companyId]);
 const row=result.rows[0];
 if(!row)notFound();
 const custom=await sqlPool().query("SELECT 1 FROM evs_certificate_templates WHERE event_id=$1 AND organization_id=$2",[id,user.companyId]);
 if(custom.rowCount)return <main className="evs-certificate-page"><nav className="evs-certificate-actions"><Link href="/profile">Back to profile</Link><a href={"/api/certificates/"+encodeURIComponent(id)}>Download personalized PDF</a></nav><article className="evs-certificate"><p className="evs-cert-brand">EMPLOYEE VOLUNTEER SYSTEM</p><h1>Your certificate is ready</h1><h2>{user.fullName}</h2><h3>{row.title}</h3><p>The event manager has provided a personalized certificate design. Download your PDF above.</p><p>Access is checked against the current verified attendance record.</p></article></main>;
 const date=(value:string|Date)=>new Intl.DateTimeFormat("en-IN",{dateStyle:"long",timeZone:"Asia/Kolkata"}).format(new Date(value));
 return <main className="evs-certificate-page">
  <nav className="evs-certificate-actions" aria-label="Certificate actions"><Link href="/profile">Back to profile</Link><PrintCertificate/></nav>
  <article className="evs-certificate">
   <p className="evs-cert-brand">EMPLOYEE VOLUNTEER SYSTEM</p>
   <p className="evs-cert-kicker">VERIFIED ATTENDANCE</p>
   <h1>Certificate of participation</h1>
   <p>This acknowledges the participation of</p>
   <h2>{user.fullName}</h2>
   <p>from {row.organization_name}, in</p>
   <h3>{row.title}</h3>
   <p>{date(row.starts_at)}</p>
   <div className="evs-cert-hours"><strong>{Number((Number(row.volunteer_minutes)/60).toFixed(2))}</strong><span>verified volunteer hours</span></div>
   <footer>Attendance verified {date(row.verified_at)}. Generated from the current portal attendance record; not a signed or independently verifiable document.</footer>
  </article>
 </main>;
}
