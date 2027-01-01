// ══ 월간 보고서 가산점 고치기 (2027.01) — 선생님 「보고서 검수」 · 관리자 「월간 보고서 만들기」 공용 ══
// 자동으로 계산된 가산점이 기본값. 항목 이름 · 이유 · 점수를 자유롭게 고치고, 더하고, 뺄 수 있음 (개수 · 점수 제한 없음)
// openBonusEditor({ rep, save }) — save(patch): studentReports 문서에 그대로 updateDoc 할 값
import { scoreWith } from './report-calc.js?v=1799000000';
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function openBonusEditor({ rep, save }) {
  const s = rep.summary || {};
  if (s.base == null) { alert('채점된 기록이 없거나 예전 기준으로 만든 보고서라 가산점을 고칠 수 없습니다.'); return; }
  let rows = (s.bonusItems || []).map((b) => ({ ...b }));
  const auto = s.bonusAuto || s.bonusItems || [];
  const dlg = document.createElement('dialog');
  dlg.style.cssText = 'width:min(620px,94vw);max-height:90vh;overflow:auto;margin:auto;border:0;border-radius:14px;padding:20px;color:#1A1230;background:#fff;font-family:inherit;box-shadow:0 20px 60px rgba(0,0,0,.3);';
  const inp = 'padding:9px 10px;border:1px solid #D8D3E6;border-radius:8px;font-size:14px;font-family:inherit;color:#1A1230;background:#fff;min-width:0;box-sizing:border-box;';
  const btn = 'padding:10px 14px;border-radius:8px;font-size:13.5px;font-family:inherit;cursor:pointer;border:1px solid #D8D3E6;background:#fff;color:#1A1230;';
  const sum = () => { const x = scoreWith(s, rows); dlg.querySelector('[data-sum]').innerHTML = `기본 ${s.base}점 + 가산 ${x.bonus}점 = <b style="color:#5B3FA6;">${x.score}점 · ${x.gradeBand}등급</b>`; };
  const draw = () => {
    dlg.innerHTML = `
      <div style="font-size:17px;font-weight:800;">${esc(rep.studentName)} 학생 가산점</div>
      <div style="font-size:12.5px;color:#6B6580;margin:4px 0 14px;line-height:1.6;">자동으로 계산된 값이 들어 있습니다. 자유롭게 고치거나 더하고 뺄 수 있습니다. 적은 항목과 이유는 학부모 보고서에 그대로 보입니다.</div>
      ${rows.map((b, i) => `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;">
        <input data-i="${i}" data-k="name" value="${esc(b.name)}" placeholder="항목 (예: 수업 태도)" aria-label="항목" style="${inp}flex:1 1 110px;">
        <input data-i="${i}" data-k="why" value="${esc(b.why)}" placeholder="이유" aria-label="이유" style="${inp}flex:3 1 190px;">
        <input data-i="${i}" data-k="point" value="${esc(b.point)}" type="number" min="0" step="1" inputmode="numeric" aria-label="점수" style="${inp}width:66px;text-align:right;">
        <button type="button" data-del="${i}" style="${btn}padding:9px 11px;">빼기</button></div>`).join('') || '<div style="color:#6B6580;font-size:13px;padding:10px 0;">가산점이 없습니다.</div>'}
      <div style="display:flex;gap:8px;flex-wrap:wrap;"><button type="button" data-add style="${btn}">+ 항목 더하기</button><button type="button" data-auto style="${btn}">자동 계산값으로 되돌리기</button></div>
      <div data-sum style="margin:16px 0;padding:12px;background:#F6F5FA;border-radius:10px;font-size:15px;"></div>
      <div data-err style="color:#C8541F;font-size:13px;margin-bottom:8px;"></div>
      <div style="display:flex;gap:8px;justify-content:flex-end;"><button type="button" data-close style="${btn}">닫기</button><button type="button" data-save style="${btn}background:#5B3FA6;color:#fff;border-color:#5B3FA6;font-weight:700;">저장</button></div>`;
    sum();
  };
  dlg.addEventListener('input', (e) => { const { i, k } = e.target.dataset; if (i == null) return; rows[i][k] = k === 'point' ? Number(e.target.value) : e.target.value; sum(); });
  dlg.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.del != null) { rows.splice(Number(b.dataset.del), 1); draw(); }
    else if ('add' in b.dataset) { rows.push({ name: '', why: '', point: 1 }); draw(); dlg.querySelector(`[data-i="${rows.length - 1}"]`).focus(); }
    else if ('auto' in b.dataset) { rows = auto.map((x) => ({ ...x })); draw(); }
    else if ('close' in b.dataset) dlg.close();
    else if ('save' in b.dataset) {
      const err = dlg.querySelector('[data-err]');
      const items = rows.map((x) => ({ name: String(x.name || '').trim(), why: String(x.why || '').trim(), point: Number(x.point) }));
      if (items.some((x) => !x.name)) { err.textContent = '항목 이름을 적어 주세요.'; return; }
      if (items.some((x) => !Number.isFinite(x.point) || x.point < 0)) { err.textContent = '점수는 0 이상의 숫자로 적어 주세요.'; return; }
      const x = scoreWith(s, items), edited = JSON.stringify(items) !== JSON.stringify(auto.map((a) => ({ name: a.name, why: a.why, point: a.point })));
      b.disabled = true; b.textContent = '저장 중...';
      try {
        await save({ 'summary.bonusItems': items, 'summary.bonus': x.bonus, 'summary.score': x.score, 'summary.gradeBand': x.gradeBand, 'summary.bonusEdited': edited, 'summary.bonusAuto': auto });
        dlg.close();
      } catch (ex) { err.textContent = '저장 오류: ' + ex.message; b.disabled = false; b.textContent = '저장'; }
    }
  });
  dlg.addEventListener('close', () => dlg.remove());
  document.body.appendChild(dlg); draw(); dlg.showModal();
}
