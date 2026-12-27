"use client";
import {useState} from "react";
import {useUnsaved} from "@/lib/client/unsaved";
import {ArrowLeft} from "lucide-react";
import {makeId, isPersonalDomain} from "@/lib/portal-model";
import type {Company, PortalData} from "@/lib/portal-model";
import {Action, FormRow} from "@/components/ui/form-controls";
import {WorkspaceHeading} from "@/features/dashboards/admin-workspace";

const parseDomains=(s:string)=>[...new Set(s.split(/[,\s]+/).map(x=>x.trim().toLowerCase()).filter(Boolean))];
export function CompanyEditor({company,data,onSave,onBack,embedded=false}:{company?:Company;data:PortalData;onSave:(company:Company)=>void;onBack:()=>void;embedded?:boolean}){
  const [name,setName]=useState(company?.name||"");
  const [domains,setDomains]=useState((company?.domains||[]).join(", "));
  const [error,setError]=useState("");
  useUnsaved(name!==(company?.name||"")||domains!==(company?.domains||[]).join(", "));
  function submit(e:React.FormEvent){
    e.preventDefault();const ds=parseDomains(domains);
    if(name.trim().length<3){setError("Enter a company name with at least three characters.");return;}
    if(ds.length===0||ds.some(d=>!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(d))){setError("Enter valid company email domains separated by commas.");return;}
    const personal=ds.find(isPersonalDomain);
    if(personal){setError(personal+" is a public email provider. Anyone can create an address there, so it can't be an organization's work domain.");return;}
    const conflict=data.companies.some(c=>c.id!==company?.id&&c.domains.some(d=>ds.includes(d)));
    if(conflict){setError("A domain is already assigned to another company.");return;}
    onSave({id:company?.id||makeId("company"),name:name.trim(),domains:ds,status:company?.status||"active",createdAt:company?.createdAt||new Date().toISOString()});
  }
  return <>{!embedded&&<><button className="ep-back" onClick={onBack}><ArrowLeft size={16}/> Back to organizations</button>
    <WorkspaceHeading eyebrow="PARTNER MANAGEMENT" title={company?"Edit organization":"Add organization"} description="Manage the partner identity and its approved work email domains."/></>}
    <form onSubmit={submit} className="ep-panel ep-form aw-organization-editor">
      <span className="ed-eyebrow">ORGANIZATION INFORMATION</span>
      <h2>Company details</h2>
      <FormRow label="Company name"><input required value={name} onChange={e=>setName(e.target.value)}/></FormRow>
      <FormRow label="Work email domains (comma separated)"><textarea rows={3} required value={domains} onChange={e=>setDomains(e.target.value)} placeholder="northwind.example, northwind-group.example"/></FormRow>
      <p className="ep-hint">To change a company email domain, add the new domain first, update existing account emails, then remove the old domain. Domains still used by accounts cannot be removed.</p>
      {error&&<div className="ep-error" role="alert">{error}</div>}
      <div className="ep-actions"><Action kind="secondary" onClick={onBack}>Discard</Action><Action type="submit">Save company</Action></div>
    </form>
  </>;
}
