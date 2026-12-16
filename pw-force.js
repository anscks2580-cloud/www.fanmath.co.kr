/* ═══════════════════════════════════════════════════════════
   첫 로그인 비밀번호 바꾸기 (2026.12.07) — pw-force.js
   · 학원이 만들어 준 학생·학부모 계정(비밀번호 = 휴대폰 번호)은 로그인하면 비밀번호를 꼭 한 번 바꿔야 함
   · 한 번 바꾸면(pwChanged) 다시 묻지 않음
   · 제외: 직접 회원가입한 학생·학부모(selfSignup), 「비밀번호 발급」으로 난수를 받은 계정(pwIssued)
   · 넣은 곳: app.html · parent.html · mypage.html · videos.html · index.html (자동 실행)
             login.html 은 로그인 직후 window.swcPwForce(user, 방금 넣은 비밀번호) 로 직접 부름
   ═══════════════════════════════════════════════════════════ */
import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, onAuthStateChanged, EmailAuthProvider, reauthenticateWithCredential, updatePassword, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, doc, getDoc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const CFG = { apiKey: "AIzaSyD_eYNKzfa-aT41E3Dqt_HyJc6UeSR5ErA", authDomain: "songmath.firebaseapp.com", projectId: "songmath", storageBucket: "songmath.firebasestorage.app", messagingSenderId: "936295436575", appId: "1:936295436575:web:d1e201508719850cfbe02a" };
const DOMAIN = '@songmath.kr';
const PARENT_SUFFIX = ['.p', '.2.p', '.3.p', '.4.p'];

// 예전 비밀번호(휴대폰 번호)인지 — 아니면 이미 바꾼 것으로 봄
const phoneLike = (pw) => /^01[0-9]{8,9}$/.test(String(pw || '').replace(/-/g, ''));
// (2026.12.12) 휴대폰이 없는 학생의 초기 비밀번호(1111 · 2222 … → 내부에서는 1111##)도 꼭 한 번 바꿔야 함
const padPw = (pw) => pw.length < 6 ? (pw + '######').slice(0, 6) : pw;
const initLike = (pw) => phoneLike(pw) || /^(\d)\1{3}##$/.test(String(pw || ''));
const LS = (uid) => 'swc_pw_changed_' + uid;
// 바꿨다는 표시: 이 기기(localStorage) + 서버(pwChanged). 서버 저장이 막혀도 이 기기에서는 다시 묻지 않음
async function mark(uid, col) {
  try { localStorage.setItem(LS(uid), '1'); } catch (e) {}
  try { await updateDoc(doc(getFirestore(await waitApp(), (() => { try { return localStorage.getItem('fmDemo') === '1' ? 'demo' : '(default)'; } catch (e) { return '(default)'; } })()), col, uid), { pwChanged: true, pwChangedAt: serverTimestamp() }); return true; }
  catch (e) { console.warn('pwChanged 표시 실패', e); return false; }
}

const mainApp = () => getApps().find((a) => a.name === '[DEFAULT]') || null;
async function waitApp() { for (let i = 0; i < 100; i++) { const a = mainApp(); if (a) return a; await new Promise((r) => setTimeout(r, 100)); } return initializeApp(CFG); }

// 이 계정이 비밀번호를 바꿔야 하는지 → { col: 'students'|'parents' } 또는 null
async function needs(user) {
  if (!user || !user.email || !user.email.endsWith(DOMAIN)) return null;   // 카카오·네이버·구글 간편 가입 계정은 해당 없음
  const db = getFirestore(await waitApp(), (() => { try { return localStorage.getItem('fmDemo') === '1' ? 'demo' : '(default)'; } catch (e) { return '(default)'; } })());
  for (const col of ['students', 'parents']) {
    let d = null;
    try { d = await getDoc(doc(db, col, user.uid)); } catch (e) { continue; }
    if (!d || !d.exists()) continue;
    const x = d.data() || {};
    if (x.selfSignup || x.pwChanged || x.pwIssued) return null;
    // 이 기기에서 이미 바꿨으면 묻지 않고, 서버 표시만 다시 저장 시도
    let local = false; try { local = localStorage.getItem(LS(user.uid)) === '1'; } catch (e) {}
    if (local) { mark(user.uid, col); return null; }
    return { col };
  }
  return null;
}

// 학생 ↔ 학부모가 같은 아이디(학생 이름)를 쓰므로 서로 같은 비밀번호면 안 됨
async function clashes(email, newPw) {
  const local = email.slice(0, -DOMAIN.length);
  const pm = local.match(/^(.*?)(\.\d)?\.p$/);
  const others = pm ? [pm[1] + DOMAIN] : PARENT_SUFFIX.map((s) => local + s + DOMAIN);
  const chk = getApps().find((a) => a.name === 'pwforce-check') || initializeApp(CFG, 'pwforce-check');
  const a2 = getAuth(chk);
  for (const em of others) {
    try { await signInWithEmailAndPassword(a2, em, newPw); await signOut(a2).catch(() => {}); return true; } catch (e) { /* 안 열리면 겹치지 않음 */ }
  }
  return false;
}

const CSS = `
#swc-pwf{position:fixed;inset:0;z-index:2147483000;background:rgba(30,20,60,.72);display:flex;align-items:center;justify-content:center;padding:18px;font-family:'Gowun Dodum','Pretendard','Apple SD Gothic Neo','Malgun Gothic',sans-serif;}
#swc-pwf .bx{background:#fff;border-radius:16px;max-width:380px;width:100%;padding:24px 22px 18px;box-shadow:0 18px 50px rgba(0,0,0,.3);color:#2a2340;}
#swc-pwf h3{margin:0 0 6px;font-size:18px;color:#5B3FA6;}
#swc-pwf p{margin:0 0 14px;font-size:13px;line-height:1.6;color:#555;}
#swc-pwf label{display:block;font-size:12px;font-weight:700;margin:10px 0 4px;color:#5B3FA6;}
#swc-pwf input{width:100%;box-sizing:border-box;padding:11px 12px;border:1px solid #d8d0ee;border-radius:9px;font-size:15px;font-family:inherit;}
#swc-pwf input:focus{outline:none;border-color:#5B3FA6;}
#swc-pwf .hint{font-size:11px;color:#888;margin-top:4px;}
#swc-pwf .msg{font-size:12.5px;margin-top:10px;min-height:16px;color:#D64545;}
#swc-pwf .msg.ok{color:#2E9E5B;}
#swc-pwf button.go{width:100%;margin-top:12px;padding:13px;border:none;border-radius:10px;background:#5B3FA6;color:#fff;font-size:15px;font-weight:700;font-family:inherit;cursor:pointer;}
#swc-pwf button.go:disabled{opacity:.6;}
#swc-pwf .out{display:block;margin:12px auto 0;background:none;border:none;color:#999;font-size:12px;text-decoration:underline;cursor:pointer;font-family:inherit;}
`;

// 화면을 막고 비밀번호를 바꾸게 함 — 바꾸면 true, 로그아웃하면 false
function showForm(user, col, knownPw) {
  return new Promise((resolve) => {
    if (!document.getElementById('swc-pwf-css')) { const st = document.createElement('style'); st.id = 'swc-pwf-css'; st.textContent = CSS; document.head.appendChild(st); }
    document.getElementById('swc-pwf')?.remove();
    const isParent = col === 'parents';
    const box = document.createElement('div');
    box.id = 'swc-pwf';
    box.innerHTML = `<div class="bx" role="dialog" aria-modal="true">
      <h3>🔒 비밀번호를 바꿔 주세요</h3>
      <p>지금 비밀번호는 ${isParent ? '학부모님' : '학생'} 휴대폰 번호라서 다른 사람이 알 수 있어요.<br>안전하게 쓰려면 <b>딱 한 번만</b> 새 비밀번호로 바꿔 주세요.<br><span style="color:#5B3FA6;">아이디는 그대로예요.</span></p>
      ${knownPw ? '' : `<label>지금 비밀번호</label><input id="pwf-cur" type="password" autocomplete="current-password" placeholder="${isParent ? '학부모님 휴대폰 번호' : '학생 휴대폰 번호'}">`}
      <label>새 비밀번호</label><input id="pwf-new" type="password" autocomplete="new-password" placeholder="영문 + 숫자 6자 이상">
      <div class="hint">영문과 숫자를 섞어 6자 이상 · 휴대폰 번호는 쓸 수 없어요</div>
      <label>새 비밀번호 확인</label><input id="pwf-new2" type="password" autocomplete="new-password" placeholder="한 번 더">
      <div class="msg" id="pwf-msg"></div>
      <button class="go" id="pwf-go" type="button">비밀번호 바꾸기</button>
      <button class="out" id="pwf-out" type="button">로그아웃</button>
    </div>`;
    document.body.appendChild(box);
    const $ = (id) => document.getElementById(id);
    const msg = (t, ok) => { const m = $('pwf-msg'); m.textContent = t || ''; m.className = 'msg' + (ok ? ' ok' : ''); };
    ($('pwf-cur') || $('pwf-new')).focus();
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('pwf-go').click(); });
    $('pwf-out').onclick = async () => {
      try { await signOut(getAuth(await waitApp())); } catch (e) {}
      box.remove(); resolve(false);
      if (!/login\.html/.test(location.pathname)) location.replace('login.html');
    };
    $('pwf-go').onclick = async () => {
      const cur = knownPw || padPw(String($('pwf-cur').value || '').trim().replace(/-/g, ''));
      const pw = $('pwf-new').value, pw2 = $('pwf-new2').value;
      const pd = pw.replace(/[^0-9]/g, '');
      if (!cur) { msg('지금 비밀번호를 넣어 주세요.'); return; }
      if (pw.length < 6) { msg('새 비밀번호는 6자 이상이에요.'); return; }
      if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) { msg('영문과 숫자를 섞어서 만들어 주세요.'); return; }
      if (/^01[0-9]{8,9}$/.test(pd) && pd.length >= pw.length - 1) { msg('휴대폰 번호는 비밀번호로 쓸 수 없어요.'); return; }
      if (pw === cur) { msg('지금 비밀번호와 다르게 만들어 주세요.'); return; }
      if (pw !== pw2) { msg('새 비밀번호 확인이 달라요.'); return; }
      const b = $('pwf-go'); b.disabled = true; b.textContent = '바꾸는 중...'; msg('');
      try {
        await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, cur));
        // 지금 비밀번호가 휴대폰 번호가 아니면 이미 바꾼 계정 → 표시만 하고 닫음
        if (!initLike(cur)) {
          await mark(user.uid, col);
          msg('이미 바꾼 비밀번호예요. 그대로 쓰시면 돼요.', true);
          setTimeout(() => { box.remove(); resolve(true); }, 1000);
          return;
        }
        if (await clashes(user.email, pw)) { msg(isParent ? '학생이 쓰는 비밀번호와 같아요. 다른 비밀번호로 해 주세요.' : '학부모님이 쓰는 비밀번호와 같아요. 다른 비밀번호로 해 주세요.'); b.disabled = false; b.textContent = '비밀번호 바꾸기'; return; }
        await updatePassword(user, pw);
        await mark(user.uid, col);
        msg('비밀번호를 바꿨어요. 다음부터 새 비밀번호로 로그인해 주세요.', true);
        setTimeout(() => { box.remove(); resolve(true); }, 1200);
      } catch (e) {
        b.disabled = false; b.textContent = '비밀번호 바꾸기';
        msg(e.code === 'auth/wrong-password' || e.code === 'auth/invalid-credential' ? '지금 비밀번호가 맞지 않아요.'
          : e.code === 'auth/too-many-requests' ? '시도가 너무 많아요. 잠시 후 다시 해 주세요.'
          : e.code === 'auth/weak-password' ? '비밀번호가 너무 쉬워요.'
          : '바꾸지 못했어요. (' + (e.code || e.message) + ')');
      }
    };
  });
}

// login.html 용: 로그인 직후 부름 → 바꿀 필요 없거나 바꾸면 true, 로그아웃하면 false
window.swcPwForce = async function (user, knownPw) {
  const n = await needs(user).catch(() => null);
  if (!n) return true;
  // 방금 넣은 비밀번호가 휴대폰 번호가 아니면 이미 바꾼 것 → 표시만 하고 통과
  if (knownPw && !initLike(knownPw)) { await mark(user.uid, n.col); return true; }
  return showForm(user, n.col, knownPw || '');
};

// 다른 화면: 이미 로그인된 상태(앱 자동 로그인 등)면 바로 확인
if (!window.SWC_PW_FORCE_MANUAL) {
  (async () => {
    const app = await waitApp();
    let started = false;
    onAuthStateChanged(getAuth(app), async (user) => {
      if (!user || started) return;
      started = true;
      const n = await needs(user).catch(() => null);
      if (n) await showForm(user, n.col, '');
    });
  })();
}
