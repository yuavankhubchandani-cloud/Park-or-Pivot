// Phase 4 checks: field outcome logging, trip-log export, delete-all, stale timer confirmation, refresh during a search,
// offline and routing failures, location privacy, timer safety notes, no secrets. Run: node tools/phase4-checks.js
const {chromium}=require("playwright"),http=require("http"),fs=require("fs"),path=require("path");
const ROOT=path.join(__dirname,"..");
const srv=http.createServer((q,r)=>{const rel=decodeURIComponent(q.url.split("?")[0]);fs.readFile(path.join(ROOT,rel==="/"?"index.html":rel),(e,d)=>{if(e){r.writeHead(404);r.end();return;}r.writeHead(200,{"Content-Type":rel.endsWith(".json")?"application/json":rel.endsWith(".png")?"image/png":"text/html"});r.end(d);});});
const res=[];const ok=(n,c,d)=>res.push(`${c?"PASS":"FAIL"}  ${n}${d?"\n      "+String(d).slice(0,420):""}`);
(async()=>{await new Promise(r=>srv.listen(0,"127.0.0.1",r));const URL=`http://localhost:${srv.address().port}/`;const b=await chromium.launch();
 const open=async(o={})=>{const ctx=await b.newContext(Object.assign({viewport:{width:390,height:844},acceptDownloads:true},o.ctx||{}));const p=await ctx.newPage();const errs=[],reqs=[];
   p.on("pageerror",e=>errs.push(e.message));p.on("request",q=>reqs.push(q.url()));
   if(o.clock)await p.clock.setFixedTime(new Date(o.clock));
   await p.addInitScript(s=>{try{if(!localStorage.getItem("pop_settings"))localStorage.setItem("pop_settings",JSON.stringify(s));}catch(e){}},{vot:25,walk:15,mode:"car",maxSearch:15});
   await p.goto(URL);await p.waitForFunction(()=>typeof go==="function");return {p,ctx,errs,reqs};};
 const ready=p=>p.waitForFunction(()=>view==="answer"&&!document.querySelector("#loadingCard"),null,{timeout:40000});
 const plan=(p,area,mins)=>p.evaluate(([a,m])=>{trip.area=a;trip.dest=null;trip.dur=2;trip.mins=m;trip.lead=0;trip.by=null;trip.hid=null;go("answer");},[area,mins]);

 // 1-3. A planned trip stores the recommendation and predictions; the field card records what happened, or a skip
 {const {p,ctx,errs}=await open();
  await p.evaluate(()=>{store.set("history",[]);store.set("obs",[]);});await plan(p,"uws",30);await ready(p);
  const e=await p.evaluate(()=>({h:store.get("history",[])[0],best:result.best.id}));
  ok("A plan records the app's recommendation and its predicted search, walk and payment",e.h&&e.h.rec===e.best&&e.h.pred&&["search","walk","pay","limit"].every(k=>typeof e.h.pred[k]==="number"),JSON.stringify(e.h&&{rec:e.h.rec,pred:e.h.pred}));
  await p.evaluate(()=>go("history"));await p.waitForSelector("#fieldCard");
  await p.click('[data-fq="parked"] [data-v="garage"]');await p.click('[data-fq="followed"] [data-v="yes"]');await p.fill("#fPaid","31");await p.fill("#fWalk","4");
  await p.click('[data-fq="again"] [data-v="maybe"]');   // a later tap must keep the numbers typed before it
  await p.click("#fieldSave");
  const f=await p.evaluate(()=>({field:store.get("history",[])[0].field,card:!!document.querySelector("#fieldCard"),sent:0}));
  ok("Field card saves what actually happened (and keeps typed numbers across taps); it then goes away",f.field&&f.field.parked==="garage"&&f.field.followed==="yes"&&f.field.paid===31&&f.field.walk===4&&f.field.again==="maybe"&&!f.card,JSON.stringify(f));
  await plan(p,"bushwick",60);await ready(p);await p.evaluate(()=>go("history"));await p.waitForSelector("#fieldCard");await p.click("#fieldSkip");
  const s=await p.evaluate(()=>store.get("history",[])[0].field);
  ok("Skip records a skip and asks nothing more",s&&s.skipped===true&&!(await p.$("#fieldCard")),JSON.stringify(s));
  // timer result keeps the plan's recommendation, and the card pre-fills the timed search
  await p.evaluate(()=>store.set("history",[]));await plan(p,"bushwick",60);await ready(p);const can=await p.$("#startLive");
  if(can){await can.click();await p.waitForSelector("#foundBtn");await p.evaluate(()=>{live.t0-=7*60000;store.set("live",live);});await p.click("#foundBtn");await p.waitForSelector("#fieldCard");}
  const t=await p.evaluate(()=>({h:store.get("history",[])[0],pre:document.querySelector("#fSearch")&&document.querySelector("#fSearch").value}));
  ok("A timer result keeps the plan's recommendation and pre-fills the measured search time",!can||(t.h.rec&&t.h.pred&&t.h.searched===7&&t.pre==="7"),JSON.stringify({can:!!can,rec:t.h&&t.h.rec,searched:t.h&&t.h.searched,pre:t.pre}));
  ok("Field logging: no page errors",!errs.length,errs.join("; "));await ctx.close();}

 // 4-5. Export and delete-all
 {const {p,ctx,reqs}=await open();
  await p.evaluate(()=>{store.set("history",[{id:"a",trip:{area:"uws",dest:null,dur:2,mins:30},bestName:"Planned: Take the garage",planned:true,rec:"garage",pred:{search:0,walk:3,pay:30,limit:0},field:{parked:"garage",paid:28},t:Date.now()},{id:"s",sample:true,trip:{area:"uws",dur:2,mins:30},bestName:"x",t:Date.now()}]);store.set("obs",[{area:"uws",when:"wkdayEve",min:9}]);go("settings");});
  const n0=reqs.length;const [dl]=await Promise.all([p.waitForEvent("download"),p.click("#exportBtn")]);
  const j=JSON.parse(fs.readFileSync(await dl.path(),"utf8"));const ext=reqs.slice(n0).filter(u=>!u.startsWith(URL)&&!u.startsWith("blob:"));
  ok("Download my trip log: a local JSON file with real trips, outcomes and searches, no sample trips, nothing sent",/^park-or-pivot-trips-\d{4}-\d\d-\d\d\.json$/.test(dl.suggestedFilename())&&j.trips.length===1&&j.trips[0].field.paid===28&&j.searches.length===1&&!ext.length,JSON.stringify({name:dl.suggestedFilename(),trips:j.trips.length,ext}));
  p.once("dialog",d=>d.accept());await p.click("#wipeBtn");await p.waitForLoadState("load");await p.waitForFunction(()=>typeof go==="function");
  const left=await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith("pop_")&&k!=="pop_settings"));   // the test's own init script re-adds settings on reload
  const text=await p.evaluate(()=>(go("history"),document.querySelector(".screen").innerText));
  ok("Delete all data (after confirming) removes trips, searches and saved state",!left.length&&/No trips yet/.test(text),JSON.stringify(left));
  await p.evaluate(()=>{store.set("history",[{id:"k",trip:{area:"uws",dur:2,mins:30},bestName:"x",t:Date.now()}]);go("settings");});
  p.once("dialog",d=>d.dismiss());await p.click("#wipeBtn");
  ok("Delete all data: cancelling the confirmation keeps everything",await p.evaluate(()=>store.get("history",[]).length===1));await ctx.close();}

 // 6-8. Timer: refresh mid-search, stale search needs confirmation, safety note
 {const {p,ctx}=await open();
  await plan(p,"bushwick",60);await ready(p);const can=await p.$("#startLive");
  if(can){await can.click();await p.waitForSelector("#foundBtn");
    const note=await p.$eval(".screen",e=>e.innerText);
    ok("Timer screen says not to use it while driving and that background alerts aren't guaranteed",/Don't tap or read the screen while you're driving/.test(note)&&/aren't guaranteed/.test(note));
    await p.evaluate(()=>{live.t0-=3*60000;store.set("live",live);});await p.reload();await p.waitForSelector("#clock");await p.waitForTimeout(1200);
    const c=await p.$eval("#clock",e=>e.textContent);
    ok("Refreshing during a search returns to the timer with the right elapsed time",/^3:0\d$/.test(c),c);
    await p.evaluate(()=>{live.t0-=(live.beMin+45)*60000;store.set("live",live);});await p.reload();await p.waitForFunction(()=>typeof go==="function");
    const st=await p.evaluate(()=>({conf:!!document.querySelector("#keepLive"),found:!!document.querySelector("#foundBtn"),text:document.querySelector(".screen").innerText}));
    await p.click("#keepLive");const kept=await p.evaluate(()=>!!document.querySelector("#foundBtn")&&live.ok===true);
    await p.evaluate(()=>{live.ok=false;store.set("live",live);render();});await p.click("#endStale");
    const h=await p.evaluate(()=>({o:store.get("history",[])[0].outcome,live:store.get("live",null)}));
    ok("A search reopened long after its limit asks first; Yes resumes, No ends it without counting as parked",st.conf&&!st.found&&/Are you still searching/.test(st.text)&&kept&&/^Timer ended when reopened/.test(h.o)&&!h.live,JSON.stringify({st:{conf:st.conf,found:st.found},kept,h}));}
  else ok("Timer checks (no street timer offered for this trip)",false,"no #startLive");
  await ctx.close();}

 // 9-10. Offline and routing failure
 {const {p,ctx,errs}=await open();
  await ctx.setOffline(true);await plan(p,"astoria",30);
  await p.waitForFunction(()=>/You're offline/.test(document.querySelector(".screen").innerText),null,{timeout:30000}).catch(()=>{});
  const off=await p.evaluate(()=>({t:document.querySelector(".screen").innerText,retry:!!document.querySelector("#retryLoad"),rec:!!document.querySelector(".rec")}));
  await ctx.setOffline(false);await p.click("#retryLoad").catch(()=>{});
  let back=false;try{await ready(p);back=await p.evaluate(()=>!!document.querySelector(".rec"));}catch(e){}
  ok("Offline: says so, shows no made-up answer, and Try again works once back online",/You're offline/.test(off.t)&&/Nothing is guessed/.test(off.t)&&off.retry&&!off.rec&&back,JSON.stringify({retry:off.retry,rec:off.rec,back,t:off.t.slice(0,160)}));
  ok("Offline: no page errors",!errs.filter(e=>!/fetch|network/i.test(e)).length,errs.join("; "));await ctx.close();}
 {const {p,ctx}=await open();
  await p.route(/routing\.openstreetmap\.de|valhalla1\.openstreetmap\.de/,r=>r.abort());await plan(p,"parkslope",30);await ready(p);
  const r=await p.evaluate(()=>({rec:!!document.querySelector(".rec"),est:[result.circle,result.garage,result.pivot].filter(o=>!o.na).every(o=>o.est||o.id==="circle"&&o.blocks&&o.blocks.every(b=>b.est)),t:document.querySelector(".screen").textContent}));
  ok("Walking-route services down: still answers, with walks marked as estimates",r.rec&&r.est&&/estimate/i.test(r.t),JSON.stringify({rec:r.rec,est:r.est}));await ctx.close();}

 {const {p,ctx}=await open();
  await p.route(/data\/tiles\//,r=>r.abort());await plan(p,"astoria",30);await ready(p);
  const r1=await p.evaluate(()=>({signs:result.ctx.signs,best:result.conflict?null:result.best.id,t:document.querySelector(".rec")?document.querySelector(".rec").textContent:""}));
  await p.unroute(/data\/tiles\//);await plan(p,"astoria",60);await ready(p);   // the next trip
  const r2=await p.evaluate(()=>result.ctx.signs);
  ok("Sign records fail to load: no street advice, the card says why, and the next try downloads them again",r1.signs===false&&r1.best!=="circle"&&r1.best!=="pivot"&&/Street-sign records didn't load/.test(r1.t)&&r2===true,JSON.stringify({r1:{signs:r1.signs,best:r1.best},r2}));await ctx.close();}
 // 11-12. Location privacy
 {const {p,ctx,reqs}=await open({ctx:{geolocation:{latitude:40.6782,longitude:-73.9442},permissions:["geolocation"]}});
  await p.evaluate(()=>{me={lat:40.678213,lng:-73.944187};go("where");});await p.fill("#q","Nostrand Ave");await p.waitForTimeout(1500);
  const geo=reqs.filter(u=>/geosearch|photon/.test(u));
  ok("Address search gets the user's position rounded to about 1 km, never the exact point",geo.length&&geo.every(u=>!/40\.678213|-73\.944187|40\.6782[0-9]|73\.9441/.test(u))&&geo.some(u=>/40\.68/.test(u)),geo.slice(0,2).join(" | "));await ctx.close();}
 {const {p,ctx,reqs}=await open({ctx:{geolocation:{latitude:42.3601,longitude:-71.0589},permissions:["geolocation"]}});
  await p.evaluate(()=>{mapSel=null;trip.area=null;trip.dest=null;go("map");});await p.click("#mapLoc");await p.waitForTimeout(1500);
  const frame=await p.evaluate(()=>{const f=document.querySelector(".mapframe iframe");return f?f.src:"";});
  ok("Map 'near me' outside NYC: says it only covers NYC and sends the location nowhere",!/42\.36|71\.05/.test(frame)&&!reqs.some(u=>/42\.36|71\.05/.test(u))&&await p.evaluate(()=>me===null),frame.slice(0,140));await ctx.close();}
 {const {p,ctx}=await open({ctx:{permissions:[]}});await p.evaluate(()=>go("where"));
  const btn=await p.$("#locBtn");if(btn){await btn.click();await p.waitForTimeout(1500);}
  const m=await p.evaluate(()=>{const e=document.querySelector("#locMsg");return e?e.textContent:"";});
  ok("Location permission denied: a clear message and the list still works",!btn||/Location is off|Couldn't get your location/.test(m),m);await ctx.close();}

 // 13. No secrets in the app or repository files
 {const files=["index.html","README.md","DATA_SOURCES.md"].concat(fs.readdirSync(path.join(ROOT,"tools")).filter(f=>f.endsWith(".js")).map(f=>"tools/"+f));
  const hits=files.filter(f=>/AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|api[_-]?key\s*[:=]\s*["'][^"']{12,}/i.test(fs.readFileSync(path.join(ROOT,f),"utf8")));
  ok("No API keys or secrets in the app or repository files",!hits.length,hits.join(", "));}
 console.log(res.join("\n"));console.log(`${res.filter(x=>x.startsWith("PASS")).length}/${res.length} passed`);await b.close();srv.close();})();
