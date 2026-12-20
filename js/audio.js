// Zvok, sintetiziran z Web Audio API (brez zvočnih datotek).
const Sound = (() => {
  let ctx = null;
  let master = null;
  let enabled = false;
  let timer = null;
  let step = 0;
  let nextTime = 0;
  let noise = null;

  const BPM = 112;
  const STEP = 60 / BPM / 4; // šestnajstinke
  // A-mol: Am - F - C - G
  const CHORDS = [
    [57, 60, 64, 69],
    [53, 57, 60, 65],
    [48, 52, 55, 60],
    [55, 59, 62, 67]
  ];
  const BASS = [45, 41, 36, 43];

  const freq = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function init() {
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    // beli šum za hi-hat
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.1, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  function tone({ f, type = "square", t = ctx.currentTime, dur = 0.12, vol = 0.1, glide = null, cutoff = 4000 }) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = cutoff;
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp).connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function hat(t) {
    const s = ctx.createBufferSource();
    const hp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    s.buffer = noise;
    hp.type = "highpass";
    hp.frequency.value = 7000;
    g.gain.setValueAtTime(0.05, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    s.connect(hp).connect(g).connect(master);
    s.start(t);
  }

  // en korak sekvencerja: kick, bas, arpeggio, hi-hat
  function playStep(i, t) {
    const bar = Math.floor(i / 16) % 4;
    const s = i % 16;
    const chord = CHORDS[bar];
    if (s % 4 === 0) tone({ f: 150, glide: 40, type: "sine", t, dur: 0.25, vol: 0.5 });
    if (s % 4 === 2) hat(t);
    if (s % 2 === 0) tone({ f: freq(BASS[bar]), type: "sawtooth", t, dur: STEP * 1.8, vol: 0.09, cutoff: 600 });
    tone({ f: freq(chord[[0, 1, 2, 3, 2, 1][s % 6]] + 12), type: "square", t, dur: STEP * 0.9, vol: 0.025, cutoff: 2500 });
  }

  function schedule() {
    while (nextTime < ctx.currentTime + 0.12) {
      playStep(step++, nextTime);
      nextTime += STEP;
    }
  }

  function setEnabled(on) {
    init();
    enabled = on;
    ctx.resume();
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.linearRampToValueAtTime(on ? 0.6 : 0, ctx.currentTime + 0.2);
    if (on && !timer) {
      nextTime = ctx.currentTime + 0.05;
      timer = setInterval(schedule, 25);
    } else if (!on && timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function fx(fn) {
    if (enabled && ctx) fn();
  }

  return {
    toggle() { setEnabled(!enabled); return enabled; },
    step: () => fx(() => tone({ f: 1320, type: "triangle", dur: 0.04, vol: 0.05 })),
    bump: () => fx(() => tone({ f: 110, type: "sawtooth", dur: 0.12, vol: 0.12, cutoff: 500 })),
    scan: () => fx(() => tone({ f: 200, glide: 1600, type: "sine", dur: 0.9, vol: 0.12 })),
    win: () => fx(() => {
      [69, 72, 76, 81, 84].forEach((m, i) =>
        tone({ f: freq(m), type: "square", t: ctx.currentTime + i * 0.09, dur: 0.35, vol: 0.07 }));
    })
  };
})();
