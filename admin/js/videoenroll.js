'use strict';
/* ═══════════════════════════════════════════════════════════
   영상 수강신청 (관리부) — 2026.12.30
   - 보충강의를 뺀 영상강의는 학생이 수강신청을 해야 볼 수 있음 (video-enroll.js)
   - 이상 신청 · 이상 시청이 기준을 넘으면 서버 함수 videoEnrollCheck 가 videoAlerts 를 만들고 관리부 앱으로 알림
     → 여기서 왜 알림이 왔는지(기준 · 횟수 · 이유가 된 기록)를 보고 「확인 완료」
   - 평촌관 · 산본관 따로. 학생별 신청 현황(videoEnrolls), 알림 기준(settings/videoEnroll)
   (모든 파일은 같은 전역 범위를 공유합니다 — admin/js/00-firebase.js)
   ═══════════════════════════════════════════════════════════ */
const VEN_RULE = {
  many: { t: '하루에 여러 강좌를 신청함', s: '하루에 신청한 강좌 수', u: '개', d: 3 },
  redo: { t: '같은 강좌를 취소하고 다시 신청함', s: '같은 강좌를 다시 신청한 횟수 (일주일)', u: '번', d: 2 },
  hop: { t: '하루에 여러 강좌를 옮겨 다니며 봄', s: '하루에 본 강좌 수', u: '개', d: 4 },
  skim: { t: '강의를 잠깐만 보고 넘기는 일이 반복됨', s: '하루에 2분도 안 보고 닫은 강의 수', u: '개', d: 4 },
};
let venBr = '전체', venAl = [], venEn = [], venLim = {}, venOpen = '', venLogs = {}, venMemo = {}, venOld = false, venQ = '', venMsg = '', venCss = false;
const venE = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const venBranch = (b) => (String(b || '').includes('산본') ? '산본관' : '평촌관');
const venMs = (t, ms) => (ms || (t && t.toMillis ? t.toMillis() : 0));
const venAt = (n) => { if (!n) return '-'; const d = new Date(n), p = (x) => String(x).padStart(2, '0'); return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const venTag = (b) => `<b style="color:${b === '산본관' ? '#8A6400' : '#5B3FA6'};">${b}</b>`;

window.initVideoEnrollTab = async function () {
  const box = document.getElementById('venBody'); if (!box) return;
  if (!venCss) {
    venCss = true; const s = document.createElement('style');
    s.textContent = `#venBody *{box-sizing:border-box}#venBody .okb{margin-top:8px;border:0;border-radius:4px;background:#5B3FA6;color:#fff;font:inherit;font-size:13.5px;font-weight:700;min-height:40px;padding:0 18px;cursor:pointer}#venBody .al{border:1px solid rgba(30,24,56,.14);border-radius:4px;margin-bottom:7px}#venBody .al>button{display:grid;grid-template-columns:58px minmax(120px,auto) minmax(0,1fr) auto auto;gap:3px 14px;align-items:center;width:100%;min-height:46px;text-align:left;border:0;background:#fff;color:inherit;font:inherit;font-size:13.5px;padding:9px 12px;cursor:pointer}#venBody .al.o{border-color:#5B3FA6}#venBody .al.o>button{background:#EEE9F8}
#venBody .st{font-weight:800;font-size:12.5px;padding:3px 9px;border-radius:4px;color:#B8361A;background:#FCEAE4}#venBody .st.k{color:#23784A;background:#E3F3EA}
#venBody .dt{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:20px;padding:14px;border-top:1px solid rgba(30,24,56,.12);font-size:13.5px}#venBody .why{background:#FCEAE4;border-radius:4px;padding:10px 13px;line-height:1.6;margin-bottom:12px}#venBody .why b{display:block;color:#B8361A}
#venBody h4{font-size:13.5px;margin:0 0 5px}#venBody .tl{list-style:none;margin:0 0 14px;padding:0;max-height:420px;overflow:auto}#venBody .tl li{display:grid;grid-template-columns:82px 1fr;gap:8px;padding:6px 4px;border-bottom:1px solid rgba(30,24,56,.09);line-height:1.5}#venBody .tl time{color:var(--muted)}#venBody .tl .hot{background:#FFF4CC}
#venBody textarea,#venBody input{width:100%;border:1px solid rgba(30,24,56,.25);border-radius:4px;padding:8px 10px;font:inherit;font-size:14px;background:#fff;color:inherit}
#venBody table{width:100%;border-collapse:collapse;font-size:13.5px}#venBody th,#venBody td{text-align:left;vertical-align:top;padding:8px;border-bottom:1px solid rgba(30,24,56,.1)}#venBody th{background:#EEE9F8;font-size:12.5px}
#venBody .cr{display:flex;align-items:center;gap:10px;padding:7px 0;border-top:1px solid rgba(30,24,56,.1);font-size:13.5px}#venBody .cr span{flex:1}#venBody .cr b{min-width:46px;text-align:center}#venBody .cr button{width:38px;height:38px;border:1px solid rgba(30,24,56,.25);border-radius:4px;background:#fff;font-size:17px;cursor:pointer;color:inherit}
@media(max-width:760px){#venBody .al>button{grid-template-columns:auto 1fr auto}#venBody .al .rs{grid-column:1/-1;grid-row:2}#venBody .al .tm{display:none}#venBody .dt{grid-template-columns:minmax(0,1fr)}#venBody thead{display:none}#venBody tr{display:block;border-bottom:1px solid rgba(30,24,56,.14);padding:7px 0}#venBody td{display:block;border:0;padding:2px 4px}}`;
    document.head.appendChild(s);
  }
  if (!venAl.length && !venEn.length) box.innerHTML = '<div class="card" style="color:var(--muted);text-align:center;">불러오는 중…</div>';
  try {
    if (!studentsCache.length) await loadStudents();
    const [a, e, c] = await Promise.all([getDocs(collection(db, 'videoAlerts')), getDocs(collection(db, 'videoEnrolls')), getDoc(doc(db, 'settings', 'videoEnroll'))]);
    venAl = a.docs.map((d) => ({ id: d.id, ...d.data() })); venEn = e.docs.map((d) => ({ id: d.id, ...d.data() }));
    venLim = c.exists() ? c.data() : {}; venLogs = {}; venMsg = '';
    if (venOpen) venLoadLogs(venOpen);
  } catch (e) { box.innerHTML = `<div class="card" style="color:#B8361A;">불러오지 못했습니다: ${venE(e.message)}</div>`; return; }
  venRender();
};
const venLimit = (k) => Math.max(2, Number(venLim[k]) || VEN_RULE[k].d);
async function venLoadLogs(id) {
  const a = venAl.find((x) => x.id === id); if (!a || venLogs[a.studentUid]) return;
  try { const s = await getDocs(query(collection(db, 'videoEnrollLogs'), where('studentUid', '==', a.studentUid))); venLogs[a.studentUid] = s.docs.map((d) => d.data()).sort((x, y) => venMs(y.at, y.ms) - venMs(x.at, x.ms)); }
  catch (e) { venLogs[a.studentUid] = { err: e.message }; }
  venRender();
}
// 알림의 이유가 된 기록인지 (서버 videoEnroll.js countUp 과 같은 기준)
function venHot(a, x, logs) {
  if (a.rule === 'many') return x.kind === 'en' && x.ymd === a.ymd;
  if (a.rule === 'hop') return x.kind === 'watch' && x.ymd === a.ymd;
  if (a.rule === 'skim') return x.kind === 'watch' && x.ymd === a.ymd && !x.done && (x.sec || 0) < 120;
  const from = new Date(new Date(a.ymd + 'T00:00:00Z').getTime() - 6 * 864e5).toISOString().slice(0, 10);
  return x.kind !== 'watch' && x.ymd >= from && x.ymd <= a.ymd && logs.filter((l) => l.kind === 'off' && l.key === x.key && l.ymd >= from && l.ymd <= a.ymd).length >= 2;
}
const venSec = (n) => (n >= 60 ? `${Math.floor(n / 60)}분 ${n % 60 ? `${n % 60}초` : ''}`.trim() : `${n || 0}초`);
function venLine(a, x, logs) {
  const w = x.kind === 'en' ? '<b>수강신청</b>' : x.kind === 'off' ? '<b>수강 취소</b>' : `<b>${venSec(x.sec)} 시청</b>`;
  return `<li class="${venHot(a, x, logs) ? 'hot' : ''}"><time>${venAt(venMs(x.at, x.ms))}</time><span>${w} ${venE(x.label || x.key)}${x.videoTitle ? `<br>${venE(x.videoTitle)}${x.done ? ' (이미 완강한 강의)' : ''}` : ''}</span></li>`;
}
const venCourses = (uid) => { const e = venEn.find((x) => x.id === uid); return Object.entries((e && e.courses) || {}).map(([k, v]) => ({ t: v.label || k, at: venMs(v.at) })).sort((a, b) => b.at - a.at); };
function venDetail(a) {
  const L = venLogs[a.studentUid], r = VEN_RULE[a.rule] || {}, cs = venCourses(a.studentUid);
  return `<div class="dt"><div><div class="why"><b>알림이 온 이유</b>${r.t}<br>${r.s} ${a.n}${r.u} (알림 기준 ${a.lim}${r.u})</div>
    <h4>지금 신청 중인 강좌 ${cs.length}개</h4><ul class="tl">${cs.map((c) => `<li><time>${venAt(c.at)}</time><span>${venE(c.t)}</span></li>`).join('') || '<li><span>없음</span></li>'}</ul>
    ${a.status === 'ok' ? `<div>확인 메모: ${venE(a.memo) || '없음'}<br><span style="color:var(--muted);">${venE(a.okBy || '')} ${venAt(venMs(a.okAt))} 확인</span></div>`
      : `<h4>확인 메모</h4><textarea rows="2" maxlength="300" aria-label="확인 메모" oninput="venMemoSet('${a.id}',this.value)" placeholder="예: 학생과 통화, 필요한 강좌만 남기기로 함">${venE(venMemo[a.id])}</textarea><button type="button" class="okb" onclick="venOk('${a.id}',this)">확인 완료</button>`}</div>
    <div><h4>신청과 시청 기록 (노란 줄이 이유가 된 기록)</h4>${!L ? '불러오는 중…' : L.err ? `불러오지 못했습니다: ${venE(L.err)}` : `<ul class="tl">${L.slice(0, 150).map((x) => venLine(a, x, L)).join('') || '<li><span>기록 없음</span></li>'}</ul>`}</div></div>`;
}
function venRender() {
  const box = document.getElementById('venBody'); if (!box) return;
  const okb = (b) => venBr === '전체' || venBranch(b) === venBr;
  const wait = venAl.filter((a) => a.status !== 'ok'), mine = venAl.filter((a) => okb(a.branch) && (venOld || a.status !== 'ok' || a.id === venOpen));
  mine.sort((a, b) => (a.status === 'ok') - (b.status === 'ok') || venMs(b.updatedAt) - venMs(a.updatedAt));
  if (typeof window.adminSetBadge === 'function') window.adminSetBadge('videoenroll', wait.length);
  const live = studentsCache.filter((s) => s.status !== '퇴원' && okb(s.branch) && !/^(reviewer|심사용)$/i.test(String(s.name || '').trim()));
  box.innerHTML = `<div class="card"><h3>영상강의 이상 알림 <span style="font-size:12px;color:var(--muted);font-weight:400;">알림을 누르면 왜 왔는지와 그동안의 기록이 나옵니다</span></h3>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">${['전체', '평촌관', '산본관'].map((b) => `<button type="button" class="notice-target-btn${venBr === b ? ' active' : ''}" aria-pressed="${venBr === b}" onclick="venSetBr('${b}')">${b} ${wait.filter((a) => b === '전체' || venBranch(a.branch) === b).length}</button>`).join('')}
      <button type="button" class="btn btn-secondary btn-sm" style="margin-left:auto;" onclick="venOldToggle()">${venOld ? '확인 전만 보기' : '확인한 것도 보기'}</button><button type="button" class="btn btn-secondary btn-sm" onclick="initVideoEnrollTab()">새로 고침</button></div>
    ${venMsg ? `<div role="status" style="color:#B8361A;font-weight:700;margin-bottom:10px;">${venE(venMsg)}</div>` : ''}
    ${mine.map((a) => { const o = venOpen === a.id, r = VEN_RULE[a.rule] || {}; return `<div class="al ${o ? 'o' : ''}"><button type="button" aria-expanded="${o}" onclick="venToggle('${a.id}')">${venTag(venBranch(a.branch))}<b>${venE(a.studentName)} ${venE(a.classGroup || a.grade)}</b><span class="rs">${r.t} (${a.n}${r.u})</span><span class="tm" style="color:var(--muted);">${venAt(venMs(a.updatedAt))}</span><span class="st ${a.status === 'ok' ? 'k' : ''}">${a.status === 'ok' ? '확인 완료' : '확인 전'}</span></button>${o ? venDetail(a) : ''}</div>`; }).join('') || '<div style="color:var(--muted);text-align:center;padding:18px;">확인할 알림이 없습니다.</div>'}</div>
  <div class="card"><h3>수강신청 현황 <span style="font-size:12px;color:var(--muted);font-weight:400;">${venBr === '전체' ? '평촌관 · 산본관' : venBr} 신청한 학생 ${live.filter((s) => venCourses(s.id).length).length}명</span></h3>
    <input type="search" id="venSearch" aria-label="학생 이름이나 반 찾기" placeholder="학생 이름이나 반으로 찾기" value="${venE(venQ)}" oninput="venFind(this.value)" style="max-width:280px;margin-bottom:10px;"><div id="venList">${venListHtml(live)}</div></div>
  <div class="card"><h3>알림 기준 <span style="font-size:12px;color:var(--muted);font-weight:400;">이 수 이상이면 관리부 앱으로 알림이 갑니다. 보충강의는 세지 않습니다</span></h3>
    ${Object.entries(VEN_RULE).map(([k, r]) => `<div class="cr"><span>${r.s}</span><button type="button" aria-label="${r.s} 줄이기" onclick="venSetLim('${k}',-1)">−</button><b>${venLimit(k)}${r.u}</b><button type="button" aria-label="${r.s} 늘리기" onclick="venSetLim('${k}',1)">+</button></div>`).join('')}</div>`;
}
function venListHtml(live) {
  const q = venQ.replace(/\s+/g, ''), rows = live.map((s) => ({ s, c: venCourses(s.id) })).filter((x) => x.c.length && (!q || (String(x.s.name) + String(x.s.classGroup || '')).replace(/\s+/g, '').includes(q)))
    .sort((a, b) => venBranch(b.s.branch).localeCompare(venBranch(a.s.branch), 'ko') || String(a.s.classGroup || '').localeCompare(String(b.s.classGroup || ''), 'ko') || String(a.s.name).localeCompare(String(b.s.name), 'ko'));
  return rows.length ? `<table><thead><tr><th>관</th><th>반</th><th>학생</th><th>신청한 강좌</th></tr></thead><tbody>${rows.map(({ s, c }) => `<tr><td>${venTag(venBranch(s.branch))}</td><td>${venE(s.classGroup || '-')}</td><td><b>${venE(s.name)}</b></td><td>${c.map((x) => `${venE(x.t)} <span style="color:var(--muted);">${venAt(x.at)}</span>`).join('<br>')}</td></tr>`).join('')}</tbody></table>` : '<div style="color:var(--muted);padding:10px 0;">아직 신청한 학생이 없습니다.</div>';
}
window.venSetBr = (b) => { venBr = b; venOpen = ''; venRender(); };
window.venOldToggle = () => { venOld = !venOld; venRender(); };
window.venToggle = (id) => { venOpen = venOpen === id ? '' : id; venRender(); if (venOpen) venLoadLogs(id); };
window.venMemoSet = (id, v) => { venMemo[id] = v; };
window.venFind = (v) => { venQ = v; document.getElementById('venList').innerHTML = venListHtml(studentsCache.filter((s) => s.status !== '퇴원' && (venBr === '전체' || venBranch(s.branch) === venBr) && !/^(reviewer|심사용)$/i.test(String(s.name || '').trim()))); };
window.venOk = async (id, b) => {
  b.disabled = true; venMsg = '';
  const u = { status: 'ok', memo: String(venMemo[id] || '').trim().slice(0, 300), okBy: String((window.currentAdmin || {}).name || (window.currentAdmin || {}).email || ''), okAt: Timestamp.now() };
  try { await updateDoc(doc(db, 'videoAlerts', id), u); Object.assign(venAl.find((x) => x.id === id), u); } catch (e) { venMsg = '저장하지 못했습니다: ' + e.message; }
  venRender();
};
window.venSetLim = async (k, n) => {
  const v = Math.min(20, Math.max(2, venLimit(k) + n)); if (v === venLimit(k)) return;
  const old = venLim[k]; venLim = { ...venLim, [k]: v }; venMsg = ''; venRender();
  try { await setDoc(doc(db, 'settings', 'videoEnroll'), { [k]: v }, { merge: true }); } catch (e) { venLim[k] = old; venMsg = '기준을 저장하지 못했습니다: ' + e.message; venRender(); }
};
