'use strict';
/* ═══════════════════════════════════════════════════════════
   퇴원 · 복귀 공통 — 수납 프로그램 ↔ 홈페이지 학생 연동
   (관리자 화면 admin.html 과 수납 페이지 p-e02aac283561d66a.html 둘 다 불러옴)

   [퇴원]  수납 학생: 상태 「퇴원」 + 퇴원일 + 수강 중인 반을 퇴원일로 종료
           → 다음 달부터 수강료 자동 발생이 멈춤
           → 퇴원일 뒤가 납입 기한인 미납 수강료는 「퇴원으로 취소」 (2026.12.27 · 아카와 같게)
           ※ 퇴원일까지가 기한인 미납 · 한 푼이라도 낸 수강료 · 교재비 · 기타 청구는 그대로 남음
   [복귀]  수납 학생: 상태 「재원」 + 퇴원 때 종료된 반을 오늘부터 다시 수강
           (퇴원해 있던 기간의 수강료는 생기지 않음 · 퇴원으로 취소된 앞으로의 수강료는 되살림)
   홈페이지에서 퇴원·복귀하면 연결된 수납 학생도 같이 바뀜
   (실제 운영 billingStudents 와 테스트 test_billingStudents 둘 다 확인)
   ═══════════════════════════════════════════════════════════ */
(function () {
  const PREFIXES = ['', 'test_'];
  const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const who = () => { const a = window.currentAdmin || {}; return a.name || (a.email || '').split('@')[0] || '관리자'; };
  const rid = () => Math.random().toString(36).slice(2, 10);

  // 퇴원일 뒤가 기한인 수강료 가운데 아직 남아 있는 낸 돈 = 낸 금액 − 형제에게 이월한 금액 (이월한 돈을 또 환불하지 않게)
  const netOf = (c) => Math.max(0, (Number(c.paid) || 0) - (Number(c.carried) || 0));
  function paidAfter(charges, d) {
    const out = { n: 0, amount: 0 };
    (charges || []).forEach((c) => {
      if (c.item !== '수강료' || c.status === '취소' || !c.dueDate || c.dueDate <= d) return;
      const a = netOf(c); if (a > 0) { out.n++; out.amount += a; }
    });
    return out;
  }
  // 퇴원일 뒤가 기한인 수강료: 한 푼도 안 냈으면 취소, 낸 돈이 있으면 그대로 두고 금액만 알려 줌(환불 확인)
  async function cancelAfterLeave(prefix, bsId, d) {
    const out = { canceled: 0, amount: 0, paidN: 0, paidAmount: 0, ids: [] };
    const snap = await getDocs(query(collection(db, prefix + 'billCharges'), where('bsId', '==', bsId)));
    for (const sn of snap.docs) {
      const c = sn.data();
      if (c.item !== '수강료' || c.status === '취소' || !c.dueDate || c.dueDate <= d) continue;
      if ((Number(c.paid) || 0) > 0) { const a = netOf(c); if (a > 0) { out.paidN++; out.paidAmount += a; } continue; }
      await updateDoc(doc(db, prefix + 'billCharges', sn.id), { status: '취소', cancelReason: '퇴원으로 취소', leaveCancel: d,
        history: (c.history || []).concat([{ at: today(), by: who(), text: '퇴원(' + d + ')으로 취소 · 납입 기한이 퇴원일 뒤' }]) });
      out.canceled++; out.amount += Number(c.amount) || 0; out.ids.push(sn.id);
    }
    return out;
  }
  const leaveText = (r) => !r ? '' : (r.canceled ? '\n퇴원일 뒤 미납 수강료 ' + r.canceled + '건 ' + r.amount.toLocaleString('ko-KR') + '원 취소' : '') +
    (r.paidN ? '\n※ 퇴원일 뒤 수강료를 이미 낸 것이 ' + r.paidN + '건 ' + r.paidAmount.toLocaleString('ko-KR') + '원 있습니다. 환불할지 확인해 주세요.' : '');

  // 수납 학생 1명 퇴원 → patch
  async function leaveBillStudent(prefix, bs, date, extra) {
    const d = date || today();
    const enr = (bs.enrollments || []).map((e) => (!e.end || e.end > d) ? { ...e, end: d, endedByLeave: d } : e);
    const patch = {
      status: '퇴원',
      leaveDate: (bs.status === '퇴원' && bs.leaveDate) ? bs.leaveDate : d,
      enrollments: enr,
      updatedAt: Timestamp.now(), updatedBy: who(),
      ...(extra || {}),
    };
    await updateDoc(doc(db, prefix + 'billingStudents', bs.id), patch);
    const r = await cancelAfterLeave(prefix, bs.id, patch.leaveDate);
    patch.leavePaidAfter = r.paidAmount;
    await updateDoc(doc(db, prefix + 'billingStudents', bs.id), { leavePaidAfter: r.paidAmount });
    window.billLeave.last = r;
    return patch;
  }

  // 수납 학생 1명 복귀 → patch
  async function restoreBillStudent(prefix, bs, date, extra) {
    const d = date || today();
    const ld = bs.leaveDate || '';
    const enr = (bs.enrollments || []).slice(), back = new Map();
    // 퇴원 때 종료된 반을 오늘부터 다시 (같은 수강료·할인)
    (bs.enrollments || []).filter((e) => e.end && (e.endedByLeave === ld || e.end === ld)).forEach((e) => {
      if (enr.some((x) => x.classId === e.classId && !x.end)) return;
      const ne = { ...e, id: rid(), start: d, end: '', auto: e.auto !== false };   // 납입일 · 할인율 · 횟수제 설정도 그대로 이어감
      delete ne.endedByLeave; delete ne.endReason;
      enr.push(ne); back.set(e.id, ne);
    });
    // 퇴원으로 취소했던 수강료 가운데 복귀일 뒤가 기한인 것은 되살림 (같은 달이 또 생기지 않게 skipMonths 에 적음)
    const snap = await getDocs(query(collection(db, prefix + 'billCharges'), where('bsId', '==', bs.id)));
    for (const sn of snap.docs) {
      const c = sn.data();
      if (c.status !== '취소' || !c.leaveCancel || c.leaveCancel !== ld || c.dueDate < d) continue;
      const ne = back.get(c.enrollId) || [...back.values()].find((x) => x.classId && x.classId === c.classId);
      if (!ne) continue;
      await updateDoc(doc(db, prefix + 'billCharges', sn.id), { status: '미납', cancelReason: '', leaveCancel: '', enrollId: ne.id,
        history: (c.history || []).concat([{ at: today(), by: who(), text: '복귀(' + d + ')로 되살림' }]) });
      ne.skipMonths = [...new Set([...(ne.skipMonths || []), c.month])];
    }
    const patch = { status: '재원', leaveDate: '', leavePaidAfter: 0, enrollments: enr, restoredAt: d, updatedAt: Timestamp.now(), updatedBy: who(), ...(extra || {}) };
    await updateDoc(doc(db, prefix + 'billingStudents', bs.id), patch);
    return patch;
  }

  async function forLinked(studentId, fn) {
    const out = { real: 0, test: 0, note: '' };
    if (!studentId) return out;
    for (const p of PREFIXES) {
      try {
        const snap = await getDocs(query(collection(db, p + 'billingStudents'), where('studentId', '==', studentId)));
        for (const sn of snap.docs) { await fn(p, { id: sn.id, ...sn.data() }); out[p ? 'test' : 'real']++; if (window.billLeave.last) { out.note = leaveText(window.billLeave.last); window.billLeave.last = null; } }
      } catch (e) { console.warn('수납 연동 실패', p || '실제', e); }
    }
    return out;
  }

  // 홈페이지 학생 퇴원 → 연결된 수납 학생 퇴원  (opt.unlink: 홈페이지 학생을 완전 삭제할 때 연결도 끊기)
  async function leaveByHomepageStudent(studentId, date, opt) {
    const r = await forLinked(studentId, (p, bs) => leaveBillStudent(p, bs, date,
      (opt && opt.unlink) ? { studentId: '', hpLeftId: studentId, hpLeftAt: today() } : null));
    return { real: { students: r.real }, test: { students: r.test }, note: r.note };
  }
  // 홈페이지 학생 복귀 → 연결된 수납 학생 재원
  async function restoreByHomepageStudent(studentId) {
    return forLinked(studentId, (p, bs) => bs.status === '퇴원' ? restoreBillStudent(p, bs) : null);
  }

  window.billLeave = { last: null, leaveText, paidAfter, leaveBillStudent, restoreBillStudent, leaveByHomepageStudent, restoreByHomepageStudent, today };
})();
