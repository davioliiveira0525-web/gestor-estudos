/* LIMITE DE TEMPO POR CARTÃO (09/12/2026, pedido do Cruz; obrigatório desde 10/12/2026)
   Cada cartão tem no máximo 45 segundos.
   - Aos 30 s aparece OBRIGATORIAMENTE o alerta "−15 s" (contagem regressiva até 0).
     Ele fica em lugar que nunca some da tela: no relógio do cabeçalho fixo da sessão ("Restam"),
     no relógio da barra do celular e, se nenhum dos dois estiver visível, numa etiqueta fixa no topo da tela.
     (Antes a etiqueta ficava presa ao topo do cartão e sumia quando o verso era rolado.)
   - Ao chegar a 0, o cartão é dado como "Repetir" (mesmo efeito da tecla 1), com ou sem resposta,
     e o próximo cartão abre. Assim ninguém fica travado estudando dentro do cartão.
   - O relógio só derruba o cartão com o cartão na tela e a aba visível: se você sair para ler
     a apostila, o cartão espera; ao voltar, se já passou do limite, ele cai na hora.
   - Botão "Limite 45 s" no topo do cartão liga e desliga (fica salvo neste aparelho).
     Em 10/12/2026 a chave mudou (V2): quem tinha desligado sem querer volta a ter o limite ligado. */
(function () {
  'use strict';
  const CHAVE = 'FC_LIMITE_TEMPO_CARTAO_V2';
  const PADRAO = { ativo: true, aviso: 30, limite: 45 };
  const $ = (id) => document.getElementById(id);

  function cfg() {
    try {
      const v = JSON.parse(localStorage.getItem(CHAVE) || 'null');
      /* aviso aos 30 s e limite de 45 s são fixos (obrigatórios); só o liga/desliga fica salvo */
      return v && typeof v === 'object' ? Object.assign({}, PADRAO, { ativo: v.ativo !== false }) : Object.assign({}, PADRAO);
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
      /* (10/12) CORREÇÃO: o "display:flex" abaixo vencia o atributo hidden, e a etiqueta "Tempo acabando −15 s"
         ficava na tela o tempo todo, em todas as abas, mesmo sem cartão aberto. Escondido = escondido, sempre. */
      '#fcLimiteContagem[hidden],.l2s-relogio .lim[hidden],.fc-lim-mob[hidden],#fcLimiteAviso[hidden]{display:none !important}',
      /* etiqueta fixa no topo da tela (só quando nenhum relógio fixo está visível) */
      '#fcLimiteContagem{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:99980;display:flex;align-items:center;gap:8px;',
      'padding:6px 16px;border-radius:999px;background:#B3121C;color:#fff;font-weight:800;font-size:15px;font-family:Arial,system-ui,sans-serif;',
      'box-shadow:0 6px 18px rgba(0,0,0,.35);border:1px solid #FF5C63;pointer-events:none}',
      '#fcLimiteContagem b{font-family:ui-monospace,monospace;font-size:20px;min-width:3ch;text-align:center}',
      '#fcLimiteContagem.urgente{background:#F5222D;animation:fcLimPulsa .6s ease-in-out infinite alternate}',
      '@keyframes fcLimPulsa{from{transform:translateX(-50%) scale(1)}to{transform:translateX(-50%) scale(1.07)}}',
      /* célula "Restam" dentro do relógio do cabeçalho fixo da sessão */
      '.l2s-relogio .lim{background:#B3121C;border-left:1px solid #FF5C63}',
      '.l2s-relogio .lim span{color:#FFE3E3 !important;font-weight:700}',
      '.l2s-relogio .lim b{color:#fff !important;font-size:20px;font-family:ui-monospace,monospace}',
      '.l2s-relogio .lim.urgente{background:#F5222D;animation:fcLimPisca .6s ease-in-out infinite alternate}',
      '@keyframes fcLimPisca{from{filter:brightness(1)}to{filter:brightness(1.25)}}',
      /* etiqueta na barra do celular */
      '.fc-lim-mob{display:inline-flex;align-items:center;margin-left:6px;padding:1px 8px;border-radius:999px;background:#B3121C;color:#fff;font-size:13px;font-weight:800;font-family:ui-monospace,monospace}',
      '.fc-lim-mob.urgente{background:#F5222D}',
      '#fcLimiteBtn{height:40px;padding:0 12px;border-radius:10px;border:1px solid #475569;background:transparent;color:#cbd5e1;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap}',
      '#fcLimiteBtn.on{border-color:#f59e0b;color:#fcd34d}',
      '#fcLimiteAviso{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:9999;padding:8px 16px;border-radius:10px;',
      'background:#0f172a;color:#fcd34d;border:1px solid #f59e0b;font-weight:700;font-size:13px;box-shadow:0 8px 20px rgba(0,0,0,.35)}'
    ].join('');
    document.head.appendChild(st);
  }

  /* visível = existe, não está escondido e está DENTRO da tela agora (se rolou para fora, vale a etiqueta fixa) */
  const visivel = (el) => {
    if (!el || !el.getClientRects().length || getComputedStyle(el).visibility === 'hidden' || el.closest('.hidden,[hidden]')) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= (window.innerHeight || document.documentElement.clientHeight);
  };

  /* etiqueta fixa (reserva): fica no body, presa à tela, nunca ao cartão */
  function contagemEl() {
    let el = $('fcLimiteContagem');
    if (!el) {
      el = document.createElement('div');
      el.id = 'fcLimiteContagem';
      el.setAttribute('role', 'timer');
      el.setAttribute('aria-live', 'off');
      el.hidden = true;
      el.innerHTML = '<span>Tempo acabando</span><b>−15</b><span>s</span>';
      document.body.appendChild(el);
    } else if (el.parentElement !== document.body) {
      document.body.appendChild(el);
    }
    return el;
  }
  /* célula "Restam" no relógio do cabeçalho fixo da sessão */
  function celulaCabecalho() {
    const todos = Array.from(document.querySelectorAll('.l2s-relogio'));
    const rel = todos.find((r) => r.getClientRects().length) || todos[0];
    if (!rel) return null;
    let c = rel.querySelector('.lim');
    if (!c) {
      c = document.createElement('div');
      c.className = 'lim';
      c.hidden = true;
      c.innerHTML = '<span>Restam</span><b>−15</b>';
      const car = rel.querySelector('.car');
      if (car && car.nextSibling) rel.insertBefore(c, car.nextSibling); else rel.appendChild(c);
    }
    return { cel: c, rel };
  }
  function etiquetaCelular() {
    const t = document.querySelector('#fcMobBarra .fc-mob-timer');
    if (!t) return null;
    let e = t.querySelector('.fc-lim-mob');
    if (!e) { e = document.createElement('span'); e.className = 'fc-lim-mob'; e.hidden = true; t.appendChild(e); }
    return e;
  }
  /* mostra (resta = número) ou esconde (resta = null) o alerta em todos os lugares */
  let ultimoAlerta = null;
  function mostrarAlerta(resta) {
    /* (10/12) fora do cartão não mexe no DOM a cada 250 ms: só quando o estado muda */
    if (resta == null && ultimoAlerta == null) return;
    ultimoAlerta = resta;
    const cab = celulaCabecalho();
    const mob = etiquetaCelular();
    const fixa = contagemEl();
    const on = resta != null;
    const txt = '−' + String(resta);
    const urg = on && resta <= 5;
    let algumFixoVisivel = false;
    if (cab) {
      cab.cel.hidden = !on;
      if (on) { cab.cel.querySelector('b').textContent = txt; cab.cel.classList.toggle('urgente', urg); if (visivel(cab.rel)) algumFixoVisivel = true; }
    }
    if (mob) {
      mob.hidden = !on;
      if (on) { mob.textContent = txt + ' s'; mob.classList.toggle('urgente', urg); if (visivel(mob)) algumFixoVisivel = true; }
    }
    if (fixa) {
      fixa.hidden = !on || algumFixoVisivel;
      if (on) { fixa.querySelector('b').textContent = txt; fixa.classList.toggle('urgente', urg); }
    }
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

  /* (15/12/2026) o controle pelo celular lê daqui se o limite está ligado e os tempos (30 s / 45 s) */
  window.FC_LIMITE_CFG = cfg;

  /* ---------- relógio ---------- */
  let disparadoPara = null; /* chave do cartão já derrubado, para não disparar duas vezes */
  function tique() {
    if (document.hidden) return;
    const c = cfg();
    if (playerNaTela()) botao();
    const S = sessao();
    const card = S && S.cardAtual;
    if (!c.ativo || !card || !playerNaTela()) { mostrarAlerta(null); return; }
    const seg = segundosNoCartao(S);
    const chave = String(card.id) + '@' + String(S.inicioCardTimestamp || '');
    if (seg < c.aviso) { mostrarAlerta(null); return; }
    const resta = Math.max(0, Math.ceil(c.limite - seg));
    mostrarAlerta(resta);
    if (seg >= c.limite && disparadoPara !== chave) {
      disparadoPara = chave;
      mostrarAlerta(null);
      aviso('Tempo esgotado: cartão marcado para Repetir.');
      try {
        /* (22/12/2026) avisa o diário da Decoreba que foi o relógio, e não o botão Repetir */
        window.FC_TEMPO_ESGOTADO = true;
        try { if (typeof avaliarCardSessaoFC === 'function') avaliarCardSessaoFC('ERREI'); } finally { window.FC_TEMPO_ESGOTADO = false; }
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
