/* =====================================================================
   GESTOR DE ESTUDO · POMODOROS DA LEITURA (29/12/2026, pedido do Cruz)
   Embaixo de "Continuar na página…": quantos pomodoros, a hora de cada um e as páginas de cada um.
   Seguidos (15h30 e 16h00) ou em horários diferentes do dia (12h30 e 16h30). Salvar grava na agenda do Paizão,
   com as mesmas regras de lá: pomodoros seguidos = um bloco; horários separados = a leitura dividida em blocos.
   ===================================================================== */
(function () {
  'use strict';
  const GN = window.GN; if (!GN || !window.htmPreact) return;
  const { html } = window.htmPreact, tentar = GN.tentar;

  /* ---------------- regras puras (testadas fora da tela) ---------------- */
  const R = GN.leituraRegras = {};
  const min = R.min = (s) => { const [h, m] = String(s || '').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
  const doRelogio = (m) => { m = ((Math.round(m) % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const tempo = R.tempo = (n, c) => (n > 0 ? n * c.focoMin + (n - 1) * c.pausaCurtaMin : 0);
  const pomos = (m, c) => Math.max(1, Math.round((m + c.pausaCurtaMin) / (c.focoMin + c.pausaCurtaMin)));
  R.repartir = (total, k) => Array.from({ length: k }, (_, i) => Math.floor(total / k) + (i < total % k ? 1 : 0));
  /* hora de cada pomodoro: a que você escolheu; sem escolha, logo depois do anterior, com a pausa */
  R.horas = (h, inicio, c) => { const o = []; h.forEach((x, i) => o.push(x != null ? x : i ? o[i - 1] + c.focoMin + c.pausaCurtaMin : inicio)); return o; };
  /* pomodoros colados viram um bloco só: [{ini, n, de}] (de = posição do 1º pomodoro do bloco) */
  R.blocos = (hs, c) => { const o = []; hs.forEach((x, i) => { const u = o[o.length - 1]; if (u && x === u.ini + u.n * (c.focoMin + c.pausaCurtaMin)) u.n++; else o.push({ ini: x, n: 1, de: i }); }); return o; };
  R.foraDeOrdem = (hs, c) => hs.findIndex((x, i) => i > 0 && x < hs[i - 1] + c.focoMin);
  /* quem está no caminho anda para depois, na mesma ordem, pulando os compromissos fixos (como no Paizão).
     outras: [{id, ini, fim, fixo}] · devolve {movidas:[{id, para}], bandeja:[id]} (não coube até as 3h) */
  R.empurrar = (meus, outras, c) => {
    const ocup = meus.map((b) => [b.ini, b.ini + tempo(b.n, c)]).concat(outras.filter((x) => x.fixo).map((x) => [x.ini, x.fim])), movidas = [], bandeja = [];
    let fimOrig = null, fimNovo = 0; const comeco = Math.min(...meus.map((b) => b.ini));
    outras.filter((x) => !x.fixo && x.fim > comeco).sort((a, b) => a.ini - b.ini || a.fim - b.fim).forEach((x) => {
      const d = x.fim - x.ini, folga = fimOrig == null ? 0 : Math.max(0, Math.min(15, x.ini - fimOrig)); let s = Math.max(x.ini, fimOrig == null ? 0 : fimNovo + folga);
      for (let k = 0; k < 60; k++) { const q = ocup.find(([a, b]) => a < s + d && b > s); if (!q) break; s = q[1] + c.pausaCurtaMin; }
      fimOrig = Math.max(fimOrig || 0, x.fim);
      if (s >= 1440 || s + d > 1620) { bandeja.push(x.id); return; }
      if (s !== x.ini) movidas.push({ id: x.id, de: x.ini, para: s });
      ocup.push([s, s + d]); fimNovo = s + d;
    });
    return { movidas, bandeja };
  };
  /* data e horário para o banco: de madrugada, o dia do calendário */
  R.noBanco = (m, hoje) => ({ horario: doRelogio(m), data_programada: m >= 1440 ? DIA_ESTUDO.amanha(hoje) : hoje });
  /* o mesmo id que o Paizão daria a esta tarefa (lib/factory.ts) */
  R.idDe = (s) => { const h = [0x811c9dc5, 0x01000193, 0xdeadbeef, 0x12345678]; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); for (let k = 0; k < 4; k++) { h[k] ^= c + k; h[k] = Math.imul(h[k], 0x01000193 + k * 2) >>> 0; } } const x = h.map((y) => y.toString(16).padStart(8, '0')).join(''); return x.slice(0, 8) + '-' + x.slice(8, 12) + '-4' + x.slice(13, 16) + '-a' + x.slice(17, 20) + '-' + x.slice(20, 32); };

  /* o que está na agenda desta leitura: pomodoros já feitos e os que faltam, em ordem */
  R.agenda = (T, partes, sess, c, hoje) => {
    const ts = (T && T.dividida ? partes : T ? [T] : []).slice().sort((a, b) => (a.ordem || 0) - (b.ordem || 0)), feitos = [], abertos = [];
    ts.forEach((t0) => {
      const t = DIA_ESTUDO.bloco(t0, hoje), ss = sess.filter((x) => x.tarefa_id === t.id).sort((a, b) => String(a.inicio).localeCompare(String(b.inicio))), ok = t.status === 'concluida';
      const est = t.modo_tempo === 'livre' ? 1 : t.pomodoros_est ? Number(t.pomodoros_est) : t.agenda_manual && t.estimado_min ? pomos(t.estimado_min, c) : 0, n = ok ? Math.max(1, est, ss.length) : Math.max(est, ss.length);
      let ini = t.horario && !t.na_bandeja && t.data_programada === hoje ? min(t.horario) : null;
      for (let k = 0; k < n; k++) {
        const s = ss[k];
        if (s) { const a = DIA_ESTUDO.minutos(Date.parse(s.inicio)), b = s.fim ? DIA_ESTUDO.minutos(Date.parse(s.fim)) : a + c.focoMin; feitos.push({ ini: a, fim: b, real: true, t: t0 }); ini = ini == null ? null : Math.max(ini + c.focoMin + c.pausaCurtaMin, b + c.pausaCurtaMin); }
        else { (ok ? feitos : abertos).push({ ini, fim: ini == null ? null : ini + c.focoMin, t: t0 }); if (ini != null) ini += c.focoMin + c.pausaCurtaMin; }
      }
    });
    return { feitos, abertos };
  };

  /* linhas que vão para o banco. e = {T, partes, sess, blocos:[{ini, n, de, ate}], base, c, hoje, agora, novoId}
     (de/ate = páginas do bloco; base = última página lida nos pomodoros já feitos) */
  R.gravar = (e) => {
    const { partes, sess, blocos, c, hoje, agora } = e, T = e.meta ? Object.assign({}, e.T, { quantidade: e.meta.q, unidade: 'páginas', leitura: Object.assign({}, e.T.leitura, { pagina_inicial: e.meta.de, pagina_final: e.meta.ate, total_paginas: e.meta.total }) }) : e.T, hist = (t, x) => (t.historico || []).concat(Object.assign({ em: agora }, x)).slice(-50), nS = (id) => sess.filter((s) => s.tarefa_id === id).length, L = T.leitura || {};
    const horasTxt = blocos.map((b) => doRelogio(b.ini) + ' (' + b.n + 'p)').join(', '), linhas = [], sessoes = [], tot = blocos.reduce((a, b) => a + b.n, 0);
    const comum = { modo_tempo: 'pomodoro', agenda_manual: true, na_bandeja: false, execucao: null, excluida: false, atualizado_em: agora };
    const um = blocos[0], fT = nS(T.id);
    if (!T.dividida && blocos.length === 1 && !fT) return { linhas: [Object.assign({}, T, comum, R.noBanco(um.ini, hoje), { status: T.status === 'concluida' ? 'pendente' : T.status, concluida_em: null, pomodoros_est: um.n, estimado_min: tempo(um.n, c), historico: hist(T, { tipo: 'reagendada', detalhe: 'pelo Gestor: ' + horasTxt }) })], sessoes };
    /* só mudou a quantidade e o que falta continua colado ao que já foi feito: o mesmo bloco cresce ou encolhe */
    if (!T.dividida && fT && (!blocos.length || (blocos.length === 1 && e.colado))) return { linhas: [Object.assign({}, T, comum, { status: 'pendente', concluida_em: null, pomodoros_est: fT + tot, estimado_min: tempo(fT + tot, c), historico: hist(T, { tipo: 'reagendada', detalhe: 'pelo Gestor: ' + (fT + tot) + ' pomodoros' }) })], sessoes };

    const ps = partes.slice().sort((a, b) => (a.ordem || 0) - (b.ordem || 0)), feitas = [], reusa = [];
    if (!T.dividida && fT) { /* os pomodoros já feitos ficam num bloco próprio, concluído */
      const id = e.novoId(), de = Number(L.pagina_inicial || 1), ate = Math.max(de, e.base || de);
      sess.filter((s) => s.tarefa_id === T.id).forEach((s) => sessoes.push({ id: s.id, tarefa_id: id }));
      feitas.push(Object.assign({}, T, { id, origem: 'manual', origem_id: null, parte_de: T.id, dividida: false, na_bandeja: false, status: 'concluida', concluida_em: agora, execucao: null, excluida: false, pomodoros_est: fT, estimado_min: tempo(fT, c), agenda_manual: true, quantidade: ate - de + 1, unidade: 'páginas', leitura: Object.assign({}, L, { pagina_inicial: de, pagina_final: ate }), subtarefas: [], criado_em: agora, atualizado_em: agora, historico: [{ em: agora, tipo: 'dividida', detalhe: 'Pomodoros já feitos de “' + T.titulo + '”' }] }));
    }
    if (T.dividida) ps.forEach((p) => { const f = nS(p.id); if (p.status === 'concluida') feitas.push(Object.assign({}, p)); else if (f) feitas.push(Object.assign({}, p, { status: 'concluida', concluida_em: agora, na_bandeja: false, pomodoros_est: f, estimado_min: tempo(f, c), atualizado_em: agora, historico: hist(p, { tipo: 'concluida', detalhe: 'pomodoros já feitos (dividida pelo Gestor)' }) })); else reusa.push(p); });
    /* voltou a ser um bloco só e nada foi feito ainda: a original volta inteira */
    if (T.dividida && !feitas.length && blocos.length === 1) {
      reusa.forEach((p) => linhas.push(Object.assign({}, p, { excluida: true, atualizado_em: agora })));
      linhas.unshift(Object.assign({}, T, comum, R.noBanco(um.ini, hoje), { dividida: false, status: 'pendente', concluida_em: null, pomodoros_est: um.n, estimado_min: tempo(um.n, c), historico: hist(T, { tipo: 'reagendada', detalhe: 'pelo Gestor, num bloco só: ' + horasTxt }) }));
      return { linhas, sessoes };
    }
    const N = feitas.length + blocos.length, tit = (i) => T.titulo + ' (' + (i + 1) + '/' + N + ')';
    feitas.forEach((p, i) => linhas.push(Object.assign(p, { titulo: tit(i), ordem: Number(T.ordem || 0) + i / 100, atualizado_em: agora })));
    blocos.forEach((b, j) => {
      const i = feitas.length + j, v = reusa.shift(), temPag = b.ate >= b.de;
      linhas.push(Object.assign({}, v || T, { id: v ? v.id : e.novoId(), titulo: tit(i), origem: 'manual', origem_id: null, parte_de: T.id, periodo: null, dividida: false, status: 'pendente', concluida_em: null, execucao_em: null, justificativa: null, foto_id: v ? v.foto_id : null, realizado_seg: 0, subtarefas: [], quantidade: temPag ? b.ate - b.de + 1 : null, unidade: temPag ? 'páginas' : null,
        leitura: temPag ? { material: L.material, total_paginas: L.total_paginas, pagina_inicial: b.de, pagina_final: b.ate } : null, pomodoros_est: b.n, estimado_min: tempo(b.n, c), ordem: Number(T.ordem || 0) + i / 100, criado_em: v ? v.criado_em : agora,
        historico: v ? hist(v, { tipo: 'reagendada', detalhe: 'pelo Gestor: ' + doRelogio(b.ini) }) : [{ em: agora, tipo: 'dividida', detalhe: 'Bloco ' + (i + 1) + '/' + N + ' de “' + T.titulo + '” (pelo Gestor)' }] }, comum, R.noBanco(b.ini, hoje)));
    });
    reusa.forEach((p) => linhas.push(Object.assign({}, p, { excluida: true, atualizado_em: agora })));
    linhas.push(Object.assign({}, T, { dividida: true, horario: null, na_bandeja: false, data_programada: hoje, excluida: false, status: 'pendente', concluida_em: null, execucao: null, realizado_seg: sessoes.length ? 0 : T.realizado_seg, pomodoros_est: feitas.reduce((a, p) => a + Math.max(1, Number(p.pomodoros_est || 1)), 0) + tot, atualizado_em: agora, historico: hist(T, { tipo: 'dividida', detalhe: 'pelo Gestor, em ' + N + ' blocos: ' + horasTxt }) }));
    return { linhas, sessoes };
  };

  /* ---------------- leitura do banco ---------------- */
  const L = { k: null, em: 0, T: null, partes: [], sess: [], fixos: [], pronto: false, carregando: null, erro: '', r: null, msg: '', salvando: false };
  const chave = (h) => 'L|' + h.m.id + '|' + h.p + '|' + h.i, desenha = () => GN.set({}), ERRO = 'Não deu para ler a agenda do Paizão agora.';
  const ok = (r) => { if (r.error) throw new Error(r.error.message); return r.data || []; };
  function carregar(h, forcar) {
    const k = chave(h), sb = GN.cli(); if (!sb) return null;
    if (L.k !== k) Object.assign(L, { k, em: 0, T: null, partes: [], sess: [], pronto: false, r: null, msg: '', erro: '', carregando: null });
    if (L.carregando && !forcar) return L.carregando;
    if (!forcar && Date.now() - L.em < 60000) return null;
    const p = L.carregando = (async () => {
      try {
        const hoje = GN.hoje(), T = ok(await sb.from('exec_tarefas').select('*').eq('origem_id', k).order('atualizado_em', { ascending: false }).limit(1))[0] || null;
        const partes = T ? ok(await sb.from('exec_tarefas').select('*').eq('parte_de', T.id).eq('excluida', false).limit(60)) : [], ids = T ? [T.id].concat(partes.map((x) => x.id)) : [];
        const sess = ids.length ? ok(await sb.from('exec_sessoes').select('id,tarefa_id,inicio,fim').in('tarefa_id', ids).eq('fase', 'foco').eq('concluida', true).eq('excluida', false).eq('data', hoje).limit(100)) : [];
        const fx = await sb.from('exec_fixos').select('titulo,dias_semana,inicio,fim,ativo,excluido,vigente_de,vigente_ate,excecoes').limit(200);
        if (L.k !== k) return; /* trocou de apostila no meio */
        Object.assign(L, { T, partes: T && T.dividida ? partes : [], sess, fixos: fx.error ? L.fixos : fx.data || [], pronto: true, erro: '', em: Date.now() });
      } catch (e) { console.warn('[pomodoros da leitura]', e); if (L.k === k) { L.erro = ERRO; L.em = Date.now() - 50000; } }
      finally { if (L.carregando === p) L.carregando = null; desenha(); }
    })();
    return p;
  }
  window.addEventListener('paizao-dados', () => { L.em = 0; });

  const fixosDe = (hoje) => { const d = new Date(hoje + 'T12:00:00').getDay() || 7; return L.fixos.filter((f) => f.ativo && !f.excluido && (f.dias_semana || []).indexOf(d) >= 0 && !(f.vigente_de && hoje < f.vigente_de) && !(f.vigente_ate && hoje > f.vigente_ate) && (f.excecoes || []).indexOf(hoje) < 0).map((f) => ({ id: 'fixo', ini: min(f.inicio), fim: min(f.fim), fixo: true, t: f.titulo })); };
  const EXEC = ['execucao', 'criar_cartoes', 'criar_pdf', 'organizar'];
  /* o resto do dia no Paizão (o que tem horário), fora esta leitura */
  function outras(hoje) {
    const P = window.PLANTAO, D = P && P.dados && P.dados(), meus = new Set([L.T && L.T.id].concat(L.partes.map((x) => x.id)));
    const ts = D ? D.tarefas.filter((t) => t.data_programada === D.h && t.horario && !t.na_bandeja && !meus.has(t.id) && EXEC.indexOf(t.tipo) < 0).map((t) => { const i = min(t.horario); return { id: t.id, ini: i, fim: i + P.duracao(t, D.cfg, D.med), fixo: t.status === 'concluida', feita: t.status === 'concluida', t: GN.limpo(t.titulo) }; }) : [];
    return ts.concat(fixosDe(hoje));
  }
  const livreDepois = (de, dur, o) => { let s = Math.ceil(de / 5) * 5; for (let k = 0; k < 80; k++) { const q = o.find((x) => x.ini < s + dur && x.fim > s); if (!q) return s; s = q.fim + GN.CFG().pausaCurtaMin; } return s; };

  /* ---------------- conta da tela ---------------- */
  function conta(h, at) {
    const c = GN.CFG(), hoje = GN.hoje(), agora = DIA_ESTUDO.minutos(), me = GN.metaHoje(h) || { de: 1, ate: 0, q: 0, media: 0 }, A = R.agenda(L.T, L.partes, L.sess, c, hoje), o = outras(hoje);
    const reais = h.x && h.x.faixas ? h.x.faixas.filter((f) => f.real) : [], ult = reais.length ? reais[reais.length - 1].ate : me.de - 1;
    /* parte de onde você está: a página do "Continuar", sem mexer no pomodoro que está em andamento */
    const andando = A.abertos.some((x) => x.ini != null && x.ini <= agora && agora < x.fim) && !L.r, base = Math.min(me.ate, Math.max(ult, me.de - 1, andando ? 0 : Number(at || 0) - 1)), falta = Math.max(0, me.ate - base);
    const med = me.media || GN.mediaPag(), sug = A.abertos.length || (A.feitos.length ? 0 : med ? Math.max(1, Math.min(8, GN.emPom(falta * med / 6e4))) : 2);
    const r = L.r || { n: sug, h: null }, n = r.n;
    /* horários salvos; os que seguem o anterior ficam "soltos" e acompanham quando você muda o de cima */
    let hs = r.h;
    if (!hs) { hs = A.abertos.map((x) => x.ini); let ant = null; hs = hs.map((x) => { const s = x != null && ant != null && x === ant + c.focoMin + c.pausaCurtaMin; ant = x; return s ? null : x; }); }
    hs = Array.from({ length: n }, (_, i) => (hs[i] == null ? null : hs[i]));
    const uf = A.feitos.filter((x) => x.fim != null).pop(), semHora = n > 0 && hs[0] == null, inicio = semHora ? livreDepois(Math.max(agora, uf ? uf.fim + c.pausaCurtaMin : 0), tempo(n, c), o) : hs[0], H = R.horas(hs, inicio, c);
    const q = n ? R.repartir(falta, n) : []; let d = base + 1; const lin = H.map((x, i) => { const y = { i, ini: x, fim: x + c.focoMin, de: d, ate: d + q[i] - 1, q: q[i], passou: x + c.focoMin <= agora }; d += q[i]; return y; });
    const blocos = R.blocos(H, c).map((b) => Object.assign(b, { de: lin[b.de].de, ate: lin[b.de + b.n - 1].ate })), ruim = R.foraDeOrdem(H, c), choque = [];
    o.filter((x) => !x.feita).forEach((x) => { if (blocos.some((b) => x.ini < b.ini + tempo(b.n, c) && x.fim > b.ini)) choque.push(x); });
    const salvo = !!L.T && !L.T.excluida && !L.r && A.abertos.length === n && !semHora, fora = lin.some((x) => x.ini >= 1440 || x.fim > 1620);
    /* o que falta está colado no que já foi feito, no mesmo bloco? (então basta aumentar ou diminuir o bloco) */
    const T = L.T, natural = T && !T.dividida && A.feitos.length ? (A.abertos[0] ? A.abertos[0].ini : T.horario ? Math.max(min(DIA_ESTUDO.bloco(T, hoje).horario) + A.feitos.length * (c.focoMin + c.pausaCurtaMin), uf ? uf.fim + c.pausaCurtaMin : 0) : null) : null;
    return { c, hoje, agora, me, A, o, base, falta, n, hs, H, lin, blocos, ruim, choque, salvo, reais, fora, semHora, colado: natural != null && blocos.length === 1 && blocos[0].ini === natural };
  }

  function tarefaNova(h, K) { /* o Paizão ainda não recebeu esta leitura: cria do mesmo jeito que ele criaria */
    const o = chave(h), em = new Date().toISOString(), pt = Math.max(1, Number(h.m.totalPartes || 1)), sem = String(h.m.numeroSemana || '').padStart(2, '0');
    return { id: R.idDe(o), user_id: window.SYNC && window.SYNC.uid && window.SYNC.uid(), titulo: GN.limpo(h.st.nome), materia_id: null, materia_nome: h.m.materia || null, assunto: h.m.topico || h.st.nome, tipo: 'leitura_pdf', data_programada: K.hoje, horario: null, estimado_min: 0, realizado_seg: 0, prioridade: 0, status: 'pendente', observacoes: null, subtarefas: [], historico: [{ em, tipo: 'importada' }], origem: 'lumen_meta', origem_id: o, ordem: 0, concluida_em: null, excluida: false, criado_em: em, atualizado_em: em,
      leitura: { material: h.st.nome, pagina_inicial: K.me.de, pagina_final: K.me.ate, total_paginas: Number(h.st.paginas || 0) }, quantidade: K.me.q, unidade: 'páginas', detalhe: 'Meta ' + h.m.numeroMeta + ' · Semana ' + sem + (pt > 1 ? ' · Parte ' + (h.p + 1) + '/' + pt : ''), pomodoros_est: null, agenda_manual: false, modo_tempo: 'pomodoro', alarme: true, foto: 'obrigatoria', execucao: null, execucao_em: null, justificativa: null, foto_id: null, na_bandeja: false, parte_de: null, periodo: null, dividida: false };
  }

  async function salvar(h, at, empurra) {
    if (L.salvando) return; const sb = GN.cli(), rasc = L.r; if (!sb) { L.msg = ''; L.erro = 'Sem conexão. Nada foi salvo.'; desenha(); return; }
    L.salvando = true; L.erro = ''; L.msg = ''; desenha();
    try {
      /* confere a agenda na hora de gravar: o Paizão pode ter mudado enquanto você escolhia */
      await carregar(h, true); if (L.erro) throw new Error(L.erro);
      const K = conta(h, at), agora = new Date().toISOString(), novoId = () => crypto.randomUUID(); let T = L.T;
      const nova = !T; if (nova) T = tarefaNova(h, K);
      const g = R.gravar({ T, partes: L.partes, sess: L.sess, blocos: K.blocos, base: K.base, meta: { de: K.me.de, ate: K.me.ate, q: K.me.q, total: Number(h.st.paginas || 0) }, colado: K.colado, c: K.c, hoje: K.hoje, agora, novoId }), lote = g.linhas; let n = 0;
      if (empurra && K.choque.length) {
        const mv = R.empurrar(K.blocos, K.o, K.c), ids = mv.movidas.map((x) => x.id).concat(mv.bandeja), full = ids.length ? ok(await sb.from('exec_tarefas').select('*').in('id', ids)) : [];
        full.forEach((t) => { const m = mv.movidas.find((x) => x.id === t.id), hist = (x) => (t.historico || []).concat(Object.assign({ em: agora }, x)).slice(-50); n++;
          lote.push(m ? Object.assign({}, t, R.noBanco(m.para, K.hoje), { agenda_manual: true, atualizado_em: agora, historico: hist({ tipo: 'empurrada', detalhe: doRelogio(m.de) + ' → ' + doRelogio(m.para) + ' (por “' + T.titulo + '”, no Gestor)' }) }) : Object.assign({}, t, { horario: null, na_bandeja: true, atualizado_em: agora, historico: hist({ tipo: 'devolvida', detalhe: 'alteração na programação (por “' + T.titulo + '”, no Gestor)' }) })); });
      }
      /* uma gravação só: ou entra tudo, ou nada */
      let r = await sb.from('exec_tarefas').upsert(lote, { onConflict: 'id' }).select('id');
      if (r.error && nova) { const velho = T.id, id = novoId(); lote.forEach((x) => { if (x.id === velho) x.id = id; if (x.parte_de === velho) x.parte_de = id; }); r = await sb.from('exec_tarefas').upsert(lote, { onConflict: 'id' }).select('id'); }
      if (r.error) throw new Error(r.error.message); if (!r.data || r.data.length !== lote.length) throw new Error('o banco não confirmou todas as linhas');
      for (const s of g.sessoes) ok(await sb.from('exec_sessoes').update({ tarefa_id: s.tarefa_id, atualizado_em: agora }).eq('id', s.id).select('id'));
      if (L.r === rasc) L.r = null;
      L.msg = 'Salvo no Paizão às ' + GN.hh(new Date()) + (n ? ', ' + GN.pl(n, 'atividade foi', 'atividades foram') + ' para depois' : ''); L.salvando = false;
      await carregar(h, true); tentar(() => window.PLANTAO.carregar(true).then(() => window.dispatchEvent(new CustomEvent('paizao-dados')), () => {}));
    } catch (e) { console.warn('[pomodoros da leitura]', e); L.erro = 'Não salvou: ' + (e.message || e) + '. Tente de novo.'; }
    finally { L.salvando = false; desenha(); }
  }

  /* ---------------- tela ---------------- */
  const pg = (a, b) => (b > a ? 'páginas ' + a + ' a ' + b : b === a ? 'página ' + a : 'sem páginas'), H = GN.emHora;
  GN.DivLeitura = ({ h, at }) => {
    carregar(h);
    const nPdf = tentar(() => window.APOST._paginasPdf(h), 0), aviso = nPdf ? html`<div class="dl-pdf"><p>O PDF tem <b>${nPdf} páginas</b> e o cronograma conta ${Number(h.st.paginas || 0)}.</p><button type="button" class="sec" onClick=${async (e) => { e.target.disabled = true; await tentar(() => window.APOST._usarPaginasPdf(h)); L.em = 0; desenha(); }}>Dividir as ${nPdf} páginas</button></div>` : '';
    if (!L.pronto || L.k !== chave(h)) return html`<section class="dl">${aviso}<h2 class="h2">Pomodoros desta leitura</h2><p class=${'sub' + (L.erro ? ' ruim' : '')}>${L.erro || 'Lendo a agenda do Paizão…'}</p></section>`;
    const K = conta(h, at), { c, n } = K, F = K.A.feitos, muda = (o) => { L.r = Object.assign({ n, h: K.hs.slice() }, L.r && L.r.h ? L.r : null, o); /* parte do rascunho atual: duas mudanças rápidas não se perdem */ L.msg = ''; L.erro = ''; desenha(); }, menos = F.length ? 0 : 1;
    const hora = (i, v) => { if (!v) return; let m = min(v); if (m < 180) m += 1440; const x = Array.from({ length: n }, (_, j) => { const y = (L.r && L.r.h ? L.r.h : K.hs)[j]; return y == null ? null : y; }); x[i] = m; muda({ h: x }); };
    const media = n ? Math.round(K.falta / n) : 0, ruim = K.ruim >= 0 || K.fora, ch = K.choque[0], outros = K.choque.length - 1, movel = K.choque.some((x) => !x.fixo), alvo = ch && K.lin.find((l) => K.blocos.some((b) => l.ini >= b.ini && l.ini < b.ini + tempo(b.n, c) && ch.ini < b.ini + tempo(b.n, c) && ch.fim > b.ini));
    return html`<section class="dl" aria-label="Pomodoros desta leitura">${aviso}
      <div class="lh"><h2 class="h2">Pomodoros desta leitura</h2><span class="pas"><button type="button" aria-label="Menos um pomodoro" disabled=${n <= menos} onClick=${() => muda({ n: n - 1 })}>−</button><b aria-live="polite">${GN.pom(n)}</b><button type="button" aria-label="Mais um pomodoro" disabled=${n >= 12} onClick=${() => muda({ n: n + 1 })}>+</button></span></div>
      ${n && K.falta ? html`<p class="sub">Cerca de <b>${GN.pl(media, 'página', 'páginas')}</b> em cada, ${K.blocos.length > 1 ? 'começando às ' + K.blocos.map((b) => H(b.ini)).join(', ').replace(/, ([^,]*)$/, ' e $1') : 'das ' + H(K.H[0]) + ' às ' + H(K.lin[n - 1].fim)}.</p>` : ''}
      <ol class="dl-l">${F.map((x, i) => { const r = K.reais[i]; return html`<li class="ok" key=${'f' + i}><span class="n">${i + 1}º</span><span class="hf">${x.ini == null ? 'Feito' : H(x.ini)}</span><span class="ate">${x.fim == null ? '' : 'até ' + H(x.fim)}</span><span class="pgs">${r && r.q > 0 ? pg(r.de, r.ate) : 'feito'}</span></li>`; })}
      ${K.lin.map((x, i) => html`<li key=${'a' + i} class=${K.ruim === i ? 'er' : ''}><span class="n">${F.length + i + 1}º</span><input type="time" aria-label=${'Início do ' + (F.length + i + 1) + 'º pomodoro'} value=${doRelogio(x.ini)} onChange=${(e) => hora(i, e.target.value)} /><span class="ate">até ${H(x.fim)}</span><span class="pgs"><b>${pg(x.de, x.ate)}</b><small>${x.q > 0 ? GN.pl(x.q, 'página', 'páginas') : ''}</small></span></li>`)}</ol>
      ${K.ruim >= 0 ? html`<p class="ruim">O ${F.length + K.ruim + 1}º começa antes de o ${F.length + K.ruim}º terminar. Mude um dos dois horários.</p>` : K.fora ? html`<p class="ruim">O dia de estudo termina às 3h e um pomodoro só pode começar até meia-noite.</p>` : ch ? html`<p class="ruim">${alvo ? 'Às ' + H(alvo.ini) + ' já' : 'Já'} tem ${ch.t}${ch.fixo ? ' (compromisso fixo)' : ''}, das ${H(ch.ini)} às ${H(ch.fim)}${outros > 0 ? ', e mais ' + outros : ''}.</p>` : n > 1 && !K.salvo ? html`<p class="sub pq">Mude o horário de um pomodoro para ler em outra hora do dia. Os de baixo acompanham.</p>` : ''}
      ${!K.salvo && !ruim && K.lin.some((x) => x.passou) ? html`<p class="sub">${K.lin.filter((x) => x.passou).map((x) => H(x.ini)).join(', ')} já passou hoje.</p>` : ''}
      <div class="bts">${K.salvo ? '' : ch && !ruim ? html`${movel ? html`<button type="button" class="pri" disabled=${L.salvando} onClick=${() => salvar(h, at, true)}>${L.salvando ? 'Salvando…' : 'Salvar e empurrar as seguintes'}</button>` : ''}<button type="button" class="sec" disabled=${L.salvando} onClick=${() => salvar(h, at, false)}>Salvar assim mesmo</button>` : html`<button type="button" class="pri" disabled=${ruim || L.salvando} onClick=${() => salvar(h, at, false)}>${L.salvando ? 'Salvando…' : 'Salvar no Paizão'}</button>`}${L.r ? html`<button type="button" class="lnk" onClick=${() => { L.r = null; L.erro = ''; desenha(); }}>Desfazer</button>` : ''}</div>
      <p class=${'sinc' + (L.erro ? ' er' : '')} aria-live="polite">${L.erro || L.msg || (K.salvo ? 'Igual na agenda do Paizão' : K.semHora && !L.r ? 'Ainda sem horário no Paizão. Estes são só uma sugestão.' : '')}</p></section>`;
  };

  /* ---------------- reabrir uma leitura marcada como lida ---------------- */
  const ultimaFeita = (A) => {
    const h = A.hoje; if (h) return h.feita ? { m: h.m, p: h.p, i: h.i, hoje: true } : null;
    for (const m of GN.metas()) { if (GN.sem(m.materia) !== GN.sem(A.m)) continue; const i = (m.subtopicos || []).findIndex((st) => st.categoria !== 'LEI_SECA' && GN.sem(st.nome) === GN.sem(A.t)); if (i < 0) continue; const ps = m.subtopicos[i].partesStatus || []; for (let p = ps.length - 1; p >= 0; p--) if (ps[p] && ps[p].concluida && GN.cota(m.subtopicos[i], ps.length, p) > 0) return { m, p, i, n: ps.length }; }
    return null;
  };
  GN.botaoReabrir = (A) => { const u = tentar(() => ultimaFeita(A), null); if (!u) return ''; return html`<button type="button" class="sec" title="Volta a ficar pendente aqui e no Paizão" onClick=${async (e) => { e.target.disabled = true; await tentar(() => window.alternarConclusaoCelulaCron(u.m.id, u.p, u.i, false)); L.em = 0; GN.set({}); }}>${u.hoje ? 'Reabrir a leitura de hoje' : u.n > 1 ? 'Reabrir a parte ' + (u.p + 1) : 'Reabrir a leitura'}</button>`; };
})();
