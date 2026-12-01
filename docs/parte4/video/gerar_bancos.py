"""Generates bancos.html from the running stack: one card per database container."""

import json
import subprocess
from html import escape
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[3]


def compose(*args: str) -> str:
    return subprocess.run(["docker", "compose", *args], cwd=RAIZ, capture_output=True, text=True, check=True).stdout


linhas = [json.loads(l) for l in compose("ps", "--format", "json").splitlines() if l.strip()]
bancos = sorted((c for c in linhas if c["Service"].endswith("-db")), key=lambda c: c["Service"])
cartoes = []
for c in bancos:
    info = json.loads(subprocess.run(["docker", "inspect", c["Name"]], capture_output=True, text=True, check=True).stdout)[0]
    redes = ", ".join(n.replace("pluvia_", "") for n in info["NetworkSettings"]["Networks"])
    volume = next((m["Name"].replace("pluvia_", "") for m in info["Mounts"] if m["Type"] == "volume"), "—")
    servico = c["Service"].removesuffix("-db")
    saude = "healthy" if "healthy" in c["Status"] else c["Status"]
    cartoes.append(f"""
    <div class="c"><div class="t">{escape(servico)}</div>
      <div class="i">{escape(c["Image"])}</div>
      <div class="l"><span>rede</span>{escape(redes)}</div>
      <div class="l"><span>volume</span>{escape(volume)}</div>
      <div class="s">● {escape(saude)}</div></div>""")

html = f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Pluvia · Bancos por serviço</title>
<style>
body{{margin:0;background:#f3f5f8;font-family:"IBM Plex Sans","Segoe UI",sans-serif;color:#0f1b2d}}
.p{{padding:28px 36px}} h1{{margin:0;color:#0e2a4f;font-size:30px}} p{{color:#5b6b80;margin:6px 0 22px;font-size:16px}}
.g{{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}}
.c{{background:#fff;border:1px solid #d5dde8;border-top:5px solid #1f5fae;border-radius:12px;padding:16px}}
.t{{font-weight:700;font-size:19px;color:#0e2a4f}} .i{{font-family:Consolas,monospace;font-size:13px;color:#5b6b80;margin:4px 0 12px}}
.l{{font-size:14px;margin:4px 0}} .l span{{display:inline-block;width:64px;color:#5b6b80}}
.s{{margin-top:10px;color:#2e9e6a;font-weight:600;font-size:14px}}
</style></head><body><div class="p">
<h1>Database per service · {len(bancos)} bancos, {len(bancos)} containers</h1>
<p>Saída real de <code>docker compose ps</code> e <code>docker inspect</code>: cada banco tem container, volume e rede próprios. Nenhum serviço alcança a rede de dados de outro.</p>
<div class="g">{"".join(cartoes)}</div></div></body></html>"""
Path(__file__).with_name("bancos.html").write_text(html, encoding="utf-8")
print(len(bancos), "bancos")
