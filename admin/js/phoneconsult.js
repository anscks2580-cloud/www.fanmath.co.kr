'use strict';
/* ═══════════════════════════════════════════════════════════
   전화상담 요청 조회 (관리부) — 2026.12.22
   - 학부모가 학부모 앱에서 담당 선생님께 보낸 전화상담 요청(phoneConsults)을 관리부가 볼 수 있게 함
   - 요청 목록 · 답했는지 · 주고받은 글. 답은 지금처럼 담당 선생님이 선생님 화면에서 함
   - (2027.01.01) 담당 선생님이 없는 요청은 답할 사람이 없으므로 관리부가 여기서 답글 · 상담 완료 처리. 학부모 번호도 보임
   - 평촌관 · 산본관 구분, 「답 기다림」 먼저
   (모든 파일은 같은 전역 범위를 공유합니다 — admin/js/00-firebase.js)
   ═══════════════════════════════════════════════════════════ */
let pcsAll = [], pcsBranch = '', pcsState = 'wait', pcsOpen = '', pcsBusy = false;
const pcsDraft = {};   // 쓰다 만 답글 (목록을 다시 그려도 남게)
const pcsMine = (c) => !c.teacherUid && c.status !== 'canceled';   // 관리부가 답할 요청 = 담당 선생님 없음
const pcsEsc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pcsDate = (ds) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ds || ''); if (!m) return ds || ''; const d = new Date(+m[1], +m[2] - 1, +m[3]); return `${+m[2]}/${+m[3]}(${'일월화수목금토'[d.getDay()]})`; };
const pcsTime = (t) => { const [h, m] = String(t || '').split(':').map(Number); if (isNaN(h)) return t || ''; return `${h < 12 ? '오전' : '오후'} ${h > 12 ? h - 12 : h}시${m ? ' ' + m + '분' : ''}`; };
const pcsWhen = (v) => { try { const d = v && v.toDate ? v.toDate() : (v ? new Date(v) : null); return d && !isNaN(d) ? `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : ''; } catch (e) { return ''; } };
const pcsBr = (b) => String(b || '').includes('산본') ? '산본관' : String(b || '').includes('평촌') ? '평촌관' : (b || '관 미지정');
// 상태: 취소 / 상담 완료 / 선생님이 답함 / 답 기다림 (학부모가 마지막으로 글을 남긴 경우도 답 기다림)
function pcsStatus(c) {
  const rs = Array.isArray(c.replies) ? c.replies : [];
  if (c.status === 'canceled') return { k: 'cancel', t: '학부모 취소', c: '#6B6489' };
  if (c.status === 'done') return { k: 'done', t: '상담 완료', c: '#2E9E5B' };
  const last = rs[rs.length - 1];
  if (last && last.role === 'teacher') return { k: 'replied', t: c.teacherUid ? '선생님 답함' : '답함', c: '#2F7FD6' };
  return { k: 'wait', t: rs.length ? '답 기다림 (학부모 추가 글)' : '답 기다림', c: '#D64545' };
}

window.initPhoneConsultTab = async function () {
  const box = document.getElementById('pcsBody'); if (!box) return;
  box.innerHTML = '<div style="color:var(--muted);padding:18px;text-align:center;">불러오는 중…</div>';
  try {
    const snap = await getDocs(collection(db, 'phoneConsults'));
    pcsAll = []; snap.forEach((d) => pcsAll.push({ id: d.id, ...d.data() }));
    pcsAll.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    pcsRender();
  } catch (e) { box.innerHTML = `<div style="color:#D64545;padding:14px;">불러오지 못했습니다: ${pcsEsc(e.message)}</div>`; }
};
window.pcsSetBranch = (v) => { pcsBranch = v; pcsRender(); };
window.pcsSetState = (v) => { pcsState = v; pcsRender(); };
window.pcsToggle = (id) => { pcsOpen = pcsOpen === id ? '' : id; pcsRender(); };

// 학부모 번호 — 요청에 적힌 번호, 없으면 학생 정보의 학부모 번호
function pcsPhone(c) {
  const s = (typeof studentsCache !== 'undefined' ? studentsCache : []).find((x) => x.id === c.studentId) || {};
  const d = String(c.phone || s.parentPhone || '').replace(/[^0-9]/g, '');
  return d.length === 11 ? d.replace(/(\d{3})(\d{4})(\d{4})/, '$1-$2-$3') : d.length === 10 && !d.startsWith('02') ? d.replace(/(\d{3})(\d{3})(\d{4})/, '$1-$2-$3') : d;
}
// 답글 · 완료 (담당 선생님 없는 요청만) — 저장 모양은 선생님 화면과 같게 → 학부모 앱에 보이고 알림도 감
async function pcsSave(id, make, okMsg) {
  const c = pcsAll.find((x) => x.id === id); if (!c || !pcsMine(c) || pcsBusy) return;
  pcsBusy = true;
  try {
    const ref = doc(db, 'phoneConsults', id), now = await getDoc(ref);   // 그사이 학부모가 취소했거나 다른 직원이 처리했는지 확인
    const cur = now.exists() ? now.data() : null;
    if (!cur || cur.status === 'canceled' || cur.teacherUid) { showToast('그사이 요청이 바뀌어 저장하지 않았습니다. 목록을 다시 불러옵니다.', 'error'); await initPhoneConsultTab(); return; }
    await updateDoc(ref, { ...make(), readByTeacher: true, updatedAt: Timestamp.now() });
    delete pcsDraft[id];
    showToast(okMsg, 'success');
    await initPhoneConsultTab();
  } catch (e) { showToast('저장하지 못했습니다: ' + e.message, 'error'); }
  finally { pcsBusy = false; }
}
window.pcsSend = function (id) {
  const text = String(pcsDraft[id] || '').trim();
  if (!text) { showToast('답글 내용을 적어 주세요.', 'error'); return; }
  return pcsSave(id, () => ({ replies: arrayUnion({ role: 'teacher', uid: (window.currentAdmin || {}).uid || '', name: '관리부', text, at: new Date().toISOString() }), status: 'replied', readByParent: false }), '답글을 보냈습니다. 학부모님 앱으로 알림이 갑니다.');
};
window.pcsDone = function (id) {
  if (String(pcsDraft[id] || '').trim() && !confirm('쓰던 답글은 보내지지 않습니다. 상담 완료로 바꿀까요?')) return;
  return pcsSave(id, () => ({ status: 'done', doneAt: Timestamp.now() }), '상담 완료로 바꿨습니다.');
};
window.pcsType = (id, v) => { pcsDraft[id] = v; };
function pcsForm(c) {
  if (!pcsMine(c) || c.status === 'done') return '';
  const id = pcsEsc(c.id);
  return `<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border-soft);">
        <div style="font-size:12px;color:var(--muted);margin-bottom:6px;">담당 선생님이 없는 학생입니다. 관리부에서 답글을 보내거나, 전화를 드린 뒤 「상담 완료」를 눌러 주세요.</div>
        <textarea class="form-input" rows="3" maxlength="1000" placeholder="언제 연락드릴지 남겨 주세요" oninput="pcsType('${id}', this.value)" style="width:100%;box-sizing:border-box;font-family:inherit;font-size:13px;">${pcsEsc(pcsDraft[c.id] || '')}</textarea>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:8px;">
          <button type="button" class="btn btn-secondary btn-sm" onclick="pcsDone('${id}')">상담 완료</button>
          <button type="button" class="btn btn-primary btn-sm" onclick="pcsSend('${id}')">답글 보내기</button>
        </div></div>`;
}

function pcsRender() {
  const box = document.getElementById('pcsBody'); if (!box) return;
  const inBr = pcsAll.filter((c) => !pcsBranch || pcsBr(c.branch) === pcsBranch);
  const cnt = { wait: 0, replied: 0, done: 0, cancel: 0 };
  inBr.forEach((c) => { cnt[pcsStatus(c).k]++; });
  const list = inBr.filter((c) => pcsState === 'all' || pcsStatus(c).k === pcsState);
  const chip = (v, label, on) => `<button type="button" class="notice-target-btn${on ? ' active' : ''}" onclick="${v}">${label}</button>`;
  const head = `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
      ${chip("pcsSetBranch('')", '전체', !pcsBranch)}${chip("pcsSetBranch('평촌관')", '평촌관', pcsBranch === '평촌관')}${chip("pcsSetBranch('산본관')", '산본관', pcsBranch === '산본관')}
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
      ${chip("pcsSetState('wait')", `답 기다림 ${cnt.wait}`, pcsState === 'wait')}${chip("pcsSetState('replied')", `답함 ${cnt.replied}`, pcsState === 'replied')}${chip("pcsSetState('done')", `상담 완료 ${cnt.done}`, pcsState === 'done')}${chip("pcsSetState('cancel')", `취소 ${cnt.cancel}`, pcsState === 'cancel')}${chip("pcsSetState('all')", `전체 ${inBr.length}`, pcsState === 'all')}
    </div>`;
  if (!list.length) { box.innerHTML = head + '<div style="color:var(--muted);font-size:13px;padding:14px 2px;">해당하는 전화상담 요청이 없습니다.</div>'; return; }
  box.innerHTML = head + list.map((c) => {
    const st = pcsStatus(c), rs = Array.isArray(c.replies) ? c.replies : [], open = pcsOpen === c.id;
    const thread = rs.map((m) => `<div style="margin-top:6px;padding:8px 11px;border-radius:8px;background:${m.role === 'teacher' ? 'rgba(91,63,166,0.07)' : 'rgba(30,24,56,0.04)'};">
        <div style="font-size:11.5px;color:var(--muted);margin-bottom:2px;">${m.role === 'teacher' ? pcsEsc(m.name || '선생님') : '학부모'} · ${pcsEsc(pcsWhen(m.at))}</div>
        <div style="font-size:13px;white-space:pre-wrap;line-height:1.6;">${pcsEsc(m.text || '')}</div></div>`).join('');
    return `<div style="border:1px solid var(--border-soft);border-radius:10px;padding:12px 14px;margin-bottom:8px;">
      <div onclick="pcsToggle('${pcsEsc(c.id)}')" style="cursor:pointer;display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
        <span style="font-size:11.5px;font-weight:700;color:${pcsBr(c.branch) === '산본관' ? '#C99A0A' : '#5B3FA6'};">${pcsEsc(pcsBr(c.branch))}</span>
        <b style="font-size:14px;">${pcsEsc(c.studentName || '')}</b>
        <span style="font-size:12px;color:var(--muted);">${pcsEsc([c.grade, c.classGroup].filter(Boolean).join(' · '))}</span>
        <span style="font-size:12.5px;">담당 ${pcsEsc(c.teacherName || '없음')}</span>
        <span style="font-size:12.5px;">희망 ${pcsEsc(pcsDate(c.date))} ${pcsEsc(pcsTime(c.time))}</span>
        <span style="margin-left:auto;font-size:12px;font-weight:700;color:${st.c};">${st.t}</span>
        <span style="font-size:11.5px;color:var(--muted);">요청 ${pcsEsc(pcsWhen(c.createdAt))}</span>
      </div>
      ${open ? `<div style="margin-top:10px;">
        <div style="font-size:13px;margin-bottom:8px;">학부모 번호 ${pcsPhone(c) ? `<a href="tel:${pcsPhone(c).replace(/-/g, '')}" style="font-weight:700;">${pcsPhone(c)}</a>` : '<b>등록된 번호 없음</b>'}</div>
        <div style="padding:8px 11px;border-radius:8px;background:rgba(30,24,56,0.04);"><div style="font-size:11.5px;color:var(--muted);margin-bottom:2px;">학부모 요청 내용</div><div style="font-size:13px;white-space:pre-wrap;line-height:1.6;">${pcsEsc(c.message || '')}</div></div>
        ${thread || '<div style="font-size:12.5px;color:var(--muted);margin-top:8px;">아직 답글이 없습니다.</div>'}
        ${pcsForm(c)}
      </div>` : ''}
    </div>`;
  }).join('') + '<div style="font-size:12px;color:var(--muted);margin-top:8px;">줄을 누르면 요청 내용과 주고받은 글이 펼쳐집니다. 답은 담당 선생님이 선생님 화면 「전화상담」에서 합니다. 담당 선생님이 없는 요청은 관리부가 여기서 답합니다.</div>';
}
