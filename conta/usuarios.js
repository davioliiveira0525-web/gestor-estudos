/* =====================================================================
 * GESTOR DE ESTUDO · USUÁRIOS E TEMPO DE USO (22/12/2026)
 *  1) relógio de uso: conta só com o site na tela e a pessoa mexendo
 *     (para depois de 2 minutos sem mouse, toque, rolagem ou tecla; 4 na leitura de PDF)
 *  2) sinal de presença a cada minuto (online, em que área, em que aparelho)
 *  3) painel "Usuários": o administrador vê todas as contas; as demais, só o próprio tempo
 * Guarda tempo, horário, área e tipo de aparelho. Nunca o conteúdo do estudo nem o desempenho.
 * Quem é acompanhado lê um aviso antes; sem o aviso lido, nada é contado (o banco também recusa).
 * ===================================================================== */
(function () {
  'use strict';
  if (window.GUsuarios) return;
  const OCIO = 120000, OCIO_LEITURA = 240000, PULSO = 60000, EMENDA = 600000, MIN = 10, K = 'GR_USO_V1_', K_ABA = 'GR_USO_ABA';
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cli = () => { try { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; } catch (e) { return null; } };
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)));
  const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const mais = (s, n) => { const p = s.split('-').map(Number); return ymd(new Date(p[0], p[1] - 1, p[2] + n)); };
  const vis = (el) => !!(el && el.getClientRects().length);
  const APARELHO = (() => { const u = navigator.userAgent; if (/iPad|Tablet/i.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1) || (/Android/.test(u) && !/Mobile/.test(u))) return 'Tablet'; return /iPhone|Android|Mobile/i.test(u) ? 'Celular' : 'Computador'; })();
  const AREAS = { hoje: 'Hoje', cronograma: 'Cronograma', apostilas: 'Apostilas', leitura: 'Leitura de PDF', questoes: 'Questões', cartoes: 'Cartões', folha: 'Folha em Branco', desempenho: 'Desempenho', ajustes: 'Ajustes', usuarios: 'Usuários', revisoes: 'Revisões', outra: 'Outras telas' };

  /* ================================================================== 1) RELÓGIO */
  let uid = null, sit = null, T = { l: [], s: {} }, cur = null, ult = 0, marca = 0, usando = false, envio = 0, enviando = false, tS = 0, mx = 0, my = 0, tAba = 0;
  const aba = uuid().slice(0, 8);
  const lendo = () => { try { return !!(window.LeitorPDF && window.LeitorPDF.estaAberto && window.LeitorPDF.estaAberto()); } catch (e) { return false; } };
  const ocio = () => (lendo() ? OCIO_LEITURA : OCIO); /* ler uma página leva mais tempo sem mexer em nada */
  const gravar = () => { clearTimeout(tS); tS = setTimeout(gravarJa, 900); };
  const gravarJa = () => { if (uid) try { localStorage.setItem(K + uid, JSON.stringify(T)); } catch (e) { /* sem espaço */ } };
  function areaAgora() {
    if (lendo()) return 'leitura';
    if ($('gcx') || $('pnx') || $('fbx')) return 'folha';
    if (vis($('fcSessaoPlayer'))) return 'cartoes';
    const t = $('gcTab') && vis($('gcTab')) && $('gcTab').querySelector('.on');
    if (t) return ({ materias: 'cronograma', pdfs: 'apostilas' })[t.getAttribute('data-tab')] || t.getAttribute('data-tab');
    const b = document.querySelector('#appHeaderPrincipal nav button.main-area-active'); const a = b ? b.id.replace('nav-area-', '') : '';
    return a === 'organizacao' ? 'cronograma' : (AREAS[a] ? a : 'outra');
  }
  function soma(n) {
    if (!cur) { marca = n; return; }
    const lim = Math.min(n, ult + ocio());
    if (lim > marca) { const s = (lim - marca) / 1000, a = areaAgora(); cur.seg += s; cur.areas[a] = (cur.areas[a] || 0) + s; cur.fim = lim; T.s[cur.id] = 1; gravar(); }
    marca = n;
  }
  function fechar(n) { soma(n); if (cur && cur.seg < MIN) { T.l = T.l.filter((x) => x !== cur); delete T.s[cur.id]; } cur = null; }
  function abrir(n) {
    const d = ymd(new Date(n));
    cur = T.l.find((x) => x.aba === aba && x.dia === d && n - x.fim < EMENDA) || null; /* pausa curta continua o mesmo acesso */
    if (!cur) { cur = { id: uuid(), aba, dia: d, ini: n, fim: n, seg: 0, areas: {} }; T.l.push(cur); if (T.l.length > 200) T.l.splice(0, T.l.length - 200); }
    marca = n;
  }
  function tique() {
    if (!uid || !sit || !sit.ciente) return;
    const n = Date.now(), antes = usando;
    if (document.hidden) { if (cur) fechar(n); usando = false; }
    else {
      usando = n < ult + ocio();
      if (usando) { if (!cur) abrir(n); else if (cur.dia !== ymd(new Date(n))) { fechar(n); abrir(n); } soma(n); } else if (cur) fechar(n);
    }
    if (antes !== usando) envio = Math.min(envio, n - PULSO + 2500);
    if (!document.hidden && n - envio >= PULSO) enviar();
    if (meu && vis($('usRelogio'))) $('usRelogio').textContent = dur(segHoje());
  }
  function gesto(e) {
    if (e.type === 'pointermove') { if (e.screenX === mx && e.screenY === my) return; mx = e.screenX; my = e.screenY; } /* página rolando sob o mouse parado não é gesto */
    const n = Date.now(); if (cur) soma(n); ult = n;
    if (n - tAba > 1500) { tAba = n; try { localStorage.setItem(K_ABA, aba + n); } catch (er) { /* ignora */ } }
    if (!usando) tique();
  }
  ['pointermove', 'pointerdown', 'wheel', 'touchmove', 'keydown'].forEach((ev) => document.addEventListener(ev, gesto, { capture: true, passive: true }));
  addEventListener('gr-atividade', () => gesto({ type: 'remoto' })); /* controle pelo celular ou pelo joystick */
  addEventListener('storage', (e) => { if (e.key === K_ABA && e.newValue && !e.newValue.startsWith(aba) && cur) { soma(Date.now()); ult = 0; } }); /* duas abas abertas não contam em dobro */
  document.addEventListener('visibilitychange', () => { tique(); if (document.hidden && uid) { gravarJa(); enviar(); } });
  addEventListener('pagehide', () => { if (cur) soma(Date.now()); gravarJa(); });

  async function enviar() {
    const sb = cli(); if (!sb || !uid || !sit || !sit.ciente || enviando || !navigator.onLine) return;
    enviando = true; envio = Date.now(); const dono = uid;
    const l = T.l.filter((x) => T.s[x.id] && x.seg >= MIN).slice(-60), foto = l.map((x) => x.seg);
    try {
      const { error } = await sb.rpc('uso_registrar', {
        p_acessos: l.map((x) => ({ id: x.id, dia: x.dia, ini: new Date(x.ini).toISOString(), fim: new Date(x.fim).toISOString(), seg: Math.round(x.seg), areas: Object.fromEntries(Object.entries(x.areas).map(([k, v]) => [k, Math.round(v)])) })),
        p_usando: usando && !document.hidden, p_area: areaAgora(), p_aparelho: APARELHO });
      if (!error && dono === uid) { l.forEach((x, i) => { if (x.seg === foto[i]) delete T.s[x.id]; }); T.l = T.l.filter((x) => T.s[x.id] || x === cur || Date.now() - x.fim < EMENDA || x.dia === ymd(new Date())); gravar(); }
    } catch (e) { /* sem conexão: fica guardado no aparelho e vai no próximo sinal */ }
    enviando = false;
  }
  /* hoje na conta + o que este aparelho somou depois da última consulta */
  const segLocal = () => { const h = ymd(new Date()); return T.l.reduce((a, x) => a + (x.dia === h ? x.seg : 0), 0); };
  const segHoje = () => (meu ? (Number(meu.dias[ymd(new Date())]) || 0) + Math.max(0, segLocal() - meu.base) : segLocal());

  /* ================================================================== 2) AVISO DE ACOMPANHAMENTO */
  function avisar() {
    if ($('usAviso')) return;
    const d = document.createElement('div'); d.id = 'usAviso'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'usAvisoT');
    d.innerHTML = '<div class="us-dlg"><h2 id="usAvisoT">Seu tempo de uso passa a ser registrado</h2><p>O administrador do Gestor acompanha o uso de cada conta. Você também vê o seu em Ajustes, Tempo de uso.</p>' +
      '<div class="us-ve"><div><b>O que o administrador vê</b><ul><li>quanto tempo você usa o site e em que horários</li><li>se você está online agora</li><li>a área aberta (Questões, Cartões…) e o tipo de aparelho</li></ul></div>' +
      '<div><b>O que continua só seu</b><ul><li>seus acertos, erros e desempenho</li><li>o que você escreve nas folhas e nas notas</li><li>suas marcações nos PDFs e cartões</li></ul></div></div>' +
      '<p class="us-err" role="alert" hidden></p><button type="button" class="l2-btn l2-btn-pri">Entendi</button></div>';
    document.body.appendChild(d);
    const b = d.querySelector('button'); b.focus();
    b.onclick = async () => {
      b.disabled = true;
      const r = await cli().rpc('uso_ciente').then((x) => x, (e) => ({ error: e }));
      if (r.error) { b.disabled = false; const p = d.querySelector('.us-err'); p.hidden = false; p.textContent = 'Não foi possível salvar agora. Confira a internet e toque de novo.'; return; }
      sit.ciente = true; ult = Date.now(); d.remove(); tique();
    };
  }

  /* ================================================================== 3) PAINEL */
  let Q = null, salto = 0, erro = '', per = 'semana', sel = null, det = null, meu = null, tQ = 0, caixa = null;
  const PER = { hoje: 'Hoje', semana: 'Semana', mes: 'Mês', total: 'Total' };
  const dur = (s) => { s = Math.round(Number(s) || 0); if (s < 60) return s ? s + ' s' : '0 min'; const m = Math.round(s / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0'); };
  const ms = (t) => Date.parse(t);
  const hora = (t) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const quando = (t) => { if (!t) return ''; const d = ymd(new Date(ms(t))), h = ymd(new Date()), n = Math.round((new Date(h + 'T12:00') - new Date(d + 'T12:00')) / 864e5); return (n <= 0 ? 'hoje' : n === 1 ? 'ontem' : n < 7 ? new Date(d + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'long' }) : d.slice(8) + '/' + d.slice(5, 7)) + ' às ' + hora(ms(t)); };
  const idade = (t) => (t ? Date.now() - salto - ms(t) : Infinity);
  const online = (p) => idade(p.visto_em) < 150000;
  const usandoP = (p) => online(p) && p.usando;
  function situacao(p) {
    if (usandoP(p)) return ['uso', 'Usando agora', (AREAS[p.area] || 'Gestor') + ' · ' + p.aparelho];
    if (online(p)) return ['on', 'Online, parado', (AREAS[p.area] || 'Gestor') + ' aberto · ' + p.aparelho];
    const u = [p.visto_em, p.ultima_gravacao].filter(Boolean).sort((a, b) => ms(b) - ms(a))[0];
    return ['off', 'Offline', u ? 'último acesso ' + quando(u) : 'ainda não usou'];
  }
  const inic = (n) => { const p = String(n || '?').trim().split(/\s+/); return (p.length > 1 ? p[0][0] + p[p.length - 1][0] : p[0].slice(0, 2)).toUpperCase(); };

  /* barras por dia: uma só série, uma só cor; o dia escolhido aparece por extenso */
  function barras(dias, hoje) {
    const q = 28, ds = Array.from({ length: q }, (_, i) => mais(hoje, i - q + 1)), v = ds.map((d) => Number(dias[d]) || 0), mx_ = Math.max(...v);
    const topo = ([10, 20, 30, 60, 90, 120, 180, 240, 360, 480, 720, 1440].find((m) => m * 60 >= mx_) || 1440) * 60;
    const rot = (d, s) => new Date(d + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }) + ': ' + (s ? dur(s) : 'sem uso');
    return '<div class="us-graf" role="group" aria-label="Tempo de uso por dia nos últimos 28 dias"><div class="us-plot"><span class="us-gl" style="bottom:100%">' + dur(topo) + '</span><span class="us-gl" style="bottom:50%">' + dur(topo / 2) + '</span>' +
      '<div class="us-cols">' + ds.map((d, i) => '<button type="button" class="us-col' + (d === hoje ? ' h' : '') + '" data-dica="' + esc(rot(d, v[i])) + '" aria-label="' + esc(rot(d, v[i])) + '"><i style="height:' + (v[i] ? Math.max(2.5, v[i] / topo * 100).toFixed(1) : 0) + '%;--i:' + i + '"></i></button>').join('') + '</div></div>' +
      '<div class="us-eixo"><span>' + ds[0].slice(8) + '/' + ds[0].slice(5, 7) + '</span><span>' + ds[14].slice(8) + '/' + ds[14].slice(5, 7) + '</span><span>hoje</span></div><p class="us-dica" aria-live="polite">' + v.filter(Boolean).length + ' de 28 dias com uso. Passe o mouse ou toque num dia.</p></div>';
  }
  function porArea(areas) {
    const l = Object.entries(areas || {}).filter((x) => x[1] >= 30).sort((a, b) => b[1] - a[1]), t = l.reduce((a, x) => a + x[1], 0);
    if (!l.length) return '<p class="l2-sub">Ainda sem tempo registrado por área.</p>';
    return '<ul class="us-areas">' + l.map(([k, s]) => '<li><span>' + esc(AREAS[k] || k) + '</span><div class="l2-barra"><i style="width:' + (s / l[0][1] * 100).toFixed(1) + '%"></i></div><b>' + dur(s) + '</b><small>' + Math.round(s / t * 100) + '%</small></li>').join('') + '</ul>';
  }
  function acessos(D) {
    const g = {}; (D.acessos || []).forEach((a) => (g[a.dia] = g[a.dia] || []).push(a));
    const ds = Object.keys(g).sort().reverse().slice(0, 14);
    if (!ds.length) return '<p class="l2-sub">Os acessos aparecem aqui a partir do primeiro uso depois de 22/12.</p>';
    return ds.map((d) => '<section class="us-dia"><h3><span>' + new Date(d + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }) + '</span><b>' + dur(D.dias[d]) + '</b></h3>' +
      g[d].map((a) => { const top = Object.entries(a.areas || {}).sort((x, y) => y[1] - x[1]).slice(0, 3).map((x) => AREAS[x[0]] || x[0]).join(', '); return '<div class="us-ac"><b>' + hora(ms(a.inicio)) + ' a ' + hora(ms(a.fim)) + '</b><span>' + esc(top || '—') + '</span><small>' + esc(a.aparelho) + '</small><em>' + dur(a.segundos) + '</em></div>'; }).join('') + '</section>').join('');
  }
  const soma_ = (dias, f) => Object.keys(dias || {}).reduce((a, d) => a + (f(d) ? Number(dias[d]) || 0 : 0), 0);
  function detalhe(D) {
    return '<div class="us-det"><section class="l2-card us-card"><h2 class="l2-h2">Últimos 28 dias</h2>' + barras(D.dias, D.hoje) + '</section>' +
      '<section class="l2-card us-card"><h2 class="l2-h2">Onde o tempo foi usado</h2>' + porArea(D.areas) + '</section>' +
      '<section class="l2-card us-card us-larga"><h2 class="l2-h2">Acessos</h2>' + acessos(D) + '</section></div>';
  }
  function numeros(D) {
    const h = D.hoje, dom = mais(h, -new Date(h + 'T12:00').getDay()), mes = h.slice(0, 8) + '01';
    const it = [['Hoje', soma_(D.dias, (d) => d === h)], ['Esta semana', soma_(D.dias, (d) => d >= dom && d <= h)], ['Este mês', soma_(D.dias, (d) => d >= mes && d <= h)], ['Total', D.total]];
    return '<div class="l2-grid l2-g4" style="margin-bottom:14px">' + it.map((x, i) => '<div class="l2-kpi"><span>' + x[0] + '</span><b' + (i ? '' : ' id="usRelogio"') + '>' + dur(x[1]) + '</b></div>').join('') + '</div>';
  }
  const REGRA = 'O relógio anda com o site na tela e para depois de 2 minutos sem mexer no mouse, na tela ou no teclado (4 minutos na leitura de PDF). A contagem começou em 22/12/2026.';
  const topo = (olho, tit, acoes) => '<div class="l2-topo"><div><div class="l2-eyebrow">' + olho + '</div><h1 class="l2-titulo">' + tit + '</h1></div><div class="l2-acoes">' + (acoes || '') + '</div></div>';

  function desenhar() {
    if (!caixa || !vis(caixa)) return;
    const foco = document.activeElement && caixa.contains(document.activeElement) ? document.activeElement.getAttribute('data-f') : null;
    const falha = erro ? '<div class="l2-aviso" role="alert" style="padding:12px 14px;margin-bottom:14px">' + esc(erro) + ' <button type="button" class="l2-btn l2-btn-sm" data-us="de-novo">Tentar de novo</button></div>' : '';
    if (!sit || !sit.admin) {
      caixa.innerHTML = topo('Sua conta', 'Tempo de uso') + falha + (meu ? numeros(meu) + detalhe(meu) + '<p class="l2-sub us-nota">' + REGRA + '</p>' : (erro ? '' : '<div class="l2-vazio">Buscando seu tempo de uso…</div>'));
    } else if (sel && Q) {
      const p = Q.pessoas.find((x) => x.id === sel) || {}, s = situacao(p);
      caixa.innerHTML = topo('Usuários', esc(p.nome || ''), '<button type="button" class="l2-btn" data-us="voltar" data-f="voltar">← Todos os usuários</button>') + falha +
        '<p class="us-frase"><i class="us-led ' + s[0] + '"></i><b>' + s[1] + '</b> <span>' + esc(s[2]) + '</span></p>' + (det ? numeros(det) + detalhe(det) + '<p class="l2-sub us-nota">' + REGRA + '</p>' : '<div class="l2-vazio">Buscando o histórico…</div>');
    } else if (!Q) caixa.innerHTML = topo('Acesso e tempo de uso', 'Usuários') + (falha || '<div class="l2-vazio">Buscando os usuários…</div>');
    else {
      const P = Q.pessoas, on = P.filter(online), maior = Math.max(1, ...P.map((p) => Number(p[per]) || 0));
      const lista = P.slice().sort((a, b) => (Number(b[per]) || 0) - (Number(a[per]) || 0));
      caixa.innerHTML = topo('Acesso e tempo de uso', 'Usuários', '<div class="l2-seg" role="group" aria-label="Período">' + Object.keys(PER).map((k) => '<button type="button" data-per="' + k + '" data-f="per-' + k + '" aria-pressed="' + (per === k) + '" class="' + (per === k ? 'on' : '') + '">' + PER[k] + '</button>').join('') + '</div>') + falha +
        '<div class="l2-grid l2-g3 us-kpis" style="margin-bottom:14px"><div class="l2-kpi"><span>Online agora</span><b>' + on.length + '<small>de ' + P.length + '</small></b><em>' + (on.length ? on.map((p) => esc(p.nome)).join(', ') : 'ninguém com o site aberto') + '</em></div>' +
        '<div class="l2-kpi"><span>Tempo somado · ' + PER[per].toLowerCase() + '</span><b>' + dur(P.reduce((a, p) => a + (Number(p[per]) || 0), 0)) + '</b><em>todas as contas</em></div>' +
        '<div class="l2-kpi"><span>Convites em aberto</span><b>' + Q.convites.length + '</b><em>' + (Q.convites.length ? Q.convites.map((c) => esc(c.nome)).join(', ') : 'todos já criaram a conta') + '</em></div></div>' +
        '<div class="us-lista">' + lista.map((p) => { const s = situacao(p), v = Number(p[per]) || 0; return '<button type="button" class="us-p" data-pessoa="' + p.id + '" data-f="p-' + p.id + '">' +
          '<span class="us-av ' + s[0] + '">' + esc(inic(p.nome)) + '<i class="us-led ' + s[0] + '"></i></span>' +
          '<span class="us-id"><b>' + esc(p.nome) + (p.admin ? '<small>administrador</small>' : '') + '</b><span>' + esc(p.email) + '</span></span>' +
          '<span class="us-st"><b class="' + s[0] + '">' + s[1] + '</b><span>' + esc(s[2]) + '</span></span>' +
          '<span class="us-log"><b>' + (p.logins_ativos ? 'Logado' : 'Sem login ativo') + '</b><span>' + (p.logins_ativos ? p.logins_ativos + (p.logins_ativos === 1 ? ' login' : ' logins') + ' em 7 dias' : 'nos últimos 7 dias') + '</span></span>' +
          '<span class="us-tp"><span class="us-tt"><b>' + dur(v) + '</b><small>' + (p.admin || p.ciente_em ? PER[per].toLowerCase() : 'aguardando a pessoa ler o aviso') + '</small></span><span class="l2-barra"><i style="width:' + (v / maior * 100).toFixed(1) + '%"></i></span></span><span class="us-ir" aria-hidden="true">›</span></button>'; }).join('') + '</div>' +
        '<details class="us-tab"><summary>Ver todos os períodos em tabela</summary><div style="overflow-x:auto"><table class="l2-tab"><thead><tr><th>Usuário</th><th>Hoje</th><th>Semana</th><th>Mês</th><th>Dias no mês</th><th>Total</th></tr></thead><tbody>' + P.map((p) => '<tr><td><b>' + esc(p.nome) + '</b></td><td>' + dur(p.hoje) + '</td><td>' + dur(p.semana) + '</td><td>' + dur(p.mes) + '</td><td>' + p.dias_mes + '</td><td>' + dur(p.total) + '</td></tr>').join('') + '</tbody></table></div></details>' +
        '<p class="l2-sub us-nota">' + REGRA + ' Você vê tempo, horário, área e aparelho. Desempenho, folhas e notas de cada pessoa continuam só com ela.</p>';
    }
    if (foco) { const e = caixa.querySelector('[data-f="' + foco + '"]'); if (e) e.focus({ preventScroll: true }); }
  }
  async function buscar() {
    const sb = cli(); if (!sb || !uid) return;
    if (!sit) await conferir();
    await enviar();
    const chama = (n, a) => sb.rpc(n, a).then((r) => r, (e) => ({ error: e })), alvoDet = sel;
    const [a, b] = await Promise.all(sit && sit.admin ? [chama('uso_painel'), sel ? chama('uso_pessoa', { p_id: sel }) : null] : [null, chama('uso_pessoa', { p_id: null })]);
    const er = (a && a.error) || (b && b.error);
    erro = er ? (navigator.onLine ? 'Não consegui buscar o tempo de uso agora.' : 'Sem internet. O tempo continua contando neste aparelho e será enviado quando a conexão voltar.') : '';
    if (a && a.data) { Q = a.data; salto = Date.now() - ms(Q.agora); }
    if (b && b.data) { if (sit && sit.admin) { if (sel === alvoDet) det = b.data; } else { meu = b.data; meu.base = segLocal(); } }
    desenhar();
  }
  function laco() { clearInterval(tQ); tQ = setInterval(() => { if (!caixa || !vis(caixa)) { clearInterval(tQ); return; } if (!document.hidden && !caixa.querySelector('details[open]')) buscar(); }, 30000); }
  function aoClicar(e) {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.per) { per = b.dataset.per; desenhar(); }
    else if (b.dataset.pessoa) { sel = b.dataset.pessoa; det = null; desenhar(); window.scrollTo(0, 0); buscar(); }
    else if (b.dataset.us === 'voltar') { sel = null; det = null; desenhar(); }
    else if (b.dataset.us === 'de-novo') { erro = ''; buscar(); }
    else if (b.dataset.dica) dica(b);
  }
  const dica = (b) => { const p = b.closest('.us-graf').querySelector('.us-dica'); p.textContent = b.dataset.dica; };
  function mostrar(el) {
    if (!el) return; estilo();
    if (caixa !== el) { caixa = el; el.addEventListener('click', aoClicar); ['pointerover', 'focusin'].forEach((ev) => el.addEventListener(ev, (e) => { const b = e.target.closest('.us-col'); if (b) dica(b); })); }
    sel = null; det = null; desenhar(); buscar(); laco();
  }

  /* ---------------- aparência ---------------- */
  function estilo() {
    if ($('usCss')) return;
    const s = document.createElement('style'); s.id = 'usCss'; s.textContent = `
.us-lista{display:grid;gap:10px}
.us-p{display:grid;grid-template-columns:46px minmax(170px,1.3fr) minmax(150px,1.1fr) minmax(120px,.8fr) minmax(190px,1.3fr) 12px;align-items:center;gap:18px;width:100%;padding:16px 18px;border:1px solid var(--lu-borda);border-radius:8px;background:var(--lu-sup);color:var(--lu-txt);text-align:left;cursor:pointer;font:inherit}
.us-p>span>span{display:block;font-size:13px;color:var(--lu-txt2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.us-p b{display:block;font-size:14.5px;font-weight:600}
.us-id{min-width:0}.us-id b{font-size:16px!important}.us-id small{margin-left:8px;font-size:11.5px;font-weight:500;color:var(--lu-txt3)}
.us-av{position:relative;width:46px;height:46px;border-radius:50%;display:grid;place-items:center;font:600 15px var(--pl-titulo,sans-serif);color:#fff;background:#343D53}
.us-av.uso,.us-av.on{background:linear-gradient(135deg,#B71520 50%,#214FC2 50%)}
.us-led{display:inline-block;width:10px;height:10px;border-radius:50%;background:#6F7789;flex:none}
.us-led.on{background:#7FA6FF}.us-led.uso{background:#3D7BFF;box-shadow:0 0 10px #3D7BFF;animation:usLed 1.8s ease-in-out infinite}
.us-av .us-led{position:absolute;right:-1px;bottom:1px;width:13px;height:13px;border:2px solid var(--lu-sup)}
@keyframes usLed{50%{opacity:.45}}
.us-st b.uso{color:#7FA6FF}html:not(.dark) .us-st b.uso{color:#214FC2}.us-st b.off,.us-log b{color:var(--lu-txt2);font-weight:500!important}
.us-tt{display:flex!important;align-items:baseline;justify-content:space-between;gap:10px;margin-bottom:7px}.us-tt b{font:600 19px var(--pl-titulo,sans-serif)!important;color:var(--lu-txt);font-variant-numeric:tabular-nums}.us-tt small{font-size:12px;color:var(--lu-txt3);text-align:right;white-space:normal}
.us-ir{font-size:20px;color:var(--lu-txt3)}
.us-tab{margin-top:14px}.us-tab summary,.us-frase{font-size:14px;color:var(--lu-txt2)}.us-tab summary{cursor:pointer;min-height:44px;display:flex;align-items:center}
.us-frase{display:flex;align-items:center;gap:9px;margin:-4px 0 16px}.us-frase b{color:var(--lu-txt)}
.us-nota{margin:16px 0 0;max-width:78ch;font-size:13px;line-height:1.55}
.us-det{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:14px}.us-larga{grid-column:1/-1}.us-card>h2{margin:0 0 16px}
.us-plot{position:relative;height:180px;margin:20px 0 0 52px;border-bottom:1px solid var(--lu-borda);background:linear-gradient(var(--lu-borda),var(--lu-borda)) 0 0/100% 1px no-repeat,linear-gradient(var(--lu-borda),var(--lu-borda)) 0 50%/100% 1px no-repeat}
.us-gl{position:absolute;right:calc(100% + 8px);transform:translateY(50%);font-size:12px;color:var(--lu-txt3);white-space:nowrap}
.us-cols{position:absolute;inset:0;display:flex;gap:2px}
.us-col{flex:1;min-width:0;padding:0;border:0;background:none;display:flex;align-items:flex-end;justify-content:center;cursor:pointer;border-radius:3px}
.us-col i{display:block;width:min(100%,20px);border-radius:4px 4px 0 0;background:#3D7BFF;transform-origin:bottom;animation:usSobe .5s calc(var(--i)*12ms) cubic-bezier(.23,1,.32,1) backwards;transition:opacity .16s}
.us-cols:hover .us-col i{opacity:.45}.us-cols .us-col:hover i,.us-cols .us-col:focus-visible i{opacity:1}
@keyframes usSobe{from{transform:scaleY(0)}}
.us-eixo{display:flex;justify-content:space-between;margin:7px 0 0 52px;font-size:12px;color:var(--lu-txt3)}
.us-dica{margin:12px 0 0;font-size:14px;color:var(--lu-txt2)}.us-dica::first-letter{text-transform:uppercase}
.us-areas{list-style:none;margin:0;padding:0;display:grid;gap:13px}.us-areas li{display:grid;grid-template-columns:minmax(96px,130px) 1fr 62px 38px;align-items:center;gap:10px;font-size:14px}.us-areas b{text-align:right;font-variant-numeric:tabular-nums}.us-areas small{text-align:right;color:var(--lu-txt3);font-size:12px}
.us-dia+.us-dia{margin-top:18px}.us-dia h3{display:flex;justify-content:space-between;gap:12px;margin:0 0 4px;font-size:14px;font-weight:600}.us-dia h3 span::first-letter{text-transform:uppercase}
.us-ac{display:grid;grid-template-columns:130px 1fr 100px 70px;gap:12px;align-items:center;padding:9px 6px;border-top:1px solid var(--lu-borda);font-size:14px}.us-ac b{font-weight:500;font-variant-numeric:tabular-nums}.us-ac span,.us-ac small{color:var(--lu-txt2)}.us-ac small{font-size:13px}.us-ac em{font-style:normal;text-align:right;font-variant-numeric:tabular-nums}
#usAviso{position:fixed;inset:0;z-index:99980;display:grid;place-items:center;padding:16px;overflow:auto;background:rgba(9,12,21,.86);font-family:var(--pl-fonte,system-ui,sans-serif)}
.us-dlg{width:min(640px,100%);padding:26px;border-radius:12px;border:1px solid rgba(255,255,255,.12);color:#EEF1F7;background:linear-gradient(90deg,#F5222D 50%,#3D7BFF 50%) 0 0/100% 3px no-repeat,#141A29;box-shadow:0 30px 80px rgba(0,0,0,.5)}
.us-dlg h2{margin:0 0 10px;font:600 23px/1.2 var(--pl-titulo,sans-serif);text-wrap:balance}.us-dlg p{margin:0 0 16px;font-size:15px;line-height:1.55;color:#C9CEDB}.us-ve{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-bottom:20px}.us-ve b{font-size:15px}.us-ve ul{margin:8px 0 0;padding-left:18px;font-size:14px;line-height:1.55;color:#C9CEDB;list-style:disc}.us-dlg .us-err{color:#FF8C92}
.us-dlg .l2-btn-pri{min-height:44px;padding:0 22px;border-radius:8px;font-weight:600;font-size:15px;cursor:pointer}
@media(max-width:1180px){.us-p{grid-template-columns:46px 1fr 1fr 12px;gap:12px 16px}.us-log{display:none}.us-tp{grid-column:2/4}.us-ir{grid-row:1;grid-column:4}}
@media(max-width:900px){.us-det{grid-template-columns:minmax(0,1fr)}}
@media(max-width:640px){.us-kpis{grid-template-columns:1fr 1fr!important}.us-kpis>:last-child{grid-column:1/-1}.us-p{grid-template-columns:46px minmax(0,1fr) 12px;padding:14px}.us-st,.us-tp{grid-column:2/4}.us-ir{grid-column:3}.us-ve{grid-template-columns:1fr;gap:14px}.us-ac{grid-template-columns:1fr auto;gap:2px 12px}.us-ac small{grid-row:2;grid-column:2;text-align:right}.us-ac em{grid-row:1;grid-column:2}.us-dlg{padding:20px}}
@media(prefers-reduced-motion:reduce){.us-led,.us-col i{animation:none!important}}`;
    document.head.appendChild(s);
  }

  /* ---------------- entrada ---------------- */
  function botao() {
    const nav = document.querySelector('#appHeaderPrincipal nav'); if (!nav || $('nav-area-usuarios') || !sit || !sit.admin) return;
    const b = document.createElement('button'); b.type = 'button'; b.id = 'nav-area-usuarios'; b.className = 'px-3.5 py-1.5 rounded-lg border transition flex items-center gap-1.5 main-area-inactive';
    b.innerHTML = '<span class="lu-nav-rotulo"><svg class="lu-nav-ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.4"/><path d="M2.8 20c.5-3.6 3-5.6 6.2-5.6s5.7 2 6.2 5.6"/><path d="M15.5 4.900a3.2 3.2 0 0 1 0 6.200M17.6 14.700c2 .7 3.3 2.5 3.6 5.3"/></svg><span>Usuários</span></span>';
    b.onclick = () => window.irParaAreaPrincipal('usuarios');
    nav.insertBefore(b, $('nav-area-ajustes'));
  }
  async function conferir() {
    const sb = cli(); if (!sb || !uid) return;
    const r = await sb.rpc('uso_situacao').then((x) => x, () => ({}));
    if (r.data) { sit = r.data; estilo(); if (!sit.ciente) avisar(); else { ult = ult || Date.now(); tique(); } }
  }
  async function entrar() {
    const novo = window.SYNC && window.SYNC.uid(); if (!novo || novo === uid) return;
    uid = novo; sit = null; Q = meu = det = sel = cur = null; T = { l: [], s: {} };
    try { const v = JSON.parse(localStorage.getItem(K + uid) || 'null'); if (v && Array.isArray(v.l)) T = { l: v.l.filter((x) => Date.now() - x.fim < 30 * 864e5), s: v.s || {} }; } catch (e) { /* começa vazio */ }
    ult = Date.now(); await conferir();
    let n = 0; const iv = setInterval(() => { botao(); if ($('nav-area-usuarios') && $('nav-area-ajustes') || ++n > 40 || (sit && !sit.admin)) clearInterval(iv); }, 500);
  }
  addEventListener('gr-sync-pronto', entrar);
  addEventListener('online', () => { if (uid && !sit) conferir(); else enviar(); });
  entrar();
  setInterval(tique, 1000);
  window.GUsuarios = { mostrar, buscar, estado: () => ({ usando, situacao: sit, hoje: segHoje(), area: areaAgora() }) };
})();
