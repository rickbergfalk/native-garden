// Season and age stages for a plant. Pure functions, no three.js, so node can test them.
//
// Timing comes from the plant's data file (data/plants/<id>.yaml: bloom_months and the season facts)
// when it has a value, and from the species look file (app/plants/<id>.json, "season") when not.
// The look file's values are estimates for the visuals, not sourced facts.

const MONTH_START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365]; // day of year, not a leap year

export function dayOfYear(date) {
  const [, m, d] = date.split('-').map(Number);
  return MONTH_START[m - 1] + d - 1;
}

// First and last day of a list of months, such as [6, 7, 8] → [151, 242]. Assumes no wrap past December.
function monthSpan(months) {
  const lo = Math.min(...months), hi = Math.max(...months);
  return [MONTH_START[lo - 1], MONTH_START[hi] - 1];
}

const val = (fact) => (fact && fact.value != null ? fact.value : null);

const smooth = (a, b, t) => (t <= a ? 0 : t >= b ? 1 : (t - a) / (b - a));

// A value from a normal curve centered on the range, kept inside the range (the same as bell() in plant.js).
function bell(rng, lo, hi) {
  if (hi <= lo) return lo;
  const mid = (lo + hi) / 2, sd = (hi - lo) / 4;
  for (;;) {
    const u = 1 - rng.next(), v = rng.next();
    const x = mid + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    if (x >= lo && x <= hi) return x;
  }
}

// One plant's own calendar for the year: data or estimates, with a per-plant shift.
// Returns days of the year, and where each value came from ('data' or 'estimate').
// Timing uses only each fact's chosen value, not its disagreements.
export function plantCalendar(plant, S, rng) {
  const season = plant.season || {};
  const from = {};
  const pick = (key, dataValue, estimate) => {
    from[key] = dataValue != null ? 'data' : 'estimate';
    return dataValue != null ? dataValue : estimate;
  };
  const emergence = monthSpan(pick('emergence', val(season.emergence_months), S.emergence_months));
  const bloomWin = monthSpan(pick('bloom', val(plant.bloom_months), S.bloom_months));
  const fruitWin = monthSpan(pick('fruit', val(season.fruit_months), S.fruit_months));
  const winterForm = pick('winter_form', val(season.winter_form), S.winter_form);
  const firstBloom = pick('years_to_first_bloom', val(season.years_to_first_bloom), S.years_to_first_bloom);
  // A plant blooms for bloom_days inside the window; its start follows a bell curve over the window.
  // Optional: bloom_from_day, an estimate for a plant whose bloom starts later than the first day of its first month.
  const bloomFrom = Math.max(bloomWin[0], S.bloom_from_day ?? 0), bloomStart = bell(rng, bloomFrom, Math.max(bloomFrom, bloomWin[1] - S.bloom_days));
  const shift = bell(rng, -S.jitter_days, S.jitter_days);
  const firstBloomYear = Math.round(bell(rng, firstBloom.min, firstBloom.max));
  const emerge = bell(rng, emergence[0], emergence[1]);
  // How many years the plant lives. An annual: 1. A biennial: until its first bloom. A short-lived
  // perennial: life_years in the look file, which names its source. Any other plant has no limit here.
  const life = [val(plant.lifespan)].flat(), annual = String(life) === 'annual';
  const lifeYears = annual ? 1 : life.includes('biennial') && !life.includes('perennial') ? firstBloomYear
    : S.life_years ? Math.max(firstBloomYear, Math.round(bell(rng, S.life_years.min, S.life_years.max))) : Infinity;
  return {
    from,
    winterForm,
    firstBloomYear,
    emerge,
    budStart: bloomStart - S.bud_days,
    bloomStart,
    bloomEnd: bloomStart + S.bloom_days,
    fruitEnd: Math.max(bloomStart + S.bloom_days + Math.max(20, (S.fade_days ?? 12) + 8), fruitWin[1]),
    fallStart: S.fall_start_day + shift,
    dormant: S.dormant_day + shift,
    // How long last year's dead leaves stay after this year's shoots come up. An estimate.
    oldLeafDays: S.old_leaf_days ?? 50,
    // Optional estimates. When the stems start to rise after the shoots come up (at the latest, 10
    // days before bloom), and how long the last flowers take to fade.
    stemStart: S.stem_start_days == null ? emerge + 15 : Math.min(emerge + S.stem_start_days, bloomStart - 10),
    fadeDays: S.fade_days ?? 12,
    // Optional: true for a species whose dead stems wear down through the winter (see `winter` in plantState).
    winterWear: S.winter_wear === true,
    // Optional: for a tree, whose size follows its age and not its flowering years (see `age` in plantState).
    ageLimit: S.age_limit ?? 0,
    // An annual grows from seed each year. The garden keeps one plant on each spot, as if it seeded itself there (an estimate).
    annual,
    lifeYears,
    // The caller sets this to true to let the plant die at the end of lifeYears. Otherwise it returns
    // every year, as if it seeded itself on its spot (an estimate).
    dieOff: false,
  };
}

// The plant's state on a day of the year, at an age in growing seasons (1 = its first year from seed).
// All values are 0..1 except head, which runs through these stages:
//   0 no head, 1 bud, 2 just open, 3 old bloom, 4 rays fallen, 5 dry seed head.
// In the spring after its last year (cal.dieOff), only the old stems and leaves are left (died), and then nothing: gone.
export function plantState(cal, day, ageYears) {
  if (ageYears < 1) return { ...GONE }; // a seedling before its first spring
  if (!cal.dieOff || ageYears <= cal.lifeYears) return livingState(cal, day, ageYears);
  if (ageYears > cal.lifeYears + 1 || day >= cal.emerge + cal.oldLeafDays) return { ...GONE };
  const st = livingState(cal, day, ageYears);
  if (day < cal.emerge) return st; // the dead plant still stands in its last winter
  return { ...st, blooms: false, leafGrow: 0, stemGrow: 0, head: 0, fall: 0, firstBloomYear: false, died: true };
}

// How brown the leaves are that stayed green through the winter: 0 on a living plant. In the spring after its last
// year (st.died, a key that no other state has) they are half brown at once, and dead a few days later.
export const diedBack = (st) => (st.died ? Math.min(1, 0.5 + 2.5 * st.oldDecay) : 0);

// The same keys as a living state, so that code which rounds or compares states needs no special case.
const SUMMER_END = 213; // August 1
const GONE = { gone: true, summerRest: false, blooms: false, leafGrow: 0, fall: 0, dead: 0, stemGrow: 0, head: 0, oldStems: false, oldStemCount: null, oldLeaves: false,
  oldDecay: 0, firstBloomYear: false, winterForm: 'none', winter: 0, maturity: 0, lastMaturity: 0, bloomYear: 0, oldBloomYear: 0 };

function livingState(cal, day, ageYears) {
  const blooms = ageYears >= cal.firstBloomYear;
  const t = day;
  let head = 0;
  if (blooms) {
    if (t >= cal.budStart) head = 1;
    if (t >= cal.bloomStart) head = 2 + smooth(cal.bloomStart + 7, cal.bloomEnd, t);
    if (t >= cal.bloomEnd) head = 3 + smooth(cal.bloomEnd, cal.bloomEnd + cal.fadeDays, t);
    if (t >= cal.bloomEnd + cal.fadeDays) head = 4 + smooth(cal.bloomEnd + cal.fadeDays, cal.fruitEnd, t);
  }
  // Last year's stems still stand in winter and early spring (if the species keeps them), until
  // this year's growth is well along. They never outlast the old leaves: oldDecay ends with the leaves,
  // so the stems would look fresh again.
  const oldStems = cal.winterForm === 'standing' && ageYears > cal.firstBloomYear && t < cal.emerge + Math.min(50, cal.oldLeafDays);
  // Last year's dead leaves stay for a while after this year's shoots come up, on every plant
  // older than one year (before the shoots come up, `dead` shows them). oldDecay: 0 when the
  // shoots come up, 1 when the old leaves are gone.
  const oldLeaves = ageYears > 1 && t >= cal.emerge && t < cal.emerge + cal.oldLeafDays;
  // Last year's first flowering had one stem.
  const oldStemCount = ageYears - 1 === cal.firstBloomYear ? 1 : null;
  return {
    blooms,
    // How big this year's leaves are, and how far they have turned to fall color and then died.
    leafGrow: smooth(cal.emerge, cal.emerge + 40, t),
    fall: smooth(cal.fallStart, cal.dormant, t),
    // Above the ground, some spring plants end before August and rest until the next spring.
    summerRest: cal.fallStart < SUMMER_END,
    // Dead: after dormancy, and in late winter before this year's shoots come up.
    // A plant in its first year has no old leaves before it comes up from seed.
    dead: t >= cal.dormant || (t < cal.emerge && ageYears > 1) ? 1 : 0,
    // How tall this year's flower stems are.
    stemGrow: blooms ? smooth(cal.stemStart, cal.bloomStart, t) : 0,
    head: t < cal.emerge ? 0 : head,
    oldStems,
    oldStemCount,
    oldLeaves,
    oldDecay: oldLeaves ? smooth(cal.emerge, cal.emerge + cal.oldLeafDays, t) : 0,
    firstBloomYear: blooms && ageYears === cal.firstBloomYear,
    winterForm: cal.winterForm,
    // How far the winter has gone: 0 at dormancy, 1 when the shoots come up, across New Year. It stays 0
    // unless the look file sets winter_wear, because each step rebuilds the plant.
    winter: !cal.winterWear ? 0 : t >= cal.dormant ? smooth(0, 365 - cal.dormant + cal.emerge, t - cal.dormant)
      : ageYears > 1 && t < cal.emerge + cal.oldLeafDays ? smooth(0, 365 - cal.dormant + cal.emerge, t + 365 - cal.dormant) : 0,
    // Age: young plants are smaller and have fewer leaves.
    // An annual has its full size each year.
    maturity: cal.annual ? 1 : Math.min(1, ageYears / (cal.firstBloomYear + 1)),
    lastMaturity: cal.annual ? Number(ageYears > 1) : Math.min(1, Math.max(0, ageYears - 1) / (cal.firstBloomYear + 1)),
    // Which flowering year this is: 1 for the first, 0 before it. It stops at 6, so that an old plant
    // does not rebuild each year. The old stems are from flowering year bloomYear - 1 (see oldBloomYear).
    bloomYear: cal.annual ? Number(blooms) : Math.min(6, Math.max(0, ageYears - cal.firstBloomYear + 1)),
    oldBloomYear: cal.annual ? Number(ageYears > cal.firstBloomYear) : Math.min(6, Math.max(0, ageYears - cal.firstBloomYear)),
    // The plant's age in years, up to the look file's age_limit. Absent without that limit, because an old
    // plant would then rebuild each year.
    ...(cal.ageLimit && { age: Math.min(ageYears, cal.ageLimit) }),
  };
}

// How many flower stems a clump has in a flowering year (st.bloomYear, or st.oldBloomYear for last
// year's stems). The count grows evenly from `first` to `full` over `years` flowering years.
export function stemCount(first, full, bloomYear, years = 4) {
  if (bloomYear <= 0) return 0;
  return Math.round(first + (full - first) * Math.min(1, (bloomYear - 1) / Math.max(1, years - 1)));
}
