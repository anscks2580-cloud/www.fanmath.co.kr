'use strict';
/* ═══════════════════════════════════════════════════════════
   수납 (원장·관리부 전용) — 아카(ACA2000) 대체
   메뉴: 수납 현황 · 학생 수납 · 납입/미납 조회 · 현금영수증 · 반·수강료 · 교재

   [파이어베이스 컬렉션 — 모두 관리자만 읽기·쓰기 (firestore.rules 맨 아래 기본 규칙)]
   billSettings/main   : 자동 발생 시작 월 · 미리 발생 일수 · 카드사 · 기타 청구 항목
   billingClasses      : 반(관·반형태·반명·담임·수강료)
   billingStudents     : 수납용 학생(홈페이지 학생과 studentId로 연결) · 매월 납입일 · 수강반(enrollments)
   billCharges         : 청구(수강료·교재비·기타) — 납입기한·청구액·납입액·상태
   billPayments        : 납입·환불 기록 — 형태·카드사·현금영수증 발행 여부
   billBooks           : 교재(구매가·판매가·재고)
   billBookMoves       : 교재 입고·판매·판매취소 기록

   [수강료 자동 발생]
   - 재원 학생 + 매월 납입일 + 수강반(자동 켜짐, 수강료>0)이면 매달 납입일 기준으로 청구가 생김
   - 납입일 [미리 발생 일수]일 전에 미리 생김 (기본 14일)
   - 관리자 화면에서 수납 메뉴를 열 때마다 빠진 달을 채움 (같은 달 두 번 안 생김)
   - 과외처럼 1회성은 학생 수납 › 청구 추가로 직접 발생
   ═══════════════════════════════════════════════════════════ */
(function () {
  const FS_URL = 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
  let FS = null;
  async function fsx() { if (!FS) FS = await import(FS_URL); return FS; }

  // 테스트 모드: 페이지에서 window.BL_PREFIX = 'test_' 로 두면 모든 수납 데이터가 test_ 컬렉션에 따로 저장됨
  // (홈페이지 학생 명단은 읽기만 함 → 실제 데이터는 건드리지 않음)
  const P = window.BL_PREFIX || '';
  const C = { settings: P + 'billSettings', classes: P + 'billingClasses', students: P + 'billingStudents', charges: P + 'billCharges',
              payments: P + 'billPayments', books: P + 'billBooks', moves: P + 'billBookMoves' };
  window.BL_COLLECTIONS = C;
  const METHODS = ['현금', '카드', '계좌이체', '온라인결제', '결제선생', '기타'];
  const CASH_METHODS = ['현금', '계좌이체'];
  // 사업자 (2026.12.13): 결제를 받는 사업자 — 평촌 · 산본 · 도서(교재). 납입 기록(billPayments.biz)에 남음
  //   (아카 사업자 선택 창과 같은 네 곳 — v: 화면·기록에 남는 이름)
  const BIZ = [
    { v: '평촌 교습소', name: '평촌송우찬수학교습소', no: '1349285461' },
    { v: '판수학', name: '주식회사 판수학', no: '8288601755' },
    { v: '판수학 산본', name: '주식회사 판수학 산본', no: '8308501407' },
    { v: '도서출판', name: '도서출판판수학', no: '4469501875' },
  ];
  function bizDefault(s, list) { return list.length && list.every((c) => c.item === '교재비') ? '도서출판' : (branchShort(s.branch) === '산본' ? '판수학 산본' : '평촌 교습소'); }
  const ITEMS = ['수강료', '교재비', '기타'];
  const DEFAULT_SETTINGS = {
    autoStartMonth: '', genDay: 20, notifyDays: 4,
    cardCompanies: ['국민', '신한', '삼성', '현대', '롯데', '하나', '우리', '농협', '비씨', '인터넷카드', '기타'],
    etcItems: ['특강비', '겨울특강비', '여름특강비', '수리논술', '적성고사', '교통비', '기타'],
  };

  const S = {
    loaded: false, loading: null,
    settings: { ...DEFAULT_SETTINGS },
    classes: [], students: [], charges: new Map(), books: [],
    lastAuto: null,
    cur: { student: null, book: null },
    ui: { today: {}, student: { filter: '재원', branch: '', q: '', chargeView: 'open' }, unpaid: {}, receipt: {}, books: {} },
  };
  const BL = window.BL = {};

  // ── 공통 도구 ──────────────────────────────────────────────
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const won = (n) => (Number(n) || 0).toLocaleString('ko-KR');
  const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/[^0-9.-]/g, '')); return isFinite(n) ? Math.round(n) : 0; };
  const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const ymOf = (d) => String(d || '').slice(0, 7);
  function addDays(d, n) { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  function addMonths(ym, n) { let [y, m] = ym.split('-').map(Number); m += n; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return y + '-' + String(m).padStart(2, '0'); }
  function lastDay(ym) { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function dueOf(ym, day) { return ym + '-' + String(Math.min(Math.max(1, day), lastDay(ym))).padStart(2, '0'); }
  function monthsBetween(a, b) { const out = []; let m = a; let guard = 0; while (m <= b && guard++ < 60) { out.push(m); m = addMonths(m, 1); } return out; }
  function daysBetween(a, b) { return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400e3); }
  const shortD = (d) => d ? d.slice(2).replace(/-/g, '.') : '';
  const who = () => { const a = window.currentAdmin || {}; return a.name || (a.email || '').split('@')[0] || '관리자'; };
  const uid = () => Math.random().toString(36).slice(2, 10);
  const remain = (c) => Math.max(0, (Number(c.amount) || 0) - (Number(c.paid) || 0));
  function statusOf(amount, paid, canceled) {
    if (canceled) return '취소';
    if (paid <= 0) return amount > 0 ? '미납' : '완납';
    return paid >= amount ? '완납' : '부분납';
  }
  function stBadge(c, ref) {
    const st = c.status || statusOf(c.amount, c.paid);
    if (st === '취소') return '<span class="bl-st cancel">취소</span>';
    if (st === '완납') return '<span class="bl-st paid">완납</span>';
    const over = c.dueDate && c.dueDate < (ref || today());
    if (st === '부분납') return '<span class="bl-st ' + (over ? 'over' : 'part') + '">부분납</span>';
    return '<span class="bl-st ' + (over ? 'over' : 'unpaid') + '">' + (over ? '미납' : '대기') + '</span>';
  }
  function toast(m) { if (typeof window.showToast === 'function') window.showToast(m); else alert(m); }
  function fail(e) { console.error('[수납]', e); alert('처리 중 오류가 났어요.\n' + (e && (e.code || e.message) || e)); }
  const classById = (id) => S.classes.find((c) => c.id === id);
  const studentById = (id) => S.students.find((s) => s.id === id);
  function branchShort(b) { return b === '평촌관' ? '평촌' : b === '산본관' ? '산본' : (b || ''); }
  function sortKo(a, b) { return String(a).localeCompare(String(b), 'ko'); }
  function activeEnrolls(s, on) { const d = on || today(); return (s.enrollments || []).filter((e) => (!e.start || e.start <= d) && (!e.end || e.end >= d)); }
  function classNames(s) { const a = activeEnrolls(s).map((e) => e.className); return a.length ? a.join(', ') : '수강반 없음'; }

  // ── 창(모달) ───────────────────────────────────────────────
  function modal(opt) {
    const bg = document.createElement('div');
    bg.className = 'bl-modal-bg';
    bg.innerHTML = '<div class="bl-modal' + (opt.wide ? ' wide' : '') + '"><header><h4>' + esc(opt.title) + '</h4><button type="button" data-x>×</button></header>' +
      '<div class="bd">' + opt.body + '</div><footer></footer></div>';
    const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    bg.querySelector('[data-x]').onclick = close;
    bg.addEventListener('mousedown', (e) => { if (e.target === bg) bg._down = true; });
    bg.addEventListener('mouseup', (e) => { if (e.target === bg && bg._down) close(); bg._down = false; });
    const foot = bg.querySelector('footer');
    (opt.buttons || [{ label: '닫기', cls: 'btn-secondary' }]).forEach((b) => {
      const el = document.createElement('button');
      el.type = 'button'; el.className = 'btn btn-sm ' + (b.cls || 'btn-secondary'); el.textContent = b.label;
      el.onclick = async () => {
        if (!b.onClick) { close(); return; }
        el.disabled = true; const t = el.textContent; el.textContent = '처리 중...';
        try { const r = await b.onClick(bg.querySelector('.bl-modal')); if (r !== false) close(); }
        catch (e) { fail(e); }
        finally { el.disabled = false; el.textContent = t; }
      };
      foot.appendChild(el);
    });
    document.body.appendChild(bg);
    const first = bg.querySelector('input:not([type=checkbox]):not([type=radio]), select, textarea');
    if (first) setTimeout(() => first.focus(), 30);
    if (opt.onOpen) opt.onOpen(bg.querySelector('.bl-modal'));
    return { root: bg.querySelector('.bl-modal'), close };
  }
  const val = (root, sel) => { const el = root.querySelector(sel); return el ? el.value.trim() : ''; };
  const chk = (root, sel) => { const el = root.querySelector(sel); return !!(el && el.checked); };
  function opts(list, cur, empty) {
    return (empty != null ? '<option value="">' + esc(empty) + '</option>' : '') +
      list.map((o) => { const v = typeof o === 'object' ? o.v : o; const l = typeof o === 'object' ? o.l : o; return '<option value="' + esc(v) + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join('');
  }
  function classOpts(cur, empty, branch) {
    const list = S.classes.filter((c) => c.active !== false && (!branch || c.branch === branch))
      .sort((a, b) => sortKo(a.branch + a.name, b.branch + b.name))
      .map((c) => ({ v: c.id, l: branchShort(c.branch) + ' · ' + c.name + (c.fee ? ' (' + won(c.fee) + ')' : '') }));
    return opts(list, cur, empty);
  }

  // ── 불러오기 ───────────────────────────────────────────────
  async function loadAll(force) {
    if (S.loaded && !force) return;
    if (S.loading) return S.loading;
    S.loading = (async () => {
      const F = await fsx();
      const [st, cl, bs, bk] = await Promise.all([
        getDoc(doc(db, C.settings, 'main')),
        getDocs(collection(db, C.classes)),
        getDocs(collection(db, C.students)),
        getDocs(collection(db, C.books)),
      ]);
      S.settings = { ...DEFAULT_SETTINGS, ...(st.exists() ? st.data() : {}) };
      if (!S.settings.autoStartMonth) {
        S.settings.autoStartMonth = ymOf(today());
        await setDoc(doc(db, C.settings, 'main'), { autoStartMonth: S.settings.autoStartMonth, genDay: S.settings.genDay, notifyDays: S.settings.notifyDays,
          cardCompanies: S.settings.cardCompanies, etcItems: S.settings.etcItems }, { merge: true });
      }
      S.classes = cl.docs.map((d) => ({ id: d.id, ...d.data() }));
      S.students = bs.docs.map((d) => ({ id: d.id, ...d.data() }));
      S.books = bk.docs.map((d) => ({ id: d.id, ...d.data() }));
      // 청구: 아직 안 낸 것 전부 + 최근 4개월
      S.charges = new Map();
      const from = addMonths(ymOf(today()), -3);
      const [open, recent] = await Promise.all([
        getDocs(query(collection(db, C.charges), where('status', 'in', ['미납', '부분납']))),
        getDocs(query(collection(db, C.charges), where('month', '>=', from))),
      ]);
      open.forEach((d) => S.charges.set(d.id, { id: d.id, ...d.data() }));
      recent.forEach((d) => S.charges.set(d.id, { id: d.id, ...d.data() }));
      S.loaded = true;
      try { S.lastSync = await syncWithHomepage(F); const m = syncMsg(S.lastSync); if (m) setTimeout(() => toast(m), 300); } catch (e) { console.error('[수납] 홈페이지 연동 실패', e); }
      try { S.lastAuto = await autoGenerate(F); } catch (e) { console.error('[수납] 자동 발생 실패', e); S.lastAuto = { error: e.message || String(e) }; }
    })();
    try { await S.loading; } finally { S.loading = null; }
  }
  BL.reload = async (rerender) => { await loadAll(true); if (rerender) rerender(); };

  // 반 이름 비교용: 「고1-3B」 · 「(고1)3-B」 · 「고1 3-B」 를 같은 반으로 봄
  const nk = (n) => String(n || '').replace(/[\s()-]/g, '').toUpperCase();
  // ── 수강료 자동 발생 ──────────────────────────────────────
  const sessionTitle = (name, m, n) => '(수강료) ' + (name || '') + ' · ' + Number(String(m).slice(5)) + '월 ' + n + '회';
  // 횟수제: 아직 한 푼도 안 낸 자동 청구는 휴일 · 수강 종료일이 바뀌면 회차와 금액을 다시 맞춤 (낸 청구는 건드리지 않음)
  async function recalcSessions() {
    let fixed = 0;
    for (const c of [...S.charges.values()]) {
      if (!c.auto || c.feeMode !== 'session' || c.status !== '미납' || (c.paid || 0) > 0) continue;
      const s = studentById(c.bsId); const e = s && (s.enrollments || []).find((x) => x.id === c.enrollId); const cls = e && classById(e.classId);
      if (!e || !cls || !(cls.days || []).length) continue;
      const r = BLC.sessionMonth(e, cls, c.month, S.settings, cls.branch);
      if (r.dates.length === c.sessions && r.amount === c.amount) continue;
      const hist = (c.history || []).concat([{ at: today(), by: '자동', text: '회차 다시 계산 ' + (c.sessions || 0) + '회 → ' + r.dates.length + '회' }]);
      const patch = r.dates.length && r.amount > 0
        ? { amount: r.amount, sessions: r.dates.length, sessionFee: r.unit, sessionDates: r.dates, title: sessionTitle(e.className, c.month, r.dates.length), note: won(r.unit) + '원 × ' + r.dates.length + '회' + (r.discount ? ' · 할인 ' + won(r.discount) : ''), history: hist }
        : { status: '취소', sessions: 0, sessionDates: [], history: hist };
      await updateDoc(doc(db, C.charges, c.id), patch); S.charges.set(c.id, { ...c, ...patch }); fixed++;
    }
    return fixed;
  }
  //   opt (반 이동 때 미리 셈): students 이 학생들만 · until 이 날짜까지 · ignore 없는 것으로 칠 청구 번호
  function autoTargets(opt) {
    opt = opt || {};
    const t = today();
    // 매월 genDay일(기본 20일)이 되면 다음 달 수강료까지 미리 만듦 (아카와 같은 방식)
    const gd = Math.min(28, Math.max(1, Number(S.settings.genDay) || 20));
    let limit = Number(t.slice(8, 10)) >= gd ? dueOf(addMonths(ymOf(t), 1), 31) : dueOf(ymOf(t), 31);
    if (opt.until && opt.until > limit) limit = opt.until;
    const lower = [S.settings.autoStartMonth || ymOf(t), addMonths(ymOf(t), -2)].sort().pop();
    const out = [];
    // 아카 등에서 이미 들어온 같은 반·같은 달 수강료가 있으면 자동으로 또 만들지 않음 (중복 방지 · 복귀로 되살린 자동 청구도 포함)
    const have = new Set();
    S.charges.forEach((c) => { if (c.item === '수강료' && c.status !== '취소' && !(opt.ignore && opt.ignore.has(c.id))) have.add(c.bsId + '|' + nk(c.className) + '|' + c.month); });
    (opt.students || S.students).forEach((s) => {
      if (s.status !== '재원') return;
      if (!s.payDay && !(s.enrollments || []).some((e) => e.payDay || BLC.modeOf(e, classById(e.classId)) === 'session')) return;
      // 아카에서 옮겨 온 학생은 아카 마지막 청구 다음 달부터 (autoFrom)
      const low = s.autoFrom && s.autoFrom > lower ? s.autoFrom : lower;
      (s.enrollments || []).forEach((e) => {
        if (e.auto === false) return;
        const skip = e.skipMonths || [];
        const ecls = classById(e.classId);
        // 횟수제 반: 그 달(1일~말일) 수업 횟수 × 회당 금액 — 수업 요일에서 휴일을 뺀 횟수, 중간에 들어오면 들어온 날부터
        if (BLC.modeOf(e, ecls) === 'session') {
          if (!ecls || !(ecls.days || []).length || !BLC.sessionFeeOf(e, ecls)) return;
          const sm = e.start ? ymOf(e.start) : low;
          const spd = Number(e.payDay || ecls.sessionPayDay) || 1;
          monthsBetween(sm > low ? sm : low, ymOf(limit)).forEach((m) => {
            if (skip.includes(m) || have.has(s.id + '|' + nk(e.className) + '|' + m)) return;
            const r = BLC.sessionMonth(e, ecls, m, S.settings, ecls.branch);
            if (!r.dates.length || r.amount <= 0) return;
            let due = dueOf(m, spd); if (due < r.from) due = r.from;
            if (due > limit) return;
            if (s.autoAfter && due <= s.autoAfter) return;
            const id = 'auto_' + s.id + '_' + e.id + '_' + m;
            if (S.charges.has(id)) return;
            out.push({ id, data: {
              bsId: s.id, studentName: s.name, branch: s.branch || '', classId: e.classId || '', className: e.className || '',
              item: '수강료', title: sessionTitle(e.className, m, r.dates.length), month: m, dueDate: due,
              amount: r.amount, paid: 0, status: '미납', auto: true, enrollId: e.id,
              feeMode: 'session', sessions: r.dates.length, sessionFee: r.unit, sessionDates: r.dates,
              note: won(r.unit) + '원 × ' + r.dates.length + '회' + (r.discount ? ' · 할인 ' + won(r.discount) + (e.discountReason ? ' · ' + e.discountReason : '') : ''),
            } });
          });
          return;
        }
        const amount = (Number(e.fee) || 0) - (Number(e.discount) || 0);
        if (amount <= 0) return;
        const startM = e.start ? ymOf(e.start) : low;
        // 납입일: 반마다 다를 수 있음 (반 납입일 → 없으면 학생 납입일)
        const pd = Number(e.payDay || s.payDay);
        if (!pd) return;
        monthsBetween(startM > low ? startM : low, ymOf(limit)).forEach((m) => {
          const due = dueOf(m, pd);
          if (skip.includes(m)) return;   // 전반 전에 이미 낸 달 (새 반에서 또 만들지 않음)
          if (have.has(s.id + '|' + nk(e.className) + '|' + m)) return;
          if (due > limit) return;
          if (e.start && due < e.start) return;
          if (e.end && due > e.end) return;
          // 아카에서 가져온 날까지의 청구는 아카 자료가 기준 → 그 날짜 이후 납입기한만 새로 만듦
          if (s.autoAfter && due <= s.autoAfter) return;
          const id = 'auto_' + s.id + '_' + e.id + '_' + m;
          if (S.charges.has(id)) return;
          out.push({ id, data: {
            bsId: s.id, studentName: s.name, branch: s.branch || '', classId: e.classId || '', className: e.className || '',
            item: '수강료', title: '(수강료) ' + (e.className || ''), month: m, dueDate: due,
            amount, paid: 0, status: '미납', auto: true, enrollId: e.id,
            note: e.discount ? ('할인 ' + won(e.discount) + (e.discountReason ? ' · ' + e.discountReason : '')) : '',
          } });
        });
      });
    });
    return out;
  }
  async function autoGenerate(F) {
    const list = autoTargets();
    let made = 0;
    const one = async (t) => {
      const ref = doc(db, C.charges, t.id);
      // 같은 청구가 이미 있으면 건드리지 않음 (두 사람이 동시에 열어도 한 번만 생김)
      const existing = await F.runTransaction(db, async (tx) => {
        const cur = await tx.get(ref);
        if (cur.exists()) return cur.data();
        tx.set(ref, { ...t.data, createdAt: F.serverTimestamp(), createdBy: '자동 발생' });
        return null;
      });
      if (existing) S.charges.set(t.id, { id: t.id, ...existing });
      else { S.charges.set(t.id, { id: t.id, ...t.data }); made++; }
    };
    for (let i = 0; i < list.length; i += 10) await Promise.all(list.slice(i, i + 10).map(one));
    S.autoMade = (S.autoMade || 0) + made;
    let fixed = 0; try { fixed = await recalcSessions(); } catch (e) { console.error('[수납] 회차 다시 계산 실패', e); }
    return { made, fixed, at: new Date() };
  }
  BL.runAuto = async () => {
    try { await loadAll(); const r = await autoGenerate(await fsx()); S.lastAuto = r; toast(r.made ? '수강료 ' + r.made + '건을 새로 발생했어요' : '새로 발생할 수강료가 없어요'); rerenderAll(); }
    catch (e) { fail(e); }
  };

  // ── 청구 · 납입 처리 (공용) ───────────────────────────────
  async function addCharge(s, d) {
    const F = await fsx();
    const amount = num(d.amount);
    const data = {
      bsId: s.id, studentName: s.name, branch: s.branch || '', classId: d.classId || '', className: d.className || '',
      item: d.item, title: d.title, month: ymOf(d.dueDate), dueDate: d.dueDate, amount, paid: 0,
      status: statusOf(amount, 0), auto: false, note: d.note || '', createdAt: F.serverTimestamp(), createdBy: who(),
    };
    if (d.bookId) { data.bookId = d.bookId; data.qty = d.qty || 1; }
    if (d.enrollId) data.enrollId = d.enrollId;
    const ref = d.id ? doc(db, C.charges, d.id) : doc(collection(db, C.charges));
    await setDoc(ref, data);
    S.charges.set(ref.id, { id: ref.id, ...data });
    return ref.id;
  }

  async function payCharges(s, charges, p) {
    const F = await fsx();
    const total = num(p.amount);
    if (total <= 0) throw new Error('납입액을 입력해 주세요');
    const payRef = doc(collection(db, C.payments));
    await F.runTransaction(db, async (tx) => {
      const refs = charges.map((c) => doc(db, C.charges, c.id));
      const snaps = [];
      for (const r of refs) snaps.push(await tx.get(r));
      let left = total;
      const alloc = [];
      snaps.forEach((sn) => {
        if (!sn.exists() || left <= 0) return;
        const c = sn.data();
        if (c.status === '취소') return;
        const need = Math.max(0, (c.amount || 0) - (c.paid || 0));
        const a = Math.min(need, left);
        if (a <= 0) return;
        left -= a;
        const paid = (c.paid || 0) + a;
        tx.update(sn.ref, { paid, status: statusOf(c.amount || 0, paid), lastPaidAt: p.date });
        alloc.push({ chargeId: sn.id, amount: a, title: c.title || '', month: c.month || '', dueDate: c.dueDate || '' });
      });
      if (!alloc.length) throw new Error('납입할 청구가 없어요 (이미 완납이거나 취소됨)');
      if (left > 0) { alloc[alloc.length - 1].amount += left; const last = alloc[alloc.length - 1];
        const sn = snaps.find((x) => x.id === last.chargeId); const c = sn.data();
        const paid = (c.paid || 0) + last.amount; tx.update(sn.ref, { paid, status: statusOf(c.amount || 0, paid), lastPaidAt: p.date }); }
      tx.set(payRef, {
        bsId: s.id, studentName: s.name, branch: s.branch || '', kind: '납입', date: p.date, amount: total,
        method: p.method, cardCompany: p.method === '카드' ? (p.cardCompany || '') : '', biz: p.biz || '', bizNo: (BIZ.find((x) => x.v === p.biz) || {}).no || '',
        ...(p.card ? { card: p.card } : {}),   // 카드기 결제: 할부 개월 · 승인번호 · 단말기 구분
        allocations: alloc, memo: p.memo || '',
        cash: { need: !!p.cashNeed, issued: !!p.cashIssued, issuedDate: p.cashIssued ? (p.cashDate || p.date) : '', approvalNo: p.cashNo || '',
          idNo: p.cashNeed ? (p.cashId || '') : '', purpose: p.cashNeed ? (p.cashPurpose || '') : '', ...(p.cashVia ? { via: p.cashVia } : {}), ...(p.cashTest ? { test: true } : {}) },
        by: who(), createdAt: F.serverTimestamp(), canceled: false,
      });
    });
    // 화면용 갱신
    for (const c of charges) { const sn = await getDoc(doc(db, C.charges, c.id)); if (sn.exists()) S.charges.set(c.id, { id: c.id, ...sn.data() }); }
    return payRef.id;
  }

  async function cancelPayment(pay) {
    const F = await fsx();
    await F.runTransaction(db, async (tx) => {
      const pRef = doc(db, C.payments, pay.id);
      const pSn = await tx.get(pRef);
      if (!pSn.exists() || pSn.data().canceled) throw new Error('이미 취소된 납입이에요');
      const p = pSn.data();
      const snaps = [];
      for (const a of (p.allocations || [])) snaps.push([a, await tx.get(doc(db, C.charges, a.chargeId))]);
      snaps.forEach(([a, sn]) => {
        if (!sn.exists()) return;
        const c = sn.data();
        const paid = Math.max(0, (c.paid || 0) - (a.amount || 0));
        tx.update(sn.ref, { paid, status: c.status === '취소' ? '취소' : statusOf(c.amount || 0, paid) });
      });
      tx.update(pRef, { canceled: true, canceledAt: today(), canceledBy: who() });
    });
    for (const a of (pay.allocations || [])) { const sn = await getDoc(doc(db, C.charges, a.chargeId)); if (sn.exists()) S.charges.set(sn.id, { id: sn.id, ...sn.data() }); }
  }

  async function cancelCharge(c, reason) {
    const F = await fsx();
    if ((c.paid || 0) > 0) throw new Error('납입된 금액이 있어요. 납입 이력에서 납입 취소를 먼저 해 주세요');
    const hist = (c.history || []).concat([{ at: today(), by: who(), text: '청구 취소' + (reason ? ' · ' + reason : '') }]);
    await updateDoc(doc(db, C.charges, c.id), { status: '취소', history: hist });
    if (c.bookId) {
      await updateDoc(doc(db, C.books, c.bookId), { stock: F.increment(c.qty || 1) });
      await addDoc(collection(db, C.moves), { bookId: c.bookId, bookName: c.title || '', type: '판매취소', qty: c.qty || 1, date: today(),
        bsId: c.bsId, studentName: c.studentName || '', chargeId: c.id, memo: reason || '', by: who(), createdAt: F.serverTimestamp() });
      const b = S.books.find((x) => x.id === c.bookId); if (b) b.stock = (b.stock || 0) + (c.qty || 1);
    }
    S.charges.set(c.id, { ...c, status: '취소', history: hist });
  }

  // 현금영수증 발행기 — 실제 발급 연동 전이라 가상 발행 (국세청에 실제로 발행되지 않음)
  //   실제 연동 때 issue 만 바꿈: → { ok: true, approvalNo } 또는 { ok: false, reason }
  BL.cashIssuer = { test: true, name: '가상 발행 (테스트)',
    issue: async () => ({ ok: true, approvalNo: 'T' + String(Math.floor(Math.random() * 1e9)).padStart(9, '0') }) };

  // 납입 형태 — 큰 버튼으로 (색으로 바로 구분)
  const METHOD_UI = [
    { v: '카드', ic: '', sub: '학원 카드기', cls: 'card' },
    { v: '현금', ic: '', sub: '현금 · 현금영수증', cls: 'cash' },
    { v: '계좌이체', ic: '', sub: '무통장 · 이체', cls: 'bank' },
    { v: '온라인결제', ic: '', sub: '결제 링크로 받음', cls: 'online' },
    { v: '결제선생', ic: '', sub: '결제선생', cls: 'etc' },
    { v: '기타', ic: '⋯', sub: '그 밖의 방법', cls: 'etc' },
  ];
  function methodBadge(m) { const x = METHOD_UI.find((y) => y.v === m); return '<span class="bl-mb ' + (x ? x.cls : 'etc') + '">' + (x ? x.ic + ' ' : '') + esc(m || '') + '</span>'; }
  // opt.amount: 받은 금액을 미리 넣음 (차액미수 — 일부만 받고 나머지는 미수로 남김)
  function payModal(s, charges, after, pre, opt) {
    opt = opt || {};
    const picked = new Set(pre || charges.map((c) => c.id));
    const cards = (S.settings.cardCompanies || []).filter((c) => c !== '기타');
    const body =
      '<div class="bl-pay-who"><b>' + esc(s.name) + '</b> <span>' + esc(s.branch || '') + ' · ' + esc(classNames(s)) + '</span></div>' +
      '<div class="bl-step">① 받을 청구</div>' +
      '<div class="bl-box bl-pick">' + charges.map((c) => '<label class="bl-pick-row"><input type="checkbox" data-c="' + c.id + '" data-r="' + remain(c) + '"' + (picked.has(c.id) ? ' checked' : '') + '>' +
        '<span class="t">' + esc(c.title) + ' <small>' + shortD(c.dueDate) + (c.dueDate < today() ? ' · 기한 지남' : '') + '</small></span><b>' + won(remain(c)) + '원</b></label>').join('') + '</div>' +
      '<div class="bl-step">② 어떻게 받았나요?</div>' +
      '<div class="bl-mtiles" data-k="method">' + METHOD_UI.map((m, i) => '<button type="button" class="bl-mtile ' + m.cls + (i === 0 ? ' on' : '') + '" data-v="' + m.v + '"><i>' + m.ic + '</i><b>' + m.v + '</b><small>' + m.sub + '</small></button>').join('') + '</div>' +
      '<div data-k="cardwrap"><div class="bl-step sm">카드사</div><div class="bl-chips" data-k="card">' + cards.map((c) => '<button type="button" class="bl-chip" data-v="' + esc(c) + '">' + esc(c) + '</button>').join('') + '</div></div>' +
      '<div class="bl-step sm">사업자 (어느 사업자로 받았나요?)</div><div class="bl-chips" data-k="biz">' + BIZ.map((b) => '<button type="button" class="bl-chip" data-v="' + b.v + '" title="' + b.name + ' ' + b.no + '">' + b.v + '</button>').join('') + '</div>' +
      '<div class="bl-box gold" data-k="cashwrap"><div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center;">' +
      '<label class="bl-chk"><input type="checkbox" data-k="cashNeed" checked> 현금영수증 발행</label>' +
      '<select class="bl-in" data-k="cashPurpose" style="width:auto"><option value="소득공제">소득공제 (개인 · 휴대폰 번호)</option><option value="지출증빙">지출증빙 (사업자번호)</option></select>' +
      '<input class="bl-in" data-k="cashId" inputmode="numeric" style="width:180px" placeholder="발급받을 번호" value="' + esc(String(s.parentPhone || '').replace(/[^0-9]/g, '')) + '"></div>' +
      '<div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center;margin-top:8px;">' +
      '<label class="bl-chk"><input type="radio" name="blCashHow" data-k="cashNow" checked> 저장하면서 바로 발행' + (BL.cashIssuer && BL.cashIssuer.test ? ' <b style="color:var(--bl-amber)">(테스트 — 실제 발행 아님)</b>' : '') + '</label>' +
      '<label class="bl-chk"><input type="radio" name="blCashHow" data-k="cashLater"> 나중에 발행 (미발행으로 남김)</label>' +
      '<label class="bl-chk"><input type="radio" name="blCashHow" data-k="cashIssued"> 카드기에서 이미 발행함</label>' +
      '<input class="bl-in w140" data-k="cashNo" placeholder="승인번호 (선택)"></div>' +
      '<div class="bl-note" style="margin-top:6px;">발행 대상인데 아직 발행 안 했으면 현금영수증 메뉴의 "미발행"에 남아요.</div></div>' +
      '<div class="bl-step">③ 금액 · 날짜</div>' +
      '<div class="row"><label class="bl-f"><span>받은 금액</span><input class="bl-in num big" data-k="amount" inputmode="numeric"></label>' +
      '<label class="bl-f"><span>납입일</span><input type="date" class="bl-in" data-k="date" value="' + today() + '"></label></div>' +
      '<div class="bl-note" data-k="partnote"></div>' +
      '<label class="bl-f"><span>메모 (선택)</span><input class="bl-in" data-k="memo" placeholder="예: 어머님 계좌이체 · 분할 1회차"></label>' +
      '<div class="bl-pay-sum" data-k="sum"></div>';
    let ok = null;
    modal({ title: '납입 처리', wide: true, body,
      onOpen: (root) => {
        const tiles = root.querySelector('[data-k=method]');
        const amt = root.querySelector('[data-k=amount]');
        let touched = false, bizTouched = false;
        if (opt.amount) { amt.value = won(opt.amount); touched = true; }
        if (opt.method) tiles.querySelectorAll('.bl-mtile').forEach((x) => x.classList.toggle('on', x.dataset.v === opt.method));
        const sel = () => [...root.querySelectorAll('[data-c]')].filter((x) => x.checked);
        const bizBox = root.querySelector('[data-k=biz]');
        const setBiz = (v) => bizBox.querySelectorAll('.bl-chip').forEach((x) => x.classList.toggle('on', x.dataset.v === v));
        bizBox.addEventListener('click', (e) => { const b = e.target.closest('.bl-chip'); if (!b) return; bizTouched = true; setBiz(b.dataset.v); sync(); });
        const due = () => sel().reduce((a, x) => a + Number(x.dataset.r), 0);
        const method = () => tiles.querySelector('.on').dataset.v;
        const card = () => { const c = root.querySelector('[data-k=card] .on'); return c ? c.dataset.v : ''; };
        const sync = () => {
          const m = method(), d = due(), a = touched ? num(amt.value) : d;
          if (!touched) amt.value = won(d);
          if (!bizTouched) { const ids = sel().map((x) => x.dataset.c); setBiz(bizDefault(s, charges.filter((c) => ids.includes(c.id)))); }
          const bz = (bizBox.querySelector('.on') || {}).dataset; const bizNow = bz ? bz.v : '';
          root.querySelector('[data-k=cardwrap]').hidden = m !== '카드';
          root.querySelector('[data-k=cashwrap]').hidden = !CASH_METHODS.includes(m);
          const pn = root.querySelector('[data-k=partnote]');
          pn.innerHTML = a && a < d ? '<b style="color:var(--bl-amber)">분할 납입</b> — ' + won(a) + '원만 받고 남은 <b>' + won(d - a) + '원은 미수</b>로 남아요 (기한 빠른 청구부터 채움).' : (a > d ? '<b style="color:var(--bl-red)">받은 금액이 청구보다 ' + won(a - d) + '원 많아요</b>' : '');
          const x = METHOD_UI.find((y) => y.v === m);
          root.querySelector('[data-k=sum]').innerHTML = '<span class="bl-mb ' + x.cls + '">' + x.ic + ' ' + m + (m === '카드' && card() ? ' · ' + esc(card()) : '') + '</span> ' + (bizNow ? '<span class="bl-tag">사업자 ' + bizNow + '</span> ' : '') + '<b>' + won(a) + '원</b> 받음' + (sel().length ? ' · 청구 ' + sel().length + '건' : '');
          if (ok) ok.textContent = m + ' ' + won(a) + '원 납입 처리';
        };
        tiles.addEventListener('click', (e) => { const b = e.target.closest('.bl-mtile'); if (!b) return; tiles.querySelectorAll('.bl-mtile').forEach((x) => x.classList.toggle('on', x === b)); root.querySelector('[data-k=cashNeed]').checked = CASH_METHODS.includes(b.dataset.v); sync(); });
        root.querySelector('[data-k=card]').addEventListener('click', (e) => { const b = e.target.closest('.bl-chip'); if (!b) return; root.querySelectorAll('[data-k=card] .bl-chip').forEach((x) => x.classList.toggle('on', x === b)); sync(); });
        root.querySelectorAll('[data-c]').forEach((x) => x.addEventListener('change', () => { touched = false; sync(); }));
        amt.addEventListener('input', () => { touched = true; sync(); });
        amt.addEventListener('blur', () => { amt.value = won(num(amt.value)); });
        const cashLock = () => { const on = chk(root, '[data-k=cashNeed]'); root.querySelectorAll('[data-k=cashPurpose],[data-k=cashId],[data-k=cashNow],[data-k=cashLater],[data-k=cashIssued],[data-k=cashNo]').forEach((x) => { x.disabled = !on; }); };
        root.querySelector('[data-k=cashNeed]').addEventListener('change', cashLock);
        tiles.addEventListener('click', () => setTimeout(cashLock, 0));
        root.querySelector('[data-k=cashPurpose]').addEventListener('change', (e) => { root.querySelector('[data-k=cashId]').placeholder = e.target.value === '지출증빙' ? '사업자번호 10자리' : '휴대폰 번호'; });
        ok = root.closest('.bl-modal').querySelector('footer .btn-primary');
        cashLock();
        sync();
      },
      buttons: [{ label: '취소' }, { label: '납입 처리', cls: 'btn-primary', onClick: async (root) => {
        const method = root.querySelector('[data-k=method] .on').dataset.v;
        const ids = [...root.querySelectorAll('[data-c]')].filter((x) => x.checked).map((x) => x.dataset.c);
        const list = charges.filter((c) => ids.includes(c.id));
        if (!list.length) { alert('받을 청구를 하나 이상 골라 주세요'); return false; }
        const cardC = root.querySelector('[data-k=card] .on');
        if (method === '카드' && !cardC && !confirm('카드사를 안 골랐어요. 카드사 없이 처리할까요?')) return false;
        const sum = list.reduce((a, c) => a + remain(c), 0);
        const cashShown = !root.querySelector('[data-k=cashwrap]').hidden;
        const bizC = root.querySelector('[data-k=biz] .on');
        const p = { date: val(root, '[data-k=date]'), amount: val(root, '[data-k=amount]'), method, cardCompany: cardC ? cardC.dataset.v : '', biz: bizC ? bizC.dataset.v : '',
          memo: val(root, '[data-k=memo]'), cashNeed: cashShown && chk(root, '[data-k=cashNeed]'), cashIssued: cashShown && chk(root, '[data-k=cashNeed]') && chk(root, '[data-k=cashIssued]'), cashNo: val(root, '[data-k=cashNo]'),
          cashId: val(root, '[data-k=cashId]').replace(/[^0-9]/g, ''), cashPurpose: val(root, '[data-k=cashPurpose]') };
        const cashNow = p.cashNeed && !p.cashIssued && chk(root, '[data-k=cashNow]');
        if (p.cashNeed && !p.cashIssued) {
          // 번호 없이 발행: 국세청 지정 자진발급 번호(010-000-1234)
          if (!p.cashId) { if (!confirm('발급받을 번호가 없어요.\n자진발급(010-000-1234)으로 ' + (cashNow ? '발행' : '남겨') + '둘까요?')) return false; p.cashId = '0100001234'; p.cashPurpose = '소득공제'; }
          else if (p.cashPurpose === '지출증빙' ? p.cashId.length !== 10 : !/^01[0-9]{8,9}$/.test(p.cashId)) { alert(p.cashPurpose === '지출증빙' ? '사업자번호 10자리를 확인해 주세요' : '휴대폰 번호를 확인해 주세요'); return false; }
        }
        if (!p.date) { alert('납입일을 넣어 주세요'); return false; }
        if (!num(p.amount)) { alert('받은 금액을 넣어 주세요'); return false; }
        if (num(p.amount) < sum && !confirm(won(num(p.amount)) + '원만 받고 남은 ' + won(sum - num(p.amount)) + '원은 미수로 남길까요?')) return false;
        if (num(p.amount) > sum && !confirm('받은 금액이 청구보다 ' + won(num(p.amount) - sum) + '원 많아요. 그대로 처리할까요?')) return false;
        let cashMsg = '';
        if (cashNow && BL.cashIssuer) {
          // 현금영수증 발행 (지금은 가상 발행 — 실제 연동 때 BL.cashIssuer.issue 만 바꾸면 됨)
          const r = await BL.cashIssuer.issue({ amount: num(p.amount), idNo: p.cashId, purpose: p.cashPurpose, biz: BIZ.find((x) => x.v === p.biz) || null, studentName: s.name, date: p.date });
          if (r && r.ok) { p.cashIssued = true; p.cashNo = r.approvalNo || ''; p.cashVia = BL.cashIssuer.name; p.cashTest = !!BL.cashIssuer.test; cashMsg = ' · 현금영수증 ' + (BL.cashIssuer.test ? '테스트 ' : '') + '발행 (' + p.cashNo + ')'; }
          else if (!confirm('현금영수증 발행에 실패했어요' + (r && r.reason ? ' (' + r.reason + ')' : '') + '.\n납입만 기록하고 현금영수증은 미발행으로 남길까요?')) return false;
        }
        await payCharges(s, list, p);
        toast(s.name + ' · ' + method + ' ' + won(num(p.amount)) + '원 납입 처리했어요' + cashMsg);
        after && after();
      } }] });
  }

  // 같은 반 · 같은 달 수강료가 이미 있으면 물어봄 → 만들어도 되면 true
  async function askSameTuition(s, c, due) {
    if (!c) return true;
    const m = ymOf(due), dup = BLC.sameTuition(await chargesOfStudent(s), c.id, c.name, m);
    if (!dup.length) return true;
    return confirm(s.name + ' 학생은 ' + c.name + ' 반 ' + Number(m.slice(5)) + '월 수강료가 이미 있어요.\n\n' +
      dup.map((x) => '· ' + (x.title || '수강료') + ' · 기한 ' + x.dueDate + ' · ' + won(x.amount) + '원 (' + (x.status || statusOf(x.amount, x.paid)) + ')').join('\n') + '\n\n그래도 하나 더 만들까요?');
  }
  function chargeModal(s, after, preset) {
    const pre = preset || {};
    const etc = S.settings.etcItems || [];
    const en = activeEnrolls(s);
    const body =
      '<div class="bl-f"><span>청구 항목</span><div class="bl-chips" data-k="item">' + ITEMS.map((m) => '<button type="button" class="bl-chip' + ((pre.item || '수강료') === m ? ' on' : '') + '" data-v="' + m + '">' + m + '</button>').join('') + '</div></div>' +
      '<div class="row"><label class="bl-f" data-k="classwrap"><span>반</span><select class="bl-in" data-k="classId">' + classOpts(pre.classId || (en[0] && en[0].classId) || '', '반 선택 안 함') + '</select></label>' +
      '<label class="bl-f" data-k="etcwrap" hidden><span>기타 항목</span><select class="bl-in" data-k="etc">' + opts(etc, etc[0] || '') + '</select></label>' +
      '<label class="bl-f"><span>내용 (영수 내역에 표시)</span><input class="bl-in" data-k="title" placeholder="비우면 자동으로 채워요"></label></div>' +
      '<div class="row"><label class="bl-f"><span>청구 금액</span><input class="bl-in num" data-k="amount" inputmode="numeric" value="' + (pre.amount ? won(pre.amount) : '') + '"></label>' +
      '<label class="bl-f"><span>납입 기한</span><input type="date" class="bl-in" data-k="due" value="' + (pre.dueDate || today()) + '"></label></div>' +
      '<label class="bl-f"><span>메모</span><input class="bl-in" data-k="note" placeholder="예: 과외 1회분 · 11월 특강"></label>' +
      '<div class="bl-note">과외처럼 한 번만 받는 수강료도 여기서 발생시키면 돼요. 매달 자동 발생과는 따로 관리돼요.</div>';
    modal({ title: '청구 추가 · ' + s.name, body,
      onOpen: (root) => {
        const chips = root.querySelector('[data-k=item]');
        const cls = root.querySelector('[data-k=classId]');
        const amt = root.querySelector('[data-k=amount]');
        const sync = () => { const it = chips.querySelector('.on').dataset.v; root.querySelector('[data-k=etcwrap]').hidden = it !== '기타'; };
        chips.addEventListener('click', (e) => { const b = e.target.closest('.bl-chip'); if (!b) return; chips.querySelectorAll('.bl-chip').forEach((x) => x.classList.toggle('on', x === b)); sync(); });
        cls.addEventListener('change', () => {
          if (amt.value) return;
          const e = (s.enrollments || []).find((x) => x.classId === cls.value);
          const c = classById(cls.value);
          const fee = e ? (Number(e.fee) || 0) - (Number(e.discount) || 0) : (c ? c.fee : 0);
          if (fee) amt.value = won(fee);
        });
        amt.addEventListener('blur', () => { if (amt.value) amt.value = won(num(amt.value)); });
        sync();
        if (!pre.amount) cls.dispatchEvent(new Event('change'));
      },
      buttons: [{ label: '취소' }, { label: '청구 발생', cls: 'btn-primary', onClick: async (root) => {
        const item = root.querySelector('[data-k=item] .on').dataset.v;
        const c = classById(val(root, '[data-k=classId]'));
        const amount = num(val(root, '[data-k=amount]'));
        const due = val(root, '[data-k=due]');
        if (!amount) { alert('청구 금액을 넣어 주세요'); return false; }
        if (!due) { alert('납입 기한을 넣어 주세요'); return false; }
        let title = val(root, '[data-k=title]');
        if (!title) title = item === '기타' ? '(' + val(root, '[data-k=etc]') + ')' + (c ? ' ' + c.name : '') : '(' + item + ') ' + (c ? c.name : '');
        if (item === '수강료' && !(await askSameTuition(s, c, due))) return false;
        await addCharge(s, { item, title, amount, dueDate: due, classId: c ? c.id : '', className: c ? c.name : '', note: val(root, '[data-k=note]') });
        toast(title + ' ' + won(amount) + '원 청구했어요');
        after && after();
      } }] });
  }

  // ═════════════════════════════════════════════════════════
  // 1) 수납 현황
  // ═════════════════════════════════════════════════════════
  window.initBillToday = async function () {
    const root = $('blToday'); if (!root) return;
    const u = S.ui.today;
    u.date = u.date || today(); u.branch = u.branch == null ? '' : u.branch;
    root.innerHTML = '<div class="bl-empty">불러오는 중...</div>';
    try { await loadAll(); await renderToday(); } catch (e) { root.innerHTML = '<div class="bl-empty">불러오지 못했어요: ' + esc(e.message) + '</div>'; console.error(e); }
  };
  async function renderToday() {
    const root = $('blToday'); const u = S.ui.today;
    const d = u.date, prev = addDays(d, -1), mStart = ymOf(d) + '-01';
    const from = prev < mStart ? prev : mStart;
    const ps = await getDocs(query(collection(db, C.payments), where('date', '>=', from)));
    const inB = (x) => !u.branch || x.branch === u.branch;
    const pays = ps.docs.map((x) => ({ id: x.id, ...x.data() })).filter((p) => !p.canceled && p.date <= d && inB(p));
    const sumOn = (fn) => { const l = pays.filter(fn); return { n: l.filter((p) => p.kind !== '환불').length, a: l.reduce((a, p) => a + (p.amount || 0), 0) }; };
    const pPrev = sumOn((p) => p.date === prev), pDay = sumOn((p) => p.date === d), pMon = sumOn((p) => p.date >= mStart);
    const charges = [...S.charges.values()].filter((c) => c.status !== '취소' && inB(c));
    const open = charges.filter((c) => remain(c) > 0);
    const before = open.filter((c) => c.dueDate < d), onDay = open.filter((c) => c.dueDate === d);
    const sumR = (l) => l.reduce((a, c) => a + remain(c), 0);
    const monC = charges.filter((c) => c.month === ymOf(d));
    const monAmt = monC.reduce((a, c) => a + (c.amount || 0), 0), monPaid = monC.reduce((a, c) => a + Math.min(c.paid || 0, c.amount || 0), 0);
    const studs = S.students.filter(inB);
    const cnt = (st) => studs.filter((s) => s.status === st).length;
    const joined = studs.filter((s) => s.joinDate && ymOf(s.joinDate) === ymOf(d)).length;
    const left = studs.filter((s) => s.leaveDate && ymOf(s.leaveDate) === ymOf(d)).length;
    const noPayDay = studs.filter((s) => s.status === '재원' && !s.payDay).length;
    const cashWait = pays.filter((p) => p.cash && p.cash.need && !p.cash.issued).length;
    const nd = Number(S.settings.notifyDays) || 4;
    const notify = open.filter((c) => c.dueDate === addDays(d, nd)).sort((a, b) => sortKo(a.studentName, b.studentName));
    const upcoming = open.filter((c) => c.dueDate > d && c.dueDate <= addDays(d, 7)).sort((a, b) => sortKo(a.dueDate + a.studentName, b.dueDate + b.studentName));
    const overdue = before.slice().sort((a, b) => sortKo(a.dueDate, b.dueDate));
    const dayPays = pays.filter((p) => p.date === d).sort((a, b) => sortKo(a.studentName, b.studentName));
    const auto = S.lastAuto;

    $('blToday').innerHTML =
      '<div class="bl-bar">' +
      '<label class="bl-f"><span>기준일</span><input type="date" class="bl-in" id="blTdDate" value="' + d + '"></label>' +
      '<div class="bl-f"><span>관</span><div class="bl-seg" id="blTdBranch">' + ['', '평촌관', '산본관'].map((b) => '<button type="button" data-v="' + b + '" class="' + (u.branch === b ? 'on' : '') + '">' + (b || '전체') + '</button>').join('') + '</div></div>' +
      '<div class="sp"></div><button class="btn btn-secondary btn-sm" onclick="BL.reload(initBillToday)">↻ 새로고침</button></div>' +
      '<h3 style="margin:0 0 12px;font-size:18px;">' + d.replace(/^(\d+)-(\d+)-(\d+)$/, (m, y, mo, da) => y + '년 ' + Number(mo) + '월 ' + Number(da) + '일') + ' 수납 현황' + (u.branch ? ' · ' + u.branch : '') + '</h3>' +
      '<div class="bl-kpis">' +
      '<div class="bl-kpi"><h4>납부 현황<button type="button" onclick="adminOpenMenu(\'billreceipt\')">현금영수증 ›</button></h4><table><tr><th></th><th>전일</th><th>당일</th><th>월누계</th></tr>' +
      '<tr><td>건수</td><td>' + pPrev.n + '</td><td>' + pDay.n + '</td><td>' + pMon.n + '</td></tr>' +
      '<tr><td>금액</td><td>' + won(pPrev.a) + '</td><td class="big">' + won(pDay.a) + '</td><td class="big">' + won(pMon.a) + '</td></tr></table></div>' +
      '<div class="bl-kpi"><h4>미납 현황<button type="button" onclick="adminOpenMenu(\'billunpaid\')">미납 조회 ›</button></h4><table><tr><th></th><th>이전 미납</th><th>당일 미납</th></tr>' +
      '<tr><td>건수</td><td class="red">' + before.length + '</td><td>' + onDay.length + '</td></tr>' +
      '<tr><td>금액</td><td class="red big">' + won(sumR(before)) + '</td><td>' + won(sumR(onDay)) + '</td></tr></table></div>' +
      '<div class="bl-kpi"><h4>' + Number(ymOf(d).slice(5)) + '월 청구 대비 납입</h4><table><tr><th></th><th>청구</th><th>납입</th><th>납입률</th></tr>' +
      '<tr><td>건수</td><td>' + monC.length + '</td><td>' + monC.filter((c) => c.status === '완납').length + '</td><td></td></tr>' +
      '<tr><td>금액</td><td>' + won(monAmt) + '</td><td>' + won(monPaid) + '</td><td class="big">' + (monAmt ? (monPaid / monAmt * 100).toFixed(1) : '0.0') + '%</td></tr></table></div>' +
      '<div class="bl-kpi"><h4>학생 인원<button type="button" onclick="adminOpenMenu(\'billstudent\')">학생 수납 ›</button></h4><table><tr><th></th><th>재원</th><th>휴원</th><th>이번달 신규</th><th>이번달 퇴원</th></tr>' +
      '<tr><td>인원</td><td class="big">' + cnt('재원') + '</td><td>' + cnt('휴원') + '</td><td>' + joined + '</td><td>' + left + '</td></tr></table>' +
      (noPayDay ? '<div class="bl-note" style="margin-top:8px;color:var(--bl-amber);">※ 납입일이 없는 재원생 ' + noPayDay + '명 — 자동 발생이 안 돼요</div>' : '') + '</div>' +
      '<div class="bl-kpi"><h4>현금영수증</h4><table><tr><th></th><th>이번 달 미발행</th></tr><tr><td>건수</td><td class="' + (cashWait ? 'red ' : '') + 'big">' + cashWait + '</td></tr></table></div>' +
      '<div class="bl-kpi"><h4>수강료 자동 발생<button type="button" onclick="BL.runAuto()">지금 실행</button></h4><div class="bl-note">' +
      (auto && auto.error ? '<span style="color:var(--bl-red)">실패: ' + esc(auto.error) + '</span>' : auto ? '이번 접속에서 ' + (S.autoMade || 0) + '건 새로 발생' : '아직 실행 전') +
      '<br>매월 ' + (S.settings.genDay || 20) + '일에 다음 달 수강료가 생겨요 · 시작 월 ' + esc(S.settings.autoStartMonth) + '</div></div>' +
      '</div>' +
      '<div class="card"><h3>오늘 납입 (' + dayPays.length + '건)</h3>' + payTable(dayPays, true) + '</div>' +
      '<div class="card"><h3>기한 지난 미납 (' + overdue.length + '건 · ' + won(sumR(overdue)) + '원)</h3>' + chargeList(overdue, d) + '</div>' +
      '<div class="card"><h3>납입 안내 카톡 대상 — 납입일 ' + nd + '일 전 (' + notify.length + '건)</h3><div class="bl-note" style="margin-bottom:8px;">' + shortD(addDays(d, nd)) + ' 납입 예정인 미납 청구예요. 카카오 알림톡·결제 연동 뒤에는 이 학생들에게 납입 안내와 인터넷 결제 링크가 자동으로 가요.</div>' + chargeList(notify, d) + '</div>' +
      '<div class="card"><h3>7일 안에 납입 예정 (' + upcoming.length + '건)</h3>' + chargeList(upcoming, d) + '</div>';

    $('blTdDate').onchange = (e) => { u.date = e.target.value || today(); renderToday(); };
    $('blTdBranch').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; u.branch = b.dataset.v; renderToday(); };
  }
  function payTable(list, showStudent) {
    if (!list.length) return '<div class="bl-empty">없어요</div>';
    return '<div class="bl-tw mid"><table class="bl-t"><thead><tr>' + (showStudent ? '<th>학생</th>' : '') + '<th>납입기한</th><th>납입일</th><th>구분</th><th class="r">금액</th><th>형태</th><th>내역</th><th>현금영수증</th><th>처리자</th>' + (showStudent ? '' : '<th></th>') + '</tr></thead><tbody>' +
      list.map((p) => '<tr class="' + (p.canceled ? 'off' : '') + '">' +
        (showStudent ? '<td><button class="lnk" onclick="BL.openStudent(\'' + p.bsId + '\')">' + esc(p.studentName) + '</button> <small style="color:var(--muted)">' + branchShort(p.branch) + '</small></td>' : '') +
        '<td>' + dueCell(p) + '</td><td>' + shortD(p.date) + paidLate(p) + '</td><td>' + (p.kind === '환불' ? '<span class="bl-st unpaid">환불</span>' : p.canceled ? '<span class="bl-st cancel">취소</span>' : '납입') + '</td>' +
        '<td class="r"><b>' + won(p.amount) + '</b></td><td>' + methodBadge(p.method) + (p.cardCompany ? ' <small>' + esc(p.cardCompany) + '</small>' : '') + (p.biz ? ' <small class="bl-tag gray">' + esc(p.biz) + '</small>' : '') + onlineCell(p) + '</td>' +
        '<td class="wrap">' + esc((p.allocations || []).map((a) => a.title).join(', ') || p.memo || '') + '</td>' +
        '<td>' + cashCell(p) + '</td><td>' + esc(p.by || '') + '</td>' +
        (showStudent ? '' : '<td>' + (p.canceled ? '<small style="color:var(--muted)">' + esc(p.canceledBy || '') + ' 취소</small>' : '<button class="bl-mini red" onclick="BL.cancelPay(\'' + p.id + '\')">' + (p.kind === '환불' ? '환불 취소' : '납입 취소') + '</button>') + '</td>') +
        '</tr>').join('') + '</tbody></table></div>';
  }
  // 온라인 결제(토스) 표시 — 영수증 링크 · 토스에서 취소된 결제 경고 · 초과 납입 경고
  function onlineCell(p) {
    const o = p.online; if (!o) return '';
    let h = '';
    if (o.receiptUrl) h += ' <a class="bl-mini" href="' + esc(o.receiptUrl) + '" target="_blank" rel="noopener">영수증</a>';
    if (o.test) h += ' <small class="bl-tag gray">테스트</small>';
    if (p.onlineCanceled && !p.canceled) h += '<br><b style="color:var(--bl-red)">※ 토스에서 ' + esc(p.onlineCanceled.status) + ' (' + won(p.onlineCanceled.amount) + '원) — 확인 후 납입 취소</b>';
    if (p.overpaid) h += '<br><b style="color:var(--bl-red)">※ 초과 납입 ' + won(p.overpaid) + '원</b>';
    return h;
  }
  // 납입 기록의 납입기한 (연결된 청구에서 · 여러 건이면 가장 빠른 것)
  function payDues(p) {
    return (p.allocations || []).map((a) => a.dueDate || (S.charges.get(a.chargeId) || {}).dueDate || '').filter(Boolean).sort();
  }
  function dueCell(p) {
    const d = payDues(p);
    if (!d.length) return '<span style="color:var(--muted)">-</span>';
    return shortD(d[0]) + (d.length > 1 && d[d.length - 1] !== d[0] ? ' <small style="color:var(--muted)">외 ' + (new Set(d).size - 1) + '</small>' : '');
  }
  function paidLate(p) {
    const d = payDues(p)[0];
    if (!d || !p.date || p.kind === '환불') return '';
    const n = daysBetween(d, p.date);
    if (n > 0) return ' <small style="color:var(--bl-red);font-weight:700">(' + n + '일 늦음)</small>';
    if (n < 0) return ' <small style="color:var(--bl-green)">(' + (-n) + '일 먼저)</small>';
    return ' <small style="color:var(--bl-green)">(당일)</small>';
  }
  function cashCell(p) {
    if (p.canceled || p.kind === '환불') return '';
    const c = p.cash || {};
    if (!c.need) return '<button class="bl-mini" title="현금영수증 발행 대상으로 표시" onclick="BL.cashToggleNeed(\'' + p.id + '\',true)">대상 아님</button>';
    if (c.issued) return '<button class="bl-mini" title="' + esc(c.approvalNo || '') + '" onclick="BL.cashUnissue(\'' + p.id + '\')"><span style="color:var(--bl-green);font-weight:700">발행 ✓</span> ' + shortD(c.issuedDate) + '</button>';
    return '<button class="bl-mini red" onclick="BL.cashIssue(\'' + p.id + '\')"><span style="color:var(--bl-red);font-weight:700">미발행</span> → 발행 완료</button>';
  }
  function chargeList(list, ref) {
    if (!list.length) return '<div class="bl-empty">없어요</div>';
    const ph = (id) => { const s = studentById(id); return s ? (s.parentPhone || s.phone || '') : ''; };
    return '<div class="bl-tw mid"><table class="bl-t"><thead><tr><th>학생</th><th>관</th><th>내역</th><th>납입기한</th><th class="r">청구액</th><th class="r">남은 금액</th><th>상태</th><th>미납 사유</th><th>학부모 연락처</th></tr></thead><tbody>' +
      list.map((c) => '<tr><td><button class="lnk" onclick="BL.openStudent(\'' + c.bsId + '\')">' + esc(c.studentName) + '</button></td><td>' + branchShort(c.branch) + '</td><td>' + esc(c.title) + '</td>' +
        '<td>' + shortD(c.dueDate) + (c.dueDate < ref ? ' <small style="color:var(--bl-red)">(' + daysBetween(c.dueDate, ref) + '일)</small>' : '') + '</td>' +
        '<td class="r">' + won(c.amount) + '</td><td class="r"><b>' + won(remain(c)) + '</b></td><td>' + stBadge(c, ref) + '</td>' +
        '<td class="wrap">' + esc(c.unpaidReason || '') + '</td><td>' + esc(ph(c.bsId)) + '</td></tr>').join('') + '</tbody></table></div>';
  }

  // ── 현금영수증 표시 (여러 화면 공용) ──
  async function payDoc(id) { const sn = await getDoc(doc(db, C.payments, id)); if (!sn.exists()) throw new Error('납입 기록이 없어요'); return { id, ...sn.data() }; }
  BL.cashIssue = (id) => {
    modal({ title: '현금영수증 발행 완료', body:
      '<div class="row"><label class="bl-f"><span>발행일</span><input type="date" class="bl-in" data-k="d" value="' + today() + '"></label>' +
      '<label class="bl-f"><span>승인번호 (선택)</span><input class="bl-in" data-k="no"></label></div>' +
      '<div class="bl-note">카드기에서 발행한 뒤 여기 표시만 해 두면 돼요.</div>',
      buttons: [{ label: '취소' }, { label: '발행 완료로 표시', cls: 'btn-primary', onClick: async (r) => {
        const p = await payDoc(id);
        await updateDoc(doc(db, C.payments, id), { cash: { ...(p.cash || {}), need: true, issued: true, issuedDate: val(r, '[data-k=d]') || today(), approvalNo: val(r, '[data-k=no]'), issuedBy: who() } });
        toast('현금영수증 발행 완료로 표시했어요'); rerenderAll();
      } }] });
  };
  BL.cashUnissue = async (id) => {
    if (!confirm('발행 완료 표시를 되돌릴까요?')) return;
    try { const p = await payDoc(id); await updateDoc(doc(db, C.payments, id), { cash: { ...(p.cash || {}), issued: false, issuedDate: '', approvalNo: '' } }); rerenderAll(); } catch (e) { fail(e); }
  };
  BL.cashToggleNeed = async (id, need) => {
    try { const p = await payDoc(id); await updateDoc(doc(db, C.payments, id), { cash: { ...(p.cash || {}), need: !!need, issued: need ? !!(p.cash && p.cash.issued) : false } }); rerenderAll(); } catch (e) { fail(e); }
  };
  BL.cancelPay = async (id) => {
    try {
      const p = await payDoc(id);
      if (!confirm(p.studentName + ' ' + won(p.amount) + '원 ' + (p.kind === '환불' ? '환불 기록' : '납입') + '을 취소할까요?' + (p.kind === '환불' ? '\n환불한 돈이 납입 합계에 다시 더해져요.' : '\n연결된 청구는 다시 미납으로 돌아가요.'))) return;
      await cancelPayment(p); toast('취소했어요'); rerenderAll();
    } catch (e) { fail(e); }
  };

  // ═════════════════════════════════════════════════════════
  // 2) 학생 수납
  // ═════════════════════════════════════════════════════════
  window.initBillStudent = async function () {
    const root = $('blStudent'); if (!root) return;
    if (!root.dataset.built) {
      root.dataset.built = '1';
      root.innerHTML =
        '<div class="bl-split"><aside class="bl-side">' +
        '<input class="bl-in" id="blSq" placeholder="이름 · 전화번호 · 반 검색">' +
        '<div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;"><div class="bl-seg" id="blSf">' + ['재원', '휴원', '퇴원', '전체'].map((x) => '<button type="button" data-v="' + x + '">' + x + '</button>').join('') + '</div>' +
        '<select class="bl-in" id="blSb" style="flex:1;"><option value="">전체 관</option><option>평촌관</option><option>산본관</option></select></div>' +
        '<div class="bl-slist" id="blSlist"></div>' +
        '<div style="display:flex;flex-direction:column;gap:6px;margin-top:10px;">' +
        '<button class="btn btn-secondary btn-sm" onclick="BL.newStudent()">+ 수납 학생 직접 추가</button>' +
        '<button class="btn btn-secondary btn-sm" onclick="BL.importFromHomepage()">⇣ 홈페이지 학생 불러오기</button></div>' +
        '</aside><div id="blScard"><div class="card"><div class="bl-empty">왼쪽에서 학생을 고르세요.</div></div></div></div>';
      $('blSq').oninput = (e) => { S.ui.student.q = e.target.value; renderSlist(); };
      $('blSf').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; S.ui.student.filter = b.dataset.v; renderSlist(); };
      $('blSb').onchange = (e) => { S.ui.student.branch = e.target.value; renderSlist(); };
    }
    $('blSlist').innerHTML = '<div class="bl-empty">불러오는 중...</div>';
    try { await loadAll(); renderSlist(); if (S.cur.student) renderScard(); } catch (e) { fail(e); }
  };
  function renderSlist() {
    const u = S.ui.student;
    $('blSf').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === u.filter));
    const q = (u.q || '').replace(/\s+/g, '').toLowerCase();
    const openBy = {};
    S.charges.forEach((c) => { if (c.status !== '취소' && remain(c) > 0 && c.dueDate < today()) openBy[c.bsId] = true; });
    const list = S.students.filter((s) => (u.filter === '전체' || s.status === u.filter) && (!u.branch || s.branch === u.branch) &&
      (!q || (s.name + (s.parentPhone || '') + (s.phone || '') + classNames(s) + (s.acaNo || '')).replace(/[\s-]/g, '').toLowerCase().includes(q.replace(/-/g, ''))))
      .sort((a, b) => sortKo(a.name, b.name));
    $('blSlist').innerHTML = (list.length ? list.map((s) =>
      '<div class="bl-sitem' + (S.cur.student === s.id ? ' on' : '') + (s.status !== '재원' ? ' off' : '') + '" onclick="BL.openStudent(\'' + s.id + '\',true)">' +
      '<span class="n">' + esc(s.name) + '</span><span class="m">' + esc(branchShort(s.branch)) + ' · ' + esc(classNames(s)) + '</span>' + (openBy[s.id] ? '<span class="d" title="기한 지난 미납"></span>' : '') + '</div>').join('')
      : '<div class="bl-empty">' + (S.students.length ? '해당하는 학생이 없어요' : '아직 수납 학생이 없어요.<br>아래 "홈페이지 학생 불러오기"를 눌러 주세요.') + '</div>');
  }
  BL.openStudent = async (id, inPlace) => {
    S.cur.student = id;
    if (!inPlace) { adminOpenMenu('billstudent'); return; }
    renderSlist(); renderScard();
  };
  async function renderScard() {
    const s = studentById(S.cur.student);
    const box = $('blScard'); if (!s) { box.innerHTML = '<div class="card"><div class="bl-empty">학생을 찾을 수 없어요.</div></div>'; return; }
    box.innerHTML = '<div class="card"><div class="bl-empty">불러오는 중...</div></div>';
    const [cs, ps] = await Promise.all([
      getDocs(query(collection(db, C.charges), where('bsId', '==', s.id))),
      getDocs(query(collection(db, C.payments), where('bsId', '==', s.id))),
    ]);
    if (S.cur.student !== s.id) return;
    const charges = cs.docs.map((d) => ({ id: d.id, ...d.data() }));
    charges.forEach((c) => S.charges.set(c.id, c));
    charges.sort((a, b) => sortKo(b.dueDate || '', a.dueDate || ''));
    const pays = ps.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => sortKo((b.date || '') + (b.createdAt ? b.createdAt.seconds : ''), (a.date || '') + (a.createdAt ? a.createdAt.seconds : '')));
    const u = S.ui.student;
    const openC = charges.filter((c) => c.status !== '취소' && remain(c) > 0);
    const shown = u.chargeView === 'open' ? openC.slice().sort((a, b) => sortKo(a.dueDate, b.dueDate)) : charges;
    const totPaid = pays.filter((p) => !p.canceled).reduce((a, p) => a + (p.amount || 0), 0);
    const hp = (window.studentsCache || (typeof studentsCache !== 'undefined' ? studentsCache : [])).find((x) => x.id === s.studentId);
    const t = today();
    S.cur.charges = charges; S.cur.pays = pays;

    const openSum = openC.reduce((a, c) => a + remain(c), 0);
    const overN = openC.filter((c) => c.dueDate && c.dueDate < t).length;
    const tab = u.tab || 'charges';
    const tabs = [['charges', '청구 · 미납', openC.length], ['pays', '납입 이력', pays.filter((p) => !p.canceled).length], ['enroll', '수강반', activeEnrolls(s).length], ['profile', '기본 정보', '']];
    let body = '';
    if (tab === 'charges') body =
      '<div class="bl-head" style="margin-bottom:8px;"><div class="bl-seg" id="blCv"><button type="button" data-v="open" class="' + (u.chargeView === 'open' ? 'on' : '') + '">남은 것 (' + openC.length + ')</button><button type="button" data-v="all" class="' + (u.chargeView !== 'open' ? 'on' : '') + '">전체 (' + charges.length + ')</button></div>' +
      '<span class="bl-note">체크한 청구만 납입·결제 링크에 들어가요. 체크 안 하면 남은 청구 전부예요.</span></div>' +
      (shown.length ? '<div class="bl-tw mid"><table class="bl-t"><thead><tr><th class="c"><input type="checkbox" id="blCall"></th><th>내역</th><th>납입기한</th><th>납입일</th><th class="r">청구액</th><th class="r">납입액</th><th class="r">남은 금액</th><th>상태</th><th>미납 사유 · 메모</th><th></th></tr></thead><tbody>' +
        shown.map((c) => { const can = c.status !== '취소' && remain(c) > 0; return '<tr class="' + (c.status === '취소' ? 'off' : '') + '">' +
          '<td class="c">' + (can ? '<input type="checkbox" class="blCk" value="' + c.id + '">' : '') + '</td>' +
          '<td>' + esc(c.title) + (c.auto ? ' <small class="bl-tag gray">자동</small>' : '') + '</td><td>' + shortD(c.dueDate) + '</td>' +
          '<td>' + (c.lastPaidAt && (c.paid || 0) > 0 ? shortD(c.lastPaidAt) + (c.lastPaidAt > c.dueDate ? ' <small style="color:var(--bl-red)">(' + daysBetween(c.dueDate, c.lastPaidAt) + '일 늦음)</small>' : '') : '') + '</td>' +
          '<td class="r">' + won(c.amount) + '</td><td class="r">' + won(c.paid) + '</td><td class="r"><b>' + won(c.status === '취소' ? 0 : remain(c)) + '</b></td><td>' + stBadge(c, t) + '</td>' +
          '<td class="wrap">' + esc([c.unpaidReason, c.note].filter(Boolean).join(' · ')) + '</td>' +
          '<td>' + (c.status === '취소' ? '' : '<button class="bl-mini" onclick="BL.editCharge(\'' + c.id + '\')">변경</button> <button class="bl-mini" onclick="BL.reasonCharge(\'' + c.id + '\')">사유</button> ' + ((c.paid || 0) > 0 ? '' : '<button class="bl-mini red" onclick="BL.cancelChargeUI(\'' + c.id + '\')">취소</button>')) + '</td></tr>'; }).join('') +
        '</tbody></table></div>' : '<div class="bl-empty">' + (u.chargeView === 'open' ? '남은 청구가 없어요 ' : '청구 기록이 없어요') + '</div>');
    else if (tab === 'pays') body = payTable(pays, false);
    else if (tab === 'enroll') body =
      '<div class="bl-head" style="margin-bottom:8px;"><span class="bl-note">수강료 − 할인 = 매달 청구액. 자동이 켜져 있으면 납입일 기준으로 매달 청구가 생겨요.</span>' +
      '<div class="sum"><button class="btn btn-secondary btn-sm" onclick="BL.addEnroll()">+ 수강반 추가</button></div></div>' + enrollTable(s);
    else body =
      '<div class="bl-profile" id="blProf">' +
      fld('이름', 'name', s.name) + fldSel('관', 'branch', ['평촌관', '산본관'], s.branch) + fld('학년', 'grade', s.grade, '예: 고2') + fld('학교', 'school', s.school) +
      fld('학부모 연락처', 'parentPhone', s.parentPhone) + fld('학생 연락처', 'phone', s.phone) + fldSel('상태', 'status', ['재원', '휴원', '퇴원'], s.status) + fld('매월 납입일', 'payDay', s.payDay || '', '1~31', 'num') +
      fld('입학일', 'joinDate', s.joinDate, '', 'date') + fld('퇴원일', 'leaveDate', s.leaveDate, '', 'date') + fld('아카 학생번호', 'acaNo', s.acaNo, '아카 이전 때 사용') +
      '<label class="bl-f"><span>홈페이지 학생 연결</span><select class="bl-in" data-p="studentId">' + hpOptions(s.studentId) + '</select></label>' +
      '<label class="bl-f span4"><span>메모</span><textarea class="bl-in" rows="2" data-p="memo">' + esc(s.memo || '') + '</textarea></label></div>' +
      '<div style="display:flex;gap:8px;margin-top:12px;"><button class="btn btn-primary btn-sm" onclick="BL.saveProfile()">기본 정보 저장</button>' +
      '<span class="sp" style="flex:1"></span><button class="btn btn-danger btn-sm" onclick="BL.deleteStudent()">수납 학생 삭제</button></div>';

    box.innerHTML =
      // 위: 학생 요약 + 큰 기능 버튼 (누르면 창이 따로 열림)
      '<div class="card bl-sum"><div class="bl-head"><h3>' + esc(s.name) + '</h3><span class="bl-tag">' + esc(s.branch || '관 미지정') + '</span>' +
      '<span class="bl-tag ' + (s.status === '재원' ? 'gold' : 'gray') + '">' + esc(s.status || '') + '</span>' +
      '<span class="bl-tag gray">' + esc(classNames(s)) + '</span>' +
      (s.payDay ? '<span class="bl-tag">매월 ' + s.payDay + '일 납입</span>' : '<span class="bl-tag gray" style="color:var(--bl-red)">납입일 없음 · 자동 발생 안 됨</span>') +
      (hp ? '<span class="bl-tag gray">' + (hp.status === '퇴원' ? '홈페이지 퇴원' : '홈페이지 연결됨') + '</span>' : '') + '</div>' +
      '<div class="bl-kpis"><div class="k red"><span>남은 금액</span><b>' + won(openSum) + '원</b><small>' + openC.length + '건' + (overN ? ' · 기한 지남 ' + overN + '건' : '') + '</small></div>' +
      '<div class="k"><span>총 납입</span><b>' + won(totPaid) + '원</b><small>' + pays.filter((p) => !p.canceled && p.kind !== '환불').length + '번</small></div></div>' +
      '<div class="bl-acts">' +
      '<button class="bl-act pay" onclick="BL.paySelected()"><b>납입 처리</b><small>카드 · 현금 · 계좌이체</small></button>' +
      '<button class="bl-act" onclick="BL.payLink()"><b>결제 링크 보내기</b><small>학부모 휴대폰 결제</small></button>' +
      '<button class="bl-act" onclick="BL.addChargeCur()"><b>청구 추가</b><small>단기 · 특강 · 과외 · 교재</small></button>' +
      '<button class="bl-act" onclick="BL.refund()"><i>↩️</i><b>환불 기록</b><small>환불 · 이월</small></button>' +
      '</div></div>' +
      // 아래: 탭 — 누른 것 하나만 보임
      '<div class="card"><div class="bl-tabs" id="blStab">' + tabs.map((x) => '<button type="button" data-t="' + x[0] + '" class="' + (tab === x[0] ? 'on' : '') + '">' + x[1] + (x[2] !== '' ? ' <small>' + x[2] + '</small>' : '') + '</button>').join('') + '</div>' +
      body + '</div>';
    // 홈페이지와 연결된 학생: 기본 정보는 홈페이지 학생 정보에서만 고침 (여기서는 잠금)
    if (hp) {
      HP_FIELDS.forEach((k) => { const el = box.querySelector('#blProf [data-p="' + k + '"]'); if (el) { el.disabled = true; el.title = '홈페이지 학생 정보(관리자 화면)에서 고치면 자동으로 바뀌어요'; } });
      const pr = $('blProf'); if (pr) pr.insertAdjacentHTML('afterbegin', '<div class="bl-note span4" style="margin-bottom:4px;">이름·관·학년·학교·연락처는 홈페이지 학생 정보가 기준이라 여기서는 잠겨 있어요. 관리자 화면 학생 관리에서 고치면 자동으로 맞춰져요.' + (hp.status === '퇴원' ? ' <b style="color:var(--bl-red)">홈페이지에서 퇴원 처리된 학생이에요.</b>' : '') + '</div>');
    }

    $('blStab').onclick = (e) => { const b = e.target.closest('button[data-t]'); if (!b) return; u.tab = b.dataset.t; renderScard(); };
    if ($('blCv')) $('blCv').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; u.chargeView = b.dataset.v; renderScard(); };
    const all = $('blCall'); if (all) all.onchange = () => box.querySelectorAll('.blCk').forEach((x) => { x.checked = all.checked; });
  }
  function fld(label, key, v, ph, type) {
    return '<label class="bl-f"><span>' + label + '</span><input class="bl-in' + (type === 'num' ? ' num' : '') + '" ' + (type === 'date' ? 'type="date" ' : '') + 'data-p="' + key + '" value="' + esc(v || '') + '" placeholder="' + esc(ph || '') + '"></label>';
  }
  function fldSel(label, key, list, v) { return '<label class="bl-f"><span>' + label + '</span><select class="bl-in" data-p="' + key + '">' + opts(list, v || '', '선택') + '</select></label>'; }
  // ── 홈페이지 ↔ 수납 연동 ───────────────────────────────────
  //  · 학생 기본 정보(이름·관·학년·학교·연락처)는 홈페이지 학생 정보가 기준 → 수납에 자동 반영
  //    (연결된 학생은 수납 화면에서 이 칸들을 고칠 수 없게 잠금 — 한 곳에서만 고치면 됨)
  //  · 홈페이지에 새로 등록된 학생 → 수납 학생으로 자동 추가 (아카에서 가져온 같은 이름 학생이 있으면 그 학생에 연결)
  //  · 홈페이지에서 퇴원 → 수납도 퇴원 / 수납에서 퇴원 → 홈페이지도 퇴원 (기록 보존, 로그인만 막힘)
  //  · 퇴원하면 퇴원일 뒤가 기한인 미납 수강료는 취소 · 퇴원일까지의 미납과 교재비는 그대로 남음 (billing-leave.js)
  //  · 테스트 모드(test_)에서는 홈페이지 쪽은 바꾸지 않음 (홈페이지 → 수납 방향만 반영)
  const HP_FIELDS = ['name', 'branch', 'grade', 'school', 'phone', 'parentPhone'];
  function hpAll() { try { return (typeof studentsCache !== 'undefined' ? studentsCache : []) || []; } catch (e) { return []; } }
  function hpList() { return hpAll().filter((x) => x.status !== '퇴원'); }   // 재원 홈페이지 학생
  function hpById(id) { return id ? hpAll().find((x) => x.id === id) : null; }
  function hpFieldsOf(x) { const o = {}; HP_FIELDS.forEach((k) => { o[k] = String(x[k] == null ? '' : x[k]); }); return o; }

  async function applyLeave(s, date, extra) {
    if (!window.billLeave) throw new Error('퇴원 처리 코드를 불러오지 못했어요. 새로고침해 주세요');
    Object.assign(s, await window.billLeave.leaveBillStudent(P, s, date, extra));
    const r = window.billLeave.last; window.billLeave.last = null;
    if (r) r.ids.forEach((id) => { const c = S.charges.get(id); if (c) S.charges.set(id, { ...c, status: '취소', cancelReason: '퇴원으로 취소' }); });
    return r;
  }
  async function applyRestore(s) {
    if (!window.billLeave) throw new Error('퇴원 처리 코드를 불러오지 못했어요. 새로고침해 주세요');
    Object.assign(s, await window.billLeave.restoreBillStudent(P, s));
    (await getDocs(query(collection(db, C.charges), where('bsId', '==', s.id)))).forEach((d) => S.charges.set(d.id, { id: d.id, ...d.data() }));
  }
  // 수납에서 퇴원/복귀 → 홈페이지 학생도 같이 (실제 운영일 때만)
  async function pushHomepageStatus(s, leave, date) {
    const hp = hpById(s.studentId);
    if (!hp) return '';
    if (P) return ' · 테스트 모드라 홈페이지는 그대로';
    if (leave ? hp.status === '퇴원' : hp.status !== '퇴원') return '';
    try {
      await httpsCallable(functionsInstance, leave ? 'withdrawStudent' : 'restoreStudent')({ uid: hp.id, leaveDate: date });
      hp.status = leave ? '퇴원' : '재원'; if (leave) hp.leaveDate = date;
      return leave ? ' · 홈페이지도 퇴원 처리' : ' · 홈페이지도 복귀';
    } catch (e) { alert('홈페이지 ' + (leave ? '퇴원' : '복귀') + ' 처리 실패: ' + (e.message || e) + '\n관리자 화면 학생 관리에서 직접 해 주세요.'); return ''; }
  }

  // 수납 메뉴를 처음 열 때(새로고침 포함) 홈페이지 명단과 자동으로 맞춤
  async function syncWithHomepage(F) {
    const all = hpAll();
    if (!all.length) return null;
    const r = { added: 0, linked: 0, left: 0, updated: 0, unsure: [] };
    const hpIds = new Map(all.map((x) => [x.id, x]));
    const linkedIds = new Set(S.students.map((s) => s.studentId).filter(Boolean));
    const norm = (n) => String(n || '').replace(/\s+/g, '');
    // 1) 연결된 학생: 퇴원·삭제 반영 + 기본 정보 맞추기
    for (const s of S.students) {
      if (!s.studentId) continue;
      const hp = hpIds.get(s.studentId);
      try {
        if (!hp) {   // 홈페이지에서 완전 삭제됨 → 수납은 퇴원 + 연결 끊기 (수납 기록은 그대로)
          const ex = { studentId: '', hpLeftId: s.studentId, hpLeftAt: today() };
          if (s.status !== '퇴원') { await applyLeave(s, today(), ex); r.left++; }
          else { await updateDoc(doc(db, C.students, s.id), ex); Object.assign(s, ex); }
          continue;
        }
        if (hp.status === '퇴원' && s.status !== '퇴원') { await applyLeave(s, hp.leaveDate || today()); r.left++; }
        const want = hpFieldsOf(hp), patch = {};
        HP_FIELDS.forEach((k) => { if (want[k] && String(s[k] == null ? '' : s[k]) !== want[k]) patch[k] = want[k]; });
        if (Object.keys(patch).length) { await updateDoc(doc(db, C.students, s.id), patch); Object.assign(s, patch); r.updated++; }
      } catch (e) { console.warn('[수납 연동]', s.name, e); }
    }
    // 2) 홈페이지 재원 학생인데 수납에 없음 → 같은 이름(연결 안 된) 학생에 연결, 없으면 새로 추가
    const todo = all.filter((x) => x.status !== '퇴원' && !linkedIds.has(x.id));
    for (const x of todo) {
      try {
        const cand = S.students.filter((s) => !s.studentId && norm(s.name) === norm(x.name) && (!s.branch || !x.branch || s.branch === x.branch));
        if (cand.length === 1) {
          const s = cand[0];
          const patch = { studentId: x.id };
          Object.entries(hpFieldsOf(x)).forEach(([k, v]) => { if (v) patch[k] = v; });
          await updateDoc(doc(db, C.students, s.id), patch); Object.assign(s, patch); r.linked++;
          continue;
        }
        if (cand.length > 1) { r.unsure.push(x.name); continue; }   // 동명이인 → 학생 수납에서 직접 연결
        let cls = x.classGroup ? S.classes.find((c) => c.name === x.classGroup && c.branch === x.branch) : null;
        if (x.classGroup && !cls) {
          const cd = { name: x.classGroup, branch: x.branch || '', category: guessCategory(x.branch, x.classGroup), teacherName: x.teacherName || '', fee: 0, active: true, createdAt: F.serverTimestamp() };
          const cref = await addDoc(collection(db, C.classes), cd); cls = { id: cref.id, ...cd }; S.classes.push(cls);
        }
        const data = { ...hpFieldsOf(x), studentId: x.id, status: '재원', payDay: null, acaNo: '', memo: '', joinDate: today(),
          enrollments: cls ? [{ id: uid(), classId: cls.id, className: cls.name, fee: cls.fee || 0, discount: 0, discountReason: '', start: today(), end: '', auto: true }] : [],
          createdAt: F.serverTimestamp(), createdBy: '홈페이지 자동 연동' };
        const ref = await addDoc(collection(db, C.students), data);
        S.students.push({ id: ref.id, ...data }); r.added++;
      } catch (e) { console.warn('[수납 연동] 추가 실패', x.name, e); }
    }
    return r;
  }
  function syncMsg(r) {
    if (!r) return '';
    const a = [];
    if (r.added) a.push('새 학생 ' + r.added + '명 추가');
    if (r.linked) a.push(r.linked + '명 홈페이지 계정 연결');
    if (r.left) a.push(r.left + '명 퇴원 반영');
    if (r.updated) a.push(r.updated + '명 정보 맞춤');
    if (r.unsure.length) a.push('동명이인 직접 연결 필요: ' + r.unsure.join(', '));
    return a.length ? '홈페이지 연동 · ' + a.join(' · ') : '';
  }

  function hpOptions(cur) {
    const base = hpList(); const curHp = hpById(cur); if (curHp && !base.includes(curHp)) base.push(curHp);   // 퇴원한 연결 학생도 목록에 유지
    const list = base.slice().sort((a, b) => sortKo(a.name, b.name)).map((x) => ({ v: x.id, l: x.name + ' · ' + (x.grade || '') + ' · ' + branchShort(x.branch) + (x.classGroup ? ' · ' + x.classGroup : '') + (x.status === '퇴원' ? ' · 퇴원' : '') }));
    return opts(list, cur || '', '연결 안 함');
  }
  function enrollTable(s) {
    const list = (s.enrollments || []).slice().sort((a, b) => sortKo(b.start || '', a.start || ''));
    if (!list.length) return '<div class="bl-empty">수강반이 없어요. "+ 수강반 추가"로 반과 수강료를 넣어 주세요.</div>';
    const t = today();
    return '<div class="bl-tw"><table class="bl-t"><thead><tr><th>반</th><th>시작</th><th>종료</th><th class="r">수강료</th><th class="r">할인</th><th>할인 사유</th><th class="r">매달 청구</th><th class="c">납입일</th><th class="c">자동</th><th></th></tr></thead><tbody>' +
      list.map((e) => { const ended = e.end && e.end < t; return '<tr class="' + (ended ? 'off' : '') + '"><td><b>' + esc(e.className) + '</b></td><td>' + shortD(e.start) + '</td><td>' + (e.end ? '<span style="color:var(--bl-red)">' + shortD(e.end) + '</span>' : '수강 중') + '</td>' +
        '<td class="r">' + won(e.fee) + '</td><td class="r">' + (e.discount ? won(e.discount) : '') + '</td><td>' + esc(e.discountReason || '') + '</td>' +
        '<td class="r"><b>' + won((e.fee || 0) - (e.discount || 0)) + '</b></td><td class="c">' + (e.payDay ? '매월 ' + e.payDay + '일' : (s.payDay ? '<span style="color:var(--muted)">' + s.payDay + '일 (학생)</span>' : '')) + '</td><td class="c">' + (e.auto === false ? '꺼짐' : '<span style="color:var(--bl-green);font-weight:700">켜짐</span>') + '</td>' +
        '<td><button class="bl-mini" onclick="BL.editEnroll(\'' + e.id + '\')">수정</button> ' + (e.end ? '' : '<button class="bl-mini" onclick="BL.endEnroll(\'' + e.id + '\')">수강 종료</button> ') + '<button class="bl-mini" onclick="BL.chargeForEnroll(\'' + e.id + '\')">수강료 발생</button></td></tr>'; }).join('') +
      '</tbody></table></div>';
  }
  async function saveStudent(s, patch) {
    const F = await fsx();
    await updateDoc(doc(db, C.students, s.id), { ...patch, updatedAt: F.serverTimestamp(), updatedBy: who() });
    Object.assign(s, patch);
  }
  BL.saveProfile = async () => {
    const s = studentById(S.cur.student); if (!s) return;
    const root = $('blProf'); const p = {};
    root.querySelectorAll('[data-p]').forEach((el) => { p[el.dataset.p] = el.value.trim(); });
    if (!p.name) { alert('이름을 넣어 주세요'); return; }
    p.payDay = p.payDay ? Math.min(31, Math.max(1, num(p.payDay))) : null;
    if (p.status === '퇴원' && !p.leaveDate) p.leaveDate = today();
    // 홈페이지와 연결된 학생의 기본 정보는 홈페이지가 기준 (여기서는 안 바꿈)
    const linkedHp = hpById(s.studentId);
    if (linkedHp) HP_FIELDS.forEach((k) => { delete p[k]; });
    const becomingLeft = p.status === '퇴원' && s.status !== '퇴원';
    const becomingBack = s.status === '퇴원' && p.status === '재원';
    if (becomingLeft && !confirm(s.name + ' 학생을 ' + p.leaveDate + '에 퇴원 처리할까요?\n\n' +
      '· 수강 중인 반이 모두 종료돼 다음 달부터 수강료가 생기지 않아요\n' +
      '· 퇴원일 뒤가 납입 기한인 미납 수강료는 취소돼요\n· 퇴원일까지의 미납과 교재비는 그대로 남아요\n' +
      (linkedHp ? (P ? '· (테스트 모드라 홈페이지 계정은 그대로예요)' : '· 홈페이지에서도 퇴원 처리돼요 (로그인만 막히고 기록은 모두 보존)') : '· 홈페이지와 연결되지 않은 학생이에요'))) return;
    if (becomingBack && !confirm(s.name + ' 학생을 다시 재원으로 되돌릴까요?\n\n· 퇴원 때 종료된 반을 오늘부터 다시 수강해요\n' +
      (linkedHp ? (P ? '· (테스트 모드라 홈페이지 계정은 그대로예요)' : '· 홈페이지 계정도 다시 열려요') : ''))) return;
    try {
      let extra = '';
      if (becomingLeft) { delete p.status; await saveStudent(s, p); const lr = await applyLeave(s, p.leaveDate); const lt = window.billLeave.leaveText(lr); if (lt) alert(s.name + lt); extra = await pushHomepageStatus(s, true, p.leaveDate); }
      else if (becomingBack) { delete p.status; delete p.leaveDate; await saveStudent(s, p); await applyRestore(s); extra = await pushHomepageStatus(s, false); }
      else await saveStudent(s, p);
      toast('저장했어요' + extra);
      if (p.payDay && s.status === '재원') { const r = await autoGenerate(await fsx()); if (r.made) toast('수강료 ' + r.made + '건 자동 발생'); }
      renderSlist(); renderScard();
    } catch (e) { fail(e); }
  };
  BL.deleteStudent = async () => {
    const s = studentById(S.cur.student); if (!s) return;
    const cs = await getDocs(query(collection(db, C.charges), where('bsId', '==', s.id)));
    if (!cs.empty) { alert('청구·납입 기록이 있는 학생은 삭제할 수 없어요.\n상태를 "퇴원"으로 바꿔 주세요.'); return; }
    if (!confirm(s.name + ' 수납 학생을 삭제할까요? (홈페이지 계정은 그대로예요)')) return;
    try { await deleteDoc(doc(db, C.students, s.id)); S.students = S.students.filter((x) => x.id !== s.id); S.cur.student = null; renderSlist(); $('blScard').innerHTML = '<div class="card"><div class="bl-empty">삭제했어요.</div></div>'; } catch (e) { fail(e); }
  };
  BL.newStudent = () => {
    modal({ title: '수납 학생 직접 추가', body:
      '<div class="row">' + fld('이름', 'name', '') + fldSel('관', 'branch', ['평촌관', '산본관'], '평촌관') + '</div>' +
      '<div class="row">' + fld('학년', 'grade', '', '예: 고2') + fld('학교', 'school', '') + '</div>' +
      '<div class="row">' + fld('학부모 연락처', 'parentPhone', '') + fld('매월 납입일', 'payDay', '', '1~31', 'num') + '</div>' +
      '<div class="bl-note">홈페이지 계정이 없는 과외 학생 등을 넣을 때 써요. 홈페이지 학생은 "홈페이지 학생 불러오기"로 가져오세요.</div>',
      buttons: [{ label: '취소' }, { label: '추가', cls: 'btn-primary', onClick: async (r) => {
        const d = {}; r.querySelectorAll('[data-p]').forEach((el) => { d[el.dataset.p] = el.value.trim(); });
        if (!d.name) { alert('이름을 넣어 주세요'); return false; }
        const F = await fsx();
        const data = { ...d, payDay: d.payDay ? num(d.payDay) : null, status: '재원', joinDate: today(), enrollments: [], studentId: '', createdAt: F.serverTimestamp(), createdBy: who() };
        const ref = await addDoc(collection(db, C.students), data);
        S.students.push({ id: ref.id, ...data });
        S.cur.student = ref.id; renderSlist(); renderScard();
      } }] });
  };

  // 홈페이지 학생 → 수납 학생 (반·수강료도 같이)
  BL.importFromHomepage = async () => {
    await loadAll();
    const hp = hpList();
    if (!hp.length) { alert('홈페이지 학생 명단을 아직 못 불러왔어요. 잠시 뒤 다시 눌러 주세요.'); return; }
    const linked = new Set(S.students.map((s) => s.studentId).filter(Boolean));
    const todo = hp.filter((x) => !linked.has(x.id));
    if (!todo.length) { alert('홈페이지 학생이 모두 이미 들어와 있어요.'); return; }
    // 반이 없으면 만들기
    const needCls = [];
    todo.forEach((x) => { if (x.classGroup && !S.classes.some((c) => c.name === x.classGroup && c.branch === x.branch) && !needCls.some((c) => c.name === x.classGroup && c.branch === x.branch)) needCls.push({ name: x.classGroup, branch: x.branch || '', teacherName: x.teacherName || '' }); });
    if (!confirm('홈페이지 학생 ' + todo.length + '명을 수납 학생으로 가져올까요?' + (needCls.length ? '\n새 반 ' + needCls.length + '개도 같이 만들어요 (수강료는 반·수강료 메뉴에서 넣어 주세요).' : '') + '\n\n납입일은 비어 있어서 넣기 전까지 자동 발생은 안 돼요.')) return;
    try {
      const F = await fsx();
      for (const c of needCls) {
        const data = { name: c.name, branch: c.branch, category: guessCategory(c.branch, c.name), teacherName: c.teacherName, fee: 0, active: true, createdAt: F.serverTimestamp() };
        const ref = await addDoc(collection(db, C.classes), data);
        S.classes.push({ id: ref.id, ...data });
      }
      let n = 0;
      for (let i = 0; i < todo.length; i += 400) {
        const batch = F.writeBatch(db);
        const add = [];
        todo.slice(i, i + 400).forEach((x) => {
          const cls = x.classGroup ? S.classes.find((c) => c.name === x.classGroup && c.branch === x.branch) : null;
          const ref = doc(collection(db, C.students));
          const data = { name: x.name || '', studentId: x.id, branch: x.branch || '', grade: x.grade || '', school: x.school || '',
            phone: x.phone || '', parentPhone: x.parentPhone || '', status: '재원', payDay: null, acaNo: '', memo: '', joinDate: '',
            enrollments: cls ? [{ id: uid(), classId: cls.id, className: cls.name, fee: cls.fee || 0, discount: 0, discountReason: '', start: '', end: '', auto: true }] : [],
            createdAt: F.serverTimestamp(), createdBy: who() + ' (홈페이지 불러오기)' };
          batch.set(ref, data); add.push({ id: ref.id, ...data });
        });
        await batch.commit(); S.students.push(...add); n += add.length;
      }
      toast(n + '명을 가져왔어요'); renderSlist();
    } catch (e) { fail(e); }
  };
  function guessCategory(branch, name) {
    const b = branchShort(branch) || '';
    const m = String(name).match(/(중|고)\s*([123])/);
    if (/과외/.test(name)) return b + ' 과외';
    if (m) return b + ' ' + (m[1] === '중' ? '중등' : '고등') + ' ' + m[2];
    return b + ' 기타';
  }

  // 수강반
  // 할인 입력 해석: 100 이하 = %(수강료 기준), 1,000 이상 = 원. 그 사이(101~999)는 받지 않음
  function discountOf(raw, fee) {
    const v = num(raw); if (!v || v < 0) return { amount: 0, pct: 0 };
    if (v <= 100) return { amount: Math.round((fee || 0) * v / 100), pct: v };
    if (v < 1000) return { amount: 0, pct: 0, err: '할인은 100 이하 숫자(%)나 1,000원 이상 금액으로 넣어 주세요. (예: 10 → 10%, 20000 → 20,000원)' };
    if (v > (fee || 0)) return { amount: 0, pct: 0, err: '할인 금액이 수강료보다 큽니다.' };
    return { amount: v, pct: 0 };
  }
  function enrollModal(s, e, after) {
    const isNew = !e; e = e || { auto: true, start: today() };
    modal({ title: (isNew ? '수강반 추가 · ' : '수강반 수정 · ') + s.name, body:
      '<label class="bl-f"><span>반</span><select class="bl-in" data-k="cls">' + classOpts(e.classId, '반 선택') + '</select></label>' +
      '<div class="row three"><label class="bl-f"><span>수강료</span><input class="bl-in num" data-k="fee" value="' + (e.fee != null ? won(e.fee) : '') + '"></label>' +
      '<label class="bl-f"><span>할인 (100 이하 = %, 1,000 이상 = 원)</span><input class="bl-in" style="text-align:right" data-k="dc" value="' + (e.discountPct ? e.discountPct + '%' : (e.discount ? won(e.discount) : '')) + '" placeholder="예: 10 또는 20,000"></label>' +
      '<label class="bl-f"><span>할인 사유 (할인하면 꼭 입력)</span><input class="bl-in" data-k="dr" value="' + esc(e.discountReason || '') + '" placeholder="예: 장기할인"></label></div>' +
      '<div class="bl-note" data-k="dcNote" style="margin:-4px 0 8px;font-weight:700"></div>' +
      '<div class="row"><label class="bl-f"><span>수강 시작일</span><input type="date" class="bl-in" data-k="st" value="' + esc(e.start || '') + '"></label>' +
      '<label class="bl-f"><span>수강 종료일 (비우면 수강 중)</span><input type="date" class="bl-in" data-k="en" value="' + esc(e.end || '') + '"></label></div>' +
      '<div class="row"><label class="bl-f"><span>이 반 매월 납입일 (비우면 학생 납입일 ' + (s.payDay || '-') + '일)</span><input class="bl-in num" data-k="pd" value="' + esc(e.payDay || '') + '" placeholder="1~31"></label></div>' +
      '<label class="bl-chk"><input type="checkbox" data-k="auto"' + (e.auto === false ? '' : ' checked') + '> 매달 납입일에 수강료 자동 발생</label>' +
      (isNew ? '<div class="bl-box gold"><label class="bl-chk"><input type="checkbox" data-k="first"> 첫 수강료 지금 발생</label> <input type="date" class="bl-in w140" data-k="fd" value="' + today() + '"> <span class="bl-note">납입 기한</span>' +
        '<div class="bl-note" style="margin-top:6px;">중간에 들어온 학생처럼 이번 달 수강료를 바로 받아야 할 때 체크하세요. 같은 달은 자동 발생과 겹치지 않아요.</div></div>' : ''),
      onOpen: (r) => { const cls = r.querySelector('[data-k=cls]'); const fee = r.querySelector('[data-k=fee]');
        cls.onchange = () => { const c = classById(cls.value); if (c && (isNew || !fee.value)) fee.value = won(c.fee || 0); };
        r.querySelectorAll('.num').forEach((x) => x.addEventListener('blur', () => { if (x.value) x.value = won(num(x.value)); }));
        // 할인: 100 이하 숫자는 %(수강료의 몇 %), 1,000 이상은 원 — 실제 깎이는 금액과 매달 청구액을 바로 보여 줌
        const dc = r.querySelector('[data-k=dc]'), note = r.querySelector('[data-k=dcNote]');
        const show = () => { const d = discountOf(dc.value, num(fee.value));
          const sc = classById(cls.value);
          if (sc && BLC.modeOf(e.classId === sc.id ? e : null, sc) === 'session') { note.style.color = ''; note.textContent = '횟수제 반입니다 — 회당 ' + won(sc.sessionFee) + '원 × 그 달 수업 횟수(' + (sc.days || []).join('') + ', 휴일 제외)로 발생합니다. 위 수강료 칸은 쓰지 않고, 할인은 %면 그 달 금액의 %, 원이면 매달 그 금액만큼 뺍니다.'; return; }
          note.style.color = d.err ? '#D64545' : '';
          note.textContent = d.err ? d.err : (d.amount ? '할인 ' + (d.pct ? d.pct + '% = ' : '') + won(d.amount) + '원 → 매달 청구 ' + won(num(fee.value) - d.amount) + '원' : ''); };
        dc.addEventListener('blur', () => { const d = discountOf(dc.value, num(fee.value)); if (!d.err) dc.value = d.pct ? d.pct + '%' : (d.amount ? won(d.amount) : ''); show(); });
        dc.addEventListener('input', show); fee.addEventListener('input', show); fee.addEventListener('blur', show); cls.addEventListener('change', show); show(); },
      buttons: [{ label: '취소' }, { label: isNew ? '추가' : '저장', cls: 'btn-primary', onClick: async (r) => {
        const c = classById(val(r, '[data-k=cls]'));
        if (!c) { alert('반을 골라 주세요'); return false; }
        const dd = discountOf(val(r, '[data-k=dc]'), num(val(r, '[data-k=fee]')));
        if (dd.err) { alert(dd.err); r.querySelector('[data-k=dc]').focus(); return false; }
        if (dd.amount > 0 && !val(r, '[data-k=dr]').trim()) { alert('할인 사유를 입력해 주세요.\n할인이 들어가면 사유가 있어야 저장됩니다.'); r.querySelector('[data-k=dr]').focus(); return false; }
        const ne = { id: e.id || uid(), classId: c.id, className: c.name, fee: num(val(r, '[data-k=fee]')), discount: dd.amount, discountPct: dd.pct || null,
          discountReason: dd.amount > 0 ? val(r, '[data-k=dr]').trim() : '', start: val(r, '[data-k=st]'), end: val(r, '[data-k=en]'), auto: chk(r, '[data-k=auto]'),
          payDay: Math.max(0, Math.min(31, num(val(r, '[data-k=pd]')))) || null };
        ['skipMonths', 'fromEnrollId', 'acaNet'].forEach((k) => { if (e[k] != null) ne[k] = e[k]; });   // 화면에 없는 값은 그대로 이어감
        if (isNew && chk(r, '[data-k=first]') && !(await askSameTuition(s, c, val(r, '[data-k=fd]') || today()))) return false;
        const list = (s.enrollments || []).filter((x) => x.id !== ne.id).concat([ne]);
        await saveStudent(s, { enrollments: list });
        if (isNew && chk(r, '[data-k=first]')) {
          const due = val(r, '[data-k=fd]') || today();
          await addCharge(s, { id: 'auto_' + s.id + '_' + ne.id + '_' + ymOf(due), item: '수강료', title: '(수강료) ' + c.name, amount: ne.fee - ne.discount, dueDate: due, classId: c.id, className: c.name, enrollId: ne.id,
            note: ne.discount ? '할인 ' + won(ne.discount) + (ne.discountReason ? ' · ' + ne.discountReason : '') : '' });
        }
        const a = await autoGenerate(await fsx());
        toast('저장했어요' + (a.made ? ' · 수강료 ' + a.made + '건 자동 발생' : ''));
        after && after();
      } }] });
  }
  BL.addEnroll = () => { const s = studentById(S.cur.student); if (s) enrollModal(s, null, () => { renderSlist(); renderScard(); }); };
  BL.editEnroll = (id) => { const s = studentById(S.cur.student); const e = s && (s.enrollments || []).find((x) => x.id === id); if (e) enrollModal(s, { ...e }, () => { renderSlist(); renderScard(); }); };
  BL.endEnroll = (id) => {
    const s = studentById(S.cur.student); const e = s && (s.enrollments || []).find((x) => x.id === id); if (!e) return;
    modal({ title: '수강 종료 · ' + s.name + ' · ' + e.className, body:
      '<label class="bl-f"><span>종료일</span><input type="date" class="bl-in" data-k="d" value="' + today() + '"></label>' +
      '<div class="bl-note">종료일 뒤로는 이 반 수강료가 자동 발생하지 않아요. 이미 생긴 다음 달 청구는 청구 목록에서 "취소"하세요.</div>',
      buttons: [{ label: '취소' }, { label: '수강 종료', cls: 'btn-primary', onClick: async (r) => {
        const list = s.enrollments.map((x) => x.id === id ? { ...x, end: val(r, '[data-k=d]') || today() } : x);
        await saveStudent(s, { enrollments: list }); renderSlist(); renderScard();
      } }] });
  };
  BL.chargeForEnroll = (id) => {
    const s = studentById(S.cur.student); const e = s && (s.enrollments || []).find((x) => x.id === id); if (!e) return;
    chargeModal(s, () => renderScard(), { item: '수강료', classId: e.classId, amount: (e.fee || 0) - (e.discount || 0), dueDate: today() });
  };

  // 청구 · 납입
  BL.addChargeCur = () => { const s = studentById(S.cur.student); if (s) chargeModal(s, () => renderScard()); };
  BL.paySelected = () => {
    const s = studentById(S.cur.student); if (!s) return;
    const ids = [...document.querySelectorAll('#blScard .blCk:checked')].map((x) => x.value);
    const open = (S.cur.charges || []).filter((c) => c.status !== '취소' && remain(c) > 0).sort((a, b) => sortKo(a.dueDate, b.dueDate));
    if (!open.length) { alert('남은 청구가 없어요. 받을 돈이 있으면 먼저 「청구 추가」를 해 주세요.'); return; }
    payModal(s, open, () => { renderSlist(); renderScard(); }, ids.length ? ids : open.map((c) => c.id));
  };
  // ── 결제 링크 보내기 (아카 「모바일결제」 대체 · 토스페이먼츠) ─────────────
  //   체크한 청구가 있으면 그 청구만, 없으면 남은 청구 전부를 링크로 보냄
  //   학부모는 링크를 열 때의 미납 내역을 보고 카드·계좌이체로 결제 → 결제되면 자동으로 납입 처리
  BL.payLink = () => {
    const s = studentById(S.cur.student); if (!s) return;
    const ids = [...document.querySelectorAll('#blScard .blCk:checked')].map((x) => x.value);
    const open = (S.cur.charges || []).filter((c) => c.status !== '취소' && remain(c) > 0);
    const list = ids.length ? open.filter((c) => ids.includes(c.id)) : open;
    if (!list.length) { alert('남은 청구가 없어요. 결제 링크를 보낼 금액이 없습니다.'); return; }
    const sum = list.reduce((a, c) => a + remain(c), 0);
    const body =
      (P ? '<div class="bl-box gold" style="margin-bottom:10px;"><b>테스트 모드</b> — 테스트 키로만 결제돼서 실제 돈이 나가지 않아요. 학부모 번호 대신 <b>직접 입력</b>에 본인 번호를 넣어 테스트해 보세요.</div>' : '') +
      '<div class="bl-box"><div style="font-size:12px;color:var(--muted);margin-bottom:6px;">' + esc(s.name) + ' · ' + esc(s.branch || '') + ' · ' + (ids.length ? '체크한 청구 ' : '남은 청구 전부 ') + list.length + '건</div>' +
      list.map((c) => '<div style="display:flex;justify-content:space-between;font-size:13px;padding:2px 0;"><span>' + esc(c.title) + ' <small style="color:var(--muted)">' + shortD(c.dueDate) + '</small></span><b>' + won(remain(c)) + '원</b></div>').join('') +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;border-top:1px solid var(--bl-line);padding-top:8px;"><span>안내 금액</span><span class="bl-total">' + won(sum) + '원</span></div></div>' +
      '<div class="bl-f"><span>받는 사람</span><div style="display:flex;gap:14px;flex-wrap:wrap;align-items:center;">' +
      '<label class="bl-chk"><input type="checkbox" data-k="parent"' + (P ? '' : ' checked') + (s.parentPhone ? '' : ' disabled') + '> 학부모 ' + esc(s.parentPhone || '(번호 없음)') + '</label>' +
      '<label class="bl-chk"><input type="checkbox" data-k="student"' + (s.phone ? '' : ' disabled') + '> 학생 ' + esc(s.phone || '(번호 없음)') + '</label></div></div>' +
      '<label class="bl-f"><span>직접 입력 (선택)</span><input class="bl-in" data-k="extra" placeholder="예: 01012345678" inputmode="numeric"></label>' +
      '<div class="bl-note">문자에는 학생 이름·금액·결제 링크가 들어가요. 학부모가 링크를 열면 <b>그 순간의 미납 내역</b>이 보이고, 결제가 끝나면 이 화면 납입 이력에 「온라인결제」로 자동 기록돼요.' +
      ' 청구서 화면의 안내 문구는 반·수강료 › 온라인 결제 설정에서 바꿀 수 있어요.</div>' +
      '<div data-k="result"></div>';
    const call = async (root, mode) => {
      const fn = httpsCallable(functionsInstance, 'billLinkSend');
      const r = await fn({ prefix: P, bsId: s.id, chargeIds: ids.length ? list.map((c) => c.id) : [], sendMode: mode,
        to: { parent: chk(root, '[data-k=parent]'), student: chk(root, '[data-k=student]'), extra: val(root, '[data-k=extra]') } });
      const d = r.data || {};
      root.querySelector('[data-k=result]').innerHTML = '<div class="bl-box gold" style="margin-top:10px;word-break:break-all;"><b>' + (mode === 'send' ? '보냈어요 · ' + esc(d.result || '') : '링크를 만들었어요') + '</b><br>' +
        '<a href="' + esc(d.url) + '" target="_blank" rel="noopener">' + esc(d.url) + '</a> <button type="button" class="bl-mini" data-k="copy">복사</button></div>';
      const cp = root.querySelector('[data-k=copy]');
      if (cp) cp.onclick = () => { navigator.clipboard.writeText(d.url).then(() => toast('링크를 복사했어요')).catch(() => prompt('아래 링크를 복사하세요', d.url)); };
      if (mode === 'send') toast(s.name + ' 결제 안내를 보냈어요');
      return false;   // 창은 열어 둠 (링크 확인용)
    };
    modal({ title: '결제 링크 보내기 · ' + s.name, body,
      buttons: [{ label: '닫기' }].concat(P ? [{ label: '바로 모의 카드 결제', cls: 'btn-primary', onClick: async (root) => {
          // 테스트 모드 전용: 문자 없이 결제 화면을 바로 열어 테스트 카드로 결제 → 실제 수납과 같은 결과가 나오는지 확인
          const w = window.open('about:blank', '_blank');
          await call(root, 'link');
          const a = root.querySelector('[data-k=result] a');
          if (a) { if (w && !w.closed) w.location.href = a.href; else window.open(a.href, '_blank'); }
          else if (w) w.close();
          return false;
        } }] : []).concat([
        { label: '링크만 만들기', cls: 'btn-secondary', onClick: (root) => call(root, 'link') },
        { label: '문자·카톡 보내기', cls: 'btn-primary', onClick: async (root) => {
          const n = ['parent', 'student'].filter((k) => chk(root, '[data-k=' + k + ']')).length + (val(root, '[data-k=extra]') ? 1 : 0);
          if (!n) { alert('받는 사람을 골라 주세요'); return false; }
          if (!confirm(won(sum) + '원 결제 안내를 ' + n + '곳에 보낼까요?')) return false;
          return call(root, 'send');
        } }]) });
  };
  const curCharge = (id) => (S.cur.charges || []).find((c) => c.id === id) || S.charges.get(id);
  BL.editCharge = (id) => {
    const c = curCharge(id); if (!c) return;
    modal({ title: '금액 · 기한 변경', body:
      '<div class="bl-note">' + esc(c.studentName) + ' · ' + esc(c.title) + ' (납입액 ' + won(c.paid) + '원)</div>' +
      '<div class="row"><label class="bl-f"><span>청구 금액</span><input class="bl-in num" data-k="a" value="' + won(c.amount) + '"></label>' +
      '<label class="bl-f"><span>납입 기한</span><input type="date" class="bl-in" data-k="d" value="' + esc(c.dueDate) + '"></label></div>' +
      '<label class="bl-f"><span>변경 사유</span><input class="bl-in" data-k="r" placeholder="예: 형제 할인 · 중간 입학 일할 계산"></label>',
      buttons: [{ label: '취소' }, { label: '저장', cls: 'btn-primary', onClick: async (r) => {
        const a = num(val(r, '[data-k=a]')), d = val(r, '[data-k=d]');
        if (a < (c.paid || 0)) { alert('이미 낸 금액(' + won(c.paid) + '원)보다 작게 할 수 없어요'); return false; }
        const hist = (c.history || []).concat([{ at: today(), by: who(), text: '금액 ' + won(c.amount) + '→' + won(a) + (d !== c.dueDate ? ' · 기한 ' + c.dueDate + '→' + d : '') + (val(r, '[data-k=r]') ? ' · ' + val(r, '[data-k=r]') : '') }]);
        const patch = { amount: a, dueDate: d, month: ymOf(d) || c.month, status: statusOf(a, c.paid || 0), history: hist };
        await updateDoc(doc(db, C.charges, c.id), patch); S.charges.set(c.id, { ...c, ...patch }); renderScard();
      } }] });
  };
  BL.reasonCharge = (id) => {
    const c = curCharge(id); if (!c) return;
    modal({ title: '미납 사유 · 메모', body: '<div class="bl-note">' + esc(c.studentName) + ' · ' + esc(c.title) + '</div>' +
      '<label class="bl-f"><span>미납 사유</span><input class="bl-in" data-k="u" value="' + esc(c.unpaidReason || '') + '" placeholder="예: 11/10 입금 약속"></label>' +
      '<label class="bl-f"><span>메모</span><input class="bl-in" data-k="n" value="' + esc(c.note || '') + '"></label>',
      buttons: [{ label: '취소' }, { label: '저장', cls: 'btn-primary', onClick: async (r) => {
        const patch = { unpaidReason: val(r, '[data-k=u]'), note: val(r, '[data-k=n]') };
        await updateDoc(doc(db, C.charges, c.id), patch); S.charges.set(c.id, { ...c, ...patch }); renderScard();
      } }] });
  };
  BL.cancelChargeUI = (id) => {
    const c = curCharge(id); if (!c) return;
    modal({ title: '청구 취소', body: '<div>' + esc(c.studentName) + ' · ' + esc(c.title) + ' · ' + won(c.amount) + '원</div>' +
      '<label class="bl-f"><span>취소 사유</span><input class="bl-in" data-k="r" placeholder="예: 퇴원 · 잘못 발생"></label>' +
      (c.bookId ? '<div class="bl-note">교재 청구라 취소하면 재고가 ' + (c.qty || 1) + '권 다시 늘어나요.</div>' : '') +
      (c.auto ? '<div class="bl-note">자동 발생 청구는 취소해도 같은 달에 다시 생기지 않아요.</div>' : ''),
      buttons: [{ label: '닫기' }, { label: '청구 취소', cls: 'btn-danger', onClick: async (r) => { await cancelCharge(c, val(r, '[data-k=r]')); renderSlist(); renderScard(); } }] });
  };
  BL.refund = () => {
    const s = studentById(S.cur.student); if (!s) return;
    const lim0 = BLC.refundable(S.cur.pays);
    modal({ title: '환불 기록 · ' + s.name, body:
      '<div class="row"><label class="bl-f"><span>환불일</span><input type="date" class="bl-in" data-k="d" value="' + today() + '"></label>' +
      '<label class="bl-f"><span>환불액</span><input class="bl-in num" data-k="a"></label></div>' +
      '<div class="row"><label class="bl-f"><span>환불 형태</span><select class="bl-in" data-k="m">' + opts(METHODS, '계좌이체') + '</select></label>' +
      '<label class="bl-f"><span>카드사 (카드 취소일 때)</span><select class="bl-in" data-k="c">' + opts(S.settings.cardCompanies || [], '', '-') + '</select></label></div>' +
      '<label class="bl-f"><span>환불 사유 (꼭 입력)</span><input class="bl-in" data-k="r" placeholder="예: 10/20 퇴원 · 잔여 수업분"></label>' +
      '<div class="bl-note">낸 돈 ' + won(lim0.paid) + '원' + (lim0.back ? ' − 이미 환불 · 이월한 돈 ' + won(lim0.back) + '원' : '') + ' → <b>환불할 수 있는 돈 ' + won(lim0.max) + '원</b></div>' +
      '<div class="bl-note">환불은 납입 합계에서 빠져요. 청구 자체는 그대로 두고, 앞으로 받을 청구는 "취소"하세요.</div>',
      buttons: [{ label: '취소' }, { label: '환불 기록', cls: 'btn-danger', onClick: async (r) => {
        const a = num(val(r, '[data-k=a]')); if (a <= 0) { alert('환불액을 넣어 주세요'); return false; }
        const why = val(r, '[data-k=r]'); if (!why) { alert('환불 사유를 넣어 주세요'); return false; }
        // 창을 열어 둔 사이 바뀌었을 수 있어 납입 기록을 다시 읽어서 견줌
        const lim = BLC.refundable((await getDocs(query(collection(db, C.payments), where('bsId', '==', s.id)))).docs.map((d) => d.data()));
        if (a > lim.max) { alert('환불액(' + won(a) + '원)이 환불할 수 있는 돈(' + won(lim.max) + '원)보다 많아요.\n\n낸 돈 ' + won(lim.paid) + '원 · 이미 환불하거나 이월한 돈 ' + won(lim.back) + '원'); return false; }
        if (!confirm(s.name + ' 학생에게 ' + won(a) + '원을 환불한 것으로 기록할까요?\n\n· 형태: ' + val(r, '[data-k=m]') + '\n· 사유: ' + why + '\n· 기록 뒤 남는 납입 합계: ' + won(lim.max - a) + '원')) return false;
        const F = await fsx();
        await addDoc(collection(db, C.payments), { bsId: s.id, studentName: s.name, branch: s.branch || '', kind: '환불', date: val(r, '[data-k=d]') || today(), amount: -a,
          method: val(r, '[data-k=m]'), cardCompany: val(r, '[data-k=c]'), allocations: [], memo: why, cash: { need: false, issued: false }, by: who(), createdAt: F.serverTimestamp(), canceled: false });
        toast('환불 ' + won(a) + '원 기록했어요'); renderScard();
      } }] });
  };

  // ═════════════════════════════════════════════════════════
  // 3) 납입 · 미납 조회
  // ═════════════════════════════════════════════════════════
  window.initBillUnpaid = async function () {
    const root = $('blUnpaid'); if (!root) return;
    const u = S.ui.unpaid;
    const m = ymOf(today());
    u.from = u.from || m + '-01'; u.to = u.to || dueOf(m, 31); u.branch = u.branch || ''; u.cls = u.cls || ''; u.teacher = u.teacher || ''; u.view = u.view || 'class'; u.excludeLeft = u.excludeLeft !== false; u.item = u.item || '';
    root.innerHTML = '<div class="bl-empty">불러오는 중...</div>';
    try { await loadAll(); await renderUnpaid(); } catch (e) { fail(e); }
  };
  async function renderUnpaid() {
    const u = S.ui.unpaid;
    const teachers = [...new Set(S.classes.map((c) => c.teacherName).filter(Boolean))].sort(sortKo);
    $('blUnpaid').innerHTML =
      '<div class="card"><div class="bl-bar">' +
      '<label class="bl-f"><span>납입기한 시작</span><input type="date" class="bl-in" id="blUf" value="' + u.from + '"></label>' +
      '<label class="bl-f"><span>끝</span><input type="date" class="bl-in" id="blUt" value="' + u.to + '"></label>' +
      '<div class="bl-f"><span>&nbsp;</span><div style="display:flex;gap:4px;"><button class="bl-mini" id="blUprev">◀ 이전 달</button><button class="bl-mini" id="blUnext">다음 달 ▶</button></div></div>' +
      '<label class="bl-f"><span>관</span><select class="bl-in" id="blUb">' + opts(['평촌관', '산본관'], u.branch, '전체') + '</select></label>' +
      '<label class="bl-f"><span>담임</span><select class="bl-in" id="blUtc">' + opts(teachers, u.teacher, '전체') + '</select></label>' +
      '<label class="bl-f"><span>반</span><select class="bl-in w180" id="blUc">' + classOpts(u.cls, '전체 반', u.branch) + '</select></label>' +
      '<label class="bl-f"><span>구분</span><select class="bl-in" id="blUi">' + opts(ITEMS, u.item, '수강료+교재+기타') + '</select></label>' +
      '<label class="bl-chk" style="padding-bottom:8px;"><input type="checkbox" id="blUx"' + (u.excludeLeft ? ' checked' : '') + '> 퇴원생 제외</label>' +
      '</div><div class="bl-bar" style="margin-bottom:0;"><div class="bl-seg" id="blUv">' +
      [['class', '반별 종합'], ['grid', '학생별 월 표'], ['list', '미납 목록'], ['paid', '납입 상세']].map(([v, l]) => '<button type="button" data-v="' + v + '" class="' + (u.view === v ? 'on' : '') + '">' + l + '</button>').join('') +
      '</div><div class="sp"></div><button class="btn btn-secondary btn-sm" id="blUxl">엑셀로 저장</button></div></div>' +
      '<div class="card" id="blUout"><div class="bl-empty">불러오는 중...</div></div>';
    const re = () => renderUnpaid();
    $('blUf').onchange = (e) => { u.from = e.target.value; re(); };
    $('blUt').onchange = (e) => { u.to = e.target.value; re(); };
    $('blUprev').onclick = () => { const m = addMonths(ymOf(u.from), -1); u.from = m + '-01'; u.to = dueOf(m, 31); re(); };
    $('blUnext').onclick = () => { const m = addMonths(ymOf(u.from), 1); u.from = m + '-01'; u.to = dueOf(m, 31); re(); };
    $('blUb').onchange = (e) => { u.branch = e.target.value; u.cls = ''; re(); };
    $('blUtc').onchange = (e) => { u.teacher = e.target.value; re(); };
    $('blUc').onchange = (e) => { u.cls = e.target.value; re(); };
    $('blUx').onchange = (e) => { u.excludeLeft = e.target.checked; re(); };
    $('blUi').onchange = (e) => { u.item = e.target.value; re(); };
    $('blUv').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; u.view = b.dataset.v; re(); };

    if (!u.from || !u.to || u.from > u.to) { $('blUout').innerHTML = '<div class="bl-empty">기간을 확인해 주세요</div>'; return; }
    const snap = await getDocs(query(collection(db, C.charges), where('dueDate', '>=', u.from)));
    const clsT = (c) => { const k = classById(c.classId); return k ? (k.teacherName || '') : ''; };
    let list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => c.dueDate <= u.to && c.status !== '취소' &&
      (!u.branch || c.branch === u.branch) && (!u.cls || c.classId === u.cls) && (!u.teacher || clsT(c) === u.teacher) && (!u.item || c.item === u.item));
    if (u.excludeLeft) list = list.filter((c) => { const s = studentById(c.bsId); return !s || s.status !== '퇴원'; });
    list.forEach((c) => S.charges.set(c.id, c));
    const t = today();
    let html = '', sheet = [];
    if (u.view === 'class') {
      const g = new Map();
      list.forEach((c) => { const nm = c.className || '(교재·기타)'; const k = nm + '|' + c.branch; if (!g.has(k)) g.set(k, { name: nm, branch: c.branch, teacher: clsT(c), n: 0, pn: 0, pa: 0, un: 0, ua: 0, amt: 0 }); const x = g.get(k);
        x.n++; x.amt += c.amount || 0; x.pa += Math.min(c.paid || 0, c.amount || 0); if (remain(c) <= 0) x.pn++; else { x.un++; x.ua += remain(c); } });
      const rows = [...g.values()].sort((a, b) => sortKo(a.branch + a.name, b.branch + b.name));
      const tot = rows.reduce((a, x) => { ['n', 'pn', 'pa', 'un', 'ua', 'amt'].forEach((k) => { a[k] += x[k]; }); return a; }, { n: 0, pn: 0, pa: 0, un: 0, ua: 0, amt: 0 });
      const rate = (x) => x.amt ? (x.pa / x.amt * 100).toFixed(1) : '';
      sheet = [['관', '반명', '담임', '총건수', '납입건수', '납입총액', '미납건수', '미납총액', '납입률(%)']].concat(rows.map((x) => [x.branch, x.name, x.teacher, x.n, x.pn, x.pa, x.un, x.ua, rate(x)]), [['', '계', '', tot.n, tot.pn, tot.pa, tot.un, tot.ua, rate(tot)]]);
      html = rows.length ? '<div class="bl-tw tall"><table class="bl-t"><thead><tr><th>관</th><th>반명</th><th>담임</th><th class="r">총건수</th><th class="r">납입건수</th><th class="r">납입총액</th><th class="r">미납건수</th><th class="r">미납총액</th><th class="r">납입률</th></tr></thead><tbody>' +
        rows.map((x) => '<tr><td>' + branchShort(x.branch) + '</td><td><b>' + esc(x.name) + '</b></td><td>' + esc(x.teacher) + '</td><td class="r">' + x.n + '</td><td class="r">' + x.pn + '</td><td class="r">' + won(x.pa) + '</td><td class="r' + (x.un ? ' bl-cell-m' : '') + '">' + (x.un || '') + '</td><td class="r' + (x.ua ? ' bl-cell-m' : '') + '">' + (x.ua ? won(x.ua) : '') + '</td><td class="r">' + rate(x) + '%</td></tr>').join('') +
        '</tbody><tfoot><tr><td></td><td>계</td><td></td><td class="r">' + tot.n + '</td><td class="r">' + tot.pn + '</td><td class="r">' + won(tot.pa) + '</td><td class="r">' + tot.un + '</td><td class="r">' + won(tot.ua) + '</td><td class="r">' + rate(tot) + '%</td></tr></tfoot></table></div>' : '<div class="bl-empty">해당 기간 청구가 없어요</div>';
    } else if (u.view === 'grid') {
      const months = monthsBetween(ymOf(u.from), ymOf(u.to));
      const g = new Map();
      list.filter((c) => c.item === '수강료').forEach((c) => { const k = (c.className || '(반 없음)') + '|' + c.bsId; if (!g.has(k)) g.set(k, { cls: c.className || '(반 없음)', branch: c.branch, bsId: c.bsId, name: c.studentName, m: {} }); const x = g.get(k);
        const cell = x.m[c.month] || (x.m[c.month] = { a: 0, r: 0 }); cell.a += c.amount || 0; cell.r += remain(c); });
      const rows = [...g.values()].sort((a, b) => sortKo(a.branch + a.cls + a.name, b.branch + b.cls + b.name));
      const mark = (cell) => !cell ? '' : cell.r <= 0 ? '납' : cell.r < cell.a ? '부' : '미';
      sheet = [['관', '반', '학생', '납입일', '학부모 연락처'].concat(months.map((m) => m.slice(2).replace('-', '.')), ['미납 건수'])].concat(rows.map((x) => { const s = studentById(x.bsId) || {}; return [x.branch, x.cls, x.name, s.payDay || '', s.parentPhone || ''].concat(months.map((m) => mark(x.m[m])), [months.filter((m) => x.m[m] && x.m[m].r > 0).length]); }));
      let lastCls = '';
      html = rows.length ? '<div class="bl-tw tall"><table class="bl-t"><thead><tr><th>반</th><th>학생</th><th class="c">납입일</th><th>학부모 연락처</th>' + months.map((m) => '<th class="c">' + m.slice(2).replace('-', '.') + '</th>').join('') + '<th class="r">미납</th></tr></thead><tbody>' +
        rows.map((x) => { const s = studentById(x.bsId) || {}; const showCls = x.branch + x.cls !== lastCls; lastCls = x.branch + x.cls; const un = months.filter((m) => x.m[m] && x.m[m].r > 0).length;
          return '<tr><td>' + (showCls ? '<b>' + esc(x.cls) + '</b> <small style="color:var(--muted)">' + branchShort(x.branch) + '</small>' : '') + '</td><td><button class="lnk" onclick="BL.openStudent(\'' + x.bsId + '\')">' + esc(x.name) + '</button></td><td class="c">' + (s.payDay || '') + '</td><td>' + esc(s.parentPhone || '') + '</td>' +
            months.map((m) => { const k = mark(x.m[m]); return '<td class="c ' + (k === '납' ? 'bl-cell-p' : k === '미' ? 'bl-cell-m' : k === '부' ? 'bl-cell-h' : '') + '">' + k + '</td>'; }).join('') + '<td class="r">' + (un || '') + '</td></tr>'; }).join('') +
        '</tbody></table></div><div class="bl-note" style="margin-top:8px;">수강료만 표시 · 납 = 완납 · 미 = 미납 · 부 = 부분납 · 빈칸 = 청구 없음</div>' : '<div class="bl-empty">해당 기간 청구가 없어요</div>';
    } else if (u.view === 'list') {
      const rows = list.filter((c) => remain(c) > 0).sort((a, b) => sortKo(a.dueDate + a.studentName, b.dueDate + b.studentName));
      sheet = [['학생', '관', '반', '내역', '납입기한', '청구액', '납입액', '남은 금액', '경과일', '미납 사유', '학부모 연락처']].concat(rows.map((c) => { const s = studentById(c.bsId) || {}; return [c.studentName, c.branch, c.className, c.title, c.dueDate, c.amount, c.paid || 0, remain(c), c.dueDate < t ? daysBetween(c.dueDate, t) : '', c.unpaidReason || '', s.parentPhone || '']; }));
      html = '<div class="bl-head"><h3>미납 ' + rows.length + '건 · ' + won(rows.reduce((a, c) => a + remain(c), 0)) + '원</h3><div class="sum"><span class="bl-note">문자 보내기는 문자 연동 뒤에 이 화면에 붙어요</span></div></div>' + chargeList(rows, t);
    } else {
      const ps = await getDocs(query(collection(db, C.payments), where('date', '>=', u.from)));
      const pays = ps.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => !p.canceled && p.date <= u.to && (!u.branch || p.branch === u.branch) &&
        (!u.cls || (p.allocations || []).some((a) => { const c = S.charges.get(a.chargeId); return c && c.classId === u.cls; }))).sort((a, b) => sortKo(a.date + a.studentName, b.date + b.studentName));
      const byM = {}; pays.forEach((p) => { const k = p.kind === '환불' ? '환불' : (p.method || '기타') + (p.cardCompany ? '(' + p.cardCompany + ')' : ''); byM[k] = (byM[k] || 0) + (p.amount || 0); });
      sheet = [['납입기한', '납입일', '학생', '관', '구분', '금액', '형태', '카드사', '내역', '현금영수증', '처리자']].concat(pays.map((p) => [payDues(p)[0] || '', p.date, p.studentName, p.branch, p.kind, p.amount, p.method, p.cardCompany || '', (p.allocations || []).map((a) => a.title).join(', ') || p.memo || '', p.cash && p.cash.need ? (p.cash.issued ? '발행' : '미발행') : '', p.by || '']));
      html = '<div class="bl-head"><h3>납입 ' + pays.length + '건 · ' + won(pays.reduce((a, p) => a + (p.amount || 0), 0)) + '원</h3></div>' +
        '<div class="bl-chips" style="margin-bottom:10px;">' + Object.keys(byM).sort(sortKo).map((k) => '<span class="bl-tag">' + esc(k) + ' ' + won(byM[k]) + '</span>').join('') + '</div>' + payTable(pays, true);
    }
    $('blUout').innerHTML = html;
    $('blUxl').onclick = () => exportXlsx(sheet, '납입미납_' + u.from + '_' + u.to + '_' + ({ class: '반별', grid: '학생별', list: '미납목록', paid: '납입상세' }[u.view]) + '.xlsx');
  }
  function exportXlsx(aoa, name) {
    if (!aoa || aoa.length < 2) { alert('저장할 내용이 없어요'); return; }
    if (typeof XLSX === 'undefined') { alert('엑셀 도구를 아직 못 불러왔어요'); return; }
    const ws = XLSX.utils.aoa_to_sheet(aoa); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '시트1'); XLSX.writeFile(wb, name);
  }

  // ═════════════════════════════════════════════════════════
  // 4) 현금영수증
  // ═════════════════════════════════════════════════════════
  window.initBillReceipt = async function () {
    const root = $('blReceipt'); if (!root) return;
    const u = S.ui.receipt;
    u.from = u.from || addMonths(ymOf(today()), -1) + '-01'; u.to = u.to || today(); u.view = u.view || 'wait'; u.branch = u.branch || '';
    root.innerHTML = '<div class="bl-empty">불러오는 중...</div>';
    try { await loadAll(); await renderReceipt(); } catch (e) { fail(e); }
  };
  async function renderReceipt() {
    const u = S.ui.receipt;
    const ps = await getDocs(query(collection(db, C.payments), where('date', '>=', u.from)));
    const all = ps.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => !p.canceled && p.kind !== '환불' && p.date <= u.to && (!u.branch || p.branch === u.branch));
    const wait = all.filter((p) => p.cash && p.cash.need && !p.cash.issued);
    const done = all.filter((p) => p.cash && p.cash.need && p.cash.issued);
    const cashAll = all.filter((p) => CASH_METHODS.includes(p.method) || (p.cash && p.cash.need));
    const list = (u.view === 'wait' ? wait : u.view === 'done' ? done : cashAll).sort((a, b) => sortKo(a.date + a.studentName, b.date + b.studentName));
    $('blReceipt').innerHTML =
      '<div class="card"><div class="bl-bar">' +
      '<label class="bl-f"><span>납입일 시작</span><input type="date" class="bl-in" id="blRf" value="' + u.from + '"></label>' +
      '<label class="bl-f"><span>끝</span><input type="date" class="bl-in" id="blRt" value="' + u.to + '"></label>' +
      '<label class="bl-f"><span>관</span><select class="bl-in" id="blRb">' + opts(['평촌관', '산본관'], u.branch, '전체') + '</select></label>' +
      '<div class="bl-f"><span>보기</span><div class="bl-seg" id="blRv">' + [['wait', '미발행 ' + wait.length], ['done', '발행 완료 ' + done.length], ['all', '현금·계좌 전체 ' + cashAll.length]].map(([v, l]) => '<button type="button" data-v="' + v + '" class="' + (u.view === v ? 'on' : '') + '">' + l + '</button>').join('') + '</div></div>' +
      '<div class="sp"></div><button class="btn btn-secondary btn-sm" id="blRxl">엑셀로 저장</button></div>' +
      '<div class="bl-note">현금영수증은 카드기에서 발행하고, 여기서는 발행했는지만 표시해요. 현금·계좌이체 납입은 처리할 때 자동으로 "발행 대상"이 돼요. 대상이 아니면 "현금·계좌 전체"에서 바꿀 수 있어요.</div></div>' +
      '<div class="card">' + (list.length ? '<div class="bl-tw tall"><table class="bl-t"><thead><tr><th>납입일</th><th>학생</th><th>관</th><th class="r">금액</th><th>형태</th><th>내역</th><th>학부모 연락처</th><th>현금영수증</th><th>승인번호</th><th></th></tr></thead><tbody>' +
        list.map((p) => { const s = studentById(p.bsId) || {}; const c = p.cash || {}; return '<tr><td>' + shortD(p.date) + '</td><td><button class="lnk" onclick="BL.openStudent(\'' + p.bsId + '\')">' + esc(p.studentName) + '</button></td><td>' + branchShort(p.branch) + '</td>' +
          '<td class="r"><b>' + won(p.amount) + '</b></td><td>' + esc(p.method) + '</td><td class="wrap">' + esc((p.allocations || []).map((a) => a.title).join(', ')) + '</td><td>' + esc(s.parentPhone || '') + '</td>' +
          '<td>' + cashCell(p) + '</td><td>' + esc(c.approvalNo || '') + '</td>' +
          '<td>' + (c.need && !c.issued ? '<button class="bl-mini" onclick="BL.cashToggleNeed(\'' + p.id + '\',false)">대상 아님</button>' : '') + '</td></tr>'; }).join('') +
        '</tbody></table></div>' : '<div class="bl-empty">' + (u.view === 'wait' ? '미발행 현금영수증이 없어요 ' : '없어요') + '</div>') + '</div>';
    $('blRf').onchange = (e) => { u.from = e.target.value; renderReceipt(); };
    $('blRt').onchange = (e) => { u.to = e.target.value; renderReceipt(); };
    $('blRb').onchange = (e) => { u.branch = e.target.value; renderReceipt(); };
    $('blRv').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; u.view = b.dataset.v; renderReceipt(); };
    $('blRxl').onclick = () => exportXlsx([['납입일', '학생', '관', '금액', '형태', '내역', '학부모 연락처', '현금영수증', '발행일', '승인번호']].concat(list.map((p) => { const s = studentById(p.bsId) || {}; const c = p.cash || {};
      return [p.date, p.studentName, p.branch, p.amount, p.method, (p.allocations || []).map((a) => a.title).join(', '), s.parentPhone || '', c.need ? (c.issued ? '발행' : '미발행') : '대상 아님', c.issuedDate || '', c.approvalNo || '']; })), '현금영수증_' + u.from + '_' + u.to + '.xlsx');
  }

  // ═════════════════════════════════════════════════════════
  // 5) 반 · 수강료 (+ 반 이동·퇴원 일괄, 수납 설정)
  // ═════════════════════════════════════════════════════════
  window.initBillClasses = async function () {
    const root = $('blClasses'); if (!root) return;
    root.innerHTML = '<div class="bl-empty">불러오는 중...</div>';
    try { await loadAll(); renderClasses(); } catch (e) { fail(e); }
  };
  function renderClasses() {
    const u = S.ui.classes || (S.ui.classes = { branch: '', moveCls: '' });
    const t = today();
    const cnt = {}; S.students.forEach((s) => { if (s.status === '퇴원') return; activeEnrolls(s, t).forEach((e) => { cnt[e.classId] = (cnt[e.classId] || 0) + 1; }); });
    const list = S.classes.filter((c) => !u.branch || c.branch === u.branch).sort((a, b) => sortKo((a.active === false ? 'z' : 'a') + a.branch + (a.category || '') + a.name, (b.active === false ? 'z' : 'a') + b.branch + (b.category || '') + b.name));
    const mv = classById(u.moveCls);
    const mvStudents = mv ? S.students.filter((s) => s.status !== '퇴원' && activeEnrolls(s, t).some((e) => e.classId === mv.id)).sort((a, b) => sortKo(a.name, b.name)) : [];
    const st = S.settings;
    $('blClasses').innerHTML =
      '<div class="card"><div class="bl-head"><h3>반 · 수강료</h3><select class="bl-in" id="blCb">' + opts(['평촌관', '산본관'], u.branch, '전체 관') + '</select>' +
      '<div class="sum"><button class="btn btn-secondary btn-sm" onclick="BL.importClasses()">⇣ 홈페이지 반 불러오기</button><button class="btn btn-secondary btn-sm" onclick="BL.holidays()">휴일 지정</button><button class="btn btn-primary btn-sm" onclick="BL.editClass()">+ 반 추가</button></div></div>' +
      '<div class="bl-note" style="margin-bottom:10px;">수강료를 바꾸면 <b>앞으로 새로 넣는 수강반</b>에 적용돼요. 이미 다니는 학생 수강료를 같이 바꾸려면 수정 창에서 "현재 수강생에게도 적용"을 체크하세요.</div>' +
      (list.length ? '<div class="bl-tw tall"><table class="bl-t"><thead><tr><th>관</th><th>반형태</th><th>반명</th><th>담임</th><th class="r">수강료</th><th class="r">수강생</th><th>사용</th><th></th></tr></thead><tbody>' +
        list.map((c) => '<tr class="' + (c.active === false ? 'off' : '') + '"><td>' + branchShort(c.branch) + '</td><td>' + esc(c.category || '') + '</td><td><b>' + esc(c.name) + '</b></td><td>' + esc(c.teacherName || '') + '</td>' +
          '<td class="r">' + (c.feeMode === 'session' ? '회당 ' + won(c.sessionFee) + ' <small>' + esc((c.days || []).join('')) + '</small>' : (c.fee ? won(c.fee) : '<span style="color:var(--bl-red)">미입력</span>')) + '</td><td class="r">' + (cnt[c.id] || 0) + '</td><td>' + (c.active === false ? '안 씀' : '씀') + '</td>' +
          '<td><button class="bl-mini" onclick="BL.editClass(\'' + c.id + '\')">수정</button> <button class="bl-mini" onclick="BL.pickMove(\'' + c.id + '\')">반 이동·퇴원</button></td></tr>').join('') + '</tbody></table></div>'
        : '<div class="bl-empty">반이 없어요. "홈페이지 반 불러오기"를 누르면 홈페이지 학생들의 반으로 만들어져요.</div>') + '</div>' +

      '<div class="card" id="blMove"><div class="bl-head"><h3>반 이동 · 퇴원 일괄 처리</h3><select class="bl-in w180" id="blMc">' + classOpts(u.moveCls, '반 선택') + '</select></div>' +
      (mv ? (mvStudents.length ? '<div class="bl-chips" style="margin-bottom:12px;">' + mvStudents.map((s) => '<label class="bl-chip" style="display:inline-flex;gap:5px;align-items:center;"><input type="checkbox" class="blMk" value="' + s.id + '" checked style="accent-color:var(--purple,#5B3FA6)"> ' + esc(s.name) + '</label>').join('') + '</div>' +
        '<div class="bl-bar" style="margin-bottom:0;"><label class="bl-f"><span>처리일</span><input type="date" class="bl-in" id="blMd" value="' + t + '"></label>' +
        '<label class="bl-f"><span>옮길 반</span><select class="bl-in w180" id="blMto">' + classOpts('', '반 선택') + '</select></label>' +
        '<label class="bl-chk" style="padding-bottom:8px;"><input type="checkbox" id="blMkeep" checked> 기존 할인 유지</label>' +
        '<button class="btn btn-primary btn-sm" onclick="BL.bulkMove()">선택 학생 반 이동</button>' +
        '<button class="btn btn-secondary btn-sm" onclick="BL.bulkEnd(false)">선택 학생 이 반 수강 종료</button>' +
        '<button class="btn btn-danger btn-sm" onclick="BL.bulkEnd(true)">선택 학생 퇴원</button></div>'
        : '<div class="bl-empty">이 반에 수강 중인 학생이 없어요</div>') : '<div class="bl-empty">반을 고르면 수강생이 나와요</div>') + '</div>' +

      '<div class="card"><div class="bl-head"><h3>수납 설정</h3></div><div class="bl-profile" id="blSet">' +
      '<label class="bl-f"><span>자동 발생 시작 월</span><input type="month" class="bl-in" data-s="autoStartMonth" value="' + esc(st.autoStartMonth) + '"></label>' +
      '<label class="bl-f"><span>매월 며칠에 다음 달 수강료 발생</span><input class="bl-in num" data-s="genDay" value="' + esc(st.genDay || 20) + '"></label>' +
      '<label class="bl-f"><span>납입일 며칠 전에 안내 카톡</span><input class="bl-in num" data-s="notifyDays" value="' + esc(st.notifyDays || 4) + '"></label>' +
      '<label class="bl-f span2"><span>카드사 (쉼표로 구분)</span><input class="bl-in" data-s="cardCompanies" value="' + esc((st.cardCompanies || []).join(', ')) + '"></label>' +
      '<label class="bl-f span4"><span>기타 청구 항목 (쉼표로 구분)</span><input class="bl-in" data-s="etcItems" value="' + esc((st.etcItems || []).join(', ')) + '"></label></div>' +
      '<div class="bl-note" style="margin-top:8px;">시작 월보다 이전 달 수강료는 자동으로 만들지 않아요. 아카에서 데이터를 옮긴 뒤 시작 월을 정하면 겹치지 않아요.</div>' +
      '<div style="margin-top:12px;display:flex;gap:8px;"><button class="btn btn-primary btn-sm" onclick="BL.saveSettings()">설정 저장</button><button class="btn btn-secondary btn-sm" onclick="BL.runAuto()">지금 자동 발생 실행</button></div></div>' +
      '<div class="card" id="blPaySet"><div class="bl-empty">온라인 결제 설정을 불러오는 중...</div></div>';
    renderPaySettings();
    $('blCb').onchange = (e) => { u.branch = e.target.value; renderClasses(); };
    $('blMc').onchange = (e) => { u.moveCls = e.target.value; renderClasses(); };
  }
  BL.pickMove = (id) => { S.ui.classes.moveCls = id; renderClasses(); setTimeout(() => { const el = $('blMove'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30); };
  BL.editClass = (id, after) => {
    const c = id ? classById(id) : null; const isNew = !c; const x = c || { branch: '평촌관', active: true };
    modal({ title: isNew ? '반 추가' : '반 수정 · ' + x.name, body:
      '<div class="row"><label class="bl-f"><span>관</span><select class="bl-in" data-k="b">' + opts(['평촌관', '산본관'], x.branch) + '</select></label>' +
      '<label class="bl-f"><span>반형태 (아카의 반형태)</span><input class="bl-in" data-k="cat" value="' + esc(x.category || '') + '" placeholder="예: 평촌 고등 2"></label></div>' +
      '<div class="row"><label class="bl-f"><span>반명 (홈페이지 반 이름과 같게)</span><input class="bl-in" data-k="n" value="' + esc(x.name || '') + '" placeholder="예: 고2 3-B"></label>' +
      '<label class="bl-f"><span>담임</span><input class="bl-in" data-k="t" value="' + esc(x.teacherName || '') + '"></label></div>' +
      '<div class="row"><label class="bl-f"><span>수강료 (한 달)</span><input class="bl-in num" data-k="fee" value="' + (x.fee ? won(x.fee) : '') + '"></label>' +
      '<label class="bl-f"><span>사용</span><select class="bl-in" data-k="a">' + opts([{ v: '1', l: '씀' }, { v: '0', l: '안 씀 (목록에서 숨김)' }], x.active === false ? '0' : '1') + '</select></label></div>' +
      '<div class="bl-box gold"><div class="row"><label class="bl-f"><span>수강료 발생 방식</span><select class="bl-in" data-k="mode">' + opts([{ v: 'month', l: '월정액 — 입학일 기준 매달 같은 금액' }, { v: 'session', l: '횟수제 — 그 달 수업 횟수 × 회당 금액' }], x.feeMode || 'month') + '</select></label>' +
      '<label class="bl-f"><span>수업 요일</span><span class="bl-days">' + BLC.DOW.slice(1).concat(['일']).map((d) => '<label><input type="checkbox" data-d="' + d + '"' + ((x.days || []).includes(d) ? ' checked' : '') + '>' + d + '</label>').join('') + '</span></label></div>' +
      '<div class="row" data-k="sesRow"><label class="bl-f"><span>회당 금액 (횟수제)</span><input class="bl-in num" data-k="sfee" value="' + (x.sessionFee ? won(x.sessionFee) : '') + '"></label>' +
      '<label class="bl-f"><span>납입일 (횟수제 · 매월 며칠, 비우면 1일)</span><input class="bl-in num" data-k="spd" value="' + esc(x.sessionPayDay || '') + '" placeholder="1~31"></label></div>' +
      '<div class="bl-note" data-k="modeNote"></div></div>' +
      (isNew ? '' : '<label class="bl-chk"><input type="checkbox" data-k="apply"> 현재 수강생에게도 새 수강료 적용 (할인은 그대로)</label>'),
      onOpen: (r) => { r.querySelectorAll('.num').forEach((el) => el.addEventListener('blur', () => { if (el.value) el.value = won(num(el.value)); }));
        const md = r.querySelector('[data-k=mode]');
        const show = () => { const ses = md.value === 'session'; r.querySelector('[data-k=sesRow]').hidden = !ses;
          const days = [...r.querySelectorAll('[data-d]:checked')].map((el) => el.dataset.d);
          let t = ses ? '매달 그 달(1일~말일)의 수업 횟수만큼 수강료가 생깁니다. 수업 요일에서 「휴일」로 지정한 날은 빼고 셉니다. 중간에 들어온 학생은 들어온 날부터 셉니다.' : '입학일의 날짜가 매월 납입일이 되고, 매달 그 날짜에 같은 금액이 생깁니다. 수업 요일은 전반 때 선생님별 수업 횟수를 셀 때 씁니다.';
          if (ses && days.length && num(val(r, '[data-k=sfee]'))) { const m = ymOf(today()); const n = BLC.sessionDates(m + '-01', dueOf(m, 31), days, BLC.holidaySet(S.settings, val(r, '[data-k=b]'))).length; t += ' 이번 달이면 ' + n + '회 × ' + won(num(val(r, '[data-k=sfee]'))) + ' = ' + won(n * num(val(r, '[data-k=sfee]'))) + '원'; }
          r.querySelector('[data-k=modeNote]').textContent = t; };
        md.onchange = show; r.querySelectorAll('[data-d]').forEach((el) => { el.onchange = show; }); r.querySelector('[data-k=sfee]').addEventListener('input', show); show(); },
      buttons: [{ label: '취소' }, { label: isNew ? '추가' : '저장', cls: 'btn-primary', onClick: async (r) => {
        const d = { branch: val(r, '[data-k=b]'), category: val(r, '[data-k=cat]'), name: val(r, '[data-k=n]'), teacherName: val(r, '[data-k=t]'), fee: num(val(r, '[data-k=fee]')), active: val(r, '[data-k=a]') !== '0',
          feeMode: val(r, '[data-k=mode]') === 'session' ? 'session' : 'month', days: [...r.querySelectorAll('[data-d]:checked')].map((el) => el.dataset.d),
          sessionFee: num(val(r, '[data-k=sfee]')), sessionPayDay: Math.max(0, Math.min(31, num(val(r, '[data-k=spd]')))) || null };
        if (!d.name) { alert('반명을 넣어 주세요'); return false; }
        if (d.feeMode === 'session' && (!d.sessionFee || !d.days.length)) { alert('횟수제 반은 회당 금액과 수업 요일을 꼭 넣어 주세요.'); return false; }
        if (!d.category) d.category = guessCategory(d.branch, d.name);
        if (S.classes.some((k) => k.id !== (c && c.id) && k.name === d.name && k.branch === d.branch)) { alert('같은 관에 같은 이름의 반이 이미 있어요'); return false; }
        if (isNew) { const ref = await addDoc(collection(db, C.classes), d); S.classes.push({ id: ref.id, ...d }); }
        else {
          await updateDoc(doc(db, C.classes, c.id), d); Object.assign(c, d);
          const apply = chk(r, '[data-k=apply]');
          const F = await fsx(); const batch = F.writeBatch(db); let n = 0;
          S.students.forEach((s) => {
            let ch = false;
            const list = (s.enrollments || []).map((e) => { if (e.classId !== c.id) return e; const ne = { ...e, className: d.name }; if (apply && !e.end) { ne.fee = d.fee; if (e.discountPct) ne.discount = Math.round(d.fee * e.discountPct / 100); } if (ne.className !== e.className || ne.fee !== e.fee) ch = true; return ne; });
            if (ch) { batch.update(doc(db, C.students, s.id), { enrollments: list }); s.enrollments = list; n++; }
          });
          if (n) await batch.commit();
          if (n) toast('수강생 ' + n + '명 수강반 정보도 바꿨어요');
        }
        try { const a = await autoGenerate(await fsx()); if (a.made || a.fixed) toast('수강료 ' + (a.made ? a.made + '건 발생' : '') + (a.fixed ? ' ' + a.fixed + '건 회차 다시 계산' : '')); } catch (e) { console.error(e); }
        if (after) after(); else renderClasses();
      } }] });
  };
  BL.importClasses = async () => {
    const hp = hpList();
    const need = [];
    hp.forEach((x) => { if (x.classGroup && !S.classes.some((c) => c.name === x.classGroup && c.branch === (x.branch || '')) && !need.some((c) => c.name === x.classGroup && c.branch === (x.branch || ''))) need.push({ name: x.classGroup, branch: x.branch || '', teacherName: x.teacherName || '' }); });
    if (!need.length) { alert('새로 만들 반이 없어요 (홈페이지 반이 모두 들어와 있어요)'); return; }
    if (!confirm('홈페이지 학생들의 반 ' + need.length + '개를 만들까요?\n' + need.map((c) => branchShort(c.branch) + ' ' + c.name).join(', '))) return;
    try {
      for (const c of need) { const d = { ...c, category: guessCategory(c.branch, c.name), fee: 0, active: true }; const ref = await addDoc(collection(db, C.classes), d); S.classes.push({ id: ref.id, ...d }); }
      toast(need.length + '개 반을 만들었어요. 수강료를 넣어 주세요'); renderClasses();
    } catch (e) { fail(e); }
  };
  function moveTargets() { return [...document.querySelectorAll('#blMove .blMk:checked')].map((x) => studentById(x.value)).filter(Boolean); }
  // 한 학생의 반 이동 뒤 수강반 목록 (아직 저장 안 함)
  function moveEnroll(s, from, to, d, keep) {
    let disc = 0, reason = '', fromId = null;
    const enr = (s.enrollments || []).map((e) => { if (e.classId === from.id && !e.end) { disc = e.discount || 0; reason = e.discountReason || ''; fromId = e.id; return { ...e, end: addDays(d, -1), endReason: '전반' }; } return e; });
    const ne = { id: uid(), fromEnrollId: fromId, classId: to.id, className: to.name, fee: to.fee || 0, discount: keep ? disc : 0, discountReason: keep ? reason : '', start: d, end: '', auto: true };
    enr.push(ne);
    return { s, enr, ne, fromId };
  }
  /* 반을 옮기면 겹치는 예전 반 수강료 찾기 (저장된 것은 바꾸지 않음)
     · open: 안 낸 예전 반 수강료 — over 면 새 반에서도 같은 달 수강료가 생김
     · paid: 이미 (일부라도) 낸 예전 반 수강료인데 새 반에서도 같은 달이 생김 → 새 반은 그 달을 건너뜀 (학생 관리 「전반」과 같은 규칙) */
  function moveOverlap(mv, from, d, charges) {
    const olds = charges.filter((c) => c.item === '수강료' && c.status !== '취소' && (c.enrollId ? c.enrollId === mv.fromId : c.classId ? c.classId === from.id : nk(c.className) === nk(from.name)));
    const out = { open: [], paid: [] }; if (!olds.length) return out;
    const until = dueOf(olds.map((c) => c.month).sort().pop(), 31);
    const made = new Set(autoTargets({ students: [{ ...mv.s, status: '재원', enrollments: mv.enr }], until, ignore: new Set(olds.map((c) => c.id)) }).filter((x) => x.data.enrollId === mv.ne.id).map((x) => x.data.month));
    olds.forEach((c) => {
      const per = BLC.chargePeriod(c), over = made.has(c.month);
      if ((c.paid || 0) > 0) { if (over && per.end >= d) out.paid.push(c); return; }
      if (c.auto && c.feeMode === 'session' && (from.days || []).length) return;   // 횟수제 자동 청구는 종료일에 맞춰 회차 · 금액이 저절로 다시 계산됨
      if (remain(c) > 0 && (c.dueDate >= d || over)) out.open.push({ c, over, pick: over && per.start >= d });
    });
    return out;
  }
  BL.bulkMove = async () => {
    const from = classById(S.ui.classes.moveCls), to = classById(val(document, '#blMto')), d = val(document, '#blMd') || today(), keep = chk(document, '#blMkeep');
    const list = moveTargets();
    if (!to) { alert('옮길 반을 골라 주세요'); return; }
    if (to.id === from.id) { alert('같은 반이에요'); return; }
    if (!list.length) { alert('학생을 체크해 주세요'); return; }
    if (!confirm(list.length + '명을 ' + from.name + ' → ' + to.name + '(으)로 ' + d + '에 옮길까요?\n' + from.name + ' 수강은 전날로 종료되고, ' + to.name + ' 수강료(' + won(to.fee) + '원)로 새로 시작해요.')) return;
    try {
      // 예전 반 수강료가 남아 있으면 먼저 알려 주고 고르게 함 (저절로 지우지 않음)
      const moves = [];
      for (const s of list) {
        const cs = await chargesOfStudent(s); cs.forEach((c) => S.charges.set(c.id, c));
        const mv = moveEnroll(s, from, to, d, keep); mv.ov = moveOverlap(mv, from, d, cs); moves.push(mv);
      }
      const run = async (cancelIds) => {
        const F = await fsx(); const batch = F.writeBatch(db); let nCancel = 0; const late = [], done = [];
        for (const mv of moves) {
          const skip = mv.ov.paid.map((c) => c.month);
          for (const { c, over } of mv.ov.open) {
            if (!cancelIds.has(c.id)) { if (over) skip.push(c.month); continue; }
            // 고르는 사이에 낸 것은 취소하지 않음
            const sn = await getDoc(doc(db, C.charges, c.id)), now = sn.exists() ? sn.data() : null;
            if (!now || now.status === '취소') continue;
            if ((now.paid || 0) > 0) { late.push(mv.s.name + ' ' + (c.title || '')); if (over) skip.push(c.month); continue; }
            const patch = { status: '취소', cancelReason: '반 이동', history: (now.history || []).concat([{ at: today(), by: who(), text: '청구 취소 · 반 이동 ' + from.name + ' → ' + to.name + ' (' + d + ')' }]) };
            batch.update(doc(db, C.charges, c.id), patch); done.push([c.id, { id: c.id, ...now, ...patch }]); nCancel++;
          }
          if (skip.length) mv.ne.skipMonths = [...new Set(skip)];
          batch.update(doc(db, C.students, mv.s.id), { enrollments: mv.enr });
        }
        await batch.commit();
        moves.forEach((mv) => { mv.s.enrollments = mv.enr; }); done.forEach(([id, c]) => S.charges.set(id, c));
        let made = 0; try { made = (await autoGenerate(F)).made; } catch (e) { console.error('[수납] 자동 발생 실패', e); }
        toast(list.length + '명 반 이동했어요' + (nCancel ? ' · 예전 반 청구 ' + nCancel + '건 취소' : '') + (made ? ' · 수강료 ' + made + '건 발생' : ''));
        if (late.length) alert('그 사이에 납입된 청구라 취소하지 않았어요.\n' + late.join('\n'));
        renderClasses();
      };
      const hit = moves.filter((mv) => mv.ov.open.length || mv.ov.paid.length);
      if (!hit.length) { await run(new Set()); return; }
      const nOpen = hit.reduce((a, mv) => a + mv.ov.open.length, 0);
      modal({ title: '예전 반 수강료가 남아 있어요', wide: true, body:
        '<div class="bl-note" style="margin-bottom:8px;">' + esc(from.name) + ' 반으로 이미 만든 수강료예요. ' + (nOpen ? '<b>체크한 것은 취소</b>하고, 체크를 풀면 그대로 두고 받아요. 그대로 둔 달은 ' + esc(to.name) + ' 반 수강료를 또 만들지 않아요.' : '이미 낸 달이라 ' + esc(to.name) + ' 반 수강료를 또 만들지 않아요.') + '</div>' +
        '<div class="bl-tw mid"><table class="bl-t"><thead><tr><th class="c">취소</th><th>학생</th><th>예전 반 수강료</th><th>납입기한</th><th class="r">금액</th><th>안내</th></tr></thead><tbody>' +
        hit.map((mv) => mv.ov.open.map((x) => '<tr><td class="c"><input type="checkbox" data-mvc="' + esc(x.c.id) + '"' + (x.pick ? ' checked' : '') + '></td><td><b>' + esc(mv.s.name) + '</b></td><td>' + esc(x.c.title || '') + '</td><td>' + shortD(x.c.dueDate) + '</td><td class="r">' + won(x.c.amount) + '</td><td class="wrap">' +
            (x.over ? '취소하면 ' + esc(to.name) + ' 반 수강료로 새로 생겨요' : '이 달은 ' + esc(to.name) + ' 반 수강료가 저절로 생기지 않아요. 취소하면 이 달 수강료를 직접 만들어야 해요') + '</td></tr>').join('') +
          mv.ov.paid.map((c) => '<tr><td class="c">-</td><td><b>' + esc(mv.s.name) + '</b></td><td>' + esc(c.title || '') + '</td><td>' + shortD(c.dueDate) + '</td><td class="r">' + won(c.amount) + '</td><td class="wrap">' + won(c.paid) + '원을 이미 내서 그대로 둬요</td></tr>').join('')).join('') + '</tbody></table></div>',
        buttons: [{ label: '옮기지 않기' }, { label: nOpen ? '고른 대로 옮기기' : '옮기기', cls: 'btn-primary', onClick: async (r) => { await run(new Set([...r.querySelectorAll('[data-mvc]')].filter((x) => x.checked).map((x) => x.dataset.mvc))); } }] });
    } catch (e) { fail(e); }
  };
  BL.bulkEnd = async (leave) => {
    const from = classById(S.ui.classes.moveCls), d = val(document, '#blMd') || today();
    const list = moveTargets();
    if (!list.length) { alert('학생을 체크해 주세요'); return; }
    if (!confirm(list.length + '명을 ' + d + '에 ' + (leave ? '퇴원 처리할까요?\n모든 수강반이 종료되고 상태가 "퇴원"으로 바뀌어요.\n퇴원일 뒤가 납입 기한인 미납 수강료는 취소돼요.' : from.name + ' 수강 종료할까요?'))) return;
    try {
      const F = await fsx(); const batch = F.writeBatch(db);
      list.forEach((s) => {
        if (leave) return;   // 퇴원은 아래에서 한 명씩 (퇴원일 뒤 미납 수강료 취소까지 같은 규칙으로)
        const enr = (s.enrollments || []).map((e) => (!e.end && e.classId === from.id) ? { ...e, end: d } : e);
        const patch = { enrollments: enr };
        batch.update(doc(db, C.students, s.id), patch); Object.assign(s, patch);
      });
      await batch.commit();
      if (leave) { let n = 0; const ask = []; for (const st of list) { const r = await applyLeave(st, d); n += r ? r.canceled : 0; if (r && r.paidN) ask.push(st.name + ' ' + won(r.paidAmount) + '원'); }
        if (n || ask.length) alert('퇴원일 뒤 미납 수강료 ' + n + '건을 취소했어요.' + (ask.length ? '\n\n퇴원일 뒤 수강료를 이미 낸 학생 — 환불할지 확인해 주세요\n' + ask.join('\n') : '')); }
      // 종료일 뒤 미납 청구 안내
      const after = [...S.charges.values()].filter((c) => list.some((s) => s.id === c.bsId) && c.status !== '취소' && (c.paid || 0) === 0 && c.dueDate > d && (leave || c.classId === from.id));
      let hpMsg = '';
      if (leave) { let h = 0; for (const st of list) { if ((await pushHomepageStatus(st, true, d)).includes('홈페이지도')) h++; } if (h) hpMsg = ' · 홈페이지 ' + h + '명도 퇴원'; else if (P) hpMsg = ' · 테스트 모드라 홈페이지는 그대로'; }
      toast(list.length + '명 처리했어요' + hpMsg + (after.length ? ' · 종료일 뒤 청구 ' + after.length + '건은 남아 있어요 (필요하면 학생 수납에서 취소)' : ''));
      renderClasses();
    } catch (e) { fail(e); }
  };
  // ── 온라인 결제 설정 (토스페이먼츠 키 · 청구서 안내 문구) ──────────────
  //   billPayConfig/main   : academyName · linkDays · notices{평촌관,산본관}
  //   billPayConfig/secret : live{평촌관:{clientKey,secretKey}, 산본관:{...}} · test{clientKey,secretKey}
  //   (실제·테스트 공용 설정 — 시크릿 키는 화면에 가려서 보여주고, 새로 입력할 때만 바뀜)
  const mask = (k) => k ? k.slice(0, 12) + '••••••' + k.slice(-4) : '';
  async function renderPaySettings() {
    const box = $('blPaySet'); if (!box) return;
    let m = {}, sc = {};
    try { const [a, b] = await Promise.all([getDoc(doc(db, 'billPayConfig', 'main')), getDoc(doc(db, 'billPayConfig', 'secret'))]); m = a.exists() ? a.data() : {}; sc = b.exists() ? b.data() : {}; }
    catch (e) { box.innerHTML = '<div class="bl-empty">설정을 불러오지 못했어요: ' + esc(e.message) + '</div>'; return; }
    const live = sc.live || {}, test = sc.test || {}, nt = m.notices || {};
    const keyRow = (title, k, cur) => '<div class="bl-box" style="margin-bottom:8px;"><b>' + title + '</b>' + (cur.clientKey && cur.secretKey ? ' <span class="bl-tag gold">연결됨' + (/^test_/.test(cur.clientKey) ? ' (테스트 키)' : '') + '</span>' : ' <span class="bl-tag gray">키 없음</span>') +
      '<div class="row" style="margin-top:6px;"><label class="bl-f"><span>클라이언트 키</span><input class="bl-in" data-pk="' + k + '.clientKey" value="' + esc(cur.clientKey || '') + '" placeholder="live_ck_... 또는 test_ck_..."></label>' +
      '<label class="bl-f"><span>시크릿 키 (새로 넣을 때만)</span><input class="bl-in" data-pk="' + k + '.secretKey" value="" placeholder="' + esc(mask(cur.secretKey) || 'live_sk_... 또는 test_sk_...') + '"></label></div></div>';
    box.innerHTML = '<div class="bl-head"><h3>온라인 결제 설정 (토스페이먼츠)</h3></div>' +
      '<div class="bl-note" style="margin-bottom:10px;">토스페이먼츠 상점관리자 › 개발자센터 › API 키에서 <b>API 개별 연동 키</b>(클라이언트 키·시크릿 키)를 관별로 넣어 주세요. 사업자가 관마다 다르면 키도 관마다 달라요.<br>' +
      '테스트 화면에서는 아래 테스트 키로만 결제돼요 (비워 두면 토스 문서용 공개 테스트 키 사용).</div>' +
      keyRow('평촌관 (실제)', 'live.평촌관', live['평촌관'] || {}) + keyRow('산본관 (실제)', 'live.산본관', live['산본관'] || {}) + keyRow('테스트', 'test', test) +
      '<div class="row"><label class="bl-f"><span>결제 링크 유효 기간 (일)</span><input class="bl-in num" id="blPdays" value="' + esc(m.linkDays || 30) + '"></label>' +
      '<label class="bl-f"><span>학원 이름 (청구서 맨 위)</span><input class="bl-in" id="blPname" value="' + esc(m.academyName || '송우찬수학학원') + '"></label></div>' +
      '<div class="row"><label class="bl-f"><span>평촌관 청구서 안내 문구</span><textarea class="bl-in" rows="3" id="blPnPc" placeholder="예: 계좌이체를 원하시면 OO은행 ... 으로 보내 주셔도 됩니다.">' + esc(nt['평촌관'] || '') + '</textarea></label>' +
      '<label class="bl-f"><span>산본관 청구서 안내 문구</span><textarea class="bl-in" rows="3" id="blPnSb">' + esc(nt['산본관'] || '') + '</textarea></label></div>' +
      '<div class="bl-note">토스 웹훅 주소 (개발자센터 › 웹훅 › PAYMENT_STATUS_CHANGED): <code>https://asia-northeast3-songmath.cloudfunctions.net/billTossHook</code> — 상점관리자에서 결제를 취소하면 납입 이력에 경고가 떠요.</div>' +
      '<div style="margin-top:12px;"><button class="btn btn-primary btn-sm" onclick="BL.savePaySettings()">온라인 결제 설정 저장</button></div>';
  }
  BL.savePaySettings = async () => {
    const box = $('blPaySet'); if (!box) return;
    try {
      const cur = await getDoc(doc(db, 'billPayConfig', 'secret'));
      const sc = cur.exists() ? cur.data() : {};
      sc.live = sc.live || {}; sc.test = sc.test || {};
      let bad = '';
      box.querySelectorAll('[data-pk]').forEach((el) => {
        const v = el.value.trim(); const [a, b, c] = el.dataset.pk.split('.');
        const tgt = c ? (sc[a][b] = sc[a][b] || {}) : sc[a]; const key = c || b;
        if (key === 'secretKey' && !v) return;               // 비워 두면 기존 시크릿 키 유지
        if (v && key === 'clientKey' && !/^(live|test)_(g?ck)_/.test(v)) bad = '클라이언트 키는 live_ck_ 또는 test_ck_ 로 시작해요';
        if (v && key === 'secretKey' && !/^(live|test)_(g?sk)_/.test(v)) bad = '시크릿 키는 live_sk_ 또는 test_sk_ 로 시작해요';
        tgt[key] = v;
      });
      if (bad) { alert(bad); return; }
      await setDoc(doc(db, 'billPayConfig', 'secret'), sc);
      await setDoc(doc(db, 'billPayConfig', 'main'), { linkDays: Math.max(1, Math.min(90, num($('blPdays').value) || 30)), academyName: $('blPname').value.trim() || '송우찬수학학원',
        notices: { '평촌관': $('blPnPc').value.trim(), '산본관': $('blPnSb').value.trim() } }, { merge: true });
      toast('온라인 결제 설정을 저장했어요'); renderPaySettings();
    } catch (e) { fail(e); }
  };
  BL.saveSettings = async () => {
    const r = $('blSet'); const g = (k) => r.querySelector('[data-s=' + k + ']').value.trim();
    const d = { autoStartMonth: g('autoStartMonth') || ymOf(today()), genDay: Math.max(1, Math.min(28, num(g('genDay')) || 20)), notifyDays: Math.max(0, Math.min(15, num(g('notifyDays')))),
      cardCompanies: g('cardCompanies').split(',').map((x) => x.trim()).filter(Boolean), etcItems: g('etcItems').split(',').map((x) => x.trim()).filter(Boolean) };
    try { await setDoc(doc(db, C.settings, 'main'), d, { merge: true }); Object.assign(S.settings, d); toast('설정을 저장했어요'); renderClasses(); } catch (e) { fail(e); }
  };

  // ═════════════════════════════════════════════════════════
  // 6) 교재
  // ═════════════════════════════════════════════════════════
  window.initBillBooks = async function () {
    const root = $('blBooks'); if (!root) return;
    const u = S.ui.books; u.q = u.q || ''; u.showOff = !!u.showOff; u.from = u.from || ymOf(today()) + '-01'; u.to = u.to || today();
    root.innerHTML = '<div class="bl-empty">불러오는 중...</div>';
    try { await loadAll(); await renderBooks(); } catch (e) { fail(e); }
  };
  async function renderBooks() {
    const u = S.ui.books;
    const q = u.q.replace(/\s+/g, '').toLowerCase();
    const list = S.books.filter((b) => (u.showOff || b.active !== false) && (!q || (b.name || '').replace(/\s+/g, '').toLowerCase().includes(q))).sort((a, b) => sortKo(a.name, b.name));
    const b = S.books.find((x) => x.id === S.cur.book);
    let moves = [];
    if (b) { const ms = await getDocs(query(collection(db, C.moves), where('bookId', '==', b.id))); moves = ms.docs.map((d) => ({ id: d.id, ...d.data() })).sort((x, y) => sortKo(y.date + (y.createdAt ? y.createdAt.seconds : ''), x.date + (x.createdAt ? x.createdAt.seconds : ''))).slice(0, 80); }
    $('blBooks').innerHTML =
      '<div class="bl-split"><aside class="bl-side"><input class="bl-in" id="blBq" placeholder="교재 검색" value="' + esc(u.q) + '">' +
      '<label class="bl-chk" style="margin-top:6px;"><input type="checkbox" id="blBoff"' + (u.showOff ? ' checked' : '') + '> 안 쓰는 교재도 보기</label>' +
      '<div class="bl-slist">' + (list.length ? list.map((x) => '<div class="bl-sitem' + (S.cur.book === x.id ? ' on' : '') + (x.active === false ? ' off' : '') + '" onclick="BL.pickBook(\'' + x.id + '\')"><span class="n" style="font-weight:600;font-size:12.5px;flex:1;">' + esc(x.name) + '</span><span class="m" style="flex:none;' + ((x.stock || 0) <= (x.safeStock || 0) ? 'color:var(--bl-red);font-weight:700;' : '') + '">' + (x.stock || 0) + '권</span></div>').join('') : '<div class="bl-empty">교재가 없어요</div>') + '</div>' +
      '<div style="display:flex;flex-direction:column;gap:6px;margin-top:10px;"><button class="btn btn-secondary btn-sm" onclick="BL.editBook()">+ 교재 추가</button><button class="btn btn-secondary btn-sm" onclick="BL.importBooks()">⇣ 엑셀로 교재 한꺼번에 넣기</button></div></aside><div>' +
      (b ? '<div class="card"><div class="bl-head"><h3>' + esc(b.name) + '</h3>' + (b.active === false ? '<span class="bl-tag gray">안 씀</span>' : '') +
        '<div class="sum"><span>재고 <b style="font-size:18px;' + ((b.stock || 0) <= (b.safeStock || 0) ? 'color:var(--bl-red)' : '') + '">' + (b.stock || 0) + '권</b></span><span>구매가 <b>' + won(b.buyPrice) + '</b></span><span>판매가 <b>' + won(b.sellPrice) + '</b></span></div></div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="btn btn-primary btn-sm" onclick="BL.sellBook()">판매 (학생 청구)</button><button class="btn btn-secondary btn-sm" onclick="BL.stockBook(\'입고\')">입고</button>' +
        '<button class="btn btn-secondary btn-sm" onclick="BL.stockBook(\'반품\')">반품</button><button class="btn btn-secondary btn-sm" onclick="BL.stockBook(\'폐기\')">폐기</button><button class="btn btn-secondary btn-sm" onclick="BL.stockBook(\'증정\')">증정 · 강사 지급</button>' +
        '<span style="flex:1"></span><button class="btn btn-secondary btn-sm" onclick="BL.editBook(\'' + b.id + '\')">교재 정보 수정</button></div></div>' +
        '<div class="card"><h3>입출고 기록</h3>' + (moves.length ? '<div class="bl-tw mid"><table class="bl-t"><thead><tr><th>날짜</th><th>구분</th><th class="r">권수</th><th>학생 · 거래처</th><th>메모</th><th>처리자</th></tr></thead><tbody>' +
          moves.map((m) => '<tr><td>' + shortD(m.date) + '</td><td><span class="bl-st ' + (m.type === '입고' || m.type === '판매취소' ? 'paid' : m.type === '판매' ? 'wait' : 'part') + '">' + esc(m.type) + '</span></td><td class="r">' + (m.qty || 0) + '</td><td>' + (m.bsId ? '<button class="lnk" onclick="BL.openStudent(\'' + m.bsId + '\')">' + esc(m.studentName) + '</button>' : esc(m.vendor || '')) + '</td><td class="wrap">' + esc(m.memo || '') + '</td><td>' + esc(m.by || '') + '</td></tr>').join('') +
          '</tbody></table></div>' : '<div class="bl-empty">기록이 없어요</div>') + '</div>'
        : '<div class="card"><div class="bl-empty">왼쪽에서 교재를 고르세요.</div></div>') +
      '<div class="card"><div class="bl-head"><h3>판매 집계</h3><input type="date" class="bl-in" id="blBf" value="' + u.from + '"> ~ <input type="date" class="bl-in" id="blBt" value="' + u.to + '">' +
      '<button class="btn btn-secondary btn-sm" id="blBsum">조회</button><div class="sum"><button class="btn btn-secondary btn-sm" id="blBxl">엑셀로 저장</button></div></div><div id="blBsumOut"><div class="bl-empty">기간을 정하고 조회를 누르세요</div></div></div>' +
      '</div></div>';
    $('blBq').oninput = (e) => { u.q = e.target.value; const pos = e.target.selectionStart; renderBooks().then(() => { const el = $('blBq'); el.focus(); el.setSelectionRange(pos, pos); }); };
    $('blBoff').onchange = (e) => { u.showOff = e.target.checked; renderBooks(); };
    $('blBf').onchange = (e) => { u.from = e.target.value; };
    $('blBt').onchange = (e) => { u.to = e.target.value; };
    $('blBsum').onclick = () => bookSummary();
    $('blBxl').onclick = () => bookSummary(true);
  }
  BL.pickBook = (id) => { S.cur.book = id; renderBooks(); };
  async function bookSummary(excel) {
    const u = S.ui.books;
    const ms = await getDocs(query(collection(db, C.moves), where('date', '>=', u.from)));
    const g = {};
    ms.docs.forEach((d) => { const m = d.data(); if (m.date > u.to) return; const x = g[m.bookId] || (g[m.bookId] = { 입고: 0, 판매: 0, 판매취소: 0, 반품: 0, 폐기: 0, 증정: 0 }); x[m.type] = (x[m.type] || 0) + (m.qty || 0); });
    const rows = S.books.filter((b) => g[b.id]).sort((a, b) => sortKo(a.name, b.name)).map((b) => { const x = g[b.id]; const sold = x.판매 - x.판매취소; return [b.name, x.입고, x.반품, x.폐기, sold, x.증정, b.stock || 0, b.sellPrice || 0, sold * (b.sellPrice || 0)]; });
    const head = ['교재명', '입고', '반품', '폐기', '판매(취소 뺌)', '증정', '현재 재고', '판매가', '판매 금액'];
    if (excel) { exportXlsx([head].concat(rows), '교재판매집계_' + u.from + '_' + u.to + '.xlsx'); return; }
    const tot = rows.reduce((a, r) => a + r[8], 0);
    $('blBsumOut').innerHTML = rows.length ? '<div class="bl-tw mid"><table class="bl-t"><thead><tr>' + head.map((h, i) => '<th' + (i ? ' class="r"' : '') + '>' + h + '</th>').join('') + '</tr></thead><tbody>' +
      rows.map((r) => '<tr>' + r.map((v, i) => '<td' + (i ? ' class="r"' : '') + '>' + (i >= 7 ? won(v) : esc(v)) + '</td>').join('') + '</tr>').join('') +
      '</tbody><tfoot><tr><td>계</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td class="r">' + won(tot) + '</td></tr></tfoot></table></div>' : '<div class="bl-empty">이 기간 입출고가 없어요</div>';
  }
  BL.editBook = (id) => {
    const b = id ? S.books.find((x) => x.id === id) : null; const isNew = !b; const x = b || { active: true, stock: 0, safeStock: 0 };
    modal({ title: isNew ? '교재 추가' : '교재 정보 수정', body:
      '<label class="bl-f"><span>교재명</span><input class="bl-in" data-k="n" value="' + esc(x.name || '') + '" placeholder="예: (P) 1일 20제 미적분 기본"></label>' +
      '<div class="row three"><label class="bl-f"><span>구매가</span><input class="bl-in num" data-k="bp" value="' + (x.buyPrice ? won(x.buyPrice) : '') + '"></label>' +
      '<label class="bl-f"><span>판매가</span><input class="bl-in num" data-k="sp" value="' + (x.sellPrice ? won(x.sellPrice) : '') + '"></label>' +
      '<label class="bl-f"><span>안전 재고 (이하면 빨간색)</span><input class="bl-in num" data-k="ss" value="' + (x.safeStock || 0) + '"></label></div>' +
      (isNew ? '<label class="bl-f"><span>지금 재고</span><input class="bl-in num" data-k="st" value="0"></label>' : '') +
      '<label class="bl-f"><span>사용</span><select class="bl-in" data-k="a">' + opts([{ v: '1', l: '씀' }, { v: '0', l: '안 씀' }], x.active === false ? '0' : '1') + '</select></label>',
      buttons: [{ label: '취소' }, { label: isNew ? '추가' : '저장', cls: 'btn-primary', onClick: async (r) => {
        const d = { name: val(r, '[data-k=n]'), buyPrice: num(val(r, '[data-k=bp]')), sellPrice: num(val(r, '[data-k=sp]')), safeStock: num(val(r, '[data-k=ss]')), active: val(r, '[data-k=a]') !== '0' };
        if (!d.name) { alert('교재명을 넣어 주세요'); return false; }
        if (isNew) { d.stock = num(val(r, '[data-k=st]')); const ref = await addDoc(collection(db, C.books), d); S.books.push({ id: ref.id, ...d }); S.cur.book = ref.id; }
        else { await updateDoc(doc(db, C.books, b.id), d); Object.assign(b, d); }
        renderBooks();
      } }] });
  };
  BL.stockBook = (type) => {
    const b = S.books.find((x) => x.id === S.cur.book); if (!b) return;
    modal({ title: type + ' · ' + b.name, body:
      '<div class="row"><label class="bl-f"><span>날짜</span><input type="date" class="bl-in" data-k="d" value="' + today() + '"></label>' +
      '<label class="bl-f"><span>권수</span><input class="bl-in num" data-k="q"></label></div>' +
      (type === '입고' || type === '반품' ? '<label class="bl-f"><span>거래처</span><input class="bl-in" data-k="v" placeholder="예: 학원 · 판수학"></label>' : '') +
      '<label class="bl-f"><span>메모</span><input class="bl-in" data-k="m"></label>',
      buttons: [{ label: '취소' }, { label: type, cls: 'btn-primary', onClick: async (r) => {
        const q = num(val(r, '[data-k=q]')); if (q <= 0) { alert('권수를 넣어 주세요'); return false; }
        const F = await fsx(); const delta = type === '입고' ? q : -q;
        // 재고보다 많이 뺄 수 없음 (폐기 · 증정). 다른 자리에서 바뀌었을 수 있어 지금 재고를 다시 읽음
        if (type === '폐기' || type === '증정') {
          const sn = await getDoc(doc(db, C.books, b.id)); if (sn.exists()) b.stock = Number(sn.data().stock) || 0;
          if (q > (b.stock || 0)) { alert('재고(' + (b.stock || 0) + '권)보다 많이 ' + type + '할 수 없어요. (' + q + '권)\n재고가 실제와 다르면 먼저 「입고」로 맞춰 주세요.'); return false; }
        }
        await updateDoc(doc(db, C.books, b.id), { stock: F.increment(delta) });
        await addDoc(collection(db, C.moves), { bookId: b.id, bookName: b.name, type, qty: q, date: val(r, '[data-k=d]') || today(), vendor: val(r, '[data-k=v]'), memo: val(r, '[data-k=m]'), by: who(), createdAt: F.serverTimestamp() });
        b.stock = (b.stock || 0) + delta; toast(type + ' ' + q + '권 처리했어요'); renderBooks();
      } }] });
  };
  BL.sellBook = () => {
    const b = S.books.find((x) => x.id === S.cur.book); if (!b) return;
    const pick = new Set();
    const body =
      '<div class="bl-note">' + esc(b.name) + ' · 재고 ' + (b.stock || 0) + '권 · 판매가 ' + won(b.sellPrice) + '원</div>' +
      '<div class="row"><label class="bl-f"><span>반으로 고르기</span><select class="bl-in" data-k="cls">' + classOpts('', '반 선택') + '</select></label>' +
      '<label class="bl-f"><span>이름으로 찾기</span><input class="bl-in" data-k="q" placeholder="이름 입력"></label></div>' +
      '<div data-k="found" class="bl-chips"></div>' +
      '<div class="bl-box"><div style="font-size:12px;color:var(--muted);margin-bottom:6px;">판매할 학생 <b data-k="cnt">0</b>명</div><div data-k="picked" class="bl-chips"></div></div>' +
      '<div class="row three"><label class="bl-f"><span>1인 권수</span><input class="bl-in num" data-k="qty" value="1"></label>' +
      '<label class="bl-f"><span>1권 가격</span><input class="bl-in num" data-k="price" value="' + won(b.sellPrice) + '"></label>' +
      '<label class="bl-f"><span>납입 기한</span><input type="date" class="bl-in" data-k="due" value="' + today() + '"></label></div>' +
      '<div class="bl-note">학생마다 교재비 청구가 생기고 재고가 줄어요. 돈은 학생 수납에서 납입 처리하세요.</div>';
    modal({ title: '교재 판매', wide: true, body,
      onOpen: (r) => {
        const found = r.querySelector('[data-k=found]'), picked = r.querySelector('[data-k=picked]');
        const draw = () => {
          picked.innerHTML = [...pick].map((id) => { const s = studentById(id); return s ? '<button type="button" class="bl-chip on" data-del="' + id + '">' + esc(s.name) + ' ×</button>' : ''; }).join('') || '<span class="bl-note">아직 없어요</span>';
          r.querySelector('[data-k=cnt]').textContent = pick.size;
        };
        const show = (list) => { found.innerHTML = list.slice(0, 60).map((s) => '<button type="button" class="bl-chip' + (pick.has(s.id) ? ' on' : '') + '" data-add="' + s.id + '">' + esc(s.name) + ' <small>' + esc(classNames(s)) + '</small></button>').join(''); };
        r.querySelector('[data-k=cls]').onchange = (e) => { const list = S.students.filter((s) => s.status === '재원' && activeEnrolls(s).some((x) => x.classId === e.target.value)); list.forEach((s) => pick.add(s.id)); show(list); draw(); };
        r.querySelector('[data-k=q]').oninput = (e) => { const q = e.target.value.trim(); show(q ? S.students.filter((s) => s.status !== '퇴원' && s.name.includes(q)) : []); };
        found.onclick = (e) => { const x = e.target.closest('[data-add]'); if (!x) return; const id = x.dataset.add; if (pick.has(id)) pick.delete(id); else pick.add(id); x.classList.toggle('on', pick.has(id)); draw(); };
        picked.onclick = (e) => { const x = e.target.closest('[data-del]'); if (!x) return; pick.delete(x.dataset.del); draw(); const f = found.querySelector('[data-add="' + x.dataset.del + '"]'); if (f) f.classList.remove('on'); };
        draw();
      },
      buttons: [{ label: '취소' }, { label: '판매', cls: 'btn-primary', onClick: async (r) => {
        const qty = Math.max(1, num(val(r, '[data-k=qty]'))), price = num(val(r, '[data-k=price]')), due = val(r, '[data-k=due]') || today();
        if (!pick.size) { alert('학생을 골라 주세요'); return false; }
        const need = pick.size * qty;
        if (need > (b.stock || 0) && !confirm('재고(' + (b.stock || 0) + '권)보다 많이 팔아요 (' + need + '권). 그대로 할까요?')) return false;
        const F = await fsx();
        for (const id of pick) {
          const s = studentById(id); if (!s) continue;
          const cid = await addCharge(s, { item: '교재비', title: b.name + (qty > 1 ? ' ×' + qty : ''), amount: price * qty, dueDate: due, bookId: b.id, qty });
          await addDoc(collection(db, C.moves), { bookId: b.id, bookName: b.name, type: '판매', qty, date: today(), bsId: s.id, studentName: s.name, chargeId: cid, memo: '', by: who(), createdAt: F.serverTimestamp() });
        }
        await updateDoc(doc(db, C.books, b.id), { stock: F.increment(-need) });
        b.stock = (b.stock || 0) - need;
        toast(pick.size + '명에게 판매했어요 (교재비 청구 생성)'); renderBooks();
      } }] });
  };
  BL.importBooks = () => {
    modal({ title: '엑셀로 교재 한꺼번에 넣기', body:
      '<div class="bl-note">첫 줄 제목: <b>교재명 · 구매가 · 판매가 · 재고</b> (아카 판매집계 엑셀을 그대로 써도 돼요 — "교재명", "현재재고", "판매가격" 칸을 찾아 읽어요). 같은 이름 교재는 가격·재고를 덮어써요. 파일에 재고 칸이 없거나 비어 있으면 재고는 그대로 둬요.</div>' +
      '<input type="file" accept=".xlsx,.xls,.csv" class="bl-in" data-k="f">',
      buttons: [{ label: '취소' }, { label: '넣기', cls: 'btn-primary', onClick: async (r) => {
        const f = r.querySelector('[data-k=f]').files[0]; if (!f) { alert('파일을 골라 주세요'); return false; }
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
        const pickCol = (row, names) => { for (const k of Object.keys(row)) { const kk = k.replace(/\s+/g, ''); if (names.some((n) => kk === n)) return row[k]; } return ''; };
        const has = (v) => /\d/.test(String(v == null ? '' : v));   // 칸이 없거나 비어 있으면 false (0 은 true)
        let add = 0, upd = 0, noStock = 0;
        for (const row of rows) {
          const name = String(pickCol(row, ['교재명', '책제목', '교재'])).trim(); if (!name) continue;
          const stockCell = pickCol(row, ['재고', '현재재고', '재고권수']);
          const d = { name, buyPrice: num(pickCol(row, ['구매가', '구매가격'])), sellPrice: num(pickCol(row, ['판매가', '판매가격'])), stock: num(stockCell), active: true };
          const ex = S.books.find((b) => b.name === name);
          if (ex) { const p = {}; ['buyPrice', 'sellPrice', 'stock'].forEach((k) => { if (k === 'stock' ? has(stockCell) : d[k]) p[k] = d[k]; }); if (!has(stockCell)) noStock++; if (Object.keys(p).length) { await updateDoc(doc(db, C.books, ex.id), p); Object.assign(ex, p); upd++; } }
          else { d.safeStock = 0; const ref = await addDoc(collection(db, C.books), d); S.books.push({ id: ref.id, ...d }); add++; }
        }
        toast('새 교재 ' + add + '개 · 바뀐 교재 ' + upd + '개' + (noStock ? ' · 재고 칸이 없어 재고를 그대로 둔 교재 ' + noStock + '개' : '')); renderBooks();
      } }] });
  };


  // ═════════════════════════════════════════════════════════
  // 7) 아카 데이터 가져오기 (전환)
  //    아카에서 받은 엑셀 여러 개를 한 번에 넣으면 종류를 알아서 구분:
  //      재원생(이름·부모폰·학생폰·반·상담일·학교·학년) · 납입건(이름·반·항목·납입기한·납입일·처리자·예정·납입·수수료·형태·비고)
  //      미납건(이름·반·항목·납입기한·미납액·비고·부모폰) · 퇴원생(입학일·퇴원일·이름·부모폰·학생폰·반·메모·학교·학년·상담일·담임)
  //      신규생(입학일·이름·부모폰·학생폰·반·상담일) — 입학상담 엑셀은 수납과 무관해서 건너뜀
  //    · 재원생: 아카 반별 마지막 수강료 = 매달 청구액, 납입기한 날짜 = 매월 납입일, 아카 마지막 수강료 다음 달부터 자동 발생
  //    · 같은 엑셀을 다시 넣어도 이미 들어간 줄은 건너뜀
  //    · (2026.12.27) 할인액 · 할인 사유 · 담임 · 반별 입학일도 가져옴 · 인터넷카드는 온라인결제로 구분
  //    · (2026.12.27) 최신 엑셀로 다시 가져오면 그 사이 낸 옛 미납을 정리하고, 끝나면 엑셀과 건수 · 금액을 대조함
  // ═════════════════════════════════════════════════════════
  function hash(str) { let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36); }
  function xlDate(v) {
    if (v == null || v === '') return '';
    if (v instanceof Date) return new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    if (typeof v === 'number') { if (v < 20000 || v > 80000) return ''; return new Date(Math.round((v - 25569) * 86400e3)).toISOString().slice(0, 10); }
    const m = String(v).trim().match(/^(\d{2,4})[-./년\s]+(\d{1,2})[-./월\s]+(\d{1,2})/);
    if (!m) return '';
    const y = m[1].length === 2 ? '20' + m[1] : m[1];
    return y + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[3]).padStart(2, '0');
  }
  const isDate = (v) => !!xlDate(v);
  const isNum = (v) => typeof v === 'number' || (/^-?[\d,]+$/.test(String(v || '').trim()) && String(v).trim() !== '');
  const isPhone = (v) => /^0\d{1,2}-?\d{3,4}-?\d{4}$/.test(String(v || '').trim());
  const normName = (n) => String(n || '').replace(/\s+/g, '');
  const baseName = (n) => normName(n).replace(/\((s|p|S|P)\)$/i, '');
  const splitCls = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
  const isBookCls = (c) => /교재/.test(c);
  const isTutorCls = (c) => /과외|첨삭/.test(c);
  // 아카 반 이름 → 관 · 홈페이지 반 이름 ("(S)중3 5-A" → 산본관 "중3 5-A")
  function clsBranch(c) { return /^\(S\)|^S교재/i.test(String(c || '').trim()) ? '산본관' : '평촌관'; }
  function clsName(c) { return String(c || '').trim().replace(/^\((S|P)\)\s*/i, '').replace(/^\(?([초중고]\d)\)?[\s-]*(\d+)-?([A-Z])$/, '$1 $2-$3'); }
  function mapItem(raw) {
    const t = String(raw || '').trim() || '수강료';
    if (t === '수강료') return { item: '수강료', label: '수강료' };
    if (/특강|모의|적성|논술|교통|기타/.test(t) && !/교재|문제집|워크북/.test(t)) return { item: '기타', label: t };
    return { item: '교재비', label: t };
  }
  function mapMethod(raw) {
    const t = String(raw || '').trim();
    if (!t) return { method: '기타', card: '' };
    if (/현금/.test(t)) return { method: '현금', card: '' };
    if (/카드/.test(t)) return { method: '카드', card: t };
    if (/계좌|이체|무통장|가상/.test(t)) return { method: '계좌이체', card: '' };
    if (/결제선생|모바일|링크/.test(t)) return { method: '결제선생', card: '' };
    return { method: '기타', card: t };
  }
  // 아카 입금형태 → 새 납입 형태 (2026.12.27)
  //   인터넷카드(KICC…) = 학부모가 결제 링크로 낸 것 → 온라인결제 · 키오카드 = 키오스크 카드 → 카드 · 나머지는 예전과 같음
  //   ※ mapMethod 는 이미 들어간 줄을 알아보는 열쇠(key)에 쓰여서 바꾸지 않음 — 저장할 때만 이 값을 씀
  function mapMethod2(raw) {
    const t = String(raw || '').trim(), o = mapMethod(t);
    if (/^인터넷(카드|결제)/.test(t)) { const m = t.match(/\((?:KICC)?(.+)\)$/); return { method: '온라인결제', card: m ? m[1] : '' }; }
    if (/^키오카드/.test(t)) { const m = t.match(/\((.+)\)$/); return { method: '카드', card: (m ? m[1] : '') + ' · 키오스크' }; }
    return o;
  }
  // 아카 미납 비고 → 할인 (":직접입력:20000-장기할인" → 20,000원 · 장기할인)
  function acaDiscount(note) {
    // 할인이 여러 개 적혀 있으면(예: 장기할인 50000 + ㅅㅈ 30000) 모두 더함
    const txt = String(note || '').trim(); if (!/^:?직접입력:[\d,]+-/.test(txt)) return null;
    const ds = [...txt.matchAll(/직접입력:([\d,]+)-(.*?)(?=:?직접입력:|금액변경:|날짜 변경:|납입취소:|$)/g)].map((m) => ({ v: num(m[1]), why: m[2].trim() })).filter((x) => x.v);
    if (!ds.length) return null;
    return { discount: ds.reduce((x, d) => x + d.v, 0), reason: [...new Set(ds.map((d) => d.why).filter(Boolean))].join(' + ') || '아카 직접입력' };
  }
  // 엑셀 한 개 → 시트별 줄 (아카에서 여러 자료를 한 파일의 시트로 받은 경우도 읽음)
  async function readSheets(file) {
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
    return wb.SheetNames.map((n) => ({ sheet: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: true }) }));
  }
  async function readRows(file) { return (await readSheets(file))[0].rows; }
  // 엑셀 종류 알아내기 (첫 줄부터 데이터 — 아카 기본 내보내기 형식)
  function detectKind(rows, fname) {
    const n = fname || '';
    if (/입학상담/.test(n)) return 'consult';
    if ((/납입/.test(n) && !/미납/.test(n)) || /누계/.test(n)) return 'paid';
    if (/미납/.test(n)) return 'unpaid';
    if (/퇴원/.test(n)) return 'left';
    if (/신규|신입/.test(n)) return 'new';
    if (/재원/.test(n)) return 'current';
    const r = rows.find((x) => x && x.filter((v) => v !== '').length >= 5) || [];
    if (isDate(r[0]) && isDate(r[1]) && typeof r[2] === 'string') return 'left';
    if (isDate(r[0]) && typeof r[1] === 'string' && isPhone(r[2])) return 'new';
    if (typeof r[0] === 'string' && isDate(r[3]) && isNum(r[6]) && isNum(r[7])) return 'paid';
    if (typeof r[0] === 'string' && isDate(r[3]) && isNum(r[4])) return 'unpaid';
    if (typeof r[0] === 'string' && isPhone(r[1])) return 'current';
    return '';
  }
  const KIND_LABEL = { current: '재원생', paid: '납입건', unpaid: '미납건', left: '퇴원생', new: '신규생', consult: '입학상담 (수납과 무관 · 건너뜀)' };
  const dataRow = (r) => r && typeof r[0] !== 'undefined' && String(r[0]).trim() !== '' && r.filter((v) => v !== '').length >= 3;

  window.initBillImport = async function () {
    const root = $('blImport'); if (!root) return;
    root.innerHTML = '<div class="bl-empty">불러오는 중...</div>';
    try { await loadAll(); renderImport(); } catch (e) { fail(e); }
  };
  function renderImport() {
    $('blImport').innerHTML =
      '<div class="card"><h3>아카 데이터 가져오기</h3>' +
      '<div class="bl-note" style="margin-bottom:12px;">아카에서 받은 엑셀(<b>재원생 · 납입건 · 미납건 · 퇴원생 · 신규생</b>)을 한꺼번에 골라 넣으세요. 종류는 알아서 구분해요.<br>' +
      '재원생은 아카 반별 <b>마지막 수강료</b>가 매달 청구액이 되고, 그 <b>납입기한 날짜</b>가 매월 납입일이 돼요. 자동 발생은 아카에서 마지막으로 만든 수강료 <b>다음 달</b>부터예요.<br>' +
      '같은 엑셀을 다시 넣어도 이미 들어간 줄은 건너뛰어요. 먼저 "학생 수납 › 홈페이지 학생 불러오기"를 해 두면 홈페이지 계정과 연결돼요.</div>' +
      '<div class="bl-bar"><label class="bl-f" style="flex:1;"><span>아카 엑셀 (여러 개 선택)</span><input type="file" class="bl-in full" id="blImF" accept=".xlsx,.xls" multiple></label>' +
      '<div class="bl-f"><span>&nbsp;</span><button class="btn btn-primary btn-sm" id="blImPrev">미리 보기</button></div></div></div>' +
      '<div id="blImOut"></div>';
    $('blImPrev').onclick = previewImport;
    if (S.imp && S.imp.plan) drawPlan();
  }

  async function previewImport() {
    const files = [...$('blImF').files];
    if (!files.length) { alert('엑셀을 골라 주세요'); return; }
    $('blImOut').innerHTML = '<div class="card"><div class="bl-empty">엑셀을 읽는 중...</div></div>';
    try {
      const got = { current: [], paid: [], unpaid: [], left: [], new: [] };
      const found = [];
      const acaTeacher = new Map(), acaStart = new Map();   // 반 → 담임 · 학생|반 → 입학일 (재원생 새 형식에만 있음)
      for (const f of files) {
        const sheets = await readSheets(f);
        for (const sh of sheets) {
          const rows = sh.rows.filter(dataRow);
          // 맨 아래 합계 줄 빼기 (첫 칸이 숫자)
          let body = rows.filter((r) => !(typeof r[0] === 'number' && r.slice(1).filter((v) => v !== '').length <= 4 && !isDate(r[0])));
          if (!body.length) continue;
          // 시트가 여러 개면 시트 이름으로, 하나면 파일 이름으로 종류 판단
          const k = detectKind(body, sheets.length > 1 ? sh.sheet : f.name) || detectKind(body, '');
          // 재원생 새 형식 (이름 · 연락처 · 반 · 담임 · 입학일 · 요일 · 학교 · 학년, 반마다 한 줄) → 기존 형식으로 바꿔서 합침
          if (k === 'current' && body[0] && isPhone(body[0][1]) && !isPhone(body[0][2])) {
            const m = new Map();
            body.forEach((r) => { const key = normName(r[0]); const cur = m.get(key) || [r[0], r[1], '', [], r[4], r[6], r[7]]; cur[3].push(r[2]); m.set(key, cur);
              const ck = String(r[2] || '').trim(); if (ck) { const tn = String(r[3] || '').trim(); if (tn) acaTeacher.set(ck, tn); acaStart.set(key + '|' + ck, xlDate(r[4])); } });
            body = [...m.values()].map((x) => [x[0], x[1], x[2], x[3].filter(Boolean).join(', '), x[4], x[5], x[6]]);
          }
          // 납입 엑셀은 두 가지 양식이 있음: 11칸(예정 금액 · 납입 금액 · 입금 형태 있음)만 받음
          //   7칸 양식은 납입 금액 칸이 없어 낸 돈이 전부 미납으로 들어가므로 여기서 멈춤 (2026.12.27)
          if (k === 'paid' && !body.some((r) => isNum(r[7]))) {
            $('blImOut').innerHTML = '';
            alert('「' + f.name + '」은 가져올 수 없는 양식이에요.\n\n예정 금액 · 납입 금액 · 입금 형태가 따로 없어서, 넣으면 낸 돈이 모두 미납으로 잡혀요.\n아카에서 납입 내역을 「기간 누계」 양식(11칸)으로 다시 받아 주세요.');
            return;
          }
          found.push({ name: f.name + (sheets.length > 1 ? ' › ' + sh.sheet : ''), kind: k, n: body.length });
          body.forEach((r) => { r.src = found.length; });   // 어느 파일 줄인지 (같은 줄이 두 파일에 겹쳐 들어오면 한 번만)
          if (got[k]) got[k].push(...body);
        }
      }
      // 재원생 명단이나 미납 엑셀이 두 개면 옛 자료가 새 자료를 덮으므로 멈춤 (납입 엑셀은 여러 개여도 됨)
      const two = [['current', '재원생'], ['unpaid', '미납']].filter(([k]) => found.filter((x) => x.kind === k).length > 1);
      if (two.length) {
        $('blImOut').innerHTML = '';
        alert(two.map((x) => x[1]).join(' · ') + ' 자료가 두 개 이상 들어 있어요.\n\n옛 자료가 새 자료를 덮을 수 있어서 멈췄어요. 가장 최근에 받은 것 하나만 골라 주세요.\n(옛 자료도 필요하면 옛것을 먼저 가져온 뒤, 새것을 따로 가져오세요.)');
        return;
      }
      // ── 학생 목록 ──
      const studs = new Map(); // 이름 → 학생
      const put = (name, patch) => { const k = normName(name); if (!k) return null; const cur = studs.get(k) || { name: String(name).trim(), classes: [], rows: [] }; Object.keys(patch).forEach((x) => { if (patch[x] !== '' && patch[x] != null && (cur[x] == null || cur[x] === '' || x === 'status' || x === 'classes')) cur[x] = patch[x]; }); studs.set(k, cur); return cur; };
      got.left.forEach((r) => put(r[2], { status: '퇴원', joinDate: xlDate(r[0]), leaveDate: xlDate(r[1]), parentPhone: String(r[3] || ''), phone: String(r[4] || ''), school: String(r[7] || ''), grade: r[8] || '', allClasses: splitCls(r[5]) }));
      got.current.forEach((r) => put(r[0], { status: '재원', parentPhone: String(r[1] || ''), phone: String(r[2] || ''), classes: splitCls(r[3]), school: String(r[5] || ''), grade: r[6] || '' }));
      got.new.forEach((r) => { const s = studs.get(normName(r[1])); if (s && !s.joinDate) s.joinDate = xlDate(r[0]); else if (!s) put(r[1], { joinDate: xlDate(r[0]), parentPhone: String(r[2] || ''), phone: String(r[3] || ''), allClasses: splitCls(r[4]) }); });
      // ── 청구 줄 ──
      const lines = [];
      got.paid.forEach((r) => {
        const it = mapItem(r[2]); const claim = num(r[6]), paid = num(r[7]);
        const mm = mapMethod(r[9]), m2 = mapMethod2(r[9]);
        const L = { kind: 'paid', src: r.src, name: String(r[0]).trim(), cls: String(r[1] || '').trim(), ...it, due: xlDate(r[3]), paidDate: xlDate(r[4]), claim: Math.max(0, claim), paid: 0, refund: 0, method: mm.method, card: mm.card, saveMethod: m2.method, saveCard: m2.card, note: String(r[10] || '').trim(), by: String(r[5] || '').trim() };
        if (paid < 0) L.refund = -paid; else { L.paid = Math.min(paid, claim || paid); if (!L.claim) L.claim = L.paid;
          // 먼저 낸 뒤 전반 등으로 예정 금액만 오른 줄: 아카는 차액을 미납으로 치지 않음 (받을 차액은 미납 엑셀에 따로 있음) → 낸 만큼만 청구로
          if (L.paid > 0 && L.claim > L.paid) { L.note = [L.note, '아카 예정 ' + won(L.claim) + '원'].filter(Boolean).join(' · '); L.claim = L.paid; } }
        if (!L.claim && !L.refund) return;
        lines.push(L);
      });
      got.unpaid.forEach((r) => {
        if (!r[1] || !isNum(r[4]) || !isDate(r[3])) return; // 비고가 여러 줄로 나뉜 줄은 건너뜀
        const it = mapItem(r[2]); const amt = num(r[4]); if (!amt) return;
        lines.push({ kind: 'unpaid', src: r.src, name: String(r[0]).trim(), cls: String(r[1] || '').trim(), ...it, due: xlDate(r[3]), paidDate: '', claim: amt, paid: 0, refund: 0, method: '', card: '', disc: acaDiscount(r[5]), note: String(r[5] || '').replace(/^:직접입력:/, '').trim(), phone: String(r[6] || '') });
      });
      const seen = {}, keyed = new Set();
      const uniq = [];
      lines.forEach((L) => { const k = [L.kind, normName(L.name), L.cls, L.label, L.claim, L.paid, L.refund, L.due, L.paidDate, L.card].join('|'); const sk = L.src + '@' + k; seen[sk] = (seen[sk] || 0) + 1; L.key = hash(k + '#' + seen[sk]); if (keyed.has(L.key)) return; keyed.add(L.key); uniq.push(L); const s = studs.get(normName(L.name)) || put(L.name, {}); s.rows.push(L); if (!s.parentPhone && L.phone) s.parentPhone = L.phone; });
      lines.splice(0, lines.length, ...uniq);
      // ── 학생별 계획 ──
      const t = today();
      const plan = [...studs.values()].map((s) => {
        const all = [...(s.classes || []), ...(s.allClasses || []), ...s.rows.map((L) => L.cls)].filter(Boolean);
        // 관: 지금 수강반 기준 → 없으면(퇴원생) 가장 최근 수강료의 반 → 그것도 없으면 예전 반 (예전에 다른 관 기록이 있어도 지금 관으로)
        const curCls = (s.classes || []).filter((c) => !isBookCls(c)), lastTu = s.rows.filter((L) => L.item === '수강료' && L.cls && L.due).sort((a, b) => sortKo(b.due, a.due))[0];
        const bs0 = curCls.length ? curCls : (lastTu ? [lastTu.cls] : all);
        const branch = bs0.length ? (bs0.some((c) => clsBranch(c) === '산본관') ? '산본관' : '평촌관') : '';
        // 재원생 · 퇴원생 명단에 없는데 앞으로 낼 수강료가 있으면 = 아직 시작 전인 신입생 (퇴원으로 넣으면 다음 달부터 수강료가 안 생김, 2026.12.27)
        const ahead = !s.status && got.current.length ? s.rows.filter((L) => L.kind === 'unpaid' && L.item === '수강료' && L.cls && L.due > t) : [];
        const soon = ahead.length > 0;
        if (soon) s.classes = [...new Set(ahead.map((L) => L.cls))];
        const status = s.status || (soon ? '재원' : '퇴원');
        // 재원생: 수강 중인 반별 마지막 수강료 · 납입일
        const enr = [];
        let payDay = null, autoFrom = '';
        if (status === '재원') {
          (s.classes || []).filter((c) => !isBookCls(c)).forEach((c) => {
            const tu = s.rows.filter((L) => L.item === '수강료' && L.cls === c && L.due && L.claim).sort((a, b) => sortKo(a.due, b.due));
            const last = tu[tu.length - 1];
            // 납입일: 가장 최근 청구의 날짜 (중간에 납입일을 바꾼 학생도 맞게). 말일 청구면 앞 달의 더 늦은 날짜(31일)를 봄
            let day = last ? Number(last.due.slice(8, 10)) : null;
            if (last && day === lastDay(ymOf(last.due))) day = Math.max(day, ...tu.slice(-4).map((L) => Number(L.due.slice(8, 10))).filter((d) => d >= day));
            if (!payDay && day) payDay = day;
            if (last && (!autoFrom || addMonths(ymOf(last.due), 1) > autoFrom)) autoFrom = addMonths(ymOf(last.due), 1);
            // 한 달 수강료를 여러 번 나눠 낸 경우(같은 납입기한 여러 줄)는 합쳐서 한 달 청구액으로
            const fee = last ? tu.filter((L) => L.due === last.due).reduce((x, L) => x + L.claim, 0) : 0;
            // 할인: 가장 늦은 미납 청구의 비고에서 (매달 청구액 = 수강료 − 할인 이 아카와 같게)
            const du = last ? tu.filter((L) => L.kind === 'unpaid' && L.due === last.due && L.disc).pop() : null;
            const disc = du ? du.disc.discount : 0;
            enr.push({ aca: c, branch: clsBranch(c), className: clsName(c), net: fee, discount: disc, discountReason: du ? du.disc.reason : '', teacher: acaTeacher.get(c) || '', start: acaStart.get(normName(s.name) + '|' + c) || '', prev: (() => { const p = tu.filter((L) => L.due < last?.due && L.claim).pop(); return p ? tu.filter((L) => L.due === p.due).reduce((x, L) => x + L.claim, 0) : 0; })(), fee: fee + disc, payDay: day || null, lastDue: last ? last.due : '', soon, auto: !isTutorCls(c) });
          });
        }
        const open = s.rows.reduce((a, L) => a + (L.claim - L.paid > 0 && L.kind === 'unpaid' ? L.claim : 0), 0);
        const paidSum = s.rows.reduce((a, L) => a + L.paid - L.refund, 0);
        const m = matchStudent({ name: s.name, branch, status });
        return { key: normName(s.name), name: s.name, branch, status, joinDate: s.joinDate || '', leaveDate: s.leaveDate || '', parentPhone: s.parentPhone || '', phone: s.phone || '', school: s.school || '', grade: s.grade || '',
          enr, payDay, autoFrom, rows: s.rows, open, paid: paidSum, openN: s.rows.filter((L) => L.kind === 'unpaid').length, paidN: s.rows.filter((L) => L.kind === 'paid').length,
          match: m ? m.id : '', action: m ? 'link' : 'new' };
      }).sort((a, b) => sortKo((a.status === '재원' ? '0' : '1') + (a.match ? '1' : '0') + a.name, (b.status === '재원' ? '0' : '1') + (b.match ? '1' : '0') + b.name));
      // 아카 학생 두 명이 같은 수납 학생에 연결되면 안 됨 (예: 김나경 · 김나경(s)) → 이름이 정확히 같은 쪽만 연결, 나머지는 새로 만들기
      const byMatch = new Map();
      plan.forEach((p) => { if (p.match) (byMatch.get(p.match) || byMatch.set(p.match, []).get(p.match)).push(p); });
      byMatch.forEach((list, id) => {
        if (list.length < 2) return;
        const st = studentById(id); const exact = list.find((p) => st && normName(p.name) === normName(st.name));
        list.forEach((p) => { if (p !== exact) { p.match = ''; p.action = 'new'; p.dupWarn = true; } });
      });
      // 아카 자료 기준일: 엑셀 안의 가장 늦은 날짜(오늘 이전) — 이 날짜까지의 수강료는 아카 자료로, 그 뒤부터 자동 발생
      // 기준일(전체): 엑셀 안의 오늘까지 날짜 중 가장 늦은 날. 학생마다 아카에 이미 만들어진 앞으로의 청구가 있으면 그 날짜까지는 아카 자료 (studentCut)
      const cutoff = lines.map((L) => [L.due, L.paidDate]).flat().filter((d) => d && d <= t).sort().pop() || t;
      const acaNames = new Set(plan.map((p) => p.match).filter(Boolean));
      const notInAca = S.students.filter((s) => s.status === '재원' && !acaNames.has(s.id));
      // 반 수강료 = 그 반 학생들 수강료(할인 전) 가운데 가장 많은 금액
      const feeCnt = {};
      plan.forEach((p) => p.enr.forEach((e) => { if (!e.fee || isTutorCls(e.aca)) return; const k = e.branch + '|' + e.className; (feeCnt[k] = feeCnt[k] || {})[e.fee] = (feeCnt[k][e.fee] || 0) + 1; }));
      const clsFee = {}; Object.keys(feeCnt).forEach((k) => { clsFee[k] = Number(Object.entries(feeCnt[k]).sort((a, b) => b[1] - a[1] || Number(b[0]) - Number(a[0]))[0][0]); });
      // 확인 필요: 마지막 달만 금액이 다른 학생 (첫 달 일할 계산 · 한 번만 깎아 준 달) — 그 금액이 매달 청구액이 되면 안 되므로 미리 보기에 표시
      plan.forEach((p) => p.enr.forEach((e) => { const cf = clsFee[e.branch + '|' + e.className] || 0; if (!e.auto || !e.net) return;
        if (e.soon) { e.warn = '재원생 명단에 없음 — ' + e.lastDue + '부터 다닐 신입생인지 확인'; return; }
        // 재원인데 아카 청구가 한 달 넘게 끊김 = 자동 발생을 꺼 둔 학생이거나 한 달 쉰 학생 → 추측으로 끄지 않고 확인만 표시
        if (e.lastDue && daysBetween(e.lastDue, cutoff) > 31) { e.warn = '마지막 청구 ' + e.lastDue + ' — 자동 발생을 끌 학생인지 확인'; return; }
        if (cf && e.fee === cf) return;   // 반 수강료 − 할인으로 딱 맞으면 정상 (지난달은 전반 차액이 섞였을 수 있음)
        e.warn = e.prev ? (e.net !== e.prev ? '지난달 ' + won(e.prev) + '원과 다름' : '') : (cf && e.fee < cf ? '반 수강료 ' + won(cf) + '원보다 적음 (첫 달 일할?)' : ''); }));
      // 이미 있는 반의 수강료도 바꿀지: 같은 금액 학생이 2명 이상이거나, 지난달과 금액이 같은 학생이 있을 때만 (일할 · 차액이 섞인 금액으로 바뀌지 않게)
      const feeSure = {}; Object.keys(clsFee).forEach((k) => { feeSure[k] = feeCnt[k][clsFee[k]] >= 2 || plan.some((p) => p.enr.some((e) => e.branch + '|' + e.className === k && e.fee === clsFee[k] && e.prev === e.net)); });
      // 미납 엑셀이 덮는 기간 — 이 기간 안의 옛 아카 미납이 새 엑셀에 없으면 이미 낸 것 (다시 가져올 때 미납이 두 번 잡히지 않게)
      const uDue = lines.filter((L) => L.kind === 'unpaid' && L.due).map((L) => L.due).sort();
      const span = uDue.length ? { from: uDue[0], to: uDue[uDue.length - 1] } : null;
      S.imp = { plan, found, cutoff, notInAca, clsFee, feeSure, span, counts: { current: got.current.length, paid: got.paid.length, unpaid: lines.filter((L) => L.kind === 'unpaid').length } };
      drawPlan();
    } catch (e) { fail(e); }
  }
  // 괄호만 뺀 이름 ("김나경(s)" → "김나경s", "신성민(P)" → "신성민p") — 홈페이지는 보통 이렇게 등록됨
  const flatName = (n) => normName(n).replace(/[()]/g, '').toLowerCase();
  function matchStudent(row) {
    const n = normName(row.name), b = baseName(row.name), f = flatName(row.name);
    const same = (s) => !row.branch || !s.branch || s.branch === row.branch;
    let c = S.students.filter((s) => normName(s.name) === n && same(s));
    if (c.length === 1) return c[0];
    // 같은 이름이 둘 이상(재입학 등)이면 아카와 재원 · 퇴원 상태가 같은 쪽
    if (c.length > 1 && row.status) { const x = c.filter((s) => s.status === row.status); if (x.length === 1) return x[0]; }
    c = S.students.filter((s) => normName(s.name) === n);
    if (c.length === 1) return c[0];
    if (f !== n) { c = S.students.filter((s) => flatName(s.name) === f && same(s)); if (c.length === 1) return c[0]; }
    if (b !== n) { c = S.students.filter((s) => normName(s.name) === b && same(s)); if (c.length === 1) return c[0]; }
    return null;
  }
  // 이 반의 기존 수강반 (수강 중인 것 먼저)
  const oldEnrollOf = (s, classId) => { const olds = ((s && s.enrollments) || []).filter((x) => x.classId === classId); return olds.find((x) => !x.end) || olds[olds.length - 1]; };
  /* JOIN 의 매달 청구액이 아카와 다른지. 같으면 null
     · hand: 지난번 아카에서 가져온 금액(acaNet)과 지금 금액이 다름 = 그 뒤에 손으로 고친 것 → 다시 가져와도 지킴
     · acaNet 이 없는 예전 자료는 저장된 아카 청구의 마지막 달 금액으로 견줌. 그것도 없으면 알 수 없음(hand: false) → 예전처럼 아카 금액 */
  function handOf(s, e) {
    const c = s && S.classes.find((x) => nk(x.name) === nk(e.className) && x.branch === e.branch), old = c && oldEnrollOf(s, c.id);
    if (!old || BLC.modeOf(old, c) === 'session') return null;
    const net = (Number(old.fee) || 0) - (Number(old.discount) || 0);
    if (net === e.net) return null;
    let base = old.acaNet;
    if (base == null) {
      const cs = [...S.charges.values()].filter((x) => x.bsId === s.id && x.source === 'aca' && x.item === '수강료' && x.status !== '취소' && x.dueDate && (x.classId ? x.classId === c.id : nk(x.className) === nk(c.name)));
      const last = cs.map((x) => x.dueDate).sort().pop();
      if (last) base = cs.filter((x) => x.dueDate === last).reduce((a, x) => a + (Number(x.amount) || 0), 0);
    }
    return { old, net, hand: base != null && net !== base };
  }
  const planHand = (p, e) => handOf(p.action === 'link' ? studentById(p.match) : null, e);
  const handText = (h, e) => !h ? '' : h.hand ? 'JOIN 에서 고친 ' + won(h.net) + '원을 그대로 둠 (아카는 ' + won(e.net) + '원)' : h.net > 0 ? '지금 JOIN 금액 ' + won(h.net) + '원이 아카 금액 ' + won(e.net) + '원으로 바뀜' : '';
  function drawPlan() {
    const st = S.imp, plan = st.plan;
    const cur = plan.filter((p) => p.status === '재원');
    // 매월 발생일(기본 20일)이 지났는데 미납 엑셀에 다음 달 기한이 없으면 알림 — 다음 달 금액이 학생별 매달 청구액의 기준이 됨
    const nextM = addMonths(ymOf(today()), 1);
    const noNext = Number(today().slice(8, 10)) >= (Number(S.settings.genDay) || 20) && st.counts.unpaid > 0 && !(st.span && ymOf(st.span.to) >= nextM);
    const un = cur.filter((p) => !p.match).length;
    const tot = plan.reduce((a, p) => { a.o += p.open; a.p += p.paid; return a; }, { o: 0, p: 0 });
    const stOpts = (p) => '<select class="bl-in" data-imp="' + esc(p.key) + '" style="min-width:150px;max-width:190px;">' +
      '<option value="new"' + (p.action === 'new' ? ' selected' : '') + '>새로 만들기</option>' +
      '<option value="skip"' + (p.action === 'skip' ? ' selected' : '') + '>건너뛰기</option>' +
      S.students.slice().sort((a, b) => sortKo(a.name, b.name)).map((s) => '<option value="id:' + s.id + '"' + (p.action === 'link' && p.match === s.id ? ' selected' : '') + '>' + esc(s.name) + ' · ' + branchShort(s.branch) + '</option>').join('') + '</select>';
    const row = (p) => '<tr' + (p.match ? '' : ' class="sel"') + '><td><b>' + esc(p.name) + '</b></td><td>' + branchShort(p.branch) + '</td><td>' + stOpts(p) + '</td>' +
      '<td class="wrap">' + (p.enr.length ? p.enr.map((e) => esc(e.className) + ' <b>' + won(e.net) + '</b>' + (e.discount ? ' <small class="bl-note">(' + won(e.fee) + ' − ' + won(e.discount) + ' ' + esc(e.discountReason) + ')</small>' : '') + (e.auto ? '' : ' <small class="bl-tag gray">자동 끔</small>') + (e.warn ? '<br><small style="color:var(--bl-red)">확인: ' + esc(e.warn) + '</small>' : '') + ((x) => x ? '<br><small style="color:var(--bl-red)">' + esc(x) + '</small>' : '')(handText(planHand(p, e), e))).join('<br>') : '<span style="color:var(--muted)">-</span>') + '</td>' +
      '<td class="c">' + (p.payDay || '') + '</td><td>' + esc(p.autoFrom || '') + '</td>' +
      '<td class="r">' + (p.openN || '') + '</td><td class="r' + (p.open ? ' bl-cell-m' : '') + '">' + (p.open ? won(p.open) : '') + '</td><td class="r">' + (p.paidN || '') + '</td><td class="r">' + (p.paid ? won(p.paid) : '') + '</td></tr>';
    const head = '<thead><tr><th>이름</th><th>관</th><th>홈페이지 학생 연결</th><th>수강반 · 매달 청구액</th><th class="c">납입일</th><th>자동 발생 시작</th><th class="r">미납</th><th class="r">미납액</th><th class="r">납입</th><th class="r">납입 합계</th></tr></thead>';
    const left = plan.filter((p) => p.status !== '재원');
    $('blImOut').innerHTML =
      '<div class="card"><h3>읽은 엑셀</h3><div class="bl-chips">' + st.found.map((f) => '<span class="bl-tag' + (f.kind && f.kind !== 'consult' ? '' : ' gray') + '">' + esc(f.name) + ' → ' + (KIND_LABEL[f.kind] || '알 수 없음') + ' ' + f.n + '줄</span>').join('') + '</div></div>' +
      '<div class="card"><div class="bl-head"><h3>재원생 ' + cur.length + '명 <small style="font-size:12px;color:var(--muted);font-weight:500;">· 아카 자료 기준일 ' + esc(st.cutoff) + ' (이 날 뒤 납입기한부터 자동 발생)</small></h3><div class="sum"><span>미납 <b style="color:var(--bl-red)">' + won(tot.o) + '원</b></span><span>1월~ 납입 <b>' + won(tot.p) + '원</b></span></div></div>' +
      (un ? '<div class="bl-box gold" style="margin-bottom:10px;font-size:13px;">홈페이지 학생과 이름이 안 맞는 재원생이 <b>' + un + '명</b> 있어요 (노란 줄). 연결할 학생을 고르거나 새로 만들기로 두세요.</div>' : '') +
      (noNext ? '<div class="bl-box gold" style="margin-bottom:10px;font-size:13px;"><b>미납 엑셀에 ' + esc(nextM) + ' 기한이 없어요.</b> 아카 미납을 다음 달 말일 기한까지 다시 받아서 넣어 주세요. 지금 넣으면 이번 달 차액이 섞인 금액이 매달 청구액이 될 수 있어요.</div>' : '') +
      warnBox(cur) +
      '<div class="bl-tw tall"><table class="bl-t">' + head + '<tbody>' + cur.map(row).join('') + '</tbody></table></div></div>' +
      (st.notInAca.length ? '<div class="card"><div class="bl-head"><h3>아카 재원생 명단에 없는 수납 학생 ' + st.notInAca.length + '명</h3><span class="bl-note">홈페이지에서 불러왔지만 아카에는 재원생이 아니에요. 가져온 뒤 학생 수납에서 퇴원 처리하거나 그대로 두세요.</span></div><div class="bl-chips">' +
        st.notInAca.map((s) => '<span class="bl-tag gray">' + esc(s.name) + ' · ' + branchShort(s.branch) + '</span>').join('') + '</div></div>' : '') +
      '<div class="card"><div class="bl-head"><h3>퇴원생 · 기타 ' + left.length + '명</h3><span class="bl-note">미납·납입 기록만 들어가고 수강료 자동 발생은 없어요</span></div>' +
      '<div class="bl-tw mid"><table class="bl-t">' + head + '<tbody>' + left.map(row).join('') + '</tbody></table></div>' +
      '<div style="display:flex;gap:8px;align-items:center;margin-top:14px;"><button class="btn btn-primary" id="blImRun">가져오기 실행</button><span class="bl-note" id="blImMsg"></span></div></div>';
    $('blImOut').querySelectorAll('[data-imp]').forEach((el) => { el.onchange = () => { const p = plan.find((x) => x.key === el.dataset.imp); const v = el.value;
      const before = p.enr.map((e) => handText(planHand(p, e), e)).join('|');
      if (v.startsWith('id:')) { p.action = 'link'; p.match = v.slice(3); } else { p.action = v; p.match = ''; }
      if (p.enr.map((e) => handText(planHand(p, e), e)).join('|') !== before) drawPlan(); }; });   // 연결한 학생이 바뀌면 금액 안내도 다시
    $('blImOut').querySelectorAll('[data-wn]').forEach((el) => { el.oninput = () => { const [k, n] = el.dataset.wn.split('|'); const p = plan.find((x) => x.key === k); if (!p || !p.enr[n]) return;
      if (el.type === 'date') p.enr[n].setEnd = el.value; else p.enr[n].setNet = el.value.trim() === '' ? null : num(el.value); }; });
    $('blImRun').onclick = runImport;
  }
  // 확인할 학생: 매달 청구액 · 마지막 수업일을 여기서 바로 고쳐서 가져옴 (평촌관 · 산본관 따로)
  function warnBox(cur) {
    const w = cur.filter((p) => p.enr.some((e) => e.warn || (planHand(p, e) || {}).hand)); if (!w.length) return '';
    return '<div class="bl-box gold" style="margin-bottom:10px;font-size:13px;">매달 청구액을 확인할 학생 <b>' + w.length + '명</b> — 다르면 여기서 고쳐 주세요. 수강료를 안 받는 학생은 0, 그만두는 학생은 마지막 수업일을 적으면 그 뒤로는 수강료가 생기지 않아요. JOIN 에서 고쳐 둔 금액은 그대로 지켜요 — 아카 금액으로 바꾸려면 칸에 아카 금액을 적어 주세요.' +
      ['평촌관', '산본관'].map((b) => { const x = w.filter((p) => p.branch === b); if (!x.length) return '';
        return '<div style="margin-top:10px;"><b>' + b + ' ' + x.length + '명</b></div><div class="bl-tw"><table class="bl-t"><thead><tr><th>학생</th><th>반</th><th>아카 마지막 금액</th><th>매달 청구액</th><th>마지막 수업일</th><th>이유</th></tr></thead><tbody>' +
          x.map((p) => p.enr.map((e, n) => { const h = planHand(p, e); return '<tr><td>' + esc(p.name) + '</td><td>' + esc(e.className) + '</td><td class="num">' + won(e.net) + '</td><td><input class="bl-in num" style="width:110px;" inputmode="numeric" data-wn="' + esc(p.key) + '|' + n + '" value="' + won(e.setNet != null ? e.setNet : h && h.hand ? h.net : e.net) + '"></td><td><input type="date" class="bl-in" data-wn="' + esc(p.key) + '|' + n + '" value="' + esc(e.setEnd || '') + '"></td><td class="wrap">' + esc([e.warn, h && h.hand ? handText(h, e) : ''].filter(Boolean).join(' · ')) + '</td></tr>'; }).join('')).join('') + '</tbody></table></div>'; }).join('') + '</div>';
  }
  async function ensureClass(branch, name, fee, teacher, sure) {
    let c = S.classes.find((x) => nk(x.name) === nk(name) && x.branch === branch);
    if (c) { if (fee && c.fee !== fee && (!c.fee || sure)) { await updateDoc(doc(db, C.classes, c.id), { fee }); c.fee = fee; } if (!c.teacherName && teacher) { await updateDoc(doc(db, C.classes, c.id), { teacherName: teacher }); c.teacherName = teacher; } return c; }
    const data = { name, branch, category: guessCategory(branch, name), teacherName: teacher || '', fee: fee || 0, active: true };
    const ref = await addDoc(collection(db, C.classes), data); c = { id: ref.id, ...data }; S.classes.push(c); return c;
  }
  // 학생별 자동 발생 기준일 = max(전체 기준일, 이 학생 아카 수강료 중 가장 늦은 납입기한)
  function studentCut(p) {
    const last = (p.rows || []).filter((L) => L.item === '수강료' && L.due).map((L) => L.due).sort().pop() || '';
    return last > S.imp.cutoff ? last : S.imp.cutoff;
  }
  async function runImport() {
    const plan = S.imp.plan;
    const todo = plan.filter((p) => p.action !== 'skip');
    if (!confirm('학생 ' + todo.length + '명의 아카 기록을 가져올까요?\n· 재원생은 수강반·매달 청구액·납입일이 아카 기준으로 바뀌어요 (JOIN 에서 고친 매달 청구액은 그대로 지켜요)\n· 이미 들어간 줄은 건너뛰어요')) return;
    const btn = $('blImRun'); btn.disabled = true;
    const msg = (x) => { $('blImMsg').textContent = x; };
    try {
      const F = await fsx();
      const exist = new Map();
      (await getDocs(query(collection(db, C.charges), where('source', '==', 'aca')))).forEach((d) => exist.set(d.id, d.data().bsId));
      (await getDocs(query(collection(db, C.payments), where('source', '==', 'aca')))).forEach((d) => { if (d.data().kind === '환불') exist.set(d.id, d.data().bsId); });
      let batch = F.writeBatch(db), ops = 0, nC = 0, nP = 0, nNew = 0, nSkip = 0, nUpd = 0, nHand = 0;
      const flush = async () => { if (ops) { await batch.commit(); batch = F.writeBatch(db); ops = 0; } };
      const add = async (fn) => { fn(batch); ops++; if (ops >= 400) await flush(); };
      let i = 0;
      for (const p of todo) {
        i++; if (i % 10 === 0) msg(i + ' / ' + todo.length + '명 처리 중...');
        let s = p.action === 'link' ? studentById(p.match) : null;
        if (!s) { const prev = p.rows.map((L) => exist.get('aca_' + L.key)).find(Boolean); if (prev) s = studentById(prev); }
        // 수강반 (재원생만, 아카 기준)
        const enrollments = [];
        for (const e of p.enr) {
          const c = await ensureClass(e.branch, e.className, S.imp.clsFee[e.branch + '|' + e.className] || e.fee, e.teacher, S.imp.feeSure[e.branch + '|' + e.className]);
          const old = oldEnrollOf(s, c.id);
          // JOIN 에서 손으로 고친 매달 청구액은 지킴 (미리 보기에서 다른 금액을 적었으면 그 금액)
          const h = handOf(s, e), keepHand = !!(h && h.hand && (e.setNet == null || e.setNet === h.net)); if (keepHand) nHand++;
          // 미리 보기에서 고친 매달 청구액 · 마지막 수업일. 0원이면 자동 발생을 끔
          const fixed = e.setNet != null && e.setNet !== e.net, fee = fixed ? (e.setNet > 0 ? e.setNet + (e.discount || 0) : 0) : e.fee;
          // JOIN 에서 적어 둔 종료일은 다시 가져와도 그대로 (그 뒤 기한의 아카 청구가 새로 있으면 다시 다니는 것)
          const keepEnd = old && old.end && old.endReason !== '아카 기준 정리' && !(e.lastDue > old.end) ? old.end : '';
          enrollments.push({ id: old ? old.id : uid(), classId: c.id, className: c.name, payDay: e.payDay || null, acaNet: e.net || 0,
            ...(keepHand ? { fee: Number(old.fee) || 0, discount: Number(old.discount) || 0, discountPct: old.discountPct || null, discountReason: old.discountReason || '' }
              : { fee, discount: fixed && !e.setNet ? 0 : (e.discount || 0), discountReason: e.discountReason || '' }),
            start: old && old.start ? old.start : (e.start || ''), end: e.setEnd || keepEnd, auto: (old && old.auto === false) || (!keepHand && fixed && !e.setNet) ? false : e.auto });   // JOIN 에서 자동을 꺼 둔 수강반은 다시 가져와도 꺼진 그대로
        }
        if (!s) {
          if (p.rows.length && p.rows.every((L) => exist.has('aca_' + L.key)) && p.status !== '재원') { nSkip += p.rows.length; continue; }
          const ref = doc(collection(db, C.students));
          const data = { name: p.name, studentId: '', branch: p.branch, grade: String(p.grade || ''), school: p.school, phone: p.phone, parentPhone: p.parentPhone, status: p.status,
            payDay: p.payDay || null, autoFrom: p.autoFrom || '', autoAfter: p.status === '재원' ? studentCut(p) : '', acaNo: '', memo: '아카에서 가져옴', joinDate: p.joinDate, leaveDate: p.leaveDate, enrollments,
            createdAt: F.serverTimestamp(), createdBy: who() + ' (아카 가져오기)' };
          await setDoc(ref, data); s = { id: ref.id, ...data }; S.students.push(s); nNew++;
        } else {
          const patch = { status: p.status };
          // 끝난 수강 이력은 남기고, 아카에 이제 없는 수강반은 기준일로 종료 (예전에는 이력이 지워졌음)
          const keepOld = (s.enrollments || []).filter((e) => !enrollments.some((x) => x.id === e.id)).map((e) => e.end ? e : { ...e, end: S.imp.cutoff, endReason: '아카 기준 정리' });
          if (p.status === '재원') { patch.enrollments = enrollments.concat(keepOld); if (p.payDay) patch.payDay = p.payDay; if (p.autoFrom) patch.autoFrom = p.autoFrom; patch.autoAfter = studentCut(p); }
          else { patch.enrollments = (s.enrollments || []).map((e) => e.end ? e : { ...e, end: p.leaveDate || today() }); }
          ['joinDate', 'leaveDate', 'parentPhone', 'phone', 'school'].forEach((k) => { if (p[k] && !s[k]) patch[k] = p[k]; });
          if (p.grade && !s.grade) patch.grade = String(p.grade);
          if (!s.branch && p.branch) patch.branch = p.branch;
          await add((b) => b.update(doc(db, C.students, s.id), patch)); Object.assign(s, patch); nUpd++;
        }
        for (const L of p.rows) {
          const cid = 'aca_' + L.key;
          if (exist.has(cid)) { nSkip++; continue; }
          const branch = s.branch || p.branch || '';
          if (L.refund) {
            await add((b) => b.set(doc(db, C.payments, cid), { bsId: s.id, studentName: s.name, branch, kind: '환불', date: L.paidDate || L.due, amount: -L.refund,
              method: L.saveMethod || L.method, cardCompany: L.saveMethod ? L.saveCard : L.card, allocations: [], memo: '아카 이전 · ' + L.label + ' 환불' + (L.note ? ' · ' + L.note : ''), cash: { need: false, issued: false }, source: 'aca', by: L.by || '아카', createdAt: F.serverTimestamp(), canceled: false }));
            nP++; continue;
          }
          const cn = L.cls && !isBookCls(L.cls) ? clsName(L.cls) : '';
          const k = cn ? S.classes.find((x) => nk(x.name) === nk(cn) && x.branch === clsBranch(L.cls)) : null;
          const title = L.item === '수강료' ? '(수강료) ' + cn : L.item === '교재비' ? L.label : '(' + L.label + ')' + (cn ? ' ' + cn : '');
          const cdata = { bsId: s.id, studentName: s.name, branch, classId: k ? k.id : '', className: cn, item: L.item, title: title.trim(), month: ymOf(L.due), dueDate: L.due,
            amount: L.claim, paid: L.paid, status: statusOf(L.claim, L.paid), lastPaidAt: L.paid > 0 ? (L.paidDate || '') : '', auto: false, source: 'aca', note: L.note ? '아카: ' + L.note : '아카 이전',
            createdAt: F.serverTimestamp(), createdBy: who() + ' (아카 가져오기)' };
          await add((b) => b.set(doc(db, C.charges, cid), cdata)); nC++;
          S.charges.set(cid, { id: cid, ...cdata });
          if (L.paid > 0) {
            await add((b) => b.set(doc(db, C.payments, cid), { bsId: s.id, studentName: s.name, branch, kind: '납입', date: L.paidDate || L.due, amount: L.paid,
              method: L.saveMethod || L.method, cardCompany: L.saveMethod ? L.saveCard : L.card, allocations: [{ chargeId: cid, amount: L.paid, title: cdata.title, month: cdata.month, dueDate: cdata.dueDate }], memo: L.note || '아카 이전',
              cash: { need: false, issued: false }, source: 'aca', by: L.by || '아카', createdAt: F.serverTimestamp(), canceled: false }));
            nP++;
          }
        }
      }
      await flush();
      // 옛 아카 미납 정리: 예전에 가져온 미납인데 이번 미납 엑셀에 없음 = 그 사이 아카에서 냈거나 지운 것 → 취소로 바꿈
      //   (JOIN 에서 한 푼이라도 받은 청구 · 이번에 건너뛴 학생 · 미납 엑셀 기간 밖은 건드리지 않음)
      let nOld = 0, nDup = 0;
      // 자동으로 미리 만든 수강료와 아카에서 온 같은 달 수강료가 겹치면 자동 쪽을 취소 (아카 자료가 기준 · 한 푼이라도 받은 것은 그대로)
      const acaMonth = new Set();
      todo.forEach((p) => p.rows.forEach((L) => { const c = S.charges.get('aca_' + L.key); if (L.item !== '수강료' || !L.due) return; const bs = c ? c.bsId : (p.action === 'link' ? p.match : exist.get('aca_' + L.key)); if (bs) acaMonth.add(bs + '|' + nk(clsName(L.cls)) + '|' + ymOf(L.due)); }));
      const doneIds = new Set(todo.map((p) => p.action === 'link' ? p.match : '').filter(Boolean));
      const gone = (c) => { if (!doneIds.has(c.bsId)) return false; const st = studentById(c.bsId); const e = st && (st.enrollments || []).find((x) => x.id === c.enrollId); return !e || !!(e.end && e.end < c.dueDate); };
      for (const c of [...S.charges.values()]) {
        if (!c.auto || c.status !== '미납' || (Number(c.paid) || 0) > 0 || !(acaMonth.has(c.bsId + '|' + nk(c.className) + '|' + c.month) || gone(c))) continue;
        await add((b) => b.update(doc(db, C.charges, c.id), { status: '취소', cancelReason: gone(c) ? '아카에서 끝난 수강반' : '아카 수강료와 겹침', history: (c.history || []).concat([{ at: today(), by: who(), text: '아카 다시 가져오기: ' + (gone(c) ? '아카에서 끝난 수강반이라' : '같은 달 아카 수강료가 있어') + ' 자동 청구 취소' }]) }));
        nDup++;
      }
      await flush();
      if (S.imp.span) {
        const now = new Set(todo.flatMap((p) => p.rows).map((L) => 'aca_' + L.key));
        const skipIds = new Set(plan.filter((p) => p.action === 'skip').map((p) => p.match).filter(Boolean));
        for (const d of (await getDocs(query(collection(db, C.charges), where('source', '==', 'aca')))).docs) {
          const c = d.data();
          if (now.has(d.id) || c.status !== '미납' || (Number(c.paid) || 0) > 0 || skipIds.has(c.bsId)) continue;
          if (!c.dueDate || c.dueDate < S.imp.span.from || c.dueDate > S.imp.span.to) continue;
          await add((b) => b.update(d.ref, { status: '취소', cancelReason: '최신 아카 미납에 없음', history: (c.history || []).concat([{ at: today(), by: who(), text: '아카 다시 가져오기: 최신 미납에 없어 취소 (아카에서 납입 또는 삭제)' }]) }));
          nOld++;
        }
        await flush();
      }
      // 옛 아카 납입 정리: 예전에 가져온 납입인데 새 납입 엑셀(같은 기간 · 같은 관)에 없음 = 아카에서 반 · 교재 이름이나 금액이 바뀐 줄 → 새 줄이 이미 들어왔으니 옛 줄은 취소
      //   (JOIN 에서 직접 받은 납입은 건드리지 않음. 바뀐 줄이 전체의 5%를 넘으면 엑셀이 덜 받아진 것일 수 있어 정리하지 않고 알림만)
      let nOldPay = 0, oldPayAmt = 0, payHold = 0;
      const pl = todo.flatMap((p) => p.rows.filter((L) => L.kind === 'paid').map((L) => ({ key: 'aca_' + L.key, d: L.paidDate || L.due, b: p.branch }))).filter((x) => x.d);
      if (pl.length) {
        const pd = pl.map((x) => x.d).sort(), from = pd[0], to = pd[pd.length - 1], bs = new Set(pl.map((x) => x.b)), now = new Set(pl.map((x) => x.key));
        const skipIds = new Set(plan.filter((p) => p.action === 'skip').map((p) => p.match).filter(Boolean));
        const inR = (await getDocs(query(collection(db, C.payments), where('source', '==', 'aca')))).docs.filter((d) => { const p = d.data(); return !p.canceled && p.date >= from && p.date <= to && bs.has(p.branch) && !skipIds.has(p.bsId); });
        const stale = inR.filter((d) => !now.has(d.id));
        if (stale.length > Math.max(5, inR.length * 0.05)) payHold = stale.length;
        else for (const d of stale) {
          const p = d.data(), c = S.charges.get(d.id);
          await add((b) => b.update(d.ref, { canceled: true, canceledAt: today(), canceledBy: '아카 다시 가져오기 (아카에서 바뀐 줄)' })); nOldPay++; oldPayAmt += Number(p.amount) || 0;
          if (c && c.source === 'aca' && (Number(c.paid) || 0) <= (Number(p.amount) || 0)) await add((b) => b.update(doc(db, C.charges, d.id), { paid: 0, status: '취소', cancelReason: '아카에서 바뀐 줄', history: (c.history || []).concat([{ at: today(), by: who(), text: '아카 다시 가져오기: 아카에서 이름이나 금액이 바뀌어 새 줄로 바꿈' }]) }));
        }
        await flush();
      }
      // 대조: 엑셀과 저장된 기록의 건수 · 금액이 같은지
      msg('엑셀과 맞춰 보는 중...');
      const want = { pn: 0, pa: 0, un: 0, ua: 0 }, got = { pn: 0, pa: 0, un: 0, ua: 0 }, keys = new Set();
      todo.forEach((p) => p.rows.forEach((L) => { keys.add('aca_' + L.key); if (L.refund) { want.pn++; want.pa -= L.refund; } else if (L.paid > 0) { want.pn++; want.pa += L.paid; } if (L.kind === 'unpaid') { want.un++; want.ua += L.claim; } }));
      (await getDocs(query(collection(db, C.payments), where('source', '==', 'aca')))).forEach((d) => { if (keys.has(d.id) && !d.data().canceled) { got.pn++; got.pa += Number(d.data().amount) || 0; } });
      (await getDocs(query(collection(db, C.charges), where('source', '==', 'aca')))).forEach((d) => { const c = d.data(); if (keys.has(d.id) && c.status !== '취소' && remain(c) > 0) { got.un++; got.ua += remain(c); } });
      const line = (t, a, b, x, y) => t + ' 엑셀 ' + a + '건 ' + won(b) + '원 / JOIN ' + x + '건 ' + won(y) + '원' + (a === x && b === y ? ' (일치)' : ' (다름)');
      const check = line('납입', want.pn, want.pa, got.pn, got.pa) + '\n' + line('미납', want.un, want.ua, got.un, got.ua);
      S.lastImport = { want, got, nNew, nUpd, nC, nP, nSkip, nOld, nDup };
      msg('');
      alert('가져오기 끝!\n· 새로 만든 수납 학생 ' + nNew + '명 · 정보 맞춘 학생 ' + nUpd + '명\n· 청구 ' + nC + '건 · 납입/환불 기록 ' + nP + '건\n· 이미 있어서 건너뛴 줄 ' + nSkip + '건\n· 그 사이 정리된 옛 미납 ' + nOld + '건 · 겹친 자동 청구 ' + nDup + '건\n· 아카에서 바뀐 옛 납입 정리 ' + nOldPay + '건 ' + won(oldPayAmt) + '원' + (nHand ? '\n· JOIN 에서 고친 매달 청구액을 그대로 둔 수강반 ' + nHand + '개' : '') + (payHold ? '\n※ 새 납입 엑셀에 없는 옛 납입이 ' + payHold + '건이라 정리하지 않았어요. 납입 엑셀 기간을 확인해 주세요.' : '') + '\n\n[대조]\n' + check + '\n\n이제 자동 발생 규칙에 따라 다음 수강료가 생겨요.');
      S.imp = null; await loadAll(true); renderImport();
    } catch (e) { fail(e); btn.disabled = false; }
  }

  // ═════════════════════════════════════════════════════════
  // 휴일 지정 · 선생님 정산(전반 배분) · 형제 이월 (2026.12.14)
  // ═════════════════════════════════════════════════════════
  const holSort = (list) => list.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.branch || '').localeCompare(String(b.branch || '')));
  async function saveHolidays(list) {
    const holidays = holSort(list);
    await setDoc(doc(db, C.settings, 'main'), { holidays }, { merge: true });
    S.settings.holidays = holidays;
    return autoGenerate(await fsx());
  }
  // 휴일 지정: 수업 요일이어도 이 날은 수업 횟수에서 뺌 (횟수제 수강료 · 선생님별 횟수 · 잔여 금액 계산에 모두 적용)
  BL.holidays = (after) => {
    const m = modal({ title: '휴일 지정', wide: true, body:
      '<div class="bl-note" style="margin-bottom:10px;">여기에 넣은 날은 수업 요일이어도 수업 횟수에서 뺍니다. 횟수제 반의 아직 안 낸 수강료는 휴일을 바꾸면 회차와 금액이 바로 다시 계산됩니다 (이미 낸 수강료는 바뀌지 않습니다).</div>' +
      '<div class="bl-bar" style="align-items:flex-end;"><label class="bl-f"><span>날짜</span><input type="date" class="bl-in" data-k="f"></label>' +
      '<label class="bl-f"><span>~ 까지 (여러 날이면)</span><input type="date" class="bl-in" data-k="t"></label>' +
      '<label class="bl-f"><span>이름</span><input class="bl-in" data-k="n" placeholder="예: 설 연휴 · 여름방학"></label>' +
      '<label class="bl-f"><span>관</span><select class="bl-in" data-k="b">' + opts([{ v: '', l: '평촌관 · 산본관 모두' }, '평촌관', '산본관']) + '</select></label>' +
      '<button type="button" class="btn btn-primary btn-sm" data-k="add" style="margin-bottom:8px;">추가</button></div>' +
      '<div class="bl-tw" style="max-height:46vh;" data-k="list"></div>',
      buttons: [{ label: '닫기', onClick: () => { after && after(); } }],
      onOpen: (r) => {
        const draw = () => {
          const list = holSort(S.settings.holidays || []); const t = today();
          r.querySelector('[data-k=list]').innerHTML = list.length
            ? '<table class="bl-t"><thead><tr><th>날짜</th><th>요일</th><th>이름</th><th>관</th><th></th></tr></thead><tbody>' +
              list.map((h, i) => '<tr class="' + (h.date < t ? 'off' : '') + '"><td>' + esc(h.date) + '</td><td>' + BLC.DOW[new Date(h.date + 'T00:00:00Z').getUTCDay()] + '</td><td>' + esc(h.name || '') + '</td><td>' + (h.branch ? esc(h.branch) : '모두') + '</td><td><button type="button" class="bl-mini" data-del="' + i + '">삭제</button></td></tr>').join('') + '</tbody></table>'
            : '<div class="bl-empty">지정된 휴일이 없습니다</div>';
          r.querySelectorAll('[data-del]').forEach((b) => { b.onclick = async () => { const l = holSort(S.settings.holidays || []); l.splice(Number(b.dataset.del), 1); try { const a = await saveHolidays(l); if (a.fixed) toast('수강료 ' + a.fixed + '건 회차를 다시 계산했습니다'); draw(); } catch (e) { fail(e); } }; });
        };
        r.querySelector('[data-k=add]').onclick = async () => {
          const f = val(r, '[data-k=f]'); const to = val(r, '[data-k=t]') || f;
          if (!f) { alert('날짜를 넣어 주세요'); return; }
          if (to < f || daysBetween(f, to) > 92) { alert('기간을 확인해 주세요 (한 번에 석 달까지)'); return; }
          const name = val(r, '[data-k=n]'), branch = val(r, '[data-k=b]');
          const l = (S.settings.holidays || []).slice();
          for (let d = f; d <= to; d = addDays(d, 1)) if (!l.some((h) => h.date === d && (h.branch || '') === branch)) l.push({ date: d, name, branch });
          try { const a = await saveHolidays(l); toast('휴일을 저장했습니다' + (a.fixed ? ' · 수강료 ' + a.fixed + '건 회차 다시 계산' : '')); r.querySelector('[data-k=f]').value = ''; r.querySelector('[data-k=t]').value = ''; draw(); } catch (e) { fail(e); }
        };
        draw();
      } });
    return m;
  };

  // 한 달 수강료 청구 (그 달 것 전부 — 최근 자료 밖이면 따로 읽음)
  async function chargesOfMonth(m) {
    const sn = await getDocs(query(collection(db, C.charges), where('month', '==', m)));
    return sn.docs.map((d) => ({ id: d.id, ...d.data() }));
  }
  const payOf = (name) => (S.settings.teacherPay || {})[name] || { type: '월급', pct: 0 };
  /* 선생님 정산: 그 달 수강료(실제로 낸 금액)를 선생님별 수업 횟수대로 나눔
     · 전반한 학생은 전반 전 선생님 · 뒤 선생님에게 수업한 횟수만큼 나뉨
     · 비율제 선생님은 배분액 × 비율 = 지급액, 월급제 선생님은 참고용으로 배분액만 */
  BL.settle = async (month) => {
    let m = month || ymOf(today()), open = '', rows = [];
    const build = async () => {
      const list = (await chargesOfMonth(m)).filter((c) => c.item === '수강료' && c.status !== '취소' && (c.paid || 0) > 0);
      rows = [];
      list.forEach((c) => {
        const s = studentById(c.bsId) || { enrollments: [] };
        const sp = BLC.splitCharge(c, s, classById, S.settings);
        sp.segs.forEach((g) => rows.push({ c, sp, g, key: (g.branch || c.branch || '') + '|' + (g.teacherName || '담임 없음') }));
      });
    };
    const html = () => {
      const agg = {};
      rows.forEach((x) => { const a = agg[x.key] || (agg[x.key] = { branch: x.key.split('|')[0], name: x.key.split('|')[1], stu: new Set(), cnt: 0, amt: 0, moved: 0, todo: 0 }); a.stu.add(x.c.bsId); a.cnt += x.g.count; a.amt += x.g.amount; if (x.sp.teachers > 1) { a.moved++; if (!x.c.splitConfirmed) a.todo++; } });
      const keys = Object.keys(agg).sort((a, b) => sortKo(a, b));
      const sec = (br) => {
        const ks = keys.filter((k) => agg[k].branch === br); if (!ks.length) return '';
        let tA = 0, tP = 0;
        const body = ks.map((k) => { const a = agg[k]; const tp = payOf(a.name); const ratio = tp.type === '비율'; const give = ratio ? Math.round(a.amt * (Number(tp.pct) || 0) / 100) : 0; tA += a.amt; tP += give;
          let det = '';
          if (open === k) det = '<tr class="bl-det"><td colspan="7"><table class="bl-t"><thead><tr><th>학생</th><th>반</th><th>기간</th><th class="r">수업</th><th class="r">낸 수강료</th><th class="r">배분액</th><th></th></tr></thead><tbody>' +
            rows.filter((x) => x.key === k).sort((x, y) => sortKo(x.c.studentName, y.c.studentName)).map((x) => '<tr><td><b>' + esc(x.c.studentName) + '</b></td><td>' + esc(x.g.className) + '</td><td>' + shortD(x.g.from) + ' ~ ' + shortD(x.g.to) + '</td><td class="r">' + x.g.count + ' / ' + x.sp.total + x.sp.unit + (x.sp.teachers > 1 ? (x.c.splitConfirmed ? ' <small>(확인됨)</small>' : ' <small style="color:var(--bl-red)">확인 필요</small>') : '') + '</td><td class="r">' + won(x.sp.paid) + '</td><td class="r"><b>' + won(x.g.amount) + '</b></td><td>' + (x.sp.teachers > 1 ? '<button type="button" class="bl-mini" data-fix="' + esc(x.c.id) + '">횟수 확인 · 고치기</button>' : '') + '</td></tr>').join('') + '</tbody></table></td></tr>';
          return '<tr class="' + (open === k ? 'sel' : '') + '" data-open="' + esc(k) + '" style="cursor:pointer"><td><b>' + esc(a.name) + '</b>' + (a.moved ? ' <small style="color:#2F6FD6">전반 ' + a.moved + '건</small>' : '') + (a.todo ? ' <small style="color:var(--bl-red)">확인 필요 ' + a.todo + '</small>' : '') + '</td>' +
            '<td><select class="bl-in" data-tp="' + esc(a.name) + '" style="padding:3px 6px;">' + opts([{ v: '월급', l: '월급제' }, { v: '비율', l: '비율제' }], tp.type) + '</select></td>' +
            '<td><input class="bl-in num" data-pct="' + esc(a.name) + '" value="' + (ratio ? (tp.pct || '') : '') + '" style="width:64px;padding:3px 6px;"' + (ratio ? '' : ' disabled') + '> %</td>' +
            '<td class="r">' + a.stu.size + '</td><td class="r">' + a.cnt + '</td><td class="r">' + won(a.amt) + '</td><td class="r">' + (ratio ? '<b>' + won(give) + '</b>' : '<small>월급제</small>') + '</td></tr>' + det; }).join('');
        return '<div class="bl-head" style="margin-top:10px;"><h3>' + esc(br || '관 없음') + '</h3></div><div class="bl-tw"><table class="bl-t"><thead><tr><th>선생님</th><th>지급 방식</th><th>비율</th><th class="r">학생</th><th class="r">수업 횟수</th><th class="r">수강료 배분액</th><th class="r">지급액</th></tr></thead><tbody>' + body +
          '</tbody><tfoot><tr><td colspan="5">합계</td><td class="r">' + won(tA) + '</td><td class="r">' + won(tP) + '</td></tr></tfoot></table></div>';
      };
      const brs = [...new Set(keys.map((k) => agg[k].branch))];
      return '<div class="bl-bar" style="align-items:flex-end;"><label class="bl-f"><span>수강료 청구 월</span><input type="month" class="bl-in" data-k="m" value="' + m + '"></label>' +
        '<div class="bl-note" style="flex:1;padding-bottom:8px;">그 달 수강료 가운데 <b>실제로 낸 금액</b>을 선생님별 수업 횟수대로 나눈 표입니다. 전반으로 선생님이 바뀐 학생만 나뉩니다 — 횟수제는 실제 수업 횟수, 월정액은 주3회 12회 · 주2회 8회 기준. 「확인 필요」는 사람이 횟수를 확인하지 않은 건입니다. 선생님 줄을 누르면 학생별 내역이 나옵니다.</div></div>' +
        (keys.length ? ['평촌관', '산본관'].concat(brs.filter((b) => b !== '평촌관' && b !== '산본관')).map(sec).join('') : '<div class="bl-empty">이 달에 낸 수강료가 없습니다</div>');
    };
    await loadAll(); await build();
    modal({ title: '선생님 정산 · 전반 배분', wide: true, body: '<div data-k="box">' + html() + '</div>', buttons: [{ label: '닫기' }],
      onOpen: (r) => {
        const box = r.querySelector('[data-k=box]');
        const bind = () => {
          box.querySelector('[data-k=m]').onchange = async (e) => { m = e.target.value || m; open = ''; box.innerHTML = '<div class="bl-empty">불러오는 중...</div>'; try { await build(); } catch (er) { fail(er); } box.innerHTML = html(); bind(); };
          const saveTp = async (name, patch) => { const tp = { ...(S.settings.teacherPay || {}) }; tp[name] = { ...payOf(name), ...patch }; try { await setDoc(doc(db, C.settings, 'main'), { teacherPay: tp }, { merge: true }); S.settings.teacherPay = tp; } catch (e) { fail(e); } box.innerHTML = html(); bind(); };
          box.querySelectorAll('[data-tp]').forEach((el) => { el.onclick = (e) => e.stopPropagation(); el.onchange = () => saveTp(el.dataset.tp, { type: el.value }); });
          box.querySelectorAll('[data-pct]').forEach((el) => { el.onclick = (e) => e.stopPropagation(); el.onchange = () => saveTp(el.dataset.pct, { pct: Math.max(0, Math.min(100, Number(el.value) || 0)) }); });
          box.querySelectorAll('[data-open]').forEach((el) => { el.onclick = () => { open = open === el.dataset.open ? '' : el.dataset.open; box.innerHTML = html(); bind(); }; });
          box.querySelectorAll('[data-fix]').forEach((el) => { el.onclick = (e) => { e.stopPropagation(); const x = rows.find((y) => y.c.id === el.dataset.fix); if (x) fixSplit(x.c, async () => { await build(); box.innerHTML = html(); bind(); }); }; });
        };
        bind();
      } });
  };
  // 전반한 학생의 선생님별 수업 횟수를 직접 고침 (보강 · 결석 등으로 실제 횟수가 다를 때)
  function fixSplit(c, after, confirmMode) {
    const s = studentById(c.bsId) || { enrollments: [] };
    const auto = BLC.splitCharge({ ...c, splitManual: null }, s, classById, S.settings);
    const cur = BLC.splitCharge(c, s, classById, S.settings);
    const rule = c.feeMode === 'session' ? '횟수제 — 실제 수업한 횟수대로 나눕니다.' : (auto.fixed ? '월정액 — 한 달을 ' + auto.fixed + '회(주 ' + (auto.fixed / 4) + '회 × 4)로 보고, 전반 전 선생님은 수업한 횟수 · 전반 뒤 선생님은 남은 횟수로 나눕니다.' : '수업 요일이 없는 반이 있어 날짜 수로 나눴습니다. 횟수를 직접 넣어 주세요.');
    modal({ title: (confirmMode ? '선생님별 배분 확인 · ' : '수업 횟수 고치기 · ') + (c.studentName || ''), body:
      (confirmMode ? '<div class="bl-box gold" style="margin-bottom:10px;">전반 전에 이미 낸 수강료입니다. 아래 횟수가 맞는지 확인하고, 다르면 고친 뒤 「확인 · 저장」을 눌러 주세요.</div>' : '') +
      '<div class="bl-note" style="margin-bottom:8px;">' + esc(c.title || '') + ' · 낸 금액 ' + won(cur.paid) + '원 · 기간 ' + cur.period.start + ' ~ ' + cur.period.end + '<br>' + rule + '</div>' +
      cur.segs.map((g, i) => '<div class="row"><label class="bl-f"><span>' + esc(g.teacherName || '담임 없음') + ' · ' + esc(g.className) + ' (자동 계산 ' + ((auto.segs[i] || {}).count || 0) + auto.unit + ')</span><input class="bl-in num" data-e="' + esc(g.enrollId) + '" value="' + g.count + '"></label></div>').join('') +
      '<div class="bl-note" data-k="prev" style="font-weight:700"></div>',
      onOpen: (r) => { const ins = [...r.querySelectorAll('[data-e]')];
        const show = () => { const n = ins.map((el) => Math.max(0, num(el.value))); const t = n.reduce((a, x) => a + x, 0); let left = cur.paid;
          r.querySelector('[data-k=prev]').textContent = t ? cur.segs.map((g, i) => { const a = i === n.length - 1 ? left : Math.round(cur.paid * n[i] / t); left -= a; return (g.teacherName || '담임 없음') + ' ' + n[i] + '/' + t + ' → ' + won(a) + '원'; }).join('  ·  ') : ''; };
        ins.forEach((el) => el.addEventListener('input', show)); show(); },
      buttons: [{ label: confirmMode ? '나중에 확인' : '취소', onClick: () => { if (confirmMode && after) after(); } }, { label: '계산값으로 되돌리기', onClick: async () => { await updateDoc(doc(db, C.charges, c.id), { splitManual: null, splitConfirmed: false }); c.splitManual = null; c.splitConfirmed = false; if (S.charges.has(c.id)) Object.assign(S.charges.get(c.id), { splitManual: null, splitConfirmed: false }); after && after(); } },
        { label: '확인 · 저장', cls: 'btn-primary', onClick: async (r) => { const man = [...r.querySelectorAll('[data-e]')].map((el) => ({ enrollId: el.dataset.e, count: Math.max(0, num(el.value)) }));
          if (!man.some((x) => x.count > 0)) { alert('횟수를 넣어 주세요'); return false; }
          const patch = { splitManual: man, splitConfirmed: true, splitConfirmedBy: who(), splitConfirmedAt: today() };
          await updateDoc(doc(db, C.charges, c.id), patch); Object.assign(c, patch); if (S.charges.has(c.id)) Object.assign(S.charges.get(c.id), patch); after && after(); } }] });
  }

  async function chargesOfStudent(s) {
    const sn = await getDocs(query(collection(db, C.charges), where('bsId', '==', s.id)));
    return sn.docs.map((d) => ({ id: d.id, ...d.data() }));
  }
  // 이월 잔액을 미납 청구에 씀 (오래된 청구부터)
  async function useCredit(s, charges) {
    const F = await fsx();
    const list = (charges || []).filter((c) => c.status !== '취소' && remain(c) > 0).sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
    const amount = Math.min(Number(s.credit) || 0, list.reduce((a, c) => a + remain(c), 0));
    if (amount <= 0) return 0;
    await payCharges(s, list, { amount, date: today(), method: '이월', memo: '이월 잔액 사용' + (s.creditFrom ? ' (' + s.creditFrom + ')' : ''), biz: '' });
    await updateDoc(doc(db, C.students, s.id), { credit: F.increment(-amount) });
    s.credit = (Number(s.credit) || 0) - amount;
    return amount;
  }
  /* 형제 이월: 그만둔 학생이 이미 낸 수강료 가운데 남은 수업분을 형제 · 자매에게 넘김
     · 보내는 학생: 환불 기록(형태 「이월」)으로 남음 → 납입 합계에서 빠짐
     · 받는 형제  : 미납 청구가 있으면 오래된 것부터 「이월」로 납입 처리, 남으면 「이월 잔액」으로 두었다가 다음 청구에 씀
     sibs: 형제 · 자매로 묶인 수납 학생만 (묶이지 않은 학생에게는 이월할 수 없음) */
  async function carryModal(s, sibs, after) {
    sibs = (sibs || []).filter((x) => x && x.id !== s.id);
    if (!sibs.length) { alert('형제 · 자매로 묶인 학생이 없습니다.\n이월은 형제 · 자매로 묶인 학생끼리만 할 수 있습니다.'); return; }
    const mine = (await chargesOfStudent(s)).filter((c) => c.item === '수강료' && c.status !== '취소' && (c.paid || 0) > 0);
    const calc = (asOf) => mine.map((c) => ({ c, r: BLC.remainOf(c, s, classById, S.settings, asOf) })).filter((x) => x.r.total > 0 && asOf <= x.r.period.end);
    const base = s.leaveDate || today(); let lines = [];
    modal({ title: '형제 이월 · ' + s.name, wide: true, body:
      '<div class="row"><label class="bl-f"><span>기준일 (마지막으로 수업한 날)</span><input type="date" class="bl-in" data-k="d" value="' + base + '"></label>' +
      '<label class="bl-f"><span>받는 형제 · 자매</span><select class="bl-in" data-k="to">' + opts(sibs.map((x) => ({ v: x.id, l: x.name + ' (' + (x.status || '') + ' · ' + classNames(x) + ')' })), sibs[0].id) + '</select></label></div>' +
      '<div class="bl-tw" data-k="lines" style="margin:8px 0;"></div>' +
      '<div class="row"><label class="bl-f"><span>이월할 금액 (계산된 금액에서 고칠 수 있음)</span><input class="bl-in num" data-k="a"></label>' +
      '<label class="bl-f"><span>메모 (선택)</span><input class="bl-in" data-k="memo" placeholder="예: 12/20 퇴원 · 잔여 4회분"></label></div>' +
      '<div class="bl-note" data-k="note"></div>',
      onOpen: (r) => {
        const draw = () => { const L = lines = calc(val(r, '[data-k=d]') || base);
          const inp = (k, i, v) => '<input class="bl-in num" data-' + k + '="' + i + '" value="' + v + '" style="width:52px;padding:3px 6px;">';
          r.querySelector('[data-k=lines]').innerHTML = L.length ? '<table class="bl-t"><thead><tr><th>낸 수강료</th><th>방식</th><th>기간</th><th class="r">낸 금액</th><th class="r">수업함 / 전체</th><th class="r">남음</th><th class="r">잔여 금액</th></tr></thead><tbody>' +
            L.map((x, i) => '<tr><td>' + esc(x.c.title || '') + '</td><td>' + (x.r.mode === 'session' ? '횟수제' : '월정액') + '</td><td>' + shortD(x.r.period.start) + ' ~ ' + shortD(x.r.period.end) + '</td><td class="r">' + won(x.c.paid) + '</td><td class="r">' + inp('u', i, x.r.used) + ' / ' + inp('t', i, x.r.total) + ' ' + x.r.unit + '</td><td class="r" data-rm="' + i + '"></td><td class="r" data-am="' + i + '"></td></tr>').join('') + '</tbody></table>'
            : '<div class="bl-empty">기준일 뒤로 남은 수업분이 없습니다 (금액을 직접 넣어 이월할 수는 있습니다)</div>';
          const recalc = () => { let sum = 0; L.forEach((x, i) => { const t = Math.max(0, num(val(r, '[data-t="' + i + '"]'))), u = Math.min(t, Math.max(0, num(val(r, '[data-u="' + i + '"]'))));
              x.r.total = t; x.r.used = u; x.r.remain = t - u; x.r.amount = BLC.remainAmount(x.c, t, u); sum += x.r.amount;
              r.querySelector('[data-rm="' + i + '"]').textContent = x.r.remain + x.r.unit; r.querySelector('[data-am="' + i + '"]').innerHTML = '<b>' + won(x.r.amount) + '</b>'; });
            r.querySelector('[data-k=a]').value = sum ? won(sum) : ''; };
          r.querySelectorAll('[data-u],[data-t]').forEach((el) => el.addEventListener('input', recalc)); recalc();
          r.querySelector('[data-k=note]').textContent = '횟수제는 그 달 실제 수업 횟수, 월정액은 한 달을 주3회 12회 · 주2회 8회로 봅니다. 수업한 횟수가 계산과 다르면 고쳐 주세요 (보강 · 결석 등). 잔여 금액 = 낸 금액 × 남은 횟수 ÷ 전체 횟수. 받는 형제의 미납 수강료가 있으면 오래된 것부터 채우고, 남는 금액은 「이월 잔액」으로 남습니다.'; };
        r.querySelector('[data-k=d]').onchange = draw;
        r.querySelector('[data-k=a]').addEventListener('blur', (e) => { if (e.target.value) e.target.value = won(num(e.target.value)); });
        draw();
      },
      buttons: [{ label: '취소' }, { label: '이월 처리', cls: 'btn-primary', onClick: async (r) => {
        const X = num(val(r, '[data-k=a]')); const to = sibs.find((x) => x.id === val(r, '[data-k=to]'));
        if (X <= 0) { alert('이월할 금액을 넣어 주세요'); return false; }
        if (!to) { alert('받는 형제 · 자매를 골라 주세요'); return false; }
        const paidSum = mine.reduce((a, c) => a + BLC.netPaid(c), 0);
        if (X > paidSum) { alert('이월할 금액(' + won(X) + '원)이 낸 수강료 합계(' + won(paidSum) + '원)보다 큽니다.'); return false; }
        if (!confirm(s.name + ' → ' + to.name + '\n' + won(X) + '원을 이월할까요?')) return false;
        const F = await fsx(); const d = today(); const memo = val(r, '[data-k=memo]');
        await addDoc(collection(db, C.payments), { bsId: s.id, studentName: s.name, branch: s.branch || '', kind: '환불', date: d, amount: -X, method: '이월', cardCompany: '', allocations: [],
          memo: '형제 이월 → ' + to.name + (memo ? ' · ' + memo : ''), carry: { toBsId: to.id, toName: to.name, asOf: val(r, '[data-k=d]') || base }, cash: { need: false, issued: false }, by: who(), createdAt: F.serverTimestamp(), canceled: false });
        // 어느 수강료에서 나간 돈인지 남김 → 선생님 정산에서 그만큼 빠짐 (잔여분이 계산된 수강료부터)
        let left = X; const L = lines.filter((x) => x.r.amount > 0);
        const take = async (c, cap) => { const a = Math.min(left, cap); if (a <= 0) return; left -= a; await updateDoc(doc(db, C.charges, c.id), { carried: F.increment(a) }); c.carried = (Number(c.carried) || 0) + a; if (S.charges.has(c.id)) S.charges.get(c.id).carried = c.carried; };
        for (const x of L) await take(x.c, x.r.amount);
        for (const c of mine.slice().sort((a, b) => String(b.dueDate).localeCompare(String(a.dueDate)))) await take(c, BLC.netPaid(c));
        const open = (await chargesOfStudent(to)).filter((c) => c.status !== '취소' && remain(c) > 0).sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
        const use = Math.min(X, open.reduce((a, c) => a + remain(c), 0));
        if (use > 0) await payCharges(to, open, { amount: use, date: d, method: '이월', memo: '형제 이월 ← ' + s.name + (memo ? ' · ' + memo : ''), biz: '' });
        const rest = X - use;
        if (rest > 0) { await updateDoc(doc(db, C.students, to.id), { credit: F.increment(rest), creditFrom: '형제 이월 ← ' + s.name }); to.credit = (Number(to.credit) || 0) + rest; to.creditFrom = '형제 이월 ← ' + s.name; }
        // 이미 퇴원한 학생이면 「퇴원일 뒤 낸 수강료 · 환불 확인」 금액에서 이월한 돈을 뺌
        if (s.status === '퇴원' && s.leaveDate && window.billLeave && window.billLeave.paidAfter) {
          const v = window.billLeave.paidAfter(mine, s.leaveDate).amount;
          if (v !== (Number(s.leavePaidAfter) || 0)) { await updateDoc(doc(db, C.students, s.id), { leavePaidAfter: v }); s.leavePaidAfter = v; }
        }
        toast(to.name + ' 학생에게 ' + won(X) + '원 이월' + (use ? ' · 미납 ' + won(use) + '원 처리' : '') + (rest ? ' · 이월 잔액 ' + won(rest) + '원' : ''));
        after && after();
      } }] });
  }

  // ── 화면 다시 그리기 ──
  // ── 학생 관리 화면(roster.html)에서 쓰는 공용 기능 (2026.12.13) ──
  //    같은 수납 자료 · 같은 창(납입 처리 · 청구 추가 · 수강반 · 반)을 그대로 씀
  BL.api = {
    prefix: P, C, S, BIZ, modal, won, num, today, remain, activeEnrolls, statusOf, dueOf, addMonths, ymOf, addDays, uid,
    load: () => loadAll(), reload: () => loadAll(true),
    studentById, classById, byHomepageId: (hid) => S.students.find((x) => x.studentId === hid) || null,
    payModal, chargeModal, enrollModal, addCharge, payCharges, bizDefault, saveStudent, cancelPayment, cancelCharge, discountOf,
    autoGenerate: async () => autoGenerate(await fsx()),
    holidays: (after) => BL.holidays(after), settle: (m) => BL.settle(m), confirmSplit: (c, after) => fixSplit(c, after, true), carryModal, useCredit, chargesOfStudent, sortKo,
  };

  function rerenderAll() {
    const act = document.querySelector('.tab-panel.active');
    const id = act ? act.id : '';
    if (id === 'tab-billtoday') renderToday();
    else if (id === 'tab-billstudent') { renderSlist(); renderScard(); }
    else if (id === 'tab-billunpaid') renderUnpaid();
    else if (id === 'tab-billreceipt') renderReceipt();
    else if (id === 'tab-billclasses') renderClasses();
    else if (id === 'tab-billbooks') renderBooks();
    else if (id === 'tab-billimport') renderImport();
  }
})();
