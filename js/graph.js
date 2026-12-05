// VPiLua node graph: make games by joining nodes with wires (Unreal Blueprint style), with
// GameMaker-style nodes (icon header, a row per setting). A graph script stores the graph (s.graph)
// and the Lua it makes (s.code), so running, the Pico, sharing and multiplayer all work unchanged.
//
// White wires = "do this next" (exec). Coloured wires carry values: green numbers, red true/false,
// pink text. Events (Create, Step, Draw ...) start the white wires.
(function (global) {
  'use strict';

  // ------------------------------------------------------------------ what the nodes are
  const CATS = {
    event: { name: 'Events', color: '#b3261e', icon: 'event' },
    flow: { name: 'Flow', color: '#6b6f78', icon: 'control' },
    vars: { name: 'Variables', color: '#a0522d', icon: 'var' },
    draw: { name: 'Drawing', color: '#2563eb', icon: 'draw' },
    move: { name: 'Movement', color: '#15924a', icon: 'move' },
    input: { name: 'Input', color: '#0f8f8f', icon: 'input' },
    maths: { name: 'Maths', color: '#4b5563', icon: 'maths' },
    audio: { name: 'Audio', color: '#8b46c9', icon: 'sound' },
    fx: { name: 'Particles', color: '#b8860b', icon: 'fx' },
  };
  const PIN_COLORS = { exec: '#ffffff', num: '#7bd34a', bool: '#e04848', text: '#e05ad6', any: '#b8bcc6' };
  const BUTTONS = [['A', 'a'], ['B', 'b'], ['X', 'x'], ['Y', 'y'], ['left', 'left'], ['right', 'right'], ['up', 'up'], ['down', 'down'], ['BOOTSEL', 'bootsel']];
  const NOTES = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'B5', 'C6'].map(n => [n, n]);
  const COLOUR_NAMES = ['black', 'dark blue', 'plum', 'dark green', 'brown', 'dark grey', 'light grey', 'white', 'red', 'orange', 'yellow', 'green', 'blue', 'lavender', 'pink', 'peach'];

  // spec: { cat, title, event?, exec?, outsX? (extra exec outs [name, label]), ins: [[name, label, type, default]],
  //         outs: [[name, label, type]], f: [[name, label, kind, default, options]], stmt(I, F), expr(I, F, pin) }
  const q = (s) => JSON.stringify(String(s));
  const D = {};
  const def = (type, spec) => { D[type] = Object.assign({ ins: [], outs: [], f: [] }, spec); };
  // events
  def('ev_create', { cat: 'event', title: 'Event Create', event: 'init', help: 'Runs once when the game starts (Lua: _init).' });
  def('ev_step', { cat: 'event', title: 'Event Step', event: 'update', help: 'Runs every frame, 30 times a second (Lua: _update).' });
  def('ev_draw', { cat: 'event', title: 'Event Draw', event: 'draw', help: 'Runs every frame after Step: draw here (Lua: _draw).' });
  def('ev_button', { cat: 'event', title: 'Event Button', event: 'button', f: [['btn', 'button', 'select', 'a', BUTTONS], ['how', 'when', 'select', 'pressed', [['pressed', 'pressed'], ['held', 'held']]]], help: 'Preview keys: arrows, Z = A, X = B, A = X, S = Y, Space = BOOTSEL.' });
  def('ev_mouse', { cat: 'event', title: 'Event Mouse Pressed', event: 'mouse' });
  def('ev_scene', { cat: 'event', title: 'Event Scene', event: 'scene', f: [['name', 'scene', 'text', 'menu'], ['part', 'event', 'select', 'init', [['Create', 'init'], ['Step', 'update'], ['Draw', 'draw']]]], help: 'The events of another scene (menu, game over...). Switch with Go To Scene.' });
  // flow
  def('if', { cat: 'flow', title: 'Branch', exec: true, outsX: [['true', 'True'], ['false', 'False']], afterLabel: 'After', ins: [['cond', 'condition', 'bool', true]], help: 'True runs when the condition is true, False when not. After runs next either way.' });
  def('repeat', { cat: 'flow', title: 'Repeat', exec: true, outsX: [['body', 'Loop Body']], afterLabel: 'Completed', ins: [['n', 'times', 'num', 10]], outs: [['index', 'index', 'num']] });
  def('for', { cat: 'flow', title: 'For Loop', exec: true, outsX: [['body', 'Loop Body']], afterLabel: 'Completed', ins: [['a', 'first', 'num', 1], ['b', 'last', 'num', 10]], outs: [['index', 'index', 'num']] });
  def('while', { cat: 'flow', title: 'While Loop', exec: true, outsX: [['body', 'Loop Body']], afterLabel: 'Completed', ins: [['cond', 'condition', 'bool', true]], help: 'Careful: if it never becomes false the game freezes!' });
  def('scene', { cat: 'flow', title: 'Go To Scene', exec: true, f: [['name', 'scene', 'text', 'menu']], stmt: (I, F) => 'scene(' + q(sceneName(F('name'))) + ')' });
  def('scene_main', { cat: 'flow', title: 'Go To Main Scene', exec: true, stmt: () => 'scene()' });
  def('log', { cat: 'flow', title: 'Print To Console', exec: true, ins: [['v', 'value', 'any', 'hello']], stmt: (I) => 'log(' + I('v') + ')' });
  // variables
  def('set', { cat: 'vars', title: 'Set', exec: true, f: [['var', 'variable', 'var', 'x']], ins: [['v', 'value', 'any', 0]], stmt: (I, F) => F('var') + ' = ' + I('v') });
  def('add', { cat: 'vars', title: 'Add To', exec: true, f: [['var', 'variable', 'var', 'x']], ins: [['v', 'amount', 'num', 1]], stmt: (I, F) => F('var') + ' = ' + F('var') + ' + ' + I('v') });
  def('get', { cat: 'vars', title: 'Get', f: [['var', '', 'var', 'x']], outs: [['v', '', 'any']], expr: (I, F) => F('var') });
  // drawing
  const C = (d) => ['c', 'colour', 'colour', d];
  def('cls', { cat: 'draw', title: 'Clear Screen', exec: true, f: [C('1')], stmt: (I, F) => 'cls(' + F('c') + ')' });
  def('spr', { cat: 'draw', title: 'Draw Sprite', exec: true, f: [['s', 'sprite', 'sprite', '']], ins: [['x', 'x', 'num', 20], ['y', 'y', 'num', 20]], stmt: (I, F) => 'spr(' + q(F('s')) + ', ' + I('x') + ', ' + I('y') + ')' });
  def('text', { cat: 'draw', title: 'Draw Text', exec: true, ins: [['t', 'text', 'any', 'hello!'], ['x', 'x', 'num', 2], ['y', 'y', 'num', 2]], f: [C('7')], stmt: (I, F) => 'print(' + I('t') + ', ' + I('x') + ', ' + I('y') + ', ' + F('c') + ')' });
  def('circle', { cat: 'draw', title: 'Draw Circle', exec: true, f: [['fill', 'style', 'select', 'circfill', [['filled', 'circfill'], ['outline', 'circ']]], C('8')], ins: [['x', 'x', 'num', 40], ['y', 'y', 'num', 40], ['r', 'radius', 'num', 6]], stmt: (I, F) => F('fill') + '(' + I('x') + ', ' + I('y') + ', ' + I('r') + ', ' + F('c') + ')' });
  def('rect', { cat: 'draw', title: 'Draw Rectangle', exec: true, f: [['fill', 'style', 'select', 'rectfill', [['filled', 'rectfill'], ['outline', 'rect']]], C('12')], ins: [['x', 'x', 'num', 10], ['y', 'y', 'num', 10], ['w', 'width', 'num', 20], ['h', 'height', 'num', 10]], stmt: (I, F) => F('fill') + '(' + I('x') + ', ' + I('y') + ', ' + I('w') + ', ' + I('h') + ', ' + F('c') + ')' });
  def('line', { cat: 'draw', title: 'Draw Line', exec: true, f: [C('7')], ins: [['x1', 'x1', 'num', 0], ['y1', 'y1', 'num', 0], ['x2', 'x2', 'num', 40], ['y2', 'y2', 'num', 40]], stmt: (I, F) => 'line(' + I('x1') + ', ' + I('y1') + ', ' + I('x2') + ', ' + I('y2') + ', ' + F('c') + ')' });
  def('map', { cat: 'draw', title: 'Draw Map', exec: true, f: [['m', 'map', 'map', '']], stmt: (I, F) => 'map(' + q(F('m')) + ', 0, 0)' });
  def('follow', { cat: 'draw', title: 'Camera Follow', exec: true, ins: [['x', 'x', 'num', 0], ['y', 'y', 'num', 0]], f: [['m', 'stay in map', 'map?', '']], stmt: (I, F) => 'follow(' + I('x') + ', ' + I('y') + ', 0.15' + (F('m') ? ', ' + q(F('m')) : '') + ')' });
  def('camreset', { cat: 'draw', title: 'Reset Camera', exec: true, stmt: () => 'camera()' });
  def('drawparts', { cat: 'fx', title: 'Draw Particles Now', exec: true, stmt: () => 'draw_particles()' });
  // movement
  def('towards', { cat: 'move', title: 'Move Towards', exec: true, f: [['vx', 'x variable', 'var', 'x'], ['vy', 'y variable', 'var', 'y']], ins: [['tx', 'target x', 'num', 0], ['ty', 'target y', 'num', 0], ['s', 'speed', 'num', 1]], stmt: (I, F) => F('vx') + ', ' + F('vy') + ' = move_towards(' + F('vx') + ', ' + F('vy') + ', ' + I('tx') + ', ' + I('ty') + ', ' + I('s') + ')' });
  def('collide', { cat: 'move', title: 'Move And Collide', exec: true, f: [['vx', 'x variable', 'var', 'x'], ['vy', 'y variable', 'var', 'y'], ['m', 'map', 'map', '']], ins: [['dx', 'move x', 'num', 2], ['dy', 'move y', 'num', 0], ['w', 'width', 'num', 8], ['h', 'height', 'num', 8]], help: 'Moves the box but stops at tiles ticked "solid" in the map editor.', stmt: (I, F) => F('vx') + ', ' + F('vy') + ' = move_and_collide(' + q(F('m')) + ', ' + F('vx') + ', ' + F('vy') + ', ' + I('dx') + ', ' + I('dy') + ', ' + I('w') + ', ' + I('h') + ')' });
  def('solid', { cat: 'move', title: 'Wall At', f: [['m', 'map', 'map', '']], ins: [['x', 'x', 'num', 0], ['y', 'y', 'num', 0]], outs: [['v', 'wall?', 'bool']], expr: (I, F) => 'solid_at(' + q(F('m')) + ', ' + I('x') + ', ' + I('y') + ')' });
  // input
  def('button', { cat: 'input', title: 'Button', f: [['btn', 'button', 'select', 'right', BUTTONS], ['how', '', 'select', 'held', [['held', 'held'], ['pressed', 'pressed']]]], outs: [['v', '', 'bool']], expr: (I, F) => (F('how') === 'pressed' ? 'button_pressed(' : 'button(') + q(F('btn')) + ')' });
  def('mouse', { cat: 'input', title: 'Mouse', outs: [['x', 'x', 'num'], ['y', 'y', 'num'], ['held', 'left held', 'bool']], expr: (I, F, pin) => pin === 'x' ? 'mouse_x()' : pin === 'y' ? 'mouse_y()' : 'mouse_button("left")' });
  def('touch', { cat: 'input', title: 'Sprites Touching', f: [['a', 'sprite A', 'sprite', ''], ['b', 'sprite B', 'sprite', '']], ins: [['ax', 'A x', 'num', 0], ['ay', 'A y', 'num', 0], ['bx', 'B x', 'num', 0], ['by', 'B y', 'num', 0]], outs: [['v', 'touching?', 'bool']], expr: (I, F) => 'touching(' + q(F('a')) + ', ' + I('ax') + ', ' + I('ay') + ', ' + q(F('b')) + ', ' + I('bx') + ', ' + I('by') + ')' });
  def('time', { cat: 'input', title: 'Time', outs: [['v', 'seconds', 'num']], expr: () => 'time()' });
  // maths
  const op2 = (type, title, o, tin, tout) => def(type, { cat: 'maths', title, ins: [['a', '', tin, type === 'join' ? 'score: ' : 0], ['b', '', tin, type === 'mul' || type === 'div' ? 1 : 0]], outs: [['v', '', tout]], expr: (I) => '(' + I('a') + ' ' + o + ' ' + I('b') + ')' });
  op2('plus', 'Add +', '+', 'num', 'num'); op2('minus', 'Subtract −', '-', 'num', 'num'); op2('mul', 'Multiply ×', '*', 'num', 'num'); op2('div', 'Divide ÷', '/', 'num', 'num');
  op2('join', 'Join Text', '..', 'any', 'text');
  def('compare', { cat: 'maths', title: 'Compare', f: [['op', '', 'select', '>', [['>', '>'], ['<', '<'], ['=', '=='], ['≠', '~='], ['≥', '>='], ['≤', '<=']]]], ins: [['a', '', 'any', 0], ['b', '', 'any', 0]], outs: [['v', '', 'bool']], expr: (I, F) => '(' + I('a') + ' ' + F('op') + ' ' + I('b') + ')' });
  def('and', { cat: 'maths', title: 'AND', ins: [['a', '', 'bool', true], ['b', '', 'bool', true]], outs: [['v', '', 'bool']], expr: (I) => '(' + I('a') + ' and ' + I('b') + ')' });
  def('or', { cat: 'maths', title: 'OR', ins: [['a', '', 'bool', false], ['b', '', 'bool', false]], outs: [['v', '', 'bool']], expr: (I) => '(' + I('a') + ' or ' + I('b') + ')' });
  def('not', { cat: 'maths', title: 'NOT', ins: [['a', '', 'bool', false]], outs: [['v', '', 'bool']], expr: (I) => '(not ' + I('a') + ')' });
  def('random', { cat: 'maths', title: 'Random', ins: [['a', 'from', 'num', 1], ['b', 'to', 'num', 10]], outs: [['v', '', 'num']], expr: (I) => 'irnd(' + I('a') + ', ' + I('b') + ')' });
  def('distance', { cat: 'maths', title: 'Distance', ins: [['x1', 'x1', 'num', 0], ['y1', 'y1', 'num', 0], ['x2', 'x2', 'num', 0], ['y2', 'y2', 'num', 0]], outs: [['v', '', 'num']], expr: (I) => 'dist(' + I('x1') + ', ' + I('y1') + ', ' + I('x2') + ', ' + I('y2') + ')' });
  def('screen', { cat: 'maths', title: 'Screen Size', outs: [['w', 'width', 'num'], ['h', 'height', 'num']], expr: (I, F, pin) => pin === 'w' ? 'SCREEN_W' : 'SCREEN_H' });
  // audio + particles
  def('beep', { cat: 'audio', title: 'Play Note', exec: true, f: [['n', 'note', 'select', 'C5', NOTES]], ins: [['ms', 'length (ms)', 'num', 100]], stmt: (I, F) => 'beep(' + q(F('n')) + ', ' + I('ms') + ')' });
  def('tune', { cat: 'audio', title: 'Play Tune', exec: true, f: [['t', 'notes', 'text', 'C4 E4 G4 C5:2']], stmt: (I, F) => 'tune(' + q(F('t')) + ')' });
  def('parts', { cat: 'fx', title: 'Particle Burst', exec: true, ins: [['x', 'x', 'num', 40], ['y', 'y', 'num', 40], ['n', 'amount', 'num', 20], ['s', 'speed', 'num', 2]], f: [C('10')], stmt: (I, F) => 'particles(' + I('x') + ', ' + I('y') + ', ' + F('c') + ', ' + I('n') + ', ' + I('s') + ')' });

  const sceneName = (s) => String(s || 'menu').trim().replace(/[^A-Za-z0-9_]/g, '_').replace(/^(\d)/, '_$1') || 'menu';
  const isEvent = (n) => !!(D[n.type] && D[n.type].event);
  // exec outs of a node: [name, label]
  function execOuts(d) {
    if (d.event) return [['out', '']];
    if (!d.exec) return [];
    return (d.outsX || []).concat([['out', d.afterLabel || '']]);
  }
  const pinType = (d, dir, name) => {
    if (dir === 'out') { if (execOuts(d).some(o => o[0] === name)) return 'exec'; const o = d.outs.find(o => o[0] === name); return o ? o[2] : null; }
    if (name === 'in') return d.exec ? 'exec' : null;
    const i = d.ins.find(i => i[0] === name); return i ? i[2] : null;
  };
  const fits = (from, to) => from === to || to === 'any' || (to === 'text' && from === 'num') || (from === 'any' && to !== 'exec');

  // ------------------------------------------------------------------ graph -> Lua
  // returns { code, lines } where lines[i] = id of the node that made line i+1
  function generate(g) {
    const byId = new Map(g.nodes.map(n => [n.id, n]));
    const execNext = new Map(), dataIn = new Map();
    for (const l of g.links) {
      const a = byId.get(l.from[0]), b = byId.get(l.to[0]);
      if (!a || !b || !D[a.type] || !D[b.type]) continue;
      if (pinType(D[a.type], 'out', l.from[1]) === 'exec') execNext.set(a.id + '.' + l.from[1], b);
      else dataIn.set(b.id + '.' + l.to[1], { node: a, pin: l.from[1] });
    }
    const loopVar = new Map();
    let buf;
    const emit = (t, id, d) => { buf.lines.push('  '.repeat(d) + t); buf.ids.push(id); };
    function literal(n, spec) {
      let v = n.v && n.v[spec[0]] !== undefined ? n.v[spec[0]] : spec[3];
      if (spec[2] === 'num') { const x = parseFloat(v); return isFinite(x) ? String(x) : '0'; }
      if (spec[2] === 'bool') return v === true || v === 'true' ? 'true' : 'false';
      if (spec[2] === 'text') return q(v);
      v = String(v);
      return /^-?\d+(\.\d+)?$/.test(v.trim()) ? v.trim() : v === 'true' || v === 'false' ? v : q(v);
    }
    const field = (n, name) => { const d = D[n.type]; const f = d.f.find(f => f[0] === name); return n.v && n.v[name] !== undefined ? n.v[name] : f ? f[3] : ''; };
    function inputOf(n, name, depth) {
      const l = dataIn.get(n.id + '.' + name);
      const spec = D[n.type].ins.find(i => i[0] === name);
      if (l && depth < 40) return exprOf(l.node, l.pin, depth + 1);
      return spec ? literal(n, spec) : '0';
    }
    function exprOf(n, pin, depth) {
      const d = D[n.type];
      if ((n.type === 'for' || n.type === 'repeat') && pin === 'index') return loopVar.get(n.id) || '0';
      if (!d.expr) return '0';
      return d.expr((name) => inputOf(n, name, depth), (name) => field(n, name), pin);
    }
    function chain(n, pin, depth, path) {
      let next = execNext.get(n.id + '.' + pin);
      const added = [];
      while (next) {
        if (path.has(next.id)) { emit('-- (the wires go round in a circle here, so PiLua stops)', next.id, depth); break; }
        path.add(next.id); added.push(next.id);
        const d = D[next.type];
        const I = (name) => inputOf(next, name, 0), F = (name) => field(next, name);
        if (next.type === 'if') {
          emit('if ' + I('cond') + ' then', next.id, depth);
          chain(next, 'true', depth + 1, path);
          if (execNext.has(next.id + '.false')) { emit('else', next.id, depth); chain(next, 'false', depth + 1, path); }
          emit('end', next.id, depth);
        } else if (next.type === 'repeat' || next.type === 'for') {
          const v = 'i_' + next.id.replace(/[^A-Za-z0-9]/g, '');
          loopVar.set(next.id, v);
          emit('for ' + v + ' = ' + (next.type === 'for' ? I('a') + ', ' + I('b') : '1, ' + I('n')) + ' do', next.id, depth);
          chain(next, 'body', depth + 1, path);
          emit('end', next.id, depth);
        } else if (next.type === 'while') {
          emit('while ' + I('cond') + ' do', next.id, depth);
          chain(next, 'body', depth + 1, path);
          emit('end', next.id, depth);
        } else if (d.stmt) {
          for (const l of d.stmt(I, F).split('\n')) emit(l, next.id, depth);
        }
        next = execNext.get(next.id + '.out');
      }
      for (const id of added) path.delete(id);
    }
    const parts = { init: [], update: [], draw: [] }, scenes = {};
    const events = g.nodes.filter(isEvent).sort((a, b) => a.y - b.y || a.x - b.x);
    for (const ev of events) {
      buf = { lines: [], ids: [] };
      const F = (name) => field(ev, name);
      const kind = D[ev.type].event;
      if (kind === 'button' || kind === 'mouse') {
        emit('if ' + (kind === 'mouse' ? 'mouse_pressed("left")' : (F('how') === 'held' ? 'button(' : 'button_pressed(') + q(F('btn')) + ')') + ' then', ev.id, 1);
        chain(ev, 'out', 2, new Set());
        emit('end', ev.id, 1);
        parts.update.push(buf);
      } else {
        emit('-- ' + D[ev.type].title, ev.id, 1);
        chain(ev, 'out', 1, new Set());
        if (kind === 'scene') { const s = sceneName(F('name')); (scenes[s] = scenes[s] || { init: [], update: [], draw: [] })[F('part')].push(buf); }
        else parts[kind].push(buf);
      }
    }
    const out = { lines: ['-- made with a VPiLua node graph: change the nodes, not this text'], ids: [null] };
    const add = (t, id) => { out.lines.push(t); out.ids.push(id || null); };
    const vars = (g.vars || []).filter(v => /^[A-Za-z_]\w*$/.test(v));
    if (vars.length) { for (const v of vars) add(v + ' = 0'); add(''); }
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

  // ------------------------------------------------------------------ the starter graph
  function starter() {
    let k = 0;
    const N = (type, x, y, v) => ({ id: 'n' + (++k), type, x, y, v: v || {} });
    const L = (a, ap, b, bp) => ({ from: [a.id, ap], to: [b.id, bp] });
    const create = N('ev_create', 40, 40), sx = N('set', 250, 40, { var: 'x', v: 80 }), sy = N('set', 460, 40, { var: 'y', v: 40 });
    const step = N('ev_step', 40, 230);
    const br = N('if', 250, 230), bt = N('button', 40, 330, { btn: 'right', how: 'held' }), ax = N('add', 470, 200, { var: 'x', v: 2 });
    const bl = N('if', 470, 330), bt2 = N('button', 250, 420, { btn: 'left', how: 'held' }), ax2 = N('add', 690, 300, { var: 'x', v: -2 });
    const draw = N('ev_draw', 40, 560), cls = N('cls', 250, 560, { c: '1' }), circ = N('circle', 460, 560, { c: '8' });
    const gx = N('get', 250, 690, { var: 'x' }), gy = N('get', 250, 760, { var: 'y' });
    const bA = N('ev_button', 760, 40, { btn: 'a', how: 'pressed' }), pb = N('parts', 990, 40, { c: '10', n: 25, s: 3 });
    const gx2 = N('get', 760, 170, { var: 'x' }), gy2 = N('get', 760, 240, { var: 'y' });
    return {
      vars: ['x', 'y'], view: { x: 0, y: 0, z: 0.85 },
      nodes: [create, sx, sy, step, br, bt, ax, bl, bt2, ax2, draw, cls, circ, gx, gy, bA, pb, gx2, gy2],
      links: [L(create, 'out', sx, 'in'), L(sx, 'out', sy, 'in'),
        L(step, 'out', br, 'in'), L(bt, 'v', br, 'cond'), L(br, 'true', ax, 'in'), L(br, 'out', bl, 'in'), L(bt2, 'v', bl, 'cond'), L(bl, 'true', ax2, 'in'),
        L(draw, 'out', cls, 'in'), L(cls, 'out', circ, 'in'), L(gx, 'v', circ, 'x'), L(gy, 'v', circ, 'y'),
        L(bA, 'out', pb, 'in'), L(gx2, 'v', pb, 'x'), L(gy2, 'v', pb, 'y')],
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
    fx: ['...y....', 'y..y..y.', '.y.y.y..', '..yyy...', 'yyyyyyy.', '..yyy...', '.y.y.y..', 'y..y..y.'],
  };
  const iconSrc = (k) => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 8 8" shape-rendering="crispEdges">' +
    ICONS[k].map((row, y) => [...row].map((c, x) => c === '.' ? '' : '<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + PIX[c] + '"/>').join('')).join('') + '</svg>');
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  let host = null, canvas = null, svg = null, layer = null, palette = null, varsBar = null, ctx = null, cur = null, g = null;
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
    varsBar = document.createElement('div'); varsBar.className = 'ngvars'; host.appendChild(varsBar);
    const help = document.createElement('div'); help.className = 'nghelp';
    help.innerHTML = '<b>Right-click</b> or <b>Space</b>: add a node &nbsp;·&nbsp; drag from a pin to wire it &nbsp;·&nbsp; <b>Alt+click</b> a pin: cut its wires &nbsp;·&nbsp; <b>Del</b>: delete &nbsp;·&nbsp; <b>Ctrl+Z</b>: undo &nbsp;·&nbsp; drag the background to move around, wheel to zoom';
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
    else if (kind === 'text') ctl = '<input data-f="' + name + '" value="' + esc(val) + '" spellcheck="false">';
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
      const list = (g.vars || []).map(x => [x, x]);
      if (val && !list.some(o => o[1] === val)) list.unshift([val, val]);
      ctl = sel(list);
    }
    return '<div class="gnrow gnf">' + (label ? '<label>' + esc(label) + '</label>' : '') + ctl + '</div>';
  }
  const execPinSvg = '<svg viewBox="0 0 12 12"><path d="M1.5 1.5 H6.5 L10.5 6 L6.5 10.5 H1.5 Z"/></svg>';
  function nodeHtml(n) {
    const d = D[n.type], cat = CATS[d.cat];
    const pure = !d.exec && !d.event;
    let h = '<div class="gnh" style="--c:' + cat.color + '"><img src="' + iconSrc(cat.icon) + '" alt=""><span>' + esc(d.title) + '</span></div><div class="gnb">';
    const outs = execOuts(d);
    // the exec row: in on the left, the main "out" on the right
    if (d.exec || d.event) {
      h += '<div class="gnrow gnexec">' + (d.exec ? '<span class="pin exec" data-dir="in" data-pin="in">' + execPinSvg + '</span>' : '<span></span>') +
        '<span class="gnright">' + (outs.length ? '<label>' + esc(outs[outs.length - 1][1]) + '</label><span class="pin exec" data-dir="out" data-pin="out">' + execPinSvg + '</span>' : '') + '</span></div>';
      for (const o of outs.slice(0, -1)) h += '<div class="gnrow gnout"><label>' + esc(o[1]) + '</label><span class="pin exec" data-dir="out" data-pin="' + o[0] + '">' + execPinSvg + '</span></div>';
    }
    for (const f of d.f) h += fieldHtml(n, f);
    for (const [name, label, type, dflt] of d.ins) {
      const val = n.v[name] !== undefined ? n.v[name] : dflt;
      const box = type === 'bool' ? '<input type="checkbox" data-i="' + name + '"' + (val === true || val === 'true' ? ' checked' : '') + '>' : '<input data-i="' + name + '" value="' + esc(val) + '" spellcheck="false" class="' + (type === 'num' ? 'num' : '') + '">';
      h += '<div class="gnrow gnin" data-row="' + name + '"><span class="pin data" data-dir="in" data-pin="' + name + '" style="--p:' + PIN_COLORS[type] + '"></span>' + (label ? '<label>' + esc(label) + '</label>' : '') + '<span class="gnval">' + box + '</span></div>';
    }
    for (const [name, label, type] of d.outs) h += '<div class="gnrow gnout"><label>' + esc(label) + '</label><span class="pin data" data-dir="out" data-pin="' + name + '" style="--p:' + PIN_COLORS[type] + '"></span></div>';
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
      if (t.dataset.f) { n.v[t.dataset.f] = t.value; if (t.classList.contains('ngcol')) t.style.background = ctx.palette()[t.value] || '#000'; }
      else if (t.dataset.i) n.v[t.dataset.i] = t.type === 'checkbox' ? t.checked : t.value;
      changed();
    });
    el.addEventListener('input', (e) => { const t = e.target; if (t.dataset.i && t.type !== 'checkbox') n.v[t.dataset.i] = t.value; });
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
    varsBar.innerHTML = '<b>Variables</b>' + (g.vars || []).map(v => '<span class="ngvar" data-v="' + esc(v) + '">' + esc(v) + '</span>').join('') + '<button class="ngvadd" title="Make a new variable">+</button>';
    varsBar.querySelector('.ngvadd').onclick = () => {
      let name = prompt('Name of the new variable (letters, numbers and _):', 'score');
      if (!name) return;
      name = name.trim().replace(/[^A-Za-z0-9_]/g, '_').replace(/^(\d)/, '_$1');
      if (!name || g.vars.includes(name)) return;
      if (global.Transpiler && Transpiler.API.includes(name)) { alert('"' + name + '" is already a PiLua function name. Pick another name.'); return; }
      g.vars.push(name); changed(); renderAll();
    };
    varsBar.querySelectorAll('.ngvar').forEach(s => {
      s.onclick = (e) => {
        const v = s.dataset.v, r = host.getBoundingClientRect();
        const p = toGraph(r.left + r.width / 2 - 80, r.top + r.height / 2 - 40);
        addNode(e.shiftKey ? 'set' : 'get', p.x, p.y, { var: v });
      };
      s.title = 'Click: a Get node. Shift+click: a Set node.';
      s.oncontextmenu = (e) => {
        e.preventDefault(); e.stopPropagation();
        if (!confirm('Delete the variable "' + s.dataset.v + '"? Nodes that use it keep its name.')) return;
        g.vars = g.vars.filter(x => x !== s.dataset.v); changed(); renderVars();
      };
    });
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
      const na = g.nodes.find(n => n.id === l.from[0]);
      const t = na && D[na.type] ? pinType(D[na.type], 'out', l.from[1]) : 'any';
      s += '<path class="ngwire ' + (t === 'exec' ? 'exec' : '') + '" data-i="' + i + '" d="' + curve(a, b) + '" stroke="' + (PIN_COLORS[t] || '#aaa') + '"/>';
      connected.add(l.from[0] + '|out|' + l.from[1]); connected.add(l.to[0] + '|in|' + l.to[1]);
    });
    if (drag && drag.kind === 'wire' && drag.at) {
      const a = drag.dir === 'out' ? drag.p : drag.at, b = drag.dir === 'out' ? drag.at : drag.p;
      s += '<path class="ngwire temp" d="' + curve(a, b) + '" stroke="' + (PIN_COLORS[drag.type] || '#fff') + '"/>';
    }
    svg.innerHTML = s;
    layer.querySelectorAll('.pin').forEach(p => {
      const id = p.closest('.gn').dataset.id;
      const on = connected.has(id + '|' + p.dataset.dir + '|' + p.dataset.pin);
      p.classList.toggle('on', on);
      // a value box hides when a wire brings the value
      if (p.dataset.dir === 'in') { const row = p.closest('.gnin'); if (row) row.classList.toggle('wired', on); }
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
      drag = { kind: 'wire', id, dir, pin: name, type: pinType(D[n.type], dir, name), p: pinPos(id, dir, name), at: null };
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
    const to = pinType(D[no.type], 'out', out.pin), ti = pinType(D[ni.type], 'in', inn.pin);
    if (!to || !ti || (to === 'exec') !== (ti === 'exec') || (to !== 'exec' && !fits(to, ti))) { flash(inn.id); return false; }
    // an exec out goes to one place; a value input takes one wire
    if (to === 'exec') g.links = g.links.filter(l => !(l.from[0] === out.id && l.from[1] === out.pin));
    else g.links = g.links.filter(l => !(l.to[0] === inn.id && l.to[1] === inn.pin));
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
    const ok = (type) => {
      if (!fromDrag) return true;
      const d = D[type];
      if (fromDrag.dir === 'out') {
        if (fromDrag.type === 'exec') return !!d.exec;
        return d.ins.some(i => fits(fromDrag.type, i[2]));
      }
      if (fromDrag.type === 'exec') return execOuts(d).length > 0;
      return d.outs.some(o => fits(o[2], fromDrag.type));
    };
    const show = () => {
      const qy = input.value.trim().toLowerCase();
      let h = '';
      for (const c in CATS) {
        const items = Object.keys(D).filter(t => D[t].cat === c && ok(t) && (!qy || D[t].title.toLowerCase().includes(qy) || CATS[c].name.toLowerCase().includes(qy)));
        if (!items.length) continue;
        h += '<div class="ngpcat" style="--c:' + CATS[c].color + '">' + CATS[c].name + '</div>' + items.map(t => '<div class="ngpitem" data-t="' + t + '"><img src="' + iconSrc(CATS[c].icon) + '" alt="">' + esc(D[t].title) + '</div>').join('');
      }
      list.innerHTML = h || '<div class="ngpnone">nothing found</div>';
      const first = list.querySelector('.ngpitem'); if (first) first.classList.add('hot');
    };
    const pick = (type) => {
      hidePalette();
      const n = addNode(type, at.x, at.y, type === 'set' || type === 'get' || type === 'add' ? { var: (g.vars || [])[0] || 'x' } : {});
      if (fromDrag) {
        const d = D[type];
        let target;
        if (fromDrag.dir === 'out') target = fromDrag.type === 'exec' ? 'in' : (d.ins.find(i => fits(fromDrag.type, i[2])) || [])[0];
        else target = fromDrag.type === 'exec' ? 'out' : (d.outs.find(o => fits(o[2], fromDrag.type)) || [])[0];
        if (target) setTimeout(() => connect(fromDrag, { id: n.id, dir: fromDrag.dir === 'out' ? 'in' : 'out', pin: target }));
      }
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
    const s = JSON.stringify({ nodes: g.nodes, links: g.links, vars: g.vars });
    if (s === lastSnap) return;
    if (lastSnap) { undo.push(lastSnap); if (undo.length > 60) undo.shift(); }
    lastSnap = s;
  }
  function doUndo() {
    const s = undo.pop(); if (!s) return;
    const o = JSON.parse(s);
    g.nodes = o.nodes; g.links = o.links; g.vars = o.vars;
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
    if (!script.graph || !Array.isArray(script.graph.nodes)) script.graph = starter();
    g = script.graph;
    g.vars = g.vars || []; g.links = g.links || []; g.view = g.view || { x: 0, y: 0, z: 0.85 };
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

  global.PFGraph = { open, refresh, markError, generate, starter, NODES: D };
})(window);
