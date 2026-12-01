// Tabs, community assistant and field-agent area (OIDC Authorization Code + PKCE).
(() => {
  const API = 'http://localhost:8000';
  const OIDC = `${API}/auth/realms/pluvia/protocol/openid-connect`;
  const CLIENTE = 'pluvia-mobile';
  const RETORNO = `${window.location.origin}/`;
  const $ = (id) => document.getElementById(id);

  // ---- tabs ----
  function abrirAba(nome) {
    document.querySelectorAll('.aba').forEach((aba) => { aba.hidden = aba.dataset.aba !== nome; });
    document.querySelectorAll('.aba-botao').forEach((b) => b.classList.toggle('ativa', b.dataset.alvo === nome));
    if (nome === 'agente') mostrarAgente();
  }
  document.querySelectorAll('.aba-botao').forEach((b) => b.addEventListener('click', () => abrirAba(b.dataset.alvo)));

  // ---- assistant ----
  async function perguntar() {
    const pergunta = $('pergunta').value.trim();
    if (pergunta.length < 5) { $('pergunta').focus(); return; }
    $('resposta').hidden = false;
    $('resposta-conteudo').hidden = true;
    $('resposta-erro').hidden = true;
    $('resposta-carregando').hidden = false;
    $('perguntar').disabled = true;
    try {
      const r = await fetch(`${API}/mobile/v1/publico/consultas`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ pergunta }),
      });
      const corpo = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(corpo.detail || corpo.title || 'O assistente não respondeu agora. Tente de novo em instantes.');
      $('resposta-texto').textContent = corpo.resposta;
      $('resposta-reduzida').hidden = !corpo.modoReduzido;
      const fontes = $('resposta-fontes');
      fontes.replaceChildren(...(corpo.fontes || []).map((f) => Object.assign(document.createElement('span'), { className: 'chip chip-fixo', textContent: f })));
      $('resposta-conteudo').hidden = false;
    } catch (erro) {
      $('resposta-erro').textContent = erro.message;
      $('resposta-erro').hidden = false;
    } finally {
      $('resposta-carregando').hidden = true;
      $('perguntar').disabled = false;
    }
  }
  $('perguntar').addEventListener('click', perguntar);
  $('sugestoes').querySelectorAll('.chip').forEach((c) => c.addEventListener('click', () => { $('pergunta').value = c.textContent; perguntar(); }));

  // ---- agent session (PKCE) ----
  const base64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const aleatorio = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
  const sessao = {
    get token() { try { const s = JSON.parse(sessionStorage.getItem('pluvia.agente') || 'null'); return s && s.expira > Date.now() ? s : null; } catch { return null; } },
    salvar(dados) { sessionStorage.setItem('pluvia.agente', JSON.stringify(dados)); },
    limpar() { sessionStorage.removeItem('pluvia.agente'); },
  };

  async function entrar() {
    const verificador = aleatorio();
    const estado = aleatorio();
    const desafio = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador)));
    sessionStorage.setItem('pluvia.pkce', JSON.stringify({ verificador, estado }));
    const url = new URL(`${OIDC}/auth`);
    Object.entries({ client_id: CLIENTE, response_type: 'code', scope: 'openid', redirect_uri: RETORNO, state: estado, code_challenge: desafio, code_challenge_method: 'S256' })
      .forEach(([k, v]) => url.searchParams.set(k, v));
    window.location.assign(url);
  }

  async function concluirLogin() {
    const params = new URLSearchParams(window.location.search);
    if (!params.has('code')) return false;
    window.history.replaceState(null, '', '/');
    const pkce = JSON.parse(sessionStorage.getItem('pluvia.pkce') || 'null');
    sessionStorage.removeItem('pluvia.pkce');
    if (!pkce || pkce.estado !== params.get('state')) { avisarAgente('Não foi possível confirmar o login. Tente entrar de novo.', 'error'); return true; }
    const r = await fetch(`${OIDC}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', client_id: CLIENTE, code: params.get('code'), redirect_uri: RETORNO, code_verifier: pkce.verificador }),
    });
    const corpo = await r.json().catch(() => ({}));
    if (!r.ok) { avisarAgente('O login foi recusado. Tente entrar de novo.', 'error'); return true; }
    const dados = JSON.parse(atob(corpo.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    sessao.salvar({ acesso: corpo.access_token, idToken: corpo.id_token, nome: dados.preferred_username || 'agente', expira: Date.now() + corpo.expires_in * 1000 });
    return true;
  }

  function sair() {
    const s = sessao.token;
    sessao.limpar();
    const url = new URL(`${OIDC}/logout`);
    url.searchParams.set('client_id', CLIENTE);
    url.searchParams.set('post_logout_redirect_uri', RETORNO);
    if (s?.idToken) url.searchParams.set('id_token_hint', s.idToken);
    window.location.assign(url);
  }

  function avisarAgente(texto, tipo = 'info') {
    const m = $('agente-mensagem');
    m.textContent = texto; m.dataset.kind = tipo; m.hidden = !texto;
  }

  async function api(caminho, opcoes = {}) {
    const s = sessao.token;
    if (!s) throw Object.assign(new Error('Sua sessão expirou. Entre de novo.'), { sessao: true });
    const r = await fetch(`${API}${caminho}`, {
      ...opcoes,
      headers: { Accept: 'application/json', Authorization: `Bearer ${s.acesso}`, ...(opcoes.body ? { 'Content-Type': 'application/json' } : {}) },
    });
    const corpo = await r.json().catch(() => ({}));
    if (r.status === 401) { sessao.limpar(); throw Object.assign(new Error('Sua sessão expirou. Entre de novo.'), { sessao: true }); }
    if (!r.ok) throw new Error(corpo.detail || corpo.title || `Falha ao falar com o servidor (HTTP ${r.status}).`);
    return corpo;
  }

  const ESTADOS = { CONFIRMADA: ['Agendada', 'agendada'], EM_EXECUCAO: ['Em execução', 'execucao'], CONCLUIDA: ['Concluída', 'concluida'], CANCELADA: ['Cancelada', 'cancelada'] };

  function cartao(acao) {
    const el = document.createElement('article');
    el.className = 'acao-card';
    el.dataset.acao = acao.id;
    const [rotulo, classe] = ESTADOS[acao.estado] || [acao.estado, ''];
    el.innerHTML = '<div class="acao-topo"><h3></h3><span class="estado"></span></div><p class="acao-quando"></p><p class="acao-resultado" hidden></p><div class="acao-botoes"></div>';
    el.querySelector('h3').textContent = acao.titulo;
    Object.assign(el.querySelector('.estado'), { textContent: rotulo, className: `estado estado-${classe}` });
    el.querySelector('.acao-quando').textContent = acao.quando;
    if (acao.resultado) Object.assign(el.querySelector('.acao-resultado'), { textContent: `Resultado: ${acao.resultado}`, hidden: false });
    const botoes = el.querySelector('.acao-botoes');
    if (acao._links.iniciar) {
      const b = Object.assign(document.createElement('button'), { type: 'button', className: 'botao', textContent: 'Iniciar no local' });
      b.addEventListener('click', () => executar(b, acao._links.iniciar.href));
      botoes.append(b);
    }
    if (acao._links.concluir) {
      const campo = Object.assign(document.createElement('textarea'), { rows: 2, maxLength: 1000, placeholder: 'O que foi feito no local?', className: 'resultado-campo' });
      const b = Object.assign(document.createElement('button'), { type: 'button', className: 'botao', textContent: 'Concluir ação' });
      b.addEventListener('click', () => {
        if (campo.value.trim().length < 10) { campo.focus(); avisarAgente('Conte o que foi feito em pelo menos 10 caracteres.', 'error'); return; }
        executar(b, acao._links.concluir.href, { resultado: campo.value.trim() });
      });
      botoes.append(campo, b);
    }
    return el;
  }

  async function executar(botao, href, corpo) {
    botao.disabled = true;
    avisarAgente('');
    try {
      const acao = await api(href, { method: 'POST', body: corpo ? JSON.stringify(corpo) : undefined });
      document.querySelector(`[data-acao="${acao.id}"]`).replaceWith(cartao(acao));
      avisarAgente(acao.estado === 'CONCLUIDA' ? 'Ação concluída. O gestor já vê o resultado no painel.' : 'Início registrado. Bom trabalho!', 'ok');
    } catch (erro) {
      botao.disabled = false;
      avisarAgente(erro.message, 'error');
      if (erro.sessao) mostrarAgente();
    }
  }

  async function mostrarAgente() {
    const s = sessao.token;
    $('agente-entrar').hidden = Boolean(s);
    $('agente-acoes').hidden = !s;
    $('perfil-texto').textContent = s ? `agente · ${s.nome}` : 'consulta pública';
    if (!s) { $('agente-subtitulo').textContent = 'Entre com o seu usuário de agente para ver e executar as ações.'; return; }
    $('agente-subtitulo').textContent = 'Ações confirmadas para a sua equipe. Registre o início no local e conclua com o resultado.';
    const lista = $('lista-acoes');
    lista.innerHTML = '<div class="loading-state"><span class="spinner" aria-hidden="true"></span><p>Buscando as ações da equipe…</p></div>';
    try {
      const acoes = await api('/mobile/v1/minhas-acoes?periodo=SEMANA');
      lista.replaceChildren(...(acoes.length ? acoes.map(cartao) : [Object.assign(document.createElement('p'), { className: 'helper vazio', textContent: 'Nenhuma ação para a sua equipe nos próximos 7 dias.' })]));
    } catch (erro) {
      lista.replaceChildren();
      avisarAgente(erro.message, 'error');
      if (erro.sessao) mostrarAgente();
    }
  }

  $('entrar').addEventListener('click', entrar);
  $('sair').addEventListener('click', sair);
  concluirLogin().then((voltouDoLogin) => {
    if (voltouDoLogin) abrirAba('agente');
    else $('perfil-texto').textContent = sessao.token ? `agente · ${sessao.token.nome}` : 'consulta pública';
  });
})();
