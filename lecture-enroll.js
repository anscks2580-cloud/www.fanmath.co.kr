/* ═══════════════════════════════════════════════════════════
   자체 교재 해설 강의 7일 수강 신청 (2026.12.22) — 학생 앱(app.html) · 동영상강의(videos.html) 공용
   · 고등부 학생이 세쌍둥이 교재 강의를 직접 신청하면 승인 없이 바로 수강이 시작되고, 기간이 끝나면 다시 신청할 수 있음
   · 보충강의실 · 기출해설 · Song's Tip · 주간 클리어 · 수리논술은 신청 없이 지금처럼 열림
   · 관리부 화면(admin/js/lectureenroll.js)에서 시작하기 전(settings/lectureEnroll.on 이 true 가 아닐 때)에는 예전과 똑같이 모두 열림
   · 대상 학년 · 강좌 · 기본값은 서버 함수 lectureEnroll.js 와 같아야 함
   ═══════════════════════════════════════════════════════════ */
import { doc, getDoc, getDocs, collection, query, where } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const HIGH = ['고1', '고2', '고3', 'N수'];
const posInt = (v, d) => (Number.isInteger(v) && v > 0 ? v : d);
const needsEnroll = (tag) => String(tag || '').includes('_세쌍둥이');
const DOW = ['일', '월', '화', '수', '목', '금', '토'];

export function untilText(ms) {
  const d = new Date(ms), h = d.getHours(), m = d.getMinutes();
  return `${d.getMonth() + 1}/${d.getDate()}(${DOW[d.getDay()]}) ${h < 12 ? '오전' : '오후'} ${h % 12 || 12}시${m ? ' ' + m + '분' : ''}`;
}

export function createLectureEnroll({ app, db }) {
  let on = false, rule = {}, list = [], max = 2, days = 7;
  const active = () => list.filter((x) => x.end > Date.now());
  const current = (tag) => active().filter((x) => x.tag === tag).sort((a, b) => b.end - a.end)[0] || null;

  async function load(studentUid, grade) {
    // 다 읽은 뒤에 한 번에 바꿈 — 다시 읽다가 인터넷이 끊겨도 먼저 읽은 상태가 남게
    let r = {}, es = [], cfg = {};
    if (HIGH.includes(String(grade || '').trim())) cfg = (await getDoc(doc(db, 'settings', 'lectureEnroll'))).data() || {};
    if (cfg.on === true) {
      const [rs, ls] = await Promise.all([
        getDoc(doc(db, 'lectureEnrollRules', studentUid)),
        getDocs(query(collection(db, 'lectureEnrolls'), where('studentUid', '==', studentUid))),
      ]);
      r = rs.data() || {};
      es = ls.docs.map((d) => { const x = d.data(); return { tag: x.tag, end: x.endAt && x.endAt.toMillis ? x.endAt.toMillis() : 0 }; });
    }
    rule = r; list = es;
    max = posInt(r.max, posInt(cfg.max, 2)); days = posInt(r.days, posInt(cfg.days, 7));
    on = cfg.on === true && r.open !== true;
  }

  // 강좌 하나의 상태: free 신청 필요 없음 / on 수강 중 / ended 기간 끝남 / none 아직 신청 안 함
  function state(tag) {
    if (!on || !needsEnroll(tag)) return { k: 'free' };
    const c = current(tag);
    if (c) return { k: 'on', end: c.end, left: Math.ceil((c.end - Date.now()) / 86400000) };
    return { k: list.some((x) => x.tag === tag) ? 'ended' : 'none' };
  }
  const locked = (tag) => { const k = state(tag).k; return k === 'ended' || k === 'none'; };
  const info = () => ({ on, max, days, blocked: rule.blocked === true, using: [...new Set(active().map((x) => x.tag))] });

  // 신청할 수 없는 까닭 (신청할 수 있으면 '')
  function whyNot() {
    const i = info();
    if (i.blocked) return '수강 신청이 멈춰 있어요. 학원에 문의해 주세요.';
    if (i.using.length >= max) return `한 번에 ${max}개까지 들을 수 있어요. 지금 듣는 강의가 끝나면 신청해 주세요.`;
    return '';
  }

  // 신청 → 바로 수강 시작. 끝나는 때(밀리초)를 돌려줌
  async function apply(tag) {
    const { getFunctions, httpsCallable } = await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-functions.js');
    const r = (await httpsCallable(getFunctions(app, 'asia-northeast3'), 'lectureEnroll')({ tag })).data || {};
    list.push({ tag, end: r.endAt });
    return r.endAt;
  }
  // 물어보고 신청 — 신청됐으면 끝나는 때, 아니면 0
  let busy = false;
  async function ask(tag, label) {
    if (busy) return 0;
    const no = whyNot();
    if (no) { alert(no); return 0; }
    if (!confirm(`「${label}」 강의를 신청할까요?\n\n지금부터 ${days}일 동안 들을 수 있어요. (${untilText(Date.now() + days * 86400000)}까지)\n한 번에 ${max}개까지 들을 수 있고, 지금 ${info().using.length}개를 듣고 있어요.\n기간이 끝나면 다시 신청할 수 있어요.`)) return 0;
    busy = true;
    try { return await apply(tag); }
    catch (e) { alert(/^[가-힣]/.test(e.message || '') ? e.message : '신청하지 못했어요. 잠시 뒤 다시 눌러 주세요.'); return 0; }
    finally { busy = false; }
  }
  return { load, state, locked, info, whyNot, ask };
}
