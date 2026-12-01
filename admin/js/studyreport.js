'use strict';
/* ═══════════════════════════════════════════════════════════
   학습보고서 생성 (관리자)
   - 일일테스트(dailyTests) + 학생별 오답(dailyTestResults)을 월 단위로 모아
     학생별 보고서(studentReports/{월}_{학생uid})를 만든다. 집계·판정 기준은 report-calc.js 한 곳.
   - 상태: draft(초안) → reviewed(선생님 검수 완료) → sent(학부모 발송)
   - 다시 생성하면 숫자는 새로 계산하되, 선생님이 고친 의견(reviewed 이상)은 유지한다.
   ═══════════════════════════════════════════════════════════ */
let srCalc = null;        // report-calc.js 모듈
let srRows = [];          // 현재 조회된 보고서들
let srInited = false;
let srTeachers = [];      // [{id,name,branch}] — 관 구분용

// 선생님 → 관 (평촌관/산본관/공통)
function srBranchOfTeacher(uid, name) {
  const t = srTeachers.find((x) => (uid && x.id === uid) || (name && x.name === name));
  const b = String(t?.branch || '');
  return b.includes('산본') ? '산본관' : b.includes('평촌') ? '평촌관' : b ? '공통' : (name === '관리자' ? '공통' : '미지정');
}

const srEsc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 월말보고서 대상: 초·중등, 반이 과외인 학생 제외
const srIsMiddle = (s) => { const g = String(s?.grade || '').trim(); return !(g.startsWith('고') || /N수|재수|졸업/.test(g)) && !/과외/.test(String(s?.classGroup || '')); };
// Firestore는 배열 안의 배열을 못 받으므로, 혹시 남아 있으면 문자열로 바꿔 저장
function srSanitize(v, inArray) {
  if (Array.isArray(v)) return inArray ? JSON.stringify(v) : v.map((x) => srSanitize(x, true));
  if (v && typeof v === 'object') { const o = {}; for (const k in v) if (v[k] !== undefined) o[k] = srSanitize(v[k], false); return o; }
  return v;
}
function srMsg(text, type) { showMsg('srMsg', text, type || 'success'); }
function srMonthRange(month) { const [y, m] = month.split('-').map(Number); const last = new Date(y, m, 0).getDate(); return [`${month}-01`, `${month}-${String(last).padStart(2, '0')}`]; }

window.initStudyReportTab = async function () {
  if (!srInited) {
    srInited = true;
    // 기본값: 매달 1~5일에는 지난달, 그 뒤로는 이번 달
    const d = new Date(); if (d.getDate() <= 5) d.setDate(0);
    document.getElementById('srMonth').value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    // 동적 import는 문서(admin.html) 기준으로 경로가 잡히므로 사이트 루트의 report-calc.js를 절대 경로로
    try { srCalc = await import(new URL('report-calc.js?v=' + Date.now(), location.href).href); } catch (e) { srMsg('집계 모듈(report-calc.js)을 불러오지 못했습니다: ' + e.message, 'error'); }
    try {
      const ts = await getDocs(collection(db, 'teachers'));
      const sel = document.getElementById('srTeacher');
      const opts = []; ts.forEach((t) => { if (t.data().role !== 'ta') opts.push({ id: t.id, name: t.data().name || '', branch: t.data().branch || '' }); });  // 조교 제외
      srTeachers = opts;
      opts.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
      sel.innerHTML = '<option value="">전체</option>' + opts.map((t) => `<option value="${t.id}">${srEsc(t.name)}</option>`).join('');
    } catch (e) { /* 무시 */ }
  }
  srLoad();
};

// ── 그 달 원본 데이터 읽기 ──
async function srFetchMonth(month) {
  const [from, to] = srMonthRange(month);
  const tSnap = await getDocs(query(collection(db, 'dailyTests'), where('date', '>=', from), where('date', '<=', to)));
  const tests = []; tSnap.forEach((d) => tests.push({ id: d.id, ...d.data() }));
  const rSnap = await getDocs(query(collection(db, 'dailyTestResults'), where('date', '>=', from), where('date', '<=', to)));
  const results = []; rSnap.forEach((d) => results.push({ id: d.id, ...d.data() }));
  // 그 달 결과에 적힌 학년·반 기준으로도 대상 판단 (월말에 진급돼 지금 학년이 고1이어도, 그 달에 중3이었으면 보고서 대상)
  const monthInfo = {};
  // 학년은 시험지 학년(r.grade)이 아니라 반 이름 앞의 학년(예: '고1 3-A' → 고1)을 우선 — 고등반이 중1 시험지를 풀어도 고등으로 판단
  const gradeOfClass = (c) => { const m = /^(초|중|고)\s*(\d)/.exec(String(c || '').trim()); return m ? m[1] + m[2] : ''; };
  results.forEach((r) => { if (!monthInfo[r.studentId] || r.date > monthInfo[r.studentId].date) monthInfo[r.studentId] = { grade: gradeOfClass(r.classGroup) || r.grade || '', classGroup: r.classGroup || '', date: r.date }; });
  const sSnap = await getDocs(collection(db, 'students'));
  const students = [];
  sSnap.forEach((d) => {
    const s = { id: d.id, ...d.data() }; const m = monthInfo[s.id];
    if (s.status === '퇴원') return;
    if (m && m.grade) { if (srIsMiddle(m)) students.push({ ...s, grade: m.grade, classGroup: m.classGroup || s.classGroup }); }   // 그 달 학년·반으로 보고서 작성
    else if (srIsMiddle(s)) students.push(s);
  });
  return { tests, results, students };
}

// ── ① 생성 ──
window.srGenerate = async function (silent = false) {
  const month = document.getElementById('srMonth').value;
  const teacherUid = document.getElementById('srTeacher').value;
  if (!month) { srMsg('보고 월을 골라주세요.', 'error'); return; }
  if (!srCalc) { srMsg('집계 모듈이 준비되지 않았습니다. 새로고침 후 다시 시도해 주세요.', 'error'); return; }
  if (!silent && !confirm(`${month} 보고서를 생성할까요?\n이미 있는 초안은 숫자가 다시 계산됩니다. (검수 완료된 의견은 유지)`)) return;
  srMsg('집계 중...', 'success');
  try {
    const { tests, results, students } = await srFetchMonth(month);
    if (!tests.length) { srMsg(`${month}에 등록된 일일테스트가 없습니다.`, 'error'); return; }
    const byStudent = {};
    results.forEach((r) => (byStudent[r.studentId] = byStudent[r.studentId] || []).push(r));
    const byClass = {};
    results.forEach((r) => { const t = tests.find((x) => x.id === r.testId); const c = t?.classGroup || ''; (byClass[c] = byClass[c] || []).push(r); });
    const existing = {};
    const eSnap = await getDocs(query(collection(db, 'studentReports'), where('month', '==', month)));
    eSnap.forEach((d) => { existing[d.id] = d.data(); });

    let made = 0, skipped = 0, kept = 0; const failed = [];
    const targets = students.filter((s) => byStudent[s.id] && (!teacherUid || s.teacherUid === teacherUid));
    for (const s of targets) {
      const myRes = byStudent[s.id];
      const myTests = tests.filter((t) => myRes.some((r) => r.testId === t.id));
      const cls = myTests[0]?.classGroup || s.classGroup || '';
      const rep = srCalc.buildStudentReport({ student: s, month, tests, results: myRes, classResults: byClass[cls] || [] });
      const id = `${month}_${s.id}`;
      const prev = existing[id];
      if (prev && prev.status === 'sent') { skipped++; continue; }
      const keepComment = prev && prev.status === 'reviewed' && prev.comment;
      const data = {
        ...rep,
        classGroup: cls || rep.classGroup,
        teacherUid: s.teacherUid || myTests[0]?.teacherUid || '',
        teacherName: s.teacherName || myTests[0]?.teacherName || '',
        comment: keepComment ? prev.comment : srCalc.draftComment(rep),
        commentAuto: keepComment ? (prev.commentAuto || '') : srCalc.draftComment(rep),
        status: keepComment ? 'reviewed' : 'draft',
        generatedAt: new Date().toISOString(),
        createdAt: prev?.createdAt || new Date().toISOString(),
      };
      try { await setDoc(doc(db, 'studentReports', id), srSanitize(data)); made++; if (keepComment) kept++; }
      catch (e) { failed.push(`${s.name || id}: ${e.message}`); }
    }
    srMsg(`${failed.length ? '⚠️' : '✅'} ${month} 보고서 ${made}명 생성 (대상 ${targets.length}명 · 검수 의견 유지 ${kept}명 · 발송 완료라 건너뜀 ${skipped}명)${failed.length ? ` · 저장 실패 ${failed.length}명 — ${failed.slice(0, 3).join(' / ')}` : ''}`, failed.length ? 'error' : 'success');
    srLoad();
    return { made, failed, targets: targets.length };
  } catch (e) {
    srMsg('생성 오류: ' + e.message, 'error');
    return { made: 0, failed: ['생성 오류 ' + e.message], targets: 0 };
  }
};

// ── 선생님 입력 현황 (관 › 선생님 › 반: 시험지 수 · 입력 학생 수 · 입력 건수) ──
async function srLoadInput(month, teacherUid) {
  let box = document.getElementById('srInput');
  if (!box) {
    box = document.createElement('div'); box.id = 'srInput';
    box.style.cssText = 'margin:0 0 14px;';
    const stat = document.getElementById('srStat'); stat.parentNode.insertBefore(box, stat);
  }
  box.innerHTML = '<div style="font-size:12px;color:var(--muted);">선생님 입력 현황 불러오는 중...</div>';
  try {
    const [from, to] = srMonthRange(month);
    const tSnap = await getDocs(query(collection(db, 'dailyTests'), where('date', '>=', from), where('date', '<=', to)));
    const rSnap = await getDocs(query(collection(db, 'dailyTestResults'), where('date', '>=', from), where('date', '<=', to)));
    const tests = []; tSnap.forEach((d) => tests.push({ id: d.id, ...d.data() }));
    const res = []; rSnap.forEach((d) => res.push(d.data()));
    const tName = teacherUid ? (srTeachers.find((x) => x.id === teacherUid)?.name || '') : '';
    const agg = {};   // branch → teacher → class → {tests:Set, students:Set, n, allWrong}
    const put = (t, cls) => {
      const br = srBranchOfTeacher(t.teacherUid, t.teacherName);
      const a = ((agg[br] = agg[br] || {})[t.teacherName || '-'] = agg[br][t.teacherName || '-'] || {});
      return (a[cls || '-'] = a[cls || '-'] || { tests: new Set(), students: new Set(), n: 0, allWrong: 0 });
    };
    tests.forEach((t) => { if (!tName || t.teacherName === tName) put(t, t.classGroup).tests.add(t.id); });
    res.forEach((r) => {
      if (tName && r.teacherName !== tName) return;
      const t = tests.find((x) => x.id === r.testId) || { teacherName: r.teacherName };
      const c = put(t, r.classGroup); c.students.add(r.studentName); c.n++;
      if (!r.absent && r.total && (r.wrong || []).length >= r.total) c.allWrong++;
    });
    // 선생님 목록에 있는데 입력이 하나도 없는 분도 표시
    srTeachers.forEach((t) => {
      if (tName && t.name !== tName) return;
      const br = srBranchOfTeacher(t.id, t.name);
      if (br === '공통') return;
      (agg[br] = agg[br] || {})[t.name] = agg[br][t.name] || {};
    });
    const order = ['평촌관', '산본관', '공통', '미지정'];
    const color = { '평촌관': 'var(--purple, #5B3FA6)', '산본관': '#C99A00', '공통': 'var(--muted)', '미지정': 'var(--muted)' };
    const html = order.filter((b) => agg[b]).map((b) => {
      const rows = Object.keys(agg[b]).sort((x, y) => x.localeCompare(y, 'ko')).map((tn) => {
        const cls = agg[b][tn]; const keys = Object.keys(cls).sort((x, y) => x.localeCompare(y, 'ko'));
        if (!keys.length) return `<tr><td>${srEsc(tn)}</td><td colspan="4" style="color:#D64545;">이번 달 입력 없음</td></tr>`;
        return keys.map((k, i) => `<tr><td>${i ? '' : srEsc(tn)}</td><td>${srEsc(k)}</td><td class="r">${cls[k].tests.size}장</td><td class="r">${cls[k].students.size}명</td><td class="r">${cls[k].n}건${cls[k].allWrong ? ` <span style="color:#D64545;font-size:11px;">· 전부 오답 ${cls[k].allWrong}건 확인 필요</span>` : ''}</td></tr>`).join('');
      }).join('');
      return `<div style="margin-bottom:10px;"><div style="font-weight:700;font-size:13px;color:${color[b]};margin:4px 0;">${b}</div>
        <table class="sr-table"><thead><tr><th>선생님</th><th>반</th><th class="r">시험지</th><th class="r">입력 학생</th><th class="r">오답 입력</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    }).join('');
    box.innerHTML = `<div style="font-size:12px;color:var(--muted);letter-spacing:1px;margin-bottom:4px;">📝 ${srEsc(month)} 선생님 입력 현황</div>` + (html || '<div style="font-size:12px;color:var(--muted);">입력된 일일테스트가 없습니다.</div>');
  } catch (e) {
    box.innerHTML = `<div style="font-size:12px;color:#D64545;">입력 현황 오류: ${srEsc(e.message)}</div>`;
  }
}

// ── 현황 조회 ──
window.srLoad = async function () {
  const month = document.getElementById('srMonth').value;
  const teacherUid = document.getElementById('srTeacher').value;
  const body = document.getElementById('srBody');
  if (!month) { srMsg('보고 월을 골라주세요.', 'error'); return; }
  body.innerHTML = '<tr><td colspan="9" style="color:var(--muted);padding:20px;text-align:center;">불러오는 중...</td></tr>';
  srLoadInput(month, teacherUid);   // 선생님 입력 현황(관별) — 보고서가 없어도 항상 보이게
  try {
    const snap = await getDocs(query(collection(db, 'studentReports'), where('month', '==', month)));
    srRows = []; snap.forEach((d) => srRows.push({ id: d.id, ...d.data() }));
    srRows = srRows.filter((r) => !/과외/.test(String(r.classGroup || '')));   // 반이 과외인 학생은 월말보고서 해당 없음
    if (teacherUid) srRows = srRows.filter((r) => r.teacherUid === teacherUid);
    srRows.sort((a, b) => (a.classGroup || '').localeCompare(b.classGroup || '', 'ko') || (a.studentName || '').localeCompare(b.studentName || '', 'ko'));
    const st = { draft: 0, reviewed: 0, sent: 0 };
    srRows.forEach((r) => { st[r.status] = (st[r.status] || 0) + 1; });
    document.getElementById('srStat').innerHTML = srRows.length
      ? `<span>전체 <b>${srRows.length}</b>명</span><span>초안 <b>${st.draft}</b></span><span>검수 완료 <b>${st.reviewed}</b></span><span>발송 <b>${st.sent}</b></span>`
      : '';
    if (!srRows.length) { body.innerHTML = `<tr><td colspan="9" style="color:var(--muted);padding:20px;text-align:center;">${srEsc(month)} 보고서는 아직 만들어지지 않았습니다. 위의 선생님 입력 현황을 확인한 뒤 ① 내보내기 → Claude 정리 → ② 가져오기로 만들어 주세요.</td></tr>`; srMsg(`${month} 조회 완료 — 생성된 보고서 0명`, 'success'); return; }
    const stLabel = { draft: '초안', reviewed: '검수 완료', sent: '발송됨' };
    body.innerHTML = srRows.map((r) => `
      <tr>
        <td style="font-weight:600;color:var(--off-white);">${srEsc(r.studentName)} <span style="font-size:11px;color:var(--muted);">${srEsc(r.grade)}</span></td>
        <td>${srEsc(r.classGroup || '-')}</td>
        <td>${srEsc(r.teacherName || '-')}</td>
        <td class="r">${r.summary?.tests ?? 0}회</td>
        <td class="r">${r.summary?.total ?? 0}</td>
        <td class="r">${r.summary?.pct ?? '-'}%</td>
        <td class="r">${r.summary?.gradeBand ?? '-'}</td>
        <td><span class="sr-st ${r.status || 'none'}">${stLabel[r.status] || r.status || '-'}</span></td>
        <td style="white-space:nowrap;"><a class="sr-link" href="report.html?id=${encodeURIComponent(r.id)}" target="_blank">미리보기</a>${r.status === 'sent' ? ` <a class="sr-link" href="#" style="color:#D97B1A;border-color:rgba(255,179,92,0.4);" onclick="srUnpublish('${r.id}');return false;">공개 취소</a>` : ''} <a class="sr-link" href="#" style="color:#D64545;border-color:rgba(214,69,69,0.3);" onclick="srDeleteReport('${r.id}');return false;">삭제</a></td>
      </tr>`).join('');
  } catch (e) {
    body.innerHTML = `<tr><td colspan="9" style="color:#D64545;padding:20px;text-align:center;">오류: ${srEsc(e.message)}</td></tr>`;
  }
};

// ── ④ 학부모 공개: 검수 완료(reviewed) → 발송(sent). 학부모 페이지·학생 계정에서 열람 가능해짐 ──
window.srPublish = async function () {
  const targets = srRows.filter((r) => r.status === 'reviewed');
  const drafts = srRows.filter((r) => r.status === 'draft').length;
  if (!targets.length) { srMsg(`공개할 검수 완료 보고서가 없습니다.${drafts ? ` (초안 ${drafts}명은 선생님 검수가 먼저 필요합니다)` : ''}`, 'error'); return; }
  if (!confirm(`검수 완료된 ${targets.length}명의 보고서를 학부모에게 공개할까요?${drafts ? `\n(초안 ${drafts}명은 제외됩니다)` : ''}`)) return;
  let n = 0;
  for (const r of targets) {
    await updateDoc(doc(db, 'studentReports', r.id), { status: 'sent', sentAt: new Date().toISOString() });
    n++;
  }
  srMsg(`✅ ${n}명 보고서를 학부모에게 공개했습니다.`, 'success');
  srLoad();
};
window.srUnpublish = async function (id) {
  if (!confirm('이 보고서의 학부모 공개를 취소할까요? (검수 완료 상태로 돌아갑니다)')) return;
  await updateDoc(doc(db, 'studentReports', id), { status: 'reviewed' });
  srLoad();
};

// ── ② 내보내기: Claude에게 줄 파일 (숫자 요약 + 자동 의견) ──
window.srExport = async function () {
  const month = document.getElementById('srMonth').value;
  // 그 달 시험지 원본: 유형이 없는 시험지는 Claude가 PDF를 보고 문항별 단원·유형·난이도를 채워 ③으로 되돌림
  let tests = [], results = [];
  try {
    const [from, to] = srMonthRange(month);
    const tSnap = await getDocs(query(collection(db, 'dailyTests'), where('date', '>=', from), where('date', '<=', to)));
    tSnap.forEach((d) => { const t = d.data(); tests.push({ id: d.id, date: t.date, title: t.title, fileName: t.fileName, grade: t.grade, classGroup: t.classGroup, teacherName: t.teacherName, range: t.range || '', questionCount: t.questionCount, itemsParsed: !!t.itemsParsed, items: t.items || [], downloadURL: t.downloadURL || '' }); });
    tests.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const rSnap = await getDocs(query(collection(db, 'dailyTestResults'), where('date', '>=', from), where('date', '<=', to)));
    rSnap.forEach((d) => { const r = d.data(); results.push({ testId: r.testId, studentId: r.studentId, studentName: r.studentName, grade: r.studentGrade || r.grade, classGroup: r.classGroup || '', teacherName: r.teacherName, date: r.date, total: r.total, wrong: r.wrong || [], absent: !!r.absent }); });
  } catch (e) { /* 시험지 없이도 내보냄 */ }
  const needs = tests.filter((t) => !t.itemsParsed).map((t) => `${t.date} ${t.fileName || t.title}`);
  const out = srRows.map((r) => ({
    id: r.id, month: r.month, studentName: r.studentName, grade: r.grade, classGroup: r.classGroup, teacherName: r.teacherName, status: r.status,
    summary: r.summary, weekly: r.weekly, units: r.units, strong: r.strong, weak: r.weak, diffs: r.diffs, tests: r.tests,
    comment: r.comment,
  }));
  const blob = new Blob([JSON.stringify({ month, exportedAt: new Date().toISOString(),
    note: 'tests[].items 가 비어 있는 시험지(itemsParsed=false)는 PDF를 보고 items=[{n,type,unit,diff(1~5),natRate?}] 를 채워서 ③ 가져오기로 올리면 다시 집계됩니다.',
    testsNeedingClassification: needs, tests, results, reports: out }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `학습보고서_${month}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  srMsg(needs.length ? `내보냈습니다. 유형 분류가 필요한 시험지 ${needs.length}장 — 이 파일과 해당 PDF를 Claude에게 주세요.` : '내보냈습니다. 모든 시험지에 유형이 있어 분류 작업은 필요 없습니다.', 'success');
};

// ── 📦 그 달 시험지 PDF 전부 ZIP (관리자는 Storage 읽기 가능) ──
window.srDownloadPdfZip = async function () {
  const month = document.getElementById('srMonth').value; if (!month) return;
  if (typeof JSZip === 'undefined') { srMsg('ZIP 모듈이 없습니다. 새로고침 후 다시 시도해 주세요.', 'error'); return; }
  const getBlob = (url) => new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest(); xhr.responseType = 'blob';
    xhr.onload = () => xhr.status === 200 ? resolve(xhr.response) : reject(new Error('status ' + xhr.status));
    xhr.onerror = () => reject(new Error('네트워크 오류')); xhr.open('GET', url); xhr.send();
  });
  try {
    const [from, to] = srMonthRange(month);
    const tSnap = await getDocs(query(collection(db, 'dailyTests'), where('date', '>=', from), where('date', '<=', to)));
    const tests = []; tSnap.forEach((d) => tests.push({ id: d.id, ...d.data() }));
    if (!tests.length) { srMsg('이 달에 등록된 시험지가 없습니다.', 'error'); return; }
    const zip = new JSZip(); let n = 0; const fail = [];
    const safe = (x) => String(x || '').replace(/[\\/:*?"<>|]/g, '_');
    for (const t of tests) {
      if (t.source === 'worksheet') continue; // 문제 DB 학습지(학습지만들기.html)로 출제한 시험은 PDF 없이 items가 이미 들어 있음
      srMsg(`PDF 받는 중... (${n + fail.length + 1}/${tests.length})`, 'success');
      try {
        let url = t.downloadURL;
        if (!url && t.filePath) url = await getDownloadURL(ref(storage, t.filePath));
        if (!url) throw new Error('파일 주소 없음');
        const blob = await getBlob(url);
        zip.file(`${t.date}_${safe(t.classGroup || t.grade)}_${t.id}_${safe((t.fileName || t.title || '시험지').replace(/\.pdf$/i, ''))}.pdf`, blob);
        n++;
      } catch (e) { fail.push(`${t.date} ${t.title || ''}: ${e.message}`); }
    }
    if (!n) { srMsg('받은 PDF가 없습니다. ' + fail.join(' / '), 'error'); return; }
    const out = await zip.generateAsync({ type: 'blob' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(out); a.download = `일일테스트_${month}.zip`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    srMsg(`✅ 시험지 ${n}장을 ZIP으로 받았습니다.${fail.length ? ' 실패 ' + fail.length + '장: ' + fail.join(' / ') : ''} 파일명의 날짜_반_ID 가 JSON의 tests[].id 와 맞습니다.`, fail.length ? 'error' : 'success');
  } catch (e) { srMsg('ZIP 오류: ' + e.message, 'error'); }
};

// ── ③ 가져오기: { reports:[{id, comment}] } 형태면 의견만 반영 ──
window.srImport = async function (file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    // 1) 시험지 문항별 유형(items) 반영 → 숫자가 바뀌므로 자동 재집계
    let nt = 0; const ntMiss = [];
    for (const t of (Array.isArray(data) ? [] : (data.tests || []))) {
      if (!t.id || !Array.isArray(t.items) || !t.items.length) continue;
      const items = t.items.map((it) => ({ n: Number(it.n), type: String(it.type || ''), unit: it.unit ? String(it.unit) : undefined, diff: it.diff != null ? Number(it.diff) : undefined, natRate: it.natRate != null ? Number(it.natRate) : null }))
        .map((it) => Object.fromEntries(Object.entries(it).filter(([, v]) => v !== undefined)));
      const patch = { items, itemsParsed: true, itemsSource: 'claude', itemsImportedAt: new Date().toISOString() };
      if (t.range) patch.range = String(t.range);
      try { await updateDoc(doc(db, 'dailyTests', t.id), patch); nt++; }
      catch (e) { ntMiss.push(t.id); }   // 그 사이 지워진 시험지 등은 건너뛰고 계속
      if (nt % 20 === 0) srMsg(`시험지 유형 반영 중... ${nt}장`, 'success');
    }
    // 2) 보고서 생성(집계) — 처음 올릴 때는 보고서 문서가 아직 없으므로 먼저 만든다
    const list = Array.isArray(data) ? data : (data.reports || []);
    srMsg(`시험지 유형 ${nt}장 반영 — 보고서를 만드는 중...`, 'success');
    const g = (await srGenerate(true)) || { made: 0, failed: ['보고서 생성이 멈춤(월·집계 모듈 확인)'], targets: 0 };
    // 3) 의견은 집계 뒤에 덮어써야 남음. 보고서가 없는 학생(퇴원·고등 등)은 건너뜀
    let n2 = 0; const miss = []; const keptRv = [];
    for (const r of list) {
      if (!r.id || typeof r.comment !== 'string' || !r.comment.trim()) continue;
      try {
        const cur = await getDoc(doc(db, 'studentReports', r.id));
        if (!cur.exists()) { miss.push(r.studentName || r.id); continue; }
        if (cur.data().status === 'reviewed' || cur.data().status === 'sent') { keptRv.push(r.studentName || r.id); continue; }   // 선생님이 검수한 의견은 덮어쓰지 않음
        await updateDoc(doc(db, 'studentReports', r.id), { comment: r.comment.trim(), commentImportedAt: new Date().toISOString() });
        n2++;
      } catch (e) { miss.push(r.studentName || r.id); }
    }
    srMsg(`${g.failed.length || !g.made ? '⚠️' : '✅'} 완료 — 시험지 유형 ${nt}장${ntMiss.length ? `(없는 시험지 ${ntMiss.length}장 건너뜀)` : ''} · 보고서 ${g.made}/${g.targets}명 생성${g.failed.length ? ` (저장 실패 ${g.failed.length}명: ${g.failed.slice(0, 3).join(' / ')})` : ''} · 선생님 의견 ${n2}명 반영${keptRv.length ? ` · 검수 완료라 의견 유지 ${keptRv.length}명` : ''}${miss.length ? ` (보고서가 없어 건너뜀: ${miss.join(', ')})` : ''}`, g.failed.length || !g.made ? 'error' : 'success');
    srLoad();
  } catch (e) {
    srMsg('가져오기 오류: ' + e.message, 'error');
  }
};

// ── 보고서 삭제 (한 건 / 그 달 전체) ──
window.srDeleteReport = async function (id) {
  const r = srRows.find((x) => x.id === id);
  if (!confirm(`${r?.studentName || ''} 학생의 ${r?.month || ''} 보고서를 삭제할까요?\n(학부모 화면에서도 사라집니다)`)) return;
  try { await deleteDoc(doc(db, 'studentReports', id)); srMsg('삭제했습니다.', 'success'); srLoad(); }
  catch (e) { srMsg('삭제 오류: ' + e.message, 'error'); }
};
window.srDeleteMonth = async function () {
  const month = document.getElementById('srMonth').value;
  if (!srRows.length) { srMsg('삭제할 보고서가 없습니다. 먼저 조회해 주세요.', 'error'); return; }
  if (!confirm(`${month} 보고서 ${srRows.length}건을 모두 삭제할까요?\n(학부모 화면에서도 사라집니다. 시험지·오답 기록은 남습니다)`)) return;
  if (!confirm('정말 삭제합니다. 되돌릴 수 없습니다.')) return;
  let n = 0;
  for (const r of srRows) { try { await deleteDoc(doc(db, 'studentReports', r.id)); n++; } catch (e) {} }
  srMsg(`✅ ${n}건 삭제했습니다.`, 'success'); srLoad();
};

// ── 원본 정리: 시험지 PDF(Storage) + 시험지 기록 + 오답 기록 삭제. 보고서(studentReports)는 남김 ──
async function srPurgeMonthRaw(month) {
  const [from, to] = srMonthRange(month);
  const tSnap = await getDocs(query(collection(db, 'dailyTests'), where('date', '>=', from), where('date', '<=', to)));
  const rSnap = await getDocs(query(collection(db, 'dailyTestResults'), where('date', '>=', from), where('date', '<=', to)));
  let pdf = 0, tests = 0, results = 0;
  for (const d of tSnap.docs) {
    const t = d.data();
    if (t.filePath) { try { await deleteObject(ref(storage, t.filePath)); pdf++; } catch (e) { /* 이미 없음 */ } }
    await deleteDoc(d.ref); tests++;
  }
  for (const d of rSnap.docs) { await deleteDoc(d.ref); results++; }
  return { pdf, tests, results };
}
window.srPurgeMonth = async function () {
  const month = document.getElementById('srMonth').value; if (!month) return;
  if (!confirm(`${month} 시험지 PDF·시험지 기록·오답 기록을 모두 삭제할까요?\n보고서는 남습니다. 삭제 후에는 이 달 보고서를 다시 만들 수 없습니다.`)) return;
  try { const r = await srPurgeMonthRaw(month); srMsg(`✅ 정리 완료 — PDF ${r.pdf}장 · 시험지 ${r.tests}건 · 오답 ${r.results}건 삭제`, 'success'); }
  catch (e) { srMsg('정리 오류: ' + e.message, 'error'); }
};

// ── 자동 정리: 그 달 보고서가 전부 공개(sent)되고 마지막 공개로부터 7일이 지나면 원본 삭제 (관리자 페이지 열 때 조용히) ──
const SR_PURGE_DAYS = 7;
async function srAutoCleanup() {
  try {
    const tSnap = await getDocs(collection(db, 'dailyTests'));
    if (tSnap.empty) return;
    const months = [...new Set(tSnap.docs.map((d) => String(d.data().date || '').slice(0, 7)).filter(Boolean))];
    const now = Date.now();
    for (const month of months) {
      const rs = await getDocs(query(collection(db, 'studentReports'), where('month', '==', month)));
      if (rs.empty) continue;
      const reps = rs.docs.map((d) => d.data());
      if (!reps.every((r) => r.status === 'sent')) continue;
      const last = Math.max(...reps.map((r) => Date.parse(r.sentAt || 0) || 0));
      if (!last || now - last < SR_PURGE_DAYS * 86400000) continue;
      const r = await srPurgeMonthRaw(month);
      console.log(`[학습보고서] ${month} 원본 자동 정리: PDF ${r.pdf} · 시험지 ${r.tests} · 오답 ${r.results}`);
      const el = document.getElementById('srMsg');
      if (el) showMsg('srMsg', `🧹 ${month} 보고서 공개 ${SR_PURGE_DAYS}일 경과 — 시험지 PDF ${r.pdf}장·기록 ${r.tests + r.results}건을 자동 정리했습니다.`, 'success');
    }
  } catch (e) { console.warn('자동 정리 건너뜀:', e.message); }
}
// 자동 정리는 기본 꺼둠 (용량 비용이 월 수백 원 수준이라 보관이 이득). 켜려면 SR_AUTO_PURGE = true
const SR_AUTO_PURGE = false;
onAuthStateChanged(auth, (u) => { if (u && SR_AUTO_PURGE) setTimeout(() => { if (window.currentAdmin) srAutoCleanup(); }, 6000); });
