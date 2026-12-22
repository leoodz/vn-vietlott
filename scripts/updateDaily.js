const fs = require('node:fs');
const path = require('node:path');
const scrapeToday = require('./scrapeToday');

function updateRecords(prev, record) {
  if (!record) return prev;
  const existing = prev.find(e => e.date === record.date);
  if (existing) {
    if (JSON.stringify(existing) !== JSON.stringify(record))
      throw new Error('Conflicting existing draw: '+record.date);
    return prev;
  }
  const dateKey = d=>d.split('-').reverse().join('-');
  return [...prev, record].sort((a,b)=>dateKey(a.date).localeCompare(dateKey(b.date)));
}
async function run() {
  const record = await scrapeToday();
  if (!record) { console.log('No eligible published draw; no update'); return; }
  const file = path.resolve(__dirname,'../results/power6x55.json');
  const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : [];
  const updated = updateRecords(prev,record);
  if (updated === prev) { console.log('Draw already exists',record.date); return; }
  fs.writeFileSync(file,JSON.stringify(updated,null,2));
  console.log('Saved draw',record.date);
}
if(require.main===module) run().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={updateRecords};
