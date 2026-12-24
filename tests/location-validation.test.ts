import test from "node:test";
import assert from "node:assert/strict";
import {locationKey,validLocationName,validWorkEmail,approvedWorkEmail} from "../src/lib/people/location-validation";
test("location normalization prevents case and whitespace duplicates",()=>{assert.equal(locationKey("  BiHar  "),locationKey("bihar"));assert.equal(locationKey("New    Delhi"),"new delhi");assert.equal(locationKey("Ｂｉｈａｒ"),"bihar");});
test("invalid location names rejected",()=>{for(const x of [" ","A","<script>","\u0000ab","---","x".repeat(101)])assert.equal(validLocationName(x),false);assert.equal(validLocationName("ગુજરાત"),true);});
test("email validation rejects malformed domains and local parts",()=>{for(const x of ["user@bihar","user@@company.com","user@-company.com","user@company..com",".user@company.com","user.@company.com","user @company.com","user@company.1"])assert.equal(validWorkEmail(x),false,x);assert.equal(validWorkEmail(" user+test@COMPANY.COM "),true);assert.equal(approvedWorkEmail("user@other.com",["company.com"]),false);assert.equal(approvedWorkEmail("user@COMPANY.COM",["company.com"]),true);});
