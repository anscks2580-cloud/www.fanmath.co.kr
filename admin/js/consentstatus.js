'use strict';
/* ═══════════════════════════════════════════════════════════
   개인정보 동의 현황 (학생 › 개인정보 동의) — 2026.12.25
   - 학부모 · 학생이 앱에서 누른 동의 기록(privacyConsents)을 평촌관 · 산본관 따로 봄 (consent.js)
   - 재원생마다 학부모 동의 · 학생 본인 동의가 모두 있어야 「모두 동의」 (만 14세 미만은 학부모 동의가 반드시 필요)
   - 「선생님 · 직원」: 선생님 · 조교 · 관리부 · 원장 (휴대폰 앱에서만 물음)
   - 기록은 고칠 수 없고 가장 마지막에 누른 것이 현재 상태 · 엑셀로 내려받아 보관
   ═══════════════════════════════════════════════════════════ */
(function () {
  const VER = '2026-12-25b', BR = ['평촌관', '산본관'];
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ms = (t) => (t && t.toMillis ? t.toMillis() : 0);
  const day = (t) => { if (!ms(t)) return ''; const d = new Date(ms(t) + 9 * 3600e3), p = (n) => String(n).padStart(2, '0'); return `${d.getUTCFullYear()}.${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`; };
  let rows = [], staff = [], grp = 'stu', logs = [], br = '평촌관', flt = 'todo', q = '';
  const word = (x) => (!x ? '아직' : x.agreed ? '동의' : '동의 안 함');
  const done = (r) => ('job' in r ? !!(r.x && r.x.agreed) : !!(r.p && r.p.agreed) && !!(r.s && r.s.agreed));
  const refused = (r) => [r.p, r.s, r.x].some((x) => x && !x.agreed);
  const src = () => (grp === 'stu' ? rows : staff);
  const FL = { todo: ['아직', (r) => !done(r) && !refused(r)], no: ['동의 안 함', refused], ok: ['모두 동의', done], all: ['전체', () => true] };

  window.initConsentStatusTab = async function () {
    const box = document.getElementById('consentStatusBody'); if (!box) return;
    box.innerHTML = '<div style="color:var(--muted);font-size:13px;">불러오는 중...</div>';
    try {
      const [st, pa, cs, te, ad] = await Promise.all(['students', 'parents', 'privacyConsents', 'teachers', 'admins'].map((c) => getDocs(collection(db, c))));
      logs = []; cs.forEach((d) => logs.push(d.data())); logs.sort((a, b) => ms(a.at) - ms(b.at));
      const last = {}; logs.forEach((x) => { if (x.version === VER) last[x.studentId + '|' + x.byRole] = x; });
      const hasP = new Set(); pa.forEach((d) => { const x = d.data(); [x.studentId, ...(Array.isArray(x.studentIds) ? x.studentIds : [])].forEach((i) => i && hasP.add(i)); });
      rows = []; st.forEach((d) => { const s = d.data(); if (s.status === '퇴원') return;
        rows.push({ id: d.id, name: s.name || '', grade: s.grade || '', cls: s.classGroup || '', branch: String(s.branch || '').includes('산본') ? '산본관' : String(s.branch || '').includes('평촌') ? '평촌관' : '관 미지정',
          par: hasP.has(d.id) || (Array.isArray(s.parentUids) && s.parentUids.length > 0) || !!s.parentUid, p: last[d.id + '|parent'], s: last[d.id + '|student'] }); });
      staff = [];
      const nb = (b) => (String(b || '').includes('산본') ? '산본관' : String(b || '').includes('평촌') ? '평촌관' : '공통');
      te.forEach((d) => { const t = d.data(); if (t.active === false || t.disabled) return; const r = t.role === 'ta' ? 'ta' : 'teacher'; staff.push({ name: t.name || '', job: r === 'ta' ? '조교' : '선생님', branch: nb(t.branch), x: last[d.id + '|' + r] }); });
      ad.forEach((d) => { const t = d.data(); if (t.active === false || t.disabled) return; staff.push({ name: t.name || String(t.email || '').split('@')[0], job: t.role === 'office' ? '관리부' : '원장', branch: nb(t.branch), x: last[d.id + '|office'] }); });
      staff.sort((a, b) => a.branch.localeCompare(b.branch, 'ko') * -1 || a.job.localeCompare(b.job, 'ko') || a.name.localeCompare(b.name, 'ko'));
      rows.sort((a, b) => a.grade.localeCompare(b.grade, 'ko') || a.cls.localeCompare(b.cls, 'ko') || a.name.localeCompare(b.name, 'ko'));
      draw();
    } catch (e) { box.innerHTML = `<div style="color:#D64545;font-size:13px;">불러오기 오류: ${esc(e.message)}</div>`; }
  };
  window.cstSet = (k, v) => { if (k === 'br') br = v; else if (k === 'grp') { grp = v; if (!src().some((r) => r.branch === br)) br = '평촌관'; } else flt = v; draw(); };
  window.cstFind = (v) => { q = v.trim(); list(); };
  const btn = (on, js, t) => `<button type="button" class="btn${on ? ' btn-primary' : ''}" aria-pressed="${on}" onclick="${js}" style="padding:7px 13px;font-size:13px;">${t}</button>`;
  const color = (x) => (!x ? '#6B6580' : x.agreed ? '#1F7A45' : '#C0392B');
  function draw() {
    const names = BR.concat(['공통', '관 미지정'].filter((b) => src().some((r) => r.branch === b)));
    const mine = src().filter((r) => r.branch === br);
    document.getElementById('consentStatusBody').innerHTML = `
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">${btn(grp === 'stu', "cstSet('grp','stu')", '학생 · 학부모')}${btn(grp === 'staff', "cstSet('grp','staff')", '선생님 · 직원')}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">${names.map((b) => { const m = src().filter((r) => r.branch === b); return btn(b === br, `cstSet('br','${b}')`, `${b} ${m.filter(done).length} / ${m.length}명`); }).join('')}
        <span style="flex:1"></span>${btn(false, 'cstExcel()', '엑셀로 받기')}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:12px;">${Object.entries(FL).map(([k, [t, f]]) => btn(k === flt, `cstSet('flt','${k}')`, `${t} ${mine.filter(f).length}`)).join('')}
        <input type="search" aria-label="이름이나 반으로 찾기" placeholder="이름 · 반 찾기" value="${esc(q)}" oninput="cstFind(this.value)" style="padding:8px 12px;border:1px solid rgba(30,24,56,.2);border-radius:8px;font:inherit;font-size:13px;max-width:180px;"></div>
      <div id="cstList" style="overflow-x:auto;"></div>`;
    list();
  }
  function list() {
    const m = src().filter((r) => r.branch === br && FL[flt][1](r) && (!q || (r.name + ' ' + (r.cls || r.job || '')).includes(q)));
    const td = 'padding:9px 10px;border-bottom:1px solid rgba(30,24,56,.08);text-align:left;vertical-align:top;';
    const cell = (x) => `<b style="color:${color(x)};white-space:nowrap;">${word(x)}</b>${x ? `<div style="font-size:12px;color:var(--muted);white-space:nowrap;">${day(x.at)}</div>` : ''}`;
    if (grp === 'staff') {
      document.getElementById('cstList').innerHTML = m.length ? `<table style="width:100%;border-collapse:collapse;font-size:13.5px;"><thead><tr>${['이름', '구분', '동의'].map((h) => `<th scope="col" style="${td}font-size:12.5px;">${h}</th>`).join('')}</tr></thead><tbody>${m.map((r) => `<tr><td style="${td}font-weight:700;">${esc(r.name)}</td><td style="${td}">${r.job}</td><td style="${td}">${cell(r.x)}</td></tr>`).join('')}</tbody></table>` : '<div style="color:var(--muted);font-size:13px;padding:14px 0;">해당하는 분이 없습니다.</div>';
      return;
    }
    document.getElementById('cstList').innerHTML = m.length ? `<table style="width:100%;border-collapse:collapse;font-size:13.5px;"><thead><tr>${['학생', '학년 · 반', '학부모', '학생 본인'].map((h) => `<th scope="col" style="${td}font-size:12.5px;">${h}</th>`).join('')}</tr></thead><tbody>${m.map((r) => `<tr><td style="${td}font-weight:700;white-space:nowrap;">${esc(r.name)}</td><td style="${td}">${esc([r.grade, r.cls].filter(Boolean).join(' · '))}</td><td style="${td}">${!r.p && !r.par ? '학부모 계정 없음' : cell(r.p)}</td><td style="${td}">${cell(r.s)}</td></tr>`).join('')}</tbody></table>` : '<div style="color:var(--muted);font-size:13px;padding:14px 0;">해당하는 학생이 없습니다.</div>';
  }
  window.cstExcel = () => {
    if (!window.XLSX) { alert('엑셀 기능을 불러오지 못했습니다. 새로고침 후 다시 눌러 주세요.'); return; }
    const wb = XLSX.utils.book_new();
    [...new Set([...BR, ...rows.map((r) => r.branch)])].forEach((b) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['학생', '학년', '반', '학부모 동의', '학부모 일시', '학생 본인 동의', '학생 일시'],
      ...rows.filter((r) => r.branch === b).map((r) => [r.name, r.grade, r.cls, !r.p && !r.par ? '계정 없음' : word(r.p), r.p ? day(r.p.at) : '', word(r.s), r.s ? day(r.s.at) : ''])]), b));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['관', '이름', '구분', '동의', '일시'], ...staff.map((r) => [r.branch, r.name, r.job, word(r.x), r.x ? day(r.x.at) : ''])]), '선생님 · 직원');
    // 누른 기록 전체 (퇴원생 · 퇴직자 포함)
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['관', '이름', '학년(당시)', '누른 사람', '선택', '일시', '동의서 문구 날짜'],
      ...logs.map((x) => [x.branch, x.studentName, x.grade, ({ parent: '학부모', student: '학생', teacher: '선생님', ta: '조교', office: '관리부 · 원장' })[x.byRole] || x.byRole, word(x), day(x.at), x.version])]), '누른 기록 전체');
    XLSX.writeFile(wb, `개인정보동의_${day({ toMillis: () => Date.now() }).slice(0, 10).replace(/\./g, '')}.xlsx`);
  };
})();
