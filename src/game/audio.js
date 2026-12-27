// All sound is synthesized with WebAudio: no asset files, original music.
import { settings } from './store.js';

// One per career region; off the career the track style picks one of the first three.
// Bass: one root per bar (semitones from E2), with the chord's third (3 minor,
// 4 major). Lead and answer: two bars each of eight eighth notes, null rests.
// kick and snare: the eighths of the bar they hit. arp: the pattern under it all, 't' is the chord's third, an octave up.
const SONGS = [
  { shift: 0, bpm: 140, bass: [0, 0, 3, 5, 0, 0, 10, 7], third: [3, 3, 4, 3, 3, 3, 4, 3],
    lead: [[31, null, 27, 24, null, 26, 27, null], [29, null, 26, null, 22, 24, null, null]],
    answer: [[36, null, 34, 31, null, 29, 31, null], [34, 31, null, 29, 27, null, 24, null]],
    kick: [0, 4], snare: [2, 6], arp: [0, 7, 12, 't', 12, 7, 't', 7] },
  { shift: -2, bpm: 152, bass: [0, 0, 8, 7, 0, 0, 3, 5], third: [3, 3, 4, 3, 3, 3, 4, 3],
    lead: [[24, 24, null, 27, null, 31, 30, null], [29, null, 27, 24, null, 22, 24, null]],
    answer: [[31, null, 31, 34, null, 31, 29, 27], [24, null, null, 27, 29, null, 27, null]],
    kick: [0, 3, 4], snare: [2, 6], arp: [0, 12, 7, 12, 't', 12, 7, 12] },
  { shift: 3, bpm: 132, bass: [0, 5, 0, 7, 0, 5, 10, 7], third: [3, 3, 3, 4, 3, 3, 4, 4],
    lead: [[36, null, null, 34, 31, null, 27, null], [29, 31, null, 26, null, null, 24, null]],
    answer: [[31, null, 34, null, 36, null, null, 39], [38, null, 36, 34, null, 31, null, null]],
    kick: [0, 5], snare: [4], arp: [0, 't', 7, 12, 7, 't', 0, 7] }, // High Timber, half time
  { shift: -4, bpm: 164, wave: 'sawtooth', bass: [0, 0, 1, 0, 5, 3, 1, 7], third: [3, 3, 4, 3, 3, 4, 4, 4], // The Crown
    lead: [[24, 31, 36, 31, 25, 32, 37, null], [36, null, 34, 32, 31, null, 25, 24]],
    answer: [[37, 36, null, 32, 36, null, 31, null], [32, 31, 29, null, 25, null, 24, 24]],
    kick: [0, 2, 4, 6], snare: [2, 6], arp: [12, 0, 't', 0, 7, 0, 12, 't'] },
];
const LEVEL = 0.65; // master; the limiter behind it adds a few dB and catches pile-ups
const MUSIC = 1.6; // the tune sits under the wind and tyres without this

export function createAudio(seed = 1, night = false, wet = false, region = -1) {
  const style = (seed - 1) % 3;
  const song = SONGS[region] ?? SONGS[style];
  const saved = (k) => { try { return localStorage.getItem(`ridgefall.${k}`) === '1'; } catch { return false; } };
  const keep = (k, v) => { try { localStorage.setItem(`ridgefall.${k}`, v ? '1' : '0'); } catch { /* storage blocked: setting lasts this visit */ } };
  let ctx, master, limit, bus, music, sfx, wind, rumble, swish, skid, noiseBuf, nextNote = 0, note = 0, tap;
  let muted = saved('muted'), musicOff = saved('musicOff');
  let nextTick = 0, nextCall = 0, nextPlank = 0, fall = null, wasGrab = false; // fall: velocity while airborne

  const noise = (type, freq, gain, at = 0, out = sfx) => {
    const src = new AudioBufferSourceNode(ctx, { buffer: noiseBuf, loop: true });
    const filter = new BiquadFilterNode(ctx, { type, frequency: freq });
    const amp = new GainNode(ctx, { gain });
    src.connect(filter).connect(amp).connect(out);
    src.start(at);
    return { src, filter, amp };
  };
  const fade = (param, gain, at, len) => {
    param.setValueAtTime(gain, at);
    param.exponentialRampToValueAtTime(0.001, at + len);
  };
  // `to` bends the pitch over the length of the note
  const tone = (freq, at, len, gain, type = 'triangle', to = freq, out = sfx) => {
    const osc = new OscillatorNode(ctx, { type, frequency: freq });
    const amp = new GainNode(ctx, { gain: 0 });
    fade(amp.gain, gain, at, len);
    osc.frequency.setValueAtTime(freq, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + len);
    osc.connect(amp).connect(out);
    osc.start(at);
    osc.stop(at + len);
  };
  const burst = (freq, len, gain, type = 'lowpass', at = ctx.currentTime, out = sfx) => {
    const n = noise(type, freq, 0, at, out);
    fade(n.amp.gain, gain, at, len);
    n.src.stop(at + len);
  };

  const hz = (semi) => 82.41 * 2 ** ((semi + song.shift) / 12);

  // One eighth note of the song. Sections of 8 bars alternate between arpeggio and lead, and every
  // second lead section is the answer. Speed adds hats then a driving bass; a combo brings the lead
  // into the quiet sections, then more hats and a high pulse.
  function play(at, riding, speed, chain) {
    const bar = (note >> 3) % 8;
    const step = note % 8;
    const section = (note >> 6) % 4;
    const chorus = section % 2 === 1;
    const root = song.bass[bar];
    const n = (freq, len, gain, type, to) => tone(freq, at, len, gain, type, to, music);
    const hit = (freq, len, gain, type) => burst(freq, len, gain, type, at, music);

    if (step % 2 === 0) n(hz(root), 0.2, riding ? 0.22 : 0.1, 'sawtooth');
    const arp = song.arp[step] === 't' ? 12 + song.third[bar] : song.arp[step];
    n(hz(root + 12 + arp), 0.12, riding && !chorus ? 0.06 : 0.035, 'square');
    const lead = (section === 3 ? song.answer : song.lead)[bar % 2][step];
    if (riding && (chorus || chain >= 3) && lead !== null) n(hz(lead), 0.3, song.wave ? 0.07 : 0.12, song.wave ?? 'triangle');
    if (!riding) return;
    if (song.kick.includes(step)) n(140, 0.14, 0.6, 'sine', 40);
    if (song.snare.includes(step)) hit(1800, 0.09, 0.22, 'bandpass');
    if (bar === 7 && step >= 5) burst(1800, 0.05, 0.12, 'bandpass', at + 30 / song.bpm / 2, music); // a fill into the next section
    if (speed > 17 && step % 2 === 1) n(hz(root), 0.1, 0.14, 'sawtooth'); // flat out: the bass drives in eighths
    if (speed > 10) hit(7000, 0.03, step % 2 ? 0.12 : 0.06, 'highpass'); // hats pick up with speed
    if (chain >= 2) burst(9000, 0.02, 0.08, 'highpass', at + 30 / song.bpm / 2, music); // and double in a combo
    if (chain >= 4 && step % 2 === 1) n(hz(root + 36), 0.06, 0.05, 'square');
  }

  // birds by day, crickets on the sunset tracks, crickets and an owl at night
  function wildlife(now) {
    if (wet || now < nextCall) return; // nothing sings in the rain
    nextCall = now + 1.5 + Math.random() * 4;
    if (night && Math.random() < 0.25) {
      for (const [at, len] of [[0, 0.25], [0.45, 0.6]]) tone(390, now + at, len, 0.09, 'sine', 350);
    } else if (night || style === 2) {
      for (let i = 0; i < 6; i++) tone(4200, now + i * 0.06, 0.03, 0.03, 'sine');
      return;
    }
    const base = 2200 + Math.random() * 1800;
    for (let i = 0; i < 2 + Math.random() * 3; i++) tone(base, now + i * 0.13, 0.09, 0.05, 'sine', base * (Math.random() < 0.5 ? 1.4 : 0.75));
  }

  // the harder the bike comes down (m/s of velocity taken out), the deeper and louder
  function thud(impact) {
    const k = Math.min(Math.max((impact - 1.5) / 9, 0), 1);
    burst(180 + 200 * k, 0.12 + 0.2 * k, 0.3 + 0.9 * k);
    if (k > 0.3) tone(100, ctx.currentTime, 0.15 + 0.2 * k, 0.6 * k, 'sine', 40);
  }

  const cowbell = (at, gain) => { for (const f of [562, 845]) tone(f, at, 0.18, gain, 'square'); };

  const volume = () => {
    if (!ctx) return;
    sfx.gain.value = settings.sfx;
    music.gain.value = musicOff ? 0 : settings.music;
  };

  return {
    volume,
    // some browsers do not count a gamepad press as the gesture that may start sound
    blocked: () => ctx?.state === 'suspended',
    // the game's sound as audio tracks, for recording; none before the first user gesture
    tracks() {
      if (!ctx) return [];
      if (!tap) limit.connect((tap = ctx.createMediaStreamDestination()));
      return tap.stream.getAudioTracks();
    },
    // must be called from a user gesture at least once
    unlock() {
      if (!ctx) {
        ctx = new AudioContext();
        master = new GainNode(ctx, { gain: muted ? 0 : LEVEL });
        limit = new DynamicsCompressorNode(ctx, { threshold: -8, knee: 0, ratio: 20, attack: 0.003, release: 0.25 });
        master.connect(limit).connect(ctx.destination);
        sfx = new GainNode(ctx);
        music = new GainNode(ctx);
        bus = new GainNode(ctx, { gain: MUSIC }); // ducked by crashes; `music` is the player's volume
        sfx.connect(master);
        music.connect(bus).connect(master);
        volume();
        noiseBuf = new AudioBuffer({ length: ctx.sampleRate, sampleRate: ctx.sampleRate });
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        wind = noise('bandpass', 500, 0);
        rumble = noise('lowpass', 120, 0);
        swish = noise('highpass', 2500, 0); // blades of grass against the wheels
        skid = noise('bandpass', 1800, 0);
        if (wet) { // rain: a steady hiss on the leaves over a low patter
          noise('highpass', 3500, 0.1);
          noise('bandpass', 900, 0.12);
        }
        // no frames run in a hidden tab, so the last wind and tyre roar would drone on
        document.addEventListener('visibilitychange', () => (document.hidden ? ctx.suspend() : ctx.resume()));
      }
      ctx.resume();
    },
    toggleMute() {
      muted = !muted;
      keep('muted', muted);
      if (master) master.gain.value = muted ? 0 : LEVEL;
    },
    toggleMusic() {
      musicOff = !musicOff;
      keep('musicOff', musicOff);
      volume();
    },
    update({ speed, airborne, surface, slip = 0, vel = [0, 0, 0] }, { throttle, brake, grab }, riding, chain = 0) {
      if (!ctx) return;
      const now = ctx.currentTime;
      const v = riding ? Math.min(speed / 25, 1) : 0;
      wind.amp.gain.setTargetAtTime(v * v * (airborne ? 0.8 : 0.5), now, 0.1);
      wind.filter.frequency.setTargetAtTime(300 + 1500 * v, now, 0.1);
      // tyres: a low roar on dirt, a duller one with a hiss on grass, hollow knocks over planks
      const grass = surface === 'grass';
      rumble.amp.gain.setTargetAtTime(airborne ? 0 : v * (grass ? 1 : 0.9), now, 0.04);
      rumble.filter.frequency.setTargetAtTime(surface === 'wood' ? 220 : grass ? 320 : 120, now, 0.05);
      swish.amp.gain.setTargetAtTime(grass && !airborne ? v * 0.2 : 0, now, 0.05);
      if (riding && !airborne && surface === 'wood' && speed > 1 && now >= nextPlank) {
        tone(190, now, 0.06, 0.12 + 0.25 * v, 'triangle', 110);
        nextPlank = now + Math.max(0.06, 0.9 / speed);
      }
      const sliding = Math.min(Math.max(Math.abs(slip) - 0.08, 0) * 2, 0.4);
      const slide = !riding || airborne ? 0 : Math.max(speed > 4 ? brake * 0.3 : 0, sliding);
      skid.amp.gain.setTargetAtTime(slide, now, 0.05);

      // freewheel clicks when not pedalling
      if (riding && !throttle && speed > 1 && now >= nextTick) {
        tone(2400, now, 0.012, 0.05, 'square');
        nextTick = now + Math.max(0.035, 0.5 / speed);
      }
      if (riding && airborne && !fall) burst(900, 0.18, 0.3, 'bandpass');
      if (riding && !airborne && fall) thud(Math.hypot(fall[0] - vel[0], fall[1] - vel[1], fall[2] - vel[2]));
      const grabbing = riding && airborne && grab >= 0;
      if (grabbing && !wasGrab) tone(300, now, 0.18, 0.2, 'sine', 900);
      fall = riding && airborne ? vel : null;
      wasGrab = grabbing;

      wildlife(now);
      if (nextNote < now) nextNote = now + 0.05;
      while (nextNote < now + 0.2) {
        play(nextNote, riding, speed, chain);
        note++;
        nextNote += 60 / song.bpm / 2;
      }
    },
    // crowd: a swell of noise, whoops and cowbells. 1 is the finish line, less for trackside fans.
    cheer(level = 1) {
      if (!ctx) return;
      const now = ctx.currentTime;
      const len = 1 + 2.5 * level;
      const crowd = noise('bandpass', 1100, 0);
      crowd.amp.gain.setValueAtTime(0.001, now);
      crowd.amp.gain.exponentialRampToValueAtTime(0.7 * level, now + 0.4);
      crowd.amp.gain.exponentialRampToValueAtTime(0.001, now + len);
      crowd.src.stop(now + len);
      for (let i = 0; i < 14 * level; i++) cowbell(now + Math.random() * len * 0.7, 0.05);
      for (let i = 0; i < 6 * level; i++) tone(500 + Math.random() * 400, now + Math.random() * len * 0.6, 0.35, 0.08 * level, 'sawtooth', 1300);
    },
    // a landing only just saved
    wobble() { if (ctx) for (let i = 0; i < 4; i++) tone(i % 2 ? 190 : 140, ctx.currentTime + i * 0.07, 0.08, 0.3); },
    stunt() { if (ctx) tone(1200, ctx.currentTime, 0.18, 0.3, 'triangle', 1800); },
    pump() { if (ctx) tone(200, ctx.currentTime, 0.25, 0.35, 'sine', 600); },
    beep(high) { if (ctx) tone(high ? 880 : 440, ctx.currentTime, 0.25, 0.4); },
    // menus: a tick as the focus moves, a rising blip on a press
    ui(press) { if (ctx) tone(press ? 660 : 1500, ctx.currentTime, press ? 0.08 : 0.025, press ? 0.15 : 0.05, 'triangle', press ? 990 : 1500); },
    // a new best or a finished tour, in the song's key
    fanfare() { if (ctx) [0, 4, 7, 12, 7, 12].forEach((s, i) => tone(hz(24 + s), ctx.currentTime + i * 0.11, i === 5 ? 0.8 : 0.16, 0.22)); },
    // the tune for a landed trick; the thud comes from update()
    land(points) {
      if (!ctx) return;
      if (points > 100) [0, 4, 7, 12].forEach((s, i) => tone(hz(36 + s), ctx.currentTime + i * 0.06, 0.2, 0.2));
    },
    crash() {
      if (!ctx) return;
      // the music steps back for the hit, then returns
      bus.gain.setTargetAtTime(MUSIC * 0.25, ctx.currentTime, 0.02);
      bus.gain.setTargetAtTime(MUSIC, ctx.currentTime + 0.9, 0.5);
      burst(900, 0.8, 1.2);
      tone(90, ctx.currentTime, 0.4, 0.7, 'sine', 35); // body thud
      burst(3000, 0.3, 0.25, 'bandpass', ctx.currentTime + 0.12); // gravel skitter
    },
  };
}
