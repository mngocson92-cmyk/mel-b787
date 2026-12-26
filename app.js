// Tra cứu MEL B787 / A321 / A350 - offline web app
const $ = (s, el = document) => el.querySelector(s);
// opened from the iPhone Home Screen: lets app.css keep the header clear of the blur iOS draws below the clock
if ((navigator.standalone || matchMedia('(display-mode: standalone)').matches) && /iPhone|iPod/.test(navigator.userAgent)) document.documentElement.classList.add('iphone-app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const digits = s => String(s || '').replace(/[^0-9a-z]/gi, '').toLowerCase();

const ATA = { '11': 'Placards / Markings', '21': 'Air Conditioning', '22': 'Autoflight', '23': 'Communications', '24': 'Electrical Power',
  '25': 'Equipment / Furnishings', '26': 'Fire Protection', '27': 'Flight Controls', '28': 'Fuel', '29': 'Hydraulic Power',
  '30': 'Ice and Rain Protection', '31': 'Indicating / Recording', '32': 'Landing Gear', '33': 'Lights', '34': 'Navigation',
  '35': 'Oxygen', '38': 'Water / Waste', '42': 'Integrated Modular Avionics', '44': 'Cabin Systems', '45': 'Central Maintenance System',
  '46': 'Information Systems', '47': 'Nitrogen Generation', '49': 'Airborne Auxiliary Power', '50': 'Cargo & Accessory Compartments',
  '52': 'Doors', '55': 'Stabilizers', '56': 'Windows', '57': 'Wings', '71': 'Power Plant', '73': 'Engine Fuel and Control',
  '74': 'Ignition', '75': 'Bleed Air', '77': 'Engine Indicating', '78': 'Engine Exhaust', '79': 'Engine Oil', '80': 'Starting',
  '36': 'Pneumatic', '70': 'Standard Practices - Engines', '72': 'Engine', '76': 'Engine Controls' };
const NO_EXT_ATA = ['22', '24', '27', '34'];
const CAT_DAYS = { B: 3, C: 10, D: 120 };

let DB = null;
const store = { get(k, d) { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } } };
// fleets: key, label, data file, original MEL PDF size (MB)
const FLEETS = [['b787', 'B787', 'data/db.json', 15], ['a321', 'A321', 'data/a321.json', 18], ['a350', 'A350', 'data/a350.json', 14]];
const fleet0 = store.get('fleet', 'b787');
const S = { fleet: FLEETS.some(f => f[0] === fleet0) ? fleet0 : 'b787', hideNA: store.get('hideNA', '1') === '1', tail: '', filter: 'all', q: '', hasPdf: false, mode: 'browse', last: {}, lastTab: store.get('lastTab', 'mel') };
// per-fleet storage keys (B787 keeps the names it had before Airbus was added)
const fk = k => S.fleet === 'b787' ? k : k + ':' + S.fleet;
S.tail = store.get(fk('tail'), '');
const byId = new Map();
let AB = false;   // Airbus data (A321 / A350): MEL items with dispatch letters, ECAM alerts / dispatch messages
const fleetOf = () => FLEETS.find(f => f[0] === S.fleet);
const pdfUrl = () => DB.meta.pdf || 'docs/MEL_B787.pdf';

// ---------- data ----------
async function load() {
  const r = await fetch(fleetOf()[2]);
  if (!r.ok) throw new Error('không tải được dữ liệu ' + fleetOf()[1]);
  DB = await r.json();
  AB = DB.meta.kind === 'airbus';
  byId.clear();
  for (const it of DB.mel) {
    byId.set(it.id, it);
    if (AB) {
      // Airbus: item title + dispatch condition ("21-52-01D Air Conditioning Pack / With speedbrakes available")
      it.base = it.tp[0][0];
      it.title = it.tp[0][1].replace(/\s+/g, ' ').trim();
      it.sub = ((it.tp[1] || [])[1] || '').trim();
      it.path = it.tp.map(x => x[1]).join(' › ') + (it.star ? ' (*)' : '');
      it._d = digits(it.n);
      it._t = fold(it.tp.map(x => x[1]).join(' ') + ' ' + (it.grp || []).map(x => x[1]).join(' '));
      it._b = fold(['remarks', 'maint', 'ops'].flatMap(k => (it[k] || []).map(b => b[1])).join(' '));
      it.ata = it.n.slice(0, 2);
      continue;
    }
    it.base = it.n.slice(0, 8);
    // readable title: drop tail lists, fold effectivity-only levels (787-9, Applicable to...) into the parent title
    const clean = t => t.replace(/\(?\s*Applicable to:?[^)]*\)?/gi, '').replace(/\((?:787-\d+:?\s*)?VN-[^)]*\)?/g, '').replace(/\s+/g, ' ').trim();
    const isVar = t => !t || /^787-\d/.test(t) || /^For\b/.test(t);
    const labels = it.tp.map(x => clean(x[1]));
    const last = labels[labels.length - 1] || '';
    let cut = labels.length - 1;
    if (isVar(last) && labels.length > 1) {
      let pi = labels.length - 2; while (pi > 0 && isVar(labels[pi])) pi--;
      it.title = labels[pi] + (last ? ` (${last})` : ''); cut = pi;
    } else it.title = last || it.n;
    it.sub = labels.slice(0, cut).filter(Boolean).join(' › ');
    it.path = it.tp.map(x => x[1]).join(' › ');
    it._d = digits(it.n);
    it._t = fold(it.tp.map(x => x[1]).join(' '));
    it._b = fold(['remarks', 'maint', 'ops', 'ops_note', 'maint_note'].flatMap(k => (it[k] || []).map(b => b[1])).join(' '));
    it.ata = it.n.slice(0, 2);
  }
  for (const e of DB.eicas) { e._m = fold(e.m); if (!e.eff) e.eff = []; }
  for (const c of DB.cdl) { c._d = digits(c.n); c._t = fold(c.t); c._b = fold(c.b.map(b => b[1]).join(' ')); }
  addNefSynth();
  for (const n of DB.nef) { n._t = fold(n.id + ' ' + n.t); n._b = fold(n.v.map(v => v.remark).join(' ')); }
  for (const p of DB.pmm) { p._t = fold([p.id, p.pn, p.t, p.pos].join(' ')); }
  // reverse EICAS index
  DB.eicasByItem = new Map();
  setTabs();
  for (const e of DB.eicas) for (const i of e.i) {
    if (!/^\d/.test(i)) continue;
    if (!DB.eicasByItem.has(i)) DB.eicasByItem.set(i, []);
    DB.eicasByItem.get(i).push(e);
  }
}

const NEF_Q6 = 'Chỉ dùng khi hỏng hóc KHÔNG có trong danh mục NEF và trả lời KHÔNG cho cả 6 câu hỏi (NEF 2.1 e): '
  + '1) Có mục MEL hoặc tài liệu bảo dưỡng phê duyệt nào có thời hạn defer cụ thể không? 2) Có ảnh hưởng xấu đến an toàn chuyến bay không? '
  + '3) Có gây nguy hiểm cho hành khách, tổ bay, tiếp viên hoặc nhân viên phục vụ không? 4) Có ảnh hưởng đến hệ thống, thiết bị khác bắt buộc phải hoạt động không? '
  + '5) Có nguy cơ cháy, khói hoặc nguy hiểm khác không? 6) Có cần thiết bị khẩn cấp hoặc thủ tục khẩn cấp/bất thường không? '
  + 'Ghi rõ, chi tiết hỏng hóc (QN-2025-55). MCC/CIMB rà soát hàng tuần các mục NEF-XXX-00 (NEF 2.1 f).';
function addNefSynth() {
  const syn = Object.keys(NEF_CAT).filter(c => c !== 'PLA').map(c => ({ id: `NEF-${c}-00`, t: `Hỏng hóc chưa có trong danh mục NEF (${NEF_CAT[c]})`,
    v: [{ remark: NEF_Q6, interval: '09 months', eff: 'All' }], synth: true }));
  syn.push({ id: 'NEF-PLA-01', t: 'Panel numbering placards (placard đánh số panel)', v: [{ remark: 'Placard đánh số panel bị hỏng hoặc mất. Ghi "Deferred per NEF-PLA-01" (NEF 2.1 d1). Có thể có yêu cầu kiểm tra định kỳ.', interval: '09 months', eff: 'All' }], synth: 'pla' },
    { id: 'NEF-PLA-02', t: 'Other placards / markings (không phải mục MEL, không phải placard đánh số panel)', v: [{ remark: 'Placard/marking Other (PMM) bị hỏng, mất; hoặc placard Essential chỉ hư hỏng bề ngoài, chữ/hình vẫn rõ (QN-2025-41). Ghi "Deferred per NEF-PLA-02" (NEF 2.1 d2). Có thể có yêu cầu kiểm tra định kỳ.', interval: '30 days', eff: 'All' }], synth: 'pla' });
  DB.nef = [...syn, ...DB.nef];
}

// ---------- document revisions (editable by the user, used in ETL syntax) ----------
const REV_KEYS0 = [['MEL', 'MEL'], ['AMM', 'AMM'], ['NEF', 'NEF'], ['CDL', 'CDL'], ['PMM', 'Placard (PMM)']];
const REV_KEYS = () => REV_KEYS0.filter(([k]) => k in DB.meta.rev);
// REVs typed by the user, kept per fleet (MEL / AMM differ between B787, A321 and A350)
function revStore() { try { return JSON.parse(store.get(fk('revs'), '{}')) || {}; } catch (e) { return {}; } }
function revs() {
  const r = { ...DB.meta.rev, ...revStore() };
  if (!r.AMM && S.fleet === 'b787') r.AMM = store.get('ammRev', '');
  return r;
}
const REV = k => String(revs()[k] || '').trim();
function setRevs(o) { store.set(fk('revs'), JSON.stringify(o)); renderRevBtn(); }
function renderRevBtn() {
  const r = revs();
  $('#revBtn').innerHTML = `<span class="rv-long">${REV_KEYS().map(([k, l]) => `${k === 'PMM' ? 'Placard' : k} <b>${esc(r[k] || '–')}</b>`).join(' · ')}</span><span class="rv-short">REV</span>`;
}
function openRevPanel() {
  const r = revs(), d = DB.meta.rev, p = $('#revPanel');
  p.innerHTML = `<div class="rv-card" role="dialog" aria-label="Revision tài liệu"><b>Revision tài liệu ${esc(DB.meta.label || 'B787')}</b>
    <p class="hint">Số REV ở đây được ghi vào syntax ETL (REF MEL: … REV${esc(d.MEL)}, MAINT PROC: … AMM … REV…). Mỗi dòng tàu lưu REV riêng. Sửa khi công ty dùng revision mới.</p>
    ${REV_KEYS().map(([k, l]) => `<label>${l}<input data-rv="${k}" value="${esc(r[k] || '')}" autocapitalize="characters" placeholder="${k === 'AMM' ? 'VD: 173' : ''}">
      <span class="hint">${d[k] ? `Theo dữ liệu app: ${esc(d[k])}` : 'Nhập REV AMM đang dùng'}</span></label>`).join('')}
    <p class="hint">Lưu ý: đổi số REV chỉ đổi phần ghi trong syntax. Khi có MEL/NEF/PMM bản mới, nội dung app cần được cập nhật lại từ file mới.</p>
    <div class="row"><button class="btn pri" type="button" data-rvsave>Lưu</button><button class="btn" type="button" data-rvreset>Khôi phục mặc định</button><button class="btn" type="button" data-rvclose>Đóng</button></div></div>`;
  p.hidden = false;
  p.querySelector('input').focus();
}
function closeRevPanel() { $('#revPanel').hidden = true; }

// ---------- applicability ----------
function applies(it) {
  if (!S.tail || !it.eff || !it.eff.length) return null; // unknown / all
  return it.eff.includes(S.tail);
}
const hiddenNA = o => !!(S.tail && S.hideNA && applies(o) === false);
function tailType(t) { const f = DB.meta.fleet.find(x => x[0] === t); return f ? f[1] : ''; }

// ---------- search ----------
function search(q, filter) {
  const fq = fold(q).trim();
  if (!fq) return [];
  const toks = fq.split(/\s+/).filter(Boolean);
  const dq = digits(q);
  const isNum = /^\d{2}[\d\s-]*[a-z]?$/i.test(q.trim());
  const out = [];
  const hitAll = (s) => toks.every(t => s.includes(t));
  if (filter === 'all' || filter === 'mel') {
    for (const it of DB.mel) {
      let sc = 0;
      if (isNum && it._d.startsWith(dq)) sc = 100 - (it._d.length - dq.length);
      else if (hitAll(it._t)) sc = 60;
      else if (hitAll(it._t + ' ' + it._b)) sc = 20;
      if (sc) {
        const a = applies(it);
        if (a === false) sc -= 50;
        out.push({ k: 'mel', sc, o: it });
      }
    }
  }
  if (filter === 'all' || filter === 'eicas') {
    for (const e of DB.eicas) {
      if (isNum ? e.i.some(i => digits(i).startsWith(dq)) : hitAll(e._m)) out.push({ k: 'eicas', sc: isNum ? 30 : (e._m === fq ? 95 : 70), o: e });
    }
  }
  if (filter === 'all' || filter === 'cdl') {
    for (const c of DB.cdl) {
      let sc = 0;
      if (isNum && c._d.startsWith(dq)) sc = 55; else if (hitAll(c._t)) sc = 50; else if (hitAll(c._t + ' ' + c._b)) sc = 15;
      if (sc) out.push({ k: 'cdl', sc, o: c });
    }
  }
  if (filter === 'all' || filter === 'nef') {
    for (const n of DB.nef) {
      let sc = 0; if (hitAll(n._t)) sc = 45; else if (hitAll(n._t + ' ' + n._b)) sc = 12;
      if (sc) out.push({ k: 'nef', sc, o: n });
    }
  }
  if (filter === 'all' || filter === 'pmm') {
    for (const p of DB.pmm) if (hitAll(p._t)) out.push({ k: 'pmm', sc: 40, o: p });
  }
  out.sort((a, b) => b.sc - a.sc || String(a.o.n || a.o.m || a.o.id).localeCompare(String(b.o.n || b.o.m || b.o.id)));
  return out.slice(0, 150);
}


// ---------- navigation model ----------
const TABS0 = [['mel', 'MEL'], ['eicas', 'EICAS'], ['cdl', 'CDL'], ['nef', 'NEF'], ['pmm', 'Placard']];
let TABS = TABS0, FILTERS = [];
// name of the alert list: EICAS (B787), ECAM alerts (A321), dispatch messages (A350)
const EVN = () => !AB ? 'EICAS' : DB.meta.name === 'A350' ? 'Dispatch msg' : 'ECAM';
const EVNL = () => !AB ? 'EICAS message' : DB.meta.name === 'A350' ? 'Dispatch message' : 'ECAM alert';
function setTabs() {
  TABS = TABS0.filter(([k]) => k !== 'cdl' || DB.cdl.length).map(([k, l]) => [k, k === 'eicas' ? EVN() : l]);
  FILTERS = [['all', 'Tất cả'], ...TABS];
}
const EVK = { ECAM: 'ECAM', DM: 'Dispatch msg', CO: 'Crew obs' };
const NEF_CAT = { FLD: 'Flight deck', CAB: 'Cabin general', SEA: 'Seat', GAL: 'Galley', LAV: 'Lavatory', IFE: 'IFE', CAR: 'Cargo compartment', CRA: 'Crew rest area', MIS: 'Miscellaneous', PLA: 'Placard / marking' };
const enc = encodeURIComponent;
const idOf = (k, o) => k === 'eicas' ? o.m : k === 'cdl' ? o.n : o.id;
function groupOf(k, o) {
  if (k === 'mel') return o.ata;
  if (k === 'eicas') return /^[A-Z]/.test(o.m) ? o.m[0] : '#';
  if (k === 'cdl') return o.n.slice(0, 2);
  if (k === 'nef') return o.id.split('-')[1];
  if (k === 'pmm') return o.pos;
}
const href = (k, o) => `#/${k}/${enc(groupOf(k, o))}/${enc(idOf(k, o))}`;
function listOf(k) {
  if (k === 'mel') return DB.mel.filter(o => !hiddenNA(o));
  if (k === 'eicas') { const seen = new Set(); return DB.eicas.filter(e => !seen.has(e.m) && seen.add(e.m)); }
  return DB[k];
}
function groups(k) {
  const m = new Map();
  for (const o of listOf(k)) { const g = groupOf(k, o); m.set(g, (m.get(g) || 0) + 1); }
  let keys = [...m.keys()];
  if (k === 'nef') keys = Object.keys(NEF_CAT).filter(x => m.has(x));
  else if (k !== 'pmm') keys.sort();
  const label = g => k === 'mel' ? [`ATA ${g}`, ATA[g] || ''] : k === 'cdl' ? [g === '00' ? 'Chung' : `ATA ${g}`, g === '00' ? 'General limitations' : (ATA[g] || '')]
    : k === 'nef' ? [`NEF-${g}`, NEF_CAT[g]] : k === 'eicas' ? [g, ''] : [g, ''];
  return keys.map(g => ({ key: g, label: label(g), count: m.get(g) }));
}
const itemsIn = (k, g) => listOf(k).filter(o => groupOf(k, o) === g);
function groupTitle(k, g) {
  const x = groups(k).find(y => y.key === g);
  return x ? (x.label[0] + (x.label[1] ? ' · ' + x.label[1] : '')) : g;
}
function findObj(k, id) {
  if (k === 'mel') return byId.get(id);
  if (k === 'eicas') return DB.eicas.find(e => e.m === id);
  if (k === 'cdl') return DB.cdl.find(c => c.n === id);
  return DB[k].find(x => x.id === id);
}

// ---------- render helpers ----------
const catBadge = c => `<span class="badge cat-${esc(c)}">CAT ${esc(c)}</span>`;
const procBadges = p => (p || '').split(' ').filter(Boolean).map(x => `<span class="badge ${x === '(M)' ? 'pm' : 'po'}">${esc(x)}</span>`).join(' ');
function linkify(s) {
  let h = esc(s);
  h = h.replace(/(M?MEL items?|[Ii]tems?|M?MEL)\s+((?:\d\d-\d\d-\d\d(?:-\d\d)*[A-Z]?)(?:(?:,\s*(?:or\s+|and\s+)?|\s+or\s+|\s+and\s+)\d\d-\d\d-\d\d(?:-\d\d)*[A-Z]?)*)/g,
    (m, w, list) => w + ' ' + list.replace(/\d\d-\d\d-\d\d(?:-\d\d)*[A-Z]?/g, n => `<a href="#/find/${n}">${n}</a>`));
  return h;
}
// "Applicable to: VN-A861, ..." / "For 787-9 (VN-...)" / "• For VN-..." lines: mark the selected aircraft's group
function tailLine(t) {
  if (!S.tail) return '';
  const m = /^(?:•\s*)?(?:Applicable(?: to)?:?\s*(?:For\s+)?|For\s+)(.{0,400})/i.exec(t.trim());
  if (!m) return '';
  const tails = (m[1].match(/VN-?A?\d{3}/g) || []).map(x => 'VN-A' + x.slice(-3));
  if (tails.length) return tails.includes(S.tail) ? 'tail-me' : 'tail-other';
  const md = /^787\s*-?\s*(9|10)\b(?!\s*\/)/.exec(m[1]);
  return md ? (tailType(S.tail) === '787-' + md[1] ? 'tail-me' : 'tail-other') : '';
}
function blocks(arr, hlRx) {
  return (arr || []).map(([l, t]) => {
    const cls = ['p', 'l' + l];
    if (/^\*?\*?NOTE/.test(t)) cls.push('note-p');
    if (hlRx && hlRx.test(t)) cls.push('hl');
    const tc = tailLine(t); if (tc) cls.push(tc);
    let h;
    const ss = sentences(t);
    if (AB && REL_AB.test(t)) {
      if (CONS_INOP.test(t)) { cls.push('relreq'); h = linkify(t); }
      else h = ss.map(x => REL_AB.test(x) ? `<span class="relmay">${linkify(x)}</span>` : linkify(x)).join(' ');
    } else if (ss.some(relMust)) {
      // a NOTE about a related MEL item turns red as a whole, otherwise only the sentence that requires it
      if (/^\*?\*?NOTE/.test(t) || ss.length <= 2) { cls.push('relreq'); h = linkify(t); }
      else h = ss.map(x => relMust(x) ? `<span class="relreq">${linkify(x)}</span>` : linkify(x)).join(' ');
    } else if (ss.some(x => REL_ANY.test(x))) h = ss.map(x => REL_ANY.test(x) ? `<span class="relmay">${linkify(x)}</span>` : linkify(x)).join(' ');
    else h = linkify(t);
    return `<div class="${cls.join(' ')}">${h}</div>`;
  }).join('');
}
const short = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
// one row in a list; h = link target, src = show source tag (search results)
function row(k, o, h, src) {
  const tag = src ? `<span class="src">${k === 'pmm' ? 'PLACARD' : k === 'mel' ? o.sec : k.toUpperCase()}</span>` : '';
  const key = `${k}:${idOf(k, o)}`;
  if (k === 'mel') {
    const a = applies(o); const r = o.rows[0] || {};
    const parent = o.sub;
    return `<a class="res ${a === false ? 'na' : ''}" data-key="${esc(key)}" href="${h}">
      <div class="top">${tag}<span class="num">${esc(o.n)}</span>${catBadge(r.cat)} ${procBadges(r.proc)}${o.tdu ? ' <span class="badge tmp" title="Temporary DU (TDU) của bản TMP">TMP</span>' : ''}${a === false ? ' <span class="badge cat-A">Không áp dụng</span>' : ''}</div>
      <div class="ttl">${esc(o.title)}</div>${parent ? `<div class="sub">${esc(short(parent, 110))}</div>` : ''}</a>`;
  }
  if (k === 'eicas' && AB) {
    const lv = DB.eicas.filter(e => e.m === o.m);
    const its = [...new Set(lv.flatMap(e => e.i))];
    const cond = [...new Set(lv.flatMap(e => e.rows.map(r => r[1])))].filter(c => !/\d\d-\d\d-\d\d/.test(c));
    return `<a class="res" data-key="${esc(key)}" href="${h}"><div class="top">${tag}${[...new Set(lv.map(e => e.l))].map(l => `<span class="badge lv-${l}">${EVK[l] || l}</span>`).join(' ')}</div>
      <div class="ttl mono">${esc(o.m)}</div><div class="sub">${its.length ? 'MEL: ' + its.map(i => `<span class="num">${esc(i)}</span>`).join(', ') : ''}${its.length && cond.length ? ' · ' : ''}${esc(cond.slice(0, 2).join(' / '))}</div></a>`;
  }
  if (k === 'eicas') {
    const lv = DB.eicas.filter(e => e.m === o.m);
    const its = [...new Set(lv.flatMap(e => e.i))].map(i => /^\d/.test(i) ? `<span class="num">${esc(i)}</span>` : `<span class="muted">${esc(i)}</span>`).join(', ');
    return `<a class="res" data-key="${esc(key)}" href="${h}"><div class="top">${tag}${lv.map(e => `<span class="badge lv-${e.l}">${e.l}</span>`).join(' ')}</div>
      <div class="ttl mono">${esc(o.m)}</div><div class="sub">MEL: ${its}</div></a>`;
  }
  if (k === 'cdl') return `<a class="res" data-key="${esc(key)}" href="${h}"><div class="top">${tag}<span class="num">${o.n}</span></div><div class="ttl">${esc(o.t)}</div></a>`;
  if (k === 'nef') return `<a class="res" data-key="${esc(key)}" href="${h}"><div class="top">${tag}<span class="num">${o.id}</span></div><div class="ttl">${esc(o.t)}</div>
      <div class="sub">${esc(o.v.map(v => v.interval).join(' / '))}</div></a>`;
  if (k === 'pmm') return `<a class="res" data-key="${esc(key)}" href="${h}">${o.img ? `<img class="thumb" loading="lazy" src="img/pmm/${o.img}" alt="">` : ''}
      <div class="top">${tag}<span class="num">${o.id}</span></div><div class="ttl">${esc(o.t || o.pn)}</div>
      <div class="sub">${esc(o.pos)} · ${esc(o.cl)} · ${esc(o.ri)}</div><div style="clear:both"></div></a>`;
  return '';
}

// ---------- panes ----------
const A = () => $('#paneA'), B = () => $('#paneB'), C = () => $('#paneC');
const cache = { A: null, B: null };
// Scroll memory: each list pane remembers its position per content (group, search), so going back lands where you were.
const scrollMem = new Map();
function trackScroll(p) {
  p.addEventListener('scroll', () => { if (p._key && p.getClientRects().length) scrollMem.set(p._key, p.scrollTop); }, { passive: true });
}
function restoreScroll() {
  for (const p of [A(), B()]) {
    if (!p._key || !p.getClientRects().length) continue;
    const y = scrollMem.get(p._key) || 0;
    if (Math.abs(p.scrollTop - y) > 1) p.scrollTop = y;
  }
}
function setDepth(d) { $('#app').dataset.depth = d; restoreScroll(); }
function paneHead(title, backHref, backLabel, cls = '') {
  return `<div class="phead ${cls}">${backHref ? `<a class="back" href="${backHref}">‹ ${esc(backLabel)}</a>` : ''}<div class="ptitle">${title}</div></div>`;
}
function renderTabs(active) {
  $('#tabs').innerHTML = TABS.map(([k, l]) => `<a class="tab ${active === k ? 'on' : ''}" href="#/${k}${S.last[k] ? '/' + enc(S.last[k]) : ''}">${l}</a>`).join('');
}
function renderA(k, g) {
  const key = 'A:' + S.fleet + ':' + k + ':' + S.tail + ':' + S.hideNA;
  if (cache.A !== key) {
    const name = TABS.find(t => t[0] === k)[1];
    const hint = { mel: 'Chọn ATA', eicas: 'Chọn chữ cái đầu', cdl: 'Chọn ATA', nef: 'Chọn nhóm', pmm: 'Chọn vị trí' }[k];
    A().innerHTML = paneHead(`${name}<span class="muted"> · ${hint}</span>`) +
      `<nav class="glist ${k === 'eicas' ? 'letters' : ''}">${groups(k).map(x => `<a data-g="${esc(x.key)}" href="#/${k}/${enc(x.key)}">
        <b>${esc(x.label[0])}</b>${x.label[1] ? `<span>${esc(x.label[1])}</span>` : ''}<i>${x.count}</i></a>`).join('')}</nav>`;
    cache.A = key;
  }
  A()._key = key;
  A().querySelectorAll('[data-g]').forEach(a => a.classList.toggle('on', a.dataset.g === g));
}
function renderB(k, g, sel) {
  const key = 'B:' + S.fleet + ':' + k + ':' + g + ':' + S.tail + ':' + S.hideNA;
  if (cache.B !== key) {
    if (!g) {
      B().innerHTML = `<div class="empty">← ${{ mel: 'Chọn một ATA', eicas: `Chọn chữ cái đầu của ${EVNL()}`, cdl: 'Chọn một ATA', nef: 'Chọn một nhóm NEF', pmm: 'Chọn vị trí placard' }[k]} ở cột bên trái</div>`;
    } else {
      const arr = itemsIn(k, g);
      B().innerHTML = `<div class="phead b-head"><a class="back sm-back" href="#/${k}">‹ ${TABS.find(t => t[0] === k)[1]}</a><a class="back md-back" href="#/${k}/${enc(g)}">‹ ${TABS.find(t => t[0] === k)[1]}</a>
        <div class="ptitle">${esc(groupTitle(k, g))} <span class="muted">(${arr.length})</span></div></div>` +
        (k === 'mel' && S.tail && !S.hideNA ? `<div class="hint pad">Mục mờ: không áp dụng cho ${esc(S.tail)}</div>` : '') +
        `<div class="rlist">${arr.map(o => row(k, o, href(k, o))).join('')}</div>` + (k === 'mel' ? naNote(DB.mel.filter(o => o.ata === g && hiddenNA(o)).length) : '');
      B().scrollTop = 0;
    }
    cache.B = key;
  }
  B()._key = key;
  markSel(sel);
}
function markSel(sel) {
  B().querySelectorAll('.res').forEach(a => { a.classList.toggle('sel', a.dataset.key === sel); a.classList.toggle('seen', !sel && a.dataset.key === S.seen); });
}
function renderC(k, id) {
  const o = findObj(k, id);
  if (!o) { C().innerHTML = notFound(id); return; }
  const back = S.mode === 'search' ? [`#/search/${S.filter}?q=${enc(S.q)}`, 'Kết quả tìm'] : [`#/${k}/${enc(groupOf(k, o))}`, groupTitle(k, groupOf(k, o))];
  const d = DETAIL[k](o);
  C().innerHTML = `<div class="c-back">${paneHead('', back[0], back[1])}</div><div class="cbody">${d.html}</div>`;
  if (d.after) d.after();
  C().scrollTop = 0;
  S.seen = k + ':' + id;
}
function renderCEmpty() {
  const recent = JSON.parse(store.get(fk('recent'), '[]')).map(id => byId.get(id)).filter(Boolean);
  C().innerHTML = `<div class="cbody">
    <h1 class="item">Tra cứu MEL ${esc(DB.meta.label || 'B787')}</h1>
    <p class="muted">Chọn nhóm ở cột trái, chọn mục ở cột giữa. Hoặc gõ vào ô tìm kiếm phía trên: số mục ("21-51"), tên hệ thống (${AB ? '"pack", "fuel pump"' : '"recirc fan"'}) hoặc ${EVNL()}. Đổi dòng tàu (B787 / A321 / A350) ở ô bên cạnh chữ MEL trên cùng.</p>
    ${recent.length ? `<h3>Xem gần đây</h3>${recent.map(o => row('mel', o, href('mel', o))).join('')}` : ''}
    <p class="hint">${esc(DB.meta.docs.MEL)}. Tài liệu gốc luôn là căn cứ cuối cùng.</p></div>`;
}
const notFound = x => `<div class="cbody"><div class="card">Không tìm thấy "${esc(x)}". <a href="#/">Về trang chủ</a></div></div>`;

// ---------- search mode ----------
const naNote = n => n ? `<div class="hint pad na-note">Đã ẩn ${n} mục MEL không áp dụng cho ${esc(S.tail)}. <a href="#" data-showna>Hiện</a></div>` : '';
function renderSearch(filter, item) {
  S.mode = 'search'; S.filter = filter;
  renderTabs(null);
  const all0 = search(S.q, 'all');
  const all = all0.filter(r => !(r.k === 'mel' && hiddenNA(r.o)));
  const cnt = k => k === 'all' ? all.length : all.filter(r => r.k === k).length;
  const res = filter === 'all' ? all : all.filter(r => r.k === filter);
  const fhref = f => `#/search/${f}?q=${enc(S.q)}`;
  A().innerHTML = paneHead('Kết quả theo loại') + `<nav class="glist">${FILTERS.map(([f, l]) => `<a class="${f === filter ? 'on' : ''}" href="${fhref(f)}"><b>${l}</b><i>${cnt(f)}</i></a>`).join('')}</nav>`;
  B().innerHTML = paneHead(`Tìm "${esc(S.q)}" <span class="muted">(${res.length}${res.length === 150 ? '+' : ''})</span>`) +
    `<div class="chips sm-only">${FILTERS.map(([f, l]) => `<a class="chip ${f === filter ? 'on' : ''}" href="${fhref(f)}">${l} ${cnt(f)}</a>`).join('')}</div>` +
    (res.length ? `<div class="rlist">${res.map(r => row(r.k, r.o, `#/search/${filter}/${r.k}/${enc(idOf(r.k, r.o))}?q=${enc(S.q)}`, true)).join('')}</div>`
      : `<div class="empty">Không tìm thấy trong MEL ${esc(DB.meta.label || 'B787')}. Thử từ khóa tiếng Anh như trong MEL (ví dụ "pack", "brake", "fuel pump") hoặc số ATA ("21-51").</div>`)
    + naNote(all0.length - all.length);
  cache.A = cache.B = null;
  A()._key = 'SA:' + S.fleet + ':' + filter + ':' + S.q;
  B()._key = 'SB:' + S.fleet + ':' + filter + ':' + S.q + ':' + S.tail + ':' + S.hideNA;
  if (item) { renderC(item.k, item.id); markSel(item.k + ':' + item.id); setDepth(2); }
  else { markSel(null); renderCEmpty(); setDepth(1); }
}

// ---------- detail views ----------
// MOE Appendix 1: MEL items a CRS A may apply (A18) or whose repetitive checks they may do (A17)
function crsaNote(it, what = 'MEL') {
  const c = it.crsa; if (!c || !c.length) return '';
  const has = s => c.some(e => e[0] === s);
  const can = [has('A18') ? `raise ${what} này` : '', has('A17') ? 'làm Maint repetitive (kiểm tra / test lặp lại trước bay) của MEL này' : ''].filter(Boolean).join(' và ');
  const g = new Map(); for (const e of c) { const k = e[1] + (e[2] ? ' ' + e[2] : ''); g.set(k, [...(g.get(k) || []), e[0]]); }
  const src = [...g].map(([k, ss]) => `${ss.join(', ')}: ${k}`).join(' · ');
  return `<div class="note crsa"><b>CRS A</b> được ${can}.<small>MOE Phụ lục 1 · ${esc(src)}</small></div>`;
}
function detailMel(it) {
  const rec = JSON.parse(store.get(fk('recent'), '[]')).filter(x => x !== it.id); rec.unshift(it.id);
  store.set(fk('recent'), JSON.stringify(rec.slice(0, 8)));
  const a = applies(it);
  const r0 = it.rows[0] || {};
  const star = it.star || /\(\*\)/.test(it.path);
  const ap = a === true ? `<div class="applic ok">✓ Áp dụng cho ${esc(S.tail)} (${tailType(S.tail)})</div>`
    : a === false ? `<div class="applic bad">✕ KHÔNG áp dụng cho ${esc(S.tail)}. Mục này chỉ cho: ${esc(it.eff.join(', '))}</div>`
    : it.eff.length ? `<div class="applic all">Áp dụng cho: ${esc(it.eff.join(', '))}</div>`
    : it.cfg ? `<div class="applic all">Áp dụng cho tàu có cấu hình: <b>${esc(it.cfg)}</b>. MEL không ghi số tàu, kiểm tra cấu hình tàu.</div>`
    : `<div class="applic all">Áp dụng cho toàn đội ${esc(DB.meta.label || 'B787')}${S.tail ? '' : ' (chọn số tàu ở góc trên để kiểm tra hiệu lực)'}</div>`;
  const effNote = it.eff_from ? `<div class="hint">MEL chỉ ghi "787-${esc(it.eff_from)}" cho mục này; số tàu lấy theo các mục cùng nhóm.</div>` : '';
  const siblings = DB.mel.filter(o => (AB ? o.base === it.base : o.n.slice(0, 8) === it.n.slice(0, 8)) && o.id !== it.id && !hiddenNA(o));
  const evU = relatedEicas(it);
  const due = dueBox(it);
  const ecfg = etlCfgMel(it, evU, due.a);
  const etl = etlBox(ecfg);
  const relSub = r => {
    const ids = r.cands.map(c => c.it.id);
    return S.tail && ids.length && ids.some(id => !r.nums.includes(id)) ? ` <span class="small">(mục cho ${esc(S.tail)}: ${ids.map(id => `<a href="#/find/${id}">${id}</a>`).join(', ')})</span>` : '';
  };
  const relLi = r => `<li>${r.nums.map(n => `<a href="#/find/${n}">${n}</a>`).join(r.one ? ' hoặc ' : ', ')}${relSub(r)}${r.kind === 'cond' ? ` <span class="small">· Điều kiện: ${esc(r.cond)}</span>` : ''}</li>`;
  const relReq = ecfg.rel.filter(r => !r.allNA && r.kind === 'req'), relCond = ecfg.rel.filter(r => !r.allNA && r.kind === 'cond');
  const relBanner = (relReq.length ? `<div class="note relnote">⚠ <b>${AB ? 'Phải raise kèm MEL liên quan (thiết bị bị coi là không hoạt động, MEL 00-06)' : 'Phải dispatch kèm MEL liên quan'}</b><ul>${relReq.map(relLi).join('')}</ul>Mở phần Tạo syntax ETL ngay bên dưới để raise kèm.</div>` : '')
    + (relCond.length ? `<div class="note relmaynote">⚠ <b>Có thể phải raise kèm MEL liên quan</b> (chỉ khi đúng điều kiện)<ul>${relCond.map(relLi).join('')}</ul></div>` : '');
  const hlRx = due.a ? new RegExp(due.a.phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
  // per-aircraft numbers (e.g. "Number installed: 10 - Applicable to ... / 9 - Applicable to ...")
  const tn = it.tn || [];
  const myG = S.tail ? tn.find(g => g.tails.includes(S.tail)) : null;
  const numCell = (r, f) => {
    if (myG && myG[f]) return `${esc(myG[f])}<div class="k">theo ${esc(S.tail.replace('VN-', ''))}</div>`;
    const vals = [...new Set(tn.filter(g => g[f]).map(g => g[f]))];
    return vals.length ? `<span class="multi">${vals.map(esc).join(' / ')}</span><div class="k">tuỳ tàu</div>` : esc(r[f]);
  };
  const tnTable = tn.length ? `<div class="card tn"><b>Số lượng theo tàu</b><table class="t">${tn.map(g => `<tr class="${myG === g ? 'me' : ''}">
      <td class="nowrap">${g.inst ? 'Lắp: <b>' + esc(g.inst) + '</b>' : ''}${g.req ? 'Cần: <b>' + esc(g.req) + '</b>' : ''}</td><td>${esc(g.tails.join(', '))}</td></tr>`).join('')}</table></div>` : '';
  const tbl = `<table class="meltbl"><thead><tr><th>${AB ? 'Repair interval' : 'Interval'}</th><th>Installed</th><th>Required</th>${AB ? '<th>Placard</th>' : ''}<th>Procedure</th></tr></thead><tbody>`
    + it.rows.map(r => `<tr><td class="cat-t cat-t-${esc(r.cat)}">${esc(r.cat)}</td><td>${numCell(r, 'inst')}</td><td>${numCell(r, 'req')}</td>${AB ? `<td>${esc(r.plac || '–')}</td>` : ''}<td class="proc-t">${esc(r.proc || '') || '–'}</td></tr>`
      + (r.placard ? `<tr class="plac"><td colspan="4">Placard: <b>${esc(r.placard)}</b></td></tr>` : '')).join('') + `</tbody></table>`;
  // remarks, (M) and (O) in one collapsible block, laid out like the MEL page (dash line after remarks, underlined headings)
  const part = (k, cls) => it[k] && it[k].length ? blocks(it[k], cls === 'rem' ? hlRx : null) : '';
  const tail = [['maint', 'MAINTENANCE (M)'], ['maint_note', 'MAINTENANCE NOTE'], ['ops', 'OPERATIONS (O)'], ['ops_note', 'OPERATIONS NOTE']]
    .filter(([k]) => (it[k] || []).length).map(([k, h]) => `<h4 class="mb-h">${h}${k === 'ops' && it.mo_pg && S.hasPdf ? ` <button type="button" class="btn sm pgbtn" data-pg="${it.mo_pg}">📄 Trang gốc OPS tr. ${it.mo_pg}</button>` : ''}</h4>${part(k, k[0])}`);
  const hasRem = !!(it.remarks && it.remarks.length);
  const parts = [hasRem ? `<div class="mb-rem">${part('remarks', 'rem')}</div>` : '', hasRem && tail.length ? '<div class="mb-sep"></div>' : '', ...tail];
  const names = [hasRem ? 'ĐIỀU KIỆN' : '', (it.maint || []).length ? 'MAINTENANCE (M)' : (it.maint_note || []).length ? 'MAINTENANCE NOTE' : '',
    (it.ops || []).length ? 'OPERATIONS (O)' : (it.ops_note || []).length ? 'OPERATIONS NOTE' : ''].filter(Boolean);
  const melBody = names.length ? `<details class="sec melbody" data-sec="all"${store.get('melBodyOpen', '') === '1' ? ' open' : ''}><summary><h2>${names.join(' · ')}</h2></summary><div class="body">${parts.join('')}</div></details>` : '';
  const html = `
    ${AB ? (it.grp ? `<div class="crumb">${it.grp.map(x => `<span class="mono">${esc(x[0])}</span> ${esc(x[1])}`).join('<br>')}</div>` : '')
      : it.tp.length > 1 ? `<div class="crumb">${it.tp.slice(0, -1).map(x => `<span class="mono">${esc(x[0])}</span> ${esc(x[1])}`).join('<br>')}</div>` : ''}
    <div class="ihead"><h1 class="item"><span class="num">${esc(it.n)}${it.sec === 'EEL' ? (AB ? ' · Supplement (EEL)' : ' · EEL (Section 4)') : ''}${it.tdu ? ' · TMP (TDU)' : ''}</span>${esc(it.title)}${AB && it.sub ? `<span class="subt">${esc(it.sub)}</span>` : ''}</h1>
      ${S.hasPdf ? `<button class="btn pri pdfbtn" id="openPdf" title="Xem trang gốc MEL"><span>📄 Trang gốc</span><small>tr. ${it.pg}</small></button>` : `<span class="pdfbtn off"><span>Trang gốc</span><small>tr. ${it.pg}</small></span>`}</div>
    ${crsaNote(it)}
    ${ap}${effNote}
    ${tbl}
    ${tnTable}
    ${relBanner}
    ${r0.cat === 'A' && !due.a ? `<div class="note warn">⚠ CAT A nhưng MEL không ghi hạn sửa chữa cho mục này. Có thể MEL đang có sai sót. Đối chiếu trang gốc và hỏi kỹ thuật (MCC/TED) để xác định hạn trước khi raise.</div>` : ''}
    ${star ? `<div class="note">(*) Áp dụng thủ tục MEL Judgment by PIC theo FOM 8.6.</div>` : ''}
    ${etl.html}
    ${melBody}
    ${due.html}
    ${evU.length ? `<h3>${EVNL()} liên quan</h3>${evU.map(o => row('eicas', o, href('eicas', o))).join('')}` : ''}
    ${siblings.length ? `<h3>Các mục cùng nhóm</h3>${siblings.map(o => row('mel', o, href('mel', o))).join('')}` : ''}
    <p class="hint">Trang ${it.pgs.join(', ')}${it.mo_pg ? ` · thủ tục OPS trang ${it.mo_pg}` : ''} · hiệu lực ${esc(it.dt || '')}</p>`;
  return { html, after() {
    due.after(); etl.after();
    const mb = C().querySelector('details.melbody'); if (mb) mb.addEventListener('toggle', () => store.set('melBodyOpen', mb.open ? '1' : ''));
    const b = $('#openPdf'); if (b) b.onclick = () => openPdf(it.pg);
    C().querySelectorAll('[data-pg]').forEach(x => x.onclick = e => { e.preventDefault(); e.stopPropagation(); openPdf(+x.dataset.pg); });
    if (document.body.classList.contains('docked') && !$('#pdfModal').hidden) openPdf(it.pg);
  } };
}
function detailEicasAB(o) {
  const recs = DB.eicas.filter(e => e.m === o.m);
  let hid = 0;
  const parts = recs.map(e => {
    const a = S.tail && e.eff.length ? e.eff.includes(S.tail) : null;
    if (a === false && S.hideNA && recs.length > 1) { hid++; return ''; }
    const ap = a === true ? `<div class="applic ok">✓ Áp dụng cho ${esc(S.tail)}</div>` : a === false ? `<div class="applic bad">✕ Không áp dụng cho ${esc(S.tail)}. Chỉ cho: ${esc(e.eff.join(', '))}</div>`
      : e.eff.length ? `<div class="applic all">Áp dụng cho: ${esc(e.eff.join(', '))}</div>` : '';
    const tbl = `<table class="meltbl me"><thead><tr><th>Aircraft status</th><th>Condition of dispatch</th></tr></thead><tbody>${e.rows.map(r =>
      `<tr><td>${r[0] && r[0] !== 'NIL' ? esc(r[0]) : '–'}</td><td class="${/NO DISPATCH/.test(r[1]) ? 'nodisp' : ''}">${linkify(r[1])}</td></tr>`).join('')}</tbody></table>`;
    const its = e.i.flatMap(i => DB.mel.filter(x => (x.n === i || x.base === i || x.base.startsWith(i + '-')) && !hiddenNA(x)));
    const syms = alts(evSym(e));
    const q = syms.length === 1 ? '?sym=' + enc(syms[0]) : '';
    return `${ap}${tbl}${its.length ? `<h3>Mục MEL</h3>${its.map(x => row('mel', x, href('mel', x) + q)).join('')}` : ''}<p class="hint">Trang ${e.pg}${e.dt ? ' · hiệu lực ' + esc(e.dt) : ''}</p>`;
  }).join('<hr class="sep">');
  return { html: `<h1 class="item"><span class="num">${esc(EVNL())}</span><span class="mono">${esc(o.m)}</span></h1>${parts}
    ${hid ? `<div class="hint">Đã ẩn ${hid} phiên bản không áp dụng cho ${esc(S.tail)}.</div>` : ''}
    <p class="hint">Mở mục MEL ở trên để xem điều kiện và tạo syntax ETL.</p>` };
}
function detailEicas(o) {
  if (AB) return detailEicasAB(o);
  const rows = DB.eicas.filter(e => e.m === o.m);
  const parts = rows.map(e => {
    const lst = e.i.map(i => {
      if (i === 'N/A') return `<div class="card">N/A: message không ảnh hưởng dispatch (không cần MEL).</div>`;
      if (i === 'None') return `<div class="card" style="border-color:var(--catA)"><b>None:</b> không có mục MEL cho phép dispatch với message này.</div>`;
      const its = DB.mel.filter(x => x.n === i || x.n.startsWith(i + '-') || (x.n.startsWith(i) && x.n.length === i.length + 1));
      return its.length ? its.map(x => row('mel', x, href('mel', x) + '?sym=' + enc(evSym(e)))).join('') : `<div class="card muted">${esc(i)}: không có trong MEL hiện hành (có thể là mục của 787-8).</div>`;
    }).join('');
    return `<div class="row" style="margin-top:8px"><span class="badge lv-${e.l}">${e.l}</span> <span class="muted">Section 1, trang ${e.pg}</span></div>${lst}`;
  }).join('');
  return { html: `<h1 class="item"><span class="num">EICAS message</span><span class="mono">${esc(o.m)}</span></h1>${parts}
    <p class="hint">Mở mục MEL ở trên để xem điều kiện và tạo syntax ETL (triệu chứng đã điền sẵn).</p>` };
}
function detailCdl(c) {
  const etl = c.n === '00-01-00' ? null : etlBox(etlCfgCdl(c));
  return {
    html: `<h1 class="item"><span class="num">CDL ${esc(c.n)}</span>${esc(c.t)}</h1>
    ${crsaNote(c, 'CDL')}
    <section class="sec rem"><h2>NỘI DUNG CDL</h2><div class="body">${blocks(c.b)}</div></section>
    <div class="note">Bảng số và hình minh hoạ CDL xem ở trang gốc.</div>
    <div class="row">${S.hasPdf ? c.pgs.map(p => `<button class="btn pri" data-p="${p}">📄 Trang ${p}</button>`).join('') : `<span class="hint">Trang gốc MEL: ${c.pgs.join(', ')}</span>`}
    ${etl ? `<button class="btn pri" id="etlBtn">✎ Tạo syntax ETL</button>` : ''}</div>
    ${etl ? etl.html : ''}`,
    after() { C().querySelectorAll('[data-p]').forEach(b => b.onclick = () => openPdf(+b.dataset.p)); if (etl) etl.after(); }
  };
}
function detailNef(n) {
  const etl = etlBox(etlCfgNef(n));
  return {
    after: etl.after,
    html: `<h1 class="item"><span class="num">${esc(n.id)}</span>${esc(n.t)}</h1>
    ${n.v.map(v => `<section class="sec rem"><h2>${esc(v.interval)} · Hiệu lực: ${esc(v.eff)}</h2><div class="body"><div class="p">${linkify(v.remark)}</div></div></section>`).join('')}
    <div class="note">Ghi trên tech log: <b>"Deferred per ${esc(n.id)}"</b> (C-ADD). Hạn tính không gồm ngày phát hiện (NEF 2.3.1). NEF là tài liệu thứ cấp: nếu MEL/CDL/AMM có quy định cho cùng hạng mục thì theo MEL/CDL/AMM.</div>
    <div class="row" style="margin:12px 0"><button class="btn pri" id="etlBtn">✎ Tạo syntax ETL</button></div>
    ${etl.html}
    <p class="hint">${n.synth ? 'NEF Issue 01 Rev 04 · 2.1 General rules' : `NEF Issue 01 Rev 04 · trang ${n.pg} của file NEF`}</p>` };
}
function detailPmm(p) {
  const essential = p.cl === 'Essential';
  const etl = etlBox(etlCfgPmm(p));
  return {
    after: etl.after,
    html: `<h1 class="item"><span class="num">${esc(p.id)}</span>${esc(p.t || p.pn)}</h1>
    ${p.img ? `<img class="pmm-img" src="img/pmm/${p.img}" alt="${esc(p.t)}">` : ''}
    <table class="t"><tr><th>P/N</th><td class="mono">${esc(p.pn)}</td></tr><tr><th>Vị trí</th><td>${esc(p.pos)}</td></tr>
    <tr><th>Số lắp</th><td>${esc(p.ni)}</td></tr><tr><th>Repair interval</th><td>${esc(p.ri)}</td></tr><tr><th>Phân loại</th><td>${esc(p.cl)}</td></tr></table>
    <div class="note">${essential ? `Placard <b>Essential</b>: defer theo MEL <a href="#/find/11-01-50">11-01-50</a> (A: chỉ bay về main base; B: có biện pháp thay thế, CAT C). Nếu chỉ hư hỏng bề ngoài, chữ/hình vẫn rõ: theo NEF-PLA-02 (QN-2025-41).`
      : `Placard <b>Other</b>: defer theo NEF, ghi <b>"Deferred per NEF-PLA-02"</b>, hạn 30 ngày (panel numbering placard: NEF-PLA-01, 09 tháng).`}</div>
    <div class="row" style="margin:12px 0"><button class="btn pri" id="etlBtn">✎ Tạo syntax ETL</button></div>
    ${etl.html}
    <p class="hint">PMM Issue 01 Rev 01 · trang ${p.pg} của file PMM</p>` };
}
const DETAIL = { mel: detailMel, eicas: detailEicas, cdl: detailCdl, nef: detailNef, pmm: detailPmm };

function viewInfo() {
  C().innerHTML = `<div class="c-back">${paneHead('', '#/', 'Trang chủ')}</div><div class="cbody"><h1 class="item">Thông tin & quy tắc</h1>
    <div class="card"><b>Dữ liệu</b><br>${Object.entries(DB.meta.docs).map(([k, v]) => `${k}: ${esc(v)}`).join('<br>')}${DB.meta.moe ? `<br>CRS A: ${esc(DB.meta.moe)}` : ''}<br><span class="muted">Cập nhật app: ${DB.meta.built}</span></div>
    <div class="card" id="offline">Đang kiểm tra trạng thái offline…</div>
    <div class="card"><b>Repair ${AB ? 'interval (MEL MI-00-04)' : 'category (MEL Section 2, định nghĩa 26)'}</b>
    <table class="t"><tr><td>${catBadge('A')}</td><td>Theo hạn ghi trong Remarks của từng mục.</td></tr>
    <tr><td>${catBadge('B')}</td><td>3 ngày lịch liên tiếp (72 giờ), không tính ngày phát hiện.</td></tr>
    <tr><td>${catBadge('C')}</td><td>10 ngày lịch liên tiếp (240 giờ), không tính ngày phát hiện.</td></tr>
    <tr><td>${catBadge('D')}</td><td>120 ngày lịch liên tiếp, không tính ngày phát hiện.</td></tr></table>
    <p>Ngày lịch tính theo UTC (00:01 đến 23:59 UTC). Ví dụ CAT C ghi nhận 10:00 ngày 26/1: hết hạn nửa đêm 5/2.</p>
    <p>Gia hạn một lần 50% cho CAT B, C. Không gia hạn CAT A, D và các mục ATA 22, 24, 27, 34.</p>
    <p>Tối đa 4 mục MEL có (O) cùng lúc. (*) = MEL Judgment by PIC theo FOM 8.6.</p>
    ${AB ? '<p>Airbus: thiết bị "considered inoperative" phải được ghi (raise) kèm và áp dụng điều kiện, (o), (m) của mục đó; hạn sửa lấy hạn ngắn hơn (MEL 00-06). Mục có nhãn TMP là Temporary DU của bản TMP, thay thế DU gốc cho các tàu được liệt kê.</p>' : ''}</div>
    <div class="card"><b>Syntax ETL (theo file Syntax, MME 3.61, NEF 2.1, QN-2025-41, QN-2025-55)</b>
    <table class="t"><tr><td class="nowrap"><b>ADD B</b></td><td>Theo MEL (hạn theo CAT), CDL (06 tháng ban đầu), tài liệu phê duyệt khác (AMM…).</td></tr>
    <tr><td class="nowrap"><b>ADD C</b></td><td>Theo NEF: 09 tháng. Chưa có trong NEF mà trả lời KHÔNG cả 6 câu hỏi: NEF-XXX-00, 09 tháng. Placard Other: NEF-PLA-02 (30 ngày), placard đánh số panel: NEF-PLA-01 (09 tháng).</td></tr>
    <tr><td class="nowrap"><b>Placard</b></td><td>Essential hỏng/mất: MEL 11-01-50A/B. Essential chỉ hư bề ngoài (vẫn đọc rõ): NEF.</td></tr>
    ${AB ? '<tr><td class="nowrap"><b>MAINT PROC</b></td><td>Airbus: số AMM task lấy từ mục Reference(s) của MEL (ví dụ C/O I.A.W AMM 21-51-00-040-002 REV… > SATIS).</td></tr>' : ''}
    <tr><td class="nowrap"><b>Lý do defer</b></td><td>Thiếu thời gian, phụ tùng, dụng cụ/tài liệu hoặc nhân lực (MME 3.61.6.1).</td></tr></table>
    <p>Mỗi hạn chế khai thác (OPS LIMIT) được tách thành một ADD liên kết "REF ADD B …". Hạn tháng tính từ ngày phát hiện (UTC) cộng số tháng.</p></div>
    <div class="card qrcard"><img src="icons/qr-app.svg" alt="Mã QR tải app"><div><b>Chia sẻ, cài lên màn hình chính</b><br>Đồng nghiệp quét mã này bằng Camera để mở app (${esc(APP_URL.replace(/^https:\/\//, ''))}).<br>iPad/iPhone (Safari): nút Chia sẻ → "Thêm vào MH chính".<br>Android/PC (Chrome, Edge): menu → "Cài đặt ứng dụng".<br><button type="button" class="btn" id="qrInfo">Hiện mã QR to</button></div></div>
    <p class="hint">Công cụ hỗ trợ tra cứu nội bộ. Tài liệu gốc đã phê duyệt luôn là căn cứ cuối cùng.</p></div>`;
  $('#qrInfo').onclick = openQr;
  offlineStatus();
}
async function offlineStatus() {
  const el = $('#offline'); if (!el) return;
  if (!('caches' in window) || !S.hasPdf) { el.textContent = 'Bản xem thử: chưa có chế độ offline và trang gốc PDF. Bản cài đặt chính thức sẽ có.'; return; }
  const st = [];
  for (const f of FLEETS) { const u = f[0] === 'b787' ? 'docs/MEL_B787.pdf' : `docs/MEL_${f[1]}.pdf`; st.push([f, u, await caches.match(u, { ignoreSearch: true })]); }
  const ocrHit = await caches.match('vendor/ocr/eng.traineddata.gz');
  el.innerHTML = `<b>Offline</b><br>Dữ liệu tra cứu (cả 3 dòng tàu): ${navigator.serviceWorker?.controller ? '✓ đã lưu' : 'đang lưu… (mở lại app một lần)'}<br>
    ${st.map(([f, u, hit]) => `File MEL gốc ${f[1]} (${f[3]} MB): ${hit ? '✓ đã lưu' : `<button class="btn" data-dl="${u}">Tải để xem offline</button>`}`).join('<br>')}
    <div class="hint">File gốc của dòng tàu đang chọn được tự tải ngầm. Dòng tàu khác: bấm Tải nếu cần xem offline.</div>
    Bộ đọc chữ cho nút 📷 (khoảng 7 MB): ${ocrHit ? '✓ đã lưu' : '<button class="btn" id="ocrDl">Tải để dùng offline</button>'}`;
  const ob = $('#ocrDl');
  if (ob) ob.onclick = async () => { ob.disabled = true; ob.textContent = 'Đang tải…'; try { await (await import('./ocr.js')).ocrWorker(); } catch (e) { toast('Chưa tải được bộ đọc chữ. Kiểm tra mạng rồi thử lại.'); } offlineStatus(); };
  el.querySelectorAll('[data-dl]').forEach(b => b.onclick = async () => { b.disabled = true; b.textContent = 'Đang tải…'; try { await fetch(b.dataset.dl); } catch (e) { } offlineStatus(); });
}
function parseCatA(it) {
  const txt = ['remarks', 'ops', 'maint'].flatMap(k => (it[k] || []).map(b => b[1])).join(' ');
  const W = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const m = txt.match(/(?:within|limited to|for|in)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)(?:\s*\(\d+\))?\s+(consecutive\s+)?(calendar[- ]days?|flight[- ]days?|days?|flights?|flight legs?|cycles?|flight hours?|hours?)/i);
  if (m) {
    const n = /^\d+$/.test(m[1]) ? +m[1] : W[m[1].toLowerCase()];
    return { n, unit: m[3].toLowerCase().replace('-', ' '), phrase: m[0] };
  }
  const h = txt.match(/(prior to|before)[^.]*heavy maintenance visit/i);
  if (h) return { n: null, unit: 'hmv', phrase: h[0] };
  const f = txt.match(/flights? to main base only/i);
  if (f) return { n: null, unit: 'mainbase', phrase: f[0] };
  return null;
}
const pad = n => String(n).padStart(2, '0');
const fmtD = d => `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
const fmtLocal = d => d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
function deadline(discLocal, days) {
  // discovery day = UTC calendar day of the record; excluded; ends 23:59 UTC of day +days
  const d = new Date(discLocal);
  const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return new Date(start + (days + 1) * 86400000 - 60000);
}
function dueBox(it) {
  const row = it.rows[0] || {};
  const cat = row.cat;
  let rule = '';
  let days = CAT_DAYS[cat];
  let a = null;
  if (cat === 'A') {
    a = parseCatA(it);
    if (a && a.n && /calendar|^days?$/.test(a.unit)) days = a.n;
    rule = a ? `CAT A: hạn theo điều kiện trong MEL: <b>"${esc(a.phrase)}"</b>` : `CAT A: MEL không ghi hạn cho mục này, có thể MEL đang có sai sót. Đối chiếu trang gốc và hỏi kỹ thuật (MCC/TED).`;
    if (a && a.n && /flight day/.test(a.unit)) rule += `<br>Flight day = ngày (UTC) có ít nhất một chuyến bay khởi hành, nên không tính trước được ngày cụ thể.`;
    if (a && a.n && /flight|leg|cycle|hour/.test(a.unit) && !/day/.test(a.unit)) rule += `<br>Tính từ lúc defer theo MEL (không phải ngày lịch).`;
  } else if (days) rule = `CAT ${cat}: ${days} ngày lịch liên tiếp, không tính ngày phát hiện (ngày theo UTC).`;
  else rule = cat === '-' ? 'Không có CAT (mục phải hoạt động hoặc theo điều kiện riêng).' : '';
  const now = new Date(); const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const canExt = (cat === 'B' || cat === 'C') && !NO_EXT_ATA.includes(it.ata);
  const html = `<section class="sec rem due"><h2>HẠN SỬA CHỮA</h2><div class="body">
    <div class="p">${rule}</div>
    ${days ? `<label for="disc">Thời điểm phát hiện / ghi vào ETL (giờ máy)</label><input type="datetime-local" id="disc" value="${local}">
      <div id="dueOut"></div>` : ''}
    ${cat === 'B' || cat === 'C' ? `<div class="p small">${canExt ? 'Được gia hạn một lần tối đa 50% (MME / AC 10-007).' : 'ATA ' + it.ata + ' <b>không được gia hạn</b> (CT 2032/CT-CHK).'}</div>` : ''}
    ${cat === 'A' || cat === 'D' ? `<div class="p small">CAT A và D không được gia hạn.</div>` : ''}
  </div></section>`;
  const after = () => {
    const inp = $('#disc'); if (!inp) return;
    const upd = () => {
      if (!inp.value) return;
      const dl = deadline(inp.value, days);
      const disc = new Date(inp.value);
      let h = `<div class="big">Hết hạn: 23:59 UTC ngày ${fmtD(dl)}</div><div class="small">= ${fmtLocal(dl)} giờ máy · ngày phát hiện (UTC): ${fmtD(disc)}</div>`;
      if (canExt) {
        const ext = new Date(dl.getTime() + days * 0.5 * 86400000);
        h += `<div class="small">Nếu gia hạn 50%: đến ${pad(ext.getUTCHours())}:${pad(ext.getUTCMinutes())} UTC ngày ${fmtD(ext)}</div>`;
      }
      $('#dueOut').innerHTML = h;
    };
    inp._upd = upd; inp.addEventListener('input', upd); upd();
  };
  return { html, after, a };
}

// ---------- ETL syntax helper (format from Syntax.docx; rules MME 3.61, NEF 2.1, QN-2025-41, QN-2025-55) ----------
const ETL_WHEN0 = ['TRANSIT CHECK', 'TERM CHECK', 'PRE-FLIGHT CHECK', 'DAILY CHECK', 'WEEKLY CHECK', 'CREW REPORT'];
// suggestions edited by the user in Excel (build/import_syms.py) replace the generated ones
const symOv = (k, id) => (DB.symov && DB.symov[k] && DB.symov[k][id]) || null;
const etlWhenList = () => (DB.symov && DB.symov.when && DB.symov.when.length ? DB.symov.when : ETL_WHEN0);
const ETL_REASONS = ['NIL TIME', 'LACK OF TIME', 'NIL SPARE', 'NIL TOOL', 'NIL MANPOWER'];
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const EVL = { Status: 'STATUS', Advisory: 'ADVISORY', Caution: 'CAUTION', Warning: 'WARNING', Memo: 'MEMO', Comm: 'COMM', ECAM: 'ECAM', DM: 'DISPATCH MSG' };
const U = s => String(s || '').replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').toUpperCase().replace(/\s+/g, ' ').trim();
const evSym = e => e.l === 'CO' ? U(e.m) : `${EVL[e.l] || U(e.l)}: ${e.m}`;
// Airbus alert names give both sides at once: "AIR PACK 1(2) FAULT" -> AIR PACK 1 FAULT / AIR PACK 2 FAULT (at most 6 variants)
function alts(sym) {
  const rx = /([A-Z0-9/]+)((?:\([A-Z0-9/]+\))+)/g, parts = []; let m, last = 0;
  while ((m = rx.exec(sym))) {
    const opts = [m[1], ...m[2].slice(1, -1).split(')(')];
    if (opts.some(o => !o)) continue;
    parts.push(sym.slice(last, m.index), opts); last = m.index + m[0].length;
  }
  if (!parts.length) return [sym];
  parts.push(sym.slice(last));
  let out = [''];
  for (const p of parts) out = typeof p === 'string' ? out.map(o => o + p) : out.flatMap(o => p.map(x => o + x));
  return out.length > 6 ? [sym] : out;
}
const fmtEtl = (d, f) => f === 'slash' ? fmtD(d) : `${pad(d.getUTCDate())}${MON[d.getUTCMonth()]}${String(d.getUTCFullYear()).slice(2)}`;
const nowLocal = () => { const n = new Date(); return new Date(n.getTime() - n.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
function addMonthsUTC(discLocal, n) {
  // repair interval in months, day of discovery excluded: discovery UTC date + n months (clamped to month end)
  const d = new Date(discLocal);
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last), 23, 59));
}
function intervalCalc(txt) {
  const mo = /(\d+)\s*months?/i.exec(txt); if (mo) return d => addMonthsUTC(d, +mo[1]);
  const dy = /(\d+)\s*(?:calendar\s*)?days?/i.exec(txt); if (dy) return d => deadline(d, +dy[1]);
  return null;
}
const stripMark = s => s.replace(/^\s*(?:\(?[a-zA-Z]\)|[a-zA-Z]\.|\d+\)|\d+\.)\s+/, '').trim();
const sentences = t => t.split(/(?<=\.)\s+(?=[A-Z(])/);
const LIM_KEY = /\b(EDTO|ETOPS|RVSM|RNP|CAT I{1,3}A?|CAT II|LVO|Autoland|icing|night|VMC|NM from the shore|maximum altitude|flight altitude|landing capability|must remain within|over-the-top|one engine taxi)\b/i;
const LIM_VERB = /\b(not|only|maximum|restricted|must remain|limited|prohibited)\b/i;
// Limits without one of the LIM_KEY words (OAT, altitude, cargo, passengers, airspace...): LIM_MORE are clear limits, proposed like the others.
// LIM_ASK may or may not have to be raised (approach minima, autopilot not used, cargo advice...): listed, not ticked.
// LIM_PERF: all performance / weight sentences of an item become one line, worded like the CDL one.
const LIM_MORE = new RegExp([
  /\b(?:is|are) (?:not (?:to be )?(?:conducted|permitted|allowed)|prohibited)\b/, /\b(?:altitude|operations?|approaches|configuration|weight)\b.*\b(?:is|are) limited to\b/,
  /\b(?:airplane|aircraft|flight|OAT)\b(?: must)? remains? (?:at or )?(?:below|above)\b/, /\bflight(?: must)? remains? within\b/, /\blimit enroute altitude\b/,
  /\bOAT\b.*\bis (?:not less than|below|above)\b/, /\b(?:aircraft|airplane) is not (?:operated|dispatched|allowed to dispatch)\b/, /\bflight is (?:not pressurized|planned below)\b/,
  /\b(?:altitude|flight time|speed placard)\b.*\bnot exceed(?:ed)?\b/, /\bno passengers\b/, /\bpassengers may not be carried\b/, /\bmaximum of \d+ persons\b/, /\bcargo (?:compartments?|zones?)\b.*\bempty\b/,
  /\bday VMC\b/, /\bairspace only\b/, /\bTOW is checked below\b/, /\brunway width\b/,
].map(r => r.source).join('|'), 'i');
const LIM_ASK = new RegExp([
  /\b(?:do(?:es)? not require|not required for the intended route|not based on the use of)\b/, /\b(?:autopilots?|the AP|flight director|FLEX Takeoff Mode|autobrake function|ARMED detent|APU|JET B)\b.*\bnot (?:be )?used\b/,
  /\bshould not be carried\b/, /\bOAT\b.*\b(?:or higher|greater than)\b/, /\brisk of ditching\b/, /\b(?:approval|authorization) is obtained\b/, /\bbefore each landing\b/, /\bfuel\b.*\b(?:unusable|not usable)\b/,
  /\baltitude adjustments\b/, /\boperated in accordance with\b.*\blanding gear down\b/, /\btakeoff thrust settings\b/, /\b(?:limits|limitations) are observed\b/, /\bcrew members\b.*\bis limited to\b/, /\bfuel temperature is above the appropriate limit\b/, /\bdoor must be monitored\b/, /\bfuel in (?:each|the) wings?\b.*\bmore than\b/,
].map(r => r.source).join('|'), 'i');
const LIM_PERF = /\bperformance (?:adjustments?|penalt\w+)|\baffects aircraft performance|\bperformance.limited weights?|\b(?:reduce|limit|decrease|adjust)\b.*\bweight|\bweight\b.*\blimits?\b|\bmaximum take-?off weight|\bgear down dispatch\b|\ball-engine\b.*\bmaximum altitude\b/i;
const LIM_NONE = /\bnot affected\b|\bdispatch is not permitted\b|\bmain base only\b|\blavator|\bseats?\b|\bstowage|\bbunk|\bcompartment or closet\b|\bnot intended to\b|\bno penalty\b|\bdoes not apply\b|\bbefore repairs are made\b|\bATC may permit\b|^(?:For Example|Refer to|Total failure|Smoking is)\b/i;
// true only in some case, or not really about the flight: never ticked from the start
const LIM_COND = /^(?:If|When|In this case|As a consequence|Smoking)\b|\bengine start is not allowed\b|\bopen\/close cycles\b|\bmay not be possible\b|\bunless$/i;
// what a sentence limits: (O) repeats the conditions of the remarks in other words ("remains" / "must remain at or below FL 350"), one ADD is enough
function limTopic(s) {
  const at = (re, k) => { const m = re.exec(s); return m && k + m[1].replace(/\D/g, '') + (/^FOR .*,/.exec(s) || [''])[0]; };
  return at(/\bAT OR BELOW FL ?(\d+)/, 'FL') || at(/\bPRESSURE ALTITUDE\b.*?([\d,]+) FEET/, 'FT') || at(/^(?:THE )?FLIGHT (?:MUST REMAIN|REMAINS) WITH(?:IN)? (\d+) MIN/, 'MIN')
    || (/\bCARGO (?:COMPARTMENT|ZONE)S?\b.*\bEMPTY\b/.test(s) ? 'CARGO' : /\bPASSENGERS\b/.test(s) && !/\bPERSONS\b/.test(s) ? 'PAX' : /\bPERSONS\b/.test(s) ? 'PERSONS'
      : /\bSINGLE EUROPEAN SKY\b/.test(s) ? 'SES' : /\bADS-B REPORTING\b/.test(s) ? 'ADSB' : s);
}
// "Use MEL item 30-21-01-02 (O) procedure": the limits are written in that item
const OPS_SEE = /\bUse MEL items? (\d\d-[\d-]+[A-Z]?) (?:Operations )?\(O\) procedure/i;
const opsOf = it => AB ? opsFor(it) : (it.ops || []).flatMap(b => { const m = OPS_SEE.exec(b[1]), o = m && DB.mel.find(x => x.n === m[1]); return o ? [b, ...(o.ops || [])] : [b]; });
// Airbus ops procedures can have several versions for different tails, each after an "Applicable to:" line: keep the selected tail's
function opsFor(it) {
  const ops = it.ops || [];
  if (!AB || !S.tail) return ops;
  let on = true; const out = [];
  for (const b of ops) {
    const m = /^Applicable to:\s*(.*)$/.exec(b[1]);
    if (m) { on = m[1].startsWith('ALL') || m[1].includes(S.tail); continue; }
    if (on) out.push(b);
  }
  return out;
}
function opsLimits(it) {
  const hard = [], soft = []; let perf = false;
  const seen = new Set();
  const add = (to, s) => { const u = U(s), k = limTopic(u); if (!seen.has(k)) { seen.add(k); to.push(u); } };
  for (const k of ['remarks', 'ops', 'ops_note']) for (const [, t] of (k === 'ops' ? opsOf(it) : it[k] || [])) for (let s of sentences(t)) {
    s = stripMark(s).replace(/^.*?\bprovided(?: that)?\s*:?\s+/i, '');
    const note = /^(?:.{0,8}\s)?NOTE\s*\d*\s*:/i.test(s);
    s = stripMark(s.replace(/^(?:.{0,8}\s)?NOTE\s*\d*\s*:\s*/i, '')).replace(/^-\s+/, '').replace(/^Procedures are established and used to verify\s+/i, '').replace(/\s+Refer to (?:FCOM|AFM|OpsProc)\b.*$/i, '').replace(/[.\s]+$/, '').replace(/[,;]?\s*\b(?:and|or)$/i, '').replace(/[.:,;\s]+$/, '');
    if (s.length < 8 || LIM_NONE.test(s)) continue;
    if (/\ball-engine\b/i.test(s) && LIM_PERF.test(s)) { perf = true; continue; }
    if (s.length <= 140 && LIM_KEY.test(s) && LIM_VERB.test(s)) { add(note || (k === 'ops_note' && LIM_COND.test(s)) ? soft : hard, s); continue; }
    if (k === 'ops_note' && !/\bshould not be carried\b|\b(?:is|are) not (?:allowed|permitted)\b/i.test(s)) continue;
    if (LIM_PERF.test(s)) { perf = true; continue; }
    if (s.length > 400) continue;
    if (LIM_MORE.test(s)) add(note || k === 'ops_note' || LIM_COND.test(s) ? soft : hard, s);
    else if (LIM_ASK.test(s)) add(soft, s);
  }
  if (perf) soft.push(`PERFORMANCE PENALTY IAW MEL ${it.n}`);
  // "flight must remain within 180 minutes..." repeats an EDTO 180 limit already listed (60 minutes = no EDTO)
  const twice = x => { const m = /^(?:THE )?FLIGHT (?:MUST REMAIN|REMAINS) WITH(?:IN)? (\d+) MIN/.exec(x); return !!m && hard.some(y => y !== x && /EDTO/.test(y) && (y.includes(m[1]) || (m[1] === '60' && /^EDTO IS NOT CONDUCTED/.test(y)))); };
  return { hard: hard.filter(x => !twice(x)), soft };
}
const REP = new RegExp([
  /\b(?:once |each |every )(?:flight |calendar )?day\b/, /\b(?:once|one time) (?:per|a) (?:flight |calendar )?day\b/, /\bfirst flight of (?:each|the) day\b/, /\bdaily check\b/, /\bat intervals not to exceed\b/,
  /\b(?:before|prior to|after|at|on) (?:each|every) (?:flight|departure|dispatch|pre-?flight|re-?fuel\w*|aircraft repowering|engine start|APU start|pushback|attempt to open)\b/, /\bduring each [a-z ]*check\b/,
  /\bevery (?:\d+|two|three|four|five|six|seven|eight|nine|ten) (?:consecutive )?(?:calendar |flight )?(?:days?|flights?|hours?|cycles?)\b/, /\beach time\b/, /^each refuel/,
].map(r => r.source).join('|'), 'i');
function repetitive(it) {
  if (!it) return '';
  const pick = (k, lv0) => (it[k] || []).filter(b => !lv0 || b[0] === 0).flatMap(b => sentences(b[1]))
    .map(s => stripMark(stripMark(s).replace(/^.*?\bprovided(?: that)?\s*:?\s+(?=\S)/i, '')).replace(/\s*\((?:AMM|DDG)[^)]*\)\.?/g, '').replace(/[.\s]+$/, '').replace(/[,;]?\s*\b(?:and|or)$/i, '').replace(/^NOTE\s*\d*\s*:\s*/i, '').replace(/[.:,;\s]+$/, ''))
    // "until the next daily check" is the repair interval; "Before each departure:" alone is only the title of a list
    .filter(s => s.length > 30 && !/\bflight crew must\b/i.test(s) && REP.test(s.replace(/\buntil the next daily check\b/ig, '')));
  let s = pick('maint', true); if (!s.length) s = pick('maint'); if (!s.length) s = pick('remarks');
  return [...new Set(s.map(U))].slice(0, 6).join('. ');
}
const shortT = t => String(t || '').replace(/\s*\[[^\]]*\]/g, '').split(/\s*[(:,]\s*/)[0].replace(/\.$/, '').trim();
// related MEL items the airplane "must also be dispatched using" (raised together with the main item)
const NUMRX = /\d\d-\d\d-\d\d(?:-\d\d)*[A-Z]?/g;
const REL_ANY = /\bdispatch(?:ed)?\s+(?:using|per)\s+(?:the appropriate sub-item of\s+)?M?MEL(?:\s+items?)?\s+\d\d-\d\d/i;
const relMust = s => REL_ANY.test(s) && /\bmust\b|\balso dispatch/i.test(s);
// a base number ("21-52-01") points at the equipment itself, not at its switch lights or indications
function resolveMel(n) {
  const ex = DB.mel.filter(o => o.n === n); if (ex.length) return ex;
  const all = DB.mel.filter(o => o.n.startsWith(n + '-') || (o.n.length === n.length + 1 && o.n.startsWith(n)));
  if (all.length < 2) return all;
  const lvTitle = o => (o.tp.find(x => x[0].startsWith(n + '-') || (x[0].length === n.length + 1 && x[0].startsWith(n))) || [, o.title])[1];
  const baseT = ((DB.mel.find(o => o.tp.some(x => x[0] === n)) || { tp: [] }).tp.find(x => x[0] === n) || [, ''])[1];
  const AUX = /\b(Lights?|Switch(?:es)?|Indications?|Displays?)\b/i;
  const main = AUX.test(baseT) ? all : all.filter(o => !AUX.test(lvTitle(o)));
  return main.length ? main : all;
}
const COND_START = /^(?:NOTE\s*\d*:\s*)?(?:For|If|Following|When)\b/i;
// Airbus: "... is considered inoperative. Refer to Item 21-52-01 Air Conditioning Pack" (MEL 00-06: the considered-inoperative item must also be entered)
const REL_AB = /\bRefer to (?:MEL )?Items?\s+\d\d-\d\d-\d\d/i;
const CONS_INOP = /\bconsidered (?:as )?inoperative\b/i;
function relatedOfAB(it) {
  const out = [], seen = new Set([it.id]), bl = it.remarks || [];
  bl.forEach(([, t], bi) => {
    const ss = sentences(t);
    ss.forEach((raw, si) => {
      const i = raw.search(REL_AB); if (i < 0) return;
      const tail = raw.slice(i);
      const nums = [...new Set(tail.match(NUMRX))].filter(n => n !== it.n && n !== it.base);
      if (!nums.length) return;
      const before = stripMark(raw.slice(0, i)).replace(/[.,;:\s]+$/, '');
      const ctx = (before || (si > 0 ? stripMark(ss[si - 1]) : '')).replace(/[.,;\s]+$/, '').replace(/\s+(?:and|or)$/i, '');
      // references that only explain (where a seat is, how a check is done, a note) are not items to raise
      if (/for the location|^Note\b/i.test(tail + ' ' + ctx) || /\bNote:/.test(raw.slice(0, i))) return;
      if (/\boperative\b/i.test(ctx) && !/\binoperative\b/i.test(ctx)) return;
      const kind = CONS_INOP.test(ctx) && !COND_START.test(ctx) ? 'req' : 'cond';
      const s = stripMark(t);
      const cands = [], missing = [], numsOk = []; let na = 0;
      for (const n of nums) {
        const all = DB.mel.filter(o => o.n === n || o.base === n);
        if (!all.length) { missing.push(n); numsOk.push(n); continue; }
        const ok = all.filter(o => !(S.tail && applies(o) === false) && !(it.eff.length && o.eff.length && !o.eff.some(x => it.eff.includes(x))));
        na += all.length - ok.length;
        if (ok.length) numsOk.push(n);
        const fresh = ok.filter(o => !seen.has(o.id));
        fresh.forEach(o => { seen.add(o.id); cands.push({ it: o, multi: fresh.length > 1 }); });
      }
      const cond = kind === 'cond' ? (ctx || 'Mục này dẫn sang điều kiện của mục ' + nums.join(', ')) : '';
      const one = cands.length > 1;
      if (cands.length || missing.length) out.push({ s, nums: numsOk, kind, must: kind === 'req', cond, ctx: kind === 'req' ? ctx : '', one, cands, missing, na });
      else if (na) out.push({ s, nums: [], kind, must: kind === 'req', cond, ctx: '', one, cands: [], missing: [], na, allNA: true });
    });
  });
  return out;
}
// kind: 'req' = must be dispatched with it; 'cond' = must under a condition, or "may be dispatched using" (raise only if the condition happens)
function relatedOf(it) {
  if (AB) return relatedOfAB(it);
  const out = [], seen = new Set([it.id]);
  for (const k of ['remarks', 'maint', 'ops', 'ops_note', 'maint_note']) for (const [, t] of (it[k] || [])) {
    const ss = sentences(t);
    ss.forEach((raw, si) => {
      const i = raw.search(REL_ANY); if (i < 0) return;
      const tail = raw.slice(i);
      const nums = [...new Set(tail.match(NUMRX))].filter(n => n !== it.n);
      if (!nums.length) return;
      const s = stripMark(raw), must = relMust(raw);
      const prev = si > 0 ? stripMark(ss[si - 1]).replace(/^NOTE\s*\d*:\s*/i, '') : '';
      let cond = '';
      if (COND_START.test(s)) cond = condOf(s);
      else if (/\bwhen\b/i.test(tail)) cond = tail.slice(tail.search(/\bwhen\b/i)).replace(/[.\s]+$/, '');
      else if (prev && COND_START.test(prev)) cond = prev.replace(/[.\s]+$/, '');
      else if (!must) cond = prev ? prev.replace(/[.\s]+$/, '') : 'Tùy trường hợp (MEL ghi "may be dispatched")';
      const kind = must && !cond ? 'req' : 'cond';
      const ctx = kind === 'req' && prev && !/provided:?$/i.test(prev) ? prev.replace(/[.\s]+$/, '') : '';
      const one = /\bor\b|as appropriate|appropriate sub-item/i.test(tail);
      const cands = [], missing = [], numsOk = []; let na = 0;
      for (const n of nums) {
        const all = resolveMel(n);
        if (!all.length) { missing.push(n); numsOk.push(n); continue; }
        const ok = all.filter(o => !(S.tail && applies(o) === false));
        na += all.length - ok.length;
        if (ok.length) numsOk.push(n);
        const fresh = ok.filter(o => !seen.has(o.id));
        fresh.forEach(o => { seen.add(o.id); cands.push({ it: o, multi: fresh.length > 1 }); });
      }
      if (cands.length || missing.length) out.push({ s, nums: numsOk, kind, must, cond, ctx, one, cands, missing, na });
      else if (na) out.push({ s, nums: [], kind, must, cond, ctx, one, cands: [], missing: [], na, allNA: true });
    });
  }
  return out;
}
function relatedEicas(it) {
  let ev = [...DB.eicasByItem.entries()].filter(([k]) => k === it.n || it.n.startsWith(k + '-') || k.startsWith(it.n + '-') || k === it.n.replace(/[A-Z]$/, '')).flatMap(x => x[1]);
  if (AB) ev = ev.filter(e => !(S.tail && e.eff.length && !e.eff.includes(S.tail)) && !(it.eff.length && e.eff.length && !e.eff.some(t => it.eff.includes(t))));
  return ev.filter((e, i) => ev.findIndex(x => x.m === e.m) === i);
}
const condOf = s => s.replace(/^NOTE\s*\d*:\s*/i, '').split(/,?\s+(?:and\s+)?the airplane must/i)[0];
const descOf = sym => {
  const a = /^(ECAM|DISPATCH MSG)\s*:\s*(.*)$/.exec(sym);   // Airbus alerts already name the failure (AIR PACK 1 FAULT)
  if (a) return /\b(INOP|FAULT|FAIL|FAILED|LOST|OFF|OVHT|DEGRADED|DISAGREE|LEAK|CLOG|LO PR|LO LVL)$/.test(a[2]) ? a[2] : a[2] + ' INOP';
  const m = /^(STATUS|ADVISORY|CAUTION|WARNING|MEMO|COMM)\s*:\s*(.*)$/.exec(sym); return m ? (/\bINOP$/.test(m[2]) ? m[2] : m[2] + ' INOP') : sym;
};
// pick the related item's EICAS message on the same side/channel as the main one (HYD PUMP C2 -> ELEC MC HYD C2)
function pairSym(mainSym, rc) {
  const ev = rc.syms.filter(s => /^[A-Z]+: /.test(s));
  const tok = (/\b([LRC]\d?|\d|LEFT|RIGHT|CENTER|CAPT|F\/O|FWD|AFT|UPR|LWR)$/.exec(U(mainSym)) || [])[1];
  if (tok) {
    const m = ev.filter(s => new RegExp('\\b' + tok.replace('/', '\\/') + '$').test(s));
    if (m.length === 1) return m[0];
    const st = m.filter(s => /^STATUS:/.test(s)); if (st.length === 1) return st[0];
  }
  return ev.length === 1 ? ev[0] : ev.length ? '' : rc.syms[rc.syms.length - 1];
}

// config builders: base + variants (a variant overrides base fields)
function etlCfgMel(it, evs, a) {
  const txt = ['remarks', 'maint', 'ops'].flatMap(k => (it[k] || []).map(b => b[1])).join(' ');
  const ddg = (/AMM DDG\s*(\d\d-\d\d-\d\d(?:-\d\d)*[A-Z]?)/.exec(txt) || [])[1] || it.n;
  // MAINT PROC reference: B787 = AMM DDG section, Airbus = AMM task(s) named in the item's Reference(s)
  const mpRef = AB ? 'AMM ' + ((it.amm || []).join(', ') || it.n) : 'AMM DDG ' + ddg;
  // item name for "... INOP": deepest level that is not a dispatch variant (A/B/C suffix); sub-items keep the base name in front
  const lv = it.tp.filter(x => !/\d[A-Z]$/.test(x[0]) && !/^(787-\d|For\b)/.test(x[1]));
  const last = lv[lv.length - 1] || it.tp[0];
  const name = lv.length > 1 && last[0].length > 8 ? `${shortT(lv[0][1])} (${shortT(last[1])})` : shortT(last[1]);
  const ov = symOv('mel', it.id);
  const evSyms = [...new Set(evs.flatMap(e => AB ? alts(evSym(e)) : [evSym(e)]))];
  const syms = ov ? ov.s : [...evSyms, U(name) + ' INOP'];
  const pre = S.sym && S.sym.id === it.id ? S.sym.v : ov ? ov.d : evSyms.length === 1 ? syms[0] : evSyms.length ? '' : syms[0];
  const seen = new Set();
  const rows = it.rows.filter(r => !seen.has(r.cat) && seen.add(r.cat));
  const variants = rows.map(r => {
    const cat = r.cat;
    let calc = CAT_DAYS[cat] ? d => deadline(d, CAT_DAYS[cat]) : null, dlText = '', warn = '';
    if (cat === 'A') {
      if (a && a.n && /calendar|^days?$/.test(a.unit)) calc = d => deadline(d, a.n);
      else if (a) dlText = U(a.phrase.replace(/^(?:for|in)\s+/i, 'WITHIN '));
      else warn = 'CAT A nhưng MEL không ghi hạn sửa chữa cho mục này. Có thể MEL đang có sai sót: đối chiếu trang gốc và hỏi kỹ thuật (MCC/TED) trước khi ghi DEADLINE.';
    }
    return { label: rows.length > 1 ? `CAT ${cat} (lắp ${r.inst} / cần ${r.req})` : '', dur: cat && cat !== '-' ? `CAT ${cat}` : '',
      calc, dlText, warn, needAmm: /\(M\)/.test(r.proc), ops: /\(O\)/.test(r.proc) ? 'YES' : 'NO' };
  });
  const lim = opsLimits(it);   // limN: how many of the limits are ticked from the start
  return { add: 'B', ref: `MEL: ${it.n} REV${REV('MEL')}`, syms, sym: pre, ddg, mpRef, rep: repetitive(it), limits: [...lim.hard, ...lim.soft], limN: lim.hard.length, limOn: true, rel: relatedOf(it),
    warn: applies(it) === false ? `Mục này KHÔNG áp dụng cho ${S.tail}.` : '', variants };
}
function etlCfgNef(n) {
  const st = U(shortT(n.t));
  const variants = n.v.map(v => ({ label: n.v.length > 1 ? `${v.eff}: ${v.interval}` : '', dur: U(v.interval.replace(/^0?(\d)\b/, '0$1')), calc: intervalCalc(v.interval),
    mp: /\(M\)/.test(v.remark) ? `C/O MAINTENANCE PROCEDURE IAW ${n.id}` : 'NO' }));
  const ov = symOv('nef', n.id);
  return { add: 'C', ref: `NEF: ${n.id} REV${REV('NEF')}`, syms: ov ? ov.s : n.synth ? [] : [st + ' DAMAGED', st + ' MISSING', st + ' INOP'], sym: ov ? ov.d : '',
    rep: '', limits: [], variants, warn: n.synth ? 'Mô tả rõ, chi tiết hỏng hóc (vị trí, kích thước, trong giới hạn AMM nào, REV) như ví dụ của QN-2025-55.' : '' };
}
function etlCfgPmm(p) {
  const st = U(p.t || p.pn) + ' PLACARD';
  const ov = symOv('pmm', p.id);
  const syms = ov ? ov.s : [st + ' MISSING', st + ' DAMAGED', st + ' ILLEGIBLE'];
  const melV = id => {
    const it = byId.get(id) || { rows: [{}] }; const cat = it.rows[0].cat;
    return { label: id === '11-01-50B' ? 'MEL 11-01-50B · có biện pháp thay thế (CAT C)' : 'MEL 11-01-50A · không có biện pháp thay thế (CAT A, chỉ bay về main base)',
      add: 'B', ref: `MEL: ${id} REV${REV('MEL')}`, dur: `CAT ${cat}`, calc: CAT_DAYS[cat] ? d => deadline(d, CAT_DAYS[cat]) : null,
      dlText: cat === 'A' ? 'FLIGHTS TO MAIN BASE ONLY' : '', rep: repetitive(it), ops: /\(O\)/.test(it.rows[0].proc) ? 'YES' : 'NO',
      mp: id === '11-01-50B' ? 'ALTERNATE MEASURES APPLIED IAW MEL 11-01-50B' : 'NO' };
  };
  const nefV = (id, months, days, label) => ({ label, add: 'C', ref: `NEF: ${id} REV${REV('NEF')}`, dur: months ? `${pad(months)} MONTHS` : `${days} DAYS`,
    calc: months ? d => addMonthsUTC(d, months) : d => deadline(d, days), rep: '', ops: 'NO', mp: 'NO' });
  const variants = p.cl === 'Essential' ? [melV('11-01-50B'), melV('11-01-50A'), { ...nefV('NEF-PLA-02', 0, 30, 'NEF-PLA-02 · chỉ hư hỏng bề ngoài, vẫn đọc rõ (30 ngày)') }]
    : [nefV('NEF-PLA-02', 0, 30, 'NEF-PLA-02 · placard khác (30 ngày)'), nefV('NEF-PLA-01', 9, 0, 'NEF-PLA-01 · placard đánh số panel (09 tháng)')];
  return { syms, sym: ov ? ov.d : syms[0], limits: [], variants };
}
function etlCfgCdl(c) {
  const pen = /reduce|penalt|weight|drag|fuel mileage/i.test(c.b.map(b => b[1]).join(' '));
  const ov = symOv('cdl', c.n);
  return { add: 'B', ref: `CDL: ${c.n} REV${REV('CDL')}`, syms: ov ? ov.s : [U(shortT(c.t)) + ' MISSING'], sym: ov ? ov.d : U(shortT(c.t)) + ' MISSING', rep: '',
    limits: pen ? [`PERFORMANCE PENALTY IAW CDL ${c.n}`] : [], limOn: pen,
    variants: [{ dur: '06 MONTHS', calc: d => addMonthsUTC(d, 6), ops: 'NO', mp: 'NO' }],
    warn: 'CDL: hạn ban đầu 06 tháng (QN-2025-55), sẽ được MCC đánh giá lại ở lần hangar check.' };
}

// default field values for one ADD (variant vi of cfg), given the shared inputs
function etlAuto(cfg, vi, sh) {
  const v = { add: cfg.add, ref: cfg.ref, rep: cfg.rep, needAmm: false, ops: 'NO', mp: 'NO', ...cfg.variants[vi || 0] };
  const dt = v.calc && sh.time ? v.calc(sh.time) : null;
  return { v, add: v.add, ref: v.ref, dur: v.dur || '', rep: v.rep || 'NO', ops: v.ops,
    mp: v.needAmm ? `C/O I.A.W ${cfg.mpRef || 'AMM DDG ' + cfg.ddg} REV${sh.amm || '???'} > SATIS` : (v.mp || 'NO'),
    dl: dt ? fmtEtl(dt, sh.fmt) : (v.dlText || '') };
}
// text of one ADD (defer + action) and its linked OPS LIMIT ADDs
// One ETL item = one Defer block + one Action block. Returns the items in raising order.
function etlEntries(f, label) {
  const name = label || f.title || 'Mục chính';
  const items = [{ title: label ? `${label} (raise kèm)` : name, rel: !!label, blocks: [
    { h: 'Defer block', t: `${f.when || '...'} FOUND ${f.sym || '...'}${f.corr ? `. CORRELATED WITH ${f.corr}` : ''}` },
    { h: 'Action block', t: `ADD ${f.add} "${f.desc || '...'}" IS RAISED REF ${f.ref}. ${f.reason}.${f.dur ? ' ' + f.dur + '.' : ''} DEADLINE: ${f.dl || '...'}. MAINT PROC: ${f.mp || 'NO'}. MAINT REPETITIVE: ${f.rep || 'NO'}. OPS PROC: ${f.ops}. OPS LIMIT: ${f.lims.length ? 'YES' : 'NO'}.` }] }];
  f.lims.forEach((l, i) => items.push({ title: `ADD liên kết OPS LIMIT${f.lims.length > 1 ? ' ' + (i + 1) : ''} của ${name}`, link: true, blocks: [
    { h: 'Defer block', t: `REF ADD ${f.add} "${f.desc}"` },
    { h: 'Action block', t: `ADD ${f.add} "${l}" IS RAISED REF ${f.ref}. DEADLINE: ${f.dl || '...'}. OPS LIMIT: YES.` }] }));
  return items;
}

const limAsk = (cfg, i) => cfg.limN !== undefined && i >= cfg.limN;
const LIM_ASK_TAG = ' <span class="muted">(cân nhắc)</span>';
function etlBox(cfg) {
  const st = { v: 0, touched: {} };
  const opt = (arr, sel) => arr.map(x => `<option${x === sel ? ' selected' : ''}>${esc(x)}</option>`).join('');
  const fmt = store.get('etlFmt', 'slash');
  // related items: [{r (relation), it, cfg, on, sym, symT, desc, descT, lim:Set}]
  const rel = (cfg.rel || []).flatMap((r, ri) => r.cands.map(c => {
    const rc = etlCfgMel(c.it, relatedEicas(c.it), parseCatA(c.it));
    const na = applies(c.it) === false;
    return { ri, r, it: c.it, cfg: rc, on: r.kind === 'req' && !r.one && !c.multi && !na, na, sym: '', symT: false, desc: '', descT: false, lim: new Set(rc.limits.map((_, i) => i).filter(i => !limAsk(rc, i))) };
  }));
  const naTot = (cfg.rel || []).reduce((a, r) => a + (r.na || 0), 0);
  const relGroup = (r, ri) => r.allNA ? '' : `<div class="rel-g">
      ${r.kind === 'cond' ? `<div class="rel-c"><b>Điều kiện:</b> ${linkify(r.cond)}</div>` : r.ctx ? `<div class="rel-c muted">Lý do: ${linkify(r.ctx)}</div>` : ''}
      <div class="rel-s${r.must ? ' must' : ''}">MEL: "${linkify(r.s)}"</div>
      ${r.one ? `<div class="hint">Chọn mục phù hợp.</div>` : ''}
      ${rel.map((x, i) => x.ri !== ri ? '' : `<label class="radio"><input type="checkbox" data-rel="${i}"${x.on ? ' checked' : ''}>
        <span><b class="mono">${esc(x.it.n)}</b> ${x.it.sub ? `<span class="muted">${esc(short(x.it.sub, 70))} ›</span> ` : ''}${esc(x.it.title)} · CAT ${esc((x.it.rows[0] || {}).cat || '-')} ${procBadges((x.it.rows[0] || {}).proc)}${x.na ? ' <span class="badge cat-A">Không áp dụng cho ' + esc(S.tail) + '</span>' : ''}</span></label>
        <div class="rel-f" data-relf="${i}"${x.on ? '' : ' hidden'}>
          <label>Triệu chứng ${esc(x.it.n)}<input data-rsym="${i}" autocapitalize="characters"></label>
          <div class="etl-chips">${x.cfg.syms.map(s => `<button type="button" class="chip" data-rchip="${i}" data-v="${esc(s)}">${esc(s)}</button>`).join('')}</div>
          <label>Mô tả hỏng hóc<input data-rdesc="${i}" autocapitalize="characters"></label>
          ${x.cfg.limits.map((l, j) => `<label class="radio"><input type="checkbox" data-rlim="${i}:${j}"${limAsk(x.cfg, j) ? '' : ' checked'}> OPS LIMIT: ${esc(l)}${limAsk(x.cfg, j) ? LIM_ASK_TAG : ''}</label>`).join('')}
          <a class="hint" href="${href('mel', x.it)}">Mở mục ${esc(x.it.n)} ›</a>
        </div>`).join('')}
      ${r.missing.map(n => `<div class="hint">${esc(n)}: không có trong MEL hiện hành.</div>`).join('')}
    </div>`;
  const rq = (cfg.rel || []).map((r, ri) => r.kind === 'req' ? relGroup(r, ri) : '').join('');
  const cd = (cfg.rel || []).map((r, ri) => r.kind === 'cond' ? relGroup(r, ri) : '').join('');
  const relHtml = (rq ? `<fieldset class="etl-rel"><legend>MEL LIÊN QUAN PHẢI RAISE KÈM</legend>${rq}</fieldset>` : '')
    + (cd ? `<fieldset class="etl-rel may"><legend>MEL LIÊN QUAN CÓ THỂ PHẢI RAISE KÈM</legend><div class="hint">Chỉ tick khi đúng điều kiện ghi bên dưới.</div>${cd}</fieldset>` : '')
    + (naTot && S.tail ? `<div class="hint">Đã bỏ ${naTot} mục MEL liên quan không áp dụng cho ${esc(S.tail)}.</div>` : '');
  const html = `<details class="sec etl" id="etl"><summary>✎ TẠO SYNTAX ETL</summary><div class="body">
    ${cfg.variants.length > 1 ? `<div class="etl-v">${cfg.variants.map((v, i) => `<label class="radio"><input type="radio" name="etlV" value="${i}"${i ? '' : ' checked'}> ${esc(v.label)}</label>`).join('')}</div>` : ''}
    <div class="f2 etl-r1">
      <label class="r1w">Phát hiện khi<input id="etlWhen" list="etlWhenL" value="" autocapitalize="characters" placeholder="Chọn bên dưới hoặc tự gõ"></label>
      <div class="etl-chips when">${etlWhenList().map(x => `<button type="button" class="chip" data-when="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <label class="r1t">Thời điểm phát hiện (giờ máy)<input type="datetime-local" id="etlTime" value="${nowLocal()}"></label>
    </div><datalist id="etlWhenL">${etlWhenList().map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <label>Triệu chứng (Fault symptom)<input id="etlSym" value="${esc(cfg.sym || '')}" autocapitalize="characters" placeholder="VD: STATUS: APU hoặc ... INOP / MISSING"></label>
    ${cfg.syms.length ? `<div class="etl-chips">${cfg.syms.map(s => `<button type="button" class="chip" data-sym="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : ''}
    <label>Mô tả hỏng hóc (Defect description)<input id="etlDesc" autocapitalize="characters"></label>
    ${relHtml}
    <div id="etlWarn"></div>
    <div id="etlOut"></div>
    <p class="hint">Kiểm tra lại toàn bộ nội dung trước khi ghi vào ETL. Định dạng theo file Syntax.</p>
    <div class="etl-sub">Chỉnh chi tiết (nếu cần)</div>
    <div class="f2">
      <label>Tài liệu (REF)<input id="etlRef"></label>
      <label>Lý do defer<select id="etlReason">${opt(ETL_REASONS, store.get('etlReason', 'NIL TIME'))}</select></label>
    </div>
    <div class="f2">
      <label>CAT / thời hạn sửa<input id="etlDur"></label>
      <label>DEADLINE (ngày UTC)<span class="row nowrap"><input id="etlDl" style="flex:1;min-width:0"><select id="etlFmt" aria-label="Định dạng ngày"><option value="slash"${fmt === 'slash' ? ' selected' : ''}>dd/mm/yyyy</option><option value="mon"${fmt === 'mon' ? ' selected' : ''}>ddMMMyy</option></select></span></label>
    </div>
    <div class="f2">
      <label>MAINT PROC<input id="etlMp"></label>
      <label id="etlAmmL">AMM REV (cho DDG)<input id="etlAmm" inputmode="numeric" placeholder="VD: 173" value="${esc(REV('AMM'))}"></label>
    </div>
    <label>MAINT REPETITIVE<textarea id="etlRep" rows="2"></textarea></label>
    <div class="f2"><label>OPS PROC<select id="etlOps"><option>YES</option><option>NO</option></select></label><span></span></div>
    <fieldset class="etl-lim"><legend>OPS LIMIT (mỗi hạn chế được tách thành một ADD liên kết)</legend>
      ${cfg.limits.map((l, i) => `<label class="radio"><input type="checkbox" data-lim="${i}"${cfg.limOn === false || limAsk(cfg, i) ? '' : ' checked'}> ${esc(l)}${limAsk(cfg, i) ? LIM_ASK_TAG : ''}</label>`).join('') || '<div class="hint">Không thấy hạn chế khai thác trong mục này.</div>'}
      <input id="etlLimX" placeholder="Hạn chế khác (nếu có)…" autocapitalize="characters">
    </fieldset>
  </div></details>`;
  let out = [], flat = [];
  const after = () => {
    const f = id => $('#' + id);
    const q = sel => C().querySelector(sel);
    const sh = () => ({ time: f('etlTime').value, fmt: f('etlFmt').value, amm: f('etlAmm').value.trim() });
    const setV = (reset) => {
      const a = etlAuto(cfg, st.v, sh());
      if (reset) st.touched = {};
      if (!st.touched.ref) f('etlRef').value = a.ref;
      if (!st.touched.dur) f('etlDur').value = a.dur;
      if (!st.touched.rep) f('etlRep').value = a.rep;
      if (!st.touched.ops) f('etlOps').value = a.ops;
      upd();
    };
    const upd = () => {
      const s = sh(), a = etlAuto(cfg, st.v, s);
      const sym = U(f('etlSym').value);
      if (!st.touched.desc) f('etlDesc').value = descOf(sym);
      if (!st.touched.mp) f('etlMp').value = a.mp;
      if (!st.touched.dl) f('etlDl').value = a.dl;
      const anyAmm = a.v.needAmm || rel.some(x => x.on && etlAuto(x.cfg, 0, s).v.needAmm);
      f('etlAmmL').style.display = anyAmm ? '' : 'none';
      const lims = [...C().querySelectorAll('[data-lim]')].filter(x => x.checked).map(x => cfg.limits[+x.dataset.lim]);
      const lx = U(f('etlLimX').value); if (lx) lims.push(lx);
      const common = { when: U(f('etlWhen').value), reason: U(f('etlReason').value) };
      const desc = U(f('etlDesc').value), dl = U(f('etlDl').value);
      const ref = U(f('etlRef').value);
      out = etlEntries({ ...common, title: ref.replace(/\s+REV\s*\S*$/, '').replace(/^(\w+):\s*/, '$1 ').replace(/^NEF NEF-/, 'NEF-'), sym, add: a.add, desc, ref, dur: U(f('etlDur').value), dl,
        mp: U(f('etlMp').value), rep: U(f('etlRep').value), ops: f('etlOps').value, lims });
      const w = [!common.when ? 'Chọn lúc phát hiện (TRANSIT CHECK, TERM CHECK…) ở ô Phát hiện khi.' : '', cfg.warn, a.v.warn, !sym ? 'Chọn đúng EICAS message (hoặc nhập triệu chứng) ở ô Triệu chứng.' : '', a.v.needAmm && !s.amm && !st.touched.mp ? 'Nhập AMM REV (ô AMM REV ở phần Chỉnh chi tiết bên dưới, hoặc nút REV trên cùng) để hoàn thiện MAINT PROC.' : '',
        !lims.length && cfg.limits.some((_, i) => limAsk(cfg, i)) ? 'OPS LIMIT đang ghi NO, nhưng MEL có câu có thể là hạn chế khai thác: xem các dòng (cân nhắc) ở phần OPS LIMIT bên dưới và tick nếu cần.' : '',
        !dl ? 'Chưa có DEADLINE: nhập tay theo điều kiện trong tài liệu.' : '', a.v.dlText && !st.touched.dl ? 'Hạn tính theo chuyến bay / flight day / điều kiện: không quy ra ngày được, kiểm tra lại cách ghi DEADLINE.' : ''];
      // related ADDs, raised together with the main one
      rel.forEach((x, i) => {
        const box = q(`[data-relf="${i}"]`); if (box) box.hidden = !x.on;
        if (!x.on) return;
        if (!x.symT) { x.sym = pairSym(sym, x.cfg); q(`[data-rsym="${i}"]`).value = x.sym; }
        if (!x.descT) { x.desc = descOf(U(x.sym)); q(`[data-rdesc="${i}"]`).value = x.desc; }
        const ra = etlAuto(x.cfg, 0, s);
        out.push(...etlEntries({ ...common, sym: U(x.sym), corr: sym, add: ra.add, desc: U(x.desc), ref: ra.ref, dur: ra.dur, dl: ra.dl, mp: ra.mp, rep: ra.rep, ops: ra.ops,
          lims: x.cfg.limits.filter((_, j) => x.lim.has(j)) }, `MEL liên quan ${x.it.n}`));
        if (!x.sym) w.push(`Chọn triệu chứng (EICAS message) cho MEL liên quan ${x.it.n}.`);
        if (!ra.dl) w.push(`MEL liên quan ${x.it.n}: chưa có DEADLINE, nhập tay sau khi copy.`);
      });
      if (rel.some(x => x.r.kind === 'req') && !rel.some(x => x.on && x.r.kind === 'req')) w.push('Mục này có MEL liên quan phải raise kèm (xem phần MEL LIÊN QUAN PHẢI RAISE KÈM). Đánh dấu mục cần raise.');
      C().querySelectorAll('[data-when]').forEach(c => c.classList.toggle('on', c.dataset.when === common.when));
      f('etlWarn').innerHTML = w.filter(Boolean).map(x => `<div class="note">⚠ ${esc(x)}</div>`).join('');
      flat = [];
      f('etlOut').innerHTML = out.map((it, n) => `<div class="etl-item${it.rel ? ' rel' : ''}${it.link ? ' link' : ''}"><div class="etl-it"><b>ITEM ${n + 1}</b> · ${esc(it.title)}</div>`
        + it.blocks.map(b => { flat.push(b.t); return `<div class="etl-o"><div class="etl-h"><span>${esc(b.h)}</span><button type="button" class="btn sm" data-copy="${flat.length - 1}">Copy</button></div><pre>${esc(b.t)}</pre></div>`; }).join('')
        + `</div>`).join('')
        + `<div class="row"><button type="button" class="btn" data-copy="all">Copy tất cả</button></div>`;
    };
    const box = f('etl');
    box.addEventListener('input', e => {
      const t = e.target, id = t.id;
      const key = { etlDesc: 'desc', etlRef: 'ref', etlDur: 'dur', etlDl: 'dl', etlMp: 'mp', etlRep: 'rep', etlOps: 'ops' }[id];
      if (key) st.touched[key] = true;
      if (t.dataset.rsym) { const x = rel[+t.dataset.rsym]; x.sym = t.value; x.symT = true; }
      if (t.dataset.rdesc) { const x = rel[+t.dataset.rdesc]; x.desc = t.value; x.descT = true; }
      if (id === 'etlAmm') { const o = revStore(); o.AMM = t.value.trim(); setRevs(o); }
      if (id === 'etlTime') { const d = $('#disc'); if (d && d.value !== t.value) { d.value = t.value; d._upd && d._upd(); } }
      upd();
    });
    box.addEventListener('change', e => {
      const t = e.target;
      if (t.name === 'etlV') { st.v = +t.value; setV(true); return; }
      if (t.dataset.rel) rel[+t.dataset.rel].on = t.checked;
      if (t.dataset.rlim) { const [i, j] = t.dataset.rlim.split(':').map(Number); t.checked ? rel[i].lim.add(j) : rel[i].lim.delete(j); }
      if (t.id === 'etlReason') store.set('etlReason', t.value);
      if (t.id === 'etlFmt') store.set('etlFmt', t.value);
      if (t.id === 'etlOps') st.touched.ops = true;
      upd();
    });
    box.addEventListener('click', async e => {
      const wh = e.target.closest('[data-when]');
      if (wh) { f('etlWhen').value = wh.dataset.when; upd(); return; }
      const s = e.target.closest('[data-sym]');
      if (s) { f('etlSym').value = s.dataset.sym; st.touched.desc = false; upd(); return; }
      const rs = e.target.closest('[data-rchip]');
      if (rs) { const x = rel[+rs.dataset.rchip]; x.sym = rs.dataset.v; x.symT = true; x.descT = false; q(`[data-rsym="${rs.dataset.rchip}"]`).value = x.sym; upd(); return; }
      const c = e.target.closest('[data-copy]'); if (!c) return;
      const txt = c.dataset.copy === 'all' ? out.map((it, n) => [`ITEM ${n + 1} - ${it.title}`, ...it.blocks.map(b => b.t)].join('\n')).join('\n\n') : flat[+c.dataset.copy];
      try { await navigator.clipboard.writeText(txt); }
      catch (err) { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e2) { } ta.remove(); }
      const o = c.textContent; c.textContent = '✓ Đã copy'; setTimeout(() => c.textContent = o, 1500);
    });
    const d = $('#disc');
    if (d) { f('etlTime').value = d.value; d.addEventListener('input', () => { f('etlTime').value = d.value; upd(); }); }
    setV(true);
    const b = $('#etlBtn'); if (b) b.onclick = () => { box.open = true; box.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  };
  return { html, after };
}

// ---------- PDF viewer ----------
// Continuous view: every page has a placeholder of the same size (all MEL pages are 396x612 pt), so wheel / swipe
// scrolls smoothly through the document. Only pages near the screen get a canvas; far ones are released to save memory.
let pdfDoc = null, pdfPageNo = 1, pdfScale = 1, pdfjs = null;
const PV = { built: false, bw: 396, bh: 612, gap: 10, s: 1, w: 0, h: 0, gen: 0, live: new Map(), raf: 0, prog: false };
async function openPdf(p) {
  pdfPageNo = p; const wasOpen = !$('#pdfModal').hidden; $('#pdfModal').hidden = false;
  if (!wasOpen) { const dock = canDock() && store.get('pdfDock', '') === '1'; document.body.classList.toggle('docked', dock); $('#pdfDock').textContent = dock ? '⤢ Toàn màn hình' : '⇆ So sánh'; document.body.style.overflow = dock ? '' : 'hidden'; }
  $('#pdfMsg').textContent = pdfDoc ? '' : `Đang mở tài liệu gốc… (lần đầu cần tải ${fleetOf()[3]} MB)`;
  try {
    if (!pdfjs) { pdfjs = await import('./vendor/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs'; }
    if (!pdfDoc) {
      const gen = PV.fleet = S.fleet;
      const doc = await pdfjs.getDocument({ url: pdfUrl(), disableRange: true, disableStream: true }).promise;
      if (gen !== S.fleet) { doc.destroy(); return; }   // fleet changed while loading
      pdfDoc = doc;
      const v = (await pdfDoc.getPage(1)).getViewport({ scale: 1 }); PV.bw = v.width; PV.bh = v.height;
    }
    $('#pdfMsg').textContent = '';
    if (!PV.built) buildPages();
    layoutPdf(); goPage(p);
  } catch (e) { $('#pdfMsg').textContent = 'Không mở được tài liệu gốc: ' + e.message; }
}
// switching fleet: drop the open document, its pages and the viewer
function resetPdf() {
  for (const n of [...PV.live.keys()]) releasePage(n);
  if (pdfDoc) { try { pdfDoc.destroy(); } catch (e) { } }
  pdfDoc = null; PV.built = false; PV.w = PV.h = 0; PV.gen++;
  $('#pdfPages').innerHTML = ''; $('#pdfMsg').textContent = '';
  if (!$('#pdfModal').hidden) $('#pdfClose').onclick();
}
function buildPages() {
  const wrap = $('#pdfPages'); let h = '';
  for (let i = 1; i <= pdfDoc.numPages; i++) h += `<div class="pg" data-n="${i}"><span>${i}</span></div>`;
  wrap.innerHTML = h; PV.built = true;
}
// size of one page on screen for the current width and zoom
function layoutPdf() {
  if (!PV.built) return;
  const box = $('#pdfScroll');
  const fit = Math.min((box.clientWidth - 16) / PV.bw, 2.2);
  const s = fit * pdfScale, w = Math.floor(PV.bw * s), h = Math.floor(PV.bh * s);
  if (w === PV.w && h === PV.h) return;
  const pos = PV.h ? (box.scrollTop - pdfBase()) / (PV.h + PV.gap) : null;      // keep the same spot in the document
  PV.s = s; PV.w = w; PV.h = h; PV.gen++;
  const wrap = $('#pdfPages');
  wrap.style.setProperty('--pw', w + 'px'); wrap.style.setProperty('--ph', h + 'px'); wrap.style.setProperty('--pg', PV.gap + 'px');
  for (const n of [...PV.live.keys()]) releasePage(n);
  if (pos !== null) box.scrollTop = pdfBase() + pos * (h + PV.gap);
  updatePdf();
}
// scroll offset of the first page inside #pdfScroll (below any message, plus the 8px padding)
const pdfBase = () => { const box = $('#pdfScroll'); return $('#pdfPages').getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop + 8; };
const pageTop = n => pdfBase() + (n - 1) * (PV.h + PV.gap);
function goPage(n, smooth) {
  n = Math.max(1, Math.min(pdfDoc.numPages, n)); pdfPageNo = n;
  const box = $('#pdfScroll');
  box.scrollTo({ top: pageTop(n), behavior: smooth ? 'smooth' : 'auto' });
  $('#pdfPage').textContent = n + ' / ' + pdfDoc.numPages;
  updatePdf();
}
function releasePage(n) {
  const r = PV.live.get(n); if (!r) return;
  if (r.task) { try { r.task.cancel(); } catch (e) { } }
  if (r.c) { r.c.width = r.c.height = 0; r.c.remove(); }
  PV.live.delete(n);
}
async function renderPage(n) {
  const el = $('#pdfPages').children[n - 1]; if (!el || PV.live.has(n)) return;
  const gen = PV.gen, rec = { c: null, task: null }; PV.live.set(n, rec);
  try {
    const page = await pdfDoc.getPage(n);
    if (gen !== PV.gen || PV.live.get(n) !== rec) return;
    const vp = page.getViewport({ scale: PV.s });
    // sharp on high-density screens, but keep each canvas under ~8 MP (iPhone/iPad canvas memory limits)
    const dpr = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(8e6 / (vp.width * vp.height)));
    const c = document.createElement('canvas');
    c.width = Math.floor(vp.width * dpr); c.height = Math.floor(vp.height * dpr);
    rec.c = c;
    rec.task = page.render({ canvasContext: c.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null });
    await rec.task.promise; rec.task = null;
    if (gen !== PV.gen || PV.live.get(n) !== rec) { c.width = c.height = 0; return; }
    el.appendChild(c);
  } catch (e) { if (PV.live.get(n) === rec) PV.live.delete(n); }
}
// after each scroll: page number, render the pages on screen (and one either side), drop the far ones
function updatePdf() {
  if (!pdfDoc || !PV.h) return;
  const box = $('#pdfScroll'), step = PV.h + PV.gap;
  const top = box.scrollTop - pdfBase(), bot = top + box.clientHeight;
  const first = Math.max(1, Math.floor(top / step) + 1), last = Math.min(pdfDoc.numPages, Math.floor(bot / step) + 1);
  const mid = Math.max(1, Math.min(pdfDoc.numPages, Math.floor((top + box.clientHeight / 2) / step) + 1));
  pdfPageNo = mid; $('#pdfPage').textContent = mid + ' / ' + pdfDoc.numPages;
  const want = [];
  for (let n = mid; n <= last + 1 && n <= pdfDoc.numPages; n++) want.push(n);
  for (let n = mid - 1; n >= first - 1 && n >= 1; n--) want.push(n);
  want.forEach(renderPage);
  for (const n of [...PV.live.keys()]) if (n < first - 3 || n > last + 3) releasePage(n);
}
$('#pdfScroll').addEventListener('scroll', () => { if (!PV.raf) PV.raf = requestAnimationFrame(() => { PV.raf = 0; updatePdf(); }); }, { passive: true });
$('#pdfClose').onclick = () => { $('#pdfModal').hidden = true; document.body.style.overflow = ''; document.body.classList.remove('docked'); };
// compare mode (wide screens): original page docked on the right, app content on the left
const canDock = () => window.matchMedia('(min-width: 900px)').matches;
function setDock(on) {
  document.body.classList.toggle('docked', on);
  $('#pdfDock').textContent = on ? '⤢ Toàn màn hình' : '⇆ So sánh';
  document.body.style.overflow = on ? '' : 'hidden';
  layoutPdf();
}
$('#pdfDock').onclick = () => { const on = !document.body.classList.contains('docked'); store.set('pdfDock', on ? '1' : ''); setDock(on); };
let rsz = null;
window.addEventListener('resize', () => { if ($('#pdfModal').hidden) return; clearTimeout(rsz); rsz = setTimeout(layoutPdf, 200); });
$('#pdfPrev').onclick = () => pdfDoc && goPage(pdfPageNo - 1, true);
$('#pdfNext').onclick = () => pdfDoc && goPage(pdfPageNo + 1, true);
const zoomBy = f => { pdfScale = Math.max(0.5, Math.min(4, pdfScale * f)); layoutPdf(); };
$('#pdfZoomIn').onclick = () => zoomBy(1.25);
$('#pdfZoomOut').onclick = () => zoomBy(1 / 1.25);
// Ctrl + wheel (trackpad pinch on a computer) zooms the document instead of the whole app
$('#pdfScroll').addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.1 : 1 / 1.1); }, { passive: false });

// ---------- routing ----------

// ---------- routing ----------
// #/                      -> last tab, groups
// #/{tab}[/{group}[/{id}]]
// #/search/{filter}[/{kind}/{id}]?q=...
// #/find/{mel number}     -> resolves to the item
// #/info
function route() {
  const raw = location.hash.slice(1) || '/';
  const qi = raw.indexOf('?');
  const path = qi >= 0 ? raw.slice(0, qi) : raw;
  const qs = new URLSearchParams(qi >= 0 ? raw.slice(qi + 1) : '');
  const seg = path.split('/').filter(Boolean).map(s => { try { return decodeURIComponent(s); } catch (e) { return s; } });
  const k = seg[0];
  if (k === 'search') {
    S.q = qs.get('q') || S.q;
    if ($('#q').value !== S.q) $('#q').value = S.q;
    if (!S.q.trim()) { location.replace(`#/${S.lastTab}`); return; }
    return renderSearch(seg[1] || 'all', seg[2] && seg[3] ? { k: seg[2], id: seg[3] } : null);
  }
  S.mode = 'browse';
  if (!TABS.some(t => t[0] === S.lastTab)) S.lastTab = 'mel';   // e.g. CDL tab remembered from B787, Airbus has none
  S.sym = qs.get('sym') ? { id: seg[2], v: qs.get('sym') } : null;
  if (k === 'find') return find(seg[1] || '');
  if (k === 'info') { renderTabs(S.lastTab); renderA(S.lastTab, S.last[S.lastTab]); viewInfo(); setDepth(2); return; }
  const tab = TABS.some(t => t[0] === k) ? k : S.lastTab;
  const g = TABS.some(t => t[0] === k) ? seg[1] : undefined;
  const id = seg[2];
  S.lastTab = tab; store.set('lastTab', tab);
  if (g) S.last[tab] = g;
  renderTabs(tab);
  renderA(tab, g);
  renderB(tab, g, id ? tab + ':' + id : null);
  if (id) { renderC(tab, id); setDepth(2); }
  else { renderCEmpty(); setDepth(g ? 1 : 0); }
}
function find(n) {
  const exact = DB.mel.filter(o => o.n === n && !hiddenNA(o));
  if (exact.length === 1) { location.replace(href('mel', exact[0])); return; }
  const list = DB.mel.filter(o => (o.n === n || o.n.startsWith(n + '-') || (o.n.startsWith(n) && o.n.length === n.length + 1)) && !(AB && hiddenNA(o)));
  const cd = DB.cdl.filter(c => c.n === n);
  renderTabs('mel'); renderA('mel', n.slice(0, 2)); renderB('mel', n.slice(0, 2), null);
  C().innerHTML = `<div class="c-back">${paneHead('', `#/mel/${n.slice(0, 2)}`, 'ATA ' + n.slice(0, 2))}</div><div class="cbody"><h1 class="item">${esc(n)}</h1>
    ${list.map(o => row('mel', o, href('mel', o))).join('')}${cd.map(o => row('cdl', o, href('cdl', o))).join('')}
    ${!list.length && !cd.length ? `<div class="card muted">Không có mục này trong MEL ${esc(DB.meta.label || 'B787')} hiện hành${AB ? (S.tail && S.hideNA ? ' cho ' + esc(S.tail) : '') : ' (có thể thuộc 787-8 hoặc đã bị xoá)'}.</div>` : ''}</div>`;
  setDepth(2);
}
// "Mã QR tải app": a colleague scans it with the phone camera; the QR is a static SVG of the live link (works offline)
const APP_URL = 'https://mngocson92-cmyk.github.io/mel-b787/';
function openQr() {
  let m = $('#qrModal');
  if (!m) {
    m = document.createElement('div'); m.id = 'qrModal'; m.className = 'modal qrmodal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', 'Mã QR tải app');
    m.innerHTML = `<div class="modal-bar"><button type="button" class="btn" id="qrClose">✕ Đóng</button><span class="qr-title">Quét mã để tải app</span></div>
      <div class="qr-body">
        <img class="qr-img" src="icons/qr-app.svg" alt="Mã QR: ${esc(APP_URL)}">
        <div class="qr-url">${esc(APP_URL.replace(/^https:\/\//, ''))}</div>
        <div class="qr-act"><button type="button" class="btn" id="qrCopy">📋 Sao chép link</button>${navigator.share ? '<button type="button" class="btn" id="qrShare">↗ Gửi link…</button>' : ''}</div>
        <ol class="qr-how">
          <li>Đồng nghiệp mở <b>Camera</b>, hướng vào mã, bấm vào link hiện ra.</li>
          <li>Cài lên màn hình chính. iPhone/iPad (Safari): nút Chia sẻ → <b>Thêm vào MH chính</b>. Android (Chrome): menu ⋮ → <b>Cài đặt ứng dụng</b>.</li>
          <li>Mở app một lần khi có mạng để lưu dữ liệu. Vào ⓘ bấm <b>Tải để dùng offline</b> để có trang gốc PDF khi không có mạng.</li>
        </ol>
      </div>`;
    document.body.appendChild(m);
    const close = () => { m.hidden = true; document.body.classList.remove('qr-open'); $('#qrBtn')?.focus(); };
    $('#qrClose', m).onclick = close;
    m.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    $('#qrCopy', m).onclick = async () => {
      try { await navigator.clipboard.writeText(APP_URL); toast('Đã sao chép link app.', 2500); }
      catch { prompt('Sao chép link app:', APP_URL); }
    };
    const sh = $('#qrShare', m); if (sh) sh.onclick = () => navigator.share({ title: 'Tra cứu MEL', text: 'App tra cứu MEL (B787, A321, A350), dùng được offline:', url: APP_URL }).catch(() => {});
  }
  m.hidden = false; document.body.classList.add('qr-open'); $('#qrClose', m).focus();
}
function toast(msg, ms = 4000) { const t = $('#toast'); t.innerHTML = msg; t.hidden = false; clearTimeout(t._h); if (ms) t._h = setTimeout(() => t.hidden = true, ms); }

async function checkPdf() {
  S.hasPdf = false;
  try { S.hasPdf = !!(window.caches && await caches.match(pdfUrl(), { ignoreSearch: true })); } catch (e) { }
  if (!S.hasPdf) { try { const r = await fetch(pdfUrl(), { method: 'HEAD' }); S.hasPdf = r.ok; } catch (e) { S.hasPdf = false; } }
  // ask the service worker to keep this fleet's original MEL for offline use
  try { const sw = navigator.serviceWorker; if (sw && sw.controller) sw.controller.postMessage({ pdf: pdfUrl() }); } catch (e) { }
}
function fillTails() {
  const sel = $('#tailSel');
  if (S.tail && !DB.meta.fleet.some(f => f[0] === S.tail)) S.tail = '';
  sel.innerHTML = `<option value="">Tất cả</option>` + DB.meta.fleet.map(([t, ty]) => `<option value="${t}">${t.replace('VN-', '')}${AB ? '' : ' · ' + ty}</option>`).join('');
  sel.value = S.tail;
}
function syncNa() { $('#hideNaL').hidden = !S.tail; $('#hideNa').checked = S.hideNA; }
function brand() {
  $('#fleetSel').value = S.fleet;
  document.title = `Tra cứu MEL ${DB.meta.label || 'B787'}`;
  $('#q').placeholder = `Tìm số mục, tên hệ thống, ${EVN()}…`;
}
// switch B787 / A321 / A350: each fleet has its own data, tails, REVs, recent items and original MEL
async function switchFleet(k) {
  if (k === S.fleet) return;
  const prev = S.fleet;
  S.fleet = k;
  try { await load(); } catch (e) { S.fleet = prev; $('#fleetSel').value = prev; toast('Không tải được dữ liệu: ' + esc(e.message)); return; }
  store.set('fleet', k);
  resetPdf();
  S.tail = store.get(fk('tail'), ''); fillTails(); syncNa();
  S.last = {}; S.seen = null; S.sym = null; cache.A = cache.B = null; scrollMem.clear();
  renderRevBtn(); brand();
  S.q = ''; $('#q').value = '';
  await checkPdf();
  const tab = TABS.some(t => t[0] === S.lastTab) ? S.lastTab : 'mel';
  if (location.hash === '#/' + tab) route(); else location.hash = '#/' + tab;
  toast(`Đã chuyển sang MEL ${esc(DB.meta.label)}`, 2500);
}
async function main() {
  await load();
  await checkPdf();
  fillTails(); brand();
  const sel = $('#tailSel'), hn = $('#hideNa');
  syncNa();
  $('#fleetSel').onchange = e => switchFleet(e.target.value);
  sel.onchange = () => { S.tail = sel.value; store.set(fk('tail'), S.tail); syncNa(); cache.A = cache.B = null; route(); };
  hn.onchange = () => { S.hideNA = hn.checked; store.set('hideNA', S.hideNA ? '1' : ''); cache.A = cache.B = null; route(); };
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-showna]');
    if (a) { e.preventDefault(); S.hideNA = false; store.set('hideNA', ''); syncNa(); cache.A = cache.B = null; route(); }
  });
  renderRevBtn();
  $('#revBtn').onclick = () => $('#revPanel').hidden ? openRevPanel() : closeRevPanel();
  $('#revPanel').addEventListener('click', e => {
    if (e.target === $('#revPanel') || e.target.closest('[data-rvclose]')) return closeRevPanel();
    if (e.target.closest('[data-rvreset]')) { setRevs({}); store.set('ammRev', ''); closeRevPanel(); toast('Đã khôi phục REV mặc định'); cache.A = cache.B = null; route(); return; }
    if (e.target.closest('[data-rvsave]')) {
      const o = {}; $('#revPanel').querySelectorAll('[data-rv]').forEach(i => { const v = i.value.trim().toUpperCase().replace(/^REV\s*/, ''); if (v !== (DB.meta.rev[i.dataset.rv] || '')) o[i.dataset.rv] = v; });
      setRevs(o); closeRevPanel(); toast('Đã lưu REV tài liệu'); cache.A = cache.B = null; route();
    }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#revPanel').hidden) closeRevPanel(); });
  // photo of a display -> messages (read on the device, see ocr.js)
  $('#qrBtn').onclick = openQr;
  $('#camBtn').onclick = async () => {
    try {
      const m = await import('./ocr.js');
      m.openOcr({ label: DB.meta.label || 'B787', kind: EVNL(), alts: AB ? alts : null,
        entries: DB.eicas.filter(o => !hiddenNA(o)), row: o => row('eicas', o, href('eicas', o)) });
    } catch (e) { toast('Không mở được chức năng đọc ảnh. Kiểm tra mạng rồi thử lại.'); }
  };
  const q = $('#q');
  q.addEventListener('input', () => {
    S.q = q.value;
    if (!S.q.trim()) { location.hash = `#/${S.lastTab}${S.last[S.lastTab] ? '/' + enc(S.last[S.lastTab]) : ''}`; return; }
    const h = `#/search/${S.mode === 'search' ? S.filter : 'all'}?q=${enc(S.q)}`;
    if (S.mode === 'search') { history.replaceState(null, '', h); route(); } else location.hash = h;
  });
  q.addEventListener('keydown', e => { if (e.key === 'Escape') { q.value = ''; q.dispatchEvent(new Event('input')); } });
  window.addEventListener('hashchange', route);
  trackScroll(A()); trackScroll(B());
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  route();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(reg => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing, first = !navigator.serviceWorker.controller;
        nw && nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && !first)
            toast('Có bản cập nhật dữ liệu. <a href="#" style="color:#9cf" onclick="location.reload();return false">Tải lại</a>', 0);
          else if (nw.state === 'activated' && first)
            { toast('✓ Đã lưu app vào máy, dùng được khi không có mạng. File MEL gốc đang tải ngầm (xem ⓘ).', 7000); checkPdf(); }
        });
      });
    }).catch(() => { });
  }
}
main().catch(e => { C().innerHTML = `<div class="card">Lỗi tải dữ liệu: ${esc(e.message)}</div>`; setDepth(2); });
