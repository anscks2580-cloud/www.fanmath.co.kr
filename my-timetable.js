/* ═══════════════════════════════════════════════════════════
   학생 · 학부모 앱 「시간표」 화면 (2026.12.22) — app.html · parent.html 공용
   const tt = createMyTimetable({ app, getStudent, onChange })
     tt.html()  화면에 넣을 내용 (아직 안 받았으면 받아 오고, 다 받으면 onChange 를 부름)
     tt.reset() 아이를 바꾸거나 새로 받을 때
   · 자료는 서버 함수 myTimetable 이 본인(자기 아이) 것만 골라서 줌
   · 서버에서 못 받으면 학생 정보의 등원 요일만 보여 줌
   · 한 주씩 보기: 정규 수업 · 클리닉 · 특강 · 보충 · 쉬는 날
     - 특강이 「정규 수업 대신」이면 그 기간에는 정규 수업을 빼고 보여 줌
     - 쉬는 날에는 정규 수업 · 특강을 빼고, 따로 잡은 보충은 그대로 보여 줌
   ═══════════════════════════════════════════════════════════ */
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-functions.js';

const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const WEEK = ['월', '화', '수', '목', '금', '토', '일'];
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const utc = (s) => { const [y, m, d] = String(s).split('-').map(Number); return Date.UTC(y, m - 1, d); };
const addDays = (s, n) => new Date(utc(s) + n * 86400000).toISOString().slice(0, 10);
const dow = (s) => DOW[new Date(utc(s)).getUTCDay()];
const mondayOf = (s) => addDays(s, -((new Date(utc(s)).getUTCDay() + 6) % 7));
const md = (s) => { const [, m, d] = s.split('-'); return `${+m}/${+d}`; };
const mdw = (s) => `${md(s)}(${dow(s)})`;
const kstToday = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const teacher = (n) => (n ? `${n} 선생님` : '');
const span = (s, e) => (s && e ? `${s} ~ ${e}` : s || '');

const CSS = `
.mtt{--mp:#5B3FA6;--ink:#1E1838;--mu:#79738F;--ln:#E8E5F0;color:var(--ink);font-size:14px}
.mtt .bx{background:#fff;border:1px solid var(--ln);border-radius:16px;padding:14px 16px;margin-bottom:12px}
.mtt h3{font-size:15px;font-weight:800;margin:0 0 8px}
.mtt .nv{display:flex;align-items:center;gap:8px;margin-bottom:6px}
.mtt .nv .lb{flex:1;text-align:center;font-size:15px;font-weight:800}
.mtt .nv .lb small{display:block;font-size:12px;font-weight:600;color:var(--mu)}
.mtt .nv button{border:0;background:#EEE9F8;color:var(--mp);min-width:44px;height:44px;border-radius:12px;font-size:20px;font-family:inherit;cursor:pointer}
.mtt .nv button:disabled{opacity:.35;cursor:default}
.mtt .dy{display:flex;gap:12px;padding:11px 0;border-top:1px solid var(--ln)}
.mtt .dy .dt{flex:0 0 46px;text-align:center;font-weight:800;font-size:15px;line-height:1.3}
.mtt .dy .dt small{display:block;font-size:12px;font-weight:600;color:var(--mu)}
.mtt .dy.td .dt{background:var(--mp);color:#fff;border-radius:10px;padding:4px 0;align-self:flex-start}
.mtt .dy.td .dt small{color:#fff}
.mtt .dy .its{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px;justify-content:center}
.mtt .it{display:flex;gap:8px;align-items:flex-start}
.mtt .it .tx{flex:1;min-width:0;line-height:1.4}
.mtt .it b{font-weight:800;font-variant-numeric:tabular-nums}
.mtt .it small{display:block;color:var(--mu);font-size:12.5px;white-space:pre-wrap;overflow-wrap:anywhere}
.mtt .tg{flex:0 0 auto;min-width:48px;text-align:center;font-size:12px;font-weight:800;padding:2px 8px;border-radius:99px;background:#EEE9F8;color:#4B3391}
.mtt .tg.c{background:#E3F1F0;color:#1B6463}.mtt .tg.s{background:#FBF0CF;color:#775500}.mtt .tg.m{background:#FBE6DC;color:#9C3D12}.mtt .tg.o{background:#EEEDF2;color:#5E5971}
.mtt .no{color:var(--mu);font-size:13.5px}
.mtt .row{padding:10px 0;border-top:1px solid var(--ln)}
.mtt .row:first-of-type{border-top:0;padding-top:2px}
.mtt .row .t{font-weight:800;overflow-wrap:anywhere}
.mtt .row .d{font-size:13px;color:var(--mu);margin-top:2px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}
.mtt .hint{font-size:12.5px;color:var(--mu);line-height:1.55;margin:0 2px 12px}
.mtt .hint button{border:0;background:none;color:var(--mp);font:inherit;font-weight:800;text-decoration:underline;cursor:pointer;padding:0}
`;

// 하루에 보여 줄 것 — [{ k:'수업'|'클리닉'|'특강'|'보충'|'휴무', s, e, title, sub }]
export function dayItems(data, date) {
  const w = dow(date), out = [], offName = data.offs[date];
  if (offName) out.push({ k: '휴무', s: '', e: '', title: offName });
  else {
    const on = data.specials.filter((x) => x.start <= date && date <= x.end);
    if (!on.some((x) => x.replace) && data.regular[w]) {
      if (data.regular[w].length) data.regular[w].forEach((g) => out.push({ k: g.k, s: g.s, e: g.e, sub: teacher(data.teacherName) }));
      else out.push({ k: '수업', s: '', e: '', title: '수업 있는 날', sub: '시간은 담당 선생님께 확인해 주세요' });
    }
    on.forEach((x) => (x.times[w] || []).forEach((g) => out.push({ k: '특강', s: g.s, e: g.e, sub: [x.title + (g.k === '클리닉' ? ' 클리닉' : ''), teacher(x.teacherName)].filter(Boolean).join(' · ') })));
  }
  data.makeups.filter((x) => x.date === date).forEach((x) => out.push({ k: '보충', s: x.s, e: x.e, sub: [teacher(x.teacherName), x.note].filter(Boolean).join('\n') }));
  return out.sort((a, b) => a.s.localeCompare(b.s));
}
const TAG = { 클리닉: 'c', 특강: 's', 보충: 'm', 휴무: 'o' };
const itemHtml = (x) => `<div class="it"><span class="tg ${TAG[x.k] || ''}">${x.k}</span><div class="tx"><b>${esc(span(x.s, x.e) || x.title || '시간 미정')}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</div></div>`;
// 요일별 시간 — 시간이 같은 요일은 묶어서 (월·수·금 18:00 ~ 20:00)
function timesText(times) {
  const rows = [];
  WEEK.filter((d) => times[d]).forEach((d) => { const t = times[d].map((g) => `${g.k === '클리닉' ? '클리닉 ' : ''}${span(g.s, g.e)}`).join(', '); const r = rows.find((x) => x.t === t); if (r) r.d.push(d); else rows.push({ d: [d], t }); });
  return rows.map((r) => `${r.d.join('·')} ${r.t}`).join('\n');
}

export function weekHtml(data, monday) {
  const today = data.today;
  const first = mondayOf(data.from), last = mondayOf(data.to);
  const diff = Math.round((utc(monday) - utc(mondayOf(today))) / 604800000);
  const label = diff === 0 ? '이번 주' : diff === 1 ? '다음 주' : diff === -1 ? '지난주' : `${diff}주 뒤`;
  const days = WEEK.map((_, i) => addDays(monday, i)).map((d) => ({ d, items: dayItems(data, d) })).filter((x) => x.items.length || x.d === today || dow(x.d) !== '일');
  const upMk = data.makeups.filter((x) => x.date >= today), upSp = data.specials.filter((x) => x.end >= today);
  return `<div class="mtt">
    ${data.fallback ? '<div class="hint">시간표를 불러오지 못해 수업 요일만 보여 드려요. <button data-mtt="reload">다시 불러오기</button></div>' : ''}
    <div class="bx">
      <div class="nv"><button data-mtt="prev" aria-label="지난주" ${monday <= first ? 'disabled' : ''}>‹</button><div class="lb">${label}<small>${mdw(monday)} ~ ${mdw(addDays(monday, 6))}</small></div><button data-mtt="next" aria-label="다음 주" ${monday >= last ? 'disabled' : ''}>›</button></div>
      ${days.map(({ d, items }) => `<div class="dy ${d === today ? 'td' : ''}"><div class="dt">${dow(d)}<small>${md(d)}</small></div><div class="its">${items.length ? items.map(itemHtml).join('') : '<div class="no">수업 없음</div>'}</div></div>`).join('')}
    </div>
    ${upMk.length ? `<div class="bx"><h3>예정된 보충</h3>${upMk.map((x) => `<div class="row"><div class="t">${mdw(x.date)} ${esc(span(x.s, x.e))}</div><div class="d">${esc([teacher(x.teacherName), x.note].filter(Boolean).join('\n'))}</div></div>`).join('')}</div>` : ''}
    ${upSp.length ? `<div class="bx"><h3>특강</h3>${upSp.map((x) => `<div class="row"><div class="t">${esc(x.title)}</div><div class="d">${esc([`${mdw(x.start)} ~ ${mdw(x.end)}`, timesText(x.times), teacher(x.teacherName), x.replace ? '이 기간에는 정규 수업 대신 진행해요.' : '', x.note].filter(Boolean).join('\n'))}</div></div>`).join('')}</div>` : ''}
    <div class="hint">쉬는 날과 보충 일정이 바뀌면 이 화면도 함께 바뀌어요.</div>
  </div>`;
}

// 서버에서 못 받았을 때 — 학생 정보의 등원 요일만
function fallbackData(stu) {
  const arr = Array.isArray(stu.days) ? stu.days : String(stu.days || '').split(/[\s,·/]+/);
  const has = new Set(arr.flatMap((x) => String(x).trim().split('')));
  const today = kstToday(), regular = {};
  WEEK.forEach((d) => { if (has.has(d)) regular[d] = []; });
  return { fallback: true, today, from: today, to: today, teacherName: stu.teacherName || '', regular, specials: [], makeups: [], offs: {} };
}

export function createMyTimetable({ app, getStudent, onChange }) {
  if (!document.getElementById('mtt-css')) { const st = document.createElement('style'); st.id = 'mtt-css'; st.textContent = CSS; document.head.appendChild(st); }
  let data = null, week = '', busy = false, seq = 0;
  async function load() {
    const stu = getStudent(), my = ++seq;
    busy = true;
    let res;
    try { res = (await httpsCallable(getFunctions(app, 'asia-northeast3'), 'myTimetable')({ studentId: stu.id })).data; }
    catch (e) { console.warn('[시간표]', e.message); res = fallbackData(stu); }
    if (my !== seq) return;   // 받는 사이에 다른 아이로 바뀜
    data = res; busy = false;
    if (!week || week < mondayOf(data.from) || week > mondayOf(data.to)) week = mondayOf(data.today);
    onChange();
  }
  const api = {
    html() {
      if (!data) { if (!busy) load(); return '<div class="mtt"><div class="bx"><div class="no" style="text-align:center;padding:24px 0;">시간표를 불러오는 중…</div></div></div>'; }
      return weekHtml(data, week);
    },
    reset() { seq++; data = null; week = ''; busy = false; },
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-mtt]');
    if (!b || !data) return;
    if (b.dataset.mtt === 'reload') api.reset();
    else week = addDays(week, b.dataset.mtt === 'next' ? 7 : -7);
    onChange();
  });
  return api;
}
