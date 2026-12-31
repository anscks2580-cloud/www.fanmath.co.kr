'use strict';
/* ═══════════════════════════════════════════════════════════
   등원·하원 (앱 코드 + 관리자 수동) · 앱 설치 현황
   - 학생이 휴대폰(checkin.html)에서 등원 코드 → 하원 코드를 넣으면 attendance/{학생uid_날짜} 에 기록
   - 휴대폰이 없는 학생은 여기서 [등원]·[하원] 버튼으로 수동 기록 (학부모 알림은 똑같이 감)
   - 하원 코드는 settings/dailyOutCode 에 따로 발급 (등원 코드는 settings/dailyCode)
   - 앱 설치 현황: 앱(홈 화면 아이콘)으로 로그인하면 appStatus/{uid} 에 기록됨 (login.html)
   - 평촌관 · 산본관 구분 표시
   모든 파일은 같은 전역 범위를 공유합니다 (db, studentsCache, Timestamp 등)
   ═══════════════════════════════════════════════════════════ */
let cioUnsub = null;
let cioToday = '';
let cioAtt = {};          // 학생uid → 오늘 출석 기록
let cioApp = {};          // uid → appStatus
let cioParentApp = {};    // 학생uid → [학부모 appStatus...]
let cioHasParent = new Set(); // 학부모 계정이 있는 학생uid

function cioTodayStr() {
  const k = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul' }));
  return `${k.getFullYear()}-${String(k.getMonth() + 1).padStart(2, '0')}-${String(k.getDate()).padStart(2, '0')}`;
}
function cioNow() {
  return new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' });
}
function cioEsc(t) { return String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

window.initCheckInOut = async function () {
  cioToday = cioTodayStr();
  loadOutCode();
  if (!studentsCache.length && typeof loadStudents === 'function') await loadStudents();
  await cioLoadAppStatus();
  if (typeof absLoad === 'function') await absLoad();
  // 오늘 출석 기록은 실시간으로 (학생이 휴대폰으로 체크하면 바로 반영)
  if (cioUnsub) { try { cioUnsub(); } catch (e) {} }
  cioUnsub = onSnapshot(query(collection(db, 'attendance'), where('date', '==', cioToday)), (snap) => {
    cioAtt = {};
    snap.forEach((d) => { const r = d.data(); if (r.uid) cioAtt[r.uid] = { id: d.id, ...r }; });
    renderCheckInOut();
  }, (e) => {
    const el = document.getElementById('cioList');
    if (el) el.innerHTML = `<div style="color:#D64545;font-size:13px;">출석 기록을 불러오지 못했습니다: ${cioEsc(e.message)}</div>`;
  });
  renderCheckInOut();
};

async function cioLoadAppStatus() {
  cioApp = {}; cioParentApp = {}; cioHasParent = new Set();
  try {
    const [as, ps] = await Promise.all([getDocs(collection(db, 'appStatus')), getDocs(collection(db, 'parents'))]);
    as.forEach((d) => {
      const a = { uid: d.id, ...d.data() };
      cioApp[d.id] = a;
      if (a.role === 'parent' && a.studentId) (cioParentApp[a.studentId] = cioParentApp[a.studentId] || []).push(a);
    });
    ps.forEach((d) => { const sid = d.data().studentId; if (sid) cioHasParent.add(sid); });
  } catch (e) { console.warn('앱 설치 현황 불러오기 실패', e); }
}

// ── 하원 코드 ──
window.loadOutCode = async function () {
  const disp = document.getElementById('dailyOutCodeDisplay');
  const status = document.getElementById('dailyOutCodeStatus');
  if (!disp) return;
  try {
    const snap = await getDoc(doc(db, 'settings', 'dailyOutCode'));
    if (snap.exists() && snap.data().date === cioTodayStr()) { disp.textContent = snap.data().code; status.textContent = '오늘 발급된 하원 코드입니다.'; }
    else { disp.textContent = '------'; status.textContent = '하원 코드는 수업이 끝날 때 발급해 주세요.'; }
  } catch (e) { status.textContent = '코드 조회 오류: ' + e.message; }
};
window.generateOutCode = async function () {
  const disp = document.getElementById('dailyOutCodeDisplay');
  const status = document.getElementById('dailyOutCodeStatus');
  let code = String(Math.floor(1000 + Math.random() * 9000));
  try {
    const inSnap = await getDoc(doc(db, 'settings', 'dailyCode'));
    if (inSnap.exists() && String(inSnap.data().code) === code) code = String((Number(code) % 9000) + 1000 + 1); // 등원 코드와 겹치지 않게
    await setDoc(doc(db, 'settings', 'dailyOutCode'), { code, date: cioTodayStr(), updatedAt: Timestamp.now() });
    disp.textContent = code;
    status.textContent = `${cioTodayStr()} 하원 코드 발급 완료!`;
  } catch (e) { status.textContent = '발급 실패: ' + e.message; }
};

// ── 수동 등원 / 하원 ──
// (2026.12.11) 「알림 없이 처리」를 켜면 학부모 알림이 가지 않음 (silent · outSilent → 서버 msgOnAttendance 가 건너뜀)
const cioSilentOn = () => !!document.getElementById('cioSilent')?.checked;
// (2026.12.11) 시간을 직접 넣기 — 비워 두면 지금 시각. 「18:05」「1805」「6시 5분」 모두 됨
// (2027.01.01) 「오전 02:55」 「오후 6시 5분」 「6:05 pm」 도 됨 — 처음 채워지는 값이 이 모양이라 그대로 확인하면 끝없이 되묻던 것을 고침
//   저장 형식은 학생 앱 · 출결 패드와 같은 「오후 06:05」 (ko-KR 두 자리)
function cioParseTime(v) {
  let t = String(v ?? '').trim();
  const pm = /오후|p\.?\s*m\.?/i.test(t), am = /오전|a\.?\s*m\.?/i.test(t);
  t = t.replace(/오전|오후|[ap]\.?\s*m\.?/gi, '').trim();
  const m = /^(\d{1,2})\s*[:시.]\s*(\d{1,2})?\s*분?$/.exec(t) || /^(\d{1,2})(\d{2})$/.exec(t) || (pm || am ? /^(\d{1,2})$/.exec(t) : null);
  if (!m) return null;
  let h = +m[1]; const mi = +(m[2] || 0);
  if (pm && h < 12) h += 12;
  if (am && h === 12) h = 0;
  if (h > 23 || mi > 59 || (am && h > 12)) return null;
  return { h, mi, hhmm: `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}` };
}
const cioFmt = (p) => `${p.h < 12 ? '오전' : '오후'} ${String(p.h % 12 || 12).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`;
function cioAskTime(label, def) {
  for (;;) {
    const v = prompt(`${label} 시간을 넣어 주세요 (예: 18:05)\n그대로 확인을 누르면 ${def}`, def);
    if (v === null) return null;
    const t = String(v).trim();
    if (!t || t === String(def).trim()) return def;
    const p = cioParseTime(t);
    if (p) return cioFmt(p);
    alert('시간을 「18:05」처럼 넣어 주세요.');
  }
}
const cioTs = (time) => { const p = cioParseTime(time); return p ? Timestamp.fromDate(new Date(`${cioToday}T${p.hhmm}:00+09:00`)) : Timestamp.now(); };
window.cioManualIn = async function (sid) {
  const s = studentsCache.find((x) => x.id === sid); if (!s) return;
  if (cioAtt[sid]) return;
  // (2026.12.17) 수동 등원은 학생이 안 찍어서 학원이 대신 넣는 것 → 무조건 알림 없이 처리
  const time = cioAskTime(`${s.name} 학생 등원`, cioNow()); if (!time) return;
  if (!confirm(`${s.name} 학생을 ${time} 등원으로 처리할까요?\n수동 등원은 학부모님께 알림이 가지 않아요. (하원 알림은 정상)`)) return;
  try {
    await setDoc(doc(db, 'attendance', `${sid}_${cioToday}`), {
      uid: sid, name: s.name || '', branch: s.branch || '', grade: s.grade || '', classGroup: s.classGroup || '',
      date: cioToday, time, method: 'manual', byUid: (window.currentAdmin && window.currentAdmin.uid) || '', createdAt: time === cioNow() ? Timestamp.now() : cioTs(time),
      silent: true,
    });
  } catch (e) { alert('등원 처리 실패: ' + e.message); }
};
window.cioManualOut = async function (sid) {
  const s = studentsCache.find((x) => x.id === sid); const r = cioAtt[sid];
  if (!s || !r || r.outTime) return;
  const silent = cioSilentOn();
  const time = cioAskTime(`${s.name} 학생 하원`, cioNow()); if (!time) return;
  if (!confirm(`${s.name} 학생을 ${time} 하원으로 처리할까요?\n${silent ? '알림 없이 처리 — 학부모님께 알림이 가지 않아요.' : '학부모님께 하원 알림이 갑니다.'}`)) return;
  try { await updateDoc(doc(db, 'attendance', r.id), { outTime: time, outAt: time === cioNow() ? Timestamp.now() : cioTs(time), outMethod: 'manual', ...(silent ? { outSilent: true } : {}) }); }
  catch (e) { alert('하원 처리 실패: ' + e.message); }
};
// 이미 찍힌 등원 · 하원 시간 고치기 (알림은 다시 가지 않음)
window.cioEditTime = async function (sid, which) {
  const s = studentsCache.find((x) => x.id === sid); const r = cioAtt[sid]; if (!s || !r) return;
  const cur = which === 'out' ? r.outTime : r.time; if (!cur) return;
  const time = cioAskTime(`${s.name} 학생 ${which === 'out' ? '하원' : '등원'} (지금 ${cur})`, cur); if (!time || time === cur || (cioParseTime(cur) || {}).hhmm === cioParseTime(time).hhmm) return;
  if (!confirm(`${s.name} 학생의 ${which === 'out' ? '하원' : '등원'} 시간을 ${cur} → ${time} 으로 고칠까요?`)) return;
  try { await updateDoc(doc(db, 'attendance', r.id), which === 'out' ? { outTime: time, outAt: cioTs(time) } : { time, createdAt: cioTs(time) }); }
  catch (e) { alert('시간 수정 실패: ' + e.message); }
};
window.cioUndo = async function (sid, which) {
  const s = studentsCache.find((x) => x.id === sid); const r = cioAtt[sid]; if (!s || !r) return;
  if (which === 'out') {
    if (!confirm(`${s.name} 학생의 하원 기록(${r.outTime})을 취소할까요? (알림은 이미 갔을 수 있어요)`)) return;
    try { await updateDoc(doc(db, 'attendance', r.id), { outTime: null, outAt: null, outMethod: null }); } catch (e) { alert('취소 실패: ' + e.message); }
  } else {
    if (!confirm(`${s.name} 학생의 오늘 등원 기록(${r.time})을 지울까요? (알림은 이미 갔을 수 있어요)`)) return;
    try { await deleteDoc(doc(db, 'attendance', r.id)); } catch (e) { alert('삭제 실패: ' + e.message); }
  }
};

window.renderCheckInOut = function () {
  const el = document.getElementById('cioList'); if (!el) return;
  const branch = document.getElementById('cioBranch')?.value || '';
  const onlyToday = true;   // (2026.12.11) 항상 오늘 수업 학생만 (오늘 기록이 있는 학생은 포함)
  const dayName = ['일', '월', '화', '수', '목', '금', '토'][new Date(cioToday + 'T00:00:00').getDay()];
  const lbl = document.getElementById('cioDateLabel'); if (lbl) lbl.textContent = `${cioToday} (${dayName})`;

  let list = studentsCache.filter((s) => (!branch || s.branch === branch) && (!onlyToday || (s.days || []).includes(dayName) || cioAtt[s.id]));
  // (2026.12.11) 아직 등원 체크 안 한 학생 → 결석(사유서) → 등원 중 → 하원 끝 순서
  const absTodayMap = typeof absMapFor === 'function' ? absMapFor(cioToday) : {};
  const rank = (s) => { const r = cioAtt[s.id]; if (!r) return absTodayMap[s.id] ? 1 : 0; return r.outTime ? 3 : 2; };
  list.sort((a, b) => rank(a) - rank(b) || (a.classGroup || '').localeCompare(b.classGroup || '', 'ko', { numeric: true }) || (a.name || '').localeCompare(b.name || '', 'ko'));

  const ok = (t) => `<span style="color:#2E9E5B;font-weight:700;">${t}</span>`;
  const no = (t) => `<span style="color:#B3ADC6;">${t}</span>`;
  const cell = 'padding:8px 6px;border-bottom:1px solid rgba(30,24,56,0.07);font-size:13px;vertical-align:middle;white-space:nowrap;';
  const btn = (txt, on, bg) => `<button class="btn btn-sm" onclick="${on}" style="padding:4px 10px;font-size:12px;background:${bg};color:#fff;border:none;">${txt}</button>`;
  const small = (txt, on) => `<a href="#" onclick="${on};return false;" style="font-size:11px;color:var(--muted);margin-left:4px;">${txt}</a>`;

  const byBranch = {};
  list.forEach((s) => { (byBranch[s.branch || '미지정'] = byBranch[s.branch || '미지정'] || []).push(s); });
  const branchColor = (b) => b === '산본관' ? '#C99A0A' : '#5B3FA6';

  let html = '';
  let tot = 0, nIn = 0, nOut = 0, nStuApp = 0, nParApp = 0, nPush = 0, nAbs = 0;
  const absToday = typeof absMapFor === 'function' ? absMapFor(cioToday) : null;
  const bOrder = (b) => b === '평촌관' ? 0 : b === '산본관' ? 1 : 2;
  Object.keys(byBranch).sort((x, y) => bOrder(x) - bOrder(y)).forEach((b) => {
    let lastRank = -1;
    const RANK_NAME = ['아직 등원 체크 안 함', '결석 (사유서)', '등원 · 아직 하원 전', '하원 끝'];
    const RANK_COLOR = ['#C8541F', '#C8541F', '#5B3FA6', '#2E9E5B'];
    const rows = byBranch[b].map((s) => {
      tot++;
      const rk = rank(s); const head = rk !== lastRank ? (lastRank = rk, `<tr><td colspan="6" style="padding:10px 6px 4px;font-size:12px;font-weight:800;color:${RANK_COLOR[rk]};">${RANK_NAME[rk]} · ${byBranch[b].filter((x) => rank(x) === rk).length}명</td></tr>`) : '';
      const r = cioAtt[s.id];
      if (r) nIn++; if (r && r.outTime) nOut++;
      const sa = cioApp[s.id]; if (sa) nStuApp++;
      const pa = cioParentApp[s.id] || []; if (pa.length) nParApp++;
      const push = pa.some((x) => x.pushOn); if (push) nPush++;
      const ab = !r && absToday ? absToday[s.id] : null;
      if (ab) nAbs++;
      const inCell = r
        ? `${ok(cioEsc(r.time))} <small style="color:var(--muted);">${{ manual: '수동', face: '얼굴', pad: '패드', legacy: '이전 시스템' }[r.method] || '앱'}${r.silent ? ' · 알림 없음' : ''}</small>${small('시간 수정', `cioEditTime('${s.id}','in')`)}${small('취소', `cioUndo('${s.id}','in')`)}`
        : ab ? `<span style="color:#C8541F;font-weight:800;" title="${cioEsc(ab.detail || '')}">결석</span> <small style="color:#C8541F;">${cioEsc(ab.reason || '')}${ab.source === 'phone' ? ' · 전화' : ''}</small>${small('등원', `cioManualIn('${s.id}')`)}`
        : btn('등원', `cioManualIn('${s.id}')`, '#5B3FA6');
      const outCell = !r ? no('-')
        : r.outTime ? `${ok(cioEsc(r.outTime))} <small style="color:var(--muted);">${{ manual: '수동', face: '얼굴', pad: '패드' }[r.outMethod] || '앱'}${r.outSilent ? ' · 알림 없음' : ''}</small>${small('시간 수정', `cioEditTime('${s.id}','out')`)}${small('취소', `cioUndo('${s.id}','out')`)}`
        : btn('하원', `cioManualOut('${s.id}')`, '#2E9E5B');
      const stuCell = sa ? ok('✓ 설치') : no('미설치');
      const parCell = !cioHasParent.has(s.id) ? no('계정 없음')
        : pa.length ? `${ok('✓ 설치')} ${push ? '<span title="알림 켜짐" style="font-size:11px;color:#2E9E5B;font-weight:700;">알림 켬</span>' : '<span title="알림 꺼짐" style="font-size:11px;color:#999;">알림 끔</span>'}`
        : no('미설치');
      return `${head}<tr style="${rk === 0 ? 'background:#FFF7F2;' : ''}">
        <td style="${cell}color:var(--muted);">${cioEsc(s.classGroup || '-')}</td>
        <td style="${cell}"><b>${cioEsc(s.name)}</b> <small style="color:var(--muted);">${cioEsc(s.grade || '')}</small></td>
        <td style="${cell}">${inCell}</td>
        <td style="${cell}">${outCell}</td>
        <td style="${cell}">${stuCell}</td>
        <td style="${cell}">${parCell}</td>
      </tr>`;
    }).join('');
    const folded = !!cioGetFold()['br_' + b];
    const bIn = byBranch[b].filter((x) => cioAtt[x.id]).length, bOut = byBranch[b].filter((x) => cioAtt[x.id] && cioAtt[x.id].outTime).length;
    html += `<div onclick="toggleCioBranch('${cioEsc(b)}')" style="cursor:pointer;user-select:none;display:flex;align-items:center;gap:8px;font-weight:800;color:${branchColor(b)};margin:16px 0 6px;font-size:14px;padding:6px 8px;border-radius:8px;background:rgba(30,24,56,0.03);">
        <span style="display:inline-block;transition:transform .2s;${folded ? 'transform:rotate(-90deg);' : ''}">▼</span>
        <span>${cioEsc(b)} · ${byBranch[b].length}명</span>
        <span style="font-size:12px;font-weight:600;color:var(--muted);">등원 ${bIn} · 하원 ${bOut}</span>
      </div>
      <div style="overflow-x:auto;${folded ? 'display:none;' : ''}"><table style="width:100%;border-collapse:collapse;min-width:620px;">
        <thead><tr style="text-align:left;font-size:11.5px;color:var(--muted);">
          <th style="padding:6px;">반</th><th style="padding:6px;">이름</th><th style="padding:6px;">등원</th><th style="padding:6px;">하원</th><th style="padding:6px;">학생 앱</th><th style="padding:6px;">학부모 앱 · 알림</th>
        </tr></thead><tbody>${rows}</tbody></table></div>`;
  });
  el.innerHTML = html || `<div style="color:var(--muted);padding:12px 0;">${onlyToday ? dayName + '요일 수업 학생이 없습니다.' : '학생이 없습니다.'}</div>`;
  const sum = document.getElementById('cioSummary');
  if (sum) sum.innerHTML = tot ? `대상 <b>${tot}</b>명 · 등원 <b style="color:#5B3FA6;">${nIn}</b> · 하원 <b style="color:#2E9E5B;">${nOut}</b> · 결석(사유서) <b style="color:#C8541F;">${nAbs}</b> · 아직 등원 전 <b style="color:#C8541F;">${tot - nIn - nAbs}</b>
    <span style="margin-left:10px;color:var(--muted);">| 학생 앱 ${nStuApp}/${tot} · 학부모 앱 ${nParApp}/${tot} (알림 켜짐 ${nPush})</span>` : '';
  cioApplyCardFold();
};

window.cioRefreshApp = async function () { await cioLoadAppStatus(); renderCheckInOut(); };

// ── 접기 / 펼치기 (카드 전체 · 관별 표) — 카드는 기본 접힘, 상태는 이 컴퓨터에 기억 ──
function cioGetFold() { try { return JSON.parse(localStorage.getItem('cio_fold') || '{}'); } catch (e) { return {}; } }
function cioSetFold(f) { try { localStorage.setItem('cio_fold', JSON.stringify(f)); } catch (e) {} }
function cioApplyCardFold() {
  const f = cioGetFold();
  const body = document.getElementById('cioCardBody'), arrow = document.getElementById('cioCardArrow'), sum = document.getElementById('cioCardSum');
  if (!body) return;
  const folded = false; // (2026.12.11) 맨 위 카드 — 항상 펼침
  body.style.display = folded ? 'none' : '';
  if (arrow) arrow.style.transform = folded ? 'rotate(-90deg)' : '';
  // 접혀 있을 때도 핵심 숫자는 제목 옆에 보이게
  if (sum) sum.textContent = folded ? (document.getElementById('cioSummary')?.innerText.split('|')[0].trim() || '') : '';
}
window.toggleCioCard = function () { const f = cioGetFold(); f.card = !(f.card !== false); cioSetFold(f); cioApplyCardFold(); };
window.toggleCioBranch = function (b) { const f = cioGetFold(); f['br_' + b] = !f['br_' + b]; cioSetFold(f); renderCheckInOut(); };
