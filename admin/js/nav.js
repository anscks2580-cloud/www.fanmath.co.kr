'use strict';
/* ═══════════════════════════════════════════════════════════
   관리자 메뉴 (첫 화면 전체 메뉴판 · 왼쪽 검색/최근 사용 · 역할별 노출)
   - (2026.12.22) 첫 화면 = 전체 메뉴판(#tab-board). 모든 메뉴를 묶음별로 한 화면에 펼침 → 아래 BOARD
   - 메뉴를 추가할 때: ① admin.html의 #legacyTabs에 기존 방식대로 버튼 한 줄
                     ② 아래 ADMIN_GROUPS의 알맞은 그룹에 항목 한 줄 (볼 수 있는 권한 기준)
                     ③ 아래 BOARD의 알맞은 묶음에 id 한 개 (빠뜨리면 메뉴판 「원장 전용」에 자동으로 붙음)
   - 메뉴 열기는 항상 숨겨진 기존 탭 버튼을 클릭하는 방식 → switchTab + 초기화 함수가
     예전과 똑같이 실행됩니다.
   ═══════════════════════════════════════════════════════════ */
(function () {
  const ADMIN_GROUPS = [
    { id: 'home', label: '오늘', icon: '', items: [
      { id: 'board', label: '전체 메뉴', desc: '모든 메뉴를 한눈에', keywords: [] },
      { id: 'home', label: '오늘 현황', desc: '할 일 · 제출 현황 · 상담 접수를 한눈에', keywords: ['홈', '대시보드', '오늘', '할일', '현황'] },
    ] },
    // 원무 프로그램 (2026.12.13) — 아카 「전체처리」를 대신하는 학생 관리 · 수납을 따로 묶음. 이름 「JOIN(조인) 시스템」: 조현주의 조(JO) + 승이(손승희)의 이(I) + 우찬 · 문찬 · 민건 · 채안의 ㄴ(N) — label 한 곳만 바꾸면 됨
    //   · 보이는 권한은 '학생' 묶음과 같음 (isVisible) · 반 · 수강료 설정은 수납 테스트 중이라 지정 계정에만
    { id: 'aca', label: 'JOIN 시스템', icon: '', items: [
      { id: 'roster', label: '학생 관리', desc: '입력 · 입학 · 전반 · 퇴원 · 복귀 · 정보 수정 · 메모 · 입학자료 · 강의 배정 (평촌관 · 산본관)', keywords: ['학생', '원생', '학생정보', '학생등록', '신규등록', '직접 등록', '입학', '전반', '퇴원', '복귀', '상담생', '계정', '학생계정', '명단', '삭제', '메모', '입학자료'] },
      { id: 'calldesk', label: '걸려온 전화', desc: '전화가 오면 학생 정보 · 신규 문의 입력 + 반별 시간표 · 진도 · 수강료 · 커리큘럼을 찾아보며 통화 (평촌관 · 산본관)', keywords: ['전화', '상담 전화', '전화상담', '전화문의', '신규', '문의', '발신번호', '수신', '학원비', '수강료', '커리큘럼', '백서'] },
      { id: 'timetable',   label: '시간표', desc: '평촌관 · 산본관 반별 시간표 · 수업 · 클리닉 (시간대별 · 선생님별 · 학년별) · 숙제 항목별 확인 → 학부모 앱 알림 · 반별 진도 · 수업 시간 설정', keywords: ['시간표', '수업시간', '수업 시간', '반별', '숙제', '숙제확인', '숙제 확인', '숙제체크', '숙제 현황', '진도', '반별진도', '선생님별', '학년별', '시간대별'] },
      { id: 'classes', label: '반 · 수강료 설정', emails: ['smc1823@nate.com', 'dncksfly@naver.com', 'aniyo227@naver.com'], desc: '반 만들기 · 반별 한 달 수강료 · 담임 · 반형태 (평촌관 · 산본관) — 입학 처리 때 이 수강료로 첫 수강료 발생', keywords: ['반', '반만들기', '반 만들기', '수강료', '반설정', '반 수강료', '수납', '원비'] },
    ] },
    { id: 'student', label: '학생', icon: '', items: [
      { id: 'signups', label: '가입 승인',      desc: '홈페이지에서 직접 가입한 학생 · 학부모 승인 (평촌관 · 산본관)', keywords: ['가입', '회원가입', '가입승인', '승인', '신규', '신입생', '카카오', '네이버', '구글', '간편가입'] },
      { id: 'appstatus', label: '앱 설치 현황',   desc: '선생님 · 관리부 · 조교 · 학생 · 학부모 정식 앱 설치 · 알림 켜짐 확인 (평촌관 · 산본관)', keywords: ['앱', '앱설치', '앱 설치', '설치', '알림', '푸시', '알람', '앱스토어', '플레이스토어', '설치현황', '미설치'] },
      { id: 'consentstatus', label: '개인정보 동의', desc: '학부모 · 학생 · 선생님 · 직원이 앱에서 누른 개인정보 동의 현황 · 엑셀 받기 (평촌관 · 산본관)', keywords: ['개인정보', '동의', '동의서', '이용동의', '개인정보 동의', '14세'] },
    ] },
    { id: 'reports', label: '수업 보고', icon: '', items: [
      { id: 'weekly',     bundle: '보고서', tab: '주간성취도', label: '주간성취도', desc: '선생님이 제출한 중등부 주간성취도', keywords: ['성취도', '주간', '주간성취도', '테스트', '점수', '성적'] },
      { id: 'progress',   bundle: '수업 기록', tab: '반별진도', label: '반별진도',   desc: '반별 수업 진도', keywords: ['진도', '반별진도', '진도표', '수업진도'] },
      { id: 'monthly',    bundle: '보고서', tab: '월말보고서', label: '월말보고서', desc: '선생님별 월말보고서 PDF', keywords: ['월말', '월말보고서', '보고서', '리포트', '학부모보고서', '월간'] },
      { id: 'studyreport', bundle: '보고서', tab: '월간 보고서 만들기', label: '월간 보고서 만들기', desc: '일일테스트 오답 → 학생별 월간 학습보고서', keywords: ['학습보고서', '학습보고서 생성', '보고서 생성', '일일테스트', '오답', '월간보고서', '성취도', '매쓰플랫', '등급'] },
      { id: 'satclinic',  bundle: '수업 기록', tab: '토요클리닉', label: '토요클리닉', desc: '토요 추가클리닉 보고', keywords: ['토요', '토요클리닉', '클리닉', '주말', '보충'] },
      { id: 'examscore',  bundle: '수업 기록', tab: '시험 점수', label: '시험 점수',   desc: '시험 점수 입력·조회 (관리부 입력 가능) · 시험 선택 · 평촌관/산본관 · 선생님별 · 미입력 확인', keywords: ['시험', '시험점수', '시험 점수', '점수', '성적', '기말고사', '기말', '중간고사', '중간', '내신', '미입력', '점수 입력'] },
    ] },
    { id: 'video', label: '영상', icon: '', items: [
      { id: 'videos',      bundle: '영상', tab: '강의 목록', label: '강의 목록',      desc: '영상 등록 · 태그 · 비메오 동기화 · 업로드', keywords: ['강의', '강의목록', '영상', '동영상', '폴더', '비메오', 'vimeo', '인강', '업로드'] },
      { id: 'weeklyclear', bundle: '영상', tab: '주간 클리어', label: '주간 클리어',    desc: '중1·중2·중3·고1·고2 주간 영상 + PDF 올리기 (선생님 페이지에서 PDF 내려받기)', keywords: ['주간', '주간클리어', '주간 클리어', 'weekly', 'weekly clear', '위클리', '중등', 'pdf', '자료', '업로드'] },
      { id: 'apexvideo',   bundle: '영상', tab: '에이펙스 영상', label: '에이펙스 영상',  desc: '에이펙스관 전용 영상', keywords: ['영상', '에이펙스', 'apex', '동영상'] },
      { id: 'exammaterials', bundle: '영상', tab: '기말고사 자료', label: '기말고사 자료', desc: '평촌 학원 연합 /exam 자료실 (비메오 영상 · PDF)', keywords: ['기말고사', '기말', '시험대비', '연합', 'exam', '자료실', '중간고사', '학원연합', '인어스', '에이펙스', '레몬'] },
    ] },
    { id: 'library', label: '자료실', icon: '', items: [
      { id: 'pastexams',   bundle: '교재 · 기출', tab: '기출문제', label: '기출문제', desc: '시험명 › 학년 › 지역 PDF (선생님 열람)', keywords: ['기출', '기출문제', '시험지', '내신', '중간고사', '기말고사', '학교시험', 'pdf', '군포', '안양', '의왕', '과천', '선생님 자료'] },
      { id: 'textbooks',   bundle: '교재 · 기출', tab: '시중교재', label: '시중교재', desc: '학교급 › 학년 › 교재 PDF (선생님·조교 열람)', keywords: ['시중교재', '교재', '문제집', '교재pdf', '쎈', '개념원리', '블랙라벨', 'pdf', '선생님 자료'] },
      { id: 'varreq',      bundle: '교재 · 기출', tab: '변형문제 요청', label: '변형문제 요청', desc: '선생님 변형문제 요청 검수 · 진행 상태 (지정 원장 계정만)', emails: ['dncksfly@naver.com'], keywords: ['변형', '변형문제', '변형 요청', '변형문제 요청', 'HCS', '문제 요청', '숫자 변경', '조건 변경'] },
      { id: 'tamaterials', bundle: '교재 · 기출', tab: '조교 자료', label: '조교 자료', desc: '숙제 업로드 · 조교 작업물 (답지는 시중교재)', keywords: ['조교', '조교자료', '자료', 'ta', '첨부', '숙제', '답지'] },
    ] },
    { id: 'consult', label: '상담', icon: '', items: [
      { id: 'consult',     label: '상담 신청',     desc: '홈페이지 · QR 상담 접수와 기록', keywords: ['상담', '상담신청', '문의', '입학', '신규상담', '접수', '상담지', '태블릿', '방문상담', 'qr', 'QR', '큐알', '상담 기록', '설문', '학부모 설문', '학생 설문', '학습 성향', '라운지', '상담 링크'] },
      { id: 'seminar',     label: '설명회 신청',   desc: '설명회 일정 · 접수 켜기/끄기 · 신청자 인원 (평촌관 · 산본관)', keywords: ['설명회', '설명회 신청', '설명회 인원', '참석', '참석 신청', '신청자', '인원', 'seminar'] },
      { id: 'consultdeck', label: '상담자료 관리', desc: '학부모 상담 프레젠테이션(중등·고등) · 설명회 자료 · 학교별 분석자료', keywords: ['상담자료', '상담 자료', '프레젠테이션', '학부모 상담', '중등 상담', '고등 상담', '설명회', '설명회 자료', '학교별 분석', '학교 분석', '분석자료', '기타 상담자료'] },
      { id: 'cleanup', label: '신청 정보 정리', emails: ['smc1823@nate.com', 'dncksfly@naver.com'], desc: '보관 기한이 지난 상담 · 수리논술 · 공개특강 · 설명회 신청 지우기 (평촌관 · 산본관 · 원장 계정만)', keywords: ['개인정보', '정리', '파기', '삭제', '보관 기간', '신청 정보'] },
    ] },
    { id: 'office', label: '관리부', icon: '', items: [
      { id: 'attendance',  label: '학생 출결',    desc: '미등원·지각 알림 · 출석 코드 · 출결 입력', keywords: ['미등원', '지각 알림', '미등원 알림', '출결', '출석', '결석', '지각', '조퇴', '출석부', '출석코드', '얼굴', '얼굴인식', '얼굴 등록', '키오스크', '아이패드', '입구'] },
      { id: 'absences',    label: '결석 사유서',  desc: '학부모 앱 제출 · 전화 접수 결석 사유서 확인 · 댓글 (평촌관 · 산본관)', keywords: ['결석', '사유서', '결석사유서', '결석 사유서', '사유', '병결', '전화 접수', '확인 댓글'] },
      { id: 'homeworklog', bundle: '학부모 알림', tab: '숙제 입력', label: '숙제 입력',    desc: '날짜별 반 숙제 기록 → 학부모 페이지', keywords: ['숙제', '과제', '숙제입력', '숙제취합', '숙제조사', '과제조사', '학부모'] },
      { id: 'phoneconsult', label: '학부모 앱 상담 요청', desc: '학부모가 담당 선생님께 보낸 전화상담 요청 · 답했는지 조회 (평촌관 · 산본관)', keywords: ['전화상담', '전화상담 요청', '상담 요청', '전화', '학부모 상담', '답글'] },
      { id: 'videoenroll', label: '영상 수강신청', desc: '영상강의 이상 신청 · 이상 시청 알림과 이유 · 학생별 신청 현황 · 알림 기준 (평촌관 · 산본관)', keywords: ['영상', '강의', '수강신청', '영상강의', '이상', '알림', '반복', '시청', '신청'] },
      { id: 'classsignup', label: '보충 · 특강 신청', desc: '보충 · 추가 클리닉 · 방학특강 — 학생 · 학부모가 앱에서 신청 · 신청 현황 · 확정과 앱 알림 (평촌관 · 산본관)', keywords: ['특강', '방학특강', '확정', '보충', '통합보충', '보충 신청', '클리닉 신청', '추가 클리닉', '신청', '정원', '휴강', '보강'] },
      { id: 'pushclose',   bundle: '학부모 알림', tab: '알림 마감', label: '알림 마감',    desc: '숙제 입력 · HCS 시험지 출제 알림을 반별로 확인하고 마감 때 학생 · 학부모에게 한 번에 (평촌관 · 산본관)', keywords: ['알림 마감', '알림마감', '마감', '푸시', '알림', '숙제 알림', '시험지 알림', 'HCS', '반별'] },
      { id: 'parentnote',  bundle: '학부모 알림', tab: '개별 안내', label: '학부모 개별 안내', desc: '학생 한 명의 학부모님께 바로 앱 알림 · 일찍 귀가 · 컨디션 등 (평촌관 · 산본관)', keywords: ['개별', '개별 안내', '학부모', '안내', '귀가', '조퇴', '컨디션', '알림', '앱'] },
      { id: 'parentmsg',   bundle: '학부모 알림', tab: '카톡·문자 발송', label: '카톡·문자 발송', desc: '숙제·출결·주간성취도·월말보고서 → 카톡 · 문자 (앱 알림도 함께)', keywords: ['학부모 발송', '카톡', '카카오', '알림톡', '문자', '발송', '학부모', '숙제', '출결', '주간성취도', '월말보고서', '등원', '하원', '알림', 'sms', '솔라피', '정산', '발송 비용', '잔액'] },
      { id: 'dailyreport', bundle: '업무일지', tab: '관리부 마감', label: '관리부 마감',  desc: '일일업무보고서 이미지 만들기', keywords: ['마감', '관리부', '일일', '일일업무', '업무보고', '일일보고'] },
      { id: 'weeklylog',   bundle: '업무일지', tab: '주간업무일지', label: '주간업무일지', desc: '주간 업무일지 작성', keywords: ['업무일지', '주간', '일지', '업무', '주간업무'] },
      { id: 'covers',      label: '교재 표지 · 안내문', desc: '교재 앞·뒤표지 글자 수정 · 저장 · PDF/PNG 내려받기', keywords: ['표지', '교재표지', '안내문', '앞표지', '뒤표지', '수컬', '커버', 'cover', '교재 디자인', '인쇄'] },
      { id: 'records',     bundle: '업무일지', tab: '기록 조회', label: '기록 조회',    desc: '지난 마감 · 일지 · 출결 기록', keywords: ['기록', '조회', '기록조회', '히스토리', '이력', '지난기록'] },
    ] },
    { id: 'notice', label: '공지 · 일정', icon: '', items: [
      { id: 'notice',    bundle: '공지', tab: '공지사항', label: '공지사항',      desc: '반별 · 학생별 · 전체 공지 (학부모 · 학생 · 선생님)', keywords: ['공지', '반별', '학생별', '공지사항', '안내', '알림', '학부모', '앱'] },
      { id: 'schedule',  bundle: '일정', tab: '학원 일정', label: '학원 일정',     desc: '휴무 · 시험기간 · 선생님 할 일', keywords: ['일정', '달력', '캘린더', '스케줄', '회의', '휴무', '휴강', '설명회', '시험기간', '할일', '할 일', '선생님 일정', '공휴일'] },
      { id: 'meetingdocs', bundle: '일정', tab: '회의 자료', label: '회의 자료',   desc: 'PDF 업로드 → 선생님 포털 미리보기', keywords: ['회의', '회의자료', '회의 자료', '회의록', '전체회의', '교무회의', '선생님 회의', 'pdf', '자료'] },
      { id: 'homepopup', bundle: '공지', tab: '홈페이지 팝업', label: '홈페이지 팝업', desc: '홈페이지 첫 화면 팝업', keywords: ['팝업', '홈페이지', '메인', '배너', 'popup', '공지팝업', '이벤트'] },
    ] },
    { id: 'settings', label: '설정', icon: '', items: [
      { id: 'teachers',  label: '선생님 관리', desc: '선생님 · 조교 계정', keywords: ['선생님', '강사', '조교', '교사', '선생님계정', '강사계정', 'teacher'] },
      { id: 'adminmgmt', label: '관리자 계정', desc: '관리자 계정 · 역할 · 비밀번호', keywords: ['관리자', '관리자계정', '비밀번호', '비번', '암호', '계정', '권한', '설정', '역할', 'admin'] },
    ] },
    // 조교 관리 (2026.12.12) — 출근부는 관리부 모두(조교 패드 기록 수정), 월급 정산은 원장 계정 2개만
    { id: 'tamgmt', label: '조교 관리', icon: '', items: [
      { id: 'taatt', bundle: '조교 관리', tab: '출근부',   label: '조교 출근부',   desc: '출결 패드 조교 출근 · 퇴근 기록 · 시간 고치기 · 빠진 날 추가 · 삭제 (평촌관 · 산본관)', keywords: ['조교', '출근', '퇴근', '출근부', '출퇴근', '근무', '근무일지', '클리닉'] },
      { id: 'tapay', bundle: '조교 관리', tab: '월급 정산', label: '조교 월급 정산', emails: ['smc1823@nate.com', 'dncksfly@naver.com'], desc: '15분 단위 반올림 · 조교별 시급 · 급여 · 소득세 3.3% · 실지급액 · 엑셀', keywords: ['조교', '월급', '급여', '정산', '시급', '소득세', '3.3', '실지급', '인건비'] },
    ] },
  ];

  // 첫 화면 메뉴판 묶음 (2026.12.22) — 보이는 자리만 정함. 볼 수 있는 권한은 위 ADMIN_GROUPS 의 묶음 · emails 를 그대로 따름
  //   · (2027.01.01) 11묶음 → 하는 일 순서로 6묶음 + 원장님께만 보이는 2묶음. 계정에 저장된 권한(menuGroups)은 ADMIN_GROUPS 의 id 라서 여기 이름 · 자리를 바꿔도 그대로
  //   · 업무 프로그램 메뉴(desk/menu.js)도 같은 묶음 · 같은 이름으로 맞춰 둠 → 바꿀 때 함께
  const BOARD = [
    { label: '매일 할 일',    color: '#0B7A6B', ids: ['attendance', 'absences', 'homeworklog', 'pushclose', 'dailyreport'] },
    { label: '학생',          color: '#4B3391', ids: ['roster', 'timetable', 'signups', 'classsignup', 'videoenroll', 'appstatus', 'consentstatus'] },
    { label: '상담',          color: '#1B8A45', ids: ['calldesk', 'consult', 'phoneconsult', 'seminar', 'consultdeck'] },
    { label: '학부모 연락',   color: '#2F7FD6', ids: ['parentnote', 'parentmsg', 'notice', 'homepopup'] },
    { label: '수업 보고',     color: '#C43A6E', ids: ['weekly', 'monthly', 'studyreport', 'progress', 'satclinic', 'examscore'] },
    { label: '일정 · 기록',   color: '#5B5BD6', ids: ['schedule', 'meetingdocs', 'weeklylog', 'records', 'taatt', 'covers'] },
    { label: '영상 · 자료실', color: '#8A3FB0', ids: ['videos', 'weeklyclear', 'apexvideo', 'exammaterials', 'pastexams', 'textbooks', 'varreq', 'tamaterials'] },
    { label: '원장 전용',     color: '#475569', ids: ['classes', 'tapay', 'teachers', 'adminmgmt', 'cleanup'] },
    { label: '바로가기',      color: '#2B2938', ids: [], links: [['HCS 문제은행', 'hcs/'], ['학원 홈페이지', 'index.html']] },   // (2027.01.01) 「출결 패드」(checkin-pad.html) 뺌 — 입구 기기 계정만 쓰는 화면이라 관리부가 누르면 로그아웃만 됨
  ];
  const BOARD_TAG = { roster: '전체처리' };   // 메뉴 이름 옆 작은 글씨 (아카에서 쓰던 이름)

  // 묶음 메뉴 (2026.12.05) — 같은 그룹에서 bundle 이 같은 메뉴는 사이드바에 한 줄로 합치고,
  //   열면 화면 맨 위에 탭(tab 이름)으로 나눠 보여 줌 → 한 번에 한 화면만 (아래로 쭉 이어지지 않게)
  // 메뉴에서 뺀 탭 (2026.12.05) — 기존 화면 코드는 그대로 두고 메뉴에만 안 보이게 함
  //   · 반 배정 · 강의 배정 · 엑셀 일괄 등록 · 일괄 진급 · 비밀번호 발급 · 영상 코드 조회 · 홍보영상
  //   · 클리닉실 → 조교 페이지에서만 사용
  //   · 시청현황 → 학생 관리 › 학생 목록에서 학생을 누르면 열림
  //   · 학생 관리(예전 학생 목록) · 학생 직접 등록 → 2026.12.12 새 「학생 관리」 화면(roster.html, 메뉴 id roster)으로 대체
  //   · 설명회 신청 → 나중에 쓸 때 아래 목록에서 'seminar'만 지우고 상담 그룹에 메뉴 한 줄 다시 넣으면 됨
  const HIDDEN_MENUS = ['students', 'newstudent', 'classassign', 'assign', 'excel', 'promotion', 'pwissue', 'clinicroom', 'videocode', 'watchstatus', 'promo'];   // (2026.12.16) 설명회 신청 다시 열음

  // 역할별 기본 노출 그룹 (null = 전체). 계정마다 menuGroups로 직접 지정하면 그게 우선.
  const ROLE_PRESETS = {
    master: null,
    office: ['home', 'student', 'reports', 'consult', 'office', 'notice'],   // 수업 보고 포함 (2026.10.30)
  };
  const ROLE_LABELS = { master: '원장', office: '관리부' };

  const RECENT_KEY = 'swc_admin_recent_menus';
  const RECENT_MAX = 6;
  const $ = (id) => document.getElementById(id);

  const legacy = $('legacyTabs'), groupsEl = $('adGroups'), side = $('adSide');
  if (!legacy || !groupsEl || !side) return;

  const items = [];
  const itemById = {};
  const groupById = {};
  ADMIN_GROUPS.forEach((g) => { groupById[g.id] = g; g.items.forEach((m) => { m.group = g.id; items.push(m); itemById[m.id] = m; }); });

  function legacyBtn(id) {
    return legacy.querySelector('.admin-tab[onclick^="switchTab(\'' + id + '\'"]');
  }
  // 등록 안 된 기존 버튼이 있으면 '설정' 그룹에 임시로 추가 (누락 방지)
  legacy.querySelectorAll('.admin-tab').forEach((btn) => {
    const mt = (btn.getAttribute('onclick') || '').match(/switchTab\('([^']+)'/);
    if (!mt || itemById[mt[1]] || HIDDEN_MENUS.includes(mt[1])) return;
    const m = { id: mt[1], label: btn.textContent.replace(/^[^가-힣A-Za-z0-9]+/, '').trim(), keywords: [], group: 'settings' };
    groupById.settings.items.push(m); items.push(m); itemById[m.id] = m;
    console.warn('[메뉴] ADMIN_GROUPS에 없는 탭을 설정 그룹에 임시 배치:', m.id);
  });

  // 로그인 계정의 역할을 확인하기 전에는 '오늘'만 보여줌 (전체 메뉴가 잠깐 보였다가 사라지는 깜빡임 방지)
  let visibleGroups = ['home'];
  let current = 'board';
  const inDesk = window.parent !== window;   // 업무 프로그램 창 안 (메뉴판 · 뒤로는 그 프로그램 것을 씀)

  // 메뉴판에 안 적힌 메뉴는 「원장 전용」 묶음에 자동으로 붙임 (누락 방지)
  const boardOf = {};
  BOARD.forEach((b) => { b.ids = b.ids.filter((id) => itemById[id]); b.ids.forEach((id) => { boardOf[id] = b; }); });
  const etc = BOARD.find((b) => b.label === '원장 전용');
  items.forEach((m) => { if (m.group !== 'home' && !boardOf[m.id]) { etc.ids.push(m.id); boardOf[m.id] = etc; console.warn('[메뉴] BOARD에 없는 메뉴를 원장 전용 묶음에 배치:', m.id); } });

  function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function isVisible(groupId) { if (groupId === 'aca') groupId = 'student'; return groupId === 'home' || groupId === 'tamgmt' || !visibleGroups || visibleGroups.includes(groupId); }   // 조교 관리는 계정(emails)으로만 가림
  // 특정 계정에만 보이는 메뉴 (emails)
  function itemAllowed(m) { if (!m || !Array.isArray(m.emails)) return true; const e = String((window.currentAdmin || {}).email || '').toLowerCase(); return m.emails.includes(e); }

  const canSee = (m) => !!m && isVisible(m.group) && itemAllowed(m);
  const boardItems = (b) => b.ids.map((id) => itemById[id]).filter(canSee);
  // 빨간 숫자 표시 (예: 가입 승인 대기) — signups.js 가 adminSetBadge('signups', n) 호출
  const searchEl0 = $('menuSearch');
  function norm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ''); }
  const badges = {};
  const badgeHtml = (n) => n ? '<b class="ad-badge" style="margin-left:6px;background:#D64545;color:#fff;border-radius:9px;padding:1px 7px;font-size:11px;">' + n + '</b>' : '';
  window.adminSetBadge = (id, n) => { badges[id] = n || 0; render(); };

  // ── 왼쪽(전체 메뉴 · 오늘 현황 · 최근 사용) + 첫 화면 메뉴판 그리기 ──
  const RECENT_SIDE_MAX = 5;
  function render() { renderSide(); renderBoard(); renderPins(); syncActive(); }
  function renderSide() {
    const nav = (id, label) => '<button type="button" class="bd-nav' + (id === current ? ' on' : '') + '" data-open="' + id + '"' + (id === current ? ' aria-current="page"' : '') + '>' + esc(label) + badgeHtml(badges[id]) + '</button>';
    const rec = readRecent().filter((id) => canSee(itemById[id])).slice(0, RECENT_SIDE_MAX);
    groupsEl.innerHTML = nav('board', '전체 메뉴') + nav('home', '오늘 현황') +
      (rec.length ? '<div class="bd-rec">최근 사용</div>' + rec.map((id) => nav(id, itemById[id].label)).join('') : '');
  }
  function renderBoard() {
    const el = $('bdGrid'); if (!el) return;
    const q = searchEl0 ? norm(searchEl0.value) : '';
    let no = 0;
    el.innerHTML = BOARD.map((b) => {
      const ms = boardItems(b);
      if (!ms.length && !b.links) return '';
      if (!b.links) no++;   // 바로가기는 번호 없이
      const hit = (m) => !q ? '' : [m.label, m.desc, b.label, BOARD_TAG[m.id]].concat(m.keywords || []).some((k) => norm(k).includes(q)) ? ' hit' : ' dim';
      return '<div class="bd-g"><h3 style="background:' + b.color + '">' + (b.links ? '' : no + '. ') + esc(b.label) + '</h3>' +
        ms.map((m) => '<button type="button" class="bd-i' + hit(m) + '" data-open="' + m.id + '"><span>' + esc(m.label) + '</span>' + (BOARD_TAG[m.id] ? '<em>' + esc(BOARD_TAG[m.id]) + '</em>' : '') + badgeHtml(badges[m.id]) + '</button>').join('') +
        (b.links || []).map((l) => '<a class="bd-i' + (q ? (norm(l[0]).includes(q) ? ' hit' : ' dim') : '') + '" href="' + l[1] + '">' + esc(l[0]) + '</a>').join('') + '</div>';
    }).join('');
  }
  // 이번 주 일정 달력은 하나뿐이라, 전체 메뉴 · 오늘 현황 중 열린 화면으로 옮겨 붙임
  function placeCalendar() {
    const cal = $('ocCard'); if (!cal) return;
    if (current === 'board') { const s = $('bdCal'); if (s && cal.parentNode !== s) s.appendChild(cal); }
    else if (current === 'home') { const g = document.querySelector('#tab-home .hm-grid'); if (g && cal.parentNode !== g) g.prepend(cal); }
  }

  function syncActive() {
    const m = itemById[current]; if (!m) return;
    const b = boardOf[m.id];
    const title = $('adTopTitle'); if (title) title.textContent = b ? b.label + ' › ' + m.label : m.label;
    const crumb = $('adCrumb'); if (crumb) crumb.style.display = 'none';   // 위쪽 줄(renderBar)이 대신함
    renderBar(m, b);
    renderPins();
    placeCalendar();
    document.title = (m.id === 'board' ? '관리자' : m.label + ' | 관리자') + ' | 송우찬수학학원';
  }

  // ── 연 화면 맨 위 줄: 「전체 메뉴로」 + 같은 묶음의 다른 메뉴 ──
  function renderBar(m, b) {
    const bar = $('adBar'); if (!bar) return;
    bar.hidden = m.id === 'board' || (inDesk && !b);
    if (bar.hidden) { bar.innerHTML = ''; return; }
    bar.innerHTML = (inDesk ? '' : '<button type="button" class="back" data-open="board">전체 메뉴로</button>') +
      '<b>' + esc(b ? b.label : m.label) + '</b>' +
      (b ? boardItems(b).map((x) => '<button type="button" class="m' + (x.id === m.id ? ' on' : '') + '" data-open="' + x.id + '">' + esc(x.label) + badgeHtml(badges[x.id]) + '</button>').join('') : '');
    const on = bar.querySelector('.on'); if (on && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = on.offsetLeft - 60;
  }

  // ── 메뉴 열기: 숨겨진 기존 탭 버튼 클릭 → 기존 onclick(switchTab + 초기화) 실행 ──
  function openMenu(id, opts = {}) {
    if (id === 'students') id = 'roster';   // (2027.01.01) 오늘 현황 등에 남은 예전 「학생 관리」 단추 → 새 화면으로 (눌러도 안 열리던 문제)
    const m = itemById[id]; if (!m) return;
    if ((!isVisible(m.group) || !itemAllowed(m)) && !opts.force) { showToastSafe('이 계정에서는 열 수 없는 메뉴입니다'); return; }
    const btn = legacyBtn(id); if (!btn) return;
    btn.click();
    closeDrawer();
    if (!opts.keepScroll) window.scrollTo({ top: 0 });
  }

  // switchTab을 감싸서 어떤 경로로 탭이 바뀌어도 사이드바가 따라오게
  const origSwitch = window.switchTab;
  const backStack = [];   // 아이폰 앱 「뒤로」 버튼용 — 지나온 메뉴 (app-back.js)
  let goingBack = false;
  window.switchTab = function (id, btn) {
    const prev = current;
    origSwitch(id, btn || legacyBtn(id));
    current = id;
    if (!goingBack && prev && prev !== id) { backStack.push(prev); if (backStack.length > 30) backStack.shift(); }
    syncActive();
    if (id !== 'home' && id !== 'board') pushRecent(id);
    renderSide();
    // (2026.12.22) 메뉴를 열 때마다 방문 기록을 남겨, 인터넷 창의 「뒤로 가기」가 홈페이지가 아니라 바로 전 메뉴로 돌아가게 함
    //   · 뒤로/앞으로로 온 경우(주소가 이미 그 메뉴)와 업무 프로그램 창 안에서는 기록을 더 남기지 않음
    try {
      const same = (location.hash.replace('#', '') || 'board') === id;
      history[same || inDesk ? 'replaceState' : 'pushState'](null, '', '#' + id);
    } catch (e) {}
    if (window.SWCBack) SWCBack.update();
  };
  window.adminOpenMenu = (id) => openMenu(id);
  if (window.SWCBack) SWCBack.register({
    canBack: () => current !== 'board',
    back: () => { goingBack = true; try { openMenu(backStack.pop() || 'board', { force: true }); } finally { goingBack = false; } },
  });
  window.adminMenuLabel = (id) => { const m = itemById[id]; return m ? (groupById[m.group].label + ' › ' + m.label) : id; };
  window.adminMenuVisible = (id) => { const m = itemById[id]; return !!m && isVisible(m.group); };
  window.adminGroupVisible = (gid) => isVisible(gid);
  window.adminGroupList = () => ADMIN_GROUPS.filter((g) => g.id !== 'home' && g.id !== 'aca').map((g) => ({ id: g.id, label: g.label, icon: g.icon, items: g.items.map((m) => m.label) }));
  window.adminRolePresets = () => ROLE_PRESETS;
  window.adminRoleLabel = (r) => ROLE_LABELS[r] || ROLE_LABELS.master;

  // ── 최근 사용 ──
  function readRecent() { try { const a = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(a) ? a.filter((x) => itemById[x]) : []; } catch (e) { return []; } }
  function pushRecent(id) {
    const list = [id].concat(readRecent().filter((x) => x !== id)).slice(0, RECENT_MAX);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch (e) {}
  }
  window.adminRecentMenus = () => readRecent().filter((id) => isVisible(itemById[id].group)).map((id) => ({ id, label: itemById[id].label, group: groupById[itemById[id].group].label }));

  // ── 고정 메뉴 (2026.12.22) — 위쪽 줄 「전체 메뉴」 옆. 계정마다 따로 저장(admins 문서 pinnedMenus)이라 다른 컴퓨터에서도 그대로 ──
  let pins = [];
  const pinsEl = $('adPins'), pinPanel = $('adPinPanel'), pinAdd = $('adPinAdd');
  function renderPins() {
    if (!pinsEl) return;
    pinsEl.innerHTML = pins.filter((id) => canSee(itemById[id])).map((id) => '<button type="button" class="ad-pin' + (id === current ? ' on' : '') + '" data-open="' + id + '"' + (id === current ? ' aria-current="page"' : '') + '>' + esc(itemById[id].label) + badgeHtml(badges[id]) + '</button>').join('');
  }
  function renderPinPanel() {
    pinPanel.innerHTML = '<div class="pp-h"><b>위쪽에 고정할 메뉴</b><span>고른 순서대로 놓입니다</span><button type="button" data-pin-close>닫기</button></div><div class="pp-b">' +
      BOARD.map((b) => { const ms = boardItems(b); return ms.length ? '<div><h4 style="color:' + b.color + '">' + esc(b.label) + '</h4>' + ms.map((m) => '<label><input type="checkbox" value="' + m.id + '"' + (pins.includes(m.id) ? ' checked' : '') + '>' + esc(m.label) + '</label>').join('') + '</div>' : ''; }).join('') + '</div>';
  }
  function togglePinPanel(on) { if (on) renderPinPanel(); pinPanel.hidden = !on; pinAdd.setAttribute('aria-expanded', String(on)); }
  let pinSave = Promise.resolve();
  if (pinsEl && pinPanel && pinAdd) {
    pinAdd.addEventListener('click', () => togglePinPanel(pinPanel.hidden));
    pinPanel.addEventListener('click', (e) => { if (e.target.closest('[data-pin-close]')) togglePinPanel(false); });
    pinPanel.addEventListener('change', (e) => {
      const id = e.target.value, me = window.currentAdmin;
      if (!itemById[id] || !me || !me.uid) return;
      pins = pins.filter((x) => x !== id); if (e.target.checked) pins.push(id);
      me.pinnedMenus = pins.slice(); renderPins();
      const list = pins.slice();
      pinSave = pinSave.then(() => updateDoc(doc(db, 'admins', me.uid), { pinnedMenus: list })).catch((err) => { console.warn('[고정 메뉴]', err); showToastSafe('고정 메뉴를 저장하지 못했습니다. 다시 눌러 주세요'); });
    });
    document.addEventListener('click', (e) => { if (!pinPanel.hidden && !pinPanel.contains(e.target) && !pinAdd.contains(e.target)) togglePinPanel(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pinPanel.hidden) { togglePinPanel(false); pinAdd.focus(); } });
  }

  // ── 역할별 노출 (로그인 확인 직후 core에서 admin:profile 이벤트) ──
  function applyProfile() {
    const a = window.currentAdmin || {};
    const role = ROLE_LABELS[a.role] ? a.role : 'master';
    const custom = Array.isArray(a.menuGroups) ? a.menuGroups.filter((g) => groupById[g]) : [];
    visibleGroups = custom.length ? custom : ROLE_PRESETS[role];
    pins = Array.isArray(a.pinnedMenus) ? a.pinnedMenus.filter((id) => itemById[id]) : [];
    render();
    const badge = $('adRoleBadge'); if (badge) badge.textContent = ROLE_LABELS[role] + (custom.length ? ' · 직접 지정' : '');
    const who = $('adSideWho'); if (who) who.textContent = a.name || a.email || '';
    const nameEl = $('adminName'); if (nameEl) nameEl.textContent = (a.name ? a.name + ' · ' : '') + ROLE_LABELS[role];
    document.querySelectorAll('#tab-home [data-group]').forEach((card) => { card.hidden = !isVisible(card.dataset.group); });
    // 지금 열려 있는 메뉴가 숨겨졌다면 홈으로
    if (!canSee(itemById[current])) openMenu('board', { force: true });
  }
  window.addEventListener('admin:profile', applyProfile);
  // 이 파일이 늦게 받아져서 로그인 확인(admin:profile)이 먼저 끝나 버린 경우 → 지금 바로 메뉴를 그림 (메뉴가 안 보이던 문제)
  if (window.currentAdmin && window.currentAdmin.uid) applyProfile();

  // 로그인 확인 뒤 데이터까지 준비되면: 주소의 #메뉴로 이동 (새로고침해도 같은 메뉴 유지)
  function onAdminReady() {
    const want = (location.hash || '').replace('#', '');
    if (want === 'home' && !inDesk) return;   // 예전 첫 화면 주소로 들어와도 전체 메뉴부터
    if (want && want !== current && itemById[want] && isVisible(itemById[want].group)) openMenu(want, { keepScroll: true });
    else if (inDesk && HIDDEN_MENUS.includes(want) && legacyBtn(want)) legacyBtn(want).click();   // (2027.01.01) 업무 프로그램에만 있는 메뉴(일괄 진급 등)를 맨 처음 눌러도 바로 열리게
  }
  window.addEventListener('admin:ready', onAdminReady);
  if (window.__adminReady) onAdminReady();   // 이미 준비가 끝난 뒤에 이 파일이 실행된 경우
  // 업무 프로그램(메뉴판)에서 다른 메뉴를 누르면 주소의 #메뉴만 바뀜 → 그 메뉴 열기
  window.addEventListener('hashchange', () => {
    const want = (location.hash || '').replace('#', '') || 'board';
    if (want === current) return;
    if (itemById[want]) openMenu(want);
    else if (HIDDEN_MENUS.includes(want) && legacyBtn(want)) legacyBtn(want).click();   // 메뉴에는 없지만 다른 화면에서 여는 화면(시청현황 등)
  });

  // ── 검색 ──
  const searchEl = $('menuSearch'), resultsEl = $('menuResults');
  let results = [], activeIdx = -1;
  function runSearch() {
    renderBoard();   // 메뉴판에서도 맞는 메뉴를 노랗게 표시
    const raw = searchEl.value.trim(), q = norm(raw);
    if (!q) { resultsEl.hidden = true; resultsEl.innerHTML = ''; results = []; groupsEl.hidden = false; return; }
    results = items.filter((m) => m.id !== 'board' && canSee(m)).map((m) => {
      const label = norm(m.label), g = norm((boardOf[m.id] || groupById[m.group]).label);
      let score = 0;
      if (label.startsWith(q)) score = 100; else if (label.includes(q)) score = 80;
      else if ((m.keywords || []).some((k) => norm(k).startsWith(q))) score = 60;
      else if ((m.keywords || []).some((k) => norm(k).includes(q))) score = 40;
      else if (g.includes(q) || norm(m.desc).includes(q)) score = 20;
      return { m, score };
    }).filter((r) => r.score > 0).sort((a, b) => b.score - a.score).slice(0, 8);
    groupsEl.hidden = true; resultsEl.hidden = false; activeIdx = results.length ? 0 : -1;
    if (!results.length) { resultsEl.innerHTML = '<div class="ad-result-empty">일치하는 메뉴가 없어요</div>'; return; }
    resultsEl.innerHTML = results.map((r, i) => {
      const lb = esc(r.m.label), hi = raw ? lb.replace(new RegExp(raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), (x) => '<mark>' + x + '</mark>') : lb;
      return '<div class="ad-result' + (i === activeIdx ? ' active' : '') + '" data-i="' + i + '"><span>' + hi + '<small>' + esc((boardOf[r.m.id] || groupById[r.m.group]).label) + (r.m.desc ? ' · ' + esc(r.m.desc) : '') + '</small></span></div>';
    }).join('');
  }
  function clearSearch() { searchEl.value = ''; runSearch(); }
  searchEl.addEventListener('input', runSearch);
  searchEl.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { clearSearch(); searchEl.blur(); return; }
    if (!results.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); activeIdx = (activeIdx + 1) % results.length; }
    else if (e.key === 'ArrowUp') { e.preventDefault(); activeIdx = (activeIdx - 1 + results.length) % results.length; }
    else if (e.key === 'Enter') { e.preventDefault(); if (activeIdx >= 0) { openMenu(results[activeIdx].m.id); clearSearch(); } return; }
    else return;
    resultsEl.querySelectorAll('.ad-result').forEach((el, i) => el.classList.toggle('active', i === activeIdx));
  });
  resultsEl.addEventListener('click', (e) => { const el = e.target.closest('.ad-result'); if (!el) return; openMenu(results[+el.dataset.i].m.id); clearSearch(); });
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
    if ((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
      e.preventDefault(); openDrawer(); searchEl.focus(); searchEl.select();
    }
  });

  // ── 모바일 드로어 ──
  const menuBtn = $('adMenuBtn'), backdrop = $('adBackdrop');
  function openDrawer() { if (window.innerWidth < 1024) document.body.classList.add('ad-side-open'); }
  function closeDrawer() { document.body.classList.remove('ad-side-open'); }
  menuBtn && menuBtn.addEventListener('click', () => document.body.classList.toggle('ad-side-open'));
  backdrop && backdrop.addEventListener('click', closeDrawer);
  window.addEventListener('resize', () => { if (window.innerWidth >= 1024) closeDrawer(); });

  // 홈 카드의 "… ›" 버튼
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b && b.dataset.open) openMenu(b.dataset.open); });

  function showToastSafe(msg) { if (typeof window.showToast === 'function') window.showToast(msg); else alert(msg); }

  render();
})();
