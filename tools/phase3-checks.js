// Phase 3 checks: planning ahead and re-checking on arrival, daylight-saving and overnight legality, street-cleaning
// alerts, map markers, number formatting, trip history labels, desktop and phone layout. Run: node tools/phase3-checks.js
const {chromium}=require("playwright"),http=require("http"),fs=require("fs"),path=require("path");
const ROOT=path.join(__dirname,"..");
const srv=http.createServer((q,r)=>{const rel=decodeURIComponent(q.url.split("?")[0]);fs.readFile(path.join(ROOT,rel==="/"?"index.html":rel),(e,d)=>{if(e){r.writeHead(404);r.end();return;}r.writeHead(200,{"Content-Type":rel.endsWith(".json")?"application/json":rel.endsWith(".png")?"image/png":"text/html"});r.end(d);});});
const res=[];const ok=(n,c,d)=>res.push(`${c?"PASS":"FAIL"}  ${n}${d?"\n      "+String(d).slice(0,420):""}`);
(async()=>{await new Promise(r=>srv.listen(0,"127.0.0.1",r));const URL=`http://localhost:${srv.address().port}/`;const b=await chromium.launch();
 const open=async(o={})=>{const ctx=await b.newContext({viewport:o.vp||{width:390,height:844}});const p=await ctx.newPage();const errs=[];p.on("pageerror",e=>errs.push(e.message));
   await p.clock.setFixedTime(new Date(o.clock||"2026-12-07T19:00:00Z"));await p.addInitScript(s=>localStorage.setItem("pop_settings",JSON.stringify(s)),Object.assign({vot:25,walk:15,mode:"car",maxSearch:15},o.st));
   await p.goto(URL);await p.waitForFunction(()=>typeof go==="function");return {p,ctx,errs};};
 const ready=p=>p.waitForFunction(()=>view==="answer"&&!document.querySelector("#loadingCard"),null,{timeout:40000});
 // 1. Planning ahead, then re-checking on arrival
 {const {p,ctx,errs}=await open();
  await p.evaluate(()=>{trip.area="parkslope";trip.dest=null;trip.dur=2;trip.mins=null;trip.lead=0;go("trip");});
  await p.click('[data-where="ahead"]');await p.click('[data-lead="20"]');
  const chips=await p.$$eval("[data-mins]",e=>e.map(x=>x.textContent));await p.click('[data-mins="45"]');
  const hint=await p.$eval(".screen",e=>e.innerText);
  ok("Still on my way: drive time is asked and only appointment times after the drive are offered",chips.every(c=>c==="ASAP"||parseFloat(c.replace(/[^\d.]/g,""))*(/hr/.test(c)?60:1)>20)&&/leaving about 25 min to park and walk/.test(hint),chips.join(", "));
  await p.click("#goBtn");await ready(p);
  const a=await p.evaluate(()=>({slack:result.slack,start:result.ctx.start,now:Date.now(),line:document.querySelector(".col-main > p.fine").textContent,timer:!!document.querySelector("#startLive"),arrived:!!document.querySelector("#arrivedBtn")}));
  ok("Planning ahead: 45 min appointment, 20 min drive gives 25 min to park and walk; rules checked from arrival; no timer yet",Math.abs(a.slack-25)<0.6&&Math.abs((a.start-a.now)/60000-20)<1.1&&/reaching the area around 2:20pm/.test(a.line)&&!a.timer&&a.arrived,JSON.stringify(a));
  await p.clock.setFixedTime(new Date("2026-12-07T19:18:00Z"));await p.click("#arrivedBtn");await ready(p);
  const c=await p.evaluate(()=>({slack:result.slack,line:document.querySelector(".col-main > p.fine").textContent,arrived:!!document.querySelector("#arrivedBtn")}));
  ok("I've arrived (18 min later): same 2:45pm deadline, plan recalculated for the 27 min actually left",Math.abs(c.slack-27)<0.6&&/be there by 2:45pm/.test(c.line)&&!/planning ahead/.test(c.line)&&!c.arrived,JSON.stringify(c));
  ok("Planning ahead: no page errors",!errs.length,errs.join("; "));await ctx.close();}
 // 2. Daylight saving and overnight: a Sunday 7-8am no-parking rule, across the clock changes
 {const {p,ctx}=await open();
  const r=await p.evaluate(()=>{const blk={r:[["ban",1,420,480,0]]},asp={set:new Set()};   // bit 0 = Sunday, 7:00-8:00am
    const fall=blockStay(blk,Date.UTC(2026,10,1,2,0),Date.UTC(2026,10,1,2,0)+12*3600000,asp);   // Sat Oct 31 10pm EDT, clocks fall back Sun 2am
    const spring=blockStay(blk,Date.UTC(2027,2,14,3,0),Date.UTC(2027,2,14,3,0)+12*3600000,asp); // Sat Mar 13 10pm EST, clocks spring forward Sun 2am
    return {fall:fall.at&&new Date(fall.at).toISOString(),spring:spring.at&&new Date(spring.at).toISOString()};});
  ok("Daylight saving: a 7am Sunday rule is hit at 7am New York time on both clock-change nights",r.fall==="2026-11-01T12:00:00.000Z"&&r.spring==="2027-03-14T11:00:00.000Z",JSON.stringify(r));
  const o=await p.evaluate(()=>{const blk={r:[["asp",1<<2,480,570,0]]};   // Tuesday 8:00-9:30am street cleaning
    const start=Date.UTC(2026,11,7,23,0);   // Mon 6pm NYC, 16 hours: through Tue 10am
    return {on:blockStay(blk,start,start+16*3600000,{set:new Set()}).issue,off:blockStay(blk,start,start+16*3600000,{set:new Set(["2026-12-08"])}).ok};});
  ok("Overnight: Tuesday street cleaning caught on a Monday-evening stay, and lifted on a suspension day",o.on&&o.on.kind==="asp"&&o.off===true,JSON.stringify(o));
  await ctx.close();}
 // 3-6. Street answers: alerts, next restriction, map markers, number formatting
 {const {p,ctx}=await open({clock:"2026-12-08T11:30:00Z"});const bad=[],seen=[];let alerts=0,nexts=0,marks=0,n=0;   // Tue 6:30am NYC: morning street cleaning falls inside the stays
  for(const a of ["parkslope","bushwick","astoria","uws","wburg","harlem","dumbo","midtown"])for(const m of [0,15,30,60])for(const d of [2,9]){
    await p.evaluate(([a,m,d])=>{trip.area=a;trip.dest=null;trip.dur=d;trip.mins=m;trip.lead=0;trip.by=null;trip.hid=null;go("answer");},[a,m,d]);await ready(p).catch(()=>{});n++;
    const t=await p.evaluate(()=>({text:document.querySelector(".screen").innerText,alert:!!document.querySelector(".rec .alert"),next:document.querySelectorAll(".nextr").length,marks:(document.querySelector("[data-marks]")||{dataset:{}}).dataset.marks,legend:(document.querySelector(".heat-legend")||{}).textContent||"",best:result.best.id,conflict:result.conflict}));
    const f=t.text.match(/\b\d+\.\d{3,}\b|NaN|undefined|Infinity/g);if(f)bad.push(`${a}/${m}/${d}: ${f.slice(0,3).join(",")}`);
    if(t.alert)alerts++;nexts+=t.next;if(t.marks){marks++;if(!/Recommended/.test(t.legend))bad.push(`${a}/${m}: markers without a legend entry`);}
    if(!t.conflict&&!t.marks)bad.push(`${a}/${m}/${d}: recommendation not marked on the map`);}
  ok(`Numbers are rounded and no raw values appear (${n} answers)`,!bad.some(x=>/\d\.\d|NaN|undefined|Infinity/.test(x)),bad.join("; "));
  ok("The map marks the recommended blocks or garage, with a legend entry",marks>0&&!bad.some(x=>/marker|not marked/.test(x)),`${marks} of ${n} answers marked; ${bad.filter(x=>/mark/.test(x)).join("; ")}`);
  ok("Street-cleaning alerts and next-restriction notes appear where they apply",alerts>0&&nexts>0,`${alerts} answers with a street-cleaning alert, ${nexts} block lines with the next restriction`);
  await ctx.close();}
 // 7. Trips: cancel is recorded as cancelled, planned is "not confirmed", savings are labeled modeled; one search nudges the estimate
 {const {p,ctx}=await open();
  await p.evaluate(()=>{store.set("history",[]);store.set("obs",[]);trip.area="bushwick";trip.dest=null;trip.dur=2;trip.mins=60;trip.lead=0;trip.by=null;trip.hid=null;go("answer");});await ready(p);
  const base=await p.evaluate(()=>result.search);const can=await p.$("#startLive");
  if(can){await can.click();await p.waitForSelector("#cancelLive");await p.click("#cancelLive");}
  await p.evaluate(()=>go("history"));const h=await p.evaluate(()=>({first:store.get("history",[])[0],text:document.querySelector(".screen").innerText}));
  ok("Cancelling the timer records a cancelled search, not a parked trip",!can||/^Cancelled the search/.test(h.first.outcome||""),JSON.stringify(h.first&&h.first.outcome));
  ok("Trips labels savings as modeled and explains the calculation",/Modeled time saved/.test(h.text)&&/modeled, not measured/.test(h.text),h.text.slice(0,200));
  await p.evaluate(()=>{store.set("obs",[{area:"bushwick",when:trip.when,min:40}]);go("answer");});await ready(p);const after=await p.evaluate(()=>result.search);
  ok("One logged 40-min search moves the estimate by about a sixth of the gap, not half",after===Math.round((5*base+40)/6),`base ${base} → ${after}`);
  await ctx.close();}
 // 8. Layout: desktop two columns, phones one column, no overflow
 for(const vp of [{width:1280,height:800},{width:320,height:640},{width:390,height:844}]){const {p,ctx}=await open({vp});
  await p.evaluate(()=>{trip.area="uws";trip.dest=null;trip.dur=2;trip.mins=30;trip.lead=0;trip.by=null;go("answer");});await ready(p);
  const l=await p.evaluate(()=>{const m=document.querySelector(".col-main").getBoundingClientRect(),s=document.querySelector(".col-side").getBoundingClientRect();return {sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,side:s.left>m.right-1,cardFirst:m.top<=s.top};});
  ok(`Layout at ${vp.width}px: ${vp.width>=1000?"two columns":"one column, recommendation first"}, no overflow`,l.sw<=l.cw+1&&(vp.width>=1000?l.side:(!l.side&&l.cardFirst)),JSON.stringify(l));await ctx.close();}
 console.log(res.join("\n"));console.log(`${res.filter(x=>x.startsWith("PASS")).length}/${res.length} passed`);await b.close();srv.close();})();
