/* =====================================================================
   GESTOR DE ESTUDO · VISUAL NOVO (28/12/2026) — camada de dados
   Só lê o que o Gestor já calcula (ESTADO, CRON_METAS, FC_DECK, APOST, PLANTAO, DEC_MOTOR…)
   e chama as mesmas funções de gravação que já existiam.
   ===================================================================== */
(function () {
  'use strict';
  const GN = window.GN = window.GN || {};
  const tentar = GN.tentar = (fn, pad) => { try { const r = fn(); return r === undefined ? pad : r; } catch (e) { console.warn('[visual novo]', e); return pad; } };
  const E = GN.E = () => { try { return (typeof ESTADO !== 'undefined' && ESTADO) || null; } catch (e) { return null; } };
  const metas = GN.metas = () => { try { return (typeof CRON_METAS !== 'undefined' && CRON_METAS) || []; } catch (e) { return []; } };
  const deck = GN.deck = () => { try { return (typeof FC_DECK !== 'undefined' && FC_DECK) || []; } catch (e) { return []; } };
  const cli = GN.cli = () => { try { return (typeof supabaseClient !== 'undefined' && supabaseClient) || null; } catch (e) { return null; } };
  const ymd = GN.ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const hoje = GN.hoje = () => (E() && E().hojeYMD) || ymd(DIA_ESTUDO.agora());
  const addDias = GN.addDias = (s, n) => { const [y, m, d] = s.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
  GN.ddmm = (s) => { const p = String(s || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] : ''; };
  GN.entre = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
  GN.haDias = (s) => { const n = GN.entre(s, hoje()); return n <= 0 ? 'hoje' : n === 1 ? 'ontem' : 'há ' + n + ' dias'; };
  GN.num = (n) => Number(n || 0).toLocaleString('pt-BR');
  GN.pct = (a, t) => (t > 0 ? Math.round(a * 100 / t) : null);
  GN.cor = (p) => (p == null ? 'nada' : p >= 80 ? 'bom' : 'ruim');
  GN.pl = (n, s, p) => GN.num(n) + ' ' + (Number(n) === 1 ? s : p);
  GN.pom = (n) => GN.pl(n, 'pomodoro', 'pomodoros');
  GN.dur = (m) => { m = Math.round(m); if (m < 60) return m + ' min'; const h = Math.floor(m / 60), r = m % 60; return h + 'h' + (r ? String(r).padStart(2, '0') : ''); };
  GN.hh = (d) => String(d.getHours()).padStart(2, '0') + 'h' + String(d.getMinutes()).padStart(2, '0');
  const sem = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  GN.sem = sem;
  GN.limpo = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const lerJ = GN.lerJ = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  GN.gravaJ = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn('[visual novo] sem espaço', e); } };
  GN.pref = (k, v) => { if (v === undefined) { try { return localStorage.getItem(k); } catch (e) { return null; } } try { localStorage.setItem(k, v); } catch (e) { /* ignora */ } tentar(() => window.SYNC && window.SYNC.marcarDoc('GR_PREFS_JSON')); return v; };
  /* documentos por item (pistas da folha, base do TEC, retrato dos cartões): sincronizam item a item */
  GN.doc = (k, id, v) => { const d = lerJ(k, null) || { itens: {} }; if (v === undefined) return id == null ? d.itens || {} : (d.itens || {})[id]; d.itens = d.itens || {}; d.itens[id] = Object.assign({}, v, { atualizadoEm: Date.now() }); d.atualizadoEm = Date.now(); GN.gravaJ(k, d); tentar(() => window.SYNC && window.SYNC.marcarDoc(k.replace(/_V1$/, '_JSON'))); return d.itens[id]; };

  /* memória curta: a mesma conta não se repete no mesmo desenho */
  let memo = {};
  const M = (k, fn) => (k in memo ? memo[k] : (memo[k] = fn()));
  GN.limpaMemo = () => { memo = {}; };

  /* ---------------- tópicos, questões e cartões ---------------- */
  GN.topicos = () => ((E() && E().topicos) || []);
  GN.topico = (id) => M('t' + id, () => GN.topicos().find((t) => t.id === id) || null);
  GN.sessoes = () => ((E() && E().sessoes) || []);
  GN.qPorDia = () => M('qd', () => tentar(() => window.L2Freq.questoesPorDia(), {}) || {});
  GN.seq = () => M('seq', () => tentar(() => window.L2Freq.sequencia(), { atual: 0, recorde: 0, hc: {} }) || { atual: 0, recorde: 0, hc: {} });
  GN.semanaQ = () => M('sq', () => { const o = { q: 0, a: 0 }, d = GN.qPorDia(); for (let i = 0; i < 7; i++) { const x = d[addDias(hoje(), -i)]; if (x) { o.q += x.q; o.a += x.a; } } o.p = GN.pct(o.a, o.q); return o; });
  GN.semanaC = () => M('sc', () => { const h = GN.seq().hc || {}; let r = 0, s = 0; for (let i = 0; i < 7; i++) { const x = h[addDias(hoje(), -i)]; if (x) { r += x.r; s += x.s; } } return { r, s }; });
  GN.ehDec = (c) => tentar(() => fcEhDecoreba_(c), c.tipo === 'DECOREBA');
  const Mt = () => window.DEC_MOTOR;
  GN.dom = (c) => (GN.ehDec(c) && Mt() ? Mt().estado(c).sit === 'DOMINADO' : !!c.isDominado);
  GN.sit = (c) => { if (GN.ehDec(c) && Mt()) return { INEDITO: 'I', ERRO: 'E', VENCIDO: 'P', GUARDADO: 'G' }[Mt().situacao(c)]; const v = Number(c.totalRevisoes || 0); return !v ? 'I' : c.isDominado ? 'P' : 'E'; };
  GN.nomeSit = { E: 'Em erro', P: 'Volta hoje', I: 'Inédito', G: 'Dominado' };
  GN.cartoesDe = (id) => M('c' + id, () => { const l = deck().filter((c) => c.idTopico === id); return { lista: l, n: l.length, dom: l.filter(GN.dom).length, feitos: l.filter((c) => Number(c.totalRevisoes || 0) > 0).length, ac: l.reduce((a, c) => a + Number(c.totalAcertos || 0), 0), er: l.reduce((a, c) => a + Number(c.totalErros || 0), 0) }; });
  GN.domTotal = () => M('dt', () => deck().filter(GN.dom).length);

  /* questões do dia: a fila que o Gestor montou */
  GN.itensQ = () => ((E() && E().ciclo && E().ciclo.itensQuestoes) || []);
  GN.revisoes = () => M('rev', () => {
    const h = hoje(), am = (E() && E().amanhaYMD) || addDias(h, 1), todos = GN.itensQ().slice().sort((x, y) => String(x.dataPlanejada).localeCompare(String(y.dataPlanejada)));
    const un = (l) => { const v = new Set(); return l.filter((i) => !v.has(i.idTopico) && v.add(i.idTopico)); };
    const dia = un(todos.filter((i) => i.dataPlanejada === h || i.situacao === 'Atrasada')), amanha = un(todos.filter((i) => i.dataPlanejada === am && i.situacao !== 'Atrasada'));
    const feito = (id) => GN.sessoes().filter((s) => s.idTopico === id && String(s.dataSessao).slice(0, 10) === h && Number(s.resolvidas) > 0).reduce((a, s) => ({ q: a.q + Number(s.resolvidas), a: a.a + Number(s.acertos || 0) }), { q: 0, a: 0 });
    const f = (i) => { const t = GN.topico(i.idTopico) || {}; const g = feito(i.idTopico); return { id: i.idTopico, idM: i.idMateria, t: i.topico, m: i.materia, q: Number(i.questoesPlanejadas || 0), feita: i.situacao === 'Realizada', atrasada: i.situacao === 'Atrasada', data: i.dataPlanejada, r: Number(t.resolvidasTotal || 0), a: Number(t.acertosTotal || 0), b: Number(t.totalBanco || 0), hojeQ: g.q, hojeA: g.a }; };
    const L = dia.map(f);
    /* o que já foi registrado hoje continua à vista, mesmo quando sai da fila */
    GN.sessoes().forEach((s) => { if (String(s.dataSessao).slice(0, 10) === h && Number(s.resolvidas) > 0 && !L.some((x) => x.id === s.idTopico)) L.push(Object.assign(f({ idTopico: s.idTopico, idMateria: s.idMateria, topico: s.topico, materia: s.materia, questoesPlanejadas: 0, situacao: 'Realizada', dataPlanejada: h }))); });
    const pend = L.filter((x) => !x.feita);
    return { hoje: L, pend, amanha: amanha.map(f), qPend: pend.reduce((a, x) => a + x.q, 0) };
  });

  /* baterias de um tópico, da mais antiga para a mais nova */
  GN.baterias = (id) => M('b' + id, () => GN.sessoes().filter((s) => s.idTopico === id && Number(s.resolvidas) > 0).map((s) => ({ id: s.id, d: String(s.dataSessao).slice(0, 10), n: Number(s.resolvidas), a: Number(s.acertos || 0), o: Number(s.rowIndex || 0), c: GN.doc('GR_REV_CARTOES_V1', s.id) || null })).sort((x, y) => x.d.localeCompare(y.d) || x.o - y.o));
  /* retrato dos cartões na hora da bateria: guardado daqui em diante */
  GN.retratar = () => { const h = hoje(); GN.sessoes().forEach((s) => { if (String(s.dataSessao).slice(0, 10) !== h || !(Number(s.resolvidas) > 0) || GN.doc('GR_REV_CARTOES_V1', s.id) || !deck().length) return; const c = GN.cartoesDe(s.idTopico); GN.doc('GR_REV_CARTOES_V1', s.id, { t: c.n, f: c.feitos, d: c.dom }); }); };
  /* acerto dos cartões por dia de estudo, tirado do diário da Decoreba */
  GN.cartoesPorDia = () => M('cpd', () => {
    const L = (lerJ('GR_DEC_LOG_V1', null) || {}).c || {}, o = {};
    deck().forEach((c) => { const x = L[c.id]; if (!x) return; (x.e || []).forEach((t) => { const p = String(t).split('.'), ts = parseInt(p[0], 36), a = (p[1] || '').charAt(0); if (!ts || 'ETDF'.indexOf(a) < 0 || !a) return; const d = new Date(ts - 6 * 36e5).toISOString().slice(0, 10), T = o[c.idTopico] || (o[c.idTopico] = {}), y = T[d] || (T[d] = { n: 0, a: 0 }); y.n++; if (a === 'F') y.a++; }); });
    return o;
  });

  /* ---------------- cronograma ---------------- */
  const cota = GN.cota = (st, n, p) => Number(tentar(() => (window.lumenCotaParte || window.fcxCotaCelula)(st, n, p), 0) || 0);
  const exigida = (st, n, p) => (typeof window.fcxCelulaExigida === 'function' ? !!window.fcxCelulaExigida(st, n, p) : true);
  const feita = (st, p) => !!(st.partesStatus && st.partesStatus[p] && st.partesStatus[p].concluida);
  GN.dataParte = (m, p) => { const x = (m.detalhesPartes || [])[p] || {}; return x.dataPlanejada || x.dataPrevistaParte || ''; };
  GN.topicoPorNome = (nome, materia) => M('n' + nome + materia, () => tentar(() => window.fcxTopicoGlobal && window.fcxTopicoGlobal(nome, materia), null) || null);
  GN.plano = () => M('pl', () => tentar(() => window.fcxPlanoDeHoje && window.fcxPlanoDeHoje(), null));
  GN.semanas = () => M('sem', () => {
    const W = {};
    metas().forEach((m) => {
      const n = Number(m.numeroSemana), w = W[n] || (W[n] = { n, metas: [], tops: [], pag: 0, lid: 0, ok: true, ini: '' }), N = Math.max(1, Number(m.totalPartes || 1)), subs = [];
      (m.subtopicos || []).forEach((st, i) => {
        if (st.categoria === 'LEI_SECA') return;
        const pag = Number(st.paginas || 0); let lid = 0; for (let p = 0; p < N; p++) if (feita(st, p)) lid += cota(st, N, p);
        subs.push({ i, nome: GN.limpo(st.nome), pag, lid: Math.min(pag, lid) });
        const t = m.tipoSemana === 'REVISAO' ? null : GN.topicoPorNome(st.nome, st.materia || m.materia); if (t && !w.tops.some((x) => x.id === t.id)) w.tops.push(t);
      });
      const pag = subs.reduce((a, x) => a + x.pag, 0), lid = subs.reduce((a, x) => a + x.lid, 0), ok = m.status === 'Concluído', d = GN.dataParte(m, 0);
      w.metas.push({ id: m.id, m, n: m.numeroMeta, materia: m.materia, subs, t: subs.map((x) => x.nome).join(' + ') || GN.limpo(m.topico), pag, lid: ok ? pag : lid, ok, d, df: GN.dataParte(m, N - 1) });
      w.pag += pag; w.lid += ok ? pag : lid; if (!ok) w.ok = false; if (d && (!w.ini || d < w.ini)) w.ini = d;
    });
    Object.values(W).forEach((w) => {
      w.metas.sort((a, b) => a.n - b.n); w.rev = w.metas.every((x) => x.m.tipoSemana === 'REVISAO');
      w.f = w.tops.reduce((a, t) => a + Number(t.resolvidasTotal || 0), 0); w.a = w.tops.reduce((a, t) => a + Number(t.acertosTotal || 0), 0); w.p = GN.pct(w.a, w.f);
      w.c = w.tops.reduce((a, t) => a + GN.cartoesDe(t.id).n, 0); w.d = w.tops.reduce((a, t) => a + GN.cartoesDe(t.id).dom, 0);
    });
    /* semanas que cada revisão cobre: da anterior até ela */
    let de = 1; Object.values(W).sort((a, b) => a.n - b.n).forEach((w) => { if (w.rev) { w.de = Math.min(de, w.n - 1); de = w.n + 1; } });
    return W;
  });
  GN.semanaAtual = () => M('sa', () => { const P = GN.plano(), s = P && (P.hoje || (P.hojeFeitas && P.hojeFeitas[0])); if (s) return Number(s.m.numeroSemana); const m = metas().find((x) => x.status !== 'Concluído'); return m ? Number(m.numeroSemana) : 1; });
  GN.atrasos = () => { const P = GN.plano(); return P && P.pendencias ? P.pendencias.filter((x) => !x.st || (x.st.categoria !== 'LEI_SECA' && !x.st.dataFixa)).length : 0; };

  /* ---------------- apostilas ---------------- */
  GN.apost = () => M('ap', () => {
    const A = window.APOST; if (!A) return { lista: [], hoje: [] };
    const hj = tentar(() => A._hoje(), []) || [];
    const lidasCron = {}; Object.values(GN.semanas()).forEach((w) => w.metas.forEach((m) => m.subs.forEach((s) => { lidasCron[sem(m.materia) + '|' + sem(s.nome)] = s; })));
    const lista = (tentar(() => A._apostilas(), []) || []).filter((a) => !a.lei && !a.revisao).map((ap) => {
      const v = tentar(() => A._vinculo(ap), null), pr = v ? tentar(() => A._prog(v.docId, A._reserva(ap, v)), null) : null, cr = lidasCron[sem(ap.materia) + '|' + sem(ap.nome)];
      const n = (pr && pr.total) || Number(ap.paginasPlan || 0), l = Math.min(n || 0, Math.max(pr ? pr.max : 0, cr && (!pr || cr.lid >= cr.pag) ? cr.lid : 0));
      return { chave: ap.chave, t: GN.limpo(ap.nome), m: ap.materia, sem: ap.semana, v: !!v, pr, n, l, at: (pr && pr.atual) || l, st: n && l >= n ? 'ok' : l ? 'and' : 'nao', hoje: hj.find((x) => x.chave === ap.chave) || null };
    });
    hj.forEach((x) => { if (!lista.some((a) => a.chave === x.chave)) lista.unshift({ chave: x.chave, t: GN.limpo(x.nome), m: x.materia, sem: 0, v: x.vinculado, pr: x.pr, n: Number(x.st.paginas || 0), l: x.pr ? x.pr.max : 0, at: x.pr ? x.pr.atual : 0, st: x.pr && x.pr.max ? 'and' : 'nao', hoje: x }); });
    return { lista, hoje: hj };
  });
  /* meta de páginas de hoje de uma apostila */
  GN.metaHoje = (x) => { if (!x) return null; const f = x.faixa; if (x.x) return { de: x.x.ini, ate: x.x.fim, q: x.x.meta, l: x.feita ? x.x.meta : x.x.lidas, media: x.x.media, seg: x.pr ? x.pr.tempoHoje : 0 }; if (!f) return null; return { de: f.de, ate: f.ate, q: f.q, l: x.feita ? f.q : 0, media: 0, seg: 0 }; };
  GN.mediaPag = () => { const D = tentar(() => window.APOST._docs(), {}) || {}; let t = 0, p = 0; Object.values(D).forEach((d) => { if (!d || d.excluido) return; const mx = Math.max(Number((d.posicao || {}).max || 0), Number((d.posicao || {}).pagina || 0)), tt = d.tempo ? Object.values(d.tempo).reduce((a, x) => a + (typeof x === 'object' && x ? Object.values(x).reduce((b, y) => b + Number(y || 0), 0) : Number(x || 0)), 0) : 0; if (mx > 0 && tt > 0) { t += tt; p += mx; } }); return p ? t / p : 0; };

  /* ---------------- o dia: mesma lista do Paizão, reunida em atividades ---------------- */
  const GRUPO = { leitura_pdf: 'lei', leitura_lei: 'lei', questoes: 'que', simulado: 'que', folha_branco: 'fol', decoreba: 'dec', aquecimento: 'car', cartoes: 'car' };
  GN.CFG = () => Object.assign({ focoMin: 25, pausaCurtaMin: 5 }, tentar(() => ((window.PLANTAO && window.PLANTAO.dados && window.PLANTAO.dados()) || {}).cfg, {}) || {});
  GN.emPom = (min) => { const c = GN.CFG(); return Math.max(1, Math.round((min + c.pausaCurtaMin) / (c.focoMin + c.pausaCurtaMin))); };
  const PADRAO = ['dec', 'lei', 'car', 'fol', 'que', 'out'];
  const NOMES = { dec: 'Decoreba', lei: 'Leitura', car: 'Cartões', fol: 'Folha', que: 'Questões', out: 'Outras' }, IR = { dec: 'cartoes', lei: 'apostilas', car: 'cartoes', fol: 'folha', que: 'questoes', out: 'paizao' };
  GN.materiaDeHoje = () => M('mh', () => { const p = tentar(() => window.fcxPeriodoAtual && window.fcxPeriodoAtual(), null), h = hoje(); if (!p || !(p.inicio <= h && h <= p.fim) || !(p.meta && p.meta.status !== 'Concluído')) return { ids: [], per: null }; return { per: p, ids: Array.from(new Set((p.topicos || []).filter((x) => x.topico).map((x) => x.topico.id))) }; });
  const estudadoHoje = () => M('eh', () => { const t = lerJ('GR_FC_TELEMETRIA_V2', {}) || {}, h = hoje(); return (id) => !!(t[id] && t[id].ultimaDataEstudo === h); });
  GN.grupoCartoes = (ids) => { const vi = estudadoHoje(); return ids.map((id) => { const T = GN.topico(id) || {}, c = GN.cartoesDe(id); return { id, t: T.topico || '', m: T.materia || '', q: Number(T.resolvidasTotal || 0), a: Number(T.acertosTotal || 0), n: c.n, dom: c.dom, falta: c.lista.filter((x) => !vi(x.id)).length }; }); };
  GN.dec = () => M('dec', () => { const R = tentar(() => window.fcDecResumoDia_(), null) || { total: 0, dominados: 0, pendentes: [] }; let lim = 30; try { lim = DEC_LIMITE_DIARIO; } catch (e) { /* ignora */ } return { total: R.total, dom: R.dominados, pend: R.pendentes || [], lim }; });
  const frase = (l) => { const u = Array.from(new Set(l.map(GN.limpo).filter(Boolean))); return u.join(' · '); };
  /* (28/12) com horário na agenda do Paizão: cada bloco é uma atividade, na hora e com os pomodoros de lá.
     Mesma conta da agenda do Paizão: a duração do bloco diz quantos pomodoros ele tem. */
  const emMin = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
  const emHora = (m) => { m = ((Math.round(m) % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + 'h' + String(m % 60).padStart(2, '0'); };
  GN.emHora = emHora;
  const agendada = (t) => !!t.horario && !t.na_bandeja;
  function blocoDe(t, D) {
    const P = window.PLANTAO, c = D.cfg, min = P.duracao(t, c, D.med), ini = emMin(t.horario), livre = t.modo_tempo === 'livre', fe = D.feitosPorTarefa.get(t.id) || 0, est = Math.max(fe, P.pomNoTempo(min, c)), ok = t.status === 'concluida', r = ok ? 0 : Math.max(1, est - fe);
    return { id: 'b' + t.id, g: GRUPO[t.tipo] || 'out', ts: [t], h: ini, hf: ini + min, p: r, m: ok ? 0 : livre ? min : r * c.focoMin, feitos: fe, tot: est, ok };
  }
  function doPaizao(D) {
    const P = window.PLANTAO, c = D.cfg, g = {}, todas = P.ordenar(D.tarefas.filter((t) => t.data_programada === D.h)), blocos = todas.filter(agendada).map((t) => blocoDe(t, D)).sort((a, b) => a.h - b.h || a.hf - b.hf), dia = todas.filter((t) => !agendada(t));
    const naOrdem = dia.slice().sort((a, b) => (a.horario || '99').localeCompare(b.horario || '99') || (b.prioridade || 0) - (a.prioridade || 0) || (a.ordem || 0) - (b.ordem || 0));
    naOrdem.forEach((t) => { const k = GRUPO[t.tipo] || 'out', x = g[k] || (g[k] = { id: k, ts: [], p: 0, m: 0, feitos: 0 }); const est = P.pomEst(t, c) || GN.emPom(P.duracao(t, c, D.med)), fe = D.feitosPorTarefa.get(t.id) || 0, ok = t.status === 'concluida', r = ok ? 0 : Math.max(1, est - fe); x.ts.push(t); x.p += r; x.m += ok ? 0 : (t.modo_tempo === 'livre' && t.estimado_min > 0 ? t.estimado_min : r * c.focoMin); x.feitos += fe; });
    return blocos.concat(Object.keys(g).map((k) => g[k]));
  }
  function doGestor() {
    const o = [], R = GN.revisoes(), D = GN.dec(), A = GN.apost(), md = GN.materiaDeHoje(), seg = 30;
    const metasH = A.hoje.map((x) => ({ x, q: GN.metaHoje(x) })).filter((y) => y.q), falta = metasH.reduce((a, y) => a + Math.max(0, y.q.q - y.q.l), 0), med = (GN.mediaPag() || 150000) / 60000;
    const poe = (id, tot, min) => { if (tot) o.push({ id, ts: [], ok: !min, p: min ? GN.emPom(min) : 0, m: min ? GN.emPom(min) * GN.CFG().focoMin : 0 }); };
    poe('dec', D.total, D.pend.length * seg / 60);
    poe('lei', metasH.length, falta * med);
    const ids = md.ids.concat(R.hoje.map((x) => x.id).filter((i) => md.ids.indexOf(i) < 0)), gc = GN.grupoCartoes(ids); poe('car', gc.reduce((a, x) => a + x.n, 0), gc.reduce((a, x) => a + x.falta, 0) * seg / 60);
    const fo = R.hoje.length, ff = R.pend.filter((x) => !GN.folhaHoje(x.id)).length; poe('fol', fo, ff * 25);
    poe('que', R.hoje.length, R.qPend * 2);
    return o;
  }
  GN.folhas = () => (GN._folhas || []);
  GN.folhaHoje = (id) => GN.folhas().find((x) => x.id_topico === id && String(x.data_revisao).slice(0, 10) === hoje()) || null;
  GN.dia = () => M('dia', () => {
    const D = tentar(() => (window.PLANTAO && window.PLANTAO.dados ? window.PLANTAO.dados() : null), null), comP = !!(D && D.tarefas.some((t) => t.data_programada === D.h)), L = comP ? tentar(() => doPaizao(D), []) : tentar(doGestor, []);
    const R = GN.revisoes(), A = GN.apost().hoje, d = GN.dec();
    let ordem = L.map((x) => x.id);
    if (!comP) { const s = lerJ('GR_ORDEM_DIA_JSON', null) || PADRAO; ordem = PADRAO.slice().sort((a, b) => (s.indexOf(a) + 1 || 99) - (s.indexOf(b) + 1 || 99)).filter((k) => L.some((x) => x.id === k)); }
    const temBloco = L.some((x) => x.h != null);
    L.forEach((x) => {
      x.g = x.g || x.id;
      const ts = x.ts, ab = ts.filter((t) => t.status !== 'concluida'); x.ok = comP ? !ab.length : x.ok; x.n = NOMES[x.g]; x.ir = IR[x.g];
      if (x.h != null) {
        const t = ts[0], lt = t.leitura || {}, pg = lt.pagina_inicial != null ? 'páginas ' + lt.pagina_inicial + ' a ' + lt.pagina_final : t.quantidade && t.unidade ? GN.num(t.quantidade) + ' ' + t.unidade : '';
        x.t = GN.limpo(t.titulo); x.s = [GN.limpo(t.materia_nome), pg].filter(Boolean).join(' · ') || x.n; x.hora = emHora(x.h) + ' às ' + emHora(x.hf);
      } else if (temBloco && x.id !== 'dec') {
        const t = ts.map((y) => GN.limpo(y.titulo).replace(/^(Folha em branco|Questões no TEC):\s*/i, '')); x.t = ts.length === 1 ? GN.limpo(ts[0].titulo) : x.n + ', ' + GN.pl(ts.length, 'atividade', 'atividades'); x.s = ts.length === 1 ? GN.limpo(ts[0].materia_nome) || x.n : frase(t);
      } else if (x.id === 'lei') {
        const nomes = comP ? Array.from(new Set(ts.map((t) => GN.limpo(t.titulo)))) : A.map((y) => GN.limpo(y.nome)), pg = comP ? ab.reduce((a, t) => a + (/p[áa]gina/i.test(t.unidade || '') ? Number(t.quantidade || 0) : 0), 0) : A.reduce((a, y) => { const q = GN.metaHoje(y); return a + (q ? Math.max(0, q.q - q.l) : 0); }, 0);
        x.t = nomes.length === 1 ? nomes[0] : 'Leitura de ' + nomes.length + ' apostilas'; x.s = (nomes.length === 1 ? 'Leitura' : nomes.join(' · ')) + (pg ? ' · ' + GN.pl(pg, 'página', 'páginas') : '');
      } else if (x.id === 'que') { x.t = 'Bateria de questões'; x.s = R.pend.length ? 'TEC · ' + GN.pl(R.pend.length, 'tópico', 'tópicos') + ' · ' + GN.pl(R.qPend, 'questão', 'questões') : 'TEC · registrada'; }
      else if (x.id === 'fol') { const n = comP ? ts.length : R.hoje.length; x.t = 'Folha em Branco'; x.s = GN.pl(n, 'tópico', 'tópicos') + ', antes das questões'; }
      else if (x.id === 'dec') { x.t = 'Decoreba'; x.s = d.pend.length ? 'Cartões · ' + GN.pl(d.pend.length, 'cartão', 'cartões') : 'Cartões · concluída'; }
      else if (x.id === 'car') { x.t = 'Matéria e Aquecimento'; x.s = 'Cartões dos tópicos de hoje'; }
      else { x.t = ts.length === 1 ? GN.limpo(ts[0].titulo) : 'Outras atividades'; x.s = ts.length === 1 ? 'Paizão' : frase(ts.map((t) => t.titulo)); }
    });
    const atras = D ? D.tarefas.filter((t) => t.data_programada && t.data_programada < D.h && t.status !== 'concluida').length : 0;
    /* resumo da agenda: o que tem horário e o que ainda não tem são contas separadas */
    const bl = L.filter((x) => x.h != null), ab = bl.filter((x) => !x.ok), sh = L.filter((x) => x.h == null && !x.ok), ag = bl.length ? { p: ab.reduce((a, x) => a + x.p, 0), m: ab.reduce((a, x) => a + x.m, 0), n: bl.length, fim: Math.max(...bl.map((x) => x.hf)), semP: sh.reduce((a, x) => a + x.p, 0) } : null;
    return { L, ordem, comP, atras, ag, erro: !D && GN._pzErro };
  });
  /* amanhã: previsão com o mesmo plano que vai para o Paizão */
  GN.amanha = () => M('am', () => {
    const am = (E() && E().amanhaYMD) || addDias(hoje(), 1), P = tentar(() => window.lumenFocoPlano && window.lumenFocoPlano(), null), it = ((P && P.itens) || []).filter((x) => x.data === am), o = [], c = GN.CFG(), med = (GN.mediaPag() || 150000) / 60000;
    const poe = (id, t, s, p) => o.push({ id, g: id, n: NOMES[id], t, s, p, m: p * c.focoMin });
    const d = GN.dec(); if (d.total || deck().length) { const n = Math.min(d.lim >= 999 ? d.total : d.lim, deck().filter(GN.ehDec).length); if (n) poe('dec', 'Decoreba', 'Cartões · ' + GN.pl(n, 'cartão', 'cartões'), GN.emPom(n * 0.5)); }
    const le = it.filter((x) => x.tipo === 'leitura_pdf'); if (le.length) { const pg = le.reduce((a, x) => a + Number(x.paginas || 0), 0); poe('lei', le.length === 1 ? GN.limpo(le[0].nome) : 'Leitura de ' + le.length + ' apostilas', le.length === 1 && le[0].paginaInicial ? 'Páginas ' + le[0].paginaInicial + ' a ' + le[0].paginaFinal : GN.pl(pg, 'página', 'páginas'), GN.emPom(Math.max(1, pg * med))); }
    const q = GN.revisoes().amanha.length ? GN.revisoes().amanha.map((x) => ({ nome: x.t, q: x.q })) : it.filter((x) => x.tipo === 'questoes').map((x) => ({ nome: GN.limpo(x.nome), q: Number(x.questoes || 0) || 10 }));
    if (q.length) { poe('fol', 'Folha em Branco', GN.pl(q.length, 'tópico', 'tópicos') + ', antes das questões', q.length); poe('que', 'Bateria de questões', q.map((x) => x.nome).join(', '), GN.emPom(Math.max(1, q.reduce((a, x) => a + x.q, 0) * 2))); }
    return { data: am, L: o };
  });
  /* nova ordem: grava nas tarefas do Paizão (e só na conta, quando não há tarefas lá) */
  GN.salvarOrdem = async (ordem) => {
    const D = GN.dia(); GN.pref('GR_ORDEM_DIA_JSON', JSON.stringify(Array.from(new Set(ordem.map((k) => (D.L.find((x) => x.id === k) || {}).g || k)))));
    if (!D.comP) return 'gestor';
    const por = {}; D.L.forEach((x) => { por[x.id] = x.ts.filter((t) => t.status !== 'concluida'); });
    let fila = [];
    ordem.forEach((k, i) => {
      if (k === 'que' && ordem[i - 1] === 'fol') return;
      if (k === 'fol' && ordem[i + 1] === 'que') { /* a folha de cada tópico continua logo antes das questões dele */
        const q = (por.que || []).slice(), chave = (t) => String(t.origem_id || '').slice(2) || sem(String(t.titulo).replace(/^[^:]*:/, '')), us = new Set();
        (por.fol || []).forEach((f) => { fila.push(f); const j = q.find((x) => !us.has(x.id) && (chave(x) === chave(f) || sem(String(x.titulo).replace(/^[^:]*:/, '')) === sem(String(f.titulo).replace(/^[^:]*:/, '')))); if (j) { us.add(j.id); fila.push(j); } });
        q.forEach((x) => { if (!us.has(x.id)) fila.push(x); });
      } else fila = fila.concat(por[k] || []);
    });
    const P = window.PLANTAO, d = P.dados(), c = d.cfg, min = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); }, txt = (m) => String(Math.floor(Math.min(1439, m) / 60)).padStart(2, '0') + ':' + String(Math.min(1439, m) % 60).padStart(2, '0');
    /* troca de ordem entre blocos com horário: começa na mesma hora e mantém os intervalos que estavam na agenda */
    const antes = fila.filter(agendada).map((t) => ({ i: min(t.horario), f: min(t.horario) + P.duracao(t, c, d.med) })).sort((a, b) => a.i - b.i), folga = antes.map((x, i) => (!i ? 0 : x.i < antes[i - 1].f ? c.pausaCurtaMin : x.i - antes[i - 1].f)); let v = 0, cur = antes.length ? antes[0].i : 0;
    const muda = fila.map((t, i) => { const o = { ordem: -1000 + i }; if (agendada(t)) { const ini = Math.min(1619, cur + folga[v++]); o.horario = txt(ini); cur = ini + P.duracao(t, c, d.med); /* passou da meia-noite: no banco fica no dia do calendário */ if (ini >= 1440 || min(t.horario) >= 1440) { o.horario = txt(ini % 1440); o.data_programada = ini >= 1440 ? DIA_ESTUDO.amanha(d.h) : d.h; } } return { t, o }; });
    muda.forEach(({ t, o }) => Object.assign(t, o.data_programada ? DIA_ESTUDO.bloco(Object.assign({}, t, o), d.h) : o));
    const sb = cli(), em = new Date().toISOString(); if (!sb) throw new Error('sem conexão');
    const r = await Promise.all(muda.map(({ t, o }) => sb.from('exec_tarefas').update(Object.assign({ atualizado_em: em }, o)).eq('id', t.id).select('id')));
    if (r.some((x) => x.error || !x.data || !x.data.length)) throw new Error('o Paizão não confirmou a nova ordem');
    return 'paizao';
  };

  /* ---------------- registrar uma bateria: usa o mesmo formulário e as mesmas regras de revisão ---------------- */
  GN.registrar = async (id, q, a) => {
    const t = GN.topico(id); if (!t) throw new Error('Tópico não encontrado.');
    const g = (x) => document.getElementById(x), antes = GN.sessoes().length;
    resetarFormSessao(); g('sesData').value = hoje(); g('sesMateria').value = t.idMateria; filtrarTopicosSelectSessao(); g('sesTopico').value = id; mostrarResumoTopicoSessao();
    g('sesResolvidas').value = q; g('sesAcertos').value = a;
    if (g('sesTopico').value !== id) throw new Error('Este tópico não está ativo no cadastro.');
    await submeterSessao({ preventDefault() {} });
    GN.limpaMemo(); if (GN.sessoes().length <= antes) throw new Error('O registro não foi confirmado. Confira a conexão e tente de novo.');
    GN.retratar();
  };
  /* números do caderno no TEC: normalmente iguais aos do Gestor; se o caderno foi recomeçado, guarda a diferença */
  GN.baseTec = (id) => { const t = GN.topico(id) || {}, d = GN.doc('GR_TEC_BASE_V1', id) || { f: 0, a: 0 }; const f = Math.max(0, Number(t.resolvidasTotal || 0) - Number(d.f || 0)), a = Math.max(0, Number(t.acertosTotal || 0) - Number(d.a || 0)); return { f, a: Math.min(a, f) }; };
  GN.recomecou = (id, f, a) => { const t = GN.topico(id) || {}; GN.doc('GR_TEC_BASE_V1', id, { f: Number(t.resolvidasTotal || 0) - f, a: Number(t.acertosTotal || 0) - a }); };
})();
