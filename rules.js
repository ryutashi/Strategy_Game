// 시드2 대륙 전략 — 규칙과 AI (브라우저와 Node 양쪽에서 씀)
(function (root) {
'use strict';
const COST = { castle: { gold: 8 }, port: { gold: 6 }, mine: { gold: 5 }, farm: { gold: 4 }, lumber: { gold: 4 }, trade: { gold: 4 }, magic: { gold: 6 }, inf: { gold: 2 }, pir: { gold: 4 } };
const BNAME = { castle: '성', port: '항구', mine: '광산', farm: '농장', lumber: '벌목지', trade: '교역소', magic: '마법탑' };
const BLIST = ['castle', 'farm', 'lumber', 'trade', 'magic', 'port', 'mine'];
const UNAME = { inf: '군대', pir: '해적선' };
const TNAME = { mount: '산맥', forest: '숲', plain: '평지', desert: '사막', snow: '설원' };
const HOSTILE = '호전형';
const START = { big: { gold: 30, inf: 8 }, mid: { gold: 20, inf: 5 }, small: { gold: 15, inf: 3 } };
// 기획서의 수도 시작 건물 (사용자가 정한 해안/내륙 판정). 공장은 없앰(나중에 버나드 전용 건물로)
const CAPB = {
  sita: ['castle','port'], zino: ['castle','farm'], bern: ['castle','port','farm'], seit: ['castle','farm'],
  moiz: ['castle','port','farm'], ringo: ['castle','farm'], tant: ['castle','farm'], moher: ['castle','mine'],
  saku: ['castle'], lido: ['castle','mine'], band: ['castle','port','farm'], haken: ['castle','farm'],
  porta: ['castle','mine'], raba: ['castle'], roco: ['castle','port','farm'], arsen: ['castle','port','farm'], falc: ['castle','port','farm'],
};
// 난이도: build = AI가 그달 건물을 지을 확률, army = AI가 원하는 군대 크기 배수, aiInc = AI 타리온 수입 배수
const DIFF = {
  veasy: { name: '매우 쉬움', note: 'AI가 건물을 거의 안 짓고 군대만 만든다. 내 시작 타리온 +30.', build: 0.05, maxB: 1, army: 1.3, aiInc: 1, pGold: 30, aiGold: 0 },
  easy: { name: '쉬움', note: 'AI가 건물을 덜 짓는다. 내 시작 타리온 +15.', build: 0.25, maxB: 1, army: 1.1, aiInc: 1, pGold: 15, aiGold: 0 },
  normal: { name: '보통', note: '기본 규칙.', build: 1, army: 1, aiInc: 1, pGold: 0, aiGold: 0 },
  hard: { name: '어려움', note: 'AI 타리온 수입 +25%, AI 시작 타리온 +10, AI 군대 더 많이.', build: 1, army: 1.2, aiInc: 1.25, pGold: 0, aiGold: 10 } };
function dif(S) { return DIFF[S.diff] || DIFF.normal; }
// 나라별 시작 보정 (시타·버나드는 36턴에 군비를 받으므로 약하게, 지노는 조금 강하게)
const ADJ = { sita: { gold: -10, inf: -3 }, bern: { gold: -10, inf: -3 }, seit: { gold: -5, inf: -1 },
  zino: { gold: 30, inf: 7, extra: 4, farm: true } };
const INVADE = { sita: [['moiz','ringo','tant'], ['roco','moher']], bern: [['band','lido','raba','falc'], ['seit','porta']] };
const INV_BONUS = 8; // 36턴 침공 때 지역 하나당 보너스 군대
const MAXT = 60, CAP_STACK = Infinity; // 한 지역 주둔 제한 없음

let D = null;           // 지도 데이터 (data.json)
function setData(d) { D = d; }

// ---------- 난수 (판마다 저장되는 씨앗)
function rnd(S) { let t = (S.seed = (S.seed + 0x6D2B79F5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }

// ---------- 새 게임
function newGame(player, seed, diff) {
  const S = { v: 2, turn: 1, player, diff: DIFF[diff] ? diff : 'normal', seed: seed || (Date.now() & 0x7fffffff), nations: {}, rel: {}, war: {}, pass: {}, nap: {}, ally: {}, truce: {},
    regions: [], seas: [], log: [], pending: [], over: null, flags: {} };
  for (const k in D.nations) {
    const n = D.nations[k], st = START[n.tier];
    const aj = ADJ[k] || {}, df = DIFF[diff] || DIFF.normal;
    S.nations[k] = { gold: st.gold + (aj.gold || 0) + (k === player ? df.pGold : df.aiGold), iron: 0, pers: n.pers, alive: true, cap: n.cap, capOrig: n.cap, cd: {}, warStart: {}, lostAt: {}, gift: -9 };
    S.rel[k] = {}; S.war[k] = {}; S.pass[k] = {}; S.nap[k] = {}; S.ally[k] = {}; S.truce[k] = {};
  }
  for (const a in S.nations) for (const b in S.nations) if (a !== b) S.rel[a][b] = 0;
  const setRel = (a, b, v) => { S.rel[a][b] = S.rel[b][a] = v; };
  setRel('seit', 'band', -40); setRel('zino', 'moher', 60); setRel('zino', 'moiz', 20);
  setRel('tant', 'zino', 20); setRel('tant', 'moiz', 20); // 탄트라: 지노와 모이저 사이에서 중립
  for (const b in S.nations) if (b !== 'falc') setRel('falc', b, -10);
  D.regions.forEach((r, i) => S.regions.push({ owner: r.owner, orig: r.owner, b: [], u: {}, ready: {}, siege: null, took: -99, act: false, pil: false }));
  D.seas.forEach(() => S.seas.push({ f: {} }));
  for (const k in S.nations) {
    const n = S.nations[k], st = START[D.nations[k].tier], r = S.regions[n.cap];
    r.b = CAPB[k].slice();
    const aj = ADJ[k] || {};
    addU(S, n.cap, k, 'inf', st.inf + (aj.inf || 0));
    if (k === 'falc' && D.regions[n.cap].sea.length) addF(S, D.regions[n.cap].sea[0], k, { pir: 3 }); // 팔콘 고유: 해적선
  }
  for (const k in D.bonus) { const bb = D.bonus[k]; for (const [t, ri] of [['mine', bb.mine], ['port', bb.port]]) if (ri != null && !S.regions[ri].b.includes(t)) S.regions[ri].b.push(t); }
  for (const k in ADJ) if (ADJ[k].extra && D.bonus[k] && D.bonus[k].port != null) addU(S, D.bonus[k].port, k, 'inf', ADJ[k].extra); // 지노: 보너스 항구에 수비대
  for (const k in ADJ) if (ADJ[k].farm && D.bonus[k] && D.bonus[k].port != null && !S.regions[D.bonus[k].port].b.includes('farm') && D.regions[D.bonus[k].port].terrain === 'plain') S.regions[D.bonus[k].port].b.push('farm'); // 지노: 지나 평야 농장
  resetReady(S); income(S); log(S, 'info', `${jo(nm(S.player), '으로/로')} 새 게임을 시작했다. 1년 1월.`);
  return S;
}

// ---------- 작은 도구
const nm = k => (D.nations[k] || { name: k }).name;
function jo(w, p) { const c = w.charCodeAt(w.length - 1); const has = c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 !== 0; const rieul = has && (c - 0xAC00) % 28 === 8;
  const [a, b] = p.split('/'); if (p === '으로/로') return w + (has && !rieul ? '으로' : '로'); return w + (has ? a : b); }
const rname = i => D.regions[i].name;
function log(S, kind, text, who, act) { S.logSeq = (S.logSeq || 0) + 1; const e = { id: S.logSeq, t: S.turn, kind, text, who: who || null }; if (act) e.act = act; S.log.push(e); if (S.log.length > 400) S.log.splice(0, S.log.length - 400); }
function dateOf(t) { return `${Math.floor((t - 1) / 12) + 1}년 ${((t - 1) % 12) + 1}월`; }
function addU(S, ri, k, t, c) { const r = S.regions[ri]; r.u[k] = r.u[k] || { inf: 0, cav: 0, sie: 0 }; r.u[k].inf += c; } // 병과는 군대 하나뿐
function uCount(u) { return u ? u.inf + u.cav + u.sie : 0; }
function addF(S, zi, k, o) { const z = S.seas[zi]; const f = z.f[k] = z.f[k] || { inf: 0, pir: 0, mv: 0, pil: false }; for (const x in o) f[x] = (f[x] || 0) + o[x]; return f; }
function fCount(f) { return f ? f.inf + f.pir : 0; }
function resetReady(S) {
  S.regions.forEach(r => { r.ready = {}; for (const k in r.u) r.ready[k] = { inf: r.u[k].inf, cav: r.u[k].cav, cav1: 0, sie: r.u[k].sie }; r.act = false; });
  S.seas.forEach(z => { for (const k in z.f) { const f = z.f[k]; f.mv = f.inf ? 2 : 3; f.pil = false; } });
}
function clean(S) {
  S.regions.forEach(r => { for (const k in r.u) if (uCount(r.u[k]) <= 0) { delete r.u[k]; delete r.ready[k]; } });
  S.seas.forEach(z => { for (const k in z.f) if (fCount(z.f[k]) <= 0) delete z.f[k]; });
}
const atWar = (S, a, b) => a !== b && S.war[a] && S.war[a][b] != null;
const allied = (S, a, b) => a !== b && S.ally[a] && S.ally[a][b];
function relAdd(S, a, b, v) { if (a === b) return; const x = Math.max(-100, Math.min(100, (S.rel[a][b] || 0) + v)); S.rel[a][b] = S.rel[b][a] = x; }
function canEnter(S, k, ri) { const o = S.regions[ri].owner; return o === k || allied(S, k, o) || S.pass[k][o] || atWar(S, k, o); }
function owned(S, k) { const a = []; S.regions.forEach((r, i) => { if (r.owner === k) a.push(i); }); return a; }
function armySize(S, k) { let n = 0; S.regions.forEach(r => n += uCount(r.u[k])); S.seas.forEach(z => { n += fCount(z.f[k]); }); return n; }
function regIncome(S, ri) { const r = S.regions[ri], t = D.regions[ri].terrain; if (r.pil) return 0; let g = t === 'desert' ? 0 : 1; if (S.nations[r.owner] && S.nations[r.owner].cap === ri) g += 2; for (const b of r.b) if (b !== 'castle') g += 2; return g; } // 수도 +2, 성 말고 건물은 모두 타리온 +2
function incomeOf(S, k) { let g = 0; S.regions.forEach((r, i) => { if (r.owner === k) g += regIncome(S, i); }); const a = armySize(S, k), fr = Math.min(a, (S.nations[k] && S.nations[k].free) || 0); return { gold: g, upkeep: a - fr, free: fr }; } // free: 유지비 없는 부대(침공 보너스)
function power(S, k) { return owned(S, k).length + armySize(S, k) + incomeOf(S, k).gold; }
function neighbors(S, k) { const s = new Set(); S.regions.forEach((r, i) => { if (r.owner !== k) return; for (const j of D.regions[i].adj) { const o = S.regions[j].owner; if (o !== k) s.add(o); } }); return [...s]; }
function income(S) {
  for (const k in S.nations) {
    const n = S.nations[k]; if (!n.alive) continue;
    if (n.free) n.free = Math.min(n.free, armySize(S, k)); // 부대가 줄면 유지비 없는 몫도 그만큼까지만
    const inc = incomeOf(S, k); n.gold += (k === S.player ? inc.gold : Math.round(inc.gold * dif(S).aiInc)) - inc.upkeep;
    let lost = 0;
    while (n.gold < 0) { if (!disband(S, k)) { n.gold = 0; break; } n.gold += 1; lost++; }
    if (lost && k === S.player) log(S, 'bad', `타리온이 모자라 유닛 ${lost}개를 해산했다.`);
  }
  S.regions.forEach(r => r.pil = false);
}
// 플레이어가 고른 유닛 해산 (돌려받는 것 없음, 유지비만 줄어든다)
function disbandUnits(S, k, ri, m) {
  const r = S.regions[ri], u = r.u[k]; if (!u || !uCount(u)) return '여기에는 우리 군대가 없다';
  const c = m.inf || 0; if (c <= 0) return '해산할 군대를 고르세요'; if (c > u.inf) return '해산할 수가 너무 많다';
  u.inf -= c; if (r.ready[k]) r.ready[k].inf = Math.max(0, r.ready[k].inf - c);
  clean(S); log(S, 'info', `${rname(ri)}에서 군대 ${c}부대를 해산했다.`, [k]); return null;
}
function disbandSea(S, k, zi, m) {
  const f = S.seas[zi].f[k]; if (!f) return '여기에는 우리 부대가 없다';
  const a = m.inf || 0, p = m.pir || 0; if (a < 0 || p < 0 || a > f.inf || p > f.pir) return '해산할 수가 맞지 않다'; if (!a && !p) return '해산할 부대를 고르세요';
  f.inf -= a; f.pir -= p; clean(S); log(S, 'info', `바다에서 ${unitText({ inf: a, pir: p })}를 해산했다.`, [k]); return null;
}
function unitText(m) { const a = []; if (m.inf) a.push(`군대 ${m.inf}부대`); if (m.pir) a.push(`해적선 ${m.pir}척`); return a.join(', '); }
function disband(S, k) {
  let best = -1, bc = 0;
  S.regions.forEach((r, i) => { const c = uCount(r.u[k]); if (c > bc) { bc = c; best = i; } });
  if (best >= 0) { S.regions[best].u[k].inf--; clean(S); return true; }
  for (const z of S.seas) { const f = z.f[k]; if (f) { if (f.inf) f.inf--; else f.pir--; clean(S); return true; } }
  return false;
}

// ---------- 건설과 모집
function canBuild(S, k, ri, b) {
  const r = S.regions[ri], dr = D.regions[ri], n = S.nations[k];
  if (r.owner !== k) return '내 땅이 아니다';
  if (r.act) return '이 지역은 이번 달에 이미 행동했다';
  if (r.b.includes(b)) return '이미 있다';
  if (b === 'port' && !dr.coastal) return '해안 지역에만 지을 수 있다';
  if (b === 'mine' && dr.terrain !== 'mount') return '산맥 지역에만 지을 수 있다';
  if (b === 'farm' && dr.terrain !== 'plain') return '평지 지역에만 지을 수 있다';
  if (b === 'lumber' && dr.terrain !== 'forest') return '숲 지역에만 지을 수 있다';
  if (b === 'trade' && dr.terrain !== 'desert') return '사막 지역에만 지을 수 있다';
  if (b === 'magic' && dr.terrain !== 'snow') return '설원 지역에만 지을 수 있다';
  if (!BNAME[b]) return '없는 건물이다';
  if (b === 'castle' && ri !== n.cap) return '성은 수도에만 지을 수 있다';
  if (n.gold < COST[b].gold) return '타리온이 모자라다';
  return null;
}
function build(S, k, ri, b) { const e = canBuild(S, k, ri, b); if (e) return e; S.nations[k].gold -= COST[b].gold; S.regions[ri].b.push(b); S.regions[ri].act = true; if (k === S.player) log(S, 'good', `${rname(ri)}에 ${jo(BNAME[b], '을/를')} 지었다.`); return null; }
function canRecruit(S, k, ri, t, c) {
  const r = S.regions[ri], n = S.nations[k], cost = COST[t];
  if (!UNAME[t]) return '없는 병과다';
  if (r.owner !== k) return '내 땅이 아니다';
  if (r.act) return '이 지역은 이번 달에 이미 행동했다';
  if (t === 'pir' && k !== 'falc') return '해적선은 팔콘만 만든다';
  if (t === 'pir' && !r.b.includes('port')) return '항구가 있어야 한다';
  if (n.gold < cost.gold * c) return '타리온이 모자라다';
  return null;
}
function recruit(S, k, ri, t, c) {
  const e = canRecruit(S, k, ri, t, c); if (e) return e;
  S.nations[k].gold -= COST[t].gold * c;
  if (t === 'pir') { const z = D.regions[ri].sea[0], had = S.seas[z].f[k]; const f = addF(S, z, k, { pir: c }); if (!had) f.mv = 0; }
  else addU(S, ri, k, 'inf', c);
  S.regions[ri].act = true;
  if (k === S.player) log(S, 'good', `${rname(ri)}에서 ${UNAME[t]} ${c}${t === 'pir' ? '척' : '부대'}을 모았다.`);
  return null;
}

// ---------- 이동과 전투
function moveCost(ri) { const t = D.regions[ri].terrain; return t === 'mount' || t === 'desert' ? 2 : 1; }
function canMove(S, k, a, b) {
  if (!D.regions[a].adj.includes(b)) return '이웃 지역이 아니다';
  if (!canEnter(S, k, b)) { const o = S.regions[b].owner; return `${nm(o)}의 땅이다. 통행권·동맹·전쟁이 필요하다`; }
  return null;
}
// 이번 달 움직일 수 있는 군대 수 (전투·해산으로 줄어든 실제 병력을 넘지 않게)
function movable(S, k, a, b) {
  const rd = S.regions[a].ready[k], u = S.regions[a].u[k]; if (!rd || !u) return { inf: 0 };
  return { inf: Math.max(0, Math.min(rd.inf, u.inf)) };
}
function move(S, k, a, b, m) {
  const e = canMove(S, k, a, b); if (e) return e;
  const c = m.inf || 0; if (c <= 0) return '군대 수를 고르세요';
  if (c > movable(S, k, a, b).inf) return '움직일 수 있는 군대가 모자라다';
  S.regions[a].ready[k].inf -= c; S.regions[a].u[k].inf -= c; addU(S, b, k, 'inf', c);
  clean(S); arrive(S, k, b, a); return null;
}
function enemiesIn(S, k, ri) { const r = S.regions[ri], o = []; for (const x in r.u) if (atWar(S, k, x) && uCount(r.u[x])) o.push(x); return o; }
function terrainDef(ri) { const t = D.regions[ri].terrain; return t === 'mount' ? 1.5 : t === 'forest' ? 1.25 : 1; }
function arrive(S, k, ri, from) {
  const r = S.regions[ri];
  const foes = enemiesIn(S, k, ri);
  if (foes.length) battle(S, k, ri, foes, from);
  if (!r.u[k] || !uCount(r.u[k])) return;
  if (atWar(S, k, r.owner) && !enemiesIn(S, k, ri).length) {
    capture(S, k, ri); // 성은 전투 때 방어력 2배만 준다 (포위 없음)
  }
}
function battle(S, k, ri, foes, from) {
  const r = S.regions[ri], a = r.u[k];
  const terr = terrainDef(ri) * (foes.includes(r.owner) ? bldDef(r) : 1);
  const atk = a.inf * (1 + rnd(S) * 0.5);
  let dsum = 0; for (const f of foes) dsum += r.u[f].inf * 1.5;
  const def = dsum * terr * (1 + rnd(S) * 0.5);
  const side = `${nm(k)} → ${rname(ri)}`;
  if (atk > def) {
    for (const f of foes) { const u = r.u[f]; takeLoss(u, Math.ceil(uCount(u) / 2)); retreat(S, f, ri); }
    takeLoss(a, Math.floor(uCount(a) / 4));
    log(S, 'war', `전투 승리: ${side} (${foes.map(nm).join('·')} 패퇴)`, [k, ...foes]);
  } else {
    takeLoss(a, Math.ceil(uCount(a) / 2));
    for (const f of foes) takeLoss(r.u[f], Math.floor(uCount(r.u[f]) / 4));
    log(S, 'war', `전투 패배: ${side} (${foes.map(nm).join('·')} 방어 성공)`, [k, ...foes]);
    const left = r.u[k]; if (left && uCount(left)) {
      if (from && from.sea != null) { addF(S, from.sea, k, { inf: left.inf }); delete r.u[k]; } // 상륙 실패: 바다로 물러남
      else { const back = from != null && canEnter(S, k, from) && !enemiesIn(S, k, from).length ? from : null; if (back != null) { addU(S, back, k, 'inf', left.inf); delete r.u[k]; } else retreat(S, k, ri); } // 진 공격군은 그 자리에 남지 않는다
    }
  }
  clean(S);
}
function takeLoss(u, n) { u.inf = Math.max(0, u.inf - n); }
function retreat(S, f, ri) {
  const u = S.regions[ri].u[f]; if (!u || !uCount(u)) return;
  const back = D.regions[ri].adj.find(j => S.regions[j].owner === f || allied(S, f, S.regions[j].owner));
  if (back != null) addU(S, back, f, 'inf', u.inf);
  delete S.regions[ri].u[f];
}
function capture(S, k, ri) {
  const r = S.regions[ri], old = r.owner; if (old === k) return;
  r.owner = k; r.siege = null; r.took = S.turn;
  S.nations[k].lostAt = S.nations[k].lostAt || {};
  S.nations[old].lostAt[k] = (S.nations[old].lostAt[k] || 0) + 1;
  log(S, 'war', `${jo(nm(k), '이/가')} ${jo(rname(ri), '을/를')} 점령했다.`, [k, old]);
  for (const x in r.u) if (x !== k && !allied(S, k, x)) retreat(S, x, ri);
  const on = S.nations[old];
  if (on.cap === ri) {
    const rest = owned(S, old);
    if (rest.length) { on.cap = rest.reduce((b, i) => regIncome(S, i) > regIncome(S, b) ? i : b, rest[0]); log(S, 'war', `${jo(nm(old), '은/는')} 수도를 ${jo(rname(on.cap), '으로/로')} 옮겼다.`, [old]); }
  }
  if (!owned(S, old).length) eliminate(S, old, k);
}
function eliminate(S, k, by) {
  const n = S.nations[k]; n.alive = false;
  for (const x in S.nations) { delete S.war[x][k]; delete S.war[k][x]; delete S.ally[x][k]; delete S.ally[k][x]; delete S.pass[x][k]; delete S.nap[x][k]; }
  S.regions.forEach(r => { delete r.u[k]; delete r.ready[k]; }); S.seas.forEach(z => delete z.f[k]);
  log(S, 'war', `${jo(nm(k), '이/가')} ${nm(by)}에게 멸망했다.`, [k, by]);
}

// ---------- 행군 명령: 먼 지역을 고르면 매달 한 칸씩 알아서 간다 (r.go[k] = 목표 지역)
function pathNext(S, k, from, to) {
  if (from === to) return null;
  const prev = new Map([[from, -1]]), q = [from];
  while (q.length) { const x = q.shift(); if (x === to) { let c = x; while (prev.get(c) !== from) c = prev.get(c); return c; }
    for (const j of D.regions[x].adj) if (!prev.has(j) && canEnter(S, k, j)) { prev.set(j, x); q.push(j); } }
  return null;
}
function goStep(S, k, ri, to, n) {
  const r = S.regions[ri]; if (!r.u[k] || !uCount(r.u[k])) { if (r.go) delete r.go[k]; return '여기에는 우리 군대가 없다'; }
  const nx = pathNext(S, k, ri, to); if (nx == null) { if (r.go) delete r.go[k]; return '그곳까지 갈 수 있는 길이 없다'; }
  const c = Math.min(n == null ? Infinity : n, movable(S, k, ri, nx).inf);
  if (c <= 0) { r.go = r.go || {}; r.go[k] = to; return null; } // 이번 달엔 못 움직임: 다음 달부터
  const all = c >= r.u[k].inf; move(S, k, ri, nx, { inf: c });
  if (all && r.go) delete r.go[k];
  const d = S.regions[nx]; if (nx !== to && d.u[k] && uCount(d.u[k])) { d.go = d.go || {}; d.go[k] = to; } else if (d.go) delete d.go[k];
  return null;
}
function setOrder(S, k, ri, to, n) {
  if (ri === to) return '같은 지역이다';
  if (pathNext(S, k, ri, to) == null) return '그곳까지 갈 수 있는 길이 없다 (남의 땅은 통행권·동맹·전쟁이 필요)';
  const e = goStep(S, k, ri, to, n); if (e) return e;
  if (k === S.player) log(S, 'info', `${rname(ri)}의 군대에 ${rname(to)} 행군 명령을 내렸다.`, [k]);
  return null;
}
function cancelOrder(S, k, ri) { const r = S.regions[ri]; if (r.go) delete r.go[k]; return null; }
function runOrders(S, k) {
  const list = []; S.regions.forEach((r, i) => { if (r.go && r.go[k] != null) list.push([i, r.go[k]]); });
  for (const [i, to] of list) { const r = S.regions[i]; if (!r.go || r.go[k] !== to) continue; const e = goStep(S, k, i, to); if (e && k === S.player) log(S, 'info', `${rname(i)} → ${rname(to)} 행군을 멈췄다: ${e}`, [k]); }
}
// 이 지역으로 모으기: 적과 맞닿지 않은 곳의 내 군대를 모두 이리로 (수도는 2부대 남김)
function rally(S, k, to) {
  const front = new Set(frontier(S, k)); let n = 0, g = 0;
  S.regions.forEach((r, i) => {
    if (i === to || !r.u[k] || !uCount(r.u[k]) || front.has(i)) return;
    const keep = i === S.nations[k].cap ? 2 : 0, c = r.u[k].inf - keep; if (c <= 0) return;
    if (pathNext(S, k, i, to) == null) return;
    if (!goStep(S, k, i, to, c)) { n += c; g++; }
  });
  if (!g) return '모을 수 있는 군대가 없다 (적과 맞닿은 곳의 군대는 그대로 둔다)';
  log(S, 'info', `${g}곳의 군대 ${n}부대에 ${rname(to)}으로 모이라고 명령했다.`, [k]); return null;
}

// ---------- 바다: 군대는 항구가 있는 내 지역에서만 바다로 나간다. 해적선은 팔콘 전용.
function embark(S, k, ri, zi, m) {
  const r = S.regions[ri], d = D.regions[ri], c = typeof m === 'number' ? m : (m.inf || 0);
  if (r.owner !== k) return '내 땅에서만 바다로 나갈 수 있다';
  if (!r.b.includes('port')) return '항구가 있는 지역에서만 바다로 나갈 수 있다';
  if (!d.sea.includes(zi)) return '이 지역과 닿은 해역이 아니다';
  if (c <= 0) return '군대 수를 고르세요';
  if (c > movable(S, k, ri, ri).inf) return '내보낼 수 있는 군대가 모자라다';
  r.ready[k].inf -= c; r.u[k].inf -= c;
  const had = S.seas[zi].f[k]; const f = addF(S, zi, k, { inf: c }); f.mv = had ? Math.min(f.mv, 1) : 1; f.wait = 0;
  clean(S); if (k === S.player) log(S, 'info', `${rname(ri)} 항구에서 군대 ${c}부대가 바다로 나갔다.`);
  seaBattle(S, k, zi); return null;
}
function sail(S, k, a, b) {
  if (!D.seas[a].adj.includes(b)) return '이웃 해역이 아니다';
  const f = S.seas[a].f[k]; if (!f) return '우리 부대가 없다'; if (f.mv <= 0) return '이번 달에는 더 움직일 수 없다';
  const g = S.seas[b].f[k];
  if (g) { g.inf += f.inf; g.pir += f.pir; g.mv = Math.min(g.mv, f.mv - 1); g.pil = g.pil || f.pil; }
  else { S.seas[b].f[k] = f; f.mv -= 1; }
  delete S.seas[a].f[k];
  seaBattle(S, k, b); return null;
}
function seaBattle(S, k, zi) {
  const z = S.seas[zi];
  for (const x in z.f) {
    const f = z.f[k]; if (!f) return; if (!atWar(S, k, x)) continue; const g = z.f[x];
    const a = (f.inf + f.pir * 2) * (1 + rnd(S) * 0.5), d = (g.inf + g.pir * 2) * (1 + rnd(S) * 0.5);
    const [w, l] = a > d ? [f, g] : [g, f];
    seaLoss(l, Math.ceil(fCount(l) / 2)); seaLoss(w, Math.floor(fCount(w) / 4));
    log(S, 'war', `해전: ${nm(a > d ? k : x)}이(가) 이겼다.`, [k, x]);
    clean(S);
  }
}
function seaLoss(f, n) { while (n > 0 && fCount(f) > 0) { if (f.inf) f.inf--; else f.pir--; n--; } }
function land(S, k, zi, ri, c) {
  if (!D.regions[ri].sea.includes(zi)) return '이 해역과 닿은 지역이 아니다';
  const f = S.seas[zi].f[k]; if (!f || !f.inf) return '내릴 군대가 없다';
  if (f.mv <= 0) return '이번 달에는 더 움직일 수 없다 (다음 달에 상륙)';
  if (!canEnter(S, k, ri)) return `${nm(S.regions[ri].owner)}의 땅이다`;
  const n = Math.min(f.inf, c || f.inf); f.inf -= n; f.mv = 0; f.wait = 0;
  addU(S, ri, k, 'inf', n); clean(S);
  arrive(S, k, ri, { sea: zi }); return null;
}
function pillage(S, k, zi, ri) {
  const f = S.seas[zi].f[k]; if (!f || !f.pir) return '해적선이 있어야 약탈할 수 있다';
  if (f.pil) return '이번 달에 이미 약탈했다';
  if (!D.regions[ri].sea.includes(zi)) return '해역과 닿은 지역이 아니다';
  const o = S.regions[ri].owner; if (o === k || allied(S, k, o)) return '내 편의 땅이다';
  f.pil = true; S.regions[ri].pil = true; S.nations[k].gold += 2 + Math.min(3, f.pir); relAdd(S, k, o, -10);
  log(S, 'war', `${nm(k)} 해적선이 ${rname(ri)} 해안을 약탈했다.`, [k, o], 'pillage'); return null;
}

// ---------- 외교
function cooldown(S, k, t) { const c = S.nations[k].cd[t]; return c != null && S.turn - c < 3; }
function insult(S, k, t, hard) {
  if (cooldown(S, k, t)) return '같은 나라에는 3개월에 한 번만 할 수 있다';
  S.nations[k].cd[t] = S.turn; relAdd(S, k, t, hard ? -20 : -10);
  log(S, 'dip', `${jo(nm(k), '이/가')} ${jo(nm(t), '을/를')} ${hard ? '위협했다' : '모욕했다'}.`, [k, t], hard ? 'threat' : 'insult'); return null;
}
function gift(S, k, t) {
  const n = S.nations[k]; if (n.gold < 10) return '타리온 10이 필요하다'; if (n.gift === S.turn) return '선물은 한 달에 한 번';
  n.gold -= 10; n.gift = S.turn; S.nations[t].gold += 10; relAdd(S, k, t, 10);
  log(S, 'dip', `${jo(nm(k), '이/가')} ${nm(t)}에게 타리온 10을 선물했다.`, [k, t], 'gift'); return null;
}
function declare(S, k, t, scripted) {
  if (atWar(S, k, t)) return '이미 전쟁 중이다';
  if (allied(S, k, t)) return '동맹국이다. 먼저 동맹을 깨야 한다';
  if (S.truce[k][t] != null && S.turn < S.truce[k][t]) return `강화 뒤 ${S.truce[k][t] - S.turn}개월 동안은 선전포고할 수 없다`;
  const just = S.rel[k][t] < -50;
  const napBroken = S.nap[k][t] != null && S.turn < S.nap[k][t];
  if (!just || napBroken) for (const x in S.nations) if (x !== k && S.nations[x].alive) relAdd(S, k, x, napBroken && !just ? -60 : -30);
  delete S.pass[k][t]; delete S.pass[t][k]; delete S.nap[k][t]; delete S.nap[t][k];
  S.war[k][t] = S.war[t][k] = S.turn; S.nations[k].lostAt[t] = 0; S.nations[t].lostAt[k] = 0;
  log(S, 'war', `${jo(nm(k), '이/가')} ${nm(t)}에게 ${just ? '선전포고했다' : '기습 선전포고했다'}.`, [k, t], just ? 'war' : 'surprise');
  // 동맹 참전
  for (const x in S.ally[t]) {
    if (x === k || !S.nations[x].alive || atWar(S, x, k)) continue;
    if (x === S.player) { S.pending.push({ type: 'call', from: t, against: k }); log(S, 'dip', `동맹 ${jo(nm(t), '이/가')} ${jo(nm(k), '과/와')}의 전쟁에 참전을 요청했다.`, [t, x], 'call'); }
    else if (S.nations[x].pers !== '중립형' && !allied(S, x, k)) joinWar(S, x, k, t);
    else { relAdd(S, x, t, -40); log(S, 'dip', `${jo(nm(x), '은/는')} ${nm(t)}의 참전 요청을 거절했다.`, [x, t], 'refuse'); }
  }
  if (t === S.player && !scripted) {}
  return null;
}
function joinWar(S, x, k, t) { S.war[x][k] = S.war[k][x] = S.turn; S.nations[x].lostAt[k] = 0; S.nations[k].lostAt[x] = 0; log(S, 'war', `${jo(nm(x), '이/가')} 동맹 ${jo(nm(t), '을/를')} 도와 ${jo(nm(k), '과/와')} 전쟁에 들어갔다.`, [x, k], 'join'); }
const TREATY = { pass: { need: 20, name: '통행권' }, nap: { need: 40, name: '불가침' }, ally: { need: 70, name: '동맹' } };
function aiAcceptsTreaty(S, t, k, type) {
  const p = S.nations[t].pers, r = S.rel[t][k];
  if (r < TREATY[type].need) return false;
  if (atWar(S, t, k)) return false;
  if (type === 'ally' && p === '중립형') return false;
  if (p === HOSTILE && type !== 'pass') return false;
  return true;
}
function propose(S, k, t, type) {
  if (S.rel[k][t] < TREATY[type].need) return `관계도 ${TREATY[type].need} 이상이 필요하다`;
  if (type === 'ally' && allied(S, k, t)) return '이미 동맹이다';
  if (type === 'pass' && S.pass[k][t]) return '이미 통행권이 있다';
  if (type === 'nap' && S.nap[k][t] != null && S.turn < S.nap[k][t]) return '이미 불가침 중이다';
  if (t === S.player) { if (S.pending.some(p => p.type === 'treaty' && p.from === k)) return null; S.pending.push({ type: 'treaty', from: k, treaty: type }); log(S, 'dip', `${jo(nm(k), '이/가')} ${jo(TREATY[type].name, '을/를')} 제안해 왔다.`, [k, t], 'offer'); return null; }
  if (!aiAcceptsTreaty(S, t, k, type)) { log(S, 'dip', `${jo(nm(t), '이/가')} ${nm(k)}의 ${TREATY[type].name} 제안을 거절했다.`, [k, t]); return 'refused'; }
  sign(S, k, t, type); return null;
}
function sign(S, k, t, type) {
  if (type === 'pass') S.pass[k][t] = S.pass[t][k] = true;
  if (type === 'nap') S.nap[k][t] = S.nap[t][k] = S.turn + 10;
  if (type === 'ally') S.ally[k][t] = S.ally[t][k] = true;
  relAdd(S, k, t, 5);
  log(S, 'dip', `${jo(nm(k), '과/와')} ${jo(nm(t), '이/가')} ${jo(TREATY[type].name, '을/를')} 맺었다.`, [k, t], 'sign');
}
function breakTreaty(S, k, t, type) {
  if (type === 'ally') { if (!allied(S, k, t)) return '동맹이 아니다'; delete S.ally[k][t]; delete S.ally[t][k]; relAdd(S, k, t, -30); }
  if (type === 'pass') { delete S.pass[k][t]; delete S.pass[t][k]; relAdd(S, k, t, -10); }
  log(S, 'dip', `${jo(nm(k), '이/가')} ${jo(nm(t), '과/와')}의 ${jo(TREATY[type].name, '을/를')} 깼다.`, [k, t], 'break'); return null;
}
function aiAcceptsPeace(S, t, k) {
  const lost = S.nations[t].lostAt[k] || 0, gained = S.nations[k].lostAt[t] || 0, dur = S.turn - S.war[t][k];
  if (INVADE[t] && S.flags.invaded && S.nations[t].pers === HOSTILE && dur < 24 && lost < 3) return false; // 침공국은 2년은 버틴다
  return lost >= 2 || dur >= 12 || (gained >= 1 && lost >= gained);
}
function proposePeace(S, k, t) {
  if (!atWar(S, k, t)) return '전쟁 중이 아니다';
  if (t === S.player) { if (S.pending.some(p => p.type === 'peace' && p.from === k)) return null; S.pending.push({ type: 'peace', from: k }); log(S, 'dip', `${jo(nm(k), '이/가')} 강화를 제안해 왔다.`, [k, t], 'offerPeace'); return null; }
  if (!aiAcceptsPeace(S, t, k)) { log(S, 'dip', `${jo(nm(t), '이/가')} 강화를 거절했다.`, [k, t]); return 'refused'; }
  makePeace(S, k, t); return null;
}
function makePeace(S, k, t) {
  delete S.war[k][t]; delete S.war[t][k]; S.truce[k][t] = S.truce[t][k] = S.turn + 10;
  S.regions.forEach((r, i) => { if (r.siege && ((r.siege.n === k && r.owner === t) || (r.siege.n === t && r.owner === k))) r.siege = null;
    for (const x of [k, t]) if (r.u[x] && r.owner !== x && (r.owner === k || r.owner === t) && !allied(S, x, r.owner)) retreat(S, x, i); });
  log(S, 'dip', `${jo(nm(k), '과/와')} ${jo(nm(t), '이/가')} 강화했다.`, [k, t], 'peace');
}
function answer(S, p, yes) {
  const me = S.player;
  if (p.type === 'treaty') { if (yes) sign(S, p.from, me, p.treaty); else { relAdd(S, me, p.from, -5); log(S, 'dip', `${nm(p.from)}의 ${TREATY[p.treaty].name} 제안을 거절했다.`); } }
  if (p.type === 'peace') { if (yes) makePeace(S, p.from, me); else log(S, 'dip', `${nm(p.from)}의 강화 제안을 거절했다.`); }
  if (p.type === 'call') { if (yes && !atWar(S, me, p.against)) joinWar(S, me, p.against, p.from); else if (!yes) { relAdd(S, me, p.from, -40); log(S, 'dip', `${nm(p.from)}의 참전 요청을 거절했다.`); } }
  if (p.type === 'invade') { if (yes) { S.flags.playerInvade = true; log(S, 'war', '대륙 침공에 나서기로 했다.'); } else { S.flags.playerInvade = false; log(S, 'info', '대륙 침공에 나서지 않기로 했다.'); } }
}

// ---------- AI
function frontier(S, k) { // 적과 닿은 내 지역
  const a = []; S.regions.forEach((r, i) => { if (r.owner !== k) return; if (D.regions[i].adj.some(j => atWar(S, k, S.regions[j].owner) || enemiesIn(S, k, j).length)) a.push(i); }); return a;
}
function bfsToward(S, k, from, goal) { // 내가 지날 수 있는 땅으로 goal(집합)에 가장 가까운 다음 칸
  const prev = new Map([[from, -1]]), q = [from];
  while (q.length) { const x = q.shift(); if (goal.has(x) && x !== from) { let c = x; while (prev.get(c) !== from) c = prev.get(c); return c; }
    for (const j of D.regions[x].adj) if (!prev.has(j) && (canEnter(S, k, j) || goal.has(j))) { prev.set(j, x); q.push(j); } }
  return null;
}
const PRI = {
  '방어형': ['castle','farm','lumber','trade','magic','port','mine'], '호전적 방어형': ['mine','port','castle','farm','lumber','trade','magic'], '균형형': ['farm','lumber','trade','magic','castle','mine','port'],
  '교역형': ['farm','lumber','trade','magic','port','castle','mine'], '평화형': ['farm','lumber','trade','magic','castle','port','mine'], '중립형': ['castle','farm','lumber','trade','magic','mine','port'],
  '약탈형': ['port','farm','lumber','trade','magic','castle','mine'], '호전형': ['port','mine','farm','lumber','trade','magic','castle'],
};
function aiTurn(S, k) {
  const n = S.nations[k]; if (!n.alive) return;
  const pers = n.pers, mine = owned(S, k), inc = incomeOf(S, k);
  const wars = Object.keys(S.war[k]).filter(x => S.nations[x].alive);
  const buildup = INVADE[k] && S.turn >= 24 && S.turn < 37 && S.flags.invadeOn !== false;
  // 1) 외교
  const nb = neighbors(S, k).filter(x => S.nations[x].alive);
  if (['교역형','평화형'].includes(pers) && n.gold > 30 && S.turn % 6 === (k.charCodeAt(0) % 6)) {
    const t = nb.filter(x => !atWar(S, k, x)).sort((a, b) => S.rel[k][a] - S.rel[k][b])[0]; if (t) gift(S, k, t);
  }
  if (pers !== HOSTILE && S.turn % 4 === (k.charCodeAt(1) % 4)) for (const t of nb) {
    if (atWar(S, k, t) || !S.nations[t].alive) continue;
    if (!S.pass[k][t] && S.rel[k][t] >= 20 && ['교역형','평화형'].includes(pers)) { if (t !== S.player) propose(S, k, t, 'pass'); }
    else if (!(S.nap[k][t] > S.turn) && S.rel[k][t] >= 40 && pers !== '약탈형') { if (t !== S.player) propose(S, k, t, 'nap'); }
    else if (!allied(S, k, t) && S.rel[k][t] >= 70 && !['중립형','약탈형'].includes(pers) && t !== S.player) propose(S, k, t, 'ally');
  }
  // 공격적 외교
  const ratio = { '호전형': 1.0, '균형형': 2.0, '호전적 방어형': 1.5 }[pers];
  if (ratio && !(INVADE[k] && S.flags.invaded)) {
    for (const t of nb) {
      if (atWar(S, k, t) || allied(S, k, t) || (S.nap[k][t] > S.turn)) continue;
      const pr = power(S, k) / Math.max(1, power(S, t)), r = S.rel[k][t];
      const limit = pers === HOSTILE ? 0 : -30;
      if (pr >= ratio && r < limit) {
        if (r < -50) { declare(S, k, t); break; }
        if (!cooldown(S, k, t)) { insult(S, k, t, pr >= ratio * 1.3); break; }
      }
    }
  }
  if (INVADE[k] && S.flags.invaded && pers === HOSTILE) invadeStep(S, k);
  // 강화
  for (const t of wars) if ((S.nations[k].lostAt[t] || 0) >= 2 || S.turn - S.war[k][t] >= 12) if (rnd(S) < 0.3) proposePeace(S, k, t);
  // 2) 건설
  const reserve = inc.upkeep * 2 + 4;
  const order = (PRI[pers] || PRI['균형형']);
  const spots = mine.slice().sort(() => rnd(S) - 0.5);
  let nb2 = dif(S).maxB || 99;
  if (!buildup && !wars.length && rnd(S) < dif(S).build) outer: for (const b of order) for (const i of spots) {
    if (n.gold - COST[b].gold < reserve) break;
    if (!canBuild(S, k, i, b)) { build(S, k, i, b); if (--nb2 <= 0) break outer; }
  }
  // 3) 모집
  const enemiesNear = frontier(S, k);
  const base = Math.max(3, Math.round((mine.length * (wars.length ? 2 : 0.8) + (buildup ? mine.length * 1.5 : 0)) * dif(S).army));
  // 남는 타리온 쓰기: 유지비가 수입의 75%(전쟁 중 100%)가 될 만큼까지 군대를 늘린다
  const eco = Math.floor(inc.gold * (wars.length || buildup ? 1.0 : 0.75) * dif(S).army);
  const want = Math.max(base, eco);
  let have = armySize(S, k) - Math.min(armySize(S, k), n.free || 0), guard = 0; // 유지비 없는 보너스 부대는 빼고 센다
  while (have < want && guard++ < 12) {
    const atFront = enemiesNear.length ? enemiesNear : [n.cap];
    const i = atFront[Math.floor(rnd(S) * atFront.length)];
    const r = S.regions[i];
    if (r.act || uCount(r.u[k]) >= CAP_STACK) { const alt = mine.find(j => !S.regions[j].act && uCount(S.regions[j].u[k]) < CAP_STACK); if (alt == null) break; const g2 = tryRecruit(S, k, alt, inc, want - have); if (g2) have += g2; else break; continue; }
    const got = tryRecruit(S, k, i, inc, want - have); if (got) have += got; else break;
  }
  // 팔콘: 해적선
  if (k === 'falc') {
    let pir = 0; S.seas.forEach(z => { if (z.f[k]) pir += z.f[k].pir; });
    const port = mine.find(i => S.regions[i].b.includes('port') && !S.regions[i].act);
    if (port != null && pir < 5 && n.gold >= COST.pir.gold + reserve) recruit(S, k, port, 'pir', 1);
  }
  // 4) 군대
  aiArmies(S, k);
  aiSea(S, k);
}
// 한 지역에서 한 번에 여러 부대(타리온이 많이 쌓였을수록 더, 최대 5)
function tryRecruit(S, k, i, inc, need) {
  const n = S.nations[k], reserve = inc.upkeep + 2;
  const rich = n.gold > 150 ? 5 : n.gold > 60 ? 3 : 1;
  const c = Math.max(0, Math.min(rich, need || 1, Math.floor((n.gold - reserve) / COST.inf.gold)));
  return c > 0 && !recruit(S, k, i, 'inf', c) ? c : 0;
}
function strengthAt(S, k, ri) { const u = S.regions[ri].u[k]; return u ? u.inf : 0; }
function defenseAt(S, k, ri) { let d = 0; for (const x of enemiesIn(S, k, ri)) d += S.regions[ri].u[x].inf * 1.5; const r = S.regions[ri]; return d * terrainDef(ri) * bldDef(r); }
function bldDef(r) { return r.b.includes('castle') ? 2 : 1; } // 성 ×2
// 땅으로 적에게 닿을 수 있는가 (없으면 항구에서 바다로 나간다)
function landReach(S, k, enemy) {
  const seen = new Set(owned(S, k)), q = [...seen];
  while (q.length) { const x = q.shift(); for (const j of D.regions[x].adj) { if (enemy.has(j)) return true; if (!seen.has(j) && canEnter(S, k, j)) { seen.add(j); q.push(j); } } }
  return false;
}
function invading(S, k) { return !!(INVADE[k] && S.flags.invaded && S.nations[k].pers === HOSTILE); }
function aiArmies(S, k) {
  const enemyRegions = new Set(); S.regions.forEach((r, i) => { if (atWar(S, k, r.owner)) enemyRegions.add(i); });
  const mine = owned(S, k);
  for (const i of mine.concat(S.regions.map((r, j) => j).filter(j => S.regions[j].owner !== k && S.regions[j].u[k]))) {
    const rd = S.regions[i].ready[k]; if (!rd) continue;
    if (enemyRegions.size) {
      // 이웃 적 지역 중 가장 약한 곳
      const targets = D.regions[i].adj.filter(j => enemyRegions.has(j)).sort((a, b) => defenseAt(S, k, a) - defenseAt(S, k, b));
      for (const j of targets) {
        const mv = movable(S, k, i, j); const keep = mine.includes(i) && frontier(S, k).includes(i) ? 2 : 0;
        const m = { inf: Math.max(0, mv.inf - keep) };
        if (m.inf > 0 && m.inf > defenseAt(S, k, j) * 1.1) { move(S, k, i, j, m); break; }
      }
      // 앞으로 나아가기 (땅길이 없으면 항구 쪽으로 모인다)
      const rd2 = S.regions[i].ready[k];
      if (rd2 && rd2.inf > 0 && !frontier(S, k).includes(i)) {
        let nx = bfsToward(S, k, i, enemyRegions);
        if (nx == null && S.regions[i].owner === k && !S.regions[i].b.includes('port')) { const ports = new Set(mine.filter(x => S.regions[x].b.includes('port'))); if (ports.size) nx = bfsToward(S, k, i, ports); }
        if (nx != null && !enemyRegions.has(nx) && canEnter(S, k, nx)) { const keep = i === S.nations[k].cap ? 3 : S.regions[i].owner === k ? 1 : 0; const c = Math.max(0, movable(S, k, i, nx).inf - keep); if (c) move(S, k, i, nx, { inf: c }); }
      }
    } else if (S.turn % 3 === 0) {
      // 평화 시: 수도의 남는 군대를 관계가 나쁜 이웃 쪽 국경으로
      const nb = neighbors(S, k).sort((a, b) => S.rel[k][a] - S.rel[k][b])[0];
      if (!nb || i !== S.nations[k].cap) continue;
      const border = new Set(mine.filter(x => D.regions[x].adj.some(j => S.regions[j].owner === nb)));
      if (border.has(i)) continue;
      const nx = bfsToward(S, k, i, border); if (nx == null || S.regions[nx].owner !== k) continue;
      const m = { inf: Math.max(0, movable(S, k, i, nx).inf - 2) };
      if (m.inf > 0) move(S, k, i, nx, m);
    }
  }
}
function seaPath(from, goals) { const prev = new Map([[from, -1]]), q = [from]; while (q.length) { const x = q.shift(); if (goals.has(x) && x !== from) { let c = x; while (prev.get(c) !== from) c = prev.get(c); return c; } for (const j of D.seas[x].adj) if (!prev.has(j)) { prev.set(j, x); q.push(j); } } return null; }
function seaDist(from, goals) { if (goals.has(from)) return 0; const dd = new Map([[from, 0]]), q = [from]; while (q.length) { const x = q.shift(); for (const j of D.seas[x].adj) if (!dd.has(j)) { dd.set(j, dd.get(x) + 1); if (goals.has(j)) return dd.get(j); q.push(j); } } return 99; }
// 상륙 목표: 한 해안을 정해 모아서 한꺼번에 내리고, 차지하면 그 교두보로 계속 증원
function invTarget(S, k) {
  const fl = S.flags; fl.beach = fl.beach || {};
  const head = fl.beach[k];
  if (head != null && S.regions[head].owner === k && D.regions[head].adj.some(j => atWar(S, k, S.regions[j].owner))) return head;
  if (head != null && atWar(S, k, S.regions[head].owner)) return head;
  const cands = S.regions.map((r, i) => i).filter(i => D.regions[i].coastal && atWar(S, k, S.regions[i].owner));
  if (!cands.length) return (fl.beach[k] = null);
  const home = owned(S, k).filter(i => S.regions[i].b.includes('port'));
  const dist = i => Math.min(...home.map(h => Math.hypot(D.regions[h].x - D.regions[i].x, D.regions[h].y - D.regions[i].y)), 1e9) / 300;
  cands.sort((a, b) => (defenseAt(S, k, a) + dist(a)) - (defenseAt(S, k, b) + dist(b)));
  return (fl.beach[k] = cands[0]);
}
function aiSea(S, k) {
  const pers = S.nations[k].pers;
  // 해적선 (팔콘): 사이 나쁜 나라 해안 약탈, 이리저리 항해
  for (let zi = 0; zi < S.seas.length; zi++) {
    const f = S.seas[zi].f[k]; if (!f || !f.pir || f.inf) continue;
    const tgt = D.seas[zi].coast.filter(i => { const o = S.regions[i].owner; return o !== k && !allied(S, k, o) && (S.rel[k][o] < 0 || atWar(S, k, o)); });
    if (tgt.length && !f.pil && rnd(S) < 0.6) pillage(S, k, zi, tgt[Math.floor(rnd(S) * tgt.length)]);
    if (f.mv > 0 && rnd(S) < 0.5) { const nx = D.seas[zi].adj[Math.floor(rnd(S) * D.seas[zi].adj.length)]; if (!S.seas[nx].f[k]) sail(S, k, zi, nx); }
  }
  const enemy = new Set(); S.regions.forEach((r, i) => { if (atWar(S, k, r.owner)) enemy.add(i); });
  // 바다 건너 공격: 침공국이거나, 땅길이 없고 바다 건너 적보다 1.2배 넘게 강할 때만 (약하면 지킨다)
  const foes = Object.keys(S.war[k]).filter(x => S.nations[x].alive);
  const strong = foes.length && power(S, k) > 1.2 * Math.max(...foes.map(x => power(S, x)));
  const amph = enemy.size && (invading(S, k) || (!landReach(S, k, enemy) && strong));
  const tgt = amph ? invTarget(S, k) : null;
  // 바다의 군대
  for (let zi = 0; zi < S.seas.length; zi++) {
    const f = S.seas[zi].f[k]; if (!f || !f.inf) continue;
    if (tgt == null) { // 갈 곳이 없으면 내 해안에 내린다
      const home = D.seas[zi].coast.find(i => S.regions[i].owner === k);
      if (home != null && f.mv > 0) { land(S, k, zi, home); continue; }
      const hg = new Set(); owned(S, k).forEach(i => D.regions[i].sea.forEach(z => hg.add(z)));
      if (f.mv > 0) { const nx = seaPath(zi, hg); if (nx != null) sail(S, k, zi, nx); }
      continue;
    }
    const goals = new Set(D.regions[tgt].sea);
    if (goals.has(zi)) {
      if (f.mv <= 0) continue;
      const mineT = S.regions[tgt].owner === k, def = defenseAt(S, k, tgt);
      f.wait = (f.wait || 0) + 1;
      if (mineT || f.inf > def * 1.3 || (f.wait >= 3 && f.inf > def)) land(S, k, zi, tgt);
      continue; // 모자라면 기다리며 더 모은다
    }
    while (S.seas[zi].f[k] && S.seas[zi].f[k].mv > 0) { const nx = seaPath(zi, goals); if (nx == null) break; sail(S, k, zi, nx); zi = nx; if (goals.has(nx)) break; }
  }
  // 항구에서 바다로
  if (tgt != null) {
    const goals = new Set(D.regions[tgt].sea), front = frontier(S, k);
    for (const i of owned(S, k)) {
      if (!S.regions[i].b.includes('port')) continue;
      const keep = invading(S, k) ? (i === S.nations[k].cap ? 6 : 4) : (i === S.nations[k].cap ? 4 : 2); // 본토 수비는 남긴다
      const c = movable(S, k, i, i).inf - keep; if (c < 2) continue;
      const zi = D.regions[i].sea.slice().sort((a, b) => seaDist(a, goals) - seaDist(b, goals))[0]; if (zi == null) continue;
      if (embark(S, k, i, zi, c)) continue;
      if (!goals.has(zi)) { const nx = seaPath(zi, goals); if (nx != null) sail(S, k, zi, nx); }
    }
  }
}
function invadeStep(S, k) {
  const [first, second] = INVADE[k];
  const aliveFirst = first.filter(x => S.nations[x].alive);
  const list = aliveFirst.length && aliveFirst.some(x => owned(S, x).length > 1) ? aliveFirst : second.filter(x => S.nations[x].alive);
  for (const t of list) if (!atWar(S, k, t) && !allied(S, k, t) && t !== (k === 'sita' ? 'bern' : 'sita')) declare(S, k, t, true);
}

// ---------- 한 달 마무리
function endRound(S) {
  // 한 지역에 적끼리 함께 있으면 달 끝에 결판 (들어온 쪽이 공격)
  S.regions.forEach((r, i) => { for (const k of Object.keys(r.u)) { if (k === r.owner || allied(S, k, r.owner) || !uCount(r.u[k])) continue; const foes = enemiesIn(S, k, i); if (foes.length) battle(S, k, i, foes, null); } });
  // 적 땅에 남아 있는데 지키는 군대가 없으면 점령
  S.regions.forEach((r, i) => { for (const k in r.u) if (atWar(S, k, r.owner) && uCount(r.u[k]) && !enemiesIn(S, k, i).length) capture(S, k, i); });
  // 설원 소모, 보급
  S.regions.forEach((r, i) => { for (const k in r.u) {
    if (D.regions[i].terrain === 'snow' && k !== 'sita' && r.owner !== k) takeLoss(r.u[k], Math.max(1, Math.ceil(uCount(r.u[k]) / 3))); // 설원: 침입군은 3부대마다 1씩 잃는다
    const ok = r.owner === k || allied(S, k, r.owner) || D.regions[i].adj.some(j => S.regions[j].owner === k || allied(S, k, S.regions[j].owner));
    if (!ok) takeLoss(r.u[k], 1);
  } });
  clean(S);
  // 국경 관계도: 호전형이 끼면 매 턴 떨어진다
  const seen = new Set();
  for (const k in S.nations) { if (!S.nations[k].alive) continue; for (const t of neighbors(S, k)) {
    const key = k < t ? k + t : t + k; if (seen.has(key) || !S.nations[t].alive) continue; seen.add(key);
    const h = (S.nations[k].pers === HOSTILE) + (S.nations[t].pers === HOSTILE); if (h && !allied(S, k, t)) relAdd(S, k, t, -h);
  } }
  // 사건
  for (const k in S.nations) { if (!S.nations[k].alive) continue; const x = rnd(S);
    if (x < 0.02) { S.nations[k].gold += 5; log(S, 'event', `${nm(k)}에 풍작이 들었다 (타리온 +5).`, [k]); }
    else if (x < 0.04) { S.nations[k].gold = Math.max(0, S.nations[k].gold - 5); log(S, 'event', `${nm(k)}에 흉작이 들었다 (타리온 −5).`, [k]); } }
  S.regions.forEach((r, i) => { if (S.turn - r.took < 6 && r.orig !== r.owner && S.nations[r.orig].alive && atWar(S, r.orig, r.owner) && rnd(S) < 0.05) {
    addU(S, i, r.orig, 'inf', 2); log(S, 'event', `${rname(i)}에서 ${jo(nm(r.orig), '을/를')} 따르는 반란이 일어났다.`, [r.orig, r.owner]);
    const occ = r.u[r.owner]; if (!occ || !uCount(occ)) capture(S, r.orig, i); } });
  scripted(S);
  // 판정
  S.turn++;
  checkEnd(S);
  resetReady(S); income(S);
}
function scripted(S) {
  const t = S.turn, both = S.nations.sita.alive && S.nations.bern.alive;
  if (t === 30) log(S, 'event', '소문: 시타와 버나드가 군대를 크게 모으고 있다고 한다.');
  if (t === 35 && (S.player === 'sita' || S.player === 'bern')) S.pending.push({ type: 'invade' });
  if (t === 36) {
    const go = k => k !== S.player || S.flags.playerInvade;
    const who = ['sita', 'bern'].filter(k => S.nations[k].alive && go(k));
    if (who.length) {
      if (both && who.length === 2) { S.ally.sita.bern = S.ally.bern.sita = true; S.rel.sita.bern = S.rel.bern.sita = 80; for (const x in S.war.sita) if (x === 'bern') makePeace(S, 'sita', 'bern'); }
      for (const k of who) if (k !== S.player) S.nations[k].pers = HOSTILE;
      if (who.includes(S.player)) S.nations[S.player].pers = HOSTILE;
      log(S, 'event', who.length === 2 ? '시타와 버나드가 동맹을 맺었다. 대륙에 전운이 감돈다.' : `${jo(who.map(nm).join(''), '이/가')} 대륙 침공을 준비한다.`);
      S.flags.invadeWho = who;
      for (const k of who) { // 3년 동안 모은 군대
        const n = S.nations[k], mine = owned(S, k); n.gold += 40;
        // 군항: 항구가 2곳보다 적으면 해안 지역에 항구를 더 준다
        const coast = mine.filter(i => D.regions[i].coastal);
        for (const i of coast) { if (mine.filter(j => S.regions[j].b.includes('port')).length >= 2) break; if (!S.regions[i].b.includes('port')) S.regions[i].b.push('port'); }
        // 침공 보너스 군대: 지역 수 ×8 (시타 +10). 시타는 항구에, 버나드는 첫 목표와 맞닿은 국경에 둔다
        const add = mine.length * INV_BONUS + (k === 'sita' ? 10 : 0);
        const ports = mine.filter(i => S.regions[i].b.includes('port'));
        const tgt = new Set(INVADE[k][0]);
        const border = mine.filter(i => D.regions[i].adj.some(j => tgt.has(S.regions[j].owner)));
        const spots = k === 'bern' && border.length ? border : ports.length ? ports : mine;
        spots.forEach((i, j) => addU(S, i, k, 'inf', Math.floor(add / spots.length) + (j < add % spots.length ? 1 : 0)));
        n.free = (n.free || 0) + add; // 보너스 부대는 유지비 없음
        log(S, 'event', `${jo(nm(k), '이/가')} 3년 동안 모은 군대 ${add}부대를 드러냈다 (유지비 없음).`, [k]);
      }
    }
  }
  if (t === 37 && S.flags.invadeWho) {
    S.flags.invaded = true;
    for (const k of S.flags.invadeWho) if (k !== S.player && S.nations[k].alive) for (const x of INVADE[k][0]) if (S.nations[x].alive && !atWar(S, k, x)) declare(S, k, x, true);
    log(S, 'event', '대륙 침공이 시작되었다!');
  }
}
function score(S, k) { let s = 0; S.regions.forEach(r => { if (r.owner === k) s += 3 + r.b.length; }); s += Math.floor(S.nations[k].gold / 10) + Object.keys(S.ally[k]).length * 5; return s; }
function checkEnd(S) {
  if (S.over) return;
  const me = S.player, mine = owned(S, me).length;
  if (!mine) { S.over = { win: false, final: true, why: '모든 영토를 잃었다.' }; return; }
  if (S.endless) return; // 승리(또는 5년) 뒤 계속하는 중: 멸망 말고는 끝나지 않는다
  if (mine >= Math.ceil(D.regions.length / 2)) { S.over = { win: true, why: `대륙 지역의 절반(${mine}곳)을 차지했다. 패권 승리!` }; return; }
  let caps = 0; for (const k in S.nations) if (k !== me && S.regions[S.nations[k].capOrig].owner === me) caps++;
  if (caps >= 5) { S.over = { win: true, why: `다른 나라의 수도 자리 ${caps}곳을 차지했다. 수도 점령 승리!` }; return; }
  if (S.turn > MAXT) {
    const sc = Object.keys(S.nations).filter(k => S.nations[k].alive).map(k => [k, score(S, k)]).sort((a, b) => b[1] - a[1]);
    const top = sc[0][0];
    S.over = { win: top === me, why: top === me ? `5년이 지났고 점수 1위(${sc[0][1]}점)로 끝났다. 점수 승리!` : `5년이 지났다. 1위는 ${nm(top)}(${sc[0][1]}점), 나는 ${score(S, me)}점.`, scores: sc };
  }
}
function migrate(S) {
  if (!S.diff) S.diff = 'normal';
  if (S.nations.tant && S.nations.tant.pers === '교역형') S.nations.tant.pers = '중립형';
  S.regions.forEach(r => { r.siege = null; r.b = [...new Set(r.b.filter(b => BNAME[b]))];
    for (const k in r.u) { const u = r.u[k]; u.inf += (u.cav || 0) + (u.sie || 0); u.cav = 0; u.sie = 0; }
    for (const k in r.ready) { const d = r.ready[k]; d.inf += (d.cav || 0) + (d.cav1 || 0) + (d.sie || 0); d.cav = d.cav1 = d.sie = 0; } });
  S.seas.forEach(z => { for (const k in z.f) { const f = z.f[k]; if (f.ship != null) { const inf = (f.inf || 0) + (f.cav || 0); z.f[k] = { inf, pir: k === 'falc' ? f.ship : 0, mv: f.mv || 0, pil: !!f.pil }; } if (fCount(z.f[k]) <= 0) delete z.f[k]; } });
  for (const k in S.nations) S.nations[k].iron = 0;
  const tn = S.nations.tant, nc = D.nations.tant.cap;
  if (tn && tn.capOrig !== nc) {
    const oc = tn.capOrig; tn.capOrig = nc;
    if (tn.cap === oc && S.regions[nc].owner === 'tant') { tn.cap = nc; S.regions[oc].b = S.regions[oc].b.filter(b => b !== 'castle'); for (const b of CAPB.tant) if (!S.regions[nc].b.includes(b)) S.regions[nc].b.push(b); }
    if (!S.regions[oc].b.includes('port') && S.regions[oc].owner === 'tant') S.regions[oc].b.push('port');
  }
  S.v = 2;
  const caps = new Set(); for (const k in S.nations) { caps.add(S.nations[k].cap); caps.add(S.nations[k].capOrig); }
  S.regions.forEach((r, i) => { if (!caps.has(i)) r.b = r.b.filter(b => b !== 'castle'); });
  return S;
}
function continueGame(S) {
  if (!S.over || S.over.final) return '계속할 수 없다';
  S.endless = { t: S.turn, win: S.over.win, why: S.over.why }; S.over = null;
  log(S, 'event', '대륙의 역사는 계속된다. (계속 플레이)'); return null;
}
function endTurn(S) {
  if (S.over) return;
  runOrders(S, S.player);
  for (const k in S.nations) if (k !== S.player && S.nations[k].alive) aiTurn(S, k);
  endRound(S);
}

// ---------- 한 나라의 다른 나라에 대한 태도 (AI 판단과 같은 기준)
const PERS_NOTE = {
  '방어형': '먼저 싸움을 걸지 않고 성을 쌓으며 지킨다.', '호전적 방어형': '힘이 1.5배 넘게 앞서고 사이가 나쁜 이웃은 모욕·위협하다가 전쟁을 건다.',
  '균형형': '힘이 2배 넘게 앞서고 사이가 나쁜 이웃은 압박해 온다.', '교역형': '선물과 통행권을 좋아하고 먼저 싸우지 않는다.',
  '평화형': '선물을 보내고 조약을 맺으려 하며 먼저 싸우지 않는다.', '중립형': '동맹은 맺지 않고 먼저 싸우지 않는다.',
  '약탈형': '사이가 나쁜 나라의 해안을 약탈한다. 불가침·동맹은 하지 않는다.', '호전형': '힘이 앞서면 이웃을 압박하고 전쟁을 건다. 통행권 말고는 조약을 받지 않는다.' };
function mood(v) { return v >= 70 ? '매우 우호적' : v >= 40 ? '우호적' : v >= 20 ? '호의적' : v > -20 ? '중립' : v > -50 ? '냉담' : '적대적'; }
function stance(S, k, t) {
  const n = S.nations[k], pers = n.pers, rel = S.rel[k][t], nb = neighbors(S, k).includes(t);
  const pk = power(S, k), pt = power(S, t), pr = pk / Math.max(1, pt);
  const out = { rel, mood: mood(rel), danger: 0, notes: [], war: atWar(S, k, t), neighbor: nb, pr };
  if (out.war) {
    out.mood = '전쟁 중'; out.danger = 3; out.peace = aiAcceptsPeace(S, k, t);
    out.notes.push(out.peace ? '지금 강화를 제안하면 받아들일 것 같다.' : '아직 강화할 생각이 없다.');
    return out;
  }
  out.treaty = {}; for (const ty in TREATY) out.treaty[ty] = aiAcceptsTreaty(S, k, t, ty);
  if (INVADE[k] && S.flags.invaded && pers === HOSTILE && INVADE[k].some(g => g.includes(t))) { out.danger = 3; out.notes.push('대륙 침공의 목표로 삼고 있다.'); }
  const ratio = { '호전형': 1.0, '균형형': 2.0, '호전적 방어형': 1.5 }[pers];
  if (ratio && nb && !allied(S, k, t) && !(S.nap[k][t] > S.turn)) {
    const limit = pers === HOSTILE ? 0 : -30;
    if (pr >= ratio && rel < limit) { out.danger = Math.max(out.danger, rel < -50 ? 3 : 2); out.notes.push(rel < -50 ? '언제든 선전포고할 수 있다.' : '모욕·위협으로 관계를 깎아 올 수 있다.'); }
    else if (pr >= ratio * 0.75 && rel < limit + 20) { out.danger = Math.max(out.danger, 1); out.notes.push('힘이 더 벌어지면 압박해 올 수 있다.'); }
  }
  if (pers === '약탈형' && rel < 0 && S.regions.some((r, i) => r.owner === t && D.regions[i].coastal)) { out.danger = Math.max(out.danger, 1); out.notes.push('우리 해안을 약탈할 수 있다.'); }
  if (S.nap[k][t] > S.turn) out.notes.push(`불가침 조약이 ${dateOf(S.nap[k][t])}까지 있다.`);
  if (S.truce[k][t] != null && S.truce[k][t] > S.turn) out.notes.push(`강화 뒤라 ${dateOf(S.truce[k][t])}까지는 선전포고할 수 없다.`);
  if (rel < -50) out.notes.push('서로 정당한 전쟁을 선포할 수 있는 사이다.');
  if (!out.notes.length) out.notes.push(rel >= 20 ? '우리와 잘 지내려 한다.' : '우리에게 특별한 움직임은 없다.');
  return out;
}
const API = { jo, canEnter, COST, BNAME, BLIST, UNAME, TNAME, CAP_STACK, MAXT, fCount, setData, newGame, build, canBuild, recruit, canRecruit, move, canMove, movable, embark, sail, land, pillage,
  insult, gift, declare, propose, proposePeace, breakTreaty, answer, endTurn, incomeOf, power, owned, armySize, neighbors, atWar, allied, uCount, dateOf, nm, score, aiTurn, regIncome, TREATY, DIFF, disbandUnits, disbandSea, setOrder, cancelOrder, rally, pathNext, runOrders, migrate, continueGame, stance, PERS_NOTE, mood };
if (typeof module !== 'undefined') module.exports = API; else root.Rules = API;
})(this);
