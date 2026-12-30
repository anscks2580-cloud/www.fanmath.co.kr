'use strict';
/* ═══════════════════════════════════════════════════════════
   상담신청서 내용 수정 (2026.12.30)
   학생 이름 칸에 학부모 이름을 적는 등 잘못 들어온 상담 신청을 관리부가 바로 고침 (평촌관 · 산본관 공통)
   - 통합 상담 기록 안의 「학생 기본 정보 · 상담신청서」 칸이 그대로 입력 칸으로 바뀜
   - 바뀐 항목만 저장 → 같은 시간에 학부모가 이어서 쓰는 설문 · 진행 상태는 건드리지 않음
   - 설문 응답 · 자가진단 점수는 본인이 답한 것이라 고치지 않음
   - JOIN 시스템에 저장해 둔 상담생 정보(rosterNotes c_상담ID)가 고치기 전 내용과 같으면 함께 바꿈
   ═══════════════════════════════════════════════════════════ */
const CE_AREAS = ['수와 연산', '문자와 식', '함수', '기하', '확률과 통계'];
const CE_SUBJECTS = ['공통수학1', '공통수학2', '대수', '미적분1', '확률과 통계', '미적분2', '기하'];
let ceState = null;   // { cid, old, start }

function cePhone(v) {
  const n = String(v || '').replace(/\D/g, '').slice(0, 11);
  if (n.length < 4) return n;
  if (n.length < 8) return `${n.slice(0, 3)}-${n.slice(3)}`;
  return `${n.slice(0, 3)}-${n.slice(3, n.length - 4)}-${n.slice(-4)}`;
}
function ceFormHtml(d) {
  const e = escapeConsultHtml;
  const ex = d.examScores || {};
  const text = (id, label, v, more = '') => `<label class="ce-f"><span>${label}</span><input type="text" id="ce_${id}" value="${e(v || '')}" autocomplete="off" ${more}></label>`;
  // 예전 신청서처럼 목록에 없는 값이 들어 있으면 그 값도 선택지에 넣어 지워지지 않게 함
  const select = (id, label, v, opts) => {
    const list = opts.map((o) => (Array.isArray(o) ? o : [o, o]));
    if (v && !list.some((o) => o[0] === v)) list.push([v, v]);
    return `<label class="ce-f"><span>${label}</span><select id="ce_${id}"><option value="">선택 안 함</option>${list.map(([k, t]) => `<option value="${e(k)}"${k === v ? ' selected' : ''}>${e(t)}</option>`).join('')}</select></label>`;
  };
  const checks = (id, label, arr, opts) => {
    const on = Array.isArray(arr) ? arr : [];
    const list = [...opts, ...on.filter((v) => !opts.includes(v))];
    return `<div class="ce-f ce-wide" role="group" aria-label="${label}"><span>${label}</span><div class="ce-checks" id="ce_${id}">${list.map((v) => `<label><input type="checkbox" value="${e(v)}"${on.includes(v) ? ' checked' : ''}>${e(v)}</label>`).join('')}</div></div>`;
  };
  const grades = [1, 2, 3, 4, 5, 6].map((n) => `${n}학년`);
  return `<form id="ceForm" onsubmit="event.preventDefault();saveConsultEdit();">
    <div class="ce-grid">
      ${text('studentName', '학생 이름', d.studentName, 'maxlength="40"')}
      ${text('schoolGrade', '학교 / 학년', d.schoolGrade, 'maxlength="60"')}
      ${text('parentPhone', '학부모 연락처', d.parentPhone, 'inputmode="numeric" oninput="this.value=cePhone(this.value)"')}
      ${text('studentPhone', '학생 연락처', d.studentPhone, 'inputmode="numeric" oninput="this.value=cePhone(this.value)"')}
      ${select('level', '과정', d.level, [['초등', '초등부'], ['중등', '중등부'], ['고등', '고등부']])}
      ${select('branch', '지점', d.branch, ['평촌관', '산본관'])}
      ${select('visitWith', '오늘 오신 분', d.visitWith, [['both', '학생과 함께'], ['parent', '학부모님만']])}
    </div>
    <div class="ce-grid" id="ceLow">
      ${select('progressGrade', '진도 학년', d.progressGrade, grades)}
      ${select('progressSemester', '진도 학기', d.progressSemester, ['1학기', '2학기'])}
      ${text('progressUnit', '진도 단원', d.progressUnit)}
    </div>
    <div class="ce-grid" id="ceHigh">
      ${checks('highSubjects', '배운 과목', d.highSubjects, CE_SUBJECTS)}
      ${select('highLevel', '학습 난이도', d.highLevel, ['기본', '응용', '심화'])}
    </div>
    <div class="ce-grid ce-four">
      ${[1, 2, 3, 4].map((n) => text('round' + n, `최근 시험 ${n}회`, ex['round' + n], 'maxlength="7"')).join('')}
    </div>
    <div class="ce-grid">
      ${checks('strongAreas', '자신 있는 영역', d.strongAreas, CE_AREAS)}
      ${checks('weakAreas', '어려워하는 영역', d.weakAreas, CE_AREAS)}
      ${checks('visitPath', '방문 경로', d.visitPath, CONSULT_VISIT_PATHS)}
      ${text('visitPathEtc', '방문 경로 기타', d.visitPathEtc)}
    </div>
    <div class="ce-err" id="ceErr" role="alert"></div>
    <div class="ce-acts">
      <button type="submit" class="btn btn-primary btn-sm" id="ceSave">저장</button>
      <button type="button" class="btn btn-secondary btn-sm" onclick="cancelConsultEdit()">취소</button>
      <span class="cr-muted">설문 응답과 자가진단 점수는 바뀌지 않습니다</span>
    </div>
  </form>`;
}
function ceRead() {
  const v = (id) => document.getElementById('ce_' + id).value.trim();
  const c = (id) => [...document.querySelectorAll(`#ce_${id} input:checked`)].map((x) => x.value);
  const o = {};
  ['studentName', 'schoolGrade', 'parentPhone', 'studentPhone', 'level', 'branch', 'visitWith', 'visitPathEtc'].forEach((k) => { o[k] = v(k); });
  ['visitPath', 'strongAreas', 'weakAreas'].forEach((k) => { o[k] = c(k); });
  o.examScores = { round1: v('round1'), round2: v('round2'), round3: v('round3'), round4: v('round4') };
  if (o.level === '고등') { o.highSubjects = c('highSubjects'); o.highLevel = v('highLevel'); }
  else ['progressGrade', 'progressSemester', 'progressUnit'].forEach((k) => { o[k] = v(k); });
  return o;
}
function ceLevel() {
  const high = document.getElementById('ce_level').value === '고등';
  document.getElementById('ceLow').hidden = high;
  document.getElementById('ceHigh').hidden = !high;
}
// 화면을 처음 열었을 때와 비교해 사람이 바꾼 항목만
function ceChanges() {
  const now = ceRead(), out = {};
  Object.keys(now).forEach((k) => {
    const was = k in ceState.start ? ceState.start[k] : (Array.isArray(now[k]) ? [] : '');
    if (JSON.stringify(now[k]) !== JSON.stringify(was)) out[k] = now[k];
  });
  return out;
}
// 닫기 · 취소 전 확인 (consult.js closeConsultRecord 에서도 부름) — 그만둬도 되면 true
function consultEditLeave() {
  if (!ceState || !document.getElementById('ceForm')) { ceState = null; return true; }
  if (Object.keys(ceChanges()).length && !confirm('고친 내용이 아직 저장되지 않았습니다. 저장하지 않고 닫을까요?')) return false;
  ceState = null;
  return true;
}

window.editConsultForm = async function(cid) {
  await openConsultRecord(cid, 'form');   // 항상 서버의 지금 내용을 불러온 뒤 고침
  const sec = document.getElementById('cr-sec-form');
  const d = window._consultData?.[cid];
  if (crCurrent !== cid || !sec || !d) return;
  sec.innerHTML = '<h4>상담신청서 내용 수정</h4>' + ceFormHtml(d);
  document.getElementById('ce_level').addEventListener('change', ceLevel);
  ceLevel();
  ceState = { cid, old: d, start: ceRead() };
  sec.scrollIntoView({ block: 'start' });
  const n = document.getElementById('ce_studentName'); n.focus({ preventScroll: true }); n.select();
};
window.cancelConsultEdit = function() {
  const cid = ceState?.cid;
  if (consultEditLeave() && cid) openConsultRecord(cid, 'form');
};
window.saveConsultEdit = async function() {
  if (!ceState) return;
  const { cid, old } = ceState;
  const err = document.getElementById('ceErr'), btn = document.getElementById('ceSave');
  const ch = ceChanges();
  err.textContent = '';
  if (!Object.keys(ch).length) { ceState = null; openConsultRecord(cid, 'form'); return; }
  if ('studentName' in ch && !ch.studentName) { err.textContent = '학생 이름을 입력해 주세요.'; return; }
  if ('parentPhone' in ch && ch.parentPhone.replace(/\D/g, '').length < 9) { err.textContent = '학부모 연락처를 정확히 입력해 주세요.'; return; }
  if (('level' in ch && !ch.level) || ('branch' in ch && !ch.branch)) { err.textContent = '과정과 지점을 선택해 주세요.'; return; }
  btn.disabled = true; btn.textContent = '저장 중...';
  try {
    await updateDoc(doc(db, 'consultForms', cid), { ...ch, updatedAt: Timestamp.now(), editedAt: Timestamp.now(), editedBy: auth.currentUser?.email || '' });
  } catch (e) {
    err.textContent = '저장하지 못했습니다: ' + e.message;
    btn.disabled = false; btn.textContent = '저장';
    return;
  }
  let joinFail = false;
  try { await ceSyncJoin(cid, old, ch); } catch (e) { joinFail = true; console.error('[상담 수정 → JOIN]', e); }
  ceState = null;
  showToast(joinFail ? '상담 신청은 수정했습니다. JOIN 시스템 상담생 정보는 바꾸지 못해 직접 확인해 주세요' : '상담 신청 내용을 수정했습니다');
  await openConsultRecord(cid, 'form');   // 목록 자료(consultRows)도 여기서 새 내용으로 바뀜
  if (consultRows.length) renderConsultList();
};
// JOIN 에서는 저장해 둔 상담생 정보가 신청서보다 우선이라, 신청서만 고치면 예전 이름이 계속 보임
// → 저장된 값이 고치기 전 신청서와 같을 때만 새 값으로 (JOIN 에서 따로 고쳐 둔 값은 그대로 둠)
async function ceSyncJoin(cid, old, ch) {
  const map = { studentName: 'name', schoolGrade: 'school', parentPhone: 'parentPhone', studentPhone: 'phone', branch: 'branch' };
  if (!Object.keys(map).some((k) => k in ch)) return;
  const ref = doc(db, 'rosterNotes', 'c_' + cid);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  const n = snap.data();
  if (n.movedTo) return;   // 이미 입학 처리된 학생은 학생 관리에서 수정
  const isPhone = (k) => k === 'parentPhone' || k === 'studentPhone';
  const norm = (k, v) => (isPhone(k) ? String(v || '').replace(/\D/g, '') : String(v || '').replace(/\s/g, ''));
  const up = {};
  Object.entries(map).forEach(([k, j]) => {
    if (!(k in ch)) return;
    const val = isPhone(k) ? ch[k].replace(/\D/g, '') : ch[k];
    if (n.info?.[j] && norm(k, n.info[j]) === norm(k, old[k])) up['info.' + j] = val;
    if ((j === 'name' || j === 'branch') && n[j] && norm(k, n[j]) === norm(k, old[k])) up[j] = val;
  });
  if (Object.keys(up).length) await updateDoc(ref, up);
}
