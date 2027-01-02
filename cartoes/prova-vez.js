/* PROVA DA VEZ (02/01/2027, pedido do Cruz): a Decoreba e as revisões seguem a prova mais próxima.
   Primeiro a Polícia Penal de Pernambuco, até 21/3/2027; depois a Polícia Civil do Tocantins, até 25/4/2027.
   Passadas as duas, tudo volta ao funcionamento geral. Conta sem prova cadastrada não muda em nada.

   1) ÍNDICE DE COBRANÇA de cada tópico = questões da disciplina na prova x parte do edital que o tópico ocupa
      x volume de questões dele no TEC. Tópico com índice 0 não cai na prova e espera fora da entrega (nada é apagado).
   2) FREQUÊNCIA DE ERRO do cartão = respostas erradas (dificuldade vale meia), somadas ao erro do próprio tópico nos
      cartões e nas questões. Cartão nunca visto usa só o erro do tópico.
   3) ORDEM = frequência de erro x índice de cobrança. Cada cartão já escolhido de um tópico diminui a vez do próximo
      do mesmo tópico: as vagas saem na proporção da nota, e um assunto só não toma a entrega do dia.
   4) REVISÕES até a Polícia Penal: três tópicos por dia somando Gestor e Tríade. O intervalo é de 14 dias abaixo de 70%,
      21 dias de 70% a 79% e 28 dias a partir de 80%; matéria nova entra 3 dias depois de terminada a leitura. */
(function () {
  'use strict';
  const K = 'GR_PROVA_VEZ_V1', FIM_RODIZIO = '2027-03-05', POR_DIA = 3;
  /* matéria, tópico, índice na Polícia Penal, índice no Tocantins (gerado a partir dos editais e do TEC) */
  const INDICE = [
    ['administrativo', 'entes da admin', 1.08, 0.92], ['administrativo', 'nocoes iniciais', 0.54, 0.92],
    ['administrativo', 'poderes da admin', 0.86, 0.49], ['administrativo', 'servicos publicos', 0.39, 0.45],
    ['administrativo', 'agentes publicos', 0.34, 0.77], ['administrativo', 'atos administrativos', 0.34, 0.38],
    ['administrativo', 'processo administrativo', 0.34, 0.38], ['administrativo', 'controle da admin', 0.34, 0.19],
    ['administrativo', 'improbidade', 0.34, 0.19], ['administrativo', 'responsabilidade civil', 0, 0.38],
    ['constitucional', 'administracao publica', 0.32, 0.5], ['constitucional', 'nacionalidade', 0.08, 0.12],
    ['constitucional', 'direitos e garantias', 0.51, 0.8], ['constitucional', 'direitos politicos', 0.08, 0.13],
    ['constitucional', 'tutela', 0.15, 0.23], ['constitucional', 'organizacao do estado', 0.51, 0.8],
    ['constitucional', 'teoria constitucional|teoria da constituicao|poder constituinte', 1.33, 1.4], ['constitucional', 'estado de defesa|defesa do estado', 0.32, 0.5],
    ['constitucional', 'funcoes essenciais', 0.32, 0.5], ['constitucional', 'ordem economica', 0.32, 0],
    ['constitucional', 'ordem social', 0.32, 0], ['^direito penal$', 'aplicacao da lei penal', 0.38, 0.21],
    ['^direito penal$', 'concurso de pessoas', 0.47, 0.13], ['^direito penal$', 'nocoes iniciais', 0.17, 0.09],
    ['^direito penal$', 'teoria do crime', 1.93, 0.36], ['^direito penal$', 'crimes contra a pessoa', 0.48, 0.26],
    ['^direito penal$', 'crimes contra o patrimonio', 0.48, 0.26], ['^direito penal$', 'fe publica', 0.48, 0],
    ['^direito penal$', 'crimes contra a administracao', 0.48, 0.26], ['processual penal', 'acao penal', 0.56, 0],
    ['processual penal', 'inquerito', 0.43, 1.04], ['processual penal', 'jurisdi', 0.52, 0],
    ['processual penal', 'nocoes iniciais', 0.36, 0.44], ['processual penal', 'provas', 0.52, 0.62],
    ['processual penal', 'prisoes', 0.31, 0.94], ['processual penal', 'liberdade provisoria', 0.21, 0.94],
    ['extravagantes', 'consumidor', 0, 0], ['extravagantes', 'antiterrorismo', 0, 0],
    ['criminologia', '.', 0, 0], ['extravagantes', 'pessoa idosa', 0.18, 0],
    ['extravagantes', 'crianca e do adolescente', 0.36, 0.32], ['extravagantes', 'desarmamento', 0.19, 0.16],
    ['extravagantes', 'organizacoes criminosas', 0.31, 0.27], ['extravagantes', 'tortura', 0.3, 0.26],
    ['extravagantes', 'hediondos', 0.18, 0.16], ['extravagantes', 'maria da penha', 0.3, 0.26],
    ['extravagantes', 'drogas', 0.3, 0.26], ['extravagantes', 'abuso de autoridade', 0.3, 0.26],
    ['extravagantes', 'ambientais', 0.3, 0.26], ['extravagantes', 'preconceito racial|racismo', 0.3, 0.26],
    ['extravagantes', 'transito', 0.3, 0.26], ['extravagantes', 'juizados', 0.3, 0.62],
    ['extravagantes', 'interceptacao', 0.3, 0], ['extravagantes', 'antifaccao', 0.3, 0],
    ['.', 'execucao penal.*(pt|parte)', 2.86, 0], ['.', 'objetivos.*execucao penal|sistema penitenciario federal|objetivos, principios', 0.95, 0],
    ['direitos humanos', 'teoria geral', 0.88, 0.83], ['direitos humanos', 'interpretacao', 0.88, 0.83],
    ['direitos humanos', 'direito internacional', 1.32, 0.83], ['direitos humanos', 'convencionalidade', 0.22, 0.42],
    ['direitos humanos', 'federalizacao|politica nacional', 0.88, 0.83]
  ].map((x) => [new RegExp(x[0]), new RegExp(x[1]), { 'PP-PE': x[2], 'PC-TO': x[3] }]);
  const SEM_INDICE = 0.1; /* tópico novo, ainda sem índice: entra, mas no fim da fila */
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  let D = null, fora = null; /* D = {u, provas:[{sg,n,d}], tri:{dia:quantos}} · fora = pesos e provas dados por quem incorpora (Tríade) */

  const hoje = () => { try { if (ESTADO && ESTADO.hojeYMD) return ESTADO.hojeYMD; } catch (e) { /* ignora */ } return new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10); };
  const provas = () => (fora ? fora.provas : D ? D.provas : []);
  /* a prova em foco num dia: a primeira que ainda não passou */
  function atual(dia) { const h = dia || hoje(); return provas().filter((p) => p.d && p.d >= h).sort((a, b) => a.d.localeCompare(b.d))[0] || null; }

  /* lê as provas cadastradas e os dias em que a Tríade ocupa vaga do rodízio. Sem internet, vale a última leitura deste aparelho */
  async function carregar(sb) {
    if (fora) return;
    let u = '';
    try {
      const s = await sb.auth.getSession(); u = (s && s.data && s.data.session && s.data.session.user.id) || '';
      if (D && D.u !== u) D = null;
      if (!D) { const g = JSON.parse(localStorage.getItem(K) || 'null'); if (g && g.u === u) D = g; }
      if (!u) return;
      const db = sb.schema('triade');
      const [c, p] = await Promise.all([
        db.from('concursos').select('sigla, instituicao, data_prova').eq('ativo', true),
        db.from('plano_itens').select('data').like('chave', 'R27-RV-%').eq('cancelado', false).limit(500)
      ]);
      if (c.error || p.error) throw (c.error || p.error);
      const tri = {}; (p.data || []).forEach((x) => { tri[x.data] = (tri[x.data] || 0) + 1; });
      D = { u, provas: (c.data || []).filter((x) => x.data_prova).map((x) => ({ sg: x.sigla, n: x.instituicao, d: x.data_prova })), tri };
      try { localStorage.setItem(K, JSON.stringify(D)); } catch (e) { /* sem espaço: lê de novo na próxima */ }
    } catch (e) { console.warn('[prova da vez] usando a última leitura', e && e.message); }
  }

  /* ---------------- índice de cobrança ---------------- */
  let memo = {}, memoDe = null;
  function topicoDe(id) { try { return (ESTADO.topicos || []).find((t) => String(t.id) === String(id)) || null; } catch (e) { return null; } }
  function indice(materia, topico, sg) {
    const m = norm(materia), t = norm(topico), x = INDICE.find((i) => i[0].test(m) && i[1].test(t));
    return x ? (x[2][sg] || 0) : SEM_INDICE;
  }
  function peso(idTopico, p) {
    p = p || atual(); if (!p) return 1;
    if (fora) return fora.peso(String(idTopico || ''), p.sg);
    let T = null; try { T = ESTADO.topicos; } catch (e) { /* ignora */ }
    if (memoDe !== T) { memo = {}; memoDe = T; }
    const k = p.sg + '|' + idTopico; if (k in memo) return memo[k];
    const t = topicoDe(idTopico), v = t ? indice(t.materia, t.topico, p.sg) : SEM_INDICE;
    if (t) memo[k] = v; return v;
  }
  const cai = (c) => { const p = atual(); return !p || peso(c.idTopico, p) > 0; };

  /* ---------------- ordem da entrega ---------------- */
  /* erro do tópico: metade pelos cartões, metade pelas questões; sem resposta nenhuma, 35% */
  function erroDosTopicos(cards, estado) {
    const c = {}, q = {};
    cards.forEach((x) => { const e = estado(x), o = c[x.idTopico] || (c[x.idTopico] = [0, 0]); o[0] += e.r + e.t + e.d * 0.5; o[1] += e.v; });
    try { (ESTADO.topicos || []).forEach((t) => { if (Number(t.resolvidasTotal) > 0) q[t.id] = [Math.max(0, t.resolvidasTotal - t.acertosTotal), Number(t.resolvidasTotal)]; }); } catch (e) { /* ignora */ }
    const suave = (o) => (o[0] + 0.35 * 8) / (o[1] + 8);
    return (id) => { const a = c[id] && c[id][1] ? suave(c[id]) : null, b = q[id] ? suave(q[id]) : null; return a != null && b != null ? (a + b) / 2 : a != null ? a : b != null ? b : 0.35; };
  }
  function ordenar(lista, todos, estado, vagas) {
    const p = atual(), erro = erroDosTopicos(todos, estado), ja = {}, out = [];
    const L = lista.map((c) => { const e = estado(c), t = erro(c.idTopico), f = e.v ? (e.r + e.t + e.d * 0.5 + t * 2) / (e.v + 2) : t; return { c, n: f * peso(c.idTopico, p) }; })
      .sort((a, b) => b.n - a.n || (a.c.ordemCriacao || 0) - (b.c.ordemCriacao || 0));
    /* uma fila por tópico: a cada vaga, sai o primeiro da fila de maior nota */
    const filas = new Map(); L.forEach((x) => { const k = x.c.idTopico || ''; if (!filas.has(k)) filas.set(k, []); filas.get(k).push(x); });
    while (out.length < vagas && filas.size) {
      let mk = null, mn = -1; filas.forEach((f, k) => { const n = f[0].n / (1 + (ja[k] || 0)); if (n > mn) { mn = n; mk = k; } });
      const f = filas.get(mk); out.push(f.shift().c); ja[mk] = (ja[mk] || 0) + 1; if (!f.length) filas.delete(mk);
    }
    return out;
  }

  /* ---------------- revisões em rodízio (só até a Polícia Penal) ---------------- */
  const emRodizio = () => { const p = !fora && atual(); return !!p && p.sg === 'PP-PE' && !!D.tri && Object.keys(D.tri).length > 0; };
  const intervalo = (aprov, padrao) => (emRodizio() ? (Number(aprov) < 70 ? 14 : Number(aprov) < 80 ? 21 : 28) : padrao);
  const estreia = (padrao) => (emRodizio() ? 3 : padrao);
  /* vagas do Gestor no dia: as três do rodízio menos as da Tríade; nos 15 dias finais a revisão da prova ocupa o lugar */
  function vagas(dia, padrao) {
    if (!emRodizio()) return padrao; const p = atual(); if (dia > p.d) return padrao;
    return dia > FIM_RODIZIO ? 0 : Math.max(0, POR_DIA - (D.tri[dia] || 0));
  }

  const nome = () => { const p = atual(); return p ? String(p.n || p.sg).replace(/ de Pernambuco$/, '') : ''; };
  window.PROVA_VEZ = { carregar, usar: (o) => { fora = o; memo = {}; }, atual, nome, peso, cai, ordenar, emRodizio, intervalo, estreia, vagas, indice };
})();
