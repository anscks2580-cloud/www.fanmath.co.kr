/* ═══════════════════════════════════════════════════════════
   산본관 사전 클리닉 (2026.12.22) — 선생님 · 관리부 페이지 공용
   그날 학생이 할 사전 클리닉을 미리 적어 두면, 산본관 출결패드(checkin-pad.html)에서 등원 체크할 때 그 학생 화면에 나옴
     mountPreClinic(el)  — 로그인 계정으로 자동 판단
       · 선생님 : 본인 담당 산본관 학생만
       · 관리부 : 산본관 학생 전체 (선생님별로 골라 보기)
   저장 : preClinics/{날짜_학생uid}
          { date, studentId, studentName, grade, classGroup, branch:'산본관', teacherUid(담당 선생님), content, updatedAt, updatedBy }
          내용을 지우고 저장하면 문서도 지움
   평촌관은 쓰지 않음 (출결패드도 산본관 기기에서만 이 내용을 읽음)
   ═══════════════════════════════════════════════════════════ */
import { getApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import { getFirestore, collection, doc, getDoc, getDocs, writeBatch, query, where, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import { esc, ymd, addDays, mdw, dowOf, daysOf, clsName } from '/hw-due.js?v=20261222a';

export const PC_BRANCH = '산본관';
const MAX = 200;   // 출결패드 한 화면에 들어가는 길이 (보안 규칙도 같은 값)
const ko = (a, b) => String(a || '').localeCompare(String(b || ''), 'ko', { numeric: true });
const todayKST = () => ymd(new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul' })));

const CSS_TEXT = `
.pcl{font-size:14px;line-height:1.6;}
.pcl .pcl-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:12px 0;}
.pcl input,.pcl select,.pcl textarea{box-sizing:border-box;font:inherit;color:inherit;background:#fff;border:1px solid rgba(30,24,56,.16);border-radius:8px;padding:8px 11px;outline:none;color-scheme:light;}
.pcl input:focus,.pcl select:focus,.pcl textarea:focus{border-color:#5B3FA6;}
.pcl input[type=checkbox]{width:16px;height:16px;padding:0;accent-color:#5B3FA6;}
.pcl button{font:inherit;font-weight:700;border-radius:8px;border:1px solid rgba(30,24,56,.16);background:#fff;color:#5B3FA6;padding:8px 14px;cursor:pointer;white-space:nowrap;}
.pcl button.on,.pcl button.main{background:#5B3FA6;color:#fff;border-color:#5B3FA6;}
.pcl button:disabled{opacity:.5;cursor:default;}
.pcl .mut{color:#6B6489;font-size:13px;}
.pcl .pcl-cls{border:1px solid rgba(30,24,56,.12);border-radius:12px;padding:14px;margin-bottom:14px;}
.pcl .pcl-cls h4{margin:0 0 10px;font-size:15px;}
.pcl .pcl-all{display:flex;gap:8px;margin-bottom:10px;}
.pcl .pcl-all input{flex:1;min-width:0;}
.pcl .pcl-row{display:grid;grid-template-columns:120px 1fr;gap:10px;align-items:start;padding:8px 0;border-top:1px solid rgba(30,24,56,.07);}
.pcl .pcl-row b{display:block;}
.pcl .pcl-row textarea{width:100%;min-height:44px;resize:vertical;line-height:1.5;field-sizing:content;}
.pcl .pcl-row textarea.chg{border-color:#D97B1A;background:#FFFAF2;}
.pcl .pcl-save{position:sticky;bottom:0;display:flex;gap:12px;align-items:center;flex-wrap:wrap;background:#fff;border-top:1px solid rgba(30,24,56,.12);padding:12px 0;}
.pcl .er{color:#D64545;font-weight:600;} .pcl .ok{color:#2E9E5B;font-weight:600;}
@media (max-width:600px){.pcl .pcl-row{grid-template-columns:1fr;gap:4px;}.pcl .pcl-all{flex-wrap:wrap;}.pcl .pcl-all input{flex:1 1 100%;}}
`;

export async function mountPreClinic(el) {
  if (!el) return null;
  if (!document.getElementById('pcl-css')) { const st = document.createElement('style'); st.id = 'pcl-css'; st.textContent = CSS_TEXT; document.head.appendChild(st); }
  el.classList.add('pcl');
  el.innerHTML = '<div class="mut">불러오는 중…</div>';
  const db = getFirestore(getApp(), (() => { try { return localStorage.getItem('fmDemo') === '1' ? 'demo' : '(default)'; } catch (e) { return '(default)'; } })());
  const user = getAuth(getApp()).currentUser;
  if (!user) { el.innerHTML = '<div class="er">로그인이 필요합니다.</div>'; return null; }
  const isAdmin = await getDoc(doc(db, 'admins', user.uid)).then((d) => d.exists()).catch(() => false);

  const S = { date: todayKST(), teacher: '', every: false, students: [], names: {}, saved: {}, draft: {}, msg: '', err: '', busy: false };
  let loadNo = 0;
  const val = (id) => (id in S.draft ? S.draft[id] : (S.saved[id] || ''));
  const changed = () => Object.keys(S.draft).filter((id) => S.draft[id].trim() !== (S.saved[id] || ''));
  const comes = (s) => { const d = daysOf(s); return !d.length || d.includes(dowOf(S.date)); };   // 등원 요일이 안 적힌 학생은 늘 보임

  async function loadStudents() {
    const base = collection(db, 'students');
    const snap = await getDocs(isAdmin ? query(base, where('branch', '==', PC_BRANCH)) : query(base, where('teacherUid', '==', user.uid)));
    S.students = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((s) => s.status !== '퇴원' && s.branch === PC_BRANCH);
    if (isAdmin) (await getDocs(collection(db, 'teachers'))).forEach((d) => { S.names[d.id] = d.data().name || ''; });
  }
  async function loadDay() {
    const no = ++loadNo, cond = [where('date', '==', S.date)];
    if (!isAdmin) cond.push(where('teacherUid', '==', user.uid));
    const snap = await getDocs(query(collection(db, 'preClinics'), ...cond));
    if (no !== loadNo) return;   // 그 사이 다른 날짜를 고름
    S.saved = {}; S.draft = {};
    snap.forEach((d) => { const r = d.data(); S.saved[r.studentId] = r.content || ''; });
  }
  async function reload() {
    S.err = '';
    try { await Promise.all([loadStudents(), loadDay()]); } catch (e) { S.err = '불러오지 못했어요: ' + e.message; }
    render();
  }

  function groups() {
    const m = new Map();
    S.students.filter((s) => (!S.teacher || s.teacherUid === S.teacher) && (S.every || comes(s) || val(s.id))).forEach((s) => {
      const cls = clsName(s.classGroup) || '반 미정', k = `${s.teacherUid || ''}|${cls}`;
      if (!m.has(k)) m.set(k, { k, cls, t: isAdmin ? (S.names[s.teacherUid] || '담당 미정') : '', list: [] });
      m.get(k).list.push(s);
    });
    const out = [...m.values()].sort((a, b) => ko(a.t, b.t) || ko(a.cls, b.cls));
    out.forEach((g) => g.list.sort((a, b) => ko(a.name, b.name)));
    return out;
  }
  function render() {
    const gs = groups(), today = todayKST(), tomorrow = addDays(today, 1);
    const teachers = [...new Set(S.students.map((s) => s.teacherUid).filter(Boolean))].sort((a, b) => ko(S.names[a], S.names[b]));
    const past = S.date < today;
    el.innerHTML = `
      <div class="mut">학생이 <b>산본관 출결패드</b>에서 등원 체크를 하면 여기에 적은 내용이 그 학생 화면에 나옵니다. 학부모님께는 보내지 않습니다.</div>
      <div class="pcl-bar">
        <button type="button" data-day="${today}" class="${S.date === today ? 'on' : ''}">오늘</button>
        <button type="button" data-day="${tomorrow}" class="${S.date === tomorrow ? 'on' : ''}">내일</button>
        <input type="date" data-f="date" value="${S.date}" aria-label="날짜">
        <b>${esc(mdw(S.date))}</b>
        ${isAdmin ? `<select data-f="teacher" aria-label="선생님"><option value="">전체 선생님</option>${teachers.map((t) => `<option value="${esc(t)}" ${t === S.teacher ? 'selected' : ''}>${esc(S.names[t] || '이름 없음')}</option>`).join('')}</select>` : ''}
        <label class="mut" style="display:inline-flex;gap:6px;align-items:center;"><input type="checkbox" data-f="every" ${S.every ? 'checked' : ''}>이 날 등원 요일이 아닌 학생도 보기</label>
      </div>
      ${S.err ? `<div class="er">${esc(S.err)}</div>` : ''}
      ${gs.map((g) => `<div class="pcl-cls" data-g="${esc(g.k)}">
        <h4>${g.t ? esc(g.t) + ' · ' : ''}${esc(g.cls)} <span class="mut">${g.list.length}명</span></h4>
        ${past ? '' : `<div class="pcl-all"><input type="text" maxlength="${MAX}" placeholder="반 전체에 같은 내용 (예: 3단원 오답 시험지 1~10번)" aria-label="${esc(g.cls)} 전체 내용"><button type="button" data-fill="${esc(g.k)}">빈 칸에 모두 넣기</button></div>`}
        ${g.list.map((s) => `<div class="pcl-row"><div><b>${esc(s.name)}</b><span class="mut">${esc(s.grade || '')}</span></div>
          <textarea rows="1" maxlength="${MAX}" data-s="${esc(s.id)}" aria-label="${esc(s.name)} 사전 클리닉" ${past ? 'readonly' : 'placeholder="사전 클리닉 내용"'}>${esc(val(s.id))}</textarea></div>`).join('')}
      </div>`).join('') || (S.err ? '' : `<div class="mut">${S.students.length ? '이 날 등원하는 산본관 학생이 없습니다.' : '담당 산본관 학생이 없습니다.'}</div>`)}
      ${past ? '<div class="mut">지난 날짜는 보기만 할 수 있습니다.</div>' : '<div class="pcl-save"><button type="button" class="main" data-save>저장</button><span data-msg></span></div>'}`;
    paint();
  }
  // 입력 중에는 다시 그리지 않고 표시만 바꿈
  function paint() {
    const ch = changed();
    el.querySelectorAll('textarea[data-s]').forEach((t) => t.classList.toggle('chg', ch.includes(t.dataset.s)));
    const b = el.querySelector('[data-save]'), m = el.querySelector('[data-msg]');
    if (b) { b.disabled = S.busy || !ch.length; b.textContent = S.busy ? '저장 중…' : '저장'; }
    if (m) { m.className = ch.length ? 'mut' : 'ok'; m.textContent = ch.length ? `아직 저장하지 않은 학생 ${ch.length}명` : S.msg; }
  }
  async function goDay(d) {
    if (!d || d === S.date || S.busy) { render(); return; }
    if (changed().length && !confirm('저장하지 않은 내용이 있습니다. 저장하지 않고 날짜를 바꿀까요?')) { render(); return; }
    S.date = d; S.msg = ''; S.err = ''; S.saved = {}; S.draft = {};
    try { await loadDay(); } catch (e) { S.err = '불러오지 못했어요: ' + e.message; }
    render();
  }
  async function save() {
    const ids = changed(); if (!ids.length || S.busy) return;
    S.busy = true; paint();
    try {
      for (let i = 0; i < ids.length; i += 400) {   // 한 번에 저장할 수 있는 건수 제한
        const b = writeBatch(db);
        ids.slice(i, i + 400).forEach((id) => {
          const s = S.students.find((x) => x.id === id), content = S.draft[id].trim(), ref = doc(db, 'preClinics', `${S.date}_${id}`);
          if (!content) { b.delete(ref); return; }
          b.set(ref, { date: S.date, studentId: id, studentName: s.name || '', grade: s.grade || '', classGroup: s.classGroup || '', branch: PC_BRANCH,
            teacherUid: s.teacherUid || '', content, updatedAt: serverTimestamp(), updatedBy: user.uid });
        });
        await b.commit();
        ids.slice(i, i + 400).forEach((id) => { const c = S.draft[id].trim(); if (c) S.saved[id] = c; else delete S.saved[id]; delete S.draft[id]; });
      }
      S.msg = `${mdw(S.date)} 사전 클리닉을 저장했습니다.`;
    } catch (e) { alert('저장하지 못했어요: ' + (e.code === 'permission-denied' ? '권한이 없습니다.' : e.message)); }
    S.busy = false; paint();
  }

  el.oninput = (e) => { const id = e.target.dataset.s; if (id) { S.draft[id] = e.target.value; S.msg = ''; paint(); } };
  el.onchange = (e) => {
    const f = e.target.dataset.f;
    if (f === 'date') goDay(e.target.value);
    else if (f === 'teacher') { S.teacher = e.target.value; render(); }
    else if (f === 'every') { S.every = e.target.checked; render(); }
  };
  el.onclick = (e) => {
    const b = e.target.closest('button'); if (!b || S.busy) return;
    if (b.dataset.day) goDay(b.dataset.day);
    else if ('save' in b.dataset) save();
    else if (b.dataset.fill) {
      const box = b.closest('.pcl-cls'), text = box.querySelector('.pcl-all input').value.trim(); if (!text) return;
      box.querySelectorAll('textarea[data-s]').forEach((t) => { if (!t.value.trim()) { t.value = text; S.draft[t.dataset.s] = text; } });
      S.msg = ''; paint();
    }
  };
  await reload();
  // 메뉴를 다시 열 때 — 쓰던 내용이 있으면 그대로 둠
  return { reload: () => (changed().length || S.busy ? Promise.resolve() : reload()) };
}
