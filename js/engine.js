/* ══════════════════════════════════════════
   engine.js — 2D 자동 횡이동 전투 엔진 (canvas)
   ══════════════════════════════════════════ */
(function () {
  'use strict';

  const E = {
    cv: null, ctx: null, S: null, st: null,
    W: 0, H: 0, dpr: 1,
    imgs: {}, ready: false,
    hooks: {},
    R: null,
  };

  const ASSET_LIST = [
    'assets/bg_dungeon.png', 'assets/bg_cave.png',
    'assets/mage_idle.png', 'assets/mage_cast.png',
    'assets/mon_slime.png', 'assets/mon_skeleton.png', 'assets/mon_goblin.png',
    'assets/boss_orc.png', 'assets/boss_lich.png',
  ];

  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const ease = t => 1 - Math.pow(1 - t, 3);

  /* ── 로딩 ── */
  E.load = function (cb) {
    let left = ASSET_LIST.length, done = false;
    const finish = () => { if (!done) { done = true; E.ready = true; cb && cb(); } };
    ASSET_LIST.forEach(src => {
      const im = new Image();
      im.onload = () => { if (--left <= 0) finish(); };
      im.onerror = () => { if (--left <= 0) finish(); };
      im.src = src;
      E.imgs[src] = im;
    });
    setTimeout(finish, 4000);
  };

  /* ── 실루엣 캐시(피격 화이트 플래시) ── */
  const silCache = new Map();
  function silhouette(img) {
    if (silCache.has(img)) return silCache.get(img);
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || img.width;
    c.height = img.naturalHeight || img.height;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    x.globalCompositeOperation = 'source-in';
    x.fillStyle = '#fff';
    x.fillRect(0, 0, c.width, c.height);
    silCache.set(img, c);
    return c;
  }

  /* ── 초기화 ── */
  E.init = function (canvas, state) {
    E.cv = canvas;
    E.ctx = canvas.getContext('2d', { alpha: false });
    E.S = state;
    E.refresh();
    E.resize();
    const S = state;
    E.R = {
      t: 0, camX: 0, groundY: 0, mageX: 0,
      mage: { hp: 1, mp: 0, atkT: 0, castT: 0, flash: 0, dead: false, respawnT: 0, hurtT: 0 },
      mobs: [], shots: [], fx: [], coins: [], parts: [], texts: [], rings: [],
      toSpawn: 0, spawnT: 0, waveKills: 0, need: 0,
      bossRef: null, bossActive: false,
      shake: 0, flash: 0, whiteFlash: 0,
      theme: null, bgDim: 0,
      banner: null, toastText: null,
      failedBoss: null,
      walkPhase: 0, moving: false,
      dpsAcc: 0, dpsT: 0, goldAcc: 0,
      over: false, clearT: 0, timers: [],
    };
    E.R.theme = D.themeFor(S.stage);
    E.R.mage.hp = E.st.maxHp;
    E.R.mage.mp = E.st.maxMp * 0.6;
    E.startWave(true);
  };

  E.resize = function () {
    const rect = E.cv.getBoundingClientRect();
    E.W = Math.max(240, Math.round(rect.width));
    E.H = Math.max(180, Math.round(rect.height));
    E.dpr = Math.min(window.devicePixelRatio || 1, 2);
    E.cv.width = Math.round(E.W * E.dpr);
    E.cv.height = Math.round(E.H * E.dpr);
    if (E.ctx) E.ctx.setTransform(E.dpr, 0, 0, E.dpr, 0, 0);
    if (E.R) {
      E.R.groundY = E.H * 0.87;
      E.R.mageX = E.W * 0.24;
    }
  };

  E.refresh = function () {
    if (!E.S) return;
    E.st = D.derive(E.S);
    const R = E.R;
    if (R && R.mage) {
      R.mage.hp = Math.min(R.mage.hp, E.st.maxHp);
      R.mage.mp = Math.min(R.mage.mp, E.st.maxMp);
    }
  };

  /* ── 상태 조회 ── */
  E.status = function () {
    const R = E.R; if (!R) return { hp: 1, mp: 0 };
    return {
      hp: clamp(R.mage.hp / E.st.maxHp, 0, 1),
      mp: clamp(R.mage.mp / E.st.maxMp, 0, 1),
      moving: R.moving,
      boss: R.bossActive,
      need: R.need, kills: R.waveKills,
    };
  };

  E.cooldowns = function () {
    const out = {};
    D.SKILLS.forEach(sk => {
      const s = E.S.skills[sk.id];
      const max = sk.cd * E.st.cdr;
      out[sk.id] = { cd: s.cd, max, ready: s.cd <= 0.001 };
    });
    return out;
  };

  /* ── 웨이브 ── */
  E.startWave = function (first) {
    const S = E.S, R = E.R, st = E.st;
    R.theme = D.themeFor(S.stage);
    if (S.wave >= 4) {
      R.need = 1; R.waveKills = 0; R.toSpawn = 0;
      later(first ? 0.45 : 0.75, () => { if (E.R === R) spawnBoss(); });
    } else {
      R.need = D.waveSize(S.stage, S.wave);
      R.waveKills = 0;
      R.toSpawn = R.need;
      R.spawnT = first ? 0.2 : 0.5;
    }
    R.bossActive = false;
    R.bossRef = null;
    E.hooks.wave && E.hooks.wave();
  };

  function spawnBoss() {
    const S = E.S, R = E.R;
    const id = D.bossForStage(S.stage);
    const mob = makeMob(id, true);
    R.mobs.push(mob);
    R.bossRef = mob;
    R.bossActive = true;
    R.shake = Math.max(R.shake, 7);
    R.flash = 0.55;
    R.banner = { text: D.MOBS[id].name, sub: '보스 등장', t: 0, life: 2.2 };
    AudioKit.sfx.boss();
    E.hooks.boss && E.hooks.boss(D.MOBS[id]);
  }

  function makeMob(id, isBoss) {
    const S = E.S, R = E.R, def = D.MOBS[id];
    const h = def.h * (isBoss ? 0.92 : 0.84) * (E.H / 340 * 0.35 + 0.65);
    const hp = isBoss ? D.bossHp(S.stage, def) : D.mobHp(S.stage, S.wave, def);
    const w = h * 0.55;
    return {
      def, isBoss, h, w,
      x: R.camX + E.W * (isBoss ? 0.72 : 0.92) + rnd(6, 30),
      yOff: 0,
      hp, maxHp: hp,
      atk: D.mobAtk(S.stage, def),
      atkTimer: isBoss ? 1.6 : rnd(0.8, 1.6),
      flash: 0, bob: rnd(0, TAU), slow: 0, dead: false,
      lunge: 0, hitScale: 0,
      speed: def.speed * (E.H / 340 * 0.4 + 0.6),
      gold: D.mobGold(S.stage, S.wave, def),
      exp: D.mobExp(S.stage, def),
    };
  }

  function screenX(mob) { return mob.x - E.R.camX; }

  function later(sec, fn) {
    const R = E.R;
    if (!R) return;
    R.timers.push({ t: sec, fn });
  }
  function tickTimers(dt) {
    const R = E.R;
    if (!R) return;
    for (let i = R.timers.length - 1; i >= 0; i--) {
      const tm = R.timers[i];
      tm.t -= dt;
      if (tm.t <= 0) {
        R.timers.splice(i, 1);
        try { tm.fn(); } catch (e) { console.warn(e); }
      }
    }
  }

  /* ── 데미지 ── */
  function roll(mult) {
    const st = E.st;
    const crit = Math.random() < st.crit;
    let d = st.atk * mult * rnd(0.9, 1.1);
    if (crit) d *= st.critDmg;
    return { d, crit };
  }

  function dealDamage(mob, amount, crit, opts) {
    const R = E.R;
    if (mob.dead) return;
    const dmg = Math.max(1, amount);
    mob.hp -= dmg;
    mob.flash = 0.14;
    mob.hitScale = 1;
    addText(screenX(mob) + rnd(-16, 16), R.groundY - mob.h * 0.72 - rnd(0, 16), dmg, crit, opts && opts.color);
    if (crit) {
      R.shake = Math.max(R.shake, 3.2);
      AudioKit.sfx.crit();
    }
    if (mob.hp <= 0) killMob(mob);
  }

  function killMob(mob) {
    const R = E.R, S = E.S;
    if (mob.dead) return;
    mob.dead = true;
    const sx = screenX(mob);
    // 사망 파티클
    for (let i = 0; i < (mob.isBoss ? 26 : 10); i++) {
      addPart(sx, R.groundY - mob.h * 0.5, {
        vx: rnd(-70, 70), vy: rnd(-160, -30), life: rnd(0.3, 0.8),
        color: mob.isBoss ? '#ffb45a' : '#d9c8ff', size: rnd(1.5, 3.5), grav: 260,
      });
    }
    // 코인
    const coinN = mob.isBoss ? 14 : (2 + Math.floor(Math.random() * 3));
    for (let i = 0; i < coinN; i++) {
      R.coins.push({
        x: sx + rnd(-10, 10), y: R.groundY - mob.h * 0.5,
        vx: rnd(-90, 90), vy: rnd(-230, -90), g: 640,
        t: 0, delay: rnd(0, 0.12), val: mob.gold / coinN, magnet: false, got: false,
      });
    }
    // 골드 지급
    const gold = mob.gold * E.st.goldMul;
    S.gold += gold;
    S.exp += mob.exp;
    E.hooks.exp && E.hooks.exp(mob.exp);
    E.hooks.kill && E.hooks.kill(mob.def, gold, mob.isBoss);
    if (mob.isBoss) {
      S.bosses++;
      R.shake = Math.max(R.shake, 8);
      R.whiteFlash = 0.35;
    }
    if (mob !== R.bossRef) R.waveKills++;
    checkWaveDone();
  }

  function checkWaveDone() {
    const R = E.R, S = E.S;
    if (R.mobs.some(m => !m.dead)) return;
    if (R.toSpawn > 0) return;
    if (S.wave >= 4) {
      // 보스 처치 → 스테이지 돌파
      if (R.bossActive) {
        R.bossActive = false;
        R.bossRef = null;
        S.clears++;
        S.stage++;
        S.wave = 0;
        S.waveKills = 0;
        if (S.stage > S.bestStage) S.bestStage = S.stage;
        R.banner = { text: D.themeFor(S.stage).name + ' ' + S.stage + '층', sub: '돌파 성공!', t: 0, life: 2 };
        R.whiteFlash = 0.28;
        AudioKit.sfx.waveclear();
        E.hooks.stage && E.hooks.stage(S.stage);
        later(0.95, () => { if (E.R === R) E.startWave(false); });
      }
      return;
    }
    // 일반 웨이브 완료
    if (R.waveKills >= R.need && !R.clearing) {
      R.clearing = true;
      S.wave++;
      E.hooks.wave && E.hooks.wave();
      AudioKit.sfx.waveclear();
      later(0.6, () => {
        if (E.R !== R) return;
        R.clearing = false;
        E.startWave(false);
      });
    }
  }

  /* ── 이펙트 헬퍼 ── */
  function addText(x, y, val, crit, color) {
    const R = E.R;
    if (R.texts.length > 46) R.texts.shift();
    R.texts.push({
      x, y, vy: -42, life: crit ? 0.95 : 0.72, max: crit ? 0.95 : 0.72,
      text: D.fmt(Math.round(val)), crit, color: color || (crit ? '#ffd166' : '#ffffff'),
    });
  }
  function addPart(x, y, o) {
    const R = E.R;
    if (R.parts.length > 220) return;
    R.parts.push({
      x, y, vx: o.vx || 0, vy: o.vy || 0, life: o.life || 0.5,
      max: o.life || 0.5, color: o.color || '#fff', size: o.size || 2,
      grav: o.grav == null ? 0 : o.grav, glow: o.glow, drag: o.drag || 0,
    });
  }
  function burst(x, y, color, n, spd, size) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      addPart(x, y, {
        vx: Math.cos(a) * rnd(spd * 0.4, spd), vy: Math.sin(a) * rnd(spd * 0.4, spd) - 20,
        life: rnd(0.25, 0.6), color, size: size || rnd(1.5, 3), grav: 120, glow: true,
      });
    }
  }

  /* ── 마법 시전 ── */
  E.castSkill = function (id, manual) {
    const S = E.S, R = E.R, sk = D.SKILL_BY_ID[id];
    if (!sk || !R || R.mage.dead) return false;
    const ss = S.skills[id];
    if (!ss || !ss.unlocked) return false;
    if (ss.cd > 0.0001) return false;
    if (R.mage.mp < sk.mp) return false;
    if (!R.mobs.some(m => !m.dead)) return false;

    ss.cd = sk.cd * E.st.cdr;
    R.mage.mp -= sk.mp * (1 - 0.0);
    S.casts++;
    R.mage.castT = 0.22;
    E.hooks.cast && E.hooks.cast(sk, manual);

    const targets = R.mobs.filter(m => !m.dead).sort((a, b) => screenX(a) - screenX(b));
    const target = targets[0];
    const lvlMul = 1 + 0.15 * (ss.lv - 1);
    const power = sk.dmg * lvlMul * E.st.skillMul;
    const sx = R.mageX + 22, sy = R.groundY - 62;

    if (id === 'fireball') {
      R.shots.push({
        kind: 'fire', x: sx, y: sy,
        tx: screenX(target), ty: R.groundY - target.h * 0.5,
        speed: 470, dmg: power, aoe: sk.aoe, color: sk.color, t: 0,
      });
      AudioKit.sfx.cast();
    } else if (id === 'bolt') {
      const list = targets.slice(0, sk.chains);
      let px = sx, py = sy;
      list.forEach((m, i) => {
        const tx = screenX(m), ty = R.groundY - m.h * 0.55;
        R.fx.push({ kind: 'bolt', x1: px, y1: py, x2: tx, y2: ty, t: 0, life: 0.24 + i * 0.02 });
        const r = roll(power * (i === 0 ? 1 : 0.75));
        later(0.06 + i * 0.07, () => { if (E.R === R && !m.dead) dealDamage(m, r.d, r.crit, { color: '#bfe9ff' }); });
        burst(tx, ty, '#9ad8ff', 6, 120, 2);
        px = tx; py = ty;
      });
      AudioKit.sfx.cast();
    } else if (id === 'frost') {
      R.rings.push({ x: R.mageX, y: R.groundY - 20, r: 4, max: E.W * 1.1, t: 0, life: 0.55, color: '#8fe9ff' });
      R.mobs.forEach(m => {
        if (m.dead) return;
        const r = roll(power);
        dealDamage(m, r.d, r.crit, { color: '#b8f2ff' });
        m.slow = Math.max(m.slow, sk.slowDur || 3);
      });
      R.whiteFlash = 0.12;
      AudioKit.sfx.explode();
    } else if (id === 'beam') {
      R.fx.push({ kind: 'beam', x: sx, y: sy, t: 0, life: 0.32, color: '#c89bff' });
      R.mobs.forEach(m => {
        if (m.dead) return;
        const r = roll(power);
        dealDamage(m, r.d, r.crit, { color: '#e0c6ff' });
      });
      R.shake = Math.max(R.shake, 3);
      AudioKit.sfx.cast();
    } else if (id === 'meteor') {
      const hits = sk.hits || 4;
      for (let i = 0; i < hits; i++) {
        later(i * 0.19, () => {
          if (E.R !== R) return;
          const live = R.mobs.filter(m => !m.dead);
          if (!live.length) return;
          const tgt = live[Math.floor(Math.random() * live.length)];
          const tx = screenX(tgt) + rnd(-20, 20);
          R.fx.push({ kind: 'meteor', x: tx, y: -30, ty: R.groundY - 10, t: 0, life: 0.42, color: '#ff8a3d' });
          later(0.3, () => {
            if (E.R !== R) return;
            R.fx.push({ kind: 'blast', x: tx, y: R.groundY - 12, t: 0, life: 0.3, r: 44, color: '#ffb45a' });
            burst(tx, R.groundY - 20, '#ff9a45', 12, 190, 3);
            R.mobs.forEach(m => {
              if (m.dead) return;
              if (Math.abs(screenX(m) - tx) < 60) {
                const r = roll(power);
                dealDamage(m, r.d, r.crit, { color: '#ffc48a' });
              }
            });
            R.shake = Math.max(R.shake, 4.2);
            AudioKit.sfx.explode();
          });
        });
      }
      R.banner = { text: '메테오 샤워', sub: '', t: 0, life: 0.9, small: true };
      AudioKit.sfx.cast();
    } else if (id === 'storm') {
      R.banner = { text: '마력 폭풍', sub: '', t: 0, life: 1.1, small: true };
      const hits = sk.hits || 6;
      for (let i = 0; i < hits; i++) {
        later(i * 0.12, () => {
          if (E.R !== R) return;
          R.mobs.forEach(m => {
            if (m.dead) return;
            const r = roll(power / hits * 2.2);
            dealDamage(m, r.d, r.crit, { color: '#d9b6ff' });
            const tx = screenX(m), ty = R.groundY - m.h * 0.5;
            R.fx.push({ kind: 'bolt', x1: tx + rnd(-30, 30), y1: 0, x2: tx, y2: ty, t: 0, life: 0.2, color: '#c89bff' });
            burst(tx, ty, '#b57bff', 4, 130, 2);
          });
          R.shake = Math.max(R.shake, 2.2);
        });
      }
      AudioKit.sfx.explode();
    }
    return true;
  };

  function castBasic() {
    const R = E.R;
    const live = R.mobs.filter(m => !m.dead && screenX(m) < E.W * 0.95);
    if (!live.length) return;
    const t = live.reduce((a, b) => (screenX(a) < screenX(b) ? a : b));
    const r = roll(1);
    R.shots.push({
      kind: 'arc', x: R.mageX + 20, y: R.groundY - 66,
      tx: screenX(t), ty: R.groundY - t.h * 0.55,
      speed: 560, dmg: r.d, crit: r.crit, color: '#8fd8ff', t: 0,
    });
    R.mage.castT = Math.max(R.mage.castT, 0.13);
    AudioKit.sfx.cast();
  }

  /* ── 업데이트 ── */
  E.update = function (dt) {
    const R = E.R, S = E.S, st = E.st;
    if (!R) return;
    R.t += dt;
    dt = Math.min(dt, 0.05);

    // 마법사 상태
    const mage = R.mage;
    mage.hurtT = Math.max(0, mage.hurtT - dt);
    mage.flash = Math.max(0, mage.flash - dt);
    mage.castT = Math.max(0, mage.castT - dt);

    if (mage.dead) {
      mage.respawnT -= dt;
      if (mage.respawnT <= 0) revive();
      R.shake *= 0.9;
      tickEffects(dt);
      tickTimers(dt);
      return;
    }

    // 체력·마력 회복
    mage.hp = Math.min(st.maxHp, mage.hp + st.maxHp * 0.018 * dt);
    mage.mp = Math.min(st.maxMp, mage.mp + st.mpRegen * dt);

    // 쿨다운
    D.SKILLS.forEach(sk => {
      const ss = S.skills[sk.id];
      if (ss && ss.cd > 0) ss.cd = Math.max(0, ss.cd - dt);
    });

    // 이동 판단
    const live = R.mobs.filter(m => !m.dead);
    const near = live.reduce((a, b) => (a == null || screenX(b) < screenX(a) ? b : a), null);
    const nearX = near ? screenX(near) : Infinity;
    const engage = E.W * 0.66;
    R.moving = nearX > engage;
    if (R.moving) {
      R.camX += 80 * dt;
      R.walkPhase += dt * 9.5;
    } else {
      R.walkPhase += dt * 2.2;
    }

    // 몬스터
    R.spawnT -= dt;
    if (R.toSpawn > 0 && R.spawnT <= 0 && R.mobs.filter(m => !m.dead).length < 4) {
      const ids = D.mobsForStage(S.stage);
      const id = ids[Math.floor(Math.random() * ids.length)];
      R.mobs.push(makeMob(id, false));
      R.toSpawn--;
      R.spawnT = rnd(0.45, 0.8);
    }

    live.forEach(m => {
      if (m.slow > 0) m.slow = Math.max(0, m.slow - dt);
      m.flash = Math.max(0, m.flash - dt);
      m.hitScale = Math.max(0, m.hitScale - dt * 6);
      m.lunge = Math.max(0, m.lunge - dt);
      m.bob += dt * (m.isBoss ? 1.6 : 3.2);

      const sy = screenX(m);
      const standoff = R.mageX + 42 + m.w * 0.45;
      const spd = m.speed * (m.slow > 0 ? 0.5 : 1);
      if (sy > standoff) {
        m.x -= spd * dt;
      } else if (m.dead === false) {
        // 공격
        m.atkTimer -= dt;
        if (m.atkTimer <= 0) {
          m.atkTimer = m.isBoss ? 1.5 : rnd(1.5, 2.2);
          m.lunge = 0.22;
          const dmg = m.atk * rnd(0.9, 1.1);
          mage.hp -= dmg;
          mage.hurtT = 0.3;
          mage.flash = 0.12;
          addText(R.mageX + rnd(-4, 4), R.groundY - 74, dmg, false, '#ff6b6b');
          R.shake = Math.max(R.shake, m.isBoss ? 5 : 2.4);
          AudioKit.sfx.hurt();
          E.hooks.hurt && E.hooks.hurt(dmg);
          if (mage.hp <= 0) mageDown();
        }
      }
    });

    // 자동 공격
    mage.atkT = Math.max(0, mage.atkT - dt);
    if (mage.atkT <= 0 && near && nearX < E.W * 0.95) {
      castBasic();
      mage.atkT = st.atkInterval;
    }

    // 자동 스킬
    if (S.settings.autoSkill) {
      S.equipped.forEach(id => {
        const sk = D.SKILL_BY_ID[id];
        const ss = S.skills[id];
        if (!sk || !ss || !ss.unlocked) return;
        if (ss.cd <= 0 && mage.mp >= sk.mp) E.castSkill(id, false);
      });
    }

    // 투사체
    for (let i = R.shots.length - 1; i >= 0; i--) {
      const p = R.shots[i];
      p.t += dt;
      const dx = p.tx - p.x, dy = p.ty - p.y;
      const dist = Math.hypot(dx, dy);
      const step = p.speed * dt;
      if (dist <= step || p.t > 2.2) {
        p.x = p.tx; p.y = p.ty;
        impact(p);
        R.shots.splice(i, 1);
        continue;
      }
      p.x += (dx / dist) * step;
      p.y += (dy / dist) * step;
      // 꼬리 파티클
      if (p.kind === 'fire') {
        addPart(p.x, p.y, { vx: rnd(-16, 16), vy: rnd(-16, 16), life: 0.3, color: '#ff9a45', size: rnd(1.5, 3), glow: true });
      } else if (p.kind === 'arc') {
        addPart(p.x, p.y, { vx: rnd(-8, 8), vy: rnd(-8, 8), life: 0.16, color: '#8fd8ff', size: 1.6, glow: true });
      }
    }

    tickEffects(dt);
    tickTimers(dt);

    // 화면 효과 감쇠
    R.shake *= Math.pow(0.0025, dt);
    R.flash = Math.max(0, R.flash - dt * 1.6);
    R.whiteFlash = Math.max(0, R.whiteFlash - dt * 2.2);
    if (R.banner) {
      R.banner.t += dt;
      if (R.banner.t > R.banner.life) R.banner = null;
    }

    R.mobs = R.mobs.filter(m => !m.dead);
    if (R.mobs.length > 12) R.mobs = R.mobs.slice(-12);
  };

  function impact(p) {
    const R = E.R;
    const live = R.mobs.filter(m => !m.dead);
    let hit = null, best = 1e9;
    live.forEach(m => {
      const d = Math.abs(screenX(m) + m.w * 0.1 - p.x);
      if (d < best) { best = d; hit = m; }
    });
    if (!hit) return;
    dealDamage(hit, p.dmg, p.crit, { color: p.kind === 'fire' ? '#ffb46a' : '#bfe9ff' });
    if (p.kind === 'fire') {
      R.fx.push({ kind: 'blast', x: p.x, y: p.y, t: 0, life: 0.26, r: 46 * (p.aoe || 0.5) + 14, color: '#ff9a45' });
      burst(p.x, p.y, '#ff9a45', 10, 170, 2.6);
      R.shake = Math.max(R.shake, 2.6);
      AudioKit.sfx.explode();
      // 범위 피해
      live.forEach(m => {
        if (m === hit || m.dead) return;
        if (Math.abs(screenX(m) - p.x) < 70) {
          const r = roll(p.dmg / Math.max(1, E.st.atk) * 0.45);
          dealDamage(m, r.d, r.crit, { color: '#ffb46a' });
        }
      });
    } else {
      burst(p.x, p.y, '#bfe9ff', 5, 90, 1.8);
    }
  }

  function tickEffects(dt) {
    const R = E.R;
    for (let i = R.parts.length - 1; i >= 0; i--) {
      const q = R.parts[i];
      q.life -= dt;
      if (q.life <= 0) { R.parts.splice(i, 1); continue; }
      q.vy += q.grav * dt;
      if (q.drag) { q.vx *= 1 - q.drag * dt; q.vy *= 1 - q.drag * dt; }
      q.x += q.vx * dt; q.y += q.vy * dt;
    }
    for (let i = R.texts.length - 1; i >= 0; i--) {
      const q = R.texts[i];
      q.life -= dt;
      q.y += q.vy * dt;
      q.vy += 46 * dt;
      if (q.life <= 0) R.texts.splice(i, 1);
    }
    for (let i = R.fx.length - 1; i >= 0; i--) {
      const q = R.fx[i];
      q.life -= dt;
      if (q.life <= 0) R.fx.splice(i, 1);
    }
    for (let i = R.rings.length - 1; i >= 0; i--) {
      const q = R.rings[i];
      q.life -= dt;
      q.r = q.max * ease(1 - q.life / 0.55);
      if (q.life <= 0) R.rings.splice(i, 1);
    }
    // 코인
    for (let i = R.coins.length - 1; i >= 0; i--) {
      const c = R.coins[i];
      c.t += dt;
      if (c.delay > 0) { c.delay -= dt; continue; }
      if (!c.magnet) {
        c.vy += c.g * dt;
        c.x += c.vx * dt; c.y += c.vy * dt;
        if (c.y > R.groundY - 4 && c.vy > 0) {
          c.y = R.groundY - 4;
          c.vy *= -0.42; c.vx *= 0.6;
          if (Math.abs(c.vy) < 30) { c.magnet = true; }
        }
        if (c.t > 0.9) c.magnet = true;
      } else {
        const tx = R.mageX, ty = R.groundY - 76;
        const dx = tx - c.x, dy = ty - c.y;
        const d = Math.hypot(dx, dy) || 1;
        const sp = 420 + c.t * 700;
        c.x += (dx / d) * sp * dt;
        c.y += (dy / d) * sp * dt;
        if (d < 16) {
          R.coins.splice(i, 1);
          AudioKit.sfx.coin();
          E.hooks.coin && E.hooks.coin(c.val);
        }
      }
    }
  }

  /* ── 사망 / 부활 / 보스 재도전 ── */
  function mageDown() {
    const R = E.R, S = E.S;
    R.mage.dead = true;
    R.mage.hp = 0;
    R.mage.respawnT = 2.6;
    R.failedBoss = R.bossActive ? S.stage : null;
    R.shake = 9;
    R.flash = 0.8;
    AudioKit.sfx.fall();
    E.hooks.death && E.hooks.death(R.failedBoss);
  }

  function revive() {
    const R = E.R, S = E.S;
    R.mage.dead = false;
    R.mage.hp = E.st.maxHp;
    R.mage.mp = E.st.maxMp * 0.5;
    R.mobs = [];
    R.shots = [];
    R.timers = [];
    R.toSpawn = 0;
    R.bossActive = false;
    R.bossRef = null;
    // 방치 안전장치 : 이전 층으로 후퇴해 자동 반복
    S.stage = Math.max(1, S.stage - 1);
    S.wave = 0;
    R.camX = 0;
    R.theme = D.themeFor(S.stage);
    E.hooks.revive && E.hooks.revive(S.stage, R.failedBoss);
    E.startWave(false);
  }

  E.retryBoss = function () {
    const R = E.R, S = E.S;
    if (!R.failedBoss) return false;
    S.stage = R.failedBoss;
    S.wave = 4;
    R.failedBoss = null;
    R.mobs = [];
    R.timers = [];
    R.camX = 0;
    R.mage.hp = E.st.maxHp;
    R.mage.mp = E.st.maxMp;
    R.theme = D.themeFor(S.stage);
    E.startWave(false);
    return true;
  };

  E.setStageNow = function (stage) {
    const R = E.R, S = E.S;
    S.stage = Math.max(1, stage);
    S.wave = 0;
    R.mobs = []; R.shots = []; R.timers = []; R.camX = 0; R.toSpawn = 0;
    R.mage.hp = E.st.maxHp; R.mage.mp = E.st.maxMp;
    R.theme = D.themeFor(S.stage);
    E.startWave(false);
  };

  /* ══════════════ 렌더링 ══════════════ */
  E.render = function () {
    const ctx = E.ctx, R = E.R, S = E.S;
    if (!ctx || !R) return;
    const W = E.W, H = E.H;
    ctx.setTransform(E.dpr, 0, 0, E.dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    // 배경
    drawBg(ctx);

    ctx.save();
    if (R.shake > 0.3 && E.hooks.shakeEnabled !== false) {
      const s = Math.min(R.shake, 9);
      ctx.translate(rnd(-s, s) * 0.7, rnd(-s, s) * 0.5);
    }

    // 바닥 그림자 / 안개
    drawGround(ctx);

    // 코인 뒤쪽
    drawCoins(ctx);

    // 몬스터 (뒤->앞: 큰 것 먼저)
    R.mobs.slice().sort((a, b) => b.h - a.h).forEach(m => drawMob(ctx, m));

    // 마법사
    drawMage(ctx);

    // 투사체·이펙트
    drawShots(ctx);
    drawFx(ctx);
    drawRings(ctx);
    drawParts(ctx);
    drawTexts(ctx);
    ctx.restore();

    drawOverlay(ctx);

    // 플래시
    if (R.flash > 0.01) {
      ctx.fillStyle = `rgba(255,70,40,${R.flash * 0.35})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (R.whiteFlash > 0.01) {
      ctx.fillStyle = `rgba(255,245,220,${R.whiteFlash * 0.5})`;
      ctx.fillRect(0, 0, W, H);
    }
  };

  function drawBg(ctx) {
    const R = E.R, W = E.W, H = E.H;
    const src = E.imgs[R.theme.bg];
    if (!src || !src.width) {
      ctx.fillStyle = '#0a0812';
      ctx.fillRect(0, 0, W, H);
      return;
    }
    const cover = Math.max(W / src.width, H / src.height);
    // 원경
    const farW = src.width * cover * 0.86, farH = src.height * cover * 0.86;
    let off = -((R.camX * 0.22) % farW);
    ctx.globalAlpha = 0.62;
    for (let x = off - farW; x < W + farW; x += farW) {
      ctx.drawImage(src, x, (H - farH) * 0.42, farW, farH);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(8,6,20,0.30)';
    ctx.fillRect(0, 0, W, H);

    // 근경
    const bw = src.width * cover * 1.06, bh = src.height * cover * 1.06;
    off = -((R.camX * 0.62) % bw);
    for (let x = off - bw; x < W + bw; x += bw) {
      ctx.drawImage(src, x, H - bh + 16, bw, bh);
    }

    // 횃불 / 수정 발광
    const cave = R.theme.bg.indexOf('cave') >= 0;
    const spots = cave ? [0.18, 0.62, 0.88] : [0.085, 0.545, 0.815];
    const flick = 0.78 + Math.sin(R.t * 7.3) * 0.1 + Math.sin(R.t * 13.1) * 0.06;
    for (let x = off - bw; x < W + bw; x += bw) {
      spots.forEach((f, i) => {
        const cx = x + f * bw, cy = H * (cave ? 0.45 : 0.40);
        if (cx < -80 || cx > W + 80) return;
        const rad = cave ? 78 : 60;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
        const col = cave ? '120,230,255' : '255,168,70';
        g.addColorStop(0, `rgba(${col},${0.30 * flick})`);
        g.addColorStop(0.5, `rgba(${col},${0.11 * flick})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
      });
    }
  }

  function drawGround(ctx) {
    const R = E.R, W = E.W, H = E.H;
    const gy = R.groundY;
    const g = ctx.createLinearGradient(0, gy - 46, 0, gy + 14);
    g.addColorStop(0, 'rgba(6,5,14,0)');
    g.addColorStop(0.6, 'rgba(6,5,14,0.32)');
    g.addColorStop(1, 'rgba(5,4,11,0.62)');
    ctx.fillStyle = g;
    ctx.fillRect(0, gy - 46, W, H - gy + 46);

    // 바닥 하이라이트
    ctx.fillStyle = 'rgba(120,90,180,0.10)';
    ctx.fillRect(0, gy - 1, W, 2);

    // 부유하는 먼지
    if (Math.random() < 0.35) {
      R.parts.push({
        x: rnd(0, W), y: rnd(H * 0.25, gy), vx: rnd(-6, 10), vy: rnd(-14, -4),
        life: rnd(1.2, 2.4), max: 2.4, color: 'rgba(220,200,255,0.5)', size: rnd(0.8, 1.6), grav: -4,
      });
    }
  }

  function drawMage(ctx) {
    const R = E.R, st = E.st;
    const mage = R.mage;
    if (mage.dead) {
      const img = E.imgs['assets/mage_idle.png'];
      const h = 112 * (E.H / 340 * 0.25 + 0.75);
      const w = img.width * (h / img.height);
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.translate(R.mageX, R.groundY);
      ctx.rotate(-1.35);
      ctx.filter = 'grayscale(1) brightness(0.7)';
      ctx.drawImage(img, -w / 2, -h, w, h);
      ctx.restore();
      return;
    }
    const casting = mage.castT > 0.02;
    const img = E.imgs[casting ? 'assets/mage_cast.png' : 'assets/mage_idle.png'];
    const baseH = 112 * (E.H / 340 * 0.25 + 0.75);
    const h = baseH * (casting ? 1.02 : 1);
    const w = img.width * (h / img.height);
    const bob = Math.sin(R.walkPhase) * (R.moving ? 2.0 : 1.1);
    const lift = R.moving ? Math.abs(Math.sin(R.walkPhase)) * 2.2 : 0;

    // 그림자
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(R.mageX, R.groundY + 2, w * 0.34, 5, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    // 오라
    const aura = ctx.createRadialGradient(R.mageX, R.groundY - h * 0.45, 2, R.mageX, R.groundY - h * 0.45, h * 0.7);
    aura.addColorStop(0, `rgba(110,190,255,${casting ? 0.20 : 0.10})`);
    aura.addColorStop(1, 'rgba(80,140,255,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(R.mageX - h, R.groundY - h * 1.4, h * 2, h * 1.6);

    ctx.save();
    ctx.translate(R.mageX, R.groundY - lift + bob);
    if (mage.hurtT > 0) ctx.translate(rnd(-2, 2), 0);
    ctx.drawImage(img, -w / 2, -h, w, h);
    if (mage.flash > 0) {
      const sil = silhouette(img);
      ctx.globalAlpha = mage.flash / 0.12 * 0.75;
      ctx.drawImage(sil, -w / 2, -h, w, h);
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // 걷기 먼지
    if (R.moving && Math.random() < 0.22) {
      addPart(R.mageX - w * 0.18 + rnd(-3, 3), R.groundY - 1, {
        vx: rnd(-14, -4), vy: rnd(-18, -4), life: rnd(0.28, 0.5),
        color: 'rgba(200,180,150,0.55)', size: rnd(1.2, 2.4), grav: 40,
      });
    }

    // 지팡이 끝 광채
    const tipX = R.mageX + (casting ? 22 : 26), tipY = R.groundY - (casting ? h * 0.95 : h * 0.62) + bob;
    const gl = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, casting ? 22 : 10);
    gl.addColorStop(0, 'rgba(210,245,255,0.9)');
    gl.addColorStop(0.4, 'rgba(110,215,255,0.45)');
    gl.addColorStop(1, 'rgba(80,160,255,0)');
    ctx.fillStyle = gl;
    ctx.fillRect(tipX - 26, tipY - 26, 52, 52);
  }

  function drawMob(ctx, m) {
    const R = E.R;
    if (m.dead) return;
    const sx = screenX(m);
    if (sx < -120 || sx > E.W + 140) return;
    const img = E.imgs[m.def.img];
    if (!img || !img.width) return;
    const h = m.h, w = img.width * (h / img.height);
    const bob = Math.sin(m.bob) * (m.isBoss ? 1.6 : 2.6);
    const lungeX = m.lunge > 0 ? -Math.sin((m.lunge / 0.22) * Math.PI) * 8 : 0;

    // 그림자
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.40)';
    ctx.beginPath();
    ctx.ellipse(sx, R.groundY + 2, w * 0.32, 4.5, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(sx + lungeX, R.groundY + bob);
    // 휘두르기(좌우 반전 상태이므로 반대로)
    ctx.drawImage(img, -w / 2, -h, w, h);
    if (m.flash > 0) {
      const sil = silhouette(img);
      ctx.globalAlpha = Math.min(1, m.flash / 0.14) * 0.9;
      ctx.drawImage(sil, -w / 2, -h, w, h);
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // 체력바
    if (m.hp < m.maxHp) {
      const bw = Math.min(70, Math.max(34, w * 0.9));
      const bx = sx - bw / 2, by = R.groundY - h - 9;
      ctx.fillStyle = 'rgba(6,4,12,0.8)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, 5);
      const p = clamp(m.hp / m.maxHp, 0, 1);
      ctx.fillStyle = m.isBoss ? '#ff6b3d' : (p > 0.5 ? '#7ee08a' : p > 0.22 ? '#ffcf5a' : '#ff5b5b');
      ctx.fillRect(bx, by, bw * p, 3);
    }
    // 보스 표식
    if (m.isBoss) {
      ctx.fillStyle = '#ffcf74';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('▼', sx, R.groundY - h - 14);
    }
  }

  function drawShots(ctx) {
    const R = E.R;
    R.shots.forEach(p => {
      if (p.kind === 'fire') {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 13);
        g.addColorStop(0, '#fff3c4');
        g.addColorStop(0.35, '#ffb347');
        g.addColorStop(1, 'rgba(255,80,20,0)');
        ctx.fillStyle = g;
        ctx.fillRect(p.x - 14, p.y - 14, 28, 28);
      } else {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 8);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.4, '#9fe4ff');
        g.addColorStop(1, 'rgba(80,170,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(p.x - 9, p.y - 9, 18, 18);
      }
    });
  }

  function drawFx(ctx) {
    const R = E.R;
    R.fx.forEach(f => {
      const k = f.life / (f.kind === 'bolt' ? 0.24 : f.kind === 'beam' ? 0.32 : f.kind === 'meteor' ? 0.42 : 0.3);
      if (f.kind === 'bolt') {
        ctx.save();
        ctx.strokeStyle = f.color || '#8fd8ff';
        ctx.globalAlpha = Math.max(0, Math.min(1, k));
        ctx.lineWidth = 2.4;
        ctx.shadowColor = ctx.strokeStyle;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        const seg = 5;
        for (let i = 0; i <= seg; i++) {
          const t = i / seg;
          const x = f.x1 + (f.x2 - f.x1) * t + (i && i < seg ? rnd(-7, 7) : 0);
          const y = f.y1 + (f.y2 - f.y1) * t + (i && i < seg ? rnd(-7, 7) : 0);
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      } else if (f.kind === 'beam') {
        ctx.save();
        ctx.globalAlpha = Math.max(0, k);
        const g = ctx.createLinearGradient(f.x, f.y - 8, f.x, f.y + 8);
        g.addColorStop(0, 'rgba(200,155,255,0)');
        g.addColorStop(0.5, 'rgba(230,205,255,0.95)');
        g.addColorStop(1, 'rgba(200,155,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(f.x, f.y - 9, E.W, 18);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillRect(f.x, f.y - 2, E.W, 4);
        ctx.restore();
      } else if (f.kind === 'meteor') {
        const t = 1 - f.life / 0.42;
        const x = f.x + 90 * (1 - t);
        const y = f.y + (f.ty - f.y) * ease(t);
        const g = ctx.createRadialGradient(x, y, 0, x, y, 16);
        g.addColorStop(0, '#fff4cf');
        g.addColorStop(0.4, '#ff9a45');
        g.addColorStop(1, 'rgba(255,60,10,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - 18, y - 18, 36, 36);
        ctx.strokeStyle = 'rgba(255,120,40,0.55)';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(x + 16, y - 16); ctx.lineTo(x + 44, y - 44); ctx.stroke();
      } else if (f.kind === 'blast') {
        const t = 1 - f.life / 0.3;
        const r = f.r * ease(t);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - t);
        const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
        g.addColorStop(0, 'rgba(255,255,230,0.95)');
        g.addColorStop(0.45, f.color === '#ff9a45' ? 'rgba(255,150,60,0.55)' : 'rgba(140,220,255,0.5)');
        g.addColorStop(1, 'rgba(255,80,20,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, TAU); ctx.fill();
        ctx.restore();
      }
    });
  }

  function drawRings(ctx) {
    const R = E.R;
    R.rings.forEach(q => {
      const a = Math.max(0, q.life / 0.55);
      ctx.save();
      ctx.globalAlpha = a * 0.85;
      ctx.strokeStyle = q.color;
      ctx.lineWidth = 4 * a + 1;
      ctx.shadowColor = q.color;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.ellipse(q.x, q.y, q.r, q.r * 0.32, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    });
  }

  function drawParts(ctx) {
    const R = E.R;
    R.parts.forEach(q => {
      const a = Math.max(0, q.life / q.max);
      ctx.globalAlpha = a;
      if (q.glow) { ctx.shadowColor = q.color; ctx.shadowBlur = 6; }
      ctx.fillStyle = q.color;
      ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
      ctx.shadowBlur = 0;
    });
    ctx.globalAlpha = 1;
  }

  function drawCoins(ctx) {
    const R = E.R;
    R.coins.forEach(c => {
      if (c.delay > 0) return;
      const s = 4.2;
      const spin = Math.abs(Math.cos(c.t * 12));
      ctx.save();
      ctx.shadowColor = 'rgba(255,196,60,0.9)';
      ctx.shadowBlur = 7;
      ctx.fillStyle = '#ffd75e';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, s * (0.35 + spin * 0.65), s, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff6c0';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, s * 0.22 * (0.35 + spin * 0.65), s * 0.45, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    });
  }

  function drawTexts(ctx) {
    const R = E.R;
    R.texts.forEach(q => {
      const a = Math.max(0, Math.min(1, q.life / q.max * 1.6));
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      if (q.crit) {
        ctx.font = 'bold 15px "Pretendard",sans-serif';
        ctx.fillStyle = q.color;
        ctx.strokeStyle = 'rgba(90,30,0,0.9)';
        ctx.lineWidth = 3;
        ctx.strokeText(q.text, q.x, q.y);
        ctx.fillText(q.text, q.x, q.y);
        ctx.font = 'bold 7px "Pretendard",sans-serif';
        ctx.fillStyle = '#ffe9a0';
        ctx.strokeStyle = 'rgba(90,30,0,0.85)';
        ctx.lineWidth = 2;
        ctx.strokeText('치명타!', q.x, q.y - 19);
        ctx.fillText('치명타!', q.x, q.y - 19);
      } else {
        ctx.font = 'bold 11px "Pretendard",sans-serif';
        ctx.fillStyle = q.color;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.lineWidth = 2.5;
        ctx.strokeText(q.text, q.x, q.y);
        ctx.fillText(q.text, q.x, q.y);
      }
      ctx.globalAlpha = 1;
    });
  }

  function drawOverlay(ctx) {
    const R = E.R, W = E.W, H = E.H;
    // 비네트
    const vg = ctx.createRadialGradient(W / 2, H * 0.55, H * 0.25, W / 2, H * 0.6, H * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    // 보스 등장 배너
    if (R.banner) {
      const b = R.banner;
      const t = b.t / b.life;
      const a = t < 0.15 ? t / 0.15 : t > 0.75 ? (1 - t) / 0.25 : 1;
      ctx.save();
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.textAlign = 'center';
      const y = H * (b.small ? 0.3 : 0.34);
      if (!b.small) {
        const g = ctx.createLinearGradient(0, y - 18, 0, y + 10);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(0.5, 'rgba(40,0,0,0.6)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, y - 18, W, 30);
      }
      ctx.font = b.small ? 'bold 13px "Pretendard",sans-serif' : 'bold 17px "Pretendard",sans-serif';
      ctx.fillStyle = b.small ? '#e4ccff' : '#ffcf74';
      ctx.strokeStyle = 'rgba(0,0,0,0.9)';
      ctx.lineWidth = 4;
      ctx.strokeText(b.text, W / 2, y);
      ctx.fillText(b.text, W / 2, y);
      if (b.sub) {
        ctx.font = 'bold 9px "Pretendard",sans-serif';
        ctx.fillStyle = '#ff9d9d';
        ctx.strokeText(b.sub, W / 2, y + 14);
        ctx.fillText(b.sub, W / 2, y + 14);
      }
      ctx.restore();
    }

    // 보스 체력 바 (상단)
    if (R.bossRef && !R.bossRef.dead && R.bossActive) {
      const m = R.bossRef;
      const bw = W - 60, bx = 30, by = H - 22;
      ctx.fillStyle = 'rgba(8,4,14,0.82)';
      ctx.fillRect(bx - 2, by - 2, bw + 4, 9);
      const p = clamp(m.hp / m.maxHp, 0, 1);
      const g = ctx.createLinearGradient(bx, by, bx + bw, by);
      g.addColorStop(0, '#ff8a3d'); g.addColorStop(1, '#c9241a');
      ctx.fillStyle = g;
      ctx.fillRect(bx, by, bw * p, 5);
      ctx.strokeStyle = 'rgba(255,200,120,0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx - 2.5, by - 2.5, bw + 5, 10);
      ctx.font = 'bold 8px "Pretendard",sans-serif';
      ctx.fillStyle = '#ffcf74';
      ctx.textAlign = 'left';
      ctx.fillText(m.def.name, bx, by - 5);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffd9b8';
      ctx.fillText(Math.ceil(p * 100) + '%', bx + bw, by - 5);
    }
  };

  /* ── 루프는 main.js가 구동 ── */
  window.Engine = E;
})();
