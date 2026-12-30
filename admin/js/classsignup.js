'use strict';
/* ═══════════════════════════════════════════════════════════
   보충 · 클리닉 신청 (관리부) — 2026.12.24
   - 관 · 날짜 · 시간 · 정원 · 신청 마감 · 대상 학생을 정하고 「신청 받기」를 켜면 학부모 앱에 신청 화면이 나옴 (class-signup.js)
   - 시간별 신청 현황, 아직 신청하지 않은 학생, 관리부가 대신 넣기 · 옮기기 · 취소, 미신청 학부모께만 앱 알림
   - 매주 하는 추가 클리닉은 「복사해서 새로」 → 날짜와 마감이 한 주 뒤로 밀린 새 신청이 만들어짐
   - (2026.12.29) 학생 앱에서도 신청. 「확정」을 누르면 학생 · 학부모 앱에 확정 알림이 가고 시간표에 들어감. 방학특강(kind special)은 과목별 신청 · 시간 · 확정
   - 저장 · 신청은 모두 서버 함수 classSignup 이 함 (정원 확인). 여기서는 classSignupEvents · classSignupEntries 를 읽기만 함
   (모든 파일은 같은 전역 범위를 공유합니다 — admin/js/00-firebase.js)
   ═══════════════════════════════════════════════════════════ */
let csuBranch = '평촌관', csuEvents = [], csuEntries = [], csuForm = null, csuOpen = '', csuBusy = false, csuMsg = null, csuPast = false;
const csuE = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const csuW = '일월화수목금토';
const csuKst = (ms) => new Date((ms || Date.now()) + 9 * 3600e3).toISOString();   // 한국 시각을 글자로
const csuToday = () => csuKst().slice(0, 10);
const csuDate = (ds) => { const [y, m, d] = String(ds || '').split('-').map(Number); return d ? `${m}월 ${d}일(${csuW[new Date(y, m - 1, d).getDay()]})` : ''; };
const csuClose = (ms) => { const k = csuKst(ms); return `${csuDate(k.slice(0, 10))} ${k.slice(11, 16)}`; };
const csuAddDay = (ds, n) => { const d = new Date(ds + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const csuBr = (s) => (String(s.branch || '').includes('산본') ? '산본관' : '평촌관');
const csuLive = () => studentsCache.filter((s) => s.status !== '퇴원' && !/^(reviewer|심사용)$/i.test(String(s.name || '').trim()));
const csuDays = (s) => (Array.isArray(s.days) ? s.days.join('') : String(s.days || ''));
const csuSort = (a, b) => (a.classGroup || '').localeCompare(b.classGroup || '', 'ko') || (a.name || '').localeCompare(b.name || '', 'ko');
const csuCall = async (d) => (await httpsCallable(functionsInstance, 'classSignup', { timeout: 120000 })(d)).data;
const csuInp = 'padding:9px 11px;border:1px solid rgba(30,24,56,0.18);border-radius:8px;font-family:inherit;font-size:13.5px;background:#fff;color:var(--off-white);';
const csuLb = 'display:block;font-size:12px;font-weight:700;color:var(--muted);margin:0 0 6px;';
// 담당 선생님 시간도, 모든 학생 시간도 없어서 학부모 앱에 고를 시간이 하나도 안 보이는 학생
const csuNoSlot = (slots, s) => slots.every((x) => x.on === false || x.tn && x.tn !== String(s.teacherName || '').trim());
const csuChip = (on, js, label) => `<button type="button" class="notice-target-btn${on ? ' active' : ''}" aria-pressed="${!!on}" onclick="${js}">${label}</button>`;
const csuState = (e) => (e.date < csuToday() ? ['지난 날짜', '#6B6489'] : !e.open ? ['신청 받지 않는 중', '#6B6489'] : e.closeAt <= Date.now() ? ['신청 마감', '#C8541F'] : ['신청 받는 중', '#2E9E5B']);

window.initClassSignupTab = async function () {
  const box = document.getElementById('csuBody'); if (!box) return;
  if (!csuEvents.length) box.innerHTML = '<div class="card" style="color:var(--muted);text-align:center;">불러오는 중…</div>';
  try {
    if (!studentsCache.length) await loadStudents();
    if (typeof pmLoadBase === 'function' && !Object.keys(pmParents || {}).length) { try { await pmLoadBase(); } catch (e) {} }
    await csuLoad();
  } catch (e) { box.innerHTML = `<div class="card" style="color:#D64545;">불러오지 못했습니다: ${csuE(e.message)}</div>`; return; }
  csuRender();
};
async function csuLoad() {
  const [ev, en] = await Promise.all([getDocs(collection(db, 'classSignupEvents')), getDocs(collection(db, 'classSignupEntries'))]);
  if (ev.docs.some((d) => csuIsPlan(d.data()))) await csuPlanLoad();
  csuEvents = ev.docs.map((d) => ({ id: d.id, ...d.data() })); csuEntries = en.docs.map((d) => ({ id: d.id, ...d.data() }));
}
// 서버에 맡기고 다시 불러옴. 끝나면 안내 글을 보여 줌
async function csuRun(data, done) {
  if (csuBusy) return null;
  csuBusy = true; csuMsg = null; csuRender();
  let r = null;
  try { r = await csuCall(data); csuMsg = done ? { ok: true, t: typeof done === 'function' ? done(r) : done } : null; }
  catch (e) { csuMsg = { ok: false, t: e.message, code: String(e.code || '') }; }
  try { await csuLoad(); } catch (e) {}
  csuBusy = false; csuRender();
  return r;
}
const csuMsgHtml = () => (csuMsg ? `<div role="status" style="padding:10px 13px;border-radius:8px;margin-bottom:12px;font-size:13px;font-weight:700;line-height:1.6;background:${csuMsg.ok ? 'rgba(46,158,91,.1)' : 'rgba(214,69,69,.1)'};color:${csuMsg.ok ? '#23784A' : '#B93636'};">${csuE(csuMsg.t)}</div>` : '');

window.csuSetBranch = (b) => { if (csuForm && !confirm('작성 중인 내용을 버리고 관을 바꿀까요?')) return; csuForm = null; csuBranch = b; csuOpen = ''; csuMsg = null; csuRender(); };
window.csuToggle = (id) => { csuOpen = csuOpen === id ? '' : id; csuMsg = null; csuRender(); };
window.csuPastToggle = () => { csuPast = !csuPast; csuRender(); };

function csuRender() {
  const box = document.getElementById('csuBody'); if (!box) return;
  if (csuForm) { box.innerHTML = csuFormHtml(); return; }
  const mine = csuEvents.filter((e) => e.branch === csuBranch).sort((a, b) => (a.date + a.title).localeCompare(b.date + b.title));
  const now = mine.filter((e) => e.date >= csuToday()), past = mine.filter((e) => e.date < csuToday()).reverse();
  box.innerHTML = `<div class="card">
    <h3>보충 · 클리닉 신청 <span style="font-size:12px;color:var(--muted);font-weight:400;">학생 · 학부모가 앱에서 신청 → 여기서 확정</span></h3>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:14px;">${csuChip(csuBranch === '평촌관', "csuSetBranch('평촌관')", '평촌관')}${csuChip(csuBranch === '산본관', "csuSetBranch('산본관')", '산본관')}
      <button type="button" class="btn btn-primary btn-sm" style="margin-left:auto;" onclick="csuNew()">새로 만들기</button><button type="button" class="btn btn-secondary btn-sm" onclick="initClassSignupTab()">새로 고침</button></div>
    ${csuMsgHtml()}
    ${now.length ? now.map((e) => (e.kind === 'special' ? csuSpCard(e) : csuCard(e))).join('') : `<div style="color:var(--muted);font-size:13.5px;padding:16px 2px;">${csuBranch}에 열어 둔 신청이 없습니다. 「새로 만들기」로 날짜와 시간을 정해 주세요.</div>`}
    ${past.length ? `<button type="button" class="btn btn-secondary btn-sm" onclick="csuPastToggle()">지난 신청 ${past.length}건 ${csuPast ? '접기' : '보기'}</button><div style="height:10px;"></div>${csuPast ? past.map((e) => (e.kind === 'special' ? csuSpCard(e) : csuCard(e))).join('') : ''}` : ''}</div>`;
}

const csuBy = (x) => `<span style="font-size:11.5px;color:var(--muted);">${x.by === 'admin' ? '관리부 입력' : x.by === 'student' ? '학생 신청' : '학부모 신청'}</span>`;
// 확정 · 확정 풀기 단추 (확정하면 학생 · 학부모 앱에 알림)
const csuOkBtn = (e, x) => (x.confirmed ? `<b style="font-size:12.5px;color:#23784A;">확정</b><button type="button" class="btn btn-secondary btn-sm" ${csuBusy ? 'disabled' : ''} onclick="csuUnok('${e.id}','${csuE(x.studentId)}')">확정 풀기</button>` : `<button type="button" class="btn btn-primary btn-sm" ${csuBusy ? 'disabled' : ''} onclick="csuOk('${e.id}','${csuE(x.studentId)}')">확정</button>`);
const csuAllBtn = (e, en) => { const n = en.filter((x) => !x.confirmed).length; return `<button type="button" class="btn btn-primary btn-sm" ${csuBusy || !n ? 'disabled style="opacity:.45;"' : ''} onclick="csuOk('${e.id}')">${n ? `신청한 ${n}명 모두 확정 · 앱 알림` : '확정할 신청 없음'}</button>`; };
window.csuOk = (eid, sid) => {
  const e = csuEvents.find((x) => x.id === eid), l = csuEntries.filter((x) => x.eventId === eid && !x.confirmed && (!sid || x.studentId === sid)); if (!e || !l.length) return;
  if (!confirm(`${l.length === 1 ? l[0].studentName + ' 학생' : l.length + '명'}의 「${e.title}」 신청을 확정하고 학생 · 학부모 앱에 알림을 보낼까요?\n확정한 뒤에는 앱에서 바꾸거나 취소할 수 없습니다.`)) return;
  csuRun({ op: 'confirm', eventId: eid, studentIds: l.map((x) => x.studentId) }, (r) => `${r.done}명을 확정했습니다. 앱 알림: 학부모 ${r.parent}명 · 학생 ${r.student}명.${r.none.length ? ` 앱 알림이 가지 않은 학생(따로 연락): ${r.none.join(', ')}` : ''}${r.skip.length ? ` 시간이 정해지지 않아 확정하지 못한 학생: ${r.skip.join(', ')}` : ''}`);
};
window.csuUnok = (eid, sid) => { const x = csuEntries.find((v) => v.eventId === eid && v.studentId === sid); if (x && confirm(`${x.studentName} 학생의 확정을 풀까요? 알림은 가지 않습니다.`)) csuRun({ op: 'unconfirm', eventId: eid, studentId: sid }, '확정을 풀었습니다.'); };

// ══ 반을 고르는 특강 (산본관 · 2026.12.30) — 반별 명단 · 토요일 영상 보충반 · 1주차 보충 명단 · 학생별 기본 과목 ══
let csuPlan = null;
const csuIsPlan = (e) => e.kind === 'special' && e.branch === '산본관' && String(e.date || '') <= '2027-03-01';
async function csuPlanLoad() { if (!csuPlan) { try { csuPlan = (await csuCall({ op: 'plan' })).plan; } catch (e) { console.warn('[특강 반]', e.message); } } }
const csuPlanTime = (k, c) => { if (c === csuPlan.video) return csuPlan.videoTime; const q = (csuPlan.classes[k] || []).find((x) => x[0] === c); return q ? `${q[1]} ${q[2]}시 ~ ${q[3]}시` : ''; };
const csuPlanName = (k, c) => (c === csuPlan.video ? '토요일 영상 보충반' : c ? c + '반' : '');
const csuBaseOf = (e, s) => { const l = csuPlan.bases[s.grade] || [], b = (e.baseBy || {})[s.id]; return l.includes(b) ? b : csuPlan.base[s.grade] || ''; };
const csuPlanText = (x) => Object.entries(x.subj || {}).map(([k, v]) => `<b>${csuE(k)}</b> ${csuE([csuPlanName(k, v.c), csuPlanTime(k, v.c)].filter(Boolean).join(' '))}`).join(' / ') + (x.noFree ? ' / 무료 과목 안 들음' : '') + (x.w1 ? ' / 1주차 보충' : '');
window.csuBase = (eid, sid, base) => csuRun({ op: 'base', eventId: eid, studentId: sid, base }, '기본 과목을 저장했습니다.');
function csuPlanRoster(e, en) {
  const row = (t, l) => `<div style="display:flex;gap:4px 12px;flex-wrap:wrap;padding:7px 0;border-top:1px solid var(--border-soft);font-size:13px;"><b style="min-width:210px;">${csuE(t)}</b><b>${l.length}명</b><span>${l.map((x) => `${csuE(x.studentName)} <span style="color:var(--muted);font-size:12px;">${csuE(x.classGroup)}</span>`).join(', ')}</span></div>`;
  const h = (t) => `<h4 style="margin:14px 0 6px;font-size:13.5px;">${t}</h4>`, V = csuPlan.video;
  return h('반별 명단') + Object.entries(csuPlan.classes).map(([k, l]) => l.map((q) => row([k, csuPlanName(k, q[0]), csuPlanTime(k, q[0])].filter(Boolean).join(' '), en.filter((x) => x.subj?.[k]?.c === q[0]))).join('')).join('')
    + h('토요일 영상 보충반 · ' + csuE(csuPlan.videoTime)) + Object.keys(csuPlan.classes).map((k) => [k, en.filter((x) => x.subj?.[k]?.c === V)]).filter((r) => r[1].length).map((r) => row(r[0], r[1])).join('')
    + h('1주차 보충 · ' + csuE(csuPlan.week1Day)) + Object.entries(csuPlan.week1).map(([k, t]) => row(`${k} ${t}`, en.filter((x) => x.w1 && x.subj?.[k] && x.subj[k].c !== V))).join('');
}

// ══ 방학특강 ══
const csuSpEvent = (e, o) => ({ kind: 'special', branch: e.branch, title: e.title, date: e.date, note: e.note, open: e.open, closeAt: e.closeAt, studentIds: e.studentIds, subjects: e.subjects, ...o });
window.csuSpOpen = (id, on) => {
  const e = csuEvents.find((x) => x.id === id); if (!e || !confirm(on ? `${e.branch} 「${e.title}」 신청을 열까요?\n대상 ${e.studentIds.length}명의 학생 · 학부모 앱에 바로 보입니다. 알림은 따로 눌러야 갑니다.` : '신청 받기를 끌까요? 앱에서 신청 화면이 사라집니다.')) return;
  csuRun({ op: 'save', eventId: id, event: csuSpEvent(e, { open: on }) }, on ? '신청을 열었습니다.' : '신청을 닫았습니다.');
};
window.csuSpSave = (id) => {
  const e = csuEvents.find((x) => x.id === id); if (!e) return;
  const d = document.getElementById('csuSpD').value, t = document.getElementById('csuSpT').value; if (!d || !t) { alert('신청 마감을 정해 주세요.'); return; }
  csuRun({ op: 'save', eventId: id, event: csuSpEvent(e, { closeAt: Date.parse(`${d}T${t}:00+09:00`), subjects: e.subjects.map((s, i) => ({ ...s, time: (document.getElementById('csuSp' + i) || { value: s.time || '' }).value.trim() })) }) }, '저장했습니다.');
};
// 대상 학생 넣기 · 빼기 (고등부 · 누르면 바로 저장. 이미 신청한 학생은 신청을 취소해야 뺄 수 있음)
let csuSpWho = '';
window.csuSpWhoToggle = (id) => { csuSpWho = csuSpWho === id ? '' : id; csuRender(); };
window.csuSpPick = (id, sid) => {
  const e = csuEvents.find((x) => x.id === id), s = csuLive().find((x) => x.id === sid); if (!e || !s) return;
  const has = e.studentIds.includes(sid); if (has && csuEntries.some((x) => x.eventId === id && x.studentId === sid)) { alert('이미 신청한 학생입니다. 신청을 먼저 취소해 주세요.'); return; }
  csuRun({ op: 'save', eventId: id, event: csuSpEvent(e, { studentIds: has ? e.studentIds.filter((x) => x !== sid) : [...e.studentIds, sid] }) }, `${s.name} 학생을 ${has ? '대상에서 뺐습니다' : '대상에 넣었습니다'}.`);
};
const csuSpWhoHtml = (e) => (csuSpWho !== e.id ? '' : `<div style="border:1px solid var(--border-soft);border-radius:8px;padding:10px 12px;margin-bottom:14px;"><div style="font-size:12.5px;color:var(--muted);margin-bottom:8px;">색이 있는 학생이 신청 대상입니다. 누르면 바로 넣거나 뺍니다.</div><div style="display:flex;flex-wrap:wrap;gap:6px;">${csuLive().filter((s) => csuBr(s) === e.branch && /^고/.test(s.grade || '')).sort(csuSort).map((s) => csuChip(e.studentIds.includes(s.id), `csuSpPick('${e.id}','${csuE(s.id)}')`, `${csuE(s.name)} <span style="font-size:11px;opacity:.7;">${csuE(s.classGroup || '')}</span>`)).join('')}</div></div>`);
function csuSpCard(e) {
  const en = csuEntries.filter((x) => x.eventId === e.id).sort((a, b) => csuSort({ classGroup: a.classGroup, name: a.studentName }, { classGroup: b.classGroup, name: b.studentName })), st = csuState(e), open = csuOpen === e.id;
  const done = new Set(en.map((x) => x.studentId)), rest = csuLive().filter((s) => (e.studentIds || []).includes(s.id) && !done.has(s.id)).sort(csuSort);
  const head = `<button type="button" onclick="csuToggle('${e.id}')" aria-expanded="${open}" style="width:100%;border:0;background:none;text-align:left;font-family:inherit;color:inherit;cursor:pointer;padding:13px 14px;display:flex;gap:6px 12px;align-items:center;flex-wrap:wrap;"><b style="font-size:15px;">${csuE(e.title)}</b><span style="font-size:12px;color:var(--muted);">방학특강</span><span style="font-size:12px;font-weight:700;color:${st[1]};">${st[0]}</span><span style="margin-left:auto;font-size:13px;"><b>${en.length}</b>명 신청 · 미신청 <b style="color:${rest.length ? '#C8541F' : 'inherit'};">${rest.length}</b>명</span></button>`;
  if (!open) return `<div style="border:1px solid var(--border-soft);border-radius:10px;margin-bottom:8px;">${head}</div>`;
  const D = [...'월화수목금토일'], td = 'padding:7px 6px;border-bottom:1px solid var(--border-soft);font-size:13px;text-align:center;white-space:nowrap;', k = csuKst(e.closeAt);
  const P = csuIsPlan(e) && csuPlan;
  const timeOf = (g, n) => (e.subjects.find((s) => s.grade === g && s.name === n) || {}).time;
  return `<div style="border:1.5px solid rgba(91,63,166,.35);border-radius:10px;margin-bottom:10px;">${head}<div style="padding:0 14px 14px;">
    <div style="font-size:12.5px;color:var(--muted);margin-bottom:10px;">신청 마감 ${csuClose(e.closeAt)} · 대상 ${csuLive().filter((s) => (e.studentIds || []).includes(s.id)).length}명${e.notifiedAt?.toMillis ? ` · 마지막 앱 알림 ${csuClose(e.notifiedAt.toMillis())} (${e.notifiedCount || 0}명)` : ''}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">${csuAllBtn(e, en)}
      <button type="button" class="btn btn-secondary btn-sm" ${csuBusy || !rest.length || st[0] !== '신청 받는 중' ? 'disabled style="opacity:.45;"' : ''} onclick="csuNotify('${e.id}')">미신청 학생 · 학부모 앱 알림</button>
      <button type="button" class="btn btn-secondary btn-sm" ${csuBusy ? 'disabled' : ''} onclick="csuSpOpen('${e.id}',${!e.open})">${e.open ? '신청 닫기' : '신청 받기'}</button>
      <button type="button" class="btn btn-secondary btn-sm" aria-expanded="${csuSpWho === e.id}" onclick="csuSpWhoToggle('${e.id}')">대상 고치기</button>
      <button type="button" class="btn btn-secondary btn-sm" style="color:#C0392B;" ${csuBusy ? 'disabled' : ''} onclick="csuRemove('${e.id}')">삭제</button></div>
    ${csuSpWhoHtml(e)}
    ${csuIsPlan(e) ? (P ? csuPlanRoster(e, en) : '<div style="color:#B93636;font-size:13px;">반 정보를 불러오지 못했습니다. 새로 고침을 눌러 주세요.</div>') : `<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;"><tr><th style="${td}text-align:left;">과목</th><th style="${td}">신청</th><th style="${td}">시간 (비우면 가능한 요일을 받음)</th>${D.map((d) => `<th style="${td}">${d}</th>`).join('')}</tr>
      ${e.subjects.map((s, i) => { const w = en.filter((x) => x.grade === s.grade && x.subj?.[s.name]), c = D.map((d) => w.filter((x) => (x.subj[s.name].days || []).includes(d)).length), m = Math.max(...c); return `<tr><td style="${td}text-align:left;font-weight:700;">${s.grade} ${csuE(s.name)}${e.branch === '평촌관' && ({ 고1: '공통수학2', 고2: '미적분' })[s.grade] === s.name ? ' <span style="font-size:11.5px;color:var(--muted);font-weight:400;">자동</span>' : ''}</td><td style="${td}">${w.length}명</td><td style="${td}"><input id="csuSp${i}" type="text" maxlength="40" aria-label="${csuE(s.name)} 시간" value="${csuE(s.time)}" placeholder="예: 일 2시 ~ 6시" style="${csuInp}width:150px;"></td>${c.map((n) => `<td style="${td}${n && n === m ? 'background:rgba(245,197,24,.25);font-weight:800;' : ''}">${n || '-'}</td>`).join('')}</tr>`; }).join('')}</table></div>`}
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:12px 0 16px;font-size:13px;"><span>신청 마감</span><input type="date" id="csuSpD" aria-label="마감 날짜" value="${k.slice(0, 10)}" style="${csuInp}"><input type="time" id="csuSpT" aria-label="마감 시각" value="${k.slice(11, 16)}" style="${csuInp}"><button type="button" class="btn btn-secondary btn-sm" ${csuBusy ? 'disabled' : ''} onclick="csuSpSave('${e.id}')">${csuIsPlan(e) ? '마감 저장' : '시간 · 마감 저장'}</button></div>
    ${en.map((x) => `<div style="display:flex;gap:4px 8px;align-items:center;flex-wrap:wrap;padding:8px 0;border-top:1px solid var(--border-soft);font-size:13px;"><b>${csuE(x.studentName)}</b><span style="font-size:12px;color:var(--muted);">${csuE(x.classGroup)}</span>${csuBy(x)}<span>${P ? csuPlanText(x) : Object.entries(x.subj || {}).map(([n, v]) => `<b>${csuE(n)}</b> ${csuE(timeOf(x.grade, n) || '')}${(v.days || []).length ? ` (${csuE(v.days.join(''))} ${csuE(v.bands.join('·'))})` : ''}`).join(' / ')}</span><span style="margin-left:auto;display:flex;gap:6px;align-items:center;">${csuOkBtn(e, x)}<button type="button" class="btn btn-secondary btn-sm" ${csuBusy ? 'disabled' : ''} onclick="csuDrop('${e.id}','${csuE(x.studentId)}')">취소</button></span>${x.memo ? `<span style="flex-basis:100%;color:var(--muted);">남길 말: ${csuE(x.memo)}</span>` : ''}</div>`).join('')}
    <div style="border:1px dashed rgba(200,84,31,.45);border-radius:8px;padding:10px 12px;margin-top:10px;font-size:13px;line-height:1.7;"><b style="color:#C8541F;">아직 신청하지 않은 학생 ${rest.length}명</b><br>${P ? rest.map((s) => { const l = csuPlan.bases[s.grade] || [], b = csuBaseOf(e, s); return `<div style="display:flex;gap:8px;align-items:center;border-top:1px solid var(--border-soft);padding:5px 0;"><b>${csuE(s.name)}</b><span style="color:var(--muted);font-size:12px;">${csuE(s.classGroup)}</span><span style="margin-left:auto;">기본 과목 ${l.length > 1 ? `<select aria-label="${csuE(s.name)} 기본 과목" style="${csuInp}padding:5px 7px;" ${csuBusy ? 'disabled' : ''} onchange="csuBase('${e.id}','${csuE(s.id)}',this.value)">${l.map((k) => `<option ${k === b ? 'selected' : ''}>${csuE(k)}</option>`).join('')}</select>` : `<b>${csuE(b || '없음')}</b>`}</span></div>`; }).join('') : rest.map((s) => `${csuE(s.name)} <span style="color:var(--muted);font-size:12px;">${csuE(s.classGroup)}</span>`).join(', ')}</div>
  </div></div>`;
}

function csuCard(e) {
  const en = csuEntries.filter((x) => x.eventId === e.id), st = csuState(e), open = csuOpen === e.id;
  const done = new Set(en.map((x) => x.studentId));
  const rest = csuLive().filter((s) => (e.studentIds || []).includes(s.id) && !done.has(s.id)).sort(csuSort);
  const head = `<button type="button" onclick="csuToggle('${e.id}')" aria-expanded="${open}" style="width:100%;border:0;background:none;text-align:left;font-family:inherit;color:inherit;cursor:pointer;padding:13px 14px;display:flex;gap:6px 12px;align-items:center;flex-wrap:wrap;">
    <b style="font-size:15px;">${csuE(e.title)}</b><span style="font-size:13px;">${csuDate(e.date)}</span><span style="font-size:12px;color:var(--muted);">${e.kind === 'clinic' ? '추가 클리닉' : '보충'}</span>
    <span style="font-size:12px;font-weight:700;color:${st[1]};">${st[0]}</span><span style="margin-left:auto;font-size:13px;"><b>${en.length}</b>명 신청 · 미신청 <b style="color:${rest.length ? '#C8541F' : 'inherit'};">${rest.length}</b>명</span></button>`;
  if (!open) return `<div style="border:1px solid var(--border-soft);border-radius:10px;margin-bottom:8px;">${head}</div>`;
  const slotOpt = (cur) => e.slots.map((s) => `<option value="${csuE(s.id)}" ${s.id === cur ? 'selected' : ''}>${s.s}~${s.e}${s.tn ? ' ' + csuE(s.tn) : ''}</option>`).join('');
  const sel = 'padding:5px 7px;border:1px solid rgba(30,24,56,.18);border-radius:7px;font-family:inherit;font-size:12.5px;background:#fff;';
  const row = (sid, name, cls, cur, extra, ok) => `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:7px 0;border-top:1px solid var(--border-soft);font-size:13px;"><b>${csuE(name)}</b><span style="font-size:12px;color:var(--muted);">${csuE(cls || '')}</span>${extra}
    <span style="margin-left:auto;display:flex;gap:6px;align-items:center;">${ok || ''}<select style="${sel}" aria-label="${csuE(name)} 시간" ${csuBusy ? 'disabled' : ''} onchange="csuPut('${e.id}','${csuE(sid)}',this.value)">${cur ? '' : '<option value="">시간 넣기</option>'}${slotOpt(cur)}</select>${cur ? `<button type="button" class="btn btn-secondary btn-sm" ${csuBusy ? 'disabled' : ''} onclick="csuDrop('${e.id}','${csuE(sid)}')">취소</button>` : ''}</span></div>`;
  const appTag = (s) => { const r = typeof pmRoute === 'function' ? pmRoute(s) : null; return r && r.ch === 'app' ? '<span style="font-size:11.5px;font-weight:700;color:#2E9E5B;">앱 알림 가능</span>' : '<span style="font-size:11.5px;color:#C8541F;">앱 알림 없음</span>'; };
  return `<div style="border:1.5px solid rgba(91,63,166,.35);border-radius:10px;margin-bottom:10px;">${head}<div style="padding:0 14px 14px;">
    <div style="font-size:12.5px;color:var(--muted);margin-bottom:10px;">신청 마감 ${csuClose(e.closeAt)} · 대상 ${csuLive().filter((s) => (e.studentIds || []).includes(s.id)).length}명${e.notifiedAt?.toMillis ? ` · 마지막 앱 알림 ${csuClose(e.notifiedAt.toMillis())} (${e.notifiedCount || 0}명)` : ''}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
      ${csuAllBtn(e, en)}<button type="button" class="btn btn-secondary btn-sm" ${csuBusy || !rest.length || st[0] !== '신청 받는 중' ? 'disabled style="opacity:.45;"' : ''} onclick="csuNotify('${e.id}')">미신청 학생 · 학부모 앱 알림</button>
      <button type="button" class="btn btn-secondary btn-sm" onclick="csuEdit('${e.id}')">고치기</button><button type="button" class="btn btn-secondary btn-sm" onclick="csuCopy('${e.id}')">복사해서 새로 (한 주 뒤)</button>
      <button type="button" class="btn btn-secondary btn-sm" onclick="csuText('${e.id}')">명단 복사</button><button type="button" class="btn btn-secondary btn-sm" style="color:#C0392B;" ${csuBusy ? 'disabled' : ''} onclick="csuRemove('${e.id}')">삭제</button></div>
    ${e.slots.map((s) => { const l = en.filter((x) => x.slotId === s.id).sort((a, b) => csuSort({ classGroup: a.classGroup, name: a.studentName }, { classGroup: b.classGroup, name: b.studentName })); const full = s.cap > 0 && l.length >= s.cap;
      return `<div style="background:rgba(91,63,166,.04);border-radius:8px;padding:10px 12px;margin-bottom:8px;"><div style="display:flex;gap:10px;align-items:baseline;${l.length ? 'margin-bottom:7px;' : ''}"><b>${s.s} ~ ${s.e}</b><span style="font-size:12.5px;">${s.tn ? csuE(s.tn) + ' 선생님' : ''}</span><button type="button" class="btn btn-secondary btn-sm" aria-pressed="${s.on !== false}" ${csuBusy ? 'disabled' : ''} onclick="csuSlotOn('${e.id}','${csuE(s.id)}',${s.on === false})">${s.on === false ? '닫힘 · 열기' : '열림 · 닫기'}</button><span style="margin-left:auto;font-size:13px;font-weight:700;color:${full ? '#C8541F' : 'inherit'};">${l.length}${s.cap > 0 ? ` / ${s.cap}` : ''}명${full ? ' 마감' : ''}</span></div>
        ${l.map((x) => row(x.studentId, x.studentName, x.classGroup, s.id, csuBy(x), csuOkBtn(e, x))).join('')}</div>`; }).join('')}
    <div style="border:1px dashed rgba(200,84,31,.45);border-radius:8px;padding:10px 12px;"><b style="font-size:13px;color:#C8541F;">아직 신청하지 않은 학생 ${rest.length}명</b>
      ${rest.length ? `<div style="height:7px;"></div>${rest.map((s) => row(s.id, s.name, s.classGroup, '', csuNoSlot(e.slots, s) ? '<span style="font-size:11.5px;font-weight:700;color:#C0392B;">고를 수 있는 시간 없음</span>' : appTag(s))).join('')}` : ''}</div>
  </div></div>`;
}

window.csuPut = async (eid, sid, slotId) => {
  if (!slotId) return;
  await csuRun({ op: 'apply', eventId: eid, studentId: sid, slotId }, '저장했습니다.');
  if (csuMsg && !csuMsg.ok && /resource-exhausted/.test(csuMsg.code || '') && confirm('정원이 찬 시간입니다. 그래도 넣을까요?')) await csuRun({ op: 'apply', eventId: eid, studentId: sid, slotId, force: true }, '정원을 넘겨 저장했습니다.');
};
window.csuDrop = (eid, sid) => { const x = csuEntries.find((v) => v.eventId === eid && v.studentId === sid); if (x && confirm(`${x.studentName} 학생의 신청을 취소할까요?`)) csuRun({ op: 'cancel', eventId: eid, studentId: sid }, '취소했습니다.'); };
window.csuRemove = (eid) => { const e = csuEvents.find((x) => x.id === eid), n = csuEntries.filter((x) => x.eventId === eid).length; if (e && confirm(`「${e.title}」을 삭제할까요?${n ? `\n신청한 학생 ${n}명의 신청도 함께 지워지고 되돌릴 수 없습니다.` : ''}`)) csuRun({ op: 'remove', eventId: eid }, '삭제했습니다.'); };
window.csuNotify = (eid) => {
  const e = csuEvents.find((x) => x.id === eid); if (!e) return;
  const done = new Set(csuEntries.filter((x) => x.eventId === eid).map((x) => x.studentId));
  const l = csuLive().filter((s) => (e.studentIds || []).includes(s.id) && !done.has(s.id)), app = l.filter((s) => typeof pmRoute === 'function' && pmRoute(s).ch === 'app');
  if (confirm(`아직 신청하지 않은 ${l.length}명 의 학부모 앱(알림 가능 ${app.length}명)과 학생 앱에 지금 알림을 보낼까요?`))
    csuRun({ op: 'notify', eventId: eid }, (r) => `앱 알림을 보냈습니다. 학부모 ${r.parent}명 · 학생 ${r.student}명.${r.none.length ? ` 앱 알림이 없는 학생: ${r.none.join(', ')}` : ''}${r.fail.length ? ` 보내지 못한 학생: ${r.fail.join(', ')}` : ''}`);
};
// 시간 하나만 열기 · 닫기 (이미 신청한 학생은 그대로 둠)
window.csuSlotOn = (eid, slotId, on) => {
  const e = csuEvents.find((x) => x.id === eid); if (!e) return;
  const event = { kind: e.kind, branch: e.branch, title: e.title, date: e.date, note: e.note, open: e.open, closeAt: e.closeAt, studentIds: e.studentIds, slots: e.slots.map((s) => (s.id === slotId ? { ...s, on } : s)) };
  csuRun({ op: 'save', eventId: eid, event }, on ? '이 시간을 열었습니다.' : '이 시간을 닫았습니다. 이미 신청한 학생은 그대로 있습니다.');
};
window.csuText = async (eid) => {
  const e = csuEvents.find((x) => x.id === eid); if (!e) return;
  const en = csuEntries.filter((x) => x.eventId === eid);
  const t = `[${e.branch}] ${e.title} ${csuDate(e.date)}\n` + e.slots.map((s) => { const l = en.filter((x) => x.slotId === s.id).sort(csuSort); return `\n${s.s}~${s.e}${s.tn ? ` ${s.tn}T` : ''} (${l.length}명)\n${l.map((x) => `${x.classGroup} ${x.studentName}`).join('\n') || '없음'}`; }).join('\n');
  try { await navigator.clipboard.writeText(t); csuMsg = { ok: true, t: '명단을 복사했습니다.' }; } catch (x) { csuMsg = { ok: false, t: '복사하지 못했습니다. 다시 눌러 주세요.' }; }
  csuRender();
};

// ══ 만들기 · 고치기 ══
const csuSlot = (o) => ({ id: 's' + Math.random().toString(36).slice(2, 9), s: '', e: '', tn: '', cap: '', on: false, ...o });
window.csuNew = () => {
  let sat = csuToday(); while (new Date(sat + 'T00:00:00Z').getUTCDay() !== 6) sat = csuAddDay(sat, 1);
  csuForm = { id: '', kind: 'makeup', branch: csuBranch, title: '통합보충', date: sat, closeD: csuAddDay(sat, -1), closeT: '18:00', note: '', open: false, slots: [csuSlot()], ids: new Set() };
  csuMsg = null; csuRender(); window.scrollTo({ top: 0 });
};
const csuFromEvent = (e) => { const k = csuKst(e.closeAt); return { id: e.id, kind: e.kind, branch: e.branch, title: e.title, date: e.date, closeD: k.slice(0, 10), closeT: k.slice(11, 16), note: e.note || '', open: !!e.open, slots: e.slots.map((s) => ({ ...s, cap: s.cap || '', on: s.on !== false })), ids: new Set(e.studentIds || []) }; };
window.csuEdit = (id) => { const e = csuEvents.find((x) => x.id === id); if (!e) return; csuForm = csuFromEvent(e); csuMsg = null; csuRender(); window.scrollTo({ top: 0 }); };
window.csuCopy = (id) => {
  const e = csuEvents.find((x) => x.id === id); if (!e) return;
  const f = csuFromEvent(e), live = new Set(csuLive().map((s) => s.id));
  csuForm = { ...f, id: '', open: false, date: csuAddDay(f.date, 7), closeD: csuAddDay(f.closeD, 7), slots: f.slots.map((s) => csuSlot({ s: s.s, e: s.e, tn: s.tn, cap: s.cap, on: s.on })), ids: new Set([...f.ids].filter((x) => live.has(x))) };
  csuMsg = null; csuRender(); window.scrollTo({ top: 0 });
};
window.csuBack = () => { csuForm = null; csuMsg = null; csuRender(); };
window.csuF = (k, v) => { csuForm[k] = v; };                       // 글자 칸 — 다시 그리지 않음 (커서 유지)
window.csuFR = (k, v) => { csuForm[k] = v; csuRender(); };
window.csuS = (id, k, v) => { const s = csuForm.slots.find((x) => x.id === id); if (s) s[k] = v; };
window.csuAddSlot = () => { const l = csuForm.slots[csuForm.slots.length - 1]; csuForm.slots.push(csuSlot(l ? { s: l.e, tn: l.tn, cap: l.cap } : {})); csuRender(); };
window.csuDelSlot = (id) => { if (csuEntries.some((x) => x.eventId === csuForm.id && x.slotId === id)) { alert('이 시간에 신청한 학생이 있습니다. 먼저 다른 시간으로 옮기거나 취소해 주세요.'); return; } csuForm.slots = csuForm.slots.filter((x) => x.id !== id); csuRender(); };
const csuPool = () => csuLive().filter((s) => csuBr(s) === csuForm.branch).sort(csuSort);
window.csuPickMany = (kind, v) => {   // 요일 · 반 묶음으로 넣기 · 빼기 (모두 들어 있으면 뺌)
  const l = csuPool().filter((s) => (kind === 'all' ? true : kind === 'day' ? csuDays(s).includes(v) : (s.classGroup || '반 없음') === v));
  const all = l.length && l.every((s) => csuForm.ids.has(s.id));
  l.forEach((s) => (all ? csuForm.ids.delete(s.id) : csuForm.ids.add(s.id))); csuRender();
};
window.csuPickOne = (id) => { if (csuForm.ids.has(id)) csuForm.ids.delete(id); else csuForm.ids.add(id); csuRender(); };
window.csuSave = async () => {
  const f = csuForm; if (csuBusy) return;
  const fail = (t) => { csuMsg = { ok: false, t }; csuRender(); window.scrollTo({ top: 0 }); };
  if (!f.title.trim()) return fail('제목을 적어 주세요.');
  if (!f.date || !f.closeD || !f.closeT) return fail('날짜와 신청 마감 시각을 정해 주세요.');
  if (!f.slots.length || f.slots.some((s) => !s.s || !s.e || s.s >= s.e)) return fail('시간마다 시작과 끝을 넣어 주세요. 끝나는 시간은 시작보다 뒤여야 합니다.');
  const closeAt = Date.parse(`${f.closeD}T${f.closeT}:00+09:00`);
  if (f.open && closeAt <= Date.now()) return fail('신청 마감 시각이 이미 지났습니다.');
  if (closeAt > Date.parse(`${f.date}T23:59:00+09:00`)) return fail('신청 마감은 보충 날짜보다 뒤일 수 없습니다.');
  if (f.open && !f.ids.size) return fail('대상 학생을 골라 주세요.');
  if (f.open && !f.slots.some((s) => s.on)) return fail('열어 둔 시간이 없습니다. 「이 시간 열기」를 하나 이상 켜 주세요.');
  const none = csuPool().filter((s) => f.ids.has(s.id) && csuNoSlot(f.slots, s));
  if (f.open && none.length && !confirm(`담당 선생님 시간이 없어 학부모 앱에 신청 화면이 보이지 않는 학생이 ${none.length}명 있습니다.\n${none.map((s) => `${s.name}(${s.teacherName || '담당 없음'})`).join(', ')}\n\n그대로 저장할까요?`)) return;
  const event = { kind: f.kind, branch: f.branch, title: f.title, date: f.date, note: f.note, open: f.open, closeAt, studentIds: [...f.ids], slots: f.slots.map((s) => ({ ...s, cap: Number(s.cap) || 0 })) };
  const r = await csuRun({ op: 'save', eventId: f.id || undefined, event }, f.open ? '저장했습니다. 대상 학생 · 학부모 앱에 신청 화면이 열렸습니다. 알림은 아직 가지 않았으니 「미신청 학생 · 학부모 앱 알림」을 눌러 보내 주세요.' : '저장했습니다. 「신청 받기」를 켜기 전에는 학부모 앱에 보이지 않습니다.');
  if (r && r.ok) { csuForm = null; csuBranch = f.branch; csuOpen = r.id; csuRender(); }
  window.scrollTo({ top: 0 });
};

function csuFormHtml() {
  const f = csuForm, pool = csuPool();
  const groups = [...new Set(pool.map((s) => s.classGroup || '반 없음'))];
  const tns = [...new Set([...pool.map((s) => String(s.teacherName || '').trim()), ...f.slots.map((s) => s.tn)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
  const allIn = (l) => l.length > 0 && l.every((s) => f.ids.has(s.id));
  const has = f.id && csuEntries.some((x) => x.eventId === f.id);
  return `<div class="card"><h3>${f.id ? '신청 고치기' : '새 신청 만들기'}</h3>${csuMsgHtml()}
    <div style="display:flex;gap:18px;flex-wrap:wrap;margin-bottom:16px;">
      <div><span style="${csuLb}">관</span><div style="display:flex;gap:8px;">${has ? `<b style="font-size:14px;">${f.branch}</b>` : ['평촌관', '산본관'].map((b) => csuChip(f.branch === b, `csuForm.ids.clear();csuFR('branch','${b}')`, b)).join('')}</div></div>
      <div><span style="${csuLb}">종류</span><div style="display:flex;gap:8px;">${csuChip(f.kind === 'makeup', "csuFR('kind','makeup')", '보충')}${csuChip(f.kind === 'clinic', "csuFR('kind','clinic')", '추가 클리닉')}</div></div></div>
    <div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:16px;">
      <label style="flex:1 1 220px;"><span style="${csuLb}">제목 (학부모 앱에 보임)</span><input type="text" maxlength="60" value="${csuE(f.title)}" oninput="csuF('title',this.value)" style="${csuInp}width:100%;"></label>
      <label><span style="${csuLb}">날짜</span><input type="date" value="${f.date}" onchange="csuF('date',this.value)" style="${csuInp}"></label>
      <div><span style="${csuLb}">신청 마감</span><div style="display:flex;gap:6px;"><input type="date" aria-label="마감 날짜" value="${f.closeD}" onchange="csuF('closeD',this.value)" style="${csuInp}"><input type="time" aria-label="마감 시각" value="${f.closeT}" onchange="csuF('closeT',this.value)" style="${csuInp}"></div></div></div>
    <div style="margin-bottom:16px;"><span style="${csuLb}">시간 · 정원 (선생님을 고르면 그 선생님 학생에게만 보이고, 정원을 비우면 제한이 없습니다. 「이 시간 열기」를 켠 시간만 학부모가 고를 수 있습니다)</span>
      ${f.slots.map((s) => `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px;"><input type="time" aria-label="시작" value="${s.s}" onchange="csuS('${s.id}','s',this.value)" style="${csuInp}"><span>~</span><input type="time" aria-label="끝" value="${s.e}" onchange="csuS('${s.id}','e',this.value)" style="${csuInp}">
        <select aria-label="선생님" onchange="csuS('${s.id}','tn',this.value)" style="${csuInp}"><option value="">모든 학생</option>${tns.map((t) => `<option ${t === s.tn ? 'selected' : ''}>${csuE(t)}</option>`).join('')}</select>
        <input type="number" min="1" max="500" inputmode="numeric" placeholder="정원" aria-label="정원" value="${csuE(s.cap)}" oninput="csuS('${s.id}','cap',this.value)" style="${csuInp}width:84px;"><button type="button" class="btn btn-secondary btn-sm" onclick="csuDelSlot('${s.id}')">빼기</button><label style="display:inline-flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;"><input type="checkbox" aria-label="이 시간 열기" ${s.on ? 'checked' : ''} onchange="csuS('${s.id}','on',this.checked)"> 이 시간 열기</label></div>`).join('')}
      <button type="button" class="btn btn-secondary btn-sm" onclick="csuAddSlot()">시간 추가</button></div>
    <label style="display:block;margin-bottom:16px;"><span style="${csuLb}">안내 글 (선택)</span><textarea rows="3" maxlength="600" oninput="csuF('note',this.value)" style="${csuInp}width:100%;resize:vertical;">${csuE(f.note)}</textarea></label>
    <div style="margin-bottom:16px;"><span style="${csuLb}">대상 학생 · ${f.branch} <b style="color:var(--purple,#5B3FA6);">${pool.filter((s) => f.ids.has(s.id)).length}명</b> 고름</span>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">${csuChip(allIn(pool), "csuPickMany('all')", '전체')}${['월', '화', '수', '목', '금', '토'].map((d) => csuChip(allIn(pool.filter((s) => csuDays(s).includes(d))), `csuPickMany('day','${d}')`, `${d}요일 등원`)).join('')}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">${groups.map((g) => csuChip(allIn(pool.filter((s) => (s.classGroup || '반 없음') === g)), `csuPickMany('cls','${csuE(g).replace(/&#39;/g, '')}')`, csuE(g))).join('')}</div>
      <div style="max-height:250px;overflow:auto;border:1px solid var(--border-soft);border-radius:8px;padding:10px;display:flex;flex-wrap:wrap;gap:6px;align-content:flex-start;">${pool.map((s) => csuChip(f.ids.has(s.id), `csuPickOne('${csuE(s.id)}')`, `${csuE(s.name)} <span style="font-size:11px;opacity:.7;">${csuE(s.classGroup || '')} ${csuE(csuDays(s))}</span>`)).join('')}</div></div>
    <label style="display:flex;align-items:center;gap:8px;font-size:14px;margin-bottom:16px;cursor:pointer;"><input type="checkbox" ${f.open ? 'checked' : ''} onchange="csuF('open',this.checked)"> <b>신청 받기</b> <span style="font-size:12.5px;color:var(--muted);">켜고 저장하면 대상 학부모 앱에 바로 보입니다 (알림은 따로 눌러야 갑니다)</span></label>
    <div style="display:flex;gap:10px;"><button type="button" class="btn btn-secondary" onclick="csuBack()">그만두기</button><button type="button" class="btn btn-primary" ${csuBusy ? 'disabled' : ''} onclick="csuSave()">${csuBusy ? '저장하는 중…' : '저장'}</button></div></div>`;
}
