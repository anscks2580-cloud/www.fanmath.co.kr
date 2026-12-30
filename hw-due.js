/* ═══════════════════════════════════════════════════════════
   오늘이 기한인 숙제 (2026.12.15) — 관리부 「학생 출결」 · 로비 TV 숙제판 공용
   · 기준은 반별 시간표(class-timetable.js)와 같음
       그 날 수업 기준 바로 전 수업에 낸 숙제 + 그 날이 기한(dueDate)인 숙제
   · 숙제 확인 저장 : hwStatus/{숙제id}_{학생uid} — 시간표 「숙제 확인」과 같은 문서
       → 저장하면 서버(notifyHwStatus)가 학부모 앱 알림을 예약 (2026.12.22: 다음 날 오전 10시에 다른 알림과 함께)
   · 관리부 출결 화면 : attendance.js 가 반마다 <div class="att-hw-slot"> 을 만들고 window.attHwFill(날짜) 를 부름
   · TV 숙제판       : hw-board.html 이 loadDueData · classesOfDay 를 씀
       (2026.12.24) HCS로 숙제 출제한 시험지는 숙제 기록에 없어도 출제 기록(dailyTestResults)에서 바로 읽어 보여 줌
   ═══════════════════════════════════════════════════════════ */
import { getApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import { getFirestore, collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteField, FieldPath, query, where, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

export const DOW = ['일', '월', '화', '수', '목', '금', '토'];
export const ST = { o: { t: '완료', c: '#2E9E5B', bg: '#E6F5EC' }, p: { t: '부분완료', c: '#B7791F', bg: '#FFF3D6' }, x: { t: '미완료', c: '#D64545', bg: '#FDECEC' } };
const REASONS = ['일부 미완료', '풀이과정 없음', '기타'];

export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const p2 = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const parseYmd = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
export const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
export const mdw = (s) => { const d = parseYmd(s); return `${d.getMonth() + 1}/${d.getDate()}(${DOW[d.getDay()]})`; };
export const dowOf = (s) => DOW[parseYmd(s).getDay()];
export const toMin = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '').trim()); return m ? (+m[1]) * 60 + (+m[2]) : null; };
export const clsName = (v) => String(v || '').trim()
  .replace(/\((초|중|고)([1-6])\)\s*(\d+)\s*-\s*([A-Za-z])(?![A-Za-z0-9])/g, '$1$2 $3-$4')
  .replace(/(초|중|고)([1-6])-(\d+)([A-Za-z])(?![A-Za-z0-9])/g, '$1$2 $3-$4');
export const clsNorm = (v) => clsName(v).replace(/\s+/g, '').toLowerCase();
export const daysOf = (s) => {
  const arr = Array.isArray(s?.days) ? s.days : String(s?.days || '').split(/[\s,·/]+/);
  const out = []; arr.forEach((x) => String(x).trim().split('').forEach((ch) => { if (DOW.includes(ch) && !out.includes(ch)) out.push(ch); }));
  return out;
};
export function normSeg(v) {
  const arr = Array.isArray(v) ? v : (v ? [v] : []);
  return arr.map((x) => ({ s: String(x.s || ''), e: String(x.e || ''), k: x.k === '클리닉' ? '클리닉' : '수업' }))
    .filter((x) => toMin(x.s) != null && toMin(x.e) != null && toMin(x.e) > toMin(x.s)).sort((a, b) => toMin(a.s) - toMin(b.s));
}
export const ctId = (branch, uid, cls) => `${branch}__${uid}__${cls}`.replace(/\//g, '_');
export const stId = (logId, sid) => `${logId}_${sid}`;
const clsKey = (c) => { const m = String(c || '').match(/^(초|중|고)\s*(\d)/); return m ? ({ 초: 0, 중: 1, 고: 2 }[m[1]] * 10 + parseInt(m[2], 10)) : 99; };
// 숙제 한 건 → 체크 항목 (교재 · HCS 시험지 · 메모 줄) — 시간표와 같음
export function itemsOf(log) {
  const out = [];
  (Array.isArray(log.books) ? log.books : []).forEach((b) => out.push(`${b.name || '교재'} p.${String(b.range || '').replace(/\s+/g, '')}`));
  (Array.isArray(log.sheets) ? log.sheets : []).forEach((s) => out.push(`HCS ${s.title || '시험지'}`));
  const memo = ('memo' in log) ? (log.memo || '') : (log.content || '');
  memo.split(/\n+/).map((x) => x.trim()).filter(Boolean).forEach((x) => out.push(x));
  if (!out.length && log.content) out.push(String(log.content).trim());
  // 맞춤법 정리 (숙제 없슴 → 숙제 없음)
  return out.slice(0, 12).map((x) => x.replace(/없슴/g, '없음'));
}
// (2026.12.23) 그 반의 바로 전 수업일 — 수업 요일 중 그 날보다 앞선 가장 가까운 날 (공휴일 · 휴원일은 건너뜀, 쉬는 날 달력 off-days.js)
//   days: ['월','수',…]. 요일을 모르면 '' → 예전처럼 숙제가 기록된 마지막 날 기준
export function prevClassDate(days, date, branch) {
  if (!days || !days.length) return '';
  const off = (typeof window !== 'undefined' && window.swcOff) || null;
  for (let i = 1; i <= 28; i++) { const d = addDays(date, -i); if (days.includes(dowOf(d)) && !(off && off.isOff(d, branch))) return d; }
  return '';
}
// (2026.12.25) 숙제 기록이 그 관의 그 반 것인지 — 평촌관 고2 1-B와 산본관 고2 1-B는 다른 반 (선생님 · 반 이름만으로는 섞임)
//   c: { branch, students } · all: 학생 전체. 그 반 학생이 받은 숙제면 관이 잘못 적힌 기록이라도 맞음, 다른 관 이름이거나 받은 학생이 모두 다른 관이면 아님
export function logInClass(l, c, all) {
  if (!c || !c.branch) return true;
  const ids = l.studentIds || [];
  if (ids.length && (c.students || []).some((s) => ids.includes(s.id))) return true;
  if ((l.branch === '평촌관' || l.branch === '산본관') && l.branch !== c.branch) return false;
  const known = (all || []).filter((s) => s.branch && ids.includes(s.id));
  return !(known.length && known.every((s) => s.branch !== c.branch));
}
// 한 반(관 + 선생님 + 반 이름)의 그 날 확인할 숙제 — logs 는 logInClass 로 그 관 것만 거른 것
//   (2026.12.23) 바로 전 수업일(prev) 이후에 낸 숙제 + 그 날이 기한인 숙제. 전 수업에 숙제가 없으면 「숙제 없음」
//   (예전엔 숙제가 기록된 마지막 날을 썼더니, 전 수업에 숙제가 없으면 2주 전 숙제가 떴음)
// (2026.12.30) 학생별 숙제 연장 — homeworkLogs.dueExt = { 학생uid: { d: 새 기한, from: 원래 확인하던 날, by, at } }
//   연장한 학생은 원래 날에는 빠지고(「연장됨」으로만 표시) 새 기한 날에 다시 나옴. 나머지 학생은 그대로
export const extOf = (l, sid) => (l && l.dueExt && l.dueExt[sid] && l.dueExt[sid].d) || '';
// 그 날 확인할 학생만 남긴 숙제 (studentIds = 그 날 확인할 학생, movedIds = 뒤로 미룬 학생). 해당 없으면 null
export function viewOn(l, date, prev) {
  const native = l.date >= prev || l.dueDate === date, ids = l.studentIds || [];
  if (!l.dueExt) return native ? l : null;
  const now = ids.filter((id) => { const e = extOf(l, id); return e ? e === date : native; });
  const moved = native ? ids.filter((id) => extOf(l, id) > date) : [];
  return now.length || moved.length ? { ...l, studentIds: now, movedIds: moved } : null;
}
export function dueLogsOf(logs, teacherUid, cls, date, prev) {
  const n = clsNorm(cls);
  const ls = logs.filter((l) => !l.absent && l.teacherUid === teacherUid && clsNorm(l.classGroup) === n && l.date < date);
  if (!prev) prev = ls.reduce((m, l) => (l.date > m ? l.date : m), '');
  return ls.map((l) => viewOn(l, date, prev)).filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));
}
export function todayLogsOf(logs, teacherUid, cls, date) {
  const n = clsNorm(cls);
  return logs.filter((l) => !l.absent && l.teacherUid === teacherUid && clsNorm(l.classGroup) === n && l.date === date);
}
const isOut = (x) => x.status === '퇴원' || x.withdrawn || x.retired || /^(reviewer|심사용)$/i.test(String(x.name || '').trim());

// ── 그 날 데이터 (숙제 · 숙제 확인 · 학생 앱 완료 체크 · 필요하면 학생 · 선생님 · 수업 시간) ──
export async function loadDueData(date, opts = {}) {
  const db = getFirestore(getApp(), (() => { try { return localStorage.getItem('fmDemo') === '1' ? 'demo' : '(default)'; } catch (e) { return '(default)'; } })());
  const soft = async (p, tag) => { try { return await p; } catch (e) { console.warn('[오늘 숙제]', tag, e.message); return null; } };
  const jobs = [
    soft(getDocs(query(collection(db, 'homeworkLogs'), where('date', '>=', addDays(date, -35)))), '숙제'),
    soft(getDocs(query(collection(db, 'hwStatus'), where('classDate', '>=', addDays(date, -7)))), '숙제 확인'),
    soft(getDocs(query(collection(db, 'homeworkChecks'), where('date', '>=', addDays(date, -35)))), '학생 체크'),
    soft(getDocs(collection(db, 'scheduleEvents')), '학원 일정'),   // 휴원일 → 바로 전 수업일 계산
  ];
  if (opts.full) jobs.push(
    soft(getDocs(collection(db, 'students')), '학생'),
    soft(getDocs(collection(db, 'teachers')), '선생님'),
    soft(getDocs(collection(db, 'classTimes')), '수업 시간'),
    // (2026.12.24) HCS로 숙제 출제한 시험지 — 숙제 기록(homeworkLogs)에 안 들어간 것도 TV 숙제판에 나오게 출제 기록을 직접 읽음
    soft(getDocs(query(collection(db, 'dailyTestResults'), where('date', '>=', addDays(date, -35)))), 'HCS 시험지'),
  );
  const [lg, st, sc, ev, ss, ts, ct, hc] = await Promise.all(jobs);
  if (ev && typeof window !== 'undefined' && window.swcOff) { const list = []; ev.forEach((d) => list.push(d.data())); try { window.swcOff.setEvents(list); } catch (e) {} }
  const D = { date, logs: [], status: {}, selfChk: new Set(), students: [], teachers: {}, times: {}, hcs: [], sheetCov: new Set() };
  lg && lg.forEach((d) => { const x = d.data(); if (x.date && x.date <= date) D.logs.push({ id: d.id, ...x }); });
  st && st.forEach((d) => { D.status[d.id] = d.data(); });
  sc && sc.forEach((d) => { const x = d.data(); if (x.done) D.selfChk.add(stId(x.logId, x.studentId)); });
  ss && ss.forEach((d) => { const x = d.data(); if (!isOut(x)) D.students.push({ id: d.id, ...x }); });
  ts && ts.forEach((d) => { D.teachers[d.id] = { uid: d.id, ...d.data() }; });
  ct && ct.forEach((d) => { D.times[d.id] = { id: d.id, ...d.data() }; });
  // HCS 숙제 시험지(수업 테스트 · 교재 숙제 · 예전 일일테스트 제외) — 학생별 한 건
  hc && hc.forEach((d) => { const x = d.data();
    if (x.source !== 'worksheet' || x.mode === 'class' || x.kind === 'book' || x.absent || !x.testId || !x.studentId || !x.date || x.date > date) return;
    D.hcs.push({ id: d.id, testId: x.testId, studentId: x.studentId, title: x.testTitle || x.title || '시험지', count: x.total || 0, date: x.date, dueDate: x.dueDate || '', ext: !!x.dueExt }); });
  // 숙제 기록에 이미 들어 있는 시험지(시험지 + 학생) — 두 번 나오지 않게
  D.logs.forEach((l) => { if (l.absent) return; (Array.isArray(l.sheets) ? l.sheets : []).forEach((sh) => (l.studentIds || []).forEach((id) => D.sheetCov.add(`${sh.testId}_${id}`))); });
  return D;
}

// (2026.12.24) 숙제 기록에 없는 HCS 숙제 시험지 → 그 반의 그 날 확인할 숙제로
//   반 이름 · 담당 선생님이 아니라 「그 반 학생이 받은 시험지」로 찾음 (원장 · 조교가 대신 냈거나 반 이름이 달라도 나옴)
//   기준은 숙제 기록과 같음: 바로 전 수업일 이후에 낸 것 + 그 날이 기한인 것 (같은 시험지 · 낸 날 · 기한끼리 한 줄)
export function hcsDueOf(D, c, date) {
  if (!D.hcs || !D.hcs.length) return [];
  const ids = new Set(c.students.map((s) => s.id));
  const G = new Map();
  D.hcs.forEach((t) => {
    if (!ids.has(t.studentId) || D.sheetCov.has(`${t.testId}_${t.studentId}`)) return;
    if (t.ext && t.dueDate !== date) return;   // 연장한 시험지는 새 기한 날에만
    if (!(t.dueDate === date || (c.prev && t.date < date && t.date >= c.prev))) return;
    const k = `${t.testId}|${t.date}|${t.dueDate}`;
    if (!G.has(k)) G.set(k, { id: `hcs:${k}:${c.id}`, hcsOnly: true, date: t.date, dueDate: t.dueDate, teacherUid: c.teacherUid, classGroup: c.cls, studentIds: [], sheets: [{ testId: t.testId, title: t.title, count: t.count }], books: [], memo: '', content: '' });
    const g = G.get(k); if (!g.studentIds.includes(t.studentId)) g.studentIds.push(t.studentId);
  });
  return [...G.values()].map((g) => ({ ...g, updatedAt: g.studentIds.slice().sort().join(',') }));
}

// ── 그 날 수업 있는 반 (TV 숙제판) — 학생 명단 기준 반 + 수업 시간 설정 ──
export function classesOfDay(D, date, branch) {
  const dow = dowOf(date);
  const map = new Map();
  D.students.forEach((s) => {
    const raw = clsName(s.classGroup);
    if (!raw || /과외/.test(raw)) return;
    if (branch && s.branch !== branch) return;
    const key = ctId(s.branch || '', s.teacherUid || '', raw);
    if (!map.has(key)) {
      const t = D.teachers[s.teacherUid];
      map.set(key, { id: key, branch: s.branch || '', teacherUid: s.teacherUid || '', teacherName: (t && t.name) || s.teacherName || '', cls: raw, students: [] });
    }
    map.get(key).students.push(s);
  });
  const out = [];
  map.forEach((c) => {
    const saved = D.times[c.id];
    const timed = saved && saved.times && Object.keys(saved.times).length;
    c.segs = timed ? normSeg(saved.times[dow]) : [];
    if (saved && saved.hidden) return;
    if (timed && !c.segs.length) return;                       // 시간을 정해 둔 반인데 오늘은 수업 없음
    c.today = c.students.filter((s) => daysOf(s).includes(dow)).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ko'));
    if (!c.today.length) return;
    c.start = c.segs.length ? toMin(c.segs[0].s) : null;
    c.end = c.segs.length ? toMin(c.segs[c.segs.length - 1].e) : null;
    const cdays = timed ? Object.keys(saved.times).filter((d) => normSeg(saved.times[d]).length) : [...new Set(c.students.flatMap(daysOf))];
    c.prev = prevClassDate(cdays, date, c.branch);
    c.due = dueLogsOf(D.logs.filter((l) => logInClass(l, c, D.students)), c.teacherUid, c.cls, date, c.prev).filter((l) => !l.movedIds || l.studentIds.length).concat(hcsDueOf(D, c, date)).sort((x, y) => x.date.localeCompare(y.date));
    out.push(c);
  });
  return out.sort((a, b) => (a.start ?? 9999) - (b.start ?? 9999) || a.branch.localeCompare(b.branch) || clsKey(a.cls) - clsKey(b.cls) || a.cls.localeCompare(b.cls, 'ko'));
}

// ══════════════════════════════════════════════════════════
//  관리부 「학생 출결」 › 출결 체크 — 반마다 오늘 확인할 숙제 · 완료 체크 · 저장하면 학부모 앱 알림
// ══════════════════════════════════════════════════════════
const CSS = `
.att-hw{margin:8px 0 4px;border:1px solid rgba(91,63,166,0.22);border-radius:10px;background:#FBFAFE;font-size:12.5px;color:#1E1838;}
.att-hw .ah-h{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:7px 10px;border-bottom:1px solid rgba(91,63,166,0.14);}
.att-hw .ah-h b{color:#5B3FA6;}
.att-hw .ah-h .mut{color:#8A8699;font-size:11.5px;}
.att-hw .ah-h .ml{margin-left:auto;}
.att-hw table{border-collapse:collapse;width:100%;}
.att-hw th,.att-hw td{border-top:1px solid rgba(30,24,56,0.07);padding:5px 8px;text-align:center;vertical-align:middle;}
.att-hw th{font-weight:700;color:#4A4560;font-size:11.5px;background:#F4F1FB;}
.att-hw th.hwt{white-space:normal;word-break:keep-all;overflow-wrap:anywhere;line-height:1.45;min-width:150px;}
.att-hw tr.mv td{background:#FFF9E8;color:#6B5A1E;}
.att-hw .xbtn{background:#fff;color:#9A6510;border:1px solid #E0B75A;border-radius:6px;padding:2px 7px;font-size:11px;font-weight:700;font-family:inherit;cursor:pointer;margin-top:4px;white-space:nowrap;}
.att-hw th.l,.att-hw td.l{text-align:left;}
.att-hw tr.dirty td{background:#FFFBEA;}
.att-hw tr.off td{opacity:.5;}
.att-hw .hb{border:1px solid rgba(30,24,56,0.18);background:#fff;color:#4A4560;border-radius:6px;padding:3px 7px;font-size:11.5px;font-family:inherit;cursor:pointer;margin:1px;}
.att-hw .hb.o{background:#2E9E5B;border-color:#2E9E5B;color:#fff;}
.att-hw .hb.p{background:#E0A526;border-color:#E0A526;color:#fff;}
.att-hw .hb.x{background:#D64545;border-color:#D64545;color:#fff;}
.att-hw select,.att-hw input{font-size:11.5px;font-family:inherit;padding:2px 4px;border:1px solid rgba(30,24,56,0.18);border-radius:5px;}
.att-hw .ah-f{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 10px;border-top:1px solid rgba(91,63,166,0.14);}
.att-hw .ah-f .msg{font-size:11.5px;color:#8A8699;}
.att-hw .ah-t{padding:6px 10px;border-top:1px dashed rgba(91,63,166,0.18);color:#4A4560;}
.att-hw .ah-t span{color:#8A8699;}
.att-hw .sbtn{background:#5B3FA6;color:#fff;border:0;border-radius:7px;padding:6px 12px;font-size:12px;font-weight:700;font-family:inherit;cursor:pointer;}
.att-hw .sbtn[disabled]{background:#C9C2DE;cursor:default;}
.att-hw .obtn{background:#fff;color:#5B3FA6;border:1px solid #5B3FA6;border-radius:6px;padding:2px 8px;font-size:11px;font-weight:700;font-family:inherit;cursor:pointer;margin-top:3px;}
.att-hw .obtn[disabled]{color:#C9C2DE;border-color:#DDD8EC;cursor:default;}
.att-hw .tw{overflow-x:auto;}
.att-row{display:grid;grid-template-columns:minmax(220px,34%) 1fr;gap:12px;align-items:start;margin-bottom:12px;padding-bottom:12px;border-bottom:1px dashed rgba(91,63,166,0.15);}
.att-row:last-child{border-bottom:0;}
.att-row .att-hw-slot:empty::before{content:'오늘 확인할 숙제 없음';font-size:12px;color:#B5B0C4;display:block;padding:8px 2px;}
@media (max-width:900px){.att-row{grid-template-columns:1fr;}}
.att-hw .gbtn{background:#fff;color:#2E9E5B;border:1px solid #2E9E5B;border-radius:6px;padding:3px 8px;font-size:11.5px;font-family:inherit;cursor:pointer;}
`;
const H = { date: '', data: null, loading: null, state: {} };   // state: hwStatus 문서 id → { logId, sid, items[], r[], rt[], memo, dirty } (다시 그려도 입력한 것 유지)

function ensureCss() { if (!document.getElementById('att-hw-css')) { const s = document.createElement('style'); s.id = 'att-hw-css'; s.textContent = CSS; document.head.appendChild(s); } }
const cache = () => (typeof studentsCache !== 'undefined' ? studentsCache : []);   // admin/js/01-core.js
const tCache = () => (typeof teachersCache !== 'undefined' ? teachersCache : []);
const attSt = (uid) => { try { return (typeof attStatus !== 'undefined' && attStatus[uid]) || ''; } catch (e) { return ''; } };

async function ensureData(date, force) {
  if (!force && H.date === date && H.data) return H.data;
  if (!force && H.date === date && H.loading) return H.loading;
  if (H.date !== date) H.state = {};
  H.date = date; H.data = null;
  H.loading = loadDueData(date).then((D) => { if (H.date === date) H.data = D; H.loading = null; return D; });
  return H.loading;
}

function stateOf(k, logId, sid, n) {
  if (!H.state[k]) {
    const old = H.data && H.data.status[k];
    const oi = (i) => (old && Array.isArray(old.items) && old.items[i]) || {};
    H.state[k] = { logId, sid, items: Array.from({ length: n }, (_, i) => oi(i).s || ''), r: Array.from({ length: n }, (_, i) => oi(i).r || ''), rt: Array.from({ length: n }, (_, i) => oi(i).rt || ''), memo: (old && old.memo) || '', dirty: false };
  }
  return H.state[k];
}

function cellHtml(st, i) {
  const v = st.items[i] || '';
  const btns = ['o', 'p', 'x'].map((k) => `<button type="button" class="hb ${v === k ? k : ''}" data-set="${k}" data-i="${i}">${ST[k].t}</button>`).join('');
  let extra = '';
  if (v === 'p') {
    const r = st.r[i] || '';
    extra = `<div style="margin-top:3px;"><select class="rs" data-i="${i}" style="${r ? '' : 'border-color:#E2B53E;background:#FFFBEA;'}"><option value="">이유 선택</option>${REASONS.map((x, n) => `<option value="${x}" ${r === x ? 'selected' : ''}>${n + 1}. ${x}</option>`).join('')}</select>${r === '기타' ? ` <input class="rt" data-i="${i}" value="${esc(st.rt[i] || '')}" placeholder="이유" maxlength="40" style="width:90px;${st.rt[i] ? '' : 'border-color:#E2B53E;background:#FFFBEA;'}">` : ''}</div>`;
  }
  return `<div style="white-space:nowrap;">${btns}</div>${extra}`;
}

// 출결 체크 반 하나의 칸 채우기
function fillSlot(slot, date) {
  const D = H.data; if (!D) return;
  const ids = String(slot.dataset.ids || '').split(',').filter(Boolean);
  const studs = ids.map((id) => cache().find((s) => s.id === id)).filter(Boolean);
  // 반 안에 담당 선생님이 다른 학생이 섞여 있을 수 있어 선생님 + 반 이름으로 묶음
  const groups = new Map();
  studs.forEach((s) => {
    const cls = clsName(s.classGroup); if (!cls || /과외/.test(cls)) return;
    const key = `${s.branch || ''}__${s.teacherUid || ''}__${clsNorm(cls)}`;
    if (!groups.has(key)) groups.set(key, { teacherUid: s.teacherUid || '', cls, branch: s.branch || '', studs: [] });
    groups.get(key).studs.push(s);
  });
  let html = '';
  groups.forEach((g) => {
    const tName = (tCache().find((t) => t.id === g.teacherUid) || {}).name || g.studs[0].teacherName || '';
    const here = new Set(g.studs.map((s) => s.id));
    const all = cache().filter((s) => (s.teacherUid || '') === g.teacherUid && (s.branch || '') === g.branch && clsNorm(s.classGroup) === clsNorm(g.cls));
    const ct = D.times && D.times[ctId(g.branch, g.teacherUid, g.cls)];
    const cdays = ct && ct.times && Object.keys(ct.times).some((d) => normSeg(ct.times[d]).length) ? Object.keys(ct.times).filter((d) => normSeg(ct.times[d]).length) : [...new Set((all.length ? all : g.studs).flatMap(daysOf))];
    const mine = D.logs.filter((l) => logInClass(l, { branch: g.branch, students: all.length ? all : g.studs }, cache()));
    const due = dueLogsOf(mine, g.teacherUid, g.cls, date, prevClassDate(cdays, date, g.branch)).filter((l) => [...(l.studentIds || []), ...(l.movedIds || [])].some((id) => here.has(id)));
    const todays = todayLogsOf(mine, g.teacherUid, g.cls, date).filter((l) => (l.studentIds || []).some((id) => here.has(id)));
    if (!due.length && !todays.length) return;
    due.forEach((l) => {
      const items = itemsOf(l);
      const rows = (l.studentIds || []).filter((id) => here.has(id)).map((id) => g.studs.find((s) => s.id === id)).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ko'));
      const moved = (l.movedIds || []).filter((id) => here.has(id)).map((id) => g.studs.find((s) => s.id === id)).filter(Boolean);
      html += `<div class="att-hw" data-log="${l.id}" data-t="${esc(g.teacherUid)}" data-cls="${esc(g.cls)}" data-br="${esc(g.branch)}" data-tn="${esc(tName)}">
        <div class="ah-h"><b>숙제 확인</b><span>${mdw(l.date)} 낸 숙제${l.dueDate ? ` · <b style="color:#B7791F;">기한 ${mdw(l.dueDate)}</b>` : ''}</span><span class="mut">${esc(tName ? tName + 'T' : '')}</span>
          <button type="button" class="gbtn ml" data-allo="1">결석 빼고 모두 완료</button></div>
        <div class="tw"><table><tr><th class="l" style="width:96px;">학생</th>${items.map((t, i) => `<th class="hwt">${esc(t)}</th>`).join('')}<th style="width:150px;">메모</th><th style="width:96px;">알림</th></tr>
        ${rows.map((s) => {
          const k = stId(l.id, s.id), st = stateOf(k, l.id, s.id, items.length), old = D.status[k];
          const a = attSt(s.id), off = a === 'absent';
          const note = old ? `${esc(old.checkedBy || '')}<br>${old.pushRes === 'ok' ? '<span style="color:#2E9E5B;">앱 알림 보냄</span>' : old.pushRes === 'none' ? '앱 미설치·알림 꺼짐' : old.pushRes === 'fail' ? '<span style="color:#D64545;">보내기 실패</span>' : old.pushRes === 'wait' ? '저장됨 · 내일 오전 10시 알림' : '저장됨'}` : '<span style="color:#B7791F;">미확인</span>';
          return `<tr data-k="${k}" class="${st.dirty ? 'dirty' : ''} ${off ? 'off' : ''}">
            <td class="l"><b>${esc(s.name)}</b>${off ? ' <small style="color:#D64545;">결석</small>' : ''}${D.selfChk.has(k) ? '<br><small style="color:#2E9E5B;">학생 앱 완료 체크</small>' : ''}${extOf(l, s.id) === date ? `<br><small style="color:#9A6510;">${esc(mdw(l.dueExt[s.id].from || l.dueDate || l.date))}에서 변경</small>` : ''}<br><button type="button" class="xbtn" data-ext="${s.id}">숙제 연장</button></td>
            ${items.map((_, i) => `<td data-ci="${i}">${cellHtml(st, i)}</td>`).join('')}
            <td><input class="memo" value="${esc(st.memo)}" placeholder="학부모님께 한마디 (선택)" maxlength="80" style="width:100%;box-sizing:border-box;"></td>
            <td style="font-size:11px;color:#8A8699;line-height:1.4;">${note}<br><button type="button" class="obtn" data-one="${k}" ${st.dirty ? '' : 'disabled'}>이 학생만 보내기</button></td></tr>`;
        }).join('')}${moved.map((s) => `<tr class="mv"><td class="l"><b>${esc(s.name)}</b>${attSt(s.id) === 'absent' ? ' <small style="color:#D64545;">결석</small>' : ''}</td><td class="l" colspan="${items.length + 2}"><b>${mdw(extOf(l, s.id))}로 연장됨</b> <small>그날 숙제 확인에 다시 나옵니다</small> <button type="button" class="xbtn" style="margin:0 0 0 6px;" data-ext="${s.id}">날짜 바꾸기 · 취소</button></td></tr>`).join('')}
        </table></div>
        <div class="ah-f"><button type="button" class="sbtn" data-save="1" disabled>바뀐 학생 모두 보내기</button><span class="msg">항목마다 완료 · 부분완료 · 미완료를 누르고 학생별 「이 학생만 보내기」 또는 「모두 보내기」를 누르면 학부모님 앱으로 다음 날 오전 10시에 알림이 갑니다.</span></div>
      </div>`;
    });
    if (todays.length) html += `<div class="att-hw"><div class="ah-t"><b style="color:#5B3FA6;">오늘 낸 숙제</b> ${todays.map((l) => esc(itemsOf(l).join(' / '))).join(' · ')} <span>— 다음 수업 때 확인 · 학부모 알림은 마감 후 다음 날 오전</span></div></div>`;
  });
  slot.innerHTML = html;
  slot.querySelectorAll('.att-hw[data-log]').forEach((box) => { bindBox(box, date); updFt(box); });
}

function bindBox(box, date) {
  box.querySelectorAll('[data-ext]').forEach((b) => { b.onclick = () => {
    const s = cache().find((x) => x.id === b.dataset.ext); if (!s) return;
    // 같은 날 확인할 이 학생의 숙제를 한 번에 (숙제가 여러 건으로 나뉘어 있어도 함께 미룸)
    const slot = box.closest('.att-hw-slot');
    const logs = [...slot.querySelectorAll('.att-hw[data-log]')].filter((x) => x.querySelector(`[data-ext="${window.CSS.escape(s.id)}"]`)).map((x) => H.data.logs.find((l) => l.id === x.dataset.log)).filter(Boolean);
    openHwExtend({ logs, student: s, date, who: (window.currentAdmin && window.currentAdmin.name) || '관리부', onDone: () => { document.querySelectorAll('.att-hw-slot').forEach((x) => fillSlot(x, date)); } });
  }; });
  const mark = (tr) => { H.state[tr.dataset.k].dirty = true; tr.classList.add('dirty'); const ob = tr.querySelector('[data-one]'); if (ob) ob.disabled = false; updFt(box); };
  box.querySelectorAll('tr[data-k]').forEach((tr) => {
    const k = tr.dataset.k;
    const redraw = (i) => { const td = tr.querySelector(`td[data-ci="${i}"]`); if (td) td.innerHTML = cellHtml(H.state[k], i); };
    tr.addEventListener('click', (e) => {
      const one = e.target.closest('button[data-one]'); if (one) { saveBox(box, date, one.dataset.one); return; }
      const b = e.target.closest('button[data-set]'); if (!b) return;
      const st = H.state[k], i = +b.dataset.i, v = b.dataset.set;
      st.items[i] = st.items[i] === v ? '' : v;
      if (st.items[i] !== 'p') { st.r[i] = ''; st.rt[i] = ''; }
      redraw(i); mark(tr);
      if (st.items[i] === 'p') { const sel = tr.querySelector(`td[data-ci="${i}"] select.rs`); if (sel) sel.focus(); }
    });
    tr.addEventListener('change', (e) => {
      const sel = e.target.closest('select.rs'); if (!sel) return;
      const st = H.state[k], i = +sel.dataset.i; st.r[i] = sel.value; if (sel.value !== '기타') st.rt[i] = '';
      redraw(i); mark(tr);
      if (sel.value === '기타') { const t = tr.querySelector(`td[data-ci="${i}"] input.rt`); if (t) t.focus(); }
    });
    tr.addEventListener('input', (e) => {
      const t = e.target.closest('input.rt'); if (t) { H.state[k].rt[t.dataset.i] = t.value; mark(tr); return; }
      const m = e.target.closest('input.memo'); if (m) { H.state[k].memo = m.value; mark(tr); }
    });
  });
  box.querySelector('[data-allo]').onclick = () => {
    box.querySelectorAll('tr[data-k]').forEach((tr) => {
      const st = H.state[tr.dataset.k];
      if (attSt(st.sid) === 'absent') return;   // 결석(빨간색) 학생은 빼고
      st.items = st.items.map(() => 'o'); st.r = st.r.map(() => ''); st.rt = st.rt.map(() => ''); st.dirty = true;
      st.items.forEach((_, i) => { const td = tr.querySelector(`td[data-ci="${i}"]`); if (td) td.innerHTML = cellHtml(st, i); });
      tr.classList.add('dirty');
      const ob = tr.querySelector('[data-one]'); if (ob) ob.disabled = false;
    });
    updFt(box);
  };
  box.querySelector('[data-save]').onclick = () => saveBox(box, date);
}

function updFt(box) {
  const n = [...box.querySelectorAll('tr[data-k]')].filter((tr) => H.state[tr.dataset.k] && H.state[tr.dataset.k].dirty).length;
  const b = box.querySelector('[data-save]');
  b.disabled = !n; b.textContent = n ? `바뀐 학생 모두 보내기 (${n}명)` : '바뀐 학생 모두 보내기';
}

async function saveBox(box, date, onlyK) {
  const D = H.data; if (!D) return;
  const user = getAuth(getApp()).currentUser; if (!user) { alert('로그인이 필요합니다.'); return; }
  const db = getFirestore(getApp(), (() => { try { return localStorage.getItem('fmDemo') === '1' ? 'demo' : '(default)'; } catch (e) { return '(default)'; } })());
  const log = D.logs.find((l) => l.id === box.dataset.log); if (!log) return;
  const items = itemsOf(log);
  const dirty = [...box.querySelectorAll('tr[data-k]')].map((tr) => [tr.dataset.k, H.state[tr.dataset.k]]).filter(([k, x]) => x && x.dirty && (!onlyK || k === onlyK));
  if (!dirty.length) return;
  const nameOf = (id) => (cache().find((s) => s.id === id) || {}).name || '';
  const noReason = dirty.filter(([, x]) => x.items.some((v, i) => v === 'p' && (!x.r[i] || (x.r[i] === '기타' && !String(x.rt[i] || '').trim()))));
  if (noReason.length) { alert(`부분완료 이유를 골라 주세요 (기타는 이유를 적어야 합니다).\n${noReason.map(([, x]) => nameOf(x.sid)).join(', ')}`); return; }
  const empty = dirty.filter(([, x]) => !x.items.some(Boolean));
  if (empty.length && !confirm(`${empty.map(([, x]) => nameOf(x.sid)).join(', ')} — 확인한 항목이 없습니다. 이 학생은 빼고 저장할까요?`)) return;
  const btn = onlyK ? box.querySelector(`[data-one="${window.CSS.escape(onlyK)}"]`) : box.querySelector('[data-save]'); if (btn) { btn.disabled = true; btn.textContent = '보내는 중…'; }
  const who = (window.currentAdmin && window.currentAdmin.name) || user.email || '관리부';
  let ok = 0, fail = 0;
  for (const [k, x] of dirty) {
    if (!x.items.some(Boolean)) continue;
    const its = items.map((t, i) => { const s = x.items[i] || ''; const r = s === 'p' ? (x.r[i] || '') : ''; return { t, s, r, rt: r === '기타' ? String(x.rt[i] || '').trim().slice(0, 40) : '' }; });
    const data = {
      logId: log.id, studentId: x.sid, studentName: nameOf(x.sid), teacherUid: box.dataset.t, teacherName: box.dataset.tn || log.teacherName || '',
      classGroup: box.dataset.cls, branch: box.dataset.br, hwDate: log.date, classDate: date, items: its,
      done: its.filter((i) => i.s === 'o').length, part: its.filter((i) => i.s === 'p').length, none: its.filter((i) => i.s === 'x').length, total: its.length,
      memo: String(x.memo || '').trim().slice(0, 80), checkedBy: `${who} (관리부)`, checkedByUid: user.uid, checkedRole: 'admin',
      updatedAt: serverTimestamp(), notifyAt: Date.now(),
    };
    try { await setDoc(doc(db, 'hwStatus', k), data); D.status[k] = { ...data, pushRes: '' }; x.dirty = false; ok++; }
    catch (e) { console.warn('[출결 숙제 확인 저장]', k, e.message); fail++; }
  }
  const slot = box.closest('.att-hw-slot');
  if (slot) fillSlot(slot, date);
  const nb = slot && slot.querySelector(`.att-hw[data-log="${log.id}"] .msg`);
  if (nb) { nb.textContent = fail ? `${ok}명 저장 · ${fail}명 실패 (권한 확인)` : `${ok}명 저장했습니다. 학부모님 앱으로 다음 날 오전 10시에 알림이 갑니다.`; nb.style.color = fail ? '#D64545' : '#2E9E5B'; }
  // 알림 결과(앱 알림 보냄 / 앱 미설치)를 몇 초 뒤 다시 읽어 표시
  setTimeout(async () => { if (H.date !== date) return; await ensureData(date, true); document.querySelectorAll('.att-hw-slot').forEach((s) => fillSlot(s, date)); }, 6000);
}

// ══ 숙제 연장 (2026.12.30) — 병결 등으로 그날 확인하지 못한 학생의 숙제 기한을 다음 수업일로 (출결 화면 · 반별 시간표 공용) ══
//   숙제 기록(dueExt)과 연결된 HCS 시험지 · 교재 앱 숙제의 그 학생 기한만 바꿈. 학생 · 학부모 앱에도 새 기한이 보임
export function nextClassFor(student, date) {
  const days = daysOf(student), off = window.swcOff || null;
  for (let i = 1; i <= 28; i++) { const d = addDays(date, i); if ((!days.length || days.includes(dowOf(d))) && !(off && off.isOff(d, student.branch))) return d; }
  return addDays(date, 1);
}
async function setExtend(log, sid, to, from, who) {
  const db = getFirestore(getApp(), (() => { try { return localStorage.getItem('fmDemo') === '1' ? 'demo' : '(default)'; } catch (e) { return '(default)'; } })());
  const val = to ? { d: to, from, by: who || '', at: new Date().toISOString() } : null;
  await updateDoc(doc(db, 'homeworkLogs', log.id), new FieldPath('dueExt', sid), val || deleteField());
  log.dueExt = { ...(log.dueExt || {}) }; if (val) log.dueExt[sid] = val; else delete log.dueExt[sid];
  // 연결된 앱 제출 시험지 (이 숙제에 묶인 것 + 숙제에 적힌 HCS 시험지)
  const tests = new Set((Array.isArray(log.sheets) ? log.sheets : []).map((x) => x.testId)); let bad = 0;
  let q = null; const col = collection(db, 'sheetTasks');
  try { q = await getDocs(query(col, where('studentId', '==', sid))); }
  catch (e) { try { q = await getDocs(query(col, where('studentId', '==', sid), where('teacherUid', '==', log.teacherUid || ''))); } catch (e2) { console.warn('[숙제 연장 · 시험지 목록]', e2.message); return tests.size; } }
  for (const d of q.docs) {
    const t = d.data(); if (t.submitted || !(t.logId === log.id || tests.has(t.testId))) continue;
    if (!to && !t.dueExt) continue;
    const orig = t.dueExt ? (t.dueOrig || '') : (t.dueDate || '');
    const p = to ? { dueDate: to, dueOrig: orig, dueExt: true } : { dueDate: orig, dueOrig: deleteField(), dueExt: deleteField() };
    try { await updateDoc(doc(db, 'sheetTasks', d.id), p); await updateDoc(doc(db, 'dailyTestResults', d.id), p); } catch (e) { bad++; console.warn('[숙제 연장 · 시험지]', d.id, e.message); }
  }
  return bad;
}
export function openHwExtend({ logs, student, date, who, onDone }) {
  document.getElementById('hwExtPop')?.remove();
  if (!logs.length) return;
  const had = logs.filter((l) => extOf(l, student.id)), away = had.find((l) => extOf(l, student.id) > date);
  const next = away ? extOf(away, student.id) : nextClassFor(student, date);
  const el = document.createElement('div'); el.id = 'hwExtPop';
  el.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(26,18,48,.45);display:flex;align-items:center;justify-content:center;font-size:13.5px;color:#1E1838;';
  const B = 'padding:9px 14px;border-radius:7px;font-size:13.5px;font-weight:700;font-family:inherit;cursor:pointer;';
  el.innerHTML = `<div role="dialog" aria-label="숙제 연장" style="background:#fff;border-radius:10px;padding:20px 22px;width:92%;max-width:440px;max-height:86vh;overflow:auto;box-shadow:0 10px 40px rgba(0,0,0,.25);">
    <div style="font-size:16px;font-weight:800;margin-bottom:4px;">${esc(student.name)} 숙제 연장</div>
    <div style="color:#6B6780;margin-bottom:12px;line-height:1.5;">이 학생만 미뤄지고, 고른 날의 숙제 확인에 다시 나옵니다.</div>
    ${logs.map((l, i) => `<label style="display:flex;gap:8px;align-items:flex-start;padding:7px 0;border-top:1px solid #EEEAF7;line-height:1.5;"><input type="checkbox" data-l="${i}" checked style="margin-top:4px;"><span><b>${mdw(l.date)} 낸 숙제</b><br>${itemsOf(l).map(esc).join('<br>')}</span></label>`).join('')}
    <label style="display:flex;gap:10px;align-items:center;margin-top:12px;font-weight:700;">새 기한 <input type="date" data-d value="${next}" min="${addDays(date, 1)}" style="font-size:14px;font-family:inherit;padding:6px 8px;border:1px solid #CFC8E4;border-radius:6px;"> <span data-w style="color:#9A6510;">${mdw(next)}</span></label>
    <div data-m role="status" style="margin-top:8px;color:#D64545;min-height:18px;"></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;"><button type="button" data-ok style="${B}border:0;background:#5B3FA6;color:#fff;flex:1;">연장하기</button>${had.length ? `<button type="button" data-un style="${B}border:1px solid #D64545;background:#fff;color:#D64545;">연장 취소</button>` : ''}<button type="button" data-x style="${B}border:1px solid #CFC8E4;background:#fff;color:#4A4560;">닫기</button></div></div>`;
  document.body.appendChild(el);
  const $ = (q) => el.querySelector(q), di = $('[data-d]');
  di.onchange = () => { $('[data-w]').textContent = di.value ? mdw(di.value) : ''; };
  $('[data-x]').onclick = () => el.remove();
  el.onclick = (e) => { if (e.target === el) el.remove(); };
  const run = async (to) => {
    const pick = [...el.querySelectorAll('[data-l]')].filter((c) => c.checked).map((c) => logs[+c.dataset.l]).filter((l) => to || extOf(l, student.id));
    if (!pick.length) { $('[data-m]').textContent = '숙제를 골라 주세요.'; return; }
    if (to !== '' && (!to || to <= date)) { $('[data-m]').textContent = `${mdw(date)} 뒤의 날짜를 골라 주세요.`; return; }
    el.querySelectorAll('button').forEach((b) => { b.disabled = true; }); $('[data-m]').style.color = '#6B6780'; $('[data-m]').textContent = '저장하는 중…';
    let bad = 0;
    try { for (const l of pick) bad += await setExtend(l, student.id, to, (l.dueExt && l.dueExt[student.id] && l.dueExt[student.id].from) || date, who); }
    catch (e) { console.warn('[숙제 연장]', e); el.querySelectorAll('button').forEach((b) => { b.disabled = false; }); $('[data-m]').style.color = '#D64545'; $('[data-m]').textContent = '저장하지 못했습니다: ' + e.message; if (onDone) onDone(); return; }
    el.remove(); if (onDone) onDone();
    if (bad) alert(`숙제는 바뀌었지만 앱 제출 시험지 ${bad}건의 기한은 바꾸지 못했습니다.`);
  };
  $('[data-ok]').onclick = () => run(di.value || null);
  if ($('[data-un]')) $('[data-un]').onclick = () => run('');
}

// ══ 학생별 숙제 기한 (2026.12.30) — 한 번에 낸 숙제도 학생마다 기한을 따로 (선생님 숙제 목록 · 관리부 숙제 입력 · HCS 출제 목록 공용) ══
//   rows: [{ sid, name, sub, date 숙제 낸 날, due 지금 기한, log 숙제 기록, logId, taskId }] — log 가 없으면 logId 로 읽음. 바꾼 학생만 저장
export async function openHwDue({ title, rows, who, onDone }) {
  document.getElementById('hwExtPop')?.remove();
  const db = getFirestore(getApp(), (() => { try { return localStorage.getItem('fmDemo') === '1' ? 'demo' : '(default)'; } catch (e) { return '(default)'; } })());
  const cacheL = new Map();
  for (const r of rows) {
    if (!r.log && r.logId) {
      if (!cacheL.has(r.logId)) { let v = null; try { const d = await getDoc(doc(db, 'homeworkLogs', r.logId)); if (d.exists()) v = { id: r.logId, ...d.data() }; } catch (e) { console.warn('[학생별 기한 · 숙제 기록]', r.logId, e.message); } cacheL.set(r.logId, v); }
      r.log = cacheL.get(r.logId);
    }
    r.due = extOf(r.log, r.sid) || r.due || (r.log && r.log.dueDate) || '';
  }
  const el = document.createElement('div'); el.id = 'hwExtPop';
  el.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(26,18,48,.45);display:flex;align-items:center;justify-content:center;font-size:13.5px;color:#1E1838;';
  const B = 'padding:9px 14px;border-radius:7px;font-size:13.5px;font-weight:700;font-family:inherit;cursor:pointer;';
  el.innerHTML = `<div role="dialog" aria-label="학생별 숙제 기한" style="background:#fff;border-radius:10px;padding:20px 22px;width:92%;max-width:480px;max-height:86vh;display:flex;flex-direction:column;box-shadow:0 10px 40px rgba(0,0,0,.25);">
    <div style="font-size:16px;font-weight:800;">학생별 숙제 기한</div>
    <div style="color:#6B6780;margin:4px 0 10px;line-height:1.5;">${esc(title || '')}<br>날짜를 바꾼 학생만 저장됩니다. 나머지 학생은 그대로예요.</div>
    <div style="overflow:auto;border-top:1px solid #EEEAF7;">${rows.map((r, i) => `<label data-r="${i}" style="display:flex;gap:10px;align-items:center;padding:7px 4px;border-bottom:1px solid #F3F0FA;"><span style="flex:1;min-width:0;"><b>${esc(r.name)}</b>${r.sub ? ` <small style="color:#8A8699;">${esc(r.sub)}</small>` : ''}</span><small data-w style="color:#8A8699;">${r.due ? mdw(r.due) : '기한 없음'}</small><input type="date" value="${esc(r.due)}" min="${r.date ? addDays(r.date, 1) : ''}" style="font-size:13.5px;font-family:inherit;padding:5px 7px;border:1px solid #CFC8E4;border-radius:6px;"></label>`).join('')}</div>
    <div data-m role="status" style="margin-top:8px;color:#D64545;min-height:18px;"></div>
    <div style="display:flex;gap:8px;margin-top:6px;"><button type="button" data-ok disabled style="${B}border:0;background:#5B3FA6;color:#fff;flex:1;">저장</button><button type="button" data-x style="${B}border:1px solid #CFC8E4;background:#fff;color:#4A4560;">닫기</button></div></div>`;
  document.body.appendChild(el);
  const msg = el.querySelector('[data-m]'), ok = el.querySelector('[data-ok]'), box = (i) => el.querySelector(`[data-r="${i}"]`), val = (i) => box(i).querySelector('input').value;
  const changed = () => rows.map((r, i) => i).filter((i) => val(i) !== rows[i].due);
  const paint = () => { const c = changed(); rows.forEach((r, i) => { const on = c.includes(i); box(i).style.background = on ? '#FFF9E8' : ''; const w = box(i).querySelector('[data-w]'); w.textContent = on && val(i) ? `${r.due ? mdw(r.due) : '없음'} → ${mdw(val(i))}` : r.due ? mdw(r.due) : '기한 없음'; w.style.color = on ? '#9A6510' : '#8A8699'; }); ok.disabled = !c.length; ok.style.opacity = c.length ? 1 : .5; ok.textContent = c.length ? `${c.length}명 저장` : '저장'; };
  el.addEventListener('input', paint); paint();
  el.querySelector('[data-x]').onclick = () => el.remove();
  el.onclick = (e) => { if (e.target === el) el.remove(); };
  ok.onclick = async () => {
    const c = changed(), wrong = c.find((i) => !val(i) || (rows[i].date && val(i) <= rows[i].date));
    if (wrong !== undefined) { msg.textContent = `${rows[wrong].name} 학생의 날짜를 숙제 낸 날보다 뒤로 골라 주세요.`; return; }
    el.querySelectorAll('button,input').forEach((b) => { b.disabled = true; }); msg.style.color = '#6B6780'; msg.textContent = '저장하는 중…';
    const fail = []; let bad = 0;
    for (const i of c) {
      const r = rows[i], to = val(i);
      try {
        if (r.log) { const old = r.log.dueExt && r.log.dueExt[r.sid]; bad += await setExtend(r.log, r.sid, old && to === r.log.dueDate ? '' : to, (old && old.from) || r.log.dueDate || r.due || r.date, who); }
        if (r.taskId) { const p = { dueDate: to }; await updateDoc(doc(db, 'sheetTasks', r.taskId), p); await updateDoc(doc(db, 'dailyTestResults', r.taskId), p); }
        r.due = to;
      } catch (e) { console.warn('[학생별 기한]', r.name, e.message); fail.push(r.name); }
    }
    if (onDone) { try { await onDone(); } catch (e) { console.warn(e); } }
    if (fail.length) { el.querySelectorAll('button,input').forEach((b) => { b.disabled = false; }); paint(); msg.style.color = '#D64545'; msg.textContent = `저장하지 못한 학생: ${fail.join(', ')}`; return; }
    el.remove(); if (bad) alert(`숙제 기한은 바뀌었지만 앱 제출 시험지 ${bad}건의 기한은 바꾸지 못했습니다.`);
  };
}

// attendance.js 의 renderAttendance 가 그린 뒤 부름
window.attHwFill = async function (date) {
  ensureCss();
  const slots = document.querySelectorAll('.att-hw-slot');
  if (!slots.length) return;
  try { await ensureData(date); } catch (e) { console.warn('[오늘 숙제] 불러오기 실패', e); return; }
  if (H.date !== date) return;
  document.querySelectorAll('.att-hw-slot').forEach((s) => fillSlot(s, date));
};
// 「숙제 새로고침」 버튼
window.attHwReload = async function (date) { await ensureData(date, true); window.attHwFill(date); };
// 로비 TV 숙제판 새 창
window.openHwBoard = function (branch) {
  const b = branch || '평촌관';
  const w = window.open(`/hw-board.html?branch=${encodeURIComponent(b)}`, 'swc_hw_board_' + b, 'popup=yes,width=1280,height=760');
  if (!w) alert('팝업이 막혀 있습니다. 브라우저 주소창 오른쪽의 팝업 허용을 눌러 주세요.');
};
