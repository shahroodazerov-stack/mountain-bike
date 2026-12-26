// All sound is synthesized with WebAudio: no asset files, original music.
export function createAudio() {
  let ctx, master, wind, rumble, noiseBuf, nextNote = 0, note = 0, muted = false;

  const noise = (type, freq, gain) => {
    const src = new AudioBufferSourceNode(ctx, { buffer: noiseBuf, loop: true });
    const filter = new BiquadFilterNode(ctx, { type, frequency: freq });
    const amp = new GainNode(ctx, { gain });
    src.connect(filter).connect(amp).connect(master);
    src.start();
    return { src, filter, amp };
  };
  const tone = (freq, at, len, gain, type = 'triangle') => {
    const osc = new OscillatorNode(ctx, { type, frequency: freq });
    const amp = new GainNode(ctx, { gain: 0 });
    amp.gain.setValueAtTime(gain, at);
    amp.gain.exponentialRampToValueAtTime(0.001, at + len);
    osc.connect(amp).connect(master);
    osc.start(at);
    osc.stop(at + len);
  };
  const burst = (freq, len, gain) => {
    const n = noise('lowpass', freq, gain);
    n.amp.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + len);
    n.src.stop(ctx.currentTime + len);
  };

  // 8-bar riff in E minor, semitones from E2
  const BASS = [0, 0, 3, 5, 0, 0, 10, 7];
  const ARP = [12, 19, 24, 27, 24, 19, 22, 19];
  const hz = (semi) => 82.41 * 2 ** (semi / 12);

  return {
    // must be called from a user gesture at least once
    unlock() {
      if (!ctx) {
        ctx = new AudioContext();
        master = new GainNode(ctx, { gain: muted ? 0 : 0.5 });
        master.connect(ctx.destination);
        noiseBuf = new AudioBuffer({ length: ctx.sampleRate, sampleRate: ctx.sampleRate });
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        wind = noise('bandpass', 500, 0);
        rumble = noise('lowpass', 120, 0);
      }
      ctx.resume();
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
    },
    update(speed, airborne, riding) {
      if (!ctx) return;
      const v = riding ? Math.min(speed / 25, 1) : 0;
      wind.amp.gain.setTargetAtTime(v * v * 0.5, ctx.currentTime, 0.1);
      wind.filter.frequency.setTargetAtTime(300 + 1500 * v, ctx.currentTime, 0.1);
      rumble.amp.gain.setTargetAtTime(airborne ? 0 : v * 0.9, ctx.currentTime, 0.04);
      if (nextNote < ctx.currentTime) nextNote = ctx.currentTime + 0.05;
      while (nextNote < ctx.currentTime + 0.2) {
        const bar = (note >> 3) % 8;
        if (note % 2 === 0) tone(hz(BASS[bar]), nextNote, 0.2, riding ? 0.22 : 0.12, 'sawtooth');
        tone(hz(BASS[bar] + ARP[note % 8]), nextNote, 0.12, riding ? 0.06 : 0.04, 'square');
        note++;
        nextNote += 60 / 140 / 2;
      }
    },
    beep(high) { if (ctx) tone(high ? 880 : 440, ctx.currentTime, 0.25, 0.4); },
    land(points) {
      if (!ctx) return;
      burst(300, 0.25, 0.8);
      if (points > 100) [0, 4, 7, 12].forEach((s, i) => tone(hz(36 + s), ctx.currentTime + i * 0.06, 0.2, 0.2));
    },
    crash() { if (ctx) burst(900, 0.8, 1.2); },
  };
}
