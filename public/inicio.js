'use strict';
/* Inicio da interface: registra o app (PWA), busca os dados no servidor e carrega app.js.
   Sem sessao, mostra o login. Sem internet, o service worker entrega a ultima copia dos dados. */
{
  const tela = document.getElementById('tela');
  const aviso = (html) => { tela.innerHTML = `<div class="cartao"><div class="vazio">${html}</div></div>`; };

  // Instalar como app: Android e computador pelo evento do navegador; iPhone pelo menu Compartilhar.
  let pedidoInstalar = null;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
  const instalado = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  function mostrarInstalar() {
    const b = document.getElementById('instalar');
    if (!b || instalado) return;
    if (pedidoInstalar || ios) b.hidden = false;
  }
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); pedidoInstalar = e; mostrarInstalar(); });
  addEventListener('appinstalled', () => { const b = document.getElementById('instalar'); if (b) b.hidden = true; });
  document.addEventListener('click', async (e) => {
    const alvo = e.target.closest('#instalar');
    if (!alvo) return;
    if (pedidoInstalar) { pedidoInstalar.prompt(); await pedidoInstalar.userChoice; pedidoInstalar = null; alvo.hidden = true; return; }
    const d = document.getElementById('dialogo-ios');
    if (d && d.showModal) d.showModal();
  });
  mostrarInstalar();

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

  function login(msg) {
    document.body.classList.add('sem-sessao');
    tela.innerHTML = `<form class="cartao entrar" id="form-entrar">
      <h2>Entrar</h2>
      <p class="fraco">Digite a senha da interface. O aparelho fica conectado por 6 meses.</p>
      <label for="senha">Senha</label>
      <input id="senha" type="password" autocomplete="current-password" required>
      <p class="erro" id="erro-entrar" role="alert"></p>
      <button class="botao primario" type="submit">Entrar</button>
    </form>`;
    const erro = document.getElementById('erro-entrar');
    if (msg) erro.textContent = msg;
    const campo = document.getElementById('senha');
    campo.focus();
    document.getElementById('form-entrar').addEventListener('submit', async (e) => {
      e.preventDefault();
      erro.textContent = '';
      try {
        const r = await fetch('/api/entrar', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Fin': '1' }, body: JSON.stringify({ senha: campo.value }) });
        const j = await r.json().catch(() => ({}));
        if (r.ok) { location.reload(); return; }
        erro.textContent = j.erro || 'Não deu para entrar.';
        campo.select();
      } catch { erro.textContent = 'Sem conexão com o servidor.'; }
    });
  }

  async function iniciar() {
    let r;
    try { r = await fetch('/api/dados', { headers: { Accept: 'application/json' } }); }
    catch { aviso('Sem conexão e sem cópia guardada neste aparelho. Tente de novo quando tiver internet.'); return; }
    if (r.status === 401) { login(); return; }
    if (!r.ok) { const j = await r.json().catch(() => ({})); aviso('O servidor respondeu com erro: ' + String(j.erro || r.status).replace(/[&<>"]/g, '')); return; }
    window.DADOS = await r.json();
    window.DADOS_OFFLINE = r.headers.get('X-Fin-Offline') === '1';
    const s = document.createElement('script');
    s.src = '/app.js';
    document.body.appendChild(s);
  }
  iniciar();
}
