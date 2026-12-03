const {chromium}=require('playwright');const fs=require('fs');
fs.writeFileSync('test.html','<!doctype html><html><head><meta charset=utf8></head><body>'+fs.readFileSync(__dirname+'/../index.html','utf8')+'</body></html>');
(async()=>{const b=await chromium.launch();const p=await b.newPage();await p.goto('http://localhost:8771/test.html');await p.waitForTimeout(200);
const out=await p.evaluate(()=>{const res={all:{},manh:{},outer:{},byDur:{}};let n=0;const pick=a=>a[Math.floor(Math.random()*a.length)];
 for(let i=0;i<3000;i++){settings.mode="car";settings.walk=15;settings.vot=pick([15,25,25,35,50]);
  const t={area:pick(AREAS).id,when:pick(["wd_day","wd_eve","wknd"]),dur:pick([1,2,2,4,9]),arrive:(()=>{const d=new Date(Date.now()+pick([10,15,20,30,45,60])*60000);return `${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`})(),stakes:pick([0,1,1,2])};
  const r=calc(t);const k=r.best.id;const a=A(t.area);const grp=a.meter>=4?"manh":"outer";
  res.all[k]=(res.all[k]||0)+1;res[grp][k]=(res[grp][k]||0)+1;res.byDur[t.dur]=res.byDur[t.dur]||{};res.byDur[t.dur][k]=(res.byDur[t.dur][k]||0)+1;}
 return res;});
console.log(JSON.stringify(out));await b.close();})();
