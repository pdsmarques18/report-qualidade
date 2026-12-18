'use strict';
/* Report da Qualidade – Ápia | app 100% no navegador (offline). Dados ficam no celular (IndexedDB). */
const APP_VERSAO = '1.2.0';
const $ = s => document.querySelector(s);
const AZ1 = '#0881DD', AZ2 = '#065087', AZ3 = '#0D66AD', LOGOAZ = '#00457B', NAVY = '#0A3A66', BG = '#E7EDF2';
let CFG = null, PERFIL = null, REL = null, FOTOS = [], MAXP = 6, ULT = null, LB = { i: 0, url: null };

/* ------------------------------------------------------------------ util */
const pad3 = n => String(n).padStart(3, '0');
const hojeISO = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const dataBR = iso => iso ? iso.split('-').reverse().join('/') : '';
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2));
const semAcento = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, ms); }
function sx(t) { t = t.trim(); return t.charAt(0).toUpperCase() + t.slice(1); }
const blobParaURL = b => URL.createObjectURL(b);
function lerBlobDataURL(b) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); }); }
function lerBlobB64(b) { return lerBlobDataURL(b).then(u => u.split(',')[1]); }
const canvasBlob = (c, tipo, q) => new Promise(res => c.toBlob(res, tipo, q));

/* ------------------------------------------------------------------ IndexedDB */
let _db = null;
function db() {
  if (_db) return Promise.resolve(_db);
  return new Promise((res, rej) => {
    const r = indexedDB.open('report-qualidade', 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('rel', { keyPath: 'uuid' }); d.createObjectStore('fotos'); d.createObjectStore('meta'); };
    r.onsuccess = () => { _db = r.result; res(_db); }; r.onerror = () => rej(r.error);
  });
}
async function tx(store, modo, fn) {
  const d = await db();
  return new Promise((res, rej) => { const t = d.transaction(store, modo); const rq = fn(t.objectStore(store)); t.oncomplete = () => res(rq && rq.result); t.onerror = () => rej(t.error); });
}
const dbGet = (s, k) => tx(s, 'readonly', o => o.get(k));
const dbPut = (s, v, k) => tx(s, 'readwrite', o => k === undefined ? o.put(v) : o.put(v, k));
const dbDel = (s, k) => tx(s, 'readwrite', o => o.delete(k));
const dbAll = s => tx(s, 'readonly', o => o.getAll());

/* fotos: guardadas como ArrayBuffer (mais confiável no iOS) + cópia em memória caso o armazenamento falhe */
const MEM = new Map();
async function fotoPut(k, reg) {
  MEM.set(k, reg);
  try { await dbPut('fotos', { main: await reg.main.arrayBuffer(), thumb: await reg.thumb.arrayBuffer(), w: reg.w, h: reg.h }, k); return true; }
  catch (e) { console.error('armazenamento', e); return false; }
}
async function fotoGet(k) {
  if (MEM.has(k)) return MEM.get(k);
  const r = await dbGet('fotos', k); if (!r) return null;
  const f = x => x instanceof Blob ? x : new Blob([x], { type: 'image/jpeg' });
  return { main: f(r.main), thumb: f(r.thumb), w: r.w, h: r.h };
}
/* ------------------------------------------------------------------ configuração e perfil */
async function carregarConfig() {
  try { const r = await fetch('config.json', { cache: 'no-cache' }); CFG = await r.json(); await dbPut('meta', CFG, 'config'); }
  catch (e) { CFG = await dbGet('meta', 'config'); }
  if (!CFG) CFG = { frentes: [], tecnicos: [], max_fotos_post: 6, empresa: 'Construtora Ápia' };
  MAXP = CFG.max_fotos_post || 6;
  $('#max-post').textContent = MAXP; $('#max-post2').textContent = MAXP;
}
const frenteDe = sigla => CFG.frentes.find(f => f.sigla === sigla);
const frentesDoTecnico = () => CFG.frentes;
/* listas lembradas neste celular (técnicos e frentes adicionados pelo usuário), somadas às do config.json */
let LISTA = { tecnicos: [], frentes: [], subs: {}, engs: [], encs: [] };
async function mesclarListas() {
  const L = (await dbGet('meta', 'lista')) || { tecnicos: [], frentes: [] }; L.subs = L.subs || {}; L.engs = L.engs || []; L.encs = L.encs || []; LISTA = L;
  CFG.tecnicos = CFG.tecnicos || []; CFG.frentes = CFG.frentes || [];
  L.tecnicos.forEach(n => { if (!CFG.tecnicos.some(t => t.nome === n)) CFG.tecnicos.push({ nome: n }); });
  L.frentes.forEach(f => { if (!CFG.frentes.some(x => x.sigla === f.sigla)) CFG.frentes.push(f); });
  return L;
}
const subsDe = sig => { const f = frenteDe(sig); const a = [...((f && f.secoes) || []), ...(LISTA.subs[sig] || [])]; return [...new Set(a)]; };
const NOVO = '__novo__';
function montarPerfil() {
  const st = $('#p-tec'), sf = $('#p-frente'); st.innerHTML = ''; sf.innerHTML = '';
  CFG.tecnicos.forEach(t => st.add(new Option(t.nome, t.nome))); st.add(new Option('➕ Adicionar outro técnico…', NOVO));
  CFG.frentes.forEach(f => sf.add(new Option(`${f.sigla} – ${f.nome}`, f.sigla))); sf.add(new Option('➕ Adicionar outra frente…', NOVO));
  if (PERFIL && CFG.tecnicos.some(t => t.nome === PERFIL.tec)) st.value = PERFIL.tec; else if (!CFG.tecnicos.length) st.value = NOVO;
  if (PERFIL && frenteDe(PERFIL.frente)) sf.value = PERFIL.frente; else if (!CFG.frentes.length) sf.value = NOVO;
  const atualiza = async () => {
        const c = sf.value === NOVO || !sf.value ? 0 : await dbGet('meta', 'cont_' + sf.value); $('#p-cont').value = c || 0;
  };
  st.onchange = atualiza; sf.onchange = atualiza; atualiza();
  $('#p-versao').textContent = 'Versão do app: ' + APP_VERSAO;
}
async function salvarPerfil() {
  let tec = $('#p-tec').value, frente = $('#p-frente').value;
  if ($('#p-tec-nome').value.trim()) tec = NOVO; if ($('#p-fr-sigla').value.trim() || $('#p-fr-nome').value.trim()) frente = NOVO;
  if (!CFG.tecnicos.length && tec !== NOVO) tec = NOVO;
  const L = (await dbGet('meta', 'lista')) || { tecnicos: [], frentes: [] };
  if (tec === NOVO) {
    tec = $('#p-tec-nome').value.trim().replace(/\s+/g, ' '); if (!tec) { toast('Digite o nome do técnico.'); return; }
    if (!L.tecnicos.includes(tec)) L.tecnicos.push(tec);
  }
  if (frente === NOVO) {
    const sg = $('#p-fr-sigla').value.trim().toUpperCase().replace(/[^A-Z]/g, ''), nm = $('#p-fr-nome').value.trim(), ob = $('#p-fr-obra').value.trim() || '-';
    if (sg.length < 2 || !nm) { toast('Informe a sigla (2 a 4 letras) e o nome da frente.'); return; }
    if (frenteDe(sg) && frenteDe(sg).nome !== nm) { toast(`A sigla ${sg} já é de “${frenteDe(sg).nome}”. Use outra sigla.`, 4500); return; }
    if (!L.frentes.some(f => f.sigla === sg) && !frenteDe(sg)) L.frentes.push({ sigla: sg, nome: nm, obra: ob, secoes: [] });
    frente = sg;
  }
  await dbPut('meta', L, 'lista'); await mesclarListas();
  PERFIL = { tec, frente }; await dbPut('meta', PERFIL, 'perfil');
  const n = parseInt($('#p-cont').value || '0', 10); const atual = (await dbGet('meta', 'cont_' + frente)) || 0;
  if (n !== atual) {
    if (n < atual && !confirm(`O contador desta frente já está em ${atual}. Diminuir para ${n} pode repetir códigos. Continuar?`)) { $('#p-cont').value = atual; }
    else await dbPut('meta', n, 'cont_' + frente);
  }
  montarPerfil(); ['p-tec-nome','p-fr-sigla','p-fr-nome','p-fr-obra'].forEach(i => $('#' + i).value = ''); toast('Perfil salvo.'); await novoRelatorio(true); ir('form');
}

/* ------------------------------------------------------------------ navegação */
function ir(v) {
  ['perfil', 'form', 'hist', 'final'].forEach(n => $('#v-' + n).hidden = n !== v);
  document.querySelectorAll('#abas button').forEach(b => b.classList.toggle('ativa', b.dataset.v === v || (v === 'final' && b.dataset.v === 'form')));
  $('#barra').hidden = v !== 'form';
  if (v === 'hist') listarHist();
  window.scrollTo(0, 0);
}

/* ------------------------------------------------------------------ relatório em edição */
function relVazio() {
  const f = PERFIL ? PERFIL.frente : (CFG.frentes[0] || {}).sigla;
  return { uuid: uuid(), sigla: f, data: hojeISO(), turno: 'Diurno', tecnico: PERFIL ? PERFIL.tec : '', equipe: '', sub: '', eng: '', enc: '', ativ: '', nc: { on: false, titulo: '', fato: '', trat: '', ok: false },
    fotos: [], cod: '', versao: 0, status: 'rascunho', sujo: false, criado: new Date().toISOString(), atualizado: new Date().toISOString(), enviado: '' };
}
async function novoRelatorio(silencioso) {
  await salvarAgora();
  REL = relVazio(); FOTOS = []; preencher(); await dbPut('rel', REL); await dbPut('meta', REL.uuid, 'atual');
  if (!silencioso) { ir('form'); toast('Novo relatório.'); }
}
const SEMSUB = '__sem__';
function montarSub(sig, atual) {
  const ss = $('#f-sub'); ss.innerHTML = ''; ss.add(new Option('(sem sub-frente)', SEMSUB));
  const l = subsDe(sig); if (atual && !l.includes(atual)) l.push(atual);
  l.forEach(x => ss.add(new Option(x, x))); ss.add(new Option('➕ Nova sub-frente…', NOVO));
  ss.value = atual || SEMSUB; $('#f-sub-novo-l').hidden = true; $('#f-sub-novo').value = '';
}
function montarSugestoes() {
  $('#dl-eng').innerHTML = (LISTA.engs || []).map(n => `<option value="${n.replace(/"/g, '&quot;')}">`).join('');
}
function preencherFrentes() {
  const sf = $('#f-frente'); sf.innerHTML = '';
  frentesDoTecnico().forEach(f => sf.add(new Option(`${f.sigla} – ${f.nome}`, f.sigla)));
}
function preencher() {
  preencherFrentes();
  $('#f-frente').value = REL.sigla; $('#f-turno').value = REL.turno; $('#f-data').value = REL.data; $('#f-tec').value = REL.tecnico;
  $('#f-equipe').value = REL.equipe; $('#f-ativ').value = REL.ativ; $('#f-eng').value = REL.eng || ''; $('#f-enc').value = REL.enc || ''; montarSub(REL.sigla, REL.sub); montarSugestoes();
  $('#f-nc-on').checked = REL.nc.on; $('#nc-campos').hidden = !REL.nc.on;
  $('#f-nc-titulo').value = REL.nc.titulo; $('#f-nc-fato').value = REL.nc.fato; $('#f-nc-trat').value = REL.nc.trat; $('#f-nc-ok').checked = REL.nc.ok;
  const av = $('#aviso-edicao');
  if (REL.cod) { av.hidden = false; av.textContent = `Editando ${REL.cod}. Ao gerar de novo, o código continua o mesmo (correção).`; } else av.hidden = true;
  verAtiv(); renderFotos();
}
function coletar() {
  REL.sigla = $('#f-frente').value; REL.turno = $('#f-turno').value; REL.data = $('#f-data').value; REL.tecnico = $('#f-tec').value;
  REL.equipe = $('#f-equipe').value; REL.ativ = $('#f-ativ').value; REL.eng = $('#f-eng').value.trim(); REL.enc = $('#f-enc').value;
  { const v = $('#f-sub').value; REL.sub = v === NOVO ? $('#f-sub-novo').value.trim() : (v === SEMSUB ? '' : v); }
  REL.nc = { on: $('#f-nc-on').checked, titulo: $('#f-nc-titulo').value, fato: $('#f-nc-fato').value, trat: $('#f-nc-trat').value, ok: $('#f-nc-ok').checked };
  REL.fotos = FOTOS.map(f => ({ id: f.id, cat: f.cat, post: f.post, leg: f.leg || '' }));
  REL.atualizado = new Date().toISOString(); if (REL.status === 'gerado') REL.sujo = true;
}
let _t = null;
function agendarSalvar() { clearTimeout(_t); _t = setTimeout(salvarAgora, 500); }
async function salvarAgora() { clearTimeout(_t); if (!REL) return; coletar(); await dbPut('rel', REL); await dbPut('meta', REL.uuid, 'atual'); }

/* ------------------------------------------------------------------ texto das atividades */
function parseAtiv(txt) {
  const grupos = []; let atual = { titulo: null, itens: [] };
  for (const raw of txt.split(/\r?\n/)) {
    const l = raw.trim(); if (!l) continue;
    if (l.startsWith('#')) {
      const t = l.replace(/^#+\s*/, '').trim(); if (!t) continue;
      if (atual.itens.length) grupos.push(atual); atual = { titulo: t, itens: [] }; continue;
    }
    const it = l.replace(/^[-•*●✅▪️✔]+\s*/, '').replace(/^\d+\s*[°º.)\-]\s*/, '').trim();
    if (it) atual.itens.push(sx(it));
  }
  if (atual.itens.length) grupos.push(atual);
  return grupos;
}
function curto(t, lim = 135) {
  t = t.replace(/\s+/g, ' ').trim(); if (t.length <= lim) return t;
  let c = t.slice(0, lim); c = c.slice(0, c.lastIndexOf(' ') > 40 ? c.lastIndexOf(' ') : lim).replace(/[ ,;:\-]+$/, ''); return c + '…';
}
function verAtiv() {
  const g = parseAtiv($('#f-ativ').value); const n = g.reduce((a, x) => a + x.itens.length, 0);
  $('#c-ativ').textContent = n + ' atividade(s)';
  const longas = g.flatMap(x => x.itens).filter(i => i.length > 135).length;
  const a = $('#alerta-ativ'); a.hidden = !longas; if (longas) a.textContent = `${longas} linha(s) passam de 135 letras e serão encurtadas no post (o PDF mantém inteira).`;
}

/* ------------------------------------------------------------------ fotos */
async function decodificar(file) {
  const tent = [];
  tent.push(async () => await createImageBitmap(file));
  tent.push(async () => await createImageBitmap(file, { imageOrientation: 'from-image' }));
  const viaImg = src => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('imagem não decodificou')); im.src = src; });
  tent.push(async () => { const u = blobParaURL(file); try { return await viaImg(u); } finally { setTimeout(() => URL.revokeObjectURL(u), 20000); } });
  tent.push(async () => await viaImg(await lerBlobDataURL(file)));
  let ult = null;
  for (const t of tent) { try { const r = await t(); if ((r.width || r.naturalWidth) > 0) return r; } catch (e) { ult = e; } }
  throw ult || new Error('formato não suportado');
}
function carimbar(ctx, W, H, logo, linha1, linha2) {
  const m = Math.max(W, H), bh = Math.round(m * 0.075), pad = Math.round(bh * 0.18);
  ctx.save(); ctx.fillStyle = 'rgba(0,69,123,0.82)'; ctx.fillRect(0, H - bh, W, bh);
  const lh = bh - 2 * pad, lw = logo.width * lh / logo.height, px = pad;
  ctx.fillStyle = '#fff'; rr(ctx, px, H - bh + pad * 0.6, lw + pad, bh - pad * 1.2, pad * 0.6); ctx.fill(); ctx.drawImage(logo, px + pad / 2, H - bh + pad, lw, lh);
  const x0 = px + lw + pad * 2.4, fs = Math.round(bh * 0.30); ctx.textBaseline = 'top'; ctx.fillStyle = '#fff';
  let f1 = fs; ctx.font = fnt('b', f1); while (ctx.measureText(linha1).width > W - x0 - pad && f1 > 10) { f1--; ctx.font = fnt('b', f1); }
  ctx.fillText(linha1, x0, H - bh + pad * 0.9); ctx.font = fnt('sb', Math.round(fs * 0.95)); ctx.fillText(linha2, x0, H - bh + pad * 0.9 + f1 * 1.25);
  ctx.restore();
}
async function redimensionar(src, maxLado, q, carimbo) {
  const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight, k = Math.min(1, maxLado / Math.max(w0, h0));
  const c = document.createElement('canvas'); c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
  { const cx = c.getContext('2d'); cx.drawImage(src, 0, 0, c.width, c.height); if (carimbo) carimbar(cx, c.width, c.height, carimbo.logo, carimbo.l1, carimbo.l2); }
  return { blob: await canvasBlob(c, 'image/jpeg', q), w: c.width, h: c.height };
}
async function adicionarFotos(files, opc = {}) {
  files = [...files]; coletar();
  const f0 = frenteDe(REL.sigla) || { nome: REL.sigla }; let logoSt = null; const cargas = [];
  if (opc.camera || $('#f-carimbo-gal').checked) { try { await carregarFontes(); logoSt = await carregarImg('assets/logo_apia.png'); } catch (e) { console.error(e); } } let i = 0, ok = 0, semArmaz = false; const erros = [];
  for (const f of files) {
    i++; toast(`Processando foto ${i}/${files.length}…`, 15000);
    try {
      const bmp = await decodificar(f);
      let car = null;
      if (logoSt && (opc.camera || $('#f-carimbo-gal').checked)) {
        const d = opc.camera ? new Date() : new Date(f.lastModified || Date.now()), p2 = n => String(n).padStart(2, '0');
        car = { logo: logoSt, l1: f0.nome + (REL.sub ? ' / ' + REL.sub : ''), l2: `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}  ${p2(d.getHours())}:${p2(d.getMinutes())}` };
      }
      const main = await redimensionar(bmp, 1600, 0.85, car), th = await redimensionar(bmp, 360, 0.72, car);
      if (bmp.close) bmp.close();
      if (!main.blob || !th.blob) throw new Error('não consegui gerar a miniatura');
      const id = uuid();
      if (!(await fotoPut(REL.uuid + '/' + id, { main: main.blob, thumb: th.blob, w: main.w, h: main.h }))) semArmaz = true;
      FOTOS.push({ id, cat: 'ativ', post: 0, thumbUrl: blobParaURL(th.blob), w: main.w, h: main.h }); ok++;
      renderFotos();
    } catch (e) { console.error(e); erros.push(`${f.name || 'foto'} (${f.type || 'tipo?'}, ${Math.round(f.size / 1024)} KB): ${e.message || e}`); }
  }
  const av = $('#alerta-fotos'); const msgs = [];
  if (erros.length) msgs.push(`${erros.length} foto(s) não carregaram:\n` + erros.join('\n'));
  if (semArmaz) msgs.push('Atenção: o celular não deixou guardar as fotos para depois. Gere o relatório sem fechar o app.');
  av.hidden = !msgs.length; av.textContent = msgs.join('\n');
  toast(ok ? `${ok} foto(s) adicionada(s).` : 'Nenhuma foto foi carregada. Veja o aviso abaixo do botão.', ok ? 2600 : 6000);
  renderFotos(); await salvarAgora();
}
const postOrdenadas = () => FOTOS.filter(f => f.post > 0).sort((a, b) => a.post - b.post);
function renumerarPost() { postOrdenadas().forEach((f, k) => f.post = k + 1); }
function alternarPost(id) {
  const f = FOTOS.find(x => x.id === id); if (!f) return;
  if (f.post > 0) { f.post = 0; renumerarPost(); }
  else { if (postOrdenadas().length >= MAXP) { toast(`Máximo de ${MAXP} fotos no post. Tire uma ★ para trocar.`); return false; } f.post = postOrdenadas().length + 1; }
  renderFotos(); agendarSalvar(); return true;
}
function mover(id, d) {
  const o = postOrdenadas(), i = o.findIndex(x => x.id === id), j = i + d; if (j < 0 || j >= o.length) return;
  const a = o[i].post; o[i].post = o[j].post; o[j].post = a; renderFotos(); agendarSalvar();
}
function renderFotos() {
  const po = postOrdenadas();
  $('#n-post').textContent = po.length; $('#n-fotos').textContent = FOTOS.length;
  const fx = $('#faixa-post'); fx.innerHTML = '';
  if (!po.length) fx.innerHTML = '<div class="vazio">Nenhuma foto escolhida para o post ainda.</div>';
  po.forEach(f => {
    const d = document.createElement('div'); d.className = 'item-post';
    d.innerHTML = `<img src="${f.thumbUrl}" alt=""><span class="n">${f.post}</span><div class="mv"><button aria-label="Mover para esquerda">‹</button><button aria-label="Mover para direita">›</button></div>`;
    const [bl, br] = d.querySelectorAll('button'); bl.onclick = () => mover(f.id, -1); br.onclick = () => mover(f.id, 1);
    d.querySelector('img').onclick = () => abrirLB(FOTOS.indexOf(f));
    fx.appendChild(d);
  });
  const g = $('#galeria'); g.innerHTML = '';
  FOTOS.forEach((f, i) => {
    const d = document.createElement('div'); d.className = 'foto' + (f.post ? ' sel' : '');
    d.innerHTML = `<img src="${f.thumbUrl}" alt="Foto ${i + 1}">${f.post ? `<span class="n">${f.post}</span>` : ''}<button class="star" aria-label="Usar no post">${f.post ? '★' : '☆'}</button>${f.cat !== 'ativ' ? `<span class="cat">${f.cat === 'nc' ? 'Não conformidade' : 'Tratativa'}</span>` : ''}`;
    d.querySelector('img').onclick = () => abrirLB(i); d.querySelector('.star').onclick = () => alternarPost(f.id);
    g.appendChild(d);
  });
}

/* ---- lightbox */
async function abrirLB(i) {
  if (!FOTOS.length) return;
  LB.i = (i + FOTOS.length) % FOTOS.length; const f = FOTOS[LB.i];
  const reg = await fotoGet(REL.uuid + '/' + f.id);
  if (LB.url) URL.revokeObjectURL(LB.url); LB.url = blobParaURL(reg.main);
  $('#lb-img').src = LB.url; $('#lb-cena').classList.remove('zoom'); $('#lb').hidden = false;
  atualizarLB();
}
function atualizarLB() {
  const f = FOTOS[LB.i]; if (!f) { $('#lb').hidden = true; return; }
  $('#lb-info').textContent = `Foto ${LB.i + 1} de ${FOTOS.length} · toque para ampliar`;
  const b = $('#lb-star'); b.classList.toggle('on', f.post > 0);
  b.textContent = f.post > 0 ? `★ No post (nº ${f.post}) – toque p/ tirar` : `☆ Usar no post (${postOrdenadas().length}/${MAXP})`;
  $('#lb-cat').value = f.cat; $('#lb-leg').value = f.leg || '';
}
function fecharLB() { $('#lb').hidden = true; if (LB.url) { URL.revokeObjectURL(LB.url); LB.url = null; } renderFotos(); }
async function excluirFoto() {
  const f = FOTOS[LB.i]; if (!f || !confirm('Excluir esta foto do relatório?')) return;
  await dbDel('fotos', REL.uuid + '/' + f.id); URL.revokeObjectURL(f.thumbUrl); FOTOS.splice(LB.i, 1); renumerarPost(); await salvarAgora();
  if (!FOTOS.length) { fecharLB(); return; } abrirLB(Math.min(LB.i, FOTOS.length - 1)); renderFotos();
}

/* ------------------------------------------------------------------ dados derivados do relatório */
function montarDados() {
  const f = frenteDe(REL.sigla) || { sigla: REL.sigla, nome: REL.sigla, obra: '-', secoes: [] };
  const grupos = parseAtiv(REL.ativ);
  const obraLbl = f.nome + (REL.sub ? ' / ' + REL.sub : '') + (REL.turno === 'Noturno' ? ' · Noturno' : '');
  const equipe = REL.equipe.split(/\r?\n/).map(x => x.trim()).filter(Boolean), encs = REL.enc.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  const nc = REL.nc.on && (REL.nc.titulo.trim() || REL.nc.fato.trim()) ? REL.nc : null;
  const ordemCat = { nc: 0, trat: 1, ativ: 2 };
  const fotosOrd = [...FOTOS].sort((a, b) => ordemCat[a.cat] - ordemCat[b.cat]);
  return { f, encs, grupos, curtos: grupos.map(g => ({ titulo: g.titulo, itens: g.itens.map(i => curto(i)) })), obraLbl, equipe, nc, fotosOrd,
    obraCampo: (f.obra && f.obra !== '-' ? f.obra + ' – ' : '') + f.nome };
}
function legendaTexto(D) {
  const o = [`*${REL.cod} – Report da Qualidade*`, `${D.obraLbl} · ${dataBR(REL.data)} · Téc.: ${REL.tecnico}`];
  if (REL.eng) o.push(`Eng. responsável: ${REL.eng}`); if (D.encs.length) o.push(`Encarregado(s): ${D.encs.join(', ')}`);
  D.curtos.forEach(g => { if (g.titulo) o.push(`_${g.titulo}_`); g.itens.forEach(i => o.push('• ' + i)); });
  if (D.nc) o.push(`⚠ NC: ${D.nc.titulo.trim() || D.nc.fato.trim().slice(0, 90)}; tratativa ${D.nc.ok ? 'concluída' : 'em andamento'}`);
  o.push(`Relatório fotográfico completo: ${REL.cod}.pdf (no pacote .zip)`);
  return o.join('\n');
}

/* ------------------------------------------------------------------ POST (canvas 1080x1350) */
const FN = { r: '400', sb: '600', b: '700', xb: '800', xbi: 'italic 800', bi: 'italic 700', i: 'italic 400' };
const fnt = (k, s) => `${FN[k]} ${s}px Fira, sans-serif`;
async function carregarFontes() {
  await Promise.all(['400', '600', '700', '800', 'italic 400', 'italic 700', 'italic 800'].map(w => document.fonts.load(`${w} 20px Fira`)));
}
function quebra(ctx, texto, larg) {
  const linhas = []; let at = '';
  for (const p of texto.split(/\s+/)) { const t = (at + ' ' + p).trim(); if (ctx.measureText(t).width <= larg) at = t; else { if (at) linhas.push(at); at = p; } }
  if (at) linhas.push(at); return linhas.length ? linhas : [''];
}
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function textoEsp(ctx, x, y, t, esp) { for (const ch of t) { ctx.fillText(ch, x, y); x += ctx.measureText(ch).width + esp; } }
function selecionaN(l, n) { return l.length <= n ? l : l.map((_, i) => i).filter(i => i < n).map(i => l[i]); }

function desenharPost(canvas, R, fotos, totalFotos, logo, fs, cols, maxItens) {
  const W = 1080, H = 1350, ctx = canvas.getContext('2d'); canvas.width = W; canvas.height = H;
  ctx.textBaseline = 'top'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#F1F5F8'; ctx.beginPath(); ctx.moveTo(550, 300); ctx.lineTo(1040, 1200); ctx.lineTo(60, 1200); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#187DCD'; ctx.fillRect(0, 0, 36, H * .29); ctx.fillStyle = AZ2; ctx.fillRect(0, H * .29, 36, H * .38); ctx.fillStyle = AZ3; ctx.fillRect(0, H * .67, 36, H * .33);
  const lh72 = 72, lw72 = logo.width * 72 / logo.height; ctx.drawImage(logo, 88, 23, lw72, lh72);
  ctx.font = fnt('xb', 34); const cw = ctx.measureText(R.cod).width + 52;
  ctx.fillStyle = LOGOAZ; rr(ctx, 1036 - cw, 30, cw, 58, 8); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText(R.cod, 1036 - cw + 26, 38);
  ctx.fillStyle = AZ1; ctx.fillRect(36, 118, 1000, 90); ctx.fillStyle = '#fff'; ctx.font = fnt('xbi', 62); ctx.fillText('REPORT DA QUALIDADE', 88, 128);
  ctx.fillStyle = AZ2; ctx.fillRect(36, 208, 1000, 60);
  ctx.font = fnt('sb', 30); const dtx = R.dataBR, dw = ctx.measureText(dtx).width;
  let tam = 36; ctx.font = fnt('bi', tam); while (ctx.measureText(R.obraLbl).width > 1036 - 88 - dw - 50 && tam > 22) { tam -= 2; ctx.font = fnt('bi', tam); }
  ctx.fillStyle = '#fff'; ctx.fillText(R.obraLbl, 88, 217); ctx.font = fnt('sb', 30); ctx.fillText(dtx, 1036 - 44 - dw, 224);
  let y = 290; const colw = (948 - 52) / 3.4, xs = [88, 88 + colw + 26, 88 + 2 * (colw + 26)];
  [['OBRA', R.obraCampo], ['EMPRESA', 'Construtora Ápia'], ['TÉCNICO DE QUALIDADE', R.tec]].forEach(([lb, vl], i) => {
    ctx.fillStyle = AZ1; ctx.font = fnt('b', 15); textoEsp(ctx, xs[i], y, lb, 1.3);
    let s = 25; ctx.font = fnt('b', s); const lim = colw * (i === 2 ? 1.4 : 1); while (ctx.measureText(vl).width > lim && s > 17) { s--; ctx.font = fnt('b', s); }
    ctx.fillStyle = NAVY; ctx.fillText(vl, xs[i], y + 22);
  });
  y += 66;
  if (R.equipe.length) { ctx.font = fnt('r', 17); ctx.fillStyle = '#4a6a8a'; quebra(ctx, R.equipe.join('  ·  '), 948).slice(0, 3).forEach(l => { ctx.fillText(l, 88, y); y += 23; }); }
  y += 8;
  ctx.font = fnt('xb', 25); const lbw = ctx.measureText('ATIVIDADES EXECUTADAS').width;
  ctx.fillStyle = AZ1; ctx.fillRect(88, y, lbw + 52, 46); ctx.fillStyle = '#fff'; ctx.fillText('ATIVIDADES EXECUTADAS', 110, y + 9); y += 62;
  // atividades
  ctx.font = fnt('sb', fs); const lh = Math.floor(fs * 1.25), gapI = 6, colwT = (cols === 1 ? 948 : Math.floor((948 - 28) / 2)) - 30;
  const ent = []; let n = 0, cortou = false; const total = R.curtos.reduce((a, g) => a + g.itens.length, 0);
  for (const g of R.curtos) {
    if (g.titulo) ent.push({ t: 't', c: g.titulo, h: Math.floor((fs + 1) * 1.3) + 2 });
    for (const it of g.itens) { if (maxItens != null && n >= maxItens) { cortou = true; break; } const ls = quebra(ctx, it, colwT); ent.push({ t: 'i', c: ls, h: ls.length * lh + gapI }); n++; }
    if (cortou) break;
  }
  if (cortou) ent.push({ t: 'c', c: `… +${total - n} atividade(s) no PDF`, h: lh });
  const totalH = ent.reduce((a, e) => a + e.h, 0); let colunas;
  if (cols === 2) {
    let acc = 0, corte = ent.length; for (let i = 0; i < ent.length; i++) { if (acc + ent[i].h / 2 >= totalH / 2) { corte = i; break; } acc += ent[i].h; }
    if (corte > 0 && ent[corte - 1].t === 't') corte--; colunas = [ent.slice(0, corte), ent.slice(corte)];
  } else colunas = [ent];
  const y0 = y; let yf = y;
  colunas.forEach((col, ci) => {
    const x0 = cols === 2 ? 88 + ci * (Math.floor((948 - 28) / 2) + 28) : 88; let yy = y0;
    for (const e of col) {
      if (e.t === 't') { ctx.font = fnt('xbi', fs + 1); ctx.fillStyle = AZ3; ctx.fillText(e.c, x0, yy); yy += e.h; }
      else if (e.t === 'c') { ctx.font = fnt('bi', fs - 2); ctx.fillStyle = AZ3; ctx.fillText(e.c, x0 + 30, yy); yy += e.h; }
      else { ctx.fillStyle = AZ1; ctx.beginPath(); ctx.arc(x0 + 10, yy + fs * .42 + 6, 6, 0, 7); ctx.fill(); ctx.font = fnt('sb', fs); ctx.fillStyle = NAVY; e.c.forEach(l => { ctx.fillText(l, x0 + 30, yy); yy += lh; }); yy += gapI; }
    }
    yf = Math.max(yf, yy);
  });
  y = yf;
  if (R.ocorr) {
    const fo = Math.max(fs - 4, 17); ctx.font = fnt('sb', fo); const ls = quebra(ctx, 'OCORRÊNCIA – ' + R.ocorr, 948 - 32), hh = ls.length * Math.floor(fo * 1.3) + 20; y += 6;
    ctx.fillStyle = '#FDF0EE'; ctx.fillRect(88, y, 948, hh); ctx.strokeStyle = '#C0392B'; ctx.lineWidth = 3; ctx.strokeRect(89.5, y + 1.5, 945, hh - 3);
    ctx.fillStyle = '#7A1F1F'; let yy = y + 10; ls.forEach(l => { ctx.fillText(l, 104, yy); yy += Math.floor(fo * 1.3); }); y += hh;
  }
  const footY = 1266, topo = y + 14, area = footY - 10 - topo;
  if (area >= 120) {
    const px0 = 88, px1 = 1036, py0 = topo, py1 = footY - 10, nF = Math.min(fotos.length, MAXP);
    if (nF === 0) {
      ctx.strokeStyle = '#9CB2C6'; ctx.lineWidth = 2; ctx.strokeRect(px0, py0, px1 - px0, py1 - py0); ctx.font = fnt('b', 22); ctx.fillStyle = '#7F97AD';
      const m = 'Sem fotos neste report'; ctx.fillText(m, (px0 + px1) / 2 - ctx.measureText(m).width / 2, (py0 + py1) / 2 - 12);
    } else {
      const dist = { 1: [1], 2: [2], 3: [3], 4: [2, 2], 5: [3, 2], 6: [3, 3] }[nF], gap = 12, rowsN = dist.length, rh = (py1 - py0 - gap * (rowsN - 1)) / rowsN; let k = 0;
      dist.forEach((cn, r) => {
        const cwid = (px1 - px0 - gap * (cn - 1)) / cn;
        for (let c = 0; c < cn; c++, k++) {
          const x = px0 + c * (cwid + gap), yy = py0 + r * (rh + gap), im = fotos[k];
          ctx.fillStyle = '#E3EAF1'; ctx.fillRect(x, yy, cwid, rh);
          const sc = Math.min(cwid / im.width, rh / im.height), w = im.width * sc, h = im.height * sc; ctx.drawImage(im, x + (cwid - w) / 2, yy + (rh - h) / 2, w, h);
        }
      });
      if (totalFotos > nF) {
        const pt = `+${totalFotos - nF} fotos no PDF`; ctx.font = fnt('b', 20); const pw = ctx.measureText(pt).width + 28;
        ctx.fillStyle = LOGOAZ; rr(ctx, px1 - pw - 8, py1 - 44, pw, 36, 18); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText(pt, px1 - pw + 6, py1 - 38);
      }
    }
  }
  ctx.fillStyle = BG; ctx.fillRect(36, footY, W - 36, H - footY); ctx.font = fnt('sb', 19); ctx.fillStyle = '#3A5878';
  ctx.fillText(`Registro completo e fotos no relatório ${R.cod} (PDF)`, 88, footY + 30);
  const lw46 = logo.width * 46 / logo.height; ctx.drawImage(logo, 1036 - lw46, footY + 19, lw46, 46);
  return area;
}
async function gerarPostPNG(D, imgs) {
  const logo = await carregarImg('assets/logo_apia.png'), canvas = document.createElement('canvas');
  const R = { cod: REL.cod, dataBR: dataBR(REL.data), obraLbl: D.obraLbl, obraCampo: D.obraCampo, tec: REL.tecnico, equipe: [...(REL.eng ? ['Eng. resp.: ' + REL.eng] : []), ...(D.encs.length ? ['Encarregado(s): ' + D.encs.join(', ')] : []), ...D.equipe], curtos: D.curtos,
    ocorr: D.nc ? `NC: ${sx((D.nc.titulo.trim() || D.nc.fato.trim().slice(0, 90)).replace(/\.$/, ''))}; tratativa ${D.nc.ok ? 'concluída' : 'em andamento'}` : '' };
  const alvo = imgs.length ? (imgs.length >= 4 ? 450 : 400) : 120; let ok = false;
  for (const [cols, fs] of [[1, 24], [1, 22], [2, 22], [2, 21], [2, 20], [2, 19], [2, 18], [2, 17], [2, 16]]) {
    if (desenharPost(canvas, R, imgs, FOTOS.length, logo, fs, cols, null) >= alvo) { ok = true; break; }
  }
  if (!ok) { const tot = R.curtos.reduce((a, g) => a + g.itens.length, 0); for (let n = tot - 1; n > 0; n--) { if (desenharPost(canvas, R, imgs, FOTOS.length, logo, 16, 2, n) >= 380) break; } }
  return await canvasBlob(canvas, 'image/png');
}
function carregarImg(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }); }

/* ------------------------------------------------------------------ PDF (jsPDF) */
let _fontesPDF = null;
async function fontesPDF() {
  if (_fontesPDF) return _fontesPDF;
  const arq = { 'Fira-R': 'Regular', 'Fira-B': 'Bold', 'Fira-I': 'Italic', 'Fira-BI': 'BoldItalic', 'Fira-XBI': 'ExtraBoldItalic' };
  _fontesPDF = {};
  for (const [k, v] of Object.entries(arq)) { const r = await fetch(`fonts/FiraSans-${v}.ttf`); _fontesPDF[k] = await lerBlobB64(await r.blob()); }
  return _fontesPDF;
}
const hexRGB = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
async function gerarPDF(D, regs) {
  const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true }), F = await fontesPDF();
  doc.addFileToVFS('Fira-R.ttf', F['Fira-R']); doc.addFont('Fira-R.ttf', 'Fira', 'normal');
  doc.addFileToVFS('Fira-B.ttf', F['Fira-B']); doc.addFont('Fira-B.ttf', 'Fira', 'bold');
  doc.addFileToVFS('Fira-I.ttf', F['Fira-I']); doc.addFont('Fira-I.ttf', 'Fira', 'italic');
  doc.addFileToVFS('Fira-BI.ttf', F['Fira-BI']); doc.addFont('Fira-BI.ttf', 'Fira', 'bolditalic');
  doc.addFileToVFS('Fira-XBI.ttf', F['Fira-XBI']); doc.addFont('Fira-XBI.ttf', 'FiraXBI', 'normal');
  const M = 14, W = 182, PH = 297, fill = h => doc.setFillColor(...hexRGB(h)), tcol = h => doc.setTextColor(...hexRGB(h));
  let y = 12;
  const ensure = h => { if (y + h > PH - 16) { doc.addPage(); y = 14; } };
  const logoURL = await lerBlobDataURL(await (await fetch('assets/logo_apia.png')).blob()); const lg = await carregarImg('assets/logo_apia.png');
  doc.addImage(logoURL, 'PNG', M, y, 14 * lg.width / lg.height, 14);
  fill(LOGOAZ); doc.rect(M + W - 40, y + 2.5, 40, 9, 'F'); doc.setFont('FiraXBI', 'normal'); doc.setFontSize(14); tcol('#FFFFFF'); doc.text(REL.cod, M + W - 20, y + 9, { align: 'center' });
  y += 17; fill(AZ1); doc.rect(M, y, W, 10, 'F'); doc.setFontSize(15); doc.text('RELATÓRIO FOTOGRÁFICO DIÁRIO – QUALIDADE', M + 4, y + 7);
  y += 10; fill(AZ2); doc.rect(M, y, W, 8, 'F'); doc.setFont('Fira', 'bolditalic'); doc.setFontSize(10.5); doc.text(D.obraLbl, M + 4, y + 5.5);
  doc.setFont('Fira', 'bold'); doc.text(dataBR(REL.data), M + W - 4, y + 5.5, { align: 'right' }); y += 12;
  // tabela de identificação
  const cel = (x, yy, w, lb, vl, h = 7) => { fill(BG); doc.rect(x, yy, 24, h, 'F'); doc.setDrawColor(211, 220, 229); doc.rect(x, yy, w, h); doc.setFont('Fira', 'bold'); doc.setFontSize(7); tcol(AZ2); doc.text(lb.toUpperCase(), x + 2, yy + 4.5);
    doc.setFont('Fira', 'normal'); doc.setFontSize(9.5); tcol(NAVY); doc.text(doc.splitTextToSize(vl, w - 27), x + 26, yy + 4.7); };
  cel(M, y, 91, 'Obra', D.obraCampo); cel(M + 91, y, 91, 'Empresa', 'Construtora Ápia'); y += 7;
  cel(M, y, 91, 'Técnico', REL.tecnico); cel(M + 91, y, 91, 'Turno', REL.turno); y += 7;
  const hh = t => Math.max(7, 3.8 * doc.splitTextToSize(t || '-', 64).length + 3.2);
  { const e = REL.eng || '-', en = D.encs.join(', ') || '-', h2 = Math.max(hh(e), hh(en)); cel(M, y, 91, 'Eng. responsável', e, h2); cel(M + 91, y, 91, 'Encarregado(s)', en, h2); y += h2; }
  if (D.equipe.length) { const ls = doc.splitTextToSize(D.equipe.join('  |  '), W - 27), h = 3.8 * ls.length + 3.2; cel(M, y, W, 'Equipe', D.equipe.join('  |  '), h); y += h; }
  y += 6; ensure(14);
  const tituloSec = t => { ensure(14); fill(AZ1); doc.rect(M, y, 56, 6.5, 'F'); doc.setFont('FiraXBI', 'normal'); doc.setFontSize(9.5); tcol('#FFFFFF'); doc.text(t.toUpperCase(), M + 3, y + 4.6); y += 10; };
  tituloSec('Atividades executadas');
  for (const g of D.grupos) {
    if (g.titulo) { ensure(9); doc.setFont('Fira', 'bolditalic'); doc.setFontSize(10.5); tcol(AZ3); doc.text(g.titulo, M, y + 3); y += 6.5; }
    for (const it of g.itens) {
      doc.setFont('Fira', 'normal'); doc.setFontSize(9.5); const ls = doc.splitTextToSize(it, W - 8); ensure(4.6 * ls.length + 2);
      fill(AZ1); doc.circle(M + 2, y + 1.7, 0.8, 'F'); tcol(NAVY); doc.text(ls, M + 6, y + 2.6, { lineHeightFactor: 1.35 }); y += 4.6 * ls.length + 1.6;
    }
  }
  if (D.nc) {
    y += 4; tituloSec('Ocorrências');
    const partes = [['Assunto: ', D.nc.titulo], ['Fato: ', D.nc.fato], ['Tratativa: ', D.nc.trat], ['Status: ', D.nc.ok ? 'tratativa concluída' : 'tratativa em andamento']].filter(p => p[1].trim());
    doc.setFont('Fira', 'normal'); doc.setFontSize(9.5); const blocos = partes.map(p => doc.splitTextToSize(p[0] + p[1].trim(), W - 8)), h = blocos.reduce((a, b) => a + 4.6 * b.length + 1.2, 0) + 5;
    ensure(h); fill('#FDF0EE'); doc.setDrawColor(192, 57, 43); doc.setLineWidth(0.5); doc.rect(M, y, W, h, 'FD'); let yy = y + 5; tcol('#4A1414');
    blocos.forEach(b => { doc.text(b, M + 4, yy, { lineHeightFactor: 1.35 }); yy += 4.6 * b.length + 1.2; }); y += h + 2; doc.setLineWidth(0.2);
  }
  y += 5; tituloSec('Registro fotográfico');
  const nomesCat = { nc: 'Não conformidade', trat: 'Tratativa', ativ: D.nc ? 'Atividades do dia' : 'Fotos do dia' }; let nFoto = 0;
  for (const cat of ['nc', 'trat', 'ativ']) {
    const lista = regs.filter(r => r.cat === cat); if (!lista.length) continue;
    ensure(12); doc.setFont('Fira', 'bold'); doc.setFontSize(9.5); tcol(AZ2); doc.text(`${nomesCat[cat]} · ${lista.length} foto(s)`, M, y + 3); y += 6;
    for (let i = 0; i < lista.length; i += 2) {
      doc.setFont('Fira', 'normal'); doc.setFontSize(7.5);
      const par = lista.slice(i, i + 2), dims = par.map(r => { const k = Math.min(88 / r.w, 66 / r.h); return [r.w * k, r.h * k]; }), legs = par.map(r => r.leg ? doc.splitTextToSize(r.leg, 88) : []), hMax = Math.max(...dims.map((d, q) => d[1] + 3.4 * legs[q].length));
      ensure(hMax + 8);
      for (let j = 0; j < par.length; j++) {
        nFoto++; const x = M + j * 94; doc.addImage(par[j].dataUrl, 'JPEG', x, y, dims[j][0], dims[j][1]);
        doc.setFont('Fira', 'normal'); doc.setFontSize(7.5); tcol('#4A6A8A'); doc.text(`Foto ${String(nFoto).padStart(2, '0')} · ${dataBR(REL.data)}`, x, y + dims[j][1] + 3.5); if (legs[j].length) { tcol(NAVY); doc.text(legs[j], x, y + dims[j][1] + 7, { lineHeightFactor: 1.2 }); }
      }
      y += hMax + 7;
    }
  }
  if (!regs.length) { doc.setFont('Fira', 'normal'); doc.setFontSize(9.5); tcol(NAVY); doc.text('Nenhuma foto anexada a este relatório.', M, y + 3); }
  const np = doc.getNumberOfPages();
  for (let p = 1; p <= np; p++) { doc.setPage(p); doc.setFont('Fira', 'normal'); doc.setFontSize(8); tcol('#5A7089'); doc.text(`${REL.cod} · ${D.obraLbl} · ${dataBR(REL.data)}`, M, 290); doc.text(`Página ${p} de ${np}`, M + W, 290, { align: 'right' }); }
  return doc.output('blob');
}

/* ------------------------------------------------------------------ geração + pacote */
async function atribuirCodigo() {
  if (REL.cod) return;
  const todos = await dbAll('rel');
  const dup = todos.find(r => r.uuid !== REL.uuid && r.cod && r.sigla === REL.sigla && r.data === REL.data && r.turno === REL.turno && (r.sub || '') === (REL.sub || ''));
  if (dup && confirm(`Já existe o relatório ${dup.cod} desta frente, data e turno.\nOK = abrir esse relatório para editar (recomendado)\nCancelar = criar um novo mesmo assim`)) { await abrirRelatorio(dup.uuid); throw new Error('aberto-existente'); }
  const c = ((await dbGet('meta', 'cont_' + REL.sigla)) || 0) + 1; await dbPut('meta', c, 'cont_' + REL.sigla); REL.cod = `${REL.sigla}_${pad3(c)}`;
}
async function gerar() {
  coletar();
  if (!REL.tecnico) { toast('Defina seu perfil primeiro.'); ir('perfil'); return; }
  if (!REL.data) { toast('Informe a data.'); return; }
  const grupos = parseAtiv(REL.ativ); if (!grupos.length) { toast('Descreva ao menos uma atividade.'); $('#f-ativ').focus(); return; }
  if (!FOTOS.length && !confirm('Nenhuma foto anexada. Gerar mesmo assim?')) return;
  if (FOTOS.length && !postOrdenadas().length && !confirm('Nenhuma foto escolhida (★) para o post. Gerar sem fotos no post?')) return;
  const btn = $('#b-gerar'); btn.disabled = true; btn.textContent = 'Gerando…';
  try {
    { const L = (await dbGet('meta', 'lista')) || { tecnicos: [], frentes: [] }; L.subs = L.subs || {}; L.engs = L.engs || []; L.encs = L.encs || [];
      if (REL.sub && !subsDe(REL.sigla).includes(REL.sub)) (L.subs[REL.sigla] = L.subs[REL.sigla] || []).push(REL.sub);
      if (REL.eng && !L.engs.includes(REL.eng)) L.engs.push(REL.eng);
      await dbPut('meta', L, 'lista'); await mesclarListas(); }
    await atribuirCodigo(); await carregarFontes(); REL.versao++;
    const D = montarDados();
    const regs = []; // todas as fotos, em ordem de relatório
    for (const f of D.fotosOrd) { const r = await fotoGet(REL.uuid + '/' + f.id); regs.push({ id: f.id, cat: f.cat, leg: f.leg || '', blob: r.main, w: r.w, h: r.h, dataUrl: await lerBlobDataURL(r.main) }); }
    const imgsPost = []; for (const f of postOrdenadas()) { const r = regs.find(x => x.id === f.id); imgsPost.push(await createImageBitmap(r.blob)); }
    const png = await gerarPostPNG(D, imgsPost); imgsPost.forEach(b => b.close && b.close());
    const pdf = await gerarPDF(D, regs), leg = legendaTexto(D);
    const pkg = { versao: 1, app: APP_VERSAO, uuid: REL.uuid, codigo: REL.cod, sigla: REL.sigla, frente: D.f.nome, obra_lbl: D.obraLbl, obra: D.f.obra, data: REL.data, turno: REL.turno, tecnico: REL.tecnico,
      subfrente: REL.sub, engenheiro: REL.eng, encarregados: D.encs, equipe: D.equipe, grupos: D.grupos, ocorrencia: D.nc ? { titulo: D.nc.titulo.trim(), fato: D.nc.fato.trim(), tratativa: D.nc.trat.trim(), concluida: !!D.nc.ok } : null,
      fotos: regs.map((r, i) => ({ arquivo: `fotos/foto_${String(i + 1).padStart(2, '0')}.jpg`, cat: r.cat, leg: r.leg, post: (FOTOS.find(f => f.id === r.id) || {}).post || 0 })),
      versao_relatorio: REL.versao, gerado_em: new Date().toISOString() };
    const zip = new JSZip(); zip.file('relatorio.json', JSON.stringify(pkg, null, 1)); zip.file(`${REL.cod}.pdf`, pdf); zip.file(`${REL.cod}_post.png`, png); zip.file(`${REL.cod}_legenda.txt`, leg);
    regs.forEach((r, i) => zip.file(`fotos/foto_${String(i + 1).padStart(2, '0')}.jpg`, r.blob));
    const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
    const sufixo = REL.versao > 1 ? `_v${REL.versao}` : '';
    ULT = { post: new File([png], `${REL.cod}_post.png`, { type: 'image/png' }), pacote: new File([zipBlob], `${REL.cod}_pacote${sufixo}.zip`, { type: 'application/zip' }), pdf, leg };
    REL.status = 'gerado'; REL.sujo = false; await salvarAgora();
    $('#fin-cod').textContent = `${REL.cod} · ${dataBR(REL.data)} · ${D.obraLbl}`;
    if ($('#fin-img').src.startsWith('blob:')) URL.revokeObjectURL($('#fin-img').src); $('#fin-img').src = blobParaURL(png);
    $('#fin-dica').textContent = `Pacote: ${(zipBlob.size / 1048576).toFixed(1)} MB (relatório PDF + ${regs.length} foto(s) + dados). “Enviar ao grupo” abre o compartilhamento: escolha o grupo do WhatsApp.`;
    ir('final');
  } catch (e) { if (e.message !== 'aberto-existente') { console.error(e); toast('Erro ao gerar: ' + e.message, 6000); } }
  finally { btn.disabled = false; btn.textContent = 'Gerar post e relatório'; }
}
async function compartilhar(arquivos, texto) {
  if (navigator.canShare && navigator.canShare({ files: arquivos })) {
    try { await navigator.share({ files: arquivos, title: REL.cod, text: texto }); REL.enviado = new Date().toISOString(); await salvarAgora(); return true; }
    catch (e) { if (e.name === 'AbortError') return true; console.error(e); }
  }
  baixar(arquivos); toast('Este navegador não compartilha arquivos: baixei no celular. Anexe no WhatsApp.', 6000); return false;
}
function baixar(arquivos) { arquivos.forEach((f, i) => setTimeout(() => { const a = document.createElement('a'); a.href = blobParaURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); }, i * 900)); }

/* ------------------------------------------------------------------ histórico */
async function listarHist() {
  const l = (await dbAll('rel')).filter(r => r.fotos.length || r.ativ.trim() || r.cod).sort((a, b) => b.atualizado.localeCompare(a.atualizado)), el = $('#lista-hist'); el.innerHTML = '';
  if (!l.length) el.innerHTML = '<p class="dica">Nada por aqui ainda.</p>';
  for (const r of l) {
    const d = document.createElement('div'); d.className = 'hist-item';
    const tags = [r.cod ? '' : '<span class="tag">rascunho</span>', r.sujo ? '<span class="tag">alterado: gere de novo</span>' : '', r.enviado ? '<span class="tag">enviado</span>' : (r.cod ? '<span class="tag">não enviado</span>' : '')].join('');
    d.innerHTML = `<div class="info"><b>${r.cod || 'Sem código'}</b> ${tags}<small>${dataBR(r.data)} · ${r.turno} · ${r.sigla} · ${r.fotos.length} foto(s)</small></div><button>Abrir</button><button class="perigo">✕</button>`;
    const [ab, ex] = d.querySelectorAll('button'); ab.onclick = () => abrirRelatorio(r.uuid);
    ex.onclick = async () => { if (!confirm(`Excluir ${r.cod || 'este rascunho'} deste celular? (O pacote já enviado não é afetado.)`)) return; for (const f of r.fotos) await dbDel('fotos', r.uuid + '/' + f.id); await dbDel('rel', r.uuid); if (REL && REL.uuid === r.uuid) { REL = null; await novoRelatorio(true); } listarHist(); };
    el.appendChild(d);
  }
}
async function abrirRelatorio(id) {
  await salvarAgora(); const r = await dbGet('rel', id); if (!r) return; REL = r; FOTOS = [];
  for (const f of REL.fotos) { const reg = await fotoGet(REL.uuid + '/' + f.id); if (reg) FOTOS.push({ id: f.id, cat: f.cat, post: f.post, leg: f.leg || '', thumbUrl: blobParaURL(reg.thumb), w: reg.w, h: reg.h }); }
  await dbPut('meta', REL.uuid, 'atual'); preencher(); ir('form');
}

/* ------------------------------------------------------------------ início */
async function iniciar() {
  await carregarConfig(); await mesclarListas(); PERFIL = await dbGet('meta', 'perfil');
  document.querySelectorAll('#abas button').forEach(b => b.onclick = () => { if (b.dataset.v === 'form' && !PERFIL) { toast('Defina o perfil primeiro.'); return ir('perfil'); } salvarAgora(); ir(b.dataset.v); });
  $('#p-salvar').onclick = salvarPerfil;
  ['f-turno', 'f-data', 'f-equipe', 'f-ativ', 'f-nc-titulo', 'f-nc-fato', 'f-nc-trat', 'f-nc-ok'].forEach(i => $('#' + i).addEventListener('input', () => { if (i === 'f-ativ') verAtiv(); agendarSalvar(); }));
  $('#f-nc-on').onchange = () => { $('#nc-campos').hidden = !$('#f-nc-on').checked; agendarSalvar(); };
  $('#f-fotos').onchange = async e => { if (e.target.files.length) { await adicionarFotos(e.target.files); e.target.value = ''; } };
  $('#b-gerar').onclick = gerar; $('#b-voltar').onclick = () => ir('form'); $('#b-novo').onclick = () => novoRelatorio(); $('#b-novo2').onclick = () => novoRelatorio();
  $('#b-enviar').onclick = () => compartilhar([ULT.post, ULT.pacote], ULT.leg);
  $('#b-env-post').onclick = () => compartilhar([ULT.post], ULT.leg); $('#b-env-pac').onclick = () => compartilhar([ULT.pacote], '');
  $('#b-baixar').onclick = () => baixar([ULT.post, ULT.pacote]);
  $('#lb-fechar').onclick = fecharLB; $('#lb-ant').onclick = () => abrirLB(LB.i - 1); $('#lb-prox').onclick = () => abrirLB(LB.i + 1);
  $('#lb-cena').onclick = () => $('#lb-cena').classList.toggle('zoom');
  $('#lb-star').onclick = () => { alternarPost(FOTOS[LB.i].id); atualizarLB(); };
  $('#lb-cat').onchange = () => { FOTOS[LB.i].cat = $('#lb-cat').value; agendarSalvar(); };
  $('#lb-del').onclick = excluirFoto; $('#lb-leg').oninput = () => { FOTOS[LB.i].leg = $('#lb-leg').value; agendarSalvar(); };
  $('#f-cam').onchange = async e => { if (e.target.files.length) { await adicionarFotos(e.target.files, { camera: true }); e.target.value = ''; } };
  $('#f-sub').onchange = () => { $('#f-sub-novo-l').hidden = $('#f-sub').value !== NOVO; agendarSalvar(); }; $('#f-sub-novo').oninput = agendarSalvar; $('#f-eng').oninput = agendarSalvar; $('#f-enc').oninput = agendarSalvar;
  $('#f-frente').addEventListener('change', () => { montarSub($('#f-frente').value, ''); agendarSalvar(); });
  { const zona = $('#v-form'); ['dragover', 'dragenter'].forEach(ev => zona.addEventListener(ev, e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); $('#galeria').classList.add('arrastando'); } }));
    ['dragleave', 'drop'].forEach(ev => zona.addEventListener(ev, () => $('#galeria').classList.remove('arrastando')));
    zona.addEventListener('drop', e => { if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); adicionarFotos([...e.dataTransfer.files].filter(f => /^image\//.test(f.type) || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name))); } }); }
  const rede = () => { const e = $('#status-rede'); e.classList.toggle('off', !navigator.onLine); e.title = navigator.onLine ? 'Online (funciona offline também)' : 'Offline – tudo continua funcionando'; };
  addEventListener('online', rede); addEventListener('offline', rede); rede();
  montarPerfil();
  if (!PERFIL) { ir('perfil'); }
  else {
    const atual = await dbGet('meta', 'atual'); const r = atual && await dbGet('rel', atual);
    if (r) await abrirRelatorio(r.uuid); else await novoRelatorio(true);
    ir('form');
  }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) { navigator.serviceWorker.register('sw.js').catch(() => { }); let rec = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (rec || !navigator.serviceWorker.controller) return; rec = true; if (!$('#v-final') || $('#v-final').hidden) location.reload(); }); }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
}
iniciar();
