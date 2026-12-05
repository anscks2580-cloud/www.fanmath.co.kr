/* ═══════════════════════════════════════════════════════════
   알림 켜기 안내창 (정식 앱 전용) — 2026.12.05
   - 알림을 안 켠 사람에게 앱을 열 때마다 화면 가운데 큰 안내창을 띄움
       · 학생 · 학부모: 「나중에」로 닫을 수 있음 (앱을 완전히 껐다 켜면 다시 뜸)
       · 선생님 · 관리부 · 조교(force): 알림을 켜야만 닫힘
   - 휴대폰에서 알림을 막아 둔 경우(허용 안 함)는 앱이 다시 물어볼 수 없어서 휴대폰 설정에서 켜는 방법을 안내
     → 설정에서 켜고 앱으로 돌아오면 자동으로 다시 확인해서 닫힘
   - 사용: SWCPushNudge.open({ key, force, what, state: () => 'on' | 'off' | 'muted' | 'denied' | …, enable: async () => {}, refresh: async () => {} })
   ═══════════════════════════════════════════════════════════ */
(function () {
  var UA = navigator.userAgent || '';
  var isApp = /SongmathApp/.test(UA) || !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  var isIOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var box = null, cur = null, busy = false;
  var NEED = ['off', 'muted', 'denied', 'prompt'];
  function need(s) { return NEED.indexOf(s) >= 0; }
  function close() { if (box) { box.remove(); box = null; } cur = null; }
  function draw() {
    if (!cur) return;
    var s = cur.state(), denied = s === 'denied';
    if (!need(s)) { close(); return; }
    if (!box) {
      box = document.createElement('div');
      box.setAttribute('data-no-pull', '');
      box.style.cssText = 'position:fixed;inset:0;z-index:2147482000;background:rgba(20,16,40,.72);display:flex;align-items:center;justify-content:center;padding:22px;';
      document.body.appendChild(box);
    }
    var how = isIOS
      ? '① 아이폰 <b>설정</b> 앱 열기<br>② 아래로 내려 <b>앱 › 송우찬수학학원</b><br>③ <b>알림 › 알림 허용</b> 켜기<br>④ 이 앱으로 돌아오기'
      : '① 휴대폰 <b>설정 › 애플리케이션</b><br>② <b>송우찬수학학원 › 알림</b><br>③ <b>알림 허용</b> 켜기<br>④ 이 앱으로 돌아오기';
    box.innerHTML = '<div style="background:#fff;color:#1E1838;border-radius:20px;max-width:360px;width:100%;padding:26px 22px 20px;text-align:center;box-shadow:0 18px 50px rgba(0,0,0,.35);font-family:inherit;">'
      + '<div style="font-size:46px;line-height:1;">🔔</div>'
      + '<div style="font-size:19px;font-weight:800;margin:12px 0 8px;word-break:keep-all;">' + (denied ? '휴대폰에서 알림이 막혀 있어요' : '알림을 켜 주세요') + '</div>'
      + '<div style="font-size:14px;line-height:1.6;color:#4A4560;word-break:keep-all;">' + cur.what + '</div>'
      + (denied ? '<div style="text-align:left;font-size:13.5px;line-height:1.8;background:#F5F2FB;border-radius:12px;padding:12px 14px;margin-top:14px;">' + how + '</div>' : '')
      + '<button type="button" data-a="on" style="display:block;width:100%;margin-top:18px;padding:14px;border:0;border-radius:12px;background:#5B3FA6;color:#fff;font-size:16px;font-weight:800;">' + (busy ? '확인 중…' : denied ? (isIOS ? '설정 열기' : '켰어요 · 다시 확인') : '알림 켜기') + '</button>'
      + (denied && isIOS ? '<button type="button" data-a="re" style="display:block;width:100%;margin-top:8px;padding:11px;border:1px solid #D5D0E0;border-radius:12px;background:#fff;color:#1E1838;font-size:14px;font-weight:700;">켰어요 · 다시 확인</button>' : '')
      + (cur.force ? '<div style="font-size:12px;color:#8A8599;margin-top:12px;word-break:keep-all;">선생님 · 관리부는 알림을 켜야 앱을 쓸 수 있어요.</div>'
                   : '<button type="button" data-a="later" style="display:block;width:100%;margin-top:6px;padding:10px;border:0;background:transparent;color:#8A8599;font-size:13.5px;">나중에</button>')
      + '</div>';
    box.querySelectorAll('button').forEach(function (b) { b.onclick = function () { act(b.getAttribute('data-a')); }; });
  }
  async function recheck() {
    if (!cur || busy) return;
    busy = true; draw();
    try { if (cur.refresh) await cur.refresh(); } catch (e) {}
    busy = false; draw();
  }
  async function act(a) {
    if (!cur || busy) return;
    if (a === 'later') { close(); return; }
    if (a === 're') { await recheck(); return; }
    if (cur.state() === 'denied') {
      if (isIOS) { try { location.href = 'app-settings:'; } catch (e) {} return; }   // 돌아오면 자동으로 다시 확인
      await recheck(); return;
    }
    busy = true; draw();
    try { await cur.enable(); } catch (e) {}
    busy = false; draw();
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && cur) setTimeout(recheck, 400); });
  window.SWCPushNudge = {
    open: function (o) {
      if (!isApp || !o || !need(o.state())) return;
      if (!o.force) {
        var k = 'swcNudge_' + (o.key || '');
        try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1'); } catch (e) {}
      }
      cur = o; if (!cur.what) cur.what = '학원 알림을 휴대폰으로 받아요.';
      draw();
    },
    update: draw,
  };
})();
