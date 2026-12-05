// PiLua - friendly error messages.
// PFFriendly.explain(message, ctx) turns a Lua error like "attempt to perform arithmetic on a nil value"
// into plain English for someone who has never coded: what went wrong, on which word, and what to try.
// ctx: { line: text of the line with the error, code: all the code, api: built-in names,
//        sprites: sprite names, maps: map names, valueOf(name) -> { known, value } while running }
(function (global) {
  'use strict';

  const KEYWORDS = new Set(['and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function', 'goto', 'if', 'in',
    'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while', 'self']);

  // how many single-letter changes turn a into b (for "did you mean")
  function distance(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    const d = [];
    for (let i = 0; i <= a.length; i++) d[i] = [i];
    for (let j = 0; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++)
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
          i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? d[i - 2][j - 2] + 1 : 99);
    return d[a.length][b.length];
  }
  function closest(word, names) {
    let best = null, bd = 99;
    const lw = word.toLowerCase();
    for (const n of names) {
      if (n === word) continue;
      const d = n.toLowerCase() === lw ? 0 : distance(word, n);
      if (d < bd) { bd = d; best = n; }
    }
    const limit = word.length <= 3 ? 1 : 2;
    return bd <= limit ? best : null;
  }

  const stripStrings = (s) => s.replace(/--.*$/, '').replace(/"(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?/g, '""');
  // plain names on a line (not after a dot, not keywords, not text in quotes)
  function namesOn(line) {
    const out = [];
    const s = stripStrings(line);
    const re = /(^|[^.\w:])([A-Za-z_]\w*)/g;
    let m;
    while ((m = re.exec(s))) if (!KEYWORDS.has(m[2]) && !out.includes(m[2])) out.push(m[2]);
    return out;
  }
  // every name that is given a value somewhere: x = .., x += .., local x, for x, function x(a, b)
  function assignedNames(code) {
    const set = new Set();
    const src = code.split('\n').map(stripStrings).join('\n');
    let m;
    const add = (list) => list.split(',').forEach(n => { n = n.trim(); if (/^[A-Za-z_]\w*$/.test(n)) set.add(n); });
    const asg = /(^|[^.\w])([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*(?:[-+*\/%.]{0,2})=(?!=)/gm;
    while ((m = asg.exec(src))) add(m[2]);
    const loc = /\blocal\s+(?:function\s+)?([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)/g;
    while ((m = loc.exec(src))) add(m[1]);
    const fr = /\bfor\s+([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)/g;
    while ((m = fr.exec(src))) add(m[1]);
    const fn = /\bfunction\s*([A-Za-z_][\w]*)?(?:[.:][\w.:]*)?\s*\(([^)]*)\)/g;
    while ((m = fn.exec(src))) { if (m[1]) set.add(m[1]); add(m[2]); }
    return set;
  }

  const code = (s) => '`' + s + '`';
  const list = (arr) => arr.length ? arr.map(n => '"' + n + '"').join(', ') : '(none yet)';

  // which names on the line have no value (nil)?
  function nilNames(ctx) {
    const assigned = assignedNames(ctx.code || '');
    const api = new Set(ctx.api || []);
    const never = [], nil = [];
    for (const n of namesOn(ctx.line || '')) {
      if (api.has(n)) continue;
      if (!assigned.has(n)) { never.push(n); continue; }
      const v = ctx.valueOf ? ctx.valueOf(n) : null;
      if (v && v.known && (v.value === undefined || v.value === null)) nil.push(n);
    }
    return { never, nil, assigned };
  }
  function nilHelp(ctx, doing) {
    const { never, nil, assigned } = nilNames(ctx);
    if (never.length) {
      const n = never[0];
      const like = closest(n, [...assigned].concat(ctx.api || []));
      if (like) return { text: code(n) + ' is never given a value anywhere, so it is nil (empty). Is it a typo for ' + code(like) + '?', tip: 'change ' + n + ' to ' + like };
      return { text: code(n) + ' is never given a value, so it is nil (empty) and you can\'t ' + doing + ' it.', tip: 'give it a value first, at the very top of your code:   ' + n + ' = 0' };
    }
    if (nil.length) {
      const n = nil[0];
      return { text: code(n) + ' is nil (it has no value right now), so you can\'t ' + doing + ' it.', tip: 'set ' + n + ' at the top of your code (outside any function), e.g.   ' + n + ' = 0   - or check it isn\'t set to nil somewhere.' };
    }
    return null;
  }

  function explain(msg, ctx) {
    ctx = ctx || {};
    const line = ctx.line || '';
    let m;

    // ------------------------------------------------ mistakes in how the code is written
    if ((m = /'end' expected to close '(\w+)' at line (\d+) near '(.*)'/.exec(msg))) {
      const what = m[1] === 'function' ? 'function' : m[1];
      if (m[3] === '<eof>' || m[3] === 'eof') return { text: 'An ' + code('end') + ' is missing. The ' + code(what) + ' on line ' + m[2] + ' (or an ' + code('if') + ' / ' + code('for') + ' / ' + code('while') + ' inside it) never gets closed. Every one of them needs its own ' + code('end') + '.', tip: 'add a line with   end   after the code that belongs to it', line: +m[2] };
      return { text: 'The ' + code(what) + ' on line ' + m[2] + ' needs an ' + code('end') + ' before ' + code(m[3]) + '.', tip: 'add   end   to close it', line: +m[2] };
    }
    if ((m = /'then' expected near '(.*)'/.exec(msg))) {
      if (m[1] === '=') return { text: 'In an ' + code('if') + ' you compare with ' + code('==') + ' (two equals signs). One ' + code('=') + ' is only for setting a value.', tip: 'if lives == 0 then' };
      return { text: 'An ' + code('if') + ' line has to end with ' + code('then') + '.', tip: 'if score > 10 then' };
    }
    if ((m = /'do' expected near '(.*)'/.exec(msg))) {
      if (m[1] === '=') return { text: 'In a ' + code('while') + ' you compare with ' + code('==') + ', not ' + code('=') + '.', tip: 'while x == 0 do' };
      return { text: 'A ' + code('for') + ' or ' + code('while') + ' line has to end with ' + code('do') + '.', tip: 'for i = 1, 10 do' };
    }
    if ((m = /'<?eof>?' expected near '(.*)'/.exec(msg))) {
      if (m[1] === 'end') return { text: 'There is one ' + code('end') + ' too many here: it doesn\'t close anything.', tip: 'delete this end (or check the lines above have their if / for / function)' };
      if (m[1] === 'else' || m[1] === 'elseif') return { text: code(m[1]) + ' can only be used inside an ' + code('if') + '. Maybe an ' + code('end') + ' above it closes the if too early?' };
      return { text: 'PiLua didn\'t expect ' + code(m[1]) + ' here.' };
    }
    if ((m = /'\)' expected/.exec(msg))) return { text: 'A bracket is opened with ' + code('(') + ' but never closed. Count the ( and ) on this line: there should be the same number.', tip: 'add the missing )' };
    if ((m = /'\]' expected/.exec(msg))) return { text: 'A ' + code('[') + ' is never closed with ' + code(']') + '.' };
    if ((m = /'}' expected/.exec(msg))) return { text: 'A table starts with ' + code('{') + ' but never ends with ' + code('}') + '. Also check there is a comma between the things in it.', tip: 'player = { x = 10, y = 20 }' };
    if ((m = /'=' expected near '(.*)'/.exec(msg))) {
      const w = (/^\s*([A-Za-z_]\w*)/.exec(stripStrings(line)) || [])[1];
      const like = w && closest(w, ctx.api || []);
      if (like && like !== w) return { text: code(w) + ' isn\'t something PiLua knows. Did you mean ' + code(like) + '?', tip: 'change ' + w + ' to ' + like };
      return { text: 'This line doesn\'t make sense to PiLua. To set a value use ' + code('=') + ', to call a function use brackets.', tip: 'score = 5      or      print("hi", 10, 10)' };
    }
    if (/unfinished string/.test(msg)) return { text: 'Some text is missing its closing quote. Text always goes between two quotes.', tip: 'print("hello", 10, 10)' };
    if ((m = /unexpected symbol near '(.*)'/.exec(msg)) || (m = /unexpected symbol "(.*)"/.exec(msg)) || (m = /syntax error near '?([^']*)'?/.exec(msg))) {
      const s = m[1];
      if (/&&/.test(line) || s === '&') return { text: 'Lua says ' + code('and') + ' instead of ' + code('&&') + '.', tip: 'if a > 1 and b > 1 then' };
      if (/\|\|/.test(line) || s === '|') return { text: 'Lua says ' + code('or') + ' instead of ' + code('||') + '.', tip: 'if a > 1 or b > 1 then' };
      if (/\+\+/.test(stripStrings(line))) return { text: 'Lua has no ' + code('++') + '.', tip: 'x = x + 1      (or x += 1)' };
      if (/\belse\s+if\b/.test(line)) return { text: 'In Lua ' + code('else if') + ' is written as one word: ' + code('elseif') + '.', tip: 'elseif score > 5 then' };
      if (s === '=' && /\b(if|while|elseif)\b/.test(line)) return { text: 'To compare, use ' + code('==') + ' (two equals signs).', tip: 'if x == 5 then' };
      if (s === '{' ) return { text: 'Lua doesn\'t use { } around blocks of code. Use ' + code('then') + ' / ' + code('do') + ' ... ' + code('end') + ' instead.', tip: 'if x > 5 then ... end' };
      return { text: 'PiLua got confused near ' + code(s) + ' on this line. Check for a typo, a missing bracket or a missing quote.' };
    }
    if (/cannot assign to this expression/.test(msg)) return { text: 'You can only put a value into a variable (like ' + code('score = 5') + '), not into a calculation or a function call.' };

    // ------------------------------------------------ mistakes while the game runs
    if ((m = /undefined variable '(\w+)'/.exec(msg)) || (m = /attempt to call a nil value \('([\w.]+)'\)/.exec(msg))) {
      const n = m[1].replace(/^.*\./, '');
      const assigned = assignedNames(ctx.code || '');
      const like = closest(n, [...assigned].concat(ctx.api || []));
      if (like) return { text: code(n) + ' doesn\'t exist. Did you mean ' + code(like) + '?', tip: 'change ' + n + ' to ' + like + ' (big and small letters count!)' };
      if (/call/.test(msg)) return { text: 'There is no function called ' + code(n) + '. Make it first, or check the spelling.', tip: 'function ' + n + '()\n  ...\nend' };
      if (new RegExp('\\b' + n + '\\s*[.\\[]').test(stripStrings(line))) return { text: code(n) + ' doesn\'t exist yet, so you can\'t put things inside it. Make it a table first.', tip: 'at the top of your code:   ' + n + ' = {}' };
      return { text: code(n) + ' has no value yet.', tip: 'give it one at the very top of your code:   ' + n + ' = 0' };
    }
    if ((m = /attempt to call a (\w+) value \('([\w.]+)'\)/.exec(msg))) return { text: code(m[2]) + ' is a ' + m[1] + ', not a function, so you can\'t put ( ) after it. Maybe a variable has the same name as a function?' };
    if ((m = /attempt to perform arithmetic \((.+?)\) on a (\w+) value/.exec(msg)) || (m = /attempt to perform arithmetic on a (\w+) value/.exec(msg))) {
      const type = m[2] || m[1];
      if (type === 'nil') return nilHelp(ctx, 'do maths with') || { text: 'Something on this line is nil (empty) so PiLua can\'t do maths with it. Check the spelling of each name.' };
      if (type === 'string') return { text: 'You are doing maths with text. To stick text together use ' + code('..') + ', and to turn text into a number use ' + code('tonumber()') + '.', tip: '"score: " .. score' };
      if (type === 'boolean') return { text: 'You are doing maths with true/false. Something on this line is a true or false, not a number.' };
      if (type === 'table') return { text: 'You are doing maths with a whole table. Pick a number out of it, like ' + code('player.x') + '.' };
    }
    if ((m = /attempt to concatenate a (\w+) value/.exec(msg))) {
      if (m[1] === 'nil') return nilHelp(ctx, 'join text with') || { text: 'Something joined with ' + code('..') + ' on this line is nil (empty).' };
      return { text: code('..') + ' only joins text and numbers. Turn the ' + m[1] + ' into text first with ' + code('tostring()') + '.', tip: '"alive: " .. tostring(alive)' };
    }
    if ((m = /attempt to compare (\w+) with (\w+)/.exec(msg))) {
      if (m[1] === 'nil' || m[2] === 'nil') return nilHelp(ctx, 'compare') || { text: 'Something compared on this line is nil (empty).' };
      return { text: 'You can\'t check if a ' + m[1] + ' is bigger or smaller than a ' + m[2] + '. Both sides of ' + code('<') + ' ' + code('>') + ' need to be numbers.', tip: m[1] === 'string' || m[2] === 'string' ? 'turn text into a number with tonumber(...)' : undefined };
    }
    if ((m = /attempt to get length of a (\w+) value/.exec(msg))) {
      if (m[1] === 'nil') return nilHelp(ctx, 'count') || { text: code('#') + ' counts things in a list or letters in text, but here it got nil (nothing).' };
      return { text: code('#') + ' only counts things in a list or letters in text, not a ' + m[1] + '.' };
    }
    if ((m = /attempt to index a (\w+) value(?: \(field '(\w+)'\))?/.exec(msg)) || (m = /attempt to index a (\w+) value \(calling method '(\w+)'\)/.exec(msg))) {
      const f = m[2];
      const s = stripStrings(line);
      const owner = f && (new RegExp('([A-Za-z_][\\w.]*)\\s*[.:]\\s*' + f + '\\b').exec(s) || [])[1];
      if (m[1] === 'nil') {
        if (owner) {
          const base = owner.split('.')[0];
          const assigned = assignedNames(ctx.code || '');
          const like = !assigned.has(base) && closest(base, [...assigned]);
          if (like) return { text: code(base) + ' doesn\'t exist, so ' + code(owner + '.' + f) + ' can\'t work. Did you mean ' + code(like) + '?' };
          return { text: code(owner) + ' is nil (empty), so it has no ' + code(f) + ' inside. Make it a table first.', tip: owner + ' = { ' + f + ' = 0 }' };
        }
        return { text: 'You used a dot or [ ] on something that is nil (empty). Make it a table first.', tip: 'player = { x = 10, y = 20 }' };
      }
      return { text: (owner ? code(owner) : 'That') + ' is a ' + m[1] + ', not a table, so you can\'t use ' + code('.' + (f || '')) + ' on it.' };
    }
    if (/table index is nil/.test(msg)) return { text: 'You used nil as the position in a table, like ' + code('list[i]') + ' where ' + code('i') + ' has no value.' };
    if ((m = /unknown sprite (.*)/.exec(msg))) {
      const n = m[1].replace(/^"|"$/g, '');
      const like = closest(n, ctx.sprites || []);
      return { text: 'There is no sprite called ' + code(n) + '.' + (like ? ' Did you mean ' + code(like) + '?' : ''), tip: 'your sprites: ' + list(ctx.sprites || []) };
    }
    if ((m = /unknown map (.*)/.exec(msg))) {
      const n = m[1];
      const like = closest(n, ctx.maps || []);
      return { text: 'There is no map called ' + code(n) + '.' + (like ? ' Did you mean ' + code(like) + '?' : ' Make one with the + next to Maps.'), tip: 'your maps: ' + list(ctx.maps || []) };
    }
    if ((m = /bad argument to '(\w+)' \(table expected, got (\w+)\)/.exec(msg)))
      return { text: code(m[1] + '(...)') + ' needs a list (table), but got ' + m[2] + '.', tip: m[2] === 'nil' ? 'make the list first:   enemies = {}' : undefined };
    if (/stack overflow/.test(msg)) return { text: 'A function keeps calling itself forever. Check that it doesn\'t call itself, or that it stops at some point.' };
    if ((m = /'(\w+)' value must be a number/.exec(msg))) return { text: code(m[1]) + ' in a for loop must be a number.' };
    return null;
  }

  global.PFFriendly = { explain, closest, assignedNames };
})(window);
