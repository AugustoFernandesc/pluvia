#!/usr/bin/env python3
"""Cria os usuários de demonstração no Keycloak, um por papel.

Uso, com o sistema no ar: python scripts/criar-usuarios-demo.py

| Usuário | Papéis |
|---|---|
| gestor | GESTOR |
| tecnico | TECNICO |
| agente | AGENTE, da Equipe Drenagem Centro (claim equipe_id) |

A senha dos três vem de PLUVIA_DEMO_SENHA em infra/keycloak/.env, e o acesso
administrativo de KC_BOOTSTRAP_ADMIN_*, do mesmo arquivo. Nenhuma senha fica no
código. Rodar de novo não duplica nada: a senha e os papéis são reaplicados.
"""

import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
KEYCLOAK = os.environ.get("PLUVIA_KEYCLOAK_URL", "http://localhost:8000/auth")
REALM = "pluvia"
USUARIOS = {"gestor": ["GESTOR"], "tecnico": ["TECNICO"], "agente": ["AGENTE"]}
# Field team of each agent, sent in the token as the `equipe_id` claim (seed of services/equipes).
EQUIPES = {"agente": "8a2b3c40-0000-4000-8000-000000000001"}
APP_MOBILE = "http://localhost:5174"
MAPEADOR_EQUIPE = {
    "name": "equipe-id",
    "protocol": "openid-connect",
    "protocolMapper": "oidc-usermodel-attribute-mapper",
    "config": {
        "user.attribute": "equipe_id",
        "claim.name": "equipe_id",
        "jsonType.label": "String",
        "access.token.claim": "true",
        "id.token.claim": "false",
        "userinfo.token.claim": "false",
    },
}


def preparar_app_mobile(base: str, admin: str) -> None:
    """Allows the mobile app login (redirect and CORS) and the team claim, also on realms imported before."""
    perfil = chamar("GET", f"{base}/users/profile", admin)
    if perfil.get("unmanagedAttributePolicy") != "ADMIN_EDIT":
        perfil["unmanagedAttributePolicy"] = "ADMIN_EDIT"
        chamar("PUT", f"{base}/users/profile", admin, perfil)
    cliente = chamar("GET", f"{base}/clients?clientId=pluvia-mobile", admin)[0]
    if f"{APP_MOBILE}/*" not in cliente.get("redirectUris", []):
        cliente["redirectUris"] = [*cliente.get("redirectUris", []), f"{APP_MOBILE}/*"]
        cliente["webOrigins"] = [*cliente.get("webOrigins", []), APP_MOBILE]
        cliente["attributes"] = {**cliente.get("attributes", {}), "post.logout.redirect.uris": f"{APP_MOBILE}/*"}
        chamar("PUT", f"{base}/clients/{cliente['id']}", admin, cliente)
    mapeadores = chamar("GET", f"{base}/clients/{cliente['id']}/protocol-mappers/models", admin)
    if not any(m["name"] == MAPEADOR_EQUIPE["name"] for m in mapeadores):
        chamar("POST", f"{base}/clients/{cliente['id']}/protocol-mappers/models", admin, MAPEADOR_EQUIPE)


def ler_env(arquivo: Path) -> dict[str, str]:
    valores = {}
    for linha in arquivo.read_text(encoding="utf-8").splitlines():
        if "=" in linha and not linha.lstrip().startswith("#"):
            chave, valor = linha.split("=", 1)
            valores[chave.strip()] = valor.strip()
    return valores


def chamar(metodo: str, caminho: str, token: str | None = None, corpo=None, formulario=None):
    cabecalhos = {}
    dados = None
    if formulario is not None:
        dados = urllib.parse.urlencode(formulario).encode()
    elif corpo is not None:
        dados = json.dumps(corpo).encode()
        cabecalhos["Content-Type"] = "application/json"
    if token:
        cabecalhos["Authorization"] = f"Bearer {token}"
    requisicao = urllib.request.Request(KEYCLOAK + caminho, dados, cabecalhos, method=metodo)
    for _ in range(3):
        try:
            with urllib.request.urlopen(requisicao, timeout=30) as resposta:
                texto = resposta.read()
                return json.loads(texto) if texto else None
        except urllib.error.HTTPError as erro:
            # O Kong limita /auth a 20 requisições por minuto por IP.
            if erro.code != 429:
                raise
            espera = int(erro.headers.get("Retry-After") or 60)
            print(f"limite do gateway atingido, aguardando {espera} s", file=sys.stderr)
            time.sleep(espera)
    raise RuntimeError("o gateway continuou recusando por limite de requisições")


def main() -> int:
    env = ler_env(RAIZ / "infra" / "keycloak" / ".env")
    senha = env.get("PLUVIA_DEMO_SENHA", "")
    if not senha:
        print("Defina PLUVIA_DEMO_SENHA em infra/keycloak/.env.", file=sys.stderr)
        return 1

    admin = chamar("POST", "/realms/master/protocol/openid-connect/token", formulario={
        "grant_type": "password",
        "client_id": "admin-cli",
        "username": env["KC_BOOTSTRAP_ADMIN_USERNAME"],
        "password": env["KC_BOOTSTRAP_ADMIN_PASSWORD"],
    })["access_token"]
    base = f"/admin/realms/{REALM}"
    papeis_do_realm = {p["name"]: p for p in chamar("GET", f"{base}/roles", admin)}

    preparar_app_mobile(base, admin)
    for usuario, papeis in USUARIOS.items():
        try:
            chamar("POST", f"{base}/users", admin, {
                "username": usuario,
                "enabled": True,
                "emailVerified": True,
                "firstName": usuario.capitalize(),
                "lastName": "Pluvia",
                "email": f"{usuario}@pluvia.test",
            })
        except urllib.error.HTTPError as erro:
            if erro.code != 409:
                raise
        uid = chamar("GET", f"{base}/users?exact=true&username={usuario}", admin)[0]["id"]
        chamar("PUT", f"{base}/users/{uid}/reset-password", admin,
               {"type": "password", "value": senha, "temporary": False})
        chamar("POST", f"{base}/users/{uid}/role-mappings/realm", admin,
               [papeis_do_realm[papel] for papel in papeis])
        if usuario in EQUIPES:
            dados = chamar("GET", f"{base}/users/{uid}", admin)
            dados["attributes"] = {**(dados.get("attributes") or {}), "equipe_id": [EQUIPES[usuario]]}
            chamar("PUT", f"{base}/users/{uid}", admin, dados)
        print(f"{usuario}: {', '.join(papeis)}")
    print("Senha: PLUVIA_DEMO_SENHA de infra/keycloak/.env")
    return 0


if __name__ == "__main__":
    sys.exit(main())
