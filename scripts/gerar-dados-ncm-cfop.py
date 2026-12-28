#!/usr/bin/env python3
"""Gera os JSON compactos da consulta de NCM e CFOP a partir da base aberta ncm-aberto
(https://github.com/wandersoncarvalho09-gif/ncm-aberto, dados sob CC BY 4.0), que espelha:
  - NCM: tabela de nomenclatura do Portal Único Siscomex (Resolução Gecex vigente)
  - CFOP: Tabela de CFOP do Portal Nacional da NF-e (Informe Técnico)
Uso: python3 -I scripts/gerar-dados-ncm-cfop.py <pasta ncm-aberto> <pasta de saída>
"""
import csv, json, os, re, sys

LEVEL_BY_LEN = {2: "c", 4: "p", 5: "s", 6: "s", 7: "i", 8: "n"}


def ler(caminho):
    with open(caminho, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


SUP = str.maketrans("0123456789+-", "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻")
SUB = str.maketrans("0123456789+-", "₀₁₂₃₄₅₆₇₈₉₊₋")


def sem_html(t):
    """A fonte traz <i>, <sup> e <sub>: vira texto puro, com sobrescritos e subscritos em Unicode."""
    t = re.sub(r"<sup>([^<]*)</sup>", lambda m: m.group(1).strip().translate(SUP), t)
    t = re.sub(r"<sub>([^<]*)</sub>", lambda m: m.group(1).strip().translate(SUB), t)
    t = re.sub(r"</?i>", "", t)
    assert "<" not in t and ">" not in t, t
    return t


def limpar_desc(texto):
    t = " ".join(sem_html(texto).split())
    while t.startswith("-"):
        t = t[1:].lstrip()
    return t


def main(origem, saida):
    versao = json.load(open(os.path.join(origem, "dados", "VERSAO.json"), encoding="utf-8"))
    ncm = ler(os.path.join(origem, "dados", "ncm.csv"))
    atos = []
    linhas = []
    codigos = set()
    for r in ncm:
        cod = r["codigo"]
        assert cod.isdigit() and len(cod) in LEVEL_BY_LEN, cod
        assert cod not in codigos, cod
        assert not r["fim_vigencia"], cod
        codigos.add(cod)
        ato = r["ato_legal"]
        if ato not in atos:
            atos.append(ato)
        item = [cod, limpar_desc(r["descricao"])]
        idx = atos.index(ato)
        if idx:
            item.append(idx)
        linhas.append(item)
    # todo código tem pai (exceto capítulo)
    for cod in codigos:
        if len(cod) > 2:
            assert any(cod[:k] in codigos for k in range(len(cod) - 1, 1, -1)), cod
    n8 = sum(1 for c in codigos if len(c) == 8)
    assert n8 == versao["total_ncm_8_digitos"] and len(codigos) == versao["total_registros"]
    meta = {
        "ato": versao["ato"],
        "vigencia": versao["data_ultima_atualizacao_fonte"],
        "importado": versao["importado_em"],
        "fonte": "Portal Único Siscomex, tabela de nomenclatura (via ncm-aberto)",
        "atos": atos,
        "total": len(codigos),
        "total8": n8,
    }
    cfop = ler(os.path.join(origem, "dados", "codigos", "cfop.csv"))
    campos = ["ind_nfe", "ind_comunica", "ind_transp", "ind_devol", "ind_retor", "ind_anula", "ind_remes", "ind_comb", "ind_exc_ibs_cbs"]
    cl = []
    vistos = set()
    for r in cfop:
        c = r["codigo"]
        assert c.isdigit() and len(c) == 4 and c not in vistos, c
        assert not r["fim_vigencia"], c
        vistos.add(c)
        ind = "".join(r[k] for k in campos)
        cl.append([c, " ".join(r["titulo"].split()), " ".join(r["descricao"].split()), ind, r["inicio_vigencia"]])
    metac = {
        "versao": cfop[0]["versao_informe"],
        "importado": cfop[0]["verificado_em"],
        "fonte": "Portal Nacional da NF-e, Tabela de CFOP (via ncm-aberto)",
        "total": len(cl),
        "campos": campos,
    }
    os.makedirs(saida, exist_ok=True)
    for nome, obj in (("ncm.json", {"m": meta, "d": linhas}), ("cfop.json", {"m": metac, "d": cl})):
        with open(os.path.join(saida, nome), "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
            f.write("\n")
        print(nome, os.path.getsize(os.path.join(saida, nome)))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
