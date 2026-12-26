// Sun position for a place and a moment. Pure functions, no three.js, so node can test them.
// Formula: the low-precision solar coordinates of the Astronomical Almanac (good to about 0.01°
// between 1950 and 2050), with Greenwich mean sidereal time for the hour angle.

const rad = (d) => (d * Math.PI) / 180, deg = (r) => (r * 180) / Math.PI;
const mod = (a, n) => ((a % n) + n) % n;

// Returns { elevation, azimuth } in degrees. Azimuth is clockwise from north (90 = east).
export function sunPosition(date, lat, lon) {
  const n = date.getTime() / 86400000 + 2440587.5 - 2451545.0; // days since J2000.0
  const L = mod(280.46 + 0.9856474 * n, 360);
  const g = rad(mod(357.528 + 0.9856003 * n, 360));
  const lambda = rad(L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g));
  const eps = rad(23.439 - 0.0000004 * n);
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const gmst = mod(18.697374558 + 24.06570982441908 * n, 24) * 15;
  const h = rad(gmst + lon) - ra;
  const phi = rad(lat);
  const elevation = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(h));
  const azimuth = Math.atan2(-Math.sin(h), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(h));
  return { elevation: deg(elevation), azimuth: mod(deg(azimuth), 360) };
}

// US daylight saving time: from the second Sunday in March to the first Sunday in November.
// The switch hour (2 a.m.) is ignored: a whole day counts as one or the other.
function usDst(y, m, d) {
  const nthSunday = (month, nth) => {
    const first = new Date(Date.UTC(y, month - 1, 1)).getUTCDay();
    return 1 + ((7 - first) % 7) + 7 * (nth - 1);
  };
  const key = m * 100 + d;
  return key >= 300 + nthSunday(3, 2) && key < 1100 + nthSunday(11, 1);
}

// Clock time at a place to a Date. date is 'YYYY-MM-DD'; hours is a decimal clock hour (13.5 = 1:30 p.m.).
// stdOffset is the standard offset from UTC in hours (-6 for US Central).
export function clockToDate(date, hours, stdOffset = -6, dst = true) {
  const [y, m, d] = date.split('-').map(Number);
  const offset = stdOffset + (dst && usDst(y, m, d) ? 1 : 0);
  return new Date(Date.UTC(y, m - 1, d) + (hours - offset) * 3600000);
}

// Solar time at a longitude to a Date: 12 is when the sun is highest (within about 16 minutes), in every season.
export const solarToDate = (date, hours, lon) => new Date(Date.parse(`${date}T00:00:00Z`) + (hours - lon / 15) * 3600000);

// Unit vector toward the sun in the scene: +x east, +y up, -z north.
export function sunVector({ elevation, azimuth }) {
  const e = rad(elevation), a = rad(azimuth);
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
}
