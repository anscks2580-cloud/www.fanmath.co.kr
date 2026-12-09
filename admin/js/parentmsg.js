'use strict';
/* ═══════════════════════════════════════════════════════════
   학부모 발송 (관리부) — 숙제 · 출결 · 주간성취도 · 월말보고서를 학부모에게
   - 받는 방법은 학생마다 자동으로 정해짐
       앱 알림 켠 학부모 → 앱 알림 (이미 자동으로 감 → 기본은 다시 안 보냄)
       그 외 → 카톡(알림톡), 카톡을 못 받으면 같은 내용이 문자로 자동 대체
       「문자만」으로 지정한 학생 → 지정 번호로 문자
       「보내지 않음」 → 제외
   - 실제 발송은 서버 함수 msgSend (솔라피) / 등원·하원은 서버가 자동(msgOnAttendance)
   - 미등원 · 지각 알림은 「학생 출결」 메뉴와 선생님 페이지에서 (msg-alert.js · 서버 msgAlert)
   - 설정: msgConfig/main · msgConfig/secret   기록: msgLogs (건마다 cost = 보낸 시점 원가)
   - 평촌관 · 산본관은 항상 따로 (관 선택 후 그 관 학생만)
   모든 파일은 같은 전역 범위를 공유합니다 (db, studentsCache, httpsCallable 등)
   ═══════════════════════════════════════════════════════════ */
let pmBranch = '평촌관';
let pmType = 'hw';
let pmRows = [];           // 현재 목록 [{s, route, vars, preview, key, logged}]
let pmParents = {};        // parentUid → parents 문서
let pmCfg = {};            // msgConfig/main
let pmSecretSet = false;
let pmInited = false;

const PM_TYPES = {
  hw:      { label: '숙제',        icon: '📒' },
  att:     { label: '출결',        icon: '✅' },
  weekly:  { label: '주간성취도',  icon: '📊' },
  monthly: { label: '월말보고서',  icon: '📝' },
  clinic:  { label: '토요클리닉',  icon: '🏫' },
};
// 서버(messaging.js)의 템플릿과 같은 글 — 미리보기·카카오 등록 안내용
const PM_TPL = {
  hw:      '[송우찬수학학원 #{관}] 숙제 안내\n\n#{학생} 학생의 #{날짜} 숙제입니다.\n\n#{숙제}\n\n지난 숙제와 출결은 학부모 페이지에서 확인하실 수 있습니다.',
  att:     '[송우찬수학학원 #{관}] 출결 안내\n\n#{학생} 학생의 #{날짜} 출결입니다.\n\n#{출결}\n\n자세한 출결 기록은 학부모 페이지에서 확인하실 수 있습니다.',
  clinic:  '[송우찬수학학원 토요클리닉 안내]\n#{학생} 학생의 #{날짜} 추가 클리닉 일정 안내드립니다.\n\n시간 : #{시간}\n\n지참 교재 : #{교재}\n\n클리닉 내용 : #{내용}\n\n토요 추가 클리닉은 학생별 학습 상황에 따라 종료 시간이 결정됩니다. 기타 문의 사항 있으신 경우 학원으로 연락 주시면 상세히 안내해 드리겠습니다. 재원생들의 수학 실력 향상을 위해 최선을 다해 지도하겠습니다. 감사합니다.',
  weekly:  '[송우찬수학학원]\n#{학생} 학생의 #{주차} 성취도 안내드립니다.\n\n과제충실도 : #{과제}\n\n수업태도 : #{태도}\n\n클리닉 충실도 : #{클리닉}\n\n담임선생님 말씀 : #{코멘트}\n\n최선을 다해 지도하겠습니다.',
  monthly: '안녕하세요, 송우찬 수학학원입니다.\n\n#{학생} 학생의 한 달 동안 열심히 공부한 결과를 담은 월말 보고서를 보내드립니다.\n(아래 주소에서 학부모 페이지에 로그인해 확인해 주세요!)\nhttps://www.fanmath.co.kr/parent.html\n\n간혹 휴대폰 기종에 따라 보고서가 열리지 않는 경우가 있습니다. 그럴 땐 말씀해 주시면 이미지 파일로 재전송해 드리겠습니다.\n\n보고서를 보시고 아이의 학습 상태에 대해 상담이 필요하시면 언제든 연락 주세요.\n\n이번 달도 믿고 맡겨주셔서 감사합니다.\n더 노력하는 송우찬 수학학원이 되겠습니다.',
  in:      '《송우찬수학학원》\n#{학생} 학생 등원 안내\n#{시간} 학원에 도착했습니다.\n\n☎ #{연락처}',
  out:     '《송우찬수학학원》\n#{학생} 학생 하원 안내\n#{시간} 학원에서 출발했습니다.\n\n☎ #{연락처}',
};
const PM_TPL_NAME = { hw: '숙제 안내', att: '출결 안내', clinic: '토요클리닉 안내', weekly: '주간성취도 안내', monthly: '월말보고서 안내', in: '등원 안내', out: '하원 안내' };
const PM_DEFAULT_PRICE = { kakao: 13, sms: 18, lms: 45, app: 0 };  // 건당 원가(부가세 별도) 기본값 — 연동 설정에서 바꿈
const pmPrice = (ch) => { const p = pmCfg.prices || {}; const v = Number(p[ch]); return p[ch] !== '' && p[ch] != null && Number.isFinite(v) ? v : (PM_DEFAULT_PRICE[ch] || 0); };
// 기록 한 줄의 원가 (보낸 시점에 저장된 cost 가 있으면 그것, 예전 기록은 수단 × 지금 단가)
const pmCostOf = (x) => (x.ok === false ? 0 : (typeof x.cost === 'number' ? x.cost : (x.count || 1) * pmPrice(x.channel)));
const PM_KIND_NAME = { hw: '숙제', att: '출결', clinic: '토요클리닉', weekly: '주간성취도', monthly: '월말보고서', inout: '등원·하원(자동)', absent: '미등원 알림', late: '지각 알림', free: '직접 쓴 문자' };
const PM_CH_NAME = { kakao: '카톡', sms: '단문 문자', lms: '장문 문자', app: '앱 알림' };

const pmEsc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pmDigits = (v) => String(v || '').replace(/[^0-9]/g, '');
const pmFill = (t, v) => t.replace(/#\{([^}]+)\}/g, (m, k) => (v[k] != null && String(v[k]).trim() !== '' ? String(v[k]) : '-'));
const pmPhoneFmt = (p) => { const d = pmDigits(p); return d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : d; };
function pmToday() {
  const k = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul' }));
  return `${k.getFullYear()}-${String(k.getMonth() + 1).padStart(2, '0')}-${String(k.getDate()).padStart(2, '0')}`;
}
const pmMD = (ds) => { const d = new Date(ds + 'T00:00:00'); return `${d.getMonth() + 1}월 ${d.getDate()}일(${'일월화수목금토'[d.getDay()]})`; };
const pmIsMaster = () => (window.currentAdmin && window.currentAdmin.role) !== 'office';

// 주차 (선생님 페이지와 같은 계산)
function pmMonday(off) { const d = new Date(); const day = d.getDay(); const m = new Date(d); m.setHours(0, 0, 0, 0); m.setDate(d.getDate() - (day === 0 ? 6 : day - 1) - 7 * off); return m; }
function pmWeekKey(off) { const m = pmMonday(off); const y = m.getFullYear(); const st = new Date(y, 0, 1); return `${y}-W${String(Math.ceil(((m - st) / 86400000 + st.getDay() + 1) / 7)).padStart(2, '0')}`; }
function pmWeekLabel(off) { const m = pmMonday(off); const s = new Date(m); s.setDate(m.getDate() + 6); const f = (d) => `${d.getMonth() + 1}월 ${d.getDate()}일`; return `${f(m)}~${f(s)}`; }

// 학생 한 명의 받는 방법 (서버와 같은 규칙)
function pmRoute(s) {
  if (s.status === '퇴원') return { ch: 'skip', why: '퇴원' };
  const mode = s.msgMode || 'auto';
  if (mode === 'none') return { ch: 'skip', why: '보내지 않음' };
  if (mode === 'sms') { const p = pmDigits(s.msgPhone || s.parentPhone); return p ? { ch: 'sms', phone: p } : { ch: 'skip', why: '번호 없음' }; }
  const par = s.parentUid ? pmParents[s.parentUid] : null;
  if (par && par.fcmToken) return { ch: 'app', phone: pmDigits(s.parentPhone) };
  const p = pmDigits(s.parentPhone);
  return p ? { ch: 'kakao', phone: p } : { ch: 'skip', why: '학부모 번호 없음' };
}
function pmBadge(r) {
  const st = 'display:inline-block;padding:2px 9px;border-radius:999px;font-size:11.5px;font-weight:700;white-space:nowrap;';
  if (r.ch === 'app') return `<span style="${st}background:rgba(46,158,91,0.12);color:#2E9E5B;">📱 앱 알림</span>`;
  if (r.ch === 'kakao') return `<span style="${st}background:#FEE500;color:#3A1D1D;">💬 카톡</span>`;
  if (r.ch === 'sms') return `<span style="${st}background:rgba(91,63,166,0.12);color:#5B3FA6;">✉️ 문자</span>`;
  return `<span style="${st}background:rgba(30,24,56,0.06);color:var(--muted);">— ${pmEsc(r.why || '없음')}</span>`;
}

// ══ 탭 열기 ══
window.initParentMsgTab = async function () {
  if (!studentsCache.length) await loadStudents();
  await pmLoadBase();
  if (!pmInited) {
    pmInited = true;
    document.getElementById('pmDate').value = pmToday();
    const wk = document.getElementById('pmWeek');
    wk.innerHTML = Array.from({ length: 8 }, (_, i) => `<option value="${pmWeekKey(i)}">${i === 0 ? '이번 주' : i === 1 ? '저번 주' : i + '주 전'} · ${pmWeekLabel(i)}</option>`).join('');
    wk.value = pmWeekKey(1);
    const t = pmToday(); const d = new Date(t.slice(0, 7) + '-01T00:00:00'); d.setMonth(d.getMonth() - 1);
    document.getElementById('pmMonth').value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const sm = document.getElementById('pmSettleMonth'); if (sm) sm.value = pmToday().slice(0, 7);
  }
  pmSyncUI();
  pmRenderStatus();
  pmRenderSettings();
  pmRenderRouteList();
  pmLoadLogs();
  pmLoadSettle();
};

async function pmLoadBase() {
  pmParents = {};
  try {
    const [ps, cm] = await Promise.all([getDocs(collection(db, 'parents')), getDoc(doc(db, 'msgConfig', 'main'))]);
    ps.forEach((d) => { pmParents[d.id] = d.data(); });
    pmCfg = cm.exists() ? cm.data() : {};
  } catch (e) { console.warn('학부모 발송 기본 정보 불러오기 실패', e); }
  if (pmIsMaster()) { try { const sc = await getDoc(doc(db, 'msgConfig', 'secret')); pmSecretSet = sc.exists() && !!sc.data().apiKey; } catch (e) { pmSecretSet = false; } }
  else pmSecretSet = !!pmCfg.ready;
}

window.pmSetBranch = function (b) { pmBranch = b; pmRows = []; pmSyncUI(); pmRenderStatus(); pmRenderList(); pmRenderRouteList(); pmLoadLogs(); };
window.pmSetType = function (t) { pmType = t; pmRows = []; pmSyncUI(); pmRenderList(); };
function pmSyncUI() {
  document.querySelectorAll('[data-pmbr]').forEach((el) => el.classList.toggle('active', el.dataset.pmbr === pmBranch));
  document.querySelectorAll('[data-pmtype]').forEach((el) => el.classList.toggle('active', el.dataset.pmtype === pmType));
  document.getElementById('pmDateWrap').style.display = (pmType === 'hw' || pmType === 'att' || pmType === 'clinic') ? '' : 'none';
  const stu = document.getElementById('pmIncStuWrap'); if (stu) stu.style.display = pmType === 'clinic' ? '' : 'none';
  if (pmType === 'clinic') { const di = document.getElementById('pmDate'); if (di && di.value && new Date(di.value + 'T00:00:00').getDay() !== 6) { const d = new Date(); d.setHours(0, 0, 0, 0); const mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7)); mon.setDate(mon.getDate() + 5); di.value = `${mon.getFullYear()}-${String(mon.getMonth() + 1).padStart(2, '0')}-${String(mon.getDate()).padStart(2, '0')}`; } }
  document.getElementById('pmWeekWrap').style.display = pmType === 'weekly' ? '' : 'none';
  document.getElementById('pmMonthWrap').style.display = pmType === 'monthly' ? '' : 'none';
  const tag = document.getElementById('pmBrTag');
  if (tag) { tag.textContent = pmBranch; tag.style.color = pmBranch === '산본관' ? '#C99A0A' : '#5B3FA6'; }
}

// ══ 상태 (연동 · 받는 방법 분포 · 이번 달 비용) ══
async function pmRenderStatus() {
  const el = document.getElementById('pmStatus'); if (!el) return;
  const list = studentsCache.filter((s) => s.branch === pmBranch && s.status !== '퇴원');
  const cnt = { app: 0, kakao: 0, sms: 0, skip: 0 };
  list.forEach((s) => { cnt[pmRoute(s).ch]++; });
  const ready = pmSecretSet && pmDigits(pmCfg.from);
  const tplAll = Object.keys(PM_TPL).length;
  const tplOk = Object.keys(PM_TPL).filter((k) => (pmCfg.templates || {})[k]).length;
  const low = Number(pmCfg.lowBalance || 0), last = pmCfg.lastBalance;
  el.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
      <span style="font-weight:800;">${ready ? '<span style="color:#2E9E5B;">● 카톡·문자 연동됨</span>' : '<span style="color:#C8541F;">● 카톡·문자 연동 전</span>'}</span>
      <span style="font-weight:800;">${pmCfg.enabled ? '<span style="color:#2E9E5B;">▶ 발송 중</span>' : '<span style="color:#D64545;">⏸ 발송 시작 전 (실제로 보내지지 않아요)</span>'}</span>
      <span style="font-size:12.5px;color:var(--muted);">카톡 템플릿 ${tplOk}/${tplAll} 등록${tplOk < tplAll && ready ? ' (등록 전 종류는 문자로 나가요)' : ''}</span>
      <span style="font-size:12.5px;color:var(--muted);">· 등원·하원 자동 알림 ${pmCfg.autoAttendance ? '<b style="color:#2E9E5B;">켜짐</b>' : '꺼짐'}</span>
      ${pmIsMaster() && last != null ? `<span style="font-size:12.5px;${low > 0 && last < low ? 'color:#D64545;font-weight:800;' : 'color:var(--muted);'}">· 충전 잔액 ${Math.round(last).toLocaleString()}원${low > 0 && last < low ? ' — 충전이 필요해요' : ''}</span>` : ''}
    </div>
    <div style="margin-top:8px;font-size:13px;"><b id="pmBrTag">${pmEsc(pmBranch)}</b> 재원생 ${list.length}명 받는 방법 —
      📱 앱 알림 <b>${cnt.app}</b> · 💬 카톡 <b>${cnt.kakao}</b> · ✉️ 문자 지정 <b>${cnt.sms}</b> · 보낼 수 없음 <b>${cnt.skip}</b></div>
    <div id="pmCost" style="margin-top:6px;font-size:12.5px;color:var(--muted);">이번 달 발송 건수 불러오는 중…</div>`;
  pmSyncUI();
  try {
    const m = pmToday().slice(0, 7);
    const qs = await getDocs(query(collection(db, 'msgLogs'), where('month', '==', m)));
    const c = { kakao: 0, sms: 0, lms: 0, app: 0 }; const cb = { 평촌관: 0, 산본관: 0 }; let won = 0;
    qs.forEach((d) => { const x = d.data(); if (x.ok === false || x.pending) return; const n = x.count || 1; if (c[x.channel] != null) c[x.channel] += n; const w = pmCostOf(x); won += w; if (cb[x.branch] != null) cb[x.branch] += w; });
    document.getElementById('pmCost').innerHTML = `이번 달(${m.slice(5)}월) 보낸 건수 — 카톡 ${c.kakao} · 단문 문자 ${c.sms} · 장문 문자 ${c.lms} · 앱 알림 ${c.app} → 대략 <b style="color:var(--off-white);">${Math.round(won * 1.1).toLocaleString()}원</b> (부가세 포함 · 평촌관 ${Math.round(cb.평촌관 * 1.1).toLocaleString()}원 / 산본관 ${Math.round(cb.산본관 * 1.1).toLocaleString()}원)`;
  } catch (e) { const c = document.getElementById('pmCost'); if (c) c.textContent = ''; }
}

// ══ 보낼 목록 만들기 ══
window.pmLoad = async function () {
  const box = document.getElementById('pmList');
  box.innerHTML = '<div style="color:var(--muted);padding:12px 0;">불러오는 중…</div>';
  const inBr = (sid) => { const s = studentsCache.find((x) => x.id === sid); return s && s.branch === pmBranch && s.status !== '퇴원' ? s : null; };
  const rows = new Map();   // sid → { s, vars, key }
  try {
    if (pmType === 'hw') {
      const date = document.getElementById('pmDate').value; if (!date) throw new Error('날짜를 골라주세요.');
      const qs = await getDocs(query(collection(db, 'homeworkLogs'), where('date', '==', date)));
      qs.forEach((d) => {
        const h = d.data(); if (h.absent) return;
        (h.studentIds || []).forEach((sid) => {
          const s = inBr(sid); if (!s) return;
          const line = `${h.teacherName ? h.teacherName + ' 선생님' : ''}${h.classGroup ? ' · ' + h.classGroup : ''}\n${h.content || ''}`.trim();
          const r = rows.get(sid) || { s, key: date, parts: [] }; r.parts.push(line); rows.set(sid, r);
        });
      });
      rows.forEach((r) => { r.vars = { 날짜: pmMD(date), 숙제: r.parts.join('\n\n').slice(0, 700) }; });
    } else if (pmType === 'att') {
      const date = document.getElementById('pmDate').value; if (!date) throw new Error('날짜를 골라주세요.');
      const dow = '일월화수목금토'[new Date(date + 'T00:00:00').getDay()];
      const [as, bs] = await Promise.all([
        getDocs(query(collection(db, 'attendance'), where('date', '==', date))),
        getDocs(query(collection(db, 'absences'), where('dates', 'array-contains', date))).catch(() => null),
      ]);
      const att = {}, abs = {};
      as.forEach((d) => { const a = d.data(); if (a.uid) att[a.uid] = a; });
      if (bs) bs.forEach((d) => { const a = d.data(); if (a.studentId) abs[a.studentId] = a; });
      studentsCache.filter((s) => s.branch === pmBranch && s.status !== '퇴원' && ((s.days || []).includes(dow) || att[s.id] || abs[s.id])).forEach((s) => {
        const a = att[s.id], b = abs[s.id];
        const txt = a ? `등원 ${a.time || '-'}${a.outTime ? ' · 하원 ' + a.outTime : ' · 하원 기록 없음'}` : b ? `결석 (${b.reason || '사유서 제출'})` : '등원 기록 없음';
        rows.set(s.id, { s, key: date, vars: { 날짜: pmMD(date), 출결: txt } });
      });
    } else if (pmType === 'weekly') {
      const wk = document.getElementById('pmWeek').value;
      const off = Math.max(0, document.getElementById('pmWeek').selectedIndex);
      const mon = pmMonday(off); const label = `${mon.getMonth() + 1}월 ${Math.ceil(mon.getDate() / 7)}주차`;
      const qs = await getDocs(query(collection(db, 'weeklyReports'), where('weekKey', '==', wk)));
      qs.forEach((d) => {
        const w = d.data(); const s = inBr(w.studentId); if (!s) return;
        const rl = w.ratingsLabel || {};
        rows.set(s.id, { s, key: wk, vars: { 주차: label, 과제: rl.homework || '-', 태도: rl.attitude || '-', 클리닉: rl.clinic || '-', 선생님: w.teacherName || '', 코멘트: (w.memo || '-').slice(0, 500) } });
      });
    } else if (pmType === 'clinic') {
      const date = document.getElementById('pmDate').value; if (!date) throw new Error('토요일 날짜를 골라주세요.');
      const d = new Date(date + 'T00:00:00');
      const qs = await getDocs(query(collection(db, 'satClinicReports'), where('date', '==', date)));
      qs.forEach((x) => {
        const r = x.data(); if (r.isNone || !r.studentId) return; const s = inBr(r.studentId); if (!s) return;
        rows.set(s.id, { s, key: date, vars: { 날짜: `${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`, 시간: String(r.time || '').trim(), 교재: String(r.book || '').trim(), 내용: String(r.content || '').trim() } });
      });
    } else if (pmType === 'monthly') {
      const m = document.getElementById('pmMonth').value; if (!m) throw new Error('월을 골라주세요.');
      const qs = await getDocs(query(collection(db, 'studentReports'), where('month', '==', m)));
      qs.forEach((d) => {
        const r = d.data(); if (r.status !== 'sent') return; const s = inBr(r.studentId); if (!s) return;
        const sm = r.summary || {};
        rows.set(s.id, { s, key: m, vars: { 월: `${Number(m.slice(5))}월`, 요약: `일일테스트 ${sm.tests ?? 0}회 · ${sm.total ?? 0}문항 · 정답률 ${sm.pct ?? '-'}%${sm.gradeBand ? ' · ' + sm.gradeBand + '등급' : ''}` } });
      });
    }
    // 이미 보낸 기록
    const key = [...rows.values()][0]?.key;
    const logged = {};
    if (key) {
      try {
        const ls = await getDocs(query(collection(db, 'msgLogs'), where('type', '==', pmType), where('key', '==', key)));
        ls.forEach((d) => { const x = d.data(); if (x.ok && x.studentId) logged[x.studentId] = x; });
      } catch (e) {}
    }
    pmRows = [...rows.values()].map((r) => {
      const route = pmRoute(r.s);
      const vars = { ...r.vars, 학생: r.s.name, 관: r.s.branch };
      return { ...r, vars, route, preview: pmFill(PM_TPL[pmType], vars), logged: logged[r.s.id] || null };
    }).sort((a, b) => (a.s.classGroup || '').localeCompare(b.s.classGroup || '', 'ko') || (a.s.name || '').localeCompare(b.s.name || '', 'ko'));
    pmRenderList();
  } catch (e) { box.innerHTML = `<div style="color:#D64545;font-size:13px;">${pmEsc(e.message)}</div>`; }
};

function pmRenderList() {
  const box = document.getElementById('pmList'); if (!box) return;
  const btn = document.getElementById('pmSendBtn');
  if (!pmRows.length) {
    box.innerHTML = `<div style="color:var(--muted);padding:12px 0;font-size:13px;">${pmEsc(pmBranch)} · ${PM_TYPES[pmType].label} — 위에서 날짜를 고르고 「불러오기」를 눌러 주세요. (불러왔는데 비어 있으면 그날 등록된 ${PM_TYPES[pmType].label}이 없는 거예요)</div>`;
    if (btn) btn.style.display = 'none';
    return;
  }
  const incApp = document.getElementById('pmIncApp')?.checked;
  const cell = 'padding:8px 6px;border-bottom:1px solid rgba(30,24,56,0.07);font-size:13px;vertical-align:top;';
  box.innerHTML = `<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;min-width:720px;">
    <thead><tr style="text-align:left;font-size:11.5px;color:var(--muted);">
      <th style="padding:6px;width:28px;"><input type="checkbox" id="pmAll" onchange="pmToggleAll(this.checked)"></th>
      <th style="padding:6px;">반</th><th style="padding:6px;">이름</th><th style="padding:6px;">받는 방법</th><th style="padding:6px;">보낼 내용</th><th style="padding:6px;">보낸 기록</th>
    </tr></thead><tbody>
    ${pmRows.map((r, i) => {
      const can = r.route.ch !== 'skip' && (r.route.ch !== 'app' || incApp);
      const def = can && !r.logged;
      const body = r.preview.trim();
      return `<tr>
        <td style="${cell}"><input type="checkbox" class="pm-chk" data-i="${i}" ${def ? 'checked' : ''} ${can ? '' : 'disabled'}></td>
        <td style="${cell}color:var(--muted);white-space:nowrap;">${pmEsc(r.s.classGroup || '-')}</td>
        <td style="${cell}white-space:nowrap;"><b>${pmEsc(r.s.name)}</b> <small style="color:var(--muted);">${pmEsc(r.s.grade || '')}</small></td>
        <td style="${cell}">${pmBadge(r.route)}${r.route.ch === 'app' && !incApp ? '<div style="font-size:11px;color:var(--muted);margin-top:3px;">앱으로 이미 받음</div>' : ''}${r.route.phone && r.route.ch !== 'app' ? `<div style="font-size:11px;color:var(--muted);margin-top:3px;">${pmPhoneFmt(r.route.phone)}</div>` : ''}</td>
        <td style="${cell}"><div style="white-space:pre-wrap;font-size:12.5px;max-height:84px;overflow:auto;color:var(--off-white);">${pmEsc(body)}</div></td>
        <td style="${cell}white-space:nowrap;font-size:12px;">${r.logged ? `<span style="color:#2E9E5B;font-weight:700;">보냄</span><br><small style="color:var(--muted);">${r.logged.sentAt?.toDate ? r.logged.sentAt.toDate().toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}${(r.logged.count || 1) > 1 ? ' · ' + r.logged.count + '번' : ''}</small>` : '<span style="color:var(--muted);">-</span>'}</td>
      </tr>`;
    }).join('')}</tbody></table></div>
    <div style="font-size:12px;color:var(--muted);margin-top:8px;">이미 보낸 학생은 체크가 빠져 있어요. 다시 보내려면 직접 체크하세요. 내용 전체 모양은 「연동 설정」의 템플릿에서 볼 수 있어요.</div>`;
  if (btn) btn.style.display = '';
  pmCountSel();
  box.querySelectorAll('.pm-chk').forEach((c) => c.addEventListener('change', pmCountSel));
}
window.pmRenderList = pmRenderList;
window.pmToggleAll = function (on) { document.querySelectorAll('.pm-chk:not([disabled])').forEach((c) => { c.checked = on; }); pmCountSel(); };
function pmCountSel() {
  const sel = [...document.querySelectorAll('.pm-chk:checked')].map((c) => pmRows[+c.dataset.i]);
  const n = { app: 0, kakao: 0, sms: 0 }; sel.forEach((r) => { n[r.route.ch] = (n[r.route.ch] || 0) + 1; });
  const btn = document.getElementById('pmSendBtn');
  if (btn) btn.textContent = sel.length ? `선택한 ${sel.length}명에게 보내기 (카톡 ${n.kakao} · 문자 ${n.sms}${n.app ? ' · 앱 ' + n.app : ''})` : '보낼 학생을 체크하세요';
}

window.pmSend = async function () {
  const sel = [...document.querySelectorAll('.pm-chk:checked')].map((c) => pmRows[+c.dataset.i]);
  if (!sel.length) { alert('보낼 학생을 체크해 주세요.'); return; }
  if (!pmCfg.enabled) { alert('아직 카톡·문자 발송을 시작하지 않았어요. 원장님이 「연동 설정 → 발송 시작하기」를 눌러야 보낼 수 있어요.'); return; }
  if (!pmSecretSet && sel.some((r) => r.route.ch !== 'app')) { alert('카톡·문자 연동 설정이 아직 안 돼 있어요. 원장님께 연동 설정을 부탁드려 주세요.'); return; }
  const again = sel.filter((r) => r.logged).length;
  if (!confirm(`${pmBranch} ${PM_TYPES[pmType].label} — ${sel.length}명에게 보낼까요?${again ? `\n(이 중 ${again}명은 이미 한 번 보냈어요)` : ''}`)) return;
  const btn = document.getElementById('pmSendBtn'); btn.disabled = true; btn.textContent = '보내는 중…';
  try {
    const fn = httpsCallable(functionsInstance, 'msgSend', { timeout: 300000 });
    const items = sel.map((r) => ({ studentId: r.s.id, type: pmType, key: r.key, vars: r.vars }));
    if (pmType === 'clinic' && document.getElementById('pmIncStu')?.checked) sel.forEach((r) => items.push({ studentId: r.s.id, type: pmType, key: r.key, vars: r.vars, who: 'student' }));
    const res = await fn({ items, includeApp: !!document.getElementById('pmIncApp')?.checked });
    const out = res.data.results || [];
    const ok = out.filter((x) => x.ok && x.why !== '앱 알림으로 이미 받음'), bad = out.filter((x) => !x.ok && !(x.who === 'student' && /번호 없음/.test(x.why || '')));
    const nm = (sid) => studentsCache.find((s) => s.id === sid)?.name || sid;
    showMsg('pmMsg', `보냄 ${ok.length}건${bad.length ? ` · 실패 ${bad.length}건 — ${bad.map((x) => nm(x.studentId) + (x.who === 'student' ? ' 학생' : '') + '(' + (x.why || '오류') + ')').join(', ')}` : ''}`, bad.length ? 'error' : 'success');
    await pmLoad(); pmRenderStatus(); pmLoadLogs();
  } catch (e) {
    showMsg('pmMsg', '발송 오류: ' + (e.message || e) + (String(e.code || '').includes('not-found') ? ' — 서버 함수가 아직 안 올라갔어요. 카톡문자_배포.bat 을 먼저 실행해 주세요.' : ''), 'error');
  }
  btn.disabled = false; pmCountSel();
};

// ══ 학생별 받는 방법 설정 ══
window.pmRenderRouteList = function () {
  const el = document.getElementById('pmRouteList'); if (!el) return;
  const q = (document.getElementById('pmRouteSearch')?.value || '').trim();
  const onlyOdd = document.getElementById('pmRouteOdd')?.checked;
  let list = studentsCache.filter((s) => s.branch === pmBranch && s.status !== '퇴원' && (!q || (s.name || '').includes(q)));
  if (onlyOdd) list = list.filter((s) => (s.msgMode && s.msgMode !== 'auto') || pmRoute(s).ch === 'skip');
  list.sort((a, b) => (a.classGroup || '').localeCompare(b.classGroup || '', 'ko') || (a.name || '').localeCompare(b.name || '', 'ko'));
  const cell = 'padding:7px 6px;border-bottom:1px solid rgba(30,24,56,0.07);font-size:13px;vertical-align:middle;';
  const inp = 'padding:6px 8px;border:1px solid rgba(30,24,56,0.15);border-radius:6px;font-family:inherit;font-size:12.5px;background:#fff;color:var(--off-white);';
  el.innerHTML = list.length ? `<div style="overflow-x:auto;max-height:420px;overflow-y:auto;"><table style="width:100%;border-collapse:collapse;min-width:680px;">
    <thead><tr style="text-align:left;font-size:11.5px;color:var(--muted);position:sticky;top:0;background:#fff;"><th style="padding:6px;">반</th><th style="padding:6px;">이름</th><th style="padding:6px;">학부모 번호</th><th style="padding:6px;">학생 번호</th><th style="padding:6px;">지금 받는 방법</th><th style="padding:6px;">방식</th><th style="padding:6px;">문자 받을 번호</th><th></th></tr></thead><tbody>
    ${list.map((s) => `<tr>
      <td style="${cell}color:var(--muted);">${pmEsc(s.classGroup || '-')}</td>
      <td style="${cell}"><b>${pmEsc(s.name)}</b></td>
      <td style="${cell}font-size:12px;">${s.parentPhone ? pmPhoneFmt(s.parentPhone) : '<span style="color:#C8541F;">없음</span>'}</td>
      <td style="${cell}font-size:12px;">${pmDigits(s.phone).length >= 10 ? pmPhoneFmt(s.phone) : '<span style="color:var(--muted);">없음</span>'}</td>
      <td style="${cell}">${pmBadge(pmRoute(s))}</td>
      <td style="${cell}"><select id="pmMode-${s.id}" style="${inp}" onchange="document.getElementById('pmPh-${s.id}').style.visibility=this.value==='sms'?'visible':'hidden'">
        <option value="auto" ${(s.msgMode || 'auto') === 'auto' ? 'selected' : ''}>자동 (앱 → 카톡)</option>
        <option value="sms" ${s.msgMode === 'sms' ? 'selected' : ''}>문자만</option>
        <option value="none" ${s.msgMode === 'none' ? 'selected' : ''}>보내지 않음</option></select></td>
      <td style="${cell}"><input id="pmPh-${s.id}" style="${inp}width:130px;visibility:${s.msgMode === 'sms' ? 'visible' : 'hidden'};" value="${pmEsc(s.msgPhone || '')}" placeholder="비우면 학부모 번호" inputmode="numeric"></td>
      <td style="${cell}"><button class="btn btn-sm btn-primary" onclick="pmSaveRoute('${s.id}')">저장</button></td>
    </tr>`).join('')}</tbody></table></div>` : '<div style="color:var(--muted);font-size:13px;padding:8px 0;">해당 학생이 없습니다.</div>';
};
window.pmSaveRoute = async function (sid) {
  const s = studentsCache.find((x) => x.id === sid); if (!s) return;
  const mode = document.getElementById('pmMode-' + sid).value;
  const phone = pmDigits(document.getElementById('pmPh-' + sid).value);
  if (mode === 'sms' && !phone && !pmDigits(s.parentPhone)) { alert('문자 받을 번호를 적어 주세요.'); return; }
  if (phone && phone.length < 10) { alert('번호를 확인해 주세요.'); return; }
  try {
    await updateDoc(doc(db, 'students', sid), { msgMode: mode, msgPhone: mode === 'sms' ? phone : '' });
    s.msgMode = mode; s.msgPhone = mode === 'sms' ? phone : '';
    showMsg('pmRouteMsg', `✅ ${s.name} — ${mode === 'auto' ? '자동(앱 → 카톡)' : mode === 'sms' ? '문자만 ' + pmPhoneFmt(phone || s.parentPhone) : '보내지 않음'}으로 저장했습니다.`, 'success');
    pmRenderRouteList(); pmRenderStatus();
    if (pmRows.length) { pmRows.forEach((r) => { if (r.s.id === sid) r.route = pmRoute(s); }); pmRenderList(); }
  } catch (e) { showMsg('pmRouteMsg', '저장 실패: ' + e.message, 'error'); }
};

// ══ 등원·하원 자동 알림 + 연동 설정 ══
function pmRenderSettings() {
  const a = document.getElementById('pmAutoAtt'); if (a) a.checked = !!pmCfg.autoAttendance;
  const ab = pmCfg.autoBranches || [];
  ['평촌관', '산본관'].forEach((b) => { const c = document.getElementById('pmAutoBr-' + b); if (c) c.checked = !ab.length || ab.includes(b); });
  const box = document.getElementById('pmCfgBox'); if (!box) return;
  if (!pmIsMaster()) { box.innerHTML = '<div style="font-size:13px;color:var(--muted);">연동 설정은 원장 계정에서만 볼 수 있어요.</div>'; return; }
  const t = pmCfg.templates || {};
  const fb = pmCfg.fromByBranch || {};
  const pr = pmCfg.prices || {};
  const inp = 'width:100%;padding:9px 12px;border:1px solid rgba(30,24,56,0.15);border-radius:8px;font-family:inherit;font-size:13px;background:#fff;color:var(--off-white);';
  const lab = 'display:block;font-size:12px;color:var(--muted);margin:10px 0 4px;';
  box.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0 14px;">
      <div><label style="${lab}">솔라피 키</label><input id="pmKey" style="${inp}" placeholder="${pmSecretSet ? '저장됨 (바꿀 때만 입력)' : '솔라피 → 개발/연동 → 키 관리'}"></div>
      <div><label style="${lab}">솔라피 비밀키</label><input id="pmSecret" type="password" style="${inp}" placeholder="${pmSecretSet ? '저장됨 (바꿀 때만 입력)' : ''}"></div>
      <div><label style="${lab}">기본 발신번호 (솔라피에 등록한 학원 번호)</label><input id="pmFrom" style="${inp}" value="${pmEsc(pmCfg.from || '')}" placeholder="0313868899"></div>
      <div><label style="${lab}">카카오 채널 연동 아이디 (PF로 시작)</label><input id="pmPf" style="${inp}" value="${pmEsc(pmCfg.pfId || '')}" placeholder="KA01PF..."></div>
      <div><label style="${lab}"><span style="color:#5B3FA6;font-weight:700;">평촌관</span> 발신번호 (비우면 기본 번호)</label><input id="pmFrom-평촌관" style="${inp}" value="${pmEsc(fb['평촌관'] || '')}" inputmode="numeric"></div>
      <div><label style="${lab}"><span style="color:#C99A0A;font-weight:700;">산본관</span> 발신번호 (비우면 기본 번호)</label><input id="pmFrom-산본관" style="${inp}" value="${pmEsc(fb['산본관'] || '')}" inputmode="numeric"></div>
    </div>
    <div style="margin-top:14px;padding:12px 14px;border-radius:10px;border:2px solid ${pmCfg.enabled ? '#2E9E5B' : '#D64545'};background:${pmCfg.enabled ? 'rgba(46,158,91,0.06)' : 'rgba(214,69,69,0.05)'};display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
      <b style="font-size:13.5px;flex:1;min-width:220px;">${pmCfg.enabled ? '▶ 카톡·문자 발송 중' : '⏸ 카톡·문자 발송 시작 전'} <span style="font-weight:500;font-size:12px;color:var(--muted);">— 켜기 전에는 템플릿이 승인돼도 학부모님께 아무것도 나가지 않아요 (시험 발송만 가능)</span></b>
      <button class="btn btn-sm" style="background:${pmCfg.enabled ? '#D64545' : '#2E9E5B'};color:#fff;" onclick="pmToggleEnabled()">${pmCfg.enabled ? '발송 멈추기' : '발송 시작하기'}</button>
    </div>
    <div id="pmKakaoBox" style="margin-top:16px;border:1px solid rgba(254,229,0,0.9);background:rgba(254,229,0,0.08);border-radius:10px;padding:12px 14px;"></div>
    <div style="font-size:11.5px;color:var(--muted);margin-top:6px;">관별 발신번호도 솔라피에 발신번호로 등록돼 있어야 해요. 미등원·지각 알림 문구의 「학원 연락처」에는 그 관 발신번호가 들어가요.</div>

    <div style="font-size:12.5px;font-weight:700;margin:16px 0 4px;">건당 원가 (부가세 별도 · 솔라피 요금표 기준으로 맞춰 주세요) — 이번 달 비용 · 월별 정산에 쓰여요</div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;">
      ${[['kakao', '카톡'], ['sms', '단문 문자'], ['lms', '장문 문자']].map(([k, n]) => `<div><label style="${lab}margin-top:0;">${n}</label><input id="pmPrice-${k}" style="${inp}width:100px;" value="${pmEsc(pr[k] ?? '')}" placeholder="${PM_DEFAULT_PRICE[k]}" inputmode="decimal"></div>`).join('')}
      <div><label style="${lab}margin-top:0;">잔액 경고 기준 (원)</label><input id="pmLow" style="${inp}width:120px;" value="${pmEsc(pmCfg.lowBalance || '')}" placeholder="예: 20000" inputmode="numeric"></div>
      <button class="btn btn-sm" style="background:rgba(30,24,56,0.06);color:var(--off-white);" onclick="pmCheckBalance()">충전 잔액 확인</button>
      <span id="pmBalance" style="font-size:12.5px;"></span>
    </div>

    <div style="font-size:12.5px;font-weight:700;margin:16px 0 4px;">카톡 템플릿 아이디 — 아래 글을 솔라피에서 그대로 등록하고 승인되면 아이디를 붙여 넣으세요</div>
    ${Object.keys(PM_TPL).map((k) => `<div style="border:1px solid rgba(30,24,56,0.1);border-radius:10px;padding:10px 12px;margin-top:8px;">
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;"><b style="font-size:13px;">${PM_TPL_NAME[k]}</b>
        <input id="pmTpl-${k}" style="${inp}flex:1;min-width:200px;width:auto;padding:6px 10px;" value="${pmEsc(t[k] || '')}" placeholder="템플릿 아이디 (승인 후)">
        <button class="btn btn-sm" style="background:rgba(30,24,56,0.06);color:var(--off-white);" onclick="pmCopyTpl('${k}')">본문 복사</button></div>
      <pre style="white-space:pre-wrap;font-family:inherit;font-size:12px;color:var(--muted);margin:8px 0 0;background:rgba(30,24,56,0.03);padding:8px 10px;border-radius:8px;">${pmEsc(PM_TPL[k])}</pre></div>`).join('')}
    <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
      <button class="btn btn-primary" onclick="pmSaveCfg()">연동 설정 저장</button>
      <span style="flex:1;"></span>
      <input id="pmTestPhone" style="${inp}width:150px;" placeholder="시험 받을 번호" inputmode="numeric">
      <select id="pmTestBr" style="${inp}width:auto;"><option value="평촌관">평촌관 번호로</option><option value="산본관">산본관 번호로</option></select>
      <select id="pmTestType" style="${inp}width:auto;">${Object.keys(PM_TPL).map((k) => `<option value="${k}">${PM_TPL_NAME[k]}</option>`).join('')}</select>
      <select id="pmTestCh" style="${inp}width:auto;"><option value="kakao">카톡</option><option value="sms">문자</option></select>
      <button class="btn btn-sm" style="background:#2E9E5B;color:#fff;" onclick="pmTest()">시험 발송</button>
    </div>
    <div id="pmCfgMsg" class="msg"></div>`;
  pmKakaoLoad();
}

// ══ 카톡 채널 · 알림톡 템플릿 — 솔라피에 들어가지 않고 여기서 등록 · 심사 요청 (서버 msgKakao) ══
let pmKk = { channels: null, categories: null, status: {}, cat: '', loading: false, err: '' };
const PM_KK_ST = { PENDING: ['등록됨 · 심사 요청 전', '#8A8699'], INSPECTING: ['카카오 심사 중', '#2F7FD6'], APPROVED: ['승인됨', '#2E9E5B'], REJECTED: ['반려', '#D64545'] };
async function pmKakaoLoad(force) {
  if (!pmSecretSet) { pmKakaoRender(); return; }
  if (pmKk.loading) return;
  pmKk.loading = true; pmKk.err = ''; pmKakaoRender();
  const fn = httpsCallable(functionsInstance, 'msgKakao');
  try {
    if (force || !pmKk.channels) pmKk.channels = (await fn({ action: 'channels' })).data.channels || [];
    if (force || !pmKk.categories) {
      pmKk.categories = (await fn({ action: 'categories' })).data.categories || [];
      if (!pmKk.cat) { const edu = pmKk.categories.find((c) => /학원/.test(c.name)) || pmKk.categories.find((c) => /교육/.test(c.name)); pmKk.cat = edu ? edu.code : ''; }
    }
    if (pmCfg.pfId) {
      const r = (await fn({ action: 'list' })).data;
      pmKk.status = r.templates || {};
      if (r.saved) { pmCfg.templates = r.saved; Object.keys(r.saved).forEach((k) => { const el = document.getElementById('pmTpl-' + k); if (el && !el.value) el.value = r.saved[k]; }); }
    }
  } catch (e) { pmKk.err = e.message || String(e); }
  pmKk.loading = false; pmKakaoRender(); pmRenderStatus();
}
window.pmKakaoLoad = pmKakaoLoad;
function pmKakaoRender() {
  const el = document.getElementById('pmKakaoBox'); if (!el) return;
  const sel = 'padding:6px 10px;border:1px solid rgba(30,24,56,0.15);border-radius:6px;font-family:inherit;font-size:12.5px;background:#fff;color:var(--off-white);max-width:100%;';
  const btn = 'padding:5px 10px;border:1px solid rgba(30,24,56,0.15);border-radius:6px;background:#fff;font-family:inherit;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;';
  if (!pmSecretSet) { el.innerHTML = '<b style="font-size:13px;">💬 카톡 채널 · 알림톡 템플릿</b><div style="font-size:12.5px;color:var(--muted);margin-top:4px;">아래에 솔라피 키 · 비밀키를 저장하면 여기서 바로 템플릿을 등록하고 심사 요청할 수 있어요.</div>'; return; }
  const chs = pmKk.channels || [], cats = pmKk.categories || [];
  const cell = 'padding:6px 6px;border-bottom:1px solid rgba(30,24,56,0.07);font-size:12.5px;vertical-align:middle;';
  el.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
      <b style="font-size:13px;flex:1;min-width:200px;">💬 카톡 채널 · 알림톡 템플릿 <span style="font-weight:500;color:var(--muted);font-size:12px;">— 여기서 등록하면 바로 카카오 심사로 넘어가고, 승인되면 아이디가 자동으로 저장돼요</span></b>
      <button type="button" style="${btn}" onclick="pmKakaoLoad(true)">${pmKk.loading ? '불러오는 중…' : '↻ 상태 새로고침'}</button>
    </div>
    ${pmKk.err ? `<div style="color:#D64545;font-size:12.5px;margin-top:6px;">${pmEsc(pmKk.err)}${/not-found|NOT_FOUND/i.test(pmKk.err) ? ' — 서버 기능이 아직 안 올라갔어요. 카톡템플릿_배포.bat 을 먼저 실행해 주세요.' : ''}</div>` : ''}
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:10px;font-size:12.5px;">
      <span>카카오 채널</span>
      <select style="${sel}" onchange="pmKakaoSetChannel(this.value)">
        <option value="">${chs.length ? '채널 선택' : (pmKk.channels ? '연결된 채널 없음' : '불러오는 중')}</option>
        ${chs.map((c) => `<option value="${pmEsc(c.channelId)}" ${c.channelId === pmCfg.pfId ? 'selected' : ''}>${pmEsc(c.name || c.searchId)}${c.searchId ? ' (@' + pmEsc(String(c.searchId).replace(/^@/, '')) + ')' : ''}</option>`).join('')}
      </select>
      <span style="margin-left:8px;">템플릿 분류</span>
      <select style="${sel}" onchange="pmKk.cat=this.value">
        <option value="">${cats.length ? '분류 선택' : '불러오는 중'}</option>
        ${cats.map((c) => `<option value="${pmEsc(c.code)}" ${c.code === pmKk.cat ? 'selected' : ''}>${pmEsc(c.name)}</option>`).join('')}
      </select>
    </div>
    ${pmCfg.pfId ? `<div style="overflow-x:auto;margin-top:10px;"><table style="width:100%;border-collapse:collapse;min-width:520px;">
      <thead><tr style="text-align:left;font-size:11.5px;color:var(--muted);"><th style="padding:6px;">템플릿</th><th style="padding:6px;">상태</th><th style="padding:6px;"></th></tr></thead><tbody>
      ${Object.keys(PM_TPL).map((k) => {
        const s = pmKk.status[k];
        const st = s ? (PM_KK_ST[s.status] || [s.status, '#8A8699']) : ['등록 전', '#C8541F'];
        let act = '';
        if (!s) act = `<button type="button" style="${btn}background:#FEE500;border-color:#E5CF00;" onclick="pmKakaoCreate('${k}')">등록 + 심사 요청</button>`;
        else if (s.status === 'PENDING') act = `<button type="button" style="${btn}" onclick="pmKakaoInspect('${k}')">심사 요청</button>`;
        else if (s.status === 'REJECTED') act = `<button type="button" style="${btn}background:#FEE500;border-color:#E5CF00;" onclick="pmKakaoCreate('${k}')">새로 등록 + 심사 요청</button>`;
        return `<tr><td style="${cell}"><b>${PM_TPL_NAME[k]}</b></td>
          <td style="${cell}"><span style="font-weight:800;color:${st[1]};">${st[0]}</span>${s && s.why ? `<div style="font-size:11.5px;color:#D64545;margin-top:2px;">${pmEsc(s.why)}</div>` : ''}${s && s.status === 'APPROVED' && !s.sameContent ? '<div style="font-size:11.5px;color:#C8541F;margin-top:2px;">문구가 지금 코드와 달라요 — 새로 등록이 필요할 수 있어요</div>' : ''}</td>
          <td style="${cell}text-align:right;">${act}</td></tr>`;
      }).join('')}</tbody></table></div>
      <div style="font-size:11.5px;color:var(--muted);margin-top:6px;">카카오 심사는 영업일 1~3일 걸려요. 승인 전까지는 같은 내용이 문자로 나가요.</div>`
      : '<div style="font-size:12.5px;color:var(--muted);margin-top:8px;">먼저 카카오 채널을 골라 주세요.</div>'}`;
}
window.pmKakaoSetChannel = async function (id) {
  try {
    await setDoc(doc(db, 'msgConfig', 'main'), { pfId: id }, { merge: true });
    pmCfg.pfId = id; const pf = document.getElementById('pmPf'); if (pf) pf.value = id;
    pmKk.status = {}; pmKakaoLoad(); pmRenderStatus();
  } catch (e) { alert('채널 저장 실패: ' + e.message); }
};
window.pmKakaoCreate = async function (k) {
  if (!pmKk.cat) { alert('템플릿 분류를 먼저 골라 주세요.'); return; }
  if (!confirm(`「${PM_TPL_NAME[k]}」 템플릿을 등록하고 카카오 심사를 요청할까요?\n\n${PM_TPL[k]}`)) return;
  try {
    const r = (await httpsCallable(functionsInstance, 'msgKakao')({ action: 'create', type: k, categoryCode: pmKk.cat })).data;
    showMsg('pmCfgMsg', r.inspected ? `✅ 「${PM_TPL_NAME[k]}」 등록하고 심사를 요청했어요.` : `등록은 됐는데 심사 요청이 안 됐어요: ${r.why || ''} — 「심사 요청」을 다시 눌러 주세요.`, r.inspected ? 'success' : 'error');
  } catch (e) { showMsg('pmCfgMsg', '등록 실패: ' + e.message, 'error'); }
  pmKakaoLoad();
};
window.pmKakaoInspect = async function (k) {
  const s = pmKk.status[k]; if (!s) return;
  try { await httpsCallable(functionsInstance, 'msgKakao')({ action: 'inspect', templateId: s.templateId }); showMsg('pmCfgMsg', `✅ 「${PM_TPL_NAME[k]}」 심사를 요청했어요.`, 'success'); }
  catch (e) { showMsg('pmCfgMsg', '심사 요청 실패: ' + e.message, 'error'); }
  pmKakaoLoad();
};
window.pmToggleEnabled = async function () {
  const on = !pmCfg.enabled;
  if (!confirm(on ? '카톡·문자 발송을 시작할까요?\n이제부터 보내기 버튼과 자동 알림(켜 둔 경우)이 실제로 학부모님께 나가요.' : '카톡·문자 발송을 멈출까요?\n다시 켤 때까지 아무것도 나가지 않아요.')) return;
  try {
    await setDoc(doc(db, 'msgConfig', 'main'), { enabled: on, enabledAt: new Date().toISOString(), enabledBy: window.currentAdmin?.name || '' }, { merge: true });
    pmCfg.enabled = on; pmRenderSettings(); pmRenderStatus();
    showMsg('pmCfgMsg', on ? '▶ 발송을 시작했어요.' : '⏸ 발송을 멈췄어요.', 'success');
  } catch (e) { showMsg('pmCfgMsg', '저장 실패: ' + e.message, 'error'); }
};
window.pmCopyTpl = async function (k) { try { await navigator.clipboard.writeText(PM_TPL[k]); showMsg('pmCfgMsg', `「${PM_TPL_NAME[k]}」 본문을 복사했어요. 솔라피 템플릿 등록 화면에 붙여 넣으세요.`, 'success'); } catch (e) { alert(PM_TPL[k]); } };
window.pmSaveCfg = async function () {
  const key = document.getElementById('pmKey').value.trim(), sec = document.getElementById('pmSecret').value.trim();
  const from = pmDigits(document.getElementById('pmFrom').value);
  const templates = {}; Object.keys(PM_TPL).forEach((k) => { const v = document.getElementById('pmTpl-' + k).value.trim(); if (v) templates[k] = v; });
  const fromByBranch = {}; ['평촌관', '산본관'].forEach((b) => { const v = pmDigits(document.getElementById('pmFrom-' + b).value); if (v) fromByBranch[b] = v; });
  const prices = {}; ['kakao', 'sms', 'lms'].forEach((k) => { const v = document.getElementById('pmPrice-' + k).value.trim(); if (v !== '' && Number.isFinite(Number(v))) prices[k] = Number(v); });
  const lowBalance = Number(pmDigits(document.getElementById('pmLow').value)) || 0;
  if ((key && !sec) || (!key && sec)) { alert('솔라피 키와 비밀키는 같이 넣어 주세요.'); return; }
  try {
    if (key) await setDoc(doc(db, 'msgConfig', 'secret'), { apiKey: key, apiSecret: sec, updatedAt: new Date().toISOString() });
    const ready = !!((key || pmSecretSet) && from);
    await setDoc(doc(db, 'msgConfig', 'main'), { from, fromByBranch, pfId: document.getElementById('pmPf').value.trim(), templates, prices, lowBalance, ready, updatedAt: new Date().toISOString(), updatedBy: window.currentAdmin?.name || '' }, { merge: true });
    // 비운 칸이 남지 않도록 관별 번호·단가는 통째로 바꿈
    await updateDoc(doc(db, 'msgConfig', 'main'), { fromByBranch, prices });
    await pmLoadBase(); pmRenderSettings(); pmRenderStatus(); pmLoadSettle();
    showMsg('pmCfgMsg', '✅ 저장했습니다.', 'success');
  } catch (e) { showMsg('pmCfgMsg', '저장 실패: ' + e.message, 'error'); }
};
window.pmTest = async function () {
  const phone = pmDigits(document.getElementById('pmTestPhone').value);
  if (phone.length < 10) { alert('시험 받을 번호를 적어 주세요.'); return; }
  try {
    const r = await httpsCallable(functionsInstance, 'msgTest')({ phone, branch: document.getElementById('pmTestBr').value, type: document.getElementById('pmTestType').value, channel: document.getElementById('pmTestCh').value });
    showMsg('pmCfgMsg', `✅ 시험 발송 완료 (${r.data.sent === 'kakao' ? '카톡' : '문자'}) — 휴대폰을 확인하세요.`, 'success');
  } catch (e) { showMsg('pmCfgMsg', '시험 발송 실패: ' + e.message, 'error'); }
};
window.pmCheckBalance = async function () {
  const el = document.getElementById('pmBalance'); el.textContent = '확인 중…'; el.style.color = 'var(--muted)';
  try {
    const r = (await httpsCallable(functionsInstance, 'msgBalance')({})).data;
    const sum = (r.balance || 0) + (r.point || 0);
    el.innerHTML = `잔액 <b>${Math.round(r.balance).toLocaleString()}원</b>${r.point ? ` + 포인트 ${Math.round(r.point).toLocaleString()}` : ''}${r.isLow ? ' — <b>충전이 필요해요</b>' : ''}`;
    el.style.color = r.isLow ? '#D64545' : '#2E9E5B';
    pmCfg.lastBalance = sum; pmRenderStatus();
  } catch (e) { el.textContent = '잔액 확인 실패: ' + e.message; el.style.color = '#D64545'; }
};
window.pmSaveAuto = async function () {
  const on = document.getElementById('pmAutoAtt').checked;
  const brs = ['평촌관', '산본관'].filter((b) => document.getElementById('pmAutoBr-' + b).checked);
  if (on && !brs.length) { alert('관을 하나 이상 골라 주세요.'); return; }
  try {
    await setDoc(doc(db, 'msgConfig', 'main'), { autoAttendance: on, autoBranches: brs }, { merge: true });
    pmCfg.autoAttendance = on; pmCfg.autoBranches = brs;
    showMsg('pmAutoMsg', on ? `✅ 켰습니다 — ${brs.join(' · ')} 학생이 등원·하원하면 앱이 없는 학부모님께 카톡(안 되면 문자)이 자동으로 가요.` : '자동 알림을 껐습니다. (앱 알림은 그대로 가요)', 'success');
    pmRenderStatus();
  } catch (e) { showMsg('pmAutoMsg', '저장 실패: ' + e.message, 'error'); }
};

// ══ 발송 기록 (선택한 관) ══
async function pmLoadLogs() {
  const el = document.getElementById('pmLogs'); if (!el) return;
  try {
    const qs = await getDocs(query(collection(db, 'msgLogs'), where('month', '==', pmToday().slice(0, 7))));
    const rows = []; qs.forEach((d) => { const x = d.data(); if (x.branch === pmBranch && x.sentAt) rows.push(x); });
    rows.sort((a, b) => (b.sentAt?.seconds || 0) - (a.sentAt?.seconds || 0));
    const chName = { kakao: '💬 카톡', sms: '✉️ 단문', lms: '✉️ 장문', app: '📱 앱' };
    el.innerHTML = rows.length ? rows.slice(0, 80).map((x) => `<div style="display:flex;gap:10px;font-size:12.5px;padding:6px 0;border-bottom:1px solid rgba(30,24,56,0.06);">
      <span style="color:var(--muted);width:92px;flex-shrink:0;">${x.sentAt.toDate().toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
      <b style="width:64px;flex-shrink:0;">${pmEsc(x.studentName || '')}</b>
      <span style="width:120px;flex-shrink:0;">${pmEsc(PM_KIND_NAME[x.type] || x.type)}${x.who === 'student' ? ' · 학생' : ''}</span>
      <span style="color:var(--muted);flex:1;">${pmEsc(x.key || '')}${x.by ? ' · ' + pmEsc(x.by) + (x.byRole === 'teacher' ? 'T' : '') : ''}</span>
      <span>${x.ok === false ? `<span style="color:#D64545;">실패 ${pmEsc(x.why || '')}</span>` : (chName[x.channel] || '')}</span></div>`).join('')
      : '<div style="color:var(--muted);font-size:13px;">이번 달 보낸 기록이 없습니다.</div>';
  } catch (e) { el.innerHTML = `<div style="color:var(--muted);font-size:13px;">기록을 불러오지 못했습니다: ${pmEsc(e.message)}</div>`; }
}
window.pmLoadLogs = pmLoadLogs;

// ══ 월별 정산 (관별 · 종류별 · 수단별 건수와 원가) ══
async function pmLoadSettle() {
  const el = document.getElementById('pmSettle'); if (!el) return;
  const m = document.getElementById('pmSettleMonth')?.value || pmToday().slice(0, 7);
  el.innerHTML = '<div style="color:var(--muted);font-size:13px;">불러오는 중…</div>';
  try {
    const qs = await getDocs(query(collection(db, 'msgLogs'), where('month', '==', m)));
    const tbl = {};   // 관 → 종류 → 수단 → {n, won}
    const tot = { 평촌관: { n: 0, won: 0 }, 산본관: { n: 0, won: 0 } };
    let fail = 0;
    qs.forEach((d) => {
      const x = d.data();
      if (x.pending) return;
      if (x.ok === false) { fail++; return; }
      const br = x.branch === '산본관' ? '산본관' : x.branch === '평촌관' ? '평촌관' : '기타';
      const k = x.type || '기타', ch = x.channel || '기타', n = x.count || 1, w = pmCostOf(x);
      ((tbl[br] = tbl[br] || {})[k] = tbl[br][k] || {});
      const c = (tbl[br][k][ch] = tbl[br][k][ch] || { n: 0, won: 0 }); c.n += n; c.won += w;
      if (tot[br]) { tot[br].n += n; tot[br].won += w; }
    });
    const chs = ['kakao', 'sms', 'lms', 'app'];
    const cell = 'padding:6px 8px;border-bottom:1px solid rgba(30,24,56,0.07);font-size:12.5px;text-align:right;';
    const head = 'padding:6px 8px;font-size:11.5px;color:var(--muted);text-align:right;border-bottom:1px solid rgba(30,24,56,0.12);';
    const brs = ['평촌관', '산본관', '기타'].filter((b) => tbl[b]);
    el.innerHTML = brs.length ? brs.map((b) => {
      const kinds = Object.keys(tbl[b]).sort((a, c) => Object.keys(PM_KIND_NAME).indexOf(a) - Object.keys(PM_KIND_NAME).indexOf(c));
      let sumN = 0, sumW = 0;
      const rows = kinds.map((k) => {
        let rn = 0, rw = 0;
        const tds = chs.map((ch) => { const c = tbl[b][k][ch]; if (c) { rn += c.n; rw += c.won; } return `<td style="${cell}">${c ? c.n.toLocaleString() : '<span style="color:var(--muted);">-</span>'}</td>`; }).join('');
        sumN += rn; sumW += rw;
        return `<tr><td style="${cell}text-align:left;">${pmEsc(PM_KIND_NAME[k] || k)}</td>${tds}<td style="${cell}font-weight:700;">${rn.toLocaleString()}</td><td style="${cell}font-weight:700;">${Math.round(rw * 1.1).toLocaleString()}원</td></tr>`;
      }).join('');
      return `<div style="margin-bottom:14px;"><div style="font-weight:800;color:${b === '산본관' ? '#C99A0A' : '#5B3FA6'};margin-bottom:4px;">${b}</div>
        <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;min-width:560px;">
        <thead><tr><th style="${head}text-align:left;">종류</th>${chs.map((ch) => `<th style="${head}">${PM_CH_NAME[ch]}</th>`).join('')}<th style="${head}">합계 건수</th><th style="${head}">비용(부가세 포함)</th></tr></thead>
        <tbody>${rows}<tr style="background:rgba(30,24,56,0.03);"><td style="${cell}text-align:left;font-weight:800;">합계</td>${chs.map(() => `<td style="${cell}"></td>`).join('')}<td style="${cell}font-weight:800;">${sumN.toLocaleString()}</td><td style="${cell}font-weight:800;">${Math.round(sumW * 1.1).toLocaleString()}원</td></tr></tbody></table></div></div>`;
    }).join('') + `<div style="font-size:12px;color:var(--muted);line-height:1.6;">· 비용은 보낸 시점의 건당 원가 × 건수(부가세 10% 포함)로 계산한 대략값이에요. 카톡을 못 받아 문자로 대체된 건은 실제로는 문자 요금이 나가요 — 정확한 금액은 솔라피 사용 내역과 맞춰 보세요.<br>· 앱 알림은 무료예요.${fail ? ` · 실패 ${fail}건은 비용에서 빠져 있어요.` : ''}</div>`
      : `<div style="color:var(--muted);font-size:13px;">${m.slice(0, 4)}년 ${Number(m.slice(5))}월 보낸 기록이 없습니다.</div>`;
  } catch (e) { el.innerHTML = `<div style="color:#D64545;font-size:13px;">정산을 불러오지 못했습니다: ${pmEsc(e.message)}</div>`; }
}
window.pmLoadSettle = pmLoadSettle;
