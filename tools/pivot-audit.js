// Why is "park farther out" unavailable? For each neighborhood (2 hrs, 30 min deadline, 15-min walk limit, Mon 2pm NYC),
// counts the blocks within 1.4 km and where they drop out: partly restricted, unreadable sign, not legal for the stay,
// too close (<350 m), and after routing, outside the walk window the option requires.
const {chromium}=require("playwright"),http=require("http"),fs=require("fs"),path=require("path");
const ROOT=path.join(__dirname,"..");
const srv=http.createServer((q,r)=>{const rel=decodeURIComponent(q.url.split("?")[0]);fs.readFile(path.join(ROOT,rel==="/"?"index.html":rel),(e,d)=>{if(e){r.writeHead(404);r.end();return;}r.writeHead(200,{"Content-Type":rel.endsWith(".json")?"application/json":"text/html"});r.end(d);});});
(async()=>{await new Promise(r=>srv.listen(0,"127.0.0.1",r));const b=await chromium.launch();
 const p=await (await b.newContext()).newPage();await p.clock.setFixedTime(new Date("2026-12-07T19:00:00Z"));
 const W=+(process.argv[2]||15);await p.addInitScript(w=>localStorage.setItem("pop_settings",JSON.stringify({vot:25,walk:w,mode:"car"})),W);await p.goto(`http://localhost:${srv.address().port}/`);await p.waitForFunction(()=>typeof go==="function");
 const areas=await p.evaluate(()=>AREAS.map(a=>a.id));const rows=[];
 for(const id of areas){
  const o=await p.evaluate(async id=>{trip.area=id;trip.dest=null;trip.dur=2;trip.mins=30;trip.by=null;
    const ctx=await prepare(),P=ctx.P,w=windowOf(trip),asp=await loadAsp(),c={near:0,partial:0,unread:0,illegal:0,tooClose:0,cand:0};
    for(const b of ctx.blocks){const m=metersFrom(P,b);if(m>1400)continue;c.near++;
      if(b.u){c.unread++;continue;}if(b.p&&b.p.length){c.partial++;continue;}
      if(!blockStay(b,w.start,w.end,asp).ok){c.illegal++;continue;}if(m<350){c.tooClose++;continue;}c.cand++;}
    const r=calc(trip,ctx);return {c,zones:ctx.zones.map(z=>z.walk),circleWalk:r.circle.na?null:r.circle.walk,W:settings.walk,pivot:r.pivot.na||"available",best:r.best.id};},id);
  rows.push(Object.assign({id},o));}
 console.log("area        near partial unread illegal <350m cand | zone walks | circle walk | pivot");
 for(const r of rows)console.log(`${r.id.padEnd(11)} ${String(r.c.near).padStart(4)} ${String(r.c.partial).padStart(7)} ${String(r.c.unread).padStart(6)} ${String(r.c.illegal).padStart(7)} ${String(r.c.tooClose).padStart(5)} ${String(r.c.cand).padStart(4)} | ${r.zones.join(",").padEnd(18)} | ${String(r.circleWalk).padEnd(4)} | ${r.pivot}`);
 console.log(`pivot available in ${rows.filter(r=>r.pivot==="available").length}/${rows.length}`);
 await b.close();srv.close();})();
