/* Aposentadoria (INSS/RGPS): lógica pura, sem DOM, testável em Node. Exposta como window.AposentadoriaINSS.
 * Fontes: Emenda Constitucional 103/2019 (arts. 3, 15 a 21 e 26), Lei 9.876/1999 (fator previdenciário),
 * Lei 8.213/1991, Decreto 3.048/1999 art. 70 (conversão de tempo especial, só até 13/11/2019),
 * Portaria Interministerial MPS/MF 13/2026 (teto) e salário mínimo de 2026 (R$ 1.621,00).
 * Convenções: ano = 365 dias, mês = 30 dias (contagem do INSS); datas em dias UTC. Onde há dúvida, a regra devolve `conferir`. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AposentadoriaINSS = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const pad = (n) => String(n).padStart(2, '0');
  const dayOf = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / 86400000);
  const fromDay = (n) => { const dt = new Date(n * 86400000); return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() }; };
  const toISO = (o) => `${o.y}-${pad(o.m)}-${pad(o.d)}`;
  const dayToISO = (n) => toISO(fromDay(n));
  const fmtBR = (n) => { const o = fromDay(n); return `${pad(o.d)}/${pad(o.m)}/${o.y}`; };
  function parseISO(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    const y = +m[1], mo = +m[2], d = +m[3];
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d || y < 1900 || y > 2100) return null;
    return { y, m: mo, d };
  }
  const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  function addMonths(o, n) {
    const t = o.y * 12 + (o.m - 1) + n;
    const y = Math.floor(t / 12), m = (t % 12) + 1;
    return { y, m, d: Math.min(o.d, daysInMonth(y, m)) };
  }
  // diferença de calendário (anos, meses, dias) entre dois dias, a <= b
  function ymd(a, b) {
    const A = fromDay(a), B = fromDay(b);
    let meses = (B.y - A.y) * 12 + (B.m - A.m);
    const ate = (k) => { const o = addMonths(A, k); return dayOf(o.y, o.m, o.d); };
    while (meses > 0 && ate(meses) > b) meses -= 1;
    return { y: Math.floor(meses / 12), m: meses % 12, d: b - ate(meses) };
  }
  // dias de contribuição -> anos, meses, dias (ano de 365 dias, mês de 30)
  function tempoYMD(dias) {
    const dd = Math.max(0, Math.round(dias));
    let y = Math.floor(dd / 365), r = dd % 365;
    let m = Math.floor(r / 30), d = r % 30;
    if (m >= 12) { y += 1; m -= 12; }
    return { y, m, d };
  }
  const tempoTexto = (dias) => { const t = tempoYMD(dias); return `${t.y} ${t.y === 1 ? 'ano' : 'anos'}, ${t.m} ${t.m === 1 ? 'mês' : 'meses'} e ${t.d} ${t.d === 1 ? 'dia' : 'dias'}`; };
  // anos inteiros da soma idade + tempo (pontuação do INSS, com meses e dias)
  function pontos(idade, tempo) {
    let d = idade.d + tempo.d, m = idade.m + tempo.m + Math.floor(d / 30);
    d %= 30;
    return idade.y + tempo.y + Math.floor(m / 12);
  }

  const REFORMA = dayOf(2019, 11, 13);
  const ANO = 365;

  // Valores de referência (verificados em dez/2026). Atualizar todo janeiro.
  const VALORES = {
    2026: { salarioMinimo: 1621.0, teto: 8475.55, fonte: 'Teto: Portaria Interministerial MPS/MF nº 13, de 9/1/2026 (reajuste de 3,9%). Salário mínimo: R$ 1.621,00 em 2026 (Agência Gov, 06/01/2026).' },
  };
  function valoresDoAno(ano) {
    const anos = Object.keys(VALORES).map(Number).sort((a, b) => a - b);
    const usa = VALORES[ano] ? ano : anos[anos.length - 1];
    return { ...VALORES[usa], ano: usa, defasado: usa !== ano };
  }

  // ---- tabelas das regras (todas em meses de idade / pontos inteiros) ----------------------------------------
  // Pontos (art. 15): 86/96 em 2019, +1 por ano até 100 (mulher) e 105 (homem). Professor (§3º): 81/91 até 92/100.
  const pontosExigidos = (ano, sexo, prof) => {
    const k = Math.max(0, ano - 2019);
    if (prof) return sexo === 'F' ? Math.min(92, 81 + k) : Math.min(100, 91 + k);
    return sexo === 'F' ? Math.min(100, 86 + k) : Math.min(105, 96 + k);
  };
  // Idade mínima progressiva (art. 16): 56/61 em 2019, +6 meses por ano a partir de 2020, até 62/65. Professor (§2º): 51/56 até 57/60.
  const idadeProgressivaMeses = (ano, sexo, prof) => {
    const k = Math.max(0, ano - 2019);
    const base = prof ? (sexo === 'F' ? 51 : 56) : (sexo === 'F' ? 56 : 61);
    const topo = prof ? (sexo === 'F' ? 57 : 60) : (sexo === 'F' ? 62 : 65);
    return Math.min(topo * 12, base * 12 + 6 * k);
  };
  // Idade da regra de transição por idade (art. 18): mulher 60 em 2019, +6 meses por ano até 62; homem 65.
  const idadeTransicaoMeses = (ano, sexo) => (sexo === 'F' ? Math.min(62 * 12, 60 * 12 + 6 * Math.max(0, ano - 2019)) : 65 * 12);

  const FATOR_CONVERSAO = { // art. 70 do Decreto 3.048 (até 13/11/2019)
    especial15: { F: 2.0, M: 2.33 }, especial20: { F: 1.5, M: 1.75 }, especial25: { F: 1.2, M: 1.4 },
  };
  const ESPECIAL_ANOS = { especial15: 15, especial20: 20, especial25: 25 };
  const ESPECIAL_PONTOS = { especial15: 66, especial20: 76, especial25: 86 };
  const ESPECIAL_IDADE = { especial15: 55, especial20: 58, especial25: 60 };
  const PRIORIDADE = { especial25: 6, especial20: 5, especial15: 4, magisterio: 3, rural: 2, comum: 1 };
  const TIPOS = {
    comum: 'Contribuição comum (CLT, autônomo, MEI, facultativo)',
    magisterio: 'Magistério (educação infantil, fundamental ou médio)',
    especial15: 'Atividade especial: 15 anos (ex.: mineração subterrânea em frente de produção)',
    especial20: 'Atividade especial: 20 anos (ex.: mineração subterrânea afastada da frente)',
    especial25: 'Atividade especial: 25 anos (ex.: agentes nocivos, como ruído e químicos)',
    rural: 'Atividade rural',
  };

  // ---- períodos -----------------------------------------------------------------------------------------------
  // período: { tipo, ini: 'AAAA-MM-DD', fim: 'AAAA-MM-DD' | '' (em andamento até hoje) }
  function validarPeriodo(p, hoje, nascimento) {
    const a = parseISO(p.ini);
    if (!a) return 'Informe a data de início.';
    const fimISO = p.fim || dayToISO(hoje);
    const b = parseISO(fimISO);
    if (!b) return 'Informe a data de fim ou marque "em andamento".';
    if (!TIPOS[p.tipo]) return 'Escolha o tipo do período.';
    if (dayOf(a.y, a.m, a.d) > dayOf(b.y, b.m, b.d)) return 'O fim não pode ser antes do início.';
    if (dayOf(b.y, b.m, b.d) > hoje) return 'O fim do período não pode estar no futuro.';
    if (nascimento && dayOf(a.y, a.m, a.d) < dayOf(nascimento.y, nascimento.m, nascimento.d)) return 'O período não pode começar antes do nascimento.';
    return null;
  }

  // Une os períodos sem contar o mesmo dia duas vezes (vence o tipo de maior prioridade: especial > magistério > rural > comum).
  function consolidar(periodos, hoje, sexo) {
    const itens = [];
    let soma = 0;
    periodos.forEach((p) => {
      const a = parseISO(p.ini), b = parseISO(p.fim || dayToISO(hoje));
      if (!a || !b) return;
      const ini = dayOf(a.y, a.m, a.d), fim = dayOf(b.y, b.m, b.d) + 1;
      if (fim <= ini) return;
      itens.push({ a: ini, b: fim, tipo: p.tipo });
      soma += fim - ini;
    });
    const pts = Array.from(new Set(itens.flatMap((i) => [i.a, i.b]))).sort((x, y) => x - y);
    const corte = REFORMA + 1; // 13/11/2019 inclusive
    const dias = {};
    let bruto = 0, preBruto = 0, desde94 = 0;
    const jul94 = dayOf(1994, 7, 1);
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const p = pts[i], q = pts[i + 1];
      const cob = itens.filter((it) => it.a <= p && it.b >= q);
      if (!cob.length) continue;
      const tipo = cob.reduce((t, it) => (PRIORIDADE[it.tipo] > PRIORIDADE[t] ? it.tipo : t), 'comum');
      const pre = Math.max(0, Math.min(q, corte) - p), tot = q - p;
      const e = dias[tipo] || (dias[tipo] = { pre: 0, pos: 0 });
      e.pre += pre; e.pos += tot - pre;
      bruto += tot; preBruto += pre;
      desde94 += Math.max(0, q - Math.max(p, jul94));
    }
    let bonus = 0, bonusPre = 0;
    Object.keys(FATOR_CONVERSAO).forEach((k) => { if (dias[k]) bonus += dias[k].pre * (FATOR_CONVERSAO[k][sexo] - 1); });
    bonusPre = bonus;
    const primeiro = itens.length ? Math.min(...itens.map((i) => i.a)) : null;
    const ultimoFim = itens.length ? Math.max(...itens.map((i) => i.b)) - 1 : null;
    const ultimo = itens.slice().sort((x, y) => y.b - x.b || PRIORIDADE[y.tipo] - PRIORIDADE[x.tipo])[0];
    const diasDe = (t) => (dias[t] ? dias[t].pre + dias[t].pos : 0);
    return {
      dias, bruto, preBruto, sobreposicao: soma - bruto, bonus: Math.round(bonus), bonusPre: Math.round(bonusPre),
      totalEq: bruto + Math.round(bonus), preEq: preBruto + Math.round(bonusPre), primeiro, ultimoFim,
      tipoFuturo: ultimo ? ultimo.tipo : 'comum', diasDe, mesesDesde94: desde94 / 30.4375,
      magisterio: diasDe('magisterio'), rural: diasDe('rural'),
      magisterioPre: dias.magisterio ? dias.magisterio.pre : 0,
      especialPrincipal: ['especial25', 'especial20', 'especial15'].reduce((best, k) => (diasDe(k) > (best ? diasDe(best) : 0) ? k : best), null),
    };
  }

  // fator previdenciário (Lei 9.876/1999, art. 29, §7º): f = (Tc × a / Es) × (1 + (Id + Tc × a) / 100), a = 0,31.
  // tc, idade e es em anos. A expectativa de sobrevida (es) vem da tábua do IBGE vigente: não está embutida aqui.
  function fatorPrevidenciario(tc, idade, es) { const a = 0.31; return ((tc * a) / es) * (1 + (idade + tc * a) / 100); }

  // ---- motor ---------------------------------------------------------------------------------------------------
  /* entrada: { sexo:'F'|'M', nascimento:'AAAA-MM-DD', perfil:'urbano'|'professor'|'rural', periodos:[], continua:boolean,
   *            salarioAtual:number, mediaHistorica:number|0, fator:number|0, hoje:'AAAA-MM-DD' } */
  function simular(e) {
    const avisos = [];
    const hojeO = parseISO(e.hoje);
    const nasc = parseISO(e.nascimento);
    if (!hojeO || !nasc) return { erro: 'Datas inválidas.' };
    const hoje = dayOf(hojeO.y, hojeO.m, hojeO.d);
    const nascDay = dayOf(nasc.y, nasc.m, nasc.d);
    if (nascDay >= hoje) return { erro: 'A data de nascimento deve ser anterior a hoje.' };
    const sexo = e.sexo === 'F' ? 'F' : 'M';
    const perfil = e.perfil || 'urbano';
    const prof = perfil === 'professor';
    const cons = consolidar(e.periodos || [], hoje, sexo);
    if (!cons.primeiro && perfil !== 'rural') return { erro: 'Informe ao menos um período de contribuição.' };
    const val = valoresDoAno(hojeO.y);
    if (val.defasado) avisos.push(`Teto e salário mínimo de ${val.ano}: os valores de ${hojeO.y} ainda não constam da ferramenta. Confira no site do INSS.`);
    const filiadoAntes = cons.primeiro != null && cons.primeiro <= REFORMA;
    if (cons.sobreposicao > 0) avisos.push(`Há ${cons.sobreposicao} dias em períodos que se sobrepõem. Eles foram contados uma única vez.`);
    if (cons.dias.rural) avisos.push('Tempo rural sem contribuição conta como tempo, mas não como carência (Lei 8.213/1991, art. 55, §2º). Esta simulação o trata como tempo comum: confira no INSS.');
    const baseT = sexo === 'F' ? 30 : 35;
    const reqTempo = baseT * ANO;
    const continua = e.continua !== false;
    const idadeAnos = (D) => ymd(nascDay, D);
    const reqDia = (meses) => dayOf(...(({ y, m, d }) => [y, m, d])(addMonths(nasc, meses)));

    // tempo projetado no dia D, supondo contribuição diária contínua a partir de hoje
    const tempoEm = (D) => {
      const fut = continua ? Math.max(0, D - hoje) : 0;
      return { fut, eq: cons.totalEq + fut, bruto: cons.bruto + fut,
        magisterio: cons.magisterio + (cons.tipoFuturo === 'magisterio' ? fut : 0),
        especial: (k) => cons.diasDe(k) + (cons.tipoFuturo === k ? fut : 0), rural: cons.rural + (cons.tipoFuturo === 'rural' ? fut : 0) };
    };
    // média dos salários: histórico (média informada e meses desde 07/1994) + contribuições futuras ao salário atual
    const S = Math.min(e.salarioAtual || 0, val.teto);
    const M0 = e.mediaHistorica > 0 ? Math.min(e.mediaHistorica, val.teto) : S;
    const N0 = cons.mesesDesde94;
    const mediaEm = (D) => {
      const nf = continua ? Math.max(0, D - hoje) / 30.4375 : 0;
      const n = N0 + nf;
      return n > 0 ? (M0 * N0 + S * nf) / n : S;
    };
    const clamp = (v) => Math.min(val.teto, Math.max(val.salarioMinimo, v));
    // Sem limite de 100% da média: a EC 103/2019, art. 26, não traz esse limite. O valor final segue limitado ao teto do INSS.
    const coefDe = (anosTotal, base) => (60 + 2 * Math.max(0, anosTotal - base)) / 100;

    // Mostra a conta do coeficiente.
    const rotuloCoefDe = (a, base) => {
      const extra = Math.max(0, a - base); const bruto = 60 + 2 * extra;
      return `60% + 2% × ${extra} ${extra === 1 ? 'ano' : 'anos'} acima de ${base} (${a} anos no total) = ${bruto}% da média`;
    };

    const regras = [];
    const add = (r) => regras.push(r);
    const baseCoef = sexo === 'F' ? 15 : 20; // art. 26, §5º: mulher no RGPS acrescenta 2% a partir do 15º ano
    const tReforma = cons.preEq;
    const faltaReforma = Math.max(0, reqTempo - tReforma);

    function regraTempoIdade(def) {
      // def: { id, nome, art, aplica, motivo, ok(D,T), requisitos[], coef(T), conferir[] , sem_fator }
      const r = { id: def.id, nome: def.nome, art: def.art, requisitos: def.requisitos, conferir: def.conferir || [], aplica: def.aplica, motivo: def.motivo || '', data: null, jaCumpre: false, valor: null, coef: null, notas: def.notas || [] };
      if (def.aplica) {
        // Pontuação para mostrar na tela: hoje e na data em que a regra é cumprida. Não entra na conta.
        if (def.pts) r.pontosHoje = { ano: anoDe(hoje), ...def.pts(hoje, tempoEm(hoje)) };
        const limite = hoje + 50 * 366;
        let achou = null;
        for (let D = hoje; D <= limite; D += 1) { if (def.ok(D, tempoEm(D))) { achou = D; break; } }
        if (achou != null) {
          r.data = achou; r.jaCumpre = achou === hoje;
          const T = tempoEm(achou);
          if (def.pts) r.pontosNaData = { ano: anoDe(achou), ...def.pts(achou, T) };
          const c = def.coef(T, achou);
          r.coef = c.coef; r.rotuloCoef = c.rotulo; r.acimaDe100 = !!c.acimaDe100;
          r.tempoNaData = T.eq; r.idadeNaData = idadeAnos(achou);
          if (c.salarioMinimo) r.valor = val.salarioMinimo;
          else if (S > 0 || M0 > 0) {
            const media = mediaEm(achou);
            r.media = media;
            if (c.fator) { if (e.fator > 0) { r.valor = clamp(media * c.coef * e.fator); r.fatorUsado = e.fator; } else r.valorSemFator = clamp(media * c.coef); }
            else r.valor = clamp(media * c.coef);
          }
        } else r.motivo = continua ? 'Não alcança os requisitos nos próximos 50 anos com os dados informados.' : 'Sem novas contribuições, esta regra não é alcançada. Simule de novo marcando que continuará contribuindo.';
      }
      add(r);
    }

    const anoDe = (D) => fromDay(D).y;
    const aposAntes = (nome) => (filiadoAntes ? '' : `${nome} vale só para quem já era filiado ao INSS em 13/11/2019. Seu primeiro período é de ${cons.primeiro ? fmtBR(cons.primeiro) : '—'}.`);
    const urb = perfil !== 'rural';

    if (urb) {
      regraTempoIdade({ id: 'pontos', nome: 'Regra de transição por pontos', art: 'EC 103/2019, art. 15', aplica: filiadoAntes, motivo: aposAntes('A regra de pontos'),
        requisitos: [`${baseT} anos de contribuição`, 'Pontos: idade + tempo de contribuição (86 mulher/96 homem em 2019, +1 por ano; teto 100 e 105)'],
        pts: (D, T) => ({ tem: pontos(idadeAnos(D), tempoYMD(T.eq)), exige: pontosExigidos(anoDe(D), sexo, false) }),
        ok: (D, T) => T.eq >= reqTempo && pontos(idadeAnos(D), tempoYMD(T.eq)) >= pontosExigidos(anoDe(D), sexo, false),
        coef: (T) => { const a = Math.floor(T.eq / ANO); return { coef: coefDe(a, baseCoef), rotulo: rotuloCoefDe(a, baseCoef), acimaDe100: a - baseCoef > 20 }; } });
      regraTempoIdade({ id: 'idade-progressiva', nome: 'Regra de transição por idade mínima progressiva', art: 'EC 103/2019, art. 16', aplica: filiadoAntes, motivo: aposAntes('A regra da idade mínima progressiva'),
        requisitos: [`${baseT} anos de contribuição`, 'Idade mínima: 56 (mulher) e 61 (homem) em 2019, +6 meses por ano até 62 e 65'],
        ok: (D, T) => T.eq >= reqTempo && D >= reqDia(idadeProgressivaMeses(anoDe(D), sexo, false)),
        coef: (T) => { const a = Math.floor(T.eq / ANO); return { coef: coefDe(a, baseCoef), rotulo: rotuloCoefDe(a, baseCoef), acimaDe100: a - baseCoef > 20 }; } });
      const aptoP50 = filiadoAntes && tReforma > (sexo === 'F' ? 28 : 33) * ANO;
      regraTempoIdade({ id: 'pedagio50', nome: 'Regra de transição do pedágio de 50%', art: 'EC 103/2019, art. 17', aplica: aptoP50,
        motivo: aptoP50 ? '' : (filiadoAntes ? `O pedágio de 50% vale só para quem tinha mais de ${sexo === 'F' ? 28 : 33} anos de contribuição em 13/11/2019. Você tinha ${tempoTexto(tReforma)}.` : aposAntes('O pedágio de 50%')),
        requisitos: [`${baseT} anos de contribuição`, `Cumprir 50% do tempo que faltava em 13/11/2019 (${faltaReforma > 0 ? `faltavam ${tempoTexto(faltaReforma)}; pedágio de ${tempoTexto(faltaReforma * 0.5)}` : 'nada faltava: sem pedágio'})`, 'Sem idade mínima'],
        ok: (D, T) => T.eq >= reqTempo + Math.ceil(faltaReforma * 0.5),
        coef: () => ({ coef: 1, rotulo: '100% da média, multiplicada pelo fator previdenciário', fator: true }),
        conferir: ['O fator previdenciário depende da expectativa de sobrevida do IBGE. Informe o fator do simulador do Meu INSS para ver o valor.'] });
      regraTempoIdade({ id: 'pedagio100', nome: 'Regra de transição do pedágio de 100%', art: 'EC 103/2019, art. 20', aplica: filiadoAntes, motivo: aposAntes('O pedágio de 100%'),
        requisitos: [`${baseT} anos de contribuição`, `Cumprir 100% do tempo que faltava em 13/11/2019 (${faltaReforma > 0 ? `faltavam ${tempoTexto(faltaReforma)}` : 'nada faltava: sem pedágio'})`, 'Idade mínima fixa de 57 (mulher) ou 60 (homem)'],
        ok: (D, T) => D >= reqDia((sexo === 'F' ? 57 : 60) * 12) && T.eq >= reqTempo + faltaReforma,
        coef: () => ({ coef: 1, rotulo: '100% da média dos salários' }) });
      if (filiadoAntes) {
        regraTempoIdade({ id: 'idade-transicao', nome: 'Aposentadoria por idade (regra de transição)', art: 'EC 103/2019, art. 18', aplica: true,
          requisitos: ['15 anos de contribuição (carência de 180 contribuições)', 'Idade: mulher 60 em 2019, +6 meses por ano até 62; homem 65'],
          ok: (D, T) => T.eq >= 15 * ANO && D >= reqDia(idadeTransicaoMeses(anoDe(D), sexo)),
          coef: (T) => { const a = Math.floor(T.eq / ANO); return { coef: coefDe(a, baseCoef), rotulo: rotuloCoefDe(a, baseCoef), acimaDe100: a - baseCoef > 20 }; } });
      } else {
        const minT = sexo === 'F' ? 15 : 20;
        regraTempoIdade({ id: 'idade-permanente', nome: 'Aposentadoria por idade (regra permanente)', art: 'EC 103/2019, art. 19; CF, art. 201, §7º', aplica: true,
          requisitos: [`${minT} anos de contribuição (carência de 180 contribuições)`, 'Idade: 62 (mulher) ou 65 (homem)'],
          ok: (D, T) => T.eq >= minT * ANO && D >= reqDia((sexo === 'F' ? 62 : 65) * 12),
          coef: (T) => { const a = Math.floor(T.eq / ANO); return { coef: coefDe(a, baseCoef), rotulo: rotuloCoefDe(a, baseCoef), acimaDe100: a - baseCoef > 20 }; } });
      }
      // especial
      const cat = cons.especialPrincipal;
      if (cat) {
        const anosExp = ESPECIAL_ANOS[cat];
        regraTempoIdade({ id: filiadoAntes ? 'especial-pontos' : 'especial-idade', nome: filiadoAntes ? 'Aposentadoria especial: regra de transição por pontos' : 'Aposentadoria especial: regra permanente por idade', art: filiadoAntes ? 'EC 103/2019, art. 21' : 'EC 103/2019, art. 19, §1º, I',
          aplica: true,
          requisitos: filiadoAntes ? [`${anosExp} anos de atividade especial (${TIPOS[cat].split(':')[0].toLowerCase()})`, `${ESPECIAL_PONTOS[cat]} pontos (idade + tempo de contribuição)`] : [`${anosExp} anos de atividade especial`, `Idade mínima de ${ESPECIAL_IDADE[cat]} anos`],
          pts: filiadoAntes ? (D, T) => ({ tem: pontos(idadeAnos(D), tempoYMD(T.eq)), exige: ESPECIAL_PONTOS[cat] }) : null,
          ok: (D, T) => T.especial(cat) >= anosExp * ANO && (filiadoAntes ? pontos(idadeAnos(D), tempoYMD(T.eq)) >= ESPECIAL_PONTOS[cat] : D >= reqDia(ESPECIAL_IDADE[cat] * 12)),
          coef: (T) => { const a = Math.floor(T.eq / ANO); const b = (cat === 'especial15' || sexo === 'F') ? 15 : 20; return { coef: coefDe(a, b), rotulo: rotuloCoefDe(a, b), acimaDe100: a - b > 20 }; },
          conferir: ['Só vale com comprovação de exposição a agentes nocivos (PPP/LTCAT). A idade mínima da regra permanente teve a constitucionalidade questionada no STF (ADI 6309): confira a situação atual.', 'Para os pontos, foi usado o tempo total de contribuição com conversão: confira no INSS.'] });
      }
    }
    if (prof) {
      const minT = sexo === 'F' ? 25 : 30;
      const aptoProf = filiadoAntes;
      const profPontos = (D, T) => pontos(idadeAnos(D), tempoYMD(T.magisterio));
      regraTempoIdade({ id: 'prof-pontos', nome: 'Professor: regra de transição por pontos', art: 'EC 103/2019, art. 15, §3º', aplica: aptoProf, motivo: aposAntes('A regra de pontos do professor'),
        requisitos: [`${minT} anos exclusivamente em funções de magistério`, 'Pontos: 81 (mulher) / 91 (homem) em 2019, +1 por ano; teto 92 e 100'],
        pts: (D, T) => ({ tem: profPontos(D, T), exige: pontosExigidos(anoDe(D), sexo, true) }),
        ok: (D, T) => T.magisterio >= minT * ANO && profPontos(D, T) >= pontosExigidos(anoDe(D), sexo, true),
        coef: (T) => { const a = Math.floor(T.eq / ANO); return { coef: coefDe(a, baseCoef), rotulo: rotuloCoefDe(a, baseCoef), acimaDe100: a - baseCoef > 20 }; },
        conferir: ['Só conta o tempo exclusivamente em educação infantil e ensino fundamental e médio. Confirme os vínculos no CNIS.'] });
      regraTempoIdade({ id: 'prof-idade', nome: 'Professor: regra de transição por idade mínima progressiva', art: 'EC 103/2019, art. 16, §2º', aplica: aptoProf, motivo: aposAntes('A regra de idade mínima do professor'),
        requisitos: [`${minT} anos exclusivamente em funções de magistério`, 'Idade: 51 (mulher) / 56 (homem) em 2019, +6 meses por ano até 57 e 60'],
        ok: (D, T) => T.magisterio >= minT * ANO && D >= reqDia(idadeProgressivaMeses(anoDe(D), sexo, true)),
        coef: (T) => { const a = Math.floor(T.eq / ANO); return { coef: coefDe(a, baseCoef), rotulo: rotuloCoefDe(a, baseCoef), acimaDe100: a - baseCoef > 20 }; } });
      const faltaProf = Math.max(0, minT * ANO - cons.magisterioPre);
      regraTempoIdade({ id: 'prof-pedagio100', nome: 'Professor: regra de transição do pedágio de 100%', art: 'EC 103/2019, art. 20, §1º', aplica: aptoProf, motivo: aposAntes('O pedágio de 100% do professor'),
        requisitos: [`${minT} anos de magistério e pedágio de 100% do que faltava em 13/11/2019 (${faltaProf > 0 ? `faltavam ${tempoTexto(faltaProf)}` : 'nada faltava: sem pedágio'})`, 'Idade mínima de 52 (mulher) ou 55 (homem)'],
        ok: (D, T) => D >= reqDia((sexo === 'F' ? 52 : 55) * 12) && T.magisterio >= minT * ANO + faltaProf,
        coef: () => ({ coef: 1, rotulo: '100% da média dos salários' }) });
      regraTempoIdade({ id: 'prof-permanente', nome: 'Professor: regra permanente', art: 'EC 103/2019, art. 19, §1º, II', aplica: !filiadoAntes, motivo: filiadoAntes ? 'Quem já era filiado em 13/11/2019 usa as regras de transição do professor acima.' : '',
        requisitos: ['25 anos exclusivamente em funções de magistério', 'Idade: 57 (mulher) ou 60 (homem)'],
        ok: (D, T) => T.magisterio >= 25 * ANO && D >= reqDia((sexo === 'F' ? 57 : 60) * 12),
        coef: (T) => { const a = Math.floor(T.eq / ANO); return { coef: coefDe(a, baseCoef), rotulo: rotuloCoefDe(a, baseCoef), acimaDe100: a - baseCoef > 20 }; } });
    }
    if (perfil === 'rural') {
      regraTempoIdade({ id: 'rural', nome: 'Aposentadoria por idade rural', art: 'CF, art. 201, §7º, II; Lei 8.213/1991, arts. 48, §1º, e 143', aplica: true,
        requisitos: ['15 anos (180 meses) de atividade rural comprovada', 'Idade: 55 (mulher) ou 60 (homem)'],
        ok: (D, T) => T.rural >= 15 * ANO && D >= reqDia((sexo === 'F' ? 55 : 60) * 12),
        coef: () => ({ coef: 1, rotulo: 'Um salário mínimo (segurado especial que não contribui sobre a produção)', salarioMinimo: true }),
        conferir: ['Para quem contribui como contribuinte individual, o valor segue a média dos salários. A prova da atividade rural (autodeclaração, documentos, CNIS-Segurado Especial) é analisada pelo INSS.'] });
    }

    const comData = regras.filter((r) => r.data != null);
    const maisCedo = comData.slice().sort((a, b) => a.data - b.data)[0] || null;
    const maiorValor = regras.filter((r) => r.valor).slice().sort((a, b) => b.valor - a.valor)[0] || null;
    const direitoAdquirido = urb && !prof ? cons.preEq >= reqTempo : (prof ? cons.magisterioPre >= (sexo === 'F' ? 25 : 30) * ANO : false);
    return {
      hoje, sexo, perfil, filiadoAntes, valores: val, avisos, cons, regras, maisCedo, maiorValor, direitoAdquirido,
      tempo: { bruto: cons.bruto, equivalente: cons.totalEq, reforma: tReforma, carenciaMeses: Math.floor(cons.bruto / 30) },
      idadeHoje: ymd(nascDay, hoje),
      mediaHoje: S > 0 || M0 > 0 ? mediaEm(hoje) : 0, semMedia: !(S > 0 || M0 > 0),
    };
  }

  return { REFORMA, VALORES, TIPOS, FATOR_CONVERSAO, dayOf, fromDay, dayToISO, fmtBR, parseISO, addMonths, ymd, tempoYMD, tempoTexto, pontos,
    pontosExigidos, idadeProgressivaMeses, idadeTransicaoMeses, valoresDoAno, consolidar, validarPeriodo, fatorPrevidenciario, simular };
});
