'use strict';
/* ═══════════════════════════════════════════════════════════
   학부모 계정 (관리자)
   - 학생 1명 ↔ 학부모 계정 1개. 로그인 아이디는 학생 이름 그대로, 비밀번호는 학부모 전화번호.
     (내부적으로는 이름.p@songmath.kr 계정이 따로 만들어지고 login.html이 학생→학부모 순서로 시도)
   - students/{uid}: parentPhone, parentUid  /  parents/{parentUid}: studentId, studentName, phone
   - 전화번호를 바꾸면 비밀번호도 바뀜 (예전 번호로 로그인해 변경 → 예전 번호를 모르면 재생성 안내)
   ═══════════════════════════════════════════════════════════ */
const pEsc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pDigits = (v) => String(v || '').replace(/[^0-9]/g, '');
const pIsMiddle = (s) => { const g = String(s?.grade || '').trim(); return !(g.startsWith('고') || /N수|재수|졸업/.test(g)); };
let pFilter = 'all';

// ── 핵심: 학생에 학부모 전화번호 연결 (계정 생성/비번 변경 포함) ──
// 반환: 'created' | 'updated' | 'unchanged'
// (2026.12.05) 동명이인 학부모: 아이디는 똑같이 학생 이름, 비밀번호(학부모 번호)로 구분
//   · 내부 계정은 이름.p → 이름.2.p → 이름.3.p → 이름.4.p @songmath.kr 순서로 비어 있는 것을 씀 (login.html 이 차례로 시도)
//   · 실제로 쓴 계정 주소는 students.parentEmail · parents.email 에 기록
const P_SUFFIX = ['.p', '.2.p', '.3.p', '.4.p'];
const pEmailOf = (s) => s.parentEmail || `${s.name}.p@songmath.kr`;
async function pIsActiveStudent(id) {
  try { const d = await getDoc(doc(db, 'students', id)); return d.exists() && d.data().status !== '퇴원'; } catch (e) { return true; }
}
window.linkParentAccount = async function (student, parentPhoneRaw) {
  const phone = pDigits(parentPhoneRaw);
  if (!phone) throw new Error('학부모 전화번호가 비어 있습니다.');
  if (phone.length < 6) throw new Error('전화번호가 너무 짧습니다 (비밀번호로 쓰이므로 6자리 이상).');

  if (student.parentUid) {
    if (pDigits(student.parentPhone) === phone) return 'unchanged';
    // (2026.11.21) 「비밀번호 발급」으로 난수 비밀번호를 받은 학부모는 번호만 바꾸고 비밀번호는 그대로
    if (student.parentPwIssued) {
      await updateDoc(doc(db, 'students', student.id), { parentPhone: phone });
      await updateDoc(doc(db, 'parents', student.parentUid), { phone, updatedAt: new Date().toISOString() });
      return 'updated';
    }
    // 번호 변경 = 비밀번호도 새 번호로: 예전 번호로 로그인되면 비밀번호까지 바꿈
    // (2026.12.11) 학부모가 비밀번호를 이미 바꿨거나 카카오·네이버로 가입한 계정이면 로그인이 안 됨
    //   → 예전에는 여기서 멈춰 번호도 안 바뀌었음. 이제 연락처(카톡 받는 번호)는 그대로 바꾸고 비밀번호만 그대로 둠
    try {
      const cred = await signInWithEmailAndPassword(secondaryAuth, pEmailOf(student), pDigits(student.parentPhone));
      await updatePassword(cred.user, phone);
      await signOut(secondaryAuth);
    } catch (e) { try { await signOut(secondaryAuth); } catch (e2) {} }
    await updateDoc(doc(db, 'students', student.id), { parentPhone: phone });
    await updateDoc(doc(db, 'parents', student.parentUid), { phone, updatedAt: new Date().toISOString() });
    return 'updated';
  }

  // 새 계정 — 비어 있는 주소를 차례로 찾음
  let uid = '', usedEmail = '';
  for (const suf of P_SUFFIX) {
    const em = `${student.name}${suf}@songmath.kr`;
    try {
      const cred = await createUserWithEmailAndPassword(secondaryAuth, em, phone);
      uid = cred.user.uid; usedEmail = em; await signOut(secondaryAuth); break;
    } catch (e) { if (e.code !== 'auth/email-already-in-use') throw e; }

    // 이미 있는 주소: 같은 번호로 열리는지
    let openUid = '';
    try { const cred = await signInWithEmailAndPassword(secondaryAuth, em, phone); openUid = cred.user.uid; await signOut(secondaryAuth); } catch (e2) {}
    if (openUid) {
      const pd = await getDoc(doc(db, 'parents', openUid));
      const other = pd.exists() ? String(pd.data().studentId || '') : '';
      if (!other || other === student.id || !(await pIsActiveStudent(other))) {
        if (other && other !== student.id) await updateDoc(doc(db, 'students', other), { parentUid: '' }).catch(() => {});
        uid = openUid; usedEmail = em; break;
      }
      throw new Error(`같은 이름(${student.name}) 학생의 학부모 번호와 똑같아요. 학부모 번호를 다시 확인해 주세요.`);
    }

    // 번호가 달라 안 열림 → 서버가 확인: 주인 없는 계정(퇴원·삭제·하다 만 것)이면 새 번호로 바꿔 연결, 다른 재원생 것이면 다음 주소로
    let r = null;
    try { r = (await httpsCallable(functionsInstance, 'pwIssue')({ mode: 'parentFix', studentId: student.id, phone, email: em })).data; }
    catch (e3) {
      if (/mode 는/.test(String(e3.message || ''))) throw new Error('예전에 만들어진 같은 이름의 학부모 계정이 있어요. 「_서버함수_추가 › 비밀번호발급 › 비밀번호발급_배포.bat」을 한 번 실행한 뒤, 학생 카드 › 정보 수정에서 학부모 번호를 다시 저장해 주세요.');
      throw new Error(e3.message || '학부모 계정을 연결하지 못했어요.');
    }
    if (r && r.result === 'relinked') return 'created';
    // r.result === 'taken' → 다음 주소(이름.2.p …)
  }
  if (!uid) throw new Error(`같은 이름(${student.name})의 학부모 계정이 이미 4개 있어요. 담당자에게 알려주세요.`);
  await setDoc(doc(db, 'parents', uid), { studentId: student.id, studentName: student.name, phone, email: usedEmail, createdAt: new Date().toISOString() });
  await updateDoc(doc(db, 'students', student.id), { parentPhone: phone, parentUid: uid, parentEmail: usedEmail });
  return 'created';
};

// ── 학생 이름(=학부모 아이디)이 바뀌면 학부모 계정 이메일도 따라 바꿈 ──
// 비밀번호(학부모 번호)로 로그인할 수 있으면 이메일만 변경, 안 되면(학부모가 비번을 바꿨으면) 안내만
window.renameParentAccount = async function (student, oldName, newName) {
  if (!student.parentUid || oldName === newName) return 'none';
  // (2026.11.21) 비밀번호를 발급받은 학부모는 비밀번호를 몰라도 서버에서 아이디만 바꿈
  if (student.parentPwIssued) {
    const r = await httpsCallable(functionsInstance, 'pwIssue')({ mode: 'rename', studentId: student.id, newName });
    return r.data && r.data.result === 'renamed' ? 'renamed' : 'none';
  }
  if (!student.parentPhone) return 'none';
  const oldEmail = student.parentEmail || `${oldName}.p@songmath.kr`;
  const newEmail = newName + oldEmail.slice(oldName.length);   // 동명이인 주소(.2.p 등)는 그대로 유지
  let user;
  try { user = (await signInWithEmailAndPassword(secondaryAuth, oldEmail, pDigits(student.parentPhone))).user; }
  catch (e) { throw new Error(`학부모 계정 아이디를 바꾸지 못했습니다 (학부모가 비밀번호를 바꾼 것 같습니다). 학부모는 당분간 '${oldName}' 으로 로그인해야 합니다.`); }
  try {
    await updateEmail(user, newEmail);
  } catch (e) {
    // 이메일 변경이 막힌 설정이면: 기존 계정 삭제 후 새 이름으로 재생성 (비밀번호는 학부모 번호로 초기화)
    try { await deleteUser(user); } catch (e2) { await signOut(secondaryAuth); throw new Error('학부모 계정 아이디 변경 실패: ' + (e.code || e.message)); }
    await signOut(secondaryAuth);
    await updateDoc(doc(db, 'students', student.id), { parentUid: '' });
    await deleteDoc(doc(db, 'parents', student.parentUid));
    await linkParentAccount({ ...student, id: student.id, name: newName, parentUid: '' }, student.parentPhone);
    return 'recreated';
  }
  await signOut(secondaryAuth);
  await updateDoc(doc(db, 'parents', student.parentUid), { studentName: newName, email: newEmail, updatedAt: new Date().toISOString() });
  if (student.parentEmail) await updateDoc(doc(db, 'students', student.id), { parentEmail: newEmail }).catch(() => {});
  return 'renamed';
};

// ── 탭 ──
window.initParentsTab = async function () {
  if (!studentsCache.length) await loadStudents();
  renderParentsTab();
};
window.setParentsFilter = function (f, btn) {
  pFilter = f;
  document.querySelectorAll('.pa-filter').forEach((b) => b.classList.toggle('active', b === btn));
  renderParentsTab();
};
function renderParentsTab() {
  const q = (document.getElementById('paSearch')?.value || '').trim();
  let list = studentsCache.slice(); // 고등부 포함 전체
  if (pFilter === 'linked') list = list.filter((s) => s.parentUid);
  if (pFilter === 'unlinked') list = list.filter((s) => !s.parentUid);
  if (q) list = list.filter((s) => (s.name || '').includes(q));
  list.sort((a, b) => (a.classGroup || '').localeCompare(b.classGroup || '', 'ko') || (a.name || '').localeCompare(b.name || '', 'ko'));
  const all = studentsCache;
  document.getElementById('paStat').innerHTML = `전체 <b>${all.length}</b>명 · 연결됨 <b>${all.filter((s) => s.parentUid).length}</b> · 미연결 <b>${all.filter((s) => !s.parentUid).length}</b>`;
  const body = document.getElementById('paBody');
  if (!list.length) { body.innerHTML = '<tr><td colspan="6" style="color:var(--muted);padding:20px;text-align:center;">해당 학생이 없습니다.</td></tr>'; return; }
  body.innerHTML = list.map((s) => `
    <tr id="pa-${s.id}">
      <td style="font-weight:600;color:var(--off-white);">${pEsc(s.name)} <span style="font-size:11px;color:var(--muted);">${pEsc(s.grade || '')}</span></td>
      <td>${pEsc(s.classGroup || '-')}</td>
      <td>${pEsc(s.teacherName || '-')}</td>
      <td><input type="text" class="pa-in" id="pa-phone-${s.id}" value="${pEsc(s.parentPhone || '')}" placeholder="학부모 전화번호" inputmode="numeric"></td>
      <td>${s.parentUid ? '<span class="pa-st on">연결됨</span>' : '<span class="pa-st">미연결</span>'}</td>
      <td style="white-space:nowrap;"><button class="btn btn-sm btn-primary" onclick="paLinkOne('${s.id}')">${s.parentUid ? '번호 변경' : '연결'}</button></td>
    </tr>`).join('');
}
window.paLinkOne = async function (uid) {
  const s = studentsCache.find((x) => x.id === uid); if (!s) return;
  const phone = document.getElementById(`pa-phone-${uid}`).value;
  try {
    const r = await linkParentAccount(s, phone);
    showMsg('paMsg', r === 'created' ? `${s.name} 학부모 계정 생성 (아이디: ${s.name} / 비밀번호: 학부모 번호)` : r === 'updated' ? `${s.name} 학부모 번호·비밀번호 변경` : `${s.name}: 변경 없음`, 'success');
    await loadStudents(); renderParentsTab();
  } catch (e) { showMsg('paMsg', `${s.name}: ${e.message}`, 'error'); }
};

// ── 엑셀 일괄 연결: 1열 이름, 2열 학부모 전화, (3열 학생 전화 — 있으면 동명이인·이름 표기 차이를 학생 번호로 맞춤) ──
window.paImportExcel = async function (file) {
  if (!file) return;
  const data = await file.arrayBuffer();
  const wb = XLSX.read(data, { type: 'array' });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 });
  const items = rows.slice(1).map((r) => ({ name: String(r[0] || '').trim(), phone: pDigits(r[1]), sphone: pDigits(r[2]) })).filter((x) => x.name && x.phone);
  if (!items.length) { showMsg('paMsg', '읽을 수 있는 행이 없습니다. 1열 이름, 2열 학부모 전화번호로 만들어 주세요.', 'error'); return; }
  // 매칭: ① 이름 정확히 1명 ② 학생 전화번호 1명 ③ 괄호 뺀 이름 1명
  const norm = (n) => String(n || '').replace(/\s+/g, '').replace(/\(.*?\)/g, '');
  const plan = items.map((it) => {
    let m = studentsCache.filter((s) => s.name === it.name);
    if (m.length !== 1 && it.sphone) { const byPhone = studentsCache.filter((s) => pDigits(s.phone) === it.sphone); if (byPhone.length === 1) m = byPhone; }
    if (m.length !== 1) { const byNorm = studentsCache.filter((s) => norm(s.name) === norm(it.name)); if (byNorm.length === 1) m = byNorm; }
    return { it, student: m.length === 1 ? m[0] : null, why: m.length > 1 ? '동명이인(학생 번호로도 구분 불가)' : '학생 없음' };
  });
  const matched = plan.filter((p) => p.student), unmatched = plan.filter((p) => !p.student);
  const already = matched.filter((p) => p.student.parentUid && pDigits(p.student.parentPhone) === p.it.phone).length;
  if (!confirm(`${items.length}행 중 ${matched.length}명 매칭 (이미 연결됨 ${already}명 · 매칭 실패 ${unmatched.length}명)\n\n연결을 진행할까요?${unmatched.length ? '\n\n실패: ' + unmatched.map((p) => p.it.name).join(', ') : ''}`)) return;
  let ok = 0, skip = 0; const fail = unmatched.map((p) => `${p.it.name}: ${p.why}`);
  showMsg('paMsg', '연결 중... (계정 생성은 한 명당 1초쯤 걸립니다)', 'success');
  for (const p of matched) {
    try { const r = await linkParentAccount(p.student, p.it.phone); if (r === 'unchanged') skip++; else ok++; }
    catch (e) { fail.push(`${p.it.name}: ${e.message}`); }
    await new Promise((r) => setTimeout(r, 400)); // 계정 생성 속도 제한 완화
  }
  showMsg('paMsg', `완료: ${ok}명 연결 · ${skip}명 이미 연결됨${fail.length ? ` / 실패 ${fail.length}명 — ${fail.join(', ')}` : ''}`, fail.length ? 'error' : 'success');
  await loadStudents(); renderParentsTab();
};
window.paDownloadTemplate = function () {
  const ws = XLSX.utils.aoa_to_sheet([['이름', '학부모전화'], ...studentsCache.filter((s) => !s.parentUid).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko')).map((s) => [s.name, ''])]);
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '학부모');
  XLSX.writeFile(wb, '학부모전화_연결양식.xlsx');
};


// ── (2026.12.11) 학부모 비밀번호를 학부모 번호로 재설정 — 학생 정보 수정 창의 버튼 (서버 pwIssue · mode parentPhone) ──
window.resetParentPwToPhone = async function () {
  const s = studentsCache.find((x) => x.id === editingStudentId);
  const out = document.getElementById('edit-parentStatus');
  if (!s) return;
  if (!s.parentUid) { alert('연결된 학부모 계정이 없어요. 학부모 번호를 넣고 저장하면 만들어져요.'); return; }
  const typed = pDigits(document.getElementById('edit-parentphone')?.value);
  if (typed && typed !== pDigits(s.parentPhone)) { alert('학부모 번호를 고쳤으면 먼저 「저장」을 누른 뒤에 재설정해 주세요.'); return; }
  if (pDigits(s.parentPhone).length < 10) { alert('학부모 번호가 없어요. 번호를 먼저 저장해 주세요.'); return; }
  if (!confirm(`${s.branch || ''} ${s.name} 학부모 계정의 비밀번호를 학부모 번호(${s.parentPhone})로 바꿀까요?\n\n· 로그인: 아이디 ${s.name} · 비밀번호 ${pDigits(s.parentPhone)}\n· 지금 로그인돼 있는 학부모 휴대폰은 다시 로그인해야 할 수 있어요\n· 첫 로그인 때 새 비밀번호를 정하게 돼요`)) return;
  try {
    await httpsCallable(functionsInstance, 'pwIssue')({ mode: 'parentPhone', studentId: s.id });
    s.parentPwIssued = false;
    if (out) { out.textContent = `재설정 완료 — 아이디 ${s.name} · 비밀번호 ${pDigits(s.parentPhone)}`; out.style.color = '#2E9E5B'; }
  } catch (e) {
    alert('재설정하지 못했어요: ' + (e.message || e) + (/internal|not-found|mode 는/i.test(String(e.code) + String(e.message)) ? '\n\nsongmath-functions 폴더의 알림정리_배포.bat 을 먼저 실행해 주세요.' : ''));
  }
};


// ── (2026.12.11) 학부모 앱 알림 주소 초기화 — 앱을 지웠는데도 「앱 설치 · 알림 켜짐」으로 남아 카톡이 안 갈 때 ──
//   이 학생에 연결된 학부모 계정의 알림 주소(fcmToken · fcmTokens)를 모두 지움 → 다음부터 앱이 없는 분으로 보고 카톡으로 감
//   학부모가 앱을 다시 열고 알림을 켜면 자동으로 다시 등록됨
window.resetParentPush = async function () {
  const s = studentsCache.find((x) => x.id === editingStudentId);
  if (!s) return;
  if (!confirm(`${s.branch || ''} ${s.name} 학부모의 앱 알림 등록을 지울까요?\n\n· 지우면 등원 · 하원 알림이 카톡으로 가요\n· 학부모님이 앱을 다시 열어 알림을 켜면 다시 앱으로 가요`)) return;
  const out = document.getElementById('edit-parentStatus');
  try {
    const ids = new Set([s.parentUid, ...(Array.isArray(s.parentUids) ? s.parentUids : [])].filter(Boolean));
    try { (await getDocs(query(collection(db, 'parents'), where('studentId', '==', s.id)))).forEach((d) => ids.add(d.id)); } catch (e) {}
    let n = 0;
    for (const id of ids) { try { await updateDoc(doc(db, 'parents', id), { fcmToken: null, fcmTokens: [] }); n++; } catch (e) {} }
    try { if (s.parentFcmToken) { await updateDoc(doc(db, 'students', s.id), { parentFcmToken: null }); s.parentFcmToken = null; } } catch (e) {}
    for (const id of ids) { try { await setDoc(doc(db, 'appStatus', id), { pushOn: false }, { merge: true }); } catch (e) {} }
    if (out) { out.textContent = n ? `앱 알림 등록을 지웠어요 (학부모 계정 ${n}개) — 이제 등원 · 하원은 카톡으로 가요` : '연결된 학부모 계정이 없어요'; out.style.color = n ? '#2E9E5B' : '#C8541F'; }
  } catch (e) { alert('지우지 못했어요: ' + (e.message || e)); }
};
