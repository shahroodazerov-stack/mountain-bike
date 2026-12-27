# Ridgefall roadmap

12-hour run, ends 2026-12-27 09:39 UTC. Goal: the best game we can reach, measured against Descenders.
AAA art and animation are out of reach for this team; aim for a polished indie game.

## Rules

- `main` always runs. Small pull requests. The engine thread reviews and merges.
- Before a pull request: `npm run check`, and a playtest (`tools/playtest.cjs`) with screenshots you looked at.
- Ownership: engine thread `engine/`, `src/engine.js`, build and tools. Graphics `src/render/`, `public/assets/`.
  Gameplay `src/game/`, `src/main.js`.
- New engine data goes through `src/engine.js` and is documented in its header. Ask the engine thread.
- Only CC0 or CC-BY assets, each listed in `public/assets/CREDITS.md`. Nothing copied from other games.
- Frame budget: 400 draw calls, 1M triangles, first load under 20 MB.

## Milestones

| # | Until (UTC) | Engine | Graphics | Gameplay |
|---|---|---|---|---|
| 1 Feel | 00:00 | pump, manual, drift, surface types, crash velocity for ragdoll | camera, suspension, crash ragdoll, rider animation | feedback for pump and clean landings, combo, onboarding |
| 2 Visuals | 03:00 | wooden features (ramps, bridges, wall rides) as data | real rider and bike GLB, post-processing, denser forest, terrain blending, water, cliffs | menus and HUD redesign, photo moments, replay camera |
| 3 Content | 06:00 | more biomes and track styles, branching lines, track seeds for a career | biome art: alpine, canyon, night forest | career map, session goals, unlocks, bike and rider cosmetics, ghost rider |
| 4 Ship | 09:39 | performance, determinism, bug fixing | quality presets, load time | settings and key rebinding, audio polish, bug fixing |

## Round 2 (from 23:45 UTC)

The four milestones are in. Next, the things Descenders has that we do not:

| Feature | Engine | Graphics | Gameplay |
|---|---|---|---|
| Boss jump ending each region | `boss: true` (done) | gate, banners, crowd and landing dressing at the feature with `boss` | stages 3, 6, 9, 12 use it; briefing and result call it out |
| Rain | `wet: true` (done): less grip and braking | rain, wet look, dim sky | some stages and some daily tracks are wet; rain sound |
| Perks | `setPerk('tyres'\|'armour'\|'air')` (done) | none | pick one per run at the briefing, unlocked by stars |
| Helmet camera | none | `renderer.setCamera('chase'\|'helmet')` | key and pad button to toggle, saved in settings |
| Whip | none | bike kicked sideways and back | fourth grab-style trick |

After these: bug hunting and balance. Same rules and budget.

## Round 3 onwards (from 03:00 UTC)

Done: landing help, README, smoke run of every mode, scoring exploits, gamepad-only play, sound
levels, long sessions, Tour mode (chained tracks on shared lives), more music, rider poses and
crash tumbles. In progress: three bike types (enduro, downhill, hardtail). Still open: the public web
link needs GitHub Pages switched on in the repository settings; feel, sound and frame rate have not
been judged by a person.
