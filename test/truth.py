# Ground truth via Swiss Ephemeris (sidereal / Lahiri).
import swisseph as swe, json, sys

swe.set_sid_mode(swe.SIDM_LAHIRI)

BODIES = {
    'Su': swe.SUN, 'Mo': swe.MOON, 'Ma': swe.MARS, 'Me': swe.MERCURY,
    'Ju': swe.JUPITER, 'Ve': swe.VENUS, 'Sa': swe.SATURN,
}

cases = [
    {"id": "1947-Chennai",  "utc": "1947-08-14T18:30:00Z", "lat": 13.0827, "lon": 80.2707},
    {"id": "1970-NewYork",  "utc": "1970-04-12T09:15:00Z", "lat": 40.7128, "lon": -74.0060},
    {"id": "1985-Mumbai",   "utc": "1985-03-20T06:45:00Z", "lat": 19.0760, "lon": 72.8777},
    {"id": "2000-London",   "utc": "2000-01-01T12:00:00Z", "lat": 51.5074, "lon": -0.1278},
    {"id": "2010-Delhi",    "utc": "2010-06-15T17:30:00Z", "lat": 28.6139, "lon": 77.2090},
    {"id": "2024-Sydney",   "utc": "2024-10-17T03:22:00Z", "lat": -33.8688, "lon": 151.2093},
    {"id": "1930-Trivandrum","utc": "1930-11-30T02:10:00Z", "lat": 8.5241, "lon": 76.9366},
    {"id": "1990-Singapore","utc": "1990-07-07T14:55:00Z", "lat": 1.3521, "lon": 103.8198},
]

def jd_of(iso):
    y, m, rest = iso[:4], iso[5:7], iso[8:]
    d = int(rest[:2]); hh = int(rest[3:5]); mm = int(rest[6:8]); ss = int(rest[9:11])
    return swe.julday(int(y), int(m), d, hh + mm/60 + ss/3600, swe.GREG_CAL)

out = {}
for c in cases:
    jd = jd_of(c['utc'])
    rec = {'ayanamsa': swe.get_ayanamsa_ut(jd), 'planets': {}}
    for k, b in BODIES.items():
        xx, fl = swe.calc_ut(jd, b, swe.FLG_SIDEREAL | swe.FLG_SWIEPH | swe.FLG_SPEED)
        rec['planets'][k] = {'lon': xx[0], 'speed': xx[3]}
    for k, b in {'Ra_mean': swe.MEAN_NODE, 'Ra_true': swe.TRUE_NODE}.items():
        xx, fl = swe.calc_ut(jd, b, swe.FLG_SIDEREAL | swe.FLG_SPEED)
        rec['planets'][k] = {'lon': xx[0], 'speed': xx[3]}
    # tropical too (for cross-checking ayanamsa math)
    rec['planets_trop'] = {k: swe.calc_ut(jd, b, swe.FLG_SWIEPH)[0][0] for k, b in BODIES.items()}
    xx, _ = swe.calc_ut(jd, swe.MEAN_NODE)
    rec['planets_trop']['Ra_mean'] = xx[0]
    xx, _ = swe.calc_ut(jd, swe.TRUE_NODE)
    rec['planets_trop']['Ra_true'] = xx[0]
    # sidereal ascendant
    cusps, ascmc = swe.houses_ex(jd, c['lat'], c['lon'], b'P',
                               swe.FLG_SIDEREAL | swe.FLG_SWIEPH)
    rec['asc_sid'] = ascmc[0]
    cusps_t, ascmc_t = swe.houses_ex(jd, c['lat'], c['lon'], b'P')
    rec['asc_trop'] = ascmc_t[0]
    out[c['id']] = rec

# ayanamsa calibration samples
cal = {}
for iso in ["1900-01-01T00:00:00Z", "1925-01-01T00:00:00Z", "1950-01-01T00:00:00Z",
            "1975-01-01T00:00:00Z", "2000-01-01T00:00:00Z", "2025-01-01T00:00:00Z",
            "2050-01-01T00:00:00Z", "2075-01-01T00:00:00Z", "2100-01-01T00:00:00Z"]:
    jd = jd_of(iso)
    swe.set_sid_mode(swe.SIDM_LAHIRI); lahiri = swe.get_ayanamsa_ut(jd)
    swe.set_sid_mode(swe.SIDM_RAMAN);  raman  = swe.get_ayanamsa_ut(jd)
    swe.set_sid_mode(swe.SIDM_KRISHNAMURTI); kp = swe.get_ayanamsa_ut(jd)
    cal[iso[:4]] = {'jd': jd, 'lahiri': lahiri, 'raman': raman, 'kp': kp,
                    'raman_minus_lahiri': raman - lahiri, 'kp_minus_lahiri': kp - lahiri}

print(json.dumps({'cases': out, 'ayanamsa_cal': cal}, indent=1))
