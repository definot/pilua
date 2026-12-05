// VPiLua - PiLua with blocks (like Scratch). A block script is stored as Blockly blocks (s.blocks)
// plus the Lua they make (s.code), so running, the Pico and Python output all work unchanged.
// Blockly is only downloaded the first time someone opens a block script.
(function (global) {
  'use strict';

  const CDN = 'https://cdn.jsdelivr.net/npm/blockly@11.2.2/';
  let loading = null, ws = null, ctx = null, cur = null, lineMap = [], quiet = false, warned = [];

  function loadScript(src) {
    return new Promise((ok, bad) => {
      const s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = () => bad(new Error('could not download ' + src.split('/').pop()));
      document.head.appendChild(s);
    });
  }
  function ready() {
    if (!loading) loading = (async () => {
      for (const f of ['blockly_compressed.js', 'blocks_compressed.js', 'lua_compressed.js', 'msg/en.js']) await loadScript(CDN + f);
      defineBlocks();
    })();
    return loading;
  }

  // ------------------------------------------------------------------ the blocks
  const COLOURS = { events: '#c8372d', draw: '#2563eb', move: '#15924a', sense: '#0f8f8f', control: '#d97a22', maths: '#5b6472', sound: '#8b46c9', fx: '#b8860b' };
  const BUTTONS = [['A', 'a'], ['B', 'b'], ['X', 'x'], ['Y', 'y'], ['left', 'left'], ['right', 'right'], ['up', 'up'], ['down', 'down'], ['BOOTSEL', 'bootsel']];
  const NOTES = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'B5', 'C6'].map(n => [n, n]);
  const COLOUR_NAMES = ['black', 'dark blue', 'plum', 'dark green', 'brown', 'dark grey', 'light grey', 'white',
    'red', 'orange', 'yellow', 'green', 'blue', 'lavender', 'pink', 'peach'];
  const colourOptions = () => {
    const pal = ctx && ctx.palette ? ctx.palette() : [];
    return pal.map((c, i) => [{ src: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="22" height="16"><rect x="1" y="1" width="20" height="14" rx="3" fill="' + c + '" stroke="#fff" stroke-opacity=".5"/></svg>'), width: 22, height: 16, alt: i + ' ' + (COLOUR_NAMES[i] || '') }, String(i)]);
  };
  const spriteOptions = () => { const n = ctx && ctx.sprites ? ctx.sprites() : []; return n.length ? n.map(x => [x, x]) : [['(make a sprite first)', '']]; };
  const mapOptions = () => { const n = ctx && ctx.maps ? ctx.maps() : []; return n.length ? n.map(x => [x, x]) : [['(make a map first)', '']]; };
  const num = (name) => ({ type: 'input_value', name, check: 'Number' });
  const val = (name) => ({ type: 'input_value', name });
  const bool = (name) => ({ type: 'input_value', name, check: 'Boolean' });
  const dd = (name, options) => ({ type: 'field_dropdown', name, options });
  const stmt = (name) => ({ type: 'input_statement', name });

  // little pixel icons for the action headers (8x8, like PiLua's own icons)
  const PIX = { k: '#0d0e11', w: '#ffffff', y: '#f5c242', r: '#e2473b', b: '#9cc7ff', g: '#5ee08a', o: '#f0913a', p: '#d7b4ff', s: '#c9ced8' };
  const ICONS = {
    event: ['...yy...', '..yyy...', '.yyy....', 'yyyyyyy.', '...yyy..', '...yy...', '..yy....', '..y.....'],
    draw: ['......ww', '.....www', '....www.', '...www..', '.bbww...', 'bbbb....', 'bbb.....', 'bb......'],
    move: ['...g....', '...gg...', 'gggggg..', 'ggggggg.', 'gggggg..', '...gg...', '...g....', '........'],
    control: ['...oo...', '..oooo..', '.oo..oo.', 'oo....oo', 'oo....oo', '.oo..oo.', '..oooo..', '...oo...'],
    sound: ['....www.', '....w.ww', '....w...', '....w...', '.www....', 'wwww....', 'www.....', '........'],
    fx: ['...y....', 'y..y..y.', '.y.y.y..', '..yyy...', 'yyyyyyy.', '..yyy...', '.y.y.y..', 'y..y..y.'],
    scene: ['wwwwwwww', 'w......w', 'w.bb...w', 'w.bbgg.w', 'w...gg.w', 'w......w', 'wwwwwwww', '........'],
  };
  const iconSrc = (k) => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 8 8" shape-rendering="crispEdges">' +
    ICONS[k].map((row, y) => [...row].map((c, x) => c === '.' ? '' : '<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + PIX[c] + '"/>').join('')).join('') + '</svg>');

  function defineBlocks() {
    const S = { previousStatement: null, nextStatement: null };   // an action that stacks
    const N = { output: 'Number' }, BO = { output: 'Boolean' };
    // a value: one line
    const B = (type, colour, message0, args0, shape, tooltip) => Object.assign({ type, colour, message0, args0, tooltip: tooltip || '', inputsInline: true }, shape);
    // an action, GameMaker style: icon + title on top, then one row per setting
    const A = (type, colour, icon, title, rows, shape, tooltip) => {
      const args = [{ type: 'field_image', src: iconSrc(icon), width: 16, height: 16, alt: '' }];
      let msg = '%1 ' + title;
      for (const [label, arg] of rows) {
        args.push({ type: 'input_end_row' }); msg += ' %' + args.length;
        args.push(arg); msg += '   ' + label + ' %' + args.length;
      }
      return Object.assign({ type, colour, message0: msg, args0: args, tooltip: tooltip || '', inputsInline: true }, shape || S);
    };
    // an event: icon + name, then the actions inside
    const E = (type, title, fields, tooltip) => {
      const args = [{ type: 'field_image', src: iconSrc('event'), width: 16, height: 16, alt: '' }];
      let msg = '%1 ' + title.replace(/\$(\d)/g, (m, i) => { args.push(fields[i - 1]); return '%' + args.length; });
      args.push({ type: 'input_dummy' }, stmt('DO'));
      msg += ' %' + (args.length - 1) + ' %' + args.length;
      return { type, colour: COLOURS.events, message0: msg, args0: args, tooltip: tooltip || '', inputsInline: true };
    };
    const C = dd('C', colourOptions);
    const xvar = (n, d) => ({ type: 'field_variable', name: n, variable: d });
    Blockly.defineBlocksWithJsonArray([
      // events
      E('pilua_start', 'Create event', [], 'Runs once, when the game starts (Lua: _init). Set your variables here.'),
      E('pilua_update', 'Step event', [], 'Runs every frame, 30 times a second (Lua: _update). Move things and check buttons here.'),
      E('pilua_draw', 'Draw event', [], 'Runs every frame after the Step event (Lua: _draw). Draw everything here, starting with Clear Screen.'),
      E('pilua_when_button', 'Button $1 $2 event', [dd('BTN', BUTTONS), dd('HOW', [['pressed', 'pressed'], ['held', 'held']])], 'In the preview: arrows, Z = A, X = B, A = X, S = Y, Space = BOOTSEL.'),
      E('pilua_when_mouse', 'Mouse left pressed event', []),
      E('pilua_scene_event', 'Scene $1 $2 event', [{ type: 'field_input', name: 'NAME', text: 'menu' }, dd('PART', [['Create', 'init'], ['Step', 'update'], ['Draw', 'draw']])], 'The events of another scene (a menu, a game over screen ...). Switch to it with Go To Scene.'),
      A('pilua_go_scene', COLOURS.events, 'scene', 'Go To Scene', [['scene', { type: 'field_input', name: 'NAME', text: 'menu' }]]),
      A('pilua_main_scene', COLOURS.events, 'scene', 'Go To Main Scene', []),
      // drawing
      A('pilua_cls', COLOURS.draw, 'draw', 'Clear Screen', [['colour', C]]),
      A('pilua_spr', COLOURS.draw, 'draw', 'Draw Sprite', [['sprite', dd('SPR', spriteOptions)], ['x', num('X')], ['y', num('Y')]]),
      A('pilua_print', COLOURS.draw, 'draw', 'Draw Text', [['text', val('TEXT')], ['x', num('X')], ['y', num('Y')], ['colour', C]]),
      A('pilua_circle', COLOURS.draw, 'draw', 'Draw Circle', [['style', dd('FILL', [['filled', 'circfill'], ['outline', 'circ']])], ['x', num('X')], ['y', num('Y')], ['radius', num('R')], ['colour', C]]),
      A('pilua_box', COLOURS.draw, 'draw', 'Draw Rectangle', [['style', dd('FILL', [['filled', 'rectfill'], ['outline', 'rect']])], ['x', num('X')], ['y', num('Y')], ['width', num('W')], ['height', num('H')], ['colour', C]]),
      A('pilua_line', COLOURS.draw, 'draw', 'Draw Line', [['x1', num('X1')], ['y1', num('Y1')], ['x2', num('X2')], ['y2', num('Y2')], ['colour', C]]),
      A('pilua_map', COLOURS.draw, 'draw', 'Draw Map', [['map', dd('MAP', mapOptions)]]),
      A('pilua_follow', COLOURS.draw, 'draw', 'Camera Follow', [['x', num('X')], ['y', num('Y')], ['stay in map', dd('MAP', () => [['(no map)', '']].concat(mapOptions().filter(o => o[1])))]], S, 'The camera glides after this spot. Put it before Draw Map.'),
      A('pilua_camera_reset', COLOURS.draw, 'draw', 'Reset Camera', [], S, 'Use it before drawing the score, so the score stays still.'),
      // movement
      A('pilua_move_towards', COLOURS.move, 'move', 'Move Towards', [['x variable', xvar('VX', 'x')], ['y variable', xvar('VY', 'y')], ['target x', num('TX')], ['target y', num('TY')], ['speed', num('S')]]),
      A('pilua_move_collide', COLOURS.move, 'move', 'Move And Collide', [['x variable', xvar('VX', 'x')], ['y variable', xvar('VY', 'y')], ['move x', num('DX')], ['move y', num('DY')], ['map', dd('MAP', mapOptions)], ['width', num('W')], ['height', num('H')]], S, 'Moves the box but stops at tiles ticked "solid" in the map editor.'),
      B('pilua_solid_at', COLOURS.move, 'wall in %1 at x %2 y %3', [dd('MAP', mapOptions), num('X'), num('Y')], BO),
      // input
      B('pilua_button', COLOURS.sense, 'button %1 %2', [dd('BTN', BUTTONS), dd('HOW', [['held', 'held'], ['pressed', 'pressed']])], BO),
      B('pilua_mouse_x', COLOURS.sense, 'mouse_x', [], N),
      B('pilua_mouse_y', COLOURS.sense, 'mouse_y', [], N),
      B('pilua_mouse_down', COLOURS.sense, 'mouse left held', [], BO),
      B('pilua_touching', COLOURS.sense, '%1 at %2 %3 touches %4 at %5 %6', [dd('A', spriteOptions), num('AX'), num('AY'), dd('B', spriteOptions), num('BX'), num('BY')], BO),
      B('pilua_distance', COLOURS.sense, 'distance %1 %2 to %3 %4', [num('X1'), num('Y1'), num('X2'), num('Y2')], N),
      B('pilua_near', COLOURS.sense, '%1 within %2 of %3', [num('A'), num('R'), num('B')], BO),
      B('pilua_time', COLOURS.sense, 'time (seconds)', [], N),
      // maths
      B('pilua_random', COLOURS.maths, 'random %1 to %2', [num('A'), num('B')], N),
      B('pilua_screen', COLOURS.maths, '%1', [dd('WH', [['SCREEN_W', 'SCREEN_W'], ['SCREEN_H', 'SCREEN_H']])], N),
      // control
      A('pilua_log', COLOURS.control, 'control', 'Show Debug Message', [['message', val('TEXT')]], S, 'Shows a value under the preview: great for finding bugs.'),
      // audio
      A('pilua_beep', COLOURS.sound, 'sound', 'Play Note', [['note', dd('NOTE', NOTES)], ['length (ms)', num('MS')]]),
      A('pilua_tune', COLOURS.sound, 'sound', 'Play Tune', [['notes', { type: 'field_input', name: 'T', text: 'C4 E4 G4 C5:2' }]]),
      // particles
      A('pilua_particles', COLOURS.fx, 'fx', 'Particle Burst', [['amount', num('N')], ['x', num('X')], ['y', num('Y')], ['colour', C], ['speed', num('S')]], S, 'Little dots that fly out and fade: explosions, sparkles, dust.'),
    ]);
    // GameMaker-style names for Blockly's own blocks
    Object.assign(Blockly.Msg, {
      CONTROLS_IF_MSG_IF: 'If', CONTROLS_IF_MSG_ELSEIF: 'Else if', CONTROLS_IF_MSG_ELSE: 'Else', CONTROLS_IF_MSG_THEN: '',
      CONTROLS_REPEAT_TITLE: 'Repeat %1 times', CONTROLS_REPEAT_INPUT_DO: '', CONTROLS_WHILEUNTIL_INPUT_DO: '',
      VARIABLES_SET: 'Assign %1 = %2', MATH_CHANGE_TITLE: 'Add to %1  by %2', CONTROLS_FOR_TITLE: 'For %1 from %2 to %3 step %4',
      TEXT_JOIN_TITLE_CREATEWITH: 'join text',
    });

    const G = Blockly.Lua, O = global.lua.Order;
    const v = (b, n, d) => G.valueToCode(b, n, O.NONE) || d || '0';
    const q = (s) => JSON.stringify(String(s));
    const varName = (b, f) => G.getVariableName(b.getFieldValue(f));
    const F = G.forBlock;
    for (const t of ['pilua_start', 'pilua_update', 'pilua_draw', 'pilua_when_button', 'pilua_when_mouse', 'pilua_scene_event']) F[t] = () => '';   // put together in generate()
    F.pilua_go_scene = (b) => 'scene(' + q(sceneName(b.getFieldValue('NAME'))) + ')\n';
    F.pilua_main_scene = () => 'scene()\n';
    F.pilua_cls = (b) => 'cls(' + b.getFieldValue('C') + ')\n';
    F.pilua_spr = (b) => 'spr(' + q(b.getFieldValue('SPR')) + ', ' + v(b, 'X') + ', ' + v(b, 'Y') + ')\n';
    F.pilua_print = (b) => 'print(' + v(b, 'TEXT', '""') + ', ' + v(b, 'X') + ', ' + v(b, 'Y') + ', ' + b.getFieldValue('C') + ')\n';
    F.pilua_circle = (b) => b.getFieldValue('FILL') + '(' + v(b, 'X') + ', ' + v(b, 'Y') + ', ' + v(b, 'R') + ', ' + b.getFieldValue('C') + ')\n';
    F.pilua_box = (b) => b.getFieldValue('FILL') + '(' + v(b, 'X') + ', ' + v(b, 'Y') + ', ' + v(b, 'W') + ', ' + v(b, 'H') + ', ' + b.getFieldValue('C') + ')\n';
    F.pilua_line = (b) => 'line(' + v(b, 'X1') + ', ' + v(b, 'Y1') + ', ' + v(b, 'X2') + ', ' + v(b, 'Y2') + ', ' + b.getFieldValue('C') + ')\n';
    F.pilua_map = (b) => 'map(' + q(b.getFieldValue('MAP')) + ', 0, 0)\n';
    F.pilua_follow = (b) => 'follow(' + v(b, 'X') + ', ' + v(b, 'Y') + ', 0.15' + (b.getFieldValue('MAP') ? ', ' + q(b.getFieldValue('MAP')) : '') + ')\n';
    F.pilua_camera_reset = () => 'camera()\n';
    F.pilua_move_towards = (b) => { const x = varName(b, 'VX'), y = varName(b, 'VY'); return x + ', ' + y + ' = move_towards(' + x + ', ' + y + ', ' + v(b, 'TX') + ', ' + v(b, 'TY') + ', ' + v(b, 'S', '1') + ')\n'; };
    F.pilua_move_collide = (b) => { const x = varName(b, 'VX'), y = varName(b, 'VY'); return x + ', ' + y + ' = move_and_collide(' + q(b.getFieldValue('MAP')) + ', ' + x + ', ' + y + ', ' + v(b, 'DX') + ', ' + v(b, 'DY') + ', ' + v(b, 'W', '8') + ', ' + v(b, 'H', '8') + ')\n'; };
    F.pilua_solid_at = (b) => ['solid_at(' + q(b.getFieldValue('MAP')) + ', ' + v(b, 'X') + ', ' + v(b, 'Y') + ')', O.HIGH];
    F.pilua_button = (b) => [(b.getFieldValue('HOW') === 'pressed' ? 'button_pressed(' : 'button(') + q(b.getFieldValue('BTN')) + ')', O.HIGH];
    F.pilua_mouse_x = () => ['mouse_x()', O.HIGH];
    F.pilua_mouse_y = () => ['mouse_y()', O.HIGH];
    F.pilua_mouse_down = () => ['mouse_button("left")', O.HIGH];
    F.pilua_touching = (b) => ['touching(' + q(b.getFieldValue('A')) + ', ' + v(b, 'AX') + ', ' + v(b, 'AY') + ', ' + q(b.getFieldValue('B')) + ', ' + v(b, 'BX') + ', ' + v(b, 'BY') + ')', O.HIGH];
    F.pilua_distance = (b) => ['dist(' + v(b, 'X1') + ', ' + v(b, 'Y1') + ', ' + v(b, 'X2') + ', ' + v(b, 'Y2') + ')', O.HIGH];
    F.pilua_near = (b) => ['near(' + v(b, 'A') + ', ' + v(b, 'B') + ', ' + v(b, 'R') + ')', O.HIGH];
    F.pilua_time = () => ['time()', O.HIGH];
    F.pilua_random = (b) => ['irnd(' + v(b, 'A') + ', ' + v(b, 'B') + ')', O.HIGH];
    F.pilua_screen = (b) => [b.getFieldValue('WH'), O.ATOMIC];
    F.pilua_log = (b) => 'log(' + v(b, 'TEXT', '""') + ')\n';
    F.pilua_beep = (b) => 'beep(' + q(b.getFieldValue('NOTE')) + ', ' + v(b, 'MS', '100') + ')\n';
    F.pilua_tune = (b) => 'tune(' + q(b.getFieldValue('T')) + ')\n';
    F.pilua_particles = (b) => 'particles(' + v(b, 'X') + ', ' + v(b, 'Y') + ', ' + b.getFieldValue('C') + ', ' + v(b, 'N', '12') + ', ' + v(b, 'S', '2') + ')\n';
    // PiLua's own names must not be used for block variables
    if (global.Transpiler) G.addReservedWords(Transpiler.API.join(','));

    Blockly.Theme.defineTheme('pilua', {
      base: Blockly.Themes.Classic, startHats: false,
      blockStyles: {
        logic_blocks: { colourPrimary: COLOURS.maths }, math_blocks: { colourPrimary: COLOURS.maths }, text_blocks: { colourPrimary: '#4b5563' },
        loop_blocks: { colourPrimary: COLOURS.control }, variable_blocks: { colourPrimary: '#a0522d' }, procedure_blocks: { colourPrimary: '#9d2a5c' },
        list_blocks: { colourPrimary: '#c9542a' },
      },
      componentStyles: {
        workspaceBackgroundColour: '#1b1d22', toolboxBackgroundColour: '#22242a', toolboxForegroundColour: '#d7dae0',
        flyoutBackgroundColour: '#2a2d34', flyoutForegroundColour: '#c9ced8', flyoutOpacity: 0.97, scrollbarColour: '#4a4e58',
        insertionMarkerColour: '#ffffff', insertionMarkerOpacity: 0.3, cursorColour: '#d0d0d0',
      },
      fontStyle: { family: 'JetBrains Mono, Consolas, monospace', weight: '700', size: 10.5 },
    });
  }
  const sceneName = (s) => String(s || 'menu').trim().replace(/[^A-Za-z0-9_]/g, '_').replace(/^(\d)/, '_$1') || 'menu';

  // ------------------------------------------------------------------ toolbox
  const n = (name, v) => ({ shadow: { type: 'math_number', fields: { NUM: v } } });
  const blk = (type, inputs, fields) => ({ kind: 'block', type, inputs, fields });
  const TOOLBOX = () => ({
    kind: 'categoryToolbox', contents: [
      { kind: 'category', name: 'Events', colour: COLOURS.events, contents: [
        blk('pilua_start'), blk('pilua_update'), blk('pilua_draw'), blk('pilua_when_button'), blk('pilua_when_mouse'),
        { kind: 'label', text: 'Scenes (menus, game over ...)' }, blk('pilua_scene_event'), blk('pilua_go_scene'), blk('pilua_main_scene')] },
      { kind: 'category', name: 'Drawing', colour: COLOURS.draw, contents: [
        blk('pilua_cls', null, { C: '1' }), blk('pilua_spr', { X: n('X', 20), Y: n('Y', 20) }),
        blk('pilua_print', { TEXT: { shadow: { type: 'text', fields: { TEXT: 'hello!' } } }, X: n('X', 2), Y: n('Y', 2) }, { C: '7' }),
        blk('pilua_circle', { X: n('X', 40), Y: n('Y', 40), R: n('R', 6) }, { C: '8' }),
        blk('pilua_box', { X: n('X', 10), Y: n('Y', 10), W: n('W', 20), H: n('H', 10) }, { C: '12' }),
        blk('pilua_line', { X1: n('', 0), Y1: n('', 0), X2: n('', 40), Y2: n('', 40) }, { C: '7' }),
        { kind: 'label', text: 'Maps and camera' }, blk('pilua_map'), blk('pilua_follow', { X: n('', 0), Y: n('', 0) }), blk('pilua_camera_reset')] },
      { kind: 'category', name: 'Movement', colour: COLOURS.move, contents: [
        { kind: 'block', type: 'math_change', inputs: { DELTA: n('', 2) } },
        blk('pilua_move_towards', { TX: { shadow: { type: 'pilua_mouse_x' } }, TY: { shadow: { type: 'pilua_mouse_y' } }, S: n('', 1) }),
        blk('pilua_move_collide', { DX: n('', 2), DY: n('', 0), W: n('', 8), H: n('', 8) }),
        blk('pilua_solid_at', { X: n('', 0), Y: n('', 0) })] },
      { kind: 'category', name: 'Input', colour: COLOURS.sense, contents: [
        blk('pilua_button'), blk('pilua_mouse_x'), blk('pilua_mouse_y'), blk('pilua_mouse_down'),
        blk('pilua_touching', { AX: n('', 0), AY: n('', 0), BX: n('', 20), BY: n('', 20) }),
        blk('pilua_distance', { X1: n('', 0), Y1: n('', 0), X2: n('', 10), Y2: n('', 10) }),
        blk('pilua_near', { A: n('', 0), R: n('', 5), B: n('', 0) }), blk('pilua_time')] },
      { kind: 'category', name: 'Control', colour: COLOURS.control, contents: [
        { kind: 'block', type: 'controls_if' },
        { kind: 'block', type: 'controls_if', extraState: { hasElse: true } },
        { kind: 'block', type: 'controls_repeat_ext', inputs: { TIMES: n('', 10) } },
        { kind: 'block', type: 'controls_whileUntil' },
        { kind: 'block', type: 'controls_for', inputs: { FROM: n('', 1), TO: n('', 10), BY: n('', 1) } },
        blk('pilua_log', { TEXT: { shadow: { type: 'text', fields: { TEXT: 'hi' } } } })] },
      { kind: 'category', name: 'Maths', colour: COLOURS.maths, contents: [
        { kind: 'block', type: 'math_number' },
        { kind: 'block', type: 'math_arithmetic', inputs: { A: n('', 1), B: n('', 1) } },
        blk('pilua_random', { A: n('', 1), B: n('', 10) }),
        { kind: 'block', type: 'logic_compare', inputs: { A: n('', 0), B: n('', 0) } },
        { kind: 'block', type: 'logic_operation' }, { kind: 'block', type: 'logic_negate' }, { kind: 'block', type: 'logic_boolean' },
        { kind: 'block', type: 'math_round' }, { kind: 'block', type: 'math_modulo', inputs: { DIVIDEND: n('', 10), DIVISOR: n('', 3) } },
        blk('pilua_screen'),
        { kind: 'block', type: 'text' },
        { kind: 'block', type: 'text_join' }] },
      { kind: 'category', name: 'Audio', colour: COLOURS.sound, contents: [blk('pilua_beep', { MS: n('', 100) }), blk('pilua_tune')] },
      { kind: 'category', name: 'Particles', colour: COLOURS.fx, contents: [blk('pilua_particles', { N: n('', 20), X: n('', 40), Y: n('', 40), S: n('', 2) }, { C: '10' })] },
      { kind: 'sep' },
      { kind: 'category', name: 'Variables', colour: '#a0522d', custom: 'VARIABLE' },
      { kind: 'category', name: 'Functions', colour: '#9d2a5c', custom: 'PROCEDURE' },
    ],
  });

  // ------------------------------------------------------------------ blocks -> Lua
  // Returns { code, lines }: lines[i] is the id of the block that made line i+1 (for errors).
  function generate(workspace) {
    const G = Blockly.Lua;
    G.STATEMENT_PREFIX = '--@%1\n';
    G.init(workspace);
    const parts = { init: [], update: [], draw: [] }, scenes = {};
    const mark = (b) => G.injectId(G.STATEMENT_PREFIX, b);
    const indent = (code) => G.prefixLines(code, G.INDENT);
    for (const b of workspace.getTopBlocks(true)) {
      if (!b.isEnabled()) continue;
      const body = () => G.statementToCode(b, 'DO');
      switch (b.type) {
        case 'pilua_start': parts.init.push(mark(b) + body()); break;
        case 'pilua_update': parts.update.push(mark(b) + body()); break;
        case 'pilua_draw': parts.draw.push(mark(b) + body()); break;
        case 'pilua_when_button': {
          const btn = JSON.stringify(b.getFieldValue('BTN'));
          parts.update.push(indent(mark(b) + 'if ' + (b.getFieldValue('HOW') === 'held' ? 'button(' : 'button_pressed(') + btn + ') then\n' + body() + 'end\n'));
          break;
        }
        case 'pilua_when_mouse': parts.update.push(indent(mark(b) + 'if mouse_pressed("left") then\n' + body() + 'end\n')); break;
        case 'pilua_scene_event': {
          const s = sceneName(b.getFieldValue('NAME'));
          (scenes[s] = scenes[s] || { init: [], update: [], draw: [] })[b.getFieldValue('PART')].push(mark(b) + body());
          break;
        }
        case 'procedures_defnoreturn': case 'procedures_defreturn': G.blockToCode(b); break;   // goes into the definitions
        default: break;   // loose blocks that aren't under an event don't run (like Scratch)
      }
    }
    const fn = (name, list) => list.length ? 'function ' + name + '()\n' + list.join('') + 'end\n\n' : '';
    let main = '';
    // every variable starts at 0 (like Scratch), so "change score by 1" works straight away
    const vars = workspace.getAllVariables().map(x => G.getVariableName(x.getId()));
    if (vars.length) main += vars.map(x => x + ' = 0').join('\n') + '\n\n';
    main += fn('_init', parts.init) + fn('_update', parts.update) + fn('_draw', parts.draw);
    for (const s in scenes) main += fn(s + '_init', scenes[s].init) + fn(s + '_update', scenes[s].update) + fn(s + '_draw', scenes[s].draw);
    let code = G.finish(main);
    G.STATEMENT_PREFIX = null;
    // take the markers out, remembering which block each line came from
    const out = [], lines = [];
    let id = null;
    out.push('-- made with VPiLua blocks: change the blocks, not this text'); lines.push(null);
    for (const l of code.replace(/\n{3,}/g, '\n\n').trim().split('\n')) {
      const m = /^\s*--@'(.*)'\s*$/.exec(l);
      if (m) { id = m[1].replace(/\\'/g, "'"); continue; }
      out.push(l); lines.push(id);
    }
    return { code: out.join('\n') + '\n', lines };
  }

  // ------------------------------------------------------------------ the editor
  // ctx: { sprites(), maps(), palette(), onChange(blocksJson, code) }
  async function open(host, script, context) {
    ctx = context;
    await ready();
    if (!ws) {
      ws = Blockly.inject(host, {
        toolbox: TOOLBOX(), theme: 'pilua', renderer: 'thrasos', trashcan: true, sounds: false, media: CDN + 'media/',
        zoom: { controls: true, wheel: true, startScale: 0.8, maxScale: 2, minScale: 0.35, scaleSpeed: 1.15 },
        grid: { spacing: 16, length: 1, colour: '#2a2d35', snap: true }, move: { scrollbars: true, drag: true, wheel: false },
      });
      ws.addChangeListener((e) => {
        if (quiet || e.isUiEvent || !cur) return;
        clearWarnings();
        const r = generate(ws);
        lineMap = r.lines;
        cur.blocks = Blockly.serialization.workspaces.save(ws);
        cur.code = r.code;
        ctx.onChange && ctx.onChange(cur);
      });
      new ResizeObserver(() => Blockly.svgResize(ws)).observe(host);
    }
    cur = null;
    quiet = true;
    try {
      ws.clear();
      Blockly.serialization.workspaces.load(script.blocks && script.blocks.blocks ? script.blocks : starter(), ws);
    } catch (e) {
      console.warn(e);
    } finally { quiet = false; }
    cur = script;
    const r = generate(ws);
    lineMap = r.lines;
    if (!script.blocks || !script.blocks.blocks || script.code !== r.code) {
      script.blocks = Blockly.serialization.workspaces.save(ws); script.code = r.code; ctx.onChange && ctx.onChange(script);
    }
    // start with the top-left blocks in view
    setTimeout(() => {
      Blockly.svgResize(ws);
      const bb = ws.getBlocksBoundingBox();
      if (bb && isFinite(bb.left)) ws.scroll(-bb.left * ws.scale + 16, -bb.top * ws.scale + 16);
    }, 0);
    return r;
  }
  function refreshToolbox() { if (ws) ws.updateToolbox(TOOLBOX()); }
  function resize() { if (ws) Blockly.svgResize(ws); }
  function clearWarnings() { for (const b of warned) { try { b.setWarningText(null); } catch (e) { } } warned = []; }
  // show an error on the block that made this line
  function markError(line, text) {
    if (!ws) return false;
    clearWarnings();
    const id = lineMap[line - 1];
    const b = id && ws.getBlockById(id);
    if (!b) return false;
    b.setWarningText(text);
    warned.push(b);
    b.select();
    ws.centerOnBlock(id);
    try { const ic = b.getIcon && b.getIcon(Blockly.icons.IconType.WARNING); if (ic) ic.setBubbleVisible(true); } catch (e) { }
    return true;
  }
  function blockForLine(line) { return lineMap[line - 1] || null; }

  // a first block script: move a ball with the arrows, sparkle with A
  function starter() {
    const vx = { id: 'v_x' }, vy = { id: 'v_y' };
    const get = (v) => ({ block: { type: 'variables_get', fields: { VAR: v } } });
    const numb = (x) => ({ shadow: { type: 'math_number', fields: { NUM: x } } });
    const setv = (v, x, next) => ({ type: 'variables_set', fields: { VAR: v }, inputs: { VALUE: { block: { type: 'math_number', fields: { NUM: x } } } }, next });
    const change = (v, x) => ({ type: 'math_change', fields: { VAR: v }, inputs: { DELTA: numb(x) } });
    const ifBtn = (btn, body, next) => ({ type: 'controls_if', inputs: { IF0: { block: { type: 'pilua_button', fields: { BTN: btn, HOW: 'held' } } }, DO0: { block: body } }, next });
    return {
      blocks: { languageVersion: 0, blocks: [
        { type: 'pilua_start', x: 20, y: 20, inputs: { DO: { block: setv(vx, 80, { block: setv(vy, 40) }) } } },
        { type: 'pilua_update', x: 20, y: 170, inputs: { DO: { block: ifBtn('right', change(vx, 2), { block: ifBtn('left', change(vx, -2), { block: ifBtn('down', change(vy, 2), { block: ifBtn('up', change(vy, -2)) }) }) }) } } },
        { type: 'pilua_draw', x: 470, y: 20, inputs: { DO: { block: { type: 'pilua_cls', fields: { C: '1' }, next: { block: { type: 'pilua_circle', fields: { FILL: 'circfill', C: '8' }, inputs: { X: Object.assign(numb(0), get(vx)), Y: Object.assign(numb(0), get(vy)), R: numb(6) } } } } } } },
        { type: 'pilua_when_button', x: 470, y: 320, fields: { BTN: 'a', HOW: 'pressed' }, inputs: { DO: { block: { type: 'pilua_particles', fields: { C: '10' }, inputs: { N: numb(25), X: Object.assign(numb(0), get(vx)), Y: Object.assign(numb(0), get(vy)), S: numb(3) } } } } },
      ] },
      variables: [{ name: 'x', id: 'v_x' }, { name: 'y', id: 'v_y' }],
    };
  }

  // make the Lua for blocks without showing them (e.g. a project opened from a link)
  async function toCode(blocks) {
    await ready();
    const w = new Blockly.Workspace();
    try { Blockly.serialization.workspaces.load(blocks, w); return generate(w).code; } finally { w.dispose(); }
  }

  global.PFBlocks = { ready, open, refreshToolbox, resize, markError, blockForLine, toCode, isLoaded: () => !!ws };
})(window);
