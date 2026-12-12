/* ═══════════════════════════════════════════════════════════
   앱 설치 · 알림 현황 (관리자 페이지 · 원장 페이지 공용) — 2026.12.05
   - 선생님 · 관리부(원장 포함) · 조교 · 학생 · 학부모 모두 한 화면에서
     정식 앱(앱스토어·플레이스토어)을 깔았는지, 알림을 켰는지 확인
   - 기록 위치
       · 앱 설치: appStatus/{uid} — 앱으로 로그인하거나 앱을 열 때 기록 (login.html · app-mark.js)
           native 값이 있으면 정식 앱, installed만 있으면 예전 홈 화면 앱(바로가기)
       · 학생 알림: students/{uid}.fcmToken (빈 값 '' = 본인이 끔)
       · 학부모 알림: parents/{uid}.fcmToken (빈 값 '' = 본인이 끔)
       · 선생님 · 관리부 · 조교 알림: appStatus/{uid}.pushOn (휴대폰 알림 허용 여부)
   - 평촌관 · 산본관 구분, 「공통」 계정은 양쪽에 모두 보임
   - (2026.12.12) 「학부모 알림 받는 방법」 묶음 추가 — 예전 학부모 발송 탭의 「받는 방법 설정」을 여기로 합침
       학생마다 학부모 알림이 앱으로 가는지 · 카톡으로 가는지 · 안 가는지 (학부모 발송 parentmsg.js 의 pmRoute 와 같은 기준)
       updateDoc · doc 을 넘기면 「보내지 않음」으로 바꿀 수 있음 (students.msgMode)
   - 사용: SWCAppBoard.mount(상자, { db, collection, getDocs, branch, doc, updateDoc })
   ═══════════════════════════════════════════════════════════ */
(function () {
  const CSS = `
.asb { font-size:13.5px; color:var(--off-white, #1E1838); word-break:keep-all; overflow-wrap:break-word; }
.asb-bar { display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin-bottom:10px; }
.asb-bar .sp { flex:1 1 auto; }
.asb-pill { padding:7px 13px; border-radius:99px; border:1px solid rgba(30,24,56,0.14); background:#fff; font-size:12.5px; font-weight:600; font-family:inherit; color:#6B6580; cursor:pointer; white-space:nowrap; }
.asb-pill.on { border-color:#5B3FA6; background:#5B3FA6; color:#fff; }
.asb-pill b { font-weight:800; margin-left:3px; }
.asb-q { flex:1 1 150px; min-width:0; max-width:240px; padding:8px 12px; border-radius:10px; border:1px solid rgba(30,24,56,0.14); font-size:13px; font-family:inherit; background:#fff; color:inherit; outline:none; }
.asb-btn { padding:7px 12px; border-radius:9px; border:1px solid rgba(30,24,56,0.14); background:#fff; font-size:12.5px; font-weight:600; font-family:inherit; color:inherit; cursor:pointer; white-space:nowrap; }
.asb-btn:hover { border-color:#5B3FA6; color:#5B3FA6; }
.asb-sum { display:grid; grid-template-columns:repeat(auto-fill, minmax(170px, 1fr)); gap:8px; margin:6px 0 14px; }
.asb-card { border:1px solid rgba(30,24,56,0.1); border-radius:12px; padding:11px 13px; background:#fff; cursor:pointer; }
.asb-card.on { border-color:#5B3FA6; box-shadow:0 0 0 2px rgba(91,63,166,0.15); }
.asb-card .h { font-weight:800; font-size:13.5px; margin-bottom:6px; display:flex; justify-content:space-between; gap:6px; }
.asb-card .h span { color:#8A84A0; font-weight:600; font-size:12px; }
.asb-card .l { display:flex; align-items:center; gap:8px; font-size:12px; color:#6B6580; margin-top:4px; }
.asb-card .l b { min-width:64px; text-align:right; color:#1E1838; font-size:12.5px; white-space:nowrap; }
.asb-meter { flex:1; height:6px; border-radius:99px; background:rgba(30,24,56,0.08); overflow:hidden; }
.asb-meter i { display:block; height:100%; border-radius:99px; background:#5B3FA6; }
.asb-meter i.y { background:#E0A800; }
.asb-gh { margin:16px 0 8px; font-size:13px; font-weight:800; color:#5B3FA6; display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
.asb-gh span { font-weight:600; color:#8A84A0; font-size:12px; }
.asb-row { display:flex; align-items:center; gap:8px 10px; flex-wrap:wrap; padding:9px 12px; border:1px solid rgba(30,24,56,0.08); border-radius:10px; margin-bottom:6px; background:#fff; }
.asb-row .nm { flex:1 1 150px; min-width:0; }
.asb-row .nm b { font-weight:700; }
.asb-row .nm small { display:block; font-size:11.5px; color:#8A84A0; margin-top:1px; }
.asb-row .ck { display:flex; gap:5px; flex-wrap:wrap; align-items:center; }
.asb-row .ls { font-size:11.5px; color:#8A84A0; white-space:nowrap; }
.asb-br { display:inline-block; font-size:10.5px; font-weight:700; padding:1px 7px; border-radius:6px; margin-right:5px; background:rgba(91,63,166,0.1); color:#5B3FA6; vertical-align:1px; }
.asb-br.sb { background:rgba(224,168,0,0.15); color:#8A6400; }
.asb-br.cm { background:rgba(30,24,56,0.06); color:#6B6580; }
.asb-chip { display:inline-block; font-size:11.5px; font-weight:700; padding:3px 9px; border-radius:7px; white-space:nowrap; }
.asb-chip.ok { color:#2E9E5B; background:rgba(46,158,91,0.1); }
.asb-chip.warn { color:#C26A0F; background:rgba(217,123,26,0.1); }
.asb-chip.bad { color:#D64545; background:rgba(214,69,69,0.08); }
.asb-chip.mute { color:#8A84A0; background:rgba(30,24,56,0.05); }
.asb-chip.kk { color:#3A1D1D; background:#FEE500; }
.asb-sel { padding:5px 8px; border-radius:7px; border:1px solid rgba(30,24,56,0.14); font-size:12px; font-family:inherit; background:#fff; color:inherit; }
.asb-note { font-size:11.5px; color:#8A84A0; line-height:1.7; margin-top:12px; }
.asb-empty { color:#8A84A0; font-size:13px; padding:14px 2px; }
@media (max-width:640px) {
  .asb-sum { grid-template-columns:1fr 1fr; }
  .asb-card .l b { min-width:52px; }
  .asb-row .ls { flex-basis:100%; }
}`;

  const GROUPS = [
    ['teacher', '선생님'],
    ['office', '관리부 · 원장'],
    ['ta', '조교'],
    ['student', '학생'],
    ['parent', '학부모'],
    ['route', '학부모 알림 받는 방법'],
  ];
  const GL = Object.fromEntries(GROUPS);
  const GRADE_ORD = ['초1', '초2', '초3', '초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3', 'N수'];
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ko = (a, b) => String(a || '').localeCompare(String(b || ''), 'ko');
  const gIdx = (g) => { const i = GRADE_ORD.indexOf(String(g || '').trim()); return i < 0 ? 99 : i; };
  const brIdx = (b) => (b === '평촌관' ? 0 : b === '산본관' ? 1 : 2);
  const tsDate = (v) => (v && v.toDate ? v.toDate() : v && v.seconds ? new Date(v.seconds * 1000) : typeof v === 'string' ? new Date(v) : null);
  const when = (d) => {
    if (!d || isNaN(d)) return '';
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  const normBranch = (b) => { const s = String(b || ''); return s.includes('산본') ? '산본관' : s.includes('평촌') ? '평촌관' : '공통'; };
  const platName = (a) => {
    const n = String((a && a.native) || '');
    if (n === 'ios') return '아이폰';
    if (n === 'android') return '안드로이드';
    return (a && a.platform) || '';
  };
  // 휴대폰 알림 상태: on 켜짐 / off 꺼짐(본인이 끄거나 허용 안 함) / none 아직 안 켬
  const fmtPhone = (d) => (d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : d);
  const tokenState = (v) => (v ? 'on' : v === '' ? 'off' : 'none');
  const pushOnState = (v) => (v === true ? 'on' : v === false ? 'off' : 'none');

  const B = { F: null, box: null, data: null, branch: '', group: 'all', filter: 'all', q: '', loading: false };

  function injectCss() {
    if (document.getElementById('asb-css')) return;
    const s = document.createElement('style'); s.id = 'asb-css'; s.textContent = CSS; document.head.appendChild(s);
  }

  async function load() {
    const F = B.F;
    const get = (name) => F.getDocs(F.collection(F.db, name));
    const [ad, te, st, pa, as] = await Promise.all([get('admins'), get('teachers'), get('students'), get('parents'), get('appStatus')]);
    const app = {}; as.forEach((d) => { app[d.id] = d.data(); });
    const people = [];
    const install = (uid) => {
      const a = app[uid];
      if (!a) return { kind: 'none' };
      if (a.native) return { kind: 'native', plat: platName(a), at: tsDate(a.lastSeen) };
      if (a.installed) return { kind: 'pwa', plat: platName(a), at: tsDate(a.lastSeen) };
      return { kind: 'none', at: tsDate(a.lastSeen) };
    };
    ad.forEach((d) => {
      const a = d.data();
      if (a.active === false || a.disabled) return;
      people.push({ uid: d.id, g: 'office', name: a.name || String(a.email || '').split('@')[0], branch: normBranch(a.branch),
        sub: a.role === 'office' ? '관리부' : '원장', push: pushOnState(app[d.id] && app[d.id].pushOn), ins: install(d.id) });
    });
    te.forEach((d) => {
      const t = d.data();
      if (t.active === false || t.disabled) return;
      const ta = t.role === 'ta';
      people.push({ uid: d.id, g: ta ? 'ta' : 'teacher', name: t.name || '', branch: normBranch(t.branch),
        sub: ta ? '조교' : [t.subject, t.grades].filter(Boolean).join(' · '), push: pushOnState(app[d.id] && app[d.id].pushOn), ins: install(d.id) });
    });
    const stu = {};
    st.forEach((d) => {
      const s = { id: d.id, ...d.data() };
      if (s.status === '퇴원') return;
      stu[d.id] = s;
      people.push({ uid: d.id, g: 'student', name: s.name || '', branch: normBranch(s.branch), grade: s.grade || '',
        sub: [s.grade, s.classGroup].filter(Boolean).join(' · '), push: tokenState(s.fcmToken), ins: install(d.id) });
    });
    const hasParent = new Set();
    pa.forEach((d) => {
      const p = d.data();
      const s = stu[p.studentId];
      if (!s) return;   // 퇴원생·없는 학생의 학부모는 빼기
      hasParent.add(s.id);
      people.push({ uid: d.id, g: 'parent', name: (s.name || p.studentName || '') + ' 학부모', branch: normBranch(s.branch), grade: s.grade || '',
        sub: [s.grade, s.classGroup].filter(Boolean).join(' · '), push: tokenState(p.fcmToken), ins: install(d.id) });
    });
    const noParent = Object.values(stu).filter((s) => !hasParent.has(s.id));
    // (2026.12.12) 학생마다 학부모 알림 받는 방법 — 앱 → 카톡 순서, 앱 알림을 꺼 둔 분은 카톡으로 돌리지 않음
    const par = {}; pa.forEach((d) => { par[d.id] = d.data(); });
    const hasTok = (x) => !!(x && ((typeof x.fcmToken === 'string' && x.fcmToken) || (Array.isArray(x.fcmTokens) && x.fcmTokens.some(Boolean))));
    const digits = (v) => String(v || '').replace(/[^0-9]/g, '');
    Object.values(stu).forEach((s) => {
      const ids = new Set([s.parentUid, ...(Array.isArray(s.parentUids) ? s.parentUids : [])].filter(Boolean));
      const mine = Object.keys(par).filter((id) => ids.has(id) || par[id].studentId === s.id).map((id) => par[id]);
      const phone = digits(s.parentPhone);
      let r;
      if ((s.msgMode || 'auto') === 'none') r = { ch: 'skip', why: '보내지 않음' };
      else if ((typeof s.parentFcmToken === 'string' && s.parentFcmToken) || mine.some(hasTok)) r = { ch: 'app' };
      else if (mine.some((x) => x.fcmToken === '')) r = { ch: 'skip', why: '앱 알림 꺼 둠' };
      else r = phone.length >= 10 ? { ch: 'kakao' } : { ch: 'skip', why: '학부모 번호 없음' };
      people.push({ uid: 'r_' + s.id, sid: s.id, g: 'route', name: (s.name || '') + ' 학부모', branch: normBranch(s.branch), grade: s.grade || '',
        sub: [s.grade, s.classGroup, phone ? fmtPhone(phone) : ''].filter(Boolean).join(' · '), route: r, mode: s.msgMode || 'auto',
        push: r.ch === 'app' ? 'on' : 'none', ins: { kind: r.ch === 'app' ? 'native' : 'none' } });
    });
    B.data = { people, noParent, at: new Date() };
  }

  function inBranch(p) { return !B.branch || p.branch === B.branch || p.branch === '공통'; }
  function matchFilter(p) {
    if (p.g === 'route') {
      if (B.filter === 'kakao') return p.route.ch === 'kakao';
      if (B.filter === 'none') return p.route.ch === 'skip';
      if (B.filter === 'noapp' || B.filter === 'nopush') return p.route.ch !== 'app';
      if (B.filter === 'pwa') return false;
      return true;
    }
    if (B.filter === 'kakao' || B.filter === 'none') return false;
    if (B.filter === 'noapp') return p.ins.kind !== 'native';
    if (B.filter === 'nopush') return p.push !== 'on';
    if (B.filter === 'pwa') return p.ins.kind === 'pwa';
    return true;
  }
  function matchQ(p) { const q = B.q.trim(); return !q || String(p.name).includes(q) || String(p.sub).includes(q); }

  function insChip(i) {
    if (i.kind === 'native') return `<span class="asb-chip ok">앱 설치${i.plat ? ' · ' + esc(i.plat) : ''}</span>`;
    if (i.kind === 'pwa') return `<span class="asb-chip warn">홈 화면 바로가기${i.plat ? ' · ' + esc(i.plat) : ''}</span>`;
    return '<span class="asb-chip bad">앱 미설치</span>';
  }
  function pushChip(p) {
    if (p.push === 'on') return '<span class="asb-chip ok">알림 켜짐</span>';
    if (p.push === 'off') return '<span class="asb-chip warn">알림 꺼짐</span>';
    return '<span class="asb-chip mute">알림 안 켬</span>';
  }
  function routeChip(p) {
    const r = p.route;
    if (r.ch === 'app') return '<span class="asb-chip ok">앱 알림으로 받음</span>';
    if (r.ch === 'kakao') return '<span class="asb-chip kk">카톡으로 받음</span>';
    return `<span class="asb-chip bad">안 받음 · ${esc(r.why || '')}</span>`;
  }
  function routeSel(p) {
    if (!(B.F && B.F.updateDoc && B.F.doc)) return '';
    return `<select class="asb-sel" onchange="SWCAppBoard.setMode('${p.sid}', this.value)">
      <option value="auto" ${p.mode !== 'none' ? 'selected' : ''}>자동 (앱 → 카톡)</option>
      <option value="none" ${p.mode === 'none' ? 'selected' : ''}>보내지 않음</option></select>`;
  }
  const brTag = (b) => `<span class="asb-br ${b === '산본관' ? 'sb' : b === '공통' ? 'cm' : ''}">${esc(b)}</span>`;

  function render() {
    const box = B.box; if (!box) return;
    if (!B.data) { box.innerHTML = '<div class="asb-empty">불러오는 중...</div>'; return; }
    const all = B.data.people.filter(inBranch);
    const pct = (n, t) => (t ? Math.round((n / t) * 100) : 0);
    const cards = GROUPS.map(([g, label]) => {
      const list = all.filter((p) => p.g === g);
      if (!list.length) return '';
      const nApp = list.filter((p) => p.ins.kind === 'native').length;
      const nPush = list.filter((p) => p.push === 'on').length;
      if (g === 'route') {
        const nK = list.filter((p) => p.route.ch === 'kakao').length;
        return `<div class="asb-card ${B.group === g ? 'on' : ''}" onclick="SWCAppBoard.set('group','${B.group === g ? 'all' : g}')">
        <div class="h">${esc(label)}<span>${list.length}명</span></div>
        <div class="l">앱<div class="asb-meter"><i style="width:${pct(nApp, list.length)}%"></i></div><b>${nApp} / ${list.length}</b></div>
        <div class="l">카톡<div class="asb-meter"><i class="y" style="width:${pct(nK, list.length)}%"></i></div><b>${nK} / ${list.length}</b></div>
      </div>`;
      }
      return `<div class="asb-card ${B.group === g ? 'on' : ''}" onclick="SWCAppBoard.set('group','${B.group === g ? 'all' : g}')">
        <div class="h">${esc(label)}<span>${list.length}명</span></div>
        <div class="l">앱<div class="asb-meter"><i style="width:${pct(nApp, list.length)}%"></i></div><b>${nApp} / ${list.length}</b></div>
        <div class="l">알림<div class="asb-meter"><i class="y" style="width:${pct(nPush, list.length)}%"></i></div><b>${nPush} / ${list.length}</b></div>
      </div>`;
    }).join('');

    const shown = all.filter((p) => (B.group === 'all' ? p.g !== 'route' : p.g === B.group) && matchFilter(p) && matchQ(p));
    const pill = (k, v, label, n) => `<button type="button" class="asb-pill ${B[k] === v ? 'on' : ''}" onclick="SWCAppBoard.set('${k}','${v}')">${label}${n != null ? `<b>${n}</b>` : ''}</button>`;
    const base = all.filter((p) => (B.group === 'all' ? p.g !== 'route' : p.g === B.group));
    const cnt = (f) => base.filter(f).length;

    let rows = '';
    GROUPS.forEach(([g, label]) => {
      const list = shown.filter((p) => p.g === g)
        .sort((a, b) => brIdx(a.branch) - brIdx(b.branch) || gIdx(a.grade) - gIdx(b.grade) || ko(a.name, b.name));
      if (!list.length) return;
      rows += `<div class="asb-gh">${esc(label)} <span>${list.length}명</span></div>` + list.map((p) => {
        const at = p.ins.at;
        return `<div class="asb-row">
          <div class="nm">${brTag(p.branch)}<b>${esc(p.name)}</b>${p.sub ? `<small>${esc(p.sub)}</small>` : ''}</div>
          <div class="ck">${p.g === 'route' ? routeChip(p) + routeSel(p) : insChip(p.ins) + pushChip(p)}</div>
          <div class="ls">${p.g !== 'route' && at ? '최근 접속 ' + esc(when(at)) : ''}</div>
        </div>`;
      }).join('');
    });
    if (!rows) rows = '<div class="asb-empty">조건에 맞는 사람이 없어요.</div>';

    const np = B.data.noParent.filter((s) => !B.branch || normBranch(s.branch) === B.branch);
    const npLine = (B.group === 'all' || B.group === 'parent') && np.length
      ? `<div class="asb-note">학부모 계정이 아직 없는 학생 ${np.length}명: ${np.slice(0, 40).map((s) => esc(s.name)).join(', ')}${np.length > 40 ? ' 외' : ''}</div>` : '';

    box.innerHTML = `<div class="asb">
      <div class="asb-bar">
        ${pill('branch', '', '전체 관')}${pill('branch', '평촌관', '평촌관')}${pill('branch', '산본관', '산본관')}
        <span class="sp"></span>
        <button type="button" class="asb-btn" onclick="SWCAppBoard.copy()">보이는 명단 복사</button>
        <button type="button" class="asb-btn" onclick="SWCAppBoard.reload()">↻ 새로고침</button>
      </div>
      <div class="asb-sum">${cards}</div>
      <div class="asb-bar">
        ${pill('group', 'all', '모두')}${GROUPS.map(([g, l]) => pill('group', g, l)).join('')}
      </div>
      <div class="asb-bar">
        ${pill('filter', 'all', '전체', base.length)}${pill('filter', 'noapp', '앱 미설치', cnt((p) => p.ins.kind !== 'native'))}${pill('filter', 'nopush', '알림 안 켬', cnt((p) => p.push !== 'on'))}${pill('filter', 'pwa', '예전 바로가기만', cnt((p) => p.g !== 'route' && p.ins.kind === 'pwa'))}${B.group === 'route' ? pill('filter', 'kakao', '카톡으로 받음', cnt((p) => p.route.ch === 'kakao')) + pill('filter', 'none', '알림 안 감', cnt((p) => p.route.ch === 'skip')) : ''}
        <input class="asb-q" id="asbQ" placeholder="이름 · 학년 · 반 검색" value="${esc(B.q)}" oninput="SWCAppBoard.search(this.value)">
      </div>
      <div id="asbRows">${rows}</div>
      ${npLine}
      <div class="asb-note">
        · <b>앱 설치</b>: 앱스토어 · 플레이스토어 정식 앱으로 로그인했거나 앱을 연 사람 (앱을 열 때마다 최근 접속이 바뀌어요)<br>
        · <b>홈 화면 바로가기</b>: 예전 방식(홈 화면에 추가한 아이콘)으로만 들어온 사람 → 정식 앱으로 바꾸도록 안내해 주세요<br>
        · <b>학부모 알림 받는 방법</b>: 학부모 앱 알림이 켜져 있으면 앱으로, 앱이 없으면 학생 정보의 학부모 번호로 카톡이 가요. 앱 알림을 꺼 둔 분께는 카톡도 보내지 않아요. 숙제 · 월말보고서 · 공지는 카톡 없이 앱으로만 가요<br>
        · <b>알림</b>: 학생 · 학부모는 앱에서 「알림 켜기」를 누른 경우, 선생님 · 관리부 · 조교는 휴대폰에서 알림을 허용한 경우 켜짐으로 나와요<br>
        · 불러온 시각 ${esc(when(B.data.at))}
      </div>
    </div>`;
  }

  async function reload() {
    if (B.loading) return;
    B.loading = true; B.data = null; render();
    try { await load(); }
    catch (e) { if (B.box) B.box.innerHTML = `<div class="asb-empty" style="color:#D64545;">불러오지 못했어요: ${esc(e.message || e)}</div>`; B.loading = false; return; }
    B.loading = false; render();
  }

  let qTimer = null;
  window.SWCAppBoard = {
    // opts: { db, collection, getDocs, branch }
    mount(box, opts) {
      injectCss();
      B.box = box; B.F = opts;
      if (opts && typeof opts.branch === 'string') B.branch = opts.branch;
      if (B.data) render(); else reload();
    },
    reload,
    set(k, v) { B[k] = v; if (k === 'group' && v !== 'route' && (B.filter === 'kakao' || B.filter === 'none')) B.filter = 'all'; render(); },
    async setMode(sid, mode) {
      try {
        await B.F.updateDoc(B.F.doc(B.F.db, 'students', sid), { msgMode: mode, msgPhone: '' });
        await reload();
      } catch (e) { alert('저장하지 못했어요: ' + (e.message || e)); }
    },
    search(v) {
      B.q = v; clearTimeout(qTimer);
      qTimer = setTimeout(() => { render(); const q = document.getElementById('asbQ'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }, 250);
    },
    async copy() {
      if (!B.data) return;
      const list = B.data.people.filter((p) => inBranch(p) && (B.group === 'all' ? p.g !== 'route' : p.g === B.group) && matchFilter(p) && matchQ(p));
      const txt = list.map((p) => `${p.branch} ${p.name}${p.sub ? ' (' + p.sub + ')' : ''}`).join('\n');
      try { await navigator.clipboard.writeText(txt); alert(`${list.length}명 명단을 복사했어요.`); }
      catch (e) { prompt('아래 명단을 복사해 주세요', txt); }
    },
  };
})();
