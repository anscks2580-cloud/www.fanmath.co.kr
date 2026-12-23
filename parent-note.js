/* ═══════════════════════════════════════════════════════════
   학부모 개별 안내 (2026.12.23) — 선생님 페이지 · 관리자 페이지 공용
   - 학생 한 명의 학부모님께 짧은 안내를 써서 앱 알림으로 「바로」 보냄 (예: 컨디션이 좋지 않아 일찍 귀가)
   - 학년 구분 없음 (고등부 포함). 선생님은 담당 학생만, 관리자는 평촌관 · 산본관을 골라서
   - 기록: parentNotes/{id} = { studentId, studentName, branch, grade, classGroup, teacherUid, teacherName,
            authorUid, authorName, authorRole:'teacher'|'admin', text, createdAt, readByParent, readAt?, pushRes? }
       · 알림은 서버 parentNote.js 가 보내고 결과를 pushRes 에 적음: ok 보냄 / none 앱 알림 없음 / fail 실패
       · 학부모 앱 「공지」 탭 맨 위 「우리 아이 안내」에서 다시 볼 수 있음 (그 아이 학부모만)
   쓰는 법: initParentNote('teacher' | 'admin') → #pnRoot 안에 그림
   ═══════════════════════════════════════════════════════════ */
import { getApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, doc, getDoc, getDocs, addDoc, deleteDoc, collection, query, where, orderBy, limit, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
const db = getFirestore(getApp(), (() => { try { return localStorage.getItem('fmDemo') === '1' ? 'demo' : '(default)'; } catch (e) { return '(default)'; } })());
const auth = getAuth(getApp());
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ko = (a, b) => String(a || '').localeCompare(String(b || ''), 'ko', { numeric: true });
const MAX = 300;
let mode = 'teacher', me = null, students = [], notes = [], branch = '평촌관', q = '', sel = null, app = '', busy = false, stop = null;

// 「배유진」 → 「유진이」 (받침이 있으면 '이'를 붙임. 동명이인 표시 숫자 · 영문은 뺌)
function callName(name) {
  const n = String(name || '').replace(/[^가-힣]/g, '');
  const g = n.length >= 3 ? n.slice(n.length >= 4 && /^(남궁|황보|제갈|사공|선우|독고)/.test(n) ? 2 : 1) : n.length === 2 ? n.slice(1) : n;
  if (!g) return String(name || '');
  return (g.charCodeAt(g.length - 1) - 0xAC00) % 28 ? g + '이' : g;
}
function nowTime() {
  const k = new Date(Date.now() + 9 * 3600e3), h = k.getUTCHours(), m = k.getUTCMinutes();
  return `${h % 12 || 12}시${m ? ' ' + m + '분' : ''}`;
}
const QUICK = [
  ['컨디션 · 일찍 귀가', (n) => `${n} 오늘 컨디션이 좋지 않아 클리닉 하지 않고 ${nowTime()}에 귀가했습니다.`],
  ['일찍 귀가', (n) => `${n} 오늘 개인 사정으로 ${nowTime()}에 먼저 귀가했습니다.`],
  ['늦게 귀가', (n) => `${n} 오늘 남은 공부를 마무리하고 평소보다 조금 늦게 귀가할 예정입니다.`],
  ['칭찬', (n) => `${n} 오늘 수업에 집중해서 잘 따라왔습니다. 가정에서도 칭찬 부탁드립니다.`],
];
const when = (t) => { const d = t && t.toDate ? t.toDate() : null; return d ? `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '방금'; };
const brColor = (b) => (b === '산본관' ? '#C99A0A' : '#5B3FA6');
const line = (s) => [s.branch, s.grade, s.classGroup].filter(Boolean).join(' · ');

const CSS = `
.pn-grid{display:grid;grid-template-columns:minmax(240px,340px) 1fr;gap:18px;align-items:start;}
@media (max-width:820px){.pn-grid{grid-template-columns:1fr;}.pn-list{max-height:220px !important;}}
.pn-in{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid rgba(30,24,56,.15);border-radius:8px;font-family:inherit;font-size:14px;background:#fff;color:#1E1838;outline:none;}
.pn-in:focus{border-color:#5B3FA6;}
.pn-list{max-height:430px;overflow-y:auto;border:1px solid rgba(30,24,56,.1);border-radius:8px;margin-top:8px;background:#fff;}
.pn-s{display:flex;width:100%;gap:8px;align-items:center;padding:9px 12px;border:0;border-bottom:1px solid rgba(30,24,56,.06);background:none;font-family:inherit;font-size:14px;text-align:left;cursor:pointer;color:#1E1838;}
.pn-s:hover{background:rgba(91,63,166,.05);} .pn-s.on{background:rgba(91,63,166,.12);}
.pn-s small{color:#8A84A0;font-size:12px;margin-left:auto;white-space:nowrap;}
.pn-br,.pn-q{border:1px solid rgba(30,24,56,.15);background:#fff;border-radius:8px;padding:7px 12px;font-family:inherit;font-size:13px;cursor:pointer;color:#1E1838;}
.pn-br.on{background:#5B3FA6;color:#fff;border-color:#5B3FA6;font-weight:700;} .pn-br.sb.on{background:#C99A0A;border-color:#C99A0A;}
.pn-send{width:100%;margin-top:10px;padding:13px;border:0;border-radius:8px;background:#5B3FA6;color:#fff;font-family:inherit;font-size:15px;font-weight:700;cursor:pointer;} .pn-send:disabled{opacity:.45;cursor:default;}
.pn-pv{margin-top:12px;padding:12px 14px;border-radius:12px;background:rgba(30,24,56,.05);font-size:13.5px;line-height:1.6;color:#1E1838;white-space:pre-wrap;word-break:break-word;}
.pn-n{border:1px solid rgba(30,24,56,.1);border-radius:10px;padding:11px 14px;margin-bottom:8px;font-size:13.5px;color:#1E1838;background:#fff;}
.pn-n .h{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:12px;color:#8A84A0;margin-bottom:5px;} .pn-n .h b{font-size:14px;color:#1E1838;}
.pn-n .x{margin-left:auto;border:0;background:none;color:#D64545;font-family:inherit;font-size:12px;cursor:pointer;}
.pn-n .t{white-space:pre-wrap;word-break:break-word;line-height:1.6;}`;

function shell() {
  const root = $('pnRoot'); if (!root) return;
  if (!$('pnCss')) { const st = document.createElement('style'); st.id = 'pnCss'; st.textContent = CSS; document.head.appendChild(st); }
  root.innerHTML = `
    <div style="font-size:13px;color:#6B6580;line-height:1.7;margin-bottom:14px;">학생 한 명의 학부모님께 앱 알림이 <b>바로</b> 갑니다. 보낸 글은 그 학생 학부모님만 학부모 앱 「공지」 맨 위에서 다시 볼 수 있습니다.</div>
    ${mode === 'admin' ? `<div style="display:flex;gap:6px;margin-bottom:12px;">${['평촌관', '산본관'].map((b) => `<button type="button" class="pn-br${b === '산본관' ? ' sb' : ''}" data-br="${b}">${b}</button>`).join('')}</div>` : ''}
    <div class="pn-grid">
      <div><input class="pn-in" id="pnQ" placeholder="학생 이름 · 반 · 학년 검색" autocomplete="off"><div class="pn-list" id="pnList"></div></div>
      <div id="pnForm"></div>
    </div>
    <div style="font-size:14px;font-weight:700;margin:22px 0 10px;color:#1E1838;" id="pnLogT">보낸 안내</div>
    <div id="pnLog"></div>`;
  $('pnQ').value = q;
  $('pnQ').addEventListener('input', (e) => { q = e.target.value; drawList(); });
  root.querySelectorAll('[data-br]').forEach((b) => b.addEventListener('click', () => { if (branch === b.dataset.br) return; branch = b.dataset.br; sel = null; drawAll(); }));
  $('pnList').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) pick(b.dataset.id); });
  $('pnLog').addEventListener('click', (e) => { const b = e.target.closest('[data-del]'); if (b) del(b.dataset.del); });
}
function drawAll() {
  document.querySelectorAll('#pnRoot [data-br]').forEach((b) => b.classList.toggle('on', b.dataset.br === branch));
  drawList(); drawForm(); drawLog();
}
const mine = () => students.filter((s) => mode !== 'admin' || s.branch === branch);
function drawList() {
  const el = $('pnList'); if (!el) return;
  const k = q.replace(/\s+/g, '').toLowerCase();
  const list = mine().filter((s) => !k || `${s.name}${s.grade}${s.classGroup}${s.teacherName}`.replace(/\s+/g, '').toLowerCase().includes(k));
  el.innerHTML = list.length ? list.map((s) => `<button type="button" class="pn-s${sel && sel.id === s.id ? ' on' : ''}" data-id="${esc(s.id)}"><b>${esc(s.name)}</b><small>${esc((mode === 'admin' ? [s.classGroup || s.grade, s.teacherName] : [s.branch, s.classGroup || s.grade]).filter(Boolean).join(' · '))}</small></button>`).join('')
    : '<div style="padding:14px;font-size:13px;color:#8A84A0;">해당하는 학생이 없습니다.</div>';
}
async function pick(id) {
  sel = students.find((s) => s.id === id) || null; app = ''; drawList(); drawForm();
  if (!sel) return;
  // 학부모 앱 알림이 켜져 있는지 미리 확인 (형제 계정으로만 연결된 경우는 여기서 안 잡힐 수 있어 「확인 안 됨」으로만 표시)
  let on = !!sel.parentFcmToken;
  const has = (x) => !!(x && (x.fcmToken || (Array.isArray(x.fcmTokens) && x.fcmTokens.some(Boolean))));
  try { (await getDocs(query(collection(db, 'parents'), where('studentId', '==', id)))).forEach((d) => { if (has(d.data())) on = true; }); } catch (e) {}
  if (!on) for (const p of [sel.parentUid, ...(Array.isArray(sel.parentUids) ? sel.parentUids : [])].filter(Boolean)) { try { const d = await getDoc(doc(db, 'parents', p)); if (d.exists() && has(d.data())) on = true; } catch (e) {} }
  if (sel && sel.id === id) { app = on ? 'on' : 'off'; const a = $('pnApp'); if (a) a.innerHTML = appHtml(); }
}
const appHtml = () => app === 'on' ? '<span style="color:#2E9E5B;font-weight:700;">학부모 앱 알림 켜짐</span>'
  : app === 'off' ? '<span style="color:#C8541F;font-weight:700;">학부모 앱 알림이 확인되지 않음</span> — 앱이 없으면 알림이 가지 않습니다. 급하면 전화로 알려 주세요.'
    : '<span style="color:#8A84A0;">학부모 앱 확인 중…</span>';
function drawForm() {
  const el = $('pnForm'); if (!el) return;
  if (!sel) { el.innerHTML = '<div style="padding:40px 14px;text-align:center;color:#8A84A0;font-size:14px;border:1px dashed rgba(30,24,56,.15);border-radius:10px;">학생을 골라 주세요.</div>'; return; }
  el.innerHTML = `
    <div style="font-size:16px;font-weight:700;color:#1E1838;">${esc(sel.name)} 학부모님께 <span style="font-size:12.5px;font-weight:600;color:${brColor(sel.branch)};margin-left:4px;">${esc(line(sel))}</span></div>
    <div id="pnApp" style="font-size:12.5px;margin:5px 0 10px;">${appHtml()}</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">${QUICK.map((x, i) => `<button type="button" class="pn-q" data-q="${i}">${x[0]}</button>`).join('')}</div>
    <textarea class="pn-in" id="pnText" rows="4" maxlength="${MAX}" placeholder="위 문구를 누르거나 직접 써 주세요. 시간은 지금 시각으로 들어가니 확인해 주세요." style="resize:vertical;line-height:1.6;"></textarea>
    <div class="pn-pv" id="pnPv"></div>
    <button type="button" class="pn-send" id="pnSend" disabled>앱 알림으로 보내기</button>
    <div id="pnMsg" style="font-size:13px;margin-top:8px;"></div>`;
  const ta = $('pnText');
  const pv = () => { const t = ta.value.trim(); $('pnPv').innerHTML = `<b>${esc(title())}</b>\n${t ? esc(t) : '<span style="color:#8A84A0;">알림에 보일 글</span>'}`; $('pnSend').disabled = !t || busy; };
  ta.addEventListener('input', pv); pv();
  el.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => { ta.value = QUICK[+b.dataset.q][1](callName(sel.name)); pv(); ta.focus(); }));
  $('pnSend').addEventListener('click', send);
}
const title = () => `${sel.name} 학생 안내 — ${mode === 'admin' ? `송우찬수학학원 ${sel.branch || ''}`.trim() : `${me.name} 선생님`}`;
function msg(t, c) { const el = $('pnMsg'); if (el) { el.style.color = c || '#2E9E5B'; el.textContent = t; } }
async function send() {
  const s = sel, text = $('pnText').value.trim();
  if (!s || !text || busy) return;
  if (!confirm(`${s.name} (${line(s)}) 학부모님께 바로 보낼까요?\n\n${text}`)) return;
  busy = true; $('pnSend').disabled = true; msg('보내는 중…', '#8A84A0');
  try {
    await addDoc(collection(db, 'parentNotes'), {
      studentId: s.id, studentName: s.name || '', branch: s.branch || '', grade: s.grade || '', classGroup: s.classGroup || '',
      teacherUid: mode === 'admin' ? (s.teacherUid || '') : me.uid, teacherName: mode === 'admin' ? (s.teacherName || '') : me.name,
      authorUid: me.uid, authorName: me.name, authorRole: mode, text, createdAt: serverTimestamp(), readByParent: false,
    });
    busy = false;
    if (sel && sel.id === s.id) { drawForm(); msg('올렸습니다. 알림이 갔는지는 아래 「보낸 안내」에 표시됩니다.'); }
  } catch (e) { busy = false; if ($('pnSend')) $('pnSend').disabled = false; msg('보내지 못했습니다: ' + e.message, '#D64545'); }
}
async function del(id) {
  const n = notes.find((x) => x.id === id); if (!n) return;
  if (!confirm(`${n.studentName} 학생 안내를 지울까요?\n학부모 앱에서 사라집니다. 이미 간 알림은 되돌릴 수 없습니다.`)) return;
  try { await deleteDoc(doc(db, 'parentNotes', id)); } catch (e) { alert('지우지 못했습니다: ' + e.message); }
}
function resHtml(n) {
  if (n.readByParent) return `<span style="color:#2E9E5B;font-weight:700;">학부모 확인함${n.readAt ? ' ' + when(n.readAt) : ''}</span>`;
  if (n.pushRes === 'ok') return '<span style="color:#5B3FA6;font-weight:700;">알림 보냄</span>';
  if (n.pushRes === 'none') return '<span style="color:#C8541F;font-weight:700;">앱 알림 없음 — 전화로 알려 주세요</span>';
  if (n.pushRes) return '<span style="color:#D64545;font-weight:700;">알림 실패 — 전화로 알려 주세요</span>';
  return '<span>알림 보내는 중…</span>';
}
function drawLog() {
  const el = $('pnLog'); if (!el) return;
  const list = notes.filter((n) => mode !== 'admin' || n.branch === branch).slice(0, 50);
  $('pnLogT').textContent = `보낸 안내${mode === 'admin' ? ' — ' + branch : ''} (최근 ${list.length}건)`;
  el.innerHTML = list.length ? list.map((n) => `<div class="pn-n"><div class="h"><b>${esc(n.studentName)}</b><span>${esc([n.branch, n.classGroup || n.grade].filter(Boolean).join(' · '))}</span><span>${when(n.createdAt)}</span>${n.authorRole === 'admin' ? '<span>관리부</span>' : mode === 'admin' ? `<span>${esc(n.authorName)} 선생님</span>` : ''}${resHtml(n)}${mode === 'admin' || n.authorUid === me.uid ? `<button type="button" class="x" data-del="${esc(n.id)}">지우기</button>` : ''}</div><div class="t">${esc(n.text)}</div></div>`).join('')
    : '<div style="font-size:13px;color:#8A84A0;">아직 보낸 안내가 없습니다.</div>';
}
window.initParentNote = async function (m) {
  mode = m === 'admin' ? 'admin' : 'teacher';
  const u = auth.currentUser; if (!u || !$('pnRoot')) return;
  if (!$('pnList')) shell();
  try {
    if (!me || me.uid !== u.uid) { const d = await getDoc(doc(db, mode === 'admin' ? 'admins' : 'teachers', u.uid)); me = { uid: u.uid, name: (d.exists() && d.data().name) || '' }; }
    const sn = await getDocs(mode === 'admin' ? collection(db, 'students') : query(collection(db, 'students'), where('teacherUid', '==', u.uid)));
    students = []; sn.forEach((d) => { const s = d.data(); if (s.status !== '퇴원' && s.name) students.push({ ...s, id: d.id }); });
    students.sort((a, b) => ko(a.classGroup || '힣', b.classGroup || '힣') || ko(a.name, b.name));
    if (stop) stop();
    const nq = mode === 'admin' ? query(collection(db, 'parentNotes'), orderBy('createdAt', 'desc'), limit(150)) : query(collection(db, 'parentNotes'), where('teacherUid', '==', u.uid));
    stop = onSnapshot(nq, (qs) => {
      notes = []; qs.forEach((d) => notes.push({ id: d.id, ...d.data() }));
      const sec = (n) => (n.createdAt && n.createdAt.seconds) || 9e12;
      notes.sort((a, b) => sec(b) - sec(a)); drawLog();
    }, (e) => { const el = $('pnLog'); if (el) el.textContent = '기록을 불러오지 못했습니다: ' + e.message; });
    drawAll();
  } catch (e) { $('pnForm').innerHTML = `<div style="color:#D64545;font-size:13px;">불러오지 못했습니다: ${esc(e.message)}</div>`; }
};
