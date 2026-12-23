// 시드2 대륙 전략 — 규칙과 AI (브라우저와 Node 양쪽에서 씀)
(function (root) {
'use strict';
const COST = {
  castle: { gold: 8 }, port: { gold: 6 }, factory: { gold: 8 }, mine: { gold: 5 }, farm: { gold: 4 },
  inf: { gold: 2 }, cav: { gold: 3, iron: 1 }, sie: { gold: 4, iron: 2 }, ship: { gold: 4, iron: 1 },
};
const BNAME = { castle: '성', port: '항구', factory: '공장', mine: '광산', farm: '농장' };
const UNAME = { inf: '보병', cav: '기병', sie: '공성병기', ship: '함선' };
const UATK = { inf: 1, cav: 3, sie: 1 }, UDEF = { inf: 2, cav: 1, sie: 1 };
const TNAME = { mount: '산맥', forest: '숲', plain: '평지', desert: '사막', snow: '설원' };
const HOSTILE = '호전형';
const START = { big: { gold: 30, iron: 5, inf: 6, cav: 2, ship: 1 }, mid: { gold: 20, iron: 2, inf: 4, cav: 1, ship: 1 }, small: { gold: 15, iron: 0, inf: 3, cav: 0, ship: 0 } };
// 기획서의 수도 시작 건물 (사용자가 정한 해안/내륙 판정)
const CAPB = {
  sita: ['castle','factory','port'], zino: ['castle','factory','farm'], bern: ['castle','factory','port','farm'], seit: ['castle','factory','farm'],
  moiz: ['castle','factory','port','farm'], ringo: ['castle','factory','farm'], tant: ['castle','factory','port','farm'], moher: ['castle','factory','mine'],
  saku: ['castle','factory'], lido: ['castle','factory','mine'], band: ['castle','factory','port','farm'], haken: ['castle','factory','farm'],
  porta: ['castle','factory','mine'], raba: ['castle','factory'], roco: ['castle','factory','port','farm'], arsen: ['castle','factory','port','farm'], falc: ['castle','factory','port','farm'],
};
// 난이도: build = AI가 그달 건물을 지을 확률, army = AI가 원하는 군대 크기 배수, aiInc = AI 금 수입 배수
const DIFF = {
  veasy: { name: '매우 쉬움', note: 'AI가 건물을 거의 안 짓고 군대만 만든다. 내 시작 금 +30.', build: 0.05, maxB: 1, army: 1.3, aiInc: 1, pGold: 30, aiGold: 0 },
  easy: { name: '쉬움', note: 'AI가 건물을 덜 짓는다. 내 시작 금 +15.', build: 0.25, maxB: 1, army: 1.1, aiInc: 1, pGold: 15, aiGold: 0 },
  normal: { name: '보통', note: '기본 규칙.', build: 1, army: 1, aiInc: 1, pGold: 0, aiGold: 0 },
  hard: { name: '어려움', note: 'AI 금 수입 +25%, AI 시작 금 +10, AI 군대 더 많이.', build: 1, army: 1.2, aiInc: 1.25, pGold: 0, aiGold: 10 } };
function dif(S) { return DIFF[S.diff] || DIFF.normal; }
// 나라별 시작 보정 (시타·버나드는 36턴에 군비를 받으므로 약하게, 지노는 조금 강하게)
const ADJ = { sita: { gold: -10, iron: -2, inf: -2, cav: -1 }, bern: { gold: -10, iron: -2, inf: -2, cav: -1 }, seit: { gold: -5, inf: -1 },
  zino: { gold: 30, iron: 6, inf: 5, cav: 2, extra: 4, farm: true } };
const INVADE = { sita: [['moiz','ringo','tant'], ['roco','moher']], bern: [['band','lido','raba','falc'], ['seit','porta']] };
const MAXT = 60, CAP_STACK = Infinity; // 한 지역 주둔 제한 없음

let D = null;           // 지도 데이터 (data.json)
function setData(d) { D = d; }

// ---------- 난수 (판마다 저장되는 씨앗)
function rnd(S) { let t = (S.seed = (S.seed + 0x6D2B79F5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }

// ---------- 새 게임
function newGame(player, seed, diff) {
  const S = { v: 1, turn: 1, player, diff: DIFF[diff] ? diff : 'normal', seed: seed || (Date.now() & 0x7fffffff), nations: {}, rel: {}, war: {}, pass: {}, nap: {}, ally: {}, truce: {},
    regions: [], seas: [], log: [], pending: [], over: null, flags: {} };
  for (const k in D.nations) {
    const n = D.nations[k], st = START[n.tier];
    const aj = ADJ[k] || {}, df = DIFF[diff] || DIFF.normal;
    S.nations[k] = { gold: st.gold + (aj.gold || 0) + (k === player ? df.pGold : df.aiGold), iron: st.iron + (aj.iron || 0), pers: n.pers, alive: true, cap: n.cap, capOrig: n.cap, cd: {}, warStart: {}, lostAt: {}, gift: -9 };
    S.rel[k] = {}; S.war[k] = {}; S.pass[k] = {}; S.nap[k] = {}; S.ally[k] = {}; S.truce[k] = {};
  }
  for (const a in S.nations) for (const b in S.nations) if (a !== b) S.rel[a][b] = 0;
  const setRel = (a, b, v) => { S.rel[a][b] = S.rel[b][a] = v; };
  setRel('seit', 'band', -40); setRel('zino', 'moher', 60); setRel('zino', 'moiz', 20);
  for (const b of ['bern','raba','saku','zino','moiz','ringo','roco']) setRel('tant', b, 30);
  for (const b in S.nations) if (b !== 'falc') setRel('falc', b, -10);
  D.regions.forEach((r, i) => S.regions.push({ owner: r.owner, orig: r.owner, b: [], u: {}, ready: {}, siege: null, took: -99, act: false, pil: false }));
  D.seas.forEach(() => S.seas.push({ f: {} }));
  for (const k in S.nations) {
    const n = S.nations[k], st = START[D.nations[k].tier], r = S.regions[n.cap];
    r.b = CAPB[k].slice();
    const aj = ADJ[k] || {};
    addU(S, n.cap, k, 'inf', st.inf + (aj.inf || 0)); addU(S, n.cap, k, 'cav', st.cav + (aj.cav || 0));
    const ships = st.ship + (k === 'falc' ? 2 : 0);
    if (ships && r.b.includes('port') && D.regions[n.cap].sea.length) addF(S, D.regions[n.cap].sea[0], k, { ship: ships });
  }
  for (const k in D.bonus) { const bb = D.bonus[k]; if (bb.mine != null) S.regions[bb.mine].b.push('mine'); if (bb.port != null) S.regions[bb.port].b.push('port'); }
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
function addU(S, ri, k, t, c) { const r = S.regions[ri]; r.u[k] = r.u[k] || { inf: 0, cav: 0, sie: 0 }; r.u[k][t] += c; }
function uCount(u) { return u ? u.inf + u.cav + u.sie : 0; }
function addF(S, zi, k, o) { const z = S.seas[zi]; const f = z.f[k] = z.f[k] || { ship: 0, inf: 0, cav: 0, mv: 0 }; for (const x in o) f[x] += o[x]; return f; }
function resetReady(S) {
  S.regions.forEach(r => { r.ready = {}; for (const k in r.u) r.ready[k] = { inf: r.u[k].inf, cav: r.u[k].cav, cav1: 0, sie: r.u[k].sie }; r.act = false; });
  S.seas.forEach(z => { for (const k in z.f) z.f[k].mv = 2, z.f[k].pil = false; });
}
function clean(S) {
  S.regions.forEach(r => { for (const k in r.u) if (uCount(r.u[k]) <= 0) { delete r.u[k]; delete r.ready[k]; } });
  S.seas.forEach(z => { for (const k in z.f) { const f = z.f[k]; if (f.ship <= 0) delete z.f[k]; else { const cap = f.ship * 2; while (f.inf + f.cav > cap) { if (f.inf) f.inf--; else f.cav--; } } } });
}
const atWar = (S, a, b) => a !== b && S.war[a] && S.war[a][b] != null;
const allied = (S, a, b) => a !== b && S.ally[a] && S.ally[a][b];
function relAdd(S, a, b, v) { if (a === b) return; const x = Math.max(-100, Math.min(100, (S.rel[a][b] || 0) + v)); S.rel[a][b] = S.rel[b][a] = x; }
function canEnter(S, k, ri) { const o = S.regions[ri].owner; return o === k || allied(S, k, o) || S.pass[k][o] || atWar(S, k, o); }
function owned(S, k) { const a = []; S.regions.forEach((r, i) => { if (r.owner === k) a.push(i); }); return a; }
function armySize(S, k) { let n = 0; S.regions.forEach(r => n += uCount(r.u[k])); S.seas.forEach(z => { const f = z.f[k]; if (f) n += f.ship + f.inf + f.cav; }); return n; }
function regIncome(S, ri) { const r = S.regions[ri], t = D.regions[ri].terrain; if (r.pil) return 0; let g = t === 'desert' ? 0 : 1; for (const b of r.b) g += b === 'port' ? 1 : b === 'factory' ? 2 : b === 'farm' ? 2 : 0; return g; }
function incomeOf(S, k) { let g = 0, fe = 0; S.regions.forEach((r, i) => { if (r.owner === k) { g += regIncome(S, i); fe += r.b.filter(b => b === 'mine').length * 2; } }); return { gold: g, iron: fe, upkeep: armySize(S, k) }; }
function power(S, k) { return owned(S, k).length + armySize(S, k) + incomeOf(S, k).gold; }
function neighbors(S, k) { const s = new Set(); S.regions.forEach((r, i) => { if (r.owner !== k) return; for (const j of D.regions[i].adj) { const o = S.regions[j].owner; if (o !== k) s.add(o); } }); return [...s]; }
function income(S) {
  for (const k in S.nations) {
    const n = S.nations[k]; if (!n.alive) continue;
    const inc = incomeOf(S, k); n.gold += (k === S.player ? inc.gold : Math.round(inc.gold * dif(S).aiInc)) - inc.upkeep; n.iron += inc.iron;
    let lost = 0;
    while (n.gold < 0) { if (!disband(S, k)) { n.gold = 0; break; } n.gold += 1; lost++; }
    if (lost && k === S.player) log(S, 'bad', `금이 모자라 유닛 ${lost}개를 해산했다.`);
  }
  S.regions.forEach(r => r.pil = false);
}
// 플레이어가 고른 유닛 해산 (돌려받는 것 없음, 유지비만 줄어든다)
function disbandUnits(S, k, ri, m) {
  const r = S.regions[ri], u = r.u[k]; if (!u || !uCount(u)) return '여기에는 우리 군대가 없다';
  let tot = 0; for (const t of ['inf','cav','sie']) { const c = m[t] || 0; if (c < 0 || c > u[t]) return '해산할 수가 너무 많다'; tot += c; }
  if (!tot) return '해산할 유닛을 고르세요';
  const rd = r.ready[k];
  for (const t of ['inf','cav','sie']) { const c = m[t] || 0; u[t] -= c; if (rd) { if (t === 'cav') { const a = Math.min(rd.cav, c); rd.cav -= a; rd.cav1 = Math.max(0, rd.cav1 - (c - a)); } else rd[t] = Math.max(0, rd[t] - c); } }
  clean(S); log(S, 'info', `${rname(ri)}에서 해산: ${unitText(m)}`, [k]); return null;
}
function disbandShips(S, k, z, n) {
  const f = S.seas[z].f[k]; if (!f) return '여기에는 우리 함대가 없다';
  if (n <= 0 || n > f.ship) return '해산할 수가 맞지 않다';
  if ((f.ship - n) * 2 < f.inf + f.cav) return `태운 ${f.inf + f.cav}부대를 실으려면 함선 ${Math.ceil((f.inf + f.cav) / 2)}척은 남겨야 한다`;
  f.ship -= n; clean(S); log(S, 'info', `함선 ${n}척을 해산했다.`, [k]); return null;
}
function unitText(m) { const a = []; if (m.inf) a.push(`보병 ${m.inf}`); if (m.cav) a.push(`기병 ${m.cav}`); if (m.sie) a.push(`공성병기 ${m.sie}`); return a.join(', '); }
function disband(S, k) {
  let best = -1, bc = 0;
  S.regions.forEach((r, i) => { const c = uCount(r.u[k]); if (c > bc) { bc = c; best = i; } });
  if (best >= 0) { const u = S.regions[best].u[k]; if (u.inf) u.inf--; else if (u.sie) u.sie--; else u.cav--; clean(S); return true; }
  for (const z of S.seas) { const f = z.f[k]; if (f) { f.ship--; clean(S); return true; } }
  return false;
}

// ---------- 건설과 모집
function canBuild(S, k, ri, b) {
  const r = S.regions[ri], dr = D.regions[ri], n = S.nations[k];
  if (r.owner !== k) return '내 땅이 아니다';
  if (r.act) return '이 지역은 이번 달에 이미 행동했다';
  if (r.b.includes(b)) return '이미 있다';
  if (ri !== n.cap && r.b.length >= 2) return '건물은 지역마다 2개까지';
  if (b === 'port' && !dr.coastal) return '해안 지역에만 지을 수 있다';
  if (b === 'mine' && dr.terrain !== 'mount') return '산맥 지역에만 지을 수 있다';
  if (b === 'farm' && dr.terrain !== 'plain') return '평지 지역에만 지을 수 있다';
  if (b === 'factory' && k !== 'bern') return '공장은 버나드만 지을 수 있다';
  if (b === 'castle' && ri !== n.cap) return '성은 수도에만 지을 수 있다';
  if (n.gold < COST[b].gold) return '금이 모자라다';
  return null;
}
function build(S, k, ri, b) { const e = canBuild(S, k, ri, b); if (e) return e; S.nations[k].gold -= COST[b].gold; S.regions[ri].b.push(b); S.regions[ri].act = true; if (k === S.player) log(S, 'good', `${rname(ri)}에 ${jo(BNAME[b], '을/를')} 지었다.`); return null; }
function canRecruit(S, k, ri, t, c) {
  const r = S.regions[ri], n = S.nations[k], cost = COST[t];
  if (r.owner !== k) return '내 땅이 아니다';
  if (r.act) return '이 지역은 이번 달에 이미 행동했다';
  if ((t === 'cav' || t === 'sie') && !r.b.includes('factory')) return '공장이 있어야 한다';
  if (t === 'ship' && !r.b.includes('port')) return '항구가 있어야 한다';
  if (n.gold < cost.gold * c || n.iron < (cost.iron || 0) * c) return '자원이 모자라다';
  return null;
}
function recruit(S, k, ri, t, c) {
  const e = canRecruit(S, k, ri, t, c); if (e) return e;
  const n = S.nations[k]; n.gold -= COST[t].gold * c; n.iron -= (COST[t].iron || 0) * c;
  if (t === 'ship') { const f = addF(S, D.regions[ri].sea[0], k, { ship: c }); f.mv = 0; }
  else addU(S, ri, k, t, c);
  S.regions[ri].act = true;
  if (k === S.player) log(S, 'good', `${rname(ri)}에서 ${UNAME[t]} ${c}부대를 모집했다.`);
  return null;
}

// ---------- 이동과 전투
function moveCost(ri) { const t = D.regions[ri].terrain; return t === 'mount' || t === 'desert' ? 2 : 1; }
function canMove(S, k, a, b) {
  if (!D.regions[a].adj.includes(b)) return '이웃 지역이 아니다';
  if (!canEnter(S, k, b)) { const o = S.regions[b].owner; return `${nm(o)}의 땅이다. 통행권·동맹·전쟁이 필요하다`; }
  return null;
}
// 이동 가능한 유닛 수 (기병은 평지 2칸)
function movable(S, k, a, b) {
  const rd = S.regions[a].ready[k], u = S.regions[a].u[k]; if (!rd || !u) return { inf: 0, cav: 0, sie: 0 };
  const c2 = moveCost(b) === 2;
  // 전투·해산으로 줄어든 실제 병력보다 많아지지 않게
  return { inf: Math.max(0, Math.min(rd.inf, u.inf)), sie: Math.max(0, Math.min(rd.sie, u.sie)), cav: Math.max(0, Math.min(rd.cav + (c2 ? 0 : rd.cav1), u.cav)) };
}
function move(S, k, a, b, m) {
  const e = canMove(S, k, a, b); if (e) return e;
  const mv = movable(S, k, a, b);
  for (const t of ['inf','cav','sie']) if ((m[t] || 0) > mv[t]) return '이동할 수 있는 유닛이 모자라다';
  const tot = (m.inf || 0) + (m.cav || 0) + (m.sie || 0); if (tot <= 0) return '유닛을 고르세요';
  const src = S.regions[a], rd = src.ready[k], dst = S.regions[b];
  const c2 = moveCost(b) === 2;
  let cav = m.cav || 0, fromFresh = Math.min(cav, rd.cav), fromHalf = cav - fromFresh;
  rd.inf -= m.inf || 0; rd.sie -= m.sie || 0; rd.cav -= fromFresh; rd.cav1 -= fromHalf;
  for (const t of ['inf','cav','sie']) src.u[k][t] -= m[t] || 0;
  addU(S, b, k, 'inf', m.inf || 0); addU(S, b, k, 'cav', cav); addU(S, b, k, 'sie', m.sie || 0);
  dst.ready[k] = dst.ready[k] || { inf: 0, cav: 0, cav1: 0, sie: 0 };
  if (!c2) dst.ready[k].cav1 += fromFresh;
  clean(S);
  arrive(S, k, b, a);
  return null;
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
  const terr = terrainDef(ri) * (r.b.includes('castle') && !(a.sie > 0) && foes.includes(r.owner) ? 2 : 1);
  const forest = D.regions[ri].terrain === 'forest' || D.regions[ri].terrain === 'mount';
  const atk = (a.inf * 1 + a.cav * (forest ? 1.5 : 3) + a.sie * 1) * (1 + rnd(S) * 0.5);
  let dsum = 0; for (const f of foes) { const u = r.u[f]; dsum += u.inf * 2 + u.cav * 1 + u.sie * 1; }
  const def = dsum * terr * (1 + rnd(S) * 0.5);
  const side = `${nm(k)} → ${rname(ri)}`;
  if (atk > def) {
    for (const f of foes) { const u = r.u[f]; const lose = Math.ceil(uCount(u) / 2); takeLoss(u, lose); retreat(S, f, ri); }
    takeLoss(a, Math.floor(uCount(a) / 4));
    log(S, 'war', `전투 승리: ${side} (${foes.map(nm).join('·')} 패퇴)`, [k, ...foes]);
  } else {
    takeLoss(a, Math.ceil(uCount(a) / 2));
    for (const f of foes) takeLoss(r.u[f], Math.floor(uCount(r.u[f]) / 4));
    log(S, 'war', `전투 패배: ${side} (${foes.map(nm).join('·')} 방어 성공)`, [k, ...foes]);
    // 공격군은 왔던 곳으로 물러난다
    const left = r.u[k]; if (left && uCount(left)) {
      const back = from != null && S.regions[from].owner !== undefined && canEnter(S, k, from) && !enemiesIn(S, k, from).length ? from : null;
      if (back != null) { for (const t of ['inf','cav','sie']) { addU(S, back, k, t, left[t]); } delete r.u[k]; }
    }
  }
  clean(S);
}
function takeLoss(u, n) { while (n > 0 && uCount(u) > 0) { if (u.sie) u.sie--; else if (u.inf) u.inf--; else u.cav--; n--; } }
function retreat(S, f, ri) {
  const u = S.regions[ri].u[f]; if (!u || !uCount(u)) return;
  const back = D.regions[ri].adj.find(j => (S.regions[j].owner === f || allied(S, f, S.regions[j].owner)) && uCount(S.regions[j].u[f]) + uCount(u) <= CAP_STACK);
  if (back != null) for (const t of ['inf','cav','sie']) addU(S, back, f, t, u[t]);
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

// ---------- 바다
function embark(S, k, ri, zi, m) {
  if (!D.regions[ri].sea.includes(zi)) return '이 지역과 닿은 해역이 아니다';
  const f = S.seas[zi].f[k]; if (!f || !f.ship) return '그 해역에 내 함선이 없다';
  const rd = S.regions[ri].ready[k] || { inf: 0, cav: 0, cav1: 0 };
  const inf = m.inf || 0, cav = m.cav || 0;
  if (inf > rd.inf || cav > rd.cav + rd.cav1) return '태울 수 있는 유닛이 모자라다';
  if (f.inf + f.cav + inf + cav > f.ship * 2) return `함선 1척에 2부대까지 태운다 (지금 ${f.ship}척)`;
  rd.inf -= inf; const c1 = Math.min(cav, rd.cav); rd.cav -= c1; rd.cav1 -= cav - c1;
  const u = S.regions[ri].u[k]; u.inf -= inf; u.cav -= cav; f.inf += inf; f.cav += cav; clean(S);
  if (k === S.player) log(S, 'info', `${rname(ri)}에서 ${inf + cav}부대가 배에 탔다.`);
  return null;
}
function sail(S, k, a, b) {
  if (!D.seas[a].adj.includes(b)) return '이웃 해역이 아니다';
  const f = S.seas[a].f[k]; if (!f) return '함대가 없다'; if (f.mv <= 0) return '이번 달에는 더 움직일 수 없다';
  const g = addF(S, b, k, { ship: 0 }); const mv = f.mv - 1;
  g.mv = g.ship ? Math.min(g.mv, mv) : mv; g.ship += f.ship; g.inf += f.inf; g.cav += f.cav; delete S.seas[a].f[k];
  seaBattle(S, k, b); return null;
}
function seaBattle(S, k, zi) {
  const z = S.seas[zi], f = z.f[k]; if (!f) return;
  for (const x in z.f) {
    if (!atWar(S, k, x) || !z.f[k]) continue; const g = z.f[x];
    const a = f.ship * 2 * (1 + rnd(S) * 0.5), d = g.ship * 2 * (1 + rnd(S) * 0.5);
    const [w, l] = a > d ? [f, g] : [g, f];
    l.ship -= Math.ceil(l.ship / 2); w.ship -= Math.floor(w.ship / 4);
    log(S, 'war', `해전: ${nm(a > d ? k : x)} 함대가 이겼다.`, [k, x]);
    clean(S);
  }
}
function land(S, k, zi, ri) {
  if (!D.regions[ri].sea.includes(zi)) return '이 해역과 닿은 지역이 아니다';
  const f = S.seas[zi].f[k]; if (!f || !(f.inf + f.cav)) return '내릴 부대가 없다';
  if (!canEnter(S, k, ri)) return `${nm(S.regions[ri].owner)}의 땅이다`;
  addU(S, ri, k, 'inf', f.inf); addU(S, ri, k, 'cav', f.cav); f.inf = 0; f.cav = 0;
  arrive(S, k, ri, null); return null;
}
function pillage(S, k, zi, ri) {
  const f = S.seas[zi].f[k]; if (!f || !f.ship) return '그 해역에 내 함선이 없다';
  if (f.pil) return '이 함대는 이번 달에 이미 약탈했다';
  if (!D.regions[ri].sea.includes(zi)) return '해역과 닿은 지역이 아니다';
  const o = S.regions[ri].owner; if (o === k || allied(S, k, o)) return '내 편의 땅이다';
  f.pil = true; S.regions[ri].pil = true; S.nations[k].gold += 3; relAdd(S, k, o, -10);
  log(S, 'war', `${nm(k)} 함대가 ${rname(ri)} 해안을 약탈했다.`, [k, o], 'pillage'); return null;
}

// ---------- 외교
function cooldown(S, k, t) { const c = S.nations[k].cd[t]; return c != null && S.turn - c < 3; }
function insult(S, k, t, hard) {
  if (cooldown(S, k, t)) return '같은 나라에는 3개월에 한 번만 할 수 있다';
  S.nations[k].cd[t] = S.turn; relAdd(S, k, t, hard ? -20 : -10);
  log(S, 'dip', `${jo(nm(k), '이/가')} ${jo(nm(t), '을/를')} ${hard ? '위협했다' : '모욕했다'}.`, [k, t], hard ? 'threat' : 'insult'); return null;
}
function gift(S, k, t) {
  const n = S.nations[k]; if (n.gold < 10) return '금 10이 필요하다'; if (n.gift === S.turn) return '선물은 한 달에 한 번';
  n.gold -= 10; n.gift = S.turn; S.nations[t].gold += 10; relAdd(S, k, t, 10);
  log(S, 'dip', `${jo(nm(k), '이/가')} ${nm(t)}에게 금 10을 선물했다.`, [k, t], 'gift'); return null;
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
  if (INVADE[t] && S.flags.invaded && S.nations[t].pers === HOSTILE && dur < 18) return false;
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
  '방어형': ['castle','farm','factory','port','mine'], '호전적 방어형': ['factory','mine','castle','farm','port'], '균형형': ['farm','factory','castle','mine','port'],
  '교역형': ['farm','port','factory','castle','mine'], '평화형': ['farm','castle','factory','port','mine'], '중립형': ['castle','farm','factory','mine','port'],
  '약탈형': ['port','farm','factory','castle','mine'], '호전형': ['factory','mine','farm','castle','port'],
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
  const want = Math.max(3, Math.round((mine.length * (wars.length ? 2 : 0.8) + (buildup ? mine.length * 1.5 : 0)) * dif(S).army));
  let have = armySize(S, k), guard = 0;
  while (have < want && guard++ < 12) {
    const atFront = enemiesNear.length ? enemiesNear : [n.cap];
    const i = atFront[Math.floor(rnd(S) * atFront.length)];
    const r = S.regions[i];
    if (r.act || uCount(r.u[k]) >= CAP_STACK) { const alt = mine.find(j => !S.regions[j].act && uCount(S.regions[j].u[k]) < CAP_STACK); if (alt == null) break; if (tryRecruit(S, k, alt, inc)) have++; else break; continue; }
    if (tryRecruit(S, k, i, inc)) have++; else break;
  }
  // 섬 침공을 위한 함선
  if ((buildup || (S.flags.invaded && INVADE[k] && pers === HOSTILE) || pers === '약탈형')) {
    let ships = 0; S.seas.forEach(z => { if (z.f[k]) ships += z.f[k].ship; });
    const port = mine.find(i => S.regions[i].b.includes('port') && !S.regions[i].act);
    const wantShips = pers === '약탈형' ? 4 : 6;
    if (port != null && ships < wantShips && n.gold > reserve + 4 && n.iron >= 1) recruit(S, k, port, 'ship', 1);
  }
  // 4) 군대
  aiArmies(S, k);
  aiFleets(S, k);
}
function tryRecruit(S, k, i, inc) {
  const n = S.nations[k], r = S.regions[i], reserve = inc.upkeep + 2;
  if (r.b.includes('factory') && n.iron >= 1 && n.gold >= 3 + reserve && rnd(S) < 0.4) return !recruit(S, k, i, 'cav', 1);
  if (n.gold >= 2 + reserve) return !recruit(S, k, i, 'inf', 1);
  return false;
}
function strengthAt(S, k, ri) { const u = S.regions[ri].u[k]; return u ? u.inf * 1 + u.cav * 3 + u.sie : 0; }
function defenseAt(S, k, ri) { let d = 0; for (const x of enemiesIn(S, k, ri)) { const u = S.regions[ri].u[x]; d += u.inf * 2 + u.cav + u.sie; } const r = S.regions[ri]; return d * terrainDef(ri) * (r.b.includes('castle') ? 2 : 1); }
function aiArmies(S, k) {
  const enemyRegions = new Set(); S.regions.forEach((r, i) => { if (atWar(S, k, r.owner)) enemyRegions.add(i); });
  const mine = owned(S, k);
  for (const i of mine.concat(S.regions.map((r, j) => j).filter(j => S.regions[j].owner !== k && S.regions[j].u[k]))) {
    const rd = S.regions[i].ready[k]; if (!rd) continue;
    if (enemyRegions.size) {
      // 이웃 적 지역 중 가장 약한 곳
      const targets = D.regions[i].adj.filter(j => enemyRegions.has(j)).sort((a, b) => defenseAt(S, k, a) - defenseAt(S, k, b));
      for (const j of targets) {
        const mv = movable(S, k, i, j); const keep = mine.includes(i) && frontier(S, k).includes(i) ? 1 : 0;
        const m = { inf: Math.max(0, mv.inf - keep), cav: mv.cav, sie: mv.sie };
        const atk = m.inf + m.cav * 3 + m.sie;
        if (atk > 0 && atk > defenseAt(S, k, j) * 1.1 && uCount(S.regions[j].u[k]) + m.inf + m.cav + m.sie <= CAP_STACK) { move(S, k, i, j, m); break; }
      }
      // 앞으로 나아가기
      const rd2 = S.regions[i].ready[k];
      if (rd2 && (rd2.inf + rd2.cav + rd2.sie) > 0 && !frontier(S, k).includes(i)) {
        const nx = bfsToward(S, k, i, enemyRegions);
        if (nx != null && !enemyRegions.has(nx) && canEnter(S, k, nx)) { const mv = movable(S, k, i, nx); const keep = i === S.nations[k].cap ? 1 : 0; const m = { inf: Math.max(0, mv.inf - keep), cav: mv.cav, sie: mv.sie }; if (m.inf + m.cav + m.sie && uCount(S.regions[nx].u[k]) + m.inf + m.cav + m.sie <= CAP_STACK) move(S, k, i, nx, m); }
      }
    } else if (S.turn % 3 === 0) {
      // 평화 시: 수도의 남는 군대를 관계가 나쁜 이웃 쪽 국경으로
      const nb = neighbors(S, k).sort((a, b) => S.rel[k][a] - S.rel[k][b])[0];
      if (!nb || i !== S.nations[k].cap) continue;
      const border = new Set(mine.filter(x => D.regions[x].adj.some(j => S.regions[j].owner === nb)));
      if (border.has(i)) continue;
      const nx = bfsToward(S, k, i, border); if (nx == null || S.regions[nx].owner !== k) continue;
      const mv = movable(S, k, i, nx); const m = { inf: Math.max(0, mv.inf - 2), cav: 0, sie: 0 };
      if (m.inf > 0 && uCount(S.regions[nx].u[k]) + m.inf <= CAP_STACK) move(S, k, i, nx, m);
    }
  }
}
function seaPath(from, goals) { const prev = new Map([[from, -1]]), q = [from]; while (q.length) { const x = q.shift(); if (goals.has(x) && x !== from) { let c = x; while (prev.get(c) !== from) c = prev.get(c); return c; } for (const j of D.seas[x].adj) if (!prev.has(j)) { prev.set(j, x); q.push(j); } } return null; }
function aiFleets(S, k) {
  const pers = S.nations[k].pers;
  const enemyCoast = new Set(); S.regions.forEach((r, i) => { if (atWar(S, k, r.owner) && D.regions[i].coastal) enemyCoast.add(i); });
  for (let zi = 0; zi < S.seas.length; zi++) {
    const f = S.seas[zi].f[k]; if (!f) continue;
    if (pers === '약탈형') {
      const tgt = D.seas[zi].coast.filter(i => { const o = S.regions[i].owner; return o !== k && !allied(S, k, o) && S.rel[k][o] < 0; });
      if (tgt.length && !f.pil && rnd(S) < 0.6) pillage(S, k, zi, tgt[Math.floor(rnd(S) * tgt.length)]);
      if (f.mv > 0 && rnd(S) < 0.5) { const nx = D.seas[zi].adj[Math.floor(rnd(S) * D.seas[zi].adj.length)]; sail(S, k, zi, nx); }
      continue;
    }
    if (!enemyCoast.size) continue;
    // 적 해안과 닿았고 부대를 태웠으면 상륙
    if (f.inf + f.cav) {
      const t = D.seas[zi].coast.filter(i => enemyCoast.has(i)).sort((a, b) => defenseAt(S, k, a) - defenseAt(S, k, b))[0];
      if (t != null && (f.inf + f.cav * 3) > defenseAt(S, k, t)) { land(S, k, zi, t); continue; }
      const goals = new Set(); enemyCoast.forEach(i => D.regions[i].sea.forEach(z => goals.add(z)));
      while (S.seas[zi].f[k] && S.seas[zi].f[k].mv > 0) { const nx = seaPath(zi, goals); if (nx == null) break; sail(S, k, zi, nx); zi = nx; if (goals.has(nx)) break; }
      continue;
    }
    // 비었으면 내 해안의 군대를 태운다
    const home = D.seas[zi].coast.filter(i => S.regions[i].owner === k && S.regions[i].ready[k]);
    for (const i of home) { const rd = S.regions[i].ready[k]; const room = f.ship * 2 - f.inf - f.cav; const keep = i === S.nations[k].cap ? 2 : 1; const inf = Math.min(room, Math.max(0, rd.inf - keep)); if (inf > 0) embark(S, k, i, zi, { inf, cav: 0 }); }
    if (!(f.inf + f.cav)) { // 군대가 있는 내 해안 쪽으로
      const goals = new Set(); owned(S, k).forEach(i => { const rd = S.regions[i].ready[k]; if (rd && rd.inf > 2) D.regions[i].sea.forEach(z => goals.add(z)); });
      if (f.mv > 0) { const nx = seaPath(zi, goals); if (nx != null) sail(S, k, zi, nx); }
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
  // 적 땅에 남아 있는데 지키는 군대가 없으면 점령
  S.regions.forEach((r, i) => { for (const k in r.u) if (atWar(S, k, r.owner) && uCount(r.u[k]) && !enemiesIn(S, k, i).length) capture(S, k, i); });
  // 설원 소모, 보급
  S.regions.forEach((r, i) => { for (const k in r.u) {
    if (D.regions[i].terrain === 'snow' && k !== 'sita' && r.owner !== k) takeLoss(r.u[k], 1);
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
    if (x < 0.02) { S.nations[k].gold += 5; log(S, 'event', `${nm(k)}에 풍작이 들었다 (금 +5).`, [k]); }
    else if (x < 0.04) { S.nations[k].gold = Math.max(0, S.nations[k].gold - 5); log(S, 'event', `${nm(k)}에 흉작이 들었다 (금 −5).`, [k]); } }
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
        const n = S.nations[k], mine = owned(S, k); n.gold += 40; n.iron += 10;
        let add = mine.length * 2;
        for (const i of mine.sort((a, b) => (D.regions[b].coastal - D.regions[a].coastal))) { if (add <= 0) break; const room = CAP_STACK - uCount(S.regions[i].u[k]); const c = Math.min(room, 3, add); if (c > 0) { addU(S, i, k, 'inf', c - (c > 1 ? 1 : 0)); if (c > 1) addU(S, i, k, 'cav', 1); add -= c; } }
        let ships = 0; S.seas.forEach(z => { if (z.f[k]) ships += z.f[k].ship; });
        const port = mine.find(i => S.regions[i].b.includes('port')); if (port != null && ships < 6) addF(S, D.regions[port].sea[0], k, { ship: 6 - ships });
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
  S.regions.forEach(r => { r.siege = null; });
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
const API = { jo, canEnter, COST, BNAME, UNAME, TNAME, UATK, UDEF, CAP_STACK, MAXT, setData, newGame, build, canBuild, recruit, canRecruit, move, canMove, movable, embark, sail, land, pillage,
  insult, gift, declare, propose, proposePeace, breakTreaty, answer, endTurn, incomeOf, power, owned, armySize, neighbors, atWar, allied, uCount, dateOf, nm, score, aiTurn, regIncome, TREATY, DIFF, disbandUnits, disbandShips, migrate, continueGame, stance, PERS_NOTE, mood };
if (typeof module !== 'undefined') module.exports = API; else root.Rules = API;
})(this);
