// ═══════════════════════════════════════════════════════════
// 숙제(homeworkLogs) ↔ HCS 시험지(sheetTasks) 짝짓기 (2027.01.01) — app.html · mypage.html · parent.html 공용
//   저장된 자료는 바꾸지 않고 화면에서만 계산함
//   · hwAuto  : 연결된 시험지를 다 냈는지 → 숙제를 「완료」로 볼지
//   · hwCounts: 숙제 문제 수에서 연결된 시험지가 두 번 세어지지 않게
//   tasks: 그 학생의 sheetTasks 배열(전부) / res: hwStatus 문서(선생님·관리부가 매긴 결과, 없으면 null)
// ═══════════════════════════════════════════════════════════
const arr = (v) => (Array.isArray(v) ? v : []);

// 이 숙제로 나간 시험지: 숙제에 적힌 것(h.sheets) + 시험지 쪽에 숙제 번호(logId)가 적힌 것
//   need: 내야 하는 시험지 번호, got: 그 가운데 이 학생에게 실제로 있는 것
function linkOf(h, tasks) {
  const need = new Set(arr(h.sheets).map((s) => s && s.testId).filter(Boolean));
  arr(tasks).forEach((t) => { if (t.logId && t.logId === h.id && t.testId) need.add(t.testId); });
  const got = new Map(); arr(tasks).forEach((t) => { if (need.has(t.testId)) got.set(t.testId, t); });
  return { need: [...need], got };
}
// 교재 숙제 줄이 앱 시험지로도 나간 것인지 (appBooks: 이 숙제로 만든 앱 숙제) → 그 시험지 번호
const bookTest = (h, b) => { const a = arr(h.appBooks).find((x) => x && x.testId && x.bookId === b.bookId && x.range === b.range); return a ? a.testId : ''; };
// 시험지를 연결할 때 저절로 적힌 줄인지 (「HCS 시험지 「이름」 11문제」, 「이름 (11문제)」)
const autoLine = (h, x) => /^HCS 시험지 「.*」 \d+문제$/.test(x) || arr(h.sheets).some((s) => s && s.title && x === `${s.title} (${s.count || 0}문제)`);

// 시험지 말고 다른 할 일(앱 시험지로 안 나간 교재 · 글로 쓴 숙제)이 있는지
export function hwOther(h) {
  const ids = new Set(arr(h.sheets).map((s) => s && s.testId));
  if (arr(h.books).some((b) => !ids.has(bookTest(h, b) || null))) return true;
  const memo = 'memo' in h ? h.memo : h.content;
  return String(memo || '').split(/\n+/).map((x) => x.trim()).filter(Boolean).some((x) => !autoLine(h, x));
}

// 선생님·관리부가 매긴 결과: 'o' 모두 완료 / 'x' 부분완료·미완료가 있음 / '' 아직 (덜 매긴 것 포함)
export function hwResultOf(res) {
  const items = arr(res && res.items).filter(Boolean);
  if (items.some((i) => i.s && i.s !== 'o')) return 'x';
  return items.length && items.every((i) => i.s === 'o') ? 'o' : '';
}

// 숙제 한 건의 상태 → { done 완료로 볼지, sent 연결된 시험지를 다 냈는지, by 누가 정했는지('teacher'|'sheet'|''), at 낸 시각 }
export function hwAuto(h, tasks, res) {
  const { need, got } = linkOf(h, tasks);
  const sent = need.length > 0 && need.every((id) => got.get(id) && got.get(id).submitted === true);
  const ms = (t) => (!t ? 0 : t.toDate ? t.toDate().getTime() : new Date(t).getTime() || 0);
  const last = sent ? Math.max(...need.map((id) => ms(got.get(id).submittedAt))) : 0;
  const at = last ? new Date(last) : null, r = hwResultOf(res);
  if (r) return { done: r === 'o', sent, by: 'teacher', at };
  const done = sent && !hwOther(h);
  return { done, sent, by: done ? 'sheet' : '', at };
}

// 숙제 한 건의 문제 수 → { own 시험지로 따로 세지 않는 문제 수, book · sheet 연결된 교재 숙제 · 시험지의 문제 수 }
//   problemCount 에는 연결된 시험지가 들어 있을 때(HCS에서 낸 숙제, 앱으로도 나간 교재)와 아닐 때(선생님 페이지에서 시험지만 연결)가 있음
export function hwCounts(h, tasks) {
  const { got } = linkOf(h, tasks), n = +h.problemCount || 0, books = arr(h.books);
  let dup = 0;
  if (books.length) books.forEach((b) => { if (got.has(bookTest(h, b))) dup += +b.count || 0; });
  else got.forEach((t) => { dup += +t.count || 0; });
  const c = { own: Math.max(0, n - dup), book: 0, sheet: 0 };
  got.forEach((t) => { c[t.kind === 'book' ? 'book' : 'sheet'] += +t.count || 0; });
  return c;
}
// 한 달치 합계 (month: 'YYYY-MM') — 시험지는 숙제에 연결됐든 아니든 한 번씩만. 교재에서 낸 앱 숙제(kind: book)는 교재 숙제로 셈
export function hwMonth(logs, tasks, month) {
  const inM = (d) => String(d || '').slice(0, 7) === month;
  let book = 0, sheet = 0;
  arr(logs).forEach((h) => { if (!h.absent && inM(h.date)) book += hwCounts(h, tasks).own; });
  arr(tasks).forEach((t) => { if (inM(t.date)) { if (t.kind === 'book') book += +t.count || 0; else sheet += +t.count || 0; } });
  return { book, sheet, total: book + sheet };
}
