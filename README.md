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
| Respawn (costs a life) / restart run | R / Backspace | Back / hold Back |
| Pause | Esc or P | Start |
| Mute all / music | M / N | none |

Touch screens get on-screen buttons.

## Modes

- **Career**: twelve stages in four regions. Each has three goals worth a star; stars open the next
  region, perks (grip, armour, air control; one per run) and paint. Gold, silver and bronze medals
  are for time. Some stages limit lives, ride at night or in the rain, or end on a boss jump.
- **Ending and hard mode**: finishing The Ridgefall shows a finale and unlocks the Champion jersey
  and hard mode (a switch on the Career screen): fewer lives, medal times 5% faster.
- **Tour**: five generated legs on one pool of five lives, ending on a boss jump. Each leg offers a calm and a
  risky track (night, rain, steep or long pay more, and two of them give a life back), with a perk or a life
  between legs. Riding a leg again costs a life. Your best tour is kept.
- **Daily track**: a new track each UTC day, with a day streak and a result you can copy and share.
- **Free ride**: pick a track number, style and length. The same three always make the same track, so the
  link can be shared.
- **Practice track**: six short lessons (grabs, whip, pumps, spins, flips, wall rides).
- **After a run**: replay with several cameras, save it as a video clip, race your ghost next time.
  Photo mode is in the pause menu.
- **Rider**: lifetime records, fifteen achievements, jersey and frame colours.

URLs load a mode directly: `?stage=1` to `?stage=12`, `?stage=daily`, `?stage=practice`,
`?free=SEED.STYLE.LENGTH` (style 0 to 2, length 1200, 2000 or 3000).

## Settings

Music and effects volume, mph, riding hints, landing help, large text, camera shake, controller
rumble, low graphics, key bindings, fullscreen and credits.

**Landing help** makes the bike level itself and forgive rougher landings. Stars, score and the
ending still count; medals and top times do not.

Progress and settings are stored in the browser (`localStorage`). There is no account or server.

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
