// Field validation summary. Reads trip logs exported from the app (Settings > Download my trip log) and compares what
// testers recorded with what the app predicted. It reports measured numbers only; it never fills in missing answers.
// Run: node tools/analyze-field.js validation/logs        (a folder of exported .json files, one per tester)
const fs=require("fs"),path=require("path");
const dir=process.argv[2];if(!dir){console.error("Usage: node tools/analyze-field.js <folder of exported trip logs>");process.exit(1);}
const files=fs.readdirSync(dir).filter(f=>f.endsWith(".json"));
const trips=[];let used=0;
for(const f of files){let j;try{j=JSON.parse(fs.readFileSync(path.join(dir,f),"utf8"));}catch(e){console.error(`Skipped ${f}: not valid JSON`);continue;}
  if(j.app!=="Park or Pivot"||!Array.isArray(j.trips)){console.error(`Skipped ${f}: not a Park or Pivot trip log`);continue;}
  used++;for(const t of j.trips)if(!t.sample)trips.push(Object.assign({tester:f.replace(/\.json$/,"")},t));}
const logged=trips.filter(t=>t.field&&!t.field.skipped&&t.rec);
const pct=(a,b)=>b?`${Math.round(a/b*100)}% (${a} of ${b})`:"no answers";
const med=a=>{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};
const cmp=(name,pairs)=>{const d=pairs.map(([p,a])=>a-p);return `${name}: ${pairs.length} trips${pairs.length?`; median actual minus predicted ${med(d)>0?"+":""}${med(d)}, median absolute difference ${med(d.map(Math.abs))}`:""}`;};
const out=[];
out.push(`Trip logs read: ${used}${used<files.length?` (${files.length-used} skipped)`:""}`);
out.push(`Trips in logs: ${trips.length}; with recorded outcomes: ${logged.length}; skipped: ${trips.filter(t=>t.field&&t.field.skipped).length}`);
if(!logged.length){out.push("No recorded outcomes yet: nothing to measure.");console.log(out.join("\n"));process.exit(0);}
const ans=k=>logged.filter(t=>t.field[k]!=null);
const fol=ans("followed");out.push(`Followed the recommendation: yes ${pct(fol.filter(t=>t.field.followed==="yes").length,fol.length)}, partly ${pct(fol.filter(t=>t.field.followed==="partly").length,fol.length)}`);
const pk=ans("parked");const match={circle:"street",pivot:"pivot",garage:"garage"};
out.push(`Parked where the app recommended: ${pct(pk.filter(t=>match[t.rec]===t.field.parked).length,pk.length)}`);
out.push(`Didn't park: ${pct(pk.filter(t=>t.field.parked==="none").length,pk.length)}`);
const ot=ans("ontime").filter(t=>t.field.ontime!=="na");out.push(`On time (trips with a deadline): ${pct(ot.filter(t=>t.field.ontime==="yes").length,ot.length)}`);
const ag=ans("again");out.push(`Would use again: yes ${pct(ag.filter(t=>t.field.again==="yes").length,ag.length)}, maybe ${pct(ag.filter(t=>t.field.again==="maybe").length,ag.length)}`);
// Prediction accuracy only where the tester did what the app said, so the prediction and the outcome describe the same option
const same=logged.filter(t=>t.pred&&match[t.rec]===t.field.parked);
out.push(cmp("Search minutes (street recommended and parked on the street)",same.filter(t=>t.rec==="circle"&&t.field.search!=null).map(t=>[t.pred.search,t.field.search])));
out.push(cmp("Walk minutes",same.filter(t=>t.field.walk!=null).map(t=>[t.pred.walk,t.field.walk])));
out.push(cmp("Dollars paid",same.filter(t=>t.field.paid!=null).map(t=>[t.pred.pay,t.field.paid])));
const timed=logged.filter(t=>t.rec==="circle"&&t.field.search!=null&&t.pred);
out.push(`Street searches longer than the app's limit: ${pct(timed.filter(t=>t.field.search>t.pred.limit).length,timed.length)}`);
out.push("");
out.push("These are measured results from the testers' own reports. With small numbers, treat them as early signals, not proof.");
console.log(out.join("\n"));
