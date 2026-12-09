// PiLua game gallery: shows the games in gallery.json, plays them in the page, and helps people
// send their own (as a GitHub issue, so every game is checked before it shows up).
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const REPO = 'definot/pilua';
  const EDITOR = new URL('./', location.href).href;
  const KEYMAP = { ArrowLeft: 0, ArrowRight: 1, ArrowUp: 2, ArrowDown: 3, KeyZ: 4, KeyX: 5, KeyA: 6, KeyS: 7, Space: 8 };
  const MOUSEBIT = { 0: 1, 2: 2, 1: 4 };
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // ---- running a project (the same steps as the editor's preview)
  function boot(p, log) {
    const r = Transpiler.toJS(PicoExport.scriptsOf(p));
    const compiled = PicoRuntimeJS.compileGame(r.code);
    const m = new PicoRuntimeJS.Machine({
      w: p.game.w, h: p.game.h, palette: p.palette, transparent: p.transparent,
      sprites: p.sprites.map(s => ({ name: s.name, w: s.w, h: s.h, fps: s.fps, frames: s.frames.map(f => Uint8Array.from(f)) })),
      log: log || (() => { }), clock: 125, onHw: () => { }, saveName: 'gallery-' + p.name,
    });
    const G = PicoRuntimeJS.RT.$G;
    G.c = 0;
    const g = compiled(m.api, PicoRuntimeJS.RT);
    const game = { _update: g._update || g.update, _draw: g._draw || g.draw, $get: g.$get };
    const init = g._init || g.init;
    if (init) { G.c = 0; init(); }
    let scene = null, fns = { u: game._update, d: game._draw };
    return {
      m, posTable: r.posTable,
      step() {
        m.poll();
        if (m.scene !== scene) {
          scene = m.scene;
          if (scene === null) fns = { u: game._update, d: game._draw };
          else {
            fns = { u: game.$get(scene + '_update'), d: game.$get(scene + '_draw') };
            const fi = game.$get(scene + '_init'); if (fi) { G.c = 0; fi(); }
          }
        }
        G.c = 0; if (fns.u) fns.u();
        G.c = 0; if (fns.d) fns.d();
        m.endFrame();
      },
      paint(ctx, img) {
        const fb = m.fb, d = img.data, rgb = m.palette;
        for (let i = 0; i < fb.length; i++) { const c = rgb[fb[i]]; d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; }
        ctx.putImageData(img, 0, 0);
      },
    };
  }
  function prep(p) {
    const d = PFSample.blankProject();
    p.palette = p.palette && p.palette.length === 16 ? p.palette : d.palette;
    p.game = Object.assign({}, d.game, p.game);
    p.sprites = p.sprites || []; p.scripts = p.scripts || []; p.maps = p.maps || []; p.solid = p.solid || [];
    if (p.transparent === undefined) p.transparent = d.transparent;
    return p;
  }

  // ---- likes and plays. Likes are the 👍 on each game's GitHub issue (so they count for everyone);
  // "played" is how often YOU played it (kept in this browser only).
  const store = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') || d; } catch (e) { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  const keyOf = (item) => item.title + '|' + item.by;
  let issues = {};          // title -> { url, likes }
  async function loadLikes() {
    try {
      const r = await fetch('https://api.github.com/repos/' + REPO + '/issues?labels=gallery&state=all&per_page=100');
      if (!r.ok) return;
      for (const i of await r.json()) {
        const t = String(i.title || '').replace(/^Gallery:\s*/i, '').trim().toLowerCase();
        if (t && !issues[t]) issues[t] = { url: i.html_url, likes: (i.reactions && (i.reactions['+1'] + i.reactions.heart)) || 0 };
      }
    } catch (e) { }
  }
  function likeInfo(item) {
    const g = issues[String(item.title).trim().toLowerCase()], mine = store('pilua.gallery.likes', {})[keyOf(item)];
    return { n: (g ? g.likes : 0) + (mine && !(g && g.likes) ? 1 : 0), mine: !!mine, url: g && g.url };
  }
  function showLike(card, item) {
    const L = likeInfo(item), b = card.querySelector('.like');
    b.textContent = (L.mine ? '♥ ' : '♡ ') + L.n; b.classList.toggle('on', L.mine);
    b.title = L.url ? 'Like it! (opens its GitHub page: give it a 👍 there so it counts for everyone)' : 'Like it';
  }
  // ---- sound preview: the game's longest sound (its music, usually)
  let tuneM = null, tuneBtn = null;
  function stopTune() { if (tuneM) { clearInterval(tuneM.timer); tuneM.m.silence(); } if (tuneBtn) tuneBtn.textContent = '♪'; tuneM = tuneBtn = null; }
  function playTune(p, btn) {
    const was = tuneBtn; stopTune(); if (was === btn) return;
    const snds = (p.sounds || []).filter(a => a && Array.isArray(a.steps));
    if (!snds.length) return;
    const a = snds.map(x => [PicoExport.songSteps(x), x]).sort((u, v) => v[0].length - u[0].length)[0];
    const m = new PicoRuntimeJS.Machine({ w: 8, h: 8, palette: p.palette, transparent: 0, sprites: [], saveName: 'tune' });
    const wv = { triangle: 1, saw: 2, noise: 3 }[a[1].wave] || 0;
    m.snd.loop = false; m.sndPlay(1, m.sndNotes(a[0].map(n => n || 'R').join(' '), a[1].ms || 120, a[1].vol || 50).map(n => [n[0], n[1], n[2], wv]));
    tuneM = { m, timer: setInterval(() => { m.sndTick(); if (!m.snd.q[1]) stopTune(); }, 10) };
    tuneBtn = btn; btn.textContent = '■';
  }
  // ---- remix: open a copy as your own new project (with a note saying whose game it was)
  async function remix(item, p) {
    const r = JSON.parse(JSON.stringify(p));
    r.name = String(item.title).slice(0, 30) + ' remix';
    const s = (r.scripts || []).find(x => !x.blocks && !x.graph && typeof x.code === 'string');
    if (s) s.code = '-- remix of "' + item.title + '" by ' + item.by + ' (from the PiLua gallery)\n' + s.code;
    location.href = EDITOR + '#p=' + await PFMulti.pack(r);
  }

  // ---- the cards
  const cards = [];
  async function load() {
    let list = [];
    try { list = await (await fetch('gallery.json', { cache: 'no-store' })).json(); }
    catch (e) { $('#grid').innerHTML = '<p class="gmuted">Could not load the gallery.</p>'; return; }
    const likes = loadLikes();
    const grid = $('#grid'); grid.textContent = '';
    list.forEach((item, idx) => {
      const card = document.createElement('div');
      card.className = 'gcard';
      card.innerHTML = '<div class="gthumb"><canvas></canvas></div><div class="gbody"><b>' + esc(item.title) + '</b><span class="gby">by ' + esc(item.by) + (item.blocks ? ' <i class="gtag">VPiLua</i>' : '') + '</span><p>' + esc(item.about) + '</p>' +
        '<div class="grow"><button class="gbtn primary play">Play</button><button class="gbtn board" title="Put it on your board over USB">On my board</button><a class="gbtn" href="' + esc(EDITOR + '#p=' + item.code) + '">Open in PiLua</a></div>' +
        '<div class="grow gsub"><button class="gbtn like">♡ 0</button><button class="gbtn tune" title="Listen to its music" hidden>♪</button><button class="gbtn remix" title="Make your own version: opens a copy as a new project">Remix</button><span class="gplays gmuted"></span></div></div>';
      grid.appendChild(card);
      cards.push({ item, card, idx });
    });
    if (!list.length) { grid.innerHTML = '<p class="gmuted">No games yet. Be the first!</p>'; return; }
    likes.then(() => { cards.forEach(c => showLike(c.card, c.item)); sortCards(); });
    for (const { item, card } of cards) {
      showLike(card, item); showPlays(card, item);
      card.querySelector('.like').onclick = () => {
        const all = store('pilua.gallery.likes', {}), k = keyOf(item), L = likeInfo(item);
        if (all[k]) delete all[k]; else { all[k] = 1; if (L.url) window.open(L.url, '_blank', 'noopener'); }
        keep('pilua.gallery.likes', all); showLike(card, item);
      };
      let p;
      try { p = prep(await PFMulti.unpack(item.code)); } catch (e) { card.querySelector('.gthumb').textContent = 'broken link'; continue; }
      if ((p.sounds || []).length) { const t = card.querySelector('.tune'); t.hidden = false; t.onclick = () => playTune(p, t); }
      card.querySelector('.remix').onclick = () => remix(item, p);
      // thumbnail: what the game shows after a second
      try {
        const cv = card.querySelector('canvas'); cv.width = p.game.w; cv.height = p.game.h;
        const run = boot(p);
        for (let i = 0; i < 80; i++) run.step();
        run.m.silence && run.m.silence();
        const ctx = cv.getContext('2d');
        run.paint(ctx, ctx.createImageData(p.game.w, p.game.h));
      } catch (e) { card.querySelector('.gthumb').classList.add('gerr'); }
      card.querySelector('.play').onclick = () => { countPlay(item, card); play(item, p); };
      card.querySelector('.board').onclick = () => { countPlay(item, card); play(item, p); toBoard(item, p); };
    }
  }
  function countPlay(item, card) { const all = store('pilua.gallery.plays', {}); all[keyOf(item)] = (all[keyOf(item)] || 0) + 1; keep('pilua.gallery.plays', all); showPlays(card, item); }
  function showPlays(card, item) { const n = store('pilua.gallery.plays', {})[keyOf(item)] || 0; card.querySelector('.gplays').textContent = n ? 'you played it ' + n + '×' : ''; }
  // sort and search
  function sortCards() {
    const how = $('#gSort').value, q = $('#gFind').value.trim().toLowerCase(), plays = store('pilua.gallery.plays', {});
    const list = cards.slice();
    if (how === 'liked') list.sort((a, b) => likeInfo(b.item).n - likeInfo(a.item).n || a.idx - b.idx);
    else if (how === 'played') list.sort((a, b) => (plays[keyOf(b.item)] || 0) - (plays[keyOf(a.item)] || 0) || a.idx - b.idx);
    else if (how === 'az') list.sort((a, b) => String(a.item.title).localeCompare(String(b.item.title)));
    else if (how === 'new') list.sort((a, b) => b.idx - a.idx);
    const grid = $('#grid');
    for (const c of list) {
      c.card.hidden = !!q && !(c.item.title + ' ' + c.item.by + ' ' + c.item.about).toLowerCase().includes(q);
      grid.appendChild(c.card);
    }
  }
  $('#gSort').onchange = sortCards;
  $('#gFind').oninput = sortCards;

  // ---- the player
  let raf = 0, cur = null;
  function play(item, p) {
    stop();
    $('#playTitle').textContent = item.title;
    $('#playBy').textContent = 'by ' + item.by;
    $('#playOpen').href = EDITOR + '#p=' + item.code;
    $('#playBoard').onclick = () => toBoard(item, p);
    $('#playLog').textContent = '';
    $('#player').hidden = false;
    const cv = $('#playScreen'); cv.width = p.game.w; cv.height = p.game.h;
    const k = Math.max(1, Math.floor(Math.min((innerWidth - 80) / p.game.w, (innerHeight - 220) / p.game.h)));
    cv.style.width = p.game.w * k + 'px'; cv.style.height = p.game.h * k + 'px';
    const ctx = cv.getContext('2d'), img = ctx.createImageData(p.game.w, p.game.h);
    const say = (t, cls) => { const s = document.createElement('div'); s.textContent = t; if (cls) s.className = cls; $('#playLog').appendChild(s); $('#playLog').scrollTop = 1e9; };
    try { cur = boot(p, (m) => say(String(m))); } catch (e) { say('This game has an error: ' + (e.luaMsg || e.message), 'err'); return; }
    const frameMs = 1000 / (p.game.fps || 30);
    let last = performance.now(), acc = 0;
    const loop = (now) => {
      acc += Math.min(now - last, 250); last = now;
      let stepped = false;
      while (acc >= frameMs) {
        acc -= frameMs; stepped = true;
        try { cur.step(); } catch (e) { say('The game stopped: ' + (e.luaMsg || e.message), 'err'); stop(); return; }
      }
      if (stepped) cur.paint(ctx, img);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  }
  // ---- play on my board: the game, with YOUR screen / buttons / board from the PiLua editor (same browser),
  // converted and uploaded over USB like the editor's Upload button
  let boardBusy = false;
  async function toBoard(item, p) {
    const say = (t, cls) => { const s = document.createElement('div'); s.textContent = t; if (cls) s.className = cls; $('#playLog').appendChild(s); $('#playLog').scrollTop = 1e9; };
    if (boardBusy) return;
    if (!('serial' in navigator)) { say('Your browser can\'t talk to USB boards: use Chrome or Edge.', 'err'); return; }
    let mine = null;
    try { mine = JSON.parse(localStorage.getItem('pilua.project.v2') || 'null'); } catch (e) { }
    if (!mine || !mine.hardware) { say('Open PiLua once and set up your board in Hardware settings first (that is where your screen and button pins come from).', 'err'); return; }
    const game = Object.assign({}, p, { name: item.title || p.name, hardware: Object.assign({}, p.hardware, mine.hardware) });
    // a game bigger than your screen is shrunk to fit it (the engine draws it scaled)
    const hw = game.hardware, sc = game.game.scale || 1;
    if (game.game.w * sc > hw.width || game.game.h * sc > hw.height) say('Heads up: this game is ' + game.game.w + '×' + game.game.h + ', your screen is ' + hw.width + '×' + hw.height + ': part of it may be cut off.');
    let files;
    try { files = PicoExport.buildFiles(game); } catch (e) { say('Could not convert it: ' + (e.luaMsg || e.message), 'err'); return; }
    const ser = new PicoExport.PicoSerial(() => { });
    boardBusy = true; $('#playBoard').disabled = true;
    try {
      // a board you already picked before connects by itself; otherwise the browser asks which one
      const known = await navigator.serial.getPorts();
      await ser.connect(known.length === 1 ? known[0] : undefined);
      say('Connected. Checking the board...');
      const info = await ser.probe();
      if (!info.mp) { say('That board has no MicroPython yet: open PiLua, plug it in and click Firmware, then try again.', 'err'); return; }
      say('Uploading "' + game.name + '" (' + files.length + ' files)...');
      await ser.run(files, (m) => say(m));
      say('Done! It is running on your board now. It starts by itself every time the board is switched on (until you upload another game).', 'ok');
    } catch (e) {
      if (e.name === 'NotFoundError') say('No board picked.');
      else say('Upload failed: ' + e.message, 'err');
    } finally {
      try { if (ser.connected) await ser.disconnect(); } catch (e) { }
      boardBusy = false; $('#playBoard').disabled = false;
    }
  }

  function stop() { stopTune(); cancelAnimationFrame(raf); if (cur && cur.m.silence) cur.m.silence(); cur = null; }
  $('#playClose').onclick = () => { stop(); $('#player').hidden = true; };
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { stop(); $('#player').hidden = true; $('#adder').hidden = true; }
    if (cur && e.code in KEYMAP) { cur.m.keys |= 1 << KEYMAP[e.code]; e.preventDefault(); }
  });
  window.addEventListener('keyup', (e) => { if (cur && e.code in KEYMAP) cur.m.keys &= ~(1 << KEYMAP[e.code]); });
  window.addEventListener('blur', () => { if (cur) { cur.m.keys = 0; cur.m.mkeys = 0; } });
  const scr = $('#playScreen');
  const mouse = (e) => { if (!cur) return; const r = scr.getBoundingClientRect(); cur.m.mouseMove((e.clientX - r.left) * scr.width / r.width, (e.clientY - r.top) * scr.height / r.height); };
  window.addEventListener('pointermove', mouse);
  scr.style.touchAction = 'none';
  scr.addEventListener('pointerdown', (e) => { if (!cur || !(e.button in MOUSEBIT)) return; e.preventDefault(); mouse(e); cur.m.mkeys |= MOUSEBIT[e.button]; cur.m.mclick |= MOUSEBIT[e.button]; });
  window.addEventListener('pointerup', (e) => { if (cur && e.button in MOUSEBIT) cur.m.mkeys &= ~MOUSEBIT[e.button]; });
  window.addEventListener('pointercancel', () => { if (cur) cur.m.mkeys &= ~1; });
  scr.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---- add your game: checks the link, then opens a ready-made GitHub issue
  $('#addGame').onclick = () => { $('#adder').hidden = false; $('#fMsg').textContent = ''; $('#fTitle').focus(); };
  $('#addCancel').onclick = () => { $('#adder').hidden = true; };
  $('#addForm').onsubmit = async (e) => {
    e.preventDefault();
    const msg = $('#fMsg');
    const m = /PILUA-[A-Za-z0-9_-]+/.exec($('#fLink').value);
    if (!m) { msg.textContent = 'That doesn\'t look like a PiLua share link. In PiLua press Share, then paste here.'; return; }
    let p;
    try { p = await PFMulti.unpack(m[0]); } catch (x) { msg.textContent = 'That link is broken or cut off. Copy it again with Share.'; return; }
    if (!p || !Array.isArray(p.scripts)) { msg.textContent = 'That link has no game in it.'; return; }
    const entry = { title: $('#fTitle').value.trim(), by: $('#fBy').value.trim(), about: $('#fAbout').value.trim(), blocks: p.scripts.some(s => s.blocks || s.graph) || undefined, code: m[0] };
    const body = 'Please add my game to the PiLua gallery!\n\n**' + entry.title + '** by ' + entry.by + '\n' + entry.about + '\n\nPlay it: ' + EDITOR + '#p=' + entry.code + '\n\n<details><summary>gallery.json entry</summary>\n\n```json\n' + JSON.stringify(entry) + '\n```\n</details>\n';
    let url = 'https://github.com/' + REPO + '/issues/new?labels=gallery&title=' + encodeURIComponent('Gallery: ' + entry.title) + '&body=' + encodeURIComponent(body);
    if (url.length > 7500) {
      // too long for a link: copy the text, they paste it on GitHub
      try { await navigator.clipboard.writeText(body); } catch (x) { }
      url = 'https://github.com/' + REPO + '/issues/new?labels=gallery&title=' + encodeURIComponent('Gallery: ' + entry.title) + '&body=' + encodeURIComponent('(paste here with Ctrl+V: your game was copied)');
      msg.textContent = 'Your game is big, so it was copied: on the GitHub page, click in the big box and press Ctrl+V, then "Submit new issue".';
    } else msg.textContent = 'On the GitHub page, press "Submit new issue". Thanks!';
    window.open(url, '_blank', 'noopener');
  };

  load();
})();
