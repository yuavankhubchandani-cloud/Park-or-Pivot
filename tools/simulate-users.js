// Simulates 100 users with different phones, settings and behaviours. Logs JS errors, bad numbers, layout overflow and logic problems.
const {chromium}=require('playwright');
const fs=require('fs');
const html='<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1"></head><body>'+fs.readFileSync(__dirname+'/../index.html','utf8')+'</body></html>';
fs.writeFileSync('test.html',html);
const rnd=a=>a[Math.floor(Math.random()*a.length)];
const ri=(a,b)=>a+Math.floor(Math.random()*(b-a+1));
const phones=[{w:320,h:568},{w:360,h:740},{w:375,h:667},{w:390,h:844},{w:414,h:896},{w:430,h:932},{w:768,h:1024},{w:1280,h:800}];
const AREAS=["astoria","bushwick","chelsea","chinatown","dumbo","evillage","fidi","flatiron","flushing","fordham","harlem","hellsk","jackson","midtown","parkslope","stgeorge","tribeca","ues","uws","village","wash","wburg"];
const findings=[];const stats={rec:{},late:0,noWalk:0,limit0:0,sessions:0,screensSeen:{}};
function note(user,kind,msg){findings.push({user,kind,msg});}
(async()=>{
 const b=await chromium.launch();
 for(let u=1;u<=100;u++){ process.stderr.write(u%10===0?u+' ':'');
  const ph=rnd(phones);
  const ctx=await b.newContext({viewport:{width:ph.w,height:ph.h},deviceScaleFactor:1,geolocation:Math.random()<.5?{latitude:40.7+Math.random()*.15,longitude:-74.02+Math.random()*.2}:undefined,permissions:Math.random()<.5?['geolocation']:[]});
  const p=await ctx.newPage(); p.setDefaultTimeout(3000);
  p.on('pageerror',e=>note(u,'jserror',e.message));
  p.on('console',m=>{if(m.type()==='error'&&!/net::|favicon|fonts/.test(m.text()))note(u,'console',m.text());});
  p.on('dialog',d=>{note(u,'dialog',d.message());d.dismiss();});
  const overflow=async(screen)=>{const sw=await p.evaluate(()=>document.documentElement.scrollWidth),cw=await p.evaluate(()=>document.documentElement.clientWidth);if(sw>cw+1)note(u,'overflow',`${screen} @${ph.w}px scrollWidth ${sw}>${cw}`);
    const bad=await p.evaluate(()=>{const t=document.body.innerText;const m=t.match(/NaN|undefined|null|Infinity|\$-|−\$|\[object/g);return m?m.slice(0,3):null;});if(bad)note(u,'badtext',`${screen}: ${bad.join(',')}`);
    const clipped=await p.evaluate(()=>{const out=[];document.querySelectorAll('.btn,.seg button,.opt,.rec,.card').forEach(el=>{const r=el.getBoundingClientRect();if(r.width>0&&(r.right>innerWidth+1||r.left<-1))out.push(el.className+':'+Math.round(r.right));});return out.slice(0,3);});if(clipped.length)note(u,'clipped',`${screen}: ${clipped.join(' ')}`);
    stats.screensSeen[screen]=(stats.screensSeen[screen]||0)+1;};
  try{
   await p.goto('http://localhost:8770/test.html',{waitUntil:'domcontentloaded'});await p.waitForTimeout(150);
   // intro
   if(await p.$('#introDone')){await overflow('intro');await p.click('#introDone');}
   await overflow('home');
   // some users go to settings first
   if(Math.random()<.35){await p.click('#settingsBtn');await p.waitForTimeout(80);await overflow('settings');
     if(Math.random()<.5){await p.fill('#vot',String(rnd([5,10,15,25,40,60,100,200,0,-5,999])));}
     if(Math.random()<.5)await p.click(`[data-set=walk] button[data-v="${rnd([5,10,15,20])}"]`);
     if(Math.random()<.2)await p.click('[data-set=mode] button[data-v=delivery]');
     if(Math.random()<.2)await p.click('[data-set=voice] button[data-v=true]');
     await p.click('[data-go=home]');}
   // plan
   await p.click('[data-go=plan]');await p.waitForTimeout(80);await overflow('plan');
   if(Math.random()<.4){await p.click('#locBtn');await p.waitForTimeout(400);}
   await p.selectOption('#area',rnd(AREAS));
   await p.click(`[data-seg=when] button[data-v=${rnd(['wd_day','wd_eve','wknd'])}]`);
   if(await p.$('[data-seg=dur]'))await p.click(`[data-seg=dur] button[data-v="${rnd([1,2,4,9])}"]`);
   // arrive: sometimes in the past, sometimes far future, sometimes cleared
   const now=new Date();const off=rnd([-30,-5,0,5,10,15,20,30,45,60,120,300,720]);const d=new Date(now.getTime()+off*60000);
   const hm=`${String(d.getHours()).padStart(2,'0')}:${String(Math.floor(d.getMinutes()/5)*5).padStart(2,'0')}`;
   if(Math.random()<.9)await p.fill('#arrive',hm);else await p.fill('#arrive','');
   await p.click(`[data-seg=stakes] button[data-v="${rnd([0,1,2])}"]`);
   await p.click('#goBtn');await p.waitForTimeout(250);await overflow('result');
   // logic checks
   const r=await p.evaluate(()=>{const r=result;return {head:document.querySelector('.rec h2').textContent,be:document.querySelector('.rec .be').textContent,best:r.best.id,costs:{c:r.circle.cost,g:r.garage.cost,p:r.pivot.cost},late:{c:r.circle.late,g:r.garage.late,p:r.pivot.late},beMin:r.beMin,slack:r.slack,search:r.search,allowed:r.pivot.allowed,delivery:!!r.delivery,risk:{c:r.circle.risk,g:r.garage.risk,p:r.pivot.risk}};});
   stats.rec[r.head]=(stats.rec[r.head]||0)+1; if(/garage|walk/i.test(r.be)&&r.best==='pivot'&&/garage/i.test(r.be))note(u,'ux','limit line mentions garage while recommending walk'); if(r.best==='garage'&&/walk/i.test(r.be)&&!/garage/i.test(r.be))note(u,'ux','limit line mentions walk while recommending garage');stats.sessions++;
   if(r.slack===0)stats.late++;
   if(r.allowed===false)stats.noWalk++;
   if(r.beMin<1)stats.limit0++;
   const minCost=Math.min(r.costs.c,r.costs.g,r.allowed===false?1e9:r.costs.p);const bestCost=r.costs[r.best[0]];
   if(bestCost-minCost>6.01&&!(r.best==='garage'&&r.late.c>0))note(u,'logic',`best ${r.best} costs ${bestCost.toFixed(1)} but min is ${minCost.toFixed(1)}`);
   if(/Circle for \d+ min at most/.test(r.be)&&r.best==='circle'&&r.late.c>0&&r.slack>0)note(u,'logic',`recommends circle while circling is ${r.late.c.toFixed(0)} min late (slack ${r.slack})`);
   if(r.best==='pivot'&&r.allowed===false)note(u,'logic','recommends walk but walk not allowed');
   if(r.beMin>45)note(u,'logic',`limit ${r.beMin.toFixed(0)} min seems too long`);
   if(!r.delivery&&r.best!=='circle'&&r.beMin>=r.search&&!/Don't circle/.test(r.be))note(u,'ux',`says "${r.be.trim()}" but recommends ${r.best}; limit ${r.beMin.toFixed(0)} > expected search ${r.search}`);
   
   if(r.risk.c>.45)note(u,'ux',`circle ticket risk ${Math.round(r.risk.c*100)}% (dur long)`);
   // random actions on result
   const acts=['share','save','voice','year','clock','edit','book','maps'];
   for(const a of [rnd(acts),rnd(acts)]){
     if(a==='share')await p.click('#shareBtn');
     if(a==='save')await p.click('#saveTrip');
     if(a==='voice')await p.click('#voiceBtn');
     if(a==='year')await p.click(`[data-pw] button[data-v="${rnd([1,3,5])}"]`);
     if(a==='edit'){await p.click('[data-go=plan]');await p.waitForTimeout(60);await p.click('#goBtn');await p.waitForTimeout(150);}
     await p.waitForTimeout(60);}
   // live
   if(Math.random()<.7){await p.click('#startLive');await p.waitForTimeout(ri(200,1500));await overflow('live');
     const msg=await p.$eval('#liveMsg',e=>e.textContent);if(!msg.trim())note(u,'ux','live message empty');
     if(Math.random()<.3){await p.click('[data-go=home]');await p.waitForTimeout(60);await overflow('home-live');await p.click('[data-go=live]');await p.waitForTimeout(60);}
     await p.click(Math.random()<.6?'#foundBtn':'#pivotBtn');await p.waitForTimeout(120);await overflow('history');
     const rows=await p.$$('.hrow');if(!rows.length)note(u,'logic','history empty after live ended');
     if(rows.length&&Math.random()<.5){await p.click('.hrow');await p.waitForTimeout(150);await overflow('result-from-history');}
   }
   // settings export/import
   if(Math.random()<.25){await p.click('#settingsBtn');await p.waitForTimeout(80);await p.click('#exportBtn');await p.waitForTimeout(100);await p.click('#importBtn');await p.waitForTimeout(80);
     const box=await p.$('#ioBox:not([hidden])');if(box){await p.fill('#ioBox','garbage');await p.click('#importBtn');await p.waitForTimeout(80);const m=await p.$eval('#ioMsg',e=>e.textContent);if(!/didn't work|Restored/.test(m))note(u,'ux','import message unclear: '+m);}
     if(Math.random()<.5){await p.click('#forgetBtn');}
     await p.click('details summary');await p.waitForTimeout(80);if(await p.$('#fbUse')){await p.click('#fbUse button');await p.fill('#fbText','sim feedback');await p.click('#fbSend');}
   }
   // reload persistence
   if(Math.random()<.3){await p.reload({waitUntil:'domcontentloaded'});await p.waitForTimeout(150);if(await p.$('#introDone'))note(u,'ux','intro shown again after reload');await overflow('home-reload');}
  }catch(e){note(u,'crash',e.message.split('\n')[0]);}
  await ctx.close();
 }
 await b.close();
 const byKind={};findings.forEach(f=>{byKind[f.kind]=byKind[f.kind]||{};const k=f.msg.replace(/\d+/g,'#').slice(0,110);byKind[f.kind][k]=(byKind[f.kind][k]||0)+1;});
 console.log(JSON.stringify({stats,byKind},null,1));
 fs.writeFileSync('sim_findings.json',JSON.stringify(findings,null,1));
})();
