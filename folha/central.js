/* =====================================================================
 * FOLHA EM BRANCO · CENTRAL DO DIA (08/12/2026)
 * Entrada da Folha em Branco: barra lateral (Central do dia, Matéria do dia,
 * Revisões › Pendentes / Concluídos, Acompanhamento, Todos os tópicos),
 * Matéria do dia do cronograma, revisões de hoje e acompanhamento
 * (porcentagens por matéria, últimas 4 semanas, dias seguidos, atrasadas).
 * Cada tópico abre o Painel de Ideias (window.PainelIdeias).
 * A folha em papel antiga continua acessível (window.FolhaBranca.painel).
 * ===================================================================== */
(function () {
  'use strict';
  if (window.FolhaCentral) return;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const cli = () => { try { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; } catch (e) { return null; } };
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const hojeISO = () => iso(new Date());
  const diasAtras = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
  const dataBR = (s) => { const p = String(s || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] : ''; };
  const pct = (v) => (v == null || isNaN(v) ? null : Math.round(Number(v)));
  const corPct = (v) => (v == null ? '' : v >= 80 ? 'ok' : 'er');
  const $ = (id) => document.getElementById(id);

  const ICO = {
    central: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    materia: '<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/><path d="M4 19V5"/>',
    revisoes: '<path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 5v6h-6"/>',
    acomp: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    todos: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    papel: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/>',
    fechar: '<path d="M6 6l12 12M18 6L6 18"/>'
  };
  const ico = (n, s) => '<svg width="' + (s || 18) + '" height="' + (s || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICO[n] + '</svg>';

  const CSS = `
  #gcx{position:fixed;inset:0;z-index:9050;display:flex;font-family:var(--pl-fonte,'Manrope',system-ui,sans-serif);color:#EEF1F7;background:radial-gradient(800px 420px at 90% -10%,rgba(245,34,45,.13),transparent 70%),radial-gradient(700px 420px at 105% 40%,rgba(61,123,255,.12),transparent 70%),#04050A}
  #gcx *{box-sizing:border-box}
  #gcx button{font:inherit;cursor:pointer}
  #gcx .gc-eb{font-family:var(--pl-mono,'JetBrains Mono',monospace);font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;color:#8C93A5}
  #gcx aside{width:248px;flex-shrink:0;padding:20px 14px;border-right:1px solid rgba(255,255,255,.07);background:rgba(6,7,12,.95);display:flex;flex-direction:column;gap:20px;overflow:auto}
  #gcx .gc-marca b{display:block;font-family:var(--pl-titulo,'Chakra Petch',sans-serif);font-weight:600;letter-spacing:.14em;font-size:13px}
  #gcx .gc-marca span{font-size:12px;color:#8C93A5}
  #gcx .gc-nav{display:flex;align-items:center;gap:10px;width:100%;padding:9px 10px;border:0;border-radius:8px;background:none;color:#C9CEDA;font-size:13.5px;font-weight:600;text-align:left;min-height:40px}
  #gcx .gc-nav:hover{background:rgba(255,255,255,.05)}
  #gcx .gc-nav.on{background:linear-gradient(110deg,rgba(245,34,45,.30),rgba(61,123,255,.24));color:#fff;box-shadow:inset 0 0 0 1px rgba(255,255,255,.08)}
  #gcx .gc-nav .ct{margin-left:auto;font-family:var(--pl-mono,monospace);font-size:11px;color:#A3AABB}
  #gcx .gc-sub{display:flex;flex-direction:column;gap:2px;margin:2px 0 4px 28px;padding-left:10px;border-left:1px solid rgba(255,255,255,.1)}
  #gcx .gc-sub .gc-nav{font-size:13px;min-height:34px;padding:7px 10px}
  #gcx .gc-dot{width:7px;height:7px;border-radius:50%;flex-shrink:0}
  #gcx .gc-fila{display:flex;flex-direction:column;gap:6px}
  #gcx .gc-fi{padding:9px 10px;border-radius:8px;border:1px solid rgba(255,255,255,.08);background:none;color:inherit;text-align:left;width:100%}
  #gcx .gc-fi:hover{border-color:rgba(255,255,255,.2)}
  #gcx .gc-fi b{display:block;font-size:13px}
  #gcx .gc-fi span{font-size:11.5px;color:#A3AABB}
  #gcx .gc-fi.atual{border-color:rgba(245,34,45,.5);background:rgba(245,34,45,.08)}
  #gcx main{flex:1;min-width:0;overflow:auto;padding:26px 30px 40px;display:flex;flex-direction:column;gap:18px}
  #gcx h1{margin:4px 0 0;font-family:var(--pl-titulo,'Chakra Petch',sans-serif);font-weight:600;font-size:32px;color:#fff}
  #gcx .gc-cd{border:1px solid rgba(255,255,255,.08);border-radius:6px;padding:18px;display:flex;flex-direction:column;gap:12px;background:linear-gradient(#F5222D,#F5222D) left top/14px 2px no-repeat,linear-gradient(#F5222D,#F5222D) left top/2px 14px no-repeat,linear-gradient(#3D7BFF,#3D7BFF) right bottom/14px 2px no-repeat,linear-gradient(#3D7BFF,#3D7BFF) right bottom/2px 14px no-repeat,rgba(10,12,19,.84)}
  #gcx .gc-hero{background:linear-gradient(135deg,rgba(220,28,40,.22),rgba(9,11,18,.94) 42%,rgba(9,11,18,.94) 62%,rgba(47,95,224,.22));padding:22px}
  #gcx .gc-h2{margin:0;font-family:var(--pl-titulo,'Chakra Petch',sans-serif);font-weight:600;font-size:17px;color:#fff}
  #gcx .gc-g2{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:16px}
  #gcx .gc-rv{display:flex;align-items:center;gap:12px;padding:11px 0;border-top:1px solid rgba(255,255,255,.07)}
  #gcx .gc-rv:first-of-type{border-top:0}
  #gcx .gc-rv .esp{flex:1;min-width:0}
  #gcx .gc-rv b{display:block;font-size:14px}
  #gcx .gc-rv small{font-size:12px;color:#A3AABB}
  #gcx .gc-bt{height:36px;padding:0 14px;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#EEF1F7;font-weight:700;font-size:12.5px;white-space:nowrap}
  #gcx .gc-bt:hover{background:rgba(255,255,255,.1)}
  #gcx .gc-bt.pri{background:#F5222D;border-color:#F5222D;color:#fff}
  #gcx .gc-bt.ver{border-color:rgba(245,34,45,.6)}
  #gcx .gc-seg{display:inline-flex;background:rgba(255,255,255,.05);border-radius:9px;padding:3px;gap:2px}
  #gcx .gc-seg button{border:0;border-radius:7px;background:none;color:#A3AABB;font-weight:600;font-size:12px;padding:6px 10px}
  #gcx .gc-seg button.on{background:#EEF1F7;color:#111;font-weight:700}
  #gcx .gc-bar{height:6px;border-radius:3px;background:rgba(255,255,255,.08);overflow:hidden}
  #gcx .gc-bar i{display:block;height:100%}
  #gcx .gc-kp{padding:12px;border-radius:6px;background:rgba(255,255,255,.035)}
  #gcx .gc-kp b{display:block;font-family:var(--pl-titulo,'Chakra Petch',sans-serif);font-size:28px;font-weight:600}
  #gcx .gc-kp small{font-size:11.5px;color:#A3AABB}
  #gcx .ok{color:#7FD6A4}#gcx .er{color:#FF5C63}
  #gcx .gc-hm{display:grid;grid-template-columns:repeat(7,16px);gap:5px}
  #gcx .gc-hm span{width:16px;height:16px;border-radius:3px;background:#1B1F2B}
  #gcx .gc-tab{width:100%;border-collapse:collapse;font-size:13px}
  #gcx .gc-tab th{text-align:left;font-family:var(--pl-mono,monospace);font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:#8C93A5;font-weight:500;padding:8px;border-bottom:1px solid rgba(255,255,255,.08)}
  #gcx .gc-tab td{padding:9px 8px;border-bottom:1px solid rgba(255,255,255,.06);vertical-align:middle}
  #gcx .gc-vazio{padding:18px;border-radius:8px;background:rgba(255,255,255,.035);color:#A3AABB;font-size:13.5px;line-height:1.5}
  #gcx .gc-busca{width:100%;max-width:420px;height:40px;border-radius:9px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);color:#EEF1F7;padding:0 12px;font-size:14px}
  #gcx .gc-x{border:1px solid rgba(255,255,255,.14);background:none;color:#EEF1F7;width:38px;height:38px;border-radius:9px;display:flex;align-items:center;justify-content:center}
  @media (max-width:900px){#gcx{flex-direction:column}#gcx aside{width:100%;flex-direction:row;flex-wrap:wrap;gap:8px;padding:10px}#gcx .gc-fila,#gcx .gc-marca span{display:none}#gcx .gc-g2{grid-template-columns:1fr}#gcx main{padding:18px}}
  `;

  let RAIZ = null;
  const S = { vista: 'central', seg: 'pend', dados: null, busca: '' };

  function montar() {
    if (!$('gcx-css')) { const st = document.createElement('style'); st.id = 'gcx-css'; st.textContent = CSS; document.head.appendChild(st); }
    if (RAIZ) RAIZ.remove();
    RAIZ = document.createElement('div'); RAIZ.id = 'gcx'; RAIZ.setAttribute('role', 'dialog'); RAIZ.setAttribute('aria-label', 'Folha em Branco');
    RAIZ.innerHTML = '<aside id="gcAside"></aside><main id="gcMain"><p class="gc-eb">Carregando…</p></main>';
    document.body.appendChild(RAIZ);
    RAIZ.addEventListener('click', clique);
    RAIZ.addEventListener('input', (e) => { if (e.target.id === 'gcBusca') { S.busca = e.target.value; const pos = e.target.selectionStart; desenhar(); const b = $('gcBusca'); if (b) { b.focus(); try { b.setSelectionRange(pos, pos); } catch (er) { /* ignora */ } } } });
  }
  function fechar() { if (RAIZ) { RAIZ.remove(); RAIZ = null; } }
  document.addEventListener('keydown', (e) => { if (RAIZ && e.key === 'Escape' && !document.getElementById('pnx')) fechar(); });

  /* ------------------------------------------------------------------ dados */
  async function carregar() {
    const c = cli(); if (!c) throw new Error('Supabase não conectado.');
    const desde = diasAtras(90);
    const [t, r, p, f, cfg] = await Promise.all([
      c.from('topicos').select('id,materia,topico,status,total_banco,aproveitamento').eq('status', 'Ativo'),
      c.from('revisoes').select('id_topico,materia,topico,data_prevista_atual,status,data_conclusao,etapa,total_etapas'),
      c.from('paineis').select('id,id_topico,data_painel,status,cobertura,segundos').eq('excluido', false).gte('data_painel', desde).order('data_painel', { ascending: false }),
      c.from('folhas').select('id_topico,data_folha,percentual,status').eq('excluida', false).gte('data_folha', desde),
      c.from('configuracoes').select('valor').eq('chave', 'GR_TEC_LINKS_JSON').limit(1)
    ]);
    if (t.error) throw t.error;
    const hoje = hojeISO();
    const topicos = (t.data || []).filter((x) => x.materia !== 'Lei Seca').map((x) => ({ id: x.id, materia: x.materia, topico: x.topico, banco: Number(x.total_banco || 0), aprov: x.aproveitamento == null || x.aproveitamento === '' ? null : Number(x.aproveitamento) }));
    const porId = {}; topicos.forEach((x) => { porId[x.id] = x; });
    const paineis = p.data || [];
    const ultPainel = {}; paineis.forEach((x) => { if (x.status === 'corrigido' && !ultPainel[x.id_topico]) ultPainel[x.id_topico] = x; });
    const revs = (r.data || []).filter((x) => x.materia !== 'Lei Seca');
    const pendentes = revs.filter((x) => x.status !== 'Concluída' && x.data_prevista_atual && x.data_prevista_atual <= hoje).sort((a, b) => a.data_prevista_atual.localeCompare(b.data_prevista_atual));
    const proximas = revs.filter((x) => x.status !== 'Concluída' && x.data_prevista_atual > hoje).sort((a, b) => a.data_prevista_atual.localeCompare(b.data_prevista_atual));
    const proxDe = {}; proximas.forEach((x) => { if (!proxDe[x.id_topico]) proxDe[x.id_topico] = x.data_prevista_atual; });
    const concluidas = revs.filter((x) => x.status === 'Concluída' && x.data_conclusao && x.data_conclusao >= diasAtras(30)).sort((a, b) => b.data_conclusao.localeCompare(a.data_conclusao));
    let links = {}; try { links = (JSON.parse((cfg.data && cfg.data[0] && cfg.data[0].valor) || '{}').itens) || {}; } catch (e) { links = {}; }
    /* dia a dia (28 dias): melhor resultado do dia nos painéis e folhas corrigidos */
    const dia = {};
    const marcar = (d, v) => { if (!d) return; d = String(d).slice(0, 10); if (!(d in dia) || (v != null && (dia[d] == null || v > dia[d]))) dia[d] = v; };
    paineis.forEach((x) => { if (x.status === 'corrigido') marcar(x.data_painel, pct(x.cobertura)); else marcar(x.data_painel, dia[x.data_painel] != null ? dia[x.data_painel] : null); });
    (f.data || []).forEach((x) => marcar(x.data_folha, x.status === 'corrigida' ? pct(x.percentual) : null));
    concluidas.forEach((x) => marcar(x.data_conclusao, null));
    let seq = 0; for (let i = (hoje in dia ? 0 : 1); i < 120; i++) { if (diasAtras(i) in dia) seq++; else break; }
    const plano = lerPlano(topicos);
    S.dados = { hoje, topicos, porId, paineis, ultPainel, pendentes, proximas, proxDe, concluidas, links, dia, seq, plano, atrasadas: pendentes.filter((x) => x.data_prevista_atual < hoje).length };
  }
  function topicoPeloNome(nome, materia, topicos) {
    const n = norm(nome); if (!n) return null;
    const mesmos = topicos.filter((t) => !materia || norm(t.materia) === norm(materia));
    return mesmos.find((t) => norm(t.topico) === n) || mesmos.find((t) => n.includes(norm(t.topico)) || norm(t.topico).includes(n)) || topicos.find((t) => norm(t.topico) === n) || null;
  }
  function lerPlano(topicos) {
    let pl = null; try { pl = typeof window.fcxPlanoDeHoje === 'function' ? window.fcxPlanoDeHoje() : null; } catch (e) { pl = null; }
    if (!pl) return { itens: [], pend: [] };
    const exig = window.fcxCelulaExigida;
    const itens = [];
    const add = (m, p, feitoForcado) => (m.subtopicos || []).forEach((st, i) => {
      try { if (typeof exig === 'function' && !exig(st, m.totalPartes, p)) return; } catch (e) { /* ignora */ }
      if (itens.some((x) => x.mid === m.id && x.p === p && x.i === i)) return;
      const nome = String(st.nome || '').replace(/\s+/g, ' ').trim();
      itens.push({ mid: m.id, p, i, materia: m.materia || '', nome, partes: m.totalPartes || 1, feito: feitoForcado || !!(st.partesStatus && st.partesStatus[p] && st.partesStatus[p].concluida), top: topicoPeloNome(nome, m.materia, topicos) || topicoPeloNome(nome, '', topicos) });
    });
    (pl.hojeLista || []).forEach(({ m, p }) => add(m, p, false));
    (pl.previstasHojeConcluidas || []).forEach(({ m, p }) => add(m, p, true));
    const pend = (pl.pendencias || []).map((x) => ({ materia: x.m.materia, nome: String(x.st.nome || ''), desde: x.desde, p: x.p, partes: x.m.totalPartes || 1 }));
    return { itens, pend };
  }

  /* ------------------------------------------------------------------ desenho */
  function desenharLateral() {
    const d = S.dados; const a = $('gcAside'); if (!a) return;
    const nM = d ? d.plano.itens.length : 0, nP = d ? d.pendentes.length : 0;
    const nC = d ? d.concluidas.filter((x) => x.data_conclusao === d.hoje).length + d.paineis.filter((x) => x.status === 'corrigido' && x.data_painel === d.hoje).length : 0;
    const nav = (v, n, txt, ct) => '<button type="button" class="gc-nav' + (S.vista === v ? ' on' : '') + '" data-gc="vista" data-v="' + v + '">' + ico(n) + txt + (ct != null ? '<span class="ct">' + ct + '</span>' : '') + '</button>';
    let fila = '';
    if (d) {
      const itens = d.plano.itens.filter((x) => !x.feito).slice(0, 2).map((x) => '<button type="button" class="gc-fi" data-gc="abrir" data-id="' + esc(x.top ? x.top.id : '') + '" data-nome="' + esc(x.nome) + '" data-mat="' + esc(x.materia) + '"><b>' + esc(x.nome) + '</b><span>Matéria do dia · parte ' + (x.p + 1) + ' de ' + x.partes + '</span></button>');
      d.pendentes.slice(0, 4).forEach((x, i) => itens.push('<button type="button" class="gc-fi' + (i === 0 ? ' atual' : '') + '" data-gc="abrir" data-id="' + esc(x.id_topico) + '"><b>' + esc(x.topico) + '</b><span>' + esc(x.materia) + ' · revisão' + (x.data_prevista_atual < d.hoje ? ' atrasada' : '') + '</span></button>'));
      fila = itens.length ? '<div class="gc-fila"><span class="gc-eb" style="padding:0 10px">Fila de hoje</span>' + itens.join('') + '</div>' : '';
    }
    a.innerHTML = '<div class="gc-marca" style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;padding:0 4px 0 6px"><div><b>GESTOR DE ESTUDO</b><span>Folha em Branco</span></div><button type="button" class="gc-x" data-gc="fechar" aria-label="Fechar a Folha em Branco">' + ico('fechar', 16) + '</button></div>' +
      '<nav style="display:flex;flex-direction:column;gap:4px" aria-label="Seções"><span class="gc-eb" style="padding:0 10px 6px">Estudo</span>' +
      nav('central', 'central', 'Central do dia') + nav('materia', 'materia', 'Matéria do dia', nM) + nav('pendentes', 'revisoes', 'Revisões', nP) +
      '<div class="gc-sub"><button type="button" class="gc-nav' + (S.vista === 'pendentes' ? ' on' : '') + '" data-gc="vista" data-v="pendentes"><span class="gc-dot" style="background:#F5222D"></span>Pendentes<span class="ct">' + nP + '</span></button>' +
      '<button type="button" class="gc-nav' + (S.vista === 'concluidos' ? ' on' : '') + '" data-gc="vista" data-v="concluidos"><span class="gc-dot" style="background:#3D7BFF"></span>Concluídos<span class="ct">' + nC + '</span></button></div>' +
      nav('acompanhamento', 'acomp', 'Acompanhamento') + nav('todos', 'todos', 'Todos os tópicos') + '</nav>' + fila +
      '<div style="margin-top:auto;display:flex;flex-direction:column;gap:4px"><button type="button" class="gc-nav" data-gc="papel">' + ico('papel') + 'Folha em papel (antiga)</button></div>';
  }
  function barra(v) { const n = v == null ? 0 : Math.max(0, Math.min(100, v)); return '<div class="gc-bar"><i style="width:' + n + '%;background:' + (v == null ? 'transparent' : v >= 80 ? '#2E9E62' : '#F5222D') + '"></i></div>'; }
  function linhaRev(x, comBotao) {
    const d = S.dados; const up = d.ultPainel[x.id_topico];
    const atr = x.data_prevista_atual < d.hoje;
    return '<div class="gc-rv"><div class="esp"><b>' + esc(x.topico) + '</b><small>' + esc(x.materia) + ' · revisão ' + (x.etapa || 1) + ' de ' + (x.total_etapas || 5) + (atr ? ' · <span class="er">atrasada desde ' + dataBR(x.data_prevista_atual) + '</span>' : ' · hoje') + (up ? ' · último painel <span class="' + corPct(pct(up.cobertura)) + '">' + pct(up.cobertura) + '%</span>' : '') + '</small></div>' +
      (comBotao !== false ? '<button type="button" class="gc-bt' + (atr ? ' ver' : '') + '" data-gc="abrir" data-id="' + esc(x.id_topico) + '">Abrir painel</button>' : '') + '</div>';
  }
  function heroMateria() {
    const d = S.dados; const its = d.plano.itens;
    if (!its.length) return '<section class="gc-cd gc-hero"><span class="gc-eb" style="color:#FF5C63">Matéria do dia</span><div class="gc-vazio" style="background:none;padding:0">Nada novo programado no cronograma para hoje.' + (d.plano.pend.length ? ' Há ' + d.plano.pend.length + ' leitura(s) pendente(s) de dias anteriores.' : '') + '</div></section>';
    const x = its.find((i) => !i.feito) || its[0];
    const feitos = its.filter((i) => i.feito).length;
    const prog = Math.round(((x.p + (x.feito ? 1 : 0)) / Math.max(1, x.partes)) * 100);
    return '<section class="gc-cd gc-hero"><span class="gc-eb" style="color:#FF5C63">Matéria do dia</span>' +
      '<div><div style="font-family:var(--pl-titulo,\'Chakra Petch\',sans-serif);font-weight:600;font-size:28px;color:#fff;line-height:1.1">' + esc(x.nome) + '</div><div style="font-size:13.5px;color:#A3AABB;margin-top:4px">' + esc(x.materia) + '</div></div>' +
      '<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px"><div><span class="gc-eb">Leitura</span><div style="font-size:18px;font-weight:700;margin-top:4px">parte ' + (x.p + 1) + ' de ' + x.partes + '</div></div><div><span class="gc-eb">Assuntos hoje</span><div style="font-size:18px;font-weight:700;margin-top:4px">' + feitos + ' de ' + its.length + '</div></div><div><span class="gc-eb">Situação</span><div style="font-size:18px;font-weight:700;margin-top:4px">' + (x.feito ? 'lido' : 'a ler') + '</div></div></div>' +
      '<div class="gc-bar"><i style="width:' + prog + '%;background:linear-gradient(90deg,#F5222D,#3D7BFF)"></i></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="gc-bt pri" data-gc="cronograma">Ir para o cronograma</button>' + (x.top ? '<button type="button" class="gc-bt" data-gc="abrir" data-id="' + esc(x.top.id) + '">Painel do terço anterior</button>' : '') + '</div></section>';
  }
  function cardRevisoes() {
    const d = S.dados;
    const concl = concluidosHoje();
    const corpo = S.seg === 'pend'
      ? (d.pendentes.length ? d.pendentes.slice(0, 6).map((x) => linhaRev(x)).join('') + (d.pendentes.length > 6 ? '<button type="button" class="gc-bt" data-gc="vista" data-v="pendentes">Ver todas (' + d.pendentes.length + ')</button>' : '') : '<div class="gc-vazio">Nenhuma revisão pendente para hoje.</div>')
      : (concl.length ? concl.map((x) => '<div class="gc-rv"><div class="esp"><b>' + esc(x.topico) + '</b><small>' + esc(x.materia) + (x.pct != null ? ' · lembrou <span class="' + corPct(x.pct) + '">' + x.pct + '%</span>' : ' · revisão concluída') + '</small></div><button type="button" class="gc-bt" data-gc="abrir" data-id="' + esc(x.id) + '">Ver painel</button></div>').join('') : '<div class="gc-vazio">Nada concluído hoje ainda.</div>');
    return '<section class="gc-cd"><div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><h2 class="gc-h2">Revisões de hoje</h2><div class="gc-seg" role="tablist"><button type="button" role="tab" class="' + (S.seg === 'pend' ? 'on' : '') + '" data-gc="seg" data-v="pend">Pendentes ' + d.pendentes.length + '</button><button type="button" role="tab" class="' + (S.seg === 'conc' ? 'on' : '') + '" data-gc="seg" data-v="conc">Concluídos ' + concl.length + '</button></div></div>' + corpo +
      '<div style="font-size:12px;color:#8C93A5;padding-top:6px;border-top:1px solid rgba(255,255,255,.07)">Depois do painel: bateria no TEC dos mesmos tópicos.</div></section>';
  }
  function concluidosHoje() {
    const d = S.dados; const out = []; const visto = {};
    d.paineis.filter((x) => x.status === 'corrigido' && x.data_painel === d.hoje).forEach((x) => { if (visto[x.id_topico]) return; visto[x.id_topico] = 1; const t = d.porId[x.id_topico] || {}; out.push({ id: x.id_topico, topico: t.topico || x.id_topico, materia: t.materia || '', pct: pct(x.cobertura) }); });
    d.concluidas.filter((x) => x.data_conclusao === d.hoje).forEach((x) => { if (visto[x.id_topico]) return; visto[x.id_topico] = 1; out.push({ id: x.id_topico, topico: x.topico, materia: x.materia, pct: null }); });
    return out;
  }
  function porMateria() {
    const d = S.dados; const m = {};
    d.topicos.forEach((t) => { if (t.aprov == null || !t.banco) return; const k = t.materia; if (!m[k]) m[k] = { soma: 0, peso: 0, n: 0 }; m[k].soma += t.aprov * t.banco; m[k].peso += t.banco; m[k].n++; });
    return Object.keys(m).map((k) => ({ materia: k, pct: Math.round(m[k].soma / m[k].peso), n: m[k].n })).sort((a, b) => a.pct - b.pct);
  }
  function heatmap() {
    const d = S.dados; let h = '';
    const ini = new Date(); ini.setDate(ini.getDate() - 27);
    for (let i = 0; i < 28; i++) {
      const dd = new Date(ini); dd.setDate(ini.getDate() + i); const k = iso(dd);
      const tem = k in d.dia; const v = d.dia[k];
      const cor = !tem ? '#1B1F2B' : v == null ? '#3A4257' : v >= 80 ? '#2E9E62' : '#DC1C28';
      h += '<span title="' + dataBR(k) + (tem ? (v != null ? ' · ' + v + '%' : ' · estudou') : ' · sem revisão') + '" style="background:' + cor + (k === d.hoje ? ';box-shadow:0 0 0 2px #0C0F17,0 0 0 3.5px #FF5C63' : '') + '"></span>';
    }
    return h;
  }
  function cardAcompanhamento(completo) {
    const d = S.dados;
    const com = d.topicos.filter((t) => t.aprov != null && t.banco > 0);
    const emDia = com.filter((t) => t.aprov >= 80).length, atencao = com.length - emDia;
    const nPain = d.paineis.filter((x) => x.status === 'corrigido').length;
    const mats = porMateria();
    let h = '<section class="gc-cd"><div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><h2 class="gc-h2">Acompanhamento</h2><span style="font-size:12px;color:#8C93A5">acertos nas questões · verde: 80% ou mais · vermelho: abaixo de 80%</span></div>' +
      '<div style="display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:22px"><div style="display:flex;flex-direction:column;gap:14px">' +
      '<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px"><div class="gc-kp"><span class="gc-eb">Em dia</span><b class="ok">' + emDia + '</b><small>tópicos com 80%+</small></div><div class="gc-kp"><span class="gc-eb">Atenção</span><b class="er">' + atencao + '</b><small>abaixo de 80%</small></div><div class="gc-kp"><span class="gc-eb">Painéis</span><b>' + nPain + '</b><small>corrigidos em 90 dias</small></div></div>' +
      '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:24px;row-gap:10px">' +
      (mats.length ? mats.map((m) => '<div style="display:flex;flex-direction:column;gap:5px"><div style="display:flex;justify-content:space-between;gap:8px;font-size:13px"><span>' + esc(m.materia) + '</span><b class="' + corPct(m.pct) + '">' + m.pct + '%</b></div>' + barra(m.pct) + '</div>').join('') : '<div class="gc-vazio">Sem questões registradas ainda.</div>') +
      '</div></div><div style="display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:6px;background:rgba(255,255,255,.035)"><span class="gc-eb">Últimas 4 semanas</span><div class="gc-hm" role="img" aria-label="Dias com revisão nas últimas 4 semanas">' + heatmap() + '</div>' +
      '<span style="font-size:12.5px;color:#C9CEDA"><b class="ok">' + d.seq + '</b> dia' + (d.seq === 1 ? '' : 's') + ' seguido' + (d.seq === 1 ? '' : 's') + ' · <b class="' + (d.atrasadas ? 'er' : 'ok') + '">' + d.atrasadas + '</b> revis' + (d.atrasadas === 1 ? 'ão atrasada' : 'ões atrasadas') + '</span><small style="color:#8C93A5;font-size:11px">verde: painel com 80%+ · vermelho: abaixo · cinza: estudou sem nota</small></div></div>';
    if (completo) {
      const lista = com.slice().sort((a, b) => a.aprov - b.aprov);
      h += '<div style="overflow-x:auto"><table class="gc-tab"><thead><tr><th>Tópico</th><th>Questões</th><th>Último painel</th><th>Próxima revisão</th><th></th></tr></thead><tbody>' +
        lista.map((t) => { const up = d.ultPainel[t.id]; return '<tr><td><b style="font-size:13.5px">' + esc(t.topico) + '</b><div style="font-size:11.5px;color:#A3AABB">' + esc(t.materia) + ' · ' + t.banco + ' no banco</div></td><td class="' + corPct(Math.round(t.aprov)) + '" style="font-weight:700">' + Math.round(t.aprov) + '%</td><td>' + (up ? '<span class="' + corPct(pct(up.cobertura)) + '" style="font-weight:700">' + pct(up.cobertura) + '%</span> <small style="color:#8C93A5">' + dataBR(up.data_painel) + '</small>' : '<small style="color:#8C93A5">nenhum</small>') + '</td><td>' + (d.proxDe[t.id] ? dataBR(d.proxDe[t.id]) : '<small style="color:#8C93A5">—</small>') + '</td><td><button type="button" class="gc-bt" data-gc="abrir" data-id="' + esc(t.id) + '">Painel</button></td></tr>'; }).join('') + '</tbody></table></div>';
    }
    return h + '</section>';
  }
  function cabecalho(eyebrow, titulo, extra) {
    return '<div style="display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap"><div><span class="gc-eb">' + esc(eyebrow) + '</span><h1>' + esc(titulo) + '</h1></div>' + (extra || '') + '</div>';
  }
  function desenhar() {
    desenharLateral();
    const m = $('gcMain'); if (!m) return;
    const d = S.dados;
    if (!d) { m.innerHTML = '<p class="gc-eb">Carregando…</p>'; return; }
    const dataTxt = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
    const resumo = '<div style="display:flex;gap:16px;font-size:12.5px;color:#A3AABB"><span><b class="ok">' + d.seq + '</b> dias seguidos</span><span><b class="' + (d.atrasadas ? 'er' : 'ok') + '">' + d.atrasadas + '</b> revisões atrasadas</span></div>';
    let h = '';
    if (S.vista === 'central') {
      h = cabecalho(dataTxt, 'Central do dia', resumo) + '<div class="gc-g2">' + heroMateria() + cardRevisoes() + '</div>' + cardAcompanhamento(false);
    } else if (S.vista === 'materia') {
      const its = d.plano.itens;
      h = cabecalho('Cronograma', 'Matéria do dia') + '<section class="gc-cd">' + (its.length ? its.map((x) => '<div class="gc-rv"><div class="esp"><b' + (x.feito ? ' style="text-decoration:line-through;color:#8C93A5"' : '') + '>' + esc(x.nome) + '</b><small>' + esc(x.materia) + ' · parte ' + (x.p + 1) + ' de ' + x.partes + (x.feito ? ' · lido' : '') + '</small></div>' + (x.top ? '<button type="button" class="gc-bt" data-gc="abrir" data-id="' + esc(x.top.id) + '">Painel</button>' : '') + '</div>').join('') : '<div class="gc-vazio">Nada novo programado para hoje.</div>') + '</section>' +
        (d.plano.pend.length ? '<section class="gc-cd"><h2 class="gc-h2">Leituras pendentes de dias anteriores</h2>' + d.plano.pend.slice(0, 20).map((x) => '<div class="gc-rv"><div class="esp"><b>' + esc(x.nome) + '</b><small>' + esc(x.materia) + ' · parte ' + (x.p + 1) + ' de ' + x.partes + ' · desde ' + dataBR(x.desde) + '</small></div></div>').join('') + '</section>' : '') +
        '<div><button type="button" class="gc-bt pri" data-gc="cronograma">Ir para o cronograma</button></div>';
    } else if (S.vista === 'pendentes') {
      h = cabecalho('Revisões', 'Pendentes', resumo) + '<section class="gc-cd">' + (d.pendentes.length ? d.pendentes.map((x) => linhaRev(x)).join('') : '<div class="gc-vazio">Nenhuma revisão pendente.</div>') + '</section>' +
        (d.proximas.length ? '<section class="gc-cd"><h2 class="gc-h2">Próximos 7 dias</h2>' + d.proximas.filter((x) => x.data_prevista_atual <= (() => { const t = new Date(); t.setDate(t.getDate() + 7); return iso(t); })()).map((x) => '<div class="gc-rv"><div class="esp"><b>' + esc(x.topico) + '</b><small>' + esc(x.materia) + ' · ' + dataBR(x.data_prevista_atual) + '</small></div><button type="button" class="gc-bt" data-gc="abrir" data-id="' + esc(x.id_topico) + '">Painel</button></div>').join('') + '</section>' : '');
    } else if (S.vista === 'concluidos') {
      const itens = [];
      d.paineis.filter((x) => x.status === 'corrigido').forEach((x) => { const t = d.porId[x.id_topico] || {}; itens.push({ data: x.data_painel, id: x.id_topico, topico: t.topico || x.id_topico, materia: t.materia || '', txt: 'painel · lembrou <span class="' + corPct(pct(x.cobertura)) + '">' + pct(x.cobertura) + '%</span>' }); });
      d.concluidas.forEach((x) => itens.push({ data: x.data_conclusao, id: x.id_topico, topico: x.topico, materia: x.materia, txt: 'revisão ' + (x.etapa || 1) + ' concluída' }));
      itens.sort((a, b) => String(b.data).localeCompare(String(a.data)));
      h = cabecalho('Revisões', 'Concluídos', '<span style="font-size:12.5px;color:#A3AABB">últimos 30 a 90 dias</span>') + '<section class="gc-cd">' + (itens.length ? itens.slice(0, 60).map((x) => '<div class="gc-rv"><div class="esp"><b>' + esc(x.topico) + '</b><small>' + dataBR(x.data) + ' · ' + esc(x.materia) + ' · ' + x.txt + '</small></div><button type="button" class="gc-bt" data-gc="abrir" data-id="' + esc(x.id) + '">Ver painel</button></div>').join('') : '<div class="gc-vazio">Nada concluído ainda.</div>') + '</section>';
    } else if (S.vista === 'acompanhamento') {
      h = cabecalho('Visão geral', 'Acompanhamento', resumo) + cardAcompanhamento(true);
    } else if (S.vista === 'todos') {
      const b = norm(S.busca);
      const lista = d.topicos.filter((t) => !b || norm(t.topico + ' ' + t.materia).includes(b)).sort((a, x) => x.banco - a.banco);
      h = cabecalho('Todos os tópicos', 'Abrir um painel') + '<input type="search" id="gcBusca" class="gc-busca" placeholder="Buscar tópico ou matéria" value="' + esc(S.busca) + '" aria-label="Buscar tópico">' +
        '<section class="gc-cd">' + (lista.length ? lista.map((t) => '<div class="gc-rv"><div class="esp"><b>' + esc(t.topico) + '</b><small>' + esc(t.materia) + ' · ' + t.banco + ' questões' + (t.aprov != null && t.banco ? ' · <span class="' + corPct(Math.round(t.aprov)) + '">' + Math.round(t.aprov) + '%</span>' : '') + '</small></div><button type="button" class="gc-bt" data-gc="abrir" data-id="' + esc(t.id) + '">Painel</button></div>').join('') : '<div class="gc-vazio">Nenhum tópico encontrado.</div>') + '</section>';
    }
    m.innerHTML = h;
  }

  /* ------------------------------------------------------------------ ações */
  function abrirPainel(id, nome, materia) {
    const d = S.dados || {};
    let t = id && d.porId ? d.porId[id] : null;
    if (!t && nome) t = topicoPeloNome(nome, materia, d.topicos || []);
    if (!t) { alert('Não achei este tópico na lista de tópicos ativos do Gestor.'); return; }
    if (!window.PainelIdeias) { alert('O painel ainda está carregando. Tente de novo em instantes.'); return; }
    window.PainelIdeias.abrir({ idTopico: t.id, materia: t.materia, topico: t.topico, linkTec: (d.links && d.links[t.id] && d.links[t.id].url) || '', aoFechar: recarregar });
  }
  function clique(e) {
    const b = e.target.closest('[data-gc]'); if (!b) return;
    const a = b.dataset.gc;
    if (a === 'fechar') fechar();
    else if (a === 'vista') { S.vista = b.dataset.v; desenhar(); }
    else if (a === 'seg') { S.seg = b.dataset.v; desenhar(); }
    else if (a === 'abrir') abrirPainel(b.dataset.id, b.dataset.nome, b.dataset.mat);
    else if (a === 'papel') { fechar(); if (window.FolhaBranca) window.FolhaBranca.painel(); }
    else if (a === 'cronograma') { fechar(); try { if (typeof window.lumenIrArea === 'function') window.lumenIrArea('organizacao'); } catch (er) { /* ignora */ } }
  }
  async function recarregar() {
    if (!RAIZ) return;
    try { await carregar(); } catch (e) { /* mantém o que tinha */ }
    desenhar();
  }
  async function abrir(vista) {
    if (vista) S.vista = vista;
    montar(); desenhar();
    try { await carregar(); desenhar(); }
    catch (e) { const m = $('gcMain'); if (m) m.innerHTML = '<div class="gc-vazio">Não consegui carregar os dados: ' + esc(e.message || e) + '</div>'; }
  }

  window.FolhaCentral = { abrir, fechar, recarregar, _estado: () => S };
})();
