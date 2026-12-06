// Builds data/tiles/*.json from NYC DOT's public "Parking Regulation Locations and Signs" dataset
// (NYC Open Data, nfid-uabd). For every block face (one side of one street between two cross streets)
// in the city, it turns the sign wording into rules the app can check against the clock.
//
// Run:  node tools/build-blocks.js   (downloads the whole city, about 440,000 signs; takes a minute or two)
// Prints how much sign text it understood, so the parser can be checked and improved.
const fs=require('fs'),path=require('path');
const ROOT=path.join(__dirname,'..');
const API='https://data.cityofnewyork.us/resource/nfid-uabd.json';


// ---------- NY State Plane Long Island (EPSG:2263, US survey feet) <-> latitude/longitude ----------
const LCC=(()=>{const a=6378137,f=1/298.257222101,e=Math.sqrt(2*f-f*f),D=Math.PI/180,FT=1200/3937;
  const m=p=>Math.cos(p)/Math.sqrt(1-e*e*Math.sin(p)**2);
  const t=p=>Math.tan(Math.PI/4-p/2)/Math.pow((1-e*Math.sin(p))/(1+e*Math.sin(p)),e/2);
  const p1=41.03333333333333*D,p2=40.66666666666666*D,p0=40.16666666666666*D,l0=-74*D,x0=300000;
  const n=(Math.log(m(p1))-Math.log(m(p2)))/(Math.log(t(p1))-Math.log(t(p2))),F=m(p1)/(n*Math.pow(t(p1),n)),r0=a*F*Math.pow(t(p0),n);
  return {toXY(lat,lng){const r=a*F*Math.pow(t(lat*D),n),th=n*(lng*D-l0);return [(x0+r*Math.sin(th))/FT,(r0-r*Math.cos(th))/FT];},
    toLatLng(xf,yf){const x=xf*FT-x0,y=yf*FT,r=Math.sign(n)*Math.hypot(x,r0-y),tt=Math.pow(r/(a*F),1/n),th=Math.atan2(x,r0-y);
      let p=Math.PI/2-2*Math.atan(tt);for(let i=0;i<8;i++)p=Math.PI/2-2*Math.atan(tt*Math.pow((1-e*Math.sin(p))/(1+e*Math.sin(p)),e/2));
      return [p/D,(th/n+l0)/D];}};})();

// ---------- Sign wording -> rules ----------
// A rule is [kind, dayMask, startMin, endMin, maxHours]. kind: "ban" (cars may not park), "asp" (street cleaning: a ban
// that is lifted on the city's suspension days), "meter" (pay, max hours),
// "limit" (free, max hours), "anytime" (never), "local" (a short stretch only: bus stop, hotel, taxi...).
const DAYS=['SUNDAY','MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY'];
const ABBR={SUN:0,MON:1,TUE:2,TUES:2,WED:3,THU:4,THUR:4,THURS:4,FRI:5,SAT:6};
const ALL=127,WEEKDAYS=0b0111110;
function dayIndex(w){w=w.replace(/\./g,'');const i=DAYS.indexOf(w);if(i>=0)return i;return ABBR[w]!=null?ABBR[w]:-1;}
function minutes(s){s=s.trim();if(s==='MIDNIGHT')return 0;if(s==='NOON')return 720;
  const m=s.match(/^(\d{1,2})(?::(\d\d))?\s*(AM|PM)$/);if(!m)return null;let h=+m[1]%12;if(m[3]==='PM')h+=12;return h*60+(+(m[2]||0));}
const TIME=/(\d{1,2}(?::\d\d)?\s*(?:AM|PM)|MIDNIGHT|NOON)\s*(?:-|TO)\s*(\d{1,2}(?::\d\d)?\s*(?:AM|PM)|MIDNIGHT|NOON)/g;
const DAYWORD='(?:SUNDAY|MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUN|MON|TUES?|WED|THU(?:RS?)?|FRI|SAT)\\.?';
const DAYPHRASE=new RegExp(`EXCEPT\\s+(${DAYWORD})|SCHOOL DAYS|(${DAYWORD})\\s*(?:-|THRU|THROUGH|TO)\\s*(${DAYWORD})|((?:${DAYWORD}(?:\\s*(?:&|,|AND)?\\s*))+)`,'g');
function dayMaskOf(m){
  if(m[1])return ALL&~(1<<dayIndex(m[1]));
  if(m[0].startsWith('SCHOOL'))return WEEKDAYS;
  if(m[2]){let a=dayIndex(m[2]),b=dayIndex(m[3]),mask=0;for(let d=a;;d=(d+1)%7){mask|=1<<d;if(d===b)break;}return mask;}
  let mask=0;for(const w of m[4].split(/[\s&,]+|AND/))if(w){const i=dayIndex(w);if(i>=0)mask|=1<<i;}return mask;}
function schedule(text){
  // Pairs every time range with the day phrase that governs it. Returns [[dayMask,start,end],...].
  const days=[...text.matchAll(DAYPHRASE)].map(m=>({at:m.index,mask:dayMaskOf(m)})).filter(d=>d.mask);
  const times=[...text.matchAll(TIME)].map(m=>({at:m.index,s:minutes(m[1]),e:minutes(m[2])})).filter(t=>t.s!=null&&t.e!=null);
  if(!times.length)return null;
  const out=[];
  for(const t of times){
    const before=days.filter(d=>d.at<t.at).pop(), after=days.find(d=>d.at>t.at);
    const mask=before?before.mask:after?after.mask:ALL;
    let e=t.e===0?1440:t.e;
    if(e>t.s)out.push([mask,t.s,e]);
    else{out.push([mask,t.s,1440]);const next=((mask<<1)|(mask>>6))&ALL;out.push([next,0,e]);} // runs past midnight
  }
  return out;}
const SKIP=/PANEL|LOCATOR|METERS ARE NOT IN EFFECT|DESCRIPTION NOT AVAILABLE|^SEE |PAY-BY|PAY BY|MUNI-METER|MUNI METER|TOW-AWAY ZONE$|BLANK|NIGHT REGULATION|ANGLE PARKING|90 DEG PARKING|OPEN STREETS|IDLING|E-SCOOTER|PARKNYC|BUS RIDER|OTHER TIMES|GROUP RIDING|^F L E O$/;
// Signs that cover only a short stretch of the curb (a bus stop, a loading bay, a stand): they don't decide the whole block.
const LOCAL=/BUS STOP|HOTEL|TAXI|AUTHORIZED|\bAVO\b|AMBULETTE|DIPLOMAT|CONSUL|POLICE|FIRE|AMBULANCE|DOE |DEPT OF EDUCATION|DEPARTMENT|LOADING ZONE|LOADING ONLY|\bNLZ\b|BUS LAYOVER|BUS LANE|CAR SHARE|CARSHARE|ELECTRIC VEHICLE|EV CHARGING|BIKE|CITI BIKE|DISABILITY|HANDICAP|PERMIT|MEDICAL|DOCTOR|CLERGY|PRESS|OFFICIAL|GOVERNMENT|FDNY|NYPD|DOT VEHICLES|HOSPITAL|FUNERAL|VENDOR|FOR-HIRE|\bFHV\b|FARMERS MARKET|HARD HAT|TEMPORARY CONSTRUCTION|STADIUM EVENT/;
// What a short-stretch sign reserves, for the "part of this block is restricted" note.
function localLabel(t){return /BUS STOP|BUS LAYOVER|BUS LANE/.test(t)?'Bus stop':/LOADING/.test(t)?'Loading zone':/HOTEL|TAXI|FOR-HIRE|FHV/.test(t)?'Taxi or hotel stand':
  /AMBULETTE|AMBULANCE|HOSPITAL|MEDICAL|DOCTOR|DISABILITY|HANDICAP/.test(t)?'Medical or disability parking':/CAR ?SHARE|ELECTRIC|EV CHARGING/.test(t)?'Car share or EV charging':
  /BIKE/.test(t)?'Bike parking':'Permit or official parking';}
function parseSign(raw){
  const t=(raw||'').toUpperCase().replace(/\(SUPERSEDE[SD][^)]*\)/g,'').replace(/<-*>|-+>|<-+/g,' ').replace(/(\d)\s*([AP])\s+M\b/g,'$1$2M')
    .replace(/\b(\d{1,2}(?::\d\d)?)\s*-\s*(\d{1,2}(?::\d\d)?)\s*(AM|PM)\b/g,(m,a,b,mer)=>{ // "1-7PM": the start borrows the end's AM/PM unless that puts it after the end
      const h=s=>+s.split(':')[0]%12+(s.includes(':')?+s.split(':')[1]/60:0);const other=mer==='AM'?'PM':'AM';
      return `${a}${h(a)<=h(b)?mer:other}-${b}${mer}`;})
    .replace(/\s+/g,' ').trim();
  if(!t||SKIP.test(t))return {skip:true};
  const local=LOCAL.test(t)&&!/SANITATION BROOM/.test(t);
  if(/ANYTIME/.test(t)&&/NO (PARKING|STANDING|STOPPING)/.test(t))return {rule:[local?'local':'anytime',ALL,0,1440,0],part:local?localLabel(t):`No ${/STOPPING/.test(t)?'stopping':/STANDING/.test(t)?'standing':'parking'} anytime`};
  const sch=schedule(t);
  const hmp=t.match(/(\d+)\s*(?:HMP|HOUR METERED|HR METERED)/), hr=t.match(/(\d+)\s*(?:HOUR|HR)S? PARKING|(\d+)\s*HP\b/);
  const commercial=/COMMERCIAL VEHICLES ONLY|TRUCK(?:S)? LOADING ONLY|TRUCK LOADING|EXCEPT TRUCKS/.test(t);
  if(local)return {rule:['local',ALL,0,1440,0],part:localLabel(t)};
  if(!sch){
    // Days but no hours, e.g. seasonal beach signs "NO PARKING MAY 15 - SEPT 30 SATURDAY SUNDAY": treat as all day on those days,
    // all year. That is the cautious reading: we may skip a block we didn't need to, but never send someone to a ticket.
    const days=[...t.replace(/\b(JAN|FEB|MAR|APR|MAY|JUNE?|JULY?|AUG|SEPT?|OCT|NOV|DEC)\w*\s*\d{1,2}/g,' ').matchAll(DAYPHRASE)].map(dayMaskOf).reduce((m,x)=>m|x,0);
    if(days&&/NO (PARKING|STANDING|STOPPING)/.test(t))return {rules:[['ban',days,0,1440,0]]};
    return {unparsed:true};}
  if(hmp&&!commercial)return {rules:sch.map(s=>['meter',...s,+hmp[1]])};
  if(commercial)return {rules:sch.map(s=>['ban',...s,0])};
  if(/NO (PARKING|STANDING|STOPPING)/.test(t))return {rules:sch.map(s=>[/SANITATION|BROOM/.test(t)?'asp':'ban',...s,0])};
  if(hr)return {rules:sch.map(s=>['limit',...s,+(hr[1]||hr[2])])};
  return {unparsed:true};}

// ---------- Street names: "WEST   52 STREET" -> "W 52nd St" ----------
const WORD={WEST:'W',EAST:'E',NORTH:'N',SOUTH:'S',STREET:'St',AVENUE:'Ave',PLACE:'Pl',BOULEVARD:'Blvd',ROAD:'Rd',DRIVE:'Dr',PARKWAY:'Pkwy',LANE:'Ln',SQUARE:'Sq',TERRACE:'Ter',COURT:'Ct',EXPRESSWAY:'Expy',HIGHWAY:'Hwy',SLIP:'Slip'};
function ord(n){const v=n%100;return n+(v>=11&&v<=13?'th':['th','st','nd','rd'][n%10]||'th');}
function street(s){if(!s)return '';return s.trim().split(/\s+/).map(w=>WORD[w]||(/^\d+$/.test(w)?ord(+w):w.charAt(0)+w.slice(1).toLowerCase())).join(' ');}

// ---------- Build ----------
// Downloads every current sign in the city, in pages.
async function fetchAll(){
  const rows=[];const PAGE=50000;
  for(let offset=0;;offset+=PAGE){
    const q=new URLSearchParams({$select:'on_street,from_street,to_street,side_of_street,sign_description,sign_x_coord,sign_y_coord',$where:"record_type='Current'",$order:':id',$limit:String(PAGE),$offset:String(offset)});
    let res=null;for(let i=0;i<6;i++){res=await fetch(`${API}?${q}`,{headers:{'User-Agent':'park-or-pivot-build'}}).catch(()=>null);
      if(res&&res.ok)break;await new Promise(r=>setTimeout(r,5000*(i+1)));}   // NYC Open Data sometimes answers 503: wait and retry
    if(!res||!res.ok)throw new Error(`HTTP ${res&&res.status} at offset ${offset}`);
    const page=await res.json();rows.push(...page);process.stderr.write(`${rows.length} signs\r`);
    if(page.length<PAGE)break;}
  return rows;}
// The city is cut into tiles of about 1.3 km; the app loads the 3x3 tiles around an address.
const TLAT=0.012,TLNG=0.016;
function tileKey(lat,lng){return `${Math.floor(lat/TLAT)}_${Math.floor(lng/TLNG)}`;}
async function main(){
  const outDir=path.join(ROOT,'data','tiles');fs.mkdirSync(outDir,{recursive:true});
  const rows=await fetchAll();const faces={};   // download everything first: the old tiles are only replaced after a full download
  const tally={signs:0,skip:0,parsed:0,unparsed:0},unparsed={},unreadable={};
  for(const r of rows){
    if(!r.on_street||!r.sign_x_coord)continue;tally.signs++;
    const p=parseSign(r.sign_description);
    if(p.skip){tally.skip++;continue;}
    if(p.unparsed){tally.unparsed++;const fk=[r.on_street,r.from_street,r.to_street,r.side_of_street].join('|');(unreadable[fk]=(unreadable[fk]||0)+1);const k=(r.sign_description||'').replace(/\(SUPERSEDES[^)]*\)/g,'').slice(0,80);unparsed[k]=(unparsed[k]||0)+1;continue;}
    tally.parsed++;
    const key=[r.on_street,r.from_street,r.to_street,r.side_of_street].join('|');
    const f=faces[key]||(faces[key]={on:street(r.on_street),from:street(r.from_street),to:street(r.to_street),side:r.side_of_street||'',xs:0,ys:0,n:0,rules:new Map(),part:new Set(),unp:0});
    f.xs+=+r.sign_x_coord;f.ys+=+r.sign_y_coord;f.n++;
    for(const rule of p.rules||[p.rule])f.rules.set(rule.join(','),rule);
    if(p.part)f.part.add(p.part);
  }
  const tiles={};let kept=0;
  for(const [key,f] of Object.entries(faces)){
    const rules=[...f.rules.values()];
    if(!rules.some(r=>r[0]==='meter'||r[0]==='limit'||r[0]==='ban'||r[0]==='asp'))continue;   // never parkable, or only short-stretch signs
    const [lat,lng]=LCC.toLatLng(f.xs/f.n,f.ys/f.n);
    if(!(lat>40.4&&lat<41&&lng>-74.3&&lng<-73.6))continue;                       // drop records with broken coordinates
    (tiles[tileKey(lat,lng)]||(tiles[tileKey(lat,lng)]=[])).push({on:f.on,from:f.from,to:f.to,side:f.side,lat:+lat.toFixed(5),lng:+lng.toFixed(5),r:rules.filter(r=>r[0]!=='local'&&r[0]!=='anytime'),
      // p: restrictions that cover only part of the curb (we can't tell which part), u: signs here we couldn't read
      ...(f.part.size?{p:[...f.part]}:{}),...(unreadable[key]?{u:unreadable[key]}:{})});
    kept++;
  }
  const built=new Date().toISOString().slice(0,10);
  for(const f of fs.readdirSync(outDir))fs.unlinkSync(path.join(outDir,f));
  for(const [k,blocks] of Object.entries(tiles))fs.writeFileSync(path.join(outDir,`${k}.json`),JSON.stringify({tile:k,blocks}));
  fs.writeFileSync(path.join(outDir,'index.json'),JSON.stringify({built,source:'NYC DOT Parking Regulation Locations and Signs (NYC Open Data nfid-uabd)',tlat:TLAT,tlng:TLNG,tiles:Object.keys(tiles).sort()}));
  const used=tally.signs-tally.skip;
  console.log(`\n${Object.keys(tiles).length} tiles, ${kept} block faces`);
  console.log(`signs ${tally.signs}, not about parking ${tally.skip}, understood ${tally.parsed} (${(100*tally.parsed/used).toFixed(1)}% of parking signs), not understood ${tally.unparsed}`);
  console.log('most common text not understood:');
  Object.entries(unparsed).sort((a,b)=>b[1]-a[1]).slice(0,15).forEach(([k,v])=>console.log(String(v).padStart(5),k));
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exit(1);});
module.exports={parseSign,LCC,tileKey,TLAT,TLNG};
