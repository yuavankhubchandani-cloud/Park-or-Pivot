// Phase 1 checks: NYC-only destination search, Enter and empty-search behaviour, full address shown, NYC time on any device.
// Run: node tools/phase1-checks.js (needs the internet for address search).
// Phase 1 search checks: out-of-NYC rejection, empty Enter, Enter with several matches, full address shown.
const {chromium}=require("playwright"),http=require("http"),fs=require("fs"),path=require("path");
const ROOT=process.cwd();
const srv=http.createServer((q,r)=>{const rel=decodeURIComponent(q.url.split("?")[0]);fs.readFile(path.join(ROOT,rel==="/"?"index.html":rel),(e,d)=>{if(e){r.writeHead(404);r.end();return;}r.writeHead(200,{"Content-Type":rel.endsWith(".json")?"application/json":rel.endsWith(".png")?"image/png":"text/html"});r.end(d);});});
(async()=>{await new Promise(r=>srv.listen(0,"127.0.0.1",r));const URL=`http://localhost:${srv.address().port}/`;
const b=await chromium.launch(),ctx=await b.newContext({viewport:{width:390,height:844},timezoneId:"UTC"}),p=await ctx.newPage();const errs=[];p.on("pageerror",e=>errs.push(e.message));
await p.goto(URL);await p.waitForFunction(()=>typeof go==="function");
const res=[];const ok=(n,c,d)=>res.push(`${c?"PASS":"FAIL"}  ${n}${d?"\n      "+d:""}`);
const txt=()=>p.$eval("#addrResults",e=>e.innerText.replace(/\s+/g," ").trim());
for(const q of ["Boston, MA","Philadelphia, PA","Hoboken, NJ","Jersey City"]){await p.evaluate(()=>go("where"));await p.fill("#q",q);await p.waitForTimeout(600);await p.press("#q","Enter");await p.waitForTimeout(300);
  const v=await p.evaluate(()=>view),t=await txt();ok(`"${q}" is rejected as outside NYC, no plan made`,v==="where"&&/outside New York City/.test(t),`view=${v}; ${t}`);}
await p.evaluate(()=>go("where"));await p.fill("#q","");await p.press("#q","Enter");await p.waitForTimeout(200);
ok("Empty search + Enter gives feedback",/Type a New York City address/.test(await txt()),await txt());
await p.fill("#q","barclays center");await p.waitForSelector("[data-addr]",{timeout:9000}).catch(()=>{});
const n=await p.$$eval("[data-addr]",e=>e.length);const first=n?await p.$eval("[data-addr] .item-main",e=>e.innerText.replace(/\n/g," · ")):"";
await p.press("#q","Enter");await p.waitForTimeout(200);let v=await p.evaluate(()=>view);
ok("Several matches + Enter asks the driver to choose instead of taking the first",n<=1||(v==="where"&&/matches/.test(await txt())),`${n} matches; view=${v}; ${await txt()}`.slice(0,300));
if(v==="where"&&n>1){await p.press("#q","Enter");await p.waitForTimeout(300);v=await p.evaluate(()=>view);}
const card=v==="trip"?await p.$eval(".card",e=>e.innerText.replace(/\s+/g," ")):"";
ok("After choosing, the trip screen shows the full destination address",v==="trip"&&/Brooklyn|Atlantic/i.test(card),`first match: ${first}; trip card: ${card.slice(0,200)}`);
// NYC time: a phone set to UTC must still read signs in New York time
const t=await p.evaluate(()=>{const ms=Date.UTC(2026,11,7,19,0);return {nyc:nyc(ms),clock:clockText(ms)};});
ok("Signs and clocks use New York time even on a UTC device",t.nyc.h===14&&t.clock==="2pm",JSON.stringify(t));
ok("No page errors",!errs.length,errs.join("; "));
console.log(res.join("\n"));await b.close();srv.close();})();
