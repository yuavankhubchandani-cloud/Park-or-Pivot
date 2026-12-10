// Phase 2 checks: search limit (hard limit), "no option fits your limits", trip details reset for a new destination,
// cost breakdown adds up to the compared total, garage price source and hours note. Run: node tools/phase2-checks.js
const {chromium}=require("playwright"),http=require("http"),fs=require("fs"),path=require("path");
const ROOT=path.join(__dirname,"..");
const srv=http.createServer((q,r)=>{const rel=decodeURIComponent(q.url.split("?")[0]);fs.readFile(path.join(ROOT,rel==="/"?"index.html":rel),(e,d)=>{if(e){r.writeHead(404);r.end();return;}r.writeHead(200,{"Content-Type":rel.endsWith(".json")?"application/json":"text/html"});r.end(d);});});
const res=[];const ok=(n,c,d)=>{res.push(`${c?"PASS":"FAIL"}  ${n}${d?"\n      "+String(d).slice(0,400):""}`);};
(async()=>{await new Promise(r=>srv.listen(0,"127.0.0.1",r));const URL=`http://localhost:${srv.address().port}/`;const b=await chromium.launch();
 const open=async(st)=>{const ctx=await b.newContext({viewport:{width:390,height:844}});const p=await ctx.newPage();const errs=[];p.on("pageerror",e=>errs.push(e.message));
   await p.clock.setFixedTime(new Date("2026-12-07T19:00:00Z"));await p.addInitScript(s=>localStorage.setItem("pop_settings",JSON.stringify(s)),Object.assign({vot:25,walk:15,mode:"car"},st));
   await p.goto(URL);await p.waitForFunction(()=>typeof go==="function");return {p,ctx,errs};};
 const ans=async(p,area,dur,mins)=>{await p.evaluate(([a,d,m])=>{trip.area=a;trip.dest=null;trip.dur=d;trip.mins=m;trip.by=null;trip.hid=null;go("answer");},[area,dur,mins]);
   await p.waitForFunction(()=>!document.querySelector("#loadingCard"),null,{timeout:40000}).catch(()=>{});
   return p.evaluate(()=>{const r=result;const t=s=>{const e=document.querySelector(s);return e?e.textContent.replace(/\s+/g," ").trim():"";};
     return {best:r.best.id,conflict:r.conflict,beMin:r.beMin,tol:r.tol,search:r.search,circleTL:r.circle.tooLong||null,pivotSearch:r.pivot.search,pivotTL:r.pivot.tooLong||null,head:t(".rec h1"),why:t(".rec .why"),timer:!!document.querySelector("#startLive"),cost:t(".costs .tot b"),cmpTotal:(()=>{const c=[...document.querySelectorAll(".cmp>div")].map(e=>e.innerText.trim());const i=c.indexOf("Modeled total*");const col={circle:0,pivot:1,garage:2}[r.best.id];return i>=0?c[i+1+col]:null;})(),garage:t(".item.gar .item-main")};});};
 const AREAS=["midtown","parkslope","bushwick","astoria","dumbo","uws","wburg","harlem","fidi","chelsea"];
 for(const tol of [0,5,10]){const {p,ctx,errs}=await open({maxSearch:tol});const bad=[];let n=0,street=0;
   for(const a of AREAS)for(const m of [0,15,30,60]){const r=await ans(p,a,2,m);n++;
     if(r.best==="circle"){street++;if(r.search>tol)bad.push(`${a}/${m}: circling recommended with ${r.search} min usual search over a ${tol}-min limit`);}
     if(r.best==="pivot"&&r.pivotSearch>tol)bad.push(`${a}/${m}: farther out recommended with ${r.pivotSearch} min search over ${tol}`);
     if(r.beMin>tol+1e-9)bad.push(`${a}/${m}: limit ${r.beMin} over ${tol}`);
     if(tol===0&&r.timer)bad.push(`${a}/${m}: timer offered with "don't search"`);}
   ok(`Search limit ${tol} min: no recommendation or try-time goes past it (${n} answers, ${street} street)`,!bad.length&&!errs.length,bad.concat(errs).join("; "));await ctx.close();}
 {const {p,ctx}=await open({maxSearch:0,walk:5});const r=await ans(p,"bushwick",2,30);
  ok(`"Don't search" + 5-min walk where no garage is that close: says no option fits, names each reason`,r.conflict==="limits"&&/No option fits your limits/.test(r.head)&&/Garage:/.test(r.why),JSON.stringify({conflict:r.conflict,head:r.head,why:r.why}));await ctx.close();}
 {const {p,ctx}=await open({});await p.evaluate(()=>{trip.dur=9;trip.mins=60;store.set("lastTrip",trip);go("where");});
  await p.click('[data-area="uws"]');const dis=await p.$eval("#goBtn",e=>e.disabled),on=await p.$$eval(".chips .on",e=>e.length);
  await p.click('[data-dur="2"]');const dis2=await p.$eval("#goBtn",e=>e.disabled);await p.click('[data-mins="30"]');const dis3=await p.$eval("#goBtn",e=>e.disabled);
  ok("New destination: trip details start empty and must be chosen",dis&&on===0&&dis2&&!dis3,JSON.stringify({disabledAtStart:dis,chipsOn:on,afterDuration:dis2,afterDeadline:dis3}));
  const prefs=await p.$eval(".prefs",e=>e.innerText);ok("Trip screen shows the saved limits with a link to change them",/walk up to 15 min/.test(prefs)&&/up to 10 min/.test(prefs),prefs);
  await p.click("#goBtn");await p.waitForFunction(()=>view==="answer"&&!document.querySelector("#loadingCard"),null,{timeout:40000});
  await p.evaluate(()=>go("where"));await p.click("[data-repeat]");const rep=await p.evaluate(()=>[trip.dur,trip.mins]),dis4=await p.$eval("#goBtn",e=>e.disabled);
  ok('"Last trip" keeps that trip\'s details',rep[0]===2&&rep[1]===30&&!dis4,JSON.stringify(rep));await ctx.close();}
 {const {p,ctx}=await open({});const bad=[],seen=[];
  for(const a of ["parkslope","uws","midtown","dumbo","astoria"])for(const m of [15,30]){const r=await ans(p,a,2,m);if(r.conflict)continue;
    const parts=await p.evaluate(()=>{const v=[...document.querySelectorAll(".cost-rows>div:not(.tot) b")].map(e=>+e.textContent.replace(/[$,]/g,""));return v;});
    const tot=+r.cost.replace(/[$,]/g,""),sum=parts.reduce((x,y)=>x+y,0);seen.push(`${a}/${m}: ${parts.join("+")}=${tot}, table ${r.cmpTotal}`);
    if(Math.abs(sum-tot)>parts.length*0.5+0.01)bad.push(`${a}/${m}: parts ${sum} vs total ${tot}`);if(r.cmpTotal!==r.cost)bad.push(`${a}/${m}: breakdown ${r.cost} vs table ${r.cmpTotal}`);}
  ok("Cost breakdown adds up and matches the comparison table",!bad.length&&seen.length>0,(bad.length?bad.join("; ")+" | ":"")+seen.join(" | "));
  const r=await ans(p,"uws",2,30);ok("Garage list names the price source and that hours and spaces aren't known",/Price: /.test(r.garage)&&/Hours not verified/.test(r.garage)&&/Spaces: not confirmed/.test(r.garage),r.garage);await ctx.close();}
 console.log(res.join("\n"));console.log(`${res.filter(x=>x.startsWith("PASS")).length}/${res.length} passed`);await b.close();srv.close();})();
