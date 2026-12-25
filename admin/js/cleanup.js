'use strict';
/* ═══════════════════════════════════════════════════════════
   기간 지난 신청 정보 정리 (상담 › 신청 정보 정리) — 2026.12.25 · 원장 계정만
   - 개인정보처리방침의 보관 기간이 지난 신청을 평촌관 · 산본관별로 모아 보여 주고, 고른 것만 지움 (되돌릴 수 없음 · 자동으로 지우지 않음)
       · 상담 신청(consultForms) · 신청 알림 사본: 신청일부터 1년. 상담을 지우면 딸린 설문(learningProfiles)도 함께 지움
       · 수리논술 상담 · 공개특강 · 설명회 · 설명회 뒤 상담: 2026.12.31까지 받은 것은 3개월, 2027.1.1부터는 1년
         (처음 안내는 「끝난 뒤 3개월 이내」 — 끝난 날이 기록에 없어 더 이른 신청일로 계산)
   - 재원생(학부모 · 학생 번호가 같은 경우)의 신청은 빼고 따로 건수만 보여 줌
   - 퇴원 1년이 지난 학생은 목록만 보여 줌 (수강료 기록은 법에 따라 5년 보관이라 여기서 지우지 않음)
   ═══════════════════════════════════════════════════════════ */
(function () {
  const CUT = Date.parse('2027-01-01T00:00:00+09:00'), BR = ['평촌관', '산본관'];
  const LABEL = { form: '상담 신청', consult: '상담 신청 알림 사본', nonsul: '수리논술 상담', openclass: '공개특강', seminar: '설명회 신청 알림 사본', seminarFollowup: '설명회 뒤 상담 알림 사본', rsvp: '설명회 신청', follow: '설명회 뒤 상담' };
  const YEAR_ONLY = ['form', 'consult'];
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dg = (v) => { const d = String(v || '').replace(/[^0-9]/g, ''); return d.startsWith('82') ? '0' + d.slice(2) : d; };
  const ms = (t) => (!t ? 0 : t.toMillis ? t.toMillis() : t.seconds ? t.seconds * 1000 : typeof t === 'string' ? Date.parse(t) || 0 : 0);
  const day = (m) => { const d = new Date(m + 9 * 3600e3), p = (n) => String(n).padStart(2, '0'); return `${d.getUTCFullYear()}.${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())}`; };
  const plus = (m, mon) => { const d = new Date(m + 9 * 3600e3), k = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + mon); d.setUTCDate(Math.min(k, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return d.getTime() - 9 * 3600e3; };
  const due = (kind, at) => plus(at, YEAR_ONLY.includes(kind) || at >= CUT ? 12 : 3);
  const brOf = (s) => (/산본/.test(s || '') ? '산본관' : /평촌/.test(s || '') ? '평촌관' : '관 미지정');
  let rows = [], profs = {}, kept = {}, noDate = 0, outs = [], br = '평촌관', sel = new Set(), busy = false;

  window.initCleanupTab = async function () {
    const box = document.getElementById('cleanupBody'); if (!box) return;
    box.innerHTML = '<div style="color:var(--muted);font-size:13px;">불러오는 중...</div>'; sel = new Set();
    try {
      const get = (c) => getDocs(collection(db, c));
      const [st, cf, oa, rs, fu, lp] = await Promise.all(['students', 'consultForms', 'officeAlerts', 'seminarRsvps', 'seminarFollowups', 'learningProfiles'].map(get));
      const phones = new Set(); outs = []; const now = Date.now();
      st.forEach((d) => { const s = d.data();
        if (s.status === '퇴원') { const l = Date.parse(String(s.leaveDate || '').slice(0, 10) + 'T00:00:00+09:00'); if (l && plus(l, 12) <= now) outs.push({ name: s.name || '', branch: brOf(s.branch), at: l }); return; }
        [s.phone, s.studentPhone, s.parentPhone, s.parentPhone2, s.payPhone].map(dg).forEach((p) => { if (p.length >= 9) phones.add(p); }); });
      profs = {}; lp.forEach((d) => { const c = d.data().consultId || String(d.id).replace(/_(parent|student)$/, ''); (profs[c] = profs[c] || []).push(d.id); });
      rows = []; kept = {}; noDate = 0;
      const add = (col, id, kind, x, name, branch, nums) => {
        const at = ms(x.createdAt); if (!at) { noDate++; return; }
        const until = due(kind, at); if (until > now) return;
        if (nums.map(dg).some((p) => phones.has(p))) { kept[branch] = (kept[branch] || 0) + 1; return; }
        rows.push({ key: col + '/' + id, col, id, kind, name, branch, at, until });
      };
      cf.forEach((d) => { const x = d.data(); add('consultForms', d.id, 'form', x, x.studentName || '이름 없음', brOf(x.branch), [x.parentPhone, x.studentPhone]); });
      rs.forEach((d) => { const x = d.data(); add('seminarRsvps', d.id, 'rsvp', x, x.studentName || x.parentName || '이름 없음', brOf(x.branch), [x.parentPhone, x.studentPhone]); });
      fu.forEach((d) => { const x = d.data(); add('seminarFollowups', d.id, 'follow', x, x.studentName || x.parentName || '이름 없음', brOf(x.branch), [x.parentPhone]); });
      oa.forEach((d) => { const x = d.data(); if (!LABEL[x.kind]) return;
        const t = String(x.text || ''), b = x.kind === 'nonsul' ? '평촌관' : x.kind === 'openclass' ? '산본관' : brOf(t);
        const m = /학생[^:\n]*:\s*([^\n/(]+)/.exec(t) || /이름[^:\n]*:\s*([^\n/(]+)/.exec(t);
        add('officeAlerts', d.id, x.kind, x, m ? m[1].trim() : t.split('\n').filter(Boolean).slice(1, 2).join('').slice(0, 30) || '이름 없음', b, t.match(/01[0-9][-. ]?[0-9]{3,4}[-. ]?[0-9]{4}/g) || []); });
      rows.sort((a, b) => a.until - b.until); outs.sort((a, b) => a.at - b.at);
      draw();
    } catch (e) { console.error(e); box.innerHTML = `<div style="color:#D64545;font-size:13px;">불러오기 오류: ${esc(e.message)}</div>`; }
  };
  const mine = () => rows.filter((r) => r.branch === br);
  const btn = (on, js, t, x = '') => `<button type="button" class="btn${on ? ' btn-primary' : ''}" aria-pressed="${on}" onclick="${js}" style="padding:7px 13px;font-size:13px;" ${x}>${t}</button>`;
  window.cluBranch = (b) => { if (busy) return; br = b; sel = new Set(); draw(); };
  window.cluPick = (k, on) => { if (on) sel.add(k); else sel.delete(k); draw(); };
  window.cluAll = (on) => { sel = new Set(on ? mine().map((r) => r.key) : []); draw(); };
  function draw() {
    const names = BR.concat(rows.some((r) => r.branch === '관 미지정') ? ['관 미지정'] : []), m = mine(), o = outs.filter((x) => x.branch === br);
    const td = 'padding:9px 10px;border-bottom:1px solid rgba(30,24,56,.08);text-align:left;';
    document.getElementById('cleanupBody').innerHTML = `
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">${names.map((b) => btn(b === br, `cluBranch('${b}')`, `${b} ${rows.filter((r) => r.branch === b).length}건`)).join('')}</div>
      ${m.length ? `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px;">
        <label style="font-size:13.5px;display:flex;gap:6px;align-items:center;min-height:36px;"><input type="checkbox" ${sel.size === m.length ? 'checked' : ''} onchange="cluAll(this.checked)" style="width:18px;height:18px;">모두 고르기</label>
        <button type="button" class="btn" onclick="cluDelete()" ${sel.size && !busy ? '' : 'disabled'} style="padding:8px 14px;font-size:13px;background:#C0392B;color:#fff;border-color:#C0392B;${sel.size && !busy ? '' : 'opacity:.45;'}">고른 ${sel.size}건 지우기</button></div>
      <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:13.5px;"><thead><tr>${['', '이름', '종류', '신청일', '보관 기한'].map((h) => `<th scope="col" style="${td}font-size:12.5px;">${h || '<span style="font-size:12.5px;">선택</span>'}</th>`).join('')}</tr></thead><tbody>
        ${m.map((r) => `<tr><td style="${td}"><input type="checkbox" aria-label="${esc(r.name)} ${LABEL[r.kind]} 고르기" ${sel.has(r.key) ? 'checked' : ''} onchange="cluPick('${esc(r.key)}',this.checked)" style="width:18px;height:18px;"></td><td style="${td}font-weight:700;white-space:nowrap;">${esc(r.name)}</td><td style="${td}">${LABEL[r.kind]}</td><td style="${td}white-space:nowrap;">${day(r.at)}</td><td style="${td}white-space:nowrap;">${day(r.until)}</td></tr>`).join('')}</tbody></table></div>`
        : '<div style="font-size:13.5px;padding:10px 0;">보관 기한이 지난 신청이 없습니다.</div>'}
      <div style="font-size:12.5px;color:var(--muted);line-height:1.8;margin-top:12px;">${kept[br] ? `재원생과 번호가 같아 뺀 신청 ${kept[br]}건<br>` : ''}${noDate ? `신청일이 없어 계산하지 못한 기록 ${noDate}건 (평촌관 · 산본관 합계)` : ''}</div>
      <details style="margin-top:14px;"><summary style="cursor:pointer;font-size:13.5px;font-weight:700;">퇴원한 지 1년이 지난 학생 ${o.length}명 (${br})</summary>
        <div style="font-size:12.5px;color:var(--muted);line-height:1.7;margin:8px 0;">확인용 목록입니다. 수강료 기록은 5년 보관해야 해서 여기서 지우지 않습니다.</div>
        ${o.map((x) => `<div style="font-size:13.5px;padding:5px 0;">${esc(x.name)} · 퇴원 ${day(x.at)}</div>`).join('')}</details>`;
  }
  window.cluDelete = async () => {
    const pick = mine().filter((r) => sel.has(r.key)); if (!pick.length || busy) return;
    if (!confirm(`${br} 신청 ${pick.length}건을 지울까요?\n\n지우면 되돌릴 수 없습니다. 상담 신청은 딸린 설문도 함께 지워집니다.`)) return;
    busy = true; draw(); let ok = 0; const bad = [];
    for (const r of pick) {
      try {
        if (r.col === 'consultForms') for (const p of profs[r.id] || []) await deleteDoc(doc(db, 'learningProfiles', p));
        await deleteDoc(doc(db, r.col, r.id)); ok++; rows = rows.filter((x) => x.key !== r.key); sel.delete(r.key);
      } catch (e) { console.error('[정리]', r.key, e); bad.push(r.name); }
    }
    busy = false; draw();
    alert(`${ok}건을 지웠습니다.${bad.length ? `\n지우지 못한 ${bad.length}건은 목록에 남아 있습니다: ${bad.slice(0, 5).join(', ')}` : ''}`);
  };
})();
