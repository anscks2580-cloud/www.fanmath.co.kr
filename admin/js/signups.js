'use strict';
/* ═══════════════════════════════════════════════════════════
   가입 승인 (학생 › 가입 승인) — 2026.11.25
   - 새로 온 학생·학부모가 signup.html 에서 직접 가입(카카오·네이버·구글·아이디 + 휴대폰 문자 인증)
     → signups/{uid} 에 「승인 대기」로 들어옴 → 여기서 확인하고 승인
   - 학생 승인: students/{uid} 문서를 만들어 학생 명단에 올림 (관·학년·담당 선생님 지정)
   - 학부모 승인: 자녀(학생)를 골라 parents/{uid} 로 연결
       · 그 학생에 학부모 계정이 아직 없으면 parentUid 로, 이미 있으면 parentUids 목록에 추가
   - 거절: 신청을 「거절」로 바꾸고 그 휴대폰 번호(phones/{번호})를 풀어 줌
   - 평촌관 · 산본관 따로 보고 처리
   - (2026.12.07) 학원이 이미 등록해 둔 학생이 직접 또 가입한 경우 「기존 학생과 통합」을 골라 승인
       → 새로 가입한 계정(아이디·비밀번호)으로 바뀌고 기존 기록(반·수강·출결·숙제·시청·보고서·학부모)은 모두 옮겨지며 기존 계정은 없어짐
       → 서버 함수 studentMerge (_서버함수_추가/계정통합)
   - (2026.12.07) 승인할 때 학년 · 관 · 담당 선생님 · 반 기준으로 강의(수강)와 등원 요일을 자동으로 넣음
       · 강의: 학년·담당 선생님 추천 강의(recommendTags) + 같은 반 학생들이 모두 듣고 있는 강의
       · 등원 요일: 같은 반 학생들이 가장 많이 쓰는 요일
   ═══════════════════════════════════════════════════════════ */
const suEsc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const suPhone = (v) => { const d = String(v || '').replace(/[^0-9]/g, ''); return d.length === 11 ? d.replace(/(\d{3})(\d{4})(\d{4})/, '$1-$2-$3') : d; };
const suVia = { kakao: '카카오', naver: '네이버', google: '구글', id: '아이디' };
const SU_GRADES = ['초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3', 'N수'];
const SU_BRANCHES = ['평촌관', '산본관'];
let suRows = [], suStudents = [], suTeachers = [];
let suDefs = [];   // 「반 · 수강료 설정」에서 만든 반 (2026.12.28) — 아직 학생이 없는 새 반도 고를 수 있게
const suTKey = (v) => String(v || '').replace(/\s/g, '').replace(/(원장|부원장|선생님|쌤|T)+$/i, '');
const suCName = (v) => (window.swcClassName || ((x) => x))(String(v || '').trim());
async function suLoadDefs() {
  try {
    if (window.BL_PREFIX === undefined) await new Promise((res) => { const s = document.createElement('script'); s.src = '/bill-mode.js?v=' + Date.now(); s.onload = s.onerror = res; document.head.appendChild(s); });
    const sn = await getDocs(collection(db, (window.BL_PREFIX || '') + 'billingClasses'));
    suDefs = []; sn.forEach((d) => { const c = d.data(); if (c.active !== false && String(c.name || '').trim()) suDefs.push({ name: suCName(c.name), branch: c.branch || '', tKey: suTKey(c.teacherName), days: Array.isArray(c.days) ? c.days : [] }); });
  } catch (e) { console.warn('[반 설정 불러오기]', e); }
}
let suBranch = 'all', suWant = 'all';

const suTime = (t) => {
  const d = t && t.toDate ? t.toDate() : (t ? new Date(t) : null);
  if (!d || isNaN(d)) return '';
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const suMs = (t) => (t && t.toMillis ? t.toMillis() : (t ? new Date(t).getTime() : 0)) || 0;
const suMsg = (t, err) => { const el = document.getElementById('su-msg'); if (el) { el.innerHTML = t || ''; el.style.color = err ? '#D64545' : '#2E9E5B'; } };

window.initSignupsTab = async function () { await suLoad(); };

async function suLoad() {
  const box = document.getElementById('su-list');
  if (box) box.innerHTML = '<div style="color:var(--muted);font-size:13px;padding:10px;">불러오는 중...</div>';
  try {
    const [a, b, c] = await Promise.all([getDocs(collection(db, 'signups')), getDocs(collection(db, 'students')), getDocs(collection(db, 'teachers'))]);
    suRows = []; a.forEach((d) => suRows.push({ id: d.id, ...d.data() }));
    suStudents = []; b.forEach((d) => { const s = { id: d.id, ...d.data() }; if (s.status !== '퇴원') suStudents.push(s); });
    suTeachers = []; c.forEach((d) => { const t = { id: d.id, ...d.data() }; if (t.role !== 'ta' && t.active !== false) suTeachers.push(t); });
    suStudents.sort((x, y) => String(x.name).localeCompare(String(y.name), 'ko'));
    suTeachers.sort((x, y) => String(x.name).localeCompare(String(y.name), 'ko'));
  } catch (e) {
    if (box) box.innerHTML = `<div style="color:#D64545;font-size:13px;padding:10px;">불러오기 오류: ${suEsc(e.message)}</div>`;
    return;
  }
  await suLoadDefs();
  suRender(); suBadge();
}

function suChip(group, val, label, cur, n) {
  const on = cur === val;
  return `<button type="button" onclick="suSetFilter('${group}','${val}')" style="padding:6px 12px;border-radius:16px;font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;border:1px solid ${on ? 'var(--purple)' : 'var(--border)'};background:${on ? 'var(--purple)' : 'transparent'};color:${on ? '#fff' : 'var(--off-white)'};">${label}${n != null ? ` <b>${n}</b>` : ''}</button>`;
}
window.suSetFilter = function (g, v) { if (g === 'branch') suBranch = v; else suWant = v; suRender(); };

function suTeacherOptions(branch, sel) {
  // 학년·관과 상관없이 모든 선생님을 고를 수 있게 함 — 신청한 관 선생님을 위에, 다른 관 선생님은 아래 묶음으로
  const inB = (t) => !t.branch || t.branch === branch || String(t.branch).includes(branch) || String(t.branch).includes('공통');
  const same = suTeachers.filter(inB), other = suTeachers.filter((t) => !inB(t));
  const opt = (t) => `<option value="${t.id}" ${t.id === sel ? 'selected' : ''}>${suEsc(t.name)}${t.branch ? ' (' + suEsc(t.branch) + ')' : ''}</option>`;
  return '<option value="">담당 선생님 (나중에 지정)</option>'
    + `<optgroup label="${suEsc(branch)}">${same.map(opt).join('')}</optgroup>`
    + (other.length ? `<optgroup label="다른 관">${other.map(opt).join('')}</optgroup>` : '');
}
// 반 목록 — 고른 담당 선생님이 그 관에서 실제로 맡고 있는 반(재원생의 반 이름)만 보여 줌 (2026.12.05)
function suClassOptions(teacherUid, branch, sel) {
  if (!teacherUid) return '<option value="">반 (담당 선생님 먼저 선택)</option><option value="__custom">직접 입력…</option>';
  const m = new Map();
  suStudents.forEach((s) => {
    if (s.teacherUid !== teacherUid || (branch && s.branch !== branch)) return;
    const c = String(s.classGroup || '').trim(); if (!c) return;
    m.set(c, (m.get(c) || 0) + 1);
  });
  const tk = suTKey((suTeachers.find((t) => t.id === teacherUid) || {}).name);
  suDefs.forEach((d) => {
    if ((branch && d.branch !== branch) || (d.tKey && d.tKey !== tk) || m.has(d.name)) return;
    if (suStudents.some((s) => s.branch === d.branch && suCName(s.classGroup) === d.name)) return;   // 학생이 있는 반은 학생 기준 그대로
    m.set(d.name, 0);
  });
  const list = [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ko', { numeric: true }));
  return `<option value="">${list.length ? '반 선택 (나중에 지정)' : '이 선생님 ' + suEsc(branch) + ' 개설 반 없음'}</option>`
    + list.map(([c, n]) => `<option value="${suEsc(c)}" ${sel && sel === c ? 'selected' : ''}>${suEsc(c)} (${n ? n + '명' : '새 반'})</option>`).join('')
    + '<option value="__custom">직접 입력…</option>';
}

// ── 자동 수강신청 (2026.12.07): 학년·관·담당 선생님·반 기준 강의 + 등원 요일 ──
function suAutoEnroll(branch, grade, teacherUid, teacherName, classGroup, skipId) {
  const tags = new Set(typeof recommendTags === 'function' ? recommendTags(grade, branch, teacherName) : []);
  let days = [];
  const peers = classGroup ? suStudents.filter((s) => s.id !== skipId && s.branch === branch && String(s.classGroup || '').trim() === classGroup && (!teacherUid || s.teacherUid === teacherUid)) : [];
  if (peers.length) {
    // 같은 반 학생 모두가 듣는 강의
    let common = null;
    peers.forEach((s) => { const t = new Set(Array.isArray(s.assignedTags) ? s.assignedTags : []); common = common === null ? t : new Set([...common].filter((x) => t.has(x))); });
    (common || []).forEach((t) => tags.add(t));
    // 같은 반에서 가장 많이 쓰는 등원 요일
    const cnt = new Map();
    peers.forEach((s) => { const k = (Array.isArray(s.days) ? s.days : []).join(','); if (k) cnt.set(k, (cnt.get(k) || 0) + 1); });
    const best = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0];
    if (best) days = best[0].split(',');
  }
  if (!days.length && classGroup) { const d = suDefs.find((x) => x.branch === branch && x.name === classGroup); if (d) days = d.days.slice(); }   // 새 반: 반 설정의 수업 요일
  return { tags: [...tags], days, peers: peers.length };
}

// ── 기존 학생과 통합 (2026.12.07): 같은 이름 · 같은 학생 번호 · 같은 학부모 번호인 재원생 ──
function suMergeCands(r) {
  const ph = String(r.phone || '').replace(/[^0-9]/g, ''), pp = String(r.parentPhone || '').replace(/[^0-9]/g, '');
  const d = (v) => String(v || '').replace(/[^0-9]/g, '');
  return suStudents.filter((s) => s.id !== r.id)   // (2026.12.24) 전에 직접 가입했던 학생이 또 가입한 경우도 통합
    .map((s) => {
      let sc = 0; const why = [];
      if (s.name === r.name) { sc += 3; why.push('이름'); }
      if (ph && d(s.phone) === ph) { sc += 4; why.push('학생 번호'); }
      if (pp && d(s.parentPhone) === pp) { sc += 2; why.push('학부모 번호'); }
      if (sc && s.branch === r.branch) sc += 1;
      return { s, sc, why };
    })
    .filter((x) => x.why.length && (x.why.includes('이름') || x.why.includes('학생 번호') || x.why.length >= 2))
    .sort((a, b) => b.sc - a.sc);
}
function suMergeOptions(r, cands, selId) {
  return `<option value="">통합 안 함 (새 학생으로 등록)</option>`
    + cands.map((c) => `<option value="${c.s.id}" ${c.s.id === selId ? 'selected' : ''}>기존 ${suEsc(c.s.name)} · ${suEsc(c.s.branch || '')} ${suEsc(c.s.grade || '')} ${suEsc(c.s.classGroup || '')}${c.s.teacherName ? ' · ' + suEsc(c.s.teacherName) : ''} (같은 ${c.why.join('·')})</option>`).join('');
}
// 통합할 기존 학생을 고르면 관 · 학년 · 담당 · 반을 기존 학생 것으로 채움
window.suMergePick = function (id) {
  const m = document.getElementById('su-m-' + id); if (!m) return;
  const o = suStudents.find((s) => s.id === m.value);
  const note = document.getElementById('su-mn-' + id);
  if (note) note.style.display = o ? '' : 'none';
  if (!o) return;
  const b = document.getElementById('su-b-' + id), g = document.getElementById('su-g-' + id), t = document.getElementById('su-t-' + id), c = document.getElementById('su-cs-' + id);
  if (b && o.branch) { b.value = o.branch; t.innerHTML = suTeacherOptions(o.branch, o.teacherUid || ''); }
  else if (t) t.value = o.teacherUid || '';
  if (g && o.grade) g.value = o.grade;
  if (c) c.innerHTML = suClassOptions(o.teacherUid || '', o.branch || (b && b.value), String(o.classGroup || '').trim());
  const p = document.getElementById('su-p-' + id);
  if (p && !p.value && o.parentPhone) p.value = String(o.parentPhone).replace(/[^0-9]/g, '');
};
window.suClassRefresh = function (id) {
  const b = document.getElementById('su-b-' + id), t = document.getElementById('su-t-' + id), c = document.getElementById('su-cs-' + id), i = document.getElementById('su-c-' + id);
  if (!c) return;
  c.innerHTML = suClassOptions(t ? t.value : '', b ? b.value : '');
  if (i) { i.value = ''; i.style.display = 'none'; }
};
window.suClassPick = function (id) {
  const c = document.getElementById('su-cs-' + id), i = document.getElementById('su-c-' + id);
  if (!c || !i) return;
  if (c.value === '__custom') { i.style.display = ''; i.focus(); } else { i.value = ''; i.style.display = 'none'; }
};
function suStudentOptions(r) {
  const same = suStudents.filter((s) => s.branch === r.branch), other = suStudents.filter((s) => s.branch !== r.branch);
  const guess = same.find((s) => s.name === r.name) || other.find((s) => s.name === r.name);
  const opt = (s) => `<option value="${s.id}" ${guess && guess.id === s.id ? 'selected' : ''}>${suEsc(s.name)} · ${suEsc(s.branch || '')} ${suEsc(s.grade || '')}${s.parentUid ? ' · 학부모 계정 있음' : ''}</option>`;
  return `<option value="">자녀(학생) 선택</option><optgroup label="${suEsc(r.branch)}">${same.map(opt).join('')}</optgroup>${other.length ? `<optgroup label="다른 관">${other.map(opt).join('')}</optgroup>` : ''}`;
}

function suRender() {
  const box = document.getElementById('su-list'); if (!box) return;
  const pend = suRows.filter((r) => r.status === 'pending').sort((a, b) => suMs(a.createdAt) - suMs(b.createdAt));
  const cnt = (f) => pend.filter(f).length;
  const filt = pend.filter((r) => (suBranch === 'all' || r.branch === suBranch) && (suWant === 'all' || r.want === suWant));
  const chips = `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
      ${suChip('branch', 'all', '전체', suBranch, pend.length)}${SU_BRANCHES.map((b) => suChip('branch', b, b, suBranch, cnt((r) => r.branch === b))).join('')}
      <span style="width:12px;"></span>
      ${suChip('want', 'all', '학생 + 학부모', suWant)}${suChip('want', 'student', '학생', suWant, cnt((r) => r.want === 'student'))}${suChip('want', 'parent', '학부모', suWant, cnt((r) => r.want === 'parent'))}
    </div>`;
  const sel = 'padding:7px 8px;border-radius:6px;border:1px solid var(--border);background:var(--bg-card);color:var(--off-white);font-family:inherit;font-size:12px;';
  const rows = filt.map((r) => {
    const via = suVia[r.via] || r.via || '';
    const idLine = r.via === 'id' && r.loginId ? `<div style="font-size:11px;color:var(--muted);">${suEsc(r.loginId)}</div>` : '';
    let setting;
    if (r.want === 'student') {
      const cands = suMergeCands(r);
      // 직접 가입했던 학생은 이름만 같으면 동명이인일 수 있어 학생 번호까지 같을 때만 미리 골라 둠
      const top = cands.find((c) => c.sc >= 4 && (!c.s.selfSignup || c.why.includes('학생 번호')));
      const best = top ? top.s : null;   // 이름+관 또는 학생 번호가 같으면 기본으로 통합 선택
      const bBranch = best ? (best.branch || r.branch) : r.branch, bGrade = best ? (best.grade || r.grade) : r.grade;
      const bT = best ? (best.teacherUid || '') : '', bC = best ? String(best.classGroup || '').trim() : '';
      const mergeHtml = cands.length ? `<div style="margin-bottom:5px;"><select id="su-m-${r.id}" style="${sel}min-width:260px;border-color:#D64545;" onchange="suMergePick('${r.id}')">${suMergeOptions(r, cands, best ? best.id : '')}</select>
          <div id="su-mn-${r.id}" style="font-size:11px;color:#D64545;margin-top:3px;${best ? '' : 'display:none;'}">※ 같은 학생으로 보여요 — 통합하면 새로 가입한 아이디·비밀번호로 바뀌고, 기존 학생의 반·수강·출결·숙제·시청·보고서·학부모 연결은 그대로 옮겨지며 기존 계정은 없어져요</div></div>` : '';
      setting = `${mergeHtml}<div style="display:flex;gap:5px;flex-wrap:wrap;">
          <input id="su-n-${r.id}" value="${suEsc(best ? best.name : r.name)}" style="${sel}width:90px;" title="학생 이름">
          <select id="su-b-${r.id}" style="${sel}" onchange="document.getElementById('su-t-${r.id}').innerHTML=suTeacherOptionsHtml(this.value);suClassRefresh('${r.id}')">${SU_BRANCHES.map((b) => `<option ${b === bBranch ? 'selected' : ''}>${b}</option>`).join('')}</select>
          <select id="su-g-${r.id}" style="${sel}">${SU_GRADES.map((g) => `<option ${g === bGrade ? 'selected' : ''}>${g}</option>`).join('')}</select>
          <select id="su-t-${r.id}" style="${sel}max-width:170px;" onchange="suClassRefresh('${r.id}')">${suTeacherOptions(bBranch, bT)}</select>
          <select id="su-cs-${r.id}" style="${sel}max-width:170px;" onchange="suClassPick('${r.id}')">${suClassOptions(bT, bBranch, bC)}</select>
          <input id="su-c-${r.id}" placeholder="반 이름 입력" style="${sel}width:100px;display:none;">
          <input id="su-p-${r.id}" value="${suEsc(r.parentPhone || (best && best.parentPhone ? String(best.parentPhone).replace(/[^0-9]/g, '') : ''))}" inputmode="tel" placeholder="학부모 휴대폰" style="${sel}width:125px;" title="학부모 계정 — 아이디: 학생 이름 · 비밀번호: 이 번호">
        </div><div style="font-size:11px;color:var(--muted);margin-top:4px;">반·담당 선생님을 고르면 강의(수강)와 등원 요일은 승인할 때 자동으로 들어가요 · 학부모 번호를 넣으면 학부모 계정도 같이 만들어져요 (아이디 학생 이름 · 비밀번호 학부모 번호)</div>`;
    } else {
      setting = `<select id="su-s-${r.id}" style="${sel}min-width:220px;">${suStudentOptions(r)}</select>
        ${suStudents.some((s) => s.name === r.name) ? '' : `<div style="font-size:11px;color:#D64545;margin-top:4px;">※ 「${suEsc(r.name)}」 학생이 명단에 없어요 — 자녀 학생을 먼저 승인 · 등록한 뒤 연결해 주세요</div>`}`;
    }
    return `<tr>
      <td style="white-space:nowrap;font-size:12px;color:var(--muted);">${suTime(r.createdAt)}</td>
      <td><span style="font-size:11px;padding:2px 8px;border-radius:10px;background:${r.branch === '산본관' ? 'rgba(46,120,200,0.12)' : 'rgba(91,63,166,0.12)'};font-weight:700;">${suEsc(r.branch)}</span></td>
      <td style="white-space:nowrap;"><b>${r.want === 'parent' ? '학부모' : '학생'}</b></td>
      <td><b>${suEsc(r.name)}</b>${r.want === 'parent' ? ' <span style="font-size:11px;color:var(--muted);">학부모님</span>' : ''}<div style="font-size:11px;color:var(--muted);">${suEsc(r.school || '')} ${suEsc(r.grade || '')}</div></td>
      <td style="white-space:nowrap;font-size:12px;">${suEsc(suPhone(r.phone))} <span style="color:#2E9E5B;">✓</span></td>
      <td style="white-space:nowrap;font-size:12px;">${suEsc(via)}${idLine}</td>
      <td class="mc-full">${setting}</td>
      <td class="mc-full" style="white-space:nowrap;"><button class="btn-sm" onclick="suApprove('${r.id}')" style="background:var(--gold);color:var(--on-gold);border:none;padding:7px 12px;border-radius:6px;font-weight:700;cursor:pointer;">승인</button>
        <button class="btn-sm" onclick="suReject('${r.id}')" style="background:transparent;color:#D64545;border:1px solid rgba(214,69,69,0.4);padding:6px 10px;border-radius:6px;cursor:pointer;">거절</button></td>
    </tr>`;
  }).join('');
  const done = suRows.filter((r) => r.status !== 'pending').sort((a, b) => suMs(b.doneAt || b.createdAt) - suMs(a.doneAt || a.createdAt)).slice(0, 40);
  const doneHtml = done.length ? `<details style="margin-top:14px;"><summary style="cursor:pointer;font-size:13px;color:var(--muted);">처리한 신청 최근 ${done.length}건</summary>
      <table class="preview-table" style="margin-top:8px;font-size:12px;"><thead><tr><th>처리</th><th>관</th><th>구분</th><th>이름</th><th>휴대폰</th><th>결과</th></tr></thead><tbody>
      ${done.map((r) => `<tr><td>${suTime(r.doneAt)}</td><td>${suEsc(r.branch)}</td><td>${r.want === 'parent' ? '학부모' : '학생'}</td><td>${suEsc(r.name)}${r.linkedName && r.want === 'parent' ? ' → ' + suEsc(r.linkedName) : ''}${r.merged ? ' <span style="color:#5B3FA6;">(기존 ' + suEsc(r.mergedName || '') + ' 통합)</span>' : ''}</td><td>${suEsc(suPhone(r.phone))}</td><td>${r.status === 'approved' ? '<span style="color:#2E9E5B;font-weight:700;">승인</span>' : '<span style="color:#D64545;">거절</span>'}${r.doneBy ? ' · ' + suEsc(r.doneBy) : ''}</td></tr>`).join('')}
      </tbody></table></details>` : '';
  box.innerHTML = chips + (filt.length
    ? `<div style="overflow-x:auto;"><table class="preview-table m-cards" style="font-size:13px;"><thead><tr><th>신청</th><th>관</th><th>구분</th><th>이름 (학교·학년)</th><th>휴대폰</th><th>가입</th><th>승인 설정</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
    : `<div style="color:var(--muted);font-size:13px;padding:14px 4px;">승인 기다리는 신청이 없어요.</div>`) + doneHtml;
}
window.suTeacherOptionsHtml = (branch) => suTeacherOptions(branch, '');

const suWho = () => { const a = window.currentAdmin || {}; return a.name || a.email || ''; };

window.suApprove = async function (uid) {
  const r = suRows.find((x) => x.id === uid); if (!r) return;
  const now = new Date().toISOString();
  try {
    if (r.want === 'student') {
      const name = (document.getElementById('su-n-' + uid).value || '').trim().replace(/\s+/g, '');
      const branch = document.getElementById('su-b-' + uid).value;
      const grade = document.getElementById('su-g-' + uid).value;
      const teacherUid = document.getElementById('su-t-' + uid).value;
      const teacherName = teacherUid ? ((suTeachers.find((t) => t.id === teacherUid) || {}).name || '') : '';
      const csv = (document.getElementById('su-cs-' + uid) || {}).value || '';
      const classGroup = (window.swcClassName || ((x) => x))((csv === '__custom' ? (document.getElementById('su-c-' + uid).value || '') : csv).trim());
      if (!name) { suMsg('학생 이름을 넣어 주세요.', true); return; }
      const pphone = String(document.getElementById('su-p-' + uid)?.value || '').replace(/[^0-9]/g, '');
      if (pphone && !/^01[0-9]{8,9}$/.test(pphone)) { suMsg('학부모 휴대폰 번호를 확인해 주세요.', true); return; }
      const mergeId = (document.getElementById('su-m-' + uid) || {}).value || '';
      const old = mergeId ? suStudents.find((s) => s.id === mergeId) : null;
      // 자동 수강신청 — 강의 + 등원 요일
      const en = suAutoEnroll(branch, grade, teacherUid, teacherName, classGroup, mergeId);
      const enLine = `\n\n자동 수강: 강의 ${en.tags.length}개${en.days.length ? ` · 등원 ${en.days.join('')}` : ''}${classGroup && !en.peers ? ' (같은 반 학생이 없어 학년·담당 기준만)' : ''}`;

      if (old) {
        // ── 기존 학생과 통합 ──
        if (!confirm(`「${old.name}」(${old.branch || ''} ${old.grade || ''} ${old.classGroup || ''}) 기존 학생과 통합해서 승인할까요?\n\n· 로그인은 새로 가입한 계정으로 바뀌어요${r.via === 'id' && r.loginId ? ` (아이디 ${r.loginId})` : ` (${suVia[r.via] || r.via} 간편 로그인)`}\n· 기존 학생의 반·수강·출결·숙제·시청기록·보고서·학부모 연결은 모두 옮겨져요\n· 기존 학생 계정(아이디 ${old.name})은 없어져요${pphone ? `\n· 학부모 계정: 아이디 ${name} · 비밀번호 ${pphone}` : ''}${enLine}`)) return;
        suMsg('통합하는 중이에요… 기록이 많으면 1~2분 걸릴 수 있어요. 창을 닫지 말아 주세요.');
        let res;
        try {
          res = (await httpsCallable(functionsInstance, 'studentMerge')({ newUid: uid, oldUid: old.id, name, branch, grade, teacherUid, teacherName, classGroup, parentPhone: pphone, assignedTags: en.tags, days: en.days })).data || {};
        } catch (e) {
          const m = String(e.message || e.code || '');
          if (/not-found|NOT_FOUND|internal/i.test(e.code || '') && !/학생/.test(m)) { suMsg('통합 기능이 아직 서버에 없어요. 「_서버함수_추가 › 계정통합 › 계정통합_배포.bat」을 한 번 실행한 뒤 다시 승인해 주세요.', true); return; }
          throw e;
        }
        let pNote = res.parentNote ? ` ${suEsc(res.parentNote)}.` : '';
        if (res.needParent && pphone && typeof window.linkParentAccount === 'function') {
          try { await linkParentAccount({ id: uid, name }, pphone); pNote += ` 학부모 계정도 만들었어요 (아이디 ${suEsc(name)} · 비밀번호 ${pphone}).`; }
          catch (e) { pNote += ` ※ 학부모 계정은 만들지 못했어요: ${suEsc(e.message)} — 학생 관리에서 다시 넣어 주세요.`; }
        }
        const n = Object.values(res.moved || {}).reduce((a, b) => a + b, 0);
        suMsg(`${suEsc(old.name)} 학생을 새 가입 계정으로 통합했어요 (기록 ${n}건 옮김).${pNote}${res.authNote ? ' ※ ' + suEsc(res.authNote) : ''}`, pNote.includes('※') || !!res.authNote);
      } else {
        // ── 새 학생으로 등록 ──
        const dup = suStudents.find((s) => s.name === name);
        if (dup && !confirm(`「${name}」 이름의 재원생이 이미 있어요 (${dup.branch || ''} ${dup.grade || ''}).\n\n같은 학생이면 위 「통합」 칸에서 기존 학생을 골라 주세요.\n동명이인이면 그대로 승인하세요. (학부모는 비밀번호로 구분돼요)\n\n새 학생으로 승인할까요?`)) return;
        if (!confirm(`${branch} ${grade} ${name} 학생으로 승인할까요?${pphone ? `\n\n학부모 계정도 같이 만들어요\n· 아이디: ${name}\n· 비밀번호: ${pphone}` : '\n\n(학부모 번호가 없어서 학부모 계정은 만들지 않아요 — 나중에 학생 관리에서 추가)'}${enLine}`)) return;
        await setDoc(doc(db, 'students', uid), {
          name, phone: String(r.phone || ''), grade, branch, school: r.school || '', assignedTags: en.tags,
          teacherUid, teacherName, days: en.days, classGroup, createdAt: now,
          selfSignup: true, signupVia: r.via || '', loginId: r.loginId || '',
        });
        await updateDoc(doc(db, 'signups', uid), { status: 'approved', doneAt: now, doneBy: suWho(), studentId: uid, linkedName: name, branch });
        let pNote = '';
        if (pphone && typeof window.linkParentAccount === 'function') {
          try { await linkParentAccount({ id: uid, name }, pphone); pNote = ` 학부모 계정도 만들었어요 (아이디 ${name} · 비밀번호 ${pphone}).`; }
          catch (e) { pNote = ` ※ 학부모 계정은 만들지 못했어요: ${e.message} — 학생 관리에서 다시 넣어 주세요.`; }
        }
        suMsg(`${branch} ${name} 학생을 승인했어요. 강의 ${en.tags.length}개${en.days.length ? ' · 등원 ' + en.days.join('') : ''} 자동 수강신청됐어요.${pNote}${en.days.length ? '' : ' 등원 요일은 학생 관리에서 지정해 주세요.'}`, pNote.includes('※'));
      }
    } else {
      const sid = document.getElementById('su-s-' + uid).value;
      if (!sid) { suMsg('연결할 자녀(학생)를 골라 주세요.', true); return; }
      const s = suStudents.find((x) => x.id === sid);
      if (!s) { suMsg('학생 정보를 찾지 못했어요. 새로고침 후 다시 해 주세요.', true); return; }
      if (s.branch !== r.branch && !confirm(`신청한 관(${r.branch})과 학생의 관(${s.branch})이 달라요. 그래도 연결할까요?`)) return;
      if (!confirm(`${s.branch} ${s.name} 학생의 학부모로 승인할까요?\n(학부모 휴대폰 ${suPhone(r.phone)})`)) return;
      await setDoc(doc(db, 'parents', uid), {
        studentId: sid, studentName: s.name, phone: String(r.phone || ''), createdAt: now,
        selfSignup: true, signupVia: r.via || '', loginId: r.loginId || '',
      });
      const fresh = await getDoc(doc(db, 'students', sid));
      const sd = fresh.exists() ? fresh.data() : {};
      if (!sd.parentUid) await updateDoc(doc(db, 'students', sid), { parentUid: uid, parentPhone: sd.parentPhone || String(r.phone || '') });
      else {
        const list = Array.isArray(sd.parentUids) ? sd.parentUids.slice() : [];
        if (!list.includes(uid)) list.push(uid);
        await updateDoc(doc(db, 'students', sid), { parentUids: list });
      }
      await updateDoc(doc(db, 'signups', uid), { status: 'approved', doneAt: now, doneBy: suWho(), studentId: sid, linkedName: s.name });
      suMsg(`${s.branch} ${s.name} 학생의 학부모로 승인했어요.`);
    }
    if (typeof loadStudents === 'function') loadStudents().catch(() => {});
    await suLoad();
  } catch (e) { console.error(e); suMsg('승인하지 못했어요: ' + suEsc(e.message || e.code), true); }
};

window.suReject = async function (uid) {
  const r = suRows.find((x) => x.id === uid); if (!r) return;
  if (!confirm(`${r.branch} ${r.want === 'parent' ? r.name + ' 학부모' : r.name + ' 학생'} 가입 신청을 거절할까요?\n(그 휴대폰 번호로 다시 가입할 수 있게 풀어 줍니다)`)) return;
  try {
    await updateDoc(doc(db, 'signups', uid), { status: 'rejected', doneAt: new Date().toISOString(), doneBy: suWho() });
    const pd = String(r.phone || '').replace(/[^0-9]/g, '');
    if (pd) await deleteDoc(doc(db, 'phones', pd)).catch(() => {});
    suMsg('거절했어요.');
    await suLoad();
  } catch (e) { suMsg('처리하지 못했어요: ' + suEsc(e.message || e.code), true); }
};

// 왼쪽 메뉴 「가입 승인」 옆에 대기 건수 표시 (관리자 로그인 확인 뒤 한 번 + 5분마다)
function suBadge() {
  const n = suRows.filter((r) => r.status === 'pending').length;
  // 묶음 메뉴(학생 관리 › 가입 승인)로 바뀐 뒤에는 메뉴 쪽 숫자 표시로 (nav.js) — 2026.12.05
  if (typeof window.adminSetBadge === 'function') { window.adminSetBadge('signups', n); return; }
  document.querySelectorAll('[data-menu="signups"]').forEach((b) => {
    let t = b.querySelector('.su-badge');
    if (!n) { if (t) t.remove(); return; }
    if (!t) { t = document.createElement('b'); t.className = 'su-badge'; t.style.cssText = 'margin-left:6px;background:#D64545;color:#fff;border-radius:9px;padding:1px 7px;font-size:11px;'; b.appendChild(t); }
    t.textContent = n;
  });
}
async function suBadgeRefresh() {
  if (!window.currentAdmin) return;
  try {
    const snap = await getDocs(query(collection(db, 'signups'), where('status', '==', 'pending')));
    const ids = new Set(); snap.forEach((d) => ids.add(d.id));
    suRows = suRows.filter((r) => r.status !== 'pending' || ids.has(r.id));
    snap.forEach((d) => { if (!suRows.some((r) => r.id === d.id)) suRows.push({ id: d.id, ...d.data() }); });
    suBadge();
  } catch (e) { /* 권한 없는 계정이면 표시 안 함 */ }
}
(function wait(n) { if (window.currentAdmin) { suBadgeRefresh(); setInterval(suBadgeRefresh, 5 * 60 * 1000); return; } if (n < 120) setTimeout(() => wait(n + 1), 1000); })(0);
