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
  #pnx{position:fixed;inset:0;z-index:9100;background:#0A0C13;color:#e7e9ee;font-family:Arial,Helvetica,sans-serif;display:flex;flex-direction:column;user-select:none}
  #pnx *{box-sizing:border-box}
  #pnx button{font:inherit;cursor:pointer}
  #pnx .px-top{display:flex;align-items:center;gap:10px;padding:9px 16px;border-bottom:1px solid rgba(255,255,255,.07);background:#0A0C13;flex-wrap:wrap;position:relative;z-index:5;font-family:var(--pl-fonte,'Manrope',Arial,sans-serif)}
  #pnx .px-voltar{width:36px;height:36px;border-radius:8px;border:1px solid rgba(255,255,255,.12);background:none;color:#EEF1F7;display:flex;align-items:center;justify-content:center;flex-shrink:0}
  #pnx .px-voltar:hover{background:rgba(255,255,255,.06)}
  #pnx .px-eb{font-family:var(--pl-mono,'JetBrains Mono',monospace);font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#FF5C63;display:block}
  #pnx .px-fases{display:flex;align-items:center;gap:6px}
  #pnx .px-fases span.f{height:28px;padding:0 11px;border-radius:14px;border:1px solid rgba(255,255,255,.18);color:#C9CEDA;font-size:12px;font-weight:600;display:flex;align-items:center;white-space:nowrap}
  #pnx .px-fases span.f.on{background:#F5222D;border-color:#F5222D;color:#fff;font-weight:700}
  #pnx .px-fases span.f.ok{border-color:rgba(61,123,255,.6);color:#BFD0FF}
  #pnx .px-fases i{width:14px;height:1.5px;background:rgba(255,255,255,.25)}
  #pnx .px-relogio{display:flex;flex-direction:column;align-items:flex-end;line-height:1.25;margin-left:auto}
  #pnx .px-relogio small{font-size:11px;color:#8C93A5;white-space:nowrap}
  #pnx .px-relogio small.secou{color:#F7C948;font-weight:700}
  /* dock de baixo: tipos + microfone */
  #pnx .px-dock{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);display:flex;align-items:center;gap:6px;padding:6px;border-radius:14px;background:#12151C;box-shadow:0 12px 32px rgba(0,0,0,.28);z-index:6;max-width:calc(100% - 24px);flex-wrap:wrap;justify-content:center}
  #pnx .px-dock .px-tipos{border:0}
  #pnx .px-dock .px-tipos button{background:none;border-right:0;border-radius:8px;min-height:34px;padding:6px 9px;font-size:12px}
  #pnx .px-dock .px-tipos button.on{background:#EEF1F7;color:#111}
  #pnx .px-dock .px-sep{width:1px;height:24px;background:rgba(255,255,255,.15)}
  #pnx .px-mic{width:44px;height:44px;border-radius:50%;border:0;background:#3D7BFF;color:#fff;display:flex;align-items:center;justify-content:center}
  #pnx .px-mic svg{width:19px;height:19px}
  #pnx .px-mic.px-rec{background:#c81e1e}
  /* roteiro em degraus */
  #pnx .px-rot-faixa{display:flex;border-bottom:1px solid #D6CEB8;background:#FFFDF7;color:#141414;overflow-x:auto;flex-shrink:0;font-family:var(--pl-fonte,'Manrope',Arial,sans-serif);position:relative;z-index:4}
  #pnx .px-bl{flex:1 1 0;min-width:170px;padding:10px 14px;border-right:1px solid #E2DCCB;display:flex;flex-direction:column;gap:6px;cursor:pointer;background:none;border-top:0;border-bottom:0;border-left:0;text-align:left;color:inherit}
  #pnx .px-bl:last-child{border-right:0}
  #pnx .px-bl:hover{background:#FBF7EC}
  #pnx .px-bl .eb{font-family:var(--pl-mono,'JetBrains Mono',monospace);font-size:9.5px;letter-spacing:.13em;text-transform:uppercase;color:#6d6656}
  #pnx .px-bl h3{margin:0;font-size:14.5px;font-weight:700;line-height:1.25;color:#141414}
  #pnx .px-bl p{margin:0;font-size:12.5px;line-height:1.4;color:#1F3F9E}
  #pnx .px-bl .acts{display:flex;gap:6px;flex-wrap:wrap}
  #pnx .px-pb{height:28px;padding:0 10px;border-radius:7px;border:1px solid #C9C0A8;background:#fff;font-weight:700;font-size:11.5px;color:#2450BF}
  #pnx .px-pb:hover{background:#F3F6FF}
  #pnx .px-bl.pista{background:#F3F6FF}
  #pnx .px-bl.pista .eb{color:#2450BF}
  #pnx .px-bl.prio{box-shadow:inset 0 3px 0 #F5222D}
  #pnx .px-bl.prio .eb{color:#C81E1E}
  #pnx .px-bl.oculto{background:#F1EEE4}
  #pnx .px-bl.oculto h3{color:#6d6656}
  #pnx .px-bl.ativo{outline:2px solid #2B5BD7;outline-offset:-2px}
  #pnx .px-rot-vazio{display:flex;align-items:center;gap:12px;padding:10px 16px;font-size:13px;color:#5f5e5a;flex-wrap:wrap}
  #pnx .px-lane{position:absolute;top:-96px;height:12000px;border-left:1.5px dashed #DDD5C1;pointer-events:none}
  #pnx .px-lane b{position:absolute;left:14px;top:0;font-family:var(--pl-mono,'JetBrains Mono',monospace);font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#9A917B;white-space:nowrap;font-weight:500}
  #pnx .px-lane.prio b{color:#C81E1E}
  /* visão de correção */
  #pnx .px-corr{position:absolute;inset:0;z-index:28;background:#F6F2E7;color:#1c1c1a;display:none;font-family:var(--pl-fonte,'Manrope',Arial,sans-serif);user-select:text}
  #pnx .px-corr.on{display:flex}
  #pnx .px-corr-main{flex:1;min-width:0;overflow:auto;padding:16px 18px 30px;display:flex;flex-direction:column;gap:14px}
  #pnx .px-kps{display:flex;gap:10px;flex-wrap:wrap}
  #pnx .px-kp{flex:1;min-width:130px;padding:10px 14px;border-radius:10px;background:#0A0C13;color:#EEF1F7}
  #pnx .px-kp span{font-family:var(--pl-mono,'JetBrains Mono',monospace);font-size:9.5px;letter-spacing:.13em;text-transform:uppercase;color:#A3AABB}
  #pnx .px-kp b{display:block;font-family:var(--pl-titulo,'Chakra Petch',sans-serif);font-size:26px;font-weight:600;line-height:1.15}
  #pnx .px-cg{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:16px;align-items:start}
  #pnx .px-sec-t{font-family:var(--pl-mono,'JetBrains Mono',monospace);font-size:10px;letter-spacing:.13em;text-transform:uppercase;color:#5f5e5a;display:flex;justify-content:space-between;gap:8px;margin-bottom:8px}
  #pnx .px-bk{border:1px solid #E2DCCB;border-radius:10px;background:#fff;padding:12px 14px;display:flex;flex-direction:column;gap:9px;margin-bottom:10px}
  #pnx .px-bk.ruim{border-color:#F0C9C9}
  #pnx .px-bk-cab{display:flex;justify-content:space-between;align-items:baseline;gap:10px}
  #pnx .px-bk-cab b{font-size:14px}
  #pnx .px-pt{display:flex;gap:10px;align-items:flex-start;font-size:13px;line-height:1.45}
  #pnx .px-fx{flex-shrink:0;font-size:10px;font-weight:800;border-radius:5px;padding:2px 7px;margin-top:2px;white-space:nowrap}
  #pnx .fx-sem_pista{background:#E3F3EA;color:#1F7A4A}
  #pnx .fx-com_pista{background:#E8EEFF;color:#2450BF}
  #pnx .fx-sem_nome{background:#FFF4D6;color:#8A5A00}
  #pnx .fx-errou,#pnx .fx-esqueceu{background:#FDE7E7;color:#C81E1E}
  #pnx .px-tr{font-size:12px;color:#5f5e5a;font-style:italic}
  #pnx .px-tr.nao{color:#B45A5A}
  #pnx .px-ln{border:0;background:none;padding:0;font-weight:700;font-size:12px;color:#2450BF;text-decoration:underline;font-style:normal}
  #pnx .px-atp{border:1px solid #E2DCCB;border-radius:10px;background:#fff;padding:4px 8px 8px;overflow-x:auto}
  #pnx .px-atp table{width:100%;border-collapse:collapse;font-size:12.5px;line-height:1.4}
  #pnx .px-atp th{text-align:left;font-family:var(--pl-mono,'JetBrains Mono',monospace);font-size:9.5px;letter-spacing:.12em;text-transform:uppercase;color:#5f5e5a;font-weight:500;padding:8px;border-bottom:1px solid #E2DCCB}
  #pnx .px-atp td{padding:9px 8px;border-bottom:1px solid #EFEADC;vertical-align:top}
  #pnx .px-atp u{text-decoration-color:#C81E1E;text-decoration-thickness:2px}
  #pnx .px-atp a,#pnx .px-corr a{color:#2450BF;font-weight:700}
  #pnx .px-acoes{display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:10px;background:#0A0C13;color:#EEF1F7;flex-wrap:wrap}
  #pnx .px-acoes .esp{flex:1;min-width:200px}
  #pnx .px-acoes a,#pnx .px-acoes button{height:38px;padding:0 14px;border-radius:8px;border:1px solid rgba(255,255,255,.16);background:none;color:#EEF1F7;font-weight:700;font-size:13px;display:inline-flex;align-items:center;text-decoration:none}
  #pnx .px-acoes .pri{background:#F5222D;border-color:#F5222D;color:#fff}
  #pnx #pxAoVivo{position:absolute;left:50%;bottom:86px;transform:translateX(-50%);z-index:40;max-width:min(760px,calc(100% - 40px));padding:10px 16px;border-radius:12px;background:rgba(10,12,19,.92);color:#EEF1F7;font-size:14px;line-height:1.45;box-shadow:0 8px 28px rgba(0,0,0,.35);border:1px solid rgba(245,34,45,.45);pointer-events:none}
  #pnx #pxAoVivo b{color:#FF5C63;margin-right:4px}
  #pnx .px-av-dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:#F5222D;margin-right:8px;vertical-align:middle;animation:pxPulso 1s ease-in-out infinite}
  @keyframes pxPulso{50%{opacity:.25}}
  #pnx .px-lk{display:inline-flex;align-items:center;gap:0;border:1px dashed rgba(255,255,255,.22);border-radius:8px;overflow:hidden;height:38px}
  #pnx .px-lk input{height:36px;width:220px;border:0;background:transparent;color:#EEF1F7;padding:0 10px;font-size:12.5px;outline:none}
  #pnx .px-lk input::placeholder{color:#8C93A5}
  #pnx .px-acoes .px-lk button{height:36px;border:0;border-left:1px solid rgba(255,255,255,.12);border-radius:0;font-size:12px;padding:0 12px}
  /* chat */
  #pnx .px-chat{width:min(380px,40vw);flex-shrink:0;border-left:1px solid #D6CEB8;background:#FFFDF7;display:flex;flex-direction:column;min-height:0}
  #pnx .px-chat.fechado{display:none}
  #pnx .px-chat-cab{padding:12px 14px;border-bottom:1px solid #E2DCCB;display:flex;align-items:center;justify-content:space-between;gap:8px}
  #pnx .px-chat-cab b{font-size:14px}
  #pnx .px-chat-msgs{flex:1;overflow:auto;padding:12px 14px;display:flex;flex-direction:column;gap:10px}
  #pnx .px-msg{max-width:92%;padding:9px 12px;border-radius:12px;font-size:13.5px;line-height:1.5;white-space:pre-wrap;word-break:break-word}
  #pnx .px-msg.eu{align-self:flex-end;background:#0A0C13;color:#EEF1F7;border-bottom-right-radius:4px}
  #pnx .px-msg.ia{align-self:flex-start;background:#fff;border:1px solid #E2DCCB;border-bottom-left-radius:4px}
  #pnx .px-msg.ia.pensando{color:#8a8a8a;font-style:italic}
  #pnx .px-chat-rap{display:flex;gap:6px;flex-wrap:wrap;padding:8px 14px 0}
  #pnx .px-chat-rap button{height:30px;padding:0 10px;border-radius:15px;border:1px solid #C9C0A8;background:#fff;font-size:12px;font-weight:700;color:#333}
  #pnx .px-chat-rap button:hover{background:#F3EEDF}
  #pnx .px-chat-in{display:flex;gap:8px;padding:10px 14px 14px;align-items:flex-end}
  #pnx .px-chat-in textarea{flex:1;min-height:42px;max-height:140px;resize:vertical;border:1px solid #C9C0A8;border-radius:10px;padding:9px 10px;font:inherit;font-size:13.5px;background:#fff;color:#111}
  #pnx .px-chat-in button{height:42px;padding:0 14px;border-radius:10px;border:0;background:#2B5BD7;color:#fff;font-weight:700;font-size:13px}
  @media (max-width:1000px){#pnx .px-cg{grid-template-columns:1fr}#pnx .px-chat{width:100%;position:absolute;inset:0;z-index:2}#pnx .px-fases{display:none}}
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
  #pnx .px-dica{position:absolute;left:12px;bottom:78px;background:rgba(18,21,28,.88);color:#cfd4de;font-size:11.5px;padding:6px 10px;border-radius:8px;max-width:calc(100% - 140px);line-height:1.45}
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
  .px-toast{position:fixed;left:50%;top:74px;transform:translateX(-50%);background:#12151c;color:#fff;padding:10px 16px;border-radius:10px;z-index:9999;font:13px Arial,sans-serif;box-shadow:0 8px 20px rgba(0,0,0,.35)}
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
    segundos: 0, inicio: 0, timer: null, alvo: 600, gravando: null, ocupado: false, tamanhos: {},
    roteiro: null, pistas: {}, histBlocos: {}, chat: [], textos: null, linkTec: '', aoFechar: null, ultimaIdeia: 0, visaoCorr: false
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
      '<button type="button" class="px-voltar" data-px="fechar" aria-label="Voltar"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button>' +
      '<div class="px-tit"><small class="px-eb" id="pxSub"></small><b id="pxTitulo" style="font-family:var(--pl-titulo,\'Chakra Petch\',sans-serif);font-weight:600;font-size:18px;color:#fff"></b></div>' +
      '<div class="px-fases" id="pxFases" aria-label="Fases da revisão"><span class="f on" data-f="1">1 Despejar</span><i></i><span class="f" data-f="2">2 Gatilhos</span><i></i><span class="f" data-f="3">3 Corrigir</span></div>' +
      '<div class="px-relogio"><span class="px-timer" id="pxTimer" title="Tempo construindo o painel">00:00</span><small id="pxSecou">sem tempo fixo · pare quando secar</small></div>' +
      '<button type="button" class="px-btn" data-px="materiais" id="pxBtnMat" title="Materiais da correção: o que já está pronto e o que falta">Materiais <b>…</b></button>' +
      '<button type="button" class="px-btn" data-px="falar" id="pxFalar" title="Falar (tecla M): a fala vira ideias">' + IC.mic + '<span>Falar</span></button>' +
      '<button type="button" class="px-btn px-pri" data-px="corrigir" id="pxCorrigir" style="background:#F5222D;border-color:#F5222D">' + IC.ia + '<span>Corrigir com IA</span></button>' +
      '<button type="button" class="px-btn" data-px="concluirmanual" id="pxConcluirManual" title="Você mesmo conferiu o painel com o material: marca a folha como concluída, sem a correção da IA"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><span>Concluir</span></button>' +
      '<button type="button" class="px-btn" data-px="analise" id="pxBtnAnalise" hidden>' + IC.lista + '<span>Correção</span></button>' +
      '<div class="px-menu"><button type="button" class="px-btn" data-px="menu" aria-label="Mais opções">' + IC.mais + '</button>' +
      '<div class="px-menu-lista" id="pxMenu">' +
      '<button type="button" data-px="mostrar" id="pxMostrar">Esconder a correção</button>' +
      '<button type="button" data-px="historico">Painéis anteriores deste tópico</button>' +
      '<button type="button" data-px="novo">Começar painel novo</button>' +
      '<button type="button" data-px="fontes">Materiais da correção</button>' +
      '<button type="button" data-px="gerarroteiro" id="pxMenuRoteiro">Gerar o roteiro do tópico</button>' +
      '<button type="button" data-px="config">Configurar IA</button>' +
      '<button type="button" data-px="enquadrar">Enquadrar tudo (F)</button>' +
      '<button type="button" data-px="tela">Tela cheia</button>' +
      '<button type="button" data-px="fechar">Fechar o painel</button>' +
      '</div></div>' +
      '</div>' +
      '<div class="px-rot-faixa" id="pxRoteiro" aria-label="Roteiro do tópico"></div>' +
      '<div class="px-palco" id="pxPalco"><div class="px-mundo" id="pxMundo"><svg class="px-ligs" id="pxSvg" xmlns="http://www.w3.org/2000/svg"><defs>' +
      '<marker id="pxSeta" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#3b3f47"/></marker>' +
      '<marker id="pxSetaV" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#c81e1e"/></marker>' +
      '</defs><g id="pxG"></g></svg></div>' +
      '<div class="px-dock" id="pxDock"><div class="px-tipos" role="group" aria-label="Tipo da próxima ideia" id="pxTipos">' +
      TIPOS.map((t, i) => '<button type="button" data-px="tipo" data-v="' + t[0] + '" title="Tecla ' + (i + 1) + '"><kbd>' + (i + 1) + '</kbd>' + t[1] + '</button>').join('') + '</div>' +
      '<span class="px-sep"></span><button type="button" class="px-mic" data-px="falar" id="pxMic" aria-label="Falar (tecla M)">' + IC.mic + '</button></div>' +
      '<div class="px-corr" id="pxCorr" aria-label="Correção"></div>' +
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
    const volta = P.aoFechar; P.aoFechar = null;
    if (typeof volta === 'function') { try { volta(); } catch (e) { /* ignora */ } }
  }

  /* ------------------------------------------------------------------ abrir */
  async function abrir(opts) {
    opts = opts || {};
    P.top = { id: opts.idTopico || '', materia: opts.materia || '', topico: opts.topico || 'Painel livre' };
    P.linkTec = opts.linkTec || ''; P.aoFechar = typeof opts.aoFechar === 'function' ? opts.aoFechar : null;
    P.abertura = { origem: ['revisao', 'leitura', 'livre'].indexOf(opts.origem) >= 0 ? opts.origem : 'livre', parte: Number(opts.parte) || null, totalPartes: Number(opts.totalPartes) || null, idMeta: opts.idMeta || '', escopo: opts.escopo || '' };
    P.textos = null; P.fontes = undefined; P.roteiro = null; P.histBlocos = {};
    montar();
    $('pxTitulo').textContent = P.top.topico;
    marcarTipo();
    carregarConfig();
    let p = null;
    if (opts.idPainel) p = await lerPainel(opts.idPainel);
    else if (!opts.novo) p = await ultimoRascunho();
    carregarDoPainel(p);
    const pp = P.painel; $('pxSub').textContent = ({ revisao: 'Revisão do dia', leitura: 'Folha da leitura' + (pp.parte ? ' · parte ' + pp.parte + (pp.totalPartes ? ' de ' + pp.totalPartes : '') + (pp.escopo ? ' · págs. ' + pp.escopo : '') : ''), livre: 'Revisão livre' }[pp.origem] || 'Revisão livre') + (P.top.materia ? ' · ' + P.top.materia : '');
    abrirMateriais(!(p && p.correcao));
    atualizarFontes();
    carregarRoteiro();
    if (!P.linkTec && P.top.id) carregarLinkTec();
  }
  async function carregarLinkTec() {
    const c = cli(); if (!c) return;
    try { const { data } = await c.from('configuracoes').select('valor').eq('chave', 'GR_TEC_LINKS_JSON').limit(1); const it = JSON.parse((data && data[0] && data[0].valor) || '{}').itens || {}; P.linkTec = (it[P.top.id] && it[P.top.id].url) || ''; if (P.corr) desenharAnalise(false); } catch (e) { /* ignora */ }
  }
  function carregarDoPainel(p) {
    const o = P.abertura || {};
    P.painel = p ? { id: p.id, data: p.data_painel, status: p.status, escopo: p.escopo || '', origem: p.origem || 'livre', parte: p.parte || null, totalPartes: p.total_partes || null, idMeta: p.id_meta || '' }
      : { id: null, data: hojeISO(), status: 'rascunho', escopo: o.escopo || '', origem: o.origem || 'livre', parte: o.parte || null, totalPartes: o.totalPartes || null, idMeta: o.idMeta || '' };
    const d = (p && p.dados) || {};
    P.painel.manual = !!d.manual;
    setTimeout(rotuloConcluir, 0);
    P.nos = Array.isArray(d.nos) ? d.nos : []; P.ligs = Array.isArray(d.ligacoes) ? d.ligacoes : [];
    P.vista = d.vista && d.vista.z ? d.vista : { x: 0, y: 0, z: 1 };
    P.corr = (p && p.correcao) || null; P.segundos = (p && p.segundos) || 0; P.inicio = 0;
    P.pistas = (d.pistas && typeof d.pistas === 'object') ? d.pistas : {}; P.chat = Array.isArray(d.chat) ? d.chat : []; P.visaoCorr = false; P.ultimaIdeia = 0;
    abrirCorrecao(false);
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
    desenharRoteiro(); atualizarFases();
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
  const chaveLocal = () => 'PAINEL_' + (P.top && P.top.id || 'livre') + '_' + (P.painel && P.painel.id || ('novo' + (P.painel && P.painel.origem && P.painel.origem !== 'livre' ? '_' + P.painel.origem + (P.painel.parte || '') : '')));
  async function lerPainel(id) {
    const c = cli(); if (!c) return null;
    try { const { data } = await c.from('paineis').select('*').eq('id', id).single(); return data || null; } catch (e) { return null; }
  }
  async function ultimoRascunho() {
    const c = cli(); if (!c || !P.top.id) return null;
    try {
      const o = P.abertura || {};
      let q = c.from('paineis').select('*').eq('id_topico', P.top.id).eq('excluido', false).eq('data_painel', hojeISO()).eq('origem', o.origem || 'livre');
      if (o.origem === 'leitura' && o.parte) q = q.eq('parte', o.parte);
      const { data } = await q.order('atualizado_em', { ascending: false }).limit(1);
      return (data && data[0]) || null;
    } catch (e) { return null; }
  }
  /* (09/12) Concluir sem a IA: você conferiu o painel com o material e marca a folha como feita.
   * Conta como concluída na Central do dia (Revisões e Folha da leitura) igual a uma corrigida. */
  function rotuloConcluir() {
    const b = RAIZ && RAIZ.querySelector('#pxConcluirManual'); if (!b) return;
    const feito = !!(P.painel && (P.painel.manual || P.corr));
    b.querySelector('span').textContent = feito ? (P.corr ? 'Corrigido' : 'Concluído') : 'Concluir';
    b.style.borderColor = feito ? '#22A05E' : ''; b.style.color = feito ? '#7ee2a8' : '';
  }
  async function concluirManual() {
    if (!P.painel) return;
    if (P.corr) { aviso('Este painel já foi corrigido pela IA: já conta como concluído.'); return; }
    if (P.painel.manual) {
      if (!confirm('Desfazer a conclusão deste painel? Ele volta a ficar pendente.')) return;
      P.painel.manual = false; P.painel.manualEm = null;
    } else {
      if (!P.nos.length && !confirm('O painel está vazio. Concluir mesmo assim?')) return;
      P.painel.manual = true; P.painel.manualEm = new Date().toISOString();
    }
    const ok = await salvarAgora();
    rotuloConcluir();
    aviso(ok ? (P.painel.manual ? 'Folha concluída (conferida por você, sem a IA).' : 'Conclusão desfeita: o painel voltou a ficar pendente.') : (navigator.onLine === false ? 'Sem internet agora: o painel ficou guardado neste aparelho e será enviado quando voltar.' : 'O banco recusou salvar o painel' + (P.erroSalvar ? ' (' + P.erroSalvar + ')' : '') + '. O que você escreveu está guardado neste aparelho.'), !ok);
    try { if (window.FolhaCentral && window.FolhaCentral.recarregar) window.FolhaCentral.recarregar(); } catch (e) { /* ignora */ }
  }
  let tSalvar = null, salvando = false, deNovo = false;
  function agendarSalvar() {
    P.ultimaIdeia = Date.now();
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
        id_topico: P.top.id, materia: P.top.materia, topico: P.top.topico, escopo: P.painel.escopo || '', origem: P.painel.origem || 'livre', parte: P.painel.parte || null, total_partes: P.painel.totalPartes || null, id_meta: P.painel.idMeta || '', /* (09/12) painel livre/revisão não tem meta: vazio, nunca null (o banco recusava e dava "Não consegui salvar") */
        segundos: Math.round(segundosAtuais()), dados: { nos: P.nos, ligacoes: P.ligs, vista: P.vista, pistas: P.pistas || {}, chat: (P.chat || []).filter((m) => !m.pensando).slice(-80), manual: !!P.painel.manual, manual_em: P.painel.manualEm || undefined },
        correcao: P.corr, cobertura: P.corr ? metricas().cobertura : null, precisao: P.corr ? metricas().precisao : null,
        status: P.corr || P.painel.manual ? 'corrigido' : 'rascunho', atualizado_em: new Date().toISOString()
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
      P.erroSalvar = '';
      return true;
    } catch (e) {
      console.warn('[Painel] salvar', e);
      P.erroSalvar = (e && (e.message || e.details)) || String(e || '');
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
    /* sem tempo fixo: o relógio conta para cima e avisa quando a memória "secou" */
    el.textContent = mmss(segundosAtuais()); el.classList.remove('fim');
    const sc = $('pxSecou'); if (!sc) return;
    if (P.corr) { sc.textContent = 'corrigido'; sc.classList.remove('secou'); return; }
    if (!P.nos.length || !P.ultimaIdeia) { sc.textContent = 'sem tempo fixo · pare quando secar'; sc.classList.remove('secou'); return; }
    const parado = Math.floor((Date.now() - P.ultimaIdeia) / 1000);
    sc.textContent = 'última ideia há ' + mmss(parado) + (parado >= 90 ? ' · secou? hora de corrigir' : '');
    sc.classList.toggle('secou', parado >= 90);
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
    desenharLanes();
    $('pxVazio').style.display = P.nos.length || roteiro().length ? 'none' : '';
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
    const n = { id: novoId('n'), x: Math.round(x), y: Math.round(y), texto: texto || '', tipo: tipo || P.tipo, bloco: blocoDeX(x) };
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
  function popContestar(bi, pi, cx, cy) {
    const b = P.corr && P.corr.blocos && P.corr.blocos[bi]; const p = b && b.pontos[pi]; if (!p) return;
    const ops = [['sem_pista', 'Lembrei sem pista'], ['com_pista', 'Lembrei com pista'], ['sem_nome', 'Lembrei a ideia, sem o nome'], ['errou', 'Errei'], ['esqueceu', 'Esqueci']];
    const d = abrirPop('<h4>Contestar a correção</h4><p><b>' + esc(p.ponto) + '</b></p>' + (p.trecho ? '<p class="mut">Seu trecho: "' + esc(p.trecho) + '"</p>' : '') + '<p class="mut">Como foi de verdade?</p><div class="px-acts">' + ops.map((o) => '<button type="button" data-faixa="' + o[0] + '" data-alvo="' + bi + '|' + pi + '" class="' + (p.faixa === o[0] ? 'on' : '') + '">' + o[1] + '</button>').join('') + '</div>', cx, cy);
    d.style.zIndex = 40;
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
      if (e.target.closest('.px-corr') && !e.target.closest('.px-pop')) { if (!e.target.closest('[data-contestar]')) fecharPop(); return; }
      if (e.target.closest('.px-pop') || e.target.closest('.px-lado') || e.target.closest('.px-mat') || e.target.closest('.px-zoom') || e.target.closest('.px-vazio button') || e.target.closest('.px-ocup') || e.target.closest('.px-corr') || e.target.closest('.px-dock')) return;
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
      if (a.modo === 'mover') { if (a.mexeu) { const n = noPorId(a.id); if (n) n.bloco = blocoDeX(n.x); agendarSalvar(); } else if (P.corr && P.mostrar) popNo(a.id, e.clientX, e.clientY); return; }
      if (a.modo === 'omi') { if (a.mexeu) agendarSalvar(); else popOmissao(a.id, e.clientX, e.clientY); return; }
      if (a.modo === 'pan' && a.mexeu) agendarVista();
    };
    pc.addEventListener('pointerup', soltar);
    pc.addEventListener('pointercancel', soltar);
    pc.addEventListener('dblclick', (e) => {
      if (e.target.closest('.px-pop') || e.target.closest('.px-lado') || e.target.closest('.px-mat') || e.target.closest('.px-zoom') || e.target.closest('.px-omi') || e.target.closest('.px-fundo') || e.target.closest('.px-corr') || e.target.closest('.px-dock')) return;
      const no = e.target.closest('.px-no');
      if (no) { editar(no.dataset.id); return; }
      if (e.target.closest('[data-lig]')) return;
      const w = paraMundo(e.clientX, e.clientY);
      const n = criarNo(w.x - 60, w.y - 22, '', P.tipo);
      P.sel = { tipo: 'no', id: n.id }; desenhar(true); editar(n.id);
    });
    pc.addEventListener('wheel', (e) => { if (e.target.closest('.px-lado') || e.target.closest('.px-pop') || e.target.closest('.px-mat') || e.target.closest('.px-fundo') || e.target.closest('.px-corr')) return; e.preventDefault(); zoomEm(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX, e.clientY); }, { passive: false });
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
      const pb = e.target.closest('[data-pista]');
      if (pb) { e.stopPropagation(); usarPista(pb.dataset.b, pb.dataset.pista); return; }
      const bl = e.target.closest('[data-bloco]');
      if (bl) { focarBloco(Number(bl.dataset.i)); return; }
      const ct = e.target.closest('[data-contestar]');
      if (ct) { const [bi, pi] = ct.dataset.contestar.split('|').map(Number); popContestar(bi, pi, e.clientX, e.clientY); return; }
      const fx = e.target.closest('[data-faixa]');
      if (fx) { const [bi, pi] = fx.dataset.alvo.split('|').map(Number); contestar(bi, pi, fx.dataset.faixa); return; }
      const rp = e.target.closest('[data-rap]');
      if (rp) { enviarChat(RAPIDOS[rp.dataset.rap] + (rp.dataset.rap === 'comparar' ? '' : '')); return; }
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
      else if (a === 'concluirmanual') concluirManual();
      else if (a === 'analise') abrirCorrecao();
      else if (a === 'vernopainel') abrirCorrecao(false);
      else if (a === 'gerarroteiro') gerarRoteiro();
      else if (a === 'abrirchat') { P.chatFechado = false; desenharAnalise(false); }
      else if (a === 'fecharchat') { P.chatFechado = true; desenharAnalise(false); }
      else if (a === 'enviarchat') { const i = $('pxChatIn'); enviarChat(i && i.value); }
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
      else if (a === 'salvarlink') salvarLinkTec();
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
    if (t && t.id === 'pxChatIn' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviarChat(t.value); return; }
    if (t && t.id === 'pxLinkIn' && e.key === 'Enter') { e.preventDefault(); salvarLinkTec(); return; }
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
  const CFG = { chave: '', modelo: 'gemini-3.8-flash', dividir: true, provedor: 'gemini', claudeChave: '', claudeModelo: 'claude-sonnet-5-5' };
  const CFG_CHAVE = 'painel_gemini';
  const MODELOS_CLAUDE = [['claude-sonnet-5-5', 'Claude Sonnet 5.5 (recomendado: roteiro, correção e chat)'], ['claude-opus-5-5', 'Claude Opus 5.5 (o mais preciso, mais lento e mais caro)'], ['claude-haiku-5-5', 'Claude Haiku 5.5 (rápido e barato, menos fino)']];
  const usaClaude = () => CFG.provedor === 'claude' && !!CFG.claudeChave;
  const nomeIA = () => (CFG.provedor === 'claude' ? 'Claude' : 'Gemini');
  /* limite de fontes (caracteres) por provedor: o Claude tem janela menor que o Gemini.
   * Gemini (09/12): a chave gratuita aceita ~250 mil tokens POR MINUTO; mandar 1,6 milhão de caracteres
   * (~400 mil tokens) numa correção estourava a cota na hora ("cota de tokens atingida"). Agora vai no máximo
   * CFG.limiteGemini (padrão 480 mil caracteres ≈ 130 mil tokens), escolhendo os trechos que mais têm a ver
   * com o painel, o roteiro e o tópico (bizuário e matriz vão inteiros quando cabem). Se a cota estourar mesmo
   * assim, o limite cai pela metade e tenta de novo sozinho. */
  const LIM_GEMINI_PADRAO = 480000;
  const limFontes = (gem) => (usaClaude() ? Math.min(gem, 600000) : Math.min(gem, CFG.limiteGemini || LIM_GEMINI_PADRAO));
  async function carregarConfig() {
    try { const l = JSON.parse(localStorage.getItem('PAINEL_GEMINI') || 'null'); if (l) Object.assign(CFG, l); } catch (e) { /* ignora */ }
    const c = cli(); if (!c) return;
    try {
      const { data } = await c.from('configuracoes').select('valor').eq('chave', CFG_CHAVE).limit(1);
      const v = data && data[0] && data[0].valor; if (v) { Object.assign(CFG, JSON.parse(v)); localStorage.setItem('PAINEL_GEMINI', JSON.stringify(CFG)); }
    } catch (e) { /* ignora */ }
    atualizarRotulosIA();
  }
  async function gravarConfig() {
    try { localStorage.setItem('PAINEL_GEMINI', JSON.stringify(CFG)); } catch (e) { /* ignora */ }
    atualizarRotulosIA();
    const c = cli(); if (!c) return;
    try { await uid(); await c.from('configuracoes').upsert({ user_id: UID, chave: CFG_CHAVE, valor: JSON.stringify(CFG), descricao: 'Painel de ideias: provedor, chaves e modelos da IA (Gemini e Claude)' }, { onConflict: 'user_id,chave' }); } catch (e) { console.warn('[Painel] config', e); }
  }
  function atualizarRotulosIA() {
    const b = RAIZ && RAIZ.querySelector('[data-px="config"]'); if (b) b.textContent = 'Configurar IA (' + nomeIA() + ')';
  }
  function modal(html) {
    const f = document.createElement('div'); f.className = 'px-fundo'; f.id = 'pxFundo';
    f.innerHTML = '<div class="px-dlg" role="dialog" aria-modal="true">' + html + '</div>';
    palco().appendChild(f);
    f.addEventListener('pointerdown', (e) => { if (e.target === f) f.remove(); });
    return f;
  }
  /* mensagem clara quando o Google recusa a chave */
  function erroChaveGoogle(status, m) {
    if (status === 401 || /ACCESS_TOKEN_TYPE_UNSUPPORTED|UNAUTHENTICATED/i.test(m)) return 'O Google recusou este formato de chave (' + m + '). As chaves novas que começam com "AQ." às vezes falham na API do Gemini: crie outra chave no AI Studio dentro de um projeto antigo (ex.: o que já funcionava) ou use o Claude em Configurar IA.';
    if (/API key not valid|API_KEY_INVALID/i.test(m)) return 'A chave do Gemini é inválida (' + m + '). Copie de novo pelo botão "Copiar chave" do AI Studio, sem espaços.';
    if (status === 403 || /PERMISSION_DENIED|SERVICE_DISABLED/i.test(m)) return 'A chave existe, mas o projeto dela não tem a API do Gemini liberada (' + m + '). No AI Studio, crie a chave num projeto com a Generative Language API ativa.';
    return '';
  }
  function dialogoConfig(depois) {
    const optsClaude = MODELOS_CLAUDE.map(([v, t]) => '<option value="' + v + '"' + (CFG.claudeModelo === v ? ' selected' : '') + '>' + esc(t) + '</option>').join('');
    const f = modal('<h3>Configurar a IA</h3>' +
      '<p>Escolha quem faz o roteiro, a correção e o chat. A voz usa o Gemini quando houver chave dele; sem chave, usa o reconhecimento de voz do próprio navegador. As chaves ficam só na sua conta (Supabase, acesso restrito a você) e neste aparelho.</p>' +
      '<label class="px-l">IA do roteiro, da correção e do chat</label><div style="display:flex;gap:16px;font-size:13.5px;color:#EEF1F7;margin:4px 0 6px"><label style="display:flex;gap:6px;align-items:center"><input type="radio" name="pxProv" value="claude"' + (CFG.provedor === 'claude' ? ' checked' : '') + '> Claude</label><label style="display:flex;gap:6px;align-items:center"><input type="radio" name="pxProv" value="gemini"' + (CFG.provedor !== 'claude' ? ' checked' : '') + '> Gemini</label></div>' +
      '<fieldset style="border:1px solid rgba(255,255,255,.12);border-radius:8px;padding:10px 12px;margin:8px 0"><legend style="font-size:12px;color:#A3AABB;padding:0 6px">Claude (Anthropic)</legend>' +
      '<p style="margin-top:0">Crie a chave em <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener">console.anthropic.com</a> → API Keys. A API é cobrada à parte da assinatura do Claude (créditos no Console).</p>' +
      '<label class="px-l" for="pxClaudeChave">Chave da API do Claude</label><input type="password" id="pxClaudeChave" autocomplete="off" placeholder="Cole aqui a chave (começa com sk-ant-)" value="' + esc(CFG.claudeChave || '') + '">' +
      '<label class="px-l" for="pxClaudeModelo">Modelo</label><select id="pxClaudeModelo">' + optsClaude + '</select></fieldset>' +
      '<fieldset style="border:1px solid rgba(255,255,255,.12);border-radius:8px;padding:10px 12px;margin:8px 0"><legend style="font-size:12px;color:#A3AABB;padding:0 6px">Gemini (Google) · também transcreve a voz</legend>' +
      '<p style="margin-top:0">Crie a chave em <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> → Create API key.</p>' +
      '<label class="px-l" for="pxChave">Chave da API do Gemini</label><input type="password" id="pxChave" autocomplete="off" placeholder="Cole aqui a chave (botão Copiar chave no AI Studio)" value="' + esc(CFG.chave) + '">' +
      '<label class="px-l" for="pxModelo">Modelo</label><select id="pxModelo"><option value="' + esc(CFG.modelo) + '">' + esc(CFG.modelo) + '</option></select></fieldset>' +
      '<p id="pxCfgMsg" style="min-height:1.2em"></p>' +
      '<label style="display:flex;gap:8px;align-items:center;font-size:13px;color:#cfd4de;margin-top:6px"><input type="checkbox" id="pxDividir"' + (CFG.dividir !== false ? ' checked' : '') + '> A fala vira várias ideias já ligadas (desmarcado: cada fala vira uma ideia só)</label>' +
      '<div class="px-pe"><button type="button" class="px-btn" id="pxTestar">Testar as chaves</button><button type="button" class="px-btn" data-px="fecharmodal">Cancelar</button><button type="button" class="px-btn px-pri" id="pxSalvarCfg">Salvar</button></div>');
    const msg = $('pxCfgMsg');
    async function testarGemini(k) {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': k } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { const m = (j.error && (j.error.status ? j.error.status + ': ' : '') + j.error.message) || ('HTTP ' + r.status); throw new Error(erroChaveGoogle(r.status, m) || m); }
      const ms = (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini/.test(m.name) && !/embedding|image|tts|live|audio/.test(m.name)).map((m) => m.name.replace('models/', ''));
      const sel = $('pxModelo'); const atual = sel.value;
      const ord = ms.sort((a, b) => (/flash/.test(b) - /flash/.test(a)) || b.localeCompare(a, undefined, { numeric: true }));
      sel.innerHTML = ord.map((m) => '<option value="' + esc(m) + '"' + (m === atual ? ' selected' : '') + '>' + esc(m) + (/pro/.test(m) ? ' (mais lento, mais caro)' : '') + '</option>').join('');
      if (ms.indexOf(atual) < 0) { const pref = ord.find((m) => /^gemini-[\d.]+-flash$/.test(m)) || ord[0]; if (pref) sel.value = pref; }
      return ms.length + ' modelos';
    }
    async function testarClaude(k) {
      const r = await fetch('https://api.anthropic.com/v1/models?limit=50', { headers: { 'x-api-key': k, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(erroClaude(r.status, j));
      const ids = (j.data || []).map((m) => m.id);
      const sel = $('pxClaudeModelo');
      ids.filter((id) => !MODELOS_CLAUDE.some(([v]) => v === id) && /^claude-/.test(id)).forEach((id) => sel.insertAdjacentHTML('beforeend', '<option value="' + esc(id) + '">' + esc(id) + '</option>'));
      return 'chave aceita';
    }
    async function testar() {
      const kc = $('pxClaudeChave').value.trim(), kg = $('pxChave').value.trim();
      if (!kc && !kg) { msg.textContent = 'Cole ao menos uma chave.'; return false; }
      msg.textContent = 'Testando…';
      const linhas = [];
      if (kc) { try { linhas.push('<span style="color:#7ee2a8">Claude: ' + esc(await testarClaude(kc)) + '.</span>'); } catch (e) { linhas.push('<span style="color:#ff9b9b">Claude: ' + esc(e.message || e) + '</span>'); } }
      if (kg) { try { linhas.push('<span style="color:#7ee2a8">Gemini: chave válida, ' + esc(await testarGemini(kg)) + '.</span>'); } catch (e) { linhas.push('<span style="color:#ff9b9b">Gemini: ' + esc(e.message || e) + '</span>'); } }
      msg.innerHTML = linhas.join('<br>');
      return true;
    }
    $('pxTestar').addEventListener('click', testar);
    $('pxSalvarCfg').addEventListener('click', async () => {
      const prov = (f.querySelector('input[name="pxProv"]:checked') || {}).value || 'gemini';
      CFG.provedor = prov; CFG.claudeChave = $('pxClaudeChave').value.trim(); CFG.claudeModelo = $('pxClaudeModelo').value || CFG.claudeModelo;
      CFG.chave = $('pxChave').value.trim(); CFG.modelo = $('pxModelo').value || CFG.modelo; CFG.dividir = $('pxDividir').checked;
      if (prov === 'claude' && !CFG.claudeChave) { msg.innerHTML = '<span style="color:#ff9b9b">Para usar o Claude, cole a chave dele.</span>'; return; }
      await gravarConfig(); f.remove(); aviso('Configuração da IA salva (' + nomeIA() + ').');
      if (typeof depois === 'function') depois();
    });
    if (CFG.chave || CFG.claudeChave) testar();
  }
  /* exige a chave do provedor de texto (roteiro, correção, chat) */
  async function exigirChave() {
    const tem = () => (CFG.provedor === 'claude' ? !!CFG.claudeChave : !!CFG.chave);
    if (tem()) return true;
    await carregarConfig();
    if (tem()) return true;
    return new Promise((res) => dialogoConfig(() => res(tem())));
  }

  /* ------------------------------------------------------------------ chamadas à IA */
  /* ia(): texto → provedor escolhido; áudio → sempre Gemini */
  async function ia(parts, opts) {
    const temAudio = parts.some((p) => p.inline_data);
    if (!temAudio && usaClaude()) return claude(parts, opts);
    if (!CFG.chave) throw new Error('Falta a chave do Gemini (Configurar IA).');
    return geminiComReserva(parts, opts || {});
  }
  /* Cota do Gemini (09/12): a cota DIÁRIA é por modelo — se acabar no modelo escolhido, tenta sozinho outro
   * modelo "flash" da mesma chave; se houver chave do Claude, usa o Claude. A cota POR MINUTO volta a tentar
   * depois da espera que o Google indica (quem chama também pode reduzir as fontes: ver comCota). */
  let reservasGemini = null;
  async function modelosReserva() {
    if (reservasGemini) return reservasGemini;
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': CFG.chave } });
      const j = await r.json();
      const ms = (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini/.test(m.name) && /flash/.test(m.name) && !/embedding|image|tts|live|audio|preview|exp/.test(m.name)).map((m) => m.name.replace('models/', ''));
      const ver = (m) => parseFloat((m.match(/gemini-([\d.]+)/) || [0, 0])[1]) || 0;
      reservasGemini = ms.filter((m) => m !== CFG.modelo).sort((a, b) => (/lite/.test(a) - /lite/.test(b)) || ver(b) - ver(a)).slice(0, 3);
    } catch (e) { reservasGemini = []; }
    return reservasGemini;
  }
  async function geminiComReserva(parts, opts) {
    try { return await gemini(parts, opts); } catch (e) {
      if (!e.cota) throw e;
      if (e.cota === 'minuto') {
        await esperarCota(e.espera);
        try { return await gemini(parts, opts); } catch (e2) { if (!e2.cota) throw e2; e = e2; }
      }
      if (e.cota === 'dia') {
        for (const m of await modelosReserva()) {
          try { const r = await gemini(parts, Object.assign({}, opts, { modelo: m })); aviso('A cota do ' + CFG.modelo + ' acabou; usei o ' + m + ' nesta vez.'); return r; }
          catch (e3) { if (!e3.cota) throw e3; }
        }
        if (CFG.claudeChave && !parts.some((p) => p.inline_data)) { aviso('A cota do Gemini acabou; usei o Claude nesta vez.'); return claude(parts, opts); }
      }
      throw new Error(e.cota === 'dia'
        ? 'A cota diária gratuita do Gemini acabou (inclusive nos modelos reserva). Ela volta sozinha à meia-noite do horário do Pacífico (5h em Brasília). Seu painel fica salvo: corrija depois, ou ative o faturamento da chave no AI Studio, ou cadastre uma chave do Claude em Configurar IA.'
        : 'O Gemini continua no limite por minuto mesmo com menos material. Seu painel fica salvo: espere 1 minuto e toque em Corrigir de novo.');
    }
  }
  function esperarCota(seg) {
    return new Promise((ok) => {
      const fim = Date.now() + seg * 1000;
      const t = setInterval(() => {
        const r = Math.max(0, Math.ceil((fim - Date.now()) / 1000));
        ocupado('Limite por minuto do Gemini. Tentando de novo em ' + r + ' s…<br><small style="color:#9aa3b2">Não precisa fazer nada; o painel está salvo.</small>');
        if (!r) { clearInterval(t); ok(); }
      }, 500);
    });
  }
  /* Roda uma chamada que monta as fontes com um limite; se a cota por minuto estourar, refaz com metade do material. */
  async function comCota(fazer, lim) {
    let l = lim;
    for (let k = 0; k < 3; k++) {
      try { return await fazer(l); } catch (e) {
        if (usaClaude() || !/limite por minuto/i.test(e.message || '') || l < 120000) throw e;
        l = Math.floor(l / 2);
        CFG.limiteGemini = Math.max(120000, Math.min(CFG.limiteGemini || LIM_GEMINI_PADRAO, l));
        try { localStorage.setItem('PAINEL_GEMINI', JSON.stringify(CFG)); } catch (e2) { /* ignora */ }
      }
    }
    return fazer(l);
  }
  function erroClaude(status, j) {
    const m = (j && j.error && j.error.message) || ('HTTP ' + status);
    if (status === 401) return 'A chave do Claude não foi aceita (' + m + '). Confira em Configurar IA.';
    if (status === 403) return 'A chave do Claude não tem permissão para este uso (' + m + ').';
    if (/credit balance/i.test(m)) return 'Sem créditos na API do Claude: adicione créditos em console.anthropic.com → Billing (é à parte da assinatura).';
    if (status === 404) return 'O modelo "' + CFG.claudeModelo + '" não está disponível para a sua chave. Escolha outro em Configurar IA.';
    if (status === 429) return 'Limite de uso do Claude atingido (' + m + '). Espere um minuto e tente de novo.';
    if (status === 529 || status >= 500) return 'O Claude está sobrecarregado agora (' + m + '). Tente de novo em instantes.';
    return m;
  }
  /* Claude por streaming (evita corte em respostas longas); devolve o texto todo ou chama aoPedaco */
  async function claudeTexto(system, mensagens, opts) {
    opts = opts || {};
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), opts.tempo || 300000);
    try {
      let r, tent = 0;
      for (;;) {
        r = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST', signal: ctl.signal,
          headers: { 'Content-Type': 'application/json', 'x-api-key': CFG.claudeChave, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
          body: JSON.stringify({ model: CFG.claudeModelo || 'claude-sonnet-5-5', max_tokens: opts.max || 32000, temperature: opts.temp != null ? opts.temp : 0.2, system, messages: mensagens, stream: true })
        });
        if ((r.status === 529 || r.status === 503) && tent++ < 2) { await new Promise((ok) => setTimeout(ok, 2500 * tent)); continue; }
        break;
      }
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(erroClaude(r.status, j)); }
      const leitor = r.body.getReader(); const dec = new TextDecoder(); let buf = '', txt = '', fim = '';
      for (;;) {
        const { value, done } = await leitor.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let k;
        while ((k = buf.indexOf('\n')) >= 0) {
          const linha = buf.slice(0, k).trim(); buf = buf.slice(k + 1);
          if (!linha.startsWith('data:')) continue;
          let j; try { j = JSON.parse(linha.slice(5).trim()); } catch (e) { continue; }
          if (j.type === 'content_block_delta' && j.delta && j.delta.type === 'text_delta') { txt += j.delta.text; if (opts.aoPedaco) opts.aoPedaco(txt); }
          else if (j.type === 'message_delta' && j.delta && j.delta.stop_reason) fim = j.delta.stop_reason;
          else if (j.type === 'error') throw new Error(erroClaude(529, j));
        }
      }
      if (fim === 'max_tokens' && !opts.aoPedaco) throw new Error('A resposta do Claude passou do tamanho máximo. Reduza o recorte de páginas e tente de novo.');
      return txt;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('O Claude demorou demais para responder. Tente de novo.');
      throw e;
    } finally { clearTimeout(tm); }
  }
  async function claude(parts, opts) {
    opts = opts || {};
    const blocos = parts.filter((p) => p.text).map((p) => ({ type: 'text', text: p.text }));
    const txt = await claudeTexto('Você é um assistente de estudo para concursos jurídicos. Siga exatamente as instruções do usuário e responda SOMENTE com um objeto JSON válido, sem texto antes ou depois e sem cercas de código.', [{ role: 'user', content: blocos }], opts);
    if (!txt) throw new Error('O Claude não devolveu resposta.');
    return lerJSON(txt);
  }
  async function gemini(parts, opts) {
    opts = opts || {};
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), opts.tempo || 240000);
    try {
      const body = { contents: [{ role: 'user', parts }], generationConfig: { temperature: opts.temp != null ? opts.temp : 0.2, responseMimeType: 'application/json' } };
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(opts.modelo || CFG.modelo) + ':generateContent', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': CFG.chave }, body: JSON.stringify(body), signal: ctl.signal
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        const m = (j.error && (j.error.status ? j.error.status + ': ' : '') + j.error.message) || ('HTTP ' + r.status);
        if (r.status === 429) {
          const det = (j.error && j.error.details) || [];
          const qid = det.map((d) => (d.violations || []).map((v) => v.quotaId || v.quotaMetric || '').join(' ')).join(' ');
          const rd = det.map((d) => d.retryDelay).filter(Boolean)[0];
          const er = new Error('Limite de uso do Gemini atingido (' + m + ').');
          er.cota = /PerDay|per_day|daily/i.test(qid + ' ' + m) ? 'dia' : 'minuto';
          er.espera = rd ? Math.min(90, Math.ceil(parseFloat(rd) || 30)) : 30;
          er.modelo = opts.modelo || CFG.modelo;
          throw er;
        }
        const ch = erroChaveGoogle(r.status, m); if (ch) throw new Error(ch);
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

  /* ------------------------------------------------------------------ fala → ideias
   * Grava o áudio (para o Gemini transcrever) e, ao mesmo tempo, mostra a transcrição
   * ao vivo do próprio navegador. Ordem de tentativa ao parar:
   * 1) Gemini com o áudio; 2) IA (Claude ou Gemini) arrumando o texto do navegador;
   * 3) o texto do navegador como está. Gravar não exige chave nenhuma. */
  const Reconhecedor = () => window.SpeechRecognition || window.webkitSpeechRecognition || null;
  function erroMicrofone(e) {
    const n = (e && e.name) || '';
    if (!window.isSecureContext) return 'O microfone só funciona em página segura (https).';
    if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'not-allowed' || n === 'service-not-allowed') return 'O microfone está bloqueado para este site. Clique no cadeado ao lado do endereço → Microfone → Permitir, e recarregue a página.';
    if (n === 'NotFoundError' || n === 'OverconstrainedError' || n === 'audio-capture') return 'Nenhum microfone encontrado. Confira se ele está conectado e escolhido como entrada no sistema.';
    if (n === 'NotReadableError' || n === 'AbortError') return 'O microfone está em uso por outro programa (Meet, Zoom, WhatsApp…). Feche o outro programa e tente de novo.';
    return 'Não consegui usar o microfone' + (e && e.message ? ': ' + e.message : '.');
  }
  function aoVivo(txt) {
    let el = $('pxAoVivo');
    if (txt == null) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'pxAoVivo'; el.setAttribute('aria-live', 'polite'); palco().appendChild(el); }
    el.innerHTML = '<span class="px-av-dot"></span><b>Ouvindo…</b> ' + (txt ? esc(txt) : '<span style="opacity:.7">fale à vontade; clique em Parar quando terminar</span>');
  }
  function iniciarReconhecimento(g) {
    const R = Reconhecedor(); if (!R) return;
    try {
      const sr = new R(); sr.lang = 'pt-BR'; sr.continuous = true; sr.interimResults = true;
      g.sr = sr; g.finais = g.finais || ''; g.parcial = '';
      sr.onresult = (ev) => {
        let parc = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) { const r = ev.results[i]; if (r.isFinal) g.finais += (g.finais ? ' ' : '') + r[0].transcript.trim(); else parc += r[0].transcript; }
        g.parcial = parc.trim(); aoVivo((g.finais + ' ' + g.parcial).trim());
      };
      sr.onerror = (ev) => { g.erroSr = ev.error; if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed' || ev.error === 'audio-capture') { if (!g.rec) { aviso(erroMicrofone({ name: ev.error }), true); pararGravacao(true); } } };
      sr.onend = () => { if (P.gravando === g && !g.parando) { try { sr.start(); } catch (e) { /* ignora */ } } };
      sr.start();
    } catch (e) { g.sr = null; }
  }
  async function alternarGravacao() {
    if (P.gravando) { pararGravacao(false); return; }
    if (P.ocupado) return;
    await carregarConfig();
    const temRec = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
    if (!temRec && !Reconhecedor()) { aviso('Este navegador não grava áudio. Use o Chrome ou o Edge.', true); return; }
    if (!window.isSecureContext) { aviso(erroMicrofone(null), true); return; }
    terminarEdicao();
    const g = { ancora: P.sel && P.sel.tipo === 'no' ? P.sel.id : null, inicio: Date.now(), pedacos: [], finais: '' };
    if (temRec) {
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
      catch (e) { aviso(erroMicrofone(e), true); return; }
      g.stream = stream;
      try {
        const rec = new MediaRecorder(stream); g.rec = rec;
        rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) g.pedacos.push(ev.data); };
        rec.onstop = () => terminarGravacao(g);
        rec.start(1000);
      } catch (e) { g.rec = null; }
    }
    P.gravando = g;
    iniciarReconhecimento(g);
    if (!g.rec && !g.sr) { P.gravando = null; if (g.stream) g.stream.getTracks().forEach((t) => t.stop()); aviso('Não consegui iniciar a gravação neste navegador.', true); return; }
    aoVivo('');
    marcarGravacao();
    iniciarTimer();
  }
  function pararGravacao(cancelar) {
    const g = P.gravando; if (!g) return;
    g.cancelar = !!cancelar; g.parando = true;
    if (g.sr) { try { g.sr.stop(); } catch (e) { /* ignora */ } }
    if (g.rec && g.rec.state !== 'inactive') { try { g.rec.stop(); return; } catch (e) { /* segue */ } }
    terminarGravacao(g);
  }
  async function terminarGravacao(g) {
    if (g.terminou) return; g.terminou = true;
    if (g.stream) g.stream.getTracks().forEach((t) => t.stop());
    P.gravando = null; marcarGravacao(); aoVivo(null);
    if (g.cancelar) return;
    await new Promise((ok) => setTimeout(ok, 350)); /* último resultado do reconhecimento do navegador */
    const textoNav = (g.finais + ' ' + (g.parcial || '')).trim();
    const blob = g.pedacos.length ? new Blob(g.pedacos, { type: (g.rec && g.rec.mimeType) || 'audio/webm' }) : null;
    if ((!blob || blob.size < 1500) && !textoNav) { aviso('Não captei nada. Fale um pouco mais perto do microfone.', true); return; }
    await transcrever(blob, g.ancora, textoNav);
  }
  function marcarGravacao() {
    const b = $('pxFalar'); if (!b) return;
    b.classList.toggle('px-rec', !!P.gravando);
    b.querySelector('span').textContent = P.gravando ? 'Parar e transcrever' : 'Falar';
    const mic = $('pxMic'); if (mic) mic.classList.toggle('px-rec', !!P.gravando);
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

  function promptFala(anc, dividir, textoNav) {
      return [
        textoNav ? 'Abaixo está o texto que o reconhecimento de voz do navegador captou da fala de um estudante de Direito (concurso de Delegado de Polícia) numa revisão de memória ("folha em branco") sobre o tópico "' + P.top.topico + '"' + (P.top.materia ? ' (' + P.top.materia + ')' : '') + '. O reconhecimento erra palavras: reconstrua o que ele quis dizer.' : 'Você transcreve a fala de um estudante de Direito (concurso de Delegado de Polícia) que está fazendo uma revisão de memória ("folha em branco") sobre o tópico "' + P.top.topico + '"' + (P.top.materia ? ' (' + P.top.materia + ')' : '') + '.',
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
        'Use "ligar_a_selecionada": null quando não houver ideia selecionada ou a fala não a continuar. Se a fala estiver vazia ou incompreensível, devolva {"ideias":[]}.',
        textoNav ? '\nTEXTO CAPTADO:\n' + textoNav : ''
      ].filter(Boolean).join('\n');
  }
  /* texto do navegador sem IA: uma ideia por frase (ou uma só) */
  function ideiasBrutas(texto, dividir) {
    const fr = dividir ? String(texto).split(/(?<=[.!?;])\s+|\s+(?:e depois|depois|além disso|também)\s+/i).map((x) => x.trim()).filter((x) => x.length > 2) : [String(texto).trim()];
    return { ideias: fr.map((t, i) => ({ id: 'n' + i, texto: t.charAt(0).toUpperCase() + t.slice(1), tipo: 'nota' })), ligacoes: [] };
  }
  async function transcrever(blob, ancora, textoNav) {
    const anc = ancora && noPorId(ancora);
    const dividir = CFG.dividir !== false;
    const idAnc = anc ? anc.id : null;
    let falha = '';
    /* 1) Gemini ouvindo o áudio */
    if (blob && blob.size >= 1500 && CFG.chave) {
      ocupado('Transcrevendo a sua fala…');
      try {
        const b64 = await paraBase64(await paraWav(blob));
        const r = await gemini([{ text: promptFala(anc, dividir, '') }, { inline_data: { mime_type: 'audio/wav', data: b64 } }], { tempo: 120000, temp: 0.1 });
        ocupado(null);
        if (r && Array.isArray(r.ideias) && r.ideias.length) { inserirIdeias(r, idAnc); return; }
        falha = 'o Gemini não entendeu o áudio';
      } catch (e) { console.warn('[Painel] transcrição por áudio', e); falha = e.message || String(e); ocupado(null); }
    }
    if (!textoNav) { aviso('Não consegui transcrever' + (falha ? ': ' + falha : '') + (Reconhecedor() ? '' : '. Este navegador também não tem reconhecimento de voz próprio; use o Chrome ou o Edge.'), true); return; }
    /* 2) IA arrumando o texto que o navegador captou */
    if (usaClaude() || CFG.chave) {
      ocupado('Organizando a sua fala em ideias…');
      try {
        const r = await ia([{ text: promptFala(anc, dividir, textoNav) }], { tempo: 90000, temp: 0.1 });
        ocupado(null);
        if (r && Array.isArray(r.ideias) && r.ideias.length) { inserirIdeias(r, idAnc); if (falha) aviso('Usei a transcrição do navegador (' + falha + ').'); return; }
      } catch (e) { console.warn('[Painel] organizar fala', e); falha = falha || (e.message || String(e)); ocupado(null); }
    }
    /* 3) o texto como veio */
    inserirIdeias(ideiasBrutas(textoNav, dividir), idAnc);
    if (falha) aviso('A IA falhou (' + falha + '); coloquei o texto do navegador como está. Revise as ideias.', true);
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
    P.nos.forEach((n) => t.push(ids[n.id] + ' · ' + (roteiro().length ? 'bloco ' + (n.bloco || blocoDeX(n.x) || '-') + ' · ' : '') + (NOME_TIPO[n.tipo] || n.tipo) + ' · ' + n.texto.replace(/\s+/g, ' ')));
    t.push('', 'LIGAÇÕES (id: origem —[rótulo]→ destino):');
    if (!P.ligs.length) t.push('(nenhuma)');
    P.ligs.forEach((l) => { if (ids[l.de] && ids[l.para]) t.push(lids[l.id] + ': ' + ids[l.de] + ' —[' + (l.rotulo || 'sem rótulo') + ']→ ' + ids[l.para]); });
    return { texto: t.join('\n'), ids, lids };
  }
  /* ==================================================================
   * ROTEIRO EM DEGRAUS (08/12/2026)
   * Um roteiro por tópico (tabela painel_roteiros). Visível: título e
   * pergunta-gatilho de cada bloco. Escondido até a correção: os pontos
   * essenciais (gabarito). Degraus: título (padrão) → gatilho → quantidade.
   * Bloco com 80%+ sem pista em 2 revisões seguidas fica oculto (degrau 0).
   * ================================================================== */
  const LANE = 340;
  const roteiroTodo = () => (P.roteiro && Array.isArray(P.roteiro.blocos) ? P.roteiro.blocos : []);
  /* folha da leitura: só os blocos das páginas lidas naquela parte (se nenhum bater, mostra todos) */
  function faixasEscopo(escopo) { return String(escopo || '').split(/[,;]/).map((s) => s.trim().match(/^(\d+)\s*(?:-|a|até)\s*(\d+)$|^(\d+)$/)).filter(Boolean).map((m) => m[3] ? [Number(m[3]), Number(m[3])] : [Number(m[1]), Number(m[2])]); }
  function roteiro() {
    const bs = roteiroTodo();
    if (!bs.length || !P.painel || P.painel.origem !== 'leitura' || !P.painel.escopo) return bs;
    const fx = faixasEscopo(P.painel.escopo); if (!fx.length) return bs;
    const dentro = (pg) => { const n = Number((String(pg || '').match(/(\d+)/) || [])[1]); return n > 0 && fx.some(([a, b]) => n >= a && n <= b); };
    const f = bs.filter((b) => (b.pontos || []).some((p) => dentro(p.pagina)));
    return f.length ? f : bs;
  }
  function blocoDeX(x) {
    const bs = roteiro(); if (!bs.length) return null;
    const i = Math.max(0, Math.min(bs.length - 1, Math.floor(x / LANE)));
    return bs[i].id;
  }
  function pista(bid) { return Number((P.pistas || {})[bid] || 0); }
  function pistaUsada(bid) { return pista(bid) >= 2 || (P.pistas || {})[bid + ':titulo'] === 1; }
  async function carregarRoteiro() {
    P.roteiro = null; P.histBlocos = {};
    const c = cli(); if (!c || !P.top.id) { desenharRoteiro(); return; }
    try {
      const { data } = await c.from('painel_roteiros').select('*').eq('id_topico', P.top.id).limit(1);
      P.roteiro = (data && data[0]) || null;
    } catch (e) { P.roteiro = null; }
    /* histórico por bloco: nota sem pista de cada correção, da mais antiga para a mais nova */
    try {
      const { data } = await c.from('paineis').select('id,data_painel,correcao').eq('id_topico', P.top.id).eq('status', 'corrigido').eq('excluido', false).order('criado_em', { ascending: true }).limit(30);
      (data || []).forEach((p) => {
        if (P.painel && p.id === P.painel.id) return;
        ((p.correcao && p.correcao.blocos) || []).forEach((b) => { if (b && b.id && b.nota != null) (P.histBlocos[b.id] = P.histBlocos[b.id] || []).push({ nota: Number(b.nota), pista: !!b.pistaUsada }); });
      });
    } catch (e) { /* sem histórico */ }
    if (roteiro().length && !P.nos.length) vistaDasColunas();
    desenharRoteiro(); desenhar(true);
  }
  function vistaDasColunas() {
    const pc = palco(); const n = roteiro().length; if (!pc || !n) return;
    const esq = pc.classList.contains('mat-on') ? 310 : 0;
    const z = Math.min(1, Math.max(0.45, (pc.clientWidth - esq - 60) / (n * LANE)));
    P.vista = { x: esq + 30, y: 120, z }; aplicarVista();
  }
  function dominado(bid) { const h = P.histBlocos && P.histBlocos[bid]; return !!(h && h.length >= 2 && h.at(-1).nota >= 80 && h.at(-2).nota >= 80); }
  function prioridade() {
    let pior = null, menor = 101;
    roteiro().forEach((b) => { const h = P.histBlocos && P.histBlocos[b.id]; if (!h || !h.length || dominado(b.id)) return; const u = h.at(-1); const v = u.pista ? Math.min(u.nota, 79) : u.nota; if (v < 80 && v < menor) { menor = v; pior = b.id; } });
    return pior;
  }
  function desenharRoteiro() {
    const f = $('pxRoteiro'); if (!f) return;
    const bs = roteiro();
    const menuR = $('pxMenuRoteiro'); if (menuR) menuR.textContent = bs.length ? 'Refazer o roteiro do tópico' : 'Gerar o roteiro do tópico';
    if (!P.top || !P.top.id) { f.innerHTML = ''; f.style.display = 'none'; return; }
    f.style.display = P.visaoCorr ? 'none' : '';
    if (!bs.length) {
      f.innerHTML = '<div class="px-rot-vazio"><b style="color:#141414">Sem roteiro ainda.</b> A IA lê a apostila, o bizuário e a matriz e monta os blocos do tópico (só os títulos ficam à vista; as respostas ficam escondidas até a correção).<button type="button" class="px-pb" data-px="gerarroteiro" style="height:32px">Gerar o roteiro</button></div>';
      return;
    }
    const pr = prioridade();
    f.innerHTML = bs.map((b, i) => {
      const n = pista(b.id), oc = dominado(b.id) && !(P.pistas || {})[b.id + ':titulo'];
      const cls = 'px-bl' + (n >= 2 ? ' pista' : '') + (pr === b.id ? ' prio' : '') + (oc ? ' oculto' : '') + (P.blocoAtivo === b.id ? ' ativo' : '');
      const rot = 'Bloco ' + (i + 1) + (oc ? ' · dominado' : n >= 2 ? ' · pista usada' : pr === b.id ? ' · comece por aqui' : '');
      let corpo = '';
      if (oc) corpo = '<h3>Título oculto</h3><span style="font-size:11.5px;color:#6d6656">2 revisões com 80%+ sem pista</span><div class="acts"><button type="button" class="px-pb" data-pista="titulo" data-b="' + esc(b.id) + '">Mostrar título</button></div>';
      else {
        corpo = '<h3>' + esc(b.titulo) + '</h3>';
        if (n >= 2 && b.pergunta) corpo += '<p>' + esc(b.pergunta) + '</p>';
        if (n >= 3 && b.lista && b.quantidade) corpo += '<p><b>' + Number(b.quantidade) + ' itens</b> para lembrar</p>';
        const acts = [];
        if (n < 2 && b.pergunta) acts.push('<button type="button" class="px-pb" data-pista="gatilho" data-b="' + esc(b.id) + '">Gatilho</button>');
        if (n === 2 && b.lista && b.quantidade) acts.push('<button type="button" class="px-pb" data-pista="quantos" data-b="' + esc(b.id) + '">Quantos?</button>');
        if (acts.length) corpo += '<div class="acts">' + acts.join('') + '</div>';
      }
      return '<div class="' + cls + '" role="button" tabindex="0" data-bloco="' + esc(b.id) + '" data-i="' + i + '"><span class="eb">' + esc(rot) + '</span>' + corpo + '</div>';
    }).join('');
    atualizarFases();
  }
  function usarPista(bid, tipo) {
    if (P.corr) { aviso('O painel já foi corrigido: as pistas não mudam mais nada.'); }
    P.pistas = P.pistas || {};
    if (tipo === 'titulo') P.pistas[bid + ':titulo'] = 1;
    else if (tipo === 'gatilho') P.pistas[bid] = Math.max(2, pista(bid));
    else if (tipo === 'quantos') P.pistas[bid] = Math.max(3, pista(bid));
    iniciarTimer(); desenharRoteiro(); desenhar(true); agendarSalvar();
  }
  function focarBloco(i) {
    const bs = roteiro(); const b = bs[i]; if (!b) return;
    P.blocoAtivo = b.id;
    const pc = palco();
    const esq = pc && pc.classList.contains('mat-on') ? 310 : 0;
    P.vista.x = esq + 30 - i * LANE * P.vista.z; if (P.vista.y > 140 || P.vista.y < -400) P.vista.y = 120;
    aplicarVista(); desenharRoteiro();
    if (pc) pc.focus && pc.focus();
  }
  function desenharLanes() {
    const m = $('pxMundo'); if (!m) return;
    m.querySelectorAll('.px-lane').forEach((el) => el.remove());
    const bs = roteiro(); if (!bs.length) return;
    const pr = prioridade();
    bs.forEach((b, i) => {
      const oc = dominado(b.id) && !(P.pistas || {})[b.id + ':titulo'];
      const el = document.createElement('div'); el.className = 'px-lane' + (pr === b.id ? ' prio' : '');
      el.style.left = (i * LANE) + 'px';
      el.innerHTML = '<b>' + esc((i + 1) + ' · ' + (oc ? 'bloco oculto' : b.titulo)) + '</b>';
      m.insertBefore(el, m.firstChild);
    });
  }
  function atualizarFases() {
    const f = $('pxFases'); if (!f) return;
    const usou = Object.keys(P.pistas || {}).length > 0;
    const fase = P.corr ? 3 : usou ? 2 : 1;
    f.querySelectorAll('.f').forEach((el) => { const n = Number(el.dataset.f); el.classList.toggle('on', n === fase); el.classList.toggle('ok', n < fase); });
  }
  /* --- geração do roteiro pela IA, com filtro de vazamento --- */
  const PALAVRAS_VAZIAS = new Set('de da do das dos e a o as os no na nos nas em por para com ao aos um uma que se ou sua seu suas seus como mais sobre entre quais qual quem quando onde ser sao foi tem ter pelo pela pelos pelas este esta isso esse essa'.split(' '));
  function vazamentos(b, nomeTopico) {
    const tituloTopico = new Set(norm(nomeTopico).split(' '));
    const texto = ' ' + norm((b.titulo || '') + ' ' + (b.pergunta || '')) + ' ';
    const achados = [];
    (b.termos || []).forEach((t) => {
      const n = norm(t); if (!n || n.length < 4) return;
      const palavras = n.split(' ').filter((w) => !PALAVRAS_VAZIAS.has(w) && !tituloTopico.has(w));
      if (!palavras.length) return;
      if (texto.includes(' ' + n + ' ') || (palavras.length === 1 && palavras[0].length >= 5 && texto.includes(' ' + palavras[0] + ' '))) achados.push(t);
    });
    return achados;
  }
  async function gerarRoteiro() {
    if (P.ocupado) return;
    if (!P.top.id) { aviso('Abra o painel a partir de um tópico.', true); return; }
    if (!(await exigirChave())) return;
    if (roteiro().length && !confirm('Refazer o roteiro? Os blocos novos podem ter outros títulos e o histórico por bloco recomeça.')) return;
    if (P.fontes == null) await atualizarFontes();
    const escolhidos = fontesEscolhidas().filter((x) => x.tipo !== 'tec' || !(P.fontes || []).some((y) => y.tipo === 'matriz'));
    if (!escolhidos.length) { abrirMateriais(true); aviso('Marque os materiais do tópico (apostila, bizuário, matriz) na lista ao lado.', true); return; }
    let textos;
    try { textos = await prepararTextos(escolhidos, (t, f) => ocupado(esc(t) + '<br><small style="color:#9aa3b2">Preparando os materiais · ' + Math.round(f * 100) + '%</small>')); }
    catch (e) { ocupado(null); aviso(e.message || String(e), true); return; }
    P.textos = textos;
    ocupado('Montando o roteiro do tópico com o ' + nomeIA() + '…');
    try {
      const fontes = montarFontes(textos, limFontes(1200000));
      const instr = [
        'Você vai montar o ROTEIRO de uma revisão de memória ("folha em branco") de um aluno de concurso para Delegado, sobre o tópico "' + P.top.topico + '"' + (P.top.materia ? ' (' + P.top.materia + ')' : '') + '.',
        'Divida o tópico em 4 a 8 BLOCOS, na ordem e com a estrutura da própria apostila. Cada bloco reúne os pontos essenciais (os do bizuário e os mais cobrados na matriz de questões).',
        'Para CADA bloco devolva:',
        '- titulo: o NOME DO ASSUNTO do bloco, até 6 palavras (ex.: "Concepções de Constituição", "Formas de extinção"). Nunca a resposta.',
        '- pergunta: UMA pergunta aberta e curta que serve de gatilho para lembrar, SEM conter nenhum termo da resposta, sem nomes de autores, leis, prazos ou números da resposta, sem ecoar títulos de obras ou expressões famosas ligadas à resposta, sem alternativas, sem sim/não.',
        '- lista: true se o bloco é uma lista fechada (espécies, formas, requisitos, hipóteses); false se é conceitual.',
        '- quantidade: quantos itens a lista tem (só se lista=true; senão null).',
        '- termos: as palavras que SÃO a resposta (nomes técnicos, autores, números de lei, prazos). Nunca o nome do assunto do bloco.',
        '- pontos: os pontos essenciais do bloco, cada um curto (como uma ideia de painel), com pagina (ex.: "Apostila p. 23") e importancia (alta/media/baixa, pela matriz).',
        'Responda SOMENTE com JSON: {"blocos":[{"titulo":"","pergunta":"","lista":false,"quantidade":null,"termos":[""],"pontos":[{"texto":"","pagina":"","importancia":"alta"}]}]}'
      ].join('\n');
      const lim0 = limFontes(1200000);
      let r = await comCota((lim) => ia([{ text: instr }, { text: 'FONTES:\n\n' + (lim === lim0 ? fontes : montarFontes(textos, lim)) }], { tempo: 300000, temp: 0.2 }), lim0);
      let blocos = (r.blocos || []).filter((b) => b && b.titulo).slice(0, 8).map((b, i) => ({ id: 'b' + (i + 1), titulo: String(b.titulo).trim(), pergunta: String(b.pergunta || '').trim(), lista: !!b.lista, quantidade: b.lista && Number(b.quantidade) > 0 ? Number(b.quantidade) : null, termos: (b.termos || []).map(String), pontos: (b.pontos || []).filter((x) => x && x.texto).map((x) => ({ texto: String(x.texto), pagina: String(x.pagina || ''), importancia: x.importancia || 'media' })) }));
      if (!blocos.length) throw new Error('A IA não devolveu blocos.');
      /* filtro de vazamento: refaz o que entrega a resposta; se insistir, troca por pergunta neutra */
      const ruins = blocos.filter((b) => vazamentos(b, P.top.topico).length);
      if (ruins.length) {
        ocupado('Conferindo se nenhum título ou pergunta entrega a resposta…');
        try {
          const r2 = await ia([{ text: 'Reescreva o titulo e a pergunta destes blocos de um roteiro de revisão de memória para que NÃO contenham nenhum dos termos proibidos nem ecos deles (sinônimos óbvios, títulos de obras, expressões famosas). A pergunta continua aberta e curta. Responda SOMENTE com JSON {"blocos":[{"id":"","titulo":"","pergunta":""}]}.\n\n' + JSON.stringify(ruins.map((b) => ({ id: b.id, titulo: b.titulo, pergunta: b.pergunta, termos_proibidos: vazamentos(b, P.top.topico) }))) }], { tempo: 120000, temp: 0.3 });
          (r2.blocos || []).forEach((n) => { const b = blocos.find((x) => x.id === n.id); if (b && n.titulo) { b.titulo = String(n.titulo); b.pergunta = String(n.pergunta || ''); } });
        } catch (e) { /* segue para a troca neutra */ }
        blocos.forEach((b, i) => {
          const v = vazamentos(b, P.top.topico); if (!v.length) return;
          const soTitulo = vazamentos({ titulo: b.titulo, termos: b.termos }, P.top.topico).length;
          if (soTitulo) b.titulo = 'Bloco ' + (i + 1);
          b.pergunta = 'O que você lembra sobre esta parte do tópico? Desenvolva com conceitos, exemplos e exceções.';
        });
      }
      const c = cli(); await uid();
      const linha = { user_id: UID, id_topico: P.top.id, blocos, fontes: textos.map((x) => x.nome), modelo: CFG.modelo, atualizado_em: new Date().toISOString() };
      const res = await c.from('painel_roteiros').upsert(linha, { onConflict: 'user_id,id_topico' }).select('*').single();
      if (res.error) throw res.error;
      P.roteiro = res.data || linha; P.histBlocos = {};
      /* ideias já escritas entram no bloco da coluna em que estão */
      P.nos.forEach((n) => { n.bloco = blocoDeX(n.x); });
      if (!P.nos.length) vistaDasColunas();
      desenharRoteiro(); desenhar(true); agendarSalvar();
      aviso('Roteiro pronto: ' + blocos.length + ' blocos. Escreva o que lembrar embaixo de cada título.');
    } catch (e) {
      console.warn('[Painel] roteiro', e);
      aviso('Não consegui montar o roteiro: ' + (e.message || e), true);
    } finally { ocupado(null); }
  }
  /* Palavras que guiam a escolha dos trechos: tópico, roteiro (títulos e pontos) e o que o aluno escreveu. */
  const VAZIAS = new Set('para pela pelo pelos pelas como mais quando onde qual quais sobre entre esta este isso essa esse aquele aquela pode podem deve devem sera sendo seja sao tem ter nao sim tambem apenas ainda muito outra outro outros outras cada todo toda todos todas desde ate apos antes sem com por que dos das nos nas aos uma umas uns pois caso art artigo paragrafo inciso lei'.split(' '));
  function chavesDoContexto() {
    const rt = (typeof roteiro === 'function' ? roteiro() : []) || [];
    const txt = [P.top && P.top.topico, P.top && P.top.materia].concat((P.nos || []).map((n) => n.texto))
      .concat(rt.map((b) => b.titulo)).concat([].concat.apply([], rt.map((b) => (b.pontos || []).map((x) => x.texto)))).join(' ');
    const m = {};
    norm(txt).split(' ').forEach((w) => { if (w.length >= 4 && !VAZIAS.has(w)) m[w] = (m[w] || 0) + 1; });
    return m;
  }
  /* Enxuga um texto longo até "orc" caracteres: divide por página ([p. N]) ou em pedaços de ~3 mil,
   * pontua cada pedaço pelas palavras-chave e mantém os melhores NA ORDEM ORIGINAL (com as páginas). */
  function enxugar(tx, orc, chaves) {
    if (tx.length <= orc) return tx;
    if (orc < 400) return '';
    let peds = tx.split(/(?=\[p\. \d+\])/);
    if (peds.length < 4) { peds = []; for (let i = 0; i < tx.length; i += 3000) peds.push(tx.slice(i, i + 3000)); }
    const ks = Object.keys(chaves);
    const nota = peds.map((p, i) => {
      const n = ' ' + norm(p) + ' ';
      let pts = 0; ks.forEach((k) => { if (n.indexOf(' ' + k) >= 0) pts += 1 + Math.min(3, chaves[k] - 1) * 0.5; });
      return { i, pts: pts / Math.sqrt(Math.max(400, p.length) / 400) + (i === 0 ? 0.5 : 0) };
    }).sort((a, b) => b.pts - a.pts);
    const fica = []; let usado = 0;
    for (const x of nota) { const l = peds[x.i].length; if (usado + l > orc) continue; fica.push(x.i); usado += l; }
    fica.sort((a, b) => a - b);
    return fica.map((i, k) => (k && fica[k - 1] !== i - 1 ? '[…]\n' : '') + peds[i]).join('') + '\n[…trechos escolhidos pelo tema; o resto da fonte ficou de fora por tamanho]';
  }
  function montarFontes(textos, LIM) {
    const blocos = textos.map((x) => ({ x, tx: x.tipo === 'apostila' || x.tipo === 'original' ? recortar(x.texto, P.painel.escopo) : x.texto }))
      .sort((a, b) => ORDEM_FONTES.indexOf(a.x.tipo) - ORDEM_FONTES.indexOf(b.x.tipo));
    const total = blocos.reduce((n, b) => n + b.tx.length, 0);
    if (total > LIM) {
      // divisão justa: as fontes menores (bizuário, matriz) entram inteiras; o que sobra é repartido entre as grandes
      const chaves = chavesDoContexto();
      let resta = LIM;
      blocos.slice().sort((a, b) => a.tx.length - b.tx.length).forEach((b, k, arr) => {
        const cota = Math.floor(resta / (arr.length - k));
        if (b.tx.length > cota) b.tx = enxugar(b.tx, cota, chaves);
        resta -= b.tx.length;
      });
    }
    return blocos.map((b) => '=== FONTE: ' + (ROT_FONTE[b.x.tipo] || 'Material') + ' — ' + b.x.nome + ' ===\n' + b.tx)
      .filter((t) => t.length > 60).join('\n\n');
  }

  /* ==================================================================
   * CORREÇÃO (08/12/2026): quatro faixas por bloco, trecho que justifica,
   * Contestar, Atenção à prova com as questões do TEC e chat com o Gemini.
   * ================================================================== */
  async function corrigir(textos) {
    pararTimer();
    P.textos = textos;
    const pt = painelComoTexto();
    const fontes = montarFontes(textos, limFontes(1600000));
    const bs = roteiro();
    const rot = bs.length
      ? 'ROTEIRO DO TÓPICO (blocos fixos, use estes ids e estes pontos como espelho):\n' + bs.map((b) => b.id + ' · ' + b.titulo + (pistaUsada(b.id) ? ' [o aluno usou pista neste bloco]' : '') + '\n' + (b.pontos || []).map((p) => '   - ' + p.texto + (p.pagina ? ' (' + p.pagina + ')' : '')).join('\n')).join('\n')
      : 'NÃO HÁ ROTEIRO: crie você os blocos (4 a 8, ids b1, b2…, na ordem da apostila, cada um com "titulo") e os pontos essenciais de cada um.';
    const instr = [
      'Você é um examinador rigoroso e didático de concurso para Delegado de Polícia. O aluno fez uma revisão de memória ("folha em branco") em forma de PAINEL de ideias ligadas, sem consultar nada, sobre o tópico "' + P.top.topico + '"' + (P.top.materia ? ' (' + P.top.materia + ')' : '') + '.',
      P.painel.escopo ? 'O recorte estudado foi: páginas ' + P.painel.escopo + ' da apostila. Só cobre o que está nesse recorte.' : 'O recorte é o tópico inteiro.',
      'Corrija usando SOMENTE as FONTES abaixo (apostila, bizuário, lei, matriz de questões). Diferença de palavras ou abreviação NÃO é erro se o sentido estiver certo. Seja justo: o aluno escreve de memória, em poucas palavras.',
      '',
      'O QUE DEVOLVER:',
      '1) ideias: para CADA ideia do painel (N…): status "certo", "parcial", "errado" ou "fora" (as fontes não tratam do assunto), comentario curto, correto (forma certa, curta, quando não está certo), fonte (ex.: "Apostila p. 12") e questoes (até 3 da matriz/caderno TEC que cobram aquela ideia).',
      '2) ligacoes: para CADA ligação (L…): status "certo", "parcial" ou "errado" (a relação faz sentido? o exemplo ilustra mesmo aquele conceito? é mesmo consequência/requisito/exceção daquilo?), comentario e correto.',
      '3) blocos: para CADA bloco, CADA ponto essencial com: ponto (texto curto), situacao — "lembrou" (o painel traz a ideia com o nome certo), "sem_nome" (o aluno descreveu a ideia mas não usou o nome técnico; diga o nome em "termo"), "errou" (o painel traz a ideia errada; diga em "correto" a forma certa) ou "esqueceu" (não aparece no painel) —, trecho (COPIE LITERALMENTE as palavras do painel que comprovam lembrou/sem_nome/errou; vazio se esqueceu), ideia (id N… de onde veio o trecho, ou da ideia mais próxima se esqueceu; null se nenhuma), fonte (página), importancia (alta/media/baixa, pela matriz) e questoes (até 2).',
      '4) atencao: até 10 linhas de "Atenção à prova" tiradas das questões da MATRIZ ou do CADERNO TEC que cobram o que o aluno ERROU, ESQUECEU ou escreveu SEM O NOME. Cada linha: gabarito ("CERTO" ou "ERRADO"), afirmacao (curta, no estilo da banca, escrita por você — nunca a proposição literal), trecho_errado (o pedaço EXATO da afirmacao que a torna errada; vazio se CERTO), certo (a forma correta, curta), termo_certo (o termo-chave certo), codigo (só números do código do TEC), banca, ano, bloco (id). Cerca de 4 ERRADO para 1 CERTO. Use SOMENTE códigos que aparecem nas fontes; nunca invente.',
      '5) analise: sabe, nao_sabe, melhorar (2 a 4 orientações práticas), proximo_passo (uma frase). Linguagem simples e direta.',
      'Em "questoes": codigo (só números), banca, ano, gabarito, cobra (frase curta e própria sobre o que a questão cobra). Só códigos que aparecem nas fontes.',
      '',
      'Responda SOMENTE com JSON:',
      '{"ideias":[{"id":"N1","status":"certo","comentario":"","correto":"","fonte":"","questoes":[]}],"ligacoes":[{"id":"L1","status":"certo","comentario":"","correto":""}],"blocos":[{"id":"b1","titulo":"","pontos":[{"ponto":"","situacao":"lembrou","trecho":"","termo":"","correto":"","ideia":"N1","fonte":"","importancia":"alta","questoes":[]}]}],"atencao":[{"gabarito":"ERRADO","afirmacao":"","trecho_errado":"","certo":"","termo_certo":"","codigo":"","banca":"","ano":"","bloco":"b1"}],"analise":{"sabe":[""],"nao_sabe":[""],"melhorar":[""],"proximo_passo":""}}'
    ].join('\n');
    const inicio = Date.now();
    const relogio = setInterval(() => ocupado('Corrigindo com o ' + nomeIA() + '… ' + Math.round((Date.now() - inicio) / 1000) + ' s<br><small style="color:#9aa3b2">Comparando o seu painel com ' + textos.length + ' materiais' + (bs.length ? ', bloco por bloco' : '') + '.</small>'), 1000);
    ocupado('Corrigindo com o ' + nomeIA() + '…');
    try {
      let fontesUsadas = fontes;
      const lim0 = limFontes(1600000);
      const r = await comCota((lim) => { fontesUsadas = lim === lim0 ? fontes : montarFontes(textos, lim); return ia([{ text: instr }, { text: 'FONTES:\n\n' + fontesUsadas }, { text: rot }, { text: 'PAINEL DO ALUNO:\n' + pt.texto }], { tempo: 300000, temp: 0.2 }); }, lim0);
      const volta = {}; Object.keys(pt.ids).forEach((k) => { volta[pt.ids[k]] = k; });
      const voltaL = {}; Object.keys(pt.lids).forEach((k) => { voltaL[pt.lids[k]] = k; });
      const okSt = (s, lista, pad) => (lista.indexOf(s) >= 0 ? s : pad);
      const tudo = fontes + '\n' + fontesUsadas + '\n' + textos.map((x) => x.texto).join('\n');
      const qs = (arr, max) => {
        const vistos = {};
        return (Array.isArray(arr) ? arr : []).map((q) => Object.assign({}, q, { codigo: String((q && q.codigo) || '').replace(/\D/g, '') }))
          .filter((q) => q.codigo.length >= 5 && !vistos[q.codigo] && (vistos[q.codigo] = 1) && tudo.indexOf(q.codigo) >= 0)
          .slice(0, max || 3).map((q) => ({ codigo: q.codigo, banca: String(q.banca || ''), ano: String(q.ano || ''), gabarito: String(q.gabarito || ''), cobra: String(q.cobra || '') }));
      };
      const textoPainel = norm(P.nos.map((n) => n.texto).join(' '));
      const blocos = (r.blocos || []).filter((b) => b && b.id).map((b) => {
        const rb = bs.find((x) => x.id === b.id);
        const usou = rb ? pistaUsada(rb.id) : false;
        const pontos = (b.pontos || []).filter((p) => p && p.ponto).map((p) => {
          let sit = okSt(p.situacao, ['lembrou', 'sem_nome', 'errou', 'esqueceu'], 'esqueceu');
          const trecho = String(p.trecho || '').trim();
          const achou = !trecho || textoPainel.includes(norm(trecho).slice(0, 60));
          return { ponto: String(p.ponto), situacao: sit, faixa: sit === 'lembrou' ? (usou ? 'com_pista' : 'sem_pista') : sit, trecho, trechoConfere: achou, termo: String(p.termo || ''), correto: String(p.correto || ''), ideia: p.ideia && volta[p.ideia] ? volta[p.ideia] : null, fonte: String(p.fonte || ''), importancia: p.importancia || 'media', questoes: qs(p.questoes, 2) };
        });
        const sem = pontos.filter((p) => p.faixa === 'sem_pista').length;
        return { id: b.id, titulo: rb ? rb.titulo : String(b.titulo || b.id), pistaUsada: usou, pontos, nota: pontos.length ? Math.round((sem / pontos.length) * 100) : null };
      });
      const atencao = (r.atencao || []).filter((a) => a && a.afirmacao).slice(0, 10).map((a) => {
        const cod = String(a.codigo || '').replace(/\D/g, '');
        const valido = cod.length >= 5 && tudo.indexOf(cod) >= 0;
        return { gabarito: /certo/i.test(a.gabarito) && !/errado/i.test(a.gabarito) ? 'CERTO' : 'ERRADO', afirmacao: String(a.afirmacao), trecho_errado: String(a.trecho_errado || ''), certo: String(a.certo || ''), termo_certo: String(a.termo_certo || ''), codigo: valido ? cod : '', banca: valido ? String(a.banca || '') : '', ano: valido ? String(a.ano || '') : '', bloco: String(a.bloco || '') };
      });
      /* pontos esquecidos viram as "fantasmas" vermelhas perto da ideia relacionada */
      const omissoes = [];
      blocos.forEach((b) => b.pontos.forEach((p) => { if (p.situacao === 'esqueceu') omissoes.push({ _id: 'o' + omissoes.length, texto: p.ponto, detalhe: '', importancia: p.importancia, incidencia: '', fonte: p.fonte, perto_de: p.ideia, questoes: p.questoes, bloco: b.id }); }));
      const corr = {
        em: new Date().toISOString(), modelo: CFG.modelo, fontes: textos.map((x) => x.nome), escopo: P.painel.escopo || '', versao: 2,
        ideias: (r.ideias || []).filter((x) => volta[x.id]).map((x) => ({ id: volta[x.id], status: okSt(x.status, ['certo', 'parcial', 'errado', 'fora'], 'parcial'), comentario: x.comentario || '', correto: x.correto || '', fonte: x.fonte || '', questoes: qs(x.questoes) })),
        ligacoes: (r.ligacoes || []).filter((x) => voltaL[x.id]).map((x) => ({ id: voltaL[x.id], status: okSt(x.status, ['certo', 'parcial', 'errado'], 'parcial'), comentario: x.comentario || '', correto: x.correto || '' })),
        blocos, atencao, omissoes, pistas: Object.assign({}, P.pistas || {}),
        pontos_lembrados: 0, analise: r.analise || {}
      };
      P.corr = corr; P.mostrar = true;
      $('pxMostrar').textContent = 'Esconder a correção';
      $('pxBtnAnalise').hidden = false;
      abrirMateriais(false);
      desenhar(true);
      desenharAnalise(true);
      await salvarAgora();
      atualizarTimer(); atualizarFases();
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
  function contestar(bi, pi, faixa) {
    const b = P.corr && P.corr.blocos && P.corr.blocos[bi]; const p = b && b.pontos[pi]; if (!p) return;
    p.faixa = faixa; p.situacao = faixa === 'sem_pista' || faixa === 'com_pista' ? 'lembrou' : faixa; p.ajustadoPorVoce = true;
    const sem = b.pontos.filter((x) => x.faixa === 'sem_pista').length; b.nota = b.pontos.length ? Math.round((sem / b.pontos.length) * 100) : null;
    const o = (P.corr.omissoes || []).find((x) => x.bloco === b.id && x.texto === p.ponto);
    if (o) o.descartada = faixa !== 'esqueceu';
    else if (faixa === 'esqueceu') P.corr.omissoes.push({ _id: 'o' + P.corr.omissoes.length, texto: p.ponto, importancia: p.importancia, fonte: p.fonte, perto_de: p.ideia, questoes: p.questoes, bloco: b.id });
    fecharPop(); desenhar(true); desenharAnalise(false); agendarSalvar();
  }
  function metricas() {
    const c = P.corr || {}; const id = c.ideias || [];
    const cert = id.filter((x) => x.status === 'certo').length, par = id.filter((x) => x.status === 'parcial').length, err = id.filter((x) => x.status === 'errado').length;
    const julgadas = cert + par + err;
    const precisao = julgadas ? Math.round(((cert + par * 0.5) / julgadas) * 100) : 0;
    if (Array.isArray(c.blocos) && c.blocos.length) {
      const pts = c.blocos.reduce((a, b) => a.concat(b.pontos || []), []);
      const conta = (f) => pts.filter((p) => p.faixa === f).length;
      const sem = conta('sem_pista');
      return { precisao, cobertura: pts.length ? Math.round((sem / pts.length) * 100) : 0, sem, com: conta('com_pista'), semNome: conta('sem_nome'), falhas: conta('esqueceu') + conta('errou'), total: pts.length, cert, par, err, omi: conta('esqueceu') };
    }
    /* correção antiga (antes dos blocos) */
    const omi = (c.omissoes || []).filter((o) => !o.descartada).length;
    const desc = (c.omissoes || []).filter((o) => o.descartada).length;
    const lembr = Number(c.pontos_lembrados || 0) + desc;
    const cobertura = lembr + omi ? Math.round((lembr / (lembr + omi)) * 100) : 0;
    return { precisao, cobertura, sem: lembr, com: 0, semNome: 0, falhas: omi + err, total: lembr + omi, cert, par, err, omi };
  }
  function linkCod(q) { return q && q.codigo ? '<a href="' + linkQ(q.codigo) + '" target="_blank" rel="noopener">Q' + esc(q.codigo) + '</a>' : ''; }
  const ROT_FX = { sem_pista: 'SEM PISTA', com_pista: 'COM PISTA', sem_nome: 'SEM O NOME', errou: 'ERROU', esqueceu: 'ESQUECEU' };
  function sublinhar(afirmacao, trecho) {
    const a = String(afirmacao || ''); const t = String(trecho || '').trim();
    const i = t ? a.toLowerCase().indexOf(t.toLowerCase()) : -1;
    if (i < 0) return esc(a);
    return esc(a.slice(0, i)) + '<u>' + esc(a.slice(i, i + t.length)) + '</u>' + esc(a.slice(i + t.length));
  }
  function certoComTermo(certo, termo) {
    const c = String(certo || ''); const t = String(termo || '').trim();
    const i = t ? c.toLowerCase().indexOf(t.toLowerCase()) : -1;
    if (i < 0) return esc(c) + (t ? ' <b style="color:#2450BF">' + esc(t.toUpperCase()) + '</b>' : '');
    return esc(c.slice(0, i)) + '<b style="color:#2450BF">' + esc(c.slice(i, i + t.length).toUpperCase()) + '</b>' + esc(c.slice(i + t.length));
  }
  function desenharAnalise(abrir) { desenharCorrecao(abrir); }
  function desenharCorrecao(abrir) {
    const box = $('pxCorr'); if (!box || !P.corr) return;
    const m = metricas(); const c = P.corr; const a = c.analise || {};
    const cor = (v) => (v >= 80 ? '#7FD6A4' : '#FF5C63');
    let esq = '';
    if (Array.isArray(c.blocos) && c.blocos.length) {
      esq = c.blocos.map((b, bi) => {
        const ruim = b.nota != null && b.nota < 80;
        return '<div class="px-bk' + (ruim ? ' ruim' : '') + '"><div class="px-bk-cab"><b>' + esc((bi + 1) + ' · ' + b.titulo) + (b.pistaUsada ? ' <small style="color:#2450BF;font-weight:600">· usou pista</small>' : '') + '</b><b style="color:' + (b.nota == null ? '#777' : b.nota >= 80 ? '#1F7A4A' : '#C81E1E') + '">' + (b.nota == null ? '—' : b.nota + '%') + '</b></div>' +
          (b.pontos || []).map((p, pi) => '<div class="px-pt"><span class="px-fx fx-' + p.faixa + '">' + ROT_FX[p.faixa] + '</span><div style="min-width:0"><div>' + esc(p.ponto) +
            (p.faixa === 'sem_nome' && p.termo ? ' — o nome técnico é <b>' + esc(p.termo.toUpperCase()) + '</b>' : '') + (p.faixa === 'errou' && p.correto ? '<br><span style="color:#C81E1E"><b>O certo é:</b> ' + esc(p.correto) + '</span>' : '') + '</div>' +
            '<div class="px-tr' + (p.trecho && !p.trechoConfere ? ' nao' : '') + '">' + (p.trecho ? 'Seu trecho: "' + esc(p.trecho) + '"' + (p.trechoConfere ? '' : ' (não encontrei esse trecho no painel)') : esc(p.fonte || 'não apareceu no painel')) + (p.trecho && p.fonte ? ' · ' + esc(p.fonte) : '') +
            ' · <button type="button" class="px-ln" data-contestar="' + bi + '|' + pi + '">Contestar</button>' +
            ((p.questoes || []).length ? ' · ' + p.questoes.map(linkCod).join(' ') : '') + '</div></div></div>').join('') + '</div>';
      }).join('');
    } else {
      /* correção antiga: errou/esqueceu como lista */
      const err = (c.ideias || []).filter((x) => x.status === 'errado' || x.status === 'parcial').map((x) => { const n = noPorId(x.id); return n ? '<div class="px-pt"><span class="px-fx fx-errou">ERROU</span><div>' + esc(n.texto) + (x.correto ? '<br><span style="color:#C81E1E"><b>O certo é:</b> ' + esc(x.correto) + '</span>' : '') + '</div></div>' : ''; }).join('');
      const omi = (c.omissoes || []).filter((o) => !o.descartada).map((o) => '<div class="px-pt"><span class="px-fx fx-esqueceu">ESQUECEU</span><div>' + esc(o.texto) + ' <span class="px-tr">' + esc(o.fonte || '') + '</span></div></div>').join('');
      esq = '<div class="px-bk">' + (err + omi || '<span>Nada a corrigir.</span>') + '</div>';
    }
    const atp = (c.atencao || []).length
      ? '<div class="px-atp"><table><thead><tr><th>Gabarito</th><th>Afirmação</th><th>O certo é:</th><th>Banca e questão</th></tr></thead><tbody>' + c.atencao.map((t) => '<tr><td style="font-weight:800;font-size:11px;color:' + (t.gabarito === 'CERTO' ? '#2450BF' : '#C81E1E') + '">' + t.gabarito + '</td><td>' + sublinhar(t.afirmacao, t.trecho_errado) + '</td><td>' + (t.gabarito === 'CERTO' ? 'Por quê: ' + esc(t.certo) : certoComTermo(t.certo, t.termo_certo)) + '</td><td style="white-space:nowrap">' + (t.codigo ? esc([t.banca, t.ano].filter(Boolean).join(' ')) + ' ' + linkCod(t) : '<span style="color:#888">sem questão</span>') + '</td></tr>').join('') + '</tbody></table></div>'
      : '<div class="px-bk"><span style="font-size:13px;color:#5f5e5a">Sem questões ligadas. Inclua a Matriz de questões ou o Caderno TEC nos materiais e corrija de novo.</span></div>';
    const li = (arr) => (Array.isArray(arr) && arr.filter(Boolean).length ? '<ul style="margin:4px 0 0;padding-left:18px">' + arr.filter(Boolean).map((x) => '<li style="margin:3px 0;font-size:13px">' + esc(x) + '</li>').join('') + '</ul>' : '');
    const chatAberto = !(P.chatFechado);
    box.innerHTML = '<div class="px-corr-main">' +
      '<div class="px-kps"><div class="px-kp"><span>Lembrou sem pista</span><b style="color:' + cor(m.cobertura) + '">' + m.cobertura + '%</b></div><div class="px-kp"><span>Com pista</span><b style="color:#7FA6FF">' + m.com + '</b></div><div class="px-kp"><span>Ideia sem o nome</span><b style="color:#F7C948">' + m.semNome + '</b></div><div class="px-kp"><span>Esqueceu ou errou</span><b style="color:#FF5C63">' + m.falhas + '</b></div><div class="px-kp"><span>Acertou no que pôs</span><b style="color:' + cor(m.precisao) + '">' + m.precisao + '%</b></div></div>' +
      '<div class="px-cg"><section aria-label="Correção por bloco"><div class="px-sec-t"><span>Por bloco · ordem da apostila</span><span>nota = lembrado sem pista</span></div>' + esq +
      ((a.melhorar && a.melhorar.length) || a.proximo_passo ? '<div class="px-bk"><b style="font-size:13.5px">Como melhorar</b>' + li(a.melhorar) + (a.proximo_passo ? '<div style="font-size:13px;margin-top:4px"><b>Próximo passo:</b> ' + esc(a.proximo_passo) + '</div>' : '') + '</div>' : '') + '</section>' +
      '<section aria-label="Atenção à prova"><div class="px-sec-t"><span>Atenção à prova · do que você escreveu e do que faltou</span><span>o código abre a questão no TEC</span></div>' + atp +
      '<div class="px-acoes" style="margin-top:12px"><div class="esp"><div style="font-weight:700;font-size:13.5px">Próximo: bateria no TEC</div><div style="font-size:12px;color:#A3AABB">priorize as questões dos blocos com pista ou esquecimento</div></div>' +
      (P.linkTec ? '<a class="pri" href="' + esc(P.linkTec) + '" target="_blank" rel="noopener">Abrir o caderno</a>' : (P.top && P.top.id ? '<span class="px-lk"><input id="pxLinkIn" type="url" placeholder="＋ link do caderno no TEC" aria-label="Link do caderno no TEC"><button type="button" data-px="salvarlink">Salvar</button></span>' : '')) +
      '<button type="button" data-px="vernopainel">Ver no painel</button>' + (chatAberto ? '' : '<button type="button" data-px="abrirchat">Conversar com o ' + nomeIA() + '</button>') + '</div></section></div></div>' +
      '<aside class="px-chat' + (chatAberto ? '' : ' fechado') + '" aria-label="Conversa com a IA"><div class="px-chat-cab"><div><b>Conversar sobre a correção</b><div style="font-size:11.5px;color:#5f5e5a">o ' + nomeIA() + ' já conhece o seu painel, a correção e os materiais</div></div><button type="button" class="px-ln" data-px="fecharchat">Fechar</button></div>' +
      '<div class="px-chat-msgs" id="pxChatMsgs"></div>' +
      '<div class="px-chat-rap"><button type="button" data-rap="simplificar">Simplificar</button><button type="button" data-rap="exemplo">Dar exemplo</button><button type="button" data-rap="comparar">Comparar com…</button><button type="button" data-rap="teste">Me testa</button></div>' +
      '<div class="px-chat-in"><textarea id="pxChatIn" placeholder="Pergunte, peça para simplificar ou responda o teste… (Enter envia, Shift+Enter quebra linha)" aria-label="Mensagem para a IA"></textarea><button type="button" data-px="enviarchat">Enviar</button></div></aside>';
    desenharChat();
    if (abrir) abrirCorrecao(true);
  }
  function abrirCorrecao(on) {
    const box = $('pxCorr'); if (!box) return;
    P.visaoCorr = on == null ? !P.visaoCorr : !!on;
    box.classList.toggle('on', P.visaoCorr);
    const f = $('pxRoteiro'); if (f) f.style.display = P.visaoCorr || !(P.top && P.top.id) ? 'none' : '';
    const d = $('pxDock'); if (d) d.style.display = P.visaoCorr ? 'none' : '';
    const b = $('pxBtnAnalise'); if (b) b.querySelector('span').textContent = P.visaoCorr ? 'Ver no painel' : 'Correção';
  }
  function focar(id) {
    abrirCorrecao(false);
    const b = caixa(id); if (!b) return;
    const pc = palco(); const lado = $('pxLado').classList.contains('on') ? $('pxLado').offsetWidth : 0;
    P.vista.x = (pc.clientWidth - lado) / 2 - b.cx * P.vista.z; P.vista.y = pc.clientHeight / 2 - b.cy * P.vista.z;
    aplicarVista();
    if (noPorId(id)) { P.sel = { tipo: 'no', id }; desenhar(); }
    const el = $('pxMundo').querySelector('[data-id="' + id + '"],[data-omi="' + id + '"]');
    if (el && el.animate) el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 450 });
  }
  function copiarTexto(t, msg) {
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => aviso(msg)).catch(() => { prompt('Copie o texto:', t); });
  }
  /* link do caderno TEC: mesmo armazenamento da parte de Cartões/Questões (GR_TEC_LINKS_V1) */
  function salvarLinkTec() {
    const inp = $('pxLinkIn'); if (!inp || !P.top || !P.top.id) return;
    const url = String(inp.value || '').trim();
    if (!/^https:\/\/(www\.)?tecconcursos\.com\.br\//i.test(url)) { aviso('Cole um link do tecconcursos.com.br.'); inp.focus(); return; }
    const nome = P.top.topico + (P.top.materia ? ' · ' + P.top.materia : '');
    let ok = false;
    try { if (window.TEC && typeof window.TEC.definir === 'function') ok = window.TEC.definir(P.top.id, url, nome) !== false; } catch (e) { ok = false; }
    if (!ok) {
      try {
        const d = JSON.parse(localStorage.getItem('GR_TEC_LINKS_V1') || 'null') || { itens: {} }; if (!d.itens) d.itens = {};
        d.itens[P.top.id] = { url, nome, atualizadoEm: Date.now() }; d.atualizadoEm = Date.now();
        localStorage.setItem('GR_TEC_LINKS_V1', JSON.stringify(d));
        if (typeof salvarValorConfigDB_ === 'function') salvarValorConfigDB_('GR_TEC_LINKS_JSON', JSON.stringify(d));
        window.dispatchEvent(new CustomEvent('gr-tec-links'));
      } catch (e) { /* ignora */ }
    }
    P.linkTec = url; aviso('Link do caderno salvo.'); desenharAnalise(false);
  }

  /* ---------- chat com o Gemini, com o painel, a correção e os materiais como contexto ---------- */
  function desenharChat() {
    const box = $('pxChatMsgs'); if (!box) return;
    const msgs = P.chat || [];
    box.innerHTML = msgs.length ? msgs.map((m, i) => '<div class="px-msg ' + (m.de === 'eu' ? 'eu' : 'ia') + (m.pensando ? ' pensando' : '') + '" data-msg="' + i + '">' + formatarMsg(m.texto) + '</div>').join('')
      : '<div class="px-msg ia" style="color:#5f5e5a">Pergunte o que quiser sobre o tópico: "simplifica a diferença entre caducidade e encampação", "por que a Q… está errada?", "me dá um exemplo em Brasília". Ou aperte <b>Me testa</b> e eu faço uma pergunta para você responder de memória.</div>';
    box.scrollTop = box.scrollHeight;
  }
  function formatarMsg(t) {
    return esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\bQ(\d{5,9})\b/g, (m0, c) => '<a href="' + linkQ(c) + '" target="_blank" rel="noopener">Q' + c + '</a>');
  }
  const RAPIDOS = {
    simplificar: 'Simplifique, em linguagem bem direta, o que eu mais errei ou esqueci neste painel. Use uma analogia ou associação para eu memorizar.',
    exemplo: 'Dê um exemplo prático, ambientado em Brasília/DF, para o ponto que eu mais errei ou esqueci.',
    comparar: 'Compare, em uma tabela curta em texto, os institutos deste tópico que mais se confundem em prova, dizendo a pegadinha típica da banca.',
    teste: 'Me teste: faça UMA pergunta curta e aberta para eu responder de memória sobre algo que eu errei ou esqueci. NÃO dê a resposta. Quando eu responder, corrija em poucas linhas e faça a próxima.'
  };
  function contextoChat() {
    const pt = painelComoTexto();
    const c = P.corr || {};
    const resumoCorr = (c.blocos || []).map((b) => b.titulo + ' (' + (b.nota == null ? '—' : b.nota + '% sem pista') + '):\n' + (b.pontos || []).map((p) => '  - [' + (ROT_FX[p.faixa] || p.faixa) + '] ' + p.ponto + (p.termo ? ' (nome: ' + p.termo + ')' : '') + (p.correto ? ' (certo: ' + p.correto + ')' : '') + (p.fonte ? ' — ' + p.fonte : '')).join('\n')).join('\n');
    const atp = (c.atencao || []).map((t) => '- ' + t.gabarito + ': ' + t.afirmacao + ' | certo: ' + t.certo + (t.codigo ? ' | ' + t.banca + ' ' + t.ano + ' Q' + t.codigo : '')).join('\n');
    const fontes = P.textos ? montarFontes(P.textos, limFontes(700000)) : '';
    return [
      'Você é o professor particular de um aluno que se prepara para o concurso de Delegado de Polícia. Ele acabou de fazer uma revisão de memória (painel de ideias) sobre "' + P.top.topico + '"' + (P.top.materia ? ' (' + P.top.materia + ')' : '') + ' e recebeu a correção abaixo. Agora ele conversa com você.',
      'Regras: responda em português do Brasil, de forma objetiva e didática, com associações, analogias e mnemônicos quando ajudarem a memorizar. Exemplos sempre ambientados em Brasília/DF. Baseie-se nas FONTES (cite a página: "Apostila p. 12") e, quando citar questão, use o código no formato Q1234567, só códigos que existem nas fontes. Se a fonte não trata do assunto, diga isso. Não use tabelas em HTML nem markdown pesado: texto corrido, listas curtas e **negrito** no essencial.',
      'Quando ele pedir para ser testado, faça uma pergunta por vez e não entregue a resposta antes de ele tentar.',
      '', 'PAINEL DO ALUNO:', pt.texto, '', 'CORREÇÃO POR BLOCO:', resumoCorr || '(correção sem blocos)', '', 'ATENÇÃO À PROVA:', atp || '(nenhuma)', '',
      fontes ? 'FONTES:\n\n' + fontes : '(as fontes não foram carregadas nesta sessão)'
    ].join('\n');
  }
  async function enviarChat(texto) {
    texto = String(texto || '').trim(); if (!texto || P.chatOcupado) return;
    if (!P.corr) { aviso('O chat abre depois da correção: antes disso ele seria cola.', true); return; }
    if (!(await exigirChave())) return;
    P.chat = P.chat || [];
    P.chat.push({ de: 'eu', texto, em: Date.now() });
    const resp = { de: 'ia', texto: 'Pensando…', pensando: true, em: Date.now() };
    P.chat.push(resp); P.chatOcupado = true; desenharChat();
    const inp = $('pxChatIn'); if (inp) inp.value = '';
    try {
      if (!P.textos) {
        try { P.textos = await prepararTextos(fontesEscolhidas(), () => {}); } catch (e) { P.textos = null; }
      }
      const pintar = () => { const el = $('pxChatMsgs') && $('pxChatMsgs').querySelector('[data-msg="' + (P.chat.length - 1) + '"]'); if (el) { el.classList.remove('pensando'); el.innerHTML = formatarMsg(resp.texto); const bx = $('pxChatMsgs'); bx.scrollTop = bx.scrollHeight; } };
      if (usaClaude()) {
        const hist = P.chat.slice(0, -1).slice(-20).map((m) => ({ role: m.de === 'eu' ? 'user' : 'assistant', content: m.texto }));
        while (hist.length && hist[0].role !== 'user') hist.shift();
        const txt = await claudeTexto(contextoChat(), hist, { temp: 0.5, max: 8000, tempo: 180000, aoPedaco: (t) => { resp.texto = t; resp.pensando = false; pintar(); } });
        resp.texto = txt || '(sem resposta)'; resp.pensando = false;
        return;
      }
      if (!CFG.chave) throw new Error('Falta a chave do Gemini (Configurar IA).');
      const historico = P.chat.slice(0, -1).slice(-20).map((m) => ({ role: m.de === 'eu' ? 'user' : 'model', parts: [{ text: m.texto }] }));
      const body = { system_instruction: { parts: [{ text: contextoChat() }] }, contents: historico, generationConfig: { temperature: 0.5 } };
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(CFG.modelo) + ':streamGenerateContent?alt=sse', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': CFG.chave }, body: JSON.stringify(body) });
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error((j.error && j.error.message) || ('HTTP ' + r.status)); }
      resp.texto = ''; resp.pensando = false;
      const leitor = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { value, done } = await leitor.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let k;
        while ((k = buf.indexOf('\n')) >= 0) {
          const linha = buf.slice(0, k).trim(); buf = buf.slice(k + 1);
          if (!linha.startsWith('data:')) continue;
          try {
            const j = JSON.parse(linha.slice(5).trim());
            const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
            resp.texto += parts.filter((p) => !p.thought).map((p) => p.text || '').join('');
            const el = $('pxChatMsgs') && $('pxChatMsgs').querySelector('[data-msg="' + (P.chat.length - 1) + '"]');
            if (el) { el.classList.remove('pensando'); el.innerHTML = formatarMsg(resp.texto); const bx = $('pxChatMsgs'); bx.scrollTop = bx.scrollHeight; }
          } catch (e) { /* pedaço incompleto */ }
        }
      }
      if (!resp.texto) resp.texto = '(sem resposta)';
    } catch (e) {
      resp.pensando = false; resp.texto = 'Não consegui responder: ' + (e.message || e);
    } finally {
      P.chatOcupado = false; desenharChat(); agendarSalvar();
    }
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
