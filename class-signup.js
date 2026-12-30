/* ═══════════════════════════════════════════════════════════
   앱 「신청」 화면 — 보충 · 추가 클리닉 · 방학특강 (2026.12.24 · 2026.12.29 학생 앱 · 확정 화면 추가)
   · parent.html(학부모 앱) · app.html(학생 앱)이 같이 씀. 학생 · 학부모 가운데 한쪽만 신청하면 되고, 다른 쪽에는 「신청 완료」로 보임
   · 자료는 서버 함수 classSignup 이 이 학생 것만 돌려줌 (정원 · 중복 · 확정 여부도 서버가 확인). 신청할 것이 없으면 탭도 안내도 보이지 않음
   · 관리부가 확정하면 앱 알림이 가고, 눌러 들어오면 날짜와 시간이 크게 나오는 확정 화면
   · 관리 화면: admin/js/classsignup.js · 서버: songmath-functions/functions/classSignup.js
   ═══════════════════════════════════════════════════════════ */
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const W = '일월화수목금토', DAYS = [...'월화수목금토일'], BANDS = ['오전', '오후', '저녁'];
const TEL = { 평촌관: '031-386-8899', 산본관: '031-346-8899' };
const dayOf = (ds) => { const [y, m, d] = String(ds).split('-').map(Number); return { md: `${m}월 ${d}일`, w: W[new Date(y, m - 1, d).getDay()] }; };
export const csuDay = (ds) => { const x = dayOf(ds); return `${x.md}(${x.w})`; };
export const csuTime = (t) => { const [h, m] = String(t).split(':').map(Number); return `${h < 12 ? '오전' : h === 12 ? '낮' : '오후'} ${h > 12 ? h - 12 : h}시${m ? ` ${m}분` : ''}`; };
const range = (s) => `${csuTime(s.s)} ~ ${csuTime(s.e)}`;
const until = (ms) => { const k = new Date(ms + 9 * 3600e3); return `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일(${W[k.getUTCDay()]}) ${csuTime(`${k.getUTCHours()}:${k.getUTCMinutes()}`)}`; };
const isSp = (e) => e.kind === 'special';
const nameOf = (e) => (isSp(e) ? '방학특강' : e.kind === 'clinic' ? '추가 클리닉' : '보충');

const CSS = `.su{--sp:#5B3FA6;--sd:#2A1E55;--ss:#EEE9F8;--sg:#F5C518;--si:#1A1230;--s2:#4A4160;--sm:#6F6987;--sl:#E3DEEF;--sok:#23784A;--soks:#E3F3EA;--sbad:#B8461A;color:var(--si);line-height:1.5}
.su button,.su-ban,.su-drop button{font-family:inherit;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;transition:transform .12s ease-out}.su button:not(:disabled):active,.su-ban:active{transform:scale(.97)}
.su-ban{display:flex;align-items:center;gap:10px;width:100%;text-align:left;border:0;border-radius:16px;background:#2A1E55;color:#fff;padding:14px 15px;margin-bottom:10px}.su-ban b{display:block;font-size:15.5px;font-weight:800}.su-ban small{display:block;font-size:13px;opacity:.88}.su-ban em{margin-left:auto;flex:none;font-style:normal;background:#F5C518;color:#2A1E55;border-radius:10px;padding:8px 13px;font-weight:800;font-size:14px}
.su-ban.done{background:#fff;color:#1A1230;box-shadow:inset 0 0 0 1px #E3DEEF}.su-ban.done em{background:#E3F3EA;color:#23784A}.su-ban.okd{background:#5B3FA6;color:#fff;box-shadow:none}.su-ban.okd em{background:#F5C518;color:#2A1E55}
.su-card{background:#fff;border:1px solid var(--sl);border-radius:18px;padding:17px 16px;margin-bottom:12px}.su-card h2{font-size:18px;font-weight:800;margin:0}.su-meta{font-size:13.5px;color:var(--sm);margin:2px 0 12px}.su-meta b{color:var(--sbad)}.su-note{background:#F4F2F9;border-radius:12px;padding:11px 13px;font-size:14px;color:var(--s2);margin-bottom:12px;white-space:pre-wrap}
.su-slot{display:flex;align-items:center;width:100%;min-height:56px;border:1.5px solid var(--sl);background:#fff;border-radius:14px;padding:10px 14px;margin-bottom:8px;text-align:left;font-weight:800;font-size:15.5px;color:var(--si)}.su-slot small{display:block;font-weight:500;font-size:12.5px;color:var(--sm)}.su-slot em{margin-left:auto;font-style:normal;font-weight:700;font-size:13px;color:var(--sok)}.su-slot.on{border-color:var(--sp);background:var(--ss)}.su-slot:disabled{background:#F4F2F9;color:var(--sm);cursor:default}.su-slot:disabled em{color:var(--sm)}
.su-go{width:100%;min-height:52px;border:0;border-radius:13px;background:var(--sp);color:#fff;font-weight:800;font-size:16px;margin-top:6px}.su-go:disabled{background:#CFCADB;color:#57516B;cursor:default}
.su-ft{display:flex;justify-content:center;align-items:center;flex-wrap:wrap;gap:4px;font-size:13px;color:var(--sm);margin:-4px 0 14px;text-align:center}.su-ft button,.su-x{border:0;background:none;min-height:44px;padding:0 12px;color:var(--sm);font-size:13px;text-decoration:underline;text-underline-offset:3px}.su-ft button b{color:var(--sbad)}.su-x{display:block;margin:4px auto 0}
.su-err{background:#FCEFE8;color:var(--sbad);border-radius:12px;padding:11px 13px;font-size:14px;font-weight:700;margin-bottom:12px}
.su-sj{border:1.5px solid var(--sl);border-radius:14px;margin-bottom:9px;overflow:hidden}.su-sj.on{border-color:var(--sp)}.su-sj>button{display:flex;align-items:center;width:100%;min-height:58px;border:0;background:#fff;text-align:left;padding:10px 14px;gap:11px;color:var(--si)}.su-sj.on>button{background:var(--ss)}.su-sj>button b{display:block;font-size:16px}.su-sj small{font-size:13.5px;color:var(--s2)}
.su-ck{flex:none;width:24px;height:24px;border-radius:7px;border:2px solid #A79FC2;font-weight:800;font-size:15px;line-height:20px;text-align:center;color:transparent}.su-sj.on .su-ck{background:var(--sp);border-color:var(--sp);color:#fff}
.su-sb{padding:12px 14px 14px;border-top:1px solid var(--sl)}.su-lb{display:block;font-size:13.5px;font-weight:700;color:var(--s2);margin-bottom:7px}.su-sb .su-lb:not(:first-child){margin-top:13px}.su-dy{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}.su-bd{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.su-c{min-height:44px;border:1.5px solid var(--sl);background:#fff;border-radius:11px;padding:4px;font-weight:700;font-size:14px;color:var(--si)}.su-c.on{background:var(--sp);border-color:var(--sp);color:#fff}
.su textarea{width:100%;box-sizing:border-box;border:1.5px solid var(--sl);border-radius:12px;padding:10px 12px;font:inherit;font-size:16px;margin:0 0 6px;resize:vertical;background:#fff;color:var(--si)}
.su-fin{text-align:center;padding:14px 0 4px}.su-ring{position:relative;width:104px;height:104px;margin:0 auto 12px}.su-ring svg{position:relative;width:104px;height:104px;fill:none;stroke-linecap:round;stroke-linejoin:round}.su-ring circle{fill:#2E9E5B}.su-ring path{stroke:#fff;stroke-width:7;stroke-dasharray:50}.su-ring u{position:absolute;left:48px;top:48px;width:8px;height:8px;border-radius:2px;background:var(--c);opacity:0}
.su-fin strong{display:block;font-size:26px;font-weight:800;line-height:1.2}.su-fin p{color:var(--s2);margin:3px 0 0;font-size:15px}.su-sum{background:var(--soks);border-radius:14px;padding:13px 15px;margin-top:16px;text-align:left;font-size:15px}.su-sum div+div{margin-top:8px}.su-sum b,.su-sum span{display:block}.su-sum b{font-size:16.5px}
.su-bell{display:flex;align-items:center;justify-content:center;gap:9px;background:#FDF0BD;border-radius:12px;padding:12px;margin-top:10px;font-weight:700;font-size:14.5px}.su-bell svg{flex:none;width:21px;height:21px;fill:none;stroke:var(--sd);stroke-width:2;stroke-linejoin:round;stroke-linecap:round}
.su-cf{background:var(--sp);color:#fff;border-radius:24px;padding:26px 16px 24px;text-align:center;margin-bottom:12px}.su-st{display:inline-block;background:var(--sg);color:var(--sd);font-weight:800;font-size:24px;padding:7px 24px;border-radius:14px}.su-dt{font-size:54px;font-weight:800;line-height:1.05;margin-top:24px;letter-spacing:-1.5px}.su-dt small{display:block;font-size:21px;letter-spacing:0;margin-top:7px}
.su-tm{background:#fff;color:var(--sd);border-radius:18px;margin:20px 0 16px;padding:17px 8px;font-size:27px;font-weight:800;line-height:1.35}.su-tm i{font-style:normal;font-weight:600;font-size:16px;color:var(--s2);margin-left:4px}.su-tm div+div{border-top:1px solid var(--sl);margin-top:12px;padding-top:12px}.su-tm div b{display:block;font-size:24px}.su-tm div span{display:block;font-size:19px}.su-wh b{display:block;font-size:22px}.su-wh span{opacity:.88}.su-cf p{margin:17px 0 0;font-size:16px;font-weight:600}
.su-drop{position:fixed;z-index:9500;left:12px;right:12px;top:calc(10px + env(safe-area-inset-top,0px));max-width:440px;margin:auto;display:flex;background:#fff;color:#1A1230;border-radius:20px;box-shadow:0 10px 34px rgba(26,18,48,.35);animation:suDrop .45s cubic-bezier(.2,.9,.3,1) both}.su-drop button{border:0;background:none;color:inherit}.su-drop button:first-child{flex:1;min-width:0;text-align:left;padding:14px 0 14px 16px}.su-drop b{display:block;font-size:15.5px}.su-drop span{font-size:14px;color:#4A4160}.su-drop button+button{width:48px;font-size:22px;color:#6F6987}
.su-fx .su-ring svg{animation:suPop .55s cubic-bezier(.2,1.6,.4,1) both}.su-fx .su-ring path{animation:suChk .35s .4s ease-out both}.su-fx u{animation:suFly .9s .45s ease-out}.su-fx strong{animation:suUp .4s .55s both}.su-fx p{animation:suUp .4s .68s both}.su-fx .su-sum{animation:suUp .45s .85s both}.su-fx .su-bell{animation:suUp .4s 1.05s both}.su-fx .su-bell svg{transform-origin:50% 10%;animation:suRg .7s 1.5s}
.su-cf.su-fx{animation:suPop2 .5s cubic-bezier(.2,.9,.3,1) both}.su-fx .su-st{animation:suStp .42s .3s cubic-bezier(.2,1.4,.4,1) both}.su-fx .su-dt{animation:suUp .45s .45s both}.su-fx .su-tm{animation:suUp .45s .55s both}.su-fx .su-wh{animation:suUp .4s .68s both}
.su-pop{position:fixed;inset:0;z-index:9400;background:rgba(26,18,48,.62);display:flex;align-items:center;justify-content:center;padding:18px;animation:suFade .2s both}.su-pop>div{background:#fff;border-radius:26px;width:100%;max-width:390px;max-height:88vh;overflow:auto;padding:26px 20px 12px;text-align:center;animation:suPop2 .35s cubic-bezier(.2,.9,.3,1) both}.su-pop h3{font-size:25px;font-weight:800;line-height:1.3;margin:0 0 4px}.su-pop .su-ps{color:var(--s2);font-size:15px;margin:0 0 18px}
.su-pi{display:block;width:100%;border:0;border-radius:18px;background:var(--sp);color:#fff;padding:18px 16px 16px;margin-bottom:10px}.su-pi b{display:block;font-size:20px;font-weight:800}.su-pi small{display:block;font-size:14px;opacity:.9;margin-top:2px}.su-pi em{display:block;font-style:normal;background:var(--sg);color:var(--sd);border-radius:12px;padding:12px;font-size:17px;font-weight:800;margin-top:13px}
.su-au>div{display:flex;align-items:center;min-height:58px;padding:10px 14px;gap:11px;background:var(--ss)}.su-au b{display:block;font-size:16px}
.su-gh{display:flex;align-items:center;flex-wrap:wrap;gap:3px 8px;margin:20px 0 9px}.su-gh i{font-style:normal;font-weight:800;font-size:13px;background:var(--sp);color:#fff;border-radius:8px;padding:3px 9px}.su-gh i.f{background:var(--sg);color:var(--sd)}.su-gh b{font-size:17px}.su-gh span{font-size:13.5px;color:var(--sm)}.su-meta+.su-gh{margin-top:4px}
.su-pl .su-slot small{font-size:13.5px;color:var(--s2)}.su-pl .su-slot em{flex:none;padding-left:8px}.su-pl .su-slot:disabled small{color:var(--sm)}.su-pl .su-slot:disabled em{color:var(--sbad)}
.su-wk{display:flex;gap:11px;align-items:center;width:100%;text-align:left;border:1.5px solid #E9CF72;background:#FFF8DF;border-radius:14px;padding:12px 14px;margin:16px 0 14px;color:var(--si)}.su-wk b{display:block;font-size:15px}.su-wk small{font-size:13.5px;color:var(--s2)}.su-wk.on .su-ck{background:var(--sp);border-color:var(--sp);color:#fff}
@keyframes suFade{from{opacity:0}}@keyframes suPop{from{transform:scale(0)}}@keyframes suChk{from{stroke-dashoffset:50}to{stroke-dashoffset:0}}@keyframes suUp{from{opacity:0;transform:translateY(14px)}}@keyframes suFly{0%{opacity:1;transform:rotate(var(--a)) translateY(-30px)}100%{opacity:0;transform:rotate(var(--a)) translateY(calc(-1*var(--d) - 24px)) rotate(200deg)}}@keyframes suRg{20%,60%{transform:rotate(16deg)}40%,80%{transform:rotate(-16deg)}}@keyframes suPop2{from{opacity:0;transform:scale(.94)}}@keyframes suStp{from{opacity:0;transform:scale(2) rotate(-9deg)}}@keyframes suDrop{from{opacity:0;transform:translateY(-110px)}}
@media (prefers-reduced-motion:reduce){.su *,.su-cf,.su-drop,.su-pop{animation:none!important;transition:none!important}}`;

// call(자료) → 서버 답 · child() 지금 보는 학생 · can() 신청할 수 있는 화면인지 · tab() 지금 탭 · go() 신청 화면 열기 · redraw() 화면 다시 그리기 · me 'student'|'parent'
export function makeSignup({ call, child, can, redraw, tab, me = 'parent', go }) {
  let events = [], state = 'idle', forId = '', busy = '', err = {}, pick = {}, draft = {}, editing = {}, asking = '', fx = '', fxAt = 0, only = '';
  const cfAt = {};
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  go = go || (() => window.pTab('signup'));
  const reset = () => { pick = {}; draft = {}; editing = {}; err = {}; asking = ''; };
  const open = () => events.filter((e) => !e.over && !e.mine);
  const byText = (b) => (b === 'admin' ? '학원에서 신청을 넣었습니다' : b === me ? (me === 'student' ? '' : '학부모님이 신청하셨습니다') : b === 'parent' ? '학부모님이 신청하셨어요' : '자녀가 신청했습니다');
  const seenKey = (e) => `suok-${e.id}-${forId}`;
  const seen = (e) => { try { return localStorage.getItem(seenKey(e)) === e.rev; } catch (x) { return false; } };
  async function load(quiet) {
    if (!can() || !child()) { events = []; state = 'done'; return; }
    const id = child().id, was = forId === id ? JSON.stringify(events) : '[]';
    if (forId !== id) { events = []; reset(); forId = id; state = 'loading'; }
    try { const r = await call({ op: 'list', studentId: id }); if (!child() || child().id !== id) return; events = (r && r.events) || []; state = 'done'; }
    catch (e) { console.warn('[신청]', e.message); if (!child() || child().id !== id) return; state = quiet && events.length ? 'done' : 'fail'; }
    if (tab() === 'signup' || JSON.stringify(events) !== was) redraw();   // 바뀐 것이 없으면 보던 화면을 건드리지 않음
    popup();
  }
  async function act(op, e, extra) {
    if (busy) return;
    const eid = e.id;
    busy = eid; err[eid] = ''; redraw();
    try { await call({ op, eventId: eid, studentId: child().id, seen: e.rev || '', ...extra }); delete pick[eid]; delete draft[eid]; editing[eid] = false; if (op === 'apply') { fx = eid; fxAt = Date.now(); if (!isSp(e)) [70, 125].forEach((t) => setTimeout(() => { if (!busy && state !== 'idle') load(true); }, t * 1000)); }   /* 보충은 1분쯤 뒤 저절로 확정 → 켜 둔 화면에도 뜨게 */ }
    catch (x) { err[eid] = x.code && !/internal|unavailable|deadline/.test(x.code) ? x.message : '연결이 원활하지 않습니다. 잠시 뒤 다시 눌러 주세요.'; if (/이미|취소된/.test(err[eid])) { editing[eid] = false; delete pick[eid]; delete draft[eid]; } }
    busy = ''; asking = '';
    await load(true);
    if (op === 'apply' && !err[eid]) scrollTo({ top: 0 });
  }
  const ev = (id) => events.find((x) => x.id === id);
  const D = (id) => (draft[id] = draft[id] || (ev(id) && ev(id).mine && ev(id).mine.subj ? JSON.parse(JSON.stringify(ev(id).mine)) : { subj: Object.fromEntries(((ev(id) || {}).subjects || []).filter((q) => q.auto).map((q) => [q.name, { days: [], bands: [] }])), memo: '' }));   // 자동으로 들어가는 과목은 처음부터 담아 둠
  const good = (e, d) => { const k = Object.keys(d.subj); return k.length > 0 && e.subjects.every((s) => !d.subj[s.name] || s.time || ((d.subj[s.name].days || []).length && (d.subj[s.name].bands || []).length)); };
  // ── 반을 고르는 특강 (산본관 · 2026.12.30): 기본 과목은 학원이 정하고, 학생은 기본 과목의 반 + 무료 과목 하나를 고름
  const clsOf = (e, k, c) => (e.plan.classes[k] || []).find((q) => q.c === c);
  const hit = (a, b) => a && b && a.day === b.day && a.s < b.e && b.s < a.e;
  const w1Of = (e, u) => Object.keys(u).find((k) => e.plan.week1[k] && u[k].c !== e.plan.video);
  const planOk = (e, d) => !!(d.subj[e.plan.base] && (d.noFree || e.plan.free.some((k) => d.subj[k])));
  const planLine = (e, k, v) => { const q = clsOf(e, k, v.c); return v.c === e.plan.video ? `토요일 영상 보충반 · 매주 ${e.plan.videoTime}` : q ? `${q.c ? q.c + '반 · ' : ''}매주 ${q.day} ${q.s}시 ~ ${q.e}시 · ${q.start} 개강` : ''; };
  const planExtra = (e) => (e.mine.w1 && w1Of(e, e.mine.subj) ? `<div><b>1주차 보충</b><span>${esc(e.plan.week1Day)} ${esc(e.plan.week1[w1Of(e, e.mine.subj)])}</span></div>` : '');
  function planForm(e) {
    const P = e.plan, d = D(e.id), u = d.subj, id = esc(e.id), multi = P.free.length > 1, live = Object.keys(u).filter((k) => u[k].c !== P.video).map((k) => [k, clsOf(e, k, u[k].c)]);
    const opt = (k, q) => { const v = !q, c = v ? P.video : q.c, on = !!u[k] && u[k].c === c, x = !v && k !== P.base && live.find(([n, r]) => n === P.base && hit(q, r));
      return `<button type="button" class="su-slot ${on ? 'on' : ''}" aria-pressed="${on}" ${x || busy ? 'disabled' : ''} onclick="suCls('${id}','${esc(k)}','${esc(c)}')"><span>${v ? '토요일 영상 보충반' : `${q.c ? esc(q.c) + '반 · ' : ''}${q.day}요일`}<small>${v ? '오후 1시 ~ 5시 · 개념강의 시청 + 대표원장 첨삭' : `오후 ${q.s}시 ~ ${q.e}시 · ${esc(q.start)} 개강`}</small></span><em>${x ? esc(P.base) + ' 시간과 겹침' : on ? '선택' : ''}</em></button>`; };
    const w = w1Of(e, u);
    return `<div class="su-gh"><i>기본</i><b>${esc(P.base)}</b><span>반을 골라 주세요</span></div>${P.classes[P.base].map((q) => opt(P.base, q)).join('')}
      <div class="su-gh"><i class="f">무료</i><b>${P.free.map(esc).join(' 또는 ')}</b><span>${multi ? '한 과목만 골라 주세요' : '함께 들을 수 있어요'}</span></div>
      ${P.free.map((k) => (multi ? `<span class="su-lb">${esc(k)}</span>` : '') + P.classes[k].map((q) => opt(k, q)).join('') + opt(k)).join('')}
      <button type="button" class="su-slot ${d.noFree ? 'on' : ''}" aria-pressed="${!!d.noFree}" ${busy ? 'disabled' : ''} onclick="suNoFree('${id}')"><span>무료 과목은 듣지 않을게요</span></button>
      ${w ? `<button type="button" class="su-wk ${d.w1 ? 'on' : ''}" aria-pressed="${!!d.w1}" onclick="suW1('${id}')"><span class="su-ck" aria-hidden="true">✓</span><span><b>방학 전이라 1주차 수업에 못 가요</b><small>${esc(w)} 보충: ${esc(P.week1Day)} ${esc(P.week1[w])}</small></span></button>` : ''}`;
  }
  const show1 = (f) => (...a) => { if (busy) return; f(...a); redraw(); };
  window.suPick = show1((id, sl) => { pick[id] = sl; err[id] = ''; });
  window.suSubj = show1((id, i) => { const q = ev(id).subjects[i], n = q.name, d = D(id).subj; if (q.auto) return; if (d[n]) delete d[n]; else d[n] = { days: [], bands: [] }; err[id] = ''; });
  window.suTog = show1((id, i, f, v) => { const a = D(id).subj[ev(id).subjects[i].name][f], k = a.indexOf(v), o = f === 'days' ? DAYS : BANDS; if (k < 0) a.push(v); else a.splice(k, 1); a.sort((x, y) => o.indexOf(x) - o.indexOf(y)); });
  window.suCls = show1((id, k, c) => { const e = ev(id), P = e.plan, d = D(id), u = d.subj, on = u[k] && u[k].c === c; err[id] = '';
    if (P.free.includes(k)) { P.free.forEach((q) => delete u[q]); d.noFree = false; }
    if (on) delete u[k]; else u[k] = { c };
    if (k === P.base && u[k]) P.free.forEach((q) => { if (u[q] && u[q].c !== P.video && hit(clsOf(e, k, c), clsOf(e, q, u[q].c))) delete u[q]; });   // 기본 반과 겹치게 된 무료 반은 풀어 줌
    if (!w1Of(e, u)) d.w1 = false; });
  window.suNoFree = show1((id) => { const d = D(id); ev(id).plan.free.forEach((q) => delete d.subj[q]); d.noFree = !d.noFree; err[id] = ''; });
  window.suW1 = show1((id) => { const d = D(id); d.w1 = !d.w1; });
  window.suMemo = (id, v) => { D(id).memo = v; };
  window.suGo = (id) => { const e = ev(id); if (!e) return; try { document.activeElement.blur(); } catch (x) {} if (e.plan) { const d = D(id); if (planOk(e, d)) act('apply', e, { subj: d.subj, memo: d.memo, noFree: !!d.noFree, w1: !!d.w1 }); } else if (isSp(e)) { const d = D(id); if (good(e, d)) act('apply', e, { subj: d.subj, memo: d.memo }); } else if (pick[id]) act('apply', e, { slotId: pick[id] }); };
  window.suEdit = show1((id, on) => { editing[id] = on; delete pick[id]; delete draft[id]; err[id] = ''; asking = ''; });
  window.suAsk = show1((id) => { asking = id; });
  window.suCancel = (id) => { const e = ev(id); if (e) act('cancel', e); };
  window.suReload = () => { state = 'loading'; redraw(); load(); };
  window.suOpen = (id) => { only = id; go(); };

  const sub = (e, k, v) => { if (e.plan) return planLine(e, k, v); const t = (e.subjects.find((s) => s.name === k) || {}).time; return t ? `매주 ${t}` : `${(v.days || []).join('·')} / ${(v.bands || []).join('·')}`; };
  function finish(e, inner) {
    const on = fx === e.id && Date.now() - fxAt < 2500;
    return `<div class="su-fin ${on ? 'su-fx' : ''}" role="status"><div class="su-ring">${on ? Array.from({ length: 14 }, (_, i) => `<u style="--a:${i * 25.7}deg;--c:${['#F5C518', '#5B3FA6', '#2E9E5B'][i % 3]};--d:${58 + i % 3 * 14}px"></u>`).join('') : ''}<svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="36"/><path d="M24 41l11 11 22-24"/></svg></div>
      <strong>신청 완료!</strong>${byText(e.by) ? `<p>${byText(e.by)}</p>` : ''}<div class="su-sum">${inner}</div>
      <div class="su-bell"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21.5h4"/></svg><span>일정이 확정되면 앱 알림으로 알려드립니다.</span></div></div>`;
  }
  const foot = (e) => (e.over ? `<div class="su-ft">바꾸거나 취소하시려면 ${TEL[e.branch] || '학원'}로 연락해 주세요.</div>`
    : `<div class="su-ft">${asking === e.id ? `신청을 취소할까요? <button type="button" ${busy ? 'disabled' : ''} onclick="suCancel('${esc(e.id)}')"><b>취소하기</b></button><button type="button" onclick="suAsk('')">아니요</button>` : `<button type="button" onclick="suEdit('${esc(e.id)}',true)">${isSp(e) ? '신청 바꾸기' : '시간 바꾸기'}</button><button type="button" onclick="suAsk('${esc(e.id)}')">신청 취소</button>`}</div>`);
  const error = (e) => (err[e.id] ? `<div class="su-err" role="alert">${esc(err[e.id])}</div>` : '');
  function confirmed(e) {
    if (!seen(e)) cfAt[e.id] = Date.now();
    const on = Date.now() - (cfAt[e.id] || 0) < 2500; try { localStorage.setItem(seenKey(e), e.rev); } catch (x) {}
    const s = isSp(e) ? null : e.slots.find((x) => x.id === e.mine), d = dayOf(e.date);
    return `<div class="su-cf ${on ? 'su-fx' : ''}" role="status"><div class="su-st">${nameOf(e)} 확정</div>
      ${isSp(e) ? `<div class="su-tm">${Object.entries(e.mine.subj).map(([k, v]) => `<div><b>${esc(k)}</b><span>${esc(sub(e, k, v))}</span></div>`).join('')}${e.plan ? planExtra(e) : ''}</div>`
        : `<div class="su-dt">${d.md}<small>${d.w}요일</small></div><div class="su-tm">${s ? `${csuTime(s.s)}<i>부터</i><br>${csuTime(s.e)}<i>까지</i>` : ''}</div>`}
      <div class="su-wh"><b>${esc(e.branch)}</b><span>${esc(e.name)} · ${esc(e.cls)}</span></div>
      <p>${nameOf(e)} 신청이 확정되었습니다.<br>${isSp(e) ? '매주 해당 시간에' : '해당 시간에'} 학원으로 등원 부탁드립니다.</p></div>
      <div class="su-ft">바꾸시려면 ${TEL[e.branch] || '학원'}로 연락해 주세요.</div>`;
  }
  function card(e) {
    if (e.mine && e.confirmed) return confirmed(e);
    const id = esc(e.id), wait = busy === e.id, meta = `${isSp(e) ? `${esc(e.branch)} · ${esc(e.grade)}` : csuDay(e.date)} · ${e.over ? '신청 마감' : `<b>${until(e.closeAt)}까지 ${e.mine ? '바꿀 수 있어요' : '신청'}</b>`}`;
    const top = `<h2>${esc(e.title)}</h2><div class="su-meta">${meta}</div>`;
    if (e.mine && !(editing[e.id] && !e.over)) {
      const s = isSp(e) ? null : e.slots.find((x) => x.id === e.mine);
      return `<div class="su-card">${top}${error(e)}${finish(e, isSp(e) ? Object.entries(e.mine.subj).map(([k, v]) => `<div><b>${esc(k)}</b><span>${esc(sub(e, k, v))}</span></div>`).join('') + (e.plan ? planExtra(e) : '') + (e.mine.memo ? `<div><span>남길 말: ${esc(e.mine.memo)}</span></div>` : '')
        : `<div><b>${csuDay(e.date)}</b><span>${s ? range(s) : ''}${s && s.tn ? ` · ${esc(s.tn)} 선생님` : ''}</span></div>`)}</div>${foot(e)}`;
    }
    const keep = e.mine ? `<button type="button" class="su-x" onclick="suEdit('${id}',false)">그대로 두기</button>` : '';
    if (isSp(e)) {
      const d = D(e.id), ok = e.plan ? planOk(e, d) : good(e, d), n = Object.keys(d.subj).length;
      return `<div class="su-card ${e.plan ? 'su-pl' : ''}">${top}${e.note ? `<div class="su-note">${esc(e.note)}</div>` : ''}${error(e)}
        ${e.plan ? planForm(e) : e.subjects.map((s, i) => { const v = d.subj[s.name], au = e.subjects.some((q) => q.auto), hd = !au ? '' : s.auto ? '<div class="su-gh"><i>기본</i><span>자동으로 신청됩니다</span></div>' : !(e.subjects[i - 1] || { auto: 1 }).auto ? '' : '<div class="su-gh"><i class="f">선택</i><span>더 들을 과목이 있으면 골라 주세요</span></div>'; if (s.auto) return `${hd}<div class="su-sj on su-au"><div><span class="su-ck" aria-hidden="true">✓</span><span><b>${esc(s.name)}</b><small>매주 ${esc(s.time)}</small></span></div></div>`; return `${hd}<div class="su-sj ${v ? 'on' : ''}"><button type="button" aria-pressed="${!!v}" onclick="suSubj('${id}',${i})"><span class="su-ck" aria-hidden="true">✓</span><span><b>${esc(s.name)}</b><small>${s.time ? '매주 ' + esc(s.time) : '가능한 요일을 골라 주세요'}</small></span></button>
          ${v && !s.time ? `<div class="su-sb"><span class="su-lb">가능한 요일 (여러 개)</span><div class="su-dy">${DAYS.map((q) => `<button type="button" class="su-c ${v.days.includes(q) ? 'on' : ''}" aria-pressed="${v.days.includes(q)}" onclick="suTog('${id}',${i},'days','${q}')">${q}</button>`).join('')}</div><span class="su-lb">가능한 시간대 (여러 개)</span><div class="su-bd">${BANDS.map((q) => `<button type="button" class="su-c ${v.bands.includes(q) ? 'on' : ''}" aria-pressed="${v.bands.includes(q)}" onclick="suTog('${id}',${i},'bands','${q}')">${q}</button>`).join('')}</div></div>` : ''}</div>`; }).join('')}
        <label class="su-lb" for="suMemo-${id}">남길 말 (선택)</label><textarea id="suMemo-${id}" rows="2" maxlength="300" oninput="suMemo('${id}',this.value)">${esc(d.memo)}</textarea>
        <button type="button" class="su-go" ${ok && !busy ? '' : 'disabled'} onclick="suGo('${id}')">${wait ? '신청하는 중…' : ok ? (e.mine ? '바꾼 내용으로 신청하기' : '신청하기') : e.plan ? (d.subj[e.plan.base] ? '무료 과목을 골라 주세요' : esc(e.plan.base) + ' 반을 골라 주세요') : n ? '가능한 요일과 시간대를 골라 주세요' : '과목을 골라 주세요'}</button>${keep}</div>`;
    }
    const p = pick[e.id];
    return `<div class="su-card">${top}${e.note ? `<div class="su-note">${esc(e.note)}</div>` : ''}${error(e)}
      ${e.slots.map((s) => { const mine = s.id === e.mine, full = s.left === 0 && !mine; return `<button type="button" class="su-slot ${p === s.id ? 'on' : ''}" aria-pressed="${p === s.id}" ${full || mine || busy ? 'disabled' : ''} onclick="suPick('${id}','${esc(s.id)}')"><span>${range(s)}${s.tn ? `<small>${esc(s.tn)} 선생님</small>` : ''}</span><em>${mine ? '지금 신청한 시간' : full ? '마감' : s.left === null ? '신청 가능' : `${s.left}자리 남음`}</em></button>`; }).join('')}
      <button type="button" class="su-go" ${p && !busy ? '' : 'disabled'} onclick="suGo('${id}')">${wait ? '신청하는 중…' : p ? (e.mine ? '이 시간으로 바꾸기' : '이 시간으로 신청하기') : '시간을 골라 주세요'}</button>${keep}</div>`;
  }
  // (2026.12.29) 앱을 열면 아직 신청하지 않은 것 · 새로 확정된 것을 크게 띄움. 「나중에」를 누르면 30분 동안은 다시 띄우지 않음
  const popKey = () => 'supop-' + forId;
  const popClose = () => { const el = document.getElementById('suPop'); if (el) el.remove(); };
  function popup() {
    popClose();
    if (!can() || state !== 'done' || tab() === 'signup') return;
    const list = events.filter((e) => (e.mine ? e.confirmed && !seen(e) : !e.over)); if (!list.length) return;
    try { const [t, k] = (sessionStorage.getItem(popKey()) || '').split('|'); if (Date.now() - Number(t || 0) < 1800e3 && k === list.map((e) => e.id + e.rev).join()) return; } catch (x) {}
    const ok = list.every((e) => e.mine), el = document.createElement('div'); el.className = 'su su-pop'; el.id = 'suPop'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '신청 안내');
    el.innerHTML = `<div><h3>${ok ? '일정이 확정되었습니다' : `${esc(list[0].name)}${me === 'student' ? ' 학생,' : ' 학생'}<br>신청할 것이 있어요`}</h3><p class="su-ps">${ok ? '눌러서 시간을 확인해 주세요.' : '학생 · 학부모님 중 한 분만 신청하세요.'}</p>
      ${list.map((e) => `<button type="button" class="su-pi" data-id="${esc(e.id)}"><b>${isSp(e) ? '' : csuDay(e.date) + ' '}${esc(e.title)}</b><small>${e.mine ? nameOf(e) + ' 확정' : until(e.closeAt) + '까지'}</small><em>${e.mine ? '확정된 시간 보기' : '신청하기'}</em></button>`).join('')}
      <button type="button" class="su-x" data-later>나중에</button></div>`;
    el.addEventListener('click', (x) => { const b = x.target.closest('[data-id]'); if (b) { popClose(); window.suOpen(b.dataset.id); return; } if (x.target === el || x.target.closest('[data-later]')) { try { sessionStorage.setItem(popKey(), Date.now() + '|' + list.map((e) => e.id + e.rev).join()); } catch (y) {} popClose(); } });
    document.body.appendChild(el); el.firstChild.tabIndex = -1; el.firstChild.style.outline = 'none'; try { el.firstChild.focus({ preventScroll: true }); } catch (x) {}
  }
  // 앱을 보는 중에 온 신청 · 확정 알림 — 위에서 내려오고, 누르면 신청 화면으로
  function drop(d) {
    if (!d || !/signup/.test(String(d.link || ''))) return;
    const old = document.getElementById('suDrop'); if (old) old.remove();
    const el = document.createElement('div'); el.className = 'su-drop'; el.id = 'suDrop';
    el.innerHTML = `<button type="button"><b>${esc(d.title)}</b><span>${esc(d.body)}</span></button><button type="button" aria-label="알림 닫기">×</button>`;
    el.firstChild.onclick = () => { el.remove(); only = ''; go(); load(true); }; el.lastChild.onclick = () => el.remove();
    document.body.appendChild(el); load(true);
  }
  addEventListener('swc-push', (e) => drop(e.detail));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && state !== 'idle' && !busy) load(true); });   // 알림을 누르거나 다른 앱에서 돌아오면 바로 새로
  try { navigator.serviceWorker && navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.type === 'swc-push') drop(e.data); }); } catch (e) {}
  return {
    load,
    show: (cur) => can() && (events.length > 0 || cur === 'signup'),
    label: () => '신청',
    count: () => open().length,
    // 첫 화면 안내: 신청할 것 · 신청 완료 · 확정
    banner: (cur) => { if (cur === 'signup') return ''; only = ''; return !can() ? '' : events.map((e) => { const s = e.mine && !isSp(e) ? e.slots.find((x) => x.id === e.mine) : null, ok = e.mine && e.confirmed;
      return `<button type="button" class="su-ban ${e.mine ? 'done' : ''} ${ok ? 'okd' : ''}" onclick="suOpen('${esc(e.id)}')"><span><b>${isSp(e) ? '' : csuDay(e.date) + ' '}${esc(e.title)}</b><small>${ok ? (s ? range(s) + ' 등원' : '확정된 시간 보기') : e.mine ? [s ? range(s) : '', byText(e.by) || (isSp(e) ? Object.keys(e.mine.subj).map(esc).join(' · ') : '')].filter(Boolean).join(' · ') : until(e.closeAt) + '까지 신청'}</small></span><em>${ok ? '확정' : e.mine ? '신청 완료' : '신청'}</em></button>`; }).join(''); },
    html: () => {
      const box = (t) => `<div class="su"><div class="su-card" style="text-align:center;">${t}</div></div>`;
      if (state === 'loading' || state === 'idle') return box('불러오는 중...');
      if (state === 'fail') return box('불러오지 못했습니다.<br><button type="button" class="su-x" onclick="suReload()">다시 불러오기</button>');
      if (!events.length) return box('지금 신청할 수 있는 것이 없습니다.');
      // 눌러 들어온 것을 맨 위에. 없으면 새로 확정된 것 → 아직 신청하지 않은 것 순서
      const r = (e) => (e.id === only ? -1 : e.confirmed && !seen(e) ? 0 : !e.mine ? 1 : 2);
      return `<div class="su">${[...events].map((e) => [r(e), e]).sort((a, b) => a[0] - b[0]).map((x) => card(x[1])).join('')}</div>`;
    },
  };
}
