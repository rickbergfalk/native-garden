// Plant positions in a rectangle, at random but at least minDist apart (Bridson's Poisson-disk
// sampling). rng is an object with next() in [0, 1). Same method as experiments/make_layout.py.
export function poissonRect(rng, w, h, minDist, tries = 30) {
  const cell = minDist / Math.SQRT2;
  const grid = new Map();
  const key = (x, y) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
  const first = [rng.next() * w, rng.next() * h];
  const points = [first], active = [first];
  grid.set(key(...first), first);
  while (active.length) {
    const i = Math.floor(rng.next() * active.length);
    const [px, py] = active[i];
    let found = false;
    for (let t = 0; t < tries && !found; t++) {
      const a = rng.next() * Math.PI * 2, r = minDist * (1 + rng.next());
      const x = px + Math.cos(a) * r, y = py + Math.sin(a) * r;
      if (x < 0 || x >= w || y < 0 || y >= h) continue;
      const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
      let ok = true;
      for (let xx = gx - 2; xx <= gx + 2 && ok; xx++) {
        for (let yy = gy - 2; yy <= gy + 2 && ok; yy++) {
          const o = grid.get(`${xx},${yy}`);
          if (o && (o[0] - x) ** 2 + (o[1] - y) ** 2 < minDist ** 2) ok = false;
        }
      }
      if (ok) { const p = [x, y]; points.push(p); active.push(p); grid.set(key(x, y), p); found = true; }
    }
    if (!found) active.splice(i, 1);
  }
  return points;
}

// Plant positions for a bed of mixed species, each with its own spacing. kinds is a list of
// { spacing } (inches). Two plants are at least the mean of their two spacings apart. The fill
// goes in rounds: in each round, each kind (in random order) places one plant at a random free
// spot. A kind stops after `tries` failed spots in a row. So each kind gets a fair turn, and the
// small kinds then fill the gaps. `fixed` is plants that already stand there ({ x, y, spacing }).
// isInside(x, y) can leave out a part of the rectangle.
// Returns [{ x, y, kind }], where kind is an index into kinds.
export function poissonMixed(rng, w, h, kinds, tries = 200, fixed = [], isInside = () => true) {
  const points = [], live = kinds.map((_, i) => i);
  const clear = (x, y, k, o, spacing) => (o.x - x) ** 2 + (o.y - y) ** 2 >= ((spacing + kinds[k].spacing) / 2) ** 2;
  const fits = (x, y, k) => isInside(x, y) && points.every((o) => clear(x, y, k, o, kinds[o.kind].spacing)) && fixed.every((o) => clear(x, y, k, o, o.spacing));
  while (live.length) {
    for (let j = live.length - 1; j > 0; j--) {
      const r = Math.floor(rng.next() * (j + 1));
      [live[j], live[r]] = [live[r], live[j]];
    }
    for (const k of [...live]) {
      let placed = false;
      for (let t = 0; t < tries && !placed; t++) {
        const x = rng.next() * w, y = rng.next() * h;
        if (fits(x, y, k)) { points.push({ x, y, kind: k }); placed = true; }
      }
      if (!placed) live.splice(live.indexOf(k), 1);
    }
  }
  return points;
}

// Free spots along one step of a brush stroke, from a to b ({ x, y }). The brush has a radius; radius 0
// gives a row on the line itself. isFree(x, y) says if a plant can stand there. It must also see the
// spots that add(x, y) placed before. random() is in [0, 1).
export function paintStroke(a, b, { radius, spacing, isFree, add, random, tries = 24 }) {
  const long = Math.hypot(b.x - a.x, b.y - a.y), steps = Math.max(1, Math.ceil(long / (radius ? spacing / 3 : spacing / 20)));
  for (let i = 0; i <= steps; i++) {
    const x = a.x + ((b.x - a.x) * i) / steps, y = a.y + ((b.y - a.y) * i) / steps;
    for (let t = radius ? tries : 1; t > 0; t--) {
      const r = radius * Math.sqrt(random()), w = random() * Math.PI * 2;
      const px = x + Math.cos(w) * r, py = y + Math.sin(w) * r;
      if (isFree(px, py)) add(px, py);
    }
  }
}
