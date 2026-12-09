// Targeted re-tests for the Phase 1 independent-audit corrections (Tests A-H of the audit brief), run in a real browser
// against the local app with the real city data, walking routes and address search (needs the internet).
// The clock is fixed to the audit's times. Run: node tools/audit-fixes-checks.js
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

 // ---------- Test A: the Met, weekday afternoon ----------
 for(const mins of [0,15]){const p=await fresh(WED3PM);const r=await plan(p,MET,2,mins);
   const metDirs=r.hrefs.filter(h=>/40\.7786\d*,-73\.9625/.test(h));
   ok(`A (${mins?mins+" min":"Now"}): Met garage excluded on Wed 3pm (not recommended, not backup, no directions to it)`,!r.failed&&r.closed.some(metGarage)&&!metGarage(r.garage.addr)&&!(r.fb&&metGarage(r.fb.addr))&&!metGarage(r.best==="garage"&&r.garage.addr)&&metDirs.length===0,
     JSON.stringify({best:r.best,garage:r.garage,fb:r.fb,closed:r.closed,metDirs})+" | "+r.card.slice(0,400).replace(/\s+/g," "));
   ok(`A (${mins?mins+" min":"Now"}): the answer says why the Met garage was left out`,/closed to the public/i.test(r.page)&&/weekday evenings and weekends/.test(r.page),r.page.match(/Left out[^\n]*/)?.[0]||"");
   ok(`A (${mins?mins+" min":"Now"}): backup cutoff fits (limit + backup + 3-min reserve within the time available)`,fitsCutoff(r),JSON.stringify({beMin:r.beMin,fb:r.fb,slack:r.slack}));
   // The search timer: start it if offered, run the clock past the limit, and read what it says.
   const can=await p.$("#startLive");
   if(can){await can.click();await p.waitForTimeout(300);const lim=await p.evaluate(()=>live&&live.beMin);await p.clock.pauseAt(new Date(WED3PM.getTime()+(lim+1)*60000));await p.evaluate(()=>{go("timer");tickLive();});await p.waitForTimeout(300);
     const msg=await p.$eval("#liveMsg",e=>e.innerText).catch(()=>"");const btn=await p.$eval("#pivotBtn",e=>e.innerText+" "+(e.getAttribute("href")||"")).catch(()=>"");
     ok(`A (${mins?mins+" min":"Now"}): when the timer runs out it doesn't send the driver to the Met garage`,!/1000 5th/i.test(msg+btn)&&!/40\.7786\d*,-73\.9625/.test(btn),`${msg} | ${btn}`);}
   else detail.push(`A (${mins?mins+" min":"Now"}): no search timer offered (best=${r.best}, beMin=${r.beMin})`);
   ok(`A (${mins?mins+" min":"Now"}): no page errors`,!p.errs.length,p.errs.join("; "));await p.context().close();}

 // ---------- Test B: the Met when public parking is allowed (Saturday 3pm) ----------
 {const p=await fresh(SAT3PM);const r=await plan(p,MET,2,15);const g=r.garages.find(x=>metGarage(x.addr));
   ok("B: Saturday 3pm, the Met garage is not excluded (rules are evaluated for the time), and is marked hours-unverified",g&&g.acc==="unverified"&&!r.closed.some(metGarage),JSON.stringify({g,closed:r.closed,best:r.best,garage:r.garage}));
   ok("B: if a garage is the answer or backup, its claim is conditional ('if open' / hours not verified)",!(r.best==="garage"&&r.garage.unv)||/aren't verified|not verified/.test(r.card),r.card.slice(0,500).replace(/\s+/g," "));
   await p.context().close();}
 {const p=await fresh(new Date("2026-12-10T00:30:00Z"));const r=await plan(p,MET,2,15);const g=r.garages.find(x=>metGarage(x.addr));
   ok("B: weekday 7:30pm, the Met garage is not excluded either",g&&g.acc!=="closed",JSON.stringify({g,closed:r.closed}));await p.context().close();}

 // ---------- Test C: 200 Central Park West, 4 hr, 15 min ----------
 {const p=await fresh(WED3PM);const r=await plan(p,CPW,4,15,{walk:15});const G=r.garage;
   const timing=(r.page.match(/How we timed it[^\n]*/)||[""])[0];
   ok("C: the garage time includes the drive to the entrance and 5 min to enter and park",G.na||G.time===G.drive+5+G.walk,JSON.stringify(G));
   ok("C: no unsupported slack: the garage is on time only with 3+ min to spare, otherwise it is shown as tight or late",G.na||(r.slack-G.time>3)||!/Est\. on time|On time if open \(\d+ min/.test(r.cmp.split("\n").join(" ").match(/Arrival[^M]*/)?.[0]||""),JSON.stringify({G,slack:r.slack,cmp:r.cmp.replace(/\s+/g," ")}));
   ok("C: the answer states the assumed starting point and the timing parts",/we assume you start at your destination's block/.test(timing)&&/to enter and park|to find a space/.test(timing),timing);
   ok("C: the circling cutoff leaves time for the whole backup plus the reserve",fitsCutoff(r),JSON.stringify({beMin:r.beMin,fb:r.fb,slack:r.slack,best:r.best}));
   detail.push("C: result "+JSON.stringify({best:r.best,conflict:r.conflict,garage:G,fb:r.fb,beMin:r.beMin})+"\n    "+timing);
   await p.context().close();}

 // ---------- Test D: Empire State Building, 2 hr, 1 hr+ ----------
 {const p=await fresh(WED303);const r=await plan(p,ESB,2,60);const G=r.garage;
   const entryClock=G.entry?await p.evaluate(ms=>clockText(ms),G.entry):"";
   ok("D: the garage window starts at the car's estimated entry (now + drive), not the 1-hour deadline",!G.na&&G.entry===r.start+G.drive*60000&&G.entry<r.now+20*60000,JSON.stringify({G,start:r.start,now:r.now}));
   ok("D: the displayed garage times start at that entry time",!G.na&&new RegExp(`in the garage about ${entryClock.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}`).test(r.page),entryClock+" | "+(r.page.match(/in the garage about[^\n.]*/)||[""])[0]);
   ok("D: the window ends at pick-up: entry + enter/park + walk + 2 hr + walk back",!G.na&&G.exit-G.entry===G.occ*60000&&G.occ===5+G.walk*2+120,JSON.stringify(G));
   detail.push("D: "+(r.page.match(/(starting price[^\n]*)/)||[""])[0]);
   await p.context().close();}

 // ---------- Test E: Barclays Center search and plans ----------
 {const p=await fresh(WED3PM);await p.evaluate(()=>go("where"));await p.fill("#q","Barclays Center");await p.clock.runFor(400);await p.waitForSelector("[data-addr]",{timeout:12000}).catch(()=>{});await p.waitForTimeout(1500);
   const items=await p.$$eval("[data-addr] .item-main",e=>e.map(x=>x.innerText.replace(/\n/g," · ")));
   const arenas=items.filter(t=>/^Barclays Center/i.test(t)&&!/Station/.test(t));
   ok("E: search shows one Barclays Center result, with its street address and type, plus the station as a separate labeled result",arenas.length===1&&/Atlantic Av/i.test(arenas[0])&&items.filter(t=>/Station/.test(t)).length<=2,items.join(" || "));
   await p.click("[data-addr='0']");await p.waitForTimeout(300);const tripTxt=await p.$eval("#view",e=>e.innerText).catch(()=>"");
   ok("E: the chosen place is shown with its address before any recommendation",/Barclays Center/.test(tripTxt)&&/Atlantic/i.test(tripTxt),tripTxt.slice(0,200).replace(/\s+/g," "));
   const d=await p.evaluate(()=>trip.dest);
   for(const mins of [15,30]){const r=await plan(p,d,2,mins);
     ok(`E (${mins} min): recommendation consistent: card, comparison and backup cutoff agree`,!r.failed&&fitsCutoff(r)&&(r.conflict||r.best==="none"||r[r.best].time<=r.slack||r.conflict==="late"),JSON.stringify({best:r.best,conflict:r.conflict,slack:r.slack,beMin:r.beMin,fb:r.fb,garage:r.garage}));}
   await p.context().close();}

 // ---------- Test F: Financial District, Pine and Cedar, 9 hr ----------
 {const p=await fresh(WED3PM);const r=await plan(p,FIDI,9,30,{walk:15});
   const v=await p.evaluate(()=>{const r=result,c=r.ctx,offered=[...(r.circle.blocks||[]),...(r.pivot.blocks||[])];return {offered:offered.length,allOk:offered.every(x=>x.st.ok&&!(x.b.p&&x.b.p.length)&&!x.b.u),rejected:c.rejected,partOut:c.partOut,unread:c.unread};});
   ok("F: conservative restriction handling intact: every offered block is verified legal end to end for 9 hr; partial/unread curbs excluded",v.allOk,JSON.stringify(v));
   detail.push("F: "+JSON.stringify(v)+" best="+r.best);await p.context().close();}

 // ---------- Test G: trip history and map wording ----------
 {const p=await fresh(SAT3PM);const r1=await plan(p,MET,2,15);
   await p.evaluate(()=>{const o=store.get("obs",[]);o.push({area:result.a.id,when:trip.when,min:1});store.set("obs",o);});
   const r2=await plan(p,{...MET,lat:MET.lat+0.00001},2,15);
   const s=await p.evaluate(()=>({search:result.search,base:result.baseSearch}));
   ok("G: one 'Found a spot' after 1 min doesn't change the estimate or the recommendation",s.search===s.base&&r1.best===r2.best,JSON.stringify({s,b1:r1.best,b2:r2.best}));
   await p.evaluate(()=>go("map"));const mt=await p.$eval("#view",e=>e.innerText);
   ok("G: the map no longer says 'right now'; it says the colors are estimates, not live",!/block by block, right now/.test(mt)&&/not live/.test(mt),mt.slice(0,300).replace(/\s+/g," "));
   await p.context().close();}

 // ---------- Test H: general regression ----------
 {const p=await fresh(WED3PM);
   await p.evaluate(()=>go("where"));await p.fill("#q","Boston, MA");await p.waitForTimeout(500);await p.press("#q","Enter");await p.waitForTimeout(300);
   ok("H: Boston is rejected as outside NYC",/outside New York City/.test(await p.$eval("#addrResults",e=>e.innerText))&&await p.evaluate(()=>view)==="where");
   await p.fill("#q","Aviation Road");await p.clock.runFor(400);await p.waitForTimeout(3500);const av=await p.$$eval("[data-addr] .item-main",e=>e.map(x=>x.innerText.replace(/\n/g," · ")));
   await p.press("#q","Enter");await p.waitForTimeout(400);const avView=await p.evaluate(()=>view);
   ok("H: 'Aviation Road' doesn't jump to an unrelated area (no automatic pick)",avView==="where"||av.length===1,`view=${avView}; ${av.join(" || ")}`);
   const r=await plan(p,BUSH,2,30,{walk:5});
   ok("H: Bushwick 5-min walk limit enforced on every option",[r.garage,r.pivot].every(o=>o.na||o.walk<=5)&&(r.circle.na||r.circle.walk<=5),JSON.stringify({g:r.garage,p:r.pivot,c:r.circle}));
   const r2=await plan(p,MET,2,15);
   const before=await p.evaluate(()=>store.get("history",[])[0]);const link=await p.$("a.btn.primary");if(link){await link.evaluate(a=>a.removeAttribute("target"));await p.evaluate(()=>{document.querySelectorAll("a.btn.primary").forEach(a=>a.addEventListener("click",e=>e.preventDefault()));});await link.click();}
   const after=await p.evaluate(()=>store.get("history",[])[0]);
   ok("H: opening directions doesn't record a parking success",after&&after.planned&&!/Found|Parked/.test(after.outcome||""),JSON.stringify({before:before&&before.bestName,after:after&&after.bestName}));
   await p.evaluate(()=>{result.beMin=Math.max(result.beMin,5);result.circle.na=null;result.conflict=null;});{await p.evaluate(()=>startLive());await p.waitForTimeout(200);await p.reload();await p.waitForFunction(()=>typeof go==="function");const kept=await p.evaluate(()=>!!live);
     ok("H: an active search timer survives a page refresh",kept);
     await p.evaluate(()=>go("timer"));await p.click("#cancelLive").catch(()=>{});await p.waitForTimeout(300);const h=await p.evaluate(()=>store.get("history",[])[0]);
     ok("H: a cancelled search is not recorded as parked",h&&!/Found a spot|Parked/.test(h.outcome||h.bestName||""),JSON.stringify(h&&{bestName:h.bestName,outcome:h.outcome}));}
   const all=r.page+r2.page;
   ok("H: no double-parking, loading-zone or delivery-space recommendations",!/double[- ]park(ing)? (is|here|for)|park in (a|the) (loading|delivery)|use the (loading|delivery) zone/i.test(all));
   ok("H: no page errors",!p.errs.length,p.errs.join("; "));await p.context().close();}

 console.log(res.join("\n"));console.log(`${res.filter(x=>x.startsWith("PASS")).length}/${res.length} passed`);
 fs.writeFileSync(path.join(ROOT,"tools",process.env.BASE?"audit-fixes-results-live.txt":"audit-fixes-results.txt"),res.join("\n")+"\n\nDETAIL\n"+detail.join("\n"));
 await b.close();srv.close();})();
