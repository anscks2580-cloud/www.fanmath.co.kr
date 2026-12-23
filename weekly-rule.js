/* ═══════════════════════════════════════════════════════════
   주간성취도 작성 기간 규칙 (2026.12.21) — 선생님 · 관리자 · 원장 · 업무시스템 화면 공용
   · 2026-12-28(월)부터 모든 선생님: 월요일 = 작성 + 수정, 화요일 = 수정만, 수~일 = 잠금
   · 2026-12-21(월) 주간만 예외: 박예지 · 장미현 = 작성 · 수정 모두 잠금, 그 외(신민훈 · 김영진 등) = 금요일까지 작성 + 수정
   · 대상 주차는 항상 「지난주(월~일)」 하나 — 주차를 고를 수 없음
   · (2026.12.22) 월요일이 쉬는 날(공휴일 · 휴원일)이면 그 주의 첫 근무일에 작성, 그다음 근무일에 수정만 — 쉬는 날 달력(off-days.js)을 따름
     off-days.js 를 먼저 불러온 화면에서만 적용되고, 없으면 예전처럼 월 · 화. 놓친 주를 대신 열어 주지는 않음
   · 사정상 미루는 주는 관리자 「학원 일정」의 「주간성취도 연기」를 따름 — 원래 작성일부터 새 마감일까지 작성, 다음 근무일에 수정만 (off-days.js)
   날짜는 기기 설정과 상관없이 한국 시간 기준
   ═══════════════════════════════════════════════════════════ */
(function () {
  var START = '2026-12-28';
  var BLOCKED = ['박예지', '장미현'];
  function kst(now) {
    var k = new Date((now || new Date()).getTime() + 9 * 3600000);
    return { ymd: k.toISOString().slice(0, 10), dow: k.getUTCDay() };   // 0=일 1=월
  }
  // 결과: phase(write 작성+수정 / edit 수정만 / closed 잠금), canWrite, canEdit, due(짧은 마감 문구), level(할 일 색), msg(선생님 안내)
  window.swcWeeklyRule = function (teacherName, now, branch) {
    var t = kst(now), w = t.dow, name = String(teacherName || '').replace(/\s/g, '');
    var r = function (phase, due, level, msg) { return { phase: phase, canWrite: phase === 'write', canEdit: phase !== 'closed', due: due, level: level, msg: msg }; };
    var next = '작성은 매주 월요일, 수정은 화요일까지 할 수 있습니다.';
    if (t.ymd < START) {
      if (BLOCKED.some(function (b) { return name.indexOf(b) === 0; })) return r('closed', '이번 주는 작성 없음', 'soon', '이번 주는 주간성취도를 작성하지 않습니다. 12월 28일(월)부터 ' + next);
      if (w >= 1 && w <= 5) return r('write', w === 5 ? '오늘 마감' : '금요일까지', w === 5 ? 'due' : 'soon', '이번 주는 금요일까지 작성 · 수정할 수 있습니다. 12월 28일(월)부터는 ' + next);
      return r('closed', '마감 지남', 'overdue', '이번 주 작성이 마감되었습니다. 12월 28일(월)부터 ' + next);
    }
    // 쉬는 날 달력이 있으면 이번 주 작성일 · 수정일을 거기서 받음 (월요일이 쉬면 뒤로 밀림)
    var off = window.swcOff, DN = ['일', '월', '화', '수', '목', '금', '토'];
    if (off) {
      var mon = off.mondayOf(t.ymd), d = off.weeklyDays(mon, branch, teacherName);
      if (d.moved) {
        var wn = d.write ? DN[off.dowOf(d.write)] + '요일' : '', en = d.edit ? DN[off.dowOf(d.edit)] + '요일' : '';
        var why = d.delayed ? '이번 주는 작성이 연기되어 ' : '이번 주는 월요일이 쉬는 날이라 ';
        var out;
        if (!d.write) out = r('closed', '이번 주는 작성 없음', 'soon', '이번 주는 평일이 모두 쉬는 날이라 주간성취도를 작성하지 않습니다.');
        else if (d.delayed && t.ymd < d.from) out = r('closed', DN[off.dowOf(d.from)] + '요일부터 작성', 'soon', why + off.md(d.from) + '부터 ' + off.md(d.write) + '까지 작성합니다.');
        else if (d.delayed && t.ymd >= d.from && t.ymd < d.write) out = r('write', wn + '까지', 'soon', why + wn + '까지 작성 · 수정할 수 있습니다.' + (en ? ' 그 뒤 ' + en + '까지는 수정만 됩니다.' : ''));
        else if (d.delayed && t.ymd === d.write) out = r('write', '오늘 마감', 'due', why + '오늘(' + wn + ')까지 작성할 수 있습니다.' + (en ? ' 작성한 내용은 ' + en + '까지 수정할 수 있습니다.' : ''));
        else if (d.delayed && d.edit && t.ymd > d.write && t.ymd < d.edit) out = r('edit', '작성 마감 · ' + en + '까지 수정만', 'overdue', '작성은 마감되었습니다. 작성한 내용은 ' + en + '까지 수정할 수 있습니다. 아래 제출 이력에서 「수정」을 누르세요.');
        else if (t.ymd < d.write) out = r('closed', wn + ' 작성', 'soon', why + wn + '에 작성합니다.' + (en ? ' 수정은 ' + en + '까지 할 수 있습니다.' : ''));
        else if (t.ymd === d.write) out = r('write', '오늘 마감', 'due', why + '오늘(' + wn + ')만 작성할 수 있습니다.' + (en ? ' 작성한 내용은 ' + en + '까지 수정할 수 있습니다.' : ''));
        else if (d.edit && t.ymd === d.edit) out = r('edit', '작성 마감 · 오늘까지 수정만', 'overdue', '작성은 마감되었습니다. ' + wn + '에 작성한 내용은 오늘(' + en + ')까지 수정할 수 있습니다. 아래 제출 이력에서 「수정」을 누르세요.');
        else out = r('closed', '마감 지남', 'overdue', '지금은 작성 · 수정 기간이 아닙니다. ' + next);
        out.moved = true; out.writeDay = d.write; out.editDay = d.edit;
        return out;
      }
    }
    if (w === 1) return r('write', '오늘 마감', 'due', '오늘(월요일)만 작성할 수 있습니다. 작성한 내용은 내일(화요일)까지 수정할 수 있습니다.');
    if (w === 2) return r('edit', '작성 마감 · 오늘까지 수정만', 'overdue', '작성은 마감되었습니다. 어제 작성한 내용은 오늘(화요일)까지 수정할 수 있습니다. 아래 제출 이력에서 「수정」을 누르세요.');
    return r('closed', '마감 지남', 'overdue', '지금은 작성 · 수정 기간이 아닙니다. ' + next);
  };
  // 「지난주」 월요일(mon) 기준 작성 마감일까지 더할 날 수: 새 규칙 = 다음 월요일(7), 예전 = 다음 주 금요일(11)
  window.swcWeeklyDueDays = function (mon, branch, teacherName) {
    var n = new Date(mon); n.setDate(n.getDate() + 7);
    var s = n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0');
    if (s < START) return 11;
    // 작성하는 주의 월요일이 쉬는 날이거나 연기된 주면 작성일이 밀린 만큼 더함
    var off = window.swcOff;
    if (off) { var d = off.weeklyDays(s, branch, teacherName); if (d.write && d.moved) return 7 + off.dowOf(d.write) - 1; }
    return 7;
  };
})();
