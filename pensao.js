/* Pensão alimentícia: lógica pura (sem DOM e sem rede), testável em Node. Exposta como window.PensaoAlimenticia.
 * Fontes: Código Civil arts. 1.694 a 1.710; Lei 5.478/1968; CPC arts. 528 e 529; Lei 9.250/1995 art. 4º II e 8º II "f";
 * Receita Federal, Perguntas e Respostas IRPF 2026 (perguntas 223, 346, 358 a 364); STF ADI 5.422; Lei 14.905/2024;
 * Decreto 12.797/2025 (salário mínimo de 2026). Não existe percentual fixo de pensão em lei: o valor é decidido caso a caso.
 * Onde a regra é incerta, o resultado traz `avisos` ou a marca `conferir`. */
(function (root, factory) {
  const CM = typeof module === 'object' && module.exports ? require('./correcao-monetaria.js') : root.CorrecaoMonetaria;
  const api = factory(CM);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PensaoAlimenticia = api;
})(typeof self !== 'undefined' ? self : this, function (CM) {
  'use strict';

  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const pad = (n) => String(n).padStart(2, '0');
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

  // Salário mínimo nacional (valor mensal). 2026: Decreto nº 12.797, de 23/12/2025. Anos anteriores só para o reajuste.
  const SALARIO_MINIMO = { 2024: 1412, 2025: 1518, 2026: 1621 };

  // Tabelas de 2026, as mesmas da calculadora de férias do site. INSS: Portaria Interministerial MPS/MF 13/2026.
  // IRRF: tabela mensal da Receita e redução da Lei 15.270/2025. Trocar em janeiro de 2027.
  const TABELAS = {
    ano: 2026,
    inss: [[1621.00, 0.075], [2902.84, 0.09], [4354.27, 0.12], [8475.55, 0.14]],
    irrf: [[2428.80, 0, 0], [2826.65, 0.075, 182.16], [3751.05, 0.15, 394.16], [4664.68, 0.225, 675.49], [Infinity, 0.275, 908.73]],
    dependente: 189.59,
    simplificado: 607.20,
    reducao: { ate: 5000, maxima: 312.89, fim: 7350, a: 978.62, b: 0.133145 },
  };

  const calcInss = (base, t = TABELAS) => {
    let total = 0; let piso = 0;
    for (const [limite, aliq] of t.inss) {
      if (base <= piso) break;
      total += (Math.min(base, limite) - piso) * aliq;
      piso = limite;
    }
    return round2(total);
  };

  // IRRF mensal. A pensão alimentícia judicial é dedução legal da base (Lei 9.250/1995, art. 4º, II).
  // O programa escolhe entre deduções legais e desconto simplificado, o que for mais vantajoso.
  const calcIrrf = (tributavel, { inss = 0, dependentes = 0, pensao = 0, t = TABELAS } = {}) => {
    const legais = inss + dependentes * t.dependente + pensao;
    const usaSimplificado = t.simplificado > legais;
    const deducao = usaSimplificado ? t.simplificado : legais;
    const base = Math.max(0, round2(tributavel - deducao));
    const faixa = t.irrf.find(([limite]) => base <= limite);
    const imposto = Math.max(0, round2(base * faixa[1] - faixa[2]));
    const r = t.reducao;
    let reducao = 0;
    if (tributavel <= r.ate) reducao = Math.min(imposto, r.maxima);
    else if (tributavel <= r.fim) reducao = Math.max(0, Math.min(imposto, round2(r.a - r.b * tributavel)));
    return { base, deducao, usaSimplificado, aliquota: faixa[1], imposto, reducao, valor: round2(imposto - reducao) };
  };

  // Pensão como percentual de uma remuneração (bruta ou líquida), com o IRRF dependendo da própria pensão
  // (a pensão é deduzida da base do imposto, e o imposto reduz a base da pensão): resolve por iteração,
  // no espírito da fórmula da Solução de Consulta Cosit 354/2014 citada na pergunta 361 da Receita.
  function pensaoPercentual({ bruto, pct, base = 'liquido', dependentes = 0, outros = 0, inss = null }) {
    const ins = inss == null ? calcInss(bruto) : inss;
    const taxa = pct / 100;
    if (base === 'bruto') {
      const pensao = round2(bruto * taxa);
      const ir = calcIrrf(bruto, { inss: ins, dependentes, pensao });
      return { pensao, inss: ins, ir, baseCalculo: bruto, iteracoes: 0 };
    }
    let pensao = 0; let ir; let baseCalc = 0; let it = 0;
    for (; it < 100; it += 1) {
      ir = calcIrrf(bruto, { inss: ins, dependentes, pensao });
      baseCalc = Math.max(0, round2(bruto - ins - ir.valor - outros));
      const nova = round2(baseCalc * taxa);
      if (Math.abs(nova - pensao) < 0.005) { pensao = nova; break; }
      pensao = nova;
    }
    ir = calcIrrf(bruto, { inss: ins, dependentes, pensao });
    baseCalc = Math.max(0, round2(bruto - ins - ir.valor - outros));
    return { pensao, inss: ins, ir, baseCalculo: baseCalc, iteracoes: it };
  }

  const TIPOS = {
    liquido: 'percentual da renda líquida',
    bruto: 'percentual da renda bruta',
    sm: 'percentual do salário mínimo',
    fixo: 'valor fixo em reais',
  };

  // Cálculo mensal. `valorPor`: 'total' (o percentual/valor é para todos os alimentandos) ou 'cada' (por alimentando).
  function calcMensal(inp) {
    const salario = Math.max(0, num(inp.salario));
    const extras = Math.max(0, num(inp.extras));
    const dependentes = Math.max(0, Math.floor(num(inp.dependentes)));
    const outros = Math.max(0, num(inp.outros));
    const n = Math.max(1, Math.floor(num(inp.alimentandos) || 1));
    const tipo = inp.tipo || 'liquido';
    const valorPor = inp.valorPor === 'cada' ? 'cada' : 'total';
    const sm = num(inp.salarioMinimo) || SALARIO_MINIMO[TABELAS.ano];
    const pct = num(inp.pct);
    const mult = valorPor === 'cada' ? n : 1;
    const bruto = round2(salario + extras);
    const inss = calcInss(bruto);
    const avisos = [];
    const passos = [];
    let pensaoTotal = 0; let ir; let baseCalculo = 0; let formulaBase = '';

    if (tipo === 'liquido' || tipo === 'bruto') {
      const r = pensaoPercentual({ bruto, pct: pct * mult, base: tipo, dependentes, outros, inss });
      pensaoTotal = r.pensao; ir = r.ir; baseCalculo = r.baseCalculo;
      passos.push({ rotulo: 'Remuneração bruta', formula: 'salário + horas extras e outros adicionais', valor: bruto });
      passos.push({ rotulo: 'INSS', formula: 'tabela progressiva de 2026, até o teto', valor: inss });
      if (tipo === 'liquido') {
        passos.push({ rotulo: 'IRRF depois de deduzir a pensão', formula: 'a pensão é dedução legal da base do imposto', valor: ir.valor });
        if (outros > 0) passos.push({ rotulo: 'Outros descontos abatidos da base', formula: 'informados por você', valor: outros });
        passos.push({ rotulo: 'Base da pensão (renda líquida)', formula: 'bruto − INSS − IRRF' + (outros > 0 ? ' − outros descontos' : ''), valor: baseCalculo });
        formulaBase = `${pct}% × ${mult > 1 ? n + ' alimentandos × ' : ''}base líquida`;
        if (ir.usaSimplificado) avisos.push('Neste valor de rendimento, o desconto simplificado do IRRF vale mais que as deduções legais, então a pensão não reduz o imposto retido na fonte. A dedução da pensão ainda pode valer na declaração anual.');
      } else {
        passos.push({ rotulo: 'Base da pensão (renda bruta)', formula: 'remuneração bruta', valor: baseCalculo });
        formulaBase = `${pct}% × ${mult > 1 ? n + ' alimentandos × ' : ''}remuneração bruta`;
      }
    } else if (tipo === 'sm') {
      baseCalculo = sm;
      pensaoTotal = round2(sm * (pct * mult) / 100);
      passos.push({ rotulo: 'Salário mínimo de ' + TABELAS.ano, formula: 'Decreto 12.797/2025', valor: sm });
      formulaBase = `${pct}% × ${mult > 1 ? n + ' alimentandos × ' : ''}salário mínimo`;
      ir = calcIrrf(bruto, { inss, dependentes, pensao: pensaoTotal });
    } else {
      const v = Math.max(0, num(inp.valorFixo));
      baseCalculo = v;
      pensaoTotal = round2(v * mult);
      formulaBase = mult > 1 ? `${n} alimentandos × valor fixo` : 'valor fixo definido na decisão';
      passos.push({ rotulo: 'Valor fixo da decisão', formula: valorPor === 'cada' ? 'por alimentando' : 'total', valor: v });
      ir = calcIrrf(bruto, { inss, dependentes, pensao: pensaoTotal });
    }
    passos.push({ rotulo: 'Pensão mensal (total)', formula: formulaBase, valor: pensaoTotal });
    const porAlimentando = round2(pensaoTotal / n);
    if (n > 1) passos.push({ rotulo: 'Por alimentando', formula: 'pensão total ÷ ' + n + ' (divisão igual; a decisão pode dividir de outro modo)', valor: porAlimentando });
    const liquidoApos = round2(bruto - inss - ir.valor - outros - pensaoTotal);
    const comprometimento = bruto > 0 ? pensaoTotal / (bruto - inss - ir.valor) : 0;
    if (bruto > 0 && pensaoTotal > bruto - inss - ir.valor) avisos.push('A pensão calculada é maior que a renda líquida: confira os valores informados.');
    if (tipo === 'sm' && pct >= 100) avisos.push('Percentual igual ou maior que 100% do salário mínimo: confira se é isso que a decisão diz.');
    return { tipo, valorPor, n, bruto, inss, ir, baseCalculo, pensaoTotal, porAlimentando, liquidoApos, comprometimento, passos, avisos, salarioMinimo: sm };
  }

  // 13º salário: tributação exclusiva na fonte (INSS e IRRF próprios). A pensão descontada do 13º já é dedução dele (P&R 362).
  // modo: 'nao' | 'percentual' (mesmo percentual sobre o 13º) | 'parcela' (uma parcela extra igual à mensal).
  function calc13(inp, mensal) {
    const modo = inp.trezeModo || 'nao';
    const bruto13 = round2(Math.max(0, num(inp.salario)) + Math.max(0, num(inp.extras)));
    const out = { modo, bruto13, inss: 0, ir: null, pensao: 0, liquido: 0, avisos: [] };
    out.inss = calcInss(bruto13);
    const dependentes = Math.max(0, Math.floor(num(inp.dependentes)));
    if (modo === 'percentual' && (inp.tipo === 'liquido' || inp.tipo === 'bruto')) {
      const mult = inp.valorPor === 'cada' ? Math.max(1, Math.floor(num(inp.alimentandos) || 1)) : 1;
      const r = pensaoPercentual({ bruto: bruto13, pct: num(inp.pct) * mult, base: inp.tipo, dependentes, outros: 0, inss: out.inss });
      out.pensao = r.pensao; out.ir = r.ir;
    } else if (modo === 'parcela') {
      out.pensao = mensal.pensaoTotal;
      out.ir = calcIrrf(bruto13, { inss: out.inss, dependentes, pensao: out.pensao });
    } else {
      out.ir = calcIrrf(bruto13, { inss: out.inss, dependentes, pensao: 0 });
    }
    out.liquido = round2(bruto13 - out.inss - out.ir.valor - out.pensao);
    out.avisos.push('A regra da redução do IRRF (Lei 15.270/2025) para o 13º não foi confirmada: o valor do imposto do 13º é estimativa, confira com o departamento pessoal.');
    return out;
  }

  // Férias (30 dias + 1/3), calculadas isoladas, como na calculadora de férias do site.
  function calcFerias(inp, mensal) {
    const bruto = round2((Math.max(0, num(inp.salario)) + Math.max(0, num(inp.extras))) * 4 / 3);
    const out = { incide: !!inp.feriasIncide, bruto, inss: calcInss(bruto), ir: null, pensao: 0, liquido: 0 };
    const dependentes = Math.max(0, Math.floor(num(inp.dependentes)));
    if (out.incide && (inp.tipo === 'liquido' || inp.tipo === 'bruto')) {
      const mult = inp.valorPor === 'cada' ? Math.max(1, Math.floor(num(inp.alimentandos) || 1)) : 1;
      const r = pensaoPercentual({ bruto, pct: num(inp.pct) * mult, base: inp.tipo, dependentes, outros: 0, inss: out.inss });
      out.pensao = r.pensao; out.ir = r.ir;
    } else {
      out.ir = calcIrrf(bruto, { inss: out.inss, dependentes, pensao: 0 });
    }
    out.liquido = round2(bruto - out.inss - out.ir.valor - out.pensao);
    return out;
  }

  // Projeção anual da pensão: 12 mensais + 13º + férias, conforme as escolhas.
  function calcAnual(inp) {
    const m = calcMensal(inp);
    const t = calc13(inp, m);
    const f = calcFerias(inp, m);
    const mensais = round2(m.pensaoTotal * 12);
    const total = round2(mensais + t.pensao + f.pensao);
    // A média parte dos centavos inteiros: 6.321,90 / 12 = 526,825 sobe para 526,83.
    return { mensal: m, treze: t, ferias: f, mensais, total, media: Math.round(Math.round(total * 100) / 12 + 1e-7) / 100 };
  }

  // Divisão entre os genitores pelo binômio necessidade x possibilidade (CC art. 1.694 § 1º e art. 1.703).
  // Método de referência: despesas da criança divididas na proporção da renda líquida de cada genitor. É um modelo,
  // não uma regra de lei: o juiz pondera também o tempo de convivência, o cuidado direto e as circunstâncias.
  function calcBinomio({ despesas = {}, rendaAlimentante = 0, rendaOutro = 0, pagoDireto = 0 }) {
    const itens = Object.keys(despesas).map((k) => ({ categoria: k, valor: round2(Math.max(0, num(despesas[k]))) })).filter((i) => i.valor > 0);
    const total = round2(itens.reduce((s, i) => s + i.valor, 0));
    const a = Math.max(0, num(rendaAlimentante)); const b = Math.max(0, num(rendaOutro));
    const soma = a + b;
    const avisos = [];
    if (!(soma > 0)) return { itens, total, erro: 'Informe a renda de pelo menos um dos genitores.', avisos };
    const propA = a / soma;
    const cotaA = round2(total * propA);
    const cotaB = round2(total - cotaA);
    const direto = Math.max(0, num(pagoDireto));
    const pensao = Math.max(0, round2(cotaA - direto));
    if (direto > cotaA) avisos.push('O que o alimentante já paga diretamente passa da cota dele: neste modelo não sobraria pensão em dinheiro.');
    if (a === 0) avisos.push('Sem renda informada para o alimentante, o modelo não calcula pensão: a decisão depende de prova da capacidade de pagar.');
    return { itens, total, propAlimentante: propA, propOutro: 1 - propA, cotaAlimentante: cotaA, cotaOutro: cotaB, pagoDireto: direto, pensao, comprometimento: a > 0 ? pensao / a : 0, avisos };
  }

  // Reajuste anual. 'sm': variação do salário mínimo; 'indice' ou 'manual': percentual informado.
  function calcReajuste({ valor, modo, smAnterior, smNovo, pct }) {
    const v = Math.max(0, num(valor));
    let taxa = 0;
    if (modo === 'sm') {
      const a = num(smAnterior); const n = num(smNovo);
      if (!(a > 0) || !(n > 0)) return { erro: 'Informe os dois valores do salário mínimo.' };
      taxa = (n / a - 1) * 100;
    } else {
      taxa = num(pct);
    }
    const novo = round2(v * (1 + taxa / 100));
    return { valor: v, taxa, novo, diferenca: round2(novo - v) };
  }

  // Limite de desconto em folha: CPC art. 529, § 3º. Parcela vencida descontada junto com a vincenda não passa de 50% dos ganhos líquidos.
  function calcFolha({ ganhosLiquidos, pensaoMensal, debito }) {
    const g = Math.max(0, num(ganhosLiquidos)); const p = Math.max(0, num(pensaoMensal)); const d = Math.max(0, num(debito));
    const teto = round2(g * 0.5);
    const margem = Math.max(0, round2(teto - p));
    const meses = margem > 0 && d > 0 ? Math.ceil(d / margem) : null;
    return { ganhosLiquidos: g, teto, pensaoMensal: p, margem, debito: d, meses, excedeu: p > teto };
  }

  // ----- parcelas em atraso -----
  const ymKey = (y, m) => `${y}-${pad(m)}`;
  const parseYM = (s) => { const m = /^(\d{4})-(\d{2})$/.exec(String(s || '')); if (!m) return null; const y = +m[1]; const mo = +m[2]; return mo >= 1 && mo <= 12 && y >= 1990 && y <= 2100 ? { y, m: mo } : null; };
  const ultimoDia = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

  // Gera uma parcela por mês, de `inicio` a `fim` (AAAA-MM), vencendo no `dia` (ajustado ao último dia do mês).
  // `mudanca`: { desde: 'AAAA-MM', valor } troca o valor a partir daquele mês.
  function gerarParcelas({ inicio, fim, dia = 10, valor, mudanca = null }) {
    const a = parseYM(inicio); const b = parseYM(fim);
    if (!a || !b) return { erro: 'Informe o primeiro e o último mês em atraso.', parcelas: [] };
    if (a.y * 12 + a.m > b.y * 12 + b.m) return { erro: 'O último mês em atraso não pode ser antes do primeiro.', parcelas: [] };
    if ((b.y * 12 + b.m) - (a.y * 12 + a.m) > 359) return { erro: 'Período muito longo: limite de 30 anos de parcelas.', parcelas: [] };
    const d = Math.min(31, Math.max(1, Math.floor(num(dia)) || 1));
    const trocaYM = mudanca && parseYM(mudanca.desde);
    const parcelas = [];
    let y = a.y; let m = a.m;
    while (y * 12 + m <= b.y * 12 + b.m) {
      const venc = `${y}-${pad(m)}-${pad(Math.min(d, ultimoDia(y, m)))}`;
      const v = trocaYM && y * 12 + m >= trocaYM.y * 12 + trocaYM.m ? num(mudanca.valor) : num(valor);
      parcelas.push({ competencia: ymKey(y, m), vencimento: venc, valor: round2(v) });
      m += 1; if (m > 12) { m = 1; y += 1; }
    }
    return { parcelas };
  }

  // Meses de competência cujos índices entram para cada parcela: do mês do vencimento até o mês anterior ao da data-base
  // (mesma convenção da calculadora de correção monetária do site).
  const competenciasParcela = (venc, base) => CM.competencias(venc, base, false);

  /* Parcelas atrasadas com correção, juros e (opcionalmente) multa e honorários.
   * indices: { ipca: Map, selic: Map } ou, no modo manual, `fatorManual`.
   * jurosModo: 'simples1' (1% ao mês simples, uso tradicional na Justiça: Conferir o que a decisão manda),
   *            'custom' (jurosMes informado), 'legal' (taxa legal = Selic − IPCA, mínimo zero, CC art. 406 pela Lei 14.905/2024),
   *            'nenhum'. */
  function calcAtrasos({ parcelas, dataBase, indiceMapa = null, fatorManual = null, taxaManualMes = null, jurosModo = 'simples1', jurosMes = 1, selicMapa = null, ipcaMapa = null, multaPct = 0, honorariosPct = 0, jaPago = 0, dataAjuizamento = null }) {
    const base = CM.parseISO(dataBase);
    if (!base) return { erro: 'Informe a data do cálculo.' };
    if (!parcelas || !parcelas.length) return { erro: 'Não há parcelas para calcular.' };
    const avisos = []; const linhas = []; const faltantes = new Set();
    for (const p of parcelas) {
      const venc = CM.parseISO(p.vencimento);
      if (!venc) return { erro: 'Data de vencimento inválida: ' + p.vencimento };
      if (CM.parseISO(p.vencimento) && Date.UTC(venc.y, venc.m - 1, venc.d) >= Date.UTC(base.y, base.m - 1, base.d)) {
        linhas.push({ ...p, aVencer: true, fator: 1, corrigido: p.valor, juros: 0, meses: 0, total: p.valor });
        continue;
      }
      const comps = competenciasParcela(venc, base);
      let fator = 1;
      if (fatorManual != null) fator = fatorManual;
      else if (taxaManualMes != null) fator = Math.pow(1 + num(taxaManualMes) / 100, comps.length);
      else if (indiceMapa) {
        const r = CM.fatorAcumulado(comps, indiceMapa);
        r.faltantes.forEach((k) => faltantes.add(k));
        fator = r.fator;
      }
      const meses = CM.mesesEntre(venc, base);
      let taxaTotal = 0; // % acumulada de juros
      if (jurosModo === 'simples1') taxaTotal = meses * 1;
      else if (jurosModo === 'custom') taxaTotal = meses * num(jurosMes);
      else if (jurosModo === 'legal' && selicMapa && ipcaMapa) {
        for (const c of comps) {
          if (!selicMapa.has(c.key) || !ipcaMapa.has(c.key)) { faltantes.add(c.key); continue; }
          taxaTotal += Math.max(0, selicMapa.get(c.key) - ipcaMapa.get(c.key));
        }
      }
      const corrigido = round2(p.valor * fator);
      const juros = round2(corrigido * taxaTotal / 100);
      linhas.push({ ...p, aVencer: false, fator, meses, taxaJuros: taxaTotal, corrigido, juros, total: round2(corrigido + juros) });
    }
    if (faltantes.size) return { erro: 'Faltam índices do Banco Central para: ' + [...faltantes].sort().join(', ') + '. Nada foi estimado: use o modo manual.', faltantes: [...faltantes] };
    const vencidas = linhas.filter((l) => !l.aVencer);
    const soma = (k) => round2(vencidas.reduce((s, l) => s + l[k], 0));
    const principal = soma('valor'); const corrigido = soma('corrigido'); const juros = soma('juros');
    const atualizado = round2(corrigido + juros);
    const multa = round2(atualizado * num(multaPct) / 100);
    const honorarios = round2(atualizado * num(honorariosPct) / 100);
    const pago = Math.max(0, num(jaPago));
    const total = Math.max(0, round2(atualizado + multa + honorarios - pago));
    if (pago > 0) avisos.push('O valor já pago foi abatido do total de forma simples. Se houve pagamentos em datas diferentes, o ideal é abater cada um na sua data (imputação): peça a memória de cálculo ao advogado.');
    // Rito da prisão (CPC art. 528, § 7º): as 3 últimas parcelas antes do ajuizamento e as que vencerem depois.
    let rito = null;
    const aj = dataAjuizamento ? CM.parseISO(dataAjuizamento) : null;
    if (aj) {
      const antes = vencidas.filter((l) => l.vencimento < dataAjuizamento);
      const depois = vencidas.filter((l) => l.vencimento >= dataAjuizamento);
      const ultimas3 = antes.slice(-3);
      const anteriores = antes.slice(0, Math.max(0, antes.length - 3));
      const s = (arr) => round2(arr.reduce((x, l) => x + l.total, 0));
      rito = { prisao: round2(s(ultimas3) + s(depois)), penhora: s(anteriores), qtdPrisao: ultimas3.length + depois.length, qtdPenhora: anteriores.length };
    }
    if (jurosModo === 'legal') avisos.push('A taxa legal é calculada mês a mês como Selic menos IPCA, com piso de zero, conforme o art. 406 do Código Civil (Lei 14.905/2024). A metodologia oficial é definida pelo CMN e divulgada pelo Banco Central: confira se a decisão ou o cálculo judicial usa essa taxa.');
    if (jurosModo === 'simples1') avisos.push('Juros de 1% ao mês simples são o critério tradicional, mas a decisão pode mandar outro. Para períodos depois de 30/08/2024 a regra geral do Código Civil passou a ser a taxa legal (Lei 14.905/2024): confira com o advogado qual vale no seu processo.');
    return { linhas, qtd: vencidas.length, principal, corrigido, correcao: round2(corrigido - principal), juros, atualizado, multa, honorarios, jaPago: pago, total, rito, avisos };
  }

  // ----- IRPF: dedução da pensão paga (declaração anual) -----
  // Tabela anual = 12 × tabela mensal (R$ 29.145,60 de isenção etc.). A redução da Lei 15.270/2025 é aplicada de forma
  // proporcional (12 × valores mensais): é estimativa. O programa da Receita é a referência.
  function calcIrpfPensao({ rendimentos, inss = 0, pensaoPaga = 0, dependentes = 0, saude = 0, instrucao = 0, t = TABELAS }) {
    const R = Math.max(0, num(rendimentos)); const ins = Math.max(0, num(inss));
    const calc = (pensao) => {
      const deducoes = ins + pensao + dependentes * t.dependente * 12 + Math.max(0, num(saude)) + Math.min(3561.5, Math.max(0, num(instrucao)));
      const base = Math.max(0, round2(R - deducoes));
      const faixa = t.irrf.find(([limite]) => base <= limite * 12);
      const imposto = Math.max(0, round2(base * faixa[1] - faixa[2] * 12));
      const r = t.reducao;
      let reducao = 0;
      if (R <= r.ate * 12) reducao = Math.min(imposto, r.maxima * 12);
      else if (R <= r.fim * 12) reducao = Math.max(0, Math.min(imposto, round2(r.a * 12 - r.b * R)));
      return { deducoes: round2(deducoes), base, aliquota: faixa[1], imposto, reducao, devido: round2(imposto - reducao) };
    };
    const semPensao = calc(0); const comPensao = calc(Math.max(0, num(pensaoPaga)));
    return { sem: semPensao, com: comPensao, economia: round2(semPensao.devido - comPensao.devido), pensaoPaga: Math.max(0, num(pensaoPaga)) };
  }

  const fmtBR = (iso) => { const o = typeof iso === 'string' ? CM.parseISO(iso) : iso; return o ? `${pad(o.d)}/${pad(o.m)}/${o.y}` : ''; };

  return { SALARIO_MINIMO, TABELAS, TIPOS, round2, calcInss, calcIrrf, pensaoPercentual, calcMensal, calc13, calcFerias, calcAnual, calcBinomio, calcReajuste, calcFolha, gerarParcelas, calcAtrasos, calcIrpfPensao, parseYM, fmtBR };
});
