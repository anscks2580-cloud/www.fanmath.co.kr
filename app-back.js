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
