'use strict';
/* ═══════════════════════════════════════════════════════════
   수납 계산 공용 (2026.12.14) — billing.js 와 학생 관리 화면(roster.html)이 같이 씀
   화면 · 저장 없이 계산만 함 (같은 자료를 넣으면 항상 같은 값)

   · 수업 횟수   : 반 수업 요일 − 휴일
   · 횟수제 수강료: 그 달 수업 횟수 × 회당 금액
   · 선생님 배분 : 한 번 낸 수강료를, 그 기간에 선생님별로 수업한 횟수대로 나눔 (전반)
   · 잔여 금액   : 낸 수강료 중 아직 수업하지 않은 횟수만큼 (형제 이월)
   ═══════════════════════════════════════════════════════════ */
(function (root) {
  const DOW = ['일', '월', '화', '수', '목', '금', '토'];
  const D = (s) => new Date(s + 'T00:00:00Z');
  const iso = (t) => t.toISOString().slice(0, 10);
  const addDays = (d, n) => { const t = D(d); t.setUTCDate(t.getUTCDate() + n); return iso(t); };
  const ymOf = (d) => String(d || '').slice(0, 7);
  const addMonths = (ym, n) => { let [y, m] = ym.split('-').map(Number); m += n; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return y + '-' + String(m).padStart(2, '0'); };
  const lastDay = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
  const dueOf = (ym, day) => ym + '-' + String(Math.min(Math.max(1, day), lastDay(ym))).padStart(2, '0');
  const maxD = (a, b) => (a > b ? a : b);
  const minD = (a, b) => (a < b ? a : b);

  // 휴일 묶음: 그 관에 해당하는 휴일 날짜 (관이 비어 있는 휴일은 두 관 모두)
  function holidaySet(settings, branch) {
    const out = new Set();
    ((settings && settings.holidays) || []).forEach((h) => { if (h && h.date && (!h.branch || !branch || h.branch === branch)) out.add(h.date); });
    return out;
  }
  // from~to 사이 수업일: 수업 요일이면서 휴일이 아닌 날
  function sessionDates(from, to, days, holidays) {
    const out = [];
    if (!from || !to || from > to || !days || !days.length) return out;
    const want = new Set(days);
    let d = from, guard = 0;
    while (d <= to && guard++ < 800) { if (want.has(DOW[D(d).getUTCDay()]) && !(holidays && holidays.has(d))) out.push(d); d = addDays(d, 1); }
    return out;
  }
  const calDays = (from, to) => (from && to && from <= to) ? Math.round((D(to) - D(from)) / 86400e3) + 1 : 0;

  // 수강반의 과금 방식 · 회당 금액 (수강반에 따로 적힌 게 있으면 그걸, 없으면 반 설정)
  const modeOf = (e, cls) => (e && e.feeMode) || (cls && cls.feeMode) || 'month';
  const sessionFeeOf = (e, cls) => Number((e && e.sessionFee != null && e.sessionFee !== '') ? e.sessionFee : (cls && cls.sessionFee)) || 0;

  // 횟수제: 그 달(m)에 이 수강반이 수업하는 날 · 금액
  function sessionMonth(e, cls, m, settings, branch) {
    const from = maxD(m + '-01', e.start || m + '-01');
    const to = minD(dueOf(m, 31), e.end || '9999-12-31');
    const dates = sessionDates(from, to, (cls && cls.days) || [], holidaySet(settings, branch || (cls && cls.branch)));
    const unit = sessionFeeOf(e, cls);
    const gross = dates.length * unit;
    const discount = e.discountPct ? Math.round(gross * e.discountPct / 100) : Math.min(gross, Number(e.discount) || 0);
    return { from, to, dates, unit, gross, discount, amount: gross - discount };
  }

  // 청구 하나가 덮는 기간 — 횟수제: 그 달 1일~말일 / 월정액: 납입 기한 ~ 다음 납입 기한 전날
  function chargePeriod(c) {
    if (c.feeMode === 'session') return { start: c.month + '-01', end: dueOf(c.month, 31) };
    const start = c.dueDate;
    const pd = Number(c.payDay) || Number(String(start).slice(8, 10)) || 1;
    return { start, end: addDays(dueOf(addMonths(ymOf(start), 1), pd), -1) };
  }

  // 청구의 수강반에서 전반으로 이어진 수강반들 (A → B → C)
  function chainOf(s, enrollId) {
    const all = (s && s.enrollments) || [];
    const out = []; let cur = all.find((e) => e.id === enrollId);
    let guard = 0;
    while (cur && guard++ < 20) { out.push(cur); const id = cur.id; cur = all.find((e) => e.fromEnrollId === id); }
    return out;
  }

  // 월정액 한 달 수업 횟수: 주당 횟수 × 4 (주3회 → 12회, 주2회 → 8회)
  const monthTotal = (days) => ((days && days.length) || 0) * 4;
  // 실제로 남아 있는 납입액 = 낸 금액 − 형제에게 이월해 준 금액
  const netPaid = (c) => Math.max(0, (Number(c.paid) || 0) - (Number(c.carried) || 0));

  // 환불할 수 있는 돈 = 낸 돈(취소된 납입 빼고) − 이미 환불 · 이월한 돈 (0원 밑으로는 안 내려감)
  function refundable(pays) {
    let paid = 0, back = 0;
    (pays || []).forEach((p) => { if (!p || p.canceled) return; const a = Number(p.amount) || 0; if (p.kind === '환불') back += Math.abs(a); else paid += a; });
    return { paid, back, max: Math.max(0, paid - back) };
  }
  // 반 이름 비교용 (billing.js 의 nk 와 같음)
  const nameKey = (n) => String(n || '').replace(/[\s()-]/g, '').toUpperCase();
  // 같은 반 · 같은 달에 이미 있는 수강료 청구 (취소한 것은 빼고). 반을 안 고른 청구(과외 등)는 견주지 않음
  function sameTuition(charges, classId, className, month) {
    if (!classId && !nameKey(className)) return [];
    return (charges || []).filter((c) => c.item === '수강료' && c.status !== '취소' && c.month === month &&
      (classId && c.classId ? c.classId === classId : nameKey(c.className) === nameKey(className)));
  }

  /* 선생님별 배분
     · 그 기간에 수강반(전반으로 이어진 반 포함)마다 수업한 횟수를 세어 낸 금액(c.paid)을 횟수대로 나눔
     · 수업 요일이 없는 반이 하나라도 있으면 날짜 수(달력 일수)로 나눔
     · 직접 고친 횟수(c.splitManual)가 있으면 그 횟수를 씀
     upTo: 그 날짜까지만 셈 (퇴원일 등) */
  function splitCharge(c, s, classById, settings, upTo) {
    const period = chargePeriod(c);
    const chain = chainOf(s, c.enrollId);
    const segs = [];
    if (!chain.length) {
      const cls = classById(c.classId) || {};
      segs.push({ enrollId: c.enrollId || '', classId: c.classId || '', className: c.className || '', teacherName: cls.teacherName || '', branch: cls.branch || c.branch || '', from: period.start, to: period.end, days: cls.days || [] });
    } else {
      chain.forEach((e) => {
        const cls = classById(e.classId) || {};
        const from = maxD(period.start, e.start || period.start);
        const to = minD(period.end, e.end || period.end);
        if (from > to) return;
        segs.push({ enrollId: e.id, classId: e.classId, className: e.className || cls.name || '', teacherName: cls.teacherName || '', branch: cls.branch || c.branch || '', from, to, days: cls.days || [] });
      });
    }
    if (upTo) segs.forEach((g) => { g.to = minD(g.to, upTo); });
    const live = segs.filter((g) => g.from <= g.to);
    const byDays = live.some((g) => !g.days.length);
    live.forEach((g) => {
      g.dates = byDays ? [] : sessionDates(g.from, g.to, g.days, holidaySet(settings, g.branch));
      g.count = byDays ? calDays(g.from, g.to) : g.dates.length;
    });
    // 월정액: 한 달 = 주당 수업 횟수 × 4회 (주3회 12회 · 주2회 8회). 앞 선생님은 실제 수업한 횟수, 마지막 선생님은 남은 횟수
    let fixed = 0;
    if (c.feeMode !== 'session' && !byDays && live.length) {
      fixed = monthTotal(segs[0].days);
      let left = fixed;
      live.forEach((g, i) => { g.count = i === live.length - 1 ? left : Math.min(g.count, left); left -= g.count; });
    }
    const man = Array.isArray(c.splitManual) ? c.splitManual : null;
    if (man) live.forEach((g) => { const m = man.find((x) => x.enrollId === g.enrollId); if (m) { g.count = Number(m.count) || 0; g.manual = true; } });
    const total = live.reduce((a, g) => a + g.count, 0);
    const teachers = new Set(live.map((g) => g.teacherName || '')).size;
    const paid = netPaid(c);
    let left = paid;
    live.forEach((g, i) => { g.amount = total ? (i === live.length - 1 ? left : Math.round(paid * g.count / total)) : (i === 0 ? paid : 0); left -= g.amount; });
    return { period, segs: live, total, fixed, byDays, paid, teachers, unit: byDays ? '일' : '회' };
  }

  // 잔여 금액 = 낸 금액 × 남은 횟수 ÷ 전체 횟수 (10원 미만 버림) − 이미 이월해 준 금액
  function remainAmount(c, total, used) {
    const paid = Number(c.paid) || 0; const remain = Math.max(0, total - used);
    const a = total > 0 ? Math.floor(paid * remain / total / 10) * 10 : 0;
    return Math.max(0, a - (Number(c.carried) || 0));
  }
  /* 잔여 금액 (형제 이월 · 환불 계산용): 기준일(asOf) 뒤로 남은 수업 횟수만큼
     · 전체 횟수 = 그 기간에 그 반이 끝까지 수업했을 때의 횟수 (퇴원으로 끊긴 날짜는 무시)
     · 쓴 횟수   = 기준일까지 수업한 횟수 */
  function remainOf(c, s, classById, settings, asOf) {
    const period = chargePeriod(c);
    const paid = Number(c.paid) || 0;
    if (!paid || asOf > period.end) return { period, total: 0, used: 0, remain: 0, amount: 0, unit: '회' };
    const chain = chainOf(s, c.enrollId);
    const last = chain[chain.length - 1];
    const cls = classById(last ? last.classId : c.classId) || {};
    const days = cls.days || [];
    const hs = holidaySet(settings, cls.branch || c.branch);
    const byDays = !days.length;
    const cnt = (a, b) => (byDays ? calDays(a, b) : sessionDates(a, b, days, hs).length);
    const start = c.feeMode === 'session' ? maxD(period.start, (chain[0] && chain[0].start) || period.start) : period.start;
    let total = cnt(start, period.end);
    let used = asOf < start ? 0 : cnt(start, minD(asOf, period.end));
    // 월정액: 전체는 주당 횟수 × 4회로 고정 (주3회 12회 · 주2회 8회)
    if (c.feeMode !== 'session' && !byDays) { total = monthTotal(days); used = Math.min(used, total); }
    const remain = Math.max(0, total - used);
    return { period, total, used, remain, amount: remainAmount(c, total, used), unit: byDays ? '일' : '회', mode: c.feeMode === 'session' ? 'session' : 'month' };
  }

  const api = { DOW, addDays, addMonths, ymOf, dueOf, lastDay, holidaySet, sessionDates, calDays, modeOf, sessionFeeOf, sessionMonth, chargePeriod, chainOf, splitCharge, remainOf, remainAmount, monthTotal, netPaid, refundable, sameTuition };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BLC = api;
})(typeof window !== 'undefined' ? window : globalThis);
