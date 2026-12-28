/* Correção monetária: lógica pura (sem rede e sem DOM), testável em Node.
   Índices mensais do Banco Central (SGS) são multiplicados mês a mês: fator = Π (1 + taxa/100). */
(function (root) {
  'use strict';

  // Séries do SGS (API do Banco Central) com variação mensal em %.
  const INDICES = {
    ipca: { serie: 433, nome: 'IPCA', fonte: 'IBGE' },
    igpm: { serie: 189, nome: 'IGP-M', fonte: 'FGV' },
    inpc: { serie: 188, nome: 'INPC', fonte: 'IBGE' },
    selic: { serie: 4390, nome: 'SELIC', fonte: 'Banco Central, acumulada no mês' },
    tr: { serie: 7811, nome: 'TR', fonte: 'Banco Central, mensal' },
  };

  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const pad = (n) => String(n).padStart(2, '0');
  const ymKey = (y, m) => `${y}-${pad(m)}`;

  // "2025-03-15" (campo date) -> { y, m, d }; devolve null se a data não existir.
  const parseISO = (text) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text || '').trim());
    if (!match) return null;
    const y = Number(match[1]); const m = Number(match[2]); const d = Number(match[3]);
    const date = new Date(Date.UTC(y, m - 1, d));
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
    return { y, m, d };
  };

  const cmp = (a, b) => (a.y - b.y) || (a.m - b.m) || (a.d - b.d);

  // Meses de competência cujo índice entra na conta. O índice de um mês corrige do mês dele até o mês seguinte,
  // então vão do mês da data inicial até o mês anterior ao da data final (como na calculadora do cidadão do BCB).
  // Com incluirFinal, o índice do mês da data final também entra.
  const competencias = (ini, fim, incluirFinal) => {
    const out = [];
    let y = ini.y; let m = ini.m;
    const limite = fim.y * 12 + fim.m - (incluirFinal ? 0 : 1);
    while (y * 12 + m <= limite) {
      out.push({ y, m, key: ymKey(y, m) });
      m += 1;
      if (m > 12) { m = 1; y += 1; }
    }
    return out;
  };

  // Resposta do SGS ([{data:"01/03/2025", valor:"0.56"}]) -> Map "2025-03" -> 0.56. Ignora linhas inválidas.
  const parseSgs = (json) => {
    if (!Array.isArray(json)) throw new Error('Resposta inesperada do Banco Central.');
    const map = new Map();
    for (const row of json) {
      const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(row && row.data));
      const valor = Number(String(row && row.valor).replace(',', '.'));
      if (!match || !Number.isFinite(valor) || String(row.valor).trim() === '') continue;
      map.set(ymKey(Number(match[3]), Number(match[2])), valor);
    }
    return map;
  };

  // Multiplica os índices mensais. Se faltar algum mês, devolve a lista em `faltantes` e NÃO inventa valor.
  const fatorAcumulado = (comps, mapa) => {
    const linhas = [];
    const faltantes = [];
    let fator = 1;
    for (const c of comps) {
      if (!mapa.has(c.key)) { faltantes.push(c.key); continue; }
      const taxa = mapa.get(c.key);
      fator *= 1 + taxa / 100;
      linhas.push({ key: c.key, taxa, fator });
    }
    return { fator, linhas, faltantes };
  };

  // Meses entre duas datas: meses inteiros mais os dias que sobram divididos por 30 (juros pro rata).
  const mesesEntre = (ini, fim) => {
    if (cmp(ini, fim) >= 0) return 0;
    let inteiros = (fim.y - ini.y) * 12 + (fim.m - ini.m);
    if (fim.d < ini.d) inteiros -= 1;
    const marco = new Date(Date.UTC(ini.y, ini.m - 1 + inteiros, 1));
    const dia = Math.min(ini.d, new Date(Date.UTC(marco.getUTCFullYear(), marco.getUTCMonth() + 1, 0)).getUTCDate());
    const base = Date.UTC(marco.getUTCFullYear(), marco.getUTCMonth(), dia);
    const dias = Math.round((Date.UTC(fim.y, fim.m - 1, fim.d) - base) / 86400000);
    return inteiros + dias / 30;
  };

  // Valor corrigido, juros e multa. Juros (% ao mês) simples ou compostos, sobre o valor corrigido ou o original.
  // A multa incide sobre o valor corrigido. Cada parcela é arredondada a centavos antes do total.
  const calcular = ({ valor, fator, jurosMes = 0, jurosTipo = 'simples', jurosBase = 'corrigido', multa = 0, meses = 0 }) => {
    const corrigido = round2(valor * fator);
    const correcao = round2(corrigido - valor);
    const base = jurosBase === 'original' ? valor : corrigido;
    const taxa = jurosMes / 100;
    const jurosBruto = jurosTipo === 'composto' ? base * (Math.pow(1 + taxa, meses) - 1) : base * taxa * meses;
    const juros = round2(jurosBruto);
    const multaValor = round2(corrigido * multa / 100);
    return { corrigido, correcao, juros, multa: multaValor, total: round2(corrigido + juros + multaValor), variacao: (fator - 1) * 100 };
  };

  // Poder de compra: quanto `valor` da data inicial vale na final, e quanto da data inicial equivale a `valor` da final.
  const poderDeCompra = (valor, fator) => ({
    valeNaFinal: round2(valor * fator),
    equivaleNaInicial: round2(valor / fator),
    perdaPct: (1 - 1 / fator) * 100,
  });

  const api = { INDICES, round2, parseISO, competencias, parseSgs, fatorAcumulado, mesesEntre, calcular, poderDeCompra };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CorrecaoMonetaria = api;
}(typeof window !== 'undefined' ? window : globalThis));
