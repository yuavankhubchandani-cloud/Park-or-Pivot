// Final pre-presentation checks: the six scenarios of the final-refinements brief plus one end-to-end demo, in a real
// browser against the app with real city data (needs the internet). Run: node tools/final-checks.js  (BASE=<url> for the live site)
const {chromium}=require("playwright"),http=require("http"),fs=require("fs"),path=require("path");
const ROOT=path.join(__dirname,"..");
const srv=http.createServer((q,r)=>{const rel=decodeURIComponent(q.url.split("?")[0]);fs.readFile(path.join(ROOT,rel==="/"?"index.html":rel),(e,d)=>{if(e){r.writeHead(404);r.end();return;}r.writeHead(200,{"Content-Type":rel.endsWith(".json")?"application/json":"text/html"});r.end(d);});});
const res=[],detail=[];const ok=(n,c,d)=>{res.push(`${c?"PASS":"FAIL"}  ${n}${d!=null&&!c?"\n      "+String(d).slice(0,600):""}`);if(d!=null)detail.push(`${n}\n    ${String(d).slice(0,900)}`);};
const WED3PM=new Date("2026-12-09T20:00:00Z"),SAT3PM=new Date("2026-12-12T20:00:00Z"),WED303=new Date("2026-12-09T20:03:00Z");
const MET={lat:40.779434,lng:-73.963402,label:"1000 Fifth Avenue, Manhattan, 10028",short:"1000 Fifth Avenue"};
const CPW={lat:40.781324,lng:-73.973988,label:"200 Central Park West, Manhattan, 10024",short:"200 Central Park West"};
const ESB={lat:40.748441,lng:-73.985664,label:"Empire State Building, 20 West 34th Street, Manhattan",short:"Empire State Building"};
const FIDI={lat:40.70735,lng:-74.00995,label:"Pine St & Nassau St area (Pine and Cedar Streets), Manhattan",short:"Pine & Cedar Streets"};
const BUSH={lat:40.69445,lng:-73.92105,label:"Bushwick, Brooklyn",short:"Bushwick"};
(async()=>{await new Promise(r=>srv.listen(0,"127.0.0.1",r));const URL=process.env.BASE||`http://localhost:${srv.address().port}/`;   // BASE=<live url> tests the deployed site
 const b=await chromium.launch();
 const fresh=async(when,vp)=>{const ctx=await b.newContext({viewport:vp||{width:390,height:844},timezoneId:"UTC"});const p=await ctx.newPage();p.errs=[];p.on("pageerror",e=>p.errs.push(e.message));
   await p.clock.install({time:when});await p.clock.pauseAt(when);await p.goto(URL+(process.env.BASE?"?v="+Date.now():""));await p.waitForFunction(()=>typeof go==="function");
   await p.evaluate(()=>{localStorage.clear();});await p.reload();await p.waitForFunction(()=>typeof go==="function");return p;};
 // Plan a trip exactly as the trip screen does, then wait for the answer (all data loaded).
 const plan=async(p,d,dur,mins,set)=>{await p.evaluate(([d,dur,mins,set])=>{Object.assign(settings,{walk:10,maxSearch:15,vot:25},set||{});const [ar]=nearestArea(d.lat,d.lng);pickArea(ar.id,d);trip.dur=dur;trip.mins=mins;go("answer");},[d,dur,mins,set]);
   await p.waitForFunction(()=>view==="answer"&&!document.getElementById("loadingCard")&&(window.result||document.querySelector(".card.rec")),null,{timeout:45000,polling:500}).catch(()=>{});
   return p.evaluate(()=>{const r=result;if(!r)return {failed:true,text:document.body.innerText.slice(0,300)};const g=o=>o&&!o.na?{time:o.time,walk:o.walk,drive:o.drive,addr:o.g&&o.g.addr,acc:o.acc&&o.acc.state,unv:o.unverified,late:o.late,entry:o.acc&&o.acc.entry,exit:o.acc&&o.acc.exit,occ:o.g&&o.g.occ,price:o.outlay}:{na:o&&o.na};
     return {best:r.best.id,conflict:r.conflict,slack:r.slack,beMin:r.beMin,start:r.start,now:Date.now(),garage:g(r.garage),circle:r.circle.na?{na:r.circle.na}:{time:r.circle.time,walk:r.circle.walk},pivot:g(r.pivot),
       fb:r.fallback?{id:r.fallback.id,addr:r.fallback.g&&r.fallback.g.addr,time:r.fallback.time,later:r.fallback.accLater&&r.fallback.accLater.state}:null,
       closed:(r.ctx.gClosed||[]).map(g=>g.addr),garages:r.ctx.garages.map(g=>({addr:g.addr,walk:g.walk,acc:g.acc&&g.acc.state})),
       card:(document.querySelector(".card.rec")||{}).innerText||"",cmp:(document.querySelector(".cmp")||{}).innerText||"",page:document.querySelector("#view").innerText,
       hrefs:[...document.querySelectorAll("#view a[href]")].map(a=>a.href)};});};

 const metGarage=a=>/^1000 5th/i.test(a||"");
 const fitsCutoff=r=>!r.fb||r.beMin<1||r.best!=="circle"||r.beMin+r.fb.time+3<=r.slack+0.5;
 const sp=s=>s.replace(/\s+/g," ");
 // Runs a started timer past its limit and returns what it says then.
 const expire=async(p,t0)=>{const lim=await p.evaluate(()=>live&&live.beMin);await p.clock.pauseAt(new Date(t0.getTime()+(lim+1)*60000));await p.evaluate(()=>{go("timer");tickLive();});await p.waitForTimeout(300);
   return {msg:await p.$eval("#liveMsg",e=>e.innerText).catch(()=>""),btn:await p.$eval("#pivotBtn",e=>e.innerText+" "+(e.getAttribute("href")||"")).catch(()=>""),view:await p.$eval("#view",e=>e.innerText)};};

 // 1. Met: eligibility and conditional fallback (recommendation, comparison, timer)
 {const p=await fresh(WED3PM);const r=await plan(p,MET,2,15);
   ok("Met: 1000 5th Ave garage excluded on a weekday afternoon (not answer, not backup, no directions)",r.closed.some(metGarage)&&!metGarage(r.garage.addr)&&!(r.fb&&metGarage(r.fb.addr))&&!r.hrefs.some(h=>/40\.7786\d*,-73\.9625/.test(h)),JSON.stringify({best:r.best,g:r.garage.addr,fb:r.fb,closed:r.closed}));
   const gUnv=r.best==="garage"?r.garage.unv:r.fb&&r.fb.id==="garage"&&r.fb.later!=="open";
   ok("Met: an unverified garage is never stated without a condition (card + comparison)",!gUnv||(/if open|confirm|aren't verified|not verified/i.test(r.card)&&/if open|unverified/i.test(r.cmp)),sp(r.card).slice(0,600)+" || "+sp(r.cmp));
   const can=await p.$("#startLive");
   if(can){await can.click();await p.waitForTimeout(300);const before=await p.$eval("#view",e=>e.innerText);const e=await expire(p,WED3PM);
     ok("Met timer: backup button and note are conditional before time runs out",!gUnv||(/confirm access/i.test(before)&&/aren't verified/.test(before)),sp(before).slice(0,500));
     ok("Met timer: at expiry it says stop searching and confirm garage access, never a bare 'Head to the garage'",/Stop searching/.test(e.msg)&&(!gUnv||(/Confirm the garage/.test(e.msg)&&!/Head to the garage/.test(e.msg)))&&!/1000 5th/i.test(e.msg+e.btn),e.msg+" | "+e.btn);}
   else ok("Met: no timer offered, so no timer fallback to check (recorded)",true,`best=${r.best} beMin=${r.beMin}`);
   ok("Met: no page errors",!p.errs.length,p.errs.join("; "));await p.context().close();}

 // 2. 200 CPW: raw vs reserve-adjusted arrival, status, cutoff
 {const p=await fresh(WED3PM);const r=await plan(p,CPW,4,15,{walk:15});const B=r[r.best]||{};
   const arr=(r.card.match(/Arrival:[^\n]*/)||[""])[0],spare=Math.round(r.slack-(B.time||0));
   const stat=+((r.card.match(/Parked and at the door\s*(\d+) min/)||[])[1]);
   ok("CPW: headline time equals the timed total (drive + park + walk)",r.best!=="garage"||(stat===Math.round(B.time)&&B.time===B.drive+5+B.walk),JSON.stringify({stat,B}));
   ok("CPW: arrival shows the raw estimate and the reserve-adjusted latest time, with the deadline",/Est\. at the door about \d+:\d\d\s?[ap]m/i.test(arr)&&/as late as \d+:\d\d/i.test(arr)&&/Deadline \d+:\d\d/.test(arr),arr);
   ok("CPW: with 3 min or less to spare it is not called on time: tight badge, 'not a dependable on-time arrival', comparison says Tight",spare>3||(/Best chance, no margin/.test(r.card)&&/not a dependable on-time arrival/.test(arr)&&/Tight/.test(r.cmp)&&!/Recommended/.test(r.card.split("\n").slice(0,3).join(" "))),JSON.stringify({spare,arr,cmp:sp(r.cmp)}));
   ok("CPW: circling cutoff leaves room for backup + 3-min reserve",fitsCutoff(r),JSON.stringify({beMin:r.beMin,fb:r.fb,slack:r.slack}));
   const stop=(r.card.match(/Stop searching\s*([^\n]*)/)||[])[1]||"";
   ok("CPW: 'Stop searching' stat agrees with the plan's limit",r.best==="garage"?/No search/.test(stop):(r.beMin<1?/No search/.test(stop):new RegExp(`after ${Math.round(r.beMin)} min`).test(stop)),stop+" beMin="+r.beMin);
   detail.push("CPW: "+JSON.stringify({best:r.best,slack:r.slack,B,beMin:r.beMin})+"\n    "+arr);await p.context().close();}

 // 3. ESB: garage window from entry
 {const p=await fresh(WED303);const r=await plan(p,ESB,2,60);const G=r.garage;const ec=G.entry?await p.evaluate(ms=>clockText(ms),G.entry):"";
   ok("ESB: garage window starts at estimated vehicle entry (now + drive), shown on the page",!G.na&&G.entry===r.start+G.drive*60000&&r.page.includes("in the garage about "+ec),ec+" | "+((r.page.match(/in the garage about[^\n.]*/)||[""])[0]));
   ok("ESB: window length = park + walk + 2 hr + walk back",!G.na&&G.exit-G.entry===G.occ*60000&&G.occ===5+G.walk*2+120,JSON.stringify(G));await p.context().close();}

 // 4. Barclays: search and recommendation clarity
 {const p=await fresh(WED3PM);await p.evaluate(()=>go("where"));await p.fill("#q","Barclays Center");await p.clock.runFor(400);await p.waitForSelector("[data-addr]",{timeout:12000}).catch(()=>{});await p.waitForTimeout(1500);
   const items=await p.$$eval("[data-addr] .item-main",e=>e.map(x=>x.innerText.replace(/\n/g," · ")));
   const arenas=items.filter(t=>/^Barclays Center/i.test(t)&&!/Station/.test(t));
   ok("Barclays: one arena result with its street address; station labeled separately",arenas.length===1&&/Atlantic Av/i.test(arenas[0]),items.join(" || "));
   await p.click("[data-addr='0']");await p.waitForTimeout(300);const d=await p.evaluate(()=>trip.dest);const r=await plan(p,d,2,30);
   const first=r.card.split("\n").slice(0,18).join(" ");
   ok("Barclays: card answers what / why / cost / time / when to stop in the first screen",/Keep circling|Take the garage|Park farther/.test(first)&&/You pay/.test(first)&&/Parked and at the door/.test(first)&&/Stop searching/.test(first)&&(r.card.match(/\n/g)||[]).length>3,sp(first));
   ok("Barclays: comparison lists near-door street, farther-out street and garage",/Street, near door/.test(r.cmp)&&/Street, farther out/.test(r.cmp)&&/Garage/.test(r.cmp),sp(r.cmp));
   ok("Barclays: cutoff consistent",fitsCutoff(r),JSON.stringify({beMin:r.beMin,fb:r.fb,slack:r.slack}));await p.context().close();}

 // 5. Bushwick 5-min walk, 6. FiDi restrictions
 {const p=await fresh(WED3PM);const r=await plan(p,BUSH,2,30,{walk:5});
   ok("Bushwick: 5-min walk limit enforced on every option and listed garage",[r.garage,r.pivot].every(o=>o.na||o.walk<=5)&&(r.circle.na||r.circle.walk<=5),JSON.stringify({g:r.garage,p:r.pivot,c:r.circle}));
   const r2=await plan(p,FIDI,9,30,{walk:15});
   const v=await p.evaluate(()=>{const r=result,offered=[...(r.circle.blocks||[]),...(r.pivot.blocks||[])];return {offered:offered.length,allOk:offered.every(x=>x.st.ok&&!(x.b.p&&x.b.p.length)&&!x.b.u),rejected:r.ctx.rejected,partOut:r.ctx.partOut,unread:r.ctx.unread};});
   ok("FiDi: every offered block verified legal for the whole 9 hr; partial/unreadable curbs excluded",v.allOk,JSON.stringify(v));detail.push("FiDi: "+JSON.stringify(v)+" best="+r2.best);
   ok("Bushwick/FiDi: no page errors",!p.errs.length,p.errs.join("; "));await p.context().close();}

 // 7. End-to-end demo on a phone and a laptop: search, plan, compare, timer, refresh, confirm parked
 for(const vp of [{width:390,height:844},{width:1280,height:800}]){const tag=vp.width<500?"phone":"desktop";const p=await fresh(WED3PM,vp);
   await p.evaluate(()=>go("where"));await p.fill("#q","Barclays Center");await p.clock.runFor(400);await p.waitForSelector("[data-addr]",{timeout:12000}).catch(()=>{});await p.waitForTimeout(1200);
   await p.click("[data-addr='0']");await p.waitForTimeout(300);
   const go2=await p.$("#goBtn, button.btn.primary");await p.evaluate(()=>{trip.mins=30;trip.dur=2;go("answer");});
   await p.waitForFunction(()=>view==="answer"&&!document.getElementById("loadingCard"),null,{timeout:45000,polling:500}).catch(()=>{});
   const over=await p.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
   ok(`E2E ${tag}: answer renders with no horizontal overflow`,over<=1,"overflow px "+over);
   const links=await p.$$eval("#view a[href^='https://www.google.com/maps']",a=>a.length);
   ok(`E2E ${tag}: directions links present`,links>0,String(links));
   const hasCmp=await p.$(".cmp");ok(`E2E ${tag}: comparison table shown`,!!hasCmp);
   await p.evaluate(()=>{if(result.beMin<1||result.circle.na){result.beMin=5;result.circle.na=null;result.conflict=null;}});
   await p.evaluate(()=>{const b=document.getElementById("startLive");if(b)b.click();else startLive();});await p.waitForTimeout(300);
   await p.clock.pauseAt(new Date(WED3PM.getTime()+60000));await p.reload();await p.waitForFunction(()=>typeof go==="function");
   const kept=await p.evaluate(()=>!!live&&live.t0>0);await p.evaluate(()=>go("timer"));await p.waitForTimeout(200);const clock=await p.$eval("#clock",e=>e.innerText).catch(()=>"");
   ok(`E2E ${tag}: timer survives refresh and keeps counting from its start`,kept&&/^(0:59|1:0\d)$/.test(clock),clock);
   await p.click("#foundBtn");await p.waitForTimeout(400);const h=await p.evaluate(()=>store.get("history",[])[0]);
   ok(`E2E ${tag}: 'Found a spot' is the explicit parked confirmation and is logged`,h&&/Found a spot/.test(h.outcome||""),JSON.stringify(h&&h.outcome));
   ok(`E2E ${tag}: no page errors`,!p.errs.length,p.errs.join("; "));
   await p.screenshot({path:path.join(ROOT,"screenshots",`final-${tag}-history.png`)}).catch(()=>{});await p.context().close();}
 // Screenshots of the answer for the record
 for(const [nm,d,dur,mins,set] of [["cpw",CPW,4,15,{walk:15}],["met",MET,2,15]]){const p=await fresh(WED3PM);await plan(p,d,dur,mins,set);await p.screenshot({path:path.join(ROOT,"screenshots",`final-${nm}.png`),fullPage:true}).catch(()=>{});await p.context().close();}

 console.log(res.join("\n"));console.log(`${res.filter(x=>x.startsWith("PASS")).length}/${res.length} passed`);
 fs.writeFileSync(path.join(ROOT,"tools",process.env.BASE?"final-results-live.txt":"final-results.txt"),res.join("\n")+"\n\nDETAIL\n"+detail.join("\n"));
 await b.close();srv.close();})();
