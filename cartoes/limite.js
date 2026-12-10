/* LIMITE DE TEMPO POR CARTÃO (09/12/2026, pedido do Cruz)
   Cada cartão tem no máximo 45 segundos.
   - Aos 30 s aparece uma contagem regressiva de 15 s no cartão.
   - Ao chegar a 0, o cartão é dado como "Repetir" (mesmo efeito da tecla 1), com ou sem resposta,
     e o próximo cartão abre. Assim ninguém fica travado estudando dentro do cartão.
   - O relógio só derruba o cartão com o cartão na tela e a aba visível: se você sair para ler
     a apostila, o cartão espera; ao voltar, se já passou do limite, ele cai na hora.
   - Botão "Limite 45 s" no topo do cartão liga e desliga (fica salvo neste aparelho). */
(function () {
  'use strict';
  const CHAVE = 'FC_LIMITE_TEMPO_CARTAO';
  const PADRAO = { ativo: true, aviso: 30, limite: 45 };
  const $ = (id) => document.getElementById(id);

  function cfg() {
    try {
      const v = JSON.parse(localStorage.getItem(CHAVE) || 'null');
      return v && typeof v === 'object' ? Object.assign({}, PADRAO, v) : Object.assign({}, PADRAO);
    } catch (e) { return Object.assign({}, PADRAO); }
  }
  function salvar(c) { try { localStorage.setItem(CHAVE, JSON.stringify(c)); } catch (e) { /* ignora */ } }

  function sessao() { try { return (typeof FC_SESSAO !== 'undefined' && FC_SESSAO) ? FC_SESSAO : null; } catch (e) { return null; } }
  function playerNaTela() {
    const pl = $('fcSessaoPlayer');
    if (!pl || pl.classList.contains('hidden') || !pl.getClientRects().length) return false;
    if (pl.parentElement && pl.parentElement.closest('.hidden')) return false;
    return document.visibilityState !== 'hidden';
  }
  function segundosNoCartao(S) { return Math.max(0, (Date.now() - (S.inicioCardTimestamp || Date.now())) / 1000); }

  /* ---------- interface ---------- */
  function estilos() {
    if ($('fcLimiteCss')) return;
    const st = document.createElement('style');
    st.id = 'fcLimiteCss';
    st.textContent = [
      '#fcLimiteContagem{position:absolute;top:-18px;left:50%;transform:translateX(-50%);z-index:30;display:flex;align-items:center;gap:8px;',
      'padding:6px 14px;border-radius:999px;background:#7f1d1d;color:#fff;font-weight:800;font-size:15px;',
      'box-shadow:0 6px 18px rgba(0,0,0,.35);border:1px solid #f87171;pointer-events:none}',
      '#fcLimiteContagem b{font-family:ui-monospace,monospace;font-size:20px;min-width:2ch;text-align:center}',
      '#fcLimiteContagem.urgente{background:#dc2626;animation:fcLimPulsa .6s ease-in-out infinite alternate}',
      '@keyframes fcLimPulsa{from{transform:translateX(-50%) scale(1)}to{transform:translateX(-50%) scale(1.07)}}',
      '#fcLimiteBtn{height:40px;padding:0 12px;border-radius:10px;border:1px solid #475569;background:transparent;color:#cbd5e1;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap}',
      '#fcLimiteBtn.on{border-color:#f59e0b;color:#fcd34d}',
      '#fcLimiteAviso{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:9999;padding:8px 16px;border-radius:10px;',
      'background:#0f172a;color:#fcd34d;border:1px solid #f59e0b;font-weight:700;font-size:13px;box-shadow:0 8px 20px rgba(0,0,0,.35)}'
    ].join('');
    document.head.appendChild(st);
  }

  function contagemEl() {
    let el = $('fcLimiteContagem');
    const shell = $('fcCardShell');
    if (!shell) return null;
    if (!el) {
      el = document.createElement('div');
      el.id = 'fcLimiteContagem';
      el.setAttribute('role', 'timer');
      el.setAttribute('aria-live', 'off');
      el.hidden = true;
      el.innerHTML = '<span>Tempo acabando</span><b>15</b><span>s</span>';
      if (getComputedStyle(shell).position === 'static') shell.style.position = 'relative';
      shell.appendChild(el);
    } else if (el.parentElement !== shell) {
      shell.appendChild(el);
    }
    return el;
  }

  function botao() {
    const tela = $('l2sTela');
    const box = $('fcBoxTempoCartao');
    const existente = $('fcLimiteBtn');
    if (existente) {
      if (tela && existente.nextElementSibling !== tela) tela.parentElement.insertBefore(existente, tela);
      return;
    }
    if (!tela && !box) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'fcLimiteBtn';
    b.addEventListener('click', () => {
      const c = cfg(); c.ativo = !c.ativo; salvar(c); pintarBotao();
      aviso(c.ativo ? `Limite ligado: ${c.limite} s por cartão (contagem a partir de ${c.aviso} s).` : 'Limite de tempo desligado.');
    });
    if (tela) tela.parentElement.insertBefore(b, tela); else box.parentElement.insertBefore(b, box);
    pintarBotao();
  }
  function pintarBotao() {
    const b = $('fcLimiteBtn'); if (!b) return;
    const c = cfg();
    b.textContent = c.ativo ? `⏱ Limite ${c.limite} s` : '⏱ Sem limite';
    b.classList.toggle('on', c.ativo);
    b.title = c.ativo
      ? `Cada cartão tem ${c.limite} s. Aos ${c.aviso} s começa a contagem; no fim, o cartão vai para Repetir. Clique para desligar.`
      : 'Limite de tempo desligado. Clique para ligar.';
    const box = $('fcBoxTempoCartao');
    if (box) box.title = c.ativo
      ? `Tempo neste cartão. A linha enche em ${c.limite} s; aos ${c.aviso} s começa a contagem e, no fim, o cartão vai para Repetir.`
      : 'Tempo neste cartão. A linha enche em 60s (referência); a partir daí o relógio fica vermelho. É só um sinal: não há limite de tempo.';
  }

  let avisoTimer = null;
  function aviso(txt) {
    let el = $('fcLimiteAviso');
    if (!el) { el = document.createElement('div'); el.id = 'fcLimiteAviso'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = txt; el.hidden = false;
    clearTimeout(avisoTimer); avisoTimer = setTimeout(() => { el.hidden = true; }, 2600);
  }

  /* A barrinha "Neste cartão" passa a encher até o limite (45 s), não mais até 60 s. */
  const alertaOriginal = (typeof aplicarAlertaTempoCartaoFC_ === 'function') ? aplicarAlertaTempoCartaoFC_ : null;
  window.aplicarAlertaTempoCartaoFC_ = function (sc) {
    const c = cfg();
    if (!c.ativo) { if (alertaOriginal) alertaOriginal(sc); return; }
    const alerta = sc >= c.aviso;
    const elCard = $('fcTimerCardAtual'); if (elCard) elCard.style.color = alerta ? '#F5222D' : '';
    const fill = $('fcRef60Fill');
    if (fill) { fill.style.width = `${Math.min(100, (sc / c.limite) * 100)}%`; fill.style.backgroundColor = alerta ? '#F5222D' : ''; }
    const box = $('fcBoxTempoCartao'); if (box) box.style.borderColor = alerta ? 'rgba(245, 34, 45, 0.55)' : '';
  };

  /* Referência da barrinha do cabeçalho novo (Este cartão): enche até o limite e fica vermelha no aviso. */
  window.FC_LIMITE_REF = function () {
    const c = cfg();
    return c.ativo ? { ref: c.limite, alerta: c.aviso } : { ref: 60, alerta: 60 };
  };

  /* ---------- relógio ---------- */
  let disparadoPara = null; /* chave do cartão já derrubado, para não disparar duas vezes */
  function tique() {
    const el = contagemEl();
    botao();
    const c = cfg();
    const S = sessao();
    const card = S && S.cardAtual;
    if (!c.ativo || !card || !playerNaTela()) { if (el) el.hidden = true; return; }
    const seg = segundosNoCartao(S);
    const chave = String(card.id) + '@' + String(S.inicioCardTimestamp || '');
    if (seg < c.aviso) { if (el) el.hidden = true; return; }
    const resta = Math.max(0, Math.ceil(c.limite - seg));
    if (el) {
      el.hidden = false;
      el.querySelector('b').textContent = String(resta);
      el.classList.toggle('urgente', resta <= 5);
    }
    if (seg >= c.limite && disparadoPara !== chave) {
      disparadoPara = chave;
      if (el) el.hidden = true;
      aviso('Tempo esgotado: cartão marcado para Repetir.');
      try {
        if (typeof avaliarCardSessaoFC === 'function') avaliarCardSessaoFC('ERREI');
      } catch (e) { console.warn('Limite de tempo: não consegui marcar o cartão.', e); }
    }
  }

  function instalar() {
    estilos();
    setInterval(tique, 250);
  }
  if (document.readyState === 'complete') setTimeout(instalar, 80);
  else window.addEventListener('load', () => setTimeout(instalar, 80));
})();
