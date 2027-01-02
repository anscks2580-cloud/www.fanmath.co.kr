// ══ 월말 학습 보고서 집계 (학원 자체 기준) ══
// 입력: 한 달치 dailyTests(시험지, items=[{n,type,natRate}]) + dailyTestResults(학생별 wrong[])
// 출력: 학생 한 명의 보고서 데이터(studentReports 문서 형태). 화면(report.html)과 생성기(admin)가 같이 씀.
// 판단 기준은 전부 CRITERIA 한 곳에 — 관리자 설정으로 옮길 때 이 값만 바꾸면 됨.

export const CRITERIA = {
  // 정답률 → 등급
  gradeBands: [[90, 1], [80, 2], [60, 3], [50, 4], [0, 5]],
  // 전국 정답률 → 난이도 1(하)~5(최상). 전국 정답률 없으면 기본 3
  diffBands: [[90, 1], [80, 2], [70, 3], [60, 4], [0, 5]],
  diffDefault: 3,
  diffLabel: { 1: '하', 2: '중하', 3: '중', 4: '상', 5: '최상' },
  // 유형 판정: 그 유형을 minItems문항 이상 풀었을 때만
  strongPct: 90, weakPct: 70, minItems: 2,
  topN: 3,
  // 등급 점수 = 기본 점수 + 가산점, 100점까지 (2027.01). 가산점 합계에는 상한이 없고, 아래 자동 값은 기본값 — 선생님·관리자가 학생별로 고칠 수 있음(report-bonus.js)
  //   기본 점수: 테스트 정답률 70% + 숙제·교재 정답률 30%. 한쪽이 10문항 미만이면 전체 정답률
  testWeight: 0.7, minPart: 10, fewItems: 20,
};
// 이 달부터는 선생님 포털 일일테스트를 빼고 HCS 채점 결과만 씀 (12월분까지는 둘 다)
export const HCS_ONLY_FROM = '2027-01';
// HCS 교재 직접 채점에 날짜(marksAt)를 남긴 것은 2027.01.01부터. 선생님들이 HCS를 2026.12.09부터 썼으므로 날짜 없는 채점은 이 달 것으로 봄
export const UNDATED_MONTH = '2026-12';
export const branchOf = (b) => /산본/.test(String(b || '')) ? '산본관' : /평촌/.test(String(b || '')) ? '평촌관' : '';

export const gradeOf = (pct) => (CRITERIA.gradeBands.find(([min]) => pct >= min) || [0, 5])[1];
export const diffOf = (natRate) => natRate == null ? CRITERIA.diffDefault : (CRITERIA.diffBands.find(([min]) => natRate >= min) || [0, 5])[1];
const pctOf = (c, t) => t ? Math.round(c / t * 100) : null;

// ── 유형명 → 단원명 (키워드 우선순위 순서대로 첫 일치). 없으면 시험지 범위(range) 또는 '기타' ──
export const UNIT_RULES = [
  // 중3-2 원
  ['접선과 현이 이루는 각', '원주각의 활용'],
  ['원주각', '원주각'], ['원에 내접하는', '원주각'], ['내접하기 위한', '원주각'],
  ['현의 수직이등분선', '원과 직선'], ['현의 길이', '원과 직선'], ['접선', '원과 직선'], ['내접원', '원과 직선'], ['외접하는 사각형', '원과 직선'],
  // 중3-2 삼각비
  ['삼각비', '삼각비'], ['삼각형의 높이', '삼각비의 활용'], ['삼각형의 넓이', '삼각비의 활용'], ['사각형의 넓이', '삼각비의 활용'],
  // 중3-2 통계
  ['대푯값', '대푯값과 산포도'], ['산포도', '대푯값과 산포도'], ['평균', '대푯값과 산포도'], ['분산', '대푯값과 산포도'], ['표준편차', '대푯값과 산포도'],
  ['산점도', '상관관계'], ['상관관계', '상관관계'],
  // 중3-1
  ['제곱근', '제곱근과 실수'], ['무리수', '제곱근과 실수'], ['근호', '근호를 포함한 식의 계산'],
  ['곱셈 공식', '다항식의 곱셈'], ['인수분해', '인수분해'], ['이차방정식', '이차방정식'], ['이차함수', '이차함수'],
  // 중2
  ['유리수와 순환소수', '유리수와 순환소수'], ['순환소수', '유리수와 순환소수'], ['지수법칙', '식의 계산'], ['단항식', '식의 계산'], ['다항식', '식의 계산'],
  ['일차부등식', '일차부등식'], ['연립', '연립방정식'], ['일차함수', '일차함수'],
  ['이등변삼각형', '삼각형의 성질'], ['직각삼각형의 합동', '삼각형의 성질'], ['외심', '삼각형의 성질'], ['내심', '삼각형의 성질'],
  ['평행사변형', '사각형의 성질'], ['직사각형', '사각형의 성질'], ['마름모', '사각형의 성질'], ['등변사다리꼴', '사각형의 성질'],
  ['닮음', '도형의 닮음'], ['피타고라스', '피타고라스 정리'], ['경우의 수', '경우의 수'], ['확률', '확률'],
  // 중1
  ['소인수분해', '소인수분해'], ['최대공약수', '최대공약수와 최소공배수'], ['최소공배수', '최대공약수와 최소공배수'],
  ['정수와 유리수', '정수와 유리수'], ['문자의 사용', '문자와 식'], ['일차식', '문자와 식'], ['일차방정식', '일차방정식'],
  ['좌표평면', '좌표평면과 그래프'], ['정비례', '정비례와 반비례'], ['반비례', '정비례와 반비례'],
  ['작도', '기본 도형'], ['위치 관계', '기본 도형'], ['평행선', '기본 도형'], ['다각형', '평면도형'], ['부채꼴', '평면도형'],
  ['다면체', '입체도형'], ['회전체', '입체도형'], ['겉넓이', '입체도형'], ['부피', '입체도형'],
  ['줄기와 잎', '자료의 정리와 해석'], ['도수분포', '자료의 정리와 해석'], ['히스토그램', '자료의 정리와 해석'], ['상대도수', '자료의 정리와 해석'],
];
export function unitOf(type, fallback) {
  const t = String(type || '');
  for (const [kw, unit] of UNIT_RULES) if (t.includes(kw)) return unit;
  return fallback || '기타';
}

// ── 보고서 「단원」 칸 이름: 교과서 큰 단원으로 모음. 문항 단원 → 유형명 → 시험 범위 → 제목 순으로 찾고, 없으면 '기타'(시험지 제목은 단원으로 쓰지 않음) ──
const BIG_UNITS = [
  [/순환소수|유한소수|소수점 아래/, '유리수와 순환소수'], [/제곱근표|분모의 유리화|근호를 포함한|근호가 있는 식|제곱근의 (덧셈|곱셈|나눗셈|계산)/, '근호를 포함한 식의 계산'], [/제곱근|무리수|실수|√/, '제곱근과 실수'],
  [/이차방정식/, '이차방정식'], [/이차함수/, '이차함수'], [/인수분해(?<!소인수분해)|공통인수|완전제곱식/, '인수분해'], [/곱셈 공식|^다항식의 곱셈$|전개식/, '다항식의 곱셈'],
  [/피타고라스|직각삼각형이 되기|각의 크기에 따른 삼각형|삼각형의 변의 길이 구하기|반원|이등변삼각형의 높이/, '피타고라스 정리'], [/닮음|닮은|무게중심|평행선 사이의|평행선과 선분의 길이의 비|중점을 연결|[내외]각의 이등분선/, '도형의 닮음'], [/경우의 수|확률|자연수의 개수|삼각형의 개수|명중률/, '경우의 수와 확률'],
  [/부등식/, '일차부등식'], [/연립/, '연립방정식'], [/정비례|반비례/, '정비례와 반비례'], [/일차함수|^함수|함숫값|y=ax/, '일차함수'],
  [/지수법칙|단항식|식의 계산|^다항식의 (계산|곱셈과|덧셈)|이차식의/, '단항식과 다항식의 계산'],
  [/삼각비|sin|cos|tan/, '삼각비'], [/원주각|접선|내접하는 사각형|현의 (길이|수직)/, '원의 성질'], [/대푯값|산포도|분산|표준편차|산점도|상관관계/, '통계'],
  [/^(평행사변형|여러 가지 사각형)|사각형의 성질|마름모|등변사다리꼴/, '사각형의 성질'], [/이등변삼각형|외심|내심|내접원|삼각형의 성질|직각삼각형의 합동/, '삼각형의 성질'],
  [/\(소수\)|소수의 나눗셈|몫을 소수로|몫의 소수점|몫을 어림/, '소수의 나눗셈'], [/\((분수|대분수)\)|분수의 나눗셈|몫을 분수로/, '분수의 나눗셈'], [/비례식|비례배분/, '비례식과 비례배분'], [/비와 비율|백분율|비율/, '비와 비율'],
  [/각기둥과|각기둥의 (전개도|구성)/, '각기둥과 각뿔'], [/직육면체의 (부피|겉넓이)/, '직육면체의 부피와 겉넓이'], [/띠그래프|원그래프|여러 가지 그래프/, '여러 가지 그래프'],
  [/소인수|공약수|공배수|약수|배수|서로소|소수와 합성수|거듭제곱으로|제곱인 수|분수를 자연수로|자연수(를|로) 나누기/, '소인수분해'], [/문자|식의 값|일차식|동류항|다항식/, '문자와 식'], [/방정식|등식/, '일차방정식'],
  [/정수|유리수|절댓값|부호|부등호|혼합 계산|수직선|거듭제곱/, '정수와 유리수'], [/좌표|사분면/, '좌표평면과 그래프'], [/작도|합동/, '작도와 합동'],
  [/줄기와 잎|도수|히스토그램|자료의 정리/, '자료의 정리와 해석'], [/다면체|회전체|겉넓이|부피|입체도형/, '입체도형'], [/다각형|부채꼴|평면도형|원과/, '평면도형'], [/위치 관계|동위각|엇각|평행선|기본 도형|점, 선, 면|반직선|점과 직선/, '기본 도형'],
];
const UNIT_NAMES = new Set(BIG_UNITS.map((x) => x[1]).concat(['공간과 입체', '원의 넓이', '원기둥, 원뿔, 구']));
export function bigUnit(...names) {
  for (const n of names) {
    const s = String(n || '').trim(); if (!s) continue;
    if (UNIT_NAMES.has(s)) return s;
    const hit = BIG_UNITS.find(([re]) => re.test(s)); if (hit) return hit[1];
  }
  return '기타';
}

// 날짜 → 그 달의 몇째 주 (월요일 시작)
function weekIndex(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  const first = new Date(d.getFullYear(), d.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7; // 월=0
  return Math.floor((d.getDate() - 1 + offset) / 7) + 1;
}

// ── 집계에 쓰는 기록인지 ──
// HCS 출제분(source 'worksheet')은 채점을 끝낸 것만. 오답 시험지·다시 출제(retakeOf)는 같은 문제를 또 푼 것이라 정답률에서 뺌(가산점에만 씀)
const isHcs = (r) => r.source === 'worksheet';
const isTest = (r, t) => !isHcs(r) || (r.mode || t.mode) === 'class';   // 포털 일일테스트 · HCS 수업 테스트 = 테스트, 나머지 = 숙제
const sizeOf = (r, t) => t.questionCount || r.total || 0;
// 채점에 넣는 문항의 정오. 「확인 필요」(자동 채점이 판정하지 못한 주관식)는 맞음·틀림 어느 쪽으로도 세지 않음
function marksOf(r, t) {
  const wrong = new Set(r.wrong || []), rv = new Set(r.needReview || []), out = [];
  for (let n = 1; n <= sizeOf(r, t); n++) if (!rv.has(n)) out.push([n, !wrong.has(n)]);
  return out;
}
// 학생 한 명의 기록 중 쓸 것만. 같은 날 같은 시험을 포털과 HCS 양쪽에 넣은 것(문항 수·틀린 번호가 똑같음)은 HCS 것만 남김
function pickUsable(results, testById) {
  const ok = results.filter((r) => !r.absent && testById[r.testId] && !(isHcs(r) && !r.graded) && !r.retakeOf && !testById[r.testId].retakeOf);
  const sig = (r) => `${r.date || testById[r.testId].date}|${sizeOf(r, testById[r.testId])}|${[...(r.wrong || [])].sort((a, b) => a - b).join(',')}`;
  const hcs = new Set(ok.filter((r) => isHcs(r) && (r.wrong || []).length).map(sig));
  return ok.filter((r) => isHcs(r) || !(r.wrong || []).length || !hcs.has(sig(r)));
}
// HCS 교재 직접 채점(bookMarks) 중 그 달에 채점한 것. marksAt[문항id] = '날짜|난이도|단원|유형'
// 날짜 없는 채점은 UNDATED_MONTH 에만 넣음(date 빈칸 — 주별 추이·성장 비교에는 쓰지 않음). info[문항id] = { diff, unit, type } 는 관리자 화면이 문제 파일에서 채워 줌
function bookItems(books, month, skip) {
  const out = [];
  (books || []).forEach((b) => Object.entries(b.marksAt || {}).forEach(([pid, v]) => {
    const m = (b.marks || {})[pid]; if ((m !== 'o' && m !== 'x') || skip.has(pid)) return;
    const [date, diff, unit, ...type] = String(v).split('|');
    if (date.slice(0, 7) === month) out.push({ book: b.book || '교재', date, diff: Number(diff) || CRITERIA.diffDefault, unit: unit || b.book || '기타', type: type.join('|'), ok: m === 'o' });
  }));
  if (month === UNDATED_MONTH) (books || []).forEach((b) => Object.entries(b.marks || {}).forEach(([pid, m]) => {
    if ((m !== 'o' && m !== 'x') || skip.has(pid) || (b.marksAt || {})[pid]) return;
    const f = (b.info || {})[pid] || {};
    out.push({ book: b.book || '교재', date: '', diff: Number(f.diff) || CRITERIA.diffDefault, unit: f.unit || b.book || '기타', type: f.type || '', ok: m === 'o' });
  }));
  return out;
}

// 가산점을 넣은 종합 점수 · 등급
export function scoreWith(s, items) {
  const bonus = Math.round((items || []).reduce((a, b) => a + (Number(b.point) || 0), 0) * 10) / 10;
  const score = s.base == null ? null : Math.min(100, Math.round((s.base + bonus) * 10) / 10);
  return { bonus, score, gradeBand: score == null ? null : gradeOf(score) };
}
// 다시 집계할 때: 손으로 고친 가산점은 그대로 두고 새 기본 점수에 더함
export function keepBonus(rep, prev) {
  const p = prev && prev.summary;
  if (!p || !p.bonusEdited || rep.summary.base == null) return rep;
  const items = p.bonusItems || [];
  return { ...rep, summary: { ...rep.summary, bonusItems: items, bonusEdited: true, ...scoreWith(rep.summary, items) } };
}

// ── 가산점 기본값 (빼는 점수는 없음) ──
export function bonusOf({ hard, rows, hwAssigned, hwDone, testCount, absent, retake }) {
  const out = [];
  // ① 심화 도전 3점: 「상」 이상 5문항 이상
  const hp = pctOf(hard.correct, hard.total);
  if (hard.total >= 5 && hp >= 40) out.push({ name: '심화 도전', point: hp >= 60 ? 3 : 2, why: `상 이상 난이도 ${hard.total}문항 중 ${hard.correct}문항 정답` });
  // ② 성장 3점: 날짜순으로 앞 절반과 뒤 절반 비교 (각 10문항 이상)
  const sum = (l) => l.reduce((a, r) => ({ t: a.t + r.total, c: a.c + r.correct }), { t: 0, c: 0 });
  const k = Math.floor(rows.length / 2), A = sum(rows.slice(0, k)), B = sum(rows.slice(k));
  if (A.t >= 10 && B.t >= 10) {
    const a = pctOf(A.c, A.t), b = pctOf(B.c, B.t);
    if (b - a >= 5) out.push({ name: '성장', point: b - a >= 10 ? 3 : 2, why: `앞부분 ${a}% → 뒷부분 ${b}%` });
    else if (a >= 90 && b >= 90) out.push({ name: '꾸준함', point: 2, why: '한 달 내내 정답률 90% 이상' });
  }
  // ③ 성실 2점: 숙제 제출률 (숙제가 3건 미만이면 테스트 빠짐없이 응시)
  if (hwAssigned >= 3) { const p = pctOf(hwDone, hwAssigned); if (p >= 80) out.push({ name: '성실', point: p >= 90 ? 2 : 1, why: `숙제 ${hwAssigned}건 중 ${hwDone}건 완료` }); }
  else if (testCount >= 3 && !absent) out.push({ name: '성실', point: 2, why: `테스트 ${testCount}회 빠짐없이 응시` });
  // ④ 오답 극복 2점: 오답 학습지를 다시 푼 결과 (3문항 이상)
  const rp = pctOf(retake.correct, retake.total);
  if (retake.total >= 3 && rp >= 60) out.push({ name: '오답 극복', point: rp >= 80 ? 2 : 1, why: `다시 푼 오답 ${retake.total}문항 중 ${retake.correct}문항 해결` });
  return out;
}

// ── 핵심: 학생 한 명 집계 ──
// tests: [{id,date,title,range,questionCount,items}], results: 그 학생의 [{testId,wrong,absent,total}], books: 그 학생의 bookMarks, classResults: 같은 반 학생들의 results
export function buildStudentReport({ student, month, tests, results, classResults, books }) {
  const testById = Object.fromEntries(tests.map((t) => [t.id, t]));
  const mine = pickUsable(results, testById);
  const acc = { total: 0, correct: 0, diffSum: 0 }, part = { test: { total: 0, correct: 0 }, hw: { total: 0, correct: 0 } }, hard = { total: 0, correct: 0 };
  const weeks = {}, units = {}, types = {}, diffs = {};
  const bump = (bag, key, ok, extra) => { const b = bag[key] || (bag[key] = { total: 0, correct: 0, ...extra }); b.total++; if (ok) b.correct++; };
  const add = ({ date, unit, type, diff, natRate, ok, kind }) => {
    acc.total++; if (ok) acc.correct++; acc.diffSum += diff;
    part[kind].total++; if (ok) part[kind].correct++;
    if (diff >= 4) { hard.total++; if (ok) hard.correct++; }
    if (date) bump(weeks, weekIndex(date), ok, { week: weekIndex(date) });
    bump(units, unit, ok, { name: unit });
    if (type) bump(types, type, ok, { name: type, unit, natRate, diff });
    bump(diffs, diff, ok, { diff });
  };
  const testRows = [], graded = new Set();
  let testCount = 0, hwCount = 0;

  mine.forEach((r) => {
    const t = testById[r.testId], kind = isTest(r, t) ? 'test' : 'hw';
    kind === 'test' ? testCount++ : hwCount++;
    const itemMap = Object.fromEntries((t.items || []).map((it) => [it.n, it]));
    (t.problemIds || []).forEach((pid) => graded.add(pid));
    let tc = 0; const ms = marksOf(r, t);
    ms.forEach(([n, ok]) => {
      if (ok) tc++;
      const it = itemMap[n], type = it?.type || '', natRate = it?.natRate ?? null;
      const diff = Number(it?.diff) || diffOf(natRate);                 // 붙어 있는 난이도가 있으면 그걸 우선
      const unit = bigUnit(it?.unit, type, t.range, t.title);   // 단원도 마찬가지, 없으면 유형명→범위→제목
      add({ date: t.date, unit, type, diff, natRate, ok, kind });
    });
    testRows.push({ testId: t.id, date: t.date, title: t.title || '', range: t.range || '', kind, total: ms.length, correct: tc, pct: pctOf(tc, ms.length) });
  });
  // 교재 직접 채점 — 숙제 채점 결과에 이미 들어간 문제는 빼고, 교재·날짜별 한 줄
  const bk = {}; let bookTotal = 0;
  bookItems(books, month, graded).forEach((x) => {
    bookTotal++; add({ ...x, unit: bigUnit(x.unit, x.type, x.book), natRate: null, kind: 'hw' });
    const k = `${x.date}|${x.book}`, b = bk[k] || (bk[k] = { testId: '', date: x.date, title: x.book, range: '', kind: 'book', total: 0, correct: 0 });
    b.total++; if (x.ok) b.correct++;
  });
  Object.values(bk).forEach((b) => testRows.push({ ...b, pct: pctOf(b.correct, b.total) }));
  testRows.sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));   // 날짜 없는 교재 채점은 맨 아래

  const fin = (bag, sortFn) => Object.values(bag).map((b) => ({ ...b, pct: pctOf(b.correct, b.total) })).sort(sortFn);
  const typeList = fin(types, (a, b) => b.total - a.total);
  const eligible = typeList.filter((x) => x.total >= CRITERIA.minItems);
  let strong = eligible.filter((x) => x.pct >= CRITERIA.strongPct).sort((a, b) => b.pct - a.pct || b.total - a.total).slice(0, CRITERIA.topN);
  let weak = eligible.filter((x) => x.pct < CRITERIA.weakPct).sort((a, b) => a.pct - b.pct || b.total - a.total).slice(0, CRITERIA.topN);
  // 유형 단위로 판정할 게 없으면(유형당 1문항뿐이거나 유형 없는 시험지) 단원 단위로 대신
  const unitList = fin(units, (a, b) => b.total - a.total).filter((u) => u.total >= 3);
  let basis = 'type';
  if (!strong.length && !weak.length && unitList.length) {
    basis = 'unit';
    strong = unitList.filter((x) => x.pct >= CRITERIA.strongPct).sort((a, b) => b.pct - a.pct || b.total - a.total).slice(0, CRITERIA.topN);
    weak = unitList.filter((x) => x.pct < CRITERIA.weakPct).sort((a, b) => a.pct - b.pct || b.total - a.total).slice(0, CRITERIA.topN);
  }
  const pct = pctOf(acc.correct, acc.total);

  // ── 등급 점수 ──
  const endDay = `${month}-31`;
  const hw = results.filter((r) => isHcs(r) && testById[r.testId] && !isTest(r, testById[r.testId]) && !r.absent && !r.retakeOf && !testById[r.testId].retakeOf);
  const done = (r) => !!(r.graded || r.submitted);
  const hwDue = hw.filter((r) => done(r) || !r.dueDate || r.dueDate <= endDay);   // 기한이 다음 달인 숙제는 아직 안 냈어도 미제출로 보지 않음
  const retake = { total: 0, correct: 0 };
  results.filter((r) => testById[r.testId] && (r.retakeOf || testById[r.testId].retakeOf) && r.graded && !r.absent).forEach((r) => marksOf(r, testById[r.testId]).forEach(([, ok]) => { retake.total++; if (ok) retake.correct++; }));
  const absent = results.filter((r) => r.absent && testById[r.testId]).length;
  const both = part.test.total >= CRITERIA.minPart && part.hw.total >= CRITERIA.minPart;
  const base = !acc.total ? null : both
    ? Math.round(100 * (CRITERIA.testWeight * part.test.correct / part.test.total + (1 - CRITERIA.testWeight) * part.hw.correct / part.hw.total))
    : pct;
  const bonusItems = acc.total ? bonusOf({ hard, rows: testRows.filter((r) => r.date), hwAssigned: hwDue.length, hwDone: hwDue.filter(done).length, testCount, absent, retake }) : [];
  const { bonus, score, gradeBand } = scoreWith({ base }, bonusItems);

  // 반 평균 (같은 반 학생들의 전체 정답률 평균)
  let classAvg = null;
  if (classResults && classResults.length) {
    const per = {};
    classResults.forEach((r) => (per[r.studentId] = per[r.studentId] || []).push(r));
    const vals = Object.values(per).map((l) => {
      let t = 0, c = 0; pickUsable(l, testById).forEach((r) => marksOf(r, testById[r.testId]).forEach(([, ok]) => { t++; if (ok) c++; }));
      return t ? c / t * 100 : null;
    }).filter((v) => v != null);
    if (vals.length > 1) classAvg = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);   // 혼자뿐이면 평균이 아니라 본인 점수라 뺌
  }

  return {
    studentId: student.id, studentName: student.name || '', grade: student.grade || '', classGroup: student.classGroup || '', branch: branchOf(student.branch),
    month,
    summary: {
      tests: mine.length, testCount, hwCount, bookTotal, total: acc.total, correct: acc.correct, pct,
      testPct: pctOf(part.test.correct, part.test.total), testTotal: part.test.total,
      hwPct: pctOf(part.hw.correct, part.hw.total), hwTotal: part.hw.total,
      base, weighted: both, bonus, bonusItems, bonusAuto: bonusItems, bonusEdited: false, score, few: acc.total < CRITERIA.fewItems,
      gradeBand,
      avgDiff: acc.total ? Math.round(acc.diffSum / acc.total * 10) / 10 : null,
      classAvgPct: classAvg,
      absent,
    },
    tests: testRows,
    weekly: fin(weeks, (a, b) => a.week - b.week),
    units: fin(units, (a, b) => b.total - a.total),
    types: typeList,
    diffs: fin(diffs, (a, b) => a.diff - b.diff),
    strong, weak, strongWeakBasis: basis,
    comment: '',
    // Firestore는 배열 안의 배열을 못 넣으므로 문자열로 보관
    criteria: { gradeBands: CRITERIA.gradeBands.map((b) => b.join(':')).join(','), diffBands: CRITERIA.diffBands.map((b) => b.join(':')).join(',') },
  };
}

// ── 그 달 보고서 전부 만들기 — 관리자 버튼(admin/js/studyreport.js)과 새벽 자동 생성(songmath-functions officeTodo.js)이 같이 씀 ──
// students: 대상 학생(초·중등, 과외 제외), books: bookMarks 문서들. 반 평균은 같은 관 · 같은 반끼리만
export function buildAll({ month, tests: allTests, results: allResults, students, books }) {
  const tests = month >= HCS_ONLY_FROM ? allTests.filter((t) => t.source === 'worksheet') : allTests;
  const testById = Object.fromEntries(tests.map((t) => [t.id, t]));
  const results = allResults.filter((r) => testById[r.testId]);
  const stu = Object.fromEntries(students.map((s) => [s.id, s]));
  const group = (list, key) => list.reduce((o, x) => { const k = key(x); (o[k] = o[k] || []).push(x); return o; }, {});
  const clsKey = (sid, cls) => `${branchOf((stu[sid] || {}).branch)}|${cls}`;
  const byStudent = group(results, (r) => r.studentId);
  const byClass = group(results.filter((r) => stu[r.studentId]), (r) => clsKey(r.studentId, r.classGroup || ''));
  const byBook = group((books || []).filter((b) => b.studentId), (b) => b.studentId);
  const hasBook = (sid) => bookItems(byBook[sid], month, new Set()).length > 0;
  return students.filter((s) => byStudent[s.id] || hasBook(s.id)).map((s) => {
    const mine = byStudent[s.id] || [];
    const last = mine.filter((r) => r.classGroup).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))[0];
    const cls = (last && last.classGroup) || s.classGroup || '';
    const rep = buildStudentReport({ student: { ...s, classGroup: cls }, month, tests, results: mine, classResults: byClass[clsKey(s.id, cls)] || [], books: byBook[s.id] });
    const t0 = mine.length ? testById[mine[0].testId] : null;
    return { student: s, rep: { ...rep, teacherUid: s.teacherUid || (t0 && t0.teacherUid) || '', teacherName: s.teacherName || (t0 && t0.teacherName) || '' } };
  });
}

// 푼 횟수 문구: 「테스트 4회 · 숙제 6회」
export function countText(s) {
  if (s.testCount == null) return `일일테스트 ${s.tests ?? 0}회`;   // 예전 보고서
  return [s.testCount ? `테스트 ${s.testCount}회` : '', s.hwCount ? `숙제 ${s.hwCount}회` : '', s.bookTotal ? `교재 ${s.bookTotal}문항` : ''].filter(Boolean).join(' · ') || '기록 없음';
}

// ── 선생님 의견 초안 (규칙 기반). 선생님이 검수하며 고침 ──
export function draftComment(rep) {
  const s = rep.summary, given = rep.studentName.replace(/^[가-힣]/, '') || rep.studentName; // 성 빼고 이름
  const code = given.charCodeAt(given.length - 1) - 0xAC00, name = code >= 0 && code < 11172 && code % 28 ? given + '이' : given;   // 받침 있으면 「민준이는」, 없으면 「은서는」
  if (!s.total) return `${rep.studentName} 학생은 이번 달 채점된 기록이 없어 집계되지 않았습니다.`;
  const parts = [];
  parts.push(`${name}는 이번 달 ${countText(s)}, 총 ${s.total}문항을 풀어 정답률 ${s.pct}%를 기록했습니다.`);   // 점수·등급은 가산점을 고치면 바뀌므로 의견에는 적지 않음
  if (s.classAvgPct != null) {
    const d = s.pct - s.classAvgPct;
    parts.push(d >= 5 ? `반 평균(${s.classAvgPct}%)보다 높은 정답률로 안정적인 흐름을 보였습니다.` : d <= -5 ? `반 평균(${s.classAvgPct}%)에는 다소 못 미쳐 보완이 필요합니다.` : `반 평균(${s.classAvgPct}%)과 비슷한 수준을 유지했습니다.`);
  }
  const w = rep.weekly.filter((x) => x.pct != null);
  if (w.length >= 2) {
    const d = w[w.length - 1].pct - w[0].pct;
    if (d >= 8) parts.push(`월초보다 월말 정답률이 ${d}점 올라 성장 흐름이 분명합니다.`);
    else if (d <= -8) parts.push(`월말로 갈수록 정답률이 ${-d}점 내려가 집중도 점검이 필요합니다.`);
  }
  if (rep.strong.length) parts.push(`'${rep.strong.map((x) => x.name).join("', '")}' 유형은 안정적으로 해결했습니다.`);
  if (rep.weak.length) parts.push(`반면 '${rep.weak.map((x) => x.name).join("', '")}' 유형은 정답률이 낮아 다음 달 클리닉에서 집중 보완하겠습니다.`);
  else parts.push(`특별히 취약한 유형 없이 고르게 해결하고 있어 다음 달에는 난이도를 한 단계 높여 가겠습니다.`);
  return parts.join(' ');
}
