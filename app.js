'use strict';

/* =========================================================
   Semanal: orçamento mensal dividido em semanas
   Dados ficam só no navegador (localStorage).
   ========================================================= */

const KEY = 'semanal.v1';

/* ---------------- datas ---------------- */
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const addMonthsISO = (s, n) => {
  const d = parse(s); const day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last)); return iso(d);
};
const today = () => iso(new Date());
const dow = s => { const g = parse(s).getDay(); return g === 0 ? 7 : g; }; // seg=1 ... dom=7
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESL = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const fmtDay = s => { const d = parse(s); return `${d.getDate()} ${MES[d.getMonth()]}`; };
const fmtRange = (a, b) => {
  const da = parse(a), db = parse(b);
  return da.getMonth() === db.getMonth() ? `${da.getDate()} a ${db.getDate()} ${MES[db.getMonth()]}` : `${fmtDay(a)} a ${fmtDay(b)}`;
};
const keyOf = s => s.slice(0, 7);
const keyAdd = (k, n) => {
  let [y, m] = k.split('-').map(Number); m += n;
  y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1;
  return `${y}-${pad(m)}`;
};
const keyLabel = k => { const [y, m] = k.split('-').map(Number); return `${MESL[m - 1]} ${y}`; };
const keyShort = k => MES[Number(k.slice(5, 7)) - 1];

/* ---------------- dinheiro ---------------- */
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const r2 = n => Math.round(n * 100) / 100;
const sum = a => a.reduce((x, y) => x + (Number(y) || 0), 0);
function money(n, opts = {}) {
  if (S.settings.hide && !opts.force) return 'R$ ••••';
  let s = BRL.format(Math.abs(n));
  if (n < -0.004) s = '−' + s;
  else if (opts.sign && n > 0.004) s = '+' + s;
  return s;
}
function parseMoney(s) {
  s = String(s || '').replace(/[^\d,.]/g, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return Math.abs(parseFloat(s)) || 0;
}
const moneyIn = n => (n ? r2(n).toFixed(2).replace('.', ',') : '');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

/* ---------------- estado ---------------- */
function defaults() {
  return {
    settings: { salary: 0, fixed: [], savings: 0, ignored: [], reserveInitial: 0, hide: false, learned: {} },
    months: [], // {key, start, end, salary, fixed:[{name,value}], savings, faturaManual, overrides:{weekStart: valor}}
    txs: [],    // {id, date, amount, merchant, cat, n, ignored, src}
    seen: []
  };
}
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw), base = defaults();
      return { ...base, ...d, settings: { ...base.settings, ...(d.settings || {}) } };
    }
  } catch (e) { /* dados corrompidos: começa do zero */ }
  return defaults();
}
let S = load();
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }

/* ---------------- categorias ---------------- */
const CATS = {
  mercado: { l: 'Mercado', i: 'cart', k: ['mercad', 'supermerc', 'carrefour', 'assai', 'atacad', 'pao de acucar', ' extra ', 'hortifruti', 'sacolao', ' dia ', 'zaffari', 'muffato', 'condor', 'savegnago', 'sonda', 'st marche', 'oba hortifruti', 'emporio', 'acougue'] },
  transporte: { l: 'Transporte', i: 'car', k: ['uber', ' 99 ', '99app', '99 pop', 'posto', 'shell', 'ipiranga', 'petrobras', ' br mania', 'estacion', 'sem parar', 'conectcar', 'veloe', 'metro', 'cptm', 'bilhete', 'onibus', 'cabify', 'indriver', 'zul '] },
  alimentacao: { l: 'Alimentação', i: 'food', k: ['ifood', 'rappi', 'restaur', 'lanch', 'padaria', 'panific', 'burger', 'mcdonald', 'mc donald', 'bk ', 'subway', 'pizza', 'sushi', 'cafe', 'coffee', 'starbucks', 'bar ', 'boteco', 'churrasc', 'outback', 'habib', 'giraffas', 'spoleto', 'sorvet', 'acai', 'doceria', 'confeit', 'food'] },
  lazer: { l: 'Lazer', i: 'star', k: ['netflix', 'spotify', 'disney', 'prime video', 'hbo', 'globoplay', 'youtube', 'deezer', 'cinema', 'cinemark', 'kinoplex', 'ingresso', 'sympla', 'eventim', 'steam', 'playstation', 'xbox', 'nintendo', 'teatro', 'show', 'parque', 'clube'] },
  saude: { l: 'Saúde', i: 'heart', k: ['drogaria', 'farmac', 'raia', 'drogasil', 'pague menos', 'panvel', 'pacheco', 'clinica', 'hospital', 'laborat', 'odonto', 'medic', 'academia', 'smart fit', 'smartfit'] },
  compras: { l: 'Compras', i: 'bag', k: ['amazon', 'mercadolivre', 'mercado livre', 'mercadopago', 'shopee', 'shein', 'magalu', 'magazine', 'americanas', 'renner', 'riachuelo', 'c&a', 'cea ', 'zara', 'centauro', 'netshoes', 'aliexpress', 'casas bahia', 'leroy', 'kalunga', 'livraria'] },
  casa: { l: 'Casa', i: 'home', k: ['eletro', 'tok stok', 'tokstok', 'camicado', 'lavanderia', 'pet', 'cobasi', 'petz', 'material de constr'] },
  outros: { l: 'Outros', i: 'dots', k: [] }
};
function guessCat(m) {
  const n = norm(m);
  if (!n) return 'outros';
  if (S.settings.learned[n]) return S.settings.learned[n];
  const padded = ' ' + n + ' ';
  for (const [id, c] of Object.entries(CATS)) if (c.k.some(k => padded.includes(k))) return id;
  return 'outros';
}
const isIgnored = m => { const n = norm(m); return !!n && S.settings.ignored.some(k => norm(k) && n.includes(norm(k))); };

/* ---------------- ícones ---------------- */
const ICONS = {
  cart: '<path d="M3 4h2l2.4 11h10.8L21 8H6.2"/><circle cx="9" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/>',
  car: '<path d="M5 11l1.5-4.3A2 2 0 0 1 8.4 5.3h7.2a2 2 0 0 1 1.9 1.4L19 11"/><rect x="3" y="11" width="18" height="6" rx="2"/><path d="M6.5 17v2M17.5 17v2"/><circle cx="7.5" cy="14" r=".8"/><circle cx="16.5" cy="14" r=".8"/>',
  food: '<path d="M6 3v7a2 2 0 0 0 4 0V3M8 12v9"/><path d="M17 21V3c-2 1.2-3 4-3 7.5h3"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20z"/>',
  bag: '<path d="M5 8h14l-1.2 12H6.2z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>',
  home: '<path d="M4 11l8-6.5 8 6.5"/><path d="M6 9.5V20h12V9.5"/>',
  dots: '<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M3 3l18 18"/><path d="M10.6 6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.9 3.7M6.6 6.6A16.6 16.6 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.6-1.2"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  chart: '<path d="M4 20h16"/><path d="M7 16v-5M12 16V7M17 16v-3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5"/><path d="M5 20h14"/>',
  repeat: '<path d="M17 2.5l3 3-3 3"/><path d="M4 11V9.5a4 4 0 0 1 4-4h12"/><path d="M7 21.5l-3-3 3-3"/><path d="M20 13v1.5a4 4 0 0 1-4 4H4"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18"/><path d="M16 14.5h2"/>'
};
const icon = (n, s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`;

/* ---------------- meses e semanas ---------------- */
const sortedMonths = () => [...S.months].sort((a, b) => (a.start < b.start ? -1 : 1));
const monthOn = d => S.months.find(m => m.start <= d && d <= m.end);
const monthByKey = k => S.months.find(m => m.key === k);
function weeksOf(m) {
  const out = []; let cur = m.start;
  while (cur <= m.end) {
    let end = addDays(cur, 7 - dow(cur));
    if (end > m.end) end = m.end;
    out.push({ start: cur, end });
    cur = addDays(end, 1);
  }
  return out;
}
// valor que entra na semana da compra: à vista = total, parcelado = 1ª parcela
const firstInst = t => r2(t.amount / (t.n || 1));
// mês de referência (chave) da compra, para saber em que fatura cada parcela cai
const txKey = t => { const m = monthOn(t.date); return m ? m.key : keyOf(t.date); };

function calc(m, ref = today()) {
  const weeks = weeksOf(m);
  const fixedTotal = r2(sum(m.fixed.map(f => f.value)));
  // parcelas 2..n de compras de meses anteriores que caem neste mês
  const parcelas = [];
  for (const t of S.txs) {
    if (t.ignored || !(t.n > 1)) continue;
    const base = txKey(t);
    for (let k = 2; k <= t.n; k++) if (keyAdd(base, k - 1) === m.key) parcelas.push({ t, k, value: firstInst(t) });
  }
  const faturaAuto = r2(sum(parcelas.map(p => p.value)));
  const fatura = r2(faturaAuto + (m.faturaManual || 0));
  const available = r2(m.salary - fixedTotal - m.savings - fatura);

  const ov = m.overrides || {};
  const manualSum = sum(weeks.filter(w => ov[w.start] != null).map(w => ov[w.start]));
  const free = weeks.filter(w => ov[w.start] == null).length;
  const each = free ? (available - manualSum) / free : 0;

  const adj = new Array(weeks.length).fill(0);
  let surplus = 0, reserveUsed = 0;
  weeks.forEach((w, i) => {
    w.i = i;
    w.manual = ov[w.start] != null;
    w.base = r2(w.manual ? ov[w.start] : each);
    w.txs = S.txs.filter(t => t.date >= w.start && t.date <= w.end).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.created || 0) - (a.created || 0)));
    w.spent = r2(sum(w.txs.filter(t => !t.ignored).map(firstInst)));
    w.adj = r2(adj[i]);
    w.budget = r2(w.base + adj[i]);
    w.left = r2(w.budget - w.spent);
    w.closed = w.end < ref;
    w.current = w.start <= ref && ref <= w.end;
    if (w.closed) {
      if (w.left >= 0) surplus += w.left;
      else {
        // estourou: desconta igualmente das próximas semanas do mês; na última, sai da reserva
        const rest = weeks.length - i - 1;
        if (rest > 0) for (let j = i + 1; j < weeks.length; j++) adj[j] += w.left / rest;
        else reserveUsed += -w.left;
      }
    }
  });
  const spent = r2(sum(weeks.map(w => w.spent)));
  return { weeks, fixedTotal, parcelas, faturaAuto, fatura, available, surplus: r2(surplus), reserveUsed: r2(reserveUsed), spent };
}
function reserveTotal() {
  return r2(S.settings.reserveInitial + sum(S.months.map(m => { const c = calc(m); return c.surplus - c.reserveUsed; })));
}
function catTotals(txs) {
  const out = {};
  for (const t of txs) if (!t.ignored) out[t.cat] = (out[t.cat] || 0) + firstInst(t);
  return Object.entries(out).map(([k, v]) => ({ k, v: r2(v) })).sort((a, b) => b.v - a.v);
}
function guessStart() {
  const d = new Date();
  const s = new Date(d.getFullYear(), d.getMonth() - (d.getDate() >= 28 ? 0 : 1), 28);
  return iso(s);
}
function newMonth() {
  const last = sortedMonths().at(-1);
  const start = last ? addDays(last.end, 1) : guessStart();
  const end = addDays(addMonthsISO(start, 1), -1);
  const key = keyOf(end);
  if (monthByKey(key)) { toast('Esse mês já existe'); return null; }
  const st = S.settings;
  const m = {
    key, start, end,
    salary: st.salary || (last ? last.salary : 0),
    fixed: (st.fixed.length ? st.fixed : (last ? last.fixed : [])).map(f => ({ ...f })),
    savings: st.savings || (last ? last.savings : 0),
    faturaManual: 0,
    overrides: {}
  };
  S.months.push(m); save();
  return m;
}

/* ---------------- navegação ---------------- */
let view = 'home';
let planKey = null;
let histKey = null;
function go(v) { view = v; render(); window.scrollTo(0, 0); }

function render() {
  const html = { home: viewHome, plan: viewPlan, history: viewHistory, settings: viewSettings }[view]();
  $('#app').innerHTML = html + tabbar();
}
function tabbar() {
  const t = (id, ic, l) => `<button class="tab ${view === id ? 'on' : ''}" data-act="go" data-v="${id}">${icon(ic, 24)}<span>${l}</span></button>`;
  return `<nav class="tabbar">${t('home', 'wallet', 'Semana')}${t('plan', 'cal', 'Mês')}${t('history', 'chart', 'Histórico')}${t('settings', 'gear', 'Ajustes')}</nav>`;
}
const $ = (s, el = document) => el.querySelector(s);

/* ---------------- tela: semana (início) ---------------- */
function txRow(t) {
  const c = CATS[t.cat] || CATS.outros, inst = t.n > 1;
  return `<div class="row tap ${t.ignored ? 'ignored' : ''}" data-act="edit" data-id="${t.id}">
    <div class="ic">${icon(c.i)}</div>
    <div class="mid"><div class="t">${esc(t.merchant || 'Sem nome')}${inst ? `<span class="badge">${t.n}x</span>` : ''}${t.ignored ? '<span class="badge">fixo</span>' : ''}</div>
    <div class="s">${c.l} · ${fmtDay(t.date)}</div></div>
    <div class="v num">${money(inst ? firstInst(t) : t.amount)}${inst ? `<small>total ${money(t.amount)}</small>` : ''}</div></div>`;
}
function catRows(list) {
  if (!list.length) return '<p class="muted">Nenhum gasto por aqui ainda.</p>';
  const max = list[0].v || 1;
  return list.map(({ k, v }) => {
    const c = CATS[k] || CATS.outros;
    return `<div class="row"><div class="ic">${icon(c.i)}</div><div class="mid"><div class="t">${c.l}</div><div class="catbar"><i style="width:${Math.max(2, v / max * 100)}%"></i></div></div><div class="v num">${money(v)}</div></div>`;
  }).join('');
}
function viewHome() {
  const t = today(), m = monthOn(t);
  if (!m) {
    const none = !S.months.length;
    return `<div class="hero"><div class="hero-top"><div class="who"><b>Semanal</b></div></div>
      <div class="label">${none ? 'Olá!' : 'Mês novo'}</div><div class="big" style="font-size:28px">${none ? 'Vamos montar seu primeiro mês' : 'O mês atual ainda não foi configurado'}</div>
      <div class="sub">Salário, gastos fixos, meta para guardar e fatura inicial. O resto o app divide por semana.</div></div>
      <div class="section"><button class="btn block" data-act="new-month">${icon('plus', 20)} Configurar mês</button>
      ${none ? '<p class="tiny" style="margin-top:14px">Dica: em Ajustes você pode salvar salário, fixos e meta como padrão para os próximos meses.</p>' : ''}</div>`;
  }
  const c = calc(m), w = c.weeks.find(x => x.current);
  const pct = w.budget > 0 ? Math.min(100, w.spent / w.budget * 100) : (w.spent > 0 ? 100 : 0);
  const over = w.left < 0;
  const notes = [];
  if (w.adj < -0.004) notes.push(`Inclui ${money(w.adj)} de estouro de semanas anteriores`);
  if (w.manual) notes.push('Valor desta semana definido por você');
  const weekTx = w.txs;
  const surplus = c.surplus;
  return `
  <div class="hero">
    <div class="hero-top">
      <div class="who">Semana <b>${w.i + 1} de ${c.weeks.length}</b> · ${keyLabel(m.key)}</div>
      <button class="icon-btn" data-act="hide" aria-label="Mostrar ou esconder valores">${icon(S.settings.hide ? 'eyeoff' : 'eye')}</button>
    </div>
    <div class="label">${over ? 'Estourou nesta semana' : 'Resta nesta semana'}</div>
    <div class="big num ${over ? 'neg' : ''}">${money(w.left)}</div>
    <div class="sub">Gastou ${money(w.spent)} de ${money(w.budget)} · ${fmtRange(w.start, w.end)}</div>
    <div class="meter"><i class="${over ? 'over' : ''}" style="width:${pct}%"></i></div>
    ${notes.map(n => `<div class="note">${n}</div>`).join('')}
  </div>
  <div class="shortcuts">
    <button class="sc" data-act="add"><div class="circle">${icon('plus')}</div><span>Gasto</span></button>
    <button class="sc" data-act="go" data-v="plan"><div class="circle">${icon('cal')}</div><span>Semanas</span></button>
    <button class="sc" data-act="go-fixed"><div class="circle">${icon('repeat')}</div><span>Fixos</span></button>
    <button class="sc" data-act="go" data-v="history"><div class="circle">${icon('chart')}</div><span>Histórico</span></button>
    <button class="sc" data-act="export-month" data-k="${m.key}"><div class="circle">${icon('download')}</div><span>Planilha</span></button>
  </div>
  <div class="section">
    <h2>Gastos da semana por categoria</h2>
    ${catRows(catTotals(weekTx))}
  </div>
  <div class="section">
    <h2>Guardado neste mês</h2>
    <div class="stats">
      <div class="stat"><div class="k">Meta do mês</div><div class="n num">${money(m.savings)}</div></div>
      <div class="stat"><div class="k">Sobras das semanas</div><div class="n num">${money(surplus, { sign: true })}</div></div>
      <div class="stat wide"><div class="k">Total guardado</div><div class="n num">${money(m.savings + surplus)}</div></div>
    </div>
    <p class="tiny" style="margin-top:12px">Reserva acumulada (sobras de todos os meses): <b class="num">${money(reserveTotal())}</b></p>
  </div>
  <div class="section">
    <h2 data-act="go" data-v="plan">Mês <span class="chev">${icon('right', 20)}</span></h2>
    <div class="stats">
      <div class="stat"><div class="k">Para as semanas</div><div class="n num">${money(c.available)}</div></div>
      <div class="stat"><div class="k">Gasto até agora</div><div class="n num">${money(c.spent)}</div></div>
    </div>
    <p class="tiny" style="margin-top:12px">${fmtDay(m.start)} a ${fmtDay(m.end)} · fixos ${money(c.fixedTotal)} · fatura inicial ${money(c.fatura)}</p>
  </div>
  <div class="section">
    <h2>Gastos desta semana</h2>
    ${weekTx.length ? weekTx.map(txRow).join('') : '<p class="muted">Nada ainda. Compras no Apple Pay entram sozinhas, as outras você lança no botão "Gasto".</p>'}
  </div>`;
}

/* ---------------- tela: mês (planejamento) ---------------- */
function moneyField(f, val, extra = '') {
  return `<input class="money-input num" inputmode="decimal" placeholder="0,00" data-f="${f}" value="${moneyIn(val)}" ${extra}>`;
}
function viewPlan() {
  const ms = sortedMonths();
  if (!ms.length) return `<h1 class="page-title">Mês</h1><div class="empty"><p>Nenhum mês configurado ainda.</p><button class="btn" data-act="new-month">${icon('plus', 20)} Configurar mês</button></div>`;
  let m = planKey && monthByKey(planKey);
  if (!m) m = monthOn(today()) || ms.at(-1);
  planKey = m.key;
  const idx = ms.indexOf(m);
  const c = calc(m);
  return `
  <h1 class="page-title">Mês</h1>
  <div class="switcher">
    <button class="icon-btn" style="background:var(--bg-2)" data-act="m-prev" ${idx === 0 ? 'disabled style="opacity:.3;background:var(--bg-2)"' : ''}>${icon('left', 20)}</button>
    <div class="cur">${keyLabel(m.key)}</div>
    ${idx < ms.length - 1 ? `<button class="icon-btn" style="background:var(--bg-2)" data-act="m-next">${icon('right', 20)}</button>` : `<button class="btn small ghost" data-act="new-month">${icon('plus', 16)} Novo</button>`}
  </div>
  <div class="section">
    <h2>Período</h2>
    <p class="tiny">Começa no dia em que o cartão fecha. Pode mudar mês a mês.</p>
    <div class="field"><label>Início</label><input type="date" data-f="m-start" value="${m.start}"></div>
    <div class="field"><label>Fim<small>Dia antes do próximo fechamento</small></label><input type="date" data-f="m-end" value="${m.end}"></div>
  </div>
  <div class="section">
    <h2>Entradas e saídas</h2>
    <div class="field"><label>Salário</label>${moneyField('m-salary', m.salary)}</div>
    <div class="field"><label>Quero guardar</label>${moneyField('m-savings', m.savings)}</div>
    <div class="field"><label>Fatura inicial: parcelas do app<small>${c.parcelas.length ? c.parcelas.map(p => `${esc(p.t.merchant || 'Sem nome')} ${p.k}/${p.t.n}`).join(', ') : 'Parcelas de compras feitas no app'}</small></label><span class="num" style="font-weight:600">${money(c.faturaAuto)}</span></div>
    <div class="field"><label>Fatura inicial: outras parcelas<small>Parcelas de antes de usar o app</small></label>${moneyField('m-fatman', m.faturaManual)}</div>
  </div>
  <div class="section" id="fixos">
    <h2>Gastos fixos <span class="num" style="font-size:16px">${money(c.fixedTotal)}</span></h2>
    <div class="list-edit">
      ${m.fixed.map((f, i) => `<div class="item"><input class="name" placeholder="Nome" data-f="m-fixed-name" data-i="${i}" value="${esc(f.name)}"><input class="val num" inputmode="decimal" placeholder="0,00" data-f="m-fixed-val" data-i="${i}" value="${moneyIn(f.value)}"><button class="x" data-act="m-fixed-del" data-i="${i}" aria-label="Remover">${icon('x', 18)}</button></div>`).join('')}
    </div>
    <div class="btns"><button class="btn small ghost" data-act="m-fixed-add">${icon('plus', 16)} Adicionar fixo</button><button class="btn small ghost" data-act="m-fixed-default">Usar como padrão</button></div>
  </div>
  <div class="section">
    <div class="stats" style="margin-top:0">
      <div class="stat wide"><div class="k">Sobra para as semanas</div><div class="n num ${c.available < 0 ? 'neg' : ''}">${money(c.available)}</div>
      <div class="tiny" style="margin-top:4px">${money(m.salary)} − fixos ${money(c.fixedTotal)} − guardar ${money(m.savings)} − fatura ${money(c.fatura)}</div></div>
    </div>
  </div>
  <div class="section">
    <h2>Semanas</h2>
    <p class="tiny">Deixe em branco para dividir automaticamente. Digite um valor para semanas quebradas.</p>
    ${c.weeks.map(w => `
      <div class="week ${w.current ? 'now' : ''}">
        <div class="head"><span class="d">${fmtRange(w.start, w.end)}</span><span class="tag">${w.current ? 'semana atual' : w.closed ? 'fechada' : `${dow(w.end) - dow(w.start) + 1} dias`}</span></div>
        <div class="line"><span>Valor da semana</span><input class="num" inputmode="decimal" data-f="m-week" data-w="${w.start}" value="${w.manual ? moneyIn(w.base) : ''}" placeholder="auto ${moneyIn(w.base) || '0,00'}"></div>
        ${w.adj ? `<div class="line"><span>Ajuste por estouro</span><span class="num neg">${money(w.adj)}</span></div>` : ''}
        <div class="line"><span>Gasto</span><span class="num">${money(w.spent)}</span></div>
        <div class="line"><span>${w.closed ? (w.left >= 0 ? 'Sobrou' : 'Estourou') : 'Resta'}</span><span class="num ${w.left < 0 ? 'neg' : ''}" style="font-weight:600;color:${w.left < 0 ? '' : 'var(--text)'}">${money(w.left)}</span></div>
      </div>`).join('')}
  </div>
  <div class="section"><button class="btn danger block" data-act="m-del">Excluir este mês</button></div>`;
}

/* ---------------- tela: histórico ---------------- */
function viewHistory() {
  const ms = sortedMonths();
  if (!ms.length) return `<h1 class="page-title">Histórico</h1><div class="empty"><p>Configure um mês para ver o histórico.</p></div>`;
  let m = histKey && monthByKey(histKey);
  if (!m) m = monthOn(today()) || ms.at(-1);
  histKey = m.key;
  const last = ms.slice(-6);
  if (!last.includes(m)) last.splice(0, 1, m);
  const data = last.map(x => ({ m: x, c: calc(x) }));
  const max = Math.max(1, ...data.map(d => d.c.spent));
  const c = calc(m);
  const monthTx = S.txs.filter(t => t.date >= m.start && t.date <= m.end);
  return `
  <h1 class="page-title">Histórico</h1>
  <p class="page-sub">Total gasto por mês (toque para ver)</p>
  <div class="section">
    <div class="cols" role="img" aria-label="Gasto por mês">
      ${data.map(d => `<button class="col ${d.m === m ? 'sel' : ''}" data-act="h-sel" data-k="${d.m.key}" aria-label="${keyLabel(d.m.key)}: ${BRL.format(d.c.spent)}">
        <span class="val num">${d.m === m ? money(d.c.spent) : ''}</span>
        <span class="bar" style="height:${Math.max(1.5, d.c.spent / max * 100)}%"></span>
      </button>`).join('')}
    </div>
    <div class="cols-axis"></div>
    <div class="cols" style="height:auto;padding-top:0">${data.map(d => `<div class="col"><span class="lab">${keyShort(d.m.key)}</span></div>`).join('')}</div>
  </div>
  <div class="section">
    <h2>${keyLabel(m.key)}</h2>
    <p class="tiny">${fmtDay(m.start)} a ${fmtDay(m.end)}</p>
    <div class="stats">
      <div class="stat"><div class="k">Para as semanas</div><div class="n num">${money(c.available)}</div></div>
      <div class="stat"><div class="k">Gasto</div><div class="n num">${money(c.spent)}</div></div>
      <div class="stat"><div class="k">Sobras</div><div class="n num">${money(c.surplus - c.reserveUsed, { sign: true })}</div></div>
      <div class="stat"><div class="k">Guardado</div><div class="n num">${money(m.savings + c.surplus)}</div></div>
    </div>
  </div>
  <div class="section"><h2>Por categoria</h2>${catRows(catTotals(monthTx))}</div>
  ${c.weeks.map(w => `<div class="section">
    <h2 style="font-size:16px">${fmtRange(w.start, w.end)} <span class="num ${w.left < 0 ? 'neg' : ''}" style="font-size:14px;font-weight:500">${money(w.spent)} de ${money(w.budget)}</span></h2>
    ${w.txs.length ? w.txs.map(txRow).join('') : '<p class="tiny">Sem gastos.</p>'}
  </div>`).join('')}
  <div class="section"><button class="btn block" data-act="export-month" data-k="${m.key}">${icon('download', 20)} Exportar ${keyLabel(m.key)} para planilha</button></div>`;
}

/* ---------------- tela: ajustes ---------------- */
function shortcutBase() { return location.origin + location.pathname; }
function viewSettings() {
  const st = S.settings;
  const base = shortcutBase();
  return `
  <h1 class="page-title">Ajustes</h1>
  <div class="section">
    <h2>Padrão para novos meses</h2>
    <p class="tiny">Usado quando você cria um mês novo. Dá para mudar cada mês na aba Mês.</p>
    <div class="field"><label>Salário</label>${moneyField('s-salary', st.salary)}</div>
    <div class="field"><label>Quero guardar</label>${moneyField('s-savings', st.savings)}</div>
    <div class="list-edit" style="margin-top:8px">
      <div class="tiny" style="margin-bottom:4px">Gastos fixos</div>
      ${st.fixed.map((f, i) => `<div class="item"><input class="name" placeholder="Nome" data-f="s-fixed-name" data-i="${i}" value="${esc(f.name)}"><input class="val num" inputmode="decimal" placeholder="0,00" data-f="s-fixed-val" data-i="${i}" value="${moneyIn(f.value)}"><button class="x" data-act="s-fixed-del" data-i="${i}" aria-label="Remover">${icon('x', 18)}</button></div>`).join('')}
    </div>
    <div class="btns"><button class="btn small ghost" data-act="s-fixed-add">${icon('plus', 16)} Adicionar fixo</button></div>
  </div>
  <div class="section">
    <h2>Assinaturas no cartão</h2>
    <p class="tiny">Compras com esses nomes entram como "fixo" e não descontam da semana (porque já estão nos gastos fixos).</p>
    <div class="chips" style="margin:12px 0">${st.ignored.map((n, i) => `<span class="chip">${esc(n)}<button class="x" style="width:22px;height:22px;border:0;background:none;color:inherit;padding:0" data-act="s-ign-del" data-i="${i}" aria-label="Remover">${icon('x', 14)}</button></span>`).join('') || '<span class="tiny">Nenhuma ainda.</span>'}</div>
    <div style="display:flex;gap:8px"><input class="input-block" id="ign-new" placeholder="Ex.: Netflix, Spotify"><button class="btn small" data-act="s-ign-add">Adicionar</button></div>
  </div>
  <div class="section">
    <h2>Reserva</h2>
    <div class="field"><label>Reserva inicial<small>Se você já tem sobras guardadas</small></label>${moneyField('s-reserve', st.reserveInitial)}</div>
  </div>
  <div class="section">
    <h2>Atalho do iPhone (Apple Pay)</h2>
    <p class="tiny">Faz cada compra por aproximação com o cartão Nubank entrar sozinha aqui.</p>
    <ol class="steps">
      <li>Abra <b>Atalhos</b> › <b>Automação</b> › <b>+</b> e escolha <b>Transação</b>.</li>
      <li>Selecione o <b>cartão Nubank</b>, marque <b>Executar Imediatamente</b> e desligue <b>Notificar ao Executar</b>. Toque em <b>Seguinte</b> › <b>Nova Automação em Branco</b>.</li>
      <li>Adicione a ação <b>Texto</b> e escreva: a variável <b>Quantia</b>, depois <b>;;</b>, depois a variável <b>Comerciante</b>. (Toque em "Entrada do Atalho" e escolha o campo.)</li>
      <li>Adicione <b>Codificar URL</b> (entrada: o Texto acima).</li>
      <li>Adicione outro <b>Texto</b> com o endereço abaixo e, no lugar de <b>[CODIFICADO]</b>, a variável <b>Texto Codificado em URL</b>.</li>
      <li>Adicione <b>Abrir URLs</b> com esse último Texto.</li>
    </ol>
    <code class="url">${esc(base)}#add?q=[CODIFICADO]</code>
    <div class="btns"><button class="btn small ghost" data-act="copy-url">Copiar endereço</button><button class="btn small ghost" data-act="test-url">Testar com R$ 12,34</button></div>
    <p class="tiny" style="margin-top:12px">Compras com o cartão físico ou online não passam pela Carteira: lance essas no botão "Gasto".</p>
  </div>
  <div class="section">
    <h2>Dados</h2>
    <p class="tiny">Tudo fica salvo só neste iPhone, no Safari. Faça um backup de vez em quando.</p>
    <div class="btns">
      <button class="btn small ghost" data-act="export-all">${icon('download', 16)} Planilha completa</button>
      <button class="btn small ghost" data-act="backup">Fazer backup</button>
      <button class="btn small ghost" data-act="restore">Restaurar backup</button>
    </div>
    <input type="file" id="restore-file" accept=".json,application/json" hidden>
    <div class="btns"><button class="btn danger small" data-act="wipe">Apagar todos os dados</button></div>
  </div>`;
}

/* ---------------- editor de gasto (sheet) ---------------- */
function showSheet(html, onClose) {
  const root = $('#sheet-root');
  root.innerHTML = `<div class="scrim"></div><div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  const scrim = $('.scrim', root), sheet = $('.sheet', root);
  requestAnimationFrame(() => { scrim.classList.add('show'); sheet.classList.add('show'); });
  const close = () => {
    scrim.classList.remove('show'); sheet.classList.remove('show');
    setTimeout(() => { root.innerHTML = ''; }, 250);
    onClose && onClose();
  };
  scrim.onclick = close;
  return { sheet, close };
}
function openTx(id, opts = {}) {
  const orig = id ? S.txs.find(x => x.id === id) : null;
  const t = orig ? { ...orig } : { date: today(), amount: 0, merchant: '', cat: 'outros', n: 1, ignored: false };
  const head = opts.captured
    ? `<div class="center"><div class="done-mark">${icon('check', 30)}</div><h3>Compra registrada</h3><p class="muted" style="margin-top:-6px">Confira a categoria e, se parcelou, o número de parcelas.</p></div>`
    : `<h3>${orig ? 'Editar gasto' : 'Novo gasto'}</h3>`;
  const { sheet, close } = showSheet(`
    <div class="grab"></div>${head}
    <input class="amount-input num" id="d-amount" inputmode="decimal" placeholder="R$ 0,00" value="${t.amount ? 'R$ ' + moneyIn(t.amount) : ''}">
    <input class="input-block" id="d-merchant" placeholder="Onde foi? (estabelecimento)" value="${esc(t.merchant)}" autocomplete="off">
    <div class="group"><div class="lbl">Categoria</div><div class="chips" id="d-cats">${Object.entries(CATS).map(([k, c]) => `<button class="chip ${k === t.cat ? 'on' : ''}" data-cat="${k}">${icon(c.i, 16)} ${c.l}</button>`).join('')}</div></div>
    <div class="field"><label>Parcelas<small id="d-note"></small></label><div class="stepper"><button data-step="-1" aria-label="Menos">−</button><span id="d-n">${t.n}x</span><button data-step="1" aria-label="Mais">+</button></div></div>
    <div class="field"><label>Data</label><input type="date" id="d-date" value="${t.date}"></div>
    <div class="field"><label>Não contar na semana<small>Gasto fixo ou assinatura</small></label><label class="switch"><input type="checkbox" id="d-ign" ${t.ignored ? 'checked' : ''}><i></i></label></div>
    <div class="btns"><button class="btn block" id="d-save">${opts.captured ? 'Pronto' : 'Salvar'}</button>${orig ? '<button class="btn danger block" id="d-del">Excluir gasto</button>' : ''}</div>`);
  let catTouched = false;
  const note = () => {
    const a = parseMoney($('#d-amount', sheet).value);
    $('#d-n', sheet).textContent = t.n + 'x';
    $('#d-note', sheet).textContent = t.n > 1
      ? `${money(r2(a / t.n), { force: true })} entra nesta semana e ${t.n - 1} parcela${t.n > 2 ? 's vão' : ' vai'} para a fatura inicial dos próximos meses`
      : 'À vista';
  };
  note();
  $('#d-amount', sheet).addEventListener('input', note);
  $('#d-merchant', sheet).addEventListener('input', e => {
    if (catTouched) return;
    t.cat = guessCat(e.target.value);
    sheet.querySelectorAll('[data-cat]').forEach(b => b.classList.toggle('on', b.dataset.cat === t.cat));
    $('#d-ign', sheet).checked = isIgnored(e.target.value);
  });
  sheet.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => {
    t.cat = b.dataset.cat; catTouched = true;
    sheet.querySelectorAll('[data-cat]').forEach(x => x.classList.toggle('on', x === b));
  });
  sheet.querySelectorAll('[data-step]').forEach(b => b.onclick = () => { t.n = Math.min(48, Math.max(1, t.n + Number(b.dataset.step))); note(); });
  $('#d-save', sheet).onclick = () => {
    const amount = parseMoney($('#d-amount', sheet).value);
    if (!amount) { toast('Digite o valor'); return; }
    t.amount = amount;
    t.merchant = $('#d-merchant', sheet).value.trim();
    t.date = $('#d-date', sheet).value || today();
    t.ignored = $('#d-ign', sheet).checked;
    if (t.merchant && (catTouched || (orig && orig.cat !== t.cat))) S.settings.learned[norm(t.merchant)] = t.cat;
    if (orig) Object.assign(orig, t);
    else S.txs.push({ ...t, id: uid(), src: 'manual', created: Date.now() });
    save(); close(); render();
    if (!opts.captured) toast(orig ? 'Gasto atualizado' : 'Gasto adicionado');
  };
  const del = $('#d-del', sheet);
  if (del) del.onclick = () => {
    if (!confirm('Excluir este gasto?')) return;
    S.txs = S.txs.filter(x => x.id !== id); save(); close(); render(); toast('Gasto excluído');
  };
  if (!orig) setTimeout(() => $('#d-amount', sheet).focus(), 300);
}

/* ---------------- captura pelo Atalho ---------------- */
function handleHash() {
  const h = location.hash;
  if (!h.startsWith('#add')) return;
  const q = new URLSearchParams(h.includes('?') ? h.slice(h.indexOf('?') + 1) : '');
  history.replaceState(null, '', location.pathname + location.search);
  let amount = 0, merchant = '';
  if (q.has('q')) {
    const [a, ...rest] = q.get('q').split(';;');
    amount = parseMoney(a); merchant = rest.join(';;').trim();
  } else {
    amount = parseMoney(q.get('v')); merchant = (q.get('m') || '').trim();
  }
  view = 'home'; render();
  if (!amount) { openTx(null); return; }
  const id = q.get('id');
  if (id) {
    if (S.seen.includes(id)) { toast('Essa compra já foi registrada'); return; }
    S.seen.push(id); S.seen = S.seen.slice(-300);
  }
  const d = q.get('d');
  const t = {
    id: uid(), date: d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : today(),
    amount, merchant, cat: guessCat(merchant), n: 1, ignored: isIgnored(merchant), src: 'auto', created: Date.now()
  };
  S.txs.push(t); save(); render();
  openTx(t.id, { captured: true });
}

/* ---------------- exportar ---------------- */
const csvCell = v => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csvNum = n => r2(n).toFixed(2).replace('.', ',');
const brDate = s => s.split('-').reverse().join('/');
function csvFor(months) {
  const lines = [['Mês', 'Semana', 'Data', 'Estabelecimento', 'Categoria', 'Valor total', 'Parcelas', 'Valor na semana', 'Conta na semana'].join(';')];
  const summary = [['Mês', 'Semana', 'Início', 'Fim', 'Valor da semana', 'Gasto', 'Saldo'].join(';')];
  const monthSum = [['Mês', 'Início', 'Fim', 'Salário', 'Fixos', 'Guardar', 'Fatura inicial', 'Para as semanas', 'Gasto', 'Sobras'].join(';')];
  for (const m of months) {
    const c = calc(m);
    monthSum.push([keyLabel(m.key), brDate(m.start), brDate(m.end), csvNum(m.salary), csvNum(c.fixedTotal), csvNum(m.savings), csvNum(c.fatura), csvNum(c.available), csvNum(c.spent), csvNum(c.surplus - c.reserveUsed)].join(';'));
    c.weeks.forEach(w => {
      const wl = `${brDate(w.start)} a ${brDate(w.end)}`;
      summary.push([keyLabel(m.key), w.i + 1, brDate(w.start), brDate(w.end), csvNum(w.budget), csvNum(w.spent), csvNum(w.left)].join(';'));
      [...w.txs].reverse().forEach(t => lines.push([
        keyLabel(m.key), wl, brDate(t.date), csvCell(t.merchant), (CATS[t.cat] || CATS.outros).l,
        csvNum(t.amount), t.n, csvNum(firstInst(t)), t.ignored ? 'Não (fixo)' : 'Sim'
      ].join(';')));
    });
  }
  return ['GASTOS', ...lines, '', 'SEMANAS', ...summary, '', 'MESES', ...monthSum].join('\r\n');
}
function download(name, text, type) {
  const blob = new Blob([type.includes('csv') ? '﻿' + text : text], { type });
  const file = new File([blob], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: name }).catch(() => {});
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ---------------- toast ---------------- */
let toastT;
function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2200);
}

/* ---------------- eventos ---------------- */
function curPlanMonth() { return monthByKey(planKey); }

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const a = el.dataset.act, i = Number(el.dataset.i);
  const m = curPlanMonth(), st = S.settings;
  switch (a) {
    case 'go': go(el.dataset.v); break;
    case 'go-fixed': view = 'plan'; planKey = (monthOn(today()) || {}).key; render(); setTimeout(() => $('#fixos')?.scrollIntoView({ behavior: 'smooth' }), 50); break;
    case 'hide': st.hide = !st.hide; save(); render(); break;
    case 'add': openTx(null); break;
    case 'edit': openTx(el.dataset.id); break;
    case 'new-month': { const nm = newMonth(); if (nm) { planKey = nm.key; go('plan'); toast('Mês criado, confira os valores'); } break; }
    case 'm-prev': case 'm-next': {
      const ms = sortedMonths(), k = ms.indexOf(m) + (a === 'm-prev' ? -1 : 1);
      if (ms[k]) { planKey = ms[k].key; render(); }
      break;
    }
    case 'm-del':
      if (m && confirm(`Excluir ${keyLabel(m.key)}? Os gastos continuam salvos.`)) { S.months = S.months.filter(x => x !== m); planKey = null; save(); render(); }
      break;
    case 'm-fixed-add': m.fixed.push({ name: '', value: 0 }); save(); render(); break;
    case 'm-fixed-del': m.fixed.splice(i, 1); save(); render(); break;
    case 'm-fixed-default': st.fixed = m.fixed.map(f => ({ ...f })); st.salary = m.salary; st.savings = m.savings; save(); toast('Salário, fixos e meta salvos como padrão'); break;
    case 's-fixed-add': st.fixed.push({ name: '', value: 0 }); save(); render(); break;
    case 's-fixed-del': st.fixed.splice(i, 1); save(); render(); break;
    case 's-ign-add': {
      const v = $('#ign-new').value.trim();
      if (!v) break;
      st.ignored.push(v);
      // marca compras já lançadas com esse nome
      S.txs.forEach(t => { if (norm(t.merchant).includes(norm(v))) t.ignored = true; });
      save(); render(); break;
    }
    case 's-ign-del': st.ignored.splice(i, 1); save(); render(); break;
    case 'h-sel': histKey = el.dataset.k; render(); break;
    case 'export-month': { const mm = monthByKey(el.dataset.k); if (mm) download(`semanal-${mm.key}.csv`, csvFor([mm]), 'text/csv'); break; }
    case 'export-all': if (!S.months.length) { toast('Nenhum mês ainda'); break; } download('semanal-completo.csv', csvFor(sortedMonths()), 'text/csv'); break;
    case 'backup': download(`semanal-backup-${today()}.json`, JSON.stringify(S, null, 1), 'application/json'); break;
    case 'restore': $('#restore-file').click(); break;
    case 'wipe':
      if (confirm('Apagar TODOS os dados? Isso não tem volta.') && confirm('Tem certeza mesmo?')) { localStorage.removeItem(KEY); S = load(); view = 'home'; render(); }
      break;
    case 'copy-url':
      navigator.clipboard?.writeText(shortcutBase() + '#add?q=').then(() => toast('Endereço copiado'), () => toast('Não deu para copiar'));
      break;
    case 'test-url': location.hash = '#add?q=' + encodeURIComponent('R$ 12,34;;Teste do atalho'); break;
  }
});

document.addEventListener('change', e => {
  const el = e.target, f = el.dataset.f;
  if (!f) {
    if (el.id === 'restore-file' && el.files[0]) {
      el.files[0].text().then(txt => {
        try {
          const d = JSON.parse(txt);
          if (!d || !Array.isArray(d.months) || !Array.isArray(d.txs)) throw 0;
          if (!confirm('Substituir os dados atuais pelo backup?')) return;
          localStorage.setItem(KEY, JSON.stringify(d)); S = load(); render(); toast('Backup restaurado');
        } catch { toast('Arquivo de backup inválido'); }
      });
    }
    return;
  }
  const i = Number(el.dataset.i), m = curPlanMonth(), st = S.settings;
  const val = () => r2(parseMoney(el.value));
  switch (f) {
    case 'm-start': case 'm-end': {
      const start = f === 'm-start' ? el.value : m.start, end = f === 'm-end' ? el.value : m.end;
      if (!start || !end || start > end) { toast('Datas inválidas'); break; }
      const clash = S.months.find(x => x !== m && x.start <= end && start <= x.end);
      if (clash) { toast(`Conflita com ${keyLabel(clash.key)}`); break; }
      const key = keyOf(end);
      if (key !== m.key && monthByKey(key)) { toast('Já existe um mês com esse fechamento'); break; }
      m.start = start; m.end = end; m.key = key; planKey = key;
      // limpa valores manuais de semanas que não existem mais
      const ws = new Set(weeksOf(m).map(w => w.start));
      Object.keys(m.overrides).forEach(k => { if (!ws.has(k)) delete m.overrides[k]; });
      break;
    }
    case 'm-salary': m.salary = val(); break;
    case 'm-savings': m.savings = val(); break;
    case 'm-fatman': m.faturaManual = val(); break;
    case 'm-fixed-name': m.fixed[i].name = el.value.trim(); break;
    case 'm-fixed-val': m.fixed[i].value = val(); break;
    case 'm-week':
      if (el.value.trim() === '') delete m.overrides[el.dataset.w];
      else m.overrides[el.dataset.w] = val();
      break;
    case 's-salary': st.salary = val(); break;
    case 's-savings': st.savings = val(); break;
    case 's-reserve': st.reserveInitial = val(); break;
    case 's-fixed-name': st.fixed[i].name = el.value.trim(); break;
    case 's-fixed-val': st.fixed[i].value = val(); break;
  }
  save(); render();
});

document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'ign-new') $('[data-act="s-ign-add"]').click();
});

/* ---------------- início ---------------- */
window.addEventListener('hashchange', handleHash);
render();
handleHash();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
