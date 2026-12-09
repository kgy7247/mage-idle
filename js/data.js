/* ══════════════════════════════════════════
   data.js — 대마법사 봉식 : 데이터·밸런스·저장
   ══════════════════════════════════════════ */
(function () {
  'use strict';

  const SAVE_KEY = 'mage_idle_bongshik_v1';
  const SAVE_VERSION = 1;
  const OFFLINE_CAP_H = 8;

  /* ── 숫자 표기 : 만 / 억 / 조 / 경 / 해 ── */
  const UNITS = [
    [1e24, '자'], [1e20, '해'], [1e16, '경'], [1e12, '조'], [1e8, '억'], [1e4, '만'],
  ];
  function fmt(n) {
    if (n === Infinity) return '∞';
    if (!isFinite(n) || isNaN(n)) return '0';
    if (n < 0) return '-' + fmt(-n);
    if (n < 1000) return Math.floor(n).toString();
    if (n < 1e4) return Math.floor(n).toLocaleString('en-US');
    for (let i = 0; i < UNITS.length; i++) {
      const v = UNITS[i][0], u = UNITS[i][1];
      if (n >= v) {
        const x = n / v;
        const s = x >= 100 ? Math.floor(x).toString()
          : x >= 10 ? (Math.floor(x * 10) / 10).toFixed(1)
            : (Math.floor(x * 100) / 100).toFixed(2);
        return s.replace(/\.0+$/, '') + u;
      }
    }
    return Math.floor(n).toLocaleString('en-US');
  }
  function pct(x, d) { return (x * 100).toFixed(d === undefined ? 1 : d).replace(/\.0$/, '') + '%'; }

  /* ── 스탯 ── */
  const STATS = [
    {
      id: 'atk', name: '공격력', icon: 'assets/st_atk.png', base: 6, mul: 1.22,
      desc: '기본 마법탄과 모든 마법의 위력',
      value: v => 4 * Math.pow(1.30, v), valText: v => '공격력 ' + fmt(4 * Math.pow(1.30, v)),
    },
    {
      id: 'hp', name: '체력', icon: 'assets/st_hp.png', base: 10, mul: 1.20,
      desc: '쓰러지지 않고 버티는 힘',
      value: v => 60 * Math.pow(1.26, v), valText: v => '체력 ' + fmt(60 * Math.pow(1.26, v)),
    },
    {
      id: 'mp', name: '마력', icon: 'assets/st_mp.png', base: 12, mul: 1.20,
      desc: '마법을 퍼붓는 마나의 총량',
      value: v => 20 * Math.pow(1.22, v), valText: v => '마력 ' + fmt(20 * Math.pow(1.22, v)),
    },
    {
      id: 'crit', name: '치명타 확률', icon: 'assets/st_crit.png', base: 30, mul: 1.40, max: 45,
      desc: '강력한 한 방이 터질 확률',
      value: v => 5 + 1.1 * v, valText: v => '확률 ' + (5 + 1.1 * v).toFixed(1) + '%',
    },
    {
      id: 'critDmg', name: '치명타 피해', icon: 'assets/st_critdmg.png', base: 35, mul: 1.35,
      desc: '치명타가 터질 때의 추가 피해',
      value: v => 150 + 12 * v, valText: v => '피해 ' + (150 + 12 * v).toFixed(0) + '%',
    },
    {
      id: 'spd', name: '공격속도', icon: 'assets/st_spd.png', base: 20, mul: 1.32, max: 40,
      desc: '마법탄을 쏘는 속도',
      value: v => v, valText: v => '속도 +' + (5.5 * v).toFixed(1) + '%',
    },
  ];
  const STAT_BY_ID = {};
  STATS.forEach(s => { STAT_BY_ID[s.id] = s; });
  function statCost(st, lv) { return Math.ceil(st.base * Math.pow(st.mul, lv)); }

  /* ── 마법 ── */
  const SKILLS = [
    {
      id: 'fireball', name: '파이어볼', icon: 'assets/sk_fire.png', unlock: 0,
      cd: 3.4, mp: 6, dmg: 2.8, aoe: 0.55, color: '#ff8a3d',
      desc: '불타는 구체를 발사해 적 하나와 그 주변에 피해를 줍니다.',
      flavor: '봉식의 첫 마법. 손끝에서 피어난 불씨가 어둠을 밀어낸다.',
    },
    {
      id: 'bolt', name: '체인 라이트닝', icon: 'assets/sk_bolt.png', unlock: 800, gem: 40,
      cd: 6.5, mp: 14, dmg: 2.0, chains: 3, color: '#7fd0ff',
      desc: '번개가 튕겨나가며 최대 3명의 적을 연쇄 강타합니다.',
      flavor: '하늘의 분노를 빌려온 마법. 튕길 때마다 지직, 소리가 난다.',
    },
    {
      id: 'frost', name: '프로스트 노바', icon: 'assets/sk_frost.png', unlock: 12000, gem: 90,
      cd: 10, mp: 20, dmg: 1.5, aoeAll: true, slow: 0.45, slowDur: 3.5, color: '#8fe9ff',
      desc: '얼음 파동이 퍼져 모든 적에게 피해를 주고 3.5초간 느려지게 합니다.',
      flavor: '발밑에서부터 시간이 얼어붙는다.',
    },
    {
      id: 'beam', name: '아케인 빔', icon: 'assets/sk_beam.png', unlock: 150000, gem: 150,
      cd: 7.5, mp: 26, dmg: 4.6, pierce: true, color: '#c89bff',
      desc: '정교한 마력 광선을 관통 발사해 일직선의 적을 꿰뚫습니다.',
      flavor: '지팡이 끝의 보랏빛이 곧게 뻗어 나간다.',
    },
    {
      id: 'meteor', name: '메테오 샤워', icon: 'assets/sk_meteor.png', unlock: 1800000, gem: 240,
      cd: 17, mp: 40, dmg: 3.4, aoeAll: true, hits: 4, color: '#ff6b3d',
      desc: '하늘에서 유성이 쏟아져 모든 적을 4번 강타합니다.',
      flavor: '던전 천장이 붉게 물든다. 어디로 도망쳐도 늦었다.',
    },
    {
      id: 'storm', name: '마력 폭풍', icon: 'assets/sk_storm.png', unlock: 22000000, gem: 360,
      cd: 22, mp: 55, dmg: 2.6, aoeAll: true, hits: 6, color: '#b57bff',
      desc: '마력의 소용돌이를 일으켜 모든 적을 6번 휩쓸어 버립니다.',
      flavor: '대마법사가 진짜로 노했을 때 일어나는 일.',
    },
  ];
  const SKILL_BY_ID = {};
  SKILLS.forEach(s => { SKILL_BY_ID[s.id] = s; });
  function skillUpCost(sk, lv) {
    if (sk.unlock <= 0) return Math.ceil(300 * Math.pow(2.15, lv - 1));
    return Math.ceil(sk.unlock * 0.6 * Math.pow(2.25, lv - 1));
  }

  /* ── 장비·유물 ── */
  const GEAR = [
    { id: 'staff', name: '지팡이', icon: 'assets/gr_staff.png', base: 18, mul: 1.26, per: 0.12, art: 0.25, stat: 'atk', text: '공격력', unit: '%' },
    { id: 'hat', name: '모자', icon: 'assets/gr_hat.png', base: 22, mul: 1.26, per: 0.05, art: 0.10, stat: 'skill', text: '마법 피해', unit: '%' },
    { id: 'robe', name: '로브', icon: 'assets/gr_robe.png', base: 24, mul: 1.26, per: 0.12, art: 0.20, stat: 'hp', text: '체력', unit: '%' },
    { id: 'amulet', name: '목걸이', icon: 'assets/gr_amulet.png', base: 30, mul: 1.26, per: 0.07, art: 0.12, stat: 'gold', text: '골드', unit: '%' },
    { id: 'ring', name: '반지', icon: 'assets/gr_ring.png', base: 30, mul: 1.26, per: 0.06, art: 0.12, stat: 'critdmg', text: '치명타 피해', unit: '%' },
    { id: 'boots', name: '부츠', icon: 'assets/gr_boots.png', base: 26, mul: 1.26, per: 0.03, art: 0.06, stat: 'spd', text: '공격속도', unit: '%' },
  ];
  const GEAR_BY_ID = {};
  GEAR.forEach(g => { GEAR_BY_ID[g.id] = g; });
  function gearCost(g, lv) { return Math.ceil(g.base * Math.pow(g.mul, lv)); }
  const SUMMON_COST = 40;
  const ART_MAX = 5;

  /* ── 환생 영구 강화 ── */
  const RB_UPGRADES = [
    { id: 'atk', name: '공격력 배율', desc: '영구 공격력 +30%', max: 99, cost: lv => 1 + lv, gain: 'x' },
    { id: 'gold', name: '골드 배율', desc: '영구 골드 획득 +25%', max: 99, cost: lv => 1 + lv },
    { id: 'start', name: '시작 층', desc: '환생 시 시작 층 +2', max: 8, cost: lv => 3 + lv * 2 },
    { id: 'crit', name: '치명타 확률', desc: '영구 치명타 확률 +2%', max: 15, cost: lv => 2 + lv },
    { id: 'cdr', name: '스킬 가속', desc: '마법 쿨타임 -4%', max: 12, cost: lv => 2 + lv },
  ];
  const REBIRTH_STAGE_REQ = 10;

  /* ── 스테이지 ── */
  const THEMES = [
    {
      bg: 'assets/bg_dungeon.png', name: '지하 감옥',
      rooms: ['슬라임 소굴', '해골 군단의 회랑', '고블린 야영지', '오크 진지', '리치의 방', '봉인된 제단'],
    },
    {
      bg: 'assets/bg_cave.png', name: '수정 동굴',
      rooms: ['결정 수액 웅덩이', '해골 광부의 갱도', '고블린 채굴지', '오크 감독관 구역', '리치의 수정관', '심연의 제단'],
    },
  ];
  function themeFor(stage) {
    const t = THEMES[Math.floor((stage - 1) / 6) % THEMES.length];
    return t;
  }
  function stageRoom(stage, bossKind) {
    const t = themeFor(stage);
    if (bossKind === 'lich') return t.rooms[4];
    if (bossKind) return t.rooms[3].replace('오크 진지', '오크 군주의 진지');
    return t.rooms[Math.min(3, Math.floor((stage - 1) % 4))];
  }

  /* ── 몬스터 ── */
  const MOBS = {
    slime: {
      id: 'slime', name: '슬라임', img: 'assets/mon_slime.png', h: 46, hpMul: 0.85, atkMul: 0.8,
      goldMul: 1.0, speed: 52,
      lore: '던전 바닥에 스며든 마력이 뭉친 것. 끈적하지만 귀엽다.',
    },
    skeleton: {
      id: 'skeleton', name: '스켈레톤 병사', img: 'assets/mon_skeleton.png', h: 92, hpMul: 1.05, atkMul: 1.0,
      goldMul: 1.2, speed: 44,
      lore: '한때 성을 지키던 기사. 지금은 명령도 주인도 잊은 채 검만 휘두른다.',
    },
    goblin: {
      id: 'goblin', name: '고블린 약탈자', img: 'assets/mon_goblin.png', h: 84, hpMul: 0.95, atkMul: 1.25,
      goldMul: 1.4, speed: 58,
      lore: '반짝이는 것이라면 뭐든 훔친다. 골드 냄새를 맡고 달려온다.',
    },
    orc: {
      id: 'orc', name: '오크 군주 그로쉬', img: 'assets/boss_orc.png', h: 148, hpMul: 1.0, atkMul: 1.45,
      goldMul: 12, speed: 36, boss: true,
      lore: '던전 깊은 곳의 오크 부족을 이끄는 거구. 도끼에 새겨진 해골은 그의 전적이다.',
    },
    lich: {
      id: 'lich', name: '리치 왕 모르투스', img: 'assets/boss_lich.png', h: 150, hpMul: 1.15, atkMul: 1.3,
      goldMul: 16, speed: 32, boss: true,
      lore: '불멸을 얻은 대마법사의 잔해. 봉식이 언젠가 닿을지도 모르는 마지막 모습.',
    },
  };
  function mobsForStage(stage) {
    if (stage <= 2) return ['slime', 'slime', 'skeleton'];
    if (stage <= 4) return ['skeleton', 'slime', 'skeleton'];
    if (stage <= 6) return ['goblin', 'skeleton', 'slime'];
    return ['goblin', 'skeleton', 'slime'];
  }
  function bossForStage(stage) { return stage % 5 === 0 ? 'lich' : 'orc'; }
  function mobHp(stage, wave, def) {
    const base = 6 * Math.pow(1.55, stage - 1);
    return Math.max(4, Math.round(base * def.hpMul * (1 + 0.10 * wave)));
  }
  function bossHp(stage, def) {
    return Math.max(24, Math.round(55 * Math.pow(1.60, stage - 1) * def.hpMul));
  }
  function mobAtk(stage, def) {
    return 1.0 * Math.pow(1.28, stage - 1) * def.atkMul;
  }
  function mobGold(stage, wave, def) {
    return 3.2 * Math.pow(1.50, stage - 1) * def.goldMul * (1 + 0.08 * wave);
  }
  function mobExp(stage, def) { return 2.2 * Math.pow(1.42, stage - 1) * (def.boss ? 10 : 1); }
  function waveSize(stage, wave) { return Math.min(8, 4 + Math.floor(stage / 6) + (wave > 1 ? 1 : 0)); }

  /* ── 퀘스트 ── */
  const QUESTS = [
    { id: 'hunt', title: '몬스터 사냥', target: 15, reward: 'gem', amount: 30, desc: '몬스터 15마리 처치' },
    { id: 'boss', title: '보스 처치', target: 1, reward: 'gold', amount: 0, desc: '보스 1회 처치' },
    { id: 'upgrade', title: '강화의 달인', target: 20, reward: 'gem', amount: 50, desc: '스탯 강화 20회' },
    { id: 'cast', title: '마법 연구', target: 12, reward: 'gold', amount: 0, desc: '마법 12회 시전' },
    { id: 'clear', title: '층 돌파', target: 2, reward: 'gem', amount: 80, desc: '스테이지 2회 돌파' },
  ];

  /* ── 칭호 ── */
  const RANKS = [
    [1, '견습 마법사'], [10, '정식 마법사'], [25, '상급 마법사'],
    [50, '대마법사'], [100, '전설의 대마법사'], [200, '봉식 그 자체'],
  ];
  function rankFor(lv) {
    let r = RANKS[0][1];
    for (const [n, t] of RANKS) if (lv >= n) r = t;
    return r;
  }
  const RANK_BOARD = [
    ['아카데미아의 세라핌', 214], ['흑탑의 주인 카르멘', 187], ['불꽃술사 도윤', 165],
    ['서리마법사 하린', 143], ['폭풍의 지크', 128], ['고서지기 무명', 112],
    ['은빛 지팡이 유진', 96], ['달빛 마도사 리아', 81], ['수정탑의 노인', 67],
    ['견습생 민준', 42], ['두더지 마법사', 25], ['마법서 도둑', 12],
  ];

  /* ── 상태 ── */
  function newState() {
    const s = {
      v: SAVE_VERSION,
      level: 1, exp: 0,
      gold: 0, gems: 60, stones: 0,
      stage: 1, wave: 0, waveKills: 0, bestStage: 1,
      totalKills: 0, bosses: 0, upgrades: 0, casts: 0, clears: 0,
      stats: {}, skills: {}, gear: {}, art: {}, rebirth: {},
      equipped: ['fireball'],
      auto: true,
      quest: { idx: 0, cycle: 0, prog: 0 },
      book: {},
      settings: { muted: false, shake: true, autoSkill: true },
      playTime: 0, lastSave: Date.now(), startedAt: Date.now(),
      offlinePending: null,
      seenOffline: false,
    };
    STATS.forEach(st => { s.stats[st.id] = 0; });
    SKILLS.forEach(sk => { s.skills[sk.id] = { lv: sk.unlock > 0 ? 0 : 1, unlocked: sk.unlock <= 0, cd: 0 }; });
    GEAR.forEach(g => { s.gear[g.id] = 0; s.art[g.id] = 0; });
    RB_UPGRADES.forEach(u => { s.rebirth[u.id] = 0; });
    CHAPTER_START(s);
    return s;
  }
  function CHAPTER_START(s) { s.rebirthCount = 0; }

  function save(s) {
    try {
      s.lastSave = Date.now();
      localStorage.setItem(SAVE_KEY, JSON.stringify(s));
      return true;
    } catch (e) { return false; }
  }
  function load() {
    let raw = null;
    try { raw = localStorage.getItem(SAVE_KEY); } catch (e) { raw = null; }
    if (!raw) return null;
    try {
      const s = JSON.parse(raw);
      if (!s || typeof s !== 'object' || s.v !== SAVE_VERSION) return null;
      // 보정: 새 항목 누락 방어
      const base = newState();
      const merged = Object.assign(base, s);
      merged.stats = Object.assign(base.stats, s.stats || {});
      merged.gear = Object.assign(base.gear, s.gear || {});
      merged.art = Object.assign(base.art, s.art || {});
      merged.rebirth = Object.assign(base.rebirth, s.rebirth || {});
      merged.settings = Object.assign(base.settings, s.settings || {});
      merged.skills = s.skills || {};
      SKILLS.forEach(sk => {
        if (!merged.skills[sk.id]) merged.skills[sk.id] = { lv: sk.unlock > 0 ? 0 : 1, unlocked: sk.unlock <= 0, cd: 0 };
        else merged.skills[sk.id].cd = 0;
      });
      merged.quest = Object.assign(base.quest, s.quest || {});
      merged.equipped = (s.equipped || ['fireball']).filter(id => SKILL_BY_ID[id]).slice(0, 3);
      if (!merged.equipped.length) merged.equipped = ['fireball'];
      return merged;
    } catch (e) { return null; }
  }

  /* ── 파생 능력치 ── */
  function derive(s) {
    const lvB = 1 + 0.03 * (s.level - 1);
    const atkBonus = 0.12 * s.gear.staff + 0.25 * s.art.staff + 0.30 * s.rebirth.atk;
    const dmgMul = (1 + atkBonus) * lvB;
    const maxHp = 60 * Math.pow(1.26, s.stats.hp) * (1 + 0.12 * s.gear.robe + 0.20 * s.art.robe + 0.02 * (s.level - 1));
    const maxMp = 20 * Math.pow(1.22, s.stats.mp) * (1 + 0.10 * s.gear.hat + 0.10 * s.art.hat);
    const crit = Math.min(0.75, 0.05 + 0.011 * s.stats.crit + 0.02 * s.rebirth.crit);
    const critDmg = 1.5 + 0.12 * s.stats.critDmg + 0.06 * s.gear.ring + 0.12 * s.art.ring;
    const spdMul = 1 + 0.055 * s.stats.spd + 0.03 * s.gear.boots + 0.06 * s.art.boots;
    const cdr = Math.max(0.35, 1 - 0.04 * s.rebirth.cdr);
    const atkInterval = Math.max(0.12, (0.62 / spdMul) * cdr);
    const goldMul = (1 + 0.07 * s.gear.amulet + 0.12 * s.art.amulet + 0.25 * s.rebirth.gold) * (1 + 0.02 * (s.level - 1));
    const skillMul = (1 + 0.05 * s.gear.hat + 0.10 * s.art.hat) * (1 + 0.15 * 0);
    const atk = 4 * Math.pow(1.30, s.stats.atk) * dmgMul;
    const mpRegen = maxMp * 0.055 + 0.6;
    return { atk, maxHp, maxMp, crit, critDmg, atkInterval, goldMul, skillMul, cdr, mpRegen, dmgMul };
  }

  function expNeed(lv) { return Math.ceil(18 * Math.pow(1.32, lv - 1)); }
  function stoneGain(bestStage, stage) {
    const st = Math.max(bestStage, stage);
    if (st < REBIRTH_STAGE_REQ) return 0;
    return Math.max(1, Math.floor(2 * Math.pow(st - 8, 1.7)));
  }

  window.D = {
    SAVE_KEY, OFFLINE_CAP_H, fmt, pct, STATS, STAT_BY_ID, statCost,
    SKILLS, SKILL_BY_ID, skillUpCost, GEAR, GEAR_BY_ID, gearCost, SUMMON_COST, ART_MAX,
    RB_UPGRADES, REBIRTH_STAGE_REQ, themeFor, stageRoom, MOBS, mobsForStage, bossForStage,
    mobHp, bossHp, mobAtk, mobGold, mobExp, waveSize, QUESTS, rankFor, RANK_BOARD,
    newState, save, load, derive, expNeed, stoneGain,
  };
})();
