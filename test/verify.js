// Compare astro-core.js against Swiss Ephemeris ground truth (test/truth.json).
const path = require('path');
globalThis.Astronomy = require(path.join(__dirname, '..', 'vendor', 'astronomy.browser.min.js'));
const AC = require(path.join(__dirname, '..', 'astro-core.js'));
const truth = require(path.join(__dirname, 'truth.json'));

const cases = {
  "1947-Chennai":   { utc: "1947-08-14T18:30:00Z", lat: 13.0827, lon: 80.2707 },
  "1970-NewYork":   { utc: "1970-04-12T09:15:00Z", lat: 40.7128, lon: -74.0060 },
  "1985-Mumbai":    { utc: "1985-03-20T06:45:00Z", lat: 19.0760, lon: 72.8777 },
  "2000-London":    { utc: "2000-01-01T12:00:00Z", lat: 51.5074, lon: -0.1278 },
  "2010-Delhi":     { utc: "2010-06-15T17:30:00Z", lat: 28.6139, lon: 77.2090 },
  "2024-Sydney":    { utc: "2024-10-17T03:22:00Z", lat: -33.8688, lon: 151.2093 },
  "1930-Trivandrum":{ utc: "1930-11-30T02:10:00Z", lat: 8.5241, lon: 76.9366 },
  "1990-Singapore": { utc: "1990-07-07T14:55:00Z", lat: 1.3521, lon: 103.8198 },
};

const arcsec = d => Math.abs(AC.norm180(d)) * 3600;
let worst = 0, worstWhat = '';
const rec = (label, err) => {
  if (err > worst) { worst = err; worstWhat = label; }
  return err;
};

for (const [id, c] of Object.entries(cases)) {
  const t = truth.cases[id];
  const date = new Date(c.utc);
  const jd = AC.jdFromDate(date);
  const ayan = AC.ayanamsa('lahiri', jd);
  const nut = AC.nutation(jd);
  const ayanErr = arcsec(ayan - t.ayanamsa);
  console.log(`\n== ${id} ==  ayanamsa err = ${ayanErr.toFixed(1)}"  dpsi=${(nut.dpsi*3600).toFixed(1)}"`);
  rec('ayanamsa ' + id, ayanErr);

  for (const k of ['Su','Mo','Ma','Me','Ju','Ve','Sa']) {
    const body = {Su:'Sun',Mo:'Moon',Ma:'Mars',Me:'Mercury',Ju:'Jupiter',Ve:'Venus',Sa:'Saturn'}[k];
    const mine = AC.norm360(AC.tropicalLongitude(body, date) - nut.dpsi - ayan);
    const err = arcsec(mine - t.planets[k].lon);
    rec(`${k} ${id}`, err);
    const retro = AC.isRetrograde(body, date) === (t.planets[k].speed < 0);
    console.log(`  ${k}: mine=${mine.toFixed(4)} swe=${t.planets[k].lon.toFixed(4)} err=${err.toFixed(1)}" retro=${retro?'OK':'MISMATCH'}`);
  }
  for (const [k, sweKey] of [['mean', 'Ra_mean'], ['true', 'Ra_true']]) {
    const base = k === 'mean' ? AC.meanNodeLongitude(jd) : AC.trueNodeLongitude(date, jd) - nut.dpsi;
    const mine = AC.norm360(base - ayan);
    const err = arcsec(mine - t.planets[sweKey].lon);
    if (k === 'mean') rec(`node-${k} ${id}`, err); // true node: informational (osculating jitter)
    console.log(`  ${k === 'mean' ? 'Ra(mean)' : 'Ra(true)'}: mine=${mine.toFixed(4)} swe=${t.planets[sweKey].lon.toFixed(4)} err=${err.toFixed(1)}"`);
  }
  const ascT = AC.ascendantTropical(date, jd, c.lat, c.lon);
  const ascErr = arcsec(ascT - t.asc_trop);
  rec('asc ' + id, ascErr);
  const ascSidErr = arcsec(AC.norm360(ascT - ayan - nut.dpsi) - t.asc_sid);
  rec('asc-sid ' + id, ascSidErr);
  console.log(`  Asc(trop): mine=${ascT.toFixed(4)} swe=${t.asc_trop.toFixed(4)} err=${ascErr.toFixed(1)}"  sid-asc err=${ascSidErr.toFixed(1)}"`);
}

console.log(`\nWorst error: ${worst.toFixed(1)}" (${worstWhat})`);

// Ayanamsa calibration report
console.log('\nAyanamsa calibration (SWE):');
for (const [yr, v] of Object.entries(truth.ayanamsa_cal)) {
  const mine = AC.ayanamsaLahiri(v.jd);
  console.log(`  ${yr}: swe=${v.lahiri.toFixed(6)} mine=${mine.toFixed(6)} diff=${(mine - v.lahiri).toFixed(6)}  raman-lahiri=${v.raman_minus_lahiri.toFixed(4)} kp-lahiri=${v.kp_minus_lahiri.toFixed(4)}`);
}
