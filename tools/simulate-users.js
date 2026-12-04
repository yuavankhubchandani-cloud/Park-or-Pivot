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
const HEAD={circle:"Keep circling",garage:"Take the garage",pivot:"Park farther, walk in"}, HEAD_DELIVERY={circle:"Hunt for a loading zone",garage:"Double-park and go",pivot:"Park a block out, carry in"};
const findings=[];
const stats={sessions:0,answers:0,plans:0,blocksChecked:0,noStreet:0,rec:{},recByWhen:{},timers:0,timesUp:0,limitNone:0,noWalk:0,screensSeen:{}};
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
 const b=await chromium.launch();
 for(let u=1;u<=USERS;u++){ process.stderr.write(u%10===0?u+' ':'');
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
    if(sw>cw+1)note(u,'overflow',`${screen} @${ph.w}px scrollWidth ${sw}>${cw}`);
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
      else{const label=await p.$eval('[data-addr] b',e=>e.textContent);await p.click('[data-addr]');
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
    await p.waitForTimeout(80);await check('answer');
    if(Math.random()<.1){await p.click('.backlink[data-go=trip]');await expectView('trip','Edit trip');await p.click('#goBtn');await expectView('answer','Show my best option again');}
    return checkAnswer('answer');
  };

  // Logic checks on the answer screen against the model's own numbers.
  const checkAnswer=async(screen)=>{
    const r=await p.evaluate(()=>{const r=result;return {head:document.querySelector('.rec h1').textContent,limit:(document.querySelector('.rec .limit')||{}).textContent||'',
      step:document.querySelector('.screen > p.fine').textContent,best:r.best.id,costs:{circle:r.circle.cost,garage:r.garage.cost,pivot:r.pivot.cost},late:{circle:r.circle.late,garage:r.garage.late,pivot:r.pivot.late},
      beMin:r.beMin,slack:r.slack,search:r.search,allowed:r.pivot.allowed,delivery:!!r.delivery,noStreet:!!r.noStreet,area:placeOf().short,when:trip.when,bestRows:document.querySelectorAll('.opt.best').length,hasStart:!!document.querySelector('#startLive')};});
    stats.answers++;bump(stats.rec,r.head);stats.recByWhen[r.when]=stats.recByWhen[r.when]||{};bump(stats.recByWhen[r.when],r.best);
    if(r.allowed===false)stats.noWalk++;
    if(!r.limit)stats.limitNone++;
    const want=(r.delivery?HEAD_DELIVERY:HEAD)[r.best];
    if(r.head!==want)note(u,'logic',`${screen}: headline "${r.head}" but model picked ${r.best}`);
    if(!r.step.includes(r.area))note(u,'ux',`${screen}: step line "${r.step}" doesn't name ${r.area}`);
    if(r.bestRows!==1)note(u,'ux',`${screen}: ${r.bestRows} options marked best in Compare`);
    if(!r.hasStart)note(u,'ux',`${screen}: no way to start the timer`);
    const minCost=Math.min(r.costs.circle,r.costs.garage,r.allowed===false?1e9:r.costs.pivot);
    if(r.costs[r.best]-minCost>6.01&&!(r.best==='garage'&&r.late.circle>0)&&!r.noStreet)note(u,'logic',`best ${r.best} costs ${r.costs[r.best].toFixed(1)} but min is ${minCost.toFixed(1)}`);
    if(r.best==='pivot'&&r.allowed===false)note(u,'logic','recommends walk-in but the walk is over the max-walk setting');
    if(!r.delivery&&r.best==='circle'&&r.late.circle>0&&r.slack>0)note(u,'logic',`recommends circling while circling is ${r.late.circle.toFixed(0)} min late (slack ${r.slack})`);
    if(r.beMin>45)note(u,'logic',`limit ${r.beMin.toFixed(0)} min is over the 45 min cap`);
    if(r.noStreet)stats.noStreet++;
    // Street plan: every block shown must really be legal at the arrival time (checked here against the raw rules, not the app's own code).
    if(!r.delivery){
      await p.waitForFunction(()=>[...document.querySelectorAll('[data-plan-slot]')].every(el=>el.children.length),null,{timeout:4000}).catch(()=>note(u,'ux',`${screen}: street plan never loaded`));
      const plan=await p.evaluate(()=>{const P=placeOf(),data=blockReady[pointKey(P)];if(!data)return {missing:true};
        const arrive=Date.now()+(trip.mins||0)*60000,d=new Date(arrive),dow=d.getDay(),min=d.getHours()*60+d.getMinutes();
        const shown=[...document.querySelectorAll('[data-plan] a.item')].map(a=>[+a.dataset.bi,a.textContent]);
        const bad=[];for(const [bi,txt] of shown){const b=data.blocks[bi];
          if(!b){bad.push('unknown block '+txt.slice(0,40));continue;}
          if(b.r.some(r=>r[0]==='ban'&&(r[1]>>dow&1)&&min>=r[2]&&min<r[3]))bad.push('illegal at arrival: '+txt.slice(0,50));}
        const far=[...document.querySelectorAll('[data-plan="hunt"] a.item')].map(a=>data.blocks[+a.dataset.bi]).filter(b=>b&&Math.hypot((b.lat-P.lat)*111000,(b.lng-P.lng)*84200)>500).map(b=>b.on);
        return {n:shown.length,bad,far,best:result.best.id,huntShown:!!document.querySelector('[data-plan="hunt"]')};});
      if(plan.missing)note(u,'ux',`${screen}: street data not loaded`);
      else{stats.plans++;stats.blocksChecked+=plan.n;plan.bad.forEach(b=>note(u,'logic',`${screen}: ${b}`));
        if(plan.best==='circle'&&!plan.huntShown)note(u,'ux',`${screen}: recommends circling but shows no hunt loop`);
        plan.far.forEach(on=>note(u,'logic',`${screen}: hunt-loop block ${on} is more than 500 m from the destination`));}
    }
    if(!r.delivery&&r.best==='pivot'&&!/farther out/.test(r.limit))note(u,'ux',`recommends walk-in, but the limit line reads "${r.limit}" (limit was worked out against walking in)`);
    if(!r.delivery&&r.best==='circle'&&!/garage/i.test(r.limit))note(u,'ux',`recommends circling, but the limit line reads "${r.limit}"`);
    if(!r.delivery&&r.best==='garage'&&r.limit&&r.beMin>=r.search)note(u,'ux',`garage answer offers a ${Math.round(r.beMin)} min street limit, longer than the ${r.search} min expected search`);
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
     if(Math.random()<.2)await p.click('[data-set=mode] button[data-v=delivery]');
     if(Math.random()<.1)await p.click('#forgetBtn');
     await p.click('#settingsBtn');await expectView('where','settings button again');
   }
   const trips=ri(1,3);
   for(let t=0;t<trips;t++){
     const r=await planTrip(); if(!r)break;
     // look around the answer
     if(Math.random()<.4){await p.click('details.how summary');await p.waitForTimeout(60);await check('answer-why');}
     if(Math.random()<.3){await p.click('#shareBtn');await p.waitForTimeout(60);}
     if(Math.random()<.6){
       await p.click('#startLive');if(!await expectView('timer','start timer'))continue;stats.timers++;
       await p.waitForTimeout(ri(200,1200));await check('timer');
       const lim=await p.evaluate(()=>[Math.round(Math.max(1,live.beMin)),document.querySelector('#limitNote').textContent,document.querySelector('#liveMsg').textContent]);
       if(lim[1]!==`limit ${lim[0]} min`)note(u,'ux',`timer shows "${lim[1]}" but limit is ${lim[0]} min`);
       if(!lim[2].trim())note(u,'ux','timer message empty');
       if(Math.random()<.4){ // jump the clock past the limit
         await p.evaluate(()=>{live.t0-=(Math.max(1,live.beMin)+1)*60000;});await p.waitForTimeout(1100);
         const m=await p.$eval('#liveMsg',e=>e.textContent);if(!/Time's up/.test(m))note(u,'logic',`past the limit but timer says "${m}"`);else stats.timesUp++;
         const walkIn=r.best==='pivot'&&!r.delivery;if(walkIn!==/farther out/.test(m))note(u,'ux',`timer fallback "${m}" doesn't match the ${r.best} answer`);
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
           else if(!(end==='found'?/Found a spot/:r.best==='pivot'&&!r.delivery?/Parked farther out/:/Used a garage/).test(first))note(u,'logic',`ended with ${end} but newest trip reads "${first}"`);
           const after=(await p.evaluate(()=>JSON.parse(localStorage.getItem('pop_history')||'[]'))).length;
           if(after<Math.min(20,before+1))note(u,'logic','timer outcome not added to history');
           if(Math.random()<.5){await p.click('.list [data-load]');if(await expectView('answer','open trip'))await checkAnswer('answer-from-history');}
         }
       }
     }
   }
   if(Math.random()<.15&&await view()!=='timer'){await p.click('#tabs [data-go=history]');if(await p.$('#clearHist')){await p.click('#clearHist');if(await p.$('[data-load]'))note(u,'logic','Clear left trips in history');}}
   // reload persistence
   if(Math.random()<.3){const hadLive=await p.evaluate(()=>!!live);await p.reload({waitUntil:'domcontentloaded'});await p.waitForTimeout(150);await check('reload');
     if(hadLive)await expectView('timer','reload with timer running');}
  }catch(e){note(u,'crash',e.message.split('\n')[0]);}
  try{const snd=await p.evaluate(()=>window.__audio||[]);if(snd.length)note(u,'audio',`page tried to make sound: ${[...new Set(snd)].join(', ')}`);}catch(e){}
  await ctx.close();
 }
 await b.close();server.close();
 const byKind={};findings.forEach(f=>{byKind[f.kind]=byKind[f.kind]||{};const k=f.msg.replace(/\d+(\.\d+)?/g,'#').slice(0,140);byKind[f.kind][k]=(byKind[f.kind][k]||0)+1;});
 console.log('\n'+JSON.stringify({stats,byKind},null,1));
 fs.writeFileSync('sim_findings.json',JSON.stringify(findings,null,1));
})();
