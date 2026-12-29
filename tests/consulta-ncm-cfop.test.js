// Testes da consulta de NCM e CFOP. Rodar: node tests/consulta-ncm-cfop.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const N = require('../consulta-ncm-cfop.js');

let n = 0;
const eq = (a, b, label) => { n += 1; assert.deepStrictEqual(a, b, `${label}: obtido ${JSON.stringify(a)}, esperado ${JSON.stringify(b)}`); };
const ok = (c, label) => { n += 1; assert(c, label); };

const dir = path.join(__dirname, '..', 'ferramentas', 'consulta-ncm-cfop');
const ler = (f) => JSON.parse(fs.readFileSync(path.join(dir, 'dados', f), 'utf8'));
const ncm = N.criarNcm(ler('ncm.json'));
const cfop = N.criarCfop(ler('cfop.json'));

// ---------- Dados ----------
eq(ncm.items.length, ncm.meta.total, 'total NCM');
eq(ncm.items.filter((x) => x.lvl === 'n').length, ncm.meta.total8, 'total NCM de 8 dígitos');
eq(cfop.items.length, cfop.meta.total, 'total CFOP');
ok(ncm.items.every((x) => x.lvl === 'c' ? x.parent === -1 : x.parent >= 0), 'todo NCM, menos capítulo, tem pai');
ok(ncm.items.every((x) => !/[<>]/.test(x.desc)), 'sem marcação HTML nas descrições');
ok(ncm.items.every((x) => x.lvl !== 'n' || x.code.length === 8), 'NCM tem 8 dígitos');
ok(cfop.items.every((x) => /^[123567]\d{3}$/.test(x.code)), 'CFOP válido');
eq(N.caminho(ncm, ncm.byCode.get('85171300')).map((x) => x.code), ['85', '8517', '85171', '85171300'], 'caminho do smartphone');
eq(ncm.items[ncm.byCode.get('85171300')].desc, 'Telefones inteligentes (smartphones)', 'texto do 8517.13.00');

// Formatação
eq(N.fmtNcm('85171300'), '8517.13.00', 'fmt 8');
eq(N.fmtNcm('8517'), '85.17', 'fmt posição');
eq(N.fmtNcm('85171'), '8517.1', 'fmt 5');
eq(N.fmtNcm('851713'), '8517.13', 'fmt 6');
eq(N.fmtNcm('8517130'), '8517.13.0', 'fmt 7');
eq(N.fmtNcm('85'), '85', 'fmt cap');
eq(N.fmtCfop('5102'), '5.102', 'fmt cfop');
eq(N.secaoDe('85').num, 'XVI', 'seção do cap. 85');
eq(N.secaoDe('01').num, 'I', 'seção do cap. 01');
eq(N.secaoDe('97').num, 'XXI', 'seção do cap. 97');

// ---------- Busca de NCM ----------
const topo = (q, o) => { const r = N.buscarNcm(ncm, q, o); return r.rows.map((i) => ncm.items[i].code); };
eq(N.norm('  ÓLEO de SOJA!  '), 'oleo de soja', 'normalização');
eq(topo('ÓLEO DE SOJA').slice(0, 2), ['15079011', '15071000'], 'sem acento e maiúscula; o óleo de garrafa vem antes do bruto');
// Relevância: o que o usuário procura vem primeiro, e quem só casa pelo título do capítulo sai
eq(topo('computador')[0], '84713012', 'computador: notebook no topo');
eq(topo('café').slice(0, 2), ['09012100', '09011110'], 'café torrado e em grão no topo');
ok(topo('café').every((c) => !/^09(0[2-9]|10)/.test(c)), 'café não traz chá, pimenta nem baunilha');
ok(topo('café').indexOf('06029083') > 5, 'muda de café fica depois do café');
eq(topo('cerveja')[0], '22030000', 'cerveja'); eq(topo('tv')[0], '85287200', 'tv'); eq(topo('pneus')[0], '40111000', 'pneus, no plural');
Object.keys(N.COMUNS_NCM).forEach((k) => { const t = topo(k); N.COMUNS_NCM[k].forEach((c, i) => eq(t[i], c, `comum ${k}: ${c} existe, casa com a busca e está na ordem`)); });
eq(topo('oleo soja'), topo('óleo de soja'), 'palavra de ligação ignorada');
eq(topo('smartphone')[0], '85171300', 'smartphone');
eq(topo('celular')[0], '85171300', 'celular leva ao smartphone');
ok(topo('notebook').every((c) => c.indexOf('847130') === 0), 'notebook leva a 8471.30');
ok(topo('cadeira de escritório').every((c) => c.indexOf('94013') === 0) && topo('cadeira de escritório').length >= 2, 'cadeira de escritório (alias)');
ok(topo('arroz')[0].indexOf('1006') === 0, 'arroz');
ok(topo('cadeiras').length > 0, 'plural');
eq(topo('xyzabcdef'), [], 'sem resultado');
const rel = N.buscarNcm(ncm, 'arroz carburador', {});
ok(rel.relaxado === true && rel.total > 0, 'busca relaxada quando nenhum item tem todas as palavras');
ok(topo('tinta').every((c) => ncm.items[ncm.byCode.get(c)].hay.indexOf(' tinta') !== -1), 'palavra casa só no início de palavra');
// Código
let r = N.buscarNcm(ncm, '8517', {});
eq(r.modo, 'codigo', 'modo código'); eq(ncm.items[r.exato].code, '8517', 'exato é a posição');
ok(r.rows.every((i) => ncm.items[i].code.indexOf('8517') === 0 && ncm.items[i].lvl === 'n'), 'só NCM de 8 dígitos sob a posição');
eq(N.buscarNcm(ncm, '85.17.13', {}).digitos, '851713', 'pontos ignorados');
eq(N.buscarNcm(ncm, '8517.13.00', {}).total, 1, 'código completo');
ok(N.buscarNcm(ncm, '8517', { nivel: 'todos' }).total > r.total, 'todos os níveis traz mais');
eq(N.buscarNcm(ncm, '', { prefixo: '8517' }).modo, 'prefixo', 'só prefixo');
ok(N.buscarNcm(ncm, 'telefone', { capitulo: '85' }).rows.every((i) => ncm.items[i].code.slice(0, 2) === '85'), 'filtro de capítulo');
ok(N.posicoes(ncm, N.buscarNcm(ncm, 'telefone', {}).rows, 5).length > 0, 'posições sugeridas');
// Conferência
eq(N.conferirNcm(ncm, '8517.13.00').status, 'valido', 'conferir válido');
const inv = N.conferirNcm(ncm, '85171301');
eq(inv.status, 'inexistente', 'conferir inexistente'); ok(inv.vizinhos.length > 0, 'sugere vizinhos');
eq(N.conferirNcm(ncm, '1234').status, 'formato', 'conferir formato');
eq(N.conferirNcm(ncm, '9012100').status, 'formato', 'zero à esquerda perdido não vale');
ok(N.conferirNcm(ncm, '09012100').status === 'valido', 'café com zero à esquerda');

// ---------- CFOP ----------
const cod = (q, o) => N.buscarCfop(cfop, q, o).rows.map((i) => cfop.items[i].code);
eq(cod('5102'), ['5102'], 'cfop exato');
eq(cod('5.102'), ['5102'], 'cfop com ponto');
eq(cod('venda de mercadoria adquirida').slice(0, 2), ['5102', '6102'], 'venda antes da devolução');
eq(cod('devolução de venda').slice(0, 2), ['1202', '2202'], 'devolução quando a busca é devolução');
N.COMUNS_CFOP.forEach((c) => ok(cfop.byCode.has(c), 'CFOP comum ' + c));
ok(cod('51').length > 20 && cod('51').every((c) => c.indexOf('51') === 0), 'prefixo 51');
ok(cod('devolução de venda').indexOf('1202') !== -1, 'devolução de venda');
ok(cod('conserto').indexOf('5915') !== -1 && cod('conserto').indexOf('1916') !== -1, 'conserto');
ok(cod('bonificação').indexOf('5910') !== -1, 'bonificação');
ok(cod('transferencia', { dir: 'saida', abr: 'fora' }).every((c) => c[0] === '6'), 'filtros de operação e abrangência');
ok(cod('', {}).length === 619, 'sem texto lista tudo');
ok(cod('', { soNfe: true }).length < 619 && cod('', { soNfe: true }).indexOf('5301') === -1, 'só NF-e tira 5.301');
eq(N.buscarCfop(cfop, '9999', {}).total, 0, 'cfop inexistente');
eq(cfop.items[cfop.byCode.get('5102')].dir, 'saida', 'direção'); eq(cfop.items[cfop.byCode.get('2102')].abr, 'fora', 'abrangência');
eq(cfop.items[N.espelhoCfop(cfop, '5102')].code, '1102', 'espelho 5102 -> 1102');
eq(cfop.items[N.espelhoCfop(cfop, '1102')].code, '5102', 'espelho 1102 -> 5102');
eq(N.irmaosCfop(cfop, '5102').map((i) => cfop.items[i].code), ['6102', '7102'], 'irmãos 5102');
eq(N.irmaosCfop(cfop, '1202').map((i) => cfop.items[i].code), ['2202', '3202'], 'irmãos 1202');
ok(N.marcasCfop(cfop.items[cfop.byCode.get('5301')]).some((m) => m.t === 'Não é para NF-e'), 'marca 5.301');
ok(N.marcasCfop(cfop.items[cfop.byCode.get('1202')]).some((m) => m.t === 'Devolução'), 'marca devolução');
ok(N.marcasCfop(cfop.items[cfop.byCode.get('5915')]).some((m) => m.t === 'Remessa'), 'marca remessa');

// Atalhos: todos os códigos existem e as dicas não ficam vazias
N.ATALHOS.forEach((a) => {
  ok(a.dica.length > 40 && a.nome, 'atalho ' + a.id);
  a.codigos.forEach((c) => ok(cfop.byCode.has(c), `atalho ${a.id}: CFOP ${c} existe`));
  eq(N.resolverAtalho(cfop, a).length, a.codigos.length, 'resolver ' + a.id);
});
eq(new Set(N.ATALHOS.map((a) => a.id)).size, N.ATALHOS.length, 'ids de atalho únicos');
eq(N.atalhoPorId('venda').nome, 'Venda', 'atalho por id'); eq(N.atalhoPorId('xx'), null, 'atalho inexistente');

// Termos populares: cada um deve achar algo na tabela
Object.keys(N.ALIASES).forEach((k) => ok(N.buscarNcm(ncm, k, {}).total > 0, 'alias ' + k + ' acha resultado'));

// ---------- Favoritos e links ----------
const mem = {}; const storage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = v; } };
eq(N.lerFavs(storage), [], 'favoritos vazios');
ok(N.gravarFavs(storage, ['ncm:85171300', 'cfop:5102']), 'gravou');
eq(N.lerFavs(storage), ['ncm:85171300', 'cfop:5102'], 'leu de volta');
storage.setItem('nc-favoritos-v1', JSON.stringify(['ncm:85171300', '<script>', 'cfop:51022', 'x:1']));
eq(N.lerFavs(storage), ['ncm:85171300'], 'ignora chaves inválidas');
storage.setItem('nc-favoritos-v1', '{quebrado');
eq(N.lerFavs(storage), [], 'JSON quebrado');
eq(N.gravarFavs({ setItem() { throw new Error('cheio'); } }, ['ncm:85']), false, 'falha ao gravar');
eq(N.tipoPelaConsulta('5.102'), 'cfop', 'link ?q=5.102'); eq(N.tipoPelaConsulta('8517'), 'ncm', 'link ?q=8517'); eq(N.tipoPelaConsulta('celular'), 'ncm', 'link ?q=celular');
eq(N.csvEscape('a;b'), '"a;b"', 'csv ;'); eq(N.csvEscape('sem'), 'sem', 'csv simples');

// ---------- Página: números e FAQ coerentes com os dados ----------
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const milhar = (x) => x.toLocaleString('pt-BR');
ok(html.includes(milhar(ncm.meta.total8)) && html.includes(milhar(ncm.meta.total)), 'página cita os totais do NCM');
ok(html.includes(String(cfop.meta.total)), 'página cita o total do CFOP');
ok(html.includes(ncm.meta.ato), 'página cita a resolução');
const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
const faq = ld.find((x) => x['@type'] === 'FAQPage');
ok(faq && faq.mainEntity.length >= 10, 'FAQPage no JSON-LD');
eq((html.match(/<details><summary>/g) || []).length, faq.mainEntity.length, 'FAQ visível = FAQ do JSON-LD');
ok(ld.some((x) => x['@type'] === 'BreadcrumbList') && ld.some((x) => x['@type'] === 'WebApplication'), 'JSON-LD de breadcrumb e aplicação');
// links de CFOP da tabela de situações existem na tabela
[...html.matchAll(/consulta-ncm-cfop\/\?tipo=cfop&amp;q=(\d{4})/g)].forEach((m) => ok(cfop.byCode.has(m[1]), 'CFOP citado na página existe: ' + m[1]));
[...html.matchAll(/atalho=([a-z-]+)#consulta/g)].forEach((m) => ok(N.atalhoPorId(m[1]), 'atalho citado na página existe: ' + m[1]));
// Arquivos e versões referenciados
['consulta-ncm-cfop.js', 'consulta-ncm-cfop-ui.js', 'consulta-ncm-cfop.css'].forEach((f) => ok(fs.existsSync(path.join(__dirname, '..', f)) && html.includes(f), 'referencia ' + f));
ok(fs.readFileSync(path.join(__dirname, '..', 'ferramentas', 'index.html'), 'utf8').includes('/ferramentas/consulta-ncm-cfop/'), 'índice de ferramentas');

// ---------- Desempenho (Node, só para pegar regressões grosseiras) ----------
const t0 = Date.now();
['celular', 'cadeira de escritório', 'óleo de soja', 'parafuso aço inox', 'camiseta algodão', 'pneu', 'geladeira', 'tv', 'carregador usb', 'impressora jato de tinta'].forEach((q) => N.buscarNcm(ncm, q, {}));
const ms = Date.now() - t0;
ok(ms < 600, `10 buscas em ${ms} ms`);

console.log(`consulta-ncm-cfop: ${n} verificações ok (10 buscas em ${ms} ms)`);
