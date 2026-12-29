/* =====================================================================
 * FOLHA EM BRANCO + BIZUÁRIO EM PONTOS (08/12/2026)
 * Fluxo da revisão: 1) folha em branco (de memória, sem consulta, tela cheia)
 *                   2) correção com o bizuário (caneta vermelha + checklist de pontos)
 *                   3) salvar: texto, correção, observações, marcações e percentual
 * Tabelas no Supabase: bizuario_pontos e folhas (RLS por usuário).
 * API: window.FolhaBranca.painel(), window.FolhaBranca.nova({ idTopico })
 * ===================================================================== */
(function () {
  'use strict';
  if (window.FolhaBranca) return;

  /* ------------------------------------------------------------------ utilidades */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cli = () => { try { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; } catch (e) { return null; } };
  const hojeISO = () => { const d = DIA_ESTUDO.agora(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const dataBR = (iso) => { if (!iso) return ''; const p = String(iso).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso; };
  const mmss = (s) => { s = Math.max(0, Math.floor(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  function aviso(msg, erro) {
    try { if (typeof notificar === 'function') { notificar(msg, !!erro); return; } } catch (e) { /* ignora */ }
    alert(msg);
  }
  let UID = null;
  async function uid() {
    if (UID) return UID;
    const c = cli(); if (!c) return null;
    try { const r = await c.auth.getSession(); UID = (r && r.data && r.data.session && r.data.session.user && r.data.session.user.id) || null; } catch (e) { UID = null; }
    return UID;
  }

  /* Correção em HTML: só passa o que a folha usa (texto, quebras, cor, riscado, negrito). */
  function limparHTML(html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = String(html || '');
    const OK = { DIV: 1, P: 1, BR: 1, SPAN: 1, S: 1, STRIKE: 1, B: 1, STRONG: 1, FONT: 1, U: 1 };
    (function andar(no) {
      Array.from(no.childNodes).forEach((f) => {
        if (f.nodeType === 3) return;
        if (f.nodeType !== 1 || !OK[f.tagName]) { f.replaceWith(document.createTextNode(f.textContent || '')); return; }
        const cor = f.style && f.style.color; const deco = f.style && f.style.textDecoration; const fcor = f.getAttribute('color');
        const fbp = f.getAttribute('data-fbp'); const fbw = f.style && f.style.fontWeight;
        Array.from(f.attributes).forEach((a) => f.removeAttribute(a.name));
        if (fbp && /^[\w-]+$/.test(fbp)) f.setAttribute('data-fbp', fbp); // marca dos pontos copiados do checklist
        if (fbw) f.style.fontWeight = fbw;
        if (cor) f.style.color = cor;
        if (deco) f.style.textDecoration = deco;
        if (fcor && /^#?[0-9a-z]+$/i.test(fcor)) f.setAttribute('color', fcor);
        andar(f);
      });
    })(tpl.content);
    return tpl.innerHTML;
  }
  const textoParaHTML = (t) => esc(t).replace(/\n/g, '<br>');

  /* ------------------------------------------------------------------ estilos */
  const CSS = `
  #fbx{position:fixed;inset:0;z-index:9000;background:#161B29;color:#e7e9ee;font-family:Inter,system-ui,sans-serif;display:flex;flex-direction:column}
  #fbx *{box-sizing:border-box}
  #fbx button{font:inherit;cursor:pointer}
  #fbx .fb-top{display:flex;align-items:center;gap:10px;padding:10px 16px;border-bottom:1px solid #262b36;background:#141821;flex-wrap:wrap}
  #fbx .fb-top h2{margin:0;font-size:16px;font-weight:700;flex:1;min-width:180px}
  #fbx .fb-btn{border:1px solid #333a48;background:#262E41;color:#e7e9ee;border-radius:8px;padding:8px 12px;font-size:13px;font-weight:600;min-height:38px}
  #fbx .fb-btn:hover{background:#252d3e}
  #fbx .fb-pri{background:#2b5bd7;border-color:#2b5bd7;color:#fff}
  #fbx .fb-pri:hover{background:#2450bf}
  #fbx .fb-red{background:#b42318;border-color:#b42318;color:#fff}
  #fbx .fb-body{flex:1;overflow:auto;padding:16px}
  #fbx .fb-wrap{max-width:1100px;margin:0 auto}
  #fbx .fb-muted{color:#9aa3b2;font-size:12.5px}
  #fbx table{width:100%;border-collapse:collapse;font-size:13px}
  #fbx th,#fbx td{padding:8px 10px;border-bottom:1px solid #2C3447;text-align:left;vertical-align:middle}
  #fbx th{color:#9aa3b2;font-weight:600;font-size:12px}
  #fbx .fb-tag{display:inline-block;padding:2px 7px;border-radius:6px;font-size:11px;font-weight:700}
  #fbx .t-hoje{background:#3a2a06;color:#f7c948}
  #fbx .t-atr{background:#3b1013;color:#ff8a8a}
  #fbx .t-ok{background:#0f2e1d;color:#7ee2a8}
  #fbx .fb-acts{display:flex;gap:6px;flex-wrap:wrap}
  #fbx .fb-acts .fb-btn{min-height:32px;padding:5px 10px;font-size:12px}
  #fbx .papel{background:#fdfcf8;color:#111;border-radius:10px;min-height:60vh;padding:28px 32px;font-size:17px;line-height:1.65;outline:none;border:0;width:100%;resize:none;font-family:Inter,system-ui,sans-serif}
  #fbx .fb-timer{font-variant-numeric:tabular-nums;font-size:20px;font-weight:700;padding:4px 10px;border-radius:8px;background:#262E41}
  #fbx .fb-timer.fim{background:#b42318;color:#fff}
  #fbx .fb-dicas{background:#1D2433;border:1px solid #262b36;border-radius:10px;padding:10px 14px;margin-bottom:12px;font-size:13px}
  #fbx .fb-grid{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:14px}
  #fbx .fb-grid > div:first-child{position:sticky;top:0;align-self:start}
  @media (max-width:900px){#fbx .fb-grid{grid-template-columns:minmax(0,1fr)}#fbx .fb-grid > div:first-child{position:static}}
  #fbx .fb-card{background:#1D2433;border:1px solid #262b36;border-radius:10px;padding:12px}
  #fbx .fb-ponto{border-top:1px solid #2C3447;padding:9px 0}
  #fbx .fb-ponto .tt{font-weight:700;font-size:13.5px}
  #fbx .fb-ponto .ct{font-size:13px;color:#c9ced8;margin:3px 0 7px;white-space:pre-wrap}
  #fbx .fb-seg{display:inline-flex;border:1px solid #333a48;border-radius:8px;overflow:hidden}
  #fbx .fb-seg button{border:0;background:#262E41;color:#cfd4de;padding:6px 10px;font-size:12px;font-weight:600;min-height:32px}
  #fbx .fb-seg button.on-l{background:#1f7a4a;color:#fff}
  #fbx .fb-seg button.on-p{background:#a06a00;color:#fff}
  #fbx .fb-seg button.on-e{background:#b42318;color:#fff}
  #fbx .fb-cap{margin:14px 0 2px;font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#8fb0ff}
  #fbx textarea.fb-obs,#fbx textarea.fb-biz{width:100%;background:#161B29;color:#e7e9ee;border:1px solid #333a48;border-radius:8px;padding:10px;font-size:13.5px;line-height:1.5;font-family:inherit}
  #fbx textarea.fb-biz{min-height:55vh;font-family:ui-monospace,Menlo,monospace;font-size:13px}
  #fbx .fb-pct{font-size:28px;font-weight:800}
  #fbx .fb-aviso{background:#3a2a06;color:#f7c948;border-radius:8px;padding:8px 12px;font-size:13px;margin-bottom:10px}
  #fbx .papel-html{background:#fdfcf8;color:#111;border-radius:10px;padding:22px 26px;font-size:16px;line-height:1.6;min-height:40vh;outline:none}
  #fbx label.fb-chk{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:#cfd4de}
  /* checklist do bizuário (lado a lado com a folha) */
  #fbx .fb-lista{max-height:calc(100vh - 150px);overflow:auto;padding-right:4px}
  @media (max-width:900px){#fbx .fb-lista{max-height:none}}
  #fbx .fb-item{display:flex;gap:10px;align-items:flex-start;border-top:1px solid #2C3447;padding:9px 6px;border-radius:6px}
  #fbx .fb-item.ok{background:rgba(31,122,74,.12)}
  #fbx .fb-item.ok .tt{color:#9fe3bd}
  #fbx .fb-item.ver{background:rgba(200,30,30,.14)}
  #fbx .fb-item.ver .tt,#fbx .fb-item.ver .ct{color:#ff9b9b}
  #fbx .fb-item .tx{flex:1;min-width:0}
  #fbx .fb-item .tt{font-weight:700;font-size:13.5px}
  #fbx .fb-item .ct{font-size:13px;color:#c9ced8;margin-top:3px;white-space:pre-wrap}
  #fbx .fb-mk{display:flex;gap:6px;flex-shrink:0}
  #fbx .fb-mk button{width:36px;height:36px;border-radius:8px;border:1.5px solid #3a4152;background:#262E41;color:#8a93a4;display:flex;align-items:center;justify-content:center;padding:0}
  #fbx .fb-mk button svg{width:18px;height:18px}
  #fbx .fb-mk button.b-ok.on{background:#1f7a4a;border-color:#1f7a4a;color:#fff}
  #fbx .fb-mk button.b-ver.on{background:#c81e1e;border-color:#c81e1e;color:#fff}
  #fbx .fb-mk button.b-ok:hover{border-color:#1f7a4a}
  #fbx .fb-mk button.b-ver:hover{border-color:#c81e1e}
  `;
  const ICO_OK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const ICO_VER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 6.5v7"/><circle cx="12" cy="17.6" r="0.6" fill="currentColor"/></svg>';

  /* ------------------------------------------------------------------ estado do módulo */
  let RAIZ = null;
  const S = { topicos: [], revisoes: [], pontos: [], folha: null, timer: null, inicio: 0, alvo: 600, acumulado: 0 };

  function montar() {
    if (RAIZ) return RAIZ;
    if (!document.getElementById('fbx-css')) { const st = document.createElement('style'); st.id = 'fbx-css'; st.textContent = CSS; document.head.appendChild(st); }
    RAIZ = document.createElement('div'); RAIZ.id = 'fbx'; RAIZ.setAttribute('role', 'dialog'); RAIZ.setAttribute('aria-label', 'Folha em branco');
    document.body.appendChild(RAIZ);
    return RAIZ;
  }
  function fechar() {
    pararTimer();
    if (document.fullscreenElement) { try { document.exitFullscreen(); } catch (e) { /* ignora */ } }
    if (RAIZ) { RAIZ.remove(); RAIZ = null; }
  }
  function tela(titulo, botoesTopo, corpo) {
    const r = montar();
    r.innerHTML = '<div class="fb-top"><h2>' + esc(titulo) + '</h2>' + (botoesTopo || '') +
      '<button type="button" class="fb-btn" data-fb="fechar" aria-label="Fechar">Fechar</button></div>' +
      '<div class="fb-body"><div class="fb-wrap">' + corpo + '</div></div>';
    return r;
  }

  /* ------------------------------------------------------------------ dados */
  async function carregarTopicos() {
    const c = cli(); if (!c) throw new Error('Supabase não conectado.');
    const [t, r, f, p] = await Promise.all([
      c.from('topicos').select('id,materia,topico,status,total_banco,aproveitamento').eq('status', 'Ativo'),
      c.from('revisoes').select('id_topico,data_prevista_atual,status').not('status', 'ilike', 'conclu%'),
      c.from('folhas').select('id_topico,data_folha,percentual,status').eq('excluida', false).order('data_folha', { ascending: false }),
      c.from('bizuario_pontos').select('id_topico,origem').eq('ativo', true)
    ]);
    if (t.error) throw t.error;
    const hoje = hojeISO();
    const venc = {}; (r.data || []).forEach((x) => { const d = String(x.data_prevista_atual || ''); if (!d) return; if (!venc[x.id_topico] || d < venc[x.id_topico]) venc[x.id_topico] = d; });
    const ult = {}; (f.data || []).forEach((x) => { if (!ult[x.id_topico]) ult[x.id_topico] = x; });
    const npt = {}; const rasc = {}; (p.data || []).forEach((x) => { npt[x.id_topico] = (npt[x.id_topico] || 0) + 1; if (x.origem === 'rascunho') rasc[x.id_topico] = true; });
    S.topicos = (t.data || []).filter((x) => x.materia !== 'Lei Seca').map((x) => ({
      id: x.id, materia: x.materia, topico: x.topico, banco: Number(x.total_banco || 0), aprov: Number(x.aproveitamento || 0),
      vence: venc[x.id] || '', ultima: ult[x.id] || null, pontos: npt[x.id] || 0, rascunho: !!rasc[x.id],
      situacao: venc[x.id] ? (venc[x.id] < hoje ? 'atrasada' : (venc[x.id] === hoje ? 'hoje' : '')) : ''
    })).sort((a, b) => b.banco - a.banco || a.topico.localeCompare(b.topico));
  }
  async function carregarPontos(idTopico) {
    const c = cli();
    const { data, error } = await c.from('bizuario_pontos').select('*').eq('id_topico', idTopico).eq('ativo', true).order('ordem', { ascending: true });
    if (error) throw error;
    S.pontos = data || [];
    return S.pontos;
  }
  async function folhasDoTopico(idTopico) {
    const c = cli();
    const { data, error } = await c.from('folhas').select('*').eq('id_topico', idTopico).eq('excluida', false).order('criado_em', { ascending: false });
    if (error) throw error;
    return data || [];
  }
  const topicoPorId = (id) => S.topicos.find((t) => t.id === id) || null;
  const rascunhoDe = (id) => { try { return (window.FB_RASCUNHOS && window.FB_RASCUNHOS[id]) || ''; } catch (e) { return ''; } };

  /* ------------------------------------------------------------------ 1. painel */
  async function painel() {
    tela('Folha em Branco', '', '<p class="fb-muted">Carregando tópicos…</p>');
    try { await carregarTopicos(); } catch (e) { tela('Folha em Branco', '', '<p class="fb-aviso">Não consegui carregar os tópicos: ' + esc(e.message || e) + '</p>'); return; }
    const linhas = S.topicos.map((t, i) => {
      const sit = t.situacao === 'atrasada' ? '<span class="fb-tag t-atr">Atrasada</span>' : t.situacao === 'hoje' ? '<span class="fb-tag t-hoje">Hoje</span>' : (t.vence ? '<span class="fb-muted">' + dataBR(t.vence) + '</span>' : '');
      const ult = t.ultima ? (dataBR(t.ultima.data_folha) + (t.ultima.status === 'corrigida' ? ' · ' + Math.round(Number(t.ultima.percentual || 0)) + '%' : ' · sem correção')) : '<span class="fb-muted">nenhuma</span>';
      const piz = t.pontos ? (t.pontos + ' pontos' + (t.rascunho ? ' <span class="fb-tag t-hoje">rascunho</span>' : '')) : (rascunhoDe(t.id) ? '<span class="fb-tag t-hoje">rascunho pronto para conferir</span>' : '<span class="fb-muted">vazio</span>');
      return '<tr><td>' + (i + 1) + '</td><td><div style="font-weight:600">' + esc(t.topico) + '</div><div class="fb-muted">' + esc(t.materia) + ' · ' + t.banco + ' questões no banco</div></td>' +
        '<td>' + sit + '</td><td>' + ult + '</td><td>' + piz + '</td><td><div class="fb-acts">' +
        '<button type="button" class="fb-btn fb-pri" data-fb="nova" data-id="' + esc(t.id) + '">Nova folha</button>' +
        '<button type="button" class="fb-btn fb-pri" data-fb="painelideias" data-id="' + esc(t.id) + '" title="Folha em branco em mapa de ideias, com fala e correção por IA">Painel</button>' +
        '<button type="button" class="fb-btn" data-fb="biz" data-id="' + esc(t.id) + '">Bizuário</button>' +
        '<button type="button" class="fb-btn" data-fb="hist" data-id="' + esc(t.id) + '">Histórico</button></div></td></tr>';
    }).join('');
    tela('Folha em Branco', '',
      '<p class="fb-muted" style="margin:0 0 12px">Ordem do Gestor: tópicos com mais questões no banco primeiro. Na revisão: <b>folha</b> (sozinho) → <b>correção</b> (bizuário, caneta vermelha) → <b>questões</b> → <b>cartões dos erros</b> <b>Painel</b>: a mesma folha em mapa de ideias ligadas, com fala e correção pela IA.</p>' +
      '<div class="fb-card" style="padding:0;overflow-x:auto"><table><thead><tr><th>#</th><th>Tópico</th><th>Revisão</th><th>Última folha</th><th>Bizuário</th><th></th></tr></thead><tbody>' + linhas + '</tbody></table></div>');
  }

  /* ------------------------------------------------------------------ 2. escrita */
  function pararTimer() { if (S.timer) { clearInterval(S.timer); S.timer = null; } }
  function segundosEscritos() { return S.acumulado + (S.inicio ? (Date.now() - S.inicio) / 1000 : 0); }
  const RASC = (id) => 'FB_RASCUNHO_' + id;

  async function nova(opts) {
    const idTopico = opts && opts.idTopico;
    if (!S.topicos.length) { try { await carregarTopicos(); } catch (e) { aviso('Não consegui carregar os tópicos: ' + (e.message || e), true); return; } }
    const t = topicoPorId(idTopico); if (!t) { aviso('Tópico não encontrado.', true); return; }
    let pistas = [];
    try {
      const fs = await folhasDoTopico(t.id); const pts = await carregarPontos(t.id);
      const ult = fs.find((f) => f.status === 'corrigida');
      if (ult) pistas = pts.filter((p) => ult.marcacoes && (ult.marcacoes[p.id] === 'esqueci' || ult.marcacoes[p.id] === 'parcial')).map((p) => p.titulo).filter(Boolean);
    } catch (e) { /* segue sem pistas */ }
    let salvo = ''; try { salvo = localStorage.getItem(RASC(t.id)) || ''; } catch (e) { /* ignora */ }
    S.folha = { id: null, idTopico: t.id, materia: t.materia, topico: t.topico, tipo: (opts && opts.tipo) || 'revisao' };
    S.acumulado = 0; S.inicio = 0; S.alvo = 600;
    const dicas = pistas.length
      ? '<div class="fb-dicas"><b>Comece por aqui</b> (pontos que ficaram em vermelho na última folha): ' + pistas.map(esc).join(' · ') + '</div>'
      : '';
    tela(t.topico,
      '<span class="fb-timer" id="fbTimer" aria-live="polite">10:00</span>' +
      '<button type="button" class="fb-btn" data-fb="tela">Tela cheia</button>' +
      '<button type="button" class="fb-btn fb-pri" data-fb="corrigir">Terminar e corrigir</button>',
      '<p class="fb-muted" style="margin:0 0 10px">Escreva tudo o que lembrar, sem consultar nada. Colar está desativado. O cronômetro começa na primeira tecla.</p>' + dicas +
      '<textarea id="fbTexto" class="papel" spellcheck="false" placeholder="Folha em branco…" aria-label="Folha em branco">' + esc(salvo) + '</textarea>');
    const ta = document.getElementById('fbTexto');
    ta.addEventListener('paste', (e) => { e.preventDefault(); aviso('Na folha em branco não dá para colar: escreva de memória.', true); });
    ta.addEventListener('drop', (e) => e.preventDefault());
    ta.addEventListener('input', () => {
      if (!S.inicio && !S.timer) iniciarTimer();
      try { localStorage.setItem(RASC(t.id), ta.value); } catch (e) { /* ignora */ }
    });
    ta.focus();
    try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen(); } catch (e) { /* o navegador pode recusar sem clique */ }
  }
  function iniciarTimer() {
    S.inicio = Date.now();
    pararTimer();
    S.timer = setInterval(() => {
      const el = document.getElementById('fbTimer'); if (!el) return;
      const resta = S.alvo - segundosEscritos();
      if (resta > 0) { el.textContent = mmss(resta); el.classList.remove('fim'); }
      else { el.textContent = 'Tempo! +' + mmss(-resta); el.classList.add('fim'); }
    }, 500);
  }

  async function irParaCorrecao() {
    const ta = document.getElementById('fbTexto'); if (!ta) return;
    const texto = ta.value.trim();
    if (!texto && !confirmarVazio()) return;
    const seg = Math.round(segundosEscritos()); pararTimer(); S.acumulado = seg; S.inicio = 0;
    if (document.fullscreenElement) { try { await document.exitFullscreen(); } catch (e) { /* ignora */ } }
    S.folha.texto = ta.value; S.folha.segundos = seg; S.folha.marcacoes = {}; S.folha.observacoes = '';
    S.folha.correcao = textoParaHTML(ta.value);
    // salva já a versão escrita (antes de corrigir), para nunca perder a folha
    const ok = await salvarFolha('escrita');
    if (ok) { try { localStorage.removeItem(RASC(S.folha.idTopico)); } catch (e) { /* ignora */ } }
    await telaCorrecao();
  }
  function confirmarVazio() { return confirm('A folha está vazia. Seguir para a correção assim mesmo?'); }

  /* ------------------------------------------------------------------ 3. correção */
  function calcular() {
    const pts = S.pontos; const m = S.folha.marcacoes || {};
    let l = 0; pts.forEach((p) => { if (m[p.id] === 'lembrei') l += 1; else if (m[p.id] === 'parcial') l += 0.5; });
    const marcados = pts.filter((p) => m[p.id]).length;
    return { total: pts.length, lembrados: l, pct: pts.length ? Math.round((l / pts.length) * 1000) / 10 : 0, marcados };
  }
  function blocoPontos() {
    if (!S.pontos.length) return rascunhoDe(S.folha.idTopico)
      ? '<p class="fb-aviso">Há um rascunho de bizuário para este tópico. Clique em "Editar bizuário", confira os pontos com a apostila e salve: a lista aparece aqui.</p>'
      : '<p class="fb-aviso">Este tópico ainda não tem bizuário em pontos. Corrija pelo PDF do bizuário e cadastre os pontos em "Editar bizuário".</p>';
    /* Checklist: check = lembrei/domino; vermelho = não lembrei ou tenho dificuldade (vai para a folha em vermelho).
       Marcações "parcial" de folhas antigas aparecem como vermelho. */
    let cap = null; const m = S.folha.marcacoes || {};
    return S.pontos.map((p) => {
      let h = '';
      if (p.capitulo !== cap) { cap = p.capitulo; h += '<div class="fb-cap">' + esc(cap) + '</div>'; }
      const v = m[p.id] || '';
      const ok = v === 'lembrei'; const ver = v === 'esqueci' || v === 'parcial';
      h += '<div class="fb-item' + (ok ? ' ok' : ver ? ' ver' : '') + '"><div class="fb-mk" role="group" aria-label="Marcação do ponto">' +
        '<button type="button" class="b-ok' + (ok ? ' on' : '') + '" data-fb="marca" data-id="' + p.id + '" data-v="lembrei" aria-pressed="' + ok + '" title="Lembrei / domino">' + ICO_OK + '</button>' +
        '<button type="button" class="b-ver' + (ver ? ' on' : '') + '" data-fb="marca" data-id="' + p.id + '" data-v="esqueci" aria-pressed="' + ver + '" title="Não lembrei / dificuldade: vai para a folha em vermelho">' + ICO_VER + '</button></div>' +
        '<div class="tx"><div class="tt">' + esc(p.titulo || '(sem título)') + '</div>' + (p.conteudo ? '<div class="ct">' + esc(p.conteudo) + '</div>' : '') + '</div></div>';
      return h;
    }).join('');
  }
  function resumoHTML() {
    const r = calcular();
    const m = S.folha.marcacoes || {};
    const nVer = S.pontos.filter((p) => m[p.id] === 'esqueci' || m[p.id] === 'parcial').length;
    return '<div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap"><span class="fb-pct">' + r.pct.toFixed(0) + '%</span><span class="fb-muted">' +
      String(r.lembrados).replace('.', ',') + ' de ' + r.total + ' com check · ' + nVer + ' em vermelho · ' + (r.total - r.marcados) + ' sem marcar</span></div>';
  }
  async function telaCorrecao() {
    try { await carregarPontos(S.folha.idTopico); } catch (e) { S.pontos = []; }
    const rasc = S.pontos.some((p) => p.origem === 'rascunho');
    tela('Correção · ' + S.folha.topico,
      '<button type="button" class="fb-btn fb-red" data-fb="caneta" aria-pressed="true" id="fbCaneta">Caneta vermelha: ligada</button>' +
      '<button type="button" class="fb-btn" data-fb="riscar">Riscar errado</button>' +
      '<button type="button" class="fb-btn" data-fb="bizeditar" data-id="' + esc(S.folha.idTopico) + '">Editar bizuário</button>' +
      '<button type="button" class="fb-btn fb-pri" data-fb="salvar">Salvar correção</button>',
      (rasc ? '<div class="fb-aviso">Este bizuário é um rascunho: confira os pontos com a sua apostila e ajuste em "Editar bizuário".</div>' : '') +
      '<div class="fb-grid"><div>' +
      '<p class="fb-muted" style="margin:0 0 8px">Tempo escrevendo: ' + mmss(S.folha.segundos || 0) + '. O que você marcar em vermelho no bizuário entra sozinho no fim da folha, em "Para revisar". Com a caneta vermelha ligada, o que você digitar fica em vermelho. Selecione um trecho e use "Riscar errado" para marcar o que estava errado.</p>' +
      '<div id="fbCorrecao" class="papel-html" contenteditable="true" spellcheck="false" aria-label="Folha para correção">' + limparHTML(S.folha.correcao) + '</div>' +
      '<div class="fb-card" style="margin-top:12px"><div style="font-weight:700;margin-bottom:6px">Observações</div>' +
      '<textarea id="fbObs" class="fb-obs" rows="4" placeholder="O que confundi, o que preciso rever, ligações que faltaram…">' + esc(S.folha.observacoes || '') + '</textarea></div>' +
      '</div><div><div class="fb-card"><div id="fbResumo">' + resumoHTML() + '</div>' +
      '<div class="fb-muted" style="margin-top:4px">Leia cada ponto. Check: lembrei ou domino. Vermelho: não lembrei ou tenho dificuldade (vai para a folha). Clique de novo para desmarcar.</div>' +
      '<div id="fbPontos" class="fb-lista">' + blocoPontos() + '</div></div></div></div>');
    const ed = document.getElementById('fbCorrecao');
    ed.addEventListener('paste', (e) => { e.preventDefault(); const t = (e.clipboardData || window.clipboardData).getData('text'); document.execCommand('insertText', false, t); });
    ed.addEventListener('focus', aplicarCaneta);
    ed.addEventListener('keydown', () => { if (S.canetaLigada !== false) aplicarCaneta(); });
    S.canetaLigada = true;
  }
  function aplicarCaneta() {
    try { document.execCommand('styleWithCSS', false, true); document.execCommand('foreColor', false, S.canetaLigada === false ? '#111111' : '#c81e1e'); } catch (e) { /* ignora */ }
  }
  function alternarCaneta() {
    S.canetaLigada = S.canetaLigada === false;
    const b = document.getElementById('fbCaneta');
    if (b) { b.textContent = 'Caneta vermelha: ' + (S.canetaLigada ? 'ligada' : 'desligada'); b.classList.toggle('fb-red', S.canetaLigada); b.setAttribute('aria-pressed', String(S.canetaLigada)); }
    const ed = document.getElementById('fbCorrecao'); if (ed) { ed.focus(); aplicarCaneta(); }
  }
  function riscar() {
    const ed = document.getElementById('fbCorrecao'); if (!ed) return;
    const sel = window.getSelection(); if (!sel || sel.isCollapsed || !ed.contains(sel.anchorNode)) { aviso('Selecione o trecho errado na folha antes de riscar.', true); return; }
    try { document.execCommand('styleWithCSS', false, true); document.execCommand('strikeThrough'); } catch (e) { /* ignora */ }
  }
  /* Ponto marcado em vermelho no checklist = cópia automática no fim da folha, na seção "Para revisar",
     na ordem do bizuário. Desmarcou ou trocou para check = a cópia sai da folha. */
  function sincronizarVermelho(id, ligar) {
    const ed = document.getElementById('fbCorrecao'); if (!ed) return;
    const p = S.pontos.find((x) => x.id === id); if (!p) return;
    const atual = ed.querySelector('[data-fbp="p-' + id + '"]');
    if (ligar) {
      if (atual) return;
      let cab = ed.querySelector('[data-fbp="cab"]');
      if (!cab) {
        const esp = document.createElement('div'); esp.setAttribute('data-fbp', 'esp'); esp.appendChild(document.createElement('br'));
        cab = document.createElement('div'); cab.setAttribute('data-fbp', 'cab'); cab.style.color = '#c81e1e'; cab.style.fontWeight = '700';
        cab.textContent = 'Para revisar';
        ed.appendChild(esp); ed.appendChild(cab);
      }
      const d = document.createElement('div'); d.setAttribute('data-fbp', 'p-' + id); d.style.color = '#c81e1e';
      d.textContent = '• ' + (p.titulo ? p.titulo + (p.conteudo ? ': ' : '') : '') + (p.conteudo || '');
      // mantém a ordem do bizuário: entra antes do próximo ponto vermelho que já está na folha
      const pos = S.pontos.findIndex((x) => x.id === id);
      let antes = null;
      for (let i = pos + 1; i < S.pontos.length && !antes; i++) antes = ed.querySelector('[data-fbp="p-' + S.pontos[i].id + '"]');
      if (antes) antes.parentNode.insertBefore(d, antes); else ed.appendChild(d);
    } else {
      if (atual) atual.remove();
      if (!ed.querySelector('[data-fbp^="p-"]')) ed.querySelectorAll('[data-fbp="cab"],[data-fbp="esp"]').forEach((n) => n.remove());
    }
    S.folha.correcao = limparHTML(ed.innerHTML);
  }
  function inserirPonto(id) {
    S.folha.marcacoes = S.folha.marcacoes || {};
    if (S.folha.marcacoes[id] !== 'esqueci') marcar(id, 'esqueci'); else sincronizarVermelho(id, true);
  }
  function marcar(id, v) {
    S.folha.marcacoes = S.folha.marcacoes || {};
    const antes = S.folha.marcacoes[id];
    const mesmo = antes === v || (v === 'esqueci' && antes === 'parcial');
    if (mesmo) delete S.folha.marcacoes[id]; else S.folha.marcacoes[id] = v;
    const novo = S.folha.marcacoes[id];
    sincronizarVermelho(id, novo === 'esqueci' || novo === 'parcial');
    const box = document.getElementById('fbPontos'); const sc = box ? box.scrollTop : 0;
    if (box) box.innerHTML = blocoPontos();
    if (box) box.scrollTop = sc;
    const r = document.getElementById('fbResumo'); if (r) r.innerHTML = resumoHTML();
  }

  async function salvarFolha(status) {
    const c = cli(); if (!c) { aviso('Supabase não conectado: a folha ficou só neste aparelho.', true); return false; }
    await uid();
    const ed = document.getElementById('fbCorrecao'); const obs = document.getElementById('fbObs');
    if (ed) S.folha.correcao = limparHTML(ed.innerHTML);
    if (obs) S.folha.observacoes = obs.value;
    const r = calcular();
    const linha = {
      id_topico: S.folha.idTopico, materia: S.folha.materia, topico: S.folha.topico, tipo: S.folha.tipo,
      segundos_escrita: S.folha.segundos || 0, texto: S.folha.texto || '', correcao_html: S.folha.correcao || '',
      observacoes: S.folha.observacoes || '', marcacoes: S.folha.marcacoes || {}, total_pontos: r.total,
      pontos_lembrados: r.lembrados, percentual: r.pct, status: status, atualizado_em: new Date().toISOString()
    };
    let res;
    if (S.folha.id) res = await c.from('folhas').update(linha).eq('id', S.folha.id).select('id').single();
    else res = await c.from('folhas').insert(Object.assign({ data_folha: hojeISO() }, linha)).select('id').single();
    if (res.error) {
      try { localStorage.setItem('FB_BACKUP_' + Date.now(), JSON.stringify(linha)); } catch (e) { /* ignora */ }
      aviso('Não consegui salvar na nuvem (' + (res.error.message || res.error) + '). Guardei uma cópia neste aparelho.', true);
      return false;
    }
    S.folha.id = res.data.id;
    return true;
  }
  async function salvarCorrecao() {
    const r = calcular();
    if (S.pontos.length && r.marcados < r.total && !confirm('Faltam ' + (r.total - r.marcados) + ' pontos sem marcação (contam como esquecidos). Salvar assim mesmo?')) return;
    const ok = await salvarFolha('corrigida');
    if (ok) { aviso('Folha salva: ' + r.pct.toFixed(0) + '% dos pontos lembrados.'); await historico(S.folha.idTopico); }
  }

  /* ------------------------------------------------------------------ 4. bizuário (editor) */
  /* Formato do texto: "# Capítulo" abre um capítulo; cada linha seguinte é um ponto:
     "Título :: conteúdo do ponto"  (sem "::", a linha inteira vira o título). */
  function pontosParaTexto(pts) {
    let cap = null; const out = [];
    pts.forEach((p) => {
      if (p.capitulo !== cap) { cap = p.capitulo; if (out.length) out.push(''); out.push('# ' + cap); }
      out.push((p.titulo || '') + (p.conteudo ? ' :: ' + p.conteudo.replace(/\n/g, ' ') : ''));
    });
    return out.join('\n');
  }
  function textoParaPontos(txt) {
    let cap = 'Geral'; const out = [];
    String(txt || '').split(/\r?\n/).forEach((l) => {
      const s = l.trim(); if (!s) return;
      if (s.startsWith('#')) { cap = s.replace(/^#+\s*/, '') || 'Geral'; return; }
      const i = s.indexOf('::');
      const titulo = (i >= 0 ? s.slice(0, i) : s).replace(/^[-•*\d.)\s]+/, '').trim();
      const conteudo = i >= 0 ? s.slice(i + 2).trim() : '';
      if (titulo || conteudo) out.push({ capitulo: cap, titulo, conteudo });
    });
    return out;
  }
  async function bizuario(idTopico, voltarParaCorrecao) {
    if (!S.topicos.length) { try { await carregarTopicos(); } catch (e) { /* ignora */ } }
    const t = topicoPorId(idTopico) || { id: idTopico, topico: (S.folha && S.folha.topico) || '', materia: (S.folha && S.folha.materia) || '' };
    let pts = []; try { pts = await carregarPontos(idTopico); } catch (e) { aviso('Não consegui carregar o bizuário: ' + (e.message || e), true); }
    const rascTxt = !pts.length ? rascunhoDe(idTopico) : '';
    const rasc = pts.some((p) => p.origem === 'rascunho') || !!rascTxt;
    tela('Bizuário · ' + t.topico,
      (voltarParaCorrecao ? '<button type="button" class="fb-btn" data-fb="voltarcorr">Voltar à correção</button>' : '<button type="button" class="fb-btn" data-fb="painel">Voltar</button>') +
      '<button type="button" class="fb-btn fb-pri" data-fb="bizsalvar" data-id="' + esc(t.id) + '">Salvar bizuário</button>',
      (rasc ? '<div class="fb-aviso">Rascunho montado pelo Claude: confira cada ponto com a sua apostila. Ao salvar, ele passa a ser seu.</div>' : '') +
      '<p class="fb-muted" style="margin:0 0 8px">Um ponto por linha. <b># Nome do capítulo</b> abre um capítulo (use <b># Geral</b> para a revisão geral). Escreva <b>Título :: conteúdo</b>: o título é curto e o conteúdo é o que não pode faltar. Só o título aparece como pista antes da folha; o conteúdo só aparece na correção.</p>' +
      '<textarea id="fbBiz" class="fb-biz" spellcheck="false" aria-label="Pontos do bizuário">' + esc(rascTxt || pontosParaTexto(pts)) + '</textarea>');
    S._voltarCorrecao = !!voltarParaCorrecao;
  }
  async function salvarBizuario(idTopico) {
    const c = cli(); if (!c) { aviso('Supabase não conectado.', true); return; }
    await uid();
    const t = topicoPorId(idTopico) || { materia: (S.folha && S.folha.materia) || '', topico: (S.folha && S.folha.topico) || '' };
    const novos = textoParaPontos((document.getElementById('fbBiz') || {}).value);
    const antigos = S.pontos.slice();
    // reaproveita o id quando o título é o mesmo (mantém o histórico das marcações)
    const porTitulo = {}; antigos.forEach((p) => { porTitulo[(p.capitulo + '|' + p.titulo).toLowerCase()] = p; });
    const usados = {};
    const linhas = novos.map((n, i) => {
      const k = (n.capitulo + '|' + n.titulo).toLowerCase(); const a = porTitulo[k];
      const base = { id_topico: idTopico, materia: t.materia, topico: t.topico, capitulo: n.capitulo, ordem: i + 1, titulo: n.titulo, conteudo: n.conteudo, origem: 'usuario', ativo: true, atualizado_em: new Date().toISOString() };
      if (a && !usados[a.id]) { usados[a.id] = 1; base.id = a.id; }
      return base;
    });
    const remover = antigos.filter((a) => !usados[a.id]).map((a) => a.id);
    const comId = linhas.filter((l) => l.id); const semId = linhas.filter((l) => !l.id);
    const ops = [];
    if (comId.length) ops.push(c.from('bizuario_pontos').upsert(comId));
    if (semId.length) ops.push(c.from('bizuario_pontos').insert(semId));
    if (remover.length) ops.push(c.from('bizuario_pontos').update({ ativo: false }).in('id', remover));
    const res = await Promise.all(ops);
    const erro = res.find((r) => r.error);
    if (erro) { aviso('Erro ao salvar o bizuário: ' + (erro.error.message || erro.error), true); return; }
    aviso('Bizuário salvo: ' + linhas.length + ' pontos.');
    if (S._voltarCorrecao && S.folha) { await carregarPontos(idTopico); const ed = document.getElementById('fbCorrecao'); await telaCorrecao(); if (ed) { /* nada */ } }
    else { await carregarTopicos(); painel(); }
  }

  /* ------------------------------------------------------------------ 5. histórico */
  async function historico(idTopico) {
    if (!S.topicos.length) { try { await carregarTopicos(); } catch (e) { /* ignora */ } }
    const t = topicoPorId(idTopico) || { id: idTopico, topico: '' };
    let fs = [], pts = [];
    try { fs = await folhasDoTopico(idTopico); pts = await carregarPontos(idTopico); } catch (e) { aviso('Erro ao carregar o histórico: ' + (e.message || e), true); }
    const cont = {}; fs.filter((f) => f.status === 'corrigida').forEach((f) => { Object.keys(f.marcacoes || {}).forEach((k) => { const v = f.marcacoes[k]; if (v === 'esqueci') cont[k] = (cont[k] || 0) + 1; else if (v === 'parcial') cont[k] = (cont[k] || 0) + 0.5; }); });
    const fracos = pts.filter((p) => cont[p.id]).sort((a, b) => cont[b.id] - cont[a.id]).slice(0, 10);
    const evol = fs.filter((f) => f.status === 'corrigida').slice().reverse().map((f) => '<span style="display:inline-block;margin:0 8px 6px 0" class="fb-tag t-ok">' + dataBR(f.data_folha) + ' · ' + Math.round(Number(f.percentual || 0)) + '%</span>').join('');
    const lista = fs.map((f) => '<tr><td>' + dataBR(f.data_folha) + '</td><td>' + (f.status === 'corrigida' ? Math.round(Number(f.percentual || 0)) + '%' : '<span class="fb-muted">sem correção</span>') + '</td><td>' + mmss(f.segundos_escrita || 0) + '</td><td><div class="fb-acts">' +
      '<button type="button" class="fb-btn" data-fb="ver" data-id="' + f.id + '">Ver</button>' +
      '<button type="button" class="fb-btn" data-fb="recorrigir" data-id="' + f.id + '">' + (f.status === 'corrigida' ? 'Reabrir correção' : 'Corrigir') + '</button></div></td></tr>').join('');
    S._hist = fs;
    tela('Histórico · ' + t.topico,
      '<button type="button" class="fb-btn" data-fb="painel">Voltar</button><button type="button" class="fb-btn fb-pri" data-fb="nova" data-id="' + esc(idTopico) + '">Nova folha</button>',
      '<div class="fb-grid"><div class="fb-card"><div style="font-weight:700;margin-bottom:8px">Folhas</div>' +
      (fs.length ? '<table><thead><tr><th>Data</th><th>Pontos lembrados</th><th>Tempo</th><th></th></tr></thead><tbody>' + lista + '</tbody></table>' : '<p class="fb-muted">Nenhuma folha ainda.</p>') +
      '</div><div><div class="fb-card"><div style="font-weight:700;margin-bottom:8px">Evolução</div>' + (evol || '<p class="fb-muted">Aparece depois da primeira correção.</p>') + '</div>' +
      '<div class="fb-card" style="margin-top:12px"><div style="font-weight:700;margin-bottom:8px">Pontos que você mais esquece</div>' +
      (fracos.length ? fracos.map((p) => '<div class="fb-ponto"><div class="tt">' + esc(p.titulo) + ' <span class="fb-tag t-atr">' + String(cont[p.id]).replace('.', ',') + '</span></div><div class="ct">' + esc(p.conteudo) + '</div></div>').join('') : '<p class="fb-muted">Nenhum ainda.</p>') +
      '</div></div></div><div id="fbVer"></div>');
  }
  function verFolha(id) {
    const f = (S._hist || []).find((x) => x.id === id); const box = document.getElementById('fbVer'); if (!f || !box) return;
    const nomes = {}; S.pontos.forEach((p) => { nomes[p.id] = p.titulo; });
    const marc = Object.keys(f.marcacoes || {}).map((k) => esc(nomes[k] || 'ponto removido') + ': ' + esc(f.marcacoes[k])).join(' · ');
    box.innerHTML = '<div class="fb-card" style="margin-top:14px"><div style="font-weight:700;margin-bottom:8px">Folha de ' + dataBR(f.data_folha) + '</div>' +
      '<div class="papel-html" style="min-height:0">' + limparHTML(f.correcao_html || textoParaHTML(f.texto)) + '</div>' +
      (f.observacoes ? '<p style="margin:10px 0 0"><b>Observações:</b> ' + esc(f.observacoes) + '</p>' : '') +
      (marc ? '<p class="fb-muted" style="margin:8px 0 0">' + marc + '</p>' : '') + '</div>';
    box.scrollIntoView({ behavior: 'smooth' });
  }
  async function reabrir(id) {
    const f = (S._hist || []).find((x) => x.id === id); if (!f) return;
    S.folha = { id: f.id, idTopico: f.id_topico, materia: f.materia, topico: f.topico, tipo: f.tipo, texto: f.texto, segundos: f.segundos_escrita, correcao: f.correcao_html || textoParaHTML(f.texto), observacoes: f.observacoes || '', marcacoes: Object.assign({}, f.marcacoes || {}) };
    await telaCorrecao();
  }

  /* ------------------------------------------------------------------ eventos */
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('#fbx [data-fb]'); if (!b) return;
    const a = b.getAttribute('data-fb'); const id = b.getAttribute('data-id');
    if (a === 'fechar') { if (S.timer && !confirm('Fechar a folha? O texto fica guardado como rascunho neste aparelho.')) return; fechar(); }
    else if (a === 'painel') painel();
    else if (a === 'nova') nova({ idTopico: id });
    else if (a === 'painelideias') { const t = topicoPorId(id); if (t && window.PainelIdeias) window.PainelIdeias.abrir({ idTopico: t.id, materia: t.materia, topico: t.topico }); }
    else if (a === 'biz') bizuario(id, false);
    else if (a === 'bizeditar') { salvarRascunhoCorrecao(); bizuario(id, true); }
    else if (a === 'bizsalvar') salvarBizuario(id);
    else if (a === 'voltarcorr') telaCorrecao();
    else if (a === 'hist') historico(id);
    else if (a === 'tela') { try { if (!document.fullscreenElement) document.documentElement.requestFullscreen(); else document.exitFullscreen(); } catch (er) { /* ignora */ } }
    else if (a === 'corrigir') irParaCorrecao();
    else if (a === 'caneta') alternarCaneta();
    else if (a === 'riscar') riscar();
    else if (a === 'marca') { salvarRascunhoCorrecao(); marcar(id, b.getAttribute('data-v')); }
    else if (a === 'inserir') inserirPonto(id);
    else if (a === 'salvar') salvarCorrecao();
    else if (a === 'ver') verFolha(id);
    else if (a === 'recorrigir') reabrir(id);
  });
  function salvarRascunhoCorrecao() {
    const ed = document.getElementById('fbCorrecao'); const obs = document.getElementById('fbObs');
    if (ed && S.folha) S.folha.correcao = limparHTML(ed.innerHTML);
    if (obs && S.folha) S.folha.observacoes = obs.value;
  }
  document.addEventListener('keydown', (e) => {
    if (!RAIZ) return;
    if (e.key === 'Escape' && !document.fullscreenElement && !S.timer) fechar();
  });

  window.FolhaBranca = { painel, nova, bizuario, historico, fechar, _textoParaPontos: textoParaPontos };
})();
