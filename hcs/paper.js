/* ═══════════════════════════════════════════════════════════
   시험지 「종이」 (2026.12.26) — HCS가 그린 문제 쪽을 정답 없이 그대로 떠서, 학생 앱 답안 제출 화면에 같은 종이로 보여 줌
   · 만들기(HCS)  : HwPaper.make(쪽 배열) → { v, base, css, pages:[{label, html}] } — 화면에 실제로 쓰인 모양(css)만 골라 담음
   · 저장         : Storage sheetPapers/{시험id} (gzip). 그 시험지를 받은 학생 · 선생님 · 관리자만 읽음 (storage.rules)
   · 보이기(학생) : HwPaper.view(자리, 종이, {onPick}) — 바깥 화면 모양과 섞이지 않게 따로 떨어진 칸(shadow) 안에 그림
   · 정답 · 해설은 담지 않음. 교사용 자리(.tans .tsol)는 hwPages 가 높이만 남기고 비움. 여기서도 한 번 더 확인
   ═══════════════════════════════════════════════════════════ */
(function () {
  const BAD = '.tans,.tsol,.sol,.keylist,.keyhd,.ans,script,iframe,object,embed';
  function make(L) {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:-9999px;top:0;width:794px'; host.setAttribute('aria-hidden', 'true');
    const els = L.map((p) => { const e = p.el.cloneNode(true); e.querySelectorAll(BAD).forEach((x) => { const h = x.style.height; x.textContent = ''; if (h) { x.removeAttribute('class'); x.style.cssText = `height:${h};flex:none`; } else x.remove(); });
      e.querySelectorAll('.solref').forEach((x) => x.remove());
      e.querySelectorAll('*').forEach((x) => { [...x.attributes].forEach((a) => { if (/^on/i.test(a.name)) x.removeAttribute(a.name); }); if (x.tagName === 'IMG' && !/^data:/.test(x.getAttribute('src') || '')) x.src = x.src; }); host.appendChild(e); return e; });
    document.body.appendChild(host);
    try {
      const out = [], H = document.documentElement, strip = (s) => s.replace(/::?(before|after|first-line|first-letter|marker|placeholder|hover|focus|focus-visible|active|disabled|checked)\b(\([^)]*\))?/g, '') || '*';
      const walk = (rules, wrap) => { const seg = []; for (const r of rules) {
        if (r.type === 1) { const keep = r.selectorText.split(/,(?![^(]*\))/).map((s) => s.trim()).filter((s) => { try { const q = strip(s); return !!host.querySelector(q); } catch (e) { return false; } });
          // 색 이름 같은 값은 맨 위(html)에 있으므로 값만 따로 옮김
          let top = false; try { top = H.matches(r.selectorText); } catch (e) {}
          if (top) { const v = [...r.style].filter((k) => k.startsWith('--')).map((k) => `${k}:${r.style.getPropertyValue(k)}`).join(';'); if (v) seg.push(`.pwrap{${v}}`); }
          if (keep.length) seg.push(`${keep.map((s) => s.replace(/^(html|body)(?=[.:#[\s>])/, (m) => (/^(html|body)[\s>]/.test(s) ? '.pwrap' : ''))).join(',')}{${r.style.cssText}}`); }
        else if (r.type === 4 && !/print/.test(r.conditionText || r.media.mediaText) && matchMedia(r.conditionText || r.media.mediaText).matches) seg.push(walk(r.cssRules));
        else if (r.type === 12) seg.push(walk(r.cssRules)); } return seg.join('\n'); };
      for (const s of document.styleSheets) { let rs; try { rs = s.cssRules; } catch (e) { continue; } if (s.media && s.media.mediaText && !/screen|all/.test(s.media.mediaText)) continue; if (/katex/i.test(s.href || '')) continue; out.push(walk(rs)); }
      const b = getComputedStyle(document.body);
      return { v: 1, cls: H.className, base: { fontFamily: b.fontFamily, letterSpacing: b.letterSpacing, lineHeight: b.lineHeight, fontSize: b.fontSize, color: b.color }, css: out.filter(Boolean).join('\n'), pages: els.map((e, i) => ({ label: L[i].label, html: e.outerHTML })) };
    } finally { host.remove(); }
  }
  const gz = async (o) => new Uint8Array(await new Response(new Blob([JSON.stringify(o)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  const ungz = async (b) => JSON.parse(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text());

  const EXTRA = `
.pwrap{display:block;text-align:left;font-weight:400;font-style:normal}
.pg0{margin:0 0 14px;border:1px solid #cfcadb;border-radius:4px;overflow:hidden;background:#fff}
.pg0>*{margin:0!important;box-shadow:none!important;max-width:none!important}
.pg0.one .sheet{height:auto!important;min-height:0!important;overflow:visible!important;display:block!important;padding:16px 14px 6px!important;width:var(--ow)!important}
.pg0.one .cols{display:block!important;column-count:1!important;column-rule:0!important;background:none!important;overflow:visible!important;margin:12px 0 0!important;height:auto!important;border:0!important;padding:0!important}
.pg0.one .cols .q{height:auto!important;min-height:0!important;margin:0 0 30px!important;padding-left:0!important;padding-right:0!important;padding-bottom:0!important;border:0!important}
.pg0.one .q>.no,.pg0.one .q .msrc{position:static!important}.pg0.one .q .msrc{text-align:right!important}.pg0.one:not([data-p="0"]) .sheet>:not(.cols){display:none!important}.pg0.one:not([data-p="0"]) .cols{margin-top:4px!important}
.pg0.one .ws,.pg0.one .pg,.pg0.one .solref{display:none!important}.pg0.one .tans,.pg0.one .tsol,.pg0.one .q div[style*="height"]:empty{display:none!important}
.pg0.nar .hwtpg{width:440px!important;min-height:0!important;padding:26px 24px 22px!important}.pg0.nar .hwtpg .q{min-height:200px!important;line-height:2.05!important}.pg0.nar .hwtpg .q .no{line-height:1.5}
.pg0 .cols,.pg0 .pc{overflow:visible!important}
.pg0 .q{position:relative;cursor:pointer}
.pg0 .q:focus-visible{outline:4px solid rgba(91,63,166,.5);outline-offset:4px}
.pg0 .q.cur::before{content:"";position:absolute;inset:-8px -9px var(--cb,-8px);border:4px solid #5B3FA6;border-radius:10px;background:rgba(91,63,166,.06);pointer-events:none}
.pg0 .wr{position:absolute;right:2px;bottom:4px;max-width:88%;padding:0 8px;color:#1a45c4;font:400 40px/1.15 "Nanum Pen Script","Gaegu",cursive;background:rgba(255,255,255,.86);border-radius:8px;pointer-events:none;white-space:nowrap;z-index:2}
.pg0 .q:has(>.wr.ln){flex-wrap:wrap}.pg0 .wr.ln{position:static;display:block;flex:0 0 100%;grid-column:1/-1;text-align:right;max-width:none;padding:0 6px;background:none;font-size:34px;white-space:normal}
.pg0 .wr .fr{display:inline-flex;flex-direction:column;align-items:center;vertical-align:middle;margin:0 3px;line-height:.95}.pg0 .wr .fr i{font-style:normal;padding:0 4px}.pg0 .wr .fr i:first-child{border-bottom:2px solid currentColor}
.pg0 .wr .rt u{text-decoration:none;border-top:2px solid currentColor;padding:0 3px}.pg0 .wr sup,.pg0 .wr sub{font-size:.7em;line-height:0}
.choices>div.pk{position:relative}.choices>div.pk>.c{position:relative;color:#1a45c4}
.choices>div.pk>.c::after{content:"";position:absolute;left:50%;top:50%;width:22px;height:22px;margin:-14px 0 0 -15px;border:2.5px solid #1a45c4;border-radius:52% 48% 55% 45%;transform:rotate(-12deg);pointer-events:none}
.pg0 .choices>div{cursor:pointer}`;
  // 종이 칸 하나 만들기 (바깥과 모양이 섞이지 않는 shadow)
  function box(el, P, inner) {
    const R = el.shadowRoot || el.attachShadow({ mode: 'open' }); R.innerHTML = '';
    const lk = document.createElement('link'); lk.rel = 'stylesheet'; lk.href = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css'; if (!document.querySelector('link[href*="katex"]')) document.head.appendChild(lk.cloneNode()); R.appendChild(lk);
    const st = document.createElement('style'); st.textContent = P.css + EXTRA; R.appendChild(st);
    const w = document.createElement('div'); w.className = 'pwrap ' + P.cls; Object.assign(w.style, P.base); w.innerHTML = inner; R.appendChild(w); return w;
  }
  const kOf = (e) => { const d = e.target.closest && e.target.closest('.choices>div'); return d ? [...d.parentElement.children].indexOf(d) + 1 : 0; };
  // onPick(문항 번호, 누른 보기 번호 또는 0)
  function view(el, P, o) {
    const w = box(el, P, P.pages.map((p, i) => `<div class="pg0" data-p="${i}">${p.html}</div>`).join(''));
    // 크기 (2026.12.26): 좁은 화면에서 한 쪽을 통째로 넣으면 글씨가 너무 작으므로, 번호 순서대로 한 줄로 세워 화면 너비에 맞춤 (12.30: 옆 단을 못 보고 지나치던 것). whole = 한 쪽 전체 보기
    const G = [...w.querySelectorAll('.pg0')]; let whole = false, can = false;
    const fit = () => { const q0 = w.querySelector('.q[data-n]'), nar = el.clientWidth < 600, W = el.clientWidth, z0 = (W - 2) / 794;
      G.forEach((g) => { g.classList.remove('one'); const f = g.firstElementChild; f.style.zoom = 1; [...f.children].forEach((x) => { if (x._z) { x.style.zoom = ''; x.style.width = ''; x._z = 0; } }); g.classList.toggle('nar', nar && f.classList.contains('hwtpg')); });
      const ws = q0 && q0.querySelector(':scope>.ws'), qw = q0 ? (ws ? ws.getBoundingClientRect().left - 8 : q0.getBoundingClientRect().right) - q0.getBoundingClientRect().left : 794, ow = Math.round(qw) + 30, z1 = Math.min(1.4, (W - 2) / ow);
      can = !w.querySelector('.pg0.nar') && z0 < 0.75 && z1 > z0 * 1.15; const one = can && !whole;
      G.forEach((g) => { const f = g.firstElementChild; if (one) { const L = [...f.children].filter((x) => !x.matches('.cols,.pg,.solref')).map((x) => [x, x.offsetWidth]); f.style.setProperty('--ow', ow + 'px'); g.classList.add('one'); L.forEach(([x, wd]) => { if (wd > ow - 28) { x.style.width = wd + 'px'; x.style.zoom = ((ow - 28) / wd).toFixed(4); x._z = 1; } }); }
        f.style.zoom = (g.classList.contains('nar') ? (W - 2) / 440 : one ? z1 : z0).toFixed(4); }); if (o.onFit) o.onFit(can, whole); };
    fit(); let lastW = innerWidth; window.addEventListener('resize', () => { if (innerWidth !== lastW && el.isConnected) { lastW = innerWidth; fit(); if (o.onTurn) o.onTurn(); } });
    const Q = new Map(); w.querySelectorAll('.q[data-n]').forEach((q) => { Q.set(+q.dataset.n, q); q.tabIndex = 0; q.setAttribute('role', 'button'); });
    const go = (e) => { const q = e.target.closest('.q[data-n]'); if (!q) return; const k = kOf(e), r = k ? e.target.closest('.choices>div').getBoundingClientRect() : null; o.onPick(+q.dataset.n, r && r.height >= 15 && r.width >= 44 ? k : 0); };   // 보기 칸이 손가락으로 누를 만큼 클 때만 바로 고름
    w.addEventListener('click', go); w.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e); } });
    // 손글씨 자리: 한 줄로 세운 화면은 문제 글 바로 아래 새 줄, 종이 그대로일 때는 문제 글과 다음 문제 사이 빈자리에 맞는 크기로
    const place = (q, s) => { const g = q.closest('.pg0'); s.style.cssText = ''; if (g.classList.contains('one') || g.classList.contains('nar')) { s.classList.add('ln'); return; } s.classList.remove('ln');
      const z = parseFloat(g.firstElementChild.style.zoom) || 1, r = q.getBoundingClientRect(), T = [...q.querySelectorAll('.txt,.choices,.fg img,.qtext,.qtext~img')].map((x) => x.getBoundingClientRect().bottom), end = T.length ? Math.max(...T) : r.bottom, nx = q.nextElementSibling && q.nextElementSibling.getBoundingClientRect(), pg = g.getBoundingClientRect().bottom - 60 * z,
        lim = nx && nx.top > r.top + 4 ? nx.top : Math.max(pg, r.bottom), room = (lim - end) / z, fs = Math.max(20, Math.min(40, (room - 6) / 1.15)); if (room < 24) return;   // 빈자리가 없으면 예전처럼 오른쪽 아래
      const ws = q.querySelector(':scope>.ws'); s.style.cssText = `bottom:auto;top:0;transform:translateY(${((end - r.top) / z + 2).toFixed(1)}px);font-size:${fs.toFixed(1)}px;` + (ws ? `right:${((r.right - ws.getBoundingClientRect().left) / z + 8).toFixed(1)}px;` : ''); };
    return { Q, fit, setWhole(v) { whole = v; fit(); }, isWhole: () => whole && can,
      // 답 쓰기: picks 고른 보기 번호들, html 손글씨로 쓸 글
      mark(n, picks, html, say) { const q = Q.get(n); if (!q) return; q.querySelectorAll('.wr').forEach((x) => x.remove()); const C = [...q.querySelectorAll('.choices>div')]; C.forEach((d, i) => d.classList.toggle('pk', picks.includes(i + 1)));
        const t = html || (picks.length && !C.length ? picks.map((k) => '①②③④⑤'[k - 1]).join(' ') : ''); if (t) { const s = document.createElement('span'); s.className = 'wr'; s.innerHTML = t; q.appendChild(s); place(q, s); }
        q.setAttribute('aria-label', `${n}번 ${say || '답 없음'}`); },
      current(n) { w.querySelectorAll('.q.cur').forEach((x) => x.classList.remove('cur')); const q = Q.get(n); if (q) { const x = q.nextElementSibling, g = x ? x.getBoundingClientRect().top - q.getBoundingClientRect().bottom : 99; q.style.setProperty('--cb', g > 10 ? '-8px' : '5px'); q.classList.add('cur'); } return q; } };
  }
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const BOOKCSS = `.hwtpg{display:flex;flex-direction:column;width:794px;min-height:1123px;padding:56px 60px 40px;background:#fff;color:#111;font-size:19px;line-height:1.65!important}
.hwtpg .q{display:grid;grid-template-columns:54px minmax(0,1fr);gap:12px;flex:1;margin:10px 0;padding:14px 6px;border-top:1px solid #ddd}.hwtpg .q:first-of-type{border-top:0}
.hwtpg.few .q{flex:0 0 auto;min-height:310px}.hwtpg.few .pn1{margin-top:auto}
.hwtpg .q .no{font-size:25px;font-weight:800;color:#5b3fd1}.hwtpg .q img{max-width:55%;display:block;margin-top:10px}
.hwtpg .ph1{display:flex;justify-content:space-between;padding-bottom:10px;border-bottom:3px solid #5b3fd1;font-size:17px;font-weight:700}.hwtpg .pn1{text-align:center;font-size:17px;color:#777}`;
  function bookCss() { if (!document.getElementById('hwpg-css')) { const s = document.createElement('style'); s.id = 'hwpg-css'; s.textContent = BOOKCSS; document.head.appendChild(s); } }
  // 교재 숙제 종이: 쪽마다 문제를 교재처럼 위에서 아래로. L: [{ n, page, no, html }] — 문제 글은 부르는 쪽이 넣음
  function bookPages(title, L) { bookCss();
    const G = []; L.forEach((q) => { if (!G.length || G[G.length - 1].page !== q.page) G.push({ page: q.page, L: [] }); G[G.length - 1].L.push(q); });
    return G.map((g) => { const el = document.createElement('div'); el.className = 'hwtpg' + (g.L.length < 3 ? ' few' : '');
      el.innerHTML = `<div class="ph1"><span>${esc(title)}</span></div>${g.L.map((q) => `<div class="q" data-n="${q.n}"><div class="no">${esc(q.no)}</div><div>${q.html}</div></div>`).join('')}<div class="pn1">${esc(g.page)}</div>`; return { el, label: `${g.page}쪽` }; });
  }
  window.HwPaper = { make, view, bookPages, gz, ungz };
})();
