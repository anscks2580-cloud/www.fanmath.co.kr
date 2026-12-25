/* ═══════════════════════════════════════════════════════════
   교재소개 — 책이 공중에 떠서 도는 3D 모션 (2026.12.25)
   .book-img-wrap 안의 표지 사진 한 장으로 앞표지 · 책등 · 종이 옆면 · 뒤표지가 있는 책을 만들어 돌림
   - 똑바로 선 채 공중에 떠서, 위아래로 살짝 떠다니며 돎 (앞표지가 보일 때는 천천히, 뒷면은 빨리)
   - 손가락 · 마우스로 잡고 돌릴 수 있음, 화면에 안 보이는 책은 멈춤
   - 휴대폰에서 「동작 줄이기」를 켠 사람은 저절로 돌지 않음
   - 뒤표지 사진이 있으면 <img data-back="뒤표지.jpg"> 로 넣음 (없으면 표지 색 + 로고)
   - 책등 색은 <img data-spine="#색"> 로 바꿀 수 있음
   ═══════════════════════════════════════════════════════════ */
(function () {
  var COLOR = { h01: '#F3EFE6', h02: '#F6E8BE', h03: '#24335C', h04: '#BFAED2', h05: '#14213F', h06: '#1B1A20', h07: '#46287E',
                m01: '#F2A57C', m02: '#1F47A0', m03: '#F2CB4B', m04: '#DCEBFA', m05: '#E6DFEE' };
  var css = document.createElement('style');
  css.textContent = `
.book-img-wrap.bk { width:372px; --w:200px; --t:22px; --h:calc(var(--w) * 1.4167); --ax:calc(var(--w) / -2);
  height:calc(var(--w) * 1.96); position:relative; perspective:1150px; perspective-origin:50% 40%;
  cursor:grab; touch-action:pan-y; user-select:none; -webkit-user-select:none; }
.bk.hold { cursor:grabbing; }
.bk div { box-sizing:border-box; }
.bk-cam, .bk-spin, .bk-tilt, .bk-plate { position:absolute; transform-style:preserve-3d; }
.bk-cam { left:50%; top:calc(100% - var(--w) * .16); width:0; height:0; transform:rotateX(-13deg); }
.bk-spin { left:0; top:0; width:0; height:0; will-change:transform; }
.bk-tilt { left:var(--ax); bottom:0; width:var(--w); height:var(--h); will-change:transform; }
.bk-f { position:absolute; overflow:hidden; backface-visibility:hidden; -webkit-backface-visibility:hidden; }
.bk-f i { position:absolute; inset:0; background:#120C28; opacity:0; pointer-events:none; }
.bk-front, .bk-back { inset:0; border-radius:1px 3px 3px 1px; background:var(--c); }
.bk-front { transform:translateZ(calc(var(--t) / 2)); }
.bk-back { transform:rotateY(180deg) translateZ(calc(var(--t) / 2)); border-radius:3px 1px 1px 3px; }
.book-img-wrap.bk .bk-f img { position:absolute; inset:0; width:100%; height:100%; aspect-ratio:auto; border:0; border-radius:0; box-shadow:none; object-fit:cover; pointer-events:none; }
.bk-front::after { content:''; position:absolute; inset:0; background:linear-gradient(90deg, rgba(0,0,0,.16) 0, rgba(255,255,255,.22) 2.5%, rgba(0,0,0,.13) 5%, transparent 8%); box-shadow:inset 0 0 0 1px rgba(30,24,56,.13); }
.book-row:has(> .bk) { align-items:center; }
.bk-side { left:calc(var(--t) / -2); top:0; width:var(--t); height:100%; background:var(--c); color:var(--ink); transform:rotateY(-90deg);
  display:flex; align-items:center; justify-content:space-between; flex-direction:column; padding:14px 0 10px; }
.bk-side b { writing-mode:vertical-rl; font-size:11px; font-weight:700; letter-spacing:-.2px; line-height:1; white-space:nowrap; }
.bk-side small { writing-mode:vertical-rl; font-size:8px; line-height:1; opacity:.75; white-space:nowrap; }
.bk-edge { left:calc(var(--w) - var(--t) / 2); top:0; width:var(--t); height:100%; transform:rotateY(90deg);
  background:repeating-linear-gradient(90deg,#FFFDF7 0 1.5px,#DCD7CA 1.5px 2.2px); border:solid var(--c); border-width:0 1.5px; }
.bk-top, .bk-bot { left:0; width:100%; height:var(--t); background:repeating-linear-gradient(0deg,#FFFDF7 0 1.5px,#DCD7CA 1.5px 2.2px); border:solid var(--c); border-width:1.5px 0 1.5px 2px; }
.bk-top { top:calc(var(--t) / -2); transform:rotateX(90deg); }
.bk-bot { bottom:calc(var(--t) / -2); transform:rotateX(-90deg); }
.bk-back .bk-mk { position:absolute; left:0; right:0; bottom:6%; text-align:center; color:var(--ink); font-size:7px; font-weight:600; line-height:1.4; }
.book-img-wrap.bk .bk-back .bk-mk img { position:static; display:block; width:20px; height:20px; margin:0 auto 4px; border-radius:50%; background:#fff; }
.bk-plate { --d:calc(var(--w) * 1.3); left:calc(var(--d) / -2); top:calc(var(--d) / -2); width:var(--d); height:var(--d); transform:rotateX(90deg); }
.bk-plate .s { position:absolute; border-radius:50%; left:calc(50% - var(--w) * .56); top:calc(50% - var(--t) * 1.1); width:calc(var(--w) * 1.12); height:calc(var(--t) * 2.2);
  background:radial-gradient(closest-side, rgba(24,14,60,.55), rgba(24,14,60,.2) 55%, transparent); transform:translateZ(.8px); }
@media (max-width:768px) {
  .book-img-wrap.bk { width:100%; max-width:none; --w:min(200px, 52vw); }
}`;
  document.head.appendChild(css);

  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var books = [], running = false, last = 0;
  function el(c, p, html) { var d = document.createElement('div'); d.className = c; if (html) d.innerHTML = html; p.appendChild(d); return d; }
  function dark(hex) { var n = parseInt(hex.slice(1), 16); return (n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11 < 140; }

  function build(wrap, i) {
    var img = wrap.querySelector('img'); if (!img) return;
    var row = wrap.closest('.book-row'), nm = row && row.querySelector('.book-name'), name = nm ? nm.textContent.trim() : '';
    var c = img.dataset.spine || COLOR[(img.getAttribute('src').split('/').pop() || '').slice(0, 3)] || '#5B3FA6';
    wrap.classList.add('bk');
    wrap.style.setProperty('--c', c); wrap.style.setProperty('--ink', dark(c) ? '#fff' : '#1E1838');
    var cam = el('bk-cam', wrap), spin = el('bk-spin', cam);
    var plate = el('bk-plate', spin);   // 바닥 그림자
    plate.setAttribute('aria-hidden', 'true');
    var shadow = el('s', plate);
    var tilt = el('bk-tilt', spin), f = {};
    ['bot', 'edge', 'top', 'side', 'back', 'front'].forEach(function (k) {
      f[k] = el('bk-f bk-' + k, tilt); if (k !== 'front') f[k].setAttribute('aria-hidden', 'true');
    });
    f.front.appendChild(img);
    var b = document.createElement('b'), s = document.createElement('small'); b.textContent = name; s.textContent = '판수학'; f.side.append(b, s);
    if (img.dataset.back) { var bi = new Image(); bi.alt = ''; bi.src = img.dataset.back; f.back.appendChild(bi); }
    else el('bk-mk', f.back, '<img src="assets/icons/icon-192.png" alt="">도서출판 판수학');
    var sh = {}; for (var k in f) sh[k] = f[k].appendChild(document.createElement('i'));
    var o = { wrap: wrap, spin: spin, tilt: tilt, shadow: shadow, sh: sh, p: i * 1.3, a: -28 - (i % 3) * 9, v: 0, on: false, hold: false };
    books.push(o); draw(o); drag(o);
    if (io) io.observe(wrap); else o.on = true;
  }

  // 빛은 왼쪽 앞에서 — 도는 각도에 따라 면마다 밝기가 달라짐
  function draw(o) {
    var up = Math.sin(o.p);   // 떠다니는 높이 (-1 ~ 1) — 높이 뜨면 그림자가 옅어짐
    o.tilt.style.transform = 'translateY(' + (-36 - up * 7).toFixed(2) + 'px)';
    o.shadow.style.opacity = (.62 - up * .14).toFixed(3);
    o.spin.style.transform = 'rotateY(' + o.a.toFixed(2) + 'deg)';
    function d(n, max) { return (max * (1 - Math.max(0, Math.cos((o.a + n + 25) * Math.PI / 180)))).toFixed(3); }
    o.sh.front.style.opacity = d(0, .3); o.sh.back.style.opacity = d(180, .32);
    o.sh.side.style.opacity = d(-90, .5); o.sh.edge.style.opacity = d(90, .4);
    o.sh.top.style.opacity = .04; o.sh.bot.style.opacity = .5;
  }

  function drag(o) {
    var x = 0, t = 0;
    o.wrap.addEventListener('pointerdown', function (e) {
      if (e.button) return; o.hold = true; o.v = 0; x = e.clientX; t = e.timeStamp;
      try { o.wrap.setPointerCapture(e.pointerId); } catch (_) {} o.wrap.classList.add('hold');
    });
    o.wrap.addEventListener('pointermove', function (e) {
      if (!o.hold) return; var dx = (e.clientX - x) * .75, dt = Math.max(8, e.timeStamp - t);
      o.a += dx; o.v = Math.max(-500, Math.min(500, dx / dt * 1000)); x = e.clientX; t = e.timeStamp; draw(o);
    });
    function end(e) { if (!o.hold) return; o.hold = false; if (e.timeStamp - t > 90) o.v = 0; o.wrap.classList.remove('hold'); start(); }
    o.wrap.addEventListener('pointerup', end); o.wrap.addEventListener('pointercancel', end);
    o.wrap.addEventListener('dragstart', function (e) { e.preventDefault(); });
  }

  function tick(now) {
    var dt = Math.min(.05, (now - last) / 1000), live = false; last = now;
    books.forEach(function (o) {
      if (!o.on) return;
      if (!still) live = true; else if (Math.abs(o.v) > 2) live = true;
      if (!still) o.p += dt * 1.7;
      if (o.hold) { draw(o); return; }
      var base = still ? 0 : 24 + 56 * (1 - Math.cos((o.a + 12) * Math.PI / 180)) / 2;   // 앞표지에서는 천천히
      o.v *= Math.pow(.06, dt); o.a += (base + o.v) * dt; draw(o);
    });
    running = live; if (live) requestAnimationFrame(tick);
  }
  function start() { if (running) return; running = true; last = performance.now(); requestAnimationFrame(tick); }

  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { books.forEach(function (o) { if (o.wrap === e.target) o.on = e.isIntersecting; }); }); start();
  }, { rootMargin: '80px' }) : null;

  document.querySelectorAll('.book-img-wrap').forEach(build); start();
})();
