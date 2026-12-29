/* =====================================================================
 * APOSTILAS (07/12/2026) — central de apostilas do Gestor de Estudo
 *  - Aba "Apostilas" logo abaixo de Cronograma
 *  - Começar / Continuar leitura (abre o leitor de PDF na página em que parou)
 *  - Última página salva sozinha (leitor), progresso, páginas restantes, % e status
 *  - Tempo de leitura: total, hoje, média por página, previsão de conclusão, sessões
 *  - Integração com o Cronograma: Leitura de hoje com o mesmo progresso; ao chegar
 *    na página da meta do dia, a apostila é marcada como lida sozinha
 *  - Pendências de materiais (vieram da tela de Cartões)
 *  - Pasta "Dedicação Delta": análise contínua (novos, alterados, removidos, movidos,
 *    duplicados, versões, a organizar); nunca apaga nem substitui arquivos sozinho
 * Dados: tabela configuracoes (chave apostilas_central_v1) + aparelho; progresso e
 * tempo vêm do leitor (tabela leitor_documentos).
 * ===================================================================== */
(function () {
  'use strict';
  if (window.APOST) return;

  /* ------------------------------------------------------------------ utilidades */
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const agora = () => Date.now();
  const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const hojeCal = () => ymd(DIA_ESTUDO.agora()); /* o leitor grava o tempo pelo mesmo dia de estudo (vira às 3h) */
  const tentar = (fn) => { try { return fn(); } catch (e) { console.warn('[Apostilas]', e); return undefined; } };
  const cli = () => { try { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; } catch (e) { return null; } };
  const metas = () => { try { return typeof CRON_METAS !== 'undefined' ? (CRON_METAS || []) : []; } catch (e) { return []; } };
  const numBR = (n, d) => Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  const pctBR = (v) => { const r = Math.round(v * 100) / 100; return numBR(r, Number.isInteger(r) ? 0 : 2) + '%'; };
  function fmtDur(ms) {
    const s = Math.round((ms || 0) / 1000);
    if (s < 60) return s ? s + ' s' : '0 min';
    const m = Math.floor(s / 60);
    if (m < 60) return m + ' min';
    return Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0');
  }
  function fmtPorPag(ms) {
    if (!ms || ms < 1000) return '—';
    const s = Math.round(ms / 1000);
    if (s < 60) return s + ' s/pág.';
    const m = Math.floor(s / 60), r = s % 60;
    return m + ' min' + (r ? ' ' + r + ' s' : '') + '/pág.';
  }
  const somaTempo = (tempo, dia) => { let t = 0; Object.keys(tempo || {}).forEach((d) => { if (dia && d !== dia) return; const o = tempo[d] || {}; Object.keys(o).forEach((k) => { t += Number(o[k] || 0); }); }); return t; };
  const dataHora = (ts) => new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const ddmm = (iso) => { const p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] : iso; };
  const extDe = (n) => { const m = String(n || '').toLowerCase().match(/\.([a-z0-9]+)$/); return m ? m[1] : ''; };
  const ehPdf = (n) => extDe(n) === 'pdf';
  const ICO = {
    livro: '<path d="M4 4h6a3 3 0 013 3v13a2 2 0 00-2-2H4zM20 4h-6a3 3 0 00-3 3v13a2 2 0 012-2h7z"/>',
    play: '<path d="M7 4l13 8-13 8z"/>', pasta: '<path d="M3 6a2 2 0 012-2h4l2 2h8a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
    relogio: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>', busca: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    atual: '<path d="M20 12a8 8 0 11-2.3-5.7M20 4v5h-5"/>', link: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>'
  };
  const ico = (n, s) => '<svg viewBox="0 0 24 24" width="' + (s || 16) + '" height="' + (s || 16) + '" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICO[n] || '') + '</svg>';

  /* ------------------------------------------------------------------ estilos */
  function instalarCss() {
    if ($('apostilasEstilo')) return;
    const st = document.createElement('style'); st.id = 'apostilasEstilo';
    st.textContent = `
#area-apostilas { padding-bottom: 40px; }
.ap-faixa { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; padding: 12px 16px; border-radius: 12px; border: 1px solid var(--lu-borda); background: var(--lu-sup); margin-bottom: 14px; font-size: 13px; color: var(--lu-txt2); }
.ap-faixa b { color: var(--lu-txt); }
.ap-faixa .ap-esp { flex: 1; min-width: 220px; }
.ap-ponto { display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: var(--lu-txt3); margin-right: 6px; vertical-align: 0; }
.ap-ponto.on { background: #1a7f37; box-shadow: 0 0 0 3px rgba(26,127,55,.18); }
.ap-ponto.giro { background: #F5222D; animation: apPulso 1s ease-in-out infinite; }
@keyframes apPulso { 50% { opacity: .35; } }
.ap-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 14px; }
@media (max-width: 1000px) { .ap-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.ap-card { background: var(--lu-sup); border: 1px solid var(--lu-borda); border-radius: 16px; padding: 18px 20px; margin-bottom: 14px; }
.ap-card h2 { margin: 0 0 4px; font-size: 16px; font-weight: 700; color: var(--lu-txt); }
.ap-card .ap-sub { font-size: 13px; color: var(--lu-txt2); margin: 0 0 12px; }
.ap-leit { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px 18px; align-items: center; padding: 14px 0; border-top: 1px solid var(--lu-borda); }
.ap-leit:first-of-type { border-top: 0; }
.ap-leit-top b { display: block; font-size: 15px; color: var(--lu-txt); }
.ap-leit-top small { display: block; font-size: 12px; color: var(--lu-txt3); margin-top: 1px; }
.ap-barra { height: 8px; border-radius: 99px; background: var(--lu-sup2); overflow: hidden; margin: 8px 0 6px; }
.ap-barra > i { display: block; height: 100%; border-radius: 99px; background: #F5222D; transition: width .4s ease; }
.ap-barra.ok > i { background: var(--lu-txt); }
.ap-nums { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12.5px; color: var(--lu-txt2); font-variant-numeric: tabular-nums; }
.ap-nums b { color: var(--lu-txt); }
.ap-meta { font-size: 12.5px; font-weight: 600; color: var(--lu-txt); margin-top: 4px; }
.ap-meta.ok { color: var(--l2-ok); }
.ap-btn { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-height: 40px; padding: 0 16px; border-radius: 10px; cursor: pointer; font-size: 14px; font-weight: 600; white-space: nowrap; border: 1px solid var(--lu-borda); background: var(--lu-sup); color: var(--lu-txt); }
.ap-btn:hover { background: var(--lu-sup2); }
.ap-btn:focus-visible, .ap-lnk:focus-visible, .ap-chip:focus-visible { outline: 2px solid #3D7BFF; outline-offset: 2px; }
.ap-btn.pri { background: #F5222D; border-color: #F5222D; color: #121725; }
.ap-btn.pri:hover { background: #FF4752; }
.ap-btn.sm { min-height: 32px; padding: 0 11px; font-size: 12.5px; border-radius: 8px; }
.ap-btn[disabled] { opacity: .5; cursor: default; }
.ap-lnk { all: unset; cursor: pointer; font-size: 12.5px; font-weight: 600; color: var(--lu-txt2); text-decoration: underline; text-underline-offset: 2px; }
.ap-lnk:hover { color: var(--lu-txt); }
.ap-chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-bottom: 12px; }
.ap-chip { all: unset; cursor: pointer; padding: 6px 12px; border-radius: 99px; border: 1px solid var(--lu-borda); font-size: 13px; font-weight: 600; color: var(--lu-txt2); }
.ap-chip[aria-pressed="true"] { background: var(--lu-txt); color: var(--lu-sup); border-color: var(--lu-txt); }
.ap-chip small { font-weight: 500; opacity: .75; margin-left: 4px; }
.ap-busca { height: 36px; min-width: 240px; flex: 0 1 320px; margin-left: auto; border: 1px solid var(--lu-borda); border-radius: 10px; padding: 0 12px; background: var(--lu-sup); color: var(--lu-txt); font-size: 13.5px; }
.ap-tab { width: 100%; border-collapse: collapse; font-size: 13.5px; }
.ap-tab th { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: var(--lu-txt2); padding: 9px 8px; text-align: center; white-space: nowrap; border-bottom: 1px solid var(--lu-borda); }
.ap-tab th.esq, .ap-tab td.esq { text-align: left; }
.ap-tab td { padding: 10px 8px; border-top: 1px solid var(--lu-borda); text-align: center; vertical-align: middle; font-variant-numeric: tabular-nums; color: var(--lu-txt); }
.ap-tab tr.ap-grupo td { background: var(--lu-sup2); font-weight: 700; font-size: 12.5px; text-align: left; color: var(--lu-txt2); padding: 7px 12px; }
.ap-tab td.ap-nome { min-width: 280px; }
.ap-tab td.ap-nome b { display: block; font-size: 14px; }
.ap-tab td.ap-nome small { display: block; font-size: 12px; color: var(--lu-txt3); margin-top: 1px; }
.ap-tab .ap-barra { margin: 4px 0 2px; height: 6px; min-width: 110px; }
.ap-rol { overflow-x: auto; }
.ap-status { display: inline-block; font-size: 11.5px; font-weight: 700; padding: 3px 9px; border-radius: 99px; background: var(--lu-sup2); color: var(--lu-txt2); white-space: nowrap; }
.ap-status.and { background: #fff3d6; color: #CC1B27; }
html.dark .ap-status.and { background: rgba(255,59,78,.18); color: #FF7A80; }
.ap-status.ok { background: #121725; color: #EEF1F7; }
html.dark .ap-status.ok { background: #EEF1F7; color: #121725; }
.ap-status.sem { background: transparent; border: 1px dashed var(--lu-txt3); color: var(--lu-txt3); }
.ap-sessoes { margin: 6px 0 2px; border: 1px solid var(--lu-borda); border-radius: 10px; overflow: hidden; }
.ap-sessoes div { display: grid; grid-template-columns: 120px 90px 1fr; gap: 10px; padding: 6px 12px; font-size: 12.5px; border-top: 1px solid var(--lu-borda); text-align: left; }
.ap-sessoes div:first-child { border-top: 0; }
.ap-dias { display: grid; grid-template-columns: repeat(14, minmax(0, 1fr)); gap: 6px; align-items: end; height: 140px; padding-top: 8px; }
.ap-dia { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 4px; height: 100%; font-size: 11px; color: var(--lu-txt3); }
.ap-dia i { display: block; width: 100%; max-width: 34px; border-radius: 6px 6px 2px 2px; background: #F5222D; min-height: 2px; }
.ap-dia.hoje { color: var(--lu-txt); font-weight: 700; }
.ap-dia span.v { font-size: 10.5px; color: var(--lu-txt2); white-space: nowrap; }
.ap-pend { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px 14px; align-items: center; padding: 10px 0; border-top: 1px solid var(--lu-borda); }
.ap-pend:first-of-type { border-top: 0; }
.ap-pend b { font-size: 14px; color: var(--lu-txt); }
.ap-pend small { display: block; font-size: 12.5px; color: var(--lu-txt2); margin-top: 2px; word-break: break-word; }
.ap-pend .ap-acoes { display: flex; flex-wrap: wrap; gap: 6px; justify-content: flex-end; }
.ap-pend select { height: 32px; max-width: 280px; border: 1px solid var(--lu-borda); border-radius: 8px; background: var(--lu-sup); color: var(--lu-txt); font-size: 12.5px; }
.ap-cat { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin: 18px 0 4px; }
.ap-cat:first-child { margin-top: 0; }
.ap-cat h3 { margin: 0; font-size: 14px; font-weight: 700; color: var(--lu-txt); }
.ap-cat h3 span { font-weight: 600; color: var(--lu-txt3); margin-left: 6px; }
.ap-ev { display: grid; grid-template-columns: 96px 92px minmax(0, 1fr); gap: 10px; padding: 7px 0; border-top: 1px solid var(--lu-borda); font-size: 12.5px; align-items: baseline; }
.ap-ev:first-of-type { border-top: 0; }
.ap-ev .t { color: var(--lu-txt3); font-variant-numeric: tabular-nums; }
.ap-ev .k { font-weight: 700; font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: var(--lu-txt2); }
.ap-ev .k.novo { color: #1a7f37; } .ap-ev .k.removido { color: #b42318; } .ap-ev .k.alterado, .ap-ev .k.organizado { color: #CC1B27; }
.ap-ev .d { color: var(--lu-txt); word-break: break-word; }
.ap-ev .d small { color: var(--lu-txt3); }
.ap-mat { margin-top: 14px; }
.ap-mat > h3 { margin: 0 0 6px; font-size: 14px; font-weight: 700; color: var(--lu-txt); border-left: 4px solid #F5222D; padding-left: 10px; }
.ap-top { padding: 8px 0 8px 14px; border-top: 1px solid var(--lu-borda); }
.ap-top > b { font-size: 13.5px; color: var(--lu-txt); }
.ap-arqs { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.ap-arq { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; padding: 4px 9px; border-radius: 8px; border: 1px solid var(--lu-borda); background: var(--lu-sup2); font-size: 12px; color: var(--lu-txt); cursor: pointer; }
.ap-arq:hover { border-color: var(--lu-txt3); }
.ap-arq em { font-style: normal; font-weight: 700; font-size: 10.5px; text-transform: uppercase; letter-spacing: .04em; color: var(--lu-txt2); }
.ap-arq span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 420px; }
.ap-arq.novo { border-color: #1a7f37; }
.ap-vazio { padding: 22px; text-align: center; color: var(--lu-txt3); font-size: 13.5px; }
.ap-selo { display: inline-grid; place-items: center; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 99px; background: #F5222D; color: #121725; font-size: 11px; font-weight: 800; margin-left: 6px; line-height: 1; }
.ap-pl { display: flex; flex-direction: column; gap: 12px; padding: 14px 16px; border-radius: 12px; background: var(--lu-sup2); }
.ap-pl-top { display: flex; align-items: center; gap: 10px 14px; flex-wrap: wrap; }
.ap-pl-st { font-size: 14px; font-weight: 800; padding: 6px 12px; border-radius: 99px; letter-spacing: .01em; }
.ap-pl-st.ok { background: rgba(34,160,94,.16); color: var(--l2-ok, #22A05E); }
.ap-pl-st.adi { background: rgba(61,123,255,.16); color: #3D7BFF; }
.ap-pl-st.rit { background: var(--lu-sup); color: var(--lu-txt); border: 1px solid var(--lu-borda); }
.ap-pl-st.atr { background: rgba(245,34,45,.16); color: #F5222D; }
.ap-pl-st.neu { background: var(--lu-sup); color: var(--lu-txt2); border: 1px solid var(--lu-borda); }
.ap-pl-pdf { font-size: 12.5px; color: var(--lu-txt3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: -4px; }
.ap-pl-pdf b { color: var(--lu-txt2); font-weight: 600; }
.ap-pl-faixa { flex: 1; min-width: 160px; font-size: 13.5px; color: var(--lu-txt2); }
.ap-pl-faixa b { color: var(--lu-txt); font-variant-numeric: tabular-nums; }
.ap-pl-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.ap-pl-t { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border-radius: 10px; background: var(--lu-sup); border: 1px solid var(--lu-borda); min-width: 0; }
.ap-pl-t > span { font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--lu-txt3); }
.ap-pl-t > b { font-size: 19px; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--lu-txt); line-height: 1.2; }
.ap-pl-t > small { font-size: 11.5px; color: var(--lu-txt2); }
.ap-pl-t .ap-barra { margin: 4px 0 0; height: 5px; }
.ap-pl-pomo { display: flex; flex-direction: column; gap: 6px; }
.ap-pl-pr { font-size: 12px; font-weight: 700; color: var(--lu-txt2); }
.ap-pl-cs { display: flex; flex-wrap: wrap; gap: 6px; }
.ap-pl-c { font-size: 12.5px; padding: 5px 10px; border-radius: 8px; border: 1px solid var(--lu-borda); background: var(--lu-sup); color: var(--lu-txt2); font-variant-numeric: tabular-nums; }
.ap-pl-c b { color: var(--lu-txt); }
.ap-pl-c.vez { border-color: #F5222D; box-shadow: inset 0 0 0 1px #F5222D; }
.ap-pl-c.feito { opacity: .55; }
.ap-pl-c.feito b { text-decoration: line-through; }
.ap-pl-rod { display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: 12px; color: var(--lu-txt3); font-variant-numeric: tabular-nums; }
.ap-pl-rod b { color: var(--lu-txt2); font-weight: 600; }
.ap-leit-hoje { display: flex; flex-direction: column; gap: 8px; padding: 12px 0; border-top: 1px solid var(--lu-borda); }
.ap-leit-hoje:first-of-type { border-top: 0; }
@media (max-width: 760px) { .ap-pl-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.ap-cron { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px 14px; align-items: center; padding: 10px 12px; border-radius: 10px; background: var(--lu-sup2); }
.ap-cron .ap-barra { margin: 6px 0 4px; height: 6px; }
.ap-cron-txt { font-size: 12.5px; color: var(--lu-txt2); }
.ap-resumo { display: inline-flex; flex-wrap: wrap; gap: 6px; }
.ap-resumo span { font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 99px; background: var(--lu-sup2); color: var(--lu-txt2); font-variant-numeric: tabular-nums; }
.ap-resumo span b { color: var(--lu-txt); }
.ap-fundo { position: fixed; inset: 0; z-index: 9850; background: rgba(12, 16, 27,.55); display: flex; align-items: flex-start; justify-content: center; padding: 5vh 14px; overflow: auto; }
.ap-fundo[hidden] { display: none; }
.ap-dlg { width: min(760px, 100%); background: var(--lu-sup); color: var(--lu-txt); border: 1px solid var(--lu-borda); border-radius: 16px; box-shadow: 0 30px 80px -30px rgba(0,0,0,.7); padding: 18px 20px; }
.ap-dlg h2 { margin: 0; font-size: 19px; font-weight: 700; }
.ap-dlg .ap-sub { font-size: 13px; color: var(--lu-txt2); margin: 3px 0 12px; }
.ap-opc { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 9px 0; border-top: 1px solid var(--lu-borda); }
.ap-opc b { font-size: 13.5px; display: block; word-break: break-word; }
.ap-opc small { font-size: 12px; color: var(--lu-txt3); }
#area-apostilas .pmat-pasta { display: none; }
#area-apostilas .l2-abas { overflow-x: auto; scrollbar-width: none; }
#area-apostilas .l2-abas button { white-space: nowrap; flex: none; }
#area-apostilas .pmat-tab { width: 100%; margin: 0; }
#area-apostilas .pmat-placar, #area-apostilas .pmat-filtros { padding-left: 0; padding-right: 0; }
@media (max-width: 760px) {
  .ap-leit { grid-template-columns: 1fr; }
  .ap-busca { margin-left: 0; min-width: 0; flex: 1 1 100%; }
  .ap-ev { grid-template-columns: 78px minmax(0, 1fr); } .ap-ev .k { display: none; }
  .ap-pend { grid-template-columns: 1fr; } .ap-pend .ap-acoes { justify-content: flex-start; }
  .ap-cron { grid-template-columns: 1fr; }
  .ap-dias span.v { display: none; }
}`;
    document.head.appendChild(st);
  }

  /* ------------------------------------------------------------------ dados (nuvem + aparelho) */
  const CHAVE = 'apostilas_central_v1', LOCAL = 'APOST_CENTRAL_V1';
  const novoC = () => ({ arquivos: {}, eventos: [], vinculos: {}, pend: {}, manual: {}, alterados: {}, auto: {}, analiseEm: null, pastaNome: '', total: 0, em: 0 });
  function lerLocal() { try { const o = JSON.parse(localStorage.getItem(LOCAL) || 'null'); return o && typeof o === 'object' ? Object.assign(novoC(), o) : null; } catch (e) { return null; } }
  let C = lerLocal() || novoC();
  let tNuvem = null, ultimoEnvio = 0, statusNuvem = '';
  function gravar(nuvem) {
    C.em = agora();
    try { localStorage.setItem(LOCAL, JSON.stringify(C)); } catch (e) { /* armazenamento cheio: fica na nuvem */ }
    if (nuvem === false) return;
    clearTimeout(tNuvem);
    tNuvem = setTimeout(enviarNuvem, 1200);
  }
  async function enviarNuvem() {
    const c = cli(); if (!c) { statusNuvem = 'Salvo neste aparelho'; return; }
    try {
      const { error } = await c.from('configuracoes').upsert({ chave: CHAVE, valor: JSON.stringify(C), descricao: 'Apostilas: vínculos, pendências e análise da pasta Dedicação Delta' }, { onConflict: 'user_id,chave' });
      if (error) throw error;
      ultimoEnvio = agora(); statusNuvem = 'Salvo';
    } catch (e) { console.warn('[Apostilas] nuvem', e); statusNuvem = 'Sem conexão: salvo neste aparelho'; }
  }
  const mesclarPorEm = (a, b) => { const r = Object.assign({}, a || {}); Object.keys(b || {}).forEach((k) => { if (!r[k] || Number((b[k] || {}).em || 0) > Number((r[k] || {}).em || 0)) r[k] = b[k]; }); return r; };
  async function carregarNuvem() {
    const c = cli(); if (!c) return;
    try {
      const { data, error } = await c.from('configuracoes').select('valor').eq('chave', CHAVE).limit(1);
      if (error) throw error;
      const raw = data && data[0] && data[0].valor; if (!raw) { gravar(); return; }
      const n = Object.assign(novoC(), JSON.parse(raw));
      C.vinculos = mesclarPorEm(C.vinculos, n.vinculos);
      C.pend = mesclarPorEm(C.pend, n.pend);
      C.manual = mesclarPorEm(C.manual, n.manual);
      C.auto = mesclarPorEm(C.auto, n.auto);
      const ev = {}; (C.eventos || []).concat(n.eventos || []).forEach((e) => { if (e && e.id) ev[e.id] = e; });
      C.eventos = Object.values(ev).sort((a, b) => b.ts - a.ts).slice(0, 300);
      if (n.analiseEm && (!C.analiseEm || n.analiseEm > C.analiseEm)) { C.arquivos = n.arquivos || {}; C.alterados = n.alterados || {}; C.analiseEm = n.analiseEm; C.pastaNome = n.pastaNome; C.total = n.total; }
      gravar(false);
      redesenhar();
    } catch (e) { console.warn('[Apostilas] carregar da nuvem', e); }
  }

  /* ------------------------------------------------------------------ apostilas do cronograma */
  const COD = [[/processual penal/, '02'], [/penal/, '01'], [/constitucional/, '03'], [/administrativ/, '04'], [/extravagant/, '05'], [/lei seca|leis especiais|legislacao/, '06']];
  function codMateria(nome) { const n = norm(nome); for (const [re, c] of COD) if (re.test(n)) return c; return ''; }
  const chaveAp = (materia, nome) => norm(materia) + '|' + norm(nome);
  /* número de lei: "Lei 12.850/2013", "Lei nº 8.072/90", "12.850" → "12850" */
  function leisDoTexto(raw) {
    const out = new Set(); const s = String(raw || '');
    let m; const re = /(?:^|[^\d])(\d{1,2})[.\s](\d{3})(?!\d)/g;
    while ((m = re.exec(s))) out.add(m[1] + m[2]);
    const re2 = /(?:^|[^\d])(\d{4,5})\s*[/\-_]\s*(?:19|20)?\d{2}(?!\d)/g;
    while ((m = re2.exec(s))) out.add(m[1]);
    return out;
  }
  const STOP = new Set('de da do das dos e a o as os no na nos nas em por para com ao aos um uma lei leis n nº art arts artigo artigos pt parte partes semana sem pdf apostila apostilas aprimorada original originais bizuario matriz caderno cadernos tec curso dedicacao delta versao final copia doc docx xlsx csv ii iii'.split(' '));
  const tokens = (s) => norm(s).split(' ').filter((t) => t.length > 2 && !STOP.has(t) && !/^\d+$/.test(t));
  const parteNum = (s) => { const m = norm(s).match(/\b(?:pt|parte)\s*(\d)\b/); return m ? m[1] : ''; };
  const unificado = (s) => /\bpartes?\s*\d\s*(?:\d\s*)*e\s*\d/.test(norm(s));
  let AP_CACHE = null, AP_SIG = '';
  function apostilas() {
    const M = metas();
    const sig = M.length + ':' + M.reduce((a, m) => a + (m.subtopicos || []).length, 0) + ':' + (M[0] && M[0].id);
    if (AP_CACHE && sig === AP_SIG) return AP_CACHE;
    const TOPS = tentar(() => (window.pmatTopicos ? window.pmatTopicos() : [])) || [];
    const out = [], vistos = {};
    M.slice().sort((a, b) => (a.numeroSemana - b.numeroSemana) || (a.numeroMeta - b.numeroMeta)).forEach((m) => (m.subtopicos || []).forEach((st, i) => {
      const k = chaveAp(m.materia, st.nome);
      if (vistos[k]) return;
      const nomeN = norm(st.nome);
      const matN = norm(m.materia);
      const top = TOPS.find((t) => [t.chave, t.plat].some((c) => c && nomeN.includes(c) && (/\d/.test(c) || (c.length > 5 && (matN.includes(t.matPlat) || t.matPlat === 'leis extravagantes')))));
      const ap = {
        chave: k, nome: st.nome, materia: m.materia, semana: Number(m.numeroSemana) || 0, meta: m.numeroMeta, metaId: m.id, idx: i,
        paginasPlan: Number(st.paginas || 0), lei: st.categoria === 'LEI_SECA', revisao: m.tipoSemana === 'REVISAO' || /revis/i.test(m.materia || ''),
        cod: (top && top.pasta) || codMateria(m.materia), leis: Array.from(leisDoTexto(st.nome)), toks: tokens(st.nome), parte: parteNum(st.nome)
      };
      vistos[k] = ap; out.push(ap);
    }));
    AP_CACHE = out; AP_SIG = sig;
    return out;
  }
  const apPorChave = (k) => apostilas().find((a) => a.chave === k) || null;
  function semanaAtual() {
    const P = tentar(() => window.fcxPlanoDeHoje && window.fcxPlanoDeHoje());
    const m = P && P.hoje ? P.hoje.m : (P && P.hojeFeitas && P.hojeFeitas[0] ? P.hojeFeitas[0].m : null);
    if (m) return Number(m.numeroSemana) || 1;
    const nx = metas().find((x) => x.status !== 'Concluído');
    return nx ? Number(nx.numeroSemana) || 1 : 50;
  }

  /* pontuação de um texto (caminho, nome ou 1ª página) para uma apostila: 0..1+ */
  function pontuar(ap, textoN, leis, cod) {
    if (ap.leis.length && ap.leis.some((l) => leis.has(l))) return 1.2;
    if (!ap.toks.length) return 0;
    const pal = textoN.split(' ');
    const set = new Set(pal);
    const tem = (t) => set.has(t) || (t.length > 6 && pal.some((w) => w.length > 5 && (w.startsWith(t.slice(0, 6)) || t.startsWith(w.slice(0, 6)))));
    let sc = ap.toks.filter(tem).length / ap.toks.length;
    if (ap.cod && cod) sc += cod === ap.cod ? 0.1 : -0.3; /* outra matéria: só passa com número de lei */
    const pf = parteNum(textoN);
    if (ap.parte && pf && pf !== ap.parte && !unificado(textoN)) sc -= 0.6;
    if (ap.parte && pf === ap.parte) sc += 0.05;
    return sc;
  }
  function melhorAp(textoN, leis, cod, minimo) {
    let best = null, bs = minimo || 0.75;
    apostilas().forEach((ap) => { if (ap.lei || ap.revisao) return; const s = pontuar(ap, textoN, leis, cod); if (s > bs) { bs = s; best = ap; } });
    return best;
  }

  /* ------------------------------------------------------------------ pasta Dedicação Delta */
  const tipoNome = (nome) => { const n = norm(nome); if (n.includes('apostila aprimorada')) return 'a'; if (n.includes('bizuario')) return 'b'; if (/\bmatriz\b/.test(n)) return 'm'; if (n.includes('caderno tec') || /\btec concursos\b/.test(n)) return 't'; if (/\boriginal\b/.test(n)) return 'o'; if (/^00\b/.test(n) || n.includes('lei seca')) return 'l'; if (n.includes('resumao')) return 'r'; return ''; };
  const tipoPasta = (nome) => { const n = norm(nome); if (n.includes('apostila')) return 'a'; if (n.includes('bizuario')) return 'b'; if (n.includes('matriz')) return 'm'; if (n.includes('caderno tec')) return 't'; if (n.includes('pdf original') || n.includes('pdfs do curso')) return 'o'; if (n.includes('lei seca')) return 'l'; return ''; };
  const ehPastaDeTipo = (nome) => /pdfs? do curso|caderno de erros|bizuario|apostilas? aprimoradas?|matriz|cadernos? tec|pdfs? originais|lei seca/.test(norm(nome));
  const ROT_TIPO = { a: 'Apostila', o: 'Original', b: 'Bizuário', m: 'Matriz', t: 'Caderno TEC', l: 'Lei seca', r: 'Resumão', '': 'Arquivo' };
  const codDe = (pasta) => (String(pasta || '').match(/^\s*(\d{2})(?!\d)/) || [])[1] || '';
  const fidDe = (c) => c.join('/');
  const IGNORAR = (n) => /^(desktop\.ini|thumbs\.db|\.ds_store)$/i.test(n) || /^~\$|^\./.test(n) || /\.(tmp|lnk|crdownload|part)$/i.test(n);

  let PASTA = { handle: null, perm: 'nenhuma', suporta: typeof window.showDirectoryPicker === 'function' };
  async function infoPasta() {
    if (window.pmatPasta) { const p = await tentar(() => window.pmatPasta()); if (p) PASTA = p; }
    return PASTA;
  }
  const FH = new Map(); /* fid → FileSystemFileHandle (só nesta sessão) */
  async function varrer(dir, caminho, prof, out) {
    for await (const [nome, h] of dir.entries()) {
      if (IGNORAR(nome)) continue;
      const c = caminho.concat(nome);
      if (h.kind === 'directory') { if (prof < 6) await varrer(h, c, prof + 1, out); continue; }
      try { const f = await h.getFile(); FH.set(fidDe(c), h); out.push({ c, n: nome, t: f.size, m: f.lastModified }); } catch (e) { /* arquivo inacessível (sincronizando) */ }
    }
    return out;
  }
  function evento(tipo, e, extra) {
    C.eventos.unshift(Object.assign({ id: agora().toString(36) + Math.random().toString(36).slice(2, 6), ts: agora(), tipo, nome: e ? e.n : '', c: e ? e.c : null }, extra || {}));
    if (C.eventos.length > 300) C.eventos.length = 300;
  }
  function classificar(e) {
    e.ext = extDe(e.n);
    e.cod = e.c.length > 1 ? codDe(e.c[0]) : '';
    let tipo = tipoNome(e.n);
    if (!tipo) for (let i = e.c.length - 2; i >= 1 && !tipo; i--) tipo = tipoPasta(e.c[i]);
    if (!tipo && e.tT) tipo = e.tT;
    e.tipo = tipo;
    const man = C.manual[fidDe(e.c)];
    if (man && man.ap) { e.ap = man.ap === '-' ? '' : man.ap; e.conf = 'manual'; return; }
    if (tipo === 'l' || tipo === 'r') { e.ap = ''; e.conf = ''; return; }
    const raw = (e.c.length > 1 ? e.c.slice(1) : e.c).join(' ');
    let ap = melhorAp(norm(raw), leisDoTexto(raw), e.cod);
    e.conf = ap ? 'nome' : '';
    if (!ap && e.tx) { ap = melhorAp(e.tx, leisDoTexto(e.txRaw || ''), e.cod, 0.99); if (ap) e.conf = 'conteudo'; }
    e.ap = ap ? ap.chave : '';
  }
  function atualizarCaminhoVinculos(cAntigo, cNovo) {
    const fa = fidDe(cAntigo);
    Object.keys(C.vinculos).forEach((k) => { const v = C.vinculos[k]; if (v && v.c && fidDe(v.c) === fa) { v.c = cNovo; v.nome = cNovo[cNovo.length - 1]; v.em = agora(); } });
    if (C.manual[fa]) { C.manual[fidDe(cNovo)] = Object.assign({}, C.manual[fa], { em: agora() }); delete C.manual[fa]; }
  }
  const vinculadoAoArquivo = (fid) => Object.keys(C.vinculos).some((k) => { const v = C.vinculos[k]; return v && v.c && fidDe(v.c) === fid; });
  function aplicarDiff(lista, nomePasta) {
    const prev = C.arquivos || {}; const novo = {}; const restantes = new Set(Object.keys(prev));
    const primeira = !C.analiseEm || !Object.keys(prev).length || (C.pastaNome && C.pastaNome !== nomePasta);
    const novos = []; let mudou = false;
    lista.forEach((x) => {
      const fid = fidDe(x.c), p = prev[fid];
      if (p) {
        restantes.delete(fid);
        const e = Object.assign({}, p, { c: x.c, n: x.n });
        if (p.t !== x.t || p.m !== x.m) {
          Object.assign(e, { t: x.t, m: x.m, pg: null, h: null, hm: null });
          if (!primeira) {
            mudou = true;
            evento('alterado', e, { det: (p.t !== x.t ? 'tamanho ' + Math.round(p.t / 1024) + ' KB → ' + Math.round(x.t / 1024) + ' KB' : 'conteúdo salvo de novo') });
            if (p.ap || vinculadoAoArquivo(fid)) C.alterados[fid] = { em: agora(), m: x.m, pgAntes: p.pg || null, nome: x.n };
          }
        }
        novo[fid] = e;
      } else { const e = { c: x.c, n: x.n, t: x.t, m: x.m, em: agora(), novo: !primeira }; novo[fid] = e; novos.push(fid); }
    });
    const removidos = Array.from(restantes).map((id) => prev[id]).filter(Boolean);
    /* movidos ou renomeados: mesmo tamanho e mesma data de modificação */
    novos.slice().forEach((fid) => {
      const e = novo[fid]; const i = removidos.findIndex((r) => r.t === e.t && r.m === e.m);
      if (i < 0) return;
      const r = removidos.splice(i, 1)[0];
      Object.assign(e, { pg: r.pg, h: r.h, hm: r.hm, tx: r.tx, txRaw: r.txRaw, tT: r.tT, em: r.em, novo: false });
      novos.splice(novos.indexOf(fid), 1);
      if (!primeira) { mudou = true; evento(r.n === e.n ? 'movido' : 'renomeado', e, { de: r.c }); }
      atualizarCaminhoVinculos(r.c, e.c);
    });
    if (primeira) { if (lista.length) evento('analise', null, { det: 'Primeira análise da pasta "' + nomePasta + '": ' + lista.length + ' arquivos catalogados' }); mudou = true; }
    else {
      novos.forEach((fid) => { evento('novo', novo[fid]); mudou = true; });
      removidos.forEach((r) => { evento('removido', r); mudou = true; delete C.alterados[fidDe(r.c)]; });
    }
    C.arquivos = novo;
    return mudou;
  }
  async function hashRapido(file) {
    try {
      const B = 262144; const partes = [file.slice(0, B)]; if (file.size > B) partes.push(file.slice(Math.max(B, file.size - B)));
      const buf = await new Blob(partes.concat([String(file.size)])).arrayBuffer();
      const d = await crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(d)).slice(0, 10).map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch (e) { return null; }
  }
  async function processar() {
    const arqs = Object.values(C.arquivos);
    let mudou = false;
    /* duplicados: só calcula a assinatura quando há outro arquivo com o mesmo tamanho */
    const porTam = {}; arqs.forEach((e) => { if (e.t > 0) (porTam[e.t] = porTam[e.t] || []).push(e); });
    let nh = 0;
    for (const g of Object.values(porTam)) {
      if (g.length < 2) continue;
      for (const e of g) {
        if (e.h && e.hm === e.m) continue; if (nh++ > 40) break;
        const fh = FH.get(fidDe(e.c)); if (!fh) continue;
        try { e.h = await hashRapido(await fh.getFile()); e.hm = e.m; mudou = true; } catch (x) { /* ignora */ }
      }
    }
    /* PDFs: nº de páginas; os não identificados pelo nome são lidos (1ª e 2ª páginas) */
    if (window.LeitorPDF && window.LeitorPDF.textoDaPrimeiraPagina) {
      let np = 0;
      for (const e of arqs) {
        if (!ehPdf(e.n) || np >= 12) continue;
        const precisaTexto = !e.ap && !e.tx && !e.txFeito && e.tipo !== 'l' && e.tipo !== 'r';
        if (e.pg && !precisaTexto) continue;
        const fh = FH.get(fidDe(e.c)); if (!fh || e.t > 80 * 1048576) continue;
        np++;
        try {
          const f = await fh.getFile();
          if (precisaTexto) {
            const r = await window.LeitorPDF.textoDaPrimeiraPagina(f, 2);
            e.pg = r.paginas; e.txFeito = 1; e.tx = norm(r.texto).slice(0, 700); e.txRaw = String(r.texto || '').slice(0, 700);
            if (/tec concursos|tecconcursos/.test(e.tx)) e.tT = 't';
          } else e.pg = await window.LeitorPDF.paginasDoArquivo(f);
          mudou = true;
        } catch (x) { e.pg = e.pg || 0; e.txFeito = 1; }
      }
    }
    return mudou;
  }

  let ANALISANDO = false, DE_NOVO = false, ultimaAnalise = 0, erroAnalise = '', OBS = null, obsLigado = false;
  async function analisar(motivo) {
    if (ANALISANDO) { DE_NOVO = true; return; }
    const P = await infoPasta();
    if (!P.handle || P.perm !== 'granted') { redesenhar(); return; }
    ANALISANDO = true; erroAnalise = ''; redesenharFaixa();
    try {
      const lista = await varrer(P.handle, [], 0, []);
      const mudou = aplicarDiff(lista, P.handle.name);
      Object.values(C.arquivos).forEach(classificar);
      const mudou2 = await processar();
      Object.values(C.arquivos).forEach(classificar);
      C.analiseEm = new Date().toISOString(); C.total = lista.length; C.pastaNome = P.handle.name;
      gravar(mudou || mudou2 || agora() - ultimoEnvio > 600000 ? undefined : false);
      if (mudou && window.pmatLerPasta) tentar(() => window.pmatLerPasta());
      ligarObservador(P.handle);
    } catch (e) { console.warn('[Apostilas] análise da pasta', e); erroAnalise = 'Não foi possível ler a pasta (' + (e && e.name || 'erro') + ').'; }
    finally { ANALISANDO = false; ultimaAnalise = agora(); }
    redesenhar(); atualizarSelo();
    if (DE_NOVO) { DE_NOVO = false; setTimeout(() => analisar('repetir'), 1500); }
  }
  let tAg = null;
  function agendarAnalise(ms) { clearTimeout(tAg); tAg = setTimeout(() => analisar('agendada'), ms || 1200); }
  async function ligarObservador(handle) {
    if (obsLigado || typeof window.FileSystemObserver !== 'function') return;
    try { OBS = new window.FileSystemObserver(() => agendarAnalise(2500)); await OBS.observe(handle, { recursive: true }); obsLigado = true; } catch (e) { obsLigado = false; }
  }
  function monitorar() {
    setInterval(() => { if (document.visibilityState === 'visible' && agora() - ultimaAnalise > 40000) analisar('intervalo'); }, 45000);
    const aoVoltar = () => { if (document.visibilityState === 'visible' && agora() - ultimaAnalise > 8000) agendarAnalise(600); };
    document.addEventListener('visibilitychange', aoVoltar);
    window.addEventListener('focus', aoVoltar);
  }
  async function obterArquivo(c) {
    const P = await infoPasta(); if (!P.handle || P.perm !== 'granted' || !c) return null;
    const fh = FH.get(fidDe(c));
    if (fh) { try { return await fh.getFile(); } catch (e) { /* caiu: procura pelo caminho */ } }
    let dir = P.handle; for (const p of c.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
    return (await dir.getFileHandle(c[c.length - 1])).getFile();
  }

  /* ------------------------------------------------------------------ organizar (sempre por ação sua, nunca sozinho) */
  const pastasTopo = () => Array.from(new Set(Object.values(C.arquivos).filter((e) => e.c.length > 1).map((e) => e.c[0])));
  const limparNome = (s) => String(s || '').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120);
  function destinoSugerido(e) {
    if (!e.ap || e.tipo === 'l' || e.tipo === 'r') return null;
    const ap = apPorChave(e.ap); if (!ap || !ap.cod) return null;
    const mat = pastasTopo().find((d) => codDe(d) === ap.cod); if (!mat) return null;
    const c = e.c;
    if (c.length >= 3 && codDe(c[0]) === ap.cod && !ehPastaDeTipo(c[1]) && pontuar(ap, norm(c[1]), leisDoTexto(c[1]), ap.cod) >= 0.75) return null;
    /* pasta do tópico: a que já existe para essa apostila ou uma nova com o nome do tópico */
    const existente = Object.values(C.arquivos).find((x) => x.c.length >= 3 && x.c[0] === mat && !ehPastaDeTipo(x.c[1]) && pontuar(ap, norm(x.c[1]), leisDoTexto(x.c[1]), ap.cod) >= 0.75);
    const pastaTop = existente ? existente.c[1] : limparNome(ap.nome);
    return [mat, pastaTop, e.n];
  }
  async function permissaoEscrita() {
    const P = await infoPasta(); if (!P.handle) return null;
    try {
      let p = await P.handle.queryPermission({ mode: 'readwrite' });
      if (p !== 'granted') p = await P.handle.requestPermission({ mode: 'readwrite' });
      return p === 'granted' ? P.handle : null;
    } catch (e) { return null; }
  }
  async function moverUm(raiz, e, dest) {
    let src = raiz; for (const p of e.c.slice(0, -1)) src = await src.getDirectoryHandle(p);
    const fh = await src.getFileHandle(e.n);
    let dst = raiz; for (const p of dest.slice(0, -1)) dst = await dst.getDirectoryHandle(p, { create: true });
    /* nunca substitui: se já existe arquivo com o mesmo nome no destino, compara antes */
    let existe = null; try { existe = await dst.getFileHandle(e.n); } catch (x) { existe = null; }
    if (existe) {
      const [a, b] = await Promise.all([fh.getFile(), existe.getFile()]);
      if (a.size === b.size && (await hashRapido(a)) === (await hashRapido(b))) return 'ja-existe';
      return 'conflito';
    }
    if (typeof fh.move === 'function') { await fh.move(dst); return 'ok'; }
    /* sem "mover" no navegador: copia, confere a cópia e só então tira o original do lugar antigo */
    const orig = await fh.getFile();
    const nh = await dst.getFileHandle(e.n, { create: true });
    const w = await nh.createWritable(); await w.write(orig); await w.close();
    const copia = await nh.getFile();
    if (copia.size !== orig.size || (await hashRapido(copia)) !== (await hashRapido(orig))) { try { await dst.removeEntry(e.n); } catch (x) { /* ignora */ } return 'falha'; }
    await src.removeEntry(e.n);
    return 'ok';
  }
  async function organizar(fids) {
    const itens = fids.map((f) => C.arquivos[f]).filter(Boolean).map((e) => ({ e, d: destinoSugerido(e) })).filter((x) => x.d);
    if (!itens.length) return;
    const lista = itens.slice(0, 12).map((x) => '• ' + x.e.c.join(' › ') + '\n   → ' + x.d.join(' › ')).join('\n') + (itens.length > 12 ? '\n… e mais ' + (itens.length - 12) : '');
    if (!confirm('Mover ' + itens.length + (itens.length === 1 ? ' arquivo' : ' arquivos') + ' para a pasta do tópico?\n\n' + lista + '\n\nNada é apagado nem substituído: se já existir um arquivo com o mesmo nome no destino, ele fica como está e a plataforma só avisa.')) return;
    const raiz = await permissaoEscrita();
    if (!raiz) { aviso('Sem permissão para organizar: o navegador precisa autorizar a edição da pasta.'); return; }
    const res = { ok: 0, 'ja-existe': 0, conflito: 0, falha: 0 };
    for (const { e, d } of itens) {
      try {
        const r = await moverUm(raiz, e, d); res[r] = (res[r] || 0) + 1;
        if (r === 'ok') { evento('organizado', Object.assign({}, e, { c: d }), { de: e.c }); atualizarCaminhoVinculos(e.c, d); delete C.arquivos[fidDe(e.c)]; C.arquivos[fidDe(d)] = Object.assign({}, e, { c: d }); }
        else if (r === 'ja-existe') evento('duplicado', e, { det: 'já existe igual em ' + d.slice(0, -1).join(' › ') });
        else evento('conflito', e, { det: 'há outro arquivo com o mesmo nome em ' + d.slice(0, -1).join(' › ') + ' (nada foi substituído)' });
      } catch (x) { res.falha++; console.warn('[Apostilas] organizar', x); }
    }
    gravar();
    aviso(res.ok + ' organizado(s)' + (res['ja-existe'] ? ' · ' + res['ja-existe'] + ' já existiam iguais (duplicados)' : '') + (res.conflito ? ' · ' + res.conflito + ' com nome em uso no destino (não mexi)' : '') + (res.falha ? ' · ' + res.falha + ' não foram movidos' : ''));
    await analisar('organizar');
  }

  /* ------------------------------------------------------------------ vínculo apostila ↔ PDF */
  const idDoc = (c) => (window.LeitorPDF && window.LeitorPDF.idDoCaminho ? window.LeitorPDF.idDoCaminho(c) : 'dd-' + (codDe(c[0]) || '00') + '-' + norm(c[c.length - 1]).replace(/ /g, '-'));
  const ORD_TIPO = { a: 0, o: 1, '': 2 };
  function candidatos(ap) {
    return Object.values(C.arquivos).filter((e) => e.ap === ap.chave && ehPdf(e.n) && (e.tipo in ORD_TIPO))
      .sort((x, y) => (ORD_TIPO[x.tipo] - ORD_TIPO[y.tipo]) || (y.m - x.m));
  }
  function vinculoDe(ap) {
    if (!ap) return null;
    const v = C.vinculos[ap.chave];
    if (v && !v.del) {
      const f = v.c ? C.arquivos[fidDe(v.c)] : null;
      return { docId: v.docId, c: v.c, nome: v.nome, auto: false, f };
    }
    const f = candidatos(ap)[0];
    if (f) return { docId: idDoc(f.c), c: f.c, nome: f.n, auto: true, f };
    return null;
  }

  /* ------------------------------------------------------------------ progresso e tempo (leitor) */
  let DOCS = {}, docsEm = 0, carregandoDocs = null;
  async function atualizarDocs(forcar) {
    if (!window.LeitorPDF || !window.LeitorPDF.documentosSalvos) return;
    if (!forcar && agora() - docsEm < 20000) return;
    if (carregandoDocs) return carregandoDocs;
    docsEm = agora();
    carregandoDocs = (async () => {
      try { const d = await window.LeitorPDF.documentosSalvos(); if (d) { DOCS = d; tentar(seguirPdfLido); } } catch (e) { /* sem conexão */ }
      finally { carregandoDocs = null; }
      redesenhar();
    })();
    return carregandoDocs;
  }
  function mediaGlobal() {
    let t = 0, p = 0;
    Object.values(DOCS).forEach((d) => { if (!d || d.excluido) return; const mx = Math.max(Number((d.posicao || {}).max || 0), Number((d.posicao || {}).pagina || 0)); const tt = somaTempo(d.tempo); if (mx > 0 && tt > 0) { t += tt; p += mx; } });
    return p ? t / p : 0;
  }
  function prog(docId, pagsReserva) {
    const d = DOCS[docId] || {};
    const pos = d.posicao || {};
    const total = Number(d.paginas || pagsReserva || 0);
    const atual = Number(pos.pagina || 0);
    const max = Math.min(total || Infinity, Math.max(Number(pos.max || 0), atual));
    const tempoTotal = somaTempo(d.tempo), tempoHoje = somaTempo(d.tempo, hojeCal());
    /* (22/12/2026) média própria só com amostra real (3 páginas e 3 minutos); antes, 4 segundos na 1ª página viravam "previsão ~1 min" */
    const media = max >= 3 && tempoTotal >= 180000 ? tempoTotal / max : 0;
    const restantes = total ? Math.max(0, total - max) : 0;
    const pct = total ? Math.min(100, max * 100 / total) : 0;
    const ref = media || mediaGlobal();
    const status = !max ? 'Não iniciada' : (total && max >= total ? 'Concluída' : 'Em andamento');
    const sessoes = (d.historico || []).filter((h) => h && h.ms >= 1000).sort((a, b) => b.ini - a.ini);
    const ultima = sessoes[0] ? sessoes[0].fim || sessoes[0].ini : 0;
    return { total, atual, max, tempoTotal, tempoHoje, media, restantes, pct, eta: restantes && ref ? restantes * ref : 0, status, sessoes, ultima };
  }
  const pagsReserva = (ap, v) => (v && v.f && v.f.pg) || (ap && ap.paginasPlan) || 0;
  const classeStatus = (s) => (s === 'Concluída' ? 'ok' : s === 'Em andamento' ? 'and' : '');
  function paginasHoje(d) {
    const dia = hojeCal(); const ss = ((d && d.historico) || []).filter((h) => h && ymd(DIA_ESTUDO.agora(h.ini)) === dia);
    if (!ss.length) return 0;
    const ini = Math.min(...ss.map((h) => Number(h.pIni || 0))), fim = Math.max(...ss.map((h) => Number(h.pFim || 0)));
    return Math.max(0, fim - ini);
  }

  /* ------------------------------------------------------------------ leitura de hoje (cronograma) */
  const cotaCel = (st, n, p) => { const f = window.lumenCotaParte || window.fcxCotaCelula; return typeof f === 'function' ? Number(f(st, n, p) || 0) : 0; };
  const exigida = (st, n, p) => (typeof window.fcxCelulaExigida === 'function' ? !!window.fcxCelulaExigida(st, n, p) : true);
  const feitaCel = (st, p) => !!(st.partesStatus && st.partesStatus[p] && st.partesStatus[p].concluida);
  function faixaHoje(st, n, p) { let de = 1; for (let j = 0; j < p; j++) de += cotaCel(st, n, j); const q = cotaCel(st, n, p); return q > 0 ? { de, ate: de + q - 1, q } : null; }
  /* (09/12, pedido do Cruz) As páginas do cronograma NÃO são mais convertidas pela contagem do PDF:
   * vale exatamente o número de página que você digita no cronograma. */
  const mapear = (pag) => pag;
  function leiturasDeHoje() {
    const P = tentar(() => window.fcxPlanoDeHoje && window.fcxPlanoDeHoje());
    /* (10/12) depois de concluída, a leitura de hoje continua aqui (como feita) */
    const lista = P ? (P.hojeLista && P.hojeLista.length ? P.hojeLista : (P.hoje ? [P.hoje] : (P.hojeFeitas || []))) : [];
    const out = [];
    lista.forEach(({ m, p }) => (m.subtopicos || []).forEach((st, i) => {
      if (!exigida(st, m.totalPartes, p)) return;
      const ap = apPorChave(chaveAp(m.materia, st.nome)) || { chave: chaveAp(m.materia, st.nome), nome: st.nome, materia: m.materia, paginasPlan: Number(st.paginas || 0), lei: st.categoria === 'LEI_SECA', toks: tokens(st.nome), leis: [], cod: codMateria(m.materia) };
      out.push({ m, p, st, i, ap, faixa: faixaHoje(st, m.totalPartes, p), feita: feitaCel(st, p) });
    }));
    return out;
  }
  function metaTexto(ap) {
    const it = leiturasDeHoje().find((x) => x.ap.chave === ap.chave);
    if (!it || !it.faixa) return '';
    return 'Meta de hoje: pág. ' + it.faixa.de + ' a ' + it.faixa.ate + ' da apostila';
  }
  /* ao fechar o leitor: se chegou na página da meta do dia, marca a apostila como lida */
  async function verificarMetaHoje() {
    const itens = leiturasDeHoje(); let marcou = 0;
    for (const it of itens) {
      if (it.feita || !it.faixa) continue;
      const v = vinculoDe(it.ap); if (!v) continue;
      const pr = prog(v.docId, pagsReserva(it.ap, v));
      const alvo = mapear(it.faixa.ate, Number(it.st.paginas || 0), pr.total);
      const k = it.m.id + '|' + it.p + '|' + it.i;
      /* (29/12) leitura reaberta por você: só conclui sozinha de novo se você LER até a meta depois de reabrir
         (abrir o PDF por um instante, com a página antiga guardada, não conta) */
      const re = it.feita || typeof window.lumenGestoCel !== 'function' ? 0 : Date.parse(window.lumenGestoCel(it.st, it.p, 'PARTE_REABERTA') || '') || 0;
      const leu = re ? pr.sessoes.some((h) => Number(h.fim || 0) > re && Number(h.pFim || 0) >= alvo && (Number(h.pFim || 0) > Number(h.pIni || 0) || Number(h.ms || 0) >= 60000)) : pr.max >= alvo;
      if (leu && (!C.auto[k] || Number(C.auto[k].em || 0) < re)) {
        C.auto[k] = { em: agora() }; marcou++;
        await tentar(() => window.alternarConclusaoCelulaCron && window.alternarConclusaoCelulaCron(it.m.id, it.p, it.i, true));
      }
    }
    if (marcou) gravar();
  }

  /* (10/12, pedido do Cruz) SEGUE O PDF QUE VOCÊ ESTÁ LENDO.
   * Se a apostila está vinculada a um PDF (ex.: o original) mas você abriu outro PDF da mesma apostila
   * direto pela pasta (ex.: a Apostila aprimorada) e leu nele depois, a leitura de hoje passa sozinha
   * a usar esse PDF: progresso, tempo e grifos aparecem no painel. Nada é apagado: o progresso do PDF
   * anterior fica guardado, e o botão "Trocar PDF" do painel desfaz a troca quando quiser. */
  let avisoSeguir = 0;
  function seguirPdfLido() {
    if (!DOCS || !Object.keys(DOCS).length) return 0;
    const porAp = {};
    const add = (chave, docId, c, nome) => { if (!chave || !docId) return; const l = porAp[chave] || (porAp[chave] = []); if (!l.some((x) => x.docId === docId)) l.push({ docId, c, nome }); };
    /* só apostila aprimorada / PDF original / PDF sem tipo — bizuário, matriz, caderno TEC e resumão não substituem a leitura */
    Object.values(C.arquivos).forEach((e) => { if (e && e.ap && ehPdf(e.n) && (e.tipo in ORD_TIPO)) add(e.ap, idDoc(e.c), e.c, e.n); });
    /* PDFs que você mesmo adicionou ao leitor, marcados com a matéria e o tópico da apostila */
    const lista = apostilas().slice(); leiturasDeHoje().forEach((x) => { if (!lista.some((a) => a.chave === x.ap.chave)) lista.push(x.ap); });
    Object.values(DOCS).forEach((d) => {
      if (!d || d.excluido || !d.docId || /^dd-/.test(d.docId) || !d.topico) return;
      const ap = lista.find((a) => norm(a.nome) === norm(d.topico) && (!d.materia || norm(a.materia) === norm(d.materia)));
      if (ap) add(ap.chave, d.docId, null, d.nome || d.docId);
    });
    const trocas = [];
    Object.keys(porAp).forEach((chave) => {
      const ap = lista.find((a) => a.chave === chave); if (!ap) return;
      const v = vinculoDe(ap); if (!v) return;
      const manual = C.vinculos[chave] && !C.vinculos[chave].del ? C.vinculos[chave] : null;
      const base = Math.max(prog(v.docId).ultima || 0, manual ? Number(manual.em || 0) : 0);
      let melhor = null, ult = base;
      porAp[chave].forEach((x) => { if (x.docId === v.docId) return; const u = prog(x.docId).ultima || 0; if (u > ult) { ult = u; melhor = x; } });
      if (!melhor) return;
      C.vinculos[chave] = { docId: melhor.docId, c: melhor.c, nome: melhor.nome, em: agora(), seguiu: v.docId };
      trocas.push(melhor.nome);
    });
    if (trocas.length) {
      gravar();
      if (agora() - avisoSeguir > 5000) { avisoSeguir = agora(); aviso('Leitura de hoje agora usa o PDF que você está lendo: ' + trocas.join(' · '), 6000); }
    }
    return trocas.length;
  }

  /* ------------------------------------------------------------------ abrir a leitura */
  async function lerApostila(chave) {
    if (!window.LeitorPDF) { aviso('O leitor de PDF ainda está carregando. Tente de novo em instantes.'); return; }
    const ap = apPorChave(chave) || leiturasDeHoje().map((x) => x.ap).find((a) => a.chave === chave);
    if (!ap) return;
    const v = vinculoDe(ap);
    if (!v) { abrirSeletor(chave); return; }
    if (v.auto || !C.vinculos[chave]) { C.vinculos[chave] = { docId: v.docId, c: v.c, nome: v.nome, em: agora() }; gravar(); }
    const P = await infoPasta();
    const pastaOk = !!(P.handle && P.perm === 'granted' && v.c);
    window.LeitorPDF.abrir({
      docId: v.docId, nome: v.nome, titulo: ap.nome, origem: window.LeitorPDF.origemDoNome ? window.LeitorPDF.origemDoNome(v.nome || '') : 'pasta',
      materia: ap.materia, topico: ap.nome, metaTexto: metaTexto(ap),
      obterArquivo: pastaOk ? () => obterArquivo(v.c) : null
    });
  }
  async function lerArquivo(fid) {
    const e = C.arquivos[fid]; if (!e) return;
    if (!ehPdf(e.n)) {
      const f = await tentar(() => obterArquivo(e.c));
      if (!f) { aviso('Arquivo disponível só no computador com a pasta conectada.'); return; }
      const url = URL.createObjectURL(/\.csv$/i.test(e.n) ? new Blob([await f.text()], { type: 'text/plain;charset=utf-8' }) : f);
      window.open(url, '_blank'); setTimeout(() => URL.revokeObjectURL(url), 120000); return;
    }
    const k = Object.keys(C.vinculos).find((x) => { const v = C.vinculos[x]; return v && v.c && fidDe(v.c) === fid; });
    if (k) { lerApostila(k); return; }
    const ap = e.ap ? apPorChave(e.ap) : null;
    const P = await infoPasta();
    window.LeitorPDF.abrir({ docId: idDoc(e.c), nome: e.n, origem: window.LeitorPDF.origemDoNome(e.n), materia: ap ? ap.materia : '', topico: ap ? ap.nome : '', obterArquivo: P.handle && P.perm === 'granted' ? () => obterArquivo(e.c) : null });
  }

  /* ------------------------------------------------------------------ pendências */
  const CATS = [
    ['falta', 'Arquivos que precisam ser adicionados', 'Apostilas do cronograma (até a próxima semana) sem PDF na pasta Dedicação Delta'],
    ['nid', 'Materiais não identificados', 'Arquivos da pasta que a plataforma não conseguiu ligar a um tópico'],
    ['reorg', 'Apostilas e materiais a organizar', 'Fora da pasta Matéria › Tópico. Nada é movido sem você pedir'],
    ['alt', 'Materiais atualizados na pasta', 'O arquivo mudou depois de catalogado; o progresso de leitura foi mantido'],
    ['ver', 'Versões a conferir', 'Mais de uma versão do mesmo material ou apostila aprimorada nova'],
    ['dup', 'Arquivos duplicados', 'Mesmo conteúdo em mais de um lugar. A plataforma não apaga: remova a cópia que não quiser']
  ];
  function pendencias() {
    const out = []; const A = apostilas(); const arqs = Object.values(C.arquivos);
    const add = (cat, id, titulo, det, acoes) => { const st = C.pend[id]; if (st && (st.st === 'ignorado' || st.st === 'resolvido')) return; out.push({ cat, id, titulo, det, acoes }); };
    if (C.analiseEm) {
      const sa = semanaAtual();
      A.filter((ap) => !ap.lei && !ap.revisao && ap.semana && ap.semana <= sa + 1 && !vinculoDe(ap)).forEach((ap) => add('falta', 'falta:' + ap.chave, ap.nome, ap.materia + ' · ' + (window.rotuloSemana ? window.rotuloSemana(ap.semana) : 'Semana ' + ap.semana) + ' · nenhum PDF encontrado', [['vincular', ap.chave, 'Vincular PDF']]));
      arqs.filter((e) => !e.ap && e.tipo !== 'l' && e.tipo !== 'r' && /^(pdf|docx?|xlsx?|csv|pptx?)$/.test(e.ext || '')).forEach((e) => add('nid', 'nid:' + fidDe(e.c), e.n, e.c.slice(0, -1).join(' › ') || 'raiz da pasta', [['atribuir', fidDe(e.c)], ['abrir', fidDe(e.c), 'Abrir']]));
      arqs.forEach((e) => { const d = destinoSugerido(e); if (d) add('reorg', 'reorg:' + fidDe(e.c), e.n, e.c.slice(0, -1).join(' › ') + ' → ' + d.slice(0, -1).join(' › '), [['organizar', fidDe(e.c), 'Organizar'], ['abrir', fidDe(e.c), 'Abrir']]); });
      Object.keys(C.alterados || {}).forEach((fid) => { const a = C.alterados[fid], e = C.arquivos[fid]; if (!e) return; add('alt', 'alt:' + fid + ':' + a.m, e.n, 'Atualizado em ' + dataHora(a.m) + (a.pgAntes && e.pg && a.pgAntes !== e.pg ? ' · páginas: ' + a.pgAntes + ' → ' + e.pg : '') + ' · progresso de leitura mantido', [['ok', 'alt:' + fid + ':' + a.m, 'Conferido'], ['abrir', fid, 'Abrir']]); });
      A.forEach((ap) => {
        const cs = Object.values(C.arquivos).filter((e) => e.ap === ap.chave && e.tipo === 'a' && ehPdf(e.n));
        const hs = new Set(cs.map((e) => e.h || (e.t + ':' + e.m)));
        if (cs.length > 1 && hs.size > 1) add('ver', 'ver:' + ap.chave + ':' + cs.map((e) => e.m).sort().join('.'), ap.nome, cs.length + ' versões da Apostila aprimorada: ' + cs.map((e) => e.n + ' (' + dataHora(e.m) + ')').join(' · ') + '. A leitura usa a vinculada; confira qual é a atual.', [['vincular', ap.chave, 'Escolher PDF']]);
        const v = C.vinculos[ap.chave];
        const vf = v && v.c ? C.arquivos[fidDe(v.c)] : null;
        if (vf && vf.tipo === 'o' && cs.length) add('ver', 'apr:' + ap.chave + ':' + cs[0].m, ap.nome, 'Chegou a Apostila aprimorada (' + cs[0].n + '). Sua leitura está no PDF original.', [['usarapr', ap.chave + '|' + fidDe(cs[0].c), 'Ler a aprimorada'], ['ok', 'apr:' + ap.chave + ':' + cs[0].m, 'Manter o original']]);
      });
      const porH = {}; arqs.forEach((e) => { if (e.h && e.hm === e.m) (porH[e.h] = porH[e.h] || []).push(e); });
      Object.keys(porH).forEach((h) => { const g = porH[h]; if (g.length < 2) return; add('dup', 'dup:' + h + ':' + g.length, g[0].n, g.length + ' cópias iguais: ' + g.map((e) => e.c.join(' › ')).join('  |  '), [['ok', 'dup:' + h + ':' + g.length, 'Manter assim']]); });
    }
    return out;
  }
  function contarPendencias() { const a = pendencias().length; const b = Number(tentar(() => window.pmatPendentes && window.pmatPendentes()) || 0); return { arquivos: a, materiais: b, total: a + b }; }
  function atualizarSelo() {
    const b = $('nav-area-apostilas'); if (!b) return;
    const n = tentar(contarPendencias) || { arquivos: 0 };
    let s = b.querySelector('.ap-selo');
    if (!n.arquivos) { if (s) s.remove(); return; }
    if (!s) { s = document.createElement('span'); s.className = 'ap-selo'; b.appendChild(s); }
    s.textContent = n.arquivos > 99 ? '99+' : String(n.arquivos);
    s.title = n.arquivos + ' pendências de arquivos na pasta Dedicação Delta';
  }

  /* ------------------------------------------------------------------ seletor de PDF */
  let SEL = null;
  function abrirSeletor(chave) {
    instalarCss();
    const ap = apPorChave(chave) || leiturasDeHoje().map((x) => x.ap).find((a) => a.chave === chave);
    if (!ap) return;
    SEL = { chave, ap, filtro: '' };
    let f = $('apSel');
    if (!f) {
      f = document.createElement('div'); f.id = 'apSel'; f.className = 'ap-fundo'; f.hidden = true;
      document.body.appendChild(f);
      f.addEventListener('click', async (e) => {
        if (e.target === f || e.target.closest('[data-sel-fechar]')) { f.hidden = true; return; }
        const a = e.target.closest('[data-sel-arq]'); if (a) { escolherArquivo(a.getAttribute('data-sel-arq')); return; }
        const d = e.target.closest('[data-sel-doc]'); if (d) { escolherDoc(d.getAttribute('data-sel-doc')); return; }
        if (e.target.closest('[data-sel-local]')) { $('apSelArq').click(); return; }
        if (e.target.closest('[data-sel-tirar]')) { const v = C.vinculos[SEL.chave]; if (v) { C.vinculos[SEL.chave] = { del: true, em: agora() }; gravar(); } f.hidden = true; redesenhar(); }
      });
      f.addEventListener('input', (e) => { if (e.target.id === 'apSelBusca') { SEL.filtro = e.target.value; desenharSeletor(); } });
      f.addEventListener('change', async (e) => {
        if (e.target.id !== 'apSelArq' || !e.target.files || !e.target.files[0]) return;
        const arq = e.target.files[0]; e.target.value = '';
        if (!window.LeitorPDF || !window.LeitorPDF.registrar) return;
        aviso('Salvando "' + arq.name + '" na sua conta…', 6000);
        const docId = 'ap-' + norm(SEL.chave).replace(/ /g, '-').slice(0, 80) + '-' + arq.size;
        const est = await window.LeitorPDF.registrar({ docId, arquivo: arq, nome: arq.name, origem: 'usuario', materia: SEL.ap.materia, topico: SEL.ap.nome });
        if (est) { C.vinculos[SEL.chave] = { docId, c: null, nome: arq.name, em: agora() }; gravar(); f.hidden = true; atualizarDocs(true); aviso('PDF vinculado à apostila'); }
      });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !f.hidden) { e.preventDefault(); f.hidden = true; } });
    }
    f.innerHTML = '<div class="ap-dlg" role="dialog" aria-modal="true" aria-labelledby="apSelT"><div style="display:flex;gap:10px;align-items:flex-start"><div style="flex:1;min-width:0"><h2 id="apSelT">PDF da apostila</h2><div class="ap-sub">' + esc(ap.nome) + ' · ' + esc(ap.materia) + '</div></div><button type="button" class="ap-btn sm" data-sel-fechar="1">Fechar</button></div>' +
      '<input type="search" id="apSelBusca" class="ap-busca" style="width:100%;max-width:none;margin:0 0 6px" placeholder="Buscar pelo nome do arquivo ou pasta" aria-label="Buscar PDF">' +
      '<input type="file" id="apSelArq" accept="application/pdf,.pdf" hidden><div id="apSelCorpo"></div></div>';
    f.hidden = false;
    desenharSeletor();
    atualizarDocs(true).then(desenharSeletor);
    setTimeout(() => { const b = $('apSelBusca'); if (b) b.focus(); }, 30);
  }
  function desenharSeletor() {
    const el = $('apSelCorpo'); if (!el || !SEL) return;
    const ap = SEL.ap, q = norm(SEL.filtro);
    const atual = C.vinculos[ap.chave] && !C.vinculos[ap.chave].del ? C.vinculos[ap.chave] : null;
    const pdfs = Object.values(C.arquivos).filter((e) => ehPdf(e.n)).map((e) => ({ e, s: pontuar(ap, norm(e.c.slice(1).join(' ')), leisDoTexto(e.c.join(' ')), e.cod) + (e.ap === ap.chave ? 1 : 0) }))
      .filter((x) => !q || norm(x.e.c.join(' ')).includes(q)).sort((a, b) => b.s - a.s || a.e.n.localeCompare(b.e.n, 'pt')).slice(0, 40);
    let h = '';
    if (atual) h += '<div class="ap-opc"><div><b>Vinculado agora: ' + esc(atual.nome || atual.docId) + '</b><small>' + (atual.c ? esc(atual.c.slice(0, -1).join(' › ')) : 'arquivo da sua conta') + '</small></div><button type="button" class="ap-btn sm" data-sel-tirar="1">Desvincular</button></div>';
    h += '<div class="ap-cat"><h3>Pasta Dedicação Delta<span>' + (C.analiseEm ? Object.values(C.arquivos).filter((e) => ehPdf(e.n)).length + ' PDFs' : 'ainda não analisada') + '</span></h3></div>';
    h += pdfs.length ? pdfs.map(({ e }) => '<div class="ap-opc"><div><b>' + esc(e.n) + '</b><small>' + esc(e.c.slice(0, -1).join(' › ') || 'raiz') + (e.pg ? ' · ' + e.pg + ' págs.' : '') + (e.ap === ap.chave ? ' · identificado para este tópico' : '') + (() => { const pr = prog(idDoc(e.c)); return pr.max ? ' · <b>você leu até a pág. ' + pr.max + '</b>' : ''; })() + '</small></div><button type="button" class="ap-btn sm' + (e.ap === ap.chave ? ' pri' : '') + '" data-sel-arq="' + esc(fidDe(e.c)) + '">Usar este</button></div>').join('') : '<div class="ap-vazio">Nenhum PDF da pasta' + (q ? ' com esse nome' : ' catalogado ainda: conecte a pasta na aba Apostilas') + '.</div>';
    const docs = Object.values(DOCS).filter((d) => d && !d.excluido && d.docId && !/^dd-/.test(d.docId) && (!q || norm([d.nome, d.topico].join(' ')).includes(q))).slice(0, 20);
    if (docs.length) h += '<div class="ap-cat"><h3>Biblioteca do leitor<span>' + docs.length + '</span></h3></div>' + docs.map((d) => '<div class="ap-opc"><div><b>' + esc(d.nome || d.docId) + '</b><small>' + esc([d.materia, d.topico].filter(Boolean).join(' · ') || 'PDF adicionado por você') + '</small></div><button type="button" class="ap-btn sm" data-sel-doc="' + esc(d.docId) + '">Usar este</button></div>').join('');
    h += '<div class="ap-opc"><div><b>Escolher um PDF deste aparelho</b><small>Fica salvo na sua conta e abre em qualquer aparelho</small></div><button type="button" class="ap-btn sm" data-sel-local="1">Escolher arquivo</button></div>';
    el.innerHTML = h;
  }
  function escolherArquivo(fid) {
    const e = C.arquivos[fid]; if (!e || !SEL) return;
    const ant = C.vinculos[SEL.chave];
    const docId = idDoc(e.c);
    if (ant && !ant.del && ant.docId !== docId && prog(ant.docId).max > 0 && !confirm('A leitura desta apostila está no PDF "' + (ant.nome || '') + '". Ao trocar, o novo PDF começa do ponto em que você já tiver lido nele (o progresso do anterior fica guardado). Trocar?')) return;
    C.vinculos[SEL.chave] = { docId, c: e.c, nome: e.n, em: agora() };
    delete C.pend['falta:' + SEL.chave];
    gravar(); $('apSel').hidden = true; redesenhar(); aviso('PDF vinculado: ' + e.n);
  }
  function escolherDoc(docId) {
    const d = DOCS[docId]; if (!d || !SEL) return;
    C.vinculos[SEL.chave] = { docId, c: null, nome: d.nome || docId, em: agora() };
    gravar(); $('apSel').hidden = true; redesenhar(); aviso('PDF vinculado: ' + (d.nome || docId));
  }

  /* ------------------------------------------------------------------ aviso */
  function aviso(txt, ms) {
    let a = $('apAviso');
    if (!a) { a = document.createElement('div'); a.id = 'apAviso'; a.setAttribute('role', 'status'); a.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9900;max-width:min(640px,92vw);padding:11px 16px;border-radius:12px;background:#121725;color:#EEF1F7;font-size:13.5px;box-shadow:0 12px 30px rgba(0,0,0,.35);transition:opacity .25s'; document.body.appendChild(a); }
    a.textContent = txt; a.style.opacity = '1'; a.hidden = false;
    clearTimeout(a.__t); a.__t = setTimeout(() => { a.style.opacity = '0'; setTimeout(() => { a.hidden = true; }, 260); }, ms || 3800);
  }

  /* =====================================================================================
   * LEITURA DE HOJE · PAINEL ÚNICO (09/12, pedido do Cruz)
   * Em vez de vários números soltos, um painel com o que importa, nesta ordem:
   *   1) Situação: no ritmo / atrasado / adiantado / meta concluída (pelos pomodoros da agenda do Paizão);
   *   2) Meta · Lidas (%) · Faltam · Previsão para terminar;
   *   3) Páginas de cada pomodoro (a meta dividida automaticamente pelos pomodoros de leitura do dia);
   *   4) Rodapé discreto: média por página, tempo de hoje e total, página do PDF.
   * ===================================================================================== */
  const PZ = { em: 0, tarefas: [], sessoes: [], cfg: { focoMin: 25, pausaCurtaMin: 5 }, carregando: null };
  function carregarPaizao() {
    if (PZ.carregando || Date.now() - PZ.em < 60000) return PZ.carregando;
    const c = cli(); if (!c) return null;
    PZ.carregando = (async () => {
      try {
        const h = hojeCal();
        const [rt, rc, rs] = await Promise.all([
          c.from('exec_tarefas').select('id,titulo,horario,pomodoros_est,estimado_min,leitura,status,dividida,parte_de,modo_tempo,tipo,data_programada,na_bandeja').eq('excluida', false).or('data_programada.eq.' + h + ',and(data_programada.eq.' + DIA_ESTUDO.amanha(h) + ',horario.lt."03:00")').in('tipo', ['leitura_pdf', 'revisao']).limit(200),
          c.from('exec_config').select('dados').maybeSingle(),
          /* (09/12) pomodoros JÁ FEITOS hoje (o "mais um pomodoro" do Paizão soma aqui) */
          c.from('exec_sessoes').select('tarefa_id,inicio,fim,concluida').eq('data', h).eq('fase', 'foco').eq('excluida', false).limit(500)
        ]);
        if (!rt.error) PZ.tarefas = (rt.data || []).map((t) => DIA_ESTUDO.bloco(t, h)).filter((t) => t.data_programada === h);
        if (rc && !rc.error && rc.data && rc.data.dados) PZ.cfg = Object.assign({ focoMin: 25, pausaCurtaMin: 5 }, rc.data.dados);
        if (rs && !rs.error) PZ.sessoes = (rs.data || []).filter((x) => x && x.concluida && x.tarefa_id);
        PZ.em = Date.now();
      } catch (e) { /* sem conexão: segue sem a agenda */ }
      finally { PZ.carregando = null; PZ.em = Date.now(); }
      redesenhar(); tentar(() => window.L2Cron && window.L2Cron.render && window.L2Cron.render());
    })();
    return PZ.carregando;
  }
  window.addEventListener('paizao-dados', () => { PZ.em = 0; }); /* (28/12) o Paizão mudou: relê os pomodoros da leitura */
  const minDe = (hhmm) => { const [a, b] = String(hhmm || '').split(':').map(Number); return (a || 0) * 60 + (b || 0); };
  const horaDe = (min) => String(Math.floor(min / 60) % 24).padStart(2, '0') + ':' + String(Math.round(min % 60)).padStart(2, '0');
  const minDoDia = (iso) => DIA_ESTUDO.minutos(new Date(iso).getTime()) + new Date(iso).getSeconds() / 60;
  /** Pomodoros de leitura de hoje (agenda do Paizão) desta apostila, em ordem: [{ini, fim, feito, pIni, pFim, k, n}].
   *  (09/12, pedido do Cruz: "tem que ser como está na agenda do Paizão")
   *  - Cada parte da agenda (manhã/tarde…) vale o MAIOR entre os pomodoros planejados e os já feitos
   *    (ex.: manhã planejada com 1, mas você fez 2 → conta 2).
   *  - Se a tarefa original foi dividida, o total nunca fica abaixo dos pomodoros dela (ex.: 4 = 2 manhã + 2 tarde):
   *    o que faltar vai para a última parte ainda aberta.
   *  - Os já feitos usam o horário real; os que faltam seguem o horário da agenda.
   *  - pIni/pFim: as páginas que a agenda deu àquela parte (a leitura de cada parte é repartida pelos pomodoros dela). */
  function pomodorosDoDia(st) {
    carregarPaizao();
    const alvo = norm(st.nome);
    const casa = (t) => norm(t.leitura && t.leitura.material) === alvo || norm(t.titulo).indexOf(alvo) >= 0;
    const c = PZ.cfg, out = [];
    const sessDe = (id) => PZ.sessoes.filter((x) => x.tarefa_id === id).sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)));
    /* (17/12) também as leituras de hoje ainda sem horário (remarcadas ou na bandeja do dia): os pomodoros batem com o Paizão antes de você posicionar */
    const ts = PZ.tarefas.filter((t) => !t.dividida && casa(t)).sort((a, b) => (a.horario ? 0 : 1) - (b.horario ? 0 : 1) || String(a.horario || '').localeCompare(String(b.horario || '')));
    const planos = ts.map((t) => {
      const livre = t.modo_tempo === 'livre';
      const est = livre ? 1 : Math.max(1, Number(t.pomodoros_est || Math.round((Number(t.estimado_min || 25) + c.pausaCurtaMin) / (c.focoMin + c.pausaCurtaMin)) || 1));
      const ss = sessDe(t.id);
      return { t, livre, ss, n: livre ? 1 : Math.max(est, ss.length) };
    });
    /* piso: os pomodoros da tarefa original que foi dividida */
    const pais = {};
    planos.forEach((pl) => { if (pl.t.parte_de) (pais[pl.t.parte_de] = pais[pl.t.parte_de] || []).push(pl); });
    Object.keys(pais).forEach((id) => {
      const pai = PZ.tarefas.find((x) => x.id === id && x.dividida);
      const alvoN = pai ? Number(pai.pomodoros_est || 0) : 0;
      const soma = pais[id].reduce((a, pl) => a + pl.n, 0);
      if (alvoN > soma) {
        const abertas = pais[id].filter((pl) => pl.t.status !== 'concluida' && !pl.livre);
        const ult = abertas[abertas.length - 1];
        if (ult) ult.n += alvoN - soma;
      }
    });
    planos.forEach(({ t, livre, ss, n }) => {
      const dur = livre ? Number(t.estimado_min || c.focoMin) : c.focoMin;
      const L = t.leitura || {};
      const pIni = Number(L.pagina_inicial || 0), pFim = Number(L.pagina_final || 0);
      const semHora = !t.horario;
      let ini = semHora ? null : minDe(t.horario);
      for (let k = 0; k < n; k++) {
        const s = ss[k];
        if (s) {
          const a = minDoDia(s.inicio), b = s.fim ? minDoDia(s.fim) : a + dur;
          /* (14/12) instante real em que o pomodoro terminou: serve para saber em que página você estava */
          const fimMs = s.fim ? Date.parse(s.fim) : (Date.parse(s.inicio) + dur * 60000);
          out.push({ ini: a, fim: b, feito: true, pIni, pFim, k, n, tid: t.id, fimMs: Number.isFinite(fimMs) ? fimMs : 0 });
          ini = ini == null ? b + c.pausaCurtaMin : Math.max(ini + dur + c.pausaCurtaMin, b + c.pausaCurtaMin);
        }
        else if (ini == null) out.push({ ini: null, fim: null, feito: false, pIni, pFim, k, n, tid: t.id });
        else { out.push({ ini, fim: ini + dur, feito: false, pIni, pFim, k, n, tid: t.id }); ini += dur + c.pausaCurtaMin; }
      }
    });
    return out;
  }
  const repartir = (total, k) => Array.from({ length: Math.max(1, k) }, (_, i) => Math.floor(total / Math.max(1, k)) + (i < total % Math.max(1, k) ? 1 : 0));

  /** Números da leitura de hoje de uma apostila (tudo em páginas do PDF). */
  function numerosHoje(st, de, ate, pr) {
    const plan = Number(st.paginas || 0);
    const ini = de ? mapear(de, plan, pr.total) : 1, fim = ate ? mapear(ate, plan, pr.total) : (pr.total || 0);
    const meta = Math.max(0, fim - ini + 1);
    const lidas = Math.max(0, Math.min(meta, pr.max - (ini - 1)));
    const faltam = Math.max(0, meta - lidas);
    const media = pr.media || mediaGlobal();
    const agoraMin = DIA_ESTUDO.minutos();
    const pomos = pomodorosDoDia(st);
    const estimado = !pomos.length && media && meta ? Math.max(1, Math.round(meta * media / 60000 / (PZ.cfg.focoMin || 25))) : 0;
    const nP = pomos.length || estimado || 1;
    /* (14/12, pedido do Cruz) DIVISÃO PROPORCIONAL DO DIA INTEIRO, com reajuste contínuo.
     *  - Plano: o total de páginas do dia dividido igualmente por TODOS os pomodoros de leitura do dia
     *    (não mais por parte da agenda manhã/tarde, que gerava 16 / 5 / 5 / 4).
     *  - Reajuste: cada pomodoro já feito mostra as páginas que você leu nele; os que faltam dividem
     *    igualmente o que falta A PARTIR DA PÁGINA EM QUE VOCÊ PAROU no fim do último pomodoro feito.
     *    Atrasou 6 com 3 pomodoros pela frente → +2 em cada; adiantou 6 → −2 em cada.
     *  - A situação (no ritmo / atrasado / adiantado) continua medida contra o plano igualitário original. */
    const plano = repartir(meta, nP);
    /* página em que você estava num instante t (pelo histórico do leitor) */
    const paginaEm = (t) => {
      let p = ini - 1;
      (pr.sessoes || []).forEach((h) => {
        const a = Number(h.ini || 0), b = Number(h.fim || a);
        if (!a || a >= t) return;
        const pi = Number(h.pIni || 0), pf = Number(h.pFim || 0);
        const pg = b <= t ? pf : Math.round(pi + (pf - pi) * (t - a) / Math.max(1, b - a));
        if (pg > p) p = pg;
      });
      return Math.min(fim, Math.max(ini - 1, Math.min(p, Number(pr.max || 0))));
    };
    let faixas, reajustado = false, resto = meta, abertosN = nP;
    if (!pomos.length) {
      let d0 = ini; faixas = plano.map((q, k) => { const f = { n: k + 1, de: d0, ate: d0 + q - 1, q, hora: '', feito: false }; d0 += q; return f; });
    } else {
      const feitos = pomos.filter((pm) => pm.feito && pm.fimMs).sort((a, b) => a.fimMs - b.fimMs);
      /* sem histórico do leitor hoje (ex.: posição ajustada à mão): vale a página atual no último pomodoro feito */
      const temHist = (pr.sessoes || []).some((h) => h && h.ini && ymd(DIA_ESTUDO.agora(h.ini)) === hojeCal());
      const real = new Map(); let ant = ini - 1;
      feitos.forEach((pm, j) => {
        let at = paginaEm(pm.fimMs);
        if (!temHist && j === feitos.length - 1) at = Math.min(fim, Math.max(ini - 1, Number(pr.max || 0)));
        at = Math.max(ant, at);
        real.set(pm, { de: ant + 1, ate: at }); ant = at;
      });
      const abertos = pomos.filter((pm) => !real.has(pm));
      resto = Math.max(0, fim - ant); abertosN = abertos.length; reajustado = feitos.length > 0;
      const cotas = repartir(resto, abertos.length || 1);
      let d0 = ant + 1, j = 0;
      faixas = pomos.map((pm, k) => {
        const r = real.get(pm);
        const faixaH = (pm) => (pm.ini == null ? '' : horaDe(pm.ini) + (pm.fim != null ? '–' + horaDe(pm.fim) : ''));
        if (r) return { n: k + 1, de: r.de, ate: r.ate, q: Math.max(0, r.ate - r.de + 1), hora: faixaH(pm), feito: true, real: true };
        const q = cotas[j++] || 0; const f = { n: k + 1, de: d0, ate: d0 + q - 1, q, hora: faixaH(pm), feito: false }; d0 += q; return f;
      });
    }
    faixas = faixas.filter((f) => f.real || f.q > 0);
    const porPom = abertosN ? Math.round(resto / abertosN) : 0;
    let esperado = null;
    if (pomos.length) {
      esperado = 0;
      pomos.forEach((pm, k) => { const q = plano[k] || 0; if (pm.feito || (pm.fim != null && agoraMin >= pm.fim)) esperado += q; else if (pm.ini != null && agoraMin > pm.ini) esperado += q * (agoraMin - pm.ini) / (pm.fim - pm.ini); });
      esperado = Math.round(esperado);
      if (!pomos.some((pm) => pm.feito || pm.ini != null)) esperado = null; /* (17/12) nada posicionado na agenda ainda: sem atrasado/adiantado */
    }
    let sit;
    if (meta && lidas >= meta) sit = { cl: 'ok', txt: 'Meta de hoje concluída' };
    else if (esperado == null) sit = { cl: 'neu', txt: lidas ? 'Em andamento' : 'Ainda não começou' };
    else if (lidas - esperado >= 2) sit = { cl: 'adi', txt: 'Adiantado · +' + (lidas - esperado) + ' pág.' };
    else if (esperado - lidas >= 2) sit = { cl: 'atr', txt: 'Atrasado · ' + (esperado - lidas) + ' pág.' };
    else sit = { cl: 'rit', txt: esperado ? 'No ritmo' : (pomos.find((pm) => pm.ini != null) ? 'Começa às ' + horaDe(pomos.find((pm) => pm.ini != null).ini) : 'Ainda não começou') };
    const eta = faltam && media ? faltam * media : 0;
    const ultFim = pomos.filter((pm) => pm.fim != null).pop();
    const fimPlano = ultFim ? horaDe(ultFim.fim) : '';
    return { ini, fim, meta, lidas, faltam, pct: meta ? lidas * 100 / meta : 0, media, eta, faixas, estimado: !pomos.length, esperado, sit, fimPlano, mapeado: ate && ate !== fim, nPomos: nP, porPom, resto, abertosN, reajustado };
  }

  function painelHoje(ap, st, de, ate, feita) {
    const v = vinculoDe(ap);
    if (!v) return '';
    const pr = prog(v.docId, pagsReserva(ap, v));
    const x = numerosHoje(st, de, ate, pr);
    /* (10/12) marcada como lida no cronograma = leitura de hoje concluída, mesmo que o leitor não tenha registrado tudo */
    if (feita && x.sit.cl !== 'ok') x.sit = { cl: 'ok', txt: 'Leitura de hoje concluída' };
    const agoraMin = DIA_ESTUDO.minutos();
    const tile = (r, val, sub, extra) => '<div class="ap-pl-t"><span>' + r + '</span><b>' + val + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + (extra || '') + '</div>';
    const rot = pr.max ? 'Continuar · pág. ' + (pr.atual || pr.max) : 'Começar leitura';
    const chips = x.faixas.map((f) => {
      const feito = f.real || pr.max >= f.ate, vez = !feito && pr.max >= f.de - 1;
      /* (14/12) pomodoro já feito mostra o que você leu nele; os que faltam já vêm reajustados */
      /* (17/12) rótulo por extenso: "Pomodoro 2 · 14:30–14:55 · pág. 9 a 15 · agora" */
      const pagsTxt = f.q > 0 ? 'pág. ' + f.de + (f.ate > f.de ? ' a ' + f.ate : '') : 'sem avanço';
      return '<span class="ap-pl-c' + (feito ? ' feito' : vez ? ' vez' : '') + '"' + (f.real ? ' title="Páginas lidas neste pomodoro"' : '') + '>Pomodoro ' + f.n + (f.hora ? ' · ' + f.hora : '') + ' · <b>' + pagsTxt + '</b>' + (feito ? ' ✓' : vez ? ' · agora' : '') + '</span>';
    }).join('');
    const media = x.porPom || (x.faixas.length ? Math.round(x.meta / x.faixas.length) : 0);
    const rotPomo = x.estimado ? 'Por pomodoro (estimado pela sua média) · ~' + media + ' pág. cada'
      : !x.reajustado ? 'Por pomodoro · dia todo dividido igualmente · ~' + media + ' pág. cada'
      : x.abertosN ? 'Reajustado de onde você parou · faltam ' + x.resto + ' pág. em ' + x.abertosN + (x.abertosN === 1 ? ' pomodoro' : ' pomodoros') + ' · ~' + media + ' pág. cada'
      : (x.resto ? 'Pomodoros do dia feitos · faltam ' + x.resto + ' pág.' : 'Pomodoros do dia feitos');
    return '<div class="ap-pl">' +
      '<div class="ap-pl-top"><span class="ap-pl-st ' + x.sit.cl + '">' + x.sit.txt + '</span>' +
        '<span class="ap-pl-faixa">Meta de hoje: <b>pág. ' + x.ini + ' a ' + x.fim + '</b>' + (x.mapeado ? ' do PDF' : '') + '</span>' +
        '<button type="button" class="ap-btn pri sm" data-ap-ler="' + esc(ap.chave) + '">' + ico('play', 13) + rot + '</button>' +
        /* (10/12) trocar o PDF da leitura sem sair do cronograma */
        '<button type="button" class="ap-btn sm" data-ap-vincular="' + esc(ap.chave) + '" title="Escolher outro PDF para esta leitura (ex.: Apostila aprimorada no lugar do original)">' + ico('link', 13) + 'Trocar PDF</button></div>' +
      '<div class="ap-pl-pdf" title="' + esc(v.nome || v.docId) + '">PDF em uso: <b>' + esc(v.nome || v.docId) + '</b>' + (C.vinculos[ap.chave] && C.vinculos[ap.chave].seguiu ? ' · trocado sozinho porque é o que você está lendo' : '') + '</div>' +
      '<div class="ap-pl-grid">' +
        tile('Meta de hoje', x.meta + ' pág.', '') +
        tile('Já li', x.lidas + ' pág. · ' + Math.round(x.pct) + '%', x.esperado != null && x.sit.cl !== 'ok' ? 'o plano previa ' + x.esperado + ' até agora' : '', '<div class="ap-barra' + (x.sit.cl === 'ok' ? ' ok' : '') + '"><i style="width:' + Math.min(100, x.pct).toFixed(1) + '%"></i></div>') +
        tile('Faltam', x.faltam + ' pág.', x.faltam ? 'para a meta' : 'meta cumprida') +
        tile('Previsão', x.faltam ? (x.eta ? '~' + fmtDur(x.eta) : '—') : 'concluída', x.faltam && x.eta ? 'termina ~' + horaDe(agoraMin + x.eta / 60000) + ' se ler direto' + (x.fimPlano ? ' · plano até ' + x.fimPlano : '') : '') +
      '</div>' +
      (x.faixas.length > 1 || !x.estimado ? '<div class="ap-pl-pomo"><span class="ap-pl-pr">' + rotPomo + '</span><div class="ap-pl-cs">' + chips + '</div></div>' : '') +
      '<div class="ap-pl-rod"><span>Média <b>' + fmtPorPag(x.media) + '</b></span><span>Hoje <b>' + fmtDur(pr.tempoHoje) + '</b></span><span>Total nesta apostila <b>' + fmtDur(pr.tempoTotal) + '</b></span><span>PDF <b>pág. ' + (pr.atual || pr.max || 0) + ' de ' + (pr.total || '?') + '</b></span></div>' +
    '</div>';
  }

  /* ------------------------------------------------------------------ CRONOGRAMA: linha e resumo */
  function htmlLinhaCron(m, p, st, i, de, ate) {
    const ap = apPorChave(chaveAp(m.materia, st.nome)) || { chave: chaveAp(m.materia, st.nome), nome: st.nome, materia: m.materia, paginasPlan: Number(st.paginas || 0) };
    atualizarDocs(false);
    agendarSincronizacao();
    const v = vinculoDe(ap);
    const lei = st.categoria === 'LEI_SECA';
    if (!v) {
      if (lei) return '';
      return '<div class="ap-cron"><span class="ap-cron-txt">' + (C.analiseEm ? 'PDF desta apostila não encontrado na pasta Dedicação Delta.' : 'Conecte a pasta Dedicação Delta na aba Apostilas para ler daqui.') + '</span><button type="button" class="ap-btn sm" data-ap-vincular="' + esc(ap.chave) + '">' + ico('link', 14) + 'Vincular PDF</button></div>';
    }
    return painelHoje(ap, st, de, ate, feitaCel(st, p));
  }
  /* (09/12) o resumo solto do topo saiu: tudo está no painel da apostila */
  function htmlResumoCron() { atualizarDocs(false); return ''; }

  /* =====================================================================================
   * TOTAL DE PÁGINAS = O PDF (09/12). O cronograma guardava o número da trilha (ex.: 58) e a Apostila
   * Aprimorada tem 98: a parte 3/3 aparecia "pág. 39 a 58" e não ia até o fim. Agora, quando a apostila
   * tem PDF vinculado com o número de páginas conhecido, o total do cronograma passa a ser o do PDF:
   * as partes já feitas terminam onde você realmente parou (histórico do leitor) e as pendentes dividem o resto.
   * ===================================================================================== */
  const sincronizados = {};
  let timerSinc = null;
  /* (09/12) DESLIGADO a pedido do Cruz: o total de páginas é o que ele digita no cronograma, não o do PDF. */
  const SINCRONIZAR_PELO_PDF = false;
  function agendarSincronizacao() { if (!SINCRONIZAR_PELO_PDF) return; clearTimeout(timerSinc); timerSinc = setTimeout(() => tentar(sincronizarTotais), 1500); }
  function novaDivisao(m, st, pdf, doc) {
    const n = Math.max(1, Number(m.totalPartes || 1));
    const ps = st.partesStatus || [];
    let k = 0; while (k < n && ps[k] && ps[k].concluida) k++;
    if (k >= n) return null;
    const plan = Number(st.paginas || 0);
    const atuais = Array.from({ length: n }, (_, j) => cotaCel(st, n, j));
    const somaFeitas = atuais.slice(0, k).reduce((a, b) => a + b, 0);
    let feitoAte = 0;
    if (k > 0) {
      const diaK = ((m.detalhesPartes || [])[k] || {}).dataPlanejada || hojeCal();
      const antes = ((doc && doc.historico) || []).filter((h) => h && h.ini && ymd(DIA_ESTUDO.agora(h.ini)) < diaK).map((h) => Number(h.pFim || 0));
      const real = antes.length ? Math.max(...antes) : 0;
      feitoAte = real > 0 ? real : (plan ? Math.round(somaFeitas * pdf / plan) : somaFeitas);
      feitoAte = Math.max(k, Math.min(pdf - (n - k), feitoAte));
    }
    const feitas = [];
    if (k > 0) { let usado = 0; for (let j = 0; j < k; j++) { const q = j === k - 1 ? feitoAte - usado : Math.max(1, Math.round(atuais[j] * feitoAte / Math.max(1, somaFeitas))); feitas.push(q); usado += q; } }
    return feitas.concat(repartir(pdf - feitoAte, n - k));
  }
  async function sincronizarTotais() {
    if (typeof window.lumenSalvarPaginasMeta !== 'function') return;
    for (const m of metas()) {
      if (!m || m.status === 'Concluído') continue;
      const ajustes = [];
      (m.subtopicos || []).forEach((st, i) => {
        if (st.categoria === 'LEI_SECA') return;
        const chave = m.id + '|' + i; if (sincronizados[chave]) return;
        const ap = apPorChave(chaveAp(m.materia, st.nome)); const v = ap && vinculoDe(ap); if (!v) return;
        const doc = DOCS[v.docId]; const pdf = Number((doc && doc.paginas) || 0);
        if (!pdf) return;
        sincronizados[chave] = true;
        if (Math.abs(Number(st.paginas || 0) - pdf) <= 2) return;
        const cotas = novaDivisao(m, st, pdf, doc); if (!cotas) return;
        ajustes.push({ i, total: pdf, cotas });
      });
      if (ajustes.length) { console.info('[Apostilas] total de páginas pelo PDF', m.id, ajustes); await window.lumenSalvarPaginasMeta(m.id, ajustes); }
    }
  }

  /* ------------------------------------------------------------------ ABA APOSTILAS */
  let ABA = 'geral', FILTRO = 'todas', BUSCA = '', ABERTO = {}, CAT_FILTRO = '';
  const ehVisivel = () => { const a = $('area-apostilas'); return !!(a && !a.classList.contains('hidden')); };
  function garantirArea() {
    let a = $('area-apostilas'); if (a) return a;
    const main = $('mainContainerDemaisAreas'); if (!main) return null;
    a = document.createElement('div'); a.id = 'area-apostilas'; a.className = 'l2 hidden';
    main.appendChild(a);
    a.addEventListener('click', aoClicar);
    a.addEventListener('input', (e) => {
      if (e.target.id === 'apBusca') { BUSCA = e.target.value; clearTimeout(e.target.__t); e.target.__t = setTimeout(render, 160); }
    });
    a.addEventListener('change', (e) => {
      const s = e.target.closest('[data-atribuir]'); if (!s) return;
      const fid = s.getAttribute('data-atribuir'); C.manual[fid] = { ap: s.value || '-', em: agora() };
      const ar = C.arquivos[fid]; if (ar) classificar(ar);
      gravar(); render(); atualizarSelo(); aviso(s.value ? 'Material ligado ao tópico' : 'Marcado como sem tópico');
    });
    return a;
  }
  function botaoNav() {
    const nav = document.querySelector('#appHeaderPrincipal nav'); if (!nav || $('nav-area-apostilas')) return !!$('nav-area-apostilas');
    const b = document.createElement('button'); b.type = 'button'; b.id = 'nav-area-apostilas';
    b.className = 'px-3.5 py-1.5 rounded-lg border transition flex items-center gap-1.5 main-area-inactive';
    b.innerHTML = '<span class="lu-nav-rotulo"><svg class="lu-nav-ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + ICO.livro + '</svg><span>Apostilas</span></span>';
    b.onclick = () => window.irParaAreaPrincipal('apostilas');
    const cron = $('nav-area-organizacao');
    if (cron && cron.parentNode === nav) nav.insertBefore(b, cron.nextSibling); else nav.appendChild(b);
    atualizarSelo();
    return true;
  }
  function mostrar() {
    const a = garantirArea(); if (!a) return;
    const main = $('mainContainerDemaisAreas'); if (main) main.classList.remove('hidden');
    ['area-organizacao', 'area-questoes', 'area-cartoes', 'area-desempenho', 'l2-area-hoje', 'l2-area-ajustes', 'l2-area-usuarios'].forEach((id) => { const el = $(id); if (el) el.classList.add('hidden'); });
    a.classList.remove('hidden');
    document.querySelectorAll('#appHeaderPrincipal nav [id^="nav-area-"]').forEach((b) => { const on = b.id === 'nav-area-apostilas'; b.classList.toggle('main-area-active', on); b.classList.toggle('main-area-inactive', !on); });
    render();
    tentar(() => window.scrollTo(0, 0));
    atualizarDocs(true);
    if (agora() - ultimaAnalise > 8000) analisar('aba');
  }
  function esconder() {
    const a = $('area-apostilas'); if (a) a.classList.add('hidden');
    const b = $('nav-area-apostilas'); if (b) { b.classList.remove('main-area-active'); b.classList.add('main-area-inactive'); }
  }
  function instalarRoteador() {
    const f = window.irParaAreaPrincipal;
    if (typeof f !== 'function' || f.__ap || !f.__l2) return false;
    const novo = function (area) {
      if (area === 'apostilas') { mostrar(); return undefined; }
      esconder();
      return f.apply(this, arguments);
    };
    Object.keys(f).forEach((k) => { try { novo[k] = f[k]; } catch (e) { /* ignora */ } });
    novo.__ap = true; novo.__l2 = true;
    window.irParaAreaPrincipal = novo;
    return true;
  }

  function htmlFaixaPasta() {
    const P = PASTA;
    const lido = C.analiseEm ? new Date(C.analiseEm).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : null;
    let h = '<div class="ap-faixa" id="apFaixa">';
    if (!P.suporta) h += '<span class="ap-esp"><span class="ap-ponto"></span>A análise da pasta <b>Dedicação Delta</b> acontece no computador (Chrome ou Edge).' + (lido ? ' Última análise: <b>' + lido + '</b> · ' + C.total + ' arquivos.' : '') + ' A leitura funciona em qualquer aparelho.</span>';
    else if (!P.handle) h += '<span class="ap-esp"><span class="ap-ponto"></span>Conecte a pasta <b>Dedicação Delta</b> para a plataforma analisar e organizar os materiais sozinha.</span><button type="button" class="ap-btn pri sm" data-ap="conectar">' + ico('pasta', 14) + 'Conectar pasta</button>';
    else if (P.perm !== 'granted') h += '<span class="ap-esp"><span class="ap-ponto"></span>Pasta <b>' + esc(P.handle.name) + '</b> conectada. O navegador pede autorização a cada visita (escolha "Permitir em todas as visitas" para a análise ficar automática).' + (lido ? ' Última análise: <b>' + lido + '</b>.' : '') + '</span><button type="button" class="ap-btn pri sm" data-ap="autorizar">Autorizar leitura</button><button type="button" class="ap-btn sm" data-ap="trocar">Trocar pasta</button>';
    else h += '<span class="ap-esp"><span class="ap-ponto ' + (ANALISANDO ? 'giro' : 'on') + '"></span>' + (ANALISANDO ? 'Analisando a pasta <b>' + esc(P.handle.name) + '</b>…' : 'Análise contínua ligada · pasta <b>' + esc(P.handle.name) + '</b>' + (lido ? ' · última análise <b>' + lido + '</b>' : '') + ' · ' + C.total + ' arquivos' + (obsLigado ? ' · mudanças detectadas na hora' : ' · verifica a cada 45 s e ao voltar para o Gestor')) + (erroAnalise ? ' · <b style="color:var(--l2-er)">' + esc(erroAnalise) + '</b>' : '') + '</span><button type="button" class="ap-btn sm" data-ap="analisar"' + (ANALISANDO ? ' disabled' : '') + '>' + ico('atual', 14) + 'Analisar agora</button><button type="button" class="ap-btn sm" data-ap="trocar">Trocar pasta</button>';
    return h + '</div>';
  }
  function redesenharFaixa() { const f = $('apFaixa'); if (f && ehVisivel()) f.outerHTML = htmlFaixaPasta(); }

  function linhaLeitura(ap, extraMeta, faixa, stPag) {
    const v = vinculoDe(ap);
    if (!v) return '<div class="ap-leit"><div class="ap-leit-top"><b>' + esc(ap.nome) + '</b><small>' + esc(ap.materia) + (faixa ? ' · meta de hoje: pág. ' + faixa.de + ' a ' + faixa.ate : '') + '</small><div class="ap-meta">PDF ainda não vinculado</div></div><button type="button" class="ap-btn" data-ap-vincular="' + esc(ap.chave) + '">' + ico('link', 14) + 'Vincular PDF</button></div>';
    const pr = prog(v.docId, pagsReserva(ap, v));
    const alvo = faixa ? mapear(faixa.ate, stPag || ap.paginasPlan, pr.total) : 0;
    const meta = alvo ? (pr.max >= alvo ? '<div class="ap-meta ok">Meta de hoje alcançada</div>' : '<div class="ap-meta">Meta de hoje: pág. ' + faixa.de + ' a ' + faixa.ate + ' · faltam ' + Math.max(0, alvo - pr.max) + ' pág.</div>') : '';
    return '<div class="ap-leit"><div class="ap-leit-top" style="min-width:0"><b>' + esc(ap.nome) + '</b><small>' + esc(ap.materia) + ' · ' + esc(v.nome || '') + (v.auto ? ' · encontrado na pasta' : '') + '</small>' +
      '<div class="ap-barra' + (pr.status === 'Concluída' ? ' ok' : '') + '"><i style="width:' + pr.pct.toFixed(1) + '%"></i></div>' +
      '<div class="ap-nums"><span>Progresso <b>' + pr.max + '/' + (pr.total || '?') + ' páginas</b></span><span>Conclusão <b>' + pctBR(pr.pct) + '</b></span><span>Página atual <b>' + (pr.atual || '—') + '</b></span>' + (pr.total ? '<span>Restantes <b>' + pr.restantes + '</b></span>' : '') + '<span class="ap-status ' + classeStatus(pr.status) + '">' + pr.status + '</span></div>' +
      '<div class="ap-nums" style="margin-top:4px"><span>Hoje <b>' + fmtDur(pr.tempoHoje) + '</b></span><span>Total <b>' + fmtDur(pr.tempoTotal) + '</b></span><span>Média <b>' + fmtPorPag(pr.media) + '</b></span>' + (pr.eta ? '<span>Previsão para terminar <b>~' + fmtDur(pr.eta) + '</b></span>' : '') + '</div>' + meta + (extraMeta || '') +
      '</div><button type="button" class="ap-btn pri" data-ap-ler="' + esc(ap.chave) + '">' + ico('play', 14) + (pr.max ? 'Continuar leitura · pág. ' + (pr.atual || pr.max) : 'Começar leitura') + '</button></div>';
  }
  function kpis() {
    let tot = 0, hoje = 0; Object.values(DOCS).forEach((d) => { if (d && !d.excluido) { tot += somaTempo(d.tempo); hoje += somaTempo(d.tempo, hojeCal()); } });
    const A = apostilas().filter((a) => !a.lei && !a.revisao);
    let and = 0, ok = 0, vin = 0;
    A.forEach((ap) => { const v = vinculoDe(ap); if (!v) return; vin++; const s = prog(v.docId, pagsReserva(ap, v)).status; if (s === 'Concluída') ok++; else if (s === 'Em andamento') and++; });
    const k = (r, v, s) => '<div class="l2-kpi"><span>' + r + '</span><b>' + v + '</b><em>' + s + '</em></div>';
    return '<div class="ap-kpis">' + k('Leitura hoje', fmtDur(hoje), 'tempo efetivo no leitor') + k('Tempo total de leitura', fmtDur(tot), 'todas as apostilas e PDFs') + k('Média por página', fmtPorPag(mediaGlobal()).replace('/pág.', ''), 'tempo efetivo ÷ páginas lidas') + k('Apostilas', and + ' em andamento', ok + ' concluídas · ' + vin + '/' + A.length + ' com PDF') + '</div>';
  }
  function abaGeral() {
    const itens = leiturasDeHoje();
    let h = kpis();
    h += '<section class="ap-card"><h2>Leitura de hoje</h2><p class="ap-sub">Clique em continuar: o leitor abre na página em que você parou e salva sozinho a última página ao sair.</p>';
    agendarSincronizacao();
    h += itens.length ? itens.filter((it) => !(it.ap.lei && !vinculoDe(it.ap))).map((it) => (it.faixa && vinculoDe(it.ap)
      ? '<div class="ap-leit-hoje"><div class="ap-leit-top"><b>' + esc(it.ap.nome) + (it.feita ? ' ✓' : '') + '</b><small>' + esc(it.ap.materia) + (it.feita ? ' · leitura de hoje feita' : '') + '</small></div>' + painelHoje(it.ap, it.st, it.faixa.de, it.faixa.ate, it.feita) + '</div>'
      : linhaLeitura(it.ap, it.feita ? '<div class="ap-meta ok">Leitura de hoje concluída</div>' : '', it.faixa, Number(it.st.paginas || 0)))).join('') || '<div class="ap-vazio">Hoje só tem lei seca programada.</div>' : '<div class="ap-vazio">Nenhuma leitura programada para hoje no cronograma.</div>';
    h += '</section>';
    /* (10/12, pedido do Cruz) "Continue de onde parou" saiu da Visão geral: misturava outras apostilas com a de hoje.
     * As apostilas em andamento continuam na aba "Todas as apostilas". */
    const n = tentar(contarPendencias) || { arquivos: 0, materiais: 0 };
    h += '<section class="ap-card" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center"><div style="flex:1;min-width:240px"><h2>Pendências</h2><p class="ap-sub" style="margin:0">' + n.arquivos + ' de arquivos na pasta · ' + n.materiais + ' tópicos com material pendente (Apostila, Bizuário, Matriz, Cartões)</p></div><button type="button" class="ap-btn" data-aba="pend">Ver pendências</button><button type="button" class="ap-btn" data-aba="pasta">Ver a pasta</button></section>';
    return h;
  }
  function abaTodas() {
    const A = apostilas().filter((a) => !a.revisao && (!a.lei || C.vinculos[a.chave]));
    const q = norm(BUSCA);
    const linhas = A.map((ap) => { const v = vinculoDe(ap); const pr = v ? prog(v.docId, pagsReserva(ap, v)) : null; return { ap, v, pr }; })
      .filter(({ ap, v, pr }) => (!q || norm(ap.nome + ' ' + ap.materia + ' ' + (v ? v.nome : '')).includes(q)) &&
        (FILTRO === 'todas' || (FILTRO === 'sem' ? !v : FILTRO === 'and' ? pr && pr.status === 'Em andamento' : FILTRO === 'nao' ? pr && pr.status === 'Não iniciada' : FILTRO === 'ok' ? pr && pr.status === 'Concluída' : true)));
    const cont = (f) => A.filter((ap) => { const v = vinculoDe(ap); const s = v ? prog(v.docId, pagsReserva(ap, v)).status : null; return f === 'sem' ? !v : f === 'and' ? s === 'Em andamento' : f === 'nao' ? s === 'Não iniciada' : f === 'ok' ? s === 'Concluída' : true; }).length;
    let h = '<section class="ap-card"><div class="ap-chips" role="group" aria-label="Filtrar apostilas">' + [['todas', 'Todas'], ['and', 'Em andamento'], ['nao', 'Não iniciadas'], ['ok', 'Concluídas'], ['sem', 'Sem PDF']].map(([v, r]) => '<button type="button" class="ap-chip" data-filtro="' + v + '" aria-pressed="' + (FILTRO === v) + '">' + r + '<small>' + cont(v) + '</small></button>').join('') +
      '<input type="search" id="apBusca" class="ap-busca" placeholder="Buscar apostila, matéria ou arquivo" value="' + esc(BUSCA) + '" aria-label="Buscar apostila"></div>';
    if (!linhas.length) return h + '<div class="ap-vazio">Nada encontrado.</div></section>';
    h += '<div class="ap-rol"><table class="ap-tab" style="min-width:1040px"><thead><tr><th class="esq">Apostila</th><th>Progresso</th><th>Conclusão</th><th>Pág. atual</th><th>Restantes</th><th>Tempo total</th><th>Média</th><th>Previsão</th><th>Status</th><th></th></tr></thead><tbody>';
    let sem = -1;
    linhas.forEach(({ ap, v, pr }) => {
      if (ap.semana !== sem) { sem = ap.semana; h += '<tr class="ap-grupo"><td colspan="10">' + esc((window.rotuloSemana ? window.rotuloSemana(sem) : 'Semana ' + sem)) + '</td></tr>'; }
      if (!v) { h += '<tr><td class="esq ap-nome"><b>' + esc(ap.nome) + '</b><small>' + esc(ap.materia) + (ap.paginasPlan ? ' · ' + ap.paginasPlan + ' págs. no cronograma' : '') + '</small></td><td colspan="7" style="color:var(--lu-txt3)">PDF não encontrado na pasta</td><td><span class="ap-status sem">Sem PDF</span></td><td><button type="button" class="ap-btn sm" data-ap-vincular="' + esc(ap.chave) + '">Vincular</button></td></tr>'; return; }
      const aberto = !!ABERTO[ap.chave];
      h += '<tr><td class="esq ap-nome"><b>' + esc(ap.nome) + '</b><small>' + esc(ap.materia) + ' · ' + esc(v.nome || '') + '</small></td>' +
        '<td><b>' + pr.max + '/' + (pr.total || '?') + '</b><div class="ap-barra' + (pr.status === 'Concluída' ? ' ok' : '') + '"><i style="width:' + pr.pct.toFixed(1) + '%"></i></div></td><td>' + pctBR(pr.pct) + '</td><td>' + (pr.atual || '—') + '</td><td>' + (pr.total ? pr.restantes : '—') + '</td><td>' + fmtDur(pr.tempoTotal) + '</td><td>' + fmtPorPag(pr.media) + '</td><td>' + (pr.eta ? '~' + fmtDur(pr.eta) : '—') + '</td>' +
        '<td><span class="ap-status ' + classeStatus(pr.status) + '">' + pr.status + '</span></td>' +
        '<td style="white-space:nowrap"><button type="button" class="ap-btn sm pri" data-ap-ler="' + esc(ap.chave) + '">' + (pr.max ? 'Continuar' : 'Começar') + '</button> <button type="button" class="ap-lnk" data-ap-hist="' + esc(ap.chave) + '" aria-expanded="' + aberto + '">' + (aberto ? 'Fechar' : 'Histórico') + '</button> <button type="button" class="ap-lnk" data-ap-vincular="' + esc(ap.chave) + '">Trocar PDF</button></td></tr>';
      if (aberto) h += '<tr><td colspan="10" class="esq">' + htmlSessoes(pr.sessoes) + '</td></tr>';
    });
    h += '</tbody></table></div></section>';
    /* outros PDFs lidos no leitor, fora das apostilas do cronograma */
    const vinc = new Set(Object.values(C.vinculos).filter((v) => v && !v.del).map((v) => v.docId));
    apostilas().forEach((ap) => { const v = vinculoDe(ap); if (v) vinc.add(v.docId); });
    const outros = Object.values(DOCS).filter((d) => d && !d.excluido && d.docId && !vinc.has(d.docId) && (somaTempo(d.tempo) > 0 || (d.posicao || {}).pagina > 1)).sort((a, b) => Number(b.ts || 0) - Number(a.ts || 0));
    if (outros.length && FILTRO === 'todas' && !q) {
      h += '<section class="ap-card"><h2>Outros materiais lidos</h2><p class="ap-sub">Bizuários, cadernos do TEC e PDFs abertos no leitor fora das apostilas do cronograma.</p><div class="ap-rol"><table class="ap-tab" style="min-width:760px"><thead><tr><th class="esq">Material</th><th>Progresso</th><th>Conclusão</th><th>Tempo total</th><th>Média</th><th></th></tr></thead><tbody>' +
        outros.map((d) => { const pr = prog(d.docId); return '<tr><td class="esq ap-nome"><b>' + esc(String(d.nome || d.docId).replace(/\.pdf$/i, '')) + '</b><small>' + esc([d.materia, d.topico].filter(Boolean).join(' · ')) + '</small></td><td>' + pr.max + '/' + (pr.total || '?') + '</td><td>' + pctBR(pr.pct) + '</td><td>' + fmtDur(pr.tempoTotal) + '</td><td>' + fmtPorPag(pr.media) + '</td><td><button type="button" class="ap-btn sm" data-ap-doc="' + esc(d.docId) + '">Continuar</button></td></tr>'; }).join('') + '</tbody></table></div></section>';
    }
    return h;
  }
  function htmlSessoes(ss) {
    if (!ss || !ss.length) return '<div class="ap-vazio" style="padding:10px">Nenhuma sessão de leitura registrada ainda.</div>';
    return '<div class="ap-sessoes">' + ss.slice(0, 30).map((s) => '<div><span>' + dataHora(s.ini) + '</span><b>' + fmtDur(s.ms) + '</b><span>pág. ' + (s.pIni || '?') + ' → ' + (s.pFim || '?') + '</span></div>').join('') + (ss.length > 30 ? '<div><span></span><span></span><span style="color:var(--lu-txt3)">+' + (ss.length - 30) + ' sessões anteriores</span></div>' : '') + '</div>';
  }
  function abaHistorico() {
    const dias = []; const d0 = DIA_ESTUDO.agora(); for (let k = 13; k >= 0; k--) { const d = new Date(d0); d.setDate(d0.getDate() - k); dias.push(ymd(d)); }
    const porDia = {}; dias.forEach((d) => { porDia[d] = 0; });
    const sess = [];
    Object.values(DOCS).forEach((d) => {
      if (!d || d.excluido) return;
      dias.forEach((dia) => { porDia[dia] += somaTempo(d.tempo, dia); });
      (d.historico || []).forEach((s) => { if (s && s.ms >= 1000) sess.push(Object.assign({ doc: d }, s)); });
    });
    const mx = Math.max(1, ...dias.map((d) => porDia[d]));
    const tot14 = dias.reduce((a, d) => a + porDia[d], 0);
    let h = '<section class="ap-card"><h2>Tempo de leitura por dia</h2><p class="ap-sub">Últimos 14 dias · ' + fmtDur(tot14) + ' no período · tempo efetivo (o cronômetro do leitor pausa sozinho sem interação).</p><div class="ap-dias">' +
      dias.map((d) => '<div class="ap-dia' + (d === hojeCal() ? ' hoje' : '') + '" title="' + ddmm(d) + ': ' + fmtDur(porDia[d]) + '"><span class="v">' + (porDia[d] ? fmtDur(porDia[d]) : '') + '</span><i style="height:' + Math.round(porDia[d] * 100 / mx) + '%"></i><span>' + ddmm(d) + '</span></div>').join('') + '</div></section>';
    sess.sort((a, b) => b.ini - a.ini);
    const nomeDoc = (d) => { const ap = apostilas().find((a) => { const v = vinculoDe(a); return v && v.docId === d.docId; }); return ap ? ap.nome : String(d.nome || d.docId).replace(/\.pdf$/i, ''); };
    h += '<section class="ap-card"><h2>Histórico de leitura</h2><p class="ap-sub">Cada vez que o leitor fica aberto conta como uma sessão (início, duração e páginas).</p>' + (sess.length ? '<div class="ap-rol"><table class="ap-tab" style="min-width:680px"><thead><tr><th class="esq">Quando</th><th class="esq">Material</th><th>Duração</th><th>Páginas</th></tr></thead><tbody>' +
      sess.slice(0, 80).map((s) => '<tr><td class="esq">' + dataHora(s.ini) + '</td><td class="esq">' + esc(nomeDoc(s.doc)) + '</td><td>' + fmtDur(s.ms) + '</td><td>' + (s.pIni || '?') + ' → ' + (s.pFim || '?') + '</td></tr>').join('') + '</tbody></table></div>' : '<div class="ap-vazio">Nenhuma sessão ainda. Comece uma leitura pelo cronograma ou pela aba Apostilas.</div>') + '</section>';
    return h;
  }
  function opcoesApostila(sel) {
    return '<option value="">Ligar a um tópico…</option>' + apostilas().filter((a) => !a.lei && !a.revisao).map((a) => '<option value="' + esc(a.chave) + '"' + (sel === a.chave ? ' selected' : '') + '>S' + String(a.semana).padStart(2, '0') + ' · ' + esc(a.nome) + ' (' + esc(a.materia) + ')</option>').join('') + '<option value="-">Não é material de tópico (ignorar)</option>';
  }
  function abaPendencias() {
    const lista = pendencias();
    let h = '<section class="ap-card"><h2>Pendências de arquivos · pasta Dedicação Delta</h2><p class="ap-sub">Atualizadas a cada análise da pasta. Nada é apagado ou substituído sozinho: a plataforma organiza o catálogo e só mexe nos arquivos quando você pede.</p>';
    if (!C.analiseEm) h += '<div class="ap-vazio">A pasta ainda não foi analisada' + (PASTA.suporta ? '. Conecte e autorize a pasta acima.' : ' (a análise roda no computador, no Chrome ou Edge).') + '</div>';
    else {
      h += '<div class="ap-chips"><button type="button" class="ap-chip" data-cat="" aria-pressed="' + (!CAT_FILTRO) + '">Todas<small>' + lista.length + '</small></button>' + CATS.map(([k, r]) => { const n = lista.filter((x) => x.cat === k).length; return n ? '<button type="button" class="ap-chip" data-cat="' + k + '" aria-pressed="' + (CAT_FILTRO === k) + '">' + r + '<small>' + n + '</small></button>' : ''; }).join('') + '</div>';
      if (!lista.length) h += '<div class="ap-vazio">Nenhuma pendência de arquivos. A pasta e a plataforma estão sincronizadas.</div>';
      CATS.forEach(([k, r, dica]) => {
        if (CAT_FILTRO && CAT_FILTRO !== k) return;
        const it = lista.filter((x) => x.cat === k); if (!it.length) return;
        h += '<div class="ap-cat"><h3>' + r + '<span>' + it.length + '</span></h3>' + (k === 'reorg' && it.length > 1 ? '<button type="button" class="ap-btn sm" data-org-todos="1">Organizar todos (' + it.length + ')</button>' : k === 'nid' && it.length > 1 ? '<button type="button" class="ap-btn sm" data-ign-cat="nid">Ignorar todos</button>' : '') + '</div><p class="ap-sub" style="margin:0 0 4px">' + dica + '</p>';
        h += it.slice(0, 60).map((p) => '<div class="ap-pend"><div style="min-width:0"><b>' + esc(p.titulo) + '</b><small>' + esc(p.det) + '</small></div><div class="ap-acoes">' +
          p.acoes.map(([a, d, r]) => a === 'atribuir' ? '<select data-atribuir="' + esc(d) + '" aria-label="Ligar a um tópico">' + opcoesApostila('') + '</select>' : '<button type="button" class="ap-btn sm" data-pa="' + a + '" data-pd="' + esc(d) + '">' + esc(r) + '</button>').join('') +
          (p.cat !== 'dup' && p.cat !== 'alt' ? '<button type="button" class="ap-lnk" data-pa="ignorar" data-pd="' + esc(p.id) + '">Ignorar</button>' : '') + '</div></div>').join('') + (it.length > 60 ? '<div class="ap-vazio">+' + (it.length - 60) + ' itens</div>' : '');
      });
    }
    h += '</section><section class="ap-card"><h2>Materiais por tópico</h2><p class="ap-sub" style="margin:0 0 8px">Apostila · Bizuário · Matriz · Cartões dos 30 tópicos das semanas 1 a 4 (antes ficava na tela de Cartões). O que está na pasta é marcado sozinho.</p><div id="apPmat"></div></section>';
    return h;
  }
  function abaPasta() {
    const arqs = Object.values(C.arquivos);
    let h = '';
    if (!arqs.length) return '<section class="ap-card"><div class="ap-vazio">' + (C.analiseEm ? 'A pasta está vazia.' : 'Nenhuma análise ainda.') + '</div></section>';
    const novos7 = arqs.filter((e) => e.novo && agora() - (e.em || 0) < 7 * 864e5).length;
    const ident = arqs.filter((e) => e.ap).length;
    h += '<div class="ap-kpis"><div class="l2-kpi"><span>Arquivos</span><b>' + arqs.length + '</b><em>' + arqs.filter((e) => ehPdf(e.n)).length + ' PDFs</em></div><div class="l2-kpi"><span>Ligados a tópicos</span><b>' + ident + '</b><em>organizados no catálogo</em></div><div class="l2-kpi"><span>Novos (7 dias)</span><b>' + novos7 + '</b><em>identificados e organizados</em></div><div class="l2-kpi"><span>Páginas em PDF</span><b>' + numBR(arqs.reduce((a, e) => a + Number(e.pg || 0), 0)) + '</b><em>contadas na análise</em></div></div>';
    const ev = (C.eventos || []).slice(0, 40);
    const ROT = { novo: 'Novo', alterado: 'Alterado', removido: 'Removido', movido: 'Movido', renomeado: 'Renomeado', organizado: 'Organizado', duplicado: 'Duplicado', conflito: 'Conflito', analise: 'Análise' };
    h += '<section class="ap-card"><h2>Últimas alterações na pasta</h2><p class="ap-sub">Registradas a cada análise. Arquivos novos são lidos (nome, pasta e, se preciso, a 1ª página) e ligados ao tópico certo.</p>' +
      (ev.length ? ev.map((e) => { const f = e.c ? C.arquivos[fidDe(e.c)] : null; const ap = f && f.ap ? apPorChave(f.ap) : null; return '<div class="ap-ev"><span class="t">' + dataHora(e.ts) + '</span><span class="k ' + e.tipo + '">' + (ROT[e.tipo] || e.tipo) + '</span><span class="d">' + esc(e.nome || e.det || '') + (e.c ? ' <small>' + esc(e.c.slice(0, -1).join(' › ') || 'raiz') + '</small>' : '') + (e.de ? ' <small>(antes: ' + esc(e.de.slice(0, -1).join(' › ') || 'raiz') + ')</small>' : '') + (ap ? ' <small>→ ' + esc(ap.nome) + (f.tipo ? ' · ' + ROT_TIPO[f.tipo] : '') + '</small>' : '') + (e.det && e.nome ? ' <small>' + esc(e.det) + '</small>' : '') + '</span></div>'; }).join('') : '<div class="ap-vazio">Sem alterações registradas.</div>') + '</section>';
    /* catálogo: Matéria › Tópico › materiais */
    const A = apostilas(); const porAp = {}; const semAp = [];
    arqs.forEach((e) => { if (e.ap) (porAp[e.ap] = porAp[e.ap] || []).push(e); else semAp.push(e); });
    const mats = {};
    Object.keys(porAp).forEach((k) => { const ap = A.find((a) => a.chave === k); if (!ap) { semAp.push(...porAp[k]); return; } const m = ap.materia; (mats[m] = mats[m] || []).push(ap); });
    const chip = (e) => '<button type="button" class="ap-arq' + (e.novo && agora() - (e.em || 0) < 7 * 864e5 ? ' novo' : '') + '" data-arq="' + esc(fidDe(e.c)) + '" title="' + esc(e.c.join(' › ')) + '"><em>' + ROT_TIPO[e.tipo || ''] + '</em><span>' + esc(e.n) + '</span>' + (e.pg ? '<small>' + e.pg + ' p.</small>' : '') + '</button>';
    h += '<section class="ap-card"><h2>Catálogo · Matéria › Tópico</h2><p class="ap-sub">Como a plataforma organizou os arquivos da pasta. Clique para abrir (PDF no leitor).</p>';
    Object.keys(mats).sort((a, b) => a.localeCompare(b, 'pt')).forEach((m) => {
      h += '<div class="ap-mat"><h3>' + esc(m) + '</h3>' + mats[m].sort((a, b) => a.semana - b.semana).map((ap) => '<div class="ap-top"><b>' + esc(ap.nome) + '</b> <small style="color:var(--lu-txt3)">S' + String(ap.semana).padStart(2, '0') + '</small><div class="ap-arqs">' + porAp[ap.chave].sort((x, y) => (x.tipo || 'z').localeCompare(y.tipo || 'z')).map(chip).join('') + '</div></div>').join('') + '</div>';
    });
    if (semAp.length) {
      const porPasta = {}; semAp.forEach((e) => { const k = e.c.length > 1 ? e.c[0] : '(raiz)'; (porPasta[k] = porPasta[k] || []).push(e); });
      h += '<div class="ap-mat"><h3>Sem tópico (lei seca, resumos e outros)</h3>' + Object.keys(porPasta).sort().map((k) => '<div class="ap-top"><b>' + esc(k) + '</b><div class="ap-arqs">' + porPasta[k].slice(0, 80).map(chip).join('') + (porPasta[k].length > 80 ? '<span class="ap-vazio" style="padding:4px">+' + (porPasta[k].length - 80) + '</span>' : '') + '</div></div>').join('') + '</div>';
    }
    return h + '</section>';
  }
  function render() {
    const a = garantirArea(); if (!a || a.classList.contains('hidden')) return;
    const foco = document.activeElement; const focoId = foco && a.contains(foco) && foco.id === 'apBusca' ? foco.selectionStart : null;
    if (foco && a.contains(foco) && foco.tagName === 'SELECT') return; /* não redesenha com uma lista aberta */
    const n = tentar(contarPendencias) || { total: 0, arquivos: 0 };
    const abas = [['geral', 'Visão geral'], ['todas', 'Todas as apostilas'], ['pend', 'Pendências' + (n.total ? ' (' + n.total + ')' : '')], ['pasta', 'Pasta Dedicação Delta'], ['hist', 'Histórico e tempo']];
    let h = '<div class="l2-topo"><div><div class="l2-eyebrow">Central de materiais · Dedicação Delta</div><h1 class="l2-titulo">Apostilas</h1></div><div class="l2-acoes"><button type="button" class="ap-btn" data-ap="biblioteca">' + ico('livro', 16) + 'Leitor de PDF</button></div></div>' +
      htmlFaixaPasta() +
      '<div class="l2-abas" role="tablist">' + abas.map(([k, r]) => '<button type="button" role="tab" aria-selected="' + (ABA === k) + '" class="' + (ABA === k ? 'on' : '') + '" data-aba="' + k + '">' + r + '</button>').join('') + '</div>';
    h += tentar(() => (ABA === 'todas' ? abaTodas() : ABA === 'pend' ? abaPendencias() : ABA === 'pasta' ? abaPasta() : ABA === 'hist' ? abaHistorico() : abaGeral())) || '<div class="ap-vazio">Não foi possível montar esta parte.</div>';
    const pm = $('apPmat'); const guardado = pm && ABA === 'pend' ? pm : null; /* mantém a tabela de materiais (com o que estiver sendo digitado) */
    if (guardado) guardado.remove();
    a.innerHTML = h;
    if (ABA === 'pend') { const alvo = $('apPmat'); if (alvo) { if (guardado) alvo.replaceWith(guardado); else if (window.pmatRenderEm) window.pmatRenderEm(alvo); } }
    if (focoId != null) { const b = $('apBusca'); if (b) { b.focus(); try { b.setSelectionRange(focoId, focoId); } catch (e) { /* ignora */ } } }
  }
  let tRed = null;
  function redesenhar() {
    clearTimeout(tRed);
    tRed = setTimeout(() => {
      if (window.LeitorPDF && window.LeitorPDF.estaAberto && window.LeitorPDF.estaAberto()) return; /* redesenha ao fechar o leitor */
      if (ehVisivel()) tentar(render);
      const org = $('area-organizacao');
      if (org && !org.classList.contains('hidden') && $('l2Cron') && window.L2Cron && !(window.LeitorPDF && window.LeitorPDF.estaAberto && window.LeitorPDF.estaAberto())) tentar(() => window.L2Cron.render());
      atualizarSelo();
    }, 250);
  }

  async function aoClicar(e) {
    const t = e.target;
    const aba = t.closest('[data-aba]'); if (aba) { ABA = aba.getAttribute('data-aba'); render(); if (ABA === 'pend' || ABA === 'pasta') { if (agora() - ultimaAnalise > 8000) analisar('aba'); } return; }
    const ap = t.closest('[data-ap]');
    if (ap) {
      const k = ap.getAttribute('data-ap');
      if (k === 'biblioteca') { if (window.LeitorPDF) window.LeitorPDF.biblioteca(); }
      else if (k === 'conectar' || k === 'trocar') { await tentar(() => window.pmatTrocarPasta && window.pmatTrocarPasta()); await infoPasta(); analisar('conectar'); }
      else if (k === 'autorizar') { await tentar(() => window.pmatAutorizar && window.pmatAutorizar()); await infoPasta(); analisar('autorizar'); }
      else if (k === 'analisar') analisar('botao');
      return;
    }
    const fl = t.closest('[data-filtro]'); if (fl) { FILTRO = fl.getAttribute('data-filtro'); render(); return; }
    const ct = t.closest('[data-cat]'); if (ct) { CAT_FILTRO = ct.getAttribute('data-cat'); render(); return; }
    const hi = t.closest('[data-ap-hist]'); if (hi) { const k = hi.getAttribute('data-ap-hist'); ABERTO[k] = !ABERTO[k]; render(); return; }
    const dc = t.closest('[data-ap-doc]'); if (dc) { const d = DOCS[dc.getAttribute('data-ap-doc')]; if (d && window.LeitorPDF) window.LeitorPDF.abrir({ docId: d.docId, nome: d.nome, origem: d.origem, materia: d.materia, topico: d.topico }); return; }
    const arq = t.closest('[data-arq]'); if (arq) { lerArquivo(arq.getAttribute('data-arq')); return; }
    if (t.closest('[data-org-todos]')) { organizar(pendencias().filter((p) => p.cat === 'reorg').map((p) => p.id.slice(6))); return; }
    const ic = t.closest('[data-ign-cat]'); if (ic) { const cat = ic.getAttribute('data-ign-cat'); pendencias().filter((p) => p.cat === cat).forEach((p) => { C.pend[p.id] = { st: 'ignorado', em: agora() }; }); gravar(); render(); atualizarSelo(); return; }
    const pa = t.closest('[data-pa]');
    if (pa) {
      const a = pa.getAttribute('data-pa'), d = pa.getAttribute('data-pd');
      if (a === 'ignorar') { C.pend[d] = { st: 'ignorado', em: agora() }; gravar(); render(); atualizarSelo(); }
      else if (a === 'ok') { C.pend[d] = { st: 'resolvido', em: agora() }; if (d.startsWith('alt:')) { const fid = d.slice(4, d.lastIndexOf(':')); delete C.alterados[fid]; } gravar(); render(); atualizarSelo(); }
      else if (a === 'vincular') abrirSeletor(d);
      else if (a === 'abrir') lerArquivo(d);
      else if (a === 'organizar') organizar([d]);
      else if (a === 'usarapr') {
        const [k, fid] = d.split('|'); const e = C.arquivos[fid]; if (!e) return;
        if (!confirm('Passar a ler a Apostila aprimorada (' + e.n + ')? O PDF original e o progresso dele continuam guardados.')) return;
        C.vinculos[k] = { docId: idDoc(e.c), c: e.c, nome: e.n, em: agora() }; gravar(); render(); aviso('Agora a leitura usa a Apostila aprimorada');
      }
    }
  }
  /* botões de leitura valem em qualquer tela (cronograma e aba Apostilas) */
  document.addEventListener('click', (e) => {
    const l = e.target.closest && e.target.closest('[data-ap-ler]'); if (l) { e.preventDefault(); lerApostila(l.getAttribute('data-ap-ler')); return; }
    const v = e.target.closest && e.target.closest('[data-ap-vincular]'); if (v) { e.preventDefault(); abrirSeletor(v.getAttribute('data-ap-vincular')); }
  });

  /* ------------------------------------------------------------------ eventos do leitor */
  window.addEventListener('leitor-pdf-progresso', (e) => {
    const d = e.detail || {}; if (!d.docId) return;
    const atual = DOCS[d.docId] || { docId: d.docId };
    DOCS[d.docId] = Object.assign({}, atual, { posicao: Object.assign({}, atual.posicao || {}, { pagina: d.pagina, max: Math.max(Number(d.max || 0), Number((atual.posicao || {}).max || 0)) }), paginas: d.paginas || atual.paginas, tempo: d.tempo || atual.tempo, historico: d.historico || atual.historico });
    redesenhar();
  });
  window.addEventListener('leitor-pdf-fechado', () => { atualizarDocs(true).then(() => verificarMetaHoje()).then(redesenhar); });

  /* ------------------------------------------------------------------ início */
  function iniciar() {
    instalarCss();
    let tent = 0;
    const t = setInterval(() => {
      tent++;
      const okNav = tentar(botaoNav);
      const okRot = tentar(instalarRoteador) || (window.irParaAreaPrincipal && window.irParaAreaPrincipal.__ap);
      garantirArea();
      if ((okNav && okRot) || tent > 600) clearInterval(t);
    }, 100);
    /* a barra de navegação pode ser redesenhada: recoloca o botão */
    new MutationObserver(() => { if (!$('nav-area-apostilas') && document.querySelector('#appHeaderPrincipal nav')) tentar(botaoNav); }).observe(document.body, { childList: true, subtree: false });
    setTimeout(async () => {
      await carregarNuvem();
      await infoPasta();
      atualizarSelo();
      atualizarDocs(true);
      if (PASTA.handle && PASTA.perm === 'granted') analisar('inicio');
      monitorar();
    }, 2500);
    window.addEventListener('gr-sync-pronto', () => { AP_CACHE = null; setTimeout(() => { atualizarDocs(true); redesenhar(); }, 800); });
  }

  window.APOST = {
    irPara(aba) { if (aba) ABA = aba === 'pendencias' ? 'pend' : aba; window.irParaAreaPrincipal('apostilas'); },
    htmlLinhaCron: (m, p, st, i, de, ate) => tentar(() => htmlLinhaCron(m, p, st, i, de, ate)) || '',
    htmlResumoCron: (m, p, sts) => tentar(() => htmlResumoCron(m, p, sts)) || '',
    lerApostila, analisar, atualizarSelo, abrirSeletor,
    _dados: () => C, _docs: () => DOCS, _apostilas: apostilas, _pendencias: pendencias, _prog: prog, _vinculo: vinculoDe,
    /* (11/12/2026) usados pelo celular novo (celular/celular.js): mesmas contas do PC */
    _reserva: (ap, v) => pagsReserva(ap, v),
    _atualizar: () => atualizarDocs(false),
    /* (29/12/2026) o PDF tem outro número de páginas: usa o do PDF quando você manda. Partes já feitas ficam; as pendentes dividem o resto */
    _paginasPdf: (h) => { const v = vinculoDe(h && (apPorChave(h.chave) || { chave: h.chave })), n = v ? Number((DOCS[v.docId] || {}).paginas || 0) : 0; return n && n !== Number(h.st.paginas || 0) ? n : 0; },
    _usarPaginasPdf: async (h) => {
      const v = vinculoDe(apPorChave(h.chave) || { chave: h.chave }), doc = v && DOCS[v.docId], n = Number((doc && doc.paginas) || 0); if (!n) return false;
      const cotas = novaDivisao(h.m, h.st, n, doc); if (!cotas) return false;
      return window.lumenSalvarPaginasMeta(h.m.id, [{ i: (h.m.subtopicos || []).indexOf(h.st), total: n, cotas }]);
    },
    _hoje: () => leiturasDeHoje().filter((it) => it.st.categoria !== 'LEI_SECA').map((it) => {
      const v = vinculoDe(it.ap);
      const pr = v ? prog(v.docId, pagsReserva(it.ap, v)) : null;
      const x = pr ? tentar(() => numerosHoje(it.st, it.faixa && it.faixa.de, it.faixa && it.faixa.ate, pr)) : null;
      if (x && it.feita && x.sit.cl !== 'ok') x.sit = { cl: 'ok', txt: 'Leitura de hoje concluída' };
      return { chave: it.ap.chave, nome: it.ap.nome, materia: it.ap.materia, m: it.m, p: it.p, i: it.i, st: it.st, faixa: it.faixa, feita: it.feita, vinculado: !!v, pr, x };
    })
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
