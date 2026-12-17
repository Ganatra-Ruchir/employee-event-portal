import {mkdir} from "node:fs/promises";
import {chromium} from "playwright";
import assert from "node:assert/strict";
const base=process.env.BASE_URL||"http://127.0.0.1:3000";
const roles=[
 ["admin@elixir.example",["overview","events","accounts","companies","invitations","hierarchy","profile"]],
 ["country@micron.example",["overview","events","attendance","people","hierarchy","profile"]],
 ["state@microsoft.example",["overview","events","attendance","people","profile"]],
 ["employee@elixir.example",["overview","events","achievements","profile"]]
];
const viewportSizes=[{width:2300,height:1100},{width:1440,height:900},{width:768,height:1024},{width:390,height:844}];
const browser=await chromium.launch({headless:true});
let checked=0;
const navigationMs=[];
await mkdir("artifacts/client-ui",{recursive:true});
const pageErrors=[];
let landingPalette=null;
try{
 for(const viewport of viewportSizes){
  for(const [email,routes] of roles){
   const context=await browser.newContext({viewport,reducedMotion:"reduce"});
   const page=await context.newPage();
   const errors=[];page.on("pageerror",e=>errors.push(e.message));
   await page.goto(base+"/?auth=login");
   await page.locator('input[autocomplete="username"]').fill(email);
   await page.locator('input[autocomplete="current-password"]').fill("Demo@2026!");
   await page.locator(".ep-auth-submit").click();
   await page.locator(".ep-shell .ep-main").waitFor();
   for(const route of (viewport.width<768&&email.startsWith("employee")?[...routes,"impact","certificates"]:routes)){
    const navigationStart=Date.now();
    await page.goto(base+"/"+route);
    await page.locator(".ep-shell .ep-main").waitFor();
    const expectedView=route==="overview"?"home":route==="accounts"?"users":route;
    if(route==="profile"){await page.locator(".cc-profile-details").waitFor();}else if(viewport.width<768){await page.locator(".ig-bottom button[aria-current=page]").waitFor();assert.equal(await page.locator(".ep-top-navigation").isVisible(),false,"Duplicate desktop navigation visible on mobile");}else{await page.locator(`.ep-top-navigation button.ep-nav-link[data-view="${expectedView}"][aria-current="page"]`).waitFor();}
    // A dynamically loaded workspace can activate its sidebar before its content is ready.
    // Wait for actual page content, so screenshots and latency describe usable screens.
    if(route==="people"||route==="hierarchy"||(route==="overview"&&email.startsWith("state"))){
     await page.locator(".cc-kpi-grid").first().waitFor({timeout:20000});
    }
    if(route==="achievements"){await page.locator(".evb-page").waitFor();assert.equal(await page.locator(".evb-grid").count(),3);await page.getByRole("button",{name:"Locked",exact:true}).click();assert.equal(await page.locator(".evb-tile.earned").count(),0);await page.getByRole("button",{name:"All badges",exact:true}).click();assert.equal(await page.locator(".evb-tile").count(),32);await page.getByRole("combobox",{name:"Filter cause badges"}).selectOption("Environment");assert.equal(await page.locator(".evb-cause-grid .evb-tile").count(),3);assert.equal(await page.locator(".evb-cause-grid .evb-illustration").count(),3);await page.getByRole("combobox",{name:"Filter cause badges"}).selectOption("all");}
    if(route==="overview"&&email.startsWith("employee")){await page.locator(viewport.width<768?".evs-mobile-home":".cc-impact-grid").waitFor({timeout:20000});if(viewport.width<768){assert.equal(await page.locator(".mh-metrics>div").count(),4);assert.ok(await page.locator(".mh-metrics").evaluate(el=>el.getBoundingClientRect().height<=44),"Mobile KPI strip exceeds compact height");assert.equal(await page.locator(".evd-dashboard").isVisible(),false);assert.ok(await page.locator(".mh-activity").evaluate(el=>el.getBoundingClientRect().top<innerHeight), "Recent activity should start above the fold");}}
    if(route==="overview"&&!email.startsWith("employee"))await page.locator(".ard-root").waitFor({timeout:20000});
    if(viewport.width<768&&email.startsWith("employee")){
     const targets=route==="overview"?[".mh-welcome",".mh-metrics",".mh-goal",".mh-summary",".mh-tabs",".mh-events"]:route==="events"?[".evs-events-density .ard-heading",".evs-event-stat-strip",".emw-toolbar",".emw-results"]:route==="impact"?[".evs-mobile-impact h1",".evs-mobile-impact .ig-metric-grid",".mi-attendance",".mi-card:has(.mi-bars)"]:route==="certificates"?[".ig-certificate-page h1",".evs-certificate-stat-strip",".evs-certificate-search",".evb-certificate-row"]:null;
     if(targets){
      for(const selector of targets)await page.locator(selector).first().waitFor({state:"visible"});
      await page.evaluate(()=>{window.scrollTo(0,0);document.querySelector(".ep-main")?.scrollTo(0,0);});
      const geometry=await page.evaluate(selectors=>{const header=document.querySelector(".ep-topbar").getBoundingClientRect(),footer=document.querySelector(".ig-bottom").getBoundingClientRect();return {header:header.bottom,footer:footer.top,blocks:selectors.map(selector=>{const el=document.querySelector(selector),r=el.getBoundingClientRect();return {selector,top:r.top,bottom:r.bottom,height:r.height};})};},targets);
      assert.ok(geometry.blocks[0].top>=geometry.header-2,"Heading hidden behind header: "+JSON.stringify(geometry));
      for(let i=1;i<geometry.blocks.length;i++)assert.ok(geometry.blocks[i].top-geometry.blocks[i-1].bottom<=45,"Excessive gap: "+JSON.stringify(geometry));
      assert.ok(geometry.blocks.filter(x=>x.top>=geometry.header-2&&x.bottom<=geometry.footer+2).length>=4,"Fewer than four complete content blocks above fold: "+JSON.stringify(geometry));
      if(route==="impact"){const donut=await page.locator(".mi-donut svg").boundingBox();assert.ok(donut&&Math.abs(donut.width-donut.height)<=1&&donut.height<=100,"Distorted or oversized attendance donut");const legend=await page.locator(".mi-legend").boundingBox();assert.ok(legend&&legend.x>=donut.x+donut.width,"Attendance legend not beside chart");}
      if(route==="certificates"){assert.ok(await page.locator(".evb-certificate-row").first().evaluate(el=>el.getBoundingClientRect().height<=85),"Oversized certificate row");const rows=await page.locator(".evb-certificate-row").evaluateAll(els=>els.filter(el=>el.getBoundingClientRect().bottom<=document.querySelector(".ig-bottom").getBoundingClientRect().top).length);assert.ok(rows>=3,"Fewer than three certificate rows visible");}
      if(route==="events"){const rows=await page.locator(".emw-list .evd-event-row").evaluateAll(els=>els.filter(el=>el.getBoundingClientRect().bottom<=document.querySelector(".ig-bottom").getBoundingClientRect().top).length);assert.ok(rows>=2,"Fewer than two event rows visible");}
     }
     await page.getByRole("button",{name:"More navigation",exact:true}).click();
     const nav=await page.locator(".ig-bottom [data-view]").evaluateAll(els=>els.map(el=>el.dataset.view));
     const more=await page.locator(".ig-more [data-view]").evaluateAll(els=>els.map(el=>el.dataset.view));
     assert.ok(more.every(v=>!nav.includes(v)),"Duplicate primary navigation in More menu");
     await page.getByRole("button",{name:"More navigation",exact:true}).click();
    }
    // Never certify a loading placeholder as the finished workspace.
    await page.waitForFunction(()=>!document.querySelector(".ep-main .evs-skeleton"),{},{timeout:20000});
    navigationMs.push(Date.now()-navigationStart);
    if((viewport.width===1440||viewport.width===768||viewport.width===390)&&["overview","attendance","companies","events","people","hierarchy","accounts","profile","impact","certificates","achievements"].includes(route))await page.screenshot({path:"artifacts/client-ui/"+email.split("@")[0]+"-"+route+(viewport.width===768?"-tablet":viewport.width===390?"-mobile":"")+".png",fullPage:false,animations:"disabled"});
    const dimensions=await page.evaluate(()=>{
     const main=document.querySelector(".ep-main"),nav=document.querySelector(".ep-top-navigation");
     const box=main.getBoundingClientRect(),n=nav.getBoundingClientRect(),style=getComputedStyle(main);
     return {vw:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,left:box.left,right:box.right,navRight:n.right,padL:parseFloat(style.paddingLeft),padR:parseFloat(style.paddingRight),maxWidth:style.maxWidth,overflow:[...main.querySelectorAll(".ep-field input,.ep-field select,.ep-field textarea")].filter(el=>el.getBoundingClientRect().width>0&&el.getBoundingClientRect().right>box.right+2).length};
    });
    const label=email+" "+route+" "+viewport.width;
    if(viewport.width<768){
     const defects=await page.evaluate(()=>{const header=document.querySelector(".ep-topbar").getBoundingClientRect(),footer=document.querySelector(".ig-bottom").getBoundingClientRect(),main=document.querySelector(".ep-main");const shown=el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(el).visibility!=="hidden"};const headings=[...main.querySelectorAll("h1")].filter(shown);return {hiddenHeading:headings.some(el=>el.getBoundingClientRect().top<header.bottom-2),oversizedKpis:[...main.querySelectorAll(".cc-kpi")].filter(shown).filter(el=>el.getBoundingClientRect().height>80).map(el=>el.textContent),navOverlap:footer.top<header.bottom};});
     assert.equal(defects.hiddenHeading,false,label+": heading behind header");
     assert.equal(defects.navOverlap,false,label+": fixed navigation overlap");
     assert.equal(defects.oversizedKpis.length,0,label+": oversized KPIs "+JSON.stringify(defects.oversizedKpis));
    }
    if(route==="events"){await page.locator(".emw").waitFor();assert.equal(await page.locator(".emw-kpis .cc-kpi").count(),4,label+": event KPIs missing");if(viewport.width<768&&email.startsWith("employee")){assert.equal(await page.locator(".evs-event-stat-strip").isVisible(),true);assert.equal(await page.locator(".emw-kpis").isVisible(),false);assert.ok(await page.locator(".evs-event-stat-strip").evaluate(el=>el.getBoundingClientRect().height<=44));assert.ok(await page.locator(".emw-toolbar").evaluate(el=>{const a=document.querySelector(".evs-event-stat-strip").getBoundingClientRect();return el.getBoundingClientRect().top-a.bottom<30;}),"Large blank gap after event KPIs");assert.ok(await page.locator(".emw-toolbar").evaluate(el=>el.getBoundingClientRect().bottom<innerHeight*.65),"Event filters below fold");}await page.getByRole("button",{name:"list view",exact:true}).click();assert.equal(await page.getByRole("button",{name:"list view",exact:true}).getAttribute("aria-pressed"),"true");await page.getByRole("button",{name:"calendar view",exact:true}).click();assert.equal(await page.locator(".emw-main .evd-calendar").count(),1);await page.getByRole("button",{name:"grid view",exact:true}).click();}
    if(route==="events"){const cards=await page.locator(".ed-tile-grid").evaluateAll(grids=>grids.map(g=>Array.from(g.querySelectorAll(".ed-tile")).map(c=>{const r=c.getBoundingClientRect(),b=c.querySelector(".cc-view-details")?.getBoundingClientRect();return {height:r.height,top:r.top,bottom:r.bottom,button:b?.bottom};}).filter(c=>c.height>0)));for(const group of cards){if(group.length>1)assert.ok(Math.max(...group.map(c=>c.height))-Math.min(...group.map(c=>c.height))<=2,label+": inconsistent event card heights");for(const c of group)for(const d of group)if(Math.abs(c.top-d.top)<=2&&c.button!==undefined&&d.button!==undefined)assert.ok(Math.abs(c.button-d.button)<=2,label+": event details buttons misaligned");}}
    if(route==="attendance"){await page.locator(".att-visual-grid").waitFor();assert.equal(await page.locator(".cc-att-event").count(),0,label+": old attendance rows");const cards=page.locator(".att-visual-card");if(await cards.count()){assert.ok(await cards.first().locator(".ed-cover").count(),label+": attendance image missing");const order=await cards.evaluateAll(els=>els.map(el=>({phase:el.dataset.phase,start:Date.parse(el.dataset.start),end:Date.parse(el.dataset.end),submitted:el.dataset.submitted==="true"})));const now=Date.now(),rank=e=>e.phase==="live"?0:e.phase==="upcoming"?(e.start-now<=7*86400000?1:3):e.submitted?4:2;for(let i=1;i<order.length;i++){const a=order[i-1],b=order[i];assert.ok(rank(a)<=rank(b),label+": attendance task order");if(rank(a)===rank(b)&&a.phase==="upcoming")assert.ok(a.start<=b.start,label+": upcoming attendance is not earliest-first");}}}
    assert.ok(Math.abs(dimensions.left-(dimensions.vw-dimensions.right))<=2,label+": content not centered "+JSON.stringify(dimensions));
    assert.ok(dimensions.right-dimensions.left>=dimensions.vw-2,label+": unused workspace width "+JSON.stringify(dimensions));
    assert.equal(dimensions.maxWidth,"none",label+": unexpected workspace cap");
    const gutter=viewport.width<=640?10:14;
    assert.ok(dimensions.padL===gutter&&dimensions.padR===gutter,label+": gutters differ from design contract "+JSON.stringify(dimensions));
    assert.ok(dimensions.scroll<=dimensions.vw+2,label+": horizontal page overflow "+JSON.stringify(dimensions));
    assert.equal(dimensions.overflow,0,label+": input overflow");
    if(route==="overview"&&!email.startsWith("employee")){assert.equal(await page.locator(".ard-kpis").count(),1,label+": scoped KPIs missing");assert.equal(await page.locator(".ard-grid").count(),1,label+": role dashboard missing");}
    if(email.startsWith("employee")&&route==="overview"&&viewport.width>=768){
     assert.equal(await page.locator(".cc-impact-chart").count(),3);
     if(viewport.width>=541){const heights=await page.locator(".cc-impact-chart").evaluateAll(els=>els.slice(0,2).map(e=>e.getBoundingClientRect().height));assert.ok(Math.max(...heights)-Math.min(...heights)<=2,label+": uneven paired impact card heights");}
     assert.equal(await page.locator(".evd-calendar").count(),1,label+": calendar missing");
     assert.equal(await page.locator(".evd-sidebar").count(),0,label+": unwanted employee sidebar");
     const month=await page.locator(".evd-calendar-head strong").textContent();await page.getByRole("button",{name:"Next month"}).click();assert.notEqual(await page.locator(".evd-calendar-head strong").textContent(),month);await page.getByRole("button",{name:"Previous month"}).click();assert.equal(await page.locator(".evd-calendar-head strong").textContent(),month);
     assert.ok(await page.locator(".cc-impact-track").evaluateAll(els=>els.every(el=>getComputedStyle(el).backgroundColor==="rgba(0, 0, 0, 0)")),label+": hours tracks falsely appear filled");
     assert.equal(await page.locator(".cc-chart-legend").first().evaluate(el=>getComputedStyle(el).overflowY),"visible");
     assert.ok(await page.locator(".cc-impact-grid").evaluate(el=>el.getBoundingClientRect().top<document.querySelector(".v3-list").getBoundingClientRect().top));
    }
    if(route==="profile"){
     assert.equal(await page.locator(".cc-profile-details").count(),1,label+": read-only profile missing");
     if(email.startsWith("employee")&&viewport.width>=768){await page.locator(".evb-profile-certificates").waitFor();assert.equal(await page.locator(".evb-profile-recognition .evb-summary").count(),1);assert.equal(await page.locator(".evb-profile-events").count(),1);}else if(!email.startsWith("employee"))assert.equal(await page.locator(".evb-profile-recognition").count(),0);
     assert.equal(await page.locator(".aw-profile-form").count(),0,label+": inputs shown before Edit");
     const inside=await page.locator(".cc-profile-summary").evaluate(el=>[...el.querySelectorAll("h2,p")].every(node=>node.getBoundingClientRect().right<=el.getBoundingClientRect().right+2));
     assert.ok(inside,label+": long name/email overflows profile card");
     if(viewport.width===1440||viewport.width===390){
      await page.getByRole("button",{name:"Edit profile"}).first().click();
      await page.locator(".aw-profile-form").waitFor();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"Profile editor overflows");
      if(viewport.width===390)await page.screenshot({path:"artifacts/client-ui/"+email.split("@")[0]+"-profile-edit-mobile.png"});
      await page.getByRole("button",{name:"Cancel"}).last().click();
      assert.equal(await page.locator(".aw-profile-form").count(),0,label+": Cancel left editor visible");
     }
    }
    if(route==="hierarchy"&&email.startsWith("country")){
     assert.ok(await page.locator(".cc-kpi-grid").count()>0,label+": missing location KPIs");
     assert.equal(await page.locator(".cc-location-form").count(),0,label+": setup form shown before Add state");
     assert.equal(await page.getByRole("button",{name:/Generate new temporary password/i}).count(),0,label+": unwanted reset action");
     if(viewport.width===1440){await page.getByRole("button",{name:/Add state/i}).first().click();assert.equal(await page.locator(".cc-location-form").count(),1,label+": Add state did not open form");assert.equal(await page.locator(".cc-location-form").getByLabel("Work email").count(),0,label+": account fields must not appear during state creation");await page.locator(".cc-location-form").getByLabel("State name").fill("CI Browser State");await page.locator(".cc-location-form").getByRole("button",{name:"Create state",exact:true}).click();await page.locator(".evs-hierarchy-next").waitFor();await page.locator(".evs-hierarchy-next").getByRole("button",{name:"Create state admin",exact:true}).click();await page.locator(".cc-location-form").getByLabel("Work email").waitFor();assert.match(await page.locator(".cc-location-form").innerText(),/Approved:/);await page.locator(".cc-location-form").getByRole("button",{name:"Cancel",exact:true}).click();assert.equal(await page.locator(".cc-location-form").count(),0);}
    }
    if(route==="people"&&(email.startsWith("country")||email.startsWith("state"))){
     assert.ok(await page.locator(".cc-kpi-grid").count()>0,label+": People summary missing");
     assert.ok(await page.locator(".cc-participation-donut").count()>0,label+": People chart missing");
     assert.equal(await page.locator(".cc-action-composer").count(),0,label+": Add employee form open by default");
     if(viewport.width===1440){await page.getByRole("button",{name:/Add employee/i}).first().click();assert.equal(await page.locator(".cc-action-composer").count(),1,label+": Add employee failed");}
    }
    if(route==="events"&&email.startsWith("state")&&viewport.width===1440){
     const create=page.getByRole("button",{name:/Create event/i});
     assert.equal(await create.count(),1,label+": State Admin missing Create event button");
     await create.click();
     await page.locator("form.ep-form").waitFor();
     assert.equal(await page.getByRole("button",{name:/Add speaker/i}).count(),0,label+": legacy speaker control returned");
     await page.locator(".ep-back").click();
     await page.locator('.ep-top-navigation button[data-view="events"][aria-current="page"]').waitFor();
    }
    if(route==="events"&&viewport.width===1440){
     const search=page.getByRole("searchbox",{name:"Search events",exact:true});
     await search.fill("__no_matching_event__");await page.getByRole("heading",{name:"No matching events"}).waitFor();await search.fill("");
     const filters=page.getByRole("button",{name:"Filters",exact:true});await filters.click();await page.locator(".emw-filters").waitFor();await filters.click();
     const cards=page.locator(".emw-grid .ed-tile");
     if(await cards.count()){
      const card=cards.first();await card.hover();await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector(".emw-grid .ed-tile:hover .ed-tile-hover")||document.querySelector(".emw-grid .ed-tile .ed-tile-hover")).opacity)>.9);
      await card.click();await page.waitForURL("**/events?event=*");await page.locator(".event-quick-actions").waitFor();
      const detail=page.url();
      const download=page.waitForEvent("download");await page.getByRole("button",{name:/Download calendar/}).click();assert.ok((await download).suggestedFilename().endsWith(".ics"));
      assert.match(await page.getByRole("link",{name:/Google Calendar/}).getAttribute("href"),/^https:\/\/calendar\.google\.com\//);
      await page.reload();await page.locator(".event-quick-actions").waitFor();assert.equal(page.url(),detail);
      await page.getByRole("button",{name:"Back to events",exact:true}).click();await page.locator(".emw-grid").waitFor();assert.equal(new URL(page.url()).search,"");
      await page.goBack();await page.locator(".event-quick-actions").waitFor();assert.equal(page.url(),detail);
      await page.goForward();await page.locator(".emw-grid").waitFor();
      await page.locator(".emw-grid .ed-tile").first().focus();await page.keyboard.press("Tab");await page.keyboard.press("Shift+Tab");assert.ok(await page.locator(".emw-grid .ed-tile").first().evaluate(el=>el.matches(":focus-visible")&&getComputedStyle(el).outlineStyle!=="none"));
      console.log("PASS event hover, details, calendar export, reload, back/forward, keyboard focus",email);
     }
    }
    if(route==="attendance"&&(viewport.width===1440||viewport.width===390)){const cards=page.locator(".att-visual-card");if(await cards.count()){await cards.first().click();await page.locator(".cc-att-table").waitFor();if(viewport.width===390)await page.screenshot({path:"artifacts/client-ui/"+email.split("@")[0]+"-attendance-detail-mobile.png"});await page.getByRole("button",{name:/Back to attendance/}).click();await page.locator(".att-visual-grid").waitFor();console.log("PASS attendance card and back",email);}}
    checked++;console.log("PASS",label);
   }
   if((email.startsWith("country")||email.startsWith("state"))&&(viewport.width===1440||viewport.width===390)){
    await page.locator(viewport.width<768?'.ig-bottom button[data-view="events"]':'.ep-top-navigation button[data-view="events"]').click();
    await page.getByRole("button",{name:/Create event/i}).first().click();
    const form=page.locator(".evs-event-form");await form.waitFor();
    assert.equal(await form.locator("details[open]").count(),0,"Optional event settings should be collapsed");
    assert.equal(await page.getByRole("button",{name:/Add speaker/i}).count(),0,"Event creation offers an unwanted speaker control");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"Compact event form overflows viewport");
    if(viewport.width===1440){
     await form.getByLabel("Event title").fill("CI compact event");
     await form.getByLabel("Description").fill("A fictional event for testing create and edit.");
     await form.getByLabel("Venue or address").fill("CI venue");
     await form.getByRole("button",{name:"Save draft",exact:true}).click();
     await page.locator(".ep-page-head h1").filter({hasText:"CI compact event"}).waitFor();
     await page.locator(".evs-detail-edit").getByRole("button",{name:"Edit event",exact:true}).click();
     await form.getByLabel("Event title").fill("CI compact event updated");
     await form.getByRole("button",{name:"Publish event",exact:true}).click();
     await page.locator(".ep-page-head h1").filter({hasText:"CI compact event updated"}).waitFor();
     await page.getByAltText("QR code for event registration").waitFor();
     assert.equal(await page.getByRole("link",{name:"Download QR"}).count(),1,"Published event automatically displays registration QR");
     await page.locator(".evs-detail-edit").getByRole("button",{name:"Edit event",exact:true}).click();
     await form.getByLabel("Description").fill("Updated published event.");
     await form.getByRole("button",{name:"Save changes",exact:true}).click();
     await page.locator(".ep-detail-copy").getByText("Updated published event.").waitFor();
    }
    console.log("PASS compact create/edit event form",email,viewport.width);
   }
   if(viewport.width===1440){
    const buttons=page.locator(".ep-top-navigation button.ep-nav-link");
    const count=await buttons.count();
    assert.ok(count>0,email+": no sidebar navigation buttons");
    for(let i=0;i<count;i++){
     await buttons.nth(i).click();
     await buttons.nth(i).waitFor({state:"visible"});
     await buttons.nth(i).and(page.locator('[aria-current="page"]')).waitFor({state:"visible"});
     assert.ok(new URL(page.url()).pathname!=="/",email+": sidebar click did not route");
    }
    console.log("PASS header navigation click-through",email,count);
    await page.getByRole("button",{name:"Open profile and settings"}).click();
    await page.getByRole("menuitem",{name:"Profile & settings"}).click();
    await page.locator(".cc-profile-details").waitFor();
    await page.goto(base+"/registrations");
    await page.waitForURL("**/overview");
    await page.locator('.ep-top-navigation button[data-view="home"][aria-current="page"]').waitFor();
    console.log("PASS profile menu and legacy registration redirect",email);
    if(email.startsWith("employee")){
     await page.goto(base+"/attendance");await page.waitForURL("**/overview");await page.locator(".cc-impact-grid").waitFor();
     const eventId=await page.evaluate(()=>{const data=JSON.parse(localStorage.getItem("elixir-events-data-v3"));const userId=localStorage.getItem("elixir-events-session-v2"),user=data.users.find(u=>u.id===userId);return data.events.find(e=>e.companyId===user.companyId&&e.status==="published"&&Date.parse(e.startsAt)>Date.now()&&(!e.deadline||Date.parse(e.deadline)>Date.now())&&!data.registrations.some(r=>r.eventId===e.id&&r.userId===userId&&["going","waitlisted"].includes(r.status))&&data.registrations.filter(r=>r.eventId===e.id&&r.status==="going").length<e.capacity)?.id;});
     assert.ok(eventId,"Missing eligible preview RSVP fixture");
     const detail=base+"/events?event="+encodeURIComponent(eventId);
     await page.getByRole("button",{name:"Open profile and settings"}).click();await page.getByRole("menuitem",{name:"Sign out"}).click();await page.waitForURL(base+"/");
     await page.goto(detail);await page.locator('input[autocomplete="username"]').fill(email);await page.locator('input[autocomplete="current-password"]').fill("Demo@2026!");await page.locator(".ep-auth-submit").click();
     await page.locator(".event-quick-actions").waitFor();assert.equal(page.url(),detail,"Login lost requested event");
     await context.grantPermissions(["clipboard-read","clipboard-write"]);await page.getByRole("button",{name:"Copy event link"}).click();await page.getByText("Link copied",{exact:true}).waitFor();assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),detail);
     await page.getByRole("button",{name:"Attend",exact:true}).click();await page.getByRole("dialog",{name:"Register for this event?"}).waitFor();await page.keyboard.press("Escape");await page.getByRole("dialog").waitFor({state:"detached"});assert.equal(await page.getByRole("button",{name:"Attend",exact:true}).evaluate(el=>el===document.activeElement),true);
     await page.getByRole("button",{name:"Attend",exact:true}).click();await page.getByRole("dialog").getByRole("button",{name:"Confirm registration",exact:true}).click();await page.getByRole("button",{name:"Cancel RSVP",exact:true}).waitFor();
     await page.getByRole("button",{name:"Cancel RSVP",exact:true}).click();await page.getByRole("dialog").getByRole("button",{name:"Cancel registration",exact:true}).click();await page.getByRole("button",{name:"Attend",exact:true}).waitFor();
     console.log("PASS permission redirect, sign-out, deep-link login, copy, RSVP cancel/confirm",email);
    }
   }
   assert.deepEqual(errors,[],email+": browser errors");
   pageErrors.push(...errors);
   await context.close();
  }
 }
 // Verify the actual attendance and certificate generation journey, in one demo browser.
 {
  const context=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true,reducedMotion:"reduce"});
  const page=await context.newPage();
  async function signIn(email){await page.goto(base+"/?auth=login");await page.locator('input[autocomplete="username"]').fill(email);await page.locator('input[autocomplete="current-password"]').fill("Demo@2026!");await page.locator(".ep-auth-submit").click();await page.locator(".ep-shell .ep-main").waitFor();}
  await signIn("state@elixir.example");
  assert.ok(await page.locator('.ig-bottom button[data-view="attendance"]').isVisible(),"Attendance missing from mobile primary navigation");
  const fixture=await page.evaluate(()=>{const data=JSON.parse(localStorage.getItem("elixir-events-data-v3"));const employee=data.users.find(u=>u.email==="employee@elixir.example");const event=data.events.find(e=>e.companyId===employee.companyId&&e.status==="published"&&Date.parse(e.endsAt)<=Date.now()&&data.registrations.some(r=>r.eventId===e.id&&r.userId===employee.id&&r.status==="going"));return event?{id:event.id,name:employee.fullName,employeeNumber:employee.employeeNumber,title:event.title}:null;});
  assert.ok(fixture,"Missing completed event attendance fixture");
  const detail=base+"/events?event="+encodeURIComponent(fixture.id);
  await page.goto(detail);await page.getByRole("button",{name:"Mark attendance",exact:true}).click();
  await page.waitForURL("**/attendance?event=*");
  await page.getByRole("row").filter({has:page.getByRole("cell",{name:fixture.employeeNumber,exact:true})}).getByRole("checkbox",{name:"Present: "+fixture.name,exact:true}).check();
  await page.getByRole("button",{name:/^(Submit|Update) attendance$/}).click();
  await page.getByText(/Attendance saved\./).waitFor();
  await page.getByRole("button",{name:"Upload certificate template"}).click();
  const input=page.locator('.evs-template-editor input[type="file"]');await input.waitFor();assert.ok(await page.getByRole("button",{name:"Use demo certificate design"}).isVisible(),"Built-in demo blank design missing");
  const png=await page.evaluate(()=>{const canvas=document.createElement("canvas");canvas.width=800;canvas.height=500;const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,800,500);ctx.fillStyle="#24563e";ctx.font="30px sans-serif";ctx.fillText("Certificate of Participation",180,90);return canvas.toDataURL("image/png").split(",")[1];});
  await input.setInputFiles({name:"sample-certificate.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
  await page.getByRole("button",{name:"Generate PDF preview"}).click();await page.getByRole("link",{name:"Open sample PDF"}).waitFor();
  await page.getByRole("button",{name:"Activate automatic certificates"}).click();await page.getByRole("dialog").getByRole("button",{name:"Activate",exact:true}).click();
  await page.getByText("Automatic certificates enabled",{exact:true}).waitFor();
  await page.getByRole("button",{name:"More navigation",exact:true}).click();await page.getByRole("button",{name:"Sign out",exact:true}).click();
  await signIn("employee@elixir.example");await page.goto(base+"/certificates");
  await page.getByRole("searchbox",{name:"Search certificates"}).fill(fixture.title);
  const row=page.locator(".evb-certificate-row").filter({hasText:fixture.title});await row.getByRole("button",{name:"Download PDF"}).waitFor();
  const download=page.waitForEvent("download");await row.getByRole("button",{name:"Download PDF"}).click();
  assert.ok((await download).suggestedFilename().endsWith(".pdf"),"Personalized certificate download missing");
  await page.getByRole("searchbox",{name:"Search certificates"}).fill("Community Health Awareness");
  const preset=page.locator(".evb-certificate-row").filter({hasText:"Community Health Awareness"});await preset.getByRole("button",{name:"Download PDF"}).waitFor();
  const presetDownload=page.waitForEvent("download");await preset.getByRole("button",{name:"Download PDF"}).click();assert.ok((await presetDownload).suggestedFilename().endsWith(".pdf"),"Seeded certificate did not download");
  console.log("PASS state admin attendance shortcut, mark and save, template upload, PDF preview, activation and employee certificate download");
  await context.close();
 }
 for(const route of ["/","/signup","/login","/apply","/admin/activate"]){
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.goto(base+route);
  await page.waitForLoadState("domcontentloaded");
  // Initial skeletons intentionally render before hydration. Measure the final public screen.
  if(route==="/")await page.locator(".landing-hero-main").waitFor({timeout:20000});
  else if(route==="/apply")await page.locator(".landing-mark").waitFor({timeout:20000});
  else if(route==="/signup")await page.locator('input[autocomplete="email"]').waitFor({timeout:20000});
  else if(route==="/login")await page.locator('input[autocomplete="username"]').waitFor({timeout:20000});
  await page.locator(".evs-skeleton").waitFor({state:"detached"});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),route+": public mobile overflow");
  if(route==="/"||route==="/apply"){
   const colors=await page.evaluate(()=>{
    const get=(selector,property)=>{const node=document.querySelector(selector);return node?getComputedStyle(node)[property]:null;};
    return {logo:get(".landing-mark","backgroundColor"),accent:get(".landing-brand-light","color"),action:get(".landing-signup","backgroundColor")};
   });
   if(route==="/")landingPalette=colors;
   else assert.deepEqual(colors,landingPalette,"Public application uses a different logo/accent/CTA palette");
   if(route==="/"){
    const hero=await page.locator(".landing-hero-main").evaluate(el=>{const r=el.getBoundingClientRect();return {top:r.top,opacity:Number(getComputedStyle(el).opacity)};});
    assert.ok(hero.opacity>.9,"Mobile landing hero begins invisible");
    assert.ok(hero.top<265,"Mobile landing hero has excessive empty space above the headline: "+JSON.stringify(hero));
   }
   await page.screenshot({path:"artifacts/client-ui/public-"+(route==="/"?"landing":"apply")+".png",fullPage:false});
  }
  if(route==="/apply"){
   assert.ok(await page.locator('form input[type="email"]').count()>0,"Company application contact email field missing");
   assert.ok(await page.locator('a[href="/"]').count()>0,"Company application has no main-site navigation");
  }
  if(route==="/"){
   assert.ok(await page.locator('a[href="/apply"]').count()>0,"Landing page does not link to company applications");
  }
  checked++;console.log("PASS public",route);await page.close();
 }
 for(const route of ["/","/apply"]){
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  await page.goto(base+route);await page.waitForLoadState("domcontentloaded");
  await page.locator(route==="/" ? ".landing-hero-main" : ".landing-mark").waitFor({timeout:20000});
  await page.locator(".evs-skeleton").waitFor({state:"detached"});
  await page.screenshot({path:"artifacts/client-ui/public-"+(route==="/"?"landing":"apply")+"-desktop.png",fullPage:false});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),route+": desktop overflow");
  checked++;await page.close();
 }
 // Hold client chunks so the server-rendered skeleton is observable before hydration.
 const skeletonPage=await browser.newPage({viewport:{width:390,height:844}});
 let releaseChunks;const chunkGate=new Promise(resolve=>{releaseChunks=resolve;});
 await skeletonPage.route("**/_next/static/chunks/**",async route=>{if(route.request().resourceType()==="script")await chunkGate;await route.continue();});
 try{
  await skeletonPage.goto(base+"/events",{waitUntil:"commit"});
  const skeleton=skeletonPage.locator('[data-skeleton="events"]');
  await skeleton.waitFor({state:"visible"});
  assert.equal(await skeleton.getAttribute("aria-busy"),"true");
  assert.equal(await skeleton.locator("button,input,a").count(),0,"Skeleton exposes nonfunctional controls");
  assert.ok(await skeletonPage.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),"Mobile skeleton overflows");
  await skeletonPage.emulateMedia({reducedMotion:"reduce"});
  assert.equal(await skeleton.locator(".evs-bone").first().evaluate(el=>getComputedStyle(el,"::after").animationName),"none");
  releaseChunks();
  await skeletonPage.locator('input[autocomplete="username"]').waitFor({timeout:20000});
  await skeleton.waitFor({state:"detached"});
  console.log("PASS initial route skeleton, reduced motion, mobile sizing and real content replacement");
 }finally{releaseChunks();await skeletonPage.close();}
 navigationMs.sort((a,b)=>a-b);
 const p95=navigationMs[Math.floor(.95*(navigationMs.length-1))]||0;
 console.log("Client audit:",JSON.stringify({pages:checked,roles:roles.length,viewports:viewportSizes.map(v=>v.width),navigationSampleCount:navigationMs.length,p50NavigationMs:navigationMs[Math.floor(.5*(navigationMs.length-1))]||0,p95NavigationMs:p95,browserErrors:pageErrors.length}));
 assert.ok(p95<20000,"CI navigation p95 exceeded 20s; inspect performance regression");
 console.log("Layout checks passed:",checked);
}finally{await browser.close();}
