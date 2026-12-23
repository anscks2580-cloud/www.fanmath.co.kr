/* ═══════════════════════════════════════════════════════════
   쉬는 날 달력 (2026.12.22) — 선생님 · 관리자 · 원장 · 업무시스템 화면 공용
   · 쉬는 날 = 공휴일(아래 목록, 매년 말 다음 해 것을 한 번 추가) + 관리자 「학원 일정」에서 종류 「휴무」로 등록한 휴원일
     - 휴원일 대상이 「전체」면 두 관 모두, 「평촌관」 · 「산본관」이면 그 관만 쉬는 날
     - 특정 선생님만 고른 휴무(개인 휴무)는 학원 쉬는 날로 보지 않음
   · 이 달력을 따라 움직이는 기한
     - 주간 성취도 : 월요일이 쉬면 그 주의 첫 근무일에 작성, 다음 근무일에 수정만
                     사정상 미루는 주는 「학원 일정」에 종류 「주간성취도 연기」로 새 마감일을 올리면 그날까지 작성, 다음 근무일에 수정만
                     (대상 전체 · 관 · 선생님 지정, 같은 주 토요일까지. 지난 주를 다시 열어 주지는 않음)
     - 토요 추가클리닉 : 목요일부터 작성, 금요일 밤 10시에 닫힘(안내는 금요일 오후 6시)
                         금요일이 쉬면 수요일부터 · 목요일에 닫힘, 토요일이 쉬면 「이번 주 토요클리닉 없음」
   · 서버 함수 저장소(songmath-functions/functions/offDaysCore.js)에 이 파일을 그대로 복사해 씀 — 고치면 두 곳을 똑같이 맞출 것
     (공휴일 목록을 다음 해 것으로 늘릴 때도 마찬가지)
   날짜는 'YYYY-MM-DD' 글자, 기기 설정과 상관없이 한국 시간 기준
   ═══════════════════════════════════════════════════════════ */
(function () {
  var KR = {
    // 2026
    '2026-01-01': '신정', '2026-02-16': '설날 연휴', '2026-02-17': '설날', '2026-02-18': '설날 연휴',
    '2026-03-01': '삼일절', '2026-03-02': '대체공휴일(삼일절)', '2026-05-01': '노동절', '2026-05-05': '어린이날',
    '2026-05-24': '부처님오신날', '2026-05-25': '대체공휴일(부처님오신날)', '2026-06-03': '지방선거일',
    '2026-06-06': '현충일', '2026-08-15': '광복절', '2026-08-17': '대체공휴일(광복절)',
    '2026-09-24': '추석 연휴', '2026-09-25': '추석', '2026-09-26': '추석 연휴',
    '2026-10-03': '개천절', '2026-10-05': '대체공휴일(개천절)', '2026-10-09': '한글날', '2026-12-25': '크리스마스',
    // 2027
    '2027-01-01': '신정', '2027-02-06': '설날 연휴', '2027-02-07': '설날', '2027-02-08': '설날 연휴', '2027-02-09': '대체공휴일(설날)',
    '2027-03-01': '삼일절', '2027-05-01': '노동절', '2027-05-03': '대체공휴일(노동절)', '2027-05-05': '어린이날',
    '2027-05-13': '부처님오신날', '2027-06-06': '현충일', '2027-07-17': '제헌절', '2027-07-19': '대체공휴일(제헌절)',
    '2027-08-15': '광복절', '2027-08-16': '대체공휴일(광복절)',
    '2027-09-14': '추석 연휴', '2027-09-15': '추석', '2027-09-16': '추석 연휴',
    '2027-10-03': '개천절', '2027-10-04': '대체공휴일(개천절)', '2027-10-09': '한글날', '2027-10-11': '대체공휴일(한글날)',
    '2027-12-25': '크리스마스', '2027-12-27': '대체공휴일(크리스마스)'
  };
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  var events = [];      // 학원 일정 가운데 종류 「휴무」 · 대상 전체 또는 관
  var DELAY_TYPE = '주간성취도 연기';
  var delays = [];      // 학원 일정 가운데 종류 「주간성취도 연기」 — 새 작성 마감일
  var loaded = false;   // 휴원일을 한 번이라도 불러왔는지 (못 불러와도 공휴일만으로 계산)

  function toUtc(ymd) { var p = String(ymd).split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function addDays(ymd, n) { return new Date(toUtc(ymd) + n * 86400000).toISOString().slice(0, 10); }
  function dowOf(ymd) { return new Date(toUtc(ymd)).getUTCDay(); }   // 0=일 … 6=토
  function today(now) { return new Date((now || new Date()).getTime() + 9 * 3600000).toISOString().slice(0, 10); }
  function kstHour(now) { return new Date((now || new Date()).getTime() + 9 * 3600000).getUTCHours(); }
  function mondayOf(ymd) { return addDays(ymd, -((dowOf(ymd) + 6) % 7)); }
  function md(ymd) { var p = String(ymd).split('-'); return (+p[1]) + '/' + (+p[2]) + '(' + DOW[dowOf(ymd)] + ')'; }
  function bare(s) { return String(s || '').replace(/\s/g, ''); }
  function brOf(b) { b = String(b || ''); return b.indexOf('산본') >= 0 ? '산본관' : b.indexOf('평촌') >= 0 ? '평촌관' : ''; }

  // 학원 일정(scheduleEvents) 문서 목록을 넘기면 휴원일과 주간성취도 연기를 골라 둠
  function setEvents(list) {
    events = (list || []).filter(function (e) { return e && e.type === '휴무' && e.start && (e.target || 'all') !== 'teachers'; })
      .map(function (e) { return { start: e.start, end: e.end || e.start, title: e.title || '휴원', branch: (e.target === 'branch') ? brOf(e.branch) : '' }; });
    delays = (list || []).filter(function (e) { return e && e.type === DELAY_TYPE && e.start; })
      .map(function (e) { return { ymd: e.start, target: e.target || 'all', branch: brOf(e.branch), names: (e.teacherNames || []).map(bare) }; });
    loaded = true;
  }
  // 그 날이 쉬는 날이면 이름(공휴일 이름 · 휴원일 제목), 아니면 ''
  //   branch: '평촌관' | '산본관' | 그 밖(공통 · 빈 값) — 공통은 두 관이 모두 쉬는 날만 쉬는 날로 봄
  function offName(ymd, branch) {
    if (KR[ymd]) return KR[ymd];
    var br = brOf(branch), hit = { '평촌관': '', '산본관': '' }, all = '';
    for (var i = 0; i < events.length; i++) {
      var e = events[i];
      if (e.start > ymd || e.end < ymd) continue;
      if (!e.branch) all = all || e.title; else hit[e.branch] = hit[e.branch] || e.title;
    }
    if (all) return all;
    if (br) return hit[br] || '';
    return (hit['평촌관'] && hit['산본관']) ? hit['평촌관'] : '';
  }
  function isOff(ymd, branch) { return !!offName(ymd, branch); }
  // 근무일 = 일요일이 아니고 쉬는 날이 아닌 날
  function isWork(ymd, branch) { return dowOf(ymd) !== 0 && !isOff(ymd, branch); }
  function nextWork(ymd, branch, includeSelf) { var d = includeSelf ? ymd : addDays(ymd, 1); for (var i = 0; i < 30 && !isWork(d, branch); i++) d = addDays(d, 1); return d; }
  function prevWork(ymd, branch, includeSelf) { var d = includeSelf ? ymd : addDays(ymd, -1); for (var i = 0; i < 30 && !isWork(d, branch); i++) d = addDays(d, -1); return d; }

  // ── 주간 성취도: 그 주(월요일 mon)의 작성일 · 수정만 되는 날 ──
  //   월요일이 근무일이면 월 작성 · 화 수정. 월요일이 쉬면 그 주 화~금 가운데 첫 근무일에 작성, 그다음 근무일(토요일까지)에 수정만
  //   (그 주 월~금이 모두 쉬면 작성일 없음 — 놓친 주는 대신 열어 주지 않음)
  function weeklyBase(mon, branch) {
    var write = '', edit = '';
    for (var i = 0; i < 5; i++) { var d = addDays(mon, i); if (!isOff(d, branch)) { write = d; break; } }
    if (write) { for (var j = 1; j < 6; j++) { var e = addDays(write, j); if (e > addDays(mon, 5)) break; if (isWork(e, branch)) { edit = e; break; } } }
    return { from: write, write: write, edit: edit, moved: write !== mon };
  }
  // 위 날짜에 「주간성취도 연기」를 더한 것. from ~ write 동안 작성, edit 에는 수정만
  //   teacher: 선생님 이름(없으면 선생님을 지정한 연기는 보지 않음). branch 가 공통 · 빈 값이면 어느 관의 연기든 적용
  function weeklyDays(mon, branch, teacher) {
    var b = weeklyBase(mon, branch), last = '', sat = addDays(mon, 5), br = brOf(branch), who = bare(teacher);
    delays.forEach(function (d) {
      if (d.ymd < mon || d.ymd > sat || d.ymd <= last) return;
      if (d.target === 'teachers' ? !(who && d.names.indexOf(who) >= 0) : d.target === 'branch' && br && d.branch !== br) return;
      last = d.ymd;
    });
    if (!last || last <= b.write) return b;
    var edit = '';
    for (var e = addDays(last, 1); e <= sat; e = addDays(e, 1)) { if (isWork(e, branch)) { edit = e; break; } }
    return { from: b.write || last, write: last, edit: edit, moved: true, delayed: true };
  }

  // ── 토요 추가클리닉: 그 주 토요일(sat)의 작성 기간 ──
  //   결과 { none: 토요일이 쉬는 날, open: 작성 시작일, close: 닫히는 날(밤 10시), dueLabel: 선생님께 보이는 마감 안내, state: 'before' | 'open' | 'closed' | 'none' }
  function clinicWindow(sat, branch, now) {
    if (isOff(sat, branch)) return { none: true, state: 'none', open: '', close: '', dueLabel: '이번 주 토요클리닉 없음' };
    var fri = addDays(sat, -1), friOff = isOff(fri, branch);
    var open = addDays(sat, friOff ? -3 : -2), close = addDays(sat, friOff ? -2 : -1);
    var t = today(now), h = kstHour(now);
    var state = t < open ? 'before' : (t < close || (t === close && h < 22)) ? 'open' : 'closed';
    return { none: false, state: state, open: open, close: close, moved: friOff, dueLabel: md(close) + ' 오후 6시까지' };
  }

  var api = {
    KR: KR, setEvents: setEvents, loaded: function () { return loaded; },
    offName: offName, isOff: isOff, isWork: isWork, nextWork: nextWork, prevWork: prevWork,
    DELAY_TYPE: DELAY_TYPE, weeklyBase: weeklyBase, weeklyDays: weeklyDays, clinicWindow: clinicWindow,
    addDays: addDays, dowOf: dowOf, today: today, mondayOf: mondayOf, md: md, branchOf: brOf
  };
  if (typeof window !== 'undefined') window.swcOff = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;   // 서버 함수에서 같은 파일을 그대로 씀
})();
