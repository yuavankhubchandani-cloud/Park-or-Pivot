// Phase 1 scenarios from the brief: Met Museum and Barclays Center, 2 hrs, 15 and 30 min, on a phone set to Los Angeles time.
// Prints the headline, reason, arrival status and comparison row. Run: node tools/phase1-scenarios.js
const {chromium}=require("playwright"),http=require("http"),fs=require("fs"),path=require("path");
const srv=http.createServer((q,r)=>{const rel=decodeURIComponent(q.url.split("?")[0]);fs.readFile(path.join(process.cwd(),rel==="/"?"index.html":rel),(e,d)=>{if(e){r.writeHead(404);r.end();return;}r.writeHead(200,{"Content-Type":rel.endsWith(".json")?"application/json":"text/html"});r.end(d);});});
(async()=>{await new Promise(r=>srv.listen(0,"127.0.0.1",r));const URL=`http://localhost:${srv.address().port}/`;const b=await chromium.launch();
const p=await (await b.newContext({viewport:{width:390,height:844},timezoneId:"America/Los_Angeles"})).newPage();
await p.clock.setFixedTime(new Date("2026-12-07T19:00:00Z"));await p.goto(URL);await p.waitForFunction(()=>typeof go==="function");
const S=[["Met Museum","1000 Fifth Ave",40.7794,-73.9632],["Barclays Center","Barclays Center",40.6826,-73.9754]];
for(const [name,short,lat,lng] of S)for(const mins of [15,30]){
 await p.evaluate(([short,lat,lng,m])=>{const [ar]=nearestArea(lat,lng);trip.area=ar.id;trip.dest={label:short,short,lat,lng};trip.dur=2;trip.mins=m;trip.by=null;trip.hid=null;go("answer");},[short,lat,lng,mins]);
 await p.waitForFunction(()=>!document.querySelector("#loadingCard"),{timeout:40000}).catch(()=>{});
 const o=await p.evaluate(()=>{const g=s=>{const e=document.querySelector(s);return e?e.innerText.replace(/\s+/g," ").trim():"";};
   const cmp=[...document.querySelectorAll(".cmp>div")].map(e=>e.innerText.replace(/\s+/g," ").trim());const i=cmp.indexOf("Arrival");
   return {head:g(".rec h1"),why:g(".rec .why"),arrive:g(".rec .arrive"),limit:g(".rec .limit"),arrivalRow:i>=0?cmp.slice(i+1,i+4):null,top:g(".col-main > .fine")};});
 console.log(`\n== ${name}, 2 hrs, ${mins} min (device in Los Angeles, NYC 2pm Mon) ==\n`+Object.entries(o).map(([k,v])=>`${k}: ${JSON.stringify(v)}`).join("\n"));}
await b.close();srv.close();})();
