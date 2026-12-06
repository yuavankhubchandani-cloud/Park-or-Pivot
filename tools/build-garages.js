// Builds data/garages.json: where garages actually are, so walking times can be routed to a real facility.
//  - "listed": the SpotHero garages named in index.html (with their "from" prices), located with NYC Planning's GeoSearch.
//  - "licensed": every garage or parking lot with an ACTIVE license from NYC's Department of Consumer and Worker
//    Protection (NYC Open Data w7w3-xahh). Locations are official; prices are not published, so the app only estimates them.
// Run:  node tools/build-garages.js
const fs=require('fs'),path=require('path');
const ROOT=path.join(__dirname,'..'),UA={headers:{'User-Agent':'park-or-pivot-build'}};
const html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function getJSON(url,tries=4){for(let i=0;i<tries;i++){try{const r=await fetch(url,UA);if(r.ok)return await r.json();}catch(e){}await sleep(1500*(i+1));}throw new Error('failed: '+url);}
function listedGarages(){const out=[];
  for(const m of html.matchAll(/\{id:"([a-z]+)",name:"[^"]+".*?garages:\[(.*?)\]/g))
    for(const g of m[2].matchAll(/\{n:"([^"]+)",addr:"([^"]+)",p:(\d+)\}/g))out.push({area:m[1],n:g[1],addr:g[2],p:+g[3]});
  return out;}
async function main(){
  const listed=listedGarages();
  for(const g of listed){
    // Accept a match only if it is the same building number: a near miss would put the garage on the wrong block.
    const num=g.addr.match(/^\d+/)[0],texts=[g.addr+(/Brooklyn/.test(g.addr)?'':', Manhattan'),g.addr.replace(/\bW\b/,'West').replace(/\bE\b/,'East').replace(/\bS\b/,'South').replace(/(\d+)(st|nd|rd|th)\b/,'$1')+(/Brooklyn/.test(g.addr)?'':', Manhattan')];
    let f=null;for(const tx of texts){const d=await getJSON(`https://geosearch.planninglabs.nyc/v2/search?text=${encodeURIComponent(tx)}&size=5`);
      f=(d.features||[]).find(x=>String(x.properties.housenumber||x.properties.label).split(/\s|-/)[0]===num);if(f)break;}
    if(!f){console.log('NOT LOCATED (left out):',g.addr);continue;}
    [g.lng,g.lat]=f.geometry.coordinates.map(v=>+v.toFixed(6));g.found=f.properties.label;}
  const q=new URLSearchParams({$select:'business_name,dba_trade_name,address_building,address_street_name,address_borough,latitude,longitude,detail',
    $where:"license_status='Active' AND (business_category like '%Garage%' OR business_category like '%Parking%') AND latitude IS NOT NULL",$limit:'20000'});
  const rows=await getJSON(`https://data.cityofnewyork.us/resource/w7w3-xahh.json?${q}`);
  const title=s=>String(s||'').toLowerCase().replace(/\b\w/g,c=>c.toUpperCase()).replace(/\s+/g,' ').trim();
  const licensed=rows.map(r=>{const cap=(r.detail||'').match(/Vehicle Capacity:\s*(\d+)/);
    return [title(r.dba_trade_name||r.business_name),title(`${r.address_building||''} ${r.address_street_name||''}`),+(+r.latitude).toFixed(6),+(+r.longitude).toFixed(6),cap?+cap[1]:0,r.address_borough||''];})
    .filter(r=>r[2]>40.4&&r[2]<41&&r[3]>-74.3&&r[3]<-73.6);
  fs.writeFileSync(path.join(ROOT,'data','garages.json'),JSON.stringify({built:new Date().toISOString().slice(0,10),
    sources:{listed:'SpotHero "from" rates, Dec 2026; located with NYC Planning GeoSearch',licensed:'NYC DCWP active Garage & Parking Lot licenses (NYC Open Data w7w3-xahh)'},
    listed:listed.filter(g=>g.lat),licensed}));
  console.log(`${listed.filter(g=>g.lat).length}/${listed.length} listed garages located, ${licensed.length} licensed garages and lots`);
  listed.forEach(g=>console.log(' ',g.addr,'->',g.found));}
main().catch(e=>{console.error(e.message);process.exit(1);});
