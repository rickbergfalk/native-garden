// The states of the USA: where a garden is, and which plants are native there. Pure functions, no page.
// [code, name, latitude, longitude, hours from UTC in winter, summer time]. The position is about the middle
// of the state, rounded, and only sets the path of the sun. A state with two time zones has the larger one here.
export const STATES = [
  ['AL', 'Alabama', 33, -87, -6, 1], ['AK', 'Alaska', 64, -152, -9, 1], ['AZ', 'Arizona', 34, -112, -7, 0], ['AR', 'Arkansas', 35, -92, -6, 1],
  ['CA', 'California', 37, -120, -8, 1], ['CO', 'Colorado', 39, -105.5, -7, 1], ['CT', 'Connecticut', 41.6, -72.7, -5, 1], ['DE', 'Delaware', 39, -75.5, -5, 1],
  ['DC', 'District of Columbia', 38.9, -77, -5, 1], ['FL', 'Florida', 28, -82, -5, 1], ['GA', 'Georgia', 33, -83.5, -5, 1], ['HI', 'Hawaii', 20.5, -157, -10, 0],
  ['ID', 'Idaho', 44, -114.5, -7, 1], ['IL', 'Illinois', 40, -89, -6, 1], ['IN', 'Indiana', 40, -86, -5, 1], ['IA', 'Iowa', 42, -93.5, -6, 1],
  ['KS', 'Kansas', 38.5, -98.5, -6, 1], ['KY', 'Kentucky', 37.5, -85.5, -5, 1], ['LA', 'Louisiana', 31, -92, -6, 1], ['ME', 'Maine', 45.5, -69, -5, 1],
  ['MD', 'Maryland', 39, -76.7, -5, 1], ['MA', 'Massachusetts', 42.3, -72, -5, 1], ['MI', 'Michigan', 44.3, -85, -5, 1], ['MN', 'Minnesota', 46, -94.5, -6, 1],
  ['MS', 'Mississippi', 32.7, -89.7, -6, 1], ['MO', 'Missouri', 38.5, -92.5, -6, 1], ['MT', 'Montana', 47, -109.5, -7, 1], ['NE', 'Nebraska', 41.5, -99.8, -6, 1],
  ['NV', 'Nevada', 39, -117, -8, 1], ['NH', 'New Hampshire', 43.7, -71.6, -5, 1], ['NJ', 'New Jersey', 40.2, -74.7, -5, 1], ['NM', 'New Mexico', 34.4, -106, -7, 1],
  ['NY', 'New York', 43, -75.5, -5, 1], ['NC', 'North Carolina', 35.5, -79.4, -5, 1], ['ND', 'North Dakota', 47.5, -100.5, -6, 1], ['OH', 'Ohio', 40.3, -82.8, -5, 1],
  ['OK', 'Oklahoma', 35.5, -97.5, -6, 1], ['OR', 'Oregon', 44, -120.5, -8, 1], ['PA', 'Pennsylvania', 41, -77.8, -5, 1], ['RI', 'Rhode Island', 41.6, -71.5, -5, 1],
  ['SC', 'South Carolina', 34, -81, -5, 1], ['SD', 'South Dakota', 44.4, -100.2, -6, 1], ['TN', 'Tennessee', 35.8, -86.3, -6, 1], ['TX', 'Texas', 31.5, -99.3, -6, 1],
  ['UT', 'Utah', 39.3, -111.7, -7, 1], ['VT', 'Vermont', 44, -72.7, -5, 1], ['VA', 'Virginia', 37.5, -78.8, -5, 1], ['WA', 'Washington', 47.4, -120.4, -8, 1],
  ['WV', 'West Virginia', 38.6, -80.6, -5, 1], ['WI', 'Wisconsin', 44.6, -89.7, -6, 1], ['WY', 'Wyoming', 43, -107.5, -7, 1],
];
const find = (code) => STATES.find(([c]) => c === code);
export const isState = (code) => !!find(code);
export const stateName = (code) => find(code)?.[1] ?? '';

// Where the sun stands, in the form of a place's `location` (see app/yards/).
export function sunAt(code) {
  const [, name, lat, lon, std_offset_h, dst] = find(code);
  return { lat, lon, std_offset_h, dst: !!dst, note: `The sun is that of the middle of ${name}.` };
}

// 'native', 'introduced' (it grows there, but people brought it), 'no' (not listed for that state), or null (no source).
// A state's own checklist wins over the world checklist.
export function statusIn(plant, code) {
  const own = plant.state_native?.[code], has = (f) => f?.value?.includes(code);
  if (own?.value === true) return 'native';
  if (!own && !plant.native_states) return null;
  if (!own && has(plant.native_states)) return 'native';
  return has(plant.introduced_states) ? 'introduced' : 'no';
}

// The state that this browser remembers ('' = none), and whether the plant lists show only its native plants.
const KEY = 'plant-state';
export function loadState(storage, query) {
  let saved = {};
  try { saved = JSON.parse(storage?.getItem(KEY)) || {}; } catch { /* an unreadable value counts as none */ }
  return { state: [query?.get('state'), saved.state].find(isState) ?? '', nativeOnly: saved.nativeOnly !== false };
}
export function saveState(storage, { state, nativeOnly }) {
  try { storage.setItem(KEY, JSON.stringify({ state, nativeOnly })); } catch { /* the choice still holds for this page */ }
}

// The options of a list of states. none: the text for no state.
export const stateOptions = (none, text = (code, name) => name) => [['', none], ...STATES.map(([code, name]) => [code, text(code, name)])];
