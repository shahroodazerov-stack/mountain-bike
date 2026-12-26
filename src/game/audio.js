// All sound is synthesized with WebAudio: no asset files, original music.
import { settings } from './store.js';

// per track style: [semitone shift, bpm, 8-bar bass line]
const SONGS = [
  [0, 140, [0, 0, 3, 5, 0, 0, 10, 7]],
  [-2, 152, [0, 0, 8, 7, 0, 0, 3, 5]],
  [3, 132, [0, 5, 0, 7, 0, 5, 10, 7]],
];

export function createAudio(seed = 1) {
  const [SHIFT, BPM, BASS] = SONGS[(seed - 1) % SONGS.length];
  const saved = (k) => { try { return localStorage.getItem(`ridgefall.${k}`) === '1'; } catch { return false; } };
  const keep = (k, v) => { try { localStorage.setItem(`ridgefall.${k}`, v ? '1' : '0'); } catch { /* storage blocked: setting lasts this visit */ } };
  let ctx, master, music, sfx, wind, rumble, skid, noiseBuf, nextNote = 0, note = 0;
  let muted = saved('muted'), musicOff = saved('musicOff');
  let nextTick = 0, wasAir = false, wasGrab = false;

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

  const ARP = [12, 19, 24, 27, 24, 19, 22, 19];
  const hz = (semi) => 82.41 * 2 ** ((semi + SHIFT) / 12);

  const volume = () => {
    if (!ctx) return;
    sfx.gain.value = settings.sfx;
    music.gain.value = musicOff ? 0 : settings.music;
  };

  return {
    volume,
    // must be called from a user gesture at least once
    unlock() {
      if (!ctx) {
        ctx = new AudioContext();
        master = new GainNode(ctx, { gain: muted ? 0 : 0.5 });
        master.connect(ctx.destination);
        sfx = new GainNode(ctx);
        music = new GainNode(ctx);
        sfx.connect(master);
        music.connect(master);
        volume();
        noiseBuf = new AudioBuffer({ length: ctx.sampleRate, sampleRate: ctx.sampleRate });
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        wind = noise('bandpass', 500, 0);
        rumble = noise('lowpass', 120, 0);
        skid = noise('bandpass', 1800, 0);
      }
      ctx.resume();
    },
    toggleMute() {
      muted = !muted;
      keep('muted', muted);
      if (master) master.gain.value = muted ? 0 : 0.5;
    },
    toggleMusic() {
      musicOff = !musicOff;
      keep('musicOff', musicOff);
      volume();
    },
    update({ speed, airborne, surface, slip = 0 }, { throttle, brake, grab }, riding) {
      if (!ctx) return;
      const now = ctx.currentTime;
      const v = riding ? Math.min(speed / 25, 1) : 0;
      wind.amp.gain.setTargetAtTime(v * v * (airborne ? 0.8 : 0.5), now, 0.1);
      wind.filter.frequency.setTargetAtTime(300 + 1500 * v, now, 0.1);
      const grass = surface === 'grass'; // duller, rougher roar off the trail
      rumble.amp.gain.setTargetAtTime(airborne ? 0 : v * (grass ? 1.3 : 0.9), now, 0.04);
      rumble.filter.frequency.setTargetAtTime(surface === 'wood' ? 220 : grass ? 320 : 120, now, 0.05); // planks ring higher
      const sliding = Math.min(Math.max(Math.abs(slip) - 0.08, 0) * 2, 0.4);
      const slide = !riding || airborne ? 0 : Math.max(speed > 4 ? brake * 0.3 : 0, sliding);
      skid.amp.gain.setTargetAtTime(slide, now, 0.05);

      // freewheel clicks when not pedalling
      if (riding && !throttle && speed > 1 && now >= nextTick) {
        tone(2400, now, 0.012, 0.05, 'square');
        nextTick = now + Math.max(0.035, 0.5 / speed);
      }
      if (riding && airborne && !wasAir) burst(900, 0.18, 0.3, 'bandpass');
      const grabbing = riding && airborne && grab >= 0;
      if (grabbing && !wasGrab) tone(300, now, 0.18, 0.2, 'sine', 900);
      wasAir = airborne;
      wasGrab = grabbing;

      if (nextNote < now) nextNote = now + 0.05;
      while (nextNote < now + 0.2) {
        const bar = (note >> 3) % 8;
        if (note % 2 === 0) tone(hz(BASS[bar]), nextNote, 0.2, riding ? 0.22 : 0.12, 'sawtooth', undefined, music);
        tone(hz(BASS[bar] + ARP[note % 8]), nextNote, 0.12, riding ? 0.06 : 0.04, 'square', undefined, music);
        if (riding && note % 4 === 0) tone(140, nextNote, 0.14, 0.6, 'sine', 40, music);
        if (riding && note % 4 === 2) burst(1800, 0.09, 0.2, 'bandpass', nextNote, music);
        if (riding && speed > 10) burst(7000, 0.03, note % 2 ? 0.12 : 0.06, 'highpass', nextNote, music);
        note++;
        nextNote += 60 / BPM / 2;
      }
    },
    pump() { if (ctx) tone(200, ctx.currentTime, 0.25, 0.35, 'sine', 600); },
    beep(high) { if (ctx) tone(high ? 880 : 440, ctx.currentTime, 0.25, 0.4); },
    land(points) {
      if (!ctx) return;
      burst(300, 0.25, 0.8);
      if (points > 100) [0, 4, 7, 12].forEach((s, i) => tone(hz(36 + s), ctx.currentTime + i * 0.06, 0.2, 0.2));
    },
    crash() { if (ctx) burst(900, 0.8, 1.2); },
  };
}
