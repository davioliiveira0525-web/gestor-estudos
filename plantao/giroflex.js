/* =====================================================================
 * GESTOR DE ESTUDO · GIROFLEX (22/12/2026)
 *  1) luz vermelha e azul que desliza até o bloco sob o mouse
 *  2) marcador do menu lateral que desliza entre as abas
 *  3) números que sobem na primeira vez que a aba abre
 * Um elemento só para a página inteira: não cria nada dentro das telas nem mexe nos dados.
 * ===================================================================== */
(function () {
  'use strict';
  if (window.GIROFLEX) return;
  const CH = 'GR_GIROFLEX', MODOS = ['viva', 'suave', 'desligada'], ROT = { viva: 'Viva', suave: 'Suave', desligada: 'Desligada' };
  const fino = matchMedia('(hover: hover) and (pointer: fine)'), calmo = matchMedia('(prefers-reduced-motion: reduce)');
  const raiz = document.documentElement, $ = (id) => document.getElementById(id);
  let modo = 'viva';
  try { const m = localStorage.getItem(CH); if (MODOS.includes(m)) modo = m; } catch (e) { /* sem armazenamento */ }

  /* o que acende. Vale sempre o bloco mais de dentro. */
  const BOTOES = '.l2-btn, .lu-btn-sec, .lu-btn-grande, .l2-seg button, .l2-dias7 button, .l2-menu-box button, .ap-btn, .ap-lnk, .ap-chip, .gc-nav, .pl-pz-ico, .ap-opc';
  const LINHAS = '.l2-tab tbody tr, .l2-aj-lista button, .l2-lista-item, .l2k-top, .us-ac';
  const BLOCOS = '.l2-kpi, .l2-card, .l2-card-escuro, .l2-tile, .lu-card, .pl-sinal, .pl-trilha, .l2k-secao, .l2c-dia, .l2c-semana, .pl-pz-item, .us-p, .us-card, .ap-card, .ap-pl, .ap-kpis > *, .ap-leit-hoje';
  const ALVOS = BOTOES + ', ' + LINHAS + ', ' + BLOCOS;
  /* onde a luz nunca entra: resolver cartões, ler PDF, escrever e entrar na conta */
  const FORA = '#fcSessaoPlayer, .lpdf, .lpdf-salvos, .lpdf-modal, #pnx, #fbx, #grLoginOverlay, #grSyncPainel, #gcApp, textarea';

  /* ---------------- 1) a luz ---------------- */
  let luz = null, corR, corB, focos, alvo = null, rolos = [], quadro = 0, px = 0, py = 0, cx = 0, cy = 0, pulsos = [], tCalma = 0, tMede = [], tSegue = 0, ultMed = '', tToque = 0;
  function criar() {
    if (luz) return;
    luz = document.createElement('div'); luz.id = 'gfx'; luz.setAttribute('aria-hidden', 'true');
    const cor = (c) => '<div class="cor ' + c + '"><div class="dentro"><i class="foco"></i></div><i class="borda"></i><i class="barra"></i></div>';
    luz.innerHTML = cor('r') + cor('b');
    document.body.appendChild(luz);
    corR = luz.querySelector('.r'); corB = luz.querySelector('.b'); focos = luz.querySelectorAll('.foco');
  }
  /* cada cor pisca duas vezes e cede a vez à outra: abaixo de 3 clarões por segundo, com passagem suave */
  function pulsar() {
    pulsos.forEach((a) => a.cancel()); pulsos = []; clearTimeout(tCalma);
    if (calmo.matches) { corR.style.opacity = corB.style.opacity = '.7'; return; }
    const viva = modo === 'viva';
    const passos = viva ? [{ opacity: .28 }, { opacity: 1, offset: .12 }, { opacity: .5, offset: .24 }, { opacity: 1, offset: .36 }, { opacity: .28, offset: .56 }, { opacity: .28 }]
      : [{ opacity: .4 }, { opacity: .85, offset: .3 }, { opacity: .4, offset: .62 }, { opacity: .4 }];
    const op = { duration: viva ? 1800 : 3600, iterations: Infinity, easing: 'ease-in-out' };
    pulsos = [corR.animate(passos, op), corB.animate(passos, Object.assign({}, op, { delay: -op.duration / 2 }))];
    /* mouse parado no mesmo bloco: a luz assenta e fica contínua */
    tCalma = setTimeout(() => { [corR, corB].forEach((c) => pulsos.push(c.animate({ opacity: .62 }, { duration: 900, fill: 'forwards', easing: 'ease-out' }))); }, viva ? 5400 : 7200);
  }
  const rolaveis = (el) => { const r = []; for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(o.overflowX + o.overflowY)) r.push(p); } return r; };
  function medir() {
    if (!alvo) return;
    if (!alvo.isConnected) { apagar(); return; }
    const b = alvo.getBoundingClientRect();
    if (!b.width || !b.height) { apagar(); return; }
    const m = [b.left, b.top, b.width, b.height].map((v) => v.toFixed(1)).join(); if (m === ultMed) return; ultMed = m;
    luz.style.width = b.width + 'px'; luz.style.height = b.height + 'px';
    luz.style.transform = 'translate3d(' + b.left + 'px,' + b.top + 'px,0)';
    /* não deixa a luz sair de dentro de uma lista que rola */
    let t = -18, d = -18, f = -18, e = -18;
    rolos.forEach((p) => { const q = p.getBoundingClientRect(); t = Math.max(t, q.top - b.top); e = Math.max(e, q.left - b.left); d = Math.max(d, b.right - q.right); f = Math.max(f, b.bottom - q.bottom); });
    luz.style.clipPath = 'inset(' + t + 'px ' + d + 'px ' + f + 'px ' + e + 'px)';
    cx = b.left; cy = b.top;
  }
  function acender(el) {
    criar();
    const novo = !alvo; alvo = el; ultMed = ''; rolos = rolaveis(el);
    luz.classList.toggle('cola', novo || calmo.matches);
    const mini = el.matches(BOTOES), linha = !mini && el.matches(LINHAS);
    luz.classList.toggle('mini', mini); luz.classList.toggle('linha', linha);
    luz.style.setProperty('--gfx-raio', linha ? '6px' : (getComputedStyle(el).borderTopLeftRadius || '8px'));
    medir();
    if (novo) { void luz.offsetWidth; }
    luz.classList.add('on'); raiz.classList.add('gfx-acesa');
    tMede.forEach(clearTimeout); tMede = [90, 180, 330, 520].map((ms) => setTimeout(medir, ms)); /* o bloco pode subir ao receber o mouse */
    clearInterval(tSegue); tSegue = setInterval(medir, 400); /* e a tela pode se redesenhar com o mouse parado */
    pulsar(); pedir();
  }
  function apagar() {
    if (!alvo) return;
    alvo = null; rolos = []; clearTimeout(tCalma); tMede.forEach(clearTimeout); clearInterval(tSegue);
    luz.classList.remove('on'); raiz.classList.remove('gfx-acesa');
    setTimeout(() => { if (!alvo) { pulsos.forEach((a) => a.cancel()); pulsos = []; } }, 240);
  }
  const achar = (t) => { if (!t || !t.closest || t.closest(FORA)) return null; const a = t.closest(ALVOS); return a && !a.disabled && a.getBoundingClientRect().height <= innerHeight * 1.6 ? a : null; };

  function pedir() { if (!quadro) quadro = requestAnimationFrame(passo); }
  function passo() {
    quadro = 0; if (!alvo || luz.classList.contains('mini')) return;
    const tr = 'translate3d(' + (px - cx) + 'px,' + (py - cy) + 'px,0)'; focos[0].style.transform = tr + ' translateX(-70px)'; focos[1].style.transform = tr + ' translateX(70px)';
  }

  document.addEventListener('pointerover', (e) => {
    if (modo === 'desligada' || e.pointerType === 'touch' || !fino.matches) return;
    const a = achar(e.target);
    if (a === alvo) return;
    if (a) acender(a); else apagar();
  }, { passive: true });
  document.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return; px = e.clientX; py = e.clientY; if (alvo && !alvo.isConnected) apagar(); if (alvo) pedir(); }, { passive: true });
  raiz.addEventListener('pointerleave', apagar);
  let qRol = 0;
  document.addEventListener('scroll', () => { if (!alvo || qRol) return; qRol = requestAnimationFrame(() => { qRol = 0; if (alvo) { luz.classList.add('cola'); medir(); } }); }, { capture: true, passive: true });
  addEventListener('resize', () => { if (alvo) medir(); marcarNav(); });
  addEventListener('blur', apagar);
  document.addEventListener('visibilitychange', () => { if (document.hidden) apagar(); });
  document.addEventListener('click', () => { if (alvo) setTimeout(() => { if (alvo && !alvo.isConnected) apagar(); else medir(); }, 60); }, { passive: true });

  /* celular: um lampejo curto no item tocado */
  const TOQUE = '#gcApp button, #gcTab button, .l2-btn, .l2-kpi, .l2-aj-lista button';
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || modo === 'desligada' || calmo.matches || !e.target.closest || e.target.closest('#fcSessaoPlayer, .lpdf, #pnx, #fbx')) return;
    const a = e.target.closest(TOQUE); if (!a || a.disabled) return;
    criar(); clearTimeout(tToque);
    alvo = a; ultMed = ''; rolos = rolaveis(a); luz.classList.add('toque', 'mini'); luz.classList.remove('linha', 'cola');
    luz.style.setProperty('--gfx-raio', getComputedStyle(a).borderTopLeftRadius || '10px'); medir();
    pulsos.forEach((p) => p.cancel());
    pulsos = [corR.animate([{ opacity: 0 }, { opacity: 1, offset: .25 }, { opacity: 0, offset: .6 }, { opacity: 0 }], 460), corB.animate([{ opacity: 0 }, { opacity: 0, offset: .35 }, { opacity: 1, offset: .65 }, { opacity: 0 }], 460)];
    luz.classList.add('on'); tToque = setTimeout(() => { luz.classList.remove('toque'); apagar(); }, 440);
  }, { passive: true });

  /* ---------------- 2) marcador do menu ---------------- */
  let nav = null, ind = null, qNav = 0;
  function posNav(b, espia) {
    if (!b || !b.offsetWidth) { ind.classList.remove('on'); return; }
    const novo = !ind.classList.contains('on'); if (novo) ind.style.transition = 'none';
    ind.style.width = b.offsetWidth + 'px'; ind.style.height = b.offsetHeight + 'px'; ind.style.transform = 'translate3d(' + b.offsetLeft + 'px,' + b.offsetTop + 'px,0)';
    ind.classList.add('on'); ind.classList.toggle('espia', !!espia);
    if (novo) { void ind.offsetWidth; ind.style.transition = ''; }
  }
  function marcarNav() {
    if (!nav || !ind) return;
    const lado = innerWidth >= 1024; raiz.classList.toggle('gfx-nav', lado);
    if (!lado) { ind.classList.remove('on'); return; }
    if (!ind.isConnected) nav.insertBefore(ind, nav.firstChild);
    posNav(nav.querySelector('button.main-area-active'));
  }
  function prepararNav() {
    nav = document.querySelector('#appHeaderPrincipal nav'); if (!nav || ind) return;
    ind = document.createElement('i'); ind.id = 'gfxNav'; ind.setAttribute('aria-hidden', 'true');
    nav.insertBefore(ind, nav.firstChild);
    new MutationObserver(() => { if (!qNav) qNav = requestAnimationFrame(() => { qNav = 0; marcarNav(); }); }).observe(nav, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style'] });
    nav.addEventListener('pointerover', (e) => { if (!fino.matches) return; const b = e.target.closest('nav > button'); if (b) posNav(b, !b.classList.contains('main-area-active')); });
    nav.addEventListener('pointerleave', marcarNav);
    marcarNav();
  }

  /* ---------------- 3) números que sobem (uma vez por aba, a cada abertura do site) ---------------- */
  const vistos = {};
  function contar(area) {
    const el = $({ hoje: 'l2-area-hoje', ajustes: 'l2-area-ajustes', usuarios: 'l2-area-usuarios' }[area] || 'area-' + area);
    if (!el || vistos[area] || calmo.matches || modo === 'desligada') return; vistos[area] = 1;
    Array.from(el.querySelectorAll('.l2-kpi > b, .pl-sinal-nums b, .l2-tile > b, .us-num')).slice(0, 14).forEach((b) => {
      const n = b.firstChild; if (!n || n.nodeType !== 3 || !b.getClientRects().length) return;
      const m = /^(\d{1,3}(?:\.\d{3})*|\d+)(%?\s*)$/.exec(n.data); if (!m) return;
      const fim = Number(m[1].replace(/\./g, '')), txt = n.data; if (fim < 5) return;
      const t0 = performance.now();
      (function f(t) { const q = Math.min(1, Math.max(0, (t - t0) / 520)), k = 1 - Math.pow(1 - q, 3); if (!n.isConnected) return; n.data = q < 1 ? Math.round(fim * k).toLocaleString('pt-BR') + m[2] : txt; if (q < 1) requestAnimationFrame(f); })(t0);
    });
  }
  addEventListener('pl-area', (e) => { apagar(); setTimeout(() => contar(e.detail), 90); });

  function aplicar() { raiz.classList.toggle('gfx-off', modo === 'desligada'); if (modo === 'desligada') apagar(); }
  window.GIROFLEX = {
    status: () => ROT[modo],
    alternar() { modo = MODOS[(MODOS.indexOf(modo) + 1) % MODOS.length]; try { localStorage.setItem(CH, modo); } catch (e) { /* sem armazenamento */ } aplicar(); return ROT[modo]; }
  };
  aplicar();
  let n = 0; const iv = setInterval(() => { prepararNav(); if (ind || ++n > 40) clearInterval(iv); }, 250);
})();
