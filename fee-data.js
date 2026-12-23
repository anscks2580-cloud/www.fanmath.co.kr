/* 관별 교습비 — 수강료 안내(fee.html)와 온라인 결제(order.html)가 같이 씀.
 * 금액은 여기만 고치면 두 화면이 같이 바뀝니다.
 */
(function () {
  'use strict';
  // 교습비 (원). fee 를 숫자로 넣으면 표가 나옵니다. total 은 총 교습시간, unit 은 징수 단위(월 · 4주)
  var ASOF = { '평촌관': '2026년 8월 24일', '산본관': '' };
  var FEES = {
    // 평촌관: 2026년 8월 24일 교습비등 게시표(교육지원청 등록) 기준
    '평촌관': [
      { course: '초등수학A', time: '120분 × 주 3회', total: '1,548분', unit: '월', fee: 320000 },
      { course: '초등수학B', time: '120분 × 주 3회', total: '1,548분', unit: '월', fee: 300000 },
      { course: '중등수학A', time: '150분 × 주 3회', total: '1,935분', unit: '월', fee: 430000 },
      { course: '중등수학B', time: '150분 × 주 3회', total: '1,935분', unit: '월', fee: 410000 },
      { course: '중등수학C', time: '210분 × 주 2회', total: '1,806분', unit: '월', fee: 410000 },
      { course: '중등수학D', time: '150분 × 주 3회', total: '1,935분', unit: '월', fee: 390000 },
      { course: '중등수학S', time: '90분 × 주 3회', total: '1,161분', unit: '월', fee: 220000 },
      { course: '중등수학W', time: '150분 × 주 3회', total: '1,935분', unit: '월', fee: 260000 },
      { course: '고등수학A', time: '180분 × 주 3회', total: '2,322분', unit: '월', fee: 480000 },
      { course: '고등수학B', time: '180분 × 주 3회', total: '2,322분', unit: '월', fee: 460000 },
      { course: '고등수학C', time: '180분 × 주 1회', total: '774분', unit: '월', fee: 150000 },
      { course: '고등수학D', time: '180분 × 주 1회', total: '774분', unit: '월', fee: 130000 },
      { course: '고등수학S1', time: '90분 × 주 3회', total: '1,161분', unit: '월', fee: 240000 },
      { course: '고등수학S2', time: '90분 × 주 3회', total: '1,161분', unit: '월', fee: 260000 },
      { course: '고등수학W1', time: '90분 × 주 3회', total: '1,161분', unit: '월', fee: 280000 },
      { course: '고등수학W2', time: '100분 × 주 3회', total: '1,290분', unit: '월', fee: 300000 },
      { course: '수리논술A', time: '180분 × 주 2회', total: '1,440분', unit: '4주', fee: 360000 },
      { course: '수리논술B', time: '180분 × 주 2회', total: '1,440분', unit: '4주', fee: 340000 },
    ],
    '산본관': [
      // { course: '중등수학A', time: '150분 × 주 3회', total: '1,935분', unit: '월', fee: 000000 },
    ],
  };
  window.SWC_FEES = FEES;
  window.SWC_FEES_ASOF = ASOF;
})();
