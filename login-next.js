/* ═══════════════════════════════════════════════════════════
   로그인한 뒤 원래 보려던 화면으로 돌아가기 — 2027.01.01
   · 쓰는 곳: login.html · signup.html (카카오 · 네이버는 바깥 화면에 다녀오므로 잠깐 적어 둠)
   · 학원 보고서(report.html)만 받음. 바깥 주소(//, http:, 역슬래시)나 다른 화면은 받지 않음
   ═══════════════════════════════════════════════════════════ */
(function () {
  const KEY = 'swcLoginNext', KEEP = 10 * 60 * 1000;
  const PAGES = ['report'];
  function clean(raw) {
    const v = String(raw || '');
    if (!v || /[\\\u0000-\u0020]/.test(v) || /^\/\//.test(v)) return '';
    try {
      const u = new URL(v, location.origin + '/');
      if (u.origin !== location.origin) return '';
      const page = u.pathname.replace(/^\//, '').replace(/\.html$/, '');
      return PAGES.includes(page) ? '/' + page + '.html' + u.search + u.hash : '';
    } catch (e) { return ''; }
  }
  window.swcLoginNext = {
    clean,
    // 로그인 화면을 열 때: 주소에 돌아갈 화면이 있으면 적고, 없으면 예전 것을 지움
    keep() {
      const n = clean(new URLSearchParams(location.search).get('next'));
      try { if (n) sessionStorage.setItem(KEY, JSON.stringify({ n, at: Date.now() })); else sessionStorage.removeItem(KEY); } catch (e) {}
    },
    // 로그인한 뒤: 돌아갈 화면 (한 번 쓰면 지움, 10분이 지나면 안 씀)
    take() {
      let n = clean(new URLSearchParams(location.search).get('next'));
      try {
        const r = JSON.parse(sessionStorage.getItem(KEY) || 'null'); sessionStorage.removeItem(KEY);
        if (!n && r && Date.now() - r.at < KEEP) n = clean(r.n);
      } catch (e) {}
      return n;
    },
  };
})();
