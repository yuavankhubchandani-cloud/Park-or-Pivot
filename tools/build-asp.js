// Builds data/asp.json: the days NYC suspends alternate side parking (street cleaning), from NYC DOT's official calendars.
// Weather and emergency suspensions are announced on the day and are NOT included.
// Run:  node tools/build-asp.js
const fs=require('fs'),path=require('path');
const ROOT=path.join(__dirname,'..'),YEARS=[2026,2027];
const ymd=d=>d.toISOString().slice(0,10);
function parse(ics){const out=new Set();
  for(const ev of ics.split('BEGIN:VEVENT').slice(1)){
    const s=(ev.match(/DTSTART[^:]*:(\d{8})/)||[])[1],e=(ev.match(/DTEND[^:]*:(\d{8})/)||[])[1];if(!s)continue;
    const d=new Date(`${s.slice(0,4)}-${s.slice(4,6)}-${s.slice(6,8)}T00:00:00Z`);
    const end=e?new Date(`${e.slice(0,4)}-${e.slice(4,6)}-${e.slice(6,8)}T00:00:00Z`):new Date(d.getTime()+864e5);
    for(let t=d;t<end;t=new Date(t.getTime()+864e5))out.add(ymd(t));}
  return out;}
(async()=>{const all=new Set();
  for(const y of YEARS){const r=await fetch(`https://www.nyc.gov/html/dot/downloads/misc/${y}-alternate-side.ics`,{headers:{'User-Agent':'Mozilla/5.0 park-or-pivot-build'}});
    if(!r.ok)throw new Error(`HTTP ${r.status} for ${y}`);parse(await r.text()).forEach(d=>{if(d.startsWith(String(y)))all.add(d);});}
  const dates=[...all].sort();
  fs.writeFileSync(path.join(ROOT,'data','asp.json'),JSON.stringify({built:ymd(new Date()),source:'NYC DOT Alternate Side Parking suspension calendars (2026, 2027 .ics)',years:YEARS,dates}));
  console.log(dates.length,'suspension days:',dates.filter(d=>d>='2026-12').join(' '));})().catch(e=>{console.error(e.message);process.exit(1);});
