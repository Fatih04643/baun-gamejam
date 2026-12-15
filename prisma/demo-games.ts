/**
 * 2024 arşivindeki üç örnek HTML5 oyun (sentetik). Her biri "Denge" temasını farklı bir türde yorumlar:
 *  - İp Cambazı (beceri): rüzgârda sallanan ipte dengede kalarak karşıya geçmek.
 *  - Gün ve Gece (bulmaca): duvarları yalnızca gündüz ya da gece var olan labirentlerde çıkışı bulmak.
 *  - Ters Rüzgar (aksiyon): yön değiştiren rüzgâra karşı uçurtmayı engellerden kaçırmak.
 * Oyunlar yalnızca kendi dosyalarını kullanır; alt satırdaki "izole" göstergesi, oyunun sitenin çerez ve
 * depolamasına erişemediğini (CSP sandbox, opak köken) kanıtlar. Klavye ve dokunmatik ile oynanır.
 */

export interface DemoGame {
  slug: string;
  description: string;
  instructions: string;
  files: { path: string; mime: string; data: Buffer }[];
}

const ISOLATION_CHECK = `
var iso = 'izole';
try { void document.cookie; localStorage.setItem('t', '1'); iso = 'İZOLE DEĞİL'; } catch (e) { iso = 'izole ✓'; }
var statusEl = document.getElementById('s');
function setStatus(text) { statusEl.textContent = text + ' — ' + iso; }
var keys = {};
addEventListener('keydown', function (e) {
  keys[e.key.toLowerCase()] = true;
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].indexOf(e.key.toLowerCase()) >= 0) e.preventDefault();
});
addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });
var c = document.getElementById('c'), x = c.getContext('2d');
`;

function page(title: string, bg: string, js: string) {
  const html = `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="stylesheet" href="style.css"></head>
<body><canvas id="c" width="640" height="360" tabindex="0" aria-label="${title} oyun alanı"></canvas><p id="s">Yükleniyor…</p><script src="game.js"></script></body></html>`;
  const css = `html,body{margin:0;height:100%;background:#0b1120;color:#e2e8f0;font:14px system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;touch-action:none;user-select:none}canvas{background:${bg};max-width:100%;border-radius:8px;outline:none}p{margin:8px;text-align:center}`;
  return [
    { path: "index.html", mime: "text/html; charset=utf-8", data: Buffer.from(html) },
    { path: "style.css", mime: "text/css; charset=utf-8", data: Buffer.from(css) },
    { path: "game.js", mime: "text/javascript; charset=utf-8", data: Buffer.from(ISOLATION_CHECK + js) },
  ];
}

// ───────────── İp Cambazı: denge çubuğuyla rüzgâra karşı koy ─────────────
const IP_CAMBAZI = `
var W = 640, H = 360, ROPE_Y = 250, best = 0, state;
function reset() { state = { x: 40, tilt: 0, vel: 0, wind: 0, windT: 0, dist: 0, over: false, won: false, t: 0 }; }
reset();
var touchDir = 0;
c.addEventListener('pointerdown', function (e) { var r = c.getBoundingClientRect(); touchDir = (e.clientX - r.left) < r.width / 2 ? -1 : 1; if (state.over) reset(); });
addEventListener('pointerup', function () { touchDir = 0; });
function step(dt) {
  var s = state; if (s.over) { if (keys[' ']) reset(); return; }
  s.t += dt;
  // Rüzgâr: rastgele aralıklarla yön ve şiddet değiştirir, ilerledikçe sertleşir.
  s.windT -= dt;
  if (s.windT <= 0) { s.wind = (Math.random() * 2 - 1) * (0.6 + s.dist / 400); s.windT = 0.8 + Math.random() * 1.6; }
  var input = (keys.arrowleft || keys.a ? -1 : 0) + (keys.arrowright || keys.d ? 1 : 0) + touchDir;
  // Devrilme: eğim büyüdükçe yerçekimi eğimi artırır (ters sarkaç).
  s.vel += (Math.sin(s.tilt) * 2.4 + s.wind - input * 3.2) * dt;
  s.vel *= 0.985;
  s.tilt += s.vel * dt;
  s.x += (26 + s.dist / 40) * dt;
  s.dist = Math.max(s.dist, s.x - 40);
  if (Math.abs(s.tilt) > 0.9) { s.over = true; best = Math.max(best, Math.floor(s.dist)); }
  if (s.x > W - 40) { s.over = true; s.won = true; best = Math.max(best, Math.floor(s.dist)); }
}
function draw() {
  var s = state;
  x.clearRect(0, 0, W, H);
  x.fillStyle = '#334155'; x.fillRect(20, ROPE_Y - 4, 12, H); x.fillRect(W - 32, ROPE_Y - 4, 12, H);
  x.strokeStyle = '#e2e8f0'; x.lineWidth = 2; x.beginPath(); x.moveTo(20, ROPE_Y); x.lineTo(W - 20, ROPE_Y); x.stroke();
  // Rüzgâr göstergesi
  x.fillStyle = '#94a3b8'; x.font = '14px system-ui'; x.fillText('Rüzgâr', 20, 24);
  x.fillStyle = s.wind > 0 ? '#f59e0b' : '#38bdf8'; x.fillRect(110, 14, s.wind * 60, 10);
  x.save(); x.translate(s.x, ROPE_Y); x.rotate(s.tilt);
  x.strokeStyle = '#f59e0b'; x.lineWidth = 3; x.beginPath(); x.moveTo(-46, -40); x.lineTo(46, -40); x.stroke();
  x.fillStyle = '#fff'; x.fillRect(-5, -60, 10, 56); x.beginPath(); x.arc(0, -70, 10, 0, 7); x.fill();
  x.restore();
  x.fillStyle = '#e2e8f0'; x.font = '16px system-ui';
  if (s.over) { x.fillText(s.won ? 'Karşıya geçtin! Boşluk/dokun: tekrar' : 'Düştün! Boşluk/dokun: tekrar', 180, 120); }
  setStatus('←/→ veya A/D ile dengede kal (dokunmatik: ekranın sol/sağ yarısı) — Mesafe: ' + Math.floor(s.dist) + ' — En iyi: ' + best);
}
var last = performance.now();
(function loop(now) { var dt = Math.min(0.05, (now - last) / 1000); last = now; step(dt); draw(); requestAnimationFrame(loop); })(last);
`;

// ───────────── Gün ve Gece: duvarlar zamana göre var olur ─────────────
// Harita: # her zaman duvar, G yalnızca GÜNDÜZ duvar, N yalnızca GECE duvar, S başlangıç, E çıkış.
const GUN_VE_GECE = `
var LEVELS = [
  ['##########',
   '#S..G...E#',
   '#.##G##..#',
   '#..N..N..#',
   '##########'],
  ['############',
   '#S.N...G...#',
   '#.##N#G##..#',
   '#..G..N..#E#',
   '#.##.##N...#',
   '############'],
  ['##############',
   '#S..G..N....E#',
   '#.#N#G#.#G#N.#',
   '#..G.N.G.N.G.#',
   '#N#.#.#N#.#.##',
   '#...G...N....#',
   '##############']
];
var level = 0, night = false, moves = 0, total = 0, map, px, py, done = false, cooldown = 0;
function load(i) {
  map = LEVELS[i].map(function (r) { return r.split(''); }); night = false; moves = 0;
  for (var y = 0; y < map.length; y++) for (var xx = 0; xx < map[y].length; xx++) if (map[y][xx] === 'S') { px = xx; py = y; }
}
load(0);
function solid(cx, cy, isNight) {
  var t = map[cy] && map[cy][cx];
  return t === '#' || t === undefined || (t === 'G' && !isNight) || (t === 'N' && isNight);
}
function tryMove(dx, dy) {
  if (done) return;
  if (!solid(px + dx, py + dy, night)) { px += dx; py += dy; moves++; total++; }
  if (map[py][px] === 'E') { if (level < LEVELS.length - 1) { level++; load(level); } else { done = true; } }
}
function toggle() {
  // İçinde duvar oluşacaksa geçiş yapılamaz.
  if (!solid(px, py, !night)) { night = !night; moves++; total++; } else { flash = 0.3; }
}
var flash = 0, sx = 0, sy = 0;
c.addEventListener('pointerdown', function (e) { sx = e.clientX; sy = e.clientY; });
c.addEventListener('pointerup', function (e) {
  var dx = e.clientX - sx, dy = e.clientY - sy;
  if (Math.abs(dx) < 15 && Math.abs(dy) < 15) { if (done) { level = 0; total = 0; done = false; load(0); } else toggle(); return; }
  if (Math.abs(dx) > Math.abs(dy)) tryMove(dx > 0 ? 1 : -1, 0); else tryMove(0, dy > 0 ? 1 : -1);
});
function input(dt) {
  cooldown -= dt; if (cooldown > 0) return;
  var acted = true;
  if (keys.arrowleft || keys.a) tryMove(-1, 0);
  else if (keys.arrowright || keys.d) tryMove(1, 0);
  else if (keys.arrowup || keys.w) tryMove(0, -1);
  else if (keys.arrowdown || keys.s) tryMove(0, 1);
  else if (keys[' ']) { if (done) { level = 0; total = 0; done = false; load(0); } else toggle(); }
  else if (keys.r) load(level);
  else acted = false;
  if (acted) cooldown = 0.16;
}
function draw() {
  var cell = Math.floor(Math.min(600 / map[0].length, 320 / map.length));
  var ox = (640 - cell * map[0].length) / 2, oy = (360 - cell * map.length) / 2;
  x.fillStyle = night ? '#0f172a' : '#fef3c7'; x.fillRect(0, 0, 640, 360);
  for (var y = 0; y < map.length; y++) for (var xx = 0; xx < map[y].length; xx++) {
    var t = map[y][xx], X = ox + xx * cell, Y = oy + y * cell;
    if (t === '#') { x.fillStyle = night ? '#334155' : '#78716c'; x.fillRect(X, Y, cell, cell); }
    else if (t === 'G') { x.fillStyle = night ? 'rgba(250,204,21,0.15)' : '#f59e0b'; x.fillRect(X + 2, Y + 2, cell - 4, cell - 4); }
    else if (t === 'N') { x.fillStyle = night ? '#6366f1' : 'rgba(99,102,241,0.15)'; x.fillRect(X + 2, Y + 2, cell - 4, cell - 4); }
    else if (t === 'E') { x.fillStyle = '#10b981'; x.fillRect(X + 4, Y + 4, cell - 8, cell - 8); }
  }
  x.fillStyle = night ? '#e0e7ff' : '#1e293b';
  x.beginPath(); x.arc(ox + px * cell + cell / 2, oy + py * cell + cell / 2, cell * 0.32, 0, 7); x.fill();
  x.font = '16px system-ui'; x.fillStyle = night ? '#e2e8f0' : '#1e293b';
  x.fillText((night ? '☾ Gece' : '☀ Gündüz') + ' — Bölüm ' + (level + 1) + '/' + LEVELS.length, 12, 22);
  if (flash > 0) { x.fillStyle = 'rgba(239,68,68,' + flash + ')'; x.fillRect(0, 0, 640, 360); }
  if (done) { x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillRect(0, 0, 640, 360); x.fillStyle = '#fff'; x.fillText('Tüm bölümler bitti! ' + total + ' hamle. Boşluk: baştan', 170, 180); }
  setStatus('Yön tuşları/WASD: yürü · Boşluk: gündüz ↔ gece · R: bölümü sıfırla (dokunmatik: kaydır / dokun) — Hamle: ' + moves);
}
var last = performance.now();
(function loop(now) { var dt = Math.min(0.05, (now - last) / 1000); last = now; flash = Math.max(0, flash - dt); input(dt); draw(); requestAnimationFrame(loop); })(last);
`;

// ───────────── Ters Rüzgar: yön değiştiren rüzgâra karşı uçurtma ─────────────
const TERS_RUZGAR = `
var W = 640, H = 360, g;
function reset() { g = { x: 320, vx: 0, wind: 0, windTarget: 0, windT: 2, rocks: [], feathers: [], spawn: 0, t: 0, lives: 3, score: 0, hurt: 0, over: false }; }
reset();
var pointerX = null;
c.addEventListener('pointerdown', function (e) { if (g.over) reset(); move(e); });
c.addEventListener('pointermove', function (e) { if (e.buttons) move(e); });
addEventListener('pointerup', function () { pointerX = null; });
function move(e) { var r = c.getBoundingClientRect(); pointerX = (e.clientX - r.left) / r.width * W; }
function step(dt) {
  if (g.over) { if (keys[' ']) reset(); return; }
  g.t += dt; g.score += dt * 10;
  g.windT -= dt;
  if (g.windT <= 0) { g.windTarget = (Math.random() < 0.5 ? -1 : 1) * (80 + Math.random() * 90 + g.t * 3); g.windT = 2 + Math.random() * 2; }
  g.wind += (g.windTarget - g.wind) * dt * 1.5;
  var input = (keys.arrowleft || keys.a ? -1 : 0) + (keys.arrowright || keys.d ? 1 : 0);
  if (pointerX !== null) input = Math.max(-1, Math.min(1, (pointerX - g.x) / 60));
  g.vx += (input * 520 + g.wind) * dt; g.vx *= 0.9; g.x += g.vx * dt;
  if (g.x < 16 || g.x > W - 16) { g.x = Math.max(16, Math.min(W - 16, g.x)); g.vx = 0; }
  var speed = 140 + g.t * 6;
  g.spawn -= dt;
  if (g.spawn <= 0) { g.rocks.push({ x: Math.random() * W, y: -20, r: 10 + Math.random() * 14 }); if (Math.random() < 0.35) g.feathers.push({ x: Math.random() * W, y: -20 }); g.spawn = Math.max(0.25, 0.9 - g.t / 60); }
  g.rocks.forEach(function (r) { r.y += speed * dt; r.x += g.wind * dt * 0.3; });
  g.feathers.forEach(function (f) { f.y += speed * 0.7 * dt; f.x += g.wind * dt * 0.5; });
  g.hurt = Math.max(0, g.hurt - dt);
  g.rocks = g.rocks.filter(function (r) {
    if (g.hurt === 0 && Math.hypot(r.x - g.x, r.y - 300) < r.r + 12) { g.lives--; g.hurt = 1.2; if (g.lives <= 0) g.over = true; return false; }
    return r.y < H + 30;
  });
  g.feathers = g.feathers.filter(function (f) {
    if (Math.hypot(f.x - g.x, f.y - 300) < 22) { g.score += 50; return false; }
    return f.y < H + 30;
  });
}
function draw() {
  x.clearRect(0, 0, W, H);
  // Rüzgâr çizgileri
  x.strokeStyle = 'rgba(167,243,208,0.35)'; x.lineWidth = 2;
  for (var i = 0; i < 12; i++) { var yy = (i * 37 + g.t * 90) % H, xx = (i * 97 + g.t * g.wind) % W; if (xx < 0) xx += W; x.beginPath(); x.moveTo(xx, yy); x.lineTo(xx + Math.sign(g.wind || 1) * 30, yy); x.stroke(); }
  x.fillStyle = '#a8a29e'; g.rocks.forEach(function (r) { x.beginPath(); x.arc(r.x, r.y, r.r, 0, 7); x.fill(); });
  x.fillStyle = '#fde68a'; g.feathers.forEach(function (f) { x.beginPath(); x.ellipse(f.x, f.y, 5, 11, 0.6, 0, 7); x.fill(); });
  if (!(g.hurt > 0 && Math.floor(g.hurt * 10) % 2)) {
    x.save(); x.translate(g.x, 300); x.rotate(g.vx / 900);
    x.fillStyle = '#6ee7b7'; x.beginPath(); x.moveTo(0, -18); x.lineTo(14, 0); x.lineTo(0, 18); x.lineTo(-14, 0); x.closePath(); x.fill();
    x.strokeStyle = '#ecfdf5'; x.beginPath(); x.moveTo(0, 18); x.quadraticCurveTo(-8, 40, 6, 58); x.stroke();
    x.restore();
  }
  x.fillStyle = '#ecfdf5'; x.font = '15px system-ui';
  x.fillText('Rüzgâr ' + (g.wind > 0 ? '→' : '←') + ' ' + Math.abs(Math.round(g.wind)), 12, 22);
  x.fillText('Can: ' + '♥'.repeat(Math.max(0, g.lives)), 540, 22);
  if (g.over) { x.fillStyle = 'rgba(0,0,0,0.55)'; x.fillRect(0, 0, W, H); x.fillStyle = '#fff'; x.font = '18px system-ui'; x.fillText('Uçurtma düştü! Puan: ' + Math.floor(g.score) + ' — Boşluk/dokun: tekrar', 120, 180); }
  setStatus('←/→ veya A/D: rüzgâra karşı koy, kayalardan kaç, tüyleri topla (dokunmatik: parmağınla sürükle) — Puan: ' + Math.floor(g.score));
}
var last = performance.now();
(function loop(now) { var dt = Math.min(0.05, (now - last) / 1000); last = now; step(dt); draw(); requestAnimationFrame(loop); })(last);
`;

export const DEMO_GAMES: DemoGame[] = [
  {
    slug: "ip-cambazi-2024",
    description: "İp Cambazı, \"Denge\" temasını kelimenin tam anlamıyla yorumlayan bir beceri oyunu: sallanan bir ipte, yönü ve şiddeti değişen rüzgâra karşı denge çubuğuyla karşıya geçmeye çalışırsınız. İlerledikçe hem rüzgâr sertleşir hem de cambaz hızlanır.",
    instructions: "←/→ veya A/D ile ağırlığınızı kaydırın; çok eğilirseniz düşersiniz. Dokunmatik ekranda ekranın sol/sağ yarısına basılı tutun. Boşluk ile yeniden başlayın.",
    files: page("İp Cambazı", "#1e293b", IP_CAMBAZI),
  },
  {
    slug: "gun-ve-gece-2024",
    description: "Gün ve Gece, dengeyi iki dünya arasında kurar: bazı duvarlar yalnızca gündüz, bazıları yalnızca gece vardır. Zamanı doğru anda çevirerek üç labirentin çıkışına en az hamleyle ulaşın.",
    instructions: "Yön tuşları/WASD ile yürüyün, Boşluk ile gündüz ↔ gece geçişi yapın; içinde duracağınız yerde duvar oluşacaksa geçiş yapılamaz. R bölümü sıfırlar. Dokunmatik: kaydırarak yürüyün, dokunarak zamanı çevirin.",
    files: page("Gün ve Gece", "#fef3c7", GUN_VE_GECE),
  },
  {
    slug: "ters-ruzgar-2024",
    description: "Ters Rüzgar'da yön değiştiren rüzgârla kendi kontrolünüz arasında denge kurarsınız: uçurtmanızı düşen kayalardan kaçırırken tüyleri toplayın. Rüzgâr ve kayalar zamanla güçlenir.",
    instructions: "←/→ veya A/D ile rüzgâra karşı koyun; üç canınız var. Dokunmatik ekranda parmağınızla sürükleyin. Boşluk ile yeniden başlayın.",
    files: page("Ters Rüzgar", "#064e3b", TERS_RUZGAR),
  },
];

export const demoGameBySlug = (slug: string) => DEMO_GAMES.find((g) => g.slug === slug);
