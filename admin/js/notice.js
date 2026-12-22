'use strict';
/* ═══════════════════════════════════════════════════════════
   공지사항 (학부모 앱 발송)
   (admin.html에서 분리 — 원본 8945~9171줄. 모든 파일은 같은 전역 범위를 공유합니다)
   ═══════════════════════════════════════════════════════════ */
// ── 공지사항 (학부모 앱 발송) ──
let noticeAllSelected = true;
let noticeSelectedClassGroups = new Set();
let noticeSelectedStudentIds = new Set();
let noticeTabInited = false;
let noticeBranches = new Set();   // 관 전체 대상 (평촌관 / 산본관)
let noticeCategory = '일반';       // 일반 / 학원 일정 / 반 배정 / 휴원
// (2026.12.22) 받는 사람: 학부모 앱 · 학생 앱 · 선생님 화면 (예전 공지처럼 audience 가 없으면 학부모만)
function noticeAudience() {
  const on = (id) => { const el = document.getElementById(id); return !el || el.checked; };
  return [on('notice-aud-parent') ? 'parent' : '', on('notice-aud-student') ? 'student' : '', on('notice-aud-teacher') ? 'teacher' : ''].filter(Boolean);
}
const NOTICE_AUD_LABEL = { parent: '학부모', student: '학생', teacher: '선생님' };

window.initNoticeTab = async function() {
  if (!noticeTabInited) {
    noticeTabInited = true;
    loadNotices();
  }
  // 학생 로딩이 아직 안 됐으면 기다렸다가 반 목록 채우기
  if (!studentsCache.length) await loadStudents();
  renderNoticeClassOptions();
  renderNoticeStudentList();
};

// 전체 학부모 on/off. 켜면 반/학생 선택 영역 숨김, 끄면 반/학생 선택 가능.
function syncNoticeTargetUI() {
  document.getElementById('notice-all-btn').classList.toggle('active', noticeAllSelected);
  ['평촌관', '산본관'].forEach((b) => { const el = document.getElementById('notice-br-' + b); if (el) el.classList.toggle('active', noticeBranches.has(b)); });
  const pick = !noticeAllSelected && !noticeBranches.size; // 반/학생 직접 고르기
  document.getElementById('notice-class-wrap').style.display = pick ? 'block' : 'none';
  document.getElementById('notice-student-wrap').style.display = pick ? 'block' : 'none';
}
window.toggleNoticeAll = function() {
  noticeAllSelected = !noticeAllSelected;
  if (noticeAllSelected) noticeBranches.clear();
  syncNoticeTargetUI();
};
// 관 전체 (여러 관 동시 선택 가능)
window.toggleNoticeBranch = function(b) {
  if (noticeBranches.has(b)) noticeBranches.delete(b); else noticeBranches.add(b);
  if (noticeBranches.size) noticeAllSelected = false;
  syncNoticeTargetUI();
};
window.setNoticeCategory = function(c) {
  noticeCategory = c;
  document.querySelectorAll('#notice-cat-wrap [data-cat]').forEach((el) => el.classList.toggle('active', el.dataset.cat === c));
};

// (2026.12.17) 사진 순서 지정 — 고른 사진을 목록에 쌓고, 화살표·끌어놓기로 순서를 바꾸고, 빼기 가능
//   올린 순서 그대로 학부모 앱에 보임. 사진을 다시 고르면 기존 목록 뒤에 이어 붙음
let noticeFiles = [];
let noticeDragIdx = -1;
function renderNoticeImages() {
  const preview = document.getElementById('notice-image-preview');
  if (!preview) return;
  const n = noticeFiles.length;
  const btn = 'width:22px;height:22px;padding:0;border:1px solid rgba(30,24,56,0.15);border-radius:6px;background:#fff;font-size:12px;line-height:20px;cursor:pointer;color:#1E1838;';
  preview.innerHTML = noticeFiles.map((f, i) => `
    <div draggable="true" data-i="${i}" ondragstart="noticeImgDragStart(${i})" ondragover="event.preventDefault()" ondrop="noticeImgDrop(${i})"
      style="width:84px;border:1px solid rgba(30,24,56,0.12);border-radius:10px;padding:5px;background:#fff;cursor:grab;text-align:center;">
      <div style="position:relative;">
        <img src="${f._url}" draggable="false" onclick="openNoticeImg(this.src)" title="크게 보기" style="width:72px;height:72px;object-fit:cover;border-radius:7px;display:block;margin:0 auto;cursor:zoom-in;">
        <span style="position:absolute;left:3px;top:3px;min-width:18px;height:18px;border-radius:9px;background:#5B3FA6;color:#fff;font-size:11px;font-weight:700;line-height:18px;">${i + 1}</span>
      </div>
      <div style="display:flex;justify-content:center;gap:4px;margin-top:5px;">
        <button type="button" style="${btn}" onclick="moveNoticeImg(${i},-1)" ${i === 0 ? 'disabled' : ''} title="앞으로">◀</button>
        <button type="button" style="${btn}" onclick="moveNoticeImg(${i},1)" ${i === n - 1 ? 'disabled' : ''} title="뒤로">▶</button>
        <button type="button" style="${btn}color:#C0392B;" onclick="removeNoticeImg(${i})" title="빼기">✕</button>
      </div>
    </div>`).join('') + (n ? `<div style="width:100%;font-size:11.5px;color:var(--muted);">번호 순서대로 학부모 앱에 보입니다. 화살표를 누르거나 사진을 끌어서 순서를 바꿀 수 있어요. 사진을 더 고르면 뒤에 이어 붙어요.</div>` : '');
}
window.moveNoticeImg = function(i, d) {
  const j = i + d; if (j < 0 || j >= noticeFiles.length) return;
  [noticeFiles[i], noticeFiles[j]] = [noticeFiles[j], noticeFiles[i]];
  renderNoticeImages();
};
window.removeNoticeImg = function(i) {
  const f = noticeFiles.splice(i, 1)[0];
  if (f && f._url) URL.revokeObjectURL(f._url);
  renderNoticeImages();
};
window.noticeImgDragStart = function(i) { noticeDragIdx = i; };
window.noticeImgDrop = function(i) {
  if (noticeDragIdx < 0 || noticeDragIdx === i) return;
  const f = noticeFiles.splice(noticeDragIdx, 1)[0];
  noticeFiles.splice(i, 0, f);
  noticeDragIdx = -1;
  renderNoticeImages();
};
// (2026.12.17) 첨부 사진 크게 보기 — 사진을 누르면 화면 가운데 크게, 바깥·닫기·Esc로 닫힘
window.openNoticeImg = function(src) {
  if (!src) return;
  let ov = document.getElementById('notice-img-viewer');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'notice-img-viewer';
    ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(20,16,36,0.82);display:none;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;';
    ov.innerHTML = '<img style="max-width:100%;max-height:100%;object-fit:contain;border-radius:8px;box-shadow:0 10px 40px rgba(0,0,0,0.4);background:#fff;">'
      + '<button type="button" style="position:absolute;top:14px;right:16px;padding:7px 14px;border:none;border-radius:8px;background:#fff;color:#1E1838;font-size:13px;font-weight:700;font-family:inherit;cursor:pointer;">닫기</button>';
    ov.addEventListener('click', (e) => { if (e.target.tagName !== 'IMG') ov.style.display = 'none'; });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') ov.style.display = 'none'; });
    document.body.appendChild(ov);
  }
  ov.querySelector('img').src = src;
  ov.style.display = 'flex';
};
function clearNoticeImages() {
  noticeFiles.forEach((f) => { if (f._url) URL.revokeObjectURL(f._url); });
  noticeFiles = [];
  renderNoticeImages();
}

document.addEventListener('DOMContentLoaded', () => {
  const imgInput = document.getElementById('notice-images');
  if (imgInput) {
    imgInput.addEventListener('change', () => {
      [...imgInput.files].forEach((file) => { file._url = URL.createObjectURL(file); noticeFiles.push(file); });
      imgInput.value = '';   // 같은 사진을 다시 고를 수 있게 비움 — 실제 목록은 noticeFiles
      renderNoticeImages();
    });
  }
});

function renderNoticeClassOptions() {
  const el = document.getElementById('notice-class-list');
  const groups = [...new Set(studentsCache.map(s => s.classGroup).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ko'));
  if (!groups.length) {
    el.innerHTML = '<div style="color:var(--muted);font-size:13px;">등록된 반이 없습니다.</div>';
    return;
  }
  el.innerHTML = groups.map(g => `
    <button type="button" class="notice-target-btn${noticeSelectedClassGroups.has(g) ? ' active' : ''}" onclick="toggleNoticeClass('${g.replace(/'/g,"\\'")}')">${g}</button>
  `).join('');
  document.getElementById('notice-selected-class-count').textContent = noticeSelectedClassGroups.size;
}

window.toggleNoticeClass = function(g) {
  if (noticeSelectedClassGroups.has(g)) noticeSelectedClassGroups.delete(g);
  else noticeSelectedClassGroups.add(g);
  renderNoticeClassOptions();
};

window.renderNoticeStudentList = function() {
  const el = document.getElementById('notice-student-list');
  const q = (document.getElementById('notice-student-search')?.value || '').trim().toLowerCase();
  const list = studentsCache
    .filter(s => !q || s.name.toLowerCase().includes(q))
    .sort((a,b) => a.name.localeCompare(b.name, 'ko'));

  if (!list.length) {
    el.innerHTML = '<div style="color:var(--muted);font-size:13px;padding:10px;">검색 결과가 없습니다.</div>';
    return;
  }

  el.innerHTML = list.map(s => `
    <div class="student-item" style="cursor:pointer;margin-bottom:6px;${noticeSelectedStudentIds.has(s.id) ? 'border-color:var(--gold);background:rgba(245,197,24,0.08);' : ''}" onclick="toggleNoticeStudent('${s.id}')">
      <div class="student-name">${noticeSelectedStudentIds.has(s.id) ? '' : ''}${s.name}</div>
      <span class="student-meta">${s.grade || ''} · ${s.branch || ''}</span>
      <span class="student-meta" style="font-size:11px;">${s.classGroup || '반 미배정'}</span>
    </div>`).join('');
};

window.toggleNoticeStudent = function(uid) {
  if (noticeSelectedStudentIds.has(uid)) noticeSelectedStudentIds.delete(uid);
  else noticeSelectedStudentIds.add(uid);
  document.getElementById('notice-selected-count').textContent = noticeSelectedStudentIds.size;
  renderNoticeStudentList();
};

// 미리보기 열기: 유효성 검사 후 학부모 앱에 보일 모습 그대로 보여줌
window.showNoticePreview = function() {
  const title = document.getElementById('notice-title').value.trim();
  const body = document.getElementById('notice-body').value.trim();

  const hasImg = !!noticeFiles.length;
  if (!title || (!body && !hasImg)) { showMsg('notice-msg', '제목과 내용(또는 안내문 사진)을 입력해주세요.','error'); return; }
  if (!noticeAllSelected && !noticeBranches.size && !noticeSelectedClassGroups.size && !noticeSelectedStudentIds.size) {
    showMsg('notice-msg','전체 학부모를 선택하거나, 반/학생을 한 개 이상 선택해주세요.','error');
    return;
  }
  if (!noticeAudience().length) { showMsg('notice-msg', '받는 사람(학부모 앱 · 학생 앱 · 선생님 화면)을 하나 이상 골라 주세요.', 'error'); return; }
  document.getElementById('notice-msg').style.display = 'none';

  // 대상 요약 문구
  let targetSummary = '';
  if (noticeAllSelected) {
    targetSummary = '전체 학부모에게 발송됩니다.';
  } else if (noticeBranches.size) {
    targetSummary = `${[...noticeBranches].join(' · ')} 전체 학부모에게 발송됩니다.`;
  } else {
    const parts = [];
    if (noticeSelectedClassGroups.size) parts.push(`반: ${[...noticeSelectedClassGroups].join(', ')}`);
    if (noticeSelectedStudentIds.size) {
      const names = [...noticeSelectedStudentIds].map(id => studentsCache.find(s => s.id === id)?.name).filter(Boolean);
      parts.push(`학생: ${names.join(', ')}`);
    }
    targetSummary = parts.join(' · ') + ' 학부모에게 발송됩니다.';
  }
  const audNow = noticeAudience(), pushNow = !!document.getElementById('notice-push-now')?.checked;
  targetSummary = targetSummary.replace(/ 학부모에게 발송됩니다\.$/, ' 대상입니다.').replace(/^전체 학부모에게 발송됩니다\.$/, '전체 대상입니다.')
    + ` 받는 사람: ${audNow.map((a) => NOTICE_AUD_LABEL[a]).join(' · ')}.`
    + (audNow.includes('parent') || audNow.includes('student') ? (pushNow ? ' 학부모 · 학생 앱 알림은 바로 갑니다.' : ' 학부모 · 학생 앱 알림은 다음 날 오전 10시에 갑니다.') : '');
  document.getElementById('notice-preview-target').textContent = targetSummary;
  document.getElementById('notice-preview-title').textContent = (noticeCategory !== '일반' ? `[${noticeCategory}] ` : '') + title;
  document.getElementById('notice-preview-body').textContent = body;

  const files = noticeFiles.slice();
  const imgPreviewEl = document.getElementById('notice-preview-images');
  imgPreviewEl.innerHTML = files.map(f => `<img src="${f._url || URL.createObjectURL(f)}" onclick="openNoticeImg(this.src)" title="크게 보기" style="cursor:zoom-in;width:72px;height:72px;object-fit:cover;border-radius:8px;border:1px solid rgba(30,24,56,0.1);">`).join('');

  noticeRenderKakaoBox();
  document.getElementById('notice-preview-card').style.display = 'block';
  document.getElementById('notice-preview-card').scrollIntoView({ behavior:'smooth', block:'start' });
};

window.closeNoticePreview = function() {
  document.getElementById('notice-preview-card').style.display = 'none';
};

// 실제 등록 (미리보기에서 "이대로 등록" 눌렀을 때)
window.submitNotice = async function() {
  const title = document.getElementById('notice-title').value.trim();
  const body = document.getElementById('notice-body').value.trim();
  const btn = document.getElementById('notice-confirm-btn');

  const audience = noticeAudience();
  const pushNow = !!document.getElementById('notice-push-now')?.checked;
  const payload = { title, body, category: noticeCategory, audience, pushNow, createdAt: Timestamp.now() };

  if (noticeAllSelected) {
    payload.target = 'all';
  } else if (noticeBranches.size) {
    payload.target = 'branch';
    payload.branches = [...noticeBranches];
  } else {
    payload.target = 'custom';
    if (noticeSelectedClassGroups.size) payload.classGroups = [...noticeSelectedClassGroups];
    if (noticeSelectedStudentIds.size) payload.studentIds = [...noticeSelectedStudentIds];
  }

  btn.disabled = true; btn.textContent = '등록 중...';
  try {
    const imgInput = document.getElementById('notice-images');
    const files = noticeFiles.slice();   // 지정한 순서 그대로 올림
    if (files.length) {
      btn.textContent = '사진 업로드 중...';
      const imageUrls = [];
      for (const file of files) {
        const path = `notices/${Date.now()}_${imageUrls.length + 1}_${file.name}`;
        const fileRef = ref(storage, path);
        await uploadBytes(fileRef, file);
        const url = await getDownloadURL(fileRef);
        imageUrls.push(url);
      }
      payload.imageUrls = imageUrls;
      btn.textContent = '등록 중...';
    }

    const noticeRef = await addDoc(collection(db, 'notices'), payload);
    // (Dec 15 2026) 앱이 없는 학부모에게 「안내문이 등록됐어요 · 앱에서 확인해 주세요」 카톡
    let kakaoMsg = '';
    if (audience.includes('parent') && noticeKakaoOn && noticeKakaoPlan && noticeKakaoPlan.kakao.length && noticeKakaoPlan.ready) {
      btn.textContent = '카톡 보내는 중...';
      kakaoMsg = await noticeSendKakao(noticeRef.id, title, noticeKakaoPlan.kakao);
    }
    document.getElementById('notice-title').value = '';
    document.getElementById('notice-body').value = '';
    if (imgInput) imgInput.value = '';
    clearNoticeImages();
    noticeSelectedStudentIds.clear();
    noticeSelectedClassGroups.clear();
    document.getElementById('notice-selected-count').textContent = '0';
    renderNoticeStudentList();
    renderNoticeClassOptions();
    closeNoticePreview();
    noticeBranches.clear(); noticeAllSelected = true; syncNoticeTargetUI(); setNoticeCategory('일반');
    noticeKakaoOn = true; noticeKakaoPlan = null;
    ['notice-aud-parent', 'notice-aud-student', 'notice-aud-teacher'].forEach((id) => { const el = document.getElementById(id); if (el) el.checked = true; });
    { const el = document.getElementById('notice-push-now'); if (el) el.checked = false; }
    const where = audience.map((a) => ({ parent: '학부모 앱 공지 탭', student: '학생 앱 첫 화면', teacher: '선생님 화면 공지' }[a])).join(' · ');
    const when = (audience.includes('parent') || audience.includes('student')) ? (pushNow ? ' 학부모 · 학생 앱 알림은 바로 나갑니다.' : ' 학부모 · 학생 앱 알림은 다음 날 오전 10시에 나갑니다.') : '';
    showMsg('notice-msg', `공지가 등록되었습니다. ${where}에 올라갔습니다.${when}` + kakaoMsg,'success');
    loadNotices();
  } catch (e) {
    console.error('공지 등록 오류:', e);
    showMsg('notice-msg','등록 중 오류가 발생했습니다: ' + e.message,'error');
  } finally {
    btn.disabled = false; btn.textContent = '이대로 등록';
  }
};

async function loadNotices() {
  const el = document.getElementById('noticeList');
  try {
    const q = query(collection(db, 'notices'), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    if (snap.empty) {
      el.innerHTML = '<div style="color:var(--muted);font-size:13px;">등록된 공지가 없습니다.</div>';
      return;
    }
    el.innerHTML = snap.docs.map(d => {
      const n = d.data();
      const dateStr = n.createdAt?.toDate ? n.createdAt.toDate().toLocaleString('ko-KR') : '';
      let targetLabel;
      if (n.target === 'all') {
        targetLabel = '전체';
      } else if (n.target === 'branch') {
        targetLabel = `${(n.branches || []).join(' · ')} 전체`;
      } else {
        const parts = [];
        if (n.classGroups?.length) parts.push(`반 ${n.classGroups.length}개`);
        if (n.studentIds?.length) parts.push(`학생 ${n.studentIds.length}명`);
        targetLabel = parts.join(' + ') || '대상 없음';
      }
      return `
        <div class="notice-item">
          <span class="notice-item-target">${targetLabel}${Array.isArray(n.audience) && n.audience.length ? ' · 받는 사람 ' + n.audience.map((a) => NOTICE_AUD_LABEL[a] || a).join(' · ') : ''}${n.pushNow ? ' · 바로 보냄' : ''}</span>
          <div style="font-weight:700;margin-bottom:4px;">${n.category && n.category !== '일반' ? `<span style="font-size:11px;background:#F3EFFC;color:#5B3FA6;padding:1px 8px;border-radius:999px;margin-right:6px;">${n.category}</span>` : ''}${n.title}</div>
          <div style="font-size:13px;color:var(--off-white);white-space:pre-wrap;margin-bottom:8px;">${n.body}</div>
          ${(n.imageUrls && n.imageUrls.length) ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">${n.imageUrls.map(u => `<img src="${u}" onclick="openNoticeImg(this.src)" title="크게 보기" style="cursor:zoom-in;width:64px;height:64px;object-fit:cover;border-radius:8px;border:1px solid var(--border-soft);">`).join('')}</div>` : ''}
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:11px;color:var(--muted);">${dateStr}${typeof n.kakaoSent === 'number' ? ` · 앱 없는 학부모 카톡 ${n.kakaoSent}건${n.kakaoFail ? ` (못 보냄 ${n.kakaoFail})` : ''}` : ''}</span>
            <button class="btn btn-secondary" style="padding:5px 12px;font-size:12px;" onclick="deleteNotice('${d.id}')">삭제</button>
          </div>
        </div>`;
    }).join('');
  } catch (e) {
    console.error('공지 목록 로딩 오류:', e);
    el.innerHTML = '<div style="color:#D64545;font-size:13px;">목록을 불러오지 못했습니다.</div>';
  }
}

window.deleteNotice = async function(id) {
  if (!confirm('이 공지를 삭제하시겠습니까? 학부모 앱 · 학생 앱 · 선생님 화면에서도 사라집니다.')) return;
  await deleteDoc(doc(db, 'notices', id));
  loadNotices();
};



/* ═══════════════════════════════════════════════════════════
   (Dec 15 2026) 안내문 — 앱 알림이 먼저, 앱이 없는 학부모에게는 카톡으로
   「안내문이 등록됐어요 · 송우찬수학학원 앱에서 확인해 주세요」 (내용은 카톡에 안 보임 → 앱을 받아야 볼 수 있음)
   - 받는 방법은 학부모 발송 화면과 같은 규칙(pmRoute): 앱 알림 켠 학부모 → 앱 / 앱 알림 꺼 둠 → 보내지 않음 / 그 외 → 카톡
   - 형제 · 자매(같은 학부모 번호)는 카톡 한 번만, 이름을 같이 적음
   - 서버 msgSend type 'appnotice' (카톡 템플릿 「송우찬수학 안내문 등록 안내」 승인 후에만 나감)
   ═══════════════════════════════════════════════════════════ */
let noticeKakaoOn = true;
let noticeKakaoPlan = null;   // { app, kakao:[{ sid, names, branch, phone }], skip:[{name, why}], ready, why }

function noticeTargetStudents() {
  const live = studentsCache.filter((s) => s.status !== '퇴원' && !/^(reviewer|심사용)$/i.test(String(s.name || '').trim()));
  if (noticeAllSelected) return live;
  if (noticeBranches.size) return live.filter((s) => noticeBranches.has(s.branch));
  return live.filter((s) => noticeSelectedClassGroups.has(s.classGroup) || noticeSelectedStudentIds.has(s.id));
}

async function noticeBuildPlan() {
  // 학부모 앱 설치 정보 · 카톡 설정 (학부모 발송 화면과 같은 것을 씀)
  if (typeof pmLoadBase === 'function' && (!pmParents || !Object.keys(pmParents).length || !pmCfg || !Object.keys(pmCfg).length)) { try { await pmLoadBase(); } catch (e) {} }
  const plan = { app: 0, kakao: [], skip: [], ready: false, why: '' };
  const byPhone = new Map();
  noticeTargetStudents().forEach((s) => {
    const r = (typeof pmRoute === 'function') ? pmRoute(s) : { ch: 'skip', why: '확인 불가' };
    if (r.ch === 'app') { plan.app++; return; }
    if (r.ch === 'kakao') {
      const g = byPhone.get(r.phone);
      if (g) { if (!g.names.includes(s.name)) g.names.push(s.name); return; }
      const ng = { sid: s.id, names: [s.name], branch: s.branch || '', phone: r.phone };
      byPhone.set(r.phone, ng); plan.kakao.push(ng); return;
    }
    plan.skip.push({ name: s.name, why: r.why || '' });
  });
  const cfg = (typeof pmCfg === 'object' && pmCfg) || {};
  if (!cfg.enabled) plan.why = '카톡 발송이 아직 시작 전이에요 (학부모 발송 → 연동 설정 → 발송 시작)';
  else if (!cfg.pfId || !(cfg.templates || {}).appnotice) plan.why = '「안내문 등록 안내」 카톡 템플릿이 아직 승인 전이에요 (학부모 발송 → 연동 설정에서 등록 + 심사 요청)';
  else plan.ready = true;
  return plan;
}

window.noticeToggleKakao = function (on) { noticeKakaoOn = !!on; };

async function noticeRenderKakaoBox() {
  const el = document.getElementById('notice-kakao-box'); if (!el) return;
  el.innerHTML = '<div style="font-size:12.5px;color:var(--muted);">받는 방법 확인 중...</div>';
  noticeKakaoPlan = null;
  const plan = await noticeBuildPlan();
  noticeKakaoPlan = plan;
  const muted = plan.skip.filter((x) => /꺼/.test(x.why)).length;
  const noPhone = plan.skip.length - muted;
  const kNames = plan.kakao.map((g) => g.names.join('·'));
  const title = (document.getElementById('notice-title').value || '').trim();
  const today = new Date(); const dStr = `${today.getMonth() + 1}월 ${today.getDate()}일`;
  el.innerHTML = `
    <div style="font-weight:800;font-size:13.5px;margin-bottom:6px;">받는 방법</div>
    <div style="font-size:13px;line-height:1.8;">
      앱 알림(사진까지 그대로) <b style="color:#2E9E5B;">${plan.app}명</b> ·
      카톡(앱에서 확인 안내) <b style="color:#8A6D00;">${plan.kakao.length}건</b>
      ${plan.skip.length ? ` · 보내지 않음 <b>${plan.skip.length}명</b> <span style="color:var(--muted);font-size:12px;">(${[muted ? `앱 알림 꺼 둠 ${muted}` : '', noPhone ? `번호 없음 · 보내지 않음 설정 ${noPhone}` : ''].filter(Boolean).join(' · ')})</span>` : ''}
    </div>
    ${plan.kakao.length ? `
      <label style="display:flex;align-items:center;gap:8px;margin-top:8px;font-size:13px;cursor:${plan.ready ? 'pointer' : 'default'};${plan.ready ? '' : 'opacity:.55;'}">
        <input type="checkbox" ${plan.ready && noticeKakaoOn ? 'checked' : ''} ${plan.ready ? '' : 'disabled'} onchange="noticeToggleKakao(this.checked)">
        앱이 없는 학부모 ${plan.kakao.length}건에 카톡으로 「앱에서 확인해 주세요」 안내 보내기
      </label>
      ${plan.why ? `<div style="font-size:12px;color:#C8541F;margin-top:4px;">${plan.why} — 지금은 앱 알림만 나가요.</div>` : ''}
      <details style="margin-top:8px;font-size:12.5px;">
        <summary style="cursor:pointer;color:var(--muted);">카톡 받는 학부모 · 카톡 미리보기</summary>
        <div style="margin:6px 0;color:var(--muted);line-height:1.6;">${kNames.map((n) => pmEsc(n)).join(', ')}</div>
        <pre style="white-space:pre-wrap;font-family:inherit;font-size:12px;background:#FEF9D9;border:1px solid #F2E38A;border-radius:10px;padding:10px 12px;margin:0;">${pmEsc(pmFill(PM_TPL.appnotice, { 관: plan.kakao[0].branch, 학생: kNames[0], 안내문: title, 등록일: dStr, 연락처: '학원 번호' }))}\n\n[앱스토어 (아이폰)]  [플레이스토어 (안드로이드)]</pre>
      </details>` : ''}`;
}

async function noticeSendKakao(noticeId, title, groups) {
  const today = new Date(); const dStr = `${today.getMonth() + 1}월 ${today.getDate()}일`;
  const items = groups.map((g) => ({ studentId: g.sid, type: 'appnotice', key: noticeId, vars: { 학생: g.names.join('·'), 안내문: title, 등록일: dStr } }));
  try {
    const res = await httpsCallable(functionsInstance, 'msgSend', { timeout: 300000 })({ items, appMode: 'skip' });
    const rs = (res.data && res.data.results) || [];
    const ok = rs.filter((r) => r.ok && r.channel !== 'app').length;
    const fail = rs.filter((r) => !r.ok);
    try { await updateDoc(doc(db, 'notices', noticeId), { kakaoSent: ok, kakaoFail: fail.length }); } catch (e) {}
    return ` 앱이 없는 학부모 ${ok}건에 카톡 안내를 보냈어요.` + (fail.length ? ` (못 보냄 ${fail.length}건: ${[...new Set(fail.map((f) => f.why).filter(Boolean))].slice(0, 2).join(' / ')})` : '');
  } catch (e) {
    console.error('안내문 카톡 오류:', e);
    return ` 다만 카톡 안내는 보내지 못했어요: ${e.message}`;
  }
}
