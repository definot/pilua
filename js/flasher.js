// PiLua board detection + firmware installer.
// - works out which board is plugged in (from MicroPython's own answer, or the USB id if MicroPython isn't on it)
// - says whether it needs (new) firmware for this project
// - installs it: ESP32 over Web Serial (esptool-js), Teensy 4.1 over WebHID (its HalfKay loader),
//   Pico / Pico 2 by restarting them as a USB drive and saving the .uf2 onto it.
(function (global) {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  const FW = {
    pico: { file: 'firmware/pilua-mouse-rp2040.uf2', kind: 'uf2', drive: 'RPI-RP2', name: 'the PiLua firmware (MicroPython 1.29 + USB mouse + fast drawing)', pilua: true },
    pico2: { file: 'firmware/RPI_PICO2-20260824-v1.29.0.uf2', kind: 'uf2', drive: 'RP2350', name: 'MicroPython 1.29' },
    esp32: { file: 'firmware/ESP32_GENERIC-20260824-v1.29.0.bin', kind: 'esp', addr: 0x1000, name: 'MicroPython 1.29' },
    esp32s3: { file: 'firmware/ESP32_GENERIC_S3-20260824-v1.29.0.bin', kind: 'esp', addr: 0x0, name: 'MicroPython 1.29' },
    teensy41: { file: 'firmware/pilua-mouse-teensy41.hex', kind: 'teensy', name: 'the PiLua Teensy firmware (MicroPython 1.29 + USB mouse/keyboard)', pilua: true },
  };
  const ESP_VIDS = [0x303A, 0x10C4, 0x1A86, 0x0403];
  const famOf = (b) => global.PicoExport ? global.PicoExport.familyOf(b) : '';

  // which PiLua board this is: from MicroPython's answer, else from the USB id; null = can't tell
  function boardOf(info, portInfo, selected) {
    const m = ((info && info.machine) || '').toUpperCase();
    if (m) {
      if (/RP2350/.test(m)) return 'pico2';
      if (/RP2040/.test(m)) return 'pico';
      if (/ESP32-?S3/.test(m)) return 'esp32s3';
      if (/ESP32-?(S2|C\d|H\d|P\d)/.test(m)) return null;
      if (/ESP32/.test(m)) return 'esp32';
      if (/TEENSY 4\.1|MIMXRT1062/.test(m) && !/TEENSY 4\.0/.test(m)) return 'teensy41';
      return null;
    }
    const vid = portInfo && portInfo.usbVendorId;
    if (vid === 0x16C0) return 'teensy41';
    if (vid === 0x2E8A) return famOf(selected) === 'rp2' ? selected : 'pico';
    if (ESP_VIDS.includes(vid)) return famOf(selected) === 'esp32' ? selected : 'esp32';
    return null;
  }

  // why this board needs firmware for this project, or null if what's on it is fine
  function need(info, board, hw) {
    if (!FW[board]) return null;
    if (!info || !info.mp) return 'MicroPython isn\'t on it yet';
    if (info.name && info.name !== 'micropython') return 'it runs ' + info.name + ', not MicroPython';
    if (info.major === 1 && info.minor < 20) return 'its MicroPython (' + info.major + '.' + info.minor + ') is too old for PiLua';
    if (FW[board].pilua && hw && hw.mouse === 'usb' && !info.usbmouse) return 'the USB mouse needs the PiLua firmware, and this is plain MicroPython';
    return null;
  }

  async function fetchBytes(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error('could not load ' + url + ' (' + r.status + ')');
    return new Uint8Array(await r.arrayBuffer());
  }

  // ---------- ESP32 / ESP32-S3: esptool-js over Web Serial ----------
  // port: a closed SerialPort. Resets the board into its ROM loader, flashes, resets it again.
  async function flashEsp(port, log, progress) {
    const { ESPLoader, Transport } = await import('./vendor/esptool-bundle.js');
    const transport = new Transport(port, false);
    const terminal = { clean() { }, writeLine: (s) => log(String(s)), write: () => { } };
    const loader = new ESPLoader({ transport, baudrate: 460800, romBaudrate: 115200, terminal });
    try {
      await loader.main();
      const chip = loader.chip.CHIP_NAME;
      const board = chip === 'ESP32-S3' ? 'esp32s3' : chip === 'ESP32' ? 'esp32' : null;
      if (!board) throw new Error('this is an ' + chip + ': PiLua has firmware for the ESP32 and ESP32-S3 only');
      log('downloading ' + FW[board].file + '...');
      const data = await fetchBytes(FW[board].file);
      log('writing ' + Math.round(data.length / 1024) + ' KB (about a minute)...');
      await loader.writeFlash({
        fileArray: [{ data, address: FW[board].addr }], flashSize: 'keep', flashMode: 'keep', flashFreq: 'keep',
        eraseAll: false, compress: true, reportProgress: (i, done, total) => progress(done / total),
      });
      await loader.after('hard_reset');
      return board;
    } finally {
      try { await transport.disconnect(); } catch (e) { }
    }
  }

  // ---------- Teensy 4.1: HalfKay loader over WebHID ----------
  const HALFKAY = { vendorId: 0x16C0, productId: 0x0478 };
  const T41 = { codeSize: 8126464, block: 1024 };

  async function knownHalfKay() {
    if (!('hid' in navigator)) return null;
    const devs = await navigator.hid.getDevices();
    return devs.find(d => d.vendorId === HALFKAY.vendorId && d.productId === HALFKAY.productId) || null;
  }
  // must be called from a click; the browser's list fills in as soon as the Teensy's loader appears
  async function pickHalfKay() {
    if (!('hid' in navigator)) throw new Error('this browser can\'t flash a Teensy (no WebHID). Use Chrome or Edge.');
    const devs = await navigator.hid.requestDevice({ filters: [HALFKAY] });
    return devs[0] || null;
  }
  // waits (up to ms) for an allowed HalfKay to show up, e.g. after the white button was pressed
  async function waitHalfKay(ms) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const d = await knownHalfKay(); if (d) return d; await sleep(250); }
    return null;
  }

  // Intel HEX -> flash image (Teensy 4 files start at 0x60000000, the FlexSPI address; the loader counts from 0)
  function parseHex(text, size) {
    const mem = new Uint8Array(size).fill(0xFF), used = new Uint8Array(Math.ceil(size / T41.block));
    let base = 0;
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line.startsWith(':')) continue;
      const b = [];
      for (let i = 1; i + 1 < line.length; i += 2) b.push(parseInt(line.substr(i, 2), 16));
      if (b.reduce((s, x) => s + x, 0) & 255) throw new Error('the .hex file is damaged (checksum)');
      const n = b[0], addr = (b[1] << 8) | b[2], type = b[3];
      if (type === 0) {
        const a = base + addr;
        if (a < 0 || a + n > size) throw new Error('the .hex file doesn\'t fit a Teensy 4.1');
        for (let i = 0; i < n; i++) { mem[a + i] = b[4 + i]; used[Math.floor((a + i) / T41.block)] = 1; }
      } else if (type === 1) break;
      else if (type === 2) base = ((b[4] << 8) | b[5]) * 16;
      else if (type === 4) {
        base = ((b[4] << 8) | b[5]) * 65536;
        if (base >= 0x60000000 && base < 0x60000000 + size) base -= 0x60000000;
      }
    }
    return { mem, used };
  }

  async function hidWrite(dev, buf, timeoutMs) {
    const t0 = Date.now();
    while (true) {
      try { await dev.sendReport(0, buf); return; }
      catch (e) { if (Date.now() - t0 > timeoutMs) throw new Error('the Teensy stopped answering (' + e.message + ')'); await sleep(10); }
    }
  }

  async function flashTeensy(dev, log, progress) {
    log('downloading ' + FW.teensy41.file + '...');
    const text = new TextDecoder().decode(await fetchBytes(FW.teensy41.file));
    const { mem, used } = parseHex(text, T41.codeSize);
    const blocks = [];
    for (let addr = 0; addr < T41.codeSize; addr += T41.block) {
      if (addr !== 0) {
        if (!used[addr / T41.block]) continue;
        let blank = true;
        for (let i = 0; i < T41.block; i++) if (mem[addr + i] !== 0xFF) { blank = false; break; }
        if (blank) continue;
      }
      blocks.push(addr);
    }
    if (!dev.opened) await dev.open();
    log('writing ' + blocks.length + ' KB (the first block erases the Teensy, that takes a few seconds)...');
    const buf = new Uint8Array(T41.block + 64);
    for (let k = 0; k < blocks.length; k++) {
      const addr = blocks[k];
      buf.fill(0);
      buf[0] = addr & 255; buf[1] = (addr >> 8) & 255; buf[2] = (addr >> 16) & 255;
      buf.set(mem.subarray(addr, addr + T41.block), 64);
      await hidWrite(dev, buf, k === 0 ? 15000 : 3000);
      progress((k + 1) / blocks.length);
    }
    log('starting the new firmware...');
    buf.fill(0); buf[0] = 0xFF; buf[1] = 0xFF; buf[2] = 0xFF;
    try { await dev.sendReport(0, buf); } catch (e) { }   // the Teensy restarts right away, so this may "fail"
    try { await dev.close(); } catch (e) { }
  }

  // MicroPython code that jumps into the Teensy's HalfKay loader (bkpt #251, like Teensyduino's reboot)
  const TEENSY_REBOOT_PY = 'import micropython\n@micropython.asm_thumb\ndef _hk():\n    data(2, 0xBEFB)\n_hk()';
  const PICO_REBOOT_PY = 'import machine\nmachine.bootloader()';

  // A Teensy running an Arduino sketch (USB Serial) jumps to its loader when the port is opened at 134 baud.
  async function teensyArduinoReboot(port) {
    try { await port.open({ baudRate: 134 }); await sleep(150); await port.close(); } catch (e) { }
  }

  // ---------- Pico / Pico 2: save the .uf2 onto its USB drive ----------
  // returns 'saved', 'downloaded' or 'cancelled'
  async function saveUf2(blob, name, download, log) {
    if (!global.showSaveFilePicker) { download(blob, name); return 'downloaded'; }
    let handle;
    try {
      handle = await global.showSaveFilePicker({ suggestedName: name, types: [{ description: 'UF2 firmware', accept: { 'application/octet-stream': ['.uf2'] } }] });
    } catch (e) {
      if (e.name === 'AbortError') return 'cancelled';
      log('the browser won\'t save there (' + e.message + '): downloading it instead.');
      download(blob, name); return 'downloaded';
    }
    try {
      const w = await handle.createWritable();
      await w.write(blob);
      await w.close();
    } catch (e) {
      // the Pico restarts the moment the whole .uf2 has arrived, so the drive vanishes before the browser is "done"
      log('(the drive went away while saving: that is normal, it means the Pico took the firmware)');
    }
    return 'saved';
  }

  global.PiLuaFlasher = {
    FW, boardOf, need, flashEsp, knownHalfKay, pickHalfKay, waitHalfKay, flashTeensy, parseHex,
    TEENSY_REBOOT_PY, PICO_REBOOT_PY, teensyArduinoReboot, saveUf2, HALFKAY,
  };
})(typeof window !== 'undefined' ? window : globalThis);
