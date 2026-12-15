/* ═══════════════════════════════════════════════════════════
   HCS 시험지 ↔ 학원 시스템 연동 공용 모듈 (2026.11)
   ───────────────────────────────────────────────────────────
   · sheetTasks/{시험id}_{학생uid}
       HCS에서 「출제하기」를 하면 학생마다 1건 생김. 정답은 들어 있지 않음(학생·학부모가 읽는 문서).
       { testId, worksheetId, studentId, studentName, studentGrade, teacherUid, teacherName, branch, classGroup,
         date(출제일), title, range, count, kinds['o'|'s'](객관식/주관식), retakeOf(오답 시험지면 원래 결과 id),
         logId·dueDate(선생님이 숙제 입력에서 연결·지정), answers[](학생 답), submitted, submittedAt, synced }
   · dailyTestResults/{시험id}_{학생uid}  (선생님·관리자만 읽음 — 채점 결과)
       기존 필드(wrong, score, percentage, graded …)에 더해
       submitted, submittedAt, studentAnswers[], autoGraded, needReview[](주관식 확인 필요 번호),
       wrongSheetId·wrongSheetAt(오답 시험지 생성), wrongSheetTestId·wrongSheetSentAt(오답 시험지 출제), logId, dueDate
   · 채점은 정답을 읽을 수 있는 화면(선생님 페이지·HCS·관리자·원장)이 열릴 때 syncSubmitted()가 자동으로 함
   ═══════════════════════════════════════════════════════════ */
import { collection, doc, getDoc, getDocs, query, where, writeBatch, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

export const CIRC = '①②③④⑤';
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const p2 = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const parseYmd = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
export const mdw = (s) => { if (!s) return ''; const d = parseYmd(s); return `${d.getMonth() + 1}/${d.getDate()}(${DOW[d.getDay()]})`; };

// 등원 요일(students.days: ['월','수','금'] 또는 '월수금') → 요일 글자 배열
export function daysOf(stu) {
  const d = stu && stu.days;
  const arr = Array.isArray(d) ? d : String(d || '').split(/[\s,·/]+/);
  const out = [];
  arr.forEach((x) => String(x).trim().split('').forEach((ch) => { if (DOW.includes(ch) && !out.includes(ch)) out.push(ch); }));
  return out;
}
// from(YYYY-MM-DD) 다음 날부터 가장 가까운 수업일. 요일 정보가 없으면 이틀 뒤
export function nextClassDate(days, from) {
  const base = parseYmd(from || ymd(new Date()));
  if (days && days.length) for (let i = 1; i <= 8; i++) { const d = new Date(base); d.setDate(d.getDate() + i); if (days.includes(DOW[d.getDay()])) return ymd(d); }
  const d = new Date(base); d.setDate(d.getDate() + 2); return ymd(d);
}
// 기한 표시: { text:'11/16(월)까지', late:true|false, dday:'D-2' }
export function dueInfo(due, done) {
  if (!due) return null;
  const today = ymd(new Date());
  const diff = Math.round((parseYmd(due) - parseYmd(today)) / 86400000);
  return { text: `${mdw(due)}까지`, late: !done && diff < 0, dday: diff === 0 ? '오늘까지' : diff > 0 ? `D-${diff}` : `${-diff}일 지남` };
}

// ── 답 비교 ──
export const isChoiceAnswer = (a) => /^\s*[①②③④⑤](\s*,\s*[①②③④⑤])*\s*$/.test(String(a || ''));
// 시험지의 문항별 종류: 'o' 객관식(①~⑤) / 's' 주관식
export function kindsOf(test) {
  const ans = test.answers || [];
  if (Array.isArray(test.kinds) && test.kinds.length === ans.length) return test.kinds;
  return ans.map((a) => (isChoiceAnswer(a) ? 'o' : 's'));
}
function texToPlain(s) {
  s = String(s ?? '').replace(/\$/g, '');
  s = s.replace(/\\left|\\right|\\displaystyle|\\,|\\;|\\!|\\quad|\\qquad/g, '');
  s = s.replace(/\\(text|mathrm|mathbf|textbf)\{([^{}]*)\}/g, '$2');
  for (let i = 0; i < 6; i++) {
    s = s.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)').replace(/\\sqrt\{([^{}]*)\}/g, '√($1)')
      .replace(/\^\{([^{}]*)\}/g, '^($1)').replace(/_\{([^{}]*)\}/g, '_($1)');
  }
  const map = { times: '×', div: '÷', pm: '±', mp: '∓', pi: 'π', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', cdot: '×', circ: '°', square: '□', triangle: '△', angle: '∠', therefore: '', '%': '%',
    sin: 'sin', cos: 'cos', tan: 'tan', log: 'log', ln: 'ln', theta: 'θ', alpha: 'α', beta: 'β', gamma: 'γ', infty: '∞', ldots: '…', cdots: '…' };
  s = s.replace(/\\([a-zA-Z]+|%)/g, (m, k) => (k in map ? map[k] : ''));
  return s.replace(/[{}]/g, '');
}
export function canon(s) {
  return texToPlain(s).toLowerCase().replace(/\s+/g, '').replace(/[()[\]]/g, '').replace(/[−–—]/g, '-').replace(/\*/g, '×')
    .replace(/<=|≦/g, '≤').replace(/>=|≧/g, '≥').replace(/!=/g, '≠').replace(/루트/g, '√').replace(/파이/g, 'π')
    .replace(/(^|[,=])\+/g, '$1').replace(/[.。]$/, '');
}
const parts = (c) => c.split(',').filter(Boolean).sort().join(',');
// ── 수로 계산해서 비교 (분수·루트·π·거듭제곱) — 표기가 달라도 값이 같으면 정답: 1/2 = 0.5, √12 = 2√3, (√3)/2 = √3/2
// 숫자와 + - × ÷ / ^ √ π 괄호로만 된 식일 때만 값을 돌려주고, 문자·한글이 섞이면 NaN
export function numVal(src) {
  let s = texToPlain(src).replace(/\s+/g, '').replace(/[−–—]/g, '-').replace(/×|\*/g, '*').replace(/÷/g, '/').replace(/[[{]/g, '(').replace(/[\]}]/g, ')').replace(/루트/g, '√').replace(/파이/g, 'π');
  if (!s || !/^[0-9.+\-*/()^√π]+$/.test(s) || !/[0-9π]/.test(s)) return NaN;
  let i = 0;
  const peek = () => s[i];
  const expr = () => { let v = term(); while (peek() === '+' || peek() === '-') { const op = s[i++]; const r = term(); v = op === '+' ? v + r : v - r; } return v; };
  const term = () => { let v = unary();
    for (;;) { const c = peek();
      if (c === '*') { i++; v *= unary(); } else if (c === '/') { i++; v /= unary(); }
      else if (c === '√' || c === 'π' || c === '(' || (c >= '0' && c <= '9')) v *= power();   // 2√3, 2π, 3(…) 처럼 곱셈 기호를 생략한 꼴
      else return v; } };
  const unary = () => { if (peek() === '-') { i++; return -unary(); } if (peek() === '+') { i++; return unary(); } return power(); };
  const power = () => { const b = atom(); if (peek() === '^') { i++; return Math.pow(b, unary()); } return b; };
  const atom = () => { const c = peek();
    if (c === '(') { i++; const v = expr(); if (peek() !== ')') throw new Error('paren'); i++; return v; }
    if (c === '√') { i++; return Math.sqrt(atom()); }
    if (c === 'π') { i++; return Math.PI; }
    const m = /^\d+(\.\d+)?|^\.\d+/.exec(s.slice(i)); if (!m) throw new Error('num'); i += m[0].length; return parseFloat(m[0]); };
  try { const v = expr(); return i === s.length && isFinite(v) ? v : NaN; } catch (e) { return NaN; }
}
// 답을 「이름표=값」 조각으로 나눔: 'x=3, y=-1' → [['x', 3], ['y', -1]] (값이 수가 아니면 정리한 글자 그대로)
function answerParts(src) {
  return texToPlain(src).replace(/\s+/g, '').split(',').filter(Boolean).map((p) => {
    const m = /^([a-zA-Z])=(.+)$/.exec(p); const label = m ? m[1].toLowerCase() : ''; const body = m ? m[2] : p;
    const v = numVal(body); return { label, num: !isNaN(v), key: isNaN(v) ? canon(body) : String(Math.round(v * 1e9) / 1e9) };
  });
}
// 돌려주는 값: true 정답 / false 오답(확실) / null 판정 못 함(글·식이라 선생님 확인 필요)
export function judgeAnswer(correct, given) {
  const b = canon(given); if (!b) return false;
  const a = canon(correct);
  if (a === b || parts(a) === parts(b)) return true;
  const A = answerParts(correct), B = answerParts(given);
  if (A.length && A.every((x) => x.num)) {             // 정답이 수(들)인 문제 → 값으로 비교, 다르면 확실한 오답
    if (!B.every((x) => x.num)) {                      // 학생이 「276명」처럼 단위를 붙였으면 떼고 다시
      const B2 = texToPlain(given).replace(/\s+/g, '').split(',').filter(Boolean).map((p) => p.replace(/^[a-zA-Z]=/, '').replace(/[가-힣%°]+$/, ''));
      if (B2.length === A.length && B2.every((p) => !isNaN(numVal(p)))) return same(A.map((x) => x.key), B2.map((p) => String(Math.round(numVal(p) * 1e9) / 1e9)));
      return null;
    }
    if (A.length !== B.length) return false;
    const labeled = A.every((x) => x.label) && B.every((x) => x.label);
    const eq = labeled ? same(A.map((x) => x.label + x.key), B.map((x) => x.label + x.key)) : same(A.map((x) => x.key), B.map((x) => x.key));
    if (!eq) return false;
    // 값이 같으면 약분 안 한 분수(6/8)·정리 안 한 루트(√12)도 정답 (2026.11.14 결정)
    // 소인수분해처럼 곱·거듭제곱 꼴 자체를 묻는 답(2^3×3인데 24)만 선생님 확인
    if (/[×^]/.test(texToPlain(correct))) return null;
    return true;
  }
  // 단위·말만 다른 경우(「276명」 ↔ 「276」)
  const strip = (t) => t.replace(/[가-힣]/g, '').replace(/^[a-z]=/, '');
  const a2 = strip(a), b2 = strip(b);
  if (a2 && b2 && /\d/.test(a2) && (a2 === b2 || parts(a2) === parts(b2))) return true;
  // (2026.12.12) 단위를 뗀 정답·학생 답이 둘 다 수이기만 하면 값으로 비교해 확정 — 「49개」 ↔ 「999」는 선생님 확인 없이 오답
  const nums = (t) => t.split(',').filter(Boolean).map((x) => numVal(x));
  if (/^[-\d.,/]+$/.test(a2) && /^[-\d.,/]+$/.test(b2)) { const A2 = nums(a2), B2 = nums(b2); if (A2.every((v) => !isNaN(v)) && B2.every((v) => !isNaN(v))) return same(A2.map((v) => String(Math.round(v * 1e9) / 1e9)), B2.map((v) => String(Math.round(v * 1e9) / 1e9))); }
  return null;
}
const same = (x, y) => x.length === y.length && [...x].sort().join('|') === [...y].sort().join('|');
export const sameAnswer = (correct, given) => judgeAnswer(correct, given) === true;
const choiceSet = (t) => { const s = new Set(); String(t || '').split('').forEach((ch) => { const i = CIRC.indexOf(ch); if (i >= 0) s.add(i + 1); else if (/[1-5]/.test(ch)) s.add(+ch); }); return [...s].sort().join(''); };
// ── 소문제 (2026.12.15) — 정답이 「(1) … (2) …」 꼴이면 소문제별로 답을 받고 따로 채점 ──
// 소문제 번호는 맨 앞 (1)부터 차례대로, 수식($…$) 밖에 있는 것만 나눔 (f(1) 같은 식은 안 건드림)
export function splitSubs(src) {
  const s = String(src ?? '').trim();
  if (!s.startsWith('(1)')) return null;
  const marks = []; let inMath = false, next = 1;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '$') { inMath = !inMath; continue; }
    if (inMath || c !== '(') continue;
    const lab = '(' + next + ')';
    if (s.startsWith(lab, i) && (i === 0 || /\s/.test(s[i - 1]))) { marks.push([i, lab.length]); next++; i += lab.length - 1; }
  }
  if (marks.length < 2) return null;
  return marks.map(([p, l], k) => s.slice(p + l, k + 1 < marks.length ? marks[k + 1][0] : s.length).trim());
}
export const subCount = (a) => (splitSubs(a) || []).length;
// 소문제 답들을 한 칸에 저장하는 꼴: ['3','5'] → '(1) 3 (2) 5'
export const joinSubs = (arr) => arr.map((v, j) => `(${j + 1}) ${String(v ?? '').trim()}`).join(' ');
// 학생 답(given[]) 채점 → wrong: 틀림(확인 필요 포함), review: 주관식이라 선생님이 한 번 봐야 하는 번호
// (2026.12.15) 소문제: subWrong {문항번호:[틀린 소문제]}, subReview {문항번호:[확인 필요 소문제]}
export function gradeAnswers(test, given) {
  const ans = test.answers || [], kinds = kindsOf(test), wrong = [], review = [], subWrong = {}, subReview = {};
  ans.forEach((a, i) => {
    const g = String((given || [])[i] ?? '').trim(), n = i + 1;
    if (kinds[i] !== 'o') {
      const A = splitSubs(a), G = A ? splitSubs(g) : null;
      if (A && G) {
        const sw = [], sr = [];
        A.forEach((aj, j) => { const gj = String(G[j] ?? '').trim(); if (!gj) { sw.push(j + 1); return; }
          const r = judgeAnswer(aj, gj); if (r === false) sw.push(j + 1); else if (r === null) { sw.push(j + 1); sr.push(j + 1); } });
        if (sw.length) { wrong.push(n); subWrong[n] = sw; }
        if (sr.length) { subReview[n] = sr; if (sw.every((x) => sr.includes(x))) review.push(n); }   // 확실히 틀린 소문제가 있으면 확인 없이 오답
        return;
      }
    }
    if (!g) { wrong.push(n); return; }
    if (kinds[i] === 'o') { if (choiceSet(a) !== choiceSet(g)) wrong.push(n); return; }
    const j = judgeAnswer(a, g);
    if (j === false) wrong.push(n);                       // 수로 비교해 값이 다름 → 확실한 오답
    else if (j === null) { wrong.push(n); review.push(n); }   // 글·식 답이라 자동 판정 못 함 → 선생님 확인
  });
  return { wrong, review, subWrong, subReview };
}

// ── 제출된 답안 자동 채점 ──
// who: { teacherUid } 선생님(본인 출제분) / { admin:true } 관리자·원장(전체)
// 돌려주는 값: 이번에 새로 채점한 건수
export async function syncSubmitted(db, who) {
  let snap;
  try {
    snap = await getDocs(who.admin ? query(collection(db, 'sheetTasks'), where('submitted', '==', true))
      : query(collection(db, 'sheetTasks'), where('teacherUid', '==', who.teacherUid)));
  } catch (e) { console.warn('[시험지 연동] 목록', e.message); return 0; }
  const todo = []; snap.forEach((d) => { const x = d.data(); if (x.submitted && !x.synced) todo.push({ id: d.id, ...x }); });
  if (!todo.length) return 0;
  const tests = {}; let n = 0;
  for (const t of todo) {
    try {
      if (!(t.testId in tests)) { const s = await getDoc(doc(db, 'dailyTests', t.testId)); tests[t.testId] = s.exists() ? s.data() : null; }
      const test = tests[t.testId]; if (!test) continue;
      const rs = await getDoc(doc(db, 'dailyTestResults', t.id));
      const old = rs.exists() ? rs.data() : {};
      const total = (test.answers || []).length || t.count || 0;
      const patch = { submitted: true, submittedAt: t.submittedAt || null, studentAnswers: t.answers || [], updatedAt: serverTimestamp() };
      if (!(old.graded && !old.autoGraded)) {   // 선생님이 이미 손으로 채점한 건 그대로 둠
        const g = gradeAnswers(test, t.answers || []);
        const score = total - g.wrong.length;
        Object.assign(patch, { wrong: g.wrong, needReview: g.review, subWrong: g.subWrong, subReview: g.subReview, autoGraded: true, graded: true, absent: false, total, score, percentage: total ? Math.round(score / total * 100) : null });
      }
      const b = writeBatch(db);
      b.set(doc(db, 'dailyTestResults', t.id), patch, { merge: true });
      b.update(doc(db, 'sheetTasks', t.id), { synced: true });
      await b.commit(); n++;
    } catch (e) { console.warn('[시험지 연동] 채점', t.id, e.message); }
  }
  return n;
}

// ── 화면 표시용 상태 ──
// 제출: { key:'done'|'late'|'wait', label }
export function submitState(task) {
  if (task.submitted) return { key: 'done', label: '제출 완료' };
  const di = dueInfo(task.dueDate, false);
  return di && di.late ? { key: 'late', label: '미제출 · 기한 지남' } : { key: 'wait', label: '미제출' };
}
// 오답 시험지: none(대상 아님) / review(채점 확인 필요) / todo(아직 안 만듦) / made(만들어짐) / sent(학생에게 출제함)
export function wrongSheetState(res) {
  if (!res || !res.graded || res.absent) return { key: 'none', label: '–' };
  if (!(res.wrong || []).length) return { key: 'perfect', label: '오답 없음' };
  if (res.wrongSheetTestId) return { key: 'sent', label: '오답 시험지 출제함' };
  if ((res.needReview || []).length) return { key: 'review', label: '채점 확인 필요' };
  if (res.wrongSheetId) return { key: 'made', label: '오답 시험지 생성됨' };
  return { key: 'todo', label: '오답 시험지 미생성' };
}
export const HCS_URL = 'https://www.fanmath.co.kr/hcs/';

// ── 학생 앱 답안 제출 대상 (2026.12.15) ──
//   · 앱에서 HCS 숙제 답을 제출하는 학생: 고1·고2만 (다른 학년은 앱에 시험지 답안 입력이 안 보임)
//   · 앱을 열면 「숙제 답안 제출」 팝업이 뜨는 반: 시범 운영 반만 (확대할 때 여기에 반 이름만 더하면 됨)
export const SUBMIT_GRADES = ['고1', '고2'];
export const SUBMIT_POPUP_CLASSES = ['고1 3-B'];
const normCls = (c) => String(c || '').replace(/[\s\-()]/g, '');
export function canSubmitSheets(stu) {
  if (!stu) return false;
  const g = String(stu.grade || stu.studentGrade || '').trim();
  if (g) return SUBMIT_GRADES.some((x) => g.startsWith(x));
  const c = String(stu.classGroup || '').trim();
  return SUBMIT_GRADES.some((x) => c.startsWith(x));
}
export function inSubmitPopupClass(stu) {
  if (!canSubmitSheets(stu)) return false;
  const c = normCls(stu.classGroup);
  return !!c && SUBMIT_POPUP_CLASSES.some((x) => normCls(x) === c);
}
