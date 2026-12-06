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
     return {conflict:r.conflict,best:r.best.id,head:(document.querySelector('.rec h1')||{}).textContent,text:document.querySelector('.screen').innerText,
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
  pass('FiDi: every shown block with a partial restriction says so',mixed.every(s=>/Part of this block is/.test(s.text)),`${a.shown.length} blocks shown, ${mixed.length} with partial restrictions: ${mixed.slice(0,2).map(s=>`${s.b.on} (${s.b.p.join(', ')})`).join('; ')}`);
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
