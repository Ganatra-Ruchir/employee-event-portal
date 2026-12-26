import type {Company,Person} from "@/lib/portal-model";

/** Company management is a partition: every account is listed exactly once. */
export function accountsForCompany(people:readonly Person[],companyId:string){
 return people.filter(p=>p.role!=="platform_admin"&&p.companyId===companyId);
}
export function otherAccounts(people:readonly Person[],companies:readonly Company[]){
 const ids=new Set(companies.map(c=>c.id));
 return people.filter(p=>p.role==="platform_admin"||!p.companyId||!ids.has(p.companyId));
}
