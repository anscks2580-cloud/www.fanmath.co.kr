'use strict';
/* ═══════════════════════════════════════════════════════════
   알림 마감 (관리부) — 2026.12.05
   - 선생님이 입력한 숙제(homeworkLogs)와 HCS에서 출제한 시험지(sheetTasks)는 바로 알림이 가지 않음
   - 관리부가 날짜 · 관(평촌관 / 산본관)을 고르고 반별로 확인한 뒤 「마감」을 누르면
     서버 함수 closeHomeworkPush 가 학생별로 묶어서 예약함 (2026.12.11)
       · 학생 앱: 숙제 낸 날 다음 날 오전 8시 · 학부모 앱: 숙제 낸 날 다음 날 오전 10시 (서버 hwPushRun 이 시간에 맞춰 보냄)
   - 마감하지 않은 것(늦게 입력된 숙제 포함)은 다음 날 오전 8시~10시에 서버가 자동으로 마감해 함께 보냄 (마감한 사람: 「자동 마감」)
   - 보낸 기록은 각 문서의 pushSentAt · pushClosedBy (다시 누르면 아직 안 보낸 것만 보냄)
   - (2026.12.22) 학부모 알림은 등원 · 하원 · 선생님 답글만 바로 감 — 주간성취도 · 월말보고서 · 숙제 확인 결과 · 결석 사유서 확인 · 공지는
     다음 날 오전 10시에 숙제 안내와 함께 한 번으로 묶여 감 (서버 parentDigest.js)
   - (2026.12.14) 그날 「결석」으로 기록된 학생은 다른 숙제 · 시험지가 있어도 알림을 보내지 않음 (서버에서 빼고 마감만 함)
     (2027.01.01) 「학생 출결」의 결석도 같이 봄. 마감한 뒤에 지우거나 고친 숙제 · 시험지, 결석으로 바뀐 학생은 서버가 보내기 직전에 다시 확인해 반영함
   ═══════════════════════════════════════════════════════════ */
const pcEsc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pcYmd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const pcHm = (ts) => { try { const d = ts && ts.toDate ? ts.toDate() : null; return d ? `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : ''; } catch (e) { return ''; } };
let pcDate = '', pcBranch = '', pcHw = [], pcSheets = [], pcAttAbsent = new Set(), pcBusy = false, pcPick = new Set(), pcShown = [];

window.initPushCloseTab = async function () {
  if (!pcDate) pcDate = pcYmd(new Date());
  if (!pcBranch) { try { pcBranch = localStorage.getItem('swc_pc_branch') || ''; } catch (e) {} if (pcBranch !== '평촌관' && pcBranch !== '산본관') pcBranch = '평촌관'; }
  const di = document.getElementById('pcDate'); if (di) di.value = pcDate;
  const bs = document.getElementById('pcBranch'); if (bs) bs.value = pcBranch;
  await pcLoad();
};
window.pcSetDate = (v) => { pcDate = v || pcYmd(new Date()); pcPick.clear(); pcLoad(); };
window.pcSetBranch = (v) => { pcBranch = v; try { localStorage.setItem('swc_pc_branch', v); } catch (e) {} pcPick.clear(); pcRender(); };

// 「학생 출결」에 결석으로 저장된 학생 (2027.01.01) — 등원 기록이 있으면 온 것으로 봄. 서버 appNotify.js absentOn 과 같은 기준
async function pcAbsentOn(date) {
  const st = {}, out = new Set();
  try {
    const snaps = await Promise.all(['all', '평촌관', '산본관'].map((b) => getDoc(doc(db, 'dailyDrafts', `att_${b}_${date}`))));
    snaps.forEach((s) => { if (s.exists()) Object.assign(st, s.data().status || {}); });
    const ids = Object.keys(st).filter((k) => st[k] === 'absent');
    if (!ids.length) return out;
    const came = new Set(); (await getDocs(query(collection(db, 'attendance'), where('date', '==', date)))).forEach((d) => { const u = (d.data() || {}).uid; if (u) came.add(u); });
    ids.forEach((k) => { if (!came.has(k)) out.add(k); });
  } catch (e) { console.warn('출결 결석 불러오기 실패', e); }
  return out;
}

async function pcLoad() {
  const box = document.getElementById('pcBody'); if (!box || pcBusy) return;
  pcBusy = true; box.innerHTML = '<div style="color:var(--muted);padding:18px;text-align:center;">불러오는 중…</div>';
  try {
    if (!studentsCache.length) await loadStudents();
    const [h, s, ab] = await Promise.all([
      getDocs(query(collection(db, 'homeworkLogs'), where('date', '==', pcDate))),
      getDocs(query(collection(db, 'sheetTasks'), where('date', '==', pcDate))),
      pcAbsentOn(pcDate),
    ]);
    pcAttAbsent = ab;
    pcHw = []; h.forEach((d) => pcHw.push({ id: d.id, ...d.data() }));
    pcSheets = []; s.forEach((d) => pcSheets.push({ id: d.id, ...d.data() }));
    pcRender();
  } catch (e) { box.innerHTML = `<div style="color:#D64545;padding:14px;">오류: ${pcEsc(e.message)}</div>`; }
  finally { pcBusy = false; }
}

// 반별로 묶기 — 숙제는 기록의 반, 시험지는 학생의 반
function pcGroups() {
  const stuMap = Object.fromEntries(studentsCache.map((s) => [s.id, s]));
  const clsOf = (s) => String((s && s.classGroup) || '').trim() || '(반 미배정)';
  const G = new Map();
  const absent = new Set(pcAttAbsent); pcHw.forEach((h) => { if (h.absent) (h.studentIds || []).forEach((sid) => absent.add(sid)); });
  const g = (cls) => { if (!G.has(cls)) G.set(cls, { cls, hw: [], sheets: [], teachers: new Set(), stu: new Map() }); return G.get(cls); };
  const row = (grp, sid) => { if (!grp.stu.has(sid)) grp.stu.set(sid, { sid, name: (stuMap[sid] || {}).name || '', hw: [], sheets: [] }); return grp.stu.get(sid); };
  pcHw.forEach((h) => {
    const ids = (h.studentIds || []).filter((id) => (stuMap[id] || {}).branch === pcBranch || (!stuMap[id] && h.branch === pcBranch));
    if (!ids.length) return;
    const grp = g(String(h.classGroup || '').trim() || clsOf(stuMap[ids[0]]));
    grp.hw.push(h); if (h.teacherName) grp.teachers.add(h.teacherName);
    ids.forEach((sid, i) => { const r = row(grp, sid); if (!r.name) r.name = (h.studentNames || [])[i] || ''; r.hw.push(h); });
  });
  pcSheets.forEach((t) => {
    const st = stuMap[t.studentId]; if (!st || st.branch !== pcBranch) return;
    const grp = g(clsOf(st));
    grp.sheets.push(t); if (t.teacherName) grp.teachers.add(t.teacherName);
    row(grp, t.studentId).sheets.push(t);
  });
  // 반 명단 중 오늘 입력이 하나도 없는 학생
  G.forEach((grp) => {
    grp.missing = studentsCache.filter((s) => s.status !== '퇴원' && s.branch === pcBranch && clsOf(s) === grp.cls && !grp.stu.has(s.id)).map((s) => s.name);
    const items = [...grp.hw.filter((h) => !h.absent), ...grp.sheets];
    grp.pending = items.filter((x) => !x.pushSentAt);
    grp.sentAt = items.length && !grp.pending.length ? items.map((x) => x.pushSentAt).filter(Boolean).sort((a, b) => b.seconds - a.seconds)[0] : null;
    grp.sentBy = grp.sentAt ? (items.find((x) => x.pushSentAt === grp.sentAt) || {}).pushClosedBy || '' : '';
  });
  G.forEach((grp) => { grp.absent = [...grp.stu.keys()].filter((sid) => absent.has(sid)); grp.notify = [...grp.stu.keys()].filter((sid) => !absent.has(sid)); });
  return [...G.values()].sort((a, b) => a.cls.localeCompare(b.cls, 'ko'));
}

function pcRender() {
  const box = document.getElementById('pcBody'); if (!box) return;
  const groups = pcGroups();
  const waitCls = groups.filter((x) => x.pending.length);
  const sum = document.getElementById('pcSummary');
  if (sum) sum.innerHTML = `<b>${pcEsc(pcBranch)}</b> · ${pcEsc(pcDate)} · 반 ${groups.length}개 — <b style="color:#C8541F;">마감 대기 ${waitCls.length}개 반</b> · 마감 완료 ${groups.length - waitCls.length}개 반`;
  const allBtn = document.getElementById('pcAllBtn'); if (allBtn) { allBtn.disabled = !waitCls.length; allBtn.textContent = `대기 중인 반 전부 마감 (${waitCls.length})`; }
  const selBtn = document.getElementById('pcSelBtn'); if (selBtn) { const n = [...pcPick].filter((c) => waitCls.some((g) => g.cls === c)).length; selBtn.disabled = !n; selBtn.textContent = `체크한 반 마감 (${n})`; }
  if (!groups.length) { box.innerHTML = `<div style="color:var(--muted);padding:18px;text-align:center;">${pcEsc(pcBranch)} ${pcEsc(pcDate)}에 입력된 숙제 · HCS 시험지가 없습니다.</div>`; return; }
  pcShown = groups.map((g) => g.cls);
  box.innerHTML = groups.map((grp, gi) => {
    const wait = grp.pending.length > 0;
    const badge = wait
      ? `<span style="font-size:11.5px;font-weight:700;padding:2px 9px;border-radius:99px;background:rgba(214,69,69,0.12);color:#D64545;">대기 ${grp.pending.length}건</span>`
      : `<span style="font-size:11.5px;font-weight:700;padding:2px 9px;border-radius:99px;background:rgba(46,158,91,0.12);color:#2E9E5B;">마감 완료${grp.sentAt ? ' ' + pcHm(grp.sentAt) : ''}${grp.sentBy ? ' · ' + pcEsc(grp.sentBy) : ''}</span>`;
    const rows = [...grp.stu.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko')).map((r) => {
      const hw = r.hw.map((h) => h.absent ? '<span style="color:#D64545;">결석</span>' : pcEsc(String(h.content || '').replace(/\s+/g, ' ').slice(0, 90)) + (h.pushSentAt ? ' <span style="color:#2E9E5B;">✓</span>' : '')).join('<br>');
      const sh = r.sheets.map((t) => `${pcEsc(t.title || '시험지')} ${t.count || 0}문제${t.pushSentAt ? ' <span style="color:#2E9E5B;">✓</span>' : ''}`).join('<br>');
      const ab = grp.absent.includes(r.sid);
      return `<tr${ab ? ' style="background:rgba(214,69,69,0.05);"' : ''}><td style="white-space:nowrap;font-weight:700;padding:6px 8px;vertical-align:top;">${pcEsc(r.name || '(이름 없음)')}${ab ? '<div style="font-size:11px;font-weight:700;color:#D64545;margin-top:2px;">결석 · 알림 안 감</div>' : ''}</td><td style="padding:6px 8px;font-size:13px;line-height:1.5;">${hw || '<span style="color:var(--muted);">숙제 입력 없음</span>'}${sh ? '<div style="margin-top:3px;color:#2F7FD6;">' + sh + '</div>' : ''}</td></tr>`;
    }).join('');
    const miss = grp.missing.length ? `<div style="font-size:12.5px;color:#C8541F;padding:6px 10px;">입력 없는 학생 ${grp.missing.length}명: ${pcEsc(grp.missing.join(', '))}</div>` : '';
    return `<div style="border:1px solid rgba(30,24,56,0.12);border-radius:12px;margin-bottom:10px;overflow:hidden;">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 12px;background:rgba(30,24,56,0.04);">
        ${wait ? `<input type="checkbox" ${pcPick.has(grp.cls) ? 'checked' : ''} onchange="pcToggle(this.checked, ${gi})" style="width:18px;height:18px;">` : ''}
        <b style="font-size:15px;">${pcEsc(grp.cls)}</b>
        <span style="font-size:12px;color:var(--muted);">${pcEsc([...grp.teachers].join(', '))} · 학생 ${grp.stu.size}명${grp.absent.length ? ` (결석 ${grp.absent.length}명 알림 제외)` : ''} · 숙제 ${grp.hw.length}건 · 시험지 ${grp.sheets.length}건</span>
        <span style="margin-left:auto;">${badge}</span>
        ${wait ? `<button type="button" class="btn btn-primary btn-sm" onclick="pcCloseIdx(${gi})">이 반 마감</button>` : ''}
      </div>
      <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;">${rows}</table></div>${miss}
    </div>`;
  }).join('');
}

window.pcToggle = (on, gi) => { const cls = pcShown[gi]; if (cls == null) return; if (on) pcPick.add(cls); else pcPick.delete(cls); pcRender(); };
window.pcCloseIdx = (gi) => { if (pcShown[gi] != null) pcClose([pcShown[gi]]); };
window.pcCloseSelected = () => pcClose([...pcPick]);
window.pcCloseAll = () => pcClose(pcGroups().filter((g) => g.pending.length).map((g) => g.cls));

window.pcClose = async function (classes) {
  const groups = pcGroups().filter((g) => classes.includes(g.cls) && g.pending.length);
  if (!groups.length) return;
  const homeworkIds = [...new Set(groups.flatMap((g) => g.pending.filter((x) => pcHw.includes(x)).map((x) => x.id)))];
  const sheetIds = [...new Set(groups.flatMap((g) => g.pending.filter((x) => pcSheets.includes(x)).map((x) => x.id)))];
  const nStu = new Set(groups.flatMap((g) => g.notify)).size;
  const nAb = new Set(groups.flatMap((g) => g.absent)).size;
  if (!confirm(`${pcBranch} ${groups.map((g) => g.cls).join(', ')}\n\n숙제 ${homeworkIds.length}건 · 시험지 ${sheetIds.length}건을 마감하고\n앱 알림을 예약할까요? (약 ${nStu}명)${nAb ? `\n결석 ${nAb}명은 알림을 보내지 않습니다.` : ''}\n\n· 학생 앱: 숙제 낸 날 다음 날 오전 8시\n· 학부모 앱: 숙제 낸 날 다음 날 오전 10시`)) return;
  const btns = document.querySelectorAll('#tab-pushclose button'); btns.forEach((b) => b.disabled = true);
  try {
    const fn = httpsCallable(functionsInstance, 'closeHomeworkPush', { timeout: 300000 });
    const r = (await fn({ homeworkIds, sheetIds })).data || {};
    const pcWhen = (ms) => { const d = new Date(ms); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${d.getHours() < 12 ? '오전' : '오후'} ${d.getHours() % 12 || 12}시${d.getMinutes() ? ' ' + d.getMinutes() + '분' : ''}`; };
    alert(r.scheduled ? `마감 완료 — 학생 ${r.students || 0}명 알림 예약${r.skippedAbsent ? ` (결석 ${r.skippedAbsent}명 제외)` : ''}\n\n· 학생 앱: ${r.studentNow ? '숙제 낸 다음 날 오전 8시가 지나서 바로 보냈어요 (' + (r.stuOk || 0) + '명 받음)' : pcWhen(r.studentAt)}\n· 학부모 앱: ${r.parentNow ? '숙제 낸 다음 날 오전 10시가 지나서 바로 보냈어요 (' + (r.parOk || 0) + '명 받음)' : pcWhen(r.parentAt)}\n\n(알림을 안 켠 학생 · 학부모는 앱에서 확인)` : `마감 완료\n학생 ${r.students || 0}명 · 학생 앱 알림 ${r.stuOk || 0}건 · 학부모 앱 알림 ${r.parOk || 0}건`);
    groups.forEach((g) => pcPick.delete(g.cls));
  } catch (e) { alert('마감하지 못했습니다: ' + e.message); }
  btns.forEach((b) => b.disabled = false);
  await pcLoad();
};
