// PiLua lessons: step-by-step tutorials that check your game as you go.
// Each step: text (HTML), hint, answer (the whole lesson script after this step) and check(t), where t has
//   t.code        all your Lua (comments taken out)
//   t.has(re)     true when the code matches the regular expression
//   t.run(n, keys) runs the game for n frames without showing it (keys: number, or function(frame) -> number;
//                 bits: 1 left, 2 right, 4 up, 8 down, 16 A) and gives { error, frames: [[[name, args], ...], ...] }
//   t.calls(r, name) every call of `name` in the run r: [[frame, args], ...]
//   t.project     the whole project (sprites, maps ...)
// check gives true when the step is done, or a string saying what is still missing.
(function (global) {
  'use strict';
  const firstGame = {
    id: 'first', title: 'Your first game: a ball you move',
    intro: 'Draw on the screen, use variables, and move something with the buttons. About 10 minutes.',
    steps: [
      {
        text: 'Every frame PiLua calls your function <code>_draw()</code>. Make it clear the screen with colour 1 (dark blue):',
        code: 'function _draw()\n  cls(1)\nend',
        hint: 'Type it exactly like that in the lesson script. <code>cls</code> means "clear screen".',
        answer: 'function _draw()\n  cls(1)\nend\n',
        check: (t) => { const r = t.run(2); return r.error || (t.calls(r, 'cls').length ? true : 'I don\'t see cls() being called in _draw yet.'); },
      },
      {
        text: 'Now draw a ball after <code>cls(1)</code>: a filled circle at x = 60, y = 60, radius 6, colour 8 (red).',
        code: 'circfill(60, 60, 6, 8)',
        hint: 'Put the line inside <code>_draw</code>, below <code>cls(1)</code>, so the circle is drawn on top.',
        answer: 'function _draw()\n  cls(1)\n  circfill(60, 60, 6, 8)\nend\n',
        check: (t) => { const r = t.run(2); return r.error || (t.calls(r, 'circfill').length ? true : 'No circfill(...) yet.'); },
      },
      {
        text: 'A <b>variable</b> remembers a number. At the very top of the script write <code>x = 60</code>, then draw the ball at <code>x</code> instead of 60:',
        code: 'x = 60\n...\n  circfill(x, 60, 6, 8)',
        hint: 'Only the first 60 (the x position) becomes <code>x</code>.',
        answer: 'x = 60\n\nfunction _draw()\n  cls(1)\n  circfill(x, 60, 6, 8)\nend\n',
        check: (t) => t.has(/^\s*x\s*=\s*[\d.]+/m) ? (t.has(/circfill\s*\(\s*x\s*,/) ? true : 'Draw the circle at x: circfill(x, 60, 6, 8)') : 'Start the script with x = 60',
      },
      {
        text: 'Every frame PiLua also calls <code>_update()</code>: the place to move things. Make the left and right buttons change <code>x</code>:',
        code: 'function _update()\n  if btn(0) then x = x - 2 end\n  if btn(1) then x = x + 2 end\nend',
        hint: '<code>btn(0)</code> is true while left is held (the left arrow key in the preview), <code>btn(1)</code> is right.',
        answer: 'x = 60\n\nfunction _update()\n  if btn(0) then x = x - 2 end\n  if btn(1) then x = x + 2 end\nend\n\nfunction _draw()\n  cls(1)\n  circfill(x, 60, 6, 8)\nend\n',
        check: (t) => {
          const r = t.run(12, 2); if (r.error) return r.error;
          const c = t.calls(r, 'circfill'); if (c.length < 2) return 'The ball is not drawn every frame.';
          return c[c.length - 1][1][0] > c[0][1][0] ? true : 'Holding right should make x bigger: is there an _update with btn(1)?';
        },
      },
      {
        text: 'Last one: write something on the screen with <code>print</code> (text, x, y, colour). Then press <b>Run</b> (F5) and play with the arrow keys!',
        code: 'print("move me!", 2, 2, 7)',
        hint: 'Put it in <code>_draw</code> after <code>cls</code>.',
        answer: 'x = 60\n\nfunction _update()\n  if btn(0) then x = x - 2 end\n  if btn(1) then x = x + 2 end\nend\n\nfunction _draw()\n  cls(1)\n  circfill(x, 60, 6, 8)\n  print("move me!", 2, 2, 7)\nend\n',
        check: (t) => { const r = t.run(2); return r.error || (t.calls(r, 'print_').length || t.calls(r, 'print').length ? true : 'No print(...) yet.'); },
      },
    ],
  };

  const pong = {
    id: 'pong', title: 'Make Pong',
    intro: 'A paddle, a bouncing ball, a score and a sound. About 20 minutes.',
    steps: [
      {
        text: 'Start with the paddle: a variable <code>py</code> for its height on the screen, and a white rectangle 3 wide, 20 tall near the left edge.',
        code: 'py = 50\n\nfunction _draw()\n  cls(0)\n  rectfill(4, py, 3, 20, 7)\nend',
        hint: '<code>rectfill(x, y, width, height, colour)</code>.',
        answer: 'py = 50\n\nfunction _draw()\n  cls(0)\n  rectfill(4, py, 3, 20, 7)\nend\n',
        check: (t) => { const r = t.run(2); return r.error || (t.calls(r, 'rectfill').length ? true : 'No rectfill(...) in _draw yet.'); },
      },
      {
        text: 'Move the paddle with up (<code>btn(2)</code>) and down (<code>btn(3)</code>):',
        code: 'function _update()\n  if btn(2) then py = py - 3 end\n  if btn(3) then py = py + 3 end\nend',
        hint: 'In the screen, y gets bigger going <b>down</b>.',
        answer: 'py = 50\n\nfunction _update()\n  if btn(2) then py = py - 3 end\n  if btn(3) then py = py + 3 end\nend\n\nfunction _draw()\n  cls(0)\n  rectfill(4, py, 3, 20, 7)\nend\n',
        check: (t) => {
          const r = t.run(8, 8); if (r.error) return r.error;
          const c = t.calls(r, 'rectfill'); return c.length > 1 && c[c.length - 1][1][1] > c[0][1][1] ? true : 'Holding down should move the paddle down.';
        },
      },
      {
        text: 'Keep it on the screen: after moving, stop <code>py</code> going below 0 or past the bottom. <code>SCREEN_H</code> is the screen\'s height.',
        code: '  if py < 0 then py = 0 end\n  if py > SCREEN_H - 20 then py = SCREEN_H - 20 end',
        hint: 'These two lines go at the end of <code>_update</code>.',
        answer: 'py = 50\n\nfunction _update()\n  if btn(2) then py = py - 3 end\n  if btn(3) then py = py + 3 end\n  if py < 0 then py = 0 end\n  if py > SCREEN_H - 20 then py = SCREEN_H - 20 end\nend\n\nfunction _draw()\n  cls(0)\n  rectfill(4, py, 3, 20, 7)\nend\n',
        check: (t) => {
          let r = t.run(80, 4); if (r.error) return r.error;
          let c = t.calls(r, 'rectfill'); if (!c.length || c[c.length - 1][1][1] < 0) return 'Holding up, the paddle goes off the top.';
          r = t.run(120, 8); c = t.calls(r, 'rectfill');
          return c.length && c[c.length - 1][1][1] + 20 <= t.H + 0.01 ? true : 'Holding down, the paddle goes off the bottom.';
        },
      },
      {
        text: 'Now a ball: its position <code>bx, by</code> and its speed <code>dx, dy</code>. Move it in <code>_update</code> and draw it in <code>_draw</code>:',
        code: 'bx, by, dx, dy = 60, 40, 2, 1.5\n...\n  bx = bx + dx\n  by = by + dy\n...\n  circfill(bx, by, 2, 10)',
        hint: 'The first line goes at the top with <code>py = 50</code>; the two <code>+</code> lines in _update; circfill in _draw.',
        answer: 'py = 50\nbx, by, dx, dy = 60, 40, 2, 1.5\n\nfunction _update()\n  if btn(2) then py = py - 3 end\n  if btn(3) then py = py + 3 end\n  if py < 0 then py = 0 end\n  if py > SCREEN_H - 20 then py = SCREEN_H - 20 end\n  bx = bx + dx\n  by = by + dy\nend\n\nfunction _draw()\n  cls(0)\n  rectfill(4, py, 3, 20, 7)\n  circfill(bx, by, 2, 10)\nend\n',
        check: (t) => {
          const r = t.run(6); if (r.error) return r.error;
          const c = t.calls(r, 'circfill'); return c.length > 1 && c[c.length - 1][1][0] !== c[0][1][0] ? true : 'The ball should be drawn with circfill and move every frame.';
        },
      },
      {
        text: 'Make it bounce: when it reaches the top or bottom, turn <code>dy</code> round; at the right wall, turn <code>dx</code> round.',
        code: '  if by < 2 or by > SCREEN_H - 2 then dy = -dy end\n  if bx > SCREEN_W - 2 then dx = -dx end',
        hint: '<code>dy = -dy</code> flips the direction. Put these at the end of _update.',
        answer: 'py = 50\nbx, by, dx, dy = 60, 40, 2, 1.5\n\nfunction _update()\n  if btn(2) then py = py - 3 end\n  if btn(3) then py = py + 3 end\n  if py < 0 then py = 0 end\n  if py > SCREEN_H - 20 then py = SCREEN_H - 20 end\n  bx = bx + dx\n  by = by + dy\n  if by < 2 or by > SCREEN_H - 2 then dy = -dy end\n  if bx > SCREEN_W - 2 then dx = -dx end\nend\n\nfunction _draw()\n  cls(0)\n  rectfill(4, py, 3, 20, 7)\n  circfill(bx, by, 2, 10)\nend\n',
        check: (t) => {
          const r = t.run(300); if (r.error) return r.error;
          const c = t.calls(r, 'circfill').slice(0, 60);
          if (!c.length) return 'No ball drawn.';
          if (c.some(([, a]) => a[1] < -4 || a[1] > t.H + 4)) return 'The ball flies off the top or bottom: check the dy line.';
          return t.calls(r, 'circfill').some(([, a]) => a[0] > t.W + 4) ? 'The ball flies off the right side: check the dx line.' : true;
        },
      },
      {
        text: 'The game part: when the ball reaches the paddle, bounce it back, add 1 to <code>score</code> and beep. If it gets past, start again. Show the score with <code>print</code>.',
        code: 'score = 0   -- at the top\n...\n  if bx < 9 and dx < 0 and by > py and by < py + 20 then\n    dx = -dx\n    score = score + 1\n    beep("C5", 50)\n  end\n  if bx < 0 then bx, by, score = 60, 40, 0 end\n...\n  print(score, SCREEN_W / 2, 2, 7)',
        hint: '<code>and</code> means both things must be true. The print line goes in _draw.',
        answer: 'py = 50\nbx, by, dx, dy = 60, 40, 2, 1.5\nscore = 0\n\nfunction _update()\n  if btn(2) then py = py - 3 end\n  if btn(3) then py = py + 3 end\n  if py < 0 then py = 0 end\n  if py > SCREEN_H - 20 then py = SCREEN_H - 20 end\n  bx = bx + dx\n  by = by + dy\n  if by < 2 or by > SCREEN_H - 2 then dy = -dy end\n  if bx > SCREEN_W - 2 then dx = -dx end\n  if bx < 9 and dx < 0 and by > py and by < py + 20 then\n    dx = -dx\n    score = score + 1\n    beep("C5", 50)\n  end\n  if bx < 0 then bx, by, score = 60, 40, 0 end\nend\n\nfunction _draw()\n  cls(0)\n  rectfill(4, py, 3, 20, 7)\n  circfill(bx, by, 2, 10)\n  print(score, SCREEN_W / 2, 2, 7)\nend\n',
        check: (t) => {
          if (!t.has(/score\s*=\s*score\s*\+/)) return 'Add 1 to score when the paddle hits the ball: score = score + 1';
          if (!t.has(/\b(beep|sfx|tune)\s*\(/)) return 'Make a sound when it hits: beep("C5", 50)';
          if (!t.has(/bx\s*<\s*0/)) return 'Start again when the ball gets past: if bx < 0 then ...';
          const r = t.run(3); if (r.error) return r.error;
          return t.calls(r, 'print_').length || t.calls(r, 'print').length ? true : 'Show the score with print(score, ...) in _draw.';
        },
      },
    ],
    done: 'You made Pong! Ideas: make the ball faster each hit (<code>dx = -dx * 1.1</code>), add <code>shake(2)</code> when it hits, or a second paddle for a friend with <code>btn(6)</code> / <code>btn(7)</code>.',
  };

  const platformer = {
    id: 'platform', title: 'Make a platformer',
    intro: 'A player sprite, a level you paint, gravity, jumping and a camera. About 25 minutes.',
    steps: [
      {
        text: 'Draw your hero: in the sidebar, <b>Sprites → +</b>, name it <code>player</code> and draw it (8 × 8). Then make a tile for the ground: another sprite called <code>ground</code>.',
        hint: 'The name box is at the top of the sprite editor. Use any colours except the transparent one (colour 0 unless you changed it).',
        check: (t) => {
          const filled = (n) => { const s = t.project.sprites.find(x => x.name === n); return s && s.frames[0].some(c => c !== t.project.transparent); };
          return filled('player') ? (filled('ground') ? true : 'Now a sprite called ground (with something drawn on it).') : 'Make a sprite called player and draw on it.';
        },
      },
      {
        text: 'Paint a level: <b>Maps → +</b>, name it <code>level1</code>. Pick <b>ground</b> on the right, tick <b>ground is solid</b>, and paint a floor and some platforms (the <b>Rect</b> tool is quick).',
        hint: 'Solid tiles stop the player. The blue box on the map shows the first screenful.',
        check: (t) => {
          const m = t.project.maps.find(x => x.name === 'level1');
          if (!m) return 'Make a map called level1.';
          if (m.cells.filter(Boolean).length < 5) return 'Paint some ground on level1.';
          return (t.project.solid || []).includes('ground') ? true : 'Tick "ground is solid" under the tiles.';
        },
      },
      {
        text: 'Now the code: gravity pulls the player down (<code>vy</code> grows every frame), and <code>move_and_collide</code> stops it on solid tiles.',
        code: 'x, y, vy = 16, 8, 0\n\nfunction _update()\n  vy = vy + 0.25\n  local hitx, hity\n  x, y, hitx, hity = move_and_collide("level1", x, y, 0, vy, 8, 8)\n  if hity then vy = 0 end\nend\n\nfunction _draw()\n  cls(12)\n  map("level1", 0, 0)\n  spr("player", x, y)\nend',
        hint: 'move_and_collide gives back the new x, y and whether it bumped into something sideways (hitx) or up/down (hity).',
        answer: 'x, y, vy = 16, 8, 0\n\nfunction _update()\n  vy = vy + 0.25\n  local hitx, hity\n  x, y, hitx, hity = move_and_collide("level1", x, y, 0, vy, 8, 8)\n  if hity then vy = 0 end\nend\n\nfunction _draw()\n  cls(12)\n  map("level1", 0, 0)\n  spr("player", x, y)\nend\n',
        check: (t) => {
          const r = t.run(90); if (r.error) return r.error;
          const c = t.calls(r, 'spr'); if (c.length < 2) return 'Draw the player with spr("player", x, y) in _draw.';
          if (c[c.length - 1][1][2] === c[0][1][2]) return 'The player should fall: vy = vy + 0.25 and move_and_collide with vy.';
          const ys = c.slice(-10).map(([, a]) => a[2]);
          return Math.max(...ys) - Math.min(...ys) < 0.5 ? true : 'The player falls but never lands: is there ground under x = 16, and is it solid?';
        },
      },
      {
        text: 'Walk and jump: left / right give a speed <code>dx</code>; when standing on the ground (<code>hity</code> while falling) and A is pressed, jump.',
        code: '  local dx = 0\n  if btn(0) then dx = -1.5 end\n  if btn(1) then dx = 1.5 end\n  vy = vy + 0.25\n  local hitx, hity\n  x, y, hitx, hity = move_and_collide("level1", x, y, dx, vy, 8, 8)\n  if hity then\n    if vy > 0 and btn(4) then vy = -4.5 else vy = 0 end\n  end',
        hint: 'A is the Z key in the preview.',
        answer: 'x, y, vy = 16, 8, 0\n\nfunction _update()\n  local dx = 0\n  if btn(0) then dx = -1.5 end\n  if btn(1) then dx = 1.5 end\n  vy = vy + 0.25\n  local hitx, hity\n  x, y, hitx, hity = move_and_collide("level1", x, y, dx, vy, 8, 8)\n  if hity then\n    if vy > 0 and btn(4) then vy = -4.5 else vy = 0 end\n  end\nend\n\nfunction _draw()\n  cls(12)\n  map("level1", 0, 0)\n  spr("player", x, y)\nend\n',
        check: (t) => {
          let r = t.run(80, (f) => f > 60 ? 2 : 0); if (r.error) return r.error;
          let c = t.calls(r, 'spr'); if (c.length < 2 || c[c.length - 1][1][1] <= c[58][1][1]) return 'Holding right should walk right (dx with btn(1)).';
          r = t.run(80, (f) => f > 60 ? 16 : 0); c = t.calls(r, 'spr');
          const y0 = c[58] && c[58][1][2];
          return c.slice(60).some(([, a]) => a[2] < y0 - 2) ? true : 'Pressing A on the ground should jump (vy = -4.5).';
        },
      },
      {
        text: 'A camera that follows the player through a big level: call <code>follow</code> at the start of <code>_draw</code>. Then make the map wider (Size in the map editor) and paint more!',
        code: '  follow(x, y, 0.15, "level1")',
        hint: 'Put it before <code>cls</code>. The 0.15 is how smooth it is; "level1" stops it at the map\'s edges.',
        answer: 'x, y, vy = 16, 8, 0\n\nfunction _update()\n  local dx = 0\n  if btn(0) then dx = -1.5 end\n  if btn(1) then dx = 1.5 end\n  vy = vy + 0.25\n  local hitx, hity\n  x, y, hitx, hity = move_and_collide("level1", x, y, dx, vy, 8, 8)\n  if hity then\n    if vy > 0 and btn(4) then vy = -4.5 else vy = 0 end\n  end\nend\n\nfunction _draw()\n  follow(x, y, 0.15, "level1")\n  cls(12)\n  map("level1", 0, 0)\n  spr("player", x, y)\nend\n',
        check: (t) => { const r = t.run(3); return r.error || (t.calls(r, 'follow').length ? true : 'Call follow(x, y, 0.15, "level1") in _draw.'); },
      },
    ],
    done: 'You made a platformer! Next: coins with <code>tile_at</code> and <code>set_tile</code>, a <b>Front</b> map layer for grass in front of the player, <code>sfx</code> for the jump, or <code>transition("wipe", 0.6, "level2")</code> to a second level.',
  };

  global.PFLessons = [firstGame, pong, platformer];
})(typeof window !== 'undefined' ? window : globalThis);
