// PiLua - hardware presets, export (main.py / pge.py / sprites.bin / zip) and Web Serial upload.
(function (global) {
  'use strict';

  // Screen presets. All are landscape (rotation 1). Offsets are for that rotation.
  const WIRE = { spi: 1, sck: 10, mosi: 11, cs: 9, dc: 8, rst: 12, bl: 13 };              // default / Waveshare Pico-LCD wiring
  const PIMORONI = { spi: 0, sck: 18, mosi: 19, cs: 17, dc: 16, rst: null, bl: 20 };      // Pimoroni Pico Display packs
  const BTN = { left: 2, right: 3, up: 4, down: 5, a: 6, b: 7, x: null, y: null };        // suggested wiring for loose buttons
  const P = (group, label, driver, width, height, offx, offy, invert, bgr, baud, wiring, buttons) =>
    Object.assign({ group, label, driver, width, height, rotation: 1, offx, offy, invert, bgr, baud, buttons }, wiring);
  const DISPLAY_PRESETS = {
    // loose screen modules, by size
    'st7735-0.96': P('Screen modules', '0.96" ST7735 160x80', 'st7735', 160, 80, 1, 26, true, true, 20000000, WIRE, BTN),
    'st7789-1.14': P('Screen modules', '1.14" ST7789 240x135', 'st7789', 240, 135, 40, 53, true, false, 24000000, WIRE, BTN),
    'st7789-240x240': P('Screen modules', '1.3" / 1.54" ST7789 240x240', 'st7789', 240, 240, 0, 0, true, false, 24000000, WIRE, BTN),
    'st7735-1.44': P('Screen modules', '1.44" ST7735 128x128', 'st7735', 128, 128, 3, 2, false, true, 20000000, WIRE, BTN),
    'st7789-1.47': P('Screen modules', '1.47" ST7789 320x172', 'st7789', 320, 172, 0, 34, true, false, 24000000, WIRE, BTN),
    'st7789-1.69': P('Screen modules', '1.69" ST7789 280x240', 'st7789', 280, 240, 20, 0, true, false, 24000000, WIRE, BTN),
    'st7735-160x128': P('Screen modules', '1.8" ST7735 160x128', 'st7735', 160, 128, 0, 0, false, true, 20000000, WIRE, BTN),
    'st7789-1.9-spi0': P('Screen modules', '1.9" ST7789 320x170 wired to GP16-21 (SPI0)', 'st7789', 320, 170, 0, 35, true, false, 62500000,
      { spi: 0, sck: 18, mosi: 19, cs: 17, dc: 16, rst: 20, bl: 21 }, BTN),
    'st7789-1.9': P('Screen modules', '1.9" ST7789 320x170', 'st7789', 320, 170, 0, 35, true, false, 62500000, WIRE, BTN),
    'st7789-320x240': P('Screen modules', '2.0" ST7789 320x240', 'st7789', 320, 240, 0, 0, true, false, 24000000, WIRE, BTN),
    'ili9341-320x240': P('Screen modules', '2.4" / 2.8" / 3.2" ILI9341 320x240', 'ili9341', 320, 240, 0, 0, false, true, 24000000, WIRE, BTN),
    // Pico add-on boards with buttons built in
    'waveshare-1.14': P('Pico add-on boards', 'Waveshare Pico-LCD-1.14 (240x135)', 'st7789', 240, 135, 40, 53, true, false, 62500000, WIRE,
      { left: 16, right: 20, up: 2, down: 18, a: 15, b: 17, x: 3, y: null }),
    'waveshare-1.3': P('Pico add-on boards', 'Waveshare Pico-LCD-1.3 (240x240)', 'st7789', 240, 240, 0, 0, true, false, 62500000, WIRE,
      { left: 16, right: 20, up: 2, down: 18, a: 15, b: 17, x: 19, y: 21 }),
    'waveshare-1.44': P('Pico add-on boards', 'Waveshare Pico-LCD-1.44 (128x128)', 'st7735', 128, 128, 3, 2, false, true, 20000000, WIRE,
      { left: null, right: null, up: null, down: null, a: 15, b: 17, x: 2, y: 3 }),
    'waveshare-1.8': P('Pico add-on boards', 'Waveshare Pico-LCD-1.8 (160x128)', 'st7735', 160, 128, 0, 0, false, true, 20000000, WIRE, BTN),
    'waveshare-2': P('Pico add-on boards', 'Waveshare Pico-LCD-2 (320x240)', 'st7789', 320, 240, 0, 0, true, false, 62500000, WIRE,
      { left: null, right: null, up: null, down: null, a: 15, b: 17, x: 2, y: 3 }),
    'pimoroni-display': P('Pico add-on boards', 'Pimoroni Pico Display Pack (240x135)', 'st7789', 240, 135, 40, 53, true, false, 62500000, PIMORONI,
      { left: null, right: null, up: null, down: null, a: 12, b: 13, x: 14, y: 15 }),
    'pimoroni-display2': P('Pico add-on boards', 'Pimoroni Pico Display Pack 2.0 / 2.8 (320x240)', 'st7789', 320, 240, 0, 0, true, false, 62500000, PIMORONI,
      { left: null, right: null, up: null, down: null, a: 12, b: 13, x: 14, y: 15 }),
  };

  const BOARDS = {
    pico: { label: 'Raspberry Pi Pico / Pico W (RP2040, 264 KB RAM)', heapKB: 180, maxFreq: 133000000, ocFreq: 200000000, family: 'rp2' },
    pico2: { label: 'Raspberry Pi Pico 2 / Pico 2 W (RP2350, 520 KB RAM)', heapKB: 420, maxFreq: 150000000, ocFreq: 250000000, family: 'rp2' },
    // ESP32 boards run the very same MicroPython engine (pge.py), only the pins differ
    esp32: { label: 'ESP32 (ESP32-WROOM / DevKit, about 110 KB free)', short: 'ESP32', heapKB: 110, maxFreq: 240000000, family: 'esp32',
      wiring: { spi: 2, sck: 18, mosi: 23, cs: 5, dc: 16, rst: 17, bl: 4 },
      buttons: { left: 32, right: 33, up: 25, down: 26, a: 27, b: 14, x: null, y: null } },
    esp32s3: { label: 'ESP32-S3 (DevKit, 512 KB RAM)', short: 'ESP32-S3', heapKB: 250, maxFreq: 240000000, family: 'esp32',
      wiring: { spi: 2, sck: 12, mosi: 11, cs: 10, dc: 9, rst: 8, bl: 7 },
      buttons: { left: 4, right: 5, up: 6, down: 15, a: 16, b: 17, x: null, y: null } },
    // the Teensy 4.1 also runs the same engine with MicroPython (its 'mimxrt' port)
    teensy41: { label: 'Teensy 4.1 (600 MHz, 1 MB RAM)', short: 'Teensy 4.1', heapKB: 640, maxFreq: 600000000, family: 'mimxrt',
      wiring: { spi: 0, sck: 13, mosi: 11, cs: 10, dc: 9, rst: 8, bl: 7 },
      buttons: { left: 2, right: 3, up: 4, down: 5, a: 6, b: 14, x: 15, y: 16 } },
  };
  // free pins for a pen touchscreen's T_CLK, T_DIN, T_DO, T_CS (not the screen's or the buttons')
  const TOUCH_PINS = { pico: [18, 19, 20, 21], pico2: [18, 19, 20, 21], esp32: [22, 21, 19, 13], esp32s3: [40, 41, 42, 39], teensy41: [27, 26, 39, 38] };
  const touchPins = (board) => TOUCH_PINS[board] || TOUCH_PINS.pico;
  const familyOf = (board) => (BOARDS[board] || {}).family || 'rp2';
  const isEsp32 = (board) => familyOf(board) === 'esp32';
  const isTeensy = (board) => familyOf(board) === 'mimxrt';
  // the Pico's default wiring, used when switching back from an ESP32
  const PICO_DEFAULTS = { wiring: WIRE, buttons: BTN };

  function hex565(h) {
    const r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16);
    return ((r & 0xF8) << 8) | ((g & 0xFC) << 3) | (b >> 3);
  }

  // a sprite's hitbox [x, y, w, h] kept inside the sprite, or null = the whole sprite
  function hitOf(s) {
    if (!s || !Array.isArray(s.hit)) return null;
    const x = Math.max(0, Math.min(s.w - 1, Math.round(s.hit[0]) || 0)), y = Math.max(0, Math.min(s.h - 1, Math.round(s.hit[1]) || 0));
    const w = Math.max(1, Math.min(s.w - x, Math.round(s.hit[2]) || 1)), h = Math.max(1, Math.min(s.h - y, Math.round(s.hit[3]) || 1));
    return [x, y, w, h];
  }
  function hitboxes(project) {
    const o = {};
    for (const s of project.sprites || []) { const b = hitOf(s); if (b) o[s.name] = b; }
    return Object.keys(o).length ? o : null;
  }
  function pyLit(v) {
    if (v === null || v === undefined) return 'None';
    if (v === true) return 'True';
    if (v === false) return 'False';
    if (typeof v === 'number') return String(v);
    if (typeof v === 'string') return "'" + v.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
    if (Array.isArray(v)) return '[' + v.map(pyLit).join(', ') + ']';
    return '{' + Object.entries(v).map(([k, x]) => pyLit(k) + ': ' + pyLit(x)).join(', ') + '}';
  }

  // '' (no mouse), 'usb' (wired to this board, needs the PiLua mouse firmware) or 'bridge' (second board over UART)
  function mouseMode(hw) {
    if (hw.mouse === 'usb' || hw.mouse === 'bridge') return hw.mouse;
    if (hw.mouse === undefined && hw.mouse_rx != null) return 'bridge'; // projects saved before the mouse setting existed
    return '';
  }

  function hwConfig(project) {
    const hw = project.hardware;
    const cfg = {
      driver: hw.driver, width: hw.width, height: hw.height, rotation: hw.rotation, offx: hw.offx, offy: hw.offy,
      invert: hw.invert, bgr: hw.bgr, mirror: !!hw.mirror, spi: hw.spi, sck: hw.sck, mosi: hw.mosi, cs: hw.cs, dc: hw.dc,
      rst: hw.rst, bl: hw.bl, baud: hw.baud, buttons: hw.buttons,
      mouse_dp: mouseMode(hw) === 'usb' ? (isTeensy(hw.board) ? -1 : (hw.mouse_dp ?? 26)) : null,   // Teensy: its USB host port, no pins
      mouse_rx: mouseMode(hw) === 'bridge' ? (hw.mouse_rx ?? 1) : null,
      buzzer: hw.buzzer ?? null,
      buzzer2: hw.buzzer2 ?? null,
      link_rx: hw.link_rx ?? null,
      link_tx: hw.link_tx ?? null,
      link_mode: hw.link_mode === 'wifi' ? 'wifi' : 'wire',
      tilt_sda: hw.tilt_sda ?? null, tilt_scl: hw.tilt_scl ?? null,
      joy_x: hw.joy_x ?? null, joy_y: hw.joy_y ?? null, vibrate: hw.vibrate ?? null,
      touch: hw.touch === 'xpt2046' ? 'xpt2046' : null,
      touch_clk: hw.touch_clk ?? touchPins(hw.board)[0], touch_din: hw.touch_din ?? touchPins(hw.board)[1], touch_do: hw.touch_do ?? touchPins(hw.board)[2],
      touch_cs: hw.touch_cs ?? touchPins(hw.board)[3], touch_irq: hw.touch_irq ?? null,
      // numbers typed in by hand; none = the board shows its 4 crosses to tap at the first start
      touch_cal: [hw.touch_x0, hw.touch_x1, hw.touch_y0, hw.touch_y1].some(v => v !== undefined && v !== null && v !== '')
        ? [hw.touch_x0 ?? 200, hw.touch_x1 ?? 3900, hw.touch_y0 ?? 200, hw.touch_y1 ?? 3900, hw.touch_swap ? 1 : 0] : null,
      link_group: hw.link_group || null,
      wifi: hw.wifi === 'esp01' && !isEsp32(hw.board) ? 'esp01' : null,
      wifi_rx: hw.wifi_rx ?? (isTeensy(hw.board) ? 7 : 5), wifi_tx: hw.wifi_tx ?? null, wifi_en: hw.wifi_en ?? null,
      wifi_name: hw.wifi_name || 'PiLua', wifi_pass: hw.wifi_pass || '',
      game_w: project.game.w, game_h: project.game.h, scale: project.game.scale || 1, fps: project.game.fps, border: project.game.border,
      palette: project.palette.map(hex565), transparent: project.transparent, sprites: 'sprites.bin',
      hitboxes: hitboxes(project),
    };
    return cfg;
  }

  // ---------- what goes on the board ----------
  // One game at a time, right next to main.py: cfg.py, game*.py, sprites.bin (maps.bin, save.json).
  function gameSlug(project) {
    const s = String(project.name || 'game').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24);
    return s || 'game';
  }

  // cfg.py: the screen / mouse / game settings and the title shown in the menu
  function buildCfgPy(project) {
    return [
      '# settings for this game (made by PiLua, do not edit). Read by main.py.',
      'TITLE = ' + pyLit(String(project.name || 'game').replace(/[\r\n]/g, ' ').slice(0, 40)),
      'CFG = ' + pyLit(hwConfig(project)),
      '',
    ].join('\n');
  }

  // main.py is the same for every game. It reads the settings and takes the two big screen buffers
  // FIRST (while the memory is still in one piece), and only then reads in the engine and the game.
  function buildMainPy() {
    return [
      '# main.py - runs the PiLua game on this board (made by PiLua, do not edit).',
      '# The game (cfg.py, game*.py, sprites.bin) is right next to this file.',
      'import gc, os, sys',
      '',
      '# a Teensy 4.1 can keep the game on its SD card instead',
      "_d = ''",
      'try:',
      "    os.stat('cfg.py')",
      'except OSError:',
      "    _d = '/sdcard/'",
      'for _n in ("cfg.py", "game.py"):',
      '    try:',
      '        os.stat(_d + _n)',
      '    except OSError:',
      "        print('PiLua: ' + _n + ' is missing - upload the game from PiLua (again)')",
      '        raise SystemExit',
      '_g = {}',
      "with open(_d + 'cfg.py') as f:",
      '    exec(f.read(), _g)',
      "_c = _g['CFG']",
      'del _g',
      'gc.collect()',
      "_n = _c['game_w'] * _c['game_h'] * 2",
      '_bufs = (bytearray(_n), bytearray(_n))',
      'import pge',
      'if _d:',
      "    os.chdir('/sdcard')           # its save.json and maps.bin are there too",
      "sys.path.insert(0, os.getcwd())   # import game from the game's own place, whatever the board does with ''",
      'gc.collect()',
      'pge.setup(_c, _bufs)',
      'del _bufs, _c',
      'gc.collect()',
      'try:',
      '    import game',
      'except KeyboardInterrupt:',
      '    raise',
      'except Exception as e:          # e.g. out of memory while the game loads: show it and log it',
      '    pge._crash(e)',
      '',
    ].join('\n');
  }

  // menu.py: the list of games, picked with the mouse (scroll wheel when there are many)
  function buildMenuPy() {
    return [
      '# menu.py - the PiLua game menu (made by PiLua, do not edit). Started by main.py.',
      'import pge',
      'from pge import *',
      'import math as pymath           # (after the * import: pge has its own math and machine tables)',
      'import machine as pymachine',
      '',
      'HYPE = (8, 9, 10, 11, 12, 14)',
      'W, H = SCREEN_W, SCREEN_H',
      'ROW = 13',
      'SHOWN = max(1, (H - 30) // ROW)',
      'games = []',
      'stars = []',
      'top = 0',
      'pick = -1',
      't_pick = 0.0',
      '',
      '',
      'def hype(speed):',
      '    return HYPE[int(time() * speed) % 6]',
      '',
      '',
      'def _init():',
      '    global stars',
      '    for n in pge.GAMES:',
      '        t = n',
      '        try:',
      '            d = {}',
      "            with open(n + '/cfg.py') as f:",
      '                exec(f.read(), d)',
      "            t = d.get('TITLE', n.split('/')[-1])",
      "            if '/sd' in n:",
      "                t = t + ' (SD)'",
      '        except Exception:',
      '            pass',
      '        games.append((n, str(t).upper()))',
      '    stars = [(irnd(0, W - 1), irnd(12, H - 1)) for _ in range(24)]',
      '',
      '',
      'def row_y(i):',
      '    return 22 + (i - top) * ROW',
      '',
      '',
      'def hot_row():',
      '    mx, my = mouse_x(), mouse_y()',
      '    if mx < 8 or mx >= W - 8:',
      '        return -1',
      '    for i in range(top, min(len(games), top + SHOWN)):',
      '        y = row_y(i)',
      '        if y <= my < y + ROW - 2:',
      '            return i',
      '    return -1',
      '',
      '',
      'def _update():',
      '    global top, pick, t_pick',
      '    if pick >= 0:',
      '        if time() - t_pick > 0.6:',
      "            with open(pge.LAUNCH, 'w') as f:",
      '                f.write(games[pick][0])',
      '            neopixel()',
      '            pymachine.reset()        # main.py starts the game after the restart',
      '        neopixel(7 if int(time() * 16) % 2 else hype(20))',
      '        return',
      '    w = mouse_wheel()',
      '    if w:',
      '        top = clamp(top - w, 0, max(0, len(games) - SHOWN))',
      "    if mouse_pressed('left'):",
      '        i = hot_row()',
      '        if i >= 0:',
      '            pick = i',
      '            t_pick = time()',
      '    neopixel(hype(2))',
      '',
      '',
      'def _draw():',
      '    t = time()',
      '    cls(1)',
      '    for i in range(len(stars)):          # stars drifting past',
      '        x, y = stars[i]',
      '        pset(int(x - t * (6 + (i % 3) * 8)) % W, y, 6 if i % 3 == 2 else 5)',
      "    s = 'PICO GAMES'",
      '    x0 = (W - len(s) * 8) // 2',
      '    for i in range(len(s)):',
      '        x = x0 + i * 8',
      '        y = 4 + int(pymath.sin(t * 6 + i * 0.7) * 2)',
      '        print_(s[i], x + 1, y + 1, 0, 2)',
      '        print_(s[i], x, y, HYPE[(i + int(t * 10)) % 6], 2)',
      '    hot = hot_row() if pick < 0 else -1',
      '    for i in range(top, min(len(games), top + SHOWN)):',
      '        y = row_y(i)',
      '        if i == pick:',
      '            fill = 7 if int(t * 16) % 2 else hype(20)',
      '        elif i == hot:',
      '            fill = 2',
      '        else:',
      '            fill = 0',
      '        rectfill(8, y, W - 16, ROW - 2, fill)',
      '        rect(8, y, W - 16, ROW - 2, hype(8) if i == hot else 5)',
      '        tc = 0 if fill == 7 else 7',
      '        print_(str(i + 1), 12, y + 3, 10 if fill != 7 else 0)',
      '        print_(games[i][1][:(W - 46) // 4], 22, y + 3, tc)',
      '        if i == hot:',
      "            print_('>', W - 16 + int(pymath.sin(t * 12) * 1.5), y + 3, hype(10))",
      '    if not games:',
      "        print_('NO GAMES YET', (W - 48) // 2, 40, 7)",
      '    if top > 0:',
      "        print_('^', W // 2 - 1, 16, hype(8))",
      '    if top + SHOWN < len(games):',
      "        print_('v', W // 2 - 1, row_y(top + SHOWN) - 1, hype(8))",
      "    f = 'HOLD BOTH BUTTONS IN A GAME = MENU'",
      '    print_(f, (W - len(f) * 4) // 2, H - 7, 5)',
      '    if pick >= 0:                        # closing bars, then the restart',
      '        h = int(min(1, (t - t_pick) / 0.6) * (H // 2 + 1))',
      '        rectfill(0, 0, W, h, 0)',
      '        rectfill(0, H - h, W, h, 0)',
      '    draw_mouse(hype(8))                  # arrow cursor',
      '',
      '',
      'pge.run(globals())',
      '',
    ].join('\n');
  }

  // The Pico needs a lot of memory just to read a big .py file in, so a big game is cut into parts
  // (game_1.py, game_2.py ...) that game.py reads in one after another. Cuts are only made right
  // before a top-level "def", so every part is complete Python on its own.
  // Each part is read in as one piece of text, which needs that much memory in ONE block after the
  // screen buffers are taken - so keep the parts small (a 10 KB part already failed on an RP2040).
  const PART_SIZE = 3000;
  // Maps from the map editor travel as one extra (hidden) Lua script that runs first:
  // load_maps({ {name = "level1", w = 20, h = 11, t = 8, cells = "0003..."}, ... })
  // Each cell is 2 hex digits: 0 = empty, otherwise the sprite's number + 1.
  // bin: for the board, the cells go into maps.bin instead (bin collects the bytes) and the script says
  // cells = "@<offset>": big worlds would otherwise be megabytes of text the board has to read in.
  function mapsScript(project, bin) {
    const maps = (project.maps || []).filter(m => m && m.w > 0 && m.h > 0);
    if (!maps.length) return null;
    const idx = new Map(project.sprites.map((s, i) => [s.name, Math.min(255, i + 1)]));
    const enc = (m, L) => {
      if (bin) {
        const at = '@' + bin.length;
        for (let i = 0; i < m.w * m.h; i++) bin.push(L[i] ? (idx.get(L[i]) || 0) : 0);
        return at;
      }
      let cells = '';
      for (let i = 0; i < m.w * m.h; i++) { const v = L[i] ? (idx.get(L[i]) || 0) : 0; cells += (v < 16 ? '0' : '') + v.toString(16); }
      return cells;
    };
    const items = maps.map(m => {
      // the front layer (drawn over the player) only when something is painted on it
      const front = Array.isArray(m.front) && m.front.length === m.w * m.h && m.front.some(v => v) ? ', front = "' + enc(m, m.front) + '"' : '';
      return '  {name = "' + String(m.name).replace(/[^A-Za-z0-9_\-]/g, '_') + '", w = ' + m.w + ', h = ' + m.h + ', t = ' + (m.tile || 8) + ', cells = "' + enc(m, m.cells) + '"' + front + '}';
    });
    const solid = (project.solid || []).filter(n => idx.has(n)).join(',');
    // each map's name is also a variable holding that name, so touching(..., level1) works without quotes
    const LUA_WORDS = new Set(['and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function', 'goto', 'if', 'in', 'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while', 'self']);
    const names = maps.map(m => String(m.name).replace(/[^A-Za-z0-9_\-]/g, '_'))
      .filter(n => /^[A-Za-z_][A-Za-z0-9_]*$/.test(n) && !LUA_WORDS.has(n) && !global.Transpiler.API.includes(n));
    const vars = names.map(n => n + ' = "' + n + '"\n').join('');
    return { name: 'maps', code: '-- made by PiLua from the map editor\nload_maps({\n' + items.join(',\n') + '\n}' + (solid ? ', "' + solid + '"' : '') + ')\n' + vars };
  }
  // a sound's steps: its patterns (A, B ...) one after another in its order
  function songSteps(a) {
    const PAT = 'ABCDEFGH', pats = Array.isArray(a.pats) && a.pats.length > 1 ? a.pats.map((p, i) => i === (a.pat | 0) ? a.steps : p) : null;
    if (pats) {
      const order = String(a.order || '').toUpperCase().split(/[^A-H]+/).filter(Boolean).map(l => PAT.indexOf(l)).filter(i => i >= 0 && i < pats.length);
      return [].concat(...(order.length ? order : pats.map((_, k) => k)).map(i => pats[i]));
    }
    const st = a.steps.slice(); while (st.length > 1 && !st[st.length - 1]) st.pop();   // rests at the end are silent anyway
    return st;
  }
  // Sounds from the sound editor, the same way: load_sounds({ {name = "jump", notes = "C5 E5 R G5", ms = 60, vol = 60}, ... })
  function soundsScript(project) {
    const snds = (project.sounds || []).filter(a => a && Array.isArray(a.steps));
    if (!snds.length) return null;
    const items = snds.map(a => {
      const st = songSteps(a);
      const wave = ['triangle', 'saw', 'noise'].includes(a.wave) ? ', wave = "' + a.wave + '"' : '';
      return '  {name = "' + String(a.name).replace(/[^A-Za-z0-9_\-]/g, '_') + '", notes = "' + st.map(n => n || 'R').join(' ') + '", ms = ' + (a.ms | 0) + ', vol = ' + (a.vol | 0) + wave + '}';
    });
    return { name: 'sounds', code: '-- made by PiLua from the sound editor\nload_sounds({\n' + items.join(',\n') + '\n})\n' };
  }
  // the Lua scripts of a project, ready for the converter (maps and sounds first, then yours in list order)
  function scriptsOf(project, bin) {
    const ms = mapsScript(project, bin), ss = soundsScript(project);
    return [ms, ss].filter(Boolean).concat(project.scripts).map(s => ({ name: s.name + '.lua', code: s.code }));
  }

  // files.lineMap = { 'game.py': { <python line>: [lua script, lua line] }, 'game_2.py': ... } so an error
  // the board prints ("File "game_2.py", line 40") can be shown as a line of your Lua
  function buildGameFiles(project) {
    const bin = [];
    const { code: body, map } = global.Transpiler.toPythonMapped(scriptsOf(project, bin));
    const parts = splitAtDefs(body, PART_SIZE);
    const lineMap = {};
    const withBin = (files) => { if (bin.length) files.push({ name: 'maps.bin', data: new Uint8Array(bin) }); return files; };
    const mapPart = (file, firstBodyLine, count, fileLine) => {
      const m = lineMap[file] = {};
      for (let i = 0; i < count; i++) if (map[firstBodyLine + i]) m[fileLine + i] = map[firstBodyLine + i];
    };
    if (parts.length === 1) {
      const files = [{ name: 'game.py', text: buildGamePy(project, body) }];
      mapPart('game.py', 0, map.length, 5);              // the body starts on line 5 (see buildGamePy)
      files.lineMap = lineMap;
      return withBin(files);
    }
    const names = parts.map((_, i) => 'game_' + (i + 1) + '.py');
    let start = 0;
    parts.forEach((p, i) => { const n = p.split('\n').length; mapPart(names[i], start, n, 2); start += n; });
    const files = [{ name: 'game.py', text: [
      '# game.py - your Lua game, converted to MicroPython by PiLua (started by main.py).',
      '# It is big, so it is split into parts that are read in one at a time (less memory needed).',
      'import gc',
      'import pge',
      'from pge import *',
      '',
      'for _part in (' + names.map(n => "'" + n + "'").join(', ') + ',):',
      '    with open(_part) as _f:',
      '        _c = _f.read()',
      '    try:',
      '        _c = compile(_c, _part, \'exec\')   # errors then name the part file and its line',
      '    except NameError:',
      '        pass',
      '    exec(_c, globals())',
      '    _c = None',
      '    gc.collect()',
      '',
      'pge.run(globals())',
      '',
    ].join('\n') }];
    parts.forEach((p, i) => files.push({ name: names[i], text: '# part ' + (i + 1) + ' of ' + parts.length + ' of your game (read in by game.py)\n' + p + '\n' }));
    files.lineMap = lineMap;
    return withBin(files);
  }

  function buildGamePy(project, body) {
    if (body === undefined) body = global.Transpiler.toPython(scriptsOf(project));
    return [
      '# game.py - your Lua game, converted to MicroPython by PiLua (started by main.py).',
      'import pge',
      'from pge import *',
      '',
      body,
      '',
      'pge.run(globals())',
      '',
    ].join('\n');
  }

  function buildSpritesBin(project) {
    const enc = new TextEncoder();
    const out = [];
    const sprites = project.sprites;
    // PFS2: name, w, h, frame count, fps, then for each frame 4 pre-flipped copies (none, x, y, xy)
    out.push(...enc.encode('PFS2'), sprites.length & 255, sprites.length >> 8);
    for (const s of sprites) {
      const nm = enc.encode(s.name).slice(0, 255);
      const frames = s.frames || [s.pixels];
      out.push(nm.length, ...nm, s.w, s.h, Math.min(255, frames.length), Math.max(1, Math.min(255, s.fps || 8)));
      const stride = (s.w + 1) >> 1;
      for (const px of frames.slice(0, 255)) {
        for (let v = 0; v < 4; v++) {
          const fx = v & 1, fy = v & 2;
          for (let y = 0; y < s.h; y++) {
            const sy = fy ? s.h - 1 - y : y;
            for (let bx = 0; bx < stride; bx++) {
              const get = (x) => { if (x >= s.w) return 0; const sx = fx ? s.w - 1 - x : x; return px[sy * s.w + sx] & 15; };
              out.push((get(bx * 2) << 4) | get(bx * 2 + 1));
            }
          }
        }
      }
    }
    return new Uint8Array(out);
  }

  // pge.py (the engine) is too big for the Pico to read in at once next to the screen buffers,
  // so it is cut the same way as the game: pge.py reads pge_1.py, pge_2.py ... into itself.
  function buildEngineFiles() {
    const parts = splitAtDefs(global.PicoRuntimePy.build(), 4000);
    const names = parts.map((_, i) => 'pge_' + (i + 1) + '.py');
    return [{ name: 'pge.py', text: [
      '# pge.py - the PiLua engine for MicroPython (made by PiLua, do not edit).',
      '# It is split into parts that are read in one at a time (less memory needed).',
      'import gc',
      'for _pge_p in (' + names.map(n => "'" + n + "'").join(', ') + ',):',
      '    with open(_pge_p) as _pge_f:',
      '        exec(_pge_f.read(), globals())',
      '    gc.collect()',
      'del _pge_p, _pge_f',
      '# Python built-ins copied in: this module (and every game, through "from pge import *") has so',
      '# many names that looking up a built-in like len() or range() was ~40 us; found here it is ~5 us',
      'import builtins as _pge_b',
      "for _pge_p in ('range', 'len', 'int', 'str', 'float', 'bool', 'tuple', 'list', 'dict', 'isinstance',",
      "               'round', 'id', 'chr', 'ord', 'sorted', 'enumerate', 'zip', 'getattr', 'hasattr', 'setattr',",
      "               'iter', 'next', 'print', 'repr', 'hash', 'divmod', 'pow', 'any', 'all', 'map', 'filter',",
      "               'sum', 'open', 'callable', 'memoryview', 'bytearray', 'bytes', 'object', 'super', 'type',",
      "               'min', 'max', 'abs', 'Exception', 'KeyError', 'IndexError', 'TypeError', 'ValueError',",
      "               'MemoryError', 'KeyboardInterrupt', 'OSError', 'StopIteration', 'RuntimeError'):",
      '    if _pge_p not in globals() and hasattr(_pge_b, _pge_p):',
      '        globals()[_pge_p] = getattr(_pge_b, _pge_p)',
      'del _pge_p, _pge_b',
      '',
    ].join('\n') }, ...parts.map((p, i) => ({ name: names[i], text: '# engine part ' + (i + 1) + ' of ' + parts.length + ' (read in by pge.py)\n' + p + '\n' }))];
  }

  // cut Python source into parts of about `size` characters, only right before a top-level def / class
  function splitAtDefs(src, size) {
    const parts = [];
    let cur = [], n = 0;
    for (const ln of src.split('\n')) {
      if (n > size && (ln.startsWith('def ') || ln.startsWith('class '))) { parts.push(cur.join('\n')); cur = []; n = 0; }
      cur.push(ln); n += ln.length + 1;
    }
    parts.push(cur.join('\n'));
    return parts;
  }

  // what goes onto the Pico: main.py, the engine and the game, all at the top
  function buildFiles(project) {
    const enc = new TextEncoder();
    // a Teensy 4.1 can keep the game (and its saves) on the card in its SD slot
    const onSd = isTeensy(project.hardware.board) && project.hardware.sd;
    const dir = onSd ? '/sdcard/' : '';
    const game = buildGameFiles(project);
    const files = [
      { name: 'main.py', data: enc.encode(buildMainPy(project)) },
      ...buildEngineFiles().map(f => ({ name: f.name, data: enc.encode(f.text) })),
      { name: dir + 'cfg.py', data: enc.encode(buildCfgPy(project)) },
      ...game.map(f => ({ name: dir + f.name, data: f.data || enc.encode(f.text) })),
      { name: dir + 'sprites.bin', data: buildSpritesBin(project) },
    ];
    files.lineMap = game.lineMap;
    files.slug = gameSlug(project);     // (to move its save out of an old games folder)
    return files;
  }

  function memoryReport(project) {
    // the frame being drawn + a copy of the last one sent (to send only what changed) + the send buffer
    const fbKB = (project.game.w * project.game.h * 2 * 2 + 10240) / 1024;
    const sprKB = buildSpritesBin(project).length / 1024;
    const mapKB = (project.maps || []).reduce((s, m) => s + m.w * m.h * (Array.isArray(m.front) && m.front.some(v => v) ? 2 : 1), 0) / 1024;      // one byte a cell per layer (read from maps.bin)
    // a PSRAM chip soldered under a Teensy 4.1: MicroPython adds its 8 MB to the heap by itself
    const heap = BOARDS[project.hardware.board].heapKB + (isTeensy(project.hardware.board) && project.hardware.psram ? 8192 : 0);
    return { fbKB, sprKB, mapKB, heap, ok: fbKB + sprKB + mapKB + 40 < heap };
  }

  // ---------- minimal ZIP (store only) ----------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (d) => { let c = 0xFFFFFFFF; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(files) {
    const enc = new TextEncoder();
    const parts = [], central = [];
    let offset = 0;
    const u16 = (v) => [v & 255, (v >> 8) & 255];
    const u32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
    for (const f of files) {
      const name = enc.encode(f.name), crc = crc32(f.data), sz = f.data.length;
      const head = [...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(sz), ...u32(sz), ...u16(name.length), ...u16(0)];
      parts.push(new Uint8Array(head), name, f.data);
      central.push([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(sz), ...u32(sz), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset), ...name]);
      offset += head.length + name.length + sz;
    }
    const cd = new Uint8Array(central.flat());
    const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cd.length), ...u32(offset), ...u16(0)]);
    return new Blob([...parts, cd, end], { type: 'application/zip' });
  }

  // ---------- Web Serial: MicroPython raw REPL ----------
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  function engineHash() {
    let h = 0x811c9dc5;
    for (const b of new TextEncoder().encode(global.PicoRuntimePy.build())) h = Math.imul(h ^ b, 0x01000193) >>> 0;
    return h;
  }
  class PicoSerial {
    // the board wipe: everything except *.json (saves), boot.py and memory cards; slug's old save moves up first
    static wipePy(slug) {
      return [
          'import os',
          'def _rm(p):',
          '    try:',
          '        st = os.stat(p)',
          '    except OSError:',
          '        return',
          '    if st[0] & 0x4000:',
          '        for n in os.listdir(p):',
          "            _rm(p + '/' + n)",
          '        try:',
          '            os.rmdir(p)',
          '        except OSError:',
          '            pass',
          "    elif not (p.endswith('.json') or p.endswith('/boot.py') or p == 'boot.py'):",
          '        os.remove(p)',
          "_s = 'games/' + " + JSON.stringify(slug || 'game') + " + '/save.json'",
          'try:',
          "    os.stat('save.json')",
          'except OSError:',
          '    try:',
          "        os.rename(_s, 'save.json')",
          '    except OSError:',
          '        pass',
          "_cwd = os.getcwd().rstrip('/')",
          'for _n in os.listdir():',
          "    if _n in ('sd', 'sdcard', 'flash', 'boot.py') or (_cwd + '/' + _n) in ('/sd', '/sdcard', '/flash'):",
          '        continue                 # (a memory card or the other drive: never wiped)',
          '    _rm(_n)',
          '# a game kept on a Teensy\'s SD card: only the old game files there go',
          'try:',
          "    for _n in os.listdir('/sdcard'):",
          "        if (_n.startswith('game') and _n.endswith('.py')) or _n in ('sprites.bin', 'maps.bin', 'cfg.py'):",
          "            os.remove('/sdcard/' + _n)",
          'except OSError:',
          '    pass',
        ].join('\n');
    }
    constructor(onText) { this.onText = onText || (() => { }); this.buf = ''; this.port = null; this.capture = false; }
    get supported() { return 'serial' in navigator; }
    get connected() { return !!this.port; }
    // port: a SerialPort the browser already allowed (e.g. one that was just plugged in); none = ask which one
    async connect(port) {
      if (!this.supported) throw new Error('USB upload is not available in this browser. Use Microsoft Edge or Chrome, or use Export ZIP instead.');
      this.info = null;
      this.port = port || await navigator.serial.requestPort({ filters: PicoSerial.FILTERS });
      try { await this.port.open({ baudRate: 115200 }); }
      catch (e) { this.port = null; throw e; }
      this.writer = this.port.writable.getWriter();
      this.readLoop();
    }
    async readLoop() {
      const dec = new TextDecoder();
      try {
        while (this.port && this.port.readable && !this.closing) {
          this.reader = this.port.readable.getReader();
          while (true) {
            const { value, done } = await this.reader.read();
            if (done) break;
            const t = dec.decode(value, { stream: true });
            this.buf += t;
            if (!this.capture) this.onText(t);
          }
          this.reader.releaseLock();
        }
      } catch (e) { this.onText('\n[serial closed: ' + e.message + ']\n'); }
    }
    async disconnect() {
      // stop the read loop first, otherwise it grabs the port again and close() fails (port stays busy)
      this.closing = true;
      try { if (this.reader) await this.reader.cancel(); } catch (e) { }
      await sleep(50);
      try { this.reader && this.reader.releaseLock(); } catch (e) { }
      try { this.writer.releaseLock(); } catch (e) { }
      try { await this.port.close(); } catch (e) { this.onText('\n[could not close the port: ' + e.message + ']\n'); }
      this.port = null; this.reader = null; this.closing = false; this.info = null;
    }
    async write(data) {
      if (typeof data === 'string') data = new TextEncoder().encode(data);
      for (let i = 0; i < data.length; i += 256) { await this.writer.write(data.slice(i, i + 256)); if (data.length > 256) await sleep(5); }
    }
    async waitFor(s, timeout = 5000) {
      const t0 = Date.now();
      while (true) {
        const i = this.buf.indexOf(s);
        if (i >= 0) { const before = this.buf.slice(0, i); this.buf = this.buf.slice(i + s.length); return before; }
        if (Date.now() - t0 > timeout) throw new Error('Timed out waiting for the Pico (' + JSON.stringify(s) + '). Is MicroPython installed?');
        await sleep(10);
      }
    }
    async interrupt() { await this.write('\r\x03\x03'); }

    // What's on the board? { mp: false } if MicroPython doesn't answer, else
    // { mp: true, name, major, minor, machine, usbmouse }. The board's program restarts afterwards.
    async probe() {
      this.capture = true;
      try {
        let ok = false;
        for (let i = 0; i < 3 && !ok; i++) {          // a board that was just plugged in may still be starting up
          try {
            await this.write('\r\x03\x03'); await sleep(200);
            this.buf = ''; await this.write('\x01');
            await this.waitFor('raw REPL; CTRL-B to exit\r\n>', 1500); ok = true;
          } catch (e) { }
        }
        if (!ok) return { mp: false };
        const out = await this.exec("import sys\n_m = sys.implementation\nprint('PL', _m.name, _m.version[0], _m.version[1], getattr(_m, '_machine', '').replace(' ', '_'))\ntry:\n import usbmouse\n print('UM')\nexcept ImportError:\n pass", 5000);
        const m = out.match(/PL (\S+) (\d+) (\d+) (\S*)/);
        if (!m) return { mp: false };
        return { mp: true, name: m[1], major: +m[2], minor: +m[3], machine: m[4].replace(/_/g, ' '), usbmouse: /\bUM\b/.test(out) };
      } finally {
        try { await this.write('\x02'); await sleep(100); } catch (e) { }
        this.capture = false; this.buf = '';
        try { await this.write('\x04'); } catch (e) { }
      }
    }
    // runs code that never returns (a jump into the bootloader), then lets go of the port
    async sendAndLeave(code) {
      this.capture = true;
      try {
        await this.write('\r\x03\x03'); await sleep(200);
        await this.write('\x01'); await sleep(150);
        await this.write(code + '\x04'); await sleep(400);
      } catch (e) { }
      await this.disconnect();
      this.capture = false; this.buf = '';
    }
    async enterRaw() {
      this.capture = true;
      // a board that is restarting (or busy starting its game) may miss the first knock: keep knocking
      let ok = false, last;
      for (let i = 0; i < 8 && !ok; i++) {
        try {
          await this.write('\r\x03\x03');
          await sleep(i ? 400 : 150);
          await this.write('\x03');
          await sleep(100);
          this.buf = '';
          await this.write('\x01');
          await this.waitFor('raw REPL; CTRL-B to exit\r\n>', 1500);
          ok = true;
        } catch (e) { last = e; await this.write('\x02').catch(() => {}); }
      }
      if (!ok) throw new Error('the board does not answer (raw REPL). Press its RESET (EN) button and try again. ' + (last ? '(' + last.message + ')' : ''));
      this.noPaste = false;
      // the Teensy's own files are in /flash (it starts in /sdcard when a card is in): work from there
      await this.exec("import os\ntry:\n os.chdir('/flash')\nexcept OSError:\n pass");
    }
    async exec(code, timeout = 10000) {
      if (!this.noPaste) {
        const r = await this.execPaste(code, timeout);
        if (r !== null) return r;
      }
      await this.write(code);
      await this.write('\x04');
      await this.waitFor('OK', timeout);
      const out = await this.waitFor('\x04', timeout);
      const errTxt = await this.waitFor('\x04', timeout);
      await this.waitFor('>', timeout);
      if (errTxt.trim()) throw new Error(errTxt.trim());
      return out;
    }
    // "raw paste" (MicroPython 1.14+, what mpremote uses): the board says each time it has room for more,
    // so nothing is lost on boards with a slow USB-serial chip (ESP32). null = the board can't do it.
    async execPaste(code, timeout) {
      const data = new TextEncoder().encode(code);
      this.buf = '';
      await this.writer.write(new TextEncoder().encode('\x05A\x01'));
      const t0 = Date.now();
      while (this.buf.length < 2 && Date.now() - t0 < 1000) await sleep(5);
      if (this.buf.slice(0, 2) !== 'R\x01') {
        // no raw paste: back to the plain raw REPL for the rest of this connection
        this.noPaste = true;
        const said = this.buf;
        await sleep(200); this.buf = '';
        // "R\x00" = understood but not built in: the raw REPL is still waiting. Anything else: start it again
        if (said.slice(0, 2) !== 'R\x00') { await this.write('\r\x03\x03'); await sleep(150); this.buf = ''; await this.write('\x01'); await this.waitFor('raw REPL; CTRL-B to exit\r\n>'); }
        return null;
      }
      while (this.buf.length < 4) { if (Date.now() - t0 > timeout) throw new Error('Timed out waiting for the board (raw paste)'); await sleep(5); }
      // the window size (2 bytes, little end first); a byte over 127 can't come through as text, so
      // then count 128, which is never more than the board allows
      const lo = this.buf.charCodeAt(2), hi = this.buf.charCodeAt(3);
      const win = lo < 128 && hi < 128 ? Math.max(16, lo + hi * 256) : 128;
      this.buf = this.buf.slice(4);
      let credit = win, i = 0, t1 = Date.now();
      while (i < data.length) {
        if (credit > 0) {
          const n = Math.min(credit, data.length - i);
          await this.writer.write(data.slice(i, i + n));
          i += n; credit -= n; t1 = Date.now();
          continue;
        }
        // wait for the board to say "more" (\x01), or "stop" (\x04)
        let k;
        while ((k = this.buf.search(/[\x01\x04]/)) < 0) {
          if (Date.now() - t1 > timeout) throw new Error('Timed out waiting for the board to take more code');
          await sleep(2);
        }
        const ch = this.buf[k]; this.buf = this.buf.slice(k + 1);
        if (ch === '\x04') { await this.writer.write(new TextEncoder().encode('\x04')); throw new Error('the board stopped the upload'); }
        credit += win;
      }
      await this.writer.write(new TextEncoder().encode('\x04'));
      await this.waitFor('\x04', timeout);            // the board has all of it (and runs it now)
      const out = await this.waitFor('\x04', timeout);
      const errTxt = await this.waitFor('\x04', timeout);
      await this.waitFor('>', timeout);
      if (errTxt.trim()) throw new Error(errTxt.trim());
      return out.replace(/\x01/g, '');
    }
    // Clear board on its own: the same wipe as before an upload, then the board restarts
    async clearBoard(log) {
      await this.enterRaw();
      try { log('Clearing the board (saves are kept)...'); await this.exec(PicoSerial.wipePy(''), 60000); }
      finally { await this.write('\x02'); await sleep(100); this.capture = false; this.buf = ''; }
      await this.write('\x04');
    }
    // The engine precompiled on the PC (js/pge_<chip>.mpy, made by tools/build_mpy.py): about half the
    // size, and the board does not have to compile 110 KB of Python, so the game starts with much more
    // free memory. Used only when the board takes exactly this .mpy (version 6.3 = MicroPython 1.23+,
    // and its kind of chip, since the fast viper functions are machine code) and the file was made from
    // this very engine; otherwise the engine goes as Python source, as before.
    async withMpyEngine(files, log) {
      try {
        const v = parseInt((await this.exec("import sys\nprint(getattr(sys.implementation, '_mpy', 0))")).trim(), 10) || 0;
        if ((v & 0xff) !== 6 || ((v >> 8) & 3) !== 3) { log('Engine: Python source (this MicroPython takes no v6.3 .mpy)'); return files; }
        const tag = (/[?&]v=(\w+)/.exec((document.querySelector('script[src*="js/export.js"]') || {}).src || '') || [])[1] || Date.now();
        const meta = await (await fetch('js/pge.mpy.json?v=' + tag)).json();
        const name = meta.files[v >> 10];
        if (!name) { log('Engine: Python source (no .mpy for this chip)'); return files; }
        if (meta.hash !== engineHash()) { log('Engine: Python source (pge.mpy is older than the engine)'); return files; }
        const r = await fetch('js/' + name + '?v=' + tag); if (!r.ok) throw new Error(name + ': ' + r.status);
        const data = new Uint8Array(await r.arrayBuffer());
        const out = files.filter(f => !/^pge(_\d+)?\.py$/.test(f.name));
        out.splice(1, 0, { name: 'pge.mpy', data });
        out.lineMap = files.lineMap; out.slug = files.slug;
        log('Engine: precompiled (' + name + ', ' + data.length + ' bytes)');
        return out;
      } catch (e) { log('Engine: Python source (' + e.message + ')'); return files; }
    }
    async writeFile(name, data, progress) {
      // make the folders first (games/<name>/...)
      const parts = name.split('/').slice(0, -1);
      if (parts.length) await this.exec("import os\n_p=''\nfor _d in " + JSON.stringify(parts) + ":\n _p += _d\n try:\n  os.mkdir(_p)\n except OSError:\n  pass\n _p += '/'");
      await this.exec("import binascii as _B\n_f=open('" + name + "','wb')");
      const CH = 1536;
      for (let i = 0; i < data.length; i += CH * 2) {
        let code = '';
        for (let j = i; j < Math.min(i + CH * 2, data.length); j += CH) {
          let bin = ''; const part = data.slice(j, j + CH);
          for (let k = 0; k < part.length; k++) bin += String.fromCharCode(part[k]);
          code += "_f.write(_B.a2b_base64('" + btoa(bin) + "'))\n";
        }
        await this.exec(code);
        if (progress) progress(Math.min(1, (i + CH * 2) / data.length));
      }
      await this.exec('_f.close()');
    }
    async run(files, log) {
      await this.enterRaw();
      try {
        const ver = (await this.exec("import sys\nprint(sys.implementation.version[0], sys.implementation.version[1], sys.implementation._machine if hasattr(sys.implementation,'_machine') else '')")).trim();
        log('Board: MicroPython ' + ver);
        const [maj, min] = ver.split(' ').map(Number);
        if (maj === 1 && min < 20) log('WARNING: MicroPython 1.20+ is required (framebuf.ellipse / blit palette). Please update the firmware.');
        files = await this.withMpyEngine(files, log);
        // tidy up: files of the old one-game layout at the top, and old parts of this game
        const cfgF = files.find(f => f.name === 'cfg.py' || f.name.endsWith('/cfg.py'));
        const dir = cfgF ? cfgF.name.replace(/cfg\.py$/, '') : '';
        // a Teensy 4.1 with a card in its SD slot: MicroPython starts from the card, so a little main.py there
        // hands over to the launcher in /flash (only if the card has no main.py of its own)
        const sd = (await this.exec("import os\ntry:\n os.stat('/sdcard')\n print('SD')\nexcept OSError:\n pass")).includes('SD');
        if (dir.startsWith('/sdcard/') && !sd) throw new Error('this game goes on the SD card, but the Teensy has no card in (or it isn\'t FAT32 formatted). Put one in and press its button, or untick "SD card" in Hardware.');
        if (sd) {
          await this.exec([
            "_m = '# main.py on the SD card (made by PiLua)'",
            'try:',
            "    with open('/sdcard/main.py') as _f:",
            '        _own = not _f.readline().startswith(_m)',
            'except OSError:',
            '    _own = False',
            'if not _own:',
            "    with open('/sdcard/main.py', 'w') as _f:",
            "        _f.write(_m + ': the Teensy starts here when a card is in. Start the PiLua launcher in /flash.\\nimport os\\nos.chdir(\\'/flash\\')\\nexec(open(\\'/flash/main.py\\').read())\\n')",
          ].join('\n'));
        }
        // a clean board first: everything goes except saved data (*.json: high scores, save slots,
        // the touch calibration) and boot.py. This game's save comes out of an old games folder first.
        log('Clearing the board (saves are kept)...');
        await this.exec(PicoSerial.wipePy(files.slug), 60000);
        for (const f of files) {
          log('Uploading ' + f.name + ' (' + f.data.length + ' bytes)...');
          await this.writeFile(f.name, f.data);
        }
        log('Upload finished. Restarting the Pico...');
      } finally {
        await this.write('\x02');
        await sleep(100);
        this.capture = false;
        this.buf = '';
      }
      await this.write('\x04');
    }

    // ---- looking at the files on the Pico ----
    // Runs fn() in the raw REPL (this stops the game for a moment), then restarts the game.
    async withRaw(fn) {
      await this.enterRaw();
      try { return await fn(); }
      finally {
        await this.write('\x02');
        await sleep(100);
        this.capture = false;
        this.buf = '';
        await this.write('\x04');                       // soft reset: main.py (the game) starts again
      }
    }
    // [{ name, size }] for the top folder (size -1 = a folder)
    async listFiles() {
      return this.withRaw(async () => {
        const out = await this.exec("import os\nfor _n in sorted(os.listdir()):\n _s = os.stat(_n)\n print(_n + '|' + str(-1 if _s[0] & 0x4000 else _s[6]))");
        return out.split(/\r?\n/).filter(l => l.includes('|')).map(l => {
          const i = l.lastIndexOf('|');
          return { name: l.slice(0, i), size: Number(l.slice(i + 1)) };
        });
      });
    }
    // the file's bytes (sent as base64 so any file comes through safely)
    async readFile(name) {
      return this.withRaw(async () => {
        const out = await this.exec('import binascii as _B\n_f = open(' + JSON.stringify(name) + ", 'rb')\nwhile True:\n _b = _f.read(384)\n if not _b:\n  break\n print(_B.b2a_base64(_b).decode().strip())\n_f.close()", 30000);
        const bytes = [];
        for (const line of out.split(/\r?\n/)) {
          if (!line.trim()) continue;
          const bin = atob(line.trim());
          for (let i = 0; i < bin.length; i++) bytes.push(bin.charCodeAt(i));
        }
        return new Uint8Array(bytes);
      });
    }
    // screen test: draws colour bars, the screen's edges and some text with these settings, using the
    // engine already on the board. Then the board restarts into its normal program after a few seconds.
    async screenTest(cfg, engineFiles, log) {
      await this.enterRaw();
      try {
        const size = (await this.exec("import os\ntry:\n print(os.stat('pge.py')[6])\nexcept OSError:\n print(-1)")).trim();
        if (Number(size) !== engineFiles[0].data.length) {
          log(size === '-1' ? 'the board has no PiLua engine yet: copying it over first (only needed once)...' : 'updating the PiLua engine on the board first...');
          for (const f of engineFiles) await this.writeFile(f.name, f.data);
        }
        const code = [
          'import gc, pge',
          'gc.collect()',
          'pge.setup(' + JSON.stringify(cfg).replace(/\bnull\b/g, 'None').replace(/\btrue\b/g, 'True').replace(/\bfalse\b/g, 'False') + ')',
          'W, H = pge.SCREEN_W, pge.SCREEN_H',
          'fb, sw = pge._fbuf, pge._sw',
          'fb.fill(0)',                                              // true black (not the palette's)
          'fb.rect(0, 0, W, H, sw(0xFFFF))',
          "pge.print_('TOP', 4, 4, 7, 2)",                          // top-left corner
          'y = 8',
          'fb.hline(W // 2, y, W // 2 - 6, sw(0xFFE0))',            // an arrow pointing right
          'fb.line(W - 6, y, W - 11, y - 4, sw(0xFFE0))',
          'fb.line(W - 6, y, W - 11, y + 4, sw(0xFFE0))',
          "pge.print_('RIGHT', W - 28, 14, 10)",
          'bw = (W - 8) // 3',
          'by = H // 2 - 8',
          "for i, (c, n) in enumerate(((0xF800, 'RED'), (0x07E0, 'GREEN'), (0x001F, 'BLUE'))):",
          '    fb.fill_rect(4 + i * bw, by, bw - 2, 14, sw(c))',
          '    pge.print_(n, 4 + i * bw, by + 17, 7)',
          "pge.print_('BACKGROUND: BLACK', 4, H - 9, 6)",
          'pge._show()',
          "print('shown')",
        ].join('\n');
        const out = await this.exec(code, 20000);
        if (!/shown/.test(out)) throw new Error(out.trim() || 'no answer from the board');
      } finally {
        await this.write('\x02');
        await sleep(100);
        this.capture = false;
        this.buf = '';
      }
      // leave the picture up for a few seconds, then restart the board's own program
      setTimeout(() => { this.write('\x04').catch(() => { }); }, 12000);
    }

    async deleteFile(name) {
      return this.withRaw(() => this.exec('import os\nos.remove(' + JSON.stringify(name) + ')'));
    }
  }

  // Raspberry Pi (Pico), Espressif (ESP32-S3 USB), the USB chips on ESP32 boards (CP210x, CH340, FTDI),
  // MicroPython's own USB id (Teensy 4.x) and PJRC (Teensy)
  PicoSerial.FILTERS = [0x2E8A, 0x303A, 0x10C4, 0x1A86, 0x0403, 0xF055, 0x16C0].map(v => ({ usbVendorId: v }));

  // One .html file that plays the game: the font + preview engine (as text), the compiled game and a small player.
  function webPage(data, fontJs, runtimeJs) {
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const inScript = (s) => String(s).replace(/<\/(script)/gi, '<\\/$1');
    const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16));
    const player = `(function () {
  'use strict';
  var D = GAME, cv = document.getElementById('scr'), msg = document.getElementById('msg');
  var KEYS = { ArrowLeft: 0, ArrowRight: 1, ArrowUp: 2, ArrowDown: 3, KeyZ: 4, KeyX: 5, KeyA: 6, KeyS: 7, Space: 8 };
  var MB = { 0: 1, 2: 2, 1: 4 };
  function say(t) { msg.textContent = t; }
  cv.width = D.game.w; cv.height = D.game.h;
  function fit() {
    var pad = matchMedia('(pointer:coarse)').matches ? 200 : 60;
    var k = Math.max(1, Math.floor(Math.min((innerWidth - 16) / D.game.w, (innerHeight - pad) / D.game.h)));
    cv.style.width = D.game.w * k + 'px'; cv.style.height = D.game.h * k + 'px';
  }
  fit(); addEventListener('resize', fit);
  var m, G = PicoRuntimeJS.RT.$G, fns, game, scene = null;
  try {
    m = new PicoRuntimeJS.Machine({
      w: D.game.w, h: D.game.h, palette: D.palette, transparent: D.transparent,
      sprites: D.sprites.map(function (s) { return { name: s.name, w: s.w, h: s.h, fps: s.fps, frames: s.frames.map(function (f) { return Uint8Array.from(f); }) }; }),
      log: function (t) { console.log(String(t)); }, clock: 125, onHw: function () { }, saveName: 'web-' + D.name,
    });
    G.c = 0;
    var g = PicoRuntimeJS.compileGame(D.code)(m.api, PicoRuntimeJS.RT);
    game = { u: g._update || g.update, d: g._draw || g.draw, get: g.$get };
    fns = { u: game.u, d: game.d };
    var init = g._init || g.init;
    if (init) { G.c = 0; init(); }
  } catch (e) { say('This game has an error: ' + (e.luaMsg || e.message)); return; }
  var ctx = cv.getContext('2d'), img = ctx.createImageData(D.game.w, D.game.h);
  function step() {
    m.poll();
    if (m.scene !== scene) {
      scene = m.scene;
      if (scene === null) fns = { u: game.u, d: game.d };
      else { fns = { u: game.get(scene + '_update'), d: game.get(scene + '_draw') }; var fi = game.get(scene + '_init'); if (fi) { G.c = 0; fi(); } }
    }
    G.c = 0; if (fns.u) fns.u();
    G.c = 0; if (fns.d) fns.d();
    m.endFrame();
  }
  function paint() {
    var fb = m.fb, d = img.data, rgb = m.palette;
    for (var i = 0; i < fb.length; i++) { var c = rgb[fb[i]]; d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; }
    ctx.putImageData(img, 0, 0);
  }
  var ms = 1000 / (D.game.fps || 30), last = performance.now(), acc = 0, dead = false;
  function loop(now) {
    acc += Math.min(now - last, 250); last = now;
    var did = false;
    while (acc >= ms) {
      acc -= ms; did = true;
      try { step(); } catch (e) { say('The game stopped: ' + (e.luaMsg || e.message)); dead = true; m.silence && m.silence(); return; }
    }
    if (did) paint();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  // tilt(): a phone's own tilt (iPhones ask first: the first tap on the game turns it on)
  function orient(e) { if (e.gamma == null) return; m.devTilt = [Math.max(-1, Math.min(1, e.gamma / 45)), Math.max(-1, Math.min(1, (e.beta - 30) / 45))]; }
  if (window.DeviceOrientationEvent) {
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      document.addEventListener('click', function ask() { document.removeEventListener('click', ask); DeviceOrientationEvent.requestPermission().then(function (r) { if (r === 'granted') addEventListener('deviceorientation', orient); }).catch(function () { }); });
    } else addEventListener('deviceorientation', orient);
  }
  addEventListener('keydown', function (e) { if (e.code in KEYS) { m.keys |= 1 << KEYS[e.code]; e.preventDefault(); } });
  addEventListener('keyup', function (e) { if (e.code in KEYS) m.keys &= ~(1 << KEYS[e.code]); });
  addEventListener('blur', function () { m.keys = 0; m.mkeys = 0; });
  function mouse(e) { var r = cv.getBoundingClientRect(); m.mouseMove((e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height); }
  addEventListener('pointermove', mouse);
  cv.style.touchAction = 'none';
  cv.addEventListener('pointerdown', function (e) { if (!(e.button in MB)) return; e.preventDefault(); mouse(e); m.mkeys |= MB[e.button]; m.mclick |= MB[e.button]; });
  addEventListener('pointerup', function (e) { if (e.button in MB) m.mkeys &= ~MB[e.button]; });
  addEventListener('pointercancel', function () { m.mkeys &= ~1; });
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  // touch buttons (phones and tablets)
  Array.prototype.forEach.call(document.querySelectorAll('[data-b]'), function (b) {
    var bit = 1 << +b.getAttribute('data-b');
    function on(e) { e.preventDefault(); m.keys |= bit; b.className = 'down'; }
    function off(e) { e.preventDefault(); m.keys &= ~bit; b.className = ''; }
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off);
    b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
  });
})();`;
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no">
<title>${esc(data.name)}</title>
<style>
html, body { margin: 0; height: 100%; background: #111; color: #aaa; font: 13px system-ui, sans-serif; }
body { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; overflow: hidden; }
canvas { image-rendering: pixelated; image-rendering: crisp-edges; background: #000; touch-action: none; }
#msg { color: #f77; max-width: 90vw; white-space: pre-wrap; }
.pad { display: none; gap: 40px; align-items: center; user-select: none; -webkit-user-select: none; }
.pad button { width: 58px; height: 58px; border: 0; border-radius: 50%; background: #2c2c34; color: #ddd; font: bold 18px system-ui; touch-action: none; }
.pad button.down { background: #4c8dff; color: #fff; }
.dpad { display: grid; grid-template-columns: repeat(3, 58px); grid-template-rows: repeat(3, 58px); }
.dpad button { border-radius: 12px; }
.ab { display: flex; gap: 14px; transform: rotate(-20deg); }
@media (pointer: coarse) { .pad { display: flex; } .keys { display: none; } }
</style>
</head>
<body>
<canvas id="scr"></canvas>
<div class="pad">
  <div class="dpad"><span></span><button data-b="2">&#9650;</button><span></span><button data-b="0">&#9664;</button><span></span><button data-b="1">&#9654;</button><span></span><button data-b="3">&#9660;</button><span></span></div>
  <div class="ab"><button data-b="5">B</button><button data-b="4">A</button></div>
</div>
<div class="keys">Arrow keys move &middot; Z = A &middot; X = B &middot; A / S = X / Y</div>
<div id="msg"></div>
<script>
${inScript(fontJs)}
</script>
<script>
${inScript(runtimeJs)}
</script>
<script>
var GAME = ${json};
${player}
</script>
</body>
</html>
`;
  }

  global.PicoExport = { engineHash, hitOf, webPage, songSteps, scriptsOf, DISPLAY_PRESETS, BOARDS, isEsp32, isTeensy, familyOf, PICO_DEFAULTS, buildMainPy, buildCfgPy, gameSlug, buildGamePy, buildSpritesBin, buildFiles, zip, PicoSerial, memoryReport, hwConfig, mouseMode, touchPins };
})(typeof window !== 'undefined' ? window : globalThis);
