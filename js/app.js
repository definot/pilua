// PiLua - editor application
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const STORE_KEY = 'pilua.project.v2';

  // ------------------------------------------------------------------ state
  let P = null;               // project
  let view = 'script';
  let curSprite = 0, curScript = 0, curMap = 0, curSound = 0;
  let color = 11, tool = 'pen';
  const undo = new Map();     // sprite -> [pixel snapshots]

  function loadInitial() {
    try { const s = localStorage.getItem(STORE_KEY); if (s) return normalize(JSON.parse(s)); } catch (e) { }
    return PFSample.blankProject();
  }
  function normalize(p) {
    const d = PFSample.blankProject();
    p.palette = p.palette && p.palette.length === 16 ? p.palette : d.palette;
    p.sprites = (p.sprites || []).map(prepSprite);
    p.scripts = Array.isArray(p.scripts) ? p.scripts : d.scripts;
    // the old VPiLua blocks and the first node graphs (with value wires) can't be opened any more:
    // they stay as the Lua code they made, so nothing is lost
    for (const sc of p.scripts) {
      if (sc.blocks) delete sc.blocks;
      if (sc.graph && sc.graph.ver !== 2 && Array.isArray(sc.graph.nodes) && sc.graph.nodes.length) delete sc.graph;
    }
    p.maps = Array.isArray(p.maps) ? p.maps : [];
    p.sounds = Array.isArray(p.sounds) ? p.sounds : [];
    p.solid = Array.isArray(p.solid) ? p.solid : [];
    const hadScale = p.game && p.game.scale;
    p.game = Object.assign({}, d.game, p.game);
    p.hardware = Object.assign({}, d.hardware, p.hardware);
    p.hardware.buttons = Object.assign({}, d.hardware.buttons, p.hardware.buttons);
    if (!hadScale) {
      // older projects: switch big displays to 2x so the game fills the screen
      const s = Math.min(p.hardware.width, p.hardware.height) >= 192 ? 2 : 1;
      p.game.scale = s;
      p.game.w = Math.min(p.game.w, Math.floor(p.hardware.width / s));
      p.game.h = Math.min(p.game.h, Math.floor(p.hardware.height / s));
    }
    if (p.transparent === undefined) p.transparent = 0;
    p.name = p.name || 'Untitled';
    return p;
  }
  // A sprite is { name, w, h, fps, frames: [pixel array, ...] }. Older projects stored a single
  // `pixels` array; that becomes frame 1. In the editor, s.pixels is a (non-saved) shortcut to the
  // frame being edited (s._cur), so all the drawing tools work on the current frame.
  function prepSprite(s) {
    const d = Object.getOwnPropertyDescriptor(s, 'pixels');
    if (d && d.get) return s;
    if (!Array.isArray(s.frames) || !s.frames.length) s.frames = [Array.isArray(s.pixels) ? s.pixels : new Array(s.w * s.h).fill(0)];
    delete s.pixels;
    s.fps = Math.max(1, Math.min(60, Math.round(s.fps) || 8));
    Object.defineProperty(s, '_cur', { value: 0, writable: true, enumerable: false, configurable: true });
    Object.defineProperty(s, '_layer', { value: 0, writable: true, enumerable: false, configurable: true });
    if (Array.isArray(s.layers) && (!s.layers.length || s.layers.some(L => !Array.isArray(L.frames) || L.frames.length !== s.frames.length))) delete s.layers;
    // with layers, the tools draw on the chosen layer; s.frames is all the visible layers put together
    Object.defineProperty(s, 'pixels', {
      get() { const f = this.layers ? this.layers[Math.min(this._layer, this.layers.length - 1)].frames : this.frames; return f[Math.min(this._cur, f.length - 1)]; },
      set(v) { const f = this.layers ? this.layers[Math.min(this._layer, this.layers.length - 1)].frames : this.frames; f[Math.min(this._cur, f.length - 1)] = v; },
      enumerable: false, configurable: true,
    });
    return s;
  }
  // sprite layers: put the visible layers together (bottom first) into s.frames, which the game uses
  function composeLayers(s) {
    if (!s.layers) return;
    s.frames = s.layers[0].frames.map((_, k) => {
      const out = new Array(s.w * s.h).fill(P.transparent);
      for (const L of s.layers) {
        if (L.hidden) continue;
        const f = L.frames[k];
        for (let i = 0; i < out.length; i++) if (f[i] !== P.transparent) out[i] = f[i];
      }
      return out;
    });
  }
  let saveTimer = null;
  // the version: bump MAJOR.MINOR by hand for big releases; the build number is the ?v= of the files
  const BUILD = ((/[?&]v=(\d+)/.exec((document.querySelector('script[src*="js/app.js"]') || {}).src || '') || [])[1]) || 'dev';
  const VERSION = '1.1 (build ' + BUILD + ')';
  let mpHook = null;          // multiplayer: told about every change, so it can send it on
  function save() {
    for (const s of P.sprites || []) if (s.layers) composeLayers(s);
    if (mpHook) mpHook();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { try { localStorage.setItem(STORE_KEY, JSON.stringify(P)); } catch (e) { } }, 300);
  }
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200); }

  // ------------------------------------------------------------------ console
  const con = $('#console');
  function log(msg, cls) {
    const span = document.createElement('span');
    if (cls) span.className = cls;
    span.textContent = msg + (msg.endsWith('\n') ? '' : '\n');
    con.appendChild(span);
    if (con.childNodes.length > 600) con.removeChild(con.firstChild);
    con.scrollTop = con.scrollHeight;
  }
  $('#clearConsole').onclick = () => { con.textContent = ''; };

  // ------------------------------------------------------------------ views & sidebar
  function show(v) {
    view = v;
    $$('.view').forEach(e => e.classList.remove('show'));
    $('#view-' + v).classList.add('show');
    $$('.navitem').forEach(e => e.classList.toggle('active', e.dataset.view === v));
    const t = currentTab();
    if (t && !tabs.some(x => x.kind === t.kind && x.obj === t.obj)) tabs.push(t);
    if (t && t.obj) selected = t;
    renderLists(); renderTabs();
    if (v === 'script') { setTimeout(() => editor.refresh(), 0); }
    if (v === 'sprite') renderSpriteEditor();
    if (v === 'map') renderMapEditor();
    if (v === 'sound') renderSoundEditor();
    if (v === 'hardware') renderHardware();
    if (v === 'python') renderPython();
  }
  $$('.navitem').forEach(li => li.onclick = () => { selected = null; show(li.dataset.view); });

  // ------------------------------------------------------------------ editor tabs (one per open resource)
  let tabs = [];
  let selected = null; // resource highlighted in the tree: {kind, obj}
  function currentTab() {
    if (view === 'sprite') return P.sprites[curSprite] ? { kind: 'sprite', obj: P.sprites[curSprite] } : null;
    if (view === 'script') return P.scripts[curScript] ? { kind: 'script', obj: P.scripts[curScript] } : null;
    if (view === 'map') return P.maps[curMap] ? { kind: 'map', obj: P.maps[curMap] } : null;
    if (view === 'sound') return P.sounds[curSound] ? { kind: 'sound', obj: P.sounds[curSound] } : null;
    if (view === 'empty') return null;
    return { kind: view, obj: null };
  }
  const TAB_NAMES = { hardware: 'Hardware', python: 'Python output', help: 'API docs' };
  const TAB_ICONS = { map: 'map', sound: 'note', script: 'script', hardware: 'chip', python: 'py', help: 'book' };
  function renderTabs() {
    tabs = tabs.filter(t => !t.obj || P.sprites.includes(t.obj) || P.scripts.includes(t.obj) || P.maps.includes(t.obj) || P.sounds.includes(t.obj));
    const strip = $('#tabstrip'); strip.textContent = '';
    const cur = currentTab();
    tabs.forEach(t => {
      const d = document.createElement('div');
      d.className = 'tab' + (cur && cur.kind === t.kind && cur.obj === t.obj ? ' on' : '');
      d.appendChild(t.kind === 'sprite' ? thumb(t.obj) : PFIcon(t.kind === 'script' ? scriptIcon(t.obj) : TAB_ICONS[t.kind]));
      const lbl = document.createElement('span');
      lbl.textContent = t.kind === 'sprite' || t.kind === 'map' || t.kind === 'sound' ? t.obj.name : t.kind === 'script' ? scriptFile(t.obj) : TAB_NAMES[t.kind];
      d.appendChild(lbl);
      const x = document.createElement('b'); x.className = 'tabx'; x.textContent = '×'; x.title = 'Close';
      x.onclick = (e) => { e.stopPropagation(); closeTab(t); };
      d.appendChild(x);
      d.onclick = () => activateTab(t);
      d.onauxclick = (e) => { if (e.button === 1) closeTab(t); };
      strip.appendChild(d);
    });
  }
  function activateTab(t) {
    if (t.kind === 'sprite') { curSprite = P.sprites.indexOf(t.obj); show('sprite'); }
    else if (t.kind === 'script') openScript(P.scripts.indexOf(t.obj));
    else if (t.kind === 'map') { curMap = P.maps.indexOf(t.obj); show('map'); }
    else if (t.kind === 'sound') { curSound = P.sounds.indexOf(t.obj); show('sound'); }
    else show(t.kind);
  }
  function closeTab(t) {
    const i = tabs.indexOf(t); if (i < 0) return;
    const cur = currentTab();
    const wasActive = cur && cur.kind === t.kind && cur.obj === t.obj;
    tabs.splice(i, 1);
    if (wasActive) { const n = tabs[Math.min(i, tabs.length - 1)]; if (n) activateTab(n); else show('empty'); }
    else renderTabs();
  }

  // ------------------------------------------------------------------ create / rename / duplicate / delete
  const cleanName = (s, fallback) => (s || '').trim().replace(/[^A-Za-z0-9_\-]/g, '_') || fallback;
  function uniqueName(list, base) { let n = base, i = 1; while (list.some(r => r.name === n)) n = base + '_' + (i++); return n; }
  function createSprite() { addSprite(); selected = { kind: 'sprite', obj: P.sprites[curSprite] }; show('sprite'); }
  const scriptFile = (s) => s.name + (s.graph ? '.vpilua' : '.lua');
  const scriptIcon = (s) => s.graph ? 'graph' : 'script';
  // VPiLua: a script made of nodes and wires (graph.js). Its Lua is made from the nodes.
  function createGraphScript() {
    P.scripts.push({ name: uniqueName(P.scripts, P.scripts.length ? 'nodes' : 'main'), code: '', graph: {} });
    save(); selected = { kind: 'script', obj: P.scripts[P.scripts.length - 1] }; openScript(P.scripts.length - 1);
  }
  function createScript() {
    P.scripts.push({ name: uniqueName(P.scripts, P.scripts.length ? 'script' : 'main'), code: P.scripts.length ? '-- new script\n' : PFSample.STARTER_SCRIPT });
    save(); selected = { kind: 'script', obj: P.scripts[P.scripts.length - 1] }; openScript(P.scripts.length - 1);
  }
  // add an example as a new script (it's last in the list, so its _draw/_update win) and run it
  function addExample(ex) {
    P.scripts.push({ name: uniqueName(P.scripts, 'example_' + ex.name), code: ex.code });
    save(); openScript(P.scripts.length - 1);
    runGame();
    toast('Added ' + ex.title + '. Delete the script when you\'re done trying it.');
  }
  function renameRes(kind, obj) {
    const list = kind === 'sprite' ? P.sprites : P.scripts;
    const n = prompt('New name for ' + kind + ' "' + obj.name + '":', obj.name);
    if (n === null) return;
    const clean = cleanName(n, obj.name);
    if (clean !== obj.name && list.some(r => r.name === clean)) return toast('There is already a ' + kind + ' called ' + clean);
    if (kind === 'sprite') renameInMaps(obj.name, clean);
    obj.name = clean; save();
    if (view === 'sprite') renderSpriteEditor();
    if (view === 'script' && P.scripts[curScript] === obj) $('#scriptName').value = clean;
    renderLists(); renderTabs();
    if (kind === 'sprite') toast('Renamed. Remember to update spr("...") calls in your code.');
  }
  function duplicateRes(kind, obj) {
    if (kind === 'sprite') {
      const i = P.sprites.indexOf(obj);
      P.sprites.splice(i + 1, 0, prepSprite({ name: uniqueName(P.sprites, obj.name + '_copy'), w: obj.w, h: obj.h, fps: obj.fps, frames: obj.frames.map(f => f.slice()) }));
      curSprite = i + 1; save(); show('sprite');
    } else {
      const i = P.scripts.indexOf(obj);
      P.scripts.splice(i + 1, 0, Object.assign({ name: uniqueName(P.scripts, obj.name + '_copy'), code: obj.code }, obj.graph ? { graph: JSON.parse(JSON.stringify(obj.graph)) } : {}));
      save(); openScript(i + 1);
    }
  }
  // ---- selecting many: Ctrl+click adds / removes one, Shift+click picks everything in between
  const multi = new Map();          // obj -> kind
  let anchor = null;                // the last one clicked (for Shift+click)
  const LISTS = { sprite: () => P.sprites, script: () => P.scripts, map: () => P.maps, sound: () => P.sounds };
  function pickRes(e, kind, obj, open) {
    if (e.ctrlKey || e.metaKey) {
      if (!multi.size && selected && selected.obj !== obj && LISTS[selected.kind]) multi.set(selected.obj, selected.kind);
      if (multi.has(obj)) multi.delete(obj); else multi.set(obj, kind);
      anchor = { kind, obj }; selected = { kind, obj };
      renderLists(); return;
    }
    if (e.shiftKey && anchor && anchor.kind === kind) {
      const l = LISTS[kind](), i = l.indexOf(anchor.obj), j = l.indexOf(obj);
      if (i >= 0 && j >= 0) {
        if (!(e.ctrlKey || e.metaKey)) multi.clear();
        for (let k = Math.min(i, j); k <= Math.max(i, j); k++) multi.set(l[k], kind);
        selected = { kind, obj }; renderLists(); return;
      }
    }
    multi.clear(); anchor = { kind, obj };
    open();
  }
  const selectedMany = () => [...multi].map(([obj, kind]) => ({ kind, obj }));
  function deleteRes(kind, obj) { deleteMany([{ kind, obj }]); }
  function deleteMany(items) {
    items = items.filter(it => LISTS[it.kind] && LISTS[it.kind]().includes(it.obj));
    if (!items.length) return;
    const one = items.length === 1;
    const label = (it) => it.kind === 'script' ? scriptFile(it.obj) : it.obj.name;
    const sprites = items.some(it => it.kind === 'sprite');
    const msg = one
      ? 'Delete ' + items[0].kind + ' "' + items[0].obj.name + '"? This can\'t be undone.' + (sprites ? '\nSprites after it move down one number.' : '')
      : 'Delete these ' + items.length + ' things? This can\'t be undone.\n\n' + items.slice(0, 12).map(it => '  ' + it.kind + ': ' + label(it)).join('\n')
        + (items.length > 12 ? '\n  ...and ' + (items.length - 12) + ' more' : '') + (sprites ? '\n\nSprites after them move down in number.' : '');
    if (!confirm(msg)) return;
    const gone = new Set(items.map(it => it.obj));
    const cur = currentTab();
    const wasActive = cur && gone.has(cur.obj);
    const tabIdx = cur ? tabs.findIndex(t => t.obj === cur.obj) : -1;
    if (items.some(it => it.kind === 'sound')) stopSound();
    tabs = tabs.filter(t => !gone.has(t.obj));
    for (const it of items) {
      const l = LISTS[it.kind](); l.splice(l.indexOf(it.obj), 1);
      if (it.kind === 'sprite') undo.delete(it.obj);
      if (it.kind === 'script') docs.delete(it.obj);
    }
    curSprite = Math.max(0, Math.min(curSprite, P.sprites.length - 1));
    curScript = Math.max(0, Math.min(curScript, P.scripts.length - 1));
    curMap = Math.max(0, Math.min(curMap, P.maps.length - 1));
    curSound = Math.max(0, Math.min(curSound, P.sounds.length - 1));
    if (selected && gone.has(selected.obj)) selected = null;
    multi.clear(); anchor = null;
    save();
    if (wasActive) {
      const n = tabs[Math.min(Math.max(tabIdx, 0), tabs.length - 1)];
      if (n) activateTab(n); else show('empty');
    } else { renderLists(); renderTabs(); }
    toast(one ? 'Deleted ' + label(items[0]) : 'Deleted ' + items.length + ' things');
  }

  // ------------------------------------------------------------------ context menu + menu bar
  const ctx = $('#ctxmenu');
  function openMenu(x, y, items) {
    ctx.textContent = '';
    for (const it of items) {
      if (it === '-') { ctx.appendChild(document.createElement('hr')); continue; }
      const d = document.createElement('div');
      d.className = 'mi' + (it.disabled ? ' off' : '') + (it.danger ? ' danger' : '');
      d.innerHTML = '<span></span><kbd></kbd>';
      d.firstChild.textContent = it.label; d.lastChild.textContent = it.key || '';
      if (!it.disabled) d.onclick = () => { hideMenu(); it.fn(); };
      ctx.appendChild(d);
    }
    ctx.style.display = 'block';
    const r = ctx.getBoundingClientRect();
    ctx.style.left = Math.min(x, innerWidth - r.width - 4) + 'px';
    ctx.style.top = Math.min(y, innerHeight - r.height - 4) + 'px';
  }
  function hideMenu() { ctx.style.display = 'none'; $$('.mtitle').forEach(m => m.classList.remove('open')); }
  document.addEventListener('mousedown', (e) => { if (!ctx.contains(e.target) && !e.target.classList.contains('mtitle')) hideMenu(); });
  window.addEventListener('blur', hideMenu);
  function resMenu(kind, obj) {
    if (multi.size > 1 && multi.has(obj)) return [
      { label: 'Delete ' + multi.size + ' selected', key: 'Del', danger: true, fn: () => deleteMany(selectedMany()) },
      '-',
      { label: 'Clear selection', key: 'Esc', fn: () => { multi.clear(); renderLists(); } },
    ];
    if (kind === 'map' || kind === 'sound') return [
      { label: 'Open', fn: () => { if (kind === 'map') curMap = P.maps.indexOf(obj); else curSound = P.sounds.indexOf(obj); show(kind); } },
      '-',
      { label: 'Delete', key: 'Del', danger: true, fn: () => deleteRes(kind, obj) },
    ];
    return [
      { label: 'Open', fn: () => kind === 'sprite' ? (curSprite = P.sprites.indexOf(obj), show('sprite')) : openScript(P.scripts.indexOf(obj)) },
      { label: 'Rename...', key: 'F2', fn: () => renameRes(kind, obj) },
      { label: 'Duplicate', fn: () => duplicateRes(kind, obj) },
      '-',
      { label: 'Delete', key: 'Del', danger: true, fn: () => deleteRes(kind, obj) },
    ];
  }
  const MENUS = {
    file: () => [
      { label: 'New project', fn: () => $('#btnNew').click() },
      { label: 'Open project...', fn: () => $('#btnOpen').click() },
      { label: 'Save project', key: 'Ctrl+S', fn: () => saveFile() },
      '-',
      { label: 'Game settings (hardware)...', fn: () => show('hardware') },
      { label: 'View Python output', fn: () => show('python') },
      '-',
      { label: 'Export ZIP', fn: () => $('#btnZip').click() },
      { label: 'Export as web page (.html)', fn: () => exportWebPage() },
    ],
    edit: () => {
      const s = selected || currentTab();
      const res = s && (s.kind === 'sprite' || s.kind === 'script') ? s : null;
      return [
        { label: 'Undo (sprite)', key: 'Ctrl+Z', disabled: view !== 'sprite', fn: doUndo },
        '-',
        { label: 'Code colours...', disabled: !window.PFCodeColors, fn: () => PFCodeColors.open() },
        '-',
        { label: 'Rename...', key: 'F2', disabled: !res, fn: () => renameRes(res.kind, res.obj) },
        { label: 'Duplicate', disabled: !res, fn: () => duplicateRes(res.kind, res.obj) },
        multi.size > 1 ? { label: 'Delete ' + multi.size + ' selected', key: 'Del', danger: true, fn: () => deleteMany(selectedMany()) }
          : { label: 'Delete' + (res ? ' "' + res.obj.name + '"' : ''), key: 'Del', danger: true, disabled: !res, fn: () => deleteRes(res.kind, res.obj) },
        { label: 'Select all in this folder', key: 'Ctrl+A', disabled: !(selected && LISTS[selected.kind]), fn: () => selectAllOf(selected.kind) },
      ];
    },
    resources: () => [
      { label: 'Create sprite', fn: createSprite },
      { label: 'Create script', fn: createScript },
      { label: 'Create map', fn: () => createMap() },
      { label: 'Create sound', fn: () => createSound() },
      { label: 'Import PNG / sprite sheet...', fn: () => $('#pngFile').click() },
      '-',
      { label: 'Game settings (hardware)...', fn: () => show('hardware') },
    ],
    run: () => [
      { label: 'Run game', key: 'F5', fn: () => runGame() },
      { label: 'Stop game', fn: () => stopGame() },
      '-',
      { label: 'Upload to Pico', fn: () => $('#btnUpload').click() },
      { label: 'Show Python output', fn: () => show('python') },
    ],
    help: () => [
      { label: 'API docs', key: 'F1', fn: () => show('help') },
      { label: 'Dictionary (every function, with examples)', fn: () => window.open('dictionary.html', '_blank') },
      '-',
      ...PFLessons.map(L => ({ label: 'Lesson: ' + L.title, fn: () => startLesson(L, lessonStepOf(L)) })),
      '-',
      ...PFExamples.map(ex => ({ label: 'Example: ' + ex.title, fn: () => addExample(ex) })),
      '-',
      { label: 'About PiLua', fn: () => alert('PiLua ' + VERSION + '\nMake games in Lua (or with VPiLua nodes), play them on a Raspberry Pi Pico.') },
    ],
  };
  $$('.mtitle').forEach(m => {
    const openIt = () => { hideMenu(); m.classList.add('open'); const r = m.getBoundingClientRect(); openMenu(r.left, r.bottom, MENUS[m.dataset.menu]()); };
    m.onmousedown = (e) => { e.preventDefault(); if (m.classList.contains('open')) hideMenu(); else openIt(); };
    m.onmouseenter = () => { if ($('.mtitle.open') && !m.classList.contains('open')) openIt(); };
  });

  // tree folders: click to collapse, right-click to create
  $$('.folder').forEach(f => {
    f.onclick = (e) => { if (e.target.tagName === 'BUTTON') return; f.classList.toggle('closed'); };
    f.oncontextmenu = (e) => {
      e.preventDefault();
      const k = f.dataset.folder;
      if (k === 'sprites') openMenu(e.clientX, e.clientY, [{ label: 'Create sprite', fn: createSprite }, { label: 'Import PNG / sprite sheet...', fn: () => $('#pngFile').click() }]);
      else if (k === 'scripts') openMenu(e.clientX, e.clientY, [{ label: 'Create script', fn: createScript }]);
      else if (k === 'maps') openMenu(e.clientX, e.clientY, [{ label: 'Create map', fn: () => createMap() }]);
      else if (k === 'sounds') openMenu(e.clientX, e.clientY, [{ label: 'Create sound', fn: () => createSound() }]);
    };
  });
  window.addEventListener('keydown', (e) => {
    if (isTypingAnywhere() || running) return;
    if (e.target && e.target.closest && e.target.closest('#blocksHost, .ngpal')) return;
    if (e.key === 'Escape' && multi.size) { multi.clear(); renderLists(); return; }
    const s = selected || currentTab();
    if ((e.key === 'a' || e.key === 'A') && (e.ctrlKey || e.metaKey) && s && LISTS[s.kind] && document.activeElement === document.body) { e.preventDefault(); selectAllOf(s.kind); return; }
    if (e.key === 'Delete' && multi.size) { e.preventDefault(); deleteMany(selectedMany()); return; }
    if (!s || !LISTS[s.kind]) return;
    if (e.key === 'Delete') { e.preventDefault(); deleteRes(s.kind, s.obj); }
    if (e.key === 'F2' && (s.kind === 'sprite' || s.kind === 'script')) { e.preventDefault(); renameRes(s.kind, s.obj); }
  });
  window.addEventListener('keydown', (e) => { if (e.key === 'F1') { e.preventDefault(); show('help'); } });
  const isTypingAnywhere = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || (a.closest && a.closest('.CodeMirror'))); };

  function thumb(s, size = 16, px = s.frames[0]) {
    const c = document.createElement('canvas'); c.width = s.w; c.height = s.h;
    const ctx = c.getContext('2d'); const img = ctx.createImageData(s.w, s.h);
    px.forEach((v, i) => {
      if (v === P.transparent) return;
      const h = P.palette[v];
      img.data[i * 4] = parseInt(h.slice(1, 3), 16); img.data[i * 4 + 1] = parseInt(h.slice(3, 5), 16); img.data[i * 4 + 2] = parseInt(h.slice(5, 7), 16); img.data[i * 4 + 3] = 255;
    });
    ctx.putImageData(img, 0, 0);
    c.style.width = c.style.height = size + 'px';
    return c;
  }

  function selectAllOf(kind) {
    multi.clear();
    for (const o of LISTS[kind]()) multi.set(o, kind);
    renderLists();
  }
  const isSel = (o) => (selected && selected.obj === o) || multi.has(o);
  function renderLists() {
    const sl = $('#spriteList'); sl.textContent = '';
    P.sprites.forEach((s, i) => {
      const li = document.createElement('li');
      li.appendChild(thumb(s));
      li.appendChild(document.createTextNode(s.name));
      li.title = i + ': ' + s.name + ' (' + s.w + '×' + s.h + (s.frames.length > 1 ? ', ' + s.frames.length + ' frames' : '') + ')';
      if (view === 'sprite' && i === curSprite) li.classList.add('active');
      if (isSel(s)) li.classList.add('sel');
      li.onclick = (e) => pickRes(e, 'sprite', s, () => { selected = { kind: 'sprite', obj: s }; curSprite = i; show('sprite'); });
      li.oncontextmenu = (e) => { e.preventDefault(); if (!multi.has(s)) { multi.clear(); selected = { kind: 'sprite', obj: s }; } renderLists(); openMenu(e.clientX, e.clientY, resMenu('sprite', s)); };
      sl.appendChild(li);
    });
    if (!P.sprites.length) sl.innerHTML = '<li class="emptyli">no sprites yet</li>';
    const cl = $('#scriptList'); cl.textContent = '';
    P.scripts.forEach((s, i) => {
      const li = document.createElement('li');
      li.appendChild(PFIcon(scriptIcon(s))); li.appendChild(document.createTextNode(scriptFile(s)));
      if (view === 'script' && i === curScript) li.classList.add('active');
      if (isSel(s)) li.classList.add('sel');
      li.onclick = (e) => pickRes(e, 'script', s, () => { selected = { kind: 'script', obj: s }; openScript(i); });
      li.oncontextmenu = (e) => { e.preventDefault(); if (!multi.has(s)) { multi.clear(); selected = { kind: 'script', obj: s }; } renderLists(); openMenu(e.clientX, e.clientY, resMenu('script', s)); };
      cl.appendChild(li);
    });
    if (!P.scripts.length) cl.innerHTML = '<li class="emptyli">no scripts yet</li>';
    const ml = $('#mapList'); ml.textContent = '';
    P.maps.forEach((m, i) => {
      const li = document.createElement('li');
      li.appendChild(PFIcon('map')); li.appendChild(document.createTextNode(m.name));
      li.title = m.name + ' (' + m.w + '×' + m.h + ' tiles of ' + (m.tile || 8) + ' px)';
      if (view === 'map' && i === curMap) li.classList.add('active');
      if (isSel(m)) li.classList.add('sel');
      li.onclick = (e) => pickRes(e, 'map', m, () => { selected = { kind: 'map', obj: m }; curMap = i; show('map'); });
      li.oncontextmenu = (e) => { e.preventDefault(); if (!multi.has(m)) { multi.clear(); selected = { kind: 'map', obj: m }; } renderLists(); openMenu(e.clientX, e.clientY, resMenu('map', m)); };
      ml.appendChild(li);
    });
    if (!P.maps.length) ml.innerHTML = '<li class="emptyli">no maps yet</li>';
    const al = $('#soundList'); al.textContent = '';
    P.sounds.forEach((a, i) => {
      const li = document.createElement('li');
      li.appendChild(PFIcon('note')); li.appendChild(document.createTextNode(a.name));
      li.title = a.name + ' (' + a.steps.filter(Boolean).length + ' notes, ' + a.ms + ' ms a step)';
      if (view === 'sound' && i === curSound) li.classList.add('active');
      if (isSel(a)) li.classList.add('sel');
      li.onclick = (e) => pickRes(e, 'sound', a, () => { selected = { kind: 'sound', obj: a }; curSound = i; show('sound'); });
      li.oncontextmenu = (e) => { e.preventDefault(); if (!multi.has(a)) { multi.clear(); selected = { kind: 'sound', obj: a }; } renderLists(); openMenu(e.clientX, e.clientY, resMenu('sound', a)); };
      al.appendChild(li);
    });
    if (!P.sounds.length) al.innerHTML = '<li class="emptyli">no sounds yet</li>';
  }

  // ------------------------------------------------------------------ code editor
  const docs = new Map();
  let editor;
  const hasCM = typeof CodeMirror !== 'undefined';
  function makeEditor(host, mode, readOnly) {
    if (hasCM) {
      // Lua gets PiLua's own colouring (js/codecolors.js): every kind of word its own colour
      if (mode === 'lua' && CodeMirror.modes.pilua) mode = 'pilua';
      return CodeMirror(host, { mode, theme: 'pilua', lineNumbers: true, indentUnit: 2, tabSize: 2, readOnly, matchBrackets: true, extraKeys: { Tab: (cm) => cm.replaceSelection('  ') } });
    }
    // fallback: plain textarea with a CodeMirror-like surface
    const ta = document.createElement('textarea'); ta.spellcheck = false; ta.readOnly = !!readOnly; host.appendChild(ta);
    const handlers = [];
    ta.addEventListener('input', () => handlers.forEach(h => h()));
    return {
      getValue: () => ta.value, setValue: (v) => { ta.value = v; }, refresh() { }, on(ev, h) { if (ev === 'change') handlers.push(h); },
      swapDoc(d) { ta.value = d.v; }, focus() { ta.focus(); },
      setCursor(l) { const lines = ta.value.split('\n'); let pos = 0; for (let i = 0; i < l && i < lines.length; i++) pos += lines[i].length + 1; ta.focus(); ta.setSelectionRange(pos, pos); },
      addLineClass() { }, removeLineClass() { },
    };
  }
  editor = makeEditor($('#codeHost'), 'lua', false);
  if (hasCM) {
    // typing " ( [ { adds the closing one too (needs the closebrackets addon from the internet)
    editor.setOption('autoCloseBrackets', true);
    // finish blocks while typing:  if x  ->  if x then end,  for/while x  ->  ... do end,  function f(  ->  function f() end
    editor.on('changes', (cm, changes) => {
      if (!changes.some(c => c.origin === '+input')) return;   // typing only (not pasting or undo)
      if (cm.somethingSelected()) return;
      const cur = cm.getCursor();
      const line = cm.getLine(cur.line);
      if (cm.getTokenAt(cur).type === 'comment' || /^\s*--/.test(line)) return;
      let add = null, m;
      if ((m = /^\s*(if|elseif)\s+\S/.exec(line)) && !/\bthen\b/.test(line)) add = m[1] === 'if' ? ' then end' : ' then';
      else if (/^\s*(while|for)\s+\S/.test(line) && !/\bdo\b/.test(line)) add = ' do end';
      else if (/^\s*(local\s+)?function\s+[\w.:]+\s*\(/.test(line) && !/\bend\b/.test(line)) add = ' end';
      if (!add) return;
      cm.replaceRange(add, { line: cur.line, ch: line.length }, null, '+blockend');
      cm.setCursor(cur);
    });
    // Enter on a one-line block (if x then end) opens it up, with the cursor inside:
    //   if x then
    //     |
    //   end
    editor.addKeyMap({
      Enter: (cm) => {
        if (cm.somethingSelected()) return CodeMirror.Pass;
        const cur = cm.getCursor();
        const line = cm.getLine(cur.line);
        const m = /^(\s*)((?:local\s+)?function\b.*\)|(?:if|elseif|while|for)\b.*\b(?:then|do))( end)\s*$/.exec(line);
        if (!m || cur.ch > line.length - m[3].length - (line.length - line.trimEnd().length)) return CodeMirror.Pass;
        const ind = m[1];
        const head = line.slice(0, line.length - (line.length - line.trimEnd().length) - m[3].length);
        cm.replaceRange(head + '\n' + ind + '  \n' + ind + 'end', { line: cur.line, ch: 0 }, { line: cur.line, ch: line.length });
        cm.setCursor({ line: cur.line + 1, ch: ind.length + 2 });
      },
    });
  }
  // suggestions while typing (needs the CodeMirror hint addon from the internet)
  if (hasCM && window.PFHints && editor.showHint) PFHints.attach(editor, () => P.sprites.flatMap(s => s.frames.length > 1 ? [s.name, ...s.frames.map((_, k) => s.name + '.' + (k + 1))] : [s.name]), () => P.scripts.map(s => s.code).join('\n'));
  // point at a word in the code to see what it does (explain.js)
  if (hasCM && window.PFExplain) PFExplain.attach(editor, {
    scripts: () => P.scripts, palette: () => P.palette, transparent: () => P.transparent,
    defaultPalette: PFSample.blankProject().palette,
    sprite: (n) => P.sprites.find(s => s.name === n), maps: () => (P.maps || []).map(m => m.name),
    valueOf: (n) => running && game && game.$get ? { known: true, value: game.$get(n) } : null,
  });
  const pyEditor = makeEditor($('#pyHost'), 'python', true);
  let errLine = null;
  let errBox = null;
  function clearErrBox() { if (errBox) { try { errBox.clear(); } catch (e) { } errBox = null; } }
  function clearErrLine() { if (errLine && hasCM) { try { editor.removeLineClass(errLine, 'background', 'cm-error-line'); } catch (e) { } } errLine = null; clearErrBox(); }
  function docFor(s) {
    if (!docs.has(s)) docs.set(s, hasCM ? CodeMirror.Doc(s.code, 'lua') : { v: s.code });
    return docs.get(s);
  }
  function openScript(i, line) {
    const s = P.scripts[i];
    if (!s) { show('empty'); return; }
    curScript = i;
    clearErrLine();
    editor.swapDoc(docFor(s));
    $('#scriptName').value = s.name;
    const isG = !!s.graph;
    $('#codeHost').hidden = isG; $('#blocksHost').hidden = !isG;
    $$('.blkonly').forEach(e => { e.hidden = !isG; });
    show('script');
    if (isG) openGraph(s);
    if (line) {
      setTimeout(() => {
        editor.setCursor({ line: line - 1, ch: 0 });
        if (hasCM) { errLine = editor.addLineClass(line - 1, 'background', 'cm-error-line'); editor.scrollIntoView({ line: line - 1, ch: 0 }, 80); }
        editor.focus();
      }, 10);
    }
  }
  editor.on('change', (cm, ch) => {
    if (errBox && ch && ch.origin !== 'setValue') clearErrLine();   // you started fixing it: hide the error box
    const s = P.scripts[curScript]; if (!s) return;
    s.code = editor.getValue(); save();
  });
  $('#scriptName').oninput = (e) => {
    const s = P.scripts[curScript]; s.name = e.target.value.replace(/[^A-Za-z0-9_\-]/g, '') || 'script'; renderLists(); save(); renderTabs();
  };
  $('#addScript').onclick = () => createScript();
  $('#addBlocks').onclick = () => createGraphScript();
  // what VPiLua editors do when their script changes
  function vpChanged(sc) {
    const d = docs.get(sc);
    if (d && d.getValue() !== sc.code) { mpApplying = true; try { d.setValue(sc.code); } finally { mpApplying = false; } }
    clearErrLine(); save();
    if (P.scripts[curScript] === sc) renderBlockLua(sc);
  }
  function openGraph(s) {
    PFGraph.open($('#graphHost'), s, {
      sprites: () => P.sprites.map(x => x.name), maps: () => (P.maps || []).map(m => m.name), palette: () => P.palette, onChange: vpChanged,
    });
    renderBlockLua(s);
  }
  // the Lua the nodes make, shown next to them
  function renderBlockLua(s) {
    const pre = $('#bluaCode'); pre.textContent = '';
    (s.code || '').replace(/\n$/, '').split('\n').forEach((l, i) => {
      const d = document.createElement('div');
      d.dataset.n = i + 1; d.textContent = l || ' ';
      pre.appendChild(d);
    });
  }
  $('#bluaToggle').onclick = () => {
    const p = $('#bluaPanel'); p.hidden = !p.hidden;
    $('#bluaToggle').textContent = p.hidden ? 'Show the Lua' : 'Hide the Lua';
    setTimeout(() => PFGraph.refresh(), 0);
  };
  $('#blocksToCode').onclick = () => {
    const s = P.scripts[curScript]; if (!s || !s.graph) return;
    if (!confirm('Turn "' + s.name + '" into Lua code?\n\nYou can then type it like a normal script, but it can\'t go back to nodes. (Tip: duplicate the script first to keep the nodes too.)')) return;
    delete s.graph; docs.delete(s);
    save(); openScript(curScript); renderLists(); renderTabs();
    toast(s.name + ' is Lua code now');
  };
  $('#scriptDel').onclick = () => deleteRes('script', P.scripts[curScript]);
  const moveScript = (d) => {
    const j = curScript + d; if (j < 0 || j >= P.scripts.length) return;
    [P.scripts[curScript], P.scripts[j]] = [P.scripts[j], P.scripts[curScript]]; curScript = j; save(); renderLists();
  };
  $('#scriptUp').onclick = () => moveScript(-1);
  $('#scriptDown').onclick = () => moveScript(1);

  // ------------------------------------------------------------------ sprite editor
  const sc = $('#sprCanvas'), sctx = sc.getContext('2d');
  function renderPalette() {
    const pal = $('#palette'); pal.textContent = '';
    P.palette.forEach((h, i) => {
      const d = document.createElement('div');
      d.className = 'swatch' + (i === color ? ' sel' : '') + (i === P.transparent ? ' tr' : '');
      d.style.background = h; d.title = 'Colour ' + i + ' ' + h + (i === P.transparent ? ' (transparent in sprites)' : '');
      d.innerHTML = '<span>' + i + '</span>';
      d.onclick = () => { color = i; if (tool === 'erase' || tool === 'pick') setTool('pen'); renderPalette(); };
      d.ondblclick = () => {
        const inp = document.createElement('input'); inp.type = 'color'; inp.value = h;
        inp.oninput = () => { P.palette[i] = inp.value; save(); renderPalette(); drawSprite(); renderLists(); };
        inp.click();
      };
      pal.appendChild(d);
    });
    const tsel = $('#transparentIdx');
    if (tsel.options.length !== 16) { tsel.textContent = ''; for (let i = 0; i < 16; i++) tsel.add(new Option(String(i), i)); }
    tsel.value = P.transparent;
  }
  $('#transparentIdx').onchange = (e) => { P.transparent = +e.target.value; save(); renderPalette(); drawSprite(); renderLists(); };

  // ---- hitbox: the part of the sprite that counts for touching() (s.hit = [x, y, w, h], none = all of it)
  let hitDrag = null;
  function renderHit(s) {
    const b = PicoExport.hitOf(s), v = b || [0, 0, s.w, s.h];
    ['hitX', 'hitY', 'hitW', 'hitH'].forEach((id, k) => { const el = $('#' + id); if (document.activeElement !== el) el.value = v[k]; });
    $('#hitInfo').textContent = b ? 'its own hitbox' : 'the whole sprite (no hitbox drawn)';
    $('#hitClear').disabled = !b;
  }
  ['hitX', 'hitY', 'hitW', 'hitH'].forEach((id, k) => $('#' + id).oninput = (e) => {
    const s = P.sprites[curSprite]; if (!s) return;
    const v = (PicoExport.hitOf(s) || [0, 0, s.w, s.h]).slice(); v[k] = Math.round(+e.target.value) || 0;
    s.hit = v; s.hit = PicoExport.hitOf(s); save(); drawSprite();
  });
  $('#hitClear').onclick = () => { const s = P.sprites[curSprite]; if (!s) return; delete s.hit; save(); drawSprite(); };
  function setTool(t) {
    if (tool === 'select' && t !== 'select' && sel) commitSel(false); // drop the selection when switching tools
    tool = t; $$('#tools button').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
    sc.style.cursor = 'crosshair';
    if (P.sprites[curSprite]) drawSprite();
  }
  $$('#tools button').forEach(b => b.onclick = () => setTool(b.dataset.tool));

  function drawSprite() {
    const s = P.sprites[curSprite]; if (!s) return;
    composeLayers(s);
    const shown = s.frames[s._cur] || s.pixels;
    const cell = 512 / Math.max(s.w, s.h);
    sctx.clearRect(0, 0, 512, 512);
    // onion skin: the previous frame, faint, underneath
    if (onion && s.frames.length > 1) {
      const prev = s.frames[(s._cur - 1 + s.frames.length) % s.frames.length];
      sctx.globalAlpha = 0.28;
      for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
        const v = prev[y * s.w + x];
        if (v === P.transparent) continue;
        sctx.fillStyle = P.palette[v]; sctx.fillRect(x * cell, y * cell, cell, cell);
      }
      sctx.globalAlpha = 1;
    }
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
      const v = shown[y * s.w + x];
      if (v === P.transparent) continue;
      sctx.fillStyle = P.palette[v]; sctx.fillRect(x * cell, y * cell, cell, cell);
    }
    // non-square sprites: shade the part of the canvas that isn't sprite
    const SW = s.w * cell, SH = s.h * cell;
    sctx.fillStyle = '#121316';
    if (SW < 512) sctx.fillRect(SW, 0, 512 - SW, 512);
    if (SH < 512) sctx.fillRect(0, SH, SW, 512 - SH);
    sctx.strokeStyle = 'rgba(255,255,255,0.06)'; sctx.lineWidth = 1;
    for (let i = 0; i <= s.w; i++) { sctx.beginPath(); sctx.moveTo(i * cell + .5, 0); sctx.lineTo(i * cell + .5, SH); sctx.stroke(); }
    for (let i = 0; i <= s.h; i++) { sctx.beginPath(); sctx.moveTo(0, i * cell + .5); sctx.lineTo(SW, i * cell + .5); sctx.stroke(); }
    sctx.strokeStyle = 'rgba(255,255,255,0.16)';
    for (let i = 8; i < s.w; i += 8) { sctx.beginPath(); sctx.moveTo(i * cell + .5, 0); sctx.lineTo(i * cell + .5, SH); sctx.stroke(); }
    for (let i = 8; i < s.h; i += 8) { sctx.beginPath(); sctx.moveTo(0, i * cell + .5); sctx.lineTo(SW, i * cell + .5); sctx.stroke(); }
    if (SW < 512 || SH < 512) { sctx.strokeStyle = 'rgba(255,255,255,0.35)'; sctx.strokeRect(.5, .5, SW - 1, SH - 1); }
    // the hitbox: a thin red line (dashed while it is the whole sprite and the Hitbox tool is on)
    const hb = PicoExport.hitOf(s);
    if (hb || tool === 'hitbox') {
      const b = hb || [0, 0, s.w, s.h];
      sctx.lineWidth = 1; if (!hb) sctx.setLineDash([5, 4]);
      sctx.strokeStyle = '#ff3b3b'; sctx.strokeRect(b[0] * cell + .5, b[1] * cell + .5, b[2] * cell - 1, b[3] * cell - 1);
      sctx.setLineDash([]);
    }
    renderHit(s);
    if (!playing) drawPreview(s, shown);
    renderFrames(s);
    renderLayers(s);
    $('#sprUsage').textContent = s.frames.length > 1
      ? 'spr("' + s.name + '", x, y) plays the animation; spr("' + s.name + '.' + (s._cur + 1) + '", x, y) draws just this frame'
      : 'spr("' + s.name + '", x, y)  or  spr(' + curSprite + ', x, y)';
    // selection: lifted pixels on top, then a dashed box
    if (sel && sel.s === s) {
      if (sel.float) sel.float.forEach((v, k) => {
        if (v === P.transparent) return;
        sctx.fillStyle = P.palette[v]; sctx.fillRect((sel.x + k % sel.w) * cell, (sel.y + Math.floor(k / sel.w)) * cell, cell, cell);
      });
      const bx = sel.x * cell + 1, by = sel.y * cell + 1, bw = sel.w * cell - 2, bh = sel.h * cell - 2;
      sctx.lineWidth = 2; sctx.setLineDash([6, 4]);
      sctx.strokeStyle = '#000'; sctx.lineDashOffset = 0; sctx.strokeRect(bx, by, bw, bh);
      sctx.strokeStyle = '#fff'; sctx.lineDashOffset = 5; sctx.strokeRect(bx, by, bw, bh);
      sctx.setLineDash([]); sctx.lineDashOffset = 0;
      // little squares to drag for resizing
      if (tool === 'select') for (const h of HANDLES) {
        const [hx, hy] = handlePos(h, cell);
        const r = 4.5 * scrK();   // ~9 screen pixels whatever the zoom
        sctx.fillStyle = '#fff'; sctx.fillRect(hx - r, hy - r, r * 2, r * 2);
        sctx.strokeStyle = '#3b74d9'; sctx.lineWidth = 1.5 * scrK(); sctx.strokeRect(hx - r, hy - r, r * 2, r * 2);
      }
    }
  }
  function renderSpriteEditor() {
    if (!P.sprites.length) return;
    curSprite = Math.min(curSprite, P.sprites.length - 1);
    const s = P.sprites[curSprite];
    if (sel && sel.s !== s) { const keep = sel; sel = keep; commitSel(false); } // switching sprite drops the selection onto its own sprite
    $('#sprName').value = s.name; $('#sprW').value = s.w; $('#sprH').value = s.h;
    $('#frFps').value = s.fps; $('#frOnion').checked = onion;
    renderPalette(); drawSprite();
  }
  function drawPreview(s, px) {
    for (const [c, k] of [[$('#sprPrev1'), 1], [$('#sprPrev4'), 4]]) {
      c.width = s.w; c.height = s.h; c.style.width = s.w * k + 'px'; c.style.height = s.h * k + 'px';
      c.getContext('2d').drawImage(thumb(s, 16, px), 0, 0);
    }
  }

  // ------------------------------------------------------------------ sprite layers
  // A sprite can have layers (e.g. body, clothes, a hat): you draw on one layer at a time, the others
  // stay as they are. The game gets all the visible layers put together, so nothing changes there.
  function renderLayers(s) {
    const box = $('#layerList'); if (!box) return;
    box.textContent = '';
    if (!s.layers) {
      box.innerHTML = '<div class="small muted">No layers: the whole sprite is one picture. <b>+ Layer</b> adds one on top.</div>';
    } else {
      for (let i = s.layers.length - 1; i >= 0; i--) {
        const L = s.layers[i];
        const row = document.createElement('div');
        row.className = 'layerrow' + (i === s._layer ? ' on' : '');
        const eye = document.createElement('button');
        eye.className = 'eye'; eye.textContent = L.hidden ? '\u25CB' : '\u25C9'; eye.title = L.hidden ? 'Hidden (not in the game either): click to show' : 'Click to hide this layer';
        eye.onclick = (e) => { e.stopPropagation(); pushUndo(s); L.hidden = !L.hidden; save(); drawSprite(); renderLists(); };
        const c = thumb(s, 24, L.frames[s._cur]); const side = 24 / Math.max(s.w, s.h);
        c.style.width = s.w * side + 'px'; c.style.height = s.h * side + 'px';
        const n = document.createElement('span'); n.textContent = L.name;
        row.append(eye, c, n);
        row.title = 'Draw on this layer (double-click to rename)';
        row.onclick = () => { commitSel(false); s._layer = i; drawSprite(); };
        row.ondblclick = () => { const v = prompt('Layer name', L.name); if (v && v.trim()) { L.name = v.trim().slice(0, 24); save(); drawSprite(); } };
        box.appendChild(row);
      }
    }
    $('#lyDel').disabled = !s.layers;
    $('#lyUp').disabled = !s.layers || s._layer >= s.layers.length - 1;
    $('#lyDown').disabled = !s.layers || s._layer <= 0;
  }
  function layerOp(fn) {
    const s = P.sprites[curSprite]; if (!s) return;
    commitSel(false); pushUndo(s); fn(s);
    s._layer = Math.max(0, Math.min(s._layer, s.layers ? s.layers.length - 1 : 0));
    save(); drawSprite(); renderLists();
  }
  $('#lyAdd').onclick = () => layerOp(s => {
    if (!s.layers) s.layers = [{ name: 'Layer 1', frames: s.frames.map(f => f.slice()) }];
    if (s.layers.length >= 8) return toast('At most 8 layers');
    s.layers.splice(s._layer + 1, 0, { name: 'Layer ' + (s.layers.length + 1), frames: s.frames.map(() => new Array(s.w * s.h).fill(P.transparent)) });
    s._layer++;
  });
  $('#lyDel').onclick = () => layerOp(s => {
    if (!s.layers) return;
    s.layers.splice(s._layer, 1);
    if (s.layers.length === 1 && !s.layers[0].hidden) { s.frames = s.layers[0].frames; delete s.layers; }  // back to a plain sprite
    else if (!s.layers.length) delete s.layers;
  });
  $('#lyUp').onclick = () => layerOp(s => { const i = s._layer; if (!s.layers || i >= s.layers.length - 1) return; [s.layers[i], s.layers[i + 1]] = [s.layers[i + 1], s.layers[i]]; s._layer++; });
  $('#lyDown').onclick = () => layerOp(s => { const i = s._layer; if (!s.layers || i <= 0) return; [s.layers[i], s.layers[i - 1]] = [s.layers[i - 1], s.layers[i]]; s._layer--; });
  $('#lyMerge').onclick = () => layerOp(s => {
    if (!s.layers) return;
    if (!confirm('Put all the layers together into one picture? (Hidden layers are left out.)')) return;
    composeLayers(s); delete s.layers;
  });

  // ------------------------------------------------------------------ animation frames
  let onion = false, playing = false, playTimer = null, playFrame = 0;
  function renderFrames(s) {
    const strip = $('#frameStrip'); strip.textContent = '';
    s.frames.forEach((px, k) => {
      const b = document.createElement('div');
      b.className = 'frame' + (k === s._cur ? ' on' : '');
      b.title = 'Frame ' + (k + 1) + (k === s._cur ? ' (editing)' : '');
      const c = thumb(s, 32, px);
      const side = 32 / Math.max(s.w, s.h);
      c.style.width = s.w * side + 'px'; c.style.height = s.h * side + 'px';
      b.appendChild(c);
      const n = document.createElement('span'); n.textContent = k + 1; b.appendChild(n);
      b.onclick = () => gotoFrame(k);
      strip.appendChild(b);
    });
    $('#frameInfo').textContent = 'frame ' + (s._cur + 1) + ' of ' + s.frames.length;
    $('#frDel').disabled = s.frames.length < 2;
    $('#frLeft').disabled = s._cur === 0;
    $('#frRight').disabled = s._cur === s.frames.length - 1;
  }
  function gotoFrame(k) {
    const s = P.sprites[curSprite]; if (!s) return;
    k = (k + s.frames.length) % s.frames.length;
    if (k === s._cur) return;
    commitSel(true);   // drop any moved pixels onto the frame they came from (keeps the box)
    s._cur = k; drawSprite();
  }
  function frameOp(fn) {
    const s = P.sprites[curSprite]; if (!s) return;
    commitSel(false); pushUndo(s);
    if (s.layers) {
      let cur = s._cur;
      for (const L of s.layers) {
        const o = { w: s.w, h: s.h, frames: L.frames, _cur: s._cur };
        Object.defineProperty(o, 'pixels', { get() { return this.frames[this._cur]; } });
        fn(o); L.frames = o.frames; cur = o._cur;
      }
      s._cur = cur; composeLayers(s);
    } else fn(s);
    save(); drawSprite(); renderLists(); renderTabs();
  }
  // a Teensy 4.1 has the RAM for long animations (a byte holds the count, so at most 255)
  const MAX_FRAMES_ALL = 32, MAX_FRAMES_TEENSY = 128;
  const maxFrames = () => PicoExport.isTeensy(P.hardware.board) ? MAX_FRAMES_TEENSY : MAX_FRAMES_ALL;
  $('#frAdd').onclick = () => {
    if (P.sprites[curSprite] && P.sprites[curSprite].frames.length >= maxFrames()) return toast('At most ' + maxFrames() + ' frames per sprite on this board');
    frameOp(s => { s.frames.splice(s._cur + 1, 0, new Array(s.w * s.h).fill(P.transparent)); s._cur++; });
  };
  $('#frCopy').onclick = () => {
    if (P.sprites[curSprite] && P.sprites[curSprite].frames.length >= maxFrames()) return toast('At most ' + maxFrames() + ' frames per sprite on this board');
    frameOp(s => { s.frames.splice(s._cur + 1, 0, s.pixels.slice()); s._cur++; });
  };
  $('#frDel').onclick = () => frameOp(s => { if (s.frames.length < 2) return; s.frames.splice(s._cur, 1); s._cur = Math.min(s._cur, s.frames.length - 1); });
  const moveFrame = (d) => frameOp(s => {
    const j = s._cur + d; if (j < 0 || j >= s.frames.length) return;
    [s.frames[s._cur], s.frames[j]] = [s.frames[j], s.frames[s._cur]]; s._cur = j;
  });
  $('#frLeft').onclick = () => moveFrame(-1);
  $('#frRight').onclick = () => moveFrame(1);
  $('#frFps').onchange = (e) => {
    const s = P.sprites[curSprite]; if (!s) return;
    s.fps = Math.max(1, Math.min(60, Math.round(+e.target.value) || s.fps)); e.target.value = s.fps;
    save(); if (playing) startPlay();
  };
  $('#frOnion').onchange = (e) => { onion = e.target.checked; drawSprite(); };
  function startPlay() {
    clearInterval(playTimer);
    const s = P.sprites[curSprite]; if (!s) return;
    playFrame = 0;
    playTimer = setInterval(() => {
      const s = P.sprites[curSprite];
      if (!s || view !== 'sprite') return;
      playFrame = (playFrame + 1) % s.frames.length;
      drawPreview(s, s.frames[playFrame]);
    }, 1000 / s.fps);
  }
  $('#frPlay').onclick = () => {
    playing = !playing;
    $('#frPlay').textContent = playing ? '■ Stop' : '▶ Play';
    $('#frPlay').classList.toggle('on', playing);
    if (playing) startPlay(); else { clearInterval(playTimer); drawSprite(); }
  };
  // , and . step through frames
  document.addEventListener('keydown', (e) => {
    if (view !== 'sprite' || isTypingAnywhere() || e.ctrlKey || e.metaKey || e.altKey) return;
    const s = P.sprites[curSprite]; if (!s) return;
    if (e.key === ',' || e.key === '.') { e.preventDefault(); gotoFrame(s._cur + (e.key === ',' ? -1 : 1)); }
  });

  function pushUndo(s) {
    if (!undo.has(s)) undo.set(s, []); const u = undo.get(s);
    u.push({ w: s.w, h: s.h, frames: s.frames.map(f => f.slice()), _cur: s._cur, _layer: s._layer,
      layers: s.layers ? s.layers.map(L => ({ name: L.name, hidden: !!L.hidden, frames: L.frames.map(f => f.slice()) })) : undefined });
    if (u.length > 60) u.shift();
  }
  function doUndo() {
    const s = P.sprites[curSprite]; const u = undo.get(s); if (!u || !u.length) return;
    sel = null; selDrag = null;
    const st = u.pop();
    if (!st.layers) delete s.layers;
    Object.assign(s, st); if (!st.layers) delete s.layers;
    save(); renderSpriteEditor(); renderLists();
  }
  function cellAt(ev) {
    const s = P.sprites[curSprite]; const r = sc.getBoundingClientRect();
    const cell = r.width / Math.max(s.w, s.h);
    const x = Math.floor((ev.clientX - r.left) / cell), y = Math.floor((ev.clientY - r.top) / cell);
    return (x >= 0 && y >= 0 && x < s.w && y < s.h) ? [x, y] : null;
  }
  function flood(s, x, y, c) {
    const t = s.pixels[y * s.w + x]; if (t === c) return;
    const st = [[x, y]];
    while (st.length) {
      const [a, b] = st.pop();
      if (a < 0 || b < 0 || a >= s.w || b >= s.h || s.pixels[b * s.w + a] !== t) continue;
      s.pixels[b * s.w + a] = c; st.push([a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]);
    }
  }
  // ------------------------------------------------------------------ select tool
  // sel = { s: sprite, x, y, w, h, float: pixel array or null }. A "floating" selection is lifted
  // pixels being moved around; they land on the sprite when you click elsewhere, change tool, or press Enter.
  let sel = null, selDrag = null, clip = null;
  const cellRaw = (ev) => {
    const s = P.sprites[curSprite]; const r = sc.getBoundingClientRect();
    const cell = r.width / Math.max(s.w, s.h);
    return [Math.floor((ev.clientX - r.left) / cell), Math.floor((ev.clientY - r.top) / cell)];
  };
  const inSel = (x, y) => sel && x >= sel.x && y >= sel.y && x < sel.x + sel.w && y < sel.y + sel.h;
  function selPixels() { // what's inside the selection right now
    if (sel.float) return sel.float.slice();
    const s = sel.s, out = [];
    for (let j = 0; j < sel.h; j++) for (let i = 0; i < sel.w; i++) out.push(s.pixels[(sel.y + j) * s.w + sel.x + i]);
    return out;
  }
  function clearRect() { const s = sel.s; for (let j = 0; j < sel.h; j++) for (let i = 0; i < sel.w; i++) s.pixels[(sel.y + j) * s.w + sel.x + i] = P.transparent; }
  function lift() { if (!sel || sel.float) return; pushUndo(sel.s); sel.float = selPixels(); sel.src = null; clearRect(); }
  // ---- resize handles on the selection box (corners + edges)
  const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  const CURSOR = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };
  function handlePos(h, cell) {
    const x0 = sel.x * cell, y0 = sel.y * cell, x1 = (sel.x + sel.w) * cell, y1 = (sel.y + sel.h) * cell;
    return [h.includes('w') ? x0 : h.includes('e') ? x1 : (x0 + x1) / 2, h.includes('n') ? y0 : h.includes('s') ? y1 : (y0 + y1) / 2];
  }
  const scrK = () => 512 / (sc.getBoundingClientRect().width || 512); // canvas pixels per screen pixel
  function canvasXY(ev) { const r = sc.getBoundingClientRect(); return [(ev.clientX - r.left) * 512 / r.width, (ev.clientY - r.top) * 512 / r.height]; }
  function handleAt(ev) {
    const s = P.sprites[curSprite]; if (!sel || sel.s !== s) return null;
    const cell = 512 / Math.max(s.w, s.h), [px, py] = canvasXY(ev);
    return HANDLES.find(h => { const [hx, hy] = handlePos(h, cell); return Math.abs(px - hx) <= 9 * scrK() && Math.abs(py - hy) <= 9 * scrK(); }) || null;
  }
  function scalePixels(src, w, h) { // nearest-pixel scaling, keeps it crisp
    const out = new Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = src.px[Math.floor(y * src.h / h) * src.w + Math.floor(x * src.w / w)];
    return out;
  }
  function resizeMove(ev) {
    const s = P.sprites[curSprite], cell = 512 / Math.max(s.w, s.h), [px, py] = canvasXY(ev);
    const ex = Math.round(px / cell), ey = Math.round(py / cell), d = selDrag;
    let { x0, y0, x1, y1 } = d;
    if (d.h.includes('w')) x0 = Math.min(ex, x1 - 1);
    if (d.h.includes('e')) x1 = Math.max(ex, x0 + 1);
    if (d.h.includes('n')) y0 = Math.min(ey, y1 - 1);
    if (d.h.includes('s')) y1 = Math.max(ey, y0 + 1);
    const w = Math.min(x1 - x0, 64), h = Math.min(y1 - y0, 64);
    Object.assign(sel, { x: x0, y: y0, w, h, float: scalePixels(sel.src, w, h) });
    drawSprite();
  }
  function commitSel(keep) {
    if (sel && sel.float) {
      const s = sel.s;
      sel.float.forEach((v, k) => {
        const x = sel.x + (k % sel.w), y = sel.y + Math.floor(k / sel.w);
        if (v !== P.transparent && x >= 0 && y >= 0 && x < s.w && y < s.h) s.pixels[y * s.w + x] = v;
      });
      sel.float = null;
      // keep only the part of the box that is still on the sprite
      const x0 = Math.max(0, sel.x), y0 = Math.max(0, sel.y), x1 = Math.min(s.w, sel.x + sel.w), y1 = Math.min(s.h, sel.y + sel.h);
      sel = x1 > x0 && y1 > y0 ? Object.assign(sel, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }) : null;
      save(); renderLists();
    }
    if (!keep) sel = null;
    drawSprite();
  }
  function copySel() { if (!sel) return false; clip = { w: sel.w, h: sel.h, px: selPixels() }; toast('Copied ' + sel.w + '×' + sel.h); return true; }
  function deleteSel() {
    if (!sel) return;
    if (!sel.float) { pushUndo(sel.s); clearRect(); }
    sel = null; save(); renderLists(); drawSprite();
  }
  function pasteSel() {
    const s = P.sprites[curSprite]; if (!clip || !s) return;
    commitSel(false); pushUndo(s);
    sel = { s, x: 0, y: 0, w: clip.w, h: clip.h, float: clip.px.slice() };
    setTool('select'); drawSprite(); toast('Pasted. Drag it into place, then click outside or press Enter.');
  }
  function flipSel(dir) { // flip just the selected area
    lift();
    const f = sel.float.slice();
    sel.src = null;
    sel.float = f.map((_, k) => { const i = k % sel.w, j = Math.floor(k / sel.w); return dir === 'h' ? f[j * sel.w + (sel.w - 1 - i)] : f[(sel.h - 1 - j) * sel.w + i]; });
    drawSprite();
  }
  function selectDown(ev) {
    const s = P.sprites[curSprite]; const [x, y] = cellRaw(ev);
    if (sel && sel.s !== s) sel = null;
    const hnd = handleAt(ev);
    if (hnd) {
      lift();
      if (!sel.src) sel.src = { w: sel.w, h: sel.h, px: sel.float.slice() };
      selDrag = { mode: 'resize', h: hnd, x0: sel.x, y0: sel.y, x1: sel.x + sel.w, y1: sel.y + sel.h };
      drawSprite(); return;
    }
    if (inSel(x, y)) { lift(); selDrag = { mode: 'move', ox: x - sel.x, oy: y - sel.y }; }
    else {
      commitSel(false);
      const cx = Math.max(0, Math.min(s.w - 1, x)), cy = Math.max(0, Math.min(s.h - 1, y));
      selDrag = { mode: 'box', ax: cx, ay: cy, moved: false };
      sel = { s, x: cx, y: cy, w: 1, h: 1, float: null };
    }
    drawSprite();
  }
  function selectMove(ev) {
    if (!selDrag) { // just hovering: show what dragging here would do
      const [x, y] = cellRaw(ev), h = handleAt(ev);
      sc.style.cursor = h ? CURSOR[h] : inSel(x, y) ? 'move' : 'crosshair';
      return;
    }
    if (selDrag.mode === 'resize') { resizeMove(ev); return; }
    const s = P.sprites[curSprite]; const [x, y] = cellRaw(ev);
    if (selDrag.mode === 'move') { sel.x = x - selDrag.ox; sel.y = y - selDrag.oy; }
    else {
      const cx = Math.max(0, Math.min(s.w - 1, x)), cy = Math.max(0, Math.min(s.h - 1, y));
      if (cx !== selDrag.ax || cy !== selDrag.ay) selDrag.moved = true;
      sel.x = Math.min(cx, selDrag.ax); sel.y = Math.min(cy, selDrag.ay);
      sel.w = Math.abs(cx - selDrag.ax) + 1; sel.h = Math.abs(cy - selDrag.ay) + 1;
    }
    drawSprite();
  }
  function selectUp() {
    if (selDrag && selDrag.mode === 'box' && !selDrag.moved) sel = null; // a plain click just deselects
    selDrag = null; drawSprite();
  }
  // keys for the selection: Ctrl+C/X/V/A, Del, Enter/Esc, arrows to nudge
  document.addEventListener('keydown', (e) => {
    if (view !== 'sprite' || running || isTypingAnywhere()) return;
    const s = P.sprites[curSprite]; if (!s) return;
    const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    let done = true;
    if (ctrl && k === 'a') { commitSel(false); sel = { s, x: 0, y: 0, w: s.w, h: s.h, float: null }; setTool('select'); drawSprite(); }
    else if (ctrl && k === 'c') done = copySel();
    else if (ctrl && k === 'x') { if (copySel()) deleteSel(); else done = false; }
    else if (ctrl && k === 'v') { if (clip) pasteSel(); else done = false; }
    else if (sel && (e.key === 'Delete' || e.key === 'Backspace')) deleteSel();
    else if (sel && (e.key === 'Enter' || e.key === 'Escape')) commitSel(false);
    else if (sel && e.key.startsWith('Arrow')) {
      lift();
      sel.x += { ArrowLeft: -1, ArrowRight: 1 }[e.key] || 0; sel.y += { ArrowUp: -1, ArrowDown: 1 }[e.key] || 0;
      drawSprite();
    } else done = false;
    if (done) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  let painting = false, paintColor = 0;
  function applyTool(ev, first) {
    const s = P.sprites[curSprite]; const c = cellAt(ev); if (!c) return;
    const [x, y] = c;
    if (tool === 'pick') { color = s.pixels[y * s.w + x]; setTool('pen'); renderPalette(); painting = false; return; }
    if (tool === 'fill') { if (first) { flood(s, x, y, paintColor); } painting = false; }
    else {
      // mirror drawing: the same pixel on the other side(s) too
      const mr = $('#sprMirror').value, mx = s.w - 1 - x, my = s.h - 1 - y;
      s.pixels[y * s.w + x] = paintColor;
      if (mr === 'h' || mr === 'both') s.pixels[y * s.w + mx] = paintColor;
      if (mr === 'v' || mr === 'both') s.pixels[my * s.w + x] = paintColor;
      if (mr === 'both') s.pixels[my * s.w + mx] = paintColor;
    }
    drawSprite();
  }
  sc.addEventListener('pointerdown', (ev) => {
    const s = P.sprites[curSprite]; if (!s) return;
    sc.setPointerCapture(ev.pointerId);
    if (tool === 'select') { selectDown(ev); return; }
    if (tool === 'hitbox') { const c = cellAt(ev); if (c) { hitDrag = c; s.hit = [c[0], c[1], 1, 1]; drawSprite(); } return; }
    pushUndo(s);
    painting = true;
    paintColor = (tool === 'erase' || ev.button === 2) ? P.transparent : color;
    applyTool(ev, true);
  });
  sc.addEventListener('pointermove', (ev) => {
    if (tool === 'select') { selectMove(ev); return; }
    if (tool === 'hitbox') {
      if (!hitDrag) return;
      const s = P.sprites[curSprite], r = sc.getBoundingClientRect(), cell = r.width / Math.max(s.w, s.h);
      const x = Math.max(0, Math.min(s.w - 1, Math.floor((ev.clientX - r.left) / cell))), y = Math.max(0, Math.min(s.h - 1, Math.floor((ev.clientY - r.top) / cell)));
      s.hit = [Math.min(x, hitDrag[0]), Math.min(y, hitDrag[1]), Math.abs(x - hitDrag[0]) + 1, Math.abs(y - hitDrag[1]) + 1];
      drawSprite(); return;
    }
    if (painting && (tool === 'pen' || tool === 'erase')) applyTool(ev, false);
  });
  const endPaint = () => { if (tool === 'hitbox') { if (hitDrag) { hitDrag = null; save(); } return; } if (tool === 'select') { selectUp(); return; } if (painting) { painting = false; save(); renderLists(); } };
  sc.addEventListener('pointerup', endPaint); sc.addEventListener('pointercancel', endPaint);
  sc.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---- import a PNG: one picture, or a sprite sheet cut into tiles (each tile a sprite, or all of them
  // the frames of one animated sprite). Colours become the nearest palette colour; see-through = transparent.
  let pngImg = null;
  $('#pngFile').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const img = new Image(); img.src = URL.createObjectURL(f);
    try { await img.decode(); } catch (err) { toast('That file is not a picture PiLua can read'); return; }
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0); URL.revokeObjectURL(img.src);
    pngImg = { w: img.width, h: img.height, data: x.getImageData(0, 0, img.width, img.height).data };
    const t = img.width <= 64 && img.height <= 64 ? 0 : img.width % 16 === 0 && img.height % 16 === 0 ? 16 : 8;
    $('#pngName').value = f.name.replace(/\.[^.]*$/, '').replace(/[^A-Za-z0-9_]/g, '_').replace(/^(\d)/, 's$1') || 'pic';
    $('#pngTW').value = t || img.width; $('#pngTH').value = t || img.height;
    $('#pngMode').value = t ? 'sprites' : 'one';
    $('#pngInfo').textContent = f.name + ': ' + img.width + ' × ' + img.height + ' pixels';
    $('#pngModal').hidden = false; pngPreview();
  };
  function pngCut() {
    const tw = Math.max(1, Math.min(64, +$('#pngTW').value || 8)), th = Math.max(1, Math.min(64, +$('#pngTH').value || 8));
    const cols = Math.max(1, Math.floor(pngImg.w / tw)), rows = Math.max(1, Math.floor(pngImg.h / th));
    const pal = P.palette.map(h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
    const near = (r, g, b) => { let best = 0, bd = 1e9; pal.forEach((p, i) => { if (i === P.transparent) return; const d = (p[0] - r) ** 2 * 3 + (p[1] - g) ** 2 * 4 + (p[2] - b) ** 2 * 2; if (d < bd) { bd = d; best = i; } }); return best; };
    const tiles = [];
    for (let ty = 0; ty < rows; ty++) for (let tx = 0; tx < cols; tx++) {
      const px = new Array(tw * th).fill(P.transparent); let any = false;
      for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
        const sx = tx * tw + i, sy = ty * th + j; if (sx >= pngImg.w || sy >= pngImg.h) continue;
        const k = (sy * pngImg.w + sx) * 4, d = pngImg.data;
        if (d[k + 3] >= 128) { px[j * tw + i] = near(d[k], d[k + 1], d[k + 2]); any = true; }
      }
      if (any) tiles.push(px);      // empty tiles of a sheet are skipped
    }
    return { tw, th, tiles };
  }
  function pngPreview() {
    if (!pngImg) return;
    const { tw, th, tiles } = pngCut(), cv = $('#pngCanvas'), n = Math.min(tiles.length, 64);
    const k = Math.max(1, Math.floor(48 / Math.max(tw, th))), per = Math.max(1, Math.floor(480 / (tw * k + 4)));
    cv.width = Math.min(n, per) * (tw * k + 4); cv.height = Math.ceil(n / per) * (th * k + 4) || 1;
    const x = cv.getContext('2d'); x.clearRect(0, 0, cv.width, cv.height);
    tiles.slice(0, n).forEach((px, t) => {
      const ox = (t % per) * (tw * k + 4), oy = Math.floor(t / per) * (th * k + 4);
      px.forEach((c, i) => { if (c === P.transparent) return; x.fillStyle = P.palette[c]; x.fillRect(ox + (i % tw) * k, oy + Math.floor(i / tw) * k, k, k); });
    });
    const mode = $('#pngMode').value;
    $('#pngCount').textContent = tiles.length + ' tile' + (tiles.length === 1 ? '' : 's') + ' of ' + tw + '×' + th +
      (mode === 'one' ? ' → 1 sprite with ' + Math.min(tiles.length, maxFrames()) + ' frame' + (tiles.length === 1 ? '' : 's') : ' → ' + tiles.length + ' sprites') +
      (tiles.length > 64 ? ' (first 64 shown)' : '');
  }
  ['#pngTW', '#pngTH', '#pngMode'].forEach(q => $(q).addEventListener('input', pngPreview));
  $('#pngCancel').onclick = () => { $('#pngModal').hidden = true; pngImg = null; };
  $('#pngGo').onclick = () => {
    if (!pngImg) return;
    const { tw, th, tiles } = pngCut(); if (!tiles.length) { toast('The picture is empty (all see-through)'); return; }
    const base = $('#pngName').value.replace(/[^A-Za-z0-9_]/g, '_') || 'pic';
    const free = (n) => { let k = n, i = 2; while (P.sprites.some(s => s.name === k)) k = n + '_' + i++; return k; };
    if ($('#pngMode').value === 'one') {
      P.sprites.push(prepSprite({ name: free(base), w: tw, h: th, fps: 8, frames: tiles.slice(0, maxFrames()) }));
    } else {
      if (P.sprites.length + tiles.length > 255) { toast('That would be more than 255 sprites'); return; }
      tiles.forEach((px, i) => P.sprites.push(prepSprite({ name: free(tiles.length === 1 ? base : base + '_' + i), w: tw, h: th, fps: 8, frames: [px] })));
    }
    curSprite = P.sprites.length - 1; selected = { kind: 'sprite', obj: P.sprites[curSprite] };
    $('#pngModal').hidden = true; pngImg = null;
    save(); show('sprite'); toast('Imported ' + tiles.length + ' tile' + (tiles.length === 1 ? '' : 's'));
  };

  function addSprite(size = 8) {
    let n = P.sprites.length; while (P.sprites.some(s => s.name === 'sprite' + n)) n++;
    P.sprites.push(prepSprite({ name: 'sprite' + n, w: size, h: size, fps: 8, frames: [new Array(size * size).fill(P.transparent)] }));
    curSprite = P.sprites.length - 1; save();
  }
  $('#addSprite').onclick = () => createSprite();
  $('#sprName').oninput = (e) => {
    const s = P.sprites[curSprite]; const old = s.name; s.name = e.target.value.replace(/[^A-Za-z0-9_\-]/g, '') || 'sprite'; renameInMaps(old, s.name); save(); renderLists(); drawSprite(); renderTabs();
  };
  // resize: stretch=false keeps the drawing as-is (adds empty space / cuts off the right & bottom),
  // stretch=true scales the drawing to the new size (chunky nearest-pixel scaling)
  const MAX_SPR = 64;
  function resizeSprite(nw, nh, stretch) {
    const s = P.sprites[curSprite]; if (!s) return;
    nw = Math.max(1, Math.min(MAX_SPR, Math.round(nw) || s.w)); nh = Math.max(1, Math.min(MAX_SPR, Math.round(nh) || s.h));
    if (nw === s.w && nh === s.h) { renderSpriteEditor(); return; }
    if (sel) commitSel(false);
    pushUndo(s);
    // every frame gets resized the same way, so they stay the same size
    const rs = (frames) => frames.map(src => {
      const px = new Array(nw * nh).fill(P.transparent);
      for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
        if (stretch) px[y * nw + x] = src[Math.floor(y * s.h / nh) * s.w + Math.floor(x * s.w / nw)];
        else if (x < s.w && y < s.h) px[y * nw + x] = src[y * s.w + x];
      }
      return px;
    });
    s.frames = rs(s.frames);
    if (s.layers) for (const L of s.layers) L.frames = rs(L.frames);
    s.w = nw; s.h = nh;
    save(); renderSpriteEditor(); renderLists(); renderTabs();
  }
  $('#sprW').onchange = (e) => resizeSprite(+e.target.value, P.sprites[curSprite].h, false);
  $('#sprH').onchange = (e) => resizeSprite(P.sprites[curSprite].w, +e.target.value, false);
  $('#sprDouble').onclick = () => { const s = P.sprites[curSprite]; if (s.w * 2 > MAX_SPR || s.h * 2 > MAX_SPR) return toast('Sprites can be at most ' + MAX_SPR + '×' + MAX_SPR); resizeSprite(s.w * 2, s.h * 2, true); };
  $('#sprHalf').onclick = () => { const s = P.sprites[curSprite]; if (s.w < 2 || s.h < 2) return; resizeSprite(Math.ceil(s.w / 2), Math.ceil(s.h / 2), true); };
  const xform = (fn) => () => { const s = P.sprites[curSprite]; pushUndo(s); const src = s.pixels.slice(); for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { const [sx, sy] = fn(x, y, s); s.pixels[y * s.w + x] = src[sy * s.w + sx]; } save(); drawSprite(); renderLists(); };
  $('#sprFlipH').onclick = () => sel && sel.s === P.sprites[curSprite] ? flipSel('h') : flipAllH();
  const flipAllH = xform((x, y, s) => [s.w - 1 - x, y]);
  $('#sprFlipV').onclick = () => sel && sel.s === P.sprites[curSprite] ? flipSel('v') : flipAllV();
  const flipAllV = xform((x, y, s) => [x, s.h - 1 - y]);
  $('#sprShiftL').onclick = xform((x, y, s) => [(x + 1) % s.w, y]);
  $('#sprShiftR').onclick = xform((x, y, s) => [(x - 1 + s.w) % s.w, y]);
  $('#sprShiftU').onclick = xform((x, y, s) => [x, (y + 1) % s.h]);
  $('#sprShiftD').onclick = xform((x, y, s) => [x, (y - 1 + s.h) % s.h]);
  $('#sprClear').onclick = () => {
    if (sel && sel.s === P.sprites[curSprite]) { deleteSel(); return; } const s = P.sprites[curSprite]; pushUndo(s); s.pixels.fill(P.transparent); save(); drawSprite(); renderLists(); };
  $('#sprDup').onclick = () => duplicateRes('sprite', P.sprites[curSprite]);
  $('#sprDel').onclick = () => deleteRes('sprite', P.sprites[curSprite]);

  // ------------------------------------------------------------------ map editor
  // A map is a grid of tiles; each cell holds a sprite's name (or null = empty). In Lua:
  // map("level1", x, y) draws it, tile_at("level1", px, py) says which sprite is at a spot.
  let mapTool = 'paint', mapTile = null, mapDown = 0, mapUndo = [], mapLayer = 'back';
  // the layer being painted: the back layer (cells) or the front layer (front: drawn over the player)
  function layerCells(m) {
    if (mapLayer !== 'front') return m.cells;
    if (!m.front || m.front.length !== m.w * m.h) m.front = new Array(m.w * m.h).fill(null);
    return m.front;
  }
  function createMap() {
    const t = 8, w = Math.max(1, Math.floor(P.game.w / t)), h = Math.max(1, Math.floor(P.game.h / t));
    P.maps.push({ name: uniqueName(P.maps, 'level' + (P.maps.length + 1)), w, h, tile: t, cells: new Array(w * h).fill(null) });
    curMap = P.maps.length - 1; selected = { kind: 'map', obj: P.maps[curMap] };
    save(); show('map');
  }
  function renameInMaps(oldName, newName) {
    if (oldName === newName || !P.maps) return;
    if (P.solid) P.solid = P.solid.map(n => n === oldName ? newName : n);
    for (const m of P.maps) for (const L of [m.cells, m.front || []]) for (let i = 0; i < L.length; i++) if (L[i] === oldName) L[i] = newName;
  }
  // a small canvas of a sprite's first frame, at its own pixel size (drawn scaled up)
  const mapThumbs = new Map();
  function sprCanvas(s) {
    const key = s.name + ':' + s.w + 'x' + s.h + ':' + s.frames[0].join('') + ':' + P.palette.join('') + P.transparent;
    const hit = mapThumbs.get(s); if (hit && hit.key === key) return hit.c;
    const c = thumb(s, s.w); mapThumbs.set(s, { key, c }); return c;
  }
  function renderMapEditor() {
    const m = P.maps[curMap]; if (!m) { show('empty'); return; }
    $('#mapW').max = $('#mapH').max = mapMax();
    $('#mapName').value = m.name; $('#mapW').value = m.w; $('#mapH').value = m.h; $('#mapTile').value = String(m.tile || 8);
    if (mapTile && !P.sprites.some(s => s.name === mapTile)) mapTile = null;
    if (!mapTile && P.sprites.length) mapTile = P.sprites[0].name;
    // tile picker
    const tl = $('#mapTiles'); tl.textContent = '';
    if (!P.sprites.length) tl.innerHTML = '<div class="small muted">Make some sprites first: they are the tiles you paint with.</div>';
    for (const s of P.sprites) {
      const b = document.createElement('button');
      b.className = s.name === mapTile && mapTool !== 'erase' ? 'on' : '';
      const c = sprCanvas(s); const cc = document.createElement('canvas'); cc.width = c.width; cc.height = c.height;
      cc.getContext('2d').drawImage(c, 0, 0); cc.style.width = cc.style.height = '24px';
      b.appendChild(cc); const sp = document.createElement('span'); sp.textContent = s.name; b.appendChild(sp);
      const solid = P.solid.includes(s.name);
      b.title = s.name + ' (' + s.w + '×' + s.h + ')' + (solid ? ' - solid' : '');
      if (solid) b.classList.add('solid');
      b.onclick = () => { mapTile = s.name; if (mapTool === 'erase') setMapTool('paint'); renderMapEditor(); };
      tl.appendChild(b);
    }
    // "solid" tick for the chosen tile: solid tiles stop move_and_collide
    const sb = $('#mapSolid');
    sb.hidden = !mapTile;
    $('#mapSolidName').textContent = mapTile || '';
    $('#mapSolidChk').checked = !!mapTile && P.solid.includes(mapTile);
    const ab = autoBase(mapTile);
    $('#mapAutoInfo').textContent = ab ? 'paints the ' + ab + '_0 ... ' + ab + '_15 set' : 'make a set from this tile:';
    $('#mapMakeAuto').hidden = !mapTile || !!ab;
    $$('#mapLayers button').forEach(b => b.classList.toggle('on', b.dataset.ml === mapLayer));
    $('#mapUsage').textContent = 'map("' + m.name + '", 0, 0)   -- draw it\n' +
      (m.front && m.front.some(v => v) ? 'map("' + m.name + '", 0, 0, "front")\n  -- after the player\n' : '') +
      'tile_at("' + m.name + '", x, y)  -- sprite name there\n  (nil = empty)\n' +
      'set_tile("' + m.name + '", x, y, "' + (mapTile || 'coin') + '")\nset_tile("' + m.name + '", x, y, nil)';
    drawMap();
  }
  function mapCellSize(m) {
    const wrap = $('#mapWrap');
    const fit = Math.floor(Math.min((wrap.clientWidth - 24) / m.w, (wrap.clientHeight - 24) / m.h));
    return Math.max(12, Math.min(48, fit || 16));
  }
  function drawMap() {
    const m = P.maps[curMap]; if (!m) return;
    const cs = mapCellSize(m), t = m.tile || 8, cv = $('#mapCanvas');
    cv.width = m.w * cs; cv.height = m.h * cs;
    const ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = P.palette[P.game.border] || '#000'; ctx.fillRect(0, 0, cv.width, cv.height);
    const byName = new Map(P.sprites.map(s => [s.name, s]));
    // both layers; the one not being painted is see-through
    for (const [L, front] of [[m.cells, false], [m.front, true]]) {
      if (!L) continue;
      ctx.globalAlpha = (mapLayer === 'front') === front ? 1 : front ? 0.4 : 0.45;
      for (let r = 0; r < m.h; r++) for (let c = 0; c < m.w; c++) {
        const n = L[r * m.w + c]; if (!n) continue;
        const s = byName.get(n);
        if (!s) { ctx.fillStyle = '#e2473b'; ctx.fillRect(c * cs + cs / 4, r * cs + cs / 4, cs / 2, cs / 2); continue; }   // sprite was deleted
        ctx.drawImage(sprCanvas(s), c * cs, r * cs, s.w / t * cs, s.h / t * cs);
      }
    }
    ctx.globalAlpha = 1;
    if (mapDrag) {
      const [c0, r0, c1, r1] = boxOf(m, mapDrag.a, mapDrag.b);
      ctx.fillStyle = mapTool === 'select' ? 'rgba(76,141,255,.25)' : mapDrag.erase ? 'rgba(226,71,59,.3)' : 'rgba(255,255,255,.2)';
      ctx.fillRect(c0 * cs, r0 * cs, (c1 - c0 + 1) * cs, (r1 - r0 + 1) * cs);
      ctx.strokeStyle = mapTool === 'select' ? '#4c8dff' : '#fff'; ctx.lineWidth = 2;
      ctx.strokeRect(c0 * cs + 1, r0 * cs + 1, (c1 - c0 + 1) * cs - 2, (r1 - r0 + 1) * cs - 2);
    }
    if (mapTool === 'stamp' && mapStamp && mapHover >= 0) {
      const c0 = mapHover % m.w, r0 = (mapHover - c0) / m.w;
      ctx.globalAlpha = 0.6;
      for (let r = 0; r < mapStamp.h; r++) for (let c = 0; c < mapStamp.w; c++) {
        const s = byName.get(mapStamp.cells[r * mapStamp.w + c]); if (!s) continue;
        ctx.drawImage(sprCanvas(s), (c0 + c) * cs, (r0 + r) * cs, s.w / t * cs, s.h / t * cs);
      }
      ctx.globalAlpha = 1; ctx.strokeStyle = '#4c8dff'; ctx.lineWidth = 2;
      ctx.strokeRect(c0 * cs + 1, r0 * cs + 1, mapStamp.w * cs - 2, mapStamp.h * cs - 2);
    }
    if ($('#mapGrid').checked && cs >= 6) {
      ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1; ctx.beginPath();
      for (let c = 0; c <= m.w; c++) { ctx.moveTo(c * cs + 0.5, 0); ctx.lineTo(c * cs + 0.5, cv.height); }
      for (let r = 0; r <= m.h; r++) { ctx.moveTo(0, r * cs + 0.5); ctx.lineTo(cv.width, r * cs + 0.5); }
      ctx.stroke();
      // where the game screen ends (the first screenful)
      ctx.strokeStyle = 'rgba(76,141,255,.7)'; ctx.strokeRect(0.5, 0.5, Math.min(cv.width, P.game.w / t * cs) - 1, Math.min(cv.height, P.game.h / t * cs) - 1);
    }
  }
  function setMapTool(t) { mapTool = t; $$('#mapTools button').forEach(b => b.classList.toggle('on', b.dataset.mt === t)); }
  $$('#mapTools button').forEach(b => b.onclick = () => { setMapTool(b.dataset.mt); renderMapEditor(); });
  function mapCellAt(e) {
    const m = P.maps[curMap], cv = $('#mapCanvas'), r = cv.getBoundingClientRect();
    const c = Math.floor((e.clientX - r.left) / r.width * m.w), w = Math.floor((e.clientY - r.top) / r.height * m.h);
    return (c >= 0 && w >= 0 && c < m.w && w < m.h) ? w * m.w + c : -1;
  }
  // ---- auto-tile: a set of 16 sprites grass_0 ... grass_15, one for each way the neighbours can join
  // (number = 1 if the tile above is the same set, + 2 right, + 4 below, + 8 left)
  const autoBase = (n) => {
    if (!n) return null;
    const mm = /^(.*)_(\d+)$/.exec(n), b = mm ? mm[1] : n;
    return P.sprites.some(s => s.name === b + '_0') && P.sprites.some(s => s.name === b + '_15') ? b : null;
  };
  function autoFix(m, L, cells) {
    if (!$('#mapAuto').checked) return;
    const todo = new Set();
    for (const k of cells) {
      const c = k % m.w, r = (k - c) / m.w;
      todo.add(k); if (c > 0) todo.add(k - 1); if (c < m.w - 1) todo.add(k + 1); if (r > 0) todo.add(k - m.w); if (r < m.h - 1) todo.add(k + m.w);
    }
    for (const k of todo) {
      const b = autoBase(L[k]); if (!b) continue;
      const c = k % m.w, r = (k - c) / m.w;
      const same = (cc, rr) => cc >= 0 && rr >= 0 && cc < m.w && rr < m.h && autoBase(L[rr * m.w + cc]) === b;
      L[k] = b + '_' + ((same(c, r - 1) ? 1 : 0) | (same(c + 1, r) ? 2 : 0) | (same(c, r + 1) ? 4 : 0) | (same(c - 1, r) ? 8 : 0));
    }
  }
  // make grass_0 ... grass_15 from one tile: a copy with a dark edge on every side that has no neighbour
  function makeAutoSet() {
    const base = (mapTile || '').replace(/_\d+$/, ''), src = P.sprites.find(s => s.name === mapTile);
    if (!src) { toast('Pick a tile first'); return; }
    const lum = (h) => parseInt(h.slice(1, 3), 16) * 3 + parseInt(h.slice(3, 5), 16) * 6 + parseInt(h.slice(5, 7), 16);
    const edge = P.palette.map((h, i) => [lum(h), i]).filter(([, i]) => i !== P.transparent).sort((a, b) => a[0] - b[0])[0][1];
    const px0 = src.frames[0];
    let made = 0;
    for (let mask = 0; mask < 16; mask++) {
      const name = base + '_' + mask; if (P.sprites.some(s => s.name === name)) continue;
      const px = px0.slice(), w = src.w, h = src.h;
      for (let i = 0; i < w; i++) { if (!(mask & 1)) px[i] = edge; if (!(mask & 4)) px[(h - 1) * w + i] = edge; }
      for (let j = 0; j < h; j++) { if (!(mask & 8)) px[j * w] = edge; if (!(mask & 2)) px[j * w + w - 1] = edge; }
      P.sprites.push(prepSprite({ name, w, h, fps: src.fps, frames: [px] }));
      if (P.solid.includes(src.name)) P.solid.push(name);
      made++;
    }
    $('#mapAuto').checked = true;
    save(); renderLists(); renderMapEditor();
    toast(made ? 'Made ' + made + ' auto-tile sprites ' + base + '_0 ... ' + base + '_15 (edit them in the sprite editor)' : base + '_0 ... _15 are there already');
  }
  function mapPaint(e) {
    const m = P.maps[curMap]; const i = mapCellAt(e); if (!m || i < 0) return;
    const erase = mapDown === 2 || mapTool === 'erase';
    const v = erase ? null : mapTile;
    if (!erase && !v) { toast('Make a sprite first, then pick it as a tile'); return; }
    const L = layerCells(m);
    if (mapTool === 'fill' && !erase) {
      const from = L[i]; if (from === v) return;
      const st = [i], done = [];
      while (st.length) {
        const k = st.pop(); if (L[k] !== from) continue;
        L[k] = v; done.push(k); const c = k % m.w, r = (k - c) / m.w;
        if (c > 0) st.push(k - 1); if (c < m.w - 1) st.push(k + 1); if (r > 0) st.push(k - m.w); if (r < m.h - 1) st.push(k + m.w);
      }
      autoFix(m, L, done);
    } else if (L[i] === v || (v && autoBase(v) && autoBase(L[i]) === autoBase(v) && $('#mapAuto').checked)) return;
    else { L[i] = v; autoFix(m, L, [i]); }
    drawMap(); save();
  }
  // rectangle and select (copy) tools drag a box; the stamp tool pastes what was copied
  let mapDrag = null, mapStamp = null, mapHover = -1;
  const boxOf = (m, a, b) => { const c0 = a % m.w, r0 = (a - c0) / m.w, c1 = b % m.w, r1 = (b - c1) / m.w; return [Math.min(c0, c1), Math.min(r0, r1), Math.max(c0, c1), Math.max(r0, r1)]; };
  function mapDragEnd() {
    const m = P.maps[curMap], d = mapDrag; mapDrag = null; if (!m || !d) return;
    const [c0, r0, c1, r1] = boxOf(m, d.a, d.b), L = layerCells(m);
    if (mapTool === 'select') {
      const cells = [];
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) cells.push(L[r * m.w + c]);
      mapStamp = { w: c1 - c0 + 1, h: r1 - r0 + 1, cells };
      $('#mapStampBtn').disabled = false;
      setMapTool('stamp'); toast('Copied ' + mapStamp.w + '×' + mapStamp.h + ': click to stamp it (empty cells are left alone)');
      drawMap(); return;
    }
    const v = d.erase ? null : mapTile;
    if (!v && !d.erase) { toast('Make a sprite first, then pick it as a tile'); drawMap(); return; }
    const done = [];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { L[r * m.w + c] = v; done.push(r * m.w + c); }
    autoFix(m, L, done); save(); drawMap();
  }
  function placeStamp(i) {
    const m = P.maps[curMap]; if (!m || !mapStamp || i < 0) return;
    const L = layerCells(m), c0 = i % m.w, r0 = (i - c0) / m.w, done = [];
    for (let r = 0; r < mapStamp.h; r++) for (let c = 0; c < mapStamp.w; c++) {
      const v = mapStamp.cells[r * mapStamp.w + c], cc = c0 + c, rr = r0 + r;
      if (v && cc < m.w && rr < m.h) { L[rr * m.w + cc] = v; done.push(rr * m.w + cc); }
    }
    autoFix(m, L, done); save(); drawMap();
  }
  $('#mapCanvas').addEventListener('mousedown', (e) => {
    const m = P.maps[curMap]; if (!m) return;
    e.preventDefault();
    mapUndo.push({ m, cells: m.cells.slice(), front: m.front ? m.front.slice() : null }); if (mapUndo.length > 50) mapUndo.shift();
    mapDown = e.button === 2 ? 2 : 1;
    const i = mapCellAt(e);
    if ((mapTool === 'rect' || mapTool === 'select') && i >= 0) { mapDrag = { a: i, b: i, erase: mapDown === 2 }; drawMap(); return; }
    if (mapTool === 'stamp' && mapDown === 1) { placeStamp(i); return; }
    mapPaint(e);
  });
  $('#mapCanvas').addEventListener('mousemove', (e) => {
    const i = mapCellAt(e);
    if (mapDrag) { if (i >= 0 && i !== mapDrag.b) { mapDrag.b = i; drawMap(); } return; }
    if (mapTool === 'stamp') { if (i !== mapHover) { mapHover = i; drawMap(); } if (mapDown === 1) placeStamp(i); return; }
    if (mapDown && mapTool !== 'fill') mapPaint(e);
  });
  $('#mapCanvas').addEventListener('mouseleave', () => { if (mapHover >= 0) { mapHover = -1; drawMap(); } });
  window.addEventListener('mouseup', () => { mapDown = 0; if (mapDrag) mapDragEnd(); });
  $('#mapCanvas').addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', (e) => {
    if (view === 'map' && (e.ctrlKey || e.metaKey) && e.key === 'z' && document.activeElement.tagName !== 'INPUT') {
      e.preventDefault(); const u = mapUndo.pop(); if (u) { u.m.cells = u.cells; if (u.front) u.m.front = u.front; else delete u.m.front; save(); drawMap(); }
    }
  });
  window.addEventListener('resize', () => { if (view === 'map') drawMap(); });
  $('#mapGrid').onchange = () => drawMap();
  $('#mapMakeAuto').onclick = () => makeAutoSet();
  $$('#mapLayers button').forEach(b => b.onclick = () => { mapLayer = b.dataset.ml; renderMapEditor(); });
  $('#mapName').oninput = (e) => {
    const m = P.maps[curMap]; if (!m) return;
    const n = e.target.value.replace(/[^A-Za-z0-9_\-]/g, '') || 'map';
    if (P.maps.some(x => x !== m && x.name === n)) return;
    m.name = n; save(); renderLists(); renderTabs(); renderMapEditor();
  };
  // resizing keeps what's already drawn (top-left stays put)
  // a Teensy 4.1 can hold much bigger worlds
  const mapMax = () => PicoExport.isTeensy(P.hardware.board) ? 1000 : 250;
  function resizeMap(w, h) {
    const m = P.maps[curMap]; if (!m) return;
    const mx = mapMax(); w = Math.max(1, Math.min(mx, Math.round(w) || m.w)); h = Math.max(1, Math.min(mx, Math.round(h) || m.h));
    if (w * h > 250 * 250 && !PicoExport.memoryReport(Object.assign({}, P, { maps: P.maps.map(x => x === m ? { w, h } : x) })).ok) toast('That map is too big for the RAM: tick PSRAM in Hardware if your Teensy has it');
    const grow = (old) => {
      const cells = new Array(w * h).fill(null);
      for (let r = 0; r < Math.min(h, m.h); r++) for (let c = 0; c < Math.min(w, m.w); c++) cells[r * w + c] = old[r * m.w + c];
      return cells;
    };
    const cells = grow(m.cells), front = m.front ? grow(m.front) : null;
    m.w = w; m.h = h; m.cells = cells; if (front) m.front = front; save(); renderLists(); renderMapEditor();
  }
  $('#mapW').onchange = (e) => resizeMap(+e.target.value, P.maps[curMap].h);
  $('#mapH').onchange = (e) => resizeMap(P.maps[curMap].w, +e.target.value);
  $('#mapTile').onchange = (e) => { const m = P.maps[curMap]; if (m) { m.tile = +e.target.value; save(); renderLists(); renderMapEditor(); } };
  $('#addMap').onclick = () => createMap();
  $('#mapSolidChk').onchange = (e) => {
    if (!mapTile) return;
    P.solid = P.solid.filter(n => n !== mapTile);
    if (e.target.checked) P.solid.push(mapTile);
    save(); renderMapEditor();
  };
  $('#mapDel').onclick = () => {
    const m = P.maps[curMap]; if (!m) return;
    deleteRes('map', m);
  };

  // ------------------------------------------------------------------ sound editor
  // A sound is a row of steps; each step holds a note name ("C5", "F#4") or null (a rest).
  // In Lua: sfx("jump") plays it once, music("theme") plays it over and over.
  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const SND_ROWS = 25;                          // two octaves and the top C
  let sndOct = 4, sndPlayer = null;
  const rowNote = (r) => { const k = SND_ROWS - 1 - r; return NOTE_NAMES[k % 12] + (sndOct + Math.floor(k / 12)); };
  function noteHzJS(n) {
    const m = /^([A-G])(#?)(\d)$/.exec(n); if (!m) return 0;
    const s = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] ? 1 : 0);
    return 440 * Math.pow(2, (12 * (+m[3] + 1) + s - 69) / 12);
  }
  function createSound() {
    const first = !P.sounds.length;
    const steps = first ? ['C5', 'E5', 'G5', 'C6'] : new Array(16).fill(null);   // the first one: something to hear right away
    P.sounds.push({ name: uniqueName(P.sounds, first ? 'jump' : 'sound' + (P.sounds.length + 1)), steps, ms: first ? 60 : 120, vol: 60 });
    curSound = P.sounds.length - 1; selected = { kind: 'sound', obj: P.sounds[curSound] };
    save(); show('sound');
  }
  // patterns: a sound can have several patterns (A, B, C ...) played in the order you type ("A A B A").
  // a.steps is always the pattern being edited; a.pats holds all of them.
  const PAT = 'ABCDEFGH';
  function sndPats(a) {
    if (!Array.isArray(a.pats) || !a.pats.length) { a.pats = [a.steps]; a.pat = 0; }
    a.pat = Math.max(0, Math.min(a.pats.length - 1, a.pat | 0));
    a.pats[a.pat] = a.steps;
    return a.pats;
  }
  // the whole sound, patterns in order: [[note, pattern index, step], ...]
  function sndSong(a) {
    const pats = sndPats(a), out = [];
    const order = String(a.order || '').toUpperCase().split(/[^A-H]+/).filter(Boolean).map(l => PAT.indexOf(l)).filter(i => i >= 0 && i < pats.length);
    for (const i of (order.length ? order : pats.map((_, k) => k))) pats[i].forEach((n, k) => out.push([n, i, k]));
    return out;
  }
  function renderSoundEditor() {
    const a = P.sounds[curSound]; if (!a) { show('empty'); return; }
    const pats = sndPats(a);
    $('#sndName').value = a.name; $('#sndMs').value = a.ms; $('#sndVol').value = a.vol; $('#sndLen').value = a.steps.length;
    $('#sndOct').value = String(sndOct); $('#sndWave').value = a.wave || 'square';
    const pb = $('#sndPats'); pb.textContent = '';
    pats.forEach((_, i) => {
      const b = document.createElement('button'); b.textContent = PAT[i]; b.className = i === a.pat ? 'on' : '';
      b.title = 'Edit pattern ' + PAT[i] + ' (right click: delete it)';
      b.onclick = () => { sndPats(a); a.pat = i; a.steps = a.pats[i]; save(); renderSoundEditor(); };
      b.oncontextmenu = (e) => {
        e.preventDefault(); if (pats.length < 2 || !confirm('Delete pattern ' + PAT[i] + '?')) return;
        a.pats.splice(i, 1); a.pat = 0; a.steps = a.pats[0]; save(); renderSoundEditor();
      };
      pb.appendChild(b);
    });
    if (pats.length < PAT.length) {
      const b = document.createElement('button'); b.textContent = '+'; b.title = 'New pattern (a copy of this one)';
      b.onclick = () => { sndPats(a); a.pats.push(a.steps.slice()); a.pat = a.pats.length - 1; a.steps = a.pats[a.pat]; if (a.order) a.order += ' ' + PAT[a.pat]; save(); renderSoundEditor(); };
      pb.appendChild(b);
    }
    $('#sndOrder').value = a.order || ''; $('#sndOrder').placeholder = pats.map((_, i) => PAT[i]).join(' ');
    $('#sndOrderBox').hidden = pats.length < 2;
    const song = sndSong(a);
    $('#sndUsage').textContent = 'sfx("' + a.name + '")\n  plays it once\nmusic("' + a.name + '")\n  over and over\nmusic()\n  stops the music\n\n' +
      (pats.length > 1 ? pats.length + ' patterns, ' : '') + song.length + ' steps, ' + (song.length * a.ms / 1000).toFixed(2) + ' s';
    drawSound();
  }
  function drawSound(playing) {
    const a = P.sounds[curSound]; if (!a) return;
    const cv = $('#sndCanvas'), wrap = $('#sndWrap');
    const LBL = 34, cw = Math.max(14, Math.min(28, Math.floor((wrap.clientWidth - LBL - 8) / a.steps.length))), ch = 14;
    cv.width = LBL + cw * a.steps.length; cv.height = ch * SND_ROWS;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#15171d'; ctx.fillRect(0, 0, cv.width, cv.height);
    for (let r = 0; r < SND_ROWS; r++) {
      const n = rowNote(r), black = n.includes('#');
      ctx.fillStyle = black ? '#1b1e26' : '#22262f'; ctx.fillRect(LBL, r * ch, cw * a.steps.length, ch);
      ctx.fillStyle = n[0] === 'C' && !black ? '#cfd6e4' : '#7d8597'; ctx.font = '10px monospace';
      ctx.fillText(n, 3, r * ch + 11);
    }
    for (let c = 0; c < a.steps.length; c += 4) { ctx.fillStyle = 'rgba(255,255,255,.04)'; ctx.fillRect(LBL + c * cw, 0, cw, cv.height); }
    ctx.strokeStyle = 'rgba(255,255,255,.07)';
    for (let c = 0; c <= a.steps.length; c++) { ctx.beginPath(); ctx.moveTo(LBL + c * cw + .5, 0); ctx.lineTo(LBL + c * cw + .5, cv.height); ctx.stroke(); }
    if (playing != null && playing >= 0) { ctx.fillStyle = 'rgba(76,141,255,.25)'; ctx.fillRect(LBL + playing * cw, 0, cw, cv.height); }
    a.steps.forEach((n, c) => {
      if (!n) return;
      let r = -1; for (let k = 0; k < SND_ROWS; k++) if (rowNote(k) === n) r = k;
      // a note outside the octaves shown: a mark at the top (higher) or bottom (lower)
      if (r < 0) { ctx.fillStyle = '#f2902f'; ctx.fillRect(LBL + c * cw + 2, noteHzJS(n) > noteHzJS(rowNote(0)) ? 0 : cv.height - 4, cw - 4, 4); return; }
      ctx.fillStyle = '#5ccf5a'; ctx.fillRect(LBL + c * cw + 2, r * ch + 2, cw - 4, ch - 4);
    });
    cv._g = { LBL, cw, ch };
  }
  function sndCell(ev) {
    const cv = $('#sndCanvas'), g = cv._g, r = cv.getBoundingClientRect();
    if (!g) return null;
    const x = (ev.clientX - r.left) * cv.width / r.width, y = (ev.clientY - r.top) * cv.height / r.height;
    const c = Math.floor((x - g.LBL) / g.cw), row = Math.floor(y / g.ch);
    const a = P.sounds[curSound];
    return a && c >= 0 && c < a.steps.length && row >= 0 && row < SND_ROWS ? [c, row] : null;
  }
  let sndPaint = null;      // while dragging: the note being painted, or '' to erase
  $('#sndCanvas').onmousedown = (ev) => {
    const a = P.sounds[curSound], cell = sndCell(ev); if (!a || !cell) return;
    ev.preventDefault();
    const [c, r] = cell, n = rowNote(r);
    if (ev.button === 2) { sndPaint = ''; a.steps[c] = null; }
    else { sndPaint = a.steps[c] === n ? '' : n; a.steps[c] = sndPaint || null; if (sndPaint) blip(n, a); }
    save(); drawSound();
  };
  $('#sndCanvas').onmousemove = (ev) => {
    if (sndPaint === null) return;
    const a = P.sounds[curSound], cell = sndCell(ev); if (!a || !cell) return;
    const [c, r] = cell; const v = sndPaint === '' ? null : rowNote(r);
    if (a.steps[c] !== v) { a.steps[c] = v; if (v) blip(v, a); save(); drawSound(); }
  };
  window.addEventListener('mouseup', () => { if (sndPaint !== null) { sndPaint = null; renderLists(); renderSoundEditor(); } });
  $('#sndCanvas').oncontextmenu = (e) => e.preventDefault();
  // the editor's own little player (square, triangle, saw or noise - like the game's sound)
  let sndCtx = null, noiseBuf = null;
  function audio() { if (!sndCtx) sndCtx = new (window.AudioContext || window.webkitAudioContext)(); return sndCtx; }
  // one note: returns the node to stop
  function voice(ctx, wave, hz, vol, t0, t1) {
    const g = ctx.createGain(); g.connect(ctx.destination);
    let src;
    if (wave === 'noise') {
      if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
      src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = hz * 2; f.Q.value = 0.7;
      src.connect(f); f.connect(g); g.gain.value = vol / 100 * 0.5;
    } else {
      src = ctx.createOscillator(); src.type = wave === 'saw' ? 'sawtooth' : wave === 'triangle' ? 'triangle' : 'square';
      src.frequency.value = hz; src.connect(g); g.gain.value = vol / 100 * (wave === 'triangle' ? 0.3 : wave === 'saw' ? 0.15 : 0.12);
    }
    src.start(t0); src.stop(t1); return src;
  }
  function blip(n, a) {
    try { const ctx = audio(), t0 = ctx.currentTime; voice(ctx, a.wave, noteHzJS(n), a.vol, t0, t0 + Math.min(0.25, a.ms / 1000)); } catch (e) { }
  }
  function playLabel(on) { $('#sndPlay').textContent = on ? '■ Stop' : '▶ Play'; }
  function stopSound() {
    if (sndPlayer) { clearInterval(sndPlayer.timer); sndPlayer.osc.forEach(o => { try { o.stop(); } catch (e) { } }); sndPlayer = null; }
    playLabel(false); if (view === 'sound') drawSound();
  }
  function playSound() {
    const a = P.sounds[curSound]; if (!a) return;
    if (sndPlayer) return stopSound();
    const ctx = audio(), t0 = ctx.currentTime + 0.05, step = a.ms / 1000, osc = [], song = sndSong(a);
    song.forEach(([n], i) => { if (n) osc.push(voice(ctx, a.wave, noteHzJS(n), a.vol, t0 + i * step, t0 + (i + 1) * step)); });
    const start = performance.now();
    sndPlayer = {
      osc, timer: setInterval(() => {
        const i = Math.floor((performance.now() - start - 50) / a.ms);
        if (i >= song.length) return stopSound();
        const at = song[Math.max(0, i)];
        if (view === 'sound') drawSound(at && at[1] === a.pat ? at[2] : -1);
      }, 30)
    };
    playLabel(true);
  }
  $('#sndPlay').onclick = playSound;
  window.addEventListener('keydown', (e) => {
    if (view === 'sound' && e.code === 'Space' && !/INPUT|SELECT|TEXTAREA|BUTTON/.test(document.activeElement.tagName)) { e.preventDefault(); playSound(); }
  });
  $('#sndClear').onclick = () => { const a = P.sounds[curSound]; if (!a || !confirm('Remove all notes of "' + a.name + '"?')) return; a.steps = a.steps.map(() => null); save(); renderSoundEditor(); };
  $('#sndName').oninput = (e) => {
    const a = P.sounds[curSound]; if (!a) return;
    const n = e.target.value.replace(/[^A-Za-z0-9_\-]/g, '') || 'sound';
    if (P.sounds.some(x => x !== a && x.name === n)) return;
    a.name = n; save(); renderLists(); renderTabs(); renderSoundEditor();
  };
  $('#sndMs').onchange = (e) => { const a = P.sounds[curSound]; if (a) { a.ms = Math.max(20, Math.min(1000, Math.round(+e.target.value) || a.ms)); save(); renderSoundEditor(); } };
  $('#sndVol').onchange = (e) => { const a = P.sounds[curSound]; if (a) { a.vol = Math.max(1, Math.min(100, Math.round(+e.target.value) || a.vol)); save(); renderSoundEditor(); } };
  $('#sndLen').onchange = (e) => {
    const a = P.sounds[curSound]; if (!a) return;
    const n = Math.max(1, Math.min(128, Math.round(+e.target.value) || a.steps.length));
    a.steps = a.steps.slice(0, n).concat(new Array(Math.max(0, n - a.steps.length)).fill(null)); save(); renderLists(); renderSoundEditor();
  };
  $('#sndOct').onchange = (e) => { sndOct = +e.target.value; drawSound(); };
  $('#sndWave').onchange = (e) => { const a = P.sounds[curSound]; if (a) { a.wave = e.target.value; if (a.wave === 'square') delete a.wave; save(); blip(a.steps.find(Boolean) || 'C5', a); } };
  $('#sndOrder').onchange = (e) => { const a = P.sounds[curSound]; if (a) { a.order = e.target.value.toUpperCase().replace(/[^A-H ]/g, ' ').replace(/\s+/g, ' ').trim(); save(); renderSoundEditor(); } };
  $('#addSound').onclick = () => createSound();
  $('#sndDel').onclick = () => {
    const a = P.sounds[curSound]; if (!a) return;
    deleteRes('sound', a);
  };
  window.addEventListener('resize', () => { if (view === 'sound') drawSound(); });

  // ------------------------------------------------------------------ hardware form
  // Pico, ESP32 and Teensy boards use different pin numbers: switching between them puts in that
  // board's usual wiring (screen + buttons). Applying a screen preset keeps an ESP32's / Teensy's pins.
  function useBoardPins(hw, switched) {
    const b = PicoExport.BOARDS[hw.board] || {};
    const fam = PicoExport.familyOf(hw.board);
    const was = hw._family || 'rp2';
    if (b.wiring) {
      if (switched && was === fam && hw._board === hw.board) return;
      Object.assign(hw, b.wiring); hw.buttons = Object.assign({}, b.buttons);
      if (fam === 'esp32') { hw.mouse = ''; hw.mouse_rx = null; }
      // a Teensy reads the mouse on its own USB host port ('usb'), or a bridge board on Serial1's RX (pin 0)
      if (fam === 'mimxrt') hw.mouse_rx = PicoExport.mouseMode(hw) === 'bridge' ? 0 : null;
      if (switched) toast('Pins set to the usual ' + (b.short || hw.board) + ' wiring');
    } else if (switched && was !== 'rp2') {
      Object.assign(hw, PicoExport.PICO_DEFAULTS.wiring); hw.buttons = Object.assign({}, PicoExport.PICO_DEFAULTS.buttons);
      if (PicoExport.mouseMode(hw) === 'bridge') hw.mouse_rx = 1;
      toast('Pins set back to the usual Pico wiring');
    }
    hw._family = fam; hw._board = hw.board;
  }
  function renderHardware() {
    const hw = P.hardware, g = P.game;
    const f = $('#hwForm');
    const num = (label, obj, key, opts = {}) => `<label class="field"><span>${label}</span><input type="number" data-obj="${obj}" data-key="${key}" value="${(obj === 'hw' ? hw : obj === 'btn' ? hw.buttons : g)[key] ?? ''}" ${opts.min !== undefined ? 'min="' + opts.min + '"' : ''} placeholder="${opts.ph || ''}"></label>`;
    const chk = (label, key) => `<label class="field check"><input type="checkbox" data-obj="hw" data-key="${key}" ${hw[key] ? 'checked' : ''}><span>${label}</span></label>`;
    const sel = (label, key, options) => `<label class="field"><span>${label}</span><select data-obj="hw" data-key="${key}">${options.map(([v, t]) => `<option value="${v}" ${String(hw[key]) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
    const mem = PicoExport.memoryReport(P);
    const esp = PicoExport.isEsp32(hw.board), teensy = PicoExport.isTeensy(hw.board), ownPins = esp || teensy;
    f.innerHTML = `
      <h3>Board</h3>
      <div class="grid">
        ${sel('Board', 'board', Object.entries(PicoExport.BOARDS).map(([k, b]) => [k, b.label]))}
        ${teensy ? chk('PSRAM chip soldered under it (8 MB more RAM: bigger maps, more sprites and frames)', 'psram') : ''}
        ${teensy ? chk('Put this game on the SD card (in the Teensy\'s SD slot; its saves go there too)', 'sd') : ''}
      </div>
      ${esp ? `<div class="note">ESP32: your Lua becomes MicroPython for the ESP32 (same engine as the Pico). It needs <b>MicroPython</b> on it:
      plug it in and click <b>Firmware</b> (under the console), PiLua puts it on. <code>button("bootsel")</code> is the board's <b>BOOT</b> button,
      <code>machine.led</code> is the LED on GPIO2, <code>machine.clock_speed</code> can be 80, 160 or 240. Pins 34-39 can't be buttons (no pull-up).</div>` : ''}
      ${teensy ? `<div class="note">Teensy 4.1: your Lua becomes MicroPython for the Teensy (same engine as the Pico, about 4× faster).
      It needs the <b>PiLua Teensy firmware</b> (MicroPython + USB mouse/keyboard): plug it in and click <b>Firmware</b> (under the console),
      PiLua flashes it. Then upload as usual. Pins are the numbers printed on the Teensy.
      The screen's SCK and MOSI are fixed by the SPI bus: SPI0 = <b>13</b> and <b>11</b>, SPI1 = <b>27</b> and <b>26</b>. Pin 12 is SPI0's MISO: don't use it for DC or CS.
      There is no BOOTSEL button; <code>machine.led</code> is the orange LED on pin 13 (only when the screen isn't on SPI0).
      A PSRAM chip soldered under the Teensy is found and used automatically: tick the box above, and maps can be up to 1000×1000 tiles and sprites up to 128 frames
      (without PSRAM too, but then they have to fit in 640 KB).
      The Teensy 4.1's own <b>SD card slot</b> works too (a FAT32 card): tick <b>Put this game on the SD card</b> and the game and its
      <code>save_data</code> live on the card. The Teensy starts the game on the card at power-up.
      For a USB mouse or keyboard, pick <b>USB host port</b> below.</div>` : ''}
      <h3>Display</h3>
      <div class="grid">
        <label class="field" style="grid-column: span 2"><span>Preset (fills in the fields below)</span>
          <select id="hwPreset"><option value="">pick one...</option>${[...new Set(Object.values(PicoExport.DISPLAY_PRESETS).map(p => p.group))].map(grp =>
            (ownPins && grp !== 'Screen modules') ? '' : `<optgroup label="${grp}">` + Object.entries(PicoExport.DISPLAY_PRESETS).filter(([, p]) => p.group === grp).map(([k, p]) => `<option value="${k}" ${hw.preset === k ? 'selected' : ''}>${p.label}</option>`).join('') + '</optgroup>').join('')}</select></label>
        ${sel('Driver chip', 'driver', [['st7789', 'ST7789'], ['st7735', 'ST7735'], ['ili9341', 'ILI9341']])}
        ${num('Display width (px)', 'hw', 'width', { min: 1 })}
        ${num('Display height (px)', 'hw', 'height', { min: 1 })}
        ${sel('Rotation', 'rotation', [[0, '0°'], [1, '90°'], [2, '180°'], [3, '270°']])}
        ${num('Column offset', 'hw', 'offx')}
        ${num('Row offset', 'hw', 'offy')}
        ${chk('Invert colours (most IPS panels)', 'invert')}
        ${chk('BGR colour order', 'bgr')}
        ${chk('Mirror (text comes out backwards)', 'mirror')}
      </div>
      <div class="note">On the board: text <b>backwards</b> → tick Mirror. <b>Upside down</b> → Rotation 180°. <b>Colours inverted</b> (black looks white) → flip "Invert colours". <b>Red and blue swapped</b> → flip "BGR colour order".</div>
      <h3>SPI wiring (${teensy ? 'Teensy pin numbers' : 'GPIO numbers'})</h3>
      <div class="grid">
        ${sel('SPI bus', 'spi', esp ? [[1, 'SPI1 (HSPI)'], [2, 'SPI2 (VSPI)']] : teensy ? [[0, 'SPI0 (SCK 13, MOSI 11)'], [1, 'SPI1 (SCK 27, MOSI 26)']] : [[0, 'SPI0'], [1, 'SPI1']])}
        ${num('SCK / CLK', 'hw', 'sck')} ${num('MOSI / DIN / SDA', 'hw', 'mosi')} ${num('CS', 'hw', 'cs')} ${num('DC / RS', 'hw', 'dc')}
        ${num('RST (blank = none)', 'hw', 'rst', { ph: 'none' })} ${num('Backlight (blank = none)', 'hw', 'bl', { ph: 'none' })}
        ${num('SPI speed (Hz)', 'hw', 'baud', { min: 1000000 })}
      </div>
      <h3>Buttons (${teensy ? 'pin numbers' : 'GPIO'}, wired to GND; blank = not used)</h3>
      <div class="grid">
        ${['left', 'right', 'up', 'down', 'a', 'b', 'x', 'y'].map(k => num(k.toUpperCase() + (k.length === 1 ? ' button' : ''), 'btn', k, { ph: 'none' })).join('')}
        ${num('Buzzer pin (beep / tune / sfx)', 'hw', 'buzzer', { ph: 'none' })}
        ${num('Music buzzer pin (optional)', 'hw', 'buzzer2', { ph: 'none' })}
      </div>
      <h3>Two-player link (optional)</h3>
      <div class="grid">
        ${teensy ? '' : sel('Link', 'link_mode', [['wire', 'Wires (TX / RX / GND)'], ['wifi', esp ? 'Wi-Fi (ESP-NOW, no router needed)' : 'Wi-Fi (Pico W / Pico 2 W)']])}
        ${hw.link_mode === 'wifi' && !teensy ? `<label class="field"><span>Link group (the same on both boards)</span><input type="text" data-obj="hw" data-key="link_group" value="${String(hw.link_group || '').replace(/[^A-Za-z0-9]/g, '')}" placeholder="game" maxlength="12"></label>` : `
        ${num('Link RX pin', 'hw', 'link_rx', { ph: 'none' })}
        ${esp ? num('Link TX pin', 'hw', 'link_tx', { ph: 'none' }) : teensy ? '' : num('Link TX pin', 'hw', 'link_tx', { ph: 'RX - 1' })}`}
      </div>
      ${hw.link_mode === 'wifi' && !teensy ? `<div class="note">Wi-Fi link: the same <code>link_send</code> / <code>link_recv</code> with no wires. Put the same game with the same <b>link group</b> on both boards.
        ${esp ? 'ESP32 boards talk straight to each other with ESP-NOW (no router, no password, about 100 m).'
          : 'Pico W: the first board switched on makes a little Wi-Fi network called <code>pilua-' + (String(hw.link_group || '').replace(/[^A-Za-z0-9]/g, '') || 'game') + '</code>, the second joins it (a few seconds at the start). It needs the Pico W firmware (RPI_PICO_W), not the plain Pico one.'}
        In the preview, run the game in two PiLua tabs: they are linked to each other.</div>` : `<div class="note">Wire two boards together for <code>link_send</code> / <code>link_recv</code>: this board's <b>TX</b> to the other's <b>RX</b>, <b>RX</b> to the other's <b>TX</b>, and <b>GND</b> to <b>GND</b>.
        ${teensy ? 'Teensy: pick a Serial port by its RX pin (0, 7, 15, 16, 21, 25, 28 or 34); its TX pin is the one printed next to it (1, 8, 14, 17, 20, 24, 29, 35).'
          : esp ? 'ESP32: any two free pins.' : 'Pico: an RX pin of a UART (GP1, 13, 17, 29 or GP5, 9, 21, 25); TX is the pin before it unless you set one. Not the same UART as a mouse bridge.'}
        In the preview, run the game in two PiLua tabs: they are linked to each other.</div>`}
      <h3>Tilt, joystick, vibration (optional)</h3>
      <div class="grid">
        ${num('Tilt sensor SDA pin (MPU6050)', 'hw', 'tilt_sda', { ph: 'none' })}
        ${num('Tilt sensor SCL pin', 'hw', 'tilt_scl', { ph: 'none' })}
        ${num('Joystick X pin (analog)', 'hw', 'joy_x', { ph: 'none' })}
        ${num('Joystick Y pin (analog)', 'hw', 'joy_y', { ph: 'none' })}
        ${num('Vibration motor pin', 'hw', 'vibrate', { ph: 'none' })}
      </div>
      <div class="note"><code>tilt()</code> gives x, y from -1 to 1: an <b>MPU6050</b> board on 3.3V, GND, SDA and SCL.
        <code>joystick()</code> gives x, y from -1 to 1: a thumb stick's VRx / VRy on ${teensy ? 'analog pins (14 - 27, 38 - 41)' : esp ? 'ADC pins (32 - 39 on an ESP32)' : 'GP26, GP27 or GP28'} (+ 3.3V and GND); pushing it also presses the arrow buttons.
        <code>vibrate(ms)</code>: a small motor through an NPN transistor (and a diode across the motor), not straight on the pin.
        In the preview the mouse is the tilt and the arrow keys are the joystick.</div>
      <h3>Touchscreen with a pen (optional)</h3>
      <div class="grid">
        ${sel('Touchscreen', 'touch', [['', 'None'], ['xpt2046', 'Resistive, XPT2046 chip (screens with a pen: T_CLK, T_CS, T_DIN, T_DO)']])}
        ${hw.touch === 'xpt2046' ? `
        ${num('T_CLK pin', 'hw', 'touch_clk', { ph: String(PicoExport.touchPins(hw.board)[0]) })}
        ${num('T_DIN pin', 'hw', 'touch_din', { ph: String(PicoExport.touchPins(hw.board)[1]) })}
        ${num('T_DO pin', 'hw', 'touch_do', { ph: String(PicoExport.touchPins(hw.board)[2]) })}
        ${num('T_CS pin', 'hw', 'touch_cs', { ph: String(PicoExport.touchPins(hw.board)[3]) })}
        ${num('T_IRQ pin (optional)', 'hw', 'touch_irq', { ph: 'none' })}
        <label class="field"><span>&nbsp;</span><button id="touchCal" type="button" title="The board forgets its touch calibration and shows the 4 crosses to tap again">Calibrate the touch again</button></label>
        ${num('Raw X at the left edge (or leave empty)', 'hw', 'touch_x0', { ph: 'auto' })}
        ${num('Raw X at the right edge', 'hw', 'touch_x1', { ph: 'auto' })}
        ${num('Raw Y at the top edge', 'hw', 'touch_y0', { ph: 'auto' })}
        ${num('Raw Y at the bottom edge', 'hw', 'touch_y1', { ph: 'auto' })}
        ${chk('Swap X and Y (only with numbers typed in)', 'touch_swap')}` : ''}
      </div>
      ${hw.touch === 'xpt2046' ? `<div class="note">Wire the screen's touch pins to free pins of their own (not the screen's SCK / MOSI): <b>T_CLK</b>, <b>T_DIN</b>, <b>T_DO</b>, <b>T_CS</b> (and <b>T_IRQ</b> if you like). The pen then works as the mouse:
        it moves the pointer and pressing is the left click, so <code>mouse_x()</code>, <code>mouse_y()</code> and <code>mouse_pressed()</code> work. <code>touch()</code> gives x, y, down.
        <b>Lining up the pen:</b> the first time the game starts, the board shows 4 crosses: tap each one with the pen. The board keeps the result (also for other games), even when the touch layer is flipped or turned.
        To do it again: <b>Calibrate the touch again</b> (board plugged in), or call <code>touch_calibrate()</code> from your game. You can also type the numbers yourself (from <code>print(touch_raw())</code> at each edge).
        <code>touch_button("a", x, y, w, h, "JUMP")</code> in <code>_draw</code> puts a button on the screen that presses A. In the preview, the mouse, a finger or a pen on the game is the touch.</div>` : ''}
      ${esp ? '' : `<h3>Wi-Fi module (optional)</h3>
      <div class="grid">
        ${sel('Wi-Fi module', 'wifi', [['', 'None'], ['esp01', 'ESP-01 / ESP-01S (ESP8266, AT firmware)']])}
        ${hw.wifi === 'esp01' ? `
        ${num('RX pin (wired to the ESP-01\'s TX)', 'hw', 'wifi_rx', { ph: teensy ? '7' : '5' })}
        ${teensy ? '' : num('TX pin (wired to the ESP-01\'s RX)', 'hw', 'wifi_tx', { ph: 'RX - 1' })}
        ${num('EN pin (optional, blank = EN on 3.3V)', 'hw', 'wifi_en', { ph: 'none' })}
        <label class="field"><span>Network name</span><input type="text" data-obj="hw" data-key="wifi_name" value="${String(hw.wifi_name || '').replace(/["<>&]/g, '')}" placeholder="PiLua" maxlength="31"></label>
        <label class="field"><span>Password (8+ letters, empty = open)</span><input type="text" data-obj="hw" data-key="wifi_pass" value="${String(hw.wifi_pass || '').replace(/["<>&]/g, '')}" placeholder="none" maxlength="63"></label>` : ''}
      </div>
      ${hw.wifi === 'esp01' ? `<div class="note">ESP-01 wiring: <b>VCC</b> → 3.3V (not 5V, and not a GPIO: it needs up to 300 mA), <b>EN</b> → 3.3V or the EN pin above
        (then PiLua switches the ESP-01 on and resets it at every start; its <b>RST</b> can go on the same pin), <b>GND</b> → GND, its <b>TX</b> → the RX pin above, its <b>RX</b> → ${teensy ? 'the TX pin printed next to it on the Teensy' : 'the TX pin (the one before RX unless you set it)'}.
        ${teensy ? 'Teensy: a Serial RX pin (0, 7, 15, 16, 21, 25, 28 or 34).' : 'Pico: an RX pin of a UART (GP1, 13, 17, 29 or GP5, 9, 21, 25), not the same UART as the link or a mouse bridge.'}
        When the game starts, the ESP-01 makes the Wi-Fi network <b>${String(hw.wifi_name || 'PiLua').replace(/["<>&]/g, '')}</b>. Join it with a phone or PC and open <b>http://192.168.4.1</b> in a browser: a page with a text box and Send (no app needed; TCP / telnet apps can use port 80 too).
        <code>wifi_recv()</code> gives each line sent from there, <code>wifi_send(text)</code> shows a line on everyone's page, <code>wifi_clients()</code> is how many are connected.
        If it keeps restarting, give the ESP-01 its own 3.3V regulator or a big capacitor (100 µF+) across VCC and GND. In the preview nobody is connected, and <code>wifi_send</code> shows in the console.</div>` : ''}`}
      ${esp ? '' : `<h3>USB mouse (optional)</h3>
      <div class="grid">
        ${sel('Mouse', 'mouse', [['', 'No mouse'], ['usb', teensy ? 'USB host port: mouse + keyboard (PiLua Teensy firmware)' : 'Wired to this board (PiLua mouse firmware)'], ['bridge', 'Through a bridge board (UART)']])}
        ${PicoExport.mouseMode(hw) === 'usb' && !teensy ? num('Mouse D+ pin (D− = next pin)', 'hw', 'mouse_dp', { ph: '26' }) : ''}
        ${PicoExport.mouseMode(hw) === 'bridge' ? num('Bridge RX pin', 'hw', 'mouse_rx', { ph: teensy ? '0' : '1' }) : ''}
      </div>
      ${PicoExport.mouseMode(hw) === 'usb' && teensy ? `<div class="note">Wire a USB-A socket to the Teensy's 5-pin <b>USB host</b> header
      (next to the Ethernet chip): <b>5V</b> → VBUS, <b>D−</b> → D−, <b>D+</b> → D+, <b>GND</b> → GND (or use a ready-made Teensy USB host cable).
      A hub works too, for a mouse <i>and</i> a keyboard. Flash the <b>PiLua Teensy firmware</b> (<code>firmware/pilua-mouse-teensy41.hex</code>)
      with the Teensy Loader instead of plain MicroPython. Keyboard keys work like in the preview: arrows, Z X A S and Space.</div>` : ''}
      ${PicoExport.mouseMode(hw) === 'usb' && !teensy ? `<div class="note">USB-A socket: <b>D+</b> → GP${hw.mouse_dp ?? 26}, <b>D−</b> → GP${(hw.mouse_dp ?? 26) + 1},
      <b>VBUS</b> → VBUS (5V), <b>GND</b> → GND. Normal MicroPython can't read a USB mouse: flash the <b>PiLua mouse firmware</b>
      (<code>firmware/pilua-mouse-rp2040.uf2</code>) instead. The Pico then runs at 120 MHz, and <code>machine.clock_speed</code> can't change it.</div>` : ''}
      ${PicoExport.mouseMode(hw) === 'bridge' ? `<div class="note">The mouse plugs into a second RP2040 board running
      <code>mouse_bridge/code.py</code> (CircuitPython). Wire its <b>GP0 (TX)</b> to this pin and <b>GND</b> to GND.
      ${teensy ? 'Use a Teensy RX pin: <b>0</b> (Serial1), 7, 15, 16, 21, 25, 28 or 34.' : 'Use a UART RX pin: <b>GP1</b>, 13, 17 or 29 (UART0), or 5, 9, 21, 25 (UART1).'}</div>` : ''}
      <div class="note">In the preview, your PC mouse over the screen is the mouse.</div>`}
      <h3>Game</h3>
      <div class="grid">
        <label class="field"><span>Pixel scale</span><select data-obj="game" data-key="scale">${[1, 2, 3, 4].map(s => `<option value="${s}" ${(g.scale || 1) === s ? 'selected' : ''}>${s}× (each game pixel = ${s}×${s} screen pixels)</option>`).join('')}</select></label>
        ${num('Game width (px)', 'game', 'w', { min: 8 })}
        ${num('Game height (px)', 'game', 'h', { min: 8 })}
        <label class="field"><span>&nbsp;</span><button id="fitGame" type="button">Fit to screen</button></label>
        <label class="field"><span>&nbsp;</span><button id="screenTest" type="button" title="Show a test picture on the board's screen with these settings">Test the screen</button></label>
        ${num('Frames per second', 'game', 'fps', { min: 1 })}
        ${num('Border colour (0-15)', 'game', 'border', { min: 0 })}
      </div>
      <div class="note ${mem.ok ? '' : 'warn'}">
        Frame buffer: <b>${mem.fbKB.toFixed(1)} KB</b> · sprites: <b>${mem.sprKB.toFixed(1)} KB</b>${mem.mapKB >= 1 ? ' · maps: <b>' + mem.mapKB.toFixed(0) + ' KB</b>' : ''} · usable RAM on this board ≈ <b>${mem.heap} KB</b>.
        ${mem.ok ? 'Plenty of room.' : 'Tight squeeze. Make the game smaller or use a board with more RAM.'}
        The game is ${g.w}×${g.h} pixels, shown as ${g.w * (g.scale || 1)}×${g.h * (g.scale || 1)} on the ${hw.width}×${hw.height} display. 2× scale fills the screen with chunky pixels and runs faster than a full-size game.
      </div>
      <div class="note">Speed, the board LED, screen brightness and pins are set from your Lua code, e.g. <code>machine.clock_speed = 250</code>. See Help → API docs → Pico hardware.</div>
      <div class="note">Firmware: flash <b>MicroPython 1.20 or newer</b> for your board (from micropython.org) before uploading. Uploading needs Chrome or Edge.</div>`;
    f.querySelectorAll('[data-obj]').forEach(inp => {
      inp.onchange = () => {
        const obj = inp.dataset.obj === 'hw' ? hw : inp.dataset.obj === 'btn' ? hw.buttons : g;
        const k = inp.dataset.key;
        let v;
        if (inp.type === 'checkbox') v = inp.checked;
        else if (inp.type === 'number') v = inp.value === '' ? null : Math.round(+inp.value);
        else v = /^\d+$/.test(inp.value) && !/^wifi_(name|pass)$/.test(inp.dataset.key) ? +inp.value : inp.value;
        if (inp.dataset.obj === 'game' && v === null) return;
        obj[k] = v;
        if (inp.dataset.obj === 'hw' && k !== 'board' && k !== 'overclock' && !k.startsWith('mouse') && !k.startsWith('link') && !k.startsWith('wifi')) hw.preset = '';
        if (k === 'link_group') obj[k] = String(v).replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
        if (k === 'board') useBoardPins(hw, true);
        // the Teensy's SPI buses have fixed clock and data pins
        if (k === 'spi' && PicoExport.isTeensy(hw.board)) Object.assign(hw, v === 1 ? { sck: 27, mosi: 26 } : { sck: 13, mosi: 11 });
        if (k === 'mouse' && v === 'bridge' && hw.mouse_rx == null) hw.mouse_rx = PicoExport.isTeensy(hw.board) ? 0 : 1;
        if (inp.dataset.obj === 'game') { if (k === 'scale') fitGame(true); else clampGame(); }
        save(); renderHardware(); screenChanged();
      };
    });
    $('#hwPreset').onchange = (e) => {
      const p = PicoExport.DISPLAY_PRESETS[e.target.value]; if (!p) return;
      Object.assign(hw, JSON.parse(JSON.stringify(p)), { preset: e.target.value });
      useBoardPins(hw, false);   // an ESP32 keeps its own pins (the preset's pins are for a Pico)
      fitGame(false); // new screen: fill it
      save(); renderHardware(); screenChanged();
    };
    $('#fitGame').onclick = () => { fitGame(false); save(); renderHardware(); screenChanged(); };
    if ($('#touchCal')) $('#touchCal').onclick = async () => {
      if (uploading) return;
      if (!serial.supported) { log('This browser cannot talk to USB devices. Use Microsoft Edge or Chrome.', 'err'); return; }
      if (!(await ensureConnected())) return;
      try {
        await serial.withRaw(() => serial.exec("import os\nfor _n in ('/touch_cal.json', '/flash/touch_cal.json'):\n try:\n  os.remove(_n)\n except OSError:\n  pass"));
        log('touch calibration cleared: the board restarts and shows 4 crosses. Tap each one with the pen.', 'ok');
      } catch (e) { log('could not reach the board: ' + e.message, 'err'); }
    };
    $('#screenTest').onclick = async () => {
      if (uploading) return;
      if (!serial.supported) { log('This browser cannot talk to USB devices. Use Microsoft Edge or Chrome.', 'err'); return; }
      if (!(await ensureConnected())) return;
      uploading = true;
      log('screen test: a test picture shows for 12 seconds...', 'info');
      try {
        const files = PicoExport.buildFiles(P).filter(f => /^pge(_\d+)?\.py$/.test(f.name));
        const cfg = Object.assign(PicoExport.hwConfig(P), { sprites: null, touch: null });
        await serial.screenTest(cfg, files, (m) => log(m, 'info'));
        log('check the picture on the board:', 'ok');
        log('- "TOP" should be in the top-left corner, readable, with the arrow pointing right.', 'info');
        log('  text backwards -> tick Mirror.  upside down -> Rotation 180.  on its side -> Rotation 90 or 270.', 'info');
        log('- the bars should be RED, GREEN, BLUE in that order. red and blue swapped -> flip "BGR colour order".', 'info');
        log('- the background should be black. white/bright background -> flip "Invert colours".', 'info');
        log('- nothing at all, or the picture shifted -> another preset, the offsets or the pins.', 'info');
      } catch (e) { log('screen test failed: ' + e.message, 'err'); }
      finally { uploading = false; }
    };
  }
  // keep the scaled game inside the display
  function clampGame() {
    const g = P.game, hw = P.hardware, s = g.scale || 1;
    g.w = Math.max(8, Math.min(g.w, Math.floor(hw.width / s)));
    g.h = Math.max(8, Math.min(g.h, Math.floor(hw.height / s)));
  }
  // onlyShrink: just make it fit; otherwise grow it to use the whole display
  function fitGame(onlyShrink) {
    const g = P.game, hw = P.hardware, s = g.scale || 1;
    if (onlyShrink) { clampGame(); return; }
    g.w = Math.floor(hw.width / s); g.h = Math.floor(hw.height / s);
  }

  // ------------------------------------------------------------------ python view
  let pyFile = 'main.py';
  function renderPython() {
    let txt;
    if (pyFile === 'main.py') {
      try { txt = PicoExport.buildGamePy(P) + '\n# ---- main.py (starts the screen, then the game above) ----\n' + PicoExport.buildMainPy(P); }
      catch (e) { txt = '# Cannot convert yet - fix this Lua error first:\n# ' + e.message; }
    } else txt = PicoRuntimePy.build();
    pyEditor.setValue(txt);
    setTimeout(() => pyEditor.refresh(), 0);
  }
  $$('#pyTabs button').forEach(b => b.onclick = () => { pyFile = b.dataset.file; $$('#pyTabs button').forEach(x => x.classList.toggle('on', x === b)); renderPython(); });

  // ------------------------------------------------------------------ preview
  const screen = $('#screen'), gctx = screen.getContext('2d');
  let machine = null, game = null, raf = 0, running = false, posTable = [], zoomCanvas = null;
  // machine.led / machine.backlight shown in the preview
  function setHw(k, v) {
    if (k === 'led') $('#ledDot').classList.toggle('on', !!v);
    if (k === 'neopixel') {
      // neopixel(...) colours the same dot (like the RGB LED on a YD-RP2040)
      const d = $('#ledDot');
      d.style.background = v || '';
      d.style.boxShadow = v ? '0 0 8px ' + v : '';
    }
    if (k === 'backlight') screen.style.filter = v >= 100 ? '' : 'brightness(' + Math.max(0.05, v / 100) + ')';
  }
  function screenChanged() { if (running) runGame(); else setupScreen(); }
  // the preview shows the whole display (border included) at the same proportions as the real screen
  // preview zoom: - / + buttons, Ctrl + mouse wheel over the screen, double-click for 2x.
  // Zooming in makes the right-hand panel wider (up to 70% of the window), then it scrolls.
  const ZOOMS = [0.5, 0.75, 1, 1.5, 2, 3, 4];
  let previewZoom = 1;
  try { previewZoom = ZOOMS.includes(+localStorage.getItem('pilua.previewZoom')) ? +localStorage.getItem('pilua.previewZoom') : 1; } catch (e) { }
  function setPreviewZoom(z) {
    previewZoom = z;
    try { localStorage.setItem('pilua.previewZoom', z); } catch (e) { }
    $('#zoomLabel').textContent = Math.round(z * 100) + '%';
    setupScreen();
  }
  const zoomStep = (d) => setPreviewZoom(ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(previewZoom) + d))]);
  $('#zoomIn').onclick = () => zoomStep(1);
  $('#zoomOut').onclick = () => zoomStep(-1);
  $('.screen-wrap').addEventListener('wheel', (e) => { if (e.ctrlKey) { e.preventDefault(); zoomStep(e.deltaY < 0 ? 1 : -1); } }, { passive: false });
  $('#screen').addEventListener('dblclick', () => setPreviewZoom(previewZoom === 2 ? 1 : 2));
  $('#zoomLabel').textContent = Math.round(previewZoom * 100) + '%';
  function setupScreen() {
    const hw = P.hardware, s = P.game.scale || 1;
    screen.width = P.game.w; screen.height = P.game.h;
    const k = 340 * previewZoom / Math.max(hw.width, hw.height);
    // make room for a bigger preview by widening the right-hand panel
    const need = Math.round(hw.width * k) + 52;
    $('.layout').style.gridTemplateColumns = '230px 1fr ' + Math.max(380, Math.min(need, Math.round(innerWidth * 0.7))) + 'px';
    const lcd = $('#lcd');
    lcd.style.width = Math.round(hw.width * k) + 'px'; lcd.style.height = Math.round(hw.height * k) + 'px';
    lcd.style.background = P.palette[P.game.border] || '#000';
    screen.style.width = (P.game.w * s * k) + 'px'; screen.style.height = (P.game.h * s * k) + 'px';
    gctx.fillStyle = P.palette[P.game.border] || '#000'; gctx.fillRect(0, 0, screen.width, screen.height);
  }
  const KEYMAP = { ArrowLeft: 0, ArrowRight: 1, ArrowUp: 2, ArrowDown: 3, KeyZ: 4, KeyX: 5, KeyA: 6, KeyS: 7, Space: 8 };   // Space = the Pico's BOOTSEL button
  window.addEventListener('keydown', (e) => {
    if (e.key === 'F5') { e.preventDefault(); runGame(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); saveFile(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key === 'z' && view === 'sprite' && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); doUndo(); return; }
    if (view === 'sprite' && document.activeElement.tagName !== 'INPUT' && !running) {
      const t = { b: 'pen', e: 'erase', f: 'fill', i: 'pick', s: 'select', m: 'select', h: 'hitbox' }[e.key]; if (t && !e.ctrlKey && !e.metaKey) setTool(t);
    }
    if (running && e.code in KEYMAP && !isTyping()) { machine.keys |= 1 << KEYMAP[e.code]; e.preventDefault(); }
  });
  window.addEventListener('keyup', (e) => { if (machine && e.code in KEYMAP) machine.keys &= ~(1 << KEYMAP[e.code]); });
  window.addEventListener('blur', () => { if (machine) { machine.keys = 0; machine.mkeys = 0; } });
  // live readout under the preview: where the game thinks the mouse is, which buttons it sees held,
  // the wheel, and whether the game has read the mouse at all (so you can tell your mouse code works)
  let wheelFlash = 0;
  function showMouseInfo() {
    const m = machine; if (!m) return;
    const over = screen.matches(':hover');
    $('#miPos').textContent = 'x ' + m.mx + '  y ' + m.my + (over ? '' : ' (off)');
    $('#miL').classList.toggle('on', !!(m.mnow & 1));
    $('#miR').classList.toggle('on', !!(m.mnow & 2));
    $('#miM').classList.toggle('on', !!(m.mnow & 4));
    if (m.mwheel) { wheelFlash = 12; $('#miWheel').textContent = 'wheel ' + (m.mwheel > 0 ? '+' : '') + m.mwheel; }
    else if (wheelFlash > 0 && --wheelFlash === 0) $('#miWheel').textContent = 'wheel 0';
    $('#miWheel').classList.toggle('on', wheelFlash > 0);
    const u = $('#miUsed');
    u.textContent = m.mused ? '✓ your game reads the mouse' : "your game doesn't read the mouse";
    u.className = 'mused ' + (m.mused ? 'yes' : 'no');
  }
  // mouse_x() / mouse_y() / mouse_button(): the PC mouse over the preview screen stands in for the USB mouse
  const MOUSEBIT = { 0: 1, 2: 2, 1: 4 }; // browser button -> left / right / middle bit
  function mouseToGame(e) {
    const r = screen.getBoundingClientRect(), W = P.game.w, H = P.game.h;
    let x = (e.clientX - r.left) * W / r.width, y = (e.clientY - r.top) * H / r.height;
    const z = machine.zoom || 1;
    if (z > 1.01) { // zoomed in: undo the zoom exactly like the preview draws it
      const rw = W / z, rh = H / z;
      x = Math.floor(Math.min(Math.max(machine.zx - rw / 2, 0), W - rw)) + x / z;
      y = Math.floor(Math.min(Math.max(machine.zy - rh / 2, 0), H - rh)) + y / z;
    }
    machine.mouseMove(x, y);
  }
  window.addEventListener('pointermove', (e) => { if (running && machine) mouseToGame(e); });
  screen.style.touchAction = 'none';   // a pen or finger on the game is the mouse (not scrolling)
  screen.addEventListener('pointerdown', (e) => {
    if (!running || !machine || !(e.button in MOUSEBIT)) return;
    e.preventDefault(); mouseToGame(e);
    machine.mkeys |= MOUSEBIT[e.button]; machine.mclick |= MOUSEBIT[e.button];
  });
  const mUp = (e) => { if (machine && e.button in MOUSEBIT) machine.mkeys &= ~MOUSEBIT[e.button]; };
  window.addEventListener('pointerup', mUp);
  window.addEventListener('pointercancel', (e) => { if (machine) machine.mkeys &= ~1; });
  screen.addEventListener('contextmenu', (e) => { if (running) e.preventDefault(); });
  // mouse_wheel(): one step per wheel notch, up = +1 (touchpads: every ~50 px of scrolling)
  let wheelPx = 0;
  screen.addEventListener('wheel', (e) => {
    if (!running || !machine) return;
    e.preventDefault();
    if (e.deltaMode !== 0) { machine.macc -= Math.sign(e.deltaY); return; }
    wheelPx += e.deltaY;
    while (Math.abs(wheelPx) >= 50) { machine.macc -= Math.sign(wheelPx); wheelPx -= Math.sign(wheelPx) * 50; }
  }, { passive: false });
  const isTyping = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || (a.closest && a.closest('.CodeMirror'))); };

  function luaWhere(e) {
    if (e instanceof LuaParser.LuaError) return { file: e.file, line: e.line, msg: e.luaMsg };
    const pos = posTable[PicoRuntimeJS.RT.$G.l];
    return pos ? { file: pos[0], line: pos[1], msg: e.message } : { msg: e.message };
  }
  function reportError(e, phase) {
    const w = luaWhere(e);
    let msg = w.msg;
    if (e instanceof RangeError) msg = 'stack overflow (a function keeps calling itself?)';
    if (e instanceof ReferenceError) msg = msg.replace(/^(\w+) is not defined$/, (m, n) => "undefined variable '" + n.replace(/_$/, '') + "'");
    // say it in plain English (friendly.js), and keep the real Lua message underneath
    const si = w.file ? P.scripts.findIndex(s => s.name + '.lua' === w.file) : -1;
    let fr = null;
    try {
      fr = PFFriendly.explain(msg, {
        line: si >= 0 ? (P.scripts[si].code.split('\n')[w.line - 1] || '') : '',
        code: P.scripts.map(s => s.code).join('\n'),
        api: Transpiler.API, sprites: P.sprites.map(s => s.name), maps: (P.maps || []).map(m => m.name),
        valueOf: (n) => game && game.$get ? { known: true, value: game.$get(n) } : null,
      });
    } catch (x) { fr = null; }
    const line = (fr && fr.line) || w.line;
    if (fr) {
      const plain = (t) => t.replace(/`/g, '"');
      log('Oops! ' + (w.file ? '(' + w.file + ', line ' + line + ') ' : '') + plain(fr.text), 'err');
      if (fr.tip) log('   try:  ' + fr.tip.replace(/\n/g, '\n         '), 'tip');
      log('   (' + (phase ? phase + ' error' : 'error') + ': ' + msg + ')', 'dim');
    } else log((phase ? phase + ' error' : 'Error') + (w.file ? ' in ' + w.file + ':' + w.line : '') + ': ' + msg, 'err');
    if (si >= 0 && P.scripts[si].graph) {
      const sc = P.scripts[si];
      if (P.scripts[curScript] !== sc || view !== 'script') openScript(si);
      const text = fr ? fr.text.replace(/`/g, '"') + (fr.tip ? '\ntry: ' + fr.tip : '') : msg;
      setTimeout(() => {
        if (!PFGraph.markError(line, text)) log('   (in the Lua made from the nodes, line ' + line + ')', 'dim');
        const row = $('#bluaCode').children[line - 1];
        $$('#bluaCode .bad').forEach(e => e.classList.remove('bad'));
        if (row) row.classList.add('bad');
      }, 30);
    } else if (si >= 0) {
      openScript(si, line);
      // a box under the line, in the code, saying what is wrong
      if (hasCM) setTimeout(() => {
        if (curScript !== si) return;
        const el = document.createElement('div');
        el.className = 'errbox';
        const html = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/`([^`]+)`/g, '<code>$1</code>');
        el.innerHTML = '<b>Oops!</b> ' + (fr ? html(fr.text) : html(msg)) +
          (fr && fr.tip ? '<div class="errtip">try: <code>' + html(fr.tip) + '</code></div>' : '') +
          (fr ? '<div class="errlua">Lua says: ' + html(msg) + '</div>' : '');
        clearErrBox();
        errBox = editor.addLineWidget(Math.max(0, line - 1), el, { coverGutter: false, noHScroll: true });
      }, 30);
    }
  }

  function spriteData() {
    return P.sprites.map(s => ({ name: s.name, w: s.w, h: s.h, fps: s.fps, hit: PicoExport.hitOf(s), frames: s.frames.map(f => Uint8Array.from(f)) }));
  }

  function runGame() {
    stopGame(true);
    setupScreen();
    clearErrLine();
    let compiled;
    try {
      const r = Transpiler.toJS(PicoExport.scriptsOf(P));
      posTable = r.posTable;
      compiled = PicoRuntimeJS.compileGame(r.code);
    } catch (e) { reportError(e, 'Compile'); return; }
    setHw('led', false); setHw('backlight', 100); setHw('neopixel', null);
    machine = new PicoRuntimeJS.Machine({
      w: P.game.w, h: P.game.h, palette: P.palette, transparent: P.transparent, sprites: spriteData(), log: (m) => log(m),
      clock: PicoExport.isTeensy(P.hardware.board) ? 600 : PicoExport.isEsp32(P.hardware.board) ? 240 : P.hardware.board === 'pico2' ? 150 : 125, onHw: setHw, saveName: P.name,
    });
    const rgb = machine.palette;
    const img = gctx.createImageData(P.game.w, P.game.h);
    const G = PicoRuntimeJS.RT.$G;
    try {
      G.c = 0; const g = compiled(machine.api, PicoRuntimeJS.RT);
      // _init/_update/_draw, or microStudio-style init/update/draw
      game = { _init: g._init || g.init, _update: g._update || g.update, _draw: g._draw || g.draw, $get: g.$get };
      if (game._init) { G.c = 0; game._init(); }
    }
    catch (e) { reportError(e, 'Runtime'); return; }
    if (!game._update && !game._draw) log('note: add function _update() and/or function _draw() (or update/draw) to make the game run.', 'info');
    running = true;
    log('> running ' + P.name, 'ok');
    const frameMs = 1000 / P.game.fps;
    let last = performance.now(), acc = 0, frames = 0, fpsT = last;
    let curScene = null, sceneFns = { u: game._update, d: game._draw };
    const loop = (now) => {
      if (!running) return;
      acc += Math.min(now - last, 250); last = now;
      let stepped = false;
      while (acc >= frameMs) {
        acc -= frameMs; stepped = true;
        try {
          machine.poll();
          if (machine.scene !== curScene) {
            // scene("name") was called: from now on run name_update / name_draw (name_init once)
            curScene = machine.scene;
            if (curScene === null) sceneFns = { u: game._update, d: game._draw };
            else {
              sceneFns = { u: game.$get(curScene + '_update'), d: game.$get(curScene + '_draw') };
              if (!sceneFns.u && !sceneFns.d) throw new Error('scene "' + curScene + '" needs a function ' + curScene + '_update or ' + curScene + '_draw');
              const fi = game.$get(curScene + '_init'); if (fi) { G.c = 0; fi(); }
            }
          }
          G.c = 0; if (sceneFns.u) sceneFns.u();
          G.c = 0; if (sceneFns.d) sceneFns.d();
          machine.endFrame();
        } catch (e) { reportError(e, 'Runtime'); stopGame(); return; }
        frames++;
        if (acc > frameMs * 3) acc = 0;
      }
      if (stepped) {
        showMouseInfo();
        const fb = machine.fb, d = img.data;
        for (let i = 0; i < fb.length; i++) { const c = rgb[fb[i]]; d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; }
        // zoom(z, x, y): show the area around (x, y) z times bigger, worked out exactly like on the Pico
        const z = machine.zoom || 1;
        if (z <= 1.01) gctx.putImageData(img, 0, 0);
        else {
          const W = P.game.w, H = P.game.h, rw = W / z, rh = H / z;
          const x0 = Math.floor(Math.min(Math.max(machine.zx - rw / 2, 0), W - rw));
          const y0 = Math.floor(Math.min(Math.max(machine.zy - rh / 2, 0), H - rh));
          if (!zoomCanvas || zoomCanvas.width !== W || zoomCanvas.height !== H) {
            zoomCanvas = document.createElement('canvas'); zoomCanvas.width = W; zoomCanvas.height = H;
          }
          zoomCanvas.getContext('2d').putImageData(img, 0, 0);
          gctx.imageSmoothingEnabled = false;
          gctx.drawImage(zoomCanvas, x0, y0, rw, rh, 0, 0, W, H);
        }
      }
      if (now - fpsT > 1000) { $('#fpsLabel').textContent = frames + ' fps'; frames = 0; fpsT = now; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
  function stopGame(quiet) {
    if (running && !quiet) log('> stopped', 'info');
    running = false; cancelAnimationFrame(raf); $('#fpsLabel').textContent = '';
    if (machine && machine.silence) machine.silence();
  }
  $('#btnRun').onclick = runGame;
  $('#btnStop').onclick = () => stopGame();


  // ------------------------------------------------------------------ lessons
  // A small box over the editor walks through a lesson (js/lessons.js) step by step and checks the
  // game by running it for a moment without showing it.
  let lesson = null;      // { L, step, ok }
  function lessonScriptIndex(make) {
    let i = P.scripts.findIndex(s => s.name === 'lesson');
    if (i < 0 && make) { P.scripts.push({ name: 'lesson', code: '-- ' + lesson.L.title + ': type the lesson\'s code here\n\n' }); i = P.scripts.length - 1; save(); renderLists(); }
    return i;
  }
  function startLesson(L, step = 0) {
    lesson = { L, step: Math.max(0, Math.min(L.steps.length - 1, step)), ok: false };
    try { localStorage.setItem('pilua.lesson', JSON.stringify({ id: L.id, step: lesson.step })); } catch (e) { }
    const i = lessonScriptIndex(true);
    if (L.steps[lesson.step].code || L.steps[lesson.step].answer) openScript(i);
    renderLesson();
  }
  function renderLesson() {
    const box = $('#lessonBox');
    if (!lesson) { box.hidden = true; return; }
    const { L, step } = lesson, st = L.steps[step];
    box.hidden = false;
    $('#lsTitle').textContent = L.title;
    $('#lsStep').textContent = 'step ' + (step + 1) + ' of ' + L.steps.length;
    $('#lsText').innerHTML = (step === 0 && L.intro ? '<p class="muted">' + L.intro + '</p>' : '') + st.text;
    $('#lsCode').hidden = !st.code; $('#lsCode').textContent = st.code || '';
    $('#lsHint').hidden = true; $('#lsHint').innerHTML = st.hint || '';
    $('#lsHintBtn').hidden = !st.hint; $('#lsAnswer').hidden = !st.answer;
    $('#lsMsg').textContent = ''; $('#lsMsg').className = 'lmsg';
    $('#lsBack').disabled = step === 0;
    $('#lsNext').textContent = step === L.steps.length - 1 ? 'Finish' : lesson.ok ? 'Next ▶' : 'Skip ▶';
    $('#lsNext').classList.toggle('accent', !!lesson.ok);
  }
  function lessonTester() {
    // all the Lua, without comments
    const code = P.scripts.filter(s => typeof s.code === 'string').map(s => s.code).join('\n').replace(/--\[\[[\s\S]*?\]\]|--[^\n]*/g, '');
    let compiled = null, cerr = null;
    try { compiled = PicoRuntimeJS.compileGame(Transpiler.toJS(PicoExport.scriptsOf(P)).code); }
    catch (e) { cerr = 'Your code has an error: ' + (e.luaMsg || e.message); }
    const RT = PicoRuntimeJS.RT;
    return {
      code, project: P, W: P.game.w, H: P.game.h,
      has: (re) => re.test(code),
      run(n, keys = 0) {
        if (cerr) return { error: cerr, frames: [] };
        const was = RT.cur, frames = [];
        const m = new PicoRuntimeJS.Machine({ w: P.game.w, h: P.game.h, palette: P.palette, transparent: P.transparent, sprites: spriteData(), log: () => { }, clock: 125, onHw: () => { }, saveName: 'lesson-test' });
        m.sndOn = () => { };          // silent
        let cur = null, depth = 0;
        for (const k of Object.keys(m.api)) {
          const f = m.api[k];
          if (typeof f !== 'function' || k[0] === '_') continue;
          m.api[k] = (...a) => { if (cur && depth === 0) cur.push([k, a.slice()]); depth++; try { return f(...a); } finally { depth--; } };
        }
        try {
          RT.$G.c = 0;
          const g = compiled(m.api, RT), init = g._init || g.init, upd = g._update || g.update, drw = g._draw || g.draw;
          if (init) init();
          for (let f = 0; f < n; f++) {
            m.keys = typeof keys === 'function' ? keys(f) : keys; m.poll();
            cur = []; frames.push(cur);
            RT.$G.c = 0; if (upd) upd();
            RT.$G.c = 0; if (drw) drw();
            m.endFrame(); cur = null;
          }
          return { frames };
        } catch (e) { return { error: 'The game stopped with an error: ' + (e.luaMsg || e.message), frames }; }
        finally { RT.cur = was; }
      },
      calls(r, name) { const out = []; r.frames.forEach((fr, i) => fr.forEach(([k, a]) => { if (k === name) out.push([i, a]); })); return out; },
    };
  }
  $('#lsCheck').onclick = () => {
    if (!lesson) return;
    let res;
    try { res = lesson.L.steps[lesson.step].check(lessonTester()); } catch (e) { res = 'Could not check: ' + e.message; }
    lesson.ok = res === true;
    const msg = $('#lsMsg');
    if (lesson.ok) {
      const last = lesson.step === lesson.L.steps.length - 1;
      msg.innerHTML = last ? '✓ Done! ' + (lesson.L.done || 'You finished the lesson.') : '✓ Well done! On to the next step.';
      msg.className = 'lmsg ok';
    } else { msg.textContent = '✗ Not yet: ' + res; msg.className = 'lmsg err'; }
    $('#lsNext').textContent = lesson.step === lesson.L.steps.length - 1 ? 'Finish' : lesson.ok ? 'Next ▶' : 'Skip ▶';
    $('#lsNext').classList.toggle('accent', lesson.ok);
  };
  $('#lsHintBtn').onclick = () => { $('#lsHint').hidden = !$('#lsHint').hidden; };
  $('#lsAnswer').onclick = () => {
    if (!lesson) return;
    const st = lesson.L.steps[lesson.step], i = lessonScriptIndex(true), s = P.scripts[i];
    if (s.code.replace(/--[^\n]*/g, '').trim() && !confirm('Replace the code in the "lesson" script with this step\'s answer?')) return;
    s.code = st.answer; docs.delete(s); save(); openScript(i);
    $('#lsMsg').textContent = 'The answer is in the lesson script: read it, then press Check.'; $('#lsMsg').className = 'lmsg';
  };
  $('#lsBack').onclick = () => { if (lesson && lesson.step > 0) startLesson(lesson.L, lesson.step - 1); };
  $('#lsNext').onclick = () => {
    if (!lesson) return;
    if (lesson.step === lesson.L.steps.length - 1) { $('#lessonBox').hidden = true; lesson = null; try { localStorage.removeItem('pilua.lesson'); } catch (e) { } toast('Lesson finished!'); return; }
    startLesson(lesson.L, lesson.step + 1);
  };
  $('#lsClose').onclick = () => { $('#lessonBox').hidden = true; lesson = null; toast('Lesson closed: Help → Lessons picks it up again where you were'); };
  // carry on with a lesson after a reload
  try {
    const saved = JSON.parse(localStorage.getItem('pilua.lesson') || 'null'), L = saved && PFLessons.find(x => x.id === saved.id);
    if (L) setTimeout(() => startLesson(L, saved.step), 300);
  } catch (e) { }
  function lessonStepOf(L) { try { const s = JSON.parse(localStorage.getItem('pilua.lesson') || 'null'); return s && s.id === L.id ? s.step : 0; } catch (e) { return 0; } }

  // ------------------------------------------------------------------ files
  function download(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const safeName = () => (P.name || 'game').replace(/[^A-Za-z0-9_\-]+/g, '_');
  function saveFile() { download(new Blob([JSON.stringify(P, null, 1)], { type: 'application/json' }), safeName() + '.pilua.json'); toast('Project downloaded'); }
  $('#btnSave').onclick = saveFile;
  $('#btnOpen').onclick = () => $('#fileOpen').click();
  $('#fileOpen').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { loadProject(normalize(JSON.parse(await f.text()))); toast('Opened ' + f.name); }
    catch (err) { alert('Could not open this file: ' + err.message); }
    e.target.value = '';
  };
  $('#btnNew').onclick = () => {
    if (!confirm('Start a new project? Unsaved changes to the current one will be lost (use Save first to keep them).')) return;
    loadProject(keepMyHardware(PFSample.blankProject()));
  };
  // games from the gallery, share links and new projects keep YOUR board, screen, pins and touch settings
  function keepMyHardware(q) {
    if (P && P.hardware) q.hardware = JSON.parse(JSON.stringify(P.hardware));
    return q;
  }
  $('#projName').oninput = (e) => { P.name = e.target.value; save(); };

  function exportFiles() {
    try { const f = PicoExport.buildFiles(P); boardLineMap = f.lineMap; return f; }
    catch (e) { reportError(e, 'Convert'); return null; }
  }
  $('#btnZip').onclick = () => {
    const files = exportFiles(); if (!files) return;
    download(PicoExport.zip(files), safeName() + '_pico.zip');
    log('saved the zip. copy everything in it onto the pico (Thonny works).', 'ok');
  };

  // ---- export as a web page: one .html file with the game, the preview engine and a player in it.
  // It plays in any browser (also phones, with on-screen buttons), with no PiLua and no internet needed.
  async function exportWebPage() {
    let js;
    try { js = Transpiler.toJS(PicoExport.scriptsOf(P)).code; }
    catch (e) { log('can\'t export: ' + (e.luaMsg || e.message), 'err'); show('code'); return; }
    const src = (f) => { const s = document.querySelector('script[src*="' + f + '"]'); return s ? s.src : 'js/' + f; };
    let font, rt;
    try {
      [font, rt] = await Promise.all(['font.js', 'runtime_js.js'].map(f => fetch(src(f)).then(r => { if (!r.ok) throw new Error(f + ': ' + r.status); return r.text(); })));
    } catch (e) { log('can\'t export: could not read the engine (' + e.message + ')', 'err'); return; }
    const data = {
      name: P.name || 'game', palette: P.palette, transparent: P.transparent,
      game: { w: P.game.w, h: P.game.h, fps: P.game.fps || 30 },
      sprites: P.sprites.map(s => ({ name: s.name, w: s.w, h: s.h, fps: s.fps, hit: PicoExport.hitOf(s), frames: s.frames })),
      code: js,
    };
    const html = PicoExport.webPage(data, font, rt);
    download(new Blob([html], { type: 'text/html' }), safeName() + '.html');
    log('saved ' + safeName() + '.html: open it in any browser to play (send it to friends, or put it on a website). On phones it shows touch buttons.', 'ok');
  }

  // ------------------------------------------------------------------ serial / upload
  const serial = new PicoExport.PicoSerial((t) => { con.appendChild(document.createTextNode(t.replace(/\r/g, ''))); con.scrollTop = con.scrollHeight; watchBoardText(t); });

  // ---- errors from the board, shown as lines of your Lua
  // MicroPython prints  File "game.py", line 120, in _update  ; the line map from the export says which Lua line that was.
  let boardLineMap = null, serLine = '';
  function watchBoardText(t) {
    serLine += t.replace(/\r/g, '');
    let i;
    while ((i = serLine.indexOf('\n')) >= 0) { traceLine(serLine.slice(0, i)); serLine = serLine.slice(i + 1); }
    if (serLine.length > 400) serLine = serLine.slice(-200);
  }
  function traceLine(ln) {
    const m = ln.match(/File "(?:[^"]*\/)?(game(?:_\d+)?\.py)", line (\d+)/);
    if (m) {
      if (!boardLineMap) { try { boardLineMap = PicoExport.buildFiles(P).lineMap; } catch (e) { return; } }
      const at = boardLineMap && boardLineMap[m[1]] && boardLineMap[m[1]][+m[2]];
      if (at) logLua('  ↳ in your Lua: ' + at[0] + ' line ' + at[1] + '  (click to open)', at[0], at[1]);
      return;
    }
    const e = ln.match(/^(\w+Error|\w+Exception): (.*)$/);
    if (e) {
      const hint = /NoneType/.test(e[2]) ? 'NoneType means nil: something here was never given a value (a typo in a name?)'
        : /isn't defined|is not defined/.test(e[2]) ? 'a name that doesn\'t exist: check the spelling'
        : /MemoryError|memory allocation failed/.test(ln) ? 'out of memory: fewer/smaller sprites or maps, or a board with more RAM'
        : /index out of range/.test(e[2]) ? 'a table index past the end of the list'
        : /division by zero/.test(e[2]) ? 'a division by 0' : '';
      if (hint) log('  ↳ ' + hint, 'info');
    }
  }
  function logLua(msg, file, line) {
    const span = document.createElement('span');
    span.className = 'err luajump'; span.textContent = msg + '\n';
    span.onclick = () => {
      const i = P.scripts.findIndex(s => s.name + '.lua' === file || s.name === file);
      if (i >= 0) openScript(i, line); else toast(file + ' is made by PiLua (from the map/sound editor)');
    };
    con.appendChild(span); con.scrollTop = con.scrollHeight;
  }
  function serialUI() { $('#serialState').textContent = serial.connected ? 'connected' : 'not connected'; $('#btnConnect').textContent = serial.connected ? 'Disconnect' : 'Connect'; }
  async function ensureConnected() {
    if (serial.connected) return true;
    try { await serial.connect(); serialUI(); log('board connected.', 'ok'); }
    catch (e) {
      if (e.name !== 'NotFoundError') { log(e.message, 'err'); return false; }
      log('no board picked. if the list was empty:', 'info');
      log('- a Pico that shows up as a drive called RPI-RP2 or RP2350 has no MicroPython yet: click Firmware to put it on.', 'info');
      log('- a Teensy or ESP32 with no MicroPython: click Firmware too.', 'info');
      log('- also try another USB cable (some only charge) and close Thonny if it\'s open.', 'info');
      return false;
    }
    await checkBoard();
    if (!uploading) setTimeout(refreshPicoFiles, 300);
    return true;
  }
  $('#btnConnect').onclick = async () => {
    if (serial.connected) { await serial.disconnect(); serialUI(); log('pico disconnected.', 'info'); refreshPicoFiles(); return; }
    await ensureConnected();
  };

  // ------------------------------------------------------------------ board detection + firmware
  // Plug in a board the browser already knows (you clicked Connect for it once) and PiLua connects by itself,
  // asks MicroPython what it is, and offers to install firmware if it's missing / too old / lacks the mouse module.
  const FL = window.PiLuaFlasher;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  let fw = null;           // the install in progress: { board, reason, step, port, busy }
  const boardName = (b) => (PicoExport.BOARDS[b] && (PicoExport.BOARDS[b].short || PicoExport.BOARDS[b].label.split(' (')[0])) || b;
  function fwLog(m) { const l = $('#fwLog'); l.hidden = false; l.textContent += m + '\n'; l.scrollTop = l.scrollHeight; }
  function fwProgress(v) { const p = $('#fwProg'); p.hidden = v == null; if (v != null) p.value = v; }
  function fwButtons(go, later) {
    $('#fwGo').hidden = !go; if (go) $('#fwGo').textContent = go;
    $('#fwLater').hidden = !later; if (later) $('#fwLater').textContent = later;
  }
  function fwNote(board) {
    const k = FL.FW[board].kind;
    if (k === 'esp') return 'It takes about a minute over the USB cable. Files already on the board normally stay.';
    if (k === 'teensy') return 'The Teensy restarts into its own loader and is flashed over USB. <b>This erases the Teensy</b> (games and saves on it): upload your game again afterwards. ' +
      'If the browser asks which device to use, pick the <b>Teensy</b> (HalfKay) as soon as it shows up; if nothing shows up within a few seconds, press the white button on the Teensy.';
    return 'The ' + boardName(board) + ' restarts as a USB drive called <b>' + FL.FW[board].drive + '</b>, then you save the firmware onto that drive. Files on it stay.' +
      (serial.connected && serial.info && serial.info.mp ? '' : '<br>If it isn\'t a drive yet: unplug it, hold the white BOOTSEL button, plug it back in, then let go.');
  }
  function openFirmware(board, reason) {
    board = FL.FW[board] ? board : P.hardware.board;
    if (!FL.FW[board]) { log('PiLua has no firmware to install for ' + board + '.', 'err'); return; }
    fw = { board, reason, step: 'ask', port: serial.port };
    $('#fwBoard').textContent = boardName(board);
    $('#fwMsg').innerHTML = (reason ? '<b>' + boardName(board) + '</b>: ' + reason + '.<br>' : '') +
      'PiLua can put <b>' + FL.FW[board].name + '</b> on it now.<br><span class="small muted">' + fwNote(board) + '</span>';
    $('#fwLog').textContent = ''; $('#fwLog').hidden = true; fwProgress(null);
    fwButtons('Install', 'Not now');
    $('#fwModal').hidden = false;
  }
  function closeFirmware() { if (fw && fw.busy) return; $('#fwModal').hidden = true; fw = null; }
  $('#fwClose').onclick = closeFirmware;
  $('#fwLater').onclick = closeFirmware;
  $('#btnFirmware').onclick = () => {
    const b = (serial.connected && FL.boardOf(serial.info, serial.port.getInfo(), P.hardware.board)) || P.hardware.board;
    openFirmware(b, serial.info ? FL.need(serial.info, b, P.hardware) : '');
  };

  // asks the connected board what it is; warns about a board mismatch; opens the installer if needed
  async function checkBoard() {
    if (!serial.connected || uploading) return;
    uploading = true;
    let info;
    try { info = await serial.probe(); } catch (e) { info = { mp: false }; }
    finally { uploading = false; }
    if (!serial.connected) return;
    serial.info = info;
    const hw = P.hardware, board = FL.boardOf(info, serial.port.getInfo(), hw.board);
    if (info.mp) log('board: ' + (info.machine || 'unknown') + ', MicroPython ' + info.major + '.' + info.minor + (info.usbmouse ? ' (PiLua firmware)' : ''), 'info');
    else log('the board doesn\'t answer like MicroPython.', 'info');
    if (board && board !== hw.board) {
      log('heads up: this is ' + (/^[AEIOU]/.test(boardName(board)) ? 'an ' : 'a ') + boardName(board) + ', but the project is set to ' + boardName(hw.board) + ' (Hardware & display → Board).', 'err');
      toast('Plugged in: ' + boardName(board) + ' (project says ' + boardName(hw.board) + ')');
    }
    const why = FL.need(info, board || hw.board, hw);
    if (why) { log('firmware: ' + why + '.', 'err'); openFirmware(board || hw.board, why); }
    else if (info.mp) log('firmware ok ✓', 'ok');
  }

  // the Install / next-step button
  $('#fwGo').onclick = async () => {
    if (!fw || fw.busy) return;
    const kind = FL.FW[fw.board].kind;
    fw.busy = true; $('#fwGo').disabled = true;
    try {
      if (kind === 'esp') await installEsp();
      else if (kind === 'teensy') await installTeensy();
      else await installPico();
    } catch (e) {
      if (e.name === 'NotFoundError') fwLog('nothing picked.');
      else { fwLog('failed: ' + e.message); log('firmware install failed: ' + e.message, 'err'); }
      fwButtons('Try again', 'Close'); fw.step = fw.step === 'save' ? 'save' : 'ask';
    } finally { if (fw) fw.busy = false; $('#fwGo').disabled = false; }
  };

  async function installEsp() {
    let port = serial.connected ? serial.port : fw.port;
    if (!port) port = await navigator.serial.requestPort({ filters: PicoExport.PicoSerial.FILTERS });
    if (serial.connected) { await serial.disconnect(); serialUI(); }
    fwButtons(null, null); fwProgress(0);
    fwLog('putting the board into its loader (if this hangs: hold BOOT, tap EN/RST, let go of BOOT)...');
    const board = await FL.flashEsp(port, fwLog, fwProgress);
    fwLog('done! ' + boardName(board) + ' now has MicroPython. reconnecting...');
    await sleep(2500);
    // boards with the ESP32-S3's own USB come back as a "new" port after the reset: find it again
    const id = port.getInfo();
    const again = (await navigator.serial.getPorts()).filter(p => p !== port && p.getInfo().usbVendorId === id.usbVendorId && p.getInfo().usbProductId === id.usbProductId);
    fwDone();
    for (const p of [port, ...again]) {
      try { await serial.connect(p); serialUI(); await checkBoard(); refreshPicoFiles(); return; } catch (e) { }
    }
    fwLog('reconnect by hand: click Connect.');
  }

  async function installTeensy() {
    fwButtons(null, null);
    let dev = await FL.knownHalfKay();
    if (!dev) {
      // 1. jump into the HalfKay loader: MicroPython can do it itself; an Arduino sketch reboots at 134 baud
      if (serial.connected) {
        const port = serial.port;
        if (serial.info && serial.info.mp) serial.sendAndLeave(FL.TEENSY_REBOOT_PY).then(serialUI);
        else { await serial.disconnect(); serialUI(); FL.teensyArduinoReboot(port); }
        fwLog('restarting the Teensy into its loader...');
      } else fwLog('press the white button on the Teensy now.');
      // 2. the browser's device list (needs this click) fills in once the loader shows up
      dev = await FL.waitHalfKay(1500) || await FL.pickHalfKay();
    }
    if (!dev) throw new Error('the Teensy loader didn\'t show up. press the white button on the Teensy, then Try again.');
    fwProgress(0);
    await FL.flashTeensy(dev, fwLog, fwProgress);
    fwLog('done! the Teensy now runs the PiLua firmware.');
    fwLog('it shows up as a new USB device: click Connect and pick it (only needed the first time), then Upload your game.');
    fwDone();
  }

  async function installPico() {
    const f = FL.FW[fw.board], name = f.file.split('/').pop();
    if (fw.step === 'ask') {
      if (serial.connected && serial.info && serial.info.mp) {
        fwLog('restarting the ' + boardName(fw.board) + ' as a USB drive...');
        await serial.sendAndLeave(FL.PICO_REBOOT_PY); serialUI();
      }
      fwLog('loading the firmware...');
      const r = await fetch(f.file); if (!r.ok) throw new Error('could not load ' + f.file);
      fw.blob = await r.blob();
      fw.step = 'save';
      $('#fwMsg').innerHTML = 'Now a drive called <b>' + f.drive + '</b> should be open on your PC.<br>' +
        'Click <b>Save onto the drive</b> and pick that drive (keep the file name). The ' + boardName(fw.board) + ' restarts with the new firmware by itself.' +
        '<br><span class="small muted">No drive? Unplug it, hold the white BOOTSEL button, plug it back in, then let go.</span>';
      fwButtons('Save onto the drive...', 'Close');
      return;
    }
    const res = await FL.saveUf2(fw.blob, name, download, fwLog);
    if (res === 'cancelled') { fwLog('not saved. click the button again and pick the ' + f.drive + ' drive.'); fwButtons('Save onto the drive...', 'Close'); return; }
    if (res === 'downloaded') fwLog('saved to your Downloads: drag ' + name + ' onto the ' + f.drive + ' drive.');
    else fwLog('done! the ' + boardName(fw.board) + ' restarts with the new firmware.');
    fwLog('when it\'s back, it connects by itself (or click Connect), then Upload your game.');
    fwDone();
  }
  function fwDone() { fwProgress(null); fwButtons(null, 'Close'); if (fw) fw.step = 'done'; }

  if (serial.supported) {
    // a board the browser already allowed was plugged in: connect and check it
    navigator.serial.addEventListener('connect', (e) => {
      if (fw && fw.busy) return;                   // the installer is busy with it
      setTimeout(async () => {
        if (serial.connected || uploading || (fw && fw.busy)) return;
        try { await serial.connect(e.target); } catch (err) { log('a board was plugged in, but it can\'t be opened: ' + err.message, 'err'); return; }
        serialUI(); log('board plugged in: connected.', 'ok');
        await checkBoard();
        refreshPicoFiles();
      }, 1200);                                     // let it start up first
    });
    navigator.serial.addEventListener('disconnect', async (e) => {
      if (serial.port !== e.target) return;
      await serial.disconnect(); serialUI();
      log('board unplugged.', 'info'); refreshPicoFiles();
    });
  }
  // a Teensy whose loader the browser already knows: pressing its button while the installer waits starts the flash
  if ('hid' in navigator) navigator.hid.addEventListener('connect', (e) => {
    const d = e.device;
    if (fw && !fw.busy && fw.step === 'ask' && FL.FW[fw.board].kind === 'teensy' && d.vendorId === FL.HALFKAY.vendorId && d.productId === FL.HALFKAY.productId) $('#fwGo').click();
  });
  $('#btnPicoStop').onclick = async () => { if (serial.connected) await serial.interrupt(); };
  // Clear board: everything goes except saved data (*.json), boot.py and memory cards
  $('#btnPicoClear').onclick = async () => {
    if (uploading) return;
    if (!serial.supported) { log('This browser cannot talk to USB devices. Use Microsoft Edge or Chrome.', 'err'); return; }
    if (!confirm('Clear the board? Every file on it is deleted except saves (.json files), boot.py and a memory card. The game on it goes too.')) return;
    if (!(await ensureConnected())) return;
    uploading = true;
    try { await serial.clearBoard((m) => log(m, 'info')); log('the board is clear. Upload a game when you like.', 'ok'); }
    catch (e) { log('Clearing failed: ' + e.message, 'err'); }
    finally { uploading = false; }
    setTimeout(refreshPicoFiles, 2500);
  };
  let uploading = false;
  $('#btnUpload').onclick = async () => {
    if (uploading) return;
    const files = exportFiles(); if (!files) return;
    log('converted lua to micropython (' + files.find(f => f.name === 'game.py' || f.name.endsWith('/game.py')).data.length + ' bytes)', 'info');
    if (!serial.supported) { log('This browser cannot talk to USB devices. Use Microsoft Edge or Chrome, or use Export ZIP.', 'err'); return; }
    if (!(await ensureConnected())) return;
    if (!serial.info) await checkBoard();
    if (fw && !$('#fwModal').hidden) { log('install the firmware first, then Upload again.', 'err'); return; }
    uploading = true; $('#btnUpload').disabled = true;
    try { await serial.run(files, (m) => log(m, 'info')); log('done! the game is running on the pico now.', 'ok'); }
    catch (e) { log('Upload failed: ' + e.message, 'err'); }
    finally { uploading = false; $('#btnUpload').disabled = false; }
    setTimeout(refreshPicoFiles, 2500);                  // show what's on it now (after it has restarted)
  };

  // ------------------------------------------------------------------ files on the Pico
  // Looking at the Pico's files stops the game for a moment; it restarts by itself afterwards.
  const fmt = (n) => n < 0 ? 'folder' : n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB';
  const TEXT_EXT = /\.(py|txt|json|lua|cfg|csv|md|ini)$/i;
  let fmEditor = null, fmFile = null, fmBytes = null;
  function setPicoList(html) { $('#picoFiles').innerHTML = html; }
  async function refreshPicoFiles() {
    if (!serial.connected) { setPicoList('<li class="muted">connect to see the files</li>'); return; }
    if (uploading) return;
    uploading = true;
    setPicoList('<li class="muted">reading...</li>');
    try {
      const files = await serial.listFiles();
      const ul = $('#picoFiles'); ul.innerHTML = '';
      if (!files.length) ul.innerHTML = '<li class="muted">the pico is empty</li>';
      const total = files.reduce((s, f) => s + Math.max(0, f.size), 0);
      for (const f of files) {
        const li = document.createElement('li');
        li.className = f.size >= 0 ? 'file' : '';
        li.title = f.size >= 0 ? 'Click to look inside' : 'A folder';
        li.innerHTML = '<span></span><span class="sz">' + fmt(f.size) + '</span>';
        li.firstChild.textContent = (f.size < 0 ? '📁 ' : '') + f.name;
        if (f.size >= 0) li.onclick = () => openPicoFile(f);
        ul.appendChild(li);
      }
      if (files.length) {
        const li = document.createElement('li'); li.className = 'muted';
        li.innerHTML = '<span>' + files.length + ' files</span><span class="sz">' + fmt(total) + '</span>';
        ul.appendChild(li);
      }
    } catch (e) { setPicoList('<li class="muted">could not read the files</li>'); log('reading the pico\'s files failed: ' + e.message, 'err'); }
    finally { uploading = false; }
  }
  async function openPicoFile(f) {
    if (uploading) return;
    uploading = true;
    toast('reading ' + f.name + '...');
    try { fmBytes = await serial.readFile(f.name); fmFile = f; }
    catch (e) { log('could not read ' + f.name + ': ' + e.message, 'err'); return; }
    finally { uploading = false; }
    $('#fmName').textContent = f.name;
    $('#fmInfo').textContent = fmt(fmBytes.length) + ' on the pico';
    $('#fileModal').hidden = false;
    const host = $('#fmHost');
    if (TEXT_EXT.test(f.name)) {
      host.querySelector('.binary')?.remove();
      if (!fmEditor) fmEditor = makeEditor(host, /\.lua$/i.test(f.name) ? 'lua' : 'python', true);
      if (hasCM) fmEditor.setOption('mode', /\.lua$/i.test(f.name) ? 'lua' : 'python');
      host.querySelectorAll('.CodeMirror, textarea').forEach(el => el.style.display = '');
      fmEditor.setValue(new TextDecoder().decode(fmBytes));
      setTimeout(() => fmEditor.refresh && fmEditor.refresh(), 0);
    } else {
      host.querySelectorAll('.CodeMirror, textarea').forEach(el => el.style.display = 'none');
      let b = host.querySelector('.binary');
      if (!b) { b = document.createElement('div'); b.className = 'binary'; host.appendChild(b); }
      b.textContent = 'This is not a text file (' + fmt(fmBytes.length) + '). Use Download to save it.';
    }
  }
  $('#picoRefresh').onclick = () => refreshPicoFiles();
  $('#fmClose').onclick = () => { $('#fileModal').hidden = true; };
  $('#fileModal').onclick = (e) => { if (e.target.id === 'fileModal') $('#fileModal').hidden = true; };
  $('#fmDownload').onclick = () => { if (fmFile) download(new Blob([fmBytes]), fmFile.name); };
  $('#fmDelete').onclick = async () => {
    if (!fmFile || uploading) return;
    const warn = fmFile.name === 'main.py' ? '\nWithout main.py nothing starts when the Pico powers up.' : '';
    if (!confirm('Delete ' + fmFile.name + ' from the Pico? This can\'t be undone.' + warn)) return;
    uploading = true;
    try { await serial.deleteFile(fmFile.name); log('deleted ' + fmFile.name + ' from the pico.', 'info'); $('#fileModal').hidden = true; }
    catch (e) { log('could not delete ' + fmFile.name + ': ' + e.message, 'err'); }
    finally { uploading = false; }
    setTimeout(refreshPicoFiles, 1500);
  };

  // ------------------------------------------------------------------ help
  function renderHelp() {
    const rows = (list) => '<table>' + list.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('') + '</table>';
    $('#helpBody').innerHTML = `
      <h2>Lua API reference</h2>
      <p>Your game is written in Lua. Define these functions and PiLua calls them: <code>_init()</code> once at start,
      then <code>_update()</code> and <code>_draw()</code> every frame. When you upload, the Lua is converted to MicroPython.</p>
      <h3>Drawing</h3>${rows([
      ['cls([c])', 'Clear the screen to colour c (default 0).'],
      ['spr(id, x, y, [flip_x], [flip_y])', 'Draw a sprite. id is the sprite name (<code>"player"</code>) or its number (0 = first).'],
      ['sprsize(id)', 'Returns width, height of a sprite: <code>local w, h = sprsize("player")</code>'],
      ['spr("walk", x, y)', 'A sprite with several frames plays its animation on its own, at the speed (fps) set in the sprite editor.'],
      ['spr("walk.2", x, y)', 'Draw one frame of an animated sprite (frames count from 1).'],
      ['sprframes(id)', 'How many frames a sprite has: <code>local n = sprframes("walk")</code>'],
      ['print(text, x, y, [c], [scale])', 'Draw text with the built-in 3×5 font (4 px per character, 6 px per line). scale 2, 3… makes it 2×, 3× bigger. textw(text, [scale]) gives its width.'],
      ['textw(text)', 'Width of text in pixels.'],
      ['pset(x, y, c) / pget(x, y)', 'Set / read one pixel.'],
      ['line(x0, y0, x1, y1, c)', 'Draw a line.'],
      ['rect(x, y, w, h, c) / rectfill(...)', 'Rectangle outline / filled rectangle.'],
      ['circ(x, y, r, c) / circfill(...)', 'Circle outline / filled circle.'],
      ['camera([x, y])', 'Offset everything drawn afterwards by -x, -y (scrolling).'],
      ['zoom(z, [x, y])', 'Show the area around x, y z times bigger (1-4, e.g. 1.5 for a gentle zoom). zoom(1) goes back to normal.'],
      ['SCREEN_W, SCREEN_H', 'Game area size in pixels.'],
    ])}
      <h3>Input</h3>${rows([
      ['button("left")', 'true while the button is held. Names: "left" "right" "up" "down" "a" "b" "x" "y".'],
      ['button("bootsel")', 'The white BOOTSEL button on the Pico itself: no wiring needed. Space in the preview.'],
      ['button_pressed("a")', 'true only once, on the frame the button goes down (for jumping, shooting, menus).'],
      ['btn / btnp', 'Short names for button / button_pressed, still work.'],
      ['USB keyboard', 'Teensy 4.1 with the PiLua Teensy firmware: a keyboard on its USB host port presses the same buttons as in the preview (arrows, Z X A S, Space = "bootsel").'],
    ])}
      <h3>Mouse</h3>
      <p>In the preview your PC mouse over the screen is the mouse. On the Pico, wire a USB mouse to two pins and flash the PiLua mouse firmware;
      on the Teensy 4.1, plug it into the USB host header and flash the PiLua Teensy firmware; or use a bridge board (see <b>Hardware &amp; display → USB mouse</b>). There is no pointer on the Pico's screen, so draw your own cursor.</p>${rows([
      ['mouse_x(), mouse_y()', 'Where the mouse is, in game pixels (0 to SCREEN_W-1 / SCREEN_H-1). Not moved by <code>camera()</code>: add the camera position yourself if you scroll.'],
      ['mouse_button("left")', 'true while a mouse button is held. Names: "left" "right" "middle" (or 1, 2, 3). <code>mouse_button()</code> = left.'],
      ['mouse_pressed("left")', 'true only once, on the frame the button goes down (for clicking things).'],
      ['mouse_wheel()', 'how far the scroll wheel turned since the last frame: 1 per notch, positive = up, negative = down, 0 = not moved.'],
    ])}
      <h3>screen.* (microStudio style)</h3>
      <p>Same drawing as above with microStudio-style names. Coordinates still start at the top-left and colours are palette numbers 0–15.
      You can also name your functions <code>init()</code>, <code>update()</code> and <code>draw()</code> without the underscore.</p>${rows([
      ['screen.clear(c)', 'Clear the screen to colour c.'],
      ['screen.drawSprite("name", x, y)', 'Draw a sprite.'],
      ['screen.drawText("text", x, y, size, c)', 'Draw text (size is ignored; the font is 3×5).'],
      ['screen.fillRect(x, y, w, h, c) / drawRect', 'Filled / outlined rectangle.'],
      ['screen.fillRound(x, y, w, h, c) / drawRound', 'Filled / outlined circle centred on x, y, w pixels wide.'],
      ['screen.drawLine(x1, y1, x2, y2, c)', 'A line.'],
      ['screen.setPixel(x, y, c)', 'One pixel.'],
      ['screen.width / screen.height', 'Game size in pixels.'],
    ])}
      <h3>Pico hardware</h3>
      <p>Simple words for Pico features. They turn into the right MicroPython when you export.</p>${rows([
      ['machine.clock_speed = 250', 'Run the Pico at 250 MHz (faster game, more heat). Read it back with <code>machine.clock_speed</code>. Normal is 125 (Pico) or 150 (Pico 2).'],
      ['machine.led = true', 'Turn the little LED on the Pico board on (false = off).'],
      ['save_data(name, value) / load_data(name, default)', 'Keep a number, text or true/false even after the Pico is switched off (saved in save.json on its flash; in the preview, in the browser). load_data gives default if nothing was saved yet.'],
      ['neopixel(c) / neopixel(r, g, b)', 'Colour the RGB LED on boards that have one (YD-RP2040: GP23): a palette colour, or red/green/blue 0-255. neopixel() turns it off.'],
      ['machine.backlight = 50', 'Screen brightness from 0 to 100 (needs the backlight pin set in Game settings).'],
      ['machine.temperature', 'The chip\'s temperature in °C.'],
      ['machine.free_memory', 'Free memory in KB, handy for spotting memory problems.'],
      ['machine.restart()', 'Restart the Pico.'],
      ['pin_write(pin, on)', 'Switch a GPIO pin on or off, e.g. an LED on GP15: <code>pin_write(15, true)</code>'],
      ['pin_read(pin)', 'true if the pin is high. Pins are pulled up, so a button to GND reads false while pressed.'],
      ['analog_read(pin)', 'Read GP26, GP27 or GP28 as a number from 0 to 1 (e.g. a knob/potentiometer).'],
    ])}
      <h3>Maths &amp; helpers</h3>${rows([
      ['rnd([n])', 'Random number 0 ≤ r &lt; n (default 1). rnd(table) picks a random element.'],
      ['irnd(a, b)', 'Random whole number from a to b (inclusive).'],
      ['flr ceil abs min max sqrt sgn', 'The usual. sin/cos/atan2 use radians.'],
      ['mid(a, b, c) / clamp(v, lo, hi)', 'Middle value / limit v to a range.'],
      ['dist(x1, y1, x2, y2)', 'Distance between two points.'],
      ['touching("player", "coin")', 'true when the two sprites\' <b>hitboxes</b> overlap, where <code>spr()</code> last drew them. Draw a hitbox with the <b>Hitbox</b> tool in the sprite editor (no hitbox = the whole sprite).'],
      ['touching("player", x, y)', 'true when the point x, y (e.g. <code>mouse_x(), mouse_y()</code>) is inside the player\'s hitbox.'],
      ['touching("player", px, py, level1)', 'true when the player\'s hitbox at px, py is on a <b>solid</b> tile of map level1 (tick "solid" for a tile in the map editor). Map names work with or without quotes.'],
      ['touching("player", px, py, "coin", cx, cy)', 'the same with the places given yourself. <code>collide(...)</code> does it for boxes you give the size of.'],
      ['hitbox("player")', 'x, y, w, h of the hitbox inside the sprite: <code>local hx, hy, hw, hh = hitbox("player")</code>'],
      ['map("level1", x, y)', 'Draw a map from the map editor (Maps in the sidebar). Only the part on screen is drawn; <code>camera()</code> scrolls it. Tiles with an animated sprite animate by themselves.'],
      ['map("level1", x, y, "front")', 'Draw the map\'s <b>front layer</b> (paint it with Layer: Front in the map editor): call it after drawing the player so they walk behind trees, pillars and bridges. Collisions and <code>tile_at</code> use the back layer.'],
      ['tile_at("level1", x, y)', 'The sprite name at that pixel of the map, or nil when it\'s empty: <code>if tile_at("level1", px, py) == "wall" then</code>. (For a map drawn at 0, 0.)'],
      ['set_tile("level1", x, y, "coin")', 'Change a tile while the game runs; <code>nil</code> empties it (e.g. a collected coin).'],
      ['x, y = move_and_collide("level1", x, y, dx, dy, [w], [h])', 'Move a w×h box (default: one tile) by dx, dy and stop it at <b>solid</b> tiles (tick "solid" for a tile in the map editor). Also returns hit_x, hit_y: <code>x, y, hitx, hity = move_and_collide(...)</code>, e.g. hit_y while falling = on the ground.'],
      ['solid_at("level1", x, y)', 'true if that pixel of the map is a solid tile.'],
      ['follow(x, y, [smooth], [map])', 'Camera that glides after (x, y), keeping it in the middle of the screen. smooth: 0.05 slow ... 1 instant (default 0.15). Give the map name to stop at its edges. Call <code>camera()</code> after drawing the world, before the score.'],
      ['scene("menu")', 'Switch scene: from the next frame PiLua calls <code>menu_init()</code> once, then <code>menu_update()</code> and <code>menu_draw()</code> instead of <code>_update</code> / <code>_draw</code>. <code>scene()</code> goes back to <code>_update</code> / <code>_draw</code>.'],
      ['particles(x, y, [colour], [amount], [speed], [life])', 'A burst of little dots that fly out, fall and fade: explosions, sparkles, dust, blood. <code>particles(x, y, 8, 30, 3)</code>. They move and draw themselves at the end of the frame. If your camera moves, call <code>draw_particles()</code> in _draw (after the map) so they stay in the world.'],
      ['draw_particles()', 'Draw the particles now, with the camera (instead of at the end of the frame).'],
      ['beep(note, [ms], [volume])', 'Play a note: <code>beep("C5", 100)</code> or a frequency <code>beep(880)</code>. Notes like "A4" "F#5" "Bb3". <code>beep()</code> stops. The game keeps running. On the Pico it needs a buzzer: set its pin in Hardware settings.'],
      ['tune("C4 E4 G4 C5:2", [ms], [volume])', 'Play notes one after another (ms each, default 150). <code>:2</code> = twice as long, "R" = a rest.'],
      ['sfx("jump")', 'Play a sound you made in the <b>Sounds</b> editor (Resources → Sounds → +). <code>sfx()</code> stops it.'],
      ['music("theme", [loop])', 'Play a sound over and over as background music; sound effects play over it. <code>music()</code> stops, <code>music("win", false)</code> plays it once. With a second <b>Music buzzer pin</b> (Hardware settings) both sound at the same time.'],
      ['sound_playing(["music"])', 'True while a sound effect (or with "music": the music) is still playing.'],
      ['link_send(value)', 'Two-player link: send a number, string, true/false or a table to the other board (wired TX/RX/GND, pins in Hardware settings). In the preview it goes to PiLua in another tab.'],
      ['link_recv()', 'The next value the other board sent, or nil if nothing new came. Read it every frame: <code>local m = link_recv() while m do ... m = link_recv() end</code>'],
      ['link_connected()', 'True while the other board is there (it says hello twice a second by itself). With <b>Link: Wi-Fi</b> in Hardware settings it works without wires (ESP32 boards and the Pico W).'],
      ['wifi_recv()', 'ESP-01 Wi-Fi module (Hardware settings): the next line sent by a phone or PC that joined its network and opened http://192.168.4.1 in a browser, or nil. Read it every frame: <code>local m = wifi_recv() while m do ... m = wifi_recv() end</code>'],
      ['wifi_send(text)', 'Show a line of text on the page of everyone connected to the ESP-01 (a few ms each: a few times a second, not every frame).'],
      ['wifi_clients() / wifi_ready()', 'How many phones / PCs are connected; true when the ESP-01 made its network. In the preview: true, 0, and wifi_send shows in the console.'],
      ['spr_rot("ship", x, y, angle, [scale])', 'Draw a sprite turned clockwise by <code>angle</code> degrees around its middle, and <code>scale</code> times bigger (2 = double). On the board each turned picture is worked out once and kept, so the first frame at a new angle is a bit slower.'],
      ['spr_scale("coin", x, y, scale)', 'Draw a sprite bigger (2, 3 ...) or smaller (0.5) around the same middle.'],
      ['add_score(name, score)', 'High scores: put a score in the top 10 that is saved on the board (it stays after switching off). Gives its place 1-10, or nil if it was too low.'],
      ['is_high_score(score)', 'true if the score would get into the top 10: then ask for a name.'],
      ['name = name_entry(x, y, [colour])', 'Arcade-style 3-letter name entry. Call it every frame in _draw: up/down change the letter, left/right move, A goes on. It gives the name when A is pressed on the last letter, nil until then: <code>local n = name_entry(40, 60) if n then add_score(n, score) end</code>'],
      ['after(2, fn)  /  every(0.5, fn)', 'Timers: <code>after(2, function() scene("menu") end)</code> calls the function once, 2 seconds from now; <code>every</code> calls it again and again. Both give a number: <code>cancel(n)</code> stops that timer, <code>cancel()</code> all of them.'],
      ['tween(t, "x", to, [seconds], [ease], [done])', 'Glide <code>t.x</code> smoothly to a new value: <code>tween(player, "x", 100, 0.5, "bounce")</code>. Eases: "out" (default), "in", "inout", "linear", "bounce", "elastic", "back". <code>done</code> is a function called at the end. <code>tweening(t)</code> is true while it moves.'],
      ['shake([strength], [seconds])', 'Shake the screen: <code>shake(3, 0.4)</code> (explosions, hits).'],
      ['flash([colour], [frames])', 'Fill the whole screen with a colour for a frame: <code>flash(7)</code>.'],
      ['fade(amount, [seconds], [colour])', 'Darken everything: <code>fade(1, 0.5)</code> fades to black in half a second, <code>fade(0, 0.5)</code> back. A colour fades to that colour instead (7 = white).'],
      ['transition(kind, [seconds], [scene])', 'Close the screen, switch to a scene halfway, open it again: <code>transition("wipe", 0.6, "level2")</code>. Kinds: "fade", "wipe", "bars". Instead of a scene name you can give a function.'],
      ['pal(colour, new_colour)', 'Draw one colour as another from now on (sprites too): <code>pal(8, 12)</code> makes red things blue, e.g. a second player or a hurt flash. <code>pal()</code> puts all colours back.'],
      ['x, y = tilt()', 'How far the board leans, from -1 to 1 (an MPU6050 tilt sensor: pins in Hardware settings). In the preview it is where the mouse is; in an exported web page on a phone, the phone\'s own tilt.'],
      ['x, y = joystick()', 'An analog thumb stick, from -1 to 1 (pins in Hardware settings); pushing it also presses the arrow buttons. In the preview: the arrow keys.'],
      ['vibrate([ms], [strength])', 'Buzz a vibration motor (pin in Hardware settings) for ms milliseconds; on a phone (exported web page) the phone vibrates.'],
      ['touch()', 'x, y, down: where the pen or finger is on a touchscreen (Hardware settings). The pen also works as the mouse: mouse_x(), mouse_y(), mouse_pressed().'],
      ['touch_raw()', 'raw x, raw y, pressure from the touch chip: print them at the screen edges to calibrate it in Hardware settings.'],
      ['touch_button("a", x, y, w, h, [label])', 'Call it in _draw: draws a button on the screen, and touching it (the pen, a finger, the mouse in the preview) presses that button, so button games work with only a touchscreen. Names: "left" "right" "up" "down" "a" "b" "x" "y". Gives true while it is held.'],
      ['touch_calibrate()', 'Show 4 crosses to tap with the pen, so the pen lines up with the screen (the board does it by itself the first time). Kept on the board.'],
      ['save_slot(n) / slot_used(n) / clear_slot(n)', 'Save slots: after <code>save_slot(2)</code>, save_data / load_data use slot 2, so each player or save file keeps its own things. <code>save_slot()</code> goes back to no slot. save_data also keeps tables now (an inventory, a position).'],
      ['draw_scores(x, y, [colour])', 'Draw the top-10 table. <code>high_scores()</code> gives it as a list of {name=, score=}; <code>clear_scores()</code> empties it.'],
      ['lerp(a, b, t)', 'The value t of the way from a to b (0 = a, 1 = b, 0.5 = halfway). Every frame, <code>z = lerp(z, target, 0.1)</code> glides z smoothly to target: great for smooth zooms, cameras and health bars.'],
      ['a +/- 5 b  /  near(a, b, 5)', 'true when a is within 5 of b (between b - 5 and b + 5). <code>if player.x +/- 5 coin.x then</code>. You can also type <code>±</code>.'],
      ['x, y = move_towards(x, y, tx, ty, speed)', 'Move a point a step of <code>speed</code> straight towards (tx, ty); it stops exactly on it. <code>v = move_towards(v, target, speed)</code> does the same for one number.'],
      ['collide(ax, ay, aw, ah, bx, by, bw, bh)', 'true if two rectangles overlap.'],
      ['time()', 'Seconds since the game started.'],
      ['log(...)', 'Print to the console (USB serial on the Pico).'],
      ['math.* string.* table.*', 'Common Lua library functions (floor, random, sub, format, insert, remove, concat…).'],
      ['setmetatable(t, mt)', 'Supported for classes: methods called with <code>obj:method()</code> are looked up through <code>__index</code>.'],
    ])}
      <h3>Lua features that are not supported</h3>
      <p><code>goto</code>, varargs <code>...</code>, coroutines, metamethods other than <code>__index</code>, and
      reading inherited <em>fields</em> through <code>__index</code> (methods via <code>:</code> work). Also note: on the Pico, numbers use
      32-bit floats, and <code>a.b(c)</code> on a class needs the function to be stored on the object itself, so use <code>a:b(c)</code> for methods.</p>
      <h3>Hardware</h3>
      <p>Pick your display in <b>Hardware &amp; display</b>. Supported controllers: ST7789, ST7735, ILI9341 over SPI.
      Buttons connect between a GPIO pin and GND (internal pull-ups are used).</p>
      <pre>Pico  →  TFT          (default wiring, change it in Hardware)
GP10  →  SCK / CLK
GP11  →  MOSI / DIN / SDA
GP9   →  CS
GP8   →  DC / RS
GP12  →  RST
GP13  →  BL (backlight)
3V3   →  VCC        GND → GND</pre>
      <h3>Uploading</h3>
      <p>1. Flash MicroPython (1.20+) onto the Pico/Pico 2. 2. Open PiLua in Chrome or Edge (served from <code>http://localhost</code>).
      3. Click <b>Upload to Pico</b> and choose the board's serial port. PiLua writes <code>main.py</code>, <code>game*.py</code>, <code>pge*.py</code> and
      <code>sprites.bin</code> and restarts the board, so the game also starts on its own at power-up.
      Without Web Serial, use <b>Export ZIP</b> and copy the four files with Thonny.</p>`;
  }

  // ------------------------------------------------------------------ multiplayer coding
  // Everyone in a session works on the host's project. Typing goes out as small edits, and each one
  // carries the length the text should have afterwards: if two people's edits ever cross and the
  // copies drift apart, the host's copy wins and is sent out again. Everything else (sprites, the
  // script list, settings) goes out as the whole project, but only when it really changed.
  let mpSess = null, mpMode = null, mpApplying = false, mpLastMeta = '', mpMetaTimer = null;
  const mpCursors = new Map();       // player id -> { sid, line, ch }
  let mpMarks = [];
  const BACKUP_KEY = 'pilua.project.before-multiplayer';
  const sidOf = (s) => s.id || (s.id = Math.random().toString(36).slice(2, 10));
  const scriptById = (id) => P.scripts.find(s => s.id === id);
  const mpName = () => { try { return localStorage.getItem('pilua.name') || 'Player'; } catch (e) { return 'Player'; } };
  const mpLive = () => !!(mpSess && mpSess.active && mpSess.connectedCount > 0);
  function mpStatus(msg, cls) { const e = $('#mpStatus'); e.textContent = msg || ''; e.className = 'small ' + (cls || ''); }
  // the project without its code (to see if anything besides typing changed)
  const mpMeta = () => JSON.stringify(Object.assign({}, P, { scripts: P.scripts.map(sc => ({ id: sidOf(sc), name: sc.name, graph: sc.graph && { ver: sc.graph.ver, nodes: sc.graph.nodes, links: sc.graph.links } })) }));
  const mpProject = () => Object.assign(JSON.parse(JSON.stringify(P)), { scripts: P.scripts.map(sc => ({ id: sidOf(sc), name: sc.name, code: sc.code, graph: sc.graph })) });

  mpHook = () => {
    if (!mpLive() || mpApplying) return;
    clearTimeout(mpMetaTimer);
    mpMetaTimer = setTimeout(() => {
      if (!mpLive()) return;
      const m = mpMeta();
      if (m === mpLastMeta) return;
      mpLastMeta = m;
      mpSess.broadcast({ t: 'meta', p: mpProject() });
    }, 400);
  };
  // my typing -> everyone
  editor.on('change', (cm, ch) => {
    if (!mpLive() || mpApplying || ch.origin === 'remote' || ch.origin === 'setValue') return;
    const sc = P.scripts[curScript]; if (!sc) return;
    mpSess.broadcast({ t: 'edit', sid: sidOf(sc), from: ch.from, to: ch.to, text: ch.text.join('\n'), len: cm.getValue().length });
  });
  // my cursor -> everyone (a few times a second at most)
  let mpCurT = 0, mpCurTimer = null;
  editor.on('cursorActivity', (cm) => {
    if (!mpLive()) return;
    const send = () => { const sc = P.scripts[curScript]; if (!sc || !mpLive()) return; const c = cm.getCursor(); mpCurT = Date.now(); mpSess.broadcast({ t: 'cur', sid: sidOf(sc), line: c.line, ch: c.ch }); };
    clearTimeout(mpCurTimer);
    if (Date.now() - mpCurT > 120) send(); else mpCurTimer = setTimeout(send, 120);
  });
  // everyone else's cursors, in the script I'm looking at
  function mpRenderCursors() {
    mpMarks.forEach(m => m.clear()); mpMarks = [];
    if (!hasCM || !mpLive()) return;
    const sc = P.scripts[curScript]; if (!sc) return;
    for (const [id, c] of mpCursors) {
      const pl = mpSess.players.get(id); if (!pl || c.sid !== sc.id) continue;
      const w = document.createElement('span'); w.className = 'mpcur'; w.style.borderColor = pl.color;
      const b = document.createElement('b'); b.textContent = pl.name; b.style.background = pl.color; w.appendChild(b);
      mpMarks.push(editor.setBookmark({ line: c.line, ch: c.ch }, { widget: w, insertLeft: true }));
    }
  }
  if (hasCM) editor.on('swapDoc', () => setTimeout(mpRenderCursors, 0));

  function mpApplyEdit(m) {
    const sc = scriptById(m.sid); if (!sc) return;
    const doc = docFor(sc);
    mpApplying = true;
    try { doc.replaceRange(m.text, m.from, m.to, 'remote'); } catch (e) { } finally { mpApplying = false; }
    sc.code = doc.getValue();
    if (sc.code.length !== m.len) {
      // our copies drifted apart: the host's copy is the right one
      if (mpSess.role === 'host') mpSess.broadcast({ t: 'text', sid: m.sid, code: sc.code });
      else mpSess.sendTo(mpSess.links[0], { t: 'need', sid: m.sid, only: true });
    }
    save(); mpRenderCursors();
  }
  function mpApplyText(m) {
    const sc = scriptById(m.sid); if (!sc) return;
    const doc = docFor(sc);
    if (doc.getValue() !== m.code) {
      const c = doc.getCursor();
      mpApplying = true; doc.setValue(m.code); doc.setCursor(c); mpApplying = false;
    }
    sc.code = m.code; save(); mpRenderCursors();
  }
  // someone changed sprites / scripts / settings: take theirs, but keep my own copy of any script
  // we both have (its text is kept in step by the edits)
  function mpApplyMeta(p) {
    mpApplying = true;
    const was = P.scripts[curScript];
    let reloadBlocks = false;
    const scripts = p.scripts.map(rs => {
      const loc = scriptById(rs.id);
      if (loc) {
        loc.name = rs.name;
        // node scripts: take their nodes (whole) when they changed
        const sameGraph = (a, b) => JSON.stringify(a && [a.nodes, a.links]) === JSON.stringify(b && [b.nodes, b.links]);
        if (rs.graph && !sameGraph(rs.graph, loc.graph)) {
          loc.graph = Object.assign({}, rs.graph, { view: (loc.graph && loc.graph.view) || rs.graph.view }); loc.code = rs.code || loc.code;
          const d = docs.get(loc); if (d) d.setValue(loc.code);
          if (P.scripts[curScript] === loc) reloadBlocks = true;
        }
        return loc;
      }
      return Object.assign({ id: rs.id, name: rs.name, code: rs.code || '' }, rs.graph ? { graph: rs.graph } : {});
    });
    const q = normalize(Object.assign({}, p, { scripts: [] }));
    P.maps = q.maps; P.sounds = q.sounds; P.solid = q.solid; P.sprites = q.sprites; P.palette = q.palette; P.game = q.game; P.hardware = q.hardware; P.transparent = q.transparent; P.name = q.name;
    P.scripts = scripts;
    $('#projName').value = P.name;
    curSprite = Math.min(curSprite, Math.max(0, P.sprites.length - 1));
    const ni = P.scripts.indexOf(was);
    if (ni >= 0) curScript = ni;
    else if (view === 'script') { mpApplying = false; openScript(0); mpApplying = true; }
    renderLists(); renderTabs();
    if (view === 'sprite') { if (P.sprites.length) renderSpriteEditor(); else show('empty'); }
    if (view === 'hardware') renderHardware();
    if (!running) setupScreen();
    mpLastMeta = mpMeta();
    mpApplying = false;
    if (reloadBlocks && view === 'script') openScript(curScript);
    save();
  }
  function mpLoadFull(p) {
    try { localStorage.setItem(BACKUP_KEY, JSON.stringify(P)); } catch (e) { }
    mpApplying = true;
    loadProject(normalize(p));
    mpLastMeta = mpMeta();
    mpApplying = false;
    toast('You are now editing ' + (p.name || 'the host') + ' together');
  }
  function mpOnMessage(m, link) {
    if (m.t === 'joined') {
      if (mpSess.role === 'host') {
        mpSess.sendTo(link, { t: 'full', p: mpProject(), only: true });
        mpLastMeta = mpMeta();
        mpStatus(m.peer.name + ' joined!', 'ok'); log(m.peer.name + ' joined your project.', 'ok');
      } else { mpStatus('Connected to ' + m.peer.name + '!', 'ok'); log('connected to ' + m.peer.name + "'s project.", 'ok'); }
      mpMode = null; renderMP();
    } else if (m.t === 'left') {
      mpCursors.delete(m.peer.id); mpRenderCursors();
      log((m.peer.name || 'someone') + ' left.', 'info');
      if (mpSess.role === null) mpEnded('The host left, so the session ended.');
      renderMP();
    } else if (m.t === 'full') { mpLoadFull(m.p); renderMP(); }
    else if (m.t === 'edit') mpApplyEdit(m);
    else if (m.t === 'text') mpApplyText(m);
    else if (m.t === 'need') { const sc = scriptById(m.sid); if (sc) mpSess.sendTo(link, { t: 'text', sid: m.sid, code: sc.code, only: true }); }
    else if (m.t === 'meta') mpApplyMeta(m.p);
    else if (m.t === 'cur') { mpCursors.set(m.by, { sid: m.sid, line: m.line, ch: m.ch }); mpRenderCursors(); }
  }
  function mpEnded(why) {
    mpCursors.clear(); mpRenderCursors(); mpMode = null;
    let backup = null; try { backup = localStorage.getItem(BACKUP_KEY); } catch (e) { }
    if (backup && confirm(why + '\n\nGo back to your own project? (Cancel keeps this one.)')) {
      try { loadProject(normalize(JSON.parse(backup))); localStorage.removeItem(BACKUP_KEY); } catch (e) { }
    } else if (why) toast(why);
    renderMP();
  }
  function mpSession() {
    if (!mpSess) mpSess = new PFMulti.Session(mpName(), mpOnMessage, renderMP);
    mpSess.me.name = mpName();
    return mpSess;
  }
  function renderMP() {
    const live = mpLive(), active = !!(mpSess && mpSess.active);
    $('#mpStart').hidden = active || mpMode !== null;
    $('#mpHostStep').hidden = !(mpMode === 'host' && mpSess && mpSess.pending);
    $('#mpJoinStep').hidden = !(mpMode === 'join' && !live);
    $('#mpLive').hidden = !(live || (active && mpSess.role === 'host' && !mpSess.pending));
    $('#mpMore').hidden = !(mpSess && mpSess.role === 'host');
    const ps = mpSess ? [...mpSess.players.values()] : [];
    $('#mpList').innerHTML = '';
    for (const p of ps) {
      const li = document.createElement('li'); const dot = document.createElement('i'); dot.style.background = p.color;
      li.appendChild(dot); li.appendChild(document.createTextNode(p.name + (p.id === mpSess.me.id ? ' (you)' : '')));
      $('#mpList').appendChild(li);
    }
    const chips = $('#mpPlayers'); chips.innerHTML = '';
    if (live) for (const p of ps) { const c = document.createElement('i'); c.style.background = p.color; c.textContent = (p.name || '?')[0].toUpperCase(); c.title = p.name; chips.appendChild(c); }
    $('#btnMulti').classList.toggle('on', live);
  }
  const copyText = (id) => { const t = $(id); t.select(); try { navigator.clipboard.writeText(t.value); toast('Copied!'); } catch (e) { document.execCommand('copy'); } };
  $('#btnMulti').onclick = () => { $('#mpName').value = mpName(); renderMP(); $('#mpModal').hidden = false; };
  $('#mpClose').onclick = () => { $('#mpModal').hidden = true; };
  $('#mpName').oninput = (e) => { try { localStorage.setItem('pilua.name', e.target.value.trim() || 'Player'); } catch (_) { } if (mpSess) mpSess.me.name = mpName(); };
  $('#mpHost').onclick = async () => {
    if (!window.RTCPeerConnection) { mpStatus('This browser cannot do multiplayer. Use Chrome or Edge.', 'err'); return; }
    mpSession(); mpMode = 'host'; mpStatus('Making your invite code...');
    try { $('#mpInvite').value = await mpSess.invite(); $('#mpAnswerIn').value = ''; mpStatus('Send the invite code, then paste their answer code below.'); }
    catch (e) { mpStatus('Could not make a code: ' + e.message, 'err'); }
    renderMP();
  };
  $('#mpMore').onclick = () => $('#mpHost').onclick();
  $('#mpConnect').onclick = async () => {
    try { const n = await mpSess.accept($('#mpAnswerIn').value); mpStatus('Connecting to ' + (n || 'your friend') + '...'); }
    catch (e) { mpStatus(e.message, 'err'); }
    renderMP();
  };
  $('#mpJoin').onclick = () => { mpMode = 'join'; $('#mpAnswerBox').hidden = true; $('#mpInviteIn').value = ''; mpStatus(''); renderMP(); };
  $('#mpJoinGo').onclick = async () => {
    if (!window.RTCPeerConnection) { mpStatus('This browser cannot do multiplayer. Use Chrome or Edge.', 'err'); return; }
    mpSession(); mpStatus('Making your answer code...');
    try {
      const r = await mpSess.join($('#mpInviteIn').value);
      $('#mpAnswer').value = r.code; $('#mpAnswerBox').hidden = false;
      mpStatus('Send the answer code back to ' + (r.host || 'the host') + '.');
    } catch (e) { mpStatus(e.message, 'err'); }
    renderMP();
  };
  $('#mpCopyInvite').onclick = () => copyText('#mpInvite');
  $('#mpCopyAnswer').onclick = () => copyText('#mpAnswer');
  $('#mpLeave').onclick = () => {
    if (!mpSess) return;
    const guest = mpSess.role === 'guest';
    mpSess.leave(); mpStatus('');
    if (guest) mpEnded('You left the session.'); else { mpCursors.clear(); mpRenderCursors(); mpMode = null; renderMP(); }
  };
  window.addEventListener('beforeunload', () => { if (mpSess) mpSess.leave(); });

  // ------------------------------------------------------------------ share links
  // Share copies a link with the whole project packed into it (compressed), so whoever opens it gets
  // your game ready to play and remix. Nothing is uploaded anywhere: it all lives in the link.
  const SITE = 'https://definot.github.io/pilua/';
  $('#btnGallery').onclick = () => window.open('gallery.html', '_blank');
  $('#btnShare').onclick = async () => {
    try {
      const code = await PFMulti.pack(JSON.parse(JSON.stringify(P)));
      const base = /^https?:$/.test(location.protocol) && !/^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? location.href.split('#')[0] : SITE;
      const url = base + '#p=' + code;
      try { await navigator.clipboard.writeText(url); } catch (e) { prompt('Copy this link:', url); }
      toast('Link copied!');
      log('share link copied (' + url.length + ' characters). Whoever opens it gets "' + P.name + '" with all its code, sprites and maps.', 'ok');
      log('want everyone to play it? open the Gallery and press "+ Add your game".', 'info');
      if (url.length > 2000) log('that link is too long for one Discord message (2000 max): send it as a .txt file, or use Save and send the project file.', 'info');
    } catch (e) { log('could not make a share link: ' + e.message, 'err'); }
  };
  async function openSharedLink() {
    const m = /#p=(PILUA-[A-Za-z0-9_-]+)/.exec(location.hash);
    if (!m) return;
    history.replaceState(null, '', location.href.split('#')[0]);
    let p;
    try { p = await PFMulti.unpack(m[1]); } catch (e) { log('that share link is broken or cut off: ' + e.message, 'err'); return; }
    if (!p || !Array.isArray(p.scripts)) { log('that share link has no project in it.', 'err'); return; }
    if (!confirm('Open the shared project "' + (p.name || 'Untitled') + '"?\n\nYour current project is kept as a backup (open the file you saved, or Undo by reloading the backup).')) return;
    try { localStorage.setItem('pilua.project.before-share', JSON.stringify(P)); } catch (e) { }
    loadProject(keepMyHardware(normalize(p)));
    toast('Opened ' + P.name + ' - press F5 to play');
    log('your Hardware settings (board, screen, pins, touch) were kept.', 'info');
    log('opened the shared project "' + P.name + '". press F5 (Run) to play it.', 'ok');
  }

  // ------------------------------------------------------------------ boot
  function loadProject(p) {
    stopGame(true);
    P = normalize(p); docs.clear(); undo.clear(); curSprite = 0; curScript = 0; tabs = []; selected = null;
    $('#projName').value = P.name;
    save(); setupScreen();
    const m = P.scripts.findIndex(s => s.name === 'main');
    openScript(m >= 0 ? m : 0);
  }
  renderHelp();
  loadProject(loadInitial());
  openSharedLink();
  serialUI();
  if (!hasCM) log('no internet, so the code editor is plain text for now.', 'info');
  log('PiLua ' + VERSION + ' ready.', 'info');
})();
