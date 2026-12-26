"use client";

import {Building2,ChevronRight,Mail,Search,ShieldCheck,Users,Globe,CalendarDays,ArrowRight,TriangleAlert} from "lucide-react";
import {isPersonalDomain} from "@/lib/portal-model";
import {PersonAvatar} from "@/components/ui/person-avatar";
import {accountsForCompany} from "@/lib/access/company-accounts";
import type {Company,Invitation,Person,PortalData} from "@/lib/portal-model";

export function DirectorySearch({value,onChange,placeholder}:{value:string;onChange:(v:string)=>void;placeholder:string}){
 return <label className="md-search"><Search size={18} aria-hidden="true"/><span className="sr-only">Search directory</span>
   <input type="search" value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder}/></label>;
}
function Empty({query,label}:{query:string;label:string}){
 return <div className="md-empty"><Search size={22}/><strong>No matches found</strong><p>{query?(label==="organizations"?"Try another organization name or domain.":"Try another name or email."):"There are no "+label+" yet."}</p></div>;
}
export function CompanyDirectory({companies,data,query,onQuery,onSelect}:{companies:Company[];data:PortalData;query:string;onQuery:(v:string)=>void;onSelect:(c:Company)=>void}){
 const term=query.trim().toLowerCase();
 const filtered=companies.map(c=>({company:c,people:accountsForCompany(data.users,c.id)})).filter(({company:c,people})=>[c.name,...c.domains,...people.flatMap(p=>[p.fullName,p.email])].join(" ").toLowerCase().includes(term));
 return <div className="md-root">
   <div className="md-toolbar"><DirectorySearch value={query} onChange={onQuery} placeholder="Search companies, domains or employees"/><span>{filtered.length} companies</span></div>
   <div className="md-company-grid">
    {filtered.map(({company:c,people})=>{const eventCount=data.events.filter(e=>e.companyId===c.id).length,pending=people.filter(p=>!p.verified).length;
     return <button className="md-company" key={c.id} onClick={()=>onSelect(c)} aria-label={"Manage "+c.name}>
      <span className="md-company-top"><span className="md-org-icon"><Building2 size={23}/></span><span className={"aw-status "+c.status}>{c.status}</span></span>
      <strong>{c.name}</strong><span className="md-domain"><Globe size={15}/>{c.domains.join(", ")}</span>
      {c.domains.some(isPersonalDomain)&&<span className="md-domain-warning"><TriangleAlert size={14}/> Public email domain — replace in company details</span>}
      <span className="md-company-bottom"><span><Users size={15}/>{people.length} accounts</span><span><CalendarDays size={15}/>{eventCount} events</span>{pending>0&&<span className="aw-status pending">{pending} pending</span>}<ChevronRight size={18}/></span>
     </button>;
    })}
   </div>
   {!filtered.length&&<Empty query={query} label="organizations"/>}
 </div>;
}
export function PeopleDirectory({people,search,onSearch,selfId,onRole,onApprove,onEdit,onStatus,onResetPassword,showEmployeesOnly=false}:{people:Person[];search:string;onSearch:(v:string)=>void;selfId:string;onRole?:(person:Person)=>void;onApprove?:(person:Person)=>void;onEdit?:(person:Person)=>void;onStatus?:(person:Person)=>void;onResetPassword?:(person:Person)=>void;showEmployeesOnly?:boolean}){
 const visible=people.filter(p=>(!showEmployeesOnly||p.role==="employee")&&[p.fullName,p.email,p.department,p.role,p.jobTitle||"",p.phone||""].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
 return <div className="md-root">
  <div className="md-toolbar"><DirectorySearch value={search} onChange={onSearch} placeholder="Search teammates"/><span>{visible.length} people</span></div>
  <div className="md-person-grid">{visible.map(person=><article className="md-person" key={person.id}>
   <div className="md-person-profile"><PersonAvatar person={person} size={45}/><div><strong>{person.fullName}</strong><small>{[person.jobTitle,person.department].filter(Boolean).join(" · ")||"Department not set"}</small></div></div>
   <div className="md-person-email"><Mail size={15}/><span>{person.email}</span></div>
   <div className="md-person-footer"><span className={"md-role "+person.role}>{person.role==="company_admin"?"Company admin":"Employee"} · {person.status}</span>
    <div className="employee-list-actions">{onEdit&&person.role==="employee"&&<button type="button" onClick={()=>onEdit(person)}>Edit details</button>}
    {onResetPassword&&person.role==="employee"&&person.status==="active"&&<button type="button" onClick={()=>onResetPassword(person)}>Reset password</button>}
    {onStatus&&person.role==="employee"&&<button type="button" className={person.status==="active"?"md-danger-text":""} onClick={()=>onStatus(person)}>{person.status==="active"?"Suspend":"Reactivate"}</button>}
    {!person.verified&&onApprove?<button onClick={()=>onApprove(person)}>Approve account <ArrowRight size={14}/></button>:person.id===selfId?<span className="md-self-label">Your account</span>:onRole?<button onClick={()=>onRole(person)}>{person.role==="employee"?"Make admin":"Remove admin"} <ArrowRight size={14}/></button>:null}</div></div>
  </article>)}</div>
  {!visible.length&&<Empty query={search} label="people"/>}
 </div>;
}
export function AccountDirectory({people,companies,now,search,onSearch,onStatus,onApprove,onReject,onGrantAdmin,onResetPassword,onEdit}:{people:Person[];companies:Company[];now:number;search:string;onSearch:(v:string)=>void;onStatus:(person:Person)=>void;onApprove?:(person:Person)=>void;onReject?:(person:Person)=>void;onGrantAdmin?:(person:Person)=>void;onResetPassword?:(person:Person)=>void;onEdit?:(person:Person)=>void}){
 const visible=people.filter(p=>[p.fullName,p.email,p.department,p.role,companies.find(c=>c.id===p.companyId)?.name||(p.role==="platform_admin"?"Platform":"Unassigned"),p.verified?p.status:"pending approval",p.pendingManager?"manager request":""].join(" ").toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>Number(a.verified)-Number(b.verified));
 return <div className="md-root">
  <div className="md-toolbar"><DirectorySearch value={search} onChange={onSearch} placeholder="Search name, email, role or status"/><span>{people.filter(p=>!p.verified).length} pending · {visible.length} accounts</span></div>
  <div className="md-account-list">{visible.map(person=><article className="md-account" key={person.id}>
    <div className="md-person-profile"><PersonAvatar person={person} size={45}/><div><strong>{person.fullName}</strong><small>{person.email}</small></div></div>
    <div className="md-account-company"><Building2 size={15}/>{companies.find(c=>c.id===person.companyId)?.name||(person.role==="platform_admin"?"Platform":"Unassigned")}</div>
    <div className="md-account-tags"><span className="md-role">{person.pendingManager?"Manager request":person.role==="platform_admin"?"Platform admin":person.role==="company_admin"?"Company admin":"Employee"}</span><span className={"aw-status "+(!person.verified?"pending":person.status)}>{person.verified?person.status:person.requestExpiresAt&&Date.parse(person.requestExpiresAt)<=now?"Expired request":"Pending approval"}</span></div>
    {person.role==="platform_admin"?<span className="md-self-label">Protected</span>:!person.verified?<div className="md-account-actions">{onApprove&&(!person.requestExpiresAt||Date.parse(person.requestExpiresAt)>now)&&<button className="md-outline-action" onClick={()=>onApprove(person)}>Approve request</button>}{onReject&&<button className="md-outline-action md-danger-action" onClick={()=>onReject(person)}>Reject request</button>}</div>:<div className="md-account-actions">{onEdit&&<button className="md-outline-action" onClick={()=>onEdit(person)}>Edit account</button>}{!person.verified&&onApprove&&<button className="md-outline-action" onClick={()=>onApprove(person)}>Approve</button>}{person.role==="employee"&&person.verified&&onGrantAdmin&&<button className="md-outline-action" onClick={()=>onGrantAdmin(person)}>Make company admin</button>}{onResetPassword&&person.status==="active"&&<button className="md-outline-action" onClick={()=>onResetPassword(person)}>Reset password</button>}<button className="md-outline-action" onClick={()=>onStatus(person)}>{person.status==="active"?"Suspend":"Reactivate"}</button></div>}
   </article>)}</div>
  {!visible.length&&<Empty query={search} label="accounts"/>}
 </div>;
}
export function InvitationDirectory({invitations,companies,onRevoke,onCopy}:{invitations:Invitation[];companies:Company[];onRevoke?:(invitation:Invitation)=>void;onCopy?:(invitation:Invitation)=>void}){
 if(!invitations.length)return <div className="md-empty"><Mail size={25}/><strong>No invitations yet</strong><p>Use the form above to create the first company-admin invitation.</p></div>;
 return <div className="md-account-list">{invitations.map(invite=><article className="md-invitation" key={invite.id}>
  <span className="md-invite-icon"><ShieldCheck size={22}/></span><div><strong>{invite.email}</strong><small>{companies.find(c=>c.id===invite.companyId)?.name||"Partner company"} · Company admin</small></div>
  <span className={"aw-status "+(invite.accepted?"active":"pending")}>{invite.accepted?"Accepted":"Pending"}</span>{!invite.accepted&&<div className="md-invitation-actions">{onCopy&&<button type="button" className="md-outline-action" onClick={()=>onCopy(invite)} aria-label={"Copy signup instructions for "+invite.email}>Copy instructions</button>}{onRevoke&&<button type="button" className="md-outline-action md-danger-action" onClick={()=>onRevoke(invite)} aria-label={"Revoke invitation for "+invite.email}>Revoke</button>}</div>}
 </article>)}</div>;
}
