import test from "node:test";
import assert from "node:assert/strict";
import {PDFDocument,StandardFonts} from "pdf-lib";
import {defaultNameField,validateNameField,fitName} from "../src/lib/certificates/certificate-config";
import {prepareBackground,renderCertificate} from "../src/server/certificates/engine";
test("name coordinate and color validation rejects off-page fields",()=>{assert.deepEqual(validateNameField(defaultNameField),defaultNameField);assert.throws(()=>validateNameField({...defaultNameField,x:.1}));assert.throws(()=>validateNameField({...defaultNameField,color:"url(unsafe)"}));});
test("measured fit is bounded and long names shrink",async()=>{const d=await PDFDocument.create(),f=await d.embedFont(StandardFonts.HelveticaBold),measure=(size:number)=>f.widthOfTextAtSize("Very Long Employee Name",size);const fit=fitName(measure,160,30,8);assert.ok(fit<30&&fit>=8&&measure(fit)<=160);assert.throws(()=>fitName(measure,5,30,8));});
test("single-page template produces valid PDF for different employee names",async()=>{const d=await PDFDocument.create();d.addPage([842,595]).drawText("Certificate of participation",{x:100,y:500});const bg=await prepareBackground(await d.save());const a=await renderCertificate(bg,defaultNameField,"Milan Patel"),b=await renderCertificate(bg,defaultNameField,"Priya Shah");assert.equal((await PDFDocument.load(a)).getPageCount(),1);assert.notDeepEqual(a,b);await assert.rejects(renderCertificate(bg,defaultNameField,"ગુજરાતી નામ"),/Latin-script/);d.addPage();await assert.rejects(prepareBackground(await d.save()),/one flat/);});
