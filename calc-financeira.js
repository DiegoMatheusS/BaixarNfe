/*
 * Calculadora financeira (estilo 12C) — motor RPN + interface.
 * Tudo roda no navegador. O motor (create) não depende do DOM e é testado em Node.
 */
(function (root) {
  'use strict';

  class CalcError extends Error {
    constructor(code) { super('Error ' + code); this.code = code; }
  }

  /* ---------- Matemática financeira ---------- */

  // (1+r)^-n sem perder precisão para taxas pequenas
  const disc = (r, n) => Math.exp(-n * Math.log1p(r));
  // (1 - (1+r)^-n) / r
  const annuity = (r, n) => (Math.abs(r) < 1e-12 ? n : -Math.expm1(-n * Math.log1p(r)) / r);

  // PV + PMT·(1+r·b)·a(n,r) + FV·(1+r)^-n = 0   (b = 1 no modo BEG)
  const equation = (n, r, pv, pmt, fv, b) => pv + pmt * (1 + r * b) * annuity(r, n) + fv * disc(r, n);

  const RATE_GRID = [-0.99, -0.9, -0.7, -0.5, -0.3, -0.2, -0.1, -0.05, -0.02, -0.01, -0.005, -0.001, -1e-4, -1e-6,
    1e-6, 1e-4, 0.001, 0.005, 0.01, 0.02, 0.03, 0.05, 0.075, 0.1, 0.15, 0.2, 0.3, 0.5, 0.75, 1, 2, 5, 10, 50, 100];

  // Procura a raiz de f mais próxima de zero entre as mudanças de sinal da grade.
  function findRoot(f) {
    let best = NaN;
    for (let k = 0; k < RATE_GRID.length - 1; k++) {
      let lo = RATE_GRID[k], hi = RATE_GRID[k + 1];
      let flo = f(lo), fhi = f(hi);
      if (!Number.isFinite(flo) || !Number.isFinite(fhi)) continue;
      if (flo === 0) { if (!(Math.abs(lo) >= Math.abs(best))) best = lo; continue; }
      if (flo * fhi > 0) continue;
      for (let it = 0; it < 200; it++) {
        const mid = (lo + hi) / 2, fm = f(mid);
        if (fm === 0) { lo = hi = mid; break; }
        if (flo * fm < 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
      }
      const root = (lo + hi) / 2;
      if (!(Math.abs(root) >= Math.abs(best))) best = root;
    }
    return best;
  }

  function solveFin(target, v, begin) {
    const b = begin ? 1 : 0;
    const r = v.i / 100;
    switch (target) {
      case 'pv': return -(v.pmt * (1 + r * b) * annuity(r, v.n) + v.fv * disc(r, v.n));
      case 'fv': return -(v.pv + v.pmt * (1 + r * b) * annuity(r, v.n)) / disc(r, v.n);
      case 'pmt': return -(v.pv + v.fv * disc(r, v.n)) / ((1 + r * b) * annuity(r, v.n));
      case 'n': {
        let n;
        if (Math.abs(r) < 1e-12) n = -(v.pv + v.fv) / v.pmt;
        else {
          const a = v.pmt * (1 + r * b);
          const q = (a - v.fv * r) / (v.pv * r + a);
          if (!(q > 0)) return NaN;
          n = Math.log(q) / Math.log1p(r);
        }
        if (!Number.isFinite(n) || n < 0) return NaN;
        return Math.ceil(n - 1e-7); // a 12C arredonda n para cima
      }
      case 'i': {
        if (!(v.n > 0)) return NaN;
        const root = findRoot((x) => equation(v.n, x, v.pv, v.pmt, v.fv, b));
        return Number.isNaN(root) ? NaN : root * 100;
      }
      default: return NaN;
    }
  }

  const npvOf = (rate, flows) => {
    let total = 0, f = 1;
    const q = 1 + rate;
    for (let t = 0; t < flows.length; t++) { total += flows[t] * f; f /= q; }
    return total;
  };

  function expandFlows(cf0, cfs, njs) {
    const flows = [cf0];
    for (let k = 0; k < cfs.length; k++) for (let j = 0; j < njs[k]; j++) flows.push(cfs[k]);
    return flows;
  }

  /* ---------- Datas (D.MY / M.DY) ---------- */

  function decodeDate(v, fmt) {
    if (!(v > 0)) throw new CalcError(8);
    const a = Math.floor(v + 1e-9);
    const rest = Math.round((v - a) * 1e6);
    const second = Math.floor(rest / 10000), year = rest % 10000;
    const month = fmt === 'DMY' ? second : a;
    const day = fmt === 'DMY' ? a : second;
    if (year < 1582 || year > 4046 || month < 1 || month > 12 || day < 1) throw new CalcError(8);
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) throw new CalcError(8);
    return { year, month, day, days: Date.UTC(year, month - 1, day) / 86400000 };
  }

  function encodeDate(days, fmt) {
    const dt = new Date(Math.round(days) * 86400000);
    const y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate();
    if (y < 1582 || y > 4046) throw new CalcError(8);
    const first = fmt === 'DMY' ? d : m, second = fmt === 'DMY' ? m : d;
    return { value: first + (second * 10000 + y) / 1e6, weekday: ((dt.getUTCDay() + 6) % 7) + 1 };
  }

  const days360 = (a, b) => {
    const d1 = Math.min(a.day, 30);
    const d2 = b.day === 31 && a.day >= 30 ? 30 : b.day;
    return (b.year - a.year) * 360 + (b.month - a.month) * 30 + (d2 - d1);
  };

  /* ---------- Formatação do visor ---------- */

  const group = (digits) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  function formatFixed(x, dec) {
    const a = Math.abs(x);
    if (a >= 1e10) return formatSci(x);
    const intDigits = a < 1 ? 1 : Math.floor(Math.log10(a)) + 1;
    const d = Math.max(0, Math.min(dec, 10 - intDigits));
    const t = a.toFixed(d);
    const [ip, fp] = t.split('.');
    if (ip.length + (fp ? fp.length : 0) > 10) return formatSci(x);
    const neg = x < 0 && Number(t) !== 0;
    return { kind: 'num', text: (neg ? '-' : '') + group(ip) + (fp ? ',' + fp : '') };
  }

  function formatSci(x) {
    const [m, e] = Math.abs(x).toExponential(6).split('e');
    const exp = Number(e);
    return {
      kind: 'sci',
      text: (x < 0 ? '-' : '') + m.replace('.', ','),
      exp: (exp < 0 ? '-' : ' ') + String(Math.abs(exp)).padStart(2, '0'),
    };
  }

  const roundTo = (x, d) => {
    const k = Math.pow(10, d);
    return Math.sign(x) * Math.round(Math.abs(x) * k + 1e-9) / k;
  };

  /* ---------- Motor RPN ---------- */

  function create() {
    const s = {
      stack: [0, 0, 0, 0], lastx: 0, entry: null, lift: false,
      dec: 2, prefix: null, pending: null, error: null, msg: '',
      fin: { n: 0, i: 0, pv: 0, pmt: 0, fv: 0 }, begin: false,
      reg: new Array(20).fill(0), cf0: 0, cfs: [], njs: [],
      sig: [0, 0, 0, 0, 0, 0], dateFmt: 'MDY', weekday: null, amortK: 0,
    };

    const FINKEYS = ['n', 'i', 'pv', 'pmt', 'fv'];
    const check = (v, code) => { if (!Number.isFinite(v)) throw new CalcError(code === undefined ? 0 : code); return v; };

    function finishEntry() { if (s.entry !== null) { s.entry = null; s.lift = true; } }
    const lift = () => { s.stack = [0, s.stack[0], s.stack[1], s.stack[2]]; };

    function pushValue(v) {
      finishEntry();
      if (s.lift) lift();
      s.stack[0] = v; s.lift = true; s.weekday = null;
    }
    function unary(fn) {
      finishEntry();
      const x = s.stack[0];
      const r = check(fn(x));
      s.lastx = x; s.stack[0] = r; s.lift = true; s.weekday = null;
    }
    function binary(fn) {
      finishEntry();
      const x = s.stack[0], y = s.stack[1];
      const r = check(fn(y, x));
      s.lastx = x; s.stack = [r, s.stack[2], s.stack[3], s.stack[3]]; s.lift = true; s.weekday = null;
    }
    const keepY = (fn) => { // %, Δ%, %T: o Y permanece
      finishEntry();
      const x = s.stack[0], y = s.stack[1];
      const r = check(fn(y, x));
      s.lastx = x; s.stack[0] = r; s.lift = true; s.weekday = null;
    };

    function digit(d) {
      s.weekday = null;
      if (s.entry === null) {
        if (s.lift) lift();
        s.stack[0] = 0; s.entry = ''; s.lift = false;
      }
      const count = s.entry.replace(/[^0-9]/g, '').length;
      if (count >= 10) return;
      if (s.entry === '0' || s.entry === '-0') s.entry = s.entry.slice(0, -1);
      s.entry += d;
      s.stack[0] = Number(s.entry) || 0;
    }
    function dot() {
      if (s.entry === null) { if (s.lift) lift(); s.stack[0] = 0; s.entry = ''; s.lift = false; }
      if (s.entry.includes('.')) return;
      s.entry += (s.entry === '' || s.entry === '-') ? '0.' : '.';
      s.stack[0] = Number(s.entry) || 0;
    }
    function chs() {
      if (s.entry !== null) {
        s.entry = s.entry.startsWith('-') ? s.entry.slice(1) : '-' + s.entry;
        s.stack[0] = Number(s.entry) || 0;
      } else { s.stack[0] = -s.stack[0]; s.lift = true; s.weekday = null; }
    }

    /* --- teclas financeiras --- */
    function finKey(k, typed) {
      finishEntry();
      const x = s.stack[0];
      if (typed) {
        s.fin[k] = x; s.lift = true;
        if (k !== 'n') s.amortK = 0;
        return;
      }
      const r = check(solveFin(k, s.fin, s.begin), 5);
      s.fin[k] = r;
      pushValue(r);
    }
    function mult12(k) {
      finishEntry();
      const x = s.stack[0];
      const r = k === 'n' ? x * 12 : x / 12;
      s.lastx = x; s.stack[0] = r; s.fin[k] = r; s.lift = true;
    }

    function amort() {
      finishEntry();
      const nPer = s.stack[0];
      if (!Number.isInteger(nPer) || nPer < 0 || nPer > 1999) throw new CalcError(5);
      const rate = s.fin.i / 100, pmt = roundTo(s.fin.pmt, s.dec);
      let bal = s.fin.pv, interestSum = 0, principalSum = 0;
      for (let k = 0; k < nPer; k++) {
        const interest = (s.begin && s.amortK === 0) ? 0 : -roundTo(bal * rate, s.dec);
        const principal = pmt - interest;
        bal += principal; interestSum += interest; principalSum += principal; s.amortK++;
      }
      s.fin.pv = bal; s.fin.n += nPer;
      s.lastx = nPer;
      s.stack = [interestSum, principalSum, nPer, s.stack[2]];
      s.lift = true; s.weekday = null;
    }
    function simpleInterest() {
      finishEntry();
      const base = -s.fin.pv * (s.fin.i / 100) * s.fin.n;
      const i360 = check(base / 360, 5), i365 = check(base / 365, 5);
      s.stack = [i360, i365, s.stack[1], s.stack[2]];
      s.lift = true; s.weekday = null;
    }
    function npv() {
      finishEntry();
      const flows = expandFlows(s.cf0, s.cfs, s.njs);
      const r = check(npvOf(s.fin.i / 100, flows), 5);
      pushValue(r);
    }
    function irr() {
      finishEntry();
      const flows = expandFlows(s.cf0, s.cfs, s.njs);
      if (!(flows.some((v) => v > 0) && flows.some((v) => v < 0))) throw new CalcError(7);
      const root = findRoot((r) => npvOf(r, flows));
      if (Number.isNaN(root)) throw new CalcError(7);
      pushValue(root * 100);
    }
    function cashFlow(kind) {
      finishEntry();
      const x = s.stack[0];
      if (kind === 'cf0') { s.cf0 = x; s.cfs = []; s.njs = []; }
      else if (kind === 'cfj') {
        if (s.cfs.length >= 20) throw new CalcError(6);
        s.cfs.push(x); s.njs.push(1);
      } else {
        if (!s.cfs.length || !Number.isInteger(x) || x < 1 || x > 99) throw new CalcError(6);
        s.njs[s.njs.length - 1] = x;
      }
      s.lift = true;
    }
    function depreciation(kind) {
      finishEntry();
      const year = s.stack[0], life = s.fin.n, cost = s.fin.pv, salv = s.fin.fv;
      if (!Number.isInteger(year) || year < 1 || !(life > 0) || year > 1e5) throw new CalcError(5);
      let dep = 0, total = 0;
      const horizon = Math.min(year, Math.ceil(life));
      if (kind === 'sl') {
        const per = (cost - salv) / life;
        for (let j = 1; j <= horizon; j++) { const d = (j <= life) ? per : per * (life - Math.floor(life)); if (j === year) dep = d; total += d; }
      } else if (kind === 'soyd') {
        const sum = life * (life + 1) / 2;
        for (let j = 1; j <= horizon; j++) { const d = (cost - salv) * (life - j + 1) / sum; if (j === year) dep = d; total += d; }
      } else {
        const f = s.fin.i / 100 / life;
        let book = cost;
        for (let j = 1; j <= horizon; j++) {
          const d = Math.max(Math.min(book * f, book - salv), 0);
          if (j === year) dep = d; total += d; book -= d;
        }
      }
      const remaining = cost - salv - total;
      s.lastx = year;
      s.stack = [check(dep, 5), check(remaining, 5), s.stack[1], s.stack[2]];
      s.lift = true; s.weekday = null;
    }
    function dateAdd() {
      finishEntry();
      const x = s.stack[0], y = s.stack[1];
      const base = decodeDate(y, s.dateFmt);
      const res = encodeDate(base.days + Math.trunc(x), s.dateFmt);
      s.lastx = x; s.stack = [res.value, s.stack[2], s.stack[3], s.stack[3]];
      s.lift = true; s.weekday = res.weekday;
    }
    function dateDiff() {
      finishEntry();
      const x = s.stack[0], y = s.stack[1];
      const a = decodeDate(y, s.dateFmt), b = decodeDate(x, s.dateFmt);
      s.lastx = x;
      s.stack = [b.days - a.days, days360(a, b), s.stack[2], s.stack[3]];
      s.lift = true; s.weekday = null;
    }

    /* --- estatística --- */
    function sigma(sign) {
      finishEntry();
      const x = s.stack[0], y = s.stack[1];
      const g = s.sig;
      g[0] += sign; g[1] += sign * x; g[2] += sign * x * x; g[3] += sign * y; g[4] += sign * y * y; g[5] += sign * x * y;
      s.lastx = x; s.stack[0] = g[0]; s.lift = false; s.weekday = null;
    }
    function needN(min) { if (s.sig[0] < min) throw new CalcError(2); return s.sig[0]; }
    function means() {
      const n = needN(1), g = s.sig;
      pushValue(g[3] / n); pushValue(g[1] / n);
    }
    function deviations() {
      const n = needN(2), g = s.sig;
      const sx = Math.sqrt(Math.max((g[2] - g[1] * g[1] / n) / (n - 1), 0));
      const sy = Math.sqrt(Math.max((g[4] - g[3] * g[3] / n) / (n - 1), 0));
      pushValue(check(sy)); pushValue(check(sx));
    }
    function regression(forward) {
      finishEntry();
      const n = needN(2), g = s.sig;
      const sxx = n * g[2] - g[1] * g[1], syy = n * g[4] - g[3] * g[3], sxy = n * g[5] - g[1] * g[3];
      if (sxx === 0 || syy === 0 || sxy === 0 && !forward) throw new CalcError(2);
      const r = sxy / Math.sqrt(sxx * syy);
      const x = s.stack[0];
      let res;
      if (forward) { const b = sxy / sxx, a = (g[3] - b * g[1]) / n; res = a + b * x; }
      else { const b = sxy / syy, a = (g[1] - b * g[3]) / n; res = a + b * x; }
      s.lastx = x; s.stack = [check(res), check(r), s.stack[1], s.stack[2]]; s.lift = true;
    }
    function weightedMean() {
      const g = s.sig;
      if (g[3] === 0) throw new CalcError(2);
      pushValue(g[5] / g[3]);
    }
    function factorial() {
      unary((x) => {
        if (!Number.isInteger(x) || x < 0 || x > 69) throw new CalcError(0);
        let r = 1; for (let k = 2; k <= x; k++) r *= k; return r;
      });
    }

    function clearReg() {
      s.stack = [0, 0, 0, 0]; s.lastx = 0; s.entry = null; s.lift = false; s.reg.fill(0);
      s.fin = { n: 0, i: 0, pv: 0, pmt: 0, fv: 0 }; s.cf0 = 0; s.cfs = []; s.njs = [];
      s.sig = [0, 0, 0, 0, 0, 0]; s.amortK = 0; s.weekday = null;
    }
    function clearFin() {
      finishEntry();
      s.fin = { n: 0, i: 0, pv: 0, pmt: 0, fv: 0 }; s.cf0 = 0; s.cfs = []; s.njs = []; s.amortK = 0;
    }
    function clearSigma() { s.sig = [0, 0, 0, 0, 0, 0]; s.stack = [0, 0, 0, 0]; s.entry = null; s.lift = false; }

    /* --- STO / RCL --- */
    function regGet(ref) { return ref.fin ? s.fin[ref.fin] : s.reg[ref.idx]; }
    function regSet(ref, v) { if (ref.fin) s.fin[ref.fin] = v; else s.reg[ref.idx] = v; }
    function storeTo(ref, op) {
      finishEntry();
      const x = s.stack[0];
      const cur = regGet(ref);
      const v = !op ? x : op === 'add' ? cur + x : op === 'sub' ? cur - x : op === 'mul' ? cur * x : cur / x;
      regSet(ref, check(v));
      s.lift = true;
    }
    function handlePending(id) {
      const p = s.pending;
      if (/^[0-9]$/.test(id)) {
        const ref = { idx: p.dot ? 10 + Number(id) : Number(id) };
        s.pending = null;
        if (p.kind === 'sto') storeTo(ref, p.op); else pushValue(regGet(ref));
        return true;
      }
      if (FINKEYS.includes(id)) {
        s.pending = null;
        if (p.kind === 'sto') storeTo({ fin: id }, p.op); else pushValue(regGet({ fin: id }));
        return true;
      }
      if (id === 'dot') { p.dot = true; return true; }
      if (p.kind === 'sto' && ['add', 'sub', 'mul', 'div'].includes(id) && !p.op) { p.op = id; return true; }
      s.pending = null;
      return false;
    }

    const unavailable = () => { s.msg = 'Programação, PRICE, YTM e MEM não existem nesta versão da calculadora.'; };

    /* --- tabelas de teclas --- */
    const F = {
      n: amort, i: simpleInterest, pv: npv, pmt: () => unary((x) => roundTo(x, s.dec)), fv: irr,
      pctt: () => depreciation('sl'), delta: () => depreciation('soyd'), pct: () => depreciation('db'),
      sst: clearSigma, xy: clearFin, clx: clearReg, enter: () => { finishEntry(); },
      pow: unavailable, inv: unavailable, rs: unavailable, rdn: unavailable,
    };
    const G = {
      n: () => mult12('n'), i: () => mult12('i'), pv: () => cashFlow('cf0'), pmt: () => cashFlow('cfj'), fv: () => cashFlow('nj'),
      chs: dateAdd, 7: () => { s.begin = true; }, 8: () => { s.begin = false; }, 9: unavailable,
      pow: () => unary((x) => { if (x < 0) throw new CalcError(0); return Math.sqrt(x); }),
      inv: () => unary(Math.exp), pctt: () => unary((x) => { if (x <= 0) throw new CalcError(0); return Math.log(x); }),
      delta: () => unary((x) => x - Math.trunc(x)), pct: () => unary(Math.trunc), eex: dateDiff,
      4: () => { finishEntry(); s.dateFmt = 'DMY'; }, 5: () => { finishEntry(); s.dateFmt = 'MDY'; }, 6: weightedMean,
      rs: unavailable, sst: unavailable, rdn: unavailable, xy: unavailable, clx: unavailable,
      enter: () => pushValue(s.lastx),
      1: () => regression(true), 2: () => regression(false), 3: factorial,
      0: means, dot: deviations, sigma: () => sigma(-1),
    };

    function normal(id, typed) {
      switch (id) {
        case 'dot': return dot();
        case 'chs': return chs();
        case 'eex': s.msg = 'Notação científica (EEX) não está disponível na entrada de números.'; return undefined;
        case 'enter': finishEntry(); s.stack = [s.stack[0], s.stack[0], s.stack[1], s.stack[2]]; s.lift = false; s.weekday = null; return undefined;
        case 'clx': s.stack[0] = 0; s.entry = null; s.lift = false; s.weekday = null; return undefined;
        case 'xy': finishEntry(); s.stack = [s.stack[1], s.stack[0], s.stack[2], s.stack[3]]; s.lift = true; s.weekday = null; return undefined;
        case 'rdn': finishEntry(); s.stack = [s.stack[1], s.stack[2], s.stack[3], s.stack[0]]; s.lift = true; s.weekday = null; return undefined;
        case 'add': return binary((y, x) => y + x);
        case 'sub': return binary((y, x) => y - x);
        case 'mul': return binary((y, x) => y * x);
        case 'div': return binary((y, x) => { if (x === 0) throw new CalcError(0); return y / x; });
        case 'pow': return binary((y, x) => Math.pow(y, x));
        case 'inv': return unary((x) => { if (x === 0) throw new CalcError(0); return 1 / x; });
        case 'pct': return keepY((y, x) => y * x / 100);
        case 'delta': return keepY((y, x) => { if (y === 0) throw new CalcError(0); return (x - y) / y * 100; });
        case 'pctt': return keepY((y, x) => { if (y === 0) throw new CalcError(0); return x / y * 100; });
        case 'sigma': return sigma(1);
        case 'sto': finishEntry(); s.pending = { kind: 'sto', op: null, dot: false }; return undefined;
        case 'rcl': finishEntry(); s.pending = { kind: 'rcl', op: null, dot: false }; return undefined;
        case 'rs': case 'sst': unavailable(); return undefined;
        case 'on': return undefined;
        default:
          if (/^[0-9]$/.test(id)) return digit(id);
          if (FINKEYS.includes(id)) return finKey(id, typed);
          return undefined;
      }
    }

    function dispatch(id) {
      const typed = s.entry !== null;
      if (s.pending && handlePending(id)) return;
      const p = s.prefix;
      s.prefix = null;
      if (id === 'f' || id === 'g') {
        if (p !== id) { finishEntry(); s.prefix = id; }
        return;
      }
      if (p === 'f') {
        finishEntry();
        if (/^[0-9]$/.test(id)) { s.dec = Number(id); s.weekday = null; return; }
        if (F[id]) F[id]();
        return;
      }
      if (p === 'g') {
        finishEntry();
        if (G[id]) G[id]();
        return;
      }
      normal(id, typed);
    }

    function press(id) {
      s.msg = '';
      if (s.error !== null) { s.error = null; s.prefix = null; s.pending = null; return; }
      try { dispatch(id); }
      catch (e) {
        if (!(e instanceof CalcError)) throw e;
        s.error = e.code; s.entry = null; s.prefix = null; s.pending = null;
      }
    }

    function getDisplay() {
      if (s.error !== null) return { kind: 'error', text: 'Error ' + s.error };
      if (s.entry !== null) {
        let e = s.entry;
        if (e === '' || e === '-') e += '0';
        return { kind: 'num', text: e.replace('.', ',') };
      }
      const x = s.stack[0];
      if (s.weekday !== null) return { kind: 'date', text: x.toFixed(6).replace('.', ','), weekday: s.weekday };
      return formatFixed(x, s.dec);
    }

    return { state: s, press, getDisplay, get x() { return s.stack[0]; } };
  }

  const api = { create, solveFin, npvOf, expandFlows, findRoot, decodeDate, encodeDate, days360, formatFixed, CalcError };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FinCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
