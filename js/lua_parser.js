// PiLua - Lua lexer + parser (Lua 5.3 subset) -> AST
// Supported: locals, globals, functions (named/local/anonymous/methods), if/elseif/else,
// while, repeat/until, numeric for, generic for, do blocks, return, break, tables,
// all arithmetic/comparison/logic/concat/bitwise operators, method calls.
// Not supported: goto/labels, varargs (...), integer-only semantics, coroutines.
(function (global) {
  'use strict';

  class LuaError extends Error {
    constructor(msg, file, line) {
      super((file ? file + ':' : '') + (line ? line + ': ' : '') + msg);
      this.luaMsg = msg; this.file = file; this.line = line;
    }
  }

  const KEYWORDS = new Set(['and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function',
    'goto', 'if', 'in', 'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while']);

  function lex(src, file) {
    src = src.replace(/\r\n?/g, '\n');
    const toks = [];
    let i = 0, line = 1;
    const n = src.length;
    const err = (m) => { throw new LuaError(m, file, line); };

    function longBracket() { // at '[', returns level or -1
      let j = i + 1, lvl = 0;
      while (src[j] === '=') { lvl++; j++; }
      return src[j] === '[' ? lvl : -1;
    }
    function readLong(lvl) {
      i += lvl + 2;
      if (src[i] === '\r') i++;
      if (src[i] === '\n') { i++; line++; }
      const close = ']' + '='.repeat(lvl) + ']';
      const end = src.indexOf(close, i);
      if (end < 0) err('unfinished long string/comment');
      const s = src.slice(i, end);
      for (const c of s) if (c === '\n') line++;
      i = end + close.length;
      return s;
    }

    while (i < n) {
      const c = src[i];
      if (c === '\n') { line++; i++; continue; }
      if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
      if (c === '-' && src[i + 1] === '-') {
        i += 2;
        if (src[i] === '[') { const l = longBracket(); if (l >= 0) { readLong(l); continue; } }
        while (i < n && src[i] !== '\n') i++;
        continue;
      }
      const tl = line;
      if (/[A-Za-z_]/.test(c)) {
        let j = i; while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
        const w = src.slice(i, j); i = j;
        toks.push(KEYWORDS.has(w) ? { t: w, line: tl } : { t: 'name', v: w, line: tl });
        continue;
      }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1]))) {
        let m;
        const rest = src.slice(i);
        if ((m = /^0[xX][0-9a-fA-F]+/.exec(rest))) { toks.push({ t: 'number', v: parseInt(m[0], 16), isInt: true, line: tl }); i += m[0].length; continue; }
        m = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(rest);
        const txt = m[0]; i += txt.length;
        toks.push({ t: 'number', v: parseFloat(txt), isInt: /^\d+$/.test(txt), raw: txt, line: tl });
        continue;
      }
      if (c === '"' || c === "'") {
        const q = c; i++; let s = '';
        while (true) {
          if (i >= n || src[i] === '\n') err('unfinished string');
          const d = src[i];
          if (d === q) { i++; break; }
          if (d === '\\') {
            const e = src[i + 1]; i += 2;
            const map = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', f: '\f', v: '\v', '\\': '\\', '"': '"', "'": "'", '\n': '\n' };
            if (e in map) { s += map[e]; if (e === '\n') line++; }
            else if (e === 'x') { s += String.fromCharCode(parseInt(src.substr(i, 2), 16)); i += 2; }
            else if (/[0-9]/.test(e)) { let ds = e; while (ds.length < 3 && /[0-9]/.test(src[i])) ds += src[i++]; s += String.fromCharCode(parseInt(ds, 10)); }
            else if (e === 'z') { while (/\s/.test(src[i])) { if (src[i] === '\n') line++; i++; } }
            else err('invalid escape \\' + e);
            continue;
          }
          s += d; i++;
        }
        toks.push({ t: 'string', v: s, line: tl });
        continue;
      }
      if (c === '[') { const l = longBracket(); if (l >= 0) { toks.push({ t: 'string', v: readLong(l), line: tl }); continue; } }
      const three = src.substr(i, 3), two = src.substr(i, 2);
      if (three === '...') err('varargs (...) are not supported');
      // friendly extras: != (like most other languages) and the symbols ≠ ≤ ≥ mean the same as ~= <= >=
      if (two === '!=') { toks.push({ t: '~=', line: tl }); i += 2; continue; }
      // a +/- 5 b  (or a ± 5 b): true when a is within 5 of b
      if (three === '+/-') { toks.push({ t: '+/-', line: tl }); i += 3; continue; }
      if (c === '±') { toks.push({ t: '+/-', line: tl }); i += 1; continue; }
      const sym = { '≠': '~=', '≤': '<=', '≥': '>=' }[src[i]];
      if (sym) { toks.push({ t: sym, line: tl }); i += 1; continue; }
      if (['==', '~=', '<=', '>=', '//', '..', '::', '<<', '>>'].includes(two)) {
        if (two === '::') err('goto/labels are not supported');
        toks.push({ t: two, line: tl }); i += 2; continue;
      }
      if ('+-*/%^#&~|<>=(){}[];:,.'.includes(c)) { toks.push({ t: c, line: tl }); i++; continue; }
      err('unexpected symbol "' + c + '"');
    }
    toks.push({ t: 'eof', line });
    return toks;
  }

  // Operator precedence (Lua 5.3)
  const BINPRI = {
    'or': [1, 1], 'and': [2, 2],
    '<': [3, 3], '>': [3, 3], '<=': [3, 3], '>=': [3, 3], '~=': [3, 3], '==': [3, 3], '+/-': [3, 3],
    '|': [4, 4], '~': [5, 5], '&': [6, 6], '<<': [7, 7], '>>': [7, 7],
    '..': [9, 8], '+': [10, 10], '-': [10, 10],
    '*': [11, 11], '/': [11, 11], '//': [11, 11], '%': [11, 11],
    '^': [14, 13],
  };
  const UNARY_PRI = 12;

  function parse(src, file) {
    const toks = lex(src, file);
    let p = 0;
    const peek = () => toks[p];
    const next = () => toks[p++];
    const check = (t) => toks[p].t === t;
    const err = (m, tok) => { throw new LuaError(m, file, (tok || toks[p]).line); };
    const accept = (t) => { if (toks[p].t === t) { p++; return true; } return false; };
    const expect = (t, what) => {
      if (toks[p].t !== t) err("'" + t + "' expected" + (what ? ' ' + what : '') + " near '" + tokStr(toks[p]) + "'");
      return toks[p++];
    };
    const tokStr = (t) => t.t === 'name' ? t.v : t.t === 'string' ? '"' + t.v + '"' : t.t === 'number' ? String(t.v) : t.t;
    const name = () => { const t = expect('name'); return t.v; };

    function block() {
      const body = [];
      while (true) {
        const t = peek().t;
        if (t === 'return') {
          const tok = next();
          const exprs = [];
          if (!['end', 'else', 'elseif', 'until', 'eof', ';'].includes(peek().t)) exprs.push(...exprList());
          accept(';');
          body.push({ k: 'Return', exprs, line: tok.line, file });
          break;
        }
        if (['end', 'else', 'elseif', 'until', 'eof'].includes(t)) break;
        const s = statement();
        if (s) body.push(s);
      }
      return body;
    }

    function statement() {
      const tok = peek();
      const L = { line: tok.line, file };
      switch (tok.t) {
        case ';': next(); return null;
        case 'break': next(); return { k: 'Break', ...L };
        case 'goto': err('goto is not supported');
        case 'do': { next(); const b = block(); expect('end', "to close 'do' at line " + L.line); return { k: 'Do', body: b, ...L }; }
        case 'while': {
          next(); const cond = expr(); expect('do'); const b = block(); expect('end', "to close 'while' at line " + L.line);
          return { k: 'While', cond, body: b, ...L };
        }
        case 'repeat': {
          next(); const b = block(); expect('until'); const cond = expr();
          return { k: 'Repeat', cond, body: b, ...L };
        }
        case 'if': {
          next();
          const clauses = [];
          let cond = expr(); expect('then'); let b = block();
          clauses.push({ cond, body: b });
          let orelse = null;
          while (true) {
            if (accept('elseif')) { cond = expr(); expect('then'); b = block(); clauses.push({ cond, body: b }); continue; }
            if (accept('else')) { orelse = block(); }
            break;
          }
          expect('end', "to close 'if' at line " + L.line);
          return { k: 'If', clauses, orelse, ...L };
        }
        case 'for': {
          next();
          const n1 = name();
          if (accept('=')) {
            const start = expr(); expect(','); const stop = expr();
            let step = null; if (accept(',')) step = expr();
            expect('do'); const b = block(); expect('end', "to close 'for' at line " + L.line);
            return { k: 'NumFor', v: n1, start, stop, step, body: b, ...L };
          }
          const names = [n1];
          while (accept(',')) names.push(name());
          expect('in');
          const iter = exprList();
          expect('do'); const b = block(); expect('end', "to close 'for' at line " + L.line);
          return { k: 'GenFor', names, iter, body: b, ...L };
        }
        case 'function': {
          next();
          // funcname: Name {'.' Name} [':' Name]
          let target = { k: 'Name', v: name(), ...L };
          let isMethod = false;
          while (check('.') || check(':')) {
            const sep = next().t;
            const key = name();
            target = { k: 'Index', obj: target, key: { k: 'String', v: key }, ...L };
            if (sep === ':') { isMethod = true; break; }
          }
          const f = funcBody(isMethod, L);
          f.name = exprName(target);
          return { k: 'FuncStat', target, func: f, ...L };
        }
        case 'local': {
          next();
          if (accept('function')) {
            const nm = name();
            const f = funcBody(false, L); f.name = nm;
            return { k: 'LocalFunc', name: nm, func: f, ...L };
          }
          const names = [name()];
          while (accept(',')) names.push(name());
          if (check('<')) err('attributes (<const>/<close>) are not supported');
          let exprs = [];
          if (accept('=')) exprs = exprList();
          return { k: 'Local', names, exprs, ...L };
        }
        default: {
          const e = suffixedExpr();
          // PiLua extra: x += 1, x -= 1, x *= 2, x /= 2, x //= 2, x %= 3, x ^= 2, s ..= "!"
          const cop = peek().t;
          if (['+', '-', '*', '/', '//', '%', '^', '..'].includes(cop) && toks[p + 1].t === '=' && (e.k === 'Name' || e.k === 'Index')) {
            next(); next();
            const rhs = expr();
            return { k: 'Assign', targets: [e], exprs: [{ k: 'Binop', op: cop, a: e, b: rhs, line: tok.line, file }], ...L };
          }
          if (check('=') || check(',')) {
            const targets = [e];
            while (accept(',')) targets.push(suffixedExpr());
            expect('=');
            const exprs = exprList();
            for (const t of targets) if (t.k !== 'Name' && t.k !== 'Index') err('cannot assign to this expression', tok);
            return { k: 'Assign', targets, exprs, ...L };
          }
          if (e.k !== 'Call' && e.k !== 'MCall') err('syntax error near \'' + tokStr(peek()) + "'", tok);
          return { k: 'CallStat', call: e, ...L };
        }
      }
    }

    function exprName(e) {
      if (e.k === 'Name') return e.v;
      if (e.k === 'Index' && e.key.k === 'String') return exprName(e.obj) + '.' + e.key.v;
      return 'fn';
    }

    function funcBody(isMethod, L) {
      expect('(');
      const params = isMethod ? ['self'] : [];
      if (!check(')')) {
        do {
          if (check('...')) err('varargs (...) are not supported');
          params.push(name());
        } while (accept(','));
      }
      expect(')');
      const b = block();
      expect('end', "to close 'function' at line " + L.line);
      return { k: 'Function', params, body: b, line: L.line, file };
    }

    function exprList() {
      const l = [expr()];
      while (accept(',')) l.push(expr());
      return l;
    }

    function primaryExpr() {
      const tok = peek();
      if (tok.t === 'name') { next(); return { k: 'Name', v: tok.v, line: tok.line, file }; }
      if (tok.t === '(') {
        next(); const e = expr(); expect(')');
        return { k: 'Paren', e, line: tok.line, file };
      }
      err("unexpected symbol near '" + tokStr(tok) + "'");
    }

    function suffixedExpr() {
      let e = primaryExpr();
      while (true) {
        const tok = peek();
        if (tok.t === '.') { next(); e = { k: 'Index', obj: e, key: { k: 'String', v: name() }, line: tok.line, file }; }
        else if (tok.t === '[') { next(); const k = expr(); expect(']'); e = { k: 'Index', obj: e, key: k, line: tok.line, file }; }
        else if (tok.t === ':') { next(); const m = name(); const args = callArgs(); e = { k: 'MCall', obj: e, name: m, args, line: tok.line, file }; }
        else if (tok.t === '(' || tok.t === 'string' || tok.t === '{') { e = { k: 'Call', fn: e, args: callArgs(), line: tok.line, file }; }
        else return e;
      }
    }

    function callArgs() {
      const tok = peek();
      if (tok.t === 'string') { next(); return [{ k: 'String', v: tok.v }]; }
      if (tok.t === '{') return [tableCons()];
      expect('(');
      if (accept(')')) return [];
      const a = exprList(); expect(')');
      return a;
    }

    function tableCons() {
      const tok = expect('{');
      const items = [];
      while (!check('}')) {
        if (check('[')) {
          next(); const k = expr(); expect(']'); expect('=');
          items.push({ type: 'key', key: k, value: expr() });
        } else if (check('name') && toks[p + 1].t === '=') {
          const k = next().v; next();
          items.push({ type: 'key', key: { k: 'String', v: k }, value: expr() });
        } else {
          items.push({ type: 'pos', value: expr() });
        }
        if (!accept(',') && !accept(';')) break;
      }
      expect('}', 'to close table');
      return { k: 'Table', items, line: tok.line, file };
    }

    function simpleExpr() {
      const tok = peek();
      switch (tok.t) {
        case 'number': next(); return { k: 'Number', v: tok.v, isInt: tok.isInt, raw: tok.raw };
        case 'string': next(); return { k: 'String', v: tok.v };
        case 'nil': next(); return { k: 'Nil' };
        case 'true': next(); return { k: 'True' };
        case 'false': next(); return { k: 'False' };
        case '{': return tableCons();
        case 'function': { next(); return funcBody(false, { line: tok.line }); }
        default: return suffixedExpr();
      }
    }

    function expr(limit = 0) {
      let left;
      const tok = peek();
      if (tok.t === 'not' || tok.t === '-' || tok.t === '#' || tok.t === '~') {
        next();
        const operand = expr(UNARY_PRI);
        if (tok.t === '-' && operand.k === 'Number') left = { k: 'Number', v: -operand.v, isInt: operand.isInt };
        else left = { k: 'Unop', op: tok.t, e: operand, line: tok.line, file };
      } else left = simpleExpr();
      while (true) {
        const op = peek().t;
        const pri = BINPRI[op];
        if (!pri || pri[0] <= limit) break;
        const optok = next();
        if (op === '+/-') {
          // player.x +/- 5 coin.x  ->  near(player.x, coin.x, 5): the range comes right after +/-
          const range = expr(UNARY_PRI);
          if (['then', 'do', 'end', ')', ']', '}', ',', 'eof', 'and', 'or', '=='].includes(peek().t))
            err('+/- needs a range and then the other value, like:  a +/- 5 b  (true when a is within 5 of b)');
          const right = expr(pri[1]);
          left = { k: 'Call', fn: { k: 'Name', v: 'near', line: optok.line, file }, args: [left, right, range], line: optok.line, file };
          continue;
        }
        const right = expr(pri[1]);
        left = { k: 'Binop', op, a: left, b: right, line: optok.line, file };
      }
      return left;
    }

    const body = block();
    if (!check('eof')) err("'<eof>' expected near '" + tokStr(peek()) + "'");
    return { k: 'Chunk', body, file };
  }

  global.LuaParser = { parse, lex, LuaError };
})(typeof window !== 'undefined' ? window : globalThis);
