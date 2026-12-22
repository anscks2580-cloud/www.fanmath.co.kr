'use strict';
/* ═══════════════════════════════════════════════════════════
   전화상담 요청 조회 (관리부) — 2026.12.22
   - 학부모가 학부모 앱에서 담당 선생님께 보낸 전화상담 요청(phoneConsults)을 관리부가 볼 수 있게 함
   - 조회만 함: 요청 목록 · 답했는지 · 주고받은 글. 답은 지금처럼 담당 선생님이 선생님 화면에서 함
   - 평촌관 · 산본관 구분, 「답 기다림」 먼저
   (모든 파일은 같은 전역 범위를 공유합니다 — admin/js/00-firebase.js)
   ═══════════════════════════════════════════════════════════ */
let pcsAll = [], pcsBranch = '', pcsState = 'wait', pcsOpen = '';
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
  if (last && last.role === 'teacher') return { k: 'replied', t: '선생님 답함', c: '#2F7FD6' };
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
      ${chip("pcsSetState('wait')", `답 기다림 ${cnt.wait}`, pcsState === 'wait')}${chip("pcsSetState('replied')", `선생님 답함 ${cnt.replied}`, pcsState === 'replied')}${chip("pcsSetState('done')", `상담 완료 ${cnt.done}`, pcsState === 'done')}${chip("pcsSetState('cancel')", `취소 ${cnt.cancel}`, pcsState === 'cancel')}${chip("pcsSetState('all')", `전체 ${inBr.length}`, pcsState === 'all')}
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
        <div style="padding:8px 11px;border-radius:8px;background:rgba(30,24,56,0.04);"><div style="font-size:11.5px;color:var(--muted);margin-bottom:2px;">학부모 요청 내용</div><div style="font-size:13px;white-space:pre-wrap;line-height:1.6;">${pcsEsc(c.message || '')}</div></div>
        ${thread || '<div style="font-size:12.5px;color:var(--muted);margin-top:8px;">아직 선생님 답글이 없습니다.</div>'}
      </div>` : ''}
    </div>`;
  }).join('') + '<div style="font-size:12px;color:var(--muted);margin-top:8px;">줄을 누르면 요청 내용과 주고받은 글이 펼쳐집니다. 답은 담당 선생님이 선생님 화면 「전화상담」에서 합니다.</div>';
}
