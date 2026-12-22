const fs = require('node:fs');
const path = require('node:path');
const {fetchArchive,validSlug}=require('./scrapeToday');
const corrections = require('./archiveCorrections.json');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

async function collectRange(start,minId=1,cacheDir) {
  if(!validSlug(start)) throw new Error('Invalid start date');
  const byId=new Map();
  let anchor=start,previousOldest=Infinity,pages=0;
  for(;;){
    let rows;
    const cache=cacheDir&&path.join(cacheDir,anchor+'.json');
    for(let attempt=0;attempt<3;attempt++){
      try{
        rows=cache&&fs.existsSync(cache)?JSON.parse(fs.readFileSync(cache)):await fetchArchive(anchor,{allowIncomplete:true});
        if(cache&&!fs.existsSync(cache))fs.writeFileSync(cache,JSON.stringify(rows));
        break;
      }catch(e){if(attempt===2)throw e;await sleep(1500*(attempt+1));}
    }
    if(pages===0&&!rows.some(r=>r.record.date===start))throw new Error('Start date must be a published draw date');
    const oldest=rows.reduce((a,b)=>+a.id<+b.id?a:b);
    if(+oldest.id>=previousOldest)throw new Error('Archive pagination did not move backward');
    if(pages>0&&!rows.some(r=>+r.id===previousOldest))throw new Error('Missing archive overlap');
    mergeRows(byId,rows);
    pages++;
    console.log(`${start}: page ${pages}, oldest #${oldest.id}, ${byId.size} unique draws`);
    if(+oldest.id<=minId)break;
    previousOldest=+oldest.id;anchor=oldest.record.date;
    await sleep(400);
  }
  return [...byId.values()];
}
function mergeRows(map,rows){
  for(const row of rows){
    const id=+row.id;
    if(map.has(id)&&JSON.stringify(map.get(id))!==JSON.stringify(row))throw new Error('Conflicting archive draw '+row.id);
    map.set(id,row);
  }
}
function applyCorrection(row){
  const incomplete=Object.values(row.record.prizes).some(p=>p.count===null||p.amount===null);
  if(!incomplete)return row.record;
  const correction=corrections[row.id];
  if(!correction)throw new Error('Missing independently verified payout for '+row.id);
  const record=correction.record;
  for(const k of ['date','numbers','bonus'])if(JSON.stringify(record[k])!==JSON.stringify(row.record[k]))throw new Error('Correction identity mismatch '+row.id);
  for(const [tier,p] of Object.entries(row.record.prizes)){
    for(const k of ['count','amount'])if(p[k]!==null&&p[k]!==record.prizes[tier][k])throw new Error('Correction conflicts with source '+row.id);
  }
  return record;
}
function validateRanges(ranges){
  const map=new Map();
  for(const rows of ranges)mergeRows(map,rows);
  const ids=[...map.keys()].sort((a,b)=>a-b);
  for(let i=0;i<ids.length;i++)if(ids[i]!==i+1)throw new Error('Archive missing draw '+(i+1));
  const unresolved=ids.filter(id=>Object.values(map.get(id).record.prizes).some(p=>p.count===null||p.amount===null)&&!corrections[map.get(id).id]);
  if(unresolved.length)throw new Error('Unverified incomplete draw IDs: '+unresolved.join(', '));
  const records=ids.map(id=>applyCorrection(map.get(id)));
  const key=date=>date.split('-').reverse().join('-');
  if(records.some((r,i)=>i&&key(r.date)<=key(records[i-1].date)))throw new Error('Duplicate or nonchronological dates');
  return records;
}
async function rebuild(start,output,cacheDir){
  if(cacheDir)fs.mkdirSync(cacheDir,{recursive:true});
  const ranges=[await collectRange(start,1,cacheDir)];
  const records=validateRanges(ranges);
  if(fs.existsSync(output))throw new Error('Refusing to overwrite candidate: '+output);
  fs.writeFileSync(output,JSON.stringify(records,null,2));
  console.log(`Validated ${records.length} consecutive draws: ${output}`);
}
if(require.main===module){
  const [start,output,cacheDir]=process.argv.slice(2);
  if(!output||path.resolve(output)===path.resolve(__dirname,'../results/power6x55.json')){
    console.error('Choose a new candidate output, not the live feed');process.exitCode=1;
  }else rebuild(start,output,cacheDir).catch(e=>{console.error(e);process.exitCode=1;});
}
module.exports={collectRange,validateRanges,rebuild,applyCorrection};
