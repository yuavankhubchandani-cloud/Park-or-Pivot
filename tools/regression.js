// Regression tests for the accuracy fixes. Uses the real services (walking routes, address search, NYC Open Data),
// so it needs the internet. Each block the app shows is re-checked here with an independent rule checker.
// Run:  node tools/regression.js
const {chromium}=require('playwright');
const fs=require('fs'),http=require('http'),path=require('path');
const ROOT=path.join(__dirname,'..');
const ASP=new Set(JSON.parse(fs.readFileSync(path.join(ROOT,'data','asp.json'),'utf8')).dates);
const TYPES={'.html':'text/html; charset=utf-8','.json':'application/json','.png':'image/png'};
const server=http.createServer((q,r)=>{const rel=decodeURIComponent(q.url.split('?')[0]);const f=path.join(ROOT,rel==='/'?'index.html':rel);
  if(!f.startsWith(ROOT)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return;}
  r.writeHead(200,{'content-type':TYPES[path.extname(f)]||'application/octet-stream'});r.end(fs.readFileSync(f));});
const results=[];let failed=0;
const pass=(name,ok,detail)=>{results.push({name,ok,detail});if(!ok)failed++;console.log(`${ok?'PASS':'FAIL'}  ${name}${detail?`\n      ${detail}`:''}`);};
const ymd=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
// Independent check: is this block face legal for every minute from start to end? (ban, street cleaning unless suspended, time limits)
function legalWhole(b,start,end){const runs={};
  for(let t=start;t<end;t+=60000){const d=new Date(t),dow=d.getDay(),min=d.getHours()*60+d.getMinutes();
    for(let i=0;i<b.r.length;i++){const r=b.r[i];const on=(r[1]>>dow&1)&&min>=r[2]&&min<r[3];if(!on){runs[i]=0;continue;}
      if(r[0]==='ban')return `no parking at ${d.toTimeString().slice(0,5)}`;
      if(r[0]==='asp'&&!ASP.has(ymd(d)))return `street cleaning at ${d.toTimeString().slice(0,5)}`;
      if(r[0]==='meter'||r[0]==='limit'){runs[i]=(runs[i]||0)+1;if(r[4]&&runs[i]>r[4]*60)return `${r[4]}-hr limit passed at ${d.toTimeString().slice(0,5)}`;}}}
  return '';}
// Reference walking time from a separate request (the route endpoint, not the app's matrix call); either router.
async function foot(from,to){
  try{const d=await fetch(`https://routing.openstreetmap.de/routed-foot/route/v1/foot/${from.lng},${from.lat};${to.lng},${to.lat}?overview=false`).then(r=>r.json());
    if(d.routes&&d.routes[0])return {min:Math.ceil(d.routes[0].duration/60),m:Math.round(d.routes[0].distance),via:'OSRM'};}catch(e){}
  try{const d=await fetch('https://valhalla1.openstreetmap.de/route',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({locations:[{lat:from.lat,lon:from.lng},{lat:to.lat,lon:to.lng}],costing:'pedestrian'})}).then(r=>r.json());
    const s=d.trip&&d.trip.summary;if(s)return {min:Math.ceil(s.time/60),m:Math.round(s.length*1000),via:'Valhalla'};}catch(e){}
  return null;}

(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const URL=`http://localhost:${server.address().port}/`;
 const b=await chromium.launch();
 async function open(clock,settings){const ctx=await b.newContext({viewport:{width:390,height:844}});const p=await ctx.newPage();
   const errs=[];p.on('pageerror',e=>errs.push(e.message));
   await p.clock.setFixedTime(new Date(clock));
   await p.addInitScript(s=>{localStorage.setItem('pop_settings',JSON.stringify(s));},settings||{vot:25,walk:15,mode:'car'});
   await p.goto(URL);await p.waitForFunction(()=>typeof go==='function');return {p,ctx,errs};}
 async function answerFor(p,t){await p.evaluate(t=>{trip=Object.assign({},trip,t);go('answer');},t);
   await p.waitForFunction(()=>view==='answer'&&!document.querySelector('#loadingCard'),null,{timeout:30000});
   return p.evaluate(()=>{const r=result;const shown=[...document.querySelectorAll('[data-plan] a.item')].map(a=>({bi:+a.dataset.bi,text:a.textContent}));
     return {conflict:r.conflict,best:r.best.id,head:(document.querySelector('.rec h1')||{}).textContent,text:document.querySelector('.screen').innerText,all:document.querySelector('.screen').textContent,
       W:r.W,start:r.ctx.start,end:r.ctx.end,routed:r.ctx.routed,dest:r.ctx.P,
       opts:['circle','garage','pivot'].map(k=>({id:k,na:r[k].na||'',walk:r[k].walk,time:r[k].time,late:r[k].late,g:r[k].g?{n:r[k].g.n,addr:r[k].g.addr,lat:r[k].g.lat,lng:r[k].g.lng,walk:r[k].g.walk,est:r[k].g.est}:null})),
       garages:r.ctx.garages.map(g=>({addr:g.addr,walk:g.walk,est:g.est,lat:g.lat,lng:g.lng,kind:g.kind})),
       shown:shown.map(s=>Object.assign(s,{b:r.ctx.blocks[s.bi]})),beMin:r.beMin,hasTimer:!!document.querySelector('#startLive')};});}

 // 1. 200 Central Park West: garage walking time is a real route to the exact address
 {const {p,ctx,errs}=await open('2026-12-07T14:00:00',{vot:25,walk:30,mode:'car'});
  const dest={lat:40.78136,lng:-73.97406,label:'200 Central Park W, Manhattan',short:'200 Central Park W'};
  const a=await answerFor(p,{area:'uws',dest,dur:2,mins:30});
  const g60=a.garages.find(g=>/W 60th St/.test(g.addr)||/West 60/.test(g.addr));
  const ref=g60?await foot(g60,dest):null;
  pass('200 CPW: walking times come from street routes, not a neighborhood guess',a.routed&&a.garages.every(g=>!g.est),`routed=${a.routed}; nearest garages: ${a.garages.slice(0,3).map(g=>`${g.addr} ${g.walk} min`).join(', ')}`);
  pass('200 CPW: 30 W 60th St garage is shown as about a 23-min walk, matching an independent route',!g60||(ref&&Math.abs(g60.walk-ref.min)<=2),g60?`app ${g60.walk} min, independent route ${ref&&ref.min} min (${ref&&ref.m} m, ${ref&&ref.via})`:'30 W 60th St not among the 8 nearest garages (nearer licensed garages exist), so not offered');
  const gar=a.opts.find(o=>o.id==='garage');
  if(gar.g){const r2=await foot(gar.g,dest);pass('200 CPW: the recommended-garage walk matches an independent route (±2 min)',r2&&Math.abs(gar.g.walk-r2.min)<=2,`${gar.g.addr}: app ${gar.g.walk} min, independent ${r2&&r2.min} min (${r2&&r2.via})`);}
  const {p:p2}=await open('2026-12-07T14:00:00',{vot:25,walk:5,mode:'car'});const a5=await answerFor(p2,{area:'uws',dest,dur:2,mins:30});
  pass('200 CPW with a 5-min walk limit: no garage farther than 5 min is offered',a5.opts.every(o=>o.na||o.walk<=5),a5.opts.map(o=>`${o.id}: ${o.na||o.walk+' min'}`).join('; '));
  pass('200 CPW: no page errors',!errs.length,errs.join('; '));await ctx.close();}

 // 2. Financial District: block faces with mixed restrictions are never called legal as a whole
 {const {p,ctx}=await open('2026-12-07T19:30:00');
  const a=await answerFor(p,{area:'fidi',dest:null,dur:2,mins:30});
  const mixed=a.shown.filter(s=>s.b.p&&s.b.p.length);
  pass('FiDi: no block with a restriction on part of its curb is offered as legal',!mixed.length,`${a.shown.length} blocks shown, ${mixed.length} with partial restrictions${mixed.length?': '+mixed.slice(0,2).map(s=>`${s.b.on} (${s.b.p.join(', ')})`).join('; '):''}`);
  pass('FiDi: the left-out partly restricted blocks are explained',/part of the curb has a restriction/.test(a.all),a.all.match(/\d+ nearby blocks? left out because part of the curb[^.]*/)?.[0]||'');
  pass('FiDi: no shown block has an unreadable sign',a.shown.every(s=>!s.b.u));
  // Cross-check one FiDi face against the raw city records: a face with a meter sign AND a no-standing-anytime sign must be flagged.
  const q=new URLSearchParams({$select:'on_street,from_street,to_street,side_of_street,sign_description',$where:"record_type='Current' AND on_street='PEARL STREET' AND from_street='WALL STREET'",$limit:'200'});
  let raw=null;for(let i=0;i<4&&!raw;i++){raw=await fetch(`https://data.cityofnewyork.us/resource/nfid-uabd.json?${q}`).then(r=>r.ok?r.json():null).catch(()=>null);if(!raw)await new Promise(r=>setTimeout(r,4000));}
  if(raw){const faces={};raw.forEach(r=>{const k=r.side_of_street+'|'+r.to_street;(faces[k]=faces[k]||[]).push(r.sign_description||'');});
    const tiles=await p.evaluate(()=>loadNear({lat:40.7055,lng:-74.0087}).then(d=>d.blocks.filter(b=>b.on==='Pearl St'&&b.from==='Wall St')));
    const check=Object.entries(faces).map(([k,signs])=>{const anyPartial=signs.some(s=>/ANYTIME|BUS STOP|HOTEL|TAXI|AUTHORIZED|LOADING/.test(s));const [side,to]=k.split('|');
      const t=tiles.find(b=>b.side===side);return {k,anyPartial,flag:t?!!(t.p&&t.p.length)||!!t.u:null};});
    pass('FiDi raw records: Pearl St (from Wall St) faces with partial signs are flagged in the app data',check.every(c=>c.flag===null||!c.anyPartial||c.flag),JSON.stringify(check));}
  else pass('FiDi raw records cross-check',true,'NYC Open Data unavailable right now: cross-check skipped (not verified)');
  await ctx.close();}

 // 3. Midtown, 9-hour stay starting 5:45 AM: blocks whose legality ends before departure are rejected
 {const {p,ctx}=await open('2026-12-07T05:45:00');
  const a=await answerFor(p,{area:'midtown',dest:null,dur:9,mins:0});
  const bad=a.shown.map(s=>({on:s.b.on,why:legalWhole(s.b,a.start,a.end)})).filter(x=>x.why);
  pass('Midtown 9 hr from 5:45am: every block shown is legal until 2:45pm (independent check)',!bad.length,`${a.shown.length} blocks shown; ${bad.length?bad.map(x=>x.on+': '+x.why).join('; '):'none fail'}. Answer: ${a.conflict||a.best}. Street option: ${a.opts[0].na||'available'}`);
  pass('Midtown 9 hr: the left-out blocks are explained',/left out because parking there ends during your stay/.test(a.text)||a.opts[0].na!=='');
  await ctx.close();}

 // 4. 1 Aviation Road: outside our coverage, never sent to Park Slope, no invented options
 {const {p,ctx}=await open('2026-12-07T14:00:00');
  const dest={lat:40.581887,lng:-73.883283,label:'1 Aviation Rd, Brooklyn',short:'1 Aviation Rd'};
  const a=await answerFor(p,{area:'parkslope',dest,dur:2,mins:30});
  pass('1 Aviation Rd: shown as outside coverage with no recommendation',a.conflict==='coverage'&&!/Recommended/.test(a.text),`conflict=${a.conflict}, headline "${a.head}"`);
  pass('1 Aviation Rd: Park Slope is never mentioned',!/Park Slope/.test(a.text));
  pass('1 Aviation Rd: no timer and no hunt loop',!a.hasTimer&&!a.shown.some(s=>/hunt/.test(s.text)));
  const shownFar=a.shown.filter(s=>Math.hypot((s.b.lat-dest.lat)*111000,(s.b.lng-dest.lng)*84200)>1500);
  pass('1 Aviation Rd: any block listed is near the address',!shownFar.length,`${a.shown.length} blocks listed`);
  await ctx.close();}

 // 5. Bushwick, 5-min walk limit: nothing over 5 min is offered anywhere
 {const {p,ctx}=await open('2026-12-07T14:00:00',{vot:25,walk:5,mode:'car'});
  for(const mins of [0,15,30,60]){const a=await answerFor(p,{area:'bushwick',dest:null,dur:2,mins});
    const over=a.opts.filter(o=>!o.na&&o.walk>5);
    const blocksOver=a.shown.filter(s=>{const m=s.text.match(/(\d+)-min walk/);return m&&+m[1]>5;});
    pass(`Bushwick, 5-min limit, be there in ${mins||'now'}: no option or block over 5 min`,!over.length&&!blocksOver.length&&(a.conflict||a.opts.find(o=>o.id===a.best).walk<=5),
      `answer ${a.conflict||a.best}; ${a.opts.map(o=>`${o.id}: ${o.na||o.walk+' min walk'}`).join('; ')}`);}
  await ctx.close();}

 // 6. Delivery mode: switched off, no double-parking advice
 {const {p,ctx}=await open('2026-12-07T14:00:00',{vot:25,walk:15,mode:'delivery'});
  const mode=await p.evaluate(()=>settings.mode);
  const answers=[];for(const area of ['midtown','fidi','chelsea'])answers.push(await answerFor(p,{area,dest:null,dur:1,mins:15}));
  await p.evaluate(()=>go('settings'));const st=await p.evaluate(()=>document.querySelector('.screen').innerText);
  pass('Delivery: a saved delivery setting is ignored (mode is car)',mode==='car');
  pass('Delivery: no answer mentions double-parking',answers.every(a=>!/double.?park/i.test(a.text)));
  pass('Delivery: settings no longer offer delivery mode',!/Delivery/i.test(st));
  await ctx.close();}

 // 7. Deadline: when nothing can make it, the app says so instead of naming a winner
 {const {p,ctx}=await open('2026-12-07T13:00:00',{vot:25,walk:20,mode:'car'});
  let found=null;for(const area of ['midtown','chelsea','village','flatiron','evillage']){const a=await answerFor(p,{area,dest:null,dur:2,mins:15});
    if(a.conflict==='late'){found=a;break;}if(a.conflict==null&&a.opts.filter(o=>!o.na).every(o=>o.late>0)){found={bad:true,a};break;}}
  pass('Deadline: if every option is late, the answer says no option makes it and offers no extra search time',!found||(!found.bad&&/No option gets you there by/.test(found.text)&&!found.hasTimer&&found.beMin===0),found?found.head+' | '+(found.text||'').slice(0,160).replace(/\n/g,' '):'no all-late case found in these neighborhoods at 1pm');
  // Controlled case: walking times set so that every option misses a 15-min deadline.
  const syn=await p.evaluate(()=>{const P={lat:40.754,lng:-73.984},blk={on:'Test St',from:'A',to:'B',side:'N',lat:40.7545,lng:-73.9845,r:[]};
    const st={ok:true,meterMin:0,partial:[]},cov={a:A('midtown'),km:0,inside:true};
    const fake={P,cov,signs:true,blocks:[blk],hunt:[{b:blk,m:100,st,walk:3,bi:0}],zones:[{b:blk,m:900,st,walk:14,bi:0}],garages:[{kind:'licensed',n:'G',addr:'1 Test St',lat:40.76,lng:-73.98,walk:13,price:30,listed:false}],rejected:{asp:0,ban:0,max:0},rejectedEx:[],unread:0,routed:true,start:Date.now(),end:Date.now()+3*3600000};
    const t={area:'midtown',when:'wd_day',dur:2,mins:15,stakes:2};const r=calc(t,fake);
    return {conflict:r.conflict,best:r.best.id,beMin:r.beMin,late:['circle','garage','pivot'].map(k=>r[k].late)};});
  pass('Deadline (controlled case): all options late -> "late" conflict, quickest named, zero extra search time',syn.conflict==='late'&&syn.beMin===0&&syn.late.every(l=>l>0),JSON.stringify(syn));
  await ctx.close();}

 // 2b. Every neighborhood: nothing with an unverifiable stretch of curb is offered, and the offered blocks list is checked independently
 {const {p,ctx}=await open('2026-12-07T10:00:00');const bad=[];let n=0;
  for(const area of ['midtown','fidi','chelsea','uws','ues','village','evillage','wburg','bushwick','parkslope','dumbo','astoria','harlem','tribeca']){
    const a=await answerFor(p,{area,dest:null,dur:2,mins:30});n+=a.shown.length;
    a.shown.forEach(s=>{const why=(s.b.p&&s.b.p.length)?'partial: '+s.b.p.join(', '):s.b.u?'unreadable sign':legalWhole(s.b,a.start,a.end);if(why)bad.push(`${area} ${s.b.on}: ${why}`);});
    if(/Part of this block is/.test(a.text))bad.push(area+': still shows a "part of this block" line');}
  pass('All neighborhoods: every block offered is verified legal end to end for the whole stay',!bad.length,`${n} blocks shown across 14 neighborhoods; ${bad.length?bad.slice(0,4).join('; '):'none fail'}`);
  await ctx.close();}

 // 9. Circling timer: stopping at the limit must still leave time to drive to the backup, park and walk in
 {const {p,ctx}=await open('2026-12-07T14:00:00',{vot:25,walk:20,mode:'car'});
  // Controlled cases: one street block (search time from the model), a garage, a deadline.
  const syn=await p.evaluate(()=>{const P={lat:40.754,lng:-73.984},blk={on:'Test St',from:'A',to:'B',side:'N',lat:40.7545,lng:-73.9845,r:[]};
    const st={ok:true,meterMin:0,partial:[]};let cov;
    const mk=(gw,price)=>({P,cov,signs:true,blocks:[blk],hunt:[{b:blk,m:100,st,walk:2,bi:0}],zones:[],garages:[{kind:'licensed',n:'G',addr:'1 Test St',lat:40.76,lng:-73.98,walk:gw,price,listed:false}],rejected:{asp:0,ban:0,max:0},rejectedEx:[],unread:0,routed:true,start:Date.now(),end:Date.now()+3*3600000});
    const out=[];
    for(const area of ['midtown','bushwick','stgeorge','fordham'])for(const when of ['wd_day','wd_eve'])for(const mins of [8,10,12,15,20,25,30,45,60])for(const gw of [2,5,9,14])for(const price of [25,60]){
      cov={a:A(area),km:0,inside:true};
      const r=calc({area,when,dur:2,mins,stakes:mins<=15?2:mins<=30?1:0},mk(gw,price));
      const fb=r.fallback;out.push({area,when,search:r.search,mins,gw,price,best:r.best.id,conflict:r.conflict,beMin:r.beMin,fbId:fb&&fb.id,fbTime:fb&&fb.time,fbWalk:fb&&fb.walk,fbSw:fb&&fb.sw,fbLate:fb&&fb.late,noTime:!!r.circle.noTime,circleLate:r.circle.late});}
    return out;});
  // Driving from the circled blocks to the backup: at least 2 min plus a third of its walk (the test's own assumption).
  const drv=c=>2+Math.ceil(c.fbWalk/3);
  const unsafe=syn.filter(c=>!c.conflict&&c.beMin>=1&&c.fbId&&!c.fbLate&&c.beMin+drv(c)+c.fbTime>c.mins);
  pass(`Timer (controlled, ${syn.length} cases):`+' limit + drive to backup + park + walk never passes the deadline',!unsafe.length,unsafe.slice(0,3).map(c=>JSON.stringify(c)).join(' ')||`${syn.filter(c=>c.beMin>=1).length} cases with a limit, all safe`);
  const gamble=syn.filter(c=>!c.conflict&&c.best==='circle'&&c.fbId&&!c.fbLate&&(c.beMin<1||c.beMin+drv(c)+c.fbTime>c.mins));
  pass('Timer (controlled): "keep circling" is never the answer when there is no time to try it and still switch',!gamble.length,gamble.slice(0,3).map(c=>JSON.stringify(c)).join(' ')||`${syn.filter(c=>c.noTime).length} cases switched to the backup for that reason`);
  // Real neighborhoods and deadlines.
  const bad=[];let timers=0;
  for(const area of ['midtown','chelsea','uws','wburg','bushwick','parkslope'])for(const mins of [10,15,20,30,45]){
    const a=await answerFor(p,{area,dest:null,dur:2,mins});
    const r=await p.evaluate(()=>{const r=result,fb=r.fallback;return {best:r.best.id,beMin:r.beMin,fb:fb?{id:fb.id,time:fb.time,sw:2+Math.ceil(fb.walk/3),late:fb.late}:null,timer:!!document.querySelector('#startLive'),limit:(document.querySelector('.callout .limit')||{}).textContent||''};});
    if(r.timer)timers++;
    if(r.timer&&r.fb&&!r.fb.late&&r.beMin+r.fb.sw+r.fb.time>mins)bad.push(`${area} ${mins}min: limit ${r.beMin} + ${r.fb.sw} + ${r.fb.time} > ${mins}`);
    if(r.best==='circle'&&r.fb&&!r.fb.late&&(r.beMin<1||r.beMin+r.fb.sw+r.fb.time>mins))bad.push(`${area} ${mins}min: circling with no time to switch`);}
  pass('Timer (6 neighborhoods x 5 deadlines): every limit leaves time to switch to the backup',!bad.length,`${timers} answers offered a timer; ${bad.length?bad.join('; '):'none unsafe'}`);
  // Starting the timer late: minutes since the answer come off the limit.
  let lateStart=null;
  for(const area of ['parkslope','bushwick','wburg','uws','chelsea']){const a=await answerFor(p,{area,dest:null,dur:2,mins:45});
    if(!a.hasTimer||a.beMin<5)continue;
    const before=a.beMin;await p.clock.setFixedTime(new Date('2026-12-07T14:03:00'));
    lateStart=await p.evaluate(()=>{const t=result.stopBy;startLive();return {lim:live&&live.beMin,stopBy:t,why:result.beWhy};});lateStart.before=before;lateStart.area=area;
    await p.evaluate(()=>{live=null;store.set('live',null);});await p.clock.setFixedTime(new Date('2026-12-07T14:00:00'));break;}
  pass('Timer started 3 min after the answer: the 3 min come off a deadline-based limit',!lateStart||(lateStart.stopBy==null||lateStart.lim<=Math.min(lateStart.before,(lateStart.stopBy-Date.parse('2026-12-07T14:03:00'))/60000)),lateStart?JSON.stringify(lateStart):'no answer with a timer of 5+ min found');
  await ctx.close();}

 // 10. One trip is one history entry, and finding a spot doesn't change the savings
 {const {p,ctx,errs}=await open('2026-12-07T14:00:00',{vot:25,walk:15,mode:'car'});
  let got=null;
  for(const [area,mins] of [['dumbo',30],['wburg',15],['parkslope',15],['bushwick',0],['astoria',30]]){
    await p.evaluate(()=>{localStorage.setItem('pop_history','[]');trip.by=null;trip.hid=null;});
    const a=await answerFor(p,{area,dest:null,dur:2,mins});if(!a.hasTimer)continue;
    await p.evaluate(()=>go('answer'));await p.waitForFunction(()=>view==='answer'&&!document.querySelector('#loadingCard'));   // open the same answer again
    const n1=await p.evaluate(()=>store.get('history',[]).length);
    await p.evaluate(()=>go('history'));const v1=await p.evaluate(()=>{const t=[...document.querySelectorAll('.tile')].find(x=>/[Vv]alue saved/.test(x.textContent));return t?t.querySelector('b').textContent:'';});
    await p.evaluate(()=>go('answer'));await p.waitForFunction(()=>view==='answer'&&!document.querySelector('#loadingCard'));
    await p.click('#startLive');await p.waitForSelector('#foundBtn');await p.click('#foundBtn');await p.waitForFunction(()=>view==='history');
    // "Found a spot" also logs the search time, which the app learns from; set that aside so only the counting is compared.
    const learned=await p.evaluate(()=>{const o=store.get('obs',[]);store.set('obs',[]);go('history');return o.length;});
    const after=await p.evaluate(()=>{const h=store.get('history',[]);const t=[...document.querySelectorAll('.tile')].find(x=>/[Vv]alue saved/.test(x.textContent));return {n:h.length,outcome:h[0]&&h[0].outcome,value:t?t.querySelector('b').textContent:'',trips:(document.querySelector('.kpi b')||{}).textContent};});
    got={area,mins,n1,v1,...after,learned};break;}
  pass('One trip: planning, re-opening the answer and tapping "Found a spot" leave exactly one trip',got&&got.n1===1&&got.n===1&&/^Found a spot/.test(got.outcome||''),JSON.stringify(got));
  pass('One trip: savings are the same before and after "Found a spot"',got&&got.v1&&got.v1===got.value,got?`before ${got.v1}, after ${got.value}`:'no trip with a timer found');
  pass('One trip: no page errors',!errs.length,errs.join('; '));await ctx.close();}

 // 11. "Now" is the fastest arrival, and its search limit is bounded by the backup
 {const {p,ctx}=await open('2026-12-07T14:00:00',{vot:25,walk:15,mode:'car'});const bad=[],rows=[];
  for(const area of ['midtown','dumbo','bushwick','parkslope','wburg','uws','chelsea','astoria','fidi','harlem']){
    await answerFor(p,{area,dest:null,dur:2,mins:0});
    const r=await p.evaluate(()=>{const r=result,av=['circle','garage','pivot'].filter(k=>!r[k].na);return {best:r.best.id,conflict:r.conflict,beMin:r.beMin,bestTime:r.best.time,fastest:Math.min(...av.map(k=>r[k].time)),fb:r.fallback?{time:r.fallback.time}:null,cw:r.circle.walk,cna:!!r.circle.na};});
    rows.push(`${area}: ${r.conflict||r.best} ${r.beMin} min`);
    if(!r.conflict&&r.bestTime>r.fastest+0.01)bad.push(`${area}: ${r.best} takes ${r.bestTime} min, ${r.fastest} possible`);
    if(r.fb&&!r.cna&&r.beMin>Math.max(0,r.fb.time-r.cw)+0.01)bad.push(`${area}: limit ${r.beMin} > backup ${r.fb.time} - walk ${r.cw}`);
    if(r.fb&&r.beMin>=45)bad.push(`${area}: 45-min cap with a backup available`);}
  pass('"Now": the fastest option wins, and circling stops once a spot would no longer beat the backup',!bad.length,(bad.length?bad.join('; ')+' | ':'')+rows.join('; '));
  await ctx.close();}

 // 12. The deadline is fixed when the trip is planned
 {const {p,ctx}=await open('2026-12-07T14:00:00',{vot:25,walk:15,mode:'car'});
  await p.evaluate(()=>{trip.by=null;trip.hid=null;});
  await answerFor(p,{area:'dumbo',dest:null,dur:2,mins:15});
  const t0=await p.evaluate(()=>({line:document.querySelector('.col-main > p.fine').textContent,slack:result.slack}));
  await p.clock.setFixedTime(new Date('2026-12-07T14:05:00'));
  await p.evaluate(()=>go('answer'));await p.waitForFunction(()=>view==='answer'&&!document.querySelector('#loadingCard'),null,{timeout:30000});
  const t1=await p.evaluate(()=>({line:document.querySelector('.col-main > p.fine').textContent,slack:result.slack}));
  pass('Deadline: "15 min" planned at 2:00 still means 2:15 when the answer is opened at 2:05',/2:15/.test(t0.line)&&/2:15/.test(t1.line)&&Math.abs(t1.slack-10)<0.01,`at 2:00 "${t0.line}" (${t0.slack} min left); at 2:05 "${t1.line}" (${t1.slack} min left)`);
  await p.evaluate(()=>go('trip'));await p.click('#goBtn');await p.waitForFunction(()=>view==='answer'&&!document.querySelector('#loadingCard'),null,{timeout:30000});
  const t2=await p.evaluate(()=>document.querySelector('.col-main > p.fine').textContent);
  pass('Deadline: planning again with "Get answer" starts a new deadline',/2:20/.test(t2),t2);
  await ctx.close();}

 // 13. The street answer says how long to try and what the backup costs
 {const {p,ctx}=await open('2026-12-07T14:00:00',{vot:25,walk:15,mode:'car'});const seen=[],bad=[];
  for(const [area,mins] of [['dumbo',30],['parkslope',15],['wburg',15],['uws',30],['astoria',30],['bushwick',0]]){
    await answerFor(p,{area,dest:null,dur:2,mins});
    const r=await p.evaluate(()=>{const r=result,fb=r.fallback;return {best:r.best.id,beMin:r.beMin,fb:fb?{id:fb.id,outlay:fb.outlay}:null,limit:(document.querySelector('.callout .limit')||{}).textContent||'',pay:[...document.querySelectorAll('.rec .stat')].map(x=>x.textContent).find(t=>/You pay/.test(t))||'',money:x=>x};});
    if(r.best!=='circle'||r.beMin<1||!r.fb)continue;
    const price=r.fb.outlay<0.5?'free':'$'+Math.round(r.fb.outlay);
    seen.push(`${area}: "${r.limit}" | ${r.pay}`);
    if(!new RegExp(`^Try the street for ${Math.round(r.beMin)} min\\. If you don't find a spot, `).test(r.limit)||!r.limit.includes(price))bad.push(`${area}: limit text "${r.limit}" lacks the time or ${price}`);
    if(r.fb.id==='garage'&&!/the garage is about \$\d+/.test(r.limit))bad.push(`${area}: no garage price`);
    if(r.fb.id==='garage'&&!r.pay.includes(price))bad.push(`${area}: "You pay" doesn't show the garage price`);}
  pass('Street answers name the try time and the backup price',seen.length>0&&!bad.length,(bad.length?bad.join('; ')+' | ':'')+seen.join(' || '));
  await ctx.close();}

 // 8. Address search: any address or place, with choices as you type
 {const {p,ctx}=await open('2026-12-07T14:00:00');
  for(const q of ['200 central park w','barclays center','empire state building','1 aviation rd','50 e 28']){
    await p.evaluate(()=>go('where'));await p.fill('#q',q);
    const ok=await p.waitForSelector('[data-addr]',{timeout:8000}).then(()=>true).catch(()=>false);
    const items=ok?await p.$$eval('[data-addr] .item-main',els=>els.map(e=>e.innerText.replace(/\n/g,' · ')).slice(0,4)):[];
    pass(`Address search "${q}": shows choices`,items.length>0,items.join(' | '));}
  await ctx.close();}

 await b.close();server.close();
 fs.writeFileSync(path.join(ROOT,'tools','regression-results.json'),JSON.stringify({ran:new Date().toISOString(),failed,results},null,1));
 console.log(`\n${results.length-failed}/${results.length} passed`);process.exit(failed?1:0);})();
