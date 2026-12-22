/* ═══════════════════════════════════════════════════════════
   학원 전화 수신 알림창 (2026.12.22) — 관리자 페이지(admin.html) · 업무시스템(desk/main.html) 어느 화면에서든 오른쪽 아래에 뜸
   phoneCalls 에 새 통화가 들어오면: 재원생이면 학생 정보, 처음 온 번호면 「신규 문의」
   「상담 전화 화면 열기」 → 상담 전화(call-desk.html)에 번호가 들어간 채로 열림
   컴퓨터마다 설정(localStorage): swc_call_auto = '1' 신규 번호면 화면을 바로 엶 / swc_call_branch = 이 컴퓨터가 받을 관 ('' 두 관 모두)
   ═══════════════════════════════════════════════════════════ */
import { getFirestore, collection, doc, query, where, orderBy, onSnapshot, updateDoc, Timestamp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import { loadPeople, byPhone, whose, line, phoneFmt, esc, KIND, lineBranch } from './call-lib.js?v=20261223a';

const get = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
const FRESH = 90 * 1000;   // 이보다 오래된 수신은 띄우지 않음
const CSS = `.cpop{position:fixed;right:16px;bottom:16px;z-index:2147481000;display:flex;flex-direction:column;gap:8px;font-family:'Pretendard Variable','Pretendard','Malgun Gothic',sans-serif}
.cpop .c{width:340px;background:#fff;border:1px solid #4B3391;box-shadow:0 10px 34px rgba(30,20,70,.35);font-size:13px;color:#1E1838;line-height:1.5}
.cpop .h{display:flex;align-items:center;gap:8px;background:#4B3391;color:#fff;padding:6px 10px;font-weight:700}
.cpop .c.sb .h{background:#8A6A00}
.cpop .h span{font-weight:400;font-size:12px}
.cpop .h button{margin-left:auto;border:0;background:none;color:#fff;font:inherit;cursor:pointer;padding:2px 6px}
.cpop .b{padding:10px 12px}
.cpop .n{font-size:20px;font-weight:700;letter-spacing:.3px;font-variant-numeric:tabular-nums}
.cpop .p{border-top:1px solid #E6E2F0;padding:6px 0 0;margin-top:6px}
.cpop .p b{font-size:15px}.cpop .p small{color:#6B6489;font-size:12px}
.cpop .k{display:inline-block;border:1px solid #C9C1E2;padding:0 5px;font-size:11.5px;margin-right:5px}
.cpop .f{display:flex;gap:6px;padding:0 12px 10px}
.cpop .f button{font:inherit;padding:6px 10px;border:1px solid #B9AEDA;background:#fff;color:#2E2650;cursor:pointer}
.cpop .f .go{flex:1;background:#4B3391;border-color:#4B3391;color:#fff;font-weight:700}
.cpop button:focus-visible{outline:2px solid #E0A800;outline-offset:1px}
@media(max-width:420px){.cpop{left:8px;right:8px;bottom:8px}.cpop .c{width:auto}}`;

/* opts: { app, who:()=>이름, open:()=>상담 전화 메뉴 열기, notify?:(제목,내용) } */
export function startCallPop(opts) {
  const db = getFirestore(opts.app, (() => { try { return localStorage.getItem('fmDemo') === '1' ? 'demo' : '(default)'; } catch (e) { return '(default)'; } })());
  if (!document.getElementById('cpopCss')) { const s = document.createElement('style'); s.id = 'cpopCss'; s.textContent = CSS; document.head.appendChild(s); }
  const box = document.createElement('div'); box.className = 'cpop'; box.setAttribute('role', 'status'); document.body.appendChild(box);
  const cards = new Map(), seen = new Set();
  let people = null, peopleAt = 0;
  const load = async () => { if (!people || Date.now() - peopleAt > 60000) { people = await loadPeople(db); peopleAt = Date.now(); } return people; };
  const close = (id) => { const c = cards.get(id); if (c) { c.remove(); cards.delete(id); } };
  const go = (id) => {
    try { localStorage.setItem('swc_call_open', JSON.stringify({ id, t: Date.now() })); } catch (e) {}
    updateDoc(doc(db, 'phoneCalls', id), { takenBy: opts.who() || '관리부', takenAt: Timestamp.now() }).catch(() => {});
    close(id); opts.open();
  };
  async function ring(id, c) {
    const mine = get('swc_call_branch'), br = lineBranch(c);
    if (mine && br && br !== mine) return;
    let hits = [], fail = false;
    try { hits = byPhone(await load(), c.from); } catch (e) { fail = true; console.warn('[전화 수신] 학생 조회', e); }
    if (!cards.has(id)) return;
    const known = hits.length > 0, el = cards.get(id);
    el.className = 'c' + (br === '산본관' ? ' sb' : '');
    el.innerHTML = `<div class="h">${esc(br || '학원')} 전화<span>${c.src === 'test' ? '수신 시험' : ''}</span><button type="button" data-x aria-label="닫기">닫기</button></div>
      <div class="b"><div class="n">${esc(c.from ? phoneFmt(c.from) : '발신번호 없음')}</div>
      ${known ? hits.slice(0, 4).map((p) => `<div class="p"><span class="k">${KIND[p.kind]}</span><b>${esc(p.name)}</b> <small>${esc(whose(p, c.from))}</small><br>${esc([p.branch, line(p)].filter(Boolean).join(' · '))}</div>`).join('')
        : `<div class="p">${fail ? '학생 명단을 확인하지 못했습니다' : '<b>신규 문의</b><br>등록되지 않은 번호입니다'}</div>`}</div>
      <div class="f"><button type="button" class="go" data-go>상담 전화 화면 열기</button></div>`;
    el.querySelector('[data-x]').onclick = () => close(id);
    el.querySelector('[data-go]').onclick = () => go(id);
    if (opts.notify) opts.notify(`${br || '학원'} 전화 ${phoneFmt(c.from)}`, known ? hits.map((p) => `${p.name} (${line(p)})`).join(', ') : '신규 문의');
    if (!known && !fail && get('swc_call_auto') === '1') go(id);
  }
  return onSnapshot(query(collection(db, 'phoneCalls'), where('at', '>=', Timestamp.fromMillis(Date.now() - FRESH)), orderBy('at')), (snap) => {
    snap.docChanges().forEach((ch) => {
      const id = ch.doc.id, c = ch.doc.data();
      if (ch.type === 'removed' || c.takenBy || c.done) { seen.add(id); close(id); return; }   // 다른 컴퓨터에서 받으면 닫힘
      if (seen.has(id) || c.src === 'manual') return;
      seen.add(id);
      const at = c.at && c.at.toMillis ? c.at.toMillis() : 0; if (Date.now() - at > FRESH) return;
      const el = document.createElement('div'); el.className = 'c'; box.appendChild(el); cards.set(id, el);
      setTimeout(() => close(id), 5 * 60 * 1000);
      ring(id, c);
    });
  }, (e) => console.warn('[전화 수신]', e.message));
}
