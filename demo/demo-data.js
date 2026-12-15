/* 시연용 가짜 데이터 — 실제 학원·학생 정보 없음 (재원생 1,000명 자동 생성) */
(function(){
  let seed = 20261215;
  const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pad2 = n => String(n).padStart(2, '0');

  const TODAY = new Date();
  const DOW = TODAY.getDay();
  const DAYN = ['일','월','화','수','목','금','토'];

  const ACADEMY = { name: '데모수학학원', short: '데모', branches: { 1: '1관', 2: '2관' } };

  const TEACHERS = [
    { id:'t1', name:'김수학', b:1, lv:'고등', color:'#5B47C8' },
    { id:'t2', name:'이미적', b:1, lv:'고등', color:'#2F6FD6' },
    { id:'t3', name:'박기하', b:1, lv:'고등', color:'#0E9F8E' },
    { id:'t4', name:'정함수', b:1, lv:'중등', color:'#D9443A' },
    { id:'t5', name:'최방정', b:1, lv:'중등', color:'#C98A00' },
    { id:'t6', name:'한도형', b:1, lv:'중등', color:'#8E44AD' },
    { id:'t7', name:'윤연산', b:1, lv:'초등', color:'#E0782B' },
    { id:'t8', name:'강대수', b:2, lv:'고등', color:'#3B5BA9' },
    { id:'t9', name:'조확률', b:2, lv:'고등', color:'#1F9D63' },
    { id:'t10', name:'서벡터', b:2, lv:'중등', color:'#B4467A' },
    { id:'t11', name:'임비율', b:2, lv:'중등', color:'#7A6A1E' },
    { id:'t12', name:'오좌표', b:2, lv:'중등', color:'#2B8BB0' },
    { id:'t13', name:'신분수', b:2, lv:'초등', color:'#C2571A' }
  ];
  const GRADES = ['초5','초6','중1','중2','중3','고1','고2','고3'];
  const lvOf = g => g[0] === '초' ? '초등' : g[0] === '중' ? '중등' : '고등';

  // 반 만들기: 관마다 학년별 4개 반 (n-A 월수금 / n-B 화목·화목토)
  const CLASSES = [];
  const tIdx = {};
  [1,2].forEach(b => {
    GRADES.forEach(g => {
      const lv = lvOf(g);
      const pool = TEACHERS.filter(t => t.b === b && t.lv === lv);
      [1,2].forEach(n => ['A','B'].forEach(ab => {
        const key = b + lv; tIdx[key] = (tIdx[key] || 0) + 1;
        const t = pool[tIdx[key] % pool.length];
        const days = ab === 'A' ? [1,3,5] : [2,4];
        let start, len, clinic = null;
        if (lv === '초등') { start = n === 1 ? 15 : 16; len = 2; }
        else if (lv === '중등') { start = n === 1 ? 17 : 19; len = 2; clinic = start + 2; }
        else { start = n === 1 ? 18 : 20; len = 2; clinic = n === 1 ? 20 : 17; }
        CLASSES.push({
          id: `c${CLASSES.length + 1}`, b, grade: g, lv, name: `${g} ${n}-${ab}`, tid: t.id,
          days, start, len, clinic, sat: lv === '고등' && ab === 'B' ? { start: n === 1 ? 10 : 13, len: 3 } : null,
          prog: '', book: ''
        });
      }));
    });
  });

  const BOOKS = {
    '초등': [{ n:'자체교재 초등 연산', per:10 },{ n:'디딤돌 초등수학 응용', per:6 },{ n:'쎈 초등 6-2', per:8 }],
    '중등': [{ n:'개념원리 중2-2', per:6 },{ n:'쎈 중2-2', per:8 },{ n:'자체교재 중등 유형편', per:5 },{ n:'일품 중2-2', per:4 }],
    '고등': [{ n:'자체교재 공통수학2', per:5 },{ n:'쎈 대수', per:8 },{ n:'수학의 바이블 미적분1', per:4 },{ n:'자체교재 확률과 통계', per:5 }]
  };
  const PROG = {
    '초5':'분수의 곱셈','초6':'비례식과 비례배분','중1':'일차방정식의 활용','중2':'삼각형의 성질','중3':'이차함수의 그래프',
    '고1':'도형의 방정식','고2':'수열의 합','고3':'미적분 실전 모의 6회'
  };
  CLASSES.forEach(c => { c.book = pick(BOOKS[c.lv]).n; c.prog = PROG[c.grade]; });

  const SUR = '김김김이이이박박최정강조윤장임한오서신권황안송류홍전고문양손배백허남심노'.split('');
  const GIV = ['민준','서준','도윤','예준','시우','하준','주원','지호','지후','준우','현우','도현','건우','우진','선우','연우','유준','정우','승우','승현','시윤','준혁','은우','지환','서연','서윤','지우','서현','민서','하은','하윤','윤서','지유','지민','채원','수아','지아','다은','은서','예은','수빈','소율','예린','지원','유나','시은','가은','채은','윤아','하린','나연','민지','태윤','재민','성민','다인','예서','가윤','로운','이안'];
  const SCH = { '초':['한빛초','새솔초','푸른초','누리초','별빛초'], '중':['한빛중','새솔중','푸른중','누리중','은하중'], '고':['한빛고','새솔고','푸른고','누리고','은하여고','미래고'] };
  const phone = () => `010-${ri(2000,9999)}-${pad2(ri(0,99))}${pad2(ri(0,99))}`;

  // 오늘 수업이 있는 1관 중2 반 → 시연 대표 학생 반
  const featCls = CLASSES.find(c => c.b === 1 && c.grade === '중2' && (c.days.includes(DOW) || (c.sat && DOW === 6))) || CLASSES.find(c => c.b === 1 && c.grade === '중2');
  const sibCls = CLASSES.find(c => c.b === 1 && c.grade === '초6' && c.days.includes(DOW)) || CLASSES.find(c => c.b === 1 && c.grade === '초6');

  const STUDENTS = [];
  const weights = CLASSES.map(c => c.lv === '고등' ? 1.25 : c.lv === '중등' ? 1.1 : 0.7);
  const wsum = weights.reduce((a, b) => a + b, 0);
  function wclass(){ let r = rnd() * wsum; for (let i = 0; i < CLASSES.length; i++) { r -= weights[i]; if (r <= 0) return CLASSES[i]; } return CLASSES[0]; }
  function mkStudent(c, status){
    const g = c ? c.grade : pick(GRADES);
    const s = {
      id: `s${STUDENTS.length + 1}`, name: pick(SUR) + pick(GIV), gender: rnd() < .5 ? '남' : '여',
      grade: g, school: pick(SCH[g[0]]), b: c ? c.b : (rnd() < .55 ? 1 : 2), cid: c ? c.id : null,
      phone: phone(), pphone: phone(), status, joined: `20${ri(24,26)}.${pad2(ri(1,12))}.${pad2(ri(1,28))}`,
      hw: ri(55, 100), vod: ri(30, 100), att: ri(82, 100), score: ri(58, 100), solved: ri(180, 920), app: rnd() < .86
    };
    STUDENTS.push(s); return s;
  }
  for (let i = 0; i < 1000; i++) mkStudent(i === 0 ? featCls : i === 1 ? sibCls : wclass(), '재원');
  for (let i = 0; i < 52; i++) { const s = mkStudent(null, '퇴원'); s.cid = null; s.out = `2026.${pad2(ri(3,11))}.${pad2(ri(1,28))}`; }

  // 시연 대표 학생·형제
  Object.assign(STUDENTS[0], { name:'김민준', gender:'남', school:'한빛중', phone:'010-5521-7788', pphone:'010-2345-1234', hw:92, vod:84, att:98, score:91, solved:684, joined:'2025.03.04', app:true });
  Object.assign(STUDENTS[1], { name:'김서연', gender:'여', school:'한빛초', phone:'', pphone:'010-2345-1234', hw:88, vod:76, att:100, score:95, solved:512, joined:'2025.09.01', app:true });

  const FEATURED = { kid: STUDENTS[0], sib: STUDENTS[1], cls: featCls, teacher: TEACHERS.find(t => t.id === featCls.tid) };

  const ASSIST = [
    { id:'a1', name:'박조교', b:1, wage:12000, phone:'010-3311-2201' },
    { id:'a2', name:'이조교', b:1, wage:11000, phone:'010-3311-2202' },
    { id:'a3', name:'최조교', b:2, wage:12500, phone:'010-3311-2203' },
    { id:'a4', name:'정조교', b:2, wage:11000, phone:'010-3311-2204' }
  ];

  const COURSES = [
    { code:'26-M22-01', name:'중2-2 개념 완성', lv:'중등', lec:24, students:212 },
    { code:'26-WC-12', name:'주간 클리어 12주차 (중2)', lv:'중등', lec:6, students:241 },
    { code:'26-H1-07', name:'공통수학2 도형의 방정식', lv:'고등', lec:18, students:188 },
    { code:'26-H2-04', name:'대수 수열 심화', lv:'고등', lec:15, students:164 },
    { code:'26-FX-02', name:'기말고사 대비 특강', lv:'중등', lec:8, students:320 },
    { code:'26-E6-03', name:'초6 비례식 집중', lv:'초등', lec:10, students:96 }
  ];

  // 이번 주 일정
  const weekStart = new Date(TODAY); weekStart.setDate(TODAY.getDate() - DOW); weekStart.setHours(0,0,0,0);
  const EVENTS = [
    { d:1, b:1, t:'14:00', title:'신입생 상담', sub:'중1 학부모' },
    { d:1, b:2, t:'15:30', title:'신입생 상담', sub:'고1' },
    { d:2, b:0, t:'11:00', title:'강사 회의', sub:'기말 대비 일정' },
    { d:2, b:1, t:'16:00', title:'입학 테스트', sub:'중2' },
    { d:3, b:2, t:'14:00', title:'신입생 상담', sub:'초6' },
    { d:3, b:1, t:'17:30', title:'학부모 면담', sub:'고2 진로' },
    { d:4, b:1, t:'13:00', title:'신입생 상담', sub:'중3' },
    { d:4, b:2, t:'19:00', title:'설명회 리허설', sub:'' },
    { d:5, b:0, t:'10:00', title:'월말보고서 점검', sub:'관리부' },
    { d:5, b:2, t:'16:30', title:'입학 테스트', sub:'고1' },
    { d:6, b:1, t:'10:00', title:'겨울방학 설명회', sub:'중등부' },
    { d:6, b:2, t:'14:00', title:'신입생 상담', sub:'중2' }
  ];

  window.DD = { ACADEMY, TEACHERS, CLASSES, STUDENTS, BOOKS, ASSIST, COURSES, EVENTS, FEATURED, GRADES, TODAY, DOW, DAYN, weekStart, rnd, ri, pick, pad2 };

  // ───── 변경되는 시연 상태 (브라우저에 저장, 초기화 가능) ─────
  const KEY = 'demoAcademyState_v1';
  function nowHM(offsetMin){ const d = new Date(Date.now() - (offsetMin||0) * 60000); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function freshState(){
    seed = 777;
    const att = {};
    const todays = STUDENTS.filter(s => s.status === '재원' && classToday(s.cid));
    todays.forEach((s, i) => {
      if (s.id === STUDENTS[0].id || s.id === STUDENTS[1].id) return;
      const r = rnd();
      if (r < .55) att[s.id] = { in: nowHM(ri(10, 90)) };
      else if (r < .68) att[s.id] = { in: nowHM(ri(150, 200)), out: nowHM(ri(5, 40)) };
      else if (r < .73) att[s.id] = { abs: pick(['병결','타시험 대비','개인사유']) };
    });
    const k = STUDENTS[0];
    return {
      att,
      consults: [
        { id:'q1', at:'오늘 09:12', name:'이하윤', grade:'중1', school:'새솔중', phone:'010-4412-9087', b:1, memo:'방학 특강 문의', status:'상담생' },
        { id:'q2', at:'어제 21:40', name:'박준혁', grade:'고1', school:'푸른고', phone:'010-7781-2290', b:2, memo:'내신 대비반 희망', status:'상담생' },
        { id:'q3', at:'어제 18:05', name:'최유나', grade:'초6', school:'누리초', phone:'010-2290-4410', b:1, memo:'예비중 과정', status:'상담생' }
      ],
      signups: [
        { id:'g1', name:'한지민', grade:'중2', school:'한빛중', b:1, phone:'010-8890-1123', pphone:'010-6677-1123', via:'카카오 간편가입' },
        { id:'g2', name:'오시우', grade:'고2', school:'미래고', b:2, phone:'010-2231-8876', pphone:'010-9910-8876', via:'네이버 간편가입' },
        { id:'g3', name:'윤채원', grade:'초5', school:'별빛초', b:1, phone:'', pphone:'010-3345-0987', via:'휴대폰 인증 가입' }
      ],
      absForms: [
        { id:'f1', sid: STUDENTS[40].id, date:'오늘', reason:'병결', text:'감기로 병원 진료 예정입니다.', ok:false },
        { id:'f2', sid: STUDENTS[77].id, date:'내일', reason:'개인사유', text:'가족 행사로 결석합니다.', ok:false }
      ],
      hw: [
        { id:'h1', cid: FEATURED.cls.id, date:'지난 수업', book: FEATURED.cls.book, range:'p.34 ~ p.41', cnt:48, by: FEATURED.teacher.name },
        { id:'h2', cid: FEATURED.cls.id, date:'지난 수업', book:'문제은행 일일 테스트 (삼각형의 성질)', range:'20문항', cnt:20, by: FEATURED.teacher.name }
      ],
      hwDone: { h1: true },
      hwCheck: {},
      pushP: [
        { at:'어제 22:31', title:'숙제 안내', body:'김민준 학생 숙제 2건이 등록되었습니다.', seen:true },
        { at:'12/12 18:02', title:'주간성취도', body:'12월 2주차 주간성취도가 도착했습니다.', seen:true }
      ],
      pushS: [ { at:'어제 22:30', title:'숙제 알림', body:'새 숙제 2건이 등록되었습니다.', seen:true } ],
      weekly: { [k.id]: { und:'상', hw:'상', att:'상', note:'삼각형의 성질 단원 이해도가 높고, 서술형 풀이도 깔끔해졌습니다. 다음 주는 응용 유형 집중 예정입니다.', sent:true, week:'12월 2주차' } },
      monthly: { [k.id]: { open:true, month:'11월', note:'11월은 출석과 숙제 모두 성실했습니다. 기말고사 대비 실전 문제에서 시간 배분 연습을 이어가겠습니다.' } },
      comments: [
        { at:'12/12 20:14', who:'김민준 학부모', kind:'주간성취도', text:'항상 꼼꼼하게 봐주셔서 감사합니다.', reply:'' },
        { at:'12/11 19:02', who:'이도윤 학부모', kind:'결석 사유서', text:'병원 진료 후 보충 가능할까요?', reply:'토요일 11시 보충 안내드렸습니다.' },
        { at:'12/10 21:47', who:'박서현 학부모', kind:'월말보고서', text:'시험 점수 그래프가 보기 좋네요.', reply:'' }
      ],
      scores: {},
      memo: { [k.id]: '형제 김서연(초6) 함께 재원. 서술형 강화 희망.' },
      closed: {},
      goal: '한빛과학고',
      log: [
        { at: nowHM(3), who:'관리부', text:'1관 출결 체크 진행 중' },
        { at: nowHM(35), who: FEATURED.teacher.name + 'T', text:'숙제 입력 — ' + FEATURED.cls.name },
        { at: nowHM(80), who:'관리부', text:'상담 신청 1건 접수 (이하윤, 중1)' },
        { at: nowHM(140), who:'최방정T', text:'주간성취도 12명 제출' }
      ],
      taLog: null,
      sentLog: [],
      events: [],
      added: []
    };
  }
  function classToday(cid){
    const c = CLASSES.find(x => x.id === cid); if (!c) return false;
    return c.days.includes(DOW) || (DOW === 6 && !!c.sat);
  }
  function load(){
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.att) return s; } catch(e){}
    return freshState();
  }
  window.DS = load();
  window.saveDS = () => { try { localStorage.setItem(KEY, JSON.stringify(window.DS)); } catch(e){} };
  window.resetDS = () => { try { localStorage.removeItem(KEY); } catch(e){} window.DS = freshState(); };
  window.DD.classToday = classToday;
  window.DD.nowHM = nowHM;
})();
