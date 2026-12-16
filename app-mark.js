/* ═══════════════════════════════════════════════════════════
   정식 앱 사용 기록 (선생님 · 관리부 · 조교 페이지) — 2026.12.05
   - 정식 앱(앱스토어·플레이스토어) 안에서만 동작. 인터넷 창·홈 화면 바로가기에서는 아무 일도 안 함
   - 페이지를 열면 appStatus/{uid} 에 「정식 앱 설치 · 휴대폰 · 알림 허용 여부 · 최근 접속」 기록
     → 관리자 페이지 「앱 설치 현황」 · 원장 페이지에서 확인
   - 알림을 아직 한 번도 묻지 않았으면 처음 한 번 「알림 허용」을 물어봄
   - (2026.12.05) 알림을 허용했으면 이 휴대폰의 알림 주소를 staffTokens/{uid} 에 저장
       → 서버 함수(staffNotify.js)가 학부모 댓글 · 결석 사유서 알림을 보냄
   - (2026.12.05) 알림을 안 켰으면 켤 때까지 안내창으로 화면을 막음 (push-nudge.js)
   - 사용: <script src="native-app.js"></script>
           <script type="module" src="app-mark.js?role=teacher"></script>  (role: admin · teacher · ta)
   ═══════════════════════════════════════════════════════════ */
import { getApps } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, doc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const role = new URL(import.meta.url).searchParams.get('role') || '';
const UA = navigator.userAgent || '';
const IS_NATIVE = /SongmathApp/.test(UA) || !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function start() {
  // 페이지가 파이어베이스를 준비할 때까지 기다림 (최대 15초)
  let app = null;
  for (let i = 0; i < 150 && !(app = getApps()[0]); i++) await sleep(100);
  if (!app) return;
  const auth = getAuth(app), db = getFirestore(app, (() => { try { return localStorage.getItem('fmDemo') === '1' ? 'demo' : '(default)'; } catch (e) { return '(default)'; } })());
  let done = '';
  onAuthStateChanged(auth, async (user) => {
    if (!user || done === user.uid) return;
    done = user.uid;
    for (let i = 0; i < 30 && !window.SWCNative; i++) await sleep(100);
    const N = window.SWCNative;
    let perm = 'unsupported';
    if (N && N.is) {
      try {
        perm = await N.permission();
        if (perm === 'prompt') {
          let asked = false;
          try { asked = !!localStorage.getItem('swcPushAsked_' + user.uid); } catch (e) {}
          if (!asked) {
            try { localStorage.setItem('swcPushAsked_' + user.uid, '1'); } catch (e) {}
            try { await N.token(true); } catch (e) {}
            perm = await N.permission();
          }
        }
      } catch (e) {}
    }
    const nat = (N && N.platform && N.platform !== 'web') ? N.platform : (/iPhone|iPad|iPod/.test(UA) ? 'ios' : 'android');
    // 현재 알림 상태를 기록 (앱 설치 현황 · 알림 주소)
    const save = async () => {
      const data = { role, installed: true, native: nat, platform: nat === 'ios' ? '아이폰' : '안드로이드', lastSeen: serverTimestamp() };
      if (perm === 'granted') data.pushOn = true;
      else if (perm === 'denied') data.pushOn = false;
      try { await setDoc(doc(db, 'appStatus', user.uid), data, { merge: true }); } catch (e) { console.warn('[앱 기록]', e.message); }
      // 알림 주소 저장 (허용 안 했으면 빈 값 → 서버가 보내지 않음). 확인 실패(unsupported)면 그대로 둠
      if (perm !== 'granted' && perm !== 'denied') return;
      let token = '';
      if (perm === 'granted' && N && N.token) { try { token = (await N.token(false)) || ''; } catch (e) {} }
      try {
        await setDoc(doc(db, 'staffTokens', user.uid), { fcmToken: token, role, platform: data.platform, updatedAt: serverTimestamp() }, { merge: true });
      } catch (e) { console.warn('[알림 주소]', e.message); }
    };
    await save();
    // (2026.12.05) 선생님 · 관리부 · 조교는 알림을 켜야 앱을 쓸 수 있음 — 안 켰으면 안내창이 닫히지 않음 (push-nudge.js)
    //   알림 기능 확인 자체가 안 되는 경우(unsupported)는 막지 않음
    if (perm !== 'prompt' && perm !== 'denied') return;
    if (!window.SWCPushNudge) {
      await new Promise((res) => { const sc = document.createElement('script'); sc.src = '/push-nudge.js?v=1796700000'; sc.onload = res; sc.onerror = res; document.head.appendChild(sc); });
    }
    if (!window.SWCPushNudge) return;
    const recheck = async () => { const before = perm; try { perm = await N.permission(); } catch (e) {} if (perm !== before) await save(); };
    window.SWCPushNudge.open({
      key: 'staff_' + user.uid, force: true,
      what: '학부모 댓글 · 결석 사유서 등 학원 알림을 놓치지 않도록 알림을 켜 주세요.',
      state: () => (perm === 'granted' || perm === 'unsupported' ? 'on' : perm === 'denied' ? 'denied' : 'off'),
      enable: async () => { try { await N.token(true); } catch (e) {} await recheck(); },
      refresh: recheck,
    });
  });
}

if (IS_NATIVE && role) start();
