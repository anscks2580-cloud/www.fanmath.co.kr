/* ═══════════════════════════════════════════════════════════
   영상강의 수강신청 (2026.12.30) — video-enroll.js
   학생 앱(app.html) · 홈페이지 동영상강의(videos.html) 공용
   · 보충강의(보충_…)는 신청 없이 바로, 나머지 강의(정규 · 주간 클리어 · 기출해설 · 수리논술)는 수강신청을 해야 열림
   · 신청 단위 = 강좌(영상 태그). 기출해설만 학년 · 연도 묶음 하나로 신청 (기출_고1_2025_1중간 → 기출_고1_2025)
   · 데이터
       videoEnrolls/{uid}      지금 신청 중인 강좌 { courses: { 강좌: { at, label } } }
       videoEnrollLogs/{자동}   신청 · 취소 · 시청 기록 → 서버 함수 videoEnrollCheck 가 이상하면 관리부 앱 알림
     보충강의 시청은 기록하지 않음 (자주 봐도 이상 알림에 안 들어감)
   · 관리부 화면: 관리자 「영상 수강신청」 (admin/js/videoenroll.js)
   ═══════════════════════════════════════════════════════════ */
import { doc, collection, getDoc, writeBatch, setDoc, serverTimestamp, deleteField } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

export const isFree = (tag) => String(tag || '').trim().startsWith('보충_');
export function courseKey(tag) {
  const t = String(tag || '미분류').trim();
  const m = t.match(/^(기출_[^_]+_\d{4})(_|$)/);
  return m ? m[1] : t;
}
const E = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const p2 = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
export const LOCK = '<svg class="ve-lock" viewBox="0 0 24 24" aria-hidden="true"><path class="ve-sh" d="M8 11V8a4 4 0 0 1 8 0v3"/><rect x="5" y="11" width="14" height="9" rx="2"/></svg>';

const CSS = `
.ve-lock{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;vertical-align:-3px;margin-right:4px}
.ve-bg{position:fixed;inset:0;z-index:400;background:rgba(26,18,48,.62);display:flex;align-items:center;justify-content:center;padding:16px;font-family:'Pretendard',-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif}
.ve-dlg{background:#fff;color:#1A1230;width:100%;max-width:420px;max-height:92vh;overflow:auto;overscroll-behavior:contain;border-radius:22px;padding:22px 20px 20px;animation:veUp .2s ease;word-break:keep-all;outline:none;text-align:left}
.ve-dlg h3{font-size:20px;line-height:1.3;margin:0;font-weight:800;letter-spacing:-.3px;color:#1A1230}
.ve-dlg p{font-size:14.5px;line-height:1.6;color:#4A4160;margin:8px 0 0}
.ve-c{background:#F4F2F9;border-radius:14px;padding:13px 15px;margin-top:13px}.ve-c b{display:block;font-size:16px;line-height:1.35}.ve-c small{font-size:13px;color:#6F6987}
.ve-w{background:#FFF4CC;border-radius:12px;padding:10px 13px;font-size:14px;line-height:1.55;margin-top:10px}
.ve-r{display:flex;gap:12px;align-items:flex-start;padding:11px 0;border-top:1px solid #E3DEEF;font-size:14.5px;line-height:1.5}.ve-r:first-of-type{margin-top:12px}
.ve-r i{flex:none;width:80px;text-align:center;font:800 13px/1.4 inherit;font-style:normal;font-weight:800;font-size:13px;border-radius:8px;padding:4px 0;background:#EEE9F8;color:#5B3FA6}.ve-r i.g{background:#E3F3EA;color:#23784A}
.ve-er{color:#B8361A;font-weight:700;font-size:14px;margin-top:10px}
.ve-b{display:grid;grid-template-columns:1fr 2fr;gap:8px;margin-top:16px}.ve-b.one{grid-template-columns:1fr}
.ve-b button{min-height:50px;border:0;border-radius:13px;font:inherit;font-weight:800;font-size:15.5px;cursor:pointer;background:#5B3FA6;color:#fff;touch-action:manipulation}.ve-b button.s{background:#EEE9F8;color:#5B3FA6}.ve-b button:disabled{opacity:.55;cursor:default}
.ve-dlg button:focus-visible{outline:3px solid #F5C518;outline-offset:2px}
.ve-l{display:flex;align-items:center;gap:10px;padding:11px 0;border-top:1px solid #E3DEEF;font-size:14.5px}.ve-l:first-of-type{margin-top:12px}.ve-l span{flex:1;font-weight:700}.ve-l button{flex:none;min-height:40px;border:1px solid #DCD2F2;background:#fff;border-radius:10px;padding:0 12px;font:inherit;font-size:13px;font-weight:700;color:#4A4160;cursor:pointer}
@keyframes veUp{from{transform:translateY(24px);opacity:0}}
@media (prefers-reduced-motion:reduce){.ve-dlg{animation:none}}`;
if (!document.getElementById('veCss')) { const s = document.createElement('style'); s.id = 'veCss'; s.textContent = CSS; document.head.appendChild(s); }

// 창 하나 띄우기. ok() 가 끝나야 닫힘 — 실패하면 창 안에 이유를 보여 주고 다시 누를 수 있음
function dialog({ title, body, ok, okLabel, no }) {
  return new Promise((done) => {
    const last = document.activeElement, bg = document.createElement('div');
    bg.className = 've-bg';
    bg.innerHTML = `<div class="ve-dlg" role="dialog" aria-modal="true" aria-labelledby="veT" tabindex="-1"><h3 id="veT">${title}</h3>${body}<div class="ve-er" role="alert" hidden></div><div class="ve-b ${no ? '' : 'one'}">${no ? `<button type="button" class="s" data-n>${no}</button>` : ''}<button type="button" data-y>${okLabel}</button></div></div>`;
    const close = (v) => { document.removeEventListener('keydown', key, true); bg.remove(); try { last && last.focus({ preventScroll: true }); } catch (e) {} done(v); };
    const y = bg.querySelector('[data-y]'), n = bg.querySelector('[data-n]'), er = bg.querySelector('.ve-er');
    let busy = false;
    const key = (e) => {
      if (e.key === 'Escape' && !busy) { e.stopPropagation(); close(false); }
      if (e.key === 'Tab') { const b = [...bg.querySelectorAll('button:not(:disabled)')], i = b.indexOf(document.activeElement); if (b.length) { e.preventDefault(); b[(i + (e.shiftKey ? -1 : 1) + b.length) % b.length].focus(); } }
    };
    y.onclick = async () => {
      if (!ok) return close(true);
      busy = y.disabled = true; if (n) n.disabled = true; const t = y.textContent; y.textContent = '처리 중…'; er.hidden = true;
      try { await ok(); close(true); }
      catch (e) { console.error('[수강신청]', e); busy = y.disabled = false; if (n) n.disabled = false; y.textContent = t; er.textContent = '처리하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.'; er.hidden = false; }
    };
    if (n) n.onclick = () => close(false);
    bg.onclick = (e) => { if (e.target === bg && !busy) close(false); };
    document.addEventListener('keydown', key, true);
    document.body.appendChild(bg);
    bg.querySelector('.ve-dlg').focus({ preventScroll: true });
  });
}

export function makeEnroll(db, uid) {
  let courses = {}, ses = null;
  const KEY = `ve_ses_${uid}`;
  const api = {
    failed: false,
    // 신청 내역 불러오기. 못 불러오면 잠긴 채로 두고 failed 표시
    async load() {
      try {
        const d = await getDoc(doc(db, 'videoEnrolls', uid));
        courses = (d.exists() && d.data().courses) || {}; api.failed = false;
      } catch (e) { api.failed = true; console.error('[수강신청] 신청 내역을 불러오지 못함', e); }
      flushOld();
    },
    has: (key) => !!courses[key],
    can: (tag) => isFree(tag) || !!courses[courseKey(tag)],   // 지금 볼 수 있는 강의인지
    list: () => Object.entries(courses).map(([key, v]) => ({ key, label: v.label || key, at: api.at(key) })),
    at: (key) => { const a = courses[key] && courses[key].at; return a ? (a.toDate ? a.toDate() : new Date(a)) : null; },

    // 신청 확인 창 → 신청되면 true
    ask(key, label, total) {
      const n = Object.keys(courses).length;
      return dialog({ title: '이 강의를 신청할까요?', okLabel: '수강신청', no: '닫기', ok: () => save(key, label, true),
        body: `<div class="ve-c"><b>${E(label)}</b><small>총 ${total}강</small></div>${n ? `<div class="ve-w">지금 <b>${n}개</b> 강좌를 듣고 있어요. 꼭 필요한 강의인지 한 번 더 생각해 보세요.</div>` : ''}<p>신청하면 바로 열려요. 여러 강의를 한꺼번에 신청하거나 신청과 취소를 반복하면 학원에서 확인해요.</p>` });
    },
    askCancel(key, label) {
      return dialog({ title: '수강을 취소할까요?', okLabel: '수강 취소', no: '계속 듣기', ok: () => save(key, label, false),
        body: `<div class="ve-c"><b>${E(label)}</b></div><p>강의가 다시 잠겨요. 들은 기록은 지워지지 않아요.</p>` });
    },
    // 바뀐 방법 안내 — 이 기기에서 한 번만
    async intro() {
      const k = `ve_intro_${uid}`;
      try { if (localStorage.getItem(k)) return; } catch (e) { return; }
      if (document.querySelector('.ve-bg')) return;
      await dialog({ title: '영상강의 보는 방법이<br>바뀌었어요', okLabel: '확인했어요',
        body: '<p>이제 들을 강의를 먼저 신청해야 볼 수 있어요.</p><div class="ve-r"><i class="g">보충강의</i><span>신청 없이 언제든 바로 볼 수 있어요.</span></div><div class="ve-r"><i>그 외 강의</i><span>정규 강의, 주간 클리어, 기출해설, 수리논술은 수강신청을 하면 바로 열려요.</span></div><div class="ve-r"><i>듣던 강의</i><span>들은 기록은 그대로 남아 있어요. 신청하면 이어서 볼 수 있어요.</span></div>' });
      try { localStorage.setItem(k, '1'); } catch (e) {}
    },

    // ── 시청 기록: 영상 하나를 열어서 닫을 때까지 실제로 재생된 시간 ──
    begin(v, label, done) {
      api.end();
      if (isFree(v.tag)) return;
      ses = { key: courseKey(v.tag), label: String(label || '').slice(0, 200), videoId: v.id, videoTitle: String(v.title || '').slice(0, 300), done: !!done, sec: 0, ymd: today(), ms: Date.now() };
    },
    tick(dt) {
      if (!ses) return;
      const b = Math.floor(ses.sec); ses.sec += dt;
      if (Math.floor(ses.sec) !== b) { try { localStorage.setItem(KEY, JSON.stringify(ses)); } catch (e) {} }   // 앱이 갑자기 꺼져도 다음에 들어올 때 남김
    },
    end() { const s = ses; ses = null; if (s) send(s); },
  };
  function send(s) {
    try { localStorage.removeItem(KEY); } catch (e) {}
    if (!s || !(s.sec >= 1) || !s.key) return;   // 재생되지 않은 것은 남기지 않음
    setDoc(doc(collection(db, 'videoEnrollLogs')), { studentUid: uid, kind: 'watch', key: s.key, label: s.label, videoId: s.videoId, videoTitle: s.videoTitle, sec: Math.round(s.sec), done: s.done, ymd: s.ymd, ms: s.ms, at: serverTimestamp() })
      .catch((e) => console.warn('[시청 기록] 저장 실패', e.message));
  }
  function flushOld() { let s = null; try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {} if (s && !ses) send(s); }
  async function save(key, label, on) {
    label = String(label || key).slice(0, 200);
    const b = writeBatch(db);
    b.set(doc(db, 'videoEnrolls', uid), { studentUid: uid, courses: { [key]: on ? { at: serverTimestamp(), label } : deleteField() }, updatedAt: serverTimestamp() }, { merge: true });
    b.set(doc(collection(db, 'videoEnrollLogs')), { studentUid: uid, kind: on ? 'en' : 'off', key, label, ymd: today(), ms: Date.now(), at: serverTimestamp() });
    // 인터넷이 끊기면 저장이 끝나지 않고 계속 기다리므로 15초 뒤 실패로 알림
    await Promise.race([b.commit(), new Promise((_, no) => setTimeout(() => no(new Error('시간 초과')), 15000))]);
    if (on) courses[key] = { at: new Date(), label }; else delete courses[key];
  }
  // 신청한 강의 목록 창 (홈페이지용) — 여기서 취소
  api.manage = async (labelOf, changed) => {
    for (;;) {
      let pick = null;
      const l = api.list();
      const p = dialog({ title: '신청한 강의', okLabel: '닫기', body: l.length ? l.map((c, i) => `<div class="ve-l"><span>${E(labelOf(c.key) || c.label)}</span><button type="button" data-c="${i}">수강 취소</button></div>`).join('') : '<p>아직 신청한 강의가 없어요. 목록에서 「신청 필요」가 붙은 강의를 눌러 신청해 주세요.</p>' });
      document.querySelectorAll('.ve-bg [data-c]').forEach((b) => { b.onclick = () => { pick = l[+b.dataset.c]; document.querySelector('.ve-bg [data-y]').click(); }; });
      await p;
      if (!pick) return;
      if (await api.askCancel(pick.key, labelOf(pick.key) || pick.label)) changed();
    }
  };
  return api;
}
