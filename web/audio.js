// Web Audio API ile sıfırdan üretilen sesler: karayolu motoru, lastik, uçak pervanesi,
// helikopter rotoru, silah, polis sireni, çarpışma, para ve görev ödülü.
const MUTE_KEY = 'openhat.muted';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = (a, b) => a + Math.random() * (b - a);

export function createAudio() {
  let ctx = null, master = null, ready = false;
  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { }

  let engGain, engFilter, oscA, oscB;              // kara aracı
  let driftGain;                                    // lastik
  let plGain, plOsc, plPulse, plPulseOsc, plWind;   // uçak
  let hlGain, hlBody, hlLfo, hlTone, hlToneGain, hlWind; // helikopter
  let sirenGain, sirenOsc;                          // polis sireni
  let noiseBuf = null, lastCrash = 0;

  const set = (p, v, t = 0.05) => p.setTargetAtTime(v, ctx.currentTime, t);
  const bq = (type, f, q) => {
    const b = ctx.createBiquadFilter();
    b.type = type; b.frequency.value = f; if (q) b.Q.value = q;
    return b;
  };
  const loopNoise = (rate = 1) => {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf; s.loop = true; s.playbackRate.value = rate;
    return s;
  };
  // osilatörü bir genlik paramına kipler (rotor vuruşu, egzoz nabzı)
  const mod = (osc, param, depth) => {
    const amt = ctx.createGain();
    amt.gain.value = depth;
    osc.connect(amt).connect(param);
  };

  function makeNoise() {
    const len = ctx.sampleRate * 2;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  // tek atımlık nota: f0'dan f1'e süpürür
  function tone(type, f0, f1, t0, dur, peak, dest) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.02, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(dest || master);
    o.start(t0); o.stop(t0 + dur + 0.03);
    return o;
  }

  function init() {
    if (ready) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.knee.value = 8; comp.ratio.value = 6;
    comp.attack.value = 0.004; comp.release.value = 0.16;
    comp.connect(ctx.destination);
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.85;
    master.connect(comp);
    makeNoise();

    /* --- kara aracı: iki testere dişi + hava gürültüsü, alçak geçiren ile şekillenir */
    engFilter = bq('lowpass', 700, 6);
    engGain = ctx.createGain(); engGain.gain.value = 0;
    engFilter.connect(engGain).connect(master);
    oscA = ctx.createOscillator(); oscA.type = 'sawtooth'; oscA.frequency.value = 60;
    oscB = ctx.createOscillator(); oscB.type = 'square'; oscB.frequency.value = 90; oscB.detune.value = 9;
    const bGain = ctx.createGain(); bGain.gain.value = 0.28;
    oscA.connect(engFilter);
    oscB.connect(bGain).connect(engFilter);
    const air = loopNoise();
    air.connect(bq('bandpass', 900, 0.8)).connect(engFilter);
    oscA.start(); oscB.start(); air.start();

    /* --- lastik: bant geçiren gürültü */
    driftGain = ctx.createGain(); driftGain.gain.value = 0;
    driftGain.connect(master);
    loopNoise(1.1).connect(bq('bandpass', 1100, 0.9)).connect(driftGain);

    /* --- uçak: pervaneli motorun egzoz nabzı + hızla artan rüzgâr */
    plGain = ctx.createGain(); plGain.gain.value = 0; plGain.connect(master);
    plPulse = ctx.createGain(); plPulse.gain.value = 0.6;
    plPulse.connect(bq('lowpass', 620, 7)).connect(plGain);
    plOsc = ctx.createOscillator(); plOsc.type = 'sawtooth'; plOsc.frequency.value = 52;
    plOsc.connect(plPulse);
    plPulseOsc = ctx.createOscillator(); plPulseOsc.type = 'square'; plPulseOsc.frequency.value = 14;
    mod(plPulseOsc, plPulse.gain, 0.38);
    plWind = ctx.createGain(); plWind.gain.value = 0;
    loopNoise(1.4).connect(bq('highpass', 900)).connect(plWind).connect(plGain);
    plOsc.start(); plPulseOsc.start();

    /* --- helikopter: ana rotorun vuruşu + türbin uğultusu */
    hlGain = ctx.createGain(); hlGain.gain.value = 0; hlGain.connect(master);
    hlBody = ctx.createGain(); hlBody.gain.value = 0.5;
    hlBody.connect(hlGain);
    hlLfo = ctx.createOscillator(); hlLfo.type = 'triangle'; hlLfo.frequency.value = 15;
    mod(hlLfo, hlBody.gain, 0.5);
    loopNoise(0.8).connect(bq('lowpass', 320, 1.3)).connect(hlBody);
    hlTone = ctx.createOscillator(); hlTone.type = 'sawtooth'; hlTone.frequency.value = 96;
    hlToneGain = ctx.createGain(); hlToneGain.gain.value = 0.11;
    hlTone.connect(bq('bandpass', 720, 5)).connect(hlToneGain).connect(hlGain);
    hlWind = ctx.createGain(); hlWind.gain.value = 0;
    loopNoise(1.2).connect(bq('bandpass', 1700, 0.7)).connect(hlWind).connect(hlGain);
    hlLfo.start(); hlTone.start();

    /* --- polis sireni */
    sirenGain = ctx.createGain(); sirenGain.gain.value = 0;
    sirenOsc = ctx.createOscillator(); sirenOsc.type = 'square'; sirenOsc.frequency.value = 720;
    sirenOsc.connect(bq('bandpass', 1400, 2.2)).connect(sirenGain).connect(master);
    sirenOsc.start();

    ready = true;
  }

  return {
    unlock() { init(); if (ctx && ctx.state === 'suspended') ctx.resume(); },

    // kara aracı: rpm 0..1, yük 0..1
    engine(rpm, load, on) {
      if (!ready) return;
      const f = 46 + rpm * 168;
      set(oscA.frequency, f, 0.06);
      set(oscB.frequency, f * 1.5, 0.06);
      set(engFilter.frequency, 380 + rpm * 1900 + load * 900, 0.08);
      set(engGain.gain, on ? 0.05 + load * 0.055 + rpm * 0.03 : 0, 0.12);
    },

    drift(amount) { if (ready) set(driftGain.gain, amount * 0.16, 0.05); },

    // uçak: gaz 0..1, hız 0..1; gaz 0 iken susar
    plane(throttle, speed01) {
      if (!ready) return;
      const t = clamp(throttle, 0, 1), v = clamp(speed01, 0, 1);
      set(plOsc.frequency, 44 + t * 46 + v * 22, 0.1);
      set(plPulseOsc.frequency, 9 + t * 22 + v * 12, 0.1);
      set(plGain.gain, t > 0.02 ? 0.1 + t * 0.16 : 0, 0.18);
      set(plWind.gain, v * 0.06, 0.2);
    },

    // helikopter: yakınlık 0..1, rotor devri 0..1
    heli(vol, rpm = 0.7) {
      if (!ready) return;
      const d = clamp(vol, 0, 1), r = clamp(rpm, 0, 1);
      set(hlLfo.frequency, 12 + r * 9, 0.25);
      set(hlTone.frequency, 74 + r * 64, 0.25);
      set(hlGain.gain, d * 0.42, 0.14);
      set(hlWind.gain, d * 0.05, 0.25);
    },

    shot(auto = false) {
      if (!ready) return;
      const now = ctx.currentTime;
      const s = loopNoise(1.6 + Math.random() * (auto ? 0.4 : 0.6));
      const g = ctx.createGain();
      s.connect(bq('highpass', auto ? 900 : 700)).connect(g).connect(master);
      g.gain.setValueAtTime(auto ? 0.26 : 0.34, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + (auto ? 0.1 : 0.13));
      s.start(now); s.stop(now + 0.16);
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(auto ? 130 : 150, now);
      o.frequency.exponentialRampToValueAtTime(48, now + 0.12);
      og.gain.setValueAtTime(0.3, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      o.connect(og).connect(master);
      o.start(now); o.stop(now + 0.18);
    },

    // çarpışma: güç 0..1, metal=true ise şasi uğultusu eklenir
    crash(power, metal = false) {
      if (!ready) return;
      const now = ctx.currentTime;
      if (now - lastCrash < 0.12) return;
      lastCrash = now;
      const p = clamp(power, 0, 1);
      const g = ctx.createGain(), f = bq('lowpass', 2400, 1);
      f.frequency.setValueAtTime(2400, now);
      f.frequency.exponentialRampToValueAtTime(160, now + 0.3);
      g.gain.setValueAtTime(Math.min(0.5, 0.12 + p * 0.4), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      const s = loopNoise(0.7 + Math.random() * 0.5);
      s.connect(f).connect(g).connect(master);
      s.start(now); s.stop(now + 0.4);
      if (metal) {
        tone('square', 1750, 1180, now, 0.22, 0.05 + p * 0.05);
        tone('square', 2450, 1620, now + 0.02, 0.16, 0.03 + p * 0.03);
      }
    },

    // polis sireni: vol 0..1, f = o anki frekans
    siren(vol, f) {
      if (!ready) return;
      set(sirenGain.gain, vol, 0.08);
      set(sirenOsc.frequency, f, 0.05);
    },

    blip(good = true) {
      if (!ready) return;
      tone(good ? 'triangle' : 'sawtooth', good ? 620 : 300, good ? 1180 : 150,
        ctx.currentTime, good ? 0.3 : 0.34, 0.2);
    },

    // para sayacı her arttığında: seri yükseldikçe tizleşir
    coin(step = 0) {
      if (!ready) return;
      const now = ctx.currentTime;
      const f = 760 * Math.pow(1.06, clamp(step, 0, 14));
      tone('triangle', f, f, now, 0.07, 0.14);
      tone('triangle', f * 1.5, f * 1.5, now + 0.07, 0.14, 0.12);
    },

    // görev ödülü: yükselen arpej + para şıngırtısı
    reward() {
      if (!ready) return;
      const now = ctx.currentTime;
      [523, 659, 784, 1046].forEach((f, i) => tone('triangle', f, f, now + i * 0.075, 0.22, 0.13));
      for (let i = 0; i < 5; i++) {
        tone('square', rnd(1500, 2600), rnd(1500, 2600), now + 0.1 + i * 0.05, 0.05, 0.035);
      }
    },

    // yakalandın / görev kaçtı
    bust() {
      if (!ready) return;
      const now = ctx.currentTime;
      tone('sawtooth', 420, 90, now, 0.5, 0.18);
      tone('square', 210, 60, now + 0.06, 0.44, 0.09);
    },

    setMuted(v) {
      muted = !!v;
      if (ready) set(master.gain, muted ? 0 : 0.85, 0.03);
      try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { }
      return muted;
    },
    toggle() { return this.setMuted(!muted); },
    get muted() { return muted; },
  };
}
