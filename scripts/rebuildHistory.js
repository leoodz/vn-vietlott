const fs = require('node:fs');
const path = require('node:path');
const {fetchArchive, validSlug} = require('./scrapeToday');

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function rebuild(start, output) {
  if (!validSlug(start)) throw new Error('Usage: node scripts/rebuildHistory.js DD-MM-YYYY candidate.json');
  const byId = new Map(), dateIds = new Map();
  let anchor = start, previousOldest = Infinity;
  let pages = 0;
  while (true) {
    let rows;
    for (let attempt=0; attempt<3; attempt++) {
      try { rows = await fetchArchive(anchor); break; }
      catch (e) { if (attempt===2) throw e; await sleep(1500*(attempt+1)); }
    }
    if (pages === 0 && !rows.some(r => r.record.date === start)) throw new Error('Start date must be a published draw date');
    const oldest = rows.reduce((a,b) => +a.id < +b.id ? a : b);
    if (+oldest.id >= previousOldest) throw new Error('Archive pagination did not move backward');
    if (pages > 0 && !rows.some(r => +r.id === previousOldest)) throw new Error('Missing archive overlap');
    for (const row of rows) {
      const id = +row.id;
      if (byId.has(id) && JSON.stringify(byId.get(id)) !== JSON.stringify(row.record))
        throw new Error(`Conflicting archive draw ${row.id}`);
      if (dateIds.has(row.record.date) && dateIds.get(row.record.date) !== id)
        throw new Error('Conflicting draw date ' + row.record.date);
      byId.set(id,row.record);
      dateIds.set(row.record.date,id);
    }
    pages++;
    console.log(`Page ${pages}: ${anchor}, oldest #${oldest.id}, ${byId.size} unique draws`);
    if (+oldest.id === 1) break;
    previousOldest = +oldest.id; anchor = oldest.record.date;
    await sleep(300);
  }
  const ids = [...byId.keys()].sort((a,b)=>a-b);
  for (let i=0;i<ids.length;i++) if(ids[i]!==i+1) throw new Error('Archive missing draw '+(i+1));
  const records = ids.map(id=>byId.get(id));
  const key = date => date.split('-').reverse().join('-');
  if (records.some((r,i)=>i && key(r.date)<=key(records[i-1].date))) throw new Error('Nonchronological dates');
  if (fs.existsSync(output)) throw new Error('Refusing to overwrite candidate: '+output);
  fs.writeFileSync(output,JSON.stringify(records,null,2));
  console.log(`Validated ${records.length} consecutive draws from ${pages} pages: ${output}`);
}
if (require.main === module) {
  const [start,output] = process.argv.slice(2);
  if (!output || path.resolve(output) === path.resolve(__dirname,'../results/power6x55.json')) {
    console.error('Choose a new candidate output, not the live feed');process.exitCode=1;
  } else rebuild(start,output).catch(e=>{console.error(e);process.exitCode=1;});
}
module.exports = rebuild;
