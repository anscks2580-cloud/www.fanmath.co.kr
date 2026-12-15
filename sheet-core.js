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
import { collection, doc, getDoc, getDocs, query, where, writeBatch, serverTimestamp, updateDoc }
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
  s = s.replace(/\\left|\\right|\\displaystyle|\\,|\\;|\\!|\\quad|\\qquad/g, '').replace(/\\ /g, ' ').replace(/\\([{}|])/g, '$1');
  s = s.replace(/\\[dt]?frac\s*(\d)\s*(\d)/g, '($1)/($2)');   // \dfrac38 처럼 중괄호 없이 쓴 분수
  s = s.replace(/\\(text|mathrm|mathbf|textbf)\{([^{}]*)\}/g, '$2');
  for (let i = 0; i < 6; i++) {
    s = s.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)').replace(/\\sqrt\{([^{}]*)\}/g, '√($1)')
      .replace(/\^\{([^{}]*)\}/g, '^($1)').replace(/_\{([^{}]*)\}/g, '_($1)');
  }
  const map = { times: '×', div: '÷', pm: '±', mp: '∓', pi: 'π', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', cdot: '×', circ: '°', square: '□', triangle: '△', angle: '∠', therefore: '', '%': '%',
    sin: 'sin', cos: 'cos', tan: 'tan', log: 'log', ln: 'ln', theta: 'θ', alpha: 'α', beta: 'β', gamma: 'γ', infty: '∞', ldots: '…', cdots: '…',
    in: '∈', notin: '∉', ni: '∋', varnothing: '∅', emptyset: '∅', mid: '|', lvert: '|', rvert: '|', vert: '|', subset: '⊂', subseteq: '⊆', supset: '⊃', cup: '∪', cap: '∩', to: '→', rightarrow: '→', Rightarrow: '⇒', iff: '⇔' };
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
function judgeBasic(correct, given) {   // 예전 채점(수·표기 비교). 판정 못 하면 null → judgeWhy가 이어서 봄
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
// ═══════════════════════════════════════════════════════════
// (2026.12.15) 채점 보강 · 답안 입력 틀
//  1) 식의 값 비교: 문자에 여러 수를 넣어 두 식의 값이 같은지 봄 → 인수 순서·항 순서만 다른 답은 정답
//  2) 꼴 비교: 값은 같아도 정답이 인수분해(곱)인데 학생이 전개해 쓰면 「꼴 다름」 → 선생님 확인
//  3) 이름표 답: a=1, b=-10 / 몫: …, 나머지: … / (가) … (나) … → 이름표마다 따로 채점
//  4) 여러 답(또는 · 쉼표): 순서 상관없이
//  5) 글 답: 정답과 비슷하면 「유사」, 아니면 「다름」 (둘 다 선생님 확인)
//  6) 입력 틀(forms): 정답 모양만 보고 학생 앱 입력 칸을 정함 — 값은 들어가지 않음
//     P|틀   인수분해 곱: 「#(#)(#)^2」 (#=빈칸)   E|a|b  a = □, b = □   C|몫|나머지  몫 □, 나머지 □   M|(가)|(나)  (가) □ (나) □
// ═══════════════════════════════════════════════════════════
const FN = { sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log10, ln: Math.log };
// 식 → 계산용 글자열. 닫는 괄호가 빠졌으면 채움, 괄호 짝이 틀리면 ''
function prepExpr(src) {
  const s = texToPlain(src).replace(/\s+/g, '').replace(/[−–—]/g, '-').replace(/[×*·∙]/g, '*').replace(/÷/g, '/').replace(/[[{]/g, '(').replace(/[\]}]/g, ')').replace(/루트/g, '√').replace(/파이/g, 'π');
  let d = 0; for (const c of s) { if (c === '(') d++; else if (c === ')') { d--; if (d < 0) return ''; } }
  return s + ')'.repeat(d);
}
const isMathy = (s) => !!s && /^[0-9.+\-*/()^√πa-zA-Zθ]+$/.test(s) && /[0-9πa-zA-Zθ]/.test(s);
const varsOf = (s) => [...new Set(s.replace(/sin|cos|tan|log|ln/g, '').match(/[a-zA-Zθ]/g) || [])];
function evalWith(s, env) {
  let i = 0; const peek = () => s[i];
  const startsAtom = (c) => !!c && (c === '(' || c === '√' || c === 'π' || /[0-9.a-zA-Zθ]/.test(c));
  const expr = () => { let v = term(); while (peek() === '+' || peek() === '-') { const op = s[i++]; const r = term(); v = op === '+' ? v + r : v - r; } return v; };
  const term = () => { let v = unary(); for (;;) { const c = peek();
    if (c === '*') { i++; v *= unary(); } else if (c === '/') { i++; v /= unary(); } else if (startsAtom(c)) v *= power(); else return v; } };
  const unary = () => { if (peek() === '-') { i++; return -unary(); } if (peek() === '+') { i++; return unary(); } return power(); };
  const power = () => { const b = atom(); if (peek() === '^') { i++; return Math.pow(b, unary()); } return b; };
  const atom = () => { const c = peek();
    if (c === '(') { i++; const v = expr(); if (peek() !== ')') throw 0; i++; return v; }
    if (c === '√') { i++; return Math.sqrt(atom()); }
    if (c === 'π') { i++; return Math.PI; }
    const f = /^(sin|cos|tan|log|ln)/.exec(s.slice(i)); if (f) { i += f[1].length; return FN[f[1]](power()); }
    if (c && /[a-zA-Zθ]/.test(c)) { i++; if (!(c in env)) throw 0; return env[c]; }
    const m = /^\d+(\.\d+)?|^\.\d+/.exec(s.slice(i)); if (!m) throw 0; i += m[0].length; return parseFloat(m[0]); };
  try { const v = expr(); return i === s.length ? v : NaN; } catch (e) { return NaN; }
}
// 두 식의 값이 같은가: true / false / null(계산할 수 없는 꼴)
export function sameValue(a, b) {
  const A = prepExpr(a), B = prepExpr(b);
  if (!isMathy(A) || !isMathy(B)) return null;
  const vs = [...new Set([...varsOf(A), ...varsOf(B)])];
  let ok = 0;
  for (let t = 0; t < 8 && ok < 4; t++) {
    const env = {}; vs.forEach((v, k) => { env[v] = 0.31 + ((t * 7 + k * 5) % 13) * 0.23 + t * 0.071 + k * 0.017; });
    const x = evalWith(A, env), y = evalWith(B, env);
    if (!isFinite(x) || !isFinite(y)) continue;
    if (Math.abs(x - y) > 1e-7 * Math.max(1, Math.abs(x), Math.abs(y))) return false;
    ok++;
  }
  return ok >= 2 ? true : null;
}
// 식의 꼴: { sum: 맨 바깥이 덧셈·뺄셈인가, nf: 문자가 든 인수 개수(거듭제곱은 개수만큼), paren: 괄호 묶음 수, toks: 틀 조각 }
function shapeOf(src) {
  const s = prepExpr(src); if (!s) return null;
  let d = 0, terms = 1;
  for (let i = 0; i < s.length; i++) { const c = s[i];
    if (c === '(') d++; else if (c === ')') d--;
    else if (d === 0 && (c === '+' || c === '-') && i > 0 && !'^*/('.includes(s[i - 1])) terms++;
    else if (d === 0 && c === '/') return { sum: false, frac: true, nf: 0, paren: 0, toks: [] }; }
  if (terms > 1) return { sum: true, nf: 0, paren: 0, toks: [] };
  const toks = []; let nf = 0, paren = 0, i = 0, bare = '';
  const flush = () => { if (!bare) return; const hasV = /[a-zA-Zθ]/.test(bare); if (hasV) nf++;
    toks.push(bare === '-' ? { lit: '-' } : bare.startsWith('-') ? [{ lit: '-' }, { blank: true, v: bare.slice(1) }] : { blank: true, v: bare }); bare = ''; };
  while (i < s.length) {
    if (s[i] === '(') { flush(); let dd = 0, j = i; for (; j < s.length; j++) { if (s[j] === '(') dd++; else if (s[j] === ')' && --dd === 0) break; }
      const inner = s.slice(i + 1, j); i = j + 1; let exp = '';
      const m = /^\^(\d+|\(\d+\))/.exec(s.slice(i)); if (m) { exp = m[1].replace(/[()]/g, ''); i += m[0].length; }
      paren++; const mult = exp ? +exp : 1; if (/[a-zA-Zθ]/.test(inner)) nf += mult;
      toks.push({ paren: true, v: inner, exp });
      if (s[i] === '*') i++;
    } else { if (s[i] !== '*') bare += s[i]; else flush(); i++; }
  }
  flush();
  return { sum: false, nf, paren, toks: toks.flat() };
}
function formMatch(correct, given) {
  const c = shapeOf(correct), g = shapeOf(given); if (!c || !g) return true;
  if (c.sum) return g.sum;                 // 정답이 전개식 → 학생도 전개식
  if (!c.paren) return true;              // 수·단항식
  return !g.sum && g.nf === c.nf;         // 정답이 곱 → 학생도 같은 개수의 인수로 나눈 곱
}
// ── 이름표 답 ──
const MARKS = '가나다라마바사아자차카타파하';
const MARK_RE = /\(([가나다라마바사아자차카타파하])\)|[㈎-㈛]|[㉠-㉭]/g;
function findLabels(s, type, want) {
  const out = [];
  if (type === 'E') { const re = /(^|[^a-zA-Z\\])([a-zA-Z])\s*=(?!=)/g; let m; while ((m = re.exec(s))) out.push({ l: m[2], at: m.index + m[1].length, end: re.lastIndex }); }
  else if (type === 'C') { const re = /(^|,)\s*([^,:=]{1,16}?)\s*:/g; let m; while ((m = re.exec(s))) out.push({ l: m[2].trim(), at: m.index + m[1].length, end: re.lastIndex }); }
  else { let m; const re = new RegExp(MARK_RE.source, 'g'); while ((m = re.exec(s))) out.push({ l: m[0], at: m.index, end: re.lastIndex }); }
  return want ? out.filter((x) => want.includes(x.l)) : out;
}
function cutLabels(s, hits) { return hits.map((h, k) => s.slice(h.end, k + 1 < hits.length ? hits[k + 1].at : s.length).trim().replace(/^[,，\s]+|[,，\s]+$/g, '')); }
// 정답 → { type, labels, values } (이름표 2개 이상, 맨 앞부터 이름표로 시작할 때만)
export function labelParts(src) {
  const s = texToPlain(src).replace(/\s+/g, ' ').trim(); if (!s || /^\(1\)/.test(s) || /또는/.test(s)) return null;
  for (const type of ['M', 'E', 'C']) {
    const hits = findLabels(s, type); if (hits.length < 2 || hits[0].at !== 0) continue;
    const labels = hits.map((h) => h.l); if (new Set(labels).size !== labels.length) continue;
    const values = cutLabels(s, hits); if (values.some((v) => !v)) continue;
    if (type === 'C' && labels.some((l) => /[=<>]/.test(l))) continue;
    if (type === 'E' && values.some((v) => /[가-힣=]/.test(v))) continue;
    return { type, labels, values };
  }
  return null;
}
// 학생 답에서 정해진 이름표의 값만 뽑음. 이름표를 안 쓰고 쉼표로 순서대로 적었으면 순서대로
function valuesFor(lp, given) {
  const s = texToPlain(given).replace(/\s+/g, ' ').trim();
  const hits = findLabels(s, lp.type, lp.labels);
  if (hits.length === lp.labels.length && new Set(hits.map((h) => h.l)).size === hits.length) {
    const v = cutLabels(s, hits); const m = {}; hits.forEach((h, k) => (m[h.l] = v[k])); return lp.labels.map((l) => m[l]);
  }
  const parts = topSplit(s, /,|，|\s+그리고\s+/); return parts.length === lp.labels.length ? parts : null;
}
// 맨 바깥 쉼표(괄호 밖)로 나눔
function topSplit(s, sep) {
  const out = []; let d = 0, cur = '';
  for (let i = 0; i < s.length; i++) { const c = s[i];
    if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--;
    if (d === 0) { const m = sep.exec(s.slice(i)); if (m && m.index === 0) { out.push(cur.trim()); cur = ''; i += m[0].length - 1; continue; } }
    cur += c; }
  out.push(cur.trim()); return out.filter(Boolean);
}
// ── 글 답 비슷한가 ──
function similarText(a, b) {
  const n = (t) => texToPlain(t).toLowerCase().replace(/[\s.,·:;'"`~!?()[\]{}]/g, '');
  const A = n(a), B = n(b); if (!A || !B) return false;
  if (A === B) return true;
  const [s, l] = A.length <= B.length ? [A, B] : [B, A];
  if (s.length >= 2 && l.includes(s)) return true;
  const bg = (t) => { const m = new Map(); for (let i = 0; i < t.length - 1; i++) { const k = t.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1); } return m; };
  const x = bg(A), y = bg(B); let inter = 0; x.forEach((v, k) => { inter += Math.min(v, y.get(k) || 0); });
  const tot = Math.max(1, A.length - 1 + B.length - 1);
  return (2 * inter) / tot >= 0.5;
}
const WHY_RANK = { diff: 3, form: 2, sim: 1, '': 0 };
const worse = (a, b) => ((WHY_RANK[a] || 0) >= (WHY_RANK[b] || 0) ? a : b);
// 채점 + 확인이 필요한 까닭: { ok: true|false|null, why: ''|'form'(꼴 다름)|'sim'(유사)|'diff'(다름) }
export function judgeWhy(correct, given) {
  if (!canon(given)) return { ok: false, why: '' };
  const base = judgeBasic(correct, given);
  if (base !== null) return { ok: base, why: '' };
  // 이름표 답
  const lp = labelParts(correct);
  if (lp) { const gv = valuesFor(lp, given);
    if (gv) { let ok = true, why = '';
      for (let k = 0; k < lp.values.length; k++) { const r = judgeWhy(lp.values[k], gv[k] || '');
        if (r.ok === false) return { ok: false, why: '' }; if (r.ok === null) { ok = null; why = worse(why, r.why); } }
      return { ok, why: ok ? '' : why }; } }
  // 「x = 식」 하나
  const one = (t) => { const m = /^\s*([a-zA-Z])\s*=(?!=)\s*(.+)$/.exec(texToPlain(t)); return m ? { l: m[1], v: m[2] } : null; };
  const c1 = one(correct), g1 = one(given);
  if (c1 && (!g1 || g1.l === c1.l)) { const r = judgeWhy(c1.v, g1 ? g1.v : given); if (r.ok !== null || r.why !== 'diff') return r; }
  // 여러 답 (또는 · 쉼표) — 순서 상관없이
  const lc = topSplit(texToPlain(correct), /,|，|또는|\s+or\s+/), lg = topSplit(texToPlain(given), /,|，|또는|\s+or\s+/);
  if (lc.length > 1 && lc.length === lg.length) {
    const used = new Set(); let allOk = true, why = '';
    for (const cp of lc) { let hit = -1, best = null;
      lg.forEach((gp, k) => { if (used.has(k) || hit >= 0) return; const r = judgeWhy(cp, gp); if (r.ok === true) hit = k; else if (r.ok === null && (!best || WHY_RANK[r.why] < WHY_RANK[best.why])) best = { k, why: r.why }; });
      if (hit >= 0) { used.add(hit); continue; }
      allOk = false; if (best) { used.add(best.k); why = worse(why, best.why); } else return { ok: false, why: '' };
    }
    if (allOk) return { ok: true, why: '' };
    return { ok: null, why: why || 'diff' };
  }
  // 식의 값
  const sv = sameValue(correct, given);
  if (sv === false) return { ok: false, why: '' };
  if (sv === true) return formMatch(correct, given) ? { ok: true, why: '' } : { ok: null, why: 'form' };
  // 글
  return { ok: null, why: similarText(correct, given) ? 'sim' : 'diff' };
}
export function judgeAnswer(correct, given) { return judgeWhy(correct, given).ok; }
export const WHY_LABEL = { form: '꼴 다름', sim: '유사', diff: '다름' };

// ── 입력 틀 ──
// 정답 한 칸(소문제 하나) → 틀 글자열 ('' = 보통 한 줄 입력)
export function formOf(answer) {
  const a = String(answer ?? '').trim(); if (!a || /풀이\s*참조/.test(a)) return '';
  const lp = labelParts(a);
  if (lp) return [lp.type, ...lp.labels].join('|');
  const p = texToPlain(a); if (/또는|,|=|<|>|≤|≥|[가-힣]/.test(p)) return '';
  if (/√|sin|cos|tan|log|ln|!/.test(prepExpr(a))) return '';
  const sh = shapeOf(a); if (!sh || sh.sum || sh.frac || !sh.paren) return '';
  const hasBare = sh.toks.some((t) => t.blank), hasExp = sh.toks.some((t) => t.paren && t.exp);
  if (sh.paren < 2 && !hasBare && !hasExp) return '';
  if (!sh.toks.some((t) => t.paren && /[a-zA-Zθ]/.test(t.v))) return '';
  return 'P|' + sh.toks.map((t) => (t.lit ? t.lit : t.blank ? '#' : `(#)${t.exp ? '^' + t.exp : ''}`)).join('');
}
// 문항 정답 → 소문제마다 틀을 ‖ 로 이은 글자열 (모두 보통 칸이면 '')
export function formsOf(answer) {
  const list = splitSubs(answer) || [answer];
  const f = list.map(formOf);
  return f.some(Boolean) ? f.join('‖') : '';
}
// 틀 풀기: { type, labels } 또는 { type:'P', toks:[{lit}|{blank:true,paren:bool,exp}] }
export function parseForm(form) {
  const f = String(form || ''); if (!f) return null;
  const [type, ...rest] = f.split('|');
  if (type === 'P') { const toks = []; const re = /\(#\)(?:\^(\d+))?|#|-/g; let m;
    while ((m = re.exec(rest.join('|')))) toks.push(m[0] === '-' ? { lit: '-' } : m[0] === '#' ? { blank: true, paren: false } : { blank: true, paren: true, exp: m[1] || '' });
    return { type, toks, n: toks.filter((t) => t.blank).length }; }
  if (['E', 'C', 'M'].includes(type)) return { type, labels: rest, n: rest.length };
  return null;
}
// 칸 값들 → 제출 글자열
export function joinForm(form, vals) {
  const F = parseForm(form); if (!F) return String(vals[0] ?? '');
  const v = vals.map((x) => String(x ?? '').trim()); if (v.every((x) => !x)) return '';
  if (F.type === 'E') return F.labels.map((l, k) => `${l}=${v[k]}`).join(', ');
  if (F.type === 'C') return F.labels.map((l, k) => `${l}: ${v[k]}`).join(', ');
  if (F.type === 'M') return F.labels.map((l, k) => `${l} ${v[k]}`).join(' ');
  let k = 0; return F.toks.map((t) => { if (t.lit) return t.lit; const x = v[k++] || ''; return t.paren ? `(${x})${t.exp ? '^' + t.exp : ''}` : x; }).join('');
}
// 제출 글자열 → 칸 값들 (저장해 둔 답을 다시 칸에 넣을 때)
export function splitForm(form, str) {
  const F = parseForm(form); const s = String(str ?? ''); if (!F) return [s];
  const empty = Array(F.n).fill(''); if (!s.trim()) return empty;
  if (F.type !== 'P') { const v = valuesFor({ type: F.type, labels: F.labels }, s); return v ? v.map((x) => x || '') : empty; }
  const out = []; let i = (F.toks[0] && F.toks[0].lit === '-' && s.trim().startsWith('-')) ? s.indexOf('-') + 1 : 0, bare = '';
  const pieces = [];
  while (i < s.length) { if (s[i] === '(') { if (bare) { pieces.push({ paren: false, v: bare }); bare = ''; }
      let d = 0, j = i; for (; j < s.length; j++) { if (s[j] === '(') d++; else if (s[j] === ')' && --d === 0) break; }
      pieces.push({ paren: true, v: s.slice(i + 1, j) }); i = j + 1; const m = /^\^\d+/.exec(s.slice(i)); if (m) i += m[0].length; }
    else { bare += s[i]; i++; } }
  if (bare) pieces.push({ paren: false, v: bare });
  F.toks.filter((t) => t.blank).forEach((t) => { const k = pieces.findIndex((p) => p.paren === t.paren); out.push(k >= 0 ? pieces.splice(k, 1)[0].v.replace(/^-$/, '') : ''); });
  return out;
}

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
//              why {'문항' 또는 '문항.소문제': 'form'(꼴 다름) | 'sim'(유사) | 'diff'(다름)} — 확인 필요의 까닭
export function gradeAnswers(test, given) {
  const ans = test.answers || [], kinds = kindsOf(test), wrong = [], review = [], subWrong = {}, subReview = {}, why = {};
  ans.forEach((a, i) => {
    const g = String((given || [])[i] ?? '').trim(), n = i + 1;
    if (kinds[i] !== 'o') {
      const A = splitSubs(a);
      let G = A ? splitSubs(g) : null;
      // 소문제를 나누지 않고 한 줄에 쉼표로 이어 쓴 예전 답 → 개수가 맞으면 차례대로 나눔
      if (A && !G && g) { const p = topSplit(g, /,|，|;|\s{2,}/); if (p.length === A.length) G = p; }
      if (A && G) {
        const sw = [], sr = [];
        A.forEach((aj, j) => { const gj = String(G[j] ?? '').trim(); if (!gj) { sw.push(j + 1); return; }
          const r = judgeWhy(aj, gj); if (r.ok === false) sw.push(j + 1); else if (r.ok === null) { sw.push(j + 1); sr.push(j + 1); why[`${n}.${j + 1}`] = r.why || 'diff'; } });
        subWrong[n] = sw; subReview[n] = sr;   // 빈 칸도 적어 둬야 다시 채점할 때 예전 값을 덮어씀
        if (sw.length) wrong.push(n);
        if (sr.length && sw.every((x) => sr.includes(x))) review.push(n);   // 확실히 틀린 소문제가 있으면 확인 없이 오답
        return;
      }
      if (A) { subWrong[n] = []; subReview[n] = []; }
    }
    if (!g) { wrong.push(n); return; }
    if (kinds[i] === 'o') { if (choiceSet(a) !== choiceSet(g)) wrong.push(n); return; }
    const j = judgeWhy(a, g);
    if (j.ok === false) wrong.push(n);                       // 값이 다름 → 확실한 오답
    else if (j.ok === null) { wrong.push(n); review.push(n); why[n] = j.why || 'diff'; }   // 자동 판정 못 함 → 선생님 확인
  });
  return { wrong, review, subWrong, subReview, why };
}

// ── 제출된 답안 자동 채점 ──
// who: { teacherUid } 선생님(본인 출제분) / { admin:true } 관리자·원장(전체)
// 돌려주는 값: 이번에 새로 채점한 건수
export const GRADE_VER = 2;
export async function syncSubmitted(db, who) {
  let snap;
  try {
    snap = await getDocs(who.admin ? query(collection(db, 'sheetTasks'), where('submitted', '==', true))
      : query(collection(db, 'sheetTasks'), where('teacherUid', '==', who.teacherUid)));
  } catch (e) { console.warn('[시험지 연동] 목록', e.message); return 0; }
  // (2026.12.15) 채점 방식이 바뀌면(GRADE_VER) 이미 채점한 것도 다시 — 선생님이 손으로 고쳐 저장한 것(manual)은 그대로
  const todo = []; snap.forEach((d) => { const x = d.data(); if (x.submitted && (!x.synced || (x.gv || 0) < GRADE_VER)) todo.push({ id: d.id, ...x }); });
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
      const again = t.synced;   // 예전 방식으로 채점했던 것
      if (again && (old.manual || !old.autoGraded || !(old.needReview || []).length)) { await updateDoc(doc(db, 'sheetTasks', t.id), { gv: GRADE_VER }); continue; }
      if (!(old.graded && !old.autoGraded) && !old.manual) {   // 선생님이 이미 손으로 채점한 건 그대로 둠
        const g = gradeAnswers(test, t.answers || []);
        const score = total - g.wrong.length;
        Object.assign(patch, { wrong: g.wrong, needReview: g.review, subWrong: g.subWrong, subReview: g.subReview, reviewWhy: g.why, autoGraded: true, graded: true, absent: false, total, score, percentage: total ? Math.round(score / total * 100) : null });
      }
      const b = writeBatch(db);
      b.set(doc(db, 'dailyTestResults', t.id), patch, { merge: true });
      b.update(doc(db, 'sheetTasks', t.id), { synced: true, gv: GRADE_VER });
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
