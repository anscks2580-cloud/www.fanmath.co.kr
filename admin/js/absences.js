'use strict';
/* ═══════════════════════════════════════════════════════════
   결석 사유서
   - 학부모가 학부모 앱(결석 사유서 탭)에서 제출 → absences 컬렉션
   - 전화로만 연락 온 경우 여기서 관리부가 직접 입력 (source: 'phone')
   - (2026.12.26) 「학생 출결」 맨 아래에서 따로 메뉴로 뺌 (admin.html #tab-absences) — 확인 필요 → 오늘 → 예정 → 지난 순 한 목록
     앱 알림을 누르면 admin.html?abs={사유서}#absences 로 들어와 그 사유서를 바로 보여 줌
   - 제출된 날짜는 출결 체크(attendance.js)에서 자동 결석, 등원·하원 표(checkinout.js)에 「결석」 표시
   - 관리자 홈 카드(home.js), 담당 선생님 「오늘 할 일」(teacher.html)에도 표시
   - 평촌관 · 산본관 구분
   모든 파일은 같은 전역 범위를 공유합니다 (db, studentsCache, Timestamp 등)
   ═══════════════════════════════════════════════════════════ */
let absAll = [];            // 전체 사유서 (최근 것부터)
let absLoadedAt = 0;
let absFormSel = new Set(); // 수동 입력 — 선택한 날짜
let absFormMonth = null;
let absFormStudent = null;
let absFormReason = '';

function absToday() {
  const k = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul' }));
  return `${k.getFullYear()}-${String(k.getMonth() + 1).padStart(2, '0')}-${String(k.getDate()).padStart(2, '0')}`;
}
function absMD(ds) { const d = new Date(ds + 'T00:00:00'); return `${d.getMonth() + 1}/${d.getDate()}(${'일월화수목금토'[d.getDay()]})`; }
function absEsc(t) { return String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// 다른 화면에서도 쓰는 공용: 사유서 불러오기 + 날짜별 조회
window.absLoad = async function (force) {
  if (!force && absAll.length && Date.now() - absLoadedAt < 30 * 1000) return absAll;
  try {
    const snap = await getDocs(query(collection(db, 'absences'), orderBy('createdAt', 'desc')));
    absAll = []; snap.forEach((d) => absAll.push({ id: d.id, ...d.data() }));
    await absMemoFill(absAll);
    absLoadedAt = Date.now();
    absBadges();
  } catch (e) { console.warn('결석 사유서 불러오기 실패', e); }
  return absAll;
};
// (2027.01.01) 전화 접수 「통화 내용 메모」 — 학부모 계정이 읽을 수 있는 absences 가 아니라 직원만 읽는 absenceMemos/{사유서id} 에 둠
//   화면에서는 예전처럼 a.detail 로 씀. 예전 메모(absences.detail 에 남은 것)도 그대로 보임
async function absMemoFill(list) {
  if (!list.some((a) => a.source === 'phone' && !a.detail)) return;
  try {
    const m = {}; (await getDocs(collection(db, 'absenceMemos'))).forEach((d) => { m[d.id] = (d.data() || {}).memo || ''; });
    list.forEach((a) => { if (a.source === 'phone' && !a.detail && m[a.id]) { a.detail = m[a.id]; a.memoMoved = true; } });
  } catch (e) { console.warn('통화 내용 메모 불러오기 실패', e); }
}
const absMemoData = (a, memo) => ({ studentId: a.studentId || '', teacherUid: a.teacherUid || '', branch: a.branch || '', memo, savedAt: new Date().toISOString() });
// 예전 메모를 absenceMemos 로 옮김 — 「결석 사유서」 메뉴를 열 때 한 번. 새 자리에 적은 것을 확인한 뒤에만 원래 칸을 비움
let absMemoMoving = false;
async function absMemoMove() {
  if (absMemoMoving) return; absMemoMoving = true;
  try {
    for (const a of absAll.filter((x) => x.source === 'phone' && x.detail && !x.memoMoved)) {
      await setDoc(doc(db, 'absenceMemos', a.id), absMemoData(a, a.detail));
      const s = await getDoc(doc(db, 'absenceMemos', a.id));
      if (!s.exists() || s.data().memo !== a.detail) break;
      await updateDoc(doc(db, 'absences', a.id), { detail: '' });
      a.memoMoved = true;
    }
  } catch (e) { console.warn('통화 내용 메모 옮기기 멈춤 (다음에 이어서 함)', e); }
  absMemoMoving = false;
}
// 그 날짜의 결석 사유서 { 학생uid: 사유서 }
window.absMapFor = function (dateStr) {
  const m = {};
  absAll.forEach((a) => { if ((a.dates || []).includes(dateStr) && !m[a.studentId]) m[a.studentId] = a; });
  return m;
};

// 확인을 기다리는 사유서 — 학부모가 앱으로 냈고 관리부가 아직 확인 안 한 것 (최근 2주 ~ 앞으로, 서버 할 일 알림 officeTodo 와 같은 기준)
function absAgo(n) { const d = new Date(absToday() + 'T00:00:00'); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
window.absIsPending = function (a) { const from = absAgo(14); return a.source !== 'phone' && !a.verified && (a.dates || []).some((d) => d >= from); };
function absBadges() {
  const n = absAll.filter(window.absIsPending).length;
  ['absNewBadge', 'absNewCount'].forEach((id) => { const el = document.getElementById(id); if (el) el.textContent = n ? `확인 필요 ${n}건` : ''; });
  if (typeof window.adminSetBadge === 'function') window.adminSetBadge('absences', n);
}

// 알림을 눌러 들어온 사유서 (한 번만 씀)
let absFocusId = new URLSearchParams(location.search).get('abs') || '';
let absMarkId = '';
const absTabOpen = () => !!document.getElementById('tab-absences')?.classList.contains('active');

window.initAbsences = async function () {
  await absLoad(true);
  absMemoMove();   // 옛 통화 메모를 직원 전용(absenceMemos)으로 옮김 — 한 건씩 옮겨진 것을 확인하고 원래 칸을 비움
  if (absFocusId) {
    absMarkId = absFocusId; absFocusId = '';
    try { history.replaceState(history.state, '', location.pathname + location.hash); } catch (e) {}
    const br = document.getElementById('absBranch'), di = document.getElementById('absDate');
    if (br) br.value = ''; if (di) di.value = '';
  } else absMarkId = '';
  renderAbsences();
  if (!absMarkId) return;
  const el = document.getElementById('abs-' + absMarkId);
  if (el) setTimeout(() => el.scrollIntoView({ block: 'center' }), 60);
  else if (absLoadedAt && !absAll.some((a) => a.id === absMarkId) && typeof showToast === 'function') showToast('취소되었거나 삭제된 사유서입니다');
};
// 이 화면을 켜 둔 채 새 알림이 오거나 다른 창에서 돌아오면 새로 받음 (댓글 쓰는 중이면 그대로 둠)
['swc-fresh', 'swc-push'].forEach((ev) => window.addEventListener(ev, async () => {
  if (!absTabOpen() || absReplyOpenId) return;
  await absLoad(true); if (!absReplyOpenId) renderAbsences();
}));

window.renderAbsences = function () {
  absBadges();
  const el = document.getElementById('absList'); if (!el) return;
  const br = document.getElementById('absBranch')?.value || '';
  const day = document.getElementById('absDate')?.value || '';
  const showPast = !!document.getElementById('absShowPast')?.checked;
  const today = absToday();
  // 한 사유서는 한 묶음에만: 확인 필요 → 오늘 → 예정 → 지난
  const next = (a) => (a.dates || []).filter((d) => d >= today).sort()[0] || '';
  const last = (a) => [...(a.dates || [])].sort().pop() || '';
  const secs = [['확인 필요', []], ['오늘 결석', []], ['예정된 결석', []], ['지난 결석', []]];
  absAll.forEach((a) => {
    if (br && a.branch !== br) return;
    if (day && !(a.dates || []).includes(day)) return;
    const n = next(a), k = window.absIsPending(a) ? 0 : n === today ? 1 : n ? 2 : 3;
    if (k === 3 && !showPast && !day && a.id !== absMarkId) return;
    secs[k][1].push(a);
  });
  const isSb = (a) => (a.branch === '산본관' ? 1 : 0);
  secs.forEach(([, list], k) => list.sort((x, y) => isSb(x) - isSb(y) || (k === 3 ? last(y).localeCompare(last(x)) : (next(x) || last(x)).localeCompare(next(y) || last(y)))));
  if (!secs.some(([, l]) => l.length)) { el.innerHTML = `<div style="color:var(--muted);font-size:13px;padding:8px 0;">${day ? `${absMD(day)} 결석 사유서가 없습니다.` : showPast ? '결석 사유서가 없습니다.' : '확인할 사유서와 예정된 결석이 없습니다.'}</div>`; return; }
  el.innerHTML = secs.filter(([, l]) => l.length).map(([name, l]) => {
    const sb = l.filter(isSb).length;
    return `<div style="display:flex;align-items:baseline;gap:8px;margin:16px 0 8px;"><b style="font-size:14px;color:${name === '확인 필요' ? '#C8541F' : '#1E1838'};">${name} ${l.length}건</b><span style="font-size:12px;font-weight:700;"><span style="color:#5B3FA6;">평촌관 ${l.length - sb}</span> · <span style="color:#C99A0A;">산본관 ${sb}</span></span></div>${absCards(l, today)}`;
  }).join('');
};
function absCards(rows, today) {
  const bc = (b) => b === '산본관' ? '#C99A0A' : '#5B3FA6';
  return rows.map((a) => {
    const ds = [...(a.dates || [])].sort();
    const dt = a.createdAt?.toDate ? a.createdAt.toDate() : null;
    return `<div id="abs-${a.id}" style="${a.id === absMarkId ? 'outline:2.5px solid #5B3FA6;outline-offset:1px;' : ''}padding:12px 14px;border:1px solid ${a.readByAdmin ? 'rgba(30,24,56,0.1)' : 'rgba(200,84,31,0.45)'};background:${a.readByAdmin ? '#fff' : '#FFF7F2'};border-radius:12px;margin-bottom:8px;">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        ${a.readByAdmin ? '' : '<span style="background:#C8541F;color:#fff;font-size:10.5px;font-weight:800;padding:1px 7px;border-radius:999px;">NEW</span>'}
        <b style="color:${bc(a.branch)};font-size:12px;">${absEsc(a.branch || '')}</b>
        <b>${absEsc(a.studentName)}</b><span style="font-size:12px;color:var(--muted);">${absEsc(a.grade || '')} · ${absEsc(a.classGroup || '-')} · ${absEsc(a.teacherName || '')} 선생님</span>
        <span style="margin-left:auto;font-size:11.5px;color:var(--muted);">${a.source === 'phone' ? '전화 접수' : '학부모 앱'}${dt ? ` · ${dt.getMonth() + 1}/${dt.getDate()} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}` : ''}</span>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:7px;">${ds.map((d) => `<span style="font-size:12px;font-weight:700;padding:2px 8px;border-radius:999px;background:${d === today ? '#C8541F' : '#FBE9E0'};color:${d === today ? '#fff' : '#C8541F'};">${absMD(d)}${d === today ? ' 오늘' : ''}</span>`).join('')}</div>
      <div style="font-size:13px;margin-top:6px;"><b>${absEsc(a.reason || '')}</b>${a.detail ? ` — <span style="white-space:pre-wrap;">${absEsc(a.detail)}</span>` : ''}</div>
      ${(a.source !== 'phone' && !a.verified) ? `<div style="margin-top:7px;padding:6px 10px;border:1.5px solid #E8A33D;background:#FFF8E8;border-radius:8px;font-size:12px;color:#B26A00;font-weight:700;">※ 학부모가 앱으로 입력한 결석입니다 — 사실인지 확인 후 「확인 완료」 또는 확인 댓글을 남겨 주세요 (그 뒤에 담당 선생님이 댓글을 달 수 있어요)</div>` : ''}
      ${absRepliesHtml(a)}
      <div style="display:flex;gap:10px;justify-content:flex-end;align-items:center;margin-top:6px;font-size:12px;">
        ${a.source !== 'phone' ? `<a href="#" onclick="absReplyOpen('${a.id}');return false;" style="color:#5B3FA6;font-weight:700;">확인 댓글</a>` : ''}
        ${a.source !== 'phone' && a.verified ? `<a href="#" onclick="absPingTeacher('${a.id}');return false;" style="color:#5B3FA6;" title="담당 선생님 앱으로 「댓글을 달 수 있어요」 알림">${a.teacherPingAt ? '선생님께 다시 알림' : '선생님께 알림'}</a>` : ''}
        ${(a.source !== 'phone' && !a.verified) ? `<a href="#" onclick="absVerify('${a.id}');return false;" style="color:#2E9E5B;font-weight:700;">✓ 확인 완료</a>` : (a.source !== 'phone' ? '<span style="color:#2E9E5B;">✓ 관리부 확인</span>' : '')}
        ${a.readByAdmin ? '<span style="color:#2E9E5B;">✓ 읽음</span>' : `<a href="#" onclick="absMarkRead('${a.id}');return false;" style="color:#5B3FA6;font-weight:700;">읽음</a>`}
        <a href="#" onclick="absDelete('${a.id}');return false;" style="color:var(--muted);">삭제</a>
      </div>
    </div>`;
  }).join('');
}

// 켜 둔 화면에 남아 있지만 학부모가 이미 취소한 사유서를 눌렀을 때 — 알려 주고 목록을 새로 받음 (2027.01.01)
window.absGone = async function (e) {
  if (!e || e.code !== 'not-found') return false;
  alert('학부모님이 이미 취소한 사유서입니다. 목록을 새로 불러옵니다.');
  absReplyOpenId = '';
  await absLoad(true); renderAbsences(); afterAbsChange();
  return true;
};
window.absMarkRead = async function (id) {
  try { await updateDoc(doc(db, 'absences', id), { readByAdmin: true }); const a = absAll.find((x) => x.id === id); if (a) a.readByAdmin = true; renderAbsences(); if (typeof window.refreshHomeTab === 'function') window.refreshHomeTab(); }
  catch (e) { if (await absGone(e)) return; alert('처리 실패: ' + e.message); }
};
// (2026.12.23) 담당 선생님 앱으로 「댓글을 달 수 있어요」 알림 — 확인할 때 자동으로 가고, 이미 확인된 것은 이 버튼으로 (서버 notifyTeacherOnAbsenceVerified)
window.absPingTeacher = async function (id) {
  const a = absAll.find((x) => x.id === id); if (!a) return;
  if (!confirm(`${a.teacherName || '담당'} 선생님께 알림을 보낼까요?\n\n${a.studentName} 학생 결석 사유서에 댓글을 달 수 있다고 앱 알림이 갑니다.`)) return;
  const at = new Date().toISOString();
  try { await updateDoc(doc(db, 'absences', id), { teacherPingAt: at }); a.teacherPingAt = at; renderAbsences(); alert('알림을 보냈습니다. 선생님이 앱 알림을 꺼 두었으면 가지 않습니다.'); }
  catch (e) { if (await absGone(e)) return; alert('보내지 못했습니다: ' + e.message); }
};
window.absDelete = async function (id) {
  const a = absAll.find((x) => x.id === id); if (!a) return;
  if (!confirm(`${a.studentName} 학생의 결석 사유서(${(a.dates || []).map(absMD).join(', ')})를 삭제할까요?\n출결 체크의 자동 결석도 같이 풀립니다.`)) return;
  try {
    // 관리부가 지운 것이라고 먼저 적음 → 서버가 「학부모님이 취소했습니다」 알림을 보내지 않음 (staffNotify.js notifyStaffOnAbsenceCancel)
    if (a.source !== 'phone') { try { await updateDoc(doc(db, 'absences', id), { deletedBy: 'admin' }); } catch (e) { if (e.code !== 'not-found') throw e; } }
    await deleteDoc(doc(db, 'absences', id));
    if (a.source === 'phone') { try { await deleteDoc(doc(db, 'absenceMemos', id)); } catch (e) {} }
    absAll = absAll.filter((x) => x.id !== id);
    if (a.source === 'phone' || a.verified) await absApplyToAttendance(a, false);   // 출결에 넣었던 결석 되돌림
    renderAbsences(); afterAbsChange();
  }
  catch (e) { alert('삭제 실패: ' + e.message); }
};
function afterAbsChange() {
  if (typeof window.renderAttendance === 'function') { try { window.attAbsDate = ''; window.renderAttendance(); } catch (e) {} }
  if (typeof window.renderCheckInOut === 'function') { try { window.renderCheckInOut(); } catch (e) {} }
}

// ── 전화 접수 수동 입력 ──
window.absOpenForm = function () {
  absFormSel = new Set(); absFormStudent = null; absFormReason = '';
  const k = new Date(absToday() + 'T00:00:00'); absFormMonth = new Date(k.getFullYear(), k.getMonth(), 1);
  document.getElementById('absForm').style.display = 'block';
  document.getElementById('absFormSearch').value = '';
  document.getElementById('absFormDetail').value = '';
  absRenderForm();
  document.getElementById('absFormSearch').focus();
};
window.absCloseForm = function () { document.getElementById('absForm').style.display = 'none'; };
window.absFormPick = function (sid) { absFormStudent = studentsCache.find((s) => s.id === sid) || null; document.getElementById('absFormSearch').value = ''; absRenderForm(); };
window.absFormDay = function (ds) { if (absFormSel.has(ds)) absFormSel.delete(ds); else absFormSel.add(ds); absRenderForm(); };
window.absFormMonthMove = function (d) { absFormMonth = new Date(absFormMonth.getFullYear(), absFormMonth.getMonth() + d, 1); absRenderForm(); };
window.absFormSetReason = function (r) { absFormReason = r; absRenderForm(); };
window.absRenderForm = function () {
  // 학생 고르기 (이름 검색)
  const q = (document.getElementById('absFormSearch').value || '').trim();
  const pick = document.getElementById('absFormPick');
  if (absFormStudent) {
    pick.innerHTML = `<span style="display:inline-flex;align-items:center;gap:8px;background:#F3EFFC;border-radius:999px;padding:6px 12px;font-size:13px;"><b style="color:${absFormStudent.branch === '산본관' ? '#C99A0A' : '#5B3FA6'};">${absEsc(absFormStudent.branch || '')}</b><b>${absEsc(absFormStudent.name)}</b> ${absEsc(absFormStudent.grade || '')} · ${absEsc(absFormStudent.classGroup || '')}<a href="#" onclick="absFormStudent=null;absRenderForm();return false;" style="color:var(--muted);">✕</a></span>`;
  } else if (q) {
    const hits = studentsCache.filter((s) => (s.name || '').includes(q)).slice(0, 12);
    pick.innerHTML = hits.length ? hits.map((s) => `<button type="button" class="btn btn-sm btn-secondary" style="margin:0 6px 6px 0;" onclick="absFormPick('${s.id}')"><b style="color:${s.branch === '산본관' ? '#C99A0A' : '#5B3FA6'};">${absEsc(s.branch || '')}</b> ${absEsc(s.name)} <small>${absEsc(s.grade || '')} ${absEsc(s.classGroup || '')}</small></button>`).join('') : '<span style="font-size:12px;color:var(--muted);">검색 결과가 없습니다.</span>';
  } else pick.innerHTML = '<span style="font-size:12px;color:var(--muted);">학생 이름을 입력하세요.</span>';
  // 달력
  const y = absFormMonth.getFullYear(), m = absFormMonth.getMonth();
  const first = new Date(y, m, 1), last = new Date(y, m + 1, 0), today = absToday();
  let cells = ['일', '월', '화', '수', '목', '금', '토'].map((w, i) => `<div style="font-size:11px;font-weight:700;color:${i === 0 ? '#D64545' : i === 6 ? '#2F7FD6' : 'var(--muted)'};text-align:center;">${w}</div>`).join('');
  for (let i = 0; i < first.getDay(); i++) cells += '<div></div>';
  for (let d = 1; d <= last.getDate(); d++) {
    const ds = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const on = absFormSel.has(ds);
    cells += `<button type="button" onclick="absFormDay('${ds}')" style="height:34px;border-radius:8px;border:${ds === today ? '1.5px solid #5B3FA6' : '1px solid transparent'};background:${on ? '#C8541F' : 'transparent'};color:${on ? '#fff' : '#1E1838'};font-weight:${on ? 800 : 500};cursor:pointer;font-family:inherit;">${d}</button>`;
  }
  document.getElementById('absFormCal').innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-weight:800;">
      <button type="button" class="btn btn-sm btn-secondary" onclick="absFormMonthMove(-1)">‹</button><span>${y}년 ${m + 1}월</span><button type="button" class="btn btn-sm btn-secondary" onclick="absFormMonthMove(1)">›</button></div>
    <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:3px;">${cells}</div>`;
  const sel = [...absFormSel].sort();
  document.getElementById('absFormSel').textContent = sel.length ? `선택 ${sel.length}일: ${sel.map(absMD).join(', ')}` : '결석 날짜를 눌러서 고르세요 (여러 날 가능)';
  document.querySelectorAll('#absFormReasons [data-r]').forEach((b) => { const on = b.dataset.r === absFormReason; b.style.background = on ? '#5B3FA6' : ''; b.style.color = on ? '#fff' : ''; });
};
window.absSubmitForm = async function () {
  const s = absFormStudent; const dates = [...absFormSel].sort();
  if (!s) { alert('학생을 골라 주세요.'); return; }
  if (!dates.length) { alert('결석 날짜를 골라 주세요.'); return; }
  if (!absFormReason) { alert('결석 사유를 골라 주세요.'); return; }
  const btn = document.getElementById('absFormGo'); btn.disabled = true;
  try {
    const memo = (document.getElementById('absFormDetail').value || '').trim().slice(0, 1000);
    const absData = {
      studentId: s.id, studentName: s.name || '', branch: s.branch || '', grade: s.grade || '', classGroup: s.classGroup || '',
      teacherUid: s.teacherUid || '', teacherName: s.teacherName || '',
      dates, reason: absFormReason, detail: '',   // 통화 내용 메모는 absenceMemos 에 (학부모 계정이 못 읽게)
      source: 'phone', submittedBy: (window.currentAdmin && window.currentAdmin.uid) || '', readByAdmin: true, readByTeacher: false, createdAt: Timestamp.now(),
    };
    absData.id = (await addDoc(collection(db, 'absences'), absData)).id;
    let memoErr = '';
    if (memo) { try { await setDoc(doc(db, 'absenceMemos', absData.id), absMemoData(absData, memo)); } catch (e) { memoErr = e.message; } }
    await absApplyToAttendance(absData, true);   // 전화 접수는 바로 출결에 결석 반영
    absCloseForm();
    await absLoad(true); renderAbsences(); afterAbsChange();
    alert(`${s.name} 학생 결석 입력 완료 (${dates.map(absMD).join(', ')})${memoErr ? `\n\n통화 내용 메모는 저장하지 못했습니다: ${memoErr}\n[메모] ${memo}` : ''}`);
  } catch (e) { alert('입력 실패: ' + e.message); }
  finally { btn.disabled = false; }
};


// ══════════════════════════════════════════
// 확인 댓글 (2026.11.11) — 학부모가 낸 결석 사유서에 관리부가 확인·보충 안내를 남김
//  absences/{id}.replies: [{ text, by, at }]  → 학부모 앱 결석 사유서에 「학원 확인」으로 보이고 앱 알림 발송
//  댓글을 남기면 사실 확인(verified)·읽음도 같이 표시
//  (2026.12.23) 관리부가 확인(댓글 또는 「확인 완료」)한 뒤에만 담당 선생님도 선생님 페이지에서 댓글을 달 수 있음 (role:'teacher' · 보안 규칙으로도 막음)
//   서로 글을 덮어쓰지 않게 댓글은 통째로 저장하지 않고 한 건씩 더하고 뺌
// ══════════════════════════════════════════
const ABS_REPLY_PRESETS = [
  '확인했습니다. 결석 처리해 두겠습니다.',
  '확인했습니다. 결석한 날 진도와 숙제는 학원 앱 숙제 탭에서 확인 부탁드립니다.',
  '확인했습니다. 보강 일정은 담당 선생님께서 따로 안내드리겠습니다.',
];
let absReplyOpenId = '';
function absRepliesHtml(a) {
  const list = Array.isArray(a.replies) ? a.replies : [];
  const fmt = (iso) => { const t = new Date(iso); return isNaN(t) ? '' : `${t.getMonth() + 1}/${t.getDate()} ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`; };
  let html = list.map((r, i) => `<div style="margin-top:6px;padding:7px 10px;background:#F3EFFB;border-radius:8px;font-size:12.5px;display:flex;gap:8px;align-items:flex-start;">
      <span style="flex:1;white-space:pre-wrap;"><b style="color:#5B3FA6;">${absEsc(r.by || '관리부')}</b> ${absEsc(r.text)}</span>
      <span style="font-size:11px;color:var(--muted);white-space:nowrap;">${fmt(r.at)}</span>
      <a href="#" onclick="absReplyDelete('${a.id}', ${i});return false;" title="댓글 삭제" style="font-size:11px;color:var(--muted);text-decoration:none;">✕</a>
    </div>`).join('');
  if (absReplyOpenId === a.id) {
    html += `<div style="margin-top:8px;padding:10px;border:1px solid rgba(91,63,166,0.3);border-radius:10px;background:#fff;">
      <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px;">${ABS_REPLY_PRESETS.map((t, i) => `<button type="button" onclick="absReplyPreset(${i})" style="font-size:11.5px;padding:3px 9px;border-radius:999px;border:1px solid rgba(91,63,166,0.3);background:#F7F5FC;color:#5B3FA6;cursor:pointer;font-family:inherit;">${absEsc(t.length > 22 ? t.slice(0, 22) + '…' : t)}</button>`).join('')}</div>
      <textarea id="absReplyText" rows="3" maxlength="500" placeholder="확인 내용이나 보충 안내를 적어 주세요 (학부모 앱에 보이고 알림이 갑니다)" style="width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid rgba(30,24,56,0.18);border-radius:8px;font-size:13px;font-family:inherit;resize:vertical;"></textarea>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px;">
        <button type="button" onclick="absReplyOpen('')" style="font-size:12.5px;padding:6px 12px;border-radius:8px;border:1px solid rgba(30,24,56,0.15);background:#fff;cursor:pointer;font-family:inherit;">취소</button>
        <button type="button" id="absReplyBtn" onclick="absReplySend('${a.id}')" style="font-size:12.5px;padding:6px 14px;border-radius:8px;border:0;background:#5B3FA6;color:#fff;font-weight:700;cursor:pointer;font-family:inherit;">등록 (학부모에게 알림)</button>
      </div>
    </div>`;
  }
  return html;
}
window.absReplyOpen = function (id) {
  absReplyOpenId = id;
  renderAbsences();
  if (id) setTimeout(() => document.getElementById('absReplyText')?.focus(), 30);
};
window.absReplyPreset = function (i) {
  const ta = document.getElementById('absReplyText'); if (!ta) return;
  ta.value = ABS_REPLY_PRESETS[i] || ''; ta.focus();
};
window.absReplySend = async function (id) {
  const ta = document.getElementById('absReplyText');
  const text = (ta?.value || '').trim();
  if (!text) { alert('댓글 내용을 입력해 주세요.'); return; }
  const a = absAll.find((x) => x.id === id); if (!a) return;
  const me = window.currentAdmin || {};
  const item = { text, by: me.name || '관리부', at: new Date().toISOString() };
  const replies = [...(Array.isArray(a.replies) ? a.replies : []), item];
  const btn = document.getElementById('absReplyBtn'); if (btn) btn.disabled = true;
  try {
    await updateDoc(doc(db, 'absences', id), { replies: arrayUnion(item), verified: true, verifiedBy: me.name || me.email || '', verifiedAt: new Date().toISOString(), readByAdmin: true });
    const wasVerified = !!a.verified;
    Object.assign(a, { replies, verified: true, readByAdmin: true });
    if (!wasVerified && a.source !== 'phone') await absApplyToAttendance(a, true);   // 확인 댓글 = 확인 완료 → 출결에 결석 반영
    absReplyOpenId = '';
    renderAbsences();
    if (typeof renderAttReasons === 'function') { try { renderAttReasons(); } catch (e) {} }
    if (typeof window.refreshHomeTab === 'function') window.refreshHomeTab();
  } catch (e) { if (await absGone(e)) return; alert('댓글 등록 실패: ' + e.message); if (btn) btn.disabled = false; }
};
window.absReplyDelete = async function (id, idx) {
  const a = absAll.find((x) => x.id === id); if (!a || !Array.isArray(a.replies)) return;
  if (!confirm('이 댓글을 삭제할까요? (학부모 앱에서도 사라집니다)')) return;
  const item = a.replies[idx], replies = a.replies.filter((_, i) => i !== idx);
  try { await updateDoc(doc(db, 'absences', id), { replies: arrayRemove(item) }); a.replies = replies; renderAbsences(); }
  catch (e) { alert('삭제 실패: ' + e.message); }
};
