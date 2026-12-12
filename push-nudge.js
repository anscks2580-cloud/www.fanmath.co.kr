/* ═══════════════════════════════════════════════════════════
   알림 켜기 안내창 (정식 앱 전용) — 2026.12.05 / 2026.12.12 강화
   - 알림을 안 켠 사람에게 앱을 열 때마다 화면 가운데 큰 안내창을 띄움
       · 학생 · 학부모 (2026.12.12): 앱을 열 때마다, 다른 앱 갔다가 돌아올 때마다 다시 뜸
         「나중에」는 5초가 지나야 누를 수 있고, 눌러도 다음에 앱으로 돌아오면 또 뜸
       · 선생님 · 관리부 · 조교(force): 알림을 켜야만 닫힘
   - 휴대폰에서 알림을 막아 둔 경우(허용 안 함)는 앱이 다시 물어볼 수 없어서 휴대폰 설정에서 켜는 방법을 안내
     → 설정에서 켜고 앱으로 돌아오면 자동으로 다시 확인해서 닫힘
   - 사용: SWCPushNudge.open({ key, force, what, state: () => 'on' | 'off' | 'muted' | 'denied' | …, enable: async () => {}, refresh: async () => {} })
   ═══════════════════════════════════════════════════════════ */
(function () {
  var UA = navigator.userAgent || '';
  var isApp = /SongmathApp/.test(UA) || !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  var isIOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var box = null, cur = null, last = null, busy = false, wait = 0, timer = null;
  var NEED = ['off', 'muted', 'denied', 'prompt'];
  var LATER_SEC = 5;
  function need(s) { return NEED.indexOf(s) >= 0; }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
  function close() { stopTimer(); if (box) { box.remove(); box = null; } cur = null; }
  function startTimer() {
    stopTimer();
    wait = LATER_SEC;
    timer = setInterval(function () {
      wait--;
      if (wait <= 0) { wait = 0; stopTimer(); }
      draw();
    }, 1000);
  }
  function draw() {
    if (!cur) return;
    var s = cur.state(), denied = s === 'denied';
    if (!need(s)) { close(); return; }
    if (!box) {
      box = document.createElement('div');
      box.setAttribute('data-no-pull', '');
      box.style.cssText = 'position:fixed;inset:0;z-index:2147482000;background:rgba(20,16,40,.78);display:flex;align-items:center;justify-content:center;padding:22px;';
      document.body.appendChild(box);
    }
    var how = isIOS
      ? '① 아이폰 <b>설정</b> 앱 열기<br>② 아래로 내려 <b>앱 › 송우찬수학학원</b><br>③ <b>알림 › 알림 허용</b> 켜기<br>④ 이 앱으로 돌아오기'
      : '① 휴대폰 <b>설정 › 애플리케이션</b><br>② <b>송우찬수학학원 › 알림</b><br>③ <b>알림 허용</b> 켜기<br>④ 이 앱으로 돌아오기';
    var later = '';
    if (!cur.force) {
      later = wait > 0
        ? '<button type="button" disabled style="display:block;width:100%;margin-top:6px;padding:10px;border:0;background:transparent;color:#C2BECD;font-size:13px;">나중에 (' + wait + ')</button>'
        : '<button type="button" data-a="later" style="display:block;width:100%;margin-top:6px;padding:10px;border:0;background:transparent;color:#8A8599;font-size:13px;">나중에</button>';
    }
    box.innerHTML = '<div style="background:#fff;color:#1E1838;border-radius:20px;max-width:360px;width:100%;padding:26px 22px 20px;text-align:center;box-shadow:0 18px 50px rgba(0,0,0,.35);font-family:inherit;">'
      + '<div style="font-size:46px;line-height:1;">🔔</div>'
      + '<div style="font-size:19px;font-weight:800;margin:12px 0 8px;word-break:keep-all;">' + (denied ? '휴대폰에서 알림이 막혀 있어요' : '알림을 켜 주세요') + '</div>'
      + '<div style="font-size:14px;line-height:1.6;color:#4A4560;word-break:keep-all;">' + cur.what + '</div>'
      + (cur.force ? '' : '<div style="font-size:13px;line-height:1.55;color:#B0293E;font-weight:700;margin-top:10px;word-break:keep-all;">알림을 꺼 두면 숙제 · 공지 · 출결 소식을 받을 수 없어요.<br>알림을 켤 때까지 앱을 열 때마다 이 안내가 다시 떠요.</div>')
      + (denied ? '<div style="text-align:left;font-size:13.5px;line-height:1.8;background:#F5F2FB;border-radius:12px;padding:12px 14px;margin-top:14px;">' + how + '</div>' : '')
      + '<button type="button" data-a="on" style="display:block;width:100%;margin-top:18px;padding:15px;border:0;border-radius:12px;background:#5B3FA6;color:#fff;font-size:16.5px;font-weight:800;">' + (busy ? '확인 중…' : denied ? '켰어요 · 다시 확인' : '알림 켜기') + '</button>'
      + (cur.force ? '<div style="font-size:12px;color:#8A8599;margin-top:12px;word-break:keep-all;">선생님 · 관리부는 알림을 켜야 앱을 쓸 수 있어요.</div>' : later)
      + '</div>';
    box.querySelectorAll('button[data-a]').forEach(function (b) { b.onclick = function () { act(b.getAttribute('data-a')); }; });
  }
  async function recheck() {
    if (!cur || busy) return;
    busy = true; draw();
    try { if (cur.refresh) await cur.refresh(); } catch (e) {}
    busy = false; draw();
  }
  async function act(a) {
    if (!cur || busy) return;
    if (a === 'later') { if (wait > 0) return; close(); return; }
    if (a === 're') { await recheck(); return; }
    if (cur.state() === 'denied') { await recheck(); return; }   // 설정에서 켜고 돌아오면 자동으로도 다시 확인
    busy = true; draw();
    try { await cur.enable(); } catch (e) {}
    busy = false; draw();
  }
  function show(o) {
    cur = o; if (!cur.what) cur.what = '학원 알림을 휴대폰으로 받아요.';
    if (!cur.force) startTimer();
    draw();
  }
  // 앱으로 돌아올 때마다: 떠 있으면 다시 확인, 닫혀 있으면(나중에) 아직 안 켰을 때 다시 띄움
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    setTimeout(async function () {
      if (cur) { await recheck(); return; }
      if (!last || busy) return;
      try { if (last.refresh) await last.refresh(); } catch (e) {}
      if (!cur && need(last.state())) show(last);
    }, 400);
  });
  window.SWCPushNudge = {
    open: function (o) {
      if (!isApp || !o) return;
      last = o;
      if (!need(o.state())) return;
      show(o);
    },
    update: draw,
  };
})();
