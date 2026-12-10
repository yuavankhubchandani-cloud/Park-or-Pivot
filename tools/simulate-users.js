// Simulates randomized users with different phones, settings, clocks and behaviours going through the app:
// Where are you headed? -> trip details -> answer -> timer -> trips, plus the map, settings and reloads.
// Logs JS errors, bad text, layout overflow, logic contradictions, and any attempt to play sound.
//
// Setup (once):   npm install --no-save playwright && npx playwright install chromium-headless-shell
// Run:            node tools/simulate-users.js [users=100]
// Writes sim_findings.json (every finding) to the current folder and prints a summary.
const {chromium}=require('playwright');
const fs=require('fs'),http=require('http'),path=require('path');

const USERS=+process.argv[2]||100;
// Real answers from NYC's address search, recorded once (tools/fixtures/geosearch.json), replayed so tests stay offline.
const GEO=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures','geosearch.json'),'utf8'));
const ROOT=path.join(__dirname,'..');
const TYPES={'.html':'text/html; charset=utf-8','.json':'application/json','.png':'image/png','.webmanifest':'application/manifest+json'};
const rnd=a=>a[Math.floor(Math.random()*a.length)];
const ri=(a,b)=>a+Math.floor(Math.random()*(b-a+1));
const phones=[{w:320,h:568},{w:360,h:740},{w:375,h:667},{w:390,h:844},{w:414,h:896},{w:430,h:932},{w:768,h:1024},{w:1280,h:800}];
const AREAS=["astoria","bushwick","chelsea","chinatown","dumbo","evillage","fidi","flatiron","flushing","fordham","harlem","hellsk","jackson","midtown","parkslope","stgeorge","tribeca","ues","uws","village","wash","wburg"];
const HEAD={circle:"Keep circling",garage:"Take the garage",pivot:"Park farther, walk in"};
// The official street-cleaning suspension days, for the independent legality check below.
const ASP=new Set(JSON.parse(fs.readFileSync(path.join(__dirname,'..','data','asp.json'),'utf8')).dates);
const findings=[];
const stats={sessions:0,answers:0,plans:0,blocksChecked:0,noStreet:0,conflicts:{},rec:{},recByWhen:{},timers:0,timesUp:0,limitNone:0,noWalk:0,screensSeen:{}};
const note=(user,kind,msg)=>findings.push({user,kind,msg});
const bump=(o,k)=>{o[k]=(o[k]||0)+1;};

// Serve index.html on a free local port, so the script needs no separate server.
const server=http.createServer((req,res)=>{
  const rel=decodeURIComponent(req.url.split('?')[0]);const f=path.join(ROOT,rel==='/'?'index.html':rel);
  if(!f.startsWith(ROOT)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'content-type':TYPES[path.extname(f)]||'application/octet-stream'});res.end(fs.readFileSync(f));
});

(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const URL=`http://localhost:${server.address().port}/index.html`;
 let b=await chromium.launch();
 for(let u=1;u<=USERS;u++){ if(!b.isConnected()){b=await chromium.launch();} process.stderr.write(u%10===0?u+' ':'');
  const ph=rnd(phones);
  // Location: allowed in New York, allowed but far away, or blocked.
  const locKind=rnd(['nyc','nyc','away','blocked']);
  const geo=locKind==='nyc'?{latitude:40.65+Math.random()*.2,longitude:-74.02+Math.random()*.2}:locKind==='away'?{latitude:34.05,longitude:-118.24}:undefined;
  const ctx=await b.newContext({viewport:{width:ph.w,height:ph.h},deviceScaleFactor:1,geolocation:geo,permissions:geo?['geolocation']:[]});
  // Nothing leaves the machine: Google Maps, fonts and outbound links are blocked.
  await ctx.route(url=>!url.href.startsWith(URL.replace('/index.html','')),r=>{
    const u=new globalThis.URL(r.request().url());
    if(u.hostname==='geosearch.planninglabs.nyc'){const hit=GEO[u.searchParams.get('text')];return r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(hit||{type:'FeatureCollection',features:[]})});}
    return r.abort();});
  // Each user lives at a random moment in the coming week, so weekday day / evening / weekend all get exercised.
  const offset=Math.floor(Math.random()*7*86400000);
  await ctx.addInitScript(off=>{const D=Date;class FD extends D{constructor(...a){a.length?super(...a):super(D.now()+off);}static now(){return D.now()+off;}}window.Date=FD;},offset);
  // The app must stay silent: any attempt to make sound is recorded.
  await ctx.addInitScript(()=>{window.__audio=[];const rec=k=>window.__audio.push(k);
    for(const C of ['AudioContext','webkitAudioContext'])if(window[C])window[C]=class extends window[C]{constructor(...a){rec(C);super(...a);}};
    if(window.speechSynthesis)speechSynthesis.speak=()=>rec('speechSynthesis');
    HTMLMediaElement.prototype.play=function(){rec('media.play');return Promise.resolve();};
    if(window.Notification){const N=window.Notification;window.Notification=class extends N{constructor(t,o){if(!o||!o.silent)rec('notification with sound');super(t,o);}};}});
  const p=await ctx.newPage(); p.setDefaultTimeout(3000);
  p.on('pageerror',e=>note(u,'jserror',e.message));
  p.on('console',m=>{if(m.type()==='error'&&!/net::|ERR_FAILED|favicon|fonts|Failed to load resource/.test(m.text()))note(u,'console',m.text());});
  p.on('dialog',d=>{note(u,'dialog',d.message());d.dismiss();});
  const view=()=>p.evaluate(()=>view);
  const check=async(screen)=>{
    const [sw,cw]=await p.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.clientWidth]);
    if(sw>cw+1){const who=await p.evaluate(()=>{const cw=document.documentElement.clientWidth,all=[...document.querySelectorAll('#view *')].filter(e=>e.getBoundingClientRect().right>cw+1),leaf=all.filter(e=>![...e.children].some(c=>all.includes(c)));return leaf.slice(0,2).map(e=>`${e.tagName.toLowerCase()}.${(e.getAttribute('class')||'').replace(/ /g,'.')} "${(e.textContent||'').trim().slice(0,50)}"`).join('; ');});
      note(u,'overflow',`${screen} @${ph.w}px scrollWidth ${sw}>${cw}`);note(u,'overflow-where',who);}
    const bad=await p.evaluate(()=>{const m=document.body.innerText.match(/NaN|undefined|null|Infinity|\$-|−\$|\[object/g);return m?m.slice(0,3):null;});
    if(bad)note(u,'badtext',`${screen}: ${bad.join(',')}`);
    const clipped=await p.evaluate(()=>{const out=[];document.querySelectorAll('.choice,.seg button,.answer,.row,.g,.mini,.tabs button').forEach(el=>{const r=el.getBoundingClientRect();if(r.width>0&&(r.right>innerWidth+1||r.left<-1))out.push(el.className+':'+Math.round(r.right));});return out.slice(0,3);});
    if(clipped.length)note(u,'clipped',`${screen}: ${clipped.join(' ')}`);
    bump(stats.screensSeen,screen);
  };
  const expectView=async(want,ctxt)=>{const v=await view();if(v!==want)note(u,'nav',`${ctxt}: expected ${want} screen, got ${v}`);return v===want;};

  // One full plan: Where are you headed? -> trip details (how long, be there by) -> answer.
  const listPick=id=>p.click(`.section .list [data-area="${id}"]`);
  const planTrip=async()=>{
    if(await view()!=='where'){await p.click('#tabs [data-go=where]');}
    await check('where');
    const how=Math.random();
    if(how<.15&&await p.$('#locBtn')){ // location button
      await p.click('#locBtn');await p.waitForTimeout(400);
      if(await view()!=='trip'){const m=await p.$eval('#locMsg',e=>e.hidden?'':e.textContent);if(locKind==='nyc'&&geo)note(u,'logic',`location allowed in NYC but stayed on Where: "${m}"`);if(!m.trim())note(u,'ux','location tapped, no message shown');}
    } else if(how<.30&&await p.$('[data-repeat]')){ // "Last trip"
      await p.click('[data-repeat]');await expectView('trip','Last trip');
    } else if(how<.45){ // map tab
      await p.click('#tabs [data-go=map]');await p.waitForTimeout(80);await check('map');
      const pick=rnd(AREAS);await p.click(`[data-pick="${pick}"]`);
      await p.waitForTimeout(60);await check('map-selected');
      const m=await p.evaluate(()=>[document.querySelector('.mapframe iframe').src,document.querySelector('.pchip.on')?.dataset.pick]);
      if(!/google\.com\/maps/.test(m[0]))note(u,'logic',`map is not Google Maps: ${m[0].slice(0,60)}`);
      if(m[1]!==pick)note(u,'ux',`tapped ${pick} chip but ${m[1]} is highlighted`);
      const go=await p.$('.screen [data-area]');if(!go)note(u,'ux','picked on map, no button to continue');else{await go.click();await expectView('trip','map continue');}
    } else if(how<.62){ // an exact address
      const addr=rnd(Object.keys(GEO));await p.fill('#q',addr);
      const ok=await p.waitForSelector('[data-addr]',{timeout:3000}).catch(()=>null);
      if(!ok)note(u,'ux',`address "${addr}" showed no results`);
      else{const label=await p.$eval('[data-addr] .addr-title',e=>e.textContent);await p.click('[data-addr]');
        if(await expectView('trip','pick an address')){const h=await p.$eval('.screen h2',e=>e.textContent);if(h!==label)note(u,'ux',`picked "${label}" but trip screen says "${h}"`);stats.addresses=(stats.addresses||0)+1;}}
    } else if(how<.72){ // search
      const id=rnd(AREAS);const name=await p.evaluate(id=>AREAS.find(a=>a.id===id).name,id);
      await p.fill('#q',name.slice(0,ri(2,Math.min(8,name.length))));await p.waitForTimeout(60);await check('where-search');
      const hits=await p.$$('.section .list [data-area]');if(!hits.length)note(u,'ux',`search for part of "${name}" found nothing`);else await rnd(hits).click();
    }
    if(await view()==='where'){await listPick(rnd(AREAS));} // plain list pick
    if(!await expectView('trip','after picking a neighborhood'))return null;
    await check('trip');
    if(Math.random()<.1){await p.click('.backlink[data-go=where]');await expectView('where','back from trip details');await listPick(rnd(AREAS));}
    const dur=rnd([1,2,4,9]),mins=rnd([0,15,30,60]);
    await p.click(`[data-dur="${dur}"]`);await p.click(`[data-mins="${mins}"]`);
    if(await view()!=='trip')note(u,'nav','choosing a chip left the trip screen');
    const sel=await p.evaluate(()=>[trip.dur,trip.mins,document.querySelectorAll('.chips .on').length]);
    if(sel[0]!==dur||sel[1]!==mins||sel[2]!==2)note(u,'logic',`chips picked ${dur}/${mins} but trip is ${sel[0]}/${sel[1]} with ${sel[2]} highlighted`);
    await p.click('#goBtn');
    if(!await expectView('answer','Show my best option'))return null;
    await answerReady();await check('answer');
    if(Math.random()<.1){await p.click('.backlink[data-go=trip]');await expectView('trip','Edit trip');await p.click('#goBtn');await expectView('answer','Show my best option again');await answerReady();}
    return checkAnswer('answer');
  };

  // The answer appears only after sign records and walking routes are checked.
  const answerReady=()=>p.waitForFunction(()=>view!=='answer'||(!document.querySelector('#loadingCard')&&document.querySelector('.rec')),null,{timeout:15000}).catch(()=>note(u,'ux','answer never finished loading'));
  // Logic checks on the answer screen against the model's own numbers.
  const checkAnswer=async(screen)=>{
    await answerReady();
    const r=await p.evaluate(()=>{const r=result;const opt=k=>({na:r[k].na||'',tooLong:r[k].tooLong||'',cost:r[k].cost,late:r[k].late,walk:r[k].walk,noTime:!!r[k].noTime,time:r[k].time});
      return {head:document.querySelector('.rec h1').textContent,limit:(document.querySelector('.rec .limit')||{}).textContent||'',text:document.querySelector('.screen').innerText,
      step:document.querySelector('.col-main > p.fine').textContent,best:r.best.id,asap:r.asap,conflict:r.conflict,fb:r.fallback?r.fallback.id:'none',o:{circle:opt('circle'),garage:opt('garage'),pivot:opt('pivot')},
      beMin:r.beMin,tol:r.tol,slack:r.slack,asap:r.asap,search:r.search,W:r.W,area:placeOf().short,when:trip.when,bestRows:document.querySelectorAll('.opt.best').length,hasStart:!!document.querySelector('#startLive'),start:r.ctx.start,end:r.ctx.end};});
    stats.answers++;bump(stats.rec,r.head);stats.recByWhen[r.when]=stats.recByWhen[r.when]||{};bump(stats.recByWhen[r.when],r.best);if(r.conflict)bump(stats.conflicts,r.conflict);
    const avail=Object.entries(r.o).filter(([k,o])=>!o.na);
    if(r.o.pivot.na)stats.noWalk++;
    if(!r.limit)stats.limitNone++;
    if(!r.conflict&&r.head!==HEAD[r.best])note(u,'logic',`${screen}: headline "${r.head}" but model picked ${r.best}`);
    if(r.conflict==='late'&&!/No option gets you there by/.test(r.text))note(u,'logic',`${screen}: every option is late but the answer doesn't say so`);
    if(/double.?park/i.test(r.text))note(u,'logic',`${screen}: mentions double-parking`);
    if(!r.step.includes(r.area))note(u,'ux',`${screen}: step line "${r.step}" doesn't name ${r.area}`);
    if((!r.conflict||r.conflict==='late')&&r.bestRows!==1)note(u,'ux',`${screen}: ${r.bestRows} options marked best in Compare`);
    const canTimer=!r.conflict&&!r.o.circle.na&&r.beMin>=1;
    if(canTimer!==r.hasStart)note(u,'logic',`${screen}: timer ${r.hasStart?'offered':'missing'} (circling ${r.o.circle.na?'unavailable':'available'}, limit ${r.beMin.toFixed(1)}, conflict ${r.conflict})`);
    if(r.conflict==='late'&&r.beMin>0)note(u,'logic',`${screen}: everything is late but the street still gets ${r.beMin.toFixed(1)} min`);
    // Only options that exist and fit the walk limit may win, and an on-time option beats a late one.
    // Circling with no time left to switch to an on-time backup is not a safe option, so it can't be the cheapest one.
    if(!r.conflict&&r.asap){const fastest=Math.min(...avail.filter(([k,o])=>!o.tooLong).map(([k,o])=>o.time));if(r.o[r.best].time>fastest+0.01)note(u,'logic',`"Now" recommends ${r.best} (${r.o[r.best].time} min) but ${fastest} min is possible`);}
    if(!r.conflict&&!r.asap){const onTime=avail.filter(([k,o])=>!(o.late>0)&&!o.noTime&&!o.tooLong);
      if(r.best==='circle'&&r.o.circle.noTime)note(u,'logic','recommends circling with no time to switch to the backup');const sure=onTime.filter(([k,o])=>r.slack-o.time>3),pool=sure.length?sure:onTime,minCost=Math.min(...pool.map(([k,o])=>o.cost));   // an option with 3 min (the app's reserve) or less to spare only wins when nothing on time leaves more
      if(r.o[r.best].na)note(u,'logic',`recommends ${r.best}, which isn't available: ${r.o[r.best].na}`);
      if(r.o[r.best].walk>r.W)note(u,'logic',`recommends ${r.best} with a ${r.o[r.best].walk} min walk over the ${r.W} min limit`);
      if(r.o[r.best].late>0)note(u,'logic',`recommends ${r.best}, which is late, while an on-time option exists`);
      if(r.o[r.best].tooLong)note(u,'logic',`recommends ${r.best} although ${r.o[r.best].tooLong}`);
      if(r.beMin>r.tol+1e-9)note(u,'logic',`limit ${r.beMin} over the ${r.tol} min search limit`);
      if(r.o[r.best].cost-minCost>0.01)note(u,'logic',`best ${r.best} costs ${r.o[r.best].cost.toFixed(1)} but the cheapest dependable on-time option is ${minCost.toFixed(1)}`);}
    avail.forEach(([k,o])=>{if(o.walk>r.W)note(u,'logic',`${k} offered with a ${o.walk} min walk over the ${r.W} min limit`);});
    if(r.beMin>45)note(u,'logic',`limit ${r.beMin.toFixed(0)} min is over the 45 min cap`);
    if(r.o.circle.na)stats.noStreet++;
    // Every block shown must be legal for the whole stay, re-checked here against the raw rules (not the app's code):
    // no-parking periods, street cleaning (unless the city suspended it that day) and meter/time limits.
    const plan=await p.evaluate(()=>{const ctx=result.ctx,P=ctx.P;
      const shown=[...document.querySelectorAll('[data-plan] a.item')].map(a=>({bi:+a.dataset.bi,txt:a.textContent,b:ctx.blocks[+a.dataset.bi]}));
      const far=[...document.querySelectorAll('[data-plan="hunt"] a.item')].map(a=>ctx.blocks[+a.dataset.bi]).filter(b=>b&&Math.hypot((b.lat-P.lat)*111000,(b.lng-P.lng)*84200)>500).map(b=>b.on);
      return {shown,far,huntShown:!!document.querySelector('[data-plan="hunt"]')};});
    const ymd=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    const legal=b=>{const runs={};for(let t=r.start;t<r.end;t+=60000){const d=new Date(t),dow=d.getDay(),min=d.getHours()*60+d.getMinutes();
      for(let i=0;i<b.r.length;i++){const x=b.r[i];if(!((x[1]>>dow&1)&&min>=x[2]&&min<x[3])){runs[i]=0;continue;}
        if(x[0]==='ban')return 'no parking';if(x[0]==='asp'&&!ASP.has(ymd(d)))return 'street cleaning';
        if(x[4]){runs[i]=(runs[i]||0)+1;if(runs[i]>x[4]*60)return x[4]+'-hr limit';}}}return '';};
    stats.plans++;stats.blocksChecked+=plan.shown.length;
    for(const s of plan.shown){if(!s.b){note(u,'logic',`${screen}: unknown block ${s.txt.slice(0,40)}`);continue;}
      const why=legal(s.b);if(why)note(u,'logic',`${screen}: ${s.b.on} shown but not legal for the whole stay (${why})`);
      if(s.b.u)note(u,'logic',`${screen}: ${s.b.on} shown although a sign there couldn't be read`);
      if(s.b.p&&s.b.p.length)note(u,'logic',`${screen}: ${s.b.on} has a restriction on part of its curb but is offered as legal`);
      const w=s.txt.match(/(\d+)-min walk/);if(w&&+w[1]>r.W&&r.conflict!=='coverage')note(u,'logic',`${screen}: block ${s.b.on} is a ${w[1]}-min walk, over the ${r.W} min limit`);}
    if(r.best==='circle'&&!plan.huntShown)note(u,'ux',`${screen}: recommends circling but shows no hunt loop`);
    plan.far.forEach(on=>note(u,'logic',`${screen}: hunt-loop block ${on} is more than 500 m from the destination`));
    if(!r.conflict){
      if(r.best==='pivot'&&r.limit&&!/farther out/.test(r.limit))note(u,'ux',`recommends walk-in, but the limit line reads "${r.limit}"`);
      if(r.best==='circle'&&r.limit&&!(r.fb==='garage'?/garage/i:r.fb==='pivot'?/farther out/:/late|no backup/).test(r.limit))note(u,'ux',`recommends circling with ${r.fb} as backup, but the limit line reads "${r.limit}"`);
      if(r.best==='garage'&&r.limit&&r.beMin>=r.search)note(u,'ux',`garage answer offers a ${Math.round(r.beMin)} min street limit, longer than the ${r.search} min expected search`);}
    return r;
  };

  try{
   await p.goto(URL,{waitUntil:'domcontentloaded'});await p.waitForTimeout(150);stats.sessions++;
   await check('start');
   // some users go to settings first
   if(Math.random()<.35){
     await p.click('#settingsBtn');await expectView('settings','settings button');await check('settings');
     if(Math.random()<.5){await p.fill('#vot',String(rnd([5,10,15,25,40,60,100,200,0,-5,999,''])));await p.click('h1');
       const vot=await p.evaluate(()=>settings.vot);if(!(vot>=5&&vot<=200))note(u,'logic',`value of time saved as ${vot}`);}
     if(Math.random()<.5)await p.click(`[data-set=walk] button[data-v="${rnd([5,10,15,20])}"]`);
     if(await p.$('[data-set=mode]'))note(u,'logic','delivery mode is still offered in settings');
     if(Math.random()<.1)await p.click('#forgetBtn');
     await p.click('#settingsBtn');await expectView('where','settings button again');
   }
   const trips=ri(1,3);
   for(let t=0;t<trips;t++){
     const r=await planTrip(); if(!r)break;
     // look around the answer
     if(Math.random()<.4&&await p.$('details.how summary')){await p.click('details.how summary');await p.waitForTimeout(60);await check('answer-why');}
     if(Math.random()<.3){await p.click('#shareBtn');await p.waitForTimeout(60);}
     if(Math.random()<.6&&r.hasStart){
       await p.click('#startLive');if(!await expectView('timer','start timer'))continue;stats.timers++;
       await p.waitForTimeout(ri(200,1200));await check('timer');
       const lim=await p.evaluate(()=>[Math.round(Math.max(1,live.beMin)),document.querySelector('#limitNote').textContent,document.querySelector('#liveMsg').textContent]);
       if(lim[1]!==`limit ${lim[0]} min`)note(u,'ux',`timer shows "${lim[1]}" but limit is ${lim[0]} min`);
       if(!lim[2].trim())note(u,'ux','timer message empty');
       if(Math.random()<.4){ // jump the clock past the limit
         await p.evaluate(()=>{live.t0-=(Math.max(1,live.beMin)+1)*60000;});await p.waitForTimeout(1100);
         const m=await p.$eval('#liveMsg',e=>e.textContent);if(!/Time's up/.test(m))note(u,'logic',`past the limit but timer says "${m}"`);else stats.timesUp++;
         if((r.fb==='pivot')!==/farther out/.test(m))note(u,'ux',`timer fallback "${m}" doesn't match the ${r.fb} backup`);
       }
       if(Math.random()<.3){await p.click(`#tabs [data-go=${rnd(['where','map','history'])}]`);await p.waitForTimeout(60);await check('elsewhere-live');
         if(!await p.isVisible('#livePill'))note(u,'ux','timer running but no pill to get back to it');
         else{await p.click('#livePill');await expectView('timer','back to timer via pill');}}
       if(Math.random()<.2){await p.reload({waitUntil:'domcontentloaded'});await p.waitForTimeout(150);await expectView('timer','reload during timer');}
       const end=rnd(['found','found','garage','cancel']);
       const before=(await p.evaluate(()=>JSON.parse(localStorage.getItem('pop_history')||'[]'))).length;
       if(end==='cancel'){await p.click('#cancelLive');await expectView('where','cancel timer');}
       else{
         await p.click(end==='found'?'#foundBtn':'#pivotBtn');await p.waitForTimeout(450);
         if(await expectView('history',`end timer (${end})`)){await check('history');
           const first=await p.$eval('.list [data-load]',e=>e.textContent).catch(()=>'');
           if(!first)note(u,'logic','history empty after timer ended');
           else if(!(end==='found'?/Found a spot|Parked on the street/:/Stopped searching/).test(first))note(u,'logic',`ended with ${end} but newest trip reads "${first}"`);
           if(end!=='found'&&/Found|Parked|Used a garage/.test(first))note(u,'logic',`newest trip claims parking the user never confirmed: "${first}"`);
           // The outcome replaces the trip's planned entry: the count stays the same (one trip), and nothing else is lost.
           const hist=await p.evaluate(()=>JSON.parse(localStorage.getItem('pop_history')||'[]')),after=hist.length;
           if(after<before||after>Math.min(20,before+1))note(u,'logic',`history went from ${before} to ${after} entries when the timer ended`);
           if(hist[0]&&hist[0].id&&hist.slice(1).some(x=>x.id===hist[0].id))note(u,'logic','the same trip appears twice in history');
           if(Math.random()<.5){await p.click('.list [data-load]');if(await expectView('answer','open trip'))await checkAnswer('answer-from-history');}
         }
       }
     }
   }
   if(Math.random()<.15&&await view()!=='timer'){await p.click('#tabs [data-go=history]');if(await p.$('#clearHist')){await p.click('#clearHist');if(await p.$('[data-load]'))note(u,'logic','Clear left trips in history');}}
   // reload persistence
   if(Math.random()<.3){const hadLive=await p.evaluate(()=>!!live);await p.reload({waitUntil:'domcontentloaded'});await p.waitForTimeout(150);await check('reload');
     if(hadLive)await expectView('timer','reload with timer running');}
  }catch(e){note(u,'crash',e.message.split('\n').filter(l=>/^page\.|waiting for|element is/.test(l.trim())).slice(0,3).join(' | '));}
  try{const snd=await p.evaluate(()=>window.__audio||[]);if(snd.length)note(u,'audio',`page tried to make sound: ${[...new Set(snd)].join(', ')}`);}catch(e){}
  await ctx.close();
 }
 await b.close();server.close();
 const byKind={};findings.forEach(f=>{byKind[f.kind]=byKind[f.kind]||{};const k=f.msg.replace(/\d+(\.\d+)?/g,'#').slice(0,140);byKind[f.kind][k]=(byKind[f.kind][k]||0)+1;});
 console.log('\n'+JSON.stringify({stats,byKind},null,1));
 fs.writeFileSync('sim_findings.json',JSON.stringify(findings,null,1));
})();
