// 시험 대비 페이지 닫기 (2026.12.25 · 2026년 2학기 기말고사 종료)
//  · 자료 · 질문 보기는 그대로, 올리기 · 질문하기 · 답변 · 삭제 화면만 숨김 (실제 차단은 서버 규칙 examOpen)
//  · 다시 열 때: 아래 EXAM_CLOSED 를 false 로, 서버 저장소 rules 의 examOpen() 두 곳과 functions/examVimeo.js 의 EXAM_CLOSED 도 함께 바꿈
const EXAM_CLOSED = true;
if (EXAM_CLOSED) {
  const st = document.createElement('style');
  st.textContent = '#uploadLink,#tabAnswer,#motivationTeacherBar,.motiv-delete,#panelBoard .hero-cta.solid,#panelAsk .form-card,#panelAnswer{display:none!important}'
    + '.exam-closed{max-width:640px;margin:0 auto 20px;padding:14px 16px;border:1px solid rgba(128,128,128,.35);border-radius:8px;text-align:center;font-size:.9rem;line-height:1.6}';
  document.head.appendChild(st);
  document.addEventListener('DOMContentLoaded', () => {
    const say = (t) => { const d = document.createElement('div'); d.className = 'exam-closed'; d.textContent = t; return d; };
    const q = document.querySelector('.qna-tabs');
    if (q) q.before(say('2026년 2학기 기말고사가 끝나 새 질문은 받지 않습니다. 등록된 질문과 답변은 계속 볼 수 있습니다.'));
    const up = document.querySelector('#authGate .auth-card');
    if (up && document.getElementById('fileInput')) up.innerHTML = '<div class="auth-title">자료 올리기가 끝났습니다</div><div class="auth-sub">2026년 2학기 기말고사가 끝나 자료 올리기를 닫았습니다.<br>올라온 자료는 자료실에서 계속 볼 수 있습니다.</div>';
  });
}
