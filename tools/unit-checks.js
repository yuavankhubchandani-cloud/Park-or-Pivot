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
     const a=A("uws"),t={area:"uws",dest:null,dur:o.dur||2,mins:o.mins==null?30:o.mins,by:o.mins===0?null:Date.now()+(o.mins==null?30:o.mins)*60000,when:o.when||autoWhen(),stakes:1,lead:0};
     const blk=(walk,meterMin)=>({walk,st:{meterMin:meterMin||0},est:false});
     const c={P:{lat:a.lat,lng:a.lng},cov:{a,inside:o.inside!==false},signs:o.signs!==false,garagesKnown:o.garagesKnown!==false,
       hunt:(o.hunt||[]).map(w=>blk(w)),zones:(o.zones||[]).map(w=>blk(w)),garages:(o.garages||[]).map(g=>Array.isArray(g)?{walk:g[0],price:g[1],addr:"Test garage",est:false}:Object.assign({est:false},g))};
     if(o.start!=null)c.start=o.start;trip.dur=t.dur;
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
 ok("Circling cutoff + the whole backup (drive over, enter and park, walk) + 3-min reserve fit inside the time left",r.best==="circle"&&r.beMin>=1&&(r.beMin+r.garage.time+3<=r.slack+0.01),JSON.stringify(r));
 r=await run({mins:22,hunt:[3],garages:[[9,30]]});   // street fits (15 of 22 min) but switching later wouldn't: garage 6 drive + 5 + 9 walk = 20, + 3 reserve > 22
 ok("Street on time but no time to try it and still switch: the backup is recommended outright",r.noTime&&r.best==="garage"&&r.circle.late===0,JSON.stringify(r));
 r=await run({mins:0,hunt:[3],zones:[8],garages:[[3,30]]});
 ok("'As soon as possible': the quickest option wins",await p.evaluate(()=>{const {r}=U.run({mins:0,hunt:[3],zones:[8],garages:[[3,30]]});return [r.circle,r.garage,r.pivot].filter(o=>!o.na&&!o.tooLong).every(o=>r.best.time<=o.time);}),JSON.stringify(r));

 // Learning from logged searches
 const base=(await run({mins:30,hunt:[3],garages:[[3,30]]})).base;
 r=await run({mins:30,hunt:[3],garages:[[3,30]],obs:[{area:"uws",when:await p.evaluate(()=>autoWhen()),min:base+30}]});
 ok("One logged search (even 30 min over) does not change the neighborhood estimate",r.search===base,JSON.stringify({base,search:r.search}));
 {const w=await p.evaluate(()=>autoWhen());
  r=await run({mins:30,hunt:[3],garages:[[3,30]],obs:[1,2,3].map(()=>({area:"uws",when:w,min:base+30}))});
  ok("Three logged searches move it, weighted against 10 and capped at 30%",r.search===Math.round(Math.min(base*1.3,(10*base+3*(base+30))/13)),JSON.stringify({base,search:r.search}));
  r=await run({mins:30,hunt:[3],garages:[[3,30]],obs:[1,2,3].map(()=>({area:"uws",when:w,min:1,sample:true}))});
  ok("Sample or test searches never count",r.search===base,JSON.stringify({base,search:r.search}));}

 // ---------- Street rules over a stay (blockStay) ----------
 const S=await p.evaluate(()=>{const H=3600000,mon=Date.UTC(2026,11,7,5,0),at=(d,h,m)=>mon+d*86400000+(h*60+(m||0))*60000;   // Mon Dec 7 00:00 NYC
   const none={set:new Set()},susp={set:new Set(["2026-12-07"])};
   const asp={r:[["asp",1<<1,690,780,0]]};                       // street cleaning Mon 11:30-1pm
   const meter={r:[["meter",0b0111110,540,1140,2]]};              // 2-hr meter Mon-Fri 9-7
   const night={r:[["ban",1<<2,0,360,0]]};                        // no parking Tue 0:00-6:00
   const wed={r:[["ban",1<<3,480,1080,0]]};                       // Wednesday only
   const north={r:[["ban",0b1111111,0,1440,0]],side:"N"},south={r:[],side:"S"};
   const shift={r:[["meter",1<<1,540,1140,0],["ban",1<<1,1140,1320,0]]};   // meter until 7pm, then no parking 7-10pm
   return {aspIn:blockStay(asp,at(0,10),at(0,12),none),aspSusp:blockStay(asp,at(0,10),at(0,12),susp),aspNoCal:blockStay(asp,at(0,10),at(0,12),null),
     m90:blockStay(meter,at(0,10),at(0,11,30),none),m150:blockStay(meter,at(0,10),at(0,12,30),none),
     mid:blockStay(night,at(0,22),at(1,2),none),midOk:blockStay(night,at(0,20),at(0,23,59),none),
     wedMon:blockStay(wed,at(0,9),at(0,17),none),wedWed:blockStay(wed,at(2,9),at(2,17),none),
     n:blockStay(north,at(0,10),at(0,11),none),s:blockStay(south,at(0,10),at(0,11),none),
     shift:blockStay(shift,at(0,17),at(0,20),none),shiftOk:blockStay(shift,at(0,17),at(0,19),none)};});
 ok("Street cleaning starting during the stay rules the block out, and names the time",!S.aspIn.ok&&S.aspIn.issue.kind==="asp"&&new Date(S.aspIn.at).toISOString()==="2026-12-07T16:30:00.000Z",JSON.stringify(S.aspIn));
 ok("Street cleaning on a day NYC DOT suspended it doesn't count",S.aspSusp.ok===true,JSON.stringify(S.aspSusp));
 ok("Street-cleaning calendar missing: cleaning is assumed to apply (cautious)",!S.aspNoCal.ok,JSON.stringify(S.aspNoCal));
 ok("2-hr meter: a 90-min stay is legal, a 150-min stay is not (meter limit)",S.m90.ok===true&&!S.m150.ok&&S.m150.issue.kind==="max"&&S.m150.issue.meter===true,JSON.stringify({a:S.m90,b:S.m150}));
 ok("Overnight stay crossing midnight into a Tuesday 0-6am ban is not legal; one ending before midnight is",!S.mid.ok&&S.mid.issue.kind==="ban"&&S.midOk.ok===true,JSON.stringify({a:S.mid,b:S.midOk}));
 ok("Day-specific rule: a Wednesday-only ban doesn't affect Monday, does affect Wednesday",S.wedMon.ok===true&&!S.wedWed.ok,JSON.stringify({a:S.wedMon,b:S.wedWed}));
 ok("Each side of a street is checked on its own: the north side's ban doesn't rule out the south side",!S.n.ok&&S.s.ok===true,JSON.stringify({n:S.n,s:S.s}));
 ok("Restriction changing during the stay (meter, then no parking at 7pm): legal to 7pm, not past it",S.shiftOk.ok===true&&!S.shift.ok&&S.shift.issue.kind==="ban",JSON.stringify({a:S.shiftOk,b:S.shift}));

 // ---------- Garage eligibility and timing ----------
 const MET={lat:40.778633,lng:-73.962546,addr:"1000 5th Ave",n:"Met garage"};
 const mon2=Date.UTC(2026,11,7,19,0),sat2=Date.UTC(2026,11,12,19,0),mon7=Date.UTC(2026,11,8,0,0);
 r=await p.evaluate(([MET,mon2])=>{const {r}=U.run({mins:15,start:mon2,hunt:[3],garages:[Object.assign({walk:5,price:40},MET)]});return {na:r.garage.na,best:r.best.id,fb:r.fallback&&r.fallback.id,closed:r.ctx.gClosed.length};},[MET,mon2]);
 ok("Test A: the Met garage on a weekday at 2pm (public parking only evenings/weekends) is excluded, also as a backup",/closed to the public/.test(r.na||"")&&r.best!=="garage"&&r.fb!=="garage"&&r.closed===1,JSON.stringify(r));
 r=await p.evaluate(([MET,sat2])=>{const {r}=U.run({mins:30,start:sat2,hunt:[3],garages:[Object.assign({walk:5,price:40},MET)]});return {na:r.garage.na,unv:r.garage.unverified,state:r.garage.acc&&r.garage.acc.state,arr:arrival(r,r.garage).short};},[MET,sat2]);
 ok("Test B: the same garage on a Saturday is eligible (rules evaluated for the time, not a blacklist), but marked hours-unverified",!r.na&&r.unv===true&&r.state==="unverified"&&/if open|Tight|late/i.test(r.arr),JSON.stringify(r));
 r=await p.evaluate(([MET,mon7])=>{const {r}=U.run({mins:30,start:mon7,hunt:[3],garages:[Object.assign({walk:5,price:40},MET)]});return {na:r.garage.na,state:r.garage.acc&&r.garage.acc.state};},[MET,mon7]);
 ok("Changing the entry time changes eligibility: the Met garage on a weekday at 7pm is not excluded",!r.na&&r.state==="unverified",JSON.stringify(r));
 // A synthetic garage with verified hours: open to the public Mon-Fri 6am-4pm, closed otherwise.
 await p.evaluate(()=>{GARAGE_HOURS.push({key:"test",near:{lat:40.7,lng:-74.1},rules:[[0b0111110,360,960,"open"],[0b1111111,0,1440,"closed"]],closedWhy:"test garage closes at 4pm",src:"test fixture",url:"#"});});
 const TG={lat:40.7,lng:-74.1,addr:"Test verified garage"};
 r=await p.evaluate(([TG,mon2])=>{const a=U.run({mins:30,start:mon2,dur:2,hunt:[3],garages:[Object.assign({walk:4,price:30},TG)]}).r,b=U.run({mins:30,start:mon2,dur:1,hunt:[3],garages:[Object.assign({walk:4,price:30},TG)]}).r;
   return {twoNa:a.garage.na,oneNa:b.garage.na,oneState:b.garage.acc&&b.garage.acc.state,oneUnv:b.garage.unverified,oneArr:arrival(b,b.garage).short};},[TG,mon2]);
 ok("Garage closing before pick-up is excluded (2-hr stay from 2pm, closes 4pm); a 1-hr stay in the same garage is verified open",/closed to the public/.test(r.twoNa||"")&&!r.oneNa&&r.oneState==="open"&&r.oneUnv===false&&/Est\. on time|Tight/.test(r.oneArr),JSON.stringify(r));
 r=await p.evaluate(([TG])=>{const sun=Date.UTC(2026,11,13,15,0);const {r}=U.run({mins:30,start:sun,dur:1,hunt:[3],garages:[Object.assign({walk:4,price:30},TG)]});return r.garage.na;},[TG]);
 ok("Garage closed at the expected entry (Sunday) is excluded",/closed to the public/.test(r||""),r);
 r=await run({mins:30,hunt:[3],garages:[[4,30]]});
 r=await p.evaluate(()=>{const {r}=U.run({mins:30,hunt:[3],garages:[[4,30]]});return {unv:r.garage.unverified,state:r.garage.acc.state,arr:arrival(r,r.garage),bestArr:arrival(r,r.circle)};});
 ok("Unknown hours: the garage is offered only as 'on time if open', never a plain on-time claim",r.unv===true&&r.state==="unverified"&&!/^Est\. on time/.test(r.arr.short)&&/hours aren't verified/.test(r.arr.long),JSON.stringify(r));
 r=await p.evaluate(()=>{const {r}=U.run({mins:30,hunt:[3],garages:[[4,30]]});return {time:r.garage.time,drive:r.garage.drive,walk:r.garage.walk,GI:GARAGE_IN};});
 ok("Garage time = drive to the entrance + entering and parking + walk",r.time===r.drive+r.GI+r.walk&&r.drive>=3&&r.GI>=5,JSON.stringify(r));
 r=await p.evaluate(()=>{const {r}=U.run({mins:15,hunt:[],zones:[],garages:[[6,30]]});return {late:r.garage.late,time:r.garage.time,best:r.best.id,conflict:r.conflict};});
 ok("200 CPW-type case: 15 min available, garage needs drive 5 + park 5 + walk 6 = 16: reported late, no on-time claim",r.time===16&&r.late>0&&r.conflict==="late",JSON.stringify(r));
 r=await p.evaluate(([mon2])=>{const {r}=U.run({mins:60,start:mon2,hunt:[3],garages:[[4,30]]});const g=r.garage,e=mon2+g.drive*60000;
   return {entryOk:g.acc.entry===e,exitOk:g.acc.exit===e+g.g.occ*60000,occ:g.g.occ,dur:120,fbEntry:r.fallback&&r.fallback.accLater?r.fallback.accLater.entry:null,fbWant:mon2+(r.beMin+g.drive)*60000,best:r.best.id};},[mon2]);
 ok("Test D: the price/hours window starts at the car's estimated entry (not the deadline) and ends at pick-up; occupancy includes both walks",r.entryOk&&r.exitOk&&r.occ===5+4+120+4,JSON.stringify(r));
 ok("Immediate garage vs delayed backup: the backup's window starts after the search limit",r.best!=="circle"||r.fbEntry===r.fbWant,JSON.stringify(r));
 r=await p.evaluate(()=>{const a=A("midtown");return {p140:Math.round(areaRate(a,140)*10)/10,p60:areaRate(a,60),p600:areaRate(a,600),p1500:areaRate(a,1500)};});
 ok("Price follows time in the garage: 2h20 in Midtown interpolates $33-$42, past 9 hr is the day rate, past 24 hr two days",r.p140===34.5&&r.p60===33&&r.p600===55&&r.p1500===110,JSON.stringify(r));
 r=await p.evaluate(([MET])=>{const fri8=Date.UTC(2026,11,12,1,0),thu8=Date.UTC(2026,11,11,1,0);return {friNight:garageAccess(MET,fri8,fri8+9*3600000).state,thuNight:garageAccess(MET,thu8,thu8+12*3600000).state};},[MET]);
 ok("Overnight garage stays: Fri 8pm-Sat 5am isn't ruled out; Thu 8pm-Fri 8am runs into weekday daytime and is",r.friNight!=="closed"&&r.thuNight==="closed",JSON.stringify(r));
 // A garage open now but closed by the time the search limit runs out: the backup moves to another garage.
 r=await p.evaluate(([mon2])=>{GARAGE_HOURS.push({key:"t2",near:{lat:40.69,lng:-74.12},rules:[[1<<1,0,920,"open"],[1<<1,920,1440,"closed"]],closedWhy:"closes 3:20pm",src:"test",url:"#"});
   const {r}=U.run({mins:60,start:mon2,dur:1,hunt:[3],settings:{maxSearch:15},garages:[{walk:3,price:20,lat:40.69,lng:-74.12,addr:"Closing garage"},{walk:5,price:30,addr:"Plain garage"}]});
   return {best:r.best.id,beMin:r.beMin,fb:r.fallback&&r.fallback.g&&r.fallback.g.addr,first:r.garage.g&&r.garage.g.addr,later:r.fallback&&r.fallback.accLater&&r.fallback.accLater.state};},[mon2]);
 ok("Garage that closes during the search is not the backup at the stop time; another garage is",r.best==="circle"&&r.beMin>=1&&r.fb==="Plain garage"&&r.later!=="closed",JSON.stringify(r));
 r=await p.evaluate(()=>{const {r}=U.run({mins:22,hunt:[3],garages:[[9,30]]});return {beMin:r.beMin,best:r.best.id};});
 ok("Zero remaining search allowance: no street try is offered, the backup is the answer",r.beMin===0&&r.best==="garage",JSON.stringify(r));
 r=await p.evaluate(([MET,mon2])=>{live={fb:"garage",g:Object.assign({drive:4,occ:130},MET)};const c=liveGarageClosed();live=null;return !!c;},[MET,mon2]);
 ok("Timer: when time runs out, a backup garage now closed to the public is caught (weekday 2pm, Met garage)",r===true,String(r));
 r=await p.evaluate(()=>{const items=[{title:"Barclays Center",type:"Arena / stadium",lat:40.68251,lng:-73.97525,hasAddr:true,sub:"620 Atlantic Avenue"},
   ...["Barclays Center","Barclay's Center","Barclays Center Nets Arena","Atlantic Yards/Barclays Center"].map(t=>({title:t,type:"Landmark",lat:40.682579,lng:-73.975263,hasAddr:false})),
   ...[[40.68438,-73.97828],[40.68435,-73.97818],[40.68286,-73.97937],[40.68449,-73.97777]].map(([lat,lng])=>({title:"Atlantic Avenue–Barclays Center",type:"Station",lat,lng}))];
   return consolidate(items).map(x=>x.title+"|"+x.type+"|"+(x.sub||""));});
 ok("Barclays search: 5 arena aliases become one result with its street address; 4 station stops become one station",r.length===2&&/620 Atlantic/.test(r[0])&&/Station/.test(r[1]),JSON.stringify(r));

 // Formatting helpers
 const f=await p.evaluate(()=>({band:[chanceBand(.1),chanceBand(.5),chanceBand(.9)],clock:fmtClock(125)}));
 ok("Chance bands and the timer clock format",/^low/.test(f.band[0])&&/^moderate/.test(f.band[1])&&/^fair/.test(f.band[2])&&f.clock==="2:05",JSON.stringify(f));
 console.log(res.join("\n"));console.log(`${res.filter(x=>x.startsWith("PASS")).length}/${res.length} passed`);await b.close();srv.close();})();
