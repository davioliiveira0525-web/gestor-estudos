/* =====================================================================
 * PAINEL DE IDEIAS (08/12/2026) — folha em branco em formato de mapa livre
 *  - Ideias (conceito, exemplo, característica, consequência, requisito,
 *    exceção, nota) ligadas por traços com rótulo, num painel infinito
 *  - Fala → texto pelo Gemini (transcrição limpa, sem corrigir o conteúdo),
 *    já dividida em ideias e ligações
 *  - Correção pelo Gemini com as fontes do tópico (apostila, bizuário,
 *    matriz de questões, lei): o que sabe, o que errou, o que esqueceu
 *  - Tabelas: paineis e painel_fontes (RLS por usuário); chave da IA em
 *    configuracoes (chave "painel_gemini")
 * API: window.PainelIdeias.abrir({ idTopico, materia, topico })
 * ===================================================================== */
(function () {
  'use strict';
  if (window.PainelIdeias) return;

  /* ------------------------------------------------------------------ utilidades */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const cli = () => { try { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; } catch (e) { return null; } };
  const hojeISO = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const dataBR = (iso) => { if (!iso) return ''; const p = String(iso).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso; };
  const mmss = (s) => { s = Math.max(0, Math.floor(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const $ = (id) => document.getElementById(id);
  const novoId = (p) => (p || 'n') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  /* aviso próprio: o aviso geral do site fica atrás do painel */
  function aviso(msg, erro) {
    const t = document.createElement('div'); t.className = 'px-toast' + (erro ? ' err' : ''); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), erro ? 6500 : 4000);
  }
  let UID = null;
  async function uid() {
    if (UID) return UID;
    const c = cli(); if (!c) return null;
    try { const r = await c.auth.getSession(); UID = (r && r.data && r.data.session && r.data.session.user && r.data.session.user.id) || null; } catch (e) { UID = null; }
    return UID;
  }

  /* ------------------------------------------------------------------ tipos de ideia */
  const TIPOS = [
    ['conceito', 'Conceito'], ['exemplo', 'Exemplo'], ['caracteristica', 'Característica'], ['consequencia', 'Consequência'],
    ['requisito', 'Requisito'], ['excecao', 'Exceção'], ['nota', 'Nota']
  ];
  const NOME_TIPO = Object.fromEntries(TIPOS);
  /* ligação nova até uma ideia desses tipos já nasce com o rótulo do tipo */
  const ROT_AUTO = { exemplo: 'exemplo', caracteristica: 'característica', consequencia: 'consequência', requisito: 'requisito', excecao: 'exceção' };
  const ROTULOS = ['exemplo', 'característica', 'consequência', 'requisito', 'exceção', 'espécie', 'competência', 'prazo', 'causa', 'gera', 'diferente de'];

  /* ------------------------------------------------------------------ estilos */
  const CSS = `
  #pnx{position:fixed;inset:0;z-index:9100;background:#0f1218;color:#e7e9ee;font-family:Arial,Helvetica,sans-serif;display:flex;flex-direction:column;user-select:none}
  #pnx *{box-sizing:border-box}
  #pnx button{font:inherit;cursor:pointer}
  #pnx .px-top{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid #262b36;background:#12151c;flex-wrap:wrap;position:relative;z-index:5}
  #pnx .px-tit{flex:1;min-width:120px;line-height:1.15;overflow:hidden}
  #pnx .px-tit b,#pnx .px-tit small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #pnx .px-tit b{display:block;font-size:15px}
  #pnx .px-tit small{color:#9aa3b2;font-size:11.5px}
  #pnx .px-btn{border:1px solid #333a48;background:#1c2230;color:#e7e9ee;border-radius:8px;padding:7px 9px;font-size:12.5px;font-weight:600;min-height:34px;display:inline-flex;align-items:center;gap:6px}
  #pnx .px-btn:hover{background:#252d3e}
  #pnx .px-btn svg{width:16px;height:16px}
  #pnx .px-pri{background:#2b5bd7;border-color:#2b5bd7;color:#fff}
  #pnx .px-pri:hover{background:#2450bf}
  #pnx .px-rec{background:#c81e1e;border-color:#c81e1e;color:#fff;animation:pxPulso 1.1s ease-in-out infinite}
  @media (max-width:1500px){#pnx .px-tipos button kbd{display:none}}
  @keyframes pxPulso{50%{box-shadow:0 0 0 6px rgba(200,30,30,.25)}}
  #pnx .px-tipos{display:inline-flex;border:1px solid #333a48;border-radius:8px;overflow:hidden}
  #pnx .px-tipos button{border:0;border-right:1px solid #2a3040;background:#1c2230;color:#cfd4de;padding:6px 7px;font-size:11.5px;font-weight:600;min-height:34px}
  #pnx .px-tipos button:last-child{border-right:0}
  #pnx .px-tipos button.on{background:#e7e9ee;color:#111}
  #pnx .px-tipos button kbd{font:inherit;font-size:10px;opacity:.55;margin-right:3px}
  #pnx .px-timer{font-variant-numeric:tabular-nums;font-size:17px;font-weight:700;padding:4px 9px;border-radius:8px;background:#1c2230}
  #pnx .px-timer.fim{background:#c81e1e;color:#fff}
  #pnx .px-menu{position:relative}
  #pnx .px-menu-lista{position:absolute;right:0;top:40px;background:#161b25;border:1px solid #333a48;border-radius:10px;padding:6px;min-width:220px;display:none;z-index:20;box-shadow:0 10px 30px rgba(0,0,0,.45)}
  #pnx .px-menu-lista.on{display:block}
  #pnx .px-menu-lista button{display:block;width:100%;text-align:left;border:0;background:transparent;color:#e7e9ee;padding:8px 10px;border-radius:6px;font-size:13px}
  #pnx .px-menu-lista button:hover{background:#252d3e}
  /* palco */
  #pnx .px-palco{flex:1;position:relative;overflow:hidden;background-color:#f6f2e7;background-image:radial-gradient(circle,#d8d1bf 1.1px,transparent 1.2px);touch-action:none;cursor:default}
  #pnx .px-palco.pan{cursor:grabbing}
  #pnx .px-mundo{position:absolute;left:0;top:0;transform-origin:0 0}
  #pnx svg.px-ligs{position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none}
  #pnx svg.px-ligs path.vis{fill:none;stroke:#3b3f47;stroke-width:1.8}
  #pnx svg.px-ligs path.hit{fill:none;stroke:transparent;stroke-width:16;pointer-events:stroke;cursor:pointer}
  #pnx svg.px-ligs path.vis.sel{stroke:#2b5bd7;stroke-width:2.6}
  #pnx svg.px-ligs path.vis.c-certo{stroke:#1f7a4a;stroke-width:2.4}
  #pnx svg.px-ligs path.vis.c-errado{stroke:#c81e1e;stroke-width:2.6}
  #pnx svg.px-ligs path.vis.c-parcial{stroke:#b7791f;stroke-width:2.4}
  #pnx svg.px-ligs path.vis.omi{stroke:#c81e1e;stroke-dasharray:5 5;stroke-width:1.6}
  #pnx svg.px-ligs path.vis.tmp{stroke:#2b5bd7;stroke-dasharray:6 4}
  #pnx .px-rot{position:absolute;transform:translate(-50%,-50%);background:#f6f2e7;color:#333;font-size:11.5px;font-style:italic;padding:1px 6px;border-radius:6px;white-space:nowrap;cursor:pointer;border:1px solid transparent}
  #pnx .px-rot.vazio{opacity:0;width:14px;height:14px;padding:0}
  #pnx .px-rot.sel{border-color:#2b5bd7}
  #pnx .px-rot.c-errado{color:#c81e1e;font-weight:700}
  #pnx .px-rot.c-certo{color:#1f7a4a}
  /* ideias */
  #pnx .px-no{position:absolute;width:max-content;min-width:90px;max-width:280px;background:#fff;color:#111;border:1.5px solid #555;border-radius:6px;padding:16px 12px 9px;font-size:14.5px;line-height:1.38;cursor:grab;box-shadow:0 1px 2px rgba(0,0,0,.08)}
  #pnx .px-no .px-tag{position:absolute;left:9px;top:3px;font-size:9px;letter-spacing:.08em;text-transform:uppercase;color:#8a8a8a;font-weight:700}
  #pnx .px-no .px-tx{outline:none;white-space:pre-wrap;word-break:break-word;min-height:1.3em}
  #pnx .px-no .px-tx:empty::before{content:'Escreva…';color:#aaa}
  #pnx .px-no.editando{cursor:text;user-select:text}
  #pnx .px-no.editando .px-tx{user-select:text}
  #pnx .px-no.sel{box-shadow:0 0 0 3px rgba(43,91,215,.35)}
  #pnx .px-no.t-conceito{border:2px solid #111;font-weight:700}
  #pnx .px-no.t-exemplo{border-radius:22px;padding-left:16px;padding-right:16px}
  #pnx .px-no.t-exemplo .px-tag{left:15px}
  #pnx .px-no.t-caracteristica{border-left:5px solid #555}
  #pnx .px-no.t-consequencia{border-right:5px solid #555}
  #pnx .px-no.t-requisito{border:3px double #555}
  #pnx .px-no.t-excecao{border:1.8px dashed #333}
  #pnx .px-no.t-nota{background:#fffbea;border-color:#c9bf9a}
  #pnx .px-al{position:absolute;right:-8px;top:50%;width:15px;height:15px;margin-top:-7.5px;border-radius:50%;background:#2b5bd7;border:2px solid #fff;cursor:crosshair;opacity:0;transition:opacity .12s}
  #pnx .px-no:hover .px-al,#pnx .px-no.sel .px-al{opacity:1}
  #pnx .px-no.c-certo{border-color:#1f7a4a}
  #pnx .px-no.c-parcial{border-color:#b7791f}
  #pnx .px-no.c-errado{border-color:#c81e1e}
  #pnx .px-no.c-fora{border-color:#8a8a8a}
  #pnx .px-badge{position:absolute;right:-9px;top:-9px;width:20px;height:20px;border-radius:50%;display:none;align-items:center;justify-content:center;color:#fff;font-size:12px;font-weight:800;border:2px solid #fff}
  #pnx .px-no.c-certo .px-badge{display:flex;background:#1f7a4a}
  #pnx .px-no.c-parcial .px-badge{display:flex;background:#b7791f}
  #pnx .px-no.c-errado .px-badge{display:flex;background:#c81e1e}
  #pnx .px-no.c-fora .px-badge{display:flex;background:#8a8a8a}
  #pnx .px-cor{margin-top:6px;padding-top:5px;border-top:1px dashed #e3b1b1;color:#c81e1e;font-size:12.5px;font-weight:400;line-height:1.35}
  #pnx .px-cor b{font-weight:700}
  #pnx .px-omi{position:absolute;width:max-content;max-width:270px;background:#fff6f6;color:#a51515;border:1.6px dashed #c81e1e;border-radius:6px;padding:15px 11px 8px;font-size:13.5px;line-height:1.35;cursor:grab}
  #pnx .px-omi .px-tag{position:absolute;left:9px;top:3px;font-size:9px;letter-spacing:.08em;text-transform:uppercase;color:#c81e1e;font-weight:700}
  #pnx .px-omi small{display:block;color:#b45a5a;font-size:11px;margin-top:4px}
  #pnx .px-oculta .px-omi,#pnx .px-oculta .px-cor,#pnx .px-oculta .px-badge,#pnx .px-oculta path.omi{display:none !important}
  /* vazio, dica, zoom */
  #pnx .px-vazio{position:absolute;left:50%;top:42%;transform:translate(-50%,-50%);text-align:center;color:#6d6656;pointer-events:none;max-width:520px;line-height:1.5}
  #pnx .px-vazio .t{display:block;font-size:18px;font-weight:700;color:#3d3829;margin-bottom:6px}
  #pnx [hidden]{display:none !important}
  #pnx .px-dica{position:absolute;left:12px;bottom:10px;background:rgba(18,21,28,.88);color:#cfd4de;font-size:11.5px;padding:6px 10px;border-radius:8px;max-width:calc(100% - 140px);line-height:1.45}
  #pnx .px-dica kbd{font:inherit;background:#2a3040;border-radius:4px;padding:0 4px}
  #pnx .px-zoom{position:absolute;right:12px;bottom:10px;display:flex;gap:4px}
  #pnx .px-zoom button{width:34px;height:34px;border-radius:8px;border:1px solid #c9c0a8;background:#fffdf6;color:#333;font-size:16px;font-weight:700}
  /* popover */
  #pnx .px-pop{position:absolute;z-index:30;background:#fff;color:#111;border:1px solid #c9c0a8;border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.25);padding:10px 12px;max-width:340px;font-size:13px;line-height:1.45;user-select:text}
  #pnx .px-pop h4{margin:0 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:.06em}
  #pnx .px-pop p{margin:4px 0}
  #pnx .px-pop .px-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
  #pnx .px-pop .px-acts button{border:1px solid #c9c0a8;background:#faf7ef;color:#222;border-radius:7px;padding:5px 9px;font-size:12px;font-weight:600}
  #pnx .px-pop .px-acts button.on{background:#111;color:#fff;border-color:#111}
  #pnx .px-pop input{width:100%;border:1px solid #c9c0a8;border-radius:7px;padding:6px 8px;font-size:13px;margin-top:6px}
  #pnx .px-pop .ok{color:#1f7a4a}#pnx .px-pop .err{color:#c81e1e}#pnx .px-pop .par{color:#a5670b}#pnx .px-pop .mut{color:#777}
  /* análise lateral */
  #pnx .px-lado{position:absolute;right:0;top:0;bottom:0;width:min(420px,92vw);background:#fffdf7;color:#111;border-left:1px solid #d6ceb8;box-shadow:-8px 0 24px rgba(0,0,0,.12);overflow:auto;padding:16px 18px;z-index:25;user-select:text;display:none}
  #pnx .px-lado.on{display:block}
  #pnx .px-lado h3{margin:0 0 4px;font-size:16px}
  #pnx .px-lado h5{margin:16px 0 6px;font-size:11.5px;letter-spacing:.07em;text-transform:uppercase;color:#555}
  #pnx .px-lado ul{margin:0;padding-left:18px}
  #pnx .px-lado li{margin:4px 0;font-size:13.5px;line-height:1.45}
  #pnx .px-lado .px-kpis{display:flex;gap:10px;margin:10px 0 4px}
  #pnx .px-lado .px-kpi{flex:1;border:1px solid #e2dccb;border-radius:10px;padding:8px 10px;background:#fff}
  #pnx .px-lado .px-kpi span{display:block;font-size:11px;color:#666;text-transform:uppercase;letter-spacing:.05em}
  #pnx .px-lado .px-kpi b{font-size:26px}
  #pnx .px-lado .verde{color:#1f7a4a}#pnx .px-lado .verm{color:#c81e1e}
  #pnx .px-lado .px-item{cursor:pointer}
  #pnx .px-lado .px-item:hover{text-decoration:underline}
  #pnx .px-lado small{color:#777}
  #pnx .px-lado .px-fechar{float:right;border:1px solid #d6ceb8;background:#fff;border-radius:7px;padding:4px 9px;color:#333}
  /* modais */
  #pnx .px-fundo{position:absolute;inset:0;background:rgba(5,7,10,.55);display:flex;align-items:center;justify-content:center;z-index:40}
  #pnx .px-dlg{background:#151a24;border:1px solid #2c3342;border-radius:12px;width:min(640px,94vw);max-height:88vh;overflow:auto;padding:18px 20px;user-select:text}
  #pnx .px-dlg h3{margin:0 0 6px;font-size:17px}
  #pnx .px-dlg p{color:#aab2c0;font-size:13px;line-height:1.5;margin:6px 0}
  #pnx .px-dlg label.px-l{display:block;font-size:12px;color:#9aa3b2;margin:12px 0 4px;font-weight:600}
  #pnx .px-dlg input[type=text],#pnx .px-dlg input[type=password],#pnx .px-dlg select{width:100%;background:#0f1218;color:#e7e9ee;border:1px solid #333a48;border-radius:8px;padding:9px 10px;font-size:13.5px}
  #pnx .px-dlg .px-linha{display:flex;align-items:center;gap:10px;padding:9px 4px;border-top:1px solid #232937;font-size:13px}
  #pnx .px-dlg .px-linha .esp{flex:1;min-width:0}
  #pnx .px-dlg .px-linha small{display:block;color:#8d96a6;font-size:11.5px;margin-top:2px;word-break:break-word}
  #pnx .px-dlg .px-pe{display:flex;gap:8px;justify-content:flex-end;margin-top:16px;flex-wrap:wrap}
  #pnx .px-dlg .px-prog{height:6px;background:#232937;border-radius:4px;overflow:hidden;margin-top:10px}
  #pnx .px-dlg .px-prog i{display:block;height:100%;background:#2b5bd7;width:0;transition:width .2s}
  #pnx .px-dlg a{color:#8fb0ff}
  #pnx .px-dlg table{width:100%;border-collapse:collapse;font-size:13px}
  #pnx .px-dlg td,#pnx .px-dlg th{padding:7px 6px;border-bottom:1px solid #232937;text-align:left}
  #pnx .px-ocup{position:absolute;inset:0;background:rgba(246,242,231,.72);display:flex;align-items:center;justify-content:center;z-index:35}
  #pnx .px-ocup div{background:#12151c;color:#e7e9ee;padding:14px 18px;border-radius:10px;font-size:14px;max-width:420px;text-align:center;line-height:1.5}
  /* materiais da correção (lado esquerdo) */
  #pnx .px-mat{position:absolute;left:0;top:0;bottom:0;width:300px;background:#fffdf7;color:#111;border-right:1px solid #d6ceb8;box-shadow:8px 0 24px rgba(0,0,0,.08);overflow:auto;padding:12px 14px 16px;z-index:24;user-select:text;display:none;font-size:13px}
  #pnx .px-palco.mat-on .px-mat{display:block}
  #pnx .px-palco.mat-on .px-dica{left:312px;max-width:calc(100% - 450px)}
  #pnx .px-mat-cab{display:flex;align-items:center;justify-content:space-between;margin-bottom:2px}
  #pnx .px-mat-cab b{font-size:14.5px}
  #pnx .px-mat-x{border:0;background:transparent;font-size:20px;line-height:1;color:#555;padding:2px 6px}
  #pnx .px-mat-msg{color:#555;font-size:12px;line-height:1.45;margin:4px 0 8px}
  #pnx .px-mat-msg .verm{color:#c81e1e;font-weight:700}
  #pnx .px-slot{border:1px solid #e2dccb;border-radius:9px;padding:8px 9px;margin:7px 0;background:#fff}
  #pnx .px-slot.pend{border-color:#efc2c2;background:#fff8f8}
  #pnx .px-slot-cab{display:flex;align-items:center;gap:8px}
  #pnx .px-slot-cab .esp{flex:1;min-width:0;line-height:1.25}
  #pnx .px-slot-cab small{display:block;color:#777;font-size:11px}
  #pnx .px-slot.pend .px-slot-cab small{color:#c81e1e;font-weight:600}
  #pnx .px-dot{width:9px;height:9px;border-radius:50%;background:#1f7a4a;flex-shrink:0}
  #pnx .px-slot.pend .px-dot{background:#c81e1e}
  #pnx .px-mat-btn{border:1px solid #c9c0a8;background:#faf7ef;color:#222;border-radius:7px;padding:4px 8px;font-size:11.5px;font-weight:700}
  #pnx .px-mat-btn.pri{background:#2b5bd7;border-color:#2b5bd7;color:#fff;padding:7px 10px}
  #pnx .px-arq{display:flex;gap:7px;align-items:flex-start;margin-top:6px;font-size:12px;line-height:1.3;cursor:pointer;word-break:break-word}
  #pnx .px-arq input{margin-top:2px}
  #pnx .px-arq small{display:block;color:#888;font-size:10.5px}
  #pnx .px-l2{display:block;font-size:11.5px;color:#555;font-weight:700;margin:12px 0 4px}
  #pnx .px-in{width:100%;border:1px solid #c9c0a8;border-radius:7px;padding:7px 8px;font-size:13px;background:#fff;color:#111}
  #pnx .px-btn.px-pend b{color:#ff8a8a}
  #pnx .px-btn b{font-variant-numeric:tabular-nums}
  /* questões ligadas às ideias */
  #pnx .px-q{position:absolute;right:-8px;bottom:-9px;background:#2b5bd7;color:#fff;border:2px solid #fff;border-radius:10px;font-size:10.5px;font-weight:800;padding:1px 6px;cursor:pointer;display:none}
  #pnx .px-no .px-q.on{display:block}
  #pnx .px-oculta .px-q{display:none !important}
  #pnx .px-pop .px-ql{margin:6px 0;padding:6px 8px;border:1px solid #e2dccb;border-radius:7px;background:#faf7ef}
  #pnx .px-pop .px-ql a,#pnx .px-lado .px-ql a{color:#2450bf;font-weight:700;text-decoration:none}
  #pnx .px-pop .px-ql a:hover,#pnx .px-lado .px-ql a:hover{text-decoration:underline}
  #pnx .px-lado .px-ql{margin:3px 0 3px 0;font-size:12.5px}
  .px-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#12151c;color:#fff;padding:10px 16px;border-radius:10px;z-index:9999;font:13px Arial,sans-serif;box-shadow:0 8px 20px rgba(0,0,0,.35)}
  .px-toast.err{background:#a51515}
  `;
  const IC = {
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></svg>',
    ia: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    lista: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>',
    mais: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>'
  };

  /* ------------------------------------------------------------------ estado */
  let RAIZ = null;
  const P = {
    top: null, painel: null, nos: [], ligs: [], vista: { x: 0, y: 0, z: 1 }, tipo: 'conceito',
    sel: null, edit: null, undo: [], redo: [], corr: null, mostrar: true,
    segundos: 0, inicio: 0, timer: null, alvo: 600, gravando: null, ocupado: false, tamanhos: {}
  };
  const noPorId = (id) => P.nos.find((n) => n.id === id);
  const ligPorId = (id) => P.ligs.find((l) => l.id === id);

  /* ------------------------------------------------------------------ montagem */
  function montar() {
    if (!$('pnx-css')) { const st = document.createElement('style'); st.id = 'pnx-css'; st.textContent = CSS; document.head.appendChild(st); }
    if (RAIZ) RAIZ.remove();
    RAIZ = document.createElement('div'); RAIZ.id = 'pnx'; RAIZ.setAttribute('role', 'dialog'); RAIZ.setAttribute('aria-label', 'Painel de ideias');
    RAIZ.innerHTML =
      '<div class="px-top">' +
      '<div class="px-tit"><b id="pxTitulo"></b><small id="pxSub"></small></div>' +
      '<span class="px-timer" id="pxTimer" title="Tempo construindo o painel (meta: 10 min)">10:00</span>' +
      '<div class="px-tipos" role="group" aria-label="Tipo da próxima ideia" id="pxTipos">' +
      TIPOS.map((t, i) => '<button type="button" data-px="tipo" data-v="' + t[0] + '" title="Tecla ' + (i + 1) + '"><kbd>' + (i + 1) + '</kbd>' + t[1] + '</button>').join('') + '</div>' +
      '<button type="button" class="px-btn" data-px="materiais" id="pxBtnMat" title="Materiais da correção: o que já está pronto e o que falta">Materiais <b>…</b></button>' +
      '<button type="button" class="px-btn" data-px="falar" id="pxFalar" title="Falar (tecla M): a fala vira ideias">' + IC.mic + '<span>Falar</span></button>' +
      '<button type="button" class="px-btn px-pri" data-px="corrigir" id="pxCorrigir">' + IC.ia + '<span>Corrigir com IA</span></button>' +
      '<button type="button" class="px-btn" data-px="analise" id="pxBtnAnalise" hidden>' + IC.lista + '<span>Análise</span></button>' +
      '<div class="px-menu"><button type="button" class="px-btn" data-px="menu" aria-label="Mais opções">' + IC.mais + '</button>' +
      '<div class="px-menu-lista" id="pxMenu">' +
      '<button type="button" data-px="mostrar" id="pxMostrar">Esconder a correção</button>' +
      '<button type="button" data-px="historico">Painéis anteriores deste tópico</button>' +
      '<button type="button" data-px="novo">Começar painel novo</button>' +
      '<button type="button" data-px="fontes">Materiais da correção</button>' +
      '<button type="button" data-px="config">Configurar IA (Gemini)</button>' +
      '<button type="button" data-px="enquadrar">Enquadrar tudo (F)</button>' +
      '<button type="button" data-px="tela">Tela cheia</button>' +
      '</div></div>' +
      '<button type="button" class="px-btn" data-px="fechar">Fechar</button>' +
      '</div>' +
      '<div class="px-palco" id="pxPalco"><div class="px-mundo" id="pxMundo"><svg class="px-ligs" id="pxSvg" xmlns="http://www.w3.org/2000/svg"><defs>' +
      '<marker id="pxSeta" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#3b3f47"/></marker>' +
      '<marker id="pxSetaV" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#c81e1e"/></marker>' +
      '</defs><g id="pxG"></g></svg></div>' +
      '<div class="px-vazio" id="pxVazio"><span class="t">Painel em branco</span>Clique duas vezes para criar uma ideia. Arraste a bolinha azul de uma ideia para ligar a outra (ou solte no vazio para criar a próxima). Ou aperte <b>M</b> e fale: a fala vira ideias.</div>' +
      '<div class="px-dica" id="pxDica"><kbd>2 cliques</kbd> nova ideia · <kbd>Tab</kbd> ideia ligada · <kbd>Enter</kbd> editar · <kbd>1–7</kbd> tipo · <kbd>M</kbd> falar · <kbd>Del</kbd> apagar · <kbd>Ctrl+Z</kbd> desfazer · roda do mouse: zoom · arrastar o fundo: mover</div>' +
      '<div class="px-zoom"><button type="button" data-px="zmenos" aria-label="Diminuir zoom">−</button><button type="button" data-px="enquadrar" aria-label="Enquadrar">⤢</button><button type="button" data-px="zmais" aria-label="Aumentar zoom">+</button></div>' +
      '<div class="px-lado" id="pxLado" aria-label="Análise da correção"></div>' +
      '<div class="px-mat" id="pxMat" aria-label="Materiais da correção"></div>' +
      '<input type="file" id="pxAddArq" multiple accept=".pdf,.csv,.xlsx,.xls,.txt,.md" hidden>' +
      '</div>';
    document.body.appendChild(RAIZ);
    ligarEventos();
    return RAIZ;
  }
  function fechar() {
    pararTimer(); pararGravacao(true);
    salvarAgora();
    if (document.fullscreenElement) { try { document.exitFullscreen(); } catch (e) { /* ignora */ } }
    if (RAIZ) { RAIZ.remove(); RAIZ = null; }
  }

  /* ------------------------------------------------------------------ abrir */
  async function abrir(opts) {
    opts = opts || {};
    P.top = { id: opts.idTopico || '', materia: opts.materia || '', topico: opts.topico || 'Painel livre' };
    montar();
    $('pxTitulo').textContent = P.top.topico;
    $('pxSub').textContent = (P.top.materia ? P.top.materia + ' · ' : '') + 'Painel de ideias';
    marcarTipo();
    carregarConfig();
    let p = null;
    if (opts.idPainel) p = await lerPainel(opts.idPainel);
    else if (!opts.novo) p = await ultimoRascunho();
    carregarDoPainel(p);
    abrirMateriais(true);
    atualizarFontes();
  }
  function carregarDoPainel(p) {
    P.painel = p ? { id: p.id, data: p.data_painel, status: p.status, escopo: p.escopo || '' } : { id: null, data: hojeISO(), status: 'rascunho', escopo: '' };
    const d = (p && p.dados) || {};
    P.nos = Array.isArray(d.nos) ? d.nos : []; P.ligs = Array.isArray(d.ligacoes) ? d.ligacoes : [];
    P.vista = d.vista && d.vista.z ? d.vista : { x: 0, y: 0, z: 1 };
    P.corr = (p && p.correcao) || null; P.segundos = (p && p.segundos) || 0; P.inicio = 0;
    P.undo = []; P.redo = []; P.sel = null; P.edit = null; P.tamanhos = {};
    /* rascunho local mais novo que o da nuvem (ex.: caiu a conexão) */
    try {
      const loc = JSON.parse(localStorage.getItem(chaveLocal()) || 'null');
      if (loc && (!p || Number(loc.em || 0) > new Date(p.atualizado_em || 0).getTime()) && (!p || loc.id === p.id || (!loc.id && !p.id))) {
        P.nos = loc.nos || P.nos; P.ligs = loc.ligs || P.ligs; P.segundos = Math.max(P.segundos, loc.segundos || 0);
      }
    } catch (e) { /* ignora */ }
    if (!P.nos.length) P.vista = { x: palco().clientWidth / 2 - 120, y: palco().clientHeight / 2 - 60, z: 1 };
    desenhar(true);
    if (P.nos.length && !(d.vista && d.vista.z)) enquadrar();
    atualizarTimer();
    $('pxBtnAnalise').hidden = !P.corr;
    if (P.corr) desenharAnalise(false);
    sugestaoUltimaVez(p);
  }
  async function sugestaoUltimaVez(p) {
    if (p || !P.top.id) return;
    try {
      const c = cli(); if (!c) return;
      const { data } = await c.from('paineis').select('correcao,data_painel').eq('id_topico', P.top.id).eq('status', 'corrigido').eq('excluido', false).order('criado_em', { ascending: false }).limit(1);
      const corr = data && data[0] && data[0].correcao; if (!corr || !Array.isArray(corr.omissoes) || !corr.omissoes.length) return;
      const v = $('pxVazio'); if (!v || P.nos.length) return;
      v.style.pointerEvents = 'auto';
      v.insertAdjacentHTML('beforeend', '<div style="margin-top:12px"><button type="button" class="px-btn" data-px="pistas" style="background:#fffdf6;color:#333;border-color:#c9c0a8">Ver o que faltou na última vez (' + dataBR(data[0].data_painel) + ')</button><div id="pxPistas" hidden style="margin-top:8px;font-size:13px;color:#8a2a2a"></div></div>');
      $('pxPistas').textContent = corr.omissoes.slice(0, 8).map((o) => o.texto).join(' · ');
    } catch (e) { /* ignora */ }
  }

  /* ------------------------------------------------------------------ dados (nuvem e aparelho) */
  const chaveLocal = () => 'PAINEL_' + (P.top && P.top.id || 'livre') + '_' + (P.painel && P.painel.id || 'novo');
  async function lerPainel(id) {
    const c = cli(); if (!c) return null;
    try { const { data } = await c.from('paineis').select('*').eq('id', id).single(); return data || null; } catch (e) { return null; }
  }
  async function ultimoRascunho() {
    const c = cli(); if (!c || !P.top.id) return null;
    try {
      const { data } = await c.from('paineis').select('*').eq('id_topico', P.top.id).eq('excluido', false).eq('data_painel', hojeISO()).order('atualizado_em', { ascending: false }).limit(1);
      return (data && data[0]) || null;
    } catch (e) { return null; }
  }
  let tSalvar = null, salvando = false, deNovo = false;
  function agendarSalvar() {
    try { localStorage.setItem(chaveLocal(), JSON.stringify({ id: P.painel && P.painel.id, nos: P.nos, ligs: P.ligs, segundos: Math.round(segundosAtuais()), em: Date.now() })); } catch (e) { /* ignora */ }
    clearTimeout(tSalvar); tSalvar = setTimeout(salvarAgora, 900);
  }
  async function salvarAgora() {
    clearTimeout(tSalvar);
    if (!P.painel || (!P.nos.length && !P.painel.id)) return true;
    if (salvando) { deNovo = true; return true; }
    const c = cli(); if (!c) return false;
    salvando = true;
    try {
      await uid();
      const linha = {
        id_topico: P.top.id, materia: P.top.materia, topico: P.top.topico, escopo: P.painel.escopo || '',
        segundos: Math.round(segundosAtuais()), dados: { nos: P.nos, ligacoes: P.ligs, vista: P.vista },
        correcao: P.corr, cobertura: P.corr ? metricas().cobertura : null, precisao: P.corr ? metricas().precisao : null,
        status: P.corr ? 'corrigido' : 'rascunho', atualizado_em: new Date().toISOString()
      };
      let res;
      if (P.painel.id) res = await c.from('paineis').update(linha).eq('id', P.painel.id).select('id').single();
      else {
        const antes = chaveLocal();
        res = await c.from('paineis').insert(Object.assign({ data_painel: P.painel.data || hojeISO() }, linha)).select('id').single();
        if (!res.error) { P.painel.id = res.data.id; try { localStorage.removeItem(antes); } catch (e) { /* ignora */ } }
      }
      if (res.error) throw res.error;
      try { localStorage.removeItem(chaveLocal()); } catch (e) { /* ignora */ }
      return true;
    } catch (e) {
      console.warn('[Painel] salvar', e);
      return false;
    } finally {
      salvando = false;
      if (deNovo) { deNovo = false; setTimeout(salvarAgora, 300); }
    }
  }

  /* ------------------------------------------------------------------ desfazer / refazer */
  const foto = () => JSON.stringify({ n: P.nos, l: P.ligs });
  function antesDeMudar() { P.undo.push(foto()); if (P.undo.length > 120) P.undo.shift(); P.redo = []; }
  function desfazer() { if (!P.undo.length) return; P.redo.push(foto()); const s = JSON.parse(P.undo.pop()); P.nos = s.n; P.ligs = s.l; P.sel = null; desenhar(true); agendarSalvar(); }
  function refazer() { if (!P.redo.length) return; P.undo.push(foto()); const s = JSON.parse(P.redo.pop()); P.nos = s.n; P.ligs = s.l; P.sel = null; desenhar(true); agendarSalvar(); }

  /* ------------------------------------------------------------------ cronômetro */
  function segundosAtuais() { return P.segundos + (P.inicio ? (Date.now() - P.inicio) / 1000 : 0); }
  function iniciarTimer() {
    if (P.inicio || P.corr) return;
    P.inicio = Date.now();
    pararTimer(true);
    P.timer = setInterval(atualizarTimer, 500);
  }
  function pararTimer(manterInicio) {
    if (P.timer) { clearInterval(P.timer); P.timer = null; }
    if (!manterInicio && P.inicio) { P.segundos = segundosAtuais(); P.inicio = 0; }
  }
  function atualizarTimer() {
    const el = $('pxTimer'); if (!el) return;
    const resta = P.alvo - segundosAtuais();
    if (P.corr) { el.textContent = mmss(segundosAtuais()); el.classList.remove('fim'); el.title = 'Tempo construindo o painel'; return; }
    if (resta > 0) { el.textContent = mmss(resta); el.classList.remove('fim'); } else { el.textContent = 'Tempo! +' + mmss(-resta); el.classList.add('fim'); }
  }

  /* ------------------------------------------------------------------ desenho */
  const palco = () => $('pxPalco');
  function aplicarVista() {
    const m = $('pxMundo'); const pc = palco(); if (!m || !pc) return;
    const v = P.vista;
    m.style.transform = 'translate(' + v.x + 'px,' + v.y + 'px) scale(' + v.z + ')';
    const g = 24 * v.z; pc.style.backgroundSize = g + 'px ' + g + 'px'; pc.style.backgroundPosition = v.x + 'px ' + v.y + 'px';
  }
  function classeCorr(tipo, id) {
    if (!P.corr) return '';
    const lista = tipo === 'no' ? P.corr.ideias : P.corr.ligacoes;
    const r = (lista || []).find((x) => x.id === id);
    return r && r.status ? ' c-' + r.status : '';
  }
  const linkQ = (c) => 'https://www.tecconcursos.com.br/questoes/' + encodeURIComponent(c);
  function htmlQuestoes(arr) {
    if (!Array.isArray(arr) || !arr.length) return '';
    return arr.map((q) => '<div class="px-ql"><a href="' + linkQ(q.codigo) + '" target="_blank" rel="noopener">Q' + esc(q.codigo) + '</a>' +
      ' <span class="mut">' + esc([q.banca, q.ano].filter(Boolean).join(' ')) + (q.gabarito ? ' · gabarito ' + esc(q.gabarito) : '') + '</span>' + (q.cobra ? '<br>' + esc(q.cobra) : '') + '</div>').join('');
  }
  function htmlNo(n) {
    const corr = P.corr && (P.corr.ideias || []).find((x) => x.id === n.id);
    const cor = corr && (corr.status === 'errado' || corr.status === 'parcial') && corr.correto ? '<div class="px-cor"><b>O certo é:</b> ' + esc(corr.correto) + '</div>' : '';
    const sinal = corr ? ({ certo: '✓', parcial: '~', errado: '✕', fora: '?' }[corr.status] || '') : '';
    return '<span class="px-tag">' + esc(NOME_TIPO[n.tipo] || 'Ideia') + '</span><div class="px-tx">' + esc(n.texto) + '</div>' + cor +
      '<span class="px-al" data-al="' + n.id + '" title="Arraste para ligar a outra ideia"></span><span class="px-badge" aria-hidden="true">' + sinal + '</span>' +
      (corr && corr.questoes && corr.questoes.length ? '<span class="px-q on" title="Questões do TEC que cobram esta ideia (clique na ideia)">' + corr.questoes.length + ' Q</span>' : '');
  }
  function desenhar(tudo) {
    const m = $('pxMundo'); if (!m) return;
    aplicarVista();
    $('pxVazio').style.display = P.nos.length ? 'none' : '';
    /* ideias: reaproveita o elemento (não destrói a que está em edição) */
    const vivos = new Set();
    P.nos.forEach((n) => {
      vivos.add(n.id);
      let el = m.querySelector('.px-no[data-id="' + n.id + '"]');
      const cls = 'px-no t-' + n.tipo + (P.sel && P.sel.tipo === 'no' && P.sel.id === n.id ? ' sel' : '') + (P.edit === n.id ? ' editando' : '') + classeCorr('no', n.id);
      if (!el) { el = document.createElement('div'); el.dataset.id = n.id; el.innerHTML = htmlNo(n); m.appendChild(el); }
      else if (tudo && P.edit !== n.id) el.innerHTML = htmlNo(n);
      el.className = cls;
      el.style.left = n.x + 'px'; el.style.top = n.y + 'px';
    });
    m.querySelectorAll('.px-no').forEach((el) => { if (!vivos.has(el.dataset.id)) el.remove(); });
    medir();
    desenharOmissoes();
    desenharLigacoes();
    RAIZ.classList.toggle('px-oculta', !P.mostrar);
  }
  function medir() {
    const m = $('pxMundo');
    m.querySelectorAll('.px-no').forEach((el) => { P.tamanhos[el.dataset.id] = { w: el.offsetWidth, h: el.offsetHeight }; });
    m.querySelectorAll('.px-omi').forEach((el) => { P.tamanhos[el.dataset.omi] = { w: el.offsetWidth, h: el.offsetHeight }; });
  }
  function caixa(id) {
    const n = noPorId(id) || omiPorId(id); if (!n) return null;
    const t = P.tamanhos[id] || { w: 140, h: 44 };
    return { x: n.x, y: n.y, w: t.w, h: t.h, cx: n.x + t.w / 2, cy: n.y + t.h / 2 };
  }
  function borda(b, tx, ty) {
    const dx = tx - b.cx, dy = ty - b.cy;
    if (!dx && !dy) return { x: b.cx, y: b.cy };
    const t = Math.min(dx ? (b.w / 2 + 3) / Math.abs(dx) : Infinity, dy ? (b.h / 2 + 3) / Math.abs(dy) : Infinity);
    return { x: b.cx + dx * t, y: b.cy + dy * t };
  }
  function desenharLigacoes() {
    const g = $('pxG'); const m = $('pxMundo'); if (!g) return;
    let h = '';
    m.querySelectorAll('.px-rot').forEach((r) => r.remove());
    const rots = [];
    P.ligs.forEach((l) => {
      const a = caixa(l.de), b = caixa(l.para); if (!a || !b) return;
      const p1 = borda(a, b.cx, b.cy), p2 = borda(b, a.cx, a.cy);
      const d = 'M' + p1.x.toFixed(1) + ' ' + p1.y.toFixed(1) + 'L' + p2.x.toFixed(1) + ' ' + p2.y.toFixed(1);
      const sel = P.sel && P.sel.tipo === 'lig' && P.sel.id === l.id;
      const cc = classeCorr('lig', l.id);
      h += '<path class="vis' + (sel ? ' sel' : '') + (P.mostrar ? cc : '') + '" d="' + d + '" marker-end="url(#' + (P.mostrar && cc === ' c-errado' ? 'pxSetaV' : 'pxSeta') + ')"/>' +
        '<path class="hit" data-lig="' + l.id + '" d="' + d + '"/>';
      rots.push('<div class="px-rot' + (l.rotulo ? '' : ' vazio') + (sel ? ' sel' : '') + (P.mostrar ? cc : '') + '" data-lig="' + l.id + '" style="left:' + ((p1.x + p2.x) / 2).toFixed(1) + 'px;top:' + ((p1.y + p2.y) / 2).toFixed(1) + 'px">' + esc(l.rotulo || '') + '</div>');
    });
    /* omissões ligadas à ideia mais próxima (tracejado vermelho) */
    ((P.corr && P.corr.omissoes) || []).forEach((o) => {
      if (o.descartada || !o.perto_de || !noPorId(o.perto_de)) return;
      const a = caixa(o.perto_de), b = caixa(o._id); if (!a || !b) return;
      const p1 = borda(a, b.cx, b.cy), p2 = borda(b, a.cx, a.cy);
      h += '<path class="vis omi" d="M' + p1.x.toFixed(1) + ' ' + p1.y.toFixed(1) + 'L' + p2.x.toFixed(1) + ' ' + p2.y.toFixed(1) + '"/>';
    });
    if (P.tmp) h += '<path class="vis tmp" d="M' + P.tmp.x1 + ' ' + P.tmp.y1 + 'L' + P.tmp.x2 + ' ' + P.tmp.y2 + '"/>';
    g.innerHTML = h;
    m.insertAdjacentHTML('beforeend', rots.join(''));
  }

  /* omissões da correção: "fantasmas" vermelhos tracejados perto da ideia relacionada */
  const omiPorId = (id) => ((P.corr && P.corr.omissoes) || []).find((o) => o._id === id);
  function posicionarOmissoes() {
    const lista = (P.corr && P.corr.omissoes) || [];
    const usados = {};
    let maxX = 0, minY = Infinity;
    P.nos.forEach((n) => { const t = P.tamanhos[n.id] || { w: 160, h: 50 }; maxX = Math.max(maxX, n.x + t.w); minY = Math.min(minY, n.y); });
    if (!isFinite(minY)) minY = 0;
    let colY = minY;
    lista.forEach((o, i) => {
      if (!o._id) o._id = 'o' + i;
      if (typeof o.x === 'number') return;
      const ancora = o.perto_de && noPorId(o.perto_de);
      if (ancora) {
        const t = P.tamanhos[ancora.id] || { w: 160, h: 50 };
        const k = usados[ancora.id] = (usados[ancora.id] || 0) + 1;
        o.x = ancora.x + 30 + (k - 1) * 24; o.y = ancora.y + t.h + 40 + (k - 1) * 78;
      } else { o.x = maxX + 120; o.y = colY; colY += 92; }
      /* não cobre ideias nem outras omissões: desce até achar espaço */
      const ocupa = (x, y) => P.nos.some((n) => { const t = P.tamanhos[n.id] || { w: 160, h: 50 }; return x < n.x + t.w + 12 && x + 270 > n.x - 12 && y < n.y + t.h + 12 && y + 80 > n.y - 12; }) ||
        lista.some((q) => q !== o && typeof q.x === 'number' && q._pos && x < q.x + 280 && x + 270 > q.x - 10 && y < q.y + 88 && y + 80 > q.y - 8);
      let k = 0; while (ocupa(o.x, o.y) && k++ < 40) o.y += 46;
      o._pos = true;
    });
  }
  function desenharOmissoes() {
    const m = $('pxMundo');
    m.querySelectorAll('.px-omi').forEach((el) => el.remove());
    if (!P.corr || !Array.isArray(P.corr.omissoes)) return;
    posicionarOmissoes();
    const imp = { alta: 'importância alta', media: 'importância média', baixa: 'importância baixa' };
    P.corr.omissoes.forEach((o) => {
      if (o.descartada) return;
      const el = document.createElement('div'); el.className = 'px-omi'; el.dataset.omi = o._id;
      el.style.left = o.x + 'px'; el.style.top = o.y + 'px';
      el.innerHTML = '<span class="px-tag">Faltou</span>' + esc(o.texto) + '<small>' + esc([imp[o.importancia] || '', o.incidencia || '', o.fonte || '', o.questoes && o.questoes.length ? (o.questoes.length === 1 ? '1 questão no TEC' : o.questoes.length + ' questões no TEC') : ''].filter(Boolean).join(' · ')) + '</small>';
      m.appendChild(el);
    });
    medir();
  }

  /* ------------------------------------------------------------------ edição das ideias */
  function criarNo(x, y, texto, tipo, semDesfazer) {
    if (!semDesfazer) antesDeMudar();
    const n = { id: novoId('n'), x: Math.round(x), y: Math.round(y), texto: texto || '', tipo: tipo || P.tipo };
    P.nos.push(n); iniciarTimer();
    return n;
  }
  function ligar(de, para, rotulo, semDesfazer) {
    if (!de || !para || de === para) return null;
    if (P.ligs.some((l) => l.de === de && l.para === para)) return null;
    if (!semDesfazer) antesDeMudar();
    const alvo = noPorId(para);
    const l = { id: novoId('l'), de, para, rotulo: rotulo != null ? rotulo : (alvo && ROT_AUTO[alvo.tipo]) || '' };
    P.ligs.push(l);
    return l;
  }
  function editar(id, selecionarTudo) {
    terminarEdicao();
    const n = noPorId(id); if (!n) return;
    P.edit = id; P.sel = { tipo: 'no', id };
    desenhar();
    const el = $('pxMundo').querySelector('.px-no[data-id="' + id + '"] .px-tx'); if (!el) return;
    el.setAttribute('contenteditable', 'true'); el.focus();
    const r = document.createRange(); r.selectNodeContents(el); if (!selecionarTudo) r.collapse(false);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    P._textoAntes = n.texto;
  }
  function terminarEdicao() {
    if (!P.edit) return;
    const id = P.edit; P.edit = null;
    const n = noPorId(id);
    const el = $('pxMundo') && $('pxMundo').querySelector('.px-no[data-id="' + id + '"] .px-tx');
    if (el) el.removeAttribute('contenteditable');
    if (n) {
      const t = el ? el.innerText.replace(/ /g, ' ').replace(/\n+$/, '').trim() : n.texto;
      if (!t) { P.nos = P.nos.filter((x) => x.id !== id); P.ligs = P.ligs.filter((l) => l.de !== id && l.para !== id); if (P.sel && P.sel.id === id) P.sel = null; }
      else if (t !== P._textoAntes) { P.undo.push(JSON.stringify({ n: P.nos.map((x) => x.id === id ? Object.assign({}, x, { texto: P._textoAntes || '' }) : x), l: P.ligs })); n.texto = t; }
      else n.texto = t;
    }
    desenhar(true); agendarSalvar();
  }
  function filhoDe(id) {
    const n = noPorId(id); if (!n) return null;
    const t = P.tamanhos[id] || { w: 160, h: 50 };
    const filhos = P.ligs.filter((l) => l.de === id).map((l) => noPorId(l.para)).filter(Boolean);
    let y = n.y;
    if (filhos.length) { const ult = filhos.reduce((a, b) => (b.y > a.y ? b : a)); y = ult.y + (P.tamanhos[ult.id] || { h: 50 }).h + 26; }
    antesDeMudar();
    const f = criarNo(n.x + t.w + 90, y, '', P.tipo === 'conceito' && n.tipo === 'conceito' ? 'conceito' : P.tipo, true);
    ligar(id, f.id, null, true);
    desenhar(true);
    editar(f.id);
    return f;
  }
  function apagarSelecionado() {
    if (!P.sel) return;
    antesDeMudar();
    if (P.sel.tipo === 'no') { const id = P.sel.id; P.nos = P.nos.filter((x) => x.id !== id); P.ligs = P.ligs.filter((l) => l.de !== id && l.para !== id); }
    else P.ligs = P.ligs.filter((l) => l.id !== P.sel.id);
    P.sel = null; fecharPop(); desenhar(true); agendarSalvar();
  }
  function marcarTipo() { RAIZ.querySelectorAll('[data-px="tipo"]').forEach((b) => b.classList.toggle('on', b.dataset.v === P.tipo)); }
  function definirTipo(t) {
    if (P.edit) terminarEdicao();
    if (P.sel && P.sel.tipo === 'no' && !P.edit) {
      const n = noPorId(P.sel.id);
      if (n && n.tipo !== t) {
        antesDeMudar();
        const antigo = ROT_AUTO[n.tipo] || '';
        P.ligs.forEach((l) => { if (l.para === n.id && (l.rotulo || '') === antigo) l.rotulo = ROT_AUTO[t] || ''; });
        n.tipo = t; desenhar(true); agendarSalvar();
      }
    }
    P.tipo = t; marcarTipo();
  }

  /* ------------------------------------------------------------------ coordenadas */
  function paraMundo(cx, cy) { const r = palco().getBoundingClientRect(); return { x: (cx - r.left - P.vista.x) / P.vista.z, y: (cy - r.top - P.vista.y) / P.vista.z }; }
  function zoomEm(fator, cx, cy) {
    const r = palco().getBoundingClientRect();
    if (cx == null) { cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
    const antes = paraMundo(cx, cy);
    P.vista.z = Math.min(2.5, Math.max(0.2, P.vista.z * fator));
    P.vista.x = cx - r.left - antes.x * P.vista.z; P.vista.y = cy - r.top - antes.y * P.vista.z;
    aplicarVista(); fecharPop(); agendarVista();
  }
  let tVista = null;
  function agendarVista() { clearTimeout(tVista); tVista = setTimeout(() => { if (P.nos.length) agendarSalvar(); }, 1500); }
  function enquadrar() {
    const itens = P.nos.map((n) => caixa(n.id)).concat(((P.corr && P.mostrar && P.corr.omissoes) || []).filter((o) => !o.descartada).map((o) => caixa(o._id))).filter(Boolean);
    if (!itens.length) return;
    const x1 = Math.min(...itens.map((b) => b.x)), y1 = Math.min(...itens.map((b) => b.y));
    const x2 = Math.max(...itens.map((b) => b.x + b.w)), y2 = Math.max(...itens.map((b) => b.y + b.h));
    const pc = palco(); const lado = $('pxLado') && $('pxLado').classList.contains('on') ? $('pxLado').offsetWidth : 0;
    const esq = pc.classList.contains('mat-on') ? 300 : 0;
    const W = pc.clientWidth - lado - esq - 80, H = pc.clientHeight - 110;
    const z = Math.min(1.4, Math.max(0.2, Math.min(W / Math.max(1, x2 - x1), H / Math.max(1, y2 - y1))));
    P.vista = { z, x: esq + 40 + (W - (x2 - x1) * z) / 2 - x1 * z, y: 40 + (H - (y2 - y1) * z) / 2 - y1 * z };
    aplicarVista(); desenharLigacoes();
  }

  /* ------------------------------------------------------------------ popovers */
  function fecharPop() { const p = RAIZ && RAIZ.querySelector('.px-pop'); if (p) p.remove(); }
  function abrirPop(html, cx, cy) {
    fecharPop();
    const pc = palco(); const r = pc.getBoundingClientRect();
    const d = document.createElement('div'); d.className = 'px-pop'; d.innerHTML = html;
    pc.appendChild(d);
    let x = cx - r.left + 12, y = cy - r.top + 12;
    x = Math.min(x, pc.clientWidth - d.offsetWidth - 10); y = Math.min(y, pc.clientHeight - d.offsetHeight - 10);
    d.style.left = Math.max(8, x) + 'px'; d.style.top = Math.max(8, y) + 'px';
    return d;
  }
  function popRotulo(id, cx, cy) {
    const l = ligPorId(id); if (!l) return;
    const corr = P.corr && P.mostrar && (P.corr.ligacoes || []).find((x) => x.id === id);
    let h = '<h4>Ligação</h4>';
    if (corr) h += popCorrecao(corr, 'lig', id);
    h += '<p class="mut" style="margin-top:8px">Rótulo do traço:</p><div class="px-acts">' + ROTULOS.map((r) => '<button type="button" data-rot="' + esc(r) + '" class="' + (l.rotulo === r ? 'on' : '') + '">' + esc(r) + '</button>').join('') +
      '<button type="button" data-rot="">sem rótulo</button></div><input type="text" id="pxRotLivre" placeholder="Outro rótulo (Enter)" value="' + esc(ROTULOS.indexOf(l.rotulo) < 0 ? (l.rotulo || '') : '') + '">' +
      '<div class="px-acts"><button type="button" data-inv="1">Inverter a seta</button><button type="button" data-apagalig="1">Apagar ligação</button></div>';
    const d = abrirPop(h, cx, cy); d.dataset.lig = id;
  }
  function popCorrecao(corr, tipo, id) {
    const rot = { certo: ['ok', 'Certo'], parcial: ['par', 'Parcialmente certo'], errado: ['err', 'Errado'], fora: ['mut', 'Não consta no material'] }[corr.status] || ['mut', corr.status || ''];
    let h = '<p class="' + rot[0] + '"><b>' + rot[1] + '</b></p>';
    if (corr.comentario) h += '<p>' + esc(corr.comentario) + '</p>';
    if (corr.correto && corr.status !== 'certo') h += '<p class="err"><b>O certo é:</b> ' + esc(corr.correto) + '</p>';
    if (corr.fonte) h += '<p class="mut">Fonte: ' + esc(corr.fonte) + '</p>';
    if (corr.questoes && corr.questoes.length) h += '<h4 style="margin-top:10px">Questões que cobram isto</h4>' + htmlQuestoes(corr.questoes);
    h += '<p class="mut" style="margin-top:8px">Discorda da IA? Ajuste:</p><div class="px-acts">' +
      [['certo', 'Certo'], ['parcial', 'Parcial'], ['errado', 'Errado']].map((s) => '<button type="button" data-st="' + s[0] + '" data-alvo="' + tipo + '|' + id + '" class="' + (corr.status === s[0] ? 'on' : '') + '">' + s[1] + '</button>').join('') + '</div>';
    return h;
  }
  function popNo(id, cx, cy) {
    const corr = P.corr && (P.corr.ideias || []).find((x) => x.id === id);
    if (!corr) return;
    abrirPop('<h4>Correção da ideia</h4>' + popCorrecao(corr, 'no', id), cx, cy);
  }
  function popOmissao(oid, cx, cy) {
    const o = omiPorId(oid); if (!o) return;
    let h = '<h4 class="err">Faltou no painel</h4><p><b>' + esc(o.texto) + '</b></p>';
    if (o.detalhe) h += '<p>' + esc(o.detalhe) + '</p>';
    if (o.incidencia) h += '<p class="mut">Nas questões: ' + esc(o.incidencia) + '</p>';
    if (o.fonte) h += '<p class="mut">Fonte: ' + esc(o.fonte) + '</p>';
    if (o.questoes && o.questoes.length) h += '<h4 style="margin-top:10px">Questões que cobram isto</h4>' + htmlQuestoes(o.questoes);
    h += '<div class="px-acts"><button type="button" data-descartar="' + esc(oid) + '">Eu tinha posto isso: descartar</button></div>';
    abrirPop(h, cx, cy);
  }

  /* ------------------------------------------------------------------ eventos do palco */
  let arr = null; /* { modo: 'pan'|'mover'|'ligar'|'omi', ... } */
  function ligarEventos() {
    const pc = palco();
    pc.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return;
      if (e.target.closest('.px-pop') || e.target.closest('.px-lado') || e.target.closest('.px-mat') || e.target.closest('.px-zoom') || e.target.closest('.px-vazio button') || e.target.closest('.px-ocup')) return;
      const al = e.target.closest('.px-al');
      const no = e.target.closest('.px-no');
      const omi = e.target.closest('.px-omi');
      const hit = e.target.closest('[data-lig]');
      fecharPop();
      if (al) {
        e.preventDefault(); terminarEdicao();
        const b = caixa(al.dataset.al);
        arr = { modo: 'ligar', de: al.dataset.al, x0: e.clientX, y0: e.clientY };
        P.tmp = { x1: b.cx, y1: b.cy, x2: b.cx, y2: b.cy };
        pc.setPointerCapture(e.pointerId); return;
      }
      if (no) {
        const id = no.dataset.id;
        if (P.edit === id) return; /* clique dentro do texto em edição */
        terminarEdicao();
        if (e.shiftKey && P.sel && P.sel.tipo === 'no' && P.sel.id !== id) { ligar(P.sel.id, id); P.sel = { tipo: 'no', id }; desenhar(true); agendarSalvar(); return; }
        P.sel = { tipo: 'no', id }; desenhar();
        const n = noPorId(id);
        arr = { modo: 'mover', id, x0: e.clientX, y0: e.clientY, nx: n.x, ny: n.y, mexeu: false };
        return;
      }
      if (omi) {
        terminarEdicao();
        const o = omiPorId(omi.dataset.omi);
        arr = { modo: 'omi', id: omi.dataset.omi, x0: e.clientX, y0: e.clientY, nx: o.x, ny: o.y, mexeu: false };
        return;
      }
      if (hit) {
        terminarEdicao();
        P.sel = { tipo: 'lig', id: hit.dataset.lig }; desenharLigacoes();
        popRotulo(hit.dataset.lig, e.clientX, e.clientY); return;
      }
      terminarEdicao();
      if (P.sel) { P.sel = null; desenhar(); }
      arr = { modo: 'pan', x0: e.clientX, y0: e.clientY, vx: P.vista.x, vy: P.vista.y, mexeu: false };
      pc.classList.add('pan');
    });
    pc.addEventListener('pointermove', (e) => {
      if (!arr) return;
      const dx = e.clientX - arr.x0, dy = e.clientY - arr.y0;
      if (Math.abs(dx) + Math.abs(dy) > 3) arr.mexeu = true;
      if (arr.mexeu && !arr.cap) { arr.cap = true; try { pc.setPointerCapture(e.pointerId); } catch (er) { /* ignora */ } }
      if (arr.modo === 'pan') { P.vista.x = arr.vx + dx; P.vista.y = arr.vy + dy; aplicarVista(); }
      else if (arr.modo === 'mover' && arr.mexeu) {
        if (!arr.gravou) { antesDeMudar(); arr.gravou = true; }
        const n = noPorId(arr.id); n.x = Math.round(arr.nx + dx / P.vista.z); n.y = Math.round(arr.ny + dy / P.vista.z);
        const el = $('pxMundo').querySelector('.px-no[data-id="' + n.id + '"]'); if (el) { el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; }
        desenharLigacoes();
      } else if (arr.modo === 'omi' && arr.mexeu) {
        const o = omiPorId(arr.id); o.x = Math.round(arr.nx + dx / P.vista.z); o.y = Math.round(arr.ny + dy / P.vista.z);
        const el = $('pxMundo').querySelector('.px-omi[data-omi="' + o._id + '"]'); if (el) { el.style.left = o.x + 'px'; el.style.top = o.y + 'px'; }
        desenharLigacoes();
      } else if (arr.modo === 'ligar') {
        const w = paraMundo(e.clientX, e.clientY); P.tmp.x2 = w.x; P.tmp.y2 = w.y; desenharLigacoes();
      }
    });
    const soltar = (e) => {
      if (!arr) return;
      const a = arr; arr = null; pc.classList.remove('pan');
      if (a.modo === 'ligar') {
        P.tmp = null;
        const alvoEl = document.elementFromPoint(e.clientX, e.clientY);
        const alvo = alvoEl && alvoEl.closest && alvoEl.closest('.px-no');
        if (alvo && alvo.dataset.id !== a.de) { ligar(a.de, alvo.dataset.id); P.sel = { tipo: 'no', id: alvo.dataset.id }; desenhar(true); agendarSalvar(); }
        else if (!alvo && Math.abs(e.clientX - a.x0) + Math.abs(e.clientY - a.y0) > 20) {
          antesDeMudar();
          const w = paraMundo(e.clientX, e.clientY);
          const tipo = P.tipo === 'conceito' ? 'exemplo' : P.tipo;
          const n = criarNo(w.x - 20, w.y - 22, '', tipo, true); ligar(a.de, n.id, null, true);
          desenhar(true); editar(n.id);
        } else desenharLigacoes();
        return;
      }
      if (a.modo === 'mover') { if (a.mexeu) agendarSalvar(); else if (P.corr && P.mostrar) popNo(a.id, e.clientX, e.clientY); return; }
      if (a.modo === 'omi') { if (a.mexeu) agendarSalvar(); else popOmissao(a.id, e.clientX, e.clientY); return; }
      if (a.modo === 'pan' && a.mexeu) agendarVista();
    };
    pc.addEventListener('pointerup', soltar);
    pc.addEventListener('pointercancel', soltar);
    pc.addEventListener('dblclick', (e) => {
      if (e.target.closest('.px-pop') || e.target.closest('.px-lado') || e.target.closest('.px-mat') || e.target.closest('.px-zoom') || e.target.closest('.px-omi') || e.target.closest('.px-fundo')) return;
      const no = e.target.closest('.px-no');
      if (no) { editar(no.dataset.id); return; }
      if (e.target.closest('[data-lig]')) return;
      const w = paraMundo(e.clientX, e.clientY);
      const n = criarNo(w.x - 60, w.y - 22, '', P.tipo);
      P.sel = { tipo: 'no', id: n.id }; desenhar(true); editar(n.id);
    });
    pc.addEventListener('wheel', (e) => { if (e.target.closest('.px-lado') || e.target.closest('.px-pop') || e.target.closest('.px-mat') || e.target.closest('.px-fundo')) return; e.preventDefault(); zoomEm(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX, e.clientY); }, { passive: false });
    pc.addEventListener('input', (e) => { if (P.edit && e.target.closest('.px-tx')) { medir(); desenharLigacoes(); } });
    RAIZ.addEventListener('change', (e) => {
      if (e.target.id === 'pxAddArq') { const fs = Array.from(e.target.files || []); if (fs.length) adicionarArquivos(e.target.dataset.tipo || 'outro', fs); return; }
      if (e.target.dataset && e.target.dataset.fonte) gravarMarca(e.target.dataset.fonte, e.target.checked);
      if (e.target.id === 'pxEscopo' && P.painel) { P.painel.escopo = (e.target.value || '').trim(); agendarSalvar(); }
    });
    pc.addEventListener('paste', (e) => {
      if (!P.edit) return; e.preventDefault();
      aviso('No painel não dá para colar: escreva ou fale de memória.', true);
    });

    /* cliques nos botões */
    RAIZ.addEventListener('click', (e) => {
      const rb = e.target.closest('[data-rot]');
      if (rb) { const pop = rb.closest('.px-pop'); const l = pop && ligPorId(pop.dataset.lig); if (l) { antesDeMudar(); l.rotulo = rb.dataset.rot; fecharPop(); desenharLigacoes(); agendarSalvar(); } return; }
      if (e.target.closest('[data-inv]')) { const pop = e.target.closest('.px-pop'); const l = pop && ligPorId(pop.dataset.lig); if (l) { antesDeMudar(); const d = l.de; l.de = l.para; l.para = d; fecharPop(); desenharLigacoes(); agendarSalvar(); } return; }
      if (e.target.closest('[data-apagalig]')) { const pop = e.target.closest('.px-pop'); if (pop) { P.sel = { tipo: 'lig', id: pop.dataset.lig }; apagarSelecionado(); } return; }
      const st = e.target.closest('[data-st]');
      if (st) { const [tipo, id] = st.dataset.alvo.split('|'); ajustarStatus(tipo, id, st.dataset.st); fecharPop(); return; }
      const ds = e.target.closest('[data-descartar]');
      if (ds) { const o = omiPorId(ds.dataset.descartar); if (o) { o.descartada = true; fecharPop(); desenhar(true); desenharAnalise(false); agendarSalvar(); } return; }
      const ad = e.target.closest('[data-add]');
      if (ad) { const inp = $('pxAddArq'); inp.dataset.tipo = ad.dataset.add; inp.value = ''; inp.click(); return; }
      const it = e.target.closest('[data-foco]');
      if (it) { focar(it.dataset.foco); return; }
      const b = e.target.closest('[data-px]'); if (!b) { if (!e.target.closest('.px-menu')) $('pxMenu') && $('pxMenu').classList.remove('on'); return; }
      const a = b.dataset.px;
      if (a !== 'menu') $('pxMenu').classList.remove('on');
      if (a === 'fechar') fechar();
      else if (a === 'menu') $('pxMenu').classList.toggle('on');
      else if (a === 'tipo') definirTipo(b.dataset.v);
      else if (a === 'falar') alternarGravacao();
      else if (a === 'corrigir') iniciarCorrecao();
      else if (a === 'analise') { const l = $('pxLado'); l.classList.toggle('on'); }
      else if (a === 'fecharanalise') $('pxLado').classList.remove('on');
      else if (a === 'mostrar') { P.mostrar = !P.mostrar; $('pxMostrar').textContent = P.mostrar ? 'Esconder a correção' : 'Mostrar a correção'; desenhar(true); }
      else if (a === 'historico') historico();
      else if (a === 'novo') { if (confirm('Começar um painel novo, em branco, para este tópico? O atual fica salvo nos painéis anteriores.')) { salvarAgora(); pararTimer(); carregarDoPainel(null); } }
      else if (a === 'fontes') dialogoFontes();
      else if (a === 'materiais') { abrirMateriais(); if (P.fontes === undefined) atualizarFontes(); }
      else if (a === 'liberarpasta') liberarPasta();
      else if (a === 'config') dialogoConfig();
      else if (a === 'enquadrar') enquadrar();
      else if (a === 'zmais') zoomEm(1.2);
      else if (a === 'zmenos') zoomEm(1 / 1.2);
      else if (a === 'tela') { try { if (!document.fullscreenElement) document.documentElement.requestFullscreen(); else document.exitFullscreen(); } catch (er) { /* ignora */ } }
      else if (a === 'pistas') { const p = $('pxPistas'); if (p) p.hidden = !p.hidden; }
      else if (a === 'copiar') copiarVermelhos();
      else if (a === 'abrirpainel') { $('pxFundo') && $('pxFundo').remove(); salvarAgora(); lerPainel(b.dataset.id).then((p) => { pararTimer(); carregarDoPainel(p); }); }
      else if (a === 'fecharmodal') { const f = b.closest('.px-fundo'); if (f) f.remove(); }
    });
  }
  /* teclado: captura na janela enquanto o painel está aberto (as telas de baixo não recebem as teclas) */
  function teclado(e) {
    if (!RAIZ) return;
    e.stopPropagation();
    const t = e.target;
    if (P.edit && t && t.closest && t.closest('.px-tx')) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const id = P.edit; terminarEdicao(); P.sel = { tipo: 'no', id }; desenhar(); }
      else if (e.key === 'Escape') { e.preventDefault(); terminarEdicao(); }
      else if (e.key === 'Tab') { e.preventDefault(); const id = P.edit; terminarEdicao(); if (noPorId(id)) filhoDe(id); }
      return;
    }
    if (t && t.id === 'pxRotLivre' && e.key === 'Enter') { const pop = t.closest('.px-pop'); const l = pop && ligPorId(pop.dataset.lig); if (l) { antesDeMudar(); l.rotulo = t.value.trim(); fecharPop(); desenharLigacoes(); agendarSalvar(); } return; }
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (P.edit) terminarEdicao();
    if (RAIZ.querySelector('.px-fundo')) { if (e.key === 'Escape') RAIZ.querySelector('.px-fundo').remove(); return; }
    const k = e.key;
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'Z')) { e.preventDefault(); if (e.shiftKey) refazer(); else desfazer(); return; }
    if ((e.ctrlKey || e.metaKey) && (k === 'y' || k === 'Y')) { e.preventDefault(); refazer(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[1-7]$/.test(k)) { e.preventDefault(); definirTipo(TIPOS[Number(k) - 1][0]); return; }
    if (k === 'Tab' && P.sel && P.sel.tipo === 'no') { e.preventDefault(); filhoDe(P.sel.id); return; }
    if (k === 'Enter' && P.sel && P.sel.tipo === 'no') { e.preventDefault(); editar(P.sel.id); return; }
    if ((k === 'Delete' || k === 'Backspace') && P.sel) { e.preventDefault(); apagarSelecionado(); return; }
    if (k === 'm' || k === 'M') { e.preventDefault(); alternarGravacao(); return; }
    if (k === 'f' || k === 'F') { e.preventDefault(); enquadrar(); return; }
    if (k === 'Escape') { fecharPop(); if ($('pxLado').classList.contains('on')) $('pxLado').classList.remove('on'); else if (P.sel) { P.sel = null; desenhar(); } }
  }
  window.addEventListener('keydown', teclado, true);

  /* ------------------------------------------------------------------ configuração da IA */
  const CFG = { chave: '', modelo: 'gemini-3.8-flash', dividir: true };
  const CFG_CHAVE = 'painel_gemini';
  async function carregarConfig() {
    try { const l = JSON.parse(localStorage.getItem('PAINEL_GEMINI') || 'null'); if (l) Object.assign(CFG, l); } catch (e) { /* ignora */ }
    const c = cli(); if (!c) return;
    try {
      const { data } = await c.from('configuracoes').select('valor').eq('chave', CFG_CHAVE).limit(1);
      const v = data && data[0] && data[0].valor; if (v) { Object.assign(CFG, JSON.parse(v)); localStorage.setItem('PAINEL_GEMINI', JSON.stringify(CFG)); }
    } catch (e) { /* ignora */ }
  }
  async function gravarConfig() {
    try { localStorage.setItem('PAINEL_GEMINI', JSON.stringify(CFG)); } catch (e) { /* ignora */ }
    const c = cli(); if (!c) return;
    try { await uid(); await c.from('configuracoes').upsert({ user_id: UID, chave: CFG_CHAVE, valor: JSON.stringify(CFG), descricao: 'Painel de ideias: chave e modelo do Gemini' }, { onConflict: 'user_id,chave' }); } catch (e) { console.warn('[Painel] config', e); }
  }
  function modal(html) {
    const f = document.createElement('div'); f.className = 'px-fundo'; f.id = 'pxFundo';
    f.innerHTML = '<div class="px-dlg" role="dialog" aria-modal="true">' + html + '</div>';
    palco().appendChild(f);
    f.addEventListener('pointerdown', (e) => { if (e.target === f) f.remove(); });
    return f;
  }
  function dialogoConfig(depois) {
    const f = modal('<h3>Configurar a IA (Gemini)</h3>' +
      '<p>A transcrição da fala e a correção usam a API do Gemini com a sua chave. A chave fica só na sua conta (Supabase, com acesso restrito a você) e neste aparelho.</p>' +
      '<p>Para criar a chave: abra <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>, entre com a sua conta Google, clique em <b>Create API key</b> e cole aqui.</p>' +
      '<label class="px-l" for="pxChave">Chave da API do Gemini</label><input type="password" id="pxChave" autocomplete="off" placeholder="Cole aqui a chave (botão Copiar chave no AI Studio)" value="' + esc(CFG.chave) + '">' +
      '<label class="px-l" for="pxModelo">Modelo</label><select id="pxModelo"><option value="' + esc(CFG.modelo) + '">' + esc(CFG.modelo) + '</option></select>' +
      '<p id="pxCfgMsg" style="min-height:1.2em"></p>' +
      '<label style="display:flex;gap:8px;align-items:center;font-size:13px;color:#cfd4de;margin-top:6px"><input type="checkbox" id="pxDividir"' + (CFG.dividir !== false ? ' checked' : '') + '> A fala vira várias ideias já ligadas (desmarcado: cada fala vira uma ideia só)</label>' +
      '<div class="px-pe"><button type="button" class="px-btn" id="pxTestar">Testar e carregar modelos</button><button type="button" class="px-btn" data-px="fecharmodal">Cancelar</button><button type="button" class="px-btn px-pri" id="pxSalvarCfg">Salvar</button></div>');
    const msg = $('pxCfgMsg');
    async function testar() {
      const k = $('pxChave').value.trim(); if (!k) { msg.textContent = 'Cole a chave primeiro.'; return false; }
      msg.textContent = 'Testando…';
      try {
        const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': k } });
        const j = await r.json();
        if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + r.status));
        const ms = (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini/.test(m.name) && !/embedding|image|tts|live|audio/.test(m.name)).map((m) => m.name.replace('models/', ''));
        const sel = $('pxModelo'); const atual = sel.value;
        const ord = ms.sort((a, b) => (/flash/.test(b) - /flash/.test(a)) || b.localeCompare(a, undefined, { numeric: true }));
        sel.innerHTML = ord.map((m) => '<option value="' + esc(m) + '"' + (m === atual ? ' selected' : '') + '>' + esc(m) + (/pro/.test(m) ? ' (mais lento, mais caro)' : '') + '</option>').join('');
        if (ms.indexOf(atual) < 0) { const pref = ord.find((m) => /^gemini-[\d.]+-flash$/.test(m)) || ord[0]; if (pref) sel.value = pref; }
        msg.innerHTML = '<span style="color:#7ee2a8">Chave válida. ' + ms.length + ' modelos disponíveis.</span>';
        return true;
      } catch (e) { msg.innerHTML = '<span style="color:#ff9b9b">Não funcionou: ' + esc(e.message || e) + '</span>'; return false; }
    }
    $('pxTestar').addEventListener('click', testar);
    $('pxSalvarCfg').addEventListener('click', async () => {
      CFG.chave = $('pxChave').value.trim(); CFG.modelo = $('pxModelo').value || CFG.modelo; CFG.dividir = $('pxDividir').checked;
      await gravarConfig(); f.remove(); aviso('Configuração da IA salva.');
      if (typeof depois === 'function') depois();
    });
    if (CFG.chave) testar();
  }
  async function exigirChave() {
    if (CFG.chave) return true;
    await carregarConfig();
    if (CFG.chave) return true;
    return new Promise((res) => dialogoConfig(() => res(!!CFG.chave)));
  }

  /* ------------------------------------------------------------------ chamada ao Gemini */
  async function gemini(parts, opts) {
    opts = opts || {};
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), opts.tempo || 240000);
    try {
      const body = { contents: [{ role: 'user', parts }], generationConfig: { temperature: opts.temp != null ? opts.temp : 0.2, responseMimeType: 'application/json' } };
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(CFG.modelo) + ':generateContent', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': CFG.chave }, body: JSON.stringify(body), signal: ctl.signal
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        const m = (j.error && j.error.message) || ('HTTP ' + r.status);
        if (r.status === 429) throw new Error('Limite de uso do Gemini atingido (' + m + '). Espere um minuto ou ative o faturamento da chave no AI Studio.');
        if (r.status === 400 && /API key/i.test(m)) throw new Error('A chave do Gemini não foi aceita. Confira em Configurar IA.');
        if (r.status === 404) throw new Error('O modelo "' + CFG.modelo + '" não está disponível para a sua chave. Escolha outro em Configurar IA.');
        throw new Error(m);
      }
      const cand = j.candidates && j.candidates[0];
      const txt = cand && cand.content && (cand.content.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
      if (!txt) throw new Error('O Gemini não devolveu resposta' + (cand && cand.finishReason ? ' (' + cand.finishReason + ')' : '') + '.');
      return lerJSON(txt);
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('O Gemini demorou demais para responder. Tente de novo.');
      throw e;
    } finally { clearTimeout(tm); }
  }
  function lerJSON(t) {
    t = String(t).trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    try { return JSON.parse(t); } catch (e) {
      const i = t.indexOf('{'), f = t.lastIndexOf('}');
      if (i >= 0 && f > i) return JSON.parse(t.slice(i, f + 1));
      throw new Error('Resposta da IA em formato inesperado.');
    }
  }
  function ocupado(msg) {
    let o = RAIZ && RAIZ.querySelector('.px-ocup');
    if (!msg) { if (o) o.remove(); P.ocupado = false; return; }
    P.ocupado = true;
    if (!o) { o = document.createElement('div'); o.className = 'px-ocup'; palco().appendChild(o); }
    o.innerHTML = '<div>' + msg + '</div>';
  }

  /* ------------------------------------------------------------------ fala → ideias */
  async function alternarGravacao() {
    if (P.gravando) { pararGravacao(false); return; }
    if (P.ocupado) return;
    if (!(await exigirChave())) return;
    if (!navigator.mediaDevices || !window.MediaRecorder) { aviso('Este navegador não grava áudio.', true); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) { aviso('Sem acesso ao microfone: permita o microfone para o site.', true); return; }
    terminarEdicao();
    const pedacos = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) pedacos.push(ev.data); };
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      const g = P.gravando; P.gravando = null; marcarGravacao();
      if (g && g.cancelar) return;
      const blob = new Blob(pedacos, { type: rec.mimeType || 'audio/webm' });
      if (blob.size < 1500) { aviso('Não captei nada. Fale um pouco mais perto do microfone.', true); return; }
      await transcrever(blob, g && g.ancora);
    };
    P.gravando = { rec, ancora: P.sel && P.sel.tipo === 'no' ? P.sel.id : null, inicio: Date.now() };
    rec.start(1000);
    marcarGravacao();
    iniciarTimer();
  }
  function pararGravacao(cancelar) {
    const g = P.gravando; if (!g) return;
    g.cancelar = !!cancelar;
    try { g.rec.stop(); } catch (e) { P.gravando = null; marcarGravacao(); }
  }
  function marcarGravacao() {
    const b = $('pxFalar'); if (!b) return;
    b.classList.toggle('px-rec', !!P.gravando);
    b.querySelector('span').textContent = P.gravando ? 'Parar e transcrever' : 'Falar';
  }
  /* áudio do navegador (webm/mp4) → WAV 16 kHz mono, formato que o Gemini aceita */
  async function paraWav(blob) {
    const buf = await blob.arrayBuffer();
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const audio = await new Promise((res, rej) => ctx.decodeAudioData(buf.slice(0), res, rej));
    try { ctx.close(); } catch (e) { /* ignora */ }
    const taxa = 16000;
    const n = Math.ceil(audio.duration * taxa);
    const off = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, n, taxa);
    const src = off.createBufferSource(); src.buffer = audio; src.connect(off.destination); src.start();
    const r = await off.startRendering();
    const d = r.getChannelData(0);
    const out = new DataView(new ArrayBuffer(44 + d.length * 2));
    const w = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); out.setUint32(4, 36 + d.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true); out.setUint32(24, taxa, true);
    out.setUint32(28, taxa * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, d.length * 2, true);
    for (let i = 0; i < d.length; i++) { const s = Math.max(-1, Math.min(1, d[i])); out.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
    return new Blob([out], { type: 'audio/wav' });
  }
  const paraBase64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });

  async function transcrever(blob, ancora) {
    ocupado('Transcrevendo a sua fala…');
    try {
      const wav = await paraWav(blob);
      const b64 = await paraBase64(wav);
      const anc = ancora && noPorId(ancora);
      const dividir = CFG.dividir !== false;
      const prompt = [
        'Você transcreve a fala de um estudante de Direito (concurso de Delegado de Polícia) que está fazendo uma revisão de memória ("folha em branco") sobre o tópico "' + P.top.topico + '"' + (P.top.materia ? ' (' + P.top.materia + ')' : '') + '.',
        'REGRAS DA TRANSCRIÇÃO:',
        '- Transcreva em português do Brasil, com gramática, pontuação e concordância corretas.',
        '- Corrija palavras mal reconhecidas, sobretudo termos jurídicos, nomes de leis e artigos (ex.: "lei oito nove oito sete" → "Lei 8.987/1995").',
        '- Retire hesitações, repetições e muletas ("é…", "tipo", "né", "então assim") e frases que o aluno mesmo corrigiu na hora (fica só a versão final).',
        '- NUNCA acrescente informação que o aluno não disse e NUNCA corrija o conteúdo jurídico: se ele disse algo errado, mantenha o erro (a fala será avaliada depois).',
        '- Escreva de forma enxuta, no estilo de anotação de estudo (frases curtas), sem mudar o sentido.',
        dividir
          ? '- Divida a fala em ideias curtas (uma ideia por conceito, exemplo, característica, consequência, requisito ou exceção mencionados) e crie as ligações que a própria fala indica ("por exemplo" liga a um exemplo; "isso gera", "a consequência é" ligam a uma consequência; "salvo", "exceto" ligam a uma exceção etc.).'
          : '- Devolva a fala inteira como UMA única ideia.',
        anc ? '- A ideia selecionada no painel é: "' + anc.texto + '" (tipo ' + (NOME_TIPO[anc.tipo] || anc.tipo) + '). Se a fala continuar essa ideia (um exemplo dela, uma característica etc.), informe em "ligar_a_selecionada" qual ideia nova se liga a ela e com que rótulo.' : '',
        'Tipos permitidos: conceito, exemplo, caracteristica, consequencia, requisito, excecao, nota.',
        'Responda SOMENTE com JSON no formato:',
        '{"ideias":[{"id":"a","texto":"...","tipo":"conceito"}],"ligacoes":[{"de":"a","para":"b","rotulo":"exemplo"}],"ligar_a_selecionada":{"id":"a","rotulo":"exemplo"}}',
        'Use "ligar_a_selecionada": null quando não houver ideia selecionada ou a fala não a continuar. Se a fala estiver vazia ou incompreensível, devolva {"ideias":[]}.'
      ].filter(Boolean).join('\n');
      const r = await gemini([{ text: prompt }, { inline_data: { mime_type: 'audio/wav', data: b64 } }], { tempo: 120000, temp: 0.1 });
      inserirIdeias(r, anc ? anc.id : null);
    } catch (e) {
      console.warn('[Painel] transcrição', e);
      aviso('Não consegui transcrever: ' + (e.message || e), true);
    } finally { ocupado(null); }
  }
  function inserirIdeias(r, ancoraId) {
    const ideias = (r && Array.isArray(r.ideias) ? r.ideias : []).filter((i) => i && String(i.texto || '').trim());
    if (!ideias.length) { aviso('Não entendi a fala. Tente de novo.', true); return; }
    antesDeMudar();
    const tiposOk = new Set(TIPOS.map((t) => t[0]));
    const mapa = {};
    /* arrumação: se há ideia selecionada, a fala nasce à direita dela; senão, no centro da tela */
    let base;
    const anc = ancoraId && noPorId(ancoraId);
    if (anc) { const t = P.tamanhos[anc.id] || { w: 160, h: 50 }; const filhos = P.ligs.filter((l) => l.de === anc.id).map((l) => noPorId(l.para)).filter(Boolean); base = { x: anc.x + t.w + 100, y: filhos.length ? Math.max(...filhos.map((f) => f.y + (P.tamanhos[f.id] || { h: 50 }).h)) + 30 : anc.y }; }
    else { const pc = palco(); const c = paraMundo(pc.getBoundingClientRect().left + pc.clientWidth / 2, pc.getBoundingClientRect().top + pc.clientHeight / 2); base = { x: c.x - 120, y: c.y - 80 }; if (P.nos.length) { const maxY = Math.max(...P.nos.map((n) => n.y + (P.tamanhos[n.id] || { h: 50 }).h)); const minX = Math.min(...P.nos.map((n) => n.x)); base = { x: minX, y: maxY + 70 }; } }
    /* profundidade de cada ideia nas ligações da própria fala: colunas por profundidade */
    const ligs = Array.isArray(r.ligacoes) ? r.ligacoes : [];
    const prof = {}; ideias.forEach((i) => { prof[i.id] = 0; });
    for (let k = 0; k < ideias.length; k++) ligs.forEach((l) => { if (prof[l.de] != null && prof[l.para] != null && prof[l.para] < prof[l.de] + 1) prof[l.para] = prof[l.de] + 1; });
    const linhaPorCol = {};
    ideias.forEach((i) => {
      const col = Math.min(prof[i.id] || 0, 6); const lin = linhaPorCol[col] = (linhaPorCol[col] || 0) + 1;
      const n = criarNo(base.x + col * 330, base.y + (lin - 1) * 96, String(i.texto).trim(), tiposOk.has(i.tipo) ? i.tipo : 'nota', true);
      mapa[i.id] = n.id;
    });
    ligs.forEach((l) => { if (mapa[l.de] && mapa[l.para]) ligar(mapa[l.de], mapa[l.para], l.rotulo != null ? String(l.rotulo) : null, true); });
    const ls = r.ligar_a_selecionada;
    if (anc && ls && mapa[ls.id]) ligar(anc.id, mapa[ls.id], ls.rotulo != null ? String(ls.rotulo) : null, true);
    else if (anc && ideias.length === 1) ligar(anc.id, mapa[ideias[0].id], null, true);
    const ultimo = mapa[ideias[ideias.length - 1].id];
    P.sel = anc ? { tipo: 'no', id: anc.id } : { tipo: 'no', id: ultimo };
    desenhar(true); agendarSalvar();
    aviso(ideias.length === 1 ? 'Ideia criada. Edite com dois cliques se precisar.' : ideias.length + ' ideias criadas a partir da fala.');
  }

  /* ------------------------------------------------------------------ fontes da correção */
  const TIPO_FONTE = { a: 'apostila', o: 'original', b: 'bizuario', m: 'matriz', t: 'tec', l: 'leiseca' };
  /* os materiais de cada revisão (ordem da lista ao lado do painel) */
  const SLOTS = [
    ['apostila', 'Apostila aprimorada', 'O conteúdo integral estudado'],
    ['original', 'PDF original (Dedicação Delta)', 'A aula original do curso'],
    ['bizuario', 'Bizuário', 'Os pontos essenciais: espelho da correção'],
    ['matriz', 'Matriz de questões', 'O que mais cai e os códigos das questões'],
    ['tec', 'Caderno TEC', 'As questões do tópico (com gabarito)'],
    ['leiseca', 'Lei seca', 'A lei do tópico (texto legal)'],
    ['vade', 'Vade-mécum', 'Códigos e leis de apoio']
  ];
  const ROT_FONTE = Object.assign({ outro: 'Outro material', lei: 'Lei seca' }, Object.fromEntries(SLOTS.map((x) => [x[0], x[1]])));
  const PADRAO_MARCADO = { apostila: true, bizuario: true, matriz: true, leiseca: true, lei: true, vade: true, outro: true, original: false, tec: false };
  const ORDEM_FONTES = ['matriz', 'bizuario', 'apostila', 'leiseca', 'lei', 'vade', 'outro', 'original', 'tec'];
  function tipoPeloNome(nome) {
    const n = norm(nome);
    if (n.includes('apostila aprimorada')) return 'apostila'; if (n.includes('bizuario')) return 'bizuario'; if (/\bmatriz\b/.test(n)) return 'matriz';
    if (n.includes('caderno tec') || n.includes('tec concursos')) return 'tec'; if (/\boriginal\b/.test(n)) return 'original';
    if (n.includes('vade') || /\bcodigo (penal|civil|de processo)/.test(n) || /^(cp|cpp|cf|ctb|cc|cpc)\b/.test(n)) return 'vade';
    if (/^00\b/.test(n) || n.includes('lei seca') || /\blei\b/.test(n) || /\bconstituicao\b/.test(n)) return 'leiseca';
    return 'outro';
  }
  function pmatDoTopico() {
    try {
      const tops = window.pmatTopicos ? window.pmatTopicos() : [];
      const m = norm(P.top.materia), t = norm(P.top.topico);
      return tops.find((x) => m.includes(x.matPlat) && t.includes(x.plat)) || tops.find((x) => t && norm(x.topico) === t) || null;
    } catch (e) { return null; }
  }
  const palavrasDoTopico = () => norm(P.top.topico).split(' ').filter((w) => w.length > 3 && ['partes', 'parte', 'lei'].indexOf(w) < 0);
  async function listarFontes() {
    const itens = {}; const add = (nome, dados) => { const k = nome; itens[k] = Object.assign(itens[k] || { nome, tipo: tipoPeloNome(nome) }, dados); };
    /* 1) pasta Dedicação Delta (Pendência de materiais) */
    const pm = pmatDoTopico();
    if (pm && window.pmatArquivosDoTopico) {
      const arqs = window.pmatArquivosDoTopico(pm.id) || {};
      Object.keys(arqs).forEach((k) => (arqs[k] || []).forEach((c) => add(c[c.length - 1], { caminho: c, tipo: TIPO_FONTE[k] || tipoPeloNome(c[c.length - 1]) })));
    }
    /* 2) varredura geral da pasta (Apostilas): arquivos com o nome do tópico */
    try {
      const pal = palavrasDoTopico();
      const dados = window.APOST && window.APOST._dados && window.APOST._dados();
      if (dados && dados.arquivos && pal.length) {
        Object.values(dados.arquivos).forEach((e) => {
          if (!e || !e.c || !e.n) return;
          const n = norm(e.c.join(' '));
          if (pal.every((w) => n.includes(w)) && /\.(pdf|csv|xlsx?|txt)$/i.test(e.n) && !/resumao/.test(norm(e.n))) add(e.n, { caminho: e.c });
          /* lei seca da mesma matéria (arquivos "00 - …"): aparecem como opção, desmarcados */
          else if (pm && e.tipo === 'l' && e.cod === pm.pasta && /\.pdf$/i.test(e.n)) add(e.n, { caminho: e.c, tipo: 'leiseca', candidato: true });
        });
      }
    } catch (e) { /* ignora */ }
    /* 3) cópias na nuvem (leitor de PDF) */
    const c = cli();
    if (c) {
      try {
        const { data } = await c.from('leitor_documentos').select('doc_id,nome,topico,materia,caminho_storage,excluido').eq('excluido', false).not('caminho_storage', 'is', null);
        const t = norm(P.top.topico);
        (data || []).forEach((d) => { if (t && (norm(d.topico) === t || (palavrasDoTopico().length && palavrasDoTopico().every((w) => norm(d.nome).includes(w))))) add(d.nome, { storage: d.caminho_storage }); });
      } catch (e) { /* ignora */ }
      /* 4) texto já extraído antes (inclui arquivos que você adicionou) */
      try {
        const { data } = await c.from('painel_fontes').select('id,nome,tipo,assinatura,paginas,atualizado_em').eq('id_topico', P.top.id);
        (data || []).forEach((d) => add(d.nome, { cache: d, tipo: d.tipo || tipoPeloNome(d.nome) }));
      } catch (e) { /* ignora */ }
    }
    const ordem = SLOTS.map((x) => x[0]).concat(['lei', 'outro']);
    return Object.values(itens).map((it) => (it.tipo === 'lei' ? Object.assign(it, { tipo: 'leiseca' }) : it)).sort((a, b) => ordem.indexOf(a.tipo) - ordem.indexOf(b.tipo) || a.nome.localeCompare(b.nome));
  }
  const SEL_KEY = () => 'PAINEL_FONTES_' + P.top.id;
  function selecaoSalva() { try { return JSON.parse(localStorage.getItem(SEL_KEY()) || 'null'); } catch (e) { return null; } }

  /* ---------- lista "Materiais da correção" ao lado do painel (a cada revisão) ---------- */
  function marcadoPadrao(it, lista) {
    if (it.candidato) return false;
    if (it.tipo === 'original') return !lista.some((x) => x.tipo === 'apostila');
    if (it.tipo === 'tec') return !lista.some((x) => x.tipo === 'matriz');
    return !!PADRAO_MARCADO[it.tipo];
  }
  function marcado(it) { const s0 = selecaoSalva() || {}; return Object.prototype.hasOwnProperty.call(s0, it.nome) ? !!s0[it.nome] : marcadoPadrao(it, P.fontes || []); }
  function gravarMarca(nome, v) { const s0 = selecaoSalva() || {}; s0[nome] = !!v; try { localStorage.setItem(SEL_KEY(), JSON.stringify(s0)); } catch (e) { /* ignora */ } }
  async function atualizarFontes() {
    if (!P.top || !P.top.id) { P.fontes = []; desenharMateriais(); return; }
    P.fontes = null; desenharMateriais();
    try { P.fontes = await listarFontes(); } catch (e) { P.fontes = []; }
    desenharMateriais();
  }
  function desenharMateriais() {
    const box = $('pxMat'); if (!box) return;
    const btn = $('pxBtnMat');
    if (P.fontes === null) { box.innerHTML = '<div class="px-mat-cab"><b>Materiais da correção</b></div><p class="px-mat-msg">Procurando os materiais do tópico…</p>'; return; }
    const lista = P.fontes || [];
    const com = SLOTS.filter((sl) => lista.some((it) => it.tipo === sl[0] && !it.candidato));
    const pend = SLOTS.length - com.length;
    if (btn) { btn.querySelector('b').textContent = com.length + '/' + SLOTS.length; btn.classList.toggle('px-pend', pend > 0); }
    const estPasta = window.pmatEstadoPasta ? window.pmatEstadoPasta() : { suporta: false };
    let h = '<div class="px-mat-cab"><b>Materiais da correção</b><button type="button" class="px-mat-x" data-px="materiais" aria-label="Fechar">×</button></div>' +
      '<p class="px-mat-msg">' + com.length + ' de ' + SLOTS.length + ' encontrados' + (pend ? ' · <span class="verm">' + pend + ' pendente' + (pend > 1 ? 's' : '') + '</span>' : '') + '. Marque o que a IA usa para conferir o seu painel.</p>';
    if (estPasta.suporta && !estPasta.autorizada) h += '<p class="px-mat-msg"><button type="button" class="px-mat-btn pri" data-px="liberarpasta">' + (estPasta.conectada ? 'Liberar a pasta Dedicação Delta' : 'Conectar a pasta Dedicação Delta') + '</button></p>';
    SLOTS.forEach((sl) => {
      const its = lista.filter((it) => it.tipo === sl[0]);
      const ok = its.some((it) => !it.candidato);
      h += '<div class="px-slot ' + (ok ? 'ok' : 'pend') + '"><div class="px-slot-cab"><span class="px-dot" aria-hidden="true"></span><div class="esp"><b>' + esc(sl[1]) + '</b><small>' + esc(ok ? sl[2] : (its.length ? 'Escolha a lei do tópico abaixo ou adicione' : 'Pendente')) + '</small></div>' +
        '<button type="button" class="px-mat-btn" data-add="' + sl[0] + '">Adicionar</button></div>';
      its.forEach((it) => {
        const onde = [it.caminho ? 'pasta' : '', it.storage ? 'nuvem' : '', it.cache ? 'texto pronto' : ''].filter(Boolean).join(' · ');
        h += '<label class="px-arq"><input type="checkbox" data-fonte="' + esc(it.nome) + '"' + (marcado(it) ? ' checked' : '') + '><span>' + esc(it.nome) + (onde ? '<small>' + esc(onde) + '</small>' : '') + '</span></label>';
      });
      h += '</div>';
    });
    const outros = lista.filter((it) => !SLOTS.some((sl) => sl[0] === it.tipo));
    if (outros.length) h += '<div class="px-slot ok"><div class="px-slot-cab"><span class="px-dot"></span><div class="esp"><b>Outros materiais</b></div></div>' + outros.map((it) => '<label class="px-arq"><input type="checkbox" data-fonte="' + esc(it.nome) + '"' + (marcado(it) ? ' checked' : '') + '><span>' + esc(it.nome) + '</span></label>').join('') + '</div>';
    h += '<label class="px-l2" for="pxEscopo">Recorte da apostila (opcional): páginas, ex.: 1-33</label><input type="text" id="pxEscopo" class="px-in" placeholder="Vazio = tópico inteiro" value="' + esc((P.painel && P.painel.escopo) || '') + '">' +
      '<p class="px-mat-msg" id="pxMatMsg"></p>';
    box.innerHTML = h;
  }
  function abrirMateriais(on) { const pc = palco(); if (!pc) return; pc.classList.toggle('mat-on', on == null ? !pc.classList.contains('mat-on') : !!on); }
  async function adicionarArquivos(tipo, files) {
    const msg = (t) => { const m = $('pxMatMsg'); if (m) m.textContent = t; };
    for (const fl of files) {
      try {
        await prepararTextos([{ nome: fl.name, tipo, arquivo: fl }], (t) => msg(t));
        gravarMarca(fl.name, true);
      } catch (e) { msg('Não consegui ler ' + fl.name + ': ' + (e.message || e)); }
    }
    await atualizarFontes();
    /* arquivo adicionado nesta sessão sem texto guardado (painel livre): mantém na lista */
    files.forEach((fl) => { const ja = (P.fontes || []).find((x) => x.nome === fl.name); if (ja) { ja.arquivo = fl; ja.tipo = tipo; } else P.fontes.push({ nome: fl.name, tipo, arquivo: fl }); });
    desenharMateriais();
    aviso(files.length === 1 ? 'Material adicionado: ' + files[0].name : files.length + ' materiais adicionados.');
  }
  async function dialogoFontes() { abrirMateriais(true); if (!P.fontes) await atualizarFontes(); }
  async function liberarPasta() { try { if (window.pmatConectarPasta) await window.pmatConectarPasta(); } catch (e) { /* ignora */ } await atualizarFontes(); }
  function fontesEscolhidas() { return (P.fontes || []).filter((it) => marcado(it)); }

  /* extrai o texto (com "[p. N]" no início de cada página) e guarda no Supabase */
  let pdfjsP = null;
  function pdfjs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (!pdfjsP) pdfjsP = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = 'leitor/pdfjs/pdf.min.js';
      s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'leitor/pdfjs/pdf.worker.min.js'; res(window.pdfjsLib); };
      s.onerror = () => rej(new Error('Não consegui carregar o leitor de PDF.'));
      document.head.appendChild(s);
    });
    return pdfjsP.then((l) => { if (!l.GlobalWorkerOptions.workerSrc) l.GlobalWorkerOptions.workerSrc = 'leitor/pdfjs/pdf.worker.min.js'; return l; });
  }
  async function textoDoPdf(blob, prog) {
    const lib = await pdfjs();
    const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
    const partes = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const pg = await doc.getPage(i); const tc = await pg.getTextContent();
      let t = ''; tc.items.forEach((it) => { t += it.str + (it.hasEOL ? '\n' : ' '); });
      partes.push('[p. ' + i + ']\n' + t.replace(/[ \t]+/g, ' ').replace(/\n\s+/g, '\n').trim());
      if (prog && i % 5 === 0) prog(i / doc.numPages);
    }
    const n = doc.numPages; try { doc.destroy(); } catch (e) { /* ignora */ }
    return { texto: partes.join('\n\n'), paginas: n };
  }
  async function textoDoArquivo(arq, prog) {
    const nome = arq.name || '';
    if (/\.pdf$/i.test(nome) || arq.type === 'application/pdf') return textoDoPdf(arq, prog);
    if (/\.xlsx?$/i.test(nome)) {
      if (typeof XLSX === 'undefined') throw new Error('Leitor de Excel indisponível: salve a matriz em CSV.');
      const wb = XLSX.read(new Uint8Array(await arq.arrayBuffer()), { type: 'array' });
      return { texto: wb.SheetNames.map((s) => '## ' + s + '\n' + XLSX.utils.sheet_to_csv(wb.Sheets[s])).join('\n\n'), paginas: null };
    }
    return { texto: await arq.text(), paginas: null };
  }
  async function obterArquivo(it) {
    if (it.arquivo) return it.arquivo;
    if (it.caminho && window.pmatObterArquivo) { try { const a = await window.pmatObterArquivo(it.caminho); if (a) return a; } catch (e) { /* tenta a nuvem */ } }
    const c = cli();
    if (it.storage && c) { const { data, error } = await c.storage.from('leitor-pdfs').download(it.storage); if (!error && data) { try { return new File([data], it.nome, { type: 'application/pdf' }); } catch (e) { data.name = it.nome; return data; } } }
    return null;
  }
  async function prepararTextos(escolhidos, prog) {
    const c = cli(); await uid();
    const out = [];
    for (let i = 0; i < escolhidos.length; i++) {
      const it = escolhidos[i];
      const passo = (f) => prog('Lendo ' + it.nome + '…', (i + f) / escolhidos.length);
      passo(0);
      let arq = null; try { arq = await obterArquivo(it); } catch (e) { arq = null; }
      const assin = arq ? String(arq.size || 0) + '-' + String(arq.lastModified || '') : '';
      /* texto guardado e arquivo igual (ou indisponível): usa o guardado */
      if (it.cache && (!arq || it.cache.assinatura === assin) && c) {
        const { data } = await c.from('painel_fontes').select('texto,paginas,tipo').eq('id', it.cache.id).single();
        if (data && data.texto) { out.push({ nome: it.nome, tipo: it.tipo, texto: data.texto, paginas: data.paginas }); continue; }
      }
      if (!arq) { prog('Não consegui abrir ' + it.nome + ' (libere a pasta ou adicione o arquivo). Sigo sem ele.', (i + 1) / escolhidos.length); continue; }
      const r = await textoDoArquivo(arq, passo);
      if (!r.texto || r.texto.replace(/\[p\. \d+\]/g, '').trim().length < 50) { prog(it.nome + ' parece ser imagem (sem texto). Sigo sem ele.', (i + 1) / escolhidos.length); continue; }
      out.push({ nome: it.nome, tipo: it.tipo, texto: r.texto, paginas: r.paginas });
      if (c && P.top.id) {
        try { await c.from('painel_fontes').upsert({ user_id: UID, id_topico: P.top.id, tipo: it.tipo, nome: it.nome, assinatura: assin, paginas: r.paginas, texto: r.texto, atualizado_em: new Date().toISOString() }, { onConflict: 'user_id,id_topico,nome' }); } catch (e) { console.warn('[Painel] guardar texto', e); }
      }
    }
    prog('Pronto.', 1);
    if (!out.length) throw new Error('Nenhum material pôde ser lido. Libere a pasta Dedicação Delta ou adicione os arquivos.');
    return out;
  }
  function recortar(texto, escopo) {
    const faixas = String(escopo || '').split(/[,;]/).map((s) => s.trim().match(/^(\d+)\s*(?:-|a|até)\s*(\d+)$|^(\d+)$/)).filter(Boolean).map((m) => m[3] ? [Number(m[3]), Number(m[3])] : [Number(m[1]), Number(m[2])]);
    if (!faixas.length) return texto;
    return texto.split(/(?=\[p\. \d+\])/).filter((bl) => { const m = bl.match(/^\[p\. (\d+)\]/); if (!m) return false; const p = Number(m[1]); return faixas.some((f) => p >= f[0] && p <= f[1]); }).join('\n');
  }

  /* ------------------------------------------------------------------ correção */
  async function iniciarCorrecao() {
    if (P.ocupado) return;
    terminarEdicao(); pararGravacao(true);
    if (!P.nos.length) { aviso('O painel está vazio: escreva ou fale o que lembrar primeiro.', true); return; }
    if (!P.top.id) { aviso('Abra o painel a partir de um tópico para corrigir.', true); return; }
    if (!(await exigirChave())) return;
    if (P.fontes == null) await atualizarFontes();
    const escolhidos = fontesEscolhidas();
    if (!escolhidos.length) { abrirMateriais(true); aviso('Marque ao menos um material na lista "Materiais da correção".', true); return; }
    if (P.corr && !confirm('Este painel já foi corrigido. Corrigir de novo (substitui a correção atual)?')) return;
    const esc0 = $('pxEscopo'); if (esc0) P.painel.escopo = (esc0.value || '').trim();
    let textos;
    try { textos = await prepararTextos(escolhidos, (t, f) => ocupado(esc(t) + '<br><small style="color:#9aa3b2">Preparando os materiais · ' + Math.round(f * 100) + '%</small>')); }
    catch (e) { ocupado(null); abrirMateriais(true); aviso(e.message || String(e), true); return; }
    ocupado(null);
    await corrigir(textos);
    atualizarFontes();
  }
  function painelComoTexto() {
    const ids = {}; P.nos.forEach((n, i) => { ids[n.id] = 'N' + (i + 1); });
    const lids = {}; P.ligs.forEach((l, i) => { lids[l.id] = 'L' + (i + 1); });
    const t = ['IDEIAS (id · tipo · texto):'];
    P.nos.forEach((n) => t.push(ids[n.id] + ' · ' + (NOME_TIPO[n.tipo] || n.tipo) + ' · ' + n.texto.replace(/\s+/g, ' ')));
    t.push('', 'LIGAÇÕES (id: origem —[rótulo]→ destino):');
    if (!P.ligs.length) t.push('(nenhuma)');
    P.ligs.forEach((l) => { if (ids[l.de] && ids[l.para]) t.push(lids[l.id] + ': ' + ids[l.de] + ' —[' + (l.rotulo || 'sem rótulo') + ']→ ' + ids[l.para]); });
    return { texto: t.join('\n'), ids, lids };
  }
  async function corrigir(textos) {
    pararTimer();
    const pt = painelComoTexto();
    const LIM = 1600000; /* caracteres (~400 mil tokens) */
    let total = 0;
    const blocos = textos.map((x) => {
      let tx = x.tipo === 'apostila' || x.tipo === 'original' ? recortar(x.texto, P.painel.escopo) : x.texto;
      return { x, tx };
    }).sort((a, b) => ORDEM_FONTES.indexOf(a.x.tipo) - ORDEM_FONTES.indexOf(b.x.tipo))
      .map((b) => { const resta = Math.max(0, LIM - total); const tx = b.tx.length > resta ? b.tx.slice(0, resta) + '\n[…texto cortado por tamanho]' : b.tx; total += tx.length; return '=== FONTE: ' + (ROT_FONTE[b.x.tipo] || 'Material') + ' — ' + b.x.nome + ' ===\n' + tx; })
      .filter((s) => s.length > 60);
    const instr = [
      'Você é um examinador rigoroso e didático de concurso para Delegado de Polícia. O aluno fez uma revisão de memória ("folha em branco") em forma de PAINEL de ideias ligadas, sem consultar nada, sobre o tópico "' + P.top.topico + '"' + (P.top.materia ? ' (' + P.top.materia + ')' : '') + '.',
      P.painel.escopo ? 'O recorte estudado foi: páginas ' + P.painel.escopo + ' da apostila. Só cobre omissões desse recorte.' : 'O recorte é o tópico inteiro.',
      'Corrija o painel usando SOMENTE as FONTES abaixo como espelho de correção (apostila, bizuário, lei, matriz de questões).',
      '',
      'O QUE FAZER:',
      '1) Para CADA ideia (N…): status "certo", "parcial" (incompleta ou imprecisa), "errado" (contraria a fonte) ou "fora" (as fontes não tratam do assunto — não invente). Para parcial/errado, dê em "correto" a forma certa, curta. Diferença de palavras ou abreviação NÃO é erro se o sentido estiver certo.',
      '2) Para CADA ligação (L…): avalie se a RELAÇÃO está correta (o exemplo ilustra mesmo aquele conceito? aquilo é mesmo consequência/requisito/exceção daquilo? a direção faz sentido?). Status "certo", "parcial" ou "errado", com "correto" quando não estiver certa.',
      '3) OMISSÕES: os pontos essenciais do tópico (os do bizuário e os mais cobrados na matriz) que NÃO aparecem no painel. No máximo 15, do mais importante para o menos. Para cada um: texto curto (o ponto, como se fosse uma ideia do painel), detalhe (1–2 frases simples), importancia (alta/media/baixa — use a matriz: quanto mais cobrado, mais alta), incidencia (ex.: "aparece em 14 questões da matriz", ou "" se não souber), fonte (ex.: "Apostila p. 23" — use as marcas [p. N]) e perto_de (id N… da ideia do painel a que esse ponto mais se liga, ou null).',
      '4) Conte quantos pontos essenciais do tópico o aluno lembrou (pontos_lembrados) — some também os parciais como lembrados.',
      '5) ANÁLISE em linguagem simples e direta, para o aluno: sabe (o que domina), nao_sabe (o que esqueceu ou errou — o essencial), melhorar (2 a 4 orientações práticas de estudo, ex.: rever tal parte, fazer cartão de tal prazo), proximo_passo (uma frase).',
      '6) QUESTÕES: para cada ideia (e para cada omissão), liste até 3 questões da MATRIZ DE QUESTÕES ou do CADERNO TEC que cobram exatamente aquele conteúdo, priorizando as que testam a pegadinha ligada ao que o aluno escreveu (ou deixou de escrever). Para cada questão: codigo (só os números do código do TEC, ex.: "3154292"), banca, ano, gabarito (C/E ou a letra, se constar) e cobra (frase curta e própria dizendo o que a questão cobra — nunca copie o enunciado). Use SOMENTE códigos que aparecem nas fontes; nunca invente código. Sem questão correspondente: [].',
      'Sempre que possível indique a fonte com a página: "Apostila p. 12", "Bizuário p. 2", "Lei 8.987/95, art. 6º".',
      'Seja justo: o aluno escreve de memória, em poucas palavras. Não exija a redação da apostila.',
      '',
      'Responda SOMENTE com JSON neste formato:',
      '{"ideias":[{"id":"N1","status":"certo","comentario":"","correto":"","fonte":"","questoes":[{"codigo":"","banca":"","ano":"","gabarito":"","cobra":""}]}],"ligacoes":[{"id":"L1","status":"certo","comentario":"","correto":""}],"omissoes":[{"texto":"","detalhe":"","importancia":"alta","incidencia":"","fonte":"","perto_de":"N1","questoes":[]}],"pontos_lembrados":0,"analise":{"sabe":[""],"nao_sabe":[""],"melhorar":[""],"proximo_passo":""}}'
    ].join('\n');
    const inicio = Date.now();
    const relogio = setInterval(() => ocupado('Corrigindo com o Gemini… ' + Math.round((Date.now() - inicio) / 1000) + ' s<br><small style="color:#9aa3b2">A IA está comparando o seu painel com ' + textos.length + ' materiais.</small>'), 1000);
    ocupado('Corrigindo com o Gemini…');
    try {
      const r = await gemini([{ text: instr }, { text: 'FONTES:\n\n' + blocos.join('\n\n') }, { text: 'PAINEL DO ALUNO:\n' + pt.texto }], { tempo: 300000, temp: 0.2 });
      /* traduz os ids N1/L1 de volta para os ids do painel */
      const volta = {}; Object.keys(pt.ids).forEach((k) => { volta[pt.ids[k]] = k; });
      const voltaL = {}; Object.keys(pt.lids).forEach((k) => { voltaL[pt.lids[k]] = k; });
      const okSt = (s, lista) => (lista.indexOf(s) >= 0 ? s : 'parcial');
      /* só ficam as questões cujo código aparece mesmo nas fontes (a IA não pode inventar) */
      const tudo = blocos.join('\n');
      const qs = (arr) => {
        const vistos = {};
        return (Array.isArray(arr) ? arr : []).map((q) => Object.assign({}, q, { codigo: String((q && q.codigo) || '').replace(/\D/g, '') }))
          .filter((q) => q.codigo.length >= 5 && !vistos[q.codigo] && (vistos[q.codigo] = 1) && tudo.indexOf(q.codigo) >= 0)
          .slice(0, 3).map((q) => ({ codigo: q.codigo, banca: String(q.banca || ''), ano: String(q.ano || ''), gabarito: String(q.gabarito || ''), cobra: String(q.cobra || '') }));
      };
      const corr = {
        em: new Date().toISOString(), modelo: CFG.modelo, fontes: textos.map((x) => x.nome), escopo: P.painel.escopo || '',
        ideias: (r.ideias || []).filter((x) => volta[x.id]).map((x) => ({ id: volta[x.id], status: okSt(x.status, ['certo', 'parcial', 'errado', 'fora']), comentario: x.comentario || '', correto: x.correto || '', fonte: x.fonte || '', questoes: qs(x.questoes) })),
        ligacoes: (r.ligacoes || []).filter((x) => voltaL[x.id]).map((x) => ({ id: voltaL[x.id], status: okSt(x.status, ['certo', 'parcial', 'errado']), comentario: x.comentario || '', correto: x.correto || '' })),
        omissoes: (r.omissoes || []).filter((o) => o && o.texto).slice(0, 15).map((o, i) => ({ _id: 'o' + i, texto: o.texto, detalhe: o.detalhe || '', importancia: o.importancia || 'media', incidencia: o.incidencia || '', fonte: o.fonte || '', perto_de: o.perto_de && volta[o.perto_de] ? volta[o.perto_de] : null, questoes: qs(o.questoes) })),
        pontos_lembrados: Math.max(0, Number(r.pontos_lembrados || 0)),
        analise: r.analise || {}
      };
      P.corr = corr; P.mostrar = true;
      $('pxMostrar').textContent = 'Esconder a correção';
      $('pxBtnAnalise').hidden = false;
      abrirMateriais(false);
      desenharAnalise(true);
      desenhar(true); enquadrar();
      await salvarAgora();
      atualizarTimer();
    } catch (e) {
      console.warn('[Painel] correção', e);
      aviso('A correção falhou: ' + (e.message || e), true);
    } finally { clearInterval(relogio); ocupado(null); }
  }
  function ajustarStatus(tipo, id, st) {
    if (!P.corr) return;
    const lista = tipo === 'no' ? P.corr.ideias : P.corr.ligacoes;
    let r = lista.find((x) => x.id === id);
    if (!r) { r = { id, status: st, comentario: '', correto: '' }; lista.push(r); }
    r.status = st; r.ajustadoPorVoce = true;
    desenhar(true); desenharAnalise(false); agendarSalvar();
  }
  function metricas() {
    const c = P.corr || {}; const id = c.ideias || [];
    const cert = id.filter((x) => x.status === 'certo').length, par = id.filter((x) => x.status === 'parcial').length, err = id.filter((x) => x.status === 'errado').length;
    const julgadas = cert + par + err;
    const precisao = julgadas ? Math.round(((cert + par * 0.5) / julgadas) * 100) : 0;
    const omi = (c.omissoes || []).filter((o) => !o.descartada).length;
    const desc = (c.omissoes || []).filter((o) => o.descartada).length;
    const lembr = Number(c.pontos_lembrados || 0) + desc;
    const cobertura = lembr + omi ? Math.round((lembr / (lembr + omi)) * 100) : 0;
    return { precisao, cobertura, cert, par, err, omi, lembr };
  }
  function desenharAnalise(abrir) {
    const l = $('pxLado'); if (!l || !P.corr) return;
    const m = metricas(); const a = P.corr.analise || {};
    const cor = (v) => (v >= 80 ? 'verde' : 'verm');
    const li = (arr) => (Array.isArray(arr) && arr.filter(Boolean).length ? '<ul>' + arr.filter(Boolean).map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '<p class="mut"><small>—</small></p>');
    const errados = (P.corr.ideias || []).filter((x) => x.status === 'errado' || x.status === 'parcial').map((x) => { const n = noPorId(x.id); return n ? '<li class="px-item" data-foco="' + esc(x.id) + '"><b>' + esc(n.texto) + '</b>' + (x.correto ? '<br><span class="verm">O certo é: ' + esc(x.correto) + '</span>' : '') + (x.fonte ? ' <small>(' + esc(x.fonte) + ')</small>' : '') + '</li>' : ''; }).join('');
    const ligErr = (P.corr.ligacoes || []).filter((x) => x.status !== 'certo').map((x) => { const lg = ligPorId(x.id); if (!lg) return ''; const a1 = noPorId(lg.de), b1 = noPorId(lg.para); return a1 && b1 ? '<li class="px-item" data-foco="' + esc(lg.para) + '">' + esc(a1.texto.slice(0, 50)) + ' → <i>' + esc(lg.rotulo || '?') + '</i> → ' + esc(b1.texto.slice(0, 50)) + (x.correto ? '<br><span class="verm">' + esc(x.correto) + '</span>' : (x.comentario ? '<br><small>' + esc(x.comentario) + '</small>' : '')) + '</li>' : ''; }).join('');
    const omis = (P.corr.omissoes || []).filter((o) => !o.descartada).map((o) => '<li class="px-item" data-foco="' + esc(o._id) + '"><b>' + esc(o.texto) + '</b> <small>' + esc([o.importancia ? 'importância ' + o.importancia : '', o.incidencia, o.fonte].filter(Boolean).join(' · ')) + '</small></li>').join('');
    l.innerHTML = '<button type="button" class="px-fechar" data-px="fecharanalise">Fechar</button><h3>Análise da correção</h3><small>' + dataBR(P.painel.data) + ' · ' + esc(P.corr.modelo || '') + (P.corr.escopo ? ' · págs. ' + esc(P.corr.escopo) : '') + '</small>' +
      '<div class="px-kpis"><div class="px-kpi"><span>Lembrou do essencial</span><b class="' + cor(m.cobertura) + '">' + m.cobertura + '%</b></div><div class="px-kpi"><span>Acertou no que pôs</span><b class="' + cor(m.precisao) + '">' + m.precisao + '%</b></div></div>' +
      '<small>' + m.cert + ' certas · ' + m.par + ' parciais · ' + m.err + ' erradas · ' + m.omi + ' pontos faltando</small>' +
      '<h5>O que você domina</h5>' + li(a.sabe) +
      '<h5>O que você errou</h5>' + (errados ? '<ul>' + errados + '</ul>' : '<p><small>Nenhuma ideia errada.</small></p>') +
      (ligErr ? '<h5>Ligações a rever</h5><ul>' + ligErr + '</ul>' : '') +
      '<h5>O que você esqueceu</h5>' + (omis ? '<ul>' + omis + '</ul>' : '<p><small>Nada essencial faltando.</small></p>') +
      blocoQuestoes() +
      '<h5>Como melhorar</h5>' + li(a.melhorar) +
      (a.proximo_passo ? '<h5>Próximo passo</h5><p style="font-size:13.5px">' + esc(a.proximo_passo) + '</p>' : '') +
      '<p style="margin-top:14px"><button type="button" class="px-btn" data-px="copiar" style="background:#fff;color:#222;border-color:#d6ceb8">Copiar o que ficou em vermelho</button></p>' +
      '<p><small>Clique num item para achá-lo no painel. Clique numa ideia corrigida para ver o comentário e ajustar se discordar.</small></p>';
    if (abrir) l.classList.add('on');
  }
  function blocoQuestoes() {
    const itens = [];
    (P.corr.ideias || []).forEach((x) => { const n = noPorId(x.id); if (n && x.questoes && x.questoes.length) itens.push([x.id, n.texto, x.questoes, x.status]); });
    (P.corr.omissoes || []).forEach((o) => { if (!o.descartada && o.questoes && o.questoes.length) itens.push([o._id, o.texto, o.questoes, 'faltou']); });
    if (!itens.length) return '<h5>Questões ligadas ao painel</h5><p><small>Nenhuma questão encontrada nas fontes (inclua a Matriz de questões ou o Caderno TEC nos materiais).</small></p>';
    itens.sort((a, b) => (b[3] !== 'certo') - (a[3] !== 'certo'));
    return '<h5>Questões ligadas ao painel</h5>' + itens.map((it) => '<div style="margin:8px 0"><div class="px-item" data-foco="' + esc(it[0]) + '" style="font-size:13px"><b class="' + (it[3] === 'certo' ? '' : 'verm') + '">' + esc(it[1].slice(0, 90)) + '</b></div>' +
      it[2].map((q) => '<div class="px-ql"><a href="' + linkQ(q.codigo) + '" target="_blank" rel="noopener">Q' + esc(q.codigo) + '</a> <small>' + esc([q.banca, q.ano].filter(Boolean).join(' ')) + (q.gabarito ? ' · gab. ' + esc(q.gabarito) : '') + '</small>' + (q.cobra ? ' — ' + esc(q.cobra) : '') + '</div>').join('') + '</div>').join('');
  }
  function focar(id) {
    const b = caixa(id); if (!b) return;
    const pc = palco(); const lado = $('pxLado').classList.contains('on') ? $('pxLado').offsetWidth : 0;
    P.vista.x = (pc.clientWidth - lado) / 2 - b.cx * P.vista.z; P.vista.y = pc.clientHeight / 2 - b.cy * P.vista.z;
    aplicarVista();
    if (noPorId(id)) { P.sel = { tipo: 'no', id }; desenhar(); }
    const el = $('pxMundo').querySelector('[data-id="' + id + '"],[data-omi="' + id + '"]');
    if (el && el.animate) el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 450 });
  }
  function copiarVermelhos() {
    if (!P.corr) return;
    const linhas = ['Painel — ' + P.top.topico + ' (' + dataBR(P.painel.data) + ')', ''];
    (P.corr.ideias || []).filter((x) => x.status === 'errado' || x.status === 'parcial').forEach((x) => { const n = noPorId(x.id); if (n) linhas.push('ERREI: ' + n.texto + (x.correto ? ' → O certo é: ' + x.correto : '') + (x.fonte ? ' (' + x.fonte + ')' : '') + ((x.questoes || []).length ? ' · questões: ' + x.questoes.map((q) => 'Q' + q.codigo).join(', ') : '')); });
    (P.corr.omissoes || []).filter((o) => !o.descartada).forEach((o) => linhas.push('ESQUECI: ' + o.texto + (o.detalhe ? ' — ' + o.detalhe : '') + (o.fonte ? ' (' + o.fonte + ')' : '') + ((o.questoes || []).length ? ' · questões: ' + o.questoes.map((q) => 'Q' + q.codigo).join(', ') : '')));
    const t = linhas.join('\n');
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => aviso('Copiado: ' + (linhas.length - 2) + ' itens.')).catch(() => { prompt('Copie o texto:', t); });
  }

  /* ------------------------------------------------------------------ histórico */
  async function historico() {
    const f = modal('<h3>Painéis deste tópico</h3><p>Carregando…</p>');
    const c = cli(); let lista = [];
    try { const { data } = await c.from('paineis').select('id,data_painel,status,cobertura,precisao,segundos,dados').eq('id_topico', P.top.id).eq('excluido', false).order('criado_em', { ascending: false }).limit(60); lista = data || []; } catch (e) { /* ignora */ }
    const cor = (v) => (v == null ? '' : '<b style="color:' + (v >= 80 ? '#7ee2a8' : '#ff8a8a') + '">' + Math.round(v) + '%</b>');
    f.querySelector('.px-dlg').innerHTML = '<h3>Painéis deste tópico</h3>' +
      (lista.length ? '<table><thead><tr><th>Data</th><th>Lembrou</th><th>Acertou</th><th>Ideias</th><th>Tempo</th><th></th></tr></thead><tbody>' +
        lista.map((p) => '<tr><td>' + dataBR(p.data_painel) + (P.painel && P.painel.id === p.id ? ' <small style="color:#8fb0ff">(aberto)</small>' : '') + '</td><td>' + (p.status === 'corrigido' ? cor(p.cobertura) : '<small>sem correção</small>') + '</td><td>' + (p.status === 'corrigido' ? cor(p.precisao) : '') + '</td><td>' + (((p.dados || {}).nos || []).length) + '</td><td>' + mmss(p.segundos || 0) + '</td><td><button type="button" class="px-btn" data-px="abrirpainel" data-id="' + p.id + '">Abrir</button></td></tr>').join('') + '</tbody></table>'
        : '<p>Nenhum painel ainda.</p>') +
      '<div class="px-pe"><button type="button" class="px-btn" data-px="fecharmodal">Fechar</button></div>';
  }

  window.addEventListener('beforeunload', () => { if (RAIZ) { try { localStorage.setItem(chaveLocal(), JSON.stringify({ id: P.painel && P.painel.id, nos: P.nos, ligs: P.ligs, segundos: Math.round(segundosAtuais()), em: Date.now() })); } catch (e) { /* ignora */ } } });

  window.PainelIdeias = { abrir, fechar, _estado: () => P, _inserirIdeias: inserirIdeias, _transcrever: transcrever, _painelComoTexto: painelComoTexto, _recortar: recortar };
})();
