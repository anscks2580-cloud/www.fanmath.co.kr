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
  s = String(s ?? '').replace(/\$\s+\/\s+\$/g, '$ ／ $').replace(/\$/g, '');   // (2026.12.17) 「$답1$ / $답2$」의 / 는 나눗셈이 아님
  s = s.replace(/\\left|\\right|\\displaystyle|\\,|\\;|\\!|\\quad|\\qquad/g, '').replace(/\\ /g, ' ').replace(/\\([{}|])/g, '$1');
  // (2026.12.26) 거듭제곱근 ⁿ√ → √[n](안). 예전에는 [3]2 로 남아 ∛2 를 3×2 로 계산했음. \sqrt5 처럼 중괄호 없이 쓴 것도 √ 로
  s = s.replace(/\\sqrt\s*\[\s*([^\][]*?)\s*\]\s*/g, '\\sqrt[$1]').replace(/\\sqrt(\[[^\][]*\])?\s*([0-9a-zA-Z])/g, '\\sqrt$1{$2}').replace(/\\sqrt\s+\{/g, '\\sqrt{');
  s = s.replace(/(^|[^0-9a-zA-Z.^_{])(\d+)\s*\\[dt]?frac\{(\d+)\}\{(\d+)\}/g, '$1($2+($3)/($4))');   // 대분수 1⅒ (2026.12.17)
  s = s.replace(/\\[dt]?frac\s*(\d)\s*(\d)/g, '($1)/($2)');   // \dfrac38 처럼 중괄호 없이 쓴 분수
  s = s.replace(/\\(text|mathrm|mathbf|textbf)\{([^{}]*)\}/g, '$2');
  s = s.replace(/\\not\s*\\?(subset|in|supset)\b/g, (m, k) => ({ subset: '⊄', in: '∉', supset: '⊅' }[k])).replace(/\\dot\s*\{?(\d)\}?/g, '$1\u0307');   // (2027.01) 부정 기호 · 순환소수 점이 지워져 반대 뜻이 정답이 되던 것
  for (let i = 0; i < 6; i++) {
    s = s.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)').replace(/\\sqrt(\[[^\][]*\])?\{([^{}]*)\}/g, (m, n, a) => `√${n && !/^\[2?\]$/.test(n) ? n : ''}(${a})`)
      .replace(/\^\{([^{}]*)\}/g, '^($1)').replace(/_\{([^{}]*)\}/g, '_($1)');
  }
  const map = { times: '×', div: '÷', pm: '±', mp: '∓', pi: 'π', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', cdot: '×', circ: '°', square: '□', triangle: '△', angle: '∠', therefore: '', '%': '%',
    sin: 'sin', cos: 'cos', tan: 'tan', log: 'log', ln: 'ln', theta: 'θ', alpha: 'α', beta: 'β', gamma: 'γ', infty: '∞', ldots: '…', cdots: '…',
    in: '∈', notin: '∉', ni: '∋', varnothing: '∅', emptyset: '∅', mid: '|', lvert: '|', rvert: '|', vert: '|', subset: '⊂', subseteq: '⊆', supset: '⊃', cup: '∪', cap: '∩', to: '→', rightarrow: '→', Rightarrow: '⇒', iff: '⇔', bigcirc: '○', sim: '~', nsubset: '⊄' };
  s = s.replace(/\\([a-zA-Z]+|%)/g, (m, k) => (k in map ? map[k] : ''));
  return korMath(s.replace(/[{}]/g, ''));
}
// (2026.12.17) 학생이 말로 쓴 수식: x제곱 → x^2, 세제곱 → ^3, 2분에 9 · 2분의 9 → (9)/(2), 루트 → √, 파이 → π (제곱근은 그대로)
const KG = '(\\d+(?:\\.\\d+)?|[a-zA-Z]|√\\(?[0-9a-zA-Z]+\\)?|\\([^()]*\\))';
function korMath(s) {
  s = s.replace(/∛/g, '√[3]').replace(/∜/g, '√[4]');
  if (!/제곱|분[에의]|루트|파이/.test(s)) return s;
  s = s.replace(/(세|네|다섯|여섯|\d+)\s*제곱근\s*(?=[0-9a-zA-Z(√])/g, (m, n) => `√[${{ 세: 3, 네: 4, 다섯: 5, 여섯: 6 }[n] || n}]`);   // 세제곱근 2 → √[3]2 (2026.12.26)
  return s.replace(/루트/g, '√').replace(/파이/g, 'π')
    .replace(new RegExp(KG + '\\s*분\\s*[에의]\\s*' + KG, 'g'), '($2)/($1)')
    .replace(/\s*네\s*제곱(?!근)/g, '^4').replace(/\s*세\s*제곱(?!근)/g, '^3').replace(/\s*제곱(?!근)/g, '^2');
}
export function canon(s) {
  return texToPlain(s).replace(/√\[([^\][]*)\]/g, 'ⁿ$1√').replace(/／/g, '/').toLowerCase().replace(/\s+/g, '').replace(/[()[\]]/g, '').replace(/[−–—]/g, '-').replace(/[∼～〜˜]/g, '~').replace(/->/g, '→').replace(/\*/g, '×')
    .replace(/<=|≦/g, '≤').replace(/>=|≧/g, '≥').replace(/!=/g, '≠').replace(/루트/g, '√').replace(/파이/g, 'π')
    .replace(/(^|[,=])\+/g, '$1').replace(/[.。]$/, '');
}
const parts = (c) => c.split(',').filter(Boolean).sort().join(',');
// ── 수로 계산해서 비교 (분수·루트·π·거듭제곱) — 표기가 달라도 값이 같으면 정답: 1/2 = 0.5, √12 = 2√3, (√3)/2 = √3/2
// 거듭제곱근 √[n](a) 는 계산할 때만 ʳ(n)(a) 로 바꿈 (대괄호가 보통 괄호로 바뀌기 전에)
const rootMark = (s) => s.replace(/√\[([^\][]*)\]/g, 'ʳ($1)');
const nthRoot = (a, n) => (a < 0 && Number.isInteger(n) && Math.abs(n % 2) === 1 ? -Math.pow(-a, 1 / n) : Math.pow(a, 1 / n));
// 숫자와 + - × ÷ / ^ √ π 괄호로만 된 식일 때만 값을 돌려주고, 문자·한글이 섞이면 NaN
export function numVal(src) {
  let s = rootMark(texToPlain(src)).replace(/\s+/g, '').replace(/[−–—]/g, '-').replace(/×|\*/g, '*').replace(/÷/g, '/').replace(/[[{]/g, '(').replace(/[\]}]/g, ')').replace(/루트/g, '√').replace(/파이/g, 'π');
  if (!s || !/^[0-9.+\-*/()^√ʳπ]+$/.test(s) || !/[0-9π]/.test(s)) return NaN;
  let i = 0;
  const peek = () => s[i];
  const expr = () => { let v = term(); while (peek() === '+' || peek() === '-') { const op = s[i++]; const r = term(); v = op === '+' ? v + r : v - r; } return v; };
  const term = () => { let v = unary();
    for (;;) { const c = peek();
      if (c === '*') { i++; v *= unary(); } else if (c === '/') { i++; v /= unary(); }
      else if (c === '√' || c === 'ʳ' || c === 'π' || c === '(' || (c >= '0' && c <= '9')) v *= power();   // 2√3, 2π, 3(…) 처럼 곱셈 기호를 생략한 꼴
      else return v; } };
  const unary = () => { if (peek() === '-') { i++; return -unary(); } if (peek() === '+') { i++; return unary(); } return power(); };
  const power = () => { const b = atom(); if (peek() === '^') { i++; return Math.pow(b, unary()); } return b; };
  const atom = () => { const c = peek();
    if (c === '(') { i++; const v = expr(); if (peek() !== ')') throw new Error('paren'); i++; return v; }
    if (c === '√') { i++; return Math.sqrt(atom()); }
    if (c === 'ʳ') { i++; const n = atom(); return nthRoot(atom(), n); }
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
  if (a === b) return true;
  if (parts(a) === parts(b)) { const o = orderOf(correct); return o === 'free' ? true : o === 'strict' ? false : null; }   // (2027.01) 차례가 있는 답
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
  if (labelParts(correct)) return null;   // (2026.12.17) (가) … (나) … 처럼 이름표가 있는 답은 이름표마다 따로 봄
  // 단위·말만 다른 경우(「276명」 ↔ 「276」)
  const strip = (t) => t.replace(/[가-힣]/g, '').replace(/^[a-z]=/, '');
  const a2 = strip(a), b2 = strip(b);
  if (a2 && b2 && /\d/.test(a2) && (a2 === b2 || parts(a2) === parts(b2))) return true;
  // (2026.12.12) 단위를 뗀 정답·학생 답이 둘 다 수이기만 하면 값으로 비교해 확정 — 「49개」 ↔ 「999」는 선생님 확인 없이 오답
  const nums = (t) => t.split(',').filter(Boolean).map((x) => numVal(x));
  if (!/\s\/\s/.test(texToPlain(correct))) { const x = numVal(a2), y = numVal(b2); if (!isNaN(x) && !isNaN(y)) return Math.abs(x - y) < 1e-9 * Math.max(1, Math.abs(x)); }   // (2026.12.17) 대분수 등
  if (/\d/.test(a2) && /^[-\d.,/]+$/.test(a2) && /^[-\d.,/]+$/.test(b2)) { const A2 = nums(a2), B2 = nums(b2); if (A2.every((v) => !isNaN(v)) && B2.every((v) => !isNaN(v))) return same(A2.map((v) => String(Math.round(v * 1e9) / 1e9)), B2.map((v) => String(Math.round(v * 1e9) / 1e9))); }
  return null;
}
// (2027.01) 쉼표로 이은 답에서 차례가 뜻을 갖는지 — 문제 글은 안 보므로 답 모양으로만 정함
//   strict: 참·거짓, 충분·필요, ○×, 부호·부등호처럼 빈칸마다 하나씩 고르는 말 → 차례가 다르면 오답
//   ask: 그 밖의 글(수직, 일치)이나 가나다·번호 차례로 적혀 있지 않은 답(㉢, ㉠, ㉡) → 차례가 다르면 선생님 확인
//   free: 수(해 여러 개), 「또는」, 차례대로 적힌 기호·선분(ㄱ, ㄷ / AB, CD) → 순서 상관없음
const PICK_WORD = /^(참|거짓|충분|필요|필요충분|충분조건|필요조건|필요충분조건|증가|감소|유|무|양|음|[○×●+\-<>=≤≥≠∈∉⊂⊄∩∪])$/;
function orderOf(correct) {
  const t = texToPlain(correct); if (/또는|\sor\s/.test(t)) return 'free';
  const p = topSplit(t, /,|，/).map((x) => x.replace(/[\s.。]/g, '')); if (p.length < 2 || p.some((x) => !isNaN(numVal(x)) || /^[a-zA-Z]=/.test(x))) return 'free';
  if (p.every((x) => PICK_WORD.test(x))) return 'strict';
  if (/\d/.test(p[0]) && new Set(p.map((x) => x.replace(/\d+/g, '#'))).size === 1) return 'free';   // 제2사분면, 제4사분면
  if (p.some((x) => /[가-힣]{2,}|^[가-힣]$/.test(x))) return 'ask';
  return p.every((x, k) => !k || p[k - 1] <= x) ? 'free' : 'ask';
}
// (2027.01) 순환소수: 0.\dot{8} · 0.8̇ → { value, digits(늘어놓은 소수 자리), need(점 대신 … 로 썼을 때 꼭 있어야 할 자리 수) }
function repeating(src) {
  const m = /^(-?)(\d+)\.(\d*?)(\d)\u0307(?:(\d*)(\d)\u0307)?$/.exec(texToPlain(src).replace(/\s+/g, '')); if (!m) return null;
  const pre = m[3], cyc = m[4] + (m[6] !== undefined ? m[5] + m[6] : ''), den = (Math.pow(10, cyc.length) - 1) * Math.pow(10, pre.length);
  return { value: (m[1] ? -1 : 1) * (+m[2] + (+(pre || 0) * (Math.pow(10, cyc.length) - 1) + +cyc) / den), head: m[1] + m[2] + '.', digits: pre + cyc.repeat(40), need: pre.length + cyc.length * 2 };
}
function judgeRepeating(R, given) {
  const g = texToPlain(given).replace(/\s+/g, ''), G = repeating(given); if (G) return { ok: Math.abs(G.value - R.value) < 1e-12, why: '' };
  const d = /^(-?\d+\.)(\d+)(?:\.{2,}|…|⋯)$/.exec(g);
  if (d) { if (d[1] !== R.head || !R.digits.startsWith(d[2])) return { ok: false, why: '' }; return d[2].length >= R.need ? { ok: true, why: '' } : { ok: null, why: 'sim' }; }
  const v = numVal(given); if (isNaN(v)) return { ok: null, why: 'diff' };
  return Math.abs(v - R.value) < 1e-12 ? { ok: null, why: 'form' } : { ok: false, why: '' };   // 8/9 처럼 값은 같은데 분수로 쓴 답은 확인
}
// (2027.01) 글자를 곱셈으로 보면 안 되는 답: ○× 나열 · 합동 조건 · 방향이 있는 반직선 · 행렬의 곱. 해당 없으면 null
const OX = (t) => { const x = texToPlain(t).replace(/[\s,，.·/()]/g, '').replace(/[oOㅇ0◯〇]/g, '○').replace(/[xXㄨ✕✖]/g, '×'); return /^[○×]+$/.test(x) ? x : ''; };
function judgeLetters(correct, given) {
  const raw = String(correct ?? ''), c = texToPlain(raw).replace(/\s+/g, ''), g = texToPlain(given).replace(/\s+/g, '');
  if (/^[○×](,[○×])+$/.test(c)) { const x = OX(given); return x ? { ok: x === OX(raw), why: '' } : { ok: null, why: 'diff' }; }
  const cg = /^(SSS|SAS|ASA|RHA|RHS)(합동|닮음)?$/.exec(c);
  if (cg) { const x = g.toUpperCase().replace(/(합동|닮음)(조건)?$/, ''); return /^[A-Z]+$/.test(x) ? { ok: x === cg[1], why: '' } : { ok: null, why: 'diff' }; }
  if (/^\$?\s*\\overrightarrow\s*\{(?:[^{}$,]|\{[^{}]*\})*\}\s*\$?$/.test(raw)) { const x = g.replace(/반직선|벡터|→/g, '').toUpperCase(); return /^[A-Z]{2}$/.test(x) ? { ok: x === c.toUpperCase(), why: '' } : { ok: null, why: 'diff' }; }
  if (/^[A-Z+\-0-9]+$/.test(c) && /[A-Z]{2}/.test(c) && /.[+-]/.test(c)) {   // AB-AC: 항의 차례만 바뀐 것은 같음, 글자 차례가 다르면 확인
    const T = (t) => (/^[+-]/.test(t) ? t : '+' + t).match(/[+-][^+-]+/g).sort().join(''); const x = g.replace(/[−–—]/g, '-');
    if (/^[A-Z+\-0-9]+$/.test(x) && /[A-Z]/.test(x) && !/[+-]$|[+-]{2}/.test(x)) { if (T(x) === T(c)) return { ok: true, why: '' }; return sameValue(correct, given) === false ? { ok: false, why: '' } : { ok: null, why: 'form' }; } }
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
  const s = rootMark(texToPlain(src)).replace(/\s+/g, '').replace(/[−–—]/g, '-').replace(/[×*·∙]/g, '*').replace(/÷/g, '/').replace(/[[{]/g, '(').replace(/[\]}]/g, ')').replace(/루트/g, '√').replace(/파이/g, 'π');
  let d = 0; for (const c of s) { if (c === '(') d++; else if (c === ')') { d--; if (d < 0) return ''; } }
  return s + ')'.repeat(d);
}
const isMathy = (s) => !!s && /^[0-9.+\-*/()^√ʳπa-zA-Zθ]+$/.test(s) && /[0-9πa-zA-Zθ]/.test(s);
const varsOf = (s) => [...new Set(s.replace(/sin|cos|tan|log|ln/g, '').match(/[a-zA-Zθ]/g) || [])];
function evalWith(s, env) {
  let i = 0; const peek = () => s[i];
  const startsAtom = (c) => !!c && (c === '(' || c === '√' || c === 'ʳ' || c === 'π' || /[0-9.a-zA-Zθ]/.test(c));
  const expr = () => { let v = term(); while (peek() === '+' || peek() === '-') { const op = s[i++]; const r = term(); v = op === '+' ? v + r : v - r; } return v; };
  const term = () => { let v = unary(); for (;;) { const c = peek();
    if (c === '*') { i++; v *= unary(); } else if (c === '/') { i++; v /= unary(); } else if (startsAtom(c)) v *= power(); else return v; } };
  const unary = () => { if (peek() === '-') { i++; return -unary(); } if (peek() === '+') { i++; return unary(); } return power(); };
  const power = () => { const b = atom(); if (peek() === '^') { i++; return Math.pow(b, unary()); } return b; };
  const atom = () => { const c = peek();
    if (c === '(') { i++; const v = expr(); if (peek() !== ')') throw 0; i++; return v; }
    if (c === '√') { i++; return Math.sqrt(atom()); }
    if (c === 'ʳ') { i++; const n = atom(); return nthRoot(atom(), n); }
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
  // (2026.12.17) (-5)^(n-1) 처럼 음수의 거듭제곱은 자연수를 넣어 봄
  for (let t = 1; t <= 6 && ok < 4; t++) {
    const env = {}; vs.forEach((v, k) => { env[v] = t + k; });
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
export const DONT_KNOW = '모르겠어요';
export function judgeWhy(correct, given) {
  if (!canon(given) || String(given).trim() === DONT_KNOW) return { ok: false, why: '' };   // (2026.12.17) 「모르겠어요」는 바로 오답
  // (2026.12.17) 행렬: 학생 답은 [a, b; c, d] 꼴 → 칸마다
  const mc = matrixCells(correct);
  if (mc) { const rows = /^\s*\[(.*)\]\s*$/.exec(String(given)); if (!rows) return judgeBasic(correct, given) === true ? { ok: true, why: '' } : { ok: null, why: 'diff' };
    const g = rows[1].split(';').map((r) => topSplit(r, /,/));
    if (g.length !== mc.length || g.some((r, k) => r.length !== mc[k].length)) return { ok: false, why: '' };
    let ok = true, why = '';
    for (let a = 0; a < mc.length; a++) for (let b = 0; b < mc[a].length; b++) { const r = judgeWhy(mc[a][b], g[a][b]); if (r.ok === false) return { ok: false, why: '' }; if (r.ok === null) { ok = null; why = worse(why, r.why); } }
    return { ok, why: ok ? '' : why }; }
  const rep = repeating(correct); if (rep) return judgeRepeating(rep, given);
  const lt = judgeLetters(correct, given); if (lt) return lt;
  const base = judgeBasic(correct, given);
  if (base !== null) return { ok: base, why: '' };
  // 이름표 답
  const lp = labelParts(correct);
  if (lp) { const gv = valuesFor(lp, given);
    if (gv) { let ok = true, why = '';
      for (let k = 0; k < lp.values.length; k++) { const r = judgeWhy(lp.values[k], gv[k] || '');
        if (r.ok === false) return { ok: false, why: '' }; if (r.ok === null) { ok = null; why = worse(why, r.why); } }
      return { ok, why: ok ? '' : why }; }
    if (lp.values.every((v) => !isNaN(numVal(v)))) return { ok: false, why: '' }; }   // (2026.12.17) 이름표마다 수인데 칸 수가 안 맞으면 오답
  // 「x = 식」 하나
  // (2026.12.17) 왼쪽이 a_n · f(x) · y' 인 꼴도
  const one = (t) => { const m = /^\s*([a-zA-Z](?:_\(?[a-z0-9]\)?|\([a-z]\)|')?)\s*=(?!=)\s*(.+)$/.exec(texToPlain(t)); return m ? { l: m[1].replace(/[()]/g, ''), v: m[2] } : null; };
  const c1 = one(correct), g1 = one(given);
  if (c1 && (!g1 || g1.l === c1.l)) { const r = judgeWhy(c1.v, g1 ? g1.v : given); if (r.ok !== null || r.why !== 'diff') return r; }
  // 여러 답 (또는 · 쉼표) — 순서 상관없이
  const lc = topSplit(texToPlain(correct), /,|，|또는|\s+or\s+/), lg = topSplit(texToPlain(given), /,|，|또는|\s+or\s+/);
  if (lc.length > 1 && lc.length === lg.length) {
    const od = orderOf(correct);
    if (od !== 'free') { let ok = true, why = ''; for (let k = 0; k < lc.length; k++) { const r = judgeWhy(lc[k], lg[k]); if (r.ok === false) { ok = od === 'strict' || !(lc.every((x) => lg.some((y) => judgeWhy(x, y).ok !== false)) && lg.every((y) => lc.some((x) => judgeWhy(x, y).ok !== false))) ? false : null; why = 'diff'; if (ok === false) break; } else if (r.ok === null && ok) { ok = null; why = worse(why, r.why); } }
      return { ok, why: ok === null ? why : '' }; }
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
  if (/√|ʳ|sin|cos|tan|log|ln|!/.test(prepExpr(a))) return '';
  const sh = shapeOf(a); if (!sh || sh.sum || sh.frac || !sh.paren) return '';
  const hasBare = sh.toks.some((t) => t.blank), hasExp = sh.toks.some((t) => t.paren && t.exp);
  if (sh.paren < 2 && !hasBare && !hasExp) return '';
  if (!sh.toks.some((t) => t.paren && /[a-zA-Zθ]/.test(t.v))) return '';
  return 'P|' + sh.toks.map((t) => (t.lit ? t.lit : t.blank ? '#' : `(#)${t.exp ? '^' + t.exp : ''}`)).join('');
}
// 문항 정답 → 소문제마다 틀을 ‖ 로 이은 글자열 (모두 보통 칸이면 '')
export function formsOf(answer) {
  const list = splitSubs(answer) || [answer];
  const f = list.map((a) => pickFormOf(a) || tFormOf(a) || formOf(a));   // (2026.12.18) 골라서 누르기 B → 답안 틀 T → 예전 틀
  return f.some(Boolean) ? f.join('‖') : '';
}
// 출제할 때 sheetTasks 에 넣는 소문제 수·입력 틀 (HCS·선생님 페이지 공용) — fv: 틀 만든 판
export const FORM_VER = 6;   // 2: 답안 틀 T (2026.12.17) / 3: 5개 중 골라서 누르기 B (2026.12.18) / 4: ○× · 부등호 · 도형 이름 같은 글 답도 누르기 (2026.12.23) / 5: 거듭제곱근 (2026.12.26) / 6: 쓸 칸이 없는 틀 빼기 (2027.01)
export function subsFormsOf(answers) {
  const a = (answers || []).map((x) => subCount(x)), fm = (answers || []).map((x) => formsOf(x));
  return { ...(a.some((x) => x >= 2) ? { subs: a } : {}), ...(fm.some(Boolean) ? { forms: fm } : {}), fv: FORM_VER };
}
// 틀 풀기: { type, labels } 또는 { type:'P', toks:[{lit}|{blank:true,paren:bool,exp}] }
export function parseForm(form) {
  const f = String(form || ''); if (!f) return null;
  if (f[0] === 'B') { try { const list = JSON.parse(f.slice(1)); return Array.isArray(list) && list.length ? { type: 'B', list, n: 1 } : null; } catch (e) { return null; } }
  const [type, ...rest] = f.split('|');
  if (type === 'P') { const toks = []; const re = /\(#\)(?:\^(\d+))?|#|-/g; let m;
    while ((m = re.exec(rest.join('|')))) toks.push(m[0] === '-' ? { lit: '-' } : m[0] === '#' ? { blank: true, paren: false } : { blank: true, paren: true, exp: m[1] || '' });
    return { type, toks, n: toks.filter((t) => t.blank).length }; }
  if (['E', 'C', 'M'].includes(type)) return { type, labels: rest, n: rest.length };
  if (f[0] === 'T') { const nodes = parseT_(f); if (nodes) addCoef(nodes); return nodes ? { type: 'T', nodes, n: tSlots(nodes).length } : null; }
  return null;
}
// 칸 값들 → 제출 글자열
export function joinForm(form, vals) {
  const F = parseForm(form); if (!F) return String(vals[0] ?? '');
  if (F.type === 'T') return tSlots(F.nodes).every((x, k) => x.t === 'sg' || x.t === 'op' || !String(vals[k] ?? '').trim()) ? '' : joinT(F.nodes, vals);
  const v = vals.map((x) => String(x ?? '').trim()); if (v.every((x) => !x)) return '';
  if (F.type === 'E') return F.labels.map((l, k) => `${l}=${v[k]}`).join(', ');
  if (F.type === 'C') return F.labels.map((l, k) => `${l}: ${v[k]}`).join(', ');
  if (F.type === 'M') return F.labels.map((l, k) => `${l} ${v[k]}`).join(' ');
  let k = 0; return F.toks.map((t) => { if (t.lit) return t.lit; const x = v[k++] || ''; return t.paren ? `(${x})${t.exp ? '^' + t.exp : ''}` : x; }).join('');
}
// 제출 글자열 → 칸 값들 (저장해 둔 답을 다시 칸에 넣을 때)
export function splitForm(form, str) {
  const F = parseForm(form); const s = String(str ?? ''); if (!F) return [s];
  if (F.type === 'T') return tSlots(F.nodes).map(() => '');   // T 틀은 칸 값을 따로 저장해 둠(sheet.html)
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
  // (2026.12.17) 「($1$) … ($2$) …」·「$(1)$ …」처럼 번호에 $ 가 붙은 꼴도 소문제로
  const s = String(src ?? '').trim().replace(/\(\$\s*(\d+)\s*\$\)/g, '($1)').replace(/\$\((\d+)\)\$/g, '($1)');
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
  if (/^\(\d\)(\s*,\s*\(\d\))+$/.test(s)) return null;   // (2026.12.23) 「(1), (2), (4)」는 소문제 답이 아니라 「옳은 것 번호」 답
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
          const r = judgePick(aj, gj); if (r.ok === false) sw.push(j + 1); else if (r.ok === null) { sw.push(j + 1); sr.push(j + 1); why[`${n}.${j + 1}`] = r.why || 'diff'; } });
        subWrong[n] = sw; subReview[n] = sr;   // 빈 칸도 적어 둬야 다시 채점할 때 예전 값을 덮어씀
        if (sw.length) wrong.push(n);
        if (sr.length && sw.every((x) => sr.includes(x))) review.push(n);   // 확실히 틀린 소문제가 있으면 확인 없이 오답
        return;
      }
      if (A) { subWrong[n] = []; subReview[n] = []; }
    }
    if (!g) { wrong.push(n); return; }
    if (kinds[i] === 'o') { if (choiceSet(a) !== choiceSet(g)) wrong.push(n); return; }
    const j = judgePick(a, g);
    if (j.ok === false) wrong.push(n);                       // 값이 다름 → 확실한 오답
    else if (j.ok === null) { wrong.push(n); review.push(n); why[n] = j.why || 'diff'; }   // 자동 판정 못 함 → 선생님 확인
  });
  return { wrong, review, subWrong, subReview, why };
}

// ── 제출된 답안 자동 채점 ──
// who: { teacherUid } 선생님(본인 출제분) / { admin:true } 관리자·원장(전체)
// 돌려주는 값: 이번에 새로 채점한 건수
export const GRADE_VER = 6;   // (2026.12.17) 3: 답안 틀·모르겠어요·($1$) 소문제·행렬 / 4: x제곱·2분에 9 같은 말 수식 / 5: 거듭제곱근 / 6: 차례가 있는 답 · ○× · ~ ⊄ · 순환소수 · 합동 조건 · 행렬 곱
export async function syncSubmitted(db, who) {
  let snap;
  try {
    snap = await getDocs(who.admin ? query(collection(db, 'sheetTasks'), where('submitted', '==', true))
      : query(collection(db, 'sheetTasks'), where('teacherUid', '==', who.teacherUid)));
  } catch (e) { console.warn('[시험지 연동] 목록', e.message); return 0; }
  // (2026.12.17) 아직 안 낸 시험지는 새 답안 틀(T)로 바꿔 둠 — 틀 만든 판(fv)이 2보다 낮은 것만, 한 번
  if (!who.admin) { const old = []; snap.forEach((d) => { const x = d.data(); if (!x.submitted && (x.fv || 0) < FORM_VER && (x.kinds || []).some((k) => k !== 'o')) old.push({ id: d.id, ...x }); });
    const tc = {};
    for (const t of old.slice(0, 300)) { try {
      if (!(t.testId in tc)) { const s2 = await getDoc(doc(db, 'dailyTests', t.testId)); tc[t.testId] = s2.exists() ? s2.data() : null; }
      const test = tc[t.testId]; if (!test || !(test.answers || []).length) continue;
      await updateDoc(doc(db, 'sheetTasks', t.id), subsFormsOf(test.answers));
    } catch (e) { console.warn('[답안 틀]', t.id, e.message); } } }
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
export const SUBMIT_GRADES = ['고1', '고2'];   // 중등을 켤 때: '중1', '중2', '중3' 을 더하면 학생 앱 답 제출 + 선생님 숙제 입력의 중등 세쌍둥이가 함께 켜짐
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

// ═══════════════════════════════════════════════════════════
// (2026.12.17) 답안 틀 T — 정답 모양을 보고 학생이 「숫자(와 문자)만」 넣게 칸을 그려 줌. 기호판 없이 제출
//   분수는 분자·분모 칸, 루트는 √ 아래 칸, 거듭제곱은 지수 칸, 인수분해는 ( □ )( □ ), (가)(나)·a=·몫: 은 이름표마다 칸,
//   여러 답(또는·쉼표)은 답마다 칸, 부등식은 부등호 고르기, ㄱㄴㄷ 보기는 눌러 고르기, 단위(개·명·cm…)는 칸 옆에 미리 적어 둠.
//   부호는 맨 앞 「±」 단추, 항 사이 「+/−」 단추로 고름(정답 부호가 틀에 드러나지 않게 늘 같은 단추).
//   틀 글자열: 'T' + JSON 노드 배열. 노드
//     {t:'b', w:'n'|'x'} 빈칸(n 수 / x 식)  {t:'l', v} 미리 적힌 글자(h:1 → 화면엔 안 보이고 제출 글자에만)
//     {t:'sg'} 앞 부호(없음/−)  {t:'op'} 항 사이(+/−)  {t:'rel'} 부등호(< ≤ > ≥)  {t:'pk', o:[…]} 보기 고르기
//     {t:'f', n:[], d:[]} 분수  {t:'r', a:[]} 루트(i:[] 가 있으면 거듭제곱근의 지수)  {t:'b', o:1} 안 채워도 되는 칸(√ 앞의 수)  {t:'p', b:[], e:[]} 거듭제곱
//   값(학생이 넣은 것)은 빈칸·단추 순서(앞에서부터 깊이 우선)대로 배열 — joinT(노드, 값들) → 채점에 쓰는 보통 글자열
// ═══════════════════════════════════════════════════════════
const UNIT_RE = /^(.*?[0-9πθ)ie])\s*((?:\(?(?:cm|mm|km|m|kg|g|L|mL|cm\^?\(?[23]\)?|m\^?\(?[23]\)?)\)?)|[가-힣]{1,4}(?:\s*[가-힣]{1,3})?|°|%)$/;
const RELS = ['<', '≤', '>', '≥'];
// 식(보통 글자) → 나무. 못 읽으면 null
function parseT(src) {
  const s = src; let i = 0;
  const peek = () => s[i];
  const FUN = /^(sin|cos|tan|log|ln)/;
  const expr = () => { const terms = []; let sign = '+';
    if (peek() === '-' || peek() === '+' || peek() === '±') { sign = s[i++]; }
    terms.push({ sign, node: term() });
    while (peek() === '+' || peek() === '-' || peek() === '±') { const op = s[i++]; terms.push({ sign: op, node: term() }); }
    return terms.length === 1 && terms[0].sign === '+' ? terms[0].node : { k: 'add', terms }; };
  const term = () => { let f = [factor()];
    for (;;) { const c = peek();
      if (c === '*') { i++; f.push(factor()); }
      else if (c === '/') { i++; const d = factor(); const n = f.length === 1 ? f[0] : { k: 'mul', f }; f = [{ k: 'div', n, d }]; }
      else if (c && (c === '(' || c === '√' || c === 'ʳ' || /[0-9.a-zA-Zπθ]/.test(c))) f.push(factor());
      else break; }
    return f.length === 1 ? f[0] : { k: 'mul', f }; };
  const factor = () => { let b = atom();
    while (peek() === '^') { i++; let e; if (peek() === '-') { i++; e = { k: 'neg', a: atom() }; } else e = atom(); b = { k: 'pow', b, e }; }
    return b; };
  const atom = () => { const c = peek();
    if (c === '(') { i++; const a = expr(); if (peek() !== ')') throw 0; i++; return { k: 'paren', a }; }
    if (c === '√') { i++; return { k: 'sqrt', a: atom() }; }
    if (c === 'ʳ') { i++; const n = atom(); return { k: 'nrt', n, a: atom() }; }
    if (c === 'π' || c === 'θ') { i++; return { k: c === 'π' ? 'const' : 'var', v: c }; }
    if (FUN.test(s.slice(i))) throw 0;
    if (c && /[a-zA-Z]/.test(c)) { i++; let v = c; if (peek() === "'") { v += "'"; i++; } if (peek() === '_') { i++; const m = /^(\([^()]*\)|[0-9a-zA-Z])/.exec(s.slice(i)); if (!m) throw 0; v += '_' + m[1]; i += m[1].length; } return { k: 'var', v }; }
    const m = /^\d+(\.\d+)?|^\.\d+/.exec(s.slice(i)); if (!m) throw 0; i += m[0].length; return { k: 'num', v: m[0] }; };
  try { const t = expr(); return i === s.length ? t : null; } catch (e) { return null; }
}
const unparen = (n) => (n && n.k === 'paren' ? n.a : n);
const hasVar = (n) => !!n && (n.k === 'var' ? n.v !== 'i' : n.k === 'add' ? n.terms.some((t) => hasVar(t.node)) : n.k === 'mul' ? n.f.some(hasVar) : n.k === 'div' ? hasVar(n.n) || hasVar(n.d) : n.k === 'pow' ? hasVar(n.b) || hasVar(n.e) : n.k === 'nrt' ? hasVar(n.n) || hasVar(n.a) : ['paren', 'sqrt', 'neg'].includes(n.k) ? hasVar(n.a) : false);
// 나무 → 보통 글자 (빈칸 x 의 정답 값으로 씀)
function plainOf(n) {
  switch (n.k) {
    case 'num': case 'var': case 'const': return n.v;
    case 'paren': return `(${plainOf(n.a)})`;
    case 'sqrt': return `√${grp(n.a)}`;
    case 'nrt': return `√[${plainOf(unparen(n.n))}](${plainOf(unparen(n.a))})`;
    case 'neg': return `-${plainOf(n.a)}`;
    case 'pow': return `${grp(n.b)}^${grp(n.e)}`;
    case 'div': return `${grp(n.n)}/${grp(n.d)}`;
    case 'mul': return n.f.map((x, k) => (k && leadNum(x) ? '×' : '') + (x.k === 'add' ? `(${plainOf(x)})` : plainOf(x))).join('');
    case 'add': return n.terms.map((t, k) => (k || t.sign === '-' ? t.sign : '') + plainOf(t.node)).join('');
  } return '';
}
const leadNum = (x) => x.k === 'num' || x.k === 'pow' && leadNum(x.b) || x.k === 'div' && leadNum(x.n) || x.k === 'mul' && leadNum(x.f[0]);
const grp = (n) => (['num', 'var', 'const', 'paren'].includes(n.k) ? plainOf(n) : `(${plainOf(n)})`);
const B = (w, v) => ({ t: 'b', w, v });
const L = (v, h) => (h ? { t: 'l', v, h: 1 } : { t: 'l', v });
// 수식(문자 없음) → 틀: 수마다 칸, 구조(분수·루트·지수·π·i)는 그려 둠
function numT(n) {
  switch (n.k) {
    case 'num': return [B('n', n.v)];
    case 'const': return [L(n.v)];
    case 'var': return [L(n.v)];                     // 허수 i
    case 'paren': return [L('('), ...numT(n.a), L(')')];
    case 'neg': return [{ t: 'sg', v: '-' }, ...numT(n.a)];
    case 'sqrt': return [{ t: 'r', a: numT(unparen(n.a)) }];
    case 'nrt': return [{ t: 'r', i: numT(unparen(n.n)), a: numT(unparen(n.a)) }];
    case 'pow': return [{ t: 'p', b: numT(n.b), e: n.e.k === 'neg' ? [{ t: 'sg', v: '-' }, ...numT(unparen(n.e.a))] : numT(unparen(n.e)) }];
    case 'div': return [{ t: 'f', n: numT(unparen(n.n)), d: numT(unparen(n.d)) }];
    case 'mul': { const out = []; n.f.forEach((x, k) => { if (k && leadNum(x)) out.push(L('×')); if (x.k === 'add') out.push(L('('), ...numT(x), L(')')); else out.push(...numT(x)); }); return out; }
    case 'add': { const out = []; n.terms.forEach((t, k) => { out.push(k ? { t: 'op', v: t.sign } : { t: 'sg', v: t.sign === '+' ? '' : t.sign }); out.push(...numT(t.node)); }); return out; }
  } return null;
}
// 맨 앞 부호 단추를 꼭 하나 둠
function withSign(nodes) { if (nodes[0] && nodes[0].t === 'sg') return nodes; return [{ t: 'sg', v: '' }, ...nodes]; }
// 문자가 든 식 → 틀: 인수분해 꼴이면 ( □ )( □ )^□, 분수면 분자·분모 칸, 나머지는 식 칸 하나
function varT(n) {
  let neg = false; if (n.k === 'add' && n.terms.length === 1 && n.terms[0].sign === '-') { neg = true; n = n.terms[0].node; }
  if (n.k === 'neg') { neg = true; n = n.a; }
  const sgn = { t: 'sg', v: neg ? '-' : '' };
  const isGroup = (x) => x.k === 'paren' && x.a.k === 'add' && hasVar(x.a) || x.k === 'pow' && x.b.k === 'paren' && hasVar(x.b) || x.k === 'pow' && !hasVar(x.b) && hasVar(x.e);   // 3^(n-1) 처럼 밑이 수
  if (n.k === 'mul' && n.f.some(isGroup) && n.f.every((x) => isGroup(x) || !hasVar(x) || x.k === 'var')) {
    const out = [sgn];
    n.f.forEach((x, k) => { if (k && leadNum(x) && !isGroup(x)) out.push(L('×'));
      if (x.k === 'pow' && !hasVar(x.b)) { if (k && leadNum(x)) out.push(L('×')); out.push({ t: 'p', b: numT(x.b), e: [B('x', plainOf(unparen(x.e)))] }); }
      else if (x.k === 'paren' || x.k === 'pow') out.push(...grpT(x));
      else if (!hasVar(x)) out.push(...numT(x).filter((y) => y.t !== 'sg'));
      else out.push(B('x', plainOf(x))); });
    return out;
  }
  if (isGroup(n) && n.k === 'pow' && !hasVar(n.b)) return [sgn, { t: 'p', b: numT(n.b), e: [B('x', plainOf(unparen(n.e)))] }];
  function grpT(x) { return x.k === 'paren' ? [L('('), B('x', plainOf(x.a)), L(')')] : [{ t: 'p', b: [L('('), B('x', plainOf(x.b.a)), L(')')], e: [B(hasVar(x.e) ? 'x' : 'n', plainOf(unparen(x.e)))] }]; }
  if (n.k === 'mul' && n.f.some(isGroup) || isGroup(n)) {
    const fs = n.k === 'mul' ? n.f : [n]; const out = [sgn];
    for (const x of fs) {
      if (x.k === 'num') out.push(B('n', x.v));
      else if (x.k === 'paren') out.push(L('('), B('x', plainOf(x.a)), L(')'));
      else if (x.k === 'pow' && x.b.k === 'paren') out.push({ t: 'p', b: [L('('), B('x', plainOf(x.b.a)), L(')')], e: [B(hasVar(x.e) ? 'x' : 'n', plainOf(unparen(x.e)))] });
      else out.push(B('x', plainOf(x)));
    }
    return out;
  }
  if (n.k === 'div') return [sgn, { t: 'f', n: part(unparen(n.n)), d: part(unparen(n.d)) }];
  return [B('x', (neg ? '-' : '') + plainOf(n))];
  function part(x) { return hasVar(x) ? [B('x', plainOf(x))] : withSign(numT(x)).filter((y, k) => !(k === 0 && y.t === 'sg' && !y.v)); }
}
// 값 하나(관계 기호 없음)
function valueT(p) {
  const s = p.trim(); if (!s) return null;
  let core = s, unit = '', pre = '';
  const pm = /^제\s*(.+)$/.exec(core); if (pm && /^[0-9]/.test(pm[1])) { pre = '제'; core = pm[1]; }
  const um = UNIT_RE.exec(core); if (um && parseT(prepExpr(um[1]))) { core = um[1].trim(); unit = um[2]; }
  const e = prepExpr(core); if (!e || /sin|cos|tan|log|ln|!|∞|[가-힣]/.test(e)) return null;
  const t = parseT(e); if (!t) return null;
  if (unit && hasVar(t)) return null;
  let nodes = hasVar(t) ? varT(t) : withSign(numT(t)); if (!nodes) return null;
  if (pre) nodes = [L(pre), ...nodes]; if (unit) nodes = [...nodes, L(unit)];
  return nodes;
}
// 관계식 한 조각: x=3, -1<x<2, 3:5, (2, -3)
function pieceT(p) {
  const s = p.trim();
  const co = /^\((.+)\)$/.exec(s); if (co) { const ps = topSplit(co[1], /,/); if (ps.length >= 2) { const out = [L('(')]; for (let k = 0; k < ps.length; k++) { const v = valueT(ps[k]); if (!v) return null; if (k) out.push(L(', ')); out.push(...v); } out.push(L(')')); return out; } }
  const segs = s.split(/(<|>|≤|≥|=|≠|:)/); if (segs.length === 1) return valueT(s);
  // 식을 그대로 쓰는 답(2x+y+8=0, 24÷8=3 …)은 틀 없이 한 칸: 등호는 왼쪽이 y · f(x) · a_n 같은 이름일 때만
  if (segs.filter((x) => x === '=').length > 1 || segs.includes('=') && !/^(?:[a-zA-Z](?:'|_\(?[a-z0-9]\)?|\([a-z]\))?|[a-zA-Z]{1,2})$/.test(segs[0].trim())) return null;
  const out = [];
  for (let k = 0; k < segs.length; k++) { const g = segs[k].trim();
    if (k % 2) { out.push(RELS.includes(g) ? { t: 'rel', v: g } : L(` ${g} `)); continue; }
    const isLhs = k === 0 && segs[1] === '=' && /^(?:[a-zA-Z](?:'|_\(?[a-z0-9]\)?|\([a-z]\))?|[a-zA-Z]{1,2})$/.test(g);
    if (isLhs || /^[a-zA-Z](?:'|_\(?[a-z0-9]\)?)?$|^[a-zA-Z]\([a-z]\)$|^[a-zA-Z]{1,2}$/.test(g) && !(segs.includes(':'))) { if (!g || /[가-힣]/.test(g) || g.length > 10) return null; out.push(L(g)); continue; }
    if (/[a-zA-Z]/.test(g) && segs.length > 1 && !segs.includes(':') && segs[1] !== '=') return null;   // 부등식 양쪽에 식이 있으면 한 칸
    const v = valueT(g); if (!v) return null; out.push(...v); }
  return out;
}
const JAMO = 'ㄱㄴㄷㄹㅁㅂㅅㅇ';
// 정답 하나(소문제 하나) → 노드 배열 (정답 값 v 포함). 틀로 못 만들면 null
export function templateOf(answer) {
  const t = templateOf0(answer); if (!t) return null;
  if (/±|\\pm/.test(String(answer))) markPm(t);   // 정답에 ± 가 있으면 부호 단추에 ± 도 넣음
  return t;
}
function markPm(ns) { ns.forEach((x) => { if (x.t === 'sg' || x.t === 'op') x.pm = 1; if (x.t === 'f') { markPm(x.n); markPm(x.d); } if (x.t === 'r') { if (x.i) markPm(x.i); markPm(x.a); } if (x.t === 'p') { markPm(x.b); markPm(x.e); } if (x.t === 'm') x.cells.forEach((r) => r.forEach(markPm)); }); }
// 행렬 정답 → 칸 글자 [[…]]
export function matrixCells(tex) {
  const m = /^\$?\s*\\begin\{[pb]matrix\}([\s\S]*?)\\end\{[pb]matrix\}\s*\$?$/.exec(String(tex ?? '').trim()); if (!m) return null;
  return m[1].split(/\\\\/).map((r) => r.split('&').map((c) => c.trim())).filter((r) => r.some(Boolean));
}
function templateOf0(answer) {
  const raw = String(answer ?? '').trim(); if (!raw) return null;
  const mc = matrixCells(raw);
  if (mc) { if (mc.length > 4 || mc.some((r) => r.length !== mc[0].length || r.length > 4)) return null;
    return [{ t: 'm', cells: mc.map((r) => r.map((c) => valueT(texToPlain(c)) || [B('x', texToPlain(c).trim())])) }]; }
  const st = /^\$?\s*\\\{([^{}|]*)\\\}\s*\$?$/.exec(raw);
  if (st) { const el = texToPlain(st[1]).split(',').map((x) => x.trim()).filter(Boolean); if (!el.length || el.length > 12) return null; const out = [L('{')];
    for (let k = 0; k < el.length; k++) { const v = valueT(el[k]); if (!v) return null; if (k) out.push(L(', ')); out.push(...v); } out.push(L('}')); return out; }
  if (/풀이|참조|그림|그래프|begin|cases|\\\{|\\bigcirc|\\circ\s*표/.test(raw)) return null;
  const p = texToPlain(raw).replace(/\s+/g, ' ').replace(/·/g, '×').replace(/[.。]$/, '').trim();
  if (/^[ㄱ-ㅎ](\s*,\s*[ㄱ-ㅎ])*$/.test(p)) { const got = p.split(/\s*,\s*/); const last = Math.max(3, ...got.map((g) => JAMO.indexOf(g))); return [{ t: 'pk', o: JAMO.slice(0, last + 1).split(''), v: got.join(', ') }]; }
  const lp = labelParts(raw);
  if (lp) { const out = [];
    for (let k = 0; k < lp.labels.length; k++) { const v = templateOf(lp.values[k]) || [B('x', texToPlain(lp.values[k]).trim())]; if (v.some((x) => x.t === 'pk')) return null;
      const l = lp.labels[k];
      if (k) out.push({ t: 'br' }, L(lp.type === 'M' ? ' ' : ', ', 1));
      out.push(lp.type === 'E' ? { t: 'l', v: `${l} =`, s: `${l}=` } : lp.type === 'C' ? { t: 'l', v: `${l}:`, s: `${l}: ` } : { t: 'l', v: l, s: `${l} ` }, ...v); }
    return out; }
  const parts = topSplit(p, /\s*(?:,|，|또는)\s*/);
  const seps = []; { let d = 0; for (let k = 0; k < p.length; k++) { const c = p[k]; if ('(['.includes(c)) d++; else if (')]'.includes(c)) d--; else if (!d && (c === ',' || p.startsWith('또는', k))) seps.push(c === ',' ? ', ' : ' 또는 '); } }
  if (parts.length > 1) { if (parts.length > 8) return null; const out = [];
    for (let k = 0; k < parts.length; k++) { const v = pieceT(parts[k]); if (!v) return null; if (k) out.push(L(seps[k - 1] || ', ')); out.push(...v); }
    return out; }
  return pieceT(p);
}
// 노드에서 정답 값 v 를 빼고 저장용 글자열로
const stripV = (ns) => ns.map((x) => { const y = { ...x }; delete y.v; if (x.t === 'f') { y.n = stripV(x.n); y.d = stripV(x.d); } if (x.t === 'r') { if (x.i) y.i = stripV(x.i); y.a = stripV(x.a); } if (x.t === 'p') { y.b = stripV(x.b); y.e = stripV(x.e); } if (x.t === 'm') y.cells = x.cells.map((r) => r.map(stripV)); if (x.t === 'l') { if (x.v) y.v = x.v; } return y; });
// (2027.01) 부호 단추만 있고 쓸 칸이 없는 틀(정답 i · -i · π cm)은 틀을 안 씀 → 글 칸. 순환소수도 점을 찍을 수 없어 글 칸
export function tFormOf(answer) { if (/\\dot\s*\{?\d/.test(String(answer))) return ''; const t = templateOf(answer); return t && tSlots(t).some((x) => x.t !== 'sg' && x.t !== 'op') ? 'T' + JSON.stringify(stripV(t)) : ''; }
// 값을 받는 자리(빈칸·단추) 차례대로
export function tSlots(nodes, out = []) {
  for (const x of nodes) { if (['b', 'sg', 'op', 'rel', 'pk'].includes(x.t)) out.push(x);
    else if (x.t === 'f') { tSlots(x.n, out); tSlots(x.d, out); } else if (x.t === 'r') { if (x.i) tSlots(x.i, out); tSlots(x.a, out); } else if (x.t === 'p') { tSlots(x.b, out); tSlots(x.e, out); } else if (x.t === 'm') x.cells.forEach((r) => r.forEach((c) => tSlots(c, out))); }
  return out;
}
// 식 칸: 문자 뒤에 바로 붙인 수는 지수 (x2 → x^2, (x+1)2 → (x+1)^2). sin·log 같은 함수 뒤는 그대로
export function autoPow(v) {
  return korMath(String(v ?? '')).replace(/([a-zA-Z]+|\))(\d+)/g, (m, w, d) => (/^(sin|cos|tan|log|ln)$/.test(w) || /_$/.test(w) ? m : `${w}^${d}`));
}
// 노드 + 값들 → 제출 글자열
export function joinT(nodes, vals) {
  let k = 0; const g = (x) => (/^-?[0-9a-zA-Zπθ.]+$/.test(x) || /^√[0-9a-zA-Zπ.]+$/.test(x) || /^\(.*\)$/.test(x) && !/\)\s*\(/.test(x) ? x : `(${x})`);
  const run = (ns) => ns.map((x) => {
    switch (x.t) {
      case 'l': return x.s ?? x.v ?? '';
      case 'br': return '';
      case 'b': { const v = String(vals[k++] ?? '').trim(); return x.w === 'x' ? autoPow(v) : v.replace(/[−–]/g, '-'); }
      case 'sg': { const v = vals[k++]; return v === '-' || v === '±' ? v : ''; }
      case 'op': { const v = vals[k++]; return v === '-' || v === '±' ? v : '+'; }
      case 'rel': return vals[k++] || '?';
      case 'pk': return String(vals[k++] || '');
      case 'f': { const n = run(x.n), d = run(x.d); return `(${g(n)}/${g(d)})`; }
      case 'r': { const n = x.i ? run(x.i) : '', a = run(x.a); if (n) return `√[${n}](${a})`; return `√${/^[0-9a-zA-Zπ.]+$/.test(a) ? a : `(${a})`}`; }
      case 'm': return `[${x.cells.map((r) => r.map((c) => run(c)).join(', ')).join('; ')}]`;
      case 'p': { const b = run(x.b), e = run(x.e); return `${/^\(.*\)$/.test(b) || /^[0-9a-zA-Z]$/.test(b) ? b : `(${b})`}^${/^[0-9a-zA-Z]+$/.test(e) ? e : `(${e})`}`; }
    } return ''; }).join('');
  return run(nodes);
}
// (2026.12.26) √ 앞에 수 칸이 없는 틀에는 「안 채워도 되는 수 칸」을 붙임 — 2√3 처럼 앞에 수가 있는 답도 적을 수 있게
//   저장된 틀은 그대로 두고 읽을 때 붙이므로 이미 낸 숙제에도 바로 적용됨
function addCoef(ns) {
  for (let k = 0; k < ns.length; k++) { const x = ns[k], p = ns[k - 1];
    if (x.t === 'f') { addCoef(x.n); addCoef(x.d); } else if (x.t === 'p') { addCoef(x.b); addCoef(x.e); } else if (x.t === 'm') x.cells.forEach((r) => r.forEach(addCoef));
    else if (x.t === 'r') { addCoef(x.a); if (!p || ['sg', 'op', 'rel', 'br'].includes(p.t) || p.t === 'l' && (p.s || /[=,({:]\s*$/.test(p.v || ''))) { ns.splice(k, 0, { t: 'b', w: 'n', o: 1 }); k++; } } }
}
// 틀이 다 채워졌는가 (부호 단추는 안 눌러도 됨)
export function tFilled(nodes, vals) { return tSlots(nodes).every((x, k) => x.t === 'sg' || x.t === 'op' || x.o || String(vals[k] ?? '').trim()); }
export function parseT_(form) { try { return String(form || '').startsWith('T') ? JSON.parse(String(form).slice(1)) : null; } catch (e) { return null; } }

// ═══════════════════════════════════════════════════════════
// (2026.12.18) 주관식 「골라서 누르기」 — 정답과 헷갈리는 보기 4개를 섞어 5개 중 하나를 누르게 함 (틀 B)
//   정답의 숫자·부호·부등호를 조금씩 바꿔 만듦. 같은 정답이면 언제 만들어도 보기가 똑같음(정답 글자로 정한 순서)
//   두 군데를 바꿀 때는 (가,나)(가',나)(가,나')(가',나')로 고르게 섞어 「가장 많이 나온 수」로 정답을 짐작하지 못하게 함
//   숫자가 없는 글 답 · ㄱㄴㄷ 고르기 · 풀이 참조 등 보기를 못 만드는 답은 예전 입력 칸 그대로
// ═══════════════════════════════════════════════════════════
const OK_TEX = /^(left|right|displaystyle|quad|qquad|d?frac|tfrac|text|mathrm|mathbf|textbf|sqrt|times|div|pm|mp|pi|leq?|geq?|neq?|cdot|circ|sin|cos|tan|log|ln|theta|alpha|beta|gamma|infty|overline|angle|triangle|in|to|rightarrow)$/;
function plainOfAnswer(a) {
  let raw = String(a ?? '').trim(); if (!raw) return '';
  raw = raw.replace(/\\([dt]?frac)\s*(\d|\\pi)(?=\s*[\d{])/g, '\\$1{$2}').replace(/\\([dt]?frac)(\{[^{}]*\})\s*(\d)/g, '\\$1$2{$3}').replace(/\^\s*\{?\s*\\prime\s*\}?/g, "'").replace(/\\sqrt\s*(\d)/g, '\\sqrt{$1}').replace(/\^\s*\{?\s*\\circ\s*\}?/g, '°').replace(/\\middle\s*/g, '').replace(/\\(lvert|vert|mid)(?![a-zA-Z])/g, '|').replace(/\\(left|right)\s*(\.)/g, '').replace(/\\(left|right)(?![a-zA-Z])\s*/g, '');
  const mc = matrixCells(raw);
  if (mc) return mc.some((r) => r.length !== mc[0].length) ? '' : `[${mc.map((r) => r.map((c) => texToPlain(c).trim()).join(', ')).join('; ')}]`;
  if (/풀이|참조|그림|그래프|증명|begin|cases|\\bigcirc|[①-⑮]|[ㄱ-ㅎ]/.test(raw)) return '';
  const st = /^\$?\s*\\\{((?:(?!\\[{}])[\s\S])*)\\\}\s*\$?$/.exec(raw);
  if (!st) { if (/\|/.test(raw) || /\\\{[^}]*[|,]/.test(raw)) return ''; raw = raw.replace(/\\\{/g, '(').replace(/\\\}/g, ')'); }
  if ((raw.match(/\\([a-zA-Z]+)/g) || []).some((x) => !OK_TEX.test(x.slice(1)))) return '';
  const p = texToPlain(st ? st[1] : raw).replace(/\s+/g, ' ').replace(/([∠△]) /g, '$1').replace(/·/g, '×').replace(/[−–—]/g, '-').replace(/[.。]$/, '').trim();
  if ((raw.match(/frac/g) || []).length > (p.match(/\//g) || []).length) return '';
  // 보기 글자를 짧게: (10)/(7) → 10/7, √(13) → √13, x^(2) → x^2
  const q = lbReplace(p, /\((\d+)\)\/\((\d+)\)(?!\d)/g, /[\w)√.]/, (m) => m[1] + '/' + m[2]).replace(/√\((\d+)\)(?![\d.])/g, '√$1').replace(/([\^_])\(([0-9]+|[a-zA-Z])\)(?!\d)/g, '$1$2');
  return st ? `{${q}}` : q;
}
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
// 보기로 쓰기에 어색한 꼴(약분 안 된 분수 · 제곱수가 남은 루트 · 1x · 뒤집힌 범위)의 개수 — 정답보다 많아지면 안 씀
function oddForms(s) { let n = 0;
  for (const m of s.matchAll(/\/\(?[01]\)?(?![\d.a-zA-Zπ√+\-])/g)) n++;
  if (/\(([^()]+)\)\/\(\1\)/.test(s)) n++;
  for (const m of lbAll(s, /\(?(\d+)\)?\/\(?(\d+)\)?(?![\d.])/g, /[\d.]/)) if (+m[2] < 2 || +m[1] === 0 || gcd(+m[1], +m[2]) > 1) n++;
  for (const m of lbAll(s, /\(?(\d+)[√π][^/()]*(?:\([^()]*\))?\)?\/\(?(\d+)\)?(?![\d.])/g, /[\d.√)]/)) if (gcd(+m[1], +m[2]) > 1) n++;
  for (const m of s.matchAll(/√\[(\d+)\](?:\((\d+)\))?/g)) { const k = +m[1], v = m[2] === undefined ? 2 : +m[2]; let bad = k < 3 || v < 2; for (let b = 2; k > 0 && Math.pow(b, k) <= v; b++) if (v % Math.pow(b, k) === 0) bad = true; if (bad) n++; }   // 거듭제곱근 (2026.12.26)
  for (const m of s.matchAll(/√\(?(\d+)/g)) { const v = +m[1]; let bad = v < 2; for (let k = 2; k * k <= v; k++) if (v % (k * k) === 0) bad = true; if (bad) n++; }
  for (const m of lbAll(s, /[01](?=\s*[a-zA-Zπ√(])/g, /[\d.^_]/)) n++;
  if (/(?:[5-9]|\d\d)\s*사분면/.test(s)) n++;
  const num = '(-?[\\d./()√π-]+)'; const r1 = new RegExp(`${num}\\s*[<≤]\\s*[a-zA-Zθ]\\s*[<≤]\\s*${num}`).exec(s);
  if (r1) { const a = numVal(r1[1]), b = numVal(r1[2]); if (!isNaN(a) && !isNaN(b) && a >= b) n += 5; }
  const r2 = new RegExp(`^[a-zA-Z]\\s*[<≤]\\s*${num}\\s*(?:또는|,)\\s*[a-zA-Z]\\s*[>≥]\\s*${num}$`).exec(s);
  if (r2) { const a = numVal(r2[1]), b = numVal(r2[2]); if (!isNaN(a) && !isNaN(b) && a >= b) n += 5; }
  return n; }
const sameChoice = (a, b) => a.replace(/\s/g, '') === b.replace(/\s/g, '') || judgeBasic(a, b) === true || judgeBasic(b, a) === true || sameValue(a, b) === true || judgeWhy(a, b).ok === true || judgeWhy(a, b).why === 'form';
const PICK_MEMO = new Map();
// 정답 → { list:[보기], at:정답 자리 } / 못 만들면 null
export function pickOf(answer) {
  const key = String(answer ?? ''); if (PICK_MEMO.has(key)) return PICK_MEMO.get(key);
  let r = null; try { r = pickOf0(key); } catch (e) { r = null; }
  PICK_MEMO.set(key, r); return r;
}
// (2026.12.23) 숫자가 없는 짧은 글 답 → 고를 보기. 같은 묶음 안의 말을 보여 주므로 보기 차례는 늘 같음
const WORD_SETS = [['○', '×'], ['>', '<', '='], ['≥', '≤', '=', '>', '<'], ['유', '무'], ['양', '음', '없음'], ['유한소수', '무한소수'], ['유리수', '무리수'],
  ['예각', '직각', '둔각', '평각'], ['예각삼각형', '직각삼각형', '둔각삼각형'], ['이등변삼각형', '정삼각형', '직각삼각형', '직각이등변삼각형'],
  ['정사면체', '정육면체', '정팔면체', '정십이면체', '정이십면체'], ['원기둥', '원뿔', '원뿔대', '구', '반구'], ['현', '호', '할선', '부채꼴', '활꼴'],
  ['사다리꼴', '평행사변형', '직사각형', '마름모', '정사각형'], ['평균', '중앙값', '최빈값'], ['양의 상관관계', '음의 상관관계', '상관관계가 없다'],
  ['강한 양의 상관관계', '약한 양의 상관관계', '강한 음의 상관관계', '약한 음의 상관관계', '상관관계가 없다'],
  ['SSS 합동', 'SAS 합동', 'ASA 합동', 'RHA 합동', 'RHS 합동'], ['SSS 닮음', 'SAS 닮음', 'AA 닮음'], ['동위각', '엇각', '맞꼭지각'], ['위로 볼록', '아래로 볼록']];
const HAN_N = ['', '', '', '삼', '사', '오', '육', '칠', '팔', '구', '십', '십일', '십이', '십삼', '십사', '십오', '십육', '십칠', '십팔', '십구', '이십', '이십일', '이십이'];
function wordPick(answer) {
  if (/^[①-⑤]$/.test(String(answer ?? '').trim())) { const L = [...CIRC].slice(0, CIRC.indexOf(String(answer).trim()) < 3 ? 3 : 5); return { list: L, at: L.indexOf(String(answer).trim()) }; }   // 그림 보기 ①②③
  const raw = String(answer ?? '').trim(); if (!raw || raw.length > 60 || /풀이|참조|그림/.test(raw)) return null;
  const p = texToPlain(raw.replace(/\\bigcirc/g, '○')).replace(/\s+/g, ' ').replace(/^[oO◯]$/, '○').replace(/[.。]$/, '').trim(); if (!p || /\d/.test(p)) return null;
  const k = p.replace(/\s/g, ''); const st = WORD_SETS.find((w) => w.some((x) => x.replace(/\s/g, '') === k));
  if (st) return { list: [...st], at: st.findIndex((x) => x.replace(/\s/g, '') === k) };
  const m = /^(정?)([일이삼사오육칠팔구십]+)(각형|각기둥|각뿔대|각뿔)$/.exec(k); const n = m ? HAN_N.indexOf(m[2], 3) : -1;
  if (n >= 3 && n <= 20) { let h = n * 7; for (const c of k) h = (h * 31 + c.codePointAt(0)) % 9973; const lo = Math.max(3, n - (h % 5)); const list = [0, 1, 2, 3, 4].map((d) => m[1] + HAN_N[lo + d] + m[3]); return { list, at: n - lo }; }
  return null;
}
// 「옳은 것을 모두 골라라」 답 (1), (3) → 번호 묶음 5개 (있는 번호 안에서만, 겹치지 않게)
function numsPick(answer) {
  const p = texToPlain(String(answer ?? '')).replace(/\s+/g, ''); if (!/^\(\d\)(,\(\d\))*$/.test(p)) return null;
  const v = p.match(/\d/g).map(Number), N = Math.max(4, ...v); if (new Set(v).size !== v.length || v.some((x) => !x)) return null;
  const all = []; for (let b = 1; b < 1 << N; b++) { const a = []; for (let i = 0; i < N; i++) if (b >> i & 1) a.push(i + 1); if (Math.abs(a.length - v.length) <= 1) all.push(a.join()); }
  const me = [...v].sort((a, b) => a - b).join(); const rest = all.filter((x) => x !== me); let h = 17; for (const c of me) h = (h * 131 + c.codePointAt(0)) % 99991;
  const got = [me]; while (got.length < 5 && rest.length) { h = (h * 7919 + 13) % 99991; got.push(rest.splice(h % rest.length, 1)[0]); }
  got.sort((a, b) => a.length - b.length || (a < b ? -1 : 1)); return { list: got.map((x) => x.split(',').map((y) => `(${y})`).join(', ')), at: got.indexOf(me) };
}
const WORD_ALIAS = { '○': /^[oOㅇ0◯〇]$/, '×': /^[xXㄨ✕✖]$/ };
function pickOf0(answer) {
  const w = numsPick(answer) || wordPick(answer); if (w) return w;
  const p = plainOfAnswer(answer); if (!p || p.length > 70 || !/\d/.test(p)) return null;
  let h = 2166136261; for (const c of p) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  const rnd = () => { h = (h + 0x6D2B79F5) >>> 0; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ri = (n) => Math.floor(rnd() * n), shuf = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = ri(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const finish = (L) => { const v = L.map((x) => numVal(x)); const list = v.every((x) => !isNaN(x)) ? L.map((x, k) => [x, v[k]]).sort((a, b) => a[1] - b[1]).map((x) => x[0]) : shuf(L); return { list, at: list.indexOf(p) }; };
  // 수 하나(단위가 붙어도 됨): 정답이 어느 자리에나 올 수 있게 이웃한 수 5개
  const one = /^([a-zA-Z]\s*=\s*)?(-?)(\d+)((?:\.\d+)?)(\s*[가-힣a-zA-Z%°³²/^0-9]*)$/.exec(p);
  if (one && !/[\d/]/.test(one[5].replace(/\^[23]/g, '')) && !(one[5].startsWith('^')) && !/[xyabnk]/.test(one[5])) {
    const dec = one[4].length ? one[4].length - 1 : 0, u = Math.pow(10, dec), v = Math.round(+(one[2] + one[3] + one[4]) * u), unit = one[5];
    const abs = Math.abs(v); let step = 1; if (abs >= 1000 && abs % 100 === 0) step = 100; else if (abs >= 20 && abs % 10 === 0) step = 10; else if (abs >= 15 && abs % 5 === 0) step = 5; else if (abs >= 12 && abs % 2 === 0) step = 2;
    const limit = /사분면/.test(unit) ? 4 : /월/.test(unit) ? 12 : Infinity;
    let pos = ri(5); const lo0 = /[가-힣%°]|cm|km|kg|mm|mL/.test(unit) || abs > 20 ? 1 : 0;
    let vals = []; for (let k = 0; k < 5; k++) vals.push(abs + (k - pos) * step);
    while (vals[0] < lo0 && !vals.includes(v === 0 ? NaN : 0.5)) vals = vals.map((x) => x + step);
    if (!vals.includes(abs)) { vals = [0, 1, 2, 3, 4].map((k) => lo0 + k); if (!vals.includes(abs)) vals[4] = abs; }
    vals = vals.filter((x) => x <= limit);
    const sg = v < 0 ? -1 : 1; let out = vals.map((x) => x * sg);
    if (abs && abs <= 20 && !unit.trim() && (v < 0 || rnd() < 0.5)) { const oth = shuf(out.filter((x) => x && x !== v)); if (oth.length >= 3) { const [a, b, c] = oth; out = out.filter((x) => x !== b && x !== c).concat([-v, -a]); } }
    out = [...new Set(out)]; if (out.length < 4) return null;
    const fmt = (x) => `${one[1] || ''}${(x / u).toFixed(dec).replace(/^-0(\.0*)?$/, '0$1')}${unit}`;
    const L = out.map((x) => (x === v ? p : fmt(x))); if (new Set(L).size !== L.length) return null;
    return finish(L);
  }
  // 바꿀 자리 찾기
  const sites = [], exps = [];
  for (const m of p.matchAll(/\d+(?:\.\d+)?/g)) { const i = m.index, s = m[0], before = p.slice(0, i), after = p.slice(i + s.length);
    if (/_\(?$/.test(before)) continue; const isExp = /\^\(?-?$/.test(before);
    if (isExp && !/[\d)]\^\(?-?$/.test(before)) { exps.push({ i, s, t: 'n' }); continue; }
    if (/^\^\(?-?\d/.test(after)) continue;
    if (/^!/.test(after) || /^차/.test(after)) continue;
    if (/^0\d/.test(s)) continue;
    sites.push({ i, s, t: 'n' }); }
  for (const m of p.matchAll(/[+-]/g)) { if (/\^\(?[^)]*$/.test(p.slice(0, m.index)) && /\^\([^)]*$|\^$/.test(p.slice(0, m.index))) continue; sites.push({ i: m.index, s: m[0], t: 's' }); }
  for (const m of p.matchAll(/[<>≤≥]/g)) sites.push({ i: m.index, s: m[0], t: 'r' });
  if (!sites.some((x) => x.t === 'n')) sites.push(...exps);   // a^3 b^10 처럼 지수에만 수가 있는 답
  if (!sites.some((x) => x.t === 'n') && sites.length < 2) return null;
  const altsOf = (x) => {
    if (x.t === 's') return [x.s === '+' ? '-' : /(^|[=(,[;{<>≤≥]\s*|또는\s*|\([가-하]\)\s*|:\s*)$/.test(p.slice(0, x.i)) ? '' : '+'];
    if (x.t === 'r') return [{ '<': '≤', '≤': '<', '>': '≥', '≥': '>' }[x.s]];
    const d = (x.s.split('.')[1] || '').length, u = Math.pow(10, d), v = Math.round(+x.s * u); const st = v >= 20 && v % 10 === 0 ? 10 : v >= 15 && v % 5 === 0 ? 5 : 1;
    return shuf([1, -1, 2, -2, 3, -3, 4].map((k) => v + k * st).filter((y) => y > 0)).map((y) => (y / u).toFixed(d)); };
  const apply = (chg) => { let o = p; [...chg].sort((a, b) => b[0].i - a[0].i).forEach(([x, r]) => { o = o.slice(0, x.i) + r + o.slice(x.i + x.s.length); }); return o; };
  const odd0 = oddForms(p), pv = numVal(p), prob = /^\(?\d+\)?\/\(?\d+\)?$/.test(p) && pv > 0 && pv < 1;
  const good = (c) => { if (oddForms(c) > odd0 || sameChoice(p, c) || judgeWhy(answer, c).ok === true || judgeWhy(answer, c).why === 'form') return false; if (prob) { const v = numVal(c); if (!(v > 0 && v < 1)) return false; } return true; };
  const add = (L, c) => { if (good(c) && !L.some((x) => sameChoice(x, c))) { L.push(c); return true; } return false; };
  let best = [p];
  if (sites.length >= 2) for (let t = 0; t < 40 && best.length < 5; t++) {
    const [A, B] = shuf(sites); const a = altsOf(A), b = altsOf(B); const L = [p];
    if (!add(L, apply([[A, a[0]]])) || !add(L, apply([[B, b[0]]])) || !add(L, apply([[A, a[0]], [B, b[0]]]))) continue;
    for (const [x, al, y, be] of shuf([[A, a, B, b], [B, b, A, a]])) { if (L.length >= 5) break; for (const z of al.slice(1)) if (add(L, apply(rnd() < 0.5 ? [[x, z]] : [[x, z], [y, be[0]]]))) break; }
    if (L.length < 5) for (const C of shuf(sites.filter((x) => x !== A && x !== B))) { if (add(L, apply([[C, altsOf(C)[0]], [A, a[0]]]))) break; }
    if (L.length > best.length) best = L;
  }
  for (let t = 0; t < 60 && best.length < 5; t++) { const x = sites[ri(sites.length)]; const al = altsOf(x); add(best, apply([[x, al[ri(al.length)]]])); }
  return best.length >= 4 ? finish(best) : null;
}
// 고른 보기로 낸 답이면 맞고 틀림이 바로 정해짐(선생님 확인 필요 없음)
function judgePick(a, g) { const k = pickOf(a); const t = String(g ?? '').trim(); if (k) { let j = k.list.indexOf(t); if (j < 0) j = k.list.findIndex((x) => (WORD_ALIAS[x] && WORD_ALIAS[x].test(t)) || (!/\d/.test(x) && x.replace(/\s/g, '') === t.replace(/[\s.]/g, ''))); if (j >= 0) return { ok: j === k.at, why: '' }; } return judgeWhy(a, g); }
export function pickFormOf(answer) { const k = pickOf(answer); return k ? 'B' + JSON.stringify(k.list) : ''; }

// 「바로 앞 글자가 bad 이면 안 됨」을 직접 확인 — 예전 문법(?<!)은 구형 아이폰(16.3 이하)에서 이 파일 전체가 안 열려서 바꿈 (2026.12.19)
function lbAll(s, re, bad) {
  const out = []; let m; re.lastIndex = 0;
  while ((m = re.exec(s))) {
    if (m.index > 0 && bad.test(s[m.index - 1])) { re.lastIndex = m.index + 1; continue; }
    out.push(m); if (!m[0]) re.lastIndex++;
  }
  return out;
}
function lbReplace(s, re, bad, fn) {
  let o = '', at = 0;
  for (const m of lbAll(String(s), re, bad)) { o += s.slice(at, m.index) + fn(m); at = m.index + m[0].length; }
  return o + s.slice(at);
}
