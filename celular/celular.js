/* =====================================================================
 * GESTOR DE ESTUDO · CELULAR NOVO (11/12/2026)
 * Uma aba, um assunto: Matérias · Questões · PDFs · Revisões · Cartões,
 * com Acompanhamento e Ajustes no topo. Cada item abre o próprio painel.
 *  - Só age no celular (mesma regra de tela do resto do site). O computador não muda.
 *  - Só apresentação: usa os mesmos dados e as mesmas funções do PC
 *    (cronograma, TEC, apostilas, Decoreba / Matéria de hoje / Aquecimento, blocos).
 *  - A tela de resolução dos cartões é a de sempre: ao começar um estudo, o celular
 *    mostra o player original e volta para cá quando ele fecha.
 *  - Saem só do celular: abas antigas "Estudos do dia / Revisão do dia / Revisões livres",
 *    filtros antigos e o menu "Mais". Nada é apagado; o que for preciso fica em Ajustes.
 * ===================================================================== */
(function () {
  'use strict';
  if (window.GC) return;

  /* ------------------------------------------------------------------ utilidades */
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const tentar = (fn, padrao) => { try { const r = fn(); return r === undefined ? padrao : r; } catch (e) { console.warn('[celular]', e); return padrao; } };
  const chamar = (nome, ...args) => tentar(() => (typeof window[nome] === 'function' ? window[nome].apply(window, args) : undefined));
  const MQ = '(max-width: 767px), (hover: none) and (pointer: coarse) and (max-height: 560px)';
  const celular = () => window.matchMedia(MQ).matches;
  const EST = () => { try { return (typeof ESTADO !== 'undefined' && ESTADO) || null; } catch (e) { return null; } };
  const deck = () => { try { return (typeof FC_DECK !== 'undefined' && Array.isArray(FC_DECK)) ? FC_DECK : []; } catch (e) { return []; } };
  const metas = () => { try { return (typeof CRON_METAS !== 'undefined' && Array.isArray(CRON_METAS)) ? CRON_METAS : []; } catch (e) { return []; } };
  const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const hoje = () => { const E = EST(); return (E && E.hojeYMD) || ymd(DIA_ESTUDO.agora()); };
  const addDias = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return ymd(d); };
  const ddmm = (s) => { const p = String(s || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] : ''; };
  const num = (n) => Number(n || 0).toLocaleString('pt-BR');
  const pct = (a, b) => (b > 0 ? Math.round(a * 100 / b) : 0);
  const cor = (p) => (p == null ? '' : p >= 80 ? 'ok' : 'er'); /* regra fixa: 80% ou mais = verde; abaixo = vermelho */
  const plural = (n, s, p) => num(n) + ' ' + (Number(n) === 1 ? s : p);
  const tel = () => { try { return JSON.parse(localStorage.getItem('GR_FC_TELEMETRIA_V2') || '{}') || {}; } catch (e) { return {}; } };
  const minutos = (seg) => { const t = Math.max(1, Math.round(seg / 60)); return '± ' + (t >= 60 ? Math.floor(t / 60) + 'h' + String(t % 60).padStart(2, '0') : t + ' min'); };
  const dataCurta = () => { const d = DIA_ESTUDO.agora(); return ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][d.getDay()] + ' · ' + d.getDate() + ' ' + ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][d.getMonth()]; };
  const ehLeiSeca = (m) => tentar(() => (typeof ehMateriaLeiSeca_ === 'function' ? ehMateriaLeiSeca_(m) : /lei seca/i.test(m || '')), false);

  const ICO = {
    materias: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
    questoes: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>',
    pdfs: '<path d="M4 4h6a3 3 0 013 3v13a2 2 0 00-2-2H4zM20 4h-6a3 3 0 00-3 3v13a2 2 0 012-2h7z"/>',
    revisoes: '<path d="M20 12a8 8 0 11-2.3-5.7M20 4v5h-5"/>',
    cartoes: '<rect x="3" y="7" width="14" height="13" rx="2"/><path d="M7 4h12a2 2 0 012 2v10"/>',
    acomp: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
    ajustes: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    voltar: '<path d="M15 6l-6 6 6 6"/>', seta: '<path d="M9 6l6 6-6 6"/>', play: '<path d="M8 5l11 7-11 7z" fill="currentColor" stroke="none"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', externo: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5"/>',
    busca: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', mais: '<path d="M12 5v14M5 12h14"/>'
  };
  const ico = (n, s, w) => '<svg width="' + (s || 20) + '" height="' + (s || 20) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 1.9) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICO[n] || '') + '</svg>';

  /* ------------------------------------------------------------------ estado da tela */
  const ABAS = [['materias', 'Matérias'], ['questoes', 'Questões'], ['pdfs', 'PDFs'], ['revisoes', 'Revisões'], ['cartoes', 'Cartões']];
  const lerSS = (k, d) => { try { const v = sessionStorage.getItem('GC_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const gravarSS = (k, v) => { try { sessionStorage.setItem('GC_' + k, JSON.stringify(v)); } catch (e) { /* ignora */ } };
  const S = {
    tab: lerSS('tab', 'cartoes'), pilha: [], modo: 'app', sessaoEm: 0,
    cartAba: lerSS('cartAba', 'decoreba'), cartMat: lerSS('cartMat', ''), matFiltro: 'todas',
    pdfFiltro: lerSS('pdfFiltro', 'and'), pdfBusca: '', pdfBuscaAberta: false, revAba: 'hoje'
  };
  const vistaAtual = () => S.pilha[S.pilha.length - 1] || null;

  /* ------------------------------------------------------------------ dados compartilhados */
  function topicosEstado() { const E = EST(); return (E && E.topicos) || []; }
  /* tópico do banco (questões/cartões) que corresponde a um nome do cronograma */
  const cacheTop = new Map();
  function topicoDoNome(nome) {
    const n = norm(nome); if (!n) return null;
    if (cacheTop.has(n)) return cacheTop.get(n);
    const T = topicosEstado();
    let t = T.find((x) => norm(x.topico) === n);
    if (!t) t = T.find((x) => { const a = norm(x.topico); return a.length > 6 && (n.includes(a) || a.includes(n)); });
    cacheTop.set(n, t || null);
    return t || null;
  }
  function materiaDeHoje() {
    const per = tentar(() => window.fcxPeriodoAtual && window.fcxPeriodoAtual(), null);
    const h = hoje();
    if (!per || !(per.inicio <= h && h <= per.fim) || !(per.meta && per.meta.status !== 'Concluído')) return { per: null, ids: [], nomes: [] };
    return { per, ids: Array.from(new Set(per.topicos.filter((x) => x.topico).map((x) => x.topico.id))), nomes: per.topicos.map((x) => x.nome) };
  }
  function leiturasHoje() { return tentar(() => (window.APOST && window.APOST._hoje ? window.APOST._hoje() : []), []) || []; }
  function cotaParte(st, n, p) { return Number(tentar(() => (window.fcxCotaCelula ? window.fcxCotaCelula(st, n, p) : 0), 0) || 0); }

  /* Matérias da trilha (cronograma), na ordem das metas; Lei Seca e semanas de revisão ficam fora */
  function materias() {
    const porMat = new Map();
    metas().slice().sort((a, b) => (a.ordemGlobal || 0) - (b.ordemGlobal || 0)).forEach((m) => {
      if (m.tipoSemana === 'REVISAO' || /revis/i.test(m.materia || '') || ehLeiSeca(m.materia)) return;
      const k = norm(m.materia); if (!k) return;
      if (!porMat.has(k)) porMat.set(k, { nome: m.materia, ordem: m.ordemGlobal || 0, tops: new Map() });
      const M = porMat.get(k);
      const n = Math.max(1, Number(m.totalPartes || 1));
      (m.subtopicos || []).forEach((st, i) => {
        if (st.categoria === 'LEI_SECA') return;
        const kt = norm(st.nome); if (!kt) return;
        const pag = Number(st.paginas || 0);
        let lidas = 0, algum = false;
        for (let p = 0; p < n; p++) { const c = st.partesStatus && st.partesStatus[p]; if (c && c.concluida) { lidas += cotaParte(st, n, p); algum = true; } }
        if (st.concluido) lidas = pag;
        const ja = M.tops.get(kt);
        if (ja) { ja.pag += pag; ja.lidas += lidas; ja.concl = ja.concl && !!st.concluido; ja.parcial = ja.parcial || algum; return; }
        M.tops.set(kt, { nome: String(st.nome || '').replace(/\s+/g, ' ').trim(), m, i, semana: m.numeroSemana, meta: m.numeroMeta, pag, lidas, concl: !!st.concluido, parcial: algum });
      });
    });
    const md = materiaDeHoje();
    const nomesHoje = new Set(md.nomes.map(norm));
    leiturasHoje().forEach((l) => nomesHoje.add(norm(l.nome)));
    const out = [];
    porMat.forEach((M) => {
      const tops = Array.from(M.tops.values());
      if (!tops.length) return;
      tops.forEach((t) => {
        t.hoje = nomesHoje.has(norm(t.nome));
        t.top = topicoDoNome(t.nome);
      });
      const pag = tops.reduce((s, t) => s + t.pag, 0), lidas = tops.reduce((s, t) => s + Math.min(t.pag, t.lidas), 0);
      const ac = tops.reduce((s, t) => s + Number((t.top && t.top.acertosTotal) || 0), 0), er = tops.reduce((s, t) => s + Number((t.top && t.top.errosTotal) || 0), 0);
      const concl = tops.filter((t) => t.concl).length;
      out.push({ nome: M.nome, ordem: M.ordem, tops, pag, lidas, concl, hoje: tops.some((t) => t.hoje), acerto: ac + er ? pct(ac, ac + er) : null,
        estado: concl === tops.length ? 'ok' : (concl || tops.some((t) => t.parcial) ? 'and' : 'nao'), proxSemana: (tops.find((t) => !t.concl) || {}).semana });
    });
    return out.sort((a, b) => (b.hoje - a.hoje) || (a.ordem - b.ordem));
  }

  /* cartões de um tópico (mesmo critério do PC) */
  const TIPOS_REV = ['PDF_BASE', 'CADERNO_ERROS', 'LEI_SECA', 'OMISSAO', 'SELECAO', 'DECOREBA'];
  function dadosTopico(id) {
    const t = tel(), d = hoje();
    const cards = deck().filter((c) => c.idTopico === id && TIPOS_REV.indexOf(c.tipo) >= 0);
    const ac = cards.reduce((a, c) => a + (c.totalAcertos || 0), 0), er = cards.reduce((a, c) => a + (c.totalErros || 0), 0);
    const feitos = cards.filter((c) => t[c.id] && t[c.id].ultimaDataEstudo === d).length;
    const top = topicosEstado().find((x) => x.id === id) || {};
    return { id, top, cards, ac, er, feitos, nunca: ac + er === 0, pct: ac + er ? pct(ac, ac + er) : 0, dominados: cards.filter((c) => c.isDominado).length };
  }
  function aquecimentoIds(excluir) {
    const E = EST(); const lista = (E && E.painel && E.painel.atividadesHoje) || [];
    const visto = new Set(excluir);
    return lista.filter((a) => a.idTopico && !visto.has(a.idTopico) && visto.add(a.idTopico)).map((a) => a.idTopico);
  }
  function mediaPorCartao() {
    let s = 0, n = 0;
    deck().forEach((c) => { s += Number(c.segundosAcumulados || 0); n += Number(c.totalRevisoes || 0); });
    return n >= 3 ? s / n : 35;
  }
  function decoreba() {
    const info = tentar(() => obterFilaInteligenteDecorebaHoje_(), null) || { filaHoje: [], todosDecoreba: [] };
    /* (22/12/2026) andamento = dominados hoje de quantos foram entregues */
    const R = tentar(() => window.fcDecResumoDia_(), null) || { total: 0, dominados: 0 };
    let lim = 999; try { lim = DEC_LIMITE_DIARIO; } catch (e) { /* ignora */ }
    return { fila: info.filaHoje.length, todos: info.todosDecoreba.length, feitos: R.dominados, total: R.total, lim,
      modo: tentar(() => window.DEC_MOTOR.MODOS.find((m) => m[0] === window.DEC_MOTOR.modo())[1], '') };
  }

  /* questões */
  function itensQ() { const E = EST(); return (E && E.ciclo && E.ciclo.itensQuestoes) || []; }
  function sessoes() { const E = EST(); return (E && E.sessoes) || []; }
  function questoesPorDia() {
    if (window.L2Freq) return tentar(() => window.L2Freq.questoesPorDia(), {}) || {};
    const out = {};
    sessoes().forEach((x) => { const d = String(x.dataSessao || '').slice(0, 10); if (Number(x.resolvidas || 0) <= 0) return; const o = out[d] || (out[d] = { q: 0, a: 0 }); o.q += Number(x.resolvidas || 0); o.a += Number(x.acertos || 0); });
    return out;
  }
  function aprovJanela(diasAtras) {
    const ini = addDias(hoje(), -(diasAtras + 6)), fim = addDias(hoje(), -diasAtras);
    const qd = questoesPorDia(); let q = 0, a = 0;
    Object.keys(qd).forEach((d) => { if (d >= ini && d <= fim) { q += qd[d].q; a += qd[d].a; } });
    return { q, a, p: q ? pct(a, q) : null };
  }
  function revisoesDia() {
    const E = EST(); const h = hoje(), am = (E && E.amanhaYMD) || addDias(h, 1);
    const todos = itensQ().slice().sort((x, y) => String(x.dataPlanejada).localeCompare(String(y.dataPlanejada)));
    const deHoje = todos.filter((i) => i.dataPlanejada === h || i.situacao === 'Atrasada');
    const deAmanha = todos.filter((i) => i.dataPlanejada === am && i.situacao !== 'Atrasada');
    const futuros = todos.filter((i) => i.dataPlanejada >= h || i.situacao === 'Atrasada');
    const pend = deHoje.filter((i) => i.situacao !== 'Realizada');
    return { deHoje, deAmanha, futuros, pend, conc: deHoje.filter((i) => i.situacao === 'Realizada'), qPend: pend.reduce((s, i) => s + Number(i.questoesPlanejadas || 0), 0) };
  }

  /* ------------------------------------------------------------------ ações */
  function irTab(t) {
    if (S.modo !== 'app') voltarAoApp();
    S.tab = t; S.pilha = []; gravarSS('tab', t);
    render(true); window.scrollTo(0, 0);
  }
  function abrir(v) { S.pilha.push(v); render(true); window.scrollTo(0, 0); }
  function voltar() { S.pilha.pop(); render(true); window.scrollTo(0, 0); }
  function aplicarModo() {
    const b = document.body;
    b.classList.toggle('gc-app', S.modo === 'app');
    b.classList.toggle('gc-area', S.modo === 'area');
    b.classList.toggle('gc-sessao', S.modo === 'sessao');
    b.classList.toggle('gc-registrar', S.modo === 'area' && S.areaCls === 'gc-registrar');
  }
  function voltarAoApp() {
    S.modo = 'app'; aplicarModo(); render(true);
    try { window.scrollTo(0, S.scrollApp || 0); } catch (e) { /* ignora */ }
  }
  /* telas completas antigas (Ajustes): mostradas com uma barra "Voltar" */
  function abrirArea(fn, titulo, cls) {
    S.scrollApp = window.scrollY; S.modo = 'area'; S.tituloArea = titulo || ''; S.areaCls = cls || '';
    const v = $('gcVoltarTxt'); if (v) v.textContent = titulo || 'Gestor';
    aplicarModo(); tentar(fn); window.scrollTo(0, 0);
  }
  /* sessão de cartões: o player original, intocado */
  function prepararSessao() {
    S.scrollApp = window.scrollY; S.modo = 'sessao'; S.sessaoEm = Date.now(); aplicarModo();
    tentar(() => window.irParaAreaPrincipal('cartoes'));
    tentar(() => { if (typeof window.irParaSubAbaCartoes === 'function') window.irParaSubAbaCartoes('aquecimento'); });
    tentar(() => { if (typeof window.fcxAbaAquecimento === 'function') window.fcxAbaAquecimento('revisoes'); });
    const a = $('area-cartoes'); if (a) a.classList.add('l2-modo-novo');
  }
  function registrar(idM, idT, q) {
    abrirArea(() => { if (idT) window.atalhoRegistrarEstudo(idM, idT, Number(q) || 0); else { window.irParaAreaPrincipal('questoes'); chamar('irParaSubAbaQuestoes', 'registrar'); chamar('alternarSubAbaRegistrar', 'form'); } }, 'Registrar questões', 'gc-registrar');
  }
  function resolverTec(id) {
    const l = tentar(() => window.TEC && window.TEC.link(id), null);
    if (l && l.url) window.open(l.url, '_blank', 'noopener');
    else tentar(() => window.TEC && window.TEC.editar(id));
  }
  function lerApostila(chave) { tentar(() => window.APOST && window.APOST.lerApostila(chave)); }

  /* ------------------------------------------------------------------ peças de HTML */
  const cab = (titulo, sub) => '<header class="gc-cab"><div><div class="gc-eb">' + esc(sub || dataCurta()) + '</div><h1 class="gc-tt">' + esc(titulo) + '</h1></div>' +
    '<div class="gc-cab-acoes"><button type="button" class="gc-ib" data-a="acomp" aria-label="Acompanhamento">' + ico('acomp') + '</button>' +
    '<button type="button" class="gc-ib" data-a="ajustes" aria-label="Ajustes">' + ico('ajustes') + '</button></div></header>';
  const cabPainel = (rotVolta, titulo, sub) => '<header class="gc-cabp"><button type="button" class="gc-volta" data-a="voltar">' + ico('voltar', 18, 2.2) + esc(rotVolta) + '</button>' +
    '<h1 class="gc-tt gc-tt-p">' + esc(titulo) + '</h1>' + (sub ? '<div class="gc-sub">' + sub + '</div>' : '') + '</header>';
  const barra = (p, c) => '<div class="gc-bar"><i style="width:' + Math.max(0, Math.min(100, p || 0)).toFixed(1) + '%' + (c ? ';background:' + c : '') + '"></i></div>';
  const kpi = (r, v, sub, cls) => '<div class="gc-kp"><span>' + r + '</span><b class="' + (cls || '') + '">' + v + '</b>' + (sub ? '<em>' + sub + '</em>' : '') + '</div>';
  const vazio = (t) => '<div class="gc-vazio">' + t + '</div>';
  const pill = (p, nunca) => nunca ? '<span class="gc-pl nv">nunca feito</span>' : '<span class="gc-pl ' + cor(p) + '">' + p + '%</span>';
  const chips = (lista, atual, attr) => '<div class="gc-chips" role="group">' + lista.map(([k, r, n]) => '<button type="button" class="gc-ch' + (k === atual ? ' on' : '') + '" ' + attr + '="' + esc(k) + '" aria-pressed="' + (k === atual) + '">' + esc(r) + (n != null ? ' <small>' + num(n) + '</small>' : '') + '</button>').join('') + '</div>';
  const st = (tipo) => '<span class="gc-st' + (tipo ? ' gc-st-' + tipo : '') + '">' + (tipo === 'ok' ? ico('check', 13, 3) : '') + '</span>';

  /* ================================================================== MATÉRIAS */
  function telaMaterias() {
    const L = materias();
    const cont = { todas: L.length, ok: L.filter((m) => m.estado === 'ok').length, nao: L.filter((m) => m.estado === 'nao').length };
    const lista = L.filter((m) => S.matFiltro === 'todas' || m.estado === S.matFiltro);
    let h = cab('Matérias') + chips([['todas', 'Todas', cont.todas], ['ok', 'Concluídas', cont.ok], ['nao', 'A iniciar', cont.nao]], S.matFiltro, 'data-matf');
    h += '<div class="gc-lista">' + (lista.length ? lista.map((m) => {
      const lado = m.hoje ? '<span class="gc-eb gc-r">● Leitura hoje</span>' : m.estado === 'ok' ? '<span class="gc-sub">concluída</span>' : m.estado === 'nao' ? '<span class="gc-sub">' + esc((window.rotuloSemana ? window.rotuloSemana(m.proxSemana) : 'Semana ' + m.proxSemana).toLowerCase()) + '</span>' : ico('seta', 18, 2);
      const info = m.concl + ' de ' + plural(m.tops.length, 'tópico', 'tópicos') + ' · PDFs ' + pct(m.lidas, m.pag) + '%' + (m.acerto != null ? ' · Questões <b class="' + cor(m.acerto) + '">' + m.acerto + '%</b>' : '');
      return '<button type="button" class="gc-cd gc-mat' + (m.hoje ? ' hoje' : '') + '" data-mat="' + esc(m.nome) + '"><div class="gc-lin"><b>' + esc(m.nome) + '</b>' + lado + '</div><div class="gc-sub">' + info + '</div>' + barra(pct(m.lidas, m.pag)) + '</button>';
    }).join('') : vazio(metas().length ? 'Nenhuma matéria neste filtro.' : 'Carregando o cronograma…')) + '</div>';
    return h;
  }
  function telaMateria(v) {
    const m = materias().find((x) => x.nome === v.mat);
    if (!m) return cabPainel('Matérias', v.mat) + vazio('Matéria não encontrada no cronograma.');
    const hojeT = m.tops.find((t) => t.hoje);
    const ac = m.acerto;
    let h = cabPainel('Matérias', m.nome, hojeT ? 'Leitura de hoje: ' + esc(hojeT.nome) : (m.estado === 'ok' ? 'Matéria concluída' : ''));
    h += '<div class="gc-kps">' + kpi('Tópicos', m.concl + '<small> / ' + m.tops.length + '</small>') + kpi('Páginas', num(m.lidas) + '<small> / ' + num(m.pag) + '</small>') + kpi('Acerto', ac == null ? '—' : ac + '%', '', cor(ac)) + '</div>';
    h += '<div class="gc-eb gc-sec">Tópicos · na ordem da trilha</div><div class="gc-lista">';
    h += m.tops.map((t, k) => {
      const T = t.top;
      const q = T && Number(T.acertosTotal || 0) + Number(T.errosTotal || 0) > 0 ? pct(T.acertosTotal, Number(T.acertosTotal) + Number(T.errosTotal)) : null;
      const nc = T ? deck().filter((c) => c.idTopico === T.id).length : 0;
      let sub;
      if (t.hoje) sub = '<b class="gc-r">Lendo hoje</b> · ' + num(Math.min(t.lidas, t.pag)) + ' de ' + num(t.pag) + ' págs.';
      else if (t.concl || t.parcial) sub = 'PDF ' + num(Math.min(t.lidas, t.pag)) + '/' + num(t.pag) + (T ? ' · ' + num(T.resolvidasTotal || 0) + ' questões' + (q != null ? ' <b class="' + cor(q) + '">' + q + '%</b>' : '') : '') + (nc ? ' · ' + nc + ' cartões' : '');
      else sub = esc((window.rotuloSemana ? window.rotuloSemana(t.semana) : 'Semana ' + t.semana)) + ' · ' + num(t.pag) + ' págs.';
      return '<button type="button" class="gc-cd gc-tp' + (t.hoje ? ' hoje' : '') + (!t.concl && !t.parcial && !t.hoje ? ' apagado' : '') + '" data-top="' + k + '">' + st(t.concl ? 'ok' : t.hoje ? 'hj' : t.parcial ? 'pa' : '') +
        '<div class="gc-tp-txt"><b>' + esc(t.nome) + '</b><div class="gc-sub">' + sub + '</div></div></button>';
    }).join('') + '</div>';
    return h;
  }
  function telaTopico(v) {
    const m = materias().find((x) => x.nome === v.mat);
    const t = m && m.tops.find((x) => norm(x.nome) === norm(v.nome));
    if (!t) return cabPainel(v.volta || 'Voltar', v.nome) + vazio('Tópico não encontrado no cronograma.');
    const T = t.top;
    let h = cabPainel(v.volta || m.nome, t.nome, esc(m.nome) + ' · ' + esc((window.rotuloSemana ? window.rotuloSemana(t.semana) : 'Semana ' + t.semana)));
    /* Leitura */
    const lh = leiturasHoje().find((l) => norm(l.nome) === norm(t.nome));
    const aps = tentar(() => window.APOST._apostilas(), []) || [];
    const ap = aps.find((a) => norm(a.nome) === norm(t.nome) && norm(a.materia) === norm(m.nome)) || aps.find((a) => norm(a.nome) === norm(t.nome));
    const vin = ap ? tentar(() => window.APOST._vinculo(ap), null) : null;
    const pr = vin ? tentar(() => window.APOST._prog(vin.docId, window.APOST._reserva(ap, vin)), null) : null;
    h += '<div class="gc-pils">';
    if (lh && lh.x) {
      const x = lh.x;
      h += '<section class="gc-cd gc-pil hoje"><div class="gc-lin"><span class="gc-eb gc-r">Leitura · hoje</span><span class="gc-sub">' + esc(x.sit.txt) + '</span></div>' +
        '<div class="gc-lin gc-mt"><b>' + num(x.lidas) + ' de ' + num(x.meta) + ' págs. da meta</b><span class="gc-sub">faltam ' + num(x.faltam) + '</span></div>' + barra(x.pct) +
        '<div class="gc-sub gc-mt">Meta de hoje: pág. ' + num(x.ini) + ' a ' + num(x.fim) + (x.faixas && x.faixas.length > 1 ? ' · ' + (x.nPomos || x.faixas.length) + ' pomodoros · ' + (x.reajustado ? (x.abertosN ? x.porPom + ' págs. por pomodoro (reajustado: faltam ' + x.resto + ' em ' + x.abertosN + ')' : 'pomodoros feitos') : (x.porPom || Math.round(x.meta / x.faixas.length)) + ' págs. por pomodoro') : '') + '</div>' +
        '<button type="button" class="gc-btn gc-mt2" data-ler="' + esc(lh.chave) + '">' + ico('play', 16) + (lh.pr && lh.pr.max ? 'Continuar na pág. ' + num(lh.pr.atual || lh.pr.max) : 'Começar leitura') + '</button></section>';
    } else if (pr) {
      h += '<section class="gc-cd gc-pil"><div class="gc-lin"><span class="gc-eb">Leitura</span><span class="gc-sub">' + esc(pr.status) + '</span></div>' +
        '<div class="gc-lin gc-mt"><b>Pág. ' + num(pr.max) + ' de ' + num(pr.total) + '</b><span class="gc-sub">faltam ' + num(pr.restantes) + '</span></div>' + barra(pr.pct) +
        '<button type="button" class="gc-btn2 gc-mt2" data-ler="' + esc(ap.chave) + '">' + (pr.max ? 'Continuar na pág. ' + num(pr.atual || pr.max) : 'Começar leitura') + '</button></section>';
    } else {
      h += '<section class="gc-cd gc-pil"><div class="gc-lin"><span class="gc-eb">Leitura</span><span class="gc-sub">' + (t.concl ? 'concluída no cronograma' : t.parcial ? 'em andamento' : 'a iniciar') + '</span></div>' +
        '<div class="gc-lin gc-mt"><b>' + num(Math.min(t.lidas, t.pag)) + ' de ' + num(t.pag) + ' págs.</b></div>' + barra(pct(t.lidas, t.pag)) +
        '<div class="gc-sub gc-mt">' + (ap ? 'PDF ainda não vinculado. Vincule na aba Apostilas do computador.' : 'Sem apostila cadastrada para este tópico.') + '</div></section>';
    }
    /* Questões */
    if (T) {
      const ac = Number(T.acertosTotal || 0), er = Number(T.errosTotal || 0), q = ac + er ? pct(ac, ac + er) : null;
      const banco = Number(T.totalBanco || 0), feitas = Number(T.resolvidasTotal || T.resolvidasRodada || 0);
      const lk = tentar(() => window.TEC && window.TEC.link(T.id), null);
      h += '<section class="gc-cd gc-pil"><div class="gc-lin"><span class="gc-eb">Questões · TEC</span><span class="gc-sub">banco ' + num(banco) + '</span></div>' +
        (feitas ? '<div class="gc-lin gc-mt"><b>' + num(feitas) + ' feitas</b><span class="gc-sub">acerto <b class="' + cor(q) + '">' + (q == null ? '—' : q + '%') + '</b></span></div>' + barra(pct(feitas, banco), q != null && q < 80 ? '#FF5C63' : '') :
          '<b class="gc-mt" style="display:block">' + (t.concl ? 'Nenhuma questão feita ainda' : 'Entra na bateria depois da leitura') + '</b>') +
        '<div class="gc-duo gc-mt2"><button type="button" class="gc-btn2" data-tec="' + esc(T.id) + '">' + (lk ? 'Resolver no TEC ' + ico('externo', 14, 2) : '+ Link do TEC') + '</button><button type="button" class="gc-btn2" data-reg="' + esc(T.idMateria) + '|' + esc(T.id) + '|0">Registrar</button></div></section>';
      /* Cartões */
      const d = dadosTopico(T.id);
      h += '<section class="gc-cd gc-pil"><div class="gc-lin"><span class="gc-eb">Cartões</span><span class="gc-sub">' + plural(d.cards.length, 'cartão', 'cartões') + '</span></div>' +
        (d.cards.length ? '<div class="gc-lin gc-mt"><b>' + d.feitos + ' de ' + d.cards.length + ' feitos hoje</b><span class="gc-sub">acerto <b class="' + (d.nunca ? '' : cor(d.pct)) + '">' + (d.nunca ? '—' : d.pct + '%') + '</b></span></div>' + barra(pct(d.feitos, d.cards.length)) +
          '<button type="button" class="gc-btn2 gc-mt2" data-ctop="' + esc(T.id) + '">Abrir cartões do tópico</button>' : '<div class="gc-sub gc-mt">Este tópico ainda não tem cartões.</div>') + '</section>';
    } else {
      h += '<section class="gc-cd gc-pil"><span class="gc-eb">Questões e cartões</span><div class="gc-sub gc-mt">Este tópico do cronograma ainda não está ligado a um tópico de questões.</div></section>';
    }
    return h + '</div>';
  }

  /* ================================================================== QUESTÕES */
  function telaQuestoes() {
    const R = revisoesDia();
    const qd = questoesPorDia(); const h0 = hoje();
    const feitas = (qd[h0] || { q: 0 }).q, tot = feitas + R.qPend;
    const s0 = aprovJanela(0), s1 = aprovJanela(7);
    let h = cab('Questões');
    h += '<section class="gc-cd gc-pil"><div class="gc-lin"><span class="gc-eb">Hoje</span><button type="button" class="gc-mini" data-reg="||0">' + ico('mais', 14, 2.4) + 'Registrar</button></div>' +
      '<div class="gc-lin gc-mt"><span class="gc-big">' + num(feitas) + '<small> / ' + num(tot) + ' questões</small></span><b>' + (tot ? pct(feitas, tot) + '%' : '—') + '</b></div>' + barra(pct(feitas, tot)) +
      '<button type="button" class="gc-link gc-mt" data-tab="revisoes"><span>' + (R.qPend ? 'faltam ' + num(R.qPend) + ' · ' : '') + plural(R.pend.length, 'revisão pendente', 'revisões pendentes') + '</span><b>Ver revisões ›</b></button></section>';
    /* frequência: mesmas regras do PC (dias com cartões, questões ou leitura) */
    const F = tentar(() => window.L2Freq && window.L2Freq.sequencia(), null);
    const dHoje = new Date(h0 + 'T12:00:00'); const seg = addDias(h0, -((dHoje.getDay() + 6) % 7));
    const ini = addDias(seg, -21);
    let grade = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((l) => '<span class="gc-fl">' + l + '</span>').join('');
    for (let k = 0; k < 28; k++) {
      const d = addDias(ini, k);
      if (d > h0) { grade += '<i class="gc-fq fut"></i>'; continue; }
      const n = F ? (F.ativo(d) ? Math.max(1, Number(tentar(() => window.L2Freq.nivelDia(F.hc[d], F.qd[d]), 1))) : 0) : ((qd[d] && qd[d].q) ? 2 : 0);
      grade += '<i class="gc-fq n' + n + (d === h0 ? ' hj' : '') + '" title="' + ddmm(d) + '"></i>';
    }
    h += '<section class="gc-cd gc-pil"><div class="gc-lin"><span class="gc-eb">Frequência</span><span class="gc-sub"><b class="gc-claro">' + plural(F ? F.atual : 0, 'dia seguido', 'dias seguidos') + '</b> · recorde ' + num(F ? F.recorde : 0) + '</span></div><div class="gc-freq">' + grade + '</div></section>';
    h += '<div class="gc-kps">' + kpi('Acerto da semana', s0.p == null ? '—' : s0.p + '%', s1.p == null ? 'sem dados antes' : 'anterior ' + s1.p + '%', cor(s0.p)) + kpi('Questões na semana', num(s0.q), 'últimos 7 dias') + '</div>';
    /* desempenho por matéria (acumulado) e tendência (7 dias x 7 anteriores) */
    const porMat = new Map();
    topicosEstado().filter((t) => String(t.status || 'Ativo') === 'Ativo' && !ehLeiSeca(t.materia)).forEach((t) => {
      const k = t.materia || '—'; const o = porMat.get(k) || { a: 0, e: 0 }; o.a += Number(t.acertosTotal || 0); o.e += Number(t.errosTotal || 0); porMat.set(k, o);
    });
    const jan = (mat, de, ate) => { let q = 0, a = 0; sessoes().forEach((x) => { const d = String(x.dataSessao || '').slice(0, 10); if (x.materia === mat && d >= de && d <= ate && Number(x.resolvidas) > 0) { q += Number(x.resolvidas); a += Number(x.acertos || 0); } }); return q ? a / q : null; };
    const linhas = Array.from(porMat.entries()).filter(([, o]) => o.a + o.e > 0).map(([mat, o]) => {
      const p = pct(o.a, o.a + o.e);
      const r1 = jan(mat, addDias(h0, -6), h0), r0 = jan(mat, addDias(h0, -13), addDias(h0, -7));
      const seta = r1 != null && r0 != null && Math.abs(r1 - r0) >= 0.01 ? (r1 > r0 ? '<span class="ok" aria-label="subiu">▲</span>' : '<span class="er" aria-label="caiu">▼</span>') : '<span></span>';
      return '<div class="gc-ml"><span>' + esc(mat.replace(/^Direito /, '')) + '</span>' + barra(p, p >= 80 ? '#2BC48A' : '#FF5C63') + '<b class="' + cor(p) + '">' + p + '%</b>' + seta + '</div>';
    }).join('');
    if (linhas) h += '<section class="gc-cd gc-pil"><div class="gc-eb" style="margin-bottom:4px">Desempenho por matéria</div>' + linhas + '</section>';
    return h;
  }

  /* ================================================================== PDFs */
  function telaPdfs() {
    let h = cab('PDFs', dataCurta() + ' · apostilas').replace('<div class="gc-cab-acoes">', '<div class="gc-cab-acoes"><button type="button" class="gc-ib" data-a="busca" aria-label="Buscar apostila">' + ico('busca') + '</button>');
    if (!window.APOST || !window.APOST._apostilas) return h + vazio('Carregando as apostilas…');
    tentar(() => window.APOST._atualizar && window.APOST._atualizar());
    const A = (tentar(() => window.APOST._apostilas(), []) || []).filter((a) => !a.revisao && !a.lei);
    const linhas = A.map((ap) => { const v = tentar(() => window.APOST._vinculo(ap), null); const pr = v ? tentar(() => window.APOST._prog(v.docId, window.APOST._reserva(ap, v)), null) : null; return { ap, v, pr }; });
    const est = (x) => (!x.v ? 'sem' : !x.pr || !x.pr.max ? 'nao' : x.pr.status === 'Concluída' ? 'ok' : 'and');
    const lidas = linhas.reduce((s, x) => s + (x.pr ? x.pr.max : 0), 0);
    const faltam = linhas.reduce((s, x) => s + (x.pr ? x.pr.restantes : Number(x.ap.paginasPlan || 0)), 0);
    const nOk = linhas.filter((x) => est(x) === 'ok').length;
    if (S.pdfBuscaAberta) h += '<div class="gc-busca"><input type="search" id="gcBuscaPdf" placeholder="Buscar apostila ou matéria" value="' + esc(S.pdfBusca) + '" aria-label="Buscar apostila ou matéria" autocomplete="off" enterkeyhint="search"></div>';
    h += '<div class="gc-kps">' + kpi('Páginas lidas', num(lidas)) + kpi('Faltam', num(faltam)) + kpi('Concluídos', nOk + '<small> / ' + linhas.length + '</small>') + '</div>';
    /* leitura de hoje */
    const LH = leiturasHoje();
    LH.forEach((l) => {
      const x = l.x;
      h += '<section class="gc-cd gc-pil hoje"><div class="gc-lin"><span class="gc-eb gc-r">Leitura de hoje</span><span class="gc-sub">' + (x ? 'meta até a pág. ' + num(x.fim) : (l.faixa ? 'págs. ' + l.faixa.de + '–' + l.faixa.ate : '')) + '</span></div>' +
        '<b class="gc-nome gc-mt">' + esc(l.nome) + '</b><div class="gc-sub">' + esc(l.materia) + (x ? ' · ' + esc(x.sit.txt) : '') + '</div>' +
        (x ? '<div class="gc-lin gc-mt">' + barra(x.pct) + '<span class="gc-sub gc-nw"><b class="gc-claro">' + num(x.lidas) + '</b> de ' + num(x.meta) + '</span></div>' : '') +
        (l.vinculado ? '<button type="button" class="gc-btn gc-mt2" data-ler="' + esc(l.chave) + '">' + ico('play', 16) + (l.feita ? 'Abrir apostila' : (l.pr && l.pr.max ? 'Continuar na pág. ' + num(l.pr.atual || l.pr.max) : 'Começar leitura')) + '</button>' : '<div class="gc-sub gc-mt">PDF não vinculado. Vincule na aba Apostilas do computador.</div>') + '</section>';
    });
    const cont = { and: 0, nao: 0, ok: 0, sem: 0 }; linhas.forEach((x) => { cont[est(x)]++; });
    if (!cont[S.pdfFiltro]) S.pdfFiltro = ['and', 'nao', 'ok', 'sem'].find((k) => cont[k]) || 'and';
    h += chips([['and', 'Lendo', cont.and], ['nao', 'A iniciar', cont.nao], ['ok', 'Concluídos', cont.ok]].concat(cont.sem ? [['sem', 'Sem PDF', cont.sem]] : []), S.pdfFiltro, 'data-pdff');
    const q = norm(S.pdfBusca);
    const lista = linhas.filter((x) => (q ? norm(x.ap.nome + ' ' + x.ap.materia).includes(q) : est(x) === S.pdfFiltro));
    h += '<div class="gc-lista">' + (lista.length ? lista.slice(0, 80).map((x) => {
      const pr = x.pr; const p = pr ? Math.round(pr.pct) : 0;
      const info = !x.v ? 'PDF não vinculado · ' + num(x.ap.paginasPlan) + ' págs.' : (pr && pr.total ? num(pr.max) + ' de ' + num(pr.total) + (pr.restantes ? ' · faltam ' + num(pr.restantes) : ' · concluído') : 'sem contagem de páginas');
      return '<button type="button" class="gc-cd gc-pdf" data-pdf="' + esc(x.ap.chave) + '"><div class="gc-lin"><b>' + esc(x.ap.nome) + '</b><span class="gc-sub">' + (x.v ? p + '%' : '') + '</span></div><div class="gc-sub">' + esc(x.ap.materia) + ' · ' + info + '</div>' + barra(p) + '</button>';
    }).join('') : vazio(q ? 'Nada encontrado.' : 'Nenhuma apostila aqui.')) + '</div>';
    return h;
  }

  /* ================================================================== REVISÕES */
  function telaRevisoes() {
    const R = revisoesDia(); const h0 = hoje();
    const qd = questoesPorDia(); const feitas = (qd[h0] || { q: 0 }).q;
    let h = cab('Revisões', dataCurta() + ' · fonte: TEC');
    h += '<div class="gc-seg" role="tablist">' + [['hoje', 'Hoje', R.deHoje.length], ['amanha', 'Amanhã', R.deAmanha.length], ['todas', 'Todas', R.futuros.length]].map(([k, r, n]) =>
      '<button type="button" role="tab" aria-selected="' + (S.revAba === k) + '" class="' + (S.revAba === k ? 'on' : '') + '" data-reva="' + k + '">' + r + ' · ' + n + '</button>').join('') + '</div>';
    if (S.revAba === 'hoje') h += '<div class="gc-kps">' + kpi('Pendentes', R.pend.length, '', R.pend.length ? 'er' : 'ok') + kpi('Concluídas', R.conc.length, '', 'az') + kpi('Questões', num(feitas) + '<small> / ' + num(feitas + R.qPend) + '</small>') + '</div>';
    const linha = (i, mostrarData) => {
      const feita = i.situacao === 'Realizada';
      const p = Number(i.resolvidasTotal || 0) > 0 ? Math.round(Number(i.aproveitamentoAcumulado || 0)) : null;
      const lk = tentar(() => window.TEC && window.TEC.link(i.idTopico), null);
      const quando = i.situacao === 'Atrasada' ? '<span class="gc-eb gc-r">Atrasada · ' + ddmm(i.dataPlanejada) + '</span>' : (mostrarData ? '<span class="gc-sub">' + (i.dataPlanejada === h0 ? 'hoje' : ddmm(i.dataPlanejada)) + '</span>' : '');
      const sub = esc(i.materia) + ' · ' + plural(i.questoesPlanejadas || 0, 'questão', 'questões') + (p != null ? ' · <b class="' + cor(p) + '">' + p + '%</b> de acerto' : ' · primeira bateria');
      if (feita) return '<div class="gc-cd gc-tp feita">' + st('ok') + '<div class="gc-tp-txt"><b>' + esc(i.topico) + '</b><div class="gc-sub">' + sub + '</div></div></div>';
      return '<section class="gc-cd gc-rev"><div class="gc-lin"><b>' + esc(i.topico) + '</b>' + quando + '</div><div class="gc-sub">' + sub + '</div>' +
        '<div class="gc-duo gc-mt2"><button type="button" class="gc-btn2" data-tec="' + esc(i.idTopico) + '">' + (lk ? 'Resolver no TEC ' + ico('externo', 14, 2) : '+ Link do TEC') + '</button>' +
        '<button type="button" class="gc-btn" data-reg="' + esc(i.idMateria) + '|' + esc(i.idTopico) + '|' + Number(i.questoesPlanejadas || 0) + '">Registrar</button></div></section>';
    };
    if (S.revAba === 'hoje') {
      h += '<div class="gc-eb gc-sec">Pendentes</div><div class="gc-lista">' + (R.pend.length ? R.pend.map((i) => linha(i, false)).join('') : vazio('Nenhuma revisão pendente hoje.')) + '</div>';
      if (R.conc.length) h += '<div class="gc-eb gc-sec">Concluídas hoje</div><div class="gc-lista">' + R.conc.map((i) => linha(i, false)).join('') + '</div>';
    } else {
      const L = S.revAba === 'amanha' ? R.deAmanha : R.futuros;
      h += '<div class="gc-lista gc-mt2">' + (L.length ? L.map((i) => linha(i, S.revAba === 'todas')).join('') : vazio('Nada programado aqui.')) + '</div>';
    }
    return h;
  }

  /* ================================================================== CARTÕES */
  function linhaTopicoCartao(d, sub) {
    return '<button type="button" class="gc-trow" data-ctop="' + esc(d.id) + '">' + pill(d.pct, d.nunca) + '<div class="gc-tp-txt"><b>' + esc(d.top.topico || '') + '</b><span class="gc-sub">' + (sub != null ? sub : esc(d.top.materia || '')) + '</span></div>' +
      '<span class="gc-sub gc-nw">' + d.feitos + ' de ' + d.cards.length + ' hoje</span>' + ico('seta', 18, 2) + '</button>';
  }
  /* estatística da Decoreba: a mesma do computador (cartoes/decoreba-tela.js) */
  function telaDecoreba(v) { return cabPainel(v.volta || 'Cartões', 'Decoreba', 'Entrega, erros e volta dos dominados') + window.DEC_TELA.html(); }
  function telaCartoes() {
    const dec = decoreba();
    const md = materiaDeHoje();
    const dm = md.ids.map(dadosTopico);
    const da = aquecimentoIds(md.ids).map(dadosTopico);
    const cM = dm.reduce((a, d) => a + d.cards.length, 0), fM = dm.reduce((a, d) => a + d.feitos, 0);
    const cA = da.reduce((a, d) => a + d.cards.length, 0), fA = da.reduce((a, d) => a + d.feitos, 0);
    const tile = (k, rot, val, sub) => '<button type="button" class="gc-tl' + (S.cartAba === k ? ' on' : '') + '" data-carta="' + k + '" aria-pressed="' + (S.cartAba === k) + '"><span>' + rot + '</span><b>' + val + '</b><em>' + sub + '</em></button>';
    let h = cab('Cartões').replace('<div class="gc-cab-acoes">', '<div class="gc-cab-acoes"><button type="button" class="gc-mini gc-mini-cab" data-a="novo">' + ico('mais', 14, 2.4) + 'Criar</button>');
    h += '<div class="gc-tiles">' + tile('decoreba', 'Decoreba', num(dec.fila), 'na fila de hoje') + tile('hoje', 'Matéria de hoje', num(Math.max(0, cM - fM)), cM ? 'de ' + num(cM) + ' a fazer' : 'sem cartões hoje') +
      tile('aquec', 'Aquecimento', num(da.length), da.length === 1 ? 'tópico · ' + num(cA) + ' cartões' : 'tópicos · ' + num(cA) + ' cartões') + tile('materia', 'Por matéria', num(deck().length), 'todos os cartões') + '</div>';
    if (S.cartAba === 'decoreba') {
      const ops = [10, 20, 30, 50, 999]; if (ops.indexOf(dec.lim) < 0) ops.splice(ops.length - 1, 0, dec.lim);
      const falta = dec.fila * mediaPorCartao();
      h += '<section class="gc-cd gc-pil"><span class="gc-eb">Decoreba · seleção do dia</span><div class="gc-sub gc-mt">Entrega: ' + esc(dec.modo) + '</div>' +
        '<div class="gc-lin gc-mt2"><b class="gc-tt gc-t22">' + num(dec.feitos) + ' de ' + num(dec.total) + ' dominados</b><span class="gc-sub">' + (dec.fila ? minutos(falta) + ' restantes' : 'fila do dia concluída') + '</span></div>' + barra(pct(dec.feitos, dec.total || 1)) +
        '<div class="gc-sub gc-mt2">Limite por dia</div><div class="gc-lim" style="grid-template-columns:repeat(' + ops.length + ',minmax(0,1fr))">' + ops.map((v) => '<button type="button" class="gc-ch2' + (v === dec.lim ? ' on' : '') + '" data-lim="' + v + '" aria-pressed="' + (v === dec.lim) + '">' + (v >= 999 ? 'Sem limite' : v) + '</button>').join('') + '</div>' +
        '<button type="button" class="gc-btn gc-btn-g gc-mt2" data-a="dec"' + (dec.total ? '' : ' disabled') + '>' + ico('play', 16) + (dec.fila ? 'Estudar ' + plural(dec.fila, 'cartão', 'cartões') : 'Revisão extra') + '</button>' +
        '<button type="button" class="gc-btn2 gc-mt2" data-a="decEst">Estatística e modo de entrega</button></section>';
    } else if (S.cartAba === 'hoje') {
      h += '<section class="gc-cd gc-pil gc-pil0"><div class="gc-pcab"><span class="gc-eb">Matéria de hoje · PDF em leitura</span><div class="gc-sub gc-mt">' + (md.per ? esc(md.per.meta.materia) + ' · dia ' + md.per.dia + ' de ' + md.per.dias + ' · ' + fM + ' de ' + cM + ' feitos' : 'Nenhuma leitura em andamento hoje.') + '</div>' + (cM ? barra(pct(fM, cM)) : '') + '</div>' +
        (dm.length ? dm.map((d) => linhaTopicoCartao(d, 'Meta ' + esc(md.per.meta.numeroMeta) + ' · ' + esc(d.top.materia || ''))).join('') : '') +
        (md.per && md.per.naoLigados && md.per.naoLigados.length ? '<div class="gc-sub gc-pnota">Sem cartões ligados: ' + esc(md.per.naoLigados.join(', ')) + '</div>' : '') + '</section>';
    } else if (S.cartAba === 'aquec') {
      h += '<section class="gc-cd gc-pil gc-pil0"><div class="gc-pcab"><span class="gc-eb">Aquecimento · antes das questões</span><div class="gc-sub gc-mt">Cartões dos tópicos das revisões de hoje · ' + fA + ' de ' + cA + ' feitos</div>' + (cA ? barra(pct(fA, cA)) : '') + '</div>' +
        (da.length ? da.map((d) => linhaTopicoCartao(d)).join('') : '<div class="gc-sub gc-pnota">Nenhuma revisão de questões programada para hoje.</div>') + '</section>' +
        '<button type="button" class="gc-link gc-centro" data-tab="revisoes">São os mesmos tópicos da aba <b>Revisões ›</b></button>';
    } else {
      /* por matéria: só tópicos que têm cartões */
      const porMat = new Map();
      topicosEstado().forEach((t) => { const n = deck().filter((c) => c.idTopico === t.id && TIPOS_REV.indexOf(c.tipo) >= 0).length; if (!n) return; const k = t.materia || '—'; if (!porMat.has(k)) porMat.set(k, []); porMat.get(k).push(t.id); });
      const mats = Array.from(porMat.keys());
      if (!mats.length) return h + vazio('Ainda não há cartões.');
      if (mats.indexOf(S.cartMat) < 0) S.cartMat = mats[0];
      const ds = porMat.get(S.cartMat).map(dadosTopico);
      h += chips(mats.map((m) => [m, m.replace(/^Direito /, ''), null]), S.cartMat, 'data-cmat');
      h += '<section class="gc-cd gc-pil gc-pil0"><div class="gc-pcab gc-lin"><span class="gc-eb">' + esc(S.cartMat) + '</span><span class="gc-sub">' + plural(ds.reduce((a, d) => a + d.cards.length, 0), 'cartão', 'cartões') + '</span></div>' +
        ds.map((d) => linhaTopicoCartao(d, plural(d.cards.length, 'cartão', 'cartões') + ' · ' + num(d.dominados) + ' dominados')).join('') + '</section>';
    }
    return h;
  }
  function telaCartaoTopico(v) {
    const id = v.id;
    const d = dadosTopico(id);
    const mg = mediaPorCartao();
    const qtd = Math.max(1, Math.min(Math.max(1, d.cards.length), Number((tentar(() => window.fcxCfgRev(id), {}) || {}).qtd) || 1));
    const blocos = d.cards.length ? (tentar(() => window.fcxBlocosDoTopico(id, qtd), []) || []) : [];
    const domDe = (b) => Object.keys(b.dominadosSet || {}).filter((k) => b.dominadosSet[k]).length;
    const domB = blocos.reduce((a, b) => a + domDe(b), 0);
    const prev = blocos.reduce((a, b) => a + (b.concluido ? 0 : Math.max(0, (b.totalBloco || (b.cardsOriginais || []).length) - domDe(b))), 0);
    const prox = blocos.findIndex((b) => !b.concluido);
    const md = materiaDeHoje();
    const origem = md.ids.indexOf(id) >= 0 ? 'Matéria de hoje' : (aquecimentoIds(md.ids).indexOf(id) >= 0 ? 'Aquecimento' : '');
    let h = cabPainel(v.volta || 'Cartões', d.top.topico || 'Tópico', esc(d.top.materia || '') + (origem ? ' · ' + origem : ''));
    h += '<div class="gc-kps gc-kps2">' + kpi('Cartões', num(d.cards.length)) + kpi('Feitos hoje', d.feitos + '<small> de ' + d.cards.length + '</small>') +
      kpi('Acerto', d.nunca ? '—' : d.pct + '%', d.ac + ' certos · ' + d.er + ' erros', d.nunca ? '' : cor(d.pct)) + kpi('Dominados', domB + '<small> de ' + d.cards.length + '</small>') + '</div>';
    if (!d.cards.length) return h + vazio('Este tópico ainda não tem cartões.');
    let ini = 1;
    const linhas = blocos.map((b, i) => {
      const tot = b.totalBloco || (b.cardsOriginais || []).length; const dm = domDe(b);
      const de = ini, ate = ini + tot - 1; ini += tot;
      return '<div class="gc-bl' + (b.concluido ? ' feito' : '') + '"><div><div class="gc-lin"><b>Bloco ' + (i + 1) + (b.concluido ? ' ✓' : '') + '</b><span class="gc-sub">' + (dm ? dm + ' de ' + tot + ' dominados' : 'cartões ' + de + '–' + ate) + '</span></div>' + barra(pct(dm, tot)) + '</div>' +
        '<button type="button" class="gc-btn2' + (i === prox ? ' forte' : '') + '" data-bloco="' + i + '">' + (b.concluido ? 'Refazer' : dm ? 'Retomar' : 'Iniciar') + '</button></div>';
    }).join('');
    h += '<section class="gc-cd gc-pil gc-pil0"><div class="gc-pcab gc-lin"><div><b>Blocos</b><div class="gc-sub">' + (prev ? minutos(prev * mg) + ' · ' : '') + Math.round(mg) + ' s por cartão</div></div>' +
      '<div class="gc-step"><button type="button" class="gc-stb" data-qtd="' + (qtd - 1) + '" aria-label="Menos blocos"' + (qtd <= 1 ? ' disabled' : '') + '>−</button><b>' + qtd + '</b><button type="button" class="gc-stb" data-qtd="' + (qtd + 1) + '" aria-label="Mais blocos"' + (qtd >= Math.min(50, d.cards.length) ? ' disabled' : '') + '>+</button></div></div>' + linhas + '</section>';
    h += '<button type="button" class="gc-btn gc-btn-g gc-mt2" data-a="estudar">' + ico('play', 16) + 'Estudar este tópico' + (blocos.length > 1 && prox >= 0 ? ' · bloco ' + (prox + 1) : '') + '</button>';
    const T = d.top; const E0 = EST(); const at = ((E0 && E0.painel && E0.painel.atividadesHoje) || []).find((x) => x.idTopico === id) || {};
    h += '<div class="gc-duo gc-mt"><button type="button" class="gc-btn2" data-reg="' + esc(T.idMateria || '') + '|' + esc(id) + '|' + Number(at.questoesPlanejadas || 0) + '">Registrar questões</button><button type="button" class="gc-btn2" data-a="zerar">Zerar blocos</button></div>';
    return h;
  }

  /* ================================================================== ACOMPANHAMENTO */
  function telaAcomp() {
    const R = revisoesDia(); const qd = questoesPorDia(); const h0 = hoje();
    const feitas = (qd[h0] || { q: 0 }).q, totQ = feitas + R.qPend;
    const F = tentar(() => window.L2Freq && window.L2Freq.sequencia(), null);
    const LH = leiturasHoje()[0];
    const A = (tentar(() => window.APOST._apostilas(), []) || []).filter((a) => !a.revisao && !a.lei);
    let lidas = 0, falt = 0;
    A.forEach((ap) => { const v = tentar(() => window.APOST._vinculo(ap), null); const pr = v ? tentar(() => window.APOST._prog(v.docId, window.APOST._reserva(ap, v)), null) : null; if (pr) { lidas += pr.max; falt += pr.restantes; } else falt += Number(ap.paginasPlan || 0); });
    const dec = decoreba(); const md = materiaDeHoje();
    const dm = md.ids.map(dadosTopico), da = aquecimentoIds(md.ids).map(dadosTopico);
    const rM = dm.reduce((a, d) => a + Math.max(0, d.cards.length - d.feitos), 0), rA = da.reduce((a, d) => a + Math.max(0, d.cards.length - d.feitos), 0);
    const s0 = aprovJanela(0);
    let cA = 0, cE = 0; deck().forEach((c) => { cA += c.totalAcertos || 0; cE += c.totalErros || 0; });
    const pc = cA + cE ? pct(cA, cA + cE) : null;
    const atr = R.pend.filter((i) => i.situacao === 'Atrasada').length;
    const lin = (tab, rot, val, sub, p, c) => '<button type="button" class="gc-ac" data-tab="' + tab + '"><div class="gc-lin"><span>' + rot + '</span><b class="gc-tt">' + val + '</b></div><div class="gc-sub">' + sub + '</div>' + (p != null ? barra(p, c) : '') + '</button>';
    let h = cabPainel('Voltar', 'Acompanhamento', 'Hoje · toque para abrir a aba');
    h += '<section class="gc-cd gc-pil0">' +
      lin('revisoes', 'Revisões', R.conc.length + ' de ' + R.deHoje.length, plural(R.pend.length, 'pendente', 'pendentes') + (atr ? ' · ' + atr + ' atrasada' + (atr > 1 ? 's' : '') : ''), pct(R.conc.length, R.deHoje.length)) +
      lin('questoes', 'Questões do dia', num(feitas) + ' / ' + num(totQ), R.qPend ? 'faltam ' + num(R.qPend) + ' questões' : 'meta do dia cumprida', pct(feitas, totQ)) +
      lin('questoes', 'Frequência', plural(F ? F.atual : 0, 'dia', 'dias'), 'seguidos · recorde ' + num(F ? F.recorde : 0)) +
      (LH ? lin('pdfs', 'Leitura de hoje', LH.x ? num(LH.x.lidas) + ' / ' + num(LH.x.meta) : (LH.feita ? 'feita' : '—'), esc(LH.nome) + (LH.x ? ' · ' + esc(LH.x.sit.txt) : ''), LH.x ? LH.x.pct : null) : '') +
      lin('pdfs', 'Apostilas', pct(lidas, lidas + falt) + '%', num(lidas) + ' págs. lidas · faltam ' + num(falt), pct(lidas, lidas + falt)) +
      lin('cartoes', 'Cartões para hoje', num(dec.fila + rM + rA), 'Decoreba ' + num(dec.fila) + ' · Matéria de hoje ' + num(rM) + ' · Aquecimento ' + num(rA)) +
      lin('questoes', 'Desempenho geral', s0.p == null ? '—' : '<span class="' + cor(s0.p) + '">' + s0.p + '%</span>', 'acerto nas questões da semana' + (pc != null ? ' · cartões ' + pc + '%' : ''), s0.p, s0.p != null && s0.p < 80 ? '#FF5C63' : '#2BC48A') +
      '</section>';
    return h;
  }

  /* ================================================================== AJUSTES */
  const AJ = [
    ['Estudo', [
      ['cron', 'Cronograma completo'], ['desemp', 'Desempenho completo'], ['apost', 'Apostilas e materiais'], ['leitor', 'Leitor de PDF'], ['questoesArea', 'Questões · tópicos e estatísticas'], ['teoria', '+ Estudei a teoria hoje']]],
    ['Cartões', [['novo', 'Criar cartão'], ['importar', 'Importar lote'], ['gerenciar', 'Gerenciar cartões (tela completa)']]],
    ['Conta e dados', [['cadastros', 'Matérias e tópicos'], ['config', 'Configurações de estudo'], ['perfil', 'Meu perfil'], ['usuarios', 'Tempo de uso'], ['sync', 'Sincronizar agora'], ['excel', 'Exportar relatório (.xlsx)'], ['supa', 'Credenciais Supabase']]]
  ];
  const ehAdmin = () => tentar(() => !!window.GUsuarios.estado().situacao.admin, false);
  function telaAjustes() {
    return cabPainel('Voltar', 'Ajustes') + AJ.map(([g, itens]) => '<div class="gc-eb gc-sec">' + g + '</div><div class="gc-menu">' +
      itens.map(([k, r]) => '<button type="button" data-aj="' + k + '"><span>' + (k === 'usuarios' && ehAdmin() ? 'Usuários e tempo de uso' : r) + '</span>' + ico('seta', 18, 2) + '</button>').join('') + '</div>').join('');
  }
  function ajuste(k) {
    const area = (a, t, extra) => abrirArea(() => { if (typeof window.lumenIrArea === 'function') window.lumenIrArea(a); else window.irParaAreaPrincipal(a); if (extra) extra(); }, t);
    if (k === 'cron') area('organizacao', 'Cronograma');
    if (k === 'desemp') area('desempenho', 'Desempenho');
    if (k === 'apost') area('apostilas', 'Apostilas');
    if (k === 'questoesArea') area('questoes', 'Questões');
    if (k === 'gerenciar') { window.__luAreaCompleta = true; area('cartoes', 'Cartões'); }
    if (k === 'cadastros') area('organizacao', 'Matérias e tópicos', () => chamar('irParaAba', 'cadastros'));
    if (k === 'config') area('organizacao', 'Configurações', () => chamar('irParaAba', 'config'));
    if (k === 'leitor') tentar(() => window.LeitorPDF && window.LeitorPDF.biblioteca());
    if (k === 'teoria') chamar('abrirModalTeoriaHoje');
    if (k === 'novo') chamar('abrirModalNovoFlashcard');
    if (k === 'importar') chamar('abrirModalImportarCSV');
    if (k === 'perfil') chamar('abrirModalPerfil');
    if (k === 'usuarios') area('usuarios', 'Tempo de uso');
    if (k === 'sync') { chamar('carregarSistema'); aviso('Sincronizando…'); }
    if (k === 'excel') chamar('exportarRelatorioExcel');
    if (k === 'supa') chamar('abrirModalConexaoSupabase');
  }
  function aviso(t) { tentar(() => (typeof notificar === 'function' ? notificar(t) : null)); }

  /* ------------------------------------------------------------------ montagem */
  function montar() {
    if ($('gcApp')) return;
    instalarCss();
    const app = document.createElement('div'); app.id = 'gcApp'; app.className = 'no-print';
    app.innerHTML = '<div id="gcCorpo"></div>';
    const tab = document.createElement('nav'); tab.id = 'gcTab'; tab.className = 'no-print'; tab.setAttribute('aria-label', 'Navegação principal');
    tab.innerHTML = ABAS.map(([k, r]) => '<button type="button" data-tab="' + k + '">' + ico(k, 22, 1.8) + '<span>' + r + '</span><b class="gc-bd" id="gcBd_' + k + '" hidden></b></button>').join('');
    const volta = document.createElement('div'); volta.id = 'gcVoltar'; volta.className = 'no-print';
    volta.innerHTML = '<button type="button" data-a="sairArea">' + ico('voltar', 18, 2.2) + 'Voltar ao Gestor</button><span id="gcVoltarTxt"></span>';
    const main = $('mainContainerDemaisAreas');
    if (main && main.parentNode) main.parentNode.insertBefore(app, main); else document.body.appendChild(app);
    document.body.appendChild(tab); document.body.appendChild(volta);
    [app, tab, volta].forEach((el) => el.addEventListener('click', aoClicar));
    app.addEventListener('input', (ev) => { if (ev.target && ev.target.id === 'gcBuscaPdf') { S.pdfBusca = ev.target.value; const y = window.scrollY; render(true); const i = $('gcBuscaPdf'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } window.scrollTo(0, y); } });
  }
  function aoClicar(ev) {
    const el = ev.target.closest('button, [data-a]'); if (!el || el.disabled) return;
    const g = (n) => el.getAttribute(n);
    if (g('data-tab')) { irTab(g('data-tab')); return; }
    const a = g('data-a');
    if (a === 'voltar') return voltar();
    if (a === 'acomp') return abrir({ v: 'acomp' });
    if (a === 'ajustes') return abrir({ v: 'ajustes' });
    if (a === 'sairArea') return voltarAoApp();
    if (a === 'busca') { S.pdfBuscaAberta = !S.pdfBuscaAberta; if (!S.pdfBuscaAberta) S.pdfBusca = ''; render(true); const i = $('gcBuscaPdf'); if (i) i.focus(); return; }
    if (a === 'novo') return chamar('abrirModalNovoFlashcard');
    if (a === 'decEst') return abrir({ v: 'dec', volta: 'Cartões' });
    if (a === 'dec') { prepararSessao(); chamar('iniciarSessaoZerarDecorebaHoje'); return; }
    const v = vistaAtual();
    if (a === 'estudar' && v) { prepararSessao(); tentar(() => window.fcxRevExecutar(v.id)); return; }
    if (a === 'zerar' && v) { if (window.confirm('Zerar o progresso dos blocos deste tópico? Os cartões e o histórico não são apagados.')) { tentar(() => window.fcxRevResetar(v.id)); render(true); } return; }
    if (g('data-matf')) { S.matFiltro = g('data-matf'); return render(true); }
    if (g('data-mat') != null) return abrir({ v: 'materia', mat: g('data-mat') });
    if (g('data-top') != null && v && v.v === 'materia') { const m = materias().find((x) => x.nome === v.mat); const t = m && m.tops[Number(g('data-top'))]; if (t) abrir({ v: 'topico', mat: m.nome, nome: t.nome }); return; }
    if (g('data-pdf') != null) { const ap = (tentar(() => window.APOST._apostilas(), []) || []).find((x) => x.chave === g('data-pdf')); if (ap) abrir({ v: 'topico', mat: ap.materia, nome: ap.nome, volta: 'PDFs' }); return; }
    if (g('data-ler')) return lerApostila(g('data-ler'));
    if (g('data-tec')) return resolverTec(g('data-tec'));
    if (g('data-reg') != null) { const [m, t, q] = g('data-reg').split('|'); return registrar(m, t, q); }
    if (g('data-ctop')) return abrir({ v: 'ctop', id: g('data-ctop'), volta: v ? (v.v === 'topico' ? 'Tópico' : 'Voltar') : 'Cartões' });
    if (g('data-carta')) { S.cartAba = g('data-carta'); gravarSS('cartAba', S.cartAba); return render(true); }
    if (g('data-cmat')) { S.cartMat = g('data-cmat'); gravarSS('cartMat', S.cartMat); return render(true); }
    if (g('data-lim')) { tentar(() => atualizarLimiteDiarioDecoreba(Number(g('data-lim')))); return render(true); }
    if (g('data-pdff')) { S.pdfFiltro = g('data-pdff'); gravarSS('pdfFiltro', S.pdfFiltro); return render(true); }
    if (g('data-reva')) { S.revAba = g('data-reva'); return render(true); }
    if (g('data-qtd') && v) { tentar(() => window.fcxRevDefinirQtd(v.id, Number(g('data-qtd')))); return render(true); }
    if (g('data-bloco') && v) { prepararSessao(); tentar(() => window.fcxRevIniciarBloco(v.id, Number(g('data-bloco')))); return; }
    if (g('data-aj')) return ajuste(g('data-aj'));
  }

  let ultimaAss = '', ultimaVista = '';
  function assinatura() {
    const t = tel();
    return [S.tab, JSON.stringify(S.pilha), S.cartAba, S.cartMat, S.matFiltro, S.pdfFiltro, S.revAba, S.pdfBuscaAberta, S.pdfBusca,
      deck().length, deck().reduce((s, c) => s + (c.totalRevisoes || 0), 0), Object.keys(t).length,
      itensQ().map((i) => i.idTopico + i.situacao + i.dataPlanejada).join(','), sessoes().length, topicosEstado().length,
      metas().reduce((s, m) => s + (m.partesConcluidas || 0), 0) + ':' + metas().length,
      tentar(() => Object.keys(window.APOST._docs()).length + ':' + Object.values(window.APOST._docs()).reduce((s, d) => s + Number(((d || {}).posicao || {}).max || 0), 0), ''),
      tentar(() => DEC_LIMITE_DIARIO, ''), tentar(() => window.DEC_MOTOR.modo(), ''), tentar(() => decorebaFeitosHoje_().size, ''), tentar(() => JSON.stringify(window.TEC.todos()).length, '')].join('|');
  }
  function render(forcar) {
    const corpo = $('gcCorpo'); if (!corpo || S.modo !== 'app') return;
    const ass = assinatura();
    if (!forcar && ass === ultimaAss) return;
    ultimaAss = ass;
    cacheTop.clear();
    const v = vistaAtual();
    let h = '';
    try {
      if (v && v.v === 'acomp') h = telaAcomp();
      else if (v && v.v === 'ajustes') h = telaAjustes();
      else if (v && v.v === 'materia') h = telaMateria(v);
      else if (v && v.v === 'topico') h = telaTopico(v);
      else if (v && v.v === 'ctop') h = telaCartaoTopico(v);
      else if (v && v.v === 'dec') h = telaDecoreba(v);
      else if (S.tab === 'materias') h = telaMaterias();
      else if (S.tab === 'questoes') h = telaQuestoes();
      else if (S.tab === 'pdfs') h = telaPdfs();
      else if (S.tab === 'revisoes') h = telaRevisoes();
      else h = telaCartoes();
    } catch (e) { console.error('[celular]', e); h = cab('Gestor de Estudo') + vazio('Não consegui montar esta tela. Toque em outra aba ou em Ajustes › Sincronizar agora.'); }
    const chaveVista = S.tab + '|' + (v ? v.v + (v.mat || '') + (v.nome || '') + (v.id || '') : '');
    const y = window.scrollY;
    corpo.innerHTML = h;
    if (chaveVista !== ultimaVista) { corpo.classList.remove('gc-entra'); void corpo.offsetWidth; corpo.classList.add('gc-entra'); ultimaVista = chaveVista; }
    else window.scrollTo(0, y);
    if (v && v.v === 'dec') tentar(() => window.DEC_TELA.ligar(corpo, { redesenhar: () => render(true), estudar: () => { prepararSessao(); chamar('iniciarSessaoZerarDecorebaHoje'); } }));
    marcarTab(); badges();
  }
  function marcarTab() { const b = $('gcTab'); if (b) b.querySelectorAll('button').forEach((x) => { const on = x.getAttribute('data-tab') === S.tab; x.classList.toggle('on', on); x.setAttribute('aria-current', on ? 'page' : 'false'); }); }
  function badges() {
    const R = tentar(revisoesDia, null);
    const set = (k, n) => { const e = $('gcBd_' + k); if (e) { e.hidden = !n; e.textContent = n > 99 ? '99+' : (n || ''); } };
    set('revisoes', R ? R.pend.length : 0);
    const dec = tentar(decoreba, { fila: 0 });
        set('cartoes', dec ? dec.fila : 0); /* só a Decoreba do dia: os demais estão nos quadros da aba */
  }

  /* sessão de cartões: enquanto o player (ou o resumo final) está na tela, ele manda */
  /* o player é position:fixed (sem offsetParent): vale a classe 'hidden' que o próprio player controla */
  function visivel(id) { const e = $(id); return !!(e && !e.classList.contains('hidden') && getComputedStyle(e).display !== 'none'); }
  function vigiar() {
    if (!document.body.classList.contains('gc-on')) return;
    const naSessao = visivel('fcSessaoPlayer') || visivel('fcPainelDiagnosticoFinal') || !!$('fcxEscolhaBloco');
    if (S.modo === 'app' && naSessao) { S.scrollApp = window.scrollY; S.modo = 'sessao'; S.sessaoEm = Date.now(); aplicarModo(); return; }
    if (S.modo === 'sessao' && !naSessao && Date.now() - S.sessaoEm > 1500) { voltarAoApp(); return; }
    if (S.modo === 'app' && !document.hidden) {
      const at = document.activeElement;
      if (at && at.id === 'gcBuscaPdf') return;
      render(false);
    }
  }

  function aplicarTela() {
    const on = celular();
    document.body.classList.toggle('gc-on', on);
    if (on) { montar(); aplicarModo(); render(true); }
    else document.body.classList.remove('gc-app', 'gc-area', 'gc-sessao');
  }
  function iniciar() {
    aplicarTela();
    window.matchMedia(MQ).addEventListener('change', aplicarTela);
    setInterval(vigiar, 700);
    ['gr-sync-pronto', 'gr-doc-sincronizado', 'gr-tec-links'].forEach((n) => window.addEventListener(n, () => setTimeout(() => render(true), 300)));
  }

  /* ------------------------------------------------------------------ estilo (identidade preta, vermelha e azul) */
  function instalarCss() {
    if ($('gcEstilo')) return;
    const s = document.createElement('style'); s.id = 'gcEstilo';
    s.textContent = `
#gcApp, #gcTab, #gcVoltar { display: none; }
body.gc-on #luTabbar, body.gc-on .lu-mob, body.gc-on #plMobCartHero { display: none !important; }
body.gc-on { padding-bottom: 0 !important; }
body.gc-app #appHeaderPrincipal, body.gc-app #mainContainerDemaisAreas, body.gc-app #area-agenda, body.gc-app #plTopoBtn, body.gc-app #l2Atalhos { display: none !important; }
body.gc-app { background-color: #0B0F1A !important; color-scheme: dark; }
body.gc-app #gcApp { display: block; }
body.gc-app #gcTab { display: flex; }
body.gc-area #appHeaderPrincipal, body.gc-sessao #appHeaderPrincipal { display: none !important; }
body.gc-area #gcVoltar { display: flex; }
body.gc-area #mainContainerDemaisAreas { padding-top: calc(60px + env(safe-area-inset-top)) !important; display: block !important; }
body.gc-sessao #mainContainerDemaisAreas { display: block !important; }
/* registrar questões: só o formulário, sem as abas antigas */
body.gc-registrar #area-questoes > div:first-child, body.gc-registrar #aba-registrar > div:first-child, body.gc-registrar #l2Questoes { display: none !important; }
#gcApp { --r: #F5222D; --r2: #DC1C28; --rt: #FF5C63; --b: #3D7BFF; --bt: #7FA6FF; --sup: #151B2A; --bor: rgba(255,255,255,.08); --t1: #F2F3F7; --t2: #A3A8B8; --t3: #8A90A3;
  width: 100%; max-width: 560px; margin: 0 auto; box-sizing: border-box; padding: calc(14px + env(safe-area-inset-top)) 16px calc(104px + env(safe-area-inset-bottom));
  color: var(--t1); font-family: 'Manrope', system-ui, -apple-system, sans-serif; font-size: 15px; -webkit-tap-highlight-color: transparent; }
#gcApp::before { content: ''; position: fixed; left: 0; right: 0; top: 0; height: 3px; z-index: 41; background: linear-gradient(90deg, #F5222D 0 50%, #3D7BFF 50% 100%); }
#gcApp button { font: inherit; color: inherit; text-align: left; cursor: pointer; -webkit-appearance: none; appearance: none; }
#gcApp b { font-weight: 700; }
#gcCorpo.gc-entra { animation: gcEntra .22s cubic-bezier(.2,.7,.2,1); }
@keyframes gcEntra { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { #gcCorpo.gc-entra { animation: none; } }
.gc-eb { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: var(--t3); }
.gc-tt { font-family: 'Chakra Petch', 'Manrope', sans-serif; font-weight: 600; color: var(--t1); margin: 0; }
.gc-t22 { font-size: 21px; }
.gc-sub { font-size: 12.8px; color: var(--t2); line-height: 1.4; }
#gcApp .gc-r { color: var(--rt) !important; } #gcApp .ok { color: #2BC48A !important; } #gcApp .er { color: var(--rt) !important; } #gcApp .az { color: var(--bt) !important; } .gc-claro { color: var(--t1); }
.gc-nw { white-space: nowrap; } .gc-mt { margin-top: 6px; } .gc-mt2 { margin-top: 12px; } .gc-centro { justify-content: center !important; text-align: center !important; }
.gc-cab { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; margin: 6px 0 14px; }
.gc-cab h1 { font-size: 28px; line-height: 1.1; margin-top: 4px; }
.gc-cab-acoes { display: flex; gap: 8px; align-items: center; }
.gc-ib { width: 44px; height: 44px; border-radius: 12px; display: flex !important; align-items: center; justify-content: center; background: var(--sup); border: 1px solid var(--bor); color: #C9CCD6 !important; }
.gc-cabp { margin: 0 0 14px; }
.gc-volta { display: inline-flex !important; align-items: center; gap: 4px; min-height: 40px; padding: 0 6px 0 0; border: 0; background: none; font-size: 14px !important; font-weight: 600; color: #C9CCD6 !important; }
.gc-tt-p { font-size: 25px; line-height: 1.15; margin-top: 2px; }
.gc-cabp .gc-sub { margin-top: 4px; }
.gc-cd { display: block; width: 100%; box-sizing: border-box; background: var(--sup); border: 1px solid var(--bor); border-radius: 14px; padding: 12px 14px; }
button.gc-cd:active, .gc-trow:active, .gc-ac:active, .gc-menu button:active { background: #141724; }
.gc-cd.hoje { border-color: rgba(245,34,45,.45); }
.gc-lista { display: flex; flex-direction: column; gap: 8px; }
.gc-lin { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }
.gc-lin > b { font-size: 15.5px; min-width: 0; }
.gc-bar { height: 6px; border-radius: 3px; background: rgba(255,255,255,.08); overflow: hidden; margin-top: 9px; flex: 1; min-width: 40px; }
.gc-lin .gc-bar { margin-top: 0; align-self: center; }
.gc-bar i { display: block; height: 100%; background: var(--b); border-radius: 3px; transition: width .4s ease; }
.gc-kps { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 8px; margin-bottom: 12px; }
.gc-kps2 { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-flow: row; grid-auto-columns: auto; }
.gc-kp { padding: 10px 12px; border-radius: 12px; background: var(--sup); border: 1px solid var(--bor); min-width: 0; }
.gc-kp span { display: block; font-size: 11.5px; color: var(--t2); }
.gc-kp b { display: block; font-family: 'Chakra Petch', sans-serif; font-size: 21px; font-weight: 600; margin-top: 1px; font-variant-numeric: tabular-nums; }
.gc-kp small { font-size: 13px; color: var(--t3); font-family: 'Manrope', sans-serif; }
.gc-kp em { display: block; font-style: normal; font-size: 11.5px; color: var(--t3); margin-top: 1px; }
.gc-chips { display: flex; gap: 6px; overflow-x: auto; margin: 0 -16px 12px; padding: 0 16px; scrollbar-width: none; }
.gc-chips::-webkit-scrollbar { display: none; }
.gc-ch { flex-shrink: 0; min-height: 38px; padding: 0 14px; border-radius: 19px; font-size: 13.5px !important; font-weight: 600; color: #C9CCD6 !important; border: 1px solid rgba(255,255,255,.14); background: transparent; white-space: nowrap; }
.gc-ch small { opacity: .7; font-weight: 700; margin-left: 2px; }
.gc-ch.on { background: var(--t1); color: #0B0F1A !important; border-color: var(--t1); }
.gc-mat .gc-lin > b { font-size: 16px; }
.gc-mat .gc-sub { margin-top: 2px; }
.gc-eb.gc-r { letter-spacing: .08em; white-space: nowrap; }
.gc-sec { margin: 18px 2px 8px; }
.gc-tp { display: flex !important; align-items: center; gap: 12px; }
.gc-tp.apagado { opacity: .72; }
.gc-tp.feita { opacity: .7; }
.gc-tp-txt { flex: 1; min-width: 0; }
.gc-tp-txt > b { display: block; font-size: 15px; line-height: 1.3; }
.gc-st { width: 26px; height: 26px; border-radius: 13px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; border: 1.5px solid rgba(255,255,255,.2); color: #fff; }
.gc-st-ok { background: var(--b); border-color: var(--b) !important; }
.gc-st-hj { border-color: var(--r) !important; box-shadow: 0 0 0 3px rgba(245,34,45,.22); }
.gc-st-pa { border-color: var(--b) !important; background: linear-gradient(90deg, var(--b) 50%, transparent 50%); }
.gc-pils { display: flex; flex-direction: column; gap: 10px; }
.gc-pil { margin-bottom: 10px; }
.gc-pils .gc-pil { margin-bottom: 0; }
.gc-pil0 { padding: 0; overflow: hidden; }
.gc-pcab { padding: 13px 14px 12px; }
.gc-pnota { padding: 12px 14px; border-top: 1px solid var(--bor); }
.gc-nome { display: block; font-size: 16px; }
.gc-big { font-family: 'Chakra Petch', sans-serif; font-size: 27px; font-weight: 600; }
.gc-big small { font-size: 14px; color: var(--t3); font-family: 'Manrope', sans-serif; font-weight: 600; }
.gc-btn, .gc-btn2 { display: flex !important; align-items: center; justify-content: center !important; gap: 8px; width: 100%; min-height: 46px; border-radius: 12px; font-weight: 700; font-size: 14.5px !important; text-align: center !important; box-sizing: border-box; }
.gc-btn { background: linear-gradient(135deg, #E0202B, #B5121C); color: #fff !important; border: 0; box-shadow: 0 10px 24px -14px rgba(220,28,40,.9); }
.gc-btn:active { transform: scale(.985); }
.gc-btn[disabled] { opacity: .5; }
.gc-btn-g { min-height: 52px; font-size: 15.5px !important; }
.gc-btn2 { background: transparent; color: var(--t1) !important; border: 1px solid rgba(255,255,255,.16); font-weight: 600; }
.gc-btn2.forte { border-color: var(--t1); }
.gc-duo { display: flex; gap: 8px; }
.gc-duo > * { flex: 1; }
.gc-mini { display: inline-flex !important; align-items: center; gap: 4px; min-height: 34px; padding: 0 12px; border-radius: 17px; border: 1px solid rgba(255,255,255,.16); background: transparent; font-size: 13px !important; font-weight: 700; }
.gc-mini-cab { min-height: 44px; border-radius: 12px; background: var(--sup); }
.gc-link { display: flex !important; justify-content: space-between; align-items: center; gap: 8px; width: 100%; border: 0; background: none; padding: 6px 0 0; font-size: 12.8px !important; color: var(--t2) !important; min-height: 32px; }
.gc-link b { color: var(--t1); white-space: nowrap; }
.gc-freq { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 5px; margin-top: 10px; }
.gc-fl { font-family: 'JetBrains Mono', monospace; font-size: 10px; color: var(--t3); text-align: center; }
.gc-fq { height: 18px; border-radius: 4px; background: rgba(255,255,255,.06); }
.gc-fq.n1 { background: rgba(61,123,255,.45); } .gc-fq.n2 { background: rgba(61,123,255,.72); } .gc-fq.n3 { background: var(--b); }
.gc-fq.hj { box-shadow: 0 0 0 2px var(--r); }
.gc-fq.fut { background: transparent; border: 1px dashed rgba(255,255,255,.12); box-sizing: border-box; }
.gc-ml { display: grid; grid-template-columns: minmax(0, 120px) minmax(0, 1fr) 40px 16px; align-items: center; gap: 10px; font-size: 13px; min-height: 32px; }
.gc-ml > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gc-ml .gc-bar { margin: 0; }
.gc-busca input { width: 100%; box-sizing: border-box; min-height: 46px; border-radius: 12px; border: 1px solid rgba(255,255,255,.16); background: var(--sup); color: var(--t1); padding: 0 14px; font-size: 16px; margin-bottom: 12px; outline: none; }
.gc-busca input:focus { border-color: var(--bt); }
.gc-pdf .gc-lin > b { font-size: 15px; }
.gc-seg { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; padding: 4px; border-radius: 12px; background: var(--sup); border: 1px solid var(--bor); margin-bottom: 12px; }
.gc-seg button { min-height: 40px; border-radius: 9px; border: 0; background: transparent; color: var(--t2) !important; font-size: 13.5px !important; font-weight: 600; text-align: center !important; }
.gc-seg button.on { background: var(--t1); color: #0B0F1A !important; }
.gc-rev .gc-lin > b { font-size: 15px; }
.gc-tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-bottom: 12px; }
.gc-tl { display: block; padding: 10px 12px; border-radius: 12px; background: var(--sup); border: 1px solid var(--bor); min-height: 78px; transition: border-color .15s, box-shadow .15s; }
.gc-tl span { display: block; font-size: 12.5px; color: var(--t2); }
.gc-tl b { display: block; font-family: 'Chakra Petch', sans-serif; font-size: 22px; font-weight: 600; margin: 1px 0; font-variant-numeric: tabular-nums; }
.gc-tl em { display: block; font-style: normal; font-size: 12px; color: var(--t3); }
.gc-tl.on { border-color: rgba(255,255,255,.75); box-shadow: inset 0 3px 0 var(--r); }
.gc-lim { display: grid; gap: 6px; margin-top: 8px; }
.gc-ch2 { min-height: 42px; border-radius: 10px; font-size: 13.5px !important; font-weight: 600; color: #C9CCD6 !important; border: 1px solid rgba(255,255,255,.14); background: transparent; text-align: center !important; padding: 0 4px; }
.gc-ch2.on { background: var(--t1); color: #0B0F1A !important; border-color: var(--t1); }
.gc-trow { display: flex !important; align-items: center; gap: 12px; width: 100%; padding: 12px 14px; border: 0; border-top: 1px solid var(--bor); background: transparent; color: var(--t3); }
.gc-trow .gc-tp-txt b { color: var(--t1); }
.gc-trow .gc-tp-txt .gc-sub { display: block; }
.gc-pl { min-width: 46px; padding: 4px 8px; border-radius: 8px; font-size: 12px; font-weight: 700; text-align: center; box-sizing: border-box; flex-shrink: 0; }
.gc-pl.ok { background: rgba(43,196,138,.14); } .gc-pl.er { background: rgba(255,92,99,.14); }
.gc-pl.nv { background: rgba(255,255,255,.06); color: var(--t2); font-weight: 600; width: 56px; line-height: 1.2; }
.gc-step { display: flex; align-items: center; gap: 8px; }
.gc-step b { min-width: 16px; text-align: center; font-size: 16px; }
.gc-stb { width: 42px; height: 42px; border-radius: 10px; border: 1px solid rgba(255,255,255,.16); background: transparent; font-size: 19px !important; text-align: center !important; }
.gc-stb[disabled] { opacity: .35; }
.gc-bl { display: grid; grid-template-columns: minmax(0, 1fr) 92px; gap: 12px; align-items: center; padding: 10px 14px; border-top: 1px solid var(--bor); }
.gc-bl.feito { opacity: .62; }
.gc-bl .gc-lin > b { font-size: 14px; }
.gc-bl .gc-btn2 { min-height: 42px; font-size: 13.5px !important; }
.gc-ac { display: block; width: 100%; border: 0; border-top: 1px solid var(--bor); background: transparent; padding: 12px 14px; }
.gc-ac:first-child { border-top: 0; }
.gc-ac .gc-lin > span { font-size: 14.5px; font-weight: 600; }
.gc-ac .gc-lin > b { font-size: 19px; }
.gc-menu { background: var(--sup); border: 1px solid var(--bor); border-radius: 14px; overflow: hidden; }
.gc-menu button { display: flex !important; width: 100%; align-items: center; justify-content: space-between; min-height: 52px; padding: 0 14px; border: 0; border-top: 1px solid var(--bor); background: transparent; font-size: 15px !important; color: var(--t1) !important; }
.gc-menu button:first-child { border-top: 0; }
.gc-menu svg { color: var(--t3); }
.gc-vazio { text-align: center; padding: 26px 14px; color: var(--t2); font-size: 14px; background: var(--sup); border: 1px dashed rgba(255,255,255,.1); border-radius: 14px; }
#gcTab { position: fixed; left: 0; right: 0; bottom: 0; z-index: 40; background: rgba(16, 21, 33,.97); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); border-top: 1px solid rgba(255,255,255,.08); padding: 4px 4px calc(4px + env(safe-area-inset-bottom)); justify-content: space-around; }
#gcTab button { flex: 1; position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; min-height: 58px; border: 0; background: none; color: #8A90A3; font: 600 11.5px 'Manrope', system-ui, sans-serif; cursor: pointer; -webkit-tap-highlight-color: transparent; }
#gcTab button.on { color: #fff; }
#gcTab button.on svg { color: #F5222D; }
#gcTab button.on::before { content: ''; position: absolute; top: 0; left: 50%; width: 30px; height: 3px; margin-left: -15px; border-radius: 3px; background: linear-gradient(90deg, #F5222D, #3D7BFF); }
.gc-bd { position: absolute; top: 4px; left: calc(50% + 5px); min-width: 17px; height: 17px; padding: 0 4px; box-sizing: border-box; border-radius: 9px; background: #DC1C28; color: #fff; font: 700 10px 'Manrope', sans-serif; display: flex; align-items: center; justify-content: center; }
.gc-bd[hidden] { display: none; }
#gcVoltar { position: fixed; top: 0; left: 0; right: 0; z-index: 44; align-items: center; justify-content: space-between; gap: 10px; padding: calc(6px + env(safe-area-inset-top)) 12px 6px; background: rgba(16, 21, 33,.97); border-bottom: 1px solid rgba(255,255,255,.08); color: #F2F3F7; font-family: 'Manrope', system-ui, sans-serif; }
#gcVoltar button { display: inline-flex; align-items: center; gap: 4px; min-height: 44px; border: 0; background: none; color: #F2F3F7; font: 700 15px 'Manrope', sans-serif; cursor: pointer; }
#gcVoltarTxt { font-size: 13px; color: #A3A8B8; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
`;
    document.head.appendChild(s);
  }

  window.GC = { render: () => render(true), irTab, abrir, abrirArea, voltarAoApp, sessao: prepararSessao, estado: S };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(iniciar, 0)); else setTimeout(iniciar, 0);
})();
