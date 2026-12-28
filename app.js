/* app.js — UI, geocoding, timezone handling, and South Indian chart rendering.
   Depends on vendor/astronomy.browser.min.js (Astronomy), vendor/tz.js (tzlookup),
   and astro-core.js (AstroCore). */
'use strict';

const $ = id => document.getElementById(id);
const state = { place: null }; // {name, lat, lon, tz}

/* ---------------- Input parsing ---------------- */
function parseDOB() {
  const d = parseInt($('dob-d').value, 10);
  const mo = parseInt($('dob-m').value, 10);
  const y = parseInt($('dob-y').value, 10);
  if (isNaN(d) || isNaN(mo) || isNaN(y) || d < 1 || d > 31 || y < 1800 || y > 2200) return null;
  if (d > new Date(y, mo, 0).getDate()) return null; // e.g. 31 Apr rejected
  return { y, mo, d };
}

function parseTime() {
  const h = parseInt($('tob-h').value, 10);
  const m = parseInt($('tob-m').value, 10);
  if (isNaN(h) || isNaN(m) || h < 1 || h > 12 || m < 0 || m > 59) return null;
  let h24 = h % 12;
  if ($('ampm').value === 'pm') h24 += 12;
  return { h: h24, m };
}

/* ---------------- Geocoding (OpenStreetMap Nominatim) ---------------- */
async function geocode(query) {
  const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&q='
            + encodeURIComponent(query);
  const res = await fetch(url, { headers: { 'Accept': 'application/json' } });
  if (!res.ok) throw new Error('Geocoding request failed (' + res.status + ')');
  return res.json();
}

function showPlaceResults(list) {
  const box = $('place-results');
  box.innerHTML = '';
  if (!list.length) { box.innerHTML = '<div class="error">No matches found — try a more specific name.</div>'; return; }
  list.forEach(item => {
    const div = document.createElement('div');
    div.className = 'hit';
    div.textContent = item.display_name;
    div.onclick = () => selectPlace(item);
    box.appendChild(div);
  });
}

function selectPlace(item) {
  const lat = parseFloat(item.lat), lon = parseFloat(item.lon);
  const tz = tzlookup(lat, lon);
  state.place = { name: item.display_name, lat, lon, tz };
  $('place-results').innerHTML = '';
  $('place-info').innerHTML =
    `<b>Selected:</b> ${item.display_name}<br>` +
    `Lat ${lat.toFixed(4)}°, Lon ${lon.toFixed(4)}° &middot; Timezone <b>${tz}</b>`;
}

/* ---------------- Timezone offset via Intl ---------------- */
const dtfCache = {};
function tzOffsetMinutes(tz, date) {
  const key = tz;
  if (!dtfCache[key]) {
    dtfCache[key] = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
  }
  const p = {};
  dtfCache[key].formatToParts(date).forEach(x => { p[x.type] = x.value; });
  const asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return (asUTC - date.getTime()) / 60000;
}

// Local wall time -> UTC instant (iterating handles the offset correctly near transitions)
function localToUTC(y, mo, d, h, mi, tz) {
  let utc = Date.UTC(y, mo - 1, d, h, mi);
  for (let i = 0; i < 3; i++) {
    utc = Date.UTC(y, mo - 1, d, h, mi) - tzOffsetMinutes(tz, new Date(utc)) * 60000;
  }
  return new Date(utc);
}

/* ---------------- South Indian chart SVG ---------------- */
// Fixed sign positions in the 4x4 grid: sign -> [row, col]
const CELL = { 0: [0,1], 1: [0,2], 2: [0,3], 3: [1,3], 4: [2,3], 5: [3,3],
               6: [3,2], 7: [3,1], 8: [3,0], 9: [2,0], 10: [1,0], 11: [0,0] };

function renderSouthChart(container, placements, lagnaSign, title, metaLines) {
  const S = 460, cs = S / 4;
  const svg = [];
  svg.push(`<svg class="sichart" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" xmlns="http://www.w3.org/2000/svg">`);
  svg.push(`<rect x="0" y="0" width="${S}" height="${S}" fill="#fffaf0" stroke="#8a2b12" stroke-width="2"/>`);

  // grid lines: outer ring cells only (center 2x2 stays merged)
  for (let i = 1; i < 4; i++) {
    svg.push(`<line x1="${i*cs}" y1="0" x2="${i*cs}" y2="${S}" stroke="#8a2b12" stroke-width="1.5"/>`);
    svg.push(`<line x1="0" y1="${i*cs}" x2="${S}" y2="${i*cs}" stroke="#8a2b12" stroke-width="1.5"/>`);
  }
  // erase inner border between the 4 center cells -> redraw center as merged
  svg.push(`<rect x="${cs+0.75}" y="${cs+0.75}" width="${2*cs-1.5}" height="${2*cs-1.5}" fill="#fffaf0"/>`);

  // sign labels + planets
  const bySign = {};
  placements.forEach(p => { (bySign[p.sign] = bySign[p.sign] || []).push(p); });

  Object.entries(CELL).forEach(([signStr, [r, c]]) => {
    const sign = +signStr;
    const x = c * cs, y = r * cs;
    svg.push(`<text x="${x+5}" y="${y+13}" font-size="10" fill="#b99a6c" font-style="italic">${AstroCore.SIGN_ABBR[sign]}</text>`);

    if (sign === lagnaSign) {
      // traditional diagonal marking the lagna house
      svg.push(`<line x1="${x+1}" y1="${y+1}" x2="${x+cs-1}" y2="${y+cs-1}" stroke="#8a2b12" stroke-width="1"/>`);
      svg.push(`<line x1="${x+cs-1}" y1="${y+1}" x2="${x+1}" y2="${y+cs-1}" stroke="#8a2b12" stroke-width="1"/>`);
      svg.push(`<text x="${x+cs/2}" y="${y+16}" font-size="11" font-weight="bold" fill="#8a2b12" text-anchor="middle">Lagna</text>`);
    }

    const items = (bySign[sign] || []).filter(p => p.key !== 'La');
    items.forEach((p, i) => {
      const ty = y + 34 + i * 15;
      const label = p.key + (p.retro && p.key !== 'Ra' && p.key !== 'Ke' ? '®' : '');
      svg.push(`<text x="${x+cs/2}" y="${ty}" font-size="13" text-anchor="middle" fill="${p.retro && p.key!=='Ra'&&p.key!=='Ke' ? '#a11' : '#3a2a1a'}">${label}</text>`);
    });
  });

  // center meta text
  metaLines.forEach((line, i) => {
    svg.push(`<text x="${S/2}" y="${S/2 - 24 + i*20}" font-size="${i===0?15:11.5}" text-anchor="middle" fill="#3a2a1a" ${i===0?'font-weight="bold"':''}>${escapeXml(line)}</text>`);
  });
  if (title) {
    svg.push(`<text x="${S/2}" y="${S/2 + 62}" font-size="10.5" text-anchor="middle" fill="#8a2b12">${escapeXml(title)}</text>`);
  }
  svg.push('</svg>');
  container.innerHTML = svg.join('');
}

function escapeXml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

/* ---------------- Positions table ---------------- */
function renderTable(chart) {
  const rows = chart.planets.map(p => `
    <tr>
      <td>${p.name}${p.retro && !['Ra','Ke','La'].includes(p.key) ? ' <span style="color:#a11">(R)</span>' : ''}</td>
      <td>${AstroCore.SIGN_NAMES[p.sign]} (${AstroCore.SIGN_ABBR[p.sign]})</td>
      <td>${AstroCore.fmtDeg(p.degInSign)}</td>
      <td>${p.nakshatra.name} &middot; pada ${p.nakshatra.pada}</td>
      <td>${AstroCore.SIGN_NAMES[p.navamsa]}</td>
    </tr>`).join('');
  return `<table>
    <caption>Planetary positions (sidereal, ${chart.ayanamsaKey} ayanamsa = ${chart.ayanamsa.toFixed(4)}°)</caption>
    <tr><th>Graha</th><th>Rasi (D1)</th><th>Degree</th><th>Nakshatra</th><th>Navamsa (D9)</th></tr>
    ${rows}
  </table>`;
}

/* ---------------- Main compute ---------------- */
function showError(msg) { $('error').textContent = msg; }

function compute() {
  showError('');
  const dob = parseDOB();
  if (!dob) return showError('Enter a valid date of birth (day / month / year).');
  const tob = parseTime();
  if (!tob) return showError('Enter a valid time (hh 1–12, mm 0–59, with AM/PM).');
  if (!state.place) return showError('Select a birth place from the search results.');
  const y0 = parseInt($('est-start').value, 10), y1 = parseInt($('est-end').value, 10);
  if (!(y0 >= 1900 && y1 <= 2200 && y0 <= y1))
    return showError('Enter a valid year range (from ≤ to, 1900–2200).');
  if (y1 - y0 > 100) return showError('Please limit the range to 100 years.');

  const { lat, lon, tz, name: placeName } = state.place;
  const utc = localToUTC(dob.y, dob.mo, dob.d, tob.h, tob.m, tz);
  const offMin = tzOffsetMinutes(tz, utc);
  const offH = (offMin >= 0 ? '+' : '−') + Math.floor(Math.abs(offMin) / 60) + ':' + String(Math.abs(offMin) % 60).padStart(2, '0');

  const aya = $('ayanamsa').value;
  const nodeType = $('nodetype').value;
  const chart = AstroCore.computeChart(utc, lat, lon, aya, nodeType);

  state.chart = chart;
  state.birthJd = chart.jd;
  state.ayanKind = aya;

  const name = $('name').value.trim() || 'Native';
  const dateStr = `${String(dob.d).padStart(2,'0')}-${String(dob.mo).padStart(2,'0')}-${dob.y}`;
  const timeStr = `${String($('tob-h').value).padStart(2,'0')}:${String(tob.m).padStart(2,'0')} ${$('ampm').value.toUpperCase()}`;

  $('birth-summary').innerHTML =
    `<b>${escapeXml(name)}</b> &middot; ${dateStr} &middot; ${timeStr} (${tz}, UTC${offH})<br>` +
    `${escapeXml(placeName)} &middot; ${lat.toFixed(3)}°, ${lon.toFixed(3)}° &middot; ` +
    `Ayanamsa ${chart.ayanamsa.toFixed(4)}° &middot; Lagna: <b>${AstroCore.SIGN_NAMES[chart.lagnaSign]}</b>`;

  const meta = [name, dateStr + ' ' + timeStr, placeName.split(',')[0]];
  renderSouthChart($('chart-d1'), chart.planets, chart.lagnaSign, 'Rasi · D1', meta);

  const d9 = chart.planets.map(p => ({ ...p, sign: p.navamsa }));
  const meta9 = [name, 'Navamsa · D9', 'Lagna: ' + AstroCore.SIGN_NAMES[chart.navamsaLagna]];
  renderSouthChart($('chart-d9'), d9, chart.navamsaLagna, '', meta9);

  // RTN: D9 placements superimposed on D1 lagna
  const rtn = chart.planets.map(p => ({ ...p, sign: p.navamsa }));
  const metaR = [name, 'Rashi Tulya Navamsa', 'Lagna: ' + AstroCore.SIGN_NAMES[chart.lagnaSign]];
  renderSouthChart($('chart-rtn'), rtn, chart.lagnaSign, '', metaR);

  $('tables').innerHTML = renderTable(chart);
  $('output').classList.remove('hidden');
  runEstimator(y0, y1);
  runCareerEstimator(y0, y1);
}

/* ---------------- Wiring ---------------- */
$('geocode-btn').addEventListener('click', async () => {
  const q = $('place').value.trim();
  if (!q) return;
  $('place-results').innerHTML = 'Searching…';
  try { showPlaceResults(await geocode(q)); }
  catch (e) { $('place-results').innerHTML = ''; showError(e.message); }
});
$('place').addEventListener('keydown', e => { if (e.key === 'Enter') $('geocode-btn').click(); });
$('compute-btn').addEventListener('click', compute);

/* ---------------- Astrological Financial Inflow Index ---------------- */
// 5 equal-interval tiers on the absolute 1.00–10.00 scale (width 1.8)
const BAND_COLORS = ['#D32F2F', '#F57C00', '#FBC02D', '#7CB342', '#2E7D32'];
const BAND_TEXT   = ['#ffffff', '#ffffff', '#4a3400', '#ffffff', '#ffffff'];
const jdToYr = jd => AstroCore.dateFromJd(jd).getUTCFullYear();

function runEstimator(y0, y1) {
  if (!state.chart) return;
  const n = y1 - y0 + 1;
  const cols = Math.ceil(Math.sqrt(n));
  const grid = $('est-grid');
  grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  grid.innerHTML = '';

  for (let y = y0; y <= y1; y++) {
    const r = AstroCore.inflowIndex(state.chart, y);
    const band = Math.min(4, Math.floor((r.score - 1) / 1.8)); // 5 equal bands of 1–10
    const c = r.components;
    const cell = document.createElement('div');
    cell.className = 'cell';
    cell.style.background = BAND_COLORS[band];
    cell.style.color = BAND_TEXT[band];
    cell.title =
      `${y}: index ${r.score.toFixed(1)}/10\n` +
      `Dasha ${r.dasha.maha}–${r.dasha.antar} ` +
      `(MD ${jdToYr(r.dasha.mahaStartJd)}–${jdToYr(r.dasha.mahaEndJd)})` +
      (c.bhuktiOverride ? ' · Bhukti drives income' : '') + '\n' +
      `MD ${c.md.toFixed(1)} ×${r.weights.md} · AD ${c.ad.toFixed(1)} ×${r.weights.ad} · ` +
      `RTN ${c.rtn.toFixed(1)} · Transit ${c.transit.toFixed(1)}` +
      (c.yoga === 10 ? ' · Lakshmi-yoga peak' : '') +
      (c.chidra ? ` · Chidra ${c.chidra}` : '');
    cell.innerHTML = `<span class="yr">${y}</span><span class="sc">${r.score.toFixed(1)}</span>`;
    grid.appendChild(cell);
  }
  $('est-legend').classList.remove('hidden');
}

// Default year range: today -> today+14 (a 15-year view)
const nowY = new Date().getFullYear();
$('est-start').value = nowY;
$('est-end').value = nowY + 14;

/* ---------------- Career Calendar ---------------- */
function renderCareerProfile(prof) {
  const el = $('career-profile');
  // L1: raw field scores (sorted desc) + user-selectable field override
  const scoreTxt = prof.fields
    .map(f => `${escapeXml(f.label)} ${f.score.toFixed(1)}`)
    .join(' &middot; ');
  const opts = prof.fields.map(f =>
    `<option value="${f.key}"${f.key === prof.specialization.field ? ' selected' : ''}>${escapeXml(f.label)}</option>`
  ).join('');
  const sp = prof.specialization;
  const specTxt = sp.primary
    ? `${escapeXml(sp.primary.label)}${sp.secondary ? ' (alt: ' + escapeXml(sp.secondary.label) + ')' : ''}`
    : '—';
  const geoTxt = prof.geo.lean === 'balanced' ? 'Balanced' :
    prof.geo.lean === 'abroad' ? 'Abroad tendency' : 'India-leaning';
  el.innerHTML =
    `<div class="career-lvl"><span class="lvl">L1 Field</span> ${scoreTxt}</div>` +
    `<div class="career-lvl"><span class="lvl">Your field</span> ` +
      `<select id="career-field" class="field-select">${opts}</select>` +
      ` <span class="dim">(auto-predicted; change to explore another track)</span></div>` +
    `<div class="career-lvl"><span class="lvl">L2 Specialization</span> ${specTxt} <span class="dim">in ${escapeXml(sp.fieldLabel)}</span></div>` +
    `<div class="career-lvl"><span class="lvl">L3 Sector</span> ${escapeXml(prof.sector)} ` +
      `<span class="dim">(govt ${prof.sectorScores.government.toFixed(1)} / private ${prof.sectorScores.private.toFixed(1)})</span></div>` +
    `<div class="career-lvl"><span class="lvl">L4 Geography</span> ${geoTxt} ` +
      `<span class="dim">(low confidence)</span></div>`;
  el.classList.remove('hidden');
  $('career-field').addEventListener('change', e => {
    state.careerField = e.target.value;
    runCareerEstimator(state.estY0, state.estY1);
  });
}

function runCareerEstimator(y0, y1) {
  if (!state.chart) return;
  state.estY0 = y0; state.estY1 = y1;
  const fieldKey = state.careerField || undefined;
  const prof = AstroCore.careerProfile(state.chart, fieldKey);
  const n = y1 - y0 + 1;
  const cols = Math.ceil(Math.sqrt(n));
  const grid = $('career-grid');
  grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  grid.innerHTML = '';

  renderCareerProfile(prof);

  for (let y = y0; y <= y1; y++) {
    const r = AstroCore.careerIndex(state.chart, y, fieldKey);
    const band = Math.min(4, Math.floor((r.score - 1) / 1.8));
    const c = r.components, t = r.track;
    const cell = document.createElement('div');
    cell.className = 'cell';
    cell.style.background = BAND_COLORS[band];
    cell.style.color = BAND_TEXT[band];
    cell.title =
      `${y}: career index ${r.score.toFixed(1)}/10\n` +
      `Track: ${t.field}${t.specialization ? ' → ' + t.specialization : ''} · ${t.sector} · ${t.geo}\n` +
      `Dasha ${r.dasha.maha}–${r.dasha.antar} ` +
      `(MD ${jdToYr(r.dasha.mahaStartJd)}–${jdToYr(r.dasha.mahaEndJd)})\n` +
      `Lords ${c.lords.toFixed(1)} · FieldAct ${c.actScore.toFixed(0)} · ` +
      `SpecAct ${c.spAct.toFixed(0)} · D10 ${c.d10.toFixed(1)} · ` +
      `Transit ${c.transit.toFixed(1)} · Sector ${c.secAct.toFixed(0)}` +
      (c.chidra ? ` · Chidra ${c.chidra}` : '');
    cell.innerHTML = `<span class="yr">${y}</span><span class="sc">${r.score.toFixed(1)}</span>`;
    grid.appendChild(cell);
  }
  $('career-legend').classList.remove('hidden');
}
