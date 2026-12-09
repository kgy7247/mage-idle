/* ══════════════════════════════════════════
   main.js — 부팅·루프·저장·오프라인 보상
   ══════════════════════════════════════════ */
(function () {
  'use strict';

  let S = D.load();
  const isNew = !S;
  if (!S) S = D.newState();
  window.STATE = S;

  /* ── 오프라인 보상 계산 ── */
  let offline = null;
  if (!isNew) {
    const awaySec = Math.max(0, (Date.now() - (S.lastSave || Date.now())) / 1000);
    const capped = Math.min(awaySec, D.OFFLINE_CAP_H * 3600);
    if (capped > 60) {
      let gps = S.gps || 0;
      if (!gps || !isFinite(gps)) {
        gps = 0.6 * Math.pow(1.5, Math.max(0, S.stage - 1));
      }
      const gold = Math.max(0, gps * capped * 0.45);
      offline = { gold, minutes: Math.floor(capped / 60) };
    }
  }

  /* ── 골드/초 추정 ── */
  const goldWin = [];
  function addGoldSample(v) {
    goldWin.push({ t: performance.now(), v });
    while (goldWin.length > 120) goldWin.shift();
  }
  function calcGps() {
    const now = performance.now();
    const recent = goldWin.filter(g => now - g.t < 10000);
    if (!recent.length) return 0;
    const sum = recent.reduce((a, b) => a + b.v, 0);
    const span = Math.max(2.5, Math.min(10, (now - recent[0].t) / 1000));
    return sum / span;
  }

  const cv = document.getElementById('cv');
  const app = document.getElementById('app');

  Engine.load(() => {
    Engine.init(cv, S);
    Engine.hooks = {
      shakeEnabled: S.settings.shake,
      kill(def, gold, isBoss) {
        S.totalKills++;
        S.book[def.id] = (S.book[def.id] || 0) + 1;
        addGoldSample(gold);
        S.gps = calcGps();
        UI.addQuest('kill', 1);
        if (isBoss) UI.addQuest('boss', 1);
      },
      exp(amount) {
        let leveled = false;
        let guard = 0;
        while (S.exp >= D.expNeed(S.level) && guard++ < 50) {
          S.exp -= D.expNeed(S.level);
          S.level++;
          leveled = true;
        }
        if (leveled) {
          Engine.refresh();
          AudioKit.sfx.levelup();
          UI.toast('레벨 업! 레벨 ' + S.level);
          UI.syncAll();
        }
      },
      cast(sk) { UI.addQuest('cast', 1); },
      boss(def) { /* 배너로 표시 */ },
      wave() { UI.renderQuest(); UI.tick(); },
      stage(stage) {
        UI.addQuest('clear', 1);
        UI.toast(stage + '층 돌파!');
        UI.syncAll();
        autosave(true);
      },
      death(failedBoss) {
        UI.setDeath(true, failedBoss ? '보스에게 패배했다…' : '쓰러졌다… 이전 층으로 후퇴');
        document.getElementById('bossRetry').hidden = true;
      },
      revive(stage, failedBoss) {
        UI.setDeath(false);
        UI.toast('지하 ' + stage + '층으로 후퇴해 계속 싸웁니다');
        if (failedBoss) document.getElementById('bossRetry').hidden = false;
      },
      coin() {},
      hurt() {},
    };

    UI.init(S);
    UI.setTab(S.activeTab && ['stats', 'skills', 'gear', 'rebirth'].indexOf(S.activeTab) >= 0 ? S.activeTab : 'stats');

    if (offline && offline.gold > 0) {
      setTimeout(() => UI.openOffline(Math.floor(offline.gold), offline.minutes), 600);
    }

    // 첫 터치 → 오디오 활성화
    const unlock = () => {
      AudioKit.resume();
      if (!S.settings.muted && !AudioKit.isMusicOn()) AudioKit.startBgm();
    };
    document.addEventListener('pointerdown', unlock, { once: true });
    document.addEventListener('keydown', unlock, { once: true });

    let last = performance.now();
    function frame(now) {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      S.playTime = (S.playTime || 0) + dt;
      Engine.update(dt);
      Engine.render();
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    setInterval(() => { UI.tick(); }, 220);
    setInterval(() => { autosave(); }, 5000);
    // 강화 등 즉시 저장 (0.35초 스로틀)
    let quickLast = 0;
    UI.onSave = () => {
      const now = Date.now();
      if (now - quickLast < 350) return;
      quickLast = now;
      D.save(S);
    };

    const ro = new ResizeObserver(() => { Engine.resize(); });
    ro.observe(document.getElementById('field'));

    window.addEventListener('pagehide', () => autosave(true));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) autosave(true);
      else { last = performance.now(); }
    });
    window.addEventListener('resize', () => Engine.resize());
  });

  let lastSave = 0;
  function autosave(force) {
    const now = Date.now();
    if (!force && now - lastSave < 4000) return;
    lastSave = now;
    S.gps = S.gps || 0;
    D.save(S);
  }
  window.MAGE_SAVE = () => autosave(true);
})();
