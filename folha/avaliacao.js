/* =====================================================================
 * FOLHA EM BRANCO · AVALIAÇÃO EXTERNA (13/12/2026)
 * A IA não fica mais dentro da plataforma. Aqui:
 *  1) Exportar para análise por IA: um documento em 3 blocos
 *     (BLOCO 1 materiais de referência · BLOCO 2 Folha em Branco ·
 *      BLOCO 3 instruções de análise) em .txt, .docx ou copiado.
 *  2) Prompt de Análise: modelo permanente e editável (configuracoes,
 *     chave "folha_prompt_analise"), com o prompt original para restaurar.
 *  3) Registro manual do percentual de aproveitamento de cada revisão
 *     (tabela folha_avaliacoes, RLS por usuário; fila no aparelho se a
 *     internet cair).
 *  4) Indicadores, histórico por assunto e gráficos de evolução — SÓ com
 *     as revisões registradas (nada das questões).
 * API: window.FolhaAvaliacao
 * ===================================================================== */
(function () {
  'use strict';
  if (window.FolhaAvaliacao) return;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cli = () => { try { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; } catch (e) { return null; } };
  const $ = (id) => document.getElementById(id);
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const hojeISO = () => iso(DIA_ESTUDO.agora());
  const dataBR = (s) => { const p = String(s || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : ''; };
  const diaMes = (s) => { const p = String(s || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] : ''; };
  const mmss = (s) => { s = Math.max(0, Math.floor(Number(s) || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? h + 'h' + String(m).padStart(2, '0') : m ? m + ' min' : 'menos de 1 min'; };
  const num = (v) => (Math.round(Number(v) * 10) / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const fmtPct = (v) => (v == null || isNaN(v) ? '—' : num(v) + '%');
  const fmtPP = (v) => (v == null || isNaN(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v)) + ' p.p.');
  const ordinal = (n) => (Number(n) || 1) + 'ª';
  const corPct = (v) => (v == null ? '' : v >= 80 ? 'ok' : 'er');
  const novoId = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); }));
  let UID = null;
  async function uid() {
    if (UID) return UID;
    const c = cli(); if (!c) return null;
    try { const r = await c.auth.getSession(); UID = (r && r.data && r.data.session && r.data.session.user && r.data.session.user.id) || null; } catch (e) { UID = null; }
    return UID;
  }

  /* ------------------------------------------------------------------ prompt de análise */
  const PROMPT_PADRAO = [
    'Você é um especialista em aprendizagem, revisão ativa e preparação para concursos públicos.',
    '',
    'Sua tarefa é analisar integralmente a Folha em Branco apresentada, comparando-a com os documentos e materiais de referência fornecidos.',
    '',
    'OBJETIVOS DA ANÁLISE:',
    '1. Identificar os conteúdos que foram corretamente lembrados.',
    '2. Identificar informações esquecidas ou incompletas.',
    '3. Identificar erros conceituais e jurídicos.',
    '4. Identificar confusões entre institutos, conceitos e dispositivos legais.',
    '5. Apontar informações importantes que não foram mencionadas.',
    '6. Identificar eventuais informações incorretas ou desatualizadas.',
    '7. Avaliar a profundidade e a qualidade do conhecimento demonstrado.',
    'Ao final, apresente:',
    '- Uma avaliação geral do desempenho.',
    '- Os principais acertos.',
    '- Os principais erros e lacunas.',
    '- Os pontos que precisam de reforço.',
    '- Uma nota percentual de aproveitamento, de 0% a 100%.',
    'Seja criterioso, técnico e objetivo. Considere os documentos fornecidos como referência para a avaliação.'
  ].join('\n');
  const CHAVE_PROMPT = 'folha_prompt_analise';
  const LS_PROMPT = 'FOLHA_PROMPT_ANALISE';
  let PROMPT = null;
  async function lerPrompt() {
    if (PROMPT != null) return PROMPT;
    try { const l = localStorage.getItem(LS_PROMPT); if (l) PROMPT = l; } catch (e) { /* ignora */ }
    const c = cli();
    if (c) {
      try {
        const { data } = await c.from('configuracoes').select('valor').eq('chave', CHAVE_PROMPT).limit(1);
        const v = data && data[0] && data[0].valor;
        if (v) { PROMPT = v; try { localStorage.setItem(LS_PROMPT, v); } catch (e) { /* ignora */ } }
      } catch (e) { /* fica o do aparelho */ }
    }
    if (!PROMPT) PROMPT = PROMPT_PADRAO;
    return PROMPT;
  }
  async function gravarPrompt(txt) {
    PROMPT = String(txt || '').trim() || PROMPT_PADRAO;
    try { localStorage.setItem(LS_PROMPT, PROMPT); } catch (e) { /* ignora */ }
    const c = cli(); if (!c) return false;
    try {
      await uid();
      const { error } = await c.from('configuracoes').upsert({ user_id: UID, chave: CHAVE_PROMPT, valor: PROMPT, descricao: 'Folha em Branco: prompt de análise usado na exportação para IA' }, { onConflict: 'user_id,chave' });
      return !error;
    } catch (e) { return false; }
  }

  /* ------------------------------------------------------------------ dados: revisões registradas */
  const LS_CACHE = 'FOLHA_AVALIACOES_V1';
  const LS_FILA = 'FOLHA_AVALIACOES_FILA';
  let CACHE = null;
  const lerLS = (k, pad) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? pad : v; } catch (e) { return pad; } };
  const gravarLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignora */ } };
  const ordenar = (l) => l.slice().sort((a, b) => String(a.data_revisao).localeCompare(String(b.data_revisao)) || String(a.criado_em || '').localeCompare(String(b.criado_em || '')));
  async function enviarFila() {
    const fila = lerLS(LS_FILA, {}); const ids = Object.keys(fila); if (!ids.length) return true;
    const c = cli(); if (!c) return false;
    await uid();
    let tudo = true;
    for (const id of ids) {
      const l = Object.assign({}, fila[id]); if (UID) l.user_id = UID;
      try {
        const { error } = await c.from('folha_avaliacoes').upsert(l, { onConflict: 'id' });
        if (error) { tudo = false; console.warn('[Folha] avaliação', error); continue; }
        delete fila[id]; gravarLS(LS_FILA, fila);
      } catch (e) { tudo = false; }
    }
    return tudo;
  }
  async function listar(forcar) {
    if (CACHE && !forcar) return CACHE;
    const c = cli();
    let lista = null;
    if (c) {
      try { await enviarFila(); } catch (e) { /* segue */ }
      try {
        const { data, error } = await c.from('folha_avaliacoes').select('*').order('data_revisao', { ascending: true }).order('criado_em', { ascending: true });
        if (!error && data) lista = data;
      } catch (e) { lista = null; }
    }
    if (!lista) lista = lerLS(LS_CACHE, []);
    /* o que ainda está na fila do aparelho vale por cima do que veio do banco */
    const fila = lerLS(LS_FILA, {});
    const porId = {}; lista.forEach((l) => { porId[l.id] = l; });
    Object.keys(fila).forEach((id) => { porId[id] = Object.assign({}, porId[id] || {}, fila[id]); });
    const tudo = Object.values(porId);
    gravarLS(LS_CACHE, tudo);
    CACHE = ordenar(tudo.filter((l) => !l.excluido));
    return CACHE;
  }
  async function salvar(linha) {
    const l = Object.assign({}, linha);
    if (!l.id) { l.id = novoId(); l.criado_em = new Date().toISOString(); }
    l.atualizado_em = new Date().toISOString();
    const fila = lerLS(LS_FILA, {}); fila[l.id] = Object.assign({}, fila[l.id] || {}, l); gravarLS(LS_FILA, fila);
    const todos = lerLS(LS_CACHE, []); const i = todos.findIndex((x) => x.id === l.id);
    if (i >= 0) todos[i] = Object.assign({}, todos[i], l); else todos.push(l);
    gravarLS(LS_CACHE, todos);
    CACHE = ordenar(todos.filter((x) => !x.excluido));
    const ok = await enviarFila();
    avisarMudanca();
    return { ok, linha: l };
  }
  function avisarMudanca() { try { window.dispatchEvent(new CustomEvent('folha-avaliacoes')); } catch (e) { /* ignora */ } }
  window.addEventListener('online', () => { enviarFila().then((ok) => { if (ok) listar(true).then(avisarMudanca); }); });
  const doTopico = (lista, idTopico) => ordenar((lista || []).filter((l) => l.id_topico === idTopico));
  async function proximoNumero(idTopico) { const l = doTopico(await listar(), idTopico); return l.reduce((m, x) => Math.max(m, Number(x.numero_revisao) || 0), 0) + 1; }

  /* ------------------------------------------------------------------ indicadores (só revisões registradas) */
  function sequencias(dias) {
    const set = new Set(dias);
    const ant = (k) => { const d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() - 1); return iso(d); };
    let atual = 0; let k = hojeISO(); if (!set.has(k)) k = ant(k);
    while (set.has(k)) { atual++; k = ant(k); }
    let recorde = 0, run = 0, prev = null;
    dias.slice().sort().forEach((d) => { run = prev && ant(d) === prev ? run + 1 : 1; recorde = Math.max(recorde, run); prev = d; });
    return { atual, recorde };
  }
  function porTopico(lista) {
    const g = {};
    ordenar(lista || []).forEach((l) => { const k = l.id_topico || ('?' + l.topico); (g[k] = g[k] || { id: l.id_topico, materia: l.materia, topico: l.topico, revs: [] }).revs.push(l); });
    return Object.values(g).map((t) => {
      const v = t.revs.map((r) => Number(r.percentual));
      const ult = t.revs.at(-1);
      return Object.assign(t, {
        total: v.length, media: v.reduce((a, b) => a + b, 0) / v.length, ultimo: v.at(-1), primeiro: v[0], anterior: v.length > 1 ? v.at(-2) : null,
        evolucao: v.length > 1 ? v.at(-1) - v[0] : null, ultimaData: ult.data_revisao, materia: ult.materia || t.materia, topico: ult.topico || t.topico
      });
    });
  }
  function indicadores(lista, umTopico) {
    const l = ordenar(lista || []);
    const dias = Array.from(new Set(l.map((x) => String(x.data_revisao).slice(0, 10))));
    const seq = sequencias(dias);
    const v = l.map((x) => Number(x.percentual));
    let evolucao = null, evolucaoNota = '';
    if (umTopico) { if (v.length > 1) { evolucao = v.at(-1) - v[0]; evolucaoNota = 'em relação à 1ª revisão'; } }
    else {
      const ts = porTopico(l).filter((t) => t.total > 1);
      if (ts.length) { evolucao = ts.reduce((a, t) => a + t.evolucao, 0) / ts.length; evolucaoNota = 'média de ' + ts.length + ' assunto' + (ts.length > 1 ? 's' : '') + ' (última − 1ª)'; }
    }
    return {
      diasRevisados: dias.length, consecutivos: seq.atual, recorde: seq.recorde, total: l.length,
      media: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null,
      ultimo: v.length ? v.at(-1) : null, ultimoItem: l.at(-1) || null,
      evolucao, evolucaoNota
    };
  }
  /* série do gráfico: um ponto por revisão (assunto) ou a média de cada dia (geral) */
  function serieGeral(lista) {
    const dia = {};
    ordenar(lista || []).forEach((l) => { const k = String(l.data_revisao).slice(0, 10); (dia[k] = dia[k] || []).push(Number(l.percentual)); });
    return Object.keys(dia).sort().map((k) => ({ rot: diaMes(k), v: dia[k].reduce((a, b) => a + b, 0) / dia[k].length, dica: dataBR(k) + ' · ' + dia[k].length + ' revis' + (dia[k].length > 1 ? 'ões' : 'ão') }));
  }
  const serieTopico = (revs) => ordenar(revs).map((r) => ({ rot: ordinal(r.numero_revisao), v: Number(r.percentual), dica: ordinal(r.numero_revisao) + ' revisão · ' + dataBR(r.data_revisao) }));

  /* gráfico de linha em SVG (0–100%, linha de 80% tracejada) */
  function grafico(pontos, opts) {
    opts = opts || {};
    css();
    const W = opts.largura || 1000, H = opts.altura || 240, E = 38, D = 14, T = 18, B = 30;
    if (!pontos || !pontos.length) return '<div class="fav-vazio">Ainda não há revisões registradas para desenhar o gráfico.</div>';
    const n = pontos.length;
    const x = (i) => (n === 1 ? (E + (W - D)) / 2 : E + (i * (W - E - D)) / (n - 1));
    const y = (v) => T + ((100 - Math.max(0, Math.min(100, v))) * (H - T - B)) / 100;
    let s = '<svg class="fav-graf" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opts.rotulo || 'Evolução do aproveitamento') + '" preserveAspectRatio="xMidYMid meet">';
    [0, 50, 100].forEach((g) => { s += '<line x1="' + E + '" x2="' + (W - D) + '" y1="' + y(g) + '" y2="' + y(g) + '" stroke="rgba(255,255,255,.08)"/><text x="' + (E - 8) + '" y="' + (y(g) + 4) + '" text-anchor="end" font-size="10.5" fill="#8C93A5">' + g + '%</text>'; });
    s += '<line x1="' + E + '" x2="' + (W - D) + '" y1="' + y(80) + '" y2="' + y(80) + '" stroke="#2E9E62" stroke-dasharray="4 4" opacity=".7"/><text x="' + (E - 8) + '" y="' + (y(80) + 4) + '" text-anchor="end" font-size="10.5" fill="#7FD6A4">80%</text>';
    if (n > 1) s += '<polyline fill="none" stroke="#7FA6FF" stroke-width="2.2" stroke-linejoin="round" points="' + pontos.map((p, i) => x(i).toFixed(1) + ',' + y(p.v).toFixed(1)).join(' ') + '"/>';
    const passo = Math.max(1, Math.ceil(n / 12));
    pontos.forEach((p, i) => {
      const cor = p.v >= 80 ? '#2E9E62' : '#F5222D';
      s += '<g><title>' + esc((p.dica || p.rot) + ': ' + fmtPct(p.v)) + '</title><circle cx="' + x(i).toFixed(1) + '" cy="' + y(p.v).toFixed(1) + '" r="4.5" fill="' + cor + '" stroke="#111624" stroke-width="1.5"/></g>';
      if (n <= 16) s += '<text x="' + x(i).toFixed(1) + '" y="' + (y(p.v) - 9).toFixed(1) + '" text-anchor="middle" font-size="11" font-weight="700" fill="#EEF1F7">' + esc(num(p.v)) + '%</text>';
      if (i % passo === 0 || i === n - 1) s += '<text x="' + x(i).toFixed(1) + '" y="' + (H - 9) + '" text-anchor="middle" font-size="10.5" fill="#8C93A5">' + esc(p.rot) + '</text>';
    });
    return s + '</svg>';
  }
  function htmlKpis(ind, umTopico) {
    css();
    const kp = (eb, val, sub, cls) => '<div class="gc-kp"><span class="gc-eb">' + eb + '</span><b class="' + (cls || '') + '">' + val + '</b><small>' + sub + '</small></div>';
    return '<div class="fav-kps">' +
      kp('Dias revisados', ind.diasRevisados, 'dias com revisão registrada') +
      kp('Dias consecutivos', ind.consecutivos, 'recorde: ' + ind.recorde + ' dia' + (ind.recorde === 1 ? '' : 's'), ind.consecutivos ? 'ok' : '') +
      kp('Total de revisões', ind.total, umTopico ? 'deste assunto' : 'concluídas') +
      kp('Aproveitamento médio', fmtPct(ind.media), 'média das notas', corPct(ind.media)) +
      kp('Último desempenho', fmtPct(ind.ultimo), ind.ultimoItem ? (umTopico ? '' : esc(ind.ultimoItem.topico) + ' · ') + diaMes(ind.ultimoItem.data_revisao) : 'sem revisões', corPct(ind.ultimo)) +
      kp('Evolução', fmtPP(ind.evolucao), ind.evolucao == null ? 'precisa de 2 revisões' + (umTopico ? '' : ' no mesmo assunto') : ind.evolucaoNota, ind.evolucao == null ? '' : ind.evolucao >= 0 ? 'ok' : 'er') +
      '</div>';
  }

  /* ------------------------------------------------------------------ janelas */
  const CSS = `
  .fav-fundo{position:fixed;inset:0;z-index:9300;background:rgba(2,3,7,.72);display:flex;align-items:flex-start;justify-content:center;padding:4vh 16px;overflow:auto;font-family:var(--pl-fonte,'Manrope',Arial,sans-serif);color:#EEF1F7}
  .fav-dlg{width:min(760px,100%);background:#141A29;border:1px solid rgba(255,255,255,.1);border-radius:10px;padding:22px 24px;display:flex;flex-direction:column;gap:14px;box-shadow:0 30px 80px rgba(0,0,0,.6)}
  .fav-dlg *{box-sizing:border-box}
  .fav-dlg h3{margin:0;font-family:var(--pl-titulo,'Chakra Petch',sans-serif);font-weight:600;font-size:21px;color:#fff}
  .fav-dlg .sub{font-size:13px;color:#A3AABB;margin-top:2px}
  .fav-eb{font-family:var(--pl-mono,'JetBrains Mono',monospace);font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;color:#8C93A5}
  .fav-bl{border:1px solid rgba(255,255,255,.08);border-radius:8px;padding:12px 14px;display:flex;flex-direction:column;gap:8px;background:rgba(255,255,255,.02)}
  .fav-bl h4{margin:0;font-size:13.5px;color:#fff;display:flex;align-items:center;gap:8px}
  .fav-bl h4 .n{font-family:var(--pl-mono,monospace);font-size:11px;color:#FF5C63;letter-spacing:.1em}
  .fav-bl small,.fav-msg{font-size:12.5px;color:#A3AABB}
  .fav-lst{margin:0;padding-left:18px;font-size:13px;color:#C9CEDA;max-height:120px;overflow:auto}
  .fav-pre{margin:0;max-height:150px;overflow:auto;white-space:pre-wrap;font-family:var(--pl-mono,monospace);font-size:12px;color:#C9CEDA;background:rgba(0,0,0,.3);border-radius:6px;padding:8px 10px}
  .fav-dlg textarea,.fav-dlg input[type=text],.fav-dlg input[type=number],.fav-dlg input[type=date]{width:100%;background:#05070C;color:#EEF1F7;border:1px solid rgba(255,255,255,.16);border-radius:6px;padding:9px 10px;font:inherit;font-size:14px}
  .fav-dlg textarea{min-height:230px;font-family:Arial,Helvetica,sans-serif;font-size:13.5px;line-height:1.5;resize:vertical}
  .fav-dlg textarea:focus,.fav-dlg input:focus{outline:2px solid #3D7BFF;outline-offset:0;border-color:transparent}
  .fav-dlg label.l{font-size:12.5px;font-weight:700;color:#C9CEDA;display:block;margin-bottom:5px}
  .fav-g{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
  .fav-pe{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;align-items:center}
  .fav-bt{border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.04);color:#EEF1F7;border-radius:7px;padding:9px 14px;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;min-height:40px;display:inline-flex;align-items:center;gap:7px}
  .fav-bt:hover{border-color:rgba(255,255,255,.32)}
  .fav-bt.pri{background:#DC1C28;border-color:#DC1C28;color:#fff}
  .fav-bt.pri:hover{background:#F5222D}
  .fav-bt.az{background:rgba(61,123,255,.18);border-color:rgba(127,166,255,.5)}
  .fav-bt.sm{min-height:32px;padding:6px 10px;font-size:12.5px}
  .fav-bt:disabled{opacity:.5;cursor:wait}
  .fav-x{margin-left:auto;background:none;border:0;color:#8C93A5;font-size:22px;line-height:1;cursor:pointer;padding:4px 8px}
  .fav-ck{display:flex;gap:8px;align-items:flex-start;font-size:13px;color:#C9CEDA;cursor:pointer}
  .fav-ck input{margin-top:3px}
  .fav-tam{font-size:12.5px;padding:8px 10px;border-radius:6px;background:rgba(61,123,255,.1);color:#BFD0FF}
  .fav-tam.alerta{background:rgba(245,34,45,.12);color:#FFB4B7}
  .fav-pct{display:flex;align-items:center;gap:10px}
  .fav-pct input{font-size:28px !important;font-weight:700;text-align:center;font-family:var(--pl-titulo,'Chakra Petch',sans-serif) !important;max-width:140px}
  .fav-pct span{font-size:24px;font-weight:700;color:#8C93A5}
  .fav-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:9400;background:#191F2F;color:#EEF1F7;border:1px solid rgba(255,255,255,.14);border-left:3px solid #3D7BFF;border-radius:8px;padding:11px 16px;font:600 13.5px var(--pl-fonte,'Manrope',Arial,sans-serif);box-shadow:0 12px 40px rgba(0,0,0,.5);max-width:min(560px,92vw)}
  .fav-toast.err{border-left-color:#F5222D}
  .fav-mats{display:flex;flex-direction:column;gap:4px;max-height:260px;overflow:auto}
  .fav-mat{display:flex;gap:10px;align-items:flex-start;padding:8px 10px;border-radius:6px;border:1px solid rgba(255,255,255,.07);cursor:pointer}
  .fav-mat:hover{border-color:rgba(255,255,255,.2)}
  .fav-mat input{margin-top:3px;width:16px;height:16px;flex-shrink:0}
  .fav-mat .nm{min-width:0;display:flex;flex-direction:column;gap:2px}
  .fav-mat b{font-size:13px;color:#EEF1F7;font-weight:600;word-break:break-word}
  .fav-mat small{font-size:11.5px;color:#A3AABB}
  .fav-graf{width:100%;height:auto;display:block}
  .fav-vazio{font-size:13px;color:#8C93A5;padding:14px;border-radius:6px;background:rgba(255,255,255,.03)}
  .fav-kps{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}
  .fav-kps .gc-kp b.ok,.fav-dlg .ok{color:#7FD6A4}
  .fav-kps .gc-kp b.er,.fav-dlg .er{color:#FF5C63}
  @media (max-width:1100px){.fav-kps{grid-template-columns:repeat(3,minmax(0,1fr))}}
  @media (max-width:640px){.fav-g{grid-template-columns:1fr}.fav-kps{grid-template-columns:repeat(2,minmax(0,1fr))}.fav-dlg{padding:16px}}
  `;
  function css() { if (!$('fav-css')) { const st = document.createElement('style'); st.id = 'fav-css'; st.textContent = CSS; document.head.appendChild(st); } }
  function aviso(msg, erro) {
    css();
    const t = document.createElement('div'); t.className = 'fav-toast' + (erro ? ' err' : ''); t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), erro ? 6500 : 4000);
  }
  function janela(html, aoFechar) {
    css();
    const f = document.createElement('div'); f.className = 'fav-fundo';
    f.innerHTML = '<div class="fav-dlg" role="dialog" aria-modal="true">' + html + '</div>';
    document.body.appendChild(f);
    const fechar = () => { if (!f.isConnected) return; f.remove(); window.removeEventListener('keydown', tecla, true); if (aoFechar) aoFechar(); };
    const tecla = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); fechar(); } else if (f.contains(e.target)) e.stopPropagation(); };
    window.addEventListener('keydown', tecla, true);
    f.addEventListener('pointerdown', (e) => { if (e.target === f) fechar(); });
    f.addEventListener('click', (e) => { if (e.target.closest('[data-fav="fechar"]')) fechar(); });
    f.fechar = fechar;
    return f;
  }

  /* ------------------------------------------------------------------ registro manual do percentual */
  async function registrar(ctx) {
    ctx = ctx || {};
    const ed = ctx.edicao || null;
    const idTopico = ed ? ed.id_topico : (ctx.idTopico || '');
    if (!idTopico) { aviso('Abra a folha a partir de um assunto para registrar o aproveitamento.', true); return; }
    const materia = ed ? ed.materia : (ctx.materia || ''), topico = ed ? ed.topico : (ctx.topico || '');
    const n = ed ? ed.numero_revisao : await proximoNumero(idTopico);
    const f = janela(
      '<div style="display:flex;align-items:flex-start;gap:10px"><div><span class="fav-eb">' + (ed ? 'Editar revisão' : 'Registrar aproveitamento') + '</span><h3>' + esc(topico) + '</h3><div class="sub">' + esc(materia) + '</div></div><button type="button" class="fav-x" data-fav="fechar" aria-label="Fechar">×</button></div>' +
      '<p class="fav-msg" style="margin:0">Lance aqui a nota que a IA deu na análise da sua Folha em Branco. Ela entra no histórico do assunto e nos indicadores do Acompanhamento.</p>' +
      '<div><label class="l" for="favPct">Aproveitamento</label><div class="fav-pct"><input type="number" id="favPct" min="0" max="100" step="0.5" inputmode="decimal" placeholder="0" value="' + (ed ? esc(ed.percentual) : '') + '"><span>%</span></div></div>' +
      '<div class="fav-g"><div><label class="l" for="favNum">Revisão</label><input type="number" id="favNum" min="1" step="1" value="' + esc(n) + '"><small class="fav-msg" id="favNumRot">' + ordinal(n) + ' revisão</small></div>' +
      '<div><label class="l" for="favData">Data</label><input type="date" id="favData" value="' + esc(ed ? String(ed.data_revisao).slice(0, 10) : hojeISO()) + '" max="' + hojeISO() + '"></div><div></div></div>' +
      '<div><label class="l" for="favObs">Observação (opcional)</label><input type="text" id="favObs" maxlength="500" placeholder="Ex.: confundi caducidade com encampação" value="' + esc(ed ? ed.observacao : '') + '"></div>' +
      '<p class="fav-msg" id="favMsg" style="margin:0;min-height:1.2em" aria-live="polite"></p>' +
      '<div class="fav-pe">' + (ed ? '<button type="button" class="fav-bt" id="favExcluir" style="margin-right:auto;color:#FFB4B7">Excluir revisão</button>' : '') + '<button type="button" class="fav-bt" data-fav="fechar">Cancelar</button><button type="button" class="fav-bt pri" id="favSalvar">Salvar</button></div>');
    const inp = $('favPct'); setTimeout(() => inp.focus(), 30);
    $('favNum').addEventListener('input', (e) => { $('favNumRot').textContent = ordinal(Math.max(1, parseInt(e.target.value, 10) || 1)) + ' revisão'; });
    const enviar = async () => {
      const v = parseFloat(String(inp.value).replace(',', '.'));
      const msg = $('favMsg');
      if (isNaN(v) || v < 0 || v > 100) { msg.innerHTML = '<span class="er">Digite um percentual entre 0 e 100.</span>'; inp.focus(); return; }
      const d = $('favData').value || hojeISO();
      if (d > hojeISO()) { msg.innerHTML = '<span class="er">A data não pode ser no futuro.</span>'; return; }
      const b = $('favSalvar'); b.disabled = true;
      const linha = Object.assign({}, ed || {}, {
        id_topico: idTopico, materia, topico, painel_id: ed ? (ed.painel_id || '') : (ctx.painelId || ''),
        numero_revisao: Math.max(1, parseInt($('favNum').value, 10) || 1), percentual: Math.round(v * 10) / 10,
        data_revisao: d, observacao: ($('favObs').value || '').trim().slice(0, 500), excluido: false
      });
      const r = await salvar(linha);
      f.fechar();
      aviso(r.ok ? (ed ? 'Revisão atualizada.' : ordinal(linha.numero_revisao) + ' revisão registrada: ' + fmtPct(linha.percentual) + '.') : 'Sem conexão com o banco agora: a nota ficou guardada neste aparelho e será enviada sozinha.', !r.ok);
      if (typeof ctx.aoSalvar === 'function') { try { ctx.aoSalvar(r.linha); } catch (e) { /* ignora */ } }
    };
    $('favSalvar').addEventListener('click', enviar);
    f.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); enviar(); } });
    if (ed) $('favExcluir').addEventListener('click', async () => {
      if (!confirm('Excluir a ' + ordinal(ed.numero_revisao) + ' revisão de ' + dataBR(ed.data_revisao) + ' (' + fmtPct(ed.percentual) + ')? Ela sai do histórico e dos indicadores.')) return;
      const r = await salvar(Object.assign({}, ed, { excluido: true }));
      f.fechar(); aviso(r.ok ? 'Revisão excluída.' : 'Exclusão guardada neste aparelho; será enviada quando a conexão voltar.', !r.ok);
      if (typeof ctx.aoSalvar === 'function') { try { ctx.aoSalvar(null); } catch (e) { /* ignora */ } }
    });
  }

  /* ------------------------------------------------------------------ editor do prompt */
  async function editarPrompt(aoSalvar) {
    const atual = await lerPrompt();
    const f = janela('<div style="display:flex;align-items:flex-start;gap:10px"><div><span class="fav-eb">Folha em Branco</span><h3>Prompt de Análise</h3><div class="sub">Vai no BLOCO 3 de toda exportação. Fica salvo na sua conta até você mudar de novo.</div></div><button type="button" class="fav-x" data-fav="fechar" aria-label="Fechar">×</button></div>' +
      '<textarea id="favPrompt" aria-label="Prompt de análise" spellcheck="true">' + esc(atual) + '</textarea>' +
      '<p class="fav-msg" id="favPMsg" style="margin:0;min-height:1.2em" aria-live="polite"></p>' +
      '<div class="fav-pe"><button type="button" class="fav-bt" id="favRestaurar" style="margin-right:auto">Restaurar o prompt original</button><button type="button" class="fav-bt" data-fav="fechar">Cancelar</button><button type="button" class="fav-bt pri" id="favPSalvar">Salvar prompt</button></div>');
    $('favRestaurar').addEventListener('click', () => { $('favPrompt').value = PROMPT_PADRAO; $('favPMsg').textContent = 'Prompt original de volta no campo. Clique em Salvar para manter.'; });
    $('favPSalvar').addEventListener('click', async () => {
      const ok = await gravarPrompt($('favPrompt').value);
      f.fechar(); aviso(ok ? 'Prompt de análise salvo.' : 'Prompt salvo neste aparelho (o banco não respondeu agora).', !ok);
      if (typeof aoSalvar === 'function') aoSalvar(PROMPT);
    });
  }

  /* ------------------------------------------------------------------ documento de exportação (3 blocos) */
  const TIPO_NOME = { apostila: 'Apostila', original: 'PDF original', bizuario: 'Bizuário', matriz: 'Matriz de questões', tec: 'Caderno TEC', leiseca: 'Lei seca', lei: 'Lei', outro: 'Material' };
  const LINHA = '='.repeat(64);
  function montarSegmentos(o) {
    const s = []; const add = (t, x) => s.push({ t, x: String(x == null ? '' : x) });
    const mats = o.materiais || [];
    add('tit', 'FOLHA EM BRANCO — MATERIAL PARA ANÁLISE POR IA');
    if (o.materia) add('p', 'Matéria: ' + o.materia);
    add('p', 'Assunto: ' + (o.topico || ''));
    add('p', 'Revisão: ' + ordinal(o.revisao || 1) + ' revisão');
    add('p', 'Data: ' + dataBR(o.data || hojeISO()));
    if (o.segundos) add('p', 'Tempo escrevendo de memória: ' + mmss(o.segundos));
    if (o.escopo) add('p', 'Recorte da apostila: páginas ' + o.escopo);
    add('br', '');
    add('p', 'Como ler este material: o BLOCO 1 traz os materiais de referência (a fonte da verdade da avaliação). O BLOCO 2 traz a Folha em Branco, escrita de memória, sem consultar nenhum material. O BLOCO 3 traz as instruções da análise. Não confunda o conteúdo de referência com aquilo que o estudante efetivamente lembrou. As marcas [p. N] indicam a página do documento original.');
    add('br', '');
    add('bloco', 'BLOCO 1 — MATERIAIS DE REFERÊNCIA');
    if (!mats.length) add('p', '(Nenhum material de referência foi incluído nesta exportação.' + (o.nomesAnexos && o.nomesAnexos.length ? ' Os documentos abaixo serão anexados separadamente: ' + o.nomesAnexos.join('; ') + '.' : ' Avalie com base no seu conhecimento técnico e na legislação vigente, deixando claro quando não houver referência.') + ')');
    else {
      add('p', 'Documentos incluídos: ' + mats.length);
      mats.forEach((m, i) => add('p', (i + 1) + '. ' + m.nome + ' (' + (TIPO_NOME[m.tipo] || 'Material') + (m.paginas ? ' · ' + m.paginas + (Number(m.paginas) === 1 ? ' página' : ' páginas') : '') + (m.anexo ? ' · anexado separadamente' : '') + ')'));
      mats.forEach((m, i) => {
        add('br', '');
        add('sub', 'DOCUMENTO ' + (i + 1) + ' DE ' + mats.length + ': ' + m.nome);
        add('pre', m.anexo ? '(Conteúdo não copiado aqui: este documento será anexado separadamente na conversa com a IA.)' : m.texto);
        add('sub', 'FIM DO DOCUMENTO ' + (i + 1));
      });
    }
    add('br', '');
    add('bloco', 'BLOCO 2 — FOLHA EM BRANCO (escrita de memória, sem consulta)');
    add('pre', o.folha || '(a folha está vazia)');
    add('br', '');
    add('bloco', 'BLOCO 3 — INSTRUÇÕES DE ANÁLISE');
    add('pre', o.prompt || PROMPT_PADRAO);
    return s;
  }
  function paraTxt(seg) {
    return seg.map((p) => p.t === 'bloco' ? LINHA + '\n' + p.x + '\n' + LINHA : p.t === 'sub' ? '---------- ' + p.x + ' ----------' : p.t === 'br' ? '' : p.x).join('\n').replace(/\r\n?/g, '\n') + '\n';
  }

  /* .docx feito à mão (zip sem compressão, OOXML mínimo) */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(arqs) {
    const enc = new TextEncoder(); const partes = []; const central = []; let pos = 0;
    const d = new Date(); const hora = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1); const dia = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    arqs.forEach((a) => {
      const nome = enc.encode(a.nome); const dados = typeof a.dados === 'string' ? enc.encode(a.dados) : a.dados; const crc = crc32(dados);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, hora, true); h.setUint16(12, dia, true);
      h.setUint32(14, crc, true); h.setUint32(18, dados.length, true); h.setUint32(22, dados.length, true); h.setUint16(26, nome.length, true); h.setUint16(28, 0, true);
      partes.push(new Uint8Array(h.buffer), nome, dados);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, hora, true); c.setUint16(14, dia, true);
      c.setUint32(16, crc, true); c.setUint32(20, dados.length, true); c.setUint32(24, dados.length, true); c.setUint16(28, nome.length, true); c.setUint16(30, 0, true); c.setUint16(32, 0, true);
      c.setUint16(34, 0, true); c.setUint16(36, 0, true); c.setUint32(38, 0, true); c.setUint32(42, pos, true);
      central.push(new Uint8Array(c.buffer), nome);
      pos += 30 + nome.length + dados.length;
    });
    const tamC = central.reduce((a, b) => a + b.length, 0);
    const f = new DataView(new ArrayBuffer(22));
    f.setUint32(0, 0x06054b50, true); f.setUint16(4, 0, true); f.setUint16(6, 0, true); f.setUint16(8, arqs.length, true); f.setUint16(10, arqs.length, true); f.setUint32(12, tamC, true); f.setUint32(16, pos, true); f.setUint16(20, 0, true);
    return partes.concat(central, [new Uint8Array(f.buffer)]);
  }
  const xmlEsc = (s) => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '').replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '$1').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function paragrafo(texto, f) {
    f = f || {};
    const rpr = '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>' + (f.b ? '<w:b/>' : '') + (f.cor ? '<w:color w:val="' + f.cor + '"/>' : '') + '<w:sz w:val="' + (f.sz || 22) + '"/></w:rPr>';
    const ppr = '<w:pPr><w:spacing w:before="' + (f.antes || 0) + '" w:after="' + (f.depois == null ? 60 : f.depois) + '"/>' + (f.fundo ? '<w:shd w:val="clear" w:color="auto" w:fill="' + f.fundo + '"/>' : '') + '</w:pPr>';
    return '<w:p>' + ppr + (texto ? '<w:r>' + rpr + '<w:t xml:space="preserve">' + xmlEsc(texto) + '</w:t></w:r>' : '') + '</w:p>';
  }
  function paraDocx(seg) {
    let corpo = '';
    seg.forEach((p) => {
      if (p.t === 'tit') corpo += paragrafo(p.x, { b: true, sz: 30, depois: 160 });
      else if (p.t === 'bloco') corpo += paragrafo(p.x, { b: true, sz: 26, cor: 'FFFFFF', fundo: '1B1F2B', antes: 200, depois: 160 });
      else if (p.t === 'sub') corpo += paragrafo(p.x, { b: true, sz: 22, cor: 'B71520', antes: 120, depois: 80 });
      else if (p.t === 'br') corpo += paragrafo('', { depois: 0 });
      else if (p.t === 'pre') String(p.x).replace(/\r\n?/g, '\n').split('\n').forEach((l) => { corpo += paragrafo(l, { depois: 40 }); });
      else corpo += paragrafo(p.x);
    });
    const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + corpo +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>';
    return zip([
      { nome: '[Content_Types].xml', dados: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>' },
      { nome: '_rels/.rels', dados: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
      { nome: 'word/document.xml', dados: doc }
    ]);
  }
  const nomeArquivo = (o, ext) => ('Folha em Branco - ' + (o.topico || 'assunto') + ' - ' + ordinal(o.revisao || 1).replace('ª', 'a') + ' revisao - ' + (o.data || hojeISO())).replace(/[^\p{L}\p{N} ._-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 150) + '.' + ext;
  function baixar(partes, nome, tipo) {
    const url = URL.createObjectURL(new Blob(partes, { type: tipo }));
    const a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  async function copiar(txt) {
    try { await navigator.clipboard.writeText(txt); return true; } catch (e) {
      try { const t = document.createElement('textarea'); t.value = txt; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok; } catch (e2) { return false; }
    }
  }
  const milhar = (n) => Math.round(n).toLocaleString('pt-BR');
  function tamanho(txt) {
    const c = txt.length; const tk = Math.round(c / 3.6);
    const alerta = tk > 100000;
    const msg = milhar(c) + ' caracteres · cerca de ' + milhar(tk) + ' tokens. ' + (tk > 200000
      ? 'Muito grande: várias IAs não aceitam isso de uma vez. Reduza com o recorte de páginas, desmarque materiais em "Materiais" no painel ou marque "Anexar os materiais separadamente".'
      : alerta ? 'Grande para colar: prefira enviar o arquivo .txt ou .docx como anexo, ou anexe os PDFs separadamente.' : 'Cabe bem para colar ou anexar na maioria das IAs.');
    return { alerta: alerta, html: esc(msg) };
  }

  /* ctx: { idTopico, materia, topico, painelId, folha, segundos, escopo, aoExportar,
   *        mat: { listar() → [{nome,tipo,onde,pronto}], marcado(nome), marcar(nome,v), ler(nome,prog) → {nome,tipo,texto,paginas},
   *               adicionar(files), pasta() → {suporta,conectada,autorizada}, liberarPasta(), rotulos:{tipo:nome} } } */
  const ORDEM_TIPOS = ['apostila', 'original', 'bizuario', 'matriz', 'tec', 'leiseca', 'vade', 'outro'];
  async function exportar(ctx) {
    ctx = ctx || {};
    const M = ctx.mat || null;
    const revisao = ctx.idTopico ? await proximoNumero(ctx.idTopico) : 1;
    const prompt0 = await lerPrompt();
    const rot = Object.assign({}, TIPO_NOME, (M && M.rotulos) || {});
    const st = { lidos: {}, fila: Promise.resolve() };   /* lidos[nome] = { estado: 'lendo'|'ok'|'erro', fr, dado, erro } */
    const f = janela(
      '<div style="display:flex;align-items:flex-start;gap:10px"><div><span class="fav-eb">Exportar para análise por IA · ' + ordinal(revisao) + ' revisão</span><h3>' + esc(ctx.topico || '') + '</h3><div class="sub">' + esc(ctx.materia || '') + ' · envie para o ChatGPT, Claude, Gemini ou outra IA</div></div><button type="button" class="fav-x" data-fav="fechar" aria-label="Fechar">×</button></div>' +
      '<div class="fav-bl"><h4><span class="n">BLOCO 1</span>Materiais de referência <small style="font-weight:400;margin-left:4px">marque o que a IA vai usar para corrigir</small></h4>' +
      '<div id="favMats" class="fav-mats"></div>' +
      '<div class="fav-pe" style="justify-content:flex-start"><button type="button" class="fav-bt sm" id="favAddBt">Adicionar arquivo do computador</button><span id="favPastaBox"></span><input type="file" id="favAddArq" multiple accept=".pdf,.csv,.xlsx,.xls,.txt,.md" hidden></div>' +
      (ctx.escopo ? '<small>Recorte da apostila: páginas ' + esc(ctx.escopo) + '</small>' : '') +
      '<label class="fav-ck"><input type="checkbox" id="favAnexar"> <span>Anexar os materiais marcados separadamente (o arquivo leva só os nomes; você envia os PDFs junto na IA). Use quando ficar grande demais.</span></label></div>' +
      '<div class="fav-bl"><h4><span class="n">BLOCO 2</span>Folha em Branco</h4><pre class="fav-pre">' + esc(ctx.folha || '(a folha está vazia)') + '</pre></div>' +
      '<div class="fav-bl"><h4><span class="n">BLOCO 3</span>Instruções de análise <button type="button" class="fav-bt sm" id="favEditarP" style="margin-left:auto">Editar o prompt padrão</button></h4><textarea id="favPromptExp" aria-label="Prompt desta exportação" style="min-height:150px">' + esc(prompt0) + '</textarea><small>Mudanças aqui valem para esta exportação. Para guardar de vez, use "Editar o prompt padrão".</small></div>' +
      '<div class="fav-tam" id="favTam" aria-live="polite">Calculando o tamanho…</div>' +
      '<div class="fav-pe"><button type="button" class="fav-bt" data-fav="fechar" style="margin-right:auto">Fechar</button><button type="button" class="fav-bt az" data-exp="copiar">Copiar tudo</button><button type="button" class="fav-bt" data-exp="txt">Baixar .txt</button><button type="button" class="fav-bt pri" data-exp="docx">Baixar .docx</button></div>' +
      '<p class="fav-msg" style="margin:0">Depois da análise, volte aqui e clique em <b>Registrar %</b> para lançar a nota de aproveitamento.</p>');
    const lista = () => (M ? M.listar() : []).slice().sort((x, y) => (ORDEM_TIPOS.indexOf(x.tipo) + 1 || 99) - (ORDEM_TIPOS.indexOf(y.tipo) + 1 || 99) || x.nome.localeCompare(y.nome));
    const marcados = () => lista().filter((it) => M.marcado(it.nome));
    const kmil = (n) => (n >= 1000 ? Math.round(n / 1000).toLocaleString('pt-BR') + ' mil' : String(n));
    const situacao = (it) => {
      const l = st.lidos[it.nome];
      if (!M.marcado(it.nome)) return '<span style="color:#8C93A5">' + esc(it.onde || '') + '</span>';
      if (!l || l.estado === 'lendo') return '<span style="color:#BFD0FF">lendo…' + (l && l.fr ? ' ' + Math.round(l.fr * 100) + '%' : '') + '</span>';
      if (l.estado === 'ok') return '<span class="ok">✓ pronto · ' + (l.dado.paginas ? l.dado.paginas + (l.dado.paginas === 1 ? ' pág. · ' : ' págs. · ') : '') + kmil(l.dado.texto.length) + ' caracteres</span>';
      return '<span class="er">✗ ' + esc(l.erro) + '</span>';
    };
    function desenharMats() {
      const box = $('favMats'); if (!box) return;
      if (!M) { box.innerHTML = '<small class="er">Os materiais só podem ser escolhidos dentro do painel de um assunto.</small>'; return; }
      const l = lista();
      box.innerHTML = l.length
        ? l.map((it) => '<label class="fav-mat"><input type="checkbox" data-mat="' + esc(it.nome) + '"' + (M.marcado(it.nome) ? ' checked' : '') + '><span class="nm"><b>' + esc(it.nome) + '</b><small>' + esc(rot[it.tipo] || 'Material') + ' · ' + situacao(it) + '</small></span></label>').join('')
        : '<small class="er">Nenhum material encontrado para este assunto. Libere a pasta Dedicação Delta ou adicione os arquivos do computador.</small>';
      const pb = $('favPastaBox'); const ps = M.pasta ? M.pasta() : {};
      if (pb) pb.innerHTML = ps.suporta && !ps.autorizada ? '<button type="button" class="fav-bt sm az" id="favPasta">' + (ps.conectada ? 'Liberar a pasta Dedicação Delta' : 'Conectar a pasta Dedicação Delta') + '</button>' : '';
    }
    const ler = (nome) => {
      if (st.lidos[nome] && st.lidos[nome].estado !== 'erro') return st.fila;
      st.lidos[nome] = { estado: 'lendo', fr: 0 }; desenharMats();
      st.fila = st.fila.then(async () => {
        try {
          const d = await M.ler(nome, (t, fr) => { if (st.lidos[nome]) { st.lidos[nome].fr = fr; desenharMats(); } });
          st.lidos[nome] = { estado: 'ok', dado: d };
        } catch (e) { st.lidos[nome] = { estado: 'erro', erro: (e && e.message) || String(e) }; }
        desenharMats(); medir();
      });
      return st.fila;
    };
    const lerMarcados = () => { if (!M) return Promise.resolve(); marcados().forEach((it) => ler(it.nome)); return st.fila; };
    const documento = () => {
      const anexar = $('favAnexar').checked;
      const ms = M ? marcados() : [];
      const materiais = anexar ? ms.map((it) => ({ nome: it.nome, tipo: it.tipo, anexo: true })) : ms.map((it) => st.lidos[it.nome]).filter((l) => l && l.estado === 'ok').map((l) => l.dado);
      return montarSegmentos({ materia: ctx.materia, topico: ctx.topico, revisao, data: hojeISO(), segundos: ctx.segundos, escopo: ctx.escopo, materiais, nomesAnexos: ms.map((it) => it.nome), folha: ctx.folha, prompt: ($('favPromptExp').value || '').trim() || PROMPT_PADRAO });
    };
    function medir() {
      if (!f.isConnected) return;
      const el = $('favTam');
      const ms = M ? marcados() : [];
      const lendo = ms.filter((it) => !st.lidos[it.nome] || st.lidos[it.nome].estado === 'lendo').length;
      const t = tamanho(paraTxt(documento()));
      el.className = 'fav-tam' + (t.alerta ? ' alerta' : '');
      el.innerHTML = (!ms.length ? '<b>Nenhum material marcado</b>: a IA vai corrigir sem referência. ' : lendo && !$('favAnexar').checked ? 'Ainda lendo ' + lendo + ' material(is)… ' : '') + t.html;
    }
    desenharMats(); lerMarcados(); medir();
    $('favAnexar').addEventListener('change', medir);
    let tm = null; $('favPromptExp').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(medir, 400); });
    $('favEditarP').addEventListener('click', () => editarPrompt((p) => { const t = $('favPromptExp'); if (t) { t.value = p; medir(); } }));
    f.addEventListener('change', async (e) => {
      const ck = e.target.closest('[data-mat]');
      if (ck && M) { M.marcar(ck.dataset.mat, ck.checked); if (ck.checked) ler(ck.dataset.mat); desenharMats(); medir(); return; }
      if (e.target.id === 'favAddArq' && M) {
        const fs = Array.from(e.target.files || []); if (!fs.length) return;
        const bt = $('favAddBt'); bt.disabled = true; bt.textContent = 'Lendo ' + fs.length + ' arquivo(s)…';
        try { await M.adicionar(fs); } catch (er) { aviso('Não consegui ler o arquivo: ' + (er.message || er), true); }
        bt.disabled = false; bt.textContent = 'Adicionar arquivo do computador';
        fs.forEach((fl) => { M.marcar(fl.name, true); delete st.lidos[fl.name]; });
        desenharMats(); lerMarcados(); medir();
      }
    });
    f.addEventListener('click', async (e) => {
      if (e.target.closest('#favAddBt')) { const i = $('favAddArq'); i.value = ''; i.click(); return; }
      if (e.target.closest('#favPasta') && M) {
        try { await M.liberarPasta(); } catch (er) { /* ignora */ }
        Object.keys(st.lidos).forEach((k) => { if (st.lidos[k].estado === 'erro') delete st.lidos[k]; });
        desenharMats(); lerMarcados(); medir(); return;
      }
      const b = e.target.closest('[data-exp]'); if (!b) return;
      const bts = f.querySelectorAll('[data-exp]'); bts.forEach((x) => { x.disabled = true; });
      try {
        if (!$('favAnexar').checked && M) {
          await lerMarcados();
          const falhou = marcados().filter((it) => !st.lidos[it.nome] || st.lidos[it.nome].estado !== 'ok');
          if (falhou.length && !confirm('Não consegui ler: ' + falhou.map((it) => it.nome).join('; ') + '.\n\nExportar sem ' + (falhou.length > 1 ? 'eles' : 'ele') + '? (Cancelar = voltar e adicionar o arquivo ou liberar a pasta)')) return;
          if (!marcados().length && !confirm('Nenhum material marcado: a IA vai corrigir sem referência. Exportar mesmo assim?')) return;
        }
        const seg = documento(); const o = { topico: ctx.topico, revisao, data: hojeISO() };
        if (b.dataset.exp === 'txt') { baixar(['﻿' + paraTxt(seg)], nomeArquivo(o, 'txt'), 'text/plain;charset=utf-8'); aviso('Arquivo .txt baixado.'); }
        else if (b.dataset.exp === 'docx') { baixar(paraDocx(seg), nomeArquivo(o, 'docx'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'); aviso('Arquivo .docx baixado.'); }
        else { const ok = await copiar(paraTxt(seg)); aviso(ok ? 'Conteúdo copiado: cole na IA que preferir.' : 'O navegador não deixou copiar. Use Baixar .txt.', !ok); }
        if (typeof ctx.aoExportar === 'function') { try { ctx.aoExportar(b.dataset.exp); } catch (er) { /* ignora */ } }
      } catch (er) { aviso('Não consegui gerar a exportação: ' + (er.message || er), true); }
      finally { bts.forEach((x) => { x.disabled = false; }); }
    });
  }

  try { if (document.head) css(); } catch (e) { /* ignora */ }
  window.FolhaAvaliacao = {
    listar, salvar, registrar, exportar, editarPrompt, lerPrompt, PROMPT_PADRAO,
    porTopico, indicadores, doTopico, serieGeral, serieTopico, grafico, htmlKpis, proximoNumero,
    fmtPct, fmtPP, ordinal, corPct, dataBR, css,
    _internos: { montarSegmentos, paraTxt, paraDocx, zip, crc32, sequencias, nomeArquivo, tamanho }
  };
})();
