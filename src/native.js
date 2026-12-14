// Capa nativa de Changuito: reemplaza lo que en la versión web hacía Claude.
// Expone window.claude.use(...) con la misma forma que usa la app, y window.N con funciones del teléfono.
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { Camera } from '@capacitor/camera';
import { Geolocation } from '@capacitor/geolocation';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { App } from '@capacitor/app';
import { BarcodeScanner, BarcodeFormat } from '@capacitor-mlkit/barcode-scanning';
import { TextRecognition } from '@capacitor-mlkit/text-recognition';
import { initializeApp } from 'firebase/app';
import { getAI, getGenerativeModel, GoogleAIBackend } from 'firebase/ai';
import { initializeAppCheck, CustomProvider } from 'firebase/app-check';
import CONFIG from './config.js';

const NATIVE = Capacitor.isNativePlatform();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const normP = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9%]+/g, ' ').trim();
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const toNum = s => { s = String(s || '').replace(/[^\d.,-]/g, ''); if (!s) return 0; if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); else if (/\.\d{3}$/.test(s)) s = s.replace(/\./g, ''); const n = parseFloat(s); return isFinite(n) ? n : 0; };
const blobToB64 = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(b); });

/* ---------------- base de datos local (IndexedDB) ---------------- */
const IDB = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => { const r = indexedDB.open('chg-local', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const tx = (m, fn) => open().then(d => new Promise((res, rej) => { const t = d.transaction('docs', m); const q = fn(t.objectStore('docs')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }));
  return { all: () => open().then(d => new Promise((res, rej) => { const out = {}; const t = d.transaction('docs'); const c = t.objectStore('docs').openCursor(); c.onsuccess = () => { const cur = c.result; if (cur) { out[cur.key] = cur.value; cur.continue(); } }; t.oncomplete = () => res(out); t.onerror = () => rej(t.error); })), put: (k, v) => tx('readwrite', o => o.put(v, k)), del: k => tx('readwrite', o => o.delete(k)), clear: () => tx('readwrite', o => o.clear()) };
})();
const mem = new Map(); const docL = new Map(); const colL = new Map();
const clone = v => JSON.parse(JSON.stringify(v));
const parentOf = path => path.split('/').slice(0, -1).join('/');
const docSnap = path => ({ exists: mem.has(path), id: path.split('/').pop(), data: () => (mem.has(path) ? clone(mem.get(path)) : undefined), metadata: { fromCache: false } });
const colSnap = path => ({ docs: [...mem.keys()].filter(k => parentOf(k) === path).map(docSnap), metadata: { fromCache: false } });
function notify(path) { (docL.get(path) || []).forEach(f => setTimeout(() => f(docSnap(path)), 0)); const par = parentOf(path); (colL.get(par) || []).forEach(f => setTimeout(() => f(colSnap(par)), 0)); }
const on = (map, k, f) => { if (!map.has(k)) map.set(k, new Set()); map.get(k).add(f); return () => map.get(k).delete(f); };
const localDb = {
  doc: path => ({
    get: async () => docSnap(path),
    set: async d => { mem.set(path, clone(d)); await IDB.put(path, clone(d)); notify(path); },
    update: async d => { mem.set(path, Object.assign(clone(mem.get(path) || {}), clone(d))); await IDB.put(path, mem.get(path)); notify(path); },
    delete: async () => { mem.delete(path); await IDB.del(path); notify(path); },
    onSnapshot: (f) => { setTimeout(() => f(docSnap(path)), 0); return on(docL, path, f); }
  }),
  collection: path => ({ get: async () => colSnap(path), onSnapshot: (f) => { setTimeout(() => f(colSnap(path)), 0); return on(colL, path, f); } })
};
const dbReady = (async () => {
  try { const all = await IDB.all(); Object.entries(all).forEach(([k, v]) => mem.set(k, v)); } catch (e) {}
  // promos de Jumbo incluidas en la app (y actualización opcional por internet)
  try {
    const local = await fetch('promos.json').then(r => r.json());
    const cur = mem.get('promos/jumbo-salta');
    if (!cur || (local.actualizado || '') > (cur.actualizado || '')) await localDb.doc('promos/jumbo-salta').set(local);
  } catch (e) {}
  if (CONFIG.promosUrl) {
    try {
      const r = await http('GET', CONFIG.promosUrl);
      const d = typeof r === 'string' ? JSON.parse(r) : r;
      const cur = mem.get('promos/jumbo-salta');
      if (d && Array.isArray(d.promos) && (!cur || (d.actualizado || '') > (cur.actualizado || ''))) await localDb.doc('promos/jumbo-salta').set(d);
    } catch (e) {}
  }
  return localDb;
})();

/* ---------------- HTTP (sin restricciones de CORS en el teléfono) ---------------- */
async function http(method, url, data, headers) {
  if (NATIVE) {
    const r = await CapacitorHttp.request({ method, url, data, headers: Object.assign({ 'Accept': 'application/json' }, headers || {}), connectTimeout: 15000, readTimeout: 20000 });
    if (r.status >= 400) throw new Error('HTTP ' + r.status);
    return r.data;
  }
  const r = await fetch(url, { method, body: data, headers });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { return t; }
}

/* ---------------- Gemini (Firebase AI Logic, plan gratuito) ---------------- */
let models = null;
function geminiReady() {
  if (models) return true;
  const f = CONFIG.firebase || {};
  if (!f.apiKey || !f.appId) return false;
  try {
    const app = initializeApp(f);
    // Verificación de aplicaciones (App Check): Firebase la exige para usar Gemini.
    // La app usa un token de depuración registrado en la consola de Firebase.
    if (CONFIG.appCheckDebugToken) {
      self.FIREBASE_APPCHECK_DEBUG_TOKEN = CONFIG.appCheckDebugToken;
      initializeAppCheck(app, { provider: new CustomProvider({ getToken: async () => { throw new Error('sin proveedor'); } }), isTokenAutoRefreshEnabled: false });
    }
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    const gc = { responseMimeType: 'application/json', temperature: 0.1 };
    models = [CONFIG.geminiModel || 'gemini-flash-lite-latest', CONFIG.geminiRespaldo].filter(Boolean).map(m => getGenerativeModel(ai, { model: m, generationConfig: gc }));
    return true;
  } catch (e) { return false; }
}
async function gemini(prompt, blobs) {
  const parts = [{ text: prompt }];
  for (const b of blobs) parts.push({ inlineData: { mimeType: b.type || 'image/jpeg', data: await blobToB64(b) } });
  let err = null;
  for (const [i, m] of models.entries()) {
    try {
      const r = await Promise.race([m.generateContent(parts), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), i === 0 ? 30000 : 70000))]);
      const t = r.response.text().trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
      return JSON.parse(t);
    } catch (e) { err = e; }
  }
  throw err || new Error('Gemini no respondió');
}

/* ---------------- lectura de texto en el teléfono (ML Kit, gratis y sin internet) ---------------- */
async function blobPath(blob, name) {
  const data = await blobToB64(blob);
  await Filesystem.writeFile({ path: name, data, directory: Directory.Cache });
  return (await Filesystem.getUri({ path: name, directory: Directory.Cache })).uri;
}
let ocrHook = null;
async function ocr(blob, i = 0) {
  if (ocrHook) return ocrHook(blob, i);
  if (!NATIVE) throw new Error('ocr');
  const r = await TextRecognition.processImage({ path: await blobPath(blob, 'ocr' + i + '.jpg') });
  const lines = [];
  (r.blocks || []).forEach((b, bi) => (b.lines || []).forEach(l => lines.push({ text: l.text, block: bi, box: l.boundingBox || { left: 0, top: 0, right: 0, bottom: 0 }, els: (l.elements || []).map(e => ({ text: e.text, box: e.boundingBox || { top: 0, bottom: 0 } })) })));
  lines.sort((a, b) => (a.box.top - b.box.top) || (a.box.left - b.box.left));
  return { text: r.text || '', blocks: (r.blocks || []).map(b => b.text), lines };
}
const PRICE_RE = /\$?\s*\d{1,3}(?:[.\s]\d{3})+(?:,\d{1,2})?|\$?\s*\d+,\d{2}|\$\s*\d{2,6}/g;
function promoFromText(t) {
  const u = normP(t);
  let m;
  if ((m = u.match(/\b(\d)\s*x\s*(\d)\b/)) && +m[1] > +m[2]) return { tipo: 'nxm', n: +m[1], m: +m[2] };
  if ((m = u.match(/llev\w*\s*(\d+)\D{0,12}pag\w*\s*(\d+)/))) return { tipo: 'nxm', n: +m[1], m: +m[2] };
  if ((m = u.match(/(?:2|seg)\w*\s*(?:unid\w*\s*)?al\s*(\d{1,3})\s*(?:%|off|de desc)/)) || (m = u.match(/(\d{1,3})\s*(?:%|off)\s*(?:en\s*)?(?:la\s*)?(?:2|seg)\w*\s*unid/))) return { tipo: 'second', n: 2, m: +m[1] };
  if ((m = u.match(/(\d{1,2})\s*(?:%|por ciento)\s*(?:off|dto|desc|de desc|de descuento)?/))) return { tipo: 'pct', n: 0, m: +m[1] };
  return { tipo: 'none', n: 0, m: 0 };
}
async function productFromImage(blob) {
  const o = await ocr(blob);
  let best = null;
  for (const l of o.lines) {
    for (const e of l.els) {
      const t = e.text; if (!/\d/.test(t)) continue;
      const mm = t.match(PRICE_RE); if (!mm) continue;
      const v = toNum(mm[0]); if (v < 10 || v > 5000000) continue;
      const h = (e.box.bottom || 0) - (e.box.top || 0);
      if (!best || h > best.h) best = { v, h };
    }
    if (!best) { const mm = l.text.match(PRICE_RE); if (mm) { const v = toNum(mm[0]); const h = l.box.bottom - l.box.top; if (v >= 10 && (!best || h > best.h)) best = { v, h }; } }
  }
  const words = o.lines.map(l => l.text.trim()).filter(t => /[a-záéíóúñ]{3,}/i.test(t) && !/precio|oferta|\$|c\/u|unitario|sin impuestos|iva|vigencia|codigo|cod\./i.test(t));
  const nombre = words.sort((a, b) => b.length - a.length)[0] || '';
  const ref = /precio\s*(x|por|\/)\s*(kg|kilo|lt|litro|un)/i.test(o.text);
  const unidad = !ref && /x\s*kg|por\s*kg|\/\s*kg|el\s*kg|el\s*kilo|por\s*kilo/i.test(o.text) ? 'kg' : 'u';
  const pr = promoFromText(o.text);
  return { nombre: nombre.replace(/\s+/g, ' ').slice(0, 70), precio: best ? best.v : 0, unidad, promo: { tipo: pr.tipo, n: pr.n, m: pr.m, cond: /tarjeta|banco|modo|app/i.test(o.text) && pr.tipo !== 'none' ? 'Revisá si pide tarjeta o app' : '' }, nota: 'Leído sin IA: revisá el precio y el nombre.' };
}
const DIAS = [['domingo', 0], ['lunes', 1], ['martes', 2], ['miercoles', 3], ['jueves', 4], ['viernes', 5], ['sabado', 6]];
function diasDe(u) {
  if (/todos los dias/.test(u)) return [0, 1, 2, 3, 4, 5, 6];
  const out = new Set(); let m;
  const rx = /(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\s+a\s+(lunes|martes|miercoles|jueves|viernes|sabado|domingo)/g;
  while ((m = rx.exec(u))) { const a = DIAS.find(d => d[0] === m[1])[1], b = DIAS.find(d => d[0] === m[2])[1]; for (let k = a; ; k = (k + 1) % 7) { out.add(k); if (k === b) break; } }
  DIAS.forEach(([n, k]) => { if (new RegExp('\\b' + n + 's?\\b').test(u)) out.add(k); });
  return [...out];
}
const MEDIOS = [['modo', 'modo', 'MODO'], ['macro', 'macro', 'Banco Macro'], ['nacion', 'nacion', 'Banco Nación'], ['santander', 'santander', 'Santander'], ['galicia', 'galicia', 'Galicia'], ['bbva', 'bbva', 'BBVA'], ['icbc', 'icbc', 'ICBC'], ['supervielle', 'supervielle', 'Supervielle'], ['credicoop', 'credicoop', 'Credicoop'], ['patagonia', 'patagonia', 'Patagonia'], ['hipotecario', 'hipotecario', 'Hipotecario'], ['comafi', 'comafi', 'Comafi'], ['masventas', 'masventas', 'Masventas'], ['ciudad', 'ciudad', 'Banco Ciudad'], ['provincia', 'provincia', 'Banco Provincia'], ['cuenta dni', 'cuentadni', 'Cuenta DNI'], ['mercado pago', 'mercadopago', 'Mercado Pago'], ['naranja', 'naranjax-inicial', 'Naranja X'], ['cencopay', 'cencopay-credito', 'CencoPay'], ['american express', 'amex', 'American Express'], ['amex', 'amex', 'American Express'], ['jubilad', 'jubilado', 'Jubilados']];
async function promosFromImage(blob) {
  const o = await ocr(blob);
  const blocks = o.blocks.map(normP);
  const out = []; let lastDias = [];
  blocks.forEach((u, i) => {
    const d = diasDe(u); if (d.length) lastDias = d;
    const pm = u.match(/(\d{1,2})\s*%/); if (!pm) return;
    const ctx = [blocks[i - 1] || '', u, blocks[i + 1] || ''].join(' ');
    const md = MEDIOS.find(([k]) => ctx.includes(k));
    const dias = d.length ? d : (diasDe(ctx).length ? diasDe(ctx) : lastDias);
    if (!dias.length) return;
    const TP = /tope\D{0,20}(\d{1,3}(?:[ .]\d{3})+|\d{4,7})/;
    const tp = (u + ' ' + (blocks[i + 1] || '')).match(TP);
    const p = { dias, medio: md ? md[2] : 'Promo bancaria', tag: md ? md[1] : 'otro', pct: +pm[1], tipo: /reintegro/.test(ctx) ? 'Reintegro' : 'Descuento en caja', tope: tp ? toNum(tp[1]) : 0, topeTxt: /semana/.test(ctx) ? 'por semana' : /dia\b/.test(ctx) ? 'por día' : /compra/.test(ctx) ? 'por compra' : 'por mes', min: 0, canal: '', cond: /debito/.test(ctx) && !/credito/.test(ctx) ? 'Solo débito' : '' };
    if (!out.some(x => x.medio === p.medio && x.pct === p.pct && x.dias.join() === p.dias.join())) out.push(p);
  });
  return { promos: out, nota: out.length ? 'Leído sin IA: revisá cada promo antes de guardarla.' : '' };
}
async function ticketFromImages(blobs, cart) {
  const lines = [];
  for (let i = 0; i < blobs.length; i++) { const o = await ocr(blobs[i], i); o.lines.forEach(l => lines.push(l.text)); }
  const AMT = /(-?\s*\$?\s*-?\d{1,3}(?:\.\d{3})*,\d{2})\s*-?$/;
  const items = []; let total = 0, gen = 0;
  for (const raw of lines) {
    const t = raw.trim(); const m = t.match(AMT); if (!m) continue;
    let v = toNum(m[1]); const neg = /-/.test(m[1]) || /-\s*$/.test(t);
    const label = t.slice(0, m.index).trim(); const u = norm(label);
    if (/\btotal\b/.test(u) && !/sub/.test(u)) { total = Math.max(total, Math.abs(v)); continue; }
    if (/subtotal|vuelto|efectivo|tarjeta|recibido|iva|cambio|pago/.test(u)) continue;
    if (neg || /dto|desc|promo|ahorro|bonif|reintegro/.test(u)) { v = -Math.abs(v); if (items.length && !/total|tarjeta|banco/.test(u)) items[items.length - 1].cobrado += v; else gen += Math.abs(v); continue; }
    if (!label || v <= 0) continue;
    if (items.length && items.length < 400 && /^\d+[,.]?\d*\s*x\s*\$?/.test(u)) { items[items.length - 1].cobrado = v; continue; }
    items.push({ texto: label, cobrado: v, toks: new Set(u.split(' ').filter(w => w.length >= 3 || /^\d+$/.test(w))) });
  }
  const used = new Set(); const lineas = [];
  for (const c of cart) {
    const ct = norm(c.nombre).split(' ').filter(w => w.length >= 3 || /^\d+$/.test(w));
    let best = -1, bs = 0;
    items.forEach((it, i) => { if (used.has(i)) return; let s = 0; ct.forEach(w => { if ([...it.toks].some(t => t === w || (w.length >= 4 && (t.startsWith(w.slice(0, 4)) || w.startsWith(t.slice(0, 4)))))) s++; }); const sc = s / Math.max(1, ct.length); if (sc > bs) { bs = sc; best = i; } });
    if (best >= 0 && bs >= 0.34) { used.add(best); lineas.push({ id: c.id, texto: items[best].texto, cobrado: Math.round(items[best].cobrado * 100) / 100, estado: 'ok', detalle: '' }); }
    else lineas.push({ id: c.id, texto: '', cobrado: 0, estado: 'falta_en_ticket', detalle: 'No lo encontré en el ticket (lectura sin IA)' });
  }
  items.forEach((it, i) => { if (!used.has(i)) lineas.push({ id: '', texto: it.texto, cobrado: it.cobrado, estado: 'no_cargado', detalle: '' }); });
  return { supermercado: '', fecha: '', total_ticket: total, lineas, descuentos_sin_asignar: gen, nota: 'Leído sin IA: la comparación puede fallar. Revisá a mano los productos marcados.' };
}
async function barcodeFromImage(blob) {
  let code = '';
  if (NATIVE) { try { const r = await BarcodeScanner.readBarcodesFromImage({ path: await blobPath(blob, 'bc.jpg'), formats: [BarcodeFormat.Ean13, BarcodeFormat.Ean8, BarcodeFormat.UpcA, BarcodeFormat.UpcE] }); code = (r.barcodes && r.barcodes[0] && r.barcodes[0].rawValue) || ''; } catch (e) {} }
  return { codigo: code, nombre: '', seguro: false };
}
async function sampleJson(prompt, opts) {
  const imgs = (opts && opts.images) || [];
  if (geminiReady()) { try { return await gemini(prompt, imgs); } catch (e) { if (!imgs.length || !NATIVE) throw Object.assign(new Error('Gemini no respondió'), { code: e && /429|quota|exhausted/i.test(String(e)) ? 'rate_limited' : 'upstream_error' }); } }
  if (!imgs.length) throw new Error('Sin IA');
  if (/carteles de precio/.test(prompt)) return productFromImage(imgs[0]);
  if (/auditor de tickets/.test(prompt)) { let cart = []; try { cart = JSON.parse(prompt.split('Changuito: ')[1].split('\n')[0]); } catch (e) {} return ticketFromImages(imgs, cart); }
  if (/promociones de un supermercado/.test(prompt)) return promosFromImage(imgs[0]);
  if (/c[oó]digo de barras/.test(prompt)) return barcodeFromImage(imgs[0]);
  throw new Error('Tarea desconocida');
}
const sample = Object.assign((p, o) => sampleJson(p, o).then(v => ({ text: JSON.stringify(v) })), { json: sampleJson, limits: async () => ({ images: true }) });

/* ---------------- descargas: guardar y compartir ---------------- */
const downloads = {
  save: async ({ filename, data }) => {
    const b64 = typeof data === 'string' ? btoa(unescape(encodeURIComponent(data))) : await blobToB64(data);
    if (!NATIVE) { const a = document.createElement('a'); a.href = 'data:application/octet-stream;base64,' + b64; a.download = filename; a.click(); return; }
    await Filesystem.writeFile({ path: filename, data: b64, directory: Directory.Cache });
    const { uri } = await Filesystem.getUri({ path: filename, directory: Directory.Cache });
    await Share.share({ title: filename, files: [uri] });
  }
};

/* ---------------- window.claude (misma interfaz que la versión web) ---------------- */
window.claude = {
  use: async name => {
    if (name === 'db') return dbReady;
    if (name === 'user') return { id: async () => 'local', isOwner: async () => true };
    if (name === 'sample') return sample;
    if (name === 'downloads') return downloads;
    return null;
  }
};

/* ---------------- funciones del teléfono para la app ---------------- */
const N = window.N = { native: NATIVE, geminiReady, _test: { productFromImage, ticketFromImages, promosFromImage, setOcr: f => { ocrHook = f; } } };
// cámara nativa: foto liviana, sin abrir la cámara dentro del navegador
N.pickPhoto = async (inputId, gallery) => {
  try {
    let r;
    if (gallery) { const g = await Camera.chooseFromGallery({ quality: 70, targetWidth: 1400, limit: 1 }); r = g.results && g.results[0]; }
    else r = await Camera.takePhoto({ quality: 70, targetWidth: 1400, correctOrientation: true, saveToGallery: false });
    if (!r || !r.webPath) return;
    const blob = await fetch(r.webPath).then(x => x.blob());
    const file = new File([blob], 'foto.jpg', { type: 'image/jpeg' });
    const el = document.getElementById(inputId); const dt = new DataTransfer(); dt.items.add(file); el.files = dt.files;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  } catch (e) { /* cancelado */ }
};
// escáner de código de barras en vivo
N.scanBarcode = async () => {
  try {
    const av = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
    if (!av.available) { await BarcodeScanner.installGoogleBarcodeScannerModule(); await sleep(1500); }
    const r = await BarcodeScanner.scan({ formats: [BarcodeFormat.Ean13, BarcodeFormat.Ean8, BarcodeFormat.UpcA, BarcodeFormat.UpcE] });
    return (r.barcodes && r.barcodes[0] && r.barcodes[0].rawValue) || '';
  } catch (e) { return ''; }
};
// GPS
N.getPos = async () => {
  const perm = await Geolocation.checkPermissions().catch(() => ({}));
  if (perm.location !== 'granted') { const p = await Geolocation.requestPermissions().catch(() => ({})); if (p.location !== 'granted' && p.coarseLocation !== 'granted') throw { code: 1 }; }
  const p = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  return { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() };
};
// supermercados cercanos (OpenStreetMap, gratis)
N.nearby = async (pos) => {
  const q = `[out:json][timeout:12];(node(around:350,${pos.lat},${pos.lon})[shop~"^(supermarket|convenience|wholesale)$"];way(around:350,${pos.lat},${pos.lon})[shop~"^(supermarket|wholesale)$"];);out center 20;`;
  const r = await http('POST', 'https://overpass-api.de/api/interpreter', 'data=' + encodeURIComponent(q), { 'Content-Type': 'application/x-www-form-urlencoded' });
  const d = typeof r === 'string' ? JSON.parse(r) : r;
  const R = 6371e3, t = Math.PI / 180;
  return (d.elements || []).map(e => { const la = e.lat || (e.center && e.center.lat), lo = e.lon || (e.center && e.center.lon); const tg = e.tags || {}; let n = (tg.brand && tg.name && !norm(tg.name).includes(norm(tg.brand))) ? tg.brand + ' ' + tg.name : (tg.name || tg.brand || ''); const dl = (la - pos.lat) * t, dn = (lo - pos.lon) * t; const x = Math.sin(dl / 2) ** 2 + Math.cos(pos.lat * t) * Math.cos(la * t) * Math.sin(dn / 2) ** 2; return { name: n.trim(), lat: la, lon: lo, d: 2 * R * Math.asin(Math.sqrt(x)) }; }).filter(x => x.name).sort((a, b) => a.d - b.d);
};
// búsqueda de ofertas de favoritos en sitios VTEX (Jumbo, Disco, Vea, Carrefour)
const STORES = [['Jumbo', 'https://www.jumbo.com.ar'], ['Disco', 'https://www.disco.com.ar'], ['Vea', 'https://www.vea.com.ar'], ['Carrefour', 'https://www.carrefour.com.ar']];
function offerOf(p, store, host) {
  const it = (p.items || [])[0]; if (!it) return null; const s = (it.sellers || [])[0]; if (!s) return null; const co = s.commertialOffer || {};
  const price = +co.Price || 0; const before = +co.PriceWithoutDiscount || 0; if (!price || !co.AvailableQuantity && co.IsAvailable === false) return null;
  const teasers = [...(co.Teasers || []), ...(co.PromotionTeasers || [])].map(x => x && (x['<Name>'] || x.Name || x.name)).filter(Boolean);
  const promo = teasers.filter(n => /\d/.test(n)).join(' · ').slice(0, 80);
  const markdown = before > price * 1.01;
  if (!markdown && !promo) return null;
  return { super: store, producto: p.productName, precio: price, precioAntes: markdown ? before : undefined, promo, lleva: 1, link: host + '/' + p.linkText + '/p' };
}
N.searchOffers = async (favs, onProgress) => {
  const items = [];
  for (const [fi, f] of favs.entries()) {
    onProgress && onProgress(fi + 1, favs.length);
    for (const [store, host] of STORES) {
      try {
        const url = f.ean ? `${host}/api/catalog_system/pub/products/search?fq=alternateIds_Ean:${f.ean}` : `${host}/api/catalog_system/pub/products/search?ft=${encodeURIComponent(String(f.name).replace(/\(verificá\)/, '').slice(0, 60))}&_from=0&_to=4`;
        let r = await http('GET', url); if (typeof r === 'string') r = JSON.parse(r);
        if (!Array.isArray(r) || !r.length) continue;
        let p = r[0];
        if (!f.ean) { const ft = norm(f.name).split(' ').filter(w => w.length >= 3); const sc = x => { const n = norm(x.productName); return ft.filter(w => n.includes(w)).length / Math.max(1, ft.length); }; p = r.slice().sort((a, b) => sc(b) - sc(a))[0]; if (sc(p) < 0.6) continue; }
        const o = offerOf(p, store, host); if (o) items.push(Object.assign({ favId: f.id }, o));
      } catch (e) {}
      await sleep(250);
    }
  }
  return { fecha: today(), nota: 'Revisé Jumbo, Disco, Vea y Carrefour online.', items };
};
// identificar un código de barras por internet (Open Food Facts y catálogo de Jumbo)
N.lookupOnline = async (ean) => {
  try { let r = await http('GET', `https://www.jumbo.com.ar/api/catalog_system/pub/products/search?fq=alternateIds_Ean:${ean}`); if (typeof r === 'string') r = JSON.parse(r); if (Array.isArray(r) && r[0]) return r[0].productName; } catch (e) {}
  try { let r = await http('GET', `https://world.openfoodfacts.org/api/v2/product/${ean}.json?fields=product_name,brands,quantity`); if (typeof r === 'string') r = JSON.parse(r); const p = r && r.product; if (p && p.product_name) return [p.brands && p.brands.split(',')[0], p.product_name, p.quantity].filter(Boolean).join(' '); } catch (e) {}
  return '';
};
// notificaciones
N.notify = async (title, body) => { if (!NATIVE) return; try { const p = await LocalNotifications.requestPermissions(); if (p.display !== 'granted') return; await LocalNotifications.schedule({ notifications: [{ id: Math.floor(Math.random() * 1e6) + 10, title, body }] }); } catch (e) {} };
N.dailyReminder = async (on, hour = 8, minute = 30) => {
  if (!NATIVE) return false;
  try { await LocalNotifications.cancel({ notifications: [{ id: 1 }] }); if (!on) return true; const p = await LocalNotifications.requestPermissions(); if (p.display !== 'granted') return false; await LocalNotifications.schedule({ notifications: [{ id: 1, title: 'Ofertas de tus favoritos', body: 'Tocá para buscar las ofertas de hoy.', schedule: { on: { hour, minute }, allowWhileIdle: true } }] }); return true; } catch (e) { return false; }
};
N.onResume = f => { if (NATIVE) App.addListener('resume', f); };
// copia de seguridad
N.exportBackup = async () => {
  await dbReady;
  const ls = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); ls[k] = localStorage.getItem(k); }
  const data = JSON.stringify({ app: 'changuito', version: 1, fecha: new Date().toISOString(), docs: Object.fromEntries(mem), localStorage: ls });
  await downloads.save({ filename: `changuito-respaldo-${today()}.json`, data });
};
N.importBackup = async (text) => {
  const d = JSON.parse(text); if (!d || d.app !== 'changuito' || !d.docs) throw new Error('No es un respaldo de Changuito');
  await IDB.clear(); mem.clear();
  for (const [k, v] of Object.entries(d.docs)) { mem.set(k, v); await IDB.put(k, v); }
  if (d.localStorage) { localStorage.clear(); Object.entries(d.localStorage).forEach(([k, v]) => localStorage.setItem(k, v)); }
};

/* ---------------- precios oficiales SEPA (Precios Claros) ---------------- */
const PIDB = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => { const r = indexedDB.open('chg-precios', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const tx = (m, fn) => open().then(d => new Promise((res, rej) => { const t = d.transaction('p', m); const q = fn(t.objectStore('p')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }));
  return { get: k => tx('readonly', o => o.get(k)), put: (k, v) => tx('readwrite', o => o.put(v, k)) };
})();
const PRE = {};
const PMETA = 'chg-precios-meta';
const pmeta = () => { try { return JSON.parse(localStorage.getItem(PMETA)) || {}; } catch (e) { return {}; } };
N.preciosProvs = () => { try { return JSON.parse(localStorage.getItem('chg-provs')) || ['salta', 'tucuman']; } catch (e) { return ['salta', 'tucuman']; } };
N.setPreciosProvs = v => { try { localStorage.setItem('chg-provs', JSON.stringify(v)); } catch (e) {} };
N.preciosInfo = () => pmeta();
N.preciosConfigurado = () => !!(CONFIG.preciosBase && !CONFIG.preciosBase.includes('__REPO__'));
// provincia según la ubicación (rectángulos aproximados; Tucumán primero porque es más chica)
N.provDe = (pos) => {
  if (!pos) return null; const { lat, lon } = pos;
  if (lat <= -26.05 && lat >= -28.05 && lon >= -66.25 && lon <= -64.45) return 'tucuman';
  if (lat <= -21.9 && lat >= -26.45 && lon >= -68.6 && lon <= -62.3) return 'salta';
  return null;
};
// soloProv: baja solo esa provincia (la actualización automática baja solo la provincia donde estás)
N.syncPrecios = async (force, soloProv) => {
  if (!N.preciosConfigurado()) return { ok: false, msg: 'Los precios oficiales se activan cuando la app se compila en GitHub.' };
  const base = CONFIG.preciosBase;
  const idx = await fetch(base + 'indice.json?t=' + Date.now()).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  const meta = pmeta(); let n = 0;
  for (const prov of (soloProv ? [soloProv] : N.preciosProvs())) {
    if (!(idx.provincias || []).includes(prov)) continue;
    meta['chk_' + prov] = today();
    if (!force && meta[prov] && meta[prov] >= idx.fecha) continue;
    const txt = await fetch(base + prov + '.json?t=' + Date.now()).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); });
    await PIDB.put(prov, txt); delete PRE[prov]; meta[prov] = idx.fecha; n++;
  }
  meta.revisado = today(); try { localStorage.setItem(PMETA, JSON.stringify(meta)); } catch (e) {}
  return { ok: true, fecha: idx.fecha, n };
};
async function loadProv(prov) { if (PRE[prov]) return PRE[prov]; const t = await PIDB.get(prov).catch(() => null); if (!t) return null; PRE[prov] = JSON.parse(t); return PRE[prov]; }
N.precioDe = async (ean) => {
  ean = String(ean || '').replace(/\D/g, ''); const items = []; let desc = '', marca = '', fecha = '';
  for (const prov of N.preciosProvs()) {
    const d = await loadProv(prov); if (!d) continue;
    const pr = d.p[ean] || d.p['0' + ean] || (ean[0] === '0' ? d.p[ean.slice(1)] : null) || d.p[ean.padStart(13, '0')]; if (!pr) continue;
    desc = desc || pr[0]; marca = marca || pr[1]; fecha = d.fecha;
    for (const g of pr[2]) {
      const sucs = g[g.length - 1]; const promos = [];
      for (let i = 1; i < g.length - 1; i += 2) promos.push({ precio: g[i], leyenda: d.leyendas[g[i + 1]] || '' });
      for (const si of sucs) { const s = d.sucursales[si] || {}; items.push({ prov, si, cadena: s.c, nombre: s.n, loc: s.loc, dir: s.dir, lat: s.lat, lon: s.lon, precio: g[0], promos }); }
    }
  }
  return { ean, desc, marca, fecha, items };
};
N.sucursalesCerca = async (pos) => {
  const out = []; const t = Math.PI / 180;
  for (const prov of N.preciosProvs()) {
    const d = await loadProv(prov); if (!d) continue;
    d.sucursales.forEach((s, si) => { if (s.lat == null || s.lon == null) return; const dl = (s.lat - pos.lat) * t, dn = (s.lon - pos.lon) * t; const x = Math.sin(dl / 2) ** 2 + Math.cos(pos.lat * t) * Math.cos(s.lat * t) * Math.sin(dn / 2) ** 2; out.push({ prov, si, cadena: s.c, nombre: s.n, loc: s.loc, dir: s.dir, d: 2 * 6371e3 * Math.asin(Math.sqrt(x)) }); });
  }
  return out.sort((a, b) => a.d - b.d);
};
N.promoFromText = promoFromText;
N.barcodeFromBlob = async (blob) => (await barcodeFromImage(blob)).codigo;
