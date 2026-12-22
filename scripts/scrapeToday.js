const axios = require('axios');
const cheerio = require('cheerio');

const tiers = {
  'Jackpot 1': 'jackpot1', 'Jackpot 2': 'jackpot2',
  'Giải nhất': 'giai_nhat', 'Giải nhì': 'giai_nhi', 'Giải ba': 'giai_ba'
};

function slugFromDate(d = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(d).map(p => [p.type, p.value]));
  return `${parts.day}-${parts.month}-${parts.year}`;
}

function validSlug(slug) {
  if (!/^\d{2}-\d{2}-\d{4}$/.test(slug)) return false;
  const [d,m,y] = slug.split('-').map(Number);
  const date = new Date(Date.UTC(y,m-1,d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m-1 && date.getUTCDate() === d;
}

function parseDraws(html, {allowIncomplete=false}={}) {
  const $ = cheerio.load(html);
  const draws = [];
  const seenIds = new Set(), seenDates = new Set();
  $('.bangkq6x55 [id="result-games"]').each((_, el) => {
    const block = $(el);
    const header = block.find('.box-result-detail [id="DT6X45_KY_VE"]');
    if (header.length !== 1) throw new Error('Missing or ambiguous draw header');
    const id = header.text().trim().match(/^#(\d+)$/)?.[1];
    const date = header.parent().text().match(/Ng[àa]y quay thưởng\s+(\d{2})\/(\d{2})\/(\d{4})/u)?.slice(1).join('-');
    if (!id || !date || !validSlug(date)) throw new Error('Invalid draw ID/date');
    if (seenIds.has(id) || seenDates.has(date)) throw new Error(`Duplicate draw ${id}/${date}`);
    const raw = block.find('ul.result-number li div.bool').map((_, n) => $(n).text().trim()).get();
    if (raw.length !== 7 || raw.some(n => !/^\d{1,2}$/.test(n) || +n < 1 || +n > 55) ||
        new Set(raw.map(Number)).size !== 7) throw new Error(`Incomplete or invalid numbers for ${id}`);
    const numbers = raw.map(n => n.padStart(2,'0'));
    const prizes = {};
    for (const [label,key] of Object.entries(tiers)) {
      const rows = block.find('td.giai_thuong_text').filter((_, n) => $(n).text().trim() === label).closest('tr');
      if (rows.length !== 1) throw new Error(`Expected one ${label} row for ${id}`);
      const counts = rows.find('td[id^="DT6X55_S"]');
      const amounts = rows.find('td.giai_thuong_gia_tri b');
      const countText = counts.text().trim(), amount = amounts.text().trim();
      if (counts.length !== 1 || amounts.length !== 1) throw new Error(`Invalid ${label} cells for ${id}`);
      const validCount = /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(countText);
      const validAmount = /^(?:\d+|\d{1,3}(?:,\d{3})+)đ$/.test(amount);
      if ((!validCount && !(allowIncomplete && countText === '')) ||
          (!validAmount && !(allowIncomplete && amount === ''))) throw new Error(`Invalid ${label} payout for ${id}`);
      const count = validCount ? Number(countText.replace(/,/g,'')) : null;
      const amountValue = validAmount ? Number(amount.slice(0,-1).replace(/,/g,'')) : null;
      if (count !== null && (!Number.isSafeInteger(count) || count < 0)) throw new Error(`Invalid count for ${id}`);
      if (amountValue !== null && (!Number.isSafeInteger(amountValue) || amountValue < 0)) throw new Error(`Invalid amount for ${id}`);
      prizes[key] = {count, amount: amountValue === null ? null : amountValue.toLocaleString('en-US')+'đ'};
    }
    seenIds.add(id); seenDates.add(date);
    draws.push({id, record: {date,numbers:numbers.slice(0,6),bonus:numbers[6],prizes}});
  });
  if (!draws.length) throw new Error('No complete Power 6/55 draw blocks');
  return draws;
}

async function fetchArchive(slug, options) {
  if (!validSlug(slug)) throw new Error('Invalid requested date: ' + slug);
  const url = `https://www.minhngoc.net.vn/ket-qua-xo-so/dien-toan-vietlott/power-6x55/${slug}.html`;
  const res = await axios.get(url, {timeout:20000});
  return parseDraws(res.data, options);
}

function selectDraw(draws, slug) {
  if (!validSlug(slug)) throw new Error('Invalid requested date: ' + slug);
  return draws.find(d => d.record.date === slug)?.record ?? null;
}

async function fetchDrawByDate(slug) {
  return selectDraw(await fetchArchive(slug), slug);
}

function selectLatest(draws, slug) {
  if (!validSlug(slug)) throw new Error('Invalid requested date: ' + slug);
  const dateKey = date=>date.split('-').reverse().join('-');
  const eligible = draws.filter(d=>dateKey(d.record.date)<=dateKey(slug));
  return eligible.sort((a,b)=>dateKey(b.record.date).localeCompare(dateKey(a.record.date)))[0]?.record ?? null;
}

// The scheduler can be delayed until after midnight. Use the actual
// published date, never the request date; existing draws are a no-op.
module.exports = async function scrapeToday() {
  const today = slugFromDate();
  return selectLatest(await fetchArchive(today), today);
};
Object.assign(module.exports, {parseDraws, fetchArchive, fetchDrawByDate, selectDraw, selectLatest, slugFromDate, validSlug});
