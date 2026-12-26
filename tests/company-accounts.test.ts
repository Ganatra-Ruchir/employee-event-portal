import test from "node:test";
import assert from "node:assert/strict";
import {accountsForCompany,otherAccounts} from "../src/lib/access/company-accounts";
import type {Company,Person} from "../src/lib/portal-model";
const company=(id:string):Company=>({id,name:id,domains:[],status:"active",createdAt:""});
const person=(id:string,companyId:string|null,role:Person["role"]="employee",verified=true):Person=>({id,fullName:id,email:id+"@example.org",department:"",companyId,role,verified,status:"active",password:""});
test("every account has one management scope and pending requests stay with their company",()=>{
 const companies=[company("a"),company("b")];
 const people=[person("a-employee","a"),person("b-employee","b"),person("manager","a","company_admin"),person("pending","a","employee",false),person("platform",null,"platform_admin"),person("no-company",null),person("orphan","old")];
 const a=accountsForCompany(people,"a"),b=accountsForCompany(people,"b"),other=otherAccounts(people,companies);
 assert.deepEqual(a.map(x=>x.id),["a-employee","manager","pending"]);
 assert.deepEqual(b.map(x=>x.id),["b-employee"]);
 assert.deepEqual(other.map(x=>x.id),["platform","no-company","orphan"]);
 assert.equal(new Set([...a,...b,...other].map(x=>x.id)).size,people.length);
});
