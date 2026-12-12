'use strict';
/* ═══════════════════════════════════════════════════════════
   시험 점수 (수업 보고 › 수업 기록 › 시험 점수)
   - 2026.12.05: 선생님 페이지 「시험 점수 입력」(examScores) 점수 조회 (보기 전용)
   - 2026.12.12: 관리부도 바로 입력·수정 가능 (선생님께 구두로 받은 점수 등)
                 시험 선택 추가 — 2026년 2학기 기말고사 외에 중간고사 · 지난 학기 시험도 입력·조회
   - 저장 위치는 선생님 입력과 같음: examScores/{시험키}_{학생id}
     · 관리부가 입력해도 teacherUid 는 그 학생의 담당 선생님으로 넣음 → 선생님 페이지에서도 그대로 보임
     · 누가 입력했는지는 enteredBy('관리부'/'선생님') · enteredByName 으로 구분
   - 평촌관 / 산본관 구분 → 담당 선생님별 → 학생별 점수 · 미입력 표시
   - 대상: 재원생 중 초등·과외 제외
   ═══════════════════════════════════════════════════════════ */
(function () {
  // ── 시험 목록: 2025년 1학기 ~ 2027년 2학기 (중간·기말), 최근 것부터 ──
  const DEFAULT_EXAM = '2026-2-final';
  const EXAMS = (function () {
    const out = [];
    for (let y = 2027; y >= 2025; y--) {
      for (let s = 2; s >= 1; s--) {
        out.push({ key: `${y}-${s}-final`, name: `${y}년 ${s}학기 기말고사` });
        out.push({ key: `${y}-${s}-mid`, name: `${y}년 ${s}학기 중간고사` });
      }
    }
    return out;
  })();
  const examOf = (k) => EXAMS.find((e) => e.key === k) || EXAMS.find((e) => e.key === DEFAULT_EXAM);

  const BRANCHES = ['평촌관', '산본관'];
  const GRADES = ['중1', '중2', '중3', '고1', '고2', '고3'];
  const STATUS = ['응시', '미응시', '해당없음'];
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const gIdx = (g) => { const i = GRADES.indexOf(String(g || '').trim()); return i < 0 ? 99 : i; };
  const ko = (a, b) => String(a || '').localeCompare(String(b || ''), 'ko');
  const brColor = (b) => (b === '산본관' ? '#B8860B' : '#5B3FA6');
  const st = { exam: DEFAULT_EXAM, branch: 'all', only: 'all', q: '', saved: {}, draft: {}, loadedKey: '' };

  const targets = () => (typeof studentsCache !== 'undefined' ? studentsCache : [])
    .filter((s) => gIdx(s.grade) < 99 && !/과외/.test(String(s.classGroup || '')) && s.status !== '퇴원');
  const tName = (uid) => ((typeof teachersCache !== 'undefined' ? teachersCache : []).find((t) => t.id === uid) || {}).name || '';
  const stuById = (sid) => targets().find((s) => s.id === sid);

  function when(v) {
    const d = v && v.toDate ? v.toDate() : (v ? new Date(v) : null);
    if (!d || isNaN(d)) return '';
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  const byWho = (r) => {
    if (!r) return '';
    if (r.enteredBy === '관리부') return `관리부${r.enteredByName ? ' (' + r.enteredByName + ')' : ''}`;
    const n = r.teacherName || tName(r.teacherUid) || '';
    return n ? n + ' T' : '';
  };

  window.initExamScoreTab = async function (force) {
    const box = document.getElementById('xs-list'); if (!box) return;
    drawExamSelect();
    if (st.loadedKey === st.exam && !force) { render(); return; }
    if (Object.keys(st.draft).length && force && !confirm('저장하지 않은 점수가 있습니다. 새로 불러오면 사라집니다. 계속할까요?')) return;
    box.innerHTML = '<div style="color:var(--muted);font-size:13px;padding:10px;">불러오는 중...</div>';
    try {
      if ((typeof studentsCache === 'undefined' || !studentsCache.length) && typeof loadStudents === 'function') await loadStudents();
      const snap = await getDocs(query(collection(db, 'examScores'), where('examKey', '==', st.exam)));
      st.saved = {};
      snap.forEach((d) => { const r = d.data(); if (r.studentId) st.saved[r.studentId] = r; });
      st.draft = {};
      st.loadedKey = st.exam;
    } catch (e) { box.innerHTML = `<div style="color:#D64545;padding:10px;">불러오기 오류: ${esc(e.message)}</div>`; return; }
    render();
  };

  function drawExamSelect() {
    const t = document.getElementById('xs-title'); if (!t) return;
    t.innerHTML = `<select id="xs-exam" onchange="xsPickExam(this.value)" style="margin-left:6px;padding:5px 8px;border:1px solid var(--border-soft);border-radius:8px;font-family:inherit;font-size:13px;font-weight:700;color:var(--purple,#5B3FA6);background:#fff;">
      ${EXAMS.map((e) => `<option value="${e.key}"${e.key === st.exam ? ' selected' : ''}>${e.name}</option>`).join('')}</select>`;
  }
  window.xsPickExam = function (k) {
    if (Object.keys(st.draft).length && !confirm('저장하지 않은 점수가 있습니다. 다른 시험으로 바꾸면 사라집니다. 계속할까요?')) { drawExamSelect(); return; }
    st.exam = k; st.draft = {}; st.loadedKey = '';
    window.initExamScoreTab(true);
  };
  window.xsSet = function (k, v) { st[k] = v; render(); };
  window.xsSearch = function (v) { st.q = String(v || '').trim(); renderList(); };

  // ── 입력 ──
  function cur(sid) {
    if (st.draft[sid]) return st.draft[sid];
    const r = st.saved[sid];
    return r ? { status: r.status || '응시', score: r.score ?? '' } : { status: '응시', score: '' };
  }
  window.xsEdit = function (sid, key, val) {
    const c = { ...cur(sid) };
    c[key] = val;
    if (key === 'status' && val !== '응시') c.score = '';
    st.draft[sid] = c;
    const row = document.querySelector(`tr[data-xs="${CSS.escape(sid)}"]`);
    if (row) {
      row.style.background = 'rgba(245,197,24,0.12)';
      const b = row.querySelector('.xs-save'); if (b) b.disabled = false;
      if (key === 'status') { const inp = row.querySelector('input'); inp.disabled = val !== '응시'; if (val !== '응시') inp.value = ''; else inp.focus(); }
    }
    syncAllBtn();
  };
  function validate(sid) {
    const c = cur(sid);
    if (c.status !== '응시') return { status: c.status, score: null };
    const raw = String(c.score ?? '').trim();
    if (raw === '') throw new Error('점수를 입력하세요');
    const n = Number(raw);
    if (!isFinite(n) || n < 0 || n > 100) throw new Error('점수는 0~100 사이로 입력하세요');
    return { status: '응시', score: Math.round(n * 10) / 10 };
  }
  async function write(sid) {
    const s = stuById(sid); if (!s) return;
    const v = validate(sid);
    const ex = examOf(st.exam);
    const a = window.currentAdmin || {};
    const data = {
      examKey: ex.key, examName: ex.name,
      studentId: sid, studentName: s.name || '', grade: s.grade || '', school: s.school || '',
      classGroup: s.classGroup || '', branch: s.branch || '평촌관',
      teacherUid: s.teacherUid || '', teacherName: tName(s.teacherUid) || s.teacherName || '',
      status: v.status, score: v.score,
      enteredBy: '관리부', enteredByName: a.name || a.email || '', enteredByUid: a.uid || '',
      updatedAt: new Date().toISOString(),
    };
    await setDoc(doc(db, 'examScores', `${ex.key}_${sid}`), data);
    st.saved[sid] = data;
    delete st.draft[sid];
  }
  window.xsSave = async function (sid, moveNext) {
    const s = stuById(sid);
    try {
      await write(sid);
      render();
      if (moveNext) {
        const rows = [...document.querySelectorAll('#xs-list tr[data-xs]')];
        const i = rows.findIndex((r) => r.dataset.xs === sid);
        const nx = rows[i + 1] && rows[i + 1].querySelector('input:not([disabled])');
        if (nx) nx.focus();
      }
    } catch (e) { alert(`${s ? s.name + ' : ' : ''}${e.message || e}`); }
  };
  window.xsSaveAll = async function () {
    const ids = Object.keys(st.draft); if (!ids.length) return;
    const bad = [];
    for (const sid of ids) {
      try { await write(sid); } catch (e) { const s = stuById(sid); bad.push(`${s ? s.name : sid} : ${e.message || e}`); }
    }
    render();
    if (bad.length) alert('저장하지 못한 학생이 있습니다.\n\n' + bad.join('\n'));
    else alert(`${ids.length}명 저장했습니다.`);
  };
  function syncAllBtn() {
    const b = document.getElementById('xs-saveall'); if (!b) return;
    const n = Object.keys(st.draft).length;
    b.disabled = !n; b.textContent = n ? `변경한 학생 모두 저장 (${n}명)` : '변경한 학생 모두 저장';
  }

  // 엑셀 내려받기: 고른 시험 기준, 평촌관 · 산본관을 시트로 나눠 한 파일에 (걸러 보기와 상관없이 전체)
  window.xsExcel = async function () {
    if (typeof XLSX === 'undefined') { alert('엑셀 도구를 불러오지 못했습니다. 새로고침 후 다시 해 주세요.'); return; }
    if (st.loadedKey !== st.exam) await window.initExamScoreTab(true);
    const all = targets();
    const header = ['담당 선생님', '학생', '학년', '학교', '반', '입력 여부', '점수', '입력한 사람', '입력 시각'];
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
          byWho(r), r ? when(r.updatedAt) : ''];
      });
      const ws = XLSX.utils.aoa_to_sheet([header].concat(rows));
      ws['!cols'] = [12, 10, 6, 14, 12, 9, 7, 16, 12].map((w) => ({ wch: w }));
      XLSX.utils.book_append_sheet(wb, ws, b);
    });
    if (!total) { alert('내려받을 학생이 없습니다.'); return; }
    const d = new Date(), p2 = (n) => String(n).padStart(2, '0');
    XLSX.writeFile(wb, `시험점수_${examOf(st.exam).name.replace(/\s/g, '')}_${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}.xlsx`);
  };

  function render() {
    const all = targets();
    const chip = (k, v, label) => `<button type="button" class="btn btn-sm ${st[k] === v ? 'btn-primary' : 'btn-secondary'}" style="${st[k] !== v && BRANCHES.includes(v) ? `color:${brColor(v)};` : ''}" onclick="xsSet('${k}','${v}')">${label}</button>`;
    const inBr = (b) => all.filter((s) => b === 'all' || s.branch === b);
    const cnt = (b) => { const l = inBr(b); return `${l.filter((s) => st.saved[s.id]).length}/${l.length}`; };
    document.getElementById('xs-filters').innerHTML = `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
      ${chip('branch', 'all', `전체 ${cnt('all')}`)}${chip('branch', '평촌관', `평촌관 ${cnt('평촌관')}`)}${chip('branch', '산본관', `산본관 ${cnt('산본관')}`)}<span style="width:10px;"></span>
      ${chip('only', 'all', '전부')}${chip('only', 'done', '입력한 학생')}${chip('only', 'miss', '미입력만')}<span style="width:10px;"></span>
      <input type="search" placeholder="학생 이름·학교로 찾기" value="${esc(st.q)}" oninput="xsSearch(this.value)" style="padding:6px 10px;border:1px solid var(--border-soft);border-radius:8px;font-family:inherit;font-size:13px;min-width:180px;">
      <span style="flex:1;"></span>
      <button type="button" class="btn btn-primary btn-sm" id="xs-saveall" onclick="xsSaveAll()" disabled>변경한 학생 모두 저장</button></div>`;
    renderList();
  }

  function renderList() {
    const all = targets();
    const q = st.q;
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
        const rows = rowsAll.filter((s) => (st.only === 'all' || (st.only === 'done' ? !!st.saved[s.id] : !st.saved[s.id]))
          && (!q || `${s.name || ''} ${s.school || ''} ${s.grade || ''}`.includes(q)));
        if (!rows.length) return '';
        const name = tName(uid) || rowsAll[0].teacherName || '담당 미지정';
        const td = 'padding:6px 10px;border-bottom:1px solid var(--border-soft);font-size:13px;text-align:left;white-space:nowrap;';
        const inS = 'padding:5px 7px;border:1px solid var(--border-soft);border-radius:7px;font-family:inherit;font-size:13px;background:#fff;';
        return `<details open style="border:1px solid var(--border-soft);border-radius:12px;margin-bottom:8px;overflow:hidden;">
          <summary style="cursor:pointer;padding:10px 14px;font-weight:800;display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
            <span>${esc(name)} 선생님</span>
            <span style="font-size:12.5px;font-weight:600;color:${n >= rowsAll.length ? '#2E9E5B' : '#D97B1A'};">${n} / ${rowsAll.length}명 입력</span>
            ${avg ? `<span style="font-size:12.5px;font-weight:600;color:var(--muted);">평균 ${avg}점</span>` : ''}
          </summary>
          <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;">
            <thead><tr>${['학생', '학년', '학교', '반', '저장된 점수', '입력', '입력한 사람', '입력 시각'].map((h) => `<th style="${td}font-size:12px;color:var(--muted);font-weight:700;">${h}</th>`).join('')}</tr></thead>
            <tbody>${rows.map((s) => {
              const r = st.saved[s.id], c = cur(s.id), dirty = !!st.draft[s.id];
              const score = !r ? '<span style="color:#D64545;font-weight:700;">미입력</span>'
                : r.status === '응시' ? `<b>${esc(r.score)}점</b>` : `<span style="color:#D97B1A;font-weight:700;">${esc(r.status)}</span>`;
              const sid = esc(s.id);
              const input = `<span style="display:inline-flex;gap:5px;align-items:center;">
                <select style="${inS}" onchange="xsEdit('${sid}','status',this.value)">${STATUS.map((o) => `<option${c.status === o ? ' selected' : ''}>${o}</option>`).join('')}</select>
                <input type="number" inputmode="decimal" min="0" max="100" step="0.1" placeholder="점수" value="${esc(c.status === '응시' ? c.score : '')}" ${c.status === '응시' ? '' : 'disabled'}
                  style="${inS}width:70px;text-align:right;font-weight:700;" oninput="xsEdit('${sid}','score',this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();xsSave('${sid}',true);}">
                <span style="font-size:12px;color:var(--muted);">점</span>
                <button type="button" class="btn btn-secondary btn-sm xs-save" onclick="xsSave('${sid}')" ${dirty ? '' : 'disabled'}>저장</button></span>`;
              return `<tr data-xs="${sid}" style="${dirty ? 'background:rgba(245,197,24,0.12);' : r ? '' : 'background:rgba(214,69,69,0.04);'}"><td style="${td}font-weight:700;">${esc(s.name)}</td><td style="${td}">${esc(s.grade || '')}</td><td style="${td}">${esc(s.school || '')}</td><td style="${td}">${esc(s.classGroup || '')}</td><td style="${td}">${score}</td><td style="${td}">${input}</td><td style="${td}color:var(--muted);">${esc(byWho(r))}</td><td style="${td}color:var(--muted);">${r ? esc(when(r.updatedAt)) : ''}</td></tr>`;
            }).join('')}</tbody></table></div>
        </details>`;
      }).join('');
      return `<div style="margin:16px 0 8px;font-size:15px;font-weight:800;color:${brColor(b)};">${b} <span style="font-size:12.5px;font-weight:600;color:var(--muted);">${done} / ${list.length}명 입력</span></div>`
        + (blocks || '<div style="color:var(--muted);font-size:13px;padding:8px 2px;">해당하는 학생이 없습니다.</div>');
    }).join('');
    document.getElementById('xs-list').innerHTML = html;
    syncAllBtn();
  }
})();
