import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const file=(path:string)=>readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("shared alignment styles load last on all portal routes",()=>{
 for(const path of ["src/app/layout.tsx","src/app/page.tsx"]){
  const source=file(path);
  assert.match(source,/import "@\/styles\/features\/event-layout-polish\.css";\s*import "@\/styles\/layout\/portal-wide-alignment\.css";/);
 }
});
test("shared layout preserves compact event registration and responsive KPI grids",()=>{
 const css=file("src/styles/layout/portal-wide-alignment.css");
 assert.match(css,/\.ep-compact-registration/);
 assert.match(css,/\.aw-metric-grid,\.ep-stats,\.v3-metrics,\.cc-kpi-grid/);
 assert.match(css,/\.cc-attendance \.cc-att-event/);
 assert.match(css,/@media\(max-width:640px\)/);
});

test("main portal fills available width with symmetric compact gutters",()=>{
 const css=file("src/styles/layout/portal-wide-alignment.css");
 assert.match(css,/\.ep-shell\.ep-shell \.ep-main\s*\{[^}]*max-width:none!important/);
 assert.match(css,/margin-left:auto!important/);
 assert.match(css,/margin-right:auto!important/);
 assert.match(css,/@media\(max-width:900px\)/);
 assert.doesNotMatch(css,/max-width:1360px!important/);
 assert.match(css,/\.ep-main\{[^}]*padding:14px!important/);
 assert.match(css,/@media\(max-width:640px\)\{\.ep-shell\.ep-shell\.ep-shell \.ep-main\{padding:10px!important/);
});
