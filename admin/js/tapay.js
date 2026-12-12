'use strict';
/* ═══════════════════════════════════════════════════════════
   조교 관리 (2026.12.12)
   · 출근부  : 관리부 계정 모두 — 출결 패드로 찍은 조교 출근 · 퇴근 기록 (staffAttendance) — 월별 · 평촌관/산본관
               빠진 날 추가 · 시간 고치기(고친 시간은 따로 저장해 원래 패드 기록도 남김) · 삭제
   · 월급 정산: 원장 계정 2개(smc1823@nate.com · dncksfly@naver.com)만
               15분 단위 반올림 — 15분 한 칸에서 8분 이상이면 15분으로 올리고, 7분 이하는 버림
               예) 17:00 출근 → 20:07 퇴근 = 3시간 / 20:08 퇴근 = 3시간 15분 / 20:22 퇴근 = 3시간 15분 / 20:23 퇴근 = 3시간 30분
               급여 = 시급 × 인정 시간, 소득세 3.3% = (급여×3% 10원 미만 버림) + (급여×0.3% 10원 미만 버림)
               실지급액 = 급여 − 소득세  (학원 엑셀 「클리닉근무일지」와 같은 방식)
   · 시급   : 조교마다 따로 (taPay/{조교uid}.rate) — 저장 안 한 조교는 기본 시급
   · 매달 1일 오전 10시 지난달 정산을 서버가 계산해 두 원장 계정 앱으로 알림 (functions/taPayroll.js)
     ※ 계산 방식을 바꾸면 functions/taPayroll.js 의 calc 도 똑같이 바꿔야 함
   ═══════════════════════════════════════════════════════════ */
(function () {
  const DIRECTORS = ['smc1823@nate.com', 'dncksfly@naver.com'];
  const DEFAULT_RATE = 10320;
  const START_RATE_BY_NAME = { '강민준': 11000 };   // 처음 시급(학원 엑셀 기준) — 저장하면 저장한 값이 우선
  const BR_ORDER = ['평촌관', '산본관', '공통'];
  const brColor = (b) => (b === '산본관' ? '#B8860B' : b === '평촌관' ? '#5B3FA6' : '#555');
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ko = (a, b) => String(a || '').localeCompare(String(b || ''), 'ko');
  const p2 = (n) => String(n).padStart(2, '0');
  const won = (n) => Math.round(n || 0).toLocaleString('ko-KR') + '원';
  const WD = '일월화수목금토';
  const isDirector = () => DIRECTORS.includes(String((window.currentAdmin || {}).email || '').toLowerCase());

  const kstNow = () => { const d = new Date(Date.now() + 9 * 3600e3); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; };
  const thisMonth = () => { const n = kstNow(); return `${n.y}-${p2(n.m)}`; };
  const st = { month: thisMonth(), branch: 'all', staff: [], recs: [], rates: {}, loadedMonth: '', editing: '' };

  // ── 시간 계산 ──
  // 기록 → 출근 · 퇴근 (하루 안의 초). 관리자가 고친 시간(adjIn/adjOut 'HH:MM')이 있으면 그걸 씀
  const hmToSec = (s) => { const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(s || '').trim()); return m ? (+m[1]) * 3600 + (+m[2]) * 60 + (+(m[3] || 0)) : null; };
  const korToSec = (s) => {
    const t = String(s || '').trim();
    const m = /(오전|오후)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(t); if (!m) return null;
    let h = +m[2]; if (m[1] === '오후' && h < 12) h += 12; if (m[1] === '오전' && h === 12) h = 0;
    return h * 3600 + (+m[3]) * 60 + (+(m[4] || 0));
  };
  const tsToSec = (v) => { const ms = v && v.toDate ? v.toDate().getTime() : (v && v.seconds ? v.seconds * 1000 : null); if (!ms) return null; const d = new Date(ms + 9 * 3600e3); return d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds(); };
  function inSec(r) { if (r.adjIn) return hmToSec(r.adjIn); const a = tsToSec(r.createdAt); return a != null ? a : korToSec(r.inTime); }
  function outSec(r) { if (r.adjOut) return hmToSec(r.adjOut); if (!r.outTime && !r.outAt) return null; const a = tsToSec(r.outAt); return a != null ? a : korToSec(r.outTime); }
  const secToHM = (s) => (s == null ? '' : `${p2(Math.floor(s / 3600))}:${p2(Math.floor(s % 3600 / 60))}`);
  // 15분 단위 반올림 (분 단위로 자른 뒤 15분으로 나눠 반올림 — 8분 이상 올림)
  function calc(r) {
    const a = inSec(r), b = outSec(r);
    if (a == null || b == null || b <= a) return { a, b, mins: null, units: 0, hours: 0 };
    const mins = Math.floor((b - a) / 60);
    const units = Math.round(mins / 15);
    return { a, b, mins, units, hours: units / 4 };
  }
  const hText = (h) => { const hh = Math.floor(h), mm = Math.round((h - hh) * 60); return mm ? `${hh}시간 ${mm}분` : `${hh}시간`; };
  const minText = (m) => (m == null ? '' : `${Math.floor(m / 60)}:${p2(m % 60)}`);
  const tax = (pay) => Math.trunc(pay * 0.03 / 10) * 10 + Math.trunc(pay * 0.003 / 10) * 10;
  const rateOf = (s) => (st.rates[s.uid] && st.rates[s.uid].rate > 0 ? st.rates[s.uid].rate : (START_RATE_BY_NAME[s.name] || DEFAULT_RATE));
  const rateSaved = (s) => !!(st.rates[s.uid] && st.rates[s.uid].rate > 0);

  // ── 불러오기 ──
  async function load(force) {
    if (st.loadedMonth === st.month && !force) return;
    const [pSnap, aSnap, rSnap] = await Promise.all([
      getDocs(collection(db, 'padStaff')),
      getDocs(query(collection(db, 'staffAttendance'), where('month', '==', st.month))),
      isDirector() ? getDocs(collection(db, 'taPay')) : Promise.resolve(null),   // 시급은 원장 계정만
    ]);
    const staff = {};
    pSnap.forEach((d) => { const x = d.data() || {}; staff[d.id] = { uid: d.id, name: x.name || '', branch: x.branch || '', phone: x.phone || '' }; });
    st.recs = [];
    aSnap.forEach((d) => {
      const r = { id: d.id, ...d.data() };
      st.recs.push(r);
      if (r.uid && !staff[r.uid]) staff[r.uid] = { uid: r.uid, name: r.name || '', branch: r.branch || r.kioskBranch || '', gone: true };
    });
    st.recs.sort((x, y) => ko(x.date, y.date));
    st.staff = Object.values(staff).sort((x, y) => (BR_ORDER.indexOf(x.branch) + 1 || 9) - (BR_ORDER.indexOf(y.branch) + 1 || 9) || ko(x.name, y.name));
    st.rates = {};
    if (rSnap) rSnap.forEach((d) => { st.rates[d.id] = d.data() || {}; });
    st.loadedMonth = st.month;
  }
  const recsOf = (uid) => st.recs.filter((r) => r.uid === uid);
  const shownStaff = () => st.staff.filter((s) => st.branch === 'all' || s.branch === st.branch);
  function summary(s) {
    const days = recsOf(s.uid).map((r) => ({ r, c: calc(r) }));
    const hours = days.reduce((a, x) => a + x.c.hours, 0);
    const rate = rateOf(s), pay = Math.round(rate * hours), t = tax(pay);
    return { days, hours, rate, pay, tax: t, net: pay - t, missing: days.filter((x) => x.c.mins == null).length };
  }

  // ── 공통 위쪽 (달 · 관 선택) ──
  function monthOpts() {
    const out = []; const n = kstNow(); let y = n.y, m = n.m;
    for (let i = 0; i < 18; i++) { out.push(`${y}-${p2(m)}`); m--; if (!m) { m = 12; y--; } }
    if (!out.includes(st.month)) out.push(st.month);
    return out;
  }
  function headHtml(kind) {
    const chip = (v, label) => `<button type="button" class="btn btn-sm ${st.branch === v ? 'btn-primary' : 'btn-secondary'}" style="${st.branch !== v && v !== 'all' ? `color:${brColor(v)};` : ''}" onclick="taSetBranch('${v}','${kind}')">${label}</button>`;
    const brs = BR_ORDER.filter((b) => st.staff.some((s) => s.branch === b));
    return `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
      <select onchange="taSetMonth(this.value,'${kind}')" style="padding:6px 10px;border:1px solid var(--border-soft);border-radius:8px;font-family:inherit;font-size:14px;font-weight:700;">
        ${monthOpts().map((v) => `<option value="${v}"${v === st.month ? ' selected' : ''}>${v.slice(0, 4)}년 ${+v.slice(5)}월</option>`).join('')}</select>
      <span style="width:6px;"></span>${chip('all', '전체')}${brs.map((b) => chip(b, b)).join('')}</div>`;
  }
  window.taSetMonth = async function (v, kind) { st.month = v; st.editing = ''; await refresh(kind, true); };
  window.taSetBranch = function (v, kind) { st.branch = v; draw(kind); };
  async function refresh(kind, force) {
    const box = document.getElementById(kind === 'pay' ? 'tap-pay' : 'tap-att'); if (!box) return;
    if (kind === 'pay' && !isDirector()) { box.innerHTML = '<div style="color:var(--muted);padding:10px;">원장 계정에서만 볼 수 있습니다.</div>'; return; }
    if (st.loadedMonth !== st.month || force) box.innerHTML = '<div style="color:var(--muted);font-size:13px;padding:10px;">불러오는 중...</div>';
    try { await load(force); } catch (e) {
      box.innerHTML = `<div style="color:#D64545;padding:10px;">불러오기 오류: ${esc(e.message)}${e.code === 'permission-denied' ? '<br><span style="font-size:12px;color:var(--muted);">파이어베이스 규칙(taPay)을 먼저 올려야 합니다 — 학원 홈페이지 폴더 _규칙배포\\규칙_올리기.bat</span>' : ''}</div>`;
      return;
    }
    draw(kind);
  }
  function draw(kind) { if (kind === 'pay') drawPay(); else drawAtt(); }
  window.initTaAttTab = (force) => refresh('att', force === true);
  window.initTaPayTab = (force) => refresh('pay', force === true);

  // ═══ 출근부 ═══
  const td = 'padding:7px 10px;border-bottom:1px solid var(--border-soft);font-size:13px;text-align:left;white-space:nowrap;';
  const inS = 'padding:5px 7px;border:1px solid var(--border-soft);border-radius:7px;font-family:inherit;font-size:13px;';
  function drawAtt() {
    const box = document.getElementById('tap-att'); if (!box) return;
    const list = shownStaff();
    const body = !list.length ? '<div style="color:var(--muted);font-size:13px;padding:8px 2px;">등록된 조교가 없습니다. (출결 패드 조교 번호 등록: 출결 기기 관리 화면)</div>'
      : list.map((s) => {
        const sm = summary(s);
        const rows = sm.days.map(({ r, c }) => {
          const ymd = r.date || '';
          const day = /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? `${+ymd.slice(5, 7)}/${+ymd.slice(8, 10)} (${WD[new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10))).getUTCDay()]})` : ymd;
          const fixed = r.adjIn || r.adjOut || r.method === 'manual';
          if (st.editing === r.id) {
            return `<tr style="background:rgba(245,197,24,0.12);"><td style="${td}font-weight:700;">${esc(day)}</td>
              <td style="${td}"><input type="time" id="ta-ei" value="${secToHM(c.a)}" style="${inS}"></td>
              <td style="${td}"><input type="time" id="ta-eo" value="${secToHM(c.b)}" style="${inS}"></td>
              <td style="${td}" colspan="2"><input id="ta-en" placeholder="고친 이유 (선택)" value="${esc(r.adjNote || '')}" style="${inS}width:180px;"></td>
              <td style="${td}"><button class="btn btn-primary btn-sm" onclick="taSaveEdit('${esc(r.id)}')">저장</button> <button class="btn btn-secondary btn-sm" onclick="taEdit('')">취소</button></td></tr>`;
          }
          const orig = fixed && r.method !== 'manual' ? `<div style="font-size:11px;color:var(--muted);">패드: ${esc(r.inTime || '-')} ~ ${esc(r.outTime || '-')}</div>` : '';
          return `<tr style="${c.mins == null ? 'background:rgba(214,69,69,0.05);' : ''}"><td style="${td}font-weight:700;">${esc(day)}</td>
            <td style="${td}">${secToHM(c.a) || '-'}</td>
            <td style="${td}">${c.b != null ? secToHM(c.b) : '<span style="color:#D64545;font-weight:700;">퇴근 미입력</span>'}</td>
            <td style="${td}color:var(--muted);">${minText(c.mins)}</td>
            <td style="${td}font-weight:700;">${c.mins == null ? '-' : hText(c.hours)}${fixed ? ` <span style="font-size:11px;font-weight:700;color:#D97B1A;">${r.method === 'manual' ? '직접 입력' : '수정됨'}</span>` : ''}${r.adjNote ? `<div style="font-size:11px;color:var(--muted);font-weight:400;">${esc(r.adjNote)}</div>` : ''}${orig}</td>
            <td style="${td}"><button class="btn btn-secondary btn-sm" onclick="taEdit('${esc(r.id)}')">시간 고치기</button> <button class="btn btn-secondary btn-sm" style="color:#D64545;" onclick="taDel('${esc(r.id)}')">삭제</button></td></tr>`;
        }).join('');
        return `<details open style="border:1px solid var(--border-soft);border-radius:12px;margin-bottom:10px;overflow:hidden;">
          <summary style="cursor:pointer;padding:10px 14px;font-weight:800;display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
            <span style="color:${brColor(s.branch)};font-size:12px;">${esc(s.branch || '관 미지정')}</span><span>${esc(s.name)}${s.gone ? ' <span style="font-size:11px;color:var(--muted);">(번호 명단에 없음)</span>' : ''}</span>
            <span style="font-size:12.5px;font-weight:600;color:var(--muted);">${sm.days.length}일 · 인정 ${hText(sm.hours)}</span>
            ${sm.missing ? `<span style="font-size:12.5px;font-weight:700;color:#D64545;">퇴근 미입력 ${sm.missing}일</span>` : ''}
          </summary>
          <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;">
            <thead><tr>${['날짜', '출근', '퇴근', '실제 근무', '인정 시간', ''].map((h) => `<th style="${td}font-size:12px;color:var(--muted);font-weight:700;">${h}</th>`).join('')}</tr></thead>
            <tbody>${rows || `<tr><td colspan="6" style="${td}color:var(--muted);">이 달 기록이 없습니다.</td></tr>`}</tbody></table></div>
          <div style="padding:8px 12px;display:flex;gap:6px;align-items:center;flex-wrap:wrap;border-top:1px solid var(--border-soft);">
            <span style="font-size:12.5px;color:var(--muted);font-weight:700;">빠진 날 추가</span>
            <input type="date" id="ta-ad-${esc(s.uid)}" value="${st.month}-01" min="${st.month}-01" max="${st.month}-31" style="${inS}">
            <input type="time" id="ta-ai-${esc(s.uid)}" value="17:00" style="${inS}"> ~ <input type="time" id="ta-ao-${esc(s.uid)}" value="21:00" style="${inS}">
            <input id="ta-an-${esc(s.uid)}" placeholder="메모 (선택)" style="${inS}width:150px;">
            <button class="btn btn-secondary btn-sm" onclick="taAdd('${esc(s.uid)}')">추가</button>
          </div>
        </details>`;
      }).join('');
    box.innerHTML = headHtml('att') + `<div style="font-size:12.5px;color:var(--muted);line-height:1.7;margin-bottom:8px;">
      출결 패드에서 조교 번호로 찍은 출근 · 퇴근입니다. 시간을 고치면 원래 패드 기록은 그대로 남고 고친 시간으로 정산됩니다.
      인정 시간은 15분 단위 반올림 — 15분 한 칸에서 8분 이상이면 15분으로 올리고, 7분 이하는 버립니다.</div>` + body;
  }
  window.taEdit = function (id) { st.editing = id; drawAtt(); };
  window.taSaveEdit = async function (id) {
    const i = document.getElementById('ta-ei').value, o = document.getElementById('ta-eo').value, n = document.getElementById('ta-en').value.trim();
    if (!i) { alert('출근 시간을 넣어 주세요.'); return; }
    if (o && hmToSec(o) <= hmToSec(i)) { alert('퇴근 시간이 출근 시간보다 늦어야 합니다.'); return; }
    const a = window.currentAdmin || {};
    try {
      const up = { adjIn: i, adjOut: o || '', adjNote: n, adjBy: a.name || a.email || '', adjAt: Timestamp.now() };
      await updateDoc(doc(db, 'staffAttendance', id), up);
      const r = st.recs.find((x) => x.id === id); if (r) Object.assign(r, up);
      st.editing = ''; drawAtt();
    } catch (e) { alert('저장하지 못했습니다: ' + e.message); }
  };
  window.taDel = async function (id) {
    const r = st.recs.find((x) => x.id === id); if (!r) return;
    if (!confirm(`${r.name} ${r.date} 출퇴근 기록을 지울까요?\n지우면 되돌릴 수 없습니다.`)) return;
    try { await deleteDoc(doc(db, 'staffAttendance', id)); st.recs = st.recs.filter((x) => x.id !== id); drawAtt(); }
    catch (e) { alert('지우지 못했습니다: ' + e.message); }
  };
  window.taAdd = async function (uid) {
    const s = st.staff.find((x) => x.uid === uid); if (!s) return;
    const g = (k) => document.getElementById(`ta-${k}-${uid}`).value;
    const date = g('ad'), i = g('ai'), o = g('ao'), n = g('an').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.slice(0, 7) !== st.month) { alert('이 달 안의 날짜를 골라 주세요.'); return; }
    if (!i || !o || hmToSec(o) <= hmToSec(i)) { alert('출근 · 퇴근 시간을 확인해 주세요.'); return; }
    const id = `${uid}_${date}`;
    if (st.recs.some((x) => x.id === id)) { alert('그날 기록이 이미 있습니다. 위 목록에서 「시간 고치기」를 눌러 주세요.'); return; }
    const a = window.currentAdmin || {};
    const data = { uid, name: s.name || '', role: 'ta', branch: s.branch || '', kioskBranch: s.branch === '공통' ? '' : (s.branch || ''), date, month: date.slice(0, 7),
      method: 'manual', adjIn: i, adjOut: o, adjNote: n, adjBy: a.name || a.email || '', adjAt: Timestamp.now(), createdAt: Timestamp.now() };
    try { await setDoc(doc(db, 'staffAttendance', id), data); st.recs.push({ id, ...data }); st.recs.sort((x, y) => ko(x.date, y.date)); drawAtt(); }
    catch (e) { alert('추가하지 못했습니다: ' + e.message); }
  };

  // ═══ 월급 정산 ═══
  function drawPay() {
    const box = document.getElementById('tap-pay'); if (!box) return;
    const list = shownStaff();
    const th = (h) => `<th style="${td}font-size:12px;color:var(--muted);font-weight:700;">${h}</th>`;
    let tot = { hours: 0, pay: 0, tax: 0, net: 0 };
    const blocks = BR_ORDER.concat(['']).map((b) => {
      const ss = list.filter((s) => (s.branch || '') === b || (b === '' && !BR_ORDER.includes(s.branch)));
      if (!ss.length) return '';
      let bt = { hours: 0, pay: 0, tax: 0, net: 0 };
      const rows = ss.map((s) => {
        const sm = summary(s);
        ['hours', 'pay', 'tax', 'net'].forEach((k) => { bt[k] += sm[k]; tot[k] += sm[k]; });
        return `<tr><td style="${td}font-weight:700;">${esc(s.name)}</td>
          <td style="${td}"><input type="number" min="0" step="10" value="${sm.rate}" id="ta-r-${esc(s.uid)}" style="${inS}width:90px;text-align:right;font-weight:700;"> 원
            <button class="btn btn-secondary btn-sm" onclick="taSaveRate('${esc(s.uid)}')">저장</button>
            ${rateSaved(s) ? '' : '<span style="font-size:11px;color:#D97B1A;font-weight:700;">기본값 · 저장 전</span>'}</td>
          <td style="${td}">${sm.days.length}일</td><td style="${td}font-weight:700;">${hText(sm.hours)}</td>
          <td style="${td}">${won(sm.pay)}</td><td style="${td}color:var(--muted);">${won(sm.tax)}</td><td style="${td}font-weight:800;color:var(--purple,#5B3FA6);">${won(sm.net)}</td>
          <td style="${td}">${sm.missing ? `<span style="color:#D64545;font-weight:700;">퇴근 미입력 ${sm.missing}일 (출근부에서 고쳐야 정산에 들어감)</span>` : ''}</td></tr>`;
      }).join('');
      return `<div style="margin:14px 0 6px;font-size:15px;font-weight:800;color:${brColor(b)};">${esc(b || '관 미지정')}</div>
        <div style="overflow-x:auto;border:1px solid var(--border-soft);border-radius:12px;"><table style="width:100%;border-collapse:collapse;">
        <thead><tr>${['조교', '시급', '근무일', '인정 시간', '급여', '소득세 3.3%', '실지급액', ''].map(th).join('')}</tr></thead>
        <tbody>${rows}<tr style="background:rgba(91,63,166,0.05);"><td style="${td}font-weight:800;">합계</td><td style="${td}"></td><td style="${td}"></td><td style="${td}font-weight:700;">${hText(bt.hours)}</td>
          <td style="${td}font-weight:700;">${won(bt.pay)}</td><td style="${td}">${won(bt.tax)}</td><td style="${td}font-weight:800;">${won(bt.net)}</td><td style="${td}"></td></tr></tbody></table></div>`;
    }).join('');
    box.innerHTML = headHtml('pay') + `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px;">
        <div style="font-size:12.5px;color:var(--muted);line-height:1.7;">
          급여 = 시급 × 인정 시간 · 소득세 3.3% = 급여×3%(10원 미만 버림) + 급여×0.3%(10원 미만 버림) · 실지급액 = 급여 − 소득세<br>
          시급은 조교마다 따로 저장합니다. 저장하지 않은 조교는 기본 ${DEFAULT_RATE.toLocaleString('ko-KR')}원(강민준 조교는 엑셀 기준 11,000원)으로 계산합니다.<br>
          매달 1일 오전 10시에 지난달 정산을 두 원장 계정 앱으로 알려 드립니다.</div>
        <button class="btn btn-primary btn-sm" onclick="taExcel()">엑셀 내려받기</button></div>`
      + (blocks || '<div style="color:var(--muted);font-size:13px;padding:8px 2px;">등록된 조교가 없습니다.</div>')
      + (list.length ? `<div style="margin-top:12px;font-size:14px;font-weight:800;">이 달 전체 — 인정 ${hText(tot.hours)} · 급여 ${won(tot.pay)} · 소득세 ${won(tot.tax)} · 실지급 ${won(tot.net)}</div>` : '');
  }
  window.taSaveRate = async function (uid) {
    const s = st.staff.find((x) => x.uid === uid); if (!s) return;
    const v = Math.round(Number(document.getElementById(`ta-r-${uid}`).value));
    if (!(v > 0) || v > 1000000) { alert('시급을 확인해 주세요.'); return; }
    const a = window.currentAdmin || {};
    const data = { rate: v, name: s.name || '', updatedAt: Timestamp.now(), updatedBy: a.name || a.email || '' };
    try { await setDoc(doc(db, 'taPay', uid), data); st.rates[uid] = data; drawPay(); }
    catch (e) { alert('저장하지 못했습니다: ' + e.message); }
  };

  // 엑셀: 첫 시트 정산 요약, 조교마다 시트 하나 (학원 근무일지 형식)
  window.taExcel = function () {
    if (typeof XLSX === 'undefined') { alert('엑셀 도구를 불러오지 못했습니다. 새로고침 후 다시 해 주세요.'); return; }
    const list = shownStaff(); if (!list.length) { alert('내려받을 조교가 없습니다.'); return; }
    const wb = XLSX.utils.book_new();
    const sumRows = [['관', '조교', '시급', '근무일', '인정 시간(시간)', '급여', '소득세(3.3%)', '실지급액', '퇴근 미입력']];
    list.forEach((s) => { const sm = summary(s); sumRows.push([s.branch || '', s.name, sm.rate, sm.days.length, sm.hours, sm.pay, sm.tax, sm.net, sm.missing || '']); });
    const ws0 = XLSX.utils.aoa_to_sheet(sumRows); ws0['!cols'] = [8, 10, 9, 7, 13, 11, 12, 11, 10].map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws0, '정산 요약');
    const used = {};
    list.forEach((s) => {
      const sm = summary(s);
      const rows = [[`${s.name} 조교 (${s.branch || ''}) ${st.month.slice(0, 4)}년 ${+st.month.slice(5)}월`], ['날짜', '요일', '시작시간', '종료시간', '실제 근무', '인정 시간(시간)', '비고']];
      sm.days.forEach(({ r, c }) => {
        const y = +r.date.slice(0, 4), m = +r.date.slice(5, 7), d = +r.date.slice(8, 10);
        rows.push([r.date, WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] + '요일', secToHM(c.a), c.b != null ? secToHM(c.b) : '퇴근 미입력', minText(c.mins), c.hours,
          [r.method === 'manual' ? '직접 입력' : (r.adjIn || r.adjOut ? '수정됨' : ''), r.adjNote || ''].filter(Boolean).join(' · ')]);
      });
      rows.push([], ['', '', '', '', '총합', sm.hours], ['', '', '', '', '시급', sm.rate], ['', '', '', '', '급여', sm.pay], ['', '', '', '', '소득세(3.3%)', sm.tax], ['', '', '', '', '실지급액', sm.net]);
      const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = [12, 7, 9, 11, 13, 14, 22].map((w) => ({ wch: w }));
      let nm = String(s.name || '조교').replace(/[\\/?*[\]:]/g, '').slice(0, 28) || '조교'; while (used[nm]) nm += '_'; used[nm] = 1;
      XLSX.utils.book_append_sheet(wb, ws, nm);
    });
    XLSX.writeFile(wb, `조교월급정산_${st.month.replace('-', '')}${st.branch !== 'all' ? '_' + st.branch : ''}.xlsx`);
  };
})();
