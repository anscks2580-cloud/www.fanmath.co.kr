/* ═══════════════════════════════════════════════════════════
   휴대폰에서 파일 열기 · 저장 (2026.12.19)
   · 학원 앱(아이폰 · 안드로이드) 안에서는 「만든 파일 바로 저장」과 「새 창 열기」가 막혀 있어 다운로드 · 미리보기를 눌러도 아무 일도 없었음
   · 앱 · 아이폰 · 카카오톡 같은 앱 속 인터넷 창에서만 동작: 파일이 준비되면 아래에서 창이 올라오고, 그 안의 버튼을 눌러 열거나 저장
   · 컴퓨터 · 안드로이드 크롬/삼성 인터넷에서는 아무 일도 안 함(예전 방식 그대로)
   · 서버에 있는 파일 → 휴대폰 인터넷 창으로 열기 / 화면에서 새로 만든 파일(학습지 PDF 등) → 공유 창,
     공유가 안 되는 앱(안드로이드 앱)은 Storage mobileTemp/내uid/ 에 잠깐 올려서 열기(하루 지난 것은 다음에 쓸 때 지움)
   사용: <script src="/mobile-file.js?v=…"></script> (다른 스크립트보다 앞)
     SWCFile.need            이 기기에서 이 창을 써야 하는지
     SWCFile.link(url, 이름)  서버 파일 · SWCFile.blob(blob, 이름)  새로 만든 파일
   ═══════════════════════════════════════════════════════════ */
(function () {
  if (window.SWCFile) return;
  var UA = navigator.userAgent || '';
  var app = /SongmathApp/.test(UA) || !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  var ios = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var inapp = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\/|; wv\)/i.test(UA);
  var standalone = ios && (navigator.standalone === true);
  var need = app || ios || inapp;
  var noWindow = app || inapp || standalone;   // 빈 새 창을 먼저 여는 방식이 안 통하는 곳
  var api = window.SWCFile = { need: need, app: app, link: function () {}, blob: function () {} };
  if (!need) return;

  var blobs = new Map(), mk = URL.createObjectURL.bind(URL), rv = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = function (b) { var u = mk(b); if (b instanceof Blob) blobs.set(u, b); return u; };
  URL.revokeObjectURL = function (u) { blobs.delete(u); rv(u); };

  var box = null, turn = 0;
  function isFile(u) { return /^(blob:|data:)/.test(u) || /^https:\/\/(firebasestorage\.googleapis\.com|[^/]+\.firebasestorage\.app|storage\.googleapis\.com)\//.test(u); }
  function nameOf(u) { try { return decodeURIComponent(new URL(u).pathname).split('/').pop() || '파일'; } catch (e) { return '파일'; } }
  function clean(n) { return String(n || '파일').replace(/[\\/:*?"<>|]+/g, '_').trim() || '파일'; }
  var queue = [];
  function close() { turn++; if (box) { box.remove(); box = null; } busy = false; if (queue.length) { var q = queue.shift(); setTimeout(function () { api.blob(q[0], q[1], true); }, 150); } }
  function wipe() { turn++; if (box) { box.remove(); box = null; } }
  function open(title) {
    wipe();
    var my = turn;
    box = document.createElement('div');
    box.setAttribute('data-no-pull', '');
    box.style.cssText = 'position:fixed;inset:0;z-index:2147483100;background:rgba(20,14,40,.5);display:flex;align-items:flex-end;justify-content:center;';
    var s = document.createElement('div');
    s.setAttribute('role', 'dialog');
    s.style.cssText = "box-sizing:border-box;width:100%;max-width:480px;background:#fff;color:#1E1838;border-radius:14px 14px 0 0;padding:20px 18px calc(18px + env(safe-area-inset-bottom,0px));font-family:'Pretendard','Apple SD Gothic Neo','Malgun Gothic',sans-serif;display:flex;flex-direction:column;gap:10px;";
    var t = document.createElement('div'); t.style.cssText = 'font-size:16px;font-weight:800;word-break:break-all;line-height:1.4;'; t.textContent = title || '파일';
    var m = document.createElement('div'); m.style.cssText = 'font-size:13.5px;color:#5A5370;line-height:1.6;word-break:keep-all;'; m.textContent = '파일을 준비하고 있습니다...';
    var b = document.createElement('div'); b.style.cssText = 'display:flex;flex-direction:column;gap:8px;';
    var c = document.createElement('button'); c.type = 'button'; c.textContent = '닫기'; c.style.cssText = 'border:0;background:#F0EEF6;color:#4A4160;border-radius:10px;padding:13px;font:inherit;font-size:15px;font-weight:700;'; c.onclick = close;
    s.append(t, m, b, c); box.appendChild(s); document.body.appendChild(box);
    return { live: function () { return my === turn; }, title: function (x) { t.textContent = x; }, msg: function (x) { m.textContent = x; }, btns: b };
  }
  var BTN = 'display:block;box-sizing:border-box;width:100%;text-align:center;text-decoration:none;border-radius:10px;padding:14px;font:inherit;font-size:16px;font-weight:800;border:1px solid #5B3FA6;';
  function linkBtn(w, url, label) {
    var a = document.createElement('a'); a.href = url; a.textContent = label; a.dataset.swcf = '1'; a.rel = 'noopener';
    if (!app) a.target = '_blank';                       // 앱에서는 이 창에서 누르면 휴대폰 인터넷 창으로 열림
    a.style.cssText = BTN + 'background:#5B3FA6;color:#fff;';
    a.addEventListener('click', function () { setTimeout(close, 800); });
    w.btns.appendChild(a);
  }
  function shareable(blob, name) {
    try { var f = new File([blob], name, { type: blob.type || 'application/octet-stream' }); return navigator.canShare && navigator.canShare({ files: [f] }) ? f : null; } catch (e) { return null; }
  }
  function shareBtn(w, file, label, main) {
    var b = document.createElement('button'); b.type = 'button'; b.textContent = label;
    b.style.cssText = BTN + (main ? 'background:#5B3FA6;color:#fff;' : 'background:#fff;color:#5B3FA6;');
    b.onclick = function () { navigator.share({ files: [file] }).then(close).catch(function (e) { if (!e || e.name !== 'AbortError') w.msg('공유 창을 열지 못했습니다. 다시 눌러 주세요.'); }); };
    w.btns.appendChild(b);
  }

  // 서버에 있는 파일
  api.link = function (url, name, w) {
    name = clean(name || nameOf(url));
    w = w && w.live() ? w : open(name); w.title(name);
    w.msg('누르면 휴대폰 인터넷 창에서 열립니다. 거기서 저장하거나 인쇄할 수 있습니다.');
    linkBtn(w, url, '파일 열기');
    if (!ios) return;
    // 아이폰: 미리 받아 두고 「파일에 저장 · 공유」도 보여 줌 (60MB 이하만)
    (async function () {
      try {
        var ctl = new AbortController(), r = await fetch(url, { signal: ctl.signal });
        if (!r.ok || +(r.headers.get('content-length') || 0) > 60 * 1048576) { ctl.abort(); return; }
        var f = shareable(await r.blob(), name);
        if (f && w.live()) shareBtn(w, f, '파일에 저장 · 공유', false);
      } catch (e) {}
    })();
  };
  // 화면에서 새로 만든 파일
  //   학습지를 문제지 · 해설로 따로 받으면 하나씩 차례로 보여 줌
  var busy = false;
  api.blob = async function (blob, name) {
    if (box && busy) { queue.push([blob, name]); return; }
    busy = true;
    name = clean(name);
    var w = open(name), f = shareable(blob, name);
    // (2026.12.19) 아이폰 학원 앱: 앱 안의 공유 창에는 에어드랍이 안 나와서 사파리로 넘겨 여는 버튼을 먼저 둠
    if (app && ios) {
      w.msg('「사파리에서 열기」를 누르면 사파리에서 파일이 열립니다. 거기서 공유 버튼으로 에어드랍 · 파일에 저장을 할 수 있습니다.');
      try { var u = await upload(blob, name, true); if (!w.live()) return; linkBtn(w, u, '사파리에서 열기 (에어드랍)'); }
      catch (e) { console.warn('[휴대폰 파일]', e); if (w.live()) w.msg('사파리로 넘기지 못했습니다. 아래 「저장 · 공유」를 눌러 주세요.'); }
      if (f && w.live()) shareBtn(w, f, '저장 · 공유', false);
      return;
    }
    if (f) { w.msg('누른 다음 「파일에 저장」이나 보낼 곳을 고르면 됩니다.'); shareBtn(w, f, '저장 · 공유', true); return; }
    try {
      var url = await upload(blob, name);
      if (!w.live()) return;
      w.msg('누르면 휴대폰 인터넷 창에서 파일을 받습니다.'); linkBtn(w, url, '파일 받기');
    } catch (e) { console.warn('[휴대폰 파일]', e); if (w.live()) w.msg('이 화면에서는 파일을 저장하지 못했습니다. 크롬이나 사파리에서 www.fanmath.co.kr 로 들어와 다시 받아 주세요.'); }
  };
  async function upload(blob, name, inline) {
    var V = 'https://www.gstatic.com/firebasejs/10.12.0/';
    var A = await import(V + 'firebase-app.js'), U = await import(V + 'firebase-auth.js'), S = await import(V + 'firebase-storage.js');
    var fb = A.getApps()[0]; if (!fb) throw new Error('연결 없음');
    var user = U.getAuth(fb).currentUser; if (!user) throw new Error('로그인 없음');
    var st = S.getStorage(fb), dir = S.ref(st, 'mobileTemp/' + user.uid);
    S.listAll(dir).then(function (l) { l.items.forEach(function (it) { if (Date.now() - parseInt(it.name, 10) > 86400000) S.deleteObject(it).catch(function () {}); }); }).catch(function () {});
    var r = S.ref(st, 'mobileTemp/' + user.uid + '/' + Date.now() + '_' + name);
    await S.uploadBytes(r, blob, { contentType: blob.type || 'application/octet-stream', contentDisposition: (inline ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(name) });
    return S.getDownloadURL(r);
  }
  function handle(href, name) {
    if (/^https?:/.test(href)) { api.link(href, name); return; }
    var b = blobs.get(href);
    if (b) { api.blob(b, name); return; }
    fetch(href).then(function (r) { return r.blob(); }).then(function (x) { api.blob(x, name); }).catch(function () { open(clean(name)).msg('파일을 준비하지 못했습니다. 다시 눌러 주세요.'); });
  }

  // 기존 화면들의 「내려받기」 방식(a.download 누르기)을 그대로 받아 줌
  function mine(a) { return a && a.hasAttribute && a.hasAttribute('download') && !a.dataset.swcf && isFile(a.href); }
  var AP = HTMLAnchorElement.prototype, click = AP.click, disp = EventTarget.prototype.dispatchEvent;
  AP.click = function () { if (mine(this)) { handle(this.href, this.download); return; } return click.call(this); };
  AP.dispatchEvent = function (e) { if (e && e.type === 'click' && mine(this)) { handle(this.href, this.download); return true; } return disp.call(this, e); };
  document.addEventListener('click', function (e) { var a = e.target && e.target.closest && e.target.closest('a[download]'); if (mine(a) && !e.defaultPrevented) { e.preventDefault(); handle(a.href, a.download); } });

  // 「빈 창 먼저 열고 나중에 주소 넣기」와 파일 주소로 새 창 열기
  var nativeOpen = window.open;
  window.open = function (url, target, opt) {
    var u = url ? new URL(url, location.href).href : '';
    if (!u || u === 'about:blank') {
      if (!noWindow) return nativeOpen.apply(window, arguments);
      var w = open('파일 여는 중'), html = '';
      var go = function (x) { if (!x) return; var abs = new URL(x, location.href).href; if (/^https?:/.test(abs) && isFile(abs)) api.link(abs, '', w); else if (isFile(abs)) handle(abs, nameOf(abs)); else { if (w.live()) close(); nativeOpen.call(window, abs, '_blank'); } };
      var loc = { get href() { return 'about:blank'; }, set href(x) { go(x); }, assign: go, replace: go };
      var fake = { closed: false, opener: window, focus: function () {}, blur: function () {}, print: function () {}, close: function () { fake.closed = true; if (w.live()) close(); },
        document: { write: function (x) { html += x; }, writeln: function (x) { html += x; }, open: function () {}, close: function () { if (html && w.live()) { w.title('인쇄 화면'); w.msg('인쇄용 화면은 앱에서 열 수 없습니다. 컴퓨터에서 인쇄해 주세요.'); } } } };
      Object.defineProperty(fake, 'location', { get: function () { return loc; }, set: go });
      return fake;
    }
    if (isFile(u)) {
      if (noWindow) { handle(u, nameOf(u)); return null; }
      var r = nativeOpen.apply(window, arguments);
      if (!r) handle(u, nameOf(u));                       // 사파리가 새 창을 막은 경우
      return r;
    }
    return nativeOpen.apply(window, arguments);
  };
})();
