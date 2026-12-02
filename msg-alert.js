/* ═══════════════════════════════════════════════════════════
   미등원 · 지각 알림 (관리자 「학생 출결」 · 선생님 「미등원 · 지각 알림」 공용)
   - 오늘 수업 학생 목록과 등원 기록은 서버 함수 msgAlertToday 에서 받아옴
     (관리부: 고른 관 전체 / 선생님: 담당 학생만)
   - 보내기는 서버 함수 msgAlert
       미등원 알림 → 학부모 · 학생 (고른 대로)
       지각 알림   → 학부모 (등원 기록이 있는 학생만)
       문자 쓰기   → 직접 쓴 글을 문자로 (앱 알림 켠 학부모는 앱 알림)
   - 같은 날 같은 알림은 한 번만 — 다시 보낼 때는 확인 후 보냄
   - 평촌관 · 산본관은 항상 따로
   사용: <div id="상자아이디"></div> 를 두고 maInit('상자아이디') 호출
   ═══════════════════════════════════════════════════════════ */
import { getApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-functions.js";

const fn = (name) => httpsCallable(getFunctions(getApp(), 'asia-northeast3'), name, { timeout: 120000 });
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BR_COLOR = { '평촌관': '#5B3FA6', '산본관': '#C99A0A' };
const CH_NAME = { app: '앱 알림', kakao: '카톡', sms: '문자', lms: '문자', none: '없음' };
const KIND_NAME = { absent: '미등원', late: '지각', free: '문자' };

// 미리보기용 문구 (서버 messaging.js 의 TPL 과 같은 글)
const TPL = {
  absent: '#{학생} 학생이 #{날짜} #{수업} 수업에 아직 등원하지 않았습니다.\n\n사정이 있으시면 학원으로 연락 부탁드립니다.',
  absentStu: '#{학생} 학생, #{날짜} #{수업} 수업에 아직 등원하지 않았어요.\n\n지금 어디인지 학원으로 연락 주세요.',
  late: '#{학생} 학생이 #{날짜} #{수업} 수업에 늦게 등원했습니다.\n등원 시간: #{시간}',
};
const fill = (t, v) => t.replace(/#\{([^}]+)\}/g, (m, k) => (v[k] != null && String(v[k]).trim() !== '' ? String(v[k]) : '-'));

const st = {
  box: null, data: null, branch: '', cls: '', toParent: true, toStudent: true,
  timer: null, loading: false, sel: new Set(),
};

function ensureStyle() {
  if (document.getElementById('ma-style')) return;
  const s = document.createElement('style'); s.id = 'ma-style';
  s.textContent = `
  .ma-wrap{font-size:13px;color:var(--off-white,#1E1838);}
  .ma-head{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px;}
  .ma-head h3{margin:0;flex:1;min-width:200px;font-size:16px;}
  .ma-tab{padding:6px 12px;border:1px solid rgba(30,24,56,0.15);border-radius:6px;background:#fff;font:inherit;font-size:13px;font-weight:700;cursor:pointer;}
  .ma-tab.on{border-width:2px;}
  .ma-sel{padding:6px 10px;border:1px solid rgba(30,24,56,0.15);border-radius:6px;background:#fff;font:inherit;font-size:13px;color:inherit;}
  .ma-btn{padding:5px 10px;border:1px solid rgba(30,24,56,0.15);border-radius:6px;background:#fff;font:inherit;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;color:inherit;}
  .ma-btn:disabled{opacity:.45;cursor:default;}
  .ma-btn.red{background:#D64545;border-color:#D64545;color:#fff;}
  .ma-btn.org{background:#E08A1E;border-color:#E08A1E;color:#fff;}
  .ma-btn.pur{background:#5B3FA6;border-color:#5B3FA6;color:#fff;}
  .ma-sum{display:flex;flex-wrap:wrap;gap:14px;padding:9px 12px;background:rgba(30,24,56,0.03);border-radius:8px;margin-bottom:10px;}
  .ma-sum b{font-size:14px;}
  .ma-cls{font-size:12px;font-weight:800;color:#5B3FA6;margin:12px 0 4px;padding-left:2px;}
  .ma-row{display:grid;grid-template-columns:24px 120px 118px 1fr auto;gap:8px;align-items:center;padding:6px 4px;border-bottom:1px solid rgba(30,24,56,0.06);}
  .ma-row.miss{background:rgba(214,69,69,0.05);}
  .ma-badge{display:inline-block;padding:2px 8px;border-radius:4px;font-size:11.5px;font-weight:800;}
  .ma-sent{font-size:11.5px;color:var(--muted,#6B6880);line-height:1.5;}
  .ma-acts{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;}
  .ma-note{font-size:12px;color:var(--muted,#6B6880);line-height:1.6;margin-top:8px;}
  .ma-modal-bg{position:fixed;inset:0;background:rgba(20,16,40,0.45);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;}
  .ma-modal{background:#fff;border-radius:10px;max-width:440px;width:100%;padding:18px;color:#1E1838;font-size:13px;box-shadow:0 10px 40px rgba(0,0,0,.2);}
  .ma-modal h4{margin:0 0 10px;font-size:15px;}
  .ma-modal pre{white-space:pre-wrap;font-family:inherit;background:rgba(30,24,56,0.04);border-radius:8px;padding:10px;margin:8px 0;font-size:12.5px;max-height:200px;overflow:auto;}
  .ma-modal textarea{width:100%;box-sizing:border-box;min-height:110px;padding:9px;border:1px solid rgba(30,24,56,0.2);border-radius:8px;font:inherit;font-size:13px;resize:vertical;}
  @media (max-width:720px){.ma-row{grid-template-columns:22px 1fr auto;}.ma-row .ma-st,.ma-row .ma-sent{grid-column:2 / 4;}}
  `;
  document.head.appendChild(s);
}

function kstTimeStr(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul', hour12: false });
}

window.maInit = async function (boxId) {
  ensureStyle();
  st.box = document.getElementById(boxId);
  if (!st.box) return;
  if (!st.box.dataset.maReady) {
    st.box.dataset.maReady = '1';
    st.box.innerHTML = '<div class="ma-wrap"><div style="color:var(--muted);padding:8px 0;">오늘 수업 학생을 불러오는 중…</div></div>';
  }
  await maLoad();
  // 화면이 열려 있는 동안 1분마다 새로고침 (등원 기록 반영)
  if (st.timer) clearInterval(st.timer);
  st.timer = setInterval(() => { if (st.box && st.box.offsetParent !== null && !document.querySelector('.ma-modal-bg')) maLoad(true); }, 60000);
};

async function maLoad(quiet) {
  if (st.loading) return;
  st.loading = true;
  try {
    const r = await fn('msgAlertToday')({});
    st.data = r.data;
    const brs = [...new Set(st.data.students.map((x) => x.branch).filter(Boolean))].sort();
    if (!st.branch || !brs.includes(st.branch)) st.branch = brs.includes('평촌관') ? '평촌관' : (brs[0] || '평촌관');
    render();
  } catch (e) {
    if (!quiet) st.box.innerHTML = `<div class="ma-wrap"><div style="color:#D64545;">불러오지 못했습니다: ${esc(e.message)}${String(e.code || '').includes('not-found') ? ' — 서버 기능이 아직 안 올라갔어요. 미등원알림_배포.bat 을 먼저 실행해 주세요.' : ''}</div></div>`;
  }
  st.loading = false;
}
window.maReload = () => maLoad();
window.maSetBranch = (b) => { st.branch = b; st.cls = ''; st.sel.clear(); render(); };
window.maSetCls = (c) => { st.cls = c; render(); };
window.maSetTo = (who, on) => { if (who === 'parent') st.toParent = on; else st.toStudent = on; };
window.maToggleSel = (id, on) => { if (on) st.sel.add(id); else st.sel.delete(id); updateBulk(); };

function stateOf(x) {
  if (x.absence) return 'abs';
  if (x.in) return x.out ? 'out' : 'in';
  return 'miss';
}
function badge(x) {
  const s = stateOf(x);
  if (s === 'abs') return `<span class="ma-badge" style="background:rgba(224,138,30,0.14);color:#B86A0E;" title="${esc(x.absence)}">결석 사유서</span>`;
  if (s === 'in') return `<span class="ma-badge" style="background:rgba(46,158,91,0.12);color:#2E9E5B;">등원 ${esc(x.in)}</span>`;
  if (s === 'out') return `<span class="ma-badge" style="background:rgba(30,24,56,0.07);color:#6B6880;">하원 ${esc(x.out)}</span>`;
  return `<span class="ma-badge" style="background:rgba(214,69,69,0.12);color:#D64545;">미등원</span>`;
}
function sentLines(x) {
  if (!x.sent.length) return '';
  const g = {};
  x.sent.forEach((m) => { const k = m.kind; (g[k] = g[k] || []).push(m); });
  return Object.entries(g).map(([k, arr]) => {
    const t = arr.map((m) => `${m.who === 'student' ? '학생' : '학부모'}${m.ok ? '' : '(실패)'} ${kstTimeStr(m.at)}`).join(' · ');
    return `<div><b style="color:${k === 'absent' ? '#D64545' : k === 'late' ? '#B86A0E' : '#5B3FA6'};">${KIND_NAME[k] || k} 보냄</b> ${esc(t)}</div>`;
  }).join('');
}
const hasSent = (x, kind, who) => x.sent.some((m) => m.kind === kind && m.ok && (!who || m.who === who));

function render() {
  const d = st.data; if (!d) return;
  const all = d.students.filter((x) => x.branch === st.branch);
  const classes = [...new Set(all.map((x) => x.classGroup || '반 미배정'))].sort((a, b) => a.localeCompare(b, 'ko'));
  if (st.cls && !classes.includes(st.cls)) st.cls = '';
  const list = all.filter((x) => !st.cls || (x.classGroup || '반 미배정') === st.cls)
    .sort((a, b) => (a.classGroup || '').localeCompare(b.classGroup || '', 'ko') || (a.name || '').localeCompare(b.name || '', 'ko'));
  const brs = [...new Set(d.students.map((x) => x.branch).filter(Boolean))].sort();
  const cnt = { miss: 0, in: 0, out: 0, abs: 0, alerted: 0 };
  all.forEach((x) => { cnt[stateOf(x)]++; if (hasSent(x, 'absent')) cnt.alerted++; });

  const byCls = {};
  list.forEach((x) => { const c = x.classGroup || '반 미배정'; (byCls[c] = byCls[c] || []).push(x); });

  st.box.innerHTML = `<div class="ma-wrap">
    <div class="ma-head">
      <h3>🚨 미등원 · 지각 알림 <span style="font-size:12px;font-weight:500;color:var(--muted);">${esc(d.today.slice(5).replace('-', '월 '))}일(${esc(d.dow)}) 오늘 수업 학생</span></h3>
      ${brs.length > 1 || d.role === 'admin' ? ['평촌관', '산본관'].filter((b) => d.role === 'admin' || brs.includes(b)).map((b) => `<button type="button" class="ma-tab${st.branch === b ? ' on' : ''}" style="color:${BR_COLOR[b]};${st.branch === b ? 'border-color:' + BR_COLOR[b] + ';' : ''}" onclick="maSetBranch('${b}')">${b}</button>`).join('') : `<b style="color:${BR_COLOR[st.branch] || '#5B3FA6'};">${esc(st.branch)}</b>`}
      <select class="ma-sel" onchange="maSetCls(this.value)"><option value="">반 전체</option>${classes.map((c) => `<option value="${esc(c)}" ${st.cls === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <button type="button" class="ma-btn" onclick="maReload()">↻ 새로고침</button>
    </div>
    ${d.ready ? '' : '<div style="padding:8px 12px;border-radius:8px;background:rgba(214,69,69,0.08);color:#D64545;font-weight:700;margin-bottom:10px;">카톡·문자 연동 설정 전이에요 — 앱 알림을 켠 학부모님께만 보낼 수 있어요.</div>'}
    <div class="ma-sum">
      <span>오늘 수업 <b>${all.length}</b>명</span>
      <span style="color:#2E9E5B;">등원 <b>${cnt.in + cnt.out}</b></span>
      <span style="color:#D64545;">미등원 <b>${cnt.miss}</b></span>
      <span style="color:#B86A0E;">결석 사유서 <b>${cnt.abs}</b></span>
      <span style="color:var(--muted);">미등원 알림 보냄 <b>${cnt.alerted}</b></span>
      <span style="flex:1;"></span>
      <span>받는 사람
        <label style="margin-left:6px;cursor:pointer;"><input type="checkbox" ${st.toParent ? 'checked' : ''} onchange="maSetTo('parent',this.checked)"> 학부모</label>
        <label style="margin-left:6px;cursor:pointer;"><input type="checkbox" ${st.toStudent ? 'checked' : ''} onchange="maSetTo('student',this.checked)"> 학생</label>
      </span>
    </div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:4px;">
      <button type="button" class="ma-btn" onclick="maSelMissing()">미등원 학생 모두 체크</button>
      <button type="button" class="ma-btn red" id="maBulkBtn" onclick="maBulk()" disabled>체크한 학생에게 미등원 알림</button>
    </div>
    ${list.length ? Object.entries(byCls).map(([c, arr]) => `<div class="ma-cls">${esc(c)} <span style="color:var(--muted);font-weight:500;">(${arr.length}명${arr[0].teacherName && d.role === 'admin' ? ' · ' + esc(arr[0].teacherName) + 'T' : ''})</span></div>
      ${arr.map((x) => {
        const s = stateOf(x);
        const chP = CH_NAME[x.parentCh] || '-', chS = CH_NAME[x.studentCh] || '-';
        return `<div class="ma-row${s === 'miss' ? ' miss' : ''}">
          <input type="checkbox" ${s === 'miss' ? '' : 'disabled'} ${st.sel.has(x.id) ? 'checked' : ''} onchange="maToggleSel('${x.id}',this.checked)">
          <div><b>${esc(x.name)}</b> <small style="color:var(--muted);">${esc(x.grade)}</small>${x.scheduled ? '' : '<div style="font-size:11px;color:var(--muted);">오늘 수업 외 등원</div>'}</div>
          <div class="ma-st">${badge(x)}</div>
          <div class="ma-sent">${sentLines(x) || `<span title="학부모 받는 방법 / 학생 받는 방법">학부모 ${chP} · 학생 ${chS}</span>`}</div>
          <div class="ma-acts">
            ${s === 'miss' ? `<button type="button" class="ma-btn red" onclick="maOpen('${x.id}','absent')">${hasSent(x, 'absent') ? '미등원 다시' : '미등원 알림'}</button>` : ''}
            ${s === 'in' || s === 'out' ? `<button type="button" class="ma-btn org" onclick="maOpen('${x.id}','late')">${hasSent(x, 'late') ? '지각 다시' : '지각 알림'}</button>` : ''}
            <button type="button" class="ma-btn" onclick="maOpen('${x.id}','free')">문자 쓰기</button>
          </div>
        </div>`;
      }).join('')}`).join('') : `<div style="color:var(--muted);padding:12px 0;">${esc(st.branch)} 오늘 수업 학생이 없습니다.</div>`}
    <div class="ma-note">
      · 미등원 알림은 학부모·학생 모두에게, 지각 알림은 학부모에게만 가요. 학부모님이 학원 앱 알림을 켜 두셨으면 앱 알림(무료), 아니면 카톡(안 되면 문자)으로 가요.<br>
      · 같은 날 같은 알림은 한 번만 가요. 다시 보내면 한 번 더 확인해요. 등원 기록은 1분마다 자동으로 새로고침돼요.
    </div>
  </div>`;
  updateBulk();
}

function updateBulk() {
  const b = document.getElementById('maBulkBtn'); if (!b) return;
  const n = [...st.sel].filter((id) => { const x = st.data.students.find((y) => y.id === id); return x && x.branch === st.branch && stateOf(x) === 'miss'; }).length;
  b.disabled = !n; b.textContent = n ? `체크한 ${n}명에게 미등원 알림` : '체크한 학생에게 미등원 알림';
}
window.maSelMissing = function () {
  st.data.students.filter((x) => x.branch === st.branch && (!st.cls || (x.classGroup || '반 미배정') === st.cls) && stateOf(x) === 'miss' && !hasSent(x, 'absent')).forEach((x) => st.sel.add(x.id));
  render();
};

function varsOf(x) {
  const d = st.data;
  return { 학생: x.name, 날짜: `${Number(d.today.slice(5, 7))}월 ${Number(d.today.slice(8))}일(${d.dow})`, 수업: x.classGroup || '오늘', 시간: x.in || '' };
}

function modal(html) {
  const bg = document.createElement('div'); bg.className = 'ma-modal-bg';
  bg.innerHTML = `<div class="ma-modal">${html}</div>`;
  bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
  document.body.appendChild(bg);
  return bg;
}

window.maOpen = function (id, kind) {
  const x = st.data.students.find((y) => y.id === id); if (!x) return;
  const v = varsOf(x);
  const again = kind !== 'free' && hasSent(x, kind);
  let html = `<h4>${esc(x.name)} <small style="color:var(--muted);font-weight:500;">${esc(x.branch)} · ${esc(x.classGroup || '')}</small> — ${KIND_NAME[kind]} ${kind === 'free' ? '보내기' : '알림'}</h4>`;
  if (kind === 'absent') {
    html += `<label style="display:block;cursor:pointer;margin:4px 0;"><input type="checkbox" id="maToP" ${st.toParent ? 'checked' : ''} ${x.parentCh === 'none' ? 'disabled' : ''}> 학부모 <small style="color:var(--muted);">(${CH_NAME[x.parentCh]})</small></label>
      <pre>${esc(fill(TPL.absent, v))}</pre>
      <label style="display:block;cursor:pointer;margin:4px 0;"><input type="checkbox" id="maToS" ${st.toStudent ? 'checked' : ''} ${x.studentCh === 'none' ? 'disabled' : ''}> 학생 <small style="color:var(--muted);">(${CH_NAME[x.studentCh]}${x.studentCh === 'none' ? ' — 학생 번호 없음' : ''})</small></label>
      <pre>${esc(fill(TPL.absentStu, v))}</pre>`;
  } else if (kind === 'late') {
    html += `<div style="margin:4px 0;">학부모 <small style="color:var(--muted);">(${CH_NAME[x.parentCh]})</small></div><pre>${esc(fill(TPL.late, v))}</pre>`;
  } else {
    html += `<label style="cursor:pointer;margin-right:10px;"><input type="checkbox" id="maToP" checked ${x.parentCh === 'none' ? 'disabled' : ''}> 학부모</label>
      <label style="cursor:pointer;"><input type="checkbox" id="maToS" ${x.studentCh === 'none' ? 'disabled' : ''}> 학생</label>
      <div style="margin:8px 0 4px;color:var(--muted);font-size:12px;">맨 앞에 [송우찬수학학원 ${esc(x.branch)}]이 붙어서 문자로 가요. (앱 알림을 켠 학부모님은 앱 알림)</div>
      <textarea id="maText" maxlength="900" placeholder="보낼 내용을 적어 주세요."></textarea>`;
  }
  if (again) html += `<div style="color:#D64545;font-weight:700;margin-top:6px;">오늘 이미 보냈어요. 한 번 더 보낼까요?</div>`;
  html += `<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;">
    <button type="button" class="ma-btn" id="maCancel">취소</button>
    <button type="button" class="ma-btn ${kind === 'late' ? 'org' : kind === 'free' ? 'pur' : 'red'}" id="maGo">보내기</button></div>
    <div id="maOut" style="margin-top:8px;font-size:12.5px;"></div>`;
  const bg = modal(html);
  bg.querySelector('#maCancel').onclick = () => bg.remove();
  bg.querySelector('#maGo').onclick = async () => {
    const p = kind === 'late' ? true : !!(bg.querySelector('#maToP') || {}).checked;
    const s = kind === 'late' ? false : !!(bg.querySelector('#maToS') || {}).checked;
    const text = kind === 'free' ? (bg.querySelector('#maText').value || '').trim() : '';
    if (!p && !s) { alert('받는 사람을 골라 주세요.'); return; }
    if (kind === 'free' && !text) { alert('보낼 내용을 적어 주세요.'); return; }
    const go = bg.querySelector('#maGo'); go.disabled = true; go.textContent = '보내는 중…';
    const out = await send([{ studentId: x.id, kind, parent: p, student: s, text }], again);
    bg.querySelector('#maOut').innerHTML = out.html;
    go.textContent = '완료'; bg.querySelector('#maCancel').textContent = '닫기';
    if (out.allOk) setTimeout(() => bg.remove(), 1200);
    maLoad(true);
  };
};

window.maBulk = async function () {
  const ids = [...st.sel].filter((id) => { const x = st.data.students.find((y) => y.id === id); return x && x.branch === st.branch && stateOf(x) === 'miss'; });
  if (!ids.length) return;
  if (!st.toParent && !st.toStudent) { alert('위에서 받는 사람(학부모·학생)을 골라 주세요.'); return; }
  const names = ids.map((id) => st.data.students.find((y) => y.id === id).name);
  const again = ids.filter((id) => hasSent(st.data.students.find((y) => y.id === id), 'absent')).length;
  if (!confirm(`${st.branch} ${ids.length}명에게 미등원 알림을 보낼까요?\n받는 사람: ${[st.toParent && '학부모', st.toStudent && '학생'].filter(Boolean).join(' · ')}\n\n${names.join(', ')}${again ? `\n\n(이 중 ${again}명은 오늘 이미 보냈어요 — 다시 보내요)` : ''}`)) return;
  const b = document.getElementById('maBulkBtn'); b.disabled = true; b.textContent = '보내는 중…';
  const out = await send(ids.map((id) => ({ studentId: id, kind: 'absent', parent: st.toParent, student: st.toStudent })), true);
  st.sel.clear();
  await maLoad(true);
  const m = modal(`<h4>미등원 알림 결과</h4>${out.html}<div style="text-align:right;margin-top:10px;"><button type="button" class="ma-btn" onclick="this.closest('.ma-modal-bg').remove()">닫기</button></div>`);
  if (out.allOk) setTimeout(() => m.remove(), 2500);
};

async function send(items, force) {
  try {
    const r = await fn('msgAlert')({ items, force: !!force });
    const res = r.data.results || [];
    const nm = (id) => (st.data.students.find((y) => y.id === id) || {}).name || id;
    const ok = res.filter((x) => x.ok), bad = res.filter((x) => !x.ok);
    let html = ok.length ? `<div style="color:#2E9E5B;font-weight:700;">보냄 ${ok.length}건 — ${ok.map((x) => `${esc(nm(x.studentId))} ${x.who === 'student' ? '학생' : '학부모'}(${CH_NAME[x.channel] || x.channel})`).join(', ')}</div>` : '';
    if (bad.length) html += `<div style="color:#D64545;margin-top:4px;">못 보냄 ${bad.length}건 — ${bad.map((x) => `${esc(nm(x.studentId))}${x.who ? ' ' + (x.who === 'student' ? '학생' : '학부모') : ''}(${esc(x.why || '오류')})`).join(', ')}</div>`;
    return { html: html || '<div>보낸 건이 없습니다.</div>', allOk: !bad.length && ok.length > 0 };
  } catch (e) {
    return { html: `<div style="color:#D64545;">보내기 실패: ${esc(e.message)}</div>`, allOk: false };
  }
}
