// Little 8x8 pixel icons, drawn by hand. Use <i class="ico" data-i="name"></i> or PFIcon('name').
(function (global) {
  const C = { k: '#0d0e11', w: '#ffffff', b: '#2563eb', l: '#9cc7ff', g: '#19b04b', y: '#f5c242', r: '#e2473b', o: '#f0913a', n: '#8a5a2b', s: '#9aa3b2', d: '#c9ced8' };
  const I = {
    logo: ['..k..k..', '.kkkkkk.', 'kkggggkk', '.kgwwgk.', 'kkgwwgkk', '.kggggk.', 'kkkkkkkk', '..k..k..'],
    folder: ['........', 'kkk.....', 'kyykkkkk', 'kyyyyyyk', 'kyyyyyyk', 'kyyyyyyk', 'kkkkkkkk', '........'],
    chip: ['.k.kk.k.', 'kkkkkkkk', '.kssssk.', 'kkswssk.', '.kssssk.', 'kksssskk', 'kkkkkkkk', '.k.kk.k.'],
    script: ['.kkkkk..', '.kwwwkk.', '.kwbbwkk', '.kwwwwwk', '.kwbbbwk', '.kwwwwwk', '.kwbbwwk', '.kkkkkkk'],
    py: ['.kkkkk..', '.kwwwkk.', '.kbbwwkk', '.kbwyywk', '.kwwyywk', '.kwwwwwk', '.kwyybwk', '.kkkkkkk'],
    book: ['.kkkkkk.', 'kbbbbbbk', 'kbwwwwbk', 'kbbbbbbk', 'kbbbbbbk', 'kbbbbbbk', 'kwwwwwwk', '.kkkkkk.'],
    blocks: ['........', 'yyyy....', 'yyyyyyk.', '.bbbbbb.', '.bbbbbbb', 'gggggg..', 'gggggg..', '........'],
    graph: ['kk......', 'kwk.....', 'kk.yyy..', '...y....', '...y..kk', '...yyykb', '......kk', '........'],
    note: ['....kkk.', '....kwk.', '....k.k.', '....k...', '....k...', '.kkkk...', 'kyyyk...', '.kkk....'],
    map: ['kkkkkkkk', 'kgggbbbk', 'kgnngbbk', 'kgggggbk', 'kbbgnngk', 'kbbgggyk', 'kbgggyyk', 'kkkkkkkk'],
    users: ['........', '.ww..dd.', '.ww..dd.', '........', 'wwwwdddd', 'wwwwdddd', 'wwwwdddd', '........'],
    play: ['..w.....', '..ww....', '..www...', '..wwww..', '..wwww..', '..www...', '..ww....', '..w.....'],
    stop: ['........', '........', '..dddd..', '..dddd..', '..dddd..', '..dddd..', '........', '........'],
    up: ['...ww...', '..wwww..', '.wwwwww.', '...ww...', '...ww...', '...ww...', '........', '.wwwwww.'],
    pen: ['......kk', '.....kok', '....kyk.', '...kyk..', '..kyk...', '.kyk....', '.kk.....', 'k.......'],
    erase: ['....kkk.', '...krrrk', '..krrrk.', '.kwwrk..', 'kwwwk...', 'kwwk....', '.kk.....', '........'],
    fill: ['...k....', '..kwk...', '.kwwwk..', 'kwwbwwk.', '.kwwwk.b', '..kwk..b', '...k..bb', '......b.'],
    select: ['dd.dd.dd', 'd......d', '........', 'd......d', 'd......d', '........', 'd......d', 'dd.dd.dd'],
    pick: ['.....kk.', '....kkkk', '...kwkk.', '..kwk...', '.kwk....', 'kbk.....', 'kk......', '........'],
  };
  const cache = {};
  function url(name) {
    if (cache[name]) return cache[name];
    const g = I[name]; let r = '';
    g.forEach((row, y) => [...row].forEach((ch, x) => { if (C[ch]) r += `<rect x="${x}" y="${y}" width="1" height="1" fill="${C[ch]}"/>`; }));
    return (cache[name] = 'url("data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges">${r}</svg>`) + '")');
  }
  function PFIcon(name) { const i = document.createElement('i'); i.className = 'ico'; i.style.backgroundImage = url(name); return i; }
  function paint(root) { (root || document).querySelectorAll('i.ico[data-i]').forEach(el => { el.style.backgroundImage = url(el.dataset.i); }); }
  global.PFIcon = PFIcon; global.PFIcons = { paint };
  if (document.readyState !== 'loading') paint(); else document.addEventListener('DOMContentLoaded', () => paint());
})(window);
