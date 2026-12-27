'use strict';
/* ═══════════════════════════════════════════════════════════
   학생 관리: 로드 · 개별 등록 · 로그인 계정 · 엑셀 일괄 등록
   (admin.html에서 분리 — 원본 3123~3590줄. 모든 파일은 같은 전역 범위를 공유합니다)
   ═══════════════════════════════════════════════════════════ */
// ── 학생 로드 ──
// 퇴원생(status '퇴원')은 기록은 남기되 모든 명단(studentsCache)에서 뺌 → withdrawnCache 에 따로 보관
let withdrawnCache = [];
// (2026.12.17) 학생 명단 실시간 반영 — JOIN(학생 명단)에서 입학 · 전반 · 퇴원하면 관리자 페이지를 새로고침하지 않아도 바로 반영
//   처음 한 번만 실시간 연결(onSnapshot)을 만들고, 그 뒤 loadStudents() 는 연결이 살아 있으면 바로 끝남
//   명단이 바뀌면 'swc-students' 신호를 보내서 열려 있는 화면(학부모 발송 등)이 다시 그림
let stuLive = null;
function applyStudentsSnap(snap) {
  const a = [], w = [];
  snap.forEach(d => { const s = {id: d.id, ...d.data()}; (s.status === '퇴원' ? w : a).push(s); });
  studentsCache = a;
  withdrawnCache = w;
  const scEl = document.getElementById('studentCount');
  if (scEl) scEl.textContent = studentsCache.length;
}
async function loadStudents() {
  if (stuLive) return stuLive;
  stuLive = new Promise((resolve) => {
    let first = true;
    const fallback = async () => {   // 실시간 연결이 안 되면 예전처럼 한 번 불러오기 (다음 호출 때 다시 연결 시도)
      stuLive = null;
      try { applyStudentsSnap(await getDocs(collection(db, 'students'))); } catch (e) { console.warn('[학생 명단]', e.message); }
      afterFirst(); resolve();
    };
    const afterFirst = () => {
      if (typeof renderWithdrawnList === 'function') renderWithdrawnList();
      loadRosterReview();
      renderStudents();
      renderAssignSelect();
    };
    try {
      onSnapshot(collection(db, 'students'), (snap) => {
        applyStudentsSnap(snap);
        if (first) { first = false; afterFirst(); resolve(); return; }
        // 바뀐 뒤: 입력 중인 칸이 없으면 학생 목록도 다시 그림
        try { if (!document.querySelector('#tab-students input:focus, #tab-students textarea:focus')) { renderStudents(); if (typeof renderWithdrawnList === 'function') renderWithdrawnList(); } } catch (e) {}
        try { window.dispatchEvent(new CustomEvent('swc-students')); } catch (e) {}
      }, (err) => { console.warn('[학생 명단 실시간]', err.message); if (first) { first = false; fallback(); } else stuLive = null; });
    } catch (e) { first = false; fallback(); }
  });
  return stuLive;
}

// ── 학생 명단 자동 동기화 확인 목록 (서버가 1시간마다 홈페이지·수납 명단을 대조, 자동으로 못 맞춘 학생만 여기 표시) ──
async function loadRosterReview() {
  const el = document.getElementById('rosterReview'); if (!el) return;
  try {
    const d = await getDoc(doc(db, 'syncLogs', 'studentRosterReview'));
    const r = d.exists() ? d.data() : null;
    const list = (r && Array.isArray(r.review)) ? r.review : [];
    if (!list.length) { el.style.display = 'none'; return; }
    const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    el.style.display = 'block';
    el.innerHTML = `<div class="card" style="border:1px solid rgba(214,69,69,0.35);background:rgba(214,69,69,0.04);">
      <h3 style="color:#D64545;">※ 학생 명단 확인 필요 ${list.length}명</h3>
      <div style="font-size:12px;color:var(--muted);margin-bottom:8px;">홈페이지와 수납 명단이 다른데 자동으로 맞추지 않은 학생이에요. 실제로 퇴원했으면 아래 학생 목록에서 퇴원 처리, 다니는 학생이면 수납에서 재원으로 바꿔 주세요. (1시간마다 다시 확인 · 마지막 확인 ${esc(String(r.at || '').slice(0, 16).replace('T', ' '))})</div>
      <ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.8;">${list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
  } catch (e) { el.style.display = 'none'; }
}
window.loadRosterReview = loadRosterReview;

// ── 학생 목록 (2026.12.05 개편) ──
//   · 관(전체·평촌관·산본관) × 보기(선생님별 · 학년별 · 가나다) 로 나눠서 보여 줌
//   · 학생을 누르면 학생 카드(기본 정보 + 시청현황) — admin/js/watchstatus.js 의 openStudentCard
let stBranch = 'all', stView = 'teacher', stGroup = '';
const stEsc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ST_GRADE_ORDER = ['초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3', 'N수'];
window.stSet = function (k, v) { if (k === 'branch') { stBranch = v; stGroup = ''; } else if (k === 'group') stGroup = v; else { stView = v; stGroup = ''; } renderStudents(); };
window.stSetGroup = function (btn) { stSet('group', btn.dataset.g); };

window.renderStudents = function renderStudents() {
  const el = document.getElementById('studentList');
  if (!el) return;
  const q = (document.getElementById('studentSearch')?.value || '').trim().toLowerCase();
  const branches = ['평촌관', '산본관', ...[...new Set(studentsCache.map(s => s.branch).filter(b => b && b !== '평촌관' && b !== '산본관'))]];
  const inB = studentsCache.filter(s => stBranch === 'all' || s.branch === stBranch);
  const list = q ? inB.filter(s => String(s.name || '').toLowerCase().includes(q) || String(s.teacherName || '').toLowerCase().includes(q) || String(s.classGroup || '').toLowerCase().includes(q)) : inB;

  const chip = (k, v, label, cur, n) => `<button type="button" onclick="stSet('${k}','${v}')" style="padding:6px 13px;border-radius:16px;font-size:12.5px;font-weight:700;cursor:pointer;font-family:inherit;border:1px solid ${cur === v ? 'var(--purple, #5B3FA6)' : 'var(--border)'};background:${cur === v ? 'var(--purple, #5B3FA6)' : 'transparent'};color:${cur === v ? '#fff' : 'var(--off-white)'};">${label}${n != null ? ` <b style="opacity:.8;">${n}</b>` : ''}</button>`;
  const bar = `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:12px;">
      ${chip('branch', 'all', '전체', stBranch, studentsCache.length)}${branches.map(b => chip('branch', b, b, stBranch, studentsCache.filter(s => s.branch === b).length)).join('')}
      <span style="width:14px;"></span>
      ${chip('view', 'teacher', '선생님별', stView)}${chip('view', 'grade', '학년별', stView)}${chip('view', 'name', '가나다', stView)}
    </div>`;

  if (!list.length) {
    el.innerHTML = bar + `<div style="color:var(--muted);font-size:13px;padding:10px 0;">${q ? '검색 결과가 없습니다.' : '학생이 없습니다.'}</div>`;
    return;
  }
  const byName = (x, y) => String(x.name || '').localeCompare(String(y.name || ''), 'ko');
  const card = (s) => `<button type="button" onclick="openStudentCard('${s.id}')" style="text-align:left;cursor:pointer;font-family:inherit;padding:9px 11px;border-radius:10px;border:1px solid var(--border);background:var(--bg-card, #fff);color:var(--off-white);display:flex;flex-direction:column;gap:2px;min-width:0;">
      <span style="font-weight:800;font-size:14px;">${stEsc(s.name)}${stBranch === 'all' ? ` <span style="font-size:10.5px;font-weight:700;padding:1px 6px;border-radius:8px;background:${s.branch === '산본관' ? 'rgba(46,120,200,0.12)' : 'rgba(91,63,166,0.12)'};">${stEsc(String(s.branch || '').replace('관', ''))}</span>` : ''}</span>
      <span style="font-size:11.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${stEsc(s.grade || '')}${stView !== 'teacher' ? ' · ' + stEsc(s.teacherName ? s.teacherName + 'T' : '미배정') : ''}</span>
      <span style="font-size:11.5px;color:${s.classGroup ? 'var(--gold)' : 'var(--muted)'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${stEsc(s.classGroup || '반 미배정')}</span>
    </button>`;
  const grid = (arr) => `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;">${arr.map(card).join('')}</div>`;

  let groups;
  if (stView === 'teacher') {
    const m = new Map();
    list.forEach(s => { const k = s.teacherName || '담당 미배정'; if (!m.has(k)) m.set(k, []); m.get(k).push(s); });
    groups = [...m.entries()].sort((a, b) => (a[0] === '담당 미배정') - (b[0] === '담당 미배정') || a[0].localeCompare(b[0], 'ko')).map(([k, arr]) => [k === '담당 미배정' ? k : k + ' 선생님', arr]);
  } else if (stView === 'grade') {
    const m = new Map();
    list.forEach(s => { const k = s.grade || '학년 없음'; if (!m.has(k)) m.set(k, []); m.get(k).push(s); });
    const oi = (g) => { const i = ST_GRADE_ORDER.indexOf(g); return i < 0 ? 99 : i; };
    groups = [...m.entries()].sort((a, b) => oi(a[0]) - oi(b[0]));
  } else {
    groups = [['전체 (가나다순)', list]];
  }
  // 선생님 · 학년을 위쪽 버튼으로 하나씩 골라서 보기 (아래로 쭉 이어지지 않게) — 검색 중일 때만 결과를 한꺼번에
  const section = (k, arr) => {
    arr = arr.slice().sort(stView === 'teacher' ? (x, y) => String(x.classGroup || '힣').localeCompare(String(y.classGroup || '힣'), 'ko', { numeric: true }) || byName(x, y) : byName);
    return `<div style="margin-bottom:14px;"><div style="font-weight:800;font-size:14px;margin-bottom:8px;">${stEsc(k)} <span style="font-weight:600;color:var(--muted);font-size:12.5px;">${arr.length}명</span></div>${grid(arr)}</div>`;
  };
  if (q || groups.length === 1) { el.innerHTML = bar + groups.map(([k, arr]) => section(k, arr)).join(''); return; }
  if (!groups.some(([k]) => k === stGroup)) stGroup = groups[0][0];
  const gchip = ([k, arr]) => { const on = k === stGroup; return `<button type="button" data-g="${stEsc(k)}" onclick="stSetGroup(this)" style="padding:7px 12px;border-radius:9px;font-size:13px;font-weight:${on ? 800 : 600};cursor:pointer;font-family:inherit;border:1px solid ${on ? 'var(--gold)' : 'var(--border)'};background:${on ? 'rgba(245,197,24,0.16)' : 'transparent'};color:var(--off-white);">${stEsc(k.replace(' 선생님', ''))} <span style="color:var(--muted);font-weight:600;">${arr.length}</span></button>`; };
  el.innerHTML = bar + `<div style="display:flex;gap:5px;flex-wrap:wrap;padding:10px;border-radius:12px;background:rgba(30,24,56,0.04);margin-bottom:14px;">${groups.map(gchip).join('')}</div>`
    + section(stGroup, (groups.find(([k]) => k === stGroup) || [, []])[1]);
}

function renderAssignSelect() {
  renderAssignStudentList();
}

window.renderAssignStudentList = function() {
  const el = document.getElementById('assignStudentList');
  if (!el) return;
  const q = (document.getElementById('assignStudentSearch')?.value || '').trim().toLowerCase();
  const selectedUid = document.getElementById('assignStudent').value;

  const list = studentsCache
    .filter(s => !q || s.name.toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));

  if (!list.length) {
    el.innerHTML = `<div style="color:var(--muted);font-size:13px;padding:10px;">${q ? '검색 결과가 없습니다.' : '등록된 학생이 없습니다.'}</div>`;
    return;
  }

  el.innerHTML = list.map(s => `
    <div class="student-item" style="cursor:pointer;margin-bottom:6px;${s.id === selectedUid ? 'border-color:var(--gold);background:rgba(245,197,24,0.08);' : ''}" onclick="selectAssignStudent('${s.id}')">
      <div class="student-name">${s.name}</div>
      <span class="student-meta">${s.grade} · ${s.branch}</span>
      <span class="student-meta" style="font-size:11px;">영상접근 ${(s.assignedTags||[]).length}개</span>
    </div>`).join('');
};

window.selectAssignStudent = function(uid) {
  document.getElementById('assignStudent').value = uid;
  renderAssignStudentList();
  loadStudentVideos();
};

// ── 개별 학생 등록 ──
// 등록 안내 문구 (길어서 사라지지 않게 그대로 둠)
function createNote(msg, type) {
  const el = document.getElementById('createMsg');
  el.textContent = msg; el.className = 'msg ' + type; el.style.display = 'block';
}

// 학생 문서 저장 + 학부모 계정 연결 + 입력칸 비우기 (새 계정 등록 · 예전 계정 살려서 등록 공용)
async function finishCreateStudent(uid, f, extraNote) {
  const assignedTags = collectCheckedTags('n-tagChecklist');
  await setDoc(doc(db, 'students', uid), {
    name: f.name, phone: f.phone, grade: f.grade, branch: f.branch, assignedTags,
    teacherUid: f.teacherUid, teacherName: f.teacherName, days: f.days, classGroup: f.classGroup,
    createdAt: new Date().toISOString()
  });
  let parentNote = '';
  if (f.parentPhone && typeof window.linkParentAccount === 'function') {
    try { await linkParentAccount({ id: uid, name: f.name }, f.parentPhone); parentNote = ' · 학부모 계정 생성'; }
    catch (e) { parentNote = ' · ※ 학부모 계정 실패: ' + e.message; }
  }
  createNote(`${f.name} 학생 등록 완료! (${f.branch} · 영상 접근 ${assignedTags.length}개 카테고리)${extraNote || ''}${parentNote}`, parentNote.includes('※') ? 'error' : 'success');
  document.getElementById('n-name').value = '';
  document.getElementById('n-phone').value = '';
  if (document.getElementById('n-parentphone')) document.getElementById('n-parentphone').value = '';
  document.getElementById('n-classgroup').value = '';
  renderTagChecklist('n-tagChecklist', []);
  await loadStudents();
}

// 같은 이름의 로그인 계정이 이미 있을 때: 왜 있는지 서버에서 확인하고 상황에 맞게 처리
//  · 재원생 → 이미 등록됨 안내   · 퇴원생 → 복귀 안내
//  · 선생님·관리자 → 이름 구분 안내
//  · 어느 명단에도 없음(예전에 명단에서만 지워진 계정) → 그 계정을 살려서 등록
async function handleExistingLogin(f) {
  let r;
  try {
    r = (await httpsCallable(functionsInstance, 'studentDiag')({ mode: 'name', name: f.name })).data;
  } catch (e) {
    createNote(`${f.name}: 같은 이름의 로그인 계정이 파이어베이스에 이미 있어 등록하지 못했습니다. ` +
      `어떤 계정인지 확인하는 기능이 서버에 아직 없어요 — 홈페이지 폴더 → _서버함수_추가 → 학생진단 → 학생진단_배포.bat 을 한 번 실행한 뒤 다시 등록해 주세요. (${e.code || e.message})`, 'error');
    return;
  }
  const email = (f.name + '@songmath.kr').toLowerCase();
  const acc = (r.accounts || []).find((a) => String(a.email || '').toLowerCase() === email);
  const tip = `동명이인이면 이름 뒤에 숫자를 붙여 등록해 주세요. (예: ${f.name}2)`;
  if (!acc) { createNote(`${f.name}: 이미 등록된 이름인데 어떤 계정인지 찾지 못했습니다. 아래 「학생 진단」에서 이름 검색을 해 주세요.`, 'error'); return; }
  if (acc.role === 'student') { createNote(`${f.name} 학생은 이미 재원생 명단에 있습니다 (${acc.branch || '관 미지정'}). ${tip}`, 'error'); return; }
  if (acc.role === 'teacher' || acc.role === 'admin') { createNote(`${f.name}: 같은 이름의 ${acc.role === 'teacher' ? '선생님' : '관리자'} 계정이 있습니다. ${tip}`, 'error'); return; }
  if (acc.role === 'parent') { createNote(`${f.name}: 같은 아이디의 학부모 계정이 있습니다. ${tip}`, 'error'); return; }
  if (acc.role === 'withdrawn') {
    await loadStudents();
    createNote(`${f.name} 학생은 퇴원생 명단에 있습니다. 아래 「퇴원생 보기」에서 [복귀]를 눌러 주세요. ${tip}`, 'error');
    return;
  }
  // 어느 명단에도 없는 계정 = 예전에 홈페이지 명단에서만 지워지고 파이어베이스 로그인 계정은 남은 경우
  const made = acc.created ? new Date(acc.created).toLocaleDateString('ko-KR') : '-';
  const last = acc.lastSignIn ? new Date(acc.lastSignIn).toLocaleDateString('ko-KR') : '기록 없음';
  if (!confirm(`${f.name} — 예전에 쓰던 로그인 계정이 파이어베이스에 남아 있습니다.\n(만든 날 ${made} · 최근 로그인 ${last})\n\n` +
    `예전에 다니던 같은 학생이면 [확인]을 눌러 주세요.\n· 그 계정을 그대로 살려서 ${f.branch} 학생으로 등록합니다\n· 비밀번호는 지금 입력한 전화번호(${f.phone})로 바뀝니다\n· 예전 계정에 남아 있던 기록이 있으면 다시 연결됩니다\n\n` +
    `다른 학생(동명이인)이면 [취소]를 누르고 이름 뒤에 숫자를 붙여 등록해 주세요.`)) {
    createNote(`${f.name}: 등록을 취소했습니다. ${tip}`, 'error');
    return;
  }
  try {
    await httpsCallable(functionsInstance, 'updateStudentAuth')({ uid: acc.uid, name: f.name, password: f.phone });
    await finishCreateStudent(acc.uid, f, ' · 예전 로그인 계정을 살려서 등록');
  } catch (e) {
    createNote(`${f.name}: 예전 계정을 살리지 못했습니다 — ${authErrMsg(e)}`, 'error');
  }
}

window.createStudent = async () => {
  const name = document.getElementById('n-name').value.trim();
  const phone = document.getElementById('n-phone').value.trim().replace(/-/g,'');
  const grade = document.getElementById('n-grade').value;
  const branch = document.getElementById('n-branch').value;
  const teacherUid = document.getElementById('n-teacher').value;
  const teacherName = teacherUid ? (teachersCache.find(t => t.id === teacherUid)?.name || '') : '';
  const days = [...document.querySelectorAll('.n-day:checked')].map(c => c.value);
  const classGroupRaw = document.getElementById('n-classgroup').value.trim(); const classGroup = window.swcClassName ? swcClassName(classGroupRaw) : classGroupRaw;
  const parentPhone = (document.getElementById('n-parentphone')?.value || '').replace(/[^0-9]/g, '');
  if (!name || !phone) { showMsg('createMsg','이름과 전화번호를 입력해주세요.','error'); return; }
  if (phone.length < 6) { showMsg('createMsg','전화번호가 너무 짧습니다 (비밀번호로 쓰이므로 6자리 이상).','error'); return; }
  const f = { name, phone, grade, branch, teacherUid, teacherName, days, classGroup, parentPhone };

  // 퇴원생 명단에 같은 이름이 있으면: 새로 만들지 말고 복귀 (기록이 그대로 이어짐)
  const wd = withdrawnCache.find(s => s.name === name);
  if (wd) {
    if (confirm(`${name} 학생은 퇴원생 명단에 있습니다.\n(${wd.branch || '관 미지정'} · ${wd.grade || ''} · 퇴원 ${wd.leaveDate || '-'})\n\n` +
      `예전에 다니던 같은 학생이면 [확인] → 복귀 처리합니다.\n· 학생·학부모 로그인이 다시 열리고 예전 기록이 그대로 이어집니다\n· 수납 프로그램도 「재원」으로 바뀝니다\n· 학년·반·선생님 등 바뀐 내용은 복귀 후 [수정]에서 고쳐 주세요\n\n` +
      `다른 학생(동명이인)이면 [취소]를 누르고 이름 뒤에 숫자를 붙여 등록해 주세요.`)) {
      const ok = await restoreStudent(wd.id, name, { skipConfirm: true });
      if (ok) createNote(`${name} 학생을 복귀 처리했습니다. 학년·반·선생님·전화번호가 바뀌었으면 아래 목록의 [수정]에서 고쳐 주세요.`, 'success');
    } else {
      createNote(`${name}: 등록을 취소했습니다. 동명이인이면 이름 뒤에 숫자를 붙여 등록해 주세요. (예: ${name}2)`, 'error');
    }
    return;
  }

  try {
    const email = name + '@songmath.kr';
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, phone);
    await finishCreateStudent(cred.user.uid, f, '');
  } catch(e) {
    if (e.code === 'auth/email-already-in-use') { await handleExistingLogin(f); return; }
    showMsg('createMsg', '오류: '+e.message, 'error');
  }
};

let editingStudentId = null;

window.openEditModal = function(uid) {
  const s = studentsCache.find(st => st.id === uid);
  if (!s) return;
  editingStudentId = uid;

  document.getElementById('edit-name').value  = s.name || '';
  document.getElementById('edit-phone').value = s.phone || '';
  document.getElementById('edit-newpw').value = '';
  checkStudentAuth(uid);

  document.getElementById('edit-grade').value  = s.grade || '중1';
  document.getElementById('edit-branch').value = s.branch || '평촌관';
  document.getElementById('edit-classgroup').value = s.classGroup || '';
  document.getElementById('edit-parentphone').value = s.parentPhone || '';
  document.getElementById('edit-parentStatus').textContent = s.parentUid ? `학부모 계정 연결됨 (아이디 ${s.name} · 비밀번호 ${s.parentPwIssued ? '발급된 비밀번호' : (s.parentPhone || '')})` : '학부모 계정 없음 — 번호를 넣고 저장하면 만들어집니다';

  // 형제 · 자매
  editSibs = new Set((Array.isArray(s.siblingIds) ? s.siblingIds : []).filter((id) => id !== uid && studentsCache.some((x) => x.id === id)));
  const sq = document.getElementById('edit-sibQ'); if (sq) sq.value = '';
  sibRender();

  // 선생님 드롭다운 채우기
  const tSel = document.getElementById('edit-teacher');
  tSel.innerHTML = '<option value="">선생님 선택...</option>' +
    teachingTeachers().map(t => `<option value="${t.id}" ${t.id === s.teacherUid ? 'selected' : ''}>${t.name} (${t.branch||''})</option>`).join('');

  // 요일 체크박스
  document.querySelectorAll('.edit-day').forEach(cb => {
    cb.checked = (s.days || []).includes(cb.value);
  });

  // 영상 접근 태그 체크박스
  renderTagChecklist('edit-tagChecklist', s.assignedTags || []);

  // 메시지 초기화
  const msg = document.getElementById('editStudentMsg');
  msg.style.display = 'none';

  const modal = document.getElementById('editStudentModal');
  modal.style.display = 'flex';
};

window.closeEditModal = function() {
  document.getElementById('editStudentModal').style.display = 'none';
  editingStudentId = null;
};

// ── 학생 로그인 계정(Auth) 관련 ──
const STUDENT_EMAIL_DOMAIN = '@songmath.kr';

function authErrMsg(e) {
  const code = e?.code || '';
  if (code === 'functions/not-found') {
    return 'updateStudentAuth 클라우드 함수가 배포되어 있는지 확인해주세요.';
  }
  return e?.message || String(e);
}

function decodeLocalPart(email) {
  const local = (email || '').split('@')[0];
  try { return decodeURIComponent(local); } catch { return local; }
}

// 실제 Firebase Auth에 저장된 로그인 계정 상태 확인
window.checkStudentAuth = async function(uid) {
  const box = document.getElementById('edit-authStatus');
  box.style.color = 'var(--muted)';
  box.textContent = '로그인 계정 확인 중...';
  try {
    const fn = httpsCallable(functionsInstance, 'updateStudentAuth');
    const res = await fn({ uid, checkOnly: true });
    if (editingStudentId !== uid) return; // 그 사이 다른 학생 모달로 바뀐 경우
    const d = res.data || {};
    const s = studentsCache.find(st => st.id === uid) || {};
    if (!d.exists) {
      box.style.color = '#D64545';
      box.innerHTML = '※ 로그인 계정(Auth)이 없습니다. 아래 <b>로그인 계정 즉시 맞추기</b>를 누르면 새로 만들어집니다.';
      return;
    }
    const authName = decodeLocalPart(d.email);
    const lastLogin = d.lastSignIn ? new Date(d.lastSignIn).toLocaleString('ko-KR') : '기록 없음';
    const disabledTxt = d.disabled ? ' · <b style="color:#D64545;">계정 비활성화됨</b>' : '';
    if (authName === s.name && d.email === s.name + STUDENT_EMAIL_DOMAIN) {
      box.style.color = '#2E9E5B';
      box.innerHTML = `로그인 아이디 정상 (<b>${authName}</b>) · 최근 로그인: ${lastLogin}${disabledTxt}<br>
        <span style="color:var(--muted);">※ 비밀번호는 보안상 조회가 안 됩니다. 로그인이 안 되면 비밀번호를 다시 설정해주세요.</span>`;
    } else {
      box.style.color = '#D97B1A';
      box.innerHTML = `※ 실제 로그인 아이디가 학생 이름과 다릅니다.<br>
        · 등록된 이름: <b>${s.name || '-'}</b><br>
        · 실제 로그인 아이디: <b>${authName || '-'}</b> <span style="color:var(--muted);">(${d.email || '-'})</span><br>
        → <b>로그인 계정 즉시 맞추기</b>를 누르면 이름 기준으로 수정됩니다.${disabledTxt}`;
    }
  } catch (e) {
    if (editingStudentId !== uid) return;
    box.style.color = '#D64545';
    box.textContent = '로그인 계정 확인 실패: ' + authErrMsg(e);
  }
};

window.fillPwWithPhone = function() {
  const phone = document.getElementById('edit-phone').value.trim().replace(/-/g, '');
  document.getElementById('edit-newpw').value = phone;
};

// 현재 입력된 이름/전화번호(또는 새 비밀번호) 기준으로 Auth 계정 강제 동기화
window.syncStudentAuth = async function() {
  if (!editingStudentId) return;
  const uid   = editingStudentId;
  const name  = document.getElementById('edit-name').value.trim();
  const phone = document.getElementById('edit-phone').value.trim().replace(/-/g, '');
  const newPw = document.getElementById('edit-newpw').value.trim();
  const password = newPw || phone;

  if (!name) { showMsg('editStudentMsg', '이름을 입력해주세요.', 'error'); return; }
  if (!password || password.length < 6) {
    showMsg('editStudentMsg', '비밀번호(또는 전화번호)는 6자 이상이어야 합니다.', 'error'); return;
  }
  if (!confirm(`로그인 계정을 아래처럼 설정합니다.\n\n아이디: ${name}\n비밀번호: ${password}\n\n진행할까요?`)) return;

  try {
    const fn = httpsCallable(functionsInstance, 'updateStudentAuth');
    const res = await fn({ uid, name, password });
    await updateDoc(doc(db, 'students', uid), { name, phone });
    document.getElementById('edit-newpw').value = '';
    showMsg('editStudentMsg', res.data?.created
      ? '로그인 계정을 새로 만들었습니다.'
      : '로그인 계정이 수정되었습니다.', 'success');
    await loadStudents();
    checkStudentAuth(uid);
  } catch (e) {
    showMsg('editStudentMsg', '오류: ' + authErrMsg(e), 'error');
  }
};

window.saveEditStudent = async function() {
  if (!editingStudentId) return;
  const uid        = editingStudentId;
  const s          = studentsCache.find(st => st.id === uid) || {};
  const name       = document.getElementById('edit-name').value.trim();
  const phone      = document.getElementById('edit-phone').value.trim().replace(/-/g, '');
  const newPw      = document.getElementById('edit-newpw').value.trim();
  const grade      = document.getElementById('edit-grade').value;
  const branch     = document.getElementById('edit-branch').value;
  const teacherUid = document.getElementById('edit-teacher').value;
  const teacherName = teacherUid ? (teachersCache.find(t => t.id === teacherUid)?.name || '') : '';
  const days       = [...document.querySelectorAll('.edit-day:checked')].map(cb => cb.value);
  const classGroupRaw = document.getElementById('edit-classgroup').value.trim(); const classGroup = window.swcClassName ? swcClassName(classGroupRaw) : classGroupRaw;
  const assignedTags = collectCheckedTags('edit-tagChecklist');

  if (!name || !phone) { showMsg('editStudentMsg', '이름과 전화번호를 입력해주세요.', 'error'); return; }

  const nameChanged  = name !== (s.name || '');
  const phoneChanged = phone !== (s.phone || '');
  // 비밀번호: 직접 입력값 우선, 없으면 전화번호가 바뀐 경우에만 새 전화번호로
  //  (2026.11.21) 「비밀번호 발급」으로 난수 비밀번호를 받은 학생은 전화번호가 바뀌어도 비밀번호는 그대로
  const password = newPw || (phoneChanged && !s.pwIssued ? phone : '');
  if (password && password.length < 6) {
    showMsg('editStudentMsg', '비밀번호는 6자 이상이어야 합니다.', 'error'); return;
  }

  try {
    // 1) 로그인 정보가 바뀌는 경우 Auth 먼저 수정 (실패하면 Firestore도 건드리지 않음)
    if (nameChanged || password) {
      const msgs = [];
      if (nameChanged) msgs.push(`아이디: ${s.name || '-'} → ${name}`);
      if (password)    msgs.push(`비밀번호: ${password}`);
      if (!confirm(`로그인 정보도 함께 변경됩니다.\n\n${msgs.join('\n')}\n\n진행할까요?`)) return;

      const fn = httpsCallable(functionsInstance, 'updateStudentAuth');
      const payload = { uid, name };
      if (password) payload.password = password;
      await fn(payload);
    }

    // 2) Firestore 학생 정보 저장
    await updateDoc(doc(db, 'students', uid), {
      name, phone, grade, branch, teacherUid, teacherName, days, classGroup, assignedTags
    });
    // 2-1) 형제 · 자매 (2026.12.11)
    try { await sibSave(uid, s); } catch (e) { console.warn('[형제 · 자매 저장]', e); }
    // 3) 학부모 계정: 이름이 바뀌면 학부모 아이디(이름.p)도 같이 변경
    let parentNote = '';
    if (nameChanged && s.parentUid && typeof window.renameParentAccount === 'function') {
      try { const r = await renameParentAccount({ ...s, id: uid }, s.name, name); if (r === 'renamed') parentNote += ' · 학부모 아이디 변경됨'; else if (r === 'recreated') parentNote += ' · 학부모 계정 새 이름으로 재생성(비밀번호는 학부모 번호)'; }
      catch (e) { parentNote += ' · ※ ' + e.message; }
    }
    const parentPhone = (document.getElementById('edit-parentphone')?.value || '').replace(/[^0-9]/g, '');
    if (parentPhone && typeof window.linkParentAccount === 'function') {
      try {
        const r = await linkParentAccount({ ...s, id: uid, name }, parentPhone);
        if (r === 'created') parentNote = ' · 학부모 계정 생성됨'; else if (r === 'updated') parentNote = ' · 학부모 번호 변경됨';
      } catch (e) { parentNote = ' · ※ 학부모 계정: ' + e.message; }
    }
    showMsg('editStudentMsg', ((nameChanged || password) ? '저장 완료! (로그인 정보 포함)' : '저장 완료!') + parentNote, parentNote.includes('※') ? 'error' : 'success');
    await loadStudents();
    setTimeout(() => closeEditModal(), 900);
  } catch(e) {
    showMsg('editStudentMsg', '오류: ' + authErrMsg(e), 'error');
  }
};

// ── 형제 · 자매 지정 (2026.12.11) ──
//  · students/{uid}.siblingIds = 같은 집 아이들(자기 빼고). 한 명에게 지정하면 묶인 아이들 모두에게 같이 저장
//  · 학부모 앱(parent.html)은 서버 함수 parentKids 가 이것 + 같은 학부모 번호로 아이들을 찾아 위쪽 탭으로 보여 줌
let editSibs = new Set();
const sibEsc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function sibLabel(x) { return `${x.name || ''} <small style="color:var(--muted);font-weight:500;">${sibEsc([x.branch, x.grade, x.classGroup].filter(Boolean).join(' · '))}</small>`; }
function sibRender() {
  const box = document.getElementById('edit-sibChips'); if (!box) return;
  const list = [...editSibs].map((id) => studentsCache.find((x) => x.id === id)).filter(Boolean);
  box.innerHTML = list.length ? list.map((x) => `<span style="display:inline-flex;align-items:center;gap:6px;padding:5px 6px 5px 10px;border:1px solid rgba(91,63,166,0.3);border-radius:6px;background:#fff;font-size:13px;font-weight:700;">${sibLabel(x)}<button type="button" onclick="sibRemove('${x.id}')" style="border:0;background:none;cursor:pointer;font-size:14px;color:#C8341F;padding:0 2px;">×</button></span>`).join('')
    : '<span style="font-size:12px;color:var(--muted);">지정된 형제 · 자매 없음</span>';
}
window.sibSearch = function () {
  const q = (document.getElementById('edit-sibQ')?.value || '').trim();
  const res = document.getElementById('edit-sibRes'); if (!res) return;
  if (!q) { res.innerHTML = ''; return; }
  const hits = studentsCache.filter((x) => x.id !== editingStudentId && !editSibs.has(x.id) && String(x.name || '').includes(q)).slice(0, 8);
  res.innerHTML = hits.length ? hits.map((x) => `<button type="button" onclick="sibAdd('${x.id}')" style="text-align:left;padding:6px 10px;border:1px solid rgba(30,24,56,0.12);border-radius:6px;background:#fff;cursor:pointer;font-family:inherit;font-size:13px;font-weight:700;">+ ${sibLabel(x)}</button>`).join('')
    : '<div style="font-size:12px;color:var(--muted);">찾는 학생이 없어요.</div>';
};
window.sibAdd = function (id) {
  editSibs.add(id);
  const x = studentsCache.find((y) => y.id === id);
  (Array.isArray(x?.siblingIds) ? x.siblingIds : []).forEach((z) => { if (z !== editingStudentId && studentsCache.some((y) => y.id === z)) editSibs.add(z); });   // 그 아이에게 이미 묶인 형제도 같이
  const q = document.getElementById('edit-sibQ'); if (q) q.value = '';
  sibSearch(); sibRender();
};
window.sibRemove = function (id) { editSibs.delete(id); sibRender(); };
async function sibSave(uid, s) {
  const before = new Set(Array.isArray(s.siblingIds) ? s.siblingIds : []);
  const now = new Set([...editSibs].filter((id) => id !== uid));
  if (before.size === now.size && [...now].every((id) => before.has(id))) return;
  const group = [uid, ...now];
  // 묶인 아이들: 서로를 형제로 (자기 빼고)
  for (const m of group) await updateDoc(doc(db, 'students', m), { siblingIds: group.filter((x) => x !== m) });
  // 빠진 아이들: 이 묶음과의 연결을 끊음
  for (const r of before) {
    if (now.has(r)) continue;
    const x = studentsCache.find((y) => y.id === r) || withdrawnCache.find((y) => y.id === r);
    const left = (Array.isArray(x?.siblingIds) ? x.siblingIds : []).filter((z) => !group.includes(z));
    try { await updateDoc(doc(db, 'students', r), { siblingIds: left }); } catch (e) {}
  }
}

// 모달 바깥 클릭 시 닫기
document.getElementById('editStudentModal').addEventListener('click', function(e) {
  if (e.target === this) closeEditModal();
});

// ── 퇴원 (기록 보존) ─────────────────────────────────────────
//  로그인만 막고 모든 기록은 그대로 둠 → 명단에서만 사라짐. 수납 프로그램도 같이 「퇴원」
window.withdrawStudent = async (uid, name, opt) => {
  const o = opt || {};
  const leaveDate = o.leaveDate || (window.billLeave ? window.billLeave.today() : new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10));
  if (!o.silent && !confirm(`${name} 학생을 ${leaveDate}에 퇴원 처리할까요?\n\n` +
    `· 학생·학부모 로그인이 막히고 홈페이지 명단에서 사라집니다\n` +
    `· 주간성취도·보고서·시청기록·숙제·출결 등 이전 기록은 모두 남습니다 (퇴원생 보기에서 복귀 가능)\n` +
    `· 수납 프로그램에서도 「퇴원」으로 바뀌어 다음 달부터 수강료가 생기지 않습니다\n` +
    `· 퇴원일 뒤가 납입 기한인 미납 수강료는 취소되고, 퇴원일까지의 미납과 교재비는 그대로 남습니다`)) return false;
  try {
    await httpsCallable(functionsInstance, 'withdrawStudent')({ uid, leaveDate });
  } catch (e) { alert('퇴원 처리 실패: ' + e.message); return false; }
  let billMsg = '';
  if (!o.skipBilling && window.billLeave) {
    try {
      const b = await window.billLeave.leaveByHomepageStudent(uid, leaveDate);
      billMsg = (b.real.students || b.test.students) ? `\n수납: 퇴원으로 변경${b.real.students ? '' : ' (테스트 수납 기록)'}${b.note || ''}` : '\n수납: 연결된 수납 학생이 없어요';
    } catch (e) { billMsg = '\n※ 수납 연동 실패: ' + e.message; }
  }
  if (!o.silent) alert(`${name} 학생 퇴원 처리 완료 (기록 보존)${billMsg}`);
  await loadStudents();
  return true;
};

// ── 복귀 (퇴원 취소) ────────────────────────────────────────
window.restoreStudent = async (uid, name, opt) => {
  if (!(opt && opt.skipConfirm) && !confirm(`${name} 학생을 다시 재원으로 되돌릴까요?\n\n· 학생·학부모 로그인이 다시 열리고 명단에 다시 보입니다\n· 수납 프로그램도 「재원」으로 바뀌고 퇴원 때 종료된 수강반이 다시 이어집니다`)) return;
  try {
    await httpsCallable(functionsInstance, 'restoreStudent')({ uid });
  } catch (e) { alert('복귀 처리 실패: ' + e.message); return false; }
  let billMsg = '';
  if (window.billLeave) {
    try { const b = await window.billLeave.restoreByHomepageStudent(uid); billMsg = (b.real || b.test) ? '\n수납: 재원으로 변경' : ''; }
    catch (e) { billMsg = '\n※ 수납 연동 실패: ' + e.message; }
  }
  alert(`${name} 학생 복귀 완료${billMsg}`);
  await loadStudents();
  return true;
};

// ── 퇴원생 목록 ─────────────────────────────────────────────
let withdrawnOpen = false;
window.toggleWithdrawnList = function() { withdrawnOpen = !withdrawnOpen; renderWithdrawnList(); };
window.renderWithdrawnList = function() {
  const btn = document.getElementById('withdrawnToggle');
  const el = document.getElementById('withdrawnList');
  if (!btn || !el) return;
  btn.textContent = withdrawnOpen ? `퇴원생 닫기 (${withdrawnCache.length})` : `퇴원생 보기 (${withdrawnCache.length})`;
  el.style.display = withdrawnOpen ? 'block' : 'none';
  if (!withdrawnOpen) return;
  const list = withdrawnCache.slice().sort((a, b) => String(b.leaveDate || '').localeCompare(String(a.leaveDate || '')) || a.name.localeCompare(b.name, 'ko'));
  el.innerHTML = `<div style="font-size:12px;font-weight:700;color:var(--muted);margin-bottom:8px;">퇴원생 ${list.length}명 · 로그인 막힘 · 기록은 모두 보존</div>` +
    (list.length ? list.map(s => `
    <div class="student-item" style="opacity:.75;">
      <div class="student-name">${s.name}</div>
      <span class="student-meta">${s.grade || ''} · ${s.branch || ''}</span>
      <span class="student-meta" style="font-size:11px;">${s.classGroup || '-'}</span>
      <span class="student-meta" style="font-size:11px;color:#D64545;">퇴원 ${s.leaveDate || ''}</span>
      <button class="btn btn-secondary btn-sm" onclick="restoreStudent('${s.id}','${s.name}')">복귀</button>
      <button class="btn btn-danger btn-sm" onclick="deleteStudent('${s.id}','${s.name}')" title="모든 기록까지 완전히 삭제">완전 삭제</button>
    </div>`).join('') : '<div style="color:var(--muted);font-size:13px;">퇴원생이 없습니다.</div>');
};

// ── 완전 삭제 (기록까지 전부 삭제 — 잘못 등록한 학생 등 특별한 경우만) ──
window.deleteStudent = async (uid, name) => {
  if (!confirm(`${name} 학생을 퇴원 처리(완전 삭제)하시겠습니까?\n\n` +
    `· 학생 로그인 계정과 학부모 로그인 계정이 삭제됩니다\n` +
    `· 주간성취도 · 토요클리닉 · 일일테스트 결과 · 학습보고서 · 학부모 댓글 · 영상 시청기록 · 등원 체크 기록이 모두 삭제됩니다\n` +
    `· 숙제 기록에서는 이 학생 이름만 빠집니다\n` +
    `· 수납 프로그램의 납입·미납 기록은 그대로 남습니다 (홈페이지 연결만 끊김)\n\n` +
    `※ 보통 퇴원은 [퇴원] 버튼으로 하세요 (기록 보존). 완전 삭제는 되돌릴 수 없습니다.`)) return;
  if (!confirm(`정말 ${name} 학생의 모든 자료를 삭제할까요?`)) return;
  try {
    const deleteFn = httpsCallable(functionsInstance, 'deleteStudentAccount');
    const res = await deleteFn({ uid });
    const c = (res && res.data && res.data.counts) || {};
    const n = (k) => c[k] || 0;
    // 수납 프로그램 연동: 연결된 수납 학생도 퇴원 + 앞으로 생길 수강료 청구 취소
    let billMsg = '';
    try {
      if (window.billLeave) {
        const b = await window.billLeave.leaveByHomepageStudent(uid, null, { unlink: true });
        billMsg = (b.real.students || b.test.students) ? '\n\n수납: 퇴원 상태로 두고 홈페이지 연결만 끊었어요 (수납 기록 보존)' : '';
      }
    } catch (e) { billMsg = '\n\n※ 수납 퇴원 연동 실패: ' + e.message + '\n수납 페이지에서 직접 퇴원으로 바꿔 주세요.'; }
    alert(`${name} 학생 퇴원 처리 완료\n\n` +
      `학부모 계정 ${n('parents')}개 · 주간성취도 ${n('weeklyReports')}건 · 토요클리닉 ${n('satClinicReports')}건\n` +
      `일일테스트 ${n('dailyTestResults')}건 · 학습보고서 ${n('studentReports')}건 · 댓글 ${n('reportComments')}건\n` +
      `시청기록 ${n('videoProgress')}건 · 등원 체크 ${n('attendance')}건 삭제` + billMsg);
  } catch (e) {
    alert('삭제 중 오류: ' + e.message);
    return;
  }
  await loadStudents();
};

window.deleteAllStudents = async () => {
  if (!confirm(`※ 등록된 학생 ${studentsCache.length}명을 모두 삭제합니다.

Firestore 데이터만 삭제되며, Firebase Auth 계정은 Firebase Console → Authentication에서 별도로 삭제해야 합니다.

계속하시겠습니까?`)) return;
  if (!confirm('정말 삭제하시겠습니까? 되돌릴 수 없습니다.')) return;

  const btn = document.querySelector('[onclick="deleteAllStudents()"]');
  btn.disabled = true; btn.textContent = '삭제 중...';

  let count = 0;
  const BATCH_SIZE = 10;
  for (let i = 0; i < studentsCache.length; i += BATCH_SIZE) {
    const batch = studentsCache.slice(i, i + BATCH_SIZE);
    await Promise.all(batch.map(s => deleteDoc(doc(db, 'students', s.id))));
    count += batch.length;
    btn.textContent = `삭제 중... (${count}/${studentsCache.length})`;
  }

  btn.disabled = false; btn.textContent = '전체 학생 삭제';
  showMsg('createMsg', `${count}명 삭제 완료! Auth 계정은 Firebase Console에서 삭제하세요.`, 'success');
  await loadStudents();
};

// ── 엑셀 업로드 ──
let excelData = [];

function setupExcelDrop() {
  const input = document.getElementById('excelFileInput');
  input.addEventListener('change', e => parseExcel(e.target.files[0]));

  // 드래그 이벤트는 document에 위임 (탭 전환 후에도 동작)
  document.addEventListener('dragover', e => {
    const drop = document.getElementById('excelDrop');
    if (drop && drop.contains(e.target)) {
      e.preventDefault();
      drop.classList.add('drag');
    }
  });

  document.addEventListener('dragleave', e => {
    const drop = document.getElementById('excelDrop');
    if (drop && !drop.contains(e.relatedTarget)) {
      drop.classList.remove('drag');
    }
  });

  document.addEventListener('drop', e => {
    const drop = document.getElementById('excelDrop');
    if (drop && drop.contains(e.target)) {
      e.preventDefault();
      drop.classList.remove('drag');
      parseExcel(e.dataTransfer.files[0]);
    }
  });
}

function parseExcel(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    const wb = XLSX.read(e.target.result, {type:'array'});
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, {header:1});

    // 헤더 제거 후 파싱
    excelData = rows.slice(1).filter(r => r[0]).map(r => {
      const teacherName = String(r[4]||'').trim();
      const dayStr      = String(r[5]||'').trim();
      // 요일 파싱: "월수금" → ["월","수","금"]
      const dayMap = {'월':'월','화':'화','수':'수','목':'목','금':'금','토':'토'};
      const days = dayStr.split('').filter(ch => dayMap[ch]);
      // 선생님 UID 매칭
      const teacher = teachingTeachers().find(t => t.name === teacherName);
      return {
        name: String(r[0]||'').trim(),
        phone: String(r[1]||'').trim().replace(/-/g,''),
        grade: String(r[2]||'').trim(),
        branch: String(r[3]||'').trim() || '평촌관',
        teacherName, teacherUid: teacher?.id || '',
        days,
        parentPhone: String(r[6]||'').replace(/[^0-9]/g, ''),
      };
    });

    document.getElementById('previewCount').textContent = `총 ${excelData.length}명`;
    document.getElementById('previewTable').innerHTML = `
      <tr><th>이름</th><th>전화번호</th><th>학년</th><th>관할</th><th>담당선생님</th><th>요일</th><th>학부모전화</th><th>강의</th></tr>
      ${excelData.map(r => `<tr>
        <td>${r.name}</td>
        <td>${r.phone}</td>
        <td><span class="preview-badge">${r.grade}</span></td>
        <td>${r.branch}</td>
        <td style="color:${r.teacherUid?'var(--gold)':'#D64545'};">${r.teacherName||'-'} ${r.teacherUid?'':'※미매칭'}</td>
        <td>${r.days.join('·')||'-'}</td>
        <td>${r.parentPhone||'-'}</td>
        <td style="color:var(--purple, #5B3FA6);">${recommendTags(r.grade, r.branch, r.teacherName).length}개</td>
      </tr>`).join('')}`;
    document.getElementById('excelPreview').style.display = 'block';
  };
  reader.readAsArrayBuffer(file);
}

window.uploadExcel = async () => {
  if (!excelData.length) return;
  const autoAssign = document.getElementById('e-autoAssign').checked;
  const btn = document.querySelector('#tab-excel .btn-primary');
  btn.disabled = true;
  let ok = 0, skip = 0;
  const failList = [];
  const skipNames = [];

  for (let i = 0; i < excelData.length; i++) {
    const row = excelData[i];
    if (!row.name || !row.phone) continue;
    btn.textContent = `등록 중... (${i+1}/${excelData.length}) 성공:${ok}`;

    const phone = row.phone.replace(/-/g,'').replace(/\s/g,'');

    // 비밀번호 최소 6자리 체크
    if (phone.length < 6) {
      failList.push(`${row.name}: 전화번호 짧음(${phone})`);
      continue;
    }

    try {
      const email = row.name + '@songmath.kr';
      const cred = await createUserWithEmailAndPassword(secondaryAuth, email, phone);
      const assignedTags = autoAssign ? recommendTags(row.grade, row.branch, row.teacherName) : [];
      await setDoc(doc(db, 'students', cred.user.uid), {
        name: row.name, phone: phone,
        grade: row.grade, branch: row.branch,
        teacherUid: row.teacherUid || '',
        teacherName: row.teacherName || '',
        days: row.days || [],
        assignedTags, createdAt: new Date().toISOString()
      });
      ok++;
      if (row.parentPhone && typeof window.linkParentAccount === 'function') {
        try { await linkParentAccount({ id: cred.user.uid, name: row.name }, row.parentPhone); }
        catch (e) { failList.push(`${row.name} 학부모 계정: ${e.message}`); }
      }
    } catch(e) {
      if (e.code === 'auth/email-already-in-use') {
        skip++; skipNames.push(row.name);
      } else if (e.code === 'auth/too-many-requests') {
        // rate limit → 3초 대기 후 재시도
        await new Promise(r => setTimeout(r, 3000));
        i--; // 현재 항목 재시도
        continue;
      } else {
        failList.push(`${row.name}: ${e.code}`);
      }
    }
    // 매 3명마다 500ms 대기
    if ((i + 1) % 3 === 0) await new Promise(r => setTimeout(r, 500));
  }

  let msg = `완료! 신규 ${ok}명 / 중복(스킵) ${skip}명`;
  if (skipNames.length) msg += ` (${skipNames.join(', ')} — 이미 있는 이름. 명단에 안 보이면 학생 관리 탭 「학생 진단」에서 이름 검색)`;
  if (failList.length > 0) msg += ` / 실패 ${failList.length}명: ${failList.join(', ')}`;
  showMsg('excelMsg', msg, ok > 0 ? 'success' : 'error');
  btn.disabled = false; btn.textContent = '일괄 등록';
  await loadStudents();
};

window.downloadTemplate = () => {
  const ws = XLSX.utils.aoa_to_sheet([
    ['이름','전화번호','학년','관할','담당선생님','요일','학부모전화'],
    ['홍길동','01012345678','고1','평촌관','송문찬','월수금','01099990000'],
    ['김철수','01087654321','중3','산본관','송우찬','화목','01088880000'],
    ['이영희','01011112222','고2','평촌관','송문찬','월화수목금',''],
  ]);
  ws['!cols'] = [{wch:10},{wch:14},{wch:6},{wch:8},{wch:10},{wch:10},{wch:14}];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '학생목록');
  XLSX.writeFile(wb, '학생등록양식_v2.xlsx');
};

