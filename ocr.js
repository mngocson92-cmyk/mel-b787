// Photo of a flight-deck display -> text read on this device (Tesseract, works offline after the first use)
// -> closest EICAS / ECAM / dispatch messages of the selected fleet. The photo never leaves the device.
const DIR = new URL('vendor/ocr/', location.href).href;
const WL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789()/-.+> ';
let workerP = null, ctx = null, img = null, crop = null, lastText = '', pass = '';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function loadScript(src) {
  return new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error('load ' + src)); document.head.appendChild(s); });
}
export function ocrWorker(onLog) {
  if (!workerP) workerP = (async () => {
    if (!window.Tesseract) await loadScript(DIR + 'tesseract.min.js');
    const mk = blob => window.Tesseract.createWorker('eng', 1, {
      workerPath: DIR + 'worker.min.js', corePath: DIR, langPath: DIR, workerBlobURL: blob, cacheMethod: 'none', gzip: true,
      logger: m => onLog && onLog(m),
    });
    // a worker straight from its file goes through the offline cache; some embedded views only allow a blob worker
    let w;
    try { w = await mk(false); } catch (e) { w = await mk(true); }
    await w.setParameters({ tessedit_char_whitelist: WL, preserve_interword_spaces: '1' });
    return w;
  })().catch(e => { workerP = null; throw e; });
  return workerP;
}

// ---------- matching ----------
const CONF = ['0O', '0D', '1I', '1L', 'IL', '5S', '8B', '2Z', '6G', 'UV', 'MN', '7T', 'CG', 'OQ', 'OD'];
const confusable = new Set(CONF.flatMap(p => [p, p[1] + p[0]]));
const norm = s => String(s).toUpperCase().replace(/[‐–—]/g, '-').replace(/[^A-Z0-9()/+\-.> ]+/g, ' ').replace(/\s+/g, ' ').trim();
const skel = s => s.replace(/[0D]/g, 'O').replace(/[1L|]/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B');
// edit distance of the whole pattern p against the best-fitting part of line t (free start and end in t)
function fitDist(p, t) {
  const m = p.length, n = t.length;
  let prev = new Float32Array(n + 1), cur = new Float32Array(n + 1), best = Infinity, end = 0;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    const pc = p.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const tc = t.charCodeAt(j - 1);
      const sub = pc === tc ? 0 : confusable.has(p[i - 1] + t[j - 1]) ? 0.4 : (pc === 32 || tc === 32) ? 0.8 : 1;
      cur[j] = Math.min(prev[j - 1] + sub, prev[j] + 1, cur[j - 1] + (tc === 32 || pc === 32 ? 0.5 : 1));
    }
    [prev, cur] = [cur, prev];
  }
  for (let j = 0; j <= n; j++) if (prev[j] < best) { best = prev[j]; end = j; }
  return [best, end];
}
const wordOk = (t, end, len) => {
  const a = t[end - len - 1], b = t[end];
  return (a === undefined || a === ' ') && (b === undefined || b === ' ');
};
function candidates() {
  if (ctx._cands) return ctx._cands;
  const out = [];
  for (const o of ctx.entries) {
    const forms = ctx.alts ? ctx.alts(o.m) : [o.m];
    for (const f of new Set(forms)) {
      const p = norm(f);
      if (p.length < 3) continue;
      out.push({ o, p, sk: skel(p), toks: p.split(' ').filter(x => x.length >= 3).map(skel) });
    }
  }
  return (ctx._cands = out);
}
export function matchText(text) {
  const raw = String(text).split(/\n+/).map(norm).filter(l => l.replace(/[^A-Z0-9]/g, '').length >= 3);
  const lines = [...raw];
  for (let i = 0; i + 1 < raw.length; i++) lines.push(raw[i] + ' ' + raw[i + 1]); // a message wrapped over two lines
  // positions in the whole text, so a match on a joined pair can be compared with matches on its lines
  const G = []; let acc = 0; for (const l of raw) { G.push(acc); acc += l.length + 1; }
  const gpos = (li, pos) => li < raw.length ? G[li] + pos : (pos <= raw[li - raw.length].length ? G[li - raw.length] + pos : G[li - raw.length + 1] + pos - raw[li - raw.length].length - 1);
  const best = new Map();
  lines.forEach((line, li) => {
    const ls = skel(line), lt = new Set(ls.split(' '));
    for (const c of candidates()) {
      if (c.toks.length && !c.toks.some(t => lt.has(t) || ls.includes(t))) continue;
      const m = c.p.length;
      if (m > line.length + 3) continue;
      const [d, end] = fitDist(c.p, line);
      const score = (1 - d / m) * (li >= raw.length ? 0.9 : 1); // display messages sit on one line: a match over two lines is only a maybe
      const need = m >= 10 ? 0.78 : m >= 7 ? 0.86 : 0.999;
      if (score < need) continue;
      if (m < 7 && !wordOk(line, end, m)) continue;
      if (m <= 4 && line.length > m + 2) continue; // very short messages (e.g. "TAT") only when they stand alone
      // a side / number at the end (L, R, C1, 2...) must really be there: "LIQUID COOLING" is a page heading, not "LIQUID COOLING L"
      const lastC = c.p.slice(c.p.lastIndexOf(' ') + 1);
      if (c.p.includes(' ') && lastC.length <= 2) { const lastT = line.slice(0, end).trim().split(' ').pop() || ''; if (skel(lastT) !== skel(lastC)) continue; }
      if (li >= raw.length) { const cut = raw[li - raw.length].length; if (!(end - m < cut && end > cut + 1)) continue; } // joined lines: only messages that cross the break
      const key = c.o.m + '|' + c.p;
      const prev = best.get(key);
      if (!prev || prev.score < score) best.set(key, { o: c.o, form: c.p, score, s: gpos(li, Math.max(0, end - m)), e: gpos(li, end), line: line.slice(Math.max(0, end - m - 2), end + 2).trim() });
    }
  });
  let res = [...best.values()].sort((a, b) => b.score - a.score || b.form.length - a.form.length);
  // on the same piece of text keep the best reading: drop weaker matches that overlap it
  res = res.filter(r => !res.some(x => x !== r && x.s < r.e && r.s < x.e && x.score - r.score >= 0.03));
  // drop a message that is only part of a longer one found (e.g. "BLEED LOSS" inside "BLEED LOSS L")
  res = res.filter(r => !res.some(x => x !== r && x.form.length > r.form.length && x.form.includes(r.form) && x.score >= r.score - 0.02));
  const seen = new Set();
  return res.filter(r => { if (seen.has(r.o)) return false; seen.add(r.o); return true; }).slice(0, 25);
}

// ---------- image ----------
function prep(src, rc) {
  // crop, scale so the text is large enough, remove the screen background (glare, bezel) and give dark text on white
  const W = rc.w, H = rc.h;
  const sc = Math.max(0.4, Math.min(3, 1800 / Math.max(W, 1)));
  const cw = Math.round(W * sc), ch = Math.round(H * sc), n = cw * ch;
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, rc.x, rc.y, W, H, 0, 0, cw, ch);
  const id = g.getImageData(0, 0, cw, ch), d = id.data;
  const v = new Uint8Array(n);
  let sum = 0;
  for (let i = 0, k = 0; k < n; i += 4, k++) sum += Math.max(d[i], d[i + 1], d[i + 2]);
  const dark = sum / n < 115; // lit text on a dark display; otherwise dark text on a light page
  for (let i = 0, k = 0; k < n; i += 4, k++) v[k] = dark ? Math.max(d[i], d[i + 1], d[i + 2]) : 255 - Math.min(d[i], d[i + 1], d[i + 2]);
  // background: block means at 1/8 size, then a 5x5 minimum and a 5x5 mean
  const K = 8, sw = Math.ceil(cw / K), sh = Math.ceil(ch / K);
  let sm = new Float32Array(sw * sh); const cnt = new Float32Array(sw * sh);
  for (let y = 0; y < ch; y++) { const r = (y / K | 0) * sw; for (let x = 0; x < cw; x++) { sm[r + (x / K | 0)] += v[y * cw + x]; cnt[r + (x / K | 0)]++; } }
  for (let i = 0; i < sm.length; i++) sm[i] /= cnt[i] || 1;
  const filt = (a, f) => { const o = new Float32Array(a.length); for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { let acc = f === 'min' ? 1e9 : 0, c = 0; for (let dy = -2; dy <= 2; dy++) { const yy = y + dy; if (yy < 0 || yy >= sh) continue; for (let dx = -2; dx <= 2; dx++) { const xx = x + dx; if (xx < 0 || xx >= sw) continue; const q = a[yy * sw + xx]; if (f === 'min') { if (q < acc) acc = q; } else acc += q; c++; } } o[y * sw + x] = f === 'min' ? acc : acc / c; } return o; };
  sm = filt(filt(sm, 'min'), 'mean');
  const diff = new Uint8Array(n), hist = new Uint32Array(256);
  for (let y = 0; y < ch; y++) {
    const fy = Math.min(sh - 1, Math.max(0, (y + 0.5) / K - 0.5)), y0 = fy | 0, y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < cw; x++) {
      const fx = Math.min(sw - 1, Math.max(0, (x + 0.5) / K - 0.5)), x0 = fx | 0, x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0;
      const bg = (sm[y0 * sw + x0] * (1 - tx) + sm[y0 * sw + x1] * tx) * (1 - ty) + (sm[y1 * sw + x0] * (1 - tx) + sm[y1 * sw + x1] * tx) * ty;
      const q = Math.max(0, Math.min(255, v[y * cw + x] - bg)) | 0;
      diff[y * cw + x] = q; hist[q]++;
    }
  }
  let hi = 255, acc = 0;
  for (let q = 255; q >= 0; q--) { acc += hist[q]; if (acc > n * 0.003) { hi = q; break; } }
  hi = Math.max(40, hi);
  for (let i = 0, k = 0; k < n; i += 4, k++) { const y = 255 - Math.min(255, diff[k] * 255 / hi); d[i] = d[i + 1] = d[i + 2] = y; d[i + 3] = 255; }
  g.putImageData(id, 0, 0);
  return cv;
}

// ---------- panel ----------
function ui() {
  let m = $('#ocrModal');
  if (m) return m;
  m = document.createElement('div');
  m.id = 'ocrModal'; m.className = 'modal ocrmodal'; m.hidden = true;
  m.innerHTML = `<div class="modal-bar"><button class="btn" id="ocrClose">✕ Đóng</button><b class="ocr-title">Nhận msg từ ảnh</b></div>
  <div class="ocr-body">
    <div class="ocr-pick">
      <label class="btn pri">📷 Chụp ảnh<input type="file" accept="image/*" capture="environment" id="ocrCam" hidden></label>
      <label class="btn">🖼 Chọn ảnh có sẵn<input type="file" accept="image/*" id="ocrFile" hidden></label>
    </div>
    <p class="hint ocr-help"></p>
    <div class="ocr-imgwrap" hidden><canvas id="ocrCv"></canvas></div>
    <div class="ocr-tools" hidden><button class="btn pri" id="ocrRun">🔍 Đọc lại vùng đã khoanh</button><button class="btn" id="ocrAll">Bỏ khoanh</button></div>
    <div id="ocrMsg" class="ocr-msg"></div>
    <div id="ocrRes"></div>
    <details class="ocr-txt"><summary>Chữ đọc được (sửa rồi bấm So khớp lại)</summary>
      <textarea id="ocrText" rows="6" spellcheck="false" autocapitalize="characters"></textarea>
      <button class="btn" id="ocrRematch">So khớp lại</button>
    </details>
  </div>`;
  document.body.appendChild(m);
  $('#ocrClose').onclick = close;
  for (const id of ['#ocrCam', '#ocrFile']) $(id).onchange = e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) load(f); };
  $('#ocrRun').onclick = () => run();
  $('#ocrAll').onclick = () => { crop = null; $('#ocrAll').hidden = true; $('#ocrRun').textContent = '🔍 Đọc lại cả ảnh'; draw(); run(); };
  $('#ocrRematch').onclick = () => show(matchText($('#ocrText').value), $('#ocrText').value);
  // drag on the photo to frame the messages
  const cv = $('#ocrCv');
  let p0 = null;
  const pt = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * img.width, (e.clientY - r.top) / r.height * img.height]; };
  cv.addEventListener('pointerdown', e => { if (!img) return; p0 = pt(e); cv.setPointerCapture(e.pointerId); e.preventDefault(); });
  cv.addEventListener('pointermove', e => {
    if (!p0) return; const p = pt(e);
    crop = { x: Math.max(0, Math.min(p0[0], p[0])), y: Math.max(0, Math.min(p0[1], p[1])), w: Math.abs(p[0] - p0[0]), h: Math.abs(p[1] - p0[1]) };
    draw();
  });
  cv.addEventListener('pointerup', () => {
    p0 = null;
    if (crop && (crop.w < img.width * 0.04 || crop.h < img.height * 0.02)) crop = null;
    draw();
    $('#ocrRun').textContent = crop ? '🔍 Đọc lại vùng đã khoanh' : '🔍 Đọc lại cả ảnh';
    $('#ocrAll').hidden = !crop;
  });
  return m;
}
function draw() {
  const cv = $('#ocrCv'); if (!img) return;
  const s = Math.min(1, 1400 / img.width);
  cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
  const g = cv.getContext('2d');
  g.drawImage(img, 0, 0, cv.width, cv.height);
  if (crop) {
    g.fillStyle = 'rgba(0,0,0,.45)';
    const x = crop.x * s, y = crop.y * s, w = crop.w * s, h = crop.h * s;
    g.fillRect(0, 0, cv.width, y); g.fillRect(0, y + h, cv.width, cv.height - y - h);
    g.fillRect(0, y, x, h); g.fillRect(x + w, y, cv.width - x - w, h);
    g.strokeStyle = '#ffd400'; g.lineWidth = Math.max(2, cv.width / 300); g.strokeRect(x, y, w, h);
  }
}
async function load(file) {
  try {
    img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (e) {
    img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = URL.createObjectURL(file); });
  }
  crop = null;
  $('.ocr-imgwrap').hidden = false; $('.ocr-tools').hidden = false;
  $('#ocrRun').textContent = '🔍 Đọc lại cả ảnh'; $('#ocrAll').hidden = true;
  draw();
  run();
}
async function run() {
  if (!img) return;
  const msg = $('#ocrMsg'), res = $('#ocrRes');
  res.innerHTML = '';
  msg.className = 'ocr-msg busy';
  const rc = crop || { x: 0, y: 0, w: img.width, h: img.height };
  try {
    msg.textContent = 'Đang chuẩn bị bộ đọc chữ…';
    const w = await ocrWorker(l => {
      if (l.status && /load|initializ/i.test(l.status)) msg.textContent = 'Đang tải bộ đọc chữ (lần đầu cần mạng, khoảng 7 MB)…';
      if (l.status === 'recognizing text') msg.textContent = `Đang đọc chữ${pass ? ' (lượt ' + pass + ')' : ''}… ${Math.round((l.progress || 0) * 100)}%`;
    });
    msg.textContent = 'Đang đọc chữ…';
    const cv = prep(img, rc);
    if (window.__ocrDebug) window.__ocrDebug(cv.toDataURL('image/png'));
    // two readings: one block (keeps tightly spaced message lists together) and sparse text (finds lines anywhere on the display)
    const seen = new Set(), out = [];
    const passes = ['6', '11'];
    for (let k = 0; k < passes.length; k++) {
      pass = `${k + 1}/${passes.length}`;
      await w.setParameters({ tessedit_pageseg_mode: passes[k] });
      const { data } = await w.recognize(cv);
      for (const l of (data.text || '').split('\n')) { const t = l.replace(/\s+/g, ' ').trim(); if (t && !seen.has(t)) { seen.add(t); out.push(t); } }
    }
    pass = '';
    lastText = out.join('\n');
    $('#ocrText').value = lastText;
    show(matchText(lastText), lastText);
  } catch (e) {
    msg.className = 'ocr-msg err';
    msg.textContent = navigator.onLine ? 'Không chạy được bộ đọc chữ trên máy này. Anh/chị gõ msg vào ô tìm kiếm thay thế.' : 'Chưa tải bộ đọc chữ. Lần đầu dùng cần có mạng (khoảng 7 MB), sau đó dùng được khi không có mạng.';
    console.warn(e);
  }
}
function show(list, text) {
  const msg = $('#ocrMsg'), res = $('#ocrRes');
  msg.className = 'ocr-msg';
  if (!list.length) {
    msg.textContent = text ? `Không thấy ${ctx.kind} nào của ${ctx.label} trong ảnh. Thử khoanh sát vùng msg (kéo trên ảnh) rồi bấm Đọc lại, hoặc sửa chữ ở dưới.` : 'Không đọc được chữ nào. Chụp gần hơn, thẳng màn hình, tránh lóa.';
    res.innerHTML = '';
    return;
  }
  // good matches in the order they appear on the screen
  const good = list.filter(r => r.score >= 0.92).sort((a, b) => a.s - b.s), maybe = list.filter(r => r.score < 0.92);
  const item = r => `<div class="ocr-hit">${ctx.row(r.o)}<div class="hint">Khớp ${Math.round(r.score * 100)}% với chữ đọc được: <span class="mono">${esc(r.line)}</span></div></div>`;
  msg.textContent = `Tìm thấy ${list.length} ${ctx.kind} (${ctx.label}). Bấm vào msg để xem MEL. Luôn đối chiếu với màn hình thật.${crop ? '' : ' Chữ trên bảng nút quanh màn hình cũng có thể bị nhận nhầm: khoanh vùng msg để lọc.'}`;
  res.innerHTML = (good.length ? `<h3>Khớp tốt</h3>${good.map(item).join('')}` : '') + (maybe.length ? `<h3>Có thể là</h3>${maybe.map(item).join('')}` : '');
  res.querySelectorAll('a').forEach(a => a.addEventListener('click', () => close()));
  const r = msg.getBoundingClientRect();
  if (r.top > window.innerHeight * 0.6) msg.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function close() { const m = $('#ocrModal'); if (m) m.hidden = true; document.body.classList.remove('ocr-open'); }
export function openOcr(c) {
  if (!ctx || ctx.label !== c.label) { img = null; crop = null; }
  ctx = c; ctx._cands = null;
  const m = ui();
  $('.ocr-help').textContent = `Chụp màn hình có ${c.kind} (${c.label}) hoặc chọn ảnh đã chụp. App đọc chữ ngay trên máy, không gửi ảnh đi đâu. Nếu kết quả chưa đúng, kéo trên ảnh để khoanh vùng msg rồi đọc lại.`;
  if (!img) { $('.ocr-imgwrap').hidden = true; $('.ocr-tools').hidden = true; $('#ocrRes').innerHTML = ''; $('#ocrMsg').textContent = ''; $('#ocrText').value = ''; }
  m.hidden = false; document.body.classList.add('ocr-open');
}
