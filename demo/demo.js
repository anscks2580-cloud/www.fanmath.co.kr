/* 학원 관리 시스템 시연 — 화면·가이드 */
(function(){
const { ACADEMY, TEACHERS, CLASSES, STUDENTS, BOOKS, ASSIST, COURSES, EVENTS, FEATURED, GRADES, TODAY, DOW, DAYN, weekStart, pad2 } = DD;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]));
const view = $('#view');
const DEMO_ID = 'test', DEMO_PW = 'a123456789';
const K = FEATURED.kid, SIB = FEATURED.sib, FC = FEATURED.cls, FT = FEATURED.teacher;
const cls = id => CLASSES.find(c => c.id === id);
const tch = id => TEACHERS.find(t => t.id === id);
const stu = id => STUDENTS.find(s => s.id === id);
const bname = b => b === 0 ? '공통' : ACADEMY.branches[b];
const todayStr = `${TODAY.getMonth() + 1}월 ${TODAY.getDate()}일 (${DAYN[DOW]})`;
const num = n => n.toLocaleString('ko-KR');
(DS.added || []).forEach(s => { if (!stu(s.id)) STUDENTS.push(s); });
const active = () => STUDENTS.filter(s => s.status === '재원');
const save = () => saveDS();
function log(who, text){ DS.log.unshift({ at: DD.nowHM(0), who, text }); DS.log = DS.log.slice(0, 40); save(); }
function pushParent(title, body){ DS.pushP.unshift({ at:'방금', title, body, seen:false }); save(); }
function pushStudent(title, body){ DS.pushS.unshift({ at:'방금', title, body, seen:false }); save(); }

/* ───── 아이콘 ───── */
const I = {
  home:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  play:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9l5 3-5 3z" fill="currentColor"/></svg>',
  book:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/></svg>',
  user:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>',
  bell:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>',
  doc:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg>',
  cal:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  web:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  crown:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/></svg>',
  desk:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
  chalk:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="12" rx="1"/><path d="M7 20l3-4M17 20l-3-4M7 9h6M7 12h4"/></svg>',
  phone:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/></svg>',
  pad:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h2M14 8h2M8 12h2M14 12h2M8 16h8"/></svg>'
};

/* ───── 공통 UI ───── */
function toast(msg, ok){ const t = document.createElement('div'); t.className = 'toast' + (ok ? ' ok' : ''); t.textContent = msg; $('#toasts').appendChild(t); setTimeout(() => t.remove(), 2600); }
function modal(title, body, foot, wide){
  $('#modal-root').innerHTML = `<div class="modal-bg"><div class="modal ${wide ? 'wide' : ''}"><div class="mh"><b>${title}</b><button data-x>&times;</button></div><div class="mb">${body}</div>${foot ? `<div class="mf">${foot}</div>` : ''}</div></div>`;
  const bg = $('.modal-bg'); bg.addEventListener('click', e => { if (e.target === bg || e.target.hasAttribute('data-x')) closeModal(); });
  return $('.modal');
}
function closeModal(){ $('#modal-root').innerHTML = ''; }
const authed = () => sessionStorage.getItem('demoAuth') === '1';

/* ───── 시연 상단 바 ───── */
const ROLES = [
  ['hub','시연 홈'],['site','학원 홈페이지'],['director','원장'],['admin','관리자(관리부)'],['teacher','선생님'],['student','학생 앱'],['parent','학부모 앱'],['pad','출결 패드']
];
function bar(role){
  const b = $('#demobar'); b.classList.remove('hide');
  b.innerHTML = `<div class="logo"><i>${ACADEMY.short}</i><span>학원 관리 시스템 시연</span></div>
  <div class="tabs">${ROLES.map(([k, n]) => `<button data-go="#/${k === 'hub' ? 'hub' : k}" class="${role === k ? 'on' : ''}">${n}</button>`).join('')}</div>
  <div class="act"><button class="guide" data-tour>시연 가이드</button><button class="gh" data-reset>시연 초기화</button><button class="gh" data-logout>로그아웃</button></div>`;
}
document.addEventListener('click', e => {
  const go = e.target.closest('[data-go]'); if (go) { location.hash = go.dataset.go; return; }
  if (e.target.closest('[data-tour]')) { Tour.start(0); return; }
  if (e.target.closest('[data-reset]')) { if (confirm('시연 중 입력한 내용을 모두 처음 상태로 되돌릴까요?')) { resetDS(); STUDENTS.splice(1052); toast('시연 데이터를 처음 상태로 되돌렸습니다'); route(); } return; }
  if (e.target.closest('[data-logout]')) { sessionStorage.removeItem('demoAuth'); Tour.stop(); location.hash = '#/login'; return; }
});

/* ───── 로그인 ───── */
function pLogin(){
  $('#demobar').classList.add('hide');
  view.style.paddingTop = '0';
  view.innerHTML = `<div class="login-wrap"><form class="login-box" id="lf">
    <div class="mk">${ACADEMY.short}</div>
    <h1>학원 관리 시스템 시연</h1>
    <p>홈페이지부터 원장·관리자·선생님·학생·학부모 화면까지<br>실제 운영 기능을 직접 눌러 보며 확인하세요.</p>
    <input class="inp" id="lid" placeholder="아이디" autocomplete="username">
    <input class="inp" id="lpw" type="password" placeholder="비밀번호" autocomplete="current-password">
    <button class="btn">시연 시작</button>
    <div class="err" id="lerr"></div>
    <div class="hint">시연 화면의 학원·학생·선생님 정보는 모두 가상의 예시입니다. 입력한 내용은 이 기기에만 저장되며 언제든 초기화할 수 있습니다.</div>
  </form></div>`;
  $('#lf').addEventListener('submit', e => {
    e.preventDefault();
    if ($('#lid').value.trim() === DEMO_ID && $('#lpw').value === DEMO_PW) { sessionStorage.setItem('demoAuth', '1'); location.hash = '#/hub'; }
    else $('#lerr').textContent = '아이디 또는 비밀번호가 올바르지 않습니다.';
  });
  setTimeout(() => { const i = $('#lid'); if (i && !matchMedia('(pointer:coarse)').matches) i.focus(); }, 50);
}

/* ───── 시연 홈 ───── */
const TIERS = [
  ['베이직','홈페이지 + 상담 접수','학원 홈페이지, 상담·특강 신청 접수와 관리부 알림까지.'],
  ['스탠다드','영상강의 + 학생관리 + 앱','학생 명단·가입 승인, 영상강의 배정·시청률, 학생 앱.'],
  ['프로','출결·숙제·학부모 소통','출결 패드, 숙제·진도, 주간성취도·월말보고서, 학부모 앱·카톡 발송.'],
  ['하이퍼','원장 운영 자동화','원장 보고 화면, 여러 관 통합, 문제은행 출제, 조교 정산·수납.']
];
function pHub(){
  bar('hub');
  const theme = document.body.dataset.theme || '';
  view.innerHTML = `<div class="hub">
    <div class="hub-head"><h1>${ACADEMY.name} 시연 센터</h1><p>재원생 ${num(active().length)}명 · 선생님 ${TEACHERS.length}명 · 2개 관 · 반 ${CLASSES.length}개 규모의 가상 학원으로 실제 운영 흐름을 그대로 보여 드립니다.</p></div>
    <div class="hub-start"><div><b>처음부터 순서대로 시연하기</b><p>홈페이지 상담 신청부터 원장 보고까지, 화면을 옮겨 가며 기능을 하나씩 안내합니다.</p></div><button class="btn lg" data-tour>시연 가이드 시작</button></div>
    <div class="sec-title">단계별 시연</div>
    <div class="tiers">${TIERS.map((t, i) => `<div class="tier" data-tier="${t[0]}"><small>${i + 1}단계</small><b>${t[0]}</b><p>${t[2]}</p><div class="n">${t[0]} 기능 시연 &rarr;</div></div>`).join('')}</div>
    <div class="sec-title">화면별 바로가기</div>
    <div class="roles">
      ${roleCard('site', I.web, '학원 홈페이지', '학원 소개·커리큘럼·상담 신청·앱 설치 안내', '베이직')}
      ${roleCard('director', I.crown, '원장', '관리부·선생님 업무를 보고 형태로 한눈에', '하이퍼')}
      ${roleCard('admin', I.desk, '관리자(관리부)', '학생 명단·출결·시간표·발송·마감·수납', '프로')}
      ${roleCard('teacher', I.chalk, '선생님', '숙제·진도·주간성취도·월말보고서·문제은행', '프로')}
      ${roleCard('student', I.phone, '학생 앱', '숙제·내 강의실·강의 인덱스·알림', '스탠다드')}
      ${roleCard('parent', I.phone, '학부모 앱', '등하원·숙제·보고서·결석 사유서', '프로')}
      ${roleCard('pad', I.pad, '출결 패드', '번호 4자리로 등원·하원, 학부모 즉시 알림', '프로')}
      <div class="role" style="cursor:default"><div class="ic">${I.doc}</div><b>시연 계정</b><p>아이디 test<br>모든 화면을 한 계정으로 둘러볼 수 있습니다.</p></div>
    </div>
    <div class="theme-pick">학원 색상 미리보기
      ${[['', '#5B47C8'], ['blue', '#2563EB'], ['green', '#15803D'], ['navy', '#1E2A4A']].map(([k, c]) => `<button data-theme="${k}" style="background:${c}" class="${theme === k ? 'on' : ''}"></button>`).join('')}
      <span class="small">학원 로고·색상에 맞춰 전체 화면이 바뀝니다</span></div>
  </div>`;
  $$('.tier').forEach(t => t.onclick = () => Tour.startTier(t.dataset.tier));
  $$('[data-theme]', view).forEach(b => b.onclick = () => { document.body.dataset.theme = b.dataset.theme; localStorage.setItem('demoTheme', b.dataset.theme); pHub(); });
}
function roleCard(k, ic, t, d, tier){ return `<div class="role" data-go="#/${k}"><span class="tag ac tg">${tier}</span><div class="ic">${ic}</div><b>${t}</b><p>${d}</p></div>`; }

/* ───── 공개 홈페이지 ───── */
function pSite(){
  bar('site');
  view.innerHTML = `<div class="site">
  <div class="site-nav"><div class="in"><div class="brand"><i>${ACADEMY.short}</i>${ACADEMY.name}</div>
    <nav><a href="#about" data-sc>학원 소개</a><a href="#cur" data-sc>커리큘럼</a><a href="#tch" data-sc>강사진</a><a href="#consult" data-sc>상담 신청</a></nav>
    <button class="btn" data-go="#/login-role">로그인</button></div></div>
  <section class="hero"><div class="in">
    <small>2027학년도 겨울방학 신입생 모집</small>
    <h1>개념은 정확하게,<br>성적은 <em>끝까지</em> 책임집니다</h1>
    <p>초등부터 고3까지 학년별 전문 강사진, 매일 관리되는 숙제와 출결, 학부모님 휴대폰으로 바로 전달되는 학습 보고까지.</p>
    <div class="row"><a class="btn pt lg" href="#consult" data-sc>무료 상담 신청</a><a class="btn lg sub" href="#cur" data-sc>커리큘럼 보기</a></div>
  </div></section>
  <div class="sec" id="about"><div class="eyebrow">WHY US</div><h2>숫자로 증명하는 관리</h2>
    <div class="grid g3">
      ${[['01','매일 숙제·진도 기록','선생님이 입력한 숙제와 진도가 학생 앱과 학부모 앱에 자동으로 전달됩니다.'],['02','등원·하원 즉시 알림','학원 입구 출결 패드에 번호만 누르면 학부모님께 바로 알림이 갑니다.'],['03','주간·월간 학습 보고','주간성취도와 월말보고서로 아이의 변화를 꾸준히 확인하실 수 있습니다.']].map(f => `<div class="feat"><div class="ic">${f[0]}</div><b>${f[1]}</b><p>${f[2]}</p></div>`).join('')}
    </div></div>
  <div class="band"><div class="sec" id="cur"><div class="eyebrow">CURRICULUM</div><h2>학년별 커리큘럼</h2>
    <div class="grid g3">
      ${[['초등부','초5 ~ 초6','연산 정확도 훈련,사고력 서술형,예비중 선행 과정,주 2회 · 회당 2시간'],['중등부','중1 ~ 중3','개념 완성 + 유형 반복,학교별 내신 대비,주간 클리어 영상 복습,주 2~3회 · 클리닉 포함'],['고등부','고1 ~ 고3','공통수학 · 대수 · 미적분,학교별 기출 변형,수능 실전 모의,주 3회 · 토요 클리닉']].map(c => `<div class="cur"><div class="h"><b>${c[0]}</b><small>${c[1]}</small></div><ul>${c[2].split(',').map(x => `<li>${x}</li>`).join('')}</ul></div>`).join('')}
    </div></div></div>
  <div class="sec" id="tch"><div class="eyebrow">TEACHERS</div><h2>강사진</h2>
    <div class="grid g4">${TEACHERS.slice(0, 8).map(t => `<div class="tch"><div class="ph" style="color:${t.color}">${t.name[0]}</div><b>${t.name} 선생님</b><p>${bname(t.b)} · ${t.lv}부</p></div>`).join('')}</div></div>
  <div class="band"><div class="sec" id="consult"><div class="eyebrow">CONSULTING</div><h2 style="text-align:center">상담 신청</h2>
    <form class="form-card" id="consult-form">
      <div class="grid g2" style="gap:0 12px">
        <div><label class="lbl">학생 이름</label><input class="inp" name="name" required placeholder="홍길동"></div>
        <div><label class="lbl">학년</label><select class="inp" name="grade">${GRADES.map(g => `<option>${g}</option>`).join('')}</select></div>
        <div><label class="lbl">학교</label><input class="inp" name="school" placeholder="한빛중"></div>
        <div><label class="lbl">희망 관</label><select class="inp" name="b"><option value="1">1관</option><option value="2">2관</option></select></div>
        <div><label class="lbl">학부모 연락처</label><input class="inp" name="phone" required placeholder="010-0000-0000"></div>
        <div><label class="lbl">상담 희망 시간</label><input class="inp" name="memo" placeholder="평일 오후 4시 이후"></div>
      </div>
      <button class="btn lg" style="width:100%;margin-top:18px">상담 신청하기</button>
      <p class="small mut" style="margin-top:10px;text-align:center">신청 즉시 관리부 앱으로 알림이 가고, 학생 명단에 상담생으로 자동 등록됩니다.</p>
    </form>
    <div style="text-align:center;margin-top:40px"><b style="font-size:17px">${ACADEMY.name} 앱</b><p class="mut small" style="margin-top:4px">학생·학부모 앱으로 숙제와 출결을 바로 확인하세요</p>
      <div class="app-dl" style="justify-content:center"><span>앱스토어에서 받기</span><span>구글 플레이에서 받기</span></div></div>
  </div></div>
  <div class="foot"><div class="in"><b>${ACADEMY.name}</b> (시연용 가상 학원)<br>1관 · 가상시 가상구 예시로 100 &nbsp;|&nbsp; 2관 · 가상시 가상구 예시로 200<br>대표 전화 000-000-0000 &nbsp;|&nbsp; 개인정보처리방침</div></div>
  </div>`;
  $$('[data-sc]').forEach(a => a.onclick = e => { e.preventDefault(); document.querySelector(a.getAttribute('href')).scrollIntoView({ behavior:'smooth', block:'start' }); });
  $('#consult-form').addEventListener('submit', e => {
    e.preventDefault(); const f = new FormData(e.target);
    const q = { id:'q' + Date.now(), at:'방금', name:f.get('name'), grade:f.get('grade'), school:f.get('school'), phone:f.get('phone'), b:+f.get('b'), memo:f.get('memo'), status:'상담생' };
    DS.consults.unshift(q); log('홈페이지', `상담 신청 접수 (${q.name}, ${q.grade})`); save();
    e.target.reset(); toast('상담 신청이 접수되었습니다. 관리자 화면 학생 명단에서 확인해 보세요.', true);
  });
}

/* ───── 포털 틀 ───── */
function portal(role, who, menus, cur, body){
  return `<div class="portal"><aside class="side"><div class="who"><i>${who.mk}</i><div><b>${who.name}</b><small>${who.sub}</small></div></div>
  ${menus.map(g => `<h6>${g.g}</h6>${g.items.map(([k, n, cnt]) => `<button class="it ${k === cur ? 'on' : ''}" data-go="#/${role}/${k}">${n}${cnt ? `<span class="cnt">${cnt}</span>` : ''}</button>`).join('')}`).join('')}
  </aside><main class="main">${body}</main></div>`;
}
const ph = (t, p, r) => `<div class="ph"><div><h2>${t}</h2>${p ? `<p>${p}</p>` : ''}</div>${r ? `<div class="r">${r}</div>` : ''}</div>`;

/* ───── 출결 계산 ───── */
function todays(b){ return active().filter(s => DD.classToday(s.cid) && (!b || s.b === b)); }
function attStat(list){
  let i = 0, o = 0, a = 0, n = 0;
  list.forEach(s => { const r = DS.att[s.id]; if (!r) n++; else if (r.abs) a++; else if (r.out) o++; else i++; });
  return { in: i, out: o, abs: a, none: n, total: list.length };
}
function attTag(s){
  const r = DS.att[s.id];
  if (!r) return '<span class="tag">미등원</span>';
  if (r.abs) return `<span class="tag bad">결석 · ${esc(r.abs)}</span>`;
  if (r.out) return `<span class="tag blue">하원 ${r.out}</span>`;
  return `<span class="tag ok">등원 ${r.in}</span>`;
}

/* ═════════ 관리자(관리부) ═════════ */
function adminMenus(){
  const pend = DS.signups.length, forms = DS.absForms.filter(f => !f.ok).length;
  return [
    { g:'오늘', items:[['home','오늘 현황'],['att','학생 출결', forms],['close','관리부 마감']] },
    { g:'학생', items:[['roster','학생 명단'],['signup','가입 승인', pend],['videos','영상강의 관리']] },
    { g:'수업', items:[['tt','반별 시간표']] },
    { g:'학부모', items:[['send','학부모 발송']] },
    { g:'운영', items:[['ta','조교 관리'],['bill','수납 관리']] }
  ];
}
function pAdmin(sub){
  bar('admin');
  const fn = { home:aHome, att:aAtt, close:aClose, roster:aRoster, signup:aSignup, videos:aVideos, tt:aTT, send:aSend, ta:aTA, bill:aBill }[sub] || aHome;
  view.innerHTML = portal('admin', { mk:'관', name:'관리부', sub:'1관 · 2관 공통' }, adminMenus(), sub || 'home', '<div id="pg"></div>');
  fn($('#pg'));
}
let calB = 0;
function aHome(el){
  const st = attStat(todays());
  const evs = EVENTS.concat(DS.events);
  el.innerHTML = ph('오늘 현황', `${todayStr} · 재원생 ${num(active().length)}명`, `<div class="seg" id="calb">${[[0,'전체'],[1,'1관'],[2,'2관']].map(([v, n]) => `<button data-v="${v}" class="${calB === v ? 'on' : ''}">${n}</button>`).join('')}</div>`) +
  `<div class="card" data-t="week" style="margin-bottom:14px"><h3>이번 주 일정 <span class="small mut" style="font-weight:500">1관 보라 · 2관 노랑</span><button class="btn sm sub r" id="addev">일정 추가</button></h3>
    <div class="week">${[0,1,2,3,4,5,6].map(d => { const dt = new Date(weekStart); dt.setDate(dt.getDate() + d);
      return `<div class="d ${d === DOW ? 'today' : ''} ${d === 0 ? 'sun' : ''}"><div class="h"><span>${DAYN[d]}</span><span>${dt.getMonth() + 1}/${dt.getDate()}</span></div>
      ${evs.filter(e => e.d === d && (!calB || e.b === calB || e.b === 0)).map(e => `<div class="ev ${e.b === 2 ? 'b2' : ''}">${e.t} ${esc(e.title)}<small>${bname(e.b)}${e.sub ? ' · ' + esc(e.sub) : ''}</small></div>`).join('')}</div>`; }).join('')}</div></div>
  <div class="grid g4" style="margin-bottom:14px">
    <div class="card kpi"><small>오늘 수업 학생</small><b>${num(st.total)}</b><em>1관 ${todays(1).length} · 2관 ${todays(2).length}</em></div>
    <div class="card kpi"><small>등원 · 하원</small><b>${num(st.in + st.out)}</b><em>하원 ${st.out}명 포함</em></div>
    <div class="card kpi"><small>결석</small><b style="color:var(--bad)">${st.abs}</b><em>사유서 미확인 ${DS.absForms.filter(f => !f.ok).length}건</em></div>
    <div class="card kpi"><small>상담 신청 · 가입 대기</small><b>${DS.consults.length} · ${DS.signups.length}</b><em>홈페이지·앱 접수</em></div>
  </div>
  <div class="grid g2">
    <div class="card"><h3>새로 들어온 상담 신청<button class="btn sm sub r" data-go="#/admin/roster?st=상담생">명단에서 보기</button></h3>
      <table class="tbl"><tr><th>접수</th><th>이름</th><th>학년</th><th>관</th><th>메모</th></tr>
      ${DS.consults.slice(0, 5).map(q => `<tr><td class="mut">${q.at}</td><td><b>${esc(q.name)}</b></td><td>${q.grade}</td><td>${bname(q.b)}</td><td class="mut">${esc(q.memo || '')}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">새 상담 신청이 없습니다</td></tr>'}</table></div>
    <div class="card"><h3>관별 출결 진행</h3>
      ${[1,2].map(b => { const s = attStat(todays(b)); const p = s.total ? Math.round((s.in + s.out + s.abs) / s.total * 100) : 0;
        return `<div style="margin-bottom:14px"><div class="row" style="margin-bottom:6px"><b>${bname(b)}</b><span class="mut small">등원 ${s.in} · 하원 ${s.out} · 결석 ${s.abs} · 미등원 ${s.none}</span><b class="small" style="margin-left:auto">${p}%</b></div><div class="bar"><i style="width:${p}%"></i></div></div>`; }).join('')}
      <button class="btn sm" data-go="#/admin/att">출결 체크로 이동</button></div>
  </div>`;
  $$('#calb button').forEach(b => b.onclick = () => { calB = +b.dataset.v; aHome(el); });
  $('#addev').onclick = () => {
    const m = modal('일정 추가', `<label class="lbl">요일</label><select class="inp" id="ed">${[1,2,3,4,5,6].map(d => `<option value="${d}">${DAYN[d]}</option>`).join('')}</select>
      <label class="lbl">관</label><select class="inp" id="eb"><option value="1">1관</option><option value="2">2관</option><option value="0">공통</option></select>
      <label class="lbl">시간</label><input class="inp" id="et" value="15:00"><label class="lbl">내용</label><input class="inp" id="ett" value="신입생 상담"><label class="lbl">공개 범위</label><select class="inp"><option>선생님까지</option><option>관리자만</option><option>나만</option></select>`,
      `<button class="btn sub" data-x>취소</button><button class="btn" id="evok">등록</button>`);
    $('#evok', m).onclick = () => { DS.events.push({ d:+$('#ed').value, b:+$('#eb').value, t:$('#et').value, title:$('#ett').value, sub:'' }); save(); closeModal(); toast('일정을 등록했습니다', true); aHome(el); };
  };
}

let attB = 1, attF = 'all';
function aAtt(el){
  let list = todays(attB);
  const st = attStat(list);
  if (attF === 'none') list = list.filter(s => !DS.att[s.id]);
  list.sort((a, b) => (DS.att[a.id] ? 1 : 0) - (DS.att[b.id] ? 1 : 0) || cls(a.cid).name.localeCompare(cls(b.cid).name));
  const forms = DS.absForms;
  el.innerHTML = ph('학생 출결', `${todayStr} 수업 학생 · 출결 패드 기록이 실시간으로 반영됩니다`, `<div class="seg" id="attb">${[1,2].map(b => `<button data-v="${b}" class="${attB === b ? 'on' : ''}">${bname(b)}</button>`).join('')}</div>`) +
  `<div class="grid g2" style="grid-template-columns:1.6fr 1fr;align-items:start">
  <div class="card" data-t="att-list"><h3>출결 체크 <span class="mut small" style="font-weight:500">등원 ${st.in} · 하원 ${st.out} · 결석 ${st.abs} · 미등원 ${st.none}</span>
    <div class="seg r" id="attf"><button data-v="all" class="${attF === 'all' ? 'on' : ''}">전체</button><button data-v="none" class="${attF === 'none' ? 'on' : ''}">미등원만</button></div></h3>
    <div style="max-height:560px;overflow:auto"><table class="tbl"><tr><th>이름</th><th>반</th><th>담당</th><th>상태</th><th></th></tr>
    ${list.slice(0, 120).map(s => `<tr data-id="${s.id}"><td><b>${s.name}</b> <span class="mut small">${s.grade}</span></td><td>${cls(s.cid).name}</td><td class="mut">${tch(cls(s.cid).tid).name}</td><td>${attTag(s)}</td>
      <td style="text-align:right;white-space:nowrap">${!DS.att[s.id] ? `<button class="btn sm sub" data-a="in">수동 등원</button> <button class="btn sm sub" data-a="abs">결석</button>` : DS.att[s.id].abs ? `<button class="btn sm ghost" data-a="clr">취소</button>` : !DS.att[s.id].out ? `<button class="btn sm sub" data-a="out">하원</button>` : ''}</td></tr>`).join('')}</table>
    ${list.length > 120 ? `<div class="empty">외 ${list.length - 120}명 — 검색·반 선택으로 좁혀 볼 수 있습니다</div>` : ''}</div></div>
  <div class="card" data-t="absforms"><h3>결석 사유서 <span class="tag warn">학부모 제출</span></h3>
    <p class="small mut" style="margin-bottom:10px">학부모가 앱에서 제출하면 바로 이곳에 올라옵니다. 사실 확인 후 [확인]을 누르면 해당 날짜 출결에 결석으로 반영됩니다.</p>
    ${forms.map(f => { const s = stu(f.sid); return `<div style="padding:10px 0;border-top:1px solid var(--line)"><div class="row"><b>${s.name}</b><span class="mut small">${cls(s.cid).name}</span><span class="tag bad">${f.reason}</span><span class="small mut" style="margin-left:auto">${f.date}</span></div>
      <p class="small" style="margin:6px 0">${esc(f.text)}</p>${f.ok ? '<span class="tag ok">확인 완료 · 출결 반영</span>' : `<button class="btn sm" data-f="${f.id}">확인하고 출결 반영</button>`}</div>`; }).join('') || '<div class="empty">제출된 사유서가 없습니다</div>'}
  </div></div>`;
  $$('#attb button').forEach(b => b.onclick = () => { attB = +b.dataset.v; aAtt(el); });
  $$('#attf button').forEach(b => b.onclick = () => { attF = b.dataset.v; aAtt(el); });
  $$('[data-a]', el).forEach(b => b.onclick = () => {
    const id = b.closest('tr').dataset.id, s = stu(id), a = b.dataset.a;
    if (a === 'in') { const m = modal('수동 등원', `<p><b>${s.name}</b> 학생을 등원 처리합니다.</p><label class="row" style="margin-top:12px"><input type="checkbox" id="nopush"> 학부모 알림 없이 처리</label>`, `<button class="btn sub" data-x>취소</button><button class="btn" id="ok">등원 처리</button>`);
      $('#ok', m).onclick = () => { DS.att[id] = { in: DD.nowHM(0) }; if (!$('#nopush').checked && id === K.id) pushParent('등원 알림', `${s.name} 학생이 ${DD.nowHM(0)}에 등원했습니다.`); save(); closeModal(); toast(`${s.name} 등원 처리`, true); aAtt(el); }; }
    if (a === 'out') { DS.att[id].out = DD.nowHM(0); if (id === K.id) pushParent('하원 알림', `${s.name} 학생이 ${DD.nowHM(0)}에 하원했습니다.`); save(); toast(`${s.name} 하원 처리 · 학부모 알림 전송`, true); aAtt(el); }
    if (a === 'abs') { const m = modal('결석 처리', `<p><b>${s.name}</b> 학생 결석 사유</p><select class="inp" id="rs" style="margin-top:10px"><option>병결</option><option>타시험 대비</option><option>시험종료</option><option>개인사유</option></select>`, `<button class="btn sub" data-x>취소</button><button class="btn danger" id="ok">결석 처리</button>`);
      $('#ok', m).onclick = () => { DS.att[id] = { abs: $('#rs').value }; save(); closeModal(); aAtt(el); }; }
    if (a === 'clr') { delete DS.att[id]; save(); aAtt(el); }
  });
  $$('[data-f]', el).forEach(b => b.onclick = () => { const f = DS.absForms.find(x => x.id === b.dataset.f); f.ok = true; if (f.date === '오늘') DS.att[f.sid] = { abs: f.reason }; log('관리부', `결석 사유서 확인 (${stu(f.sid).name})`); save(); toast('사유서 확인 · 출결에 결석으로 반영했습니다', true); aAtt(el); });
}

function aClose(el){
  const key = TODAY.toDateString(); const done = DS.closed[key];
  const absBy = {};
  todays().forEach(s => { const r = DS.att[s.id]; if (r && r.abs) { const t = tch(cls(s.cid).tid).name + 'T'; (absBy[t] = absBy[t] || {}); (absBy[t][r.abs] = absBy[t][r.abs] || []).push(s.name); } });
  const absTxt = Object.entries(absBy).map(([t, o]) => `${t} / ` + Object.entries(o).map(([r, n]) => `${n.join(', ')} - ${r}`).join(' / ')).join('\n') || '결석자 없음';
  const consultTxt = DS.consults.slice(0, 4).map(q => `${q.name}(${q.grade}, ${bname(q.b)}) ${q.memo || ''}`).join('\n');
  el.innerHTML = ph('관리부 마감', `${todayStr} 일일 업무보고 · 자동으로 채워진 내용을 확인하고 마감합니다`, done ? '<span class="tag ok">마감 완료</span>' : '') +
  `<div class="grid g2" style="align-items:start"><div class="card" data-t="close-form">
    <h3>일일 업무보고 <span class="tag ac">자동 입력</span></h3>
    <label class="lbl">상담 및 테스트 (홈페이지·전화 상담 자동)</label><textarea class="inp" rows="4">${esc(consultTxt)}</textarea>
    <label class="lbl">출결 현황 (결석자 · 선생님별 사유 묶음)</label><textarea class="inp" rows="4">${esc(absTxt)}</textarea>
    <label class="lbl">비고 (신규 / 퇴원)</label><textarea class="inp" rows="2">신규 - ${DS.added.map(s => `${s.name}(${cls(s.cid)?.name || ''})`).join(', ') || '없음'}\n퇴원 - 없음</textarea>
    <label class="lbl">특이사항</label><textarea class="inp" rows="2" placeholder="직접 입력"></textarea>
    <div class="row" style="margin-top:14px"><button class="btn" id="cl" ${done ? 'disabled style="opacity:.5"' : ''}>${done ? '마감되었습니다' : '오늘 업무 마감'}</button><span class="small mut">마감하면 원장 화면 보고와 학부모 숙제 알림이 예약됩니다</span></div>
  </div>
  <div class="card"><h3>마감 시 함께 처리되는 일</h3>
    <table class="tbl"><tr><th>항목</th><th>처리</th></tr>
    <tr><td>숙제 알림</td><td>학생 앱 다음 날 오전 8시 · 학부모 앱 다음 날 오전 10시 (결석자 제외)</td></tr>
    <tr><td>원장 보고</td><td>원장 화면 「오늘 보고」에 관별 마감 표시</td></tr>
    <tr><td>주간 업무일지</td><td>일일 업무보고 내용이 주간 일지에 그대로 누적</td></tr>
    <tr><td>숙제 미입력 반</td><td>수업이 있었는데 숙제 기록이 없는 반은 원장 화면에 빨간불</td></tr></table></div></div>`;
  const b = $('#cl'); if (b && !done) b.onclick = () => { DS.closed[key] = DD.nowHM(0); log('관리부', '1관·2관 일일 업무 마감'); save(); toast('오늘 업무를 마감했습니다 · 원장 화면에 보고되었습니다', true); aClose(el); };
}

let rs = { st:'재원', b:0, g:'', t:'', q:'', page:0 };
function aRoster(el){
  const qs = new URLSearchParams(location.hash.split('?')[1] || ''); if (qs.get('st')) { rs.st = qs.get('st'); rs.page = 0; history.replaceState(null, '', '#/admin/roster'); }
  let list;
  if (rs.st === '상담생') list = DS.consults.map(q => ({ ...q, consult:true, cid:null, status:'상담생' }));
  else list = STUDENTS.filter(s => s.status === rs.st);
  if (rs.b) list = list.filter(s => s.b === rs.b);
  if (rs.g) list = list.filter(s => s.grade === rs.g);
  if (rs.t) list = list.filter(s => s.cid && cls(s.cid).tid === rs.t);
  if (rs.q) list = list.filter(s => s.name.includes(rs.q) || (s.phone || '').includes(rs.q) || (s.school || '').includes(rs.q));
  const per = 30, pages = Math.max(1, Math.ceil(list.length / per)); rs.page = Math.min(rs.page, pages - 1);
  const rows = list.slice(rs.page * per, rs.page * per + per);
  const cnt = st => st === '상담생' ? DS.consults.length : STUDENTS.filter(s => s.status === st).length;
  el.innerHTML = ph('학생 명단', '재원생·상담생·퇴원생을 한 명단에서 관리합니다 · 선생님·관리자·원장·앱 모두 같은 명단을 사용', `<button class="btn" id="newst">학생 직접 등록</button>`) +
  `<div class="card" data-t="roster-filter" style="margin-bottom:12px"><div class="row">
    <div class="seg" id="rst">${['재원','상담생','퇴원'].map(s => `<button data-v="${s}" class="${rs.st === s ? 'on' : ''}">${s === '재원' ? '재원생' : s === '퇴원' ? '퇴원생' : s} ${num(cnt(s))}</button>`).join('')}</div>
    <select class="inp" id="rb" style="width:100px"><option value="0">전체 관</option><option value="1" ${rs.b === 1 ? 'selected' : ''}>1관</option><option value="2" ${rs.b === 2 ? 'selected' : ''}>2관</option></select>
    <select class="inp" id="rg" style="width:100px"><option value="">전체 학년</option>${GRADES.map(g => `<option ${rs.g === g ? 'selected' : ''}>${g}</option>`).join('')}</select>
    <select class="inp" id="rt" style="width:130px"><option value="">전체 선생님</option>${TEACHERS.map(t => `<option value="${t.id}" ${rs.t === t.id ? 'selected' : ''}>${t.name}T (${bname(t.b)})</option>`).join('')}</select>
    <input class="inp grow" id="rq" placeholder="이름 · 전화번호 · 학교 검색" value="${esc(rs.q)}" style="min-width:160px">
  </div></div>
  <div class="card" data-t="roster-table" style="padding:0;overflow:hidden">
    <div style="padding:12px 16px" class="row"><b>${num(list.length)}명</b><span class="mut small">행을 누르면 학생 카드가 열립니다</span></div>
    <div style="overflow-x:auto"><table class="tbl"><tr><th>이름</th><th>학년</th><th>학교</th><th>관</th><th>반</th><th>담당</th><th>학생 번호</th><th>학부모 번호</th><th>${rs.st === '상담생' ? '접수' : '앱'}</th></tr>
    ${rows.map(s => `<tr class="click" data-id="${s.id}"><td><b>${esc(s.name)}</b>${DS.memo[s.id] ? ' <span class="tag pt">메모</span>' : ''}</td><td>${s.grade}</td><td>${esc(s.school || '')}</td><td>${bname(s.b)}</td><td>${s.cid ? cls(s.cid).name : '<span class="mut">-</span>'}</td><td>${s.cid ? tch(cls(s.cid).tid).name + 'T' : '-'}</td><td class="mut">${s.consult ? '-' : (s.phone || '없음')}</td><td class="mut">${s.consult ? esc(s.phone) : s.pphone}</td><td>${s.consult ? `<span class="mut small">${s.at}</span>` : s.app ? '<span class="tag ok">설치</span>' : '<span class="tag">미설치</span>'}</td></tr>`).join('') || '<tr><td colspan="9" class="empty">조건에 맞는 학생이 없습니다</td></tr>'}</table></div>
    <div class="row" style="padding:12px 16px;justify-content:center"><button class="btn sm sub" id="pv" ${rs.page === 0 ? 'disabled' : ''}>이전</button><span class="small mut">${rs.page + 1} / ${pages}</span><button class="btn sm sub" id="nx" ${rs.page >= pages - 1 ? 'disabled' : ''}>다음</button></div>
  </div>`;
  $$('#rst button').forEach(b => b.onclick = () => { rs.st = b.dataset.v; rs.page = 0; aRoster(el); });
  $('#rb').onchange = e => { rs.b = +e.target.value; rs.page = 0; aRoster(el); };
  $('#rg').onchange = e => { rs.g = e.target.value; rs.page = 0; aRoster(el); };
  $('#rt').onchange = e => { rs.t = e.target.value; rs.page = 0; aRoster(el); };
  let tm; $('#rq').oninput = e => { clearTimeout(tm); tm = setTimeout(() => { rs.q = e.target.value.trim(); rs.page = 0; aRoster(el); setTimeout(() => { const i = $('#rq'); i.focus(); i.setSelectionRange(99, 99); }); }, 250); };
  $('#pv').onclick = () => { rs.page--; aRoster(el); }; $('#nx').onclick = () => { rs.page++; aRoster(el); };
  $$('tr.click', el).forEach(r => r.onclick = () => studentCard(r.dataset.id, () => aRoster(el)));
  $('#newst').onclick = () => {
    const m = modal('학생 직접 등록', `<p class="small mut">평소에는 학생·학부모가 직접 회원가입 → 가입 승인으로 등록되며, 급할 때 관리부가 바로 등록할 수 있습니다.</p>
      <div class="grid g2" style="gap:0 10px"><div><label class="lbl">이름</label><input class="inp" id="nn" value="신입생"></div><div><label class="lbl">학년</label><select class="inp" id="ng">${GRADES.map(g => `<option ${g === '중2' ? 'selected' : ''}>${g}</option>`).join('')}</select></div>
      <div><label class="lbl">반</label><select class="inp" id="nc">${CLASSES.map(c => `<option value="${c.id}">${bname(c.b)} ${c.name} (${tch(c.tid).name}T)</option>`).join('')}</select></div><div><label class="lbl">학부모 번호</label><input class="inp" id="np" value="010-0000-0000"></div></div>`,
      `<button class="btn sub" data-x>취소</button><button class="btn" id="ok">등록</button>`);
    $('#ok', m).onclick = () => { const c = cls($('#nc').value); addStudent({ name:$('#nn').value, grade:$('#ng').value, school:'', b:c.b, cid:c.id, phone:'', pphone:$('#np').value }); closeModal(); toast('학생을 등록했습니다 · 초기 비밀번호 1111', true); aRoster(el); };
  };
}
function addStudent(o){
  const s = Object.assign({ id:'s' + Date.now(), gender:'', status:'재원', joined:'2026.12.' + pad2(TODAY.getDate()), hw:0, vod:0, att:100, score:0, solved:0, app:false }, o);
  STUDENTS.push(s); DS.added.push(s); log('관리부', `신규 등록 ${s.name} (${cls(s.cid).name})`); save(); return s;
}
function studentCard(id, after){
  const q = DS.consults.find(x => x.id === id);
  if (q) {
    const m = modal(`${esc(q.name)} · 상담생`, `<div class="grid g2" style="gap:10px"><div><span class="lbl">학년 · 학교</span>${q.grade} · ${esc(q.school || '-')}</div><div><span class="lbl">학부모 연락처</span>${esc(q.phone)}</div><div><span class="lbl">희망 관</span>${bname(q.b)}</div><div><span class="lbl">접수</span>${q.at} · 홈페이지</div></div>
      <label class="lbl">상담 메모</label><textarea class="inp" id="cm">${esc(q.memo || '')}</textarea>
      <div class="card" style="margin-top:14px;background:#FAFAFD"><b>입학 처리</b><p class="small mut" style="margin:4px 0 8px">반을 고르면 재원생으로 전환되고 담당 선생님 명단·수강 강의가 자동 연결됩니다.</p>
      <select class="inp" id="ic">${CLASSES.filter(c => c.grade === q.grade && c.b === q.b).map(c => `<option value="${c.id}">${c.name} · ${tch(c.tid).name}T · ${c.days.map(d => DAYN[d]).join('')}${c.sat ? '토' : ''}</option>`).join('')}</select></div>`,
      `<button class="btn sub" data-x>닫기</button><button class="btn" id="adm">입학 처리</button>`);
    $('#adm', m).onclick = () => { const c = cls($('#ic').value); addStudent({ name:q.name, grade:q.grade, school:q.school, b:q.b, cid:c.id, phone:'', pphone:q.phone }); DS.consults = DS.consults.filter(x => x.id !== id); save(); closeModal(); toast(`${q.name} 학생을 ${c.name}에 입학 처리했습니다`, true); after && after(); };
    return;
  }
  const s = stu(id), c = cls(s.cid);
  const m = modal(`${s.name} · ${s.grade} ${s.status}`, `<div class="grid g3" style="gap:10px;margin-bottom:12px">
      <div><span class="lbl">학교</span>${esc(s.school)}</div><div><span class="lbl">관 · 반</span>${bname(s.b)} · ${c ? c.name : '-'}</div><div><span class="lbl">담당</span>${c ? tch(c.tid).name + 'T' : '-'}</div>
      <div><span class="lbl">학생 번호</span>${s.phone || '없음'}</div><div><span class="lbl">학부모 번호</span>${s.pphone}</div><div><span class="lbl">입학일</span>${s.joined}</div></div>
    <div class="card" style="background:#FFFBEA;border-color:#F3E2A0;padding:10px 12px;margin-bottom:12px"><b class="small">메모</b><textarea class="inp" id="mm" style="background:transparent;border:0;min-height:50px;padding:4px 0" placeholder="학생별 간단 메모">${esc(DS.memo[id] || '')}</textarea></div>
    <div class="grid g2" style="gap:10px">${[['출석률', s.att], ['숙제 이행률', s.hw], ['영상 시청률', s.vod], ['최근 시험', s.score]].map(([n, v]) => `<div><div class="row small"><span class="mut">${n}</span><b style="margin-left:auto">${v}${n === '최근 시험' ? '점' : '%'}</b></div><div class="bar" style="margin-top:4px"><i style="width:${v}%"></i></div></div>`).join('')}</div>
    <p class="small mut" style="margin-top:12px">이번 학기 푼 문제 ${num(s.solved)}문항 · 학생 앱 ${s.app ? '설치' : '미설치'} · 오늘 ${attTag(s)}</p>`,
    `${s.status === '재원' ? '<button class="btn sub" id="tf">전반</button><button class="btn sub" id="wd">퇴원 처리</button>' : ''}<button class="btn" id="sv">저장</button>`, true);
  $('#sv', m).onclick = () => { DS.memo[id] = $('#mm').value; save(); closeModal(); toast('저장했습니다', true); after && after(); };
  const wd = $('#wd', m); if (wd) wd.onclick = () => toast('퇴원 처리하면 명단에서 빠지고 이전 기록은 그대로 보관됩니다 (시연에서는 실행하지 않음)');
  const tf = $('#tf', m); if (tf) tf.onclick = () => toast('전반 시 새 반 담당 선생님·수강 강의가 자동으로 바뀝니다');
}

function aSignup(el){
  el.innerHTML = ph('가입 승인', '학생·학부모가 앱이나 홈페이지에서 직접 가입하면 이곳에서 반을 정해 승인합니다') +
  `<div class="card" data-t="signup"><table class="tbl"><tr><th>이름</th><th>학년 · 학교</th><th>관</th><th>가입 방법</th><th>학부모 번호</th><th>반 배정</th><th></th></tr>
  ${DS.signups.map(g => `<tr data-id="${g.id}"><td><b>${g.name}</b></td><td>${g.grade} · ${g.school}</td><td>${bname(g.b)}</td><td><span class="tag">${g.via}</span></td><td class="mut">${g.pphone}</td>
    <td><select class="inp" style="height:30px;min-width:180px">${CLASSES.filter(c => c.grade === g.grade && c.b === g.b).map(c => `<option value="${c.id}">${c.name} · ${tch(c.tid).name}T</option>`).join('')}</select></td>
    <td><button class="btn sm">승인</button></td></tr>`).join('') || '<tr><td colspan="7" class="empty">승인 대기 중인 가입이 없습니다</td></tr>'}</table>
  <p class="small mut" style="margin-top:12px">승인하면 학부모 계정이 자동으로 함께 만들어지고, 담당 선생님 명단과 학년별 수강 강의가 자동 연결됩니다. 가입 요청이 들어오면 관리부 앱으로 알림이 갑니다.</p></div>`;
  $$('tr[data-id] .btn', el).forEach(b => b.onclick = () => { const tr = b.closest('tr'), g = DS.signups.find(x => x.id === tr.dataset.id), c = cls($('select', tr).value);
    addStudent({ name:g.name, grade:g.grade, school:g.school, b:g.b, cid:c.id, phone:g.phone, pphone:g.pphone, app:true }); DS.signups = DS.signups.filter(x => x !== g); save(); toast(`${g.name} 승인 · ${c.name} 배정 · 학부모 계정 생성`, true); pAdmin('signup'); });
}

function aVideos(el){
  el.innerHTML = ph('영상강의 관리', '영상 업로드 · 강의 코드 · 학년/반 배정 · 시청률을 한곳에서', `<button class="btn" id="up">영상 올리기</button>`) +
  `<div class="card" data-t="videos" style="padding:0;overflow:hidden"><table class="tbl"><tr><th>강의 코드</th><th>강의명</th><th>대상</th><th>강수</th><th>수강 학생</th><th>평균 시청률</th><th>구간 인덱스</th></tr>
  ${COURSES.map((c, i) => { const p = [78, 91, 66, 72, 58, 83][i]; return `<tr><td><span class="tag ac">${c.code}</span></td><td><b>${c.name}</b></td><td>${c.lv}</td><td>${c.lec}강</td><td>${c.students}명</td><td style="width:180px"><div class="row"><div class="bar grow"><i style="width:${p}%"></i></div><b class="small">${p}%</b></div></td><td><span class="tag ok">자동 생성</span></td></tr>`; }).join('')}</table></div>
  <div class="grid g3" style="margin-top:14px">
    <div class="card"><h3>앞으로 넘기기 방지</h3><p class="small mut">처음 보는 강의는 건너뛰기를 막고, 본 구간까지만 이동할 수 있어 실제 시청 시간이 정확히 기록됩니다.</p></div>
    <div class="card"><h3>학년·반 자동 배정</h3><p class="small mut">강의 코드에 학년·과정이 들어 있어 해당 학생에게 자동으로 열리고, 전반 시 수강 강의도 함께 바뀝니다.</p></div>
    <div class="card"><h3>선생님 보충강의실</h3><p class="small mut">선생님이 본인 반 보충 영상을 직접 올리고 순서·이름을 바꿉니다. 다른 선생님 폴더는 보이지 않습니다.</p></div></div>`;
  $('#up').onclick = () => uploadSim('영상 올리기', '기말대비_삼각형의성질_3강.mp4');
}
function uploadSim(title, file){
  const m = modal(title, `<div class="card" style="border-style:dashed;text-align:center;padding:26px;background:#FAFAFD"><b>${file}</b><p class="small mut" style="margin:4px 0 14px">412MB</p><div class="bar"><i id="upb" style="width:0"></i></div><p class="small mut" id="upt" style="margin-top:8px">업로드 준비 중</p></div>
    <label class="lbl">배정 대상</label><select class="inp"><option>중2 전체</option><option>${FC.name}</option></select>`, `<button class="btn sub" data-x>닫기</button>`);
  let p = 0; const iv = setInterval(() => { p += 7 + Math.random() * 9; if (p >= 100) { p = 100; clearInterval(iv); $('#upt', m) && ($('#upt', m).textContent = '업로드 완료 · 강의 코드 26-M22-25 부여 · 학생 앱에 공개됨'); }
    const b = $('#upb', m); if (b) { b.style.width = p + '%'; if (p < 100) $('#upt', m).textContent = `업로드 중 ${Math.floor(p)}%`; } else clearInterval(iv); }, 220);
}

let ttB = 1;
function ttGrid(classes, opts){
  const days = [1,2,3,4,5,6], hours = [10,11,12,13,14,15,16,17,18,19,20,21];
  const cell = {};
  classes.forEach(c => {
    c.days.forEach(d => { (cell[d + '-' + c.start] = cell[d + '-' + c.start] || []).push({ c, k:'수업', s:c.start, e:c.start + c.len });
      if (c.clinic) (cell[d + '-' + c.clinic] = cell[d + '-' + c.clinic] || []).push({ c, k:'클리닉', s:c.clinic, e:c.clinic + 1 }); });
    if (c.sat) (cell['6-' + c.sat.start] = cell['6-' + c.sat.start] || []).push({ c, k:'수업', s:c.sat.start, e:c.sat.start + c.sat.len });
  });
  return `<div class="tt" style="grid-template-columns:56px repeat(6,minmax(${opts && opts.wide ? 150 : 120}px,1fr))"><div class="c hd"></div>${days.map(d => `<div class="c hd" style="${d === DOW ? 'color:var(--ac)' : ''}">${DAYN[d]}${d === DOW ? ' (오늘)' : ''}</div>`).join('')}
  ${hours.map(h => `<div class="c tm">${h}:00</div>${days.map(d => `<div class="c" style="${d === DOW ? 'background:#FCFBFF' : ''}">${(cell[d + '-' + h] || []).map(x => { const t = tch(x.c.tid);
    return `<div class="cls ${x.k === '클리닉' ? 'clinic' : ''}" style="background-color:${t.color}" data-c="${x.c.id}">${x.c.name}<small>${t.name}T · ${x.k} ${x.s}~${x.e}시</small></div>`; }).join('')}</div>`).join('')}`).join('')}</div>`;
}
function classModal(cid){
  const c = cls(cid), t = tch(c.tid), mem = active().filter(s => s.cid === cid);
  const hws = DS.hw.filter(h => h.cid === cid);
  const lastHw = hws.length ? hws : [{ id:'x', date:'지난 수업', book:c.book, range:'p.52 ~ p.58', cnt:42 }];
  const m = modal(`${bname(c.b)} ${c.name} · ${t.name}T`, `<div class="grid g4" style="gap:10px;margin-bottom:14px">
      <div class="card kpi" style="padding:10px"><small>인원</small><b style="font-size:20px">${mem.length}명</b></div>
      <div class="card kpi" style="padding:10px"><small>수업 요일</small><b style="font-size:20px">${c.days.map(d => DAYN[d]).join('')}${c.sat ? '토' : ''}</b></div>
      <div class="card kpi" style="padding:10px"><small>진도</small><b style="font-size:15px;margin-top:8px">${c.prog}</b></div>
      <div class="card kpi" style="padding:10px"><small>교재</small><b style="font-size:13px;margin-top:8px">${c.book}</b></div></div>
    <b>지난 수업 숙제</b>${lastHw.map(h => `<div class="row small" style="padding:6px 0;border-bottom:1px solid #F0EFF5"><span class="tag ac">${h.date}</span>${esc(h.book)} ${esc(h.range)}<span class="mut" style="margin-left:auto">${h.cnt}문항</span></div>`).join('')}
    <b style="display:block;margin-top:14px">숙제 체크 <span class="small mut" style="font-weight:500">결과는 학부모 앱 알림으로 바로 전달</span></b>
    <div style="max-height:260px;overflow:auto;margin-top:6px"><table class="tbl">${mem.map(s => { const v = DS.hwCheck[s.id] || ''; return `<tr data-id="${s.id}"><td><b>${s.name}</b></td><td style="text-align:right"><div class="seg">${['완료','부분완료','미완료'].map(o => `<button class="${v === o ? 'on' : ''}">${o}</button>`).join('')}</div></td></tr>`; }).join('')}</table></div>`, '', true);
  $$('tr[data-id] .seg button', m).forEach(b => b.onclick = () => { const id = b.closest('tr').dataset.id; DS.hwCheck[id] = b.textContent; if (id === K.id) pushParent('숙제 확인', `${K.name} 학생 숙제: ${b.textContent}`); save(); $$('button', b.parentNode).forEach(x => x.classList.toggle('on', x === b)); });
}
function aTT(el){
  el.innerHTML = ph('반별 시간표', '선생님별 색으로 구분 · 반을 누르면 진도·교재·지난 숙제·인원·숙제 체크', `<div class="seg" id="ttb">${[1,2].map(b => `<button data-v="${b}" class="${ttB === b ? 'on' : ''}">${bname(b)}</button>`).join('')}</div>`) +
  `<div class="row" style="margin-bottom:10px">${TEACHERS.filter(t => t.b === ttB).map(t => `<span class="tag" style="background:${t.color}18;color:${t.color}"><span class="dot" style="background:${t.color};margin-right:5px"></span>${t.name}T</span>`).join('')}</div>
  <div data-t="tt" style="overflow-x:auto">${ttGrid(CLASSES.filter(c => c.b === ttB))}</div>`;
  $$('#ttb button').forEach(b => b.onclick = () => { ttB = +b.dataset.v; aTT(el); });
  $$('.cls', el).forEach(x => x.onclick = () => classModal(x.dataset.c));
}

function aSend(el){
  const list = DS.sentLog;
  el.innerHTML = ph('학부모 발송', '앱 설치 학부모는 앱 알림, 미설치 학부모는 카카오 알림톡으로 자동 분기') +
  `<div class="grid g2" style="align-items:start"><div class="card" data-t="send-form"><h3>보내기</h3>
    <label class="lbl">종류</label><select class="inp" id="sk"><option>공지</option><option>안내문</option><option>주간성취도</option><option>월말보고서</option><option>토요클리닉</option></select>
    <label class="lbl">받는 사람</label><select class="inp" id="sr"><option value="cls">${bname(FC.b)} ${FC.name} (${active().filter(s => s.cid === FC.id).length}명)</option><option value="g">${bname(FC.b)} 중2 전체</option><option value="all">전체 학부모 (${num(active().length)}명)</option></select>
    <label class="lbl">제목</label><input class="inp" id="st" value="겨울방학 특강 시간표 안내">
    <label class="lbl">내용</label><textarea class="inp" id="sb" rows="5">12월 22일부터 겨울방학 특강이 시작됩니다. 반별 시간표는 앱에서 확인해 주세요.</textarea>
    <button class="btn" id="go" style="margin-top:14px;width:100%">발송하기</button></div>
  <div class="card"><h3>발송 방식 미리보기</h3>
    <div class="grid g2" style="gap:10px;margin-bottom:12px"><div class="card kpi" style="padding:12px"><small>앱 알림</small><b id="pa">-</b></div><div class="card kpi" style="padding:12px"><small>카카오 알림톡</small><b id="pk">-</b></div></div>
    <p class="small mut">안내문은 앱이 우선입니다. 앱이 없는 학부모는 카톡으로 제목만 받고, 앱을 설치해야 내용을 볼 수 있어 자연스럽게 앱 설치로 이어집니다. 등원·하원만은 앱 알림이 실패하면 반드시 카톡으로 다시 보냅니다.</p>
    <h3 style="margin-top:16px">이번 달 발송 기록</h3>
    ${list.map(l => `<div class="row small" style="padding:7px 0;border-top:1px solid var(--line)"><span class="tag ac">${l.k}</span><b>${esc(l.t)}</b><span class="mut" style="margin-left:auto">${l.n}명 · ${l.at}</span></div>`).join('') || '<div class="empty">아직 보낸 내용이 없습니다</div>'}</div></div>`;
  const calc = () => { const r = $('#sr').value; const tgt = r === 'cls' ? active().filter(s => s.cid === FC.id) : r === 'g' ? active().filter(s => s.grade === FC.grade && s.b === FC.b) : active();
    const a = tgt.filter(s => s.app).length; $('#pa').textContent = num(a) + '명'; $('#pk').textContent = num(tgt.length - a) + '명'; return tgt; };
  calc(); $('#sr').onchange = calc;
  $('#go').onclick = () => { const tgt = calc(); const k = $('#sk').value, t = $('#st').value; DS.sentLog.unshift({ k, t, n:tgt.length, at:DD.nowHM(0) }); pushParent(k, t); log('관리부', `학부모 발송 — ${k} ${tgt.length}명`); save();
    modal('발송 완료', `<p><b>${esc(t)}</b></p><p class="mut small" style="margin-top:6px">앱 알림 ${$('#pa').textContent} · 카카오 알림톡 ${$('#pk').textContent} 발송했습니다.</p><p class="small" style="margin-top:12px">학부모 앱 화면으로 가면 알림이 도착해 있습니다.</p>`, `<button class="btn sub" data-x>닫기</button><button class="btn" data-go="#/parent/home">학부모 앱 보기</button>`);
    $('[data-go]', $('.modal')).addEventListener('click', closeModal); aSend(el); };
}

function aTA(el){
  if (!DS.taLog) { DS.taLog = []; ASSIST.forEach((a, i) => { for (let d = 1; d <= 12; d++) { if ((d + i) % 3 === 0) continue; const s = 14 + (i % 2) * 2, sm = [0, 5, 12, 0][d % 4], e = s + 4 + (d % 2), em = [10, 0, 20, 45][(d + i) % 4]; DS.taLog.push({ a:a.id, d, in:`${s}:${pad2(sm)}`, out:`${e}:${pad2(em)}` }); } }); save(); }
  const mins = r => { const [a, b] = r.in.split(':').map(Number), [c, d] = r.out.split(':').map(Number); return (c * 60 + d) - (a * 60 + b); };
  const round15 = m => Math.round(m / 15) * 15;
  el.innerHTML = ph('조교 관리', '출결 패드에 조교 번호로 출근·퇴근 · 15분 단위 반올림 정산') +
  `<div class="grid g4" style="margin-bottom:14px">${ASSIST.map(a => { const rs = DS.taLog.filter(r => r.a === a.id); const tot = rs.reduce((s, r) => s + round15(mins(r)), 0);
    return `<div class="card kpi"><small>${a.name} · ${bname(a.b)}</small><b>${num(Math.round(tot / 60 * a.wage))}원</b><em>${(tot / 60).toFixed(2)}시간 · 시급 ${num(a.wage)}원</em></div>`; }).join('')}</div>
  <div class="card" data-t="ta" style="padding:0;overflow:hidden"><div style="padding:12px 16px"><b>12월 출근부</b> <span class="small mut">패드 기록을 관리부가 수정할 수 있고, 매달 1일 원장 앱으로 정산 완료 알림</span></div>
  <div style="max-height:420px;overflow:auto"><table class="tbl"><tr><th>날짜</th><th>조교</th><th>출근</th><th>퇴근</th><th>근무</th><th>정산 시간</th></tr>
  ${DS.taLog.slice().sort((a, b) => b.d - a.d).slice(0, 30).map(r => { const a = ASSIST.find(x => x.id === r.a), m = mins(r); return `<tr><td>12/${r.d}</td><td>${a.name}</td><td>${r.in}</td><td>${r.out}</td><td class="mut">${Math.floor(m / 60)}시간 ${m % 60}분</td><td><b>${(round15(m) / 60).toFixed(2)}시간</b></td></tr>`; }).join('')}</table></div></div>`;
}

function aBill(el){
  const all = active(); const unpaid = all.filter((s, i) => i % 17 === 3);
  const fee = s => s.grade[0] === '고' ? 420000 : s.grade[0] === '중' ? 350000 : 260000;
  const total = all.reduce((a, s) => a + fee(s), 0), un = unpaid.reduce((a, s) => a + fee(s), 0);
  el.innerHTML = ph('수납 관리', '12월 청구 · 납부 · 미납을 학생 명단과 연동해 관리') +
  `<div class="grid g4" style="margin-bottom:14px"><div class="card kpi"><small>청구</small><b>${num(Math.round(total / 10000))}만원</b><em>${num(all.length)}명</em></div>
    <div class="card kpi"><small>납부 완료</small><b style="color:var(--ok)">${num(Math.round((total - un) / 10000))}만원</b><em>${num(all.length - unpaid.length)}명</em></div>
    <div class="card kpi"><small>미납</small><b style="color:var(--bad)">${num(Math.round(un / 10000))}만원</b><em>${unpaid.length}명</em></div>
    <div class="card kpi"><small>수납률</small><b>${Math.round((total - un) / total * 100)}%</b><em>지난달 대비 +2%</em></div></div>
  <div class="card" data-t="bill" style="padding:0;overflow:hidden"><div style="padding:12px 16px" class="row"><b>미납 학생</b><button class="btn sm sub" style="margin-left:auto" id="rem">미납 안내 일괄 발송</button></div>
  <div style="max-height:420px;overflow:auto"><table class="tbl"><tr><th>이름</th><th>관 · 반</th><th>청구액</th><th>학부모 번호</th><th>상태</th></tr>
  ${unpaid.slice(0, 40).map(s => `<tr><td><b>${s.name}</b></td><td>${bname(s.b)} ${cls(s.cid).name}</td><td>${num(fee(s))}원</td><td class="mut">${s.pphone}</td><td><span class="tag bad">미납</span></td></tr>`).join('')}</table></div></div>`;
  $('#rem').onclick = () => toast(`미납 학부모 ${unpaid.length}명에게 안내를 보냈습니다`, true);
}

/* ═════════ 선생님 ═════════ */
const myClasses = () => CLASSES.filter(c => c.tid === FT.id);
function pTeacher(sub){
  bar('teacher');
  const menus = [
    { g:'오늘', items:[['today','오늘 할 일'],['tt','내 시간표']] },
    { g:'수업 기록', items:[['hw','숙제 · 진도 입력'],['weekly','주간성취도'],['monthly','월말보고서'],['scores','시험 점수']] },
    { g:'자료', items:[['hcs','문제은행 출제'],['vod','보충강의실'],['mat','기출 · 자료실']] }
  ];
  const fn = { today:tToday, tt:tTT, hw:tHw, weekly:tWeekly, monthly:tMonthly, scores:tScores, hcs:tHcs, vod:tVod, mat:tMat }[sub] || tToday;
  view.innerHTML = portal('teacher', { mk:FT.name[0], name:FT.name + ' 선생님', sub:`${bname(FT.b)} · ${FT.lv}부 · ${myClasses().length}개 반` }, menus, sub || 'today', '<div id="pg"></div>');
  fn($('#pg'));
}
function todos(){
  return [
    ['주간성취도 작성', '금요일까지', DS.weekly[K.id] && DS.weekly[K.id].fresh ? true : false, '#/teacher/weekly'],
    ['오늘 수업 숙제 입력', FC.name, DS.hw.some(h => h.fresh), '#/teacher/hw'],
    ['월말보고서 제출', '다음 달 3일까지', false, '#/teacher/monthly'],
    ['토요 클리닉 명단', '이번 주 토요일', false, '#/teacher/tt'],
    ['2학기 기말고사 점수 입력', `${Object.keys(DS.scores).length}명 입력`, Object.keys(DS.scores).length > 0, '#/teacher/scores']
  ];
}
function tToday(el){
  const mine = myClasses().filter(c => c.days.includes(DOW) || (DOW === 6 && c.sat));
  el.innerHTML = ph(`안녕하세요, ${FT.name} 선생님`, `${todayStr} · 오늘 수업 ${mine.length}개 반`) +
  `<div class="grid g2" style="align-items:start"><div class="card" data-t="todo"><h3>오늘 할 일 <span class="tag warn r">로그인 시 자동 팝업</span></h3>
    ${todos().map(([t, s, d, go]) => `<div class="row" style="padding:9px 0;border-bottom:1px solid #F0EFF5;cursor:pointer" data-go="${go}"><span class="dot ${d ? 'ok' : 'warn'}"></span><b class="small">${t}</b><span class="small mut">${s}</span><span class="tag ${d ? 'ok' : 'warn'}" style="margin-left:auto">${d ? '완료' : '할 일'}</span></div>`).join('')}</div>
  <div class="card"><h3>오늘 수업</h3>${mine.map(c => { const n = active().filter(s => s.cid === c.id); const st = attStat(n);
    return `<div class="row" style="padding:10px 0;border-bottom:1px solid #F0EFF5;cursor:pointer" data-c="${c.id}"><b>${c.name}</b><span class="small mut">${c.start}~${c.start + c.len}시 · ${c.prog}</span><span class="small" style="margin-left:auto">등원 ${st.in + st.out}/${st.total}</span></div>`; }).join('') || '<div class="empty">오늘은 수업이 없습니다</div>'}
    <p class="small mut" style="margin-top:10px">반을 누르면 지난 수업 숙제·진도와 숙제 체크 화면이 열립니다.</p></div></div>
  <div class="grid g3" style="margin-top:14px">
    <div class="card kpi"><small>담당 학생</small><b>${active().filter(s => myClasses().some(c => c.id === s.cid)).length}명</b></div>
    <div class="card kpi"><small>이번 주 숙제 이행률</small><b>87%</b><em>지난주 대비 +4%</em></div>
    <div class="card kpi"><small>보충 영상 평균 시청률</small><b>79%</b></div></div>`;
  $$('[data-c]', el).forEach(x => x.onclick = () => classModal(x.dataset.c));
  if (!Tour.on && !sessionStorage.getItem('tPop')) { sessionStorage.setItem('tPop', '1');
    modal('오늘 할 일', todos().map(([t, s, d]) => `<div class="row" style="padding:8px 0;border-bottom:1px solid #F0EFF5"><span class="dot ${d ? 'ok' : 'warn'}"></span><b class="small">${t}</b><span class="small mut" style="margin-left:auto">${s}</span></div>`).join(''), `<button class="btn" data-x>확인</button>`); }
}
function tTT(el){
  el.innerHTML = ph('내 시간표', '내 반만 보입니다 · 반을 누르면 지난 숙제·진도·숙제 체크') + `<div style="overflow-x:auto">${ttGrid(myClasses(), { wide:true })}</div>`;
  $$('.cls', el).forEach(x => x.onclick = () => classModal(x.dataset.c));
}
function tHw(el){
  const books = BOOKS[FT.lv];
  el.innerHTML = ph('숙제 · 진도 입력', '교재와 쪽 범위를 고르면 문제 수가 자동 계산되어 학생·학부모 앱에 집계됩니다') +
  `<div class="grid g2" style="align-items:start"><div class="card" data-t="hw-form"><h3>숙제 입력</h3>
    <label class="lbl">반</label><select class="inp" id="hc">${myClasses().map(c => `<option value="${c.id}" ${c.id === FC.id ? 'selected' : ''}>${c.name}</option>`).join('')}</select>
    <label class="lbl">교재</label><select class="inp" id="hb">${books.map((b, i) => `<option value="${i}">${b.n}</option>`).join('')}</select>
    <div class="grid g2" style="gap:0 10px"><div><label class="lbl">시작 쪽</label><input class="inp" id="hs" type="number" value="42"></div><div><label class="lbl">끝 쪽</label><input class="inp" id="he" type="number" value="49"></div></div>
    <div class="card" style="margin-top:12px;background:var(--acl);border:0;padding:12px" ><span class="small mut">자동 계산된 문제 수</span><b id="hn" style="display:block;font-size:24px;color:var(--ac)">0문항</b></div>
    <label class="lbl">오늘 진도</label><input class="inp" id="hp" value="${FC.prog} — 이등변삼각형의 성질">
    <button class="btn" id="hok" style="width:100%;margin-top:14px">숙제·진도 등록</button>
    <p class="small mut" style="margin-top:8px">관리부 숙제 목록에 날짜별로 자동 연동되고, 관리부 마감 후 학생 앱(다음 날 오전 8시)·학부모 앱(다음 날 오전 10시)으로 알림이 갑니다.</p></div>
  <div class="card"><h3>등록된 숙제</h3>${DS.hw.slice().reverse().map(h => `<div style="padding:9px 0;border-bottom:1px solid #F0EFF5"><div class="row"><span class="tag ac">${h.date}</span><b class="small">${cls(h.cid).name}</b><span class="small mut" style="margin-left:auto">${h.cnt}문항</span></div><p class="small" style="margin-top:4px">${esc(h.book)} ${esc(h.range)}</p></div>`).join('')}</div></div>`;
  const calc = () => { const b = books[$('#hb').value]; const n = Math.max(0, (+$('#he').value - +$('#hs').value + 1)) * b.per; $('#hn').textContent = n + '문항'; return n; };
  ['#hb', '#hs', '#he'].forEach(s => $(s).oninput = calc); calc();
  $('#hok').onclick = () => { const n = calc(), b = books[$('#hb').value], c = cls($('#hc').value);
    DS.hw.push({ id:'h' + Date.now(), cid:c.id, date:'오늘', book:b.n, range:`p.${$('#hs').value} ~ p.${$('#he').value}`, cnt:n, by:FT.name, fresh:true });
    c.prog = $('#hp').value.split(' — ')[0];
    if (c.id === FC.id) { pushStudent('새 숙제', `${b.n} ${n}문항이 등록되었습니다.`); pushParent('숙제 안내', `${K.name} 학생 숙제 ${n}문항이 등록되었습니다.`); }
    log(FT.name + 'T', `숙제 입력 — ${c.name} ${n}문항`); save(); toast(`${c.name} 숙제 ${n}문항 등록 · 학생 앱에 바로 보입니다`, true); tHw(el); };
}
function tWeekly(el){
  const mem = active().filter(s => s.cid === FC.id);
  el.innerHTML = ph('주간성취도', `${FC.name} · 12월 3주차 · 금요일까지 제출 (중등부)`, `<button class="btn" id="wsend">제출하고 학부모에게 보내기</button>`) +
  `<div class="card" data-t="weekly" style="padding:0;overflow:hidden"><div style="overflow-x:auto"><table class="tbl"><tr><th>학생</th><th>개념 이해</th><th>숙제</th><th>수업 태도</th><th style="width:40%">한마디</th></tr>
  ${mem.map(s => { const w = DS.weekly[s.id] || {}; const sel = (k, d) => `<select class="inp" data-k="${k}" style="height:30px;width:70px">${['상','중','하'].map(o => `<option ${(w[k] || d) === o ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
    return `<tr data-id="${s.id}"><td><b>${s.name}</b></td><td>${sel('und', '상')}</td><td>${sel('hw', s.hw > 75 ? '상' : '중')}</td><td>${sel('att', '상')}</td><td><input class="inp" data-k="note" style="height:30px" value="${esc(w.note || (s.id === K.id ? '' : '이번 주도 성실하게 참여했습니다.'))}" placeholder="학부모님께 전할 한마디"></td></tr>`; }).join('')}</table></div></div>`;
  $('#wsend').onclick = () => { $$('tr[data-id]', el).forEach(tr => { const o = { week:'12월 3주차', sent:true, fresh:true }; $$('[data-k]', tr).forEach(i => o[i.dataset.k] = i.value); DS.weekly[tr.dataset.id] = o; });
    pushParent('주간성취도', `${K.name} 학생 12월 3주차 주간성취도가 도착했습니다.`); log(FT.name + 'T', `주간성취도 제출 — ${FC.name} ${mem.length}명`); save(); toast(`${mem.length}명 주간성취도 제출 · 학부모 앱으로 알림 전송`, true); };
}
function tMonthly(el){
  const s = K, mo = DS.monthly[s.id] || {};
  el.innerHTML = ph('월말보고서', '출결·숙제·영상·문제 수·시험 점수가 자동으로 채워지고, 선생님은 의견만 쓰면 됩니다') +
  `<div class="grid g2" style="align-items:start"><div class="card"><h3>${FC.name} 학생</h3>${active().filter(x => x.cid === FC.id).slice(0, 14).map(x => `<div class="row small" style="padding:7px 0;border-bottom:1px solid #F0EFF5"><b>${x.name}</b><span class="tag ${x.id === K.id ? 'ok' : ''}" style="margin-left:auto">${x.id === K.id ? '작성 중' : '자동 생성됨'}</span></div>`).join('')}</div>
  <div class="card" data-t="monthly"><h3>${s.name} · 12월 월말보고서</h3>
    <div class="grid g2" style="gap:10px">${[['출석률', s.att + '%'], ['숙제 이행률', s.hw + '%'], ['이번 달 푼 문제', num(s.solved) + '문항'], ['영상 시청률', s.vod + '%'], ['기말고사', s.score + '점'], ['진도', FC.prog]].map(([a, b]) => `<div class="card kpi" style="padding:10px"><small>${a}</small><b style="font-size:18px">${b}</b></div>`).join('')}</div>
    <label class="lbl">선생님 의견</label><textarea class="inp" id="mn" rows="4">${esc(mo.month === '12월' ? mo.note : '12월은 기말고사 이후에도 집중력이 좋았습니다. 방학 동안 다음 학기 함수 단원을 미리 다지겠습니다.')}</textarea>
    <div class="row" style="margin-top:12px"><button class="btn" id="mo">공개 (학부모 앱 전송)</button><button class="btn sub" id="mp">PDF 미리보기</button></div></div></div>`;
  $('#mo').onclick = () => { DS.monthly[s.id] = { open:true, month:'12월', note:$('#mn').value }; pushParent('월말보고서', `${s.name} 학생 12월 월말보고서가 도착했습니다.`); log(FT.name + 'T', `월말보고서 공개 — ${s.name}`); save(); toast('월말보고서를 공개했습니다 · 학부모 앱으로 알림 전송', true); };
  $('#mp').onclick = () => toast('학원 로고가 들어간 보고서 PDF로 내려받을 수 있습니다');
}
function tScores(el){
  const mem = active().filter(s => myClasses().some(c => c.id === s.cid)).slice(0, 30);
  el.innerHTML = ph('시험 점수', '2026년 2학기 기말고사 · 입력 / 미입력 구분 · 관리부도 함께 입력 가능', `<button class="btn" id="ss">저장</button>`) +
  `<div class="card" style="padding:0;overflow:hidden"><table class="tbl"><tr><th>학생</th><th>반</th><th>학교</th><th>점수</th><th>상태</th></tr>
  ${mem.map(s => `<tr data-id="${s.id}"><td><b>${s.name}</b></td><td>${cls(s.cid).name}</td><td>${s.school}</td><td><input class="inp" type="number" style="height:30px;width:90px" value="${DS.scores[s.id] ?? ''}" placeholder="점수"></td><td>${DS.scores[s.id] != null ? '<span class="tag ok">입력</span>' : '<span class="tag">미입력</span>'}</td></tr>`).join('')}</table></div>`;
  $('#ss').onclick = () => { $$('tr[data-id]', el).forEach(tr => { const v = $('input', tr).value; if (v !== '') DS.scores[tr.dataset.id] = +v; }); save(); toast('점수를 저장했습니다', true); tScores(el); };
}
const UNITS = { '삼각형의 성질':['이등변삼각형 ABC에서 AB=AC, ∠A={a}°일 때 ∠B의 크기를 구하시오.','∠B=∠C인 삼각형 ABC에서 BC={b}cm, ∠A=60°일 때 AB의 길이를 구하시오.','직각삼각형의 빗변의 길이가 {b}cm일 때 외심에서 꼭짓점까지의 거리를 구하시오.','삼각형의 내심 I에 대하여 ∠BIC={c}°일 때 ∠A의 크기를 구하시오.'],
  '사각형의 성질':['평행사변형 ABCD에서 ∠A={a}°일 때 ∠C의 크기를 구하시오.','마름모의 두 대각선의 길이가 {b}cm, {d}cm일 때 넓이를 구하시오.','등변사다리꼴 ABCD에서 ∠B={c}°일 때 ∠D의 크기를 구하시오.'],
  '도형의 닮음':['닮음비가 2 : {e}인 두 삼각형의 넓이의 비를 구하시오.','△ABC∽△DEF이고 AB={b}, DE={d}일 때 닮음비를 구하시오.','삼각형의 중점연결정리를 이용하여 BC={f}일 때 MN의 길이를 구하시오.'],
  '확률':['주사위 한 개를 던질 때 {e}의 약수가 나올 확률을 구하시오.','동전 {e}개를 동시에 던질 때 앞면이 1개 나올 확률을 구하시오.','1부터 {f}까지 수가 적힌 카드에서 한 장을 뽑을 때 짝수일 확률을 구하시오.'] };
function tHcs(el){
  el.innerHTML = ph('문제은행 출제', '단원·난이도·문항 수를 고르면 학원 양식의 시험지가 바로 만들어집니다') +
  `<div class="grid" style="grid-template-columns:300px 1fr;align-items:start"><div class="card" data-t="hcs-form"><h3>출제 조건</h3>
    <label class="lbl">단원</label>${Object.keys(UNITS).map((u, i) => `<label class="row small" style="padding:4px 0"><input type="checkbox" value="${u}" ${i < 2 ? 'checked' : ''}> ${u}</label>`).join('')}
    <label class="lbl">난이도</label><div class="seg" id="lv"><button>기본</button><button class="on">표준</button><button>심화</button></div>
    <label class="lbl">문항 수</label><select class="inp" id="qn"><option>8</option><option selected>12</option><option>20</option></select>
    <label class="lbl">출제 대상</label><select class="inp" id="qc">${myClasses().map(c => `<option value="${c.id}" ${c.id === FC.id ? 'selected' : ''}>${c.name}</option>`).join('')}</select>
    <button class="btn" id="mk" style="width:100%;margin-top:14px">시험지 만들기</button>
    <button class="btn pt" id="as" style="width:100%;margin-top:8px">숙제로 출제</button>
    <p class="small mut" style="margin-top:8px">학생 앱에서 답을 제출하면 자동 채점되고, 틀린 문제로 오답 시험지가 만들어집니다.</p></div>
  <div id="paper"><div class="card empty">왼쪽에서 조건을 고르고 [시험지 만들기]를 누르세요</div></div></div>`;
  $$('#lv button').forEach(b => b.onclick = () => $$('#lv button').forEach(x => x.classList.toggle('on', x === b)));
  const make = () => { const units = $$('input[type=checkbox]:checked', el).map(i => i.value); if (!units.length) { toast('단원을 하나 이상 고르세요'); return null; }
    const n = +$('#qn').value, qs = []; for (let i = 0; i < n; i++) { const u = units[i % units.length], t = UNITS[u][Math.floor(i / units.length) % UNITS[u].length];
      qs.push({ u, t:t.replace('{a}', 40 + i * 4).replace('{b}', 6 + i).replace('{c}', 110 + i * 3).replace('{d}', 4 + i).replace('{e}', 3 + (i % 4)).replace('{f}', 10 + i * 2) }); }
    $('#paper').innerHTML = `<div class="paper"><div class="pt"><b>${FC.grade} 단원 평가 · ${units.join(', ')}</b><span>${ACADEMY.name} &nbsp; 이름 __________</span></div>
      <div class="q">${qs.map((q, i) => `<div><b>${i + 1}.</b>${q.t}<span class="tg">${q.u} · ${$('#lv .on').textContent}</span></div>`).join('')}</div></div>
      <div class="row" style="margin-top:10px"><button class="btn sub sm">PDF 내려받기</button><button class="btn sub sm">정답·해설지</button><button class="btn sub sm">문제 바꾸기</button></div>`; return n; };
  $('#mk').onclick = make; make();
  $('#as').onclick = () => { const n = make(); if (!n) return; const c = cls($('#qc').value);
    DS.hw.push({ id:'h' + Date.now(), cid:c.id, date:'오늘', book:'문제은행 단원 평가', range:n + '문항 (앱 제출)', cnt:n, by:FT.name, fresh:true });
    if (c.id === FC.id) pushStudent('시험지 출제', `단원 평가 ${n}문항이 출제되었습니다.`); save(); toast(`${c.name} 숙제로 ${n}문항 출제했습니다`, true); };
}
function tVod(el){
  el.innerHTML = ph('보충강의실', '내 반 보충 영상을 직접 올리고 관리합니다 · 다른 선생님 폴더는 보이지 않습니다', `<button class="btn" id="up">영상 올리기</button>`) +
  `<div class="card" style="margin-bottom:14px"><div class="row"><b class="small">사용 용량</b><span class="small mut">11.4GB / 30GB</span></div><div class="bar" style="margin-top:6px"><i style="width:38%"></i></div></div>
  <div class="card" style="padding:0;overflow:hidden"><table class="tbl"><tr><th>순서</th><th>영상</th><th>대상</th><th>길이</th><th>시청 완료</th></tr>
  ${['삼각형의 성질 1강 — 이등변삼각형','삼각형의 성질 2강 — 외심','삼각형의 성질 3강 — 내심','서술형 대비 — 증명 쓰기','기말 직전 오답 정리'].map((v, i) => `<tr><td class="mut">${i + 1}</td><td><b>${v}</b></td><td>${FC.name}</td><td>${18 + i * 4}:${pad2(i * 11 % 60)}</td><td>${[17, 15, 12, 9, 6][i]} / 18명</td></tr>`).join('')}</table></div>`;
  $('#up').onclick = () => uploadSim('보충 영상 올리기', '삼각형의성질_4강_응용.mp4');
}
function tMat(el){
  el.innerHTML = ph('기출 · 자료실', '관리자가 올린 기출문제·변형문제·시중교재 PDF를 바로 열람합니다') +
  `<div class="card" style="padding:0;overflow:hidden"><table class="tbl"><tr><th>분류</th><th>자료</th><th>학년</th><th>올린 날</th><th></th></tr>
  ${[['기출','2026년 2학기 기말고사 — 한빛중','중2','12/08'],['변형','한빛중 기말 변형문제 30제','중2','12/09'],['기출','2026년 2학기 기말고사 — 새솔중','중2','12/08'],['시중교재','쎈 중2-2 해설','중2','11/20'],['회의','12월 강사 회의 자료','공통','12/01']].map(r => `<tr><td><span class="tag ${r[0] === '변형' ? 'pt' : 'ac'}">${r[0]}</span></td><td><b>${r[1]}</b></td><td>${r[2]}</td><td class="mut">${r[3]}</td><td><button class="btn sm sub" onclick="this.textContent='미리보기 열림'">미리보기</button></td></tr>`).join('')}</table></div>`;
}

/* ═════════ 원장 ═════════ */
function pDirector(sub){
  bar('director');
  const menus = [{ g:'보고', items:[['today','오늘 보고'],['week','주간 · 월간'],['branch','관별 비교']] }, { g:'소통', items:[['comments','학부모 댓글'],['log','전체 활동']] }];
  const fn = { today:dToday, week:dWeek, branch:dBranch, comments:dComments, log:dLog }[sub] || dToday;
  view.innerHTML = portal('director', { mk:'원', name:'원장', sub:'전체 관 · 모든 권한' }, menus, sub || 'today', '<div id="pg"></div>');
  fn($('#pg'));
}
function hwRed(b){ return CLASSES.filter(c => c.b === b && (c.days.includes(DOW) || (DOW === 6 && c.sat))).map(c => ({ c, ok: DS.hw.some(h => h.cid === c.id && h.date === '오늘') || (c.id.charCodeAt(c.id.length - 1) % 3 !== 0) })); }
function dToday(el){
  const done = DS.closed[TODAY.toDateString()];
  el.innerHTML = ph('오늘 보고', `${todayStr} · 관리부와 선생님이 처리한 업무가 자동으로 모입니다`) +
  `<div class="grid g4" style="margin-bottom:14px" data-t="dir-kpi">
    <div class="card kpi"><small>재원생</small><b>${num(active().length)}</b><em>1관 ${num(active().filter(s => s.b === 1).length)} · 2관 ${num(active().filter(s => s.b === 2).length)}</em></div>
    <div class="card kpi"><small>오늘 출석률</small><b>${(() => { const s = attStat(todays()); return s.total ? Math.round((s.in + s.out) / s.total * 100) : 0; })()}%</b><em>결석 ${attStat(todays()).abs}명</em></div>
    <div class="card kpi"><small>관리부 마감</small><b style="font-size:20px;margin-top:8px">${done ? `<span class="tag ok">마감 ${done}</span>` : '<span class="tag warn">진행 중</span>'}</b></div>
    <div class="card kpi"><small>상담 요청</small><b>${DS.consults.length}건</b><em>가입 승인 대기 ${DS.signups.length}건</em></div></div>
  <div class="grid g2" style="align-items:start">
    <div class="card" data-t="dir-hw"><h3>오늘 숙제 입력 현황 <span class="small mut" style="font-weight:500">수업이 있었는데 숙제 기록이 없으면 빨간불</span></h3>
      ${[1,2].map(b => `<b class="small">${bname(b)}</b><div class="row" style="margin:6px 0 12px">${hwRed(b).map(x => `<span class="tag ${x.ok ? 'ok' : 'bad'}">${x.c.name} · ${tch(x.c.tid).name}T</span>`).join('') || '<span class="mut small">오늘 수업 없음</span>'}</div>`).join('')}</div>
    <div class="card"><h3>최근 업무 흐름<button class="btn sm sub r" data-go="#/director/log">전체 보기</button></h3>
      ${DS.log.slice(0, 7).map(l => `<div class="row small" style="padding:6px 0;border-bottom:1px solid #F0EFF5"><span class="mut" style="width:42px">${l.at}</span><b>${esc(l.who)}</b><span>${esc(l.text)}</span></div>`).join('')}</div></div>`;
}
function dWeek(el){
  el.innerHTML = ph('주간 · 월간', '주간성취도·토요 클리닉·월말보고서 제출 현황을 선생님별로') +
  `<div class="grid g2" style="align-items:start"><div class="card" data-t="dir-week"><h3>주간성취도 제출 (중등부)</h3>
    ${TEACHERS.filter(t => t.lv === '중등').map((t, i) => { const p = t.id === FT.id && DS.weekly[K.id] && DS.weekly[K.id].fresh ? 100 : [100, 82, 64, 100, 45, 90][i % 6]; return `<div style="margin-bottom:10px"><div class="row small"><b>${t.name}T</b><span class="mut">${bname(t.b)}</span><b style="margin-left:auto;color:${p < 70 ? 'var(--bad)' : 'inherit'}">${p}%</b></div><div class="bar" style="margin-top:4px"><i style="width:${p}%;background:${p < 70 ? 'var(--bad)' : 'var(--ac)'}"></i></div></div>`; }).join('')}</div>
  <div class="card"><h3>월말보고서 공개 (11월)</h3><table class="tbl"><tr><th>선생님</th><th>작성</th><th>공개</th></tr>
    ${TEACHERS.slice(0, 8).map((t, i) => `<tr><td>${t.name}T</td><td>${[48, 52, 41, 60, 38, 44, 30, 51][i]}명</td><td>${i === 4 ? '<span class="tag warn">대기 6명</span>' : '<span class="tag ok">완료</span>'}</td></tr>`).join('')}</table></div>
  <div class="card"><h3>이번 주 토요 클리닉</h3><table class="tbl"><tr><th>시간</th><th>선생님</th><th>인원</th></tr>
    ${[['10:00', '김수학', 14], ['10:00', '강대수', 11], ['13:00', '이미적', 9], ['13:00', '조확률', 12]].map(r => `<tr><td>${r[0]}</td><td>${r[1]}T</td><td>${r[2]}명</td></tr>`).join('')}</table></div></div>`;
}
function dBranch(el){
  const rows = [1,2].map(b => { const st = active().filter(s => s.b === b); const avg = k => Math.round(st.reduce((a, s) => a + s[k], 0) / st.length); return { b, n:st.length, att:avg('att'), hw:avg('hw'), vod:avg('vod'), sc:avg('score'), app:Math.round(st.filter(s => s.app).length / st.length * 100) }; });
  el.innerHTML = ph('관별 비교', '여러 관을 하나의 시스템으로 — 같은 기준으로 나란히 비교') +
  `<div class="card" data-t="branch" style="padding:0;overflow:hidden"><table class="tbl"><tr><th>관</th><th>재원생</th><th>평균 출석률</th><th>숙제 이행률</th><th>영상 시청률</th><th>평균 점수</th><th>앱 설치율</th></tr>
  ${rows.map(r => `<tr><td><b>${bname(r.b)}</b></td><td>${num(r.n)}명</td>${['att', 'hw', 'vod'].map(k => `<td style="width:150px"><div class="row"><div class="bar grow"><i style="width:${r[k]}%"></i></div><b class="small">${r[k]}%</b></div></td>`).join('')}<td>${r.sc}점</td><td>${r.app}%</td></tr>`).join('')}</table></div>
  <div class="grid g2" style="margin-top:14px">${[1,2].map(b => `<div class="card"><h3>${bname(b)} 학년별 인원</h3>${GRADES.map(g => { const n = active().filter(s => s.b === b && s.grade === g).length; return `<div class="row small" style="margin-bottom:6px"><span style="width:36px">${g}</span><div class="bar grow"><i style="width:${n / 1.0}%"></i></div><b style="width:42px;text-align:right">${n}명</b></div>`; }).join('')}</div>`).join('')}</div>`;
}
function dComments(el){
  el.innerHTML = ph('학부모 댓글', '주간성취도 · 월말보고서 · 결석 사유서별로 구분해 모아 봅니다') +
  `<div class="card" data-t="comments">${DS.comments.map((c, i) => `<div style="padding:12px 0;border-bottom:1px solid #F0EFF5"><div class="row"><span class="tag ac">${c.kind}</span><b>${esc(c.who)}</b><span class="small mut" style="margin-left:auto">${c.at}</span></div><p style="margin:6px 0">${esc(c.text)}</p>
    ${c.reply ? `<p class="small" style="background:#F7F6FB;padding:8px 10px;border-radius:7px">답글: ${esc(c.reply)}</p>` : `<div class="row"><input class="inp grow" placeholder="답글 입력 (학부모 앱 알림)" data-i="${i}" style="height:32px"><button class="btn sm" data-r="${i}">답글</button></div>`}</div>`).join('')}</div>`;
  $$('[data-r]', el).forEach(b => b.onclick = () => { const i = +b.dataset.r, v = $(`[data-i="${i}"]`).value.trim(); if (!v) return; DS.comments[i].reply = v; pushParent('답글 알림', '학원에서 답글을 남겼습니다.'); save(); toast('답글을 남겼습니다 · 학부모 앱 알림 전송', true); dComments(el); });
}
function dLog(el){
  el.innerHTML = ph('전체 활동', '관리부·선생님·학부모·홈페이지에서 일어난 모든 일을 시간순으로') +
  `<div class="card">${DS.log.map(l => `<div class="row small" style="padding:8px 0;border-bottom:1px solid #F0EFF5"><span class="mut" style="width:44px">${l.at}</span><span class="tag">${esc(l.who)}</span><span>${esc(l.text)}</span></div>`).join('')}</div>`;
}

/* ═════════ 폰 화면 공통 ═════════ */
function phoneStage(side, inner){
  return `<div class="phone-stage"><div class="phone-side">${side}</div><div class="phone"><div class="screen"><div class="sb"><span>${DD.nowHM(0)}</span><span>LTE 100%</span></div>${inner}</div></div></div>`;
}
function showPush(list, go){
  const p = list.find(x => !x.seen); if (!p) return;
  const scr = $('.screen'); if (!scr) return;
  const d = document.createElement('div'); d.className = 'push'; d.innerHTML = `<i>${ACADEMY.short}</i><div><b>${esc(p.title)}</b><p>${esc(p.body)}</p></div><small>지금</small>`;
  scr.appendChild(d); p.seen = true; save();
  d.onclick = () => { d.remove(); if (go) location.hash = go; };
  setTimeout(() => d.remove(), 5000);
}
const nav = (role, cur, items) => `<div class="anav">${items.map(([k, n, ic]) => `<button class="${cur === k ? 'on' : ''}" data-go="#/${role}/${k}">${ic}${n}</button>`).join('')}</div>`;
function unseen(list){ return list.filter(x => !x.seen).length; }

/* ═════════ 학생 앱 ═════════ */
let curLec = 0, lecPos = 0;
function pStudent(sub){
  bar('student'); sub = sub || 'home';
  const myHw = DS.hw.filter(h => h.cid === FC.id);
  const items = [['home','홈',I.home],['class','내 강의실',I.play],['hw','숙제',I.book],['me','내 정보',I.user]];
  let body = '';
  if (sub === 'home') {
    const r = DS.att[K.id];
    body = `<div class="acard" style="background:linear-gradient(120deg,var(--ac),var(--ac2));color:#fff"><small style="opacity:.8">${FC.name} · ${FT.name} 선생님</small><b style="display:block;font-size:19px;margin:4px 0">${K.name}님, 오늘도 화이팅</b>
      <div class="row small" style="opacity:.9">목표 <b id="goal">${esc(DS.goal)}</b><button class="small" style="color:#fff;text-decoration:underline" id="eg">수정</button></div></div>
      <div class="acard"><h4>내 수업 시간</h4><div class="row">${FC.days.map(d => `<span class="tag ${d === DOW ? 'ac' : ''}">${DAYN[d]} ${FC.start}:00~${FC.start + FC.len}:00</span>`).join('')}</div>
        <p class="small mut" style="margin-top:8px">오늘 출결 ${r ? (r.abs ? '결석' : r.out ? '하원 ' + r.out : '등원 ' + r.in) : '미등원'}</p></div>
      <div class="acard"><h4>오늘 숙제<span class="r" data-go="#/student/hw">전체</span></h4>${myHw.slice(-3).reverse().map(h => hwRow(h)).join('')}</div>
      <div class="acard"><h4>이어서 보기<span class="r" data-go="#/student/class">강의실</span></h4><div class="row small"><b>${COURSES[0].name} 13강</b><span class="mut" style="margin-left:auto">62%</span></div><div class="bar" style="margin-top:6px"><i style="width:62%"></i></div></div>`;
  } else if (sub === 'class') {
    const lecs = ['개념 정리 — 이등변삼각형', '외심과 내심', '서술형 증명 쓰기', '주간 클리어 12주차'];
    const chaps = [['00:00', '도입'], ['02:40', '문제 1-1'], ['06:15', '문제 1-2'], ['10:30', '문제 2-1'], ['15:05', '문제 2-2'], ['19:40', '정리']];
    body = `<div class="player" data-t="player"><div class="pl" id="pl"><svg width="22" height="22" viewBox="0 0 24 24" fill="#fff"><path d="M8 5v14l11-7z"/></svg></div><div class="cap"><span>${chaps[lecPos][1]} — 자막 자동 생성</span></div><div class="pbar"><i style="width:${10 + lecPos * 16}%"></i></div></div>
      <div class="acard" style="margin-top:10px"><h4>${lecs[curLec]}<span class="r">${COURSES[0].code}</span></h4><p class="small mut" style="margin-bottom:6px">구간 인덱스 — 누르면 해당 해설로 이동 · 처음 볼 때는 앞으로 넘기기 제한</p>
      ${chaps.map(([t, n], i) => `<div class="chap ${i === lecPos ? 'on' : ''}" data-ch="${i}"><b>${t}</b>${n}</div>`).join('')}</div>
      <div class="acard"><h4>내 강의</h4>${COURSES.filter(c => c.lv === '중등').map((c, i) => `<div style="padding:8px 0;border-bottom:1px solid #F2F1F6"><div class="row small"><b>${c.name}</b><span class="mut" style="margin-left:auto">${[62, 100, 35][i]}%</span></div><div class="bar" style="margin-top:5px"><i style="width:${[62, 100, 35][i]}%"></i></div></div>`).join('')}</div>`;
  } else if (sub === 'hw') {
    body = `<div class="acard"><h4>숙제 목록</h4>${myHw.slice().reverse().map(h => hwRow(h)).join('')}</div>
      <div class="acard"><h4>이번 달 푼 문제</h4><b style="font-size:26px;color:var(--ac)">${num(K.solved + myHw.filter(h => DS.hwDone[h.id]).reduce((a, h) => a + (h.fresh ? h.cnt : 0), 0))}</b><span class="small mut"> 문항</span></div>`;
  } else {
    body = `<div class="acard"><h4>내 정보</h4>${[['이름', K.name], ['학교', K.school + ' ' + K.grade], ['반', FC.name], ['담당', FT.name + ' 선생님'], ['목표', DS.goal]].map(([a, b]) => `<div class="row small" style="padding:7px 0;border-bottom:1px solid #F2F1F6"><span class="mut">${a}</span><b style="margin-left:auto">${esc(b)}</b></div>`).join('')}</div>
      <div class="acard"><h4>알림</h4>${DS.pushS.map(p => `<div style="padding:7px 0;border-bottom:1px solid #F2F1F6"><b class="small">${esc(p.title)}</b><p class="small mut">${esc(p.body)} · ${p.at}</p></div>`).join('')}</div>`;
  }
  view.innerHTML = phoneStage(`<span class="tag ac">학생 앱</span><h2 style="margin-top:10px">학생 앱</h2><p>앱스토어·플레이스토어에 학원 이름으로 출시되는 학생 전용 앱입니다.</p><ul><li>내 수업 시간 · 오늘 숙제</li><li>숙제 체크 → 학부모 앱에 바로 반영</li><li>내 강의실 진도율 · 구간 인덱스</li><li>숙제·시험지 출제 알림</li></ul>`,
    `<div class="ah"><b>${ACADEMY.name}</b><button class="bell" data-go="#/student/me">${I.bell}${unseen(DS.pushS) ? `<i>${unseen(DS.pushS)}</i>` : ''}</button></div><div class="ab">${body}</div>${nav('student', sub, items)}`);
  $$('.hw .ck').forEach(c => c.onclick = () => { const id = c.dataset.h; DS.hwDone[id] = !DS.hwDone[id]; save(); pStudent(sub); if (DS.hwDone[id]) toast('숙제 완료 체크 · 학부모 앱에 반영됩니다', true); });
  const eg = $('#eg'); if (eg) eg.onclick = () => { const v = prompt('목표 대학·학교', DS.goal); if (v) { DS.goal = v; save(); pStudent(sub); } };
  $$('[data-ch]').forEach(c => c.onclick = () => { lecPos = +c.dataset.ch; pStudent('class'); });
  const pl = $('#pl'); if (pl) pl.onclick = () => toast('시연 화면에서는 영상이 재생되지 않습니다 · 실제 앱에서는 시청 시간이 자동 기록됩니다');
  setTimeout(() => showPush(DS.pushS, '#/student/hw'), 500);
}
function hwRow(h){ const d = DS.hwDone[h.id]; return `<div class="hw"><div class="ck ${d ? 'on' : ''}" data-h="${h.id}">${d ? '&#10003;' : ''}</div><div><b>${esc(h.book)}</b><small>${esc(h.range)} · ${h.cnt}문항 · ${h.date}</small></div></div>`; }

/* ═════════ 학부모 앱 ═════════ */
let kidSel = 0;
function pParent(sub){
  bar('parent'); sub = sub || 'home';
  const kid = kidSel ? SIB : K, kc = cls(kid.cid);
  const items = [['home','홈',I.home],['report','보고서',I.doc],['absence','결석 사유서',I.cal],['alerts','알림',I.bell]];
  let body = '';
  const r = DS.att[kid.id];
  if (sub === 'home') {
    const hws = kidSel ? [{ id:'sx', book:'자체교재 초등 연산', range:'p.20 ~ p.23', cnt:40, date:'지난 수업' }] : DS.hw.filter(h => h.cid === FC.id).slice(-3).reverse();
    body = `<div class="acard" data-t="att"><h4>오늘 등원 · 하원<span class="r">${todayStr}</span></h4><div class="tl">
        <div class="t ${r && r.in ? 'on' : ''}"><b>등원</b><small>${r && r.in ? r.in + ' · 출결 패드' : r && r.abs ? '결석 · ' + r.abs : '아직 등원 전'}</small></div>
        <div class="t ${r && r.out ? 'on' : ''}"><b>하원</b><small>${r && r.out ? r.out : '-'}</small></div></div></div>
      <div class="acard"><h4>숙제</h4>${hws.map(h => `<div class="hw"><div class="ck ${DS.hwDone[h.id] ? 'on' : ''}" style="cursor:default">${DS.hwDone[h.id] ? '&#10003;' : ''}</div><div><b>${esc(h.book)}</b><small>${esc(h.range)} · ${h.cnt}문항 ${DS.hwDone[h.id] ? '· 아이가 완료 체크' : ''}${DS.hwCheck[kid.id] && !kidSel ? ' · 선생님 확인: ' + DS.hwCheck[kid.id] : ''}</small></div></div>`).join('')}</div>
      <div class="acard"><h4>이번 달 학습</h4><div class="grid g2" style="gap:8px">${[['푼 문제', num(kid.solved) + '문항'], ['출석률', kid.att + '%'], ['숙제 이행', kid.hw + '%'], ['영상 시청', kid.vod + '%']].map(([a, b]) => `<div style="background:#F7F6FB;border-radius:10px;padding:10px"><small class="mut">${a}</small><b style="display:block;font-size:17px">${b}</b></div>`).join('')}</div></div>
      <div class="acard"><h4>담당 선생님</h4><p class="small">${kc.name} · ${tch(kc.tid).name} 선생님 · ${kc.days.map(d => DAYN[d]).join('')} ${kc.start}:00</p></div>`;
  } else if (sub === 'report') {
    const w = DS.weekly[kid.id], mo = DS.monthly[kid.id];
    body = kidSel ? `<div class="acard"><h4>주간성취도</h4><p class="small mut">초등부는 월말보고서로 안내됩니다.</p></div>` :
      `<div class="acard" data-t="weekly-card"><h4>주간성취도<span class="r">${w ? w.week : ''}</span></h4>${w ? `<div class="row" style="margin-bottom:8px">${[['개념 이해', w.und], ['숙제', w.hw], ['태도', w.att]].map(([a, b]) => `<span class="tag ${b === '상' ? 'ok' : b === '중' ? 'warn' : 'bad'}">${a} ${b}</span>`).join('')}</div><p class="small">${esc(w.note)}</p>` : '<p class="small mut">아직 도착하지 않았습니다</p>'}</div>
      <div class="acard"><h4>월말보고서<span class="r">${mo ? mo.month : ''}</span></h4>${mo ? `<div class="grid g2" style="gap:8px;margin-bottom:8px">${[['출석률', K.att + '%'], ['숙제', K.hw + '%'], ['푼 문제', num(K.solved)], ['시험', K.score + '점']].map(([a, b]) => `<div style="background:#F7F6FB;border-radius:10px;padding:8px"><small class="mut">${a}</small><b style="display:block">${b}</b></div>`).join('')}</div><p class="small">${esc(mo.note)}</p>` : ''}</div>
      <div class="acard"><h4>선생님께 댓글</h4><textarea class="inp" id="cmt" rows="3" placeholder="선생님께 남길 말씀을 적어 주세요"></textarea><button class="btn" id="cmok" style="width:100%;margin-top:8px">댓글 남기기</button></div>`;
  } else if (sub === 'absence') {
    body = `<div class="acard" data-t="absform"><h4>결석 사유서 제출</h4><p class="small mut" style="margin-bottom:8px">제출하면 관리부와 담당 선생님에게 바로 전달됩니다.</p>
      <label class="lbl">날짜</label><select class="inp" id="ad"><option>오늘</option><option>내일</option><option>이번 주 토요일</option></select>
      <label class="lbl">사유</label><select class="inp" id="ar"><option>병결</option><option>타시험 대비</option><option>개인사유</option></select>
      <label class="lbl">내용</label><textarea class="inp" id="at" rows="3">병원 진료로 결석합니다.</textarea>
      <button class="btn" id="aok" style="width:100%;margin-top:10px">제출하기</button></div>
      <div class="acard"><h4>제출 내역</h4>${DS.absForms.filter(f => f.sid === kid.id).map(f => `<div class="row small" style="padding:7px 0;border-bottom:1px solid #F2F1F6"><b>${f.date}</b>${f.reason}<span class="tag ${f.ok ? 'ok' : 'warn'}" style="margin-left:auto">${f.ok ? '학원 확인' : '확인 대기'}</span></div>`).join('') || '<p class="small mut">제출 내역이 없습니다</p>'}</div>`;
  } else {
    body = `<div class="acard"><h4>알림</h4>${DS.pushP.map(p => `<div style="padding:9px 0;border-bottom:1px solid #F2F1F6"><div class="row"><b class="small">${esc(p.title)}</b><span class="small mut" style="margin-left:auto">${p.at}</span></div><p class="small mut">${esc(p.body)}</p></div>`).join('')}</div>`;
  }
  view.innerHTML = phoneStage(`<span class="tag ac">학부모 앱</span><h2 style="margin-top:10px">학부모 앱</h2><p>엄마·아빠가 같은 계정으로 함께 쓰고, 형제·자매는 한 번 로그인으로 위쪽 탭에서 따로 봅니다.</p><ul><li>등원·하원 즉시 알림</li><li>숙제 · 선생님 숙제 확인 결과</li><li>주간성취도 · 월말보고서 · 댓글</li><li>결석 사유서 제출</li><li>앱이 없으면 카카오 알림톡으로 대체</li></ul>`,
    `<div class="ah"><b>${ACADEMY.name} 학부모</b><button class="bell" data-go="#/parent/alerts">${I.bell}${unseen(DS.pushP) ? `<i>${unseen(DS.pushP)}</i>` : ''}</button></div>
     <div class="kids">${[K, SIB].map((k, i) => `<button data-k="${i}" class="${kidSel === i ? 'on' : ''}">${k.name} · ${k.grade}</button>`).join('')}</div><div class="ab">${body}</div>${nav('parent', sub, items)}`);
  $$('[data-k]').forEach(b => b.onclick = () => { kidSel = +b.dataset.k; pParent(sub); });
  const ck = $('#cmok'); if (ck) ck.onclick = () => { const v = $('#cmt').value.trim(); if (!v) return; DS.comments.unshift({ at:'방금', who:K.name + ' 학부모', kind:'주간성취도', text:v, reply:'' }); log('학부모', `${K.name} 학부모 댓글`); save(); toast('댓글을 남겼습니다 · 선생님·원장 화면에 표시됩니다', true); pParent(sub); };
  const ab = $('#aok'); if (ab) ab.onclick = () => { DS.absForms.unshift({ id:'f' + Date.now(), sid:kid.id, date:$('#ad').value, reason:$('#ar').value, text:$('#at').value, ok:false }); log('학부모', `${kid.name} 결석 사유서 제출`); save(); toast('결석 사유서를 제출했습니다 · 관리자 출결 화면에 바로 표시됩니다', true); pParent(sub); };
  setTimeout(() => showPush(DS.pushP, '#/parent/alerts'), 500);
}

/* ═════════ 출결 패드 ═════════ */
let padNum = '', padMode = '자동';
function pPad(){
  bar('pad');
  view.innerHTML = `<div class="pad-wrap"><div class="pad" data-t="pad"><h2>${ACADEMY.name} 출결</h2><p>학생 또는 학부모 휴대폰 번호 뒤 4자리를 눌러 주세요</p>
    <div class="disp">${[0,1,2,3].map(i => `<span>${padNum[i] || ''}</span>`).join('')}</div>
    <div class="keys">${[1,2,3,4,5,6,7,8,9].map(n => `<button data-n="${n}">${n}</button>`).join('')}<button class="del" data-n="del">지우기</button><button data-n="0">0</button><button class="go" data-n="go">입력</button></div>
    <p class="small mut" style="margin-top:14px">시연용 번호: <b>1234</b> (김민준 학생 학부모) · 1관·2관 학생과 조교 모두 같은 패드에서 체크</p></div></div>`;
  $$('[data-n]').forEach(b => b.onclick = () => { const n = b.dataset.n;
    if (n === 'del') padNum = padNum.slice(0, -1); else if (n === 'go') return padGo(); else if (padNum.length < 4) padNum += n; pPad(); });
}
function padGo(){
  if (padNum.length < 4) { toast('4자리를 모두 눌러 주세요'); return; }
  const hits = active().filter(s => (s.pphone || '').endsWith(padNum) || (s.phone || '').endsWith(padNum));
  if (!hits.length) { toast('일치하는 학생이 없습니다'); padNum = ''; pPad(); return; }
  const m = modal('이 학생이 맞나요?', hits.slice(0, 3).map((s, i) => `<button class="card" data-s="${s.id}" style="width:100%;text-align:left;margin-bottom:8px;display:flex;gap:10px;align-items:center"><b style="font-size:17px">${s.name}</b><span class="mut">${bname(s.b)} ${cls(s.cid).name}</span><span style="margin-left:auto">${attTag(s)}</span></button>`).join(''), `<button class="btn sub" data-x>다시 입력</button>`);
  $$('[data-s]', m).forEach(b => b.onclick = () => { const s = stu(b.dataset.s), r = DS.att[s.id], t = DD.nowHM(0);
    if (!r || r.abs) { DS.att[s.id] = { in:t }; if (s.pphone === K.pphone) pushParent('등원 알림', `${s.name} 학생이 ${t}에 등원했습니다.`); log('출결 패드', `${s.name} 등원`); closeModal(); padDone(s, '등원', t); }
    else if (!r.out) { r.out = t; if (s.pphone === K.pphone) pushParent('하원 알림', `${s.name} 학생이 ${t}에 하원했습니다.`); log('출결 패드', `${s.name} 하원`); closeModal(); padDone(s, '하원', t); }
    else { closeModal(); toast('이미 하원 처리된 학생입니다'); }
    save(); padNum = ''; });
}
function padDone(s, k, t){
  modal(`${k} 완료`, `<div style="text-align:center;padding:10px"><b style="font-size:26px">${s.name}</b><p class="mut" style="margin:6px 0 14px">${t} ${k} 처리되었습니다</p><span class="tag ok">학부모 앱 알림 전송</span> <span class="tag">앱 미수신 시 카카오 알림톡</span></div>`,
    `<button class="btn sub" data-x>닫기</button><button class="btn" id="tp">학부모 앱에서 확인</button>`);
  $('#tp').onclick = () => { closeModal(); kidSel = 0; location.hash = '#/parent/home'; };
  pPad();
}

/* ═════════ 시연 가이드 ═════════ */
const STEPS = [
  ['베이직','#/site','.hero','학원 홈페이지','학원 로고·색상·문구에 맞춘 반응형 홈페이지입니다. 휴대폰·태블릿·PC 어디서나 보기 좋게 맞춰집니다.'],
  ['베이직','#/site','#cur','커리큘럼 · 강사진','학년별 커리큘럼과 강사진을 관리자 화면에서 직접 고칠 수 있습니다.'],
  ['베이직','#/site','#consult-form','상담 신청 접수','이름을 넣고 직접 신청해 보세요. 접수되면 관리부 앱으로 알림이 가고, 학생 명단에 상담생으로 자동 등록됩니다.'],
  ['스탠다드','#/admin/roster?st=상담생','[data-t=roster-table]','학생 명단 — 상담생','방금 홈페이지에서 들어온 상담 신청이 여기 있습니다. 행을 누르고 반을 고르면 바로 입학 처리됩니다.'],
  ['스탠다드','#/admin/roster','[data-t=roster-filter]','재원생 1,000명 한 명단','관·학년·담당 선생님·검색으로 바로 좁혀 봅니다. 선생님·관리자·원장·앱이 모두 이 하나의 명단을 함께 씁니다.'],
  ['스탠다드','#/admin/signup','[data-t=signup]','회원가입 → 가입 승인','학생·학부모가 카카오·네이버·휴대폰 인증으로 직접 가입하면 관리부가 반만 골라 승인합니다. 학부모 계정은 자동 생성됩니다.'],
  ['스탠다드','#/admin/videos','[data-t=videos]','영상강의 관리','강의 코드로 학년·반에 자동 배정하고, 학생별 시청률과 구간 인덱스까지 관리합니다.'],
  ['스탠다드','#/student/home','.phone','학생 앱','학원 이름으로 스토어에 출시되는 학생 앱입니다. 내 수업 시간과 오늘 숙제가 첫 화면에 나옵니다.'],
  ['스탠다드','#/student/class','[data-t=player]','강의 플레이어','문제 번호별 구간 인덱스로 필요한 해설로 바로 이동합니다. 처음 볼 때는 앞으로 넘기기가 막혀 실제 시청 시간이 기록됩니다.'],
  ['프로','#/pad','[data-t=pad]','출결 패드','학원 입구 태블릿에 1234를 누르고 [입력] → 이름 확인을 눌러 보세요. 등원 즉시 학부모 앱으로 알림이 갑니다.'],
  ['프로','#/parent/home','[data-t=att]','학부모 앱 — 등원 알림','출결 패드에서 체크한 등원 시간이 바로 보입니다. 앱이 없는 학부모는 카카오 알림톡으로 받습니다.'],
  ['프로','#/admin/att','[data-t=att-list]','관리부 출결','오늘 수업 학생만, 미등원 학생부터 보여 줍니다. 휴대폰이 없는 학생은 수동 등원도 가능합니다.'],
  ['프로','#/admin/home','[data-t=week]','관리부 첫 화면 달력','상담·회의·설명회 일정을 관별 색으로 구분해 한 주를 한눈에 봅니다.'],
  ['프로','#/admin/tt','[data-t=tt]','반별 시간표','선생님별 색으로 구분된 시간표입니다. 반을 누르면 진도·교재·지난 숙제와 숙제 체크 화면이 열립니다.'],
  ['프로','#/teacher/today','[data-t=todo]','선생님 화면','로그인하면 오늘 할 일(주간성취도·숙제·월말보고서·점수 입력)이 자동으로 뜹니다.'],
  ['프로','#/teacher/hw','[data-t=hw-form]','숙제 입력','교재와 쪽 범위만 고르면 문제 수가 자동 계산됩니다. [숙제·진도 등록]을 눌러 보세요.'],
  ['프로','#/student/hw','.phone','학생 앱 숙제','선생님이 등록한 숙제가 학생 앱에 바로 보입니다. 체크하면 학부모 앱에도 반영됩니다.'],
  ['프로','#/teacher/weekly','[data-t=weekly]','주간성취도','반 학생을 한 화면에서 평가하고 제출하면 학부모 앱으로 바로 전달됩니다.'],
  ['프로','#/parent/report','[data-t=weekly-card]','학부모 앱 보고서','주간성취도와 월말보고서를 앱에서 보고, 선생님께 댓글도 남길 수 있습니다.'],
  ['프로','#/parent/absence','[data-t=absform]','결석 사유서','학부모가 앱에서 제출하면 관리부 출결 화면과 담당 선생님에게 바로 올라갑니다.'],
  ['프로','#/admin/send','[data-t=send-form]','학부모 발송','공지·안내문을 보내면 앱 설치 학부모는 앱 알림, 나머지는 카카오 알림톡으로 자동으로 나뉩니다.'],
  ['프로','#/admin/close','[data-t=close-form]','관리부 마감','상담·결석·신규 학생이 일일 업무보고에 자동으로 채워집니다. 마감하면 원장에게 보고되고 숙제 알림이 예약됩니다.'],
  ['하이퍼','#/teacher/hcs','[data-t=hcs-form]','문제은행 출제','단원·난이도·문항 수만 고르면 학원 양식 시험지가 만들어지고, 숙제로 바로 출제됩니다.'],
  ['하이퍼','#/director/today','[data-t=dir-kpi]','원장 화면','관리부와 선생님의 업무가 보고 형태로 모입니다. 숙제를 입력하지 않은 반은 빨간불로 표시됩니다.'],
  ['하이퍼','#/director/branch','[data-t=branch]','여러 관 통합','1관·2관을 같은 기준으로 비교합니다. 관이 늘어나도 하나의 시스템으로 운영됩니다.'],
  ['하이퍼','#/director/comments','[data-t=comments]','학부모 댓글','주간성취도·월말보고서·결석 사유서별로 학부모 댓글을 모아 보고 바로 답글을 남깁니다.'],
  ['하이퍼','#/admin/ta','[data-t=ta]','조교 출퇴근 · 정산','조교도 출결 패드로 출퇴근을 찍고, 시급별 15분 단위로 월급이 자동 정산됩니다.'],
  ['하이퍼','#/admin/bill','[data-t=bill]','수납 관리','청구·납부·미납을 학생 명단과 연동해 관리하고 미납 안내를 한 번에 보냅니다.']
];
const Tour = {
  on:false, i:0,
  start(i){ this.on = true; this.i = i || 0; this.show(); },
  startTier(t){ this.start(STEPS.findIndex(s => s[0] === t)); },
  stop(){ this.on = false; $('#tour-spot')?.remove(); $('#tour-box')?.remove(); },
  show(){
    const s = STEPS[this.i]; closeModal();
    const want = s[1];
    const before = location.hash; location.hash = want;
    if (location.hash === before) route();
    setTimeout(() => this.place(), 350);
  },
  place(){
    if (!this.on) return;
    const s = STEPS[this.i]; const el = document.querySelector(s[2]);
    let spot = $('#tour-spot'), box = $('#tour-box');
    if (!spot) { spot = document.createElement('div'); spot.id = 'tour-spot'; document.body.appendChild(spot); }
    if (!box) { box = document.createElement('div'); box.id = 'tour-box'; document.body.appendChild(box); }
    box.innerHTML = `<div class="st"><span class="tag ac">${s[0]}</span><small>${this.i + 1} / ${STEPS.length}</small></div><b>${s[3]}</b><p>${s[4]}</p>
      <div class="prog"><i style="width:${(this.i + 1) / STEPS.length * 100}%"></i></div>
      <div class="tb"><button class="btn sm ghost x" id="tx">닫기</button>${this.i ? '<button class="btn sm sub" id="tpv">이전</button>' : ''}<button class="btn sm" id="tnx">${this.i === STEPS.length - 1 ? '시연 마치기' : '다음'}</button></div>`;
    $('#tx').onclick = () => this.stop(); const pv = $('#tpv'); if (pv) pv.onclick = () => { this.i--; this.show(); };
    $('#tnx').onclick = () => { if (this.i === STEPS.length - 1) { this.stop(); location.hash = '#/hub'; toast('시연을 마쳤습니다', true); } else { this.i++; this.show(); } };
    if (!el) { spot.style.cssText = 'opacity:0'; box.style.top = '80px'; box.style.left = (innerWidth - 360) / 2 + 'px'; return; }
    el.scrollIntoView({ block:'center', behavior:'instant' });
    requestAnimationFrame(() => {
      const r = el.getBoundingClientRect(), p = 6;
      const top = Math.max(52, r.top - p), h = Math.min(r.bottom + p, innerHeight - 6) - top;
      spot.style.cssText = `opacity:1;top:${top}px;left:${r.left - p}px;width:${r.width + p * 2}px;height:${h}px`;
      const bw = Math.min(340, innerWidth - 24), bh = box.offsetHeight || 200;
      let bx, by;
      if (r.right + bw + 24 < innerWidth) { bx = r.right + 16; by = Math.min(Math.max(60, r.top), innerHeight - bh - 12); }
      else if (r.left - bw - 24 > 0) { bx = r.left - bw - 16; by = Math.min(Math.max(60, r.top), innerHeight - bh - 12); }
      else { bx = Math.max(12, Math.min(r.left, innerWidth - bw - 12)); by = top + h + 12 + bh < innerHeight ? top + h + 12 : Math.max(60, top - bh - 12); if (by < 60 || by + bh > innerHeight) by = innerHeight - bh - 12; }
      box.style.left = bx + 'px'; box.style.top = by + 'px';
    });
  }
};
addEventListener('resize', () => Tour.on && Tour.place());
addEventListener('orientationchange', () => setTimeout(() => Tour.on && Tour.place(), 350));

/* ───── 라우터 ───── */
function route(){
  const h = location.hash.replace(/^#\/?/, '').split('?')[0];
  const [role, sub] = h.split('/');
  view.style.paddingTop = '';
  if (!authed()) { Tour.stop(); return pLogin(); }
  closeModal(); scrollTo(0, 0);
  if (role === 'login-role') { toast('홈페이지 로그인 시 역할(학생·학부모·선생님·관리자)에 맞는 화면으로 이동합니다'); location.hash = '#/hub'; return; }
  ({ site:pSite, director:pDirector, admin:pAdmin, teacher:pTeacher, student:pStudent, parent:pParent, pad:pPad }[role] || pHub)(sub);
}
addEventListener('hashchange', () => { route(); if (Tour.on) setTimeout(() => Tour.place(), 300); });
document.body.dataset.theme = localStorage.getItem('demoTheme') || '';
if (!location.hash || location.hash === '#/login') location.hash = authed() ? '#/hub' : '#/login';
route();
})();
