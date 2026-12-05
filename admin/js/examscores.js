'use strict';
/* ═══════════════════════════════════════════════════════════
   ✏️ 시험 점수 (수업 보고 › 시험 점수) — 2026.12.05
   - 선생님 페이지 「시험 점수 입력」(examScores)에 넣은 점수를 관리자 페이지에서 조회 (보기 전용)
   - 평촌관 / 산본관 구분 → 담당 선생님별 → 학생별 점수 · 미입력 표시
   - 대상: 재원생 중 초등·과외 제외 (선생님 페이지 입력 대상과 같게 보이도록 학년이 중·고인 학생)
   ═══════════════════════════════════════════════════════════ */
(function () {
  const EXAM = { key: '2026-2-final', name: '2026년 2학기 기말고사' };   // 선생님 페이지 EXAM과 같게
  const BRANCHES = ['평촌관', '산본관'];
  const GRADES = ['중1', '중2', '중3', '고1', '고2', '고3'];
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const gIdx = (g) => { const i = GRADES.indexOf(String(g || '').trim()); return i < 0 ? 99 : i; };
  const ko = (a, b) => String(a || '').localeCompare(String(b || ''), 'ko');
  const brColor = (b) => (b === '산본관' ? '#B8860B' : '#5B3FA6');
  const st = { branch: 'all', only: 'all', saved: {}, loaded: false };

  window.initExamScoreTab = async function (force) {
    const box = document.getElementById('xs-list'); if (!box) return;
    document.getElementById('xs-title').textContent = EXAM.name;
    if (st.loaded && !force) { render(); return; }
    box.innerHTML = '<div style="color:var(--muted);font-size:13px;padding:10px;">불러오는 중...</div>';
    try {
      const snap = await getDocs(query(collection(db, 'examScores'), where('examKey', '==', EXAM.key)));
      st.saved = {};
      snap.forEach((d) => { const r = d.data(); if (r.studentId) st.saved[r.studentId] = r; });
      st.loaded = true;
    } catch (e) { box.innerHTML = `<div style="color:#D64545;padding:10px;">불러오기 오류: ${esc(e.message)}</div>`; return; }
    render();
  };
  window.xsSet = function (k, v) { st[k] = v; render(); };

  function when(v) {
    const d = v && v.toDate ? v.toDate() : (v ? new Date(v) : null);
    if (!d || isNaN(d)) return '';
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  const tName = (uid) => ((typeof teachersCache !== 'undefined' ? teachersCache : []).find((t) => t.id === uid) || {}).name || '';

  // 엑셀 내려받기: 평촌관 · 산본관을 시트로 나눠 한 파일에 (걸러 보기와 상관없이 전체)
  window.xsExcel = async function () {
    if (typeof XLSX === 'undefined') { alert('엑셀 도구를 불러오지 못했습니다. 새로고침 후 다시 해 주세요.'); return; }
    if (!st.loaded) await window.initExamScoreTab(true);
    const all = (typeof studentsCache !== 'undefined' ? studentsCache : [])
      .filter((s) => gIdx(s.grade) < 99 && !/과외/.test(String(s.classGroup || '')));
    const header = ['담당 선생님', '학생', '학년', '학교', '반', '입력 여부', '점수', '입력한 선생님', '입력 시각'];
    const wb = XLSX.utils.book_new();
    let total = 0;
    BRANCHES.forEach((b) => {
      const list = all.filter((s) => s.branch === b).sort((x, y) =>
        ko(tName(x.teacherUid) || x.teacherName, tName(y.teacherUid) || y.teacherName) || gIdx(x.grade) - gIdx(y.grade) || ko(x.classGroup, y.classGroup) || ko(x.name, y.name));
      total += list.length;
      const rows = list.map((s) => {
        const r = st.saved[s.id];
        return [tName(s.teacherUid) || s.teacherName || '', s.name || '', s.grade || '', s.school || '', s.classGroup || '',
          r ? (r.status || '') : '미입력', r && r.status === '응시' && typeof r.score === 'number' ? r.score : '',
          r ? (r.teacherName || tName(r.teacherUid) || '') : '', r ? when(r.updatedAt) : ''];
      });
      const ws = XLSX.utils.aoa_to_sheet([header].concat(rows));
      ws['!cols'] = [12, 10, 6, 14, 12, 9, 7, 13, 12].map((w) => ({ wch: w }));
      XLSX.utils.book_append_sheet(wb, ws, b);
    });
    if (!total) { alert('내려받을 학생이 없습니다.'); return; }
    const d = new Date(), p2 = (n) => String(n).padStart(2, '0');
    XLSX.writeFile(wb, `시험점수_${EXAM.name.replace(/\s/g, '')}_${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}.xlsx`);
  };

  function render() {
    const all = (typeof studentsCache !== 'undefined' ? studentsCache : [])
      .filter((s) => gIdx(s.grade) < 99 && !/과외/.test(String(s.classGroup || '')));
    const chip = (k, v, label) => `<button type="button" class="btn btn-sm ${st[k] === v ? 'btn-primary' : 'btn-secondary'}" style="${st[k] !== v && BRANCHES.includes(v) ? `color:${brColor(v)};` : ''}" onclick="xsSet('${k}','${v}')">${label}</button>`;
    const inBr = (b) => all.filter((s) => b === 'all' || s.branch === b);
    const cnt = (b) => { const l = inBr(b); return `${l.filter((s) => st.saved[s.id]).length}/${l.length}`; };
    document.getElementById('xs-filters').innerHTML = `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
      ${chip('branch', 'all', `전체 ${cnt('all')}`)}${chip('branch', '평촌관', `평촌관 ${cnt('평촌관')}`)}${chip('branch', '산본관', `산본관 ${cnt('산본관')}`)}<span style="width:10px;"></span>
      ${chip('only', 'all', '전부')}${chip('only', 'done', '입력한 학생')}${chip('only', 'miss', '미입력만')}</div>`;

    const html = BRANCHES.filter((b) => st.branch === 'all' || st.branch === b).map((b) => {
      const list = all.filter((s) => s.branch === b);
      const done = list.filter((s) => st.saved[s.id]).length;
      const byT = {};
      list.forEach((s) => { const k = s.teacherUid || ''; (byT[k] = byT[k] || []).push(s); });
      const blocks = Object.keys(byT).sort((x, y) => ko(tName(x) || byT[x][0].teacherName, tName(y) || byT[y][0].teacherName)).map((uid) => {
        const rowsAll = byT[uid].slice().sort((x, y) => gIdx(x.grade) - gIdx(y.grade) || ko(x.classGroup, y.classGroup) || ko(x.name, y.name));
        const n = rowsAll.filter((s) => st.saved[s.id]).length;
        const scored = rowsAll.map((s) => st.saved[s.id]).filter((r) => r && r.status === '응시' && typeof r.score === 'number');
        const avg = scored.length ? (scored.reduce((a, r) => a + r.score, 0) / scored.length).toFixed(1) : '';
        const rows = rowsAll.filter((s) => st.only === 'all' || (st.only === 'done' ? !!st.saved[s.id] : !st.saved[s.id]));
        if (!rows.length) return '';
        const name = tName(uid) || rowsAll[0].teacherName || '담당 미지정';
        const td = 'padding:7px 10px;border-bottom:1px solid var(--border-soft);font-size:13px;text-align:left;white-space:nowrap;';
        return `<details open style="border:1px solid var(--border-soft);border-radius:12px;margin-bottom:8px;overflow:hidden;">
          <summary style="cursor:pointer;padding:10px 14px;font-weight:800;display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
            <span>${esc(name)} 선생님</span>
            <span style="font-size:12.5px;font-weight:600;color:${n >= rowsAll.length ? '#2E9E5B' : '#D97B1A'};">${n} / ${rowsAll.length}명 입력</span>
            ${avg ? `<span style="font-size:12.5px;font-weight:600;color:var(--muted);">평균 ${avg}점</span>` : ''}
          </summary>
          <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;">
            <thead><tr>${['학생', '학년', '학교', '반', '점수', '입력한 선생님', '입력 시각'].map((h) => `<th style="${td}font-size:12px;color:var(--muted);font-weight:700;">${h}</th>`).join('')}</tr></thead>
            <tbody>${rows.map((s) => {
              const r = st.saved[s.id];
              const score = !r ? '<span style="color:#D64545;font-weight:700;">미입력</span>'
                : r.status === '응시' ? `<b>${esc(r.score)}점</b>` : `<span style="color:#D97B1A;font-weight:700;">${esc(r.status)}</span>`;
              const by = r ? (r.teacherName || tName(r.teacherUid) || '') : '';
              return `<tr style="${r ? '' : 'background:rgba(214,69,69,0.04);'}"><td style="${td}font-weight:700;">${esc(s.name)}</td><td style="${td}">${esc(s.grade || '')}</td><td style="${td}">${esc(s.school || '')}</td><td style="${td}">${esc(s.classGroup || '')}</td><td style="${td}">${score}</td><td style="${td}color:var(--muted);">${by ? esc(by) + ' T' : ''}</td><td style="${td}color:var(--muted);">${r ? esc(when(r.updatedAt)) : ''}</td></tr>`;
            }).join('')}</tbody></table></div>
        </details>`;
      }).join('');
      return `<div style="margin:16px 0 8px;font-size:15px;font-weight:800;color:${brColor(b)};">${b} <span style="font-size:12.5px;font-weight:600;color:var(--muted);">${done} / ${list.length}명 입력</span></div>`
        + (blocks || '<div style="color:var(--muted);font-size:13px;padding:8px 2px;">해당하는 학생이 없습니다.</div>');
    }).join('');
    document.getElementById('xs-list').innerHTML = html;
  }
})();
