/* =====================================================================
   GESTOR DE ESTUDO · CALENDÁRIO DAS PROVAS (29/12/2026, pedido do Cruz)
   Enquanto houver prova pela frente, o Cronograma mostra semanas reais, de segunda a domingo,
   com cada dia: leitura, revisão, simulado, dia livre e o dia da prova em destaque.
   Tudo sai das metas CRON27_… do cronograma; a revisão e a prova são metas com `tipoDia`.
   A trilha de 50 semanas fica guardada (link no fim da lista) e volta sozinha depois da última prova.
   ===================================================================== */
(function () {
  'use strict';
  const GN = window.GN, { html } = window.htmPreact, S = GN.S, set = GN.set, reabre = GN.reabre, tentar = GN.tentar, ICO = GN.ICO;
  const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const dt = (s) => new Date(s + 'T12:00:00'), dm = (s) => Number(s.slice(8)) + '/' + Number(s.slice(5, 7)), sem = (s) => dt(s).getDay();
  const segunda = (s) => GN.addDias(s, -((sem(s) + 6) % 7));
  const porExtenso = (s) => dt(s).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  /* dias que ficam para a Tríade: sem leitura no Gestor */
  const TRIADE = { '2027-03-28': 'Leis da carreira', '2027-03-29': 'Leis da carreira', '2027-03-30': 'Leis da carreira', '2027-04-03': 'História e Geografia do Tocantins', '2027-04-04': 'História e Geografia do Tocantins', '2027-04-05': 'História e Geografia do Tocantins' };
  /* nomes compridos da apostila, do jeito que cabem no dia */
  const CURTO = [[/^Federalização dos Crimes/, 'Programa Nacional de Direitos Humanos (PNDH-3)'], [/^Introdução e Teoria Geral dos Direitos/, 'Teoria Geral dos Direitos Humanos'], [/^Interpretação, Eficácia/, 'Direitos Humanos na Constituição'], [/^Controle de Convencionalidade/, 'Controle de Convencionalidade'], [/^Liberdade Provisória/, 'Liberdade Provisória, Cautelares e Fiança'], [/^Estado de Defesa/, 'Defesa do Estado e Segurança Pública'], [/^Objetivos, Princípios e Jurisdição/, 'Execução Penal: objetivos e princípios'], [/^Acesso à Justiça, Direitos das Mulheres/, 'Direitos das mulheres e não discriminação racial'], [/^Direitos das Crianças, das Pessoas/, 'Direitos de crianças, idosos, pessoas com deficiência, LGBT e reclusos'], [/^Direitos dos Indígenas/, 'Direitos de indígenas, quilombolas e refugiados'], [/^Conceito, Objeto, Classificação/, 'Criminologia: conceito, objeto e estatística'], [/^Lei dos Juizados/, 'Juizados Especiais Criminais'], [/^Código de Trânsito/, 'Crimes de Trânsito'], [/^Lei dos Crimes de Preconceito/, 'Preconceito Racial'], [/^Processo Administrativo Disciplinar/, 'Processo Administrativo Disciplinar (PAD)']];
  const curto = (n) => { n = GN.limpo(n); const x = CURTO.find((c) => c[0].test(n)); return x ? x[1] : n.replace(/\s+[–-]\s+Lei\s[\d./]+$/i, '').replace(/\s+[–-]\s+PT\.\s*(\d+)$/i, ', parte $1'); };

  /* ---------------- dados ---------------- */
  let memo = null, memoT = 0;
  const provas = GN.provas = () => {
    if (memo && Date.now() - memoT < 400) return memo.v;
    const M = GN.metas(), h = GN.hoje(), P = [], D = {};
    M.forEach((m) => { const st = (m.subtopicos || [])[0]; if (st && st.tipoDia === 'prova') P.push({ nome: st.prova, nota: st.nota || '', d: GN.dataParte(m, 0) }); });
    P.sort((a, b) => a.d.localeCompare(b.d));
    let v = null;
    if (P.length) {
      const ini = segunda(M.filter((m) => /^CRON27_/.test(m.id)).map((m) => GN.dataParte(m, 0)).sort()[0]), fim = P[P.length - 1].d;
      M.forEach((m) => {
        const N = Math.max(1, Number(m.totalPartes || 1));
        (m.detalhesPartes || []).forEach((pt, p) => {
          const d = GN.dataParte(m, p); if (!d || d < ini || d > fim) return;
          const its = [];
          (m.subtopicos || []).forEach((st) => {
            if (st.categoria === 'LEI_SECA') return;
            const pag = Number(st.paginas || 0), q = GN.cota(st, N, p); if (pag && !q) return;
            let de = 1; for (let k = 0; k < p; k++) de += GN.cota(st, N, k);
            const c = (st.partesStatus || [])[p];
            its.push({ m, p, st, tipo: st.tipoDia || 'leitura', nome: st.tipoDia ? GN.limpo(st.nome).replace(/^Revisão de /, '') : curto(st.nome), materia: st.materia || m.materia, nota: st.nota || '', de, ate: de + q - 1, q, parte: ((L) => (L.length > 1 ? (L.indexOf(p) + 1) + ' de ' + L.length : ''))(Array.from({ length: N }, (_, k) => k).filter((k) => !pag || GN.cota(st, N, k) > 0)), ok: !!(c && c.concluida) });
          });
          if (its.length) (D[d] = D[d] || []).push(...its);
        });
      });
      const W = [];
      for (let a = ini, n = 1; a <= fim; a = GN.addDias(a, 7), n++) {
        const dias = Array.from({ length: 7 }, (_, i) => { const d = GN.addDias(a, i), it = D[d] || []; return { d, it, prova: P.find((x) => x.d === d) || null, tri: !it.length && TRIADE[d], livre: !it.length }; });
        const fimS = GN.addDias(a, 6), alvo = P.find((x) => x.d >= a) || P[P.length - 1], L = dias.flatMap((x) => x.it), le = L.filter((x) => x.tipo === 'leitura');
        W.push({ n, a, b: fimS, dias, prova: dias.map((x) => x.prova).find(Boolean) || null, alvo, tops: Array.from(new Set(le.map((x) => x.nome.replace(/, parte \d+$/, '')))), rev: L.some((x) => x.tipo !== 'leitura'), le: le.length, ok: L.length > 0 && L.filter((x) => x.tipo !== 'prova').every((x) => x.ok), atual: a <= h && h <= fimS });
      }
      P.forEach((x, i) => { const de = i ? P[i - 1].d : '', dd = Object.keys(D).filter((k) => k > de && k < x.d).sort(), l = dd.filter((k) => D[k].some((y) => y.tipo === 'leitura' && /^CRON27_/.test(y.m.id))), r = dd.filter((k) => D[k].some((y) => y.tipo !== 'leitura')); x.l0 = l[0]; x.l1 = l[l.length - 1]; x.r0 = r[0]; x.r1 = r[r.length - 1]; x.faltam = GN.entre(h, x.d); });
      v = { P, W, ativo: h <= fim, fim, atual: W.find((w) => w.atual) || W[0], prox: P.find((x) => x.d >= h) || null };
    }
    memo = { v }; memoT = Date.now(); return v;
  };
  GN.provasAtivas = () => { const v = tentar(provas, null); return v && v.ativo ? v : null; };
  /* rótulo da semana nas outras telas: durante as provas, a semana do calendário; fora delas, a da trilha */
  window.rotuloSemana = (n) => { const V = GN.provasAtivas(); if (V) { const d = GN.metas().filter((m) => Number(m.numeroSemana) === Number(n) && /^CRON27_/.test(m.id)).map((m) => GN.dataParte(m, 0)).sort()[0], w = d && V.W.find((x) => x.a <= d && d <= x.b); if (w) return 'Provas, semana ' + w.n; } return 'Semana ' + n; };
  GN.semTopo = () => { const V = GN.provasAtivas(); if (!V) return 'Semana ' + GN.semanaAtual() + ' de 50'; const f = V.prox.faltam; return 'Semana ' + V.atual.n + ' de ' + V.W.length + ' · ' + (f <= 0 ? 'prova hoje' : f === 1 ? 'prova amanhã' : 'prova em ' + f + ' dias'); };

  /* ---------------- tela ---------------- */
  const abre = (x) => { const a = GN.apost().lista.find((y) => GN.sem(y.t) === GN.sem(x.st.nome) && GN.sem(y.m) === GN.sem(x.m.materia)); GN.ir('apostilas', a ? { apo: a.chave } : {}); };
  const feita = async (x) => { await tentar(() => window.alternarConclusaoCelulaCron(x.m.id, x.p, x.m.subtopicos.indexOf(x.st), true)); memo = null; set({}); };
  const vai = (n) => reabre({ semP: n, dica: null });
  const TAG = { revisao: 'Revisão', simulado: 'Simulado', vespera: 'Véspera' };

  function Linha({ x, d, h }) {
    const le = x.tipo === 'leitura', pode = d <= h && !x.ok;
    return html`<div class=${'pv-i' + (x.ok ? ' ok' : '')}><div class="pv-t">${le ? html`<button type="button" class="pv-nm" onClick=${() => abre(x)}>${x.nome}</button>` : html`<b class="pv-nm">${x.nome}</b>`}<small>${le ? x.materia + (x.parte ? ' · dia ' + x.parte : '') : x.nota}</small></div><div class="pv-e">${le && x.q ? html`<span>páginas ${x.de} a ${x.ate}</span>` : ''}${x.ok ? html`<b class="bom">${le ? 'Lida' : 'Feita'}</b>` : pode ? html`<button type="button" class="sec" onClick=${() => feita(x)}>${le ? 'Marcar lida' : 'Marcar feita'}</button>` : ''}</div></div>`;
  }
  function Dia({ x, h }) {
    const tipo = x.prova ? 'prova' : x.it.length ? (x.it.some((y) => y.tipo === 'leitura') ? 'leitura' : x.it[0].tipo) : 'livre', quando = x.d === h ? 'Hoje' : x.d < h && x.it.some((y) => !y.ok && y.tipo === 'leitura') ? 'Atrasada' : '';
    return html`<li class=${'pv-dia ' + tipo + (x.d === h ? ' hj' : '')}><div class="pv-dt"><b>${DIAS[sem(x.d)]}</b><span>${dm(x.d)}</span>${quando ? html`<em class=${quando === 'Hoje' ? '' : 'at'}>${quando}</em>` : ''}</div><div class="pv-cx">${x.prova ? html`<div class="pv-pr"><span class="pv-fl">${ICO.flag()} Dia da prova</span><b>${x.prova.nome}</b><small>${x.prova.nota}</small></div>` : x.it.length ? html`${TAG[tipo] ? html`<span class=${'pv-tag ' + tipo}>${TAG[tipo]}</span>` : ''}${x.it.map((y) => html`<${Linha} x=${y} d=${x.d} h=${h} key=${y.m.id + y.p + y.nome} />`)}` : html`<p class="sub">${x.tri ? 'Tríade: ' + x.tri : x.d < h ? 'Sem leitura' : 'Dia livre, para recuperar atraso'}</p>`}</div></li>`;
  }
  GN.TelaProvas = function () {
    const V = GN.provasAtivas(), h = GN.hoje(), w = V.W.find((x) => x.n === S.semP) || V.atual, at = GN.atrasos(), Mais = GN.Mais;
    const grupos = V.P.map((p) => ({ p, W: V.W.filter((x) => x.alvo === p) })), resumo = (x) => (x.le && x.rev ? x.tops.join(' · ') + ' · depois, revisão' : x.le ? x.tops.join(' · ') : 'Só revisão e simulado');
    const pag = w.dias.reduce((a, x) => a + x.it.reduce((b, y) => b + y.q, 0), 0), lid = w.dias.reduce((a, x) => a + x.it.reduce((b, y) => b + (y.ok ? y.q : 0), 0), 0);
    return html`<div class="pv"><section class="pv-top" aria-label="Provas">${V.P.map((p) => html`<article class=${'pv-p' + (p === V.prox ? ' prox' : '')} key=${p.d}><div class="pv-pn"><h2>${p.nome}</h2><p>${porExtenso(p.d)}</p></div><p class="pv-n">${p.faltam > 0 ? html`<b>${p.faltam}</b> ${p.faltam === 1 ? 'dia' : 'dias'}` : p.faltam === 0 ? html`<b>Hoje</b>` : 'Já realizada'}</p><ol class="pv-f"><li><b>Leitura</b><span>${dm(p.l0)} a ${dm(p.l1)}</span></li><li><b>Só revisão</b><span>${dm(p.r0)} a ${dm(p.r1)}</span></li><li><b>Prova</b><span>${dm(p.d)}</span></li></ol></article>`)}</section>
    <div class="duas-c pv-c"><aside class="cartela pv-l">${grupos.map((g) => html`<section key=${g.p.d}><h2 class="h2">Até a prova: ${g.p.nome}</h2><ul>${g.W.map((x) => html`<li key=${x.n}><button type="button" class=${'pv-s' + (x === w ? ' sel' : '') + (x.ok ? ' ok' : '') + (!x.le ? ' rv' : '')} aria-pressed=${String(x === w)} onClick=${() => vai(x.n)}><span class="pv-sn"><b>Semana ${x.n}</b><small>${dm(x.a)} a ${dm(x.b)}</small></span><span class="pv-sr">${resumo(x)}${x.prova ? html`<strong>${ICO.flag()} Prova no domingo, ${dm(x.prova.d)}</strong>` : ''}</span>${x.atual ? html`<em>agora</em>` : x.ok ? html`<i class="bom">${ICO.check()}</i>` : ''}</button></li>`)}</ul></section>`)}<button type="button" class="lnk pv-g" onClick=${() => reabre({ trilha: true, semana: null })}>Abrir a trilha de 50 semanas (guardada até ${dm(V.fim)})</button></aside>
    <div class="pain pv-d"><div class="lh"><div class="cab"><h1 class="tit">Semana ${w.n}</h1><p class="sub">${dm(w.a)} a ${dm(w.b)}${w.atual ? ' · esta semana' : ''}${pag ? ' · ' + GN.num(lid) + ' de ' + GN.num(pag) + ' páginas lidas' : ''}</p></div><div class="lh-d"><button type="button" class="ico" aria-label="Semana anterior" disabled=${w.n === 1} onClick=${() => vai(w.n - 1)}>${ICO.volta()}</button><button type="button" class="ico" aria-label="Próxima semana" disabled=${w.n === V.W.length} onClick=${() => vai(w.n + 1)}>${ICO.ida()}</button><${Mais} id="prv" itens=${[['Trilha de 50 semanas', () => reabre({ trilha: true, semana: null }), 'guardada até ' + dm(V.fim)], ['Reorganizar o atraso', () => tentar(() => window.fcxReorganizarCronograma()), 'usa os dias livres; a revisão não sai do lugar'], ['Ajustar páginas e metas', () => GN.antigaArea('organizacao'), 'plano, partes e cadência'], ['Ajustar datas', () => tentar(() => window.fcxAbrirDatas())], ['Exportar planilha', () => tentar(() => window.exportarCronograma50SemanasExcel())]]} /></div></div>
    ${w.atual && at ? html`<div class="aviso l1"><p>${GN.pl(at, 'leitura atrasada', 'leituras atrasadas')}. Ao reorganizar, o atraso ocupa os dias livres e a revisão antes da prova não muda.</p><button type="button" class="sec" onClick=${() => { memo = null; tentar(() => window.fcxReorganizarCronograma()); }}>Reorganizar</button></div>` : ''}
    <ul class="pv-ds" key=${w.n}>${w.dias.map((x) => html`<${Dia} x=${x} h=${h} key=${x.d} />`)}</ul>${!w.atual ? html`<button type="button" class="lnk" onClick=${() => vai(null)}>Voltar para esta semana</button>` : ''}</div></div></div>`;
  };
})();
