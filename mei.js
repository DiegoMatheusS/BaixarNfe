/* Assistente de abertura de MEI e de empresa: lógica pura (sem DOM), testável em Node. Exposta como window.MeiAbertura.
 * Fontes: LC 123/2006 (e LC 238/2026, que muda o limite do MEI), Resolução CGSN 140/2018, Perguntão MEI da Receita,
 * Portal do Empreendedor. Onde há dúvida, o texto traz "Conferir" e a ferramenta nunca inventa valor. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MeiAbertura = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const fmtBR = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

  // ---- valores de referência ---------------------------------------------------------------
  // Salário mínimo: R$ 1.621,00 em 2026; R$ 1.743,00 em 2027 (decreto noticiado em 24/12/2026: conferir o texto do decreto).
  const SALARIO_MINIMO = { 2026: 1621, 2027: 1743 };
  const SALARIO_MINIMO_INCERTO = { 2027: true };
  const ICMS_MEI = 1;
  const ISS_MEI = 5;
  const LIMITE_MEI = { 2026: 81000, 2027: 110000, 2028: 140000 }; // LC 238/2026, art. 2 e art. 18-A da LC 123
  const LIMITE_CAMINHONEIRO = 251600;
  const LIMITE_ME = 360000;
  const LIMITE_EPP = 4800000;

  const salarioDoAno = (ano) => SALARIO_MINIMO[ano] || (ano > 2027 ? null : SALARIO_MINIMO[2026]);
  const limiteMeiAno = (ano) => (ano >= 2028 ? LIMITE_MEI[2028] : LIMITE_MEI[ano] || LIMITE_MEI[2026]);
  const empregadosMax = (ano) => (ano >= 2027 ? 2 : 1);

  /** DAS-MEI mensal. tipo: 'C' (comércio/indústria, ICMS), 'S' (serviços, ISS) ou 'CS' (ambos). */
  function dasMei({ ano, tipo, caminhoneiro }) {
    const sm = salarioDoAno(ano);
    if (!sm) return null;
    const inss = round2(sm * (caminhoneiro ? 0.12 : 0.05));
    const icms = /C/.test(tipo) ? ICMS_MEI : 0;
    const iss = /S/.test(tipo) ? ISS_MEI : 0;
    return { ano, salario: sm, inss, icms, iss, total: round2(inss + icms + iss), incerto: !!SALARIO_MINIMO_INCERTO[ano] };
  }

  /** Limite proporcional no ano de início: limite anual ÷ 12 × meses de atividade (inclui o mês de abertura). */
  function limiteProporcional(ano, mesAbertura, caminhoneiro) {
    const meses = 13 - mesAbertura;
    const anual = caminhoneiro ? LIMITE_CAMINHONEIRO : limiteMeiAno(ano);
    return { meses, mensal: round2(anual / 12), limite: round2((anual / 12) * meses), anual };
  }

  /** Situação de uma receita frente ao limite: dentro, até 20% acima (DAS de excesso) ou mais de 20% acima. */
  function avaliarExcesso(receita, limite) {
    const r = +receita || 0;
    const teto20 = round2(limite * 1.2);
    if (r <= limite) return { zona: r > limite * 0.8 ? 'atencao' : 'dentro', excesso: 0, pct: 0, teto20 };
    const excesso = round2(r - limite);
    return { zona: r <= teto20 ? 'ate20' : 'acima20', excesso, pct: round2((excesso / limite) * 100), teto20 };
  }

  // ---- Simples Nacional (comparação) ------------------------------------------------------
  // LC 123/2006, Anexos I a V (redação da LC 155/2016). Mesma tabela da calculadora de impostos do site.
  const SIMPLES_LIMITES = [180000, 360000, 720000, 1800000, 3600000, 4800000];
  const SIMPLES_ANEXOS = {
    I: { nome: 'Anexo I (comércio)', aliq: [4, 7.3, 9.5, 10.7, 14.3, 19], ded: [0, 5940, 13860, 22500, 87300, 378000] },
    II: { nome: 'Anexo II (indústria)', aliq: [4.5, 7.8, 10, 11.2, 14.7, 30], ded: [0, 5940, 13860, 22500, 85500, 720000] },
    III: { nome: 'Anexo III (serviços)', aliq: [6, 11.2, 13.5, 16, 21, 33], ded: [0, 9360, 17640, 35640, 125640, 648000] },
    V: { nome: 'Anexo V (serviços intelectuais, quando o fator r é menor que 28%)', aliq: [15.5, 18, 19.5, 20.5, 23, 30.5], ded: [0, 4500, 9900, 17100, 62100, 540000] },
  };
  function simplesEfetiva(anexo, rbt12) {
    const t = SIMPLES_ANEXOS[anexo];
    let faixa = SIMPLES_LIMITES.findIndex((l) => rbt12 <= l);
    if (faixa < 0) faixa = 5;
    const nominal = t.aliq[faixa] / 100;
    const efetiva = faixa === 0 ? nominal : (rbt12 * nominal - t.ded[faixa]) / rbt12;
    return { faixa: faixa + 1, nominal, efetiva, anexo: t.nome };
  }
  /** Anexo sugerido pelo tipo de atividade (serviços: Anexo III por padrão; V e IV exigem análise do contador). */
  const anexoPorTipo = (tipo, industria) => (/S/.test(tipo) && !/C/.test(tipo) ? 'III' : industria ? 'II' : /C/.test(tipo) && !/S/.test(tipo) ? 'I' : 'III');

  /** Custo mensal estimado de uma ME no Simples (imposto sobre a receita + INSS do pró-labore, se houver). */
  function custoME({ receitaMensal, tipo, industria, ano, proLabore, honorarios }) {
    const rbt12 = receitaMensal * 12;
    const anexo = anexoPorTipo(tipo, industria);
    const ef = simplesEfetiva(anexo, rbt12);
    const imposto = round2(receitaMensal * ef.efetiva);
    const sm = salarioDoAno(ano) || SALARIO_MINIMO[2026];
    const baseProLabore = proLabore > 0 ? proLabore : 0;
    const inssSocio = round2(Math.max(0, baseProLabore) * 0.11);
    const contador = round2(+honorarios || 0);
    return { anexo: ef.anexo, anexoChave: anexo, faixa: ef.faixa, efetiva: ef.efetiva, imposto, inssSocio, contador, total: round2(imposto + inssSocio + contador), rbt12, salarioMinimo: sm, excedeME: rbt12 > LIMITE_ME };
  }

  // ---- elegibilidade e recomendação ----------------------------------------------------------
  /** perfil: { socios, outraEmpresa, servidorFederal, estabelecimentos, empregados, receitaMensal, inicio:{ano,mes}, atividades:[cnae...] } */
  function avaliarMei(perfil, atividades) {
    const impeditivos = [];
    const atencoes = [];
    const ano = perfil.inicio.ano;
    if (perfil.socios) impeditivos.push('O MEI é uma empresa individual: não pode ter sócio. Com sócios, o caminho é a sociedade limitada (Ltda) no Simples Nacional. (LC 123/2006, art. 18-A; Perguntão MEI, 1.2)');
    if (perfil.outraEmpresa) impeditivos.push('Quem é sócio, titular ou administrador de outra empresa não pode ser MEI. (LC 123/2006, art. 18-A, § 4º, III; Perguntão MEI, 1.2)');
    if (perfil.estabelecimentos > 1) impeditivos.push('O MEI pode ter apenas um estabelecimento. (Perguntão MEI, 1.2)');
    if (perfil.empregados > empregadosMax(ano)) impeditivos.push(`O MEI pode ter ${empregadosMax(ano) === 2 ? 'até 2 empregados (a partir de 2027, LC 238/2026)' : 'no máximo 1 empregado até 2026'}, cada um recebendo um salário mínimo ou o piso da categoria. (Perguntão MEI, 1.2; LC 238/2026)`);
    if (perfil.servidorFederal) impeditivos.push('Servidor público federal da ativa não pode exercer atividade empresarial de forma habitual (Lei 8.112/1990, art. 117, X). Conferir o estatuto se for servidor estadual ou municipal.');
    atividades.forEach((a) => { if (!a.mei) impeditivos.push(`A atividade "${a.n}" (CNAE ${a.c}) não consta entre as ocupações permitidas ao MEI (Anexo XI da Resolução CGSN 140/2018).${a.conf ? ' Conferir na lista oficial.' : ''}`); });
    if (atividades.length === 0) atencoes.push('Nenhuma atividade escolhida: confirme no Portal do Empreendedor se a sua ocupação é permitida ao MEI antes de abrir.');
    if (perfil.empregados > 0 && ano < 2027) atencoes.push('Com empregado, o MEI paga mais 3% de INSS patronal e 8% de FGTS sobre o salário e entrega eSocial. (Perguntão MEI, 3.1; conferir alíquotas.)');
    if (perfil.servidorFederal === false && perfil.servidorOutro) atencoes.push('Servidor estadual ou municipal: a possibilidade de ser MEI depende do estatuto do ente. Conferir.');
    const lp = limiteProporcional(ano, perfil.inicio.mes, atividades.some((a) => a.cam));
    const meses = lp.meses;
    const prevista = round2((+perfil.receitaMensal || 0) * meses);
    const exc = avaliarExcesso(prevista, lp.limite);
    if (exc.zona === 'ate20') atencoes.push(`A receita prevista passa o limite do ano de início em ${exc.pct.toFixed(1).replace('.', ',')}%. Até 20% acima o MEI paga o DAS de excesso e vira ME no ano seguinte; acima de 20%, a mudança vale desde janeiro do ano do excesso. (Perguntão MEI, 6.4)`);
    if (exc.zona === 'acima20') impeditivos.push('A receita prevista passa em mais de 20% o limite do MEI para o primeiro ano. Acima disso, a desenquadração é retroativa a 1º de janeiro, com tributos como ME. (Perguntão MEI, 6.4)');
    if (exc.zona === 'atencao') atencoes.push('A receita prevista está acima de 80% do limite do MEI: acompanhe o faturamento mês a mês para não estourar o teto.');
    if (ano >= 2027) atencoes.push('O limite de R$ 110.000 (2027) e R$ 140.000 (2028) depende de a renúncia de receita estar prevista nas leis orçamentárias (LC 238/2026, art. 3º). Conferir se o novo limite está em vigor antes de contar com ele.');
    return { impeditivos, atencoes, limite: lp, prevista, excesso: exc, ok: impeditivos.length === 0 };
  }

  function recomendar(perfil, atividades) {
    const mei = avaliarMei(perfil, atividades);
    let escolha = 'mei';
    let titulo = 'MEI (Microempreendedor Individual)';
    let motivo = 'Você se encaixa nos requisitos do MEI e a receita prevista cabe no limite. É o formato mais barato: guia fixa mensal e sem contador obrigatório.';
    if (!mei.ok) {
      const so = perfil.socios;
      escolha = so ? 'ltda' : 'me';
      titulo = so ? 'Sociedade limitada (Ltda) no Simples Nacional' : 'Microempresa no Simples Nacional (empresário individual ou sociedade limitada unipessoal)';
      motivo = so
        ? 'Como há sócios, o MEI não é possível. A sociedade limitada no Simples Nacional é o caminho mais comum, com contrato social e contador.'
        : 'Algum requisito do MEI não é atendido. O caminho é abrir como microempresa (ME) no Simples Nacional: empresário individual (EI) ou sociedade limitada unipessoal (SLU), com contador.';
    }
    return { escolha, titulo, motivo, mei };
  }

  // ---- calendário do primeiro ano ------------------------------------------------------------
  const mesSeguinte = (ano, mes) => (mes === 12 ? { ano: ano + 1, mes: 1 } : { ano, mes: mes + 1 });
  /** O DAS vence dia 20 e, se não houver expediente bancário, passa para o dia útil seguinte (mesma regra do calendário fiscal do site). */
  function semExpediente(d) {
    const y = d.getUTCFullYear(); const md = pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) return true;
    if (['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'].includes(md)) return true;
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - Math.floor(b / 4) - g + 15) % 30, l = (32 + 2 * e + 2 * Math.floor(c / 4) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const pascoa = Date.UTC(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
    return [-48, -47, -2, 60].includes(Math.round((d.getTime() - pascoa) / 864e5)); // Carnaval, Sexta-feira Santa e Corpus Christi
  }
  function vencimentoDas(ano, mes) {
    const d = new Date(Date.UTC(ano, mes - 1, 20));
    const semana = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
    const original = iso(ano, mes, 20); const motivo = d.getUTCDay() === 0 || d.getUTCDay() === 6 ? semana[d.getUTCDay()] : 'dia sem expediente bancário';
    while (semExpediente(d)) d.setUTCDate(d.getUTCDate() + 1);
    const data = iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    return { data, original, prorrogado: data !== original, aviso: data !== original ? `O dia ${fmtBR(original)} é ${motivo}: o vencimento passa para ${semana[d.getUTCDay()]}, ${fmtBR(data)}. ` : '' };
  }
  /** Itens com data (iso) ou prazo textual. regime: 'mei' | 'me'. */
  function calendarioPrimeiroAno({ inicio, regime, empregados }) {
    const itens = [];
    const s = mesSeguinte(inicio.ano, inicio.mes);
    const das = vencimentoDas(s.ano, s.mes);
    if (regime === 'mei') {
      itens.push({ data: null, quando: 'No dia da abertura', titulo: 'Emitir o CCMEI', texto: 'O Certificado da Condição de Microempreendedor Individual sai na hora, com o CNPJ. Guarde-o: ele é o seu documento da empresa.', fonte: 'Portal do Empreendedor' });
      itens.push({ data: null, quando: 'Logo após a abertura', titulo: 'Alvará de funcionamento e regras do município', texto: 'Atividades de baixo risco recebem alvará provisório e o MEI não paga taxa de abertura (LC 123/2006, art. 4º, § 3º). Veja na prefeitura se o seu endereço e a sua atividade são permitidos (zoneamento) e se há vistoria de bombeiros ou vigilância sanitária.', fonte: 'LC 123/2006, art. 4º; prefeitura', incerto: true });
      itens.push({ data: das.data, quando: fmtBR(das.data), titulo: `Primeiro DAS-MEI (competência ${MESES[inicio.mes - 1]}/${inicio.ano})`, texto: das.aviso + 'A guia é paga até o dia 20 do mês seguinte, todo mês, mesmo sem faturar. Se o dia 20 cair em fim de semana ou feriado, o vencimento vai para o dia útil seguinte. Feriado municipal ou estadual também pode mudar a data: vale a que aparece na guia do PGMEI.', fonte: 'Perguntão MEI, 3.1 e 3.2; PGMEI', incerto: true });
      itens.push({ data: null, quando: 'Todo mês', titulo: 'Relatório mensal das receitas brutas', texto: 'Registre todas as vendas e serviços do mês, juntando as notas fiscais de compras e vendas. Só é apresentado se o fisco pedir. O prazo é até o dia 20 do mês seguinte. (Conferir o prazo na Resolução CGSN 140/2018, art. 109.)', fonte: 'Perguntão MEI, 3.6', incerto: true });
      itens.push({ data: null, quando: 'Sempre que vender a empresa (CNPJ)', titulo: 'Emitir nota fiscal', texto: 'Vendas e serviços para pessoa jurídica exigem nota fiscal; para pessoa física, não. Guarde as notas de todas as compras da empresa. Para serviços, a emissão é pela NFS-e do município ou pelo emissor nacional: conferir qual vale na sua cidade.', fonte: 'Perguntão MEI, 3.7 e 3.8', incerto: true });
      itens.push({ data: iso(inicio.ano + 1, 5, 31), quando: `até 31/05/${inicio.ano + 1}`, titulo: `DASN-SIMEI: declaração anual de ${inicio.ano}`, texto: `Informe o faturamento de ${inicio.ano} (proporcional aos meses de atividade) e se teve empregado. É obrigatória mesmo sem faturamento. Atraso: multa de 2% ao mês sobre os tributos declarados, limitada a 20%, mínimo de R$ 50,00.`, fonte: 'Perguntão MEI, 3.9 e 3.10' });
      if (empregados > 0) itens.push({ data: null, quando: 'Ao contratar', titulo: 'Registrar o empregado no eSocial', texto: 'O MEI com empregado entrega eSocial e recolhe FGTS e a contribuição patronal sobre o salário. Peça orientação ao contador ou ao Sebrae.', fonte: 'Perguntão MEI, 3.1 e 6.6', incerto: true });
      itens.push({ data: null, quando: 'Todo ano', titulo: 'Acompanhar o limite de faturamento', texto: 'Some o faturamento do ano mês a mês. Estourou até 20%: comunique o desenquadramento até o último dia útil do mês seguinte e pague o DAS de excesso. Estourou mais de 20%: o efeito retroage a 1º de janeiro.', fonte: 'Perguntão MEI, 6.4 e 6.8' });
    } else {
      itens.push({ data: null, quando: 'Antes de abrir', titulo: 'Consulta de viabilidade e nome empresarial', texto: 'Na Redesim (via Junta Comercial do estado), confira se o endereço e a atividade são permitidos pela prefeitura e se o nome está livre.', fonte: 'Junta Comercial e prefeitura do seu município', incerto: true });
      itens.push({ data: null, quando: 'Na abertura', titulo: 'Registro na Junta Comercial e CNPJ', texto: 'Empresário individual ou sociedade limitada (inclusive unipessoal) registra o ato na Junta Comercial e recebe o CNPJ. Taxas e prazos variam por estado: peça o valor à Junta e ao contador.', fonte: 'Junta Comercial do estado', incerto: true });
      itens.push({ data: null, quando: 'Em até 30 dias do último deferimento de inscrição', titulo: 'Optar pelo Simples Nacional', texto: 'Quem inicia atividade faz a opção no Portal do Simples Nacional logo após o CNPJ e as inscrições municipal e estadual. Perder o prazo obriga a esperar janeiro do ano seguinte. (LC 123/2006, art. 16, § 3º; confirmar o prazo de 30 dias na Resolução CGSN 140/2018.)', fonte: 'LC 123/2006, art. 16; Resolução CGSN 140/2018', incerto: true });
      itens.push({ data: null, quando: 'Antes de vender', titulo: 'Inscrição municipal, inscrição estadual e alvará', texto: 'Prestação de serviços exige inscrição municipal; comércio e indústria exigem inscrição estadual. O alvará e o Auto de Vistoria do Corpo de Bombeiros dependem da atividade e do imóvel.', fonte: 'Prefeitura e Secretaria da Fazenda do estado', incerto: true });
      itens.push({ data: das.data, quando: fmtBR(das.data), titulo: `Primeiro DAS do Simples (competência ${MESES[inicio.mes - 1]}/${inicio.ano})`, texto: das.aviso + 'Calculado no PGDAS-D sobre a receita do mês e pago até o dia 20 do mês seguinte, mesmo que não tenha faturado (nesse caso, a declaração é sem movimento). Se o dia 20 não tiver expediente bancário, o vencimento vai para o dia útil seguinte.', fonte: 'Resolução CGSN 140/2018', incerto: true });
      itens.push({ data: null, quando: 'Todo mês', titulo: 'Escrituração e notas fiscais', texto: 'O contador escritura as notas e emite a folha. Emissão de nota fiscal (NF-e para produtos, NFS-e para serviços) é obrigatória para vendas e serviços da empresa.', fonte: 'Contador; prefeitura e Sefaz' });
      itens.push({ data: null, quando: 'Todo mês, se houver pró-labore ou empregados', titulo: 'Pró-labore, INSS do sócio e eSocial', texto: 'Quem retira pró-labore recolhe 11% de INSS sobre ele. Com empregados, entram folha, FGTS e eSocial. Peça ao contador o calendário exato do seu caso.', fonte: 'Contador', incerto: true });
      itens.push({ data: iso(inicio.ano + 1, 3, 31), quando: `até 31/03/${inicio.ano + 1}`, titulo: `DEFIS: declaração anual do Simples de ${inicio.ano}`, texto: 'Declaração de informações socioeconômicas e fiscais entregue uma vez por ano pelo Portal do Simples Nacional. (Conferir a data no calendário do exercício.)', fonte: 'Resolução CGSN 140/2018', incerto: true });
      itens.push({ data: iso(inicio.ano + 1, 1, 31), quando: 'Janeiro (se perder o prazo)', titulo: 'Renovar licenças', texto: 'Alvará e licenças de funcionamento costumam ser renovados todo ano na prefeitura, com taxa própria. Consulte o calendário municipal.', fonte: 'Prefeitura', incerto: true, semData: true });
    }
    return itens;
  }

  // ---- passo a passo de abertura ------------------------------------------------------------
  function passosAbertura(regime) {
    if (regime === 'mei') {
      return [
        { t: 'Confirme a ocupação', d: 'Procure a sua atividade na lista de ocupações permitidas ao MEI (Portal do Empreendedor) e anote o CNAE principal e os secundários.' },
        { t: 'Tenha uma conta gov.br prata ou ouro', d: 'O cadastro do MEI exige conta gov.br com nível prata ou ouro. Crie ou suba o nível pelo aplicativo gov.br (reconhecimento facial ou banco).', incerto: true },
        { t: 'Abra no Portal do Empreendedor', d: 'Acesse gov.br/mei, escolha "Formalize-se", informe CPF, endereço, atividades e o valor do capital (pode ser R$ 0,00 se não houver aporte). O registro é gratuito (LC 123/2006, art. 4º, § 3º). Desconfie de sites que cobram para abrir MEI.' },
        { t: 'Baixe o CCMEI', d: 'O certificado com o CNPJ é emitido na hora. Use-o para abrir conta PJ, pedir alvará e cadastrar a atividade na prefeitura.' },
        { t: 'Cadastre-se na prefeitura e confira o alvará', d: 'A maioria das atividades de baixo risco já sai com alvará provisório. Confira zoneamento, vistoria e licenças específicas (alimentos, por exemplo).', incerto: true },
        { t: 'Gere o DAS-MEI e organize as notas', d: 'Pague o DAS todo mês no PGMEI (ou pelo aplicativo MEI), emita nota fiscal quando vender a empresas e guarde as notas de compra.' },
      ];
    }
    return [
      { t: 'Escolha o tipo de empresa', d: 'Empresário individual (EI) para quem abre sozinho sem separar patrimônio, sociedade limitada unipessoal (SLU) para sócio único com patrimônio separado, ou sociedade limitada (Ltda) com sócios.' },
      { t: 'Escolha o CNAE e o regime tributário', d: 'Defina o CNAE principal e os secundários. Para a maioria das ME, o Simples Nacional é o regime mais simples. O contador confere se você pode optar e qual anexo se aplica.' },
      { t: 'Contrate um contador', d: 'O contador faz a viabilidade, o contrato social, o registro e a contabilidade mensal. Peça mais de um orçamento: honorários variam por cidade e por atividade.' },
      { t: 'Faça a viabilidade e o registro', d: 'Consulta de viabilidade na prefeitura, registro na Junta Comercial (Redesim), emissão do CNPJ e das inscrições estaduais e municipais. Taxas e prazos variam por estado.', incerto: true },
      { t: 'Opte pelo Simples Nacional', d: 'Faça a opção em até 30 dias após o último deferimento de inscrição, no Portal do Simples Nacional.', incerto: true },
      { t: 'Alvará, bombeiros e licenças', d: 'Solicite o alvará e, se a atividade exigir, auto de vistoria dos bombeiros, vigilância sanitária e licenças ambientais.' },
      { t: 'Conta PJ, certificado digital e notas fiscais', d: 'Abra conta bancária PJ, providencie certificado digital (se o contador pedir) e habilite a emissão de NF-e ou NFS-e.' },
    ];
  }

  // ---- catálogo de CNAE (lista CURADA, não é a tabela completa) ----------------------------------
  // [código, descrição amigável, tipo ('C' comércio, 'I' indústria, 'S' serviços, 'CS' ambos), permitido ao MEI (1/0), palavras-chave, opções]
  // opções: conf = conferir na lista oficial; cam = MEI caminhoneiro. A descrição segue o nome da ocupação no Anexo XI da Resolução CGSN 140/2018.
  const CNAE_LISTA = [
    // Beleza e cuidados pessoais
    ['9602-5/01', 'Cabeleireiro(a), barbeiro, manicure e pedicure', 'S', 1, 'salão cabelo barbearia unha esmalte corte'],
    ['9602-5/02', 'Esteticista, maquiador(a) e depilador(a)', 'S', 1, 'estética maquiagem depilação sobrancelha design'],
    ['9609-2/99', 'Outros serviços pessoais (engraxate, astrólogo, locutor, massagista)', 'S', 1, 'massagem massagista engraxate', { conf: true }],
    ['9609-2/08', 'Banho e tosa de animais domésticos', 'S', 1, 'pet banho tosa cachorro gato'],
    ['9609-2/07', 'Adestrador(a) de animais', 'S', 1, 'adestramento cachorro pet'],
    ['9601-7/01', 'Lavanderia', 'S', 1, 'lavar roupa passadeira'],
    // Alimentação
    ['5620-1/04', 'Marmiteiro(a), doceiro(a) e fornecimento de alimentos prontos para consumo em casa', 'CS', 1, 'marmita comida doces salgados quentinha cozinheira festa', { conf: true }],
    ['1091-1/02', 'Padeiro(a) e confeiteiro(a): pães, bolos e doces de produção própria', 'I', 1, 'bolo confeitaria padaria pão brigadeiro cupcake torta'],
    ['1092-9/00', 'Bolacheiro(a) e biscoiteiro(a)', 'I', 1, 'biscoito bolacha cookie'],
    ['4721-1/04', 'Baleiro(a): comércio de doces, balas e bombons', 'C', 1, 'bala doce chocolate'],
    ['4712-1/00', 'Mercearia, merceeiro(a) e barraqueiro(a)', 'C', 1, 'mercadinho barraca quitanda venda'],
    ['4722-9/01', 'Açougueiro(a): comércio de carnes', 'C', 1, 'carne açougue'],
    ['4724-5/00', 'Hortifrutigranjeiros', 'C', 1, 'frutas verduras legumes ovos feira'],
    ['4723-7/00', 'Comércio de bebidas', 'C', 1, 'bebida cerveja água refrigerante adega'],
    ['4729-6/99', 'Comércio de produtos alimentícios em geral', 'C', 1, 'alimentos mercado comida'],
    // Comércio
    ['4781-4/00', 'Comércio de roupas e acessórios do vestuário', 'C', 1, 'loja de roupas moda vestuário camiseta confecção'],
    ['4782-2/01', 'Comércio de calçados', 'C', 1, 'sapato tênis sandália'],
    ['4772-5/00', 'Comércio de cosméticos, perfumaria e higiene pessoal', 'C', 1, 'perfume maquiagem cosmético revendedora'],
    ['4789-0/04', 'Comércio de animais vivos e artigos para pets', 'C', 1, 'pet shop ração petshop'],
    ['4785-7/99', 'Comércio de artigos usados (brechó)', 'C', 1, 'brechó usados bazar'],
    ['4744-0/99', 'Comércio de materiais de construção em geral', 'C', 1, 'material de construção tinta ferragens'],
    ['4761-0/01', 'Livraria', 'C', 1, 'livro livraria papelaria'],
    ['4761-0/02', 'Jornaleiro(a)', 'C', 1, 'banca jornal revista'],
    ['4789-0/99', 'Comércio de outros produtos novos (variedades, presentes, artesanato)', 'C', 1, 'loja variedades presentes utilidades 1,99', { conf: true }],
    // Construção e reparos
    ['4321-5/00', 'Eletricista (instalações elétricas)', 'S', 1, 'elétrica instalação fiação'],
    ['4322-3/01', 'Bombeiro(a) hidráulico(a)', 'S', 1, 'encanador hidráulica vazamento'],
    ['4330-4/04', 'Pintor(a) de edifícios', 'S', 1, 'pintura parede'],
    ['4330-4/05', 'Azulejista e aplicação de revestimentos', 'S', 1, 'piso azulejo cerâmica porcelanato'],
    ['4330-4/03', 'Gesseiro(a): obras de acabamento em gesso', 'S', 1, 'gesso forro drywall'],
    ['4399-1/03', 'Pedreiro(a): obras de alvenaria', 'S', 1, 'obra reforma construção alvenaria'],
    ['3101-2/00', 'Marceneiro(a): móveis de madeira sob encomenda', 'I', 1, 'móveis madeira planejados carpintaria'],
    ['3329-5/01', 'Montador(a) de móveis', 'S', 1, 'montagem de móveis'],
    ['8130-3/00', 'Jardineiro(a)', 'S', 1, 'jardim paisagismo poda grama'],
    ['9700-5/00', 'Diarista', 'S', 1, 'faxina faxineira limpeza doméstica'],
    ['9529-1/99', 'Chaveiro(a) e amolador(a)', 'S', 1, 'chave cópia amolador afiador'],
    ['9529-1/05', 'Tapeceiro(a) e estofador(a)', 'S', 1, 'sofá estofado reforma'],
    ['9511-8/00', 'Manutenção de computadores e periféricos', 'S', 1, 'conserto informática técnico notebook pc'],
    ['9512-6/00', 'Manutenção de celulares e equipamentos de comunicação', 'S', 1, 'conserto celular assistência'],
    ['9521-5/00', 'Manutenção de eletrônicos de consumo', 'S', 1, 'tv eletrônicos conserto'],
    // Veículos
    ['4520-0/01', 'Mecânico(a) de veículos', 'S', 1, 'oficina carro mecânica'],
    ['4543-9/00', 'Mecânico(a) de motocicletas', 'S', 1, 'moto oficina motos'],
    ['4520-0/06', 'Borracheiro(a)', 'S', 1, 'pneu borracharia'],
    ['4520-0/05', 'Lavador(a) e polidor(a) de veículos', 'S', 1, 'lava jato lavagem carro estética automotiva'],
    ['4520-0/03', 'Eletricista de veículos', 'S', 1, 'elétrica automotiva'],
    // Transporte
    ['4923-0/02', 'Motorista de aplicativo ou de transporte de passageiros', 'S', 1, 'uber 99 aplicativo carro táxi'],
    ['4923-0/01', 'Mototaxista', 'S', 1, 'moto táxi passageiro'],
    ['5320-2/02', 'Motoboy e entregador(a) de bicicleta (serviços de entrega rápida)', 'S', 1, 'entrega ifood delivery bikeboy motoboy'],
    ['4930-2/02', 'Caminhoneiro(a) autônomo(a): transporte rodoviário de carga (MEI caminhoneiro)', 'C', 1, 'caminhão frete carreteiro carga transporte', { cam: true, conf: true }],
    ['5229-0/02', 'Guincheiro(a): reboque de veículos', 'S', 1, 'guincho reboque'],
    // Educação, eventos e mídia
    ['8592-9/03', 'Instrutor(a) de música', 'S', 1, 'aula violão música professor'],
    ['8593-7/00', 'Instrutor(a) de idiomas', 'S', 1, 'inglês espanhol professor aula'],
    ['8599-6/03', 'Instrutor(a) de informática', 'S', 1, 'curso computador aula informática'],
    ['8599-6/05', 'Instrutor(a) de cursos preparatórios', 'S', 1, 'reforço escolar aula particular concurso'],
    ['8592-9/99', 'Instrutor(a) de arte e cultura', 'S', 1, 'artes desenho pintura aula'],
    ['9329-8/99', 'Animador(a) de festas, mágico(a) e outras diversões', 'S', 1, 'festa infantil recreação mágico'],
    ['9001-9/06', 'DJ ou VJ', 'S', 1, 'dj som festa música'],
    ['7420-0/01', 'Fotógrafo(a)', 'S', 1, 'fotografia ensaio fotos casamento', { conf: true }],
    ['5912-0/99', 'Editor(a) de vídeo', 'S', 1, 'edição vídeo youtube'],
    ['8219-9/99', 'Digitador(a)', 'S', 1, 'digitação serviços de escritório'],
    ['7911-2/00', 'Agente de viagens', 'S', 1, 'viagem turismo passagem'],
    ['7912-1/00', 'Guia de turismo', 'S', 1, 'turismo guia passeio'],
    // Moda e artesanato
    ['1412-6/02', 'Costureiro(a) e alfaiate', 'S', 1, 'costura conserto roupa ajustes'],
    ['1340-5/99', 'Bordadeiro(a)', 'S', 1, 'bordado'],
    ['3212-4/00', 'Artesão(ã) de bijuterias', 'I', 1, 'bijuteria acessórios joias semijoias'],
    ['1529-7/00', 'Artesão(ã) em couro', 'I', 1, 'couro bolsa'],
    ['1629-3/01', 'Artesão(ã) em madeira', 'I', 1, 'madeira artesanato'],
    ['3299-0/99', 'Artesão(ã) em outros materiais', 'I', 1, 'artesanato'],
    // Atividades NÃO permitidas ao MEI (podem ser ME ou SLU no Simples Nacional)
    ['6911-7/01', 'Advocacia', 'S', 0, 'advogado advocacia direito'],
    ['8630-5/01', 'Atividade médica ambulatorial', 'S', 0, 'médico consultório clínica'],
    ['8630-5/04', 'Odontologia (dentista)', 'S', 0, 'dentista odontologia'],
    ['8650-0/03', 'Psicologia e psicanálise', 'S', 0, 'psicólogo psicologia terapia'],
    ['8650-0/04', 'Fisioterapia', 'S', 0, 'fisioterapeuta fisioterapia'],
    ['8650-0/02', 'Nutrição', 'S', 0, 'nutricionista nutrição'],
    ['7111-1/00', 'Arquitetura', 'S', 0, 'arquiteto projeto'],
    ['7112-0/00', 'Engenharia e serviços técnicos', 'S', 0, 'engenheiro projeto engenharia'],
    ['6920-6/01', 'Contabilidade', 'S', 0, 'contador contabilidade'],
    ['6201-5/01', 'Desenvolvimento de software sob encomenda', 'S', 0, 'programador desenvolvedor software sistemas app site dev tecnologia'],
    ['6204-0/00', 'Consultoria em tecnologia da informação', 'S', 0, 'ti consultoria informática'],
    ['7020-4/00', 'Consultoria em gestão empresarial', 'S', 0, 'consultor consultoria gestão'],
    ['7311-4/00', 'Agência de publicidade e marketing', 'S', 0, 'marketing social media publicidade tráfego'],
    ['6821-8/01', 'Corretor(a) de imóveis', 'S', 0, 'corretor imobiliária imóveis'],
    ['7500-1/00', 'Atividades veterinárias', 'S', 0, 'veterinário clínica veterinária'],
    ['5611-2/01', 'Restaurante e similares', 'CS', 0, 'restaurante lanchonete bar'],
    ['4711-3/02', 'Supermercado e mercado', 'C', 0, 'supermercado mercado mercadão'],
    ['4771-7/01', 'Farmácia (drogaria)', 'C', 0, 'farmácia drogaria remédios'],
    ['4511-1/01', 'Revenda de automóveis', 'C', 0, 'carros revenda veículos concessionária'],
    ['8591-1/00', 'Ensino de esportes (personal trainer, academia)', 'S', 0, 'personal treino academia educação física', { conf: true }],
    ['7410-2/02', 'Design de interiores', 'S', 0, 'decoração designer interiores', { conf: true }],
  ];
  const CNAE = CNAE_LISTA.map((r) => ({ c: r[0], n: r[1], t: r[2], mei: !!r[3], k: r[4] || '', conf: !!(r[5] && r[5].conf), cam: !!(r[5] && r[5].cam), ind: r[2] === 'I' }));

  const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  /** Busca por descrição, palavra-chave ou código (aceita só números). */
  function buscarCnae(consulta, limite) {
    const q = semAcento(consulta).replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    const out = [];
    CNAE.forEach((a) => {
      const hay = semAcento(`${a.n} ${a.k}`);
      const code = a.c.replace(/\D/g, '');
      let pts = 0;
      for (const t of tokens) {
        if (/^\d+$/.test(t)) { if (code.startsWith(t) || code.includes(t)) pts += 4; else return; }
        else if (hay.split(/[^a-z0-9]+/).some((w) => w.startsWith(t) || (t.length >= 5 && w.startsWith(t.replace(/(a|o|s)$/, ''))))) pts += 3;
        else if (hay.includes(t) && t.length > 2) pts += 1;
        else return;
      }
      if (semAcento(a.n).startsWith(tokens[0])) pts += 2;
      if (a.mei) pts += 0.5;
      out.push({ a, pts });
    });
    out.sort((x, y) => y.pts - x.pts || x.a.n.localeCompare(y.a.n, 'pt-BR'));
    return out.slice(0, limite || 8).map((x) => x.a);
  }
  const cnaePorCodigo = (c) => CNAE.find((a) => a.c === c) || null;

  /** Tipo de tributação do DAS a partir das atividades escolhidas. */
  function tipoDasAtividades(ativs) {
    const itens = ativs.filter((a) => a.mei);
    if (!itens.length) return 'S';
    const c = itens.some((a) => /C|I/.test(a.t));
    const s = itens.some((a) => /S/.test(a.t));
    return c && s ? 'CS' : c ? 'C' : 'S';
  }

  const LIMITES_ATIVIDADES_SECUNDARIAS = 15;

  return {
    round2, fmtBR, iso, MESES, SALARIO_MINIMO, SALARIO_MINIMO_INCERTO, ICMS_MEI, ISS_MEI, LIMITE_MEI, LIMITE_CAMINHONEIRO, LIMITE_ME, LIMITE_EPP,
    salarioDoAno, limiteMeiAno, empregadosMax, dasMei, limiteProporcional, avaliarExcesso,
    SIMPLES_ANEXOS, simplesEfetiva, anexoPorTipo, custoME, avaliarMei, recomendar, calendarioPrimeiroAno, vencimentoDas, passosAbertura,
    CNAE, buscarCnae, cnaePorCodigo, tipoDasAtividades, LIMITES_ATIVIDADES_SECUNDARIAS,
  };
});
