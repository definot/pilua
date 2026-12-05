# PiLua

A small game engine/editor for Raspberry Pi Pico and Pico 2 with an SPI TFT screen.
You write games in **Lua**, draw sprites in the built-in pixel editor, and play them in the editor.
When you export, the Lua is converted to **MicroPython**, the sprites are packed into `sprites.bin`,
and everything is uploaded to the Pico over USB.

## Start
Double-click `index.html` - it opens in Microsoft Edge (or Chrome). No install needed.
Use **Edge or Chrome**: USB upload uses Web Serial, which other browsers don't have.
(`Start PiLua.bat` is an optional alternative that serves it on http://localhost:8123; it needs Python
and a command window, which Family Safety may block.)

## No code? Use VPiLua nodes
Click the node button next to **Scripts**. Events (Create, Step, Draw, Button ...) start white wires;
each wire means "then do this". Type values straight into the nodes: `5`, `x + 2`, `irnd(1, 10)`,
`mouse_x()`. In text boxes, `{score}` shows a variable. **Show the Lua** shows the code your nodes make.

## Get a game onto the Pico
1. Flash **MicroPython 1.20+** for your board (Pico, Pico W, Pico 2, Pico 2 W) from micropython.org.
2. Wire the display and buttons, then set the pins in **Hardware & display** (presets included for the
   Waveshare Pico-LCD-1.3 / 1.14 and generic ST7789, ST7735 and ILI9341 screens).
3. Click **Upload to Pico** and pick the board's serial port. The game starts right away, and again at every power-up.
   Without Web Serial, use **Export ZIP** and copy `main.py`, `game.py`, `pge.py` and `sprites.bin` with Thonny.

## Files on the Pico
- `main.py`: the hardware config. It sets up the screen first, then starts `game.py`
  (so big games still leave enough memory for the screen).
- `game.py`: your Lua game converted to MicroPython.
- `pge.py`: the runtime (TFT driver, drawing, input, Lua helpers).
- `sprites.bin`: 4-bit sprites, including pre-flipped copies.

See **Lua API reference** in the editor for the full API and the Lua features that aren't supported.
