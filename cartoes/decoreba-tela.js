/* TELA DA DECOREBA (22/12/2026): entrega de hoje, estatística por matéria, tempo até dominar e volta dos dominados.
   Usada no computador (Cartões › Decoreba) e no celular (Cartões › Decoreba › Estatística). Os números vêm de decoreba-motor.js. */
(function () {
  'use strict';
  const M = window.DEC_MOTOR; if (!M) return;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n) => Number(n || 0).toLocaleString('pt-BR');
  const dec = (n) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const pl = (n, s, p) => num(n) + ' ' + (Number(n) === 1 ? s : p);
  const dur = (s) => { s = Math.round(s || 0); if (s < 60) return s + 's'; const m = Math.round(s / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0'); };
  const ddmm = (d) => d.slice(8, 10) + '/' + d.slice(5, 7);
  const cor = (p) => (p == null ? 'nv' : p >= M.META ? 'ok' : 'er');
  const pill = (p) => '<span class="dk-pill ' + cor(p) + '">' + (p == null ? '—' : p + '%') + '</span>';
  const limpar = (t) => String(t || '').replace(/⟦[^⟧]*⟧/g, '').replace(/__|\*\*|==|~~/g, '').replace(/\s+/g, ' ').trim();
  const abertas = new Set();
  let regras = false;

  function nomes() {
    const top = {}, mat = {};
    try { (ESTADO.topicos || []).forEach((t) => { top[t.id] = t.topico; if (t.idMateria) mat[t.idMateria] = t.materia; }); (ESTADO.materias || []).forEach((m) => { mat[m.id] = m.nome; }); } catch (e) { /* ignora */ }
    return { top: (id) => top[id] || 'Sem tópico', mat: (id) => mat[id] || 'Sem matéria' };
  }
  function agrupar(cards, campo) { const o = new Map(); cards.forEach((c) => { const k = c[campo] || ''; if (!o.has(k)) o.set(k, []); o.get(k).push(c); }); return o; }
  /* pior primeiro; o que nunca foi estudado vai para o fim */
  const pior = (a, b) => ((b.r.v ? 1 : 0) - (a.r.v ? 1 : 0)) || ((b.r.v ? b.r.naoSabia / b.r.v : 0) - (a.r.v ? a.r.naoSabia / a.r.v : 0)) || (b.r.naoSabia - a.r.naoSabia);

  function entrega(cards, op) {
    const R = (window.fcDecResumoDia_ && window.fcDecResumoDia_()) || { total: 0, dominados: 0, fila: 0, pendentes: [] };
    const eleg0 = window.fcDecorebaElegiveisHoje_ ? window.fcDecorebaElegiveisHoje_() : cards, eleg = M.naProva(eleg0), prova = M.foco();
    const g = M.separar(eleg), modo = M.modo(), def = M.MODOS.find((m) => m[0] === modo);
    const qtd = { INTELIGENTE: g.ERRO.length + g.VENCIDO.length + g.INEDITO.length, INEDITOS_ERROS: g.INEDITO.length + g.ERRO.length, SO_ERROS: g.ERRO.length, SO_INEDITOS: g.INEDITO.length, SO_VENCIDOS: g.VENCIDO.length };
    const p = M.separar(R.pendentes), extra = p.GUARDADO.length;
    const partes = [[p.ERRO.length, 'erro', 'erros'], [p.VENCIDO.length + extra, 'dominado no prazo', 'dominados no prazo'], [p.INEDITO.length, 'inédito', 'inéditos']].filter((x) => x[0]).map((x) => pl(x[0], x[1], x[2]));
    const fora = cards.length - eleg0.length, guardados = eleg0.length - eleg.length;
    let lim = 999; try { lim = DEC_LIMITE_DIARIO; } catch (e) { /* ignora */ }
    const ops = [10, 20, 30, 50, 80, 999]; if (ops.indexOf(lim) < 0) ops.splice(ops.length - 1, 0, lim);
    const pct = R.total ? Math.round(R.dominados * 100 / R.total) : 0;
    const espera = (modo === 'SO_ERROS' || modo === 'INEDITOS_ERROS' || modo === 'SO_INEDITOS') && g.VENCIDO.length ? ' Neste modo, ' + pl(g.VENCIDO.length, 'dominado que já chegou à data de volta fica', 'dominados que já chegaram à data de volta ficam') + ' esperando.' : '';
    return '<section class="dk-card"><div class="dk-cab"><div><h2>Entrega de hoje</h2><p>' + (R.fila ? 'Faltam ' + partes.join(' · ') : R.total ? 'Conjunto de hoje concluído.' : 'Nada para entregar neste modo.') + '</p></div>' +
      '<div class="dk-acoes"><label>Limite por dia <select id="dkLimite">' + ops.map((v) => '<option value="' + v + '"' + (v === lim ? ' selected' : '') + '>' + (v >= 999 ? 'Sem limite' : v) + '</option>').join('') + '</select></label>' +
      '<button type="button" class="dk-pri" data-dk="estudar"' + (R.total ? '' : ' disabled') + '>' + (R.fila ? 'Estudar ' + pl(R.fila, 'cartão', 'cartões') : 'Revisão extra') + '</button></div></div>' +
      '<div class="dk-prog"><span class="dk-tr"><i style="width:' + pct + '%"></i></span><span>' + num(R.dominados) + ' de ' + num(R.total) + ' dominados hoje</span></div>' +
      '<div class="dk-modos" role="group" aria-label="Modo de entrega">' + M.MODOS.map((m) => '<button type="button" data-dkmodo="' + m[0] + '" aria-pressed="' + (m[0] === modo) + '">' + m[1] + ' <small>' + num(qtd[m[0]]) + '</small></button>').join('') + '</div>' +
      '<p class="dk-nota">' + (prova ? 'Foco na prova: ' + esc(window.PROVA_VEZ.nome()) + ', ' + ddmm(prova.d) + '. Vem primeiro o que você mais erra e o que mais cai nela.' + (guardados ? ' ' + pl(guardados, 'cartão não cai', 'cartões não caem') + ' nessa prova e ' + (guardados === 1 ? 'espera' : 'esperam') + ' fora da entrega.' : '') : def[2]) + espera + (fora > 0 ? ' ' + pl(fora, 'cartão está', 'cartões estão') + ' no aquecimento de hoje e não ' + (fora === 1 ? 'entra' : 'entram') + ' aqui.' : '') + '</p></section>';
  }

  function baralho(r) {
    const s = [['ined', 'Inéditos', r.ined], ['erro', 'Em erro', r.erro], ['venc', 'Dominados no prazo de voltar', r.venc], ['guar', 'Dominados guardados', r.guar]];
    return '<section class="dk-card"><h2>Situação dos ' + num(r.n) + ' cartões</h2><div class="dk-pilha" role="img" aria-label="' + s.map((x) => x[1] + ': ' + x[2]).join(', ') + '">' +
      s.filter((x) => x[2]).map((x) => '<i class="dk-c-' + x[0] + '" style="flex-grow:' + x[2] + '" title="' + x[1] + ': ' + num(x[2]) + '"></i>').join('') + '</div>' +
      '<div class="dk-leg">' + s.map((x) => '<span><i class="dk-c-' + x[0] + '"></i>' + x[1] + ' <b>' + num(x[2]) + '</b></span>').join('') + '</div></section>';
  }

  function kpis(r) {
    const k = (rot, v, sub, c) => '<div class="dk-kpi"><span>' + rot + '</span><b' + (c ? ' class="dk-t-' + c + '"' : '') + '>' + v + '</b><em>' + sub + '</em></div>';
    const pv = r.voltas ? Math.round(r.voltasOk * 100 / r.voltas) : null;
    return '<div class="dk-kpis">' +
      k('Não sabia', pl(r.naoSabia, 'vez', 'vezes'), r.v ? Math.round(r.naoSabia * 100 / r.v) + '% de ' + num(r.v) + ' respostas' + (r.t ? ' · ' + num(r.t) + ' por tempo' : '') : 'sem respostas ainda') +
      k('Até dominar um cartão', r.mTent == null ? '—' : dec(r.mTent) + ' respostas', r.mSeg == null ? 'ainda sem medida' : dur(r.mSeg) + ' de estudo' + (r.mDias >= 1 ? ' · ' + dec(r.mDias) + ' dias' : '') + ' · medido em ' + pl(r.nTent, 'cartão', 'cartões')) +
      k('Dominados', num(r.dom) + ' de ' + num(r.n), r.venc ? pl(r.venc, 'já chegou à data de volta', 'já chegaram à data de volta') : 'nenhum na data de volta') +
      k('Acerto na volta', pv == null ? '—' : pv + '%', pv == null ? 'medido a partir de ' + ddmm(M.INICIO_DIARIO) : num(r.voltasOk) + ' de ' + num(r.voltas) + ' · ' + pl(r.recaidas, 'recaída', 'recaídas'), pv == null ? '' : cor(pv)) + '</div>';
  }

  function linha(nome, r, extra) {
    const c = (rot, v) => '<span class="dk-cel" data-r="' + rot + '">' + v + '</span>';
    const p = r.v ? Math.round(r.naoSabia * 100 / r.v) : 0;
    return '<' + extra.tag + '><span class="dk-nome">' + (extra.seta || '') + '<span><b>' + esc(nome) + '</b><span class="dk-tr dk-tr-er" title="' + p + '% das respostas foram não sabia"><i style="width:' + p + '%"></i></span></span></span>' +
      c('Não sabia', '<b>' + num(r.naoSabia) + '</b><small>' + (r.v ? p + '%' : '') + '</small>') + c('Dificuldade', num(r.d)) + c('Acerto', pill(r.acerto)) +
      c('Até dominar', r.mTent == null ? '—' : dec(r.mTent) + ' resp.<small>' + (r.mSeg == null ? '' : dur(r.mSeg) + ' · ') + (r.mDias >= 1 ? dec(r.mDias) + ' dias · ' : '') + pl(r.nTent, 'cartão', 'cartões') + '</small>') +
      c('Tempo total', r.seg ? dur(r.seg) : '—') + c('Dominados', num(r.dom) + '<small>de ' + num(r.n) + '</small>') + '</' + extra.fim + '>';
  }
  function porMateria(cards, N) {
    const mats = Array.from(agrupar(cards, 'idMateria')).map(([id, cs]) => ({ id, cs, r: M.resumir(cs) })).sort(pior);
    return '<section class="dk-card"><h2>Erros por matéria</h2><p class="dk-nota">A pior primeiro. Toque na matéria para ver os tópicos. Conta toda resposta dada ao cartão, na Decoreba e no aquecimento.</p>' +
      '<div class="dk-tab"><div class="dk-lin dk-th" aria-hidden="true"><span>Matéria</span><span>Não sabia</span><span>Dificuldade</span><span>Acerto</span><span>Até dominar</span><span>Tempo total</span><span>Dominados</span></div>' +
      mats.map((m) => {
        const on = abertas.has(m.id);
        return linha(N.mat(m.id), m.r, { tag: 'button type="button" class="dk-lin dk-mat" data-dkmat="' + esc(m.id) + '" aria-expanded="' + on + '"', fim: 'button', seta: '<i class="dk-seta' + (on ? ' on' : '') + '"></i>' }) +
          (on ? Array.from(agrupar(m.cs, 'idTopico')).map(([id, cs]) => ({ id, r: M.resumir(cs) })).sort(pior).map((t) => linha(N.top(t.id), t.r, { tag: 'div class="dk-lin dk-top"', fim: 'div' })).join('') : '');
      }).join('') + '</div></section>';
  }

  function volta(cards) {
    const x = M.retorno(cards, 14), max = Math.max(1, ...x.por.map((d) => d.n));
    return '<section class="dk-card"><h2>Quando os dominados voltam</h2><p class="dk-nota">Cada acerto no prazo leva o cartão para a etapa seguinte. Errou na volta, ele cai duas etapas e entra nos erros.</p>' +
      '<div class="dk-duas"><div class="dk-esc"><div class="dk-el dk-th" aria-hidden="true"><span>Etapa</span><span>Volta em</span><span>Cartões</span><span>Acerto na volta</span></div>' +
      x.etapas.map((e) => '<div class="dk-el"><span>' + (e.etapa === 0 ? 'Prova do dia seguinte' : 'Etapa ' + e.etapa) + '</span><span>' + pl(e.prazo, 'dia', 'dias') + '</span><span><b>' + num(e.n) + '</b></span><span>' + (e.voltas ? pill(Math.round(e.ok * 100 / e.voltas)) + ' <small>' + e.ok + ' de ' + e.voltas + '</small>' : '<small>sem volta ainda</small>') + '</span></div>').join('') + '</div>' +
      '<div><div class="dk-cols" role="img" aria-label="Dominados que voltam por dia: ' + x.por.map((d) => ddmm(d.dia) + ' ' + d.n).join(', ') + '">' + x.por.map((d, i) => '<div title="' + (i ? ddmm(d.dia) : 'Hoje, com os atrasados') + ': ' + pl(d.n, 'cartão', 'cartões') + '"><b>' + (d.n || '') + '</b><i style="height:' + (d.n ? Math.max(4, Math.round(d.n * 110 / max)) : 2) + 'px"' + (d.n ? '' : ' class="z"') + '></i><span>' + (i ? d.dia.slice(8, 10) : 'hoje') + '</span></div>').join('') + '</div>' +
      '<p class="dk-nota">Próximos 14 dias. “Hoje” junta os que já passaram da data.' + (x.depois ? ' Depois disso voltam mais ' + num(x.depois) + '.' : '') + '</p></div></div></section>';
  }

  function travados(cards, N) {
    const l = cards.map((c) => ({ c, e: M.estado(c) })).filter((x) => x.e.r + x.e.t >= 2).sort((a, b) => (b.e.r + b.e.t - a.e.r - a.e.t) || (b.e.d - a.e.d)).slice(0, 8);
    if (!l.length) return '';
    const h = M.hoje();
    return '<section class="dk-card"><h2>Cartões que mais travam</h2><div class="dk-lista">' + l.map(({ c, e }) => {
      const s = M.situacao(c);
      const st = s === 'ERRO' ? '<span class="dk-pill er">em erro</span>' : s === 'VENCIDO' ? '<span class="dk-pill nv">volta hoje</span>' : '<span class="dk-pill ok">volta ' + (M.entre(h, e.prox) === 1 ? 'amanhã' : 'em ' + ddmm(e.prox)) + '</span>';
      return '<div><div><b>' + esc(limpar(c.frente)) + '</b><small>' + esc(N.mat(c.idMateria)) + ' · ' + esc(N.top(c.idTopico)) + '</small></div><span>não sabia <b>' + pl(e.r + e.t, 'vez', 'vezes') + '</b><small>em ' + num(e.v) + ' respostas</small></span>' + st + '</div>';
    }).join('') + '</div></section>';
  }

  function comoDecide() {
    const s = M.escala();
    return '<details class="dk-card dk-reg"' + (regras ? ' open' : '') + '><summary>Como o algoritmo decide</summary><ul>' +
      '<li><b>Errou e dominou no mesmo dia:</b> volta amanhã. Acertar logo depois de ver a resposta ainda é memória curta.</li>' +
      '<li><b>Dominou sem errar no dia:</b> volta em ' + s.join(', ') + ' dias, uma etapa por vez. A escala é a dos Ajustes.</li>' +
      '<li><b>Repetiu antes do prazo e acertou:</b> não muda a etapa nem a data.</li>' +
      '<li><b>Cartão teimoso:</b> errando 1 em cada 4 respostas, volta em 75% do prazo. Errando metade ou mais, na metade do prazo.</li>' +
      '<li><b>Matéria que esquece:</b> depois de 8 voltas medidas, menos de ' + M.META + '% de acerto encurta o prazo dela para 75%. Com 95% ou mais, em 12 voltas, estica para 125%.</li>' +
      '<li><b>Errou um dominado:</b> cai duas etapas e entra nos erros. Com dificuldade, cai uma.</li></ul>' +
      '<p class="dk-nota">O registro de cada resposta com data começou em ' + ddmm(M.INICIO_DIARIO) + '. O que veio antes entra como total. Por isso recaídas, voltas e dias até dominar são contados dessa data em diante. “Até dominar” usa só os cartões em que o total antigo permite saber em qual resposta veio o primeiro domínio.</p></details>';
  }

  function html() {
    css();
    const cards = M.cartoes(), N = nomes();
    if (!cards.length) return '<div class="dk"><section class="dk-card"><h2>Decoreba</h2><p class="dk-nota">Nenhum cartão de decoreba cadastrado ainda.</p></section></div>';
    const r = M.resumir(cards);
    return '<div class="dk">' + entrega(cards) + kpis(r) + porMateria(cards, N) + baralho(r) + volta(cards) + travados(cards, N) + comoDecide() + '</div>';
  }
  /* op.redesenhar: refaz a tela · op.estudar: abre a fila do dia */
  function ligar(raiz, op) {
    const box = raiz && raiz.querySelector('.dk'); if (!box) return;
    box.addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b || !box.contains(b)) return;
      const m = b.getAttribute('data-dkmodo'), mt = b.getAttribute('data-dkmat');
      if (m) { ev.stopPropagation(); M.definirModo(m); op.redesenhar(); return; }
      if (mt != null) { ev.stopPropagation(); if (abertas.has(mt)) abertas.delete(mt); else abertas.add(mt); op.redesenhar(); return; }
      if (b.getAttribute('data-dk') === 'estudar') { ev.stopPropagation(); op.estudar(); }
    });
    const l = box.querySelector('#dkLimite'); if (l) l.addEventListener('change', () => { atualizarLimiteDiarioDecoreba(Number(l.value)); op.redesenhar(); });
    const d = box.querySelector('.dk-reg'); if (d) d.addEventListener('toggle', () => { regras = d.open; });
  }

  function css() {
    if (document.getElementById('dkCss')) return;
    const s = document.createElement('style'); s.id = 'dkCss';
    s.textContent = `
.dk { --dk-sup: var(--lu-sup, #121725); --dk-sup2: var(--lu-sup2, #1B2233); --dk-bor: var(--lu-borda, #2C3448); --dk-t: var(--lu-txt, #EEF1F7); --dk-t2: var(--lu-txt2, #B4BBCB); --dk-ok: var(--l2-ok, #7FA6FF); --dk-er: var(--l2-er, #FF5C63); --dk-er2: var(--l2-erforte, #F5222D); --dk-okbg: var(--l2-okbg, rgba(61,123,255,.16)); --dk-erbg: var(--l2-erbg, rgba(245,34,45,.15)); display: flex; flex-direction: column; gap: 14px; color: var(--dk-t); font-size: 14px; container-type: inline-size; }
.dk-card { background: var(--dk-sup); border: 1px solid var(--dk-bor); border-radius: 16px; padding: 18px 20px; min-width: 0; }
.dk h2 { font-size: 16px; font-weight: 700; margin: 0; }
.dk small { font-size: 12px; font-weight: 400; color: var(--dk-t2); }
.dk-nota, .dk-cab p { font-size: 13px; line-height: 1.5; color: var(--dk-t2); margin: 6px 0 0; }
.dk-cab, .dk-acoes, .dk-prog { display: flex; align-items: center; gap: 12px; }
.dk-cab { justify-content: space-between; flex-wrap: wrap; }
.dk-acoes { flex-wrap: wrap; } .dk-acoes label { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--dk-t2); }
.dk select { height: 44px; border-radius: 10px; border: 1px solid var(--dk-bor); background: var(--dk-sup); color: var(--dk-t); padding: 0 10px; font-size: 16px; }
.dk-pri { height: 44px; padding: 0 18px; border-radius: 10px; border: 0; background: #F5222D; color: #0B0F1A; font-size: 14px; font-weight: 700; text-align: center; cursor: pointer; transition: transform .12s cubic-bezier(.23,1,.32,1); }
.dk-pri:active { transform: scale(.97); } .dk-pri:disabled { opacity: .45; cursor: default; }
.dk button:focus-visible, .dk select:focus-visible, .dk summary:focus-visible { outline: 2px solid #3D7BFF; outline-offset: 2px; }
.dk-prog { margin-top: 14px; font-size: 13px; color: var(--dk-t2); font-variant-numeric: tabular-nums; }
.dk-tr { display: block; flex: 1; height: 6px; border-radius: 99px; background: var(--dk-sup2); overflow: hidden; } .dk-tr i { display: block; height: 100%; border-radius: 99px; background: var(--dk-ok); }
.dk-tr-er { height: 4px; margin-top: 6px; max-width: 220px; } .dk-tr-er i { background: var(--dk-er2); }
.dk-modos { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
.dk-modos button { min-height: 44px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--dk-bor); background: transparent; color: var(--dk-t); font-size: 14px; cursor: pointer; }
.dk-modos button[aria-pressed="true"] { border-color: #F5222D; background: var(--dk-erbg); font-weight: 700; } .dk-modos small { margin-left: 4px; }
.dk-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.dk-kpi { background: var(--dk-sup); border: 1px solid var(--dk-bor); border-radius: 14px; padding: 14px 16px; display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.dk-kpi span { font-size: 13px; color: var(--dk-t2); } .dk-kpi b { font-size: 22px; line-height: 1.2; } .dk-kpi em { font-style: normal; font-size: 12px; color: var(--dk-t2); }
.dk-t-ok { color: var(--dk-ok); } .dk-t-er { color: var(--dk-er); }
.dk-pill { display: inline-block; white-space: nowrap; font-size: 12px; font-weight: 700; padding: 3px 9px; border-radius: 99px; font-variant-numeric: tabular-nums; }
.dk-pill.ok { background: var(--dk-okbg); color: var(--dk-ok); } .dk-pill.er { background: var(--dk-erbg); color: var(--dk-er); } .dk-pill.nv { background: var(--dk-sup2); color: var(--dk-t2); }
.dk-tab { margin-top: 12px; }
.dk-lin { display: grid; grid-template-columns: minmax(0, 2.4fr) repeat(6, minmax(0, 1fr)); gap: 10px; align-items: center; width: 100%; padding: 11px 8px; border: 0; border-top: 1px solid var(--dk-bor); background: transparent; color: inherit; font: inherit; text-align: center; font-variant-numeric: tabular-nums; }
.dk-lin > :first-child { text-align: left; } .dk-mat { cursor: pointer; }
.dk-th { border-top: 0 !important; font-size: 12px !important; color: var(--dk-t2) !important; }
.dk-top { background: var(--dk-sup2); font-size: 13px; } .dk-top .dk-nome { padding-left: 22px; } .dk-top .dk-nome b { font-weight: 500; }
.dk-nome { display: flex; align-items: center; gap: 10px; min-width: 0; } .dk-nome > span { flex: 1; min-width: 0; } .dk-nome b { display: block; overflow-wrap: anywhere; }
.dk-seta { width: 8px; height: 8px; flex: none; margin: 0 2px; border: solid var(--dk-t2); border-width: 0 2px 2px 0; transform: rotate(-45deg); transition: transform .15s; } .dk-seta.on { transform: rotate(45deg); }
.dk-cel small { display: block; }
.dk-pilha { display: flex; gap: 2px; height: 18px; margin-top: 14px; } .dk-pilha i { min-width: 4px; flex-basis: 0; border-radius: 4px; }
.dk-leg { display: flex; flex-wrap: wrap; gap: 8px 20px; margin-top: 12px; font-size: 13px; color: var(--dk-t2); } .dk-leg b { color: var(--dk-t); } .dk-leg i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 7px; }
.dk-c-ined { background: #7D8597; } .dk-c-erro { background: var(--dk-er2); } .dk-c-venc { background: color-mix(in srgb, var(--dk-ok) 45%, var(--dk-sup)); } .dk-c-guar { background: var(--dk-ok); }
.dk-duas { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 28px; margin-top: 12px; align-items: end; }
.dk-el { display: grid; grid-template-columns: 1.5fr .8fr .7fr 1.4fr; gap: 8px; align-items: center; padding: 9px 4px; border-top: 1px solid var(--dk-bor); font-variant-numeric: tabular-nums; }
.dk-cols { display: flex; align-items: flex-end; gap: 4px; } .dk-cols > div { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 4px; font-size: 12px; font-variant-numeric: tabular-nums; }
.dk-cols i { width: 100%; max-width: 24px; border-radius: 4px 4px 0 0; background: var(--dk-ok); } .dk-cols i.z { background: var(--dk-bor); } .dk-cols span { color: var(--dk-t2); }
.dk-lista { margin-top: 10px; } .dk-lista > div { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 16px; align-items: center; padding: 11px 4px; border-top: 1px solid var(--dk-bor); } .dk-lista > div:first-child { border-top: 0; } .dk-lista small { display: block; } .dk-lista > div > div > b { font-weight: 500; line-height: 1.45; }
.dk-reg summary { cursor: pointer; font-weight: 700; font-size: 15px; min-height: 28px; } .dk-reg ul { margin: 10px 0 0; padding-left: 18px; list-style: disc; line-height: 1.6; } .dk-reg li { margin: 5px 0; }
@media (hover: hover) and (pointer: fine) { .dk-mat:hover, .dk-modos button:hover { background: var(--dk-sup2); } .dk-pri:hover:not(:disabled) { background: #FF3A2E; } }
@container (max-width: 760px) {
  .dk-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } .dk-kpi { padding: 12px 13px; } .dk-kpi b { font-size: 18px; }
  .dk-card { padding: 16px 14px; } .dk-duas { grid-template-columns: minmax(0, 1fr); }
  .dk-tab .dk-th { display: none; } .dk-lin { grid-template-columns: repeat(3, minmax(0, 1fr)); padding: 13px 6px; row-gap: 12px; text-align: left; align-items: start; } .dk-nome { grid-column: 1 / -1; } .dk-cel::before { content: attr(data-r); display: block; font-size: 12px; color: var(--dk-t2); margin-bottom: 2px; }
  .dk-acoes, .dk-acoes .dk-pri { width: 100%; } .dk-acoes label { flex: 1; justify-content: space-between; } .dk-modos button { flex: 1 1 44%; }
  .dk-lista > div { grid-template-columns: minmax(0, 1fr) auto; gap: 8px 12px; } .dk-lista > div > div { grid-column: 1 / -1; } .dk-lista > div > span:first-of-type small { display: inline; margin-left: 4px; }
}
/* o celular é sempre escuro, mesmo com o tema claro ligado no computador */
body.gc-app .dk { --dk-sup: #141A28; --dk-sup2: #1E2638; --dk-bor: #2C3448; --dk-t: #EEF1F7; --dk-t2: #B4BBCB; --dk-ok: #7FA6FF; --dk-er: #FF5C63; --dk-er2: #F5222D; --dk-okbg: rgba(61,123,255,.16); --dk-erbg: rgba(245,34,45,.15); }
@container (max-width: 420px) { .dk-cols { gap: 2px; } .dk-cols span { font-size: 10.5px; } }
@media (prefers-reduced-motion: reduce) { .dk * { transition: none !important; } }`;
    document.head.appendChild(s);
  }
  window.DEC_TELA = { html, ligar };
})();
