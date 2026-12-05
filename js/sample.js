// PiLua - default palette and the blank starting project
(function (global) {
  const PALETTE = ['#0b0b14', '#23284a', '#6b2a4f', '#1f6b4a', '#8a5230', '#4a4f5c', '#a8adb8', '#f4f1e8',
    '#e23b4b', '#f2902f', '#f7d64a', '#5ccf5a', '#3fa7e8', '#8c7bd8', '#f28bb8', '#f5c99b'];

  function blankProject() {
    return {
      version: 1,
      name: 'Untitled',
      palette: PALETTE.slice(),
      transparent: 0,
      sprites: [],
      scripts: [],
      game: { w: 120, h: 120, scale: 2, fps: 30, border: 0 },
      hardware: Object.assign({ board: 'pico', preset: 'waveshare-1.3', overclock: false },
        JSON.parse(JSON.stringify(global.PicoExport.DISPLAY_PRESETS['waveshare-1.3']))),
    };
  }

  // what every new script starts with: a working skeleton + a cheat sheet of the keywords
  const STARTER_SCRIPT = `-- PiLua script. Delete whatever you don't need.

function _init()
  -- runs once at the start
  x, y = SCREEN_W / 2, SCREEN_H / 2
end

function _update()
  -- runs every frame (30 times a second): move things, check buttons
  if button("left") then x = x - 1 end
  if button("right") then x = x + 1 end
  if button("up") then y = y - 1 end
  if button("down") then y = y + 1 end
end

function _draw()
  -- runs every frame after _update: draw everything
  cls(1)
  rectfill(x, y, 8, 8, 11)
  print("HELLO", 2, 2, 7)
end

--[[ CHEAT SHEET ------------------------------------------------

 DRAW            cls(c)  spr("name", x, y, flip_x, flip_y)
                 print("text", x, y, c)  textw("text")
                 rect(x, y, w, h, c)  rectfill(...)  line(x0, y0, x1, y1, c)
                 circ(x, y, r, c)  circfill(...)  pset(x, y, c)
                 camera(x, y)   zoom(2, x, y) / zoom(1)
                 SCREEN_W  SCREEN_H   colours: 0-15

 SCREEN.*        screen.clear(c)  screen.drawSprite("name", x, y)
 (microStudio    screen.drawText("text", x, y, size, c)
  style)         screen.fillRect(x, y, w, h, c)  screen.fillRound(x, y, w, h, c)
                 screen.drawLine(x1, y1, x2, y2, c)  screen.width  screen.height
                 (init / update / draw also work without the _)

 BUTTONS         button("left")          -- true while held
                 button_pressed("a")     -- true once, when pressed
                 "left" "right" "up" "down" "a" "b" "x" "y"
                 "bootsel" = the white button on the Pico (Space in preview)

 MATHS           rnd(10)  irnd(1, 6)  flr  ceil  abs  min  max  sqrt
                 clamp(v, lo, hi)  dist(x1, y1, x2, y2)  time()
                 collide(ax, ay, aw, ah, bx, by, bw, bh)
                 x, y = move_towards(x, y, tx, ty, speed)
                 if a +/- 5 b then  (a within 5 of b)
                 z = lerp(z, target, 0.1)  (smooth glide, e.g. zoom)
                 touching("player", px, py, "coin", cx, cy)

 MAPS            map("level1", 0, 0)   tile_at("level1", x, y)
                 x, y = move_and_collide("level1", x, y, dx, dy, w, h)
                 follow(x, y, 0.15, "level1")   (camera after the player)
 SCENES          scene("menu") -> menu_init / menu_update / menu_draw
 EFFECTS         particles(x, y, colour, amount, speed)
 (Maps folder)   set_tile("level1", x, y, "coin")  / nil = empty

 SOUND           beep("C5", 100)   tune("C4 E4 G4 C5:2", 150)
                 (Pico: set the buzzer pin in Hardware settings)

 PICO HARDWARE   machine.clock_speed = 250    -- MHz
                 machine.led = true           -- board LED
                 machine.backlight = 50       -- 0-100
                 machine.temperature  machine.free_memory
                 machine.restart()
                 pin_write(15, true)  pin_read(14)  analog_read(26)

 SHORTCUTS       x += 1   x -= 1   x *= 2   x /= 2   name ..= "!"

 DEBUG           log("score", score)   -- shows in the console

 More: Help > API docs (F1) and Help > Example: ...
-----------------------------------------------------------------]]
`;

  global.PFSample = { PALETTE, blankProject, STARTER_SCRIPT };
})(typeof window !== 'undefined' ? window : globalThis);
