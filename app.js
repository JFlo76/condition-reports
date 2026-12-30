'use strict';
{
// ---------- The AppFolio template. Names must match AppFolio exactly. ----------
const BED = ['Doors', 'Smoke/CO Detectors', 'Lights', 'Windows', 'Walls', 'Floors', 'Outlets', 'Closets', 'Heater'];
const BATH = ['Doors', 'Lights', 'Fan', 'Windows', 'Walls', 'Floors', 'Vanity/Mirror', 'Sink', 'Drawers', 'Toilet', 'Shower/Tub', 'Outlets', 'Heater'];
const HALL = ['Smoke/CO detector', 'Lights', 'Windows', 'Walls', 'Floors', 'Outlets', 'Closet'];
const ROOMS = [ // [room, items]
  ['Door Codes/Lockbox', ['Doorcode/Lockbox']],
  ['Entryway', ['Front Door', 'Doorbell', 'Lights', 'Walls', 'Floors', 'Outlets', 'Closet']],
  ['Living Room', ['Doors', 'Smoke/CO Detector', 'Lights', 'Windows', 'Walls', 'Floors', 'Outlets', 'Heater', 'Fireplace']],
  ['Kitchen', ['Doors', 'Lights', 'Windows', 'Walls', 'Floors', 'Refrigerator', 'Sink', 'Garbage disposal', 'Oven/Stove', 'Dishwasher', 'Microwave', 'Fan', 'Cabinets', 'Countertops', 'Outlets', 'Heater']],
  ['Dining Room', ['Doors', 'Smoke/CO Detectors', 'Lights', 'Windows', 'Walls', 'Floors', 'Outlets']],
  ['Hallway 1', HALL],
  ...[1, 2, 3, 4, 5].map(n => ['Bedroom ' + n, BED]),
  ['Stairs', ['1-2', '2-3', '3-4']],
  ['Hallway 2', HALL],
  ...[1, 2, 3, 4].map(n => ['Bathroom ' + n, BATH]),
  ['Exterior', ['Front Yard', 'Front Door', 'Back Door', 'Back Yard', 'Lights', 'Patio/Porch/Deck', 'Outlets']],
  ['Cleaning', ['Kitchen', 'Living Room', 'Bathrooms', 'Bedrooms']],
  ['Items', ['Personal Items Left Behind']],
  ['Compliance', ['Smoke Detector/CO Detector: 1 per floor', 'Electric Panel', 'Heater/AC/Thermostat', 'Water Heater']]
];
const CATS = ['Cosmetic', 'Compliance', 'Code'];
const VERSION = 13; // Shown on the first screen. Keep it the same as the number in sw.js.
const MAX_SIDE = 1600, QUALITY = 0.75; // Photo shrinking.

// ---------- Small helpers ----------
const $ = s => document.querySelector(s), esc = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const I = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ic = { up: I('<path d="M12 20V5M5 12l7-7 7 7"/>'), back: I('<path d="M15 5l-7 7 7 7"/>'), cam: I('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'), ok: I('<path d="M5 12l5 5 9-10"/>'), flag: I('<path d="M6 21V4h12l-3 4 3 4H6"/>') };
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const mb = b => b < 1e5 ? 'under 0.1 MB' : (b / 1e6).toFixed(1) + ' MB';
const day = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// ---------- Storage: everything stays in this browser on this phone ----------
let db, R = null, all = [], url = {}, stream = null, msg = '', warned = '', undo = null, file = null, broken = '', building = false, listY = 0, stuck = false, sharing = false, oneByOne = false, saveUrl = '';
const ask = q => new Promise((y, n) => { q.onsuccess = () => y(q.result); q.onerror = () => n(q.error); });
const finish = t => new Promise((y, n) => { t.oncomplete = y; t.onerror = t.onabort = () => n(t.error); });
const openDb = () => { const q = indexedDB.open('conditions', 1); q.onupgradeneeded = () => { q.result.createObjectStore('reports', { keyPath: 'id' }); q.result.createObjectStore('photos').createIndex('r', 'r'); }; return ask(q); };
function save(photo) { // A photo and the report that points to it are saved together, or not at all.
  const t = db.transaction(['reports', 'photos'], 'readwrite');
  t.objectStore('reports').put(R);
  if (photo) t.objectStore('photos').put({ r: R.id, b: photo.b }, photo.p);
  return finish(t).then(() => { broken = ''; }, e => { broken = 'This phone could not save your last change. Free up space before you continue.'; if (!$('#broken')) $('main')?.insertAdjacentHTML('afterbegin', warn()); throw e; });
}
const keep = () => { save().catch(() => {}); };
const changed = () => { R.changed = Date.now(); file = null; keep(); };
const size = r => Object.values(r.ph).reduce((a, b) => a + b, 0);
async function openReport(id) {
  R = await ask(db.transaction('reports').objectStore('reports').get(id));
  Object.values(url).forEach(u => URL.revokeObjectURL(u)); url = {}; file = null; undo = null; msg = '';
  if (!R) return;
  if (R.n) { // Made before version 6, when setup asked how many rooms there were.
    const n = R.n, out = { 'Dining Room': n.dining < 1, 'Hallway 1': n.halls < 1, 'Hallway 2': n.halls < 2, Stairs: n.stairs < 1 };
    for (let k = 1; k <= 5; k++) { out['Bedroom ' + k] = n.beds < k; if (k < 5) out['Bathroom ' + k] = n.baths < k; }
    for (const r in out) if (out[r]) R.skip[r] = true;
    if (n.stairs) ['1-2', '2-3', '3-4'].slice(n.stairs).forEach(i => { edit(key('Stairs', i)).s = 'na'; });
    delete R.n;
  }
  const used = new Set(Object.values(R.items).flatMap(i => i.p)), t = db.transaction('photos', 'readwrite'), s = t.objectStore('photos');
  for (const p of Object.keys(R.ph)) {
    if (!used.has(p)) { s.delete(p); delete R.ph[p]; continue; } // Removed earlier, past undo.
    const x = await ask(s.get(p)); if (x) url[p] = URL.createObjectURL(new Blob([x.b], { type: 'image/jpeg' }));
  }
  localStorage.setItem('open', id); keep();
}

// ---------- Report logic ----------
const added = n => !ROOMS.some(r => r[0] === n); // A room added to this report only.
const rooms = () => [...ROOMS, ...(R?.rooms || []).filter(added).map(n => [n, []])];
const room = n => rooms().find(r => r[0] === n), key = (r, i) => r + '|' + i;
const extras = n => (R?.extra?.[n] || []).filter(i => !room(n)[1].includes(i)); // Items added to this report only.
const itemsOf = r => [...r[1], ...extras(r[0])];
const live = () => rooms().filter(r => !R.skip[r[0]]);
const get = k => R.items[k] || { s: '', t: '', p: [] }, edit = k => R.items[k] || (R.items[k] = { s: '', t: '', p: [] });
const done = r => itemsOf(r).filter(i => get(key(r[0], i)).s).length;
const cur = () => R?.view.s === 'item' ? key(R.view.r, R.view.i) : null;
const unfinished = t => t.split('\n').some(l => new RegExp('^(' + CATS.join('|') + '):\\s*$').test(l));
const flat = () => live().flatMap(r => itemsOf(r).map(i => ({ r: r[0], i, o: get(key(r[0], i)) })));
function nextRoom(n) { const L = live(), at = rooms().map(r => r[0]), k = at.indexOf(n); return L.filter(r => at.indexOf(r[0]) > k).concat(L).find(r => r[0] !== n && done(r) < itemsOf(r).length)?.[0]; }

// ---------- Screens ----------
const say = t => { msg = t; const m = $('#msg'); if (m) m.textContent = t; };
const warn = () => broken ? `<p id="broken" class="warn" role="alert">${esc(broken)}</p>` : '';
const head = (t, sub, back, right = '') => `<header>${back ? `<button data-a="${back}" aria-label="Back" style="width:46px;padding:0">${ic.back}</button>` : ''}<div><h1>${esc(t)}</h1><small>${esc(sub)}</small></div>${right}</header>`;
const rev = '<button data-a="review">Review</button>';
const up = `<button data-a="rooms" aria-label="All rooms" style="width:46px;padding:0">${ic.up}</button>`;
const V = {
  home() {
    const old = all.filter(r => r.shared && r.changed <= r.shared); // Shared, with nothing changed since.
    return head('Condition reports', all.length ? plural(all.length, 'report') + ' on this phone, ' + mb(all.reduce((a, r) => a + size(r), 0)) : 'Nothing on this phone yet') + `<main>${warn()}${old.length ? `<p id="tidy"><b>${plural(old.length, 'shared report')} still on this phone, using ${mb(old.reduce((a, r) => a + size(r), 0))}.</b> Check that they are in Google Drive or on your laptop, then delete what you no longer need here.</p>` : ''}
    ${all.map(r => `<div class="card"><b>${esc(r.name || 'Inspection ' + r.insp)}</b><p class="mut">Inspection ${esc(r.insp)}, ${plural(Object.keys(r.ph).length, 'photo')}, ${mb(size(r))}<br>${r.shared ? (r.changed > r.shared ? 'Changed since you last shared it' : 'Shared ' + esc(day(r.shared))) : 'Not shared yet'}</p>
    <div class="row"><button data-a="open" data-id="${r.id}">Open</button><button data-a="askDelete" data-id="${r.id}">Delete</button></div></div>`).join('') || '<p>Start a report before you walk the home. It saves on this phone as you go, even without a signal.</p>'}
    <p class="mut" style="margin-top:20px">Version ${VERSION}</p></main><footer><button class="y w" data-a="create">New report</button></footer>`;
  },
  setup() {
    return head(R.started ? 'Report details' : 'New report', 'Saved on this phone', R.started ? 'begin' : 'home') + `<main>${warn()}
    <label for="insp">AppFolio inspection number or link</label><input type="text" id="insp" autocomplete="off" autocapitalize="off" value="${esc(R.insp)}" placeholder="477" aria-describedby="err">
    <label for="name">Name (optional)</label><input type="text" id="name" autocomplete="off" value="${esc(R.name)}" placeholder="Address or nickname">
    <label for="type">Report type</label><select id="type" style="margin:6px 0 14px"><option value="pre">Pre-Listing Condition Report</option><option value="other" ${R.type === 'other' ? 'selected' : ''}>Move-In Condition Report</option></select>
    <p style="margin-top:16px">The report starts with every room and item on the form. To remove a room this home does not have, open it and tap <b>Not in the home</b>.</p></main>
    <footer><p id="err" role="alert" style="margin:0 0 6px"></p><button class="y w" data-a="begin">${R.started ? 'Continue walkthrough' : 'Start walkthrough'}</button></footer>`;
  },
  rooms() {
    const row = r => {
      const n = itemsOf(r).length, d = done(r), f = itemsOf(r).filter(i => get(key(r[0], i)).s === 'flag').length, x = R.skip[r[0]];
      return `<button class="room" data-a="grid" data-r="${esc(r[0])}"><span style="flex:1">${esc(r[0])}<span class="bar" style="display:block"><i style="width:${x || !n ? 0 : d / n * 100}%"></i></span></span><small style="width:108px;text-align:right">${x ? 'Not in home' : !n ? 'No items yet' : d + ' of ' + n + (f ? ', ' + f + ' flagged' : '')}</small></button>`;
    };
    const full = r => itemsOf(r).length && done(r) === itemsOf(r).length, todo = live().filter(r => !full(r)), fin = live().filter(full), gone = ROOMS.filter(r => R.skip[r[0]]);
    const sec = (h, l) => l.length ? `<h2>${h} (${l.length})</h2>` + l.map(row).join('') : '';
    return head(R.name || 'Inspection ' + R.insp, plural(live().reduce((a, r) => a + itemsOf(r).length - done(r), 0), 'item') + ' left', 'home', rev).replace('<header>', '<header class="one">') + `<main style="padding-top:4px">${warn()}<button class="room" data-a="editInsp"><span class="cut" style="flex:1">Inspection ${esc(R.insp)}</span><small>Change</small></button>${todo.map(row).join('') || '<p style="margin-top:14px"><b>Every room is done.</b> Tap Review to check the report.</p>'}${sec('Completed', fin)}${sec('Not in the home', gone)}<button class="w" style="margin-top:16px" data-a="newRoom">Add room</button><button class="w" style="margin-top:10px" data-a="setup">Report details</button></main>`;
  },
  grid() {
    const r = room(R.view.r), x = R.skip[r[0]], n = itemsOf(r).length, d = done(r), nx = nextRoom(r[0]), own = added(r[0]), used = itemsOf(r).some(i => { const o = get(key(r[0], i)); return o.s || o.t || o.p.length; });
    return head(r[0], x ? 'Not in this home' : !n ? 'No items yet' : d + ' of ' + n + ' done', 'rooms', up) + `<main>${warn()}<p id="msg" aria-live="polite">${esc(msg)}</p>${x ? '<p>This room is skipped.</p>' : `${n ? '' : '<p>Add each thing you want to check in this room.</p>'}${used || own ? '' : '<button class="w" style="margin-bottom:14px" data-a="skip">Not in the home</button>'}<div class="grid">${itemsOf(r).map(i => {
      const o = get(key(r[0], i)), p = o.p.find(q => url[q]);
      return `<button class="tile ${o.s ? 'is' + o.s : ''}" data-a="item" data-r="${esc(r[0])}" data-i="${esc(i)}">${p ? `<img src="${url[p]}" alt="">` : ''}<span>${esc(i).replace(/\//g, '/<wbr>')}<em>${({ ok: 'OK', flag: 'Flagged', na: 'Not in home' })[o.s] || 'To do'}${o.p.length ? ', ' + plural(o.p.length, 'photo') : ''}${o.t.trim() ? ', note' : ''}</em></span></button>`;
    }).join('')}</div><button class="w" style="margin-top:16px" data-a="newItem">Add item</button>`}${own ? '<button class="w" style="margin-top:10px" data-a="askDropRoom">Remove this room</button>' : x || used ? `<button class="w" style="margin-top:16px" data-a="skip">${x ? 'Add this room back' : 'Not in the home'}</button>` : ''}</main>
    <footer>${!x && d < n ? `<button class="y w" data-a="start">${ic.cam}${d ? 'Continue room' : 'Start room'}</button>` : nx ? `<button class="y w" data-a="grid" data-r="${esc(nx)}">Next: ${esc(nx)}</button>` : '<button class="y w" data-a="review">Review report</button>'}</footer>`;
  },
  item() {
    const { r, i } = R.view, L = itemsOf(room(r)), k = L.indexOf(i), o = get(key(r, i)), last = o.p.filter(p => url[p]).pop();
    return head(i, r + ', ' + (k + 1) + ' of ' + L.length, 'togrid', up) + `<div class="view${stream ? ' on' : ''}" id="view">${!stream && last ? `<img src="${url[last]}" alt="Latest photo of ${esc(i)}">` : !stream ? `<span>${ic.cam}<br>No photos of ${esc(i)} yet</span>` : ''}</div>
    <main><div class="shoot">${stream ? `<button class="y snap" data-a="snap">${ic.cam}Take photo</button><button data-a="unlive">Close camera</button>` : `<label class="btn y">${ic.cam}Take photo<input id="file" type="file" accept="image/*" capture="environment"><span></span></label>${canLive ? '<button data-a="live">Live camera</button>' : ''}`}</div>
    ${o.p.length ? `<div class="th">${o.p.map((p, n) => `<div><img src="${url[p] || ''}" alt="Photo ${n + 1}"><button data-a="del" data-p="${p}" aria-label="Remove photo ${n + 1}">×</button></div>`).join('')}${L.length > 1 ? '<button class="more" data-a="also">Use for more items</button>' : ''}</div>` : ''}
    ${R.type === 'pre' ? `<div class="cat" role="group" aria-label="Start a note with">${CATS.map(c => `<button data-a="cat" data-c="${c}">${c}</button>`).join('')}</div>` : ''}
    <label for="note" class="mut">Note for ${esc(i)}</label><div class="note"><textarea id="note" rows="3" placeholder="Type, or tap the microphone on your keyboard"></textarea></div>
    <div class="row" style="margin-top:10px"><button data-a="prev" ${k ? '' : 'hidden'}>Previous</button><button data-a="na">Not in home</button><button data-a="next">Skip for now</button></div>${extras(r).includes(i) ? '<button class="w" style="margin-top:10px" data-a="askDrop">Remove this item</button>' : ''}</main>
    <footer>${warn()}<p id="msg" aria-live="polite">${esc(msg)}</p>${undo ? '<button class="w" data-a="undo" style="margin-bottom:8px">Undo remove photo</button>' : ''}<div class="row"><button class="fl" data-a="flag">${ic.flag}Flag</button><button class="ok" data-a="ok">${ic.ok}OK</button></div></footer>`;
  },
  review() {
    const A = flat(), miss = A.filter(a => !a.o.s), fl = A.filter(a => a.o.s === 'flag'), np = A.filter(a => /ok|flag/.test(a.o.s) && !a.o.p.length);
    const li = (a, t) => `<button class="li" data-a="item" data-r="${esc(a.r)}" data-i="${esc(a.i)}">${esc(a.r)}: ${esc(a.i)}${t ? `<small>${esc(t)}</small>` : ''}</button>`;
    const sec = (h, l, t) => l.length ? `<h2>${h} (${l.length})</h2>` + l.map(a => li(a, t(a))).join('') : '';
    const cats = R.type === 'pre' ? CATS.map(c => sec(c, A.flatMap(a => a.o.t.split('\n').filter(x => x.startsWith(c + ':')).map(x => ({ ...a, x }))), a => a.x.slice(c.length + 1).trim())).join('') : '';
    return head('Review report', 'Inspection ' + R.insp, 'rooms') + `<main>${warn()}<div class="nums"><div><b>${A.length - miss.length}</b>done</div><div><b>${fl.length}</b>flagged</div><div><b>${miss.length}</b>left</div></div>
    ${sec('Flagged for follow-up', fl, a => a.o.t)}${cats}${sec('Done without a photo', np, () => '')}${sec('Still to do', miss, () => '')}</main><footer><button class="y w" data-a="send">Share report</button></footer>`;
  },
  send() {
    const A = flat(), miss = A.filter(a => !a.o.s).length, bad = A.filter(a => unfinished(a.o.t)), out = A.filter(a => a.o.s === 'ok' || a.o.s === 'flag'), own = out.filter(a => extras(a.r).includes(a.i)), gone = sent(), many = file?.length > 1, nxt = file ? file.findIndex((f, k) => !gone.includes(k)) : -1, together = many && !gone.length && !oneByOne, unsure = R.saving === R.changed && !(R.shared >= R.changed);
    return head('Share report', 'Inspection ' + R.insp, 'review') + `<main>${warn()}
    <p>${plural(out.length, 'item')} and ${plural(out.reduce((n, a) => n + a.o.p.length, 0), 'photo')} will be shared.</p>
    ${miss ? `<p class="warn">${plural(miss, 'item')} still to do. They will be left blank in AppFolio, without their notes or photos.</p>` : ''}
    ${own.length ? `<h2>Items you added</h2><p>${own.map(a => `<b>${esc(a.r)}: ${esc(a.i)}</b>${added(a.r) ? ' (new room)' : ''}`).join('<br>')}</p><p>Before you use the extension, add these to the inspection in AppFolio, with the rooms and items spelled exactly the same. It skips any it cannot find.</p>` : ''}
    ${bad.length ? `<p class="warn">Finish the note on ${esc(bad[0].r)}: ${esc(bad[0].i)} first. It has a category with nothing after it.</p><button class="w" data-a="item" data-r="${esc(bad[0].r)}" data-i="${esc(bad[0].i)}">Open that item</button>` : file ? many ? `<p>The report is in <b>${file.length} files</b>, because iPhones cannot share one this big. ${together ? 'Try sharing them all together first.' : 'Share them one at a time.'} In the share menu, choose Drive, then ${together ? 'a folder' : 'the same folder each time'}.</p><h2>Or save one file</h2><p>This skips the share menu. If the phone asks where to save it, choose iCloud Drive to get it on your Mac.</p><button class="w" data-a="saveOne">Save as one file, ${mb(file.whole.size)}</button><h2>Or share one at a time</h2>${file.map((f, k) => `<button class="li" data-a="share" data-n="${k}">${gone.includes(k) ? '✓ ' : ''}File ${k + 1} of ${file.length}, ${mb(f.size)}${gone.includes(k) ? ', shared' : ''}<small>${esc(f.rooms[0])}${f.rooms.length > 1 ? ' to ' + esc(f.rooms.at(-1)) : ''}</small></button>`).join('')}` : `<p>The file is ready (${mb(file[0].size)}). In the share menu, choose Drive, then a folder.</p>` : '<p>First, get the photos and notes ready to share.</p>'}
    ${unsure ? `<h2>Did the one file save?</h2><p>Open the Files app and look in Downloads or iCloud Drive for <b>condition-report-${esc(R.insp)}</b>.${file?.whole ? ` It should be about ${mb(file.whole.size)}.` : ''} Then check that it reached your laptop.</p><button class="w" data-a="savedOne">Yes, it is on my laptop</button>` : ''}
    <progress id="bar" max="1" value="0" ${building ? '' : 'hidden'}></progress>
    ${R.shared ? `<h2>After it is off this phone</h2><p>Check that the whole report is in Google Drive or on your laptop${many ? `: all ${file.length} files, or the one big file` : ''}. Then you can delete this report to free ${mb(size(R))}.</p><button class="w" data-a="askDelete" data-id="${R.id}">Delete from this phone</button>` : ''}</main>
    <footer><p id="msg" aria-live="polite">${esc(msg)}</p>${stuck && file && cap > 5e6 ? '<button class="w" style="margin-bottom:8px" data-a="smaller">Make smaller files</button>' : ''}${bad.length ? '' : file ? nxt < 0 ? '' : together ? `<button class="y w" data-a="shareAll">Share all ${file.length} files together</button>` : `<button class="y w" data-a="share" data-n="${nxt}">${many ? `Share file ${nxt + 1} of ${file.length}` : 'Share to Drive or AirDrop'}</button>` : building ? '' : '<button class="y w" data-a="build">Prepare to share</button>'}</footer>`;
  }
};
let canLive = !!navigator.mediaDevices?.getUserMedia;
const vid = document.createElement('video'); vid.playsInline = true; vid.muted = true; vid.setAttribute('playsinline', '');
function render() {
  const s = R ? R.view.s : 'home';
  $('#app').dataset.view = s; delete $('#app').dataset.typing; $('#app').innerHTML = V[s]();
  if (s === 'item') { $('#note').value = get(cur()).t; if (stream) { vid.srcObject = stream; $('#view').append(vid); vid.play().catch(() => {}); } }
}
const closeCam = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; };
function go(v) { if (v.s !== 'item') closeCam(); R.view = v; warned = ''; keep(); render(); scrollTo(0, 0); }
async function home() { closeCam(); R = null; localStorage.removeItem('open'); all = (await ask(db.transaction('reports').objectStore('reports').getAll())).sort((a, b) => b.made - a.made); render(); scrollTo(0, 0); }

// ---------- Item actions ----------
function forward(any) {
  const { r, i } = R.view, L = itemsOf(room(r)), k = L.indexOf(i), rest = [...L.slice(k + 1), ...(any ? [] : L.slice(0, k))].find(x => any || !get(key(r, x)).s);
  undo = null; go(rest ? { s: 'item', r, i: rest } : { s: 'grid', r });
}
function mark(s) {
  const o = edit(cur());
  if (s !== 'na') {
    if (unfinished(o.t)) { say('Finish the note after the category, or delete it.'); $('#note').focus(); return; }
    if (s === 'flag' && !o.t.trim()) { say('Add a note saying what needs follow-up.'); $('#note').focus(); return; }
    if (!o.p.length && warned !== s) { warned = s; say('No photo yet. Tap ' + (s === 'ok' ? 'OK' : 'Flag') + ' again to continue without one.'); return; }
  }
  o.s = s; msg = R.view.i + ({ ok: ' marked OK.', flag: ' flagged.', na: ' marked not in home.' })[s]; changed(); forward(false);
}
// Browsers may put toBlob off until they are idle, so after a second make the JPEG directly.
const toJpeg = c => new Promise(y => {
  const late = setTimeout(() => { const t = atob(c.toDataURL('image/jpeg', QUALITY).split(',')[1]); y(new Blob([Uint8Array.from(t, x => x.charCodeAt(0))], { type: 'image/jpeg' })); }, 1000);
  c.toBlob(b => { clearTimeout(late); y(b); }, 'image/jpeg', QUALITY);
});
async function addPhoto(src, w, h, k) {
  const rep = R, f = Math.min(1, MAX_SIDE / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.round(w * f); c.height = Math.round(h * f); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  const blob = await toJpeg(c); c.width = c.height = 0;
  if (!blob) throw new Error('empty photo');
  const b = await blob.arrayBuffer(), p = 'p' + Date.now() + Math.random().toString(36).slice(2, 7);
  if (R !== rep) return;
  edit(k).p.push(p); R.ph[p] = b.byteLength; R.changed = Date.now(); file = null;
  try { await save({ p, b }); } catch (e) { const o = edit(k); o.p = o.p.filter(x => x !== p); delete R.ph[p]; throw e; }
  url[p] = URL.createObjectURL(blob); undo = null; msg = 'Photo saved.'; if (R === rep) render();
}

// ---------- Report files, in the format the Chrome extension reads ----------
// iPhones refuse to share one very large file, so a big report becomes several, each complete in itself.
let cap = Number(localStorage.getItem('cap')) || 20e6;
const sent = () => R.sent?.at === R.changed && R.sent.cap === cap ? R.sent.done : []; // Which files went out, if nothing changed since.
const b64 = b => new Promise((y, n) => { const f = new FileReader(); f.onload = () => y(f.result.slice(f.result.indexOf(',') + 1)); f.onerror = () => n(f.error); f.readAsDataURL(new Blob([b])); });
async function build() { // The report's name or address is left out on purpose: AppFolio already has it.
  const rows = [], parts = [], top = JSON.stringify({ format: 'condition-report', version: 1, inspection: R.insp, made: new Date().toISOString() }).slice(0, -1) + ',"items":[', here = new Set(live().map(r => r[0]));
  for (const r of rooms()) for (const i of itemsOf(r)) {
    const o = here.has(r[0]) ? get(key(r[0], i)) : { s: 'na', t: '', p: [] };
    rows.push({ r: r[0], i, o: o.s === 'ok' || o.s === 'flag' ? o : { s: o.s, t: '', p: [] } });
  }
  const total = rows.reduce((a, x) => a + x.o.p.length, 0); let n = 0;
  for (const x of rows) { // An item is never divided between files.
    const out = [JSON.stringify({ room: x.r, item: x.i, status: x.o.s, note: x.o.t.trim() }).slice(0, -1) + ',"photos":['];
    for (const [j, p] of x.o.p.entries()) {
      const rec = await ask(db.transaction('photos').objectStore('photos').get(p));
      if (!rec) throw new Error(`A photo of ${x.r}: ${x.i} is missing from this phone. Open that item, remove the blank photo and take it again.`);
      out.push(new Blob([(j ? ',' : '') + JSON.stringify({ name: `${x.r}-${x.i}-${j + 1}.jpg`.replace(/[\/\\:]/g, '-') }).slice(0, -1) + ',"data":"', await b64(rec.b), '"}']));
      const bar = $('#bar'); if (bar) bar.value = ++n / total;
    }
    out.push(']}');
    const one = new Blob(out); let to = parts.at(-1);
    if (!to || to.size + one.size > cap) parts.push(to = { size: 0, bits: [], rooms: new Set() });
    if (to.bits.length) to.bits.push(',');
    to.bits.push(one); to.size += one.size; to.rooms.add(x.r);
  }
  const d = new Date(), z = v => String(v).padStart(2, '0'), N = parts.length;
  const name = `condition-report-${R.insp}-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  const files = parts.map((p, k) => Object.assign(new File([top, ...p.bits, ']}'], `${name}${N > 1 ? `-part-${z(k + 1)}-of-${z(N)}` : ''}.json`, { type: 'application/json' }), { rooms: [...p.rooms] }));
  // The same report undivided, to save without the share menu. A plain data type makes the phone save it, not open it.
  files.whole = new File([top, ...parts.flatMap((p, k) => k ? [',', ...p.bits] : p.bits), ']}'], name + '.json', { type: 'application/octet-stream' });
  return files;
}
function shared(...ks) { // The report counts as shared only when every file has gone.
  const done = [...new Set([...sent(), ...ks])], all = done.length === file.length;
  R.sent = { at: R.changed, cap, done }; if (all) R.shared = Date.now();
  keep(); msg = all ? 'Shared. Check Google Drive before deleting anything here.' : `File ${ks[0] + 1} shared. ${plural(file.length - done.length, 'file')} left.`; render();
}

// ---------- Buttons ----------
const dialog = h => { $('#dlg').innerHTML = h; $('#dlg').showModal(); };
const askName = (title, act) => {
  dialog(`<h1 id="dh">${esc(title)}</h1><label for="iname" style="display:block;border:0;min-height:0;margin-top:12px">Name, exactly as it is in AppFolio</label><input type="text" id="iname" data-act="${act}" maxlength="60" autocomplete="off" autocapitalize="words" enterkeyhint="done" aria-describedby="ierr"><p id="ierr" role="alert"></p><div class="row" style="margin-top:14px"><button data-a="close">Cancel</button><button class="y" data-a="${act}">Add</button></div>`);
  $('#iname').focus();
};
function newName(have, eg) { // The typed name, or nothing if it is blank or taken.
  const v = $('#iname').value.trim().replace(/\s+/g, ' '), twin = have.find(x => x.toLowerCase() === v.toLowerCase());
  if (v && !twin) return v;
  $('#ierr').textContent = twin ? twin + ' is already in the list.' : `Enter a name, such as ${eg}.`; $('#iname').focus();
}
const A = {
  home,
  open: async d => { await openReport(d.id); render(); scrollTo(0, 0); },
  create() { Object.values(url).forEach(u => URL.revokeObjectURL(u)); url = {}; file = null; msg = ''; R = { id: 'r' + Date.now(), insp: '', name: '', type: 'pre', skip: {}, items: {}, ph: {}, view: { s: 'setup' }, made: Date.now(), changed: Date.now(), shared: 0, started: false }; render(); scrollTo(0, 0); },
  async begin() {
    const v = $('#insp').value.trim(), m = v.match(/^\d+$/) || v.match(/\/inspections\/(\d+)/), no = m && (m[1] || m[0]);
    if (!no) { $('#err').textContent = 'Enter the inspection number, such as 477, or paste its AppFolio link.'; $('#insp').focus(); return; }
    const twin = (await ask(db.transaction('reports').objectStore('reports').getAll())).find(r => r.insp === no && r.id !== R.id);
    if (twin) { $('#err').textContent = `This phone already has a report for inspection ${no}. Open that one, or delete it first.`; return; }
    R.insp = no; R.name = $('#name').value.trim(); R.started = true; localStorage.setItem('open', R.id); changed(); go({ s: 'rooms' });
    navigator.storage?.persist?.().catch(() => {});
  },
  setup: () => go({ s: 'setup' }), editInsp: () => { go({ s: 'setup' }); $('#insp').focus(); $('#insp').select(); }, rooms: () => { const y = /grid|item/.test(R.view.s) ? listY : 0; msg = ''; undo = null; go({ s: 'rooms' }); scrollTo(0, y); }, // Back to the same place in the list.
  review: () => go({ s: 'review' }), send: () => { msg = ''; stuck = oneByOne = false; go({ s: 'send' }); },
  grid: d => { if (R.view.s === 'rooms') listY = scrollY; msg = ''; go({ s: 'grid', r: d.r }); }, togrid: () => { msg = ''; undo = null; go({ s: 'grid', r: R.view.r }); },
  item: d => { msg = ''; undo = null; go({ s: 'item', r: d.r, i: d.i }); },
  start: () => { const r = room(R.view.r); msg = ''; go({ s: 'item', r: r[0], i: itemsOf(r).find(i => !get(key(r[0], i)).s) }); },
  skip: () => { const r = R.view.r; R.skip[r] = !R.skip[r]; msg = ''; changed(); if (!R.skip[r]) return render(); A.rooms(); },
  ok: () => mark('ok'), flag: () => mark('flag'), na: () => mark('na'),
  next: () => { msg = ''; forward(true); },
  prev: () => { const { r, i } = R.view, L = itemsOf(room(r)); msg = ''; undo = null; go({ s: 'item', r, i: L[L.indexOf(i) - 1] }); },
  async live() {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
      if (!cur()) { s.getTracks().forEach(t => t.stop()); return; }
      closeCam(); stream = s; s.getVideoTracks()[0].onended = () => { if (stream === s) { stream = null; if (cur()) render(); } }; msg = '';
    } catch (e) { if (e.name !== 'NotAllowedError') canLive = false; msg = e.name === 'NotAllowedError' ? 'Camera access is off for this app. Take photo still works.' : 'Live camera is not available. Take photo still works.'; }
    if (cur()) render();
  },
  unlive: () => { closeCam(); render(); },
  snap() { if (vid.videoWidth) addPhoto(vid, vid.videoWidth, vid.videoHeight, cur()).catch(() => say('That photo did not save. Try again.')); },
  del: d => { const o = edit(cur()), n = o.p.indexOf(d.p); o.p.splice(n, 1); undo = { k: cur(), p: d.p, n }; msg = 'Photo removed.'; changed(); render(); },
  undo: () => { edit(undo.k).p.splice(undo.n, 0, undo.p); undo = null; msg = 'Photo restored.'; changed(); render(); },
  cat(d) {
    const o = edit(cur()), L = o.t.trimEnd() ? o.t.trimEnd().split('\n') : []; if (L.length && unfinished(L[L.length - 1])) L.pop(); L.push(d.c + ': '); o.t = L.join('\n'); changed();
    const n = $('#note'); n.value = o.t; n.focus(); n.setSelectionRange(o.t.length, o.t.length); say('');
  },
  also() {
    const { r, i } = R.view, p = get(cur()).p.at(-1);
    dialog(`<h1 id="dh">Use the latest photo for</h1>${itemsOf(room(r)).filter(x => x !== i).map((x, n) => `<label><input type="checkbox" id="s${n}" value="${esc(x)}" ${get(key(r, x)).p.includes(p) ? 'checked' : ''}>${esc(x)}</label>`).join('')}<div class="row" style="margin-top:14px"><button data-a="close">Cancel</button><button class="y" data-a="applyAlso" data-p="${p}">Save</button></div>`);
  },
  applyAlso: d => { let c = 0; document.querySelectorAll('#dlg input').forEach(e => { const o = edit(key(R.view.r, e.value)), n = o.p.indexOf(d.p); if (e.checked) { c++; if (n < 0) o.p.push(d.p); } else if (n >= 0) o.p.splice(n, 1); }); $('#dlg').close(); msg = 'Photo shared with ' + plural(c, 'other item') + '.'; changed(); render(); },
  newItem: () => askName('Add an item to ' + R.view.r, 'addItem'), newRoom: () => askName('Add a room', 'addRoom'),
  addItem() {
    const r = R.view.r, i = newName(itemsOf(room(r)), 'Fireplace'); if (!i) return;
    R.extra = R.extra || {}; (R.extra[r] = R.extra[r] || []).push(i);
    $('#dlg').close(); msg = i + ' added.'; changed(); go({ s: 'item', r, i });
  },
  addRoom() {
    const r = newName(rooms().map(x => x[0]), 'Laundry Room'); if (!r) return;
    (R.rooms = R.rooms || []).push(r); listY = scrollY;
    $('#dlg').close(); msg = r + ' added.'; changed(); go({ s: 'grid', r });
  },
  askDrop() {
    const n = get(cur()).p.length;
    dialog(`<h1 id="dh">Remove ${esc(R.view.i)}?</h1><p style="margin-top:10px">This removes the item${n ? `, its note and ${plural(n, 'photo')}` : ' and its note'} from this report. It cannot be undone.</p><div class="row"><button data-a="close">Keep it</button><button class="fl" data-a="drop">Remove</button></div>`);
  },
  drop() {
    const { r, i } = R.view; R.extra[r] = R.extra[r].filter(x => x !== i); delete R.items[key(r, i)];
    $('#dlg').close(); undo = null; msg = i + ' removed.'; changed(); go({ s: 'grid', r });
  },
  askDropRoom() {
    const r = R.view.r, L = itemsOf(room(r)), n = new Set(L.flatMap(i => get(key(r, i)).p)).size;
    dialog(`<h1 id="dh">Remove ${esc(r)}?</h1><p style="margin-top:10px">This removes the room, ${plural(L.length, 'item')} and ${plural(n, 'photo')} from this report. It cannot be undone.</p><div class="row"><button data-a="close">Keep it</button><button class="fl" data-a="dropRoom">Remove</button></div>`);
  },
  dropRoom() {
    const r = R.view.r; itemsOf(room(r)).forEach(i => { delete R.items[key(r, i)]; });
    if (R.extra) delete R.extra[r]; R.rooms = R.rooms.filter(x => x !== r);
    $('#dlg').close(); changed(); A.rooms();
  },
  close: () => $('#dlg').close(),
  async build() {
    const rep = R; building = true; msg = 'Getting the photos ready. Keep the app open.'; render();
    try { const f = await build(); if (R === rep) { file = f; msg = ''; } } catch (e) { msg = e.message || 'The report could not be prepared. Try again.'; }
    building = false; if (R === rep && R.view.s === 'send') render();
  },
  async shareAll() { // One trip through the share menu. Whether a phone allows this much at once varies.
    const rep = R, fs = file, fail = t => { if (R !== rep) return; oneByOne = true; msg = t + ' Share the files one at a time, or save one file.'; render(); };
    if (sharing) return fail('The share menu is still busy.');
    if (!navigator.canShare?.({ files: [...fs] })) return fail('This phone will not share all the files together.');
    sharing = true;
    try { await navigator.share({ files: [...fs] }); if (R === rep && file === fs) shared(...fs.keys()); }
    catch (e) { fail(e.name === 'AbortError' ? 'Not shared.' : `Sharing them together did not work (${e.name}).`); }
    finally { sharing = false; }
  },
  saveOne() { // The app is never told whether a save worked, so the report counts as shared only when the user says so.
    const a = document.createElement('a'); URL.revokeObjectURL(saveUrl);
    a.href = saveUrl = URL.createObjectURL(file.whole); a.download = file.whole.name;
    R.saving = R.changed; keep(); msg = 'Saving started. Check the Files app before you rely on it.'; render();
    document.body.append(a); a.click(); a.remove();
  },
  savedOne() { R.shared = Date.now(); delete R.saving; URL.revokeObjectURL(saveUrl); saveUrl = ''; keep(); msg = 'Marked as shared.'; render(); },
  smaller() { cap = Math.max(5e6, cap / 2); localStorage.setItem('cap', cap); stuck = false; file = null; return A.build(); },
  async share(d) { // Sharing must start straight from a tap, so the files are prepared beforehand.
    const k = Number(d.n), rep = R, f = file[k], fail = t => { if (R !== rep) return; stuck = true; msg = t; render(); };
    if (sharing) return fail('The share menu is still busy. If you cannot see it, close the app completely and open it again.');
    if (!navigator.canShare?.({ files: [f] })) return fail('This phone will not share that file.');
    sharing = true;
    try { await navigator.share({ files: [f] }); stuck = false; if (R === rep && file?.[k] === f) shared(k); }
    catch (e) { fail(e.name === 'AbortError' ? 'Not shared. If the share menu did not open, tap Make smaller files.' : `Sharing did not work (${e.name}). Try again, or tap Make smaller files.`); }
    finally { sharing = false; }
  },
  async askDelete(d) {
    const r = await ask(db.transaction('reports').objectStore('reports').get(d.id)), safe = r.shared && r.changed <= r.shared;
    dialog(`<h1 id="dh">Delete ${esc(r.name || 'inspection ' + r.insp)}?</h1><p style="margin-top:10px">${safe ? 'You shared this report on ' + esc(day(r.shared)) + '. Make sure all of it is in Google Drive or on your laptop.' : r.shared ? '<b>You changed this report after sharing it.</b> Those changes are only on this phone.' : '<b>You have not shared this report.</b> This phone has the only copy.'}</p><p>This removes ${plural(Object.keys(r.ph).length, 'photo')} and all notes from this phone. It cannot be undone.</p><div class="row"><button data-a="close">Keep it</button><button class="fl" data-a="remove" data-id="${r.id}">Delete</button></div>`);
  },
  async remove(d) {
    const t = db.transaction(['reports', 'photos'], 'readwrite'), s = t.objectStore('photos'), q = s.index('r').getAllKeys(d.id);
    q.onsuccess = () => { q.result.forEach(k => s.delete(k)); t.objectStore('reports').delete(d.id); };
    try { await finish(t); } catch (e) { broken = 'That report could not be deleted. Try again.'; }
    $('#dlg').close(); R = null; Object.values(url).forEach(u => URL.revokeObjectURL(u)); url = {}; file = null; await home();
  }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) A[b.dataset.a](b.dataset); });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'iname') { e.preventDefault(); A[e.target.dataset.act](); } });
document.addEventListener('input', e => {
  if (e.target.id === 'note') { edit(cur()).t = e.target.value; changed(); say(''); }
  if (e.target.id === 'insp') { R.insp = e.target.value.trim(); $('#err').textContent = ''; }
  if (e.target.id === 'name') R.name = e.target.value;
});
document.addEventListener('change', async e => {
  if (e.target.id === 'type') { R.type = e.target.value; if (R.started) changed(); }
  if (e.target.id === 'file' && e.target.files[0]) {
    const k = cur(), u = URL.createObjectURL(e.target.files[0]), im = new Image(), ready = new Promise((y, n) => { im.onload = y; im.onerror = n; });
    im.src = u; say('Saving photo…');
    const slow = setTimeout(() => say('Still saving that photo. If it does not appear below, take it again.'), 6000);
    try { await ready; await addPhoto(im, im.naturalWidth, im.naturalHeight, k); } catch (x) { say('That photo did not save. Try again.'); }
    clearTimeout(slow); URL.revokeObjectURL(u);
  }
});
// While a note is being typed, it sits at the top of the screen, clear of the phone's keyboard.
function lift() {
  const n = $('#note'); if (!n || document.activeElement !== n || !matchMedia('(pointer:coarse)').matches) return;
  $('#app').dataset.typing = '';
  const main = $('main'), side = getComputedStyle(main).overflowY === 'auto', t = !side && $('.cat') || $('label[for=note]');
  const by = t.getBoundingClientRect().top - (window.visualViewport?.offsetTop || 0) - parseFloat(getComputedStyle(t).scrollMarginTop);
  if (Math.abs(by) > 2) side ? main.scrollTop += by : scrollBy(0, by);
}
document.addEventListener('focusin', e => { if (e.target.id === 'note') [0, 350, 700].forEach(ms => setTimeout(lift, ms)); }); // The keyboard takes a moment to slide in.
document.addEventListener('focusout', e => { if (e.target.id === 'note') setTimeout(() => { if (document.activeElement?.id !== 'note') delete $('#app').dataset.typing; }, 300); }); // Later, so a tap on a button still lands.
window.visualViewport?.addEventListener('resize', lift);
addEventListener('pagehide', closeCam);
// Sideways, the camera cutout is only on one side, so the other side is free to use.
const turned = () => { document.documentElement.dataset.cutout = ({ 90: 'left', '-90': 'right', 270: 'right' })[window.orientation ?? screen.orientation?.angle] || ''; };
addEventListener('orientationchange', turned); addEventListener('resize', turned); turned();
(async () => {
  try { db = await openDb(); } catch (e) { $('#app').innerHTML = head('Condition reports', '') + '<main><p class="warn">This browser cannot save reports. Turn off Private Browsing and open the app again.</p></main>'; return; }
  const id = localStorage.getItem('open'); if (id) await openReport(id);
  if (R) render(); else await home();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
}
