// One biome per track style (engine.style 0..2), matching the career's Larch Run, Slate Gully, Ember Ridge.
// Colours are linear RGB multipliers on the shared textures and models.
export const BIOMES = [
  { // larch valley: green, gold larches, flowers
    grassLo: [0.38, 0.68, 0.27], grassHi: [0.82, 0.88, 0.45], dirt: [0.78, 0.68, 0.6], rock: [1, 1, 1], snow: 0,
    forest: 1, treeTall: 1, needle: [1, 1, 1], gold: 0.1, tufts: 1, tuft: [1, 1, 1], flowers: true, plants: 1, leaf: [1, 1, 1],
    cragEvery: 36, crag: [1, 1, 1], stone: [1, 1, 1], dust: 0x9a7b5c, birch: 0.16,
    air: { count: 250, colour: 0xffe9b0, size: 0.03, fall: 0.15 }, // pollen
  },
  { // slate gully: cold grey stone, snow lying off the trail
    grassLo: [0.42, 0.55, 0.45], grassHi: [0.7, 0.7, 0.62], dirt: [0.56, 0.54, 0.54], rock: [0.72, 0.78, 0.88], snow: 1,
    forest: 0.7, treeTall: 1, needle: [0.65, 0.8, 0.95], gold: 0, tufts: 0.3, tuft: [0.8, 0.8, 0.75], flowers: false, plants: 0, leaf: [1, 1, 1], // no leafy bushes in the snow
    cragEvery: 18, crag: [0.75, 0.82, 0.95], stone: [1.1, 1.2, 1.38], dust: 0x8d8780, birch: 0,
    air: { count: 2600, colour: 0xffffff, size: 0.065, fall: 1.3 }, // snowfall
  },
  { // ember ridge: red canyon, dry grass, few trees, many crags
    grassLo: [1.25, 0.68, 0.36], grassHi: [1.6, 1.05, 0.55], dirt: [1.0, 0.56, 0.38], rock: [1.5, 0.72, 0.46], snow: 0,
    forest: 0.2, treeTall: 0.65, needle: [1.0, 0.85, 0.55], gold: 0.05, tufts: 0.3, tuft: [1.7, 1.1, 0.55], flowers: false, plants: 0.15, leaf: [1.5, 1.0, 0.55],
    cragEvery: 16, crag: [1.5, 0.78, 0.52], stone: [1.0, 0.85, 0.72], dust: 0xa8603c, birch: 0,
    air: { count: 500, colour: 0xffc08a, size: 0.03, fall: -0.1 }, // drifting grit
  },
];

export const biomeOf = (engine) => BIOMES[engine.style] ?? BIOMES[0];
