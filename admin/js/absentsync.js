'use strict';
/* ═══════════════════════════════════════════════════════════
   결석 현황 자동 연동 (출결 체크 → 일일 업무보고 → 주간 업무일지)
   - 결석 판단 근거 (관별 · 날짜별)
       1) 출결 체크 저장본: dailyDrafts/att_{관}_{날짜}, att_all_{날짜}
          (출결 체크에서 결석·사유를 바꾸면 att_{학생 관}_{날짜}에 자동 저장 — attendance.js)
       2) 지금 화면에서 바꾼 출결 (같은 날짜를 보고 있을 때)
       3) 결석 사유서 absences (학부모 앱 제출 · 관리부 전화 접수) — 사유서가 있으면 결석
   - 학부모 앱으로 제출된 사유서는 verified(관리부 사실 확인)가 될 때까지 경고 표시
   - 결과 형식 (일일 업무보고 「출결 현황(결석자)」 칸)
       송문찬T
       김근우 - 병결
   모든 파일은 같은 전역 범위를 공유합니다 (db, studentsCache, absMapFor 등)
   ═══════════════════════════════════════════════════════════ */
const ABS_DOW = ['일', '월', '화', '수', '목', '금', '토'];
const absSyncEsc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function absTeacherLabel(n) {
  const t = String(n || '').trim();
  if (!t) return '담당 미지정';
  return /[Tt]$/.test(t) ? t.replace(/t$/, 'T') : t + 'T';
}
// 결석 사유서 → 출결 · 보고서용 사유 (예: 질병·병원 / 질병·병원(감기))
//   전화 접수의 detail 은 학원에서만 보는 통화 내용 메모라 붙이지 않음
function absReasonText(a) {
  if (!a) return '';
  const r = String(a.reason || '').trim();
  const d = a.source === 'phone' ? '' : String(a.detail || '').replace(/\s+/g, ' ').trim();
  if (!d) return r || '사유서';
  const short = d.length > 20 ? d.slice(0, 20) + '…' : d;
  return r ? `${r}(${short})` : short;
}
// 학부모가 앱으로 낸 사유서인데 관리부가 아직 사실 확인 안 함
const absNeedsCheck = (a) => !!a && a.source !== 'phone' && !a.verified;

// 출결 현황 선생님 나열 순서 (2026.12.16) — 목록에 없는 선생님은 뒤에 가나다순, 담당 미지정은 맨 끝
const ABS_TEACHER_ORDER = ['송우찬T', '송문찬T', '조현주T', '장미현T', '신민훈T', '김영진T', '박예지T', '공민정T'];
function absTeacherCmp(a, b) {
  const rank = (t) => { if (t === '담당 미지정') return 9999; const i = ABS_TEACHER_ORDER.indexOf(String(t).replace(/\s+/g, '')); return i < 0 ? 999 : i; };
  return (rank(a) - rank(b)) || String(a).localeCompare(String(b), 'ko');
}

// 관·날짜의 결석 학생 목록
//  → [{ sid, name, grade, cls, teacher, reason, abs(사유서|null), warn(학부모 입력·미확인) }]
window.absentBuild = async function (branch, dateStr) {
  if ((typeof studentsCache === 'undefined' || !studentsCache.length) && typeof loadStudents === 'function') {
    try { await loadStudents(); } catch (e) {}
  }
  if (typeof absLoad === 'function') { try { await absLoad(); } catch (e) {} }
  const dayName = ABS_DOW[new Date(dateStr + 'T00:00:00').getDay()];
  const status = {}, reasons = {};
  try {
    const [all, br] = await Promise.all([
      getDoc(doc(db, 'dailyDrafts', `att_all_${dateStr}`)),
      getDoc(doc(db, 'dailyDrafts', `att_${branch}_${dateStr}`)),
    ]);
    [all, br].forEach((s) => {
      if (!s.exists()) return;
      const d = s.data();
      Object.assign(status, d.status || {});
      Object.entries(d.reasons || {}).forEach(([k, v]) => { if (String(v || '').trim()) reasons[k] = v; });
    });
  } catch (e) { console.warn('출결 저장본 불러오기 실패', e); }
  // 지금 출결 화면에서 같은 날짜를 보고 있으면, 손댄 학생은 화면 상태가 최신
  try {
    if (typeof attCurrentDate !== 'undefined' && toLocalDateStr(attCurrentDate) === dateStr) {
      (window.attTouched || new Set()).forEach((uid) => { if (attStatus[uid]) status[uid] = attStatus[uid]; });
      Object.entries((attReasons || {})[dateStr] || {}).forEach(([k, v]) => { if (String(v || '').trim()) reasons[k] = v; });
    }
  } catch (e) {}
  // (2026.12.05) 등원 기록(앱 코드 · 얼굴 · 수동 — attendance)도 근거로 씀
  //   그날 이 관에 등원 기록이 하나라도 있으면(=등원 체크를 쓴 날), 수업 요일인데 등원 기록이 없는 학생은 결석(등원 기록 없음)
  //   · 출결 체크에서 직접 출석으로 바꾼 학생 · 과외 학생은 제외 · 아직 안 온 미래 날짜는 판단 안 함
  const checkedIn = new Set();
  let useCheckin = false;
  try {
    const kst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    if (dateStr <= kst) {
      const as = await getDocs(query(collection(db, 'attendance'), where('date', '==', dateStr)));
      as.forEach((d) => { const r = d.data() || {}; if (r.uid) checkedIn.add(r.uid); if (r.branch === branch) useCheckin = true; });
    }
  } catch (e) { console.warn('등원 기록 불러오기 실패', e); }
  const absMap = typeof absMapFor === 'function' ? absMapFor(dateStr) : {};
  const out = [];
  (studentsCache || []).forEach((s) => {
    if (s.branch !== branch || s.status === '퇴원') return;
    const abs = absMap[s.id] || null;
    const st = status[s.id];
    const scheduled = (s.days || []).includes(dayName);
    if (!scheduled && !abs) return;
    const noCheckin = !abs && !st && useCheckin && scheduled && !checkedIn.has(s.id) && !/과외/.test(String(s.classGroup || ''));
    const isAbsent = abs ? st !== 'none' : (st === 'absent' || noCheckin);
    if (!isAbsent) return;
    out.push({
      sid: s.id, name: s.name || '', grade: s.grade || '', cls: s.classGroup || '',
      teacher: absTeacherLabel(s.teacherName),
      reason: String(reasons[s.id] || '').trim() || absReasonText(abs),   // 관리부가 출결 체크에서 고른 사유가 먼저, 없으면 사유서에 적힌 사유 (2027.01.01)
      abs, warn: absNeedsCheck(abs), noCheckin,
    });
  });
  out.sort((a, b) => absTeacherCmp(a.teacher, b.teacher) || a.cls.localeCompare(b.cls, 'ko') || a.name.localeCompare(b.name, 'ko'));
  return out;
};

// 일일 업무보고 칸 형식 — 선생님별 묶음, 선생님 안에서 같은 사유는 한 줄로 (2026.12.11)
//   송문찬T
//   김근우, 이하엘 - 병결
//   임태준 - 개인사유
window.absentText = function (items) {
  const groups = {};
  items.forEach((it) => { (groups[it.teacher] = groups[it.teacher] || []).push(it); });
  return Object.keys(groups).sort(absTeacherCmp)
    .map((t) => {
      const byReason = new Map();
      groups[t].forEach((it) => { const r = it.reason || (it.noCheckin ? '미등원(등원 기록 없음)' : '사유 미입력'); if (!byReason.has(r)) byReason.set(r, []); byReason.get(r).push(it.name); });
      return [t, ...[...byReason.entries()].map(([r, names]) => `${names.join(', ')} - ${r}`)].join('\n');
    })
    .join('\n');
};

// 경고 상자 — 학부모가 앱으로 입력한 결석(미확인)
//  items: absentBuild 결과(여러 날이면 date 붙여서), onDone: 확인 후 다시 그리기
window.absentWarnHtml = function (items, refreshFn) {
  const w = items.filter((it) => it.warn);
  if (!w.length) return '';
  const seen = new Set();
  const rows = w.filter((it) => { const k = it.abs.id; if (seen.has(k)) return false; seen.add(k); return true; });
  return `<div style="margin-top:8px;padding:10px 12px;border:1.5px solid #E8A33D;background:#FFF8E8;border-radius:10px;font-size:12.5px;line-height:1.6;color:#1E1838;">
    <div style="font-weight:800;color:#B26A00;margin-bottom:4px;">※ 학부모가 앱으로 입력한 결석 ${rows.length}건 — 관리부에서 사실인지 꼭 확인해 주세요</div>
    ${rows.map((it) => `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:3px 0;">
      <span>${it.date ? `<b>${absSyncEsc(it.date)}</b> · ` : ''}<b>${absSyncEsc(it.name)}</b> <span style="color:var(--muted);">${absSyncEsc(it.cls || it.grade)} · ${absSyncEsc(it.teacher)}</span> — ${absSyncEsc(it.reason)}</span>
      <button type="button" onclick="absVerify('${it.abs.id}', ${refreshFn})" style="margin-left:auto;background:#2E9E5B;color:#fff;border:0;border-radius:6px;padding:4px 10px;font-size:12px;font-family:inherit;cursor:pointer;">✓ 확인 완료</button>
    </div>`).join('')}
  </div>`;
};

// ══════════════════════════════════════════
// 결석 사유서 → 출결 기록에 자동 반영 (2026.11.12)
//  관리부가 「확인 완료」(또는 확인 댓글)하거나 전화 접수로 입력하면
//  사유서의 날짜마다 dailyDrafts/att_{학생 관}_{날짜} 에 그 학생을 결석으로만 저장 (사유는 관리부가 직접 입력)
//  → 출결 체크 · 일일 업무보고 · 원장 페이지 출결에 그대로 잡힘
//  사유서를 지우면 그 날짜 결석을 출석으로 되돌림 (입력한 사유는 그대로 둠)
// ══════════════════════════════════════════
//  (2027.01.01) fromAbs[학생] = 사유서id — 이 사유서 때문에 들어간 결석이라는 표시. 학부모가 취소하면 서버가 이것만 풂 (staffNotify.js)
//    직원이 직접 누른 결석(touched)이 이미 있으면 표시하지 않음 → 취소해도 그대로 남음
window.absMarkDay = async function (a, date, branch) {
  const ref = doc(db, 'dailyDrafts', `att_${branch}_${date}`), sid = a.studentId;
  const sn = await getDoc(ref), d = sn.exists() ? sn.data() : {};
  const was = (d.status || {})[sid] === 'absent', by = (d.fromAbs || {})[sid];
  if (was && (by || (d.touched || {})[sid])) return;
  await setDoc(ref, { date, branch, status: { [sid]: 'absent' }, fromAbs: { [sid]: a.id || '' }, savedAt: new Date().toISOString() }, { merge: true });
};
window.absApplyToAttendance = async function (a, on) {
  if (!a || !a.studentId || !Array.isArray(a.dates) || !a.dates.length) return 0;
  const s = (typeof studentsCache !== 'undefined' ? studentsCache : []).find((x) => x.id === a.studentId);
  const branch = a.branch || (s && s.branch) || '';
  if (!branch) return 0;
  let n = 0;
  for (const date of a.dates) {
    const ref = doc(db, 'dailyDrafts', `att_${branch}_${date}`);
    try {
      if (on) {
        await absMarkDay(a, date, branch);
        n++;
      } else {
        const sn = await getDoc(ref);
        if (!sn.exists()) continue;
        const d = sn.data();
        if ((d.status || {})[a.studentId] !== 'absent') continue;
        await setDoc(ref, { status: { [a.studentId]: 'present' }, fromAbs: { [a.studentId]: '' }, savedAt: new Date().toISOString() }, { merge: true });
        n++;
      }
    } catch (e) { console.warn('출결 반영 실패', date, e); }
  }
  // 출결 체크 화면을 보고 있으면 바로 맞춤
  try {
    if (typeof attCurrentDate !== 'undefined' && a.dates.includes(toLocalDateStr(attCurrentDate))) {
      const k = toLocalDateStr(attCurrentDate);
      attStatus[a.studentId] = on ? 'absent' : 'none';   // 해제하면 해당없음 (등원 기록이 있으면 화면이 출석으로 맞춤)
      if (window.attAbsApplied) window.attAbsApplied[a.studentId] = on;
      if (typeof renderAttendance === 'function') renderAttendance();
    }
  } catch (e) {}
  return n;
};

// 관리부 사실 확인 — verified 표시 (읽음 표시도 같이) + 출결 기록에 결석 반영
window.absVerify = async function (id, after) {
  try {
    const a = window.currentAdmin || {};
    await updateDoc(doc(db, 'absences', id), { verified: true, verifiedBy: a.name || a.email || '', verifiedAt: new Date().toISOString(), readByAdmin: true });
    const x = (typeof absAll !== 'undefined') ? absAll.find((r) => r.id === id) : null;
    if (x) { x.verified = true; x.readByAdmin = true; }
    if (x) { const n = await absApplyToAttendance(x, true); if (typeof showToast === 'function' && n) showToast(`${x.studentName} ${n}일 결석으로 출결에 반영했습니다`); }
    if (typeof renderAbsences === 'function') { try { renderAbsences(); } catch (e) {} }
    if (typeof renderAttReasons === 'function') { try { renderAttReasons(); } catch (e) {} }
    if (typeof after === 'function') after();
  } catch (e) { if (typeof absGone === 'function' && await absGone(e)) return; alert('확인 표시 실패: ' + e.message); }
};
