/* HCS 새 디자인(고급) — 메뉴 그림 · 빠른 메뉴(선생님 포털 연결) · 최근 학습지. 모양은 skin.css (2026.12.25)
   되돌리려면 index.html의 <html class="sk lx"> 에서 두 이름을 지우면 예전 화면으로 돌아감 */
(function(){
  const P={ns:'<path d="M9 4h6v3H9zM15 5h3a1 1 0 011 1v14a1 1 0 01-1 1H6a1 1 0 01-1-1V6a1 1 0 011-1h3M8.500 14l2.500 2.500 4.500-5"/>',ws:'<path d="M7 3h7l5 5v13H7a2 2 0 01-2-2V5a2 2 0 012-2z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',lesson:'<circle cx="9" cy="8" r="3.5"/><path d="M2.500 20c.5-4 3-6 6.500-6s6 2 6.500 6M16 4.800a3.500 3.500 0 010 6.400M18.500 14.800c1.800 1 2.700 2.800 3 5.200"/>',book:'<path d="M12 6c-2-1.500-4.500-2-8-2v14c3.500 0 6 .5 8 2 2-1.500 4.500-2 8-2V4c-3.500 0-6 .5-8 2zM12 6v14"/>',lib:'<path d="M3 7a2 2 0 012-2h4l2.500 2.500H19a2 2 0 012 2V17a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',var:'<path d="M4 8h12l-3.500-3.500M20 16H8l3.500 3.500"/>',db:'<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.700 3.100 3 7 3s7-1.300 7-3V6M5 12c0 1.700 3.100 3 7 3s7-1.300 7-3"/>'};
  document.querySelectorAll('.nav .menu span').forEach(s=>{ if(P[s.dataset.v]) s.insertAdjacentHTML('afterbegin',`<svg class="ni" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[s.dataset.v]}</svg>`); });
  const H=document.documentElement; if(!H.classList.contains('lx')) return;
  const nm=(b,t)=>{ if(b) b.textContent=t; }; nm(document.getElementById('fnRepBtn'),'기능 신고'); nm(document.getElementById('frListBtn'),'수정 보고서'); document.querySelectorAll('.printview .pt .rpbtn').forEach(b=>nm(b,'문제 신고'));
  // 메뉴 빛: 누른 메뉴로 미끄러짐
  const M=document.querySelector('.nav .menu'), dot=document.createElement('i'); dot.id='mvp'; M.prepend(dot);
  function mv(){ const on=M.querySelector('span.on'); if(on) dot.style.transform=`translateY(${on.offsetTop}px)`; }
  new MutationObserver(mv).observe(M,{subtree:true,attributes:true,attributeFilter:['class','style']&&['class']}); addEventListener('resize',mv);
  // 맨 위: 가장 최근 학습지의 첫 장을 실제로 그려서 놓음
  const hb=document.createElement('div'); hb.className='lxh'; document.getElementById('v_ws').prepend(hb); let hk='';
  // ── 빠른 메뉴: 계정별로 갈 수 있는 포털 메뉴 + HCS 메뉴. 포털은 「주소#메뉴」로 바로 열림
  //    관리자 계정을 선생님 페이지로 보내면 로그아웃되므로 관리자 페이지로, 조교는 조교 페이지로
  const G={cal:'<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>',pen:'<path d="M5 19l1-4L16.500 4.500l3 3L9 18z"/>',bar:'<path d="M5 20V11M12 20V5M19 20v-6"/>',chat:'<path d="M5 5h14v11H11l-5 4v-4H5z"/>',tel:'<path d="M6 4l3 1 1.500 4-2 1.500a11 11 0 005 5l1.500-2 4 1.500 1 3c-1 2-3 2-5 1.500A17 17 0 014.500 9C4 7 4 5 6 4z"/>',doc:'<path d="M7 3h7l5 5v13H5V5a2 2 0 012-2zM14 3v5h5M9 13h6M9 17h4"/>',play:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10.500 9.500l4 2.500-4 2.500z"/>',flag:'<path d="M6 21V4h12l-3 4 3 4H6"/>',heart:'<path d="M12 20S4 15 4 9.500A4 4 0 0112 7a4 4 0 018 2.500C20 15 12 20 12 20z"/>',bell:'<path d="M6 16V11a6 6 0 0112 0v5l1.500 2h-15zM10 21h4"/>',plus:'<circle cx="12" cy="12" r="8.500"/><path d="M12 8v8M8 12h8"/>',ppl:P.lesson,bk:P.book,box:P.lib,sw:P.var,star:'<path d="M12 4l2.500 5.200 5.700.8-4.100 4 1 5.700L12 17l-5.100 2.700 1-5.700-4.100-4 5.700-.8z"/>'};
  const g=k=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${G[k]}</svg>`;
  const MID=1;   // 중등 담당 선생님만
  const PORTAL={
    teacher:{name:'선생님 포털',url:'../teacher.html',pin:['hwlog','progress','examscore','monthly','weekly','phoneconsult','parentnote','calendar'],groups:[
      ['오늘',[['calendar','일정','cal'],['phoneconsult','전화상담','tel'],['parentnote','학부모 안내','bell']]],
      ['수업 기록',[['hwlog','숙제 입력','pen'],['progress','반별 진도','flag'],['clinic','토요클리닉','heart'],['examscore','시험 점수','bar']]],
      ['보고서',[['weekly','주간성취도','bar',MID],['monthly','월말보고서','doc'],['reportreview','보고서 검수','doc',MID],['parentcomments','학부모 댓글','chat']]],
      ['영상 · 자료',[['videos','강의 목록','play'],['weeklyclear','주간 클리어','play'],['watchstatus','시청현황','ppl'],['myroom','보충강의실','play'],['meetingdocs','회의 자료','box'],['manual','매뉴얼','bk']]]]},
    admin:{name:'관리자 페이지',url:'../admin.html',pin:['roster','timetable','attendance','homeworklog','monthly','progress','phoneconsult','schedule'],groups:[
      ['학생',[['roster','학생 관리','ppl'],['timetable','시간표','cal'],['calldesk','상담 전화','tel'],['attendance','학생 출결','flag']]],
      ['수업 보고',[['weekly','주간성취도','bar'],['monthly','월말보고서','doc'],['progress','반별진도','flag'],['satclinic','토요클리닉','heart'],['examscore','시험 점수','bar']]],
      ['알림 · 상담',[['homeworklog','숙제 입력','pen'],['parentnote','학부모 안내','bell'],['phoneconsult','전화상담','tel'],['consult','상담 신청','chat'],['classsignup','보충 신청','cal']]],
      ['영상 · 자료 · 일정',[['videoenroll','영상 수강신청','play'],['videos','강의 목록','play'],['weeklyclear','주간 클리어','play'],['meetingdocs','회의 자료','box'],['notice','공지사항','bell'],['schedule','학원 일정','cal']]]]},
    ta:{name:'조교 페이지',url:'../ta.html',pin:['clinicroom','timetable','homework','answerkeys','tasks'],groups:[['조교 업무',[['clinicroom','클리닉실','heart'],['timetable','숙제 체크','cal'],['homework','숙제 확인','pen'],['answerkeys','답지','doc'],['tasks','작업물','box']]]]}};
  const menuGo=v=>M.querySelector(`[data-v="${v}"]`).click();
  const OWN=[['mk','학습지 만들기','plus',()=>openWiz()],['ns','내신대비','flag',()=>menuGo('ns')],['ls','채점 · 오답','ppl',()=>menuGo('lesson')],['bk','교재 숙제','bk',()=>menuGo('book')],['lb','기출 · 자료','box',()=>menuGo('lib')],['vr','변형문제','sw',()=>menuGo('var')]];
  const role=()=>!ME?'teacher':ME.ta?'ta':ME.role==='admin'?'admin':'teacher';
  const allow=x=>!x[3]||x[3]!==MID||role()!=='teacher'||(STUDENTS||[]).some(s=>/^중/.test(s.grade||''));
  const items=()=>PORTAL[role()].groups.flatMap(x=>x[1]).filter(allow);
  const pkey=()=>'hcs:quick:'+role(); const pins=()=>{ try{ const v=JSON.parse(localStorage.getItem(pkey())||'null'); if(Array.isArray(v)) return v; }catch(e){} return PORTAL[role()].pin; };
  let qt='p';
  function goPortal(id){ const x=items().find(z=>z[0]===id), u=PORTAL[role()].url+'#'+id; if(window.SWCFile&&SWCFile.app) location.href=u; else window.open(u,'_blank','noopener'); }
  function quick(){ const q=hb.querySelector('.q'); if(!q) return; const L=qt==='p'?pins().map(id=>items().find(x=>x[0]===id)).filter(Boolean).slice(0,8):OWN;
    q.innerHTML=`<div class="qh"><button data-q="p" class="${qt==='p'?'on':''}">${PORTAL[role()].name}</button><button data-q="h" class="${qt==='h'?'on':''}">HCS</button><button class="al" data-q="all">전체 메뉴</button></div><div class="qg">${L.map(x=>`<button data-go="${x[0]}" title="${x[1]}">${g(x[2])}<span>${x[1]}</span></button>`).join('')}</div>`; }
  const mq=document.createElement('div'); mq.className='modal'; mq.id='m_quick'; document.body.append(mq);
  function all(){ const p=pins(), P0=PORTAL[role()]; mq.innerHTML=`<div class="box" style="width:680px"><div class="mh">전체 메뉴 <span class="note" style="margin-left:8px;font-weight:400">별을 누르면 첫 화면에 나와요 (8개까지)</span><button class="sm ghost" data-x>✕</button></div><div class="mb qkm">${P0.groups.map(([n,l])=>{ const z=l.filter(allow); return z.length?`<h4>${n}</h4><div class="g">${z.map(x=>`<div class="it"><button class="o" data-go="${x[0]}">${g(x[2])}${x[1]}</button><button class="p ${p.includes(x[0])?'on':''}" data-pin="${x[0]}" aria-label="${x[1]} 첫 화면에 ${p.includes(x[0])?'빼기':'넣기'}">${g('star')}</button></div>`).join('')}</div>`:''; }).join('')}<h4>HCS</h4><div class="g">${OWN.map(x=>`<div class="it"><button class="o" data-own="${x[0]}">${g(x[2])}${x[1]}</button></div>`).join('')}</div></div></div>`; mq.classList.add('on'); }
  mq.onclick=e=>{ const b=e.target.closest('button'); if(e.target===mq||(b&&b.hasAttribute('data-x'))) return mq.classList.remove('on'); if(!b) return; const d=b.dataset;
    if(d.pin){ let p=pins().filter(id=>items().some(x=>x[0]===id)); if(p.includes(d.pin)) p=p.filter(x=>x!==d.pin); else if(p.length>=8) return toast('8개까지예요. 다른 별을 먼저 꺼 주세요'); else p=[...p,d.pin]; try{ localStorage.setItem(pkey(),JSON.stringify(p)); }catch(x){} const y=mq.querySelector('.mb').scrollTop; all(); mq.querySelector('.box').style.animation='none'; mq.querySelector('.mb').scrollTop=y; quick(); return; }
    mq.classList.remove('on'); if(d.own) OWN.find(x=>x[0]===d.own)[3](); else if(d.go) goPortal(d.go); };
  hb.innerHTML=`<section class="q"></section><img class="lg" src="logo-light.png" alt="송우찬수학학원"><section class="rc"></section>`; let hw=null;
  hb.onclick=e=>{ const b=e.target.closest('button,[data-h]'); if(!b) return; const d=b.dataset; if(d.q){ if(d.q==='all') return all(); qt=d.q; return quick(); } if(d.go){ const o=qt==='h'&&OWN.find(x=>x[0]===d.go); return o?o[3]():goPortal(d.go); } const i=WS.indexOf(hw); if(i<0) return; d.h==='as'?openAssign(i):showPrint(i); };
  function hero(){ if(!H.classList.contains('lx')) return; quick(); const w=WS.find(x=>(x.problemIds||[]).length&&!isNs(x)), rc=hb.querySelector('.rc'); hw=w||null; if(!w){ rc.innerHTML='<div></div><div><h3>아직 만든 학습지가 없어요</h3><p>만들면 여기에 바로 놓여요</p></div>'; hk=''; return; }
    const k=(w.id||w.title)+w.count+JSON.stringify(w.opts||{}); if(k===hk){ paper(w,k); return; } hk=k; pk='';
    rc.innerHTML=`<div class="pp" data-h="pv" title="미리보기"><div><i></i><i></i><div class="pg0"></div></div></div><div><small>최근 학습지</small><h3>${esc(w.title)}</h3><p>${esc(w.grade||'')} ${esc(subjShort(w.subject||''))}, ${w.count}문제</p><div class="bt"><button class="m" data-h="as">출제하기</button><button data-h="pv">미리보기</button></div></div>`;
    paper(w,k); }
  // 종이는 목록이 먼저 뜬 뒤, 문제 자료까지 다 온 다음 한가할 때 그림 (실제 사이트는 자료가 늦게 옴)
  let pk='';
  function paper(w,k){ if(pk===k||(REMOTE&&!DB.length&&!ME)) return; pk=k; const fail=()=>{ if(pk===k) pk=''; };
    const go=()=>needProbs(w.problemIds,async()=>{ if(hk!==k) return; const o=document.createElement('div'); o.style.cssText='position:fixed;left:-20000px;top:0;width:230mm'; document.body.append(o); try{ await renderSheets(o,sheetHTMLFrom({...w,opts:{...(w.opts||{}),key:false,sol:false,teacher:false,keysol:false}})); const s=o.querySelector('.sheet.pgd'), t=hb.querySelector('.pg0'); if(s&&t&&hk===k){ t.innerHTML=''; t.append(s); } }catch(e){ console.warn('[최근 학습지]',e); fail(); }finally{ o.remove(); } },true);
    const idle_=window.requestIdleCallback||(f=>setTimeout(f,600)); (REMOTE&&!DB.length?loadCore().then(()=>new Promise(r=>setTimeout(r,1500))):Promise.resolve()).then(()=>idle_(()=>{ if(hk===k) go(); }),fail); }
  const rs=window.renderStudents; window.renderStudents=function(){ const r=rs.apply(this,arguments); quick(); return r; };   // 학생 명단이 와야 중등 메뉴를 보일지 알 수 있음
  const rw=window.renderWS; let t0=0; window.renderWS=function(){ const r=rw.apply(this,arguments); hero(); clearTimeout(t0); t0=setTimeout(()=>H.classList.add('still'),1200); return r; };
  mv(); hero();
})();
