# Ridgefall

A downhill mountain bike game in the browser: three.js on a custom C++ physics and terrain core
compiled to WebAssembly. Ride down, throw tricks, keep the combo alive.

Public page, once GitHub Pages is switched on (Settings, Pages, source "GitHub Actions"):
https://shahroodazerov-stack.github.io/mountain-bike/

```sh
npm i && npm run dev   # play locally at http://localhost:5173
```

## How to play

Pedal and tuck for speed, brake before tight corners. Hop off a lip, then flip, spin, grab or whip
in the air and let go before you land. A straight landing pays extra; tap hop just before touchdown
to pump for speed. Tricks landed one after another multiply into a combo, a manual keeps it open and
a crash loses it. Cleared gaps, shortcuts, wooden walls and close passes by trees pay extra points.

## Controls

Keyboard keys can be rebound under Settings. The gamepad layout is fixed.

| Action | Keys | Gamepad |
|---|---|---|
| Pedal / brake | W / S | RT / LT |
| Steer, spin in the air | A D | Left stick |
| Tuck (front flip) / manual (backflip) | ↑ / ↓ | Left stick forward / back |
| Hop, pump at touchdown | Space | A |
| Tabletop, No-Footer, No-Hander, Whip | J K L I | X, Y, B, RB |
| Superman, X-up | U, O | Right stick up, down |
| Chase or helmet camera | C | LB |
| Respawn (counts as a crash) / restart run | R / Backspace | Back / hold Back |
| Pause | Esc or P | Start |
| Mute all / music | M / N | none |

Touch screens get on-screen buttons.

## Modes

The main menu has **Drop in** (the last career stage), **Career**, **Tour** and **More tracks** (weekly challenge,
daily track, free ride, practice track).

- **Career**: twelve stages in four regions. Each has three goals worth a star; stars open the next
  region, perks (grip, armour, air control; one per run) and paint. Gold, silver and bronze medals
  are for time. Some stages limit lives, ride at night or in the rain, or end on a boss jump.
- **Ending and hard mode**: finishing The Ridgefall shows a finale and unlocks the Champion jersey
  and hard mode (a switch on the Career screen): lives are limited on every stage and medal times are 5%
  tighter.
- **Tour**: five generated legs on one pool of five lives, the last ending on a boss jump. Before each leg
  you pick a calm or a risky track: night, rain, steep and long multiply the leg's score (×2 on the boss
  leg). Clearing a leg gives a life back, a risky one two, and at camp you take a perk for the next leg or
  one more life. Riding a leg again (restart, quit, reload) costs a life, so there is no free retry. Tour
  legs count toward your lifetime records and achievements, not toward stars, medals or ghosts. Your best
  tour is kept.
- **Weekly challenge**: a 3 km track with a boss jump, five lives and three goals, new each Monday (UTC), some
  weeks at night or in the rain. Best score, top times and ghost are kept per week; the result can be copied.
- **Daily track**: a new track each UTC day, with a day streak and a result you can copy and share.
- **Free ride**: pick a track number, style and length. The same three always make the same track, so the
  link can be shared.
- **Practice track**: six short lessons (grabs, whip, pumps, spins, flips, wall rides).

## Around a run

- **Results**: score, medal, goals, crew progress and anything unlocked, including a new reputation rank
  (from your best career scores). A finish that opens a new stage offers it first. Replay with several
  cameras, save a video clip, and race your ghost next time. Photo mode is in the pause menu.
- **Loadout** (from a stage's briefing, the tour screen or Rider): bike, perk and crew.
- **Bikes**: enduro (all-round), downhill (faster and planted, slower to spin) and hardtail (lively, rougher
  landings). Each bike has its own top times, and medal times follow the bike: 3% quicker on the downhill,
  1.5% slower on the hardtail. Stars, best scores and ghosts are shared.
- **Crews**: ride for Skylarks (flips, spins and grabs pay 10% more), Longline (combos stay open a second
  longer) or Ironroot (a crash still banks half your combo). Each has a goal that counts over its runs and
  unlocks a jersey, then a frame colour.
- **Rider**: lifetime records, eighteen achievements, jersey and frame colours.
- **Music**: made in the browser, a different tune in each region. Going flat out adds a driving bass, and a
  combo brings in the lead and more drums.

URLs load a mode directly: `?stage=1` to `?stage=12`, `?stage=daily`, `?stage=weekly`, `?stage=practice`,
`?free=SEED.STYLE.LENGTH` (style 0 to 2, length 1200, 2000 or 3000).

## Settings

Music and effects volume, mph, riding hints, landing help, large text, camera shake, controller
rumble, low graphics, key bindings, fullscreen and credits.

**Landing help** makes the bike level itself and forgive rougher landings. Stars, score and the
ending still count; medals and top times do not.

Progress and settings are stored in the browser (`localStorage`). There is no account or server, so clearing
site data starts over. A damaged entry is ignored.

## Working on it

```sh
npm run check          # engine self-check, unit tests, build
npm run playtest       # one full run by autopilot; needs `npm run dev -- --port 5198` and Playwright
npm run smoke          # a full run in every mode, then pause, restart, replay and the rest; same needs
sh engine/build.sh     # rebuild the WASM (LLVM clang + wasm-ld), only if engine/engine.cpp changed
```

Code: `engine/` (C++ core), `src/engine.js` (its JavaScript API), `src/render/` (graphics),
`src/game/` and `src/main.js` (rules, menus, input, sound). Assets and their licences are listed in
`public/assets/CREDITS.md`. All sound is synthesised in code.
