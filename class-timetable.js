/* ═══════════════════════════════════════════════════════════
   반별 시간표 · 숙제 확인 (2026.12.11) — 관리자 · 선생님 · 조교 페이지 공용
   mountTimetable(el, { role })   role 을 비우면 로그인 계정으로 자동 판단
     · 관리부(admin)  : 평촌관 · 산본관 전체 + 반 시간 설정
     · 선생님(teacher): 본인 반만
     · 조교(ta)       : 소속 관 전체 (공통이면 두 관 모두) — 숙제 체크 가능

   반 목록은 학생 명단(students: 관 · 담당 선생님 · 반 · 등원 요일)에서 자동으로 만듦
   수업 시간  : classTimes/{관__선생님uid__반}  { branch, teacherUid, teacherName, classGroup, times:{ 월:{s,e}, ... }, hidden }
                (아직 안 정한 반은 예전 선생님 시간표 timetables 의 학년 시간으로 추정해서 점선으로 보여 줌)
   숙제       : homeworkLogs (선생님 · 관리부가 입력한 숙제) — 그 날 수업 기준 바로 전 수업에 낸 숙제 + 오늘이 기한인 숙제
   숙제 확인  : hwStatus/{숙제id}_{학생uid}  { items:[{t,s,r,rt}] s: o 완료 · p 부분완료(r 이유: 일부 미완료 · 풀이과정 없음 · 기타 — rt 기타 이유) · x 미완료 } → 저장하면 학부모 앱 알림(서버 notifyHwStatus)
   특강       : specialClasses (2026.12.22) — 관리부가 「특강」 화면에서 등록 → 학생 · 학부모 앱 시간표에 표시
   반별 진도  : progressReports (선생님 반별 진도 제출분, 반 이름으로 연결)
   반 정보    : classTimes 문서의 cap(정원) · note(상담 메모) — 상담 전화용 「반 정보」 화면 (2026.12.16)
   ═══════════════════════════════════════════════════════════ */
import { getApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import { getFirestore, collection, doc, getDoc, getDocs, setDoc, deleteDoc, query, where, Timestamp, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const WEEK = ['월', '화', '수', '목', '금', '토', '일'];
const PALETTE = ['#23807F', '#2F5F9E', '#6B7F2A', '#54266B', '#B38B45', '#B2533E', '#3E7C59', '#8F3F6B', '#55637F', '#8A5A2B', '#A0456E', '#3F5FA8'];   // 선생님 구분색 (학원 보라 · 금색에 맞춘 차분한 색, 같은 관 선생님끼리 겹치지 않게)
const ST = { o: { t: '완료', c: '#2E9E5B', bg: '#E6F5EC' }, p: { t: '부분완료', c: '#B7791F', bg: '#FFF3D6' }, x: { t: '미완료', c: '#D64545', bg: '#FDECEC' } };
// 부분완료 이유 (기타는 직접 적음)
const REASONS = ['일부 미완료', '풀이과정 없음', '기타'];
const reasonText = (it) => (it && it.s === 'p' && it.r) ? (it.r === '기타' ? (it.rt || '기타') : it.r) : '';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const p2 = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const parseYmd = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const md = (s) => { const d = parseYmd(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
const mdw = (s) => { const d = parseYmd(s); return `${d.getMonth() + 1}/${d.getDate()}(${DOW[d.getDay()]})`; };
const dowOf = (s) => DOW[parseYmd(s).getDay()];
const toMin = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '').trim()); return m ? (+m[1]) * 60 + (+m[2]) : null; };
const fromMin = (n) => `${p2(Math.floor(n / 60))}:${p2(n % 60)}`;
const mondayOf = (s) => { const d = parseYmd(s); const k = (d.getDay() + 6) % 7; d.setDate(d.getDate() - k); return ymd(d); };
// 반 이름 형식 통일 — 고1-3A → 고1 3-A · (중2)2-A → 중2 2-A
const clsName = (v) => String(v || '').trim()
  .replace(/\((초|중|고)([1-6])\)\s*(\d+)\s*-\s*([A-Za-z])(?![A-Za-z0-9])/g, '$1$2 $3-$4')
  .replace(/(초|중|고)([1-6])-(\d+)([A-Za-z])(?![A-Za-z0-9])/g, '$1$2 $3-$4');
const clsNorm = (v) => clsName(v).replace(/\s+/g, '').toLowerCase();
const tNorm = (v) => String(v || '').replace(/\s+/g, '').replace(/(부원장|원장)?T$/i, '').replace(/(부원장|원장)$/, '');
const daysOf = (s) => {
  const arr = Array.isArray(s?.days) ? s.days : String(s?.days || '').split(/[\s,·/]+/);
  const out = []; arr.forEach((x) => String(x).trim().split('').forEach((ch) => { if (DOW.includes(ch) && !out.includes(ch)) out.push(ch); }));
  return out;
};
const GRADES = ['초등', '중1', '중2', '중3', '고1', '고2', '고3', 'N수', '기타'];
function gradeOfCls(cls, studs) {
  const m = /^(초|중|고)\s*(\d)/.exec(cls);
  if (m) return m[1] === '초' ? '초등' : m[1] + m[2];
  if (/재수|N수|n수/.test(cls)) return 'N수';
  const cnt = {}; studs.forEach((s) => { const g = String(s.grade || ''); const k = /^초/.test(g) ? '초등' : /^(중|고)[1-3]/.test(g) ? g.slice(0, 2) : /N수|재수/.test(g) ? 'N수' : ''; if (k) cnt[k] = (cnt[k] || 0) + 1; });
  return Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]?.[0] || '기타';
}
const gradeKey = (g) => { const i = GRADES.indexOf(g); return i < 0 ? 99 : i; };
const clsKey = (c) => { const m = String(c || '').match(/^(초|중|고)\s*(\d)/); return m ? ({ 초: 0, 중: 1, 고: 2 }[m[1]] * 10 + parseInt(m[2], 10)) : 99; };
// 요일 하나의 시간 칸들 [{ s, e, k:'수업'|'클리닉' }] — 예전 형식 { s, e } 도 받음
function normSeg(v) {
  const arr = Array.isArray(v) ? v : (v ? [v] : []);
  return arr.map((x) => ({ s: String(x.s || ''), e: String(x.e || ''), k: x.k === '클리닉' ? '클리닉' : '수업' }))
    .filter((x) => toMin(x.s) != null && toMin(x.e) != null && toMin(x.e) > toMin(x.s)).sort((a, b) => toMin(a.s) - toMin(b.s));
}
const segText = (segs) => (segs || []).map((g) => `${g.k} ${g.s}~${g.e}`).join(' · ');
const ctId = (branch, uid, cls) => `${branch}__${uid}__${cls}`.replace(/\//g, '_');
const stId = (logId, sid) => `${logId}_${sid}`;
// 숙제 한 건 → 체크 항목 (교재 · HCS 시험지 · 메모 줄)
function itemsOf(log) {
  const out = [];
  (Array.isArray(log.books) ? log.books : []).forEach((b) => out.push(`${b.name || '교재'} p.${String(b.range || '').replace(/\s+/g, '')}`));
  (Array.isArray(log.sheets) ? log.sheets : []).forEach((s) => out.push(`HCS ${s.title || '시험지'}`));
  const memo = ('memo' in log) ? (log.memo || '') : (log.content || '');
  memo.split(/\n+/).map((x) => x.trim()).filter(Boolean).forEach((x) => out.push(x));
  if (!out.length && log.content) out.push(String(log.content).trim());
  return out.slice(0, 12);
}

const CSS_TEXT = `
.ctt{--m:var(--ctt-main,#54266B);--m2:var(--ctt-main2,#6E3A8A);--g:#B38B45;--tx:#26252B;--mut:#6F6B73;--ln:#E2DED7;--ln2:#CFC9BF;--bg2:#F6F4F0;--bg:#fff;font-size:12.5px;color:var(--tx);font-family:inherit;line-height:1.35}
.ctt *{box-sizing:border-box}
.ctt button{font:inherit;cursor:pointer;text-transform:none;letter-spacing:normal;margin:0;box-shadow:none;height:auto;line-height:1.35;width:auto}
.ctt select{width:auto;height:auto;margin:0}
.ctt input{margin:0;height:auto}
.ctt table.tb{margin:0}
.ctt .bar{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;margin-bottom:6px}
.ctt .seg{display:inline-flex;border:1px solid var(--ln2);border-radius:5px;overflow:hidden;background:#fff}
.ctt .seg button{border:0;background:none;padding:5px 11px;color:var(--mut);border-right:1px solid var(--ln)}
.ctt .seg button:last-child{border-right:0}
.ctt .seg button:hover{color:var(--m)}
.ctt .seg button.on{background:var(--m);color:#fff;font-weight:700}
.ctt .btn{border:1px solid var(--ln2);background:#fff;border-radius:5px;padding:5px 10px;color:var(--tx)}
.ctt .btn:hover{border-color:var(--m);color:var(--m)}
.ctt .btn.pri{background:var(--m);border-color:var(--m);color:#fff}
.ctt .btn.sm{padding:3px 8px;font-size:11.5px}
.ctt .wk{display:inline-flex;align-items:center;gap:4px;margin-left:auto}
.ctt .wk .lb{min-width:124px;text-align:center;color:var(--mut);font-variant-numeric:tabular-nums}
.ctt .wk .lb b{font-size:13.5px}
.ctt .kpis{display:inline-flex;flex-wrap:wrap;align-items:center;border:1px solid var(--ln);border-radius:5px;background:var(--bg2);padding:0 2px}
.ctt .kpi{padding:4px 9px;color:var(--mut);font-size:11.5px;border-right:1px solid var(--ln);white-space:nowrap}
.ctt .kpi:last-child{border-right:0}
.ctt .kpi b{color:var(--tx);font-size:13px;margin-left:4px;font-variant-numeric:tabular-nums}
.ctt .kpi.bad b{color:#C0392B}
.ctt .chips{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px}
.ctt .chip{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--ln2);background:#fff;border-radius:4px;padding:2px 8px;font-size:11.5px;color:var(--tx)}
.ctt .chip i{width:9px;height:9px;border-radius:2px;background:var(--c)}
.ctt .chip span{color:var(--mut)}
.ctt .chip:hover{border-color:var(--c,var(--m))}
.ctt .chip.on{border-color:var(--c,var(--m));box-shadow:inset 0 0 0 1px var(--c,var(--m));font-weight:700}
.ctt .sec{margin-bottom:14px}
.ctt .sec h4{margin:0 0 5px;font-size:13.5px;display:flex;align-items:center;gap:6px}
.ctt .sec h4 i{width:10px;height:10px;border-radius:2px;background:var(--c,var(--m))}
.ctt .sec h4 small{color:var(--mut);font-weight:400;font-size:11.5px}
.ctt .bsec{margin-bottom:12px}
.ctt .bh{display:flex;align-items:baseline;gap:8px;font-size:13.5px;font-weight:700;color:var(--m);padding:3px 0 4px;border-bottom:2px solid var(--m);margin-bottom:5px}
.ctt .bh small{font-weight:400;font-size:11.5px;color:var(--mut)}
.ctt .gwrap{overflow-x:auto;max-width:100%;padding-bottom:2px}
.ctt .grow{display:inline-flex;align-items:flex-start;gap:10px}
.ctt .grid{display:grid;flex:none;border:1px solid var(--ln2);background:#fff}
.ctt .gc{position:sticky;left:0;z-index:5;background:var(--bg2);border-bottom:1px solid var(--ln);border-right:1px solid var(--ln2)}
.ctt .gg{background:var(--bg2);border-bottom:1px solid var(--ln);border-left:3px solid var(--tx);text-align:center;padding:3px 2px;font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;color:var(--tx)}
.ctt .gc+.gg{border-left:0}
.ctt .gg small{font-weight:400;font-size:10.5px;color:var(--mut);margin-left:5px;font-variant-numeric:tabular-nums}
.ctt .gg.on{background:var(--m);color:#fff}
.ctt .gg.on small{color:rgba(255,255,255,.85)}
.ctt .gh{background:var(--c);border-bottom:1px solid var(--ln2);border-left:2px solid #fff;text-align:center;padding:3px 1px;font-size:12px;font-weight:700;white-space:nowrap;overflow:hidden;color:#fff;letter-spacing:.2px}
.ctt .gh.g0{border-left:3px solid var(--tx)}
.ctt .gc+.gh{border-left:0}
.ctt .tcol{position:sticky;left:0;z-index:5;background:#fff;border-right:1px solid var(--ln2)}
.ctt .tcol span{position:absolute;right:4px;transform:translateY(-50%);font-size:10.5px;color:var(--mut);font-variant-numeric:tabular-nums}
.ctt .dcol{position:relative;border-left:2px solid color-mix(in srgb,var(--c,#CFC9BF) 45%,#fff);background:color-mix(in srgb,var(--c,#F6F4F0) 5%,var(--bg2));overflow:hidden}
.ctt .dcol.g0{border-left:3px solid var(--tx)}
.ctt .tcol+.dcol{border-left:0}
.ctt .dcol.today{background:color-mix(in srgb,var(--c,#F6F4F0) 5%,#F9F3E6)}
.ctt .dcol.none{background:#ECE9E3}
.ctt .hl{position:absolute;left:0;right:0;border-top:1px dotted rgba(38,37,43,.10)}
.ctt .hl.h{border-top:1px solid rgba(38,37,43,.16)}
.ctt .now{position:absolute;left:0;right:0;border-top:2px solid #C0392B;z-index:3;pointer-events:none}
.ctt .blk{position:absolute;padding:0;border:1px solid color-mix(in srgb,var(--c) 50%,#fff);border-left:3px solid var(--c);border-radius:3px;background:#fff;overflow:hidden;text-align:left;color:var(--tx);z-index:1}
.ctt .blk:hover{z-index:4;box-shadow:0 3px 12px rgba(38,37,43,.28);border-color:var(--c)}
.ctt .blk.est{border-style:dashed;border-left-style:solid;opacity:.85}
.ctt .blk .z{position:absolute;left:0;right:0;padding:1px 2px 0 4px;overflow:hidden;line-height:1.2;background:color-mix(in srgb,var(--c) 20%,#fff)}
.ctt .blk .z.cl{background:#fff}
.ctt .blk .nm{display:block;font-size:10.5px;line-height:12.5px;color:#3F3D45;white-space:normal;word-break:keep-all;overflow:hidden;margin-top:1px}
.ctt .blk .z+.z{border-top:1px dashed color-mix(in srgb,var(--c) 55%,#fff)}
.ctt .blk b{display:block;font-size:12.5px;font-weight:700;line-height:15px;color:#1F1E24;white-space:nowrap;overflow:hidden}
.ctt .blk .t{display:block;font-size:10.5px;line-height:12.5px;color:#3F3D45;white-space:nowrap;font-variant-numeric:tabular-nums;letter-spacing:-.2px}
.ctt .blk .t i{font-style:normal;color:var(--mut)}
.ctt .blk .k{display:block;font-size:10px;line-height:12px;font-weight:700;color:color-mix(in srgb,var(--c) 80%,#000);white-space:nowrap}
.ctt .blk .t .k{display:inline}
.ctt .blk .hw{display:inline-block;margin:1px 0;font-size:10px;line-height:12px;padding:0 3px;border-radius:2px;background:#fff;border:1px solid var(--ln2);white-space:nowrap;letter-spacing:-.3px}
.ctt .blk .hw.ok{color:#2A7F4B;border-color:#2A7F4B}
.ctt .blk .hw.mid{color:#9A6A12;border-color:#D2A94A}
.ctt .blk .hw.no{color:#C0392B;border-color:#DDA29B}
.ctt .sd{display:flex;flex-wrap:wrap;align-items:center;gap:4px;padding:3px 0;border-bottom:1px dashed var(--ln)}
.ctt .sd:last-child{border-bottom:0}
.ctt .sd>b{width:18px}
.ctt .sg{display:inline-flex;align-items:center;gap:2px;border:1px solid var(--ln);border-radius:4px;padding:2px 4px;background:#FBFAF8}
.ctt .sg.cl{background:var(--bg2)}
.ctt .sg select{font-size:11px;padding:1px 2px}
.ctt .sg .del{border:0;background:none;color:#C0392B;padding:0 3px}
.ctt .nowrap{margin-top:6px;border:1px solid var(--ln);border-radius:4px;background:#fff;padding:5px 8px}
.ctt .nt{font-size:11.5px;font-weight:700;color:#9A6A12;margin-bottom:4px}
.ctt .nt span{font-weight:400;color:var(--mut);margin-left:6px}
.ctt .nolist{display:flex;flex-wrap:wrap;gap:3px 4px;align-items:center}
.ctt .nolist+.nolist{margin-top:4px}
.ctt .nolist .nb{font-size:11.5px;font-weight:700;color:var(--m);min-width:44px}
.ctt .note{color:var(--mut);font-size:11.5px;margin:4px 0}
.ctt .warn{background:#FBF3DF;border:1px solid #E3CB8F;color:#6E5210;border-radius:5px;padding:7px 10px;margin-bottom:8px;font-size:12px}
.ctt table.tb{width:100%;border-collapse:collapse;background:#fff}
.ctt table.tb th,.ctt table.tb td{border:1px solid var(--ln);padding:4px 6px;text-align:center;vertical-align:middle}
.ctt table.tb th{background:var(--bg2);font-weight:700;font-size:11.5px}
.ctt table.tb td.l,.ctt table.tb th.l{text-align:left}
.ctt .stc{display:inline-block;min-width:38px;padding:2px 5px;border-radius:4px;font-size:11px;font-weight:700}
.ctt input[type=time]{font:inherit;border:1px solid var(--ln2);border-radius:4px;padding:2px 3px;width:88px}
.ctt input.memo{font:inherit;border:1px solid var(--ln2);border-radius:4px;padding:3px 5px;width:100%}
.ctt select{font:inherit;border:1px solid var(--ln2);border-radius:5px;padding:4px 6px;background:#fff}
@media (max-width:700px){.ctt .wk{margin-left:0}.ctt .kpis{width:100%}}
.ctt-ov{position:fixed;inset:0;background:rgba(20,16,40,.42);z-index:9000;display:flex;align-items:flex-start;justify-content:center;padding:4vh 10px;overflow:auto}
.ctt-ov .md{background:#fff;border-radius:8px;width:min(980px,100%);box-shadow:0 20px 60px rgba(0,0,0,.25);overflow:hidden}
.ctt-ov .mh{display:flex;align-items:center;gap:8px;padding:10px 14px;border-bottom:1px solid var(--ln);border-top:4px solid var(--c)}
.ctt-ov .mh h3{margin:0;font-size:15px}
.ctt-ov .mh .sub{color:var(--mut);font-size:12px}
.ctt-ov .mh .x{margin-left:auto;border:0;background:none;font-size:20px;line-height:1;color:var(--mut)}
.ctt-ov .mt{display:flex;gap:0;border-bottom:1px solid var(--ln);padding:0 10px}
.ctt-ov .mt button{border:0;background:none;padding:8px 12px;color:var(--mut);border-bottom:2px solid transparent}
.ctt-ov .mt button.on{color:var(--m);border-bottom-color:var(--m);font-weight:700}
.ctt-ov .mb{padding:12px 14px;max-height:70vh;overflow:auto}
.ctt-ov .hwbox{border:1px solid var(--ln);border-radius:6px;margin-bottom:12px;overflow:hidden}
.ctt-ov .hwbox .hh{background:var(--bg2);padding:6px 10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.ctt-ov .hwbox .hh b{font-size:12.5px}
.ctt-ov .cell{border:1px solid var(--ln);background:#fff;border-radius:4px;padding:3px 6px;font-size:11px;color:#999;white-space:nowrap}
.ctt-ov input.rt{font:inherit;border:1px solid var(--ln);border-radius:4px;padding:3px 5px;width:100%;display:block}
.ctt-ov .cell.o{background:#E6F5EC;color:#2E9E5B;border-color:#2E9E5B;font-weight:700}
.ctt-ov .cell.p{background:#FFF3D6;color:#B7791F;border-color:#E2B53E;font-weight:700}
.ctt-ov .cell.x{background:#FDECEC;color:#D64545;border-color:#E99;font-weight:700}
.ctt-ov tr.dirty td{background:#FFFBEA}
.ctt-ov .ft{display:flex;gap:8px;align-items:center;padding:10px 14px;border-top:1px solid var(--ln);background:var(--bg2)}
.ctt-ov .ft .msg{color:var(--mut);font-size:12px}
.ctt-ov .pg{border:1px solid var(--ln);border-radius:6px;padding:8px 10px;margin-bottom:8px}
.ctt-ov .pg .k{color:var(--mut);display:inline-block;min-width:64px}
.ctt .q{font:inherit;border:1px solid var(--ln2);border-radius:5px;padding:4px 8px;width:170px;background:#fff}
.ctt .tgl{display:inline-flex;align-items:center;gap:4px;font-size:12px;color:var(--tx);cursor:pointer}
.ctt .tgl input{margin:0}
.ctt table.it{width:100%;border-collapse:collapse;background:#fff;margin:0}
.ctt table.it th,.ctt table.it td{border:1px solid var(--ln);padding:5px 7px;vertical-align:middle;text-align:center}
.ctt table.it th{background:var(--bg2);font-size:11.5px;font-weight:700;white-space:nowrap}
.ctt table.it td.l{text-align:left}
.ctt table.it tr.r{cursor:pointer}
.ctt table.it tr.r:hover td{background:#FAF6FC}
.ctt table.it tr.gr td{background:#F2EEF6;font-weight:700;color:var(--m);text-align:left;font-size:12px;padding:3px 8px;cursor:default}
.ctt table.it .cn{display:inline-flex;align-items:center;gap:5px;font-weight:700;font-size:13px}
.ctt table.it .cn i{width:8px;height:8px;border-radius:2px;background:var(--c)}
.ctt table.it .tm{font-size:11.5px;line-height:1.5;white-space:nowrap;font-variant-numeric:tabular-nums}
.ctt table.it .tm b{display:inline-block;min-width:34px;color:var(--m)}
.ctt table.it .tm .cl{color:var(--mut)}
.ctt table.it .num{font-variant-numeric:tabular-nums;font-size:13px}
.ctt table.it .pr{font-size:11.5px;line-height:1.45;max-width:300px}
.ctt table.it .pr span{color:var(--mut)}
.ctt table.it .nt2{font-size:11.5px;color:var(--tx);max-width:220px;white-space:pre-wrap;word-break:keep-all}
.ctt .rem{display:inline-block;min-width:54px;padding:2px 7px;border-radius:10px;font-size:11.5px;font-weight:700;white-space:nowrap}
.ctt .rem.ok{background:#E6F5EC;color:#2A7F4B}
.ctt .rem.few{background:#FFF3D6;color:#9A6A12}
.ctt .rem.full{background:#FDECEC;color:#C0392B}
.ctt .rem.na{background:#F0EEEA;color:var(--mut);font-weight:400}
.ctt-ov .ib{display:grid;grid-template-columns:1.25fr 1fr;gap:12px}
.ctt-ov .ib .bx{border:1px solid var(--ln);border-radius:6px;padding:9px 11px}
.ctt-ov .ib .bx h5{margin:0 0 6px;font-size:12.5px;color:var(--m)}
.ctt-ov .big{display:flex;gap:8px}
.ctt-ov .big div{flex:1;border:1px solid var(--ln);border-radius:6px;padding:6px 8px;text-align:center;background:var(--bg2)}
.ctt-ov .big small{display:block;color:var(--mut);font-size:11px}
.ctt-ov .big b{font-size:19px;font-variant-numeric:tabular-nums}
.ctt-ov .tagl{display:flex;flex-wrap:wrap;gap:4px}
.ctt-ov .tagl span{border:1px solid var(--ln2);border-radius:4px;padding:1px 7px;font-size:11.5px;background:#fff}
.ctt-ov .tagl span em{font-style:normal;color:var(--m);font-weight:700;margin-left:4px}
.ctt-ov textarea.note2{font:inherit;width:100%;min-height:54px;border:1px solid var(--ln2);border-radius:4px;padding:5px 7px;resize:vertical}
.ctt-ov input.capi{font:inherit;width:64px;border:1px solid var(--ln2);border-radius:4px;padding:3px 5px;text-align:right}
@media (max-width:760px){.ctt-ov .ib{grid-template-columns:1fr}}
`;

export async function mountTimetable(el, opts = {}) {
  if (!el) return;
  if (!document.getElementById('ctt-css')) { const st = document.createElement('style'); st.id = 'ctt-css'; st.textContent = CSS_TEXT; document.head.appendChild(st); }
  el.classList.add('ctt');
  el.innerHTML = '<div class="note">시간표를 불러오는 중…</div>';
  const app = getApp();
  const db = getFirestore(app, (() => { try { return localStorage.getItem('fmDemo') === '1' ? 'demo' : '(default)'; } catch (e) { return '(default)'; } })());
  const auth = getAuth(app);
  const user = auth.currentUser || await new Promise((res) => { const un = onAuthStateChanged(auth, (u) => { un(); res(u); }); });
  if (!user) { el.innerHTML = '<div class="warn">로그인이 필요합니다.</div>'; return; }

  // ── 누가 보는지 ──
  const me = { uid: user.uid, role: opts.role || '', name: '', branch: '' };
  try {
    const a = await getDoc(doc(db, 'admins', user.uid));
    if (a.exists() && (!me.role || me.role === 'admin')) { me.role = 'admin'; me.name = a.data().name || user.email || '관리부'; }
  } catch (e) {}
  if (me.role !== 'admin') {
    try {
      const t = await getDoc(doc(db, 'teachers', user.uid));
      if (t.exists()) { const x = t.data(); me.name = x.name || ''; me.branch = x.branch || ''; if (!me.role) me.role = x.role === 'ta' ? 'ta' : 'teacher'; }
    } catch (e) {}
  }
  if (!['admin', 'teacher', 'ta'].includes(me.role)) { el.innerHTML = '<div class="warn">관리부 · 선생님 · 조교 계정만 볼 수 있습니다.</div>'; return; }

  const S = {
    view: opts.view || 'day', day: ymd(new Date()), branch: '', teacher: '', grade: '', week: mondayOf(ymd(new Date())),
    students: [], teachers: {}, classes: [], times: {}, tt: [], logs: [], status: {}, selfChk: new Set(), progress: [],
    specials: [], spDraft: null,
    noRules: [], statusTeacher: '', infoGrade: '', infoOpen: false, infoQ: '',
  };
  try { const b = localStorage.getItem('ctt_branch'); if (b !== null) S.branch = b; } catch (e) {}
  if (me.role === 'ta' && (me.branch === '평촌관' || me.branch === '산본관')) S.branch = me.branch;
  if (me.role === 'teacher') S.branch = '';

  const soft = async (p, tag) => { try { return await p; } catch (e) { console.warn('[시간표]', tag, e.message); S.noRules.push(tag); return null; } };

  async function loadBase() {
    const [ss, ts, ct, tt, sp] = await Promise.all([
      soft(getDocs(collection(db, 'students')), '학생'),
      soft(getDocs(collection(db, 'teachers')), '선생님'),
      soft(getDocs(collection(db, 'classTimes')), '수업 시간'),
      soft(getDocs(collection(db, 'timetables')), '예전 시간표'),
      soft(getDocs(collection(db, 'specialClasses')), '특강'),
    ]);
    S.students = []; ss && ss.forEach((d) => { const x = d.data(); if (x.status === '퇴원' || x.withdrawn || x.retired) return;
      if (/^(reviewer|심사용)$/i.test(String(x.name || '').trim())) return;   // 앱스토어 · 플레이스토어 심사용 계정은 시간표에서 뺌
      S.students.push({ id: d.id, ...x });
    });
    S.teachers = {}; ts && ts.forEach((d) => { S.teachers[d.id] = { uid: d.id, ...d.data() }; });
    S.times = {}; ct && ct.forEach((d) => { S.times[d.id] = { id: d.id, ...d.data() }; });
    S.specials = []; sp && sp.forEach((d) => S.specials.push({ id: d.id, ...d.data() }));
    S.tt = []; tt && tt.forEach((d) => S.tt.push(d.data()));
    buildClasses();
  }
  async function loadWeekData() {
    const from = addDays(S.week, -28), to = addDays(S.week, 7);
    const [lg, st, sc, pr] = await Promise.all([
      soft(getDocs(query(collection(db, 'homeworkLogs'), where('date', '>=', from))), '숙제'),
      soft(getDocs(query(collection(db, 'hwStatus'), where('classDate', '>=', addDays(S.week, -7)))), '숙제 확인'),
      soft(getDocs(query(collection(db, 'homeworkChecks'), where('date', '>=', from))), '학생 체크'),
      soft(getDocs(query(collection(db, 'progressReports'), where('submittedAt', '>=', Timestamp.fromDate(parseYmd(addDays(S.week, -70)))))), '반별 진도'),
    ]);
    S.logs = []; lg && lg.forEach((d) => { const x = d.data(); if (x.date && x.date <= to) S.logs.push({ id: d.id, ...x }); });
    S.status = {}; st && st.forEach((d) => { S.status[d.id] = d.data(); });
    S.selfChk = new Set(); sc && sc.forEach((d) => { const x = d.data(); if (x.done) S.selfChk.add(stId(x.logId, x.studentId)); });
    S.progress = []; pr && pr.forEach((d) => S.progress.push({ id: d.id, ...d.data() }));
    S.progress.sort((a, b) => (b.submittedAt?.seconds || 0) - (a.submittedAt?.seconds || 0));
  }

  // ── 학생 명단 → 반 목록 ──
  function tName(uid, fallback) { const t = S.teachers[uid]; return (t && t.name) || fallback || '(담당 미정)'; }
  function buildClasses() {
    const map = new Map();
    S.students.forEach((s) => {
      const raw = clsName(s.classGroup);
      if (!raw) return;
      const tutoring = /과외/.test(raw);
      const cls = tutoring ? `과외 · ${s.name}` : raw;
      const branch = s.branch || '';
      const uid = s.teacherUid || '';
      const key = ctId(branch, uid, cls);
      if (!map.has(key)) map.set(key, { id: key, branch, teacherUid: uid, teacherName: tName(uid, s.teacherName), cls, tutoring, students: [], days: [] });
      const c = map.get(key);
      c.students.push(s);
      daysOf(s).forEach((d) => { if (!c.days.includes(d)) c.days.push(d); });
    });
    // 학생은 없어도 시간을 정해 둔 반은 그대로 (전반 직후 등)
    Object.values(S.times).forEach((t) => {
      if (map.has(t.id) || !t.classGroup) return;
      map.set(t.id, { id: t.id, branch: t.branch || '', teacherUid: t.teacherUid || '', teacherName: tName(t.teacherUid, t.teacherName), cls: t.classGroup, tutoring: /과외/.test(t.classGroup), students: [], days: Object.keys(t.times || {}), orphan: true });
    });
    const tNames = [...new Set([...map.values()].map((c) => c.teacherName))].sort((a, b) => a.localeCompare(b, 'ko'));
    S.colors = {}; tNames.forEach((n, i) => { S.colors[n] = PALETTE[i % PALETTE.length]; });
    S.classes = [...map.values()].map((c) => {
      c.days.sort((a, b) => WEEK.indexOf(a) - WEEK.indexOf(b));
      c.grade = gradeOfCls(c.cls, c.students);
      c.color = S.colors[c.teacherName] || '#5B3FA6';
      const saved = S.times[c.id];
      c.hidden = !!(saved && saved.hidden);
      c.cap = saved && +saved.cap > 0 ? +saved.cap : null;   // 정원 (안 정했으면 null)
      c.note = (saved && saved.note) || '';                  // 상담 메모
      c.sdays = c.days.slice();          // 학생들 등원 요일
      c.times = {}; c.est = {};
      Object.entries((saved && saved.times) || {}).forEach(([d, v]) => { const g = normSeg(v); if (g.length) c.times[d] = g; });
      // 시간을 정해 둔 반은 정한 요일만 시간표에 (학생 등원 요일과 달라도 됨), 아니면 학생 등원 요일 + 예전 시간표 추정
      if (Object.keys(c.times).length) c.days = Object.keys(c.times).sort((a, b) => WEEK.indexOf(a) - WEEK.indexOf(b));
      else c.days.forEach((d) => { const g = estimate(c, d); if (g) c.est[d] = g; });
      return c;
    }).sort((a, b) => a.branch.localeCompare(b.branch) || a.teacherName.localeCompare(b.teacherName, 'ko') || clsKey(a.cls) - clsKey(b.cls) || a.cls.localeCompare(b.cls, 'ko'));
  }
  // 예전 선생님 시간표(학년별 블록)로 수업 시간 추정
  function estimate(c, day) {
    if (c.tutoring) return null;
    const group = c.days.some((d) => ['월', '수', '금'].includes(d)) ? '월수금' : '화목';
    const g = c.grade === '초등' ? '초등' : c.grade;
    const t = S.tt.find((x) => x.scheduleType !== 'vacation' && x.dayGroup === group && tNorm(x.teacherName) === tNorm(c.teacherName));
    if (!t) return null;
    const segs = normSeg((t.blocks || []).filter((x) => x.grade === g && (day === '토' ? x.day === '토' : !x.day)).map((x) => ({ s: x.start, e: x.end, k: x.type === 'clinic' ? '클리닉' : '수업' })));
    return segs.length ? segs : null;
  }

  // ── 반 정보 도우미 (2026.12.16) ──
  // 남은 자리: 정원 - 현재 인원
  function remHtml(c) {
    if (!c.cap) return '<span class="rem na">정원 미정</span>';
    const r = c.cap - c.students.length;
    if (r <= 0) return `<span class="rem full">${r < 0 ? `초과 ${-r}` : '마감'}</span>`;
    return `<span class="rem ${r <= 2 ? 'few' : 'ok'}">${r}자리</span>`;
  }
  // 요일별 시간 — 같은 시간인 요일은 묶어서 (수금 수업 18:00~20:00 · 클리닉 20:00~21:00)
  function weekTimeRows(c) {
    const out = [];
    c.days.forEach((d) => {
      const g = slotOf(c, d); const txt = g ? g.map((x) => `${x.k === '클리닉' ? '<span class="cl">클리닉</span>' : '수업'} ${x.s}~${x.e}`).join(' · ') : '<span class="cl">시간 미정</span>';
      const est = !c.times[d] && !!g;
      const r = out.find((x) => x.txt === txt && x.est === est);
      if (r) r.days += d; else out.push({ days: d, txt, est });
    });
    return out;
  }
  // 반별 진도 (선생님 제출분, 반 이름으로 연결) — 최신순
  function progOf(c) {
    const n = clsNorm(c.cls);
    return S.progress.filter((p) => p.teacherUid === c.teacherUid && (() => { const k = clsNorm(p.classname); return k && (k === n || k.includes(n) || n.includes(k)); })());
  }
  const pDate = (p) => (p.submittedAt && p.submittedAt.seconds ? md(ymd(new Date(p.submittedAt.seconds * 1000))) : '');
  // 반을 열 때 쓸 날짜: 오늘 수업이면 오늘, 아니면 이번 주의 가장 최근 수업일
  function pickDate(c) {
    const dates = weekDates(); const today = ymd(new Date());
    const ds = c.days.map((w) => dates[WEEK.indexOf(w)]);
    return ds.find((x) => x === today) || ds.filter((x) => x <= today).pop() || ds[0] || today;
  }

  // ── 보는 사람 · 선택에 맞는 반 ──
  function scope() {
    return S.classes.filter((c) => {
      if (me.role === 'teacher' && c.teacherUid !== me.uid) return false;
      if (me.role === 'ta' && (me.branch === '평촌관' || me.branch === '산본관') && c.branch !== me.branch) return false;
      if (S.branch && c.branch !== S.branch) return false;
      return true;
    });
  }
  const slotOf = (c, day) => c.times[day] || c.est[day] || null;
  const weekDates = () => WEEK.map((d, i) => addDays(S.week, i));

  // ── 그 날 수업 기준 숙제 (바로 전 수업에 낸 숙제 + 그 날이 기한인 숙제) ──
  const logsOfCls = (c) => S.logs.filter((l) => !l.absent && l.teacherUid === c.teacherUid && clsNorm(l.classGroup) === clsNorm(c.cls));
  function dueLogs(c, date) {
    const ls = logsOfCls(c).filter((l) => l.date < date);
    const prev = ls.reduce((m, l) => (l.date > m ? l.date : m), '');
    return ls.filter((l) => l.date === prev || l.dueDate === date).sort((a, b) => a.date.localeCompare(b.date));
  }
  const attending = (c, date) => { const d = dowOf(date); return c.students.filter((s) => daysOf(s).includes(d)); };
  function checkStat(c, date) {
    if (c.tutoring) return null;
    const logs = dueLogs(c, date); if (!logs.length) return null;
    const att = new Set(attending(c, date).map((s) => s.id));
    let total = 0, done = 0;
    logs.forEach((l) => (l.studentIds || []).forEach((sid) => { if (!att.has(sid)) return; total++; if (S.status[stId(l.id, sid)]) done++; }));
    return total ? { total, done } : null;
  }

  // ═══ 그리기 ═══
  function render() {
    const real = ymd(new Date());
    const today = S.view === 'day' ? S.day : real;     // 일별 화면은 고른 날짜 기준
    const isReal = today === real;
    const list = scope();
    const visible = list.filter((c) => !c.hidden);
    const todayCls = visible.filter((c) => c.days.includes(dowOf(today)) && today >= S.week && today <= addDays(S.week, 6));
    let chkT = 0, chkD = 0; todayCls.forEach((c) => { const r = checkStat(c, today); if (r) { chkT++; if (r.done >= r.total) chkD++; } });
    const unset = visible.filter((c) => c.days.some((d) => !c.times[d]));
    const canBranch = me.role === 'admin' || (me.role === 'ta' && !(me.branch === '평촌관' || me.branch === '산본관'));
    const views = [['day', '일별'], ['info', '반 정보'], ['time', '주간 시간대별']].concat(me.role === 'teacher' ? [] : [['teacher', '선생님별']]).concat([['grade', '학년별'], ['status', '숙제 현황'], ['special', '특강']]).concat(me.role === 'admin' ? [['set', '수업 시간 설정']] : []);
    el.innerHTML = `
      ${S.noRules.length ? `<div class="warn">일부 자료를 불러오지 못했습니다 (${esc([...new Set(S.noRules)].join(' · '))}). 파이어베이스 규칙을 올렸는지 확인해 주세요.</div>` : ''}
      <div class="bar">
        ${canBranch ? `<div class="seg" data-g="branch">${[['', '전체'], ['평촌관', '평촌관'], ['산본관', '산본관']].map(([v, t]) => `<button data-v="${v}" class="${S.branch === v ? 'on' : ''}">${t}</button>`).join('')}</div>` : (me.role === 'ta' ? `<span class="chip">${esc(me.branch)}</span>` : '')}
        <div class="seg" data-g="view">${views.map(([v, t]) => `<button data-v="${v}" class="${S.view === v ? 'on' : ''}">${t}</button>`).join('')}</div>
        ${S.view === 'set' || S.view === 'special' ? '' : `<div class="kpis">
          <span class="kpi">반<b>${visible.length}</b></span><span class="kpi">학생<b>${stuCount(visible)}</b></span><span class="kpi">${isReal ? '오늘' : md(today)} 수업<b>${todayCls.length}반</b></span><span class="kpi ${chkT && chkD < chkT ? 'bad' : ''}">숙제 확인<b>${chkD}/${chkT}반</b></span>${unset.length ? `<span class="kpi bad">시간 미정<b>${unset.length}반</b></span>` : ''}
        </div>`}
        ${S.view === 'set' || S.view === 'special' || S.view === 'info' ? '' : S.view === 'day' ? `<div class="wk"><button class="btn sm" data-dy="-1">◀</button><span class="lb"><b style="color:var(--tx)">${mdw(S.day)}</b>${isReal ? ' 오늘' : ''}</span><button class="btn sm" data-dy="1">▶</button><button class="btn sm" data-dy="0">오늘</button></div>` : `<div class="wk"><button class="btn sm" data-wk="-1">◀</button><span class="lb"><b style="color:var(--tx)">${md(S.week)}(월) ~ ${md(addDays(S.week, 6))}(일)</b></span><button class="btn sm" data-wk="1">▶</button><button class="btn sm" data-wk="0">이번 주</button></div>`}
      </div>
      <div class="body"></div>`;
    const body = el.querySelector('.body');
    if (S.view === 'day') renderDay(body, visible);
    else if (S.view === 'info') renderInfo(body, visible);
    else if (S.view === 'time') renderTime(body, visible);
    else if (S.view === 'teacher') renderTeacher(body, visible);
    else if (S.view === 'grade') renderGrade(body, visible);
    else if (S.view === 'status') renderStatus(body, list);
    else if (S.view === 'special') renderSpecial(body, list);
    else if (S.view === 'set') renderSet(body, list);
    el.querySelectorAll('.seg[data-g] button').forEach((b) => b.onclick = () => {
      const g = b.parentElement.dataset.g;
      if (g === 'branch') { S.branch = b.dataset.v; try { localStorage.setItem('ctt_branch', S.branch); } catch (e) {} S.teacher = ''; S.statusTeacher = ''; }
      if (g === 'view') { S.view = b.dataset.v; if (S.view === 'day' && mondayOf(S.day) !== S.week) { S.day = ymd(new Date()); if (mondayOf(S.day) !== S.week) { S.week = mondayOf(S.day); loadWeekData().then(render); return; } } }
      render();
    });
    el.querySelectorAll('[data-dy]').forEach((b) => b.onclick = async () => {
      const n = +b.dataset.dy;
      S.day = n ? addDays(S.day, n) : ymd(new Date());
      const wk = mondayOf(S.day);
      if (wk !== S.week) { S.week = wk; body.innerHTML = '<div class="note">불러오는 중…</div>'; await loadWeekData(); }
      render();
    });
    el.querySelectorAll('[data-wk]').forEach((b) => b.onclick = async () => {
      const n = +b.dataset.wk;
      S.week = n ? addDays(S.week, 7 * n) : mondayOf(ymd(new Date()));
      body.innerHTML = '<div class="note">불러오는 중…</div>';
      await loadWeekData(); render();
    });
  }

  function chipsHtml(items, cur, attr) {
    return `<div class="chips">${items.map(([v, t, c]) => `<button class="chip ${cur === v ? 'on' : ''}" ${attr}="${esc(v)}" style="--c:${c || 'var(--m)'}">${c ? '<i></i>' : ''}${esc(t)}</button>`).join('')}</div>`;
  }
  const BR_ORDER = ['평촌관', '산본관'];
  const brSort = (a, b) => { const i = BR_ORDER.indexOf(a), j = BR_ORDER.indexOf(b); return (i < 0 ? 9 : i) - (j < 0 ? 9 : j) || a.localeCompare(b, 'ko'); };
  const stuCount = (cs) => new Set(cs.flatMap((c) => c.students.map((s) => s.id))).size;
  // 일별 (기본 화면): 고른 날 하루 — 시간 × (관 › 선생님)
  function renderDay(body, cls) {
    const d = dowOf(S.day);
    const gs = GRADES.filter((g) => cls.some((c) => c.grade === g && c.days.includes(d)));
    const chips = gs.length > 1 ? chipsHtml([['', '전체 학년']].concat(gs.map((g) => [g, g])), S.grade, 'data-gr') : '';
    const shown = cls.filter((c) => c.days.includes(d) && (!S.grade || c.grade === S.grade));
    body.innerHTML = chips + '<div class="gslot"></div>' + noTimeHtml(shown, true);
    const items = blockItems(shown, d);
    const cols = [];
    [...new Set(shown.map((c) => c.branch))].sort(brSort).forEach((b) => {
      const bc = shown.filter((c) => c.branch === b);
      const g = { key: b, head: b || '(관 미정)', sub: `반 ${bc.length} · ${stuCount(bc)}명` };
      [...new Set(bc.map((c) => c.teacherName))].forEach((t) => {
        const its = items.filter((x) => x.c.branch === b && x.c.teacherName === t);
        if (its.length) cols.push({ g, head: t, color: S.colors[t], date: S.day, items: its });
      });
    });
    drawPanels(body.querySelector('.gslot'), [{ cols }], { px: 1.5, lmax: 176, names: true, showGroup: me.role !== 'teacher', empty: `${mdw(S.day)}에 시간이 정해진 수업이 없습니다.` });
    body.querySelectorAll('[data-gr]').forEach((b) => b.onclick = () => { S.grade = b.dataset.gr; render(); });
    bindNoTime(body);
  }
  // ═══ 반 정보 (상담 전화용, 2026.12.16) — 관 › 학년별 표: 시간 · 인원 · 정원 · 남은 자리 · 진도 · 상담 메모 ═══
  function renderInfo(body, all) {
    const base = all.filter((c) => !c.tutoring);   // 과외는 빼고, 학생 없는 새 반도 보여 줌 (자리 안내용)
    const gs = GRADES.filter((g) => base.some((c) => c.grade === g));
    if (S.infoGrade && !gs.includes(S.infoGrade)) S.infoGrade = '';
    const q = S.infoQ.trim().replace(/\s+/g, '').toLowerCase();
    const shown = base.filter((c) => (!S.infoGrade || c.grade === S.infoGrade)
      && (!S.infoOpen || (c.cap && c.cap - c.students.length > 0))
      && (!q || (c.cls + c.teacherName + c.grade).replace(/\s+/g, '').toLowerCase().includes(q)));
    const nOpen = shown.filter((c) => c.cap && c.cap - c.students.length > 0).length;
    const nFull = shown.filter((c) => c.cap && c.cap - c.students.length <= 0).length;
    const nNa = shown.filter((c) => !c.cap).length;
    const brs = [...new Set(shown.map((c) => c.branch))].sort(brSort);
    const row = (c) => {
      const p = progOf(c)[0];
      const tm = weekTimeRows(c).map((r) => `<div><b>${esc(r.days)}</b>${r.txt}${r.est ? ' <span class="cl">(추정)</span>' : ''}</div>`).join('') || '<span class="cl">-</span>';
      return `<tr class="r" data-ic="${esc(c.id)}">
        <td class="l"><span class="cn" style="--c:${c.color}"><i></i>${esc(c.cls)}</span></td>
        <td>${esc(c.teacherName)}</td>
        <td class="l tm">${tm}</td>
        <td class="num"><b>${c.students.length}</b></td>
        <td class="num">${c.cap ? c.cap : '<span style="color:var(--mut)">-</span>'}</td>
        <td>${remHtml(c)}</td>
        <td class="l pr">${p ? `${esc(p.textbook || '')}${p.textbook && p.curprogress ? ' · ' : ''}${esc(p.curprogress || '')}${p.newprogress ? `<br><span>새 진도</span> ${esc(p.newprogress)}` : ''}<br><span>${esc(p.weekLabel || pDate(p))} 제출</span>` : '<span>제출된 진도 없음</span>'}</td>
        <td class="l nt2">${esc(c.note)}</td></tr>`;
    };
    const table = (cs) => {
      const grs = GRADES.filter((g) => cs.some((c) => c.grade === g));
      return `<div class="gwrap"><table class="it" style="min-width:980px"><tr><th style="width:120px" class="l">반</th><th style="width:90px">선생님</th><th class="l" style="width:270px">수업 요일 · 시간</th><th style="width:52px">현재</th><th style="width:52px">정원</th><th style="width:76px">남은 자리</th><th class="l">교재 · 진도</th><th class="l" style="width:200px">상담 메모</th></tr>
        ${grs.map((g) => { const gc = cs.filter((c) => c.grade === g).sort((a, b) => clsKey(a.cls) - clsKey(b.cls) || a.cls.localeCompare(b.cls, 'ko') || a.teacherName.localeCompare(b.teacherName, 'ko')); return `<tr class="gr"><td colspan="8">${esc(g)} <span style="font-weight:400;color:var(--mut)">· 반 ${gc.length} · ${stuCount(gc)}명</span></td></tr>` + gc.map(row).join(''); }).join('')}
      </table></div>`;
    };
    body.innerHTML = `${chipsHtml([['', '전체 학년']].concat(gs.map((g) => [g, g])), S.infoGrade, 'data-ig')}
      <div class="bar">
        <input class="q" placeholder="반 · 선생님 검색" value="${esc(S.infoQ)}">
        <label class="tgl"><input type="checkbox" data-iopen ${S.infoOpen ? 'checked' : ''}>자리 있는 반만</label>
        <span class="kpis"><span class="kpi">보이는 반<b>${shown.length}</b></span><span class="kpi">자리 있음<b style="color:#2A7F4B">${nOpen}</b></span><span class="kpi">마감<b style="color:#C0392B">${nFull}</b></span>${nNa ? `<span class="kpi">정원 미정<b>${nNa}</b></span>` : ''}</span>
        <span class="note" style="margin:0 0 0 auto">줄을 누르면 반 상세 (시간표 · 학생 구성 · 진도)${me.role === 'admin' ? ' · 정원과 상담 메모는 상세 창 또는 「수업 시간 설정」에서 입력' : ''}</span>
      </div>
      ${shown.length ? (brs.length > 1 ? brs.map((b) => { const cs = shown.filter((c) => c.branch === b); return `<div class="bsec"><div class="bh">${esc(b || '(관 미정)')}<small>반 ${cs.length} · 학생 ${stuCount(cs)}명</small></div>${table(cs)}</div>`; }).join('') : `<div class="bsec"><div class="bh">${esc(brs[0] || '(관 미정)')}<small>반 ${shown.length} · 학생 ${stuCount(shown)}명</small></div>${table(shown)}</div>`) : '<div class="note">조건에 맞는 반이 없습니다.</div>'}`;
    body.querySelectorAll('[data-ig]').forEach((b) => b.onclick = () => { S.infoGrade = b.dataset.ig; render(); });
    const qi = body.querySelector('input.q');
    qi.oninput = () => { S.infoQ = qi.value; clearTimeout(qi._t); qi._t = setTimeout(() => { render(); const n = el.querySelector('.body input.q'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250); };
    body.querySelector('[data-iopen]').onchange = (e) => { S.infoOpen = e.target.checked; render(); };
    body.querySelectorAll('tr[data-ic]').forEach((tr) => tr.onclick = () => { const c = S.classes.find((x) => x.id === tr.dataset.ic); if (c) openClass(c, pickDate(c), 'info'); });
  }
  function renderTime(body, cls) {
    const ts = [...new Set(cls.map((c) => c.teacherName))];
    const teach = me.role === 'teacher' ? '' : chipsHtml([['', '전체 선생님']].concat(ts.map((t) => [t, t, S.colors[t]])), S.teacher, 'data-t');
    const shown = S.teacher ? cls.filter((c) => c.teacherName === S.teacher) : cls;
    body.innerHTML = teach + '<div class="wslot"></div>';
    weekByBranch(body.querySelector('.wslot'), shown, { hideHead: me.role === 'teacher' || !!S.teacher });
    body.querySelectorAll('[data-t]').forEach((b) => b.onclick = () => { S.teacher = b.dataset.t; render(); });
    bindNoTime(body);
  }
  function renderTeacher(body, cls) {
    const ts = [...new Set(cls.map((c) => c.teacherName))].sort((a, b) => a.localeCompare(b, 'ko'));
    body.innerHTML = ts.map((t, i) => { const cs = cls.filter((c) => c.teacherName === t); return `<div class="sec"><h4 style="--c:${S.colors[t]}"><i></i>${esc(t)} <small>${esc([...new Set(cs.map((c) => c.branch))].sort(brSort).join(' · '))} · 반 ${cs.length} · 학생 ${stuCount(cs)}명</small></h4><div class="wslot" data-i="${i}"></div></div>`; }).join('') || '<div class="note">반이 없습니다.</div>';
    ts.forEach((t, i) => weekByBranch(body.querySelector(`.wslot[data-i="${i}"]`), cls.filter((c) => c.teacherName === t), { hideHead: true, lmax: 118 }));
    bindNoTime(body);
  }
  function renderGrade(body, cls) {
    const gs = GRADES.filter((g) => cls.some((c) => c.grade === g));
    const chips = chipsHtml([['', '전체 학년']].concat(gs.map((g) => [g, g])), S.grade, 'data-gr');
    const show = S.grade ? [S.grade] : gs;
    body.innerHTML = chips + show.map((g, i) => { const cs = cls.filter((c) => c.grade === g); return `<div class="sec"><h4>${esc(g)} <small>반 ${cs.length} · 학생 ${stuCount(cs)}명</small></h4><div class="wslot" data-i="${i}"></div></div>`; }).join('');
    show.forEach((g, i) => weekByBranch(body.querySelector(`.wslot[data-i="${i}"]`), cls.filter((c) => c.grade === g), { lmax: 118 }));
    body.querySelectorAll('[data-gr]').forEach((b) => b.onclick = () => { S.grade = b.dataset.gr; render(); });
    bindNoTime(body);
  }
  // 시간이 하나도 없는 반 (설정 · 추정 모두 없음) → 눌러서 열 수 있게 시간표 아래에 관별로
  function noTimeHtml(cls, byBranch) {
    const nt = cls.filter((c) => c.days.length && c.days.every((d) => !slotOf(c, d)));
    if (!nt.length) return '';
    const chip = (c) => `<button class="chip" style="--c:${c.color}" data-open="${esc(c.id)}" title="${esc(`${c.cls} · ${c.teacherName} · ${c.branch} · 등원 ${c.days.join('')} · ${c.students.length}명`)}"><i></i><b>${esc(c.cls)}</b><span>${esc(c.teacherName)} · ${esc(c.days.join(''))} · ${c.students.length}명</span></button>`;
    const brs = [...new Set(nt.map((c) => c.branch))].sort(brSort);
    const rows = byBranch && brs.length > 1 ? brs.map((b) => `<div class="nolist"><span class="nb">${esc(b)}</span>${nt.filter((c) => c.branch === b).map(chip).join('')}</div>`).join('') : `<div class="nolist">${nt.map(chip).join('')}</div>`;
    return `<div class="nowrap"><div class="nt">수업 시간 미정 ${nt.length}개 반${me.role === 'admin' ? ' <span>「수업 시간 설정」에서 시간을 넣으면 시간표에 들어갑니다</span>' : ''}</div>${rows}</div>`;
  }
  function bindNoTime(body) {
    body.querySelectorAll('[data-open]').forEach((b) => b.onclick = () => {
      const c = S.classes.find((x) => x.id === b.dataset.open); if (!c) return;
      if (S.view === 'day') { openClass(c, S.day); return; }
      const dates = weekDates(); const today = ymd(new Date());
      const d = c.days.map((w) => dates[WEEK.indexOf(w)]).find((x) => x === today) || c.days.map((w) => dates[WEEK.indexOf(w)]).filter((x) => x <= today).pop() || dates[WEEK.indexOf(c.days[0])] || today;
      openClass(c, d);
    });
  }

  // 한 반의 하루 칸들을 블록으로 — 맞닿은 수업 · 클리닉은 한 블록 안에서 구역으로 나눔 (겹쳐 보이는 칸 수를 줄임)
  function blockItems(cls, onlyDay) {
    const items = [];
    cls.forEach((c) => c.days.forEach((d) => {
      if (onlyDay && d !== onlyDay) return;
      const segs = (slotOf(c, d) || []).map((g) => ({ s: toMin(g.s), e: toMin(g.e), k: g.k })).filter((g) => g.s != null && g.e != null && g.e > g.s).sort((a, b) => a.s - b.s);
      const est = !c.times[d];
      const mine = []; let cur = null;
      segs.forEach((g) => { if (cur && g.s <= cur.e) { cur.segs.push(g); cur.e = Math.max(cur.e, g.e); } else { cur = { c, d, s: g.s, e: g.e, segs: [g], est }; mine.push(cur); } });
      // 숙제 표시는 반 · 요일마다 한 번 (수업이 든 블록, 없으면 첫 블록)
      const main = mine.find((x) => x.segs.some((g) => g.k === '수업')) || mine[0];
      if (main) main.main = true;
      items.push(...mine);
    }));
    return items;
  }
  // 주간: 관마다 따로 (평촌관 · 산본관이 섞이지 않게)
  function weekByBranch(host, cls, o) {
    if (!host) return;
    const brs = [...new Set(cls.map((c) => c.branch))].sort(brSort);
    if (brs.length <= 1) { host.innerHTML = '<div class="gslot"></div>' + noTimeHtml(cls); weekPanels(host.querySelector('.gslot'), cls, o); return; }
    host.innerHTML = brs.map((b, i) => { const cs = cls.filter((c) => c.branch === b); return `<div class="bsec"><div class="bh">${esc(b || '(관 미정)')}<small>반 ${cs.length} · 학생 ${stuCount(cs)}명</small></div><div class="gslot" data-b="${i}"></div>${noTimeHtml(cs)}</div>`; }).join('');
    brs.forEach((b, i) => weekPanels(host.querySelector(`.gslot[data-b="${i}"]`), cls.filter((c) => c.branch === b), o));
  }
  // 주간 격자: 요일 › 선생님 › 반 블록. 평일과 주말은 시간대가 달라 따로 (빈 시간을 줄임)
  function weekPanels(host, cls, o = {}) {
    const dates = weekDates(), today = ymd(new Date());
    const items = blockItems(cls);
    const tOrder = [...new Set(cls.map((c) => c.teacherName))];
    const mk = (days) => {
      const cols = [];
      days.forEach((d) => {
        const dt = dates[WEEK.indexOf(d)]; const di = items.filter((x) => x.d === d);
        const g = { key: d, head: d, sub: md(dt), on: dt === today };
        const ts = tOrder.filter((t) => di.some((x) => x.c.teacherName === t));
        if (!ts.length) cols.push({ g, empty: true, date: dt, items: [] });
        ts.forEach((t) => cols.push({ g, head: t, color: S.colors[t], date: dt, items: di.filter((x) => x.c.teacherName === t) }));
      });
      return { cols };
    };
    const we = ['토', '일'].filter((d) => items.some((x) => x.d === d));
    drawPanels(host, [mk(['월', '화', '수', '목', '금'])].concat(we.length ? [mk(we)] : []), { px: 1.2, lmax: o.lmax || 132, hideHead: o.hideHead, showGroup: true, empty: '이번 주에 시간이 정해진 수업이 없습니다.' });
  }
  // 시간 글자: 넓으면 17:30–19:00 한 줄, 좁으면 두 줄
  const hm = (n) => `${Math.floor(n / 60)}:${p2(n % 60)}`;
  const timeHtml = (s, e, inner) => inner >= 64 ? `<span class="t">${hm(s)}–${hm(e)}</span>` : `<span class="t">${hm(s)}</span><span class="t">–${hm(e)}</span>`;
  const timeLines = (inner) => (inner >= 64 ? 1 : 2);
  const hmc = (n) => (n % 60 ? hm(n) : String(n / 60));   // 좁은 칸용 짧은 시간 (19:00 → 19)
  const TC = 40, LMIN = 56, EMPTYW = 30;
  const c0 = (col) => (col.g0 ? 3 : 2);   // 칸 왼쪽 선 굵기 (요일 · 관 경계 3, 선생님 경계 2)
  // 격자 그리기 — panels:[{ cols:[{ g:{key,head,sub,on}, head, color, date, items[], empty }] }]
  //   칸(레인) 넓이는 화면 넓이를 겹치는 칸 수로 나눠 정함 (LMIN ~ lmax). 좁으면 옆으로 넘김, 시간 칸은 왼쪽에 고정
  function drawPanels(host, panels, o = {}) {
    if (!host) return;
    panels = panels.filter((p) => p.cols.some((c) => c.items.length));
    if (!panels.length) { host.innerHTML = `<div class="note">${o.empty || '수업이 없습니다.'}</div>`; return; }
    const PX = o.px || 1.2, PAD = 7;
    let total = 0, fixed = 0;
    panels.forEach((p) => {
      p.runs = []; p.cols.forEach((c) => { const r = p.runs[p.runs.length - 1]; c.g0 = !r || r.g.key !== c.g.key; if (c.g0) p.runs.push({ g: c.g, n: 1 }); else r.n++; });
      p.cols.forEach((col) => {
        col.items.sort((a, b) => a.s - b.s || b.e - a.e);
        const lanes = []; col.items.forEach((x) => { let i = lanes.findIndex((end) => end <= x.s); if (i < 0) { i = lanes.length; lanes.push(0); } lanes[i] = x.e; x.lane = i; });
        col.lanes = lanes.length;
        if (col.empty) fixed += EMPTYW; else total += col.lanes;
        fixed += c0(col);
      });
      fixed += TC + 2;
      const all = p.cols.flatMap((c) => c.items);
      p.lo = Math.floor(Math.min(...all.map((x) => x.s)) / 60) * 60; p.hi = Math.ceil(Math.max(...all.map((x) => x.e)) / 60) * 60;
    });
    fixed += (panels.length - 1) * 10 + 8;
    const avail = (host.clientWidth || 1200) - fixed;
    const W = Math.max(LMIN, Math.min(o.lmax || 132, Math.floor(avail / Math.max(total, 1))));
    const inner = W - 2 - 4 - 6;   // 블록 안 글자 넓이 (칸 사이 2 · 테두리 4 · 안쪽 여백 6)
    const today = ymd(new Date()), nowM = new Date().getHours() * 60 + new Date().getMinutes();

    const zoneHtml = (x, g, last, n, date) => {
      const zh = (g.e - g.s) * PX - (last ? 3 : 0); let room = zh - 3; const out = [];
      const only = x.segs.every((y) => y.k === '클리닉');
      const put = (h, html) => { if (room >= h) { out.push(html); room -= h; return true; } return false; };
      if (g.k === '수업' || (only && g === x.segs[0])) {
        put(15, `<b>${esc(x.c.cls)}</b>`) || out.push(`<b>${esc(x.c.cls)}</b>`);
        if (g.k === '클리닉') put(12, '<span class="k">클리닉</span>');
        const one = timeLines(inner) === 1, wide = one && inner >= 100;
        const okT = put(one ? 13 : 25, wide ? `<span class="t">${hm(g.s)}–${hm(g.e)}<i> · ${n}명</i></span>` : timeHtml(g.s, g.e, inner));
        if (x.main) { const r = checkStat(x.c, date); if (r) put(16, `<span class="hw ${r.done >= r.total ? 'ok' : r.done ? 'mid' : 'no'}">숙제 ${r.done}/${r.total}</span>`); }
        if (!wide && okT) put(12, `<span class="t"><i>${n}명</i></span>`);
        if (o.names && inner >= 100 && room >= 14) { const ln = Math.floor((room - 1) / 12.5); out.push(`<span class="nm" style="max-height:${ln * 12.5}px">${esc(attending(x.c, date).map((s) => s.name).sort((a, b) => a.localeCompare(b, 'ko')).join(' '))}</span>`); room = 0; }
      } else {
        if (inner >= 104) put(13, `<span class="t"><span class="k">클리닉</span> ${hm(g.s)}–${hm(g.e)}</span>`);
        else { put(12, '<span class="k">클리닉</span>'); if (timeLines(inner) === 1 || room >= 25) put(timeLines(inner) === 1 ? 13 : 25, timeHtml(g.s, g.e, inner)); else put(13, `<span class="t">${hmc(g.s)}–${hmc(g.e)}</span>`); }
      }
      return `<span class="z ${g.k === '클리닉' ? 'cl' : ''}" style="top:${(g.s - x.s) * PX}px;height:${zh}px">${out.join('')}</span>`;
    };
    const panelHtml = (p) => {
      const H = (p.hi - p.lo) * PX + PAD * 2;
      let lines = ''; for (let m = p.lo; m <= p.hi; m += 30) lines += `<div class="hl ${m % 60 ? '' : 'h'}" style="top:${(m - p.lo) * PX + PAD}px"></div>`;
      let labels = ''; for (let m = p.lo; m <= p.hi; m += 60) labels += `<span style="top:${(m - p.lo) * PX + PAD}px">${m / 60}:00</span>`;
      const w = (c) => (c.empty ? EMPTYW : c.lanes * W) + c0(c);
      const groupRow = o.showGroup === false ? '' : `<div class="gc"></div>${p.runs.map((r) => `<div class="gg ${r.g.on ? 'on' : ''}" style="grid-column:span ${r.n}">${esc(r.g.head)}${r.g.sub ? `<small>${esc(r.g.sub)}</small>` : ''}</div>`).join('')}`;
      const headRow = o.hideHead ? '' : `<div class="gc"></div>${p.cols.map((c) => `<div class="gh ${c.g0 ? 'g0' : ''}" style="--c:${c.color || 'transparent'}" title="${esc(c.head || '')}">${c.empty ? '' : esc(c.head)}</div>`).join('')}`;
      const body = p.cols.map((c) => {
        const blocks = c.items.map((x) => {
          const n = attending(x.c, c.date).length;
          const tip = `${x.c.cls} · ${x.c.teacherName} · ${x.c.branch}\n${x.segs.map((g) => `${g.k} ${hm(g.s)}~${hm(g.e)}`).join('\n')}\n${n}명${x.est ? ' · 추정 시간 (저장 전)' : ''}${n ? '\n' + attending(x.c, c.date).map((s) => s.name).join(', ') : ''}`;
          return `<button class="blk ${x.est ? 'est' : ''}" data-c="${esc(x.c.id)}" data-d="${c.date}" title="${esc(tip)}" style="--c:${x.c.color};top:${(x.s - p.lo) * PX + PAD}px;height:${(x.e - x.s) * PX - 1}px;left:${1 + x.lane * W}px;width:${W - 2}px">${x.segs.map((g, i) => zoneHtml(x, g, i === x.segs.length - 1, n, c.date)).join('')}</button>`;
        }).join('');
        return `<div class="dcol ${c.g0 ? 'g0' : ''} ${c.g.on ? 'today' : ''} ${c.empty ? 'none' : ''}" style="height:${H}px${c.color ? `;--c:${c.color}` : ''}">${lines}${c.date === today && nowM >= p.lo && nowM <= p.hi ? `<div class="now" style="top:${(nowM - p.lo) * PX + PAD}px"></div>` : ''}${blocks}</div>`;
      }).join('');
      return `<div class="grid" style="grid-template-columns:${TC}px ${p.cols.map((c) => w(c) + 'px').join(' ')}">${groupRow}${headRow}<div class="tcol" style="height:${H}px">${labels}</div>${body}</div>`;
    };
    host.innerHTML = `<div class="gwrap"><div class="grow">${panels.map(panelHtml).join('')}</div></div>`;
    host.querySelectorAll('.blk').forEach((b) => b.onclick = () => { const c = S.classes.find((x) => x.id === b.dataset.c); if (c) openClass(c, b.dataset.d); });
  }
  // ═══ 반 상세 (숙제 확인 · 반별 진도 · 학생) ═══
  function openClass(c, date, tab) {
    const ov = document.createElement('div'); ov.className = 'ctt-ov ctt';
    const t = slotOf(c, dowOf(date));
    const canCheck = !c.tutoring && (me.role === 'admin' || me.role === 'ta' || c.teacherUid === me.uid);
    let cur = tab || 'hw';
    const state = {};     // 학생·숙제별 체크 (stId → { items:[s], r:[이유], rt:[기타 이유], memo, dirty })
    // 칸 하나: 완료 · 부분완료 · 미완료 버튼 + 부분완료면 이유 선택 (기타는 직접 입력)
    function cellHtml(st, i) {
      const v = st.items[i] || '';
      if (!canCheck) {
        if (!v) return '<span style="color:#bbb">-</span>';
        const rs = reasonText({ s: v, r: st.r[i], rt: st.rt[i] });
        return `<span class="stc" style="color:${ST[v].c};background:${ST[v].bg}">${ST[v].t}</span>${rs ? `<div style="font-size:10.5px;color:var(--mut);margin-top:2px;">${esc(rs)}</div>` : ''}`;
      }
      const btns = ['o', 'p', 'x'].map((k) => `<button class="cell ${v === k ? k : ''}" data-set="${k}" data-i="${i}">${ST[k].t}</button>`).join('');
      let extra = '';
      if (v === 'p') {
        const r = st.r[i] || '';
        extra = `<div style="margin-top:4px;"><select class="rs" data-i="${i}" style="font-size:11px;padding:2px 4px;${r ? '' : 'border-color:#E2B53E;background:#FFFBEA;'}"><option value="">이유 선택</option>${REASONS.map((x, n) => `<option value="${x}" ${r === x ? 'selected' : ''}>${n + 1}. ${x}</option>`).join('')}</select>${r === '기타' ? `<input class="rt" data-i="${i}" value="${esc(st.rt[i] || '')}" placeholder="이유를 적어 주세요" maxlength="40" style="margin-top:3px;font-size:11px;${st.rt[i] ? '' : 'border-color:#E2B53E;background:#FFFBEA;'}">` : ''}</div>`;
      }
      return `<div style="display:inline-flex;gap:2px;">${btns}</div>${extra}`;
    }
    ov.innerHTML = `<div class="md" style="--c:${c.color}">
      <div class="mh" style="--c:${c.color}"><div><h3>${esc(c.cls)} <span class="sub">${esc(c.teacherName)} · ${esc(c.branch)}</span></h3>
        <div class="sub">${mdw(date)} 수업 ${t ? `${segText(t)}${c.times[dowOf(date)] ? '' : ' (추정)'}` : '(시간 미정)'} · 등원 ${esc(c.days.join(''))} · 오늘 ${attending(c, date).length}명 / 전체 ${c.students.length}명</div>
        <div class="sub" style="margin-top:3px;line-height:1.5;color:var(--tx);">${(() => { const att = new Set(attending(c, date).map((s) => s.id)); return c.students.slice().sort((x, y) => (att.has(y.id) - att.has(x.id)) || x.name.localeCompare(y.name, 'ko')).map((s) => att.has(s.id) ? `<b style="font-weight:700;margin-right:7px;">${esc(s.name)}</b>` : `<span style="color:var(--mut);margin-right:7px;" title="이 날 수업 없음">${esc(s.name)}</span>`).join('') || '<span style="color:var(--mut)">학생 없음</span>'; })()}</div></div>
        <button class="btn sm" data-dd="-1" title="이 반 이전 수업">◀</button><button class="btn sm" data-dd="1" title="이 반 다음 수업">▶</button>
        <button class="x" title="닫기">×</button></div>
      <div class="mt">${[['info', '반 정보'], ['hw', '숙제 확인'], ['prog', '반별 진도'], ['stu', '학생 명단']].map(([v, l]) => `<button data-tab="${v}" class="${cur === v ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="mb"></div><div class="ft" hidden></div></div>`;
    document.body.appendChild(ov);
    const mb = ov.querySelector('.mb'), ft = ov.querySelector('.ft');
    const close = () => {
      if (Object.values(state).some((x) => x.dirty) && !confirm('저장하지 않은 숙제 확인이 있습니다. 닫을까요?')) return;
      ov.remove(); document.removeEventListener('keydown', onKey); render();
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    ov.querySelector('.x').onclick = close;
    ov.querySelectorAll('[data-dd]').forEach((b) => b.onclick = async () => {
      if (Object.values(state).some((x) => x.dirty) && !confirm('저장하지 않은 숙제 확인이 있습니다. 넘어갈까요?')) return;
      // 이 반의 이전/다음 수업일
      let d = date; const step = +b.dataset.dd;
      for (let i = 0; i < 14; i++) { d = addDays(d, step); if (c.days.includes(dowOf(d))) break; }
      const wk = mondayOf(d);
      if (wk !== S.week) { S.week = wk; await loadWeekData(); }
      ov.remove(); document.removeEventListener('keydown', onKey); openClass(c, d, cur);
    });
    ov.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { cur = b.dataset.tab; ov.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', x === b)); draw(); });

    function draw() {
      ft.hidden = true;
      if (cur === 'info') return drawInfo();
      if (cur === 'prog') return drawProg();
      if (cur === 'stu') return drawStu();
      drawHw();
    }
    function drawInfo() {
      const canEdit = me.role === 'admin';
      const rows = WEEK.filter((d) => c.days.includes(d)).map((d) => {
        const g = slotOf(c, d) || [];
        const est = !c.times[d] && g.length;
        const cl = g.filter((x) => x.k === '수업').map((x) => `${x.s}~${x.e}`).join(', ');
        const ck = g.filter((x) => x.k === '클리닉').map((x) => `${x.s}~${x.e}`).join(', ');
        return `<tr><td><b>${d}</b></td><td>${cl || '<span style="color:var(--mut)">-</span>'}</td><td>${ck || '<span style="color:var(--mut)">-</span>'}</td><td style="font-size:11px;color:var(--mut);white-space:nowrap">${g.length ? (est ? '추정' : '') : '시간 미정'}</td></tr>`;
      }).join('');
      const cnt = (key) => { const m = {}; c.students.forEach((s) => { const k = String(s[key] || '').trim() || '미입력'; m[k] = (m[k] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')); };
      const dayCnt = (() => { const m = {}; c.students.forEach((s) => { const k = daysOf(s).join('') || '미입력'; m[k] = (m[k] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); })();
      const tags = (arr) => arr.length ? `<div class="tagl">${arr.map(([k, n]) => `<span>${esc(k)}<em>${n}</em></span>`).join('')}</div>` : '<span style="color:var(--mut)">학생 없음</span>';
      const ps = progOf(c).slice(0, 2);
      const rem = c.cap ? c.cap - c.students.length : null;
      mb.innerHTML = `<div class="ib">
        <div>
          <div class="bx" style="margin-bottom:12px"><h5>수업 시간표 <span style="font-weight:400;color:var(--mut);font-size:11px;">${esc(c.branch)} · ${esc(c.teacherName)}</span></h5>
            <table class="tb"><tr><th style="width:40px">요일</th><th>수업</th><th>클리닉</th><th style="width:60px"></th></tr>${rows || '<tr><td colspan="4" style="color:var(--mut)">등원 요일이 없습니다.</td></tr>'}</table></div>
          <div class="bx"><h5>진도</h5>
            ${ps.length ? ps.map((p, i) => `<div class="pg" ${i ? 'style="opacity:.7;margin-bottom:0"' : 'style="margin-bottom:6px"'}><div style="margin-bottom:3px;"><b>${esc(p.weekLabel || pDate(p))}</b> <span style="color:var(--mut)">${i === 0 ? '최근 제출' : '이전'}</span></div>
              <div><span class="k">교재</span>${esc(p.textbook || '-')}</div><div><span class="k">현 진도</span>${esc(p.curprogress || '-')}</div>${p.newprogress ? `<div><span class="k">새 진도</span>${esc(p.newprogress)}</div>` : ''}${p.classAchieveLabel ? `<div><span class="k">반 성취도</span>${esc(p.classAchieveLabel)}</div>` : ''}</div>`).join('') : '<div class="note">최근 10주 안에 제출된 반별 진도가 없습니다.</div>'}
          </div>
        </div>
        <div>
          <div class="bx" style="margin-bottom:12px"><h5>인원</h5>
            <div class="big"><div><small>현재</small><b>${c.students.length}</b></div><div><small>정원</small><b>${c.cap || '-'}</b></div><div><small>남은 자리</small><b style="color:${rem == null ? 'var(--mut)' : rem <= 0 ? '#C0392B' : rem <= 2 ? '#9A6A12' : '#2A7F4B'}">${rem == null ? '-' : rem <= 0 ? (rem < 0 ? `+${-rem}` : '마감') : rem}</b></div></div>
            ${canEdit ? `<div style="margin-top:8px;display:flex;align-items:center;gap:6px;">정원 <input class="capi" type="number" min="0" max="99" value="${c.cap || ''}" placeholder="미정">명</div>` : ''}
          </div>
          <div class="bx" style="margin-bottom:12px"><h5>학생 구성</h5>
            <div style="margin-bottom:6px;"><div style="font-size:11px;color:var(--mut);margin-bottom:3px;">학교</div>${tags(cnt('school'))}</div>
            <div style="margin-bottom:6px;"><div style="font-size:11px;color:var(--mut);margin-bottom:3px;">학년</div>${tags(cnt('grade'))}</div>
            <div><div style="font-size:11px;color:var(--mut);margin-bottom:3px;">등원 요일</div>${tags(dayCnt)}</div>
          </div>
          <div class="bx"><h5>상담 메모 <span style="font-weight:400;color:var(--mut);font-size:11px;">반 특징 · 안내할 내용</span></h5>
            ${canEdit ? `<textarea class="note2" maxlength="300" placeholder="예) 내신 대비 위주 · 1월부터 수2 시작 · 대기 1명">${esc(c.note)}</textarea>` : (c.note ? `<div style="white-space:pre-wrap">${esc(c.note)}</div>` : '<span style="color:var(--mut)">메모 없음</span>')}
          </div>
        </div></div>`;
      if (!canEdit) return;
      ft.hidden = false;
      ft.innerHTML = '<button class="btn pri" data-isave>정원 · 메모 저장</button><span class="msg"></span>';
      ft.querySelector('[data-isave]').onclick = async () => {
        const v = mb.querySelector('input.capi').value.trim();
        const cap = v === '' ? null : Math.max(0, Math.min(99, parseInt(v, 10) || 0)) || null;
        const note = mb.querySelector('textarea.note2').value.trim().slice(0, 300);
        const msg = ft.querySelector('.msg');
        try {
          await setDoc(doc(db, 'classTimes', c.id), { branch: c.branch, teacherUid: c.teacherUid, teacherName: c.teacherName, classGroup: c.cls, cap, note, updatedAt: serverTimestamp(), updatedBy: me.name }, { merge: true });
          S.times[c.id] = { ...(S.times[c.id] || { id: c.id, branch: c.branch, teacherUid: c.teacherUid, teacherName: c.teacherName, classGroup: c.cls, times: {} }), cap, note };
          c.cap = cap; c.note = note;
          drawInfo(); ft.querySelector('.msg').textContent = '저장했습니다.';
        } catch (e) { msg.style.color = '#D64545'; msg.textContent = '저장 실패: ' + e.message; }
      };
    }
    function drawStu() {
      const att = new Set(attending(c, date).map((s) => s.id));
      mb.innerHTML = `<table class="tb"><tr><th>이름</th><th>학년</th><th>학교</th><th>등원 요일</th><th>${mdw(date)}</th></tr>${c.students.slice().sort((a, b) => a.name.localeCompare(b.name, 'ko')).map((s) => `<tr><td class="l">${esc(s.name)}</td><td>${esc(s.grade || '')}</td><td>${esc(s.school || '')}</td><td>${esc(daysOf(s).join(''))}</td><td>${att.has(s.id) ? '수업' : '<span style="color:var(--mut)">없음</span>'}</td></tr>`).join('')}</table>`;
    }
    function drawProg() {
      const n = clsNorm(c.cls);
      const ps = S.progress.filter((p) => p.teacherUid === c.teacherUid && (() => { const k = clsNorm(p.classname); return k && (k === n || k.includes(n) || n.includes(k)); })()).slice(0, 4);
      const all = S.progress.filter((p) => p.teacherUid === c.teacherUid);
      mb.innerHTML = ps.length ? ps.map((p, i) => `<div class="pg" ${i ? 'style="opacity:.75"' : ''}>
          <div style="margin-bottom:4px;"><b>${esc(p.weekLabel || p.weekKey || '')}</b> <span style="color:var(--mut)">${esc(p.classname)}${i === 0 ? ' · 최근' : ''}</span></div>
          <div><span class="k">교재</span>${esc(p.textbook || '-')}</div>
          <div><span class="k">현 진도</span>${esc(p.curprogress || '-')}</div>
          ${p.newprogress ? `<div><span class="k">새 진도</span>${esc(p.newprogress)}</div>` : ''}
          ${p.repeatstep ? `<div><span class="k">반복 단계</span>${esc(p.repeatstep)}</div>` : ''}
          ${p.classAchieveLabel ? `<div><span class="k">반 성취도</span>${esc(p.classAchieveLabel)}</div>` : ''}</div>`).join('')
        : `<div class="note">최근 10주 안에 이 반 이름으로 제출된 반별 진도가 없습니다.${all.length ? `<br>${esc(c.teacherName)} 선생님이 제출한 반 이름: ${esc([...new Set(all.map((p) => p.classname))].join(', '))}` : ''}</div>`;
    }
    function drawHw() {
      if (c.tutoring) { mb.innerHTML = '<div class="note">과외 반은 숙제 입력 · 확인 대상이 아닙니다.</div>'; return; }
      const logs = dueLogs(c, date);
      const todays = logsOfCls(c).filter((l) => l.date === date);
      const att = new Set(attending(c, date).map((s) => s.id));
      const byId = Object.fromEntries(S.students.map((s) => [s.id, s]));
      let html = '';
      if (!logs.length) html += `<div class="note">${mdw(date)} 수업 전에 이 반에 입력된 숙제가 없습니다.</div>`;
      logs.forEach((l) => {
        const items = itemsOf(l);
        const rows = (l.studentIds || []).filter((sid) => byId[sid]).sort((a, b) => (att.has(b) - att.has(a)) || byId[a].name.localeCompare(byId[b].name, 'ko'));
        rows.forEach((sid) => {
          const k = stId(l.id, sid);
          if (!state[k]) { const old = S.status[k]; const oi = (i) => (old && Array.isArray(old.items) && old.items[i]) || {}; state[k] = { logId: l.id, sid, items: items.map((t, i) => oi(i).s || ''), r: items.map((t, i) => oi(i).r || ''), rt: items.map((t, i) => oi(i).rt || ''), memo: (old && old.memo) || '', dirty: false }; }
        });
        html += `<div class="hwbox"><div class="hh"><b>${mdw(l.date)} 숙제</b>${l.dueDate ? `<span style="color:var(--mut)">기한 ${mdw(l.dueDate)}</span>` : ''}<span style="color:var(--mut)">${esc(l.updatedBy || l.teacherName || '')}</span>
            ${canCheck ? `<button class="btn sm" data-allo="${l.id}" style="margin-left:auto">오늘 온 학생 모두 완료</button>` : ''}</div>
          <table class="tb"><tr><th class="l" style="width:110px">학생</th>${items.map((t, i) => `<th title="${esc(t)}">${esc(t.length > 22 ? t.slice(0, 21) + '…' : t)}${canCheck ? `<br><button class="btn sm" data-colo="${l.id}" data-i="${i}" style="margin-top:2px;font-weight:400">모두 완료</button>` : ''}</th>`).join('')}<th style="width:180px">메모</th><th style="width:90px">알림</th></tr>
          ${rows.map((sid) => {
            const k = stId(l.id, sid), st = state[k], old = S.status[k];
            const here = att.has(sid);
            return `<tr data-k="${k}" class="${st.dirty ? 'dirty' : ''}" ${here ? '' : 'style="opacity:.55"'}>
              <td class="l">${esc(byId[sid].name)}${here ? '' : ' <small style="color:var(--mut)">(오늘 수업 없음)</small>'}${S.selfChk.has(k) ? '<br><small style="color:#2E9E5B">학생 앱 완료 체크</small>' : ''}</td>
              ${items.map((_, i) => `<td data-ci="${i}">${cellHtml(st, i)}</td>`).join('')}
              <td>${canCheck ? `<input class="memo" value="${esc(st.memo)}" placeholder="학부모님께 보일 한마디 (선택)" maxlength="80">` : esc(st.memo)}</td>
              <td style="font-size:11px;color:var(--mut)">${old ? `${esc(old.checkedBy || '')}<br>${old.pushRes === 'ok' ? '<span style="color:#2E9E5B">앱 알림 보냄</span>' : old.pushRes === 'none' ? '앱 미설치·알림 꺼짐' : old.pushRes === 'wait' ? '내일 오전 10시 알림' : old.pushRes ? '보내기 실패' : '저장됨'}` : '미확인'}</td></tr>`;
          }).join('')}</table></div>`;
      });
      if (todays.length) html += `<div class="hwbox"><div class="hh"><b>${mdw(date)} 오늘 낸 숙제</b><span style="color:var(--mut)">다음 수업 때 확인</span></div><div style="padding:8px 10px;">${todays.map((l) => `<div style="margin-bottom:4px;">${esc(itemsOf(l).join(' / '))} <span style="color:var(--mut)">· ${(l.studentNames || []).length}명</span></div>`).join('')}</div></div>`;
      html += `<div class="note">항목마다 완료 · 부분완료 · 미완료 중 하나를 누르세요 (다시 누르면 취소). 부분완료는 이유를 골라야 하고, 기타는 이유를 적어야 합니다. 「저장」하면 학부모님 학원 앱으로 다음 날 오전 10시에 알림이 갑니다 (카톡은 보내지 않음).</div>`;
      mb.innerHTML = html;
      if (!canCheck) return;
      const itemsLen = Object.fromEntries(logs.map((l) => [l.id, itemsOf(l).length]));
      const mark = (k) => { state[k].dirty = true; const tr = mb.querySelector(`tr[data-k="${CSS.escape(k)}"]`); if (tr) tr.classList.add('dirty'); updFt(); };
      mb.querySelectorAll('tr[data-k]').forEach((tr) => {
        const k = tr.dataset.k;
        const redraw = (i) => { const td = tr.querySelector(`td[data-ci="${i}"]`); if (td) td.innerHTML = cellHtml(state[k], i); };
        tr.addEventListener('click', (e) => { const b = e.target.closest('button[data-set]'); if (!b) return; const i = +b.dataset.i; const v = b.dataset.set; state[k].items[i] = state[k].items[i] === v ? '' : v; if (v !== 'p') { state[k].r[i] = ''; state[k].rt[i] = ''; } redraw(i); mark(k); if (v === 'p' && state[k].items[i] === 'p') { const sel = tr.querySelector(`td[data-ci="${i}"] select.rs`); if (sel) sel.focus(); } });
        tr.addEventListener('change', (e) => { const sel = e.target.closest('select.rs'); if (!sel) return; const i = +sel.dataset.i; state[k].r[i] = sel.value; if (sel.value !== '기타') state[k].rt[i] = ''; redraw(i); mark(k); if (sel.value === '기타') { const t = tr.querySelector(`td[data-ci="${i}"] input.rt`); if (t) t.focus(); } });
        tr.addEventListener('input', (e) => { const t = e.target.closest('input.rt'); if (!t) return; state[k].rt[t.dataset.i] = t.value; mark(k); });
        const mi = tr.querySelector('input.memo'); if (mi) mi.oninput = () => { state[k].memo = mi.value; mark(k); };
      });
      mb.querySelectorAll('[data-allo]').forEach((b) => b.onclick = () => { const lid = b.dataset.allo; Object.entries(state).forEach(([k, st]) => { if (st.logId === lid && att.has(st.sid)) { st.items = Array.from({ length: itemsLen[lid] }, () => 'o'); st.r = st.items.map(() => ''); st.rt = st.items.map(() => ''); st.dirty = true; } }); drawHw(); updFt(); });
      mb.querySelectorAll('[data-colo]').forEach((b) => b.onclick = () => { const lid = b.dataset.colo, i = +b.dataset.i; Object.entries(state).forEach(([k, st]) => { if (st.logId === lid && att.has(st.sid)) { st.items[i] = 'o'; st.r[i] = ''; st.rt[i] = ''; st.dirty = true; } }); drawHw(); updFt(); });
      updFt();
    }
    function updFt() {
      if (cur !== 'hw' || !canCheck) { ft.hidden = true; return; }
      const n = Object.values(state).filter((x) => x.dirty).length;
      ft.hidden = false;
      ft.innerHTML = `<button class="btn pri" ${n ? '' : 'disabled'} data-save>저장하고 학부모 알림 (${n}명)</button><span class="msg">${n ? '바뀐 학생만 저장 · 알림됩니다.' : '바꾼 내용이 없습니다.'}</span>`;
      const sb = ft.querySelector('[data-save]'); if (sb) sb.onclick = save;
    }
    async function save() {
      const dirty = Object.entries(state).filter(([, x]) => x.dirty);
      if (!dirty.length) return;
      const byIdN = Object.fromEntries(S.students.map((y) => [y.id, y.name]));
      const noReason = dirty.filter(([, x]) => x.items.some((v, i) => v === 'p' && (!x.r[i] || (x.r[i] === '기타' && !String(x.rt[i] || '').trim()))));
      if (noReason.length) { alert(`부분완료 이유를 골라 주세요${noReason.some(([, x]) => x.r.includes('기타')) ? ' (기타는 이유를 적어야 합니다)' : ''}.\n${noReason.map(([, x]) => byIdN[x.sid] || '').join(', ')}`); return; }
      const empty = dirty.filter(([, x]) => !x.items.some(Boolean));
      if (empty.length && !confirm(`${empty.length}명은 확인한 항목이 하나도 없습니다. 이 학생들은 빼고 저장할까요?`)) return;
      const btn = ft.querySelector('[data-save]'); btn.disabled = true; btn.textContent = '저장 중…';
      let ok = 0, fail = 0;
      for (const [k, x] of dirty) {
        if (!x.items.some(Boolean)) continue;
        const l = S.logs.find((y) => y.id === x.logId); const s = S.students.find((y) => y.id === x.sid);
        const items = itemsOf(l).map((t, i) => { const st = x.items[i] || ''; const r = st === 'p' ? (x.r[i] || '') : ''; return { t, s: st, r, rt: r === '기타' ? String(x.rt[i] || '').trim().slice(0, 40) : '' }; });
        const data = {
          logId: x.logId, studentId: x.sid, studentName: s ? s.name : '', teacherUid: c.teacherUid, teacherName: c.teacherName,
          classGroup: c.cls, branch: c.branch, hwDate: l.date, classDate: date, items,
          done: items.filter((i) => i.s === 'o').length, part: items.filter((i) => i.s === 'p').length, none: items.filter((i) => i.s === 'x').length, total: items.length,
          memo: String(x.memo || '').trim().slice(0, 80), checkedBy: me.name + (me.role === 'teacher' && !/T$/.test(me.name) ? ' 선생님' : me.role === 'ta' ? ' 조교' : me.role === 'admin' ? ' (관리부)' : ''), checkedByUid: me.uid, checkedRole: me.role,
          updatedAt: serverTimestamp(), notifyAt: Date.now(),
        };
        try { await setDoc(doc(db, 'hwStatus', k), data); S.status[k] = { ...data, pushRes: '' }; x.dirty = false; ok++; }
        catch (e) { console.warn('[숙제 확인 저장]', k, e.message); fail++; }
      }
      drawHw();
      ft.querySelector('.msg').textContent = fail ? `${ok}명 저장 · ${fail}명 실패 (권한 · 규칙 확인)` : `${ok}명 저장했습니다. 학부모님 앱으로 알림이 갑니다.`;
    }
    draw();
  }

  // ═══ 숙제 현황 (선생님별 담당 학생 × 요일) ═══
  function renderStatus(body, list) {
    const ts = [...new Set(list.filter((c) => !c.tutoring).map((c) => c.teacherUid))].map((u) => ({ uid: u, name: tName(u) })).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    if (me.role === 'teacher') S.statusTeacher = me.uid;
    if (!S.statusTeacher || !ts.some((t) => t.uid === S.statusTeacher)) S.statusTeacher = ts[0] ? ts[0].uid : '';
    const dates = weekDates();
    const days = WEEK.filter((d) => d !== '일' || list.some((c) => c.days.includes('일')));
    const cls = list.filter((c) => !c.tutoring && c.teacherUid === S.statusTeacher && c.students.length);
    const today = ymd(new Date());
    let sum = { o: 0, t: 0, miss: 0 };
    const rows = cls.map((c) => {
      const studs = c.students.slice().sort((a, b) => a.name.localeCompare(b.name, 'ko'));
      return `<tr><th class="l" colspan="${days.length + 1}" style="background:var(--bg2)">${esc(c.cls)} <span style="font-weight:400;color:var(--mut)">${esc(c.days.join(''))} · ${studs.length}명</span></th></tr>` + studs.map((s) => `<tr><td class="l">${esc(s.name)}</td>${days.map((d) => {
        const date = dates[WEEK.indexOf(d)];
        if (!daysOf(s).includes(d) || !c.days.includes(d)) return '<td style="background:var(--bg2)"></td>';
        const logs = dueLogs(c, date).filter((l) => (l.studentIds || []).includes(s.id));
        if (!logs.length) return '<td style="color:#ccc" title="이 날 확인할 숙제 없음">·</td>';
        const sts = logs.map((l) => S.status[stId(l.id, s.id)]).filter(Boolean);
        if (!sts.length) { if (date <= today) sum.miss++; return `<td><button class="btn sm" data-oc="${esc(c.id)}" data-d="${date}" style="color:${date <= today ? '#D64545' : 'var(--mut)'}">${date <= today ? '미확인' : '예정'}</button></td>`; }
        const o = sts.reduce((a, x) => a + (x.done || 0), 0), t = sts.reduce((a, x) => a + (x.total || 0), 0), x = sts.reduce((a, y) => a + (y.none || 0), 0);
        sum.o += o; sum.t += t;
        const k = o >= t ? 'o' : x === t ? 'x' : 'p';
        return `<td><button class="stc" data-oc="${esc(c.id)}" data-d="${date}" style="border:0;color:${ST[k].c};background:${ST[k].bg}" title="${esc(sts.map((y) => y.items.map((i) => `${i.t}: ${i.s ? ST[i.s].t + (reasonText(i) ? ' (' + reasonText(i) + ')' : '') : '-'}`).join('\n')).join('\n'))}">${o}/${t}</button></td>`;
      }).join('')}</tr>`).join('');
    }).join('');
    body.innerHTML = `${me.role === 'teacher' ? '' : `<div class="bar"><select data-st>${ts.map((t) => `<option value="${esc(t.uid)}" ${t.uid === S.statusTeacher ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>`}
      <div class="kpis"><span class="kpi">이번 주 완료 항목<b>${sum.o}/${sum.t}</b></span><span class="kpi ${sum.miss ? 'bad' : ''}">확인 안 한 학생 (지난 수업 포함)<b>${sum.miss}</b></span></div>
      ${cls.length ? `<div class="gwrap"><table class="tb" style="min-width:640px"><tr><th class="l" style="width:120px">학생</th>${days.map((d) => { const dt = dates[WEEK.indexOf(d)]; return `<th ${dt === today ? 'style="background:var(--m);color:#fff"' : ''}>${d} ${md(dt)}</th>`; }).join('')}</tr>${rows}</table></div>` : '<div class="note">담당 반이 없습니다.</div>'}
      <div class="note">칸의 숫자는 완료 항목 / 전체 항목입니다. 누르면 그 날 반 숙제 확인 화면이 열립니다.</div>`;
    const sel = body.querySelector('[data-st]'); if (sel) sel.onchange = () => { S.statusTeacher = sel.value; render(); };
    body.querySelectorAll('[data-oc]').forEach((b) => b.onclick = () => { const c = S.classes.find((x) => x.id === b.dataset.oc); if (c) openClass(c, b.dataset.d, 'hw'); });
  }

  // ═══ 특강 (2026.12.22) — 관리부가 등록, 학생 · 학부모 앱 「시간표」에 표시 (서버 함수 myTimetable) ═══
  //   specialClasses { title, branch, teacherUid, teacherName, start, end, times:{ 월:[{s,e,k}] }, classIds[], studentIds[], replace, note }
  //   대상은 반(그 반 학생 전부, 나중에 들어온 학생 포함) 또는 학생. replace = 그 기간에는 정규 수업 대신
  const spTargets = (x) => S.students.filter((s) => (x.studentIds || []).includes(s.id) || (x.classIds || []).some((id) => { const c = S.classes.find((y) => y.id === id); return c && c.students.some((y) => y.id === s.id); }));
  const spTimes = (times) => WEEK.filter((d) => (times || {})[d]).map((d) => `${d} ${segText(normSeg(times[d]))}`).join(' / ');
  function spDraftOf(x) {
    const rows = [];
    Object.entries((x && x.times) || {}).forEach(([d, v]) => normSeg(v).forEach((g) => { const r = rows.find((y) => y.s === g.s && y.e === g.e && y.k === g.k); if (r) r.days.push(d); else rows.push({ days: [d], ...g }); }));
    return { id: x ? x.id : '', title: x ? x.title || '' : '', branch: x ? x.branch || '' : (S.branch || '평촌관'), teacherUid: x ? x.teacherUid || '' : '', start: x ? x.start || '' : '', end: x ? x.end || '' : '', replace: !!(x && x.replace), note: x ? x.note || '' : '',
      classIds: x ? (x.classIds || []).slice() : [], studentIds: x ? (x.studentIds || []).slice() : [], rows: rows.length ? rows : [{ days: [], s: '', e: '', k: '수업' }], q: '', msg: '' };
  }
  // 입력한 내용 → 저장할 값. 잘못된 곳이 있으면 { err }
  function spCollect(d) {
    if (!d.title.trim()) return { err: '특강 이름을 적어 주세요.' };
    if (!d.start || !d.end || d.end < d.start) return { err: '시작일과 종료일을 확인해 주세요.' };
    const times = {};
    for (const r of d.rows) {
      if (!r.days.length && !r.s && !r.e) continue;
      if (!r.days.length) return { err: '요일을 골라 주세요.' };
      if (toMin(r.s) == null || toMin(r.e) == null || toMin(r.e) <= toMin(r.s)) return { err: '끝나는 시간이 시작 시간보다 늦어야 합니다.' };
      r.days.forEach((w) => (times[w] = times[w] || []).push({ s: r.s, e: r.e, k: r.k }));
    }
    if (!Object.keys(times).length) return { err: '요일과 시간을 넣어 주세요.' };
    for (const w of Object.keys(times)) { times[w].sort((a, b) => toMin(a.s) - toMin(b.s)); if (times[w].some((g, i) => i && toMin(g.s) < toMin(times[w][i - 1].e))) return { err: `${w}요일 시간이 서로 겹칩니다.` }; }
    if (!d.classIds.length && !d.studentIds.length) return { err: '대상 반이나 학생을 골라 주세요.' };
    return { data: { title: d.title.trim().slice(0, 60), branch: d.branch, teacherUid: d.teacherUid, teacherName: d.teacherUid ? tName(d.teacherUid) : '', start: d.start, end: d.end, times, classIds: d.classIds, studentIds: d.studentIds, replace: d.replace, note: d.note.trim().slice(0, 300) } };
  }
  function renderSpecial(body, list) {
    const canEdit = me.role === 'admin', today = ymd(new Date()), d = canEdit ? S.spDraft : null;
    const mine = new Set(list.map((c) => c.id));
    const shown = S.specials.filter((x) => (me.role === 'teacher' ? x.teacherUid === me.uid || (x.classIds || []).some((id) => mine.has(id)) : !S.branch || x.branch === S.branch))
      .sort((a, b) => (a.end < today) - (b.end < today) || String(a.start).localeCompare(String(b.start)));
    const clsNames = (x) => (x.classIds || []).map((id) => { const c = S.classes.find((y) => y.id === id); return c ? c.cls : '(없어진 반)'; });
    const rows = shown.map((x) => { const n = spTargets(x).length; return `<tr ${x.end < today ? 'style="opacity:.55"' : ''}><td class="l"><b>${esc(x.title)}</b>${x.replace ? '<br><small style="color:var(--mut)">정규 수업 대신</small>' : ''}</td><td>${esc(x.branch)}</td><td>${esc(x.teacherName || '-')}</td><td>${mdw(x.start)} ~ ${mdw(x.end)}${x.end < today ? '<br><small>끝남</small>' : ''}</td><td class="l">${esc(spTimes(x.times))}</td>
      <td class="l">${esc([...clsNames(x), ...S.students.filter((s) => (x.studentIds || []).includes(s.id)).map((s) => s.name)].join(', '))}${me.role === 'teacher' ? '' : `<br><small style="color:${n ? 'var(--mut)' : '#D64545'}">${n}명</small>`}</td>
      ${canEdit ? `<td><button class="btn sm" data-spe="${esc(x.id)}">수정</button> <button class="btn sm" data-spx="${esc(x.id)}">삭제</button></td>` : ''}</tr>`; }).join('');
    let form = '';
    if (d) {
      const cs = S.classes.filter((c) => c.branch === d.branch && !c.tutoring && (c.students.length || d.classIds.includes(c.id)));
      const ts = Object.values(S.teachers).filter((t) => t.role !== 'ta').sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ko'));
      const picked = S.students.filter((s) => d.studentIds.includes(s.id));
      const q = d.q.trim(), hits = q ? S.students.filter((s) => String(s.name || '').includes(q) && !d.studentIds.includes(s.id)).slice(0, 12) : [];
      const lb = (t, h) => `<div style="display:flex;gap:10px;align-items:flex-start;padding:6px 0;border-bottom:1px dashed var(--ln)"><b style="flex:0 0 72px;padding-top:4px">${t}</b><div style="flex:1;min-width:0">${h}</div></div>`;
      form = `<div class="sec" data-spf style="border:1px solid var(--ln2);border-radius:6px;padding:10px 12px;background:#fff"><h4>${d.id ? '특강 수정' : '특강 등록'}</h4>
        ${lb('이름', `<input class="memo" data-f="title" maxlength="60" placeholder="예) 예비고1 공통수학1 7주 특강" value="${esc(d.title)}">`)}
        ${lb('관 · 선생님', `<select data-f="branch">${BR_ORDER.map((b) => `<option ${b === d.branch ? 'selected' : ''}>${b}</option>`).join('')}</select> <select data-f="teacherUid"><option value="">선생님 미정</option>${ts.map((t) => `<option value="${esc(t.uid)}" ${t.uid === d.teacherUid ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>`)}
        ${lb('기간', `<input type="date" data-f="start" value="${esc(d.start)}"> ~ <input type="date" data-f="end" value="${esc(d.end)}">`)}
        ${lb('요일 · 시간', d.rows.map((r, i) => `<div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-bottom:4px" data-row="${i}">${WEEK.map((w) => `<button class="chip ${r.days.includes(w) ? 'on' : ''}" aria-pressed="${r.days.includes(w)}" data-w="${w}">${w}</button>`).join('')}<select data-r="k"><option ${r.k === '수업' ? 'selected' : ''}>수업</option><option ${r.k === '클리닉' ? 'selected' : ''}>클리닉</option></select><input type="time" data-r="s" value="${esc(r.s)}">~<input type="time" data-r="e" value="${esc(r.e)}">${d.rows.length > 1 ? '<button class="btn sm" data-rdel>빼기</button>' : ''}</div>`).join('') + '<button class="btn sm" data-radd>+ 시간 추가</button>')}
        ${lb('대상 반', cs.length ? `<div class="chips" style="margin:0">${cs.map((c) => `<button class="chip ${d.classIds.includes(c.id) ? 'on' : ''}" aria-pressed="${d.classIds.includes(c.id)}" data-c="${esc(c.id)}" style="--c:${c.color}"><i></i>${esc(c.cls)} <span>${esc(c.teacherName)} · ${c.students.length}명</span></button>`).join('')}</div>` : '<span class="note">이 관에 반이 없습니다.</span>')}
        ${lb('대상 학생', `<div class="chips" style="margin:0 0 4px">${picked.map((s) => `<button class="chip on" data-sdel="${esc(s.id)}">${esc(s.name)} <span>${esc(s.classGroup || '')} ×</span></button>`).join('')}</div><input class="q" data-f="q" placeholder="학생 이름으로 찾기" value="${esc(d.q)}"><div class="chips" data-hits style="margin:4px 0 0">${hits.map((s) => `<button class="chip" data-sadd="${esc(s.id)}">${esc(s.name)} <span>${esc([s.branch, s.classGroup].filter(Boolean).join(' '))}</span></button>`).join('')}</div>`)}
        ${lb('정규 수업', `<label class="tgl"><input type="checkbox" data-f="replace" ${d.replace ? 'checked' : ''}> 이 기간에는 정규 수업 대신 진행 (앱 시간표에서 정규 수업을 뺍니다)</label>`)}
        ${lb('안내', `<input class="memo" data-f="note" maxlength="300" placeholder="학생 · 학부모에게 함께 보일 안내 (선택)" value="${esc(d.note)}">`)}
        <div class="bar" style="margin:10px 0 0"><button class="btn pri" data-spsave>저장</button><button class="btn" data-spcancel>닫기</button><span role="alert" style="color:#D64545">${esc(d.msg)}</span></div></div>`;
    }
    body.innerHTML = `<div class="note" style="margin-bottom:8px;">여기에 등록한 특강은 대상 학생과 학부모 앱의 「시간표」에 바로 보입니다.${canEdit ? ' 반을 고르면 나중에 그 반에 들어온 학생에게도 보입니다.' : ''}</div>
      ${canEdit && !d ? '<div class="bar"><button class="btn pri" data-spnew>+ 특강 등록</button></div>' : ''}${form}
      ${shown.length ? `<div class="gwrap"><table class="tb" style="min-width:820px"><tr><th class="l">특강</th><th>관</th><th>선생님</th><th>기간</th><th class="l">요일 · 시간</th><th class="l">대상</th>${canEdit ? '<th style="width:110px"></th>' : ''}</tr>${rows}</table></div>` : '<div class="note">등록된 특강이 없습니다.</div>'}`;
    if (!canEdit) return;
    const again = () => renderSpecial(body, list);
    const nw = body.querySelector('[data-spnew]'); if (nw) nw.onclick = () => { S.spDraft = spDraftOf(null); again(); };
    body.querySelectorAll('[data-spe]').forEach((b) => b.onclick = () => { S.spDraft = spDraftOf(S.specials.find((x) => x.id === b.dataset.spe)); again(); body.scrollIntoView({ block: 'start' }); });
    body.querySelectorAll('[data-spx]').forEach((b) => b.onclick = async () => {
      const x = S.specials.find((y) => y.id === b.dataset.spx);
      if (!x || !confirm(`「${x.title}」 특강을 삭제할까요?\n학생 · 학부모 앱 시간표에서도 사라집니다.`)) return;
      try { await deleteDoc(doc(db, 'specialClasses', x.id)); S.specials = S.specials.filter((y) => y !== x); if (S.spDraft && S.spDraft.id === x.id) S.spDraft = null; again(); }
      catch (e) { alert('삭제하지 못했습니다: ' + e.message); }
    });
    const f = body.querySelector('[data-spf]'); if (!f) return;
    f.addEventListener('input', (e) => {
      const t = e.target, row = t.closest('[data-row]');
      if (row && t.dataset.r) { d.rows[+row.dataset.row][t.dataset.r] = t.value; return; }
      if (!t.dataset.f) return;
      d[t.dataset.f] = t.type === 'checkbox' ? t.checked : t.value;
      if (t.dataset.f === 'branch') { d.classIds = []; again(); }
      if (t.dataset.f === 'q' && !e.isComposing) { again(); const i = body.querySelector('[data-f="q"]'); i.focus(); i.setSelectionRange(d.q.length, d.q.length); }
    });
    f.addEventListener('compositionend', (e) => { if (e.target.dataset.f !== 'q') return; d.q = e.target.value; setTimeout(() => { again(); const i = body.querySelector('[data-f="q"]'); if (i) { i.focus(); i.setSelectionRange(d.q.length, d.q.length); } }, 0); });
    f.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const row = b.closest('[data-row]'), flip = (arr, v) => { const i = arr.indexOf(v); if (i < 0) arr.push(v); else arr.splice(i, 1); };
      if (b.dataset.w) flip(d.rows[+row.dataset.row].days, b.dataset.w);
      else if (b.hasAttribute('data-rdel')) d.rows.splice(+row.dataset.row, 1);
      else if (b.hasAttribute('data-radd')) d.rows.push({ days: [], s: '', e: '', k: '수업' });
      else if (b.dataset.c) flip(d.classIds, b.dataset.c);
      else if (b.dataset.sadd) { d.studentIds.push(b.dataset.sadd); d.q = ''; }
      else if (b.dataset.sdel) flip(d.studentIds, b.dataset.sdel);
      else if (b.hasAttribute('data-spcancel')) S.spDraft = null;
      else if (b.hasAttribute('data-spsave')) {
        const r = spCollect(d); d.msg = r.err || '';
        if (!r.err) {
          b.disabled = true;
          try {
            const ref = d.id ? doc(db, 'specialClasses', d.id) : doc(collection(db, 'specialClasses'));
            await setDoc(ref, { ...r.data, updatedAt: serverTimestamp(), updatedBy: me.name });
            S.specials = S.specials.filter((x) => x.id !== ref.id).concat({ id: ref.id, ...r.data }); S.spDraft = null;
          } catch (err) { d.msg = '저장하지 못했습니다: ' + err.message; }
        }
      } else return;
      again();
    });
  }

  // ═══ 수업 시간 설정 (관리부) — 요일마다 수업 · 클리닉 칸을 여러 개 ═══
  function renderSet(body, list) {
    const ts = [...new Set(list.map((c) => c.teacherName))];
    const draft = {};
    const wkSort = (a, b) => WEEK.indexOf(a) - WEEK.indexOf(b);
    list.forEach((c) => {
      const has = Object.keys(c.times).length > 0;
      const base = has ? c.times : c.est;
      const days = [...new Set([...(c.sdays || c.days), ...Object.keys(c.times)])].sort(wkSort);
      draft[c.id] = { days: Object.fromEntries(days.map((d) => [d, (base[d] || []).map((x) => ({ ...x }))])), est: !has && Object.keys(c.est).length > 0 };
    });
    const segHtml = (id, d, g, j) => `<span class="sg ${g.k === '클리닉' ? 'cl' : ''}"><select data-f="k" data-d="${d}" data-j="${j}"><option ${g.k === '수업' ? 'selected' : ''}>수업</option><option ${g.k === '클리닉' ? 'selected' : ''}>클리닉</option></select><input type="time" data-f="s" data-d="${d}" data-j="${j}" value="${esc(g.s)}">~<input type="time" data-f="e" data-d="${d}" data-j="${j}" value="${esc(g.e)}"><button class="del" data-del="${d}" data-j="${j}" title="이 칸 지우기">×</button></span>`;
    const daysHtml = (id) => {
      const dr = draft[id]; const ds = Object.keys(dr.days).sort(wkSort);
      const rest = WEEK.filter((d) => !ds.includes(d));
      return (dr.est ? '<div style="font-size:11px;color:#B7791F;margin-bottom:2px;">예전 선생님 시간표로 추정한 값 — 저장해야 확정됩니다</div>' : '') +
        ds.map((d) => `<div class="sd"><b>${d}</b>${dr.days[d].map((g, j) => segHtml(id, d, g, j)).join('')}<button class="btn sm" data-add="${d}">+ 칸</button>${dr.days[d].length ? '' : '<span style="color:var(--mut);font-size:11px;">수업 없음</span>'}</div>`).join('') +
        (rest.length ? `<div style="margin-top:3px;"><select data-addday style="font-size:11px;"><option value="">+ 요일 추가</option>${rest.map((d) => `<option>${d}</option>`).join('')}</select></div>` : '');
    };
    body.innerHTML = `<div class="note" style="margin-bottom:8px;">반 목록은 학생 명단(관 · 담당 선생님 · 반 · 등원 요일)에서 자동으로 만들어집니다. 요일마다 수업 · 클리닉 칸을 넣고 저장하세요. 칸이 없는 요일은 시간표에 나오지 않습니다.</div>` +
      ts.map((t) => {
        const cs = list.filter((c) => c.teacherName === t);
        const canFill = cs.some((c) => !Object.keys(c.times).length && Object.keys(c.est).length);
        return `<div class="sec"><h4 style="--c:${S.colors[t]}"><i></i>${esc(t)} <small>${esc([...new Set(cs.map((c) => c.branch))].join(' · '))}</small>${canFill ? `<button class="btn sm" data-fill="${esc(t)}" style="margin-left:8px;">시간 안 정한 반을 예전 시간표(수업 · 클리닉)로 한 번에 저장</button>` : ''}</h4>
          <div class="gwrap"><table class="tb" style="min-width:1000px"><tr><th class="l" style="width:140px">반</th><th style="width:56px">관</th><th style="width:44px">인원</th><th style="width:58px">정원</th><th class="l">요일별 수업 · 클리닉</th><th class="l" style="width:170px">상담 메모</th><th style="width:44px">숨김</th><th style="width:90px"></th></tr>
          ${cs.map((c) => `<tr data-id="${esc(c.id)}"><td class="l"><b>${esc(c.cls)}</b><br><small style="color:var(--mut)">학생 등원 ${esc((c.sdays || []).join('') || '-')}</small>${c.orphan ? '<br><small style="color:#D64545">학생 없음</small>' : ''}</td><td>${esc(c.branch)}</td><td>${c.students.length}</td><td><input class="capi" data-cap type="number" min="0" max="99" value="${c.cap || ''}" placeholder="미정" style="font:inherit;width:50px;border:1px solid var(--ln2);border-radius:4px;padding:2px 4px;text-align:right"></td>
            <td class="l" data-days>${daysHtml(c.id)}</td><td class="l"><textarea data-note maxlength="300" rows="2" placeholder="상담 때 안내할 내용" style="font:inherit;font-size:11.5px;width:100%;border:1px solid var(--ln2);border-radius:4px;padding:3px 5px;resize:vertical">${esc(c.note)}</textarea></td>
            <td><input type="checkbox" data-hide ${c.hidden ? 'checked' : ''}></td>
            <td><button class="btn sm pri" data-save>저장</button><div class="msg" style="font-size:11px;color:var(--mut)"></div></td></tr>`).join('')}
          </table></div></div>`;
      }).join('');
    const collect = (id) => {
      const out = {}; let bad = '';
      Object.entries(draft[id].days).forEach(([d, segs]) => {
        const ok = [];
        segs.forEach((g) => { if (!g.s && !g.e) return; if (toMin(g.s) == null || toMin(g.e) == null || toMin(g.e) <= toMin(g.s)) { bad = d; return; } ok.push({ s: g.s, e: g.e, k: g.k === '클리닉' ? '클리닉' : '수업' }); });
        ok.sort((a, b) => toMin(a.s) - toMin(b.s));
        for (let i = 1; i < ok.length; i++) if (toMin(ok[i].s) < toMin(ok[i - 1].e)) bad = d;
        if (ok.length) out[d] = ok;
      });
      return { times: out, bad };
    };
    async function saveOne(c, times, hidden, ex) {
      const cap = ex ? ex.cap : (c.cap || null), note = ex ? ex.note : (c.note || '');
      await setDoc(doc(db, 'classTimes', c.id), { branch: c.branch, teacherUid: c.teacherUid, teacherName: c.teacherName, classGroup: c.cls, times, hidden: !!hidden, cap, note, updatedAt: serverTimestamp(), updatedBy: me.name });
      S.times[c.id] = { id: c.id, branch: c.branch, teacherUid: c.teacherUid, teacherName: c.teacherName, classGroup: c.cls, times, hidden: !!hidden, cap, note };
    }
    body.querySelectorAll('tr[data-id]').forEach((tr) => {
      const id = tr.dataset.id, msg = tr.querySelector('.msg'), td = tr.querySelector('td[data-days]');
      const redraw = () => { td.innerHTML = daysHtml(id); };
      const dirty = () => { draft[id].est = false; msg.style.color = '#B7791F'; msg.textContent = '저장 안 됨'; };
      td.addEventListener('input', (e) => { const x = e.target; if (!x.dataset.f) return; const g = draft[id].days[x.dataset.d][+x.dataset.j]; g[x.dataset.f] = x.value; if (x.dataset.f === 'k') x.closest('.sg').classList.toggle('cl', x.value === '클리닉'); dirty(); });
      td.addEventListener('change', (e) => { const x = e.target; if (x.matches('[data-addday]') && x.value) { draft[id].days[x.value] = [{ s: '', e: '', k: '수업' }]; redraw(); dirty(); } });
      td.addEventListener('click', (e) => {
        const a = e.target.closest('[data-add]'), dl = e.target.closest('[data-del]');
        if (a) { const segs = draft[id].days[a.dataset.add]; const last = segs[segs.length - 1]; const st = last && toMin(last.e) != null ? last.e : ''; segs.push({ s: st, e: st ? fromMin(Math.min(toMin(st) + 60, 23 * 60 + 59)) : '', k: segs.some((g) => g.k === '수업') ? '클리닉' : '수업' }); redraw(); dirty(); }
        if (dl) { draft[id].days[dl.dataset.del].splice(+dl.dataset.j, 1); redraw(); dirty(); }
      });
      tr.querySelector('[data-hide]').onchange = dirty;
      tr.querySelector('[data-cap]').oninput = () => { msg.style.color = '#B7791F'; msg.textContent = '저장 안 됨'; };
      tr.querySelector('[data-note]').oninput = () => { msg.style.color = '#B7791F'; msg.textContent = '저장 안 됨'; };
      tr.querySelector('[data-save]').onclick = async () => {
        const c = S.classes.find((x) => x.id === id); if (!c) return;
        const { times, bad } = collect(id);
        if (bad) { msg.style.color = '#D64545'; msg.textContent = `${bad}요일 시간을 확인해 주세요 (끝이 시작보다 늦어야 하고, 칸끼리 겹치면 안 됩니다).`; return; }
        const cv = tr.querySelector('[data-cap]').value.trim();
        const ex = { cap: cv === '' ? null : Math.max(0, Math.min(99, parseInt(cv, 10) || 0)) || null, note: tr.querySelector('[data-note]').value.trim().slice(0, 300) };
        try { await saveOne(c, times, tr.querySelector('[data-hide]').checked, ex); buildClasses(); msg.style.color = '#2E9E5B'; msg.textContent = '저장했습니다.'; }
        catch (e) { msg.style.color = '#D64545'; msg.textContent = '저장 실패: ' + e.message; }
      };
    });
    body.querySelectorAll('[data-fill]').forEach((b) => b.onclick = async () => {
      const cs = list.filter((c) => c.teacherName === b.dataset.fill && !Object.keys(c.times).length && Object.keys(c.est).length);
      if (!confirm(`${b.dataset.fill} — 시간을 아직 안 정한 ${cs.length}개 반을 예전 시간표(수업 · 클리닉)대로 저장할까요?\n${cs.map((c) => c.cls).join(', ')}`)) return;
      b.disabled = true; let n = 0;
      for (const c of cs) { try { await saveOne(c, c.est, c.hidden); n++; } catch (e) { console.warn('[시간 저장]', c.cls, e.message); } }
      buildClasses(); render();
      alert(`${n}개 반을 저장했습니다.`);
    });
  }

  await loadBase();
  await loadWeekData();
  render();
  let rzT = 0, rzW = el.clientWidth;
  window.addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(() => { if (!el.isConnected || el.clientWidth === rzW || !el.clientWidth) return; rzW = el.clientWidth; if (S.view !== 'set' && S.view !== 'special' && !document.querySelector('.ctt-ov')) render(); }, 200); });
  return { reload: async () => { S.noRules = []; await loadBase(); await loadWeekData(); render(); },
    // 상담 전화 화면(call-desk.html)에서 씀 (2026.12.22): 관 · 학년 골라 보여 주기 · 반 목록
    show: (o = {}) => { if (o.view) S.view = o.view; if (o.branch !== undefined) S.branch = o.branch; if (o.grade !== undefined) S.infoGrade = o.grade; if (o.q !== undefined) S.infoQ = o.q; render(); },
    classes: () => S.classes.filter((c) => !c.tutoring && !c.hidden).map((c) => ({ branch: c.branch, cls: c.cls, grade: c.grade, teacherName: c.teacherName, count: c.students.length, cap: c.cap, note: c.note, time: weekTimeRows(c).map((r) => r.days + ' ' + r.txt.replace(/<[^>]+>/g, '') + (r.est ? ' (추정)' : '')).join(' / '), prog: (() => { const p = progOf(c)[0]; return p ? [p.textbook, p.curprogress].filter(Boolean).join(' · ') : ''; })() })),
  };
}
