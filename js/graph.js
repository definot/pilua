// VPiLua: make games by joining nodes with wires (like Unreal, but simpler). Every wire means
// "then do this" and starts at an event (Create, Step, Draw ...). Values are typed straight into the
// nodes, GameMaker style:  x + 2,  irnd(1, 10),  mouse_x().  A VPiLua script stores the graph (s.graph)
// and the Lua it makes (s.code), so running, the Pico, sharing and multiplayer all work unchanged.
(function (global) {
  'use strict';

  // ------------------------------------------------------------------ what the nodes are
  const CATS = {
    event: { name: 'Events', color: '#b3261e', icon: 'event' },
    flow: { name: 'Checks and loops', color: '#5b6170', icon: 'control' },
    vars: { name: 'Variables', color: '#a0522d', icon: 'var' },
    draw: { name: 'Drawing', color: '#2563eb', icon: 'draw' },
    move: { name: 'Movement', color: '#15924a', icon: 'move' },
    audio: { name: 'Audio', color: '#8b46c9', icon: 'sound' },
    fx: { name: 'Particles', color: '#b8860b', icon: 'fx' },
    scene: { name: 'Scenes', color: '#0f8f8f', icon: 'scene' },
  };
  const VERSION = 2;
  const BUTTONS = [['A', 'a'], ['B', 'b'], ['X', 'x'], ['Y', 'y'], ['left', 'left'], ['right', 'right'], ['up', 'up'], ['down', 'down'], ['BOOTSEL', 'bootsel']];
  const NOTES = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'B5', 'C6'].map(n => [n, n]);
  const COLOUR_NAMES = ['black', 'dark blue', 'plum', 'dark green', 'brown', 'dark grey', 'light grey', 'white', 'red', 'orange', 'yellow', 'green', 'blue', 'lavender', 'pink', 'peach'];
  const OPS = [['=', '=='], ['≠', '~='], ['>', '>'], ['<', '<'], ['≥', '>='], ['≤', '<=']];
  const HOW = [['pressed', 'pressed'], ['held', 'held']];

  // field: [name, label, kind, default, options]
  //   kind: expr (a value you type: 5, x + 2, irnd(1, 10)), text (words, {score} puts a value in),
  //         var (a variable name), check, select, colour, sprite, map, map? (a map or none)
  // spec: { cat, title, event?, outsX? ([name, label] extra "then" wires), next? (label of the main wire), f, stmt(F, E, T) }
  const q = (s) => JSON.stringify(String(s));
  const D = {};
  const def = (type, spec) => { D[type] = Object.assign({ f: [] }, spec); };
  const X = (name, label, d) => [name, label, 'expr', d];
  const C = (d) => ['c', 'colour', 'colour', d];
  const V = (name, label, d) => [name, label, 'var', d];
  // events
  def('ev_create', { cat: 'event', title: 'Create', event: 'init', help: 'Runs once when the game starts. Set your variables here.' });
  def('ev_step', { cat: 'event', title: 'Step', event: 'update', help: 'Runs every frame, 30 times a second. Move things and check buttons here.' });
  def('ev_draw', { cat: 'event', title: 'Draw', event: 'draw', help: 'Runs every frame after Step. Draw everything here, starting with Clear Screen.' });
  def('ev_button', { cat: 'event', title: 'Button', event: 'button', f: [['btn', 'button', 'select', 'a', BUTTONS], ['how', 'when', 'select', 'pressed', HOW]], help: 'In the preview: arrows, Z = A, X = B, A = X, S = Y, Space = BOOTSEL.' });
  def('ev_mouse', { cat: 'event', title: 'Mouse Left Pressed', event: 'mouse' });
  def('ev_scene', { cat: 'scene', title: 'Scene Event', event: 'scene', f: [['name', 'scene', 'name', 'menu'], ['part', 'event', 'select', 'init', [['Create', 'init'], ['Step', 'update'], ['Draw', 'draw']]]], help: 'The events of another scene (a menu, a game over screen ...). Switch to it with Go To Scene.' });
  // checks and loops: "then" runs when it's true, "else" when not, "next" after, either way
  const IF = { outsX: [['true', 'then'], ['false', 'else']], next: 'next' };
  def('if', Object.assign({ cat: 'flow', title: 'If Variable', f: [X('a', 'if', 'x'), ['op', 'is', 'select', '>', OPS], X('b', 'than', '100')], test: (F, E) => E('a') + ' ' + F('op') + ' ' + E('b'), help: 'Compares two values. Then runs when it is true, else when it is not, next runs after either way.' }, IF));
  def('ifbtn', Object.assign({ cat: 'flow', title: 'If Button', f: [['btn', 'button', 'select', 'right', BUTTONS], ['how', '', 'select', 'held', HOW]], test: (F) => (F('how') === 'pressed' ? 'button_pressed(' : 'button(') + q(F('btn')) + ')' }, IF));
  def('ifmouse', Object.assign({ cat: 'flow', title: 'If Mouse Held', test: () => 'mouse_button("left")' }, IF));
  def('ifnear', Object.assign({ cat: 'flow', title: 'If Close To', f: [X('x1', 'x', 'x'), X('y1', 'y', 'y'), X('x2', 'other x', '80'), X('y2', 'other y', '64'), X('r', 'closer than', '8')], test: (F, E) => 'dist(' + E('x1') + ', ' + E('y1') + ', ' + E('x2') + ', ' + E('y2') + ') < ' + E('r'), help: 'True when the two spots are closer than this many pixels: picking up coins, getting hit ...' }, IF));
  def('iftouch', Object.assign({ cat: 'flow', title: 'If Sprites Touch', f: [['a', 'sprite', 'sprite', ''], X('ax', 'at x', 'x'), X('ay', 'at y', 'y'), ['b', 'other sprite', 'sprite', ''], X('bx', 'at x', '80'), X('by', 'at y', '64')], test: (F, E) => 'touching(' + q(F('a')) + ', ' + E('ax') + ', ' + E('ay') + ', ' + q(F('b')) + ', ' + E('bx') + ', ' + E('by') + ')' }, IF));
  def('ifwall', Object.assign({ cat: 'flow', title: 'If Wall At', f: [['m', 'map', 'map', ''], X('x', 'x', 'x'), X('y', 'y', 'y + 9')], test: (F, E) => 'solid_at(' + q(F('m')) + ', ' + E('x') + ', ' + E('y') + ')', help: 'True when that spot of the map is a tile ticked "solid" in the map editor.' }, IF));
  def('ifchance', Object.assign({ cat: 'flow', title: 'If Chance', f: [X('n', '1 in', '10')], test: (F, E) => 'irnd(1, ' + E('n') + ') == 1', help: 'Random: true about once every this many times.' }, IF));
  def('repeat', { cat: 'flow', title: 'Repeat', outsX: [['body', 'do']], next: 'next', f: [X('n', 'times', '10')], help: 'Runs "do" this many times, then goes on to next. Inside, the variable i counts 1, 2, 3 ...' });
  def('while', { cat: 'flow', title: 'While', outsX: [['body', 'do']], next: 'next', f: [X('a', 'while', 'x'), ['op', 'is', 'select', '<', OPS], X('b', 'than', '100')], help: 'Careful: if it never stops being true, the game freezes!' });
  // variables
  def('set', { cat: 'vars', title: 'Set Variable', f: [V('var', 'variable', 'x'), X('v', 'value', '0'), ['rel', 'relative (add to it)', 'check', false]], stmt: (F, E) => F('var') + ' = ' + (F('rel') ? F('var') + ' + ' + E('v', true) : E('v')), help: 'Gives a variable a value. Tick "relative" to add to it instead: x, 2 relative = move right 2.' });
  def('log', { cat: 'vars', title: 'Show Debug Message', f: [['t', 'message', 'text', 'x is {x}']], stmt: (F, E, T) => 'log(' + T('t') + ')', help: 'Shows a message under the preview: great for finding bugs. {x} shows the value of x.' });
  // drawing
  def('cls', { cat: 'draw', title: 'Clear Screen', f: [C('1')], stmt: (F) => 'cls(' + F('c') + ')' });
  def('spr', { cat: 'draw', title: 'Draw Sprite', f: [['s', 'sprite', 'sprite', ''], X('x', 'x', 'x'), X('y', 'y', 'y')], stmt: (F, E) => 'spr(' + q(F('s')) + ', ' + E('x') + ', ' + E('y') + ')' });
  def('text', { cat: 'draw', title: 'Draw Text', f: [['t', 'text', 'text', 'score: {score}'], X('x', 'x', '2'), X('y', 'y', '2'), C('7')], stmt: (F, E, T) => 'print(' + T('t') + ', ' + E('x') + ', ' + E('y') + ', ' + F('c') + ')', help: 'Put a variable in curly brackets to show its value: score: {score}' });
  def('circle', { cat: 'draw', title: 'Draw Circle', f: [['fill', 'style', 'select', 'circfill', [['filled', 'circfill'], ['outline', 'circ']]], X('x', 'x', 'x'), X('y', 'y', 'y'), X('r', 'radius', '6'), C('8')], stmt: (F, E) => F('fill') + '(' + E('x') + ', ' + E('y') + ', ' + E('r') + ', ' + F('c') + ')' });
  def('rect', { cat: 'draw', title: 'Draw Rectangle', f: [['fill', 'style', 'select', 'rectfill', [['filled', 'rectfill'], ['outline', 'rect']]], X('x', 'x', '10'), X('y', 'y', '10'), X('w', 'width', '20'), X('h', 'height', '10'), C('12')], stmt: (F, E) => F('fill') + '(' + E('x') + ', ' + E('y') + ', ' + E('w') + ', ' + E('h') + ', ' + F('c') + ')' });
  def('line', { cat: 'draw', title: 'Draw Line', f: [X('x1', 'x1', '0'), X('y1', 'y1', '0'), X('x2', 'x2', '40'), X('y2', 'y2', '40'), C('7')], stmt: (F, E) => 'line(' + E('x1') + ', ' + E('y1') + ', ' + E('x2') + ', ' + E('y2') + ', ' + F('c') + ')' });
  def('map', { cat: 'draw', title: 'Draw Map', f: [['m', 'map', 'map', '']], stmt: (F) => 'map(' + q(F('m')) + ', 0, 0)' });
  def('follow', { cat: 'draw', title: 'Camera Follow', f: [X('x', 'x', 'x'), X('y', 'y', 'y'), ['m', 'stay in map', 'map?', '']], stmt: (F, E) => 'follow(' + E('x') + ', ' + E('y') + ', 0.15' + (F('m') ? ', ' + q(F('m')) : '') + ')', help: 'The camera glides after this spot. Put it before Draw Map.' });
  def('camreset', { cat: 'draw', title: 'Reset Camera', stmt: () => 'camera()', help: 'Use it before drawing the score, so the score stays still.' });
  // movement
  def('towards', { cat: 'move', title: 'Move Towards', f: [V('vx', 'x variable', 'x'), V('vy', 'y variable', 'y'), X('tx', 'target x', 'mouse_x()'), X('ty', 'target y', 'mouse_y()'), X('s', 'speed', '2')], stmt: (F, E) => F('vx') + ', ' + F('vy') + ' = move_towards(' + F('vx') + ', ' + F('vy') + ', ' + E('tx') + ', ' + E('ty') + ', ' + E('s') + ')' });
  def('collide', { cat: 'move', title: 'Move And Collide', f: [V('vx', 'x variable', 'x'), V('vy', 'y variable', 'y'), X('dx', 'move x', '2'), X('dy', 'move y', '0'), ['m', 'map', 'map', ''], X('w', 'width', '8'), X('h', 'height', '8')], stmt: (F, E) => F('vx') + ', ' + F('vy') + ' = move_and_collide(' + q(F('m')) + ', ' + F('vx') + ', ' + F('vy') + ', ' + E('dx') + ', ' + E('dy') + ', ' + E('w') + ', ' + E('h') + ')', help: 'Moves the box but stops at tiles ticked "solid" in the map editor.' });
  // audio + particles
  def('beep', { cat: 'audio', title: 'Play Note', f: [['n', 'note', 'select', 'C5', NOTES], X('ms', 'length (ms)', '100')], stmt: (F, E) => 'beep(' + q(F('n')) + ', ' + E('ms') + ')' });
  def('tune', { cat: 'audio', title: 'Play Tune', f: [['t', 'notes', 'name', 'C4 E4 G4 C5:2']], stmt: (F) => 'tune(' + q(F('t')) + ')' });
  def('sfx', { cat: 'audio', title: 'Play Sound', f: [['n', 'sound', 'name', 'jump']], stmt: (F) => 'sfx(' + q(F('n')) + ')' });
  def('music', { cat: 'audio', title: 'Play Music', f: [['n', 'sound', 'name', 'theme']], stmt: (F) => 'music(' + q(F('n')) + ')' });
  def('music_stop', { cat: 'audio', title: 'Stop Music', f: [], stmt: () => 'music()' });
  def('parts', { cat: 'fx', title: 'Particle Burst', f: [X('x', 'x', 'x'), X('y', 'y', 'y'), X('n', 'amount', '20'), X('s', 'speed', '2'), C('10')], stmt: (F, E) => 'particles(' + E('x') + ', ' + E('y') + ', ' + F('c') + ', ' + E('n') + ', ' + E('s') + ')', help: 'Little dots that fly out and fade: explosions, sparkles, dust.' });
  def('drawparts', { cat: 'fx', title: 'Draw Particles Now', stmt: () => 'draw_particles()', help: 'Particles draw by themselves at the end. Use this to draw them under something.' });
  // scenes
  def('scene', { cat: 'scene', title: 'Go To Scene', f: [['name', 'scene', 'name', 'menu']], stmt: (F) => 'scene(' + q(sceneName(F('name'))) + ')' });
  def('scene_main', { cat: 'scene', title: 'Go To Main Scene', stmt: () => 'scene()' });

  const sceneName = (s) => String(s || 'menu').trim().replace(/[^A-Za-z0-9_]/g, '_').replace(/^(\d)/, '_$1') || 'menu';
  const varName = (s) => String(s || 'x').trim().replace(/[^A-Za-z0-9_]/g, '_').replace(/^(\d)/, '_$1') || 'x';
  const isEvent = (n) => !!(D[n.type] && D[n.type].event);
  const hasIn = (d) => !!d && !d.event;
  // the wires going out of a node: [name, label]; the last one is "next"
  function execOuts(d) {
    if (!d) return [];
    if (d.event) return [['out', '']];
    return (d.outsX || []).concat([['out', d.next || '']]);
  }
  // a value someone typed, made into Lua (and a few GameMaker habits understood)
  function expr(v) {
    let s = String(v == null ? '' : v).trim();
    if (!s) return '0';
    if (/^-?\d+(\.\d+)?$/.test(s)) return s;
    s = s.replace(/!=/g, '~=').replace(/&&/g, ' and ').replace(/\|\|/g, ' or ').replace(/!(?!=)/g, ' not ')
      .replace(/(?<![\w.])(?:irandom_range|random_range|random)\s*\(/g, 'irnd(').replace(/\bmod\b/g, '%')
      .replace(/(?<![\w.])string\s*\(/g, 'tostring(').replace(/\bshow_debug_message\s*\(/g, 'log(');
    return s;
  }
  // words, with {expression} for values:  score: {score}  ->  "score: " .. score
  function textOf(v) {
    const s = String(v == null ? '' : v), parts = [];
    let last = 0;
    s.replace(/\{([^{}]*)\}/g, (m, e, i) => { if (i > last) parts.push(q(s.slice(last, i))); if (e.trim()) parts.push('(' + expr(e) + ')'); last = i + m.length; return m; });
    if (last < s.length || !parts.length) parts.push(q(s.slice(last)));
    return parts.join(' .. ');
  }

  // ------------------------------------------------------------------ graph -> Lua
  // returns { code, lines } where lines[i] = id of the node that made line i+1
  function generate(g) {
    const byId = new Map(g.nodes.map(n => [n.id, n]));
    const next = new Map();
    for (const l of g.links) {
      const a = byId.get(l.from[0]), b = byId.get(l.to[0]);
      if (a && b && D[a.type] && hasIn(D[b.type])) next.set(a.id + '.' + l.from[1], b);
    }
    const vars = new Set();
    let buf;
    const emit = (t, id, d) => { buf.lines.push('  '.repeat(d) + t); buf.ids.push(id); };
    const field = (n, name) => { const f = D[n.type].f.find(f => f[0] === name); return n.v && n.v[name] !== undefined ? n.v[name] : f ? f[3] : ''; };
    const tools = (n) => {
      const F = (name) => { const f = D[n.type].f.find(f => f[0] === name), v = field(n, name); return f && f[2] === 'var' ? varName(v) : f && f[2] === 'check' ? v === true || v === 'true' : v; };
      const E = (name, paren) => { const e = expr(field(n, name)); return paren && !/^-?[\w.]+$/.test(e) ? '(' + e + ')' : e; };
      const T = (name) => textOf(field(n, name));
      return { F, E, T };
    };
    function chain(n, pin, depth, path) {
      let cur = next.get(n.id + '.' + pin);
      const added = [];
      while (cur) {
        if (path.has(cur.id)) { emit('-- (the wires go round in a circle here, so PiLua stops)', cur.id, depth); break; }
        path.add(cur.id); added.push(cur.id);
        const d = D[cur.type], { F, E, T } = tools(cur);
        if (d.test) {
          emit('if ' + d.test(F, E) + ' then', cur.id, depth);
          chain(cur, 'true', depth + 1, path);
          if (next.has(cur.id + '.false')) { emit('else', cur.id, depth); chain(cur, 'false', depth + 1, path); }
          emit('end', cur.id, depth);
        } else if (cur.type === 'repeat') {
          emit('for i = 1, ' + E('n') + ' do', cur.id, depth);
          chain(cur, 'body', depth + 1, path);
          emit('end', cur.id, depth);
        } else if (cur.type === 'while') {
          emit('while ' + E('a') + ' ' + F('op') + ' ' + E('b') + ' do', cur.id, depth);
          chain(cur, 'body', depth + 1, path);
          emit('end', cur.id, depth);
        } else if (d.stmt) {
          if (cur.type === 'set') vars.add(F('var'));
          if (cur.type === 'towards' || cur.type === 'collide') { vars.add(F('vx')); vars.add(F('vy')); }
          for (const l of d.stmt(F, E, T).split('\n')) emit(l, cur.id, depth);
        }
        cur = next.get(cur.id + '.out');
      }
      for (const id of added) path.delete(id);
    }
    const parts = { init: [], update: [], draw: [] }, scenes = {};
    const events = g.nodes.filter(isEvent).sort((a, b) => a.y - b.y || a.x - b.x);
    for (const ev of events) {
      buf = { lines: [], ids: [] };
      const { F } = tools(ev);
      const kind = D[ev.type].event;
      if (kind === 'button' || kind === 'mouse') {
        emit('if ' + (kind === 'mouse' ? 'mouse_pressed("left")' : (F('how') === 'held' ? 'button(' : 'button_pressed(') + q(F('btn')) + ')') + ' then', ev.id, 1);
        chain(ev, 'out', 2, new Set());
        emit('end', ev.id, 1);
        parts.update.push(buf);
      } else {
        emit('-- ' + D[ev.type].title + ' event', ev.id, 1);
        chain(ev, 'out', 1, new Set());
        if (kind === 'scene') { const s = sceneName(F('name')); (scenes[s] = scenes[s] || { init: [], update: [], draw: [] })[F('part')].push(buf); }
        else parts[kind].push(buf);
      }
    }
    const out = { lines: ['-- made with VPiLua nodes: change the nodes, not this text'], ids: [null] };
    const add = (t, id) => { out.lines.push(t); out.ids.push(id || null); };
    // every variable a node sets starts at 0, so nothing is ever nil
    const names = [...vars].filter(v => /^[A-Za-z_]\w*$/.test(v) && v !== 'i' && !(global.Transpiler && Transpiler.API.includes(v)));
    if (names.length) { for (const v of names) add(v + ' = 0'); add(''); }
    const fn = (name, list) => {
      if (!list.length) return;
      add('function ' + name + '()');
      for (const b of list) b.lines.forEach((l, i) => add(l, b.ids[i]));
      add('end'); add('');
    };
    fn('_init', parts.init); fn('_update', parts.update); fn('_draw', parts.draw);
    for (const s in scenes) { fn(s + '_init', scenes[s].init); fn(s + '_update', scenes[s].update); fn(s + '_draw', scenes[s].draw); }
    while (out.lines.length && out.lines[out.lines.length - 1] === '') { out.lines.pop(); out.ids.pop(); }
    return { code: out.lines.join('\n') + '\n', lines: out.ids };
  }
  // the variables the graph sets (for the little suggestion list)
  const varsOf = (g) => [...new Set(g.nodes.flatMap(n => (D[n.type] ? D[n.type].f : []).filter(f => f[2] === 'var').map(f => varName(n.v[f[0]] !== undefined ? n.v[f[0]] : f[3]))))];

  // ------------------------------------------------------------------ the starter graph
  // a ball you move with the arrows, sparkles on A
  function starter() {
    let k = 0;
    const N = (type, x, y, v) => ({ id: 'n' + (++k), type, x, y, v: v || {} });
    const L = (a, ap, b) => ({ from: [a.id, ap], to: [b.id, 'in'] });
    const create = N('ev_create', 40, 40), sx = N('set', 240, 40, { var: 'x', v: '80' }), sy = N('set', 460, 40, { var: 'y', v: '64' });
    const step = N('ev_step', 40, 240);
    const r = N('ifbtn', 240, 240, { btn: 'right', how: 'held' }), mr = N('set', 460, 200, { var: 'x', v: '2', rel: true });
    const l = N('ifbtn', 460, 360, { btn: 'left', how: 'held' }), ml = N('set', 680, 330, { var: 'x', v: '-2', rel: true });
    const draw = N('ev_draw', 40, 540), cls = N('cls', 240, 540, { c: '1' }), circ = N('circle', 460, 540, { c: '8' });
    const bA = N('ev_button', 720, 40, { btn: 'a', how: 'pressed' }), pb = N('parts', 940, 40, { c: '10', n: '25', s: '3' });
    return {
      ver: VERSION, view: { x: 0, y: 0, z: 0.85 },
      nodes: [create, sx, sy, step, r, mr, l, ml, draw, cls, circ, bA, pb],
      links: [L(create, 'out', sx), L(sx, 'out', sy), L(step, 'out', r), L(r, 'true', mr), L(r, 'out', l), L(l, 'true', ml),
        L(draw, 'out', cls), L(cls, 'out', circ), L(bA, 'out', pb)],
    };
  }

  // ------------------------------------------------------------------ the editor
  const PIX = { y: '#f5c242', w: '#ffffff', b: '#9cc7ff', g: '#5ee08a', o: '#f0913a', p: '#d7b4ff', r: '#ff7b72', c: '#7ee0e0' };
  const ICONS = {
    event: ['...yy...', '..yyy...', '.yyy....', 'yyyyyyy.', '...yyy..', '...yy...', '..yy....', '..y.....'],
    control: ['...ww...', '..wwww..', '.ww..ww.', 'ww....ww', 'ww....ww', '.ww..ww.', '..wwww..', '...ww...'],
    var: ['........', '.oooooo.', '.o....o.', '.o.oo.o.', '.o.oo.o.', '.o....o.', '.oooooo.', '........'],
    draw: ['......ww', '.....www', '....www.', '...www..', '.bbww...', 'bbbb....', 'bbb.....', 'bb......'],
    move: ['...g....', '...gg...', 'gggggg..', 'ggggggg.', 'gggggg..', '...gg...', '...g....', '........'],
    input: ['........', '.cccccc.', 'cc.cc.cc', 'c...cc.c', 'cc.cc.cc', 'cccccccc', '.cc..cc.', '........'],
    maths: ['........', '...w....', '...w....', '.wwwww..', '...w....', '...w....', '.......w', '.wwwww..'],
    sound: ['....www.', '....w.ww', '....w...', '....w...', '.www....', 'wwww....', 'www.....', '........'],
    scene: ['wwwwwwww', 'w......w', 'w.bb...w', 'w.bbgg.w', 'w...gg.w', 'w......w', 'wwwwwwww', '........'],
    fx: ['...y....', 'y..y..y.', '.y.y.y..', '..yyy...', 'yyyyyyy.', '..yyy...', '.y.y.y..', 'y..y..y.'],
  };
  const iconSrc = (k) => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 8 8" shape-rendering="crispEdges">' +
    ICONS[k].map((row, y) => [...row].map((c, x) => c === '.' ? '' : '<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + PIX[c] + '"/>').join('')).join('') + '</svg>');
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  let host = null, canvas = null, svg = null, layer = null, palette = null, varList = null, ctx = null, cur = null, g = null;
  let lineMap = [], selected = new Set(), undo = [], drag = null, errNode = null;

  function build(h) {
    host = h;
    host.innerHTML = '';
    host.tabIndex = 0;
    host.classList.add('ngraph');
    canvas = document.createElement('div'); canvas.className = 'ngcanvas';
    svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'ngwires');
    layer = document.createElement('div'); layer.className = 'nglayer';
    canvas.appendChild(svg); canvas.appendChild(layer);
    host.appendChild(canvas);
    varList = document.createElement('datalist'); varList.id = 'ngVarList'; host.appendChild(varList);
    const help = document.createElement('div'); help.className = 'nghelp';
    help.innerHTML = '<b>In the boxes type</b> <code>5</code> <code>x + 2</code> <code>irnd(1, 10)</code> <code>mouse_x()</code> <code>SCREEN_W</code><br><b>Right-click</b> or <b>Space</b>: add a node &nbsp;·&nbsp; drag from a ▶ to another node to wire it (then do this) &nbsp;·&nbsp; <b>Alt+click</b> a ▶: cut its wire &nbsp;·&nbsp; <b>Del</b>: delete &nbsp;·&nbsp; <b>Ctrl+Z</b>: undo &nbsp;·&nbsp; drag the background to move around, wheel to zoom';
    host.appendChild(help);
    const addBtn = document.createElement('button'); addBtn.className = 'ngadd'; addBtn.textContent = '+ Add node';
    addBtn.onclick = (e) => { const r = host.getBoundingClientRect(); openPalette(r.left + r.width / 2 - 140, r.top + 60, null); };
    host.appendChild(addBtn);
    palette = document.createElement('div'); palette.className = 'ngpal'; palette.hidden = true; document.body.appendChild(palette);

    host.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    host.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = host.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      const v = g.view, z = Math.min(1.6, Math.max(0.3, v.z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
      v.x = mx - (mx - v.x) * z / v.z; v.y = my - (my - v.y) * z / v.z; v.z = z;
      applyView();
    }, { passive: false });
    host.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const wire = e.target.closest && e.target.closest('.ngwire');
      if (wire) { removeLink(+wire.dataset.i); return; }
      const nd = e.target.closest && e.target.closest('.gn');
      if (nd) { selectOnly(nd.dataset.id); return; }
      openPalette(e.clientX, e.clientY, null);
    });
    host.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      e.stopPropagation();
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelected(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSelected(); }
      else if (e.key === ' ' || e.key === 'Tab') { e.preventDefault(); const r = host.getBoundingClientRect(); openPalette(lastMouse.x || r.left + 100, lastMouse.y || r.top + 100, null); }
    });
    new ResizeObserver(() => drawWires()).observe(host);
  }
  let lastMouse = { x: 0, y: 0 };

  // ---- view
  function applyView() {
    const v = g.view;
    canvas.style.transform = 'translate(' + v.x + 'px,' + v.y + 'px) scale(' + v.z + ')';
    host.style.backgroundPosition = v.x + 'px ' + v.y + 'px';
    host.style.backgroundSize = (128 * v.z) + 'px ' + (128 * v.z) + 'px, ' + (128 * v.z) + 'px ' + (128 * v.z) + 'px, ' + (16 * v.z) + 'px ' + (16 * v.z) + 'px, ' + (16 * v.z) + 'px ' + (16 * v.z) + 'px';
  }
  const toGraph = (cx, cy) => { const r = host.getBoundingClientRect(), v = g.view; return { x: (cx - r.left - v.x) / v.z, y: (cy - r.top - v.y) / v.z }; };

  // ---- nodes
  function fieldHtml(n, f) {
    const [name, label, kind, dflt, opts] = f;
    const val = n.v[name] !== undefined ? n.v[name] : dflt;
    let ctl;
    const sel = (list) => '<select data-f="' + name + '">' + list.map(o => '<option value="' + esc(o[1]) + '"' + (String(o[1]) === String(val) ? ' selected' : '') + '>' + esc(o[0]) + '</option>').join('') + '</select>';
    if (kind === 'select') ctl = sel(opts);
    else if (kind === 'expr') ctl = '<input data-f="' + name + '" value="' + esc(val) + '" spellcheck="false" class="gexpr" title="A number, a variable or a sum: 5, x, x + 2, irnd(1, 10)">';
    else if (kind === 'text') ctl = '<input data-f="' + name + '" value="' + esc(val) + '" spellcheck="false" class="gtext" title="Words. Put a variable in curly brackets to show its value: score: {score}">';
    else if (kind === 'name') ctl = '<input data-f="' + name + '" value="' + esc(val) + '" spellcheck="false">';
    else if (kind === 'check') ctl = '<input type="checkbox" data-f="' + name + '"' + (val === true || val === 'true' ? ' checked' : '') + '>';
    else if (kind === 'colour') {
      const pal = ctx.palette();
      ctl = '<select data-f="' + name + '" class="ngcol" style="background:' + esc(pal[val] || '#000') + '">' + pal.map((c, i) => '<option value="' + i + '"' + (String(i) === String(val) ? ' selected' : '') + ' style="background:' + c + '">' + i + ' ' + COLOUR_NAMES[i] + '</option>').join('') + '</select>';
    } else if (kind === 'sprite' || kind === 'map' || kind === 'map?') {
      let list = (kind === 'sprite' ? ctx.sprites() : ctx.maps()).map(x => [x, x]);
      if (kind === 'map?') list = [['(none)', '']].concat(list);
      if (val && !list.some(o => o[1] === val)) list.unshift([val + ' (missing!)', val]);
      if (!list.length) list = [[kind === 'sprite' ? '(make a sprite first)' : '(make a map first)', '']];
      ctl = sel(list);
    } else if (kind === 'var') {
      ctl = '<input data-f="' + name + '" value="' + esc(val) + '" spellcheck="false" class="gvar" list="ngVarList" title="A variable name: letters, numbers and _">';
    }
    if (kind === 'check') return '<div class="gnrow gnf gncheck"><label>' + ctl + ' ' + esc(label) + '</label></div>';
    return '<div class="gnrow gnf">' + (label ? '<label>' + esc(label) + '</label>' : '') + ctl + '</div>';
  }
  const execPinSvg = '<svg viewBox="0 0 12 12"><path d="M1.5 1.5 H6.5 L10.5 6 L6.5 10.5 H1.5 Z"/></svg>';
  function nodeHtml(n) {
    const d = D[n.type], cat = CATS[d.cat];
    const pure = false;
    let h = '<div class="gnh" style="--c:' + cat.color + '"><img src="' + iconSrc(cat.icon) + '" alt=""><span>' + esc(d.title) + '</span></div><div class="gnb">';
    const outs = execOuts(d);
    // the exec row: in on the left, the main "out" on the right
    {
      h += '<div class="gnrow gnexec">' + (hasIn(d) ? '<span class="pin exec" data-dir="in" data-pin="in">' + execPinSvg + '</span>' : '<span></span>') +
        '<span class="gnright">' + (outs.length ? '<label>' + esc(outs[0][1]) + '</label><span class="pin exec" data-dir="out" data-pin="' + outs[0][0] + '">' + execPinSvg + '</span>' : '') + '</span></div>';
      for (const o of outs.slice(1)) h += '<div class="gnrow gnout"><label>' + esc(o[1]) + '</label><span class="pin exec" data-dir="out" data-pin="' + o[0] + '">' + execPinSvg + '</span></div>';
    }
    for (const f of d.f) h += fieldHtml(n, f);
    h += '</div>';
    return { html: h, pure };
  }
  function renderNode(n) {
    const d = D[n.type]; if (!d) return null;
    const el = document.createElement('div');
    const { html, pure } = nodeHtml(n);
    el.className = 'gn' + (pure ? ' pure' : '') + (d.event ? ' event' : '') + (selected.has(n.id) ? ' sel' : '');
    el.dataset.id = n.id;
    el.style.left = n.x + 'px'; el.style.top = n.y + 'px';
    el.innerHTML = html;
    if (d.help) el.title = d.help;
    el.addEventListener('change', (e) => {
      const t = e.target;
      if (!t.dataset.f) return;
      n.v[t.dataset.f] = t.type === 'checkbox' ? t.checked : t.value;
      if (t.classList.contains('ngcol')) t.style.background = ctx.palette()[t.value] || '#000';
      changed(); renderVars();
    });
    // typing: the Lua follows as you type
    el.addEventListener('input', (e) => { const t = e.target; if (t.dataset.f && t.type !== 'checkbox' && t.tagName === 'INPUT') { n.v[t.dataset.f] = t.value; changed(true); } });
    return el;
  }
  function renderAll() {
    layer.textContent = '';
    for (const n of g.nodes) { const el = renderNode(n); if (el) layer.appendChild(el); }
    renderVars();
    applyView();
    setTimeout(drawWires, 0);
  }
  function renderVars() {
    varList.innerHTML = varsOf(g).map(v => '<option value="' + esc(v) + '">').join('');
  }

  // ---- wires
  function pinPos(id, dir, pin) {
    const el = layer.querySelector('.gn[data-id="' + CSS.escape(id) + '"] .pin[data-dir="' + dir + '"][data-pin="' + CSS.escape(pin) + '"]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return toGraph(r.left + r.width / 2, r.top + r.height / 2);
  }
  const curve = (a, b) => { const dx = Math.max(40, Math.abs(b.x - a.x) * 0.5); return 'M' + a.x + ' ' + a.y + ' C' + (a.x + dx) + ' ' + a.y + ' ' + (b.x - dx) + ' ' + b.y + ' ' + b.x + ' ' + b.y; };
  function drawWires() {
    if (!g) return;
    let s = '';
    const connected = new Set();
    g.links.forEach((l, i) => {
      const a = pinPos(l.from[0], 'out', l.from[1]), b = pinPos(l.to[0], 'in', l.to[1]);
      if (!a || !b) return;
      s += '<path class="ngwire exec" data-i="' + i + '" d="' + curve(a, b) + '" stroke="#ffffff"/>';
      connected.add(l.from[0] + '|out|' + l.from[1]); connected.add(l.to[0] + '|in|' + l.to[1]);
    });
    if (drag && drag.kind === 'wire' && drag.at) {
      const a = drag.dir === 'out' ? drag.p : drag.at, b = drag.dir === 'out' ? drag.at : drag.p;
      s += '<path class="ngwire temp" d="' + curve(a, b) + '" stroke="#fff"/>';
    }
    svg.innerHTML = s;
    layer.querySelectorAll('.pin').forEach(p => {
      const id = p.closest('.gn').dataset.id;
      const on = connected.has(id + '|' + p.dataset.dir + '|' + p.dataset.pin);
      p.classList.toggle('on', on);
    });
  }

  // ---- mouse
  function onDown(e) {
    if (!g) return;
    hidePalette();
    host.focus({ preventScroll: true });
    const t = e.target;
    if (t.closest('.ngvars, .ngadd, .nghelp')) return;
    if (e.button === 1 || (e.button === 0 && !t.closest('.gn') && !t.closest('.ngwire'))) {
      drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: g.view.x, vy: g.view.y };
      if (e.button === 0 && !e.shiftKey) { selected.clear(); markSel(); }
      e.preventDefault(); return;
    }
    if (e.button !== 0) return;
    const pin = t.closest('.pin');
    if (pin) {
      e.preventDefault();
      const id = pin.closest('.gn').dataset.id, dir = pin.dataset.dir, name = pin.dataset.pin;
      if (e.altKey) { cutPin(id, dir, name); return; }
      const n = g.nodes.find(x => x.id === id);
      drag = { kind: 'wire', id, dir, pin: name, type: 'exec', p: pinPos(id, dir, name), at: null };
      return;
    }
    if (t.closest('input, select, label')) return;
    const nd = t.closest('.gn');
    if (nd) {
      const id = nd.dataset.id;
      if (e.shiftKey || e.ctrlKey) { if (selected.has(id)) selected.delete(id); else selected.add(id); }
      else if (!selected.has(id)) { selected.clear(); selected.add(id); }
      markSel();
      const p = toGraph(e.clientX, e.clientY);
      drag = { kind: 'move', start: p, moved: false, orig: [...selected].map(sid => { const n = g.nodes.find(x => x.id === sid); return [n, n.x, n.y]; }) };
      e.preventDefault();
    }
  }
  function onMove(e) {
    lastMouse = { x: e.clientX, y: e.clientY };
    if (!drag || !g) return;
    if (drag.kind === 'pan') {
      g.view.x = drag.vx + e.clientX - drag.sx; g.view.y = drag.vy + e.clientY - drag.sy; applyView();
    } else if (drag.kind === 'move') {
      const p = toGraph(e.clientX, e.clientY), dx = p.x - drag.start.x, dy = p.y - drag.start.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
      for (const [n, x, y] of drag.orig) {
        n.x = Math.round((x + dx) / 8) * 8; n.y = Math.round((y + dy) / 8) * 8;
        const el = layer.querySelector('.gn[data-id="' + CSS.escape(n.id) + '"]'); if (el) { el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; }
      }
      drawWires();
    } else if (drag.kind === 'wire') {
      drag.at = toGraph(e.clientX, e.clientY); drawWires();
    }
  }
  function onUp(e) {
    if (!drag || !g) return;
    const d = drag; drag = null;
    if (d.kind === 'move' && d.moved) changed(true);
    if (d.kind === 'pan') return;
    if (d.kind === 'wire') {
      const pin = e.target.closest && e.target.closest('.ngraph .pin');
      if (pin) {
        const id = pin.closest('.gn').dataset.id;
        connect(d, { id, dir: pin.dataset.dir, pin: pin.dataset.pin });
      } else if (d.at && host.contains(e.target)) {
        // dropped on empty space: pick a node and it gets wired up (like Unreal)
        openPalette(e.clientX, e.clientY, d);
      }
      drawWires();
    }
  }
  function connect(a, b) {
    if (a.id === b.id || a.dir === b.dir) return false;
    const out = a.dir === 'out' ? a : b, inn = a.dir === 'out' ? b : a;
    const no = g.nodes.find(n => n.id === out.id), ni = g.nodes.find(n => n.id === inn.id);
    if (!no || !ni || !hasIn(D[ni.type]) || !execOuts(D[no.type]).some(o => o[0] === out.pin)) { flash(inn.id); return false; }
    // each ▶ goes to one place
    g.links = g.links.filter(l => !(l.from[0] === out.id && l.from[1] === out.pin));
    g.links.push({ from: [out.id, out.pin], to: [inn.id, inn.pin] });
    changed(); drawWires();
    return true;
  }
  function flash(id) { const el = layer.querySelector('.gn[data-id="' + CSS.escape(id) + '"]'); if (el) { el.classList.add('nope'); setTimeout(() => el.classList.remove('nope'), 400); } }
  function cutPin(id, dir, pin) {
    const before = g.links.length;
    g.links = g.links.filter(l => !(dir === 'out' ? l.from[0] === id && l.from[1] === pin : l.to[0] === id && l.to[1] === pin));
    if (g.links.length !== before) { changed(); drawWires(); }
  }
  function removeLink(i) { g.links.splice(i, 1); changed(); drawWires(); }
  function markSel() { layer.querySelectorAll('.gn').forEach(el => el.classList.toggle('sel', selected.has(el.dataset.id))); }
  function selectOnly(id) { selected.clear(); selected.add(id); markSel(); }

  // ---- adding and removing
  const newId = () => 'n' + Math.random().toString(36).slice(2, 8);
  function addNode(type, x, y, v) {
    const n = { id: newId(), type, x: Math.round(x / 8) * 8, y: Math.round(y / 8) * 8, v: v || {} };
    g.nodes.push(n);
    const el = renderNode(n); layer.appendChild(el);
    selectOnly(n.id);
    changed(); drawWires();
    return n;
  }
  function deleteSelected() {
    if (!selected.size) return;
    g.nodes = g.nodes.filter(n => !selected.has(n.id));
    g.links = g.links.filter(l => !selected.has(l.from[0]) && !selected.has(l.to[0]));
    selected.clear(); changed(); renderAll();
  }
  function duplicateSelected() {
    const map = new Map();
    for (const id of selected) { const n = g.nodes.find(x => x.id === id); const c = JSON.parse(JSON.stringify(n)); c.id = newId(); c.x += 32; c.y += 32; map.set(id, c.id); g.nodes.push(c); }
    for (const l of g.links.slice()) if (map.has(l.from[0]) && map.has(l.to[0])) g.links.push({ from: [map.get(l.from[0]), l.from[1]], to: [map.get(l.to[0]), l.to[1]] });
    selected = new Set(map.values()); changed(); renderAll();
  }

  // ---- the "add a node" list (search like Unreal's action menu)
  function openPalette(cx, cy, fromDrag) {
    const at = toGraph(cx, cy);
    palette.hidden = false;
    palette.style.left = Math.min(cx, innerWidth - 300) + 'px'; palette.style.top = Math.min(cy, innerHeight - 380) + 'px';
    palette.innerHTML = '<input placeholder="Search nodes..." spellcheck="false"><div class="ngplist"></div>';
    const input = palette.querySelector('input'), list = palette.querySelector('.ngplist');
    const ok = (type) => !fromDrag || (fromDrag.dir === 'out' ? hasIn(D[type]) : execOuts(D[type]).length > 0);
    const show = () => {
      const qy = input.value.trim().toLowerCase();
      let h = '';
      for (const c in CATS) {
        const items = Object.keys(D).filter(t => D[t].cat === c && ok(t) && (!qy || D[t].title.toLowerCase().includes(qy) || CATS[c].name.toLowerCase().includes(qy)));
        if (!items.length) continue;
        h += '<div class="ngpcat" style="--c:' + CATS[c].color + '">' + CATS[c].name + '</div>' + items.map(t => '<div class="ngpitem" data-t="' + t + '"' + (D[t].help ? ' title="' + esc(D[t].help) + '"' : '') + '><img src="' + iconSrc(CATS[c].icon) + '" alt="">' + esc(D[t].title) + '</div>').join('');
      }
      list.innerHTML = h || '<div class="ngpnone">nothing found</div>';
      const first = list.querySelector('.ngpitem'); if (first) first.classList.add('hot');
    };
    const pick = (type) => {
      hidePalette();
      const n = addNode(type, at.x, at.y, {});
      if (fromDrag) setTimeout(() => connect(fromDrag, { id: n.id, dir: fromDrag.dir === 'out' ? 'in' : 'out', pin: fromDrag.dir === 'out' ? 'in' : 'out' }));
    };
    input.oninput = show;
    input.onkeydown = (e) => {
      if (e.key === 'Escape') hidePalette();
      if (e.key === 'Enter') { const h = list.querySelector('.ngpitem.hot'); if (h) pick(h.dataset.t); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const all = [...list.querySelectorAll('.ngpitem')], i = all.findIndex(x => x.classList.contains('hot'));
        const j = Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
        all.forEach(x => x.classList.remove('hot')); if (all[j]) { all[j].classList.add('hot'); all[j].scrollIntoView({ block: 'nearest' }); }
      }
      e.stopPropagation();
    };
    list.onmousedown = (e) => { const it = e.target.closest('.ngpitem'); if (it) { e.preventDefault(); pick(it.dataset.t); } };
    show();
    setTimeout(() => input.focus(), 0);
  }
  function hidePalette() { if (palette) palette.hidden = true; }
  document.addEventListener('mousedown', (e) => { if (palette && !palette.hidden && !palette.contains(e.target)) hidePalette(); }, true);

  // ---- saving, undo, errors
  let snapTimer = 0;
  function changed(isMove) {
    if (!cur) return;
    clearError();
    if (!isMove) snapshot(); else { clearTimeout(snapTimer); snapTimer = setTimeout(snapshot, 0); }
    const r = generate(g);
    lineMap = r.lines;
    cur.graph = g; cur.code = r.code;
    ctx.onChange && ctx.onChange(cur);
  }
  let lastSnap = null;
  function snapshot() {
    const s = JSON.stringify({ nodes: g.nodes, links: g.links });
    if (s === lastSnap) return;
    if (lastSnap) { undo.push(lastSnap); if (undo.length > 60) undo.shift(); }
    lastSnap = s;
  }
  function doUndo() {
    const s = undo.pop(); if (!s) return;
    const o = JSON.parse(s);
    g.nodes = o.nodes; g.links = o.links;
    lastSnap = s; selected.clear(); renderAll();
    const r = generate(g); lineMap = r.lines; cur.code = r.code; ctx.onChange && ctx.onChange(cur);
  }
  function clearError() {
    if (errNode) { const el = layer.querySelector('.gn[data-id="' + CSS.escape(errNode) + '"]'); if (el) { el.classList.remove('err'); const b = el.querySelector('.gnerr'); if (b) b.remove(); } errNode = null; }
  }
  function markError(line, text) {
    if (!g) return false;
    clearError();
    const id = lineMap[line - 1];
    const el = id && layer.querySelector('.gn[data-id="' + CSS.escape(id) + '"]');
    if (!el) return false;
    errNode = id;
    el.classList.add('err');
    const b = document.createElement('div'); b.className = 'gnerr'; b.textContent = text; el.appendChild(b);
    // bring it into view
    const n = g.nodes.find(x => x.id === id), r = host.getBoundingClientRect();
    g.view.x = r.width / 2 - (n.x + 100) * g.view.z; g.view.y = r.height / 3 - n.y * g.view.z;
    applyView(); setTimeout(drawWires, 0);
    return true;
  }

  // ctx: { sprites(), maps(), palette(), onChange(script) }
  function open(h, script, context) {
    ctx = context;
    if (host !== h) build(h);
    cur = null;
    if (!script.graph || !Array.isArray(script.graph.nodes) || !script.graph.nodes.length) script.graph = starter();
    g = script.graph;
    g.ver = VERSION; g.links = g.links || []; g.view = g.view || { x: 0, y: 0, z: 0.85 };
    g.nodes = g.nodes.filter(n => D[n.type]);
    selected.clear(); undo = []; lastSnap = null; snapshot();
    renderAll();
    cur = script;
    const r = generate(g);
    lineMap = r.lines;
    if (script.code !== r.code) { script.code = r.code; ctx.onChange && ctx.onChange(script); }
    return r;
  }
  // re-draw (sprites / palette / maps may have changed)
  function refresh() { if (g && host) renderAll(); }

  global.PFGraph = { open, refresh, markError, generate, starter, NODES: D, VERSION, expr, textOf };
})(window);
