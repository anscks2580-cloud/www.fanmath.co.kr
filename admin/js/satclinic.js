'use strict';
/* ═══════════════════════════════════════════════════════════
   토요 추가클리닉 (관리자 조회 · 엑셀)
   - 관(평촌관/산본관)별로 따로 조회: 학생이 속한 관 기준 (학생 없는 '클리닉 없음'은 선생님 관)
   - 분류: (여러 토요일이면 날짜) › 시간대(시작 시간) › 선생님
   - 필터: 관 · 날짜 범위 · 시간대 · 선생님 · 학년 — 날짜만 다시 불러오고 나머지는 바로 다시 그림
   - 학년(중1·중2…)은 제출 때 저장된 값 → 없으면 현재 학생 정보
   - (2026.12.11) 날짜는 「그 주 토요일」 하나만 골라 조회 (고르면 바로 불러옴)
   - (2026.12.11) 선생님이 쓴 내용(시간 · 지참교재 · 클리닉 내용)을 관리자가 「수정」으로 고칠 수 있음
     → 학부모 발송(토요클리닉)은 고친 내용을 그대로 불러옴. 「이 내용으로 학부모 발송」 버튼으로 바로 이동
   ═══════════════════════════════════════════════════════════ */
let satClinicData = [];   // 날짜 범위로 불러온 전체 기록 (가공된 행)
let satClinicView = [];   // 필터를 적용해 화면에 보이는 기록
let scBranch = '평촌관';
try { const b = localStorage.getItem('swc_sc_branch'); if (b === '평촌관' || b === '산본관') scBranch = b; } catch (e) {}

const scEsc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SC_DOW = ['일', '월', '화', '수', '목', '금', '토'];
const scYmd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const scDateLabel = (ymd) => { const d = new Date(ymd + 'T00:00:00'); return `${d.getMonth() + 1}월 ${d.getDate()}일 (${SC_DOW[d.getDay()]})`; };
const SC_GRADE_ORDER = ['초1', '초2', '초3', '초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3', 'N수'];
const scGradeKey = (g) => { const i = SC_GRADE_ORDER.indexOf(g); return i < 0 ? 99 : i; };

// 시간 문자열에서 시작 시간 뽑기 → { key:'10:00', min:600 } / 못 읽으면 { key:'시간 미기재', min:9999 }
function scStartOf(r) {
  if (r.startTime && /^\d{1,2}:\d{2}$/.test(r.startTime)) {
    const [h, m] = r.startTime.split(':').map(Number);
    return { key: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`, min: h * 60 + m };
  }
  const t = String(r.time || '').trim();
  const mt = t.match(/(오전|오후)?\s*(\d{1,2})\s*(?::|시)?\s*(\d{2})?/);
  if (!mt) return { key: '시간 미기재', min: 9999 };
  let h = parseInt(mt[2], 10); const m = mt[3] ? parseInt(mt[3], 10) : 0;
  if (mt[1] === '오후' && h < 12) h += 12;
  else if (!mt[1] && h >= 1 && h <= 7) h += 12;   // 토요일 클리닉: 1~7시는 오후로 봄
  if (h > 23 || m > 59) return { key: '시간 미기재', min: 9999 };
  return { key: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`, min: h * 60 + m };
}
function scBranchOf(r) {
  if (r.branch) return r.branch;
  const s = r.studentId ? studentsCache.find((x) => x.id === r.studentId) : null;
  if (s?.branch) return s.branch;
  return teachersCache.find((t) => t.id === r.teacherUid)?.branch || '';
}
function scGradeOf(r) {
  if (r.studentGrade) return r.studentGrade;
  const s = r.studentId ? studentsCache.find((x) => x.id === r.studentId) : null;
  return s?.grade || '';
}

// 오늘이 속한 주(월~일)의 토요일 — 선생님 페이지 입력 기준과 같음 (일요일이면 어제 토요일)
function scThisSat() {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const sat = new Date(monday); sat.setDate(monday.getDate() + 5);
  return scYmd(sat);
}

// 고를 수 있는 토요일: 2주 전 토요일 ~ 3주 뒤 토요일 (2026.12.11: 2주 전까지 볼 수 있게)
const SC_PAST_WEEKS = 2;
function scMinSat() { const d = new Date(scThisSat() + 'T00:00:00'); d.setDate(d.getDate() - 7 * SC_PAST_WEEKS); return scYmd(d); }
function scSatOptions() {
  const base = new Date(scThisSat() + 'T00:00:00');
  return Array.from({ length: SC_PAST_WEEKS + 4 }, (_, i) => { const d = new Date(base); d.setDate(base.getDate() + (i - SC_PAST_WEEKS) * 7); return scYmd(d); });
}
const scWeekWord = (i) => { const k = i - SC_PAST_WEEKS; return k === 0 ? '이번 주' : k === -1 ? '저번 주' : k < 0 ? `${-k}주 전` : k === 1 ? '다음 주' : `${k}주 뒤`; };
window.initSatClinicTab = async function () {
  if (typeof loadStudents === 'function' && !studentsCache.length) { try { await loadStudents(); } catch (e) {} }
  const sel = document.getElementById('clinicSat');
  const opts = scSatOptions();
  const keep = sel.value;
  sel.innerHTML = opts.map((d, i) => `<option value="${d}">${scWeekWord(i)} 토요일 · ${scDateLabel(d)}</option>`).join('');
  sel.value = opts.includes(keep) ? keep : scThisSat();
  scSyncDates();
  document.getElementById('clinicBranch').value = scBranch;
  scFillTeachers();
  loadSatClinicAdmin();
};
// 고른 토요일 → 예전 시작 · 종료 칸(숨김)에도 같은 날짜 (엑셀 파일 이름 등에 쓰임)
function scSyncDates() {
  const v = document.getElementById('clinicSat').value;
  document.getElementById('clinicDateFrom').value = v;
  document.getElementById('clinicDateTo').value = v;
}
window.scOnSat = function () { scSyncDates(); scEditId = ''; loadSatClinicAdmin(); };

// 선생님 목록: 고른 관에 학생이 있는(또는 그 관 소속) 선생님
function scFillTeachers() {
  const sel = document.getElementById('clinicTeacherFilter');
  const keep = sel.value;
  const ts = teachingTeachers()
    .filter((t) => studentsCache.some((s) => s.teacherUid === t.id && s.branch === scBranch) || t.branch === scBranch || t.branch === '공통')
    .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko'));
  sel.innerHTML = '<option value="">전체 선생님</option>' + ts.map((t) => `<option value="${t.id}">${scEsc(t.name)}</option>`).join('');
  if (ts.some((t) => t.id === keep)) sel.value = keep;
}
// 시간대·학년 목록: 불러온 기록에서 (고른 관 기준)
function scFillSlotsAndGrades() {
  const rows = satClinicData.filter((r) => r.branch === scBranch && !r.isNone);
  const slotSel = document.getElementById('clinicSlotFilter'), gradeSel = document.getElementById('clinicGradeFilter');
  const keepS = slotSel.value, keepG = gradeSel.value;
  const slots = [...new Map(rows.map((r) => [r.slot.key, r.slot])).values()].sort((a, b) => a.min - b.min);
  const grades = [...new Set(rows.map((r) => r.grade || '학년 미기재'))].sort((a, b) => scGradeKey(a) - scGradeKey(b) || a.localeCompare(b, 'ko'));
  slotSel.innerHTML = '<option value="">전체 시간대</option>' + slots.map((s) => `<option value="${scEsc(s.key)}">${scEsc(s.key === '시간 미기재' ? s.key : s.key + ' 시작')}</option>`).join('');
  gradeSel.innerHTML = '<option value="">전체 학년</option>' + grades.map((g) => `<option value="${scEsc(g)}">${scEsc(g)}</option>`).join('');
  if (slots.some((s) => s.key === keepS)) slotSel.value = keepS;
  if (grades.includes(keepG)) gradeSel.value = keepG;
}

window.scOnBranch = function () {
  scBranch = document.getElementById('clinicBranch').value;
  try { localStorage.setItem('swc_sc_branch', scBranch); } catch (e) {}
  document.getElementById('clinicTeacherFilter').value = '';
  document.getElementById('clinicSlotFilter').value = '';
  document.getElementById('clinicGradeFilter').value = '';
  scFillTeachers();
  if (satClinicData.length) { scFillSlotsAndGrades(); scRender(); }
};
window.scOnFilter = function () { if (satClinicData.length) scRender(); };

window.loadSatClinicAdmin = async function () {
  if (document.getElementById('clinicSat')?.value) scSyncDates();
  const fromVal = document.getElementById('clinicDateFrom').value;
  const toVal = document.getElementById('clinicDateTo').value;
  const resEl = document.getElementById('clinicAdminResult');
  if (!fromVal || !toVal) { showMsg('clinicAdminMsg', '토요일을 골라 주세요.', 'error'); return; }
  const minSat = scMinSat();
  if (fromVal < minSat || toVal < minSat) {
    const fi = document.getElementById('clinicDateFrom'), ti = document.getElementById('clinicDateTo');
    fi.min = minSat; ti.min = minSat;
    if (fi.value < minSat) fi.value = minSat;
    if (ti.value < minSat) ti.value = minSat;
    showMsg('clinicAdminMsg', `${scDateLabel(minSat)} 토요일(2주 전)부터만 조회할 수 있어요. 날짜를 맞췄으니 다시 조회해 주세요.`, 'error');
    return;
  }
  showMsg('clinicAdminMsg', '조회 중...', 'success');
  resEl.innerHTML = '';
  try {
    if (typeof loadStudents === 'function' && !studentsCache.length) await loadStudents();
    const snap = await getDocs(query(
      collection(db, 'satClinicReports'),
      where('date', '>=', fromVal),
      where('date', '<=', toVal),
      orderBy('date', 'asc')
    ));
    satClinicData = [];
    snap.forEach((d) => {
      const r = { id: d.id, ...d.data() };
      r.branch = scBranchOf(r);
      r.grade = r.isNone ? '' : scGradeOf(r);
      r.slot = r.isNone ? { key: '', min: 0 } : scStartOf(r);
      satClinicData.push(r);
    });
    scFillSlotsAndGrades();
    scRender();
  } catch (e) {
    showMsg('clinicAdminMsg', '오류: ' + e.message, 'error');
  }
};

function scRender() {
  const resEl = document.getElementById('clinicAdminResult');
  const tUid = document.getElementById('clinicTeacherFilter').value;
  const slot = document.getElementById('clinicSlotFilter').value;
  const grade = document.getElementById('clinicGradeFilter').value;
  const inBranch = satClinicData.filter((r) => r.branch === scBranch || r.branch === '공통');   // 공통 선생님 「없음」 보고는 두 관 모두에
  const none = inBranch.filter((r) => r.isNone && (!tUid || r.teacherUid === tUid));
  satClinicView = inBranch.filter((r) => !r.isNone
    && (!tUid || r.teacherUid === tUid)
    && (!slot || r.slot.key === slot)
    && (!grade || (r.grade || '학년 미기재') === grade));
  // 정렬: 날짜 › 시작 시간 › 선생님 › 학년 › 학생
  satClinicView.sort((a, b) => a.date.localeCompare(b.date) || a.slot.min - b.slot.min
    || (a.teacherName || '').localeCompare(b.teacherName || '', 'ko')
    || scGradeKey(a.grade) - scGradeKey(b.grade) || (a.studentName || '').localeCompare(b.studentName || '', 'ko'));

  const filterNote = [tUid && (teachersCache.find((t) => t.id === tUid)?.name || '') + 'T', slot && (slot === '시간 미기재' ? slot : slot + ' 시작'), grade].filter(Boolean).join(' · ');
  if (!satClinicView.length && !none.length) {
    resEl.innerHTML = '';
    showMsg('clinicAdminMsg', `${scBranch}${filterNote ? ' (' + filterNote + ')' : ''} — 이 토요일에 제출된 토요클리닉이 없습니다.`, 'error');
    const go0 = document.getElementById('clinicSendBtn'); if (go0) go0.style.display = 'none';
    document.getElementById('clinicExcelBtn').style.display = 'none';
    document.getElementById('clinicSmsBtn').style.display = 'none';
    document.getElementById('clinicImgBtns').style.display = 'none';
    document.getElementById('scCanvasWrap').style.display = 'none';
    return;
  }

  const dates = [...new Set(satClinicView.map((r) => r.date))];
  const multiDate = dates.length > 1;
  let html = '';
  dates.forEach((date) => {
    const dayRows = satClinicView.filter((r) => r.date === date);
    const slots = [...new Map(dayRows.map((r) => [r.slot.key, r.slot])).values()].sort((a, b) => a.min - b.min);
    html += `<div class="card" style="margin-bottom:16px;">
      <h3 style="margin-bottom:14px;">${scEsc(scBranch)} · ${scEsc(scDateLabel(date))} <span style="font-size:12px;color:var(--muted);font-weight:400;">${dayRows.length}명</span></h3>`;
    slots.forEach((s) => {
      const sRows = dayRows.filter((r) => r.slot.key === s.key);
      const teachers = [...new Set(sRows.map((r) => r.teacherName || ''))];
      html += `<div style="margin:0 0 18px;">
        <div style="display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:8px;background:rgba(245,197,24,0.16);border:1px solid rgba(245,197,24,0.4);margin-bottom:10px;">
          <b style="font-size:15px;color:var(--purple, #5B3FA6);">${scEsc(s.key === '시간 미기재' ? s.key : s.key + ' 시작')}</b>
          <span style="font-size:12px;color:var(--muted);">${sRows.length}명 · 선생님 ${teachers.length}명</span>
        </div>`;
      teachers.forEach((tn) => {
        const tRows = sRows.filter((r) => (r.teacherName || '') === tn);
        html += `<div style="margin:0 0 12px 8px;">
          <div style="font-weight:700;font-size:13.5px;color:var(--off-white);margin-bottom:6px;">${scEsc(tn)}T <span style="font-weight:400;color:var(--muted);font-size:12px;">${tRows.length}명</span></div>
          <div style="overflow-x:auto;">
            <table class="preview-table" style="width:100%;min-width:640px;">
              <thead><tr><th style="width:90px;">학생명</th><th style="width:60px;">학년</th><th style="width:130px;">시간</th><th style="width:170px;">지참교재</th><th>클리닉 내용</th><th style="width:70px;"></th></tr></thead>
              <tbody>${tRows.map((r) => scEditId === r.id ? `<tr style="background:rgba(245,197,24,0.08);">
                <td style="font-weight:600;">${scEsc(r.studentName)}</td>
                <td>${scEsc(r.grade || '-')}</td>
                <td><input id="scE-time" value="${scEsc(r.time)}" style="${SC_IN}"></td>
                <td><input id="scE-book" value="${scEsc(r.book)}" style="${SC_IN}"></td>
                <td><textarea id="scE-content" rows="3" style="${SC_IN}resize:vertical;">${scEsc(r.content)}</textarea></td>
                <td style="white-space:nowrap;"><button class="btn btn-primary btn-sm" onclick="scSaveEdit('${r.id}')">저장</button><br><button class="btn btn-secondary btn-sm" style="margin-top:4px;" onclick="scEdit('')">취소</button></td>
              </tr>` : `<tr>
                <td style="font-weight:600;">${scEsc(r.studentName)}</td>
                <td>${scEsc(r.grade || '-')}</td>
                <td>${scEsc(r.time)}</td>
                <td>${scEsc(r.book)}</td>
                <td style="max-width:320px;white-space:pre-wrap;">${scEsc(r.content)}${r.adminEditedBy ? `<div style="font-size:11px;color:var(--muted);margin-top:3px;">관리자 수정 · ${scEsc(r.adminEditedBy)}</div>` : ''}</td>
                <td><button class="btn btn-secondary btn-sm" onclick="scEdit('${r.id}')">수정</button></td>
              </tr>`).join('')}</tbody>
            </table>
          </div>
        </div>`;
      });
      html += `</div>`;
    });
    html += `</div>`;
  });
  if (none.length) {
    const byDate = {};
    none.forEach((r) => { (byDate[r.date] = byDate[r.date] || []).push((r.teacherName || '') + 'T'); });
    html += `<div class="card" style="margin-bottom:16px;"><h4 style="font-size:13.5px;margin-bottom:8px;">클리닉 없음 제출 (${scEsc(scBranch)})</h4>
      ${Object.keys(byDate).sort().map((d) => `<div style="font-size:13px;color:var(--muted);margin-bottom:4px;">${scEsc(scDateLabel(d))} — ${byDate[d].map(scEsc).join(', ')}</div>`).join('')}</div>`;
  }
  resEl.innerHTML = html;
  showMsg('clinicAdminMsg', `${scBranch}${filterNote ? ' (' + filterNote + ')' : ''} — 클리닉 ${satClinicView.length}명${multiDate ? ` · 토요일 ${dates.length}회` : ''}${none.length ? ` · 없음 제출 ${none.length}건` : ''}`, 'success');
  document.getElementById('clinicExcelBtn').style.display = satClinicView.length ? 'inline-flex' : 'none';
  document.getElementById('clinicSmsBtn').style.display = satClinicView.length ? 'inline-flex' : 'none';
  document.getElementById('clinicImgBtns').style.display = satClinicView.length ? 'inline-flex' : 'none';
  document.getElementById('scCanvasWrap').style.display = 'none';
  const go = document.getElementById('clinicSendBtn'); if (go) go.style.display = satClinicView.length ? 'inline-flex' : 'none';
}

// ══ (2026.12.11) 관리자 수정 — 시간 · 지참교재 · 클리닉 내용 ══
let scEditId = '';
const SC_IN = 'width:100%;box-sizing:border-box;padding:6px 8px;border:1px solid rgba(30,24,56,0.2);border-radius:6px;font-family:inherit;font-size:12.5px;background:#fff;color:var(--off-white);';
window.scEdit = function (id) { scEditId = id; scRender(); if (id) { const el = document.getElementById('scE-content'); if (el) el.focus(); } };
window.scSaveEdit = async function (id) {
  const r = satClinicData.find((x) => x.id === id); if (!r) return;
  const time = document.getElementById('scE-time').value.trim();
  const book = document.getElementById('scE-book').value.trim();
  const content = document.getElementById('scE-content').value.trim();
  if (!time) { alert('시간을 적어 주세요.'); return; }
  const by = (window.currentAdmin && window.currentAdmin.name) || '관리자';
  try {
    const up = { time, book, content, adminEditedBy: by, adminEditedAt: new Date().toISOString() };
    // 시작 시간(startTime)이 따로 저장된 기록은 고친 시간에 맞춰 같이 고침
    const st = scStartOf({ time });
    if (r.startTime && st.key !== '시간 미기재') up.startTime = st.key;
    await updateDoc(doc(db, 'satClinicReports', id), up);
    Object.assign(r, up); r.slot = scStartOf(r);
    scEditId = '';
    scFillSlotsAndGrades(); scRender();
    showMsg('clinicAdminMsg', `${r.studentName} 학생 토요클리닉 내용을 고쳤어요. 학부모 발송에도 고친 내용으로 들어가요.`, 'success');
  } catch (e) { showMsg('clinicAdminMsg', '저장 실패: ' + e.message, 'error'); }
};
// ══ (2026.12.11) 이 내용으로 학부모 발송 — 같은 관 · 같은 토요일로 「학부모 발송」을 열고 학생을 넣어 둠 ══
window.scGoSend = function () {
  const date = document.getElementById('clinicSat')?.value || document.getElementById('clinicDateFrom').value;
  if (!date) return;
  window.pmPending = { tpl: 'clinic', branch: scBranch, date, addAll: true };
  const btn = document.querySelector('.admin-tab[onclick*="\'parentmsg\'"]');
  if (btn) btn.click(); else alert('학부모 발송 메뉴를 찾지 못했어요.');
};

// ══ 이미지: 화면에 보이는 조회 결과(관·필터 그대로)를 표로 그려 PNG 저장/복사 ══
//   날짜(토요일)별 › 시간대(시작 시간) › 선생님 › 학생 한 줄씩
function scDrawImage() {
  const S2 = 2;                                   // 선명하게 2배
  const cols = [{ h: '시간', w: 78 }, { h: '선생님', w: 70 }, { h: '학생', w: 70 }, { h: '학년', w: 46 }, { h: '지참교재', w: 140 }, { h: '클리닉 내용', w: 270 }];
  const W = cols.reduce((a, c) => a + c.w, 0) + 2;
  const pad = 5, lineH = 16, minRowH = 24, titleH = 34, headH = 24, gap = 10;
  const font = (b, px) => `${b ? 'bold ' : ''}${px}px "Malgun Gothic","Apple SD Gothic Neo",sans-serif`;
  const bands = ['#FFF2CC', '#DDEBF7', '#E2EFDA', '#FCE4D6', '#EDEDED', '#D9E1F2'];
  const canvas = document.getElementById('scCanvas');
  const ctx = canvas.getContext('2d');
  // 글자 줄바꿈
  const wrap = (text, w, f) => {
    ctx.font = f;
    return String(text || '').replace(/\r/g, '').split('\n').flatMap((line) => {
      const out = []; let cur = '';
      for (const ch of line) { if (ctx.measureText(cur + ch).width > w - pad * 2 && cur) { out.push(cur); cur = ch; } else cur += ch; }
      out.push(cur); return out;
    });
  };
  // 배치 계산
  const dates = [...new Set(satClinicView.map((r) => r.date))];
  const plan = dates.map((date) => {
    const rows = satClinicView.filter((r) => r.date === date).map((r) => {
      const book = wrap(r.book, cols[4].w, font(false, 12)), content = wrap(r.content, cols[5].w, font(false, 12));
      return { r, book, content, h: Math.max(minRowH, Math.max(book.length, content.length) * lineH + 8) };
    });
    // 시간 칸은 두 줄(시작 ~ / 끝)이라, 그 시간대 학생이 적어 칸이 낮으면 마지막 줄을 늘려 글자가 넘치지 않게
    [...new Set(rows.map((x) => x.r.slot.key))].forEach((sk) => {
      const g = rows.filter((x) => x.r.slot.key === sk);
      const need = lineH * 2 + 10 - g.reduce((a, x) => a + x.h, 0);
      if (need > 0) g[g.length - 1].h += need;
    });
    return { date, rows, h: titleH + headH + rows.reduce((a, x) => a + x.h, 0) };
  });
  const H = plan.reduce((a, p) => a + p.h, 0) + gap * (plan.length - 1) + 2;
  canvas.width = W * S2; canvas.height = H * S2;
  ctx.setTransform(S2, 0, 0, S2, 0, 0);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'middle';
  const xs = [1]; cols.forEach((c) => xs.push(xs[xs.length - 1] + c.w));
  const cell = (x, y, w, h, bg, lines, bold, size = 12, align = 'center') => {
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(x, y, w, h); }
    ctx.strokeStyle = '#999'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    if (lines == null) return;
    const arr = Array.isArray(lines) ? lines : [String(lines)];
    ctx.fillStyle = '#111'; ctx.font = font(bold, size); ctx.textAlign = align;
    const y0 = y + h / 2 - (arr.length - 1) * lineH / 2;
    arr.forEach((ln, i) => ctx.fillText(ln, align === 'center' ? x + w / 2 : x + pad, y0 + i * lineH));
  };
  let y = 1;
  plan.forEach((p, pi) => {
    if (pi) y += gap;
    cell(1, y, W - 2, titleH, '#FFF2CC', `${scBranch} 토요 추가클리닉 · ${scDateLabel(p.date)} · ${p.rows.length}명`, true, 14);
    y += titleH;
    cols.forEach((c, i) => cell(xs[i], y, c.w, headH, '#F5C518', c.h, true, 12));
    y += headH;
    // 시간대 묶음
    const slots = [...new Set(p.rows.map((x) => x.r.slot.key))];
    slots.forEach((sk, si) => {
      const sRows = p.rows.filter((x) => x.r.slot.key === sk);
      const sTop = y;
      const teachers = [...new Set(sRows.map((x) => x.r.teacherName || ''))];
      teachers.forEach((tn) => {
        const tRows = sRows.filter((x) => (x.r.teacherName || '') === tn);
        const tTop = y;
        tRows.forEach((x) => {
          cell(xs[2], y, cols[2].w, x.h, null, x.r.studentName || '', true, 12);
          cell(xs[3], y, cols[3].w, x.h, null, x.r.grade || '-', false, 12);
          cell(xs[4], y, cols[4].w, x.h, null, x.book, false, 12, 'left');
          cell(xs[5], y, cols[5].w, x.h, null, x.content, false, 12, 'left');
          y += x.h;
        });
        cell(xs[1], tTop, cols[1].w, y - tTop, null, (tn || '') + 'T', true, 12);
      });
      // 시간 칸: 시작 시간 + (모두 같으면) 끝 시간
      const times = [...new Set(sRows.map((x) => x.r.time || ''))];
      let label = [sk + ' 시작'];
      if (sk === '시간 미기재') label = ['미기재'];
      else if (times.length === 1 && times[0]) {
        const parts = String(times[0]).split(/\s*[~\-]\s*/);
        label = parts.length === 2 ? [parts[0] + ' ~', parts[1]] : [times[0]];
      }
      cell(xs[0], sTop, cols[0].w, y - sTop, bands[si % bands.length], label, true, 12);
    });
  });
  ctx.strokeStyle = '#666'; ctx.lineWidth = 1.5; ctx.strokeRect(1.5, 1.5, W - 3, H - 3);
  return canvas;
}
function scImgName() {
  const dates = [...new Set(satClinicView.map((r) => r.date))];
  return `토요클리닉_${scBranch}_${dates.length === 1 ? dates[0] : dates[0] + '~' + dates[dates.length - 1]}.png`;
}
window.scPreviewImage = function () {
  if (!satClinicView.length) { showMsg('clinicAdminMsg', '먼저 조회해 주세요.', 'error'); return; }
  scDrawImage();
  document.getElementById('scCanvasWrap').style.display = 'block';
  document.getElementById('scCanvas').scrollIntoView({ behavior: 'smooth', block: 'center' });
};
window.scDownloadImage = function () {
  if (!satClinicView.length) { showMsg('clinicAdminMsg', '먼저 조회해 주세요.', 'error'); return; }
  const canvas = scDrawImage();
  document.getElementById('scCanvasWrap').style.display = 'block';
  const a = document.createElement('a');
  a.download = scImgName();
  a.href = canvas.toDataURL('image/png'); a.click();
};
window.scCopyImage = async function () {
  if (!satClinicView.length) { showMsg('clinicAdminMsg', '먼저 조회해 주세요.', 'error'); return; }
  const canvas = scDrawImage();
  document.getElementById('scCanvasWrap').style.display = 'block';
  try {
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    showMsg('clinicAdminMsg', '이미지를 복사했습니다. 카톡에 붙여넣기(Ctrl+V) 하세요.', 'success');
  } catch (e) { showMsg('clinicAdminMsg', '복사가 안 되는 브라우저입니다. "이미지 저장"을 써주세요.', 'error'); }
};

window.downloadClinicExcel = function () {
  if (!satClinicView.length) return;
  const fromVal = document.getElementById('clinicDateFrom').value;
  const toVal = document.getElementById('clinicDateTo').value;
  const rows = satClinicView.map((r) => ({
    관: r.branch,
    날짜: r.date,
    시작시간: r.slot.key,
    선생님: r.teacherName,
    학생명: r.studentName,
    학년: r.grade,
    시간: r.time,
    지참교재: r.book,
    클리닉내용: r.content,
    제출일시: r.submittedAt?.toDate?.()?.toLocaleDateString('ko-KR') || '',
  }));
  const header = ['관', '날짜', '시작시간', '선생님', '학생명', '학년', '시간', '지참교재', '클리닉내용', '제출일시'];
  const ws = XLSX.utils.json_to_sheet(rows, { header });
  ws['!cols'] = [{ wch: 8 }, { wch: 12 }, { wch: 9 }, { wch: 10 }, { wch: 8 }, { wch: 6 }, { wch: 16 }, { wch: 20 }, { wch: 50 }, { wch: 12 }];
  const range = XLSX.utils.decode_range(ws['!ref']);
  for (let c = range.s.c; c <= range.e.c; c++) {
    const cell = XLSX.utils.encode_cell({ r: 0, c });
    if (!ws[cell]) continue;
    ws[cell].s = { font: { bold: true, color: { rgb: '1A1230' } }, fill: { fgColor: { rgb: 'F0C040' } }, alignment: { horizontal: 'center' } };
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '토요클리닉');
  XLSX.writeFile(wb, `토요클리닉_${scBranch}_${fromVal}_${toVal}.xlsx`);
};

// ══ 문자 발송용 명단 (.xls) — 문자 발송 프로그램에 그대로 올리는 양식 ══
//   성명(필수) · 핸드폰번호(필수) · 문구1(시간) · 문구2(지참교재) · 문구3(클리닉 내용) + 오른쪽에 안내 문구
//   화면에 보이는 조회 결과(관·필터 그대로) 기준, 학생마다 학생 번호·학부모 번호 한 줄씩
//   토요일이 여러 날이면 날짜별로 파일을 따로 받음 (안내 문구의 날짜가 달라서)
const scPhoneFmt = (v) => {
  const d = String(v || '').replace(/[^0-9]/g, '');
  if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return d;
};
window.downloadClinicSmsList = function () {
  if (!satClinicView.length) { showMsg('clinicAdminMsg', '먼저 조회해 주세요.', 'error'); return; }
  const dates = [...new Set(satClinicView.map((r) => r.date))];
  const noPhone = [];
  let files = 0;
  dates.forEach((date, di) => {
    const d = new Date(date + 'T00:00:00');
    const guide = `[송우찬수학학원 토요클리닉 안내]  \n[성명] 학생의 ${d.getMonth() + 1}월 ${d.getDate()}일 ${SC_DOW[d.getDay()]}요일 추가 클리닉 일정 안내드립니다.  \n \n시간 : [문구1]  \n \n지참 교재 : [문구2] \n\n클리닉 내용 : [문구3]\n \n토요 추가 클리닉은 학생별 학습 상황에 따라 종료 시간이 결정됩니다. 기타 문의 사항 있으신 경우 학원으로 연락 주시면 상세히 안내해 드리겠습니다. 재원생들의 수학 실력 향상을 위해 최선을 다해 지도하겠습니다. 감사합니다.\n`;
    const aoa = [['성명(필수)', '핸드폰번호(필수)', '문구1', '문구2', '문구3', '', '', guide]];
    satClinicView.filter((r) => r.date === date).forEach((r) => {
      const s = r.studentId ? studentsCache.find((x) => x.id === r.studentId) : null;
      const phones = [...new Set([s?.phone, s?.msgPhone || s?.parentPhone, s?.msgPhone ? s?.parentPhone : ''].map(scPhoneFmt).filter(Boolean))];
      if (!phones.length) { noPhone.push(r.studentName || ''); return; }
      phones.forEach((ph) => aoa.push([r.studentName || '', ph, String(r.time || '').trim(), String(r.book || '').trim(), String(r.content || '').trim()]));
    });
    if (aoa.length < 2) return;
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [{ wch: 12 }, { wch: 22 }, { wch: 15 }, { wch: 13 }, { wch: 16 }];
    ws['!merges'] = [{ s: { r: 0, c: 7 }, e: { r: 10, c: 11 } }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '사용자');
    // 여러 파일이면 브라우저가 막지 않게 조금씩 간격을 두고 받음
    setTimeout(() => XLSX.writeFile(wb, `토요클리닉_문자명단_${scBranch}_${date}.xls`, { bookType: 'biff8' }), files * 600);
    files++;
  });
  const uniq = [...new Set(noPhone)];
  if (!files) { showMsg('clinicAdminMsg', '전화번호가 등록된 학생이 없어 명단을 만들 수 없습니다.', 'error'); return; }
  showMsg('clinicAdminMsg', `${scBranch} 문자 발송용 명단을 받았습니다${files > 1 ? ` (토요일별 ${files}개 파일)` : ''}.${uniq.length ? ` ※ 전화번호가 없어 빠진 학생: ${uniq.join(', ')}` : ''}`, uniq.length ? 'error' : 'success');
};
