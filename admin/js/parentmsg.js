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
   - (Dec 10 2026) 보내기 화면: 카톡 보내기 / 문자 보내기, 휴대폰 모양 화면에 직접 쓰기,
     받는 사람은 반 · 선생님 · 학년 · 이름 검색으로 넣고 「결과 누적」으로 계속 쌓기
   모든 파일은 같은 전역 범위를 공유합니다 (db, studentsCache, httpsCallable 등)
   ═══════════════════════════════════════════════════════════ */
let pmBranch = '평촌관';
let pmParents = {};        // parentUid → parents 문서
let pmCfg = {};            // msgConfig/main
let pmSecretSet = false;
let pmInited = false;
// (Dec 10 2026) 보내기 화면 개편 — 카톡 / 문자 두 화면 + 받는 사람 고르기
let pmMode = 'kakao';          // 'kakao' | 'sms'
let pmTpl = 'att';             // 카톡 템플릿 종류 (숙제 · 주간성취도 · 월말보고서는 앱 알림으로만 — Dec 11 2026)
const pmRcpt = new Map();      // 받는 사람 — 학생 id → 학생 (넣은 순서)
let pmAccum = true;            // 결과 누적 (켜져 있으면 반·선생님·검색으로 넣을 때 계속 쌓임)
let pmWho = { parent: true, student: false };
let pmWhoAuto = false;
let pmAutoBy = {};             // 자동 채우기 — 「종류|날짜(주·월)|관」마다 { type, key, branch, map: 학생 id → 칸 값, logged } (Dec 11 2026: 템플릿을 빨리 바꿔도 섞이지 않게)
const pmCommon = {};           // 템플릿별 노란 칸에 직접 쓴 값
const pmAppMode = {};          // 템플릿별 앱 알림 학부모 처리 (skip · app · kakao)
let pmPrevSid = '';            // 미리보기 중인 학생
let pmSearchHits = [];
let pmQ = '';                  // 학생 검색어
let pmSmsText = '';
let pmTestNo = '';
let pmSending = false;
let pmFails = [];               // 카톡 못 받은 번호 (msgKakaoFails)
let pmFailsAt = null;
let pmFailAuto = false;        // 탭 열 때 한 번 자동 확인

const PM_TYPES = {
  hw:      { label: '숙제',        icon: '' },
  att:     { label: '출결',        icon: '' },
  weekly:  { label: '주간성취도',  icon: '' },
  monthly: { label: '월말보고서',  icon: '' },
  clinic:  { label: '토요클리닉',  icon: '' },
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
  // (2026.12.12) 범용 안내 5종 — 서버 messaging.js 와 같은 글
  notice:  '[송우찬수학학원 #{관}] 안내 말씀드립니다.\n\n#{학생} 학부모님, 안녕하세요.\n#{내용}\n\n문의: #{연락처}',
  change:  '[송우찬수학학원 #{관}] 수업 일정 변경 안내\n\n#{학생} 학생의 수업 일정이 아래와 같이 변경되었습니다.\n- 변경 전: #{변경전}\n- 변경 후: #{변경후}\n- 사유: #{사유}\n\n문의: #{연락처}',
  makeup:  '[송우찬수학학원 #{관}] 보강 안내\n\n#{학생} 학생의 보강 일정을 안내드립니다.\n- 일시: #{일시}\n- 내용: #{내용}\n\n참석이 어려우시면 학원으로 연락 부탁드립니다.\n문의: #{연락처}',
  consult: '[송우찬수학학원 #{관}] 상담 일정 안내\n\n#{학생} 학부모님, 요청하신 상담 일정을 안내드립니다.\n- 일시: #{일시}\n- 방법: #{방법}\n\n일정 변경이 필요하시면 학원으로 연락 부탁드립니다.\n문의: #{연락처}',
  confirm: '[송우찬수학학원 #{관}] 확인 요청드립니다.\n\n#{학생} 학부모님, 아래 내용 확인 부탁드립니다.\n#{내용}\n\n회신 기한: #{기한}\n문의: #{연락처}',
  // (Dec 15 2026) 안내문 등록 안내 — 「공지사항」에서 안내문을 올릴 때 앱이 없는 학부모에게만 (버튼: 앱스토어 · 플레이스토어)
  appnotice: '[송우찬수학학원 #{관}] 안내문 등록 안내\n\n#{학생} 학생 학부모님, 학원 안내문이 등록되었습니다.\n\n■ 안내문 : #{안내문}\n■ 등록일 : #{등록일}\n\n안내문은 송우찬수학학원 앱에서 확인하실 수 있습니다.\n앱 첫 로그인 : 아이디 학생 이름 / 비밀번호 학부모 휴대폰 번호\n\n문의: #{연락처}',
};
const PM_GENERAL = ['notice', 'change', 'makeup', 'consult', 'confirm'];   // (2026.12.12) 범용 안내 — 날짜 · 자동 채우기 없이 노란 칸에 직접 씀
const PM_TPL_NAME = { hw: '숙제 안내', att: '출결 안내', clinic: '토요클리닉 안내', weekly: '주간성취도 안내', monthly: '월말보고서 안내', in: '등원 안내', out: '하원 안내', notice: '학원 안내', change: '수업 일정 변경 안내', makeup: '보강 안내', consult: '상담 일정 안내', confirm: '확인 요청', appnotice: '안내문 등록 안내' };
const PM_DEFAULT_PRICE = { kakao: 13, sms: 18, lms: 45, app: 0 };  // 건당 원가(부가세 별도) 기본값 — 연동 설정에서 바꿈
const pmPrice = (ch) => { const p = pmCfg.prices || {}; const v = Number(p[ch]); return p[ch] !== '' && p[ch] != null && Number.isFinite(v) ? v : (PM_DEFAULT_PRICE[ch] || 0); };
// 기록 한 줄의 원가 (보낸 시점에 저장된 cost 가 있으면 그것, 예전 기록은 수단 × 지금 단가)
const pmCostOf = (x) => (x.ok === false ? 0 : (typeof x.cost === 'number' ? x.cost : (x.count || 1) * pmPrice(x.channel)));
const PM_KIND_NAME = { hw: '숙제', att: '출결', clinic: '토요클리닉', weekly: '주간성취도', monthly: '월말보고서', inout: '등원·하원(자동)', absent: '미등원 알림', late: '지각 알림', free: '직접 쓴 문자', notice: '학원 안내', change: '일정 변경', makeup: '보강', consult: '상담 일정', confirm: '확인 요청', appnotice: '안내문(앱 확인)' };
const PM_CH_NAME = { kakao: '카톡', sms: '단문 문자', lms: '장문 문자', app: '앱 알림' };

const pmEsc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pmDigits = (v) => String(v || '').replace(/[^0-9]/g, '');
const pmFill = (t, v) => t.replace(/#\{([^}]+)\}/g, (m, k) => (v[k] != null && String(v[k]).trim() !== '' ? String(v[k]) : '-'));
const pmPhoneFmt = (p) => { const d = pmDigits(p); if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`; if (d.length === 10) return d.startsWith('02') ? `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6)}` : `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`; return d; };
function pmToday() {
  const k = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul' }));
  return `${k.getFullYear()}-${String(k.getMonth() + 1).padStart(2, '0')}-${String(k.getDate()).padStart(2, '0')}`;
}
const pmMD = (ds) => { const d = new Date(ds + 'T00:00:00'); return `${d.getMonth() + 1}월 ${d.getDate()}일(${'일월화수목금토'[d.getDay()]})`; };
const pmIsMaster = () => (window.currentAdmin && window.currentAdmin.role) !== 'office';

// 주차 (선생님 페이지와 같은 계산)
function pmMonday(off) { const d = new Date(); const day = d.getDay(); const m = new Date(d); m.setHours(0, 0, 0, 0); m.setDate(d.getDate() - (day === 0 ? 6 : day - 1) - 7 * off); return m; }
function pmWeekKey(off) { const m = pmMonday(off); const y = m.getFullYear(); const st = new Date(y, 0, 1); return `${y}-W${String(Math.ceil(((m - st) / 86400000 + st.getDay() + 1) / 7)).padStart(2, '0')}`; }
// (2026.12.30) 카톡 문구에 「12월 3주차」 대신 날짜를 씀 — 「12월 21~27일 주간」, 달이 바뀌는 주는 「12월 28일~1월 3일 주간」
//   카카오에 등록된 틀(#{주차} 성취도 안내드립니다)은 그대로라 다시 심사받지 않아도 됨. 틀의 칸 이름 「주차」는 바꾸면 안 됨
function pmWeekName(off) { const m = pmMonday(off); const s = new Date(m); s.setDate(m.getDate() + 6); const a = `${m.getMonth() + 1}월 ${m.getDate()}`; return m.getMonth() === s.getMonth() ? `${a}~${s.getDate()}일 주간` : `${a}일~${s.getMonth() + 1}월 ${s.getDate()}일 주간`; }
const pmMdShort = (d) => `${d.getMonth() + 1}/${d.getDate()}`;
function pmWeekRange(off) { const m = pmMonday(off); const s = new Date(m); s.setDate(m.getDate() + 6); return `${pmMdShort(m)}~${pmMdShort(s)}`; }
function pmWeekLabel(off) { const m = pmMonday(off); const s = new Date(m); s.setDate(m.getDate() + 6); const f = (d) => `${d.getMonth() + 1}월 ${d.getDate()}일`; return `${f(m)}~${f(s)}`; }

// 학생 한 명의 받는 방법 (서버와 같은 규칙)
// (Dec 11 2026) 학부모 앱 알림을 받을 수 있는지 — 서버(앱 알림 · 카톡 발송)와 같은 기준
//   이 학생에 연결된 학부모 계정 모두(studentId · parentUid · parentUids)의 fcmToken · fcmTokens + 예전 parentFcmToken
function pmParentHasApp(s) {
  const has = (x) => !!(x && ((typeof x.fcmToken === 'string' && x.fcmToken) || (Array.isArray(x.fcmTokens) && x.fcmTokens.some(Boolean))));
  if (typeof s.parentFcmToken === 'string' && s.parentFcmToken) return true;
  const ids = [s.parentUid, ...(Array.isArray(s.parentUids) ? s.parentUids : [])].filter(Boolean);
  if (ids.some((id) => has(pmParents[id]))) return true;
  return Object.values(pmParents).some((x) => x && x.studentId === s.id && has(x));
}
// 연결된 학부모 계정 중 알림을 직접 꺼 둔 계정(fcmToken 빈 글자)이 있는지
function pmParentMuted(s) {
  const ids = new Set([s.parentUid, ...(Array.isArray(s.parentUids) ? s.parentUids : [])].filter(Boolean));
  return Object.keys(pmParents).some((id) => { const x = pmParents[id]; return x && (ids.has(id) || x.studentId === s.id) && x.fcmToken === ''; });
}
// (Dec 11 2026) 앱 → 카톡 순서. 앱 알림을 꺼 둔 분은 카톡으로 돌리지 않음. 카톡은 등록된 학부모 번호로만
function pmRoute(s) {
  if (s.status === '퇴원') return { ch: 'skip', why: '퇴원' };
  if ((s.msgMode || 'auto') === 'none') return { ch: 'skip', why: '보내지 않음' };
  if (pmParentHasApp(s)) return { ch: 'app', phone: pmDigits(s.parentPhone) };
  if (pmParentMuted(s)) return { ch: 'skip', why: '앱 알림 꺼 둠', soft: true };
  const p = pmDigits(s.parentPhone);
  return p.length >= 10 ? { ch: 'kakao', phone: p } : { ch: 'skip', why: '학부모 번호 없음' };
}
function pmBadge(r) {
  const st = 'display:inline-block;padding:2px 9px;border-radius:999px;font-size:11.5px;font-weight:700;white-space:nowrap;';
  if (r.ch === 'app') return `<span style="${st}background:rgba(46,158,91,0.12);color:#2E9E5B;">앱 알림</span>`;
  if (r.ch === 'kakao') return `<span style="${st}background:#FEE500;color:#3A1D1D;">카톡</span>`;
  if (r.ch === 'sms') return `<span style="${st}background:rgba(91,63,166,0.12);color:#5B3FA6;">문자</span>`;
  return `<span style="${st}background:rgba(30,24,56,0.06);color:var(--muted);">— ${pmEsc(r.why || '없음')}</span>`;
}

// (2026.12.17) 학생 명단이 바뀌면(JOIN에서 입학 등) 학부모 발송 화면 검색 · 목록도 바로 다시 그림
window.addEventListener('swc-students', () => {
  if (!pmInited) return;
  try { const q = document.getElementById('pmPickQ'); if (q && q.value.trim()) pmSearch(); } catch (e) {}
  try { pmRenderPickers(); } catch (e) {}
  try { pmRenderStatus(); } catch (e) {}
  try { if (document.getElementById('pmRouteList')) pmRenderRouteList(); } catch (e) {}
});
// ══ 탭 열기 ══
window.initParentMsgTab = async function () {
  if (!studentsCache.length) await loadStudents();
  await pmLoadBase();
  pmInjectCss();
  if (!pmInited) {
    pmInited = true;
    document.getElementById('pmDate').value = pmToday();
    const wk = document.getElementById('pmWeek');
    pmFillWeeks();
    const t = pmToday(); const d = new Date(t.slice(0, 7) + '-01T00:00:00'); d.setMonth(d.getMonth() - 1);
    document.getElementById('pmMonth').value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const sm = document.getElementById('pmSettleMonth'); if (sm) sm.value = pmToday().slice(0, 7);
    pmApplyDefaults();
  }
  pmFillWeeks();   // 화면을 켜 둔 채 월요일이 되면 새 주간으로 바뀜
  pmLoadWeekStat();
  pmSyncUI();
  pmRenderStatus();
  pmRenderPickers();
  pmRenderCompose();
  pmRenderSettings();
  pmRenderRouteList();
  pmLoadLogs();
  pmLoadSettle();
  pmLoadFails(!pmFailAuto); pmFailAuto = true;
  // (Dec 11 2026) 토요클리닉 조회 화면의 「이 내용으로 학부모 발송」 — 같은 관 · 같은 토요일로 열고 학생을 넣어 둠
  const pend = window.pmPending; window.pmPending = null;
  if (pend && pend.date) {
    if (pend.branch && pend.branch !== pmBranch) {
      pmBranch = pend.branch; pmRcpt.clear(); pmAutoBy = {}; pmPrevSid = ''; pmSearchHits = []; pmQ = '';
      pmSyncUI(); pmRenderStatus(); pmRenderPickers(); pmRenderRouteList(); pmLoadLogs(); pmRenderFails();
    }
    const di = document.getElementById('pmDate'); if (di) di.value = pend.date;
    pmSetTpl(pend.tpl || 'clinic');
    pmDateChanged();
    await pmFetchAuto();
    if (pend.addAll) { pmAddAuto(false); showMsg('pmMsg', `${pmBranch} ${pmSatLabel(pend.date)} 토요클리닉 내용을 불러와 받는 사람에 넣었어요. 「보내기」를 누르면 미리보기가 떠요.`, 'success'); }
    try { document.getElementById('pmPhone').scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
    return;
  }
  if (PM_AUTOABLE[pmTpl] && !pmAutoNow()) pmFetchAuto();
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

window.pmSetBranch = function (b) {
  if (b === pmBranch) return;
  if (pmRcpt.size && !confirm(`받는 사람 ${pmRcpt.size}명이 골라져 있어요. ${b}으로 바꾸면 목록이 비워져요. 바꿀까요?`)) return;
  pmBranch = b; pmRcpt.clear(); pmAutoBy = {}; pmPrevSid = ''; pmSearchHits = [];
  pmQ = '';
  pmSyncUI(); pmRenderStatus(); pmRenderPickers(); pmRenderCompose(); pmRenderRouteList(); pmLoadLogs(); pmRenderFails();
  if (PM_AUTOABLE[pmTpl]) pmFetchAuto();   // 그 관 자료로 다시 불러옴
};
function pmSyncUI() {
  document.querySelectorAll('[data-pmbr]').forEach((el) => el.classList.toggle('active', el.dataset.pmbr === pmBranch));
  document.querySelectorAll('[data-pmmode]').forEach((el) => el.classList.toggle('active', el.dataset.pmmode === pmMode));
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
      <span style="font-weight:800;">${pmCfg.enabled ? '<span style="color:#2E9E5B;">▶ 발송 중</span>' : '<span style="color:#D64545;">발송 시작 전 (실제로 보내지지 않아요)</span>'}</span>
      <span style="font-size:12.5px;color:var(--muted);">카톡 템플릿 ${tplOk}/${tplAll} 등록${tplOk < tplAll && ready ? ' (등록 전 종류는 문자로 나가요)' : ''}</span>
      <span style="font-size:12.5px;color:var(--muted);">· 등원·하원 자동 알림 ${pmCfg.autoAttendance ? '<b style="color:#2E9E5B;">켜짐</b>' : '꺼짐'}</span>
      ${pmIsMaster() && last != null ? `<span style="font-size:12.5px;${low > 0 && last < low ? 'color:#D64545;font-weight:800;' : 'color:var(--muted);'}">· 충전 잔액 ${Math.round(last).toLocaleString()}원${low > 0 && last < low ? ' — 충전이 필요해요' : ''}</span>` : ''}
    </div>
    <div style="margin-top:8px;font-size:13px;"><b id="pmBrTag">${pmEsc(pmBranch)}</b> 재원생 ${list.length}명 받는 방법 —
      앱 알림 <b>${cnt.app}</b> · 카톡 <b>${cnt.kakao}</b> · 보내지 않음 <b>${cnt.skip}</b> <span style="color:var(--muted);font-size:12px;">(앱 알림 꺼 둠 · 「보내지 않음」 · 번호 없음)</span></div>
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

// ══════════════════════════════════════════════════════════
//   보내기 (Dec 10 2026 개편) — 카톡 보내기 / 문자 보내기 두 화면
//   왼쪽: 받는 사람 고르기 (반 · 선생님 · 학년 · 이름 검색, 「결과 누적」이 켜져 있으면 계속 쌓임)
//   오른쪽: 휴대폰 모양 화면 — 카톡은 알림톡 말풍선의 노란 칸에 직접 쓰고, 문자는 문자 입력창에 직접 씀
// ══════════════════════════════════════════════════════════
const PM_TPL_ORDER = ['hw', 'att', 'weekly', 'monthly', 'clinic', 'in', 'out', 'notice', 'change', 'makeup', 'consult', 'confirm'];
const PM_TPL_SHORT = { hw: '숙제', att: '출결', weekly: '주간성취도', monthly: '월말보고서', clinic: '토요클리닉', in: '등원', out: '하원', notice: '학원 안내', change: '일정 변경', makeup: '보강', consult: '상담 일정', confirm: '확인 요청' };
const PM_FIXED = ['학생', '관', '연락처'];             // 학생마다 자동으로 들어가는 칸
const PM_AUTOABLE = { hw: 1, att: 1, weekly: 1, monthly: 1, clinic: 1 };   // 「학생별 내용 자동 채우기」가 되는 종류
const PM_PH = { 숙제: '숙제 내용', 출결: '예: 등원 17:58 · 하원 21:05', 날짜: '날짜', 주차: '예: 12월 21~27일 주간', 과제: '상 · 중 · 하', 태도: '상 · 중 · 하', 클리닉: '상 · 중 · 하', 코멘트: '선생님 말씀', 시간: '예: 17:58', 교재: '지참 교재', 내용: '클리닉 내용', 변경전: '예: 12월 15일(월) 18:00', 변경후: '예: 12월 16일(화) 18:00', 사유: '변경 사유', 일시: '예: 12월 20일(토) 14:00', 방법: '예: 학원 방문 · 전화', 기한: '예: 12월 18일(목)까지' };
const PM_PH_BY = { notice: { 내용: '안내할 내용' }, makeup: { 내용: '보강 내용' }, confirm: { 내용: '확인할 내용' } };
const pmVarsOf = (t) => [...new Set((PM_TPL[t].match(/#\{([^}]+)\}/g) || []).map((x) => x.slice(2, -1)))];
// (2026.12.11) 주간성취도 · 월말보고서는 초 · 중등만 — 고등부 · N수 · 과외반은 받는 사람 목록 · 검색 · 반별 · 선생님별에서 아예 안 보임
const pmReportTpl = () => pmTpl === 'weekly' || pmTpl === 'monthly';
const pmReportTarget = (s) => { const g = String(s?.grade || '').trim(); return !(g.startsWith('고') || /N수|재수|졸업/.test(g)) && !/^고|과외/.test(String(s?.classGroup || '')); };
// (2026.12.11) 토요클리닉은 선생님이 그 토요일 클리닉을 입력한 학생만 (해당없음 · 빈 내용은 아예 안 보임)
const pmClinicOk = (s) => { if (pmTpl !== 'clinic') return true; const au = typeof pmAutoNow === 'function' ? pmAutoNow() : null; return !!(au && au.map && au.map.has(s.id)); };
const pmActive = () => studentsCache.filter((s) => s.branch === pmBranch && s.status !== '퇴원' && (!pmReportTpl() || pmReportTarget(s)) && pmClinicOk(s));
const pmContact = (br) => { const fb = pmCfg.fromByBranch || {}; return pmPhoneFmt(fb[br] || pmCfg.from || ''); };
const pmBytes = (t) => { let n = 0; for (const ch of String(t)) n += ch.charCodeAt(0) > 127 ? 2 : 1; return n; };
const pmNowLabel = () => { const k = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul' })); const h = k.getHours(); return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(k.getMinutes()).padStart(2, '0')}`; };
const pmDayLabel = () => { const d = new Date(pmToday() + 'T00:00:00'); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`; };
const pmSatLabel = (ds) => { const d = new Date(ds + 'T00:00:00'); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`; };
const pmSmsPrefix = (br) => `[송우찬수학학원 ${br || ''}]\n`.replace('학원 ]', '학원]');
const pmFillLoose = (t, s) => String(t).replace(/#\{학생\}/g, s ? s.name : '홍길동').replace(/#\{관\}/g, s ? s.branch : pmBranch);

function pmInjectCss() {
  if (document.getElementById('pmCss')) return;
  const st = document.createElement('style'); st.id = 'pmCss';
  st.textContent = `
  .pm-modes{display:flex;gap:8px;margin-bottom:14px;}
  .pm-mode{flex:1;max-width:220px;padding:12px 14px;border-radius:12px;border:2px solid rgba(30,24,56,0.12);background:#fff;font-family:inherit;font-size:14.5px;font-weight:800;cursor:pointer;color:var(--muted);display:flex;align-items:center;justify-content:center;gap:8px;}
  .pm-mode .dot{padding:0 6px;height:22px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;}
  .pm-mode[data-pmmode="kakao"] .dot{background:#FEE500;color:#3A1D1D;}
  .pm-mode[data-pmmode="sms"] .dot{background:#4F7CFF;color:#fff;}
  .pm-mode.active[data-pmmode="kakao"]{border-color:#E5CF00;background:#FFFBE0;color:#3A1D1D;}
  .pm-mode.active[data-pmmode="sms"]{border-color:#4F7CFF;background:#EEF3FF;color:#1F3FA8;}
  .pm-grid{display:grid;grid-template-columns:minmax(330px,400px) minmax(300px,1fr);gap:18px;align-items:start;}
  @media (max-width:900px){.pm-grid{grid-template-columns:1fr;}}
  .pm-box{border:1px solid rgba(30,24,56,0.1);border-radius:12px;padding:12px 14px;margin-bottom:12px;background:#fff;}
  .pm-box-h{font-size:13.5px;font-weight:800;margin-bottom:10px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;}
  .pm-row{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px;}
  .pm-in{box-sizing:border-box;padding:8px 10px;border:1px solid rgba(30,24,56,0.15);border-radius:8px;font-family:inherit;font-size:13px;background:#fff;color:var(--off-white);}
  .pm-sel{flex:1;min-width:150px;}
  .pm-b{padding:8px 11px;border:1px solid rgba(30,24,56,0.15);border-radius:8px;background:#fff;font-family:inherit;font-size:12.5px;font-weight:700;cursor:pointer;white-space:nowrap;color:var(--off-white);}
  .pm-b:hover{background:rgba(30,24,56,0.04);}
  .pm-acc{border-color:#2E9E5B;color:#2E9E5B;background:rgba(46,158,91,0.07);}
  .pm-acc.off{border-color:rgba(30,24,56,0.15);color:var(--muted);background:#fff;}
  .pm-brbtn{border:none;background:#fff;padding:5px 14px;font-family:inherit;font-size:13px;font-weight:800;cursor:pointer;color:var(--muted);}
  .pm-brbtn[data-pmbr="평촌관"].active{background:#5B3FA6;color:#fff;} .pm-brbtn[data-pmbr="산본관"].active{background:#C99A0A;color:#fff;}
  .pm-ptabs{display:flex;gap:0;border:1px solid rgba(30,24,56,0.12);border-radius:10px;overflow:hidden;margin-bottom:12px;}
  .pm-ptab{flex:1;padding:10px 6px;border:none;background:#fff;font-family:inherit;font-size:13.5px;font-weight:800;color:var(--muted);cursor:pointer;border-right:1px solid rgba(30,24,56,0.08);}
  .pm-ptab:last-child{border-right:none;}
  .pm-ptab.active{background:#5B3FA6;color:#fff;}
  .pm-groups{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:7px;max-height:300px;overflow-y:auto;}
  .pm-grp{display:flex;align-items:center;gap:7px;padding:9px 10px;border:1.5px solid rgba(30,24,56,0.12);border-radius:10px;background:#fff;font-family:inherit;font-size:13px;cursor:pointer;text-align:left;color:var(--off-white);}
  .pm-grp b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700;} .pm-grp b small{font-weight:500;color:var(--muted);}
  .pm-grp .n{color:var(--muted);font-size:11.5px;white-space:nowrap;}
  .pm-grp .ck{width:18px;height:18px;border-radius:5px;border:1.5px solid rgba(30,24,56,0.25);display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:900;flex-shrink:0;}
  .pm-grp.on{border-color:#5B3FA6;background:rgba(91,63,166,0.07);} .pm-grp.on .ck{background:#5B3FA6;border-color:#5B3FA6;color:#fff;}
  .pm-grp.part{border-color:rgba(91,63,166,0.45);} .pm-grp.part .ck{border-color:#5B3FA6;color:#5B3FA6;}
  .pm-hits{border:1px solid rgba(30,24,56,0.1);border-radius:8px;max-height:230px;overflow-y:auto;margin-top:6px;}
  .pm-hit{display:flex;align-items:center;gap:8px;padding:7px 10px;font-size:13px;border-bottom:1px solid rgba(30,24,56,0.06);cursor:pointer;}
  .pm-hit:hover{background:rgba(91,63,166,0.05);}
  .pm-hit small{color:var(--muted);}
  .pm-rl{max-height:420px;overflow-y:auto;}
  .pm-r{display:flex;align-items:center;gap:8px;padding:7px 6px;border-bottom:1px solid rgba(30,24,56,0.06);font-size:13px;cursor:pointer;border-radius:6px;}
  .pm-r:hover{background:rgba(30,24,56,0.03);}
  .pm-r.prev{background:rgba(254,229,0,0.16);}
  .pm-r .x{margin-left:auto;border:none;background:none;color:var(--muted);font-size:16px;cursor:pointer;padding:0 4px;}
  .pm-chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;}
  .pm-phone{width:100%;max-width:370px;margin:0 auto;background:#16151B;border-radius:42px;padding:11px;box-shadow:0 14px 40px rgba(30,24,56,0.22);}
  .pm-scr{border-radius:32px;overflow:hidden;height:640px;display:flex;flex-direction:column;position:relative;}
  .pm-sb{display:flex;justify-content:space-between;padding:10px 22px 4px;font-size:12px;font-weight:700;}
  .pm-k{background:#BACEE0;color:#222;}
  .pm-kh{display:flex;align-items:center;gap:10px;padding:8px 14px 10px;font-size:15px;}
  .pm-kh b{flex:1;font-weight:700;} .pm-back{font-size:26px;line-height:1;font-weight:300;}
  .pm-chat{flex:1;overflow-y:auto;padding:6px 12px 14px;}
  .pm-day{text-align:center;margin:6px 0 12px;} .pm-day span{display:inline-block;background:rgba(0,0,0,0.12);color:#fff;font-size:11px;padding:3px 10px;border-radius:999px;}
  .pm-mrow{display:flex;gap:8px;align-items:flex-start;}
  .pm-av{width:38px;height:38px;border-radius:14px;object-fit:cover;background:#5B3FA6;flex-shrink:0;}
  .pm-nm{font-size:12px;color:#444;margin-bottom:4px;}
  .pm-bw{display:flex;align-items:flex-end;gap:5px;}
  .pm-tm{font-size:10px;color:#556;white-space:nowrap;}
  .pmk-b{background:#fff;border-radius:4px 14px 14px 14px;overflow:hidden;width:250px;max-width:calc(100vw - 140px);box-shadow:0 1px 1px rgba(0,0,0,0.05);}
  .pmk-h{background:#FEE500;padding:9px 14px;font-size:13px;font-weight:800;color:#3A1D1D;}
  .pmk-body{padding:13px 14px 15px;font-size:13px;line-height:1.62;white-space:pre-wrap;word-break:keep-all;overflow-wrap:anywhere;color:#222;}
  .pmv{border-radius:4px;padding:0 2px;}
  .pmv-fix{background:rgba(91,63,166,0.11);color:#4A2F95;font-weight:700;}
  .pmv-auto{background:rgba(46,158,91,0.13);color:#1E7A45;}
  .pmv-ed{background:#FFF4A8;border-bottom:2px solid #E5CF00;outline:none;cursor:text;min-width:28px;display:inline;}
  .pmv-ed:focus{background:#FFEB66;}
  .pmv-ed:empty:before{content:attr(data-ph);color:#A39540;}
  .pm-kin{display:flex;align-items:center;gap:8px;background:#fff;padding:9px 10px 14px;}
  .pm-plus{width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#999;font-size:20px;flex-shrink:0;}
  .pm-fake{flex:1;background:#F3F3F3;border-radius:18px;padding:8px 13px;font-size:12px;color:#999;}
  .pm-ksend{background:#FEE500;color:#3A1D1D;border:none;border-radius:16px;padding:8px 13px;font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap;}
  .pm-ksend:disabled,.pm-ssend:disabled{opacity:0.45;cursor:default;}
  .pm-s{background:#fff;color:#111;}
  .pm-sh{display:flex;align-items:center;gap:10px;padding:8px 14px 10px;border-bottom:1px solid #EEE;}
  .pm-sh b{display:block;font-size:15px;} .pm-sh small{display:block;font-size:11px;color:#888;margin-top:1px;}
  .pm-sch{background:#fff;}
  .pm-sday{text-align:center;font-size:11px;color:#999;margin:6px 0 12px;}
  .pm-srow{display:flex;justify-content:flex-end;align-items:flex-end;gap:5px;}
  .pms-b{background:#4F7CFF;color:#fff;border-radius:18px 18px 4px 18px;padding:9px 13px;font-size:13.5px;line-height:1.55;max-width:255px;white-space:pre-wrap;word-break:keep-all;overflow-wrap:anywhere;}
  .pms-b.empty{background:#E9EDF8;color:#8A93AE;}
  .pm-sinfo{text-align:right;font-size:11px;color:#888;margin-top:5px;}
  .pm-sins{display:flex;gap:6px;padding:6px 12px 0;}
  .pm-sins button{border:1px solid #DCE3F5;background:#F4F7FF;color:#3657C7;border-radius:999px;padding:4px 10px;font-family:inherit;font-size:11.5px;font-weight:700;cursor:pointer;}
  .pm-sin{display:flex;align-items:flex-end;gap:8px;padding:8px 10px 14px;}
  .pm-sin textarea{flex:1;resize:none;border:none;background:#F1F2F6;border-radius:20px;padding:10px 14px;font-family:inherit;font-size:13.5px;line-height:1.45;max-height:150px;outline:none;color:#111;}
  .pm-ssend{width:38px;height:38px;border-radius:50%;border:none;background:#4F7CFF;color:#fff;font-size:18px;font-weight:900;cursor:pointer;flex-shrink:0;}
  .pm-nav{display:flex;align-items:center;justify-content:center;gap:10px;margin:10px 0 2px;font-size:12.5px;color:var(--muted);}
  .pm-nav button{border:1px solid rgba(30,24,56,0.15);background:#fff;border-radius:6px;padding:3px 9px;cursor:pointer;font-family:inherit;}
  .pm-under{margin-top:12px;font-size:12.5px;}
  .pm-sum{background:rgba(30,24,56,0.03);border-radius:10px;padding:10px 12px;line-height:1.7;}
  .pm-go{width:100%;margin-top:10px;padding:13px;border:none;border-radius:12px;font-family:inherit;font-size:14.5px;font-weight:800;cursor:pointer;}
  .pm-go.k{background:#FEE500;color:#3A1D1D;} .pm-go.s{background:#4F7CFF;color:#fff;}
  .pm-go:disabled{opacity:0.45;cursor:default;}
  .pm-test{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:10px;padding-top:10px;border-top:1px dashed rgba(30,24,56,0.15);}
  .pm-warn{color:#C8541F;font-size:12px;margin-top:6px;line-height:1.5;}
  `;
  document.head.appendChild(st);
}

// ══ 주간성취도 — 지금 보낼 한 주만 (2026.12.30) ══
//   보낼 것은 늘 「지난주」 하나. 이번 주 것은 다음 주 월요일에 선생님이 쓰므로 그 전에는 목록에 없음
//   선생님이 쓴 것이 다 나가면 「완료」, 월요일에 새 주간이 열리면 「새로 옴」 표시. 예전 주간은 「지난 기록 보기」로만
let pmWk = { key: '', done: null, sent: null, at: 0, err: '' }, pmWkOld = false;
const pmWeekOff = () => Math.max(0, document.getElementById('pmWeek')?.selectedIndex ?? 0) + 1;
function pmFillWeeks() {
  const wk = document.getElementById('pmWeek'); if (!wk || wk.dataset.first === pmWeekKey(1)) return;
  const keep = pmWkOld ? wk.value : '';
  wk.innerHTML = Array.from({ length: 7 }, (_, i) => `<option value="${pmWeekKey(i + 1)}">${pmWeekName(i + 1)}${i ? '' : ' (지금 보낼 것)'}</option>`).join('');
  wk.dataset.first = pmWeekKey(1);
  wk.value = keep && [...wk.options].some((o) => o.value === keep) ? keep : pmWeekKey(1);
  pmApplyDefaults();
}
async function pmLoadWeekStat() {
  const key = pmWeekKey(1);
  try {
    const [ws, ls] = await Promise.all([
      getDocs(query(collection(db, 'weeklyReports'), where('weekKey', '==', key))),
      getDocs(query(collection(db, 'msgLogs'), where('type', '==', 'weekly'), where('key', '==', key))),
    ]);
    const done = new Set(), sent = new Set();
    ws.forEach((d) => { const x = d.data(); if (x.studentId) done.add(x.studentId); });
    ls.forEach((d) => { const x = d.data(); if (x.ok && x.studentId && x.who !== 'student') sent.add(x.studentId); });
    pmWk = { key, done, sent, at: Date.now(), err: '' };
  } catch (e) { console.warn('[주간성취도 발송 현황]', e); pmWk = { key, done: null, sent: null, at: Date.now(), err: e.message }; }
  pmRenderWeekBox();
}
// 관 하나의 현황 → { state: before 작성 전 · writing 쓰는 중 · send 보낼 것 있음 · done 완료 · none 쓴 것 없음, rows: 선생님별 }
function pmWeekStat(br) {
  if (!pmWk.done || pmWk.key !== pmWeekKey(1)) return null;
  const off = window.swcOff, t = pmToday(), mon = off ? off.mondayOf(t) : '';
  const m = new Map();
  studentsCache.filter((s) => s.branch === br && s.status !== '퇴원' && s.teacherUid && pmReportTarget(s)).forEach((s) => {
    if (!m.has(s.teacherUid)) m.set(s.teacherUid, { name: s.teacherName || (teachersCache.find((x) => x.id === s.teacherUid) || {}).name || '선생님', all: 0, wrote: 0, left: 0, sent: 0 });
    const r = m.get(s.teacherUid); r.all++;
    if (!pmWk.done.has(s.id)) return; r.wrote++;
    if (pmWk.sent.has(s.id)) r.sent++; else if (pmRoute(s).ch === 'kakao') r.left++;   // 앱 쓰는 분은 앱 알림으로 받으므로 카톡 대상이 아님
  });
  const rows = [...m.values()].map((r) => {
    const w = off ? off.weeklyDays(mon, br, r.name) : null, start = w ? (w.from || w.write) : '', end = w ? w.write : '';
    const open = w ? !!end && t <= end : new Date(t + 'T00:00:00').getDay() === 1;   // 아직 쓸 수 있는 날인지
    const state = r.left ? 'send' : r.wrote < r.all && open ? (start && t < start ? 'before' : 'writing') : r.wrote ? 'done' : 'none';
    return { ...r, state, start };
  }).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const has = (k) => rows.some((r) => r.state === k);
  const state = has('send') ? 'send' : has('writing') ? 'writing' : has('before') ? 'before' : has('done') ? 'done' : 'none';
  return { state, rows, left: rows.reduce((a, r) => a + r.left, 0), miss: rows.reduce((a, r) => a + r.all - r.wrote, 0), start: rows.map((r) => r.start).filter(Boolean).sort()[0] || '' };
}
function pmNextWeekText() {
  const off = window.swcOff; let d = '';
  if (off) d = off.weeklyDays(off.addDays(off.mondayOf(pmToday()), 7), pmBranch).write;
  if (!d) { const m = pmMonday(-1); d = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}-${String(m.getDate()).padStart(2, '0')}`; }
  return `다음 주간성취도(${pmWeekName(0)})는 ${pmMD(d)}에 선생님이 쓰면 여기에 새로 뜹니다.`;
}
function pmRenderWeekBox() {
  const st = pmWeekStat(pmBranch);
  // 「주간성취도」 단추 옆 표시
  const tab = document.querySelector('[data-pmtpl="weekly"]');
  if (tab) {
    const k = st && st.state, b = k === 'done' ? ['완료', '#2E9E5B'] : k === 'send' || k === 'writing' ? ['새로 옴', '#D64545'] : null;
    tab.innerHTML = '주간성취도' + (b ? ` <span style="display:inline-block;margin-left:4px;padding:1px 7px;border-radius:999px;background:${b[1]};color:#fff;font-size:11px;font-weight:800;">${b[0]}</span>` : '');
  }
  const wk = document.getElementById('pmWeek'); if (wk) wk.style.display = pmWkOld ? '' : 'none';
  const lb = document.getElementById('pmWeekNow'); if (lb) { lb.style.display = pmWkOld ? 'none' : ''; lb.textContent = pmWeekName(1); }
  const ob = document.getElementById('pmWeekOldBtn'); if (ob) ob.textContent = pmWkOld ? '지금 보낼 것으로' : '지난 기록 보기';
  const el = document.getElementById('pmWkBox'); if (!el) return;
  if (pmTpl !== 'weekly' || pmWkOld) { el.innerHTML = ''; return; }
  if (!st) { el.innerHTML = pmWk.err ? `<div style="color:#D64545;font-size:12.5px;margin-bottom:8px;">발송 현황을 불러오지 못했습니다: ${pmEsc(pmWk.err)}</div>` : ''; return; }
  const H = { done: ['완료 — 모두 보냈습니다', '#2E9E5B', 'rgba(46,158,91,0.09)'], send: [`카톡 보낼 학생 ${st.left}명`, '#C8541F', 'rgba(224,165,38,0.10)'], writing: ['선생님이 쓰는 중 — 지금까지 쓴 것은 모두 보냈습니다', '#5B3FA6', 'rgba(91,63,166,0.06)'], before: [`${st.start ? pmMD(st.start) + '에 ' : ''}선생님이 씁니다`, '#5B3FA6', 'rgba(91,63,166,0.06)'], none: ['선생님이 쓴 주간성취도가 없습니다', '#8A8699', 'rgba(30,24,56,0.04)'] }[st.state];
  if (st.state === 'writing' && !st.rows.some((r) => r.wrote)) H[0] = '선생님이 쓰는 중 — 아직 쓴 것이 없습니다';
  const S = { done: ['완료', '#2E9E5B'], writing: ['쓰는 중', '#5B3FA6'], before: ['작성 전', '#8A8699'], none: ['안 씀', '#8A8699'] };
  el.innerHTML = `<div role="status" style="border:1.5px solid ${H[1]};background:${H[2]};border-radius:10px;padding:10px 12px;margin-bottom:10px;line-height:1.6;">
    <div style="font-size:14px;font-weight:800;color:${H[1]};">${st.state === 'done' ? '✓ ' : ''}${pmEsc(pmBranch)} · ${H[0]}</div>
    ${st.rows.map((r) => { const s = r.state === 'send' ? [`보낼 카톡 ${r.left}명`, '#C8541F'] : S[r.state]; return `<div style="display:flex;gap:8px;font-size:12.5px;"><b style="min-width:62px;">${pmEsc(r.name)}</b><span style="color:var(--muted);">작성 ${r.wrote}/${r.all}명</span><b style="margin-left:auto;color:${s[1]};">${s[0]}</b></div>`; }).join('')}
    ${st.state === 'done' && st.miss ? `<div style="font-size:12px;color:var(--muted);margin-top:4px;">선생님이 쓰지 않은 학생 ${st.miss}명은 빠져 있습니다.</div>` : ''}
    <div style="font-size:12px;color:var(--muted);margin-top:4px;">${pmNextWeekText()}</div></div>`;
}
window.pmWeekOld = function () {
  pmWkOld = !pmWkOld;
  if (!pmWkOld) document.getElementById('pmWeek').value = pmWeekKey(1);
  else document.getElementById('pmWeek').selectedIndex = 1;
  pmRenderWeekBox(); pmDateChanged();
};

// ── 기본값 (날짜 칸 등) ──
function pmApplyDefaults() {
  const date = document.getElementById('pmDate')?.value || pmToday();
  ['hw', 'att'].forEach((t) => { (pmCommon[t] = pmCommon[t] || {}).날짜 = pmMD(date); });
  const wk = document.getElementById('pmWeek');
  if (wk) { const off = pmWeekOff(); (pmCommon.weekly = pmCommon.weekly || {}).주차 = pmWeekName(off); }
  // 토요클리닉은 이번 주 토요일
  const d = new Date(pmToday() + 'T00:00:00'); const sat = new Date(d); sat.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
  pmCommon.clinic = pmCommon.clinic || {};
  if (!pmCommon.clinic.날짜) pmCommon.clinic.날짜 = pmSatLabel(`${sat.getFullYear()}-${String(sat.getMonth() + 1).padStart(2, '0')}-${String(sat.getDate()).padStart(2, '0')}`);
}
function pmKey(t) {
  if (t === 'hw' || t === 'att' || t === 'clinic') return document.getElementById('pmDate').value || pmToday();
  if (t === 'weekly') return document.getElementById('pmWeek').value;
  if (t === 'monthly') return document.getElementById('pmMonth').value;
  return pmToday();
}
const pmAutoNow = () => pmAutoBy[`${pmTpl}|${pmKey(pmTpl)}|${pmBranch}`] || null;

// 날짜 · 주 · 월을 바꾸면 말풍선의 날짜 칸도 같이 바뀜
window.pmDateChanged = function () {
  const v = document.getElementById('pmDate').value;
  if (v) {
    if (pmTpl === 'clinic') {
      if (new Date(v + 'T00:00:00').getDay() !== 6) showMsg('pmMsg', '토요클리닉은 토요일 날짜를 골라 주세요.', 'error');
      (pmCommon.clinic = pmCommon.clinic || {}).날짜 = pmSatLabel(v);
    } else (pmCommon[pmTpl] = pmCommon[pmTpl] || {}).날짜 = pmMD(v);
  }
  if (pmTpl === 'weekly') { const off = pmWeekOff(); (pmCommon.weekly = pmCommon.weekly || {}).주차 = pmWeekName(off); }
  pmRenderCompose(); pmRenderRcpt();
  if (PM_AUTOABLE[pmTpl] && !pmAutoNow()) pmFetchAuto();
};

// ── 화면 전환 ──
window.pmSetMode = function (m) { pmMode = m; pmSyncUI(); pmRenderCompose(); pmRenderRcpt(); };
window.pmSetTpl = function (t) {
  const was = pmTpl; pmTpl = t;
  // 토요클리닉은 학생 본인에게도 보내는 게 기본
  if (t === 'clinic' && !pmWho.student) { pmWho.student = true; pmWhoAuto = true; }
  else if (was === 'clinic' && t !== 'clinic' && pmWhoAuto) { pmWho.student = false; pmWhoAuto = false; }
  if (t === 'clinic') { const di = document.getElementById('pmDate'); if (di && di.value && new Date(di.value + 'T00:00:00').getDay() !== 6) { const d = new Date(pmToday() + 'T00:00:00'); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7)); di.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; pmCommon.clinic.날짜 = pmSatLabel(di.value); } }
  else if (t === 'hw' || t === 'att') { const di = document.getElementById('pmDate'); if (di && di.value) (pmCommon[t] = pmCommon[t] || {}).날짜 = pmMD(di.value); }
  // 주간성취도 · 월말보고서로 바꾸면 이미 골라 둔 고등부 학생은 빠짐
  if (pmReportTpl()) { let out = 0; [...pmRcpt.values()].forEach((x) => { if (!pmReportTarget(x)) { pmRcpt.delete(x.id); out++; } }); if (out && !pmRcpt.has(pmPrevSid)) pmPrevSid = pmRcpt.keys().next().value || ''; }
  pmRenderPickers();
  pmRenderCompose(); pmRenderRcpt();
  if (PM_AUTOABLE[t] && !pmAutoNow()) pmFetchAuto();   // (Dec 11 2026) 선생님이 입력한 내용을 바로 불러옴
};
window.pmSetWho = function () {
  pmWho.parent = !!document.getElementById('pmWhoP')?.checked;
  pmWho.student = !!document.getElementById('pmWhoS')?.checked;
  pmWhoAuto = false;
  pmRenderCompose(); pmRenderRcpt();
};

// ══ 받는 사람 고르기 (Dec 10 2026 개편) — 오른쪽에서 「반별 · 선생님별 · 학생 검색」 탭으로 나눠 고름 ══
let pmPickTab = 'search';   // (Dec 11 2026) 학생 검색 → 반별 → 선생님별 순서
const pmKo = (a, b) => String(a).localeCompare(String(b), 'ko', { numeric: true });
function pmGroups(kind) {
  const g = {};
  pmActive().forEach((s) => {
    const k = kind === 'class' ? s.classGroup : (s.teacherUid || s.teacherName);
    if (!k) return;
    (g[k] = g[k] || { key: k, name: kind === 'class' ? s.classGroup : (s.teacherName || '이름 없음'), list: [] }).list.push(s);
  });
  return Object.values(g).sort((a, b) => pmKo(a.name, b.name));
}
function pmRenderPickers() {
  const wp = document.getElementById('pmWhoP'); if (wp) wp.checked = pmWho.parent;
  const ws = document.getElementById('pmWhoS'); if (ws) ws.checked = pmWho.student;
  const b2 = document.getElementById('pmBrTag2'); if (b2) { b2.textContent = pmBranch; b2.style.color = pmBranch === '산본관' ? '#C99A0A' : '#5B3FA6'; }
  document.querySelectorAll('[data-pmpick]').forEach((el) => el.classList.toggle('active', el.dataset.pmpick === pmPickTab));
  const body = document.getElementById('pmPickBody');
  if (body) {
    if (pmPickTab === 'search') {
      body.innerHTML = `<input type="text" id="pmPickQ" class="pm-in" style="width:100%;" placeholder="이름 · 학교 · 반 · 번호 끝 4자리 (Enter = 결과 모두 넣기)" oninput="pmSearch()" onkeydown="pmSearchKey(event)" value="${pmEsc(pmQ)}"><div id="pmPickRes"></div>`;
      pmSearch();
    } else pmRenderGroups();
  }
  pmRenderAccum(); pmRenderRcpt();
}
window.pmSetPickTab = function (t) { pmPickTab = t; pmRenderPickers(); if (t === 'search') { const q = document.getElementById('pmPickQ'); if (q) { q.focus(); q.selectionStart = q.selectionEnd = q.value.length; } } };
// 반 · 선생님 버튼 — 누르면 그 반(선생님) 학생이 통째로 들어가고, 다 들어 있으면 다시 누를 때 빠짐
function pmRenderGroups() {
  const body = document.getElementById('pmPickBody'); if (!body || pmPickTab === 'search') return;
  const gs = pmGroups(pmPickTab);
  if (!gs.length) { body.innerHTML = `<div style="color:var(--muted);font-size:13px;padding:8px 0;">${pmPickTab === 'class' ? '반이 정해진 학생이 없어요.' : '담당 선생님이 정해진 학생이 없어요.'}</div>`; return; }
  body.innerHTML = `<div class="pm-groups">${gs.map((g) => {
    const n = g.list.filter((s) => pmRcpt.has(s.id)).length, all = n === g.list.length;
    return `<button type="button" class="pm-grp ${all ? 'on' : n ? 'part' : ''}" onclick="pmToggleGroup('${pmPickTab}', '${pmEsc(String(g.key)).replace(/'/g, '&#39;')}')">
      <span class="ck">${all ? '✓' : n ? '−' : ''}</span><b>${pmEsc(g.name)}${pmPickTab === 'teacher' ? ' <small>선생님</small>' : ''}</b><small class="n">${n && !all ? n + '/' : ''}${g.list.length}명</small></button>`;
  }).join('')}</div>
  <div style="font-size:11.5px;color:var(--muted);margin-top:8px;">누르면 ${pmPickTab === 'class' ? '그 반' : '그 선생님 담당'} 학생이 모두 들어가고, 한 번 더 누르면 빠져요. 한 명씩 빼려면 아래 받는 사람 목록에서 ×를 누르세요.</div>`;
}
window.pmToggleGroup = function (kind, key) {
  const g = pmGroups(kind).find((x) => String(x.key) === key); if (!g) return;
  const all = g.list.every((s) => pmRcpt.has(s.id));
  const label = kind === 'class' ? `${g.name}반` : `${g.name} 선생님 담당`;
  if (all) {
    g.list.forEach((s) => pmRcpt.delete(s.id));
    if (!pmRcpt.has(pmPrevSid)) pmPrevSid = pmRcpt.keys().next().value || '';
    const info = document.getElementById('pmPickInfo');
    if (info) info.innerHTML = `<b>${pmEsc(label)}</b> — ${g.list.length}명 뺌 → 지금 받는 사람 <b>${pmRcpt.size}명</b>`;
    pmRenderRcpt(); pmRenderCompose();
  } else pmAddStudents(g.list, label);
};
function pmRenderAccum() {
  const b = document.getElementById('pmAccumBtn'); if (!b) return;
  b.classList.toggle('off', !pmAccum);
  b.textContent = pmAccum ? '결과 누적 켜짐 — 계속 쌓여요' : '결과 누적 꺼짐 — 넣을 때마다 새로';
}
window.pmToggleAccum = function () { pmAccum = !pmAccum; pmRenderAccum(); };

// 여러 명 넣기 (누적이 꺼져 있으면 목록을 새로 만듦)
function pmAddStudents(list, label) {
  const before = pmRcpt.size;
  if (!pmAccum) pmRcpt.clear();
  let added = 0, had = 0;
  list.forEach((s) => { if (!s || s.branch !== pmBranch || s.status === '퇴원' || (pmReportTpl() && !pmReportTarget(s)) || !pmClinicOk(s)) return; if (pmRcpt.has(s.id)) had++; else { pmRcpt.set(s.id, s); added++; } });
  if (!pmPrevSid || !pmRcpt.has(pmPrevSid)) pmPrevSid = pmRcpt.keys().next().value || '';
  const info = document.getElementById('pmPickInfo');
  if (info) info.innerHTML = `<b>${pmEsc(label)}</b> — ${added}명 넣음${had ? ` (이미 들어 있던 ${had}명 빼고)` : ''}${!pmAccum && before ? ' · 누적이 꺼져 있어 전에 있던 목록은 비웠어요' : ''} → 지금 받는 사람 <b>${pmRcpt.size}명</b>`;
  pmRenderRcpt(); pmRenderCompose(); pmSearch();
}
window.pmAddBy = function (kind) {
  const list = pmActive();
  if (kind === 'all') {
    if (!confirm(`${pmBranch} 재원생 ${list.length}명을 모두 넣을까요?`)) return;
    pmAddStudents(list, `${pmBranch} 전체`);
  } else if (kind === 'search') {
    if (!pmSearchHits.length) { alert('검색 결과가 없어요.'); return; }
    pmAddStudents(pmSearchHits, `「${pmQ.trim()}」 검색 결과`);
  }
};
window.pmAddOne = function (sid) {
  const s = studentsCache.find((x) => x.id === sid); if (!s) return;
  if (pmRcpt.has(sid)) { pmRcpt.delete(sid); if (pmPrevSid === sid) pmPrevSid = pmRcpt.keys().next().value || ''; }
  else { pmRcpt.set(sid, s); pmPrevSid = sid; }
  pmRenderRcpt(); pmRenderCompose(); pmSearch();
};
window.pmRemoveRcpt = function (sid, ev) { if (ev) ev.stopPropagation(); pmRcpt.delete(sid); if (pmPrevSid === sid) pmPrevSid = pmRcpt.keys().next().value || ''; pmRenderRcpt(); pmRenderCompose(); pmSearch(); };
window.pmClearRcpt = function () { if (pmRcpt.size && !confirm(`받는 사람 ${pmRcpt.size}명을 모두 뺄까요?`)) return; pmRcpt.clear(); pmPrevSid = ''; const i = document.getElementById('pmPickInfo'); if (i) i.textContent = ''; pmRenderRcpt(); pmRenderCompose(); pmSearch(); };
window.pmPreview = function (sid) { pmPrevSid = sid; pmRenderRcpt(); pmRenderCompose(); };
window.pmPrevStep = function (d) { const ids = [...pmRcpt.keys()]; if (!ids.length) return; const i = Math.max(0, ids.indexOf(pmPrevSid)); pmPrevSid = ids[(i + d + ids.length) % ids.length]; pmRenderRcpt(); pmRenderCompose(); };

// 이름 검색 (이름 · 학교 · 학년 · 반 · 선생님 · 전화번호 끝자리)
window.pmSearch = function () {
  const box = document.getElementById('pmPickRes'); if (!box) return;
  const qi = document.getElementById('pmPickQ'); if (qi) pmQ = qi.value;
  const q = pmQ.trim().toLowerCase();
  if (!q) { pmSearchHits = []; box.innerHTML = ''; return; }
  const qd = pmDigits(q);
  pmSearchHits = pmActive().filter((s) => [s.name, s.school, s.grade, s.classGroup, s.teacherName].some((v) => String(v || '').toLowerCase().includes(q)) || (qd.length >= 4 && (pmDigits(s.phone).endsWith(qd) || pmDigits(s.parentPhone).endsWith(qd))))
    .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko'));
  if (!pmSearchHits.length) { box.innerHTML = '<div style="font-size:12.5px;color:var(--muted);padding:6px 2px;">검색 결과가 없어요.</div>'; return; }
  const notIn = pmSearchHits.filter((s) => !pmRcpt.has(s.id)).length;
  box.innerHTML = `<div style="display:flex;align-items:center;gap:8px;margin-top:6px;font-size:12.5px;"><span style="color:var(--muted);">검색 결과 ${pmSearchHits.length}명 · 한 명씩 눌러서 넣고 빼요</span>
      <button type="button" class="pm-b" style="margin-left:auto;padding:5px 10px;" onclick="pmAddBy('search')" ${notIn ? '' : 'disabled'}>${notIn ? `결과 ${notIn}명 모두 넣기` : '모두 들어 있음'}</button></div>
    <div class="pm-hits">${pmSearchHits.slice(0, 60).map((s) => `<div class="pm-hit" onclick="pmAddOne('${s.id}')">
      <span style="width:18px;font-weight:900;color:${pmRcpt.has(s.id) ? '#2E9E5B' : '#5B3FA6'};">${pmRcpt.has(s.id) ? '✓' : '+'}</span>
      <b>${pmEsc(s.name)}</b><small>${pmEsc([s.grade, s.school].filter(Boolean).join(' · '))}</small>
      <small style="margin-left:auto;">${pmEsc(s.classGroup || '반 없음')}${s.teacherName ? ' · ' + pmEsc(s.teacherName) : ''}</small></div>`).join('')}
      ${pmSearchHits.length > 60 ? `<div style="font-size:12px;color:var(--muted);padding:6px 10px;">… ${pmSearchHits.length - 60}명 더 (「모두 넣기」에는 다 들어가요)</div>` : ''}</div>`;
};
window.pmSearchKey = function (e) { if (e.key === 'Enter') { e.preventDefault(); pmAddBy('search'); } };

// ── 받는 방법 계산 (화면 · 발송 공통) ──
// 앱 쓰는 분: 주간성취도는 선생님이 등록할 때 이미 앱 알림이 가서 건너뜀, 나머지는 앱 알림으로
function pmAppModeNow() { return pmTpl === 'weekly' ? 'skip' : 'app'; }
function pmPlanOne(s, who) {
  if (pmMode === 'sms') {
    if (s.status === '퇴원') return { ch: 'skip', why: '퇴원' };
    if (who === 'student') { const p = pmDigits(s.phone); return p.length >= 10 ? { ch: 'sms', phone: p } : { ch: 'skip', why: '학생 번호 없음' }; }
    if ((s.msgMode || 'auto') === 'none') return { ch: 'skip', why: '보내지 않음' };
    const p = pmDigits(s.msgMode === 'sms' ? (s.msgPhone || s.parentPhone) : s.parentPhone);
    return p.length >= 10 ? { ch: 'sms', phone: p } : { ch: 'skip', why: '학부모 번호 없음' };
  }
  if (who === 'student') {
    // 학생 본인도 앱 → 카톡 순서
    const p = pmDigits(s.phone);
    if (typeof s.fcmToken === 'string' && s.fcmToken) return { ch: 'app', phone: p };
    if (s.fcmToken === '') return { ch: 'skip', why: '앱 알림 꺼 둠', soft: true };
    if (p.length >= 10) return { ch: 'kakao', phone: p };
    return { ch: 'skip', why: '학생 번호 · 앱 없음' };
  }
  const r = pmRoute(s);
  if (r.ch === 'app' && pmAppModeNow() === 'skip') return { ch: 'skip', why: '앱으로 이미 받음', soft: true };
  return r;
}
function pmPlan() {
  const out = [];
  pmRcpt.forEach((s) => {
    if (!pmClinicOk(s)) return;   // 토요클리닉 해당없음은 절대 안 나감
    if (pmWho.parent) out.push({ s, who: 'parent', ...pmPlanOne(s, 'parent') });
    if (pmWho.student) out.push({ s, who: 'student', ...pmPlanOne(s, 'student') });
  });
  return out;
}
function pmChipFor(p) {
  const st = 'display:inline-block;padding:1px 7px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap;';
  const who = p.who === 'student' ? '학생 ' : (pmWho.student ? '학부모 ' : '');
  if (p.ch === 'app') return `<span style="${st}background:rgba(46,158,91,0.12);color:#2E9E5B;">${who}앱</span>`;
  if (p.ch === 'kakao') return `<span style="${st}background:#FEE500;color:#3A1D1D;">${who}카톡</span>`;
  if (p.ch === 'sms') return `<span style="${st}background:${pmMode === 'sms' ? 'rgba(79,124,255,0.13);color:#2F55D4' : 'rgba(91,63,166,0.12);color:#5B3FA6'};">${who}문자</span>`;
  return `<span style="${st}background:rgba(30,24,56,0.06);color:${p.soft ? 'var(--muted)' : '#C8541F'};">${who}${pmEsc(p.why || '못 보냄')}</span>`;
}

function pmRenderRcpt() {
  pmRenderGroups();
  const el = document.getElementById('pmRcptList'); if (!el) return;
  const n = document.getElementById('pmRcptN'); if (n) n.textContent = pmRcpt.size;
  if (!pmRcpt.size) { el.innerHTML = '<div style="color:var(--muted);font-size:13px;padding:14px 2px;line-height:1.6;">아직 받는 사람이 없어요.<br>위에서 반 · 선생님 · 학년으로 넣거나 이름을 검색해서 넣어 주세요.</div>'; return; }
  const au = pmMode === 'kakao' ? pmAutoNow() : null;
  el.innerHTML = `<div class="pm-rl">${[...pmRcpt.values()].map((s) => {
    const chips = [];
    if (pmWho.parent) chips.push(pmChipFor({ who: 'parent', ...pmPlanOne(s, 'parent') }));
    if (pmWho.student) chips.push(pmChipFor({ who: 'student', ...pmPlanOne(s, 'student') }));
    let extra = '';
    const fp = pmFailFor(s);
    if (pmMode === 'kakao' && fp.length) extra += `<span style="font-size:11px;color:#D64545;font-weight:800;" title="최근 카톡을 못 받은 번호예요 — 아래 「카톡 못 받은 분」 목록 참고">⚠ 카톡 못 받음${fp.length > 1 || pmWho.student ? '(' + fp.map((f) => f.who === 'student' ? '학생' : '학부모').join('·') + ')' : ''}</span> `;
    if (au) {
      extra += au.map.has(s.id) ? '<span style="font-size:11px;color:#2E9E5B;font-weight:700;">자료 있음</span>' : '<span style="font-size:11px;color:#C8541F;font-weight:700;">자료 없음</span>';
      if (au.logged[s.id]) extra += ' <span style="font-size:11px;color:var(--muted);">· 이미 보냄</span>';
    }
    return `<div class="pm-r ${s.id === pmPrevSid ? 'prev' : ''}" onclick="pmPreview('${s.id}')" title="눌러서 이 학생에게 갈 내용 미리보기">
      <div style="min-width:0;"><b>${pmEsc(s.name)}</b> <small style="color:var(--muted);">${pmEsc(s.grade || '')}</small>
        <div style="font-size:11.5px;color:var(--muted);">${pmEsc(s.classGroup || '반 없음')}${s.teacherName ? ' · ' + pmEsc(s.teacherName) : ''}</div></div>
      <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;margin-left:auto;align-items:center;">${chips.join('')} ${extra}</div>
      <button class="x" onclick="pmRemoveRcpt('${s.id}', event)" title="빼기">×</button></div>`;
  }).join('')}</div>`;
}

// ══ 학생별 내용 자동 채우기 (그날 숙제 · 출결 · 주간성취도 · 토요클리닉 · 월말보고서) ══
window.pmFetchAuto = async function () {
  const info = document.getElementById('pmAutoInfo');
  const t = pmTpl, key = pmKey(t), br = pmBranch;
  if (!PM_AUTOABLE[t]) return;
  if (!key) { alert('날짜를 골라 주세요.'); return; }
  if (info) info.innerHTML = '<span style="color:var(--muted);">불러오는 중…</span>';
  const inBr = (sid) => { const s = studentsCache.find((x) => x.id === sid); return s && s.branch === br && s.status !== '퇴원' ? s : null; };
  const map = new Map();
  try {
    if (t === 'hw') {
      const qs = await getDocs(query(collection(db, 'homeworkLogs'), where('date', '==', key)));
      const parts = new Map();
      qs.forEach((d) => {
        const h = d.data(); if (h.absent) return;
        (h.studentIds || []).forEach((sid) => {
          if (!inBr(sid)) return;
          const line = `${h.teacherName ? h.teacherName + ' 선생님' : ''}${h.classGroup ? ' · ' + h.classGroup : ''}\n${h.content || ''}`.trim();
          parts.set(sid, [...(parts.get(sid) || []), line]);
        });
      });
      parts.forEach((p, sid) => map.set(sid, { 날짜: pmMD(key), 숙제: p.join('\n\n').slice(0, 700) }));
    } else if (t === 'att') {
      const dow = '일월화수목금토'[new Date(key + 'T00:00:00').getDay()];
      const [as, bs] = await Promise.all([
        getDocs(query(collection(db, 'attendance'), where('date', '==', key))),
        getDocs(query(collection(db, 'absences'), where('dates', 'array-contains', key))).catch(() => null),
      ]);
      const att = {}, abs = {};
      as.forEach((d) => { const a = d.data(); if (a.uid) att[a.uid] = a; });
      if (bs) bs.forEach((d) => { const a = d.data(); if (a.studentId) abs[a.studentId] = a; });
      studentsCache.filter((s) => s.branch === br && s.status !== '퇴원').filter((s) => (s.days || []).includes(dow) || att[s.id] || abs[s.id]).forEach((s) => {
        const a = att[s.id], b = abs[s.id];
        const txt = a ? `등원 ${a.time || '-'}${a.outTime ? ' · 하원 ' + a.outTime : ' · 하원 기록 없음'}` : b ? `결석 (${b.reason || '사유서 제출'})` : '등원 기록 없음';
        map.set(s.id, { 날짜: pmMD(key), 출결: txt });
      });
    } else if (t === 'weekly') {
      const off = pmWeekOff();
      const label = pmWeekName(off);
      const qs = await getDocs(query(collection(db, 'weeklyReports'), where('weekKey', '==', key)));
      qs.forEach((d) => {
        const w = d.data(); const s = inBr(w.studentId); if (!s) return;
        const rl = w.ratingsLabel || {};
        map.set(s.id, { 주차: label, 과제: rl.homework || '', 태도: rl.attitude || '', 클리닉: rl.clinic || '', 코멘트: (w.memo || '').slice(0, 500) });
      });
    } else if (t === 'clinic') {
      const qs = await getDocs(query(collection(db, 'satClinicReports'), where('date', '==', key)));
      qs.forEach((x) => {
        const r = x.data(); if (r.isNone || !r.studentId) return; const s = inBr(r.studentId); if (!s) return;
        const v = { 날짜: pmSatLabel(key), 시간: String(r.time || '').trim(), 교재: String(r.book || '').trim(), 내용: String(r.content || '').trim() };
        if (!v.시간 && !v.교재 && !v.내용) return;   // 내용이 비어 있으면 해당없음으로 봄
        map.set(s.id, v);
      });
    } else if (t === 'monthly') {
      const qs = await getDocs(query(collection(db, 'studentReports'), where('month', '==', key)));
      qs.forEach((d) => { const r = d.data(); if (r.status !== 'sent') return; const s = inBr(r.studentId); if (!s) return; map.set(s.id, { 월: `${Number(key.slice(5))}월` }); });
    }
    const logged = {};
    try {
      const ls = await getDocs(query(collection(db, 'msgLogs'), where('type', '==', t), where('key', '==', key)));
      ls.forEach((d) => { const x = d.data(); if (x.ok && x.studentId && x.who !== 'student') logged[x.studentId] = x; });
    } catch (e) {}
    pmAutoBy[`${t}|${key}|${br}`] = { type: t, key, branch: br, map, logged };
    if (t === 'weekly') await pmLoadWeekStat();   // 보낸 뒤 · 다시 불러올 때 완료 표시도 새로
    // 토요클리닉: 해당없는 학생은 받는 사람에서도 뺌
    if (t === 'clinic' && pmTpl === 'clinic') { [...pmRcpt.keys()].forEach((sid) => { if (!map.has(sid)) pmRcpt.delete(sid); }); if (!pmRcpt.has(pmPrevSid)) pmPrevSid = pmRcpt.keys().next().value || ''; pmRenderPickers(); }
    pmRenderAutoInfo(); pmRenderRcpt(); pmRenderCompose();
  } catch (e) { if (info) info.innerHTML = `<span style="color:#D64545;">${pmEsc(e.message)}</span>`; }
};
// 아직 안 보낸 학생 — 주간성취도는 카톡으로 받는 분만 셈 (앱 쓰는 분은 앱 알림으로 이미 받음)
const pmStillUnsent = (au, id) => { if (au.logged[id]) return false; if (pmTpl !== 'weekly') return true; const s = studentsCache.find((x) => x.id === id); return !!s && pmRoute(s).ch === 'kakao'; };
function pmRenderAutoInfo() {
  const info = document.getElementById('pmAutoInfo'); if (!info) return;
  const au = pmAutoNow();
  if (!PM_AUTOABLE[pmTpl]) { info.innerHTML = ''; return; }
  const when = pmTpl === 'weekly' ? '주' : pmTpl === 'monthly' ? '달' : '날';
  const who = pmTpl === 'clinic' ? '선생님이 입력한 토요 추가 클리닉' : pmTpl === 'weekly' ? '선생님이 입력한 주간성취도' : `그${when} 출결`;
  if (!au) { info.innerHTML = `<span style="color:var(--muted);">${who} 내용을 불러오는 중…</span>`; return; }
  const ids = [...au.map.keys()];
  const inR = ids.filter((id) => pmRcpt.has(id)).length;
  const noData = [...pmRcpt.keys()].filter((id) => !au.map.has(id)).length;
  const sent = ids.filter((id) => au.logged[id]).length, left = ids.filter((id) => pmStillUnsent(au, id)).length;
  // 주간성취도를 다 보낸 뒤에는 「모두 넣기」를 앞세우지 않음 (같은 카톡이 또 나가지 않게)
  const wst = pmTpl === 'weekly' && !pmWkOld && pmWeekStat(pmBranch);
  if (wst && wst.state === 'done' && !left) { info.innerHTML = `<div style="display:flex;gap:6px;flex-wrap:wrap;"><button type="button" class="pm-b" style="padding:5px 10px;" onclick="pmFetchAuto()">↻ 다시 불러오기</button><button type="button" class="pm-b" style="padding:5px 10px;" onclick="pmAddAuto(false)">다시 보낼 학생 고르려면 ${ids.length}명 넣기</button></div>`; return; }
  info.innerHTML = ids.length
    ? `<div style="border:1.5px solid rgba(91,63,166,0.35);background:rgba(91,63,166,0.05);border-radius:10px;padding:10px 12px;line-height:1.6;">
        <b>${pmEsc(pmBranch)}</b> · ${who} <b style="color:#5B3FA6;">${ids.length}명</b> 불러옴 <span style="color:var(--muted);">(받는 사람에 ${inR}명 들어 있음${sent ? ` · 이미 보낸 학생 ${sent}명` : ''})</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:7px;">
          <button type="button" class="btn btn-primary btn-sm" onclick="pmAddAuto(false)">${ids.length}명 모두 받는 사람에 넣기</button>
          ${sent && left ? `<button type="button" class="pm-b" style="padding:5px 10px;" onclick="pmAddAuto(true)">안 보낸 ${left}명만 넣기</button>` : ''}
          <button type="button" class="pm-b" style="padding:5px 10px;" onclick="pmFetchAuto()">↻ 다시 불러오기</button>
        </div>
        <div style="font-size:12px;color:var(--muted);margin-top:5px;">학생마다 입력된 내용이 그대로 들어가요. 받는 사람 목록에서 이름을 누르면 왼쪽에 그 학생 내용이 보여요.</div>
        ${noData ? `<div style="color:#C8541F;font-size:12px;">받는 사람 중 ${noData}명은 입력된 내용이 없어 말풍선 노란 칸에 쓴 내용으로 나가요.</div>` : ''}</div>`
    : `<div style="color:#C8541F;">이 ${when} ${pmBranch}에 ${who} 내용이 없어요.${pmTpl === 'clinic' ? ' 토요일 날짜가 맞는지 확인해 주세요.' : ''} <button type="button" class="pm-b" style="padding:4px 9px;" onclick="pmFetchAuto()">↻ 다시 불러오기</button></div>`;
}
window.pmAddAuto = function (onlyUnsent) {
  const au = pmAutoNow(); if (!au) return;
  const list = [...au.map.keys()].filter((id) => !onlyUnsent || pmStillUnsent(au, id)).map((id) => studentsCache.find((s) => s.id === id)).filter(Boolean);
  pmAddStudents(list, `${PM_TPL_SHORT[pmTpl]} 자료 있는 학생${onlyUnsent ? '(안 보낸)' : ''}`);
  pmRenderAutoInfo();
};

// 한 학생에게 갈 칸 값 (자동으로 불러온 값이 있으면 그것, 없으면 노란 칸에 쓴 값)
function pmVarsFor(s) {
  const au = pmAutoNow();
  const auto = (au && s && au.map.get(s.id)) || {};
  const v = { ...(pmCommon[pmTpl] || {}) };
  const autoKeys = new Set();
  Object.keys(auto).forEach((k) => { if (String(auto[k] ?? '').trim() !== '') { v[k] = auto[k]; autoKeys.add(k); } });
  v.학생 = s ? s.name : '홍길동'; v.관 = s ? s.branch : pmBranch; v.연락처 = pmContact(s ? s.branch : pmBranch);
  return { v, autoKeys };
}

// ══ 오른쪽 — 휴대폰 화면 ══
function pmRenderCompose() {
  pmSyncUI();
  const kc = document.getElementById('pmKakaoCtl'); if (kc) kc.style.display = pmMode === 'kakao' ? '' : 'none';
  document.querySelectorAll('[data-pmtpl]').forEach((el) => el.classList.toggle('active', el.dataset.pmtpl === pmTpl));
  const dw = document.getElementById('pmDateWrap'); if (dw) dw.style.display = ['hw', 'att', 'clinic'].includes(pmTpl) ? '' : 'none';
  const ww = document.getElementById('pmWeekWrap'); if (ww) ww.style.display = pmTpl === 'weekly' ? '' : 'none';
  const mw = document.getElementById('pmMonthWrap'); if (mw) mw.style.display = pmTpl === 'monthly' ? '' : 'none';
  const ab = document.getElementById('pmAutoBtn'); if (ab) ab.style.display = PM_AUTOABLE[pmTpl] ? '' : 'none';
  const wp = document.getElementById('pmWhoP'); if (wp) wp.checked = pmWho.parent;
  const ws = document.getElementById('pmWhoS'); if (ws) ws.checked = pmWho.student;
  pmRenderWeekBox(); pmRenderAutoInfo();
  if (pmMode === 'kakao') pmRenderKakaoPhone(); else pmRenderSmsPhone();
  pmRenderUnder();
}
window.pmRenderCompose = pmRenderCompose;

function pmPrevNav() {
  const s = pmRcpt.get(pmPrevSid);
  return `<div class="pm-nav">${pmRcpt.size > 1 ? '<button type="button" onclick="pmPrevStep(-1)">◀</button>' : ''}
    <span>${s ? `<b style="color:var(--off-white);">${pmEsc(s.name)}</b> 학생에게 가는 모습 (${[...pmRcpt.keys()].indexOf(pmPrevSid) + 1}/${pmRcpt.size})` : '받는 사람을 넣으면 학생마다 들어갈 모습을 볼 수 있어요 (지금은 예시 이름)'}</span>
    ${pmRcpt.size > 1 ? '<button type="button" onclick="pmPrevStep(1)">▶</button>' : ''}</div>`;
}

function pmRenderKakaoPhone() {
  const el = document.getElementById('pmPhone'); if (!el) return;
  const s = pmRcpt.get(pmPrevSid) || null;
  const { v, autoKeys } = pmVarsFor(s);
  const body = PM_TPL[pmTpl].split(/(#\{[^}]+\})/).map((part) => {
    const m = part.match(/^#\{([^}]+)\}$/);
    if (!m) return pmEsc(part);
    const k = m[1];
    if (PM_FIXED.includes(k)) return `<span class="pmv pmv-fix" title="학생마다 자동으로 들어가요">${pmEsc(v[k] || '-')}</span>`;
    if (autoKeys.has(k)) return `<span class="pmv pmv-auto" title="불러온 자료 — 학생마다 달라요">${pmEsc(v[k])}</span>`;
    return `<span class="pmv pmv-ed" contenteditable="plaintext-only" spellcheck="false" data-k="${pmEsc(k)}" data-ph="${pmEsc((PM_PH_BY[pmTpl] || {})[k] || PM_PH[k] || k)}" oninput="pmEdVar(this)">${pmEsc((pmCommon[pmTpl] || {})[k] || '')}</span>`;
  }).join('');
  const plan = pmPlan(); const nGo = plan.filter((p) => p.ch !== 'skip').length;
  el.innerHTML = `<div class="pm-phone"><div class="pm-scr pm-k">
      <div class="pm-sb"><span>${pmNowLabel().replace(/^오[전후] /, '')}</span><span>5G ▮▮▮ ▭</span></div>
      <div class="pm-kh"><span class="pm-back">‹</span><b>송우찬 수학학원</b><span style="font-size:15px;color:#555;">⌕ &nbsp;≡</span></div>
      <div class="pm-chat">
        <div class="pm-day"><span>${pmDayLabel()}</span></div>
        <div class="pm-mrow"><img class="pm-av" src="assets/swc-avatar.jpg" alt="" onerror="this.onerror=null;this.src='logo.png'">
          <div><div class="pm-nm">송우찬 수학학원</div>
            <div class="pm-bw"><div class="pmk-b"><div class="pmk-h">알림톡 도착</div><div class="pmk-body">${body}</div></div><span class="pm-tm">${pmNowLabel()}</span></div></div></div>
      </div>
      <div class="pm-kin"><span class="pm-plus">＋</span><div class="pm-fake">노란 칸을 눌러 내용을 쓰세요</div>
        <button type="button" class="pm-ksend" onclick="pmSendKakao()" ${nGo && !pmSending ? '' : 'disabled'}>보내기${nGo ? ' ' + nGo : ''}</button></div>
    </div></div>${pmPrevNav()}`;
}
window.pmEdVar = function (el) {
  const k = el.dataset.k; (pmCommon[pmTpl] = pmCommon[pmTpl] || {})[k] = el.innerText.replace(/\n+$/, '');
  if (!el.innerText.trim()) el.innerHTML = '';
};

function pmRenderSmsPhone() {
  const el = document.getElementById('pmPhone'); if (!el) return;
  const plan = pmPlan(); const nGo = plan.filter((p) => p.ch !== 'skip').length;
  const from = pmContact(pmBranch);
  el.innerHTML = `<div class="pm-phone"><div class="pm-scr pm-s">
      <div class="pm-sb"><span>${pmNowLabel().replace(/^오[전후] /, '')}</span><span>5G ▮▮▮ ▭</span></div>
      <div class="pm-sh"><span class="pm-back" style="color:#4F7CFF;">‹</span><div><b>받는 사람 ${nGo}명</b><small>보내는 번호 ${pmEsc(from || '-')} (${pmEsc(pmBranch)})</small></div></div>
      <div class="pm-chat pm-sch" id="pmSmsChat">
        <div class="pm-sday">오늘 ${pmNowLabel()}</div>
        <div class="pm-srow"><span class="pm-tm" style="color:#999;">${pmNowLabel()}</span><div class="pms-b" id="pmSmsBubble"></div></div>
        <div class="pm-sinfo" id="pmSmsInfo"></div>
      </div>
      <div class="pm-sins"><button type="button" onclick="pmInsVar('학생')">＋ 학생 이름</button><button type="button" onclick="pmInsVar('관')">＋ 관 이름</button></div>
      <div class="pm-sin"><textarea id="pmSmsTa" rows="1" placeholder="문자 메시지 입력" oninput="pmSmsInput(this)">${pmEsc(pmSmsText)}</textarea>
        <button type="button" class="pm-ssend" id="pmSmsGo" onclick="pmSendSms()" title="보내기" ${nGo && pmSmsText.trim() && !pmSending ? '' : 'disabled'}>↑</button></div>
    </div></div>${pmPrevNav()}`;
  const ta = document.getElementById('pmSmsTa'); pmAutoSize(ta);
  pmSmsRefresh();
}
function pmAutoSize(ta) { if (!ta) return; ta.style.height = 'auto'; ta.style.height = Math.min(150, ta.scrollHeight) + 'px'; }
function pmSmsRefresh() {
  const b = document.getElementById('pmSmsBubble'), info = document.getElementById('pmSmsInfo'); if (!b) return;
  const s = pmRcpt.get(pmPrevSid) || null;
  const full = pmSmsPrefix(s ? s.branch : pmBranch) + pmFillLoose(pmSmsText.trim(), s);
  if (!pmSmsText.trim()) { b.className = 'pms-b empty'; b.textContent = '아래 칸에 문자를 쓰면 여기에 보여요.\n맨 앞에 [송우찬수학학원 ' + pmBranch + '] 가 자동으로 붙어요.'; }
  else { b.className = 'pms-b'; b.textContent = full; }
  const by = pmBytes(full);
  if (info) info.innerHTML = pmSmsText.trim() ? `${by <= 90 ? '단문 문자' : '장문 문자'} · ${by}/${by <= 90 ? 90 : 2000}byte${by > 2000 ? ' <b style="color:#D64545;">— 너무 길어요</b>' : ''}` : '';
  const go = document.getElementById('pmSmsGo');
  if (go) { const nGo = pmPlan().filter((p) => p.ch !== 'skip').length; go.disabled = !(nGo && pmSmsText.trim() && !pmSending); }
  const gb = document.getElementById('pmGoBtn'); if (gb && pmMode === 'sms') pmRenderUnder();
  const chat = document.getElementById('pmSmsChat'); if (chat) chat.scrollTop = chat.scrollHeight;
}
window.pmSmsInput = function (ta) { pmSmsText = ta.value; pmAutoSize(ta); pmSmsRefresh(); };
window.pmInsVar = function (k) {
  const ta = document.getElementById('pmSmsTa'); if (!ta) return;
  const tag = `#{${k}}`; const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? a;
  ta.value = ta.value.slice(0, a) + tag + ta.value.slice(b); ta.focus(); ta.selectionStart = ta.selectionEnd = a + tag.length;
  pmSmsInput(ta);
};

// 휴대폰 아래 — 요약 · 보내기 · 시험 발송
function pmRenderUnder() {
  const el = document.getElementById('pmUnder'); if (!el) return;
  const plan = pmPlan();
  const c = { kakao: 0, sms: 0, app: 0, skip: 0 }; const why = {};
  plan.forEach((p) => { c[p.ch]++; if (p.ch === 'skip') why[p.why] = (why[p.why] || 0) + 1; });
  const nGo = plan.length - c.skip;
  const testNo = pmEsc(pmTestNo);
  const whyTxt = Object.keys(why).map((k) => `${k} ${why[k]}`).join(' · ');
  if (pmMode === 'kakao') {
    const hasTpl = !!(pmCfg.templates || {})[pmTpl];
    const hasApp = pmWho.parent && [...pmRcpt.values()].some((s) => pmRoute(s).ch === 'app');
    const am = pmAppModeNow();
    el.innerHTML = `<div class="pm-under">
      ${hasTpl ? '' : `<div class="pm-warn">「${PM_TPL_NAME[pmTpl]}」은 아직 카톡 템플릿 아이디가 없어 문자로 나가요. 연동 설정의 「↻ 상태 새로고침」을 눌러 주세요.</div>`}
      <div class="pm-sum">${pmRcpt.size ? `받는 사람 ${pmRcpt.size}명 → 카톡 <b>${c.kakao}</b> · 문자 <b>${c.sms}</b>${c.app ? ` · 앱 알림 <b>${c.app}</b>` : ''}${c.skip ? ` · 안 보냄 <b>${c.skip}</b> <span style="color:var(--muted);">(${pmEsc(whyTxt)})</span>` : ''}
        <div style="font-size:11.5px;color:var(--muted);">앱을 쓰는 분은 앱 알림으로, 앱이 없는 분만 등록된 번호로 카톡이 가요. 앱 알림을 꺼 둔 분께는 보내지 않아요. 카톡을 못 받은 번호는 아래 「카톡 못 받은 분」에 나와요.</div>` : '<span style="color:var(--muted);">왼쪽에서 받는 사람을 넣어 주세요.</span>'}</div>
      <button type="button" id="pmGoBtn" class="pm-go k" onclick="pmSendKakao()" ${nGo && !pmSending ? '' : 'disabled'}>${pmSending ? '보내는 중…' : nGo ? `${nGo}건 카톡 보내기` : '받는 사람을 넣어 주세요'}</button>
      ${pmCfg.enabled ? '' : '<div class="pm-warn">아직 「발송 시작 전」이라 실제로는 나가지 않아요. 아래 시험 발송으로 먼저 확인해 보세요.</div>'}
      <div class="pm-test"><b style="font-size:12.5px;">시험 발송</b>
        <input class="pm-in" id="pmTestNo" style="width:140px;padding:6px 9px;" placeholder="받을 번호" inputmode="numeric" value="${testNo}" oninput="pmTestNo=this.value">
        <button type="button" class="pm-b" style="background:#FEE500;border-color:#E5CF00;color:#3A1D1D;" onclick="pmTestSend()">이 내용 그대로 시험 발송</button>
        <div style="font-size:11.5px;color:var(--muted);width:100%;">지금 화면에 보이는 내용(${pmEsc(pmRcpt.get(pmPrevSid)?.name || '홍길동')})이 그대로 가요. </div></div>
    </div>`;
  } else {
    el.innerHTML = `<div class="pm-under">
      <div class="pm-sum">${pmRcpt.size ? `받는 사람 ${pmRcpt.size}명 → 문자 <b>${c.sms}</b>건${c.skip ? ` · 안 보냄 <b>${c.skip}</b> <span style="color:var(--muted);">(${pmEsc(whyTxt)})</span>` : ''}` : '<span style="color:var(--muted);">왼쪽에서 받는 사람을 넣어 주세요.</span>'}
        <div style="font-size:11.5px;color:var(--muted);">「＋ 학생 이름」을 넣으면 학생마다 이름이 바뀌어 들어가요. 문자는 앱 알림을 켠 학부모님께도 문자로 가요.</div></div>
      <button type="button" id="pmGoBtn" class="pm-go s" onclick="pmSendSms()" ${nGo && pmSmsText.trim() && !pmSending ? '' : 'disabled'}>${pmSending ? '보내는 중…' : !nGo ? '받는 사람을 넣어 주세요' : !pmSmsText.trim() ? '문자 내용을 써 주세요' : `${nGo}건 문자 보내기`}</button>
      ${pmCfg.enabled ? '' : '<div class="pm-warn">아직 「발송 시작 전」이라 실제로는 나가지 않아요. 아래 시험 발송으로 먼저 확인해 보세요.</div>'}
      <div class="pm-warn" style="color:var(--muted);">직접 쓴 문자는 솔라피 연동 키에 「문자 발송」 권한이 있어야 나가요. 지금 키는 알림톡 권한만 있어서, 시험 발송이 실패하면 키에 문자 권한(고정 IP 필요)을 추가해야 해요.</div>
      <div class="pm-test"><b style="font-size:12.5px;">시험 발송</b>
        <input class="pm-in" id="pmTestNo" style="width:140px;padding:6px 9px;" placeholder="받을 번호" inputmode="numeric" value="${testNo}" oninput="pmTestNo=this.value">
        <button type="button" class="pm-b" style="background:#4F7CFF;border-color:#4F7CFF;color:#fff;" onclick="pmTestSend()">이 내용 그대로 시험 발송</button></div>
    </div>`;
  }
}

// ══ 보내기 ══
function pmResultMsg(out, label) {
  const ok = out.filter((x) => x.ok && x.why !== '앱 알림으로 이미 받음');
  const bad = out.filter((x) => !x.ok);
  const nm = (sid) => studentsCache.find((s) => s.id === sid)?.name || sid;
  const by = {}; ok.forEach((x) => { by[x.channel] = (by[x.channel] || 0) + 1; });
  const chTxt = Object.keys(by).map((k) => `${PM_CH_NAME[k] || k} ${by[k]}`).join(' · ');
  showMsg('pmMsg', `${label} — 보냄 ${ok.length}건${chTxt ? ` (${chTxt})` : ''}${bad.length ? ` · 실패 ${bad.length}건: ${bad.map((x) => nm(x.studentId) + (x.who === 'student' ? ' 학생' : '') + '(' + (x.why || '오류') + ')').join(', ')}` : ''}`, bad.length ? 'error' : 'success');
  // (2026.12.11) 보낸 뒤 팝업으로 확실히 알림
  pmDonePopup(label, ok.length, chTxt, bad.map((x) => `${nm(x.studentId)}${x.who === 'student' ? ' 학생' : ''} — ${x.why || '오류'}`));
}
function pmDonePopup(label, n, chTxt, fails) {
  document.getElementById('pmDonePop')?.remove();
  const el = document.createElement('div');
  el.id = 'pmDonePop';
  el.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(26,18,48,.45);display:flex;align-items:center;justify-content:center;';
  el.innerHTML = `<div style="background:#fff;border-radius:8px;padding:22px 24px;width:92%;max-width:380px;box-shadow:0 10px 40px rgba(0,0,0,.25);">
    <div style="font-size:16px;font-weight:800;color:${fails.length ? '#C8341F' : '#2E9E5B'};margin-bottom:8px;">${n ? '발송 완료되었습니다' : '보낸 건이 없습니다'}</div>
    <div style="font-size:13.5px;color:#1E1838;line-height:1.6;">${pmEsc(label)} · <b>${n}건</b> 보냄${chTxt ? ` <span style="color:var(--muted);">(${pmEsc(chTxt)})</span>` : ''}</div>
    ${fails.length ? `<div style="margin-top:10px;font-size:12.5px;color:#C8341F;line-height:1.6;max-height:160px;overflow:auto;">실패 ${fails.length}건<br>${fails.map(pmEsc).join('<br>')}</div>` : ''}
    <button type="button" id="pmDoneOk" style="margin-top:16px;width:100%;padding:10px;border:0;border-radius:6px;background:#5B3FA6;color:#fff;font-size:14px;font-weight:800;font-family:inherit;cursor:pointer;">확인</button></div>`;
  document.body.appendChild(el);
  const close = () => el.remove();
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  document.getElementById('pmDoneOk').onclick = close;
  document.getElementById('pmDoneOk').focus();
}
function pmSendGuard() {
  if (!pmRcpt.size) { alert('받는 사람을 먼저 넣어 주세요.'); return false; }
  if (!pmWho.parent && !pmWho.student) { alert('학부모님 · 학생 본인 중 하나는 골라 주세요.'); return false; }
  if (!pmCfg.enabled) { alert('아직 카톡·문자 발송을 시작하지 않았어요.\n원장님이 「연동 설정 → 발송 시작하기」를 눌러야 실제로 보낼 수 있어요.\n지금은 아래 「시험 발송」으로 확인해 보세요.'); return false; }
  if (!pmSecretSet) { alert('카톡·문자 연동 설정이 아직 안 돼 있어요.'); return false; }
  return true;
}
// (Dec 11 2026) 보내기 전에 미리보기 — 받는 사람마다 실제로 나갈 내용을 한 번에 확인하고 보냄
window.pmSendKakao = function () {
  if (pmSending || !pmSendGuard()) return;
  const all = pmPlan();
  const plan = all.filter((p) => p.ch !== 'skip');
  if (!plan.length) { alert('보낼 수 있는 사람이 없어요.'); return; }
  const au = pmAutoNow();
  const empty = pmVarsOf(pmTpl).filter((k) => !PM_FIXED.includes(k) && !String((pmCommon[pmTpl] || {})[k] || '').trim() && [...pmRcpt.values()].some((s) => !(au && String((au.map.get(s.id) || {})[k] || '').trim())));
  const again = au ? [...pmRcpt.keys()].filter((id) => au.logged[id]).length : 0;
  const noData = PM_AUTOABLE[pmTpl] && au ? [...pmRcpt.values()].filter((s) => !au.map.has(s.id)) : [];
  const c = { kakao: 0, sms: 0, app: 0 }; plan.forEach((p) => { c[p.ch]++; });
  const skip = all.filter((p) => p.ch === 'skip');
  const chip = (ch) => ch === 'app' ? '<span style="background:rgba(46,158,91,0.12);color:#2E9E5B;padding:1px 8px;border-radius:999px;font-size:11px;font-weight:800;">앱 알림</span>' : ch === 'sms' ? '<span style="background:rgba(91,63,166,0.12);color:#5B3FA6;padding:1px 8px;border-radius:999px;font-size:11px;font-weight:800;">문자</span>' : '<span style="background:#FEE500;color:#3A1D1D;padding:1px 8px;border-radius:999px;font-size:11px;font-weight:800;">카톡</span>';
  const rows = plan.map((p, i) => {
    const { v } = pmVarsFor(p.s);
    const body = pmFill(PM_TPL[pmTpl], v);
    const miss = au && PM_AUTOABLE[pmTpl] && !au.map.has(p.s.id);
    return `<div style="border:1px solid ${miss ? 'rgba(200,84,31,0.5)' : 'rgba(30,24,56,0.1)'};border-radius:10px;padding:10px 12px;margin-bottom:8px;">
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:13px;"><b>${i + 1}. ${pmEsc(p.s.name)}</b><span style="color:var(--muted);font-size:12px;">${p.who === 'student' ? '학생 본인' : '학부모님'} · ${pmEsc(p.s.classGroup || '')}</span>${chip(p.ch)}
        ${p.phone && p.ch !== 'app' ? `<span style="color:var(--muted);font-size:12px;">${pmPhoneFmt(p.phone)}</span>` : ''}
        ${miss ? '<span style="color:#C8541F;font-size:11.5px;font-weight:800;">입력된 내용 없음</span>' : ''}${au && au.logged[p.s.id] && p.who === 'parent' ? '<span style="color:var(--muted);font-size:11.5px;">· 이미 한 번 보냄</span>' : ''}</div>
      <pre style="white-space:pre-wrap;font-family:inherit;font-size:12.5px;line-height:1.55;margin:7px 0 0;background:rgba(30,24,56,0.03);padding:8px 10px;border-radius:8px;max-height:170px;overflow:auto;color:var(--off-white);">${pmEsc(body)}</pre></div>`;
  }).join('');
  const ov = document.createElement('div');
  ov.id = 'pmPreviewOv';
  ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(20,14,40,0.55);display:flex;align-items:center;justify-content:center;padding:14px;';
  ov.innerHTML = `<div style="background:#fff;width:100%;max-width:640px;max-height:92vh;display:flex;flex-direction:column;border-radius:16px;overflow:hidden;box-shadow:0 20px 60px rgba(30,24,56,0.25);">
    <div style="padding:16px 18px;border-bottom:1px solid rgba(30,24,56,0.08);">
      <div style="font-size:17px;font-weight:800;">보내기 전 미리보기 — <span style="color:${pmBranch === '산본관' ? '#C99A0A' : '#5B3FA6'};">${pmEsc(pmBranch)}</span> · ${pmEsc(PM_TPL_NAME[pmTpl])}</div>
      <div style="font-size:13px;margin-top:5px;">총 <b>${plan.length}건</b> — 카톡 <b>${c.kakao}</b>${c.app ? ` · 앱 알림 <b>${c.app}</b>` : ''}${c.sms ? ` · 문자 <b>${c.sms}</b>` : ''}${skip.length ? ` · 안 보냄 <b>${skip.length}</b>` : ''}</div>
      ${empty.length ? `<div style="font-size:12.5px;color:#C8541F;margin-top:4px;">비어 있는 칸: ${pmEsc(empty.join(', '))} → 「-」로 나가요</div>` : ''}
      ${noData.length ? `<div style="font-size:12.5px;color:#C8541F;margin-top:4px;">입력된 내용이 없는 학생 ${noData.length}명: ${pmEsc(noData.map((s) => s.name).join(', '))}</div>` : ''}
      ${again ? `<div style="font-size:12.5px;color:var(--muted);margin-top:4px;">이 중 ${again}명은 이미 한 번 보냈어요</div>` : ''}
    </div>
    <div style="padding:14px 18px;overflow:auto;flex:1;">${rows}
      ${skip.length ? `<div style="font-size:12.5px;color:var(--muted);margin-top:6px;line-height:1.6;"><b>안 보내는 ${skip.length}건</b> — ${skip.map((p) => `${pmEsc(p.s.name)}${p.who === 'student' ? '(학생)' : ''} ${pmEsc(p.why || '')}`).join(' · ')}</div>` : ''}
    </div>
    <div style="display:flex;gap:8px;padding:12px 18px;border-top:1px solid rgba(30,24,56,0.08);">
      <button type="button" class="pm-b" style="flex:1;padding:12px;" onclick="document.getElementById('pmPreviewOv').remove()">닫기 (고치기)</button>
      <button type="button" style="flex:2;padding:12px;border:none;border-radius:10px;background:#FEE500;color:#3A1D1D;font-family:inherit;font-size:15px;font-weight:800;cursor:pointer;" onclick="document.getElementById('pmPreviewOv').remove();pmDoSendKakao()">${plan.length}건 보내기</button>
    </div></div>`;
  ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
  document.body.appendChild(ov);
};
window.pmDoSendKakao = async function () {
  if (pmSending || !pmSendGuard()) return;
  const key = PM_GENERAL.includes(pmTpl) ? `${pmKey(pmTpl)}-${Date.now()}` : pmKey(pmTpl);
  const au = pmAutoNow();
  pmSending = true; pmRenderCompose();
  try {
    const items = [];
    pmRcpt.forEach((s) => {
      const { v } = pmVarsFor(s); delete v.연락처;
      if (pmWho.parent) items.push({ studentId: s.id, type: pmTpl, key, vars: v });
      if (pmWho.student) items.push({ studentId: s.id, type: pmTpl, key, vars: v, who: 'student' });
    });
    const res = await httpsCallable(functionsInstance, 'msgSend', { timeout: 300000 })({ items, appMode: pmAppModeNow() });
    pmResultMsg((res.data.results || []).filter((x) => !(x.why === '앱 알림으로 이미 받음')), `${PM_TPL_NAME[pmTpl]}`);
    if (au) await pmFetchAuto();
    pmRenderStatus(); pmLoadLogs();
  } catch (e) {
    showMsg('pmMsg', '발송 오류: ' + (e.message || e) + (String(e.code || '').includes('not-found') ? ' — 서버 함수가 아직 안 올라갔어요. 알림정리_배포.bat 을 먼저 실행해 주세요.' : ''), 'error');
  }
  pmSending = false; pmRenderCompose();
};
window.pmSendSms = async function () {
  if (pmSending || !pmSendGuard()) return;
  const text = pmSmsText.trim();
  if (!text) { alert('문자 내용을 써 주세요.'); return; }
  const plan = pmPlan().filter((p) => p.ch !== 'skip');
  if (!plan.length) { alert('보낼 수 있는 번호가 없어요.'); return; }
  const longest = Math.max(...plan.map((p) => pmBytes(pmSmsPrefix(p.s.branch) + pmFillLoose(text, p.s))));
  if (longest > 2000) { alert('문자가 너무 길어요. 2000byte 안으로 줄여 주세요.'); return; }
  if (!confirm(`${pmBranch} · 직접 쓴 문자\n${plan.length}건 보낼까요? (${longest <= 90 ? '단문' : '장문'})\n\n${pmSmsPrefix(pmBranch)}${pmFillLoose(text, plan[0].s)}`)) return;
  pmSending = true; pmRenderCompose();
  try {
    const items = [];
    pmRcpt.forEach((s) => {
      if (pmWho.parent) items.push({ studentId: s.id, type: 'free', text });
      if (pmWho.student) items.push({ studentId: s.id, type: 'free', text, who: 'student' });
    });
    const res = await httpsCallable(functionsInstance, 'msgSend', { timeout: 300000 })({ items });
    pmResultMsg(res.data.results || [], '문자');
    pmRenderStatus(); pmLoadLogs();
  } catch (e) {
    showMsg('pmMsg', '발송 오류: ' + (e.message || e), 'error');
  }
  pmSending = false; pmRenderCompose();
};
window.pmTestSend = async function () {
  const phone = pmDigits(pmTestNo);
  if (phone.length < 10) { alert('시험으로 받을 번호를 적어 주세요.'); return; }
  const s = pmRcpt.get(pmPrevSid) || null;
  const br = s ? s.branch : pmBranch;
  try {
    let r;
    if (pmMode === 'kakao') {
      const { v } = pmVarsFor(s); delete v.연락처;
      r = await httpsCallable(functionsInstance, 'msgTest')({ phone, branch: br, type: pmTpl, channel: 'kakao', vars: v });
    } else {
      if (!pmSmsText.trim()) { alert('문자 내용을 써 주세요.'); return; }
      r = await httpsCallable(functionsInstance, 'msgTest')({ phone, branch: br, text: pmFillLoose(pmSmsText.trim(), s) });
    }
    showMsg('pmMsg', `시험 발송 완료 (${r.data.sent === 'kakao' ? '카톡' : r.data.sent === 'lms' ? '장문 문자' : '문자'}) — ${pmPhoneFmt(phone)} 휴대폰을 확인하세요.`, 'success');
  } catch (e) { showMsg('pmMsg', '시험 발송 실패: ' + (e.message || e), 'error'); }
};

// ══ 학생별 받는 방법 설정 ══
window.pmRenderRouteList = function () {
  const el = document.getElementById('pmRouteList'); if (!el) return;
  const q = (document.getElementById('pmRouteSearch')?.value || '').trim();
  const onlyOdd = document.getElementById('pmRouteOdd')?.checked;
  let list = studentsCache.filter((s) => s.branch === pmBranch && s.status !== '퇴원' && (!q || (s.name || '').includes(q)));
  if (onlyOdd) list = list.filter((s) => pmRoute(s).ch === 'skip');
  list.sort((a, b) => (a.classGroup || '').localeCompare(b.classGroup || '', 'ko') || (a.name || '').localeCompare(b.name || '', 'ko'));
  const cell = 'padding:7px 6px;border-bottom:1px solid rgba(30,24,56,0.07);font-size:13px;vertical-align:middle;';
  const inp = 'padding:6px 8px;border:1px solid rgba(30,24,56,0.15);border-radius:6px;font-family:inherit;font-size:12.5px;background:#fff;color:var(--off-white);';
  el.innerHTML = list.length ? `<div style="overflow-x:auto;max-height:420px;overflow-y:auto;"><table style="width:100%;border-collapse:collapse;min-width:680px;">
    <thead><tr style="text-align:left;font-size:11.5px;color:var(--muted);position:sticky;top:0;background:#fff;"><th style="padding:6px;">반</th><th style="padding:6px;">이름</th><th style="padding:6px;">학부모 번호</th><th style="padding:6px;">학생 번호</th><th style="padding:6px;">지금 받는 방법</th><th style="padding:6px;">방식</th><th></th></tr></thead><tbody>
    ${list.map((s) => `<tr>
      <td style="${cell}color:var(--muted);">${pmEsc(s.classGroup || '-')}</td>
      <td style="${cell}"><b>${pmEsc(s.name)}</b></td>
      <td style="${cell}font-size:12px;">${s.parentPhone ? pmPhoneFmt(s.parentPhone) : '<span style="color:#C8541F;">없음</span>'}</td>
      <td style="${cell}font-size:12px;">${pmDigits(s.phone).length >= 10 ? pmPhoneFmt(s.phone) : '<span style="color:var(--muted);">없음</span>'}</td>
      <td style="${cell}">${pmBadge(pmRoute(s))}</td>
      <td style="${cell}"><select id="pmMode-${s.id}" style="${inp}">
        <option value="auto" ${(s.msgMode || 'auto') !== 'none' ? 'selected' : ''}>자동 (앱 → 카톡)</option>
        <option value="none" ${s.msgMode === 'none' ? 'selected' : ''}>보내지 않음</option></select></td>
      <td style="${cell}"><button class="btn btn-sm btn-primary" onclick="pmSaveRoute('${s.id}')">저장</button></td>
    </tr>`).join('')}</tbody></table></div>` : '<div style="color:var(--muted);font-size:13px;padding:8px 0;">해당 학생이 없습니다.</div>';
};
window.pmSaveRoute = async function (sid) {
  const s = studentsCache.find((x) => x.id === sid); if (!s) return;
  const mode = document.getElementById('pmMode-' + sid).value;
  try {
    await updateDoc(doc(db, 'students', sid), { msgMode: mode, msgPhone: '' });
    s.msgMode = mode; s.msgPhone = '';
    showMsg('pmRouteMsg', `${s.name} — ${mode === 'auto' ? '자동(앱 → 카톡)' : '보내지 않음'}으로 저장했습니다.`, 'success');
    pmRenderRouteList(); pmRenderStatus();
    pmRenderRcpt(); pmRenderCompose();
  } catch (e) { showMsg('pmRouteMsg', '저장 실패: ' + e.message, 'error'); }
};

// ══ 등원·하원 자동 알림 + 연동 설정 ══
function pmRenderSettings() {
  const a = document.getElementById('pmAutoAtt'); if (a) a.checked = !!pmCfg.autoAttendance;
  const ab = pmCfg.autoBranches || [];
  ['평촌관', '산본관'].forEach((b) => { const c = document.getElementById('pmAutoBr-' + b); if (c) c.checked = !ab.length || ab.includes(b); });
  const box = document.getElementById('pmCfgBox');
  // (2026.12.12) 연동 설정 칸은 화면에서 뺌 — 탭을 열 때 카카오 템플릿 승인 상태만 조용히 확인해서 아이디를 저장
  if (!box) { if (pmSecretSet && pmCfg.pfId) pmKakaoLoad().catch(() => {}); return; }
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
      <b style="font-size:13.5px;flex:1;min-width:220px;">${pmCfg.enabled ? '▶ 카톡·문자 발송 중' : '카톡·문자 발송 시작 전'} <span style="font-weight:500;font-size:12px;color:var(--muted);">— 켜기 전에는 템플릿이 승인돼도 학부모님께 아무것도 나가지 않아요 (시험 발송만 가능)</span></b>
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
  if (!pmSecretSet) { el.innerHTML = '<b style="font-size:13px;">카톡 채널 · 알림톡 템플릿</b><div style="font-size:12.5px;color:var(--muted);margin-top:4px;">아래에 솔라피 키 · 비밀키를 저장하면 여기서 바로 템플릿을 등록하고 심사 요청할 수 있어요.</div>'; return; }
  const chs = pmKk.channels || [], cats = pmKk.categories || [];
  const cell = 'padding:6px 6px;border-bottom:1px solid rgba(30,24,56,0.07);font-size:12.5px;vertical-align:middle;';
  el.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
      <b style="font-size:13px;flex:1;min-width:200px;">카톡 채널 · 알림톡 템플릿 <span style="font-weight:500;color:var(--muted);font-size:12px;">— 여기서 등록하면 바로 카카오 심사로 넘어가고, 승인되면 아이디가 자동으로 저장돼요</span></b>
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
    showMsg('pmCfgMsg', r.inspected ? `「${PM_TPL_NAME[k]}」 등록하고 심사를 요청했어요.` : `등록은 됐는데 심사 요청이 안 됐어요: ${r.why || ''} — 「심사 요청」을 다시 눌러 주세요.`, r.inspected ? 'success' : 'error');
  } catch (e) { showMsg('pmCfgMsg', '등록 실패: ' + e.message, 'error'); }
  pmKakaoLoad();
};
window.pmKakaoInspect = async function (k) {
  const s = pmKk.status[k]; if (!s) return;
  try { await httpsCallable(functionsInstance, 'msgKakao')({ action: 'inspect', templateId: s.templateId }); showMsg('pmCfgMsg', `「${PM_TPL_NAME[k]}」 심사를 요청했어요.`, 'success'); }
  catch (e) { showMsg('pmCfgMsg', '심사 요청 실패: ' + e.message, 'error'); }
  pmKakaoLoad();
};
window.pmToggleEnabled = async function () {
  const on = !pmCfg.enabled;
  if (!confirm(on ? '카톡·문자 발송을 시작할까요?\n이제부터 보내기 버튼과 자동 알림(켜 둔 경우)이 실제로 학부모님께 나가요.' : '카톡·문자 발송을 멈출까요?\n다시 켤 때까지 아무것도 나가지 않아요.')) return;
  try {
    await setDoc(doc(db, 'msgConfig', 'main'), { enabled: on, enabledAt: new Date().toISOString(), enabledBy: window.currentAdmin?.name || '' }, { merge: true });
    pmCfg.enabled = on; pmRenderSettings(); pmRenderStatus();
    showMsg('pmCfgMsg', on ? '▶ 발송을 시작했어요.' : '발송을 멈췄어요.', 'success');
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
    showMsg('pmCfgMsg', '저장했습니다.', 'success');
  } catch (e) { showMsg('pmCfgMsg', '저장 실패: ' + e.message, 'error'); }
};
window.pmTest = async function () {
  const phone = pmDigits(document.getElementById('pmTestPhone').value);
  if (phone.length < 10) { alert('시험 받을 번호를 적어 주세요.'); return; }
  try {
    const r = await httpsCallable(functionsInstance, 'msgTest')({ phone, branch: document.getElementById('pmTestBr').value, type: document.getElementById('pmTestType').value, channel: document.getElementById('pmTestCh').value });
    showMsg('pmCfgMsg', `시험 발송 완료 (${r.data.sent === 'kakao' ? '카톡' : '문자'}) — 휴대폰을 확인하세요.`, 'success');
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
    showMsg('pmAutoMsg', on ? `켰습니다 — ${brs.join(' · ')} 학생이 등원·하원하면 앱이 없는(또는 앱 알림이 안 간) 학부모님께 카톡이 자동으로 가요.` : '자동 알림을 껐습니다. (앱 알림은 그대로 가요)', 'success');
    pmRenderStatus();
  } catch (e) { showMsg('pmAutoMsg', '저장 실패: ' + e.message, 'error'); }
};

// ══ 발송 기록 (선택한 관) ══
// (2026.12.12) 「조회」를 눌렀을 때만 불러옴
let pmLogsOpen = false;
window.pmLogsToggle = function () {
  pmLogsOpen = !pmLogsOpen;
  const el = document.getElementById('pmLogs'), b = document.getElementById('pmLogsBtn');
  if (el) el.style.display = pmLogsOpen ? '' : 'none';
  if (b) b.textContent = pmLogsOpen ? '닫기' : '조회';
  if (pmLogsOpen) { if (el) el.innerHTML = '<div style="color:var(--muted);font-size:12.5px;">불러오는 중…</div>'; pmLoadLogs(); }
};
async function pmLoadLogs() {
  const el = document.getElementById('pmLogs'); if (!el || !pmLogsOpen) return;
  try {
    const qs = await getDocs(query(collection(db, 'msgLogs'), where('month', '==', pmToday().slice(0, 7))));
    const rows = []; qs.forEach((d) => { const x = d.data(); if (x.branch === pmBranch && x.sentAt) rows.push(x); });
    rows.sort((a, b) => (b.sentAt?.seconds || 0) - (a.sentAt?.seconds || 0));
    const chName = { kakao: '카톡', sms: '단문', lms: '장문', app: '앱' };
    pmLogRows = rows;
    el.innerHTML = rows.length ? rows.slice(0, 80).map((x, i) => `<div onclick="pmLogOpen(${i})" title="눌러서 보낸 내용 보기" style="cursor:pointer;display:flex;gap:10px;font-size:12.5px;padding:6px 0;border-bottom:1px solid rgba(30,24,56,0.06);">
      <span style="color:var(--muted);width:92px;flex-shrink:0;">${x.sentAt.toDate().toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
      <b style="width:64px;flex-shrink:0;">${pmEsc(x.studentName || '')}</b>
      <span style="width:120px;flex-shrink:0;">${pmEsc(PM_KIND_NAME[x.type] || x.type)}${x.who === 'student' ? ' · 학생' : ''}</span>
      <span style="color:var(--muted);flex:1;">${pmEsc(x.key || '')}${x.by ? ' · ' + pmEsc(x.by) + (x.byRole === 'teacher' ? 'T' : '') : ''}</span>
      <span>${x.ok === false ? `<span style="color:#D64545;">실패 ${pmEsc(x.why || '')}</span>` : (chName[x.channel] || '')}</span></div>`).join('')
      : '<div style="color:var(--muted);font-size:13px;">이번 달 보낸 기록이 없습니다.</div>';
  } catch (e) { el.innerHTML = `<div style="color:var(--muted);font-size:13px;">기록을 불러오지 못했습니다: ${pmEsc(e.message)}</div>`; }
}
window.pmLoadLogs = pmLoadLogs;
// (2026.12.11) 발송 기록 한 줄을 누르면 그 학생에게 간 내용
let pmLogRows = [];
window.pmLogOpen = function (i) {
  const x = pmLogRows[i]; if (!x) return;
  const chName = { kakao: '카톡', sms: '단문 문자', lms: '장문 문자', app: '앱 알림' };
  document.getElementById('pmLogPop')?.remove();
  const el = document.createElement('div');
  el.id = 'pmLogPop';
  el.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(26,18,48,.45);display:flex;align-items:center;justify-content:center;';
  const when = x.sentAt && x.sentAt.toDate ? x.sentAt.toDate().toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  el.innerHTML = `<div style="background:#fff;border-radius:8px;padding:20px 22px;width:92%;max-width:440px;box-shadow:0 10px 40px rgba(0,0,0,.25);">
    <div style="font-size:15px;font-weight:800;color:#1E1838;">${pmEsc(x.studentName || '')} ${x.who === 'student' ? '학생' : '학부모님'} · ${pmEsc(PM_KIND_NAME[x.type] || x.type || '')}</div>
    <div style="font-size:12px;color:var(--muted);margin:4px 0 12px;">${pmEsc(when)} · ${pmEsc(chName[x.channel] || x.channel || '')}${x.phone ? ' · 번호 끝 ' + pmEsc(x.phone) : ''}${x.by ? ' · 보낸 사람 ' + pmEsc(x.by) : ''}${x.ok === false ? ` · <b style="color:#D64545;">실패 ${pmEsc(x.why || '')}</b>` : ''}</div>
    <div style="white-space:pre-wrap;word-break:break-word;font-size:13px;line-height:1.6;color:#1E1838;background:#F7F6FB;border:1px solid rgba(30,24,56,0.08);border-radius:6px;padding:12px;max-height:55vh;overflow:auto;">${x.text ? pmEsc(x.text) : '<span style="color:var(--muted);">보낸 내용이 저장되지 않은 기록이에요. (오늘 저녁 수정 전에 보낸 것은 내용이 남아 있지 않아요)</span>'}</div>
    <button type="button" id="pmLogOk" style="margin-top:14px;width:100%;padding:10px;border:0;border-radius:6px;background:#5B3FA6;color:#fff;font-size:14px;font-weight:800;font-family:inherit;cursor:pointer;">닫기</button></div>`;
  document.body.appendChild(el);
  el.addEventListener('click', (e) => { if (e.target === el) el.remove(); });
  document.getElementById('pmLogOk').onclick = () => el.remove();
};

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


// ══ 카톡 못 받은 분 (Dec 10 2026) ══
//   지금 연동 키엔 문자 권한이 없어 카톡이 실패해도 대체 문자가 안 나감 →
//   솔라피 발송 결과를 다시 조회해 카톡이 실패한 번호를 모아 보여 줌 (서버 msgCheckFails)
const pmFailOpen = (f) => !f.done && !f.recovered;
function pmFailFor(s) {
  const out = [];
  const par = pmDigits(s.msgMode === 'sms' ? (s.msgPhone || s.parentPhone) : s.parentPhone), stu = pmDigits(s.phone);
  pmFails.forEach((f) => { if (!pmFailOpen(f)) return; if (pmWho.parent && f.phone === par) out.push({ ...f, who: 'parent' }); if (pmWho.student && f.phone === stu) out.push({ ...f, who: 'student' }); });
  return out;
}
async function pmLoadFails(check) {
  const el = document.getElementById('pmFails'); if (!el) return;
  if (check) el.innerHTML = '<div style="color:var(--muted);font-size:13px;">솔라피에서 최근 2주 발송 결과를 확인하는 중…</div>';
  try {
    const r = (await httpsCallable(functionsInstance, 'msgCheckFails', { timeout: 120000 })({ action: check ? 'check' : 'list', days: 14 })).data;
    pmFails = r.rows || []; pmFailsAt = r.checkedAt;
  } catch (e) {
    el.innerHTML = `<div style="color:#D64545;font-size:13px;">확인하지 못했어요: ${pmEsc(e.message || e)}${/not-found|internal/i.test(String(e.code) + String(e.message)) ? ' — 서버 기능이 아직 안 올라간 것 같아요. songmath-functions 폴더의 알림정리_배포.bat 을 실행한 뒤 「↻ 다시 확인」을 눌러 주세요.' : ''}</div>`;
    return;
  }
  pmRenderFails(); pmRenderRcpt();
}
window.pmLoadFails = pmLoadFails;
function pmRenderFails() {
  const el = document.getElementById('pmFails'); if (!el) return;
  const showDone = document.getElementById('pmFailsAll')?.checked;
  // 이 관 학생에게 연결된 번호만 (연결된 학생이 없으면 어느 관에도 안 보임 → 맨 아래 따로)
  const mine = pmFails.filter((f) => (f.matches || []).some((m) => m.branch === pmBranch));
  const orphan = pmFails.filter((f) => !(f.matches || []).length);
  const list = mine.filter((f) => showDone || pmFailOpen(f)).sort((a, b) => String(b.lastAt).localeCompare(String(a.lastAt)));
  const open = mine.filter(pmFailOpen).length;
  const at = pmFailsAt ? new Date(pmFailsAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  const fmtAt = (t) => { const d = new Date(t.length <= 19 && !/Z|\+/.test(t) ? t.replace(' ', 'T') + 'Z' : t); return isNaN(d) ? t : d.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); };
  const cell = 'padding:8px 6px;border-bottom:1px solid rgba(30,24,56,0.07);font-size:13px;vertical-align:top;';
  el.innerHTML = `
    <div style="font-size:13px;margin-bottom:8px;">${open ? `<b style="color:#D64545;">${pmEsc(pmBranch)} ${open}명</b>이 최근 카톡을 못 받았어요. 전화나 휴대폰 문자로 직접 연락해 주시고, 연락했으면 「처리함」을 눌러 주세요.` : `<b style="color:#2E9E5B;">${pmEsc(pmBranch)} — 최근 2주 동안 카톡을 못 받은 분이 없어요.</b>`}
      <span style="color:var(--muted);font-size:12px;">${at ? `(마지막 확인 ${at})` : ''}</span></div>
    ${list.length ? `<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;min-width:640px;">
      <thead><tr style="text-align:left;font-size:11.5px;color:var(--muted);"><th style="padding:6px;">학생</th><th style="padding:6px;">받는 분 · 번호</th><th style="padding:6px;">못 받은 이유</th><th style="padding:6px;">마지막 실패</th><th style="padding:6px;"></th></tr></thead><tbody>
      ${list.map((f) => {
        const ms = (f.matches || []).filter((m) => m.branch === pmBranch);
        const who = [...new Set(ms.map((m) => m.who === 'student' ? '학생 본인' : '학부모님'))].join(' · ');
        return `<tr style="${pmFailOpen(f) ? '' : 'opacity:0.55;'}">
          <td style="${cell}">${ms.map((m) => `<b>${pmEsc(m.name)}</b> <small style="color:var(--muted);">${pmEsc(m.classGroup || '')}</small>`).join('<br>')}</td>
          <td style="${cell}white-space:nowrap;">${pmEsc(who)}<br><b>${pmPhoneFmt(f.phone)}</b></td>
          <td style="${cell}font-size:12.5px;">${pmEsc(f.reason || '카톡 발송 실패')}${f.code ? ` <small style="color:var(--muted);">(${pmEsc(f.code)})</small>` : ''}${(f.count || 0) > 1 ? `<br><small style="color:var(--muted);">2주 동안 ${f.count}번 실패</small>` : ''}</td>
          <td style="${cell}font-size:12.5px;white-space:nowrap;">${pmEsc(fmtAt(String(f.lastAt || '')))}${f.recovered ? '<br><small style="color:#2E9E5B;font-weight:700;">그 뒤 카톡 다시 받음</small>' : ''}</td>
          <td style="${cell}text-align:right;white-space:nowrap;">${f.done ? `<small style="color:var(--muted);">처리함${f.doneBy ? ' · ' + pmEsc(f.doneBy) : ''}</small> <button type="button" class="pm-b" style="padding:4px 8px;" onclick="pmFailDone('${f.phone}', false)">되돌리기</button>`
            : f.recovered ? '' : `<button type="button" class="pm-b" style="padding:5px 10px;" onclick="pmFailDone('${f.phone}', true)">처리함</button>`}</td></tr>`;
      }).join('')}</tbody></table></div>` : ''}
    ${orphan.filter(pmFailOpen).length ? `<div style="font-size:12px;color:var(--muted);margin-top:8px;">학생 정보에 없는 번호 ${orphan.filter(pmFailOpen).length}개: ${orphan.filter(pmFailOpen).map((f) => pmPhoneFmt(f.phone)).join(', ')} (시험 발송 번호 등)</div>` : ''}
    <div style="font-size:11.5px;color:var(--muted);margin-top:8px;line-height:1.6;">· 카톡을 안 쓰거나, 학원 채널을 차단했거나, 72시간 넘게 카톡을 안 연 번호예요. 지금은 연동 키에 문자 권한이 없어서 이런 분께는 대체 문자도 안 가요.<br>· 앱 알림을 켜 달라고 안내하면 다음부터는 무료 앱 알림으로 받아요. 받는 사람 목록에도 <b style="color:#D64545;">⚠ 카톡 못 받음</b>이 표시돼요.</div>`;
}
window.pmRenderFails = pmRenderFails;
window.pmFailDone = async function (phone, done) {
  try {
    const r = (await httpsCallable(functionsInstance, 'msgCheckFails')({ action: 'done', phone, done })).data;
    pmFails = r.rows || []; pmFailsAt = r.checkedAt || pmFailsAt;
    pmRenderFails(); pmRenderRcpt();
  } catch (e) { alert('저장 실패: ' + (e.message || e)); }
};
