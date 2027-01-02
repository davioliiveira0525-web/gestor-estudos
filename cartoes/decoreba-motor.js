/* MOTOR DA DECOREBA (22/12/2026, pedido do Cruz)
   A estatística de cada cartão decide a entrega. Este arquivo só calcula; a tela fica em decoreba-tela.js.

   1) DIÁRIO: cada resposta fica gravada com data, tempo e resultado (GR_DEC_LOG_V1, sincronizado entre aparelhos).
        E = não sabia (Repetir) · T = o tempo de 45 s acabou · D = dificuldade · F = dominado
      O que foi respondido antes de 22/12/2026 só existe como total por cartão: entra como "semente" (ponto de partida).
   2) SITUAÇÃO: inédito → em erro → dominado (guardado até a data de volta) → no prazo (volta para conferir).
   3) VOLTA DO DOMINADO
        • errou ou teve dificuldade no mesmo dia em que dominou: volta AMANHÃ (acertar logo depois de ver a resposta
          é memória curta, não domínio);
        • dominou limpo: sobe uma etapa da escala dos Ajustes (padrão 7, 15, 30, 60, 90 dias);
        • só sobe de etapa quando volta no prazo e ele acerta. Repetir antes do prazo não conta;
        • cartão teimoso encurta o prazo: 1 erro a cada 4 respostas = 75% do prazo; metade ou mais = 50%;
        • matéria que esquece encurta também: menos de 80% de acerto nas voltas = 75% do prazo; 95% ou mais = 125%;
        • errou um dominado (recaída): cai duas etapas e volta para os erros. Dificuldade: cai uma. */
(function () {
  'use strict';
  const K = 'GR_DEC_LOG_V1', K_NUVEM = 'GR_DEC_LOG_JSON', K_MODO = 'GR_DEC_MODO_ENTREGA';
  const INICIO_DIARIO = '2026-12-22';
  const META = 80;
  const MODOS = [
    ['INTELIGENTE', 'Inteligente', 'Primeiro os erros. As vagas que sobram se dividem entre os dominados no prazo e os inéditos.'],
    ['INEDITOS_ERROS', 'Inéditos, depois erros', 'Primeiro os que você nunca viu, depois os erros. Dominados ficam fora.'],
    ['SO_ERROS', 'Só erros', 'Só os cartões que você errou ou teve dificuldade e ainda não dominou.'],
    ['SO_INEDITOS', 'Só inéditos', 'Só os cartões que você nunca viu.'],
    ['SO_VENCIDOS', 'Só dominados no prazo', 'Só os dominados que chegaram à data de volta, para conferir se ficaram.']
  ];

  const diaDe = (ts) => new Date(Number(ts) - 6 * 3600000).toISOString().slice(0, 10); /* dia de estudo em Brasília: 3 h do fuso + 3 h, porque o dia só vira às 3h (29/12/2026) */
  const somar = (ymd, n) => { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const entre = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000);
  const hoje = () => { try { if (ESTADO && ESTADO.hojeYMD) return ESTADO.hojeYMD; } catch (e) { /* ignora */ } return diaDe(Date.now()); };
  const lerJ = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const config = () => { try { return (ESTADO && ESTADO.config) || {}; } catch (e) { return {}; } };
  const deck = () => { try { return FC_DECK || []; } catch (e) { return []; } };
  function escala() {
    const v = String(config().Escala_Cartoes_Dominados || '7,15,30,60,90').split(/[,;\s]+/).map(Number).filter((n) => n > 0);
    return v.length ? v : [7, 15, 30, 60, 90];
  }

  /* ---------------- diário ---------------- */
  let bruto = null, log = { c: {} };
  function lerLog() {
    const r = localStorage.getItem(K);
    if (r !== bruto) { bruto = r; let v = null; try { v = JSON.parse(r); } catch (e) { v = null; } log = v && typeof v === 'object' && v.c ? v : { c: {} }; }
    return log;
  }
  function gravarLog() {
    const r = JSON.stringify(log);
    try { localStorage.setItem(K, r); bruto = r; } catch (e) { console.warn('[decoreba] sem espaço para o diário', e); }
    try { if (window.SYNC) window.SYNC.marcarDoc(K_NUVEM); } catch (e) { /* ignora */ }
  }
  /* resposta em texto curto: instante(base 36) . resultado+segundos . prazo em dias (só nos dominados) */
  const escrever = (ev) => ev.ts.toString(36) + '.' + ev.a + ev.s + (ev.i ? '.' + ev.i : '');
  function decifrar(t) {
    const p = String(t).split('.'); const ts = parseInt(p[0], 36), a = (p[1] || '').charAt(0);
    return ts > 0 && 'ETDF'.indexOf(a) >= 0 && a ? { ts, a, s: Number(p[1].slice(1)) || 0, i: Number(p[2]) || 0 } : null;
  }

  /* ---------------- semente: o que já se sabia do cartão antes do diário ---------------- */
  function semente(c, h, t) {
    h = h || {}; t = t || {};
    const v = Math.max(Number(h.v || 0), Number(t.vezesRealizado || 0), Number(c.totalRevisoes || 0));
    if (!v) return null;
    const temH = Number(h.v || 0) > 0;
    const r = temH ? Number(h.r || 0) : Number(c.totalErros || 0), d = temH ? Number(h.d || 0) : 0;
    const m = temH ? Number(h.m || 0) : Math.max(0, v - r);
    const u = String(h.u || t.ultimaAvaliacao || c.ultimaAvaliacao || '');
    const dia = Number(h.ts || 0) > 0 ? diaDe(h.ts) : (String(t.ultimaDataEstudo || '').slice(0, 10) || hoje());
    return { v, r, d, m, f: /^FACIL/i.test(u) ? 1 : 0, l: Number(c.intervaloDias || 1) > 1 ? 1 : 0, dia, s: Number(t.segundosAcumulados || 0), p: Number(t.primeiroTempoSeg || 0) };
  }
  const taxaErro = (e) => (e.v ? (e.r + e.t + e.d * 0.5) / e.v : 0);
  const fatorCartao = (e) => { const x = taxaErro(e); return e.v < 3 ? 1 : x >= 0.5 ? 0.5 : x >= 0.25 ? 0.75 : 1; };
  const prazo = (etapa, fator) => { const s = escala(); return Math.max(1, Math.round(s[Math.min(Math.max(1, etapa), s.length) - 1] * fator)); };
  function teto(prox) { try { return aplicarTetoDataLimiteRevisao_(prox, hoje(), config()); } catch (e) { return prox; } }

  /* ---------------- situação do cartão: semente + respostas do diário, em ordem ---------------- */
  function novo() { return { sit: 'INEDITO', etapa: 0, prox: '', v: 0, r: 0, t: 0, d: 0, m: 0, seg: 0, recaidas: 0, voltas: 0, voltasOk: 0, porEtapa: {}, tent: null, segDom: null, diasDom: null, jaDominou: false, sujo: '', ini: '', ult: '', _parcial: false }; }
  function aplicarSemente(e, s) {
    if (!s) return e;
    e.v = s.v; e.r = s.r; e.d = s.d; e.m = s.m; e.seg = s.s; e.ult = s.dia;
    if (s.v === 1) e.ini = s.dia;
    e.jaDominou = s.m > 0;
    /* até dominar: só quando o total guardado permite saber com certeza */
    if (s.m > 0 && s.r + s.d === 0) { e.tent = 1; e.segDom = s.p || (s.v === 1 ? s.s : null); e.diasDom = 0; }
    else if (s.m === 1 && s.f) { e.tent = s.v; e.segDom = s.s || null; }
    if (s.f) { e.sit = 'DOMINADO'; e.etapa = s.l ? 1 : 0; e.prox = somar(s.dia, s.l ? prazo(1, fatorCartao(e)) : 1); }
    else e.sit = 'ERRO';
    return e;
  }
  function aplicarResposta(e, ev, fatorMateria) {
    const dia = diaDe(ev.ts);
    const eraDominado = e.sit === 'DOMINADO', noPrazo = eraDominado && dia >= e.prox;
    e.v += 1; e.seg += ev.s; e.ult = dia; if (!e.ini && e.v === 1) e.ini = dia;
    if (ev.a === 'E') e.r += 1; else if (ev.a === 'T') e.t += 1; else if (ev.a === 'D') e.d += 1; else e.m += 1;
    if (noPrazo) {
      e.voltas += 1; if (ev.a === 'F') e.voltasOk += 1;
      const pe = e.porEtapa[e.etapa] || (e.porEtapa[e.etapa] = [0, 0]); pe[0] += 1; if (ev.a === 'F') pe[1] += 1;
    }
    let dias = 0;
    if (ev.a !== 'F') {
      if (eraDominado) { if (ev.a !== 'D') e.recaidas += 1; e.etapa = Math.max(0, e.etapa - (ev.a === 'D' ? 1 : 2)); }
      e.sit = 'ERRO'; e.prox = ''; e.sujo = dia;
      return 0;
    }
    if (!e.jaDominou) { e.jaDominou = true; e.tent = e.v; e.segDom = e.seg; e.diasDom = e.ini ? entre(e.ini, dia) : null; }
    if (eraDominado && !noPrazo) return 0; /* revisou antes da hora: não muda a etapa nem a data */
    if (e.sujo === dia) dias = ev.i || 1;
    else { e.etapa = Math.min(escala().length, e.etapa + 1); dias = ev.i || prazo(e.etapa, fatorCartao(e) * (fatorMateria || 1)); }
    e.sit = 'DOMINADO'; e.prox = somar(dia, dias);
    return dias;
  }
  function calcular(id, card, hist, tel) {
    const x = lerLog().c[id];
    const e = aplicarSemente(novo(), x ? x.s : semente(card, hist, tel));
    (x ? x.e : []).map(decifrar).filter(Boolean).sort((a, b) => a.ts - b.ts).forEach((ev) => aplicarResposta(e, ev, 1));
    if (e.prox) { const t = teto(e.prox); if (t < e.prox) e.prox = t; }
    return e;
  }

  /* ---------------- todos os cartões de uma vez (guardado até algo mudar) ---------------- */
  let cache = null;
  window.addEventListener('gr-doc-sincronizado', () => { cache = null; });
  function estados() {
    lerLog();
    const d = deck(), h = hoje();
    const chave = [h, d.length, String(config().Escala_Cartoes_Dominados || ''), String(config().Data_Limite_Revisoes || config().Data_Prova || '')].join('|');
    if (cache && cache.deck === d && cache.bruto === bruto && cache.chave === chave && cache.hist === (window.fcCicloVersao_ ? window.fcCicloVersao_() : 0)) return cache.mapa;
    const tel = lerJ('GR_FC_TELEMETRIA_V2') || {};
    const mapa = new Map();
    d.forEach((c) => { if (fcEhDecoreba_(c)) mapa.set(c.id, calcular(c.id, c, window.fcCicloHistorico_ ? window.fcCicloHistorico_(c.id) : null, tel[c.id])); });
    cache = { deck: d, bruto, chave, hist: window.fcCicloVersao_ ? window.fcCicloVersao_() : 0, mapa };
    return mapa;
  }
  const estado = (c) => estados().get(c.id) || novo();
  /* INEDITO · ERRO · VENCIDO (dominado no prazo de voltar) · GUARDADO (dominado, fora da entrega) */
  function situacao(c) { const e = estado(c); return e.sit === 'DOMINADO' ? (e.prox <= hoje() ? 'VENCIDO' : 'GUARDADO') : e.sit; }

  /* matéria que esquece mais encurta o prazo dos dominados dela (só com 8 voltas ou mais) */
  function voltasMateria(idMateria) {
    let n = 0, ok = 0; const m = estados();
    deck().forEach((c) => { if (c.idMateria !== idMateria) return; const e = m.get(c.id); if (e) { n += e.voltas; ok += e.voltasOk; } });
    return { n, ok };
  }
  function fatorMateria(idMateria) {
    const x = voltasMateria(idMateria); if (x.n < 8) return 1;
    const p = x.ok * 100 / x.n; return p < META ? 0.75 : (p >= 95 && x.n >= 12 ? 1.25 : 1);
  }

  /* ---------------- registro de uma resposta (chamado ANTES de os totais antigos mudarem) ---------------- */
  function registrar(card, aval, segundos, porTempo) {
    if (!card || !fcEhDecoreba_(card)) return;
    const a = aval === 'FACIL' ? 'F' : aval === 'DIFICIL' ? 'D' : porTempo ? 'T' : 'E';
    const e = Object.assign(novo(), JSON.parse(JSON.stringify(estado(card)))), fm = a === 'F' ? fatorMateria(card.idMateria) : 1;
    const L = lerLog();
    let x = L.c[card.id];
    if (!x) x = L.c[card.id] = { s: semente(card, window.fcCicloHistorico_ ? window.fcCicloHistorico_(card.id) : null, (lerJ('GR_FC_TELEMETRIA_V2') || {})[card.id]), e: [] };
    const ultimo = x.e.length ? decifrar(x.e[x.e.length - 1]) : null;
    const ev = { ts: Math.max(Date.now(), ultimo ? ultimo.ts + 1 : 0), a, s: Math.max(1, Math.round(Number(segundos) || 1)), i: 0 };
    ev.i = aplicarResposta(e, ev, fm); /* o prazo dado fica gravado: mudar os Ajustes depois não reescreve o passado */
    x.e.push(escrever(ev));
    cache = null;
    gravarLog();
  }
  /* agenda que vai para o banco junto com o cartão (mesma data em todas as telas) */
  function agenda(id) {
    const c = deck().find((x) => x.id === id); if (!c || !fcEhDecoreba_(c)) return null;
    const e = estado(c); if (e.sit !== 'DOMINADO' || !e.prox) return null;
    return { etapa: e.etapa + 3, intervalo: Math.max(1, entre(e.ult, e.prox)), prox: e.prox };
  }

  /* ---------------- entrega ---------------- */
  function modo() { const m = localStorage.getItem(K_MODO); return MODOS.some((x) => x[0] === m) ? m : 'INTELIGENTE'; }
  function definirModo(m) {
    if (!MODOS.some((x) => x[0] === m)) return;
    try { localStorage.setItem(K_MODO, m); } catch (e) { /* ignora */ }
    try { if (window.SYNC) window.SYNC.marcarDoc('GR_PREFS_JSON'); } catch (e) { /* ignora */ }
    try { renderizarPainelDecorebaInteligente_(); } catch (e) { /* ignora */ }
  }
  function separar(cards) {
    const g = { INEDITO: [], ERRO: [], VENCIDO: [], GUARDADO: [] };
    cards.forEach((c) => g[situacao(c)].push(c));
    return g;
  }
  /* parte das respostas "não sabia" em cada matéria: desempata os erros (matéria mais fraca antes) */
  function taxaPorMateria() {
    const o = {}, m = estados();
    deck().forEach((c) => { const e = m.get(c.id); if (!e) return; const x = o[c.idMateria] || (o[c.idMateria] = [0, 0]); x[0] += e.r + e.t; x[1] += e.v; });
    return (id) => (o[id] && o[id][1] ? o[id][0] / o[id][1] : 0);
  }
  /* PROVA DA VEZ (02/01/2027): enquanto houver prova marcada, a entrega só traz o que cai nela, e a ordem é
     frequência de erro x índice de cobrança (cartoes/prova-vez.js). Sem prova marcada, vale a ordem geral abaixo. */
  const PV = () => window.PROVA_VEZ, foco = () => { try { return (PV() && PV().atual()) || null; } catch (e) { return null; } };
  const naProva = (cards) => (foco() ? cards.filter((c) => PV().cai(c)) : cards);
  const chaveEntrega = () => { const p = foco(); return modo() + (p ? '|' + p.sg : ''); };
  /* escolhe os cartões das vagas de hoje conforme o modo; "desempate" é a ordem antiga da Decoreba */
  function escolher(cards, vagas, desempate) {
    if (foco()) {
      const L = naProva(cards), ord = (x, n) => PV().ordenar(x, deck().filter((c) => estados().has(c.id)), estado, n);
      if (modo() !== 'INEDITOS_ERROS') return ord(L.filter(cabeNoModo), vagas);
      const novos = ord(L.filter((c) => situacao(c) === 'INEDITO'), vagas); return novos.concat(ord(L.filter((c) => situacao(c) === 'ERRO'), vagas - novos.length));
    }
    const g = separar(cards), m = modo(), taxa = taxaPorMateria();
    const pontos = (c) => (window.fcDecHistoricoCartao_ ? window.fcDecHistoricoCartao_(c).score : 0); /* erro 2 · dificuldade 1 · acerto −1 */
    g.ERRO.sort((a, b) => (pontos(b) - pontos(a)) || (taxa(b.idMateria) - taxa(a.idMateria)) || desempate(a, b));
    g.VENCIDO.sort((a, b) => { const x = estado(a), y = estado(b); return (x.etapa - y.etapa) || (taxaErro(y) - taxaErro(x)) || x.prox.localeCompare(y.prox) || (a.ordemCriacao - b.ordemCriacao); });
    g.INEDITO.sort((a, b) => a.ordemCriacao - b.ordemCriacao);
    if (m === 'SO_ERROS') return g.ERRO.slice(0, vagas);
    if (m === 'SO_INEDITOS') return g.INEDITO.slice(0, vagas);
    if (m === 'SO_VENCIDOS') return g.VENCIDO.slice(0, vagas);
    if (m === 'INEDITOS_ERROS') return g.INEDITO.concat(g.ERRO).slice(0, vagas);
    const out = g.ERRO.slice(0, vagas); let i = 0, j = 0;
    while (out.length < vagas && (i < g.VENCIDO.length || j < g.INEDITO.length)) {
      if (i < g.VENCIDO.length) out.push(g.VENCIDO[i++]);
      if (out.length < vagas && j < g.INEDITO.length) out.push(g.INEDITO[j++]);
    }
    return out;
  }
  function cabeNoModo(c) {
    const s = situacao(c), m = modo();
    if (foco() && !PV().cai(c)) return false;
    if (m === 'SO_ERROS') return s === 'ERRO';
    if (m === 'SO_INEDITOS') return s === 'INEDITO';
    if (m === 'SO_VENCIDOS') return s === 'VENCIDO';
    if (m === 'INEDITOS_ERROS') return s === 'INEDITO' || s === 'ERRO';
    return s !== 'GUARDADO';
  }

  /* ---------------- estatística ---------------- */
  function resumir(cards) {
    const o = { n: cards.length, ined: 0, erro: 0, venc: 0, guar: 0, v: 0, r: 0, t: 0, d: 0, m: 0, seg: 0, recaidas: 0, voltas: 0, voltasOk: 0, tent: 0, nTent: 0, segDom: 0, nSeg: 0, dias: 0, nDias: 0, ultimo: '' };
    cards.forEach((c) => {
      const e = estado(c), s = situacao(c);
      o[{ INEDITO: 'ined', ERRO: 'erro', VENCIDO: 'venc', GUARDADO: 'guar' }[s]] += 1;
      ['v', 'r', 't', 'd', 'm', 'seg', 'recaidas', 'voltas', 'voltasOk'].forEach((k) => { o[k] += e[k]; });
      if (e.tent != null) { o.tent += e.tent; o.nTent += 1; }
      if (e.segDom != null) { o.segDom += e.segDom; o.nSeg += 1; }
      if (e.diasDom != null) { o.dias += e.diasDom; o.nDias += 1; }
      if (e.ult > o.ultimo) o.ultimo = e.ult;
    });
    o.naoSabia = o.r + o.t; o.dom = o.venc + o.guar;
    o.acerto = o.v ? Math.round(o.m * 100 / o.v) : null;
    o.mTent = o.nTent ? o.tent / o.nTent : null; o.mSeg = o.nSeg ? o.segDom / o.nSeg : null; o.mDias = o.nDias ? o.dias / o.nDias : null;
    return o;
  }
  /* em que etapa os dominados estão, quanto acerta na volta de cada uma e quantos voltam por dia */
  function retorno(cards, dias) {
    const s = escala(), h = hoje();
    const etapas = [{ etapa: 0, prazo: 1, n: 0, voltas: 0, ok: 0 }].concat(s.map((p, i) => ({ etapa: i + 1, prazo: p, n: 0, voltas: 0, ok: 0 })));
    const por = Array.from({ length: dias }, (_, i) => ({ dia: somar(h, i), n: 0 })); let depois = 0;
    cards.forEach((c) => {
      const e = estado(c);
      Object.keys(e.porEtapa).forEach((k) => { if (etapas[k]) { etapas[k].voltas += e.porEtapa[k][0]; etapas[k].ok += e.porEtapa[k][1]; } });
      if (e.sit !== 'DOMINADO') return;
      if (etapas[e.etapa]) etapas[e.etapa].n += 1;
      const k = Math.max(0, entre(h, e.prox)); if (k < dias) por[k].n += 1; else depois += 1;
    });
    return { etapas, por, depois };
  }

  window.DEC_MOTOR = { META, MODOS, INICIO_DIARIO, hoje, somar, entre, escala, estados, estado, situacao, separar, registrar, agenda, modo, definirModo, foco, naProva, chaveEntrega, escolher, cabeNoModo, resumir, retorno, fatorMateria, fatorCartao, voltasMateria, taxaErro, cartoes: () => deck().filter((c) => fcEhDecoreba_(c)) };
})();
