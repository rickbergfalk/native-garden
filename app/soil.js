// The ground of a bed: its soil type and its moisture, and how well a plant does there. Pure functions, no page.
// Both are optional in a bed. When the bed or the plant's data file does not say, nothing changes for the plant.
export const SOILS = { sand: 'Sand', loam: 'Loam', clay: 'Clay', rocky: 'Rocky' };
export const MOISTURES = { dry: 'Dry', medium: 'Medium', wet: 'Wet' };
const STEPS = Object.keys(MOISTURES);
const value = (fact) => fact?.value ?? null;

// Which facts of a plant do not agree with the ground: [] when it suits, or 'soil' and 'moisture'.
export function unsuited(plant, ground) {
  return ['moisture', 'soil'].filter((k) => ground?.[k] && value(plant[k]) && !value(plant[k]).includes(ground[k]));
}

// The ground in words: 'wet clay', 'dry soil', 'sand'. Empty when the bed says nothing.
export function groundText({ soil, moisture }) {
  return soil || moisture ? [moisture, soil === 'rocky' || !soil ? `${soil ?? ''} soil`.trim() : soil].filter(Boolean).join(' ') : '';
}

// How well a plant grows there (0..1). The numbers are estimates. Moisture counts more than the soil type: one step
// away, a plant is weak. Two steps away (a plant of wet ground in a dry bed), it dies.
const ONE_STEP = 0.35, OTHER_SOIL = 0.65;
export function soilFit(plant, ground) {
  const wrong = unsuited(plant, ground);
  let fit = wrong.includes('soil') ? OTHER_SOIL : 1;
  if (wrong.includes('moisture')) fit *= Math.min(...value(plant.moisture).map((m) => Math.abs(STEPS.indexOf(m) - STEPS.indexOf(ground.moisture)))) === 1 ? ONE_STEP : 0;
  return fit;
}
