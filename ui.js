// 시드2 대륙 전략 — 화면
(() => {
'use strict';
const $ = id => document.getElementById(id);
const R = window.Rules;
const SAVE = 'seed2strat-save';
let D, S = null, W, H, regArr, seaArr, idIdx = {}, baseData, lum, comp, compCtx, ownerKey = '';
const flags = {};
const cv = $('map'), ctx = cv.getContext('2d');
let dpr = Math.min(window.devicePixelRatio || 1, 2), vw = 0, vh = 0;
let view = { s: 0.6, x: 0, y: 0 }, sel = null, mode = null, hintT = 0;

// ---------- 불러오기
async function boot() {
  D = await (await fetch('data.json')).json(); R.setData(D);
  W = D.W; H = D.H; D.regions.forEach((r, i) => idIdx[r.id] = i);
  const [base, label] = await Promise.all([img('base.jpg'), img('label.png')]);
  for (const k in D.nations) { flags[k] = new Image(); flags[k].src = `mini-${k}.png`; flags[k].onload = () => S && draw(); }
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(label, 0, 0); const L = x.getImageData(0, 0, W, H).data;
  regArr = new Uint8Array(W * H); seaArr = new Uint8Array(W * H);
  for (let p = 0, q = 0; p < W * H; p++, q += 4) { const v = L[q]; regArr[p] = v && idIdx[v] != null ? idIdx[v] + 1 : 0; seaArr[p] = L[q + 1]; }
  x.drawImage(base, 0, 0); baseData = x.getImageData(0, 0, W, H);
  lum = new Float32Array(W * H); const b = baseData.data;
  for (let p = 0, q = 0; p < W * H; p++, q += 4) lum[p] = (b[q] + b[q + 1] + b[q + 2]) / 765;
  comp = document.createElement('canvas'); comp.width = W; comp.height = H; compCtx = comp.getContext('2d');
  $('loading').style.display = 'none';
  resize(); startScreen();
}
const img = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

// ---------- 지도 합성 (나라 색 + 국경)
function recompose(force) {
  const col = regionColors();
  const key = mapMode + '|' + S.regions.map((r, i) => r.owner + col[i].join('.')).join(',');
  if (!force && key === ownerKey) return; ownerKey = key;
  const own = new Uint8Array(D.regions.length + 1); const keys = Object.keys(D.nations); const ki = {}; keys.forEach((k, i) => ki[k] = i + 1);
  S.regions.forEach((r, i) => own[i + 1] = ki[r.owner]);
  const pol = mapMode === 'pol', kb = pol ? 0.42 : 0.18, kc = 1 - kb, lo = pol ? 0.22 : 0.62, hi = pol ? 1.05 : 0.6;
  const out = compCtx.createImageData(W, H), o = out.data, b = baseData.data;
  for (let p = 0, q = 0; p < W * H; p++, q += 4) {
    const r = regArr[p];
    if (!r) { o[q] = b[q]; o[q + 1] = b[q + 1]; o[q + 2] = b[q + 2]; o[q + 3] = 255; continue; }
    const c = col[r - 1], l = lo + hi * lum[p];
    o[q] = b[q] * kb + c[0] * l * kc; o[q + 1] = b[q + 1] * kb + c[1] * l * kc; o[q + 2] = b[q + 2] * kb + c[2] * l * kc; o[q + 3] = 255;
  }
  // 국경: 주인이 다른 이웃 칸
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const p = y * W + x, r = regArr[p]; if (!r) continue; const a = own[r];
    const n1 = regArr[p + 1], n2 = regArr[p + W];
    if ((n1 && own[n1] !== a) || (n2 && own[n2] !== a)) for (const d of [0, -1, -W, 1, W]) { const qq = (p + d) * 4; if (regArr[p + d]) { o[qq] = o[qq] * 0.15 + 22; o[qq + 1] = o[qq + 1] * 0.15 + 17; o[qq + 2] = o[qq + 2] * 0.15 + 14; } }
  }
  compCtx.putImageData(out, 0, 0);
}

// ---------- 지도 종류 (정치 / 외교 / 관계도 / 건물)
let mapMode = 'pol', focus = null, bldType = 'castle';
const DIPC = { focus: [240, 225, 170], ally: [70, 175, 80], pass: [228, 204, 60], threat: [238, 132, 40], war: [208, 52, 42], peace: [66, 118, 214], none: [118, 118, 114] };
const DIPN = { ally: '동맹', pass: '통행권', threat: '위협·적대', war: '전쟁', peace: '불가침·휴전', none: '그 밖' };
const BLDC = { has: [80, 196, 92], no: [150, 150, 144], cant: [46, 46, 50] };
function focusK() { if (!focus || !S.nations[focus] || !S.nations[focus].alive) focus = S.player; return focus; }
function hostileSet(f) {
  const s = new Set();
  for (const l of S.log) if (l.t >= S.turn - 6 && /^(insult|threat|pillage)$/.test(l.act || '') && l.who && l.who.includes(f)) s.add(l.who[0] === f ? l.who[1] : l.who[0]);
  return s;
}
function dipStatus(f, o, hs) {
  if (R.atWar(S, f, o)) return 'war';
  if (R.allied(S, f, o)) return 'ally';
  if (S.rel[f][o] < -50 || hs.has(o)) return 'threat';
  if (S.nap[f][o] > S.turn || (S.truce[f][o] != null && S.truce[f][o] > S.turn)) return 'peace';
  if (S.pass[f][o]) return 'pass';
  return 'none';
}
function relCol(v) {
  const t = Math.max(-1, Math.min(1, v / 100)), g = [128, 128, 122];
  const e = t < 0 ? [212, 52, 40] : [60, 182, 78], a = Math.abs(t);
  return g.map((x, i) => Math.round(x + (e[i] - x) * a));
}
function canHave(i, b) { const d = D.regions[i]; if (b === 'castle') return Object.values(S.nations).some(n => n.alive && n.cap === i); return b === 'port' ? d.coastal : b === 'mine' ? d.terrain === 'mount' : b === 'farm' ? d.terrain === 'plain' : b === 'lumber' ? d.terrain === 'forest' : b === 'trade' ? d.terrain === 'desert' : b === 'magic' ? d.terrain === 'snow' : true; }
function regionColors() {
  if (mapMode === 'pol') return S.regions.map(r => D.nations[r.owner].color);
  if (mapMode === 'bld') return S.regions.map((r, i) => r.b.includes(bldType) ? BLDC.has : canHave(i, bldType) ? BLDC.no : BLDC.cant);
  const f = focusK();
  if (mapMode === 'rel') return S.regions.map(r => r.owner === f ? DIPC.focus : relCol(S.rel[f][r.owner]));
  const hs = hostileSet(f);
  return S.regions.map(r => r.owner === f ? DIPC.focus : DIPC[dipStatus(f, r.owner, hs)]);
}
function dot(c, t) { return `<span class="lg"><i style="background:rgb(${c.join(',')})"></i>${t}</span>`; }
function mapBar() {
  if (!S) return;
  document.querySelectorAll('#mmRow button').forEach(b => b.classList.toggle('on', b.dataset.mm === mapMode));
  const el = $('legend'); let h = '';
  if (mapMode === 'dip' || mapMode === 'rel') {
    const f = focusK();
    h += `<div class="lgt"><img src="mini-${f}.png" alt=""><b>${R.nm(f)}</b> 기준 <small>· 지역을 누르면 그 나라 기준으로 바뀌어요</small>${f !== S.player ? ` <button data-me="1">우리 나라</button>` : ''}</div>`;
    if (mapMode === 'dip') { const hs = hostileSet(f); const cnt = {}; for (const k in S.nations) if (k !== f && S.nations[k].alive) { const s = dipStatus(f, k, hs); cnt[s] = (cnt[s] || 0) + 1; }
      h += `<div>${['ally', 'pass', 'peace', 'threat', 'war', 'none'].map(s => dot(DIPC[s], DIPN[s] + (cnt[s] ? ' ' + cnt[s] : ''))).join('')}</div>`; }
    else h += `<div class="grad"><span>−100</span><i></i><span>0</span><i class="p"></i><span>+100</span></div>`;
  } else if (mapMode === 'bld') {
    const all = S.regions.filter(r => r.b.includes(bldType)).length, my = S.regions.filter(r => r.owner === S.player && r.b.includes(bldType)).length;
    h += `<div class="bt">${R.BLIST.map(b => `<button data-bt="${b}" class="${b === bldType ? 'on' : ''}">${R.BNAME[b]}</button>`).join('')}</div>`;
    h += `<div>${dot(BLDC.has, `있음 ${all}곳 (우리 ${my})`)}${dot(BLDC.no, '없음')}${dot(BLDC.cant, '지을 수 없는 지형')}</div>`;
  }
  el.innerHTML = h; el.style.display = h ? 'block' : 'none';
}
function setMapMode(m) { mapMode = m; if (m === 'dip' || m === 'rel') focusK(); recompose(); mapBar(); draw(); }
$('mmRow').addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.dataset.mm) setMapMode(b.dataset.mm); });
$('legend').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.bt) bldType = b.dataset.bt; if (b.dataset.me) focus = S.player; recompose(); mapBar(); draw(); });

// ---------- 그리기
function resize() { vw = innerWidth; vh = innerHeight; cv.width = vw * dpr; cv.height = vh * dpr; clampView(); draw(); }
function clampView() {
  const min = Math.min(vw / W, vh / H) * 0.98; view.s = Math.max(min, Math.min(1.6, view.s));
  const mw = W * view.s, mh = H * view.s;
  view.x = mw <= vw ? (vw - mw) / 2 : Math.min(0, Math.max(vw - mw, view.x));
  const tb = ($('top').offsetHeight || 60) + 4; view.y = mh <= vh - tb ? tb + (vh - tb - mh) / 2 : Math.min(tb, Math.max(vh - mh - 150, view.y));
}
function capPos(k) { const n = S.nations[k], d = D.nations[k]; return n.cap === n.capOrig ? [d.cx, d.cy] : [D.regions[n.cap].x, D.regions[n.cap].y]; }
function star(x, y, r) { ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.42 : r; ctx.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a)); } ctx.closePath(); ctx.fillStyle = '#f4f0e4'; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = '#141210'; ctx.stroke(); }
function badge(x, y, text, color, k) {
  ctx.font = 'bold 13px -apple-system,sans-serif'; const tw = ctx.measureText(text).width, fw = 21, fh = 14, w = fw + tw + 13;
  const mine = k === S.player;
  ctx.fillStyle = `rgb(${color})`; ctx.strokeStyle = mine ? '#ffe9a0' : '#111'; ctx.lineWidth = mine ? 2.2 : 1.2;
  roundRect(x - w / 2, y - 10, w, 20, 6); ctx.fill(); ctx.stroke();
  const fx = x - w / 2 + 3, fl = flags[k];
  if (fl && fl.complete && fl.naturalWidth) { ctx.drawImage(fl, fx, y - fh / 2, fw, fh); } else { ctx.fillStyle = '#0005'; ctx.fillRect(fx, y - fh / 2, fw, fh); }
  ctx.lineWidth = 1; ctx.strokeStyle = '#000'; ctx.strokeRect(fx, y - fh / 2, fw, fh);
  const c = color.split(',').map(Number), light = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 > 150;
  ctx.fillStyle = light ? '#111' : '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, fx + fw + 4 + tw / 2, y + 0.5);
}
function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function draw() {
  if (!S || !comp) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#1d1f1d'; ctx.fillRect(0, 0, cv.width, cv.height); return; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#16324a'; ctx.fillRect(0, 0, vw, vh);
  ctx.setTransform(dpr * view.s, 0, 0, dpr * view.s, dpr * view.x, dpr * view.y);
  ctx.imageSmoothingEnabled = true; ctx.drawImage(comp, 0, 0);
  const k = 1 / view.s; // 화면 크기 고정용
  const kb = k * Math.max(0.5, Math.min(1, view.s / 0.4)); // 군대 표시: 멀리서 보면 작게
  // 이동 가능 표시
  if (mode && mode.targets) for (const t of mode.targets) { const p = t.sea ? D.seas[t.i] : D.regions[t.i]; ctx.beginPath(); ctx.arc(p.x, p.y, 15 * k, 0, 7); ctx.fillStyle = t.attack ? '#e0583ccc' : '#8fd07acc'; ctx.fill(); ctx.lineWidth = 2 * k; ctx.strokeStyle = '#111'; ctx.stroke(); }
  ctx.save(); ctx.setLineDash([10 * k, 7 * k]); ctx.lineWidth = 3 * k; ctx.strokeStyle = '#ffe9a0cc';
  S.regions.forEach((r, i) => { if (!r.go || r.go[S.player] == null) return; const a = D.regions[i], b = D.regions[r.go[S.player]]; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]); ctx.beginPath(); ctx.arc(b.x, b.y, 7 * k, 0, 7); ctx.fillStyle = '#ffe9a0cc'; ctx.fill(); ctx.setLineDash([10 * k, 7 * k]); });
  ctx.restore();
  if (sel) { const p = sel.sea ? D.seas[sel.i] : D.regions[sel.i]; ctx.beginPath(); ctx.arc(p.x, p.y, 22 * k, 0, 7); ctx.lineWidth = 3 * k; ctx.strokeStyle = '#ffe9a0'; ctx.stroke(); }
  if (view.s > 0.42) {
    ctx.font = '600 12px -apple-system,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    D.regions.forEach((d, i) => { if (Math.sqrt(d.area) * view.s < 70) return; ctx.save(); ctx.translate(d.x, d.y - 15 * k); ctx.scale(k, k); ctx.lineWidth = 3.2; ctx.strokeStyle = '#000b'; ctx.strokeText(d.name, 0, 0); ctx.fillStyle = '#f6efd9'; ctx.fillText(d.name, 0, 0); ctx.restore(); });
  }
  for (const n in S.nations) if (S.nations[n].alive) { const [x, y] = capPos(n); ctx.save(); ctx.translate(x, y); ctx.scale(kb, kb); star(0, 0, 9); ctx.restore(); }
  ctx.save();
  S.regions.forEach((r, i) => {
    const list = Object.keys(r.u).filter(n => R.uCount(r.u[n])); if (!list.length) return;
    const d = D.regions[i];
    list.forEach((n, j) => { ctx.save(); ctx.translate(d.x, d.y + (15 + j * 22) * kb); ctx.scale(kb, kb); badge(0, 0, '⚔' + R.uCount(r.u[n]), D.nations[n].color.join(','), n); ctx.restore(); });
  });
  S.seas.forEach((z, i) => {
    const list = Object.keys(z.f); const d = D.seas[i];
    list.forEach((n, j) => { const f = z.f[n]; ctx.save(); ctx.translate(d.x, d.y + j * 22 * kb); ctx.scale(kb, kb); badge(0, 0, (f.inf ? '⚓' + f.inf : '') + (f.inf && f.pir ? ' ' : '') + (f.pir ? '☠' + f.pir : ''), D.nations[n].color.join(','), n); ctx.restore(); });
  });
  ctx.restore();
}

// ---------- 화면 위 정보
function topBar() {
  const me = S.player, n = S.nations[me], inc = R.incomeOf(S, me);
  const net = inc.gold - inc.upkeep;
  const f = $('myFlag'); if (f.dataset.k !== me) { f.src = `flag-${me}.png`; f.dataset.k = me; }
  $('res').innerHTML = `<div class="nm">${R.nm(me)}<span class="dt">${R.dateOf(S.turn)}${S.endless ? ' · 계속 중' : ''}</span></div><div class="rs"><span><em>타리온</em>${n.gold} <b style="color:${net >= 0 ? '#8fcf7a' : '#e06a5a'};font-weight:600">${net >= 0 ? '+' : ''}${net}</b></span><span><em>군대</em>${R.armySize(S, me)}</span><span><em>땅</em>${R.owned(S, me).length}</span></div>`;
  badges();
}
// ---------- 받은 외교 (AI가 나에게 한 행동)
const ACT = {
  gift: ['선물', '관계 +10', '#5fae5a'], insult: ['모욕', '관계 −10', '#d98a3a'], threat: ['위협', '관계 −20', '#d9623a'],
  war: ['선전포고', '전쟁', '#c8402f'], surprise: ['기습 선전포고', '전쟁', '#c8402f'], join: ['참전', '전쟁', '#c8402f'], pillage: ['해안 약탈', '관계 −10', '#c8402f'],
  break: ['조약 파기', '', '#d98a3a'], refuse: ['참전 거절', '', '#d98a3a'], sign: ['조약 체결', '관계 +5', '#5fae5a'], peace: ['강화', '전쟁 끝', '#5fae5a'],
  offer: ['조약 제안', '답을 기다림', '#4f8fc8'], offerPeace: ['강화 제안', '답을 기다림', '#4f8fc8'], call: ['참전 요청', '답을 기다림', '#4f8fc8'] };
function ui() { if (!S.ui) S.ui = { dip: 0, log: 0 }; return S.ui; }
function toMe(l) { const P = S.player; return l.act && l.who && l.who[0] !== P && l.who[1] === P && ACT[l.act]; }
function mine(l) { return !l.who || l.who.includes(S.player); }
function badges() {
  const u = ui(), a = S.log.filter(l => toMe(l) && (l.id || 0) > u.dip).length, b = S.log.filter(l => mine(l) && l.kind !== 'info' && (l.id || 0) > u.log).length;
  const x = $('nDip'), y = $('nLog'); x.textContent = a > 99 ? '99+' : a; x.style.display = a ? 'block' : 'none'; y.textContent = b > 99 ? '99+' : b; y.style.display = b ? 'block' : 'none';
}
function lastId() { return S.log.length ? (S.log[S.log.length - 1].id || 0) : 0; }
function ibRow(l, isNew) { const a = ACT[l.act], k = l.who[0]; return `<div class="ib${isNew ? ' new' : ''}" data-n="${k}"><img src="mini-${k}.png" alt=""><div class="tx">${l.text}<small>${R.dateOf(l.t)}${a[1] ? ' · ' + a[1] : ''}</small></div><span class="act" style="background:${a[2]}33;color:${a[2]};border:1px solid ${a[2]}">${a[0]}</span></div>`; }
function toasts(list) {
  const box = $('toasts'); box.innerHTML = '';
  const show = list.filter(l => !/^(offer|offerPeace|call)$/.test(l.act));
  if (show.length) { clearTimeout(hintT); $('hint').style.display = 'none'; }
  show.slice(0, 4).forEach((l, j) => {
    const a = ACT[l.act], k = l.who[0], el = document.createElement('div'); el.className = 'toast'; el.style.borderLeftColor = a[2];
    el.innerHTML = `<img src="mini-${k}.png" alt=""><div class="tx">${l.text}<small>${a[1] || a[0]}</small></div><span class="eff" style="color:${a[2]}">${a[0]}</span>`;
    el.onclick = () => { el.remove(); nationSheet(k, 'info'); };
    box.appendChild(el); setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 450); }, 5200 + j * 700);
  });
  if (show.length > 4) { const el = document.createElement('div'); el.className = 'toast'; el.innerHTML = `<div class="tx">그 밖에 ${show.length - 4}건 — 외교에서 보기</div>`; el.onclick = () => { box.innerHTML = ''; dipSheet(); }; box.appendChild(el); setTimeout(() => el.remove(), 7000); }
}
function mySheet() { nationSheet(S.player, 'info'); }
function hint(t, ms) { const h = $('hint'); h.textContent = t; h.style.display = 'block'; clearTimeout(hintT); if (ms !== 0) hintT = setTimeout(() => h.style.display = 'none', ms || 2400); }
function refresh() { recompose(); topBar(); mapBar(); draw(); if (sel) (sel.sea ? seaCard : regionCard)(sel.i); }

// ---------- 지역 카드
const card = $('card');
function hideCard() { card.style.display = 'none'; sel = null; mode = null; draw(); }
function flagImg(k) { return `<img src="flag-${k}.png" alt="">`; }
function unitLine(u) { return `군대 ${u.inf}`; }
function mini(k) { return `<img src="mini-${k}.png" alt="">`; }
function regionCard(i) {
  sel = { i }; const r = S.regions[i], d = D.regions[i], me = S.player, mine = r.owner === me;
  let h = `<div class="ch"><button class="fl" data-dip="${r.owner}" aria-label="${R.nm(r.owner)} 상태창">${flagImg(r.owner)}</button><h3>${d.name}</h3><button class="x" data-close="1" aria-label="닫기">✕</button></div>`;
  h += `<div class="sub">${R.nm(r.owner)} · ${R.TNAME[d.terrain]}${d.coastal ? ' · 해안' : ''} · 타리온 +${R.regIncome(S, i)}${S.nations[r.owner].cap === i ? ' · <b>수도</b>' : ''}${r.act && mine ? ' · <span style="color:#e0a45a">이번 달 행동 끝</span>' : ''}</div>`;
  h += `<div>${r.b.length ? r.b.map(b => `<span class="tag">${R.BNAME[b]}</span>`).join('') : '<span class="sub">건물 없음</span>'}</div>`;
  const units = Object.keys(r.u).filter(n => R.uCount(r.u[n]));
  if (units.length) h += `<div style="margin-top:6px">` + units.map(n => `<div class="army"><button class="fl sm" data-dip="${n}">${mini(n)}</button><b>${R.nm(n)}</b> ${unitLine(r.u[n])}</div>`).join('') + `</div>`;
  if (mine) {
    let bs = '';
    for (const b of R.BLIST) { const e = R.canBuild(S, me, i, b); if (e === '이미 있다' || (e && /지역에만|수도에만/.test(e))) continue; bs += `<button data-b="${b}" class="${e ? 'off' : ''}" data-why="${e || ''}">${R.BNAME[b]}<small>${e && /타리온이/.test(e) ? '타리온이 모자람' : e && /행동/.test(e) ? '이번 달 끝' : '타리온 ' + R.COST[b].gold}</small></button>`; }
    if (bs) h += `<div class="sec"><b>짓기</b>${bs}</div>`;
    let rs = '';
    for (const t of ['inf', 'pir']) { const e = R.canRecruit(S, me, i, t, 1); if (e && /팔콘만|항구/.test(e)) continue; rs += `<button data-r="${t}" class="${e ? 'off' : ''}" data-why="${e || ''}">${R.UNAME[t]}<small>${e && /타리온이/.test(e) ? '타리온이 모자람' : e && /행동/.test(e) ? '이번 달 끝' : '타리온 ' + R.COST[t].gold}</small></button>`; }
    if (rs) h += `<div class="sec"><b>모집</b>${rs}</div>`;
  }
  const my = r.u[me], canGo = R.movable(S, me, i, i).inf > 0, go = r.go && r.go[me] != null ? r.go[me] : null;
  if (go != null) h += `<div class="sub" style="color:#f0d68a;margin-top:6px">행군 중 → ${D.regions[go].name} (매달 한 칸) <button data-cgo="1" style="font-size:12px;padding:3px 8px;margin-left:4px">취소</button></div>`;
  if (my && R.uCount(my)) {
    h += `<div class="acts"><button class="main" data-mv="1">군대 이동</button>`;
    if (mine && r.b.includes('port') && d.sea.length) h += `<button data-emb="1" class="${canGo ? '' : 'off'}" data-why="${canGo ? '' : '이번 달에는 더 움직일 수 없다'}">바다로 나가기</button>`;
    h += `<button data-dis="1">해산</button></div>`;
  }
  if (mine) h += `<div class="acts"><button data-rally="1">여기로 군대 모으기</button></div>`;
  card.innerHTML = h; card.style.display = 'block'; draw();
}
function seaCard(z) {
  sel = { i: z, sea: true }; const s = S.seas[z], me = S.player;
  let h = `<div class="ch"><h3>바다 해역 ${z + 1}</h3><button class="x" data-close="1" aria-label="닫기">✕</button></div><div class="sub">닿은 지역: ${D.seas[z].coast.map(i => D.regions[i].name).join(', ') || '없음'}</div>`;
  const list = Object.keys(s.f);
  h += list.length ? list.map(n => { const f = s.f[n]; return `<div class="army"><button class="fl sm" data-dip="${n}">${mini(n)}</button><b>${R.nm(n)}</b> ${[f.inf ? `군대 ${f.inf}` : '', f.pir ? `해적선 ${f.pir}` : ''].filter(x => x).join(' · ')}${n === me ? ` · 이번 달 ${f.mv}칸 더` : ''}</div>`; }).join('') : '<div class="sub">바다에 있는 부대 없음</div>';
  const f = s.f[me];
  if (f) {
    const off = (c, w) => c ? `class="off" data-why="${w}"` : '';
    h += `<div class="acts"><button class="main" data-sail="1" ${off(!f.mv, '이번 달에는 더 움직일 수 없다')}>항해</button>`;
    if (f.inf) h += `<button data-land="1" ${off(!f.mv, '이번 달에는 더 움직일 수 없다 (다음 달에 상륙)')}>상륙</button>`;
    if (f.pir) h += `<button data-pil="1" ${off(f.pil, '이번 달에 이미 약탈했다')}>해안 약탈</button>`;
    h += `<button data-dship="1">해산</button></div>`;
  }
  card.innerHTML = h; card.style.display = 'block'; draw();
}
card.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !sel) return; const me = S.player, i = sel.i;
  if (b.classList.contains('off')) return hint(b.dataset.why || '지금은 할 수 없다', 2600);
  if (b.dataset.close) return hideCard();
  if (b.dataset.cgo) { R.cancelOrder(S, me, i); save(); hint('행군을 취소했다'); return regionCard(i); }
  if (b.dataset.rally) { const front = new Set(); const list = S.regions.map((r, j) => j).filter(j => j !== i && S.regions[j].u[me] && R.uCount(S.regions[j].u[me]));
    return sheetConfirm(`<h2>${R.jo(D.regions[i].name, '으로/로')} 군대 모으기</h2><div class="txt">적과 맞닿지 않은 지역의 우리 군대가 매달 한 칸씩 이리로 옵니다. 적과 맞닿은 지역의 군대는 그대로 두고, 수도에는 2부대를 남깁니다.</div>`, '모으기', () => { const e = R.rally(S, me, i); if (e) hint(e, 3000); else { hint('모이라고 명령했다', 2500); afterAction(); } regionCard(i); }); }
  if (b.dataset.dip) return nationSheet(b.dataset.dip, 'info');
  if (b.dataset.b) { const err = R.build(S, me, i, b.dataset.b); if (err) hint(err); save(); return refresh(); }
  if (b.dataset.r) return countPicker(`${R.UNAME[b.dataset.r]} 몇 ${b.dataset.r === 'pir' ? '척' : '부대'}?`, { n: 5 }, c => { const err = R.recruit(S, me, i, b.dataset.r, c.n); if (err) hint(err); save(); refresh(); }, b.dataset.r);
  if (b.dataset.mv) { const t = D.regions[i].adj.filter(j => !R.canMove(S, me, i, j)).map(j => ({ i: j, attack: R.atWar(S, me, S.regions[j].owner) || Object.keys(S.regions[j].u).some(x => R.atWar(S, me, x)) }));
    const ready = R.movable(S, me, i, i).inf > 0; mode = { kind: 'move', from: i, targets: ready ? t : [] };
    hint(ready ? '초록 = 이동, 빨강 = 공격 · 먼 곳을 누르면 행군 명령' : '이번 달엔 움직였다 · 먼 곳을 누르면 다음 달부터 행군', 0); return draw(); }
  if (b.dataset.emb) { const t = D.regions[i].sea.map(z => ({ i: z, sea: true })); if (t.length === 1) return pickEmbark(i, t[0].i); mode = { kind: 'embark', from: i, targets: t }; hint('나갈 바다를 누르세요', 0); return draw(); }
  if (b.dataset.sail) { const f = S.seas[i].f[me]; mode = { kind: 'sail', from: i, targets: D.seas[i].adj.map(z => ({ i: z, sea: true })) }; hint(`항해할 해역을 누르세요 (이번 달 ${f.mv}칸)`, 0); return draw(); }
  if (b.dataset.land) { mode = { kind: 'land', from: i, targets: D.seas[i].coast.filter(j => R.canEnter(S, me, j)).map(j => ({ i: j, attack: R.atWar(S, me, S.regions[j].owner) })) }; hint('상륙할 지역을 누르세요', 0); return draw(); }
  if (b.dataset.dis) { const u0 = S.regions[i].u[me]; return countPicker('해산할 군대 (돌려받는 것 없음, 유지비가 준다)', { inf: u0.inf }, val => { const e = R.disbandUnits(S, me, i, val); if (e) hint(e); else { hint('해산했다'); afterAction(); } if (S.regions[i]) regionCard(i); }, null, 0); }
  if (b.dataset.dship) { const f = S.seas[i].f[me]; return countPicker('바다에서 해산할 부대 (돌려받는 것 없음)', { inf: f.inf, pir: f.pir }, val => { const e = R.disbandSea(S, me, i, val); if (e) hint(e); else { hint('해산했다'); afterAction(); } seaCard(i); }, null, 0); }
  if (b.dataset.pil) { mode = { kind: 'pillage', from: i, targets: D.seas[i].coast.filter(j => S.regions[j].owner !== me).map(j => ({ i: j, attack: true })) }; hint('약탈할 해안 지역을 누르세요 (관계도 −10)', 0); return draw(); }
});
function countPicker(title, max, done, type, start) {
  const keys = Object.keys(max).filter(k => max[k] > 0); if (!keys.length) return hint('고를 유닛이 없다');
  const val = {}; keys.forEach(k => val[k] = type ? 1 : start === 0 ? 0 : max[k]);
  const label = { n: '수', inf: '군대', pir: '해적선' };
  const render = () => {
    let h = `<h2>${title}</h2>`;
    if (!type) h += `<div class="pk"><button data-q="all">전부</button><button data-q="half">절반</button><button data-q="none">없음</button></div>`;
    for (const k of keys) h += `<div class="row step" style="justify-content:space-between"><span style="min-width:70px;text-align:left">${label[k]}</span><button data-d="${k}:-5">−5</button><button data-d="${k}:-1">−</button><span style="min-width:28px">${val[k]}</span><button data-d="${k}:1">＋</button><button data-d="${k}:5">+5</button><small style="color:#a9a28c">/${max[k]}</small></div>`;
    if (type) { const c = R.COST[type]; h += `<div class="sub">비용: 타리온 ${c.gold * val.n}</div>`; }
    h += `<div class="row"><button class="main" data-ok="1" style="flex:1;padding:12px">확인</button><button data-x="1">취소</button></div>`;
    sheetOpen(h);
  };
  render();
  sheetHandler = b => {
    if (b.dataset.x) return sheetClose();
    if (b.dataset.ok) { sheetClose(); return done(val); }
    if (b.dataset.q) { keys.forEach(k => val[k] = b.dataset.q === 'all' ? max[k] : b.dataset.q === 'half' ? Math.ceil(max[k] / 2) : 0); return render(); }
    const [k, dd] = b.dataset.d.split(':'); val[k] = Math.max(0, Math.min(max[k], val[k] + +dd)); render();
  };
}

// ---------- 지도 조작
const pts = new Map(); let gest = null, tapStart = null;
cv.addEventListener('pointerdown', e => { try { cv.setPointerCapture(e.pointerId); } catch (_) {} pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 1) tapStart = { x: e.clientX, y: e.clientY, t: Date.now(), moved: false }; startGest(); });
cv.addEventListener('pointermove', e => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (tapStart && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) > 9) tapStart.moved = true; doGest(); });
const up = e => { if (!pts.has(e.pointerId)) return; pts.delete(e.pointerId); if (!pts.size && tapStart && !tapStart.moved) tap(e.clientX, e.clientY); if (pts.size) tapStart = null; startGest(); };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.002)); }, { passive: false });
function startGest() { const p = [...pts.values()]; gest = p.length === 1 ? { x: p[0].x, y: p[0].y, vx: view.x, vy: view.y } : p.length === 2 ? { d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), cx: (p[0].x + p[1].x) / 2, cy: (p[0].y + p[1].y) / 2, s: view.s, vx: view.x, vy: view.y } : null; }
function doGest() {
  const p = [...pts.values()]; if (!gest) return;
  if (p.length === 1 && gest.x != null) { view.x = gest.vx + p[0].x - gest.x; view.y = gest.vy + p[0].y - gest.y; }
  else if (p.length === 2 && gest.d) { const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), cx = (p[0].x + p[1].x) / 2, cy = (p[0].y + p[1].y) / 2; const s = Math.max(0.05, Math.min(1.6, gest.s * d / gest.d)); const mx = (gest.cx - gest.vx) / gest.s, my = (gest.cy - gest.vy) / gest.s; view.s = s; view.x = cx - mx * s; view.y = cy - my * s; }
  clampView(); draw();
}
$('zIn').onclick = () => S && zoomAt(vw / 2, vh / 2, 1.6);
$('zOut').onclick = () => S && zoomAt(vw / 2, vh / 2, 1 / 1.6);
$('zCap').onclick = () => { if (!S) return; centerOn(S.nations[S.player].cap); draw(); };
$('zAll').onclick = () => { if (!S) return; view.s = 0; clampView(); draw(); };
function zoomAt(x, y, f) { const mx = (x - view.x) / view.s, my = (y - view.y) / view.s; view.s *= f; clampView(); view.x = x - mx * view.s; view.y = y - my * view.s; clampView(); draw(); }
function hitAt(sx, sy) {
  const x = Math.floor((sx - view.x) / view.s), y = Math.floor((sy - view.y) / view.s);
  if (x < 0 || y < 0 || x >= W || y >= H) return null;
  // 표시(원) 근처를 먼저
  if (mode && mode.targets) for (const t of mode.targets) { const p = t.sea ? D.seas[t.i] : D.regions[t.i]; if (Math.hypot(p.x - x, p.y - y) < 22 / view.s) return t; }
  const r = regArr[y * W + x]; if (r) return { i: r - 1 };
  const z = seaArr[y * W + x]; if (z) return { i: z - 1, sea: true };
  return null;
}
function tap(sx, sy) {
  if (!S) return; const h = hitAt(sx, sy); const me = S.player;
  if (mode) {
    const m = mode, ok = h && m.targets.some(t => t.i === h.i && !!t.sea === !!h.sea);
    if (!ok && m.kind === 'move' && h && !h.sea && h.i !== m.from) { mode = null; $('hint').style.display = 'none'; return marchPick(m.from, h.i); }
    if (!ok) { mode = null; $('hint').style.display = 'none'; if (h) (h.sea ? seaCard : regionCard)(h.i); else hideCard(); return; }
    mode = null; $('hint').style.display = 'none';
    if (m.kind === 'move') { const mv = R.movable(S, me, m.from, h.i); return countPicker(`${R.jo(D.regions[h.i].name, '으로/로')} 보낼 군대`, mv, val => { const e = R.move(S, me, m.from, h.i, val); if (e) hint(e); else afterAction(); regionCard(h.i); }); }
    if (m.kind === 'embark') return pickEmbark(m.from, h.i);
    if (m.kind === 'sail') { const e = R.sail(S, me, m.from, h.i); if (e) hint(e); else afterAction(); return seaCard(h.i); }
    if (m.kind === 'land') { const e = R.land(S, me, m.from, h.i); if (e) hint(e); else afterAction(); return regionCard(h.i); }
    if (m.kind === 'pillage') { const e = R.pillage(S, me, m.from, h.i); if (e) hint(e); else afterAction(); return seaCard(m.from); }
  }
  if (h && !h.sea && (mapMode === 'dip' || mapMode === 'rel')) { const o = S.regions[h.i].owner; focus = o; hideCard(); recompose(); mapBar(); draw(); return; }
  if (!h) return hideCard();
  if (sel && sel.i === h.i && !!sel.sea === !!h.sea) return hideCard();
  (h.sea ? seaCard : regionCard)(h.i);
}
function marchPick(from, to) {
  const me = S.player, u = S.regions[from].u[me];
  if (R.pathNext(S, me, from, to) == null) { hint('그곳까지 갈 길이 없다 (남의 땅은 통행권·동맹·전쟁이 필요)', 3000); return regionCard(from); }
  return countPicker(`${R.jo(D.regions[to].name, '으로/로')} 행군 (매달 한 칸씩)`, { inf: u.inf }, val => { const e = R.setOrder(S, me, from, to, val.inf); if (e) hint(e, 3000); else { hint('행군 명령을 내렸다', 2200); afterAction(); } regionCard(from); });
}
function sheetConfirm(h, ok, fn) { sheetOpen(h + `<div class="row" style="margin-top:12px"><button class="main" data-ok="1" style="flex:1;padding:12px">${ok}</button><button data-x="1">취소</button></div>`); sheetHandler = b => { if (b.dataset.x) return sheetClose(); if (b.dataset.ok) { sheetClose(); fn(); } }; }
function pickEmbark(ri, zi) { const me = S.player; return countPicker('바다로 나갈 군대', R.movable(S, me, ri, ri), val => { const e = R.embark(S, me, ri, zi, val); if (e) hint(e); else afterAction(); seaCard(zi); }); }
function afterAction() { save(); recompose(); topBar(); draw(); const last = S.log[S.log.length - 1]; if (last && last.t === S.turn && last.kind === 'war') hint(last.text, 3500); }

// ---------- 시트
let sheetHandler = null;
function sheetOpen(h) { $('toasts').innerHTML = ''; $('sheetIn').innerHTML = h; $('sheet').style.display = 'flex'; }
function sheetClose() { $('sheet').style.display = 'none'; sheetHandler = null; }
$('sheet').addEventListener('click', e => { if (e.target.id === 'sheet') return sheetClose(); const b = e.target.closest('button,[data-n]'); if (b && sheetHandler) sheetHandler(b); });
function status(k) {
  const me = S.player, a = [];
  if (R.atWar(S, me, k)) a.push('<span class="tag" style="background:#6b2a24">전쟁</span>');
  if (R.allied(S, me, k)) a.push('<span class="tag" style="background:#245a6b">동맹</span>');
  if (S.nap[me][k] > S.turn) a.push(`<span class="tag">불가침 ~${R.dateOf(S.nap[me][k])}</span>`);
  if (S.pass[me][k]) a.push('<span class="tag">통행권</span>');
  return a.join('');
}
function relColor(v) { return v >= 40 ? '#8fcf7a' : v <= -50 ? '#e06a5a' : v < 0 ? '#e0a45a' : '#efe8d4'; }
function dipSheet() {
  const me = S.player;
  const list = Object.keys(S.nations).filter(k => k !== me && S.nations[k].alive).sort((a, b) => S.rel[me][b] - S.rel[me][a]);
  let h = `<h2>외교</h2>`;
  const seen = ui().dip, inbox = S.log.filter(toMe).slice(-30).reverse();
  if (inbox.length) h += `<div class="lbl" style="margin-top:0">우리에게 온 외교</div>` + inbox.slice(0, 6).map(l => ibRow(l, (l.id || 0) > seen)).join('') + (inbox.length > 6 ? `<div class="row"><button data-all="1">받은 외교 모두 보기 (${inbox.length})</button></div>` : '') + `<div class="lbl">나라 목록</div>`;
  ui().dip = lastId(); badges(); save();
  h += list.map(k => `<div class="nl" data-n="${k}">${flagImg(k)}<div class="nm">${R.nm(k)} ${status(k)}<small>${S.nations[k].pers} · 지역 ${R.owned(S, k).length} · 국력 ${R.power(S, k)}</small></div><div class="rel" style="color:${relColor(S.rel[me][k])}">${S.rel[me][k] > 0 ? '+' : ''}${S.rel[me][k]}</div></div>`).join('');
  h += `<div class="row" style="margin-top:12px"><button data-x="1">닫기</button></div>`;
  sheetOpen(h); sheetHandler = b => { if (b.dataset.x) return sheetClose(); if (b.dataset.all) return inboxSheet(); if (b.dataset.n) nationSheet(b.dataset.n, 'info'); };
}
function inboxSheet() {
  const inbox = S.log.filter(toMe).reverse();
  sheetOpen(`<h2>받은 외교</h2>${inbox.map(l => ibRow(l, false)).join('')}<div class="row" style="margin-top:12px"><button data-b="1">외교로</button><button data-x="1">닫기</button></div>`);
  sheetHandler = b => { if (b.dataset.x) return sheetClose(); if (b.dataset.b) return dipSheet(); if (b.dataset.n) nationSheet(b.dataset.n, 'info'); };
}
let natTab = 'info';
function flagChip(k) { return `<button class="fc" data-n="${k}"><img src="mini-${k}.png" alt="">${R.nm(k)}</button>`; }
function natStats(k) {
  const n = S.nations[k], inc = R.incomeOf(S, k), u = { inf: 0 }, f = { inf: 0, pir: 0 }, b = { castle: 0, farm: 0, lumber: 0, trade: 0, magic: 0, port: 0, mine: 0 };
  S.regions.forEach(r => { const x = r.u[k]; if (x) u.inf += x.inf; if (r.owner === k) r.b.forEach(t => { if (t in b) b[t]++; }); });
  S.seas.forEach(z => { const x = z.f[k]; if (x) { f.inf += x.inf; f.pir += x.pir; } });
  const alive = Object.keys(S.nations).filter(x => S.nations[x].alive), rank = alive.sort((a, c) => R.power(S, c) - R.power(S, a)).indexOf(k) + 1;
  return { n, inc, u, f, b, rank, alive: alive.length, regions: R.owned(S, k).length, power: R.power(S, k) };
}
function natInfo(k) {
  const me = S.player, st = natStats(k), n = st.n, tiers = { big: '대국', mid: '중견국', small: '소국' };
  const capName = D.regions[n.cap].name + (n.cap !== n.capOrig ? ` (원래 ${D.regions[n.capOrig].name})` : '');
  let h = '';
  if (k !== me) {
    const sd = R.stance(S, k, me), dc = ['#7a7a70', '#d9b23a', '#e0842f', '#d0402f'][sd.danger], dl = ['낮음', '주의', '높음', '매우 높음'][sd.danger];
    h += `<div class="stance" style="border-color:${dc}"><div class="st1"><span>우리에 대한 태도</span><b style="color:${relColor(sd.rel)}">${sd.mood}</b><span class="relv">관계도 ${sd.rel > 0 ? '+' : ''}${sd.rel}</span></div>`;
    h += `<div class="st2">위협도 <b style="color:${dc}">${dl}</b> · 힘 ${sd.pr >= 1 ? '우리의 ' + sd.pr.toFixed(1) + '배' : '우리의 ' + Math.round(sd.pr * 100) + '%'}${sd.neighbor ? ' · 국경을 맞댐' : ''}</div>`;
    h += `<ul>${sd.notes.map(t => `<li>${t}</li>`).join('')}</ul>`;
    if (sd.treaty) h += `<div class="st3">우리가 제안하면 · ${['pass', 'nap', 'ally'].map(t => `${R.TREATY[t].name} <b style="color:${sd.treaty[t] ? '#8fcf7a' : '#e06a5a'}">${sd.treaty[t] ? '수락' : '거절'}</b>`).join(' · ')}</div>`;
    h += `</div>`;
  }
  if (k === me && S.endless) h += `<div class="stance" style="border-color:#c9a64a"><b style="color:var(--gold)">${S.endless.win ? '이미 승리한 나라' : '5년 기한을 넘겨 계속 중'}</b><div class="st2">${R.dateOf(S.endless.t)} · ${S.endless.why}</div></div>`;
  h += `<div class="lbl">성향</div><div class="txt"><b>${n.pers}</b> — ${R.PERS_NOTE[n.pers] || ''}</div>`;
  h += `<div class="grid2">
    <div><small>등급</small>${tiers[D.nations[k].tier]}</div><div><small>국력</small>${st.power} <span class="dim">(${st.alive}국 중 ${st.rank}위)</span></div>
    <div><small>지역</small>${st.regions}</div><div><small>수도</small>${capName}</div>
    <div><small>타리온</small>${n.gold} <span class="dim">(수입 ${st.inc.gold} − 유지 ${st.inc.upkeep}${st.inc.free ? ` · 유지비 없는 부대 ${st.inc.free}` : ''})</span></div><div><small>군대</small>${st.u.inf + st.f.inf} <span class="dim">(땅 ${st.u.inf} · 바다 ${st.f.inf})</span></div>
    ${k === 'falc' || st.f.pir ? `<div><small>해적선</small>${st.f.pir}척</div>` : ''}
  </div>`;
  h += `<div class="lbl">건물</div><div class="txt">${R.BLIST.map(t => `${R.BNAME[t]} <b>${st.b[t]}</b>`).join(' · ')}</div>`;
  return h;
}
function natRel(k) {
  const me = S.player, others = Object.keys(S.nations).filter(x => x !== k && S.nations[x].alive);
  const grp = (f, t) => { const a = others.filter(f); return a.length ? `<div class="lbl">${t}</div><div class="row">${a.map(flagChip).join('')}</div>` : ''; };
  let h = grp(x => R.atWar(S, k, x), '전쟁 중') + grp(x => R.allied(S, k, x), '동맹') + grp(x => S.nap[k][x] > S.turn, '불가침') + grp(x => S.pass[k][x], '통행권') + grp(x => S.truce[k][x] != null && S.truce[k][x] > S.turn, '휴전(강화 뒤)');
  h += `<div class="lbl">모든 나라와의 관계도</div>`;
  h += others.sort((a, b) => S.rel[k][b] - S.rel[k][a]).map(x => { const v = S.rel[k][x], w = Math.abs(v) / 2;
    return `<div class="rl" data-n="${x}"><img src="mini-${x}.png" alt=""><span class="nm">${R.nm(x)}${x === me ? ' <em>우리</em>' : ''}</span><span class="bar"><i style="${v >= 0 ? 'left:50%' : `left:${50 - w}%`};width:${w}%;background:${v >= 0 ? '#5fae5a' : '#d0402f'}"></i></span><b style="color:${relColor(v)}">${v > 0 ? '+' : ''}${v}</b></div>`; }).join('');
  return h;
}
function natAct(k) {
  const me = S.player, rel = S.rel[me][k], war = R.atWar(S, me, k);
  const cd = S.nations[me].cd[k] != null && S.turn - S.nations[me].cd[k] < 3;
  let h = `<div>관계도 <b style="color:${relColor(rel)}">${rel}</b> ${status(k)}</div><div class="lbl">외교 행동</div><div class="row">`;
  if (!war) {
    h += `<button data-a="gift">선물 (타리온 10, +10)</button><button data-a="insult" ${cd ? 'disabled' : ''}>모욕 (−10)</button><button data-a="threat" ${cd ? 'disabled' : ''}>위협 (−20)</button>`;
    if (!S.pass[me][k]) h += `<button data-a="pass" ${rel < 20 ? 'disabled' : ''}>통행권 제안 (20+)</button>`;
    if (!(S.nap[me][k] > S.turn)) h += `<button data-a="nap" ${rel < 40 ? 'disabled' : ''}>불가침 제안 (40+)</button>`;
    if (!R.allied(S, me, k)) h += `<button data-a="ally" ${rel < 70 ? 'disabled' : ''}>동맹 제안 (70+)</button>`; else h += `<button data-a="unally">동맹 깨기</button>`;
    if (!R.allied(S, me, k)) h += `<button class="warn" data-a="war">${rel < -50 ? '선전포고 (정당한 전쟁)' : '기습 선전포고 (모든 나라 −30)'}</button>`;
  } else h += `<button class="main" data-a="peace">강화 제안</button>`;
  h += `</div>`;
  const hist = S.log.filter(l => l.act && l.who && l.who.includes(me) && l.who.includes(k)).slice(-8).reverse();
  if (hist.length) h += `<div class="lbl">최근 주고받은 외교</div>` + hist.map(l => `<div style="font-size:13px;padding:4px 0;border-bottom:1px solid #333"><span style="color:var(--dim)">${R.dateOf(l.t)}</span> ${l.text}</div>`).join('');
  return h;
}
function nationSheet(k, tab) {
  const me = S.player; if (tab) natTab = tab; if (k === me && natTab === 'act') natTab = 'info';
  const sd = k !== me ? R.stance(S, k, me) : null;
  let h = `<div class="nhead"><img src="flag-${k}.png" alt=""><div><h2>${R.nm(k)}${k === me ? ' <span class="tag">우리 나라</span>' : ''}</h2><div class="sub" style="margin:0">${S.nations[k].pers} · 지역 ${R.owned(S, k).length} · 국력 ${R.power(S, k)}${sd ? ` · <span style="color:${relColor(sd.rel)}">${sd.mood}</span>` : ''} ${k !== me ? status(k) : ''}</div></div></div>`;
  const tabs = [['info', '상태'], ['rel', '외교 관계']]; if (k !== me) tabs.push(['act', '외교 행동']);
  h += `<div class="tabs">${tabs.map(([t, l]) => `<button data-t="${t}" class="${t === natTab ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  h += natTab === 'rel' ? natRel(k) : natTab === 'act' ? natAct(k) : natInfo(k);
  h += `<div class="row" style="margin-top:12px">${k !== me ? '<button data-a="back">나라 목록</button>' : ''}<button data-x="1">닫기</button></div>`;
  sheetOpen(h);
  sheetHandler = b => {
    if (b.dataset.x) return sheetClose(); if (b.dataset.t) return nationSheet(k, b.dataset.t); if (b.dataset.n && !b.dataset.a) return nationSheet(b.dataset.n, 'info'); const a = b.dataset.a; if (!a) return;
    if (a === 'back') return dipSheet();
    let e = null;
    if (a === 'gift') e = R.gift(S, me, k);
    if (a === 'insult') e = R.insult(S, me, k, false);
    if (a === 'threat') e = R.insult(S, me, k, true);
    if (a === 'pass' || a === 'nap' || a === 'ally') e = R.propose(S, me, k, a);
    if (a === 'unally') e = R.breakTreaty(S, me, k, 'ally');
    if (a === 'peace') e = R.proposePeace(S, me, k);
    if (a === 'war') { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = '정말 선전포고? 한 번 더 누르세요'; return; } e = R.declare(S, me, k); }
    if (e === 'refused') hint(`${R.jo(R.nm(k), '이/가')} 거절했다`); else if (e) hint(e); else { const l = S.log[S.log.length - 1]; hint(l ? l.text : '완료'); }
    save(); topBar(); recompose(); draw(); nationSheet(k, 'act');
  };
}
function logSheet(onlyMine) {
  const me = S.player;
  const items = S.log.filter(l => !onlyMine || !l.who || l.who.includes(me)).slice(-120).reverse();
  ui().log = lastId(); badges(); save();
  let h = `<h2>소식</h2><div class="row"><button data-f="1">${onlyMine ? '모든 소식 보기' : '우리 나라 소식만'}</button><button data-x="1">닫기</button></div><div class="log">`;
  let last = null;
  for (const l of items) { if (l.t !== last) { h += `<div style="color:#e2c77e;font-weight:700;border:0;padding-top:10px">${R.dateOf(l.t)}</div>`; last = l.t; } h += `<div class="${l.kind}">${l.text}</div>`; }
  h += `</div>`; sheetOpen(h); sheetHandler = b => { if (b.dataset.x) return sheetClose(); if (b.dataset.f) logSheet(!onlyMine); };
}
function menuSheet() {
  sheetOpen(`<h2>메뉴</h2><div class="sub">난이도: ${(R.DIFF[S.diff] || R.DIFF.normal).name}</div><div class="row" style="flex-direction:column;align-items:stretch">
  <button data-m="export">세이브 백업 (.json 내보내기)</button><button data-m="import">백업 불러오기</button>
  <button data-m="help">규칙 요약</button><button class="warn" data-m="new">새 게임</button><button data-x="1">닫기</button></div>`);
  sheetHandler = b => {
    if (b.dataset.x) return sheetClose();
    const m = b.dataset.m;
    if (m === 'export') exportSave(); if (m === 'import') $('file').click();
    if (m === 'help') helpSheet();
    if (m === 'new') { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = '지금 판을 버리고 새 게임? 한 번 더 누르세요'; return; } sheetClose(); startScreen(true); }
  };
}
function helpSheet() {
  sheetOpen(`<h2>규칙 요약</h2><div style="font-size:14px;line-height:1.6">
  · 한 턴은 한 달, 5년(60턴)이 지나면 점수로 끝난다. 대륙 절반을 차지하거나 다른 나라 수도 자리 5곳을 차지하면 바로 이긴다.<br>
  · 지역마다 한 달에 한 번 건물 짓기나 모집을 할 수 있다. 성은 수도에만 있다. 공장은 아직 없다(나중에 버나드 전용 건물로 나온다).<br>
  · 수입: 지역 타리온 1(사막 0), 수도 +2, 건물마다 +2 — 농장(평지)·벌목지(숲)·광산(산맥)·교역소(사막)·마법탑(설원)·항구(해안). 군대·해적선마다 매달 타리온 1의 유지비.<br>
  · 병과는 군대 하나뿐(타리온 2). 팔콘만 해적선(타리온 4, 항구에서)을 만든다. 해적선은 바다에서 싸우고 해안을 약탈하지만 상륙은 못 한다.<br>
  · 전투: 공격 군대 수 vs 방어 군대 수 ×1.5 (산맥 ×1.5, 숲 ×1.25, 성 ×2, 무작위 0~50%). 진 쪽은 절반을, 이긴 쪽은 4분의 1을 잃는다. 지키는 군대가 없으면 바로 점령된다.<br>
  · 외교: 관계도 −50 미만이면 정당한 전쟁, 그 위에서 선전포고하면 모든 나라와 −30. 모욕·위협은 같은 나라에 3개월에 한 번.<br>
  · 남의 땅은 통행권·동맹·전쟁이 있어야 지날 수 있다.<br>
  · 바다: 배는 따로 없다. 항구가 있는 내 지역에서만 군대가 바다로 나간다(그달 1칸 더). 바다에서는 한 달에 2칸, 닿은 해안 어디든 상륙할 수 있다(상륙하면 그달 행동 끝). 상륙에 지면 남은 군대는 바다로 물러난다.<br>
  · 행군: 군대 이동에서 먼 지역을 누르면 매달 한 칸씩 알아서 간다(지도에 점선). 내 지역 카드의 「여기로 군대 모으기」는 적과 맞닿지 않은 곳의 군대를 모두 그리로 보낸다. 지역 카드의 국기를 누르면 그 나라 상태창이 열린다.<br>
  · 설원(시타 땅)에 들어간 남의 군대는 매달 3부대마다 1부대씩 잃는다.<br>
  · 한 지역에 둘 수 있는 군대 수에는 제한이 없다. 해산으로 군대를 줄여 유지비를 아낄 수 있다(돌려받는 것 없음).<br>
  · 승리하거나 5년이 지나도 계속 플레이를 고를 수 있다. 그때부터는 모든 영토를 잃을 때만 끝난다.<br>
  · 3년째가 끝나갈 무렵 시타와 버나드의 움직임을 조심하라.</div><div class="row"><button data-x="1">닫기</button></div>`);
  sheetHandler = b => { if (b.dataset.x) sheetClose(); };
}
function pendingSheet() {
  if (!S.pending.length) return false;
  const p = S.pending[0]; let q = '';
  if (p.type === 'treaty') q = `${R.jo(R.nm(p.from), '이/가')} <b>${R.jo(R.TREATY[p.treaty].name, '을/를')}</b> 제안했다.`;
  if (p.type === 'peace') q = `${R.jo(R.nm(p.from), '이/가')} <b>강화</b>를 제안했다.`;
  if (p.type === 'call') q = `동맹 ${R.jo(R.nm(p.from), '이/가')} ${R.jo(R.nm(p.against), '과/와')}의 전쟁에 <b>참전</b>을 요청했다. 거절하면 관계도 −40.`;
  if (p.type === 'invade') q = `버나드와 시타가 손을 잡고 대륙을 침공하자고 한다. <b>대륙 침공</b>에 나설까?`;
  const fk = p.from || (S.player === 'sita' ? 'bern' : 'sita');
  sheetOpen(`<h2 style="display:flex;gap:10px;align-items:center"><img src="flag-${fk}.png" style="width:54px;border:1px solid #000">외교 제안</h2><div style="font-size:16px;line-height:1.6">${q}</div><div class="row" style="margin-top:14px"><button class="main" data-y="1">수락</button><button data-n2="1">거절</button></div>`);
  sheetHandler = b => { if (!b.dataset.y && !b.dataset.n2) return; S.pending.shift(); R.answer(S, p, !!b.dataset.y); save(); sheetClose(); refresh(); if (!pendingSheet()) checkOver(); };
  return true;
}
function checkOver() {
  if (!S.over) return;
  const o = S.over, canGo = !o.final;
  let h = `<h2>${o.win ? '승리!' : o.final ? '패배' : '5년이 지났다'}</h2><div style="font-size:16px;line-height:1.6">${o.why}</div>`;
  if (o.scores) h += '<div class="lbl">점수</div>' + o.scores.slice(0, 6).map(([k, v]) => `<div style="display:flex;gap:8px;align-items:center;padding:2px 0"><img src="mini-${k}.png" style="width:24px;height:16px;border:1px solid #000">${R.nm(k)} ${v}점</div>`).join('');
  if (canGo) h += `<div style="margin-top:12px;font-size:15px">이대로 <b>계속 플레이</b>할까요? 계속하면 기한 없이 이어지고, 모든 영토를 잃을 때만 끝나요.</div>`;
  h += `<div class="row" style="margin-top:14px">${canGo ? '<button class="main" data-go="1">계속 플레이</button>' : ''}<button data-x="1">지도 보기</button><button ${canGo ? '' : 'class="main"'} data-nw="1">새 게임</button></div>`;
  sheetOpen(h);
  sheetHandler = b => {
    if (b.dataset.x) sheetClose();
    if (b.dataset.go) { const e = R.continueGame(S); if (e) return hint(e); save(); sheetClose(); refresh(); hint('계속 플레이 — 이제 기한이 없어요', 3000); }
    if (b.dataset.nw) { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = '정말 새 게임? 한 번 더 누르세요'; return; } sheetClose(); startScreen(true); }
  };
}

// ---------- 턴 넘기기
$('bEnd').onclick = () => {
  if (!S || S.over) return checkOver();
  if (S.pending.length) return pendingSheet();
  hideCard(); $('bEnd').disabled = true; $('bEnd').textContent = '다른 나라들이 움직이는 중…';
  setTimeout(() => {
    const before = S.log.length;
    try { R.endTurn(S); } catch (err) { console.error(err); hint('오류: ' + err.message, 6000); }
    save(); refresh();
    $('bEnd').disabled = false; $('bEnd').textContent = '다음 달 ▶';
    const news = S.log.slice(before).filter(l => !l.who || l.who.includes(S.player));
    toasts(S.log.slice(before).filter(toMe));
    if (!$('toasts').children.length) hint(`${R.dateOf(S.turn)} — 소식 ${news.length}건`, 2500);
    if (!pendingSheet()) { if (S.over) checkOver(); else if (news.some(l => l.kind === 'war' && l.who && l.who.includes(S.player))) logSheet(true); }
  }, 30);
};
$('bDip').onclick = () => S && dipSheet();
$('bLog').onclick = () => S && logSheet(true);
$('bMenu').onclick = () => S && menuSheet();
$('meBtn').onclick = () => S && mySheet();

// ---------- 저장
function save() { try { localStorage.setItem(SAVE, JSON.stringify(S)); } catch (e) { hint('저장 실패: 저장 공간이 부족합니다', 5000); } }
function exportSave() {
  const blob = new Blob([JSON.stringify({ game: 'SEED2 대륙 전략', saved: new Date().toString(), state: S })], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `seed2_strategy_${R.nm(S.player)}_${S.turn}턴.json`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
$('file').onchange = async e => {
  const f = e.target.files[0]; if (!f) return; e.target.value = '';
  try { const j = JSON.parse(await f.text()); const st = j.state || j; if (!st.regions || !st.nations || st.regions.length !== D.regions.length) throw new Error('이 게임의 세이브가 아닙니다');
    mapMode = 'pol'; focus = null; S = R.migrate(st); save(); sheetClose(); $('start').style.display = 'none'; ownerKey = ''; centerOn(S.nations[S.player].cap); refresh(); hint('백업을 불러왔습니다', 2500);
  } catch (err) { hint('불러오기 실패: ' + err.message, 5000); }
};

// ---------- 시작 화면
function centerOn(ri) { const d = D.regions[ri]; view.s = Math.min(1.6, Math.max(0.75, Math.max(vw / W, vh / H) * 1.6)); view.x = vw / 2 - d.x * view.s; view.y = vh / 2 - d.y * view.s; clampView(); }
let diff = (() => { try { return localStorage.getItem(SAVE + '-diff') || 'normal'; } catch (e) { return 'normal'; } })();
function startScreen(force) {
  let saved = null; try { saved = JSON.parse(localStorage.getItem(SAVE) || 'null'); } catch (e) {}
  const el = $('start'); el.style.display = 'block';
  const tiers = { big: '대국', mid: '중견국', small: '소국' };
  const keys = Object.keys(D.nations).sort((a, b) => ['big','mid','small'].indexOf(D.nations[a].tier) - ['big','mid','small'].indexOf(D.nations[b].tier));
  let h = `<h1>시드2 대륙 전략</h1><p class="c">전쟁 직전의 대륙 · 한 나라를 골라 5년을 이끌어라</p>`;
  if (saved && saved.regions && !force) h += `<div class="row" style="justify-content:center;margin-bottom:14px"><button class="main" id="cont">이어하기 — ${R.nm(saved.player)}, ${R.dateOf(saved.turn)}${saved.diff && R.DIFF[saved.diff] ? ' · ' + R.DIFF[saved.diff].name : ''}</button></div>`;
  h += `<div class="row" style="justify-content:center;margin-bottom:10px"><button id="imp">백업 불러오기</button></div>`;
  h += `<div class="diff"><div class="dl">난이도</div><div class="dr">${Object.keys(R.DIFF).map(d => `<button data-d="${d}" class="${d === diff ? 'on' : ''}">${R.DIFF[d].name}</button>`).join('')}</div><div class="dn" id="dnote">${R.DIFF[diff].note}</div></div><div class="grid">`;
  h += keys.map(k => { const n = D.nations[k]; const cnt = D.regions.filter(r => r.owner === k).length; return `<div class="pick" data-k="${k}"><img src="flag-${k}.png" alt=""><b>${n.name}</b><small>${tiers[n.tier]} · ${n.pers} · 지역 ${cnt}</small></div>`; }).join('');
  h += `</div>`; el.innerHTML = h;
  if ($('cont')) $('cont').onclick = () => { mapMode = 'pol'; focus = null; S = R.migrate(saved); el.style.display = 'none'; ownerKey = ''; centerOn(S.nations[S.player].cap); refresh(); pendingSheet() || checkOver(); };
  $('imp').onclick = () => $('file').click();
  el.querySelectorAll('.diff button').forEach(b => b.onclick = () => { diff = b.dataset.d; try { localStorage.setItem(SAVE + '-diff', diff); } catch (e) {} el.querySelectorAll('.diff button').forEach(x => x.classList.toggle('on', x === b)); $('dnote').textContent = R.DIFF[diff].note; });
  el.querySelectorAll('.pick').forEach(p => p.onclick = () => {
    if (p.dataset.sure !== '1') { el.querySelectorAll('.pick').forEach(q => { q.dataset.sure = ''; q.style.borderColor = ''; }); p.dataset.sure = '1'; p.style.borderColor = '#e2c77e'; p.querySelector('small').textContent = '한 번 더 누르면 시작'; return; }
    mapMode = 'pol'; focus = null; S = R.newGame(p.dataset.k, undefined, diff); save(); el.style.display = 'none'; ownerKey = ''; centerOn(S.nations[S.player].cap); refresh(); hint(`${R.nm(S.player)}의 군주가 되었다. 지역을 눌러 보세요.`, 4000);
  });
}

window.__game = { get S() { return S; }, get view() { return view; }, get D() { return D; } };
addEventListener('resize', resize);
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('contextmenu', e => e.preventDefault());
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
boot().catch(e => { $('loading').textContent = '불러오기 실패: ' + e.message; });
})();
