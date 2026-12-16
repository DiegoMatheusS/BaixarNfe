import {
  EVENTOS, SERVICOS, UFS, aplicarEvento, dadosDaChave, interpretarDocumento,
  lerRespostaDist, lerRespostaEvento, montarDistDFeInt, montarEnvelopeEvento,
} from "./dfe.js";
import { abrirPfx, assinarEvento, montarEnvEvento } from "./certificado.js";
import * as banco from "./armazenamento.js?v=2";
import { chamarSefaz, detectarExtensao } from "./extensao.js?v=3";
import {
  CNPJ_DEMO, respostaChaveDemonstracao, respostaDemonstracao, respostaEventoDemonstracao,
} from "./demonstracao.js";

const $ = (sel, raiz = document) => raiz.querySelector(sel);
const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];

const estado = {
  titular: null, // { modo: "a1"|"a3"|"demo", doc, nome, cert? }
  uf: localStorage.getItem("manifesto.uf") || "SP",
  extensao: null,
  notas: [],
  aba: "contra",
  selecionadas: new Set(),
  filtros: { texto: "", numero: "", de: "", ate: "", manifestacao: "" },
  ordem: { campo: "emissao", desc: true },
  ocupado: false,
};

/* ---------- formatação ---------- */

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function fmtDoc(d = "") {
  const s = String(d).replace(/\D/g, "");
  if (s.length === 14) return s.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  if (s.length === 11) return s.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return s;
}
function fmtData(iso) {
  if (!iso) return "—";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}
const soData = (iso) => String(iso || "").slice(0, 10);

function nomeArquivo(nota, ext) {
  const { numero } = dadosDaChave(nota.chave);
  const fornecedor = (nota.emitenteNome || "Fornecedor").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return `${fornecedor} - NFe ${nota.numero || numero || nota.chave}.${ext}`;
}

function baixarBlob(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: nome });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function aviso(texto, tipo = "info", tempo = 6000) {
  const caixa = $("#avisos");
  const item = document.createElement("div");
  item.className = `aviso aviso-${tipo}`;
  item.setAttribute("role", tipo === "erro" ? "alert" : "status");
  item.textContent = texto;
  caixa.append(item);
  if (tempo) setTimeout(() => item.remove(), tempo);
  return item;
}

function ocupado(sim, texto = "") {
  estado.ocupado = sim;
  document.body.classList.toggle("is-busy", sim);
  $("#progresso").hidden = !sim;
  $("#progresso-texto").textContent = texto;
  $$("[data-precisa-livre]").forEach((b) => { b.disabled = sim || b.dataset.bloqueado === "1"; });
}

/* ---------- certificado ---------- */

function mostrarTitular() {
  const t = estado.titular;
  $("#cert-form-wrap").hidden = Boolean(t);
  $("#cert-card").hidden = !t;
  if (!t) {
    $("#aviso-a3").hidden = true;
    $("#aviso-demo").hidden = true;
    return;
  }
  const tipo = { a1: "Certificado A1", a3: "Token A3", demo: "Demonstração" }[t.modo];
  $("#cert-tipo").textContent = tipo;
  $("#cert-nome").textContent = t.nome || "Titular";
  $("#cert-doc").textContent = fmtDoc(t.doc);
  const validade = t.cert?.validoAte;
  $("#cert-validade").textContent = validade ? `Válido até ${validade.toLocaleDateString("pt-BR")}` : "";
  const vencido = validade && validade < new Date();
  $("#cert-validade").classList.toggle("is-bad", Boolean(vencido));
  $("#aviso-a3").hidden = t.modo !== "a3";
  $("#aviso-demo").hidden = true; // o status da busca já avisa
}

async function usarTitular(titular) {
  estado.titular = titular;
  estado.selecionadas.clear();
  mostrarTitular();
  await recarregar();
  atualizarBusca();
}

async function abrirCertificadoA1(evento) {
  evento.preventDefault();
  const arquivo = $("#cert-arquivo").files?.[0];
  const senha = $("#cert-senha").value;
  if (!arquivo) return aviso("Escolha o arquivo do certificado (.pfx ou .p12).", "erro");
  ocupado(true, "Abrindo o certificado neste navegador…");
  try {
    const cert = await abrirPfx(await arquivo.arrayBuffer(), senha);
    $("#cert-senha").value = "";
    if (!cert.cnpj && !cert.cpf) throw new Error("Não achei CNPJ ou CPF neste certificado.");
    await usarTitular({ modo: "a1", doc: cert.cnpj || cert.cpf, nome: cert.nome, cert });
    if (cert.validoAte < new Date()) aviso("Este certificado está vencido. A SEFAZ vai recusar as consultas.", "erro", 0);
  } catch (erro) {
    aviso(erro.message, "erro");
  } finally {
    ocupado(false);
  }
}

async function usarA3(evento) {
  evento.preventDefault();
  const doc = $("#a3-cnpj").value.replace(/\D/g, "");
  if (doc.length !== 14) return aviso("Digite o CNPJ do token (14 números).", "erro");
  await usarTitular({ modo: "a3", doc, nome: "Certificado no token A3" });
}

function esquecerCertificado() {
  estado.titular = null;
  estado.notas = [];
  estado.selecionadas.clear();
  $("#cert-arquivo").value = "";
  mostrarTitular();
  renderizar();
}

/* ---------- SEFAZ (extensão ou demonstração) ---------- */

async function sefaz(servico, corpo, extra = {}) {
  if (estado.titular.modo === "demo") {
    await new Promise((r) => setTimeout(r, 500));
    if (servico === "evento") return respostaEventoDemonstracao(extra.chaves || []);
    if (extra.nota) return respostaChaveDemonstracao(extra.nota);
    return respostaDemonstracao();
  }
  if (!estado.extensao) throw new Error("Instale ou atualize a extensão para falar com a SEFAZ.");
  return chamarSefaz(servico, 1, corpo);
}

function papelDa(nota) {
  if (nota.origem === "importado") return "importada";
  if (!nota.completa) return "contra"; // resumo só é distribuído ao destinatário
  return nota.destinatarioDoc === estado.titular.doc ? "contra" : "outras";
}

async function guardarDocumentos(docs) {
  const notas = [];
  const eventos = [];
  for (const d of docs) {
    try {
      const fato = interpretarDocumento(d.xml);
      if (fato.tipo === "nota") notas.push({ ...fato.nota, nsu: d.nsu });
      if (fato.tipo === "evento") eventos.push(fato.evento);
    } catch {
      /* documento ilegível: ignora e segue */
    }
  }
  const titular = estado.titular.doc;
  await banco.salvarNotas(titular, notas.map((n) => ({ ...n, ...dadosDaChave(n.chave), numero: n.numero || dadosDaChave(n.chave).numero })));
  if (eventos.length) {
    const alteradas = [];
    for (const ev of eventos) {
      const nota = await banco.lerNota(titular, ev.chave);
      if (nota) alteradas.push(aplicarEvento(nota, ev, titular));
    }
    await banco.salvarNotas(titular, alteradas);
  }
  return notas.length;
}


const UMA_HORA = 60 * 60 * 1000;
const hora = (ms) => new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
let consultaEmAndamento = false;

class BloqueioSefaz extends Error {}

/**
 * Toda consulta à distribuição passa por aqui:
 * - nunca duas ao mesmo tempo;
 * - nada enquanto valer um bloqueio (656) ou a espera de 1 hora depois de "sem notas" (137);
 * - num 656, guarda o ultNSU que a SEFAZ devolveu e o horário de liberação.
 */
async function consultarDist(corpo, extra = {}) {
  const t = estado.titular;
  if (t.modo === "demo") return lerRespostaDist(await sefaz("dist", corpo, extra));
  const est = await banco.lerEstado(t.doc);
  const ate = extra.porChave ? est.bloqueioSefazAte : Math.max(est.bloqueioSefazAte || 0, est.bloqueadoAte || 0);
  if (ate && ate > Date.now()) {
    throw new BloqueioSefaz(extra.porChave
      ? `A SEFAZ está com a consulta bloqueada para este CNPJ até ${hora(ate)}. Tente depois desse horário.`
      : `A próxima busca na SEFAZ fica liberada às ${hora(ate)}.`);
  }
  if (consultaEmAndamento) throw new Error("Já tem uma consulta à SEFAZ em andamento. Aguarde terminar.");
  consultaEmAndamento = true;
  try {
    const resposta = await lerRespostaDist(await sefaz("dist", corpo, extra));
    if (resposta.cStat === "656") {
      const atual = await banco.lerEstado(t.doc);
      atual.bloqueioSefazAte = Date.now() + UMA_HORA;
      atual.bloqueadoAte = Math.max(atual.bloqueadoAte || 0, atual.bloqueioSefazAte);
      // A NT pede para continuar do ultNSU devolvido no 656.
      if (resposta.ultNSU && Number(resposta.ultNSU) > Number(atual.ultNSU || 0)) atual.ultNSU = resposta.ultNSU;
      await banco.salvarEstado(atual);
      throw new BloqueioSefaz(`A SEFAZ bloqueou este CNPJ por 1 hora (consumo indevido). Próxima busca liberada às ${hora(atual.bloqueioSefazAte)}. Se outro sistema (ERP, contador) também consulta as notas deste CNPJ, o limite é dividido com ele.`);
    }
    return resposta;
  } finally {
    consultaEmAndamento = false;
  }
}

async function buscarNotasNovas() {
  const t = estado.titular;
  if (estado.ocupado) return;
  ocupado(true, "Buscando notas na SEFAZ…");
  let novas = 0;
  let salvar = true;
  let est = await banco.lerEstado(t.doc);
  try {
    for (let volta = 0; volta < 20; volta += 1) {
      const corpo = montarDistDFeInt({ cUFAutor: UFS[estado.uf], cnpj: t.doc, ultNSU: est.ultNSU });
      let resposta;
      try {
        resposta = await consultarDist(corpo);
      } catch (erro) {
        // O 656 já gravou o próprio estado; não sobrescrever com o antigo.
        if (erro instanceof BloqueioSefaz) { salvar = volta > 0; if (salvar) { const b = await banco.lerEstado(t.doc); est = { ...est, bloqueioSefazAte: b.bloqueioSefazAte, bloqueadoAte: b.bloqueadoAte, ultNSU: b.ultNSU }; } }
        throw erro;
      }
      if (resposta.cStat !== "137" && resposta.cStat !== "138") throw new Error(`SEFAZ: ${resposta.cStat} ${resposta.xMotivo}`);
      novas += await guardarDocumentos(resposta.docs);
      const anterior = est.ultNSU;
      est.ultNSU = resposta.ultNSU || est.ultNSU;
      est.maxNSU = resposta.maxNSU || est.maxNSU;
      est.ultimaBusca = Date.now();
      await banco.salvarEstado(est); // a cada volta: se a aba fechar, o próximo pedido continua do NSU certo
      $("#progresso-texto").textContent = `Buscando notas na SEFAZ… ${novas} encontradas`;
      if (resposta.cStat === "137" || Number(est.ultNSU) >= Number(est.maxNSU)) {
        est.bloqueadoAte = Date.now() + UMA_HORA;
        break;
      }
      // Pedir de novo o mesmo NSU é o que a SEFAZ chama de consumo indevido.
      if (Number(est.ultNSU) <= Number(anterior)) {
        est.bloqueadoAte = Date.now() + UMA_HORA;
        break;
      }
    }
    aviso(novas ? `${novas} nota(s) recebida(s) da SEFAZ.` : `Nenhuma nota nova. A SEFAZ só aceita outra busca depois de 1 hora (às ${hora(est.bloqueadoAte || Date.now() + UMA_HORA)}).`, "ok", novas ? 4000 : 0);
  } catch (erro) {
    aviso(erro.message, "erro", 0);
  } finally {
    if (salvar) await banco.salvarEstado(est);
    ocupado(false);
    await recarregar();
    atualizarBusca();
  }
}

/** Manifesta um lote (até 20 por envio). Só com A1 ou na demonstração. */
async function manifestar(notas, tpEvento, justificativa = "") {
  const t = estado.titular;
  if (t.modo === "a3") throw new Error("Com token A3 a página não consegue assinar a manifestação.");
  const ok = [];
  for (let i = 0; i < notas.length; i += 20) {
    const lote = notas.slice(i, i + 20);
    $("#progresso-texto").textContent = `Registrando ${EVENTOS[tpEvento].nome.toLowerCase()}… ${i + lote.length} de ${notas.length}`;
    let corpo = "";
    if (t.modo === "a1") {
      const assinados = [];
      for (const n of lote) assinados.push(await assinarEvento(t.cert, { chave: n.chave, tpEvento, justificativa }));
      corpo = montarEnvelopeEvento(montarEnvEvento(assinados));
    }
    const resposta = lerRespostaEvento(await sefaz("evento", corpo, { chaves: lote.map((n) => n.chave) }));
    for (const r of resposta.resultados) {
      // 135/136 vinculado; 573 duplicidade (já manifestada) conta como ok.
      if (["135", "136", "573"].includes(r.cStat)) ok.push(r.chave);
      else aviso(`Nota ${dadosDaChave(r.chave).numero}: ${r.cStat} ${r.xMotivo}`, "erro", 0);
    }
  }
  const alteradas = notas.filter((n) => ok.includes(n.chave)).map((n) => ({ ...n, manifestacao: tpEvento, manifestacaoData: new Date().toISOString() }));
  await banco.salvarNotas(t.doc, alteradas);
  return ok;
}

/** Garante o XML completo: dá ciência se preciso e consulta pela chave. */
async function obterXmlCompleto(notas) {
  const t = estado.titular;
  const faltando = notas.filter((n) => !n.completa);
  if (!faltando.length) return { prontas: notas, pendentes: [] };
  if (t.modo === "a3") {
    const semManif = faltando.filter((n) => !n.manifestacao);
    if (semManif.length) {
      aviso(`${semManif.length} nota(s) ainda sem ciência. Com token A3, dê a ciência no seu sistema ou use a consulta por chave do site.`, "erro", 0);
    }
  } else {
    const semManif = faltando.filter((n) => !n.manifestacao && n.situacao !== "cancelada");
    if (semManif.length) await manifestar(semManif, 210210);
  }

  const atualizadas = await banco.listarNotas(t.doc);
  const porChave = new Map(atualizadas.map((n) => [n.chave, n]));
  for (const [i, nota] of faltando.entries()) {
    const atual = porChave.get(nota.chave);
    if (!atual?.manifestacao) continue;
    $("#progresso-texto").textContent = `Baixando XML completo… ${i + 1} de ${faltando.length}`;
    try {
      const corpo = montarDistDFeInt({ cUFAutor: UFS[estado.uf], cnpj: t.doc, chNFe: nota.chave });
      const resposta = await consultarDist(corpo, { nota: atual, porChave: true });
      await guardarDocumentos(resposta.docs);
    } catch (erro) {
      if (erro instanceof BloqueioSefaz) {
        aviso(erro.message, "erro", 0);
        break;
      }
      aviso(`Nota ${dadosDaChave(nota.chave).numero}: ${erro.message}`, "erro", 0);
    }
  }
  const finais = await banco.listarNotas(t.doc);
  const mapa = new Map(finais.map((n) => [n.chave, n]));
  const prontas = notas.map((n) => mapa.get(n.chave)).filter((n) => n?.completa && n.xml);
  const pendentes = notas.filter((n) => !mapa.get(n.chave)?.completa);
  if (pendentes.length) {
    aviso(`${pendentes.length} nota(s) ainda sem XML completo. Depois da ciência a SEFAZ pode levar alguns minutos para liberar; tente de novo.`, "info", 0);
  }
  return { prontas, pendentes };
}

let jszip = null;
function carregarJsZip() {
  if (window.JSZip) return Promise.resolve(window.JSZip);
  jszip ||= new Promise((resolve, reject) => {
    const s = Object.assign(document.createElement("script"), { src: "/vendor/jszip.min.js" });
    s.onload = () => resolve(window.JSZip);
    s.onerror = () => reject(new Error("Não foi possível carregar o compactador."));
    document.head.append(s);
  });
  return jszip;
}

function selecionadasOuAviso() {
  const notas = estado.notas.filter((n) => estado.selecionadas.has(n.chave));
  if (!notas.length) aviso("Marque pelo menos uma nota na lista.", "erro");
  return notas;
}

async function baixarXml(notas = selecionadasOuAviso()) {
  if (!notas.length) return;
  ocupado(true, "Preparando XML…");
  try {
    const { prontas } = await obterXmlCompleto(notas);
    if (!prontas.length) return;
    if (prontas.length === 1) {
      baixarBlob(new Blob([prontas[0].xml], { type: "application/xml" }), nomeArquivo(prontas[0], "xml"));
    } else {
      const JSZip = await carregarJsZip();
      const zip = new JSZip();
      const usados = new Set();
      for (const n of prontas) {
        let nome = nomeArquivo(n, "xml");
        if (usados.has(nome)) nome = nome.replace(/\.xml$/, ` ${n.chave.slice(-6)}.xml`);
        usados.add(nome);
        zip.file(nome, n.xml);
      }
      baixarBlob(await zip.generateAsync({ type: "blob" }), `XML NF-e ${fmtData(new Date().toISOString())}.zip`.replace(/\//g, "-"));
    }
    aviso(`${prontas.length} XML baixado(s).`, "ok");
  } catch (erro) {
    aviso(erro.message, "erro", 0);
  } finally {
    ocupado(false);
    await recarregar();
  }
}

/** Gera os DANFEs no gerador do site, aberto num quadro invisível desta mesma página. */
function gerarDanfes(xmls) {
  return new Promise((resolve, reject) => {
    const quadro = document.createElement("iframe");
    quadro.className = "mf-quadro-oculto";
    quadro.setAttribute("aria-hidden", "true");
    quadro.tabIndex = -1;
    const fim = (fn, valor) => {
      clearTimeout(timer);
      window.removeEventListener("message", ouvir);
      quadro.remove();
      fn(valor);
    };
    const ouvir = (e) => {
      if (e.origin !== window.location.origin || e.source !== quadro.contentWindow || e.data?.tipo !== "procurandonfe-danfe") return;
      if (e.data.erro || !e.data.pdfs?.length) fim(reject, new Error(e.data.erro || "Não foi possível gerar o DANFE."));
      else fim(resolve, e.data.pdfs);
    };
    const timer = setTimeout(() => fim(reject, new Error("O gerador de DANFE demorou demais. Tente com menos notas.")), 120_000);
    window.addEventListener("message", ouvir);
    banco.entregarParaDanfe(xmls).then(() => {
      quadro.src = "/#danfe-manifesto-quadro";
      document.body.append(quadro);
    }, (erro) => fim(reject, erro));
  });
}

function imprimirPdf(blob) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const quadro = document.createElement("iframe");
    quadro.className = "mf-quadro-oculto";
    quadro.setAttribute("aria-hidden", "true");
    quadro.onload = () => {
      setTimeout(() => {
        try {
          quadro.contentWindow.focus();
          quadro.contentWindow.print();
        } catch {
          baixarBlob(blob, "DANFE.pdf");
        }
        // O diálogo de impressão segura o quadro; remove depois, com folga.
        setTimeout(() => { quadro.remove(); URL.revokeObjectURL(url); }, 60_000);
        resolve();
      }, 300);
    };
    quadro.src = url;
    document.body.append(quadro);
  });
}

/** modo "baixar": um PDF (ou ZIP); modo "imprimir": abre a impressão do Chrome nesta aba. */
async function baixarDanfe(notas = selecionadasOuAviso(), modo = "baixar") {
  if (!notas.length) return;
  ocupado(true, "Preparando DANFE…");
  try {
    const { prontas } = await obterXmlCompleto(notas);
    if (!prontas.length) return;
    $("#progresso-texto").textContent = `Gerando ${prontas.length === 1 ? "o DANFE" : `${prontas.length} DANFEs`}…`;
    const pdfs = await gerarDanfes(prontas.map((n) => ({ nome: nomeArquivo(n, "xml"), xml: n.xml })));
    if (modo === "imprimir") {
      for (const pdf of pdfs) await imprimirPdf(pdf.blob);
    } else if (pdfs.length === 1) {
      baixarBlob(pdfs[0].blob, pdfs[0].nome);
    } else {
      const JSZip = await carregarJsZip();
      const zip = new JSZip();
      const usados = new Set();
      for (const { nome, blob } of pdfs) {
        let unico = nome;
        for (let i = 2; usados.has(unico); i += 1) unico = nome.replace(/\.pdf$/, ` (${i}).pdf`);
        usados.add(unico);
        zip.file(unico, blob);
      }
      baixarBlob(await zip.generateAsync({ type: "blob" }), `DANFE ${fmtData(new Date().toISOString())}.zip`.replace(/\//g, "-"));
    }
    if (modo !== "imprimir") aviso(`${pdfs.length} DANFE(s) baixado(s).`, "ok");
  } catch (erro) {
    aviso(erro.message, "erro", 0);
  } finally {
    ocupado(false);
    await recarregar();
  }
}

/* ---------- importação e exportação ---------- */

async function importarXml(arquivos) {
  if (!estado.titular) return;
  const notas = [];
  let falhas = 0;
  for (const arquivo of arquivos) {
    try {
      const texto = await arquivo.text();
      if (/<!DOCTYPE|<!ENTITY/i.test(texto)) throw new Error("XML não permitido");
      const fato = interpretarDocumento(texto, "importado");
      if (fato.tipo !== "nota") throw new Error("não é NF-e");
      const n = fato.nota;
      if (n.destinatarioDoc === estado.titular.doc) n.origem = "sefaz"; // é contra mim
      notas.push({ ...n, ...dadosDaChave(n.chave), numero: n.numero || dadosDaChave(n.chave).numero });
    } catch {
      falhas += 1;
    }
  }
  await banco.salvarNotas(estado.titular.doc, notas);
  aviso(`${notas.length} XML importado(s)${falhas ? `, ${falhas} ignorado(s)` : ""}.`, falhas ? "info" : "ok");
  await recarregar();
}

function exportarPlanilha() {
  const linhas = [["Emissão", "Emitente", "CNPJ/CPF emitente", "Número", "Série", "Valor", "Situação", "Manifestação", "XML completo", "Chave de acesso"]];
  for (const n of filtradas()) {
    linhas.push([
      fmtData(n.emissao), n.emitenteNome, fmtDoc(n.emitenteDoc), n.numero, n.serie,
      Number(n.valor || 0).toFixed(2).replace(".", ","), n.situacao,
      EVENTOS[n.manifestacao]?.nome || "Sem manifestação", n.completa ? "Sim" : "Não", `'${n.chave}`,
    ]);
  }
  const csv = linhas.map((l) => l.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
  baixarBlob(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }), "notas-fiscais.csv");
}

/* ---------- lista ---------- */

async function recarregar() {
  if (!estado.titular) return;
  estado.notas = await banco.listarNotas(estado.titular.doc);
  const existentes = new Set(estado.notas.map((n) => n.chave));
  for (const c of [...estado.selecionadas]) if (!existentes.has(c)) estado.selecionadas.delete(c);
  renderizar();
}

function filtradas() {
  const f = estado.filtros;
  const semAcento = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const texto = semAcento(f.texto.trim());
  const digitos = texto.replace(/\D/g, "");
  const lista = estado.notas.filter((n) => {
    if (estado.aba !== "todas" && papelDa(n) !== estado.aba) return false;
    const dia = soData(n.emissao);
    if (f.de && dia < f.de) return false;
    if (f.ate && dia > f.ate) return false;
    if (f.manifestacao === "sem" && n.manifestacao) return false;
    if (f.manifestacao === "cancelada" && n.situacao !== "cancelada") return false;
    if (/^\d+$/.test(f.manifestacao) && String(n.manifestacao) !== f.manifestacao) return false;
    const numero = f.numero.replace(/\D/g, "");
    if (numero && String(Number(n.numero || 0)) !== String(Number(numero))) return false;
    if (texto) {
      const alvo = semAcento(`${n.emitenteNome} ${n.numero}`);
      const alvoNum = `${n.emitenteDoc}${n.chave}`;
      const palavras = texto.split(/\s+/).filter(Boolean);
      const porNome = palavras.every((p) => alvo.includes(p));
      if (!porNome && !(digitos.length >= 3 && alvoNum.includes(digitos))) return false;
    }
    return true;
  });
  const { campo, desc } = estado.ordem;
  lista.sort((a, b) => {
    const va = campo === "valor" ? Number(a.valor) : String(a[campo] || "");
    const vb = campo === "valor" ? Number(b.valor) : String(b[campo] || "");
    return (va > vb ? 1 : va < vb ? -1 : 0) * (desc ? -1 : 1);
  });
  return lista;
}

const ROTULO_SITUACAO = { autorizada: "Autorizada", cancelada: "Cancelada", denegada: "Denegada" };

function seloManifestacao(n) {
  if (!n.manifestacao) return '<span class="selo selo-pendente">Sem manifestação</span>';
  const cls = { 210210: "selo-ciencia", 210200: "selo-ok", 210220: "selo-ruim", 210240: "selo-ruim" }[n.manifestacao];
  return `<span class="selo ${cls}">${esc(EVENTOS[n.manifestacao].nome)}</span>`;
}

const ROTULO_TIPO = { contra: "Emitidas contra mim", outras: "Outras em que apareço", importada: "Importadas", todas: "Todas" };

function renderizar() {
  const contagem = { contra: 0, outras: 0, importada: 0, todas: 0 };
  if (estado.titular) for (const n of estado.notas) contagem[papelDa(n)] += 1;
  contagem.todas = estado.titular ? estado.notas.length : 0;
  for (const op of $("#filtro-tipo").options) op.textContent = `${ROTULO_TIPO[op.value]} (${contagem[op.value]})`;
  $("#filtro-tipo").value = estado.aba;
  if (!estado.titular) {
    for (const id of ["kpi-qtd", "kpi-pendentes"]) $(`#${id}`).textContent = "0";
    $("#kpi-valor").textContent = moeda.format(0);
    $("#kpi-xml").textContent = "0";
    $("#barra-selecao").hidden = true;
    $(".mf-tabela-wrap").hidden = true;
    $("#lista-vazia").hidden = false;
    $("#lista-vazia").innerHTML = "Abra o seu certificado acima para buscar as notas, ou veja a demonstração.";
    return;
  }

  const lista = filtradas();
  const ativas = lista.filter((n) => n.situacao !== "cancelada");
  $("#kpi-qtd").textContent = lista.length.toLocaleString("pt-BR");
  $("#kpi-valor").textContent = moeda.format(ativas.reduce((s, n) => s + Number(n.valor || 0), 0));
  $("#kpi-pendentes").textContent = lista.filter((n) => !n.manifestacao && n.situacao !== "cancelada").length;
  $("#kpi-xml").textContent = `${lista.filter((n) => n.completa).length} de ${lista.length}`;

  const corpo = $("#tabela-corpo");
  $("#lista-vazia").hidden = lista.length > 0;
  $(".mf-tabela-wrap").hidden = !lista.length;
  if (!lista.length) {
    corpo.innerHTML = "";
    $("#lista-vazia").innerHTML = estado.notas.length
      ? "Nenhuma nota encontrada com estes filtros."
      : "Nenhuma nota ainda. Clique em <b>Buscar na SEFAZ</b> ou importe XMLs.";
  } else {
    corpo.innerHTML = lista.map((n) => `
      <tr data-chave="${esc(n.chave)}" class="${n.situacao === "cancelada" ? "is-cancelada" : ""}">
        <td class="col-check"><input type="checkbox" aria-label="Selecionar nota ${esc(n.numero)}" ${estado.selecionadas.has(n.chave) ? "checked" : ""}></td>
        <td data-label="Emissão">${fmtData(n.emissao)}</td>
        <td data-label="Emitente" class="col-emitente"><strong>${esc(n.emitenteNome || "—")}</strong><small>${fmtDoc(n.emitenteDoc)}</small></td>
        <td data-label="Número">${esc(n.numero || "—")}<small>Série ${esc(n.serie || "—")}</small></td>
        <td data-label="Valor" class="col-valor">${moeda.format(Number(n.valor || 0))}</td>
        <td data-label="Situação">
          <span class="selo ${n.situacao === "autorizada" ? "selo-neutro" : "selo-ruim"}">${ROTULO_SITUACAO[n.situacao] || esc(n.situacao)}</span>
          ${seloManifestacao(n)}
          ${n.completa ? '<span class="selo selo-xml" title="XML completo guardado">XML</span>' : ""}
        </td>
        <td class="col-acoes">
          <button type="button" class="icone" data-acao="xml" title="Baixar XML" aria-label="Baixar XML">XML</button>
          <button type="button" class="icone" data-acao="danfe" title="Baixar DANFE (PDF)" aria-label="Baixar DANFE em PDF">PDF</button>
          <button type="button" class="icone" data-acao="imprimir" title="Imprimir DANFE" aria-label="Imprimir DANFE"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg></button>
          <button type="button" class="icone" data-acao="copiar" title="Copiar chave de acesso" aria-label="Copiar chave de acesso">⧉</button>
        </td>
      </tr>`).join("");
  }

  const visiveis = lista.map((n) => n.chave);
  const marcadas = visiveis.filter((c) => estado.selecionadas.has(c)).length;
  const todas = $("#marcar-todas");
  todas.checked = visiveis.length > 0 && marcadas === visiveis.length;
  todas.indeterminate = marcadas > 0 && marcadas < visiveis.length;
  const total = estado.selecionadas.size;
  $("#barra-selecao").hidden = total === 0;
  $("#selecao-qtd").textContent = `${total} nota${total === 1 ? "" : "s"} selecionada${total === 1 ? "" : "s"}`;
  $$("[data-so-a1]").forEach((b) => {
    b.dataset.bloqueado = estado.titular.modo === "a3" ? "1" : "0";
    b.disabled = estado.ocupado || estado.titular.modo === "a3";
    b.title = estado.titular.modo === "a3" ? "Com token A3 a manifestação precisa ser feita no seu sistema." : "";
  });
  $$("th[data-ordem]").forEach((th) => {
    th.setAttribute("aria-sort", th.dataset.ordem === estado.ordem.campo ? (estado.ordem.desc ? "descending" : "ascending") : "none");
  });
}

async function atualizarBusca() {
  const t = estado.titular;
  if (!t) return;
  const botao = $("#buscar");
  const status = $("#status-extensao");
  if (t.modo === "demo") {
    status.className = "status status-ok";
    status.textContent = "Modo demonstração: dados fictícios, nada é enviado à SEFAZ.";
    botao.dataset.bloqueado = "0";
    botao.disabled = estado.ocupado;
  } else {
    estado.extensao = await detectarExtensao();
    status.className = `status ${estado.extensao ? "status-ok" : "status-alerta"}`;
    status.innerHTML = estado.extensao
      ? `Extensão conectada (versão ${esc(estado.extensao)}). Na primeira busca o Chrome abre a janela para escolher o certificado: escolha o da empresa.${t.modo === "a1" ? " O A1 precisa estar instalado no Windows (dois cliques no .pfx)." : ""}`
      : 'A busca na SEFAZ usa a extensão <a href="/extensao-nfse/">NFS-e em Lote</a> (versão 1.5.0 ou mais nova). Instale ou atualize para liberar. Enquanto isso, importe XMLs ou veja a demonstração.';
    botao.dataset.bloqueado = estado.extensao ? "0" : "1";
    botao.disabled = estado.ocupado || !estado.extensao;
  }
  const est = await banco.lerEstado(t.doc);
  const ultima = est.ultimaBusca
    ? `Última busca: ${new Date(est.ultimaBusca).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}.`
    : "Ainda não buscou nesta máquina.";
  const ate = t.modo === "demo" ? 0 : Math.max(est.bloqueadoAte || 0, est.bloqueioSefazAte || 0);
  const esperando = ate > Date.now();
  $("#ultima-busca").textContent = esperando ? `${ultima} Próxima busca liberada às ${hora(ate)}.` : ultima;
  if (esperando) {
    botao.dataset.bloqueado = "1";
    botao.disabled = true;
    botao.title = `A SEFAZ só aceita nova busca às ${hora(ate)}.`;
    clearTimeout(atualizarBusca.timer);
    atualizarBusca.timer = setTimeout(atualizarBusca, Math.min(ate - Date.now() + 1000, 2 ** 31 - 1));
  } else {
    botao.title = "";
  }
}

/* ---------- diálogo de manifestação ---------- */

function abrirDialogoManifestacao() {
  const notas = selecionadasOuAviso();
  if (!notas.length) return;
  const dialogo = $("#dialogo-manifestar");
  $("#dialogo-qtd").textContent = `${notas.length} nota(s) selecionada(s)`;
  $("#dialogo-justificativa").value = "";
  $("#campo-justificativa").hidden = true;
  $$('input[name="tpEvento"]', dialogo).forEach((r) => { r.checked = r.value === "210210"; });
  dialogo.hidden = false;
  dialogo.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

async function confirmarManifestacao(evento) {
  evento.preventDefault();
  const dialogo = $("#dialogo-manifestar");
  const tp = Number($('input[name="tpEvento"]:checked', dialogo)?.value);
  const just = $("#dialogo-justificativa").value;
  if (EVENTOS[tp]?.justificativa && just.trim().length < 15) {
    return aviso("Escreva uma justificativa com pelo menos 15 caracteres.", "erro");
  }
  dialogo.hidden = true;
  const notas = estado.notas.filter((n) => estado.selecionadas.has(n.chave));
  ocupado(true, "Registrando manifestação…");
  try {
    const ok = await manifestar(notas, tp, just);
    aviso(`${EVENTOS[tp].nome} registrada em ${ok.length} nota(s).`, "ok");
  } catch (erro) {
    aviso(erro.message, "erro", 0);
  } finally {
    ocupado(false);
    await recarregar();
  }
}

/* ---------- eventos da página ---------- */

function ligar() {
  $("#cert-form").addEventListener("submit", abrirCertificadoA1);
  $("#a3-form").addEventListener("submit", usarA3);
  $$('input[name="tipo-cert"]').forEach((r) => r.addEventListener("change", () => {
    const tipo = $('input[name="tipo-cert"]:checked').value;
    $("#bloco-a1").hidden = tipo !== "a1";
    $("#bloco-a3").hidden = tipo !== "a3";
  }));
  $("#cert-arquivo").addEventListener("change", (e) => {
    $("#cert-arquivo-nome").textContent = e.target.files?.[0]?.name || "Nenhum arquivo escolhido";
  });
  $("#ver-demo").addEventListener("click", () => usarTitular({ modo: "demo", doc: CNPJ_DEMO, nome: "Empresa Demonstração Ltda" }));
  $("#trocar-cert").addEventListener("click", esquecerCertificado);

  const uf = $("#uf");
  uf.innerHTML = Object.keys(UFS).sort().map((s) => `<option ${s === estado.uf ? "selected" : ""}>${s}</option>`).join("");
  uf.addEventListener("change", () => {
    estado.uf = uf.value;
    localStorage.setItem("manifesto.uf", uf.value);
  });

  $("#buscar").addEventListener("click", buscarNotasNovas);
  $("#importar").addEventListener("change", async (e) => {
    await importarXml([...(e.target.files || [])]);
    e.target.value = "";
  });
  $("#exportar").addEventListener("click", exportarPlanilha);
  $("#apagar").addEventListener("click", async () => {
    const botao = $("#apagar");
    if (botao.dataset.confirmar !== "1") {
      botao.dataset.confirmar = "1";
      botao.textContent = "Clique de novo para apagar";
      setTimeout(() => { botao.dataset.confirmar = ""; botao.textContent = "Apagar dados deste navegador"; }, 4000);
      return;
    }
    await banco.apagarTudo(estado.titular.doc);
    botao.dataset.confirmar = "";
    botao.textContent = "Apagar dados deste navegador";
    aviso("Histórico apagado deste navegador.", "ok");
    await recarregar();
    atualizarBusca();
  });

  $("#filtro-tipo").addEventListener("change", (e) => { estado.aba = e.target.value; renderizar(); });
  $("#form-filtros").addEventListener("submit", (e) => { e.preventDefault(); renderizar(); });
  $("#filtro-numero").addEventListener("input", (e) => { estado.filtros.numero = e.target.value; renderizar(); });
  $("#filtro-texto").addEventListener("input", (e) => { estado.filtros.texto = e.target.value; renderizar(); });
  $("#filtro-de").addEventListener("change", (e) => { estado.filtros.de = e.target.value; renderizar(); });
  $("#filtro-ate").addEventListener("change", (e) => { estado.filtros.ate = e.target.value; renderizar(); });
  $("#filtro-manifestacao").addEventListener("change", (e) => { estado.filtros.manifestacao = e.target.value; renderizar(); });
  $$("[data-periodo]").forEach((b) => b.addEventListener("click", () => {
    const p = b.dataset.periodo;
    const hoje = new Date();
    const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const faixas = {
      tudo: ["", ""],
      hoje: [iso(hoje), iso(hoje)],
      mes: [iso(new Date(hoje.getFullYear(), hoje.getMonth(), 1)), iso(new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0))],
      anterior: [iso(new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1)), iso(new Date(hoje.getFullYear(), hoje.getMonth(), 0))],
    };
    $("#periodo-personalizado").hidden = p !== "personalizado";
    if (p !== "personalizado") [estado.filtros.de, estado.filtros.ate] = faixas[p];
    $("#filtro-de").value = estado.filtros.de;
    $("#filtro-ate").value = estado.filtros.ate;
    $$("[data-periodo]").forEach((x) => x.classList.toggle("is-on", x === b));
    renderizar();
  }));

  $$("th[data-ordem]").forEach((th) => th.addEventListener("click", () => {
    const campo = th.dataset.ordem;
    estado.ordem = { campo, desc: estado.ordem.campo === campo ? !estado.ordem.desc : campo !== "emitenteNome" };
    renderizar();
  }));

  $("#marcar-todas").addEventListener("change", (e) => {
    for (const n of filtradas()) {
      if (e.target.checked) estado.selecionadas.add(n.chave);
      else estado.selecionadas.delete(n.chave);
    }
    renderizar();
  });

  $("#tabela-corpo").addEventListener("click", async (e) => {
    const linha = e.target.closest("tr[data-chave]");
    if (!linha) return;
    const chave = linha.dataset.chave;
    const nota = estado.notas.find((n) => n.chave === chave);
    const acao = e.target.closest("[data-acao]")?.dataset.acao;
    if (estado.ocupado && acao && acao !== "copiar") return;
    if (acao === "xml") return baixarXml([nota]);
    if (acao === "danfe") return baixarDanfe([nota]);
    if (acao === "imprimir") return baixarDanfe([nota], "imprimir");
    if (acao === "copiar") {
      await navigator.clipboard?.writeText(chave).catch(() => {});
      return aviso("Chave de acesso copiada.", "ok", 2500);
    }
    if (e.target.matches('input[type="checkbox"]')) {
      if (e.target.checked) estado.selecionadas.add(chave);
      else estado.selecionadas.delete(chave);
      renderizar();
    }
  });

  $("#acao-xml").addEventListener("click", () => baixarXml());
  $("#acao-danfe").addEventListener("click", () => baixarDanfe());
  $("#acao-imprimir").addEventListener("click", () => baixarDanfe(undefined, "imprimir"));
  $("#acao-manifestar").addEventListener("click", abrirDialogoManifestacao);
  $("#acao-limpar").addEventListener("click", () => { estado.selecionadas.clear(); renderizar(); });
  $("#dialogo-form").addEventListener("submit", confirmarManifestacao);
  $("#dialogo-cancelar").addEventListener("click", () => { $("#dialogo-manifestar").hidden = true; });
  $$('input[name="tpEvento"]').forEach((r) => r.addEventListener("change", () => {
    $("#campo-justificativa").hidden = $('input[name="tpEvento"]:checked').value !== "210240";
  }));

  // Ajuda para quem só quer ver as URLs oficiais usadas.
  $("#enderecos-sefaz").textContent = [SERVICOS.dist.url[1], SERVICOS.evento.url[1]].join("\n");
}

ligar();
mostrarTitular();
renderizar();
