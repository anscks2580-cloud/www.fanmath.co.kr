/* ═══════════════════════════════════════════════════════════
   앱 개인정보 수집 · 이용 동의 (2026.12.25) — consent.js
   · 넣은 곳: app.html(학생) · parent.html(학부모) · sheet.html · report.html(알림을 눌러 바로 열리는 화면)
   · 학생: 모든 학년이 본인 앱에서 동의. 초등 ~ 중2는 만 14세 미만일 수 있어 쉬운 문구로 보여 주고, 학부모 동의도 꼭 따로 있어야 함
   · 선생님 · 조교 · 관리부 · 원장: 휴대폰 학원 앱 안에서만 물음 (teacher.html · ta.html · admin.html — 컴퓨터 화면은 묻지 않음)
   · 학부모: 형제 · 자매를 한 번에 보여 주고, 아이마다 기록을 따로 남김
   · (2026.12.25 원장 결정) 동의해야 앱을 쓸 수 있음. 「동의하지 않습니다」를 누르면 앱 화면을 막고, 다시 동의하면 바로 열림
   · 기록: privacyConsents (누를 때마다 새 기록이 쌓이고 고칠 수 없음 — 가장 마지막 기록이 현재 상태)
   · 다시 보기 · 바꾸기: window.swcConsentOpen()
   · 문구를 바꾸면 VER 를 새 날짜로 바꾸고 새 문구를 TEXTS 에 추가 (예전 문구는 지우지 말 것 — 무엇에 동의했는지의 근거)
       → 모두에게 다시 한 번 물음. rules/firestore.rules 의 privacyConsents 버전도 함께
   ═══════════════════════════════════════════════════════════ */
import { getApps } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, doc, getDoc, getDocs, collection, query, where, writeBatch, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-functions.js";

const VER = '2026-12-25c';   // 퇴원 · 퇴직 뒤 보관 기간을 1년 → 5년으로 바꿔 다시 받음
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
  '2026-12-25b': {
    student: [
      ['이용 목적', '수업 · 숙제 · 출결 관리, 성적과 학습 기록 안내, 앱 알림'],
      ['수집 항목', '이름, 학교, 학년, 휴대폰 번호, 로그인 계정, 출결, 숙제와 시험 점수, 강의 시청 기록, 앱 이용 정보'],
      ['보유 기간', '재원 기간과 퇴원 후 1년 (법에서 따로 정한 기록은 그 기간)'],
      ['동의하지 않을 권리', '동의하지 않을 수 있어요. 동의하지 않으면 학원 앱은 이용할 수 없고, 수업은 그대로 들을 수 있어요. 수업에 꼭 필요한 정보는 수강 계약에 따라 계속 처리해요.'],
    ],
    parent: [
      ['이용 목적', '자녀의 수업 · 숙제 · 출결 관리, 성적과 학습 기록 안내, 상담, 앱 알림과 카카오톡 · 문자 안내, 교습비 청구와 결제'],
      ['수집 항목', '자녀: 이름, 학교, 학년, 휴대폰 번호, 로그인 계정, 출결, 숙제와 시험 점수, 강의 시청 기록, 앱 이용 정보 / 학부모: 휴대폰 번호, 로그인 계정, 상담 내용, 결제 내역, 앱 이용 정보'],
      ['보유 기간', '재원 기간과 퇴원 후 1년 (법에서 따로 정한 기록은 그 기간)'],
      ['동의하지 않을 권리', '동의하지 않을 수 있어요. 동의하지 않으면 학원 앱은 이용할 수 없고, 수업은 그대로 들을 수 있어요. 수업에 꼭 필요한 정보는 수강 계약에 따라 계속 처리해요.'],
    ],
    // 초등 ~ 중2 — 본인도 누르고, 학부모 앱에서도 따로 받음 (만 14세 미만은 보호자 동의가 있어야 하므로)
    junior: [
      ['왜 필요한가요', '수업, 숙제, 출결을 챙기고 성적과 공부 기록을 알려 주려고 써요.'],
      ['어떤 정보인가요', '이름, 학교, 학년, 휴대폰 번호, 로그인 계정, 출결, 숙제와 시험 점수, 강의 본 기록, 앱을 쓴 기록'],
      ['보유 기간', '학원에 다니는 동안과 그만둔 뒤 1년 (법에서 따로 정한 기록은 그 기간)'],
      ['동의하지 않을 권리', '동의하지 않을 수 있어요. 동의하지 않으면 학원 앱은 쓸 수 없고, 수업은 그대로 들을 수 있어요. 잘 모르겠으면 부모님과 함께 읽어 보세요. 부모님 동의도 따로 받아요.'],
    ],
    staff: [
      ['이용 목적', '수업 · 업무 배정과 기록, 업무 연락과 앱 알림, 계정과 접근 권한 관리, 조교 근무 · 급여 정산'],
      ['수집 항목', '이름, 소속 관, 담당 과목, 로그인 계정, 수업 · 숙제 · 보고서 · 업무일지 등 업무 기록, 메신저 내용, 앱 이용 정보, (조교) 근무 시간과 급여 정산 내역'],
      ['보유 기간', '재직 기간과 퇴직 후 1년 (근로 · 급여처럼 법에서 따로 정한 기록은 그 기간)'],
      ['동의하지 않을 권리', '동의하지 않을 수 있어요. 동의하지 않으면 학원 앱은 이용할 수 없어요. 근무에 꼭 필요한 정보는 계약에 따라 계속 처리해요.'],
    ],
  },
  '2026-12-25c': {
    student: [
      ['이용 목적', '수업 · 숙제 · 출결 관리, 성적과 학습 기록 안내, 앱 알림'],
      ['수집 항목', '이름, 학교, 학년, 휴대폰 번호, 로그인 계정, 출결, 숙제와 시험 점수, 강의 시청 기록, 앱 이용 정보'],
      ['보유 기간', '재원 기간과 퇴원 후 5년 (법에서 따로 정한 기록은 그 기간)'],
      ['동의하지 않을 권리', '동의하지 않을 수 있어요. 동의하지 않으면 학원 앱은 이용할 수 없고, 수업은 그대로 들을 수 있어요. 수업에 꼭 필요한 정보는 수강 계약에 따라 계속 처리해요.'],
    ],
    parent: [
      ['이용 목적', '자녀의 수업 · 숙제 · 출결 관리, 성적과 학습 기록 안내, 상담, 앱 알림과 카카오톡 · 문자 안내, 교습비 청구와 결제'],
      ['수집 항목', '자녀: 이름, 학교, 학년, 휴대폰 번호, 로그인 계정, 출결, 숙제와 시험 점수, 강의 시청 기록, 앱 이용 정보 / 학부모: 휴대폰 번호, 로그인 계정, 상담 내용, 결제 내역, 앱 이용 정보'],
      ['보유 기간', '재원 기간과 퇴원 후 5년 (법에서 따로 정한 기록은 그 기간)'],
      ['동의하지 않을 권리', '동의하지 않을 수 있어요. 동의하지 않으면 학원 앱은 이용할 수 없고, 수업은 그대로 들을 수 있어요. 수업에 꼭 필요한 정보는 수강 계약에 따라 계속 처리해요.'],
    ],
    // 초등 ~ 중2 — 본인도 누르고, 학부모 앱에서도 따로 받음 (만 14세 미만은 보호자 동의가 있어야 하므로)
    junior: [
      ['왜 필요한가요', '수업, 숙제, 출결을 챙기고 성적과 공부 기록을 알려 주려고 써요.'],
      ['어떤 정보인가요', '이름, 학교, 학년, 휴대폰 번호, 로그인 계정, 출결, 숙제와 시험 점수, 강의 본 기록, 앱을 쓴 기록'],
      ['보유 기간', '학원에 다니는 동안과 그만둔 뒤 5년 (법에서 따로 정한 기록은 그 기간)'],
      ['동의하지 않을 권리', '동의하지 않을 수 있어요. 동의하지 않으면 학원 앱은 쓸 수 없고, 수업은 그대로 들을 수 있어요. 잘 모르겠으면 부모님과 함께 읽어 보세요. 부모님 동의도 따로 받아요.'],
    ],
    staff: [
      ['이용 목적', '수업 · 업무 배정과 기록, 업무 연락과 앱 알림, 계정과 접근 권한 관리, 조교 근무 · 급여 정산'],
      ['수집 항목', '이름, 소속 관, 담당 과목, 로그인 계정, 수업 · 숙제 · 보고서 · 업무일지 등 업무 기록, 메신저 내용, 앱 이용 정보, (조교) 근무 시간과 급여 정산 내역'],
      ['보유 기간', '재직 기간과 퇴직 후 5년 (근로 · 급여처럼 법에서 따로 정한 기록은 그 기간)'],
      ['동의하지 않을 권리', '동의하지 않을 수 있어요. 동의하지 않으면 학원 앱은 이용할 수 없어요. 근무에 꼭 필요한 정보는 계약에 따라 계속 처리해요.'],
    ],
  },
};
const ADULT = ['중3', '고1', '고2', '고3', 'N수'];   // 이 밖의 학년은 쉬운 문구(junior)
const IS_NATIVE = /SongmathApp/.test(navigator.userAgent || '') || !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const demo = () => { try { return localStorage.getItem('fmDemo') === '1'; } catch (e) { return false; } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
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
    if (s.exists()) {
      if (s.data().status === '퇴원') return null;
      role = 'student'; kids = [{ id: user.uid, ...s.data() }];
    } else {
      if (!IS_NATIVE) return null;   // 직원은 휴대폰 앱에서만
      const t = await getDoc(doc(db, 'teachers', user.uid)), a = t.exists() ? null : await getDoc(doc(db, 'admins', user.uid));
      if (!t.exists() && !a.exists()) return null;
      const x = (t.exists() ? t : a).data();
      role = !t.exists() ? 'office' : x.role === 'ta' ? 'ta' : 'teacher';
      kids = [{ id: user.uid, name: x.name || '', branch: x.branch || '', grade: '' }];
    }
  }
  if (!kids.length) return null;
  const last = {}; let prev = false;
  (await getDocs(query(collection(db, 'privacyConsents'), where('byUid', '==', user.uid)))).forEach((d) => {
    const x = d.data(); if (x.version !== VER) { if (x.agreed) prev = true; return; }
    if (!last[x.studentId] || ms(x.at) > ms(last[x.studentId].at)) last[x.studentId] = x;
  });
  const text = role === 'parent' ? 'parent' : role !== 'student' ? 'staff' : ADULT.includes(kids[0].grade) ? 'student' : 'junior';
  return { user, app, db, role, text, kids, last, prev };
}

const CSS = `
#swc-cs{position:fixed;inset:0;z-index:2147482000;background:rgba(30,20,60,.6);display:flex;align-items:center;justify-content:center;padding:16px;font-family:inherit;}
#swc-cs.off{background:#F5F2FC;}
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

function css() { if (!document.getElementById('swc-cs-css')) { const s = document.createElement('style'); s.id = 'swc-cs-css'; s.textContent = CSS; document.head.appendChild(s); } }
function show(kids, manual) {
  if (document.getElementById('swc-cs')) return;
  css();
  const par = ST.role === 'parent', el = document.createElement('div'); el.id = 'swc-cs';
  const state = (k) => { const x = ST.last[k.id]; if (!x) return '아직 답하지 않음'; const d = new Date(ms(x.at) + 9 * 3600e3); return `${x.agreed ? '동의함' : '동의하지 않음'} (${d.getUTCFullYear()}.${d.getUTCMonth() + 1}.${d.getUTCDate()})`; };
  el.innerHTML = `<div class="bx" role="dialog" aria-modal="true" aria-labelledby="swc-cs-t"><div class="sc">
    <h3 id="swc-cs-t">개인정보 수집 · 이용 동의</h3>
    <p>${manual ? '지금 상태를 확인하고 바꿀 수 있어요.' : ST.prev ? `<b>${ST.text === 'staff' ? '퇴직' : '퇴원'} 뒤 보관 기간이 1년에서 5년으로 바뀌어</b> 다시 여쭤봐요. 읽어 보시고 골라 주세요.` : '학원 앱을 쓰려면 동의가 필요해요. 읽어 보시고 골라 주세요.'}</p>
    <div class="kd">${kids.map((k) => `<div><b>${esc(k.name)}</b> ${esc([k.branch, k.grade].filter(Boolean).join(' · '))}${manual ? ` — ${state(k)}` : ''}</div>`).join('')}${par ? `<div style="font-size:12.5px;color:#6B6580;margin-top:4px;">학부모님 본인과 자녀의 정보에 대한 동의예요. 만 14세 미만 자녀는 보호자로서 동의하시게 돼요.</div>` : ''}</div>
    <dl>${TEXTS[VER][ST.text].map(([a, b]) => `<dt>${esc(a)}</dt><dd${a === '보유 기간' ? ' class="k"' : ''}>${esc(b)}</dd>`).join('')}</dl>
    <p style="margin-top:12px;"><a href="privacy.html" target="_blank" rel="noopener">개인정보처리방침 전체 보기</a></p>
  </div><div class="ft"><div class="msg" role="alert"></div>
    <button type="button" class="yes">동의합니다</button><button type="button" class="no">동의하지 않습니다</button>${manual ? '<button type="button" class="later">닫기</button>' : ''}
  </div></div>`;
  document.body.appendChild(el);
  const q = (s) => el.querySelector(s);
  if (manual) q('.later').onclick = () => el.remove();
  const save = async (agreed) => {
    el.querySelectorAll('button').forEach((b) => { b.disabled = true; }); q('.msg').textContent = '';
    try {
      const b = writeBatch(ST.db);
      kids.forEach((k) => b.set(doc(collection(ST.db, 'privacyConsents')), {
        studentId: k.id, studentName: k.name || '', branch: k.branch || '', grade: k.grade || '',
        byUid: ST.user.uid, byRole: ST.role, version: VER, agreed, at: serverTimestamp() }));
      await b.commit();
      kids.forEach((k) => { ST.last[k.id] = { agreed, at: { toMillis: () => Date.now() } }; });
      el.remove(); if (!agreed) block();
    } catch (e) {
      console.error('[동의]', e); el.querySelectorAll('button').forEach((b) => { b.disabled = false; });
      q('.msg').textContent = '저장하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.';
      // 저장 오류로 앱에 못 들어가는 일이 없게 — 이번만 넘어가고 다음에 열 때 다시 물음
      if (!q('.later')) { const s = document.createElement('button'); s.type = 'button'; s.className = 'later'; s.textContent = '이번만 넘어가기'; s.onclick = () => el.remove(); q('.ft').appendChild(s); }
    }
  };
  q('.yes').onclick = () => save(true); q('.no').onclick = () => { if (confirm('동의하지 않으면 학원 앱을 쓸 수 없어요. 동의하지 않을까요?')) save(false); };
}

// 동의하지 않은 경우 — 앱 화면을 막음 (다시 동의 · 로그아웃 · 계정 삭제 요청만 가능)
function block() {
  if (document.getElementById('swc-cs')) return; css();
  const el = document.createElement('div'); el.id = 'swc-cs'; el.className = 'off';
  const br = [...new Set(ST.kids.map((k) => (String(k.branch || '').includes('산본') ? '산본관' : '평촌관')))];
  const TEL = { 평촌관: '031-386-8899', 산본관: '031-346-8899' }, del = window.pAskDelete || window.askDelete;
  el.innerHTML = `<div class="bx" role="dialog" aria-modal="true" aria-labelledby="swc-cs-t"><div class="sc">
    <h3 id="swc-cs-t">학원 앱을 이용할 수 없어요</h3>
    <p>개인정보 수집 · 이용에 동의하지 않아 앱 이용이 멈춰 있어요. ${ST.text === 'staff' ? '궁금한 점은 원장님께 문의해 주세요.' : '수업은 그대로 들을 수 있어요.'}</p>
    ${ST.text === 'staff' ? '' : `<div class="kd">${br.map((b) => `<div>${b} <a href="tel:${TEL[b]}">${TEL[b]}</a></div>`).join('')}</div>`}
  </div><div class="ft"><button type="button" class="yes">동의서 다시 보기</button><button type="button" class="no">로그아웃</button>${del ? '<button type="button" class="later">계정 삭제 요청</button>' : ''}</div></div>`;
  document.body.appendChild(el);
  el.querySelector('.yes').onclick = () => { el.remove(); show(ST.kids, false); };
  el.querySelector('.no').onclick = async () => { try { await signOut(getAuth(ST.app)); } catch (e) {} location.replace('login.html'); };
  if (del) el.querySelector('.later').onclick = () => del();
}

// 내 정보 화면에서 다시 보기 · 바꾸기
window.swcConsentOpen = () => {
  if (ST) show(ST.kids, true);
  else alert('아직 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.');
};

(async () => {
  if (demo() || window.top !== window) return;   // 시연 화면 · 다른 화면 안에 끼워 넣은 보고서는 제외
  let app = null; for (let i = 0; i < 100 && !(app = getApps().find((a) => a.name === '[DEFAULT]')); i++) await wait(100);
  if (!app) return;
  let started = false;
  onAuthStateChanged(getAuth(app), async (user) => {
    if (!user || user.isAnonymous || started) return; started = true;
    try {
      ST = await load(user, app); if (!ST) return;
      if (ST.text === 'staff') {   // 직원 화면: 로그아웃 옆에 다시 보기 · 바꾸기 단추
        const o = document.querySelector('[onclick="logoutTeacher()"],[onclick="doLogout()"]');
        if (o) { const b = o.cloneNode(false); b.removeAttribute('id'); b.setAttribute('onclick', 'swcConsentOpen()'); b.textContent = '개인정보 동의'; o.before(b); }
      }
      const need = ST.kids.filter((k) => !ST.last[k.id]), refused = ST.kids.some((k) => ST.last[k.id] && !ST.last[k.id].agreed);
      if (!need.length && !refused) return;
      await wait(300);
      while (document.getElementById('swc-pwf')) await wait(700);   // 첫 로그인 비밀번호 바꾸기가 먼저
      if (refused) block(); else show(need, false);
    } catch (e) { console.warn('[동의]', e.message); }   // 불러오지 못하면 묻지 않고 다음에 다시
  });
})();
