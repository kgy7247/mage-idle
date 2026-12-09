/* ══════════════════════════════════════════
   ui.js — 헤더·탭·스탯·마법·장비·환생 UI
   ══════════════════════════════════════════ */
(function () {
  'use strict';

  const U = { S: null, multi: 1, hold: null, holdKey: null, refs: {}, activeTab: 'stats' };
  const $ = id => document.getElementById(id);
  const el = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };

  /* ── 초기화 ── */
  U.init = function (S) {
    U.S = S;

    // 탭
    document.querySelectorAll('#tabs .tab').forEach(btn => {
      btn.addEventListener('click', () => U.setTab(btn.dataset.tab));
    });

    // 배수 버튼
    document.querySelectorAll('#multiWrap button').forEach(b => {
      b.addEventListener('click', () => {
        document.querySelectorAll('#multiWrap button').forEach(x => x.classList.remove('on'));
        b.classList.add('on');
        U.multi = b.dataset.multi === 'max' ? 'max' : parseInt(b.dataset.multi, 10);
        U.syncStats();
        AudioKit.sfx.click();
      });
    });

    // 헤더 버튼
    $('btnSet').addEventListener('click', openSettings);
    $('btnBook').addEventListener('click', openBook);
    $('btnRank').addEventListener('click', openRank);

    // 퀘스트
    $('questBanner').addEventListener('click', claimQuest);

    // 보스 재도전
    $('bossRetry').addEventListener('click', () => {
      if (Engine.retryBoss()) {
        $('bossRetry').hidden = true;
        U.toast('보스에게 재도전!');
      }
    });

    // 유물 소환
    $('btnSummon').addEventListener('click', summonArtifact);

    // 환생
    $('btnRebirth').addEventListener('click', confirmRebirth);

    // 모달 닫기
    document.querySelectorAll('[data-close]').forEach(b => {
      b.addEventListener('click', closeModal);
    });

    buildStats();
    buildSkills();
    buildGear();
    buildRebirth();
    U.syncAll();
    U.renderQuest();
    refreshSkillSlots();
  };

  /* ── 탭 전환 ── */
  U.setTab = function (tab) {
    U.activeTab = tab;
    U.S.activeTab = tab;
    document.querySelectorAll('#tabs .tab').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    ['stats', 'skills', 'gear', 'rebirth'].forEach(t => {
      const p = $('page-' + t);
      if (p) p.hidden = t !== tab;
    });
    $('multiWrap').style.display = tab === 'stats' ? 'flex' : 'none';
    if (tab === 'skills') refreshSkillSlots();
    AudioKit.sfx.click();
  };

  /* ══════════ 헤더 ══════════ */
  U.syncHeader = function () {
    const S = U.S;
    $('lvBadge').textContent = '레벨 ' + S.level;
    $('heroRank').textContent = D.rankFor(S.level);
    const need = D.expNeed(S.level);
    const p = Math.min(1, S.exp / need);
    $('xpFill').style.width = (p * 100).toFixed(1) + '%';
    $('xpText').textContent = Math.floor(p * 100) + '%';
    $('goldVal').textContent = D.fmt(S.gold);
    $('gpsVal').textContent = '+' + D.fmt(S.gps || 0) + '/초';
    $('gemVal').textContent = D.fmt(S.gems);
    $('stoneVal').textContent = D.fmt(S.stones);

    const st = D.derive(S);
    $('buffAtk').textContent = '+' + Math.round(((st.atk / (4 * Math.pow(1.30, S.stats.atk))) - 1) * 100) + '%';
    $('buffGold').textContent = '+' + Math.round((st.goldMul - 1) * 100) + '%';
    $('buffCrit').textContent = (st.crit * 100).toFixed(1) + '%';
  };

  U.syncAll = function () {
    U.syncHeader();
    U.syncStats();
    U.syncSkills();
    U.syncGear();
    U.syncRebirth();
    U.renderQuest();
  };

  /* ══════════ 스탯 ══════════ */
  function buildStats() {
    const list = $('statList');
    list.innerHTML = '';
    D.STATS.forEach(st => {
      const row = el('div', 'stat-row');
      row.innerHTML = `
        <img class="s-ico" src="${st.icon}" alt="">
        <div class="s-body">
          <div class="s-top"><span class="s-name">${st.name}</span><span class="s-lv">0강</span></div>
          <div class="s-val"></div>
        </div>
        <button class="buy" data-stat="${st.id}">
          <span class="cost"></span>
        </button>`;
      list.appendChild(row);
      const ref = {
        row,
        lv: row.querySelector('.s-lv'),
        val: row.querySelector('.s-val'),
        btn: row.querySelector('.buy'),
        cost: row.querySelector('.cost'),
      };
      U.refs[st.id] = ref;

      const buy = e => {
        e.preventDefault();
        AudioKit.resume();
        buyStat(st.id, U.multi);
        startHold(ref.btn, () => buyStat(st.id, U.multi));
      };
      ref.btn.addEventListener('pointerdown', buy);
      ref.btn.addEventListener('contextmenu', e => e.preventDefault());
      ref.btn.addEventListener('click', e => e.preventDefault());
    });
    // 놓으면 멈춤 (전역)
    const stop = () => stopHold();
    document.addEventListener('pointerup', stop);
    document.addEventListener('pointercancel', stop);
    window.addEventListener('blur', stop);
  }

  function startHold(btn, fn) {
    stopHold();
    U.holdKey = btn;
    U.hold = setTimeout(() => {
      U.hold = setInterval(() => {
        fn();
      }, 70);
    }, 260);
  }
  function stopHold() {
    if (U.hold) { clearInterval(U.hold); clearTimeout(U.hold); U.hold = null; }
    U.holdKey = null;
  }

  function statCostFor(st, count) {
    let total = 0;
    const lv0 = U.S.stats[st.id];
    for (let i = 0; i < count; i++) {
      if (st.max && lv0 + i >= st.max) break;
      total += D.statCost(st, lv0 + i);
    }
    return { total, applied: count };
  }

  function buyStat(id, multi) {
    const S = U.S, st = D.STAT_BY_ID[id];
    let count = multi === 'max' ? 999 : multi;
    let bought = 0;
    for (let i = 0; i < count; i++) {
      const lv = S.stats[id];
      if (st.max && lv >= st.max) { if (bought === 0) AudioKit.sfx.error(); break; }
      const cost = D.statCost(st, lv);
      if (S.gold < cost) { if (bought === 0) AudioKit.sfx.error(); break; }
      S.gold -= cost;
      S.stats[id]++;
      S.upgrades++;
      bought++;
    }
    if (bought > 0) {
      Engine.refresh();
      AudioKit.sfx.upgrade();
      U.addQuest('upgrade', bought);
      U.syncStats();
      U.syncHeader();
      U.markDirty();
    }
  }

  U.syncStats = function () {
    const S = U.S;
    D.STATS.forEach(st => {
      const r = U.refs[st.id];
      if (!r) return;
      const lv = S.stats[st.id];
      r.lv.textContent = lv + '강';
      r.val.innerHTML = st.valText(lv);
      const maxed = st.max && lv >= st.max;
      if (maxed) {
        r.btn.classList.add('off');
        r.cost.innerHTML = '<span class="max">최대</span>';
        r.btn.disabled = true;
        return;
      }
      r.btn.disabled = false;
      let need = 1, total;
      if (U.multi === 'max') {
        total = 0; need = 0;
        let gold = S.gold;
        for (let i = 0; i < 400; i++) {
          if (st.max && lv + i >= st.max) break;
          const c = D.statCost(st, lv + i);
          if (c > gold) break;
          gold -= c; total += c; need++;
        }
        if (need === 0) total = D.statCost(st, lv);
        r.cost.innerHTML = need > 1
          ? `<i class="ico ico-gold"></i>${D.fmt(total)}<span class="max">×${need}</span>`
          : `<i class="ico ico-gold"></i>${D.fmt(total)}`;
      } else {
        const cs = statCostFor(st, U.multi);
        total = cs.total;
        r.cost.innerHTML = `<i class="ico ico-gold"></i>${D.fmt(total)}${U.multi > 1 ? `<span class="max">×${U.multi}</span>` : ''}`;
      }
      r.btn.classList.toggle('off', S.gold < total);
    });
  };

  /* ══════════ 마법 ══════════ */
  function buildSkills() {
    const list = $('skillList');
    list.innerHTML = '';
    D.SKILLS.forEach(sk => {
      const row = el('div', 'skill-row');
      row.innerHTML = `
        <img class="k-ico" src="${sk.icon}" alt="">
        <div class="k-body">
          <div class="k-name">${sk.name} <span class="lv">1단계</span></div>
          <div class="k-desc"></div>
          <div class="k-meta"></div>
        </div>
        <div class="k-btns">
          <button class="mini up"></button>
          <button class="mini gem gemup"></button>
          <button class="mini ghost eq"></button>
        </div>`;
      list.appendChild(row);
      const ref = {
        row, lv: row.querySelector('.lv'), desc: row.querySelector('.k-desc'),
        meta: row.querySelector('.k-meta'), up: row.querySelector('.up'), eq: row.querySelector('.eq'),
        gemup: row.querySelector('.gemup'),
      };
      U.refs['sk_' + sk.id] = ref;

      ref.up.addEventListener('click', e => { e.stopPropagation(); upgradeSkill(sk.id); });
      ref.gemup.addEventListener('click', e => { e.stopPropagation(); upgradeSkill(sk.id, true); });
      ref.eq.addEventListener('click', e => { e.stopPropagation(); toggleEquip(sk.id); });
      row.querySelector('.k-ico').addEventListener('click', e => {
        e.stopPropagation();
        if (U.S.equipped.indexOf(sk.id) >= 0) {
          const ok = Engine.castSkill(sk.id, true);
          if (!ok) U.toast('아직 시전할 수 없습니다');
        } else {
          U.toast('먼저 슬롯에 장착하세요');
        }
        refreshSkillSlots();
      });
    });
  }

  function skillCostText(cost) { return `<i class="ico ico-gold"></i>${D.fmt(cost)}`; }

  U.syncSkills = function () {
    const S = U.S;
    D.SKILLS.forEach(sk => {
      const r = U.refs['sk_' + sk.id];
      if (!r) return;
      const ss = S.skills[sk.id];
      const dmgPct = Math.round(sk.dmg * (1 + 0.15 * (ss.lv - 1)) * 100);
      r.desc.textContent = sk.desc;
      if (!ss.unlocked) {
        r.row.classList.add('locked');
        r.lv.textContent = '미습득';
        r.meta.innerHTML = `해금 비용 <b>${D.fmt(sk.unlock)}</b> 골드`;
        r.up.innerHTML = '해금 <i class="ico ico-gold"></i>' + D.fmt(sk.unlock);
        r.up.classList.remove('gem');
        r.up.classList.toggle('off', S.gold < sk.unlock);
        r.eq.style.display = 'none';
        r.gemup.style.display = '';
        r.gemup.innerHTML = '보석 <i class="ico ico-gem"></i>' + D.fmt(sk.gem || 0);
        r.gemup.classList.toggle('off', S.gems < (sk.gem || 0));
      } else {
        r.row.classList.remove('locked');
        r.lv.textContent = ss.lv + '단계';
        r.meta.innerHTML = `피해 <b>${dmgPct}%</b> · 쿨 <b>${(sk.cd * D.derive(S).cdr).toFixed(1)}초</b> · 마력 <b>${sk.mp}</b> · ${sk.aoeAll ? '전체' : sk.chains ? sk.chains + '연쇄' : sk.pierce ? '관통' : '단일'}`;
        const cost = D.skillUpCost(sk, ss.lv);
        r.up.innerHTML = '강화 ' + skillCostText(cost);
        r.up.classList.toggle('off', S.gold < cost);
        r.gemup.style.display = 'none';
        r.eq.style.display = '';
        const eq = S.equipped.indexOf(sk.id) >= 0;
        r.eq.textContent = eq ? '장착됨' : '장착';
        r.eq.classList.toggle('gem', eq);
        r.row.classList.toggle('equipped', eq);
      }
    });
  };

  function upgradeSkill(id, useGem) {
    const S = U.S, sk = D.SKILL_BY_ID[id], ss = S.skills[id];
    if (!ss.unlocked) {
      if (useGem) {
        if (S.gems < (sk.gem || 0)) { AudioKit.sfx.error(); U.toast('보석이 부족합니다'); return; }
        S.gems -= (sk.gem || 0);
      } else {
        if (S.gold < sk.unlock) { AudioKit.sfx.error(); U.toast('골드가 부족합니다'); return; }
        S.gold -= sk.unlock;
      }
      ss.unlocked = true;
      ss.lv = 1;
      if (S.equipped.length < 3 && S.equipped.indexOf(id) < 0) S.equipped.push(id);
      AudioKit.sfx.levelup();
      U.toast(sk.name + ' 습득!');
    } else {
      const cost = D.skillUpCost(sk, ss.lv);
      if (S.gold < cost) { AudioKit.sfx.error(); U.toast('골드가 부족합니다'); return; }
      S.gold -= cost;
      ss.lv++;
      AudioKit.sfx.upgrade();
    }
    Engine.refresh();
    U.syncSkills(); U.syncHeader(); refreshSkillSlots(); U.markDirty();
  }

  function toggleEquip(id) {
    const S = U.S;
    const i = S.equipped.indexOf(id);
    if (i >= 0) {
      if (S.equipped.length <= 1) { U.toast('최소 1개는 장착해야 합니다'); return; }
      S.equipped.splice(i, 1);
    } else {
      if (S.equipped.length >= 3) { U.toast('장착 슬롯이 가득 찼습니다 (3칸)'); return; }
      S.equipped.push(id);
    }
    AudioKit.sfx.click();
    U.syncSkills(); refreshSkillSlots(); U.markDirty();
  }

  function refreshSkillSlots() {
    const S = U.S;
    const wrap = $('skillSlots');
    if (!wrap) return;
    if (wrap.children.length !== 3) {
      wrap.innerHTML = '';
      for (let i = 0; i < 3; i++) {
        const s = el('div', 'slot');
        s.innerHTML = `<img alt=""><div class="cd"></div><div class="cdt"></div>`;
        s.addEventListener('click', () => {
          const id = S.equipped[i];
          if (!id) { U.setTab('skills'); return; }
          const ok = Engine.castSkill(id, true);
          if (!ok) {
            const sk = D.SKILL_BY_ID[id];
            const ss = S.skills[id];
            if (ss && ss.cd > 0) U.toast('쿨타임 ' + ss.cd.toFixed(1) + '초');
            else if (Engine.status().mp < (sk.mp / (D.derive(S).maxMp))) U.toast('마력이 부족합니다');
            else U.toast('지금은 시전할 수 없습니다');
          }
          refreshSkillSlots();
        });
        wrap.appendChild(s);
      }
    }
    for (let i = 0; i < 3; i++) {
      const s = wrap.children[i];
      const id = S.equipped[i];
      const img = s.querySelector('img');
      if (id) {
        const sk = D.SKILL_BY_ID[id];
        s.classList.remove('empty');
        img.src = sk.icon;
        img.style.display = '';
      } else {
        s.classList.add('empty');
        img.style.display = 'none';
      }
    }
  }

  U.tickSlots = function () {
    const S = U.S;
    const wrap = $('skillSlots');
    if (!wrap || U.activeTab !== 'skills') return;
    for (let i = 0; i < 3; i++) {
      const s = wrap.children[i];
      if (!s) continue;
      const id = S.equipped[i];
      const cdEl = s.querySelector('.cd'), tEl = s.querySelector('.cdt');
      if (!id) { cdEl.style.height = '0%'; tEl.textContent = ''; continue; }
      const sk = D.SKILL_BY_ID[id], ss = S.skills[id];
      const max = sk.cd * D.derive(S).cdr;
      const p = Math.max(0, ss.cd / max);
      cdEl.style.height = (p * 100).toFixed(1) + '%';
      tEl.textContent = ss.cd > 0.05 ? ss.cd.toFixed(1) : '';
      s.classList.toggle('ready', ss.cd <= 0.05);
    }
  };

  /* ══════════ 장비·유물 ══════════ */
  function buildGear() {
    const list = $('gearList');
    list.innerHTML = '';
    D.GEAR.forEach(g => {
      const card = el('div', 'gear-card');
      card.innerHTML = `
        <span class="g-art" hidden>유물 +1</span>
        <img class="g-ico" src="${g.icon}" alt="">
        <div class="g-name">${g.name}</div>
        <div class="g-lv">+0</div>
        <div class="g-pass"></div>
        <button class="g-up"></button>`;
      list.appendChild(card);
      const ref = {
        card, lv: card.querySelector('.g-lv'), pass: card.querySelector('.g-pass'),
        up: card.querySelector('.g-up'), art: card.querySelector('.g-art'),
      };
      U.refs['gr_' + g.id] = ref;
      ref.up.addEventListener('click', () => upgradeGear(g.id));
    });
  }

  U.syncGear = function () {
    const S = U.S;
    D.GEAR.forEach(g => {
      const r = U.refs['gr_' + g.id];
      if (!r) return;
      const lv = S.gear[g.id], art = S.art[g.id];
      r.lv.textContent = '+' + lv;
      r.pass.innerHTML = `${g.text} +${(g.per * lv * 100).toFixed(0)}%<br>유물 +${(g.art * art * 100).toFixed(0)}%`;
      r.art.hidden = art <= 0;
      r.art.textContent = '유물 +' + art;
      const cost = D.gearCost(g, lv);
      r.up.innerHTML = `<i class="ico ico-gold"></i> ${D.fmt(cost)}`;
      r.up.classList.toggle('off', S.gold < cost);
    });
    // 패시브 합산
    const sum = { atk: 0, skill: 0, hp: 0, gold: 0, critdmg: 0, spd: 0 };
    D.GEAR.forEach(g => {
      sum[g.stat] += g.per * S.gear[g.id] + g.art * S.art[g.id];
    });
    const pl = $('passiveList');
    const rows = [
      ['공격력', sum.atk], ['마법 피해', sum.skill], ['체력', sum.hp],
      ['골드 획득', sum.gold], ['치명타 피해', sum.critdmg], ['공격속도', sum.spd],
    ];
    pl.innerHTML = rows.map(([n, v]) => `<div>${n} <b>+${(v * 100).toFixed(0)}%</b></div>`).join('');
  };

  function upgradeGear(id) {
    const S = U.S, g = D.GEAR_BY_ID[id];
    const cost = D.gearCost(g, S.gear[id]);
    if (S.gold < cost) { AudioKit.sfx.error(); U.toast('골드가 부족합니다'); return; }
    S.gold -= cost;
    S.gear[id]++;
    Engine.refresh();
    AudioKit.sfx.upgrade();
    U.addQuest('upgrade', 1);
    U.syncGear(); U.syncHeader();
    U.markDirty();
  }

  function summonArtifact() {
    const S = U.S;
    if (S.gems < D.SUMMON_COST) { AudioKit.sfx.error(); U.toast('보석이 부족합니다'); return; }
    const pool = D.GEAR.filter(g => S.art[g.id] < D.ART_MAX);
    if (!pool.length) { U.toast('모든 유물이 최대 등급입니다'); return; }
    S.gems -= D.SUMMON_COST;
    const g = pool[Math.floor(Math.random() * pool.length)];
    S.art[g.id]++;
    Engine.refresh();
    AudioKit.sfx.summon();
    U.toast(`${g.name} 유물 등급 +${S.art[g.id]}!`);
    U.syncGear(); U.syncHeader();
    U.markDirty();
    const card = U.refs['gr_' + g.id].card;
    card.classList.add('shake');
    setTimeout(() => card.classList.remove('shake'), 220);
  }

  /* ══════════ 환생 ══════════ */
  function buildRebirth() {
    const list = $('rebirthList');
    list.innerHTML = '';
    D.RB_UPGRADES.forEach(u => {
      const row = el('div', 'rb-row');
      row.innerHTML = `
        <div>
          <div class="rb-name">${u.name} <em>0레벨</em></div>
          <div class="rb-desc">${u.desc}</div>
        </div>
        <button class="rb-buy"></button>`;
      list.appendChild(row);
      const ref = { row, lv: row.querySelector('em'), buy: row.querySelector('.rb-buy') };
      U.refs['rb_' + u.id] = ref;
      ref.buy.addEventListener('click', () => buyRebirth(u.id));
    });
  }

  U.syncRebirth = function () {
    const S = U.S;
    const gain = D.stoneGain(S.bestStage, S.stage);
    $('stoneGain').textContent = '+' + D.fmt(gain);
    $('rbStones').textContent = D.fmt(S.stones);
    $('rbCount').textContent = S.rebirthCount + '회';
    const can = S.stage >= D.REBIRTH_STAGE_REQ;
    $('rebirthDesc').innerHTML = can
      ? `지금 환생하면 <b>마력석 ${D.fmt(gain)}개</b>를 얻고 1층부터 다시 시작합니다.`
      : `지하 <b>${D.REBIRTH_STAGE_REQ}층</b> 도달 시 환생할 수 있습니다. (현재 ${S.stage}층)`;
    $('btnRebirth').classList.toggle('off', !can);
    $('btnRebirth').textContent = can ? `환생하고 마력석 ${D.fmt(gain)}개 받기` : '아직 환생할 수 없습니다';

    D.RB_UPGRADES.forEach(u => {
      const r = U.refs['rb_' + u.id];
      const lv = S.rebirth[u.id];
      r.lv.textContent = lv + '강';
      const maxed = lv >= u.max;
      const cost = u.cost(lv);
      r.buy.classList.toggle('off', maxed || S.stones < cost);
      r.buy.innerHTML = maxed ? '최대' : `<i class="ico ico-stone"></i> ${cost}`;
    });
  };

  function buyRebirth(id) {
    const S = U.S, u = D.RB_UPGRADES.find(x => x.id === id);
    const lv = S.rebirth[id];
    if (lv >= u.max) { U.toast('최대 레벨입니다'); return; }
    const cost = u.cost(lv);
    if (S.stones < cost) { AudioKit.sfx.error(); U.toast('마력석이 부족합니다'); return; }
    S.stones -= cost;
    S.rebirth[id]++;
    Engine.refresh();
    AudioKit.sfx.levelup();
    U.syncRebirth(); U.syncHeader();
    U.markDirty();
  }

  function confirmRebirth() {
    const S = U.S;
    if (S.stage < D.REBIRTH_STAGE_REQ) { U.toast(`지하 ${D.REBIRTH_STAGE_REQ}층부터 환생할 수 있습니다`); return; }
    const gain = D.stoneGain(S.bestStage, S.stage);
    openModal('환생', `
      <div class="offline-box">
        <div class="big">+${D.fmt(gain)}</div>
        <div class="sub">마력석을 얻습니다</div>
      </div>
      <p style="font-size:10px;color:#a294c4;line-height:1.6;margin:0 0 10px">
        환생하면 <b style="color:#ffcf74">층·스탯·장비·골드·레벨</b>이 초기화됩니다.<br>
        보유한 <b style="color:#d3a6ff">보석</b>과 <b style="color:#8ce6ff">마력석</b>, 몬스터 도감, 영구 강화는 그대로 유지됩니다.
      </p>
      <button class="modal-btn" id="doRebirth">환생하기</button>
      <button class="modal-btn ghost" data-close="1" style="margin-top:6px">조금 더 버티기</button>
    `);
    $('doRebirth').addEventListener('click', () => {
      closeModal();
      doRebirth(gain);
    });
  }

  function doRebirth(gain) {
    const S = U.S;
    S.stones += gain;
    S.rebirthCount++;
    S.gold = 0;
    S.level = 1;
    S.exp = 0;
    D.STATS.forEach(st => { S.stats[st.id] = 0; });
    D.GEAR.forEach(g => { S.gear[g.id] = 0; S.art[g.id] = 0; });
    D.SKILLS.forEach(sk => {
      const ss = S.skills[sk.id];
      ss.lv = ss.unlocked ? 1 : 0;
      ss.cd = 0;
      if (!ss.unlocked) ss.lv = 0;
    });
    S.equipped = S.equipped.filter(id => S.skills[id].unlocked);
    if (!S.equipped.length) S.equipped = ['fireball'];
    S.quest = { idx: 0, cycle: 0, prog: 0 };
    S.wave = 0;
    S.waveKills = 0;
    const startStage = Math.min(1 + 2 * S.rebirth.start, S.bestStage);
    Engine.refresh();
    Engine.setStageNow(startStage);
    AudioKit.sfx.levelup();
    U.syncAll();
    U.setTab('stats');
    U.toast(`환생 완료! 마력석 ${D.fmt(gain)}개 획득`);
    U.markDirty();
  }

  /* ══════════ 퀘스트 ══════════ */
  function questInfo() {
    const S = U.S;
    const q = S.quest;
    const qd = D.QUESTS[q.idx % D.QUESTS.length];
    const scale = Math.pow(1.7, q.cycle);
    const target = Math.max(1, Math.round(qd.target * scale));
    let reward, rewardIcon;
    if (qd.reward === 'gem') {
      reward = Math.round(qd.amount * (1 + q.cycle * 0.8));
      rewardIcon = 'gem';
    } else {
      reward = Math.max(50, Math.round(20 * Math.pow(1.45, S.stage) * (1 + q.cycle)));
      rewardIcon = 'gold';
    }
    return { qd, target, reward, rewardIcon, prog: q.prog };
  }

  U.renderQuest = function () {
    const { qd, target, reward, rewardIcon, prog } = questInfo();
    $('questTitle').textContent = qd.title;
    $('questProg').textContent = `${D.fmt(Math.min(prog, target))} / ${D.fmt(target)}`;
    $('questReward').textContent = D.fmt(reward);
    $('questReward').previousElementSibling.className = 'ico ico-' + (rewardIcon === 'gem' ? 'gem' : 'gold');
    const done = prog >= target;
    $('questBanner').classList.toggle('done', done);
    $('questBanner').querySelector('.q-ready').textContent = '수령';
  };

  U.addQuest = function (kind, amount) {
    const S = U.S;
    const { qd, target, prog } = questInfo();
    if (qd.id !== kind) return;
    S.quest.prog = Math.min(target, (S.quest.prog || 0) + (amount || 1));
    U.renderQuest();
    if (S.quest.prog >= target) {
      U.toast('퀘스트 완료! 배너를 탭하세요');
    }
  };

  function claimQuest() {
    const S = U.S;
    const { qd, target, reward, rewardIcon, prog } = questInfo();
    if (prog < target) { U.toast('아직 퀘스트를 완료하지 못했습니다'); return; }
    if (rewardIcon === 'gem') S.gems += reward;
    else S.gold += reward;
    AudioKit.sfx.levelup();
    U.toast('보상 획득! ' + (rewardIcon === 'gem' ? '보석 ' : '골드 ') + D.fmt(reward));
    S.quest.idx++;
    if (S.quest.idx % D.QUESTS.length === 0) S.quest.cycle++;
    S.quest.prog = 0;
    U.renderQuest(); U.syncHeader();
    U.markDirty();
  }

  /* ══════════ 모달 ══════════ */
  function openModal(title, html) {
    $('modalTitle').textContent = title;
    $('modalBody').innerHTML = html;
    $('modalRoot').hidden = false;
  }
  function closeModal() {
    $('modalRoot').hidden = true;
  }
  U.openModal = openModal;
  U.closeModal = closeModal;

  function openSettings() {
    const S = U.S;
    openModal('설정', `
      <div class="set-row">
        <span>사운드<em>배경음악과 효과음</em></span>
        <button class="switch ${S.settings.muted ? '' : 'on'}" id="swSound"></button>
      </div>
      <div class="set-row">
        <span>자동 마법<em>장착한 마법을 자동으로 시전</em></span>
        <button class="switch ${S.settings.autoSkill ? 'on' : ''}" id="swAuto"></button>
      </div>
      <div class="set-row">
        <span>화면 흔들림<em>타격 연출</em></span>
        <button class="switch ${S.settings.shake ? 'on' : ''}" id="swShake"></button>
      </div>
      <h3>플레이 기록</h3>
      <div style="font-size:10px;color:#a294c4;line-height:1.8">
        최고 층 : <b style="color:#8ce6ff">${S.bestStage}층</b><br>
        처치한 몬스터 : <b style="color:#ffcf74">${D.fmt(S.totalKills)}마리</b><br>
        보스 처치 : <b style="color:#ff9b6b">${D.fmt(S.bosses)}회</b><br>
        환생 : <b style="color:#d3a6ff">${S.rebirthCount}회</b><br>
        플레이 시간 : <b style="color:#e6ddf6">${Math.floor((S.playTime || 0) / 60)}분</b>
      </div>
      <h3>게임 정보</h3>
      <p style="font-size:9px;color:#7f74a0;line-height:1.6;margin:0">
        대마법사 봉식 1.0 · 방치형 자동 횡이동 판타지<br>
        모든 그래픽은 인공지능으로 생성한 오리지널 픽셀아트이며, 사운드는 웹 오디오로 실시간 합성됩니다.
      </p>
      <button class="modal-btn ghost" id="btnReset" style="margin-top:12px">기록 초기화</button>
    `);
    const swSound = $('swSound');
    if (swSound) swSound.addEventListener('click', () => {
      S.settings.muted = !S.settings.muted;
      AudioKit.setMuted(S.settings.muted);
      if (!S.settings.muted) { AudioKit.resume(); if (!AudioKit.isMusicOn()) AudioKit.startBgm(); }
      swSound.classList.toggle('on', !S.settings.muted);
      U.markDirty();
    });
    $('swAuto').addEventListener('click', e => {
      S.settings.autoSkill = !S.settings.autoSkill;
      e.currentTarget.classList.toggle('on', S.settings.autoSkill);
      U.markDirty();
    });
    $('swShake').addEventListener('click', e => {
      S.settings.shake = !S.settings.shake;
      Engine.hooks.shakeEnabled = S.settings.shake;
      e.currentTarget.classList.toggle('on', S.settings.shake);
      U.markDirty();
    });
    $('btnReset').addEventListener('click', () => {
      openModal('기록 초기화', `
        <p style="font-size:11px;line-height:1.6;margin:0 0 12px">정말 모든 기록을 지우고 처음부터 시작할까요?<br>
        <span style="color:#ff9b9b">이 작업은 되돌릴 수 없습니다.</span></p>
        <button class="modal-btn" id="doReset">모두 지우기</button>
        <button class="modal-btn ghost" data-close="1" style="margin-top:6px">취소</button>
      `);
      $('doReset').addEventListener('click', () => {
        try { localStorage.removeItem(D.SAVE_KEY); } catch (e) {}
        location.reload();
      });
      document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeModal));
    });
  }

  function openBook() {
    const S = U.S;
    const ids = ['slime', 'skeleton', 'goblin', 'orc', 'lich'];
    const html = '<div class="book-grid">' + ids.map(id => {
      const m = D.MOBS[id];
      const n = S.book[id] || 0;
      return `<div class="book-item ${n ? '' : 'unknown'}">
        <img src="${m.img}" alt="">
        <div>
          <div class="bi-name">${n ? m.name : '???'}</div>
          <div class="bi-cnt">처치 ${D.fmt(n)}</div>
          <div class="bi-lore">${n ? m.lore : '아직 만나지 못한 존재'}</div>
        </div>
      </div>`;
    }).join('') + '</div>' +
      `<h3>수집 현황</h3><p style="font-size:10px;color:#a294c4;margin:0">
        ${ids.filter(i => S.book[i]).length} / ${ids.length} 종 발견 · 총 처치 ${D.fmt(S.totalKills)}마리
      </p>`;
    openModal('몬스터 도감', html);
  }

  function openRank() {
    const S = U.S;
    const rows = D.RANK_BOARD.map(([name, st]) => ({ name, st, me: false }));
    rows.push({ name: '대마법사 봉식 (나)', st: S.bestStage, me: true });
    rows.sort((a, b) => b.st - a.st);
    const html = rows.map((r, i) => `
      <div class="rank-row ${r.me ? 'me' : ''}">
        <div class="rk">${i + 1}</div>
        <div class="nm">${r.name}<span class="fl">${r.me ? '지금 키우는 중' : '명예의 전당'}</span></div>
        <div class="st">${r.st}층</div>
      </div>`).join('');
    openModal('명예의 전당', html +
      `<p style="font-size:9px;color:#7f74a0;margin:10px 0 0">가장 깊이 내려간 마법사 순위입니다. 최고 기록 ${S.bestStage}층.</p>`);
  }

  U.openOffline = function (gold, minutes) {
    openModal('오프라인 보상', `
      <div class="offline-box">
        <div class="big">${D.fmt(gold)}</div>
        <div class="sub">자리를 비운 ${minutes}분 동안 봉식이 계속 싸웠습니다</div>
      </div>
      <button class="modal-btn" id="claimOffline">골드 받기</button>
      <p style="font-size:8.5px;color:#7f74a0;text-align:center;margin:8px 0 0">최대 ${D.OFFLINE_CAP_H}시간까지 보상이 쌓입니다.</p>
    `);
    $('claimOffline').addEventListener('click', () => {
      U.S.gold += gold;
      U.syncHeader();
      closeModal();
      AudioKit.resume();
      if (!U.S.settings.muted && !AudioKit.isMusicOn()) AudioKit.startBgm();
      U.markDirty();
    });
  };

  /* ══════════ 토스트 ══════════ */
  let toastT = null;
  U.toast = function (msg) {
    const t = $('fieldToast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), 1500);
  };

  U.markDirty = function () { U.dirty = true; if (U.onSave) U.onSave(); };

  U.setDeath = function (on, msg) {
    const v = $('deathVeil');
    v.hidden = !on;
    if (msg) $('deathMsg').textContent = msg;
  };

  /* ══════════ 주기 갱신 ══════════ */
  U.tick = function () {
    const S = U.S;
    U.syncHeader();
    if (U.activeTab === 'stats') U.syncStats();
    const st = Engine.status();
    const pill = $('hpPill');
    pill.textContent = '체력 ' + Math.round(st.hp * 100) + '%';
    pill.classList.toggle('low', st.hp < 0.3);
    // 스테이지 정보
    $('stageDungeon').textContent = D.themeFor(S.stage).name + ' ' + S.stage + '층';
    $('stageName').textContent = D.stageRoom(S.stage, S.wave >= 4 ? D.bossForStage(S.stage) : null);
    const need = st.need || 1;
    const p = Math.min(1, (st.kills || 0) / need);
    $('waveFill').style.width = (S.wave >= 4 ? (st.boss ? 100 - 0 : 0) : p * 100) + '%';
    $('waveText').textContent = S.wave >= 4
      ? '보스전 · ' + D.MOBS[D.bossForStage(S.stage)].name
      : `웨이브 ${S.wave + 1}/5 · 처치 ${st.kills}/${need}`;
    const nodes = document.querySelectorAll('#waveTrack i');
    nodes.forEach(n => {
      const w = parseInt(n.dataset.w, 10);
      n.classList.toggle('done', w < S.wave);
      n.classList.toggle('now', w === S.wave);
    });
    U.tickSlots();
  };

  window.UI = U;
})();
