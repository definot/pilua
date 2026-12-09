// Code colours: PiLua's own Lua colouring for the code editor (every kind of word gets its own colour)
// and the window where you pick those colours (Edit → Code colours...). Kept in localStorage.
(function () {
  'use strict';
  const KEY = 'pilua.codecolors';

  // kind of word -> [name shown in the settings, example]
  const KINDS = [
    ['keyword', 'Keywords', 'if  then  end  function  local  for'],
    ['variable', 'Variables', 'player_x  score  speed'],
    ['vardef', 'Variable declarations (local, for, function inputs)', 'local mx  for i = 1  function f(a, b)'],
    ['def', 'Your functions (where they are made)', 'function updatePlayer()'],
    ['builtin', 'PiLua functions', 'spr  print  button  move_towards'],
    ['property', 'Table fields', 'player.x   enemy.hp'],
    ['string', 'Text (strings)', '"hello"  \'player\''],
    ['number', 'Numbers', '3  0.5  255'],
    ['atom', 'true / false / nil', 'true  false  nil'],
    ['self', 'self', 'self.x'],
    ['operator', 'Operators', '+  -  =  ==  ..  #'],
    ['bracket', 'Brackets and commas', '(  )  {  }  [  ]  ,'],
    ['comment', 'Comments', '-- a note for yourself'],
    ['text', 'Everything else', ''],
  ];
  const PRESETS = {
    'PiLua dark': { keyword: '#c792ea', variable: '#9cdcfe', vardef: '#4fc1ff', def: '#4ec9b0', builtin: '#dcdcaa', property: '#d7ba7d', string: '#a5d6a7', number: '#f5a97f', atom: '#569cd6', self: '#f07178', operator: '#89ddff', bracket: '#a0a6b0', comment: '#5c6370', text: '#d4d7dd' },
    'Soft': { keyword: '#a08cc4', variable: '#93b4c8', vardef: '#7aa6d6', def: '#7fb3a6', builtin: '#c2bd8f', property: '#b8a585', string: '#94b597', number: '#c9a089', atom: '#7f9cbf', self: '#c48a8f', operator: '#8fa9b5', bracket: '#7d828b', comment: '#565b63', text: '#b9bdc4' },
    'Bright': { keyword: '#ff79c6', variable: '#8be9fd', vardef: '#ffb86c', def: '#50fa7b', builtin: '#f1fa8c', property: '#ffb86c', string: '#50fa7b', number: '#bd93f9', atom: '#bd93f9', self: '#ff5555', operator: '#ff79c6', bracket: '#f8f8f2', comment: '#6272a4', text: '#f8f8f2' },
    'One colour': { keyword: '#d4d7dd', variable: '#d4d7dd', vardef: '#d4d7dd', def: '#d4d7dd', builtin: '#d4d7dd', property: '#d4d7dd', string: '#d4d7dd', number: '#d4d7dd', atom: '#d4d7dd', self: '#d4d7dd', operator: '#d4d7dd', bracket: '#d4d7dd', comment: '#6b707a', text: '#d4d7dd' },
  };
  const DEFAULT = 'PiLua dark';

  function load() {
    let c = {};
    try { c = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { }
    return Object.assign({}, PRESETS[DEFAULT], c);
  }
  function apply(c) {
    const st = document.documentElement.style;
    for (const [k] of KINDS) st.setProperty('--cc-' + k, c[k]);
  }
  function store(c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { } }
  let colors = load();
  apply(colors);

  // ---------------------------------------------------------------- the Lua colouring
  const KEYWORDS = new Set(['and', 'break', 'do', 'else', 'elseif', 'end', 'for', 'function', 'goto', 'if', 'in', 'local', 'not', 'or', 'repeat', 'return', 'then', 'until', 'while']);
  const ATOMS = new Set(['true', 'false', 'nil']);
  const builtins = () => {
    if (builtins.set) return builtins.set;
    const api = (window.Transpiler && window.Transpiler.API) || [];
    builtins.set = new Set([...api.filter(n => !/^screen_/.test(n)), 'print', 'require', 'select', 'next', 'rawget', 'rawset', 'string', 'math', 'table', 'os']);
    return builtins.set;
  };
  if (window.CodeMirror) CodeMirror.defineMode('pilua', function () {
    // a long bracket: [[ ... ]] or [==[ ... ]==]
    function longEnd(level) {
      return function (stream, state) {
        const close = ']' + '='.repeat(level) + ']';
        while (!stream.eol()) {
          if (stream.match(close)) { state.tok = null; return state.longKind; }
          stream.next();
        }
        return state.longKind;
      };
    }
    function strTok(q) {
      return function (stream, state) {
        let esc = false, ch;
        while ((ch = stream.next()) != null) {
          if (ch === q && !esc) { state.tok = null; break; }
          esc = !esc && ch === '\\';
        }
        return 'string';
      };
    }
    return {
      // decl: after local / for, names are being declared; params: inside function( ... )
      startState: () => ({ tok: null, longKind: null, afterFn: false, afterDot: false, decl: false, params: false }),
      token(stream, state) {
        if (state.tok) return state.tok(stream, state);
        if (stream.sol()) state.decl = false;   // "local x" with nothing after it ends at the line end
        if (stream.eatSpace()) return null;
        let m;
        // comments
        if (stream.match('--')) {
          if ((m = stream.match(/^\[(=*)\[/))) { state.longKind = 'comment'; state.tok = longEnd(m[1].length); return state.tok(stream, state); }
          stream.skipToEnd(); return 'comment';
        }
        // long strings
        if ((m = stream.match(/^\[(=*)\[/))) { state.longKind = 'string'; state.tok = longEnd(m[1].length); state.afterDot = false; return state.tok(stream, state); }
        const ch = stream.peek();
        if (ch === '"' || ch === "'") { stream.next(); state.tok = strTok(ch); state.afterDot = false; return state.tok(stream, state); }
        // numbers
        if (stream.match(/^0x[0-9a-f]+/i) || stream.match(/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i)) { state.afterDot = false; return 'number'; }
        // names
        if ((m = stream.match(/^[A-Za-z_][A-Za-z0-9_]*/))) {
          const w = m[0], dot = state.afterDot;
          state.afterDot = false;
          if (KEYWORDS.has(w)) {
            state.afterFn = w === 'function';
            state.decl = w === 'local' || w === 'for';
            return 'keyword';
          }
          if (ATOMS.has(w)) return 'atom';
          if (state.afterFn) { if (!stream.match(/^\s*[.:]/, false)) state.afterFn = false; state.fnName = true; return 'def'; }
          if ((state.decl || state.params) && !dot) return 'vardef';
          if (dot) return 'property';
          if (w === 'self') return 'self';
          if (builtins().has(w) && !stream.match(/^\s*=[^=]/, false)) return 'builtin';
          return 'variable';
        }
        // the rest
        if (stream.match('...') || stream.match('..')) return 'operator';
        if (ch === '.' || ch === ':') { stream.next(); state.afterDot = true; if (state.afterFn) return 'def'; return 'operator'; }
        if (/[+\-*\/%^#=<>~±]/.test(ch)) { stream.next(); stream.eatWhile(/[=<>~\/]/); state.decl = false; return 'operator'; }
        stream.next();
        if (ch === '(') { state.params = state.afterFn || state.fnName; state.afterFn = false; state.fnName = false; }
        else if (ch === ')') state.params = false;
        else if (ch !== ',') state.decl = false;
        return /[()\[\]{},;]/.test(ch) ? 'bracket' : null;
      },
      lineComment: '--',
    };
  });

  // ---------------------------------------------------------------- the settings window
  function open() {
    let box = document.getElementById('ccModal');
    if (box) box.remove();
    box = document.createElement('div');
    box.id = 'ccModal'; box.className = 'modal';
    const saved = Object.assign({}, colors);
    box.innerHTML = '<div class="modalbox fwbox ccbox"><div class="toolbar"><b>Code colours</b><span class="small muted">changes show in the code right away</span></div>' +
      '<div class="fwbody"><div class="row"><label>Start from <select id="ccPreset"><option value="">pick a set...</option>' +
      Object.keys(PRESETS).map(n => '<option>' + n + '</option>').join('') + '</select></label></div>' +
      '<div class="ccgrid">' + KINDS.map(([k, name, ex]) =>
        '<label class="ccrow"><input type="color" data-k="' + k + '" value="' + colors[k] + '"><span>' + name + '</span><code style="color:var(--cc-' + k + ')">' + ex.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</code></label>').join('') + '</div>' +
      '<div class="row" style="justify-content:flex-end;gap:8px"><button id="ccCancel">Cancel</button><button id="ccOk" class="primary">Done</button></div></div></div>';
    document.body.appendChild(box);
    const refresh = () => box.querySelectorAll('input[type=color]').forEach(i => { i.value = colors[i.dataset.k]; });
    box.querySelectorAll('input[type=color]').forEach(i => i.oninput = () => { colors[i.dataset.k] = i.value; apply(colors); });
    box.querySelector('#ccPreset').onchange = (e) => { if (!PRESETS[e.target.value]) return; colors = Object.assign({}, PRESETS[e.target.value]); apply(colors); refresh(); };
    box.querySelector('#ccCancel').onclick = () => { colors = saved; apply(colors); box.remove(); };
    box.querySelector('#ccOk').onclick = () => { store(colors); box.remove(); };
    box.onmousedown = (e) => { if (e.target === box) box.querySelector('#ccOk').click(); };
  }

  window.PFCodeColors = { open, KINDS, PRESETS };
})();
