/* =====================================================================
 * FOLHA EM BRANCO · CENTRAL DO DIA (08/12/2026 · lógica revista)
 * Hierarquia: 1) Questões (fonte única de tópicos, revisões e percentuais)
 *             2) Folha em Branco (executa as revisões teóricas e mostra lacunas)
 *             3) Exportação para IA externa + nota lançada à mão (13/12/2026)
 *             4) Acompanhamento: SÓ as notas das Folhas em Branco (folha_avaliacoes)
 * - Revisões do dia = as revisões programadas para hoje na parte de Questões
 *   (ESTADO.painel.atividadesHoje); atrasadas são reorganizadas lá.
 * - Leitura do dia = meta do cronograma; a folha da Parte N é feita no dia
 *   seguinte, antes da leitura nova. Lei seca não gera painel.
 * - (13/12/2026) O acompanhamento da Folha em Branco é independente das
 *   questões: dias revisados, sequência, total, média, último e evolução
 *   vêm das notas registradas depois da análise na IA externa.
 * - Revisão livre: qualquer tópico, sem mexer no cronograma.
 * ===================================================================== */
(function () {
  'use strict';
  if (window.FolhaCentral) return;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const cli = () => { try { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; } catch (e) { return null; } };
  const est = () => { try { return typeof ESTADO !== 'undefined' ? ESTADO : null; } catch (e) { return null; } };
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const hojeISO = () => iso(DIA_ESTUDO.agora());
  const diasAtras = (n) => { const d = DIA_ESTUDO.agora(); d.setDate(d.getDate() - n); return iso(d); };
  const dataBR = (s) => { const p = String(s || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] : ''; };
  const corPct = (v) => (v == null ? '' : v >= 80 ? 'ok' : 'er');
  const leiSeca = (m) => norm(m) === 'lei seca';
  const $ = (id) => document.getElementById(id);
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

  const ICO = {
    central: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    materia: '<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/><path d="M4 19V5"/>',
    revisoes: '<path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 5v6h-6"/>',
    acomp: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    livre: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    papel: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/>',
    fechar: '<path d="M6 6l12 12M18 6L6 18"/>',
    prompt: '<path d="M4 5h16v11H8l-4 4z"/><path d="M8 9h8M8 12h5"/>',
    atualizar: '<path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 5v6h-6"/>'
  };
  const ico = (n, s) => '<svg width="' + (s || 18) + '" height="' + (s || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICO[n] + '</svg>';

  const CSS = `
  #gcx{position:fixed;inset:0;z-index:9050;display:flex;font-family:var(--pl-fonte,'Manrope',system-ui,sans-serif);color:#EEF1F7;background:radial-gradient(800px 420px at 90% -10%,rgba(245,34,45,.13),transparent 70%),radial-gradient(700px 420px at 105% 40%,rgba(61,123,255,.12),transparent 70%),#0B0F1A}
  #gcx *{box-sizing:border-box}
  #gcx button{font:inherit;cursor:pointer}
  #gcx .gc-eb{font-family:var(--pl-mono,'JetBrains Mono',monospace);font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;color:#8C93A5}
  #gcx aside{width:248px;flex-shrink:0;padding:20px 14px;border-right:1px solid rgba(255,255,255,.07);background:rgba(14, 18, 30,.95);display:flex;flex-direction:column;gap:20px;overflow:auto}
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
  #gcx .gc-cd{border:1px solid rgba(255,255,255,.08);border-radius:6px;padding:18px;display:flex;flex-direction:column;gap:12px;background:linear-gradient(#F5222D,#F5222D) left top/14px 2px no-repeat,linear-gradient(#F5222D,#F5222D) left top/2px 14px no-repeat,linear-gradient(#3D7BFF,#3D7BFF) right bottom/14px 2px no-repeat,linear-gradient(#3D7BFF,#3D7BFF) right bottom/2px 14px no-repeat,rgba(20, 26, 41,.84)}
  #gcx .gc-hero{background:linear-gradient(135deg,rgba(220,28,40,.22),rgba(18, 24, 38,.94) 42%,rgba(18, 24, 38,.94) 62%,rgba(47,95,224,.22));padding:22px}
  #gcx .gc-h2{margin:0;font-family:var(--pl-titulo,'Chakra Petch',sans-serif);font-weight:600;font-size:17px;color:#fff}
  #gcx .gc-g2{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:16px}
  #gcx .gc-rv{display:flex;align-items:center;gap:12px;padding:11px 0;border-top:1px solid rgba(255,255,255,.07)}
  #gcx .gc-rv.pri{border-top:0}
  #gcx .gc-rv .esp{flex:1;min-width:0}
  #gcx .gc-rv b{display:block;font-size:14px}
  #gcx .gc-rv small{font-size:12px;color:#A3AABB}
  #gcx .gc-bt{height:36px;padding:0 14px;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#EEF1F7;font-weight:700;font-size:12.5px;white-space:nowrap}
  #gcx .gc-bt:hover{background:rgba(255,255,255,.1)}
  #gcx .gc-bt.pri{background:#F5222D;border-color:#F5222D;color:#fff}
  #gcx .gc-bt.ver{border-color:rgba(245,34,45,.6)}
  #gcx .gc-bt.sm{height:30px;padding:0 10px;font-size:12px}
  #gcx .gc-tag{font-size:10.5px;font-weight:800;border-radius:5px;padding:2px 7px;white-space:nowrap}
  #gcx .gc-tag.ok{background:rgba(46,158,98,.18);color:#7FD6A4}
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
  #gcx .gc-hm span{width:16px;height:16px;border-radius:3px;background:#232A3B}
  #gcx .gc-vazio{padding:16px;border-radius:8px;background:rgba(255,255,255,.035);color:#A3AABB;font-size:13.5px;line-height:1.5}
  #gcx .gc-x{border:1px solid rgba(255,255,255,.14);background:none;color:#EEF1F7;width:38px;height:38px;border-radius:9px;display:flex;align-items:center;justify-content:center}
  #gcx details.gc-mat{border-top:1px solid rgba(255,255,255,.07)}
  #gcx details.gc-mat summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:12px;padding:12px 0}
  #gcx details.gc-mat summary::-webkit-details-marker{display:none}
  #gcx details.gc-mat summary .nm{flex:1;min-width:0}
  #gcx details.gc-mat summary .nm b{display:block;font-size:14.5px}
  #gcx details.gc-mat summary .nm small{font-size:12px;color:#A3AABB}
  #gcx details.gc-mat summary .pc{font-family:var(--pl-titulo,'Chakra Petch',sans-serif);font-size:22px;font-weight:600;width:64px;text-align:right}
  #gcx details.gc-mat summary .bw{width:160px}
  #gcx details.gc-mat summary::after{content:'';width:8px;height:8px;border-right:2px solid #8C93A5;border-bottom:2px solid #8C93A5;transform:rotate(45deg);margin:0 4px 4px 6px;transition:transform .2s}
  #gcx details.gc-mat[open] summary::after{transform:rotate(225deg);margin-bottom:-2px}
  #gcx .gc-sublist{padding:0 0 12px 14px;display:flex;flex-direction:column}
  #gcx .gc-st{display:grid;grid-template-columns:minmax(0,1fr) 70px 110px 90px auto;gap:10px;align-items:center;padding:8px 0;border-top:1px dashed rgba(255,255,255,.07);font-size:13px}
  #gcx .gc-st small{color:#8C93A5;font-size:11.5px}
  #gcx .gc-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}
  #gcx .gc-cal .dw{font-family:var(--pl-mono,monospace);font-size:10px;color:#8C93A5;text-align:center;letter-spacing:.1em}
  #gcx .gc-cal button{min-height:58px;border-radius:7px;border:1px solid rgba(255,255,255,.07);background:rgba(255,255,255,.025);color:#EEF1F7;display:flex;flex-direction:column;align-items:flex-start;justify-content:space-between;padding:6px 7px;text-align:left}
  #gcx .gc-cal button.fora{visibility:hidden}
  #gcx .gc-cal button.hoje{border-color:#FF5C63}
  #gcx .gc-cal button.sel{background:rgba(61,123,255,.16);border-color:#7FA6FF}
  #gcx .gc-cal button b{font-size:12px}
  #gcx .gc-cal button span{font-size:10.5px;font-weight:700}
  #gcx .gc-chips{display:flex;flex-wrap:wrap;gap:6px}
  #gcx .gc-chip{font-size:12px;font-weight:700;padding:4px 10px;border-radius:14px;background:rgba(255,255,255,.05)}
  @media (max-width:900px){#gcx{flex-direction:column}#gcx aside{width:100%;flex-direction:row;flex-wrap:wrap;gap:8px;padding:10px}#gcx .gc-fila,#gcx .gc-marca span{display:none}#gcx .gc-g2{grid-template-columns:1fr}#gcx main{padding:18px}#gcx .gc-st{grid-template-columns:minmax(0,1fr) 60px auto}#gcx .gc-st .h{display:none}}
  `;

  let RAIZ = null;
  const S = { vista: 'central', seg: 'pend', dados: null, diaSel: null, tentativas: 0 };

  function montar() {
    if (!$('gcx-css')) { const st = document.createElement('style'); st.id = 'gcx-css'; st.textContent = CSS; document.head.appendChild(st); }
    if (RAIZ) RAIZ.remove();
    RAIZ = document.createElement('div'); RAIZ.id = 'gcx'; RAIZ.setAttribute('role', 'dialog'); RAIZ.setAttribute('aria-label', 'Folha em Branco');
    RAIZ.innerHTML = '<aside id="gcAside"></aside><main id="gcMain"><p class="gc-eb">Carregando…</p></main>';
    document.body.appendChild(RAIZ);
    RAIZ.addEventListener('click', clique);
  }
  function fechar() { if (RAIZ) { RAIZ.remove(); RAIZ = null; } }
  document.addEventListener('keydown', (e) => { if (RAIZ && e.key === 'Escape' && !document.getElementById('pnx')) fechar(); });

  /* ------------------------------------------------------------------ dados: tudo da parte de Questões */
  function linksTec() {
    try { const d = JSON.parse(localStorage.getItem('GR_TEC_LINKS_V1') || 'null'); if (d && d.itens) return d.itens; } catch (e) { /* ignora */ }
    return {};
  }
  function pctTopico(t) { return t && Number(t.resolvidasTotal || 0) > 0 ? Math.round((Number(t.acertosTotal || 0) / Number(t.resolvidasTotal)) * 100) : null; }
  async function carregar() {
    const E = est();
    if (!E || !E.painel || !E.topicos) throw new Error('ESPERA');
    const hoje = E.hojeYMD || hojeISO();
    const topicos = (E.topicos || []).filter((t) => t.status === 'Ativo' && !leiSeca(t.materia)).map((t) => ({ id: t.id, materia: t.materia, topico: t.topico, resolvidas: Number(t.resolvidasTotal || 0), acertos: Number(t.acertosTotal || 0), pct: pctTopico(t), banco: Number(t.totalBanco || 0) }));
    const porId = {}; topicos.forEach((t) => { porId[t.id] = t; });
    const itens = ((E.ciclo && E.ciclo.itensQuestoes) || []).filter((i) => i.idTopico && porId[i.idTopico]);
    const ativ = ((E.painel && E.painel.atividadesHoje) || []).filter((i) => i.idTopico && porId[i.idTopico]);
    const vistos = {};
    const revDia = ativ.filter((a) => a.dataPlanejada === hoje && !vistos[a.idTopico] && (vistos[a.idTopico] = 1));
    const atrasadas = ativ.filter((a) => a.situacao === 'Atrasada' && a.dataPlanejada !== hoje);
    const revQ = (E.revisoes || []).filter((r) => porId[r.idTopico]);
    const proxDe = {}; itens.filter((i) => i.dataPlanejada >= hoje && i.situacao !== 'Realizada').sort((a, b) => a.dataPlanejada.localeCompare(b.dataPlanejada)).forEach((i) => { if (!proxDe[i.idTopico]) proxDe[i.idTopico] = i.dataPlanejada; });
    /* painéis da folha em branco (só os do painel de ideias; a folha em papel antiga fica fora das contas) */
    let paineis = [];
    const c = cli();
    if (c) {
      try { const { data } = await c.from('paineis').select('id,id_topico,data_painel,status,origem,parte,total_partes,id_meta').eq('excluido', false).gte('data_painel', diasAtras(120)).order('data_painel', { ascending: false }); paineis = data || []; } catch (e) { paineis = []; }
    }
    const corrigidos = paineis.filter((p) => p.status === 'corrigido');
    let avaliacoes = [];
    try { if (window.FolhaAvaliacao) avaliacoes = await window.FolhaAvaliacao.listar(true); } catch (e) { avaliacoes = []; }
    S.dados = { hoje, topicos, porId, itens, ativ, revDia, atrasadas, revQ, proxDe, paineis, corrigidos, avaliacoes, links: linksTec(), leitura: lerLeitura(topicos, corrigidos, hoje) };
  }
  /* meta do cronograma: parte de hoje e folhas pendentes das partes já lidas (feitas no dia seguinte) */
  function lerLeitura(topicos, corrigidos, hoje) {
    let per = null, pl = null;
    try { per = typeof window.fcxPeriodoAtual === 'function' ? window.fcxPeriodoAtual(true) : null; } catch (e) { per = null; }
    try { pl = typeof window.fcxPlanoDeHoje === 'function' ? window.fcxPlanoDeHoje() : null; } catch (e) { pl = null; }
    if (!per || !per.meta) return null;
    const m = per.meta; const total = Number(m.totalPartes || (m.detalhesPartes || []).length || 1);
    const porId = {}; topicos.forEach((t) => { porId[t.id] = t; });
    const slotHoje = pl && ((pl.hojeLista || []).find((x) => x.m.id === m.id) || (pl.previstasHojeConcluidas || []).find((x) => x.m.id === m.id));
    const parteHoje = slotHoje ? slotHoje.p : null;
    const cota = window.fcxCotaCelula;
    const temas = (per.topicos || []).filter((x) => x.topico && porId[x.topico.id]).map((x) => {
      const st = (m.subtopicos || []).find((s) => s.nome === x.nome) || {};
      const pags = []; let ini = 1;
      for (let k = 0; k < total; k++) { let n = 0; try { n = typeof cota === 'function' ? Number(cota(st, total, k) || 0) : 0; } catch (e) { n = 0; } pags.push(n > 0 ? ini + '-' + (ini + n - 1) : ''); ini += n; }
      const lida = (k) => !!(st.partesStatus && st.partesStatus[k] && st.partesStatus[k].concluida);
      const dataDe = (k) => ((m.detalhesPartes || [])[k] || {}).dataPlanejada || '';
      const folhaFeita = (k) => corrigidos.some((p) => p.origem === 'leitura' && p.id_topico === x.topico.id && Number(p.parte) === k + 1 && (!p.id_meta || p.id_meta === m.id));
      const pend = [];
      for (let k = 0; k < total; k++) if (lida(k) && dataDe(k) && dataDe(k) < hoje && !folhaFeita(k)) pend.push({ parte: k + 1, paginas: pags.at(k), lidaEm: dataDe(k) });
      const feitas = []; for (let k = 0; k < total; k++) if (folhaFeita(k)) feitas.push(k + 1);
      return { top: porId[x.topico.id], nome: x.nome, pags, pend, feitas, lidaHoje: parteHoje != null && lida(parteHoje) };
    });
    return { meta: m, total, parteHoje, temas };
  }
  function painelHoje(idTopico, origem) { const d = S.dados; return d.corrigidos.find((p) => p.id_topico === idTopico && p.data_painel === d.hoje && (!origem || (p.origem || 'livre') === origem)); }

  /* ------------------------------------------------------------------ desenho */
  function pendencias() {
    const d = S.dados; const out = [];
    if (d.leitura) d.leitura.temas.forEach((t) => t.pend.forEach((p) => out.push({ tipo: 'leitura', t, p })));
    d.revDia.forEach((a) => { if (!painelHoje(a.idTopico, 'revisao')) out.push({ tipo: 'revisao', a }); });
    return out;
  }
  function concluidosHoje() { const d = S.dados; return d.corrigidos.filter((p) => p.data_painel === d.hoje); }
  const ROT_ORIGEM = { revisao: 'revisão do dia', leitura: 'folha da leitura', livre: 'revisão livre' };
  function desenharLateral() {
    const d = S.dados; const a = $('gcAside'); if (!a) return;
    const pend = d ? pendencias() : [], conc = d ? concluidosHoje() : [];
    const nav = (v, n, txt, ct) => '<button type="button" class="gc-nav' + (S.vista === v ? ' on' : '') + '" data-gc="vista" data-v="' + v + '">' + ico(n) + txt + (ct != null ? '<span class="ct">' + ct + '</span>' : '') + '</button>';
    const fila = pend.slice(0, 5).map((x, i) => x.tipo === 'leitura'
      ? '<button type="button" class="gc-fi' + (i === 0 ? ' atual' : '') + '" data-gc="leitura" data-id="' + esc(x.t.top.id) + '" data-parte="' + x.p.parte + '"><b>' + esc(x.t.top.topico) + '</b><span>Folha da leitura · parte ' + x.p.parte + ' de ' + d.leitura.total + '</span></button>'
      : '<button type="button" class="gc-fi' + (i === 0 ? ' atual' : '') + '" data-gc="revisao" data-id="' + esc(x.a.idTopico) + '"><b>' + esc(x.a.topico) + '</b><span>' + esc(x.a.materia) + ' · revisão do dia</span></button>').join('');
    a.innerHTML = '<div class="gc-marca" style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;padding:0 4px 0 6px"><div><b>GESTOR DE ESTUDO</b><span>Folha em Branco</span></div><button type="button" class="gc-x" data-gc="fechar" aria-label="Fechar a Folha em Branco">' + ico('fechar', 16) + '</button></div>' +
      '<nav style="display:flex;flex-direction:column;gap:4px" aria-label="Seções"><span class="gc-eb" style="padding:0 10px 6px">Estudo</span>' +
      nav('central', 'central', 'Central do dia') + nav('materia', 'materia', 'Leitura do dia') + nav('pendentes', 'revisoes', 'Revisões', d ? pend.length : null) +
      '<div class="gc-sub"><button type="button" class="gc-nav' + (S.vista === 'pendentes' ? ' on' : '') + '" data-gc="vista" data-v="pendentes"><span class="gc-dot" style="background:#F5222D"></span>Pendentes<span class="ct">' + (d ? pend.length : '') + '</span></button>' +
      '<button type="button" class="gc-nav' + (S.vista === 'concluidos' ? ' on' : '') + '" data-gc="vista" data-v="concluidos"><span class="gc-dot" style="background:#3D7BFF"></span>Concluídos<span class="ct">' + (d ? conc.length : '') + '</span></button></div>' +
      nav('acompanhamento', 'acomp', 'Acompanhamento', d ? (d.avaliacoes || []).length : null) + nav('livre', 'livre', 'Revisão livre') + '</nav>' +
      (fila ? '<div class="gc-fila"><span class="gc-eb" style="padding:0 10px">Fila de hoje</span>' + fila + '</div>' : '') +
      '<div style="margin-top:auto;display:flex;flex-direction:column;gap:4px"><button type="button" class="gc-nav" data-gc="prompt">' + ico('prompt') + 'Prompt de análise</button><button type="button" class="gc-nav" data-gc="atualizar">' + ico('atualizar') + 'Atualizar</button><button type="button" class="gc-nav" data-gc="papel">' + ico('papel') + 'Folha em papel (antiga)</button></div>';
  }
  function barra(v) { const n = v == null ? 0 : Math.max(0, Math.min(100, v)); return '<div class="gc-bar"><i style="width:' + n + '%;background:' + (v == null ? 'transparent' : v >= 80 ? '#2E9E62' : '#F5222D') + '"></i></div>'; }
  function linhaRevisao(a, primeira) {
    const d = S.dados; const t = d.porId[a.idTopico] || {};
    const feito = painelHoje(a.idTopico, 'revisao');
    return '<div class="gc-rv' + (primeira ? ' pri' : '') + '"><div class="esp"><b>' + esc(a.topico) + '</b><small>' + esc(a.materia) + (t.pct != null ? ' · questões <span class="' + corPct(t.pct) + '">' + t.pct + '%</span>' : ' · sem questões ainda') + (a.situacao === 'Realizada' ? ' · bateria feita' : '') + '</small></div>' +
      (feito ? '<span class="gc-tag ok">Folha feita</span><button type="button" class="gc-bt sm" data-gc="ver" data-painel="' + esc(feito.id) + '" data-id="' + esc(a.idTopico) + '">Ver</button>' : '<button type="button" class="gc-bt" data-gc="revisao" data-id="' + esc(a.idTopico) + '">Abrir painel</button>') + '</div>';
  }
  function linhaLeitura(t, p, primeira) {
    const d = S.dados;
    return '<div class="gc-rv' + (primeira ? ' pri' : '') + '"><div class="esp"><b>' + esc(t.top.topico) + ' · parte ' + p.parte + ' de ' + d.leitura.total + '</b><small>Folha da leitura de ' + dataBR(p.lidaEm) + (p.paginas ? ' · págs. ' + esc(p.paginas) : '') + ' · antes da leitura nova</small></div><button type="button" class="gc-bt ver" data-gc="leitura" data-id="' + esc(t.top.id) + '" data-parte="' + p.parte + '">Abrir painel</button></div>';
  }
  function heroLeitura() {
    const d = S.dados; const L = d.leitura;
    if (!L || !L.temas.length) return '<section class="gc-cd gc-hero"><span class="gc-eb" style="color:#FF5C63">Leitura do dia</span><div class="gc-vazio" style="background:none;padding:0">Nenhuma meta de teoria em andamento no cronograma.</div><div><button type="button" class="gc-bt" data-gc="cronograma">Ir para o cronograma</button></div></section>';
    const t0 = L.temas[0];
    const ph = L.parteHoje;
    const pend = L.temas.reduce((a, t) => a.concat(t.pend.map((p) => ({ t, p }))), []);
    const partesPend = pend.map((x) => x.p.parte).filter((v, i, a) => a.indexOf(v) === i);
    return '<section class="gc-cd gc-hero"><span class="gc-eb" style="color:#FF5C63">Leitura do dia</span>' +
      '<div><div style="font-family:var(--pl-titulo,\'Chakra Petch\',sans-serif);font-weight:600;font-size:28px;color:#fff;line-height:1.1">' + esc(L.temas.map((t) => t.top.topico).join(' · ')) + '</div><div style="font-size:13.5px;color:#A3AABB;margin-top:4px">' + esc(t0.top.materia) + '</div></div>' +
      '<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px"><div><span class="gc-eb">Leitura de hoje</span><div style="font-size:18px;font-weight:700;margin-top:4px">' + (ph == null ? 'sem leitura hoje' : 'parte ' + (ph + 1) + ' de ' + L.total) + '</div></div>' +
      '<div><span class="gc-eb">Folha antes</span><div style="font-size:18px;font-weight:700;margin-top:4px">' + (partesPend.length ? 'parte ' + partesPend.join(', ') : (ph === 0 ? 'nenhuma (parte 1)' : 'em dia')) + '</div></div>' +
      '<div><span class="gc-eb">Situação</span><div style="font-size:18px;font-weight:700;margin-top:4px">' + (t0.lidaHoje ? 'lida' : ph == null ? '—' : 'a ler') + '</div></div></div>' +
      (pend.length ? pend.map((x, i) => linhaLeitura(x.t, x.p, i === 0)).join('') : '<small style="color:#A3AABB">A folha da parte de hoje fica para amanhã, antes da próxima leitura.</small>') +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="gc-bt' + (pend.length ? '' : ' pri') + '" data-gc="cronograma">Ir para o cronograma</button></div></section>';
  }
  function linhaConcluido(p, primeira, comData) {
    const d = S.dados; const t = d.porId[p.id_topico] || {};
    return '<div class="gc-rv' + (primeira ? ' pri' : '') + '"><div class="esp"><b>' + esc(t.topico || p.id_topico) + (p.origem === 'leitura' && p.parte ? ' · parte ' + p.parte : '') + '</b><small>' + (comData ? dataBR(p.data_painel) + ' · ' : '') + esc(t.materia || '') + ' · ' + (ROT_ORIGEM[p.origem] || 'revisão livre') + '</small></div><button type="button" class="gc-bt sm" data-gc="ver" data-painel="' + esc(p.id) + '" data-id="' + esc(p.id_topico) + '">Ver</button></div>';
  }
  function cardRevisoes() {
    const d = S.dados; const conc = concluidosHoje();
    const pend = d.revDia.filter((a) => !painelHoje(a.idTopico, 'revisao'));
    const corpo = S.seg === 'pend'
      ? (pend.length ? pend.map((a, i) => linhaRevisao(a, i === 0)).join('') : '<div class="gc-vazio">' + (d.revDia.length ? 'As revisões de hoje já têm folha feita.' : 'Nenhuma revisão programada para hoje na parte de Questões.') + '</div>')
      : (conc.length ? conc.map((p, i) => linhaConcluido(p, i === 0, false)).join('') : '<div class="gc-vazio">Nenhuma folha concluída hoje.</div>');
    return '<section class="gc-cd"><div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><h2 class="gc-h2">Revisões do dia</h2><div class="gc-seg" role="tablist"><button type="button" role="tab" class="' + (S.seg === 'pend' ? 'on' : '') + '" data-gc="seg" data-v="pend">Pendentes ' + pend.length + '</button><button type="button" role="tab" class="' + (S.seg === 'conc' ? 'on' : '') + '" data-gc="seg" data-v="conc">Concluídos ' + conc.length + '</button></div></div>' + corpo +
      (d.atrasadas.length ? '<div style="font-size:12.5px;color:#FFB4B7;padding-top:8px;border-top:1px solid rgba(255,255,255,.07);display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span>' + d.atrasadas.length + ' revis' + (d.atrasadas.length === 1 ? 'ão atrasada' : 'ões atrasadas') + ' na parte de Questões</span><button type="button" class="gc-bt sm" data-gc="questoes">Reorganizar em Questões</button></div>' : '') +
      '<div style="font-size:12px;color:#8C93A5;padding-top:6px;border-top:1px solid rgba(255,255,255,.07)">Programação vinda da parte de Questões. Depois da folha: a bateria no TEC.</div></section>';
  }
  function porMateria() {
    const d = S.dados; const m = {};
    d.topicos.forEach((t) => { const k = t.materia || 'Sem matéria'; if (!m[k]) m[k] = { materia: k, res: 0, ac: 0, topicos: [] }; m[k].res += t.resolvidas; m[k].ac += t.acertos; m[k].topicos.push(t); });
    return Object.values(m).map((x) => ({ materia: x.materia, pct: x.res ? Math.round((x.ac / x.res) * 100) : null, res: x.res, topicos: x.topicos.sort((a, b) => (a.pct == null) - (b.pct == null) || (a.pct || 0) - (b.pct || 0)) }))
      .sort((a, b) => (a.pct == null) - (b.pct == null) || (a.pct || 0) - (b.pct || 0));
  }
  /* ------------------------------------------------------------------ acompanhamento da Folha em Branco (13/12/2026)
   * Independente das Questões: usa SÓ as revisões com o percentual lançado à mão
   * depois da análise na IA externa (tabela folha_avaliacoes, folha/avaliacao.js). */
  const FA = () => window.FolhaAvaliacao || null;
  const avs = () => (S.dados && S.dados.avaliacoes) || [];
  const media = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
  const pct = (v) => (FA() ? FA().fmtPct(v) : (v == null ? '—' : Math.round(v) + '%'));
  function revsPorDia() {
    const dia = {};
    avs().forEach((l) => { const k = String(l.data_revisao).slice(0, 10); (dia[k] = dia[k] || []).push(l); });
    return dia;
  }
  function blocoQuatroSemanas() {
    const d = S.dados; const dia = revsPorDia(); let h = '';
    const ini = DIA_ESTUDO.agora(); ini.setDate(ini.getDate() - 27);
    for (let i = 0; i < 28; i++) {
      const dd = new Date(ini); dd.setDate(ini.getDate() + i); const k = iso(dd);
      const l = dia[k] || []; const v = media(l.map((x) => Number(x.percentual)));
      const cor = v == null ? '#232A3B' : v >= 80 ? '#2E9E62' : '#DC1C28';
      h += '<span title="' + dataBR(k) + (v == null ? ' · sem revisão registrada' : ' · ' + l.length + ' revis' + (l.length === 1 ? 'ão' : 'ões') + ', média ' + pct(v)) + '" style="background:' + cor + (k === d.hoje ? ';box-shadow:0 0 0 2px #141A29,0 0 0 3.5px #FF5C63' : '') + '"></span>';
    }
    const ind = FA() ? FA().indicadores(avs()) : { consecutivos: 0, recorde: 0 };
    return '<div style="display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:6px;background:rgba(255,255,255,.035)"><span class="gc-eb">Últimas 4 semanas · revisões</span><div class="gc-hm" role="img" aria-label="Dias com revisão registrada nas últimas 4 semanas">' + h + '</div>' +
      '<span style="font-size:12.5px;color:#C9CEDA"><b class="' + (ind.consecutivos ? 'ok' : '') + '">' + ind.consecutivos + '</b> dia' + (ind.consecutivos === 1 ? '' : 's') + ' seguido' + (ind.consecutivos === 1 ? '' : 's') + ' · recorde <b>' + ind.recorde + '</b></span><small style="color:#8C93A5;font-size:11px">verde: média do dia 80%+ · vermelho: abaixo</small></div>';
  }
  function semFA() { return '<section class="gc-cd"><div class="gc-vazio">O módulo de avaliação ainda está carregando. Clique em "Atualizar" na barra lateral.</div></section>'; }
  function cardAcompResumo() {
    if (!FA()) return semFA();
    const ind = FA().indicadores(avs());
    return '<section class="gc-cd"><div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><h2 class="gc-h2">Acompanhamento</h2><span style="font-size:12px;color:#8C93A5">só as notas lançadas nas Folhas em Branco · verde: 80% ou mais</span></div>' +
      FA().htmlKpis(ind) +
      '<div style="display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:22px;align-items:start"><div><span class="gc-eb">Evolução do aproveitamento · média por dia</span>' + FA().grafico(FA().serieGeral(avs()), { largura: 640, altura: 230 }) + '</div>' + blocoQuatroSemanas() + '</div>' +
      '<div><button type="button" class="gc-bt sm" data-gc="vista" data-v="acompanhamento">Ver por assunto</button></div></section>';
  }
  function calendario() {
    const d = S.dados; const [Y, M] = d.hoje.split('-').map(Number);
    const ini = new Date(Y, M - 1, 1); const dias = new Date(Y, M, 0).getDate();
    const offset = (ini.getDay() + 6) % 7;
    const dia = revsPorDia();
    let h = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM'].map((x) => '<div class="dw">' + x + '</div>').join('');
    for (let i = 0; i < offset; i++) h += '<button type="button" class="fora" tabindex="-1" aria-hidden="true"></button>';
    for (let dd = 1; dd <= dias; dd++) {
      const k = Y + '-' + String(M).padStart(2, '0') + '-' + String(dd).padStart(2, '0');
      const l = dia[k] || []; const v = media(l.map((x) => Number(x.percentual)));
      h += '<button type="button" data-gc="dia" data-d="' + k + '" class="' + (k === d.hoje ? 'hoje ' : '') + (S.diaSel === k ? 'sel' : '') + '" aria-label="' + dd + ' de ' + MESES[M - 1] + ': ' + l.length + ' revisões"><b>' + dd + '</b>' + (l.length ? '<span style="color:#BFD0FF">' + l.length + ' rev.</span><span class="' + corPct(v) + '">' + pct(v) + '</span>' : '') + '</button>';
    }
    let det = '';
    if (S.diaSel) {
      const l = dia[S.diaSel] || [];
      det = '<div style="margin-top:10px;padding:12px;border-radius:6px;background:rgba(255,255,255,.035)"><b style="font-size:13.5px">' + dataBR(S.diaSel) + '</b>' +
        (l.length ? l.map((r) => '<div style="margin-top:6px;font-size:12.5px;color:#C9CEDA;display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button type="button" class="gc-bt sm" data-gc="hist" data-id="' + esc(r.id_topico) + '">' + esc(r.topico) + '</button>' + esc(FA() ? FA().ordinal(r.numero_revisao) : r.numero_revisao) + ' revisão · <b class="' + corPct(Number(r.percentual)) + '">' + pct(Number(r.percentual)) + '</b></div>').join('') : '<div style="margin-top:6px;font-size:12.5px;color:#8C93A5">Nenhuma revisão registrada neste dia.</div>') + '</div>';
    }
    return '<section class="gc-cd"><div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><h2 class="gc-h2">Revisões de ' + MESES[M - 1] + '</h2><span style="font-size:12px;color:#8C93A5">revisões registradas e média do dia · clique num dia</span></div><div class="gc-cal">' + h + '</div>' + det + '</section>';
  }
  function telaAcompanhamento() {
    if (!FA()) return semFA();
    const lista = avs(); const ind = FA().indicadores(lista);
    let h = FA().htmlKpis(ind);
    h += '<section class="gc-cd"><div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><h2 class="gc-h2">Evolução do aproveitamento</h2><span style="font-size:12px;color:#8C93A5">média das notas de cada dia · linha tracejada: 80%</span></div>' + FA().grafico(FA().serieGeral(lista)) + '</section>';
    if (!lista.length) return h + '<section class="gc-cd"><div class="gc-vazio">Nenhuma revisão registrada ainda. No painel da Folha em Branco: <b>Exportar para IA</b> → analise na IA que preferir → <b>Registrar %</b>.</div></section>';
    const ts = FA().porTopico(lista);
    const atencao = ts.filter((t) => t.ultimo < 80).sort((a, b) => a.ultimo - b.ultimo);
    const evoluindo = ts.filter((t) => t.evolucao != null && t.evolucao > 0).sort((a, b) => b.evolucao - a.evolucao);
    const chip = (t, txt, cls) => '<button type="button" class="gc-chip ' + cls + '" data-gc="hist" data-id="' + esc(t.id) + '" style="border:0;color:inherit;cursor:pointer">' + esc(t.topico) + ' · ' + txt + '</button>';
    h += '<div class="gc-g2" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr)"><section class="gc-cd"><h2 class="gc-h2">Precisam de atenção</h2><small style="color:#8C93A5;font-size:12px">última revisão abaixo de 80%</small><div class="gc-chips">' + (atencao.map((t) => chip(t, pct(t.ultimo), 'er')).join('') || '<small style="color:#8C93A5">nenhum assunto</small>') + '</div></section>' +
      '<section class="gc-cd"><h2 class="gc-h2">Evoluindo</h2><small style="color:#8C93A5;font-size:12px">última revisão acima da 1ª</small><div class="gc-chips">' + (evoluindo.map((t) => chip(t, FA().fmtPP(t.evolucao), 'ok')).join('') || '<small style="color:#8C93A5">precisa de 2 revisões no mesmo assunto</small>') + '</div></section></div>';
    const mats = {}; ts.forEach((t) => { const k = t.materia || 'Sem matéria'; (mats[k] = mats[k] || []).push(t); });
    const grupos = Object.keys(mats).map((k) => { const v = mats[k].reduce((a, t) => a.concat(t.revs.map((r) => Number(r.percentual))), []); return { materia: k, topicos: mats[k].sort((a, b) => a.ultimo - b.ultimo), media: media(v), n: v.length }; }).sort((a, b) => a.media - b.media);
    const COL = 'grid-template-columns:minmax(0,1fr) 72px 80px 80px 96px auto';
    h += '<section class="gc-cd"><div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><h2 class="gc-h2">Por assunto</h2><span style="font-size:12px;color:#8C93A5">clique numa matéria para ver os assuntos · Histórico abre as revisões e o gráfico</span></div>' +
      grupos.map((g) => '<details class="gc-mat"' + (grupos.length <= 2 ? ' open' : '') + '><summary><div class="nm"><b>' + esc(g.materia) + '</b><small>' + g.topicos.length + ' assunto' + (g.topicos.length === 1 ? '' : 's') + ' · ' + g.n + ' revis' + (g.n === 1 ? 'ão' : 'ões') + '</small></div><div class="bw">' + barra(g.media) + '</div><div class="pc ' + corPct(g.media) + '">' + pct(g.media) + '</div></summary><div class="gc-sublist">' +
        '<div class="gc-st" style="border-top:0;' + COL + '"><span class="gc-eb">Assunto</span><span class="gc-eb">Revisões</span><span class="gc-eb">Média</span><span class="gc-eb h">Último</span><span class="gc-eb h">Evolução</span><span></span></div>' +
        g.topicos.map((t) => '<div class="gc-st" style="' + COL + '"><span>' + esc(t.topico) + '<small style="display:block">última em ' + dataBR(t.ultimaData) + '</small></span><b>' + t.total + '</b><b class="' + corPct(t.media) + '">' + pct(t.media) + '</b><b class="h ' + corPct(t.ultimo) + '">' + pct(t.ultimo) + '</b><b class="h ' + (t.evolucao == null ? '' : t.evolucao >= 0 ? 'ok' : 'er') + '" style="font-size:12.5px">' + (t.evolucao == null ? '—' : FA().fmtPP(t.evolucao)) + '</b><button type="button" class="gc-bt sm" data-gc="hist" data-id="' + esc(t.id) + '">Histórico</button></div>').join('') + '</div></details>').join('') + '</section>';
    h += calendario();
    h += '<section class="gc-cd" style="max-width:420px">' + blocoQuatroSemanas() + '</section>';
    return h;
  }
  /* histórico individual de um assunto */
  function infoTopico(id) {
    const d = S.dados; const t = d.porId[id]; const revs = FA() ? FA().doTopico(avs(), id) : [];
    const u = revs.at(-1) || {};
    return { id, materia: (t && t.materia) || u.materia || '', topico: (t && t.topico) || u.topico || id, revs, ativo: !!t };
  }
  function telaHistorico() {
    if (!FA()) return semFA();
    const T = infoTopico(S.topicoHist); const revs = T.revs;
    const ind = FA().indicadores(revs, true);
    let h = '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="gc-bt" data-gc="vista" data-v="acompanhamento">← Acompanhamento</button><button type="button" class="gc-bt pri" data-gc="registrar" data-id="' + esc(T.id) + '">Registrar revisão</button>' + (T.ativo ? '<button type="button" class="gc-bt" data-gc="livre" data-id="' + esc(T.id) + '">Abrir o painel</button>' : '') + '</div>';
    h += FA().htmlKpis(ind, true);
    h += '<section class="gc-cd"><div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><h2 class="gc-h2">Evolução por revisão</h2><span style="font-size:12px;color:#8C93A5">cada ponto é uma revisão · linha tracejada: 80%</span></div>' + FA().grafico(FA().serieTopico(revs), { rotulo: 'Evolução de ' + T.topico }) + '</section>';
    const COL = 'grid-template-columns:90px 90px 110px 100px minmax(0,1fr) auto';
    h += '<section class="gc-cd"><h2 class="gc-h2">Histórico de revisões</h2>' + (revs.length
      ? '<div class="gc-st" style="border-top:0;' + COL + '"><span class="gc-eb">Data</span><span class="gc-eb">Revisão</span><span class="gc-eb">Aproveitamento</span><span class="gc-eb h">vs. anterior</span><span class="gc-eb h">Observação</span><span></span></div>' +
        revs.map((r, i) => { const v = Number(r.percentual); const dif = i ? v - Number(revs[i - 1].percentual) : null; return '<div class="gc-st" style="' + COL + '"><span>' + dataBR(r.data_revisao) + '</span><span>' + esc(FA().ordinal(r.numero_revisao)) + '</span><b class="' + corPct(v) + '" style="font-size:16px">' + pct(v) + '</b><b class="h ' + (dif == null ? '' : dif >= 0 ? 'ok' : 'er') + '" style="font-size:12.5px">' + (dif == null ? '—' : FA().fmtPP(dif)) + '</b><small class="h">' + esc(r.observacao || '') + '</small><button type="button" class="gc-bt sm" data-gc="editar" data-av="' + esc(r.id) + '">Editar</button></div>'; }).join('')
      : '<div class="gc-vazio">Nenhuma revisão registrada para este assunto. Faça a folha, exporte para a IA e lance a nota em <b>Registrar revisão</b>.</div>') + '</section>';
    return h;
  }
  function telaLivre() {
    const mats = porMateria();
    return '<section class="gc-cd"><p style="margin:0;font-size:13px;color:#A3AABB">Escolha qualquer tópico para fazer uma folha em branco fora da programação. Isso não altera as revisões programadas nas Questões.</p>' +
      mats.map((m) => '<details class="gc-mat"><summary><div class="nm"><b>' + esc(m.materia) + '</b><small>' + m.topicos.length + ' tópico' + (m.topicos.length === 1 ? '' : 's') + '</small></div><div class="pc ' + corPct(m.pct) + '">' + (m.pct == null ? '—' : m.pct + '%') + '</div></summary><div class="gc-sublist">' +
        m.topicos.slice().sort((a, b) => a.topico.localeCompare(b.topico)).map((t) => '<div class="gc-st" style="grid-template-columns:minmax(0,1fr) 70px auto"><span>' + esc(t.topico) + '</span><b class="' + corPct(t.pct) + '">' + (t.pct == null ? '—' : t.pct + '%') + '</b><button type="button" class="gc-bt sm" data-gc="livre" data-id="' + esc(t.id) + '">Fazer painel</button></div>').join('') + '</div></details>').join('') + '</section>';
  }
  function cabecalho(eyebrow, titulo, extra) {
    return '<div style="display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap"><div><span class="gc-eb">' + esc(eyebrow) + '</span><h1>' + esc(titulo) + '</h1></div>' + (extra || '') + '</div>';
  }
  function desenhar() {
    desenharLateral();
    const m = $('gcMain'); if (!m) return;
    const d = S.dados;
    if (!d) { m.innerHTML = '<p class="gc-eb">Carregando a parte de Questões…</p>'; return; }
    const dataTxt = DIA_ESTUDO.agora().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
    let h = '';
    if (S.vista === 'central') h = cabecalho(dataTxt, 'Central do dia') + '<div class="gc-g2">' + heroLeitura() + cardRevisoes() + '</div>' + cardAcompResumo();
    else if (S.vista === 'materia') {
      const L = d.leitura;
      h = cabecalho('Cronograma', 'Leitura do dia') + heroLeitura();
      if (L) h += '<section class="gc-cd"><h2 class="gc-h2">Folhas da meta</h2>' + L.temas.map((t) => '<div class="gc-rv"><div class="esp"><b>' + esc(t.top.topico) + '</b><small>' + Array.from({ length: L.total }, (_, k) => 'parte ' + (k + 1) + ': ' + (t.feitas.indexOf(k + 1) >= 0 ? 'folha feita' : t.pend.some((p) => p.parte === k + 1) ? '<span class="er">folha pendente</span>' : 'ainda não') + (t.pags.at(k) ? ' (págs. ' + esc(t.pags.at(k)) + ')' : '')).join(' · ') + '</small></div></div>').join('') + '</section>';
    } else if (S.vista === 'pendentes') {
      const pend = pendencias();
      h = cabecalho('Revisões', 'Pendentes') + '<section class="gc-cd">' + (pend.length ? pend.map((x, i) => x.tipo === 'leitura' ? linhaLeitura(x.t, x.p, i === 0) : linhaRevisao(x.a, i === 0)).join('') : '<div class="gc-vazio">Nada pendente hoje.</div>') + '</section>' +
        (d.atrasadas.length ? '<section class="gc-cd"><h2 class="gc-h2">Atrasadas na parte de Questões</h2>' + d.atrasadas.map((a, i) => '<div class="gc-rv' + (i === 0 ? ' pri' : '') + '"><div class="esp"><b>' + esc(a.topico) + '</b><small>' + esc(a.materia) + ' · prevista para ' + dataBR(a.dataPlanejada) + '</small></div><button type="button" class="gc-bt sm" data-gc="revisao" data-id="' + esc(a.idTopico) + '">Painel</button></div>').join('') + '<div><button type="button" class="gc-bt" data-gc="questoes">Reorganizar em Questões</button></div></section>' : '');
    } else if (S.vista === 'concluidos') {
      h = cabecalho('Revisões', 'Concluídos') + '<section class="gc-cd">' + (d.corrigidos.length ? d.corrigidos.map((p, i) => linhaConcluido(p, i === 0, true)).join('') : '<div class="gc-vazio">Nenhuma folha concluída ainda.</div>') + '</section>';
    } else if (S.vista === 'acompanhamento') h = cabecalho('Notas das Folhas em Branco', 'Acompanhamento') + telaAcompanhamento();
    else if (S.vista === 'historico' && S.topicoHist) { const T = infoTopico(S.topicoHist); h = cabecalho(T.materia || 'Histórico', T.topico) + telaHistorico(); }
    else if (S.vista === 'livre') h = cabecalho('Fora da programação', 'Revisão livre') + telaLivre();
    m.innerHTML = h;
  }

  /* ------------------------------------------------------------------ ações */
  function abrirPainel(id, extra) {
    const d = S.dados || {};
    const t = d.porId ? d.porId[id] : null;
    if (!t) { alert('Não achei este tópico entre os tópicos ativos da parte de Questões.'); return; }
    if (!window.PainelIdeias) { alert('O painel ainda está carregando. Tente de novo em instantes.'); return; }
    const link = (d.links && d.links[t.id] && d.links[t.id].url) || '';
    window.PainelIdeias.abrir(Object.assign({ idTopico: t.id, materia: t.materia, topico: t.topico, linkTec: link, aoFechar: recarregar }, extra || {}));
  }
  function clique(e) {
    const b = e.target.closest('[data-gc]'); if (!b) return;
    const a = b.dataset.gc; const d = S.dados;
    if (a === 'fechar') fechar();
    else if (a === 'vista') { S.vista = b.dataset.v; desenhar(); }
    else if (a === 'seg') { S.seg = b.dataset.v; desenhar(); }
    else if (a === 'dia') { S.diaSel = S.diaSel === b.dataset.d ? null : b.dataset.d; desenhar(); }
    else if (a === 'revisao') abrirPainel(b.dataset.id, { origem: 'revisao' });
    else if (a === 'livre') abrirPainel(b.dataset.id, { origem: 'livre' });
    else if (a === 'ver') abrirPainel(b.dataset.id, { idPainel: b.dataset.painel });
    else if (a === 'leitura') {
      const L = d && d.leitura; const parte = Number(b.dataset.parte);
      const tema = L && L.temas.find((t) => t.top.id === b.dataset.id);
      abrirPainel(b.dataset.id, { origem: 'leitura', parte, totalPartes: L ? L.total : null, idMeta: L ? L.meta.id : '', escopo: tema ? (tema.pags.at(parte - 1) || '') : '' });
    }
    else if (a === 'papel') { fechar(); if (window.FolhaBranca) window.FolhaBranca.painel(); }
    else if (a === 'cronograma') { fechar(); try { if (typeof window.lumenIrArea === 'function') window.lumenIrArea('organizacao'); } catch (er) { /* ignora */ } }
    else if (a === 'questoes') { fechar(); try { if (typeof window.lumenIrArea === 'function') window.lumenIrArea('questoes'); } catch (er) { /* ignora */ } }
    else if (a === 'atualizar') recarregar();
    else if (a === 'hist') { S.topicoHist = b.dataset.id; S.vista = 'historico'; desenhar(); const m = $('gcMain'); if (m) m.scrollTop = 0; }
    else if (a === 'prompt') { if (FA()) FA().editarPrompt(); }
    else if (a === 'registrar') { const T = infoTopico(b.dataset.id); if (FA()) FA().registrar({ idTopico: T.id, materia: T.materia, topico: T.topico, aoSalvar: () => recarregar() }); }
    else if (a === 'editar') { const r = avs().find((x) => x.id === b.dataset.av); if (r && FA()) FA().registrar({ edicao: r, aoSalvar: () => recarregar() }); }
  }
  async function recarregar() {
    if (!RAIZ) return;
    try { await carregar(); } catch (e) { /* mantém o que tinha */ }
    desenhar();
  }
  async function tentarCarregar() {
    try { await carregar(); S.tentativas = 0; desenhar(); }
    catch (e) {
      if (e && e.message === 'ESPERA' && S.tentativas++ < 30) { desenhar(); setTimeout(() => { if (RAIZ) tentarCarregar(); }, 1000); return; }
      const m = $('gcMain'); if (m) m.innerHTML = '<div class="gc-vazio">' + (e && e.message === 'ESPERA' ? 'A parte de Questões ainda não carregou. Abra a aba Questões uma vez e volte aqui.' : 'Não consegui carregar os dados: ' + esc((e && e.message) || e)) + '</div>';
    }
  }
  function abrir(vista) {
    if (vista) S.vista = vista;
    S.tentativas = 0;
    montar(); desenhar(); tentarCarregar();
  }

  window.addEventListener('folha-avaliacoes', () => { if (RAIZ && S.dados && FA()) FA().listar().then((l) => { S.dados.avaliacoes = l; desenhar(); }); });
  window.FolhaCentral = { abrir, fechar, recarregar, _estado: () => S };
})();
