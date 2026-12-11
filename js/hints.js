// PiLua - code suggestions (autocomplete) for the Lua editor.
// PFHints.attach(cm, getSpriteNames, getAllCode) turns it on for a CodeMirror editor.
(function (global) {
  'use strict';

  // [what gets typed, short description]. A trailing "(" means "function: put the cursor inside".
  const GLOBALS = [
    ['button("', 'true while a button is held'],
    ['button_pressed("', 'true once, when a button goes down'],
    ['mouse_x()', 'mouse position across, in game pixels'],
    ['mouse_y()', 'mouse position down, in game pixels'],
    ['mouse_button("', 'true while a mouse button is held'],
    ['mouse_pressed("', 'true once, when a mouse button is clicked'],
    ['mouse_wheel()', 'scroll wheel steps this frame (+ up, - down)'],
    ['draw_mouse(', 'the arrow mouse pointer: draw_mouse(tip colour), last in _draw'],
    ['neopixel(', 'RGB LED colour: neopixel(c) or neopixel(r, g, b)'],
    ['save_data(', 'keep a value after power off: save_data("best", score)'],
    ['load_data(', 'read a saved value: load_data("best", 0)'],
    ['cls(','clear the screen: cls(colour)'],
    ['spr("', 'draw a sprite: spr("name", x, y)'],
    ['print("', 'draw text: print("hi", x, y, colour)'],
    ['rectfill(', 'filled box: rectfill(x, y, w, h, colour)'],
    ['rect(', 'box outline: rect(x, y, w, h, colour)'],
    ['circfill(', 'filled circle: circfill(x, y, r, colour)'],
    ['circ(', 'circle outline: circ(x, y, r, colour)'],
    ['line(', 'line(x1, y1, x2, y2, colour)'],
    ['pset(', 'one pixel: pset(x, y, colour)'],
    ['pget(', 'colour of a pixel: pget(x, y)'],
    ['camera(', 'scroll everything: camera(x, y)'],
    ['zoom(', 'zoom in: zoom(1.5, x, y)  back: zoom(1)'],
    ['textw(', 'width of some text in pixels'],
    ['sprsize("', 'w, h of a sprite'],
    ['sprframes("', 'number of animation frames in a sprite'],
    ['SCREEN_W', 'game width in pixels'],
    ['SCREEN_H', 'game height in pixels'],
    ['screen.', 'microStudio-style drawing (screen.drawSprite ...)'],
    ['machine.', 'Pico hardware (clock speed, LED, backlight ...)'],
    ['rnd(', 'random number 0 to n: rnd(10)'],
    ['irnd(', 'random whole number: irnd(1, 6)'],
    ['flr(', 'round down'],
    ['ceil(', 'round up'],
    ['abs(', 'remove the minus sign'],
    ['min(', 'smallest of some numbers'],
    ['max(', 'biggest of some numbers'],
    ['mid(', 'middle of three numbers'],
    ['clamp(', 'keep a value in a range: clamp(v, lo, hi)'],
    ['sqrt(', 'square root'],
    ['sin(', 'sine (radians)'],
    ['cos(', 'cosine (radians)'],
    ['atan2(', 'angle from y, x'],
    ['sgn(', '-1, 0 or 1'],
    ['dist(', 'distance: dist(x1, y1, x2, y2)'],
    ['move_towards(', 'x, y = move_towards(x, y, target_x, target_y, speed)'],
    ['near(', 'near(a, b, range): a is within range of b  (same as a +/- range b)'],
    ['lerp(', 'smooth: z = lerp(z, target, 0.1) every frame'],
    ['touching(', 'touching("player", "coin"): do the hitboxes overlap?'],
    ['hitbox("', 'x, y, w, h of a sprite\'s hitbox'],
    ['map(', 'map("level1", x, y): draw a map from the map editor'],
    ['tile_at(', 'tile_at("level1", x, y): sprite name there, nil = empty'],
    ['set_tile(', 'set_tile("level1", x, y, "coin") / nil to empty'],
    ['beep(', 'beep("C5", 100): play a note (needs a buzzer pin on the Pico)'],
    ['particles(', 'particles(x, y, colour, amount, speed): a burst of dots (explosions, sparkles)'],
    ['draw_particles()', 'draw the particles now, with the camera'],
    ['move_and_collide(', 'x, y = move_and_collide("level1", x, y, dx, dy, w, h): stops at solid tiles'],
    ['solid_at(', 'solid_at("level1", x, y): a solid tile there?'],
    ['follow(', 'follow(px, py, 0.15, "level1"): camera glides after the player'],
    ['scene(', 'scene("menu"): run menu_update / menu_draw from now on'],
    ['tune(', 'tune("C4 E4 G4 C5:2", 150): play a melody'],
    ['sfx(', 'sfx("jump"): play a sound from the Sounds editor'],
    ['link_send(', 'link_send(value): send a value to the other board (two-player link)'],
    ['link_recv(', 'link_recv(): the next value from the other board, or nil'],
    ['link_connected(', 'link_connected(): true while the other board is there'],
    ['wifi_recv(', 'wifi_recv(): the next line a phone or PC sent over the ESP-01 Wi-Fi, or nil'],
    ['wifi_send(', 'wifi_send(text): send a line to everyone connected to the ESP-01 Wi-Fi'],
    ['wifi_clients(', 'wifi_clients(): how many phones / PCs are connected (ESP-01)'],
    ['wifi_ready(', 'wifi_ready(): true when the ESP-01 Wi-Fi network is up'],
    ['spr_rot(', 'spr_rot("ship", x, y, angle, scale): a sprite turned and/or bigger'],
    ['spr_scale(', 'spr_scale("coin", x, y, 2): a sprite twice as big'],
    ['add_score(', 'add_score(name, score): put a score in the top 10 (gives its place or nil)'],
    ['is_high_score(', 'is_high_score(score): true if it would get into the top 10'],
    ['high_scores(', 'high_scores(): the top 10 as a list of {name=, score=}'],
    ['draw_scores(', 'draw_scores(x, y, colour): draw the top 10 table'],
    ['name_entry(', 'name_entry(x, y, colour): 3-letter name entry; gives the name when done'],
    ['clear_scores(', 'clear_scores(): empty the top 10'],
    ['after(', 'after(2, function() ... end): do something once, 2 seconds from now'],
    ['every(', 'every(0.5, function() ... end): do something every half second'],
    ['cancel(', 'cancel(n): stop a timer from after / every'],
    ['tween(', 'tween(player, "x", 100, 0.5, "bounce"): glide a value smoothly'],
    ['tweening(', 'tweening(player): true while it is still gliding'],
    ['shake(', 'shake(3, 0.4): shake the screen'],
    ['flash(', 'flash(7): one frame of white'],
    ['fade(', 'fade(1, 0.5): fade to black in half a second; fade(0) back'],
    ['transition(', 'transition("wipe", 0.6, "level2"): wipe to another scene'],
    ['pal(', 'pal(8, 12): draw colour 8 as colour 12; pal() resets'],
    ['tilt(', 'tilt(): how far the board leans, x, y from -1 to 1 (MPU6050)'],
    ['joystick(', 'joystick(): the analog stick, x, y from -1 to 1'],
    ['vibrate(', 'vibrate(100): buzz the vibration motor for 100 ms'],
    ['touch(', 'local x, y, down = touch(): where the pen / finger is on a touchscreen'],
    ['touch_raw(', 'print(touch_raw()): the touch chip numbers, for calibrating'],
    ['touch_button(', 'touch_button("a", 4, 100, 24, 16, "JUMP"): a button on the touchscreen that presses A'],
    ['touch_calibrate(', 'touch_calibrate(): tap 4 crosses to line the pen up again'],
    ['save_slot(', 'save_slot(1): save_data / load_data use save slot 1'],
    ['slot_used(', 'if slot_used(1) then ... : is there a save in slot 1?'],
    ['clear_slot(', 'clear_slot(1): delete the save in slot 1'],
    ['music(', 'music("theme"): loop a sound as music; music() stops it'],
    ['sound_playing(', 'sound_playing(): true while an effect plays; sound_playing("music") for the music'],
    ['collide(', 'do two boxes overlap?'],
    ['time()', 'seconds since the game started'],
    ['log(', 'print to the console'],
    ['pin_write(', 'switch a pin on/off: pin_write(15, true)'],
    ['pin_read(', 'read a pin: pin_read(14)'],
    ['analog_read(', 'read GP26-28 as 0 to 1'],
    ['tostring(', 'turn a value into text'],
    ['tonumber(', 'turn text into a number'],
    ['type(', 'what kind of value it is'],
    ['pairs(', 'loop over every key in a table'],
    ['ipairs(', 'loop over a list in order'],
    ['setmetatable(', 'make classes/objects'],
    ['table.', 'insert, remove, concat'],
    ['math.', 'floor, random, pi ...'],
    ['string.', 'sub, upper, format ...'],
  ];
  // snippets: label, text to insert, description
  const SNIPPETS = [
    ['function _init()', 'function _init()\n  \nend', 'runs once at the start'],
    ['function _update()', 'function _update()\n  \nend', 'runs every frame: move & check buttons'],
    ['function _draw()', 'function _draw()\n  cls(1)\n  \nend', 'runs every frame: draw'],
    ['if ... then', 'if  then\n  \nend', 'do something when true'],
    ['for i = 1, 10 do', 'for i = 1, 10 do\n  \nend', 'repeat a number of times'],
    ['for _, v in ipairs(list) do', 'for _, v in ipairs(list) do\n  \nend', 'go through a list'],
    ['while ... do', 'while  do\n  \nend', 'repeat while true'],
    ['local function', 'local function name()\n  \nend', 'a helper function'],
  ];
  const KEYWORDS = ['and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function', 'if', 'in', 'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while'];
  const MEMBERS = {
    machine: [
      ['clock_speed', 'speed in MHz: machine.clock_speed = 250'],
      ['led', 'board LED: machine.led = true'],
      ['backlight', 'screen brightness 0-100'],
      ['temperature', 'chip temperature in °C'],
      ['free_memory', 'free memory in KB'],
      ['restart()', 'restart the Pico'],
    ],
    screen: [
      ['clear(', 'screen.clear(colour)'],
      ['drawSprite("', 'screen.drawSprite("name", x, y)'],
      ['drawText("', 'screen.drawText("text", x, y, size, colour)'],
      ['fillRect(', 'screen.fillRect(x, y, w, h, colour)'],
      ['drawRect(', 'screen.drawRect(x, y, w, h, colour)'],
      ['fillRound(', 'screen.fillRound(x, y, w, h, colour)'],
      ['drawRound(', 'screen.drawRound(x, y, w, h, colour)'],
      ['drawLine(', 'screen.drawLine(x1, y1, x2, y2, colour)'],
      ['setPixel(', 'screen.setPixel(x, y, colour)'],
      ['width', 'game width in pixels'],
      ['height', 'game height in pixels'],
    ],
    math: [['floor(', ''], ['ceil(', ''], ['abs(', ''], ['sqrt(', ''], ['sin(', ''], ['cos(', ''], ['atan(', ''], ['min(', ''], ['max(', ''], ['random(', 'math.random(1, 6)'], ['pi', '3.14159...'], ['huge', 'infinity']],
    string: [['sub(', 'part of a text'], ['len(', 'length'], ['upper(', ''], ['lower(', ''], ['rep(', 'repeat text'], ['format(', 'string.format("%d", n)'], ['find(', '']],
    table: [['insert(', 'add to a list'], ['remove(', 'take out of a list'], ['concat(', 'join a list into text']],
  };
  const BUTTONS = ['left', 'right', 'up', 'down', 'a', 'b', 'x', 'y', 'bootsel'];

  // argument hints: name -> [arguments, what it does]. [brackets] = optional
  const BTN = ['name'], BTN_D = 'name is "left" "right" "up" "down" "a" "b" "x" "y", or "bootsel" (the Pico\'s own white button)';
  const SIGS = {
    spr: [['name', 'x', 'y', '[flip_x]', '[flip_y]'], 'draw a sprite'],
    print: [['text', 'x', 'y', '[colour]'], 'draw text'],
    cls: [['[colour]'], 'clear the screen'],
    rect: [['x', 'y', 'w', 'h', '[colour]'], 'box outline'],
    rectfill: [['x', 'y', 'w', 'h', '[colour]'], 'filled box'],
    circ: [['x', 'y', 'radius', '[colour]'], 'circle outline'],
    circfill: [['x', 'y', 'radius', '[colour]'], 'filled circle'],
    line: [['x1', 'y1', 'x2', 'y2', '[colour]'], 'draw a line'],
    pset: [['x', 'y', '[colour]'], 'set one pixel'],
    pget: [['x', 'y'], 'colour of a pixel'],
    camera: [['[x]', '[y]'], 'scroll everything drawn after this'],
    zoom: [['z', '[x]', '[y]'], 'show the area around x, y z times bigger (1-4)'],
    textw: [['text'], 'width of text in pixels'],
    sprsize: [['name'], 'returns w, h'],
    sprframes: [['name'], 'returns the number of frames'],
    button: [BTN, 'true while held. ' + BTN_D], button_pressed: [BTN, 'true once when pressed. ' + BTN_D],
    btn: [BTN, BTN_D], btnp: [BTN, BTN_D],
    mouse_x: [[], 'mouse position across (0 to SCREEN_W-1)'], mouse_y: [[], 'mouse position down (0 to SCREEN_H-1)'],
    mouse_button: [['[name]'], 'true while held. name is "left" "right" "middle" (default "left")'],
    mouse_pressed: [['[name]'], 'true once when clicked. name is "left" "right" "middle" (default "left")'],
    mouse_wheel: [[], 'scroll wheel steps since the last frame: positive = up, negative = down'],
    draw_mouse: [['[c]'], 'draw the arrow mouse pointer at the mouse (tip colour c). Draw it last'],
    save_data: [['name', 'value'], 'keep a number / text / true-false even after switching off'],
    load_data: [['name', 'default'], 'a value saved with save_data (default if there is none yet)'],
    neopixel: [['c or r', 'g', 'b'], 'colour the RGB LED on the board (YD-RP2040: GP23); no arguments = off'],
    rnd: [['[max]'], 'random number from 0 up to max'],
    irnd: [['min', 'max'], 'random whole number, both ends included'],
    flr: [['number'], 'round down'], ceil: [['number'], 'round up'], abs: [['number'], 'remove the minus'],
    min: [['a', 'b', '...'], 'smallest'], max: [['a', 'b', '...'], 'biggest'], mid: [['a', 'b', 'c'], 'middle value'],
    clamp: [['value', 'low', 'high'], 'keep value between low and high'],
    sqrt: [['number'], 'square root'], sin: [['angle'], 'radians'], cos: [['angle'], 'radians'], atan2: [['y', 'x'], 'angle in radians'],
    sgn: [['number'], '-1, 0 or 1'],
    dist: [['x1', 'y1', 'x2', 'y2'], 'distance between two points'],
    touching: [['sprite_a', 'ax', 'ay', 'sprite_b', 'bx', 'by'], 'true when the hitboxes overlap. Also touching("a", "b"), touching("a", x, y), touching("a", x, y, level1) = on a solid tile'],
    hitbox: [['name'], 'returns x, y, w, h of the hitbox inside the sprite'],
    map: [['map_name', '[x]', '[y]', '["front"]'], 'draw a map from the map editor; "front" draws its front layer (call it after the player)'],
    tile_at: [['map_name', 'x', 'y'], 'sprite name at that pixel of the map (nil = empty)'],
    set_tile: [['map_name', 'x', 'y', 'sprite'], 'change a tile; nil empties it'],
    move_and_collide: [['map_name', 'x', 'y', 'dx', 'dy', '[w]', '[h]'], 'returns new x, y (and hit_x, hit_y); stops at solid tiles'],
    solid_at: [['map_name', 'x', 'y'], 'true if that spot is a solid tile'],
    follow: [['x', 'y', '[smooth]', '[map_name]'], 'camera glides after x, y; map_name stops it at the map edges'],
    scene: [['name'], 'name_init() once, then name_update / name_draw every frame; scene() = back to _update / _draw'],
    particles: [['x', 'y', '[colour]', '[amount]', '[speed]', '[life]'], 'a burst of dots that fly out and fade'],
    beep: [['note', '[ms]', '[volume]'], 'play a note like "C5" or a frequency; beep() stops'],
    tune: [['"C4 E4 G4"', '[ms]', '[volume]'], 'play notes one after another; "C4:2" = longer, "R" = rest'],
    sfx: [['"name"'], 'play a sound made in the Sounds editor (sfx() stops it)'],
    link_send: [['value'], 'send a number, string, true/false or table to the other board'],
    link_recv: [[], 'the next value the other board sent, or nil'],
    link_connected: [[], 'true while the other board is wired up and running'],
    wifi_recv: [[], 'the next line typed by a phone or PC on the ESP-01 Wi-Fi, or nil'],
    wifi_send: [['text'], 'send a line to every phone / PC connected to the ESP-01 Wi-Fi'],
    wifi_clients: [[], 'how many phones / PCs are connected to the game'],
    wifi_ready: [[], 'true when the ESP-01 made its Wi-Fi network'],
    spr_rot: [['sprite', 'x', 'y', 'angle', '[scale]'], 'draw a sprite turned clockwise by angle degrees around its middle, scale times bigger'],
    spr_scale: [['sprite', 'x', 'y', 'scale'], 'draw a sprite scale times bigger (keeps the same middle)'],
    add_score: [['name', 'score'], 'put a score in the top 10 kept on the board; gives its place 1-10 or nil'],
    is_high_score: [['score'], 'true if the score would get into the top 10'],
    high_scores: [[], 'the top 10: a list of {name = "ABC", score = 120}'],
    draw_scores: [['x', 'y', '[colour]', '[how_many]'], 'draw the top 10 table'],
    name_entry: [['x', 'y', '[colour]'], 'arcade name entry: up/down letter, left/right move, A done; gives the name, nil until then'],
    clear_scores: [[], 'empty the top 10'],
    after: [['seconds', 'function'], 'call the function once, that many seconds from now; gives a number for cancel'],
    every: [['seconds', 'function'], 'call the function again and again; gives a number for cancel'],
    cancel: [['[timer]'], 'stop a timer (no number: stop them all)'],
    tween: [['table', '"key"', 'to', '[seconds]', '[ease]', '[done]'], 'glide table.key to a value. ease: "out" "in" "inout" "linear" "bounce" "elastic" "back"'],
    tweening: [['[table]', '["key"]'], 'true while something is still gliding'],
    shake: [['[strength]', '[seconds]'], 'shake the screen (default 2 pixels, 0.3 s)'],
    flash: [['[colour]', '[frames]'], 'fill the screen with a colour for a frame (hits, lightning)'],
    fade: [['amount', '[seconds]', '[colour]'], '0 = normal, 1 = all black (or all that colour); with seconds it glides there'],
    transition: [['"fade" / "wipe" / "bars"', '[seconds]', '[scene or function]'], 'close the screen, switch scene halfway, open it again'],
    pal: [['[colour]', '[new_colour]'], 'draw one colour as another (sprites too); pal() puts them all back'],
    tilt: [[], 'x, y from -1 to 1: how far the board leans (MPU6050 sensor); the mouse in the preview'],
    joystick: [[], 'x, y from -1 to 1 from an analog stick; the arrow keys in the preview'],
    vibrate: [['[ms]', '[strength]'], 'buzz a vibration motor; vibrate(0) stops'],
    touch: [[], 'x, y, down: where the pen or finger is on a touchscreen'],
    touch_raw: [[], 'raw x, raw y, pressure from the touch chip (for calibrating)'],
    touch_button: [['name', 'x', 'y', 'w', 'h', '[label]'], 'a button on the touchscreen: touching it presses that button'],
    touch_calibrate: [[], 'show 4 crosses to tap, to line the pen up with the screen'],
    save_slot: [['[n]'], 'save_data / load_data use save slot n from now on (no n: no slot)'],
    slot_used: [['n'], 'true if save slot n has something saved'],
    clear_slot: [['n'], 'delete everything saved in slot n'],
    music: [['"name"', '[loop]'], 'play a sound over and over as music; music() stops; music("x", false) plays it once'],
    sound_playing: [['["music"]'], 'true while a sound effect (or the music) is playing'],
    lerp: [['a', 'b', 't'], 't of the way from a to b (0 = a, 1 = b). z = lerp(z, target, 0.1) each frame glides smoothly'],
    near: [['a', 'b', 'range'], 'true when a is within range of b (a +/- range b)'],
    move_towards: [['x', 'y', 'target_x', 'target_y', 'speed'], 'returns the new x, y: a step towards the target (stops on it)'],
    collide: [['ax', 'ay', 'aw', 'ah', 'bx', 'by', 'bw', 'bh'], 'true if box a and box b overlap'],
    time: [[], 'seconds since the game started'],
    log: [['...'], 'print values to the console'],
    pin_write: [['pin', 'on'], 'switch a GPIO pin on (true) or off (false)'],
    pin_read: [['pin'], 'true if the pin is high'],
    analog_read: [['pin'], 'GP26, 27 or 28 as 0 to 1'],
    tostring: [['value'], ''], tonumber: [['text'], ''], type: [['value'], ''],
    pairs: [['table'], ''], ipairs: [['list'], ''], setmetatable: [['table', 'metatable'], ''],
    'machine.restart': [[], 'restart the Pico'],
    'screen.clear': [['[colour]'], ''],
    'screen.drawSprite': [['name', 'x', 'y'], 'draw a sprite'],
    'screen.drawText': [['text', 'x', 'y', 'size', 'colour'], 'size is ignored'],
    'screen.fillRect': [['x', 'y', 'w', 'h', 'colour'], ''], 'screen.drawRect': [['x', 'y', 'w', 'h', 'colour'], ''],
    'screen.fillRound': [['x', 'y', 'w', 'h', 'colour'], 'circle centred on x, y'], 'screen.drawRound': [['x', 'y', 'w', 'h', 'colour'], 'circle centred on x, y'],
    'screen.drawLine': [['x1', 'y1', 'x2', 'y2', 'colour'], ''], 'screen.setPixel': [['x', 'y', 'colour'], ''],
    'table.insert': [['list', '[position]', 'value'], 'add to a list'], 'table.remove': [['list', '[position]'], 'take out (and return) an item'],
    'table.concat': [['list', '[separator]'], 'join into text'],
    'math.random': [['[min]', '[max]'], ''], 'math.floor': [['number'], ''], 'math.max': [['a', 'b', '...'], ''], 'math.min': [['a', 'b', '...'], ''],
    'string.sub': [['text', 'start', '[end]'], 'part of a text'], 'string.format': [['pattern', '...'], 'e.g. string.format("%d pts", score)'],
    'string.rep': [['text', 'count'], ''], 'string.upper': [['text'], ''], 'string.lower': [['text'], ''], 'string.len': [['text'], ''],
  };

  // which call is the cursor inside, and which argument? (looks at the current line)
  function callAt(prefix) {
    // blank out string contents so their ( , ) don't count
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

  // your own functions: function name(a, b) / local function name(a) / name = function(a)
  function userSigs(code) {
    const out = {};
    const re = /function\s+([A-Za-z_][\w.:]*)\s*\(([^)]*)\)|([A-Za-z_][\w.]*)\s*=\s*function\s*\(([^)]*)\)/g;
    let m;
    while ((m = re.exec(code))) {
      let name = m[1] || m[3];
      let args = (m[2] !== undefined ? m[2] : m[4]).split(',').map(s => s.trim()).filter(Boolean);
      out[name] = [args, 'your function'];
      if (name.includes(':')) out[name.replace(':', '.')] = [['self'].concat(args), 'your function'];
    }
    return out;
  }

  function item(text, desc, kind, label) {
    return {
      text, displayText: label || text, kind, desc,
      render(el, self, d) {
        el.innerHTML = '';
        const a = document.createElement('span'); a.className = 'hint-name ' + (d.kind || ''); a.textContent = d.displayText;
        el.appendChild(a);
        if (d.desc) { const b = document.createElement('span'); b.className = 'hint-desc'; b.textContent = d.desc; el.appendChild(b); }
      },
    };
  }

  function attach(cm, spriteNames, allCode) {
    const hint = (ed) => {
      const cur = ed.getCursor();
      const tok = ed.getTokenAt(cur);
      if (tok.type === 'comment') return null;
      const line = ed.getLine(cur.line).slice(0, cur.ch);
      const P = (ch) => ({ line: cur.line, ch });

      // inside a string right after button(" / spr(" ...
      let m = /\b(button|button_pressed|btn|btnp)\(\s*"([a-z]*)$/.exec(line);
      if (m) {
        const list = BUTTONS.filter(b => b.startsWith(m[2])).map(b => item(b + '")', 'button', 'str', b));
        return list.length ? { list, from: P(cur.ch - m[2].length), to: P(cur.ch) } : null;
      }
      m = /\b(mouse_button|mouse_pressed)\(\s*"([a-z]*)$/.exec(line);
      if (m) {
        const list = ['left', 'right', 'middle'].filter(b => b.startsWith(m[2])).map(b => item(b + '")', 'mouse button', 'str', b));
        return list.length ? { list, from: P(cur.ch - m[2].length), to: P(cur.ch) } : null;
      }
      m = /\b(spr|sprsize|sprframes|drawSprite)\(\s*"([\w\-.]*)$/.exec(line);
      if (m) {
        const list = spriteNames().filter(n => n.startsWith(m[2])).map(n => item(n + '"', 'sprite', 'str', n));
        return list.length ? { list, from: P(cur.ch - m[2].length), to: P(cur.ch) } : null;
      }
      if (tok.type === 'string') return null;

      // after machine. / screen. / math. ...
      m = /\b([A-Za-z_]\w*)\.(\w*)$/.exec(line);
      if (m) {
        const mem = MEMBERS[m[1]];
        if (!mem) return null;
        const list = mem.filter(([n]) => n.toLowerCase().startsWith(m[2].toLowerCase())).map(([n, d]) => item(n, d, 'fn'));
        return list.length ? { list, from: P(cur.ch - m[2].length), to: P(cur.ch) } : null;
      }

      // a template typed with spaces in it, e.g. "function _up" -> function _update()
      const typed = line.replace(/^\s+/, '');
      if (/\s/.test(typed)) {
        const snips = SNIPPETS.filter(([label]) => label.toLowerCase().startsWith(typed.toLowerCase()) && label !== typed);
        if (snips.length) {
          const res = { list: snips.map(([label, text, d]) => item(text, d, 'snip', label)), from: P(cur.ch - typed.length), to: P(cur.ch) };
          CodeMirror.on(res, 'pick', (it) => afterSnippet(ed, it, res.from));
          return res;
        }
      }

      // a plain word
      m = /[A-Za-z_]\w*$/.exec(line);
      if (!m) return null;
      const w = m[0], lw = w.toLowerCase();
      const seen = new Set();
      const list = [];
      const add = (it) => { if (!seen.has(it.displayText)) { seen.add(it.displayText); list.push(it); } };
      const starts = (s) => s.toLowerCase().startsWith(lw);
      for (const [label, text, d] of SNIPPETS) if (starts(label)) add(item(text, d, 'snip', label));
      for (const [t, d] of GLOBALS) if (starts(t)) add(item(t, d, 'fn', t.replace(/[(".]+$/, '')));
      for (const k of KEYWORDS) if (starts(k) && k !== w) add(item(k, '', 'kw'));
      // your own variables & functions from all scripts
      const words = new Set((allCode().match(/[A-Za-z_]\w{2,}/g) || []));
      for (const v of words) if (starts(v) && v !== w && !KEYWORDS.includes(v)) add(item(v, '', 'var'));
      if (!list.length || (list.length === 1 && list[0].displayText === w)) return null;
      const res = { list: list.slice(0, 40), from: P(cur.ch - w.length), to: P(cur.ch) };
      CodeMirror.on(res, 'pick', (it) => afterSnippet(ed, it, res.from));
      return res;
    };

    // after picking a snippet: indent it and put the cursor where you type next
    function afterSnippet(ed, it, from) {
      if (it.kind !== 'snip') return;
      const n = it.text.split('\n').length;
      // keep the template's own indent, shifted to match the line it was typed on
      const base = (/^\s*/.exec(ed.getLine(from.line)) || [''])[0];
      if (base) for (let l = from.line + 1; l < from.line + n; l++) ed.replaceRange(base, { line: l, ch: 0 });
      const first = ed.getLine(from.line);
      const gap = first.indexOf('  then') >= 0 ? first.indexOf('  then') + 1 : first.indexOf('  do') >= 0 ? first.indexOf('  do') + 1 : -1;
      if (gap >= 0) { ed.setCursor({ line: from.line, ch: gap }); return; }
      // otherwise: the first empty line inside the template
      for (let l = from.line + 1; l < from.line + n; l++) {
        if (/^\s*$/.test(ed.getLine(l))) { ed.setCursor({ line: l, ch: ed.getLine(l).length }); return; }
      }
      ed.setCursor({ line: from.line + 1, ch: ed.getLine(from.line + 1).length });
    }

    // ---- argument hint tooltip: shows e.g.  spr(name, x, y, [flip_x])  with the current one bold
    const tip = document.createElement('div');
    tip.className = 'sighint';
    document.body.appendChild(tip);
    let userCache = { code: null, sigs: {} };
    function lookup(name) {
      if (SIGS[name]) return SIGS[name];
      const code = allCode();
      if (code !== userCache.code) userCache = { code, sigs: userSigs(code) };
      const u = userCache.sigs;
      if (u[name]) return u[name];
      const meth = /[:.]([A-Za-z_]\w*)$/.exec(name);           // obj:method( -> any "Something:method"
      if (meth) for (const k in u) if (k.endsWith(':' + meth[1])) return u[k];
      return null;
    }
    function updateTip() {
      const cur = cm.getCursor();
      const tok = cm.getTokenAt(cur);
      const call = tok.type === 'comment' ? null : callAt(cm.getLine(cur.line).slice(0, cur.ch));
      const sig = call && lookup(call.name);
      if (!sig || !cm.hasFocus()) { tip.style.display = 'none'; return; }
      const [args, desc] = sig;
      const shown = call.name.replace(':', ':');
      const last = args.length - 1;
      const parts = args.map((a, i) => {
        const on = i === call.arg || (a === '...' && call.arg >= i) || (i === last && args[last] === '...' && call.arg > last);
        return '<span class="' + (on ? 'arg on' : 'arg') + '">' + a.replace(/</g, '&lt;') + '</span>';
      });
      tip.innerHTML = '<span class="fn">' + shown + '</span>(' + parts.join(', ') + ')' + (desc ? '<span class="d">' + desc + '</span>' : '');
      tip.style.display = 'block';
      const c = cm.cursorCoords(true, 'window');
      const h = tip.offsetHeight;
      tip.style.left = Math.max(4, Math.min(c.left - 20, innerWidth - tip.offsetWidth - 8)) + 'px';
      tip.style.top = (c.top - h - 6 < 4 ? c.bottom + 6 : c.top - h - 6) + 'px';
    }
    cm.on('cursorActivity', updateTip);
    cm.on('blur', () => { tip.style.display = 'none'; });
    cm.on('scroll', () => { tip.style.display = 'none'; });

    const show = (ed) => ed.showHint({ hint, completeSingle: false, closeCharacters: /[()\[\]{};:>,=]/ });
    cm.setOption('extraKeys', Object.assign({}, cm.getOption('extraKeys'), { 'Ctrl-Space': show }));
    cm.on('inputRead', (ed, change) => {
      if (change.origin !== '+input') return;
      const ch = change.text[change.text.length - 1].slice(-1);
      if (/[\w."]/.test(ch) || (ch === ' ' && /^\s*(function|for|if|while|local)\s$/.test(ed.getLine(ed.getCursor().line).slice(0, ed.getCursor().ch)))) show(ed);
    });
  }

  global.PFHints = { attach, GLOBALS, SIGS, MEMBERS };
})(window);
