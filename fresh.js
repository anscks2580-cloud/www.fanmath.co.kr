/* ═══════════════════════════════════════════════════════════
   열어 둔 화면이 예전 정보로 일하지 않게 (2026.12.19) — HCS · 선생님 · 관리자 · 조교 · 원장 화면 공용
   ① 홈페이지가 새로 바뀌면 오른쪽 아래에 「새 버전이 나왔어요」 → 누르면 새로고침 (입력 중인 내용이 날아가지 않게 저절로 새로고침하지는 않음)
   ② 다른 창을 보다가 1분 넘게 지나 돌아오면 'swc-fresh' 신호 → 각 화면이 명단 · 숙제를 다시 받음
   ═══════════════════════════════════════════════════════════ */
(function () {
  if (window.__swcFresh) return; window.__swcFresh = 1;
  var url = location.pathname, tag = '', hash = '', last = 0, shown = false, left = 0;
  function sum(t) { var h = 5381; for (var i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h + ':' + t.length; }
  async function check(first) {
    if (shown || (!first && Date.now() - last < 120000)) return; last = Date.now();
    try {
      var r = await fetch(url, { method: 'HEAD', cache: 'no-store' }); if (!r.ok) return;
      var t = r.headers.get('etag') || r.headers.get('last-modified') || '';
      if (!first && t && t === tag) return;
      var g = await fetch(url, { cache: 'no-store' }); if (!g.ok) return;
      var h = sum(await g.text()); tag = t;
      if (!hash) { hash = h; return; }
      if (h !== hash) show();
    } catch (e) {}
  }
  function show() {
    if (shown) return; shown = true;
    var b = document.createElement('div');
    b.id = 'swcNewVer'; b.setAttribute('role', 'status');
    b.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147482000;background:#1E1838;color:#fff;padding:12px 14px 12px 18px;border-radius:10px;display:flex;align-items:center;gap:12px;font-size:14px;font-weight:600;box-shadow:0 10px 30px rgba(0,0,0,.28);max-width:calc(100vw - 36px);';
    b.innerHTML = '<span>새 버전이 나왔어요. 하던 일을 저장한 뒤 눌러 주세요.</span><button type="button" style="border:0;border-radius:8px;background:#F5C518;color:#1E1838;font:inherit;font-weight:800;padding:8px 14px;cursor:pointer;white-space:nowrap;">새로고침</button>';
    b.querySelector('button').onclick = function () { location.reload(); };
    document.body.appendChild(b);
  }
  function leave() { if (!left) left = Date.now(); }
  function back() {
    var away = left ? Date.now() - left : 0; left = 0;
    check(false);
    if (away > 60000) { try { window.dispatchEvent(new Event('swc-fresh')); } catch (e) {} }
  }
  document.addEventListener('visibilitychange', function () { document.hidden ? leave() : back(); });
  window.addEventListener('blur', leave);
  window.addEventListener('focus', back);
  window.addEventListener('load', function () { setTimeout(function () { check(true); }, 4000); });
  setInterval(function () { if (!document.hidden) check(false); }, 180000);
})();
