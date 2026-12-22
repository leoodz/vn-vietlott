const test = require('node:test');
const assert = require('node:assert/strict');
const {parseDraws,selectDraw,selectLatest,slugFromDate,validSlug} = require('./scrapeToday');
const { updateRecords } = require('./updateDaily');

function block(id,date,nums,amount) {
  const prizes = [['Jackpot 1','0',amount],['Jackpot 2','0','4,866,377,150đ'],
    ['Giải nhất','10','40,000,000đ'],['Giải nhì','1,114','500,000đ'],['Giải ba','23,033','50,000đ']];
  return `<div class="bangkq6x55"><div id="result-games"><div class="box-result-detail"><table><tr><td>Kỳ vé: <span id="DT6X45_KY_VE">#${id}</span> | Ngày quay thưởng ${date}</td></tr></table><ul class="result-number">${nums.map(n=>`<li><div class="bool">${n}</div></li>`).join('')}</ul></div><table>${prizes.map(([label,count,amt])=>`<tr><td class="giai_thuong_text">${label}</td><td id="DT6X55_S">${count}</td><td class="giai_thuong_gia_tri"><b>${amt}</b></td></tr>`).join('')}</table></div></div>`;
}
const latest=block('01438','17/12/2026',['14','23','39','44','53','55','24'],'80,135,882,850đ');
const prior=block('01437','15/12/2026',['04','07','12','20','34','40','39'],'76,180,778,850đ');
test('multi-draw page keeps numbers, date, count and prizes in their own block',()=>{
  const r=parseDraws(latest+prior);
  assert.equal(r.length,2);
  assert.equal(r[0].record.prizes.jackpot1.amount,'80,135,882,850đ');
  assert.equal(r[1].record.prizes.jackpot1.amount,'76,180,778,850đ');
  assert.deepEqual(r[0].record.numbers,['14','23','39','44','53','55']);
  assert.equal(r[0].record.bonus,'24');
  assert.equal(r[0].record.prizes.giai_nhi.count,1114);
  assert.equal(r[0].record.date,'17-12-2026');
  assert.equal(selectDraw(r,'16-12-2026'),null);
  assert.deepEqual(selectDraw(r,'15-12-2026'),r[1].record);
  assert.deepEqual(selectLatest(r,'16-12-2026'),r[1].record);
  assert.equal(selectLatest(r,'14-12-2026'),null);
});
test('rejects duplicate and incomplete draw blocks, concatenation and malformed dates',()=>{
  assert.throws(()=>parseDraws(latest+latest),/Duplicate/);
  assert.throws(()=>parseDraws(latest.replace('80,135,882,850đ','80,135,882,850đ76,180,778,850đ')),/Invalid/);
  assert.throws(()=>parseDraws(latest.replace('>24<','>55<')),/invalid numbers/);
  assert.throws(()=>parseDraws(latest.replace('17/12/2026','32/12/2026')),/Invalid/);
  assert.throws(()=>parseDraws(latest.replace('Giải ba','unknown')),/Expected one/);
});
test('Vietnam date and calendar validation',()=>{
  assert.equal(slugFromDate(new Date('2026-12-16T17:30:00Z')),'17-12-2026');
  assert.equal(validSlug('29-02-2025'),false);
});
test('update does not duplicate or relabel previous draw',()=>{
  const [a,b]=parseDraws(latest+prior).map(d=>d.record);
  assert.deepEqual(updateRecords([b],null),[b]);
  assert.deepEqual(updateRecords([b],b),[b]);
  assert.deepEqual(updateRecords([a],b),[b,a]);
  assert.throws(()=>updateRecords([b],{...b,bonus:'01'}),/Conflicting/);
});
test('incomplete archived payouts need an independently checked correction',()=>{
  const {applyCorrection}=require('./rebuildHistory');
  const h=block('00098','17/03/2018',['03','14','28','35','50','52','29'],'')
    .replaceAll('>0<','><').replaceAll('>10<','><').replaceAll('>1,114<','><').replaceAll('>23,033<','><')
    .replace('4,866,377,150đ','');
  assert.throws(()=>parseDraws(h),/Invalid/);
  const row=parseDraws(h,{allowIncomplete:true})[0];
  assert.equal(row.record.prizes.jackpot1.count,null);
  assert.equal(applyCorrection(row).prizes.jackpot1.amount,'321,738,459,600đ');
  assert.throws(()=>applyCorrection({...row,id:'12345'}),/Missing/);
});
