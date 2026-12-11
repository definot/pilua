// PiLua - JavaScript runtime used for the in-editor preview.
// Mirrors pge.py so games behave the same in the editor and on the Pico.
(function (global) {
  'use strict';
  const MTK = Symbol('metatable');

  class LuaRuntimeError extends Error {}
  const err = (m) => { throw new LuaRuntimeError(m); };

  function typeOf(v) {
    if (v === undefined || v === null) return 'nil';
    const t = typeof v;
    if (t === 'boolean') return 'boolean';
    if (t === 'number') return 'number';
    if (t === 'string') return 'string';
    if (v instanceof Map) return 'table';
    if (t === 'function') return 'function';
    if (Array.isArray(v)) return typeOf(v[0]);
    return 'userdata';
  }
  function num2s(x) {
    if (Number.isNaN(x)) return 'nan';
    if (!Number.isFinite(x)) return x > 0 ? 'inf' : '-inf';
    if (Number.isInteger(x) && Math.abs(x) < 1e15) return String(x);
    let s = x.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
    return s === '-0' ? '0' : s;
  }
  let idc = 0; const ids = new WeakMap();
  const idOf = (o) => { if (!ids.has(o)) ids.set(o, ++idc * 16 + 0x20000000); return ids.get(o).toString(16); };
  function tostring(v) {
    const t = typeof v;
    if (t === 'string') return v;
    if (t === 'number') return num2s(v);
    if (v === undefined || v === null) return 'nil';
    if (v === true) return 'true';
    if (v === false) return 'false';
    if (v instanceof Map) return 'table: 0x' + idOf(v);
    if (Array.isArray(v)) return v.length ? tostring(v[0]) : 'nil';
    return 'function: 0x' + idOf(v);
  }
  const L_s = (v) => {
    if (typeof v === 'string') return v;
    if (typeof v === 'number') return num2s(v);
    err('attempt to concatenate a ' + typeOf(v) + ' value');
  };
  const L_len = (v) => {
    if (typeof v === 'string') return v.length;
    if (!(v instanceof Map)) err('attempt to get length of a ' + typeOf(v) + ' value');
    let n = v.size - (v.has(MTK) ? 1 : 0);
    if (n === 0) return 0;
    if (v.get(n) !== undefined) { while (v.get(n + 1) !== undefined) n++; return n; }
    let i = 0; while (v.get(i + 1) !== undefined) i++;
    return i;
  };
  function L_index(o, k) {
    let v = o.get(k);
    while (v === undefined) {
      const mt = o.get(MTK);
      if (!mt) return undefined;
      const ix = mt.get('__index');
      if (ix === undefined) return undefined;
      if (!(ix instanceof Map)) return ix(o, k);
      o = ix; v = o.get(k);
    }
    return v;
  }
  const RT = {};
  const ar = (op, f) => (a, b) => {
    if (typeof a !== 'number' || typeof b !== 'number') {
      const bad = typeof a !== 'number' ? a : b;
      err('attempt to perform arithmetic (' + op + ') on a ' + typeOf(bad) + ' value');
    }
    return f(a, b);
  };
  const cmp = (f) => (a, b) => {
    const ta = typeof a, tb = typeof b;
    if (ta === tb && (ta === 'number' || ta === 'string')) return f(a, b);
    err('attempt to compare ' + typeOf(a) + ' with ' + typeOf(b));
  };
  Object.assign(RT, {
    $G: { l: 0, c: 0 },
    L_t: (v) => v !== undefined && v !== null && v !== false,
    L_cat: (...a) => a.map(L_s).join(''),
    L_len,
    L_mod: ar('%', (a, b) => a - Math.floor(a / b) * b),
    L_aradd: ar('+', (a, b) => a + b), L_arsub: ar('-', (a, b) => a - b),
    L_armul: ar('*', (a, b) => a * b), L_ardiv: ar('/', (a, b) => a / b),
    L_lt: cmp((a, b) => a < b), L_ltg: cmp((a, b) => a > b), L_lte: cmp((a, b) => a <= b), L_ltge: cmp((a, b) => a >= b),
    L_num: (v, what) => { if (typeof v !== 'number') err("'" + what + "' value must be a number"); return v; },
    L_tab: (pairs) => { const m = new Map(); for (const [k, v] of pairs) if (v !== undefined) m.set(k, v); return m; },
    L_ix: (o, k) => {
      if (o instanceof Map) return o.get(k);
      err('attempt to index a ' + typeOf(o) + ' value' + (typeof k === 'string' ? " (field '" + k + "')" : ''));
    },
    L_set: (o, k, v) => {
      if (!(o instanceof Map)) err('attempt to index a ' + typeOf(o) + ' value' + (typeof k === 'string' ? " (field '" + k + "')" : ''));
      if (k === undefined) err('table index is nil');
      if (v === undefined) o.delete(k); else o.set(k, v);
    },
    L_call: (f, name) => {
      if (typeof f !== 'function') err("attempt to call a " + typeOf(f) + " value ('" + name + "')");
      return f;
    },
    L_mc: (o, k, ...a) => {
      let f;
      if (o instanceof Map) f = L_index(o, k);
      else if (typeof o === 'string') f = RT.string.get(k);
      else err('attempt to index a ' + typeOf(o) + " value (calling method '" + k + "')");
      if (typeof f !== 'function') err("attempt to call a nil value (method '" + k + "')");
      return f(o, ...a);
    },
    L_multi: (arr) => arr,
    L_mv: (r, n) => {
      const out = Array.isArray(r) ? r.slice(0, Math.max(n, r.length)) : [r];
      while (out.length < n) out.push(undefined);
      return out;
    },
    L_pairs: (t) => {
      if (!(t instanceof Map)) err("bad argument to 'pairs' (table expected, got " + typeOf(t) + ')');
      const out = []; for (const [k, v] of t) if (k !== MTK && v !== undefined) out.push([k, v]); return out;
    },
    L_ipairs: function* (t) {
      if (!(t instanceof Map)) err("bad argument to 'ipairs' (table expected, got " + typeOf(t) + ')');
      for (let i = 1; ; i++) { const v = t.get(i); if (v === undefined) return; yield [i, v]; }
    },
    L_iter: function* (n, f, s, c) {
      if (Array.isArray(f)) { for (const it of f) yield n === 1 ? it[0] : it; return; }
      if (typeof f !== 'function') err("attempt to call a " + typeOf(f) + " value (for iterator)");
      const args = s !== undefined || c !== undefined;
      while (true) {
        const r = args ? f(s, c) : f();
        if (Array.isArray(r)) {
          if (!r.length || r[0] === undefined) return;
          c = r[0]; yield n === 1 ? r[0] : RT.L_mv(r, n);
        } else {
          if (r === undefined) return;
          c = r; yield n === 1 ? r : RT.L_mv(r, n);
        }
      }
    },
    L_hang: () => err('this loop never ends, so the game froze. PiLua already repeats your code 30 times a second: instead of "while true do", put it inside function _draw() ... end'),
    L_mget: (k) => RT.cur.mget(k),
    L_mset: (k, v) => RT.cur.mset(k, v),
  });

  // ---- Lua stdlib subset
  const rand = () => Math.random();
  const irnd = (a, b) => { if (b === undefined) { b = a; a = 0; } a = Math.trunc(a); b = Math.trunc(b); return a + Math.floor(rand() * (b - a + 1)); };
  const unpack = (t, i = 1, j) => { if (j === undefined) j = L_len(t); const r = []; for (let k = i; k <= j; k++) r.push(t.get(k)); return r; };
  const lib = {
    math_floor: Math.floor, math_ceil: Math.ceil, math_abs: Math.abs, math_sqrt: Math.sqrt, math_sin: Math.sin,
    math_cos: Math.cos, math_tan: Math.tan, math_exp: Math.exp, math_min: Math.min, math_max: Math.max,
    math_pi: Math.PI, math_huge: Infinity, math_maxinteger: 0x7fffffff, math_mininteger: -0x80000000,
    math_atan: (y, x) => x === undefined ? Math.atan(y) : Math.atan2(y, x),
    math_log: (x, b) => b === undefined ? Math.log(x) : Math.log(x) / Math.log(b),
    math_fmod: (a, b) => a % b,
    math_tointeger: (x) => x === Math.floor(x) ? x : undefined,
    math_random: (m, n) => m === undefined ? rand() : n === undefined ? irnd(1, m) : irnd(m, n),
    math_randomseed: () => { },
    string_len: (s) => s.length,
    string_sub: (s, i = 1, j = -1) => {
      const n = s.length; i = Math.trunc(i); j = Math.trunc(j);
      if (i < 0) i = Math.max(n + i + 1, 1); else if (i === 0) i = 1;
      if (j < 0) j = n + j + 1; else if (j > n) j = n;
      return i <= j ? s.slice(i - 1, j) : '';
    },
    string_upper: (s) => s.toUpperCase(), string_lower: (s) => s.toLowerCase(),
    string_rep: (s, n, sep = '') => n > 0 ? Array(Math.trunc(n)).fill(s).join(sep) : '',
    string_reverse: (s) => [...s].reverse().join(''),
    string_format: (fmt, ...a) => {
      let i = 0;
      return fmt.replace(/%([-+ 0#]*)(\d*)(?:\.(\d+))?([dioxXfeEgGsqc%])/g, (m, flags, width, prec, conv) => {
        if (conv === '%') return '%';
        const v = a[i++];
        let s;
        switch (conv) {
          case 'd': case 'i': s = String(Math.trunc(v)); break;
          case 'x': s = Math.trunc(v).toString(16); break;
          case 'X': s = Math.trunc(v).toString(16).toUpperCase(); break;
          case 'o': s = Math.trunc(v).toString(8); break;
          case 'f': case 'F': s = Number(v).toFixed(prec === undefined ? 6 : +prec); break;
          case 'e': case 'E': s = Number(v).toExponential(prec === undefined ? 6 : +prec); if (conv === 'E') s = s.toUpperCase(); break;
          case 'g': case 'G': s = String(Number(Number(v).toPrecision(prec === undefined ? 6 : Math.max(1, +prec)))); break;
          case 'c': s = String.fromCharCode(v); break;
          default: s = tostring(v); if (prec !== undefined) s = s.slice(0, +prec);
        }
        if (flags.includes('+') && typeof v === 'number' && v >= 0 && 'dfieEgG'.includes(conv)) s = '+' + s;
        if (width && s.length < +width) {
          if (flags.includes('-')) s = s.padEnd(+width);
          else if (flags.includes('0') && conv !== 's') s = (s[0] === '-' ? '-' + s.slice(1).padStart(+width - 1, '0') : s.padStart(+width, '0'));
          else s = s.padStart(+width);
        }
        return s;
      });
    },
    string_byte: (s, i = 1) => s.charCodeAt(i - 1),
    string_char: (...c) => String.fromCharCode(...c),
    string_find: (s, p, init = 1) => { const i = s.indexOf(p, init - 1); return i < 0 ? undefined : [i + 1, i + p.length]; },
    table_insert: (t, ...a) => {
      if (a.length === 1) { t.set(L_len(t) + 1, a[0]); return; }
      const pos = a[0], v = a[1], n = L_len(t);
      for (let i = n; i >= pos; i--) t.set(i + 1, t.get(i));
      t.set(pos, v);
    },
    table_remove: (t, pos) => {
      const n = L_len(t); if (n === 0) return undefined;
      if (pos === undefined) pos = n;
      const v = t.get(pos);
      for (let i = pos; i < n; i++) t.set(i, t.get(i + 1));
      t.delete(n);
      return v;
    },
    table_concat: (t, sep = '') => { const o = []; for (let i = 1; i <= L_len(t); i++) o.push(L_s(t.get(i))); return o.join(sep); },
    table_unpack: (...a) => unpack(...a),
  };
  Object.assign(RT, lib);
  const mkLib = (prefix) => { const m = new Map(); for (const k in lib) if (k.startsWith(prefix + '_')) m.set(k.slice(prefix.length + 1), lib[k]); return m; };
  RT.math = mkLib('math'); RT.string = mkLib('string'); RT.table = mkLib('table');

  // ---- Machine: framebuffer + API for one running game
  class Machine {
    constructor(opts) {
      this.W = opts.w; this.H = opts.h;
      this.palette = opts.palette.map(h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
      this.transparent = opts.transparent;
      this.pal0 = this.palette.map(c => c.slice());   // the game's own colours (fade / pal change this.palette)
      this.dpal = Array.from({ length: 16 }, (_, i) => i);   // pal(a, b): colour a is drawn as b
      this.fadev = 0; this.fadec = 0; this.fadeGo = null;
      this.tmr = []; this.tmrN = 0; this.tw = [];         // after / every, tween
      this.shk = null; this.fl = [0, 0]; this.trn = null;  // shake, flash, transition
      this.sprites = opts.sprites; // [{name,w,h,fps,frames:[Uint8Array]}]
      // "walk" -> [i, -1] (animate), "walk.2" -> [i, 1] (frame 2; frames count from 1 in Lua)
      this.sprNames = new Map();
      this.sprites.forEach((s, i) => {
        this.sprNames.set(s.name, [i, -1]);
        s.frames.forEach((_, k) => this.sprNames.set(s.name + '.' + (k + 1), [i, k]));
      });
      this.fb = new Uint8Array(this.W * this.H);
      this.cx = 0; this.cy = 0;
      this.zoom = 1; this.zx = 0; this.zy = 0;
      this.bnow = 0; this.bprev = 0; this.keys = 0;
      this.tbtns = new Map(); this.slot = 0;
      this.slotKey = (k) => (this.slot ? 's' + this.slot + ':' : '') + tostring(k);
      this.saveAll = () => { try { return JSON.parse(localStorage.getItem('pilua-save:' + this.saveName) || '{}'); } catch (e) { return {}; } };
      // Lua tables are kept as { _t: [[key, value], ...] } (same as on the board)
      this.enc = (v) => v instanceof Map ? { _t: [...v].filter(([k]) => typeof k !== 'object').map(([k, x]) => [k, this.enc(x)]) }
        : (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') ? v : tostring(v);
      this.dec = (v) => v && typeof v === 'object' && Array.isArray(v._t) ? new Map(v._t.map(([k, x]) => [k, this.dec(x)])) : v;
      // mouse: position in game pixels; mkeys = buttons held now (bit 0 left, 1 right, 2 middle),
      // mclick = buttons that went down since the last frame (so a quick click is never missed)
      this.mx = Math.floor(this.W / 2); this.my = Math.floor(this.H / 2);
      this.mkeys = 0; this.mclick = 0; this.mnow = 0; this.mprev = 0;
      this.macc = 0; this.mwheel = 0;
      this.maps = new Map();           // maps from the map editor (load_maps)
      this.solid = new Set();          // sprite numbers (+1) that are solid
      this.scene = null; this.fol = null;
      this.parts = []; this.pdrawn = false;      // particles
      this.snd = { end: [0, 0], q: [null, null], i: [0, 0], loop: false, ctx: null, osc: [null, null], gain: [null, null] };   // sound channels
      this.sounds = new Map();         // sounds from the sound editor (load_sounds)
      this.lnk = { ch: null, inbox: [], seen: 0, ping: 0, told: false };   // two-player link (BroadcastChannel)   // scroll wheel: steps collected since the last frame / this frame's steps
      this.t0 = performance.now();
      this.log = opts.log || console.log;
      this.onHw = opts.onHw || (() => { });
      this.saveName = opts.saveName || 'game';   // save_data / load_data storage name
      this.hw = { clock_speed: opts.clock || 125, led: false, backlight: 100 };
      this.told = new Set();
      this.api = this.buildApi();
      RT.cur = this;
    }
    px(x, y, c) { if (x >= 0 && y >= 0 && x < this.W && y < this.H) this.fb[y * this.W + x] = c; }
    hline(x0, x1, y, c) { if (y < 0 || y >= this.H) return; if (x0 > x1) [x0, x1] = [x1, x0]; x0 = Math.max(0, x0); x1 = Math.min(this.W - 1, x1); for (let x = x0; x <= x1; x++) this.fb[y * this.W + x] = c; }
    fillRect(x, y, w, h, c) { for (let j = 0; j < h; j++) this.hline(x, x + w - 1, y + j, c); }
    ellipse(cx, cy, r, c, fill) {
      // midpoint circle (same family of algorithm as framebuf.ellipse)
      if (r <= 0) { this.px(cx, cy, c); return; }
      let x = r, y = 0, d = 1 - r;
      const plot = (a, b) => {
        if (fill) { this.hline(cx - a, cx + a, cy + b, c); this.hline(cx - a, cx + a, cy - b, c); }
        else { this.px(cx + a, cy + b, c); this.px(cx - a, cy + b, c); this.px(cx + a, cy - b, c); this.px(cx - a, cy - b, c); }
      };
      while (x >= y) {
        plot(x, y); plot(y, x);
        y++;
        if (d < 0) d += 2 * y + 1; else { x--; d += 2 * (y - x) + 1; }
      }
    }
    buildApi() {
      const M = this, F = Math.floor;
      const col = (c, d = 7) => M.dpal[(c === undefined ? d : Math.trunc(c)) & 15];
      const bi = (i) => typeof i === 'string' ? ({ left: 0, right: 1, up: 2, down: 3, a: 4, b: 5, x: 6, y: 7, bootsel: 8 })[i] ?? 99 : Math.trunc(i);
      // mouse buttons: "left" "right" "middle", or 1 2 3; nothing = left
      const mbi = (b) => b === undefined ? 0 : typeof b === 'string' ? ({ left: 0, right: 1, middle: 2 })[b] ?? 99 : Math.trunc(b) - 1;
      const sprRef = (n) => {
        const r = typeof n === 'string' ? M.sprNames.get(n) : [Math.trunc(n), -1];
        if (r === undefined || !M.sprites[r[0]]) err('unknown sprite ' + tostring(n));
        return r;
      };
      const sprIndex = (n) => sprRef(n)[0];
      const api = {
        SCREEN_W: M.W, SCREEN_H: M.H,
        cls: (c = 0) => M.fb.fill(col(c, 0)),
        camera: (x = 0, y = 0) => { M.cx = F(x); M.cy = F(y); },
        zoom: (z = 1, x, y) => {
          M.zoom = Math.max(1, Math.min(4, Number(z) || 1));
          if (x !== undefined) { M.zx = F(x) - M.cx; M.zy = F(y) - M.cy; }
        },
        pset: (x, y, c) => M.px(F(x) - M.cx, F(y) - M.cy, col(c)),
        pget: (x, y) => { x = F(x) - M.cx; y = F(y) - M.cy; return (x >= 0 && y >= 0 && x < M.W && y < M.H) ? M.fb[y * M.W + x] : 0; },
        line: (x0, y0, x1, y1, c) => {
          x0 = F(x0) - M.cx; y0 = F(y0) - M.cy; x1 = F(x1) - M.cx; y1 = F(y1) - M.cy; c = col(c);
          const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
          let e = dx + dy, guard = 0;
          while (guard++ < 10000) { M.px(x0, y0, c); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
        },
        rect: (x, y, w, h, c) => {
          x = F(x) - M.cx; y = F(y) - M.cy; w = F(w); h = F(h); c = col(c);
          if (w < 1 || h < 1) return;
          M.hline(x, x + w - 1, y, c); M.hline(x, x + w - 1, y + h - 1, c);
          for (let j = y; j < y + h; j++) { M.px(x, j, c); M.px(x + w - 1, j, c); }
        },
        rectfill: (x, y, w, h, c) => M.fillRect(F(x) - M.cx, F(y) - M.cy, F(w), F(h), col(c)),
        circ: (x, y, r, c) => M.ellipse(F(x) - M.cx, F(y) - M.cy, F(r), col(c), false),
        circfill: (x, y, r, c) => M.ellipse(F(x) - M.cx, F(y) - M.cy, F(r), col(c), true),
        print_: (s, x = 0, y = 0, c, scale = 1) => {
          s = tostring(s); c = col(c);
          const k = Math.max(1, Math.trunc(Number(scale) || 1));
          x = F(x) - M.cx; y = F(y) - M.cy; const x0 = x;
          const font = global.PFFont.table;
          for (const ch of s) {
            const o = ch.charCodeAt(0);
            if (o === 10) { x = x0; y += 6 * k; continue; }
            if (o > 32 && o < 127) {
              const g = font[o - 32];
              for (let r = 0; r < 5; r++) for (let b = 0; b < 3; b++) if (g[r] & (4 >> b)) {
                if (k === 1) M.px(x + b, y + r, c); else M.fillRect(x + b * k, y + r * k, k, k, c);
              }
            }
            x += 4 * k;
          }
        },
        // save_data / load_data: on the Pico a file on its flash; here the browser's storage
        save_data: (k, v) => {
          const key = 'pilua-save:' + M.saveName;
          let d = {};
          try { d = JSON.parse(localStorage.getItem(key) || '{}'); } catch (e) { }
          d[M.slotKey(k)] = M.enc(v);
          try { localStorage.setItem(key, JSON.stringify(d)); } catch (e) { }
        },
        load_data: (k, def) => {
          let d = {};
          try { d = JSON.parse(localStorage.getItem('pilua-save:' + M.saveName) || '{}'); } catch (e) { }
          const v = d[M.slotKey(k)];
          return v === undefined || v === null ? def : M.dec(v);
        },
        // save slots: save_slot(2) makes save_data / load_data use slot 2 (save_slot() = no slot)
        save_slot: (n = 0) => { M.slot = F(n || 0); },
        slot_used: (n) => Object.keys(M.saveAll()).some(k => k.startsWith('s' + F(n) + ':')),
        clear_slot: (n) => {
          const d = M.saveAll();
          for (const k of Object.keys(d)) if (k.startsWith('s' + F(n) + ':')) delete d[k];
          try { localStorage.setItem('pilua-save:' + M.saveName, JSON.stringify(d)); } catch (e) { }
        },
        // high scores: a top 10 kept with the save data
        add_score: (name, score) => {
          const l = M.hsLoad(); score = typeof score === 'number' ? score : 0;
          let i = 0; while (i < l.length && l[i][1] >= score) i++;
          if (i >= 10) return undefined;
          l.splice(i, 0, [tostring(name).slice(0, 8), score]);
          M.hsSave(l.slice(0, 10)); return i + 1;
        },
        is_high_score: (score) => { const l = M.hsLoad(); return score > 0 && (l.length < 10 || score > l[l.length - 1][1]); },
        high_scores: () => { const t = new Map(); M.hsLoad().forEach((e, i) => t.set(i + 1, new Map([['name', e[0]], ['score', e[1]]]))); return t; },
        clear_scores: () => M.hsSave([]),
        draw_scores: (x = 0, y = 0, c = 7, n = 10) => {
          const l = M.hsLoad();
          for (let i = 0; i < Math.min(F(n), 10); i++) {
            const [nm, sc] = i < l.length ? [l[i][0], tostring(l[i][1])] : ['---', '0'];
            const s = String(i + 1).padStart(2) + ' ' + (nm + '   ').slice(0, Math.max(3, nm.length)) + ' '.repeat(Math.max(1, 8 - sc.length)) + sc;
            api.print_(s, x, y + i * 8, c);
          }
        },
        // name_entry(x, y, c): three letters, arcade style; gives the name when A is pressed on the last one
        name_entry: (x = 0, y = 0, c = 7) => {
          const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ';
          if (!M.ne) M.ne = { ch: [...(M.neLast || 'AAA').slice(0, 3)].map(k => Math.max(0, ABC.indexOf(k))), pos: 0 };
          const e = M.ne, n = ABC.length;
          if (api.btnp(2)) e.ch[e.pos] = (e.ch[e.pos] + 1) % n;
          if (api.btnp(3)) e.ch[e.pos] = (e.ch[e.pos] + n - 1) % n;
          if (api.btnp(0) || api.btnp(5)) e.pos = Math.max(0, e.pos - 1);
          if (api.btnp(1)) e.pos = Math.min(2, e.pos + 1);
          let done = false;
          if (api.btnp(4)) { if (e.pos === 2) done = true; else e.pos++; }
          for (let i = 0; i < 3; i++) {
            api.print_(ABC[e.ch[i]], x + i * 12, y, c, 2);
            if (i === e.pos && F(performance.now() / 250) % 2 === 0) api.rectfill(x + i * 12, y + 12, 8, 2, c);
          }
          if (!done) return undefined;
          M.ne = null; M.neLast = e.ch.map(k => ABC[k]).join('');
          return M.neLast.trim() || '???';
        },
        _hsinit: (() => {
          M.hsLoad = () => {
            let d = {}; try { d = JSON.parse(localStorage.getItem('pilua-save:' + M.saveName) || '{}'); } catch (e) { }
            return Array.isArray(d._scores) ? d._scores.map(e => [String(e[0]), Number(e[1])]) : [];
          };
          M.hsSave = (l) => {
            const key = 'pilua-save:' + M.saveName; let d = {};
            try { d = JSON.parse(localStorage.getItem(key) || '{}'); } catch (e) { }
            d._scores = l; try { localStorage.setItem(key, JSON.stringify(d)); } catch (e) { }
          };
        })(),
        // the RGB LED on boards like the YD-RP2040: neopixel(colour), neopixel(r, g, b), neopixel() = off
        neopixel: (r, g, b) => {
          let c = [0, 0, 0];
          if (g !== undefined && g !== null) c = [r, g, b].map(v => Math.max(0, Math.min(255, Math.trunc(Number(v) || 0))));
          else if (r !== undefined && r !== null && r !== false && Number(r) >= 0) c = M.palette[Math.trunc(r) & 15];
          const key = c.join(',');
          if (key !== M.npKey) { M.npKey = key; M.onHw('neopixel', key === '0,0,0' ? null : 'rgb(' + key + ')'); }
        },
        textw: (s, scale = 1) => tostring(s).length * 4 * Math.max(1, Math.trunc(Number(scale) || 1)),
        spr: (n, x, y, fx, fy) => {
          const [si, fk] = sprRef(n), s = M.sprites[si], nf = s.frames.length;
          (M.last || (M.last = []))[si] = [x, y, (fx !== undefined && fx !== false ? 1 : 0) | (fy !== undefined && fy !== false ? 2 : 0)];
          // no frame given: animate at the sprite's fps, timed from game start
          const px = s.frames[fk >= 0 ? fk : nf === 1 ? 0 : F((performance.now() - M.t0) * s.fps / 1000) % nf];
          x = F(x) - M.cx; y = F(y) - M.cy;
          const flx = fx !== undefined && fx !== false, fly = fy !== undefined && fy !== false;
          const tr = M.transparent;
          for (let j = 0; j < s.h; j++) {
            const yy = y + j; if (yy < 0 || yy >= M.H) continue;
            const sj = fly ? s.h - 1 - j : j;
            for (let i = 0; i < s.w; i++) {
              const xx = x + i; if (xx < 0 || xx >= M.W) continue;
              const c = px[sj * s.w + (flx ? s.w - 1 - i : i)];
              if (c !== tr) M.fb[yy * M.W + xx] = M.dpal[c];
            }
          }
        },
        // spr_rot(n, x, y, angle, scale): turned clockwise by angle degrees around its middle (same steps as the board)
        spr_rot: (n, x, y, ang = 0, scale = 1) => {
          const [si, fk] = sprRef(n), s = M.sprites[si], nf = s.frames.length, w = s.w, h = s.h;
          const px = s.frames[fk >= 0 ? fk : nf === 1 ? 0 : F((performance.now() - M.t0) * s.fps / 1000) % nf];
          scale = Number(scale); if (!(scale > 0)) return;
          const st = ((F(Number(ang || 0) * 128 / 360 + 0.5) % 128) + 128) % 128, a = st * 2 * Math.PI / 128;
          const sq = F(scale * 16 + 0.5) / 16; if (sq <= 0) return;
          const r = Math.min(160, Math.ceil(Math.sqrt(w * w + h * h) * sq / 2) + 1), d = 2 * r + 2;
          const bx = F(w / 2) - r, by = F(h / 2) - r, ca = Math.cos(a) / sq, sa = Math.sin(a) / sq, tr = M.transparent;
          const ox = F(x) + bx - M.cx, oy = F(y) + by - M.cy;
          for (let j = 0; j < d; j++) {
            const yy = oy + j; if (yy < 0 || yy >= M.H) continue;
            const dy = by + j + 0.5 - h / 2, u0 = dy * sa + w / 2, v0 = dy * ca + h / 2;
            for (let i = 0; i < d; i++) {
              const xx = ox + i; if (xx < 0 || xx >= M.W) continue;
              const dx = bx + i + 0.5 - w / 2, u = dx * ca + u0, v = v0 - dx * sa;
              if (u >= 0 && u < w && v >= 0 && v < h) { const c = px[F(v) * w + F(u)]; if (c !== tr) M.fb[yy * M.W + xx] = M.dpal[c]; }
            }
          }
        },
        spr_scale: (n, x, y, scale = 1) => api.spr_rot(n, x, y, 0, scale),
        // touching("player", px, py, "coin", cx, cy): true when the two sprites' boxes overlap
        // (also: touching("player", "coin"), touching("player", x, y), touching("player", px, py, "coin"),
        //  touching("player", px, py, x, y); see pge.py) - each sprite's hitbox, or the whole sprite
        touching: (a, b, c, d, e, f) => {
          const box = (n, x, y, fl = 0) => {
            const s = M.sprites[sprIndex(n)], h = s.hit;
            if (!h) return [x, y, s.w, s.h];
            return [x + (fl & 1 ? s.w - h[0] - h[2] : h[0]), y + (fl & 2 ? s.h - h[1] - h[3] : h[1]), h[2], h[3]];
          };
          const lbox = (n) => { const p = (M.last || [])[sprIndex(n)]; return p ? box(n, p[0], p[1], p[2]) : null; };
          const over = (A, B) => !!(A && B) && A[0] < B[0] + B[2] && B[0] < A[0] + A[2] && A[1] < B[1] + B[3] && B[1] < A[1] + A[3];
          const inb = (A, x, y) => !!A && A[0] <= x && x < A[0] + A[2] && A[1] <= y && y < A[1] + A[3];
          const no = (v) => v === undefined || v === null;
          if (no(c)) return over(lbox(a), lbox(b));
          if (no(d)) return inb(lbox(a), b, c);
          const A = box(a, b, c);
          if (no(e)) {
            // touching("player", px, py, "level1"): on a solid tile of that map
            const m = M.maps && M.maps.get(d);
            if (m) return !!M.hitBox(m, A[0], A[1], A[0] + A[2], A[1] + A[3]);
            return over(A, lbox(d));
          }
          if (no(f) && typeof d !== 'string') return inb(A, d, e);
          return over(A, box(d, e, f));
        },
        hitbox: (n) => { const s = M.sprites[sprIndex(n)]; return s.hit ? s.hit.slice() : [0, 0, s.w, s.h]; },
        // sound (in the preview: through the computer's speakers)
        beep: (note, ms = 150, vol = 50) => M.sndBeep(note, ms, vol),
        tune: (notes, ms = 150, vol = 50) => M.sndTune(tostring(notes), ms, vol),
        load_sounds: (lst) => {
          for (let i = 1; ; i++) {
            const s = lst.get(i); if (s === undefined) break;
            const wv = { triangle: 1, saw: 2, noise: 3 }[s.get('wave')] || 0;
            M.sounds.set(s.get('name'), M.sndNotes(s.get('notes'), s.get('ms') || 120, s.get('vol') || 50).map(n => [n[0], n[1], n[2], wv]));
          }
        },
        sfx: (name) => M.sndPlay(0, name === undefined || name === null || name === false ? null : M.sound(name)),
        music: (name, loop) => { M.snd.loop = loop !== false; M.sndPlay(1, name === undefined || name === null || name === false ? null : M.sound(name)); },
        link_send: (v) => { const ch = M.linkOpen(); if (ch) ch.postMessage(JSON.stringify(M.linkOut(v))); },
        link_recv: () => { M.linkOpen(); return M.lnk.inbox.length ? M.lnk.inbox.shift() : undefined; },
        link_connected: () => { M.linkOpen(); return M.lnk.seen > 0 && performance.now() - M.lnk.seen < 1500; },
        // ESP-01 Wi-Fi module: only on the board. In the preview nobody is connected and wifi_send goes to the console
        wifi_ready: () => true,
        wifi_clients: () => 0,
        wifi_recv: () => { M.once('wifi', '(preview) wifi: the ESP-01 works on the board only: wifi_recv() gives nil here, wifi_send() shows in this console'); return undefined; },
        wifi_send: (v) => { M.log('wifi> ' + tostring(v)); },
        // tilt sensor / joystick / vibration: in the preview the mouse is the tilt (how far it is from the
        // middle of the screen; a phone's own tilt on an exported web page), the arrow keys are the joystick
        tilt: () => {
          if (M.devTilt) return [M.devTilt[0], M.devTilt[1]];
          const c = (v) => Math.max(-1, Math.min(1, v));
          return [c((M.mx - M.W / 2) / (M.W / 2)), c((M.my - M.H / 2) / (M.H / 2))];
        },
        joystick: () => [((M.bnow >> 1) & 1) - (M.bnow & 1), ((M.bnow >> 3) & 1) - ((M.bnow >> 2) & 1)],
        vibrate: (ms = 100) => { try { if (navigator.vibrate) navigator.vibrate(ms > 0 ? Math.trunc(ms) : 0); } catch (e) { } },
        sound_playing: (ch) => ch === 'music' ? M.snd.end[1] !== 0 : M.snd.end[0] !== 0,
        // particles: a burst of dots that fly out, fall and fade (moved and drawn at the end of the frame)
        particles: (x, y, c = 7, n = 12, speed = 2, life = 20) => {
          for (let i = 0; i < Math.floor(n); i++) {
            if (M.parts.length >= 240) break;
            const a = rand() * 6.2832, s = (0.3 + rand() * 0.7) * speed, l = Math.floor(life * (0.6 + rand() * 0.6)) + 1;
            M.parts.push([x, y, Math.cos(a) * s, Math.sin(a) * s - speed * 0.3, l, l, F(c) & 15, M.cx, M.cy]);
          }
        },
        draw_particles: () => { M.pdrawn = true; if (M.parts.length) M.pstep(true); },
        _pinit: (() => {
          M.pstep = (world) => {
            const keep = [];
            for (const p of M.parts) {
              p[0] += p[2]; p[1] += p[3]; p[3] += 0.12; p[2] *= 0.97; p[4]--;
              if (p[4] <= 0) continue;
              keep.push(p);
              const x = Math.floor(p[0]) - (world ? M.cx : p[7]), y = Math.floor(p[1]) - (world ? M.cy : p[8]);
              if (p[4] * 2 > p[5]) M.fillRect(x, y, 2, 2, col(p[6])); else M.px(x, y, col(p[6]));
            }
            M.parts = keep;
          };
          M.endFrame = () => { if (M.parts.length && !M.pdrawn) M.pstep(false); M.pdrawn = false; M.fxPost(); };
        })(),
        // ---- palette swaps and fades (the same rules as on the board)
        pal: (a, b) => {
          if (a === undefined || a === null) for (let i = 0; i < 16; i++) M.dpal[i] = i;
          else M.dpal[Math.trunc(a) & 15] = Math.trunc(b === undefined || b === null ? a : b) & 15;
        },
        fade: (v = 1, sec = 0, c = 0) => {
          M.fadec = Math.trunc(c) & 15; v = Math.max(0, Math.min(1, Number(v)));
          if (sec > 0) M.fadeGo = [M.fadev, v, performance.now(), sec * 1000];
          else { M.fadeGo = null; M.fadev = v; M.palApply(); }
        },
        // ---- timers and tweens
        after: (sec, fn) => M.timer(sec, fn, false),
        every: (sec, fn) => M.timer(sec, fn, true),
        cancel: (n) => { if (n === undefined || n === null) M.tmr = []; else M.tmr = M.tmr.filter(t => t[0] !== n); },
        tween: (t, k, to, sec = 0.5, ease = 'out', done) => {
          M.tw = M.tw.filter(w => !(w[0] === t && w[1] === k));
          const a = t.get(k);
          M.tw.push([t, k, typeof a === 'number' ? a : 0, to, performance.now(), Math.max(1, sec * 1000), ease || 'out', done]);
        },
        tweening: (t, k) => M.tw.some(w => (t === undefined || t === null || w[0] === t) && (k === undefined || k === null || w[1] === k)),
        // ---- screen effects
        shake: (s = 2, sec = 0.3) => { M.shk = [Number(s), performance.now(), Math.max(1, sec * 1000)]; },
        flash: (c = 7, frames = 1) => { M.fl = [Math.trunc(c) & 15, Math.max(1, Math.trunc(frames))]; },
        transition: (kind = 'fade', sec = 0.6, then) => { M.trn = [String(kind), performance.now(), Math.max(2, sec * 1000), then, false]; },
        _fxinit: (() => {
          M.palApply = () => {
            const k = M.fadev, t = M.pal0[M.fadec];
            for (let i = 0; i < 16; i++) { const c = M.pal0[i]; for (let j = 0; j < 3; j++) M.palette[i][j] = Math.round(c[j] + (t[j] - c[j]) * k); }
          };
          M.timer = (sec, fn, rep) => { const ms = Math.max(1, sec * 1000); M.tmr.push([++M.tmrN, performance.now() + ms, rep ? ms : 0, fn]); return M.tmrN; };
          const ease = (e, p) => {
            switch (e) {
              case 'linear': return p;
              case 'in': return p * p;
              case 'inout': return p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p);
              case 'back': { const q = p - 1; return 1 + 2.70158 * q * q * q + 1.70158 * q * q; }
              case 'elastic': return p <= 0 || p >= 1 ? p : Math.pow(2, -10 * p) * Math.sin((p * 10 - 0.75) * 2.0944) + 1;
              case 'bounce':
                if (p < 1 / 2.75) return 7.5625 * p * p;
                if (p < 2 / 2.75) { p -= 1.5 / 2.75; return 7.5625 * p * p + 0.75; }
                if (p < 2.5 / 2.75) { p -= 2.25 / 2.75; return 7.5625 * p * p + 0.9375; }
                p -= 2.625 / 2.75; return 7.5625 * p * p + 0.984375;
              default: return 1 - (1 - p) * (1 - p);
            }
          };
          M.fxTick = () => {
            const now = performance.now();
            for (const t of M.tmr.slice()) {
              if (now >= t[1] && M.tmr.includes(t)) {
                if (t[2]) { t[1] += t[2]; if (now >= t[1]) t[1] = now + t[2]; } else M.tmr = M.tmr.filter(x => x !== t);
                t[3]();
              }
            }
            for (const w of M.tw.slice()) {
              const p = Math.min(1, (now - w[4]) / w[5]);
              w[0].set(w[1], p >= 1 ? w[3] : w[2] + (w[3] - w[2]) * ease(w[6], p));
              if (p >= 1) { M.tw = M.tw.filter(x => x !== w); if (w[7]) w[7](); }
            }
            if (M.fadeGo) {
              const [a, b, t0, ms] = M.fadeGo, p = Math.min(1, (now - t0) / ms);
              M.fadev = a + (b - a) * p; if (p >= 1) M.fadeGo = null; M.palApply();
            }
            if (M.trn) {
              const T = M.trn, p = (now - T[1]) / T[2];
              if (p >= 0.5 && !T[4]) {
                T[4] = true;
                if (typeof T[3] === 'function') T[3]();
                else if (T[3] !== undefined && T[3] !== null && T[3] !== false) api.scene(T[3]);
              }
              if (T[0] === 'fade') { M.fadev = Math.min(1, Math.max(0, 1 - Math.abs(1 - 2 * p))); M.palApply(); }
              if (p >= 1) { if (T[0] === 'fade') { M.fadev = 0; M.palApply(); } M.trn = null; }
            }
          };
          M.fxPost = () => {
            const W = M.W, H = M.H, fb = M.fb;
            if (M.trn && M.trn[0] !== 'fade') {
              const p = Math.min(1, (performance.now() - M.trn[1]) / M.trn[2]), k = 1 - Math.abs(1 - 2 * p);
              if (M.trn[0] === 'bars') { const bh = Math.ceil(H / 8); for (let i = 0; i < 8; i++) M.fillRect(0, i * bh, W, Math.ceil(bh * k - 0.01), 0); }
              else if (p < 0.5) M.fillRect(0, 0, Math.ceil(W * k - 0.01), H, 0);
              else { const x = Math.trunc(W * (1 - k)); M.fillRect(x, 0, W - x, H, 0); }
            }
            if (M.shk) {
              const [s, t0, ms] = M.shk, e = performance.now() - t0;
              if (e >= ms) M.shk = null;
              else {
                const a = Math.round(s * (1 - e / ms));
                if (a > 0) {
                  const dx = Math.floor(Math.random() * (2 * a + 1)) - a, dy = Math.floor(Math.random() * (2 * a + 1)) - a;
                  const old = fb.slice(), bg = M.dpal[0];
                  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
                    const sx = x - dx, sy = y - dy;
                    fb[y * W + x] = sx >= 0 && sy >= 0 && sx < W && sy < H ? old[sy * W + sx] : bg;
                  }
                }
              }
            }
            if (M.fl[1] > 0) { M.fl[1]--; fb.fill(M.fl[0]); }
          };
        })(),
        // solid tiles, move_and_collide, follow, scene (the same rules as on the Pico)
        solid_at: (name, x, y) => { const m = M.maps.get(name); if (!m) err('unknown map ' + tostring(name)); return M.hitBox(m, x, y, x + 1, y + 1); },
        move_and_collide: (name, x, y, dx, dy, bw, bh) => {
          const m = M.maps.get(name); if (!m) err('unknown map ' + tostring(name));
          const t = m.t; bw = bw === undefined ? t : bw; bh = bh === undefined ? t : bh;
          let hx = false, hy = false;
          if (dx) {
            const n = Math.floor(Math.abs(dx) / (t / 2)) + 1, s = dx / n;
            for (let i = 0; i < n; i++) {
              const nx = x + s;
              if (M.hitBox(m, nx, y, nx + bw, y + bh)) { hx = true; x = s > 0 ? F((nx + bw) / t) * t - bw : (F(nx / t) + 1) * t; break; }
              x = nx;
            }
          }
          if (dy) {
            const n = Math.floor(Math.abs(dy) / (t / 2)) + 1, s = dy / n;
            for (let i = 0; i < n; i++) {
              const ny = y + s;
              if (M.hitBox(m, x, ny, x + bw, ny + bh)) { hy = true; y = s > 0 ? F((ny + bh) / t) * t - bh : (F(ny / t) + 1) * t; break; }
              y = ny;
            }
          }
          return [x, y, hx, hy];
        },
        follow: (x, y, smooth = 0.15, name) => {
          let tx = x - M.W / 2, ty = y - M.H / 2;
          if (name !== undefined && name !== null) {
            const m = M.maps.get(name); if (!m) err('unknown map ' + tostring(name));
            tx = Math.max(0, Math.min(tx, m.w * m.t - M.W)); ty = Math.max(0, Math.min(ty, m.h * m.t - M.H));
          }
          if (!M.fol) M.fol = [tx, ty]; else { M.fol[0] += (tx - M.fol[0]) * smooth; M.fol[1] += (ty - M.fol[1]) * smooth; }
          M.cx = F(M.fol[0]); M.cy = F(M.fol[1]);
        },
        scene: (name) => { M.scene = (name === undefined || name === null || name === false) ? null : String(name); },
        // maps from the map editor
        load_maps: (lst, solid) => {
          if (solid) for (const n of tostring(solid).split(',')) { const r = M.sprNames.get(n); if (r) M.solid.add(r[0] + 1); }
          for (let i = 1; ; i++) {
            const m = lst.get(i); if (m === undefined) break;
            const unhex = (hex) => { const b = new Uint8Array(hex.length / 2); for (let k = 0; k < b.length; k++) b[k] = parseInt(hex.substr(k * 2, 2), 16); return b; };
            const fr = m.get('front');
            M.maps.set(m.get('name'), { w: m.get('w'), h: m.get('h'), t: m.get('t'), cells: unhex(m.get('cells')), front: fr ? unhex(fr) : null });
          }
        },
        map_: (name, x = 0, y = 0, layer) => {
          const m = M.maps.get(name); if (!m) err('unknown map ' + tostring(name));
          const cells = layer === 'front' ? m.front : m.cells; if (!cells) return;
          x = F(x); y = F(y);
          const c0 = Math.max(0, F((M.cx - x) / m.t)), c1 = Math.min(m.w, F((M.cx - x + M.W) / m.t) + 1);
          const r0 = Math.max(0, F((M.cy - y) / m.t)), r1 = Math.min(m.h, F((M.cy - y + M.H) / m.t) + 1);
          for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) {
            const v = cells[r * m.w + c]; if (v) api.spr(v - 1, x + c * m.t, y + r * m.t);
          }
        },
        tile_at: (name, px, py) => {
          const m = M.maps.get(name); if (!m) err('unknown map ' + tostring(name));
          const c = F(px / m.t), r = F(py / m.t);
          if (c < 0 || r < 0 || c >= m.w || r >= m.h) return undefined;
          const v = m.cells[r * m.w + c];
          return v ? M.sprites[v - 1].name : undefined;
        },
        set_tile: (name, px, py, s) => {
          const m = M.maps.get(name); if (!m) err('unknown map ' + tostring(name));
          const c = F(px / m.t), r = F(py / m.t);
          if (c >= 0 && r >= 0 && c < m.w && r < m.h) m.cells[r * m.w + c] = (s === undefined || s === null || s === false) ? 0 : sprIndex(s) + 1;
        },
        sprsize: (n) => { const s = M.sprites[sprIndex(n)]; return [s.w, s.h]; },
        sprframes: (n) => M.sprites[sprIndex(n)].frames.length,
        btn: (i) => i === undefined ? M.bnow : ((M.bnow >> bi(i)) & 1) === 1,
        btnp: (i) => { const m = 1 << bi(i); return (M.bnow & m) !== 0 && (M.bprev & m) === 0; },
        button: (i) => api.btn(i),
        button_pressed: (i) => api.btnp(i),
        draw_mouse: (c) => {                 // the arrow pointer (same shape as on the Pico)
          const mx = Math.floor(M.mx), my = Math.floor(M.my);
          for (let k = 0; k < 9; k++) M.fillRect(mx - 1, my + k - 1, k >= 7 ? 3 : Math.min(k, 5) + 3, 2, col(0));
          for (let k = 0; k < 8; k++) M.fillRect(mx, my + k, k >= 6 ? 1 : Math.min(k, 4) + 1, 1, col(7));
          M.px(mx, my, col(c === undefined ? 7 : c));
        },
        // (M.mused: the game has asked about the mouse - the editor shows that under the preview)
        mouse_x: () => { M.mused = true; return M.mx; },
        mouse_y: () => { M.mused = true; return M.my; },
        mouse_button: (b) => { M.mused = true; return ((M.mnow >> mbi(b)) & 1) === 1; },
        mouse_pressed: (b) => { M.mused = true; const m = 1 << mbi(b); return (M.mnow & m) !== 0 && (M.mprev & m) === 0; },
        mouse_wheel: () => { M.mused = true; return M.mwheel; },
        // touchscreen: in the preview the mouse / a finger / a pen on the game is the touch
        touch: () => { M.mused = true; return [Math.floor(M.mx), Math.floor(M.my), (M.mnow & 1) === 1]; },
        // touch_button("a", x, y, w, h, [label]): a button on the screen; touching it (the mouse here) presses that button
        touch_button: (name, x, y, w, h, label, c = 5) => {
          x = F(x); y = F(y); w = F(w); h = F(h);
          M.tbtns.set(name, [x, y, w, h]);
          const on = ((M.bnow >> bi(name)) & 1) === 1;
          const cx = M.cx, cy = M.cy; M.cx = 0; M.cy = 0;
          api.rectfill(x, y, w, h, on ? 6 : c); api.rect(x, y, w, h, 7);
          const t = tostring(label === undefined || label === null ? name : label).toUpperCase();
          api.print_(t, x + Math.floor((w - api.textw(t)) / 2), y + Math.floor((h - 5) / 2), on ? 0 : 7);
          M.cx = cx; M.cy = cy;
          return on;
        },
        touch_calibrate: () => true,   // the board shows 4 crosses to tap; the preview needs none
        touch_raw: () => (M.mnow & 1) ? [Math.round(M.mx * 4095 / M.W), Math.round(M.my * 4095 / M.H), 500] : [null, null, 0],
        rnd: (n = 1) => {
          if (n instanceof Map) { const k = L_len(n); return k ? n.get(Math.floor(rand() * k) + 1) : undefined; }
          return rand() * n;
        },
        irnd,
        flr: Math.floor, ceil: Math.ceil, abs_: Math.abs, min_: Math.min, max_: Math.max,
        mid: (a, b, c) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c)),
        sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, atan2: Math.atan2,
        sgn: (v) => v > 0 ? 1 : v < 0 ? -1 : 0,
        clamp: (v, lo, hi) => v < lo ? lo : v > hi ? hi : v,
        dist: (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1),
        // lerp(a, b, t): a fraction t of the way from a to b.  z = lerp(z, target, 0.1) each frame = smooth glide
        lerp: (a, b, t) => a + (b - a) * t,
        // near(a, b, range): true when a is within range of b (what  a +/- range b  turns into)
        near: (a, b, r) => Math.abs(a - b) <= r,
        // move_towards(x, y, tx, ty, speed) -> new x, new y   /   move_towards(v, target, speed) -> new v
        move_towards: (x, y, tx, ty, speed) => {
          if (ty === undefined) { const step = Math.abs(tx); return Math.abs(y - x) <= step ? y : y > x ? x + step : x - step; }
          const dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy);
          if (d <= speed || d === 0) return [tx, ty];
          return [x + dx / d * speed, y + dy / d * speed];
        },
        collide: (ax, ay, aw, ah, bx, by, bw, bh) => ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah,
        time: () => (performance.now() - M.t0) / 1000,
        log: (...a) => M.log(a.map(tostring).join(' ')),
        tostring,
        tonumber: (v, base) => {
          if (typeof v === 'number') return v;
          if (typeof v !== 'string') return undefined;
          const s = v.trim();
          if (base !== undefined) { const n = parseInt(s, base); return Number.isNaN(n) ? undefined : n; }
          if (/^-?0[xX][0-9a-fA-F]+$/.test(s)) return parseInt(s, 16);
          if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return parseFloat(s);
          return undefined;
        },
        type_: typeOf,
        pairs: (t) => RT.L_pairs(t),
        ipairs: (t) => [...RT.L_ipairs(t)],
        setmetatable: (t, mt) => { if (mt === undefined) t.delete(MTK); else t.set(MTK, mt); return t; },
        getmetatable: (t) => t instanceof Map ? t.get(MTK) : undefined,
        unpack,
        error: (m = 'error') => err(tostring(m)),
        assert_: (v, m = 'assertion failed!') => { if (v === undefined || v === false || v === null) err(tostring(m)); return v; },
        pcall: (f, ...a) => {
          try { const r = f(...a); return Array.isArray(r) ? [true, ...r] : [true, r]; }
          catch (e) { if (e instanceof RangeError) return [false, 'stack overflow']; return [false, e.message]; }
        },
        math: RT.math, string: RT.string, table: RT.table,
        machine: new Map(),
        screen_width: M.W, screen_height: M.H,
        pin_write: (n, v) => M.once('pw' + n, '(preview) pin ' + n + ' set ' + (v !== undefined && v !== false ? 'on' : 'off') + ' - this happens on the Pico'),
        pin_read: () => false,
        analog_read: () => 0,
      };
      // screen.* - microStudio-style names for the same drawing calls (top-left origin, palette colours)
      Object.assign(api, {
        screen_clear: (c = 0) => api.cls(c),
        screen_drawSprite: (n, x, y) => api.spr(n, x, y),
        screen_drawText: (s, x, y, size, c) => api.print_(s, x, y, c),
        screen_fillRect: (x, y, w, h, c) => api.rectfill(x, y, w, h, c),
        screen_drawRect: (x, y, w, h, c) => api.rect(x, y, w, h, c),
        screen_fillRound: (x, y, w, h, c) => api.circfill(x, y, w / 2, c),
        screen_drawRound: (x, y, w, h, c) => api.circ(x, y, w / 2, c),
        screen_drawLine: (x0, y0, x1, y1, c) => api.line(x0, y0, x1, y1, c),
        screen_setPixel: (x, y, c) => api.pset(x, y, c),
      });
      api.screen = new Map(Object.entries(api).filter(([k]) => k.startsWith('screen_')).map(([k, v]) => [k.slice(7), v]));
      return api;
    }
    // ---- two-player link in the preview: two PiLua tabs (or windows) running a game talk to each other
    linkOpen() {
      const L = this.lnk;
      if (L.ch || typeof BroadcastChannel === 'undefined') return L.ch;
      L.ch = new BroadcastChannel('pilua-link');
      L.ch.onmessage = (e) => {
        L.seen = performance.now();
        if (typeof e.data === 'string' && e.data) {
          try { L.inbox.push(this.linkBack(JSON.parse(e.data))); } catch (err) { }
          if (L.inbox.length > 64) L.inbox.splice(0, L.inbox.length - 64);
        }
      };
      if (!L.told) { L.told = true; this.log('(preview) link: open PiLua in a second tab and run a game there too: the two tabs are linked'); }
      return L.ch;
    }
    linkOut(v) {
      if (v instanceof Map) {
        const n = v.size;
        let arr = n > 0;
        for (let i = 1; arr && i <= n; i++) if (!v.has(i)) arr = false;
        if (arr) { const a = []; for (let i = 1; i <= n; i++) a.push(this.linkOut(v.get(i))); return a; }
        const o = {}; v.forEach((x, k) => { if (typeof k === 'string' || typeof k === 'number') o[String(k)] = this.linkOut(x); }); return o;
      }
      if (v === undefined) return null;
      if (typeof v === 'function') return tostring(v);
      return v;
    }
    linkBack(v) {
      if (Array.isArray(v)) return new Map(v.map((x, i) => [i + 1, this.linkBack(x)]));
      if (v && typeof v === 'object') return new Map(Object.entries(v).map(([k, x]) => [k, this.linkBack(x)]));
      return v === null ? undefined : v;
    }
    linkClose() { const L = this.lnk; if (L.ch) { try { L.ch.close(); } catch (e) { } } L.ch = null; }
    poll() {
      if (this.lnk.ch && performance.now() - this.lnk.ping > 500) { this.lnk.ping = performance.now(); this.lnk.ch.postMessage(''); }
      if (this.snd.end[0] || this.snd.end[1]) this.sndTick();
      if (this.tmr.length || this.tw.length || this.fadeGo || this.trn) this.fxTick();
      this.bprev = this.bnow; this.bnow = this.keys;
      this.mprev = this.mnow; this.mnow = this.mkeys | this.mclick; this.mclick = 0;
      if (this.tbtns.size && (this.mnow & 1)) {        // a touch button under the pen / mouse presses that button
        for (const [k, [x, y, w, h]] of this.tbtns)
          if (this.mx >= x && this.mx < x + w && this.my >= y && this.my < y + h) {
            const b = ({ left: 0, right: 1, up: 2, down: 3, a: 4, b: 5, x: 6, y: 7, bootsel: 8 })[k];
            if (b !== undefined) this.bnow |= 1 << b;
            this.mnow &= ~1;
            break;
          }
      }
      this.mwheel = this.macc; this.macc = 0;
    }
    // any solid tile under the box (x0, y0) .. (x1, y1)?  (outside the map counts as open)
    hitBox(m, x0, y0, x1, y1) {
      const t = m.t;
      for (let r = Math.floor(y0 / t); r <= Math.floor((y1 - 0.001) / t); r++) {
        if (r < 0 || r >= m.h) continue;
        for (let c = Math.floor(x0 / t); c <= Math.floor((x1 - 0.001) / t); c++)
          if (c >= 0 && c < m.w && this.solid.has(m.cells[r * m.w + c])) return true;
      }
      return false;
    }
    // ---- sound in the preview (Web Audio, square wave like a buzzer); same timing rules as the Pico
    noteHz(n) {
      if (typeof n === 'number') return n;
      n = String(n).trim();
      if (!n || 'Rr-'.includes(n[0])) return 0;
      let s = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[n[0].toUpperCase()], i = 1;
      if (s === undefined) return 0;
      if (n[i] === '#' || n[i] === 'b') { s += n[i] === '#' ? 1 : -1; i++; }
      const o = i < n.length ? parseInt(n.slice(i), 10) : 4;
      return 440 * Math.pow(2, (12 * (o + 1) + s - 69) / 12);
    }
    // two channels like on the board: 0 = beep / tune / sfx, 1 = music (loops)
    sndNotes(str, ms, vol) {
      return String(str).split(/\s+/).filter(Boolean).map(t => {
        let k = 1;
        if (t.includes(':')) { const p = t.split(':'); t = p[0]; k = parseFloat(p[1]) || 1; }
        return [this.noteHz(t), Math.max(1, ms * k), vol];
      });
    }
    // wave: 0 square, 1 triangle, 2 saw, 3 noise (a band of noise around the note)
    sndOn(ch, hz, vol, wave = 0) {
      const S = this.snd;
      try {
        if (!S.ctx) S.ctx = new (window.AudioContext || window.webkitAudioContext)();
        const t = S.ctx.currentTime;
        if (!S.osc[ch]) {
          S.gain[ch] = S.ctx.createGain(); S.gain[ch].gain.value = 0; S.gain[ch].connect(S.ctx.destination);
          S.osc[ch] = S.ctx.createOscillator(); S.osc[ch].type = 'square'; S.osc[ch].connect(S.gain[ch]); S.osc[ch].start();
          if (!S.noiseBuf) { const b = S.noiseBuf = S.ctx.createBuffer(1, S.ctx.sampleRate, S.ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
          S.ng = S.ng || []; S.nf = S.nf || [];
          const n = S.ctx.createBufferSource(); n.buffer = S.noiseBuf; n.loop = true;
          S.nf[ch] = S.ctx.createBiquadFilter(); S.nf[ch].type = 'bandpass'; S.nf[ch].Q.value = 0.7;
          S.ng[ch] = S.ctx.createGain(); S.ng[ch].gain.value = 0;
          n.connect(S.nf[ch]); S.nf[ch].connect(S.ng[ch]); S.ng[ch].connect(S.ctx.destination); n.start();
        }
        const v = hz > 0 ? Math.max(0, Math.min(100, vol)) / 100 : 0;
        if (wave === 3) {
          if (hz > 0) S.nf[ch].frequency.setValueAtTime(hz * 2, t);
          S.ng[ch].gain.setValueAtTime(v * 0.5, t); S.gain[ch].gain.setValueAtTime(0, t);
        } else {
          const ty = wave === 1 ? 'triangle' : wave === 2 ? 'sawtooth' : 'square';
          if (S.osc[ch].type !== ty) S.osc[ch].type = ty;
          if (hz > 0) S.osc[ch].frequency.setValueAtTime(hz, t);
          S.gain[ch].gain.setValueAtTime(v * (wave === 1 ? 0.3 : wave === 2 ? 0.15 : 0.12), t); S.ng[ch].gain.setValueAtTime(0, t);
        }
      } catch (e) { }
    }
    sndPlay(ch, notes) { const S = this.snd; S.q[ch] = notes; S.i[ch] = 0; S.end[ch] = 0; this.sndOn(ch, 0, 0); this.sndTick(); }
    sndBeep(note, ms, vol) {
      if (note === undefined || note === null || note === false) return this.sndPlay(0, null);
      this.sndPlay(0, [[this.noteHz(note), Math.max(1, ms), vol]]);
    }
    sndTune(notes, ms, vol) { this.sndPlay(0, this.sndNotes(notes, ms, vol)); }
    sound(name) { const n = this.sounds.get(name); if (!n) err('unknown sound ' + tostring(name) + ' (make it in the Sounds editor)'); return n; }
    sndTick() {
      const S = this.snd, now = performance.now();
      for (const ch of [0, 1]) {
        if (S.end[ch] && now >= S.end[ch]) {
          S.end[ch] = 0;
          const q = S.q[ch];
          if (ch === 1 && S.loop && q && S.i[1] >= q.length) S.i[1] = 0;
          if (!q || S.i[ch] >= q.length) { S.q[ch] = null; this.sndOn(ch, 0, 0); }
        }
        const q = S.q[ch];
        if (!S.end[ch] && q && S.i[ch] < q.length) {
          const [hz, ms, vol, wave] = q[S.i[ch]++];
          this.sndOn(ch, hz, vol, wave); S.end[ch] = now + ms;
        }
      }
    }
    silence() { this.linkClose(); const S = this.snd; S.q = [null, null]; S.end = [0, 0]; if (S.ctx) { try { S.ctx.close(); } catch (e) { } } S.ctx = null; S.osc = [null, null]; S.gain = [null, null]; S.noiseBuf = null; S.ng = []; S.nf = []; }
    // called by the editor with the pointer position in game pixels
    mouseMove(x, y) {
      this.mx = Math.max(0, Math.min(this.W - 1, Math.floor(x)));
      this.my = Math.max(0, Math.min(this.H - 1, Math.floor(y)));
    }
    once(key, msg) { if (!this.told.has(key)) { this.told.add(key); this.log(msg); } }
    mget(k) {
      if (k === 'temperature') return 24.5;
      if (k === 'free_memory') return 150;
      if (k === 'board') return 'preview';
      if (k === 'restart') return () => this.once('restart', '(preview) machine.restart() restarts the Pico');
      if (k in this.hw) return this.hw[k];
      err('machine.' + k + " doesn't exist");
    }
    mset(k, v) {
      const on = v !== undefined && v !== null && v !== false;
      if (k === 'clock_speed') { this.hw.clock_speed = Math.trunc(v); this.once('clk' + v, '(preview) clock speed set to ' + Math.trunc(v) + ' MHz - this happens on the Pico'); }
      else if (k === 'led') { this.hw.led = on; this.onHw('led', on); }
      else if (k === 'backlight') { this.hw.backlight = Math.max(0, Math.min(100, Math.trunc(v))); this.onHw('backlight', this.hw.backlight); }
      else err('machine.' + k + " can't be changed");
    }
  }

  function compileGame(jsCode) {
    const keys = Object.keys(RT).filter(k => !['math', 'string', 'table'].includes(k));
    const header = '"use strict";\nconst {' + keys.join(', ') + '} = RT;\n';
    // eslint-disable-next-line no-new-func
    return new Function('API', 'RT', header + jsCode);
  }

  global.PicoRuntimeJS = { RT, Machine, compileGame, tostring, LuaRuntimeError };
})(typeof window !== 'undefined' ? window : globalThis);
