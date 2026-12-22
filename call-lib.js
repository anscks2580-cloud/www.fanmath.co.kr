/* ═══════════════════════════════════════════════════════════
   상담 전화 공용 (2026.12.22) — 상담 전화 화면(call-desk.html) · 수신 알림창(call-pop.js) 이 같이 씀
   전화번호로 재원생 · 퇴원생 · 상담생을 찾음. 사람을 묶는 기준은 학생 관리 화면(roster.html load)과 같음 → 그쪽을 고치면 여기도 맞출 것
   통화 기록: phoneCalls/{자동}  { at, from(걸려온 번호, 숫자만), to(받은 학원 번호), branch, src:'skb'|'test'|'manual',
                                  takenBy, takenAt, done, result:'visit'|'later'|'ask'|'note', memo, personKey, name, grade, classGroup, kind, visitDate, visitTime, calId }
   ═══════════════════════════════════════════════════════════ */
import { getDocs, collection } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

export const digits = (v) => String(v || '').replace(/\D/g, '').replace(/^82(?=1\d{8,9}$)/, '0');
export const phoneFmt = (v) => { const d = digits(v);
  if (/^02\d{7,8}$/.test(d)) return d.replace(/(02)(\d{3,4})(\d{4})/, '$1-$2-$3');
  if (d.length === 11) return d.replace(/(\d{3})(\d{4})(\d{4})/, '$1-$2-$3');
  if (d.length === 10) return d.replace(/(\d{3})(\d{3})(\d{4})/, '$1-$2-$3');
  return String(v || ''); };
export const isMobile = (v) => /^01\d{8,9}$/.test(digits(v));
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const LINES = { '0313868899': '평촌관', '0313468899': '산본관' };   // 학원 대표번호 → 관
export const brOf = (v) => String(v || '').includes('산본') ? '산본관' : (String(v || '').includes('평촌') ? '평촌관' : '');
export const lineBranch = (c) => brOf(c && c.branch) || LINES[digits(c && c.to)] || '';
export const KIND = { in: '재원생', out: '퇴원생', cs: '상담생' };
const nm = (v) => String(v || '').replace(/\s/g, '');
const toDate = (v) => { if (!v) return null; if (v.toDate) return v.toDate(); const d = new Date(v); return isNaN(d) ? null : d; };
export const kst = (v) => { const d = toDate(v); return d ? new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10) : ''; };
const SKIP = ['reviewer', '심사용'];

export async function loadPeople(db) {
  const [st, cs, nt] = await Promise.all(['students', 'consultForms', 'rosterNotes'].map((c) => getDocs(collection(db, c))));
  const NOTES = {}; nt.forEach((d) => { NOTES[d.id] = d.data(); });
  const students = [], only = new Map(), list = [];
  st.forEach((d) => { const s = d.data(); if (SKIP.includes(String(s.name || '').trim())) return;
    students.push({ key: 's:' + d.id, kind: s.status === '퇴원' ? 'out' : 'in', id: d.id, noteId: 's_' + d.id, name: s.name || '', branch: brOf(s.branch), grade: s.grade || '', school: s.school || '',
      phone: digits(s.phone), parentPhone: digits(s.parentPhone), payPhone: digits(s.payPhone), classGroup: s.classGroup || '', teacherName: s.teacherName || '', teacherUid: s.teacherUid || '',
      days: Array.isArray(s.days) ? s.days : String(s.days || '').split('').filter((x) => '월화수목금토일'.includes(x)), leaveDate: s.leaveDate || '', consults: [] }); });
  cs.forEach((d) => {
    const c = { id: d.id, ...d.data() };
    if (c.hidden || !String(c.studentName || '').trim()) return;
    const n = nm(c.studentName), pp = digits(c.parentPhone), sp = digits(c.studentPhone);
    const hit = students.find((s) => nm(s.name) === n && ((pp && (s.parentPhone === pp || s.phone === pp)) || (sp && s.phone === sp)));
    if (hit) { hit.consults.push(c); return; }
    const k = n + '|' + (pp || sp || d.id);
    if (!only.has(k)) only.set(k, []); only.get(k).push(c);
  });
  const t = (c) => (toDate(c.createdAt) || new Date(0)).getTime();
  only.forEach((cc) => {
    cc.sort((a, b) => t(b) - t(a)); const last = cc[0], first = cc[cc.length - 1];
    list.push({ key: 'c:' + first.id, kind: 'cs', src: 'consult', id: first.id, noteId: 'c_' + first.id, noteFrom: (cc.map((c) => 'c_' + c.id).find((id) => NOTES[id])) || null, name: last.studentName, branch: brOf(last.branch), grade: '', school: last.schoolGrade || '',
      phone: digits(last.studentPhone), parentPhone: digits(last.parentPhone), payPhone: '', classGroup: '', teacherName: '', days: [], consultDate: kst(last.createdAt), consults: cc });
  });
  Object.entries(NOTES).forEach(([id, n]) => { if (id.startsWith('m_') && !n.movedTo && !n.hidden)
    list.push({ key: 'm:' + id, kind: 'cs', src: 'manual', id, noteId: id, noteFrom: id, name: n.name || '', branch: '', grade: '', school: '', phone: '', parentPhone: '', payPhone: '', classGroup: '', teacherName: '', days: [], consultDate: '', consults: [] }); });
  const all = [...students, ...list];
  all.forEach((p) => {
    if (NOTES[p.noteId]) p.noteFrom = p.noteId;
    p.note = (p.noteFrom && NOTES[p.noteFrom]) || {};
    if (p.kind === 'cs') { const i = p.note.info || {}; ['name', 'branch', 'grade', 'school', 'consultDate'].forEach((k) => { if (i[k]) p[k] = i[k]; }); ['phone', 'parentPhone', 'payPhone'].forEach((k) => { if (i[k]) p[k] = digits(i[k]); }); }
  });
  return all.filter((p) => !(p.kind === 'cs' && (p.note.movedTo || p.note.hidden)));
}
const ORD = { in: 0, cs: 1, out: 2 };
export function byPhone(list, num) {
  const n = digits(num); if (n.length < 9) return [];
  return list.filter((p) => p.parentPhone === n || p.phone === n || p.payPhone === n).sort((a, b) => ORD[a.kind] - ORD[b.kind] || a.name.localeCompare(b.name, 'ko'));
}
// 누구 번호인지 (학부모 · 학생)
export const whose = (p, num) => { const n = digits(num); return p.parentPhone === n ? '학부모 번호' : p.phone === n ? '학생 번호' : p.payPhone === n ? '결제 안내 번호' : ''; };
export const line = (p) => (p.kind === 'cs' ? [p.grade || p.school, p.grade && p.school, p.consultDate && '상담 ' + p.consultDate] : [p.grade, p.classGroup || '반 미배정', p.teacherName && p.teacherName + 'T']).filter(Boolean).join(' · ');
