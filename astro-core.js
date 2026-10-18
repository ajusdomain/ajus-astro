/*
 * astro-core.js — pure sidereal-astrology math for the Jataka chart app.
 * Depends on the global `Astronomy` object (astronomy-engine).
 * Works in the browser and in Node (for verification tests).
 */
(function (root, factory) {
  const lib = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  root.AstroCore = lib;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const D2R = Math.PI / 180;
  const R2D = 180 / Math.PI;
  const J2000 = 2451545.0;

  const SIGN_NAMES = ['Mesha', 'Vrishabha', 'Mithuna', 'Karka', 'Simha', 'Kanya',
                      'Tula', 'Vrischika', 'Dhanu', 'Makara', 'Kumbha', 'Meena'];
  const SIGN_ABBR = ['Ar', 'Ta', 'Ge', 'Cn', 'Le', 'Vi', 'Li', 'Sc', 'Sg', 'Cp', 'Aq', 'Pi'];

  const NAKSHATRAS = [
    'Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashira', 'Ardra',
    'Punarvasu', 'Pushya', 'Ashlesha', 'Magha', 'Purva Phalguni', 'Uttara Phalguni',
    'Hasta', 'Chitra', 'Swati', 'Vishakha', 'Anuradha', 'Jyeshtha', 'Mula',
    'Purva Ashadha', 'Uttara Ashadha', 'Shravana', 'Dhanishta', 'Shatabhisha',
    'Purva Bhadrapada', 'Uttara Bhadrapada', 'Revati'
  ];

  const BODIES = [
    { key: 'Su', name: 'Surya (Sun)',       body: 'Sun' },
    { key: 'Mo', name: 'Chandra (Moon)',    body: 'Moon' },
    { key: 'Ma', name: 'Mangala (Mars)',    body: 'Mars' },
    { key: 'Me', name: 'Budha (Mercury)',   body: 'Mercury' },
    { key: 'Ju', name: 'Guru (Jupiter)',    body: 'Jupiter' },
    { key: 'Ve', name: 'Shukra (Venus)',    body: 'Venus' },
    { key: 'Sa', name: 'Shani (Saturn)',    body: 'Saturn' },
    { key: 'Ra', name: 'Rahu (N. Node)',    body: null },
    { key: 'Ke', name: 'Ketu (S. Node)',    body: null },
    { key: 'La', name: 'Lagna (Ascendant)', body: null }
  ];

  function norm360(x) { x %= 360; return x < 0 ? x + 360 : x; }
  function norm180(x) { x = norm360(x); return x > 180 ? x - 360 : x; }

  function jdFromDate(date) { return date.getTime() / 86400000 + 2440587.5; }
  function dateFromJd(jd) { return new Date((jd - 2440587.5) * 86400000); }

  /* ---------------- Ayanamsa ---------------- */
  // Lahiri (Chitrapaksha): quadratic fit to Swiss Ephemeris SIDM_LAHIRI,
  // 1900–2100, residual < 0.5 arc-sec.
  function ayanamsaLahiri(jd) {
    const t = (jd - J2000) / 36525.0; // Julian centuries since J2000
    return 23.857176 + 1.3968749 * t + 0.000103 * t * t;
  }
  // Other systems as fixed deltas from Lahiri (verified vs swisseph RAMAN/KP).
  function ayanamsa(kind, jd) {
    const lah = ayanamsaLahiri(jd);
    switch (kind) {
      case 'lahiri': return lah;
      case 'raman':  return lah - 1.4463;    // Raman ≈ Lahiri − 1°26'47"
      case 'kp':     return lah - 0.0969;    // KP ≈ Lahiri − 5'49"
      case 'none':   return 0;
      default: return lah;
    }
  }

  /* ---------------- Nutation (IAU 1980, truncated Meeus series) ------------- */
  // Apparent tropical positions (what jyotish software reports) = J2000 mean
  // longitude + dpsi. Mean node is NOT nutated (it is a mean element).
  function nutation(jd) {
    const T = (jd - J2000) / 36525.0;
    const Om = meanNodeLongitude(jd) * D2R;
    const Ls = norm360(280.4665 + 36000.7698 * T) * D2R; // mean longitude Sun
    const Lm = norm360(218.3165 + 481267.8813 * T) * D2R; // mean longitude Moon
    const dpsi = (-17.20 * Math.sin(Om) - 1.32 * Math.sin(2 * Ls)
                - 0.23 * Math.sin(2 * Lm) + 0.21 * Math.sin(2 * Om)) / 3600; // deg
    const deps = (9.20 * Math.cos(Om) + 0.57 * Math.cos(2 * Ls)
                + 0.10 * Math.cos(2 * Lm) - 0.09 * Math.cos(2 * Om)) / 3600; // deg
    return { dpsi, deps };
  }

  /* ---------------- Tropical geocentric longitudes ---------------- */
  function tropicalLongitude(bodyName, date) {
    if (bodyName === 'Sun') return norm360(Astronomy.SunPosition(date).elon);
    if (bodyName === 'Moon') return norm360(Astronomy.EclipticGeoMoon(date).lon);
    return norm360(Astronomy.Ecliptic(Astronomy.GeoVector(bodyName, date, true)).elon);
  }

  // Retrograde check via finite difference (skip for Sun/Moon/nodes/asc)
  function isRetrograde(bodyName, date) {
    const h = 0.25; // days
    const d1 = tropicalLongitude(bodyName, new Date(date.getTime() + h * 86400000));
    const d0 = tropicalLongitude(bodyName, new Date(date.getTime() - h * 86400000));
    return norm180(d1 - d0) < 0;
  }

  /* ---------------- Lunar nodes ---------------- */
  // Mean ascending node (Rahu), Meeus Ch.47
  function meanNodeLongitude(jd) {
    const T = (jd - J2000) / 36525.0;
    return norm360(125.0445479 - 1934.1362891 * T + 0.0020754 * T * T +
                   T * T * T / 467441 - T * T * T * T / 465);
  }

  // True (osculating) node from the Moon's instantaneous orbital plane: n = r × v
  function trueNodeLongitude(date, jd) {
    const sv = Astronomy.GeoMoonState(date);
    const n = [ sv.y * sv.vz - sv.z * sv.vy,
                sv.z * sv.vx - sv.x * sv.vz,
                sv.x * sv.vy - sv.y * sv.vx ];
    const eps = meanObliquity(jd) * D2R;
    // ecliptic pole in J2000 equatorial coords
    const p = [0, -Math.sin(eps), Math.cos(eps)];
    // line of nodes = p × n (lies in ecliptic plane)
    const l = [ p[1] * n[2] - p[2] * n[1],
                p[2] * n[0] - p[0] * n[2],
                p[0] * n[1] - p[1] * n[0] ];
    // rotate to ecliptic basis then take longitude
    const yEcl = l[1] * Math.cos(eps) + l[2] * Math.sin(eps);
    let lon = norm360(Math.atan2(yEcl, l[0]) * R2D);
    // lon is either the ascending or descending node — pick nearest to mean node
    if (Math.abs(norm180(lon - meanNodeLongitude(jd))) > 90) lon = norm360(lon + 180);
    return lon;
  }

  /* ---------------- Obliquity of the ecliptic ---------------- */
  function meanObliquity(jd) { // degrees, Laskar arc-seconds series
    const T = (jd - J2000) / 36525.0;
    return 23 + 26 / 60 + 21.448 / 3600 +
      (-46.8150 * T - 0.00059 * T * T + 0.001813 * T * T * T) / 3600;
  }

  /* ---------------- Ascendant (apparent tropical) ---------------- */
  function ascendantTropical(date, jd, latDeg, lonDegEast) {
    const gstH = Astronomy.SiderealTime(date);          // apparent sidereal time, hours
    const ramc = norm360(gstH * 15 + lonDegEast) * D2R; // local sidereal degrees
    const eps = (meanObliquity(jd) + nutation(jd).deps) * D2R; // true obliquity
    const phi = latDeg * D2R;
    const asc = Math.atan2(Math.cos(ramc),
      -(Math.sin(ramc) * Math.cos(eps) + Math.tan(phi) * Math.sin(eps)));
    return norm360(asc * R2D);
  }

  /* ---------------- Vedic mappings ---------------- */
  // D9 Navamsa: 9 padas of 3°20' per sign.
  // movable sign → count from itself; fixed → from 9th; dual → from 5th.
  function navamsaSign(siderealLon) {
    const s = Math.floor(norm360(siderealLon) / 30);
    const pada = Math.min(8, Math.floor((siderealLon - s * 30) / (30 / 9)));
    const mode = s % 3;
    const start = mode === 0 ? s : mode === 1 ? (s + 8) % 12 : (s + 4) % 12;
    return (start + pada) % 12;
  }

  function nakshatraOf(siderealLon) {
    const idx = Math.floor(norm360(siderealLon) / (360 / 27));
    const within = norm360(siderealLon) - idx * (360 / 27);
    const pada = Math.floor(within / (360 / 108)) + 1;
    return { name: NAKSHATRAS[Math.min(26, idx)], pada };
  }

  function fmtDeg(x) { // e.g. 14°32'07"
    const d = Math.floor(x);
    const mFull = (x - d) * 60;
    const m = Math.floor(mFull);
    const s = Math.round((mFull - m) * 60);
    return `${d}°${String(m).padStart(2, '0')}'${String(s).padStart(2, '0')}"`;
  }

  /* ---------------- Sign rulership & dignity ---------------- */
  const SIGN_RULER = ['Ma','Ve','Me','Mo','Su','Me','Ve','Ma','Ju','Sa','Sa','Ju'];
  const EXALTED    = { Su:0, Mo:1, Ma:9, Me:5, Ju:3, Ve:11, Sa:6 };
  const OWN_SIGNS  = { Su:[4], Mo:[3], Ma:[0,7], Me:[2,5], Ju:[8,11], Ve:[1,6], Sa:[9,10] };
  const BENEFICS   = new Set(['Mo','Me','Ju','Ve']);

  function dignity(key, sign) {
    if (EXALTED[key] === sign) return 'exalted';
    if (EXALTED[key] === (sign + 6) % 12) return 'debilitated';
    if ((OWN_SIGNS[key] || []).includes(sign)) return 'own';
    return 'neutral';
  }

  /* ---------------- Sidereal longitude of a body at any instant ------------- */
  // sidereal = tropical − ayanamsa − nutation(dpsi)  [SWE convention for bodies]
  function siderealLon(bodyName, date, ayanKind) {
    const jd = jdFromDate(date);
    const ayan = ayanKind === 'none' ? 0 : ayanamsa(ayanKind || 'lahiri', jd);
    const dpsi = ayanKind === 'none' ? 0 : nutation(jd).dpsi;
    return norm360(tropicalLongitude(bodyName, date) - ayan - dpsi);
  }

  /* ---------------- Vimshottari dasha ---------------- */
  const DASHA_LORDS = ['Ke','Ve','Su','Mo','Ma','Ra','Ju','Sa','Me']; // Ashwini->Ke ...
  const DASHA_YEARS = { Ke:7, Ve:20, Su:6, Mo:10, Ma:7, Ra:18, Ju:16, Sa:19, Me:17 };

  // moonSidLon: natal sidereal Moon longitude; jds in days.
  // Returns full boundary info: {maha, antar, mahaFrac, antarFrac,
  //   mahaStartJd, mahaEndJd, antarStartJd, antarEndJd, nakLord}
  function vimshottari(moonSidLon, birthJd, targetJd) {
    const nakIdx = Math.floor(norm360(moonSidLon) / (360 / 27));
    const startLordIdx = nakIdx % 9;
    const traversedFrac = (norm360(moonSidLon) - nakIdx * (360 / 27)) / (360 / 27);
    const elapsedInCycle =
      DASHA_LORDS.slice(0, startLordIdx).reduce((s, l) => s + DASHA_YEARS[l], 0) +
      traversedFrac * DASHA_YEARS[DASHA_LORDS[startLordIdx]];
    const t = (targetJd - birthJd) / 365.25 + elapsedInCycle;      // years into 120y cycle
    let e = ((t % 120) + 120) % 120;                                // elapsed mod cycle
    // mahadasha
    let mi = 0;
    while (e >= DASHA_YEARS[DASHA_LORDS[mi]]) { e -= DASHA_YEARS[DASHA_LORDS[mi]]; mi++; }
    const maha = DASHA_LORDS[mi], mahaLen = DASHA_YEARS[maha], mahaElap = e;
    // antardasha: starts with the mahadasha lord, each = mahaYears*subYears/120
    let ai = mi;
    while (true) {
      const sub = DASHA_YEARS[DASHA_LORDS[ai]] * mahaLen / 120;
      if (e < sub) break;
      e -= sub; ai = (ai + 1) % 9;
    }
    const antar = DASHA_LORDS[ai], antarLen = DASHA_YEARS[antar] * mahaLen / 120;
    const y2jd = yr => birthJd + (yr - elapsedInCycle) * 365.25;   // cycle-year -> jd
    const mahaStartCyc = t - mahaElap, antarStartCyc = t - e;
    return {
      maha, antar, nakLord: DASHA_LORDS[startLordIdx],
      mahaFrac: mahaElap / mahaLen, antarFrac: e / antarLen,
      mahaStartJd: y2jd(mahaStartCyc), mahaEndJd: y2jd(mahaStartCyc + mahaLen),
      antarStartJd: y2jd(antarStartCyc), antarEndJd: y2jd(antarStartCyc + antarLen)
    };
  }

  /* ---------------- Naisargika (permanent) friendship ---------------- */
  const NATURAL_FRIENDS = {
    Su: { f: ['Mo','Ma','Ju'],       e: ['Ve','Sa'] },
    Mo: { f: ['Su','Me'],            e: [] },
    Ma: { f: ['Su','Mo','Ju'],       e: ['Me'] },
    Me: { f: ['Su','Ve'],            e: ['Mo'] },
    Ju: { f: ['Su','Mo','Ma'],       e: ['Me','Ve'] },
    Ve: { f: ['Me','Sa'],            e: ['Su','Mo'] },
    Sa: { f: ['Me','Ve'],            e: ['Su','Mo','Ma'] }
  };

  /* Yogakaraka (rules a kendra AND a trikona) per lagna sign (0=Mesha) */
  const YOGAKARAKA = { 1:'Sa', 3:'Ma', 4:'Ma', 6:'Sa', 9:'Ve', 10:'Ve' };
  /* Classical functional benefics per lagna */
  const FUNC_BENEFIC = {
    0: ['Su','Ma','Ju'], 1: ['Su','Me','Sa'], 2: ['Me','Ve'],
    3: ['Mo','Ma','Ju'], 4: ['Su','Ma','Ju'], 5: ['Me','Ve','Sa'],
    6: ['Me','Ve','Sa'], 7: ['Su','Mo','Ju'], 8: ['Su','Ma','Ju'],
    9: ['Me','Sa','Ve'], 10:['Me','Sa','Ve'], 11:['Mo','Ma','Ju']
  };

  function houseOf(sign, fromSign) { return (sign - fromSign + 12) % 12 + 1; }

  // houses (1-12, counted from lagna) ruled by a planet
  function housesRuledBy(key, lagna) {
    const hs = [];
    for (let s = 0; s < 12; s++) if (SIGN_RULER[s] === key) hs.push(houseOf(s, lagna));
    return hs;
  }

  // dignity incl. friendship of sign lord: exalted/own/friend/neutral/enemy/debilitated
  function fullDignity(key, sign) {
    const base = dignity(key, sign); // exalted / own / debilitated / neutral
    if (base !== 'neutral') return base;
    const ruler = SIGN_RULER[sign];
    const rel = NATURAL_FRIENDS[key];
    if (rel && rel.f.includes(ruler)) return 'friend';
    if (rel && rel.e.includes(ruler)) return 'enemy';
    return 'neutral';
  }

  const HOUSE_STRENGTH = { 1:1, 2:2, 3:0, 4:0.5, 5:1.5, 6:-1.5, 7:1,
                           8:-1.5, 9:1.5, 10:1.5, 11:2, 12:-1.5 };
  const DIG_PTS = { exalted: 1, own: 0.6, friend: 0.25, neutral: 0,
                    enemy: -1, debilitated: -1.5 };
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

  /* ==== (a) MD/AD lord base score: functional nature + dignity + house ==== */
  function lordScore(key, natal, byKey) {
    // Nodes act through their dispositor, plus their own natal house
    if (key === 'Ra' || key === 'Ke') {
      const disp = SIGN_RULER[byKey[key].sign];
      return clamp(lordScore(disp, natal, byKey) +
                   0.4 * HOUSE_STRENGTH[houseOf(byKey[key].sign, natal.lagna)], 1, 10);
    }
    const ruled = housesRuledBy(key, natal.lagna);
    const has = h => ruled.includes(h);
    const yog = YOGAKARAKA[natal.lagna] === key;
    let base;
    if (yog || has(9)) base = 9.0;
    else if (has(5)) base = 8.5;
    else if (has(1)) base = 8.0;
    else if (ruled.some(h => [6,8,12].includes(h)) && ruled.some(h => [1,4,5,7,9,10].includes(h))) base = 6.0;
    else if (has(8)) base = 3.0;
    else if (has(6) || has(12)) base = 4.0;
    else if (has(3) || has(11)) base = 4.5;      // trishadaya lordship
    else base = 6.5;                              // kendra / 2 / 7 lord
    // monetary weight: 2nd (liquid wealth) / 11th (gains) lordship
    if (has(2)) base = Math.max(base, 8.0);
    if (has(11)) base += 0.75;
    base += DIG_PTS[fullDignity(key, byKey[key].sign)];
    base += 0.3 * HOUSE_STRENGTH[houseOf(byKey[key].sign, natal.lagna)];
    base += BENEFICS.has(key) ? 0.25 : -0.25;
    return clamp(base, 1, 10);
  }

  /* ==== (b) RTN: D9 sign placements counted from the D1 lagna ==== */
  function rtnScore(lords, natal, byKey) {
    let s = 5;
    for (const key of lords) {
      const nv = byKey[key].navamsa;
      const h = houseOf(nv, natal.lagna);
      const dig = fullDignity(key, nv);
      if (h === 2 && (dig === 'own' || dig === 'exalted')) s += 2.5;
      if (h === 6 || h === 8) s -= 1.5;
    }
    return clamp(s, 0, 10);
  }

  /* ==== (c) Dhana / Lakshmi yoga activation ==== */
  function yogaScore(maha, antar, natal) {
    const rm = housesRuledBy(maha, natal.lagna), ra = housesRuledBy(antar, natal.lagna);
    const rules = (hs, arr) => hs.some(h => arr.includes(h));
    let y = 5;
    const lakshmi = (rules(rm,[5,9]) && rules(ra,[2,11])) || (rules(ra,[5,9]) && rules(rm,[2,11]));
    if (lakshmi) return 10;                       // peak dhana/Lakshmi activation
    if (rules(rm,[2,11])) y += 1;
    if (rules(ra,[2,11])) y += 1;
    if (rules(rm,[5,9]))  y += 0.75;
    if (rules(ra,[5,9]))  y += 0.75;
    if (rules(rm,[8]))    y -= 1;
    if (rules(ra,[8]))    y -= 1;
    if (rules(rm,[6,12])) y -= 0.5;
    if (rules(ra,[6,12])) y -= 0.5;
    const fb = FUNC_BENEFIC[natal.lagna];
    if (fb.includes(maha) && fb.includes(antar)) y += 0.5;
    return clamp(y, 0, 10);
  }

  /* ==== (d) Gochara: Saturn & Jupiter transits (averaged over 4 dates/yr) ==== */
  function transitScore(year, natal, ayanKind) {
    let pts = 0, adverse = 0;
    [0, 3, 6, 9].forEach(mo => {
      const d = new Date(Date.UTC(year, mo, 15, 6));
      const js = Math.floor(siderealLon('Jupiter', d, ayanKind) / 30);
      const ss = Math.floor(siderealLon('Saturn', d, ayanKind) / 30);
      let t = 5;
      if (houseOf(ss, natal.lagna) === 11) t += 1.0;          // gains through 11th
      const shm = houseOf(ss, natal.moonSign);
      t += ({3:0.5, 6:0.5, 11:0.5, 4:-1.0, 8:-1.5}[shm] ??     // kantaka/ashtama/favourable
            ([12,1,2].includes(shm) ? -1.8 : -0.3));          // sade sati / other
      const jhl = houseOf(js, natal.lagna), jhm = houseOf(js, natal.moonSign);
      if ([1,4,5,7,9,10].includes(jhl)) t += 1.0;             // kendra/trikona from lagna
      if (js === 3) t += 1.0;                                 // Jupiter exalted (Karka)
      if ([2,5,7,9,11].includes(jhm)) t += 0.5;               // favourable from Moon
      // adverse Saturn: Ashtama (8th) from lagna or moon, or Sade Sati (12/1/2 from moon)
      if (houseOf(ss, natal.lagna) === 8 || shm === 8 || [12,1,2].includes(shm)) adverse++;
      pts += t;
    });
    return { value: clamp(pts / 4, 0, 10), saturnAdverse: adverse >= 2 };
  }

  /* ==== Classification helpers for dynamic weighting ==== */
  // Functional malefic: rules trishadaya/dusthana and no lagna/trikona lordship,
  // or occupies an enemy / debilitated sign.
  function isWeakMDLord(key, natal, byKey) {
    if (key === 'Ra' || key === 'Ke') key = SIGN_RULER[byKey[key].sign];
    const ruled = housesRuledBy(key, natal.lagna);
    const functionalMalefic =
      YOGAKARAKA[natal.lagna] !== key &&
      !ruled.some(h => [1,5,9].includes(h)) &&
      ruled.some(h => [3,6,8,11,12].includes(h));
    const dig = fullDignity(key, byKey[key].sign);
    return functionalMalefic || dig === 'enemy' || dig === 'debilitated';
  }

  // Premier wealth significator: 2nd/11th lord strong by dignity (D1 or D9),
  // or any planet in own/exalted navamsa sitting in the RTN 2nd house.
  function isPremierWealth(key, natal, byKey) {
    const p = byKey[key];
    const rtn2 = houseOf(p.navamsa, natal.lagna) === 2;
    const d9dig = fullDignity(key, p.navamsa);
    if (rtn2 && (d9dig === 'own' || d9dig === 'exalted')) return true;
    const ruled = housesRuledBy(key, natal.lagna);
    if (!ruled.some(h => h === 2 || h === 11)) return false;
    const d1dig = fullDignity(key, p.sign);
    return ['own', 'exalted'].includes(d1dig) || ['own', 'exalted'].includes(d9dig);
  }

  // Dual lordship: rules both an auspicious (kendra/trikona/2nd/11th) and a
  // dusthana/trishadaya (3rd/6th/8th/12th) house from lagna.
  function isDualLord(key, lagna) {
    if (key === 'Ra' || key === 'Ke') return false;
    const ruled = housesRuledBy(key, lagna);
    return ruled.some(h => [1,2,4,5,7,9,10,11].includes(h)) &&
           ruled.some(h => [3,6,8,12].includes(h));
  }

  /* ==== Astrological Financial Inflow Index (absolute scale 1.0 - 10.0) ==== */
  // chart = output of computeChart; year = integer
  function inflowIndex(chart, year) {
    const natal = { lagna: chart.lagnaSign };
    const byKey = {};
    chart.planets.forEach(p => { byKey[p.key] = p; });
    natal.moonSign = byKey.Mo.sign;
    natal.moonSid = byKey.Mo.sidLon;

    const midJd = jdFromDate(new Date(Date.UTC(year, 6, 1, 6)));
    const d = vimshottari(natal.moonSid, chart.jd, midJd);

    let md = lordScore(d.maha, natal, byKey);
    let ad = lordScore(d.antar, natal, byKey);
    // mutual MD-AD house relation (both directions)
    const r1 = houseOf(byKey[d.antar].sign, byKey[d.maha].sign);
    const r2 = houseOf(byKey[d.maha].sign, byKey[d.antar].sign);
    const rel = ([5,9].includes(r1) || [5,9].includes(r2)) ? 1.0
              : ([3,11].includes(r1) && [3,11].includes(r2)) ? 0.75
              : ([6,8].includes(r1) || [6,8].includes(r2)) ? -1.0
              : ([2,12].includes(r1) || [2,12].includes(r2)) ? -0.75 : 0;
    ad = clamp(ad + rel, 1, 10);

    const rtn = rtnScore([d.maha, d.antar], natal, byKey);
    const yoga = yogaScore(d.maha, d.antar, natal);
    const tr = transitScore(year, natal, chart.ayanamsaKey);

    // (2) Dual-lordship: under Ashtama Shani / Sade Sati the dusthana side dominates
    if (tr.saturnAdverse) {
      if (isDualLord(d.maha, natal.lagna))  md = clamp(md - 1.5, 1, 10);
      if (isDualLord(d.antar, natal.lagna)) ad = clamp(ad - 1.5, 1, 10);
    }

    // (1) Bhukti precedence: weak MD lord + premier-wealth AD lord -> AD drives income
    const bhuktiOverride = isWeakMDLord(d.maha, natal, byKey) &&
                           isPremierWealth(d.antar, natal, byKey);
    const W = bhuktiOverride ? { md: 0.15, ad: 0.50 } : { md: 0.35, ad: 0.30 };

    const chidra = d.mahaFrac > 0.875 ? -1.75 : 0;   // terminal ~12.5% of MD

    let total = W.md*md + W.ad*ad + 0.20*rtn + 0.15*tr.value + chidra;
    if (yoga === 10) total = Math.max(total, 9.25); // Lakshmi-yoga peak condition
    return {
      score: clamp(total, 1, 10),
      components: { md, ad, rtn, yoga, transit: tr.value, chidra, rel, bhuktiOverride },
      weights: { md: W.md, ad: W.ad, rtn: 0.20, transit: 0.15 },
      dasha: d
    };
  }

  /* ---------------- Top level ---------------- */
  // date = JS Date in UTC instant; lat/lon geographic; ayanamsaKey; nodeType 'mean'|'true'
  function computeChart(date, lat, lonEast, ayanamsaKey, nodeType) {
    const jd = jdFromDate(date);
    const ayan = ayanamsaKey === 'none' ? 0 : ayanamsa(ayanamsaKey || 'lahiri', jd);
    // Verified against Swiss Ephemeris: sidereal = tropical − ayanamsa − dpsi
    // for true bodies, true node and the ascendant; the MEAN node is not nutated.
    const dpsi = ayanamsaKey === 'none' ? 0 : nutation(jd).dpsi;
    const toSid = lon => norm360(lon - ayan - dpsi);
    const toSidMean = lon => norm360(lon - ayan);

    const ascT = ascendantTropical(date, jd, lat, lonEast);
    const nodeT = nodeType === 'true' ? trueNodeLongitude(date, jd)
                                     : meanNodeLongitude(jd);
    const planets = BODIES.map(b => {
      let tropLon, sidLon, retro = false;
      if (b.key === 'La') { tropLon = ascT; sidLon = toSid(ascT); }
      else if (b.key === 'Ra') {
        tropLon = nodeT; retro = true;
        sidLon = nodeType === 'true' ? toSid(nodeT) : toSidMean(nodeT);
      }
      else if (b.key === 'Ke') {
        tropLon = norm360(nodeT + 180); retro = true;
        sidLon = nodeType === 'true' ? toSid(tropLon) : toSidMean(tropLon);
      }
      else {
        tropLon = tropicalLongitude(b.body, date);
        sidLon = toSid(tropLon);
        retro = isRetrograde(b.body, date);
      }
      const sign = Math.floor(sidLon / 30);
      return {
        key: b.key, name: b.name,
        tropLon, sidLon, sign,
        degInSign: sidLon - sign * 30,
        retro,
        nakshatra: nakshatraOf(sidLon),
        navamsa: navamsaSign(sidLon)
      };
    });

    return {
      jd, ayanamsa: ayan, ayanamsaKey,
      lagnaSign: Math.floor(toSid(ascT) / 30),
      navamsaLagna: navamsaSign(toSid(ascT)),
      planets,
      signNames: SIGN_NAMES, signAbbr: SIGN_ABBR
    };
  }

  return {
    norm360, norm180, jdFromDate, dateFromJd,
    ayanamsa, ayanamsaLahiri, meanObliquity, nutation,
    tropicalLongitude, isRetrograde,
    meanNodeLongitude, trueNodeLongitude,
    ascendantTropical, navamsaSign, nakshatraOf,
    computeChart, fmtDeg,
    siderealLon, vimshottari, dignity, fullDignity, housesRuledBy, houseOf,
    lordScore, rtnScore, yogaScore, transitScore, inflowIndex,
    isWeakMDLord, isPremierWealth, isDualLord,
    DASHA_LORDS, DASHA_YEARS, SIGN_RULER, BENEFICS, NATURAL_FRIENDS, YOGAKARAKA,
    SIGN_NAMES, SIGN_ABBR, NAKSHATRAS, BODIES
  };
});
