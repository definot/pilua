// PiLua - example scripts for Help -> Examples. Each one is a complete little program you can run.
(function (global) {
  const EXAMPLES = [
    {
      name: 'move_a_square',
      title: 'Move a square (buttons)',
      code: `-- Move a square with the arrow keys (or the d-pad on the Pico).
-- Hold Z (button A) to go faster.

function _init()
  x, y = SCREEN_W / 2, SCREEN_H / 2
end

function _update()
  local speed = 1
  if button("a") then speed = 3 end
  if button("left") then x = x - speed end
  if button("right") then x = x + speed end
  if button("up") then y = y - speed end
  if button("down") then y = y + speed end
  x = clamp(x, 0, SCREEN_W - 8)
  y = clamp(y, 0, SCREEN_H - 8)
end

function _draw()
  cls(1)
  rectfill(x, y, 8, 8, 11)
  print("X " .. flr(x) .. "  Y " .. flr(y), 2, 2, 7)
end
`,
    },
    {
      name: 'screen_size',
      title: 'Screen size & scaling',
      code: `-- SCREEN_W and SCREEN_H are the game size (set in File > Game settings).
-- With 2x scale, a 120x120 game fills a 240x240 screen with chunky pixels.

function _draw()
  cls(0)
  rect(0, 0, SCREEN_W, SCREEN_H, 12)          -- outline the whole game area
  line(0, 0, SCREEN_W - 1, SCREEN_H - 1, 5)     -- corner to corner
  line(SCREEN_W - 1, 0, 0, SCREEN_H - 1, 5)
  circfill(SCREEN_W / 2, SCREEN_H / 2, 10, 10)  -- dead centre
  print(SCREEN_W .. " X " .. SCREEN_H, 3, 3, 7)
end
`,
    },
    {
      name: 'microstudio_style',
      title: 'microStudio style (screen.drawSprite)',
      code: `-- microStudio-style names: screen.* and init/update/draw without the _.
-- Make a sprite called "player" first (+ next to Sprites), or it draws a box instead.

init = function()
  x = 20
  y = screen.height / 2
end

update = function()
  if button("left") then x = x - 1 end
  if button("right") then x = x + 1 end
  if button("up") then y = y - 1 end
  if button("down") then y = y + 1 end
end

draw = function()
  screen.clear(1)
  screen.fillRect(0, screen.height - 10, screen.width, 10, 3)   -- ground
  screen.fillRound(screen.width - 20, 16, 16, 16, 10)          -- sun
  local ok = pcall(function() screen.drawSprite("player", x, y) end)
  if not ok then screen.drawRect(x, y, 8, 8, 7) end   -- no "player" sprite yet
  screen.drawText("SCREEN.DRAWSPRITE", 2, 2, 8, 7)
end
`,
    },
    {
      name: 'pico_hardware',
      title: 'Pico hardware words (machine.*)',
      code: `-- Simple words for Pico hardware. On export they become MicroPython.
machine.clock_speed = 250   -- run faster (MHz). Normal: 125 Pico, 150 Pico 2
machine.backlight = 100     -- screen brightness 0-100

function _update()
  -- blink the LED on the Pico board twice a second
  machine.led = flr(time() * 2) % 2 == 0

  -- A / B make the screen dimmer / brighter
  if button_pressed("a") then machine.backlight = machine.backlight - 20 end
  if button_pressed("b") then machine.backlight = machine.backlight + 20 end
end

function _draw()
  cls(1)
  print("CLOCK  " .. machine.clock_speed .. " MHZ", 4, 4, 7)
  print("TEMP   " .. machine.temperature .. " C", 4, 12, 7)
  print("MEMORY " .. machine.free_memory .. " KB", 4, 20, 7)
  print("LIGHT  " .. machine.backlight .. "%", 4, 28, 7)
  print("A/B = DIMMER/BRIGHTER", 4, 44, 6)
end
`,
    },
    {
      name: 'pins',
      title: 'Your own LEDs, buttons & knobs (pins)',
      code: `-- Wire extra parts to the Pico's GPIO pins and use them from Lua.
-- LED on GP15 (through a resistor), button from GP14 to GND, knob on GP26.

function _update()
  local pressed = not pin_read(14)   -- buttons to GND read false while pressed
  pin_write(15, pressed)            -- LED follows the button
  knob = analog_read(26)            -- 0 to 1
end

function _draw()
  cls(1)
  print("KNOB", 4, 4, 7)
  rect(4, 12, 100, 8, 6)
  rectfill(4, 12, knob * 100, 8, 10)
end
`,
    },
    {
      name: 'mouse',
      title: 'Mouse: cursor, clicking and painting',
      code: `-- Move the mouse over the screen. Hold left to paint,
-- click the boxes to pick a colour, right-click to clear.
function _init()
  dots = {}
  colour = 8
end

function _update()
  local mx, my = mouse_x(), mouse_y()
  if mouse_pressed("left") and my < 10 then
    colour = flr(mx / 10) % 16          -- clicked a colour box
  elseif mouse_button("left") and my >= 10 then
    table.insert(dots, {x = mx, y = my, c = colour})
    if #dots > 400 then table.remove(dots, 1) end
  end
  if mouse_pressed("right") then dots = {} end
end

function _draw()
  cls(1)
  for i = 0, 15 do rectfill(i * 10, 0, 10, 9, i) end
  rect(colour * 10, 0, 10, 9, 7)
  for _, d in ipairs(dots) do rectfill(d.x - 1, d.y - 1, 3, 3, d.c) end
  -- the Pico has no pointer of its own, so draw one
  local mx, my = mouse_x(), mouse_y()
  line(mx - 3, my, mx + 3, my, 7)
  line(mx, my - 3, mx, my + 3, 7)
end
`,
    },
    {
      name: 'circle_clicker',
      title: 'Game: click the circles in time (mouse)',
      code: `-- CIRCLE CLICKER
-- A ring shrinks onto each circle. Click the circle the moment
-- the ring touches it. The closer the timing, the more points.
-- Missing drains your health. How long can you last?

-- timing windows, in seconds from the perfect moment
PERFECT, GOOD, OK = 0.07, 0.14, 0.22
COLOURS = {8, 12, 11, 13, 9}

function _init()
  best = 0
  state = "title"
  pops = {}
end

function new_game()
  circles = {}
  pops = {}
  score, combo, max_combo = 0, 0, 0
  health = 1
  number = 0
  start_t = time()
  next_spawn = time() + 0.8
  state = "play"
end

-- how hard it is: goes from 0 to 1 over about two minutes
function level()
  return min((time() - start_t) / 120, 1)
end

function spawn()
  local r = max(6, flr(SCREEN_H / 9))   -- circle size follows the screen size
  local c = {
    x = irnd(r + 4, SCREEN_W - r - 4),
    y = irnd(r + 13, SCREEN_H - r - 4),
    r = r,
    approach = 1.3 - level() * 0.6,   -- seconds the ring takes to close
  }
  c.due = time() + c.approach
  number = number % 9 + 1
  c.n = number
  c.col = COLOURS[irnd(1, #COLOURS)]
  table.insert(circles, c)
end

function popup(x, y, text, col)
  table.insert(pops, {x = x, y = y, text = text, col = col, t = time()})
end

function miss(c)
  combo = 0
  health = health - 0.15
  popup(c.x, c.y, "MISS", 8)
end

function hit(c, off)
  local pts, text, col
  if off <= PERFECT then pts, text, col = 300, "PERFECT", 10
  elseif off <= GOOD then pts, text, col = 100, "GOOD", 11
  else pts, text, col = 50, "OK", 12 end
  combo = combo + 1
  max_combo = max(max_combo, combo)
  score = score + pts * (1 + flr(combo / 10))
  health = min(health + 0.04, 1)
  popup(c.x, c.y, text, col)
end

function update_play()
  local now = time()
  if now >= next_spawn then
    spawn()
    next_spawn = now + 0.95 - level() * 0.5 + rnd(0.25)
  end

  -- a click hits the oldest circle under the pointer
  if mouse_pressed("left") or mouse_pressed("right") then
    local mx, my = mouse_x(), mouse_y()
    for i, c in ipairs(circles) do
      if dist(mx, my, c.x, c.y) <= c.r + 2 then
        local off = abs(now - c.due)
        if off <= OK then
          hit(c, off)
          table.remove(circles, i)
        elseif now < c.due - OK then
          -- way too early counts as a miss
          miss(c)
          table.remove(circles, i)
        end
        break
      end
    end
  end

  -- circles nobody clicked in time
  for i = #circles, 1, -1 do
    if now > circles[i].due + OK then
      miss(circles[i])
      table.remove(circles, i)
    end
  end

  if health <= 0 then
    best = max(best, score)
    state = "over"
    over_t = now
  end
end

function _update()
  if state == "play" then
    update_play()
  elseif state == "title" and mouse_pressed("left") then
    new_game()
  elseif state == "over" and time() - over_t > 1 and mouse_pressed("left") then
    new_game()
  end
  -- old popups fade away
  for i = #pops, 1, -1 do
    if time() - pops[i].t > 0.6 then table.remove(pops, i) end
  end
end

function center(text, y, col)
  print(text, flr((SCREEN_W - textw(text)) / 2), y, col)
end

function draw_cursor()
  local mx, my = mouse_x(), mouse_y()
  circ(mx, my, 3, 7)
  pset(mx, my, 7)
end

function _draw()
  cls(1)
  if state == "title" then
    center("CIRCLE CLICKER", SCREEN_H / 2 - 30, 10)
    center("click circles as the rings close", SCREEN_H / 2 - 20, 7)
    center("click to start", SCREEN_H / 2 + 20, 11)
    if best > 0 then center("best " .. best, SCREEN_H / 2 + 30, 6) end
    -- a demo circle
    local k = (time() * 0.8) % 1
    circfill(SCREEN_W / 2, SCREEN_H / 2 + 2, 5, 12)
    circ(SCREEN_W / 2, SCREEN_H / 2 + 2, 5 + (1 - k) * 10, 7)
    draw_cursor()
    return
  end

  local now = time()
  -- circles: the ones that are due soonest are drawn on top
  for i = #circles, 1, -1 do
    local c = circles[i]
    local left = c.due - now
    circfill(c.x, c.y, c.r, c.col)
    circ(c.x, c.y, c.r, 7)
    print(c.n, c.x - 1, c.y - 2, 7)
    -- approach ring: shrinks to the circle's edge at the perfect moment
    local ring = c.r + max(left, 0) / c.approach * c.r * 2.5
    circ(c.x, c.y, ring, abs(left) <= PERFECT and 10 or 6)
  end

  for _, p in ipairs(pops) do
    local up = (now - p.t) * 20
    print(p.text, p.x - flr(textw(p.text) / 2), p.y - 14 - up, p.col)
  end

  -- top bar: score, combo, health
  rectfill(0, 0, SCREEN_W, 9, 0)
  print("SCORE " .. score, 2, 2, 7)
  if combo > 1 then print("COMBO x" .. combo, 52, 2, 10) end
  rect(SCREEN_W - 62, 2, 60, 5, 6)
  local hw = flr(58 * max(health, 0))
  if hw > 0 then rectfill(SCREEN_W - 61, 3, hw, 3, health > 0.3 and 11 or 8) end

  if state == "over" then
    rectfill(SCREEN_W / 2 - 70, SCREEN_H / 2 - 26, 140, 52, 0)
    rect(SCREEN_W / 2 - 70, SCREEN_H / 2 - 26, 140, 52, 7)
    center("GAME OVER", SCREEN_H / 2 - 20, 8)
    center("score " .. score, SCREEN_H / 2 - 8, 7)
    center("best combo " .. max_combo .. "   best " .. best, SCREEN_H / 2 + 2, 6)
    if now - over_t > 1 then center("click to play again", SCREEN_H / 2 + 14, 11) end
  end
  draw_cursor()
end
`,
    },
    {
      name: 'roulette',
      title: 'Game: roulette with play chips (mouse + scroll wheel)',
      code: `-- ROULETTE HYPE (play chips only)
-- Click a colour, scroll the mouse wheel to change your bet, then hit SPIN.
-- Red and black pay 2x, green (and gold) pay big.
-- Cutscenes: intro, countdown, slow-mo finish, win tiers (WIN ->
-- BIG WIN -> MEGA WIN -> JACKPOT), cracked-screen loss, ON FIRE
-- streaks and a TV-off game over. Wins in a row pay more.
-- WORLDS (MAP, top bar): VEGAS -> MIAMI -> LA. Buy a flight with chips:
-- every world has a bigger wheel, higher stakes, its own scenery and shop.
-- SHOP (top right): upgrades for the world you are in.
-- Chips, upgrades and worlds are saved. Going broke only takes your chips.
--
-- WHERE THINGS ARE
--   settings ........ pockets, colours, the WORLDS and their SHOP lists
--   saving .......... load_game / save_game
--   wheel ........... build_wheel / apply_upgrades (pays) / set_world
--   start ........... _init / new_game / set_state + small helpers
--   effects ......... particles, bursts, rockets, rings, floating text
--   game screens .... intro, bet, shop, count (3-2-1), spin, result
--   _update ......... runs the screen that is on
--   RGB LED ......... the board LED follows the game
--   text / drawing .. big text helpers, wheel, panel, overlays, _draw
-- Made for a 160x85 game (the 1.9" screen at 2x). The effects are
-- picked to stay fast on a Pico: fills, lines, big text (print with
-- a scale) and a capped particle count.

-- ---------------------------------------------------------------- settings
N = 15                        -- pockets (set by build_wheel)
COL = {red = 8, black = 0, green = 11, gold = 10}
TXT = {red = 8, black = 6, green = 11, gold = 10}   -- text colour for each
SHORT = {red = "RED", black = "BLK", green = "GRN", gold = "GOLD"}
PAY = {red = 2, black = 2, green = 14, gold = 0}
PX = 76                       -- left edge of the controls
PR = 4                        -- pocket size (set by the world)
CHIPC = {8, 10, 12, 7}        -- falling chip colours
DISCO = {2, 13, 3}            -- Vegas disco floor tiles
FLAME = {8, 9, 10}
MAXP = 36                     -- most particles at once (keeps it fast)
TIERS = {"WIN!", "BIG WIN", "MEGA WIN", "JACKPOT!"}
TIER_T = {2.6, 3.4, 4.3, 5.2} -- how long each win cutscene lasts
COUNT = {"3", "2", "1", "GO!!"}
SHOP_X, SHOP_Y = 124, 0       -- the SHOP button in the top bar
MAP_X = 94                    -- the MAP button in the top bar

-- Upgrades (each world has its own):
--   green +1 green pocket | pay green pays +1 | gold gold pays +2 | hot streaks pay more
--   nudge 4% a near miss hops in | net 10% back on a loss | fast (Vegas only, works everywhere)
-- Balance: red / black pay a bit under even, green / gold about even. Upgrades push it a
-- little over, and the max bet keeps chips from running away: bigger worlds = bigger bets.
WORLDS = {
  {name = "VEGAS", cost = 0, minb = 5, maxb = 10000, rb = 7, greens = 1, golds = 0,
   green = 14, gold = 0, r = 24, pr = 4, maxbonus = 2.5, key = "upg_",
   hype = {8, 9, 10, 11, 12, 14}, dark = {1, 2, 13, 2}, led = {255, 60, 0},
   shop = {
     {id = "green", name = "EXTRA GREEN", info = "one more green slot", cost = {300, 900}},
     {id = "fast", name = "FAST SPIN", info = "ball rolls faster", cost = {100, 250, 500}},
     {id = "nudge", name = "LUCKY NUDGE", info = "near miss hops in", cost = {400, 1200, 3000}},
     {id = "pay", name = "GREEN PAYS +1", info = "green pays more", cost = {300, 800, 2000}},
     {id = "net", name = "SAFETY NET", info = "red/blk loss: 10% back", cost = {500, 2000}},
   }},
  {name = "MIAMI", cost = 10000, minb = 50, maxb = 500000, rb = 10, greens = 1, golds = 1,
   green = 20, gold = 21, r = 26, pr = 3, maxbonus = 3, key = "mia_",
   hype = {14, 12, 13, 14, 11, 10}, dark = {2, 13, 1, 13}, led = {255, 0, 160},
   shop = {
     {id = "green", name = "NEON GREEN", info = "one more green slot", cost = {3000, 9000}},
     {id = "gold", name = "GOLD PAYS +2", info = "gold pays more", cost = {4000, 12000, 30000}},
     {id = "hot", name = "HOT STREAK", info = "streaks pay more", cost = {5000, 15000}},
     {id = "nudge", name = "LUCKY NUDGE", info = "near miss hops in", cost = {6000, 18000, 45000}},
     {id = "net", name = "CASHBACK", info = "red/blk loss: 10% back", cost = {8000, 25000}},
   }},
  {name = "LA", cost = 150000, minb = 500, maxb = 999999999, rb = 12, greens = 2, golds = 1,
   green = 25, gold = 26, r = 27, pr = 3, maxbonus = 3.5, key = "la_",
   hype = {9, 10, 14, 8, 12, 15}, dark = {2, 4, 13, 2}, led = {255, 120, 0},
   shop = {
     {id = "green", name = "STAR GREEN", info = "one more green slot", cost = {40000}},
     {id = "gold", name = "GOLD PAYS +2", info = "gold pays more", cost = {50000, 150000, 400000}},
     {id = "hot", name = "HOT STREAK", info = "streaks pay more", cost = {60000, 180000}},
     {id = "double", name = "DOUBLE UP", info = "4% a win pays 2x", cost = {70000, 200000, 500000}},
     {id = "nudge", name = "LUCKY NUDGE", info = "near miss hops in", cost = {80000, 240000, 600000}},
   }},
}
UPG_IDS = {"green", "fast", "nudge", "pay", "net", "gold", "hot", "double"}

-- ---------------------------------------------------------------- saving
-- chips, best and upgrades stay on the Pico's flash (save.json)
function load_game()
  chips = load_data("chips", 100)
  if chips < 5 then chips = 100 end
  best = max(load_data("best", 100), chips)
  unlocked = clamp(load_data("unlocked", 1), 1, #WORLDS)
  for w = 1, #WORLDS do
    for _, s in ipairs(WORLDS[w].shop) do
      UPG[w][s.id] = clamp(load_data(WORLDS[w].key .. s.id, 0), 0, #s.cost)
    end
  end
  set_world(clamp(load_data("world", 1), 1, unlocked))
  shown = chips
end

function save_game()
  save_data("chips", chips)
  save_data("best", best)
  save_data("world", world)
  save_data("unlocked", unlocked)
  for w = 1, #WORLDS do
    for _, s in ipairs(WORLDS[w].shop) do save_data(WORLDS[w].key .. s.id, UPG[w][s.id]) end
  end
end

-- ---------------------------------------------------------------- wheel
-- the pockets: red / black, plus greens (and a gold) spread evenly round the wheel
function build_wheel()
  local spec = {}
  for i = 1, W.greens + upg.green do spec[#spec + 1] = "green" end
  if W.golds > 0 then table.insert(spec, 2, "gold") end
  local k = #spec
  N = W.rb * 2 + k
  slots, nums = {}, {}
  local placed, n, g = 0, 0, 0
  for i = 1, N do
    if placed < k and i - 1 >= flr(placed * N / k) then
      placed = placed + 1
      slots[i] = spec[placed]
      if spec[placed] == "gold" then
        nums[i] = "$"
      else
        g = g + 1
        nums[i] = string.sub("000", 1, g)
        if g == 1 then nums[i] = 0 end
      end
    else
      n = n + 1
      if n % 2 == 1 then slots[i] = "red" else slots[i] = "black" end
      nums[i] = n
    end
  end
  -- each pocket's direction and colour, worked out once (the wheel only turns them)
  SCA, SSA, SCOL = {}, {}, {}
  for i = 1, N do
    local a = slot_angle(i)
    SCA[i], SSA[i], SCOL[i] = cos(a), sin(a), COL[slots[i]]
  end
end

-- the 12 chasing lights on the rim, same idea
LCA, LSA = {}, {}
for i = 0, 11 do
  LCA[i], LSA[i] = cos(i * 0.5236), sin(i * 0.5236)
end

-- what each colour pays. More greens = each pays less (so it stays fair-ish).
function apply_upgrades()
  build_wheel()
  local g = W.greens + upg.green
  PAY.green = flr((W.green + upg.pay) * (1 + 0.08 * (g - 1)) / g)
  PAY.gold = W.gold + upg.gold * 2
  -- the colour buttons: 3 or 4 of them across the panel
  BUTTONS = {}
  local kinds = {"red", "black", "green"}
  if W.golds > 0 then kinds[4] = "gold" end
  BW = flr((82 - 2 * (#kinds - 1)) / #kinds)
  for i = 1, #kinds do BUTTONS[i] = {kinds[i], PX + (i - 1) * (BW + 2)} end
  if PAY[pick] == nil or (pick == "gold" and W.golds == 0) then pick = "red" end
end

-- go to world w (its wheel, colours, bets)
function set_world(w)
  world = w
  W = WORLDS[w]
  upg = UPG[w]
  HYPE, DARK, PR = W.hype, W.dark, W.pr
  apply_upgrades()
  bet = clamp(bet, W.minb, max(W.minb, min(W.maxb, chips)))
end

-- ---------------------------------------------------------------- start
function _init()
  stars = {}
  for i = 1, 14 do
    stars[i] = {x = irnd(0, SCREEN_W - 1), y = irnd(10, SCREEN_H - 1)}
  end
  warp = {}
  for i = 1, 16 do
    local a = i * 0.3927 + rnd(0.3)
    warp[i] = {c = cos(a), s = sin(a), d = rnd(100)}
  end
  best = 100
  NOW = time()
  UPG = {}
  for w = 1, #WORLDS do
    UPG[w] = {}
    for _, id in ipairs(UPG_IDS) do UPG[w][id] = 0 end
  end
  unlocked, bet, pick, chips = 1, 10, "red", 100
  set_world(1)
  new_game()
  load_game()
  start_intro()
end

-- a fresh run: 100 chips back in Vegas (upgrades and worlds you bought stay)
function new_game()
  nudged, refund, shop_msg, shop_msg_c, shop_msg_t = false, 0, "", 7, -9
  chips, shown = 100, 100     -- shown = the chip counter, rolling towards chips
  bet, pick = 10, "red"
  set_world(1)
  dest = 1                    -- the world a flight goes to
  z, zt = 0, 0                -- zoom: 0 = table view, 1 = wheel close-up
  lb, lbt = 0, 0              -- letterbox bars (cutscene look)
  wr, wspeed = 0, 0.004       -- wheel angle and speed (radians per 1/30 s)
  ball, bspeed, bdrop = 0, 0, 0
  landed = false
  result, win, streak, bonus = 1, 0, 0, 1
  tier, shown_tier, win_shown = 1, 0, 0
  under, num_pop, count_n, intro_n = 1, 0, 0, 0
  history, parts, rings, floats, cracks = {}, {}, {}, {}, {}
  shake, flash, bet_pop, next_ring, bump = 0, 0, 0, 0, 0
  last_mx, last_my = mouse_x(), mouse_y()
  last_t = time()
  set_state("bet")
end

function set_state(s)
  state = s       -- intro, bet, count, spin, result, fire, broke
  t_state = time()
end

function lerp(a, b, t) return a + (b - a) * t end
function ease(t) return t * t * (3 - 2 * t) end
function slot_angle(i) return (i - 1) / N * 6.2832 - 1.5708 end
-- party colour that changes speed times a second (NOW = this frame's time)
function hype(speed) return HYPE[flr(NOW * speed) % 6 + 1] end

-- which pocket is at angle a (the pockets turn with the wheel)
function pocket_at(a)
  return flr(((a - wr + 1.5708) % 6.2832) / 6.2832 * N + 0.5) % N + 1
end

-- where the wheel is: small on the left, or big in the middle when zoomed
function wheel_geo()
  local e = ease(z)
  return lerp(35, 80, e), lerp(47, 45, e), lerp(W.r, W.r + 3, e) + bump
end

function ball_pos()
  local cx, cy, r = wheel_geo()
  local br = lerp(r - 8, r, ease(bdrop))
  return cx + cos(ball) * br, cy + sin(ball) * br
end

-- wins in a row pay more: x1, x1.25, x1.5 ... up to the world's max (HOT STREAK: more)
function streak_bonus(s)
  return min(W.maxbonus + upg.hot * 0.5, 1 + (s - 1) * (0.25 + upg.hot * 0.1))
end

-- 2 -> "2", 2.25 -> "2.2", 2.5 -> "2.5" (the same on the Pico and in the editor)
function xtext(b)
  local t = flr(b * 10 + 0.5)
  if t % 10 == 0 then return tostring(flr(t / 10)) end
  return flr(t / 10) .. "." .. t % 10
end

-- 12345 -> "12K", 1500000 -> "1.5M" (short numbers for small spaces)
function short(n)
  if n >= 1000000 then return xtext(flr(n / 100000) / 10) .. "M" end
  if n >= 10000 then return flr(n / 1000) .. "K" end
  return tostring(n)
end

-- how much the mouse wheel changes the bet: about a tenth of it, in whole minimum bets
function bet_step()
  return max(W.minb, flr(bet / 10 / W.minb) * W.minb)
end

function over(x, y, w, h)
  local mx, my = mouse_x(), mouse_y()
  return mx >= x and mx < x + w and my >= y and my < y + h
end

-- ---------------------------------------------------------------- effects
-- particle kinds: 0 confetti, 1 firework rocket, 2 falling chip, 3 spark
function add_part(x, y, dx, dy, c, life, k, g)
  if #parts < MAXP then
    parts[#parts + 1] = {x = x, y = y, dx = dx, dy = dy, c = c, life = life, k = k, g = g}
  end
end

function burst(x, y, n, cols, power)
  for i = 1, n do
    local a, s = rnd(6.2832), power * (0.3 + rnd(0.7))
    add_part(x, y, cos(a) * s, sin(a) * s - power * 0.5, cols[irnd(1, #cols)], 0.5 + rnd(0.9), 0, 0.12)
  end
end

function rocket()
  add_part(irnd(15, SCREEN_W - 15), SCREEN_H, rnd(1) - 0.5, -3.3 - rnd(1), HYPE[irnd(1, 6)], 0.4 + rnd(0.3), 1, 0.08)
end

function chip_rain(cols)
  add_part(rnd(SCREEN_W), -3, rnd(0.6) - 0.3, 0.8 + rnd(1), cols[irnd(1, #cols)], 2, 2, 0.05)
end

function ring(x, y, c)
  if #rings < 6 then rings[#rings + 1] = {x = x, y = y, r = 2, c = c} end
end

function float_text(x, y, text, c)
  floats[#floats + 1] = {x = x, y = y, text = text, c = c, t = 0}
end

function update_effects(dt, f)
  -- lists are rebuilt instead of removing items one by one (faster)
  local keep, boom, n = {}, {}, 0
  local bottom = SCREEN_H + 4
  for i = 1, #parts do
    local p = parts[i]
    local y, dy = p.y, p.dy
    p.x = p.x + p.dx * f
    p.y = y + dy * f
    p.dy = dy + p.g * f
    p.life = p.life - dt
    if p.life > 0 and y < bottom then
      n = n + 1
      keep[n] = p
    elseif p.k == 1 then
      boom[#boom + 1] = p
    end
  end
  parts = keep
  for i = 1, #boom do               -- rockets that burnt out explode
    local p = boom[i]
    burst(p.x, p.y, 16, {p.c, 7, 10}, 1.8)
    ring(p.x, p.y, p.c)
  end
  local kr = {}
  for i = 1, #rings do
    local r = rings[i]
    r.r = r.r + 3.5 * f
    if r.r < 95 then kr[#kr + 1] = r end
  end
  rings = kr
  local kf = {}
  for i = 1, #floats do
    local fl = floats[i]
    fl.t = fl.t + dt
    if fl.t < 0.7 then kf[#kf + 1] = fl end
  end
  floats = kf
  shake = max(0, shake - dt * 12)
  flash = max(0, flash - f)
  bet_pop = max(0, bet_pop - dt * 4)
  num_pop = max(0, num_pop - dt * 8)
  bump = max(0, bump - dt * 10)
  lb = lb + (lbt - lb) * min(1, dt * 8)
  -- the chip counter rolls up / down
  if shown ~= chips then
    local d = chips - shown
    local s = max(1, flr(abs(d) * 0.15))
    if d > 0 then shown = min(chips, shown + s) else shown = max(chips, shown - s) end
  end
end

-- ---------------------------------------------------------------- game screens
function start_intro()
  set_state("intro")
  z, zt = 1, 1
  lb, lbt = 12, 12
  wspeed = 0.15
  intro_n = 0
end

function update_intro(t, f)
  -- the letters of ROULETTE slam in one by one
  local n = 0
  if t > 0.7 then n = min(8, flr((t - 0.7) / 0.1) + 1) end
  if n > intro_n then
    intro_n = n
    shake = 3
    local x = 8 + (n - 1) * 18 + 7
    burst(x, 30, 10, HYPE, 2)
    ring(x, 30, HYPE[(n - 1) % 6 + 1])
    if n == 8 then flash = 2 end
  end
  if t > 1.6 and rnd(1) < 0.12 * f then rocket() end
  if t > 0.6 and mouse_pressed("left") then
    flash = 3
    zt = 0
    lbt = 0
    burst(80, 46, 30, HYPE, 3)
    set_state("bet")
  end
end

-- the cursor leaves a sparkle trail
function trail()
  local mx, my = mouse_x(), mouse_y()
  if mx ~= last_mx or my ~= last_my then
    add_part(mx, my, rnd(1) - 0.5, rnd(1) - 0.5, HYPE[irnd(1, 6)], 0.35, 3, 0.02)
    last_mx, last_my = mx, my
  end
end

function update_bet()
  trail()
  local old = bet
  local w = mouse_wheel()
  if w ~= 0 then
    bet = clamp(bet + w * bet_step(), min(W.minb, chips), min(W.maxb, chips))
  end
  if mouse_pressed("middle") then           -- middle click: ALL IN
    bet = min(W.maxb, chips)
    float_text(PX + 26, 24, "ALL IN!", 10)
    shake = 2
  end
  if bet ~= old then
    local d = bet - old
    if d > 0 then float_text(PX + 40, 12, "+" .. short(d), 11) else float_text(PX + 40, 12, "-" .. short(-d), 8) end
    bet_pop = 1
    burst(PX + 30, 20, 4, {10, 7}, 1)
  end
  if mouse_pressed("left") then
    for _, b in ipairs(BUTTONS) do
      if over(b[2], 34, BW, 15) and pick ~= b[1] then
        pick = b[1]
        local c = COL[pick]
        if c == 0 then c = 6 end
        burst(b[2] + BW / 2, 41, 12, {c, 7}, 1.6)
        ring(b[2] + BW / 2, 41, c)
      end
    end
    if over(PX, 53, 82, 13) and bet > 0 and bet <= chips then start_count() end
    if over(SHOP_X, SHOP_Y, 36, 10) then open_shop() end
    if over(MAP_X, SHOP_Y, 28, 10) then open_map() end
  end
  -- a streak sets the streak text on fire
  if streak >= 2 and rnd(1) < 0.5 then
    add_part(PX + 2 + rnd(44), 82, rnd(0.4) - 0.2, -0.4 - rnd(0.5), FLAME[irnd(1, 3)], 0.3 + rnd(0.3), 3, 0)
  end
end

-- ---------------------------------------------------------------- shop
function open_shop()
  set_state("shop")
  flash = 2
  shop_msg, shop_msg_t = "", -9
  burst(SHOP_X + 17, 5, 16, {9, 10, 7}, 1.8)
end

function say(s, c)
  shop_msg, shop_msg_c, shop_msg_t = s, c, NOW
end

-- what the next level costs (nil = maxed out)
function shop_cost(s)
  local l = upg[s.id]
  if l >= #s.cost then return nil end
  return s.cost[l + 1]
end

function update_shop(t)
  trail()
  if t < 0.25 then return end
  if mouse_pressed("right") or (mouse_pressed("left") and over(2, 73, 40, 11)) then
    flash = 1
    set_state("bet")
    return
  end
  if not mouse_pressed("left") then return end
  for i, s in ipairs(W.shop) do
    local y = 12 + (i - 1) * 12
    if over(112, y, 46, 11) then
      local c = shop_cost(s)
      if c == nil then
        say("ALREADY MAXED!", 6)
      elseif chips - c < 5 then
        say("NOT ENOUGH CHIPS", 8)
        shake = 2
      else
        chips = chips - c
        upg[s.id] = upg[s.id] + 1
        apply_upgrades()
        bet = min(bet, chips)
        save_game()
        say(s.name .. " LV " .. upg[s.id] .. "!!", 11)
        flash = 2
        shake = 3
        burst(135, y + 5, 26, HYPE, 2.4)
        ring(135, y + 5, 10)
        ring(135, y + 5, 7)
        float_text(118, y, "-" .. c, 8)
      end
    end
  end
end

function draw_shop()
  cls(0)
  local k = flr(NOW * 20) % 20               -- moving stripes
  for i = -1, 9 do
    local x = i * 20 + k
    line(x, 10, x - 12, 84, 1)
    line(x + 1, 10, x - 11, 84, 1)
  end
  rectfill(0, 0, SCREEN_W, 9, 0)
  wavec(W.name .. " SHOP", 4, 1)
  for i, s in ipairs(W.shop) do
    local y = 12 + (i - 1) * 12
    rectfill(0, y, 110, 11, 0)
    print(s.name, 3, y, 7)
    print(s.info, 3, y + 6, 13)
    for l = 1, #s.cost do                   -- level pips
      local pc = 5
      if l <= upg[s.id] then pc = 10 end
      rectfill(84 + (l - 1) * 7, y + 3, 5, 5, pc)
    end
    local c = shop_cost(s)
    local label, fill, tc = "MAX", 5, 7
    if c ~= nil then
      label = tostring(c)
      if chips - c >= 5 then fill, tc = 3, 11 else fill, tc = 2, 6 end
    end
    rectfill(112, y, 46, 11, fill)
    if over(112, y, 46, 11) then rect(112, y, 46, 11, hype(10)) else rect(112, y, 46, 11, 5) end
    print(label, 112 + flr((46 - textw(label)) / 2), y + 3, tc)
  end
  button(2, 73, 40, 11, 2, "BACK", 7, false)
  if over(2, 73, 40, 11) then rect(2, 73, 40, 11, 7) end
  local msg, mc = "CHIPS " .. shown, 10
  if NOW - shop_msg_t < 1.6 then msg, mc = shop_msg, shop_msg_c end
  print(msg, 46 + flr((112 - textw(msg)) / 2), 76, mc)
end

-- ---------------------------------------------------------------- world map + flights
function open_map()
  set_state("map")
  flash = 2
  shop_msg, shop_msg_t = "", -9
  burst(MAP_X + 14, 5, 14, {12, 7, 14}, 1.6)
end

function update_map(t)
  trail()
  if t < 0.25 then return end
  if mouse_pressed("right") or (mouse_pressed("left") and over(2, 73, 40, 11)) then
    flash = 1
    set_state("bet")
    return
  end
  if not mouse_pressed("left") then return end
  for w = 1, #WORLDS do
    local x = 3 + (w - 1) * 52
    if over(x, 13, 50, 56) then
      local c = WORLDS[w].cost
      if w == world then
        say("YOU ARE HERE", 6)
      elseif w <= unlocked then
        start_travel(w)
      elseif w > unlocked + 1 then
        say("UNLOCK " .. WORLDS[w - 1].name .. " FIRST", 8)
      elseif chips - c < WORLDS[w].minb then
        say("NEED " .. short(c + WORLDS[w].minb) .. " CHIPS", 8)
        shake = 2
      else
        chips = chips - c
        unlocked = w
        float_text(x + 10, 60, "-" .. short(c), 8)
        start_travel(w)
      end
    end
  end
end

-- cutscene: a plane flies you to the next world
function start_travel(w)
  dest = w
  flash = 3
  lbt = 12
  set_state("travel")
end

function update_travel(t)
  if t > 0.9 and world ~= dest then         -- halfway: you are there now
    set_world(dest)
    save_game()
    flash = 2
    burst(80, 40, 30, HYPE, 2.6)
    ring(80, 40, 7)
  end
  if t > 0.9 and rnd(1) < 0.3 then rocket() end
  if t > 2.8 or (t > 1.4 and mouse_pressed("left")) then
    if world ~= dest then set_world(dest) save_game() end
    lbt = 0
    set_state("bet")
  end
end

-- a palm tree: trunk leaning by lean, leaves swaying in the wind
function palm(x, y, h, lean, c)
  local tx, ty = x + lean, y - h
  line(x, y, tx, ty, c)
  line(x + 1, y, tx + 1, ty, c)
  local sw = sin(NOW * 1.5 + x) * 1.5
  for k = -2, 2 do                           -- five fronds; the outer ones droop
    local ex = tx + k * 5 + sw
    local ey = ty + 2 + abs(k) * 2
    line(tx, ty, ex, ey, c)
    if k == -2 or k == 2 then line(ex, ey, ex + k, ey + 3, c) end
  end
  circfill(tx, ty + 1, 1, c)
end

-- the scenery behind the wheel in Miami and LA
function draw_scene()
  if world == 2 then                         -- MIAMI: neon sunset, sun, grid, palms
    rectfill(0, 10, SCREEN_W, 14, 1)
    rectfill(0, 24, SCREEN_W, 12, 13)
    rectfill(0, 36, SCREEN_W, 10, 14)
    rectfill(0, 46, SCREEN_W, 8, 9)
    circfill(80, 54, 22, 10)
    for k = 0, 3 do rectfill(56, 40 + k * 4, 48, 1 + flr(k / 2), 9) end
    rectfill(0, 54, SCREEN_W, 31, 1)
    local o = flr(NOW * 12) % 6
    for k = 0, 4 do                          -- the neon grid rolling towards you
      local y = 55 + k * k + o * (k + 1) / 3
      if y < SCREEN_H then line(0, y, SCREEN_W, y, 14) end
    end
    for k = -6, 6 do line(80 + k * 6, 54, 80 + k * 26, SCREEN_H, 13) end
    palm(10, 84, 44, 6, 0)
    palm(150, 84, 40, -5, 0)
    palm(28, 84, 30, 4, 0)
  else                                       -- LA: sunset, hills, the sign, skyline, palms
    rectfill(0, 10, SCREEN_W, 12, 13)
    rectfill(0, 22, SCREEN_W, 10, 14)
    rectfill(0, 32, SCREEN_W, 10, 9)
    rectfill(0, 42, SCREEN_W, 10, 10)
    circfill(118, 48, 12, 15)
    circfill(30, 70, 40, 2)
    circfill(110, 78, 46, 2)
    print("HOLLYWOOD", 8, 36, 7)
    for k = 0, 9 do                          -- skyline with lit windows
      local bh = 12 + (k * 7) % 19
      local bx = k * 16
      rectfill(bx, SCREEN_H - bh, 13, bh, 0)
      if flr(NOW * 2 + k) % 3 > 0 then pset(bx + 4, SCREEN_H - bh + 4, 10) end
      pset(bx + 8, SCREEN_H - bh + 8, 10)
    end
    palm(12, 84, 46, 5, 0)
    palm(146, 84, 50, -6, 0)
    palm(134, 84, 34, -3, 0)
  end
end

function draw_map()
  cls(1)
  rectfill(0, 0, SCREEN_W, 9, 0)
  wavec("WORLD MAP", 4, 1)
  for w = 1, #WORLDS do
    local x = 3 + (w - 1) * 52
    local wd = WORLDS[w]
    local hot = over(x, 13, 50, 56)
    rectfill(x, 13, 50, 56, 0)
    -- a little postcard of each world
    if w == 1 then
      for k = 0, 5 do rectfill(x + 2 + k * 8, 15 + (k % 2) * 6, 6, 6, DISCO[k % 3 + 1]) end
      print("$", x + 22, 22, 10, 2)
    elseif w == 2 then
      rectfill(x + 1, 14, 48, 10, 13)
      rectfill(x + 1, 24, 48, 8, 14)
      circfill(x + 25, 32, 8, 10)
      rectfill(x + 1, 32, 48, 6, 1)
    else
      rectfill(x + 1, 14, 48, 10, 9)
      rectfill(x + 1, 24, 48, 8, 10)
      circfill(x + 25, 40, 14, 2)
      rectfill(x + 1, 32, 48, 6, 2)
    end
    if w >= 2 then
      line(x + 6, 37, x + 9, 20, 0)
      line(x + 9, 20, x + 4, 23, 0)
      line(x + 9, 20, x + 14, 23, 0)
    end
    rectfill(x, 39, 50, 30, 0)
    print(wd.name, x + flr((50 - textw(wd.name)) / 2), 42, wd.hype[flr(NOW * 6) % 6 + 1])
    local lim = short(wd.minb) .. "-" .. short(wd.maxb)
    lim = "BET " .. lim
    if wd.maxb > 100000000 then lim = short(wd.minb) .. "+ NO MAX" end
    print(lim, x + 3, 50, 6)
    local s, c = "TICKET " .. short(wd.cost), 8
    if w == world then s, c = "YOU ARE HERE", 11
    elseif w <= unlocked then s, c = "FLY THERE", 12
    elseif chips - wd.cost >= wd.minb and w == unlocked + 1 then c = 11 end
    print(s, x + flr((50 - textw(s)) / 2), 60, c)
    if hot then rect(x, 13, 50, 56, hype(10)) elseif w == world then rect(x, 13, 50, 56, 11) else rect(x, 13, 50, 56, 5) end
  end
  button(2, 73, 40, 11, 2, "BACK", 7, false)
  if over(2, 73, 40, 11) then rect(2, 73, 40, 11, 7) end
  local msg, mc = "CHIPS " .. shown, 10
  if NOW - shop_msg_t < 1.6 then msg, mc = shop_msg, shop_msg_c end
  print(msg, 46 + flr((112 - textw(msg)) / 2), 76, mc)
end

function draw_travel()
  local t = NOW - t_state
  local wd = WORLDS[dest]
  cls(12)                                    -- the sky, then clouds rushing past
  for k = 0, 6 do
    local x = (k * 37 - flr(NOW * 140)) % 220 - 30
    rectfill(x, 14 + k * 9, 30 + (k % 3) * 10, 4, 7)
  end
  local px = flr(lerp(-30, 190, min(1, t / 2.2)))
  local py = 40 + flr(sin(NOW * 5) * 2)
  rectfill(px - 14, py, 28, 5, 7)            -- the plane
  rectfill(px + 14, py + 1, 3, 3, 7)
  line(px - 2, py, px - 9, py - 8, 6)
  line(px - 1, py, px - 8, py - 8, 6)
  line(px - 2, py + 5, px - 8, py + 12, 6)
  rectfill(px - 15, py - 4, 3, 5, 8)
  for k = 0, 3 do pset(px - 8 + k * 5, py + 2, 12) end
  if t > 0.9 then
    bigc("WELCOME TO", 22, 7, 2)
    wavec(wd.name, 46, 4)
  else
    bigc("FLYING TO " .. wd.name, 22, 7, 1)
  end
end

-- cutscene: the camera dives in and counts 3, 2, 1, GO!!
function start_count()
  chips = chips - bet
  landed = false
  zt = 1
  lbt = 11
  shake = 3
  flash = 2
  count_n = 0
  burst(PX + 41, 59, 20, {12, 7, 10, 14}, 2.2)
  ring(PX + 41, 59, 7)
  set_state("count")
end

function update_count(t, dt)
  wspeed = lerp(wspeed, -0.07, min(1, dt * 3))   -- the wheel winds up
  local n = flr(t / 0.38) + 1
  if n > count_n and n <= 4 then
    count_n = n
    shake = 2 + n
    local cx, cy, r = wheel_geo()
    ring(cx, cy, HYPE[n])
    ring(cx, cy, 7)
    if n == 4 then
      flash = 2
      burst(cx, cy, 24, HYPE, 2.6)
    end
  end
  if t > 1.6 then
    bspeed = 0.30 + rnd(0.12)
    bdrop = 0
    set_state("spin")
  end
end

function update_spin(f)
  -- the last moments play in slow motion
  if bspeed < 0.08 then
    f = f * 0.55
    lbt = 17
    bdrop = min(bdrop + 0.05 * f, 1)
    shake = max(shake, 0.7)
  end
  ball = ball + bspeed * f
  local fast = UPG[1].fast                       -- FAST SPIN (bought in Vegas) stops it sooner
  bspeed = bspeed * (0.97 - fast * 0.008) ^ f
  wspeed = wspeed * (0.985 - fast * 0.006) ^ f
  local bx, by = ball_pos()
  add_part(bx, by, rnd(1) - 0.5, rnd(1) - 0.5, 10, 0.25, 3, 0)
  if bspeed > 0.15 then add_part(bx, by, rnd(1) - 0.5, rnd(1) - 0.5, 7, 0.2, 3, 0) end
  local u = pocket_at(ball)
  if u ~= under then
    under = u
    num_pop = 1
  end
  if bspeed < 0.012 and bdrop >= 1 then finish_spin() end
end

function finish_spin()
  result = pocket_at(ball)
  nudged, refund, doubled = false, 0, false
  -- LUCKY NUDGE: a near miss can hop into the pocket next door
  if slots[result] ~= pick and upg.nudge > 0 and rnd(1) < 0.04 * upg.nudge then
    local l, r = (result - 2) % N + 1, result % N + 1
    if slots[l] == pick then result, nudged = l, true
    elseif slots[r] == pick then result, nudged = r, true end
  end
  landed = true
  local cx, cy, r = wheel_geo()
  local a = slot_angle(result) + wr
  local px, py = cx + cos(a) * r, cy + sin(a) * r
  if nudged then
    ring(px, py, 11)
    float_text(px - 10, py - 8, "NUDGE!", 11)
  end
  table.insert(history, 1, slots[result])
  if #history > 8 then table.remove(history) end
  next_ring = 0
  bump = 4                    -- the wheel punches out
  lbt = 9
  shown_tier, win_shown = 0, 0
  cracks = {}
  if slots[result] == pick then
    streak = streak + 1
    bonus = streak_bonus(streak)
    win = flr(bet * PAY[pick] * bonus)
    doubled = rnd(1) < 0.04 * upg.double     -- DOUBLE UP (LA)
    if doubled then win = win * 2 end
    chips = chips + win
    best = max(best, chips)
    local net = win - bet
    tier = 1
    if net >= W.minb * 8 then tier = 2 end
    if net >= W.minb * 20 then tier = 3 end
    if pick == "green" or pick == "gold" then tier = 4 end
    flash = 3
    shake = 6
    burst(px, py, 40, HYPE, 3)
    ring(px, py, 7)
    ring(px, py, 10)
  else
    win = 0
    streak = 0
    shake = 5
    flash = 2
    burst(px, py, 14, {5, 6, 2}, 1.2)
    ring(px, py, 5)
    if pick == "red" or pick == "black" then
      refund = flr(bet * 0.1 * upg.net) -- SAFETY NET gives some back (red / black bets)
    end
    chips = chips + refund
    -- the screen cracks, starting at the pocket
    for k = 1, 6 do
      local x, y = px, py
      local ang = k * 1.047 + rnd(0.6)
      for s = 1, 4 do
        ang = ang + rnd(0.9) - 0.45
        local l = 6 + rnd(9)
        local nx, ny = x + cos(ang) * l, y + sin(ang) * l
        cracks[#cracks + 1] = {x = x, y = y, x2 = nx, y2 = ny}
        x, y = nx, ny
      end
    end
  end
  bet = clamp(bet, min(W.minb, chips), min(W.maxb, chips))
  set_state("result")
end

function update_result(t, f)
  local cx, cy, r = wheel_geo()
  local dur = 2.2
  if win > 0 then
    dur = TIER_T[tier]
    -- the win climbs: WIN! -> BIG WIN -> MEGA WIN -> JACKPOT!
    local lvl = 0
    if t > 0.3 then lvl = min(tier, flr((t - 0.3) / 0.9) + 1) end
    if lvl > shown_tier then
      shown_tier = lvl
      flash = 2
      shake = 4 + lvl * 2
      burst(80, 30, 20 + lvl * 4, HYPE, 2 + lvl * 0.4)
      ring(80, 30, 7)
      ring(80, 30, hype(9))
      bump = 3
    end
    win_shown = flr((win - bet) * min(1, max(0, t - 0.3) / (dur - 1.2)))
    if rnd(1) < (0.08 + shown_tier * 0.08) * f then rocket() end
    if rnd(1) < 0.6 * f then chip_rain(CHIPC) end
    if t >= next_ring and t < dur - 1 then
      ring(cx, cy, hype(9))
      next_ring = next_ring + 0.25
    end
  end
  if t > dur or (t > 0.8 and (mouse_pressed("left") or mouse_wheel() ~= 0)) then
    win_shown = win - bet
    zt = 0
    if chips < 5 then
      local c = chips                -- broke: the save starts the next run on 100 chips
      chips = 100
      save_game()
      chips = c
      lbt = 10
      set_state("broke")
    elseif chips < W.minb then       -- too poor for this world: fly back to Vegas
      save_game()
      start_travel(1)
    elseif win > 0 and streak >= 3 then
      save_game()
      lbt = 0
      set_state("fire")
    else
      save_game()
      lbt = 0
      set_state("bet")
    end
  end
end

-- ---------------------------------------------------------------- _update
function _update()
  local now = time()
  NOW = now
  local dt = min(now - last_t, 0.1)
  last_t = now
  local f = dt * 30                -- 1 = one frame at 30 fps
  local t = now - t_state
  z = z + (zt - z) * min(1, dt * 6)
  wr = wr + wspeed * f
  if state ~= "spin" and state ~= "count" then
    wspeed = wspeed + (0.004 - wspeed) * min(1, 0.04 * f)
  end
  if landed then ball = slot_angle(result) + wr end

  if state == "intro" then
    update_intro(t, f)
  elseif state == "bet" then
    if z < 0.3 then update_bet() end
  elseif state == "count" then
    update_count(t, dt)
  elseif state == "spin" then
    update_spin(f)
  elseif state == "result" then
    update_result(t, f)
  elseif state == "fire" then
    for i = 1, 2 do
      add_part(rnd(SCREEN_W), SCREEN_H - 10, rnd(0.6) - 0.3, -1 - rnd(1.5), FLAME[irnd(1, 3)], 0.6, 3, -0.02)
    end
    if t > 1.8 or (t > 0.5 and mouse_pressed("left")) then set_state("bet") end
  elseif state == "shop" then
    update_shop(t)
  elseif state == "map" then
    update_map(t)
  elseif state == "travel" then
    update_travel(t)
  elseif state == "broke" then
    if t > 0.8 and rnd(1) < 0.3 * f then chip_rain({5, 6}) end
    if t > 1.2 and mouse_pressed("left") then
      new_game()
      start_intro()
    end
  end
  update_effects(dt, f)
  update_led(now - t_state)
end

-- ---------------------------------------------------------------- RGB LED
-- the LED on the board (YD-RP2040) follows the game
LEDC = {red = {255, 0, 0}, black = {70, 70, 90}, green = {0, 255, 0}, gold = {255, 170, 0}}

function led(c, k)
  k = clamp(k, 0, 1)
  neopixel(flr(c[1] * k), flr(c[2] * k), flr(c[3] * k))
end

function update_led(t)
  if state == "intro" then
    neopixel(hype(6))                               -- rainbow
  elseif state == "bet" then
    if world > 1 and flr(NOW * 0.7) % 2 == 1 then
      led(W.led, 0.3 + 0.7 * abs(sin(NOW * 3)))     -- the world's colour (neon pink / sunset)
    else
      led(LEDC[pick], 0.3 + 0.7 * abs(sin(NOW * 3))) -- your colour, breathing
    end
  elseif state == "map" then
    led({0, 120, 255}, 0.4 + 0.6 * abs(sin(NOW * 2)))  -- sky blue
  elseif state == "travel" then
    if world == dest then led(W.led, 1) else led({0, 150, 255}, 0.5 + 0.5 * abs(sin(NOW * 8))) end
  elseif state == "count" then
    if count_n >= 4 or count_n == 0 then
      neopixel(hype(20))
    else                                            -- white flash on 3, 2, 1
      led({255, 255, 255}, 1 - (t - (count_n - 1) * 0.38) * 3)
    end
  elseif state == "spin" then
    led(LEDC[slots[under]], 0.45 + num_pop * 0.55)  -- the pocket under the ball
  elseif state == "result" then
    if win > 0 then
      neopixel(hype(8 + shown_tier * 5))            -- strobe, faster for bigger wins
    elseif flr(NOW * 5) % 2 == 0 then
      led({255, 0, 0}, 1 - t / 2)
    else
      neopixel()
    end
  elseif state == "shop" then
    led({255, 150, 0}, 0.3 + 0.7 * abs(sin(NOW * 2)))  -- gold, breathing
  elseif state == "fire" then
    neopixel(255, irnd(30, 140), 0)                  -- flicker like a flame
  elseif state == "broke" then
    led({255, 0, 0}, 0.15 + 0.15 * sin(NOW * 2))
  end
end

-- ---------------------------------------------------------------- text
-- every big text goes through here: shrunk to fit, centred, kept on screen
function fit(s, sc)
  local n = string.len(s)
  while sc > 1 and n * 4 * sc > SCREEN_W - 4 do sc = sc - 1 end
  return sc
end

-- solid big text centred on (SCREEN_W / 2, cy), with a shadow
function bigc(s, cy, c, sc)
  sc = fit(s, sc)
  local x = flr((SCREEN_W - textw(s, sc)) / 2)
  local y = cy - flr(5 * sc / 2)
  print(s, x + 1, y + 1, 0, sc)
  print(s, x, y, c, sc)
end

-- big text, every letter its own rainbow colour, bobbing in a wave
function wavec(s, cy, sc)
  sc = fit(s, sc)
  local n = string.len(s)
  local x0 = flr((SCREEN_W - n * 4 * sc) / 2)
  local y0 = cy - flr(5 * sc / 2)
  for i = 1, n do
    local ch = string.sub(s, i, i)
    local x = x0 + (i - 1) * 4 * sc
    local yy = y0 + flr(sin(NOW * 12 + i * 0.8) * 2)
    print(ch, x + 1, yy + 1, 0, sc)
    print(ch, x, yy, HYPE[(i + flr(NOW * 14)) % 6 + 1], sc)
  end
end

-- big text that glitches: red / blue copies pulled apart (the letters stay whole)
function glitchc(s, cy, c, sc)
  sc = fit(s, sc)
  local x = flr((SCREEN_W - textw(s, sc)) / 2)
  local y = cy - flr(5 * sc / 2)
  local g = 0
  if rnd(1) < 0.35 then g = irnd(1, 2) end
  print(s, x - 1 - g, y, 8, sc)
  print(s, x + 1 + g, y, 12, sc)
  print(s, x, y, c, sc)
  if g > 0 then                      -- glitch streaks above and below, not through it
    rectfill(irnd(0, 100), y - 3, irnd(20, 60), 1, 7)
    rectfill(irnd(0, 100), y + 5 * sc + 2, irnd(20, 60), 1, 8)
  end
end

-- a line of text in the bottom letterbox bar, like film subtitles
function subtitle(s, c)
  if lb >= 7 then print(s, flr((SCREEN_W - textw(s)) / 2), SCREEN_H - flr(lb / 2) - 2, c) end
end

function topline(s, c)
  if lb >= 7 then print(s, flr((SCREEN_W - textw(s)) / 2), flr(lb / 2) - 2, c) end
end

-- ---------------------------------------------------------------- drawing
-- old TV switching off (k 0 -> 1) or on (1 -> 0)
function tv(k)
  cls(0)
  if k < 0.5 then
    local h = flr((1 - k * 2) * 84) + 1
    rectfill(0, 42 - flr(h / 2), SCREEN_W, h, 7)
  elseif k < 0.9 then
    local w = flr((1 - (k - 0.5) / 0.4) * 158) + 2
    rectfill(80 - flr(w / 2), 42, w, 1, 7)
  else
    pset(80, 42, 7)
  end
end

function draw_bg()
  local t = NOW
  local rt = t - t_state
  if state == "result" then
    if win > 0 then
      if flash > 0.5 or (rt < 0.5 and tier >= 3) then cls(hype(12)) else cls(DARK[flr(t * 8) % #DARK + 1]) end
    elseif rt < 0.3 then
      cls(2)
    else
      cls(0)
    end
  elseif state == "intro" or state == "broke" then
    cls(0)
  else
    cls(1)
  end
  if world > 1 and (state == "bet" or state == "spin" or state == "count" or (state == "result" and win == 0 and rt >= 0.3)) then
    draw_scene()                     -- Miami / LA scenery
  elseif state == "bet" then         -- Vegas disco floor
    local k = flr(t * 4)
    for ty = 0, 4 do
      for tx = 0, 7 do
        if (tx + ty + k) % 4 == 0 then
          rectfill(tx * 20 + 1, 10 + ty * 16, 18, 14, DISCO[(tx + ty * 2 + k) % 3 + 1])
        end
      end
    end
  elseif state == "result" and win > 0 and rt > 0.5 then
    for k = 1, 2 + shown_tier do     -- rainbow bars sweeping down
      rectfill(0, (t * 70 + k * 25) % 110 - 12, SCREEN_W, 4, HYPE[(k + flr(t * 6)) % 6 + 1])
    end
  end
  if state == "spin" or state == "count" then   -- hyperspace: stars fly out of the wheel
    local cx, cy, r = wheel_geo()
    local sp = 0.4 + bspeed * 8
    if state == "count" then sp = 0.3 + rt end
    for i = 1, #warp do
      local w = warp[i]
      w.d = w.d + (1 + w.d * 0.06) * sp
      if w.d > 110 then w.d = 4 + rnd(8) end
      local l = 2 + w.d * 0.12 * sp
      line(cx + w.c * w.d, cy + w.s * w.d, cx + w.c * (w.d + l), cy + w.s * (w.d + l), 7)
    end
  elseif world == 1 then             -- (Miami / LA draw their own sky)
    local tw = flr(t * 5)
    for i = 1, #stars do             -- twinkling stars
      if (i + tw) % 3 ~= 0 then pset(stars[i].x, stars[i].y, 6) end
    end
  end
end

function draw_rays(cx, cy, speed, c1, c2)
  local a0 = NOW * speed
  for i = 0, 11 do
    local a = a0 + i * 0.5236
    local c = c1
    if i % 2 == 1 then c = c2 end
    line(cx, cy, cx + cos(a) * 170, cy + sin(a) * 170, c)
  end
end

function draw_wheel()
  local cx, cy, r = wheel_geo()
  local t = NOW
  local party = (state == "result" and win > 0) or state == "intro"
  if state == "spin" then
    draw_rays(cx, cy, 1 + bspeed * 25, 2, 13)
    if bspeed > 0.09 then           -- speed lines
      for i = 1, 5 do
        local y, x = irnd(10, SCREEN_H - 1), irnd(-40, SCREEN_W)
        line(x, y, x + 25 + irnd(0, 30), y, 5)
      end
    end
  elseif state == "count" then
    draw_rays(cx, cy, 1 + (t - t_state) * 4, 2, 13)
  elseif party then
    draw_rays(cx, cy, 2, hype(10), 0)
  elseif z > 0.05 then
    draw_rays(cx, cy, 0.6, 2, 1)
  end
  if state == "spin" or state == "count" or party then
    circ(cx, cy, r + PR + 8, hype(20))     -- rainbow halo
    circ(cx, cy, r + PR + 10 + flr(NOW * 20) % 4, hype(14))
  end
  circfill(cx, cy, r + PR + 5, 4)          -- wooden rim
  circ(cx, cy, r + PR + 5, 15)
  -- chasing lights on the rim
  local lit = flr(t * 8)
  if state == "spin" or state == "count" then lit = flr(t * 30) end
  local rr = r + PR + 3
  local cw, sw = cos(wr * 0.5), sin(wr * 0.5)
  local tk = flr(t * 12)
  for i = 0, 11 do
    local c = 2
    if party then
      c = HYPE[(i + tk) % 6 + 1]
    elseif (i - lit) % 4 == 0 then
      c = 10
    end
    local ca, sa = LCA[i], LSA[i]
    rectfill(cx + (ca * cw - sa * sw) * rr - 1, cy + (sa * cw + ca * sw) * rr - 1, 2, 2, c)
  end
  -- pockets (turned by wr: rotate each pocket's fixed direction)
  cw, sw = cos(wr), sin(wr)
  for i = 1, N do
    local ca, sa = SCA[i], SSA[i]
    circfill(cx + (ca * cw - sa * sw) * r, cy + (sa * cw + ca * sw) * r, PR, SCOL[i])
  end
  -- felt and the spinning hub
  circfill(cx, cy, r - PR - 3, 3)
  line(cx - cos(wr) * 7, cy - sin(wr) * 7, cx + cos(wr) * 7, cy + sin(wr) * 7, 15)
  line(cx + sin(wr) * 7, cy - cos(wr) * 7, cx - sin(wr) * 7, cy + cos(wr) * 7, 15)
  circfill(cx, cy, 3, 9)
  -- the winning pocket blinks
  if landed and state ~= "bet" and flr(t * 8) % 2 == 0 then
    local a = slot_angle(result) + wr
    circ(cx + cos(a) * r, cy + sin(a) * r, PR + 2, 7)
  end
  if landed or state == "spin" then
    local bx, by = ball_pos()
    circfill(bx, by, 2, 7)
  end
end

function button(x, y, w, h, fill, label, label_col, chosen)
  rectfill(x, y, w, h, fill)
  if chosen then
    rect(x - 1, y - 1, w + 2, h + 2, hype(10))
  elseif over(x, y, w, h) and state == "bet" then
    rect(x, y, w, h, 7)
  else
    rect(x, y, w, h, 5)
  end
  print(label, x + flr((w - textw(label)) / 2), y + 2, label_col)
end

function draw_panel()
  local ox = flr(ease(z) * 95)          -- slides out to the right when zoomed
  if ox >= 90 then return end
  local x0 = PX + ox
  rectfill(x0 + 1, 13, 80, 16, 0)
  rect(x0, 12, 82, 18, 5)
  print("BET", x0 + 3, 15, 6)
  local bc = 7
  if bet_pop > 0 then bc = 10 end
  print(short(bet), x0 + 17, 16, bc, 2) -- big number
  print("on", x0 + 56, 14, 6)
  print(string.upper(pick), x0 + 56, 21, TXT[pick])
  for _, b in ipairs(BUTTONS) do
    local name, x = b[1], b[2] + ox
    local tc = 7
    if name == "green" then tc = 0 end
    local label = string.upper(name)
    if #BUTTONS > 3 then label = SHORT[name] end
    button(x, 34, BW, 15, COL[name], label, tc, pick == name)
    local p = "x" .. PAY[name]
    print(p, x + flr((BW - textw(p)) / 2), 42, tc)
  end
  -- SPIN button pulses to get clicked
  local hot = over(x0, 53, 82, 13) and state == "bet"
  local sc = 12
  if hot then sc = 14 elseif flr(NOW * 3) % 2 == 0 then sc = 13 end
  rectfill(x0, 53, 82, 13, sc)
  rect(x0, 53, 82, 13, hype(8))
  local sh = flr(NOW * 70) % 150      -- a shine sweeps across the button
  if sh > 4 and sh < 78 then
    line(x0 + sh + 2, 54, x0 + sh - 3, 64, 7)
    line(x0 + sh + 5, 54, x0 + sh, 64, 7)
  end
  print("SPIN", x0 + 26, 56, 0, 2)
  print("SPIN", x0 + 25, 55, 7, 2)
  -- last results
  if #history == 0 then
    print("MID CLICK = ALL IN", x0 + 5, 70, 6)
  end
  for i, h in ipairs(history) do
    local hx = x0 + 4 + (i - 1) * 10
    circfill(hx, 73, 3, COL[h])
    if h == "black" then circ(hx, 73, 3, 5) end
  end
  if streak >= 1 then                  -- what the next win pays on top
    print("STREAK " .. streak .. ": WIN x" .. xtext(streak_bonus(streak + 1)), x0 + 3, 79, hype(10))
  end
end

function draw_parts()
  for i = 1, #parts do
    local p = parts[i]
    local k = p.k
    if k == 0 then                 -- confetti flutters (flat / tall)
      if p.life > 0.4 then
        local w = (i + FR) % 2
        rectfill(p.x, p.y, 1 + w, 2 - w, p.c)
      else
        pset(p.x, p.y, p.c)
      end
    elseif k == 1 then
      line(p.x, p.y, p.x - p.dx * 2, p.y - p.dy * 2, 10)
    elseif k == 2 then
      circfill(p.x, p.y, 2, p.c)
    else
      pset(p.x, p.y, p.c)
    end
  end
  for i = 1, #rings do
    local r = rings[i]
    circ(r.x, r.y, r.r, r.c)
  end
end

function draw_cracks()
  local n = min(#cracks, flr((NOW - t_state) * 90))
  local c = 7
  if NOW - t_state > 0.6 then c = 6 end
  for i = 1, n do
    local k = cracks[i]
    line(k.x, k.y, k.x2, k.y2, c)
  end
end

-- red pulse around the edges, like a heartbeat
function draw_heartbeat()
  local ph = (NOW * 2.2) % 1
  local beat = max(0, 1 - ph * 5) + max(0, 1 - abs(ph - 0.28) * 7) * 0.7
  local top = flr(lb)
  for i = 0, flr(beat * 4) do
    rect(i, top + i, SCREEN_W - i * 2, SCREEN_H - top * 2 - i * 2, 8)
  end
end

function draw_fire()
  cls(0)
  for i = 0, 19 do
    local x = i * 8
    local h = 28 + flr(sin(NOW * 9 + i * 1.3) * 7 + sin(NOW * 5.3 + i * 0.7) * 5)
    rectfill(x, SCREEN_H - h, 8, h, 8)
    rectfill(x + 1, SCREEN_H - flr(h * 0.65), 6, flr(h * 0.65), 9)
    rectfill(x + 2, SCREEN_H - flr(h * 0.35), 4, flr(h * 0.35), 10)
  end
end

function draw_overlay()
  local t = NOW - t_state
  if state == "intro" then
    for i = 1, intro_n do
      local x = 8 + (i - 1) * 18
      local y = 22 + flr(sin(NOW * 8 + i) * 2)
      local ch = string.sub("ROULETTE", i, i)
      print(ch, x + 2, y + 2, 0, 3)
      print(ch, x, y, HYPE[(i + flr(NOW * 10)) % 6 + 1], 3)
    end
  elseif state == "count" then
    if count_n >= 1 then
      local k = t - (count_n - 1) * 0.38      -- time since this one appeared
      if count_n < 4 then
        local sc = 7
        if k < 0.08 then sc = 9 end
        bigc(COUNT[count_n], 44, HYPE[count_n], sc)
      else
        wavec("GO!!", 44, 5)
      end
    end
  elseif state == "spin" then
    -- the pocket under the ball, big, ticking past
    local u = under
    print(nums[u], 6, 20 - flr(num_pop * 3) + 1, 0, 3)
    print(nums[u], 5, 20 - flr(num_pop * 3), TXT[slots[u]], 3)
    if bspeed < 0.08 then draw_heartbeat() end
    if num_pop > 0.6 then rect(0, flr(lb), SCREEN_W, SCREEN_H - flr(lb) * 2, 7) end  -- tick flash
  elseif state == "result" then
    if win > 0 then
      if shown_tier > 0 then
        local k = t - 0.3 - (shown_tier - 1) * 0.9
        local sc = 4
        if k < 0.1 then sc = 5 end
        wavec(TIERS[shown_tier], 30, sc)
        bigc("+" .. win_shown, 54, 10, 3)
        if bonus > 1 and t > 0.7 then
          local s = "STREAK BONUS x" .. xtext(bonus) .. "!"
          print(s, flr((SCREEN_W - textw(s)) / 2) + irnd(-1, 1), 65, hype(16))
        end
        if t > 1 then                      -- the multiplier on both sides
          local m = "x" .. PAY[pick]
          print(m, 4 + irnd(-1, 1), 47, hype(18), 3)
          print(m, SCREEN_W - textw(m, 3) - 4 + irnd(-1, 1), 47, hype(18), 3)
        end
      end
    elseif t > 0.25 then
      glitchc("LOST", 30, 6, 5)
      bigc("-" .. bet, 54 + min(flr((t - 0.25) * 8), 6), 8, 3)
      if refund > 0 and t > 0.6 then
        local s = "SAFETY NET +" .. refund
        print(s, flr((SCREEN_W - textw(s)) / 2), 67, 11)
      end
    end
  elseif state == "fire" then
    wavec("ON FIRE!", 24, 4)
    bigc("STREAK x" .. streak, 46, 10, 2)
    bigc("NEXT WIN PAYS x" .. xtext(streak_bonus(streak + 1)), 62, 7, 1)
  elseif state == "broke" then
    glitchc("GAME", 22, 8, 5)
    glitchc("OVER", 50, 8, 5)
  end
end

function draw_subtitles()
  local t = NOW - t_state
  if state == "intro" then
    if t > 2 and flr(NOW * 3) % 2 == 0 then subtitle("CLICK TO PLAY", 7) end
    topline(W.name .. " - PLAY CHIPS ONLY", 5)
  elseif state == "count" then
    topline(bet .. " ON " .. string.upper(pick), TXT[pick])
    subtitle("PLACE YOUR PRAYERS...", 6)
  elseif state == "spin" then
    topline(bet .. " ON " .. string.upper(pick), TXT[pick])
    if bspeed < 0.08 then
      subtitle("COME ON... COME ON...", 8)
    elseif flr(NOW * 6) % 2 == 0 then
      subtitle("NO MORE BETS", 7)
    end
  elseif state == "result" then
    local name = string.upper(slots[result]) .. " " .. nums[result]
    topline(name, TXT[slots[result]])
    if nudged and t < 1.6 then
      subtitle("LUCKY NUDGE!!", hype(12))
    elseif doubled and t < 1.8 then
      subtitle("DOUBLE UP!! x2", hype(12))
    elseif win > 0 then subtitle("CHIPS " .. shown, 10) else subtitle("CHIPS " .. shown, 6) end
  elseif state == "broke" then
    subtitle("BEST " .. best .. " - CLICK TO PLAY AGAIN", 7)
  end
end

function draw_topbar()
  rectfill(0, 0, SCREEN_W, 9, 0)
  local cc = 10
  if shown ~= chips then cc = hype(14) end
  local cs = tostring(shown)
  if shown >= 1000000 then cs = short(shown) end
  print("CHIPS " .. cs, 2, 2, cc)
  if streak >= 3 then
    print("FIRE x" .. streak, 58, 2, hype(16))
  end
  -- MAP button (worlds)
  local mf = 12
  if over(MAP_X, SHOP_Y, 28, 10) then mf = 7 elseif world > 1 then mf = W.hype[1] end
  rectfill(MAP_X, SHOP_Y, 28, 9, mf)
  print("MAP", MAP_X + 8, 2, 0)
  -- SHOP button
  local fill = 9
  if over(SHOP_X, SHOP_Y, 36, 10) then fill = 10 elseif flr(NOW * 2) % 2 == 0 then fill = 4 end
  rectfill(SHOP_X, SHOP_Y, 36, 9, fill)
  print("SHOP", SHOP_X + 10, 2, 0)
end

-- a big arrow with a black outline, easy to see on any colour
function draw_cursor()
  draw_mouse(hype(8))                 -- the arrow pointer (machine code on the Pico)
end

function _draw()
  NOW = time()
  FR = flr(NOW * 12)
  local t = NOW - t_state
  if state == "intro" and t < 0.45 then
    tv(1 - t / 0.45)                   -- the screen switches on
    return
  end
  if state == "broke" and t < 0.55 then
    tv(t / 0.55)                       -- the screen switches off
    return
  end
  if state == "fire" then draw_fire()
  elseif state == "shop" then draw_shop()
  elseif state == "map" then draw_map()
  elseif state == "travel" then draw_travel()
  else draw_bg() end
  local sx, sy = 0, 0
  if shake > 0 then sx, sy = rnd(shake * 2) - shake, rnd(shake * 2) - shake end
  camera(sx, sy)
  if state ~= "fire" and state ~= "broke" and state ~= "shop" and state ~= "map" and state ~= "travel" then
    draw_wheel()
    draw_panel()
  end
  if state == "result" and win == 0 then draw_cracks() end
  draw_parts()
  for i = 1, #floats do
    local fl = floats[i]
    print(fl.text, fl.x, fl.y - flr(fl.t * 14), fl.c)
  end
  camera(0, 0)
  if state == "bet" then draw_topbar() end
  draw_overlay()
  local h = flr(lb)                    -- letterbox bars
  if h >= 1 then
    rectfill(0, 0, SCREEN_W, h, 0)
    rectfill(0, SCREEN_H - h, SCREEN_W, h, 0)
  end
  draw_subtitles()
  if flash > 1.2 then
    rectfill(0, 0, SCREEN_W, SCREEN_H, 7)
  elseif flash > 0.3 then
    rect(0, 0, SCREEN_W, SCREEN_H, 7)
    rect(1, 1, SCREEN_W - 2, SCREEN_H - 2, 7)
  end
  if state == "bet" or state == "broke" or state == "intro" or state == "shop" or state == "map" then
    draw_cursor()
  end
end
`,
    },
    {
      name: 'player_object',
      title: 'A game object (class with methods)',
      code: `-- GameMaker-style "object": its own data plus update/draw.
Ball = {}
Ball.__index = Ball

function Ball.new(x, y)
  local b = setmetatable({}, Ball)
  b.x, b.y = x, y
  b.dx, b.dy = 1.5, 1
  return b
end

function Ball:update()
  self.x = self.x + self.dx
  self.y = self.y + self.dy
  if self.x < 3 or self.x > SCREEN_W - 3 then self.dx = -self.dx end
  if self.y < 3 or self.y > SCREEN_H - 3 then self.dy = -self.dy end
end

function Ball:draw()
  circfill(self.x, self.y, 3, 9)
end

function _init()
  balls = {}
  for i = 1, 5 do
    table.insert(balls, Ball.new(irnd(10, SCREEN_W - 10), irnd(10, SCREEN_H - 10)))
  end
end

function _update()
  for _, b in ipairs(balls) do b:update() end
end

function _draw()
  cls(1)
  for _, b in ipairs(balls) do b:draw() end
end
`,
    },
  ];
  global.PFExamples = EXAMPLES;
})(typeof window !== 'undefined' ? window : globalThis);
