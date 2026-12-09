// Deterministic checks of the decision engine with controlled inputs (brief §36): synthetic blocks, garages and clocks,
// so every expected result can be worked out by hand. No network. Run: node tools/unit-checks.js
const {chromium}=require("playwright"),http=require("http"),fs=require("fs"),path=require("path");
const ROOT=path.join(__dirname,"..");
const srv=http.createServer((q,r)=>{const rel=decodeURIComponent(q.url.split("?")[0]);fs.readFile(path.join(ROOT,rel==="/"?"index.html":rel),(e,d)=>{if(e){r.writeHead(404);r.end();return;}r.writeHead(200,{"Content-Type":rel.endsWith(".json")?"application/json":rel.endsWith(".png")?"image/png":"text/html"});r.end(d);});});
const res=[];const ok=(n,c,d)=>res.push(`${c?"PASS":"FAIL"}  ${n}${d!=null&&!c?"\n      "+String(d).slice(0,420):""}`);
(async()=>{await new Promise(r=>srv.listen(0,"127.0.0.1",r));const URL=`http://localhost:${srv.address().port}/`;const b=await chromium.launch();
 const ctx=await b.newContext();const p=await ctx.newPage();await p.clock.setFixedTime(new Date("2026-12-07T19:00:00Z"));   // Mon 2pm NYC
 await p.route(/^https?:\/\/(?!localhost)/,r=>r.abort());   // no network: everything below is computed from the inputs given
 await p.goto(URL);await p.waitForFunction(()=>typeof calc==="function");
 // A small harness inside the page: a trip with a deadline in `mins` minutes and hand-made options.
 await p.evaluate(()=>{window.U={
   run(o){Object.assign(settings,{vot:25,walk:15,maxSearch:15},o.settings||{});
     const a=A("uws"),t={area:"uws",dest:null,dur:2,mins:o.mins==null?30:o.mins,by:o.mins===0?null:Date.now()+(o.mins==null?30:o.mins)*60000,when:o.when||autoWhen(),stakes:1,lead:0};
     const blk=(walk,meterMin)=>({walk,st:{meterMin:meterMin||0},est:false});
     const c={P:{lat:a.lat,lng:a.lng},cov:{a,inside:o.inside!==false},signs:o.signs!==false,garagesKnown:o.garagesKnown!==false,
       hunt:(o.hunt||[]).map(w=>blk(w)),zones:(o.zones||[]).map(w=>blk(w)),garages:(o.garages||[]).map(([walk,price])=>({walk,price,addr:"Test garage",est:false}))};
     store.set("obs",o.obs||[]);const r=calc(t,c);return {r,t,a};},
   summary(r){const s=o=>({na:o.na||null,tooLong:o.tooLong||null,time:o.time,walk:o.walk,outlay:o.outlay,late:o.late,cost:Math.round(o.cost*100)/100});
     return {noTime:!!r.circle.noTime,best:r.best.id,conflict:r.conflict,beMin:r.beMin,beWhy:r.beWhy,search:r.search,slack:r.slack,fallback:r.fallback&&r.fallback.id,circle:s(r.circle),garage:s(r.garage),pivot:s(r.pivot)};}};});
 const run=o=>p.evaluate(o=>{const {r,a}=U.run(o);return Object.assign(U.summary(r),{base:a.search[autoWhen()]});},o);

 // Conflicting restrictions and restrictions starting mid-stay (blockStay is the legality check every block goes through)
 const L=await p.evaluate(()=>{const mon2pm=Date.UTC(2026,11,7,19,0),asp={set:new Set()};
   const both={r:[["max",1<<1,480,1140,60],["ban",1<<1,900,1020,0]]};                 // 1-hr limit all day, plus no parking 3-5pm
   const later={r:[["ban",1<<1,960,1080,0]]};                                        // no parking from 4pm
   return {two:blockStay(both,mon2pm,mon2pm+30*60000,asp),three:blockStay(both,mon2pm,mon2pm+90*60000,asp),max:blockStay(both,mon2pm,mon2pm+75*60000,asp),
     later:blockStay(later,mon2pm,mon2pm+3*3600000,asp),fine:blockStay(later,mon2pm,mon2pm+60*60000,asp)};});
 ok("Two signs on one face: a 30-min stay before the 3pm ban is legal",L.two.ok===true,JSON.stringify(L.two));
 ok("Two signs on one face: a stay running into the 3pm ban is not legal, and says when it starts",!L.three.ok&&L.three.issue&&new Date(L.three.at).toISOString()==="2026-12-07T20:00:00.000Z",JSON.stringify(L.three));
 ok("A 75-min stay on a 1-hour limit is not legal",!L.max.ok,JSON.stringify(L.max));
 ok("A restriction starting during the stay (4pm, stay to 5pm) rules the block out; a stay ending at 3pm is fine",!L.later.ok&&L.fine.ok===true,JSON.stringify({later:L.later,fine:L.fine}));

 // Choosing between options
 let r=await run({mins:30,hunt:[3,4],zones:[8],garages:[[3,30]]});
 ok("Cost consistency: each option's modeled total = pay + time (incl. walk back) + any lateness",await p.evaluate(()=>{const {r}=U.run({mins:30,hunt:[3,4],zones:[8],garages:[[3,30]]});
   return [r.circle,r.garage,r.pivot].filter(o=>!o.na).every(o=>{const c=costParts(r,o);return Math.abs(c.pay+c.time+c.late-o.cost)<0.01&&Math.abs(c.total-o.cost)<0.01;});}),JSON.stringify(r));
 ok("Lowest modeled total wins among on-time options",await p.evaluate(()=>{const {r}=U.run({mins:30,hunt:[3,4],zones:[8],garages:[[3,30]]});const on=[r.circle,r.garage,r.pivot].filter(o=>!o.na&&!o.tooLong&&!o.late);return on.every(o=>r.best.cost<=o.cost+1e-9);}),JSON.stringify(r));
 r=await run({mins:30,hunt:[3],garages:[[3,30]],settings:{maxSearch:0}});
 ok("Search limit 0 (don't search): the street is never recommended and no search time is given",r.best!=="circle"&&r.circle.tooLong&&r.beMin===0,JSON.stringify(r));
 r=await run({mins:30,hunt:[3],zones:[9],settings:{maxSearch:0}});
 ok("Search limit 0 with no garage: 'no option fits your limits', nothing loosened",r.conflict==="limits"&&r.best==="none",JSON.stringify(r));
 r=await run({mins:30,hunt:[3],garages:[[3,30]],settings:{maxSearch:5}});
 ok("Search limit 5 min: the try-time never exceeds 5 min",r.beMin<=5,JSON.stringify(r));
 r=await run({mins:30,hunt:[3,12],zones:[14],garages:[[13,30]],settings:{walk:5}});
 ok("5-min walk limit: every option offered is within 5 min, the rest say why",[r.circle,r.garage,r.pivot].every(o=>o.na||o.walk<=5)&&/over your 5-min limit/.test(r.garage.na||"")&&/within your 5-min walk/.test(r.pivot.na||""),JSON.stringify(r));
 r=await run({mins:30,hunt:[3],zones:[8],garages:[]});
 ok("No garage data near the address: the garage is unavailable with a reason, the others still compared",r.garage.na&&/No garage we can locate/.test(r.garage.na)&&r.best!=="garage"&&r.best!=="none",JSON.stringify(r));
 r=await run({mins:30,hunt:[3],zones:[8],garages:[],garagesKnown:false});
 ok("Garage records failed to load: says the records didn't load, not that there's no garage",/didn't load/.test(r.garage.na||""),JSON.stringify(r.garage));
 r=await run({mins:30,garages:[[3,30]],signs:false});
 ok("Sign records missing: no street or farther-out advice, the garage is still offered",r.circle.na&&r.pivot.na&&r.best==="garage",JSON.stringify(r));
 r=await run({mins:30,inside:false,hunt:[3],garages:[[3,30]]});
 ok("Outside the studied neighborhoods: no recommendation (coverage)",r.conflict==="coverage",JSON.stringify(r));
 r=await run({mins:30,hunt:[],zones:[],garages:[]});
 ok("No option at all: 'none', and no made-up fallback",r.conflict==="none"&&r.best==="none"&&!r.fallback,JSON.stringify(r));

 // Deadlines and the circling cutoff
 r=await run({mins:5,hunt:[3],zones:[8],garages:[[3,30]]});
 ok("Insufficient time (5 min): nothing is on time, the quickest is named as expected late",r.conflict==="late"&&r.best==="garage"&&r[r.best].late>0,JSON.stringify(r));
 r=await run({mins:30,hunt:[3],garages:[[3,30]]});
 ok("Circling cutoff + switching to the backup + walk + 2-min reserve fit inside the time left (30 min: try 15, garage 7 + 3 to drive over + 2 = 27)",r.best==="circle"&&(r.beMin+(r.garage.time+2+Math.ceil(r.garage.walk/3))+2<=r.slack+0.01),JSON.stringify(r));
 r=await run({mins:22,hunt:[3],garages:[[12,30]]});   // street fits (15 of 22 min) but switching later wouldn't: 16 + 6 + 2 > 22
 ok("Street on time but no time to try it and still switch: the backup is recommended outright",r.noTime&&r.best==="garage"&&r.circle.late===0,JSON.stringify(r));
 r=await run({mins:0,hunt:[3],zones:[8],garages:[[3,30]]});
 ok("'As soon as possible': the quickest option wins",await p.evaluate(()=>{const {r}=U.run({mins:0,hunt:[3],zones:[8],garages:[[3,30]]});return [r.circle,r.garage,r.pivot].filter(o=>!o.na&&!o.tooLong).every(o=>r.best.time<=o.time);}),JSON.stringify(r));

 // Learning from logged searches
 const base=(await run({mins:30,hunt:[3],garages:[[3,30]]})).base;
 r=await run({mins:30,hunt:[3],garages:[[3,30]],obs:[{area:"uws",when:await p.evaluate(()=>autoWhen()),min:base+30}]});
 ok("One logged search 30 min over the estimate moves it by 5 min (weight 5)",r.search===Math.round((5*base+base+30)/6),JSON.stringify({base,search:r.search}));

 // Formatting helpers
 const f=await p.evaluate(()=>({band:[chanceBand(.1),chanceBand(.5),chanceBand(.9)],clock:fmtClock(125)}));
 ok("Chance bands and the timer clock format",/^low/.test(f.band[0])&&/^moderate/.test(f.band[1])&&/^fair/.test(f.band[2])&&f.clock==="2:05",JSON.stringify(f));
 console.log(res.join("\n"));console.log(`${res.filter(x=>x.startsWith("PASS")).length}/${res.length} passed`);await b.close();srv.close();})();
