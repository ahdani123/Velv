/* =========================================================
   SECURITY: PBKDF2 (100K) + ENCRYPTED CONFIG + COOLDOWN
   ========================================================= */
let masterKey = null;
let cfg = {};
let entries = [];
let viewMode = localStorage.getItem('gv_mode') || 'feed';
let aiFilter = 'all'; // 'all' | 'ai' | 'real'
let genderFilter = '';
let favOnly = false;
let isBlurred = false;
let idleTimer = null;
const urlCache = new Map();
const feedIdxMap = new Map();

const $ = id => document.getElementById(id);
const GENDERS = {
  girl:'👩 Girl', boy:'👨 Boy', androgynous:'⚧ Andro',
  couple:'💑 Couple', girls:'👭 Girls', boys:'👬 Boys'
};

function esc(s=''){ return String(s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
let toastT = null;
function toast(m){ const t=$('toast'); t.textContent=m; t.classList.add('show'); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove('show'),2600); }

async function deriveKey(password, saltBytes, iterations = 100000) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name:'PBKDF2', salt:saltBytes, iterations, hash:'SHA-256' }, base, { name:'AES-GCM', length:256 }, false, ['encrypt','decrypt']);
}
async function hashCheck(password, saltB64) {
  const salt = Uint8Array.from(atob(saltB64), c => c.charCodeAt(0));
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name:'PBKDF2', salt, iterations:100000, hash:'SHA-256' }, base, 256);
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}
async function encryptJsonWithMaster(obj, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const buf = await crypto.subtle.encrypt({ name:'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
  return JSON.stringify({ iv: btoa(String.fromCharCode(...iv)), data: btoa(String.fromCharCode(...new Uint8Array(buf))) });
}
async function decryptJsonWithMaster(rawStr, key) {
  const p = JSON.parse(rawStr);
  const iv = Uint8Array.from(atob(p.iv), c => c.charCodeAt(0));
  const data = Uint8Array.from(atob(p.data), c => c.charCodeAt(0));
  const plain = await crypto.subtle.decrypt({ name:'AES-GCM', iv }, key, data);
  return JSON.parse(new TextDecoder().decode(plain));
}

function initLockScreen() {
  const savedHash = localStorage.getItem('gv_pwd_hash');
  const lockEl = $('lockScreen'), appEl = $('appRoot'), p1 = $('pwd1'), p2 = $('pwd2'), btn = $('lockBtn'), cd = $('lockCooldown');
  lockEl.hidden = false; appEl.hidden = true; p1.value = ''; p2.value = '';

  if (!savedHash) {
    $('lockTitle').textContent = '🛡 Buat Master Password';
    $('lockDesc').textContent = 'Mengenkripsi data Koofr & API Key di browser ini (minimal 4 karakter).';
    p2.hidden = false; btn.textContent = 'Buat & Masuk';
    btn.onclick = async () => {
      if (p1.value.length < 4) return toast('Minimal 4 karakter');
      if (p1.value !== p2.value) return toast('Password tidak cocok');
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const saltB64 = btoa(String.fromCharCode(...salt));
      const h = await hashCheck(p1.value, saltB64);
      masterKey = await deriveKey(p1.value, salt, 100000);
      localStorage.setItem('gv_pwd_salt', saltB64);
      localStorage.setItem('gv_pwd_hash', h);
      cfg = { url:'https://app.koofr.net/dav/Koofr/PromptVault', autoLock:120000, blurOnHide:true };
      localStorage.setItem('gv_vault_cfg', await encryptJsonWithMaster(cfg, masterKey));
      unlockSuccess();
    };
  } else {
    $('lockTitle').textContent = '🔒 Velvet Gallery Terkunci';
    $('lockDesc').textContent = 'Masukkan Master Password untuk mendekripsi vault.';
    p2.hidden = true; btn.textContent = 'Buka Vault';

    const tryUnlock = async () => {
      const waitUntil = Number(localStorage.getItem('gv_lockout') || 0);
      if (Date.now() < waitUntil) {
        cd.textContent = `Tunggu ${Math.ceil((waitUntil - Date.now()) / 1000)} detik sebelum coba lagi.`;
        return;
      }
      const saltB64 = localStorage.getItem('gv_pwd_salt') || '';
      const h = await hashCheck(p1.value, saltB64);
      if (h !== savedHash) {
        const fails = Number(localStorage.getItem('gv_fails') || 0) + 1;
        localStorage.setItem('gv_fails', String(fails));
        if (fails >= 5) {
          localStorage.setItem('gv_lockout', String(Date.now() + 30000));
          cd.textContent = 'Terlalu banyak salah! Tunggu 30 detik.';
        } else {
          cd.textContent = `Password salah (${fails}/5)`;
        }
        p1.value = '';
        return;
      }
      localStorage.removeItem('gv_fails'); localStorage.removeItem('gv_lockout'); cd.textContent = '';
      const salt = Uint8Array.from(atob(saltB64), c => c.charCodeAt(0));
      masterKey = await deriveKey(p1.value, salt, 100000);
      const encCfg = localStorage.getItem('gv_vault_cfg');
      cfg = encCfg ? await decryptJsonWithMaster(encCfg, masterKey) : {};
      unlockSuccess();
    };
    btn.onclick = tryUnlock;
    p1.onkeydown = ev => { if (ev.key === 'Enter') tryUnlock(); };
  }
}

async function unlockSuccess() {
  $('lockScreen').hidden = true;
  $('appRoot').hidden = false;
  await openDB();
  entries = await idbAll();
  renderView();
  resetIdleTimer();
  if (koofrReady()) syncCloud({ quiet: true });
}

function lockApp() {
  masterKey = null; cfg = {};
  for (const u of urlCache.values()) if (u.startsWith('blob:')) URL.revokeObjectURL(u);
  urlCache.clear();
  $('galleryContainer').innerHTML = '';
  initLockScreen();
}

function resetIdleTimer() {
  clearTimeout(idleTimer);
  const ms = Number(cfg.autoLock ?? 120000);
  if (ms > 0 && masterKey) idleTimer = setTimeout(lockApp, ms);
}
['click', 'touchstart', 'keydown', 'scroll'].forEach(ev => window.addEventListener(ev, resetIdleTimer, { passive: true }));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && cfg.blurOnHide !== false) toggleBlur(true);
});

window.changeMasterPassword = async function () {
  if (!masterKey) return;
  const np = window.prompt('Masukkan Master Password baru (min 4 karakter):');
  if (!np || np.length < 4) return toast('Minimal 4 karakter');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const saltB64 = btoa(String.fromCharCode(...salt));
  const h = await hashCheck(np, saltB64);
  masterKey = await deriveKey(np, salt, 100000);
  localStorage.setItem('gv_pwd_salt', saltB64);
  localStorage.setItem('gv_pwd_hash', h);
  localStorage.setItem('gv_vault_cfg', await encryptJsonWithMaster(cfg, masterKey));
  toast('Master Password diperbarui!');
};

/* =========================================================
   INDEXEDDB
   ========================================================= */
let db = null;
function openDB() {
  return new Promise((res, rej) => {
    const req = indexedDB.open('velvet_viewer_v1', 1);
    req.onupgradeneeded = e => {
      const d = e.target.result;
      if (!d.objectStoreNames.contains('entries')) d.createObjectStore('entries', { keyPath: 'id' });
    };
    req.onsuccess = e => { db = e.target.result; res(); };
    req.onerror = () => rej(req.error);
  });
}
const idbAll = () => new Promise(res => { const r = db.transaction('entries').objectStore('entries').getAll(); r.onsuccess = () => res(r.result || []); });
const idbPut = v => new Promise(res => { const r = db.transaction('entries','readwrite').objectStore('entries').put(v); r.onsuccess = () => res(); });
const idbClear = () => new Promise(res => { const r = db.transaction('entries','readwrite').objectStore('entries').clear(); r.onsuccess = () => res(); });

/* =========================================================
   KOOFR WEBDAV + TVAULT1 AES-256
   ========================================================= */
function koofrReady() { return Boolean(cfg.worker && cfg.url && cfg.user && cfg.pass); }
function davBuildUrl(relPath, isDir=false) {
  const b = String(cfg.url||'').trim().replace(/\/+$/,''), r = String(relPath||'').replace(/^\/+|\/+$/g,'');
  if (!r) return isDir ? `${b}/` : b;
  const enc = r.split('/').filter(Boolean).map(s => encodeURIComponent(s)).join('/');
  return isDir ? `${b}/${enc}/` : `${b}/${enc}`;
}
async function davFetch(targetUrl, { method='GET', headers={}, body=undefined } = {}) {
  const w = String(cfg.worker||'').trim().replace(/\/+$/,'');
  const auth = 'Basic ' + btoa(unescape(encodeURIComponent(`${cfg.user}:${cfg.pass}`)));
  return fetch(`${w}?url=${encodeURIComponent(targetUrl)}`, {
    method: (method==='PROPFIND'||method==='MKCOL') ? 'POST' : method,
    headers: { 'Authorization':auth, 'X-Target-Url':targetUrl, 'X-Dav-Method':method, ...headers },
    body
  });
}
async function tVaultCrypt(uint8, password, encrypt = true) {
  const derive = async salt => {
    const bk = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name:'PBKDF2', salt, iterations:65536, hash:'SHA-256' }, bk, { name:'AES-GCM', length:256 }, false, ['encrypt','decrypt']);
  };
  if (encrypt) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const cip = await crypto.subtle.encrypt({ name:'AES-GCM', iv, tagLength:128 }, await derive(salt), uint8);
    const out = new Uint8Array(35 + cip.byteLength);
    out.set(new TextEncoder().encode('TVAULT1'), 0); out.set(salt, 7); out.set(iv, 23); out.set(new Uint8Array(cip), 35);
    return out;
  } else {
    if (uint8.byteLength <= 35 || new TextDecoder().decode(uint8.subarray(0,7)) !== 'TVAULT1') return uint8;
    if (!password) throw new Error('Password Enkripsi File kosong');
    return new Uint8Array(await crypto.subtle.decrypt({ name:'AES-GCM', iv:uint8.subarray(23,35), tagLength:128 }, await derive(uint8.subarray(7,23)), uint8.subarray(35)));
  }
}

async function fetchImageUrl(relPath) {
  if (!relPath) return '';
  if (relPath.startsWith('data:') || relPath.startsWith('blob:')) return relPath;
  if (urlCache.has(relPath)) return urlCache.get(relPath);
  if (!koofrReady()) return '';
  const fu = davBuildUrl(relPath, false);
  const cache = 'caches' in window ? await caches.open('velvet_img_v1') : null;
  if (cache) {
    const hit = await cache.match(fu);
    if (hit) { const u = URL.createObjectURL(await hit.blob()); urlCache.set(relPath, u); return u; }
  }
  const r = await davFetch(fu);
  if (!r.ok) return '';
  const plain = await tVaultCrypt(new Uint8Array(await r.arrayBuffer()), cfg.enc || '', false);
  const mime = relPath.endsWith('.png') ? 'image/png' : (relPath.endsWith('.webp') ? 'image/webp' : 'image/jpeg');
  const blob = new Blob([plain], { type: mime });
  if (cache) await cache.put(fu, new Response(blob, { headers:{'Content-Type':mime} }));
  const objUrl = URL.createObjectURL(blob);
  urlCache.set(relPath, objUrl);
  return objUrl;
}

function parseDavList(xml, dirUrl) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const reqPath = decodeURIComponent(new URL(dirUrl).pathname).replace(/\/+$/,'');
  const out = [];
  for (const resp of doc.getElementsByTagNameNS('*','response')) {
    const h = resp.getElementsByTagNameNS('*','href')[0]; if (!h) continue;
    let p = (h.textContent||'').trim(); if (/^https?:/i.test(p)) p = new URL(p).pathname;
    const dec = decodeURIComponent(p).replace(/\/+$/,''); if (!dec || dec === reqPath) continue;
    const name = dec.split('/').pop(); if (!name || name === '.nomedia') continue;
    out.push({ name, isDir: resp.getElementsByTagNameNS('*','collection').length > 0 });
  }
  return out;
}

let vaultMetaExtra = {};
async function writeVaultBack() {
  if (!koofrReady()) return;
  const payloadObj = { app:'tensor-art-prompt-vault', version:3, updatedAt:new Date().toISOString(), ...vaultMetaExtra, entries };
  const plain = new TextEncoder().encode(JSON.stringify(payloadObj, null, 2));
  const body = cfg.enc ? await tVaultCrypt(plain, cfg.enc, true) : plain;
  await davFetch(davBuildUrl('vault.json', false), { method:'PUT', headers:{'Content-Type':'application/octet-stream'}, body });
}

async function syncCloud({ quiet = false } = {}) {
  if (!koofrReady()) { if (!quiet) openSettings(); return; }
  const btn = $('syncBtn'); btn.disabled = true; btn.textContent = '🔄 …';
  try {
    const r = await davFetch(davBuildUrl('vault.json', false));
    if (!r.ok) throw new Error('HTTP ' + r.status + ' saat baca vault.json');
    const plain = await tVaultCrypt(new Uint8Array(await r.arrayBuffer()), cfg.enc || '', false);
    const data = JSON.parse(new TextDecoder().decode(plain));
    const { entries: list, ...rest } = data;
    vaultMetaExtra = rest;
    const incoming = Array.isArray(data) ? data : (list || []);
    const byId = new Map(entries.map(e => [e.id, e]));
    await idbClear();
    entries = [];
    for (const it of incoming) {
      if (!it || !it.id) continue;
      if (!it.mediaType) it.mediaType = detectAiHeuristic(it);
      await idbPut(it);
      entries.push(it);
    }

    // Cek juga apakah ada gambar baru di images/ atau real/ yang belum masuk vault.json
    const PXML = '<?xml version="1.0" encoding="utf-8"?><D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/></D:prop></D:propfind>';
    const tracked = new Set(); entries.forEach(e => (e.images||[]).forEach(p => tracked.add(p)));
    const newImgs = [];
    async function walkDav(relDir) {
      const du = davBuildUrl(relDir, true);
      const pr = await davFetch(du, { method:'PROPFIND', headers:{'Depth':'1','Content-Type':'application/xml'}, body:PXML });
      if (pr.status !== 200 && pr.status !== 207) return;
      for (const item of parseDavList(await pr.text(), du)) {
        const nextRel = relDir ? `${relDir}/${item.name}` : item.name;
        if (item.isDir) await walkDav(nextRel);
        else if (/\.(png|jpe?g|webp|gif)$/i.test(item.name) && !tracked.has(nextRel)) newImgs.push({ relPath: nextRel, name: item.name });
      }
    }
    await walkDav('images');
    for (const ni of newImgs) {
      const e = {
        id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2,6),
        title: ni.name.replace(/\.[^.]+$/,'').replace(/[-_]+/g,' '),
        prompt: '', images: [ni.relPath], mediaType: 'unknown',
        createdAt: Date.now(), updatedAt: Date.now()
      };
      await idbPut(e); entries.push(e);
    }
    if (newImgs.length) await writeVaultBack();

    $('koofrDot').classList.add('ok');
    renderView();
    if (!quiet) toast(`Sync selesai · ${entries.length} kartu${newImgs.length ? ` (+${newImgs.length} baru)` : ''}`);
  } catch (err) {
    $('koofrDot').classList.remove('ok');
    if (!quiet) alert('Sync gagal:\n' + err.message);
  } finally {
    btn.disabled = false; btn.textContent = '🔄 Sync';
  }
}

/* =========================================================
   FILTER AI VS FOTO ASLI (HEURISTIK + GEMINI VISION)
   ========================================================= */
function detectAiHeuristic(e) {
  if (e.mediaType === 'ai' || e.mediaType === 'real') return e.mediaType;
  const p = String(e.params || '');
  const pr = String(e.prompt || '');
  const img0 = String((e.images && e.images[0]) || '');
  if (/Steps:\s*\d|CFG scale:|Sampler:|KSampler:|ADetailer|Model:\s*(?!-)/i.test(p)) return 'ai';
  if (e.gen?.model || e.negativePrompt || /<lora:|masterpiece|best quality|1girl|1boy/i.test(pr)) return 'ai';
  if (/^images\/.*\/?TA-\d{4}|ComfyUI/i.test(img0)) return 'ai';
  return 'unknown';
}

async function classifyUnknownWithGemini() {
  if (!cfg.gemini) { openSettings(); return toast('Isi Gemini API Key di ⚙ untuk klasifikasi visual'); }
  const targets = entries.filter(e => e.images?.length && detectAiHeuristic(e) === 'unknown');
  if (!targets.length) return toast('Semua kartu sudah terklasifikasi (AI / Asli)!');
  const btn = $('classifyBtn'); btn.disabled = true; btn.textContent = '🤖 Cek…';
  let done = 0;
  try {
    for (const e of targets) {
      const src = await fetchImageUrl(e.images[0]); if (!src) continue;
      const b = await (await fetch(src)).blob();
      const b64 = await new Promise(r => { const rd=new FileReader(); rd.onloadend=()=>r(rd.result.split(',')[1]); rd.readAsDataURL(b); });
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', {
        method: 'POST',
        headers: { 'Content-Type':'application/json', 'x-goog-api-key': cfg.gemini },
        body: JSON.stringify({
          contents: [{ role:'user', parts:[
            { text: 'Classify this image strictly as ONE word: "real" (real-life camera photograph of real people/places) or "ai" (AI generated art, anime, illustration, CGI, 3D render, or synthetic AI portrait).' },
            { inlineData: { mimeType: b.type || 'image/jpeg', data: b64 } }
          ]}]
        })
      });
      if (!res.ok) continue;
      const j = await res.json();
      const ans = (j?.candidates?.[0]?.content?.parts?.[0]?.text || '').toLowerCase();
      e.mediaType = ans.includes('real') ? 'real' : 'ai';
      e.updatedAt = Date.now(); await idbPut(e); done++;
    }
    await writeVaultBack(); renderView(); toast(`Klasifikasi selesai: ${done} gambar diperiksa`);
  } finally { btn.disabled = false; btn.textContent = '🤖 Cek Asli/AI'; }
}

window.toggleMediaTypeManual = async function (id) {
  const e = entries.find(x => x.id === id); if (!e) return;
  const cur = detectAiHeuristic(e);
  e.mediaType = (cur === 'real') ? 'ai' : 'real';
  e.updatedAt = Date.now(); await idbPut(e); await writeVaultBack();
  renderView();
  if ($('lightboxModal').classList.contains('open')) openLightbox(id);
  toast(e.mediaType === 'real' ? 'Ditandai: 📷 Foto Asli' : 'Ditandai: 🤖 Gambar AI');
};

/* =========================================================
   DOWNLOAD (BIASA / TERENKRIPSI TERSEMBUNYI / OFFLINE)
   ========================================================= */
window.downloadPlainImage = async function (id, idx = 0) {
  const e = entries.find(x => x.id === id), p = e?.images?.[idx]; if (!p) return;
  const src = await fetchImageUrl(p); if (!src) return toast('Gambar belum tersedia');
  const a = document.createElement('a'); a.href = src;
  a.download = p.split('/').pop() || `${e.title || 'img'}.png`; a.click();
  toast('Gambar didownload');
};

window.downloadEncryptedHidden = async function (id, idx = 0) {
  const e = entries.find(x => x.id === id), p = e?.images?.[idx]; if (!p) return;
  const src = await fetchImageUrl(p); if (!src) return toast('Gambar belum tersedia');
  const pass = cfg.enc || window.prompt('Buat password untuk mengunci file ini:');
  if (!pass) return;
  const plain = new Uint8Array(await (await (await fetch(src)).blob()).arrayBuffer());
  const enc = await tVaultCrypt(plain, pass, true);
  const url = URL.createObjectURL(new Blob([enc], { type:'application/octet-stream' }));
  const a = document.createElement('a'); a.href = url;
  a.download = (p.split('/').pop() || 'secret') + '.tvault'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('File terenkripsi (.tvault) didownload — tidak akan muncul di Galeri HP!');
};

/* =========================================================
   RENDER UI (FEED IG + GRID + LIGHTBOX)
   ========================================================= */
function setViewMode(m) { viewMode = m; localStorage.setItem('gv_mode', m); $('modeFeedBtn').classList.toggle('on', m==='feed'); $('modeGridBtn').classList.toggle('on', m==='grid'); renderView(); }
function setAiFilter(f) { aiFilter = f; document.querySelectorAll('#aiFilterPills [data-ai]').forEach(b => b.classList.toggle('on', b.dataset.ai === f)); renderView(); }
function toggleFavFilter() { favOnly = !favOnly; $('favFilterPill').classList.toggle('on', favOnly); renderView(); }
function toggleBlur(force) { isBlurred = typeof force === 'boolean' ? force : !isBlurred; document.body.classList.toggle('blur-on', isBlurred); $('blurBtn').classList.toggle('on', isBlurred); $('blurBtn').textContent = isBlurred ? '🙈 Blur ON' : '👁 Blur'; }

async function toggleFav(id) {
  const e = entries.find(x => x.id === id); if (!e) return;
  e.starred = !e.starred; e.updatedAt = Date.now(); await idbPut(e); await writeVaultBack();
  renderView(); if ($('lightboxModal').classList.contains('open')) openLightbox(id);
}

function getFiltered() {
  const q = $('searchInput').value.trim().toLowerCase();
  return entries.filter(e => {
    if (!e.images || !e.images.length) return false;
    if (favOnly && !e.starred) return false;
    const mt = detectAiHeuristic(e);
    if (aiFilter === 'ai' && mt !== 'ai' && mt !== 'unknown') return false;
    if (aiFilter === 'real' && mt !== 'real') return false;
    if (genderFilter && e.gender !== genderFilter) return false;
    if (q && !(e.title + ' ' + (e.caption||'')).toLowerCase().includes(q)) return false;
    return true;
  }).sort((a,b) => (b.createdAt||0) - (a.createdAt||0));
}

function renderGenderPills() {
  const counts = {}; Object.keys(GENDERS).forEach(k => counts[k]=0);
  entries.forEach(e => { if (e.gender && counts[e.gender] !== undefined) counts[e.gender]++; });
  $('genderPills').innerHTML = `<button class="pill ${genderFilter===''?'on':''}" onclick="genderFilter='';renderView()">Semua (${entries.length})</button>` +
    Object.entries(GENDERS).filter(([k]) => counts[k]>0).map(([k,lbl]) => `<button class="pill ${genderFilter===k?'on':''}" onclick="genderFilter='${k}';renderView()">${lbl} (${counts[k]})</button>`).join('');
}

function renderView() {
  $('modeFeedBtn').classList.toggle('on', viewMode==='feed'); $('modeGridBtn').classList.toggle('on', viewMode==='grid');
  renderGenderPills();
  const list = getFiltered();
  const con = $('galleryContainer'), emp = $('emptyBox');
  if (!list.length) { con.innerHTML = ''; emp.hidden = false; return; }
  emp.hidden = true;

  if (viewMode === 'feed') {
    con.className = 'feed-wrap';
    con.innerHTML = list.map(e => {
      const imgs = e.images || [], idx = feedIdxMap.get(e.id) || 0, mt = detectAiHeuristic(e);
      const badge = mt === 'real' ? '📷 Asli' : '🤖 AI';
      const cap = e.caption || '';
      return `
        <article class="ig-post" data-id="${e.id}">
          <div class="ig-head">
            <div class="ig-user">
              <div class="ig-ava">${GENDERS[e.gender]?.slice(0,2) || '◈'}</div>
              <div style="min-width:0">
                <div class="ig-title">${esc(e.title || 'Untitled')}</div>
                <div class="ig-sub">${badge} · ${new Date(e.createdAt||Date.now()).toLocaleDateString()}</div>
              </div>
            </div>
            <button class="btn ${e.starred?'warn':''}" onclick="toggleFav('${e.id}')">${e.starred?'★':'☆'}</button>
          </div>
          <div class="ig-media">
            <img data-srcpath="${esc(imgs[idx])}" alt="" />
            ${imgs.length > 1 ? `<span class="ig-idx">${idx+1}/${imgs.length}</span><button class="ig-nav prev" onclick="stepFeed('${e.id}',-1)">‹</button><button class="ig-nav next" onclick="stepFeed('${e.id}',1)">›</button>` : ''}
          </div>
          <div class="ig-actions">
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button class="btn" onclick="downloadPlainImage('${e.id}', ${idx})">⬇️ Simpan</button>
              <button class="btn" onclick="downloadEncryptedHidden('${e.id}', ${idx})" title="Simpan terenkripsi (.tvault) agar tidak muncul di Galeri HP">🔒 Tersembunyi</button>
            </div>
            <div style="display:flex;gap:6px">
              <button class="btn" onclick="toggleMediaTypeManual('${e.id}')">${badge}</button>
              <button class="btn" onclick="openLightbox('${e.id}')">ℹ</button>
            </div>
          </div>
          ${cap ? `<div class="ig-cap"><b>💬</b>${esc(cap)}</div>` : ''}
        </article>`;
    }).join('');
  } else {
    con.className = 'grid-wrap';
    con.innerHTML = list.map(e => {
      const mt = detectAiHeuristic(e), badge = mt === 'real' ? '📷 Asli' : '🤖 AI', cap = e.caption || '';
      return `
        <div class="g-card" onclick="openLightbox('${e.id}')">
          <img data-srcpath="${esc(e.images[0])}" alt="" />
          <span class="g-badge">${badge}</span>
          <button class="g-star ${e.starred?'on':''}" onclick="event.stopPropagation();toggleFav('${e.id}')">★</button>
          ${cap ? `<div class="g-cap">${esc(cap)}</div>` : ''}
        </div>`;
    }).join('');
  }
  hydrateImgs();
}

async function hydrateImgs() {
  for (const img of document.querySelectorAll('img[data-srcpath]')) {
    const p = img.dataset.srcpath;
    const url = await fetchImageUrl(p);
    if (url) img.src = url;
  }
}

window.stepFeed = function (id, d) {
  const e = entries.find(x => x.id === id); if (!e) return;
  const cur = feedIdxMap.get(id) || 0, n = e.images.length;
  feedIdxMap.set(id, (cur + d + n) % n);
  renderView();
};

window.openLightbox = async function (id) {
  const e = entries.find(x => x.id === id); if (!e) return;
  const src = await fetchImageUrl(e.images[0]), mt = detectAiHeuristic(e);
  $('lightboxBody').innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center">
      <b>${esc(e.title)}</b>
      <button class="btn" onclick="closeLightbox()">×</button>
    </div>
    <img class="lb-img" src="${src||''}" alt="" />
    ${e.caption ? `<div class="ig-cap" style="padding:4px 0"><b>💬</b>${esc(e.caption)}</div>` : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn pri" onclick="downloadPlainImage('${e.id}',0)">⬇️ Download</button>
      <button class="btn" onclick="downloadEncryptedHidden('${e.id}',0)">🔒 Download Tersembunyi (.tvault)</button>
      <button class="btn" onclick="toggleMediaTypeManual('${e.id}')">Status: ${mt==='real'?'📷 Foto Asli':'🤖 Gambar AI'}</button>
      <button class="btn ${e.starred?'warn':''}" onclick="toggleFav('${e.id}')">${e.starred?'★ Favorit':'☆ Favorit'}</button>
    </div>
  `;
  $('lightboxModal').classList.add('open');
};
function closeLightbox() { $('lightboxModal').classList.remove('open'); }

/* =========================================================
   SETTINGS
   ========================================================= */
function openSettings() {
  $('cfgWorker').value = cfg.worker || '';
  $('cfgUrl').value = cfg.url || 'https://app.koofr.net/dav/Koofr/PromptVault';
  $('cfgUser').value = cfg.user || '';
  $('cfgPass').value = cfg.pass || '';
  $('cfgEnc').value = cfg.enc || '';
  $('cfgGemini').value = cfg.gemini || '';
  $('cfgAutoLock').value = String(cfg.autoLock ?? 120000);
  $('cfgBlurHide').checked = cfg.blurOnHide !== false;
  $('settingsModal').classList.add('open');
}
async function saveSettings() {
  cfg = {
    worker: $('cfgWorker').value.trim().replace(/\/+$/,''),
    url: $('cfgUrl').value.trim().replace(/\/+$/,''),
    user: $('cfgUser').value.trim(),
    pass: $('cfgPass').value,
    enc: $('cfgEnc').value,
    gemini: $('cfgGemini').value.trim(),
    autoLock: Number($('cfgAutoLock').value),
    blurOnHide: $('cfgBlurHide').checked
  };
  localStorage.setItem('gv_vault_cfg', await encryptJsonWithMaster(cfg, masterKey));
  $('settingsModal').classList.remove('open');
  resetIdleTimer();
  syncCloud();
}
async function clearViewerCache() {
  for (const u of urlCache.values()) if (u.startsWith('blob:')) URL.revokeObjectURL(u);
  urlCache.clear();
  if ('caches' in window) await caches.delete('velvet_img_v1');
  toast('Cache gambar dibersihkan!');
}

initLockScreen();