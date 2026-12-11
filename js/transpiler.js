// PiLua - Lua AST -> MicroPython / JavaScript code generators.
// Both targets share one scope/renaming model so the preview (JS) and the
// Pico build (MicroPython) behave the same way.
(function (global) {
  'use strict';
  const { LuaError } = global.LuaParser;

  // Names that can never be used verbatim (Python keywords/builtins, JS reserved words).
  const RESERVED = new Set((
    'False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield ' +
    'len range str int float type list dict tuple isinstance print min max abs round iter next callable getattr setattr hasattr object super id hash bytes bytearray memoryview open input exec eval globals locals sum map filter zip sorted enumerate any all chr ord hex bin oct repr format vars dir set frozenset property staticmethod classmethod Exception BaseException StopIteration KeyError ' +
    'var let new this delete typeof void switch case default catch const enum export extends instanceof debugger throw static interface package private protected public implements arguments undefined NaN Infinity Map Math Array Object String Number Error JSON console window document function null true false do'
  ).split(' '));

  // Library functions mapped to flat runtime names (math.floor -> math_floor).
  const LIBS = {
    math: ['floor', 'ceil', 'abs', 'sqrt', 'sin', 'cos', 'tan', 'atan', 'min', 'max', 'pi', 'huge', 'random', 'randomseed', 'fmod', 'exp', 'log', 'tointeger', 'maxinteger', 'mininteger'],
    string: ['sub', 'len', 'upper', 'lower', 'rep', 'format', 'byte', 'char', 'find', 'reverse'],
    table: ['insert', 'remove', 'concat', 'unpack'],
    screen: ['clear', 'drawSprite', 'drawText', 'fillRect', 'drawRect', 'fillRound', 'drawRound', 'drawLine', 'setPixel', 'width', 'height'],
  };

  // Engine API visible to Lua code.
  const API = ['cls', 'pset', 'pget', 'line', 'rect', 'rectfill', 'circ', 'circfill', 'print', 'spr', 'sprsize', 'sprframes', 'btn', 'btnp', 'button', 'button_pressed',
    'camera', 'zoom', 'rnd', 'irnd', 'flr', 'ceil', 'abs', 'min', 'max', 'mid', 'sqrt', 'sin', 'cos', 'atan2', 'sgn', 'clamp',
    'time', 'collide', 'dist', 'move_towards', 'near', 'lerp', 'touching', 'hitbox', 'beep', 'tune', 'sfx', 'music', 'sound_playing', 'load_sounds', 'link_send', 'link_recv', 'link_connected', 'wifi_ready', 'wifi_clients', 'wifi_send', 'wifi_recv', 'spr_rot', 'tilt', 'joystick', 'vibrate', 'touch', 'touch_raw', 'touch_button', 'touch_calibrate', 'save_slot', 'slot_used', 'clear_slot', 'pal', 'fade', 'after', 'every', 'cancel', 'tween', 'tweening', 'shake', 'flash', 'transition', 'spr_scale', 'add_score', 'is_high_score', 'high_scores', 'clear_scores', 'draw_scores', 'name_entry', 'map', 'tile_at', 'set_tile', 'load_maps', 'solid_at', 'move_and_collide', 'follow', 'scene', 'particles', 'draw_particles', 'log', 'tostring', 'tonumber', 'type', 'pairs', 'ipairs', 'setmetatable', 'getmetatable',
    'unpack', 'error', 'assert', 'pcall', 'math', 'string', 'table', 'SCREEN_W', 'SCREEN_H', 'textw',
    'machine', 'pin_write', 'pin_read', 'analog_read', 'screen',
    'mouse_x', 'mouse_y', 'mouse_button', 'mouse_pressed', 'mouse_wheel', 'draw_mouse', 'neopixel', 'save_data', 'load_data',
    'screen_clear', 'screen_drawSprite', 'screen_drawText', 'screen_fillRect', 'screen_drawRect', 'screen_fillRound',
    'screen_drawRound', 'screen_drawLine', 'screen_setPixel', 'screen_width', 'screen_height'];

  function mangle(n) {
    if (RESERVED.has(n) || n.startsWith('L_') || n.startsWith('$')) return n + '_';
    return n;
  }

  // ---------- pre-pass: names that may be globals ----------
  function collectGlobals(chunks) {
    const g = new Set(API);
    function walkBlock(body, top) { for (const s of body) walkStmt(s, top); }
    function walkStmt(s, top) {
      switch (s.k) {
        case 'Local': if (top) s.names.forEach(n => g.add(n)); s.exprs.forEach(walkExpr); break;
        case 'LocalFunc': if (top) g.add(s.name); walkFunc(s.func); break;
        case 'Assign': s.targets.forEach(t => { if (t.k === 'Name') g.add(t.v); else walkExpr(t); }); s.exprs.forEach(walkExpr); break;
        case 'FuncStat': { let t = s.target; while (t.k === 'Index') t = t.obj; g.add(t.v); walkFunc(s.func); break; }
        case 'CallStat': walkExpr(s.call); break;
        case 'If': s.clauses.forEach(c => { walkExpr(c.cond); walkBlock(c.body, top); }); if (s.orelse) walkBlock(s.orelse, top); break;
        case 'While': case 'Repeat': walkExpr(s.cond); walkBlock(s.body, top); break;
        case 'NumFor': walkExpr(s.start); walkExpr(s.stop); if (s.step) walkExpr(s.step); walkBlock(s.body, top); break;
        case 'GenFor': s.iter.forEach(walkExpr); walkBlock(s.body, top); break;
        case 'Do': walkBlock(s.body, top); break;
        case 'Return': s.exprs.forEach(walkExpr); break;
      }
    }
    function walkFunc(f) { walkBlock(f.body, false); }
    function walkExpr(e) {
      if (!e) return;
      switch (e.k) {
        case 'Function': walkFunc(e); break;
        case 'Binop': walkExpr(e.a); walkExpr(e.b); break;
        case 'Unop': case 'Paren': walkExpr(e.e); break;
        case 'Index': walkExpr(e.obj); walkExpr(e.key); break;
        case 'Call': walkExpr(e.fn); e.args.forEach(walkExpr); break;
        case 'MCall': walkExpr(e.obj); e.args.forEach(walkExpr); break;
        case 'Table': e.items.forEach(it => { if (it.key) walkExpr(it.key); walkExpr(it.value); }); break;
      }
    }
    chunks.forEach(c => walkBlock(c.body, true));
    return g;
  }

  const CMP = new Set(['==', '~=', '<', '>', '<=', '>=']);
  const BOOL_API = new Set(['btn', 'btnp', 'button', 'button_pressed', 'mouse_button', 'mouse_pressed', 'collide', 'touching', 'solid_at']); // engine calls that always return true/false
  function isBool(e) {
    if (e.k === 'True' || e.k === 'False') return true;
    if (e.k === 'Call' && e.fn.k === 'Name' && BOOL_API.has(e.fn.v) && e.args.length > 0) return true;
    if (e.k === 'Binop') {
      if (CMP.has(e.op)) return true;
      if (e.op === 'and' || e.op === 'or') return isBool(e.a) && isBool(e.b);
    }
    if (e.k === 'Unop' && e.op === 'not') return true;
    if (e.k === 'Paren') return isBool(e.e);
    return false;
  }
  // Does a loop body create closures (so each iteration needs its own copy of the loop variables)?
  function hasClosure(node) {
    if (!node || typeof node !== 'object') return false;
    if (node.k === 'Function') return true;
    for (const k in node) {
      const v = node[k];
      if (Array.isArray(v)) { if (v.some(hasClosure)) return true; }
      else if (v && typeof v === 'object' && hasClosure(v)) return true;
    }
    return false;
  }
  // Does a loop body break out of this loop or return (outside nested functions)?
  function hasEscape(body, inLoop) {
    for (const s of body) {
      if (s.k === 'Return') return true;
      if (s.k === 'Break' && !inLoop) return true;
      const loop = ['While', 'Repeat', 'NumFor', 'GenFor'].includes(s.k);
      const subs = s.k === 'If' ? [...s.clauses.map(c => c.body), s.orelse || []] : s.body ? [s.body] : [];
      for (const b of subs) if (hasEscape(b, inLoop || loop)) return true;
    }
    return false;
  }
  const isCall = (e) => e && (e.k === 'Call' || e.k === 'MCall');
  const isLiteral = (e) => ['Number', 'String', 'True', 'False', 'Nil'].includes(e.k);

  // ---------- shared emitter base ----------
  class Base {
    constructor(chunks) {
      this.chunks = chunks;
      this.globals = collectGlobals(chunks);
      this.uid = 0;
      this.module = { parent: null, isModule: true, used: new Set(), gAssigned: new Set(), nonlocals: new Set(), temps: [] };
      this.func = this.module;
      this.scope = { parent: null, vars: new Map(), func: this.module };
      this.pre = [];
    }
    err(msg, node) { throw new LuaError(msg, node && node.file, node && node.line); }
    fresh(base) { return base + '_' + (++this.uid); }
    temp() { const t = 'L_v' + (++this.uid); this.func.temps.push(t); return t; }
    pushScope() { this.scope = { parent: this.scope, vars: new Map(), func: this.func }; }
    popScope() { this.scope = this.scope.parent; }
    lookup(name) {
      for (let s = this.scope; s; s = s.parent) if (s.vars.has(name)) return s.vars.get(name);
      return null;
    }
    declare(name) {
      let py = mangle(name);
      const f = this.func;
      if (f.used.has(py) || this.lookup(name) || (!f.isModule && this.globals.has(name)) || RESERVED.has(name)) py = this.fresh(mangle(name));
      f.used.add(py);
      const v = { py, func: f };
      this.scope.vars.set(name, v);
      return py;
    }
    resolve(name, assigning) {
      const v = this.lookup(name);
      if (!v || v.func.isModule) {
        const py = v ? v.py : mangle(name);
        if (assigning && !this.func.isModule) this.func.gAssigned.add(py);
        return py;
      }
      if (v.func !== this.func && assigning) this.func.nonlocals.add(v.py);
      return v.py;
    }
    // library shortcut: math.floor -> math_floor (only when 'math' is not shadowed)
    libName(e) {
      if (e.k === 'Index' && e.obj.k === 'Name' && e.key.k === 'String' && LIBS[e.obj.v] && LIBS[e.obj.v].includes(e.key.v) && !this.lookup(e.obj.v)) return e.obj.v + '_' + e.key.v;
      return null;
    }
    // machine.<word> - friendly names for Pico hardware, handled by the runtime
    isMachine(e) { return e && e.k === 'Index' && e.obj.k === 'Name' && e.obj.v === 'machine' && e.key.k === 'String' && !this.lookup('machine'); }
    isGlobalCall(e, name) { return e.k === 'Call' && e.fn.k === 'Name' && e.fn.v === name && !this.lookup(name); }
    block(body) { this.pushScope(); const out = this.stmts(body); this.popScope(); return out; }
    stmts(body) { const out = []; for (const s of body) out.push(...this.stmtWithPre(s)); return out; }
    stmtWithPre(s) {
      const saved = this.pre; this.pre = [];
      const lines = this.stmt(s);
      const res = this.pre.concat(lines);
      this.pre = saved;
      return res;
    }
    indent(lines, n = 1) { const p = this.IND.repeat(n); return lines.map(l => p + l); }
    numLit(e) { return (e.isInt || Number.isInteger(e.v)) && e.raw === undefined ? String(e.v) : (e.raw && !/e/i.test(e.raw) ? e.raw : String(e.v)); }
  }

  // ================= MicroPython =================
  class PyEmit extends Base {
    constructor(chunks) { super(chunks); this.IND = '    '; this.posTable = []; }

    // marks the first Python line of each Lua statement (taken out again in toPythonMapped), so an error
    // on the board can be traced back to the Lua script and line
    stmtWithPre(s) {
      const res = super.stmtWithPre(s);
      if (res.length && s.line) { this.posTable.push([s.file || '?', s.line]); res[0] = '\u0001' + (this.posTable.length - 1) + '\u0002' + res[0]; }
      return res;
    }

    run() {
      const body = [];
      for (const c of this.chunks) body.push(...this.stmts(c.body));
      // Lua globals start as nil: pre-declare them so reading one before assignment gives None
      const pre = [...this.globals].filter(n => !API.includes(n)).map(mangle);
      const head = [];
      for (let i = 0; i < pre.length; i += 8) head.push(pre.slice(i, i + 8).join(' = ') + ' = None');
      return head.concat(body);
    }

    cond(e) {
      if (isBool(e)) return this.ex(e);
      if (e.k === 'Binop' && (e.op === 'and' || e.op === 'or')) return '(' + this.cond(e.a) + ' ' + e.op + ' ' + this.cond(e.b) + ')';
      if (e.k === 'Unop' && e.op === 'not') return '(not ' + this.cond(e.e) + ')';
      if (e.k === 'Name') { const n = this.ex(e); return '(' + n + ' is not None and ' + n + ' is not False)'; }
      if (e.k === 'Nil' || e.k === 'False') return 'False';
      if (isLiteral(e) || e.k === 'Table' || e.k === 'Function') return 'True';
      return 'L_t(' + this.ex(e) + ')';
    }

    str(s) {
      let o = "'";
      for (const ch of s) {
        const c = ch.charCodeAt(0);
        if (ch === '\\') o += '\\\\'; else if (ch === "'") o += "\\'"; else if (ch === '\n') o += '\\n';
        else if (ch === '\r') o += '\\r'; else if (ch === '\t') o += '\\t';
        else if (c < 32 || c === 127) o += '\\x' + c.toString(16).padStart(2, '0');
        else o += ch;
      }
      return o + "'";
    }

    ex(e) {
      switch (e.k) {
        case 'Nil': return 'None';
        case 'True': return 'True';
        case 'False': return 'False';
        case 'Number': { const s = this.numLit(e); return e.v < 0 ? '(' + s + ')' : s; }
        case 'String': return this.str(e.v);
        case 'Name': return this.resolve(e.v, false);
        case 'Paren': return this.ex(e.e);
        case 'Index': {
          const lib = this.libName(e); if (lib) return lib;
          if (this.isMachine(e)) return 'L_mget(' + this.str(e.key.v) + ')';
          return this.ex(e.obj) + '.get(' + this.ex(e.key) + ')';
        }
        case 'Call': {
          const fn = this.libName(e.fn) || this.ex(e.fn);
          return fn + '(' + e.args.map(a => this.ex(a)).join(', ') + ')';
        }
        case 'MCall': return 'L_mc(' + [this.ex(e.obj), this.str(e.name), ...e.args.map(a => this.ex(a))].join(', ') + ')';
        case 'Function': {
          const nm = this.fresh('L_f');
          this.pre.push(...this.funcDef(nm, e));
          return nm;
        }
        case 'Table': {
          let idx = 1; const parts = [];
          for (const it of e.items) {
            if (it.type === 'pos') parts.push((idx++) + ': ' + this.ex(it.value));
            else parts.push(this.ex(it.key) + ': ' + this.ex(it.value));
          }
          return '{' + parts.join(', ') + '}';
        }
        case 'Unop': {
          if (e.op === '-') return '(-' + this.num(e.e) + ')';
          if (e.op === 'not') return '(not ' + this.cond(e.e) + ')';
          if (e.op === '#') return 'L_len(' + this.ex(e.e) + ')';
          if (e.op === '~') return '(~' + this.num(e.e) + ')';
          break;
        }
        case 'Binop': return this.binop(e);
      }
      this.err('unsupported expression ' + e.k, e);
    }

    binop(e) {
      const op = e.op;
      if (op === '..') {
        const parts = []; const flat = (x) => { if (x.k === 'Binop' && x.op === '..') { flat(x.a); flat(x.b); } else parts.push(this.ex(x)); };
        flat(e); return 'L_cat(' + parts.join(', ') + ')';
      }
      if (op === 'and' || op === 'or') {
        if (isBool(e.a)) return '(' + this.ex(e.a) + ' ' + op + ' ' + this.ex(e.b) + ')';
        const a = this.ex(e.a), b = this.ex(e.b);
        if (e.a.k === 'Name') return op === 'and' ? '(' + b + ' if ' + this.cond(e.a) + ' else ' + a + ')' : '(' + a + ' if ' + this.cond(e.a) + ' else ' + b + ')';
        const t = this.temp();
        return op === 'and' ? '(' + b + ' if L_t(' + t + ' := ' + a + ') else ' + t + ')' : '(' + t + ' if L_t(' + t + ' := ' + a + ') else ' + b + ')';
      }
      if (op === '==' || op === '~=') {
        const neg = op === '~=';
        if (e.a.k === 'Nil' || e.b.k === 'Nil') { const o = e.a.k === 'Nil' ? e.b : e.a; return '(' + this.ex(o) + (neg ? ' is not None)' : ' is None)'); }
        if (e.a.k === 'True' || e.a.k === 'False' || e.b.k === 'True' || e.b.k === 'False') return '(' + this.ex(e.a) + (neg ? ' is not ' : ' is ') + this.ex(e.b) + ')';
        if (isLiteral(e.a) || isLiteral(e.b)) return '(' + this.ex(e.a) + (neg ? ' != ' : ' == ') + this.ex(e.b) + ')';
        return (neg ? '(not L_eq(' : '(L_eq(') + this.ex(e.a) + ', ' + this.ex(e.b) + '))';
      }
      const map = { '+': '+', '-': '-', '*': '*', '/': '/', '//': '//', '%': '%', '^': '**', '<': '<', '>': '>', '<=': '<=', '>=': '>=', '&': '&', '|': '|', '~': '^', '<<': '<<', '>>': '>>' };
      if (map[op]) return '(' + this.num(e.a) + ' ' + map[op] + ' ' + this.num(e.b) + ')';
      this.err('unsupported operator ' + op, e);
    }

    // A table field used in maths or a comparison (p.x + 1, a.t < 5): read it directly with t[k]
    // instead of t.get(k). That's much faster on the Pico, and it changes nothing for working code:
    // doing maths on a missing (nil) field is an error in Lua too.
    num(e) {
      if (e.k === 'Paren') return this.num(e.e);
      if (e.k === 'Index' && !this.libName(e) && !this.isMachine(e)) return this.ex(e.obj) + '[' + this.ex(e.key) + ']';
      return this.ex(e);
    }

    funcDef(name, f) {
      const savedFunc = this.func, savedScope = this.scope, savedPre = this.pre;
      this.func = { parent: savedFunc, isModule: false, used: new Set(), gAssigned: new Set(), nonlocals: new Set(), temps: [] };
      this.scope = { parent: savedScope, vars: new Map(), func: this.func };
      this.pre = [];
      const params = f.params.map(p => this.declare(p) + '=None');
      const body = this.stmts(f.body);
      const head = [];
      if (this.func.gAssigned.size) head.push('global ' + [...this.func.gAssigned].join(', '));
      if (this.func.nonlocals.size) head.push('nonlocal ' + [...this.func.nonlocals].join(', '));
      const all = head.concat(body);
      if (!all.length) all.push('pass');
      this.func = savedFunc; this.scope = savedScope; this.pre = savedPre;
      return ['def ' + name + '(' + params.join(', ') + '):', ...this.indent(all)];
    }

    assignTarget(t) {
      if (t.k === 'Name') return this.resolve(t.v, true);
      return this.ex(t.obj) + '[' + this.ex(t.key) + ']';
    }

    // Loop body. Lua gives every iteration fresh loop variables; Python closures would all
    // share one. When the body makes closures (and has no break/return), run it as a function.
    loopBody(luaNames, pyNames, body) {
      if (hasClosure({ body }) && !hasEscape(body, false)) {
        const nm = this.fresh('L_b');
        const def = this.funcDef(nm, { params: luaNames, body });
        return [...def, nm + '(' + pyNames.filter(n => n !== 'L_').join(', ') + ')'];
      }
      const out = this.stmts(body);
      return out.length ? out : ['pass'];
    }

    // returns list of value strings with length n (multi-value aware)
    values(exprs, n) {
      const vals = exprs.map(x => this.ex(x));
      if (vals.length < n && exprs.length && isCall(exprs[exprs.length - 1])) {
        const k = n - vals.length + 1;
        const t = this.temp();
        this.pre.push(t + ' = L_mv(' + vals.pop() + ', ' + k + ')');
        for (let i = 0; i < k; i++) vals.push(t + '[' + i + ']');
      }
      while (vals.length < n) vals.push('None');
      if (vals.length > n) {
        for (const extra of vals.slice(n)) if (/\(/.test(extra)) this.pre.push(extra);
        vals.length = n;
      }
      return vals;
    }

    stmt(s) {
      switch (s.k) {
        case 'Local': {
          if (s.exprs.length === 1 && s.names.length > 1 && isCall(s.exprs[0])) {
            const v = this.ex(s.exprs[0]);
            const names = s.names.map(n => this.declare(n));
            return [names.join(', ') + ' = L_mv(' + v + ', ' + names.length + ')'];
          }
          const vals = this.values(s.exprs, s.names.length);
          const names = s.names.map(n => this.declare(n));
          return [names.join(', ') + ' = ' + vals.join(', ')];
        }
        case 'Assign': {
          if (s.targets.length === 1 && s.exprs.length === 1 && this.isMachine(s.targets[0]))
            return ['L_mset(' + this.str(s.targets[0].key.v) + ', ' + this.ex(s.exprs[0]) + ')'];
          if (s.targets.length === 1 && s.exprs.length === 1 && s.targets[0].k === 'Index' && s.exprs[0].k === 'Nil')
            return [this.ex(s.targets[0].obj) + '.pop(' + this.ex(s.targets[0].key) + ', None)'];
          if (s.exprs.length === 1 && s.targets.length > 1 && isCall(s.exprs[0])) {
            const v = this.ex(s.exprs[0]);
            return [s.targets.map(t => this.assignTarget(t)).join(', ') + ' = L_mv(' + v + ', ' + s.targets.length + ')'];
          }
          const vals = this.values(s.exprs, s.targets.length);
          const ts = s.targets.map(t => this.assignTarget(t));
          return [ts.join(', ') + ' = ' + vals.join(', ')];
        }
        case 'CallStat': return [this.ex(s.call)];
        case 'Do': return this.block(s.body);
        case 'If': {
          const conds = s.clauses.map(c => this.cond(c.cond));
          const out = [];
          s.clauses.forEach((c, i) => {
            out.push((i ? 'elif ' : 'if ') + conds[i] + ':');
            const b = this.block(c.body); out.push(...this.indent(b.length ? b : ['pass']));
          });
          if (s.orelse) { const b = this.block(s.orelse); if (b.length) { out.push('else:'); out.push(...this.indent(b)); } }
          return out;
        }
        case 'While': {
          const c = this.cond(s.cond);
          const b = this.block(s.body);
          return ['while ' + c + ':', ...this.indent(b.length ? b : ['pass'])];
        }
        case 'Repeat': {
          this.pushScope();
          const b = this.stmts(s.body);
          const saved = this.pre; this.pre = [];
          const c = this.cond(s.cond);
          const cl = this.pre; this.pre = saved;
          this.popScope();
          return ['while True:', ...this.indent([...b, ...cl, 'if ' + c + ':', this.IND + 'break'])];
        }
        case 'NumFor': {
          const a = this.ex(s.start), b = this.ex(s.stop), st = s.step ? this.ex(s.step) : null;
          this.pushScope();
          const v = this.declare(s.v);
          const body = this.loopBody([s.v], [v], s.body);
          this.popScope();
          let it;
          if (s.start.k === 'Number' && Number.isInteger(s.start.v) && (!s.step || (s.step.k === 'Number' && Number.isInteger(s.step.v) && s.step.v !== 0))) {
            const stepv = s.step ? s.step.v : 1;
            if (stepv > 0) it = 'range(' + a + ', L_floor(' + b + ') + 1' + (stepv !== 1 ? ', ' + stepv : '') + ')';
            else it = 'range(' + a + ', L_ceil(' + b + ') - 1, ' + stepv + ')';
          } else it = 'L_range(' + a + ', ' + b + (st ? ', ' + st : '') + ')';
          return ['for ' + v + ' in ' + it + ':', ...this.indent(body.length ? body : ['pass'])];
        }
        case 'GenFor': {
          let it, kind = 'gen';
          if (s.iter.length === 1 && this.isGlobalCall(s.iter[0], 'pairs')) { kind = 'pairs'; it = 'L_pairs(' + this.ex(s.iter[0].args[0]) + ')'; }
          else if (s.iter.length === 1 && this.isGlobalCall(s.iter[0], 'ipairs')) { kind = 'ipairs'; it = 'L_ipairs(' + this.ex(s.iter[0].args[0]) + ')'; }
          else it = 'L_iter(' + s.names.length + ', ' + s.iter.map(x => this.ex(x)).join(', ') + ')';
          if (kind !== 'gen' && s.names.length > 2) this.err('pairs/ipairs loops take at most 2 variables', s);
          // for _, v in ipairs(t): the index isn't wanted, so use a lighter loop that only hands out values
          if (kind === 'ipairs' && s.names.length === 2 && s.names[0] === '_') {
            it = 'L_ivals(' + this.ex(s.iter[0].args[0]) + ')';
            this.pushScope();
            const vn = this.declare(s.names[1]);
            const body = this.loopBody([s.names[1]], [vn], s.body);
            this.popScope();
            return ['for ' + vn + ' in ' + it + ':', ...this.indent(body.length ? body : ['pass'])];
          }
          this.pushScope();
          let names = s.names.map(n => this.declare(n));
          if (kind !== 'gen' && names.length === 1) names = [names[0], 'L_'];
          const body = this.loopBody(s.names, names, s.body);
          this.popScope();
          return ['for ' + names.join(', ') + ' in ' + it + ':', ...this.indent(body.length ? body : ['pass'])];
        }
        case 'Return': {
          if (this.func.isModule) this.err('return outside of a function is not supported', s);
          if (!s.exprs.length) return ['return'];
          if (s.exprs.length === 1) return ['return ' + this.ex(s.exprs[0])];
          return ['return (' + s.exprs.map(x => this.ex(x)).join(', ') + ')'];
        }
        case 'Break': return ['break'];
        case 'LocalFunc': {
          const py = this.declare(s.name);
          return this.funcDef(py, s.func);
        }
        case 'FuncStat': {
          const t = s.target;
          if (t.k === 'Name') {
            const v = this.lookup(t.v);
            if (this.func.isModule && (!v || v.func.isModule)) return this.funcDef(this.resolve(t.v, true), s.func);
            if (v && v.func === this.func) return this.funcDef(v.py, s.func);
          }
          const nm = this.fresh('L_f');
          const def = this.funcDef(nm, s.func);
          return [...def, this.assignTarget(t) + ' = ' + nm];
        }
      }
      this.err('unsupported statement ' + s.k, s);
    }
  }

  // ================= JavaScript (editor preview) =================
  class JsEmit extends Base {
    constructor(chunks) { super(chunks); this.IND = '  '; this.posTable = []; this.rootScope = this.scope; }

    pos(s) { this.posTable.push([s.file || '?', s.line || 0]); return '$G.l=' + (this.posTable.length - 1) + ';'; }

    // declare a local; at the root scope it becomes a plain assignment to a program-level var
    letDecl(names, vals) {
      const root = this.scope === this.rootScope;
      const ns = names.map(n => this.declare(n));
      return (root ? '' : 'let ') + ns.map((n, i) => n + ' = ' + vals[i]).join(', ') + ';';
    }

    run() {
      const body = [];
      for (const c of this.chunks) body.push(...this.stmts(c.body));
      const apiNames = new Set(API.map(mangle));
      const decl = new Set([...this.globals].map(mangle).concat([...this.module.used]));
      apiNames.forEach(n => decl.delete(n));
      const apiDecl = API.map(mangle).map(n => n + '=API.' + n).join(',');
      const out = ['let ' + apiDecl + ';'];
      if (decl.size) out.push('var ' + [...decl].join(', ') + ';');
      if (this.module.temps.length) out.push('let ' + this.module.temps.join(', ') + ';');
      out.push(...body);
      const exp = ['_init', '_update', '_draw', 'init', 'update', 'draw'].map(n => n + ': typeof ' + n + " === 'undefined' ? undefined : " + n).join(', ');
      out.push('return {' + exp + ", $get: (n) => { try { return eval(n); } catch (e) { return undefined; } }};");
      return out;
    }

    cond(e) {
      if (isBool(e)) return this.ex(e);
      if (e.k === 'Binop' && (e.op === 'and' || e.op === 'or')) return '(' + this.cond(e.a) + (e.op === 'and' ? ' && ' : ' || ') + this.cond(e.b) + ')';
      if (e.k === 'Unop' && e.op === 'not') return '!' + this.cond(e.e);
      if (e.k === 'Nil' || e.k === 'False') return 'false';
      if (isLiteral(e) || e.k === 'Table' || e.k === 'Function') return 'true';
      return 'L_t(' + this.ex(e) + ')';
    }

    ex(e) {
      switch (e.k) {
        case 'Nil': return 'undefined';
        case 'True': return 'true';
        case 'False': return 'false';
        case 'Number': { const s = String(e.v); return e.v < 0 ? '(' + s + ')' : s; }
        case 'String': return JSON.stringify(e.v);
        case 'Name': return this.resolve(e.v, false);
        case 'Paren': return '(' + this.ex(e.e) + ')';
        case 'Index': {
          const lib = this.libName(e); if (lib) return lib;
          if (this.isMachine(e)) return 'L_mget(' + JSON.stringify(e.key.v) + ')';
          return 'L_ix(' + this.ex(e.obj) + ', ' + this.ex(e.key) + ')';
        }
        case 'Call': {
          const fn = this.libName(e.fn) || this.ex(e.fn);
          return 'L_call(' + fn + ', ' + JSON.stringify(this.callName(e.fn)) + ')(' + e.args.map(a => this.ex(a)).join(', ') + ')';
        }
        case 'MCall': return 'L_mc(' + [this.ex(e.obj), JSON.stringify(e.name), ...e.args.map(a => this.ex(a))].join(', ') + ')';
        case 'Function': { const nm = this.fresh('L_f'); this.pre.push(...this.funcDef(nm, e)); return nm; }
        case 'Table': {
          let idx = 1; const parts = [];
          for (const it of e.items) {
            if (it.type === 'pos') parts.push('[' + (idx++) + ', ' + this.ex(it.value) + ']');
            else parts.push('[' + this.ex(it.key) + ', ' + this.ex(it.value) + ']');
          }
          return 'L_tab([' + parts.join(', ') + '])';
        }
        case 'Unop': {
          if (e.op === '-') return '(-' + this.ex(e.e) + ')';
          if (e.op === 'not') return '(!' + this.cond(e.e) + ')';
          if (e.op === '#') return 'L_len(' + this.ex(e.e) + ')';
          if (e.op === '~') return '(~' + this.ex(e.e) + ')';
          break;
        }
        case 'Binop': return this.binop(e);
      }
      this.err('unsupported expression ' + e.k, e);
    }

    callName(fn) {
      if (fn.k === 'Name') return fn.v;
      if (fn.k === 'Index' && fn.key.k === 'String') return this.callName(fn.obj) + '.' + fn.key.v;
      return '?';
    }

    binop(e) {
      const op = e.op;
      const A = () => this.ex(e.a), B = () => this.ex(e.b);
      if (op === '..') {
        const parts = []; const flat = (x) => { if (x.k === 'Binop' && x.op === '..') { flat(x.a); flat(x.b); } else parts.push(this.ex(x)); };
        flat(e); return 'L_cat(' + parts.join(', ') + ')';
      }
      if (op === 'and' || op === 'or') {
        if (isBool(e.a)) return '(' + A() + (op === 'and' ? ' && ' : ' || ') + B() + ')';
        const a = A(), b = B();
        const t = this.temp();
        return op === 'and' ? '(L_t(' + t + ' = ' + a + ') ? ' + b + ' : ' + t + ')' : '(L_t(' + t + ' = ' + a + ') ? ' + t + ' : ' + b + ')';
      }
      const map = { '==': '===', '~=': '!==', '+': '+', '-': '-', '*': '*', '/': '/', '<': '<', '>': '>', '<=': '<=', '>=': '>=', '&': '&', '|': '|', '~': '^', '<<': '<<', '>>': '>>' };
      if (op === '%') return 'L_mod(' + A() + ', ' + B() + ')';
      if (op === '//') return 'Math.floor(' + A() + ' / ' + B() + ')';
      if (op === '^') return 'Math.pow(' + A() + ', ' + B() + ')';
      if (['+', '-', '*', '/'].includes(op)) return 'L_ar' + ({ '+': 'add', '-': 'sub', '*': 'mul', '/': 'div' })[op] + '(' + A() + ', ' + B() + ')';
      if (['<', '>', '<=', '>='].includes(op)) return 'L_lt' + ({ '<': '', '>': 'g', '<=': 'e', '>=': 'ge' })[op] + '(' + A() + ', ' + B() + ')';
      if (map[op]) return '(' + A() + ' ' + map[op] + ' ' + B() + ')';
      this.err('unsupported operator ' + op, e);
    }

    funcDef(name, f) {
      const savedFunc = this.func, savedScope = this.scope, savedPre = this.pre;
      this.func = { parent: savedFunc, isModule: false, used: new Set(), gAssigned: new Set(), nonlocals: new Set(), temps: [] };
      this.scope = { parent: savedScope, vars: new Map(), func: this.func };
      this.pre = [];
      const params = f.params.map(p => this.declare(p));
      const body = this.stmts(f.body);
      const head = this.func.temps.length ? ['let ' + this.func.temps.join(', ') + ';'] : [];
      this.func = savedFunc; this.scope = savedScope; this.pre = savedPre;
      return ['function ' + name + '(' + params.join(', ') + ') {', ...this.indent(head.concat(body)), '}'];
    }

    assignTarget(t, v) {
      if (t.k === 'Name') return this.resolve(t.v, true) + ' = ' + v + ';';
      return 'L_set(' + this.ex(t.obj) + ', ' + this.ex(t.key) + ', ' + v + ');';
    }

    values(exprs, n) {
      const vals = exprs.map(x => this.ex(x));
      if (vals.length < n && exprs.length && isCall(exprs[exprs.length - 1])) {
        const k = n - vals.length + 1;
        const t = this.temp();
        this.pre.push(t + ' = L_mv(' + vals.pop() + ', ' + k + ');');
        for (let i = 0; i < k; i++) vals.push(t + '[' + i + ']');
      }
      while (vals.length < n) vals.push('undefined');
      if (vals.length > n) { for (const extra of vals.slice(n)) if (/\(/.test(extra)) this.pre.push(extra + ';'); vals.length = n; }
      return vals;
    }

    loopGuard() { return 'if (++$G.c > 5e6) L_hang();'; }

    stmt(s) {
      const P = this.pos(s);
      switch (s.k) {
        case 'Local': {
          let vals;
          if (s.exprs.length === 1 && s.names.length > 1 && isCall(s.exprs[0])) {
            const t = this.temp();
            this.pre.push(t + ' = L_mv(' + this.ex(s.exprs[0]) + ', ' + s.names.length + ');');
            vals = s.names.map((_, i) => t + '[' + i + ']');
          } else vals = this.values(s.exprs, s.names.length);
          return [P + ' ' + this.letDecl(s.names, vals)];
        }
        case 'Assign': {
          if (s.targets.length === 1 && s.exprs.length === 1 && this.isMachine(s.targets[0]))
            return [P + ' L_mset(' + JSON.stringify(s.targets[0].key.v) + ', ' + this.ex(s.exprs[0]) + ');'];
          if (s.targets.length === 1 && s.exprs.length === 1) return [P + ' ' + this.assignTarget(s.targets[0], this.ex(s.exprs[0]))];
          let vals;
          if (s.exprs.length === 1 && s.targets.length > 1 && isCall(s.exprs[0])) {
            const t = this.temp();
            this.pre.push(t + ' = L_mv(' + this.ex(s.exprs[0]) + ', ' + s.targets.length + ');');
            vals = s.targets.map((_, i) => t + '[' + i + ']');
          } else {
            vals = this.values(s.exprs, s.targets.length);
            // evaluate all values before assigning (Lua semantics: a, b = b, a)
            const ts = vals.map(v => { const t = this.temp(); this.pre.push(t + ' = ' + v + ';'); return t; });
            vals = ts;
          }
          return [P + ' ' + s.targets.map((t, i) => this.assignTarget(t, vals[i])).join(' ')];
        }
        case 'CallStat': return [P + ' ' + this.ex(s.call) + ';'];
        case 'Do': return ['{', ...this.indent(this.block(s.body)), '}'];
        case 'If': {
          const conds = s.clauses.map(c => this.cond(c.cond));
          const out = [P];
          s.clauses.forEach((c, i) => {
            out.push((i ? '} else if (' : 'if (') + conds[i] + ') {');
            out.push(...this.indent(this.block(c.body)));
          });
          if (s.orelse) { out.push('} else {'); out.push(...this.indent(this.block(s.orelse))); }
          out.push('}');
          return out;
        }
        case 'While': {
          const c = this.cond(s.cond);
          return [P, 'while (' + c + ') {', ...this.indent([this.loopGuard(), ...this.block(s.body)]), '}'];
        }
        case 'Repeat': {
          this.pushScope();
          const b = this.stmts(s.body);
          const saved = this.pre; this.pre = [];
          const c = this.cond(s.cond);
          const cl = this.pre; this.pre = saved;
          this.popScope();
          return [P, 'while (true) {', ...this.indent([this.loopGuard(), ...b, ...cl, 'if (' + c + ') break;']), '}'];
        }
        case 'NumFor': {
          const a = this.ex(s.start), b = this.ex(s.stop), st = s.step ? this.ex(s.step) : '1';
          const i = this.fresh('L_i'), e = this.fresh('L_e'), k = this.fresh('L_s');
          this.pushScope();
          const v = this.declare(s.v);
          const body = this.stmts(s.body);
          this.popScope();
          return [P, 'for (let ' + i + ' = L_num(' + a + ', "for"), ' + e + ' = L_num(' + b + ', "for"), ' + k + ' = L_num(' + st + ', "for"); ' + k + ' > 0 ? ' + i + ' <= ' + e + ' : ' + i + ' >= ' + e + '; ' + i + ' += ' + k + ') {',
            ...this.indent([this.loopGuard(), 'let ' + v + ' = ' + i + ';', ...body]), '}'];
        }
        case 'GenFor': {
          let it, kind = 'gen';
          if (s.iter.length === 1 && this.isGlobalCall(s.iter[0], 'pairs')) { kind = 'pairs'; it = 'L_pairs(' + this.ex(s.iter[0].args[0]) + ')'; }
          else if (s.iter.length === 1 && this.isGlobalCall(s.iter[0], 'ipairs')) { kind = 'ipairs'; it = 'L_ipairs(' + this.ex(s.iter[0].args[0]) + ')'; }
          else it = 'L_iter(' + s.names.length + ', ' + s.iter.map(x => this.ex(x)).join(', ') + ')';
          if (kind !== 'gen' && s.names.length > 2) this.err('pairs/ipairs loops take at most 2 variables', s);
          this.pushScope();
          const names = s.names.map(n => this.declare(n));
          const body = this.stmts(s.body);
          this.popScope();
          const pat = (kind === 'gen' && names.length === 1) ? names[0] : '[' + names.join(', ') + ']';
          return [P, 'for (let ' + pat + ' of ' + it + ') {', ...this.indent([this.loopGuard(), ...body]), '}'];
        }
        case 'Return': {
          if (this.func.isModule) this.err('return outside of a function is not supported', s);
          if (!s.exprs.length) return [P + ' return;'];
          if (s.exprs.length === 1) return [P + ' return ' + this.ex(s.exprs[0]) + ';'];
          return [P + ' return L_multi([' + s.exprs.map(x => this.ex(x)).join(', ') + ']);'];
        }
        case 'Break': return ['break;'];
        case 'LocalFunc': {
          const nm = this.fresh('L_f');
          const decl = this.letDecl([s.name], ['undefined']);
          const n = this.resolve(s.name, true);
          return [P, decl, ...this.funcDef(nm, s.func), n + ' = ' + nm + ';'];
        }
        case 'FuncStat': {
          const t = s.target;
          const nm = this.fresh('L_f');
          return [P, ...this.funcDef(nm, s.func), this.assignTarget(t, nm)];
        }
      }
      this.err('unsupported statement ' + s.k, s);
    }
  }
  function parseAll(scripts) {
    return scripts.map(s => global.LuaParser.parse(s.code, s.name));
  }

  // { code, map }: map[i] = [lua file, lua line] for Python line i (0-based) of code
  function toPythonMapped(scripts) {
    const chunks = parseAll(scripts);
    const em = new PyEmit(chunks);
    const lines = em.run(), map = [];
    let cur = null;
    for (let i = 0; i < lines.length; i++) {
      // the marker sits after the line's indentation (indent() puts spaces in front of it)
      let first = -1;
      lines[i] = lines[i].replace(/\u0001(\d+)\u0002/g, (_, k) => { if (first < 0) first = +k; return ''; });
      if (first >= 0) cur = em.posTable[first];
      map.push(cur);
    }
    return { code: lines.join('\n'), map };
  }
  function toPython(scripts) { return toPythonMapped(scripts).code; }
  function toJS(scripts) {
    const chunks = parseAll(scripts);
    const em = new JsEmit(chunks);
    const lines = em.run();
    return { code: lines.join('\n'), posTable: em.posTable };
  }

  global.Transpiler = { toPython, toPythonMapped, toJS, API, LIBS, mangle };
})(typeof window !== 'undefined' ? window : globalThis);
