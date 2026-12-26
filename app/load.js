// Read a file of the site. A weak connection, or a site that changes at this moment, can fail once, so it tries again.
const TRIES = 4, WAIT_MS = 400;
async function load(path, read) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(path, { cache: 'no-cache' });
      if (r.ok) return await read(r);
      if (r.status === 404 && i > 1) i = TRIES; // it is really not there
      throw new Error(`the site answered ${r.status}`);
    } catch (e) {
      if (i >= TRIES) throw new Error(`Cannot load ${path}.`, { cause: e });
      await new Promise((r) => setTimeout(r, WAIT_MS * i));
    }
  }
}
export const loadJson = (path) => load(path, (r) => r.json());
export const loadText = (path) => load(path, (r) => r.text());
