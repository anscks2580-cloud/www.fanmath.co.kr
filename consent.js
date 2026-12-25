/* ═══════════════════════════════════════════════════════════
   앱 개인정보 수집 · 이용 동의 (2026.12.25) — consent.js
   · 넣은 곳: app.html(학생) · parent.html(학부모)
   · 학생: 중3 이상만 본인이 동의. 초등 ~ 중2는 만 14세 미만일 수 있어 학부모 앱에서만 받음 (생년월일을 받지 않아 학년으로 나눔)
   · 학부모: 형제 · 자매를 한 번에 보여 주고, 아이마다 기록을 따로 남김
   · 동의하지 않아도 앱은 그대로 쓸 수 있음. 「나중에」를 누르면 다음 날 다시 물음
   · 기록: privacyConsents (누를 때마다 새 기록이 쌓이고 고칠 수 없음 — 가장 마지막 기록이 현재 상태)
   · 다시 보기 · 바꾸기: window.swcConsentOpen()
   · 문구를 바꾸면 VER 를 새 날짜로 바꾸고 새 문구를 TEXTS 에 추가 (예전 문구는 지우지 말 것 — 무엇에 동의했는지의 근거)
       → 모두에게 다시 한 번 물음. rules/firestore.rules 의 privacyConsents 버전도 함께
   ═══════════════════════════════════════════════════════════ */
import { getApps } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, doc, getDoc, getDocs, collection, query, where, writeBatch, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-functions.js";

const VER = '2026-12-25';
const TEXTS = {
  '2026-12-25': {
    student: [
      ['이용 목적', '수업 · 숙제 · 출결 관리, 성적과 학습 기록 안내, 앱 알림'],
      ['수집 항목', '이름, 학교, 학년, 휴대폰 번호, 로그인 계정, 출결, 숙제와 시험 점수, 강의 시청 기록, 앱 이용 정보'],
      ['보유 기간', '재원 기간과 퇴원 후 1년 (법에서 따로 정한 기록은 그 기간)'],
      ['동의하지 않을 권리', '동의하지 않아도 앱과 수업은 그대로 이용할 수 있어요. 수업에 꼭 필요한 정보는 수강 계약에 따라 계속 처리해요.'],
    ],
    parent: [
      ['이용 목적', '자녀의 수업 · 숙제 · 출결 관리, 성적과 학습 기록 안내, 상담, 앱 알림과 카카오톡 · 문자 안내, 교습비 청구와 결제'],
      ['수집 항목', '자녀: 이름, 학교, 학년, 휴대폰 번호, 로그인 계정, 출결, 숙제와 시험 점수, 강의 시청 기록, 앱 이용 정보 / 학부모: 휴대폰 번호, 로그인 계정, 상담 내용, 결제 내역, 앱 이용 정보'],
      ['보유 기간', '재원 기간과 퇴원 후 1년 (법에서 따로 정한 기록은 그 기간)'],
      ['동의하지 않을 권리', '동의하지 않아도 앱과 수업은 그대로 이용할 수 있어요. 수업에 꼭 필요한 정보는 수강 계약에 따라 계속 처리해요.'],
    ],
  },
};
const SELF = ['중3', '고1', '고2', '고3', 'N수'];   // 본인이 동의할 수 있는 학년
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const demo = () => { try { return localStorage.getItem('fmDemo') === '1'; } catch (e) { return false; } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const ms = (t) => (t && t.toMillis ? t.toMillis() : 0);
let ST = null;   // { user, db, role, kids, last }

async function load(user, app) {
  const db = getFirestore(app);
  let role = '', kids = [];
  const p = await getDoc(doc(db, 'parents', user.uid));
  if (p.exists()) {
    role = 'parent';
    let ids = [];
    try { const r = await httpsCallable(getFunctions(app, 'asia-northeast3'), 'parentKids')(); ids = ((r.data && r.data.kids) || []).map((k) => k.id); } catch (e) { console.warn('[동의] 형제 · 자매', e.message); }
    if (!ids.length && p.data().studentId) ids = [p.data().studentId];
    for (const id of ids) { const s = await getDoc(doc(db, 'students', id)).catch(() => null); if (s && s.exists() && s.data().status !== '퇴원') kids.push({ id, ...s.data() }); }
  } else {
    const s = await getDoc(doc(db, 'students', user.uid));
    if (!s.exists() || s.data().status === '퇴원' || !SELF.includes(s.data().grade)) return null;
    role = 'student'; kids = [{ id: user.uid, ...s.data() }];
  }
  if (!kids.length) return null;
  const last = {};
  (await getDocs(query(collection(db, 'privacyConsents'), where('byUid', '==', user.uid)))).forEach((d) => {
    const x = d.data(); if (x.version !== VER) return;
    if (!last[x.studentId] || ms(x.at) > ms(last[x.studentId].at)) last[x.studentId] = x;
  });
  return { user, db, role, kids, last };
}

const CSS = `
#swc-cs{position:fixed;inset:0;z-index:2147482000;background:rgba(30,20,60,.6);display:flex;align-items:center;justify-content:center;padding:16px;font-family:inherit;}
#swc-cs .bx{background:#fff;border-radius:16px;max-width:420px;width:100%;max-height:calc(100% - 20px);display:flex;flex-direction:column;box-shadow:0 18px 50px rgba(0,0,0,.3);color:#2a2340;word-break:keep-all;overflow-wrap:break-word;}
#swc-cs .sc{overflow:auto;padding:22px 20px 8px;}
#swc-cs h3{margin:0 0 6px;font-size:18px;color:#5B3FA6;}
#swc-cs p{margin:0 0 12px;font-size:13.5px;line-height:1.6;color:#555;}
#swc-cs .kd{background:#F5F2FC;border-radius:10px;padding:10px 12px;font-size:13.5px;line-height:1.7;margin-bottom:12px;}
#swc-cs dl{margin:0;} #swc-cs dt{font-size:12.5px;font-weight:700;color:#5B3FA6;margin-top:10px;} #swc-cs dd{margin:2px 0 0;font-size:13.5px;line-height:1.6;}
#swc-cs dd.k{font-weight:700;font-size:15px;}
#swc-cs a{color:#5B3FA6;font-size:13px;}
#swc-cs .ft{padding:12px 20px 16px;border-top:1px solid #eee;}
#swc-cs .ft button{width:100%;min-height:46px;border-radius:10px;font-size:15px;font-weight:700;font-family:inherit;cursor:pointer;}
#swc-cs .yes{border:0;background:#5B3FA6;color:#fff;} #swc-cs .no{border:1px solid #cfc6e8;background:#fff;color:#4a4168;margin-top:8px;}
#swc-cs .ft .later{border:0;background:none;color:#6B6580;font-size:13.5px;font-weight:400;min-height:40px;margin-top:4px;}
#swc-cs button:disabled{opacity:.6;} #swc-cs .msg{font-size:13px;color:#C93B3B;min-height:0;margin-bottom:6px;}
`;
const LATER = () => 'swc_consent_later_' + ST.user.uid;

function show(kids, manual) {
  if (document.getElementById('swc-cs')) return;
  if (!document.getElementById('swc-cs-css')) { const s = document.createElement('style'); s.id = 'swc-cs-css'; s.textContent = CSS; document.head.appendChild(s); }
  const par = ST.role === 'parent', el = document.createElement('div'); el.id = 'swc-cs';
  const state = (k) => { const x = ST.last[k.id]; if (!x) return '아직 답하지 않음'; const d = new Date(ms(x.at) + 9 * 3600e3); return `${x.agreed ? '동의함' : '동의하지 않음'} (${d.getUTCFullYear()}.${d.getUTCMonth() + 1}.${d.getUTCDate()})`; };
  el.innerHTML = `<div class="bx" role="dialog" aria-modal="true" aria-labelledby="swc-cs-t"><div class="sc">
    <h3 id="swc-cs-t">개인정보 수집 · 이용 동의</h3>
    <p>${manual ? '지금 상태를 확인하고 바꿀 수 있어요.' : '학원에서 동의를 한 번씩 받고 있어요. 읽어 보시고 골라 주세요.'}</p>
    <div class="kd">${kids.map((k) => `<div><b>${esc(k.name)}</b> ${esc([k.branch, k.grade].filter(Boolean).join(' · '))}${manual ? ` — ${state(k)}` : ''}</div>`).join('')}${par ? `<div style="font-size:12.5px;color:#6B6580;margin-top:4px;">학부모님 본인과 자녀의 정보에 대한 동의예요. 만 14세 미만 자녀는 보호자로서 동의하시게 돼요.</div>` : ''}</div>
    <dl>${TEXTS[VER][ST.role].map(([a, b]) => `<dt>${esc(a)}</dt><dd${a === '보유 기간' ? ' class="k"' : ''}>${esc(b)}</dd>`).join('')}</dl>
    <p style="margin-top:12px;"><a href="privacy.html" target="_blank" rel="noopener">개인정보처리방침 전체 보기</a></p>
  </div><div class="ft"><div class="msg" role="alert"></div>
    <button type="button" class="yes">동의합니다</button><button type="button" class="no">동의하지 않습니다</button><button type="button" class="later">${manual ? '닫기' : '나중에'}</button>
  </div></div>`;
  document.body.appendChild(el);
  const q = (s) => el.querySelector(s);
  q('.later').onclick = () => { if (!manual) try { localStorage.setItem(LATER(), today()); } catch (e) {} el.remove(); };
  const save = async (agreed) => {
    el.querySelectorAll('button').forEach((b) => { b.disabled = true; }); q('.msg').textContent = '';
    try {
      const b = writeBatch(ST.db);
      kids.forEach((k) => b.set(doc(collection(ST.db, 'privacyConsents')), {
        studentId: k.id, studentName: k.name || '', branch: k.branch || '', grade: k.grade || '',
        byUid: ST.user.uid, byRole: ST.role, version: VER, agreed, at: serverTimestamp() }));
      await b.commit();
      kids.forEach((k) => { ST.last[k.id] = { agreed, at: { toMillis: () => Date.now() } }; });
      el.remove();
    } catch (e) {
      console.error('[동의]', e); el.querySelectorAll('button').forEach((b) => { b.disabled = false; });
      q('.msg').textContent = '저장하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.';
    }
  };
  q('.yes').onclick = () => save(true); q('.no').onclick = () => save(false);
}

// 내 정보 화면에서 다시 보기 · 바꾸기
window.swcConsentOpen = () => {
  if (ST) show(ST.kids, true);
  else alert('초등학생부터 중2까지는 학부모님 앱에서 동의를 받고 있어요. 궁금한 점은 학원으로 문의해 주세요.');
};

(async () => {
  if (demo()) return;   // 시연 화면은 제외
  let app = null; for (let i = 0; i < 100 && !(app = getApps().find((a) => a.name === '[DEFAULT]')); i++) await wait(100);
  if (!app) return;
  let started = false;
  onAuthStateChanged(getAuth(app), async (user) => {
    if (!user || user.isAnonymous || started) return; started = true;
    try {
      ST = await load(user, app); if (!ST) return;
      const need = ST.kids.filter((k) => !ST.last[k.id]); if (!need.length) return;
      try { if (localStorage.getItem(LATER()) === today()) return; } catch (e) {}
      await wait(2000);
      while (document.getElementById('swc-pwf')) await wait(700);   // 첫 로그인 비밀번호 바꾸기가 먼저
      show(need, false);
    } catch (e) { console.warn('[동의]', e.message); }   // 불러오지 못하면 묻지 않고 다음에 다시
  });
})();
