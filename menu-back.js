/* ═══════════════════════════════════════════════════════════
   「뒤로 가기」 공통 (2026.12.22)
   한 페이지 안에서 메뉴 · 탭 · 영상 창이 바뀌는 화면에서 뒤로 가기를 누르면
   홈페이지 밖으로 빠지지 않고 바로 전 화면으로 돌아가게 함
   ① 메뉴 · 탭  SWCMenu.go(id, 첫메뉴)            — 메뉴를 연 뒤 부름 (주소 끝 #메뉴 로 방문 기록을 남김)
                SWCMenu.on(첫메뉴, 지금메뉴함수, 여는함수) — 뒤로/앞으로로 온 메뉴를 엶
   ② 창 · 설문  SWCMenu.guard({ watch, inner, back }) — inner() 가 참인 동안 뒤로 가기는 back() 만 실행
   - 다른 화면 안(업무 프로그램 창 · 관리자 페이지 안 화면)에서는 방문 기록을 남기지 않음
   - 관리자 페이지는 admin/js/nav.js, HCS 는 hcs/index.html 에 같은 기능이 따로 있음
   ═══════════════════════════════════════════════════════════ */
(function () {
  var framed = window.parent !== window, moving = false;
  function hash() { var h = (location.hash || '').slice(1); try { return decodeURIComponent(h); } catch (e) { return h; } }
  window.SWCMenu = {
    hash: hash,
    go: function (id, home) {
      if (moving) return;
      try {
        var same = (hash() || home) === id, url = '#' + encodeURI(id);
        if (same || framed) history.replaceState(history.state, '', url); else history.pushState(null, '', url);
      } catch (e) {}
    },
    on: function (home, current, open) {
      window.addEventListener('hashchange', function () {
        var want = hash() || home; if (want === current()) return;
        moving = true; try { open(want); } finally { moving = false; }
      });
    },
    // 영상 칸을 빈 새 칸으로 바꿔 줌 — 같은 칸의 영상 주소를 바꾸면 뒤로 가기 기록이 하나씩 더 쌓여 여러 번 눌러야 하기 때문
    fresh: function (id) {
      var old = document.getElementById(id), n = old.cloneNode(false); n.removeAttribute('src'); old.replaceWith(n); return n;
    },
    guard: function (o) {
      if (framed) return;
      var on = function () { return !!(history.state && history.state.swcGuard); };
      function sync() {
        if (o.inner() && !on()) { try { history.pushState({ swcGuard: 1 }, ''); } catch (e) {} }
        else if (!o.inner() && on()) history.back();   // 화면의 닫기 단추로 닫은 경우 — 남겨 둔 기록 정리
      }
      window.addEventListener('popstate', function () {
        if (o.inner() && !on()) o.back();
        setTimeout(sync, 0);
      });
      (Array.isArray(o.watch) ? o.watch : [o.watch]).forEach(function (el) {
        if (el) new MutationObserver(function () { setTimeout(sync, 0); }).observe(el, { attributes: true, childList: true });
      });
      sync();
    },
  };
})();
