// Summarizes the street-sign tiles into data/insights.json for the Insights tab:
// for each neighborhood, the curb within 1 km of its center on a Wednesday at 9am and 6pm
// (how many block faces allow no parking, are metered, time-limited or free).
// Run after tools/build-blocks.js:  node tools/build-insights.js
const fs=require('fs'),path=require('path');
const ROOT=path.join(__dirname,'..'),TILES=path.join(ROOT,'data','tiles');
const html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
const AREAS=[...html.matchAll(/\{id:"([a-z]+)",name:"([^"]+)",lat:([\d.-]+),lng:([\d.-]+)/g)].map(m=>({id:m[1],name:m[2],lat:+m[3],lng:+m[4]}));
const ix=JSON.parse(fs.readFileSync(path.join(TILES,'index.json'),'utf8'));
const blocks=ix.tiles.flatMap(k=>JSON.parse(fs.readFileSync(path.join(TILES,k+'.json'),'utf8')).blocks);
const on=(r,dow,min)=>(r[1]>>dow&1)&&min>=r[2]&&min<r[3];
function state(b,dow,min){
  if(b.r.some(r=>(r[0]==='ban'||r[0]==='asp')&&on(r,dow,min)))return 'ban';
  if(b.r.some(r=>r[0]==='meter'&&on(r,dow,min)))return 'meter';
  if(b.r.some(r=>r[0]==='limit'&&on(r,dow,min)))return 'limit';
  return 'free';}
function tally(list){const t={faces:list.length};
  for(const [label,min] of [['9am',540],['6pm',1080]]){const c={ban:0,meter:0,limit:0,free:0};list.forEach(b=>c[state(b,3,min)]++);t[label]=c;}
  return t;}
const R=1000,dist=(a,b)=>Math.hypot((b.lat-a.lat)*111000,(b.lng-a.lng)*84200);
const out={built:ix.built,source:ix.source,radiusM:R,day:'Wednesday',
  city:tally(blocks),
  areas:AREAS.map(a=>Object.assign({id:a.id},tally(blocks.filter(b=>dist(a,b)<=R))))};
fs.writeFileSync(path.join(ROOT,'data','insights.json'),JSON.stringify(out));
console.log(`${AREAS.length} neighborhoods, ${blocks.length} block faces citywide`);
console.log(JSON.stringify(out.city));
