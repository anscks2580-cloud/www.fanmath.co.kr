'use strict';
/* ═══════════════════════════════════════════════════════════
   강의 수강 신청 (관리부) — 2026.12.22
   - 고등부 학생이 자체 교재(세쌍둥이) 해설 강의를 직접 신청하면 승인 없이 바로 수강이 시작됨 (서버 함수 lectureEnroll)
   - 여기서 하는 일: ① 신청제 시작 · 멈춤, 수강 기간 · 동시에 듣는 강의 수
                     ② 누가 무엇을 듣고 있는지 보기 · 기간 늘리기 · 끝내기 (평촌관 · 산본관 구분)
                     ③ 학생 한 명만 다르게: 신청 멈춤 · 신청 없이 모두 보기 · 개수 · 기간 · 강의 직접 넣어 주기
   - 자료: settings/lectureEnroll · lectureEnrolls · lectureEnrollRules/{학생uid}
   (모든 파일은 같은 전역 범위를 공유합니다 — admin/js/00-firebase.js)
   ═══════════════════════════════════════════════════════════ */
(function () {
  const HIGH = ['고1', '고2', '고3', 'N수'], DAY = 86400000, KEEP_DAYS = 60;
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const br = (b) => String(b || '').includes('산본') ? '산본관' : String(b || '').includes('평촌') ? '평촌관' : (b || '관 미지정');
  const brHtml = (b) => `<span style="font-size:11.5px;font-weight:700;color:${br(b) === '산본관' ? '#C99A0A' : '#5B3FA6'};">${esc(br(b))}</span>`;
  const ms = (t) => (t && t.toMillis ? t.toMillis() : 0);
  const when = (v) => { if (!v) return ''; const d = new Date(v); return `${d.getMonth() + 1}/${d.getDate()}(${'일월화수목금토'[d.getDay()]}) ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const posInt = (v, d) => (Number.isInteger(v) && v > 0 ? v : d);
  const isOn = (x) => ms(x.endAt) > Date.now();
  const chip = (act, v, label, on) => `<button type="button" class="notice-target-btn${on ? ' active' : ''}" data-act="${act}" data-v="${esc(v)}">${label}</button>`;
  const btn = (act, v, label, cls) => `<button type="button" class="btn ${cls || 'btn-secondary'} btn-sm" data-act="${act}" data-v="${esc(v)}">${label}</button>`;
  const inp = 'padding:8px 10px;border:1px solid rgba(30,24,56,0.15);border-radius:8px;font-size:14px;font-family:inherit;background:#fff;color:inherit;';

  let cfg = {}, list = [], rules = {}, names = {}, tags = [], fBranch = '', fState = 'on', q = '', stuQ = '', stuId = '', busy = false;
  const cfgDays = () => posInt(cfg.days, 7), cfgMax = () => posInt(cfg.max, 2);
  const label = (t) => names[t] || String(t || '').replace(/_/g, ' ');
  const stuOf = (id) => studentsCache.find((s) => s.id === id);
  function say(t, bad) { const el = $('lenMsg'); if (!el) return; el.textContent = t; el.style.color = bad ? '#D64545' : '#2E9E5B'; clearTimeout(el._h); el._h = setTimeout(() => { el.textContent = ''; }, 6000); }

  async function load() {
    if (!studentsCache.length) await loadStudents();
    if (!videosCache.length) await loadVideos();
    const now = Timestamp.fromMillis(Date.now()), from = Timestamp.fromMillis(Date.now() - KEEP_DAYS * DAY), col = collection(db, 'lectureEnrolls');
    const [c, act, rec, rs, gs] = await Promise.all([
      getDoc(doc(db, 'settings', 'lectureEnroll')),
      getDocs(query(col, where('endAt', '>', now))),
      getDocs(query(col, where('startAt', '>=', from))),
      getDocs(collection(db, 'lectureEnrollRules')),
      getDocs(collection(db, 'videoGroups')),
    ]);
    cfg = c.data() || {};
    const m = new Map(); [act, rec].forEach((s) => s.forEach((d) => m.set(d.id, { id: d.id, ...d.data() })));
    list = [...m.values()].sort((a, b) => ms(b.startAt) - ms(a.startAt));
    rules = {}; rs.forEach((d) => { rules[d.id] = d.data(); });
    names = {}; gs.forEach((d) => { names[d.id] = d.data().displayName || ''; });
    tags = [...new Set(videosCache.map((v) => String(v.tag || '').trim()).filter((t) => t.includes('_세쌍둥이')))].sort((a, b) => label(a).localeCompare(label(b), 'ko', { numeric: true }));
  }

  window.initLectureEnrollTab = async function () {
    const box = $('lenBody'); if (!box) return;
    box.innerHTML = '<div style="color:var(--muted);padding:18px;text-align:center;">불러오는 중…</div>';
    try {
      await load();
      box.innerHTML = '<div id="lenMsg" style="font-size:13px;font-weight:700;min-height:20px;"></div><div id="lenCfg"></div><div id="lenStu"></div><div id="lenList"></div>';
      drawAll();
    } catch (e) { box.innerHTML = `<div style="color:#D64545;padding:14px;">불러오지 못했습니다: ${esc(e.message)}</div>`; }
  };
  function drawAll() { drawCfg(); drawStu(); drawList(); }
  const sec = (title, sub, body) => `<div style="border:1px solid var(--border-soft);border-radius:12px;padding:16px;margin-bottom:16px;"><div style="font-size:15px;font-weight:800;margin-bottom:10px;">${title} <span style="font-size:12px;color:var(--muted);font-weight:400;">${sub}</span></div>${body}</div>`;

  // ① 신청제 시작 · 기본값
  function drawCfg() {
    const on = cfg.on === true;
    $('lenCfg').innerHTML = sec('기본 설정', '고등부 전체 (평촌관 · 산본관)', `
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:12px;">
        <b style="font-size:14px;color:${on ? '#2E9E5B' : '#D64545'};">${on ? '신청제 사용 중' : '아직 시작 전'}</b>
        <span style="font-size:12.5px;color:var(--muted);">${on ? '학생이 신청한 해설 강의만 정해진 기간 동안 열립니다.' : '지금은 배정된 강의가 모두 기간 제한 없이 열려 있습니다.'}</span>
        ${btn('power', on ? '0' : '1', on ? '신청제 멈추기' : '신청제 시작하기', on ? 'btn-secondary' : 'btn-primary')}
      </div>
      <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;font-size:13.5px;">
        <label>수강 기간 <input id="lenDays" type="number" min="1" max="365" value="${cfgDays()}" style="${inp}width:70px;"> 일</label>
        <label>한 번에 듣는 강의 <input id="lenMax" type="number" min="1" max="50" value="${cfgMax()}" style="${inp}width:70px;"> 개까지</label>
        ${btn('saveCfg', '', '저장')}
      </div>
      <div style="font-size:12px;color:var(--muted);margin-top:10px;line-height:1.7;">바꾼 기간은 새로 신청하는 강의부터 적용됩니다. 보충강의실 · 기출해설 · Song's Tip · 주간 클리어 · 수리논술과 중등부는 신청 없이 지금처럼 열려 있습니다.</div>`);
  }

  // ② 학생별 권한
  function ruleText(r) {
    const a = [];
    if (r.open) a.push('신청 없이 모두 보기'); if (r.blocked) a.push('신청 멈춤');
    if (posInt(r.max, 0)) a.push(`${r.max}개까지`); if (posInt(r.days, 0)) a.push(`${r.days}일 동안`);
    return a.join(' · ');
  }
  const canSee = (s, t) => !Array.isArray(s.assignedTags) || s.assignedTags.some((a) => { a = String(a || '').trim(); return a && (a.endsWith('_') ? t.startsWith(a) : t === a || t.startsWith(a + '_')); });
  function drawStu() {
    const sp = Object.keys(rules).filter((id) => ruleText(rules[id]) && stuOf(id));
    $('lenStu').innerHTML = sec('학생별 권한', '한 학생만 다르게 정할 때', `
      <input type="text" id="lenStuQ" placeholder="고등부 학생 이름 검색" value="${esc(stuQ)}" style="${inp}width:100%;max-width:320px;box-sizing:border-box;">
      <div id="lenStuHits" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;"></div>
      <div id="lenStuCard"></div>
      ${sp.length ? `<div style="margin-top:12px;font-size:12.5px;color:var(--muted);">따로 정한 학생 ${sp.length}명</div><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">${sp.map((id) => btn('pick', id, `${esc(stuOf(id).name)} (${esc(br(stuOf(id).branch))}) · ${esc(ruleText(rules[id]))}`)).join('')}</div>` : ''}`);
    $('lenStuQ').addEventListener('input', (e) => { stuQ = e.target.value; drawHits(); });
    drawHits(); drawCard();
  }
  function drawHits() {
    const k = stuQ.trim();
    const hit = k ? studentsCache.filter((s) => s.status !== '퇴원' && HIGH.includes(s.grade) && String(s.name || '').includes(k)).slice(0, 12) : [];
    $('lenStuHits').innerHTML = hit.map((s) => btn('pick', s.id, `${esc(s.name)} · ${esc(br(s.branch))} ${esc(s.grade)}${s.classGroup ? ' · ' + esc(s.classGroup) : ''}`)).join('') || (k ? '<span style="font-size:12.5px;color:var(--muted);">찾는 고등부 학생이 없습니다.</span>' : '');
  }
  function drawCard() {
    const s = stuOf(stuId), box = $('lenStuCard'); if (!s) { box.innerHTML = ''; return; }
    const r = rules[s.id] || {}, mine = list.filter((x) => x.studentUid === s.id), now = mine.filter(isOn), using = new Set(now.map((x) => x.tag));
    const mode = r.open ? 'open' : r.blocked ? 'blocked' : 'normal';
    const radio = (v, t) => `<label style="display:inline-flex;gap:5px;align-items:center;margin-right:14px;font-size:13.5px;cursor:pointer;"><input type="radio" name="lenMode" value="${v}" ${mode === v ? 'checked' : ''}> ${t}</label>`;
    const can = tags.filter((t) => canSee(s, t) && !using.has(t));
    box.innerHTML = `<div style="margin-top:12px;padding:14px;border-radius:10px;background:rgba(91,63,166,0.05);">
      <div style="margin-bottom:10px;">${brHtml(s.branch)} <b style="font-size:15px;">${esc(s.name)}</b> <span style="font-size:12.5px;color:var(--muted);">${esc([s.grade, s.classGroup].filter(Boolean).join(' · '))} · 지금 ${using.size}개 수강 중 · 최근 ${KEEP_DAYS}일 직접 신청 ${mine.filter((x) => x.by === 'student').length}번</span></div>
      <div style="margin-bottom:10px;">${radio('normal', '신청해서 듣기')}${radio('blocked', '신청 멈춤')}${radio('open', '신청 없이 모두 보기')}</div>
      <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;font-size:13.5px;">
        <label>한 번에 <input id="lenSMax" type="number" min="1" max="50" placeholder="${cfgMax()}" value="${posInt(r.max, '')}" style="${inp}width:70px;"> 개까지</label>
        <label>수강 기간 <input id="lenSDays" type="number" min="1" max="365" placeholder="${cfgDays()}" value="${posInt(r.days, '')}" style="${inp}width:70px;"> 일</label>
        ${btn('saveRule', s.id, '권한 저장', 'btn-primary')}<span style="font-size:12px;color:var(--muted);">비워 두면 기본 설정대로</span>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px;font-size:13.5px;">
        <select id="lenGive" style="${inp}max-width:100%;">${can.map((t) => `<option value="${esc(t)}">${esc(label(t))}</option>`).join('') || '<option value="">넣어 줄 강의가 없습니다</option>'}</select>
        ${btn('give', s.id, '이 강의 바로 넣어 주기')}<span style="font-size:12px;color:var(--muted);">개수 제한과 상관없이 들어갑니다</span>
      </div></div>`;
  }

  // ③ 신청 · 수강 현황
  function drawList() {
    const inBr = list.filter((x) => !fBranch || br(x.branch) === fBranch), nOn = inBr.filter(isOn).length;
    $('lenList').innerHTML = sec('신청 · 수강 현황', `수강 중 전체와 최근 ${KEEP_DAYS}일 신청 기록`, `
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">${['', '평촌관', '산본관'].map((b) => chip('fBranch', b, b || '전체', fBranch === b)).join('')}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;align-items:center;">${chip('fState', 'on', `수강 중 ${nOn}`, fState === 'on')}${chip('fState', 'end', `끝남 ${inBr.length - nOn}`, fState === 'end')}
        <input type="text" id="lenQ" placeholder="이름 · 강의 검색" value="${esc(q)}" style="${inp}width:180px;"></div>
      <div id="lenRows"></div>`);
    $('lenQ').addEventListener('input', (e) => { q = e.target.value; drawRows(); });
    drawRows();
  }
  function drawRows() {
    const k = q.trim();
    const rows = list.filter((x) => (!fBranch || br(x.branch) === fBranch) && isOn(x) === (fState === 'on') && (!k || String(x.studentName || '').includes(k) || label(x.tag).includes(k)));
    $('lenRows').innerHTML = rows.map((x) => `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;border:1px solid var(--border-soft);border-radius:10px;padding:10px 14px;margin-bottom:6px;">
        ${brHtml(x.branch)}<b style="font-size:14px;">${esc(x.studentName)}</b><span style="font-size:12px;color:var(--muted);">${esc(x.grade)}</span>
        <span style="font-size:13px;">${esc(label(x.tag))}</span>
        <span style="font-size:12px;color:var(--muted);">${when(ms(x.startAt))} ${x.by === 'student' ? '학생 신청' : '관리부 등록'}</span>
        <span style="margin-left:auto;font-size:12.5px;font-weight:700;color:${isOn(x) ? '#2E9E5B' : '#6B6489'};">${when(ms(x.endAt))} ${isOn(x) ? '까지' : '끝남'}</span>
        ${isOn(x) ? btn('extend', x.id, `${cfgDays()}일 늘리기`) + btn('end', x.id, '끝내기') : ''}${stuOf(x.studentUid) ? btn('pick', x.studentUid, '권한') : ''}
      </div>`).join('') || '<div style="color:var(--muted);font-size:13px;padding:10px 2px;">해당하는 신청이 없습니다.</div>';
  }

  const num = (id, max) => { const t = $(id).value.trim(); if (!t) return null; const n = Number(t); if (!Number.isInteger(n) || n < 1 || n > max) throw new Error(`1부터 ${max} 사이 숫자로 적어 주세요.`); return n; };
  const who = () => (window.currentAdmin || {}).name || (auth.currentUser || {}).email || '';
  const ACT = {
    fBranch: (v) => { fBranch = v; drawList(); },
    fState: (v) => { fState = v; drawList(); },
    pick: (v) => { stuId = v; drawStu(); $('lenStu').scrollIntoView({ block: 'start', behavior: 'smooth' }); },
    async power(v) {
      const on = v === '1';
      if (!confirm(on ? `신청제를 시작할까요?\n\n고등부 학생은 이제부터 자체 교재 해설 강의를 신청해야 볼 수 있습니다. (${cfgDays()}일 · 한 번에 ${cfgMax()}개)\n평촌관 · 산본관 모두 적용됩니다.` : '신청제를 멈출까요?\n\n배정된 강의가 다시 모두 기간 제한 없이 열립니다. 신청 기록은 남습니다.')) return;
      if (on) {   // 서버 기능이 올라가기 전에 시작하면 학생이 신청도 못 하고 강의만 잠기므로 먼저 확인
        try { await httpsCallable(functionsInstance, 'lectureEnroll')({ ping: true }); }
        catch (e) { console.warn('[강의 수강 신청] 서버 확인', e); throw new Error('서버에 신청 기능이 아직 올라가지 않아 시작하지 않았습니다. 서버 함수를 배포한 뒤 다시 눌러 주세요.'); }
      }
      const d = { on, days: cfgDays(), max: cfgMax(), updatedAt: Timestamp.now(), updatedBy: who() };
      await setDoc(doc(db, 'settings', 'lectureEnroll'), d, { merge: true }); Object.assign(cfg, d); drawCfg(); say(on ? '신청제를 시작했습니다.' : '신청제를 멈췄습니다.');
    },
    async saveCfg() {
      const d = { days: num('lenDays', 365) || 7, max: num('lenMax', 50) || 2, updatedAt: Timestamp.now(), updatedBy: who() };
      await setDoc(doc(db, 'settings', 'lectureEnroll'), d, { merge: true }); Object.assign(cfg, d); drawAll(); say('기본 설정을 저장했습니다.');
    },
    async saveRule(id) {
      const mode = document.querySelector('input[name="lenMode"]:checked').value;
      const d = { open: mode === 'open', blocked: mode === 'blocked', max: num('lenSMax', 50), days: num('lenSDays', 365), updatedAt: Timestamp.now(), updatedBy: who() };
      await setDoc(doc(db, 'lectureEnrollRules', id), d); rules[id] = d; drawStu(); say(`${stuOf(id).name} 학생 권한을 저장했습니다.`);
    },
    async give(id) {
      const tag = $('lenGive').value, s = stuOf(id); if (!tag) return;
      const days = posInt((rules[id] || {}).days, cfgDays());
      if (!confirm(`${s.name} 학생에게 「${label(tag)}」 강의를 ${days}일 동안 열어 줄까요?`)) return;
      const d = { studentUid: id, studentName: s.name || '', branch: s.branch || '', grade: s.grade || '', tag, startAt: Timestamp.now(), endAt: Timestamp.fromMillis(Date.now() + days * DAY), days, by: 'office', byName: who() };
      const ref = await addDoc(collection(db, 'lectureEnrolls'), d); list.unshift({ id: ref.id, ...d }); drawAll(); say('강의를 넣어 주었습니다.');
    },
    async extend(id) {
      const x = list.find((e) => e.id === id), n = cfgDays(), endAt = Timestamp.fromMillis(ms(x.endAt) + n * DAY);
      if (!confirm(`${x.studentName} 학생의 「${label(x.tag)}」 수강을 ${when(ms(endAt))}까지 늘릴까요?`)) return;
      await updateDoc(doc(db, 'lectureEnrolls', id), { endAt, editedBy: who() }); x.endAt = endAt; drawAll(); say('기간을 늘렸습니다.');
    },
    async end(id) {
      const x = list.find((e) => e.id === id);
      if (!confirm(`${x.studentName} 학생의 「${label(x.tag)}」 수강을 지금 끝낼까요?\n학생은 바로 다시 신청할 수 있습니다. 신청을 막으려면 「권한」에서 신청 멈춤으로 바꿔 주세요.`)) return;
      const endAt = Timestamp.now(); await updateDoc(doc(db, 'lectureEnrolls', id), { endAt, editedBy: who() }); x.endAt = endAt; drawAll(); say('수강을 끝냈습니다.');
    },
  };
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('#lenBody [data-act]'); if (!b || busy) return;
    busy = true;
    try { await ACT[b.dataset.act](b.dataset.v); } catch (err) { console.error('[강의 수강 신청]', err); say('저장하지 못했습니다: ' + err.message, true); }
    finally { busy = false; }
  });
})();
