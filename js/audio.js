/* ══════════════════════════════════════════
   audio.js — Web Audio 칩튠 BGM + 효과음 (음성 없음)
   ══════════════════════════════════════════ */
(function () {
  'use strict';

  const NOTE = {
    A2: 110.00, B2: 123.47, C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.00, Gs3: 207.65,
    A3: 220.00, B3: 246.94, C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, Gs4: 415.30,
    A4: 440.00, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00,
    C6: 1046.50, E6: 1318.51, R: 0,
  };

  const A = {
    ctx: null, master: null, musicGain: null, sfxGain: null, bgm: null,
    muted: false, unlocked: false, _noiseBuf: null, _last: {},
  };

  A.init = function () {
    if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume().catch(() => {}); return A.ctx; }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      A.ctx = new Ctx();
      A.master = A.ctx.createGain();
      A.master.gain.value = A.muted ? 0 : 0.9;
      A.master.connect(A.ctx.destination);
      A.musicGain = A.ctx.createGain();
      A.musicGain.gain.value = 0.42;
      A.musicGain.connect(A.master);
      A.sfxGain = A.ctx.createGain();
      A.sfxGain.gain.value = 0.62;
      A.sfxGain.connect(A.master);
      A.unlocked = true;
    } catch (e) { A.ctx = null; }
    return A.ctx;
  };

  A.resume = function () {
    A.init();
    if (A.ctx && A.ctx.state === 'suspended') A.ctx.resume().catch(() => {});
  };

  A.setMuted = function (m) {
    A.muted = !!m;
    if (A.master) A.master.gain.value = m ? 0 : 0.9;
  };

  function noiseBuf() {
    if (A._noiseBuf) return A._noiseBuf;
    const ctx = A.ctx, n = Math.floor(ctx.sampleRate * 0.6);
    const b = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    A._noiseBuf = b;
    return b;
  }

  /* ── BGM 시퀀서 ── */
  function parsePattern(str, type, gain, lpf) {
    return str.trim().split(/\s+/).map(n => n === 'R' || n === '~'
      ? { f: 0 }
      : { f: NOTE[n] || 0, type, gain, lpf });
  }

  function sequencer(layers, bpm, stepsPerBeat) {
    const ctx = A.ctx, dest = A.musicGain;
    const stepDur = 60 / bpm / stepsPerBeat;
    let nextTime = ctx.currentTime + 0.08;
    let step = 0, stopped = false, timer = null;

    function tick() {
      if (stopped) return;
      while (nextTime < ctx.currentTime + 0.15) {
        for (let li = 0; li < layers.length; li++) {
          const layer = layers[li];
          const note = layer.pat[step % layer.pat.length];
          if (note && note.f > 0) {
            try {
              // 드럼(짧은 사인)은 별도 처리
              if (layer.drum === 'kick') {
                const o = ctx.createOscillator(), g = ctx.createGain();
                o.type = 'sine';
                o.frequency.setValueAtTime(120, nextTime);
                o.frequency.exponentialRampToValueAtTime(42, nextTime + 0.11);
                g.gain.setValueAtTime(0.5, nextTime);
                g.gain.exponentialRampToValueAtTime(0.001, nextTime + 0.16);
                o.connect(g).connect(dest);
                o.start(nextTime); o.stop(nextTime + 0.18);
              } else if (layer.drum === 'hat') {
                const s = ctx.createBufferSource(), g = ctx.createGain(), hp = ctx.createBiquadFilter();
                s.buffer = noiseBuf();
                hp.type = 'highpass'; hp.frequency.value = 6000;
                g.gain.setValueAtTime(0.09, nextTime);
                g.gain.exponentialRampToValueAtTime(0.001, nextTime + 0.05);
                s.connect(hp).connect(g).connect(dest);
                s.start(nextTime); s.stop(nextTime + 0.06);
              } else {
                const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
                o.type = note.type || 'triangle';
                const dur = note.dur || stepDur * 0.92;
                o.frequency.setValueAtTime(note.f, nextTime);
                if (note.slide) o.frequency.exponentialRampToValueAtTime(note.slide, nextTime + dur);
                f.type = 'lowpass';
                f.frequency.setValueAtTime(note.lpf || 2600, nextTime);
                const gv = note.gain == null ? 0.12 : note.gain;
                g.gain.setValueAtTime(0.0001, nextTime);
                g.gain.exponentialRampToValueAtTime(gv, nextTime + 0.012);
                g.gain.exponentialRampToValueAtTime(0.0001, nextTime + dur);
                o.connect(f).connect(g).connect(dest);
                o.start(nextTime); o.stop(nextTime + dur + 0.02);
              }
            } catch (e) { /* ignore */ }
          }
        }
        step++;
        nextTime += stepDur;
      }
      timer = setTimeout(tick, 30);
    }
    tick();
    return { stop() { stopped = true; clearTimeout(timer); } };
  }

  // 라 단조(하모닉) — 중세 던전 분위기의 8분음표 루프
  const MEL = [
    'A4 R C5 E5 D5 C5 B4 R  A4 R C5 E5 Gs4 A4 R R',
    'E5 R D5 C5 B4 A4 Gs4 R A4 B4 C5 B4 A4 R R R',
    'C5 R E5 G5 F5 E5 D5 R C5 B4 A4 B4 C5 R R R',
    'D5 R F5 E5 D5 C5 B4 R A4 Gs4 A4 B4 A4 R R R',
  ];
  const BASS = [
    'A2 R R A2 R R E3 R A2 R R A2 R R E3 R',
    'F3 R R F3 R R C4 R F3 R R F3 R R E3 R',
    'C3 R R C3 R R G3 R C3 R R C3 R R G3 R',
    'D3 R R D3 R R A3 R E3 R R E3 R R Gs3 R',
  ];

  A.startBgm = function () {
    if (!A.ctx || A.bgm) return;
    const mel = [], bass = [], arp = [], kick = [], hat = [];
    for (let i = 0; i < MEL.length; i++) {
      mel.push({ drum: null, pat: parsePattern(MEL[i], 'triangle', 0.10, 2400) });
      bass.push({ drum: null, pat: parsePattern(BASS[i % BASS.length], 'square', 0.09, 620) });
      arp.push({ drum: null, pat: parsePattern(MEL[(i + 1) % MEL.length], 'square', 0.022, 1500) });
    }
    // 레이어마다 길이 다르게 → 반복 주기 늘리기
    kick.push({ drum: 'kick', pat: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0].map(v => ({ f: v ? 1 : 0 })) });
    hat.push({ drum: 'hat', pat: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1].map(v => ({ f: v ? 1 : 0 })) });
    const layers = [mel[0], bass[0], arp[0], kick[0], hat[0]];
    // 4마디 순환을 위해 멜로디/베이스는 하나의 시퀀서에서 phrase 단위로 교체
    A.bgm = sequencerPhrases(layers, 104, 2);
  };

  // 마디마다 멜로디·베이스 패턴을 바꾸는 변형 시퀀서
  function sequencerPhrases(layers, bpm, stepsPerBeat) {
    const ctx = A.ctx, dest = A.musicGain;
    const stepDur = 60 / bpm / stepsPerBeat;
    let nextTime = ctx.currentTime + 0.08;
    let step = 0, stopped = false, timer = null;
    const bar = 16;

    function play(note, when) {
      try {
        const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
        o.type = note.type || 'triangle';
        const dur = note.dur || stepDur * 0.9;
        o.frequency.setValueAtTime(note.f, when);
        f.type = 'lowpass';
        f.frequency.setValueAtTime(note.lpf || 2600, when);
        g.gain.setValueAtTime(0.0001, when);
        g.gain.exponentialRampToValueAtTime(note.gain, when + 0.014);
        g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
        o.connect(f).connect(g).connect(dest);
        o.start(when); o.stop(when + dur + 0.02);
      } catch (e) { /* ignore */ }
    }
    function tick() {
      if (stopped) return;
      while (nextTime < ctx.currentTime + 0.15) {
        const barIdx = Math.floor(step / bar) % MEL.length;
        const s = step % bar;
        const melNotes = parsePattern(MEL[barIdx], 'triangle', 0.105, 2500);
        const bassNotes = parsePattern(BASS[barIdx], 'square', 0.095, 640);
        const arpNotes = parsePattern(MEL[(barIdx + 2) % MEL.length], 'square', 0.022, 1500);
        if (melNotes[s] && melNotes[s].f) play(melNotes[s], nextTime);
        if (bassNotes[s] && bassNotes[s].f) play(bassNotes[s], nextTime);
        if (arpNotes[s] && arpNotes[s].f && (s % 2 === 0)) play(arpNotes[s], nextTime);
        if (s % 8 === 0 || s === 6 || s === 14) {
          try {
            const o = ctx.createOscillator(), g = ctx.createGain();
            o.type = 'sine';
            o.frequency.setValueAtTime(118, nextTime);
            o.frequency.exponentialRampToValueAtTime(44, nextTime + 0.1);
            g.gain.setValueAtTime(0.4, nextTime);
            g.gain.exponentialRampToValueAtTime(0.001, nextTime + 0.15);
            o.connect(g).connect(dest);
            o.start(nextTime); o.stop(nextTime + 0.17);
          } catch (e) { /* ignore */ }
        }
        if (s % 2 === 1) {
          try {
            const src = ctx.createBufferSource(), g = ctx.createGain(), hp = ctx.createBiquadFilter();
            src.buffer = noiseBuf();
            hp.type = 'highpass'; hp.frequency.value = 6500;
            g.gain.setValueAtTime(0.05, nextTime);
            g.gain.exponentialRampToValueAtTime(0.001, nextTime + 0.045);
            src.connect(hp).connect(g).connect(dest);
            src.start(nextTime); src.stop(nextTime + 0.05);
          } catch (e) { /* ignore */ }
        }
        step++;
        nextTime += stepDur;
      }
      timer = setTimeout(tick, 30);
    }
    tick();
    return { stop() { stopped = true; clearTimeout(timer); } };
  }

  A.stopBgm = function () {
    if (A.bgm) { try { A.bgm.stop(); } catch (e) {} A.bgm = null; }
  };

  A.isMusicOn = function () { return !!A.bgm; };

  /* ── 효과음 ── */
  function throttle(key, ms) {
    const t = performance.now();
    if (A._last[key] && t - A._last[key] < ms) return false;
    A._last[key] = t;
    return true;
  }
  function env(g, when, peak, dur) {
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(peak, when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  }
  function tone(f, type, dur, peak, when, slideTo) {
    const ctx = A.ctx; if (!ctx) return;
    const t = when || ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    fl.type = 'lowpass'; fl.frequency.value = 5000;
    env(g, t, peak, dur);
    o.connect(fl).connect(g).connect(A.sfxGain);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, peak, lpf, when) {
    const ctx = A.ctx; if (!ctx) return;
    const t = when || ctx.currentTime;
    const src = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    src.buffer = noiseBuf();
    f.type = 'lowpass'; f.frequency.setValueAtTime(lpf, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(200, lpf * 0.3), t + dur);
    env(g, t, peak, dur);
    src.connect(f).connect(g).connect(A.sfxGain);
    src.start(t); src.stop(t + dur + 0.02);
  }

  A.sfx = {
    cast() {
      if (!A.ctx || !throttle('cast', 70)) return;
      const t = A.ctx.currentTime;
      tone(760, 'sine', 0.10, 0.10, t, 320);
      noise(0.07, 0.05, 3200);
    },
    explode() {
      if (!A.ctx || !throttle('exp', 80)) return;
      noise(0.3, 0.16, 1400);
      tone(96, 'sine', 0.20, 0.14, null, 46);
    },
    crit() {
      if (!A.ctx) return;
      const t = A.ctx.currentTime;
      tone(1046, 'square', 0.07, 0.10, t);
      tone(1568, 'square', 0.10, 0.09, t + 0.05);
    },
    coin() {
      if (!A.ctx || !throttle('coin', 90)) return;
      const t = A.ctx.currentTime;
      tone(1174, 'sine', 0.055, 0.06, t);
      tone(1568, 'sine', 0.07, 0.05, t + 0.045);
    },
    upgrade() {
      if (!A.ctx || !throttle('upg', 60)) return;
      const t = A.ctx.currentTime;
      [523, 659, 784].forEach((f, i) => tone(f, 'square', 0.09, 0.09, t + i * 0.045));
    },
    boss() {
      if (!A.ctx) return;
      const t = A.ctx.currentTime;
      tone(110, 'sawtooth', 0.75, 0.13, t, 70);
      tone(55, 'square', 0.9, 0.10, t);
      noise(0.5, 0.10, 700);
      [0, 0.22, 0.44].forEach((d, i) => tone(196 - i * 20, 'sawtooth', 0.3, 0.07, t + d));
    },
    levelup() {
      if (!A.ctx) return;
      const t = A.ctx.currentTime;
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 'square', 0.12, 0.10, t + i * 0.07));
    },
    waveclear() {
      if (!A.ctx) return;
      const t = A.ctx.currentTime;
      [784, 988, 1318].forEach((f, i) => tone(f, 'triangle', 0.22, 0.09, t + i * 0.08));
    },
    click() {
      if (!A.ctx || !throttle('clk', 40)) return;
      tone(620, 'sine', 0.04, 0.07);
    },
    error() {
      if (!A.ctx) return;
      tone(150, 'square', 0.10, 0.07, null, 110);
    },
    summon() {
      if (!A.ctx) return;
      const t = A.ctx.currentTime;
      [392, 523, 659, 880, 1174].forEach((f, i) => tone(f, 'triangle', 0.16, 0.08, t + i * 0.06));
      noise(0.4, 0.07, 4000);
    },
    hurt() {
      if (!A.ctx || !throttle('hurt', 180)) return;
      noise(0.12, 0.10, 900);
      tone(120, 'square', 0.1, 0.07, null, 80);
    },
    fall() {
      if (!A.ctx) return;
      const t = A.ctx.currentTime;
      [392, 330, 262, 196].forEach((f, i) => tone(f, 'triangle', 0.26, 0.11, t + i * 0.12));
    },
  };

  window.AudioKit = A;
})();
