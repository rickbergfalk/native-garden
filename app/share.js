// A link that holds a whole garden: its beds and plants, as short text after the # of the address. A browser does
// not send that part to the web server, so nobody stores the garden. No three.js and no page, so node can test it.
const BIG = 2e6; // no real garden is this long, so a longer text is refused before it fills the memory
const VERSION = 1;
const h = (ft) => Math.round(ft * 100);
const steps = (list) => list.map((v, i) => v - (i ? list[i - 1] : 0));

// What a bed is made of: mulch (1 or 0), soil and moisture. Empty for a bed that says nothing, so its link stays short.
const ground = (b) => (b.soil || b.moisture ? [b.cover ? 1 : 0, b.soil || 0, b.moisture || 0] : b.cover ? [1] : []);

// The same facts side by side in lists, because like values next to each other compress well.
// The order of the plants stays, because the plants that come up over the years depend on it (growth.js).
function flat(g) {
  const kinds = [...new Set(g.plants.map((p) => p.plant))], of = (f) => g.plants.map(f);
  return [VERSION, g.name, g.place, g.state || '', g.note || '',
    g.beds.map((b) => [b.name, h(b.x0_ft), h(b.x1_ft), h(b.z0_ft), h(b.z1_ft), ...(b.points ? [b.points.map(([x, z, round]) => (round ? [h(x), h(z), 1] : [h(x), h(z)]))] : ground(b).length ? [0] : []), ...ground(b)]),
    kinds, of((p) => kinds.indexOf(p.plant)), of((p) => h(p.x_ft)), of((p) => h(p.z_ft)), steps(of((p) => p.seed)), of((p) => Math.round(p.yaw_deg || 0)),
    ...(g.things?.length ? [g.north_deg || 0, g.things] : g.north_deg ? [g.north_deg] : [])];
}

function full([version, name, place, state, note, beds, kinds, kind, x, z, seeds, yaw, north, things]) {
  if (version !== VERSION) throw new Error('newer');
  let seed = 0;
  return { format: 1, name: String(name).slice(0, 80), place, ...(state ? { state } : {}), ...(note ? { note } : {}), ...(north ? { north_deg: north } : {}),
    beds: beds.map(([n, x0, x1, z0, z1, points, mulch, soil, moisture]) => ({ name: n, x0_ft: x0 / 100, x1_ft: x1 / 100, z0_ft: z0 / 100, z1_ft: z1 / 100, ...(mulch ? { cover: 'mulch' } : {}), ...(soil ? { soil } : {}), ...(moisture ? { moisture } : {}), ...(points ? { points: points.map(([px, pz, round]) => (round ? [px / 100, pz / 100, 1] : [px / 100, pz / 100])) } : {}) })), ...(things ? { things } : {}),
    plants: kind.map((k, i) => ({ plant: kinds[k], x_ft: x[i] / 100, z_ft: z[i] / 100, seed: (seed += seeds[i]), yaw_deg: yaw[i] })) };
}

async function through(bytes, stream) {
  const parts = [], reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  let n = 0;
  for (let r; !(r = await reader.read()).done;) {
    n += r.value.length;
    if (n > BIG) { reader.cancel().catch(() => {}); throw new Error('too long'); }
    parts.push(r.value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

export async function pack(g) {
  const bytes = await through(new TextEncoder().encode(JSON.stringify(flat(g))), new CompressionStream('deflate-raw'));
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

// The garden in a link's text. The caller checks it with parseGarden, like a file from another person.
export async function unpack(text) {
  try {
    const bytes = Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    return full(JSON.parse(new TextDecoder().decode(await through(bytes, new DecompressionStream('deflate-raw')))));
  } catch (e) {
    throw new Error(e.message === 'newer' ? 'This link comes from a newer version of this page. Load the page again.' : 'This link does not hold a whole garden. Maybe a part of the link is missing.');
  }
}

export const sharedIn = (hash) => (hash.startsWith('#g=') ? hash.slice(3) : null);

// Sends a link to the garden: with the phone's own share window, or else as a copy in the clipboard.
// Returns what to tell the user: a text, or a field with the link to copy by hand.
export async function shareGarden(g, onPhone) {
  let url;
  try { url = `${location.origin}${location.pathname}#g=${await pack(g)}`; } catch { return 'This browser is too old to make a link. Use "Export" in "My gardens".'; }
  if (onPhone && navigator.share) {
    try { await navigator.share({ title: g.name, url }); return ''; } catch (e) { if (e.name === 'AbortError') return ''; }
  }
  try {
    await navigator.clipboard.writeText(url);
    return `Copied a link to "${g.name}". It holds the garden as it is now: later changes need a new link.`;
  } catch {
    return Object.assign(document.createElement('input'), { value: url, readOnly: true, ariaLabel: 'Link to this garden', onfocus: (e) => e.target.select() });
  }
}
