/* ═══════════════════════════════════════════════════════════
   HCS 자료실 · 변형 (2026.12.10) — 선생님 포털에 있던 문제 관련 자료를 HCS로 옮김
   · 자료실: 기출문제 · 시중교재 · 자체교재(미리보기만) · 부교재 프린트 · 기말고사 원본
   · 변형  : 기출 변형문제 · 완성된 변형 시험지 · 변형문제 요청
   · 선생님 · 조교 · 관리자 모두 볼 수 있음 (올리기·지우기 권한은 예전과 같음 — 관리자 업로드는 관리자 페이지 그대로)
   · 저장 위치는 예전 그대로 (Storage pastExams · pastExamVariants · textbooks · subMaterials · variantRequests · variantDone,
     Firestore subMaterials · variantRequests) — 선생님 포털에서 올린 자료도 그대로 보임
   · 자체교재: 시중교재 저장소(textbooks) 안에서 경로에 「세쌍둥이」나 「자체교재」가 들어간 파일
   · 주소로 바로 열기: /hcs/?v=lib&t=eo (기출 px · 시중교재 tb · 자체교재 own · 부교재 sm · 기말 원본 eo) · /hcs/?v=var&t=vr (기출 변형 pv · 완성 vd · 요청 vr)
   ═══════════════════════════════════════════════════════════ */
import { getApps } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { getStorage, ref, listAll, getDownloadURL, uploadBytes, uploadBytesResumable, deleteObject } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ko = (a, b) => String(a || '').localeCompare(String(b || ''), 'ko', { numeric: true });
const BRANCHES = ['평촌관', '산본관'];
const GRADE_ORDER = ['중1', '중2', '중3', '고1', '고2', '고3'];
const gradeIdx = (g) => { const i = GRADE_ORDER.indexOf(String(g || '').trim()); return i < 0 ? 99 : i; };
const orderSort = (order) => (a, b) => { const ia = order.indexOf(a), ib = order.indexOf(b); if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib); return ko(a, b); };
const fsize = (n) => n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round((n || 0) / 1024)) + 'KB';
const isImgName = (n) => /\.(jpe?g|png|gif|webp|heic|heif)$/i.test(n || '');
const brCls = (b) => b === '산본관' ? 's' : 'p';
const ymd = (t) => { if (!t) return ''; const d = new Date(t); return isNaN(d) ? '' : `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`; };
const toast = (m) => (window.toast ? window.toast(m) : alert(m));

let app = null, auth, db, storage, me = null, meResolve;
const meReady = new Promise((r) => { meResolve = r; });

// ═════════ 화면 틀 ═════════
const CSS = `
.lb-sub{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 16px}
.lb-sub .chip{font-size:14.5px}
.lb-pane{display:none}.lb-pane.on{display:block}
.lb-card{background:#fff;border:1px solid var(--line);border-radius:8px;padding:18px 20px;margin-bottom:14px}
.lb-card h3{margin:0 0 12px;font-size:17px;display:flex;align-items:center;gap:10px}
.lb-card h3 small{font-size:12.5px;color:var(--sub);font-weight:400}
.lb-card h3 .sp{flex:1}
.lb-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px}
.lb-bar select{width:auto;min-width:220px;padding:8px 12px}
.lb-bar input[type=search]{max-width:320px;padding:8px 12px}
.lb-chips{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}
.lb-chips .chip{padding:6px 14px;font-size:13.5px}
.lb-chips .chip .n{margin-left:6px;font-size:12px;color:var(--sub)}
.lb-meta{font-size:12.5px;color:var(--sub);margin:10px 0 6px}
.lb-empty{padding:28px 0;text-align:center;color:var(--sub);font-size:14px}
.lb-grp{border:1px solid var(--line);border-radius:6px;margin-bottom:10px;overflow:hidden}
.lb-gh{background:#fafafb;padding:9px 14px;font-weight:700;font-size:14px;display:flex;align-items:center;gap:8px;border-bottom:1px solid var(--line2)}
.lb-gh small{color:var(--sub);font-weight:400;font-size:12.5px}
.lb-gh .br{font-size:12px;padding:1px 8px;border-radius:4px;border:1px solid var(--p3);color:var(--acc);background:#fff}
.lb-gh .br.s{border-color:#f3e3a3;color:#9a6b00}
.lb-gh .g{font-size:12px;padding:1px 8px;border-radius:4px;background:var(--p2);color:var(--acc)}
details.lb-grp>summary{list-style:none;cursor:pointer}
details.lb-grp>summary::-webkit-details-marker{display:none}
details.lb-grp>summary::before{content:'▸';color:var(--sub);font-size:12px;margin-right:2px}
details.lb-grp[open]>summary::before{content:'▾'}
.lb-row{display:flex;align-items:center;gap:10px;padding:8px 14px;border-top:1px solid var(--line2);font-size:14px}
.lb-row:first-child{border-top:0}
.lb-row .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lb-row .nm small{display:block;font-size:12px;color:var(--sub);white-space:normal}
.lb-row .acts{display:flex;gap:6px;flex:none}
.lb-row .acts button{padding:5px 11px;font-size:13px}
.lb-row .acts button.v{border-color:#f3dca0;color:#8a5d00;background:var(--y2)}
.lb-row .acts button.del{color:var(--bad)}
.lb-row .acts button.a{border-color:#cfc3f3;color:#5b3fc4;background:#f4f0ff;font-weight:700}
.lb-sh{font-size:12.5px;color:var(--sub);padding:8px 14px 2px;font-weight:600}
.lb-new{font-size:10.5px;font-weight:700;color:#fff;background:var(--bad);border-radius:3px;padding:0 5px;margin-left:6px;vertical-align:1px}
.lb-done{font-size:10.5px;font-weight:700;padding:1px 7px;border-radius:999px;background:#e6f7ee;color:var(--ok);margin-left:6px}
.lb-form{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;margin-bottom:10px}
.lb-form label{font-size:12.5px;color:var(--sub);display:block;margin-bottom:4px}
.lb-form input,.lb-form select{padding:8px 12px}
.lb-drop{border:1.5px dashed #c8ccd2;border-radius:8px;padding:20px;text-align:center;color:#666;font-size:14px;cursor:pointer;background:#fafafb}
.lb-drop.over{border-color:var(--acc);background:var(--p2)}
.lb-pick{margin-top:8px}
.lb-pi{display:flex;align-items:center;gap:8px;font-size:13px;padding:5px 2px}
.lb-pi span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lb-pi small{color:var(--sub)}
.lb-pi .pg{width:120px;height:5px;border-radius:9px;background:var(--line2);overflow:hidden}
.lb-pi .pg i{display:block;height:100%;width:0;background:var(--acc)}
.lb-pi button{padding:2px 8px;font-size:12px}
.lb-go{display:flex;justify-content:flex-end;align-items:center;gap:10px;margin-top:10px}
.lb-msg{font-size:13px;margin-top:8px;min-height:18px}
.lb-msg.ok{color:var(--ok)}.lb-msg.err{color:var(--bad)}
.lb-note{font-size:13px;color:var(--sub);line-height:1.7;margin:-4px 0 12px}
.lb-req{padding:12px 14px;border-top:1px solid var(--line2)}
.lb-req:first-child{border-top:0}
.lb-req .t{font-weight:700;font-size:14.5px}
.lb-req .m{font-size:12.5px;color:var(--sub);margin-top:3px}
.lb-req .steps{display:flex;gap:4px;flex-wrap:wrap;margin-top:8px;align-items:center}
.lb-req .steps span{font-size:11.5px;font-weight:700;padding:2px 9px;border-radius:99px;background:var(--line2);color:var(--sub)}
.lb-req .steps span.on{background:var(--acc);color:#fff}
.lb-req .rv{font-size:12.5px;margin-top:6px;padding:6px 10px;border-radius:6px;background:var(--y2)}
.lb-req .files{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.lb-req .files button{padding:5px 11px;font-size:13px}
.lb-adm{margin-top:10px;padding:10px 12px;border-radius:6px;background:#f6fbf8;border:1px dashed #9fd3b4}
.lb-adm .row{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:6px}
.lb-adm .row input{flex:1;min-width:200px;padding:7px 10px;font-size:13px}
.lb-adm .row button{padding:5px 11px;font-size:13px}
.lb-adm .stb{font-size:12px;padding:4px 10px}
.lb-adm .stb.on{background:var(--acc);color:#fff;border-color:var(--acc)}
.lb-adm .stb.done.on{background:var(--ok);border-color:var(--ok)}
.lb-adm .stb.rej.on{background:var(--bad);border-color:var(--bad)}
.lb-orph{border:1px solid #f3c2c2;background:#fff6f6;border-radius:6px;padding:12px 14px;margin-bottom:12px}
/* 미리보기 창 */
.lb-view{position:fixed;inset:0;z-index:3000;background:rgba(20,18,32,.78);display:none;flex-direction:column}
.lb-view.on{display:flex}
.lb-vh{display:flex;align-items:center;gap:8px;padding:10px 16px;background:#fff;border-bottom:1px solid var(--line)}
.lb-vh .t{flex:1;min-width:0;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lb-vh .pg{font-size:13px;color:var(--sub)}
.lb-vh button{padding:6px 12px;font-size:13px}
.lb-vh .lock{font-size:12px;color:#8a5d00;background:var(--y2);border-radius:4px;padding:3px 8px}
@media (max-width:700px){.lb-vh{flex-wrap:wrap;gap:6px;padding:8px 10px}.lb-vh .t{flex:1 1 70%}.lb-vh button{flex:1 1 auto;white-space:nowrap;padding:9px 8px}.lb-vp{padding:10px 6px 40px!important}}
.lb-vp{flex:1;overflow:auto;padding:18px 12px 40px;-webkit-overflow-scrolling:touch}
.lb-vp .pgx{margin:0 auto 14px;background:#fff;box-shadow:0 4px 18px rgba(0,0,0,.3);position:relative}
.lb-vp canvas,.lb-vp img{display:block;margin:0 auto;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
.lb-vp img{max-width:100%;background:#fff;box-shadow:0 4px 18px rgba(0,0,0,.3)}
.lb-vp .wait{color:#fff;text-align:center;padding:60px 0;font-size:15px}
`;
const ON_LIB = '<div class="lb-sub" id="lbSub">' + [['px', '기출문제'], ['tb', '시중교재'], ['own', '자체교재'], ['sm', '부교재 프린트'], ['eo', '기말고사 원본']].map(([k, l]) => `<span class="chip" data-t="${k}">${l}</span>`).join('') + '</div>';
const ON_VAR = '<div class="lb-sub" id="vbSub">' + [['pv', '기출 변형문제'], ['vd', '완성된 변형 시험지'], ['vr', '변형문제 요청']].map(([k, l]) => `<span class="chip" data-t="${k}">${l}</span>`).join('') + '</div>';
const BR_SEL = (id) => `<select id="${id}"><option value="평촌관">평촌관</option><option value="산본관">산본관</option></select>`;
const GR_SEL = (id, on) => `<select id="${id}"${on ? ` onchange="${on}"` : ''}><option value="">학년 선택</option>${GRADE_ORDER.map((g) => `<option>${g}</option>`).join('')}</select>`;
const LIB_HTML = ON_LIB + `
<div class="lb-pane" id="lb_px"><div class="lb-card"><h3>기출문제<small>시험 › 학년(고2는 과목) · 미리보기 · 다운로드 · 변형문제가 있으면 바로 옆에</small><span class="sp"></span><button class="sm" onclick="LB.px(true)">새로고침</button></h3>
  <div class="lb-bar"><select id="pxExam" onchange="LB.pxExam(this.value)"></select><input type="search" id="pxQ" placeholder="학교 이름으로 찾기" oninput="LB.pxQ(this.value)"></div>
  <div class="lb-chips" id="pxG"></div><div class="lb-chips" id="pxS"></div><div id="pxList"><div class="lb-empty">불러오는 중...</div></div></div></div>
<div class="lb-pane" id="lb_tb"><div class="lb-card"><h3>시중교재<small>학교급 › 학년 › 교재 · 미리보기 · 다운로드</small><span class="sp"></span><button class="sm" onclick="LB.tb(true)">새로고침</button></h3>
  <div class="lb-bar"><input type="search" id="tbQ" placeholder="교재·파일 이름으로 찾기 (예: 쎈, 해설)" oninput="LB.tbQ(this.value)"></div>
  <div class="lb-chips" id="tbL"></div><div class="lb-chips" id="tbG"></div><div id="tbList"><div class="lb-empty">불러오는 중...</div></div></div></div>
<div class="lb-pane" id="lb_own"><div class="lb-card"><h3>자체교재<small>학원 자체교재(세쌍둥이) · 화면 미리보기만 · 다운로드 없음</small><span class="sp"></span><button class="sm" onclick="LB.tb(true)">새로고침</button></h3>
  <div class="lb-bar"><input type="search" id="owQ" placeholder="교재·파일 이름으로 찾기" oninput="LB.owQ(this.value)"></div>
  <div class="lb-chips" id="owL"></div><div id="owList"><div class="lb-empty">불러오는 중...</div></div></div></div>
<div class="lb-pane" id="lb_sm">
  <div class="lb-card"><h3>부교재 프린트 올리기</h3>
    <div class="lb-form"><div><label>관</label>${BR_SEL('smBr')}</div><div><label>학년</label>${GR_SEL('smGr')}</div>
      <div><label>학교</label><input id="smSc" list="lbSchools" placeholder="예: 백영고" autocomplete="off"></div>
      <div><label>자료 이름 (선택)</label><input id="smTi" placeholder="비우면 파일 이름" autocomplete="off"></div></div>
    <div class="lb-drop" id="smDrop"><b>PDF 또는 사진</b>을 끌어오거나 눌러서 선택 (여러 개 · 파일당 50MB까지)</div>
    <input type="file" id="smFile" accept="application/pdf,.pdf,image/*" multiple hidden>
    <div class="lb-pick" id="smPick"></div><div class="lb-go"><button class="pri" id="smGo" onclick="LB.smUp()">올리기</button></div><div class="lb-msg" id="smMsg"></div></div>
  <div class="lb-card"><h3>학교별 부교재 프린트<span class="sp"></span><button class="sm" onclick="LB.sm(true)">새로고침</button></h3>
    <div class="lb-bar"><input type="search" id="smQ" placeholder="학교·자료 이름으로 찾기" oninput="LB.smQ(this.value)"></div>
    <div class="lb-chips" id="smB"></div><div class="lb-chips" id="smG"></div><div id="smList"><div class="lb-empty">불러오는 중...</div></div></div></div>
<div class="lb-pane" id="lb_eo">
  <div class="lb-card"><h3 id="eoHead">기말고사 원본 올리기</h3>
    <div class="lb-note">담당 학생 학교의 시험지 원본(PDF·사진)을 받는 대로 올려 주세요. 올리면 원장님 앱으로 알림이 갑니다.</div>
    <div class="lb-form"><div><label>관</label>${BR_SEL('eoBr')}</div><div><label>학년</label>${GR_SEL('eoGr', 'LB.eoGr()')}</div>
      <div><label>학교</label><input id="eoSc" list="lbSchools" placeholder="예: 백영고" autocomplete="off"></div>
      <div id="eoSuW" style="display:none"><label>과목 (고2)</label><select id="eoSu"><option value="">과목 선택</option><option>미적분1</option><option>확률과 통계</option><option>기하</option></select></div></div>
    <div class="lb-drop" id="eoDrop">시험지 원본 <b>PDF 또는 사진</b>을 끌어오거나 눌러서 선택 (여러 개 · 파일당 50MB까지)</div>
    <input type="file" id="eoFile" accept="application/pdf,.pdf,image/*" multiple hidden>
    <div class="lb-pick" id="eoPick"></div><div class="lb-go"><button class="pri" id="eoGo" onclick="LB.eoUp()">올리기</button></div><div class="lb-msg" id="eoMsg"></div></div>
  <div class="lb-card"><h3>올라온 기말고사 원본<span class="sp"></span><button class="sm" onclick="LB.eo(true)">새로고침</button></h3>
    <div class="lb-bar"><input type="search" id="eoQ" placeholder="학교 이름으로 찾기" oninput="LB.eoQ(this.value)"></div>
    <div class="lb-chips" id="eoB"></div><div class="lb-chips" id="eoG"></div><div id="eoList"><div class="lb-empty">불러오는 중...</div></div></div></div>
<datalist id="lbSchools"></datalist>`;
const VAR_HTML = ON_VAR + `
<div class="lb-pane" id="vb_pv"><div class="lb-card"><h3>기출 변형문제<small>학교 기출문제마다 만든 변형문제 · 미리보기 · 다운로드</small><span class="sp"></span><button class="sm" onclick="LB.pv(true)">새로고침</button></h3>
  <div class="lb-bar"><select id="pvExam" onchange="LB.pvExam(this.value)"></select><input type="search" id="pvQ" placeholder="학교 이름으로 찾기" oninput="LB.pvQ(this.value)"></div>
  <div class="lb-chips" id="pvG"></div><div id="pvList"><div class="lb-empty">불러오는 중...</div></div></div></div>
<div class="lb-pane" id="vb_vd"><div class="lb-card"><h3>완성된 변형 시험지<small>변형문제 요청으로 만든 시험지 · 전체 선생님 공유</small><span class="sp"></span><button class="sm" onclick="LB.vd(true)">새로고침</button></h3>
  <div class="lb-chips" id="vdB"></div><div id="vdList"><div class="lb-empty">불러오는 중...</div></div></div></div>
<div class="lb-pane" id="vb_vr">
  <div class="lb-card" id="vrFormCard"><h3>변형문제 요청하기</h3>
    <div class="lb-note">원본 문제(PDF 또는 사진)를 올리고 변형 방식을 고르면 원장님이 검수한 뒤 제작합니다. 요청하면 원장님 앱으로 알림이 가고, 완성되면 「완성된 변형 시험지」에 올라옵니다.</div>
    <div class="lb-form"><div><label>관</label>${BR_SEL('vrBr')}</div>
      <div><label>과목</label><select id="vrSu"><option value="">과목 선택</option><optgroup label="중등"><option>중1-1</option><option>중1-2</option><option>중2-1</option><option>중2-2</option><option>중3-1</option><option>중3-2</option></optgroup><optgroup label="고등"><option value="공수1">공통수학1</option><option value="공수2">공통수학2</option><option>대수</option><option>미적분1</option><option value="확통">확률과 통계</option><option>기하</option><option>미적분2</option></optgroup></select></div>
      <div><label>변형 방식</label><select id="vrMo"><option value="숫자">숫자만 변경</option><option value="조건">조건 변경</option></select></div>
      <div><label>원본 한 문제당 개수</label><select id="vrCo"><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select></div></div>
    <div class="lb-form" style="grid-template-columns:1fr"><div><label>메모 (출처 · 원하는 점 — 선택)</label><input id="vrMe" placeholder="예: 평촌고 2학기 기말 12·15번, 15번은 그래프 모양도 바꿔 주세요" autocomplete="off"></div></div>
    <div class="lb-drop" id="vrDrop"><b>원본 문제 PDF 또는 사진</b>을 끌어오거나 눌러서 선택 (여러 개 · 파일당 30MB까지)</div>
    <input type="file" id="vrFile" accept="application/pdf,.pdf,image/*" multiple hidden>
    <div class="lb-pick" id="vrPick"></div><div class="lb-go"><button class="pri" id="vrGo" onclick="LB.vrSend()">요청하기</button></div><div class="lb-msg" id="vrMsg"></div></div>
  <div class="lb-card"><h3 id="vrListHead">내 변형문제 요청<small>요청 → 검수 완료 → 제작 중 → 시험지 제작 완료</small><span class="sp"></span><button class="sm" onclick="LB.vr()">새로고침</button></h3>
    <div class="lb-chips" id="vrB"></div><div class="lb-chips" id="vrS"></div><div id="vrOrph"></div><div id="vrList"><div class="lb-empty">불러오는 중...</div></div></div></div>`;
const VIEW_HTML = `<div class="lb-view" id="lbView"><div class="lb-vh"><span class="t" id="lbVT"></span><span class="pg" id="lbVP"></span><span class="lock" id="lbVL" style="display:none">미리보기 전용</span>
  <button onclick="LB.vZoom(-1)">－</button><button onclick="LB.vZoom(1)">＋</button><button id="lbVA" style="display:none">학생에게 출제하기</button><button id="lbVD">다운로드</button><button id="lbVR" class="pri">인쇄하기</button><button onclick="LB.vClose()">닫기</button></div>
  <div class="lb-vp" id="lbVB"></div></div>`;

function mount() {
  if ($('v_lib') && $('v_lib').dataset.ready) return;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  $('v_lib').innerHTML = LIB_HTML; $('v_var').innerHTML = VAR_HTML; $('v_lib').dataset.ready = '1';
  document.body.insertAdjacentHTML('beforeend', VIEW_HTML);
  document.querySelectorAll('#lbSub .chip').forEach((c) => c.onclick = () => libTab(c.dataset.t));
  document.querySelectorAll('#vbSub .chip').forEach((c) => c.onclick = () => varTab(c.dataset.t));
  bindDrop('sm'); bindDrop('eo'); bindDrop('vr');
  $('lbVB').addEventListener('contextmenu', (e) => { if (V.lock) e.preventDefault(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('lbView').classList.contains('on')) vClose(); });
}
let LIB_T = 'px', VAR_T = 'pv';
function libTab(t) {
  LIB_T = t; document.querySelectorAll('#lbSub .chip').forEach((c) => c.classList.toggle('on', c.dataset.t === t));
  document.querySelectorAll('#v_lib .lb-pane').forEach((p) => p.classList.toggle('on', p.id === 'lb_' + t));
  ({ px: pxInit, tb: tbInit, own: tbInit, sm: smInit, eo: eoInit })[t]();
}
function varTab(t) {
  VAR_T = t; document.querySelectorAll('#vbSub .chip').forEach((c) => c.classList.toggle('on', c.dataset.t === t));
  document.querySelectorAll('#v_var .lb-pane').forEach((p) => p.classList.toggle('on', p.id === 'vb_' + t));
  ({ pv: pvInit, vd: vdInit, vr: vrInit })[t]();
}
async function enter(v, t) {
  mount();
  if (!me) { const box = $(v === 'lib' ? 'v_lib' : 'v_var'); box.querySelectorAll('.lb-pane').forEach((p) => p.classList.remove('on')); }
  await meReady;
  if (v === 'lib') libTab(t || LIB_T); else varTab(t || VAR_T);
}

// ═════════ 미리보기 · 다운로드 ═════════
const V = { pdf: null, scale: 1, token: 0, lock: false, io: null };
let pdfjsP = null;
// 2026.12.19 구형 휴대폰에서도 열리는 판(legacy)을 우리 서버에 두고 씀 — 글꼴 자료만 바깥에서 받음
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/';
function pdfjs() { if (!pdfjsP) pdfjsP = import('/assets/pdfjs/pdf.min.js').then((lib) => { lib.GlobalWorkerOptions.workerSrc = '/assets/pdfjs/pdf.worker.min.js'; return lib; }); return pdfjsP; }
// opt: { title, path, lock(다운로드 막기), dlName }
async function view(opt) {
  const my = ++V.token; V.lock = !!opt.lock; V.scale = 1;
  $('lbVT').textContent = opt.title || ''; $('lbVP').textContent = ''; $('lbVL').style.display = V.lock ? '' : 'none';
  const dl = $('lbVD'); dl.style.display = V.lock ? 'none' : ''; dl.onclick = () => download(opt.path, opt.dlName, dl);
  const pr = $('lbVR'); pr.style.display = V.lock ? 'none' : ''; pr.onclick = () => printFile(opt.path, pr);
  const as = $('lbVA'); const canA = !!(opt.assign && window.hcsPxAssign); as.style.display = canA ? '' : 'none';
  as.onclick = () => { const o = { path: opt.path, title: opt.title || '', grade: opt.grade || '' }; vClose(); window.hcsPxAssign(o); };
  $('lbVB').innerHTML = '<div class="wait">불러오는 중...</div>'; $('lbView').classList.add('on'); document.body.style.overflow = 'hidden';
  try {
    const url = await getDownloadURL(ref(storage, opt.path));
    if (my !== V.token) return;
    if (isImgName(opt.path)) { $('lbVB').innerHTML = `<img src="${esc(url)}" alt="">`; return; }
    const lib = await pdfjs();
    const common = { cMapUrl: PDFJS + 'cmaps/', cMapPacked: true, standardFontDataUrl: PDFJS + 'standard_fonts/' };
    let pdf;
    try { pdf = await lib.getDocument({ url, disableAutoFetch: true, ...common }).promise; }   // 큰 교재는 필요한 쪽만 받아서 그림
    catch (e1) { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); pdf = await lib.getDocument({ data: new Uint8Array(await r.arrayBuffer()), ...common }).promise; }
    if (my !== V.token) { pdf.destroy(); return; }
    V.pdf = pdf; $('lbVP').textContent = `${pdf.numPages}쪽`;
    await drawPages();
  } catch (e) { if (my === V.token) $('lbVB').innerHTML = `<div class="wait">미리보기를 열지 못했어요 (${esc(e.code || e.message)})${V.lock ? '' : '<br>위 「다운로드」를 누르면 볼 수 있어요.'}</div>`; }
}
async function drawPages() {
  const my = V.token, box = $('lbVB'), pdf = V.pdf; if (!pdf) return;
  if (V.io) V.io.disconnect();
  const p1 = await pdf.getPage(1); const b = p1.getViewport({ scale: 1 });
  const width = Math.min(box.clientWidth - 24, 1000) * V.scale; const ratio = b.height / b.width;
  box.innerHTML = '';
  const holders = [];
  for (let p = 1; p <= pdf.numPages; p++) { const d = document.createElement('div'); d.className = 'pgx'; d.dataset.p = p; d.style.width = width + 'px'; d.style.height = (width * ratio) + 'px'; box.appendChild(d); holders.push(d); }
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const draw = async (d) => {
    if (d.dataset.done || my !== V.token) return; d.dataset.done = '1';
    try {
      const page = await pdf.getPage(+d.dataset.p); const base = page.getViewport({ scale: 1 }); const sc = width / base.width;
      const vp = page.getViewport({ scale: sc * dpr }); const c = document.createElement('canvas');
      c.width = vp.width; c.height = vp.height; c.style.width = (vp.width / dpr) + 'px'; c.style.height = (vp.height / dpr) + 'px';
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      if (my !== V.token) return; d.style.height = 'auto'; d.appendChild(c);
    } catch (e) { d.dataset.done = ''; }
  };
  V.io = new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) draw(en.target); }), { root: box, rootMargin: '800px 0px' });
  holders.forEach((d) => V.io.observe(d));
}
function vZoom(d) { if (!V.pdf) return; V.scale = Math.min(2.5, Math.max(0.5, +(V.scale + d * 0.25).toFixed(2))); drawPages(); }
function vClose() { V.token++; if (V.io) V.io.disconnect(); $('lbView').classList.remove('on'); $('lbVB').innerHTML = ''; document.body.style.overflow = ''; if (V.pdf) { try { V.pdf.destroy(); } catch (e) {} V.pdf = null; } }
async function download(path, name, btn) {
  if (btn && btn.dataset.url) { window.open(btn.dataset.url, '_blank'); return; }
  const label = btn ? btn.textContent : ''; if (btn) { btn.disabled = true; btn.textContent = '받는 중...'; }
  let url = '';
  try {
    url = await getDownloadURL(ref(storage, path));
    if (window.SWCFile && SWCFile.need) { SWCFile.link(url, name || path.split('/').pop()); if (btn) btn.textContent = label; return; }   // 휴대폰 앱 · 아이폰
    const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status);
    const blob = await r.blob(); const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name || path.split('/').pop();
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    if (btn) btn.textContent = label;
  } catch (e) {
    if (url && btn) { btn.dataset.url = url; btn.textContent = '눌러서 열기'; }
    else { if (btn) btn.textContent = label; alert('파일을 받지 못했어요 (' + (e.code || e.message) + ')'); }
  } finally { if (btn) btn.disabled = false; }
}
// 미리보기 화면에서 바로 인쇄 — 파일을 받아 보이지 않는 창에 띄운 뒤 인쇄 창을 엶 (안 되는 브라우저는 새 탭으로 열어 줌)
async function printFile(path, btn) {
  if (window.SWCFile && SWCFile.need) return download(path, '', btn);   // 휴대폰은 파일을 연 화면에서 인쇄
  const label = btn ? btn.textContent : ''; if (btn) { btn.disabled = true; btn.textContent = '준비 중...'; }
  let obj = '';
  try {
    const url = await getDownloadURL(ref(storage, path));
    const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status);
    const blob = await r.blob();
    const old = $('lbPrintFrame'); if (old) old.remove();
    const f = document.createElement('iframe'); f.id = 'lbPrintFrame';
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(f);
    if (isImgName(path)) {
      obj = URL.createObjectURL(blob);
      f.srcdoc = `<!doctype html><html><head><style>@page{margin:8mm}html,body{margin:0}img{display:block;max-width:100%;max-height:100vh;margin:0 auto}</style></head><body><img src="${obj}"></body></html>`;
    } else { obj = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' })); f.src = obj; }
    await new Promise((res) => { f.onload = res; setTimeout(res, 8000); });
    await sleep(isImgName(path) ? 300 : 900);
    try { f.contentWindow.focus(); f.contentWindow.print(); }
    catch (e) { window.open(obj, '_blank'); }
  } catch (e) { alert('인쇄 준비를 하지 못했어요 (' + (e.code || e.message) + ')'); }
  finally { if (btn) { btn.disabled = false; btn.textContent = label; } }
}
// 버튼에서 부르는 짧은 이름들: data-p(경로) · data-n(저장 이름) · data-t(제목)
const vOpen = (b, lock) => view({ path: b.dataset.p, title: b.dataset.t || b.dataset.p.split('/').pop(), dlName: b.dataset.n, lock, assign: b.dataset.a === '1', grade: b.dataset.g || '' });
const dOpen = (b) => download(b.dataset.p, b.dataset.n, b);
const btnV = (path, title, name, label = '미리보기', cls = '', asg = null) => `<button class="${cls}" data-p="${esc(path)}" data-t="${esc(title)}" data-n="${esc(name || '')}"${asg ? ` data-a="1" data-g="${esc(asg.grade || '')}"` : ''} onclick="LB.vo(this)">${label}</button>`;
// 기출문제 줄의 「출제하기」 버튼 — 미리보기 없이 바로 정답 입력 → 학생 선택
const btnA = (path, title, grade) => `<button class="a" data-p="${esc(path)}" data-t="${esc(title)}" data-g="${esc(grade || '')}" onclick="LB.asg(this)">출제하기</button>`;
const btnD = (path, name, label = '다운로드', cls = '') => `<button class="${cls}" data-p="${esc(path)}" data-n="${esc(name || '')}" onclick="LB.dl(this)">${label}</button>`;
const chip = (fn, v, cur, label, n) => `<span class="chip${v === cur ? ' on' : ''}" onclick="${fn}('${esc(v)}')">${esc(label)}${n != null ? `<span class="n">${n}</span>` : ''}</span>`;

// ═════════ 기출문제 · 기출 변형문제 (Storage pastExams / pastExamVariants) ═════════
const PX_SUBJ_ORDER = ['미적분1', '확률과 통계', '기하'];
const pxGradeOf = (part) => { const m = String(part).normalize('NFC').replace(/\s/g, '').match(/^(중|고)(?:등학교|등)?([123])(?:학년)?/); return m ? m[1] + m[2] : ''; };
const pxSubjOf = (t) => { t = String(t).normalize('NFC').replace(/\s/g, ''); return /확률|확통/.test(t) ? '확률과 통계' : /미적/.test(t) ? '미적분1' : /기하/.test(t) ? '기하' : ''; };
const pxScore = (n) => { const m = String(n).match(/(\d{4})\s*년?\s*(\d)\s*학기\s*(중간|기말)?/); return m ? (+m[1]) * 100 + (+m[2]) * 10 + (m[3] === '기말' ? 2 : m[3] === '중간' ? 1 : 0) : 0; };
const VAR_ROOT = 'pastExamVariants';
const toVar = (p) => String(p).replace(/^pastExams\//, VAR_ROOT + '/');
const toOrig = (p) => String(p).replace(new RegExp('^' + VAR_ROOT + '/'), 'pastExams/');
const PX = { exams: null, files: {}, vars: {}, st: { exam: '', grade: 'all', subj: 'all', q: '' } };
const PV = { st: { exam: '', grade: 'all', q: '' } };
async function pxList(root, exam) {
  const out = [];
  const walk = async (r, parts) => { const res = await listAll(r);
    res.items.forEach((it) => { if (!/\.pdf$/i.test(it.name)) return; const grade = pxGradeOf(parts[0] || '') || parts[0] || '기타';
      const subj = grade === '고2' ? (parts.slice(1).map(pxSubjOf).find(Boolean) || pxSubjOf(it.name) || '과목 미분류') : '';
      out.push({ grade, subj, name: it.name, path: it.fullPath }); });
    await Promise.all(res.prefixes.map((p) => walk(p, [...parts, p.name]))); };
  await walk(ref(storage, root + '/' + exam), []);
  return out.sort((a, b) => ko(a.name, b.name));
}
async function pxExams(force) {
  if (PX.exams && !force) return PX.exams;
  if (force) { PX.files = {}; PX.vars = {}; }
  const [a, b] = await Promise.all([listAll(ref(storage, 'pastExams')), listAll(ref(storage, VAR_ROOT)).catch(() => ({ prefixes: [] }))]);
  PX.exams = a.prefixes.map((p) => p.name).sort((x, y) => (pxScore(y) - pxScore(x)) || ko(y, x));
  PX.varExams = b.prefixes.map((p) => p.name).sort((x, y) => (pxScore(y) - pxScore(x)) || ko(y, x));
  return PX.exams;
}
async function pxLoad(exam) {
  if (!PX.files[exam]) {
    const [files, vars] = await Promise.all([pxList('pastExams', exam).catch(() => []), pxList(VAR_ROOT, exam).catch(() => [])]);
    PX.files[exam] = files; PX.vars[exam] = vars;
  }
}
async function pxInit(force) {
  const list = $('pxList');
  try { await pxExams(force); } catch (e) { list.innerHTML = `<div class="lb-empty">목록을 불러오지 못했어요 (${esc(e.code || e.message)})</div>`; return; }
  if (!PX.exams.length) { list.innerHTML = '<div class="lb-empty">아직 올라온 기출문제가 없어요.</div>'; return; }
  if (!PX.exams.includes(PX.st.exam)) PX.st.exam = PX.exams[0];
  $('pxExam').innerHTML = PX.exams.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join(''); $('pxExam').value = PX.st.exam;
  if (!PX.files[PX.st.exam]) list.innerHTML = '<div class="lb-empty">불러오는 중...</div>';
  await pxLoad(PX.st.exam); pxRender();
}
function pxRender() {
  const files = PX.files[PX.st.exam] || [], st = PX.st, list = $('pxList');
  const vars = new Set((PX.vars[st.exam] || []).map((f) => toOrig(f.path)));
  const cnt = (arr, k) => arr.reduce((m, f) => (m[f[k]] = (m[f[k]] || 0) + 1, m), {});
  const gc = cnt(files, 'grade'); const grades = Object.keys(gc).sort(orderSort(GRADE_ORDER));
  if (st.grade !== 'all' && !gc[st.grade]) st.grade = 'all';
  $('pxG').innerHTML = chip('LB.pxG', 'all', st.grade, '전체 학년', files.length) + grades.map((g) => chip('LB.pxG', g, st.grade, g, gc[g])).join('');
  let shown = st.grade === 'all' ? files : files.filter((f) => f.grade === st.grade);
  if (st.grade === '고2') { const sc = cnt(shown, 'subj'); const subs = Object.keys(sc).sort(orderSort(PX_SUBJ_ORDER)); if (st.subj !== 'all' && !sc[st.subj]) st.subj = 'all';
    $('pxS').innerHTML = chip('LB.pxS', 'all', st.subj, '전체 과목', shown.length) + subs.map((s) => chip('LB.pxS', s, st.subj, s, sc[s])).join(''); if (st.subj !== 'all') shown = shown.filter((f) => f.subj === st.subj); }
  else { $('pxS').innerHTML = ''; st.subj = 'all'; }
  if (st.q) shown = shown.filter((f) => f.name.toLowerCase().includes(st.q));
  if (!shown.length) { list.innerHTML = `<div class="lb-empty">${st.q ? '검색 결과가 없어요.' : '해당하는 기출문제가 없어요.'}</div>`; return; }
  const grp = {}; shown.forEach((f) => { const k = f.grade + '|' + f.subj; (grp[k] = grp[k] || []).push(f); });
  const keys = Object.keys(grp).sort((a, b) => { const [ga, sa] = a.split('|'), [gb, sb] = b.split('|'); return orderSort(GRADE_ORDER)(ga, gb) || orderSort(PX_SUBJ_ORDER)(sa, sb); });
  const vn = shown.filter((f) => vars.has(f.path)).length;
  list.innerHTML = `<div class="lb-meta">${esc(st.exam)} · 총 ${shown.length}개${vn ? ` · 변형문제 ${vn}개` : ''}</div>` + keys.map((k) => { const [g, s] = k.split('|');
    return `<div class="lb-grp"><div class="lb-gh"><span class="g">${esc(g)}</span>${s ? esc(s) : ''}<small>${grp[k].length}개</small></div>${grp[k].map((f) => { const nm = f.name.replace(/\.pdf$/i, ''); const hv = vars.has(f.path);
      return `<div class="lb-row"><span class="nm" title="${esc(f.name)}">${esc(nm)}</span><span class="acts">${btnV(f.path, nm, f.name, '미리보기', '', f)}${btnD(f.path, f.name)}${btnA(f.path, nm, f.grade)}${hv ? btnV(toVar(f.path), nm + ' 변형문제', '변형_' + f.name, '변형 미리보기', 'v', f) + btnD(toVar(f.path), '변형_' + f.name, '변형 다운로드', 'v') + btnA(toVar(f.path), nm + ' 변형문제', f.grade) : ''}</span></div>`; }).join('')}</div>`; }).join('');
}
async function pvInit(force) {
  const list = $('pvList');
  try { await pxExams(force); } catch (e) { list.innerHTML = `<div class="lb-empty">목록을 불러오지 못했어요 (${esc(e.code || e.message)})</div>`; return; }
  const ex = PX.varExams || [];
  if (!ex.length) { $('pvExam').innerHTML = ''; list.innerHTML = '<div class="lb-empty">아직 올라온 기출 변형문제가 없어요.</div>'; return; }
  if (!ex.includes(PV.st.exam)) PV.st.exam = ex[0];
  $('pvExam').innerHTML = ex.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join(''); $('pvExam').value = PV.st.exam;
  if (!PX.vars[PV.st.exam]) list.innerHTML = '<div class="lb-empty">불러오는 중...</div>';
  await pxLoad(PV.st.exam); pvRender();
}
function pvRender() {
  const files = PX.vars[PV.st.exam] || [], st = PV.st, list = $('pvList');
  const gc = files.reduce((m, f) => (m[f.grade] = (m[f.grade] || 0) + 1, m), {}); const grades = Object.keys(gc).sort(orderSort(GRADE_ORDER));
  if (st.grade !== 'all' && !gc[st.grade]) st.grade = 'all';
  $('pvG').innerHTML = chip('LB.pvG', 'all', st.grade, '전체 학년', files.length) + grades.map((g) => chip('LB.pvG', g, st.grade, g, gc[g])).join('');
  let shown = st.grade === 'all' ? files : files.filter((f) => f.grade === st.grade);
  if (st.q) shown = shown.filter((f) => f.name.toLowerCase().includes(st.q));
  if (!shown.length) { list.innerHTML = `<div class="lb-empty">${st.q ? '검색 결과가 없어요.' : '해당하는 변형문제가 없어요.'}</div>`; return; }
  const orig = new Set((PX.files[st.exam] || []).map((f) => f.path));
  const grp = {}; shown.forEach((f) => { const k = f.grade + '|' + f.subj; (grp[k] = grp[k] || []).push(f); });
  const keys = Object.keys(grp).sort((a, b) => { const [ga, sa] = a.split('|'), [gb, sb] = b.split('|'); return orderSort(GRADE_ORDER)(ga, gb) || orderSort(PX_SUBJ_ORDER)(sa, sb); });
  list.innerHTML = `<div class="lb-meta">${esc(st.exam)} · 변형문제 ${shown.length}개</div>` + keys.map((k) => { const [g, s] = k.split('|');
    return `<div class="lb-grp"><div class="lb-gh"><span class="g">${esc(g)}</span>${s ? esc(s) : ''}<small>${grp[k].length}개</small></div>${grp[k].map((f) => { const nm = f.name.replace(/\.pdf$/i, ''); const op = toOrig(f.path);
      return `<div class="lb-row"><span class="nm" title="${esc(f.name)}">${esc(nm)}</span><span class="acts">${btnV(f.path, nm + ' 변형문제', '변형_' + f.name, '미리보기', '', f)}${btnD(f.path, '변형_' + f.name)}${btnA(f.path, nm + ' 변형문제', f.grade)}${orig.has(op) ? btnV(op, nm + ' 원본', f.name, '원본 보기') : ''}</span></div>`; }).join('')}</div>`; }).join('');
}

// ═════════ 시중교재 · 자체교재 (Storage textbooks) ═════════
const TB_LV = ['초등', '중등', '고등'];
const TB_GR = /^(초|중|고)\s*[1-6]/;
const isOwnBook = (path) => /세쌍둥이|자체\s*교재/.test(String(path).normalize('NFC'));
const TB = { files: null, st: { lv: '', gr: '', q: '' }, ow: { lv: '', q: '' } };
function tbParse(full) { const parts = full.split('/').slice(1); const name = parts.pop(); const level = parts[0] || '기타'; let grade = '', rest = parts.slice(1);
  if (rest.length && TB_GR.test(rest[0])) { grade = rest[0]; rest = rest.slice(1); }
  if (/자체\s*교재/.test(rest[0] || '') && rest.length > 1) rest = rest.slice(1);   // 「자체교재」 폴더 아래 교재 이름으로 묶음
  return { level, grade, book: rest[0] || '(분류 없음)', sub: rest.slice(1).join(' / '), name, path: full, own: isOwnBook(full) }; }
async function tbInit(force) {
  const box = LIB_T === 'own' ? $('owList') : $('tbList');
  if (!TB.files || force) {
    box.innerHTML = '<div class="lb-empty">불러오는 중...</div>';
    const files = []; const walk = async (r) => { const res = await listAll(r); res.items.forEach((it) => { if (/\.pdf$/i.test(it.name)) files.push(tbParse(it.fullPath)); }); await Promise.all(res.prefixes.map(walk)); };
    try { await walk(ref(storage, 'textbooks')); } catch (e) { box.innerHTML = `<div class="lb-empty">목록을 불러오지 못했어요 (${esc(e.code || e.message)})</div>`; return; }
    TB.files = files;
  }
  tbRender(); owRender();
}
function bookGroups(list, lock, searching) {
  const key = (f) => f.level + '|' + f.grade + '|' + f.book; const books = {}; list.forEach((f) => (books[key(f)] = books[key(f)] || []).push(f));
  const keys = Object.keys(books).sort((a, b) => { const [la, ga, ba] = a.split('|'), [lb, gb, bb] = b.split('|'); return orderSort(TB_LV)(la, lb) || orderSort(GRADE_ORDER)(ga, gb) || ko(ba, bb); });
  return keys.map((k) => { const fs = books[k], f0 = fs[0]; const subs = {}; fs.forEach((f) => (subs[f.sub] = subs[f.sub] || []).push(f));
    const body = Object.keys(subs).sort(ko).map((s) => (s ? `<div class="lb-sh">${esc(s)}</div>` : '') + subs[s].sort((a, b) => ko(a.name, b.name)).map((f) => { const nm = f.name.replace(/\.pdf$/i, '');
      return `<div class="lb-row"><span class="nm" title="${esc(f.name)}">${esc(nm)}</span><span class="acts">${lock ? `<button data-p="${esc(f.path)}" data-t="${esc(f0.book + ' · ' + nm)}" onclick="LB.vl(this)">미리보기</button>` : btnV(f.path, f0.book + ' · ' + nm, f.name) + btnD(f.path, f.name)}</span></div>`; }).join('')).join('');
    const where = searching ? `<small>${esc(f0.level)}${f0.grade ? ' · ' + esc(f0.grade) : ''}</small>` : '';
    return `<details class="lb-grp"${searching ? ' open' : ''}><summary class="lb-gh">${esc(f0.book)}<small>${fs.length}개</small>${where}</summary>${body}</details>`; }).join('');
}
function tbRender() {
  if (!TB.files) return; const all = TB.files.filter((f) => !f.own), st = TB.st, list = $('tbList');
  if (!all.length) { $('tbL').innerHTML = $('tbG').innerHTML = ''; list.innerHTML = '<div class="lb-empty">아직 올라온 교재가 없어요.</div>'; return; }
  const nb = (arr) => new Set(arr.map((f) => f.level + '|' + f.grade + '|' + f.book)).size;
  const lvs = [...new Set(all.map((f) => f.level))].sort(orderSort(TB_LV)); if (!lvs.includes(st.lv)) st.lv = lvs.includes('중등') ? '중등' : lvs[0];
  $('tbL').innerHTML = lvs.map((l) => chip('LB.tbL', l, st.lv, l, nb(all.filter((f) => f.level === l)))).join('');
  const inLv = all.filter((f) => f.level === st.lv); const grs = [...new Set(inLv.map((f) => f.grade).filter(Boolean))].sort(orderSort(GRADE_ORDER.concat(['초1', '초2', '초3', '초4', '초5', '초6'])));
  if (grs.length) { if (!grs.includes(st.gr)) st.gr = grs[0]; $('tbG').innerHTML = grs.map((g) => chip('LB.tbG', g, st.gr, g, nb(inLv.filter((f) => f.grade === g)))).join(''); } else { st.gr = ''; $('tbG').innerHTML = ''; }
  const shown = st.q ? all.filter((f) => (f.book + ' ' + f.sub + ' ' + f.name).toLowerCase().includes(st.q)) : inLv.filter((f) => !grs.length || f.grade === st.gr);
  $('tbL').style.opacity = $('tbG').style.opacity = st.q ? '.45' : '';
  list.innerHTML = shown.length ? `<div class="lb-meta">${st.q ? '검색 결과' : esc(st.lv) + (st.gr ? ' · ' + esc(st.gr) : '')} · 교재 ${nb(shown)}종 · 파일 ${shown.length}개 · 교재를 누르면 파일이 펼쳐져요</div>` + bookGroups(shown, false, !!st.q) : `<div class="lb-empty">${st.q ? '검색 결과가 없어요.' : '교재가 없어요.'}</div>`;
}
function owRender() {
  if (!TB.files) return; const all = TB.files.filter((f) => f.own), st = TB.ow, list = $('owList');
  if (!all.length) { $('owL').innerHTML = ''; list.innerHTML = '<div class="lb-empty">아직 올라온 자체교재가 없어요.<br><small>관리자 페이지 「시중교재」에서 폴더 이름에 「세쌍둥이」나 「자체교재」를 넣어 올리면 여기에 떠요.</small></div>'; return; }
  const lvs = [...new Set(all.map((f) => f.level))].sort(orderSort(TB_LV)); if (st.lv && !lvs.includes(st.lv)) st.lv = '';
  $('owL').innerHTML = chip('LB.owL', '', st.lv, '전체', all.length) + lvs.map((l) => chip('LB.owL', l, st.lv, l, all.filter((f) => f.level === l).length)).join('');
  const shown = all.filter((f) => (!st.lv || f.level === st.lv) && (!st.q || (f.book + ' ' + f.sub + ' ' + f.name).toLowerCase().includes(st.q)));
  list.innerHTML = shown.length ? `<div class="lb-meta">자체교재 ${shown.length}개 · 화면에서 미리보기만 할 수 있어요</div>` + bookGroups(shown, true, !!st.q) : '<div class="lb-empty">조건에 맞는 자체교재가 없어요.</div>';
}

// ═════════ 부교재 프린트 · 기말고사 원본 (Firestore subMaterials + Storage subMaterials/{id}/파일) ═════════
const SM_MAX = 50 * 1024 * 1024;
const EO_KIND = 'examOriginal';
const EO_EXAM = { key: '2026-2-final', name: '2026년 2학기 기말고사' };   // 다음 시험 때는 이것만 바꾸면 됨 (선생님 포털과 같은 값)
const normSc = (t) => String(t || '').replace(/\s+/g, '').trim();
const okType = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name) || /^image\//.test(f.type) || /\.(jpe?g|png|heic|heif|webp|gif)$/i.test(f.name);
const cType = (f) => f.type || (/\.pdf$/i.test(f.name) ? 'application/pdf' : /\.png$/i.test(f.name) ? 'image/png' : /\.hei[cf]$/i.test(f.name) ? 'image/heic' : /\.webp$/i.test(f.name) ? 'image/webp' : 'image/jpeg');
const itTime = (it) => it.createdAtMs || (it.createdAt?.seconds ? it.createdAt.seconds * 1000 : (Date.parse(it.createdAtStr || '') || 0));
const PICK = { sm: [], eo: [], vr: [] }; let pickSeq = 0; const BUSY = {};
const MSG = (k, m, t) => { const el = $(k + 'Msg'); if (!el) return; el.textContent = m; el.className = 'lb-msg ' + (t || ''); };
function bindDrop(k) {
  const drop = $(k + 'Drop'), inp = $(k + 'File'); if (!drop) return;
  drop.onclick = () => inp.click(); inp.onchange = () => { addFiles(k, inp.files); inp.value = ''; };
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files?.length) addFiles(k, e.dataTransfer.files); });
}
function addFiles(k, files) {
  const max = k === 'vr' ? 30 * 1024 * 1024 : SM_MAX;
  for (const f of Array.from(files)) {
    if (!okType(f)) { MSG(k, `${f.name}: PDF나 사진 파일만 올릴 수 있어요.`, 'err'); continue; }
    if (f.size > max) { MSG(k, `${f.name}: ${max / 1048576}MB가 넘어서 올릴 수 없어요.`, 'err'); continue; }
    PICK[k].push({ file: f, key: k + (++pickSeq) });
  }
  renderPick(k);
}
function renderPick(k) { $(k + 'Pick').innerHTML = PICK[k].map((p) => `<div class="lb-pi" id="pk-${p.key}"><span>${esc(p.file.name)}</span><small>${fsize(p.file.size)}</small><div class="pg"><i></i></div><button onclick="LB.unpick('${k}','${p.key}')">빼기</button></div>`).join(''); }
function unpick(k, key) { if (BUSY[k]) return; PICK[k] = PICK[k].filter((p) => p.key !== key); renderPick(k); }
const upOne = (path, f, key) => new Promise((res, rej) => { const task = uploadBytesResumable(ref(storage, path), f, { contentType: cType(f) });
  task.on('state_changed', (s) => { const bar = document.querySelector(`#pk-${key} .pg i`); if (bar) bar.style.width = (s.bytesTransferred / s.totalBytes * 100) + '%'; }, rej, res); });
let schoolsDone = false;
async function fillSchools(extra) {
  const set = new Set((extra || []).filter(Boolean));
  if (!schoolsDone) { schoolsDone = true; try { const snap = await getDocs(window.HCS_SCOPE ? query(collection(db, 'students'), where('teacherUid', '==', window.HCS_SCOPE)) : collection(db, 'students'));   /* (2026.12.21) 선생님은 담당 학생만 */ snap.forEach((d) => { const s = normSc(d.data().school); if (s) set.add(s); }); } catch (e) {} fillSchools.base = set; }
  const all = new Set([...(fillSchools.base || []), ...set]); fillSchools.base = all;
  $('lbSchools').innerHTML = [...all].sort(ko).map((s) => `<option value="${esc(s)}">`).join('');
}
function setMyBranch() { const b = BRANCHES.includes(me.branch) ? me.branch : ''; if (b) ['smBr', 'eoBr', 'vrBr'].forEach((id) => { const el = $(id); if (el && !el.dataset.set) { el.value = b; el.dataset.set = '1'; } }); }
const SM = { items: null, st: { br: '', gr: '', q: '' } }, EO = { items: null, st: { br: '', gr: '', q: '' } };
async function smInit(force) {
  setMyBranch();
  if (!SM.items || force) { $('smList').innerHTML = '<div class="lb-empty">불러오는 중...</div>';
    try { const snap = await getDocs(collection(db, 'subMaterials')); SM.items = []; snap.forEach((d) => { if (d.data().kind !== EO_KIND) SM.items.push({ id: d.id, ...d.data() }); }); }
    catch (e) { SM.items = null; $('smList').innerHTML = `<div class="lb-empty">불러오지 못했어요 (${esc(e.code || e.message)})</div>`; return; } }
  fillSchools(SM.items.map((x) => x.school)); listRender('sm');
}
async function eoInit(force) {
  setMyBranch(); $('eoHead').textContent = EO_EXAM.name + ' 원본 올리기';
  if (!EO.items || force) { $('eoList').innerHTML = '<div class="lb-empty">불러오는 중...</div>';
    try { const snap = await getDocs(query(collection(db, 'subMaterials'), where('kind', '==', EO_KIND))); EO.items = []; snap.forEach((d) => { if (d.data().examKey === EO_EXAM.key) EO.items.push({ id: d.id, ...d.data() }); }); }
    catch (e) { EO.items = null; $('eoList').innerHTML = `<div class="lb-empty">불러오지 못했어요 (${esc(e.code || e.message)})</div>`; return; } }
  fillSchools(EO.items.map((x) => x.school)); listRender('eo');
}
function listRender(k) {
  const S = k === 'sm' ? SM : EO, st = S.st, items = S.items || [], list = $(k + 'List'); const B = k === 'sm' ? 'LB.smB' : 'LB.eoB', G = k === 'sm' ? 'LB.smG' : 'LB.eoG';
  const inBr = items.filter((it) => !st.br || it.branch === st.br);
  $(k + 'B').innerHTML = chip(B, '', st.br, '전체 관', items.length) + BRANCHES.map((b) => chip(B, b, st.br, b, items.filter((it) => it.branch === b).length)).join('');
  $(k + 'G').innerHTML = chip(G, '', st.gr, '전체 학년', inBr.length) + GRADE_ORDER.filter((g) => inBr.some((it) => it.grade === g)).map((g) => chip(G, g, st.gr, g, inBr.filter((it) => it.grade === g).length)).join('');
  const q = normSc(st.q);
  const shown = inBr.filter((it) => (!st.gr || it.grade === st.gr) && (!q || normSc(`${it.school}${it.subject || ''}${it.title || ''}${it.fileName || ''}`).includes(q)));
  if (!shown.length) { list.innerHTML = `<div class="lb-empty">${items.length ? '조건에 맞는 자료가 없어요.' : k === 'sm' ? '아직 올라온 부교재 프린트가 없어요.' : '아직 올라온 기말고사 원본이 없어요.'}</div>`; return; }
  const grp = {}; shown.forEach((it) => { const kk = `${it.branch}|${it.grade}|${it.school}|${it.subject || ''}`; (grp[kk] = grp[kk] || []).push(it); });
  const keys = Object.keys(grp).sort((a, b) => { const [ab, ag, as, au] = a.split('|'), [bb, bg, bs, bu] = b.split('|'); return BRANCHES.indexOf(ab) - BRANCHES.indexOf(bb) || gradeIdx(ag) - gradeIdx(bg) || ko(as, bs) || ko(au, bu); });
  const fresh = Date.now() - (k === 'sm' ? 7 : 1) * 86400000;
  list.innerHTML = `<div class="lb-meta">${k === 'eo' ? esc(EO_EXAM.name) + ' · ' : ''}총 ${shown.length}개</div>` + keys.map((kk) => { const [b, g, s, u] = kk.split('|');
    const rows = grp[kk].sort((x, y) => itTime(y) - itTime(x));
    return `<div class="lb-grp"><div class="lb-gh"><span class="br ${brCls(b)}">${esc(b)}</span><span class="g">${esc(g)}</span>${esc(s)}${u ? ' · ' + esc(u) : ''}<small>${rows.length}개</small></div>${rows.map((it) => {
      const t = itTime(it); const mine = me && (it.uploaderUid === me.uid || me.role === 'admin');
      const title = k === 'eo' ? (it.fileName || it.title) : (it.title || it.fileName);
      const dlName = k === 'eo' ? `${it.school}_${it.grade}${it.subject ? '_' + it.subject : ''}_기말원본_${it.fileName || it.title}` : `${it.school}_${it.grade}_${it.fileName || it.title}`;
      return `<div class="lb-row"><span class="nm">${esc(title)}${t > fresh ? '<span class="lb-new">NEW</span>' : ''}${it.workDone ? '<span class="lb-done">작업 완료</span>' : ''}<small>${esc(it.uploaderName || '')} 선생님${t ? ' · ' + ymd(t) : ''}${it.size ? ' · ' + fsize(it.size) : ''}</small></span>
        <span class="acts">${btnV(it.path, `${it.school} ${it.grade} · ${title}`, dlName)}${btnD(it.path, dlName)}${mine ? `<button class="del" onclick="LB.del('${k}','${esc(it.id)}',this)">삭제</button>` : ''}</span></div>`; }).join('')}</div>`; }).join('');
}
async function upload(k) {
  if (BUSY[k]) return; await meReady;
  const br = $(k + 'Br').value, gr = $(k + 'Gr').value, sc = normSc($(k + 'Sc').value);
  const subj = k === 'eo' && gr === '고2' ? $('eoSu').value : '';
  const title = k === 'sm' ? $('smTi').value.trim() : '';
  if (!gr) { MSG(k, '학년을 선택해 주세요.', 'err'); return; }
  if (!sc) { MSG(k, '학교를 입력해 주세요.', 'err'); $(k + 'Sc').focus(); return; }
  if (k === 'eo' && gr === '고2' && !subj) { MSG(k, '고2는 과목을 선택해 주세요.', 'err'); return; }
  if (!PICK[k].length) { MSG(k, '올릴 파일을 선택해 주세요.', 'err'); return; }
  BUSY[k] = true; const btn = $(k + 'Go'); btn.disabled = true; btn.textContent = '올리는 중...';
  let ok = 0; const fails = []; const many = PICK[k].length > 1;
  for (const p of [...PICK[k]]) {
    const f = p.file; const id = doc(collection(db, 'subMaterials')).id; const path = `subMaterials/${id}/${f.name.replace(/[\\/#?\[\]*]/g, '_')}`;
    try {
      await upOne(path, f, p.key);
      const base = f.name.replace(/\.[^.]+$/, '');
      const data = { branch: br, grade: gr, school: sc, fileName: f.name, path, size: f.size, contentType: cType(f), uploaderUid: me.uid, uploaderName: me.name,
        createdAt: serverTimestamp(), createdAtStr: new Date().toISOString(), createdAtMs: Date.now() };
      if (k === 'eo') Object.assign(data, { kind: EO_KIND, examKey: EO_EXAM.key, examName: EO_EXAM.name, subject: subj, title: base });
      else data.title = title ? (many ? `${title} - ${base}` : title) : base;
      await setDoc(doc(db, 'subMaterials', id), data);
      PICK[k] = PICK[k].filter((x) => x.key !== p.key); ok++;
    } catch (e) { fails.push(`${f.name}(${e.code || e.message})`); try { await deleteObject(ref(storage, path)); } catch (_) {} }
  }
  BUSY[k] = false; btn.disabled = false; btn.textContent = '올리기'; renderPick(k);
  if (ok) { MSG(k, `${br} ${sc} ${gr}${subj ? ' ' + subj : ''} ${ok}개를 올렸어요.`, 'ok'); if (k === 'sm') $('smTi').value = ''; }
  if (fails.length) MSG(k, '못 올린 파일: ' + fails.join(', '), 'err');
  if (k === 'sm') smInit(true); else eoInit(true);
}
async function del(k, id, btn) {
  const S = k === 'sm' ? SM : EO; const it = (S.items || []).find((x) => x.id === id); if (!it) return;
  if (!confirm(`「${it.school} ${it.grade} — ${it.fileName || it.title}」을(를) 삭제할까요?\n다른 선생님도 더 이상 볼 수 없어요.`)) return;
  btn.disabled = true;
  try { try { await deleteObject(ref(storage, it.path)); } catch (e) { if (e.code !== 'storage/object-not-found') throw e; }
    await deleteDoc(doc(db, 'subMaterials', it.id)); S.items = S.items.filter((x) => x.id !== id); listRender(k); toast('삭제했어요'); }
  catch (e) { btn.disabled = false; alert('삭제하지 못했어요 (' + (e.code || e.message) + ')'); }
}

// ═════════ 변형문제 요청 · 완성된 변형 시험지 (Firestore variantRequests + Storage variantRequests/ · variantDone/) ═════════
const VR_DONE = '시험지 제작 완료';
const VR_STEPS = ['요청', '검수 완료', '제작 중', VR_DONE];
const vrSt = (r) => (r.status === 'HCS 등록 완료' ? VR_DONE : (r.status || '요청'));
const SUBJ = { '공수1': '공통수학1', '공수2': '공통수학2', '확통': '확률과 통계' };
const vrHead = (r) => `<span style="color:${r.branch === '산본관' ? '#9a6b00' : 'var(--acc)'}">[${esc(r.branch)}]</span> ${esc(SUBJ[r.subject] || r.subject)} · ${r.mode === '조건' ? '조건 변경' : '숫자만 변경'} · 원본당 ${esc(r.count || 1)}개`;
const doneBtns = (r) => (r.doneFiles || []).map((f) => btnV(f.path, f.name, f.name, '미리보기 · ' + esc(f.name)) + btnD(f.path, f.name, '다운로드', 'yel')).join('');
const VD = { rows: null, br: 'all' }; let VR_ROWS = [];
async function vdInit(force) {
  const list = $('vdList');
  if (!VD.rows || force) { list.innerHTML = '<div class="lb-empty">불러오는 중...</div>';
    try { const snap = await getDocs(query(collection(db, 'variantRequests'), where('status', 'in', [VR_DONE, 'HCS 등록 완료'])));
      VD.rows = []; snap.forEach((d) => { const x = { id: d.id, ...d.data() }; if ((x.doneFiles || []).length) VD.rows.push(x); });
      VD.rows.sort((a, b) => String(b.doneAtStr || b.updatedAtStr || '').localeCompare(String(a.doneAtStr || a.updatedAtStr || ''))); }
    catch (e) { VD.rows = null; list.innerHTML = `<div class="lb-empty">불러오지 못했어요 (${esc(e.message)})</div>`; return; } }
  const n = (b) => VD.rows.filter((r) => b === 'all' || r.branch === b).length;
  $('vdB').innerHTML = chip('LB.vdB', 'all', VD.br, '전체', n('all')) + BRANCHES.map((b) => chip('LB.vdB', b, VD.br, b, n(b))).join('');
  const shown = VD.rows.filter((r) => VD.br === 'all' || r.branch === VD.br);
  list.innerHTML = shown.length ? '<div class="lb-grp">' + shown.map((r) => `<div class="lb-req"><div class="t">${vrHead(r)}</div><div class="m">${esc(r.teacherName || '')} 선생님 요청${r.doneAtStr ? ' · ' + ymd(r.doneAtStr) + ' 완성' : ''}${r.memo ? ' · ' + esc(r.memo) : ''}</div><div class="files">${doneBtns(r)}</div></div>`).join('') + '</div>'
    : '<div class="lb-empty">아직 완성된 변형 시험지가 없어요.</div>';
}
const VA = { br: 'all', st: 'open' };
const VR_LABEL = { open: '진행 중', '요청': '검수 대기', [VR_DONE]: '제작 완료', '반려': '반려', all: '전체' };
async function vrInit() {
  setMyBranch();
  const adm = me.role === 'admin';
  $('vrFormCard').style.display = adm ? 'none' : '';
  $('vrListHead').firstChild.textContent = adm ? '변형문제 요청 관리' : '내 변형문제 요청';
  const list = $('vrList'); list.innerHTML = '<div class="lb-empty">불러오는 중...</div>';
  try { const snap = await getDocs(adm ? collection(db, 'variantRequests') : query(collection(db, 'variantRequests'), where('teacherUid', '==', me.uid)));
    VR_ROWS = []; snap.forEach((d) => VR_ROWS.push({ id: d.id, ...d.data() })); VR_ROWS.sort((a, b) => String(b.createdAtStr || '').localeCompare(String(a.createdAtStr || ''))); }
  catch (e) { list.innerHTML = `<div class="lb-empty">불러오지 못했어요 (${esc(e.message)})</div>`; return; }
  vrRender();
  if (adm) vrOrphans();
}
function vrRender() {
  const adm = me.role === 'admin', list = $('vrList');
  let rows = VR_ROWS;
  if (adm) {
    const inSt = (r, st) => st === 'all' || (st === 'open' ? ![VR_DONE, '반려'].includes(vrSt(r)) : vrSt(r) === st);
    const n = (b, st) => VR_ROWS.filter((r) => (b === 'all' || r.branch === b) && inSt(r, st)).length;
    $('vrB').innerHTML = chip('LB.vaB', 'all', VA.br, '전체 관', n('all', VA.st)) + BRANCHES.map((b) => chip('LB.vaB', b, VA.br, b, n(b, VA.st))).join('');
    $('vrS').innerHTML = ['open', '요청', VR_DONE, '반려', 'all'].map((st) => chip('LB.vaS', st, VA.st, VR_LABEL[st], n(VA.br, st))).join('');
    rows = VR_ROWS.filter((r) => (VA.br === 'all' || r.branch === VA.br) && inSt(r, VA.st));
  } else { $('vrB').innerHTML = $('vrS').innerHTML = ''; }
  if (!rows.length) { list.innerHTML = `<div class="lb-empty">${adm ? '해당하는 요청이 없어요.' : '아직 요청한 변형문제가 없어요.'}</div>`; return; }
  list.innerHTML = '<div class="lb-grp">' + rows.map((r) => { const st = vrSt(r), idx = VR_STEPS.indexOf(st);
    const steps = st === '반려' ? '<span style="background:var(--bad);color:#fff">반려</span>' : VR_STEPS.map((s, i) => `<span class="${i <= idx ? 'on' : ''}">${s}</span>`).join('<i style="color:#ccc">›</i>');
    const orig = (r.files || []).map((f) => btnV(f.path, '원본 · ' + f.name, f.name, '원본 · ' + esc(f.name))).join('');
    const done = r.doneFiles || [];
    const admBox = !adm ? '' : `<div class="lb-adm">
      <div class="row"><b style="font-size:13px;margin-right:6px">진행 상황</b>${VR_STEPS.map((s) => `<button class="stb${s === VR_DONE ? ' done' : ''}${st === s ? ' on' : ''}" onclick="LB.vaSet('${esc(r.id)}','${s}')">${s}</button>`).join('')}<button class="stb rej${st === '반려' ? ' on' : ''}" onclick="LB.vaSet('${esc(r.id)}','반려')">반려</button><span style="flex:1"></span><button onclick="LB.vaZip('${esc(r.id)}',this)">작업 묶음 내려받기</button></div>
      <div class="row"><input id="vaNote-${esc(r.id)}" value="${esc(r.reviewNote || '')}" placeholder="선생님께 보일 한마디 (진행 상황 · 검수 의견 · 반려 이유)"><button onclick="LB.vaNote('${esc(r.id)}')">의견 저장</button></div>
      <div class="row"><b style="font-size:13px;color:var(--ok)">완성 시험지 ${done.length ? done.length + '개' : '없음'}</b>${done.map((f, i) => `<span style="display:inline-flex;gap:4px;align-items:center">${btnV(f.path, f.name, f.name, esc(f.name))}<button class="del" style="color:var(--bad);padding:4px 8px" onclick="LB.vaRm('${esc(r.id)}',${i})">지우기</button></span>`).join('')}
        <input type="file" id="vaFile-${esc(r.id)}" multiple hidden onchange="LB.vaUp('${esc(r.id)}',this.files);this.value=''"><button class="pri" id="vaUp-${esc(r.id)}" onclick="document.getElementById('vaFile-${esc(r.id)}').click()">완성 시험지 올리기</button></div>
      <div class="m" style="margin-top:6px">상태를 바꾸면 요청한 선생님 앱으로 알림이 가요. 「${VR_DONE}」을 누르면 선생님 전체에게 알림이 가고 「완성된 변형 시험지」에 올라가요.${st === VR_DONE && r.doneAtStr ? ' · 완료 ' + ymd(r.doneAtStr) : ''}</div></div>`;
    return `<div class="lb-req"><div style="display:flex;gap:10px;align-items:flex-start"><div style="flex:1;min-width:0"><div class="t">${vrHead(r)}</div>
      <div class="m">${esc(r.reqId || r.id)}${adm ? ' · ' + esc(r.teacherName || '') + ' 선생님' : ''}${r.createdAtStr ? ' · ' + ymd(r.createdAtStr) : ''}${r.memo ? ' · ' + esc(r.memo) : ''}</div>
      <div class="files">${orig}</div><div class="steps">${steps}</div>${r.reviewNote && !adm ? `<div class="rv">${esc(r.reviewNote)}</div>` : ''}
      ${st === VR_DONE && !adm ? `<div class="files">${done.length ? doneBtns(r) : '<span class="m">완성 파일 준비 중</span>'}</div>` : ''}${admBox}</div>
      ${st === '요청' && !adm && r.teacherUid === me.uid ? `<button class="sm del" style="color:var(--bad)" onclick="LB.vrCancel('${esc(r.id)}')">요청 취소</button>` : ''}</div></div>`; }).join('') + '</div>';
}
// ── 관리자: 원본 파일은 올라갔는데 요청서(Firestore)가 저장되지 않은 요청 찾기 → 요청으로 등록 ──
let VR_ORPH = [];
async function vrOrphans() {
  const box = $('vrOrph'); VR_ORPH = [];
  try {
    const ts = await getDocs(collection(db, 'teachers')); const T = {}; ts.forEach((d) => { T[d.id] = d.data(); });
    const have = new Set(VR_ROWS.map((r) => r.reqId || r.id));
    for (const uid of Object.keys(T)) {
      let res; try { res = await listAll(ref(storage, 'variantRequests/' + uid)); } catch (e) { continue; }
      for (const p of res.prefixes) { if (have.has(p.name)) continue;
        const fl = await listAll(p).catch(() => ({ items: [] }));
        VR_ORPH.push({ reqId: p.name, uid, name: T[uid].name || '', branch: T[uid].branch || '', files: fl.items.map((it) => ({ name: it.name.replace(/^\d+_/, ''), path: it.fullPath })) }); }
    }
  } catch (e) { console.warn('[요청 누락 찾기]', e); }
  if (!VR_ORPH.length) { box.innerHTML = ''; return; }
  const dt = (id) => { const m = /REQ-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/.exec(id); return m ? `${+m[2]}/${+m[3]} ${m[4]}:${m[5]}` : ''; };
  box.innerHTML = `<div class="lb-orph"><b style="color:var(--bad)">요청서가 저장되지 않은 요청 ${VR_ORPH.length}건</b><div class="m" style="font-size:12.5px;color:var(--sub);margin:4px 0 8px">원본 파일은 올라왔는데 요청 목록에 빠진 요청이에요. 과목을 고르고 「요청으로 등록」을 누르면 목록에 들어가요.</div>` +
    VR_ORPH.map((o, i) => `<div style="padding:8px 0;border-top:1px solid #f3d6d6"><div style="font-weight:700;font-size:14px">${esc(o.name)} 선생님 · ${esc(o.branch || '관 미지정')} · ${esc(dt(o.reqId))} <small style="color:var(--sub);font-weight:400">${esc(o.reqId)}</small></div>
      <div class="files" style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">${o.files.map((f) => btnV(f.path, '원본 · ' + f.name, f.name, '원본 · ' + esc(f.name))).join('') || '<span style="color:var(--sub);font-size:13px">파일 없음</span>'}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><select id="voSu-${i}" style="width:auto;padding:6px 10px"><option value="">과목 선택</option>${['중1-1', '중1-2', '중2-1', '중2-2', '중3-1', '중3-2'].map((x) => `<option>${x}</option>`).join('')}<option value="공수1">공통수학1</option><option value="공수2">공통수학2</option><option>대수</option><option>미적분1</option><option value="확통">확률과 통계</option><option>기하</option><option>미적분2</option></select>
        <select id="voMo-${i}" style="width:auto;padding:6px 10px"><option value="숫자">숫자만 변경</option><option value="조건">조건 변경</option></select><button class="pri sm" onclick="LB.voAdd(${i},this)">요청으로 등록</button></div></div>`).join('') + '</div>';
}
async function voAdd(i, btn) {
  const o = VR_ORPH[i]; if (!o) return; const subject = $('voSu-' + i).value; if (!subject) { toast('과목을 골라 주세요'); return; }
  const m = /REQ-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(o.reqId); const at = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).toISOString() : new Date().toISOString();
  btn.disabled = true;
  try {
    await setDoc(doc(db, 'variantRequests', o.reqId), { reqId: o.reqId, branch: BRANCHES.includes(o.branch) ? o.branch : '평촌관', subject, mode: $('voMo-' + i).value, count: 1, memo: '(요청서 누락 → 관리자가 다시 등록)',
      files: o.files.map((f) => ({ name: f.name, path: f.path, size: 0, type: /\.pdf$/i.test(f.name) ? 'application/pdf' : 'image/jpeg' })),
      teacherUid: o.uid, teacherName: o.name, status: '요청', reviewNote: '', hcsCount: 0, restored: true, createdAtStr: at, updatedAtStr: new Date().toISOString() });
    toast('요청 목록에 등록했어요'); vrInit();
  } catch (e) { btn.disabled = false; alert('등록하지 못했어요: ' + e.message); }
}
// ── 관리자: 진행 상황 · 의견 · 완성 시험지 ──
const vaFind = (id) => VR_ROWS.find((x) => x.id === id);
async function vaNotice(r) {   // 선생님 포털 팝업(settings/pastExamNotice)에도 기록 — 앱 알림은 서버 함수가 보냄
  try { const now = Date.now(); const item = { id: now.toString(36) + 'v', kind: '변형시험지', at: now, exam: `${SUBJ[r.subject] || r.subject} 변형 시험지`,
      grades: [r.branch || '', `${r.teacherName || ''} 선생님 요청`].filter(Boolean), count: (r.doneFiles || []).length, files: (r.doneFiles || []).map((f) => f.name).slice(0, 8), by: me.name || '' };
    const nref = doc(db, 'settings', 'pastExamNotice'); const snap = await getDoc(nref); const old = snap.exists() && Array.isArray(snap.data().items) ? snap.data().items : [];
    await setDoc(nref, { items: [item].concat(old).slice(0, 30), updatedAt: now }); } catch (e) { console.warn('[변형 시험지 알림]', e); }
}
async function vaSet(id, status) {
  const r = vaFind(id); if (!r) return; const note = ($('vaNote-' + id)?.value || '').trim();
  if (vrSt(r) === status && status !== VR_DONE) return;
  if (status === '반려' && !note && !confirm('반려 이유 없이 반려할까요? (의견 칸에 적으면 선생님 화면에 보여요)')) return;
  const patch = { status, reviewNote: note, updatedAtStr: new Date().toISOString(), reviewedBy: me.name || '' };
  if (status === VR_DONE) {
    if (!(r.doneFiles || []).length) { alert('완성 시험지 파일을 먼저 올려 주세요.'); return; }
    if (!confirm(vrSt(r) === VR_DONE ? '이미 제작 완료된 요청이에요. 선생님 전체에게 알림을 한 번 더 보낼까요?' : `「${VR_DONE}」로 바꾸면 선생님 전체에게 알림이 가고, 완성 시험지 ${r.doneFiles.length}개를 모든 선생님이 내려받을 수 있어요. 진행할까요?`)) return;
    patch.doneAtStr = new Date().toISOString(); patch.notifyAt = Date.now();   // 같은 상태로 다시 누르면 notifyAt 이 바뀌어 서버가 알림을 다시 보냄
  }
  try { await updateDoc(doc(db, 'variantRequests', id), patch); Object.assign(r, patch); vrRender(); toast(status === VR_DONE ? '제작 완료 · 선생님 전체에게 알림을 보냈어요' : `「${status}」로 바꿨어요 · 요청한 선생님께 알림이 가요`); }
  catch (e) { alert('저장하지 못했어요: ' + e.message); return; }
  if (status === VR_DONE) { await vaNotice(r); VD.rows = null; }
}
async function vaNote(id) { const r = vaFind(id); const note = ($('vaNote-' + id)?.value || '').trim();
  try { await updateDoc(doc(db, 'variantRequests', id), { reviewNote: note, updatedAtStr: new Date().toISOString() }); if (r) r.reviewNote = note; toast('의견을 저장했어요'); } catch (e) { alert('저장하지 못했어요: ' + e.message); } }
async function vaUp(id, list) {
  const r = vaFind(id); const files = [...(list || [])]; if (!r || !files.length) return;
  const big = files.filter((f) => f.size > 50 * 1024 * 1024); if (big.length) { alert('50MB가 넘는 파일은 올릴 수 없어요:\n' + big.map((f) => f.name).join('\n')); return; }
  const btn = $('vaUp-' + id); const done = (r.doneFiles || []).slice(), fails = [];
  for (const [i, f] of files.entries()) { if (btn) { btn.disabled = true; btn.textContent = `올리는 중 ${i + 1}/${files.length}`; }
    const path = `variantDone/${r.reqId || id}/${Date.now().toString(36)}_${f.name.replace(/[\\/#?\[\]*]/g, '_')}`;
    try { await uploadBytes(ref(storage, path), f, { contentType: f.type || (/\.pdf$/i.test(f.name) ? 'application/pdf' : 'application/octet-stream') }); done.push({ name: f.name, path, size: f.size }); }
    catch (e) { fails.push(`${f.name} (${e.code || e.message})`); } }
  try { await updateDoc(doc(db, 'variantRequests', id), { doneFiles: done, updatedAtStr: new Date().toISOString() }); r.doneFiles = done; } catch (e) { fails.push('목록 저장 실패: ' + e.message); }
  vrRender(); if (fails.length) alert('올리지 못한 파일:\n' + fails.join('\n')); else toast(`완성 시험지 ${files.length}개를 올렸어요 · 다 올렸으면 「${VR_DONE}」을 눌러 주세요`);
}
async function vaRm(id, idx) {
  const r = vaFind(id); const f = r && (r.doneFiles || [])[idx]; if (!f || !confirm(`「${f.name}」 파일을 지울까요? 선생님 화면에서도 사라져요.`)) return;
  try { await deleteObject(ref(storage, f.path)); } catch (e) {}
  const done = r.doneFiles.filter((_, i) => i !== idx);
  try { await updateDoc(doc(db, 'variantRequests', id), { doneFiles: done, updatedAtStr: new Date().toISOString() }); r.doneFiles = done; vrRender(); } catch (e) { alert('저장하지 못했어요: ' + e.message); }
}
async function vaZip(id, btn) {   // 요청서.json + 원본 → zip (다른 컴퓨터 Claude 작업용 · 관리자 페이지와 같은 내용)
  const r = vaFind(id); if (!r) return; btn.disabled = true; const label = btn.textContent; btn.textContent = '묶는 중...';
  try {
    if (!window.JSZip) await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'; sc.onload = res; sc.onerror = () => rej(new Error('압축 도구를 불러오지 못했어요')); document.head.appendChild(sc); });
    const zip = new window.JSZip(); const names = [];
    for (const f of r.files || []) { const url = await getDownloadURL(ref(storage, f.path)); const nm = f.path.split('/').pop(); zip.file(nm, await (await fetch(url)).blob()); names.push(nm); }
    zip.file('요청서.json', JSON.stringify({ reqId: r.reqId, branch: r.branch, teacher: r.teacherName, subject: r.subject, mode: r.mode, count: +r.count || 1, memo: r.memo || '', files: names }, null, 2));
    zip.file('읽어주세요.txt', [`변형문제 요청 ${r.reqId}`, '', '이 묶음과 함께 아래 두 파일을 Claude에게 주세요.', ' · C:\\Users\\smc18\\Desktop\\문제DB\\_작업\\변형요청\\변형요청_작업지시서.md', ` · C:\\Users\\smc18\\Desktop\\문제DB\\_작업\\변형요청\\코드표\\코드표_${r.subject}.tsv (있으면)`, '', `완성된 시험지는 HCS › 변형 › 변형문제 요청에서 이 요청에 올리고 「${VR_DONE}」을 눌러 주세요.`].join('\r\n'));
    const blob = await zip.generateAsync({ type: 'blob' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${r.reqId}_작업묶음.zip`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    if (vrSt(r) === '요청' || vrSt(r) === '검수 완료') { if (confirm('작업 묶음을 받았어요. 진행 상황을 「제작 중」으로 바꿀까요? (요청한 선생님께 알림이 가요)')) await vaSet(id, '제작 중'); }
  } catch (e) { alert('작업 묶음을 만들지 못했어요: ' + e.message); }
  finally { btn.disabled = false; btn.textContent = label; }
}
function vrNewId() { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `REQ-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; }
async function vrSend() {
  if (BUSY.vr) return; await meReady;
  const branch = $('vrBr').value, subject = $('vrSu').value, mode = $('vrMo').value, count = +$('vrCo').value || 1, memo = $('vrMe').value.trim();
  if (!subject) { MSG('vr', '과목을 골라 주세요.', 'err'); return; }
  if (!PICK.vr.length) { MSG('vr', '원본 문제 PDF나 사진을 올려 주세요.', 'err'); return; }
  BUSY.vr = true; const btn = $('vrGo'); btn.disabled = true; btn.textContent = '올리는 중...';
  const reqId = vrNewId(); const files = [], fails = [];
  for (const [i, p] of PICK.vr.entries()) { const f = p.file; const path = `variantRequests/${me.uid}/${reqId}/${String(i + 1).padStart(2, '0')}_${f.name.replace(/[\\/#?\[\]*]/g, '_')}`;
    try { await upOne(path, f, p.key); files.push({ name: f.name, path, size: f.size, type: cType(f) }); } catch (e) { fails.push(`${f.name}(${e.code || e.message})`); } }
  try {
    if (!files.length) throw new Error('파일을 하나도 올리지 못했어요: ' + fails.join(', '));
    await setDoc(doc(db, 'variantRequests', reqId), { reqId, branch, subject, mode, count, memo, files, teacherUid: me.uid, teacherName: me.name,
      status: '요청', reviewNote: '', hcsCount: 0, createdAt: serverTimestamp(), createdAtStr: new Date().toISOString(), updatedAtStr: new Date().toISOString() });
    PICK.vr = []; renderPick('vr'); $('vrMe').value = '';
    MSG('vr', `요청했어요 (${reqId}). 원장님 검수 후 제작됩니다.${fails.length ? ' 못 올린 파일: ' + fails.join(', ') : ''}`, 'ok');
    vrInit();
  } catch (e) { MSG('vr', '요청 오류: ' + e.message, 'err'); }
  finally { BUSY.vr = false; btn.disabled = false; btn.textContent = '요청하기'; }
}
async function vrCancel(id) {
  const r = VR_ROWS.find((x) => x.id === id); if (!r || !confirm('이 변형문제 요청을 취소할까요? (올린 파일도 지워져요)')) return;
  try { for (const f of r.files || []) { try { await deleteObject(ref(storage, f.path)); } catch (_) {} } await deleteDoc(doc(db, 'variantRequests', id)); vrInit(); }
  catch (e) { alert('취소 오류: ' + e.message); }
}

// ═════════ 버튼에서 쓰는 이름 ═════════
window.LB = {
  enterLib: (t) => enter('lib', t), enterVar: (t) => enter('var', t),
  vo: (b) => vOpen(b, false), vl: (b) => vOpen(b, true), dl: dOpen, vZoom, vClose,
  openPath: (o) => { mount(); if (o.dl) download(o.path, o.path.split('/').pop()); else view({ path: o.path, title: o.title }); },
  asg: (b) => { if (!window.hcsPxAssign) { toast('잠시 후 다시 눌러 주세요'); return; } window.hcsPxAssign({ path: b.dataset.p, title: b.dataset.t, grade: b.dataset.g }); },
  px: (f) => pxInit(f), pxExam: (v) => { PX.st.exam = v; PX.st.grade = 'all'; PX.st.subj = 'all'; pxInit(); }, pxG: (g) => { PX.st.grade = g; PX.st.subj = 'all'; pxRender(); }, pxS: (s) => { PX.st.subj = s; pxRender(); }, pxQ: (q) => { PX.st.q = q.trim().toLowerCase(); pxRender(); },
  pv: (f) => pvInit(f), pvExam: (v) => { PV.st.exam = v; PV.st.grade = 'all'; pvInit(); }, pvG: (g) => { PV.st.grade = g; pvRender(); }, pvQ: (q) => { PV.st.q = q.trim().toLowerCase(); pvRender(); },
  tb: (f) => tbInit(f), tbL: (l) => { TB.st.lv = l; TB.st.gr = ''; tbRender(); }, tbG: (g) => { TB.st.gr = g; tbRender(); }, tbQ: (q) => { TB.st.q = q.trim().toLowerCase(); tbRender(); },
  owL: (l) => { TB.ow.lv = l; owRender(); }, owQ: (q) => { TB.ow.q = q.trim().toLowerCase(); owRender(); },
  sm: (f) => smInit(f), smB: (v) => { SM.st.br = v; listRender('sm'); }, smG: (v) => { SM.st.gr = v; listRender('sm'); }, smQ: (q) => { SM.st.q = q.trim(); listRender('sm'); }, smUp: () => upload('sm'),
  eo: (f) => eoInit(f), eoB: (v) => { EO.st.br = v; listRender('eo'); }, eoG: (v) => { EO.st.gr = v; listRender('eo'); }, eoQ: (q) => { EO.st.q = q.trim(); listRender('eo'); }, eoUp: () => upload('eo'),
  eoGr: () => { const g2 = $('eoGr').value === '고2'; $('eoSuW').style.display = g2 ? '' : 'none'; if (!g2) $('eoSu').value = ''; },
  vd: (f) => vdInit(f), vdB: (b) => { VD.br = b; vdInit(); }, vr: () => vrInit(), vrSend, vrCancel,
  vaB: (b) => { VA.br = b; vrRender(); }, vaS: (st) => { VA.st = st; vrRender(); }, vaSet, vaNote, vaUp, vaRm, vaZip, voAdd,
  unpick, del,
};

// ═════════ 시작: HCS가 파이어베이스를 준비하면 로그인 확인 ═════════
(async () => {
  for (let i = 0; i < 200 && !(app = getApps()[0]); i++) await sleep(100);
  if (!app) return;
  auth = getAuth(app); db = getFirestore(app, (() => { try { return localStorage.getItem('fmDemo') === '1' ? 'demo' : '(default)'; } catch (e) { return '(default)'; } })()); storage = getStorage(app);
  onAuthStateChanged(auth, async (user) => {
    if (!user) { me = null; return; }
    try {
      const t = await getDoc(doc(db, 'teachers', user.uid));
      if (t.exists()) me = { uid: user.uid, name: t.data().name || '', branch: t.data().branch || '', role: t.data().role === 'ta' ? 'ta' : 'teacher' };
      else { const a = await getDoc(doc(db, 'admins', user.uid)); if (a.exists()) me = { uid: user.uid, name: a.data().name || '관리자', branch: a.data().branch || '', role: 'admin' }; }
    } catch (e) { console.warn('[자료실] 계정 확인', e); }
    if (me) meResolve(me);
  });
  // 주소로 바로 열기: ?v=lib&t=eo
  const sp = new URLSearchParams(location.search); const v = sp.get('v');
  if (v === 'lib' || v === 'var') { await meReady; const s = document.querySelector(`.nav .menu span[data-v="${v}"]`); if (s) { s.dataset.t = sp.get('t') || ''; s.click(); } }
})();
