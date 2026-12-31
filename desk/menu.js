/* ═══════════════════════════════════════════════════════════
   업무 프로그램 메뉴판 — 메뉴 목록
   ※ 홈페이지 메뉴를 추가·변경하면 여기도 한 줄 맞춰 주세요
     · 관리부(관리자) 메뉴 = admin/js/nav.js 의 ADMIN_GROUPS  (id 가 같아야 바로 열림)
     · 선생님 메뉴        = teacher.html 의 GROUPS
   (2027.01.01) 묶음 이름 · 순서를 관리자 화면 메뉴판(nav.js 의 BOARD)과 같게 맞춤.
     · p = 볼 수 있는 권한 묶음 (nav.js ADMIN_GROUPS 의 id · 계정에 저장된 menuGroups 와 견줌). 없으면 묶음 id
     · 자리를 옮겨도 p 는 그대로 두어야 직원 메뉴가 사라지지 않음 · tamgmt(조교 관리)는 모두에게 보임
   각 메뉴를 누르면 홈페이지 해당 화면(admin.html#메뉴id / teacher.html#메뉴id)이 업무 창에 열림
   ═══════════════════════════════════════════════════════════ */
export const ADMIN_GROUPS = [
  { id: 'home', label: '오늘', color: '#5B3FA6', items: [
    { id: 'home', label: '관리부 홈 (달력)' },
    { id: '@today', label: '일일종합현황' },
    { id: '@chat', label: '메신저' },
  ] },
  { id: 'daily', label: '매일 할 일', color: '#0B7A6B', items: [
    { id: 'attendance', p: 'office', label: '학생 출결', k: '출석 결석 지각 등원 하원' },
    { id: 'absences', p: 'office', label: '결석 사유서', k: '결석 사유서 병결 전화 접수' },
    { id: 'homeworklog', p: 'office', label: '숙제 입력', k: '숙제 과제' },
    { id: 'pushclose', p: 'office', label: '알림 마감', k: '마감 푸시 숙제 알림 시험지 알림 HCS 반별' },
    { id: 'dailyreport', p: 'office', label: '관리부 마감', k: '마감 일일 업무보고' },
  ] },
  { id: 'student', label: '학생', color: '#4B3391', items: [
    { id: 'roster', p: 'student', label: '학생 관리', k: '학생 원생 등록 정보 계정 명단 삭제 퇴원' },   // (2027.01.01) 눌렀을 때 새 「학생 관리」가 열리게
    { id: 'timetable', p: 'student', label: '시간표', k: '수업시간 반별 숙제 체크 숙제 확인 진도 선생님별 학년별' },
    { id: 'signups', p: 'student', label: '가입 승인', k: '회원가입 승인 신규 신입생 간편가입' },
    { id: 'classsignup', p: 'office', label: '보충 · 특강 신청', k: '방학특강 보충 추가 클리닉 신청 정원 휴강 보강' },
    { id: 'videoenroll', p: 'office', label: '영상 수강신청', k: '영상강의 신청 이상 알림 시청' },
    { id: 'appstatus', p: 'student', label: '앱 설치 현황', k: '앱 설치 알림 푸시 미설치' },
    { id: 'consentstatus', p: 'student', label: '개인정보 동의', k: '동의서 이용동의 14세' },
    // 아래 다섯은 새 「학생 관리」에서 한꺼번에 할 수 없는 일이라 남겨 둠 (홈페이지 관리자 메뉴에는 없음 · 새 화면에 같은 기능이 생기면 뺌)
    { id: 'classassign', p: 'student', label: '반 배정', k: '반 반편성 분반' },
    { id: 'assign', p: 'student', label: '강의 배정', k: '수강 권한 태그' },
    { id: 'excel', p: 'student', label: '엑셀 일괄 등록', k: '엑셀 일괄 업로드' },
    { id: 'promotion', p: 'student', label: '일괄 진급', k: '학년 새학기' },
    { id: 'pwissue', p: 'student', label: '비밀번호 발급', k: '비번 암호 재발급' },
  ] },
  { id: 'consult', label: '상담', color: '#1B8A45', items: [
    { id: 'calldesk', p: 'student', label: '걸려온 전화', k: '상담 전화 문의 신규 수신 발신번호 수강료 커리큘럼 시간표' },
    { id: 'consult', p: 'consult', label: '상담 신청', k: '상담 문의 입학 QR 설문' },
    { id: 'phoneconsult', p: 'office', label: '학부모 앱 상담 요청', k: '전화상담 요청 전화 학부모 상담 답글' },
    { id: 'seminar', p: 'consult', label: '설명회 신청', k: '설명회 참석 명단' },
    { id: 'consultdeck', p: 'consult', label: '상담자료 관리', k: '상담자료 프레젠테이션 설명회 학교별' },
  ] },
  { id: 'contact', label: '학부모 연락', color: '#2F7FD6', items: [
    { id: 'parentnote', p: 'office', label: '학부모 개별 안내', k: '개별 안내 귀가 조퇴 컨디션 알림' },
    { id: 'parentmsg', p: 'office', label: '카톡·문자 발송', k: '학부모 발송 카톡 문자 앱 알림 솔라피' },
    { id: 'notice', p: 'notice', label: '공지사항', k: '공지 안내 알림 학부모 앱' },
    { id: 'homepopup', p: 'notice', label: '홈페이지 팝업', k: '팝업 배너' },
  ] },
  { id: 'reports', label: '수업 보고', color: '#C43A6E', items: [
    { id: 'weekly', p: 'reports', label: '주간성취도', k: '성취도 주간 점수' },
    { id: 'monthly', p: 'reports', label: '월말보고서', k: '월말 보고서 리포트' },
    { id: 'studyreport', p: 'reports', label: '월간 보고서 만들기', k: '학습보고서 생성 일일테스트 오답' },
    { id: 'progress', p: 'reports', label: '반별진도', k: '진도' },
    { id: 'satclinic', p: 'reports', label: '토요클리닉', k: '토요 클리닉 보충' },
    { id: 'examscore', p: 'reports', label: '시험 점수', k: '성적 기말고사 중간고사 내신 미입력 점수 입력' },
  ] },
  { id: 'records', label: '일정 · 기록', color: '#5B5BD6', items: [
    { id: 'schedule', p: 'notice', label: '학원 일정', k: '일정 달력 휴무 시험기간' },
    { id: 'meetingdocs', p: 'notice', label: '회의 자료', k: '회의 회의록 pdf' },
    { id: 'weeklylog', p: 'office', label: '주간업무일지', k: '업무일지 일지' },
    { id: 'records', p: 'office', label: '기록 조회', k: '기록 이력 지난' },
    { id: 'taatt', p: 'tamgmt', label: '조교 출근부', k: '조교 출근 퇴근 출퇴근 근무' },
    { id: 'covers', p: 'office', label: '교재 표지 · 안내문', k: '표지 안내문 인쇄' },
  ] },
  { id: 'billing', label: '수납', color: '#0E7490', items: [
    { id: '@bill:billstudent', label: '학생 수납 (테스트)', url: '/p-e02aac283561d66a.html#billstudent', k: '수납 결제 납입 미납 모의 카드 링크' },
    { id: '@bill:billtoday', label: '수납 현황 (테스트)', url: '/p-e02aac283561d66a.html#billtoday', k: '수납 현황 납부' },
    { id: '@bill:billunpaid', label: '납입·미납 조회 (테스트)', url: '/p-e02aac283561d66a.html#billunpaid', k: '미납 납입 조회' },
    { id: '@bill:billbooks', label: '교재 (테스트)', url: '/p-e02aac283561d66a.html#billbooks', k: '교재 판매 입고 재고' },
  ] },
  { id: 'library', label: '영상 · 자료실', color: '#8A3FB0', items: [
    { id: 'videos', p: 'video', label: '강의 목록', k: '강의 영상 비메오 업로드' },
    { id: 'weeklyclear', p: 'video', label: '주간 클리어', k: '주간클리어 weekly' },
    { id: 'apexvideo', p: 'video', label: '에이펙스 영상', k: '에이펙스 apex' },
    { id: 'exammaterials', p: 'video', label: '기말고사 자료', k: '기말 시험대비 exam 연합' },
    { id: 'pastexams', p: 'library', label: '기출문제', k: '기출 시험지 내신' },
    { id: 'textbooks', p: 'library', label: '시중교재', k: '교재 문제집' },
    { id: 'varreq', p: 'library', label: '변형문제 요청', emails: ['dncksfly@naver.com'], k: '변형 HCS' },
    { id: 'tamaterials', p: 'library', label: '조교 자료', k: '조교 숙제 답지' },
    // 아래 셋은 다른 메뉴에 같은 기능이 없어 남겨 둠 (홈페이지 관리자 메뉴에는 없음)
    { id: 'videocode', p: 'video', label: '영상 코드 조회', k: '코드 강의번호' },
    { id: 'watchstatus', p: 'video', label: '시청현황', k: '시청 수강현황' },
    { id: 'promo', p: 'video', label: '홍보영상', k: '홍보 로비' },
  ] },
  { id: 'settings', label: '원장 전용', color: '#475569', items: [
    { id: 'teachers', p: 'settings', label: '선생님 관리', k: '선생님 강사 조교 계정' },
    { id: 'adminmgmt', p: 'settings', label: '관리자 계정', k: '관리자 비밀번호 권한 역할' },
  ] },
];
// 관리부 계정 기본 노출 그룹 (admin/js/nav.js ROLE_PRESETS 와 같게)
export const ROLE_PRESETS = { master: null, office: ['home', 'student', 'billing', 'reports', 'consult', 'office', 'notice'] };

export const TEACHER_GROUPS = [
  { id: 'home', label: '오늘', color: '#5B3FA6', items: [
    { id: 'calendar', label: '일정 · 오늘 할 일' },
    { id: '@today', label: '일일종합현황' },
    { id: '@chat', label: '메신저' },
  ] },
  { id: 'reports', label: '보고서', color: '#159A8C', items: [
    { id: 'hwlog', label: '숙제 입력', k: '숙제 과제' },
    { id: 'weekly', label: '주간성취도', k: '성취도 중등' },
    { id: 'dailytest', label: '일일테스트', k: '시험지 오답', until: '2027-01-01T00:00:00+09:00' },   // 2027.1.1(한국 시간)부터 숨김
    { id: 'reportreview', label: '월간 보고서 확인', k: '보고서 검수 학습보고서' },
    { id: 'parentcomments', label: '학부모 댓글', k: '댓글 답글' },
    { id: 'parentnote', label: '학부모 개별 안내', k: '개별 안내 귀가 조퇴 컨디션 알림' },
    { id: 'monthly', label: '월말보고서', k: '월말' },
    // { id: 'tests', label: '누적테스트', k: '테스트 점수' },   // 2026.12.22 없앰
    { id: 'examscore', label: '시험 점수 입력', k: '기말고사 점수 내신' },
    { id: 'progress', label: '반별 진도', k: '진도' },
    { id: 'clinic', label: '토요클리닉', k: '토요 클리닉' },
  ] },
  { id: 'video', label: '영상', color: '#DC2626', items: [
    { id: 'videos', label: '강의 목록', k: '강의 영상' },
    { id: 'weeklyclear', label: '주간 클리어', k: '주간클리어 pdf' },
    { id: 'myroom', label: '보충강의실 업로드', k: '보충 업로드 비메오' },
    { id: 'watchstatus', label: '학생 시청현황', k: '시청' },
  ] },
  { id: 'library', label: '자료실', color: '#D97706', items: [
    { id: 'meetingdocs', label: '회의 자료', k: '회의' },
    { id: 'pastexams', label: '기출문제', k: '기출 시험지' },
    { id: 'textbooks', label: '시중교재', k: '교재 문제집' },
    { id: 'submaterials', label: '부교재 프린트', k: '부교재 프린트 학교별' },
    { id: 'varreq', label: '변형문제 요청', k: '변형' },
    { id: 'examorig', label: '기말고사 원본', k: '기말 원본 시험지' },
  ] },
  { id: 'manual', label: '매뉴얼', color: '#475569', items: [
    { id: 'manual', label: '전임강사 매뉴얼', k: '매뉴얼 안내' },
  ] },
];

export const TA_GROUPS = [
  { id: 'home', label: '오늘', color: '#5B3FA6', items: [
    { id: '@today', label: '일일종합현황' },
    { id: '@chat', label: '메신저' },
  ] },
  { id: 'ta', label: '조교 업무', color: '#159A8C', items: [
    { id: 'clinicroom', label: '클리닉실 현황', k: '클리닉' },
    { id: 'homework', label: '숙제 파일', k: '숙제 확인' },
    { id: 'answerkeys', label: '답지', k: '답지 교재' },
    { id: 'tasks', label: '작업물', k: '작업' },
    { id: 'satclinic', label: '토요 추가클리닉', k: '토요' },
  ] },
];
