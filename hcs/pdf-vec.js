/* ═══════════════════════════════════════════════════════════
   HCS 「글자 그대로」 PDF (2026.12.25)
   · 예전: 쪽 전체를 사진(JPEG)으로 찍어 PDF에 붙임 → 50문제에 8MB, 글자가 사진이라 번지고 검색도 안 됨
   · 지금: 화면에 그려진 쪽을 그대로 읽어 글자는 글꼴(쓴 글자만 떼어 넣음), 선·칸은 선으로, 새로 그린 그림(svg)은 선 그림으로,
           사진 그림(png·jpg)은 원본 그대로 넣음 → 확대해도 깨지지 않고 용량은 수십 분의 일
   · 쓰는 법:  const d=HCSPDF.create({title});  await d.addPages([쪽 요소…]);  const bytes=await d.finish();
   · 화면에 이미 그려진 쪽(.sheet.pgd)의 자리(좌표)를 읽기만 함 — 쪽 나눔·배치는 건드리지 않음
   · 모르는 글꼴(컴퓨터에만 있는 글꼴)로 그려진 글자, 처리 못 하는 그림은 그 조각만 높은 화질 그림으로 넣음(빠지는 것 없게)
   ═══════════════════════════════════════════════════════════ */
(function(){
'use strict';
const A4W=595.276, A4H=841.89;
const FONTKIT_URL='https://cdn.jsdelivr.net/npm/@pdf-lib/fontkit@1.1.1/dist/fontkit.umd.min.js';
const enc=new TextEncoder();
const f3=x=>{ if(!isFinite(x)) return '0'; const r=Math.round(x*1000)/1000; return String(r===0?0:r); };
const f2=x=>{ if(!isFinite(x)) return '0'; const r=Math.round(x*100)/100; return String(r===0?0:r); };
const hex4=n=>n.toString(16).toUpperCase().padStart(4,'0');
const f8=x=>{ if(!isFinite(x)) return '0'; let t=x.toFixed(8); if(t.indexOf('.')>=0) t=t.replace(/0+$/,'').replace(/\.$/,''); return t==='-0'?'0':t; };
const mat=m=>f8(m[0])+' '+f8(m[1])+' '+f8(m[2])+' '+f8(m[3])+' '+f3(m[4])+' '+f3(m[5]);

// ───────────────────────── 압축 ─────────────────────────
async function deflate(u8){
  if(typeof CompressionStream==='undefined') return null;
  try{ const ab=await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer(); return new Uint8Array(ab); }catch(e){ return null; }
}
function cat(parts){ let n=0; for(const p of parts) n+=p.length; const o=new Uint8Array(n); let k=0; for(const p of parts){ o.set(p,k); k+=p.length; } return o; }

// ───────────────────────── PDF 파일 쓰기 ─────────────────────────
class Pdf{
  constructor(){ this.objs=[null]; }
  alloc(){ this.objs.push(null); return this.objs.length-1; }
  set(id,dict,stream){ this.objs[id]={dict,stream:stream||null}; return id; }
  add(dict,stream){ return this.set(this.alloc(),dict,stream); }
  async stream(id,dict,u8,zip){ let d=u8, f=''; if(zip!==false){ const z=await deflate(u8); if(z&&z.length<u8.length){ d=z; f='/Filter /FlateDecode '; } } return this.set(id,`<< ${dict} ${f}/Length ${d.length} >>`,d); }
  build(root,info){
    const parts=[enc.encode('%PDF-1.5\n%\u00e2\u00e3\u00cf\u00d3\n')]; let pos=parts[0].length; const off=[0];
    for(let i=1;i<this.objs.length;i++){ const o=this.objs[i]||{dict:'null'}; off[i]=pos;
      const head=enc.encode(`${i} 0 obj\n${o.dict}\n${o.stream?'stream\n':''}`); parts.push(head); pos+=head.length;
      if(o.stream){ parts.push(o.stream); pos+=o.stream.length; const t=enc.encode('\nendstream\n'); parts.push(t); pos+=t.length; }
      const e=enc.encode('endobj\n'); parts.push(e); pos+=e.length; }
    let x=`xref\n0 ${this.objs.length}\n0000000000 65535 f \n`;
    for(let i=1;i<this.objs.length;i++) x+=String(off[i]).padStart(10,'0')+' 00000 n \n';
    x+=`trailer\n<< /Size ${this.objs.length} /Root ${root} 0 R /Info ${info} 0 R >>\nstartxref\n${pos}\n%%EOF\n`;
    parts.push(enc.encode(x)); return cat(parts);
  }
}
const pdfStr=s=>{ let h='FEFF'; for(const ch of String(s||'')){ const c=ch.codePointAt(0); if(c>0xFFFF){ const v=c-0x10000; h+=hex4(0xD800+(v>>10))+hex4(0xDC00+(v&0x3FF)); } else h+=hex4(c); } return '<'+h+'>'; };

// ───────────────────────── 글꼴: 쓴 글자만 떼어 새 글꼴 파일 만들기 ─────────────────────────
// fontkit으로 읽은 글자 모양(윤곽)으로 작은 TrueType 글꼴을 새로 짬 (woff2도 그대로 읽힘 → 화면이 이미 받아 둔 글꼴 파일을 다시 씀)
function glyphOutline(g){
  let cmds=[]; try{ cmds=(g.path&&g.path.commands)||[]; }catch(e){ cmds=[]; }
  const cons=[]; let cur=null, px=0, py=0;
  const close=()=>{ if(cur&&cur.length){ const a=cur[0], b=cur[cur.length-1]; if(cur.length>1&&b[2]===1&&a[2]===1&&Math.round(a[0])===Math.round(b[0])&&Math.round(a[1])===Math.round(b[1])) cur.pop(); if(cur.length) cons.push(cur); } cur=null; };
  for(const c of cmds){ const a=c.args;
    if(c.command==='moveTo'){ close(); cur=[[a[0],a[1],1]]; px=a[0]; py=a[1]; }
    else if(c.command==='lineTo'){ if(!cur) cur=[[px,py,1]]; cur.push([a[0],a[1],1]); px=a[0]; py=a[1]; }
    else if(c.command==='quadraticCurveTo'){ if(!cur) cur=[[px,py,1]]; cur.push([a[0],a[1],0],[a[2],a[3],1]); px=a[2]; py=a[3]; }
    else if(c.command==='bezierCurveTo'){ if(!cur) cur=[[px,py,1]];   // 3차 곡선 글꼴(CFF)은 2차 곡선 4토막으로 바꿈
      const P0=[px,py],P1=[a[0],a[1]],P2=[a[2],a[3]],P3=[a[4],a[5]]; const at=t=>{ const u=1-t; return [u*u*u*P0[0]+3*u*u*t*P1[0]+3*u*t*t*P2[0]+t*t*t*P3[0], u*u*u*P0[1]+3*u*u*t*P1[1]+3*u*t*t*P2[1]+t*t*t*P3[1]]; };
      const dv=t=>{ const u=1-t; return [3*u*u*(P1[0]-P0[0])+6*u*t*(P2[0]-P1[0])+3*t*t*(P3[0]-P2[0]), 3*u*u*(P1[1]-P0[1])+6*u*t*(P2[1]-P1[1])+3*t*t*(P3[1]-P2[1])]; };
      const N=4; for(let i=0;i<N;i++){ const t0=i/N,t1=(i+1)/N, A=at(t0),B=at(t1),da=dv(t0), h=(t1-t0)/2; cur.push([A[0]+da[0]*h, A[1]+da[1]*h,0],[B[0],B[1],1]); }
      px=a[4]; py=a[5]; }
    else if(c.command==='closePath') close();
  }
  close(); return cons;
}
function glyphBytes(g){
  const cons=glyphOutline(g); let np=0; cons.forEach(c=>np+=c.length);
  if(!np) return {bytes:new Uint8Array(0),n:0,nc:0,xMin:0,yMin:0,xMax:0,yMax:0};
  const len=10+cons.length*2+2+np+np*4; const b=new Uint8Array(len+(4-len%4)%4); const dv=new DataView(b.buffer);
  let xMin=1e9,yMin=1e9,xMax=-1e9,yMax=-1e9; const pts=[];
  for(const c of cons) for(const p of c){ const x=Math.round(p[0]), y=Math.round(p[1]); pts.push([x,y,p[2]]); if(x<xMin)xMin=x; if(x>xMax)xMax=x; if(y<yMin)yMin=y; if(y>yMax)yMax=y; }
  const cl=v=>Math.max(-32768,Math.min(32767,v));
  dv.setInt16(0,cons.length); dv.setInt16(2,cl(xMin)); dv.setInt16(4,cl(yMin)); dv.setInt16(6,cl(xMax)); dv.setInt16(8,cl(yMax));
  let o=10, e=-1; for(const c of cons){ e+=c.length; dv.setUint16(o,e); o+=2; }
  dv.setUint16(o,0); o+=2;
  for(const p of pts) b[o++]=p[2]?1:0;
  let lx=0; for(const p of pts){ dv.setInt16(o,cl(p[0]-lx)); o+=2; lx=p[0]; }
  let ly=0; for(const p of pts){ dv.setInt16(o,cl(p[1]-ly)); o+=2; ly=p[1]; }
  return {bytes:b,n:np,nc:cons.length,xMin,yMin,xMax,yMax};
}
function buildTTF(face){
  const L=face.list, n=L.length, upm=face.upm;
  const gl=[{bytes:new Uint8Array(0),n:0,nc:0,xMin:0,yMin:0,xMax:0,yMax:0}]; for(let i=1;i<n;i++) gl.push(glyphBytes(L[i].g));
  let glen=0; gl.forEach(x=>glen+=x.bytes.length);
  const glyf=new Uint8Array(Math.max(4,glen)), loca=new Uint8Array((n+1)*4), hmtx=new Uint8Array(n*4);
  const lv=new DataView(loca.buffer), hv=new DataView(hmtx.buffer);
  let off=0, xMin=0,yMin=0,xMax=0,yMax=0,maxP=0,maxC=0,advMax=0,first=true;
  for(let i=0;i<n;i++){ const x=gl[i]; lv.setUint32(i*4,off); glyf.set(x.bytes,off); off+=x.bytes.length;
    const adv=i?Math.max(0,Math.min(65535,Math.round(L[i].adv))):Math.round(upm/2); hv.setUint16(i*4,adv); hv.setInt16(i*4+2,x.n?Math.max(-32768,Math.min(32767,x.xMin)):0); if(adv>advMax) advMax=adv;
    if(x.n){ if(first){ xMin=x.xMin;yMin=x.yMin;xMax=x.xMax;yMax=x.yMax; first=false; } else { xMin=Math.min(xMin,x.xMin);yMin=Math.min(yMin,x.yMin);xMax=Math.max(xMax,x.xMax);yMax=Math.max(yMax,x.yMax); } maxP=Math.max(maxP,x.n); maxC=Math.max(maxC,x.nc); } }
  lv.setUint32(n*4,off);
  const cl=v=>Math.max(-32768,Math.min(32767,Math.round(v)));
  const head=new Uint8Array(54), hd=new DataView(head.buffer);
  hd.setUint32(0,0x00010000); hd.setUint32(4,0x00010000); hd.setUint32(8,0); hd.setUint32(12,0x5F0F3CF5); hd.setUint16(16,3); hd.setUint16(18,upm);
  hd.setUint32(24,0xE6B0A500); hd.setUint32(32,0xE6B0A500);   // 만든 날·고친 날(1904년 기준 초, 2026년쯤)
  hd.setInt16(36,cl(xMin)); hd.setInt16(38,cl(yMin)); hd.setInt16(40,cl(xMax)); hd.setInt16(42,cl(yMax)); hd.setUint16(44,0); hd.setUint16(46,8); hd.setInt16(48,2); hd.setInt16(50,1); hd.setInt16(52,0);
  const hhea=new Uint8Array(36), hh=new DataView(hhea.buffer);
  hh.setUint32(0,0x00010000); hh.setInt16(4,cl(face.ascent)); hh.setInt16(6,cl(face.descent)); hh.setInt16(8,0); hh.setUint16(10,advMax); hh.setInt16(12,cl(xMin)); hh.setInt16(14,0); hh.setInt16(16,cl(xMax)); hh.setInt16(18,1); hh.setInt16(20,0); hh.setInt16(22,0); hh.setInt16(32,0); hh.setUint16(34,n);
  const maxp=new Uint8Array(32), mp=new DataView(maxp.buffer);
  mp.setUint32(0,0x00010000); mp.setUint16(4,n); mp.setUint16(6,maxP); mp.setUint16(8,maxC); mp.setUint16(14,2);
  const tabs=[['glyf',glyf],['head',head],['hhea',hhea],['hmtx',hmtx],['loca',loca],['maxp',maxp]];
  const pad=u=>{ const m=(4-u.length%4)%4; if(!m) return u; const o=new Uint8Array(u.length+m); o.set(u); return o; };
  const sum=u=>{ const v=new DataView(u.buffer,u.byteOffset,u.byteLength); let s=0; for(let i=0;i+3<u.length;i+=4) s=(s+v.getUint32(i))>>>0; return s; };
  const nt=tabs.length; let sr=1, es=0; while(sr*2<=nt){ sr*=2; es++; }
  const dir=new Uint8Array(12+nt*16), dvw=new DataView(dir.buffer);
  dvw.setUint32(0,0x00010000); dvw.setUint16(4,nt); dvw.setUint16(6,sr*16); dvw.setUint16(8,es); dvw.setUint16(10,nt*16-sr*16);
  let o2=dir.length; const bodies=[];
  tabs.forEach(([tag,u],i)=>{ const p=pad(u); for(let k=0;k<4;k++) dir[12+i*16+k]=tag.charCodeAt(k); dvw.setUint32(12+i*16+4,sum(p)); dvw.setUint32(12+i*16+8,o2); dvw.setUint32(12+i*16+12,u.length); bodies.push(p); o2+=p.length; });
  const font=cat([dir,...bodies]); const adj=(0xB1B0AFBA-sum(pad(font)))>>>0;
  const hOff=new DataView(font.buffer).getUint32(12+1*16+8); new DataView(font.buffer).setUint32(hOff+8,adj);
  return {bytes:font,bbox:[xMin,yMin,xMax,yMax]};
}

// 글꼴 파일 목록 — 화면이 쓰는 것과 같은 파일(이미 받아 둔 것)을 다시 읽음
const PW={100:'Thin',200:'ExtraLight',300:'Light',400:'Regular',500:'Medium',600:'SemiBold',700:'Bold',800:'ExtraBold',900:'Black'};
const KX={ KaTeX_AMS:[[400,0,'Regular']], KaTeX_Caligraphic:[[400,0,'Regular'],[700,0,'Bold']], KaTeX_Fraktur:[[400,0,'Regular'],[700,0,'Bold']],
  KaTeX_Main:[[400,0,'Regular'],[700,0,'Bold'],[400,1,'Italic'],[700,1,'BoldItalic']], KaTeX_Math:[[400,1,'Italic'],[700,1,'BoldItalic']],
  KaTeX_SansSerif:[[400,0,'Regular'],[700,0,'Bold'],[400,1,'Italic']], KaTeX_Script:[[400,0,'Regular']],
  KaTeX_Size1:[[400,0,'Regular']], KaTeX_Size2:[[400,0,'Regular']], KaTeX_Size3:[[400,0,'Regular']], KaTeX_Size4:[[400,0,'Regular']], KaTeX_Typewriter:[[400,0,'Regular']] };
function fontBases(){
  let kx='https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/', pr='https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/';
  document.querySelectorAll('link[rel="stylesheet"]').forEach(l=>{ const h=l.href||''; if(/katex[^/]*\/dist\/katex(\.min)?\.css/.test(h)) kx=h.replace(/katex(\.min)?\.css.*$/,''); if(/pretendard[^/]*\/dist\/web\/static\/pretendard[\w.-]*\.css/i.test(h)) pr=h.replace(/pretendard[\w.-]*\.css.*$/i,''); });
  return {kx,pr};
}
function faceList(family){
  if(family==='Pretendard') return Object.keys(PW).map(w=>[+w,0,'P:'+PW[w]]);
  return KX[family]||null;
}
// CSS 글꼴 고르기 규칙(굵기·기울임)대로 가장 가까운 파일을 고름
function pickFace(family,weight,italic){
  const fl=faceList(family); if(!fl) return null;
  let c=fl.filter(f=>!!f[1]===!!italic); if(!c.length) c=fl;
  const ws=[...new Set(c.map(f=>f[0]))].sort((a,b)=>a-b); let w;
  if(ws.includes(weight)) w=weight;
  else if(weight>=400&&weight<=500){ w=ws.find(x=>x>weight&&x<=500); if(w===undefined) w=[...ws].reverse().find(x=>x<weight); if(w===undefined) w=ws.find(x=>x>500); }
  else if(weight<400){ w=[...ws].reverse().find(x=>x<weight); if(w===undefined) w=ws.find(x=>x>weight); }
  else { w=ws.find(x=>x>weight); if(w===undefined) w=[...ws].reverse().find(x=>x<weight); }
  const f=c.find(x=>x[0]===w)||c[0];
  return {id:family+'/'+f[2], family, file:f[2], w:f[0], it:!!f[1], fauxBold:weight>=600&&f[0]<600, fauxItalic:!!italic&&!f[1]};
}
// 한 번 읽은 글꼴 파일은 화면을 닫을 때까지 기억해 둠 (두 번째 PDF부터는 바로)
const FK_CACHE=new Map();
// url은 주소 하나 또는 후보 여러 개(앞에서부터 되는 것을 씀)
function fontFile(url){ const urls=Array.isArray(url)?url:[url], key=urls[0]; let p=FK_CACHE.get(key); if(!p){ p=(async()=>{ let last=null;
    for(const u of urls){ try{ const r=await fetch(u,{cache:'force-cache'}); if(!r.ok) throw new Error('글꼴 파일을 받지 못했어요: '+u); return window.fontkit.create(new Uint8Array(await r.arrayBuffer())); }catch(e){ last=e; } }
    throw last||new Error('글꼴 파일을 받지 못했어요'); })(); p.catch(()=>FK_CACHE.delete(key)); FK_CACHE.set(key,p); } return p; }
const SKIP_CP=new Set([0x200B,0x200C,0x200D,0x2060,0xFEFF,0x00AD,0x0A,0x0D,0x09]);
const famList=s=>String(s||'').split(',').map(x=>x.trim().replace(/^["']|["']$/g,'')).filter(Boolean);

// ───────────────────────── svg 경로 읽기 ─────────────────────────
function pathOps(d){
  // 결과: PDF 그리기 명령 글 (m l c h) — 좌표는 svg 좌표 그대로
  const out=[]; let i=0; const n=d.length; let cmd='', cx=0,cy=0,sx=0,sy=0, lcx=null,lcy=null,lq=null;
  const isNumCh=c=>(c>=48&&c<=57)||c===46||c===45||c===43;
  const skip=()=>{ while(i<n){ const c=d.charCodeAt(i); if(c===32||c===44||c===10||c===13||c===9) i++; else break; } };
  const num=()=>{ skip(); const s=i; let c=d.charCodeAt(i); if(c===45||c===43) i++; let dot=false; while(i<n){ c=d.charCodeAt(i); if(c>=48&&c<=57) i++; else if(c===46&&!dot){ dot=true; i++; } else break; }
    if(i<n&&(d[i]==='e'||d[i]==='E')){ const c2=d.charCodeAt(i+1); if((c2>=48&&c2<=57)||c2===45||c2===43){ i+=2; while(i<n){ c=d.charCodeAt(i); if(c>=48&&c<=57) i++; else break; } } }
    if(s===i){ i=n; return NaN; } return parseFloat(d.slice(s,i)); };
  const flag=()=>{ skip(); const c=d[i]; i++; return c==='1'?1:0; };
  const more=()=>{ skip(); return i<n&&isNumCh(d.charCodeAt(i)); };
  const P=(x,y)=>f2(x)+' '+f2(y);
  const arc=(x1,y1,rx,ry,phi,fa,fs,x2,y2)=>{ // 호 → 3차 곡선
    rx=Math.abs(rx); ry=Math.abs(ry); if(!rx||!ry||(x1===x2&&y1===y2)){ out.push(P(x2,y2)+' l'); return; }
    const sp=Math.sin(phi*Math.PI/180), cp=Math.cos(phi*Math.PI/180); const dx=(x1-x2)/2, dy=(y1-y2)/2; const x1p=cp*dx+sp*dy, y1p=-sp*dx+cp*dy;
    let l=(x1p*x1p)/(rx*rx)+(y1p*y1p)/(ry*ry); if(l>1){ const s=Math.sqrt(l); rx*=s; ry*=s; }
    const sgn=fa===fs?-1:1; const nn=rx*rx*ry*ry-rx*rx*y1p*y1p-ry*ry*x1p*x1p, dd=rx*rx*y1p*y1p+ry*ry*x1p*x1p; const co=sgn*Math.sqrt(Math.max(0,nn/dd));
    const cxp=co*rx*y1p/ry, cyp=-co*ry*x1p/rx; const ccx=cp*cxp-sp*cyp+(x1+x2)/2, ccy=sp*cxp+cp*cyp+(y1+y2)/2;
    const ang=(ux,uy,vx,vy)=>{ const a=Math.atan2(ux*vy-uy*vx,ux*vx+uy*vy); return a; };
    let t1=ang(1,0,(x1p-cxp)/rx,(y1p-cyp)/ry), dt=ang((x1p-cxp)/rx,(y1p-cyp)/ry,(-x1p-cxp)/rx,(-y1p-cyp)/ry);
    if(!fs&&dt>0) dt-=2*Math.PI; else if(fs&&dt<0) dt+=2*Math.PI;
    const segs=Math.max(1,Math.ceil(Math.abs(dt)/(Math.PI/2)-1e-9)), st=dt/segs, k=4/3*Math.tan(st/4);
    for(let j=0;j<segs;j++){ const a=t1+j*st, b=a+st; const ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b);
      const e=(ux,uy)=>[cp*rx*ux-sp*ry*uy+ccx, sp*rx*ux+cp*ry*uy+ccy];
      const p1=e(ca-k*sa,sa+k*ca), p2=e(cb+k*sb,sb-k*cb), p3=e(cb,sb); out.push(P(p1[0],p1[1])+' '+P(p2[0],p2[1])+' '+P(p3[0],p3[1])+' c'); }
  };
  while(i<n){ skip(); if(i>=n) break; const ch=d[i];
    if(/[a-zA-Z]/.test(ch)){ cmd=ch; i++; if(cmd==='Z'||cmd==='z'){ out.push('h'); cx=sx; cy=sy; lcx=lcy=lq=null; continue; } }
    else if(!cmd) break;
    if(!more()){ if(!/[a-zA-Z]/.test(d[i]||'')) i++; continue; }
    const rel=cmd===cmd.toLowerCase(), C=cmd.toUpperCase(); const ox=rel?cx:0, oy=rel?cy:0;
    if(C==='M'){ const x=num()+ox, y=num()+oy; out.push(P(x,y)+' m'); cx=sx=x; cy=sy=y; cmd=rel?'l':'L'; lcx=lcy=lq=null; }
    else if(C==='L'){ const x=num()+ox, y=num()+oy; out.push(P(x,y)+' l'); cx=x; cy=y; lcx=lcy=lq=null; }
    else if(C==='H'){ const x=num()+ox; out.push(P(x,cy)+' l'); cx=x; lcx=lcy=lq=null; }
    else if(C==='V'){ const y=num()+oy; out.push(P(cx,y)+' l'); cy=y; lcx=lcy=lq=null; }
    else if(C==='C'){ const x1=num()+ox,y1=num()+oy,x2=num()+ox,y2=num()+oy,x=num()+ox,y=num()+oy; out.push(P(x1,y1)+' '+P(x2,y2)+' '+P(x,y)+' c'); lcx=x2; lcy=y2; lq=null; cx=x; cy=y; }
    else if(C==='S'){ const x1=lcx===null?cx:2*cx-lcx, y1=lcx===null?cy:2*cy-lcy; const x2=num()+ox,y2=num()+oy,x=num()+ox,y=num()+oy; out.push(P(x1,y1)+' '+P(x2,y2)+' '+P(x,y)+' c'); lcx=x2; lcy=y2; lq=null; cx=x; cy=y; }
    else if(C==='Q'){ const qx=num()+ox,qy=num()+oy,x=num()+ox,y=num()+oy; out.push(P(cx+2/3*(qx-cx),cy+2/3*(qy-cy))+' '+P(x+2/3*(qx-x),y+2/3*(qy-y))+' '+P(x,y)+' c'); lq=[qx,qy]; lcx=lcy=null; cx=x; cy=y; }
    else if(C==='T'){ const qx=lq?2*cx-lq[0]:cx, qy=lq?2*cy-lq[1]:cy; const x=num()+ox,y=num()+oy; out.push(P(cx+2/3*(qx-cx),cy+2/3*(qy-cy))+' '+P(x+2/3*(qx-x),y+2/3*(qy-y))+' '+P(x,y)+' c'); lq=[qx,qy]; lcx=lcy=null; cx=x; cy=y; }
    else if(C==='A'){ const rx=num(),ry=num(),ph=num(),fa=flag(),fs=flag(),x=num()+ox,y=num()+oy; arc(cx,cy,rx,ry,ph,fa,fs,x,y); cx=x; cy=y; lcx=lcy=lq=null; }
    else { i++; }
    if(Number.isNaN(cx)||Number.isNaN(cy)) throw new Error('svg 경로를 읽지 못함');
  }
  return out.join(' ');
}
const mmul=(a,b)=>[a[0]*b[0]+a[2]*b[1], a[1]*b[0]+a[3]*b[1], a[0]*b[2]+a[2]*b[3], a[1]*b[2]+a[3]*b[3], a[0]*b[4]+a[2]*b[5]+a[4], a[1]*b[4]+a[3]*b[5]+a[5]];
function parseTransform(s){
  let m=[1,0,0,1,0,0]; if(!s) return m; const re=/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g; let x;
  while((x=re.exec(s))){ const a=x[2].split(/[\s,]+/).filter(Boolean).map(Number); let t;
    if(x[1]==='matrix') t=a.length>=6?a.slice(0,6):null;
    else if(x[1]==='translate') t=[1,0,0,1,a[0]||0,a[1]||0];
    else if(x[1]==='scale') t=[a[0],0,0,a.length>1?a[1]:a[0],0,0];
    else if(x[1]==='rotate'){ const r=(a[0]||0)*Math.PI/180, c=Math.cos(r), sn=Math.sin(r); t=[c,sn,-sn,c,0,0]; if(a.length>2) t=mmul(mmul([1,0,0,1,a[1],a[2]],t),[1,0,0,1,-a[1],-a[2]]); }
    else if(x[1]==='skewX') t=[1,0,Math.tan((a[0]||0)*Math.PI/180),1,0,0];
    else t=[1,Math.tan((a[0]||0)*Math.PI/180),0,1,0,0];
    if(!t||t.some(v=>!isFinite(v))) throw new Error('svg 변환을 읽지 못함'); m=mmul(m,t); }
  return m;
}
// 색 읽기: rgb()/rgba()/#hex/이름 → [r,g,b,a] (0~1). 못 읽으면 null
let _cc=null; const _ccCache=new Map();
function parseColor(s){
  if(s==null) return null; s=String(s).trim(); if(!s||s==='none'||s==='transparent') return null;
  let v=_ccCache.get(s); if(v!==undefined) return v;
  let m=/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(s);
  if(m){ let a=m[4]===undefined?1:(m[4].endsWith('%')?parseFloat(m[4])/100:parseFloat(m[4])); v=[m[1]/255,m[2]/255,m[3]/255,a]; }
  else if((m=/^#([0-9a-f]{3,8})$/i.exec(s))){ const h=m[1]; if(h.length===3||h.length===4) v=[parseInt(h[0]+h[0],16)/255,parseInt(h[1]+h[1],16)/255,parseInt(h[2]+h[2],16)/255,h.length===4?parseInt(h[3]+h[3],16)/255:1]; else if(h.length===6||h.length===8) v=[parseInt(h.slice(0,2),16)/255,parseInt(h.slice(2,4),16)/255,parseInt(h.slice(4,6),16)/255,h.length===8?parseInt(h.slice(6,8),16)/255:1]; else v=null; }
  else { try{ if(!_cc){ const c=document.createElement('canvas'); c.width=c.height=1; _cc=c.getContext('2d',{willReadFrequently:true}); } _cc.clearRect(0,0,1,1); _cc.fillStyle='#000'; _cc.fillStyle=s; const fs=_cc.fillStyle; if(fs==='#000000'&&!/^(black|#0+)$/i.test(s)&&!/^rgb/.test(s)){ _cc.fillStyle='#fff'; _cc.fillStyle=s; if(_cc.fillStyle==='#ffffff') v=null; else v=[0,0,0,1]; } else { _cc.fillRect(0,0,1,1); const d=_cc.getImageData(0,0,1,1).data; v=[d[0]/255,d[1]/255,d[2]/255,d[3]/255]; } }catch(e){ v=null; } }
  if(v&&v[3]<=0) v=null; _ccCache.set(s,v); return v;
}
const rgbOp=(c,st)=>{ if(Math.abs(c[0]-c[1])<1e-4&&Math.abs(c[1]-c[2])<1e-4) return f3(c[0])+(st?' G':' g'); return f3(c[0])+' '+f3(c[1])+' '+f3(c[2])+(st?' RG':' rg'); };

// ───────────────────────── 문서 ─────────────────────────
class Doc{
  constructor(opt){ this.opt=opt||{}; this.pdf=new Pdf(); this.pages=[]; this.faces=new Map(); this.loading=new Map(); this.imgs=new Map(); this.forms=new Map(); this.gs=new Map(); this.jobs=[]; this.nres=0; this.bases=fontBases(); this.metrics=new Map(); this.host=null; this.stat={chars:0,raster:0,svg:0,svgRaster:0,img:0,pages:0,missing:{}}; this.range=document.createRange(); }
  // ── 글꼴 받기 ──
  async ensureFontkit(){ if(window.fontkit) return; await new Promise((res,rej)=>{ const sc=document.createElement('script'); sc.src=(this.opt.fontkitUrl||FONTKIT_URL); sc.onload=()=>res(); sc.onerror=()=>rej(new Error('글꼴 도구를 불러오지 못했어요')); document.head.appendChild(sc); }); if(!window.fontkit) throw new Error('글꼴 도구를 불러오지 못했어요'); }
  // (2026.12.25 고침) 프리텐다드 글꼴 파일의 진짜 자리는 CSS가 가리키는 ../../../packages/pretendard/dist/web/static/woff2/ — 예전 주소(…/dist/web/static/woff2/)는 없는 주소라
  //   실제 사이트에서는 한글·숫자가 전부 그림으로 바뀌어 들어갔음(파일 3.5MB, 느림). 진짜 자리를 먼저 보고, 안 되면 예전 주소
  faceUrl(pf){ if(pf.family!=='Pretendard') return `${this.bases.kx}fonts/${pf.family}-${pf.file}.woff2`; const f=`woff2/Pretendard-${pf.file.slice(2)}.woff2`; let real=''; try{ real=new URL('../../../packages/pretendard/dist/web/static/'+f,this.bases.pr).href; }catch(e){} return real?[real,this.bases.pr+f]:this.bases.pr+f; }
  loadFace(pf){ let p=this.loading.get(pf.id); if(p) return p;
    p=(async()=>{ const fk=await fontFile(this.faceUrl(pf)); const face={id:pf.id,fk,upm:fk.unitsPerEm,ascent:fk.ascent,descent:fk.descent,name:(fk.postscriptName||pf.id).replace(/[^A-Za-z0-9_-]/g,''),list:[null],map:new Map(),cps:new Map(),res:'F'+(++this.nres),obj:this.pdf.alloc()};
      this.faces.set(pf.id,face); return face; })().catch(e=>{ console.warn('[PDF 글꼴]',pf.id,e); this.faces.set(pf.id,null); return null; });
    this.loading.set(pf.id,p); return p; }
  glyph(face,cp){ let e=face.cps.get(cp); if(e!==undefined) return e;
    try{ if(!face.fk.hasGlyphForCodePoint(cp)) e=null; else { const g=face.fk.glyphForCodePoint(cp); if(!g||!g.id){ e=null; } else { e=face.map.get(g.id); if(!e){ e={nid:face.list.length,g,cp,adv:g.advanceWidth}; face.map.set(g.id,e); face.list.push(e); } } } }catch(err){ e=null; }
    face.cps.set(cp,e); return e; }
  // 쪽에서 쓰는 글꼴을 먼저 살펴 한꺼번에 받음
  async prepare(pageEls){
    await this.ensureFontkit(); const need=new Map(); const seen=new WeakSet();
    for(const pg of pageEls){ const tw=document.createTreeWalker(pg,NodeFilter.SHOW_TEXT); let nd;
      while((nd=tw.nextNode())){ const pa=nd.parentElement; if(!pa||seen.has(pa)) continue; if(!nd.nodeValue||!nd.nodeValue.trim()) continue; seen.add(pa); const cs=getComputedStyle(pa);
        const w=parseInt(cs.fontWeight,10)||400, it=cs.fontStyle!=='normal'; for(const fam of famList(cs.fontFamily)){ const pf=pickFace(fam,w,it); if(pf) need.set(pf.id,pf); } } }
    await Promise.all([...need.values()].map(pf=>this.loadFace(pf)));
  }
  // ── 글꼴 기준선 재기 (글꼴·굵기·크기마다 한 번) ──
  metric(cs){ const key=cs.fontFamily+'|'+cs.fontWeight+'|'+cs.fontStyle+'|'+cs.fontSize; let m=this.metrics.get(key); if(m) return m;
    if(!this.host){ this.host=document.createElement('div'); this.host.setAttribute('aria-hidden','true'); this.host.style.cssText='position:absolute;left:-20000px;top:0;visibility:hidden;white-space:nowrap;line-height:normal;letter-spacing:0;pointer-events:none;zoom:1'; document.body.appendChild(this.host); }
    const s=document.createElement('span'); s.style.cssText='display:inline-block;padding:0;margin:0;border:0;line-height:normal;letter-spacing:0'; s.style.fontFamily=cs.fontFamily; s.style.fontWeight=cs.fontWeight; s.style.fontStyle=cs.fontStyle; s.style.fontSize=cs.fontSize;
    s.appendChild(document.createTextNode('x')); const b=document.createElement('span'); b.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline'; s.appendChild(b); this.host.appendChild(s);
    this.range.selectNodeContents(s.firstChild); const tr=this.range.getBoundingClientRect(), br=b.getBoundingClientRect();
    m={asc:br.bottom-tr.top,h:tr.height||1,size:parseFloat(cs.fontSize)||10}; this.metrics.set(key,m); return m; }
  // ── 투명도 ──
  gstate(a){ const k=Math.round(a*100); let g=this.gs.get(k); if(!g){ g={name:'G'+k,obj:this.pdf.add(`<< /Type /ExtGState /ca ${f3(k/100)} /CA ${f3(k/100)} >>`)}; this.gs.set(k,g); } return g; }
  // ── 그림 넣기 ──
  imageFromSrc(src,el){ let im=this.imgs.get(src); if(im) return im;
    im={name:'I'+(++this.nres),obj:this.pdf.alloc(),ok:true}; this.imgs.set(src,im);
    this.jobs.push(this.encodeImage(im,src,el).catch(e=>{ console.warn('[PDF 그림]',e); im.ok=false; this.pdf.set(im.obj,'<< /Type /XObject /Subtype /Form /BBox [0 0 1 1] /Length 0 >>',new Uint8Array(0)); }));
    return im; }
  async encodeImage(im,src,el){
    let bytes=null, mime='';
    if(src.startsWith('data:')){ const c=src.indexOf(','); const head=src.slice(5,c); mime=head.split(';')[0]; if(/;base64/i.test(head)){ const bin=atob(src.slice(c+1).replace(/\s+/g,'')); bytes=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i); } }
    else { try{ const r=await fetch(src); if(r.ok){ bytes=new Uint8Array(await r.arrayBuffer()); mime=r.headers.get('content-type')||''; } }catch(e){} }
    if(bytes&&bytes.length>24&&bytes[0]===0x89&&bytes[1]===0x50){ const ok=await this.pngDirect(im,bytes); if(ok) return; }
    if(bytes&&bytes.length>4&&bytes[0]===0xFF&&bytes[1]===0xD8){ const ok=this.jpgDirect(im,bytes); if(ok) return; }
    // 그 밖(투명한 png·gif·webp …): 그림판에 한 번 그려서 원래 크기 그대로 무손실로
    let source=el; if(!source||!source.naturalWidth){ source=await new Promise((res,rej)=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=()=>rej(new Error('그림을 읽지 못함')); i.src=src; }); }
    const w=source.naturalWidth, h=source.naturalHeight; const cv=document.createElement('canvas'); cv.width=w; cv.height=h; const cx=cv.getContext('2d'); cx.drawImage(source,0,0,w,h);
    await this.rgbaImage(im,cx.getImageData(0,0,w,h));
  }
  async rgbaImage(im,id){ const w=id.width,h=id.height,d=id.data; const rgb=new Uint8Array(w*h*3), al=new Uint8Array(w*h); let hasA=false, gray=true;
    for(let i=0,j=0,k=0;i<d.length;i+=4){ const a=d[i+3]; rgb[j++]=d[i]; rgb[j++]=d[i+1]; rgb[j++]=d[i+2]; al[k++]=a; if(a<255) hasA=true; if(gray&&(d[i]!==d[i+1]||d[i+1]!==d[i+2])) gray=false; }
    let sm=''; if(hasA){ const sid=this.pdf.alloc(); await this.pdf.stream(sid,`/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceGray /BitsPerComponent 8`,al); sm=` /SMask ${sid} 0 R`; }
    if(gray){ const g=new Uint8Array(w*h); for(let i=0,j=0;i<rgb.length;i+=3) g[j++]=rgb[i]; await this.pdf.stream(im.obj,`/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceGray /BitsPerComponent 8${sm}`,g); }
    else await this.pdf.stream(im.obj,`/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8${sm}`,rgb); }
  // png는 다시 압축하지 않고 안에 든 자료를 그대로 옮김(투명·교차 저장이 아닌 것) — 화질 손실 0, 빠름
  async pngDirect(im,b){ const dv=new DataView(b.buffer,b.byteOffset,b.byteLength); let p=8, w=0,h=0,bd=0,ct=0,il=0,plte=null,trns=false; const idat=[];
    while(p+8<=b.length){ const len=dv.getUint32(p), ty=String.fromCharCode(b[p+4],b[p+5],b[p+6],b[p+7]); const s=p+8;
      if(ty==='IHDR'){ w=dv.getUint32(s); h=dv.getUint32(s+4); bd=b[s+8]; ct=b[s+9]; il=b[s+12]; }
      else if(ty==='PLTE') plte=b.subarray(s,s+len); else if(ty==='tRNS') trns=true; else if(ty==='IDAT') idat.push(b.subarray(s,s+len)); else if(ty==='IEND') break;
      p=s+len+4; }
    if(!w||!h||il||trns||!idat.length||!(ct===0||ct===2||ct===3)||bd>8) return false;
    let cs, colors=1; if(ct===0) cs='/DeviceGray'; else if(ct===2){ cs='/DeviceRGB'; colors=3; } else { if(!plte) return false; let hx=''; for(let i=0;i<plte.length;i++) hx+=plte[i].toString(16).padStart(2,'0'); cs=`[/Indexed /DeviceRGB ${plte.length/3-1} <${hx}>]`; }
    const data=cat(idat);
    this.pdf.set(im.obj,`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace ${cs} /BitsPerComponent ${bd} /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors ${colors} /BitsPerComponent ${bd} /Columns ${w} >> /Length ${data.length} >>`,data); return true; }
  jpgDirect(im,b){ let p=2, w=0,h=0,nc=0; while(p+9<b.length){ if(b[p]!==0xFF){ p++; continue; } const m=b[p+1]; if(m===0xD8||(m>=0xD0&&m<=0xD7)||m===0x01||m===0xFF){ p+=m===0xFF?1:2; continue; } const len=(b[p+2]<<8)|b[p+3];
      if((m>=0xC0&&m<=0xC3)||(m>=0xC5&&m<=0xC7)||(m>=0xC9&&m<=0xCB)||(m>=0xCD&&m<=0xCF)){ h=(b[p+5]<<8)|b[p+6]; w=(b[p+7]<<8)|b[p+8]; nc=b[p+9]; break; } if(m===0xDA) break; p+=2+len; }
    if(!w||!h||!(nc===1||nc===3)) return false;
    this.pdf.set(im.obj,`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace ${nc===1?'/DeviceGray':'/DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${b.length} >>`,b); return true; }
  // 그림판(canvas) 내용을 그림으로 (모르는 글꼴 글자·처리 못 하는 svg용)
  imageFromCanvas(cv){ const im={name:'I'+(++this.nres),obj:this.pdf.alloc(),ok:true}; const id=cv.getContext('2d').getImageData(0,0,cv.width,cv.height); this.jobs.push(this.rgbaImage(im,id)); this.imgs.set('cv:'+im.name,im); return im; }
  // 자주 나오는 수식 기호 그림(근호·큰 괄호)은 한 번만 넣고 다시 씀
  form(d){ let f=this.forms.get(d); if(f) return f; let ops; try{ ops=pathOps(d); }catch(e){ return null; } f={name:'X'+(++this.nres),obj:this.pdf.alloc()}; this.forms.set(d,f);
    this.jobs.push(this.pdf.stream(f.obj,'/Type /XObject /Subtype /Form /BBox [-1000000 -1000000 1000000 1000000]',enc.encode(ops+' f'))); return f; }

  async addPages(pageEls,onPage){
    pageEls=[...pageEls]; if(!pageEls.length) return; await this.prepare(pageEls);
    let k=0; for(const el of pageEls){ if(onPage){ const w=onPage(++k,pageEls.length); if(w&&w.then) await w; else if(k%4===1) await new Promise(r=>setTimeout(r,0)); } const pg=new PagePainter(this,el); pg.run(); this.pages.push(pg); this.stat.pages++; }
    if(this.host){ this.host.remove(); this.host=null; this.metrics.clear(); }
  }
  async finish(){
    const pdf=this.pdf; await Promise.all(this.jobs);
    // 글꼴
    for(const face of this.faces.values()){ if(!face) continue; if(face.list.length<2){ pdf.set(face.obj,'null'); continue; }
      const ttf=buildTTF(face), s=1000/face.upm; const tag=[...Array(6)].map((_,i)=>String.fromCharCode(65+((face.res.charCodeAt(1)*7+i*11+face.list.length*(i+3))%26))).join(''); const bf=`/${tag}+${face.name||'Font'}`;
      const ff=pdf.alloc(); await pdf.stream(ff,`/Length1 ${ttf.bytes.length}`,ttf.bytes);
      const fd=pdf.add(`<< /Type /FontDescriptor /FontName ${bf} /Flags 4 /FontBBox [${ttf.bbox.map(v=>Math.round(v*s)).join(' ')}] /ItalicAngle 0 /Ascent ${Math.round(face.ascent*s)} /Descent ${Math.round(face.descent*s)} /CapHeight ${Math.round(face.ascent*s*0.75)} /StemV 80 /FontFile2 ${ff} 0 R >>`);
      const ws=[]; for(let i=1;i<face.list.length;i++) ws.push(Math.round(face.list[i].adv*s));
      const cid=pdf.add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont ${bf} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${fd} 0 R /DW ${Math.round(face.upm/2*s)} /W [1 [${ws.join(' ')}]] /CIDToGIDMap /Identity >>`);
      let cm='/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
      const ents=[]; for(let i=1;i<face.list.length;i++){ const c=face.list[i].cp; ents.push(`<${hex4(i)}> <${c>0xFFFF?hex4(0xD800+((c-0x10000)>>10))+hex4(0xDC00+((c-0x10000)&0x3FF)):hex4(c)}>`); }
      for(let i=0;i<ents.length;i+=100){ const part=ents.slice(i,i+100); cm+=`${part.length} beginbfchar\n${part.join('\n')}\nendbfchar\n`; }
      cm+='endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n';
      const tu=pdf.alloc(); await pdf.stream(tu,'',enc.encode(cm));
      pdf.set(face.obj,`<< /Type /Font /Subtype /Type0 /BaseFont ${bf} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${tu} 0 R >>`);
    }
    // 쪽
    const pagesId=pdf.alloc(); const kids=[];
    for(const pg of this.pages){ const cid=pdf.alloc(); await pdf.stream(cid,'',enc.encode(pg.ops.join('\n')));
      const fr=[...pg.fonts].map(f=>`/${f.res} ${f.obj} 0 R`).join(' '), xr=[...pg.xobjs].map(x=>`/${x.name} ${x.obj} 0 R`).join(' '), gr=[...pg.gss].map(g=>`/${g.name} ${g.obj} 0 R`).join(' ');
      kids.push(pdf.add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${f3(A4W)} ${f3(A4H)}] /Contents ${cid} 0 R /Resources << /ProcSet [/PDF /Text /ImageB /ImageC /ImageI]${fr?` /Font << ${fr} >>`:''}${xr?` /XObject << ${xr} >>`:''}${gr?` /ExtGState << ${gr} >>`:''} >> >>`)); }
    pdf.set(pagesId,`<< /Type /Pages /Count ${kids.length} /Kids [${kids.map(k=>k+' 0 R').join(' ')}] >>`);
    const root=pdf.add(`<< /Type /Catalog /Pages ${pagesId} 0 R /ViewerPreferences << /PrintScaling /None >> /Lang (ko-KR) >>`);
    const d=new Date(), p2=v=>String(v).padStart(2,'0'); const ds=`D:${d.getFullYear()}${p2(d.getMonth()+1)}${p2(d.getDate())}${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
    const info=pdf.add(`<< /Title ${pdfStr(this.opt.title||'학습지')} /Creator ${pdfStr('송우찬수학학원 HCS')} /Producer ${pdfStr('HCS 글자 PDF')} /CreationDate (${ds}) >>`);
    return pdf.build(root,info);
  }
}

// ───────────────────────── 한 쪽 그리기 ─────────────────────────
class PagePainter{
  constructor(doc,el){ this.deco=null; this.doc=doc; this.el=el; this.ops=[]; this.fonts=new Set(); this.xobjs=new Set(); this.gss=new Set(); const r=el.getBoundingClientRect(); this.k=A4W/r.width; this.ox=r.left; this.oy=r.top; this.ell=null; }
  X(x){ return (x-this.ox)*this.k; } Y(y){ return A4H-(y-this.oy)*this.k; }
  run(){ this.walk(this.el,true); }
  rectPath(r){ return `${f3(this.X(r.left))} ${f3(this.Y(r.bottom))} ${f3(r.width*this.k)} ${f3(r.height*this.k)} re`; }
  roundPath(x,y,w,h,rad){ // 화면 좌표(px), 네 모서리 반지름
    const k=this.k, X=v=>f3(this.X(v)), Y=v=>f3(this.Y(v)); const [tl,tr,br,bl]=rad.map(v=>Math.max(0,Math.min(v,w/2,h/2))); const c=0.5523;
    if(!(tl||tr||br||bl)) return `${X(x)} ${Y(y+h)} ${f3(w*k)} ${f3(h*k)} re`;
    let s=`${X(x+tl)} ${Y(y)} m ${X(x+w-tr)} ${Y(y)} l`;
    if(tr) s+=` ${X(x+w-tr+tr*c)} ${Y(y)} ${X(x+w)} ${Y(y+tr-tr*c)} ${X(x+w)} ${Y(y+tr)} c`;
    s+=` ${X(x+w)} ${Y(y+h-br)} l`; if(br) s+=` ${X(x+w)} ${Y(y+h-br+br*c)} ${X(x+w-br+br*c)} ${Y(y+h)} ${X(x+w-br)} ${Y(y+h)} c`;
    s+=` ${X(x+bl)} ${Y(y+h)} l`; if(bl) s+=` ${X(x+bl-bl*c)} ${Y(y+h)} ${X(x)} ${Y(y+h-bl+bl*c)} ${X(x)} ${Y(y+h-bl)} c`;
    s+=` ${X(x)} ${Y(y+tl)} l`; if(tl) s+=` ${X(x)} ${Y(y+tl-tl*c)} ${X(x+tl-tl*c)} ${Y(y)} ${X(x+tl)} ${Y(y)} c`;
    return s+' h'; }
  withAlpha(a,fn){ if(a<0.995){ const g=this.doc.gstate(a); this.gss.add(g); this.ops.push('q /'+g.name+' gs'); fn(); this.ops.push('Q'); } else fn(); }

  walk(el,isRoot){
    const cs=getComputedStyle(el); if(cs.display==='none') return;
    const tag=el.tagName, T=tag.toUpperCase();
    if(el.classList&&el.classList.contains('katex-mathml')) return;
    const vis=cs.visibility==='visible';
    if(T==='IMG'){ if(vis) this.img(el,cs); return; }
    if(T==='SVG'){ if(vis) this.inlineSvg(el,cs); return; }
    if(T==='BR'||T==='WBR'||T==='SCRIPT'||T==='STYLE') return;
    if(T==='CANVAS'){ if(vis){ try{ const r=el.getBoundingClientRect(); const im=this.doc.imageFromCanvas(el); this.xobjs.add(im); this.ops.push(`q ${f3(r.width*this.k)} 0 0 ${f3(r.height*this.k)} ${f3(this.X(r.left))} ${f3(this.Y(r.bottom))} cm /${im.name} Do Q`); }catch(e){} } return; }
    const op=parseFloat(cs.opacity); const faded=op<0.995; if(faded){ if(op<=0.004) return; const g=this.doc.gstate(op); this.gss.add(g); this.ops.push('q /'+g.name+' gs'); }
    if(vis&&!isRoot) this.box(el,cs,T);
    else if(vis&&isRoot) this.box(el,cs,T,true);
    const deco0=this.deco; const tdl=cs.textDecorationLine; if(tdl&&tdl!=='none'){ const dc=parseColor(cs.textDecorationColor)||parseColor(cs.color); if(dc) this.deco={line:tdl,color:dc,style:cs.textDecorationStyle,prev:deco0}; } else if(cs.display==='inline-block'||cs.display==='inline-flex'||cs.position==='absolute'||cs.position==='fixed'||cs.float!=='none') this.deco=null;   // 줄 꾸밈은 안쪽 글자로 이어지지만 따로 놓인 칸으로는 넘어가지 않음
    let clipped=false, ell=null;
    if(cs.overflowX!=='visible'||cs.overflowY!=='visible'){
      if(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1){ const r=el.getBoundingClientRect(); const bl=parseFloat(cs.borderLeftWidth)||0, bt=parseFloat(cs.borderTopWidth)||0, brw=parseFloat(cs.borderRightWidth)||0, bb=parseFloat(cs.borderBottomWidth)||0;
        const cr={left:r.left+bl,top:r.top+bt,right:r.right-brw,bottom:r.bottom-bb}; cr.width=cr.right-cr.left; cr.height=cr.bottom-cr.top;
        if(cr.width>0&&cr.height>0){ this.ops.push('q '+this.rectPath(cr)+' W n'); clipped=true;
          if(cs.textOverflow==='ellipsis'&&el.scrollWidth>el.clientWidth+1){ ell=this.ell; this.ell={right:cr.right-(parseFloat(cs.paddingRight)||0),done:false}; } } } }
    for(let n=el.firstChild;n;n=n.nextSibling){ if(n.nodeType===1) this.walk(n,false); else if(n.nodeType===3&&vis) this.text(n,el,cs); }
    if(clipped){ this.ops.push('Q'); if(cs.textOverflow==='ellipsis') this.ell=ell; }
    this.deco=deco0;
    if(faded) this.ops.push('Q');
  }

  // 칸 배경·테두리·단 사이 선
  box(el,cs,T,isRoot){
    const bg=parseColor(cs.backgroundColor), bi=cs.backgroundImage;
    const bw=[parseFloat(cs.borderTopWidth)||0,parseFloat(cs.borderRightWidth)||0,parseFloat(cs.borderBottomWidth)||0,parseFloat(cs.borderLeftWidth)||0];
    const bs=[cs.borderTopStyle,cs.borderRightStyle,cs.borderBottomStyle,cs.borderLeftStyle];
    const hasB=bw.some((w,i)=>w>0&&bs[i]!=='none'&&bs[i]!=='hidden');
    const rule=cs.columnRuleStyle!=='none'&&parseFloat(cs.columnRuleWidth)>0&&cs.columnCount!=='auto'&&+cs.columnCount>1;
    const grad=bi&&bi!=='none';
    if(!bg&&!hasB&&!rule&&!grad) return;
    const inline=cs.display==='inline';
    const rects=inline?[...el.getClientRects()]:[el.getBoundingClientRect()];
    const rad=[cs.borderTopLeftRadius,cs.borderTopRightRadius,cs.borderBottomRightRadius,cs.borderBottomLeftRadius].map(v=>parseFloat(v)||0);
    for(const r of rects){ if(!(r.width>0||r.height>0)) continue;
      if(bg&&!(isRoot&&bg[0]>0.999&&bg[1]>0.999&&bg[2]>0.999)&&r.width>0&&r.height>0) this.withAlpha(bg[3],()=>this.ops.push(rgbOp(bg)+' '+this.roundPath(r.left,r.top,r.width,r.height,rad)+' f'));
      if(grad) this.gradient(cs,bi,r);
      if(hasB) this.borders(el,cs,r,bw,bs,rad,T);
    }
    if(rule) this.colRule(el,cs);
  }
  // 색이 같은 줄무늬 배경(위클리 가운데 선)만 — linear-gradient(같은 색, 같은 색) 크기 지정
  gradient(cs,bi,r){
    const m=/^linear-gradient\((.*)\)$/.exec(bi.trim()); if(!m) return;
    const cols=m[1].match(/rgba?\([^)]*\)/g)||[]; if(cols.length<2||cols.some(c=>c!==cols[0])) return; const c=parseColor(cols[0]); if(!c) return;
    const sz=(cs.backgroundSize||'').split(' '); if(sz.length<2||cs.backgroundRepeat.indexOf('no-repeat')<0) return;
    const dim=(v,full)=>v.endsWith('%')?full*parseFloat(v)/100:(v.endsWith('px')?parseFloat(v):NaN); const w=dim(sz[0],r.width), h=dim(sz[1],r.height); if(!(w>0&&h>0)) return;
    const pos=(v,full,size)=>v.endsWith('%')?(full-size)*parseFloat(v)/100:(parseFloat(v)||0); const x=r.left+pos(cs.backgroundPositionX||'0%',r.width,w), y=r.top+pos(cs.backgroundPositionY||'0%',r.height,h);
    this.withAlpha(c[3],()=>this.ops.push(rgbOp(c)+' '+this.rectPath({left:x,top:y,right:x+w,bottom:y+h,width:w,height:h})+' f'));
  }
  borders(el,cs,r,bw,bs,rad,T){
    const col=[parseColor(cs.borderTopColor),parseColor(cs.borderRightColor),parseColor(cs.borderBottomColor),parseColor(cs.borderLeftColor)];
    const k=this.k; const live=i=>bw[i]>0&&bs[i]!=='none'&&bs[i]!=='hidden'&&col[i];
    const same=live(0)&&live(1)&&live(2)&&live(3)&&bw.every(w=>Math.abs(w-bw[0])<0.01)&&bs.every(s=>s===bs[0])&&col.every(c=>c.join()===col[0].join());
    const collapse=(T==='TD'||T==='TH')&&cs.borderCollapse==='collapse';
    if(same&&bs[0]==='solid'&&!collapse&&r.width>bw[0]*2&&r.height>bw[0]*2){ const w=bw[0]; this.withAlpha(col[0][3],()=>this.ops.push(`${rgbOp(col[0],true)} ${f3(w*k)} w [] 0 d `+this.roundPath(r.left+w/2,r.top+w/2,r.width-w,r.height-w,rad.map(v=>Math.max(0,v-w/2)))+' S')); return; }
    if(same&&bs[0]==='double'&&bw[0]>=3&&!collapse&&r.width>bw[0]*2&&r.height>bw[0]*2){ const w=bw[0], t=w/3; this.withAlpha(col[0][3],()=>{ for(const o of [t/2,w-t/2]) this.ops.push(`${rgbOp(col[0],true)} ${f3(t*k)} w [] 0 d `+this.roundPath(r.left+o,r.top+o,r.width-2*o,r.height-2*o,rad.map(v=>Math.max(0,v-o)))+' S'); }); return; }
    // 변마다 따로: 실선은 채운 띠(굵은 선·폭 0인 칸도 화면과 같게), 점선·파선은 선
    const side=(i)=>{ if(!live(i)) return; const w=bw[i], c=col[i], st=bs[i];
      if(st!=='dashed'&&st!=='dotted'&&!(st==='double'&&w>=3)){ let x,y,ww,hh;
        if(collapse){ if(i===0){ x=r.left-bw[3]/2; y=r.top-w/2; ww=r.width+bw[3]/2+bw[1]/2; hh=w; } else if(i===2){ x=r.left-bw[3]/2; y=r.bottom-w/2; ww=r.width+bw[3]/2+bw[1]/2; hh=w; } else if(i===3){ x=r.left-w/2; y=r.top-bw[0]/2; ww=w; hh=r.height+bw[0]/2+bw[2]/2; } else { x=r.right-w/2; y=r.top-bw[0]/2; ww=w; hh=r.height+bw[0]/2+bw[2]/2; } }
        else if(i===0){ x=r.left; y=r.top; ww=r.width; hh=w; } else if(i===2){ x=r.left; y=r.bottom-w; ww=r.width; hh=w; } else if(i===3){ x=r.left; y=r.top; ww=w; hh=r.height; } else { x=r.right-w; y=r.top; ww=w; hh=r.height; }
        if(!(ww>0.001&&hh>0.001)) return;
        this.withAlpha(c[3],()=>this.ops.push(`${rgbOp(c)} ${f3(this.X(x))} ${f3(this.Y(y+hh))} ${f3(ww*k)} ${f3(hh*k)} re f`)); return; }
      let x1,y1,x2,y2; const off=collapse?0:w/2;
      if(i===0){ x1=r.left; x2=r.right; y1=y2=r.top+off; } else if(i===2){ x1=r.left; x2=r.right; y1=y2=r.bottom-off; }
      else if(i===3){ y1=r.top; y2=r.bottom; x1=x2=r.left+off; } else { y1=r.top; y2=r.bottom; x1=x2=r.right-off; }
      if(Math.abs(x2-x1)<0.01&&Math.abs(y2-y1)<0.01) return;
      if(st==='double'){ const t=w/3; this.withAlpha(c[3],()=>{ for(const o of [-w/3,w/3]){ const dx=(i===1||i===3)?o:0, dy=(i===0||i===2)?o:0; this.ops.push(`${rgbOp(c,true)} ${f3(t*k)} w [] 0 d 0 J ${f3(this.X(x1+dx))} ${f3(this.Y(y1+dy))} m ${f3(this.X(x2+dx))} ${f3(this.Y(y2+dy))} l S`); } }); return; }
      let dash, cap='0 J';
      if(st==='dashed'){ const dl=(w>=3?2*w:3*w)*k; dash=`[${f3(dl)} ${f3(dl)}] 0 d`; } else { dash=`[0 ${f3(2*w*k)}] 0 d`; cap='1 J'; }
      this.withAlpha(c[3],()=>this.ops.push(`${rgbOp(c,true)} ${f3(w*k)} w ${dash} ${cap} ${f3(this.X(x1))} ${f3(this.Y(y1))} m ${f3(this.X(x2))} ${f3(this.Y(y2))} l S [] 0 d 0 J`)); };
    for(let i=0;i<4;i++) side(i);
  }
  colRule(el,cs){
    const c=parseColor(cs.columnRuleColor); if(!c) return; const n=+cs.columnCount, w=parseFloat(cs.columnRuleWidth), r=el.getBoundingClientRect();
    const pl=parseFloat(cs.paddingLeft)||0, pr=parseFloat(cs.paddingRight)||0, pt=parseFloat(cs.paddingTop)||0, pb=parseFloat(cs.paddingBottom)||0, bl=parseFloat(cs.borderLeftWidth)||0, br=parseFloat(cs.borderRightWidth)||0, bt=parseFloat(cs.borderTopWidth)||0, bb=parseFloat(cs.borderBottomWidth)||0;
    const L=r.left+bl+pl, R=r.right-br-pr, top=r.top+bt+pt, bot=r.bottom-bb-pb; let gap=parseFloat(cs.columnGap); if(!isFinite(gap)) gap=parseFloat(cs.fontSize)||16; const cw=(R-L-(n-1)*gap)/n;
    // 실제로 내용이 든 단 사이에만 선
    let maxR=L; try{ const rg=this.doc.range; rg.selectNodeContents(el); const cr=rg.getBoundingClientRect(); if(cr.width>0) maxR=cr.right; }catch(e){ maxR=R; }
    const st=cs.columnRuleStyle; const dash=st==='dashed'?`[${f3(3*w*this.k)} ${f3(3*w*this.k)}] 0 d`:st==='dotted'?`[0 ${f3(2*w*this.k)}] 0 d 1 J`:'[] 0 d';
    for(let i=1;i<n;i++){ const x=L+i*cw+(i-1)*gap+gap/2; if(maxR<x+gap/2-1) break; this.withAlpha(c[3],()=>this.ops.push(`${rgbOp(c,true)} ${f3(w*this.k)} w ${dash} ${f3(this.X(x))} ${f3(this.Y(top))} m ${f3(this.X(x))} ${f3(this.Y(bot))} l S [] 0 d 0 J`)); }
  }

  // ── 글자 ──
  text(node,pa,cs){
    const s=node.nodeValue; if(!s||!s.trim()) return;
    if(this.ell&&this.ell.done) return;
    const col=parseColor(cs.color); if(!col) return;
    const doc=this.doc, rg=doc.range, k=this.k;
    const weight=parseInt(cs.fontWeight,10)||400, italic=cs.fontStyle!=='normal', fams=famList(cs.fontFamily);
    const cands=[]; let unknownBefore=false;   // 글꼴 목록 순서대로: [얼굴, 그 앞에 모르는 글꼴이 있었나]
    for(const f of fams){ const pf=pickFace(f,weight,italic); if(!pf){ unknownBefore=true; continue; } const face=doc.faces.get(pf.id); if(face) cands.push({pf,face,after:unknownBefore}); }
    const m=doc.metric(cs);
    // 글자마다 자리 재기
    const items=[]; const n=s.length;
    for(let i=0;i<n;){ const cp=s.codePointAt(i), len=cp>0xFFFF?2:1; const at=i; i+=len;
      if(SKIP_CP.has(cp)) continue;
      rg.setStart(node,at); rg.setEnd(node,at+len); const rs=rg.getClientRects(); if(!rs.length) continue; let r=rs[0]; if(rs.length>1){ for(const q of rs){ if(q.width>r.width) r=q; } }
      if(!(r.width>0)||!(r.height>0)) continue;
      let pick=null, ge=null;
      if(cp===0x20||cp===0xA0){ if(cands.length){ ge=doc.glyph(cands[0].face,0x20); if(ge) pick=cands[0]; } if(!pick) continue; }
      else { for(const c of cands){ if(c.after) break; const e=doc.glyph(c.face,cp); if(e){ pick=c; ge=e; break; } } }
      items.push({cp,ch:s.slice(at,at+len),r,pick,ge}); }
    if(!items.length) return;
    // 말줄임(…): 칸 밖으로 나가는 글자는 빼고 … 을 붙임
    if(this.ell){ const el=this.ell; let ellW=0, ec=cands[0], eg=ec?doc.glyph(ec.face,0x2026):null; if(eg) ellW=eg.adv/ec.face.upm*m.size; const cut=items.findIndex(it=>it.r.right>el.right-ellW+0.5&&it.r.right>el.right+0.5||it.r.left>=el.right);
      const over=items.some(it=>it.r.right>el.right+0.5);
      if(over){ const j=items.findIndex(it=>it.r.right>el.right-ellW+0.01); if(j>=0){ const at=items[j]; items.length=j; if(eg) items.push({cp:0x2026,ch:'…',r:{left:at.r.left,right:at.r.left+ellW,top:at.r.top,bottom:at.r.bottom,width:ellW,height:at.r.height},pick:ec,ge:eg}); el.done=true; } } void cut; }
    // 같은 줄·같은 글꼴끼리 묶어 한 번에 찍음
    let run=null; const flush=()=>{ if(!run) return; if(run.pick) this.emitRun(run,cs,col,m); else this.rasterRun(run,cs,col,m,pa); run=null; };
    for(const it of items){
      const key=it.pick?it.pick.pf.id:'';
      if(run&&run.key===key&&Math.abs(it.r.top-run.top)<0.6&&it.r.left>=run.lastRight-m.size*0.6&&it.r.left<=run.lastRight+m.size*4){ run.items.push(it); run.lastRight=it.r.right; }
      else { flush(); run={key,pick:it.pick,top:it.r.top,h:it.r.height,items:[it],lastRight:it.r.right}; }
    }
    flush();
  }
  emitRun(run,cs,col,m){
    const doc=this.doc, k=this.k, face=run.pick.face, pf=run.pick.pf; const sc=Math.abs(run.h/m.h-1)>0.01?run.h/m.h:1; const size=m.size*sc*k; if(!(size>0.05)) return;
    const base=run.top+m.asc*sc; const x0=this.X(run.items[0].r.left), y0=this.Y(base);
    let tj='', pen=x0, hexrun='';
    for(let i=0;i<run.items.length;i++){ const it=run.items[i]; const x=this.X(it.r.left); const adj=(pen-x)*1000/size;
      if(i&&Math.abs(adj)>=0.6){ if(hexrun){ tj+='<'+hexrun+'>'; hexrun=''; } tj+=f2(adj); pen=x; }
      hexrun+=hex4(it.ge.nid); pen+=it.ge.adv/face.upm*size; doc.stat.chars++; }
    if(hexrun) tj+='<'+hexrun+'>';
    this.fonts.add(face);
    const tm=pf.fauxItalic?`1 0 0.25 1 ${f3(x0)} ${f3(y0)} Tm`:`1 0 0 1 ${f3(x0)} ${f3(y0)} Tm`;
    let pre=rgbOp(col), post='';
    if(pf.fauxBold){ pre+=' '+rgbOp(col,true)+` ${f3(size/24)} w 2 Tr`; post=' 0 Tr'; }
    this.withAlpha(col[3],()=>this.ops.push(`BT /${face.res} ${f3(size)} Tf ${pre} ${tm} [${tj}] TJ${post} ET`));
    for(let d=this.deco;d;d=d.prev){ const fk=face.fk; const th=Math.max(0.5,((fk.underlineThickness||face.upm/14)/face.upm)*m.size*sc); const x1=run.items[0].r.left, x2=run.lastRight; const lines=[];
      if(/underline/.test(d.line)) lines.push(base-((fk.underlinePosition||-face.upm/10)/face.upm)*m.size*sc+th/2); if(/line-through/.test(d.line)) lines.push(base-((fk.xHeight||face.upm*0.5)/face.upm)*m.size*sc*0.5); if(/overline/.test(d.line)) lines.push(run.top+th/2);
      const dash=d.style==='dashed'?`[${f3(3*th*k)} ${f3(3*th*k)}] 0 d`:d.style==='dotted'?`[${f3(th*k)} ${f3(th*k)}] 0 d`:'[] 0 d';
      for(const y of lines) this.withAlpha(d.color[3],()=>this.ops.push(`${rgbOp(d.color,true)} ${f3(th*k)} w ${dash} 0 J ${f3(this.X(x1))} ${f3(this.Y(y))} m ${f3(this.X(x2))} ${f3(this.Y(y))} l S [] 0 d`)); }
  }
  // 받아 둔 글꼴에 없는 글자(컴퓨터 글꼴로 그려진 글자): 그 글자만 높은 화질 그림으로
  rasterRun(run,cs,col,m,pa){
    const doc=this.doc; try{
      const S=6, pad=Math.ceil(m.size*0.35); const l=run.items[0].r.left, rgt=run.lastRight, w=rgt-l, sc=Math.abs(run.h/m.h-1)>0.01?run.h/m.h:1; const base=run.top+m.asc*sc;
      const cw=Math.ceil((w+pad*2)*S), chh=Math.ceil((run.h+pad*2)*S); if(!(cw>0&&chh>0)||cw*chh>40e6) return;
      const cv=document.createElement('canvas'); cv.width=cw; cv.height=chh; const cx=cv.getContext('2d'); cx.scale(S,S);
      cx.font=`${cs.fontStyle} ${cs.fontWeight} ${m.size*sc}px ${cs.fontFamily}`; cx.fillStyle=`rgb(${Math.round(col[0]*255)},${Math.round(col[1]*255)},${Math.round(col[2]*255)})`; cx.textBaseline='alphabetic';
      for(const it of run.items){ cx.fillText(it.ch,it.r.left-l+pad,base-run.top+pad); doc.stat.raster++; doc.stat.missing[it.ch]=(doc.stat.missing[it.ch]||0)+1; }
      const im=doc.imageFromCanvas(cv); this.xobjs.add(im);
      const R={left:l-pad,top:run.top-pad,width:w+pad*2,height:run.h+pad*2}; this.withAlpha(col[3],()=>this.ops.push(`q ${f3(R.width*this.k)} 0 0 ${f3(R.height*this.k)} ${f3(this.X(R.left))} ${f3(this.Y(R.top+R.height))} cm /${im.name} Do Q`));
    }catch(e){ console.warn('[PDF 글자 그림]',e); }
  }

  // ── 그림(img) ──
  img(el,cs){
    const r0=el.getBoundingClientRect(); if(!(r0.width>0&&r0.height>0)) return; const src=el.currentSrc||el.getAttribute('src')||''; if(!src) return;
    const bl=parseFloat(cs.borderLeftWidth)||0,bt=parseFloat(cs.borderTopWidth)||0,brw=parseFloat(cs.borderRightWidth)||0,bb=parseFloat(cs.borderBottomWidth)||0,pl=parseFloat(cs.paddingLeft)||0,pt=parseFloat(cs.paddingTop)||0,pr=parseFloat(cs.paddingRight)||0,pb=parseFloat(cs.paddingBottom)||0;
    this.box(el,cs,'IMG');
    const cb={left:r0.left+bl+pl,top:r0.top+bt+pt,width:r0.width-bl-brw-pl-pr,height:r0.height-bt-bb-pt-pb}; if(!(cb.width>0&&cb.height>0)) return;
    // 그림 맞춤(object-fit): 칸과 그림의 가로세로 비율이 다르면 화면처럼 비율을 지켜 놓음
    let r=cb, cut=false; const of=cs.objectFit||'fill', iw=el.naturalWidth||0, ih=el.naturalHeight||0;
    if(of!=='fill'&&iw>0&&ih>0){ const mn=Math.min(cb.width/iw,cb.height/ih), mx=Math.max(cb.width/iw,cb.height/ih); let w,h;
      if(of==='contain'){ w=iw*mn; h=ih*mn; } else if(of==='cover'){ w=iw*mx; h=ih*mx; cut=true; } else if(of==='none'){ w=iw; h=ih; cut=true; } else { const q=Math.min(1,mn); w=iw*q; h=ih*q; }
      const ps=(cs.objectPosition||'50% 50%').trim().split(/\s+/); const at=(v,free)=>v===undefined?free/2:(v.endsWith('%')?free*parseFloat(v)/100:(parseFloat(v)||0));
      r={left:cb.left+at(ps[0],cb.width-w),top:cb.top+at(ps[1],cb.height-h),width:w,height:h}; }
    const op=parseFloat(cs.opacity); const doc=this.doc;
    if(cut) this.ops.push('q '+this.rectPath({left:cb.left,top:cb.top,right:cb.left+cb.width,bottom:cb.top+cb.height,width:cb.width,height:cb.height})+' W n');
    const draw=()=>{
      if(/^data:image\/svg\+xml/i.test(src)){ if(this.svgImage(src,r)) { doc.stat.svg++; return; }
        // 처리 못 하는 svg: 높은 화질(600dpi) 그림으로
        try{ const S=6.25; const cv=document.createElement('canvas'); cv.width=Math.max(1,Math.round(r.width*S)); cv.height=Math.max(1,Math.round(r.height*S)); cv.getContext('2d').drawImage(el,0,0,cv.width,cv.height); const im=doc.imageFromCanvas(cv); this.xobjs.add(im); this.ops.push(`q ${f3(r.width*this.k)} 0 0 ${f3(r.height*this.k)} ${f3(this.X(r.left))} ${f3(this.Y(r.top+r.height))} cm /${im.name} Do Q`); doc.stat.svgRaster++; }catch(e){ console.warn('[PDF svg 그림]',e); }
        return; }
      const im=doc.imageFromSrc(src,el); this.xobjs.add(im); doc.stat.img++;
      this.ops.push(`q ${f3(r.width*this.k)} 0 0 ${f3(r.height*this.k)} ${f3(this.X(r.left))} ${f3(this.Y(r.top+r.height))} cm /${im.name} Do Q`); };
    if(op<0.995) this.withAlpha(op,draw); else draw();
    if(cut) this.ops.push('Q');
  }
  // svg 그림을 선 그림 그대로 — 쓰는 요소: svg·g·path·line·rect·circle·ellipse·polyline·polygon. 그 밖(글자·무늬·잘라내기 …)이 있으면 false
  svgImage(src,r){
    let txt; try{ const c=src.indexOf(','); const head=src.slice(0,c); txt=/;base64/i.test(head)?new TextDecoder().decode(Uint8Array.from(atob(src.slice(c+1).replace(/\s+/g,'')),ch=>ch.charCodeAt(0))):decodeURIComponent(src.slice(c+1)); }catch(e){ return false; }
    let root; try{ const d=new DOMParser().parseFromString(txt,'image/svg+xml'); root=d.documentElement; if(!root||root.nodeName.toLowerCase()!=='svg'||d.getElementsByTagName('parsererror').length) return false; }catch(e){ return false; }
    const OK=new Set(['svg','g','path','line','rect','circle','ellipse','polyline','polygon','title','desc','metadata']);
    for(const e of root.getElementsByTagName('*')){ if(!OK.has(e.nodeName.toLowerCase())) return false; if(e.hasAttribute('clip-path')||e.hasAttribute('mask')||e.hasAttribute('filter')||e.hasAttribute('marker-start')||e.hasAttribute('marker-end')||e.hasAttribute('marker-mid')||e.hasAttribute('class')) return false; }
    const ops=[]; try{
      const len=(v,def)=>{ if(v==null||v==='') return def; const m=/^\s*(-?[\d.]+(?:e[+-]?\d+)?)\s*(px|pt|mm|cm|in|em|%)?\s*$/i.exec(v); if(!m) return def; const x=parseFloat(m[1]), u=(m[2]||'px').toLowerCase(); return u==='px'?x:u==='pt'?x*96/72:u==='mm'?x*96/25.4:u==='cm'?x*96/2.54:u==='in'?x*96:u==='em'?x*16:def; };
      const vbOf=e=>{ const a=(e.getAttribute('viewBox')||'').trim().split(/[\s,]+/).map(Number); return a.length===4&&a.every(isFinite)&&a[2]>0&&a[3]>0?a:null; };
      const fit=(e,x,y,w,h)=>{ const vb=vbOf(e); if(!vb) return [1,0,0,1,x,y]; const par=(e.getAttribute('preserveAspectRatio')||'xMidYMid meet').trim().split(/\s+/); let sx=w/vb[2], sy=h/vb[3], tx=x, ty=y;
        if(par[0]!=='none'){ const s=par[1]==='slice'?Math.max(sx,sy):Math.min(sx,sy); const ax=/xMin/.test(par[0])?0:/xMax/.test(par[0])?1:0.5, ay=/YMin/.test(par[0])?0:/YMax/.test(par[0])?1:0.5; tx+=(w-vb[2]*s)*ax; ty+=(h-vb[3]*s)*ay; sx=sy=s; }
        return [sx,0,0,sy,tx-vb[0]*sx,ty-vb[1]*sy]; };
      const vb0=vbOf(root); const iw=len(root.getAttribute('width'),vb0?vb0[2]:300), ih=len(root.getAttribute('height'),vb0?vb0[3]:150);
      // 화면(px) → PDF(pt, 위아래 뒤집힘)
      const k=this.k; const base=[k,0,0,-k,this.X(r.left),this.Y(r.top)];
      // img 칸에 그림을 꽉 채움(가로세로 비율이 다르면 가운데 맞춤)
      const M0=mmul(base, vb0?fit(root,0,0,r.width,r.height):[r.width/iw,0,0,r.height/ih,0,0]);
      const styleOf=e=>{ const o={}; const st=e.getAttribute('style'); if(st) st.split(';').forEach(p=>{ const i=p.indexOf(':'); if(i>0) o[p.slice(0,i).trim()]=p.slice(i+1).trim(); }); return o; };
      const PROPS=['fill','stroke','stroke-width','stroke-linecap','stroke-linejoin','stroke-dasharray','stroke-dashoffset','stroke-miterlimit','fill-rule','fill-opacity','stroke-opacity','opacity','color','display','visibility'];
      const walk=(e,M,inh)=>{ const name=e.nodeName.toLowerCase(); if(name==='title'||name==='desc'||name==='metadata') return;
        const so=styleOf(e); const st=Object.assign({},inh); let opac=1;
        for(const p of PROPS){ let v=so[p]; if(v===undefined) v=e.getAttribute(p); if(v==null||v===''||v==='inherit') continue; if(p==='opacity'){ opac=parseFloat(v); continue; } st[p]=v; }
        if(st.display==='none') return; st._op=(inh._op===undefined?1:inh._op)*(isFinite(opac)?opac:1);
        let m=M; const tf=e.getAttribute('transform'); if(tf) m=mmul(M,parseTransform(tf));
        if(name==='svg'&&e!==root){ const x=len(e.getAttribute('x'),0), y=len(e.getAttribute('y'),0); const vb=vbOf(e); const w=len(e.getAttribute('width'),vb?vb[2]:0), h=len(e.getAttribute('height'),vb?vb[3]:0); m=mmul(m,vb&&w>0&&h>0?fit(e,x,y,w,h):[1,0,0,1,x,y]); }
        if(name==='svg'||name==='g'){ for(const c of e.children) walk(c,m,st); return; }
        if(st.visibility==='hidden'||st.visibility==='collapse') return;
        const A=n=>parseFloat(e.getAttribute(n))||0; let p='';
        if(name==='path'){ const d=e.getAttribute('d'); if(!d) return; p=pathOps(d); }
        else if(name==='line') p=`${f2(A('x1'))} ${f2(A('y1'))} m ${f2(A('x2'))} ${f2(A('y2'))} l`;
        else if(name==='rect'){ const x=A('x'),y=A('y'),w=A('width'),h=A('height'); if(!(w>0&&h>0)) return; let rx=e.hasAttribute('rx')?A('rx'):(e.hasAttribute('ry')?A('ry'):0), ry=e.hasAttribute('ry')?A('ry'):rx; rx=Math.min(rx,w/2); ry=Math.min(ry,h/2);
          if(rx>0&&ry>0) p=pathOps(`M${x+rx} ${y}H${x+w-rx}A${rx} ${ry} 0 0 1 ${x+w} ${y+ry}V${y+h-ry}A${rx} ${ry} 0 0 1 ${x+w-rx} ${y+h}H${x+rx}A${rx} ${ry} 0 0 1 ${x} ${y+h-ry}V${y+ry}A${rx} ${ry} 0 0 1 ${x+rx} ${y}Z`); else p=`${f2(x)} ${f2(y)} ${f2(w)} ${f2(h)} re`; }
        else if(name==='circle'||name==='ellipse'){ const cx=A('cx'),cy=A('cy'),rx=name==='circle'?A('r'):A('rx'),ry=name==='circle'?A('r'):A('ry'); if(!(rx>0&&ry>0)) return; p=pathOps(`M${cx-rx} ${cy}A${rx} ${ry} 0 1 0 ${cx+rx} ${cy}A${rx} ${ry} 0 1 0 ${cx-rx} ${cy}Z`); }
        else if(name==='polyline'||name==='polygon'){ const a=(e.getAttribute('points')||'').trim().split(/[\s,]+/).map(Number); if(a.length<4||a.some(v=>!isFinite(v))) return; p=`${f2(a[0])} ${f2(a[1])} m`; for(let i=2;i+1<a.length;i+=2) p+=` ${f2(a[i])} ${f2(a[i+1])} l`; if(name==='polygon') p+=' h'; }
        else return;
        if(!p) return;
        const cur=st.color||'#000'; const res=v=>v==='currentColor'?cur:v;
        if(/url\(/.test(st.fill||'')||/url\(/.test(st.stroke||'')) throw new Error('무늬 채움');
        let fill=st.fill===undefined?[0,0,0,1]:parseColor(res(st.fill)), stroke=st.stroke===undefined?null:parseColor(res(st.stroke));
        if(name==='line'||name==='polyline') { if(name==='line') fill=null; }
        const sw=st['stroke-width']===undefined?1:len(st['stroke-width'],1); if(stroke&&!(sw>0)) stroke=null;
        if(!fill&&!stroke) return;
        const fo=(fill?fill[3]:1)*(st['fill-opacity']===undefined?1:parseFloat(st['fill-opacity']))*st._op, sop=(stroke?stroke[3]:1)*(st['stroke-opacity']===undefined?1:parseFloat(st['stroke-opacity']))*st._op;
        let s=`q ${mat(m)} cm`; let alpha=1; if(fill&&stroke){ alpha=Math.min(fo,sop); } else alpha=fill?fo:sop; if(alpha<=0.004) return;
        if(alpha<0.995){ const g=this.doc.gstate(alpha); this.gss.add(g); s+=' /'+g.name+' gs'; }
        if(fill) s+=' '+rgbOp(fill);
        if(stroke){ s+=' '+rgbOp(stroke,true)+' '+f3(sw)+' w'; const lc=st['stroke-linecap'], lj=st['stroke-linejoin']; s+=' '+(lc==='round'?1:lc==='square'?2:0)+' J '+(lj==='round'?1:lj==='bevel'?2:0)+' j'; const ml=parseFloat(st['stroke-miterlimit']); s+=' '+f3(ml>=1?ml:4)+' M';
          const da=st['stroke-dasharray']; if(da&&da!=='none'){ let a=da.split(/[\s,]+/).filter(Boolean).map(v=>len(v,NaN)); if(a.length&&a.every(v=>isFinite(v)&&v>=0)&&a.some(v=>v>0)){ if(a.length%2) a=a.concat(a); s+=` [${a.map(f3).join(' ')}] ${f3(len(st['stroke-dashoffset'],0))} d`; } } }
        const evenodd=st['fill-rule']==='evenodd';
        s+=' '+p+' '+(fill&&stroke?(evenodd?'B*':'B'):fill?(evenodd?'f*':'f'):'S')+' Q'; ops.push(s); };
      // 그림 칸 밖으로 나가는 선은 잘라 냄
      ops.push('q '+this.rectPath({left:r.left,top:r.top,right:r.left+r.width,bottom:r.top+r.height,width:r.width,height:r.height})+' W n');
      walk(root,M0,{}); ops.push('Q');
    }catch(e){ return false; }
    for(const o of ops) this.ops.push(o); return true;
  }
  // 수식 속 기호 그림(근호·큰 괄호·화살표): 화면에 놓인 자리 그대로
  inlineSvg(svg,cs){
    const r=svg.getBoundingClientRect(); if(!(r.width>0&&r.height>0)) return; const k=this.k;
    const vbv=svg.viewBox&&svg.viewBox.baseVal; const vb=vbv&&vbv.width>0&&vbv.height>0?[vbv.x,vbv.y,vbv.width,vbv.height]:null;
    let M; if(vb){ const par=(svg.getAttribute('preserveAspectRatio')||'xMidYMid meet').trim().split(/\s+/); let sx=r.width/vb[2], sy=r.height/vb[3], tx=r.left, ty=r.top;
      if(par[0]!=='none'){ const s=par[1]==='slice'?Math.max(sx,sy):Math.min(sx,sy); const ax=/xMin/.test(par[0])?0:/xMax/.test(par[0])?1:0.5, ay=/YMin/.test(par[0])?0:/YMax/.test(par[0])?1:0.5; tx+=(r.width-vb[2]*s)*ax; ty+=(r.height-vb[3]*s)*ay; sx=sy=s; }
      M=[sx,0,0,sy,tx-vb[0]*sx,ty-vb[1]*sy]; } else M=[1,0,0,1,r.left,r.top];
    const B=[k,0,0,-k,-this.ox*k,A4H+this.oy*k]; const PM=mmul(B,M);
    const clip=(cs.overflow!=='visible'||true)?('q '+this.rectPath(r)+' W n'):'q';
    const out=[clip]; let any=false;
    const each=(e)=>{ const name=e.nodeName.toLowerCase(); const ecs=getComputedStyle(e); if(ecs.display==='none'||ecs.visibility!=='visible') return;
      if(name==='g'||name==='svg'){ for(const c of e.children) each(c); return; }
      const fill=name==='line'?null:parseColor(ecs.fill), stroke=parseColor(ecs.stroke), sw=parseFloat(ecs.strokeWidth)||0; const st=stroke&&sw>0;
      if(!fill&&!st) return;
      if(name==='path'){ const d=e.getAttribute('d'); if(!d) return;
        if(fill&&!st){ const f=this.doc.form(d); if(!f) return; this.xobjs.add(f); out.push(`q ${rgbOp(fill)} ${mat(PM)} cm /${f.name} Do Q`); any=true; return; }
        let p; try{ p=pathOps(d); }catch(err){ return; } out.push(`q ${mat(PM)} cm ${fill?rgbOp(fill):''} ${st?rgbOp(stroke,true)+' '+f3(sw/(Math.sqrt(Math.abs(M[0]*M[3]))||1))+' w':''} ${p} ${fill&&st?'B':fill?'f':'S'} Q`); any=true; }
      else if(name==='line'&&st){ const pv=(a,full)=>{ const v=e.getAttribute(a)||'0'; return v.trim().endsWith('%')?parseFloat(v)/100*full:parseFloat(v)||0; }; const W=vb?vb[2]:r.width, H=vb?vb[3]:r.height;
        const x1=pv('x1',W),y1=pv('y1',H),x2=pv('x2',W),y2=pv('y2',H); const pt=(x,y)=>f3(PM[0]*x+PM[2]*y+PM[4])+' '+f3(PM[1]*x+PM[3]*y+PM[5]); out.push(`q ${rgbOp(stroke,true)} ${f3(sw*k)} w ${pt(x1,y1)} m ${pt(x2,y2)} l S Q`); any=true; }
      else if(name==='rect'&&fill){ const A=n=>parseFloat(e.getAttribute(n))||0; out.push(`q ${rgbOp(fill)} ${mat(PM)} cm ${f2(A('x'))} ${f2(A('y'))} ${f2(A('width'))} ${f2(A('height'))} re f Q`); any=true; }
    };
    for(const c of svg.children) each(c);
    out.push('Q'); if(any) for(const o of out) this.ops.push(o);
  }
}

// 미리 준비: PDF 받기 창이 열릴 때 글꼴 도구와 자주 쓰는 글꼴을 뒤에서 읽어 둠 → 「다운로드」를 누르면 바로 시작
async function warm(){ try{ const d=new Doc({}); await d.ensureFontkit(); const want=[['Pretendard',400,0],['Pretendard',800,0],['Pretendard',600,0],['Pretendard',700,0],['Pretendard',500,0],['KaTeX_Main',400,0],['KaTeX_Math',400,1]];
    for(const [f,w,i] of want){ const pf=pickFace(f,w,!!i); const fk=await fontFile(d.faceUrl(pf)); try{ fk.glyphForCodePoint(0x41).path; }catch(e){} await new Promise(r=>setTimeout(r,0)); } }catch(e){} }
window.HCSPDF={ create:opt=>new Doc(opt), warm, version:'2026.12.25c' };
})();
