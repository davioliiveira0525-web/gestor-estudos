/* =====================================================================
 * LEITOR DE PDF DO GESTOR (07/12/2026) — referência: Okular
 * Um único leitor para todos os materiais: Pendência de materiais (Apostila, Original,
 * Bizuário, Caderno TEC), PDFs adicionados pelo usuário e demais links internos.
 *  - Grifo, sublinhado, ondulado, tachado, nota, caixa de texto, caneta livre, borracha
 *  - Teclas numéricas (1–9) para as marcações; todos os atalhos configuráveis
 *  - Ctrl+Z / Ctrl+Shift+Z (ou Ctrl+Y)
 *  - Tela cheia, barra lateral (marcações, sumário, marcadores, busca)
 *  - Cronômetro inteligente flutuante (conta só com interação; pausa sozinho)
 *  - Salva tudo no aparelho (IndexedDB) e na nuvem (Supabase: tabela leitor_documentos
 *    + bucket privado leitor-pdfs), com mescla por item entre aparelhos.
 * (10/12/2026) Grifo por palavra inteira (letra só como opção ou com Alt); clique esquerdo em cima
 *    da marcação apaga (opções no botão direito); espessura do sublinhado/ondulado/tachado/caneta
 *    configurável; links do PDF clicáveis (TEC e sumário); aba Revisões (Resumos de revisão achados
 *    no PDF + trechos marcados para revisar); aba Salvos (recortes de tabelas e regras para revisar
 *    e imprimir só o que foi salvo).
 * API: window.LeitorPDF.abrir({...}), window.LeitorPDF.biblioteca()
 * ===================================================================== */
(function () {
  'use strict';
  if (window.LeitorPDF) return;

  const BASE = (function () {
    const s = document.currentScript && document.currentScript.src;
    return s ? s.replace(/[^/]*$/, '') : 'leitor/';
  })();
  const PDFJS = BASE + 'pdfjs/';

  /* ------------------------------------------------------------------ utilidades */
  const $ = (sel, el) => (el || document).querySelector(sel);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SHY = '\u00ad';
  const semShy = (s) => String(s == null ? '' : s).replace(/\u00ad/g, '');
  const norm = (s) => semShy(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const slug = (s) => norm(s).replace(/\.pdf$/i, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 140);
  const agora = () => Date.now();
  const uid8 = () => Math.random().toString(36).slice(2, 10) + agora().toString(36).slice(-4);
  const hojeISO = () => { const d = DIA_ESTUDO.agora(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const cli = () => { try { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; } catch (e) { return null; } };
  function dispositivo() {
    try { if (window.SYNC && window.SYNC.dispositivoId) return String(window.SYNC.dispositivoId); } catch (e) { /* ignora */ }
    let d = null; try { d = localStorage.getItem('LPDF_DISPOSITIVO'); } catch (e) { /* ignora */ }
    if (!d) { d = 'd' + uid8(); try { localStorage.setItem('LPDF_DISPOSITIVO', d); } catch (e) { /* ignora */ } }
    return d;
  }
  function fmtTempo(ms, curto) {
    const s = Math.floor((ms || 0) / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
    if (curto) return h ? h + 'h' + String(m).padStart(2, '0') : m + ' min';
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
  }
  const somaTempo = (tempo, dia) => { let t = 0; Object.keys(tempo || {}).forEach((d) => { if (dia && d !== dia) return; const o = tempo[d] || {}; Object.keys(o).forEach((k) => { t += Number(o[k] || 0); }); }); return t; };
  function carregarScript(src) {
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Falha ao carregar ' + src)); document.head.appendChild(s); });
  }
  let pdfjsPronto = null;
  function pdfjs() {
    if (!pdfjsPronto) pdfjsPronto = (async () => {
      if (!window.pdfjsLib) await carregarScript(PDFJS + 'pdf.min.js');
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
      return window.pdfjsLib;
    })();
    return pdfjsPronto;
  }

  /* ------------------------------------------------------------------ ícones (sem emoji) */
  const IC = {
    voltar: '<path d="M15 18l-6-6 6-6"/>', lateral: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
    menos: '<path d="M5 12h14"/>', mais: '<path d="M12 5v14M5 12h14"/>', largura: '<path d="M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3"/>',
    desfazer: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>', refazer: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h3"/>',
    cheia: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', teclado: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
    selecao: '<path d="M4 4l7 16 2-7 7-2z"/>', grifo: '<path d="M4 20h8"/><path d="M14.5 4.5l5 5L10 19H5v-5z"/>', sub: '<path d="M7 4v7a5 5 0 0010 0V4"/><path d="M5 20h14"/>',
    ond: '<path d="M7 4v6a5 5 0 0010 0V4"/><path d="M3 20c2-2 3-2 5 0s3 2 5 0 3-2 5 0 2 1 3 0"/>', tachado: '<path d="M4 12h16"/><path d="M16 6a4 3 0 00-8 1c0 2 3 2.5 4 3M8 18a4 3 0 008-1"/>',
    nota: '<path d="M4 4h16v12H9l-5 4z"/>', texto: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>', caneta: '<path d="M3 21l4-1L19 8l-3-3L4 17z"/>',
    borracha: '<path d="M7 21h10"/><path d="M4 15l9-11 7 6-8 10H8z"/>', marcador: '<path d="M6 3h12v18l-6-4-6 4z"/>', buscar: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    relogio: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>', fechar: '<path d="M6 6l12 12M18 6L6 18"/>', lixo: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    nuvem: '<path d="M7 18a5 5 0 01-.5-9.97A6 6 0 0118 9a4 4 0 01-1 9z"/>', livro: '<path d="M4 4h6a3 3 0 013 3v13a2 2 0 00-2-2H4zM20 4h-6a3 3 0 00-3 3v13a2 2 0 012-2h7z"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>', revisar: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
    recorte: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/>',
    salvos: '<path d="M6 3h12v18l-6-4-6 4z"/><path d="M9 8h6M9 11h6"/>', imprimir: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
    olho: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', pausa: '<path d="M9 5v14M15 5v14"/>', play: '<path d="M7 4l13 8-13 8z"/>', foco: '<circle cx="12" cy="12" r="3"/><path d="M3 12h3M18 12h3M12 3v3M12 18v3"/>'
  };
  const ico = (n, s) => '<svg viewBox="0 0 24 24" width="' + (s || 18) + '" height="' + (s || 18) + '" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[n] || '') + '</svg>';

  /* ------------------------------------------------------------------ configuração padrão */
  const CORES = ['#FFE14D', '#7CE08A', '#6EC1FF', '#FF6B6B', '#FFA94D', '#C792EA', '#1F2937'];
  const NOMES_COR = { '#FFE14D': 'Amarelo', '#7CE08A': 'Verde', '#6EC1FF': 'Azul', '#FF6B6B': 'Vermelho', '#FFA94D': 'Laranja', '#C792EA': 'Lilás', '#1F2937': 'Grafite' };
  const TIPOS = {
    grifo: { nome: 'Grifo', ic: 'grifo', texto: true }, sublinhado: { nome: 'Sublinhado', ic: 'sub', texto: true },
    ondulado: { nome: 'Ondulado', ic: 'ond', texto: true }, tachado: { nome: 'Tachado', ic: 'tachado', texto: true },
    nota: { nome: 'Nota', ic: 'nota' }, texto: { nome: 'Caixa de texto', ic: 'texto' }, caneta: { nome: 'Caneta', ic: 'caneta' },
    revisao: { nome: 'Revisar', ic: 'revisar', interno: true }, recorte: { nome: 'Salvo', ic: 'recorte', interno: true }
  };
  /* espessura (pontos do PDF a 100%; acompanha o zoom) — sublinhado, ondulado, tachado e caneta */
  const ESPESSURAS = [[1.5, 'Fina'], [2.5, 'Média'], [3.5, 'Grossa'], [5, 'Extra']];
  const TEM_ESP = { sublinhado: 1, ondulado: 1, tachado: 1, caneta: 1 };
  const ESP_PADRAO = { sublinhado: 3.5, ondulado: 2.5, tachado: 2.5, caneta: 2.5 };
  const espDe = (a) => Number(a && a.esp) || ESP_PADRAO[a && a.tipo] || 2;
  const SLOTS_PADRAO = [
    { tipo: 'grifo', cor: '#FFE14D', op: 0.45 }, { tipo: 'grifo', cor: '#7CE08A', op: 0.45 }, { tipo: 'grifo', cor: '#6EC1FF', op: 0.45 },
    { tipo: 'grifo', cor: '#FF6B6B', op: 0.40 }, { tipo: 'sublinhado', cor: '#DC1C28', op: 1, esp: 3.5 }, { tipo: 'ondulado', cor: '#1E6FD9', op: 1, esp: 2.5 },
    { tipo: 'tachado', cor: '#DC1C28', op: 1, esp: 2.5 }, { tipo: 'nota', cor: '#FFE14D', op: 1 }, { tipo: 'caneta', cor: '#DC1C28', op: 1, esp: 2.5 }
  ];
  /* ações e teclas (formato "Ctrl+Shift+Z"; dígitos do teclado numérico valem como os de cima) */
  const ACOES = [
    ['g', 'Marcações (teclas numéricas)'],
    ['slot1', 'Marcação 1', ['1', 'Alt+1']], ['slot2', 'Marcação 2', ['2', 'Alt+2']], ['slot3', 'Marcação 3', ['3', 'Alt+3']],
    ['slot4', 'Marcação 4', ['4', 'Alt+4']], ['slot5', 'Marcação 5', ['5', 'Alt+5']], ['slot6', 'Marcação 6', ['6', 'Alt+6']],
    ['slot7', 'Marcação 7', ['7', 'Alt+7']], ['slot8', 'Marcação 8', ['8', 'Alt+8']], ['slot9', 'Marcação 9', ['9', 'Alt+9']],
    ['selecao', 'Seleção de texto (sem ferramenta)', ['0', 'Alt+0']], ['caixaTexto', 'Caixa de texto', ['T']], ['borracha', 'Borracha', ['E']],
    ['revisar', 'Marcar o trecho selecionado para revisar', ['R']], ['recortar', 'Salvar uma área (tabela, regra, quadro)', ['S']],
    ['g', 'Edição'],
    ['desfazer', 'Desfazer', ['Ctrl+Z']], ['refazer', 'Refazer', ['Ctrl+Shift+Z', 'Ctrl+Y']],
    ['apagar', 'Remover a marcação selecionada', ['Delete', 'Backspace']], ['observacao', 'Observação na marcação selecionada', ['O']],
    ['corProx', 'Próxima cor na marcação selecionada', ['C']], ['intensidade', 'Intensidade (suave/forte) da marcação selecionada', ['I']],
    ['copiar', 'Copiar o texto selecionado', ['Ctrl+C']],
    ['g', 'Navegação'],
    ['proxPagina', 'Próxima página', ['ArrowRight', 'PageDown']], ['pagAnterior', 'Página anterior', ['ArrowLeft', 'PageUp']],
    ['primeira', 'Primeira página', ['Home']], ['ultima', 'Última página', ['End']], ['irPara', 'Ir para a página…', ['Ctrl+G', 'G']],
    ['rolarBaixo', 'Rolar para baixo', ['J', 'ArrowDown']], ['rolarCima', 'Rolar para cima', ['K', 'ArrowUp']],
    ['marcador', 'Marcador na página atual', ['Ctrl+B', 'B']], ['proxMarcacao', 'Ir para a próxima marcação', ['N']], ['marcacaoAnterior', 'Ir para a marcação anterior', ['Shift+N']],
    ['g', 'Visualização'],
    ['zoomMais', 'Aumentar zoom', ['Ctrl+=', 'Ctrl++', '+']], ['zoomMenos', 'Diminuir zoom', ['Ctrl+-', '-']], ['ajustarLargura', 'Ajustar à largura', ['Ctrl+0', 'W']],
    ['telaCheia', 'Tela cheia', ['F', 'Ctrl+Shift+F']], ['barraLateral', 'Barra lateral', ['F7']], ['barraFerramentas', 'Barra de ferramentas', ['F6']],
    ['buscar', 'Buscar no documento', ['Ctrl+F', '/']], ['abaRevisoes', 'Abrir as revisões', ['Shift+R']], ['abaSalvos', 'Abrir os salvos', ['Shift+S']], ['cronometro', 'Pausar/retomar o cronômetro', ['P']], ['mostrarCronometro', 'Mostrar/ocultar o cronômetro', ['Shift+P']],
    ['atalhos', 'Configurar atalhos', ['F1', 'Shift+?']], ['fechar', 'Fechar o leitor', ['Ctrl+Q']]
  ];
  const ATALHOS_PADRAO = {}; ACOES.forEach((a) => { if (a[0] !== 'g') ATALHOS_PADRAO[a[0]] = a[2].slice(); });
  const CFG_PADRAO = { atalhos: ATALHOS_PADRAO, slots: SLOTS_PADRAO, timer: { x: null, y: null, ocioso: 90, visivel: true }, grifo: { modo: 'palavra' }, clique: 'apagar', ts: 0 };

  /* ------------------------------------------------------------------ IndexedDB (aparelho) */
  const IDB = 'leitor-pdf-v1';
  let idbP = null;
  function idb() {
    if (!idbP) idbP = new Promise((res, rej) => {
      const r = indexedDB.open(IDB, 1);
      r.onupgradeneeded = () => { const d = r.result; ['arquivos', 'estado', 'cfg'].forEach((n) => { if (!d.objectStoreNames.contains(n)) d.createObjectStore(n); }); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    return idbP;
  }
  async function idbGet(loja, k) { try { const d = await idb(); return await new Promise((res, rej) => { const q = d.transaction(loja).objectStore(loja).get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); } catch (e) { return null; } }
  async function idbPut(loja, k, v) { try { const d = await idb(); await new Promise((res, rej) => { const t = d.transaction(loja, 'readwrite'); t.objectStore(loja).put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); } catch (e) { console.warn('[Leitor] IndexedDB', e); } }
  async function idbDel(loja, k) { try { const d = await idb(); await new Promise((res) => { const t = d.transaction(loja, 'readwrite'); t.objectStore(loja).delete(k); t.oncomplete = res; t.onerror = res; }); } catch (e) { /* ignora */ } }
  async function idbTodos(loja) { try { const d = await idb(); return await new Promise((res) => { const out = []; const q = d.transaction(loja).objectStore(loja).openCursor(); q.onsuccess = () => { const c = q.result; if (c) { out.push(c.value); c.continue(); } else res(out); }; q.onerror = () => res(out); }); } catch (e) { return []; } }

  /* ------------------------------------------------------------------ mescla entre aparelhos */
  function mesclarMapa(a, b) { const r = {}; new Set(Object.keys(a || {}).concat(Object.keys(b || {}))).forEach((k) => { const x = (a || {})[k], y = (b || {})[k]; r[k] = !x ? y : !y ? x : (Number(x.ts || 0) >= Number(y.ts || 0) ? x : y); }); return r; }
  function mesclarTempo(a, b) { const r = {}; new Set(Object.keys(a || {}).concat(Object.keys(b || {}))).forEach((d) => { const x = (a || {})[d] || {}, y = (b || {})[d] || {}; r[d] = {}; new Set(Object.keys(x).concat(Object.keys(y))).forEach((dev) => { r[d][dev] = Math.max(Number(x[dev] || 0), Number(y[dev] || 0)); }); }); return r; }
  function mesclarHist(a, b) { const m = {}; (a || []).concat(b || []).forEach((h) => { if (h && h.id && (!m[h.id] || Number(h.ms || 0) > Number(m[h.id].ms || 0))) m[h.id] = h; }); return Object.values(m).sort((x, y) => Number(y.ini || 0) - Number(x.ini || 0)).slice(0, 300); }
  /* (Apostilas, 07/12/2026) a posição mais recente vence, mas a página máxima alcançada nunca diminui */
  function mesclarPosicao(a, b) {
    const x = a || {}, y = b || {};
    const r = Object.assign({}, Number(x.ts || 0) >= Number(y.ts || 0) ? x : y);
    const mx = Math.max(Number(x.max || 0), Number(y.max || 0), Number(r.pagina || 0));
    if (mx) r.max = mx;
    return r;
  }
  function mesclarEstado(l, n) {
    if (!l) return n; if (!n) return l;
    return Object.assign({}, n, l, {
      anotacoes: mesclarMapa(l.anotacoes, n.anotacoes),
      posicao: mesclarPosicao(l.posicao, n.posicao),
      tempo: mesclarTempo(l.tempo, n.tempo), historico: mesclarHist(l.historico, n.historico),
      caminho_storage: l.caminho_storage || n.caminho_storage, tamanho: l.tamanho || n.tamanho, paginas: l.paginas || n.paginas,
      excluido: Number(l.ts || 0) >= Number(n.ts || 0) ? !!l.excluido : !!n.excluido
    });
  }

  /* ------------------------------------------------------------------ nuvem */
  let UID = null;
  async function usuario() {
    const c = cli(); if (!c) return null;
    if (UID) return UID;
    try { const r = await c.auth.getSession(); UID = (r && r.data && r.data.session && r.data.session.user && r.data.session.user.id) || null; } catch (e) { UID = null; }
    return UID;
  }
  const linhaParaEstado = (row) => row ? ({ docId: row.doc_id, nome: row.nome, origem: row.origem, materia: row.materia, topico: row.topico, caminho_storage: row.caminho_storage, tamanho: row.tamanho, paginas: row.paginas, anotacoes: row.anotacoes || {}, posicao: row.posicao || {}, tempo: row.tempo || {}, historico: row.historico || [], excluido: !!row.excluido, ts: Date.parse(row.atualizado_em || 0) || 0 }) : null;
  async function nuvemLer(docId) {
    const c = cli(); if (!c || !(await usuario())) return null;
    try { const { data, error } = await c.from('leitor_documentos').select('*').eq('doc_id', docId).limit(1); if (error) throw error; return linhaParaEstado(data && data[0]); }
    catch (e) { console.warn('[Leitor] leitura na nuvem', e); return null; }
  }
  async function nuvemListar() {
    const c = cli(); if (!c || !(await usuario())) return null;
    try { const { data, error } = await c.from('leitor_documentos').select('doc_id,nome,origem,materia,topico,caminho_storage,tamanho,paginas,posicao,tempo,historico,anotacoes,excluido,atualizado_em').neq('doc_id', '__config__'); if (error) throw error; return (data || []).map(linhaParaEstado); }
    catch (e) { console.warn('[Leitor] lista na nuvem', e); return null; }
  }
  async function nuvemGravar(est) {
    const c = cli(); if (!c || !(await usuario())) return false;
    const row = { doc_id: est.docId, nome: est.nome || '', origem: est.origem || 'usuario', materia: est.materia || '', topico: est.topico || '', caminho_storage: est.caminho_storage || null, tamanho: est.tamanho || null, paginas: est.paginas || null, anotacoes: est.anotacoes || {}, posicao: est.posicao || {}, tempo: est.tempo || {}, historico: est.historico || [], excluido: !!est.excluido, atualizado_em: new Date().toISOString() };
    try { const { error } = await c.from('leitor_documentos').upsert(row, { onConflict: 'doc_id' }); if (error) throw error; return true; }
    catch (e) { console.warn('[Leitor] gravação na nuvem', e); return false; }
  }
  const caminhoStorage = (docId) => UID + '/' + slug(docId) + '.pdf';
  async function nuvemEnviarPdf(docId, blob) {
    const c = cli(); if (!c || !(await usuario())) return null;
    const p = caminhoStorage(docId);
    try { const { error } = await c.storage.from('leitor-pdfs').upload(p, blob, { upsert: true, contentType: 'application/pdf', cacheControl: '3600' }); if (error) throw error; return p; }
    catch (e) { console.warn('[Leitor] envio do PDF', e); return null; }
  }
  async function nuvemBaixarPdf(caminho) {
    const c = cli(); if (!c || !caminho || !(await usuario())) return null;
    try { const { data, error } = await c.storage.from('leitor-pdfs').download(caminho); if (error) throw error; return data; }
    catch (e) { console.warn('[Leitor] download do PDF', e); return null; }
  }
  async function nuvemApagarPdf(caminho) { const c = cli(); if (!c || !caminho) return; try { await c.storage.from('leitor-pdfs').remove([caminho]); } catch (e) { /* ignora */ } }

  /* ------------------------------------------------------------------ configuração (atalhos, marcações, cronômetro) */
  let CFG = JSON.parse(JSON.stringify(CFG_PADRAO));
  function completarCfg(c) {
    const r = Object.assign({}, JSON.parse(JSON.stringify(CFG_PADRAO)), c || {});
    r.atalhos = Object.assign({}, ATALHOS_PADRAO, (c && c.atalhos) || {});
    r.slots = SLOTS_PADRAO.map((s, i) => Object.assign({}, s, ((c && c.slots) || [])[i] || {}));
    r.timer = Object.assign({}, CFG_PADRAO.timer, (c && c.timer) || {});
    r.grifo = Object.assign({}, CFG_PADRAO.grifo, (c && c.grifo) || {});
    if (r.clique !== 'opcoes') r.clique = 'apagar';
    return r;
  }
  async function carregarCfg() {
    const local = await idbGet('cfg', 'cfg');
    CFG = completarCfg(local);
    const n = await nuvemLer('__config__');
    if (n && n.anotacoes && Number(n.anotacoes.ts || 0) > Number(CFG.ts || 0)) { CFG = completarCfg(n.anotacoes); await idbPut('cfg', 'cfg', CFG); }
  }
  let tCfg = null;
  function salvarCfg() {
    CFG.ts = agora(); idbPut('cfg', 'cfg', CFG);
    clearTimeout(tCfg); tCfg = setTimeout(() => nuvemGravar({ docId: '__config__', nome: 'Preferências do leitor', origem: 'config', anotacoes: CFG }), 1200);
  }

  /* (22/12/2026) TEMPO PARADO até pausar: um só para o cronômetro deste leitor e para o Pomodoro do Paizão
   * (exec_config.dados.vigia.ociosoSeg). `ociosoEm` guarda quando você escolheu; a escolha mais recente vale nos dois.
   * Sem escolha marcada no Paizão, nada muda aqui. */
  const PARADO_MIN = 15, PARADO_MAX = 1800, PARADO_OPCOES = [30, 60, 90, 120, 180, 300];
  const tempoParado = () => Number(CFG.timer.ocioso) || 90;
  const fmtParado = (seg) => { const m = Math.floor(seg / 60), x = seg % 60; return [m ? m + ' min' : '', x || !m ? x + ' s' : ''].filter(Boolean).join(' '); };
  let tParado = null;
  async function lerParadoPaizao() {
    const c = cli(); if (!c || !(await usuario())) return;
    try {
      const { data, error } = await c.from('exec_config').select('dados').eq('user_id', UID).maybeSingle(); if (error) throw error;
      const v = data && data.dados && data.dados.vigia;
      const la = (v && Date.parse(v.ociosoEm || '')) || 0, aqui = Number(CFG.timer.ociosoTs || 0);
      if (aqui > la) { if (data && data.dados) await gravarParadoPaizao(); return; } /* escolhido aqui sem internet: envia agora */
      if (la <= aqui || !(Number(v.ociosoSeg) > 0)) return;
      CFG.timer.ocioso = clamp(Math.round(Number(v.ociosoSeg)), PARADO_MIN, PARADO_MAX); CFG.timer.ociosoTs = la;
      salvarCfg(); desenharParado(); desenharCrono();
    } catch (e) { console.warn('[Leitor] tempo parado do Paizão', e); }
  }
  async function gravarParadoPaizao() {
    const c = cli(); if (!c || !(await usuario())) return;
    try {
      const { data, error } = await c.from('exec_config').select('dados').eq('user_id', UID).maybeSingle(); if (error) throw error;
      if (data && data.dados) { /* quem nunca usou o Paizão não tem essa linha: vale só no leitor */
        const d = data.dados, iso = new Date().toISOString();
        const vigia = Object.assign({ ativo: true, palavras: ['YouTube'], sites: ['youtube.com'] }, d.vigia || {}, { ociosoSeg: tempoParado(), ociosoEm: new Date(Number(CFG.timer.ociosoTs) || agora()).toISOString() });
        const g = await c.from('exec_config').update({ dados: Object.assign({}, d, { vigia, atualizadoEm: iso }), atualizado_em: iso }).eq('user_id', UID); if (g.error) throw g.error;
      }
    } catch (e) { console.warn('[Leitor] tempo parado não chegou ao Paizão; tento de novo ao voltar para a janela', e); }
  }
  function mudarParado(seg) {
    const v = clamp(Math.round(Number(seg) || 0), PARADO_MIN, PARADO_MAX);
    CFG.timer.ocioso = v; CFG.timer.ociosoTs = agora(); marcarAtividade(); salvarCfg(); desenharParado(); desenharCrono();
    clearTimeout(tParado); tParado = setTimeout(gravarParadoPaizao, 700);
  }
  const htmlParado = () => {
    const v = tempoParado();
    return '<div class="lpdf-parado-t">Pausar depois de <b>' + fmtParado(v) + '</b> parado</div><div class="lpdf-parado-o">' +
      PARADO_OPCOES.map((o) => '<button type="button" data-parado="' + o + '" aria-pressed="' + (o === v) + '">' + fmtParado(o) + '</button>').join('') + '</div>' +
      '<div class="lpdf-parado-l"><span>Outro</span><input type="number" min="0" max="30" value="' + Math.floor(v / 60) + '" data-parado-min aria-label="Minutos parado"> min <input type="number" min="0" max="59" value="' + (v % 60) + '" data-parado-seg aria-label="Segundos parado"> s <button type="button" data-parado-ok="1">Aplicar</button></div>' +
      '<p>De 15 s a 30 min. O mesmo tempo vale no Pomodoro do Paizão.</p>';
  };
  function desenharParado() { document.querySelectorAll('[data-parado-caixa]').forEach((b) => { b.innerHTML = htmlParado(); }); }
  function aplicarParadoDigitado(caixa) { mudarParado((Number(caixa.querySelector('[data-parado-min]').value) || 0) * 60 + (Number(caixa.querySelector('[data-parado-seg]').value) || 0)); }
  document.addEventListener('click', (e) => {
    const cx = e.target.closest && e.target.closest('[data-parado-caixa]');
    if (!cx) { const p = document.getElementById('lpdfParado'); if (p && !p.hidden && !(e.target.closest && e.target.closest('#lpdfCrono'))) p.hidden = true; return; }
    const o = e.target.closest('[data-parado]'); if (o) { mudarParado(Number(o.dataset.parado)); return; }
    if (e.target.closest('[data-parado-ok]')) aplicarParadoDigitado(cx);
  });
  document.addEventListener('keydown', (e) => {
    const cx = e.target.closest && e.target.closest('[data-parado-caixa]'); if (!cx) return;
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); aplicarParadoDigitado(cx); }
  }, true);
  window.addEventListener('focus', () => { if (L.aberto) lerParadoPaizao(); });
  function alternarParado() {
    const p = document.getElementById('lpdfParado'), c = document.getElementById('lpdfCrono'); if (!p || !c) return;
    if (!p.hidden) { p.hidden = true; return; }
    p.hidden = false; desenharParado();
    const r = c.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
    p.style.left = clamp(r.right - w, 8, Math.max(8, window.innerWidth - w - 8)) + 'px';
    p.style.top = (r.top - h - 8 >= 8 ? r.top - h - 8 : Math.min(r.bottom + 8, Math.max(8, window.innerHeight - h - 8))) + 'px';
  }

  /* ------------------------------------------------------------------ estilos */
  const CSS = `
  .lpdf{position:fixed;inset:0;z-index:9900;display:flex;flex-direction:column;background:#2a2d33;color:#e9ebef;font-family:Arial,Helvetica,sans-serif;font-size:14px}
  .lpdf[hidden]{display:none}
  .lpdf *{box-sizing:border-box}
  .lpdf button{font-family:inherit}
  .lpdf-barra{display:flex;align-items:center;gap:4px;padding:6px 10px;background:#15171c;border-bottom:1px solid #2f333b;flex-wrap:wrap;min-height:48px;z-index:4}
  .lpdf-sep{width:1px;height:24px;background:#353a44;margin:0 4px}
  .lpdf-b{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:34px;height:34px;padding:0 8px;border-radius:8px;color:#d5d9e1;cursor:pointer;font-size:13px;position:relative}
  .lpdf-b:hover{background:#252932}
  .lpdf-b[aria-pressed="true"]{background:#2b313d;color:#fff;box-shadow:inset 0 -2px 0 #DC1C28}
  .lpdf-b:disabled{opacity:.35;cursor:default}
  .lpdf-b:focus-visible{outline:2px solid #6EC1FF;outline-offset:1px}
  .lpdf-b .lpdf-num{position:absolute;right:2px;bottom:1px;font-size:9px;color:#8b93a3;font-weight:700}
  .lpdf-b .lpdf-cor{width:12px;height:12px;border-radius:3px;border:1px solid rgba(255,255,255,.35)}
  .lpdf-tit{min-width:0;flex:1 1 160px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:700;font-size:14px;padding:0 6px}
  .lpdf-tit small{display:block;font-weight:400;color:#8b93a3;font-size:11.5px;overflow:hidden;text-overflow:ellipsis}
  .lpdf-pag{display:inline-flex;align-items:center;gap:4px;color:#aab1be;font-size:13px}
  .lpdf-pag input{width:52px;height:30px;border-radius:7px;border:1px solid #353a44;background:#0f1115;color:#fff;text-align:center;font-size:13px}
  .lpdf-zoom{min-width:52px;text-align:center;color:#aab1be;font-size:12.5px;font-variant-numeric:tabular-nums}
  .lpdf-status{font-size:11.5px;color:#8b93a3;padding:0 6px;white-space:nowrap}
  .lpdf-corpo{flex:1;display:flex;min-height:0;position:relative}
  .lpdf-lado{width:300px;flex:none;background:#1b1e24;border-right:1px solid #2f333b;display:flex;flex-direction:column;min-height:0}
  .lpdf-lado[hidden]{display:none}
  .lpdf-abas{display:grid;grid-template-columns:repeat(3,1fr);border-bottom:1px solid #2f333b}
  .lpdf-abas button{all:unset;text-align:center;padding:8px 2px;font-size:12px;color:#9aa2b1;cursor:pointer;font-weight:700}
  .lpdf-abas button[aria-selected="true"]{color:#fff;box-shadow:inset 0 -2px 0 #DC1C28}
  .lpdf-lista{flex:1;overflow:auto;padding:8px}
  .lpdf-item{display:block;width:100%;text-align:left;border:1px solid #2f333b;border-radius:8px;padding:8px 10px;margin-bottom:6px;background:#20242b;color:#e1e4ea;cursor:pointer;font-size:12.5px;line-height:1.35}
  .lpdf-item:hover{border-color:#4a5160}
  .lpdf-item small{display:block;color:#8b93a3;font-size:11px;margin-bottom:3px}
  .lpdf-item i{font-style:normal;display:block;color:#c9cfd9;margin-top:4px;border-left:2px solid #DC1C28;padding-left:6px}
  .lpdf-vazio{color:#7d8595;font-size:12.5px;padding:14px 6px;text-align:center;line-height:1.45}
  .lpdf-busca{display:flex;gap:6px;padding:8px}
  .lpdf-busca input{flex:1;height:34px;border-radius:8px;border:1px solid #353a44;background:#0f1115;color:#fff;padding:0 10px;font-size:13px}
  .lpdf-vista{flex:1;overflow:auto;position:relative;outline:none;scroll-behavior:auto}
  .lpdf-paginas{display:flex;flex-direction:column;align-items:center;gap:14px;padding:18px 12px 60vh}
  .lpdf-pg{position:relative;background:#fff;box-shadow:0 2px 10px rgba(0,0,0,.45);flex:none}
  .lpdf-pg canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
  .lpdf-pg .lpdf-n{position:absolute;left:-2px;top:-15px;font-size:10.5px;color:#7d8595}
  .lpdf-anots{position:absolute;inset:0;pointer-events:none;z-index:1}
  .lpdf-a{position:absolute;pointer-events:none}
  .lpdf-a.grifo{mix-blend-mode:multiply;border-radius:2px}
  .lpdf-a.sel{outline:2px dashed #DC1C28;outline-offset:1px}
  .lpdf-a.tachado:after{content:"";position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);border-top:calc(var(--z,1) * var(--e,2) * 1px) solid var(--c)}
  .lpdf-a.sublinhado{border-bottom:calc(var(--z,1) * var(--e,2) * 1px) solid var(--c)}
  .lpdf-a.ondulado{background-repeat:repeat-x;background-position:0 100%;background-size:calc(var(--z,1) * (5px + var(--e,2) * 2px)) calc(var(--z,1) * (2px + var(--e,2) * 1.4px));bottom:auto}
  .lpdf-links{position:absolute;inset:0;z-index:3;pointer-events:none}
  .lpdf-link{position:absolute;pointer-events:auto;cursor:pointer;border-radius:2px}
  .lpdf-link:hover{background:rgba(37,99,168,.16);outline:1px solid rgba(37,99,168,.55)}
  .lpdf.desenho .lpdf-link,.lpdf.borracha .lpdf-link{pointer-events:none}
  .lpdf-rev{position:absolute;width:calc(var(--z,1) * 3px);background:#F59E0B;border-radius:2px;pointer-events:none;z-index:1}
  .lpdf-revtag,.lpdf-saltag{position:absolute;pointer-events:auto;cursor:pointer;font:700 9.5px/1 Arial,sans-serif;letter-spacing:.06em;padding:3px 5px;border-radius:4px;color:#fff;z-index:3;transform:translate(-100%,-15%);box-shadow:0 1px 3px rgba(0,0,0,.35);white-space:nowrap}
  .lpdf-revtag{background:#D97706;transform:translate(0,-10%);font-size:8.5px;padding:3px 4px}
  .lpdf-saltag{background:#2563a8;transform:translate(0,-100%)}
  .lpdf-revtag.sel,.lpdf-saltag.sel{outline:2px dashed #DC1C28;outline-offset:2px}
  .lpdf-rec{position:absolute;border:1px dashed rgba(37,99,168,.55);border-radius:3px;pointer-events:none;z-index:1}
  .lpdf-rec.vivo{border:2px dashed #2563a8;background:rgba(37,99,168,.08)}
  .lpdf-thumb{display:block;max-width:100%;margin-top:6px;border-radius:4px;background:#fff;border:1px solid #2f333b}
  .lpdf-grp{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#8b93a3;margin:10px 2px 6px;font-weight:700}
  .lpdf-acoes{display:flex;gap:6px;flex-wrap:wrap;padding:8px 8px 0}
  .lpdf-item .lpdf-x{float:right;margin:-2px -4px 0 6px;color:#8b93a3;border-radius:5px;padding:2px}
  .lpdf-item .lpdf-x:hover{color:#fff;background:#3a404b}
  .lpdf-item.feito{opacity:.6}
  .lpdf-salvos{position:fixed;inset:0;z-index:9965;background:#2a2d33;overflow:auto;padding:0 12px 40px}
  .lpdf-salvos[hidden]{display:none}
  .lpdf-salvos header{position:sticky;top:0;display:flex;align-items:center;gap:8px;padding:10px 4px;background:#15171c;margin:0 -12px 16px;padding-left:16px;padding-right:16px;z-index:2}
  .lpdf-salvos header h2{flex:1;margin:0;font-size:16px}
  .lpdf-salvo{max-width:900px;margin:0 auto 22px;background:#fff;color:#111;border-radius:6px;padding:12px 14px;box-shadow:0 2px 10px rgba(0,0,0,.45)}
  .lpdf-salvo small{display:block;color:#555;font:12px Arial,sans-serif;margin-bottom:6px}
  .lpdf-salvo img{display:block;width:100%;height:auto}
  .lpdf-obs{position:absolute;width:15px;height:15px;border-radius:50%;background:#DC1C28;border:2px solid #fff;pointer-events:auto;cursor:pointer;transform:translate(-30%,-60%);box-shadow:0 1px 3px rgba(0,0,0,.4);z-index:3}
  .lpdf-nota{position:absolute;width:24px;height:24px;transform:translate(-50%,-50%);pointer-events:auto;cursor:pointer;border-radius:5px;display:grid;place-items:center;color:#1b1e24;box-shadow:0 1px 4px rgba(0,0,0,.45);z-index:3}
  .lpdf-nota.sel,.lpdf-caixa.sel{outline:2px dashed #DC1C28;outline-offset:2px}
  .lpdf-caixa{position:absolute;pointer-events:auto;cursor:move;color:#111;font-family:Arial,sans-serif;line-height:1.25;white-space:pre-wrap;padding:2px 4px;border:1px dashed transparent;z-index:3;min-width:30px}
  .lpdf-caixa:hover{border-color:#999}
  .lpdf-svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none}
  .lpdf-capa{position:absolute;inset:0;z-index:4;display:none;touch-action:none}
  .lpdf.desenho .lpdf-capa{display:block;cursor:crosshair}
  .lpdf.borracha .lpdf-capa{display:block;cursor:not-allowed}
  .lpdf .textLayer{position:absolute;inset:0;overflow:hidden;line-height:1;text-align:initial;-webkit-text-size-adjust:none;text-size-adjust:none;forced-color-adjust:none;transform-origin:0 0;z-index:2;opacity:1}
  .lpdf .textLayer span,.lpdf .textLayer br{color:transparent;position:absolute;white-space:pre;cursor:text;transform-origin:0% 0%}
  .lpdf .textLayer ::selection{background:rgba(30,111,217,.32)}
  .lpdf .textLayer .endOfContent{display:block;position:absolute;inset:100% 0 0;z-index:-1;cursor:default;-webkit-user-select:none;user-select:none}
  .lpdf .textLayer.selecting .endOfContent{top:0}
  .lpdf .textLayer .lpdf-achado{background:rgba(255,166,0,.45);border-radius:2px}
  .lpdf-pop{position:fixed;z-index:9960;background:#15171c;border:1px solid #3a404b;border-radius:10px;box-shadow:0 12px 30px rgba(0,0,0,.5);padding:6px;display:flex;flex-wrap:wrap;gap:3px;align-items:center;max-width:min(560px,96vw)}
  .lpdf-pop[hidden]{display:none}
  .lpdf-pop .lpdf-b{height:30px;min-width:30px}
  .lpdf-pop textarea{width:100%;min-height:70px;border-radius:8px;border:1px solid #3a404b;background:#0f1115;color:#fff;padding:8px;font-family:Arial,sans-serif;font-size:13px;resize:vertical}
  .lpdf-pop .lpdf-rot{font-size:11px;color:#8b93a3;padding:0 4px}
  .lpdf-pop .lpdf-sw{all:unset;width:22px;height:22px;border-radius:6px;cursor:pointer;border:2px solid transparent}
  .lpdf-pop .lpdf-sw[aria-pressed="true"]{border-color:#fff}
  .lpdf-crono{position:fixed;z-index:9950;display:flex;align-items:center;gap:7px;padding:6px 10px 6px 8px;border-radius:999px;background:rgba(18,20,26,.78);color:#eef1f7;font-size:13px;font-variant-numeric:tabular-nums;box-shadow:0 4px 14px rgba(0,0,0,.35);cursor:grab;user-select:none;-webkit-user-select:none;touch-action:none;opacity:.72;transition:opacity .2s}
  .lpdf-crono:hover,.lpdf-crono.arr{opacity:1}
  .lpdf-crono.arr{cursor:grabbing}
  .lpdf-crono[hidden]{display:none}
  .lpdf-crono .lpdf-pt{width:8px;height:8px;border-radius:50%;background:#6b7280}
  .lpdf-crono.on .lpdf-pt{background:#22c55e;box-shadow:0 0 0 3px rgba(34,197,94,.22)}
  .lpdf-crono.manual .lpdf-pt{background:#DC1C28}
  .lpdf-crono small{color:#9aa2b1;font-size:11px;white-space:nowrap}
  .lpdf-crono span{white-space:nowrap}
  .lpdf-crono button{all:unset;cursor:pointer;display:grid;place-items:center;width:20px;height:20px;border-radius:50%;color:#cfd4dd}
  .lpdf-crono button:hover{background:rgba(255,255,255,.12)}
  #lpdfParado{display:block;width:264px;padding:12px;color:#e9ebef;font-family:Arial,Helvetica,sans-serif}
  #lpdfParado[hidden]{display:none}
  [data-parado-caixa] .lpdf-parado-t{font-size:13px;margin-bottom:9px}
  [data-parado-caixa] .lpdf-parado-o{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;max-width:300px}
  [data-parado-caixa] button{all:unset;box-sizing:border-box;cursor:pointer;text-align:center;font-size:12px;padding:7px 6px;border-radius:7px;border:1px solid #3a404b;color:#d5d9e1}
  [data-parado-caixa] button:hover{background:#252932}
  [data-parado-caixa] button:focus-visible{outline:2px solid #6EC1FF;outline-offset:1px}
  [data-parado-caixa] button[aria-pressed="true"]{background:#DC1C28;border-color:#DC1C28;color:#fff;font-weight:700}
  [data-parado-caixa] .lpdf-parado-l{display:flex;align-items:center;gap:5px;margin-top:9px;font-size:12px;color:#aab1be}
  [data-parado-caixa] input{width:46px;height:30px;border-radius:7px;border:1px solid #3a404b;background:#0f1115;color:#fff;text-align:center;font-size:13px}
  [data-parado-caixa] p{font-size:11.5px;color:#9aa2b1;line-height:1.4;margin:9px 0 0}
  .lpdf.foco .lpdf-barra,.lpdf.foco .lpdf-lado{display:none}
  .lpdf.foco .lpdf-paginas{padding-top:8px;gap:8px}
  .lpdf-sairfoco{position:fixed;top:8px;right:10px;z-index:9955;display:none;opacity:.15;transition:opacity .2s}
  .lpdf.foco .lpdf-sairfoco{display:inline-flex}
  .lpdf-sairfoco:hover{opacity:1}
  .lpdf-modal{position:fixed;inset:0;z-index:9970;background:rgba(5,6,10,.6);display:flex;align-items:flex-start;justify-content:center;padding:4vh 12px;overflow:auto}
  .lpdf-modal[hidden]{display:none}
  .lpdf-dlg{width:min(880px,100%);background:#1b1e24;color:#e9ebef;border:1px solid #353a44;border-radius:14px;box-shadow:0 30px 80px -30px rgba(0,0,0,.8);font-family:Arial,Helvetica,sans-serif}
  .lpdf-dlg header{display:flex;align-items:center;gap:10px;padding:16px 18px 10px}
  .lpdf-dlg header h2{margin:0;font-size:19px;flex:1}
  .lpdf-dlg .lpdf-sec{padding:4px 18px 14px}
  .lpdf-dlg h3{font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:#8b93a3;margin:14px 0 6px}
  .lpdf-tab{width:100%;border-collapse:collapse;font-size:13px}
  .lpdf-tab td{padding:6px 6px;border-top:1px solid #2a2e36;vertical-align:middle}
  .lpdf-tab td:first-child{width:46%}
  .lpdf-tecla{display:inline-flex;align-items:center;gap:4px;margin:2px 4px 2px 0;padding:3px 4px 3px 8px;border-radius:6px;background:#2a2f38;border:1px solid #3a404b;font-size:12px;font-family:Consolas,monospace}
  .lpdf-tecla button{all:unset;cursor:pointer;width:16px;height:16px;display:grid;place-items:center;border-radius:4px;color:#9aa2b1}
  .lpdf-tecla button:hover{background:#3a404b;color:#fff}
  .lpdf-mini{all:unset;cursor:pointer;font-size:12px;padding:4px 8px;border-radius:6px;border:1px dashed #4a5160;color:#aab1be}
  .lpdf-mini.gravando{border-style:solid;border-color:#DC1C28;color:#fff;background:#3a1115}
  .lpdf-btn{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border-radius:9px;cursor:pointer;font-size:13px;font-weight:700;border:1px solid #3a404b;background:#252932;color:#e9ebef}
  .lpdf-btn:hover{border-color:#5a6272}
  .lpdf-btn.pri{background:#DC1C28;border-color:#DC1C28;color:#fff}
  .lpdf-slots{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:8px}
  .lpdf-slot{display:flex;align-items:center;gap:6px;padding:8px;border:1px solid #2f333b;border-radius:9px;background:#20242b;flex-wrap:wrap}
  .lpdf-slot b{width:20px;text-align:center;color:#fff}
  .lpdf-slot select,.lpdf-dlg select,.lpdf-dlg input[type=number],.lpdf-dlg input[type=search]{height:30px;border-radius:7px;border:1px solid #3a404b;background:#0f1115;color:#fff;padding:0 6px;font-size:12.5px}
  .lpdf-docs{display:flex;flex-direction:column;gap:6px}
  .lpdf-doc{display:flex;align-items:center;gap:10px;padding:9px 10px;border:1px solid #2f333b;border-radius:10px;background:#20242b}
  .lpdf-doc .lpdf-dtit{flex:1;min-width:0}
  .lpdf-doc .lpdf-dtit b{display:block;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .lpdf-doc .lpdf-dtit small{display:block;color:#8b93a3;font-size:11.5px;margin-top:2px}
  .lpdf-soltar{border:2px dashed #3a404b;border-radius:12px;padding:16px;text-align:center;color:#9aa2b1;font-size:13px}
  .lpdf-soltar.sobre{border-color:#DC1C28;color:#fff}
  .lpdf-carregando{position:absolute;inset:0;display:grid;place-items:center;color:#aab1be;font-size:14px;z-index:5;background:#2a2d33}
  .lpdf-aviso{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:9990;background:#15171c;color:#fff;border:1px solid #3a404b;border-radius:10px;padding:9px 14px;font-size:13px;box-shadow:0 10px 30px rgba(0,0,0,.5);font-family:Arial,sans-serif}
  @media (max-width:760px){.lpdf-lado{position:absolute;inset:0 auto 0 0;z-index:6;width:min(320px,88vw);box-shadow:8px 0 30px rgba(0,0,0,.5)} .lpdf-barra{gap:2px;padding:4px 6px} .lpdf-ocultar-movel{display:none !important}}
  `;
  function instalarCss() { if (document.getElementById('lpdfEstilo')) return; const s = document.createElement('style'); s.id = 'lpdfEstilo'; s.textContent = CSS; document.head.appendChild(s); }
  let tAviso = null;
  function aviso(txt, ms) {
    let a = document.getElementById('lpdfAviso');
    if (!a) { a = document.createElement('div'); a.id = 'lpdfAviso'; a.className = 'lpdf-aviso'; a.setAttribute('role', 'status'); }
    const pai = (L.aberto && L.raiz) ? L.raiz : document.body; if (a.parentNode !== pai) pai.appendChild(a);
    a.textContent = txt; a.hidden = false; clearTimeout(tAviso); tAviso = setTimeout(() => { a.hidden = true; }, ms || 2600);
  }

  /* ------------------------------------------------------------------ teclas */
  function comboDoEvento(e) {
    let k = e.key;
    if (/^Digit[0-9]$/.test(e.code)) k = e.code.slice(5);
    else if (/^Numpad[0-9]$/.test(e.code)) k = e.code.slice(6);
    else if (e.code === 'NumpadAdd') k = '+'; else if (e.code === 'NumpadSubtract') k = '-';
    if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'].indexOf(k) >= 0) return null;
    if (k === ' ') k = 'Space';
    if (k.length === 1) k = k.toUpperCase();
    const p = [];
    if (e.ctrlKey || e.metaKey) p.push('Ctrl');
    if (e.altKey) p.push('Alt');
    if (e.shiftKey && !(k.length === 1 && !/[A-Z0-9]/.test(k) && k !== '?')) p.push('Shift');
    p.push(k);
    return p.join('+');
  }
  const normCombo = (c) => String(c || '').split('+').map((x) => (x.length === 1 ? x.toUpperCase() : x)).join('+');
  function acaoDaTecla(combo) {
    const c = normCombo(combo);
    for (const id of Object.keys(CFG.atalhos)) { if ((CFG.atalhos[id] || []).some((x) => normCombo(x) === c)) return id; }
    return null;
  }
  const nomeTecla = (c) => String(c).replace('ArrowRight', '→').replace('ArrowLeft', '←').replace('ArrowUp', '↑').replace('ArrowDown', '↓').replace('PageDown', 'Page Down').replace('PageUp', 'Page Up');

  /* =====================================================================
   * LEITOR
   * ===================================================================== */
  const L = {
    raiz: null, vista: null, cont: null, pdf: null, doc: null, est: null, paginas: [], zoom: 1, modoZoom: 'largura',
    ferramenta: null, slotAtivo: null, selId: null, pilhaDesfazer: [], pilhaRefazer: [], arquivo: null, aberto: false,
    abaLateral: 'marcacoes', renderFila: new Set(), renderAtivos: 0, gerador: 0, sujo: false
  };

  function montar() {
    if (L.raiz) return;
    instalarCss();
    const r = document.createElement('div'); r.className = 'lpdf'; r.hidden = true; r.id = 'lpdfRaiz';
    r.setAttribute('role', 'dialog'); r.setAttribute('aria-modal', 'true'); r.setAttribute('aria-label', 'Leitor de PDF');
    const b = (acao, icone, titulo, extra) => '<button type="button" class="lpdf-b ' + (extra || '') + '" data-acao="' + acao + '" title="' + esc(titulo) + '" aria-label="' + esc(titulo) + '">' + ico(icone) + '</button>';
    r.innerHTML =
      '<div class="lpdf-barra" id="lpdfBarra">' +
        b('fechar', 'voltar', 'Fechar o leitor') + b('barraLateral', 'lateral', 'Barra lateral (F7)') +
        '<div class="lpdf-tit" id="lpdfTit"></div>' +
        '<span class="lpdf-pag"><input id="lpdfPagIn" inputmode="numeric" aria-label="Página atual"><span id="lpdfPagTot">/ –</span></span>' +
        '<span class="lpdf-sep lpdf-ocultar-movel"></span>' +
        b('zoomMenos', 'menos', 'Diminuir zoom', 'lpdf-ocultar-movel') + '<span class="lpdf-zoom lpdf-ocultar-movel" id="lpdfZoom">100%</span>' + b('zoomMais', 'mais', 'Aumentar zoom', 'lpdf-ocultar-movel') + b('ajustarLargura', 'largura', 'Ajustar à largura', 'lpdf-ocultar-movel') +
        '<span class="lpdf-sep"></span>' +
        '<span id="lpdfFerr" style="display:inline-flex;gap:2px;flex-wrap:wrap"></span>' +
        '<span class="lpdf-sep"></span>' +
        b('desfazer', 'desfazer', 'Desfazer (Ctrl+Z)') + b('refazer', 'refazer', 'Refazer (Ctrl+Shift+Z)') +
        '<span class="lpdf-sep lpdf-ocultar-movel"></span>' +
        b('buscar', 'buscar', 'Buscar (Ctrl+F)', 'lpdf-ocultar-movel') + b('marcador', 'marcador', 'Marcador na página (Ctrl+B)', 'lpdf-ocultar-movel') +
        b('telaCheia', 'cheia', 'Tela cheia (F)') + b('atalhos', 'teclado', 'Atalhos e marcações (F1)') +
        '<span class="lpdf-status" id="lpdfStatus" aria-live="polite"></span>' +
      '</div>' +
      '<div class="lpdf-corpo">' +
        '<aside class="lpdf-lado" id="lpdfLado" hidden><div class="lpdf-abas" role="tablist">' +
          '<button type="button" role="tab" data-aba="marcacoes">Marcações</button><button type="button" role="tab" data-aba="revisoes">Revisões</button><button type="button" role="tab" data-aba="salvos">Salvos</button><button type="button" role="tab" data-aba="sumario">Sumário</button><button type="button" role="tab" data-aba="marcadores">Marcadores</button><button type="button" role="tab" data-aba="busca">Busca</button>' +
        '</div><div id="lpdfLadoCorpo" style="display:flex;flex-direction:column;flex:1;min-height:0"></div></aside>' +
        '<div class="lpdf-vista" id="lpdfVista" tabindex="0"><div class="lpdf-paginas" id="lpdfPaginas"></div></div>' +
      '</div>' +
      '<button type="button" class="lpdf-b lpdf-sairfoco" data-acao="telaCheia" title="Sair da tela cheia" aria-label="Sair da tela cheia" style="background:#15171c">' + ico('cheia') + '</button>' +
      '<div class="lpdf-pop" id="lpdfPopSel" hidden></div>' +
      '<div class="lpdf-pop" id="lpdfPopAn" hidden></div>' +
      '<div class="lpdf-crono" id="lpdfCrono" hidden role="timer" aria-live="off" title="Tempo efetivo de leitura deste PDF (arraste para mover)"><span class="lpdf-pt"></span><span id="lpdfCronoT">00:00:00</span><small id="lpdfCronoH"></small><button type="button" data-crono="pausa" aria-label="Pausar ou retomar o cronômetro">' + ico('pausa', 13) + '</button></div>' +
      '<div class="lpdf-pop" id="lpdfParado" data-parado-caixa role="dialog" aria-label="Tempo parado até pausar" hidden></div>';
    document.body.appendChild(r);
    L.raiz = r; L.vista = $('#lpdfVista', r); L.cont = $('#lpdfPaginas', r);
    ligarEventos();
  }
  function status(t) { const s = document.getElementById('lpdfStatus'); if (s) s.textContent = t || ''; }

  /* ------------------------------------------------------------------ barra de ferramentas */
  function desenharFerramentas() {
    const box = document.getElementById('lpdfFerr'); if (!box) return;
    let h = '<button type="button" class="lpdf-b" data-ferr="selecao" aria-pressed="' + (!L.ferramenta) + '" title="Seleção de texto (0)" aria-label="Seleção de texto">' + ico('selecao') + '</button>';
    CFG.slots.forEach((s, i) => {
      const t = TIPOS[s.tipo] || TIPOS.grifo;
      const ativo = L.slotAtivo === i;
      const tecla = (CFG.atalhos['slot' + (i + 1)] || [])[0] || '';
      h += '<button type="button" class="lpdf-b" data-slot="' + i + '" aria-pressed="' + ativo + '" title="' + esc(t.nome + ' ' + (NOMES_COR[s.cor] || '').toLowerCase() + (tecla ? ' (' + tecla + ')' : '')) + '" aria-label="' + esc(t.nome + ' ' + (NOMES_COR[s.cor] || '')) + '">' +
        '<span style="color:' + s.cor + ';display:inline-flex">' + ico(t.ic) + '</span><span class="lpdf-num">' + esc(tecla) + '</span></button>';
    });
    h += '<button type="button" class="lpdf-b" data-ferr="texto" aria-pressed="' + (L.ferramenta === 'texto') + '" title="Caixa de texto (T)" aria-label="Caixa de texto">' + ico('texto') + '</button>';
    h += '<button type="button" class="lpdf-b" data-ferr="borracha" aria-pressed="' + (L.ferramenta === 'borracha') + '" title="Borracha (E) — ou clique em cima do grifo" aria-label="Borracha">' + ico('borracha') + '</button>';
    h += '<button type="button" class="lpdf-b" data-acao="revisar" title="Marcar o trecho selecionado para revisar (R)" aria-label="Marcar para revisar"><span style="color:#F59E0B;display:inline-flex">' + ico('revisar') + '</span></button>';
    h += '<button type="button" class="lpdf-b" data-ferr="recorte" aria-pressed="' + (L.ferramenta === 'recorte') + '" title="Salvar uma área: clique na tabela/quadro ou arraste (S)" aria-label="Salvar uma área"><span style="color:#6EC1FF;display:inline-flex">' + ico('recorte') + '</span></button>';
    box.innerHTML = h;
    L.raiz.classList.toggle('desenho', L.ferramenta === 'caneta' || L.ferramenta === 'nota' || L.ferramenta === 'texto' || L.ferramenta === 'recorte');
    L.raiz.classList.toggle('borracha', L.ferramenta === 'borracha');
    const d = L.raiz.querySelector('[data-acao="desfazer"]'), r = L.raiz.querySelector('[data-acao="refazer"]');
    if (d) d.disabled = !L.pilhaDesfazer.length; if (r) r.disabled = !L.pilhaRefazer.length;
  }
  function estiloSlot(i) { return CFG.slots[i] || SLOTS_PADRAO[0]; }
  function definirFerramenta(f, slot) {
    L.ferramenta = f || null; L.slotAtivo = slot == null ? null : slot;
    desenharFerramentas();
    if (f) status(f === 'recorte' ? 'Salvar: clique na tabela ou no quadro, ou arraste a área' : f === 'borracha' ? 'Borracha: clique ou arraste sobre as marcações' : f === 'texto' ? 'Clique na página para escrever' : f === 'nota' ? 'Clique na página para colocar a nota' : f === 'caneta' ? 'Desenhe sobre a página' : 'Selecione o texto para marcar');
    else status('');
  }

  /* ------------------------------------------------------------------ abrir documento */
  async function abrir(opts) {
    montar();
    opts = opts || {};
    const docId = opts.docId || ('us-' + slug(opts.nome || 'documento'));
    if (L.aberto) { capturarPosicao(); await fecharDoc(); }
    L.raiz.hidden = false; L.aberto = true; document.documentElement.style.overflow = 'hidden';
    L.cont.innerHTML = ''; L.paginas = []; L.pilhaDesfazer = []; L.pilhaRefazer = []; L.selId = null; L.gerador++;
    const ger = L.gerador;
    definirFerramenta(null);
    const tit = document.getElementById('lpdfTit');
    tit.innerHTML = esc(opts.titulo || (opts.nome || '').replace(/\.pdf$/i, '')) + '<small>' + esc([opts.materia, opts.topico].filter(Boolean).join(' · ') || 'Leitor de PDF') + '</small>';
    const carr = document.createElement('div'); carr.className = 'lpdf-carregando'; carr.textContent = 'Abrindo o documento…'; L.vista.appendChild(carr);
    try {
      await carregarCfg();
      desenharFerramentas();
      /* estado: aparelho + nuvem */
      let est = await idbGet('estado', docId);
      const nuv = await nuvemLer(docId);
      est = mesclarEstado(est, nuv) || { docId, anotacoes: {}, posicao: {}, tempo: {}, historico: [] };
      est.docId = docId; est.nome = opts.nome || est.nome || docId; est.origem = opts.origem || est.origem || 'usuario';
      est.materia = opts.materia || est.materia || ''; est.topico = opts.topico || est.topico || ''; est.excluido = false;
      L.est = est; L.doc = opts;
      /* arquivo: fornecido → pasta → cache do aparelho → nuvem */
      let blob = opts.arquivo || null;
      if (!blob && typeof opts.obterArquivo === 'function') { try { blob = await opts.obterArquivo(); } catch (e) { console.warn('[Leitor] arquivo da pasta', e); } }
      if (!blob) blob = await idbGet('arquivos', docId);
      if (!blob && est.caminho_storage) { carr.textContent = 'Baixando da nuvem…'; blob = await nuvemBaixarPdf(est.caminho_storage); if (blob) idbPut('arquivos', docId, blob); }
      if (!blob) throw new Error('O arquivo não está neste aparelho nem na nuvem. Abra uma vez pelo computador onde está a pasta (Pendência de materiais) ou adicione o PDF na biblioteca.');
      if (ger !== L.gerador) return;
      const tamNuvem = nuv && nuv.caminho_storage ? Number(nuv.tamanho || 0) : 0;
      L.arquivo = blob; est.tamanho = blob.size;
      const lib = await pdfjs();
      const dados = new Uint8Array(await blob.arrayBuffer());
      L.pdf = await lib.getDocument({ data: dados, cMapUrl: PDFJS + 'cmaps/', cMapPacked: true, standardFontDataUrl: PDFJS + 'standard_fonts/', isEvalSupported: false }).promise;
      if (ger !== L.gerador) return;
      est.paginas = L.pdf.numPages;
      document.getElementById('lpdfPagTot').textContent = '/ ' + L.pdf.numPages;
      /* tamanhos de todas as páginas */
      const vps = [];
      for (let i = 1; i <= L.pdf.numPages; i++) { const p = await L.pdf.getPage(i); vps.push(p.getViewport({ scale: 1 })); if (ger !== L.gerador) return; }
      L.vps = vps;
      L.modoZoom = (est.posicao && est.posicao.modoZoom) || 'largura';
      L.zoom = Number((est.posicao && est.posicao.zoom) || 1);
      if (L.modoZoom === 'largura') L.zoom = zoomLargura();
      construirPaginas();
      carr.remove();
      /* continuar de onde parou */
      const pos = est.posicao || {};
      if (pos.pagina) irParaPagina(pos.pagina, pos.fracao || 0, true);
      atualizarPagina();
      salvarLocal();
      iniciarCronometro(); lerParadoPaizao();
      L.vista.focus({ preventScroll: true });
      if (pos.pagina > 1) aviso('Continuando da página ' + pos.pagina + (opts.metaTexto ? ' · ' + opts.metaTexto : ''), 4500);
      else if (opts.metaTexto) aviso(opts.metaTexto, 4500);
      avisarProgresso();
      /* garante o PDF na nuvem para abrir em qualquer aparelho */
      garantirNaNuvem(est, blob, tamNuvem);
      salvarNuvemDepois(400);
    } catch (e) {
      console.error('[Leitor]', e);
      carr.innerHTML = '<div style="max-width:440px;text-align:center;line-height:1.5;padding:20px">' + esc(e.message || String(e)) + '<br><br><button type="button" class="lpdf-btn" data-acao="fechar">Voltar</button></div>';
    }
  }
  async function garantirNaNuvem(est, blob, tamNuvem) {
    await idbPut('arquivos', est.docId, blob);
    if (!(await usuario())) { status('Salvo no aparelho'); return; }
    const p = caminhoStorage(est.docId);
    if (est.caminho_storage === p && (Number(tamNuvem || 0) === blob.size || Number(est.tamanhoNuvem || 0) === blob.size)) { status('Salvo'); return; }
    status('Enviando o PDF para a nuvem…');
    const ok = await nuvemEnviarPdf(est.docId, blob);
    if (ok && L.est === est) { est.caminho_storage = ok; est.tamanhoNuvem = blob.size; salvarLocal(); salvarNuvemDepois(100); status('PDF disponível em todos os aparelhos'); }
    else if (!ok) status('PDF salvo só no aparelho (sem conexão)');
  }

  function zoomLargura() {
    const w = Math.max(280, (L.vista.clientWidth || window.innerWidth) - 40);
    const base = L.vps && L.vps[0] ? L.vps[0].width : 612;
    return clamp(w / base, 0.3, 4);
  }
  function construirPaginas() {
    L.cont.innerHTML = '';
    L.paginas = L.vps.map((vp, i) => {
      const el = document.createElement('div'); el.className = 'lpdf-pg'; el.dataset.p = i + 1;
      el.style.width = Math.floor(vp.width * L.zoom) + 'px'; el.style.height = Math.floor(vp.height * L.zoom) + 'px';
      el.innerHTML = '<span class="lpdf-n">' + (i + 1) + '</span><div class="lpdf-anots"></div><div class="lpdf-capa"></div>';
      L.cont.appendChild(el);
      return { n: i + 1, el, renderZoom: 0, canvas: null, texto: null, tarefa: null };
    });
    document.getElementById('lpdfZoom').textContent = Math.round(L.zoom * 100) + '%';
    L.raiz.style.setProperty('--z', L.zoom);
    if (L.obs) L.obs.disconnect();
    L.obs = new IntersectionObserver((ents) => { ents.forEach((en) => { const pg = L.paginas[Number(en.target.dataset.p) - 1]; pg.visivel = en.isIntersecting; }); agendarRender(); }, { root: L.vista, rootMargin: '150% 0px' });
    L.paginas.forEach((pg) => { L.obs.observe(pg.el); desenharAnotacoesPagina(pg.n); });
    agendarRender();
  }
  let tRender = null;
  function agendarRender() { clearTimeout(tRender); tRender = setTimeout(renderVisiveis, 30); }
  function renderVisiveis() {
    if (!L.pdf) return;
    const vis = L.paginas.filter((p) => p.visivel);
    vis.forEach((p) => { if (p.renderZoom !== L.zoom) renderPagina(p); });
    /* libera memória das páginas distantes */
    const atual = paginaAtual();
    L.paginas.forEach((p) => { if (!p.visivel && p.canvas && Math.abs(p.n - atual) > 8) { p.canvas.remove(); p.canvas = null; if (p.texto) { p.texto.remove(); p.texto = null; } p.renderZoom = 0; } });
  }
  async function renderPagina(pg) {
    if (pg.renderando === L.zoom) return;
    pg.renderando = L.zoom;
    const z = L.zoom, ger = L.gerador;
    try {
      const page = await L.pdf.getPage(pg.n);
      if (ger !== L.gerador || z !== L.zoom) { pg.renderando = 0; return; }
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const vp = page.getViewport({ scale: z });
      const cv = document.createElement('canvas');
      cv.width = Math.floor(vp.width * dpr); cv.height = Math.floor(vp.height * dpr);
      const ctx = cv.getContext('2d', { alpha: false });
      await page.render({ canvasContext: ctx, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise;
      if (ger !== L.gerador || z !== L.zoom) { pg.renderando = 0; return; }
      if (pg.canvas) pg.canvas.remove();
      pg.el.insertBefore(cv, pg.el.firstChild); pg.canvas = cv;
      /* camada de texto (seleção) */
      const tl = document.createElement('div'); tl.className = 'textLayer';
      tl.style.setProperty('--scale-factor', vp.scale);
      const tc = await page.getTextContent();
      if (ger !== L.gerador || z !== L.zoom) { pg.renderando = 0; return; }
      const lib = window.pdfjsLib;
      const task = lib.renderTextLayer({ textContentSource: tc, container: tl, viewport: vp, textDivs: [] });
      await task.promise;
      const fim = document.createElement('div'); fim.className = 'endOfContent'; tl.appendChild(fim);
      if (pg.texto) pg.texto.remove();
      pg.el.insertBefore(tl, pg.el.querySelector('.lpdf-capa')); pg.texto = tl;
      await desenharLinks(pg, page);
      pg.renderZoom = z; pg.renderando = 0;
      if (L.busca && L.busca.termo) marcarAchadosPagina(pg);
    } catch (e) { pg.renderando = 0; if (!/cancel/i.test(String(e && e.message))) console.warn('[Leitor] render', pg.n, e); }
  }
  /* links do PDF (questões do TEC, sumário, referências internas): em %, valem para qualquer zoom */
  async function desenharLinks(pg, page) {
    if (pg.links) return;
    pg.links = true;
    let anots = [];
    try { anots = await page.getAnnotations({ intent: 'display' }); } catch (e) { anots = []; }
    const vp1 = L.vps[pg.n - 1];
    let h = '';
    anots.forEach((a, i) => {
      if (a.subtype !== 'Link' || !a.rect) return;
      const url = a.url || a.unsafeUrl || '';
      if (!url && !a.dest) return;
      const x0 = Math.min(a.rect[0], a.rect[2]), x1 = Math.max(a.rect[0], a.rect[2]), y0 = Math.min(a.rect[1], a.rect[3]), y1 = Math.max(a.rect[1], a.rect[3]);
      const vb = page.view || [0, 0, vp1.width, vp1.height];
      const W = vb[2] - vb[0], H = vb[3] - vb[1];
      const st = 'left:' + ((x0 - vb[0]) / W * 100) + '%;top:' + ((vb[3] - y1) / H * 100) + '%;width:' + ((x1 - x0) / W * 100) + '%;height:' + ((y1 - y0) / H * 100) + '%';
      if (url && /^(https?:|mailto:)/i.test(url)) h += '<a class="lpdf-link" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(/tecconcursos/i.test(url) ? 'Resolver no TEC: ' + url : url) + '" style="' + st + '"></a>';
      else if (a.dest) { (L.destinos = L.destinos || {})[pg.n + ':' + i] = a.dest; h += '<a class="lpdf-link" href="#" data-dest="' + pg.n + ':' + i + '" title="Ir para a seção" style="' + st + '"></a>'; }
    });
    if (!h) return;
    const box = document.createElement('div'); box.className = 'lpdf-links'; box.innerHTML = h;
    pg.el.insertBefore(box, pg.el.querySelector('.lpdf-capa'));
  }
  async function irDestino(chave) {
    const d0 = L.destinos && L.destinos[chave]; if (!d0 || !L.pdf) return;
    try {
      const d = typeof d0 === 'string' ? await L.pdf.getDestination(d0) : d0; if (!d) return;
      const idx = typeof d[0] === 'number' ? d[0] : await L.pdf.getPageIndex(d[0]);
      let fr = 0; const vp1 = L.vps[idx]; if (d[1] && d[1].name === 'XYZ' && d[3] != null && vp1) fr = clamp(1 - Number(d[3]) / vp1.height, 0, 1) - 0.02;
      irParaPagina(idx + 1, Math.max(0, fr));
    } catch (e) { console.warn('[Leitor] destino', e); }
  }
  function aplicarZoom(novo, modo) {
    if (!L.pdf) return;
    const pag = paginaAtual(), fr = fracaoPagina(pag);
    L.modoZoom = modo || 'manual';
    L.zoom = clamp(novo, 0.3, 5);
    L.paginas.forEach((pg, i) => { const vp = L.vps[i]; pg.el.style.width = Math.floor(vp.width * L.zoom) + 'px'; pg.el.style.height = Math.floor(vp.height * L.zoom) + 'px'; pg.el.querySelectorAll('.lpdf-caixa').forEach((c) => { c.style.fontSize = (Number(c.dataset.fs || 0.018) * vp.width * L.zoom) + 'px'; }); });
    document.getElementById('lpdfZoom').textContent = Math.round(L.zoom * 100) + '%';
    L.raiz.style.setProperty('--z', L.zoom);
    irParaPagina(pag, fr, true);
    agendarRender(); salvarPosicao();
  }

  /* ------------------------------------------------------------------ posição */
  function paginaAtual() {
    if (!L.paginas.length) return 1;
    const topo = L.vista.scrollTop + L.vista.clientHeight * 0.3;
    let lo = 0, hi = L.paginas.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (L.paginas[m].el.offsetTop <= topo) lo = m; else hi = m - 1; }
    return lo + 1;
  }
  function fracaoPagina(n) { const pg = L.paginas[n - 1]; if (!pg) return 0; return clamp((L.vista.scrollTop - pg.el.offsetTop + 10) / Math.max(1, pg.el.offsetHeight), 0, 1); }
  function irParaPagina(n, fr, instantaneo) {
    n = clamp(Math.round(Number(n) || 1), 1, L.paginas.length || 1);
    const pg = L.paginas[n - 1]; if (!pg) return;
    L.vista.scrollTo({ top: pg.el.offsetTop - 10 + (fr || 0) * pg.el.offsetHeight, behavior: instantaneo ? 'auto' : 'auto' });
    atualizarPagina();
  }
  function atualizarPagina() {
    const n = paginaAtual(); const inp = document.getElementById('lpdfPagIn');
    if (inp && document.activeElement !== inp) inp.value = n;
  }
  let tPos = null;
  function salvarPosicao() {
    clearTimeout(tPos);
    tPos = setTimeout(() => {
      if (!L.est || !L.pdf || !L.aberto || L.raiz.hidden) return;
      const n = paginaAtual();
      const mx = Math.max(n, Number((L.est.posicao || {}).max || 0));
      L.est.posicao = { pagina: n, max: mx, fracao: Math.round(fracaoPagina(n) * 1000) / 1000, zoom: Math.round(L.zoom * 1000) / 1000, modoZoom: L.modoZoom, ts: agora() };
      salvarLocal(); salvarNuvemDepois(4000);
      avisarProgresso();
    }, 500);
  }

  /* (Apostilas) progresso em tempo real para a aba Apostilas e o Cronograma */
  function avisarProgresso() {
    if (!L.est) return;
    try { window.dispatchEvent(new CustomEvent('leitor-pdf-progresso', { detail: { docId: L.est.docId, pagina: (L.est.posicao || {}).pagina, max: (L.est.posicao || {}).max, paginas: L.est.paginas, tempo: L.est.tempo, historico: L.est.historico } })); } catch (e) { /* ignora */ }
  }

  /* ------------------------------------------------------------------ salvar */
  function salvarLocal() { if (!L.est) return; L.est.ts = agora(); idbPut('estado', L.est.docId, JSON.parse(JSON.stringify(L.est))); }
  let tNuvem = null, gravandoNuvem = false;
  function salvarNuvemDepois(ms) {
    clearTimeout(tNuvem);
    tNuvem = setTimeout(async () => {
      if (!L.est) return;
      if (gravandoNuvem) { salvarNuvemDepois(800); return; }
      gravandoNuvem = true;
      const est = L.est;
      try {
        const n = await nuvemLer(est.docId);
        const m = mesclarEstado(est, n);
        const assin = (o) => Object.keys(o || {}).map((k) => k + ':' + (o[k] && o[k].ts)).sort().join('|');
        const mudouRemoto = n && assin(m.anotacoes) !== assin(est.anotacoes);
        if (L.est === est) { est.anotacoes = m.anotacoes; est.tempo = m.tempo; est.historico = m.historico; if (n && Number((n.posicao || {}).ts || 0) > Number((est.posicao || {}).ts || 0)) est.posicao = n.posicao; }
        const ok = await nuvemGravar(m);
        status(ok ? 'Salvo' : (cli() ? 'Salvo no aparelho (sem conexão)' : 'Salvo no aparelho'));
        if (mudouRemoto && L.est === est) { L.paginas.forEach((pg) => desenharAnotacoesPagina(pg.n)); }
      } finally { gravandoNuvem = false; }
    }, ms == null ? 1500 : ms);
  }
  function alterou(paginasAfetadas) {
    (paginasAfetadas || []).forEach((p) => desenharAnotacoesPagina(p));
    salvarLocal(); status('Salvando…'); salvarNuvemDepois(1500); desenharFerramentas(); if (L.abaLateral === 'marcacoes' || L.abaLateral === 'marcadores') desenharLateral();
  }

  /* ------------------------------------------------------------------ anotações: modelo e desfazer */
  const anotVivas = () => Object.values((L.est && L.est.anotacoes) || {}).filter((a) => a && !a.del);
  function aplicarMudancas(lista, registrar) {
    /* lista: [{id, antes, depois}] — antes/depois são o objeto completo (ou null = inexistente) */
    const pags = new Set();
    lista.forEach((m) => {
      const novo = m.depois ? Object.assign({}, m.depois, { ts: agora() }) : (m.antes ? Object.assign({}, m.antes, { del: true, ts: agora() }) : null);
      if (novo) L.est.anotacoes[m.id] = novo;
      if (m.antes) pags.add(m.antes.pag); if (m.depois) pags.add(m.depois.pag);
    });
    if (registrar !== false) { L.pilhaDesfazer.push(lista); if (L.pilhaDesfazer.length > 300) L.pilhaDesfazer.shift(); L.pilhaRefazer = []; }
    alterou(Array.from(pags));
  }
  function criarAnotacao(a) { a.id = a.id || uid8(); a.criado = agora(); aplicarMudancas([{ id: a.id, antes: null, depois: a }]); return a; }
  function alterarAnotacao(id, fn) {
    const atual = L.est.anotacoes[id]; if (!atual || atual.del) return;
    const antes = JSON.parse(JSON.stringify(atual)); const depois = JSON.parse(JSON.stringify(atual)); fn(depois);
    aplicarMudancas([{ id, antes, depois }]);
  }
  function removerAnotacao(id) { const a = L.est.anotacoes[id]; if (!a || a.del) return; if (L.selId === id) selecionarAnotacao(null); aplicarMudancas([{ id, antes: JSON.parse(JSON.stringify(a)), depois: null }]); }
  function desfazer() {
    const l = L.pilhaDesfazer.pop(); if (!l) { aviso('Nada para desfazer'); return; }
    selecionarAnotacao(null);
    aplicarMudancas(l.map((m) => ({ id: m.id, antes: m.depois, depois: m.antes })), false);
    L.pilhaRefazer.push(l); desenharFerramentas(); aviso('Desfeito');
  }
  function refazer() {
    const l = L.pilhaRefazer.pop(); if (!l) { aviso('Nada para refazer'); return; }
    selecionarAnotacao(null);
    aplicarMudancas(l, false); L.pilhaDesfazer.push(l); desenharFerramentas(); aviso('Refeito');
  }

  /* ------------------------------------------------------------------ anotações: desenho */
  function svgOndulado(cor) { return "url('data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 4" preserveAspectRatio="none"><path d="M0 3 Q2 0.6 4 3 T8 3" fill="none" stroke="' + cor + '" stroke-width="1.25"/></svg>').replace(/'/g, '%27') + "')"; }
  function desenharAnotacoesPagina(n) {
    const pg = L.paginas[n - 1]; if (!pg) return;
    const box = pg.el.querySelector('.lpdf-anots'); if (!box) return;
    pg.el.querySelectorAll('.lpdf-nota,.lpdf-caixa,.lpdf-obs,.lpdf-revtag,.lpdf-saltag').forEach((x) => x.remove());
    let h = '', svg = '';
    const vp = L.vps[n - 1];
    anotVivas().filter((a) => a.pag === n).sort((a, b) => (a.criado || 0) - (b.criado || 0)).forEach((a) => {
      const sel = L.selId === a.id ? ' sel' : '';
      if (TIPOS[a.tipo] && TIPOS[a.tipo].texto) {
        (a.rects || []).forEach((r) => {
          let st = 'left:' + (r[0] * 100) + '%;top:' + (r[1] * 100) + '%;width:' + (r[2] * 100) + '%;height:' + (r[3] * 100) + '%;--c:' + a.cor + ';';
          if (a.tipo === 'grifo') st += 'background:' + a.cor + ';opacity:' + (a.op || 0.45) + ';';
          if (a.tipo === 'ondulado') st += 'background-image:' + svgOndulado(a.cor) + ';';
          if (TEM_ESP[a.tipo]) st += '--e:' + espDe(a) + ';';
          h += '<div class="lpdf-a ' + a.tipo + sel + '" data-id="' + a.id + '" style="' + st + '"></div>';
        });
      } else if (a.tipo === 'revisao' && a.rects && a.rects.length) {
        /* trecho para revisar: barra laranja na margem esquerda do trecho */
        const y0 = Math.min.apply(null, a.rects.map((r) => r[1])), y1 = Math.max.apply(null, a.rects.map((r) => r[1] + r[3]));
        const x0 = Math.min.apply(null, a.rects.map((r) => r[0]));
        h += '<div class="lpdf-rev" style="left:' + Math.max(0.4, Math.min(x0 * 100 - 1.3, 6.5)) + '%;top:' + (y0 * 100) + '%;height:' + ((y1 - y0) * 100) + '%"></div>';
      } else if (a.tipo === 'recorte' && a.rects && a.rects[0]) {
        const r = a.rects[0];
        h += '<div class="lpdf-rec" style="left:' + (r[0] * 100) + '%;top:' + (r[1] * 100) + '%;width:' + (r[2] * 100) + '%;height:' + (r[3] * 100) + '%"></div>';
      } else if (a.tipo === 'caneta') {
        const pts = (a.pts || []).map((p) => (p[0] * vp.width).toFixed(1) + ',' + (p[1] * vp.height).toFixed(1)).join(' ');
        svg += '<polyline points="' + pts + '" fill="none" stroke="' + a.cor + '" stroke-width="' + espDe(a) + '" stroke-linecap="round" stroke-linejoin="round" opacity="' + (a.op || 1) + '"' + (sel ? ' stroke-dasharray="6 3"' : '') + '/>';
      }
    });
    box.innerHTML = h + (svg ? '<svg class="lpdf-svg" viewBox="0 0 ' + vp.width + ' ' + vp.height + '" preserveAspectRatio="none">' + svg + '</svg>' : '');
    /* notas, caixas de texto e marcadores de observação (clicáveis) */
    anotVivas().filter((a) => a.pag === n).forEach((a) => {
      if (a.tipo === 'nota') {
        const d = document.createElement('div'); d.className = 'lpdf-nota' + (L.selId === a.id ? ' sel' : ''); d.dataset.id = a.id;
        d.style.left = (a.x * 100) + '%'; d.style.top = (a.y * 100) + '%'; d.style.background = a.cor || '#FFE14D';
        d.title = a.nota || 'Nota'; d.innerHTML = ico('nota', 15); pg.el.appendChild(d);
      } else if (a.tipo === 'texto') {
        const d = document.createElement('div'); d.className = 'lpdf-caixa' + (L.selId === a.id ? ' sel' : ''); d.dataset.id = a.id;
        d.style.left = (a.x * 100) + '%'; d.style.top = (a.y * 100) + '%'; d.dataset.fs = a.fs || 0.018;
        d.style.fontSize = ((a.fs || 0.018) * vp.width * L.zoom) + 'px'; d.style.color = a.cor && a.cor !== '#FFE14D' ? a.cor : '#111';
        d.textContent = a.nota || ''; pg.el.appendChild(d);
      } else if (a.tipo === 'revisao' && a.rects && a.rects.length) {
        const x0 = Math.min.apply(null, a.rects.map((r) => r[0])), y0 = Math.min.apply(null, a.rects.map((r) => r[1]));
        const d = document.createElement('div'); d.className = 'lpdf-revtag' + (L.selId === a.id ? ' sel' : ''); d.dataset.id = a.id; d.textContent = 'REVISAR';
        d.title = (a.nota ? a.nota + ' · ' : '') + 'Trecho para revisar (clique para opções)';
        d.style.left = '0.5%'; d.style.top = (y0 * 100) + '%'; pg.el.appendChild(d);
      } else if (a.tipo === 'recorte' && a.rects && a.rects[0]) {
        const r = a.rects[0];
        const d = document.createElement('div'); d.className = 'lpdf-saltag' + (L.selId === a.id ? ' sel' : ''); d.dataset.id = a.id; d.textContent = 'SALVO';
        d.title = (a.nota ? a.nota + ' · ' : '') + 'Área salva (clique para opções)';
        d.style.left = (r[0] * 100) + '%'; d.style.top = (r[1] * 100) + '%'; pg.el.appendChild(d);
      } else if (a.nota && a.rects && a.rects.length) {
        const r = a.rects[a.rects.length - 1];
        const d = document.createElement('div'); d.className = 'lpdf-obs'; d.dataset.id = a.id; d.title = a.nota;
        d.style.left = ((r[0] + r[2]) * 100) + '%'; d.style.top = (r[1] * 100) + '%'; pg.el.appendChild(d);
      } else if (a.nota && a.tipo === 'caneta' && a.pts && a.pts.length) {
        const p = a.pts[a.pts.length - 1];
        const d = document.createElement('div'); d.className = 'lpdf-obs'; d.dataset.id = a.id; d.title = a.nota;
        d.style.left = (p[0] * 100) + '%'; d.style.top = (p[1] * 100) + '%'; pg.el.appendChild(d);
      }
    });
  }

  /* ------------------------------------------------------------------ grifo por palavra inteira (10/12/2026)
   * A seleção é estendida até o começo da primeira palavra e o fim da última. Atravessa os pedaços
   * (spans) da camada de texto do pdf.js quando estão colados na mesma linha, e trata o hífen
   * invisível (U+00AD) como parte da palavra. Letra a letra: Configurações › "Grifar por: letra",
   * ou segurar Alt ao selecionar. */
  const LETRA = /[\p{L}\p{N}\u00ad'’]/u;
  const ehLetra = (c) => !!c && LETRA.test(c);
  function nosDeTexto(camada) {
    const w = document.createTreeWalker(camada, NodeFilter.SHOW_TEXT, null); const out = []; let n;
    while ((n = w.nextNode())) { if (n.parentElement && n.parentElement.closest('.endOfContent')) continue; out.push(n); }
    return out;
  }
  function caixaDoNo(no) { const el = no.parentElement; return el ? el.getBoundingClientRect() : null; }
  /* dois pedaços continuam a mesma palavra se estão na mesma linha e praticamente encostados */
  function colados(a, b) {
    const ra = caixaDoNo(a), rb = caixaDoNo(b); if (!ra || !rb) return false;
    const alt = Math.max(2, Math.min(ra.height, rb.height));
    const mesmaLinha = Math.abs((ra.top + ra.bottom) / 2 - (rb.top + rb.bottom) / 2) < alt * 0.5;
    const gap = rb.left - ra.right;
    return mesmaLinha && gap < alt * 0.18 && gap > -alt * 0.6;
  }
  function pontoEmTexto(cont, off, fim) {
    if (cont.nodeType === 3) return [cont, off];
    const camada = cont.closest ? cont.closest('.textLayer') : null; if (!camada) return null;
    const nos = nosDeTexto(camada); if (!nos.length) return null;
    const br = document.createRange(); br.setStart(cont, off); br.collapse(true);
    if (!fim) { for (const n of nos) { if (br.comparePoint(n, n.data.length) === 1) return [n, 0]; } return null; }
    for (let i = nos.length - 1; i >= 0; i--) { const n = nos[i]; if (br.comparePoint(n, 0) === -1) return [n, n.data.length]; }
    return null;
  }
  function ajustarSelecaoPalavras(porLetra) {
    if (porLetra || CFG.grifo.modo === 'letra') return;
    const s = window.getSelection(); if (!s || s.isCollapsed || !s.rangeCount) return;
    const r = s.getRangeAt(0); if (!L.cont || !L.cont.contains(r.commonAncestorContainer)) return;
    const ini = pontoEmTexto(r.startContainer, r.startOffset, false), fim = pontoEmTexto(r.endContainer, r.endOffset, true);
    if (!ini || !fim) return;
    let [sn, so] = ini, [en, eo] = fim;
    const camadaI = sn.parentElement.closest('.textLayer'), camadaF = en.parentElement.closest('.textLayer');
    if (!camadaI || !camadaF) return;
    const nosI = nosDeTexto(camadaI), nosF = camadaF === camadaI ? nosI : nosDeTexto(camadaF);
    /* 1) descarta espaços nas pontas */
    let guarda = 0;
    while (guarda++ < 400) {
      if (so < sn.data.length && /\s/.test(sn.data[so])) { so++; continue; }
      if (so >= sn.data.length) { const i = nosI.indexOf(sn); if (i < 0 || i + 1 >= nosI.length || (sn === en)) break; sn = nosI[i + 1]; so = 0; continue; }
      break;
    }
    guarda = 0;
    while (guarda++ < 400) {
      if (eo > 0 && /\s/.test(en.data[eo - 1])) { eo--; continue; }
      if (eo <= 0) { const i = nosF.indexOf(en); if (i <= 0 || en === sn) break; en = nosF[i - 1]; eo = en.data.length; continue; }
      break;
    }
    /* 2) estende o começo para trás até o início da palavra */
    guarda = 0;
    while (guarda++ < 200) {
      if (so > 0 && ehLetra(sn.data[so - 1])) { so--; continue; }
      if (so === 0 && ehLetra(sn.data[0])) { const i = nosI.indexOf(sn); const ant = i > 0 ? nosI[i - 1] : null; if (ant && ant.data.length && ehLetra(ant.data[ant.data.length - 1]) && colados(ant, sn)) { sn = ant; so = ant.data.length; continue; } }
      break;
    }
    /* 3) estende o fim para a frente até o fim da palavra */
    guarda = 0;
    while (guarda++ < 200) {
      if (eo < en.data.length && ehLetra(en.data[eo])) { eo++; continue; }
      if (eo === en.data.length && en.data.length && ehLetra(en.data[en.data.length - 1])) { const i = nosF.indexOf(en); const prox = i >= 0 && i + 1 < nosF.length ? nosF[i + 1] : null; if (prox && prox.data.length && ehLetra(prox.data[0]) && colados(en, prox)) { en = prox; eo = 0; continue; } }
      break;
    }
    try {
      const nr = document.createRange(); nr.setStart(sn, so); nr.setEnd(en, eo);
      if (nr.collapsed || !nr.toString().trim()) return;
      if (nr.compareBoundaryPoints(Range.START_TO_START, r) === 0 && nr.compareBoundaryPoints(Range.END_TO_END, r) === 0) return;
      s.removeAllRanges(); s.addRange(nr);
    } catch (e) { /* mantém a seleção original */ }
  }

  /* ------------------------------------------------------------------ seleção de texto → retângulos */
  function selecaoAtual() {
    const s = window.getSelection(); if (!s || s.isCollapsed || !s.rangeCount) return null;
    const txt = semShy(s.toString()).replace(/\s+/g, ' ').trim(); if (!txt) return null;
    const range = s.getRangeAt(0);
    if (!L.cont.contains(range.commonAncestorContainer)) return null;
    const rects = Array.from(range.getClientRects()).filter((r) => r.width > 1 && r.height > 1);
    if (!rects.length) return null;
    const porPag = {};
    rects.forEach((r) => {
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const pg = L.paginas.find((p) => { const b = p.el.getBoundingClientRect(); return cx >= b.left && cx <= b.right && cy >= b.top && cy <= b.bottom; });
      if (!pg) return;
      const b = pg.el.getBoundingClientRect();
      (porPag[pg.n] = porPag[pg.n] || []).push([(r.left - b.left) / b.width, (r.top - b.top) / b.height, r.width / b.width, r.height / b.height]);
    });
    const res = [];
    Object.keys(porPag).forEach((p) => { res.push({ pag: Number(p), rects: unirLinhas(porPag[p]) }); });
    return res.length ? { texto: txt, partes: res, ultimo: rects[rects.length - 1] } : null;
  }
  function unirLinhas(rs) {
    rs.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    const linhas = [];
    rs.forEach((r) => {
      const cy = r[1] + r[3] / 2;
      const l = linhas.find((x) => Math.abs((x[1] + x[3] / 2) - cy) < Math.max(x[3], r[3]) * 0.55 && r[0] <= x[0] + x[2] + 0.03 && r[0] + r[2] >= x[0] - 0.03);
      if (l) { const x0 = Math.min(l[0], r[0]), y0 = Math.min(l[1], r[1]), x1 = Math.max(l[0] + l[2], r[0] + r[2]), y1 = Math.max(l[1] + l[3], r[1] + r[3]); l[0] = x0; l[1] = y0; l[2] = x1 - x0; l[3] = y1 - y0; }
      else linhas.push(r.slice());
    });
    return linhas.map((r) => r.map((v) => Math.round(v * 100000) / 100000));
  }
  function marcarSelecao(slotIdx) {
    ajustarSelecaoPalavras(L.ultimoAlt);
    const sel = selecaoAtual(); if (!sel) return false;
    const s = estiloSlot(slotIdx);
    const tipo = TIPOS[s.tipo] && TIPOS[s.tipo].texto ? s.tipo : 'grifo';
    const grupo = uid8(); const muds = [];
    sel.partes.forEach((p, i) => {
      const a = { id: grupo + (i ? '-' + i : ''), tipo, cor: s.cor, op: s.op, pag: p.pag, rects: p.rects, texto: sel.texto, criado: agora() };
      if (TEM_ESP[tipo]) a.esp = Number(s.esp) || ESP_PADRAO[tipo];
      muds.push({ id: a.id, antes: null, depois: a });
    });
    aplicarMudancas(muds);
    window.getSelection().removeAllRanges(); esconderPopSel();
    if (s.tipo === 'nota') { /* nota com seleção: grifo + observação */ selecionarAnotacao(muds[muds.length - 1].id); abrirPopAnotacao(muds[muds.length - 1].id, true); }
    marcarAtividade();
    return true;
  }

  /* ------------------------------------------------------------------ hit-test (clique em marcação) */
  const NAO_CLICA = { revisao: 1, recorte: 1, marcador: 1 };
  /* clique esquerdo apaga direto estes tipos (notas e caixas de texto abrem, para não perder o que foi escrito) */
  const APAGA_NO_CLIQUE = { grifo: 1, sublinhado: 1, ondulado: 1, tachado: 1, caneta: 1 };
  function pontoNaPagina(ev) {
    const pg = L.paginas.find((p) => { const b = p.el.getBoundingClientRect(); return ev.clientX >= b.left && ev.clientX <= b.right && ev.clientY >= b.top && ev.clientY <= b.bottom; });
    if (!pg) return null;
    const b = pg.el.getBoundingClientRect();
    return { pg, x: (ev.clientX - b.left) / b.width, y: (ev.clientY - b.top) / b.height, b };
  }
  function anotacaoNoPonto(p) {
    if (!p) return null;
    const vp = L.vps[p.pg.n - 1];
    const lista = anotVivas().filter((a) => a.pag === p.pg.n && !NAO_CLICA[a.tipo]).sort((a, b) => (b.criado || 0) - (a.criado || 0));
    for (const a of lista) {
      if (a.rects && a.rects.some((r) => p.x >= r[0] - 0.002 && p.x <= r[0] + r[2] + 0.002 && p.y >= r[1] - 0.004 && p.y <= r[1] + r[3] + 0.004)) return a;
      if (a.tipo === 'caneta' && a.pts) { const tol = 8 / (vp.width * L.zoom); if (a.pts.some((q) => Math.abs(q[0] - p.x) < tol && Math.abs(q[1] - p.y) < tol * vp.width / vp.height)) return a; }
    }
    return null;
  }
  function selecionarAnotacao(id) {
    const antes = L.selId; L.selId = id || null;
    const pags = new Set(); [antes, L.selId].forEach((x) => { const a = x && L.est && L.est.anotacoes[x]; if (a) pags.add(a.pag); });
    pags.forEach((p) => desenharAnotacoesPagina(p));
    if (!id) esconderPopAn();
  }

  /* ------------------------------------------------------------------ pop-ups */
  function posicionar(pop, x, y) {
    pop.hidden = false;
    const w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = clamp(x - w / 2, 6, window.innerWidth - w - 6) + 'px';
    pop.style.top = (y + h + 14 > window.innerHeight ? Math.max(6, y - h - 34) : y + 12) + 'px';
  }
  function mostrarPopSel(rect) {
    const pop = document.getElementById('lpdfPopSel');
    let h = '';
    CFG.slots.forEach((s, i) => {
      const t = TIPOS[s.tipo] || TIPOS.grifo; if (s.tipo === 'caneta') return;
      const tecla = (CFG.atalhos['slot' + (i + 1)] || [])[0] || '';
      h += '<button type="button" class="lpdf-b" data-pslot="' + i + '" title="' + esc(t.nome + (tecla ? ' (' + tecla + ')' : '')) + '" aria-label="' + esc(t.nome + ' ' + (NOMES_COR[s.cor] || '')) + '"><span style="color:' + s.cor + ';display:inline-flex">' + ico(t.ic, 16) + '</span><span class="lpdf-num">' + esc(tecla) + '</span></button>';
    });
    h += '<span class="lpdf-sep"></span><button type="button" class="lpdf-b" data-previsar="1" title="Marcar para revisar (R)"><span style="color:#F59E0B;display:inline-flex">' + ico('revisar', 16) + '</span>Revisar</button>';
    h += '<button type="button" class="lpdf-b" data-psalvar="1" title="Salvar este trecho na aba Salvos (S)"><span style="color:#6EC1FF;display:inline-flex">' + ico('recorte', 16) + '</span>Salvar</button>';
    h += '<button type="button" class="lpdf-b" data-pcopiar="1" title="Copiar (Ctrl+C)">Copiar</button>';
    pop.innerHTML = h; posicionar(pop, rect.left + rect.width / 2, rect.bottom);
  }
  function esconderPopSel() { const p = document.getElementById('lpdfPopSel'); if (p) p.hidden = true; }
  function esconderPopAn() { const p = document.getElementById('lpdfPopAn'); if (p) p.hidden = true; }
  function abrirPopAnotacao(id, focarObs, ev) {
    const a = L.est.anotacoes[id]; if (!a || a.del) return;
    const pop = document.getElementById('lpdfPopAn');
    const ehTexto = TIPOS[a.tipo] && TIPOS[a.tipo].texto;
    const interno = TIPOS[a.tipo] && TIPOS[a.tipo].interno;
    let h = '<div style="display:flex;gap:3px;align-items:center;flex-wrap:wrap;width:100%">';
    if (ehTexto) ['grifo', 'sublinhado', 'ondulado', 'tachado'].forEach((t) => { h += '<button type="button" class="lpdf-b" data-atipo="' + t + '" aria-pressed="' + (a.tipo === t) + '" title="' + TIPOS[t].nome + '">' + ico(TIPOS[t].ic, 16) + '</button>'; });
    if (interno) h += '<span class="lpdf-rot" style="font-weight:700;color:#e9ebef">' + (a.tipo === 'revisao' ? 'Trecho para revisar' : 'Área salva') + '</span>' + (a.tipo === 'recorte' ? '<button type="button" class="lpdf-b" data-lado-ver="1" title="Ver só os salvos">' + ico('olho', 16) + 'Ver salvos</button>' : '');
    else {
      h += '<span class="lpdf-sep"></span>';
      CORES.concat(['#DC1C28', '#1E6FD9']).filter((c, i, arr) => arr.indexOf(c) === i).forEach((c) => { h += '<button type="button" class="lpdf-sw" data-acor="' + c + '" aria-pressed="' + (norm(a.cor) === norm(c)) + '" style="background:' + c + '" title="' + esc(NOMES_COR[c] || c) + '" aria-label="Cor ' + esc(NOMES_COR[c] || c) + '"></button>'; });
    }
    if (TEM_ESP[a.tipo]) { h += '<span class="lpdf-sep"></span>'; ESPESSURAS.forEach((x) => { h += '<button type="button" class="lpdf-b" data-aesp="' + x[0] + '" aria-pressed="' + (Math.abs(espDe(a) - x[0]) < 0.01) + '" title="Espessura ' + x[1].toLowerCase() + '">' + x[1] + '</button>'; }); }
    if (a.tipo === 'grifo') h += '<span class="lpdf-sep"></span><button type="button" class="lpdf-b" data-aop="0.28" aria-pressed="' + ((a.op || 0.45) < 0.36) + '" title="Suave">Suave</button><button type="button" class="lpdf-b" data-aop="0.55" aria-pressed="' + ((a.op || 0.45) >= 0.36) + '" title="Forte">Forte</button>';
    if (a.tipo === 'texto') h += '<span class="lpdf-sep"></span><button type="button" class="lpdf-b" data-afs="-1" title="Diminuir letra">A−</button><button type="button" class="lpdf-b" data-afs="1" title="Aumentar letra">A+</button>';
    h += '<span style="flex:1"></span><button type="button" class="lpdf-b" data-aapagar="1" title="Remover (Delete)" aria-label="Remover marcação">' + ico('lixo', 16) + '</button><button type="button" class="lpdf-b" data-afechar="1" title="Fechar" aria-label="Fechar">' + ico('fechar', 16) + '</button></div>';
    const rot = a.tipo === 'texto' ? 'Texto da caixa' : a.tipo === 'nota' ? 'Nota' : a.tipo === 'recorte' ? 'Título do salvo (ex.: “Tabela de competência”)' : 'Observação (salva automaticamente)';
    h += '<div class="lpdf-rot" style="width:100%;padding-top:4px">' + rot + (a.texto ? ' · <span style="color:#c9cfd9">“' + esc(a.texto.slice(0, 90)) + (a.texto.length > 90 ? '…' : '') + '”</span>' : '') + '</div>';
    h += '<textarea id="lpdfObs" placeholder="Escreva aqui…">' + esc(a.nota || '') + '</textarea>';
    pop.innerHTML = h; pop.dataset.id = id;
    let x = window.innerWidth / 2, y = 120;
    const el = L.raiz.querySelector('[data-id="' + id + '"]');
    if (ev) { x = ev.clientX; y = ev.clientY; } else if (el) { const b = el.getBoundingClientRect(); x = b.left + b.width / 2; y = b.bottom; }
    posicionar(pop, x, y);
    if (focarObs) setTimeout(() => { const t = document.getElementById('lpdfObs'); if (t) { t.focus(); t.selectionStart = t.value.length; } }, 20);
  }

  /* ------------------------------------------------------------------ ações (teclado e botões) */
  function executar(acao, ev) {
    marcarAtividade();
    const m = /^slot(\d)$/.exec(acao);
    if (m) { usarSlot(Number(m[1]) - 1); return true; }
    switch (acao) {
      case 'selecao': definirFerramenta(null); return true;
      case 'caixaTexto': definirFerramenta(L.ferramenta === 'texto' ? null : 'texto'); return true;
      case 'borracha': definirFerramenta(L.ferramenta === 'borracha' ? null : 'borracha'); return true;
      case 'revisar': marcarRevisao(); return true;
      case 'recortar': if (selecaoAtual()) { salvarSelecao(); return true; } definirFerramenta(L.ferramenta === 'recorte' ? null : 'recorte'); return true;
      case 'abaRevisoes': abrirLateral('revisoes'); return true;
      case 'abaSalvos': abrirLateral('salvos'); return true;
      case 'desfazer': desfazer(); return true;
      case 'refazer': refazer(); return true;
      case 'apagar': if (L.selId) { removerAnotacao(L.selId); return true; } return false;
      case 'observacao': if (L.selId) { abrirPopAnotacao(L.selId, true); return true; } aviso('Clique numa marcação para escrever a observação'); return true;
      case 'corProx': if (L.selId) { alterarAnotacao(L.selId, (a) => { const i = CORES.indexOf(a.cor); a.cor = CORES[(i + 1) % CORES.length]; }); abrirPopAnotacao(L.selId); return true; } return false;
      case 'intensidade': if (L.selId) { alterarAnotacao(L.selId, (a) => { a.op = (a.op || 0.45) < 0.36 ? 0.55 : 0.28; }); return true; } return false;
      case 'copiar': { const s = window.getSelection(); if (s && !s.isCollapsed) return false; return false; }
      case 'proxPagina': irParaPagina(paginaAtual() + 1); return true;
      case 'pagAnterior': irParaPagina(paginaAtual() - 1); return true;
      case 'primeira': irParaPagina(1); return true;
      case 'ultima': irParaPagina(L.paginas.length); return true;
      case 'irPara': { const i = document.getElementById('lpdfPagIn'); if (L.raiz.classList.contains('foco')) { const v = prompt('Ir para a página (1–' + L.paginas.length + '):'); if (v) irParaPagina(v); } else { i.focus(); i.select(); } return true; }
      case 'rolarBaixo': L.vista.scrollBy({ top: 90 }); return true;
      case 'rolarCima': L.vista.scrollBy({ top: -90 }); return true;
      case 'marcador': alternarMarcador(); return true;
      case 'proxMarcacao': irMarcacao(1); return true;
      case 'marcacaoAnterior': irMarcacao(-1); return true;
      case 'zoomMais': aplicarZoom(L.zoom * 1.15); return true;
      case 'zoomMenos': aplicarZoom(L.zoom / 1.15); return true;
      case 'ajustarLargura': aplicarZoom(zoomLargura(), 'largura'); return true;
      case 'telaCheia': alternarTelaCheia(); return true;
      case 'barraLateral': alternarLateral(); return true;
      case 'barraFerramentas': L.raiz.classList.toggle('foco'); return true;
      case 'buscar': abrirLateral('busca'); setTimeout(() => { const b = document.getElementById('lpdfBuscaIn'); if (b) { b.focus(); b.select(); } }, 30); return true;
      case 'cronometro': CR.manual = !CR.manual; aviso(CR.manual ? 'Cronômetro pausado' : 'Cronômetro retomado'); desenharCrono(); return true;
      case 'mostrarCronometro': CFG.timer.visivel = !CFG.timer.visivel; salvarCfg(); desenharCrono(); return true;
      case 'atalhos': abrirConfig(); return true;
      case 'fechar': fechar(); return true;
    }
    return false;
  }
  function usarSlot(i) {
    const s = estiloSlot(i); if (!s) return;
    /* marcação selecionada: troca tipo/cor */
    if (L.selId && TIPOS[s.tipo] && TIPOS[s.tipo].texto) {
      const a = L.est.anotacoes[L.selId];
      if (a && TIPOS[a.tipo] && TIPOS[a.tipo].texto) { alterarAnotacao(L.selId, (x) => { x.tipo = s.tipo; x.cor = s.cor; x.op = s.op; }); return; }
    }
    /* texto selecionado: marca na hora */
    if (s.tipo !== 'caneta' && selecaoAtual()) { marcarSelecao(i); return; }
    /* nada selecionado: ativa/desativa a ferramenta */
    if (L.slotAtivo === i) { definirFerramenta(null); return; }
    definirFerramenta(TIPOS[s.tipo] && TIPOS[s.tipo].texto ? 'texto-marca' : s.tipo, i);
  }

  /* ------------------------------------------------------------------ apagar, revisar e salvar (10/12/2026) */
  function apagarComAviso(a) {
    selecionarAnotacao(null);
    /* o grifo feito numa seleção que atravessou páginas tem pedaços com o mesmo grupo: saem juntos */
    const grupo = String(a.id).split('-')[0];
    const pedacos = anotVivas().filter((x) => x.id === a.id || (String(x.id).split('-')[0] === grupo && x.tipo === a.tipo && x.texto === a.texto));
    aplicarMudancas(pedacos.map((x) => ({ id: x.id, antes: JSON.parse(JSON.stringify(x)), depois: null })));
    aviso((TIPOS[a.tipo] || {}).nome + ' apagado · Ctrl+Z desfaz');
    marcarAtividade();
  }
  function marcarRevisao() {
    ajustarSelecaoPalavras(L.ultimoAlt);
    const sel = selecaoAtual(); if (!sel) { aviso('Selecione o trecho e aperte R (ou “Revisar”)'); return false; }
    const grupo = uid8();
    aplicarMudancas(sel.partes.map((p, i) => ({ id: grupo + (i ? '-' + i : ''), antes: null, depois: { id: grupo + (i ? '-' + i : ''), tipo: 'revisao', cor: '#F59E0B', pag: p.pag, rects: p.rects, texto: sel.texto, criado: agora() } })));
    window.getSelection().removeAllRanges(); esconderPopSel();
    aviso('Marcado para revisar · aba Revisões (Shift+R)'); marcarAtividade();
    return true;
  }
  /* união dos retângulos com folga: a área inteira (todas as linhas) */
  function caixaDe(rects, folgaX, folgaY) {
    const x0 = Math.min.apply(null, rects.map((r) => r[0])), y0 = Math.min.apply(null, rects.map((r) => r[1]));
    const x1 = Math.max.apply(null, rects.map((r) => r[0] + r[2])), y1 = Math.max.apply(null, rects.map((r) => r[1] + r[3]));
    const a = clamp(x0 - folgaX, 0, 1), b = clamp(y0 - folgaY, 0, 1);
    return [a, b, clamp(x1 + folgaX, 0, 1) - a, clamp(y1 + folgaY, 0, 1) - b].map((v) => Math.round(v * 100000) / 100000);
  }
  function textoNaArea(pg, r) {
    if (!pg.texto) return '';
    const b = pg.el.getBoundingClientRect(); let out = ''; let ant = null;
    pg.texto.querySelectorAll('span').forEach((sp) => {
      const q = sp.getBoundingClientRect(); const cx = (q.left + q.width / 2 - b.left) / b.width, cy = (q.top + q.height / 2 - b.top) / b.height;
      if (!(cx >= r[0] && cx <= r[0] + r[2] && cy >= r[1] && cy <= r[1] + r[3]) || !sp.firstChild) return;
      out += (ant && colados(ant, sp.firstChild) ? '' : ' ') + sp.textContent; ant = sp.firstChild;
    });
    return semShy(out).replace(/\s+/g, ' ').trim();
  }
  function criarRecorte(pag, r, texto) {
    const a = criarAnotacao({ tipo: 'recorte', cor: '#2563a8', pag, rects: [r], texto: (texto || '').slice(0, 400) });
    aviso('Salvo · aba Salvos (Shift+S) · Ctrl+Z desfaz', 3500);
    if (!document.getElementById('lpdfLado').hidden && L.abaLateral === 'salvos') desenharLateral();
    return a;
  }
  function salvarSelecao() {
    ajustarSelecaoPalavras(L.ultimoAlt);
    const sel = selecaoAtual(); if (!sel) return false;
    sel.partes.forEach((p) => criarRecorte(p.pag, caixaDe(p.rects, 0.012, 0.006), sel.texto));
    window.getSelection().removeAllRanges(); esconderPopSel(); marcarAtividade();
    return true;
  }
  /* clique sem arrastar com a ferramenta Salvar: acha o bloco de texto (tabela, quadro, parágrafo) sob o clique */
  function blocoNoPonto(pg, x, y) {
    if (!pg.texto) return null;
    const b = pg.el.getBoundingClientRect(); const caixas = [];
    pg.texto.querySelectorAll('span').forEach((sp) => {
      if (!sp.textContent.trim()) return;
      const q = sp.getBoundingClientRect(); if (q.width < 1 || q.height < 1) return;
      caixas.push([(q.left - b.left) / b.width, (q.top - b.top) / b.height, (q.right - b.left) / b.width, (q.bottom - b.top) / b.height]);
    });
    if (!caixas.length) return null;
    /* linhas: pedaços com o mesmo centro vertical */
    caixas.sort((p, q) => (p[1] + p[3]) - (q[1] + q[3]));
    const linhas = [];
    caixas.forEach((c) => {
      const cy = (c[1] + c[3]) / 2, h = c[3] - c[1];
      const l = linhas.find((m) => Math.abs((m[1] + m[3]) / 2 - cy) < Math.max(h, m[3] - m[1]) * 0.45);
      if (l) { l[0] = Math.min(l[0], c[0]); l[1] = Math.min(l[1], c[1]); l[2] = Math.max(l[2], c[2]); l[3] = Math.max(l[3], c[3]); } else linhas.push(c.slice());
    });
    linhas.sort((p, q) => p[1] - q[1]);
    let semente = linhas.find((l) => y >= l[1] - 0.004 && y <= l[3] + 0.004);
    if (!semente) { semente = linhas.slice().sort((p, q) => Math.abs((p[1] + p[3]) / 2 - y) - Math.abs((q[1] + q[3]) / 2 - y))[0]; if (Math.abs((semente[1] + semente[3]) / 2 - y) > 0.03) return null; }
    const alturas = linhas.map((l) => l[3] - l[1]).sort((p, q) => p - q); const hMed = alturas[Math.floor(alturas.length / 2)] || 0.012;
    const lim = hMed * 1.05; const blk = semente.slice(); const usadas = new Set([semente]);
    let mudou = true;
    while (mudou) {
      mudou = false;
      linhas.forEach((l) => {
        if (usadas.has(l)) return;
        const sobrepoe = l[0] < blk[2] && l[2] > blk[0];
        const gap = l[1] >= blk[3] ? l[1] - blk[3] : blk[1] >= l[3] ? blk[1] - l[3] : 0;
        if (sobrepoe && gap <= lim) { usadas.add(l); blk[0] = Math.min(blk[0], l[0]); blk[1] = Math.min(blk[1], l[1]); blk[2] = Math.max(blk[2], l[2]); blk[3] = Math.max(blk[3], l[3]); mudou = true; }
      });
    }
    return ateMoldura(pg, caixaDe([[blk[0], blk[1], blk[2] - blk[0], blk[3] - blk[1]]], 0.012, 0.007));
  }
  /* se o bloco está dentro de um quadro/tabela com borda, estende a área até a borda (procura linhas no desenho da página) */
  function ateMoldura(pg, r) {
    const cv = pg.canvas; if (!cv) return r;
    try {
      const W = cv.width, H = cv.height, ctx = cv.getContext('2d', { willReadFrequently: true });
      const px = (f, tot) => clamp(Math.round(f * tot), 0, tot - 1);
      let x0 = px(r[0], W), y0 = px(r[1], H), x1 = px(r[0] + r[2], W), y1 = px(r[1] + r[3], H);
      const maxD = Math.round(0.035 * H);
      const escuro = (d, i) => (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) < 205;
      const linhaH = (y, a, b) => { if (y < 0 || y >= H || b <= a) return false; const d = ctx.getImageData(a, y, b - a, 1).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (escuro(d, i)) n++; return n / (b - a) > 0.85; };
      const linhaV = (x, a, b) => { if (x < 0 || x >= W || b <= a) return false; const d = ctx.getImageData(x, a, 1, b - a).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (escuro(d, i)) n++; return n / (b - a) > 0.85; };
      let topo = null, base = null, esq = null, dir = null;
      for (let y = y0; y >= Math.max(0, y0 - maxD); y--) if (linhaH(y, x0, x1)) { topo = y; break; }
      for (let y = y1; y <= Math.min(H - 1, y1 + maxD); y++) if (linhaH(y, x0, x1)) { base = y; break; }
      if (topo == null || base == null) return r; /* sem moldura em cima e embaixo: fica o bloco de texto */
      for (let x = x0; x >= Math.max(0, x0 - maxD); x--) if (linhaV(x, topo + 2, base - 2)) { esq = x; break; }
      for (let x = x1; x <= Math.min(W - 1, x1 + maxD * 4); x++) if (linhaV(x, topo + 2, base - 2)) { dir = x; break; }
      /* a moldura pode ser mais larga que o texto (tabela com coluna vazia): acompanha a linha de cima até onde ela vai */
      if (dir == null) { let x = x1; const d = ctx.getImageData(0, topo, W, 1).data; while (x < W - 1 && escuro(d, (x + 1) * 4)) x++; dir = x; }
      if (esq == null) { let x = x0; const d = ctx.getImageData(0, topo, W, 1).data; while (x > 0 && escuro(d, (x - 1) * 4)) x--; esq = x; }
      const f = 4; /* folga em pixels */
      const a = clamp((esq - f) / W, 0, 1), b = clamp((topo - f) / H, 0, 1);
      return [a, b, clamp((dir + f) / W, 0, 1) - a, clamp((base + f) / H, 0, 1) - b].map((v) => Math.round(v * 100000) / 100000);
    } catch (e) { return r; }
  }
  function iniciarRecorte(e, p) {
    const d = document.createElement('div'); d.className = 'lpdf-rec vivo'; p.pg.el.appendChild(d);
    L.recVivo = { id: e.pointerId, pg: p.pg, x0: p.x, y0: p.y, x1: p.x, y1: p.y, el: d };
    try { e.target.setPointerCapture(e.pointerId); } catch (x) { /* ignora */ }
    moverRecorte(e);
  }
  function moverRecorte(e) {
    const v = L.recVivo; const b = v.pg.el.getBoundingClientRect();
    v.x1 = clamp((e.clientX - b.left) / b.width, 0, 1); v.y1 = clamp((e.clientY - b.top) / b.height, 0, 1);
    const x = Math.min(v.x0, v.x1), y = Math.min(v.y0, v.y1);
    Object.assign(v.el.style, { left: x * 100 + '%', top: y * 100 + '%', width: Math.abs(v.x1 - v.x0) * 100 + '%', height: Math.abs(v.y1 - v.y0) * 100 + '%' });
  }
  function concluirRecorte(e) {
    const v = L.recVivo; L.recVivo = null; v.el.remove();
    const b = v.pg.el.getBoundingClientRect();
    const pequeno = Math.abs(v.x1 - v.x0) * b.width < 12 || Math.abs(v.y1 - v.y0) * b.height < 12;
    let r = pequeno ? blocoNoPonto(v.pg, v.x0, v.y0) : [Math.min(v.x0, v.x1), Math.min(v.y0, v.y1), Math.abs(v.x1 - v.x0), Math.abs(v.y1 - v.y0)].map((q) => Math.round(q * 100000) / 100000);
    if (!r) { aviso('Nenhum texto aqui. Arraste para desenhar a área que quer salvar.'); return; }
    criarRecorte(v.pg.n, r, textoNaArea(v.pg, r));
    definirFerramenta(null);
  }

  /* imagem de uma área salva, renderizada direto do PDF (nítida em qualquer tamanho) */
  async function imagemRecorte(a, largura) {
    const r = a.rects && a.rects[0]; if (!r || !L.pdf) return '';
    L.cacheImg = L.cacheImg || {};
    const chave = a.id + '@' + largura + '@' + r.join(',');
    if (L.cacheImg[chave]) return L.cacheImg[chave];
    const page = await L.pdf.getPage(a.pag); const v1 = page.getViewport({ scale: 1 });
    const esc2 = clamp(largura / Math.max(1, r[2] * v1.width), 0.4, 5);
    const vp = page.getViewport({ scale: esc2 });
    const cw = Math.max(1, Math.round(r[2] * vp.width)), ch = Math.max(1, Math.round(r[3] * vp.height));
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch);
    await page.render({ canvasContext: ctx, viewport: vp, transform: [1, 0, 0, 1, -r[0] * vp.width, -r[1] * vp.height] }).promise;
    const url = cv.toDataURL('image/png'); L.cacheImg[chave] = url; return url;
  }
  const salvosOrdenados = () => anotVivas().filter((a) => a.tipo === 'recorte').sort((a, b) => a.pag - b.pag || a.rects[0][1] - b.rects[0][1]);
  const tituloSalvo = (a) => a.nota || (a.texto ? a.texto.slice(0, 90) + (a.texto.length > 90 ? '…' : '') : 'Área salva');
  async function verSalvos() {
    const lista = salvosOrdenados(); if (!lista.length) { aviso('Nada salvo ainda. Aperte S e clique na tabela ou arraste a área.'); return; }
    let m = document.getElementById('lpdfSalvosVer');
    if (!m) {
      m = document.createElement('div'); m.id = 'lpdfSalvosVer'; m.className = 'lpdf-salvos'; L.raiz.appendChild(m);
      m.addEventListener('click', (e) => {
        if (e.target.closest('[data-sv-fechar]')) { m.hidden = true; return; }
        if (e.target.closest('[data-sv-imprimir]')) { imprimirSalvos(); return; }
        const it = e.target.closest('[data-sv-ir]'); if (it) { const a = L.est.anotacoes[it.dataset.svIr]; m.hidden = true; if (a) irParaPagina(a.pag, Math.max(0, a.rects[0][1] - 0.04)); }
      });
    }
    m.innerHTML = '<header><h2>Salvos · ' + esc(semShy(L.doc && (L.doc.titulo || L.doc.topico || L.doc.nome) || '')) + ' <small style="color:#8b93a3;font-weight:400">(' + lista.length + ')</small></h2><button type="button" class="lpdf-btn" data-sv-imprimir="1">' + ico('imprimir', 16) + 'Imprimir</button><button type="button" class="lpdf-btn pri" data-sv-fechar="1">Voltar ao PDF</button></header>' +
      lista.map((a) => '<div class="lpdf-salvo" data-sv-ir="' + a.id + '" title="Clique para ir a este ponto do PDF" style="cursor:pointer"><small>Pág. ' + a.pag + ' · ' + esc(tituloSalvo(a)) + '</small><img alt="" data-sv-img="' + a.id + '"></div>').join('');
    m.hidden = false;
    for (const a of lista) { const img = m.querySelector('[data-sv-img="' + a.id + '"]'); if (img) img.src = await imagemRecorte(a, 1400); }
  }
  async function imprimirSalvos() {
    const lista = salvosOrdenados(); if (!lista.length) { aviso('Nada salvo ainda'); return; }
    aviso('Preparando a impressão…', 6000);
    const imgs = []; for (const a of lista) imgs.push(await imagemRecorte(a, 1600));
    const tit = semShy((L.doc && (L.doc.titulo || L.doc.topico || L.doc.nome)) || 'Salvos').replace(/\.pdf$/i, '');
    const html = '<!doctype html><html><head><meta charset="utf-8"><title>Salvos · ' + esc(tit) + '</title><style>@page{size:A4;margin:12mm}body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#111}h1{font-size:15pt;margin:0 0 1mm}.sub{font-size:9pt;color:#555;margin:0 0 6mm}.it{break-inside:avoid;page-break-inside:avoid;margin:0 0 7mm}.it small{display:block;font-size:8.5pt;color:#555;margin:0 0 1.5mm}img{display:block;max-width:100%;max-height:255mm;border:0.3mm solid #bbb}</style></head><body><h1>' + esc(tit) + '</h1><p class="sub">Salvos para revisão · ' + lista.length + ' itens</p>' +
      lista.map((a, i) => '<div class="it"><small>Pág. ' + a.pag + ' · ' + esc(tituloSalvo(a)) + '</small><img src="' + imgs[i] + '"></div>').join('') + '</body></html>';
    const ifr = document.createElement('iframe'); ifr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(ifr);
    const d = ifr.contentWindow.document; d.open(); d.write(html); d.close();
    await Promise.all(Array.from(d.images).map((im) => im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; })));
    ifr.contentWindow.focus(); ifr.contentWindow.print();
    setTimeout(() => ifr.remove(), 60000);
  }
  /* Resumos de revisão achados no texto do PDF (título do quadro no fim de cada capítulo) */
  async function resumosDoPdf() {
    if (L.resumos) return L.resumos;
    const out = [];
    for (let i = 1; i <= L.pdf.numPages; i++) {
      let tc; try { tc = await (await L.pdf.getPage(i)).getTextContent(); } catch (e) { continue; }
      /* junta os pedaços (o título pode vir picado em sílabas) e guarda de que pedaço veio cada letra */
      let txt = ''; const dono = []; const iniLinha = [0];
      tc.items.forEach((it, k) => { const t = semShy(it.str || ''); for (let c = 0; c < t.length; c++) dono.push(k); txt += t; if (it.hasEOL) { txt += '\n'; dono.push(k); iniLinha.push(txt.length); } });
      const tn = norm(txt); const re = /resumo de revis/g; let m;
      while ((m = re.exec(tn))) {
        const linha = tn.lastIndexOf('\n', m.index) + 1;
        if (tn.slice(linha, m.index).trim()) continue; /* só quando abre a linha (é o título do quadro, não uma menção no meio do texto) */
        const fimLinha = tn.indexOf('\n', m.index); const tit = txt.slice(m.index, fimLinha < 0 ? m.index + 80 : Math.min(fimLinha, m.index + 80));
        const it = tc.items[dono[m.index]] || {}; const vp1 = L.vps[i - 1];
        const yTopo = it.transform ? clamp(1 - (it.transform[5] + (it.height || 10)) / vp1.height, 0, 1) : 0;
        out.push({ pag: i, y: yTopo, titulo: tit.replace(/\s+/g, ' ').trim() });
      }
    }
    L.resumos = out; return out;
  }

  /* ------------------------------------------------------------------ marcadores e navegação entre marcações */
  function alternarMarcador() {
    const n = paginaAtual();
    const ex = anotVivas().find((a) => a.tipo === 'marcador' && a.pag === n);
    if (ex) { removerAnotacao(ex.id); aviso('Marcador removido da página ' + n); }
    else { criarAnotacao({ tipo: 'marcador', pag: n, cor: '#DC1C28', texto: 'Página ' + n }); aviso('Marcador na página ' + n); }
  }
  function irMarcacao(dir) {
    const lista = anotVivas().filter((a) => !NAO_CLICA[a.tipo]).map((a) => ({ a, y: a.pag + ((a.rects && a.rects[0] && a.rects[0][1]) || a.y || (a.pts && a.pts[0] && a.pts[0][1]) || 0) })).sort((x, y) => x.y - y.y);
    if (!lista.length) { aviso('Nenhuma marcação neste documento'); return; }
    const n = paginaAtual(), atual = n + fracaoPagina(n) + 0.02;
    const alvo = dir > 0 ? (lista.find((x) => x.y > atual + 0.01) || lista[0]) : (lista.slice().reverse().find((x) => x.y < atual - 0.06) || lista[lista.length - 1]);
    irParaPagina(alvo.a.pag, Math.max(0, alvo.y - alvo.a.pag - 0.1));
    selecionarAnotacao(alvo.a.id);
  }

  /* ------------------------------------------------------------------ tela cheia */
  function alternarTelaCheia() {
    const emFoco = L.raiz.classList.contains('foco');
    if (!emFoco) {
      L.raiz.classList.add('foco');
      if (L.raiz.requestFullscreen && !document.fullscreenElement) L.raiz.requestFullscreen().catch(() => { /* iPhone: só o modo foco */ });
    } else {
      L.raiz.classList.remove('foco');
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    }
    setTimeout(() => { if (L.modoZoom === 'largura') aplicarZoom(zoomLargura(), 'largura'); posicionarCrono(); }, 260);
  }

  /* ------------------------------------------------------------------ barra lateral */
  function alternarLateral() { const l = document.getElementById('lpdfLado'); if (l.hidden) abrirLateral(L.abaLateral); else { l.hidden = true; posAjusteLargura(); } }
  function abrirLateral(aba) { const l = document.getElementById('lpdfLado'); L.abaLateral = aba || L.abaLateral; l.hidden = false; desenharLateral(); posAjusteLargura(); }
  function posAjusteLargura() { setTimeout(() => { if (L.modoZoom === 'largura' && L.pdf) aplicarZoom(zoomLargura(), 'largura'); }, 30); }
  async function desenharLateral() {
    const l = document.getElementById('lpdfLado'); if (!l || l.hidden) return;
    l.querySelectorAll('[data-aba]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.aba === L.abaLateral)));
    const c = document.getElementById('lpdfLadoCorpo');
    if (L.abaLateral === 'marcacoes') {
      const lista = anotVivas().filter((a) => !NAO_CLICA[a.tipo]).sort((a, b) => a.pag - b.pag || ((a.rects && a.rects[0] && a.rects[0][1]) || a.y || 0) - ((b.rects && b.rects[0] && b.rects[0][1]) || b.y || 0));
      c.innerHTML = '<div class="lpdf-lista">' + (lista.length ? lista.map((a) => '<button type="button" class="lpdf-item" data-ir="' + a.id + '"><small><span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:' + a.cor + ';margin-right:5px"></span>' + esc((TIPOS[a.tipo] || {}).nome || a.tipo) + ' · pág. ' + a.pag + '</small>' + esc((a.texto || (a.tipo === 'caneta' ? 'Desenho' : '')).slice(0, 160)) + (a.nota ? '<i>' + esc(a.nota.slice(0, 200)) + '</i>' : '') + '</button>').join('') : '<div class="lpdf-vazio">Nenhuma marcação ainda.<br>Selecione um trecho e aperte 1 a 9.</div>') + '</div>';
    } else if (L.abaLateral === 'revisoes') {
      const minhas = anotVivas().filter((a) => a.tipo === 'revisao').sort((a, b) => a.pag - b.pag || a.rects[0][1] - b.rects[0][1]);
      const vistos = new Set(); const minhasUnicas = minhas.filter((a) => { const g = String(a.id).split('-')[0]; if (vistos.has(g)) return false; vistos.add(g); return true; });
      const itemMeu = (a) => '<button type="button" class="lpdf-item" data-ir="' + a.id + '"><span class="lpdf-x" data-lado-x="' + a.id + '" title="Tirar da lista de revisão" aria-label="Tirar da lista de revisão">' + ico('fechar', 13) + '</span><small><span style="color:#F59E0B">■</span> Pág. ' + a.pag + '</small>' + esc((a.texto || '').slice(0, 170)) + (a.nota ? '<i>' + esc(a.nota.slice(0, 200)) + '</i>' : '') + '</button>';
      c.innerHTML = '<div class="lpdf-lista"><div class="lpdf-grp">Trechos que você marcou</div>' + (minhasUnicas.length ? minhasUnicas.map(itemMeu).join('') : '<div class="lpdf-vazio" style="padding:6px">Selecione um trecho e aperte <b>R</b> (ou “Revisar”).</div>') +
        '<div class="lpdf-grp">Resumos de revisão do PDF</div><div id="lpdfResumos"><div class="lpdf-vazio">Procurando…</div></div></div>';
      const rs = await resumosDoPdf(); const box = document.getElementById('lpdfResumos');
      if (box) box.innerHTML = rs.length ? rs.map((r) => '<button type="button" class="lpdf-item" data-irpy="' + r.pag + '|' + r.y.toFixed(4) + '"><small>Pág. ' + r.pag + '</small>' + esc(r.titulo) + '</button>').join('') : '<div class="lpdf-vazio" style="padding:6px">Este PDF não tem quadros “Resumo de revisão”.</div>';
    } else if (L.abaLateral === 'salvos') {
      const lista = salvosOrdenados();
      c.innerHTML = '<div class="lpdf-acoes"><button type="button" class="lpdf-btn" data-lado-ver="1">' + ico('olho', 16) + 'Ver só os salvos</button><button type="button" class="lpdf-btn" data-lado-imprimir="1">' + ico('imprimir', 16) + 'Imprimir</button></div>' +
        '<div class="lpdf-lista">' + (lista.length ? lista.map((a) => '<button type="button" class="lpdf-item" data-ir="' + a.id + '"><span class="lpdf-x" data-lado-x="' + a.id + '" title="Remover dos salvos" aria-label="Remover dos salvos">' + ico('lixo', 13) + '</span><small>Pág. ' + a.pag + '</small>' + esc(tituloSalvo(a)) + '<img class="lpdf-thumb" alt="" data-thumb="' + a.id + '"></button>').join('') : '<div class="lpdf-vazio">Nada salvo ainda.<br>Aperte <b>S</b> e clique numa tabela ou quadro (ou arraste a área). Também dá para selecionar um trecho e clicar em “Salvar”.</div>') + '</div>';
      for (const a of lista) { const img = c.querySelector('[data-thumb="' + a.id + '"]'); if (!img) break; img.src = await imagemRecorte(a, 520); }
    } else if (L.abaLateral === 'marcadores') {
      const lista = anotVivas().filter((a) => a.tipo === 'marcador').sort((a, b) => a.pag - b.pag);
      c.innerHTML = '<div class="lpdf-lista">' + (lista.length ? lista.map((a) => '<button type="button" class="lpdf-item" data-irpag="' + a.pag + '"><small>Marcador</small>Página ' + a.pag + '</button>').join('') : '<div class="lpdf-vazio">Nenhum marcador. Use Ctrl+B na página.</div>') + '</div>';
    } else if (L.abaLateral === 'sumario') {
      c.innerHTML = '<div class="lpdf-lista"><div class="lpdf-vazio">Lendo o sumário…</div></div>';
      let ol = null; try { ol = L.pdf && await L.pdf.getOutline(); } catch (e) { ol = null; }
      const itens = [];
      const percorrer = (arr, nv) => (arr || []).forEach((o) => { itens.push({ t: o.title, d: o.dest, nv }); percorrer(o.items, nv + 1); });
      percorrer(ol, 0);
      c.innerHTML = '<div class="lpdf-lista">' + (itens.length ? itens.map((o, i) => '<button type="button" class="lpdf-item" data-sum="' + i + '" style="margin-left:' + (o.nv * 12) + 'px;width:calc(100% - ' + (o.nv * 12) + 'px)">' + esc(o.t) + '</button>').join('') : '<div class="lpdf-vazio">Este PDF não tem sumário.</div>') + '</div>';
      L.sumario = itens;
    } else if (L.abaLateral === 'busca') {
      const b = L.busca || {};
      c.innerHTML = '<form class="lpdf-busca" id="lpdfBuscaF"><input type="search" id="lpdfBuscaIn" placeholder="Buscar no documento" value="' + esc(b.termo || '') + '" aria-label="Buscar no documento"><button type="submit" class="lpdf-btn">Buscar</button></form><div class="lpdf-lista" id="lpdfBuscaRes">' + (b.res ? htmlBusca(b) : '') + '</div>';
    }
  }
  async function irSumario(i) {
    const o = L.sumario && L.sumario[i]; if (!o || !o.d) return;
    try { let d = o.d; if (typeof d === 'string') d = await L.pdf.getDestination(d); if (!d) return; const idx = await L.pdf.getPageIndex(d[0]); irParaPagina(idx + 1); } catch (e) { console.warn(e); }
  }

  /* ------------------------------------------------------------------ busca */
  async function buscar(termo) {
    termo = String(termo || '').trim(); L.busca = { termo, res: [] };
    if (!termo || !L.pdf) { desenharLateral(); return; }
    const alvo = norm(termo); const res = [];
    const box = document.getElementById('lpdfBuscaRes'); if (box) box.innerHTML = '<div class="lpdf-vazio">Buscando…</div>';
    for (let i = 1; i <= L.pdf.numPages; i++) {
      if (!L.textos) L.textos = {};
      if (L.textos[i] == null) { try { const p = await L.pdf.getPage(i); const tc = await p.getTextContent(); L.textos[i] = semShy(tc.items.map((x) => x.str).join(' ')); } catch (e) { L.textos[i] = ''; } }
      const t = L.textos[i], tn = norm(t); let k = tn.indexOf(alvo), c = 0;
      while (k >= 0 && c < 20) { res.push({ pag: i, trecho: t.slice(Math.max(0, k - 40), k + alvo.length + 60) }); c++; k = tn.indexOf(alvo, k + alvo.length); }
      if (L.busca.termo !== termo) return;
    }
    L.busca.res = res;
    const b2 = document.getElementById('lpdfBuscaRes'); if (b2) b2.innerHTML = htmlBusca(L.busca);
    L.paginas.forEach((pg) => marcarAchadosPagina(pg));
    if (res.length) irParaPagina(res[0].pag);
  }
  function htmlBusca(b) {
    if (!b.res.length) return '<div class="lpdf-vazio">Nada encontrado para “' + esc(b.termo) + '”.</div>';
    return '<div class="lpdf-vazio" style="padding:4px 4px 8px;text-align:left">' + b.res.length + ' resultado(s)</div>' + b.res.slice(0, 300).map((r) => '<button type="button" class="lpdf-item" data-irpag="' + r.pag + '"><small>Página ' + r.pag + '</small>' + esc(r.trecho) + '</button>').join('');
  }
  function marcarAchadosPagina(pg) {
    if (!pg.texto) return;
    const alvo = L.busca && L.busca.termo ? norm(L.busca.termo) : '';
    pg.texto.querySelectorAll('span').forEach((s) => { s.classList.toggle('lpdf-achado', !!alvo && alvo.length > 1 && norm(s.textContent).includes(alvo)); });
  }

  /* =====================================================================
   * CRONÔMETRO INTELIGENTE
   * ===================================================================== */
  const CR = { ultimaAtiv: 0, tick: null, ultimoTick: 0, sessao: null, manual: false, rodando: false, salvoEm: 0 };
  function marcarAtividade() { CR.ultimaAtiv = agora(); }
  function iniciarCronometro() {
    CR.ultimaAtiv = agora(); CR.ultimoTick = agora(); CR.manual = false;
    CR.sessao = { id: uid8(), ini: agora(), fim: agora(), ms: 0, pIni: paginaAtual(), pFim: paginaAtual(), dev: dispositivo() };
    clearInterval(CR.tick); CR.tick = setInterval(tickCrono, 1000);
    desenharCrono(); posicionarCrono();
  }
  function tickCrono() {
    if (!L.aberto || !L.est) return;
    const t = agora(); const dt = Math.min(2000, t - CR.ultimoTick); CR.ultimoTick = t;
    const ocioso = tempoParado() * 1000;
    CR.rodando = !CR.manual && document.visibilityState === 'visible' && (t - CR.ultimaAtiv) <= ocioso;
    if (CR.rodando && dt > 0) {
      const dia = hojeISO(), dev = dispositivo();
      L.est.tempo = L.est.tempo || {}; L.est.tempo[dia] = L.est.tempo[dia] || {};
      L.est.tempo[dia][dev] = Number(L.est.tempo[dia][dev] || 0) + dt;
      CR.sessao.ms += dt; CR.sessao.fim = t; CR.sessao.pFim = paginaAtual();
      if (t - CR.salvoEm > 15000) { CR.salvoEm = t; registrarSessao(); salvarLocal(); salvarNuvemDepois(2000); }
    }
    desenharCrono();
  }
  function registrarSessao() {
    if (!CR.sessao || CR.sessao.ms < 1000 || !L.est) return;
    L.est.historico = (L.est.historico || []).filter((h) => h.id !== CR.sessao.id);
    L.est.historico.unshift(Object.assign({}, CR.sessao)); if (L.est.historico.length > 300) L.est.historico.length = 300;
  }
  function desenharCrono() {
    const c = document.getElementById('lpdfCrono'); if (!c || !L.est) return;
    c.hidden = !CFG.timer.visivel || !L.aberto;
    c.classList.toggle('on', CR.rodando); c.classList.toggle('manual', CR.manual);
    const total = somaTempo(L.est.tempo), hoje = somaTempo(L.est.tempo, hojeISO());
    document.getElementById('lpdfCronoT').textContent = fmtTempo(total);
    document.getElementById('lpdfCronoH').textContent = 'hoje ' + fmtTempo(hoje, true);
    c.title = 'Tempo efetivo de leitura deste PDF — total ' + fmtTempo(total) + ' · hoje ' + fmtTempo(hoje) + ' · nesta sessão ' + fmtTempo(CR.sessao ? CR.sessao.ms : 0) + (CR.manual ? ' (pausado por você)' : CR.rodando ? ' (contando)' : ' (pausado: sem interação)') + '. Pausa depois de ' + fmtParado(tempoParado()) + ' parado — clique para mudar. Arraste para mover.';
    const bt = c.querySelector('[data-crono]'); if (bt) bt.innerHTML = ico(CR.manual ? 'play' : 'pausa', 13);
    /* nunca sai da tela (o texto pode crescer) */
    if (!c.hidden && !c.classList.contains('arr') && (c.offsetLeft + c.offsetWidth > window.innerWidth - 2 || c.offsetTop + c.offsetHeight > window.innerHeight - 2)) posicionarCrono();
  }
  function posicionarCrono() {
    const c = document.getElementById('lpdfCrono'); if (!c) return;
    c.hidden = !CFG.timer.visivel || !L.aberto;
    const pp = document.getElementById('lpdfParado'); if (pp) pp.hidden = true;
    const w = c.offsetWidth || 170, h = c.offsetHeight || 32;
    let x = CFG.timer.x, y = CFG.timer.y;
    if (x == null || y == null) { x = 1; y = 1; } /* padrão: canto inferior direito */
    c.style.left = Math.round(clamp(x, 0, 1) * (window.innerWidth - w - 12) + 6) + 'px';
    c.style.top = Math.round(clamp(y, 0, 1) * (window.innerHeight - h - 12) + 6) + 'px';
  }
  function ligarArrasteCrono() {
    const c = document.getElementById('lpdfCrono');
    let ini = null;
    c.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; ini = { x: e.clientX, y: e.clientY, l: c.offsetLeft, t: c.offsetTop, mov: false }; c.setPointerCapture(e.pointerId); c.classList.add('arr'); });
    c.addEventListener('pointermove', (e) => {
      if (!ini) return; const dx = e.clientX - ini.x, dy = e.clientY - ini.y; if (Math.abs(dx) + Math.abs(dy) > 3) { ini.mov = true; const pp = document.getElementById('lpdfParado'); if (pp) pp.hidden = true; }
      c.style.left = clamp(ini.l + dx, 0, window.innerWidth - c.offsetWidth) + 'px'; c.style.top = clamp(ini.t + dy, 0, window.innerHeight - c.offsetHeight) + 'px';
    });
    const fim = (e) => {
      if (!ini) return; c.classList.remove('arr');
      if (!ini.mov && e.type === 'pointerup') alternarParado(); /* clique sem arrastar: escolher o tempo parado */
      if (ini.mov) { CFG.timer.x = clamp((c.offsetLeft - 6) / Math.max(1, window.innerWidth - c.offsetWidth - 12), 0, 1); CFG.timer.y = clamp((c.offsetTop - 6) / Math.max(1, window.innerHeight - c.offsetHeight - 12), 0, 1); salvarCfg(); }
      ini = null;
    };
    c.addEventListener('pointerup', fim); c.addEventListener('pointercancel', fim);
    c.querySelector('[data-crono]').addEventListener('click', () => executar('cronometro'));
  }

  /* =====================================================================
   * EVENTOS
   * ===================================================================== */
  function ligarEventos() {
    const R = L.raiz;
    ligarArrasteCrono();
    /* atividade (cronômetro) */
    ['mousemove', 'wheel', 'pointerdown', 'touchstart', 'keydown'].forEach((t) => R.addEventListener(t, marcarAtividade, { passive: true }));
    L.vista.addEventListener('scroll', () => { marcarAtividade(); atualizarPagina(); salvarPosicao(); agendarRender(); esconderPopSel(); }, { passive: true });
    document.addEventListener('selectionchange', () => { if (L.aberto) marcarAtividade(); });
    window.addEventListener('resize', () => { if (!L.aberto) return; posicionarCrono(); if (L.modoZoom === 'largura') { clearTimeout(L.tRes); L.tRes = setTimeout(() => aplicarZoom(zoomLargura(), 'largura'), 150); } });
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && L.raiz.classList.contains('foco')) { L.raiz.classList.remove('foco'); setTimeout(() => { if (L.modoZoom === 'largura') aplicarZoom(zoomLargura(), 'largura'); posicionarCrono(); }, 200); } });
    window.addEventListener('beforeunload', () => { if (L.aberto) { registrarSessao(); salvarLocal(); } });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && L.aberto) { registrarSessao(); salvarLocal(); salvarNuvemDepois(0); } });

    /* botões */
    R.addEventListener('click', (e) => {
      const lk = e.target.closest('[data-dest]'); if (lk) { e.preventDefault(); irDestino(lk.dataset.dest); return; }
      const ac = e.target.closest('[data-acao]'); if (ac && R.contains(ac)) { executar(ac.dataset.acao); return; }
      const sl = e.target.closest('[data-slot]'); if (sl) { usarSlot(Number(sl.dataset.slot)); return; }
      const fr = e.target.closest('[data-ferr]'); if (fr) { const f = fr.dataset.ferr; executar(f === 'selecao' ? 'selecao' : f === 'texto' ? 'caixaTexto' : f === 'recorte' ? 'recortar' : 'borracha'); return; }
      if (e.target.closest('[data-previsar]')) { marcarRevisao(); return; }
      if (e.target.closest('[data-psalvar]')) { salvarSelecao(); return; }
      if (e.target.closest('[data-lado-ver]')) { verSalvos(); return; }
      if (e.target.closest('[data-lado-imprimir]')) { imprimirSalvos(); return; }
      const lx = e.target.closest('[data-lado-x]'); if (lx) { e.stopPropagation(); removerAnotacao(lx.dataset.ladoX); aviso('Removido · Ctrl+Z desfaz'); return; }
      const ry = e.target.closest('[data-irpy]'); if (ry) { const [pg, y] = ry.dataset.irpy.split('|'); irParaPagina(Number(pg), Math.max(0, Number(y) - 0.03)); if (window.innerWidth < 760) document.getElementById('lpdfLado').hidden = true; return; }
      const ps = e.target.closest('[data-pslot]'); if (ps) { marcarSelecao(Number(ps.dataset.pslot)); return; }
      if (e.target.closest('[data-pcopiar]')) { copiarSelecao(); return; }
      const ab = e.target.closest('[data-aba]'); if (ab) { L.abaLateral = ab.dataset.aba; desenharLateral(); return; }
      const ir = e.target.closest('[data-ir]'); if (ir) { const a = L.est.anotacoes[ir.dataset.ir]; if (a) { irParaPagina(a.pag, Math.max(0, ((a.rects && a.rects[0] && a.rects[0][1]) || a.y || 0) - 0.1)); selecionarAnotacao(a.id); if (window.innerWidth < 760) document.getElementById('lpdfLado').hidden = true; else setTimeout(() => abrirPopAnotacao(a.id), 60); } return; }
      const ip = e.target.closest('[data-irpag]'); if (ip) { irParaPagina(Number(ip.dataset.irpag)); if (window.innerWidth < 760) document.getElementById('lpdfLado').hidden = true; return; }
      const sm = e.target.closest('[data-sum]'); if (sm) { irSumario(Number(sm.dataset.sum)); return; }
      /* pop-up da marcação */
      const pop = e.target.closest('#lpdfPopAn');
      if (pop) {
        const id = pop.dataset.id;
        const t = e.target.closest('[data-atipo]'); if (t) { alterarAnotacao(id, (a) => { a.tipo = t.dataset.atipo; if (a.tipo === 'grifo' && !a.op) a.op = 0.45; if (TEM_ESP[a.tipo] && !a.esp) a.esp = ESP_PADRAO[a.tipo]; }); abrirPopAnotacao(id); return; }
        const cr = e.target.closest('[data-acor]'); if (cr) { alterarAnotacao(id, (a) => { a.cor = cr.dataset.acor; }); abrirPopAnotacao(id); return; }
        const ae = e.target.closest('[data-aesp]'); if (ae) { alterarAnotacao(id, (a) => { a.esp = Number(ae.dataset.aesp); }); abrirPopAnotacao(id); return; }
        const op = e.target.closest('[data-aop]'); if (op) { alterarAnotacao(id, (a) => { a.op = Number(op.dataset.aop); }); abrirPopAnotacao(id); return; }
        const fs = e.target.closest('[data-afs]'); if (fs) { alterarAnotacao(id, (a) => { a.fs = clamp((a.fs || 0.018) + Number(fs.dataset.afs) * 0.003, 0.008, 0.06); }); abrirPopAnotacao(id); return; }
        if (e.target.closest('[data-aapagar]')) { removerAnotacao(id); return; }
        if (e.target.closest('[data-afechar]')) { selecionarAnotacao(null); return; }
      }
    });
    /* observação: salva enquanto digita (um único passo de desfazer por edição) */
    R.addEventListener('input', (e) => {
      if (e.target.id !== 'lpdfObs') return;
      const pop = document.getElementById('lpdfPopAn'); const id = pop.dataset.id; const a = L.est.anotacoes[id]; if (!a) return;
      if (!pop.__antes || pop.__antes.id !== id) pop.__antes = JSON.parse(JSON.stringify(a));
      a.nota = e.target.value; a.ts = agora();
      clearTimeout(pop.__t); pop.__t = setTimeout(() => {
        const antes = pop.__antes; pop.__antes = null;
        const depois = JSON.parse(JSON.stringify(L.est.anotacoes[id]));
        if (antes && antes.nota !== depois.nota) { L.pilhaDesfazer.push([{ id, antes, depois }]); L.pilhaRefazer = []; }
        if (!depois.nota && depois.tipo === 'texto') { removerAnotacao(id); return; }
        alterou([depois.pag]);
      }, 700);
    });
    document.getElementById('lpdfPagIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') { irParaPagina(e.target.value); L.vista.focus(); } if (e.key === 'Escape') { e.target.blur(); L.vista.focus(); } e.stopPropagation(); });
    R.addEventListener('submit', (e) => { if (e.target.id === 'lpdfBuscaF') { e.preventDefault(); buscar(document.getElementById('lpdfBuscaIn').value); } });

    /* seleção de texto e cliques nas páginas */
    L.cont.addEventListener('mousedown', (e) => { const tl = e.target.closest('.textLayer'); if (tl) tl.classList.add('selecting'); });
    document.addEventListener('mouseup', () => { if (L.cont) L.cont.querySelectorAll('.textLayer.selecting').forEach((t) => t.classList.remove('selecting')); });
    L.cont.addEventListener('pointerdown', (e) => { L.downXY = [e.clientX, e.clientY]; L.ultimoAlt = !!e.altKey; }, true);
    L.cont.addEventListener('pointerup', (e) => {
      if (L.ignorarUp) { L.ignorarUp = false; return; }
      if (!L.aberto || e.button !== 0 || L.raiz.classList.contains('desenho') || L.raiz.classList.contains('borracha')) return;
      if (e.target.closest('.lpdf-link')) return; /* o link abre normalmente */
      const arrastou = L.downXY && (Math.abs(e.clientX - L.downXY[0]) + Math.abs(e.clientY - L.downXY[1]) > 6);
      L.ultimoAlt = !!e.altKey;
      setTimeout(() => {
        ajustarSelecaoPalavras(e.altKey);
        const sel = selecaoAtual();
        if (sel) {
          selecionarAnotacao(null);
          if (L.ferramenta === 'texto-marca' && L.slotAtivo != null) { marcarSelecao(L.slotAtivo); return; }
          const r = sel.ultimo; mostrarPopSel(r); return;
        }
        esconderPopSel();
        /* clique simples: seleciona marcação sob o cursor */
        const alvo = e.target.closest('.lpdf-nota,.lpdf-caixa,.lpdf-obs,.lpdf-revtag,.lpdf-saltag');
        if (alvo) { selecionarAnotacao(alvo.dataset.id); abrirPopAnotacao(alvo.dataset.id, !alvo.classList.contains('lpdf-nota'), e); return; }
        const a = anotacaoNoPonto(pontoNaPagina(e));
        if (a && !arrastou && CFG.clique === 'apagar' && APAGA_NO_CLIQUE[a.tipo]) { apagarComAviso(a); return; }
        if (a) { selecionarAnotacao(a.id); abrirPopAnotacao(a.id, false, e); }
        else if (L.selId) selecionarAnotacao(null);
      }, 10);
    });
    /* botão direito em cima da marcação: opções (cor, tipo, espessura, observação) */
    L.cont.addEventListener('contextmenu', (e) => {
      if (L.raiz.classList.contains('desenho')) return;
      const a = anotacaoNoPonto(pontoNaPagina(e)); if (!a) return;
      e.preventDefault(); esconderPopSel(); selecionarAnotacao(a.id); abrirPopAnotacao(a.id, false, e);
    });
    /* toque longo / clique em nota, caixa ou observação (camadas com eventos) */
    L.cont.addEventListener('dblclick', (e) => { const c = e.target.closest('.lpdf-caixa'); if (c) { selecionarAnotacao(c.dataset.id); abrirPopAnotacao(c.dataset.id, true, e); } });

    /* capa: caneta, nota, caixa de texto, borracha */
    let traco = null;
    L.cont.addEventListener('pointerdown', (e) => {
      if (!e.target.classList.contains('lpdf-capa')) return;
      const p = pontoNaPagina(e); if (!p) return;
      e.preventDefault(); marcarAtividade(); L.ignorarUp = true;
      if (L.ferramenta === 'borracha') { const a = anotacaoNoPonto(p); if (a) removerAnotacao(a.id); L.apagando = e.pointerId; try { e.target.setPointerCapture(e.pointerId); } catch (x) { /* ignora */ } return; }
      if (L.ferramenta === 'recorte') { iniciarRecorte(e, p); return; }
      if (L.ferramenta === 'nota') { const s = estiloSlot(L.slotAtivo != null ? L.slotAtivo : 7); const a = criarAnotacao({ tipo: 'nota', pag: p.pg.n, x: p.x, y: p.y, cor: s.cor, nota: '' }); definirFerramenta(null); selecionarAnotacao(a.id); abrirPopAnotacao(a.id, true, e); return; }
      if (L.ferramenta === 'texto') { const a = criarAnotacao({ tipo: 'texto', pag: p.pg.n, x: p.x, y: p.y, cor: '#111111', fs: 0.018, nota: 'Texto' }); definirFerramenta(null); selecionarAnotacao(a.id); abrirPopAnotacao(a.id, true, e); setTimeout(() => { const t = document.getElementById('lpdfObs'); if (t) t.select(); }, 40); return; }
      if (L.ferramenta === 'caneta') {
        const s = estiloSlot(L.slotAtivo != null ? L.slotAtivo : 8);
        traco = { pg: p.pg, b: p.b, pts: [[p.x, p.y]], cor: s.cor, op: s.op, esp: Number(s.esp) || ESP_PADRAO.caneta, id: e.pointerId };
        e.target.setPointerCapture(e.pointerId);
        const vp = L.vps[p.pg.n - 1];
        const box = p.pg.el.querySelector('.lpdf-anots');
        traco.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); traco.svg.setAttribute('class', 'lpdf-svg'); traco.svg.setAttribute('viewBox', '0 0 ' + vp.width + ' ' + vp.height); traco.svg.setAttribute('preserveAspectRatio', 'none');
        traco.pl = document.createElementNS('http://www.w3.org/2000/svg', 'polyline'); traco.pl.setAttribute('fill', 'none'); traco.pl.setAttribute('stroke', s.cor); traco.pl.setAttribute('stroke-width', String(traco.esp)); traco.pl.setAttribute('stroke-linecap', 'round'); traco.pl.setAttribute('stroke-linejoin', 'round');
        traco.svg.appendChild(traco.pl); box.appendChild(traco.svg); traco.vp = vp;
      }
    });
    L.cont.addEventListener('pointermove', (e) => {
      if (L.apagando === e.pointerId && L.ferramenta === 'borracha') { const a = anotacaoNoPonto(pontoNaPagina(e)); if (a) removerAnotacao(a.id); return; }
      if (L.recVivo && L.recVivo.id === e.pointerId) { moverRecorte(e); return; }
      if (!traco || e.pointerId !== traco.id) return;
      const b = traco.pg.el.getBoundingClientRect(); const x = clamp((e.clientX - b.left) / b.width, 0, 1), y = clamp((e.clientY - b.top) / b.height, 0, 1);
      const u = traco.pts[traco.pts.length - 1]; if (Math.abs(u[0] - x) + Math.abs(u[1] - y) < 0.0015) return;
      traco.pts.push([x, y]); traco.pl.setAttribute('points', traco.pts.map((q) => (q[0] * traco.vp.width).toFixed(1) + ',' + (q[1] * traco.vp.height).toFixed(1)).join(' '));
    });
    const fimTraco = (e) => {
      if (L.apagando != null) { L.apagando = null; return; }
      if (L.recVivo && e && L.recVivo.id === e.pointerId) { concluirRecorte(e); return; }
      if (!traco) return; const t = traco; traco = null; t.svg.remove();
      if (t.pts.length > 1) criarAnotacao({ tipo: 'caneta', pag: t.pg.n, pts: t.pts.map((q) => [Math.round(q[0] * 10000) / 10000, Math.round(q[1] * 10000) / 10000]), cor: t.cor, op: t.op, esp: t.esp });
    };
    L.cont.addEventListener('pointerup', fimTraco); L.cont.addEventListener('pointercancel', fimTraco);
    /* arrastar caixa de texto */
    let arr = null;
    L.cont.addEventListener('pointerdown', (e) => {
      const c = e.target.closest('.lpdf-caixa'); if (!c || L.ferramenta === 'borracha') return;
      const a = L.est.anotacoes[c.dataset.id]; if (!a) return;
      arr = { c, a, x: e.clientX, y: e.clientY, ax: a.x, ay: a.y, b: c.parentElement.getBoundingClientRect(), mov: false }; c.setPointerCapture(e.pointerId);
    });
    L.cont.addEventListener('pointermove', (e) => { if (!arr) return; const dx = (e.clientX - arr.x) / arr.b.width, dy = (e.clientY - arr.y) / arr.b.height; if (Math.abs(e.clientX - arr.x) + Math.abs(e.clientY - arr.y) > 3) arr.mov = true; arr.c.style.left = ((arr.ax + dx) * 100) + '%'; arr.c.style.top = ((arr.ay + dy) * 100) + '%'; });
    L.cont.addEventListener('pointerup', (e) => { if (!arr) return; const z = arr; arr = null; if (!z.mov) return; const dx = (e.clientX - z.x) / z.b.width, dy = (e.clientY - z.y) / z.b.height; alterarAnotacao(z.a.id, (a) => { a.x = clamp(z.ax + dx, 0, 0.98); a.y = clamp(z.ay + dy, 0, 0.98); }); });

    /* teclado (captura: o leitor tem prioridade sobre os atalhos da plataforma) */
    window.addEventListener('keydown', (e) => {
      if (!L.aberto || L.raiz.hidden) return;
      if (document.getElementById('lpdfCfg') && !document.getElementById('lpdfCfg').hidden) return; /* configuração cuida das teclas */
      const emCampo = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable);
      if (e.key === 'Escape') {
        e.stopPropagation(); e.preventDefault();
        const pt = document.getElementById('lpdfParado'); if (pt && !pt.hidden) { pt.hidden = true; L.vista.focus(); return; }
        const sv = document.getElementById('lpdfSalvosVer'); if (sv && !sv.hidden) { sv.hidden = true; return; }
        if (L.recVivo) { L.recVivo.el.remove(); L.recVivo = null; }
        if (emCampo) { if (e.target.id === 'lpdfObs') selecionarAnotacao(null); e.target.blur(); L.vista.focus(); return; }
        const pa = document.getElementById('lpdfPopAn'), ps = document.getElementById('lpdfPopSel');
        if (!pa.hidden || L.selId) { selecionarAnotacao(null); return; }
        if (!ps.hidden) { esconderPopSel(); window.getSelection().removeAllRanges(); return; }
        if (L.ferramenta) { definirFerramenta(null); return; }
        if (L.raiz.classList.contains('foco')) { alternarTelaCheia(); return; }
        return;
      }
      if (emCampo) return; /* digitando: o campo recebe a tecla normalmente */
      const combo = comboDoEvento(e); if (!combo) return;
      const acao = acaoDaTecla(combo);
      e.stopPropagation(); /* nenhum atalho da plataforma dispara com o leitor aberto */
      if (!acao) return;
      if (acao === 'copiar') { const s = window.getSelection(); if (s && !s.isCollapsed) return; }
      if (['rolarBaixo', 'rolarCima'].indexOf(acao) >= 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) return; /* setas: rolagem nativa */
      if (executar(acao, e)) e.preventDefault();
    }, true);
  }
  function copiarSelecao() {
    const s = window.getSelection(); const t = s ? s.toString() : '';
    if (t) { try { navigator.clipboard.writeText(t.replace(/\s+\n/g, '\n')); aviso('Texto copiado'); } catch (e) { document.execCommand('copy'); } }
    esconderPopSel();
  }

  /* ------------------------------------------------------------------ fechar */
  async function fecharDoc() {
    if (!L.est) return;
    registrarSessao(); clearInterval(CR.tick); clearTimeout(tPos);
    if (L.posFinal) { L.est.posicao = L.posFinal; L.posFinal = null; }
    salvarLocal();
    const est = L.est;
    clearTimeout(tNuvem);
    const n = await nuvemLer(est.docId); await nuvemGravar(mesclarEstado(est, n));
    try { if (L.pdf) L.pdf.destroy(); } catch (e) { /* ignora */ }
    L.pdf = null; L.est = null; L.textos = null; L.busca = null; L.resumos = null; L.cacheImg = null; L.destinos = null;
    const sv = document.getElementById('lpdfSalvosVer'); if (sv) sv.hidden = true;
    try { window.dispatchEvent(new CustomEvent('leitor-pdf-fechado', { detail: { docId: est.docId } })); } catch (e) { /* ignora */ }
  }
  function capturarPosicao() {
    if (!L.est || !L.pdf || !L.paginas.length || L.raiz.hidden) return;
    const n = paginaAtual();
    L.posFinal = { pagina: n, max: Math.max(n, Number(((L.est && L.est.posicao) || {}).max || 0)), fracao: Math.round(fracaoPagina(n) * 1000) / 1000, zoom: Math.round(L.zoom * 1000) / 1000, modoZoom: L.modoZoom, ts: agora() };
  }
  async function fechar() {
    if (!L.raiz) return;
    capturarPosicao();
    if (document.fullscreenElement && document.exitFullscreen) { try { await document.exitFullscreen(); } catch (e) { /* ignora */ } }
    L.raiz.classList.remove('foco');
    esconderPopSel(); esconderPopAn(); document.getElementById('lpdfParado').hidden = true;
    L.raiz.hidden = true; L.aberto = false; document.documentElement.style.overflow = '';
    await fecharDoc();
    L.cont.innerHTML = '';
    if (L.voltarBiblioteca) { const vb = L.voltarBiblioteca; L.voltarBiblioteca = null; vb(); }
  }

  /* =====================================================================
   * CONFIGURAÇÃO: ATALHOS, MARCAÇÕES E CRONÔMETRO
   * ===================================================================== */
  let gravando = null;
  function abrirConfig() {
    montar();
    let m = document.getElementById('lpdfCfg');
    if (!m) {
      m = document.createElement('div'); m.id = 'lpdfCfg'; m.className = 'lpdf-modal'; m.hidden = true;
      document.body.appendChild(m);
      m.addEventListener('click', (e) => {
        if (e.target === m || e.target.closest('[data-cfg-fechar]')) { fecharConfig(); return; }
        const g = e.target.closest('[data-grava]'); if (g) { gravando = g.dataset.grava; desenharConfig(); return; }
        const rm = e.target.closest('[data-rm]'); if (rm) { const [id, i] = rm.dataset.rm.split('|'); CFG.atalhos[id] = (CFG.atalhos[id] || []).filter((_, k) => k !== Number(i)); salvarCfg(); desenharConfig(); return; }
        if (e.target.closest('[data-cfg-padrao]')) { if (confirm('Voltar todos os atalhos e marcações ao padrão?')) { CFG.atalhos = JSON.parse(JSON.stringify(ATALHOS_PADRAO)); CFG.slots = JSON.parse(JSON.stringify(SLOTS_PADRAO)); salvarCfg(); desenharConfig(); desenharFerramentas(); } return; }
      });
      m.addEventListener('change', (e) => {
        const s = e.target.closest('[data-slotcfg]'); if (s) { const [i, campo] = s.dataset.slotcfg.split('|'); CFG.slots[i][campo] = (campo === 'op' || campo === 'esp') ? Number(e.target.value) : e.target.value; if (campo === 'tipo' && TEM_ESP[e.target.value] && !CFG.slots[i].esp) CFG.slots[i].esp = ESP_PADRAO[e.target.value]; salvarCfg(); desenharFerramentas(); desenharConfig(); return; }
        if (e.target.id === 'lpdfGrifoModo') { CFG.grifo.modo = e.target.value === 'letra' ? 'letra' : 'palavra'; salvarCfg(); return; }
        if (e.target.id === 'lpdfClique') { CFG.clique = e.target.value === 'opcoes' ? 'opcoes' : 'apagar'; salvarCfg(); return; }
        if (e.target.id === 'lpdfCronoVis') { CFG.timer.visivel = e.target.checked; salvarCfg(); desenharCrono(); }
      });
      window.addEventListener('keydown', (e) => {
        if (!m || m.hidden) return;
        if (!gravando) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fecharConfig(); } return; }
        e.preventDefault(); e.stopPropagation();
        if (e.key === 'Escape') { gravando = null; desenharConfig(); return; }
        const c = comboDoEvento(e); if (!c) return;
        const dono = acaoDaTecla(c);
        if (dono && dono !== gravando) { CFG.atalhos[dono] = (CFG.atalhos[dono] || []).filter((x) => normCombo(x) !== normCombo(c)); aviso('“' + c + '” saiu de “' + rotuloAcao(dono) + '”', 3500); }
        const l = CFG.atalhos[gravando] || []; if (!l.some((x) => normCombo(x) === normCombo(c))) l.push(c); CFG.atalhos[gravando] = l;
        gravando = null; salvarCfg(); desenharConfig(); desenharFerramentas();
      }, true);
    }
    const pai = (L.aberto && L.raiz) ? L.raiz : document.body; if (m.parentNode !== pai) pai.appendChild(m); /* visível também em tela cheia */
    m.hidden = false; desenharConfig();
  }
  function fecharConfig() { const m = document.getElementById('lpdfCfg'); if (m) m.hidden = true; gravando = null; if (L.aberto) L.vista.focus(); }
  const rotuloAcao = (id) => { const a = ACOES.find((x) => x[0] === id); if (!a) return id; const ms = /^slot(\d)$/.exec(id); if (ms) { const s = CFG.slots[Number(ms[1]) - 1]; return 'Marcação ' + ms[1] + ' · ' + ((TIPOS[s.tipo] || {}).nome || '') + ' ' + (NOMES_COR[s.cor] || '').toLowerCase(); } return a[1]; };
  function desenharConfig() {
    const m = document.getElementById('lpdfCfg'); if (!m) return;
    const sc = m.querySelector('.lpdf-dlg') ? m.querySelector('.lpdf-dlg').scrollTop : 0;
    let h = '<div class="lpdf-dlg" role="dialog" aria-modal="true" aria-labelledby="lpdfCfgT"><header><h2 id="lpdfCfgT">Atalhos e marcações do leitor</h2><button type="button" class="lpdf-btn" data-cfg-padrao="1">Restaurar padrão</button><button type="button" class="lpdf-btn pri" data-cfg-fechar="1">Concluir</button></header>';
    h += '<div class="lpdf-sec"><h3>Marcações das teclas numéricas</h3><div class="lpdf-slots">';
    CFG.slots.forEach((s, i) => {
      h += '<div class="lpdf-slot"><b>' + (i + 1) + '</b><select data-slotcfg="' + i + '|tipo" aria-label="Tipo da marcação ' + (i + 1) + '">' + Object.keys(TIPOS).filter((t) => t !== 'texto' && !TIPOS[t].interno).map((t) => '<option value="' + t + '"' + (s.tipo === t ? ' selected' : '') + '>' + TIPOS[t].nome + '</option>').join('') + '</select>' +
        '<input type="color" data-slotcfg="' + i + '|cor" value="' + esc(s.cor) + '" aria-label="Cor da marcação ' + (i + 1) + '" style="width:34px;height:30px;border:0;background:none;padding:0">' +
        (TEM_ESP[s.tipo] ? '<select data-slotcfg="' + i + '|esp" aria-label="Espessura da marcação ' + (i + 1) + '">' + ESPESSURAS.map((x) => '<option value="' + x[0] + '"' + (Math.abs((Number(s.esp) || ESP_PADRAO[s.tipo]) - x[0]) < 0.01 ? ' selected' : '') + '>' + x[1] + '</option>').join('') + '</select>' : '') +
        (s.tipo === 'grifo' ? '<select data-slotcfg="' + i + '|op" aria-label="Intensidade"><option value="0.28"' + (s.op < 0.36 ? ' selected' : '') + '>Suave</option><option value="0.45"' + (s.op >= 0.36 && s.op < 0.5 ? ' selected' : '') + '>Média</option><option value="0.6"' + (s.op >= 0.5 ? ' selected' : '') + '>Forte</option></select>' : '') + '</div>';
    });
    h += '</div><p style="font-size:12.5px;color:#9aa2b1;line-height:1.5;margin:10px 0 0">Com texto selecionado, a tecla aplica a marcação na hora. Sem seleção, ativa a ferramenta (cada trecho que você selecionar já sai marcado; aperte a mesma tecla, 0 ou Esc para sair). Com uma marcação aberta pelo botão direito, a tecla troca o tipo e a cor dela.</p></div>';
    h += '<div class="lpdf-sec"><h3>Grifo e cliques</h3>' +
      '<label style="font-size:13px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">Grifar por <select id="lpdfGrifoModo"><option value="palavra"' + (CFG.grifo.modo !== 'letra' ? ' selected' : '') + '>palavra inteira (padrão)</option><option value="letra"' + (CFG.grifo.modo === 'letra' ? ' selected' : '') + '>letra (exato onde soltar o mouse)</option></select></label>' +
      '<p style="font-size:12.5px;color:#9aa2b1;margin:6px 0 10px">Com “palavra inteira”, basta pegar parte da palavra que ela entra toda. Segure <b>Alt</b> enquanto seleciona para grifar só as letras daquela vez.</p>' +
      '<label style="font-size:13px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">Clique esquerdo em cima de um grifo, sublinhado ou traço <select id="lpdfClique"><option value="apagar"' + (CFG.clique !== 'opcoes' ? ' selected' : '') + '>apaga na hora (borracha)</option><option value="opcoes"' + (CFG.clique === 'opcoes' ? ' selected' : '') + '>abre as opções</option></select></label>' +
      '<p style="font-size:12.5px;color:#9aa2b1;margin:6px 0 0">Errou? <b>Ctrl+Z</b> desfaz. Para mudar cor, tipo, espessura ou escrever observação, use o <b>botão direito</b> em cima da marcação (no celular, toque nela pela aba Marcações).</p></div>';
    h += '<div class="lpdf-sec"><h3>Cronômetro</h3><div data-parado-caixa>' + htmlParado() + '</div><label style="font-size:13px;display:flex;gap:8px;align-items:center;margin-top:8px"><input type="checkbox" id="lpdfCronoVis"' + (CFG.timer.visivel ? ' checked' : '') + '> Mostrar o cronômetro flutuante (arraste para mudar de lugar)</label></div>';
    h += '<div class="lpdf-sec"><h3>Teclas de atalho</h3><p style="font-size:12.5px;color:#9aa2b1;margin:0 0 8px">Clique em “+ tecla” e pressione a combinação desejada (Esc cancela). Uma tecla só pode ter uma função: se já estiver em uso, ela é transferida.</p><table class="lpdf-tab"><tbody>';
    ACOES.forEach((a) => {
      if (a[0] === 'g') { h += '<tr><td colspan="2" style="padding-top:14px;color:#8b93a3;font-size:11.5px;text-transform:uppercase;letter-spacing:.08em;border:0">' + esc(a[1]) + '</td></tr>'; return; }
      const id = a[0];
      h += '<tr><td>' + esc(rotuloAcao(id)) + '</td><td>' + (CFG.atalhos[id] || []).map((k, i) => '<span class="lpdf-tecla">' + esc(nomeTecla(k)) + '<button type="button" data-rm="' + id + '|' + i + '" aria-label="Remover ' + esc(k) + '">' + ico('fechar', 11) + '</button></span>').join('') +
        '<button type="button" class="lpdf-mini' + (gravando === id ? ' gravando' : '') + '" data-grava="' + id + '">' + (gravando === id ? 'Pressione as teclas…' : '+ tecla') + '</button></td></tr>';
    });
    h += '</tbody></table></div></div>';
    m.innerHTML = h;
    const d = m.querySelector('.lpdf-dlg'); if (d) d.scrollTop = sc;
  }

  /* =====================================================================
   * BIBLIOTECA (todos os PDFs: pasta Dedicação Delta + nuvem + adicionados)
   * ===================================================================== */
  function idDoCaminho(caminho) {
    const c = Array.isArray(caminho) ? caminho : [caminho];
    const mat = String(c[0] || '').slice(0, 2).replace(/\D/g, '') || '00';
    return 'dd-' + mat + '-' + slug(c[c.length - 1]);
  }
  function origemDoNome(nome) { const n = norm(nome); if (n.includes('apostila aprimorada')) return 'apostila'; if (/\boriginal\b/.test(n)) return 'original'; if (n.includes('bizuario')) return 'bizuario'; if (n.includes('caderno tec')) return 'tec'; if (n.includes('lei seca')) return 'leiseca'; return 'pasta'; }
  const ROT_ORIGEM = { apostila: 'Apostila aprimorada', original: 'PDF original', bizuario: 'Bizuário', tec: 'Caderno TEC', leiseca: 'Lei Seca', pasta: 'Pasta Dedicação Delta', usuario: 'Material do usuário' };
  let BIB = { filtro: '', docs: [] };
  async function biblioteca() {
    instalarCss(); montar();
    let m = document.getElementById('lpdfBib');
    if (!m) {
      m = document.createElement('div'); m.id = 'lpdfBib'; m.className = 'lpdf-modal'; m.hidden = true; document.body.appendChild(m);
      m.addEventListener('click', async (e) => {
        if (e.target === m || e.target.closest('[data-bib-fechar]')) { m.hidden = true; return; }
        if (e.target.closest('[data-bib-add]')) { m.querySelector('#lpdfArqIn').click(); return; }
        if (e.target.closest('[data-bib-cfg]')) { abrirConfig(); return; }
        if (e.target.closest('[data-bib-pasta]')) { if (window.pmatConectarPasta) { await window.pmatConectarPasta(); carregarBib(); } return; }
        const ab = e.target.closest('[data-bib-abrir]'); if (ab) { abrirDaBiblioteca(ab.dataset.bibAbrir); return; }
        const ap = e.target.closest('[data-bib-apagar]'); if (ap) { apagarDoc(ap.dataset.bibApagar); return; }
      });
      m.addEventListener('input', (e) => { if (e.target.id === 'lpdfBibBusca') { BIB.filtro = e.target.value; desenharBib(); } });
      m.addEventListener('change', (e) => { if (e.target.id === 'lpdfArqIn') { adicionarArquivos(e.target.files); e.target.value = ''; } });
      m.addEventListener('dragover', (e) => { e.preventDefault(); const s = m.querySelector('.lpdf-soltar'); if (s) s.classList.add('sobre'); });
      m.addEventListener('dragleave', () => { const s = m.querySelector('.lpdf-soltar'); if (s) s.classList.remove('sobre'); });
      m.addEventListener('drop', (e) => { e.preventDefault(); adicionarArquivos(e.dataTransfer.files); });
      window.addEventListener('keydown', (e) => { if (!m.hidden && e.key === 'Escape' && !L.aberto && (!document.getElementById('lpdfCfg') || document.getElementById('lpdfCfg').hidden)) { e.stopPropagation(); m.hidden = true; } }, true);
    }
    m.hidden = false;
    m.innerHTML = '<div class="lpdf-dlg" role="dialog" aria-modal="true" aria-labelledby="lpdfBibT"><header><h2 id="lpdfBibT">Leitor de PDF · Biblioteca</h2><button type="button" class="lpdf-btn" data-bib-cfg="1">' + ico('teclado', 16) + 'Atalhos</button><button type="button" class="lpdf-btn pri" data-bib-add="1">' + ico('upload', 16) + 'Adicionar PDF</button><button type="button" class="lpdf-btn" data-bib-fechar="1">Fechar</button></header>' +
      '<div class="lpdf-sec"><input type="file" id="lpdfArqIn" accept="application/pdf,.pdf" multiple hidden><input type="search" id="lpdfBibBusca" placeholder="Buscar por tópico, matéria ou nome do arquivo" value="' + esc(BIB.filtro) + '" style="width:100%;height:38px;font-size:14px" aria-label="Buscar na biblioteca"></div>' +
      '<div class="lpdf-sec" id="lpdfBibCorpo"><div class="lpdf-vazio">Carregando…</div></div>' +
      '<div class="lpdf-sec"><div class="lpdf-soltar">Arraste PDFs para cá ou use “Adicionar PDF”. Eles ficam salvos na sua conta e abrem em qualquer aparelho.</div></div></div>';
    carregarBib();
  }
  async function carregarBib() {
    const mapa = {};
    (await idbTodos('estado')).forEach((e) => { if (e && e.docId && e.docId !== '__config__') mapa[e.docId] = Object.assign({ local: true }, e); });
    const nuv = await nuvemListar();
    (nuv || []).forEach((n) => { mapa[n.docId] = Object.assign({}, mapa[n.docId] || {}, mesclarEstado(mapa[n.docId], n) || n, { nuvem: !!n.caminho_storage }); });
    /* PDFs da pasta Dedicação Delta (quando conectada nesta máquina) */
    const pasta = window.pmatListarPdfs ? window.pmatListarPdfs() : [];
    pasta.forEach((f) => {
      const id = idDoCaminho(f.caminho);
      mapa[id] = Object.assign({ docId: id, nome: f.nome, origem: origemDoNome(f.nome), materia: f.materia, topico: f.topico }, mapa[id] || {}, { naPasta: !!f.podeAbrir, caminho: f.caminho, topico: (mapa[id] && mapa[id].topico) || f.topico, materia: (mapa[id] && mapa[id].materia) || f.materia });
    });
    BIB.docs = Object.values(mapa).filter((d) => !d.excluido);
    BIB.pastaInfo = window.pmatEstadoPasta ? window.pmatEstadoPasta() : null;
    desenharBib();
  }
  function desenharBib() {
    const c = document.getElementById('lpdfBibCorpo'); if (!c) return;
    const f = norm(BIB.filtro).trim();
    const docs = BIB.docs.filter((d) => !f || norm([d.nome, d.topico, d.materia, ROT_ORIGEM[d.origem]].join(' ')).includes(f));
    let h = '';
    const pi = BIB.pastaInfo;
    if (pi && pi.suporta && !pi.autorizada) h += '<div class="lpdf-soltar" style="margin-bottom:10px;text-align:left;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span style="flex:1">Conecte a pasta <b>Dedicação Delta</b> para ver aqui todos os PDFs do computador (Apostila, Original, Bizuário, Caderno TEC).</span><button type="button" class="lpdf-btn" data-bib-pasta="1">' + (pi.conectada ? 'Autorizar leitura' : 'Conectar pasta') + '</button></div>';
    if (!docs.length) { c.innerHTML = h + '<div class="lpdf-vazio">' + (BIB.docs.length ? 'Nada encontrado.' : 'Nenhum PDF ainda. Adicione um PDF ou abra um material pela Pendência de materiais.') + '</div>'; return; }
    const grupos = {};
    docs.forEach((d) => { const g = d.materia || (d.origem === 'usuario' ? 'Material do usuário' : 'Outros'); (grupos[g] = grupos[g] || []).push(d); });
    Object.keys(grupos).sort((a, b) => a.localeCompare(b, 'pt')).forEach((g) => {
      h += '<h3>' + esc(g) + '</h3><div class="lpdf-docs">';
      grupos[g].sort((a, b) => String(a.topico || a.nome).localeCompare(String(b.topico || b.nome), 'pt') || String(a.nome).localeCompare(String(b.nome), 'pt')).forEach((d) => {
        const t = somaTempo(d.tempo); const na = Object.values(d.anotacoes || {}).filter((a) => a && !a.del && a.tipo !== 'marcador').length;
        const pos = d.posicao && d.posicao.pagina ? 'pág. ' + d.posicao.pagina + (d.paginas ? '/' + d.paginas : '') : (d.paginas ? d.paginas + ' págs.' : '');
        const onde = d.naPasta ? 'no computador' + (d.nuvem ? ' e na nuvem' : '') : d.nuvem ? 'na nuvem' : d.local ? 'neste aparelho' : 'na pasta (autorize a leitura)';
        h += '<div class="lpdf-doc"><span style="color:#DC1C28">' + ico('livro', 20) + '</span><div class="lpdf-dtit"><b title="' + esc(d.nome) + '">' + esc(d.topico ? d.topico + ' · ' + (ROT_ORIGEM[d.origem] || '') : String(d.nome).replace(/\.pdf$/i, '')) + '</b><small>' + esc([d.topico ? String(d.nome).replace(/\.pdf$/i, '') : ROT_ORIGEM[d.origem], pos, na ? na + ' marcações' : '', t ? fmtTempo(t, true) + ' de leitura' : '', onde].filter(Boolean).join(' · ')) + '</small></div>' +
          '<button type="button" class="lpdf-btn pri" data-bib-abrir="' + esc(d.docId) + '">Ler</button>' + (d.origem === 'usuario' ? '<button type="button" class="lpdf-b" data-bib-apagar="' + esc(d.docId) + '" title="Remover da biblioteca" aria-label="Remover da biblioteca">' + ico('lixo', 16) + '</button>' : '') + '</div>';
      });
      h += '</div>';
    });
    c.innerHTML = h;
  }
  async function abrirDaBiblioteca(docId) {
    const d = BIB.docs.find((x) => x.docId === docId); if (!d) return;
    const m = document.getElementById('lpdfBib'); if (m) m.hidden = true;
    L.voltarBiblioteca = () => biblioteca();
    abrir({ docId, nome: d.nome, origem: d.origem, materia: d.materia, topico: d.topico, obterArquivo: d.caminho && window.pmatObterArquivo ? () => window.pmatObterArquivo(d.caminho) : null });
  }
  async function adicionarArquivos(lista) {
    const arqs = Array.from(lista || []).filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
    if (!arqs.length) { aviso('Escolha arquivos PDF'); return; }
    for (const f of arqs) {
      const docId = 'us-' + slug(f.name) + '-' + f.size;
      aviso('Salvando “' + f.name + '”…', 6000);
      await idbPut('arquivos', docId, f);
      const est = mesclarEstado(await idbGet('estado', docId), await nuvemLer(docId)) || { docId, anotacoes: {}, posicao: {}, tempo: {}, historico: [] };
      Object.assign(est, { docId, nome: f.name, origem: 'usuario', tamanho: f.size, excluido: false, ts: agora() });
      const p = await nuvemEnviarPdf(docId, f); if (p) { est.caminho_storage = p; est.tamanhoNuvem = f.size; }
      await idbPut('estado', docId, est); await nuvemGravar(est);
      aviso(p ? '“' + f.name + '” salvo na sua conta' : '“' + f.name + '” salvo neste aparelho (sem conexão com a nuvem)');
    }
    carregarBib();
  }
  async function apagarDoc(docId) {
    const d = BIB.docs.find((x) => x.docId === docId); if (!d) return;
    if (!confirm('Remover “' + d.nome + '” da biblioteca? O PDF e as marcações dele serão apagados de todos os aparelhos. Isso não pode ser desfeito.')) return;
    const est = Object.assign({}, d, { excluido: true, ts: agora() });
    await idbPut('estado', docId, est); await idbDel('arquivos', docId);
    await nuvemGravar(est); await nuvemApagarPdf(d.caminho_storage);
    carregarBib(); aviso('Removido da biblioteca');
  }

  /* ------------------------------------------------------------------ API */
  window.LeitorPDF = {
    abrir, biblioteca, fechar, idDoCaminho, origemDoNome, configurar: abrirConfig,
    estaAberto: () => !!L.aberto,
    docAberto: () => (L.aberto && L.est ? L.est.docId : null),
    /* (Apostilas) estado mesclado de um documento: posição, página máxima, páginas, tempo e sessões */
    async estado(docId) { if (L.aberto && L.est && L.est.docId === docId) return L.est; return mesclarEstado(await idbGet('estado', docId), await nuvemLer(docId)); },
    /* registra um documento sem abrir (copia o PDF para o aparelho e a nuvem) */
    async registrar(opts) {
      const docId = opts.docId; if (!docId || !opts.arquivo) return null;
      const est = mesclarEstado(await idbGet('estado', docId), await nuvemLer(docId)) || { docId, anotacoes: {}, posicao: {}, tempo: {}, historico: [] };
      Object.assign(est, { docId, nome: opts.nome || est.nome, origem: opts.origem || est.origem || 'pasta', materia: opts.materia || est.materia || '', topico: opts.topico || est.topico || '', tamanho: opts.arquivo.size, excluido: false, ts: agora() });
      if (opts.paginas) est.paginas = opts.paginas;
      await idbPut('arquivos', docId, opts.arquivo);
      const p = await nuvemEnviarPdf(docId, opts.arquivo); if (p) { est.caminho_storage = p; est.tamanhoNuvem = opts.arquivo.size; }
      await idbPut('estado', docId, est); await nuvemGravar(est);
      return est;
    },
    paginasDoArquivo: async (blob) => { const lib = await pdfjs(); const d = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise; const n = d.numPages; try { d.destroy(); } catch (e) { /* ignora */ } return n; },
    textoDaPrimeiraPagina: async (blob, maxPags) => { const lib = await pdfjs(); const d = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise; let t = ''; for (let i = 1; i <= Math.min(d.numPages, maxPags || 1); i++) { const pg = await d.getPage(i); const tc = await pg.getTextContent(); t += ' ' + tc.items.map((x) => x.str).join(' '); } const n = d.numPages; try { d.destroy(); } catch (e) { /* ignora */ } return { texto: t, paginas: n }; },
    /* lista rápida de documentos com cópia na nuvem/aparelho (para os links das Pendências) */
    async documentosSalvos() { const m = {}; (await idbTodos('estado')).forEach((e) => { if (e && e.docId) m[e.docId] = e; }); const n = await nuvemListar(); (n || []).forEach((x) => { m[x.docId] = Object.assign({}, m[x.docId] || {}, mesclarEstado(m[x.docId], x) || x); }); return m; },
    _interno: L, _cfg: () => CFG, _crono: () => CR
  };
  try { window.dispatchEvent(new CustomEvent('leitor-pdf-pronto')); } catch (e) { /* ignora */ }
})();
