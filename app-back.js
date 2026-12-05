/* ═══════════════════════════════════════════════════════════
   정식 앱 공통 (아이폰 · 안드로이드) — 2026.12.05
   ① 화면 확대 막기 — 댓글 칸 등을 누르면 화면이 커진 채 안 줄어드는 문제. 어떤 경우에도 확대되지 않게
   ② 당겨서 새로고침 — 화면 맨 위에서 아래로 당겼다 놓으면 새로고침
        · 답 입력 중 지워지면 안 되는 화면(시험지 풀이 · 얼굴 출석)은 제외
        · 글 쓰는 중(입력 칸 선택 중) · 안쪽 목록을 넘기는 중 · 그리기 칸에서는 동작 안 함
        · 화면 일부만 막으려면 그 요소에 data-no-pull 속성
   인터넷 창에서는 아무 일도 안 함
   ═══════════════════════════════════════════════════════════ */
(function () {
  var UA = navigator.userAgent || '';
  var isApp = /SongmathApp/.test(UA) || !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  if (!isApp) return;

  // ① 확대 막기
  function lockZoom() {
    var m = document.querySelector('meta[name="viewport"]');
    if (!m) { m = document.createElement('meta'); m.name = 'viewport'; (document.head || document.documentElement).appendChild(m); }
    var c = (m.getAttribute('content') || 'width=device-width, initial-scale=1.0')
      .split(',').map(function (x) { return x.trim(); })
      .filter(function (x) { return x && !/^(maximum-scale|minimum-scale|user-scalable)\s*=/.test(x); });
    c.push('maximum-scale=1', 'user-scalable=no');
    m.setAttribute('content', c.join(', '));
  }
  lockZoom();
  document.addEventListener('DOMContentLoaded', lockZoom);
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (ev) { document.addEventListener(ev, function (e) { e.preventDefault(); }, { passive: false }); });
  document.addEventListener('touchmove', function (e) { if (e.touches && e.touches.length > 1) e.preventDefault(); }, { passive: false });
  var lastTap = 0;
  document.addEventListener('touchend', function (e) {
    var now = Date.now();
    if (now - lastTap < 300 && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) e.preventDefault(); // 두 번 눌러 확대
    lastTap = now;
  }, { passive: false });
  try {
    var st = document.createElement('style');
    st.textContent = 'html{-webkit-text-size-adjust:100%;text-size-adjust:100%;touch-action:pan-x pan-y;}';
    (document.head || document.documentElement).appendChild(st);
  } catch (e) {}

  // ② 당겨서 새로고침
  var file = ((location.pathname || '/').replace(/\/+$/, '').split('/').pop()) || 'index.html';
  if (['sheet.html', 'face-kiosk.html'].indexOf(file) >= 0) return;
  var NEED = 80, startY = 0, startX = 0, pulling = false, armed = false, dist = 0, tip = null;
  function pageTop() { return (window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0) <= 0; }
  function blocked(el) {
    var a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || (a && a.isContentEditable)) return true;
    for (var n = el; n && n !== document.body && n.nodeType === 1; n = n.parentNode) {
      if (n.tagName === 'CANVAS' || n.tagName === 'IFRAME' || n.tagName === 'VIDEO' || (n.hasAttribute && n.hasAttribute('data-no-pull'))) return true;
      if (n.type === 'range') return true;
      if (n.scrollTop > 0) return true; // 안쪽 목록을 넘기는 중
      try { if (getComputedStyle(n).position === 'fixed') return true; } catch (e) {} // 떠 있는 창 · 메뉴
    }
    return false;
  }
  function showTip() {
    if (tip) return;
    tip = document.createElement('div');
    tip.style.cssText = 'position:fixed;left:50%;top:0;z-index:2147483000;transform:translate(-50%,-60px);margin-top:env(safe-area-inset-top,0px);padding:8px 16px;border-radius:999px;background:rgba(30,24,56,.92);color:#fff;font-size:13px;font-weight:700;box-shadow:0 4px 14px rgba(0,0,0,.25);pointer-events:none;white-space:nowrap;';
    document.body.appendChild(tip);
  }
  function hideTip() { if (tip) { tip.remove(); tip = null; } }
  document.addEventListener('touchstart', function (e) {
    pulling = false; armed = false; dist = 0;
    if (!e.touches || e.touches.length !== 1 || !pageTop() || blocked(e.target)) return;
    startY = e.touches[0].clientY; startX = e.touches[0].clientX; pulling = true;
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!pulling) return;
    if (e.touches.length !== 1) { pulling = false; hideTip(); return; }
    var dy = e.touches[0].clientY - startY, dx = Math.abs(e.touches[0].clientX - startX);
    if (dy < 0 || dx > dy || !pageTop()) { if (dy < -5 || dx > 30) { pulling = false; hideTip(); } return; }
    dist = dy * 0.5;
    if (dist < 12) return;
    showTip();
    armed = dist >= NEED;
    tip.textContent = armed ? '↻ 놓으면 새로고침' : '↓ 당겨서 새로고침';
    tip.style.transform = 'translate(-50%,' + Math.min(dist - 40, 60) + 'px)';
  }, { passive: true });
  function end() {
    if (!pulling) return;
    pulling = false;
    if (armed && tip) { tip.textContent = '새로고침 중…'; setTimeout(function () { location.reload(); }, 120); return; }
    hideTip();
  }
  document.addEventListener('touchend', end, { passive: true });
  document.addEventListener('touchcancel', function () { pulling = false; hideTip(); }, { passive: true });
})();

/* ═══════════════════════════════════════════════════════════
   아이폰 정식 앱 「뒤로」 버튼 — 2026.12.05
   - 아이폰에는 안드로이드 같은 뒤로가기 버튼이 없어서, 정식 앱(아이폰)에서만 왼쪽 아래에 「‹ 뒤로」를 띄움
   - 인터넷 창 · 홈 화면 바로가기 · 안드로이드에서는 아무 일도 안 함
   - 첫 화면(로그인 · 학생 앱 첫 화면 · 학부모 · 조교)에서는 안 보임
   - 메뉴가 한 페이지 안에서 바뀌는 관리자 · 선생님 페이지는 그 페이지가 SWCBack.register 로 알려 줌
       SWCBack.register({ canBack: () => 첫 화면이 아니면 true, back: () => 첫 화면 메뉴 열기 })
       메뉴를 바꾼 뒤에는 SWCBack.update() 로 버튼을 다시 그림
   - 사용: 각 페이지 <head> 에 <script src="/app-back.js?v=…" defer></script>
   ═══════════════════════════════════════════════════════════ */
(function () {
  var UA = navigator.userAgent || '';
  var isApp = /SongmathApp/.test(UA) || !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  var isIOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var api = { register: function () {}, update: function () {} };
  window.SWCBack = api;
  if (!isApp || !isIOS) return;

  var path = (location.pathname || '/').replace(/\/+$/, '') || '/';
  var file = path.split('/').pop() || 'index.html';
  // 처음 열리는 화면 — 뒤로 갈 곳이 없음
  // 관리자·선생님 페이지는 메뉴 기준으로 페이지가 직접 알려 줌(register) — 알려 주기 전에는 안 보임
  var ROOTS = ['login.html', 'app.html', 'parent.html', 'ta.html', 'face-kiosk.html', 'teacher.html', 'admin.html', 'r-038e0aee5f139320.html', 'p-e02aac283561d66a.html'];
  var isRoot = ROOTS.indexOf(file) >= 0;
  var hooks = null;
  var btn = null;

  function canBack() {
    if (hooks) { try { return !!hooks.canBack(); } catch (e) { return false; } }
    if (isRoot) return false;
    // 시험 대비 자료실 등은 자체 「앱으로」 버튼이 있음
    if (document.querySelector('script[src*="app-bridge"]')) return false;
    return true;
  }
  function goBack() {
    if (hooks) { try { hooks.back(); } catch (e) {} return; }
    if (history.length > 1) history.back();
    else location.replace('/login.html');   // 알림 등으로 바로 열린 화면 → 내 첫 화면으로 (로그인 화면이 계정 종류대로 보내 줌)
  }
  function draw() {
    if (!document.body) return;
    var show = canBack();
    if (!btn) {
      if (!show) return;
      var st = document.createElement('style');
      st.textContent = '.swc-back{position:fixed;left:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 14px);z-index:9990;display:inline-flex;align-items:center;gap:4px;height:42px;padding:0 16px 0 12px;border-radius:999px;border:1px solid rgba(91,63,166,.22);background:rgba(255,255,255,.94);color:#5B3FA6;font:700 14px/1 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",sans-serif;box-shadow:0 6px 20px rgba(30,24,56,.16);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);-webkit-tap-highlight-color:transparent;cursor:pointer}' +
        '.swc-back b{font-size:22px;font-weight:600;line-height:1;margin-top:-2px}.swc-back:active{transform:scale(.96);background:#F3EFFB}' +
        'body.ad-side-open .swc-back{display:none}';
      document.head.appendChild(st);
      btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'swc-back'; btn.setAttribute('aria-label', '뒤로');
      btn.innerHTML = '<b>‹</b>뒤로';
      btn.addEventListener('click', goBack);
      document.body.appendChild(btn);
    }
    btn.style.display = show ? '' : 'none';
  }

  api.register = function (h) { hooks = h; draw(); };
  api.update = draw;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', draw); else draw();
  window.addEventListener('pageshow', draw);
  window.addEventListener('hashchange', draw);
})();
