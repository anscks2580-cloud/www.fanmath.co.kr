'use strict';
/* ═══════════════════════════════════════════════════════════
   전체 메뉴 첫 화면 — 「오늘 확인할 일」 (2026.12.22)
   - 메뉴판 자체는 nav.js(BOARD)가 그림. 여기서는 오른쪽 숫자만 채움 (읽기 전용)
   - 평촌관 · 산본관 따로 집계, 계산 기준은 일일종합현황(desk/today.html) · 오늘 현황(home.js)과 같음
   - 그 계정이 볼 수 없는 메뉴의 줄은 안 나옴 · 한 항목을 못 불러오면 그 칸만 「-」
   ═══════════════════════════════════════════════════════════ */
(function () {
  const $ = (id) => document.getElementById(id);
  const DOW = '일월화수목금토';
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const br = (b) => (String(b || '').includes('산본') ? 1 : 0);   // 0 평촌관 · 1 산본관
  const count = (list, fn) => { const o = [0, 0]; list.forEach((x) => { o[br(fn ? fn(x) : x.branch)]++; }); return o; };
  const rows = async (q) => { const a = []; (await getDocs(q)).forEach((d) => a.push({ id: d.id, ...d.data() })); return a; };
  const daysOf = (s) => (Array.isArray(s.days) ? s.days.map(String) : [...String(s.days || '')]);
  const active = () => studentsCache.filter((s) => s.status !== '퇴원');
  // 지난주 주차 이름 (선생님 페이지 · home.js 와 같은 계산)
  function lastWeekKey(d) {
    const m = new Date(d); m.setHours(0, 0, 0, 0); m.setDate(m.getDate() - ((m.getDay() + 6) % 7) - 7);
    const start = new Date(m.getFullYear(), 0, 1);
    return `${m.getFullYear()}-W${pad(Math.ceil(((m - start) / 86400000 + start.getDay() + 1) / 7))}`;
  }
  const isWeeklyTarget = (s) => { const g = String(s.grade || '').trim(); return !(g.startsWith('고') || /N수|재수|졸업/.test(g)) && !/과외/.test(String(s.classGroup || '')); };

  const TODO = [
    ['signups', '가입 승인', async () => count(await rows(query(collection(db, 'signups'), where('status', '==', 'pending'))))],
    ['consult', '새 상담 (최근 7일)', async () => {
      const from = new Date(); from.setDate(from.getDate() - 6); from.setHours(0, 0, 0, 0);
      return count((await rows(query(collection(db, 'consultForms'), where('createdAt', '>=', Timestamp.fromDate(from))))).filter((c) => c.hidden !== true && c.stage !== 'consultation_completed'));
    }],
    ['absences', '결석 사유서 확인', async () => count((await window.absLoad()).filter(window.absIsPending))],
    ['videoenroll', '영상강의 이상 알림', async () => count(await rows(query(collection(db, 'videoAlerts'), where('status', '==', 'new'))))],
    ['homeworklog', '오늘 숙제 미입력 반', async () => {
      const now = new Date(), t = ymd(now), dow = DOW[now.getDay()];
      const [ev, hw] = await Promise.all([rows(collection(db, 'scheduleEvents')), rows(query(collection(db, 'homeworkLogs'), where('date', '==', t)))]);
      window.swcOff.setEvents(ev);
      const need = new Map();
      active().filter((s) => s.classGroup && !/과외/.test(s.classGroup) && daysOf(s).includes(dow) && !window.swcOff.isOff(t, br(s.branch) ? '산본관' : '평촌관'))
        .forEach((s) => need.set(br(s.branch) + '|' + s.classGroup, s));
      const done = new Set(hw.map((h) => br(typeof hlLogBranch === 'function' ? hlLogBranch(h) : h.branch) + '|' + h.classGroup));
      return count([...need].filter(([k]) => !done.has(k)).map(([, s]) => s));
    }],
    ['weekly', '성취도 미제출 (명)', async () => {
      const done = new Set((await rows(query(collection(db, 'weeklyReports'), where('weekKey', '==', lastWeekKey(new Date()))))).map((r) => r.teacherUid + '|' + r.studentId));
      return count(active().filter((s) => s.teacherUid && isWeeklyTarget(s) && !done.has(s.teacherUid + '|' + s.id)));
    }],
    ['phoneconsult', '전화상담 답 기다림', async () => count((await rows(collection(db, 'phoneConsults'))).filter((c) => pcsStatus(c).k === 'wait'))],
    // 요청이 있을 때만 보이는 줄 (처리는 오늘 현황의 「계정 삭제 요청」 카드에서)
    ['home', '계정 삭제 요청', async () => count(await rows(query(collection(db, 'accountDeletionRequests'), where('status', '==', '요청')))), true, 'student'],
  ];

  const val = {};
  let loadedAt = 0, busy = false;
  function paint() {
    const el = $('bdTodo'); if (!el) return;
    el.innerHTML = TODO.filter(([id, , , onlyIf, grp]) => (grp ? window.adminGroupVisible(grp) : window.adminMenuVisible(id)) && (!onlyIf || (val[id] && val[id][0] + val[id][1] > 0)))
      .map(([id, label]) => { const v = val[id]; const td = (n) => `<td class="${v && n ? 'v' : ''}">${v === undefined ? '' : v ? n : '-'}</td>`;
        return `<tr><td><button type="button" data-open="${id}">${label}</button></td>${td(v && v[0])}${td(v && v[1])}</tr>`; }).join('');
  }
  async function load(force) {
    if (busy || !window.__adminReady) return;
    if (!force && Date.now() - loadedAt < 60 * 1000) return;
    busy = true;
    await Promise.all(TODO.map(async ([id, , fn]) => {
      try { val[id] = await fn(); } catch (e) { val[id] = null; console.warn('[확인할 일]', id, e); }
    }));
    busy = false; loadedAt = Date.now(); paint();
    const n = new Date(), at = $('bdTodoAt'); if (at) at.textContent = `${n.getHours()}시 ${pad(n.getMinutes())}분 기준`;
  }
  const shown = () => $('tab-board')?.classList.contains('active');
  window.initBoardTab = function () {
    if (window.__adminReady && Date.now() - loadedAt >= 60 * 1000 && typeof window.ocRefresh === 'function') window.ocRefresh();
    load(false);
  };
  window.addEventListener('admin:profile', paint);
  window.addEventListener('admin:ready', () => { if (shown()) load(true); });
  window.addEventListener('swc-fresh', () => { if (shown()) load(false); });
  setInterval(() => { if (shown() && !document.hidden) load(false); }, 5 * 60 * 1000);
  if (window.currentAdmin) paint();
  if (window.__adminReady && shown()) load(true);
})();
