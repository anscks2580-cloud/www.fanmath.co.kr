/* ═══════════════════════════════════════════════════════════
   설명회 날짜가 지났는지 보기 — 2027.01.01
   · 쓰는 곳: index.html(첫 화면 배너) · seminar.html(신청 화면) · admin.html(설명회 설정)
   · 관리부가 넣은 일시는 「12월 23일(수) 오후 6시」 같은 글자라 해가 없음
     → 설정을 저장한 날(없으면 오늘)에서 가장 가까운 해로 봄
   · 설명회 날이 다 지나야(다음 날 0시, 한국 시각) 지난 것으로 봄. 못 읽는 글자면 지나지 않은 것으로 봄
   ═══════════════════════════════════════════════════════════ */
(function () {
  const DAY = 86400000, KST = 9 * 3600000;
  const toMs = (v) => { if (!v) return 0; if (typeof v.toDate === 'function') v = v.toDate(); else if (typeof v.seconds === 'number') return v.seconds * 1000; const t = +new Date(v); return isNaN(t) ? 0 : t; };
  const dayNo = (y, m, d) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? x.getTime() / DAY : null; };
  // 글자 → 설명회 마지막 날 (1970년부터 센 날 수). 못 읽으면 null
  function lastDay(when, savedAt, now) {
    const s = String(when == null ? '' : when);
    const nowMs = now ? toMs(now) : Date.now(), saved = toMs(savedAt);
    const ref = Math.floor(((saved || nowMs) + KST) / DAY), refY = new Date(ref * DAY).getUTCFullYear();
    const hits = []; let year = 0;
    const add = (y, m, d, w) => {
      if (y) { year = +y < 100 ? 2000 + +y : +y; }
      m = +m; d = +d;
      if (year) { const n = dayNo(year, m, d); if (n != null) hits.push(n); return; }
      const c = [refY - 1, refY, refY + 1].map((yy) => dayNo(yy, m, d)).filter((n) => n != null);
      if (!c.length) return;
      let best = c.reduce((a, b) => (Math.abs(b - ref) < Math.abs(a - ref) ? b : a));
      // 저장한 날을 모르면 요일이 맞는 해를 먼저 봄 (12월 23일(수) = 2026년)
      if (!saved && w) { const k = '일월화수목금토'.indexOf(w), hit = c.find((n) => new Date(n * DAY).getUTCDay() === k); if (hit != null) best = hit; }
      hits.push(best);
    };
    let m, any = false;
    const ko = /(?:(\d{4}|\d{2})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일?\s*(?:\(\s*([일월화수목금토])[^)]*\))?(?:\s*[~\-–∼·,]\s*(\d{1,2})\s*일)?/g;
    while ((m = ko.exec(s))) { any = true; add(m[1], m[2], m[3], m[4]); if (m[5]) add('', m[2], m[5], ''); }
    if (!any) { const iso = /(\d{4})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})/g; while ((m = iso.exec(s))) { any = true; add(m[1], m[2], m[3], ''); } }
    if (!any) { const sl = /(?:^|[^\d./-])(\d{1,2})\s*[./]\s*(\d{1,2})\.?\s*\(\s*([일월화수목금토])[^)]*\)/g; while ((m = sl.exec(s))) add('', m[1], m[2], m[3]); }
    return hits.length ? Math.max(...hits) : null;
  }
  window.swcSeminarEnded = function (when, savedAt, now) {
    const d = lastDay(when, savedAt, now); if (d == null) return false;
    return Math.floor(((now ? toMs(now) : Date.now()) + KST) / DAY) > d;
  };
})();
