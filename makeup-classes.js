/* ═══════════════════════════════════════════════════════════
   보충 일정 (2026.12.22) — 선생님 페이지 「오늘 › 보충 일정」
   흐름: 학부모 결석 사유서 → 관리부 확인 후 전달(admin/js/absences.js) → 여기서 선생님이 고름
     · 수업 시간 중 보충  : absences/{id}.makeupPlan = 'inclass'
     · 별도 보충 일정     : makeupClasses 에 일정 저장 + makeupPlan = 'separate'
   결석과 상관없는 보충도 「보충 일정 잡기」로 바로 잡을 수 있음
   보충 일정: makeupClasses/{id}  (문서 하나 = 보충 한 번)
     { studentId, studentName, branch, grade, classGroup, teacherUid, teacherName,
       date:'YYYY-MM-DD', startTime:'HH:MM', endTime:'HH:MM'|'', note(학생 · 학부모에게도 보임),
       status:'confirmed'|'canceled', absenceId, createdAt, updatedAt }
   저장하면 서버(makeupNotify.js)가 관리부 · 학생 · 학부모에게 알림
   보이는 곳: 관리부 홈 달력(officecal.js) · 담당 선생님 달력(teacher.html) · 업무 프로그램 오늘 일정 · 원장 페이지
             다른 선생님 · 조교에게는 안 보임 (firestore.rules)
   ═══════════════════════════════════════════════════════════ */
import { getApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import { getFirestore, collection, doc, getDoc, getDocs, query, where, writeBatch, updateDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

const db = getFirestore(getApp(), (() => { try { return localStorage.getItem('fmDemo') === '1' ? 'demo' : '(default)'; } catch (e) { return '(default)'; } })());
const auth = getAuth(getApp());
const KEEP_DAYS = 21;   // 결석한 지 이만큼 지난 사유서는 「보충 정하기」 목록에서 뺌

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const p2 = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
const md = (s) => { const d = new Date(s + 'T00:00:00'); return isNaN(d) ? s : `${d.getMonth() + 1}/${d.getDate()}(${'일월화수목금토'[d.getDay()]})`; };
const when = (m) => `${md(m.date)} ${m.startTime}${m.endTime ? '~' + m.endTime : ''}`;
const lastDate = (a) => [...(a.dates || [])].sort().pop() || '';
const absForwarded = (a) => a.source === 'phone' || a.verified === true;   // 관리부가 확인해 넘긴 사유서

let me = null, abs = [], mks = [], studs = [], showPast = false, form = null;

onAuthStateChanged(auth, async (u) => {
  me = null;
  if (!u) return;
  try {
    const t = await getDoc(doc(db, 'teachers', u.uid));
    if (!t.exists()) return;
    me = { uid: u.uid, name: t.data().name || '' };
    await load();
  } catch (e) { console.warn('[보충 일정]', e.message); }
});

async function load() {
  if (!me) return;
  const mine = (c) => getDocs(query(collection(db, c), where('teacherUid', '==', me.uid)));
  const rows = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));
  try {
    const [a, m, s] = await Promise.all([mine('absences'), mine('makeupClasses'), mine('students')]);
    abs = rows(a); mks = rows(m);
    studs = rows(s).filter((x) => x.status !== '퇴원')
      .sort((x, y) => String(x.classGroup || '').localeCompare(String(y.classGroup || ''), 'ko') || String(x.name || '').localeCompare(String(y.name || ''), 'ko'));
    render();
  } catch (e) {
    const el = $('mkBody'); if (el) el.innerHTML = `<div class="empty-state">보충 일정을 불러오지 못했습니다 (${esc(e.message)})</div>`;
  }
}
window.mkInit = load;

const confirmedOf = (absId) => mks.filter((m) => m.absenceId === absId && m.status === 'confirmed').sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));

function absCard(a) {
  const plan = a.makeupPlan || '', list = confirmedOf(a.id);
  const btn = (label, call, gold) => `<button type="button" class="btn ${gold ? 'btn-gold' : 'btn-outline'} btn-sm" onclick="${call}">${label}</button>`;
  const state = plan === 'inclass' ? '<b style="color:#2E9E5B;">수업 시간 중 보충</b>'
    : plan === 'separate' ? `<b style="color:#2E9E5B;">별도 보충</b> ${esc(list.map(when).join(', '))}` : '';
  const buttons = !absForwarded(a) ? '<span style="font-size:12px;color:#B26A00;font-weight:700;">관리부 확인 중 — 확인이 끝나면 보충을 정할 수 있어요</span>'
    : plan === 'inclass' ? btn('다시 정하기', `mkPlan('${a.id}','')`)
      : plan === 'separate' ? btn('보충 하루 더 잡기', `mkOpen('','${a.id}')`)
        : btn('수업 시간 중 보충', `mkPlan('${a.id}','inclass')`) + btn('별도 보충 일정 잡기', `mkOpen('','${a.id}')`, true);
  return `<div class="mk-card">
    <div><b class="nm">${esc(a.studentName)}</b> <span class="mt">${esc(a.branch || '')} · ${esc(a.classGroup || '')}</span></div>
    <div class="ln"><b style="color:#C8541F;">${esc([...(a.dates || [])].sort().map(md).join(', '))} 결석</b> · ${esc(a.reason || '')}${a.detail ? ` <span class="mt">— ${esc(a.detail)}</span>` : ''}</div>
    ${state ? `<div class="ln">${state}</div>` : ''}
    <div class="bt">${buttons}</div>
  </div>`;
}
function mkCard(m) {
  const live = m.status === 'confirmed', past = m.date < daysAgo(0);
  return `<div class="mk-card${live && !past ? '' : ' off'}">
    <div><b class="nm">${esc(when(m))}</b> ${live ? '' : '<span style="color:#D64545;font-size:12px;font-weight:700;">취소됨</span>'}</div>
    <div class="ln"><b>${esc(m.studentName)}</b> <span class="mt">${esc(m.branch || '')} · ${esc(m.classGroup || '')}${m.absenceId ? ' · 결석 보충' : ''}</span></div>
    ${m.note ? `<div class="ln mt">${esc(m.note)}</div>` : ''}
    ${live && !past ? `<div class="bt"><button type="button" class="btn btn-outline btn-sm" onclick="mkOpen('${m.id}')">변경</button><button type="button" class="btn btn-outline btn-sm" onclick="mkCancel('${m.id}')">보충 취소</button></div>` : ''}
  </div>`;
}
function render() {
  const el = $('mkBody'); if (!el) return;
  const from = daysAgo(KEEP_DAYS), today = daysAgo(0);
  const recent = abs.filter((a) => lastDate(a) >= from).sort((a, b) => lastDate(a).localeCompare(lastDate(b)));
  const todo = recent.filter((a) => absForwarded(a) && !a.makeupPlan), wait = recent.filter((a) => !absForwarded(a)), done = recent.filter((a) => absForwarded(a) && a.makeupPlan);
  const key = (m) => m.date + m.startTime;
  const next = mks.filter((m) => m.status === 'confirmed' && m.date >= today).sort((a, b) => key(a).localeCompare(key(b)));
  const old = mks.filter((m) => !next.includes(m)).sort((a, b) => key(b).localeCompare(key(a)));
  const sec = (t, n, html) => `<div class="mk-sec">${t} <small>${n}건</small></div>${html}`;
  el.innerHTML =
    sec('보충을 정할 결석', todo.length, todo.map(absCard).join('') || '<div class="mk-none">보충을 정할 결석이 없습니다.</div>')
    + (wait.length ? sec('관리부 확인 중', wait.length, wait.map(absCard).join('')) : '')
    + sec('앞으로 있을 보충', next.length, next.map(mkCard).join('') || '<div class="mk-none">잡아 둔 보충이 없습니다.</div>')
    + (done.length ? sec('보충을 정한 결석', done.length, done.map(absCard).join('')) : '')
    + (old.length ? `<div class="mk-sec"><a href="#" onclick="mkTogglePast();return false;">${showPast ? '지난 보충 접기' : `지난 보충 · 취소한 보충 보기 (${old.length}건)`}</a></div>${showPast ? old.slice(0, 100).map(mkCard).join('') : ''}` : '');
}
window.mkTogglePast = () => { showPast = !showPast; render(); };

window.mkPlan = async function (absId, plan) {
  const a = abs.find((x) => x.id === absId); if (!a) return;
  try {
    await updateDoc(doc(db, 'absences', absId), { makeupPlan: plan, makeupAt: serverTimestamp(), makeupBy: me.name, readByTeacher: true });
    a.makeupPlan = plan; render();
  } catch (e) { alert('저장하지 못했습니다: ' + e.message); }
};

// ── 일정 잡기 · 변경 창 ──  id: 고칠 일정 / absId: 결석 사유서에서 잡을 때 / 둘 다 없으면 학생을 고름
window.mkOpen = function (id, absId) {
  const m = id ? mks.find((x) => x.id === id) : null, a = absId ? abs.find((x) => x.id === absId) : null;
  form = { m, a };
  const fixed = m || a;
  const div = document.createElement('div');
  div.id = 'mkModal'; div.className = 'mk-ov';
  div.innerHTML = `<div class="mk-box">
    <div style="font-size:17px;font-weight:800;margin-bottom:12px;">${m ? '보충 일정 변경' : '보충 일정 잡기'}</div>
    <label>학생</label>
    ${fixed ? `<div style="font-weight:700;">${esc(fixed.studentName)} <span class="mt">${esc(fixed.classGroup || '')}</span></div>`
    : `<select id="mkStu"><option value="">학생을 골라 주세요</option>${studs.map((s) => `<option value="${esc(s.id)}">${esc(s.classGroup || '반 미배정')} · ${esc(s.name)}</option>`).join('')}</select>`}
    ${a ? `<div class="mt" style="margin-top:4px;">${esc([...(a.dates || [])].sort().map(md).join(', '))} 결석 · ${esc(a.reason || '')}</div>` : ''}
    <label>보충 날짜</label><input type="date" id="mkDate" min="${daysAgo(0)}" value="${esc(m ? m.date : '')}">
    <div style="display:flex;gap:10px;"><div style="flex:1;"><label>시작 시각</label><input type="time" id="mkStart" step="600" value="${esc(m ? m.startTime : '')}"></div>
      <div style="flex:1;"><label>끝 시각 (선택)</label><input type="time" id="mkEnd" step="600" value="${esc(m ? m.endTime : '')}"></div></div>
    <label>안내 (선택 · 학생과 학부모님께도 보입니다)</label><textarea id="mkNote" rows="2" maxlength="300" placeholder="예) 교재와 오답 노트를 가져오세요.">${esc(m ? m.note : '')}</textarea>
    <div class="mt" style="margin-top:8px;">${m ? '날짜나 시각을 바꾸면' : '확정하면'} 관리부, 학생, 학부모님께 알림이 갑니다.</div>
    <div id="mkErr" style="color:#D64545;font-size:13px;font-weight:700;margin-top:8px;"></div>
    <div style="display:flex;gap:8px;margin-top:14px;"><button type="button" class="btn btn-outline btn-sm" style="flex:1;" onclick="mkClose()">닫기</button>
      <button type="button" class="btn btn-gold btn-sm" style="flex:1;" id="mkGo" onclick="mkSave()">${m ? '변경 저장' : '보충 확정'}</button></div>
  </div>`;
  document.body.appendChild(div);
};
window.mkClose = () => { $('mkModal')?.remove(); form = null; };
window.mkSave = async function () {
  const { m, a } = form;
  const err = (t) => { $('mkErr').textContent = t; };
  const v = { date: $('mkDate').value, startTime: $('mkStart').value.slice(0, 5), endTime: $('mkEnd').value.slice(0, 5), note: $('mkNote').value.trim().slice(0, 300) };
  const sid = m ? m.studentId : a ? a.studentId : $('mkStu').value;
  if (!sid) return err('학생을 골라 주세요.');
  if (!v.date) return err('보충 날짜를 골라 주세요.');
  if (v.date < daysAgo(0)) return err('지난 날짜에는 잡을 수 없습니다.');
  if (!v.startTime) return err('시작 시각을 넣어 주세요.');
  if (v.endTime && v.endTime <= v.startTime) return err('끝 시각이 시작 시각보다 늦어야 합니다.');
  const go = $('mkGo'); go.disabled = true;
  try {
    const b = writeBatch(db);
    if (m) b.update(doc(db, 'makeupClasses', m.id), { ...v, updatedAt: serverTimestamp() });
    else {
      const s = studs.find((x) => x.id === sid);
      if (!s) { go.disabled = false; return err('지금 담당 학생이 아니어서 보충을 잡을 수 없습니다.'); }
      b.set(doc(collection(db, 'makeupClasses')), {
        studentId: sid, studentName: s.name || '', branch: s.branch || '', grade: s.grade || '', classGroup: s.classGroup || '',
        teacherUid: me.uid, teacherName: me.name, ...v, status: 'confirmed', absenceId: a ? a.id : '', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      if (a) b.update(doc(db, 'absences', a.id), { makeupPlan: 'separate', makeupAt: serverTimestamp(), makeupBy: me.name, readByTeacher: true });
    }
    await b.commit();
    mkClose(); await load();
  } catch (e) { go.disabled = false; err('저장하지 못했습니다: ' + e.message); }
};
window.mkCancel = async function (id) {
  const m = mks.find((x) => x.id === id); if (!m) return;
  if (!confirm(`${m.studentName} 학생의 ${when(m)} 보충을 취소할까요?\n관리부와 학생, 학부모님께 취소 알림이 갑니다.`)) return;
  try {
    const b = writeBatch(db);
    b.update(doc(db, 'makeupClasses', id), { status: 'canceled', updatedAt: serverTimestamp() });
    // 이 결석에 남은 보충이 없으면 다시 「보충을 정할 결석」으로 (사유서가 이미 지워졌으면 일정만 취소)
    if (m.absenceId && abs.some((a) => a.id === m.absenceId) && confirmedOf(m.absenceId).length === 1) b.update(doc(db, 'absences', m.absenceId), { makeupPlan: '', makeupAt: serverTimestamp(), makeupBy: me.name });
    await b.commit(); await load();
  } catch (e) { alert('취소하지 못했습니다: ' + e.message); }
};
