/* IR no espólio: lógica pura (sem DOM), testável em Node. Exposta como window.EspolioIR.
 * Fontes: Receita Federal, Perguntas e Respostas IRPF 2026 (P&R, v1.00 de 23/04/2026), Lei 9.532/1997 art. 23,
 * IN SRF 81/2001, Lei 8.981/1995 art. 21, Lei 15.270/2025. Onde há dúvida, a função devolve o aviso em `avisos`. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EspolioIR = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const pad = (n) => String(n).padStart(2, '0');

  // ---- datas -------------------------------------------------------------
  function parseISO(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    const y = +m[1], mo = +m[2], d = +m[3];
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    if (y < 1900 || y > 2100) return null;
    return { y, m: mo, d };
  }
  const toISO = (o) => `${o.y}-${pad(o.m)}-${pad(o.d)}`;
  const cmp = (a, b) => (a.y - b.y) || (a.m - b.m) || (a.d - b.d);
  const fmtBR = (iso) => { const o = typeof iso === 'string' ? parseISO(iso) : iso; return o ? `${pad(o.d)}/${pad(o.m)}/${o.y}` : ''; };

  // Páscoa (algoritmo de Meeus/Jones/Butcher).
  function pascoa(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
    return { y, m: mes, d: dia };
  }
  const addDias = (o, n) => { const dt = new Date(Date.UTC(o.y, o.m - 1, o.d + n)); return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() }; };

  // Feriados nacionais fixos + Sexta-feira Santa. Não inclui ponto facultativo.
  function feriadosNacionais(y) {
    const fixos = [[1, 1], [4, 21], [5, 1], [9, 7], [10, 12], [11, 2], [11, 15], [11, 20], [12, 25]].map(([m, d]) => ({ y, m, d }));
    fixos.push(addDias(pascoa(y), -2));
    return fixos.map(toISO);
  }
  function ultimoDiaUtilDoMes(y, m) {
    const fer = new Set(feriadosNacionais(y));
    let dt = new Date(Date.UTC(y, m, 0)); // último dia do mês m
    for (;;) {
      const dow = dt.getUTCDay();
      const iso = `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
      if (dow !== 0 && dow !== 6 && !fer.has(iso)) return iso;
      dt = new Date(dt.getTime() - 86400000);
    }
  }
  const ultimoDiaUtilAbril = (y) => ultimoDiaUtilDoMes(y, 4);

  // ---- prazo da Declaração Final de Espólio (DFE) ------------------------
  // P&R 107 (IN SRF 81/2001 art. 6º): decisão judicial -> vale a data do TRÂNSITO EM JULGADO: de 1º/mar do ano X a fev do ano X+1
  // o prazo é o último dia útil de abril de X+1. Escritura pública lavrada no ano X: prazo em X+1.
  function prazoDFE({ forma, decisao, transito }) {
    const avisos = [];
    const d = parseISO(decisao);
    if (!d) return { erro: 'Informe a data da decisão ou da escritura.' };
    let anoPrazo;
    if (forma === 'escritura') {
      anoPrazo = d.y + 1;
      if (d.y >= 2026) avisos.push('A Receita só publicou, nas Perguntas e Respostas, o prazo da escritura lavrada em 2025. Para 2026 em diante, a regra (IN SRF 81/2001, art. 6º) leva ao último dia útil de abril do ano seguinte, mas confirme quando a Receita divulgar o prazo.');
    } else {
      const t = parseISO(transito);
      if (!t) return { erro: 'Informe a data do trânsito em julgado (ou a data prevista).' };
      if (cmp(t, d) < 0) return { erro: 'O trânsito em julgado não pode ser antes da decisão.' };
      anoPrazo = t.m >= 3 ? t.y + 1 : t.y;
      if (t.y !== d.y) avisos.push('A decisão e o trânsito em julgado caem em anos diferentes. A declaração final é do ano da decisão, mas o prazo segue o trânsito em julgado. Confirme com um contador.');
    }
    let data = ultimoDiaUtilAbril(anoPrazo);
    let prorrogado = false;
    if (anoPrazo === 2026) { data = '2026-05-29'; prorrogado = true; }
    else avisos.push('A Receita já prorrogou esse prazo em 2025 e 2026 (para 29/05/2026). Para o prazo de ' + anoPrazo + ' pode haver nova prorrogação: confira no site da Receita antes de contar com a data.');
    return { anoCalendario: d.y, anoPrazo, data, prorrogado, avisos };
  }

  // ---- lista de declarações ---------------------------------------------
  // anterior: 'entregue' | 'nao_entregue' | 'nao_obrigado'
  function declaracoes({ obito, partilha, anterior, hoje }) {
    const o = parseISO(obito), p = parseISO(partilha);
    if (!o || !p) return { erro: 'Datas inválidas.' };
    if (cmp(p, o) < 0) return { erro: 'A partilha não pode ser antes do óbito.' };
    const itens = [];
    const avisos = [];
    if (anterior === 'nao_entregue') {
      itens.push({ id: 'falecido-anterior', tipo: 'falecido', ac: o.y - 1, obrigatoria: 'se era obrigado',
        titulo: `Declaração do ano-calendário ${o.y - 1}, em nome do falecido`,
        texto: 'Se o falecido estava obrigado e morreu antes de entregar esta declaração, ela é entregue em nome dele (não é de espólio), usando a ocupação que ele tinha, e não a 81.',
        fonte: 'P&R 094 (Atenção)' });
    }
    if (p.y > o.y) {
      itens.push({ id: 'inicial', tipo: 'inicial', ac: o.y, obrigatoria: 'se se enquadrar nas regras normais',
        titulo: `Declaração inicial do espólio (ano-calendário ${o.y})`,
        texto: 'Só é obrigatória se o espólio se enquadrar nas regras de obrigatoriedade de qualquer pessoa física naquele ano. Prazo: o mesmo da declaração anual daquele ano (a Receita divulga em março).',
        fonte: 'P&R 093 e 094' });
      for (let y = o.y + 1; y < p.y; y += 1) {
        itens.push({ id: 'intermediaria-' + y, tipo: 'intermediaria', ac: y, obrigatoria: 'se se enquadrar nas regras normais',
          titulo: `Declaração intermediária do espólio (ano-calendário ${y})`,
          texto: 'Uma por ano, entre o ano seguinte ao óbito e o ano anterior à partilha. Só é obrigatória se o espólio se enquadrar nas regras normais de obrigatoriedade.',
          fonte: 'P&R 094' });
      }
    } else {
      avisos.push('Como a partilha ocorre no mesmo ano do óbito, a declaração do ano é a final (de 1º de janeiro até a data da decisão). Como separar o período anterior ao óbito nesse caso não está explícito nas Perguntas e Respostas: confirme com um contador.');
    }
    itens.push({ id: 'final', tipo: 'final', ac: p.y, obrigatoria: 'sim, sempre que houver bens a inventariar',
      titulo: `Declaração Final de Espólio (ano-calendário ${p.y})`,
      texto: `Cobre de 1º de janeiro de ${p.y} até a data da partilha. É obrigatória sempre que houver bens a inventariar, mesmo que o espólio não estivesse obrigado às anteriores.`,
      fonte: 'P&R 094, 095 e 107' });
    return { itens, avisos, hoje: hoje || null };
  }

  // ---- ganho de capital na partilha -------------------------------------
  const ALIQUOTA_HERANCA = 0.15; // Lei 9.532/1997, art. 23, § 1º; P&R 609 e 612
  const LIMITE_UNICO_IMOVEL = 440000; // Lei 9.250/1995, art. 23; P&R 575 item 3
  const LIMITE_PEQUENO_VALOR = 35000; // Lei 9.250/1995, art. 22; P&R 575 item 7
  const CATEGORIAS = {
    imovel_urbano: { nome: 'Imóvel urbano (casa, apartamento, terreno)', imovel: true },
    imovel_rural: { nome: 'Imóvel rural / terra nua', imovel: true },
    veiculo: { nome: 'Veículo', imovel: false },
    movel: { nome: 'Outro bem móvel (obra de arte, joia, equipamento)', imovel: false },
    participacao: { nome: 'Participação societária / quotas / ações', imovel: false },
    outro: { nome: 'Outro bem ou direito', imovel: false },
  };

  const fmtBRL = (v) => 'R$ ' + v.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  // bem: { descricao, categoria, valorDeclarado, valorMercado, opcao: 'declarado'|'mercado', unicoImovel, ate1969 }
  function calcGanhoBens(bens, opcoes) {
    const avisos = [];
    const h = Math.max(1, Math.round((opcoes && opcoes.herdeiros) || 1));
    const base = bens.map((b) => {
      const cat = CATEGORIAS[b.categoria] || CATEGORIAS.outro;
      const declarado = round2(+b.valorDeclarado || 0);
      const mercado = round2(+b.valorMercado || 0);
      const mercadoOpt = b.opcao === 'mercado';
      const transf = mercadoOpt && mercado > declarado ? mercado : declarado;
      const ganhoBruto = mercadoOpt ? Math.max(0, round2(mercado - declarado)) : 0;
      return { ...b, categoriaNome: cat.nome, ehImovel: cat.imovel, declarado, mercado, mercadoOpt, valorTransferencia: transf, ganhoBruto };
    });
    // Bem de pequeno valor: soma dos valores de transferência de TODOS os bens da mesma natureza, inclusive
    // os transferidos pelo valor declarado (P&R 609). Imóvel urbano e terra nua são da mesma natureza (P&R 575, item 7).
    const natureza = (b) => (b.ehImovel ? 'imovel' : b.categoria);
    const somaPorNatureza = {};
    base.forEach((b) => { somaPorNatureza[natureza(b)] = round2((somaPorNatureza[natureza(b)] || 0) + b.valorTransferencia); });
    // Quem tem mais de um imóvel não tem "único imóvel" (P&R 575, item 3 e P&R 686).
    const variosImoveis = base.filter((b) => b.ehImovel).length > 1;
    // O contribuinte é o espólio (P&R 609, a.1): os limites são comparados com o valor total. A P&R só fala em
    // "parte de cada um" para condomínio (575 e 679), sem dizer se isso vale para herdeiros; por isso a leitura
    // por herdeiro não reduz o imposto calculado, só aparece como ponto a conferir.
    const isencaoCom = (b, partes) => {
      if (b.ehImovel && b.ate1969) return 'Imóvel adquirido até 1969: ganho isento (P&R 575, item 4).';
      if (b.ehImovel && b.unicoImovel && !variosImoveis && b.valorTransferencia / partes <= LIMITE_UNICO_IMOVEL) return 'Único imóvel com valor de até R$ 440.000,00: ganho isento (P&R 575, item 3 e P&R 666).';
      if (somaPorNatureza[natureza(b)] / partes <= LIMITE_PEQUENO_VALOR) return 'Bens da mesma natureza somando até R$ 35.000,00: ganho isento (P&R 575, item 7 e P&R 609).';
      return null;
    };
    const itens = base.map((b) => {
      const isencao = b.ganhoBruto > 0 ? isencaoCom(b, 1) : null;
      const ganhoTributavel = isencao ? 0 : b.ganhoBruto;
      const imposto = round2(ganhoTributavel * ALIQUOTA_HERANCA);
      const conferirHerdeiros = imposto > 0 && h > 1 && !!isencaoCom(b, h);
      return { ...b, isencao, ganhoTributavel, imposto, conferirHerdeiros };
    });
    const total = round2(itens.reduce((s, i) => s + i.imposto, 0));
    if (itens.some((i) => i.ehImovel && i.ganhoTributavel > 0)) avisos.push('Este cálculo não aplica as reduções do ganho de capital de imóveis (percentual da Lei 7.713/1988 para imóveis comprados de 1970 a 1988 e fatores de redução da Lei 11.196/2005, P&R 656 e 667). Se o imóvel se enquadra, o imposto real pode ser menor: o programa da Receita faz essa conta.');
    if (itens.some((i) => i.mercadoOpt && i.mercado > 0 && i.mercado < i.declarado)) avisos.push('Há bem com valor de mercado menor que o declarado. A Receita só trata a diferença positiva como ganho; aqui o bem foi transferido pelo valor declarado. Se quiser outro valor, confirme com um contador.');
    if (variosImoveis && itens.some((i) => i.unicoImovel)) avisos.push('A isenção de único imóvel não foi aplicada: há mais de um imóvel na lista (P&R 575, item 3 e P&R 686).');
    const totalPorHerdeiro = round2(itens.reduce((s, i) => s + (i.conferirHerdeiros ? 0 : i.imposto), 0));
    if (totalPorHerdeiro < total) avisos.push(`Conferir: os limites de isenção foram comparados com o valor total, porque quem paga o imposto é o espólio (P&R 609). Se eles valerem para a parte de cada um dos ${h} herdeiros, em partes iguais, o imposto cairia para ${fmtBRL(totalPorHerdeiro)}. As Perguntas e Respostas só preveem limite por parte para bens em condomínio (P&R 575 e 679) e não dizem se isso vale na herança. Confirme com um contador ou com a Receita antes de pagar.`);
    return { itens, total, avisos, aliquota: ALIQUOTA_HERANCA, herdeiros: h, totalPorHerdeiro };
  }

  // Comparativo informativo: imposto que o herdeiro pagaria numa venda futura (Lei 8.981/1995, art. 21, faixas progressivas).
  function impostoVendaProgressivo(ganho) {
    const faixas = [[5e6, 0.15], [1e7, 0.175], [3e7, 0.2], [Infinity, 0.225]];
    let resto = Math.max(0, ganho), piso = 0, imp = 0;
    for (const [teto, a] of faixas) {
      const parte = Math.min(resto, teto - piso);
      imp += parte * a; resto -= parte; piso = teto;
      if (resto <= 0) break;
    }
    return round2(imp);
  }

  // ---- imposto da Declaração Final de Espólio ---------------------------
  // P&R 108: soma das tabelas progressivas mensais dos meses do período (janeiro até o mês da decisão).
  const TABELA_MENSAL = {
    ano: 2026,
    irrf: [[2428.80, 0, 0], [2826.65, 0.075, 182.16], [3751.05, 0.15, 394.16], [4664.68, 0.225, 675.49], [Infinity, 0.275, 908.73]],
    dependente: 189.59,
    reducao: { ate: 5000, maxima: 312.89, fim: 7350, a: 978.62, b: 0.133145 },
  };

  function calcImpostoDFE({ meses, rendimentos, inss = 0, dependentes = 0, pensao = 0, saude = 0, irrfRetido = 0, ano }) {
    const avisos = [];
    const n = Math.min(12, Math.max(1, Math.round(meses || 1)));
    const t = TABELA_MENSAL;
    const rend = round2(+rendimentos || 0);
    const legais = round2((+inss || 0) + dependentes * t.dependente * n + (+pensao || 0) + (+saude || 0));
    const base = Math.max(0, round2(rend - legais)); // sem desconto simplificado na DFE (P&R 098)
    const faixa = t.irrf.find(([lim]) => base <= lim * n);
    const impostoTabela = Math.max(0, round2(base * faixa[1] - faixa[2] * n));
    const r = t.reducao;
    let reducao = 0;
    if (rend <= r.ate * n) reducao = Math.min(impostoTabela, r.maxima * n);
    else if (rend <= r.fim * n) reducao = Math.max(0, Math.min(impostoTabela, round2((r.a * n) - r.b * rend)));
    reducao = round2(reducao);
    const impostoDevido = round2(impostoTabela - reducao);
    const saldo = round2(impostoDevido - (+irrfRetido || 0));
    avisos.push('Estimativa: multiplica a tabela mensal pelo número de meses e aplica a redução da Lei 15.270/2025 de forma proporcional. A Receita não detalha essa proporção nas Perguntas e Respostas; o valor oficial é o do programa da declaração final.');
    if (ano && ano > t.ano) avisos.push(`As tabelas de ${ano} ainda não foram publicadas: foram usadas as de ${t.ano}.`);
    avisos.push('Não estão incluídas despesas com instrução, previdência privada (PGBL), livro-caixa nem outras deduções com limite. Lance-as no programa.');
    return { meses: n, rendimentos: rend, deducoesLegais: legais, base, aliquota: faixa[1], impostoTabela, reducao, impostoDevido, saldo, avisos };
  }

  // ---- ITCMD (somente Minas Gerais confirmado em fonte oficial) ----------
  const ITCMD_MG = { aliquota: 0.05, fonte: 'Lei 14.941/2003 (MG), art. 10 e art. 13, no site da Secretaria de Fazenda de MG' };
  const calcItcmdMG = (base) => round2((+base || 0) * ITCMD_MG.aliquota);

  return { round2, parseISO, toISO, cmp, fmtBR, pascoa, feriadosNacionais, ultimoDiaUtilDoMes, ultimoDiaUtilAbril,
    prazoDFE, declaracoes, CATEGORIAS, ALIQUOTA_HERANCA, LIMITE_UNICO_IMOVEL, LIMITE_PEQUENO_VALOR, calcGanhoBens,
    impostoVendaProgressivo, TABELA_MENSAL, calcImpostoDFE, ITCMD_MG, calcItcmdMG };
});
