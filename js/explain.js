// PiLua - "point at a word to see what it does".
// PFExplain.attach(cm, ctx) shows a little box in plain English when the mouse rests on a word in the
// code: Lua words (if, for, end ...), PiLua's functions (with an example), your own variables (where
// they are set, and their value while the game runs), colours, buttons and sprite names.
// ctx: { scripts(), palette(), defaultPalette, sprite(name), maps(), valueOf(name) -> { known, value } }
(function (global) {
  'use strict';

  // name: [what it does, small example]
  const WORDS = {
    // ---- Lua words
    if: ['Checks something. The code between <b>then</b> and <b>end</b> only runs when it is true.', 'if score > 10 then\n  print("you win!", 40, 40)\nend'],
    then: ['Ends the question of an <b>if</b>. The code after it runs when the answer is yes.', 'if lives == 0 then'],
    elseif: ['Another question, checked only when the <b>if</b> above was false.', 'if x < 0 then\n  x = 0\nelseif x > 100 then\n  x = 100\nend'],
    else: ['The code after <b>else</b> runs when the <b>if</b> was false.', 'if lives > 0 then\n  play()\nelse\n  game_over()\nend'],
    end: ['Closes an <b>if</b>, <b>for</b>, <b>while</b> or <b>function</b>. Each of those needs exactly one end.', null],
    for: ['Repeats some code a number of times. <b>i</b> counts up each time.', 'for i = 1, 5 do\n  circfill(i * 20, 40, 5, 8)\nend'],
    while: ['Repeats some code as long as something is true. Careful: if it never becomes false the game freezes!', 'while x > 100 do\n  x = x - 100\nend'],
    do: ['Starts the code that a <b>for</b> or <b>while</b> repeats. It ends at <b>end</b>.', null],
    repeat: ['Repeats code until something becomes true.', 'repeat\n  x = x + 1\nuntil x >= 10'],
    until: ['Ends a <b>repeat</b>: stops when this is true.', null],
    in: ['Used in a <b>for</b> loop that goes through a list.', 'for _, enemy in ipairs(enemies) do'],
    function: ['Makes a function: a named piece of code you can run whenever you want by writing its name with ( ).', 'function jump()\n  vy = -5\nend\n\njump()   -- runs it'],
    local: ['Makes a variable that only exists inside this function (or this if / for). Good for short-lived values.', 'local speed = 2'],
    return: ['Stops the function and gives a value back to whoever called it.', 'function double(n)\n  return n * 2\nend'],
    and: ['True only when <b>both</b> sides are true.', 'if x > 0 and x < 100 then'],
    or: ['True when <b>at least one</b> side is true.', 'if button("a") or button("b") then'],
    not: ['Flips true and false.', 'if not game_over then'],
    nil: ['Means "nothing / no value". A variable you never set is nil.', 'target = nil   -- forget the target'],
    true: ['Yes / on. Used in if, and for things like <b>alive = true</b>.', null],
    false: ['No / off.', 'alive = false'],
    break: ['Jumps out of the loop straight away.', 'for i = 1, 100 do\n  if found then break end\nend'],
    self: ['Inside a function made with <b>:</b>, self is the table it was called on.', 'function Player:move()\n  self.x = self.x + 1\nend'],
    _init: ['PiLua runs this <b>once</b>, when the game starts. Set up your variables here.', 'function _init()\n  score = 0\nend'],
    _update: ['PiLua runs this <b>30 times a second</b>. Move things and check buttons here.', 'function _update()\n  if button("right") then x = x + 2 end\nend'],
    _draw: ['PiLua runs this <b>every frame</b>, after _update. Draw everything here, starting with cls().', 'function _draw()\n  cls(1)\n  spr("player", x, y)\nend'],

    // ---- PiLua functions
    cls: ['Clears the whole screen with one colour. Put it first in _draw.', 'cls(1)   -- dark blue'],
    print: ['Writes text on the screen.', 'print("score: " .. score, 2, 2, 7)'],
    spr: ['Draws a sprite you made in the sprite editor.', 'spr("player", x, y)'],
    rectfill: ['Draws a filled rectangle (box).', 'rectfill(10, 10, 30, 20, 8)'],
    rect: ['Draws the outline of a rectangle.', 'rect(10, 10, 30, 20, 7)'],
    circfill: ['Draws a filled circle. x, y is its middle.', 'circfill(80, 40, 10, 10)'],
    circ: ['Draws the outline of a circle.', 'circ(80, 40, 10, 7)'],
    line: ['Draws a line from one point to another.', 'line(0, 0, 50, 50, 7)'],
    pset: ['Colours one single pixel.', 'pset(10, 10, 8)'],
    pget: ['Tells you the colour number of a pixel on the screen.', 'if pget(x, y + 8) == 3 then -- standing on green'],
    button: ['True <b>while</b> a button is held down. Good for walking.', 'if button("left") then x = x - 2 end'],
    button_pressed: ['True only <b>once</b>, at the moment a button goes down. Good for jumping and menus.', 'if button_pressed("a") then vy = -5 end'],
    btn: ['Old name for button().', null], btnp: ['Old name for button_pressed().', null],
    mouse_x: ['Where the mouse is, across (in game pixels).', 'circfill(mouse_x(), mouse_y(), 3, 8)'],
    mouse_y: ['Where the mouse is, down (in game pixels).', null],
    mouse_button: ['True while a mouse button is held.', 'if mouse_button("left") then ... end'],
    mouse_pressed: ['True once, when a mouse button is clicked.', 'if mouse_pressed("left") then shoot() end'],
    rnd: ['A random number from 0 up to (not including) n. Can have decimals.', 'x = rnd(SCREEN_W)'],
    irnd: ['A random whole number between two numbers.', 'dice = irnd(1, 6)'],
    flr: ['Rounds a number down: 3.7 becomes 3.', 'flr(3.7)   -- 3'],
    ceil: ['Rounds a number up: 3.2 becomes 4.', null],
    abs: ['Removes the minus sign: -5 becomes 5.', 'if abs(x - coin_x) < 4 then'],
    min: ['The smallest of some numbers.', 'x = min(x, 100)   -- never more than 100'],
    max: ['The biggest of some numbers.', 'x = max(x, 0)   -- never less than 0'],
    clamp: ['Keeps a number between a low and a high value.', 'x = clamp(x, 0, SCREEN_W - 8)'],
    dist: ['How far apart two points are, in pixels.', 'if dist(px, py, cx, cy) < 8 then -- close!'],
    move_towards: ['Moves a point a few pixels towards a target. Gives back the new x, y.', 'ex, ey = move_towards(ex, ey, px, py, 1)'],
    near: ['True when two numbers are close to each other.', 'if near(x, coin_x, 5) then'],
    lerp: ['Moves a number a part of the way to a target. Run it every frame for smooth movement.', 'cam_x = lerp(cam_x, player_x, 0.1)'],
    touching: ['True when two sprites\' hitboxes overlap (or a point is inside one).', 'if touching("player", "coin") then'],
    hitbox: ['Gives the x, y, width and height of a sprite\'s hitbox.', 'local hx, hy, hw, hh = hitbox("player")'],
    collide: ['True when two boxes overlap.', 'if collide(x1, y1, w1, h1, x2, y2, w2, h2) then'],
    map: ['Draws a map you made in the map editor.', 'map("level1", 0, 0)'],
    tile_at: ['Which sprite is in the map at this pixel (nil = empty).', 'if tile_at("level1", x, y) == "coin" then'],
    set_tile: ['Changes one tile in the map. nil makes it empty.', 'set_tile("level1", x, y, nil)   -- pick up the coin'],
    move_and_collide: ['Moves a box and stops it at solid tiles (walls and floors). Gives back the new x, y.', 'x, y = move_and_collide("level1", x, y, dx, dy, 8, 8)'],
    solid_at: ['True when there is a solid tile at this pixel.', 'if solid_at("level1", x, y + 9) then -- on the ground'],
    follow: ['Makes the camera glide after something, like the player.', 'follow(px, py, 0.15, "level1")'],
    scene: ['Switches to another part of your game: scene("menu") runs menu_update and menu_draw from now on.', 'scene("game_over")'],
    camera: ['Moves everything drawn after it. camera() with nothing puts it back.', 'camera(px - 80, 0)'],
    zoom: ['Zooms in on the screen. zoom(1) is normal.', 'zoom(2, px, py)'],
    particles: ['A burst of little dots that fly out, fall and fade. Great for explosions, sparkles and coins.', 'particles(x, y, 10, 20, 3)'],
    draw_particles: ['Draws the particles right now, using the camera, so they stay in the world when the camera moves.', null],
    beep: ['Plays a note on the buzzer.', 'beep("C5", 100)'],
    tune: ['Plays a little melody.', 'tune("C4 E4 G4 C5:2", 150)'],
    sfx: ['Plays a sound you made in the Sounds editor.', 'sfx("jump")'],
    link_send: ['Sends a value to the other player’s board over the link wire.', 'link_send({x = px, y = py})'],
    link_recv: ['Gives you the next value the other board sent (nil if there is none).', 'local m = link_recv()'],
    link_connected: ['Tells you if the other board is connected.', 'if link_connected() then ... end'],
    wifi_recv: ['Gives you the next line a phone or PC sent from the ESP-01 Wi-Fi page (nil if there is none).', 'local m = wifi_recv()'],
    wifi_send: ['Shows a line of text on the page of every phone or PC connected over the ESP-01 Wi-Fi.', 'wifi_send("SCORE " .. score)'],
    wifi_clients: ['Tells you how many phones or PCs are connected over Wi-Fi.', 'if wifi_clients() > 0 then ... end'],
    wifi_ready: ['Tells you if the ESP-01 Wi-Fi network is up.', 'if wifi_ready() then ... end'],
    spr_rot: ['Draws a sprite turned round (and maybe bigger).', 'spr_rot("ship", x, y, angle, 2)'],
    spr_scale: ['Draws a sprite bigger or smaller.', 'spr_scale("coin", x, y, 2)'],
    add_score: ['Puts a score into the top-10 table that stays on the board.', 'add_score("ABC", score)'],
    is_high_score: ['Tells you if a score is good enough for the top 10.', 'if is_high_score(score) then ... end'],
    high_scores: ['Gives you the top-10 table as a list.', 'for i, e in ipairs(high_scores()) do ... end'],
    draw_scores: ['Draws the top-10 table on the screen.', 'draw_scores(20, 30, 7)'],
    name_entry: ['Lets the player type 3 letters with the buttons; gives the name when they press A at the end.', 'local n = name_entry(40, 60)'],
    clear_scores: ['Empties the top-10 table.', 'clear_scores()'],
    after: ['Runs a function once, after some seconds.', 'after(2, function() scene("menu") end)'],
    every: ['Runs a function again and again, every few seconds.', 'every(1, function() time_left = time_left - 1 end)'],
    cancel: ['Stops a timer.', 'cancel(t)'],
    tween: ['Glides a value smoothly to a new one.', 'tween(player, "x", 100, 0.5, "bounce")'],
    tweening: ['Tells you if something is still gliding.', 'if not tweening(door) then ... end'],
    shake: ['Shakes the screen.', 'shake(3, 0.4)'],
    flash: ['Flashes the whole screen one colour.', 'flash(7)'],
    fade: ['Fades the screen to black (or a colour) and back.', 'fade(1, 0.5)'],
    transition: ['Closes the screen, switches scene, opens it again.', 'transition("wipe", 0.6, "level2")'],
    pal: ['Draws one colour as a different colour.', 'pal(8, 12)'],
    tilt: ['Tells you how far the board is tilted.', 'local tx, ty = tilt()'],
    joystick: ['Reads the analog joystick.', 'local jx, jy = joystick()'],
    vibrate: ['Buzzes the vibration motor.', 'vibrate(100)'],
    touch: ['Gives where the pen or finger is on a touchscreen, and whether it is pressing.', 'local x, y, down = touch()'],
    touch_raw: ['Gives the touch chip numbers, to line the pen up with the screen.', 'print(touch_raw())'],
    touch_button: ['Draws a button on the screen; touching it presses that button.', 'touch_button("a", 4, 100, 24, 16, "JUMP")'],
    touch_calibrate: ['Shows 4 crosses to tap, so the pen lines up with the screen.', 'touch_calibrate()'],
    save_slot: ['Picks which save slot save_data and load_data use.', 'save_slot(1)'],
    slot_used: ['Tells whether a save slot has a save in it.', 'if slot_used(1) then'],
    clear_slot: ['Deletes the save in a slot.', 'clear_slot(1)'],
    music: ['Plays a sound from the Sounds editor over and over, as background music.', 'music("theme")'],
    sound_playing: ['Tells you if a sound is still playing.', 'if not sound_playing() then sfx("step") end'],
    save_data: ['Remembers a value even after the Pico is turned off.', 'save_data("best", score)'],
    load_data: ['Reads a value saved with save_data. The second number is used if nothing was saved yet.', 'best = load_data("best", 0)'],
    time: ['How many seconds since the game started.', 'if time() > 60 then -- one minute'],
    log: ['Writes something in the console below the preview. Great for finding bugs!', 'log("x is " .. x)'],
    tostring: ['Turns a value into text.', 'print(tostring(alive), 2, 2)'],
    tonumber: ['Turns text like "12" into the number 12.', null],
    sin: ['Sine, for wavy movement and circles (uses radians).', 'y = 40 + sin(time() * 3) * 10'],
    cos: ['Cosine, for circles (uses radians).', 'x = 80 + cos(angle) * 20'],
    sqrt: ['Square root.', null],
    atan2: ['The angle pointing from one point to another.', 'angle = atan2(ty - y, tx - x)'],
    ipairs: ['Goes through a list in order, in a for loop.', 'for i, e in ipairs(enemies) do\n  spr("enemy", e.x, e.y)\nend'],
    pairs: ['Goes through everything in a table, in a for loop.', 'for name, value in pairs(stats) do'],
    SCREEN_W: ['How wide the game screen is, in pixels.', 'x = SCREEN_W / 2   -- the middle'],
    SCREEN_H: ['How tall the game screen is, in pixels.', null],
    'table.insert': ['Adds something to the end of a list.', 'table.insert(bullets, { x = px, y = py })'],
    'table.remove': ['Takes something out of a list.', 'table.remove(bullets, i)'],
    'math.random': ['A random number. math.random(1, 6) is a whole number from 1 to 6.', null],
    'machine.led': ['The little LED on the Pico board: true = on.', 'machine.led = button("a")'],
  };
  const OPS = {
    '..': ['Sticks two pieces of text together.', '"score: " .. score'],
    '==': ['Is it the same? (two equals signs to compare)', 'if lives == 0 then'],
    '~=': ['Is it different? (not the same)', 'if state ~= "dead" then'],
    '!=': ['Is it different? (same as ~=)', null],
    '=': ['Puts a value into a variable.', 'score = 0'],
    '+=': ['Adds to a variable: x += 2 is the same as x = x + 2.', null],
    '-=': ['Takes away from a variable: x -= 2 is the same as x = x - 2.', null],
    '+/-': ['"Within": a +/- 5 b is true when a is at most 5 away from b.', 'if px +/- 4 coin_x then'],
    '#': ['How many things are in a list (or letters in some text).', 'print(#enemies .. " left", 2, 2)'],
    '<=': ['Smaller than or the same.', null], '>=': ['Bigger than or the same.', null],
    '<': ['Smaller than.', null], '>': ['Bigger than.', null],
    '%': ['The remainder after dividing. x % 2 == 0 means x is even.', null],
    '--': ['A comment: PiLua ignores the rest of the line. Write notes to yourself!', '-- this is a note'],
  };
  const COLOUR_NAMES = ['black', 'dark blue', 'plum', 'dark green', 'brown', 'dark grey', 'light grey', 'white',
    'red', 'orange', 'yellow', 'green', 'blue', 'lavender', 'pink', 'peach'];
  const BUTTON_KEYS = { left: 'Left arrow', right: 'Right arrow', up: 'Up arrow', down: 'Down arrow', a: 'Z', b: 'X', x: 'A', y: 'S', bootsel: 'Space (on the Pico: the white BOOTSEL button)' };
  const KW = new Set(['and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function', 'if', 'in', 'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while']);

  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const re = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // a value from the running game, in words
  function showValue(v, depth) {
    if (v === undefined || v === null) return 'nil <span class="x-dim">(empty)</span>';
    if (typeof v === 'number') return esc(Number.isInteger(v) ? v : Math.round(v * 100) / 100);
    if (typeof v === 'string') return '"' + esc(v.length > 40 ? v.slice(0, 40) + '...' : v) + '"';
    if (typeof v === 'boolean') return String(v);
    if (typeof v === 'function') return 'a function';
    if (v instanceof Map) {
      if (depth) return 'a table';
      const parts = [];
      for (const [k, x] of v) {
        if (typeof k === 'object') continue;
        if (parts.length >= 6) { parts.push('...'); break; }
        parts.push((typeof k === 'number' ? '[' + k + ']' : esc(k)) + ' = ' + showValue(x, 1));
      }
      return parts.length ? '{ ' + parts.join(', ') + ' }' : '{ } <span class="x-dim">(empty table)</span>';
    }
    return esc(String(v));
  }

  // which function call is this spot inside, and which argument is it?
  function callAt(prefix) {
    const masked = prefix.replace(/"(?:[^"\\]|\\.)*("|$)|'(?:[^'\\]|\\.)*('|$)/g, (m) => m[0] + 'x'.repeat(m.length - 1));
    let depth = 0, commas = 0;
    for (let i = masked.length - 1; i >= 0; i--) {
      const c = masked[i];
      if (c === ')' || c === ']' || c === '}') depth++;
      else if (c === '(' || c === '[' || c === '{') {
        if (depth === 0) {
          if (c !== '(') return null;
          const m = /([A-Za-z_][\w]*(?:[.:][A-Za-z_]\w*)*)\s*$/.exec(masked.slice(0, i));
          return m ? { name: m[1], arg: commas } : null;
        }
        depth--;
      } else if (c === ',' && depth === 0) commas++;
    }
    return null;
  }

  // where is this name made / first set? -> { kind, script, line, text, args }
  function findDefinition(name, scripts) {
    const n = re(name);
    const fnRe = new RegExp('^\\s*(local\\s+)?function\\s+' + n + '\\s*\\(([^)]*)\\)|(^|[^.\\w])' + n + '\\s*=\\s*function\\s*\\(([^)]*)\\)');
    const setRe = new RegExp('(^|[^.\\w])' + n + '\\s*(,\\s*[\\w\\s,]*)?[-+*/]?=(?!=)|\\blocal\\s+([\\w\\s,]*\\b)?' + n + '\\b|\\bfor\\s+([\\w\\s,]*\\b)?' + n + '\\b|\\bfunction\\b[^(]*\\(([^)]*\\b)?' + n + '\\b');
    for (const s of scripts) {
      const lines = s.code.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const t = lines[i].replace(/--.*$/, '');
        const m = fnRe.exec(t);
        if (m) return { kind: 'function', script: s.name, line: i + 1, text: lines[i].trim(), args: (m[2] !== undefined ? m[2] : m[4] || '').trim(), local: !!m[1] };
      }
    }
    for (const s of scripts) {
      const lines = s.code.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const t = lines[i].replace(/--.*$/, '').replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""');
        const m = setRe.exec(t);
        if (m) {
          const kind = new RegExp('\\blocal\\s+([\\w\\s,]*\\b)?' + n + '\\b').test(t) ? 'local'
            : new RegExp('\\bfor\\s+([\\w\\s,]*\\b)?' + n + '\\b').test(t) ? 'loop'
            : new RegExp('\\bfunction\\b[^(]*\\(([^)]*\\b)?' + n + '\\b').test(t) ? 'param' : 'var';
          return { kind, script: s.name, line: i + 1, text: lines[i].trim() };
        }
      }
    }
    return null;
  }

  // the word (or operator) under column ch of a line
  function wordAt(text, ch) {
    const isW = (c) => /[\w]/.test(c || '');
    if (isW(text[ch])) {
      let a = ch, b = ch;
      while (a > 0 && isW(text[a - 1])) a--;
      while (b < text.length && isW(text[b])) b++;
      // include "machine." / "table." in front
      let full = text.slice(a, b), owner = null;
      const before = /([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\s*[.:]\s*$/.exec(text.slice(0, a));
      if (before) owner = before[1];
      return { kind: /^\d/.test(full) ? 'number' : 'word', word: full, owner, from: a, to: b };
    }
    for (const op of ['+/-', '...', '..', '==', '~=', '!=', '<=', '>=', '+=', '-=', '--', '=', '#', '<', '>', '%']) {
      for (let s = Math.max(0, ch - op.length + 1); s <= ch; s++)
        if (text.substr(s, op.length) === op) return { kind: 'op', word: op, from: s, to: s + op.length };
    }
    return null;
  }

  function inString(text, ch) {
    let q = null, start = -1;
    for (let i = 0; i < ch; i++) {
      const c = text[i];
      if (q) { if (c === '\\') i++; else if (c === q) q = null; }
      else if (c === '"' || c === "'") { q = c; start = i; }
      else if (c === '-' && text[i + 1] === '-') return { comment: true };
    }
    if (!q) return null;
    let end = text.indexOf(q, ch);
    if (end < 0) end = text.length;
    return { value: text.slice(start + 1, end), start };
  }

  function exampleHtml(ex) { return ex ? '<pre class="x-ex">' + esc(ex) + '</pre>' : ''; }

  function build(cm, pos, ctx) {
    const text = cm.getLine(pos.line);
    if (text === undefined) return null;
    const ch = pos.ch;
    const str = inString(text, ch);
    if (str && str.comment) return { html: '<b class="x-t">a comment</b>PiLua skips everything after <b>--</b>. It\'s a note for people reading the code.', from: text.indexOf('--'), to: text.length };
    if (str) {
      const call = callAt(text.slice(0, str.start));
      const v = str.value;
      if (call && /^(button|button_pressed|btn|btnp)$/.test(call.name) && BUTTON_KEYS[v])
        return { html: '<b class="x-t">the ' + esc(v.toUpperCase()) + ' button</b>In the preview, press <b>' + esc(BUTTON_KEYS[v]) + '</b>.', from: str.start, to: str.start + v.length + 2 };
      if (call && /^(spr|sprsize|sprframes|touching|drawSprite)$/.test(call.name.replace(/^screen\./, '')) && ctx.sprite) {
        const s = ctx.sprite(v.replace(/\.\d+$/, ''));
        if (s) return { html: '<b class="x-t">sprite "' + esc(s.name) + '"</b>' + s.w + ' × ' + s.h + ' pixels, ' + s.frames.length + ' frame' + (s.frames.length > 1 ? 's' : '') + '<canvas class="x-spr"></canvas>', sprite: s, from: str.start, to: str.start + v.length + 2 };
        return { html: '<b class="x-t">"' + esc(v) + '"</b><span class="x-bad">There is no sprite with this name!</span>', from: str.start, to: str.start + v.length + 2 };
      }
      if (call && /^(map|tile_at|set_tile|move_and_collide|solid_at|follow)$/.test(call.name) && ctx.maps) {
        const maps = ctx.maps();
        if (call.arg === (call.name === 'follow' ? 3 : 0)) return { html: maps.includes(v) ? '<b class="x-t">map "' + esc(v) + '"</b>A map from the map editor.' : '<b class="x-t">"' + esc(v) + '"</b><span class="x-bad">There is no map with this name!</span> Your maps: ' + esc(maps.join(', ') || 'none yet'), from: str.start, to: str.start + v.length + 2 };
      }
      return { html: '<b class="x-t">text</b>Anything between quotes is text (a "string"). PiLua shows it exactly as written.', from: str.start, to: str.start + v.length + 2 };
    }
    const w = wordAt(text, ch);
    if (!w) return null;
    const range = { from: w.from, to: w.to };

    if (w.kind === 'op') {
      if (w.word === '--') return Object.assign({ html: '<b class="x-t">a comment</b>' + OPS['--'][0] }, range);
      const o = OPS[w.word];
      return o ? Object.assign({ html: '<b class="x-t">' + esc(w.word) + '</b>' + o[0] + exampleHtml(o[1]) }, range) : null;
    }
    if (w.kind === 'number') {
      const call = callAt(text.slice(0, w.from));
      const sig = call && global.PFHints && PFHints.SIGS[call.name];
      const argName = sig && sig[0][call.arg];
      const n = +w.word;
      if (argName && /colou?r/.test(argName) && n >= 0 && n < 16 && Number.isInteger(n)) {
        const pal = ctx.palette ? ctx.palette() : [];
        const name = ctx.defaultPalette && pal[n] && pal[n].toLowerCase() === (ctx.defaultPalette[n] || '').toLowerCase() ? COLOUR_NAMES[n] : null;
        return Object.assign({ html: '<b class="x-t">colour ' + n + (name ? ': ' + name : '') + '</b><span class="x-sw" style="background:' + esc(pal[n] || '#000') + '"></span> Change the number to pick another colour (0-15).' + swatches(pal) }, range);
      }
      if (argName) return Object.assign({ html: '<b class="x-t">' + esc(w.word) + '</b>the <b>' + esc(argName.replace(/[\[\]]/g, '')) + '</b> for ' + esc(call.name) + '()' }, range);
      return null;
    }

    const name = w.word;
    const full = w.owner ? w.owner + '.' + name : name;
    const live = ctx.valueOf ? ctx.valueOf(w.owner ? w.owner.split('.')[0] : name) : null;
    const liveHtml = (v) => '<div class="x-live">right now: ' + showValue(v) + '</div>';

    // machine.led, table.insert, math.random ...
    if (w.owner) {
      if (WORDS[full]) return Object.assign({ html: '<b class="x-t">' + esc(full) + '</b>' + WORDS[full][0] + exampleHtml(WORDS[full][1]) }, range);
      const mem = global.PFHints && PFHints.MEMBERS[w.owner];
      if (mem) {
        const f = mem.find(([n]) => n.replace(/[(".]+$/, '').replace(/\(\)$/, '') === name);
        if (f) return Object.assign({ html: '<b class="x-t">' + esc(full) + '</b>' + esc(f[1] || 'part of ' + w.owner) }, range);
      }
      // a field of your own table: player.x
      let html = '<b class="x-t">' + esc(full) + '</b>The <b>' + esc(name) + '</b> stored inside <b>' + esc(w.owner) + '</b>.';
      if (live && live.known) {
        let v = live.value;
        for (const k of w.owner.split('.').slice(1).concat([name])) v = v instanceof Map ? v.get(k) : undefined;
        html += liveHtml(v);
      }
      return Object.assign({ html }, range);
    }
    if (WORDS[name] && (KW.has(name) || /^_(init|update|draw)$/.test(name))) {
      return Object.assign({ html: '<b class="x-t">' + esc(name) + '</b>' + WORDS[name][0] + exampleHtml(WORDS[name][1]) }, range);
    }
    const scripts = ctx.scripts ? ctx.scripts() : [];
    const api = global.Transpiler ? Transpiler.API : [];
    const def = findDefinition(name, scripts);
    if (!def || WORDS[name] && api.includes(name)) {
      if (WORDS[name]) {
        const sig = global.PFHints && PFHints.SIGS[name];
        const head = sig ? esc(name) + '(' + sig[0].map(esc).join(', ') + ')' : esc(name);
        return Object.assign({ html: '<b class="x-t">' + head + '</b>' + WORDS[name][0] + exampleHtml(WORDS[name][1]) }, range);
      }
      const g = global.PFHints && PFHints.GLOBALS.find(([t]) => t.replace(/[(".]+$/, '').replace(/\(\)$/, '') === name);
      if (g) return Object.assign({ html: '<b class="x-t">' + esc(name) + '</b>' + esc(g[1]) }, range);
    }
    if (def) {
      const where = ' on <b>line ' + def.line + '</b>' + (scripts.length > 1 ? ' of ' + esc(def.script) + '.lua' : '');
      let html;
      if (def.kind === 'function') html = '<b class="x-t">' + esc(name) + '(' + esc(def.args) + ')</b>Your own function, made' + where + '. Write <b>' + esc(name) + '(' + esc(def.args) + ')</b> to run its code.';
      else if (def.kind === 'local') html = '<b class="x-t">' + esc(name) + '</b>A local variable: it only exists inside the part of the code where it\'s made' + where + '.';
      else if (def.kind === 'loop') html = '<b class="x-t">' + esc(name) + '</b>The loop\'s counter: it changes every time the loop goes round. Made' + where + '.';
      else if (def.kind === 'param') html = '<b class="x-t">' + esc(name) + '</b>A value handed to the function when it is called. Made' + where + '.';
      else html = '<b class="x-t">' + esc(name) + '</b>Your variable: a box that holds a value. First set' + where + ':<pre class="x-ex">' + esc(def.text) + '</pre>';
      if (live && live.known && def.kind !== 'function') html += liveHtml(live.value);
      return Object.assign({ html }, range);
    }
    if (api.includes(name)) return Object.assign({ html: '<b class="x-t">' + esc(name) + '</b>Built into PiLua. See Help for more.' }, range);
    if (/^[A-Za-z_]/.test(name) && name.length > 1) {
      const like = global.PFFriendly && PFFriendly.closest(name, [...(PFFriendly.assignedNames(scripts.map(s => s.code).join('\n')))].concat(api));
      return Object.assign({ html: '<b class="x-t">' + esc(name) + '</b><span class="x-bad">This name is never given a value, so it is nil (empty).</span>' + (like ? ' Did you mean <b>' + esc(like) + '</b>?' : '') }, range);
    }
    return null;
  }

  function swatches(pal) {
    return '<div class="x-pal">' + pal.map((c, i) => '<span title="' + i + '" style="background:' + esc(c) + '">' + i + '</span>').join('') + '</div>';
  }

  function attach(cm, ctx) {
    const box = document.createElement('div');
    box.className = 'xbox';
    document.body.appendChild(box);
    let timer = 0, shownKey = '', mark = null;
    const hide = () => { clearTimeout(timer); box.style.display = 'none'; shownKey = ''; if (mark) { mark.clear(); mark = null; } };
    const wrap = cm.getWrapperElement();
    wrap.addEventListener('mousemove', (e) => {
      clearTimeout(timer);
      if (e.buttons) { hide(); return; }
      const x = e.clientX, y = e.clientY;
      timer = setTimeout(() => {
        const pos = cm.coordsChar({ left: x, top: y }, 'window');
        // only when the mouse is really over a letter (not past the end of the line)
        const c = cm.charCoords(pos, 'window');
        if (x < c.left - 1 || x > c.right + 1 || y < c.top || y > c.bottom || pos.outside) {
          const c2 = pos.ch > 0 ? cm.charCoords({ line: pos.line, ch: pos.ch - 1 }, 'window') : null;
          if (!c2 || x < c2.left || x > c2.right || y < c2.top || y > c2.bottom) { hide(); return; }
          pos.ch--;
        }
        const t = cm.getLine(pos.line) || '';
        if (pos.ch >= t.length) { hide(); return; }
        let info;
        try { info = build(cm, pos, ctx); } catch (err) { info = null; }
        if (!info) { hide(); return; }
        const key = pos.line + ':' + info.from + ':' + info.html;
        if (key === shownKey) return;
        hide();
        shownKey = key;
        box.innerHTML = info.html;
        if (info.sprite) drawSprite(box.querySelector('canvas'), info.sprite, ctx);
        box.style.display = 'block';
        mark = cm.markText({ line: pos.line, ch: info.from }, { line: pos.line, ch: info.to }, { className: 'x-hover' });
        const a = cm.charCoords({ line: pos.line, ch: info.from }, 'window');
        const h = box.offsetHeight, wdt = box.offsetWidth;
        box.style.left = Math.max(4, Math.min(a.left, innerWidth - wdt - 8)) + 'px';
        box.style.top = (a.bottom + 6 + h > innerHeight - 4 ? a.top - h - 6 : a.bottom + 6) + 'px';
      }, 350);
    });
    wrap.addEventListener('mouseleave', hide);
    wrap.addEventListener('mousedown', hide);
    cm.on('keydown', hide);
    cm.on('scroll', hide);
  }

  function drawSprite(cv, s, ctx) {
    if (!cv) return;
    const pal = ctx.palette ? ctx.palette() : [];
    const k = Math.max(1, Math.floor(64 / Math.max(s.w, s.h)));
    cv.width = s.w * k; cv.height = s.h * k;
    const g = cv.getContext('2d');
    const f = s.frames[0];
    const tr = ctx.transparent ? ctx.transparent() : -1;
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
      const c = f[y * s.w + x];
      if (c === tr || c < 0 || c === null || c === undefined) continue;
      g.fillStyle = pal[c] || '#000'; g.fillRect(x * k, y * k, k, k);
    }
  }

  global.PFExplain = { attach, build, WORDS };
})(window);
