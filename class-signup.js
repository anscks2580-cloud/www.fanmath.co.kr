/* ═══════════════════════════════════════════════════════════
   학부모 앱 「보충 신청」 (2026.12.24) — parent.html 에서 불러 씀
   · 관리부가 연 보충 · 추가 클리닉 신청에서 원하는 시간을 골라 신청 · 바꾸기 · 취소
   · 자료는 서버 함수 classSignup 이 우리 아이 것만 돌려줌 (정원도 서버가 확인). 신청할 것이 없으면 탭도 안내도 보이지 않음
   · 관리 화면: admin/js/classsignup.js · 서버: songmath-functions/functions/classSignup.js
   ═══════════════════════════════════════════════════════════ */
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const W = '일월화수목금토';
export const csuDay = (ds) => { const [y, m, d] = String(ds).split('-').map(Number); return `${m}월 ${d}일(${W[new Date(y, m - 1, d).getDay()]})`; };
export const csuTime = (t) => { const [h, m] = String(t).split(':').map(Number); return `${h < 12 ? '오전' : '오후'} ${h > 12 ? h - 12 : h}시${m ? ` ${m}분` : ''}`; };
const range = (s) => `${csuTime(s.s)} ~ ${csuTime(s.e)}`;
const until = (ms) => { const k = new Date(ms + 9 * 3600e3); return `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일(${W[k.getUTCDay()]}) ${csuTime(`${k.getUTCHours()}:${k.getUTCMinutes()}`)}`; };
const kindName = (e) => (e.kind === 'clinic' ? '추가 클리닉' : '보충');

const CSS = `.su-ban{display:flex;align-items:center;gap:12px;width:100%;text-align:left;border:0;border-radius:16px;background:var(--accent);color:#fff;padding:15px 16px;margin-bottom:12px;font-family:inherit;cursor:pointer}
.su-ban b{display:block;font-size:15.5px;font-weight:800}.su-ban span{font-size:12.5px;opacity:.85}.su-ban i{margin-left:auto;flex:none;font-style:normal;background:#F5C518;color:#1A1230;border-radius:10px;padding:9px 13px;font-size:13.5px;font-weight:800}
.su-meta{font-size:13px;color:var(--ink-2);margin:-2px 0 12px}.su-meta b{color:var(--warn)}.su-note{font-size:13.5px;line-height:1.65;color:var(--ink-2);background:var(--paper);border-radius:12px;padding:11px 13px;margin-bottom:12px;white-space:pre-wrap}
.su-mine{border:1.5px solid #BFE3CD;background:var(--good-soft);border-radius:14px;padding:13px 15px;margin-bottom:12px}.su-mine small{display:block;font-size:12.5px;font-weight:700;color:var(--good)}.su-mine b{font-size:17px}
.su-slot{display:flex;align-items:center;gap:10px;width:100%;min-height:58px;text-align:left;border:1.5px solid var(--line);background:#fff;border-radius:14px;padding:11px 14px;margin-bottom:8px;font-family:inherit;color:var(--ink);cursor:pointer}
.su-slot b{display:block;font-size:15.5px;font-weight:800}.su-slot small{font-size:12.5px;color:var(--muted)}.su-slot em{margin-left:auto;flex:none;font-style:normal;font-size:12.5px;font-weight:800;color:var(--good)}
.su-slot.on{border-color:var(--accent);background:var(--accent-soft)}.su-slot:disabled{background:var(--paper);color:var(--muted);cursor:default}.su-slot:disabled em{color:var(--muted)}
.su-go{width:100%;border:0;border-radius:13px;background:var(--accent);color:#fff;padding:15px;font-size:15.5px;font-weight:800;font-family:inherit;cursor:pointer;margin-top:4px}.su-go:disabled{background:#CFCADB;cursor:default}
.su-x{display:block;margin:10px auto 0;border:0;background:none;color:var(--muted);font-size:13px;font-weight:700;text-decoration:underline;padding:8px 14px;font-family:inherit;cursor:pointer}.su-err{background:var(--warn-soft);color:var(--warn);border-radius:12px;padding:11px 13px;font-size:13.5px;font-weight:700;margin-bottom:12px}`;

// call(자료) → 서버 답 · child() 지금 보는 아이 · can() 신청할 수 있는 화면인지(학부모 본인) · redraw() 화면 다시 그리기
export function makeSignup({ call, child, can, redraw, tab }) {
  let events = [], state = 'idle', forId = '', busy = '', err = {}, pick = {}, editing = {};
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const open = () => events.filter((e) => !e.over && !e.mine);
  async function load(quiet) {
    if (!can() || !child()) { events = []; state = 'done'; return; }
    const id = child().id, was = forId === id ? JSON.stringify(events) : '[]';
    if (forId !== id) { events = []; pick = {}; editing = {}; err = {}; forId = id; state = 'loading'; }
    try { const r = await call({ op: 'list', studentId: id }); if (!child() || child().id !== id) return; events = (r && r.events) || []; state = 'done'; }
    catch (e) { console.warn('[보충 신청]', e.message); if (!child() || child().id !== id) return; state = quiet && events.length ? 'done' : 'fail'; }
    if (tab() === 'signup' || JSON.stringify(events) !== was) redraw();   // 바뀐 것이 없으면 보던 화면을 건드리지 않음
  }
  async function act(op, eid, slotId) {
    if (busy) return;
    const sid = child().id;
    busy = eid; err[eid] = ''; redraw();
    try { await call({ op, eventId: eid, studentId: sid, slotId }); delete pick[eid]; editing[eid] = false; }
    catch (e) { err[eid] = e.code && !/internal|unavailable|deadline/.test(e.code) ? e.message : '연결이 원활하지 않습니다. 잠시 뒤 다시 눌러 주세요.'; delete pick[eid]; }
    busy = '';
    await load(true); redraw();
  }
  window.suPick = (eid, sl) => { if (!busy) { pick[eid] = sl; err[eid] = ''; redraw(); } };
  window.suGo = (eid) => { if (pick[eid]) act('apply', eid, pick[eid]); };
  window.suEdit = (eid, on) => { editing[eid] = on; delete pick[eid]; err[eid] = ''; redraw(); };
  window.suCancel = (eid) => { const e = events.find((x) => x.id === eid); if (e && confirm(`${csuDay(e.date)} ${kindName(e)} 신청을 취소할까요?`)) act('cancel', eid); };
  window.suReload = () => { state = 'loading'; redraw(); load(); };

  function card(e) {
    const mine = e.slots.find((s) => s.id === e.mine), choosing = !e.over && (!mine || editing[e.id]), p = pick[e.id];
    const slots = choosing ? e.slots.map((s) => {
      const me = s.id === e.mine, full = s.left === 0 && !me;
      return `<button type="button" class="su-slot ${p === s.id ? 'on' : ''}" aria-pressed="${p === s.id}" ${full || me || busy ? 'disabled' : ''} onclick="suPick('${esc(e.id)}','${esc(s.id)}')"><span><b>${range(s)}</b>${s.tn ? `<small>${esc(s.tn)} 선생님</small>` : ''}</span><em>${me ? '지금 신청한 시간' : full ? '마감' : s.left === null ? '신청 가능' : `${s.left}자리 남음`}</em></button>`;
    }).join('') : '';
    return `<div class="card"><h2>${esc(e.title)}</h2>
      <div class="su-meta">${csuDay(e.date)} · ${e.over ? '신청 마감' : `<b>${until(e.closeAt)}까지 신청</b>`}</div>
      ${e.note ? `<div class="su-note">${esc(e.note)}</div>` : ''}
      ${err[e.id] ? `<div class="su-err" role="alert">${esc(err[e.id])}</div>` : ''}
      ${mine ? `<div class="su-mine"><small>신청 완료</small><b>${range(mine)}</b>${mine.tn ? `<div style="font-size:13px;color:var(--ink-2);">${esc(mine.tn)} 선생님</div>` : ''}</div>` : ''}
      ${slots}
      ${choosing ? `<button type="button" class="su-go" ${p && !busy ? '' : 'disabled'} onclick="suGo('${esc(e.id)}')">${busy === e.id ? '신청하는 중…' : p ? (mine ? '이 시간으로 바꾸기' : '이 시간으로 신청하기') : '시간을 골라 주세요'}</button>` : ''}
      ${mine && !e.over ? (choosing ? `<button type="button" class="su-x" onclick="suEdit('${esc(e.id)}',false)">그대로 두기</button>`
        : `<button type="button" class="su-go" style="background:var(--accent-soft);color:var(--accent);" ${busy ? 'disabled' : ''} onclick="suEdit('${esc(e.id)}',true)">시간 바꾸기</button><button type="button" class="su-x" ${busy ? 'disabled' : ''} onclick="suCancel('${esc(e.id)}')">신청 취소</button>`) : ''}
      ${e.over ? '<div style="font-size:12.5px;color:var(--muted);">바꾸거나 취소하시려면 학원으로 연락해 주세요.</div>' : ''}</div>`;
  }
  return {
    load,
    show: (cur) => can() && (events.length > 0 || cur === 'signup'),
    label: () => (events.length && events.every((e) => e.kind === 'clinic') ? '클리닉 신청' : '보충 신청'),
    count: () => open().length,
    banner: (cur) => { const o = can() && cur !== 'signup' ? open() : []; return o.length ? `<button type="button" class="su-ban" onclick="pTab('signup')"><span style="opacity:1;"><b>${esc(o[0].title)} 시간을 신청해 주세요</b><span>${csuDay(o[0].date)} · ${until(o[0].closeAt)}까지${o.length > 1 ? ` · 외 ${o.length - 1}건` : ''}</span></span><i>신청</i></button>` : ''; },
    html: () => state === 'loading' || state === 'idle' ? '<div class="card"><div class="empty">불러오는 중...</div></div>'
      : state === 'fail' ? '<div class="card"><div class="empty">불러오지 못했습니다.<br><button type="button" class="su-x" onclick="suReload()">다시 불러오기</button></div></div>'
      : events.length ? events.map(card).join('') : '<div class="card"><div class="empty">지금 신청할 수 있는 보충 · 클리닉이 없습니다.</div></div>',
  };
}
