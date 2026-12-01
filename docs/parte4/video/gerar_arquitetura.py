"""Generates arquitetura-final.html: hand-laid SVG of the final Pluvia architecture."""

from pathlib import Path

W, H = 1600, 900
COLS = ["Território", "Monitoramento", "Risco", "Análise", "Operações", "Equipes", "Frota", "Notificações"]
X = [130 + i * 191 for i in range(len(COLS))]
SVC_Y, SVC_H, SVC_W = 420, 66, 168
DB_Y = 535
BUS_MQ = 680

COR = {
    "marca": "#0e2a4f", "clara": "#1f5fae", "suave": "#eaf1fa", "tinta": "#0f1b2d", "cinza": "#5b6b80",
    "linha": "#c9d3e0", "saga": "#e5782a", "cqrs": "#2e9e6a", "ia": "#7a4fc4", "mobile": "#0f8a8a",
}
SUB = {
    "Território": "regiões · contornos",
    "Monitoramento": "chuva · previsão",
    "Risco": "sinalizações · panorama",
    "Análise": "FastAPI · LangChain",
    "Operações": "orquestrador da SAGA",
    "Equipes": "reservas por turno",
    "Frota": "veículos · equipamentos",
    "Notificações": "alertas internos",
}
TAG = {"Risco": ("CQRS", "cqrs"), "Análise": ("RAG · LLM", "ia"), "Operações": ("SAGA", "saga"),
       "Equipes": ("SAGA", "saga"), "Frota": ("SAGA", "saga")}
DBS = {
    "Território": [("PostGIS", "")], "Monitoramento": [("TimescaleDB", "")],
    "Risco": [("escrita", "+ outbox"), ("leitura", "panorama")], "Análise": [("pgvector", ""), ("Ollama", "qwen2.5:3b")],
    "Operações": [("Postgres", "+ outbox")], "Equipes": [("Postgres", "")], "Frota": [("Postgres", "")],
    "Notificações": [("Postgres", "")],
}
EVENTOS = {"Monitoramento", "Risco", "Operações", "Equipes", "Frota", "Notificações"}
WEB = {"Território", "Monitoramento", "Risco", "Análise", "Operações", "Equipes", "Frota"}
MOBILE = {"Território", "Risco", "Análise", "Operações"}
TOOLS = {"Território", "Monitoramento", "Risco"}

out: list[str] = []


def box(x, y, w, h, titulo, sub="", fill="#fff", stroke=COR["linha"], cor_t=COR["marca"], cor_s=COR["cinza"], sw=1.5):
    out.append(f'<rect x="{x - w / 2}" y="{y}" width="{w}" height="{h}" rx="10" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>')
    ty = y + h / 2 + (-4 if sub else 6)
    out.append(f'<text x="{x}" y="{ty}" text-anchor="middle" class="t" fill="{cor_t}">{titulo}</text>')
    if sub:
        out.append(f'<text x="{x}" y="{ty + 18}" text-anchor="middle" class="s" fill="{cor_s}">{sub}</text>')


def cilindro(x, y, w, titulo, sub=""):
    h, ry = 58, 7
    out.append(f'<path d="M{x - w / 2},{y + ry} v{h - 2 * ry} a{w / 2},{ry} 0 0 0 {w},0 v{-(h - 2 * ry)}" '
               f'fill="{COR["suave"]}" stroke="#a9bcd6" stroke-width="1.3"/>')
    out.append(f'<ellipse cx="{x}" cy="{y + ry}" rx="{w / 2}" ry="{ry}" fill="#f7faff" stroke="#a9bcd6" stroke-width="1.3"/>')
    out.append(f'<text x="{x}" y="{y + 33}" text-anchor="middle" class="d">{titulo}</text>')
    if sub:
        out.append(f'<text x="{x}" y="{y + 48}" text-anchor="middle" class="ds">{sub}</text>')


def linha(d, cor, tracejada=False, seta=True, w=2):
    dash = ' stroke-dasharray="6 5"' if tracejada else ""
    m = f' marker-end="url(#s-{cor.strip("#")})"' if seta else ""
    out.append(f'<path d="{d}" fill="none" stroke="{cor}" stroke-width="{w}"{dash}{m}/>')


def rotulo(x, y, texto, cor):
    largura = len(texto) * 6.6 + 16
    out.append(f'<rect x="{x - largura / 2}" y="{y - 12}" width="{largura}" height="20" rx="10" fill="#fff" stroke="{cor}"/>')
    out.append(f'<text x="{x}" y="{y + 2}" text-anchor="middle" class="r" fill="{cor}">{texto}</text>')


# borda e clientes
KONG_X, WEBC_X, MOBC_X, BFFW_X, BFFM_X, KC_X = 700, 1000, 400, 1000, 400, 1180
box(WEBC_X, 60, 210, 54, "Painel Web", "React · gestor e técnico", stroke=COR["clara"], sw=2)
box(MOBC_X, 60, 210, 54, "App Mobile", "comunidade + agente de campo", stroke=COR["mobile"], sw=2)
box(KONG_X, 150, 250, 56, "Kong · API Gateway", "rotas · JWT · rate limit · CORS", fill=COR["marca"], stroke=COR["marca"], cor_t="#fff", cor_s="#bcd0ea")
box(KC_X, 150, 200, 56, "Keycloak", "OIDC · emite o JWT", fill=COR["suave"], stroke=COR["clara"])
box(BFFW_X, 245, 200, 54, "BFF Web", "dados técnicos completos", fill=COR["marca"], stroke=COR["marca"], cor_t="#fff", cor_s="#bcd0ea")
box(BFFM_X, 245, 200, 54, "BFF Mobile", "resumo, IA e ações da equipe", fill=COR["marca"], stroke=COR["marca"], cor_t="#fff", cor_s="#bcd0ea")

linha(f"M{WEBC_X},114 V132 H{KONG_X + 40} V146", COR["clara"])
linha(f"M{MOBC_X},114 V132 H{KONG_X - 40} V146", COR["mobile"])
linha(f"M{KONG_X + 125},178 H{KC_X - 104}", COR["cinza"], tracejada=True)
linha(f"M{KONG_X + 40},206 V226 H{BFFW_X} V241", COR["clara"])
linha(f"M{KONG_X - 40},206 V226 H{BFFM_X} V241", COR["mobile"])
rotulo(KONG_X + 255, 120, "/web/v1", COR["clara"])
rotulo(KONG_X - 255, 120, "/mobile/v1", COR["mobile"])

# barramentos REST e tools
BUS_W, BUS_M, BUS_T = 330, 350, 384
web_x = [X[i] + 10 for i, n in enumerate(COLS) if n in WEB]
linha(f"M{BFFW_X},299 V{BUS_W}", COR["clara"], seta=False)
linha(f"M{min(web_x)},{BUS_W} H{max(web_x)}", COR["clara"], seta=False)
for i, n in enumerate(COLS):
    if n in WEB:
        linha(f"M{X[i] + 10},{BUS_W} V{SVC_Y - 4}", COR["clara"])
mob_x = [X[i] + 40 for i, n in enumerate(COLS) if n in MOBILE]
linha(f"M{BFFM_X},299 V{BUS_M}", COR["mobile"], seta=False)
linha(f"M{min(mob_x)},{BUS_M} H{max(max(mob_x), BFFM_X)}", COR["mobile"], seta=False)
for i, n in enumerate(COLS):
    if n in MOBILE:
        linha(f"M{X[i] + 40},{BUS_M} V{SVC_Y - 4}", COR["mobile"])
ana = X[COLS.index("Análise")]
tool_x = [X[i] - 40 for i, n in enumerate(COLS) if n in TOOLS]
linha(f"M{ana - 40},{SVC_Y} V{BUS_T} H{min(tool_x)}", COR["ia"], tracejada=True, seta=False)
for i, n in enumerate(COLS):
    if n in TOOLS:
        linha(f"M{X[i] - 40},{BUS_T} V{SVC_Y - 4}", COR["ia"], tracejada=True)
rotulo(1330, BUS_W, "REST · BFF Web", COR["clara"])
rotulo(245, BUS_M - 14, "REST · BFF Mobile", COR["mobile"])
rotulo(560, BUS_T, "tools do LangChain (HTTP)", COR["ia"])

# serviços e bancos
out.append(f'<rect x="30" y="{SVC_Y - 22}" width="1540" height="{DB_Y + 78 - SVC_Y + 22}" rx="14" fill="none" stroke="{COR["linha"]}" stroke-dasharray="4 4"/>')
out.append(f'<text x="200" y="{DB_Y + 72}" class="cam">MICROSSERVIÇOS · UM BANCO POR SERVIÇO</text>')
for i, n in enumerate(COLS):
    tag = TAG.get(n)
    cor = COR[tag[1]] if tag else COR["linha"]
    box(X[i], SVC_Y, SVC_W, SVC_H, n, SUB[n], stroke=cor, sw=2.4 if tag else 1.5)
    if tag:
        tw = len(tag[0]) * 7 + 16
        out.append(f'<rect x="{X[i] + SVC_W / 2 - tw - 6}" y="{SVC_Y - 10}" width="{tw}" height="20" rx="10" fill="{cor}"/>')
        out.append(f'<text x="{X[i] + SVC_W / 2 - tw / 2 - 6}" y="{SVC_Y + 4}" text-anchor="middle" class="tag">{tag[0]}</text>')
    bancos = DBS[n]
    if len(bancos) == 1:
        linha(f"M{X[i]},{SVC_Y + SVC_H} V{DB_Y}", COR["cinza"], seta=False, w=1.3)
        cilindro(X[i], DB_Y, 118, *bancos[0])
    else:
        for k, b in enumerate(bancos):
            bx = X[i] - 40 + k * 80
            linha(f"M{bx},{SVC_Y + SVC_H} V{DB_Y}", COR["cinza"], seta=False, w=1.3)
            cilindro(bx, DB_Y, 74, *b)

# RabbitMQ e eventos
out.append(f'<rect x="40" y="{BUS_MQ}" width="1300" height="52" rx="10" fill="{COR["marca"]}"/>')
out.append(f'<text x="690" y="{BUS_MQ + 23}" text-anchor="middle" class="t" fill="#fff">RabbitMQ</text>')
out.append(f'<text x="690" y="{BUS_MQ + 41}" text-anchor="middle" class="s" fill="#bcd0ea">exchanges pluvia.eventos · pluvia.comandos · outbox publica, consumidores idempotentes</text>')
for i, n in enumerate(COLS):
    if n in EVENTOS:
        ex = X[i] - 74 if len(DBS[n]) == 1 else X[i] - 80
        linha(f"M{ex},{SVC_Y + SVC_H} V{BUS_MQ - 4}", COR["saga"] if TAG.get(n, ("", ""))[1] == "saga" else COR["cinza"], tracejada=True)
        linha(f"M{ex + 8},{BUS_MQ} V{SVC_Y + SVC_H + 4}", COR["saga"] if TAG.get(n, ("", ""))[1] == "saga" else COR["cinza"], tracejada=True)
box(1465, BUS_MQ - 2, 190, 56, "Sensores", "simulador MQTT", fill=COR["suave"], stroke=COR["clara"])
linha(f"M1370,{BUS_MQ + 26} H1344", COR["clara"])
rotulo(1355, BUS_MQ - 14, "MQTT", COR["clara"])

# legenda dos padrões
LEG_Y = 770
notas = [
    ("SAGA orquestrada", COR["saga"], "Operações → Equipes → Frota por comandos; se a Frota recusa, LiberarEquipe e a ação fica REJEITADA."),
    ("CQRS", COR["cqrs"], "Risco grava sinalização no banco de escrita + outbox; o projetor atualiza o panorama no banco de leitura."),
    ("IA", COR["ia"], "RAG em pgvector + tools que leem Território, Risco e Monitoramento; circuit breaker, retry, cache e fallback."),
]
for k, (titulo, cor, texto) in enumerate(notas):
    nx = 40 + k * 515
    out.append(f'<rect x="{nx}" y="{LEG_Y}" width="500" height="92" rx="12" fill="#fff" stroke="{COR["linha"]}"/>')
    out.append(f'<rect x="{nx}" y="{LEG_Y}" width="6" height="92" rx="3" fill="{cor}"/>')
    out.append(f'<text x="{nx + 20}" y="{LEG_Y + 28}" class="t" fill="{cor}">{titulo}</text>')
    palavras, linhas_txt, atual = texto.split(), [], ""
    for p in palavras:
        if len(atual) + len(p) > 66:
            linhas_txt.append(atual)
            atual = p
        else:
            atual = f"{atual} {p}".strip()
    linhas_txt.append(atual)
    for j, l in enumerate(linhas_txt):
        out.append(f'<text x="{nx + 20}" y="{LEG_Y + 52 + j * 18}" class="s" fill="{COR["tinta"]}">{l}</text>')

marcadores = "".join(
    f'<marker id="s-{c.strip("#")}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
    f'<path d="M0,0 L10,5 L0,10 z" fill="{c}"/></marker>'
    for c in {COR["clara"], COR["mobile"], COR["cinza"], COR["ia"], COR["saga"]}
)
svg = f"""<svg viewBox="0 0 {W} {H}" xmlns="http://www.w3.org/2000/svg">
<defs>{marcadores}</defs>
<style>
 .t {{ font: 600 15px 'IBM Plex Sans','Segoe UI',sans-serif; }}
 .s {{ font: 400 12px 'IBM Plex Sans','Segoe UI',sans-serif; }}
 .d {{ font: 600 12.5px 'IBM Plex Sans','Segoe UI',sans-serif; fill: {COR["marca"]}; }}
 .ds {{ font: 400 10.5px 'IBM Plex Sans','Segoe UI',sans-serif; fill: {COR["cinza"]}; }}
 .r {{ font: 600 11.5px 'IBM Plex Sans','Segoe UI',sans-serif; }}
 .tag {{ font: 700 11px 'IBM Plex Sans','Segoe UI',sans-serif; fill: #fff; }}
 .cam {{ font: 700 11px 'IBM Plex Sans','Segoe UI',sans-serif; fill: {COR["cinza"]}; letter-spacing: 1px; }}
</style>
<text x="40" y="44" style="font:700 30px 'IBM Plex Sans','Segoe UI',sans-serif" fill="{COR["marca"]}">Pluvia</text>
<text x="150" y="44" style="font:500 17px 'IBM Plex Sans','Segoe UI',sans-serif" fill="{COR["cinza"]}">arquitetura final · Parte 4</text>
{chr(10).join(out)}
</svg>"""

html = f"""<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Pluvia · Arquitetura final</title>
<style>html,body{{margin:0;height:100%;background:#f3f5f8}}body{{display:flex;align-items:center;justify-content:center}}
svg{{width:100vw;height:100vh}}</style></head>
<body>{svg}</body></html>"""
Path(__file__).with_name("arquitetura-final.html").write_text(html, encoding="utf-8")
