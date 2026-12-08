/* FACET — beépített fejlesztői eszközök a webes előnézethez:
   Elemek (DOM-fa, Stílusok, Számított, Dobozmodell), Konzol, Hálózat, Tárhely, Teljesítmény. */
(function () {
  'use strict';
  const { h, esc, $, $$ } = F;
  const W = F.web;
  const D = F.dt = { tab: F.store.get('dtTab', 'elements'), side: F.store.get('dtSide', 'styles') };

  const HIDE_ID = /^__facet/;
  const isHidden = (n) => n.nodeType === 1 && ((n.id && HIDE_ID.test(n.id)) || n.hasAttribute('data-facet-bridge'));
  const INTERNAL_ATTR = new Set(['data-nxl', 'data-facet-src']);

  // ───────────── cél: az előnézet kerete ─────────────
  function target() {
    const fr = (W.frames || []).find((f) => f.isConnected) || (W.runner && W.runner.isConnected ? W.runner : null);
    if (!fr) return null;
    try {
      const win = fr.contentWindow, doc = fr.contentDocument;
      if (!win || !doc || !doc.documentElement) return null;
      return { fr, win, doc };
    } catch (e) { return null; }
  }

  // ───────────── váz ─────────────
  const TABS = [
    ['elements', 'Elemek'], ['console', 'Konzol'], ['network', 'Hálózat'], ['storage', 'Tárhely'], ['perf', 'Teljesítmény']
  ];
  let root, body, statusEl, pickBtn;
  function build() {
    root = $('#pane-devtools');
    root.innerHTML = '';
    pickBtn = h('button', { class: 'dt-ic', title: 'Elem kijelölése az oldalon (⇧⌘C)', onclick: () => setPick(!D.picking) }, h('span', { html: '<svg width="15" height="15" viewBox="0 0 16 16"><rect x="1.5" y="1.5" width="10" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2 1.6"/><path d="M7 7 L14.5 9.6 L11.2 10.9 L9.9 14.2 Z" fill="currentColor"/></svg>' }));
    const tabs = h('div', { class: 'dt-tabs' }, pickBtn, h('span', { class: 'dt-sep' }),
      TABS.map(([k, l]) => h('button', { class: 'dt-tab' + (D.tab === k ? ' on' : ''), 'data-k': k, onclick: () => show(k) }, l, k === 'network' ? h('span', { class: 'dt-badge', id: 'dtNetN' }) : null, k === 'console' ? h('span', { class: 'dt-badge err', id: 'dtErrN' }) : null)));
    statusEl = h('span', { class: 'dt-status' });
    const right = h('span', { class: 'dt-right' }, statusEl);
    if (F.devtools && F.devtools.available) right.append(h('button', { class: 'dt-ic', title: 'A rendszer saját vizsgálója (natív inspector)', onclick: () => F.devtools.native() }, h('span', { html: '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M8 2 h4 v4 M12 2 L6.5 7.5 M10 8.5 V12 H2 V4 h3.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>' })));
    body = h('div', { class: 'dt-body' });
    root.append(h('div', { class: 'dt-head' }, tabs, right), body);
  }

  function show(k) {
    if (D.tab === 'console' && k !== 'console') giveConsoleBack();
    D.tab = k;
    F.store.set('dtTab', k);
    $$('.dt-tab', root).forEach((b) => b.classList.toggle('on', b.dataset.k === k));
    render();
  }

  function render() {
    if (!root) return;
    body.innerHTML = '';
    body.className = 'dt-body dt-on-' + D.tab;
    const t = target();
    updateStatus(t);
    if (D.tab === 'console') return renderConsole();
    if (D.tab === 'network') return renderNetwork();
    if (!t) return body.append(emptyState());
    if (D.tab === 'elements') renderElements(t);
    else if (D.tab === 'storage') renderStorage(t);
    else if (D.tab === 'perf') renderPerf(t);
  }

  function updateStatus(t) {
    if (!statusEl) return;
    const a = F.active();
    if (!t) { statusEl.textContent = 'nincs futó oldal'; return; }
    const name = t.fr === W.runner ? (a ? a.path.split('/').pop() : 'szkript') + ' · konzolos mód' : (W.htmlPath || '').split('/').pop() + ' · ' + (t.fr.title || '').replace('Előnézet · ', '');
    statusEl.textContent = name;
  }

  function emptyState() {
    const a = F.active();
    const web = a && ['html', 'css', 'js'].includes(a.facet);
    const box = h('div', { class: 'dt-empty' },
      h('div', { class: 'dt-empty-ic', html: '<svg width="28" height="28" viewBox="0 0 28 28"><path d="M9 8 L3 14 L9 20 M19 8 L25 14 L19 20 M16 5 L12 23" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>' }),
      h('b', { text: 'Nincs futó oldal' }),
      h('span', { text: web ? 'Indítsd el az előnézetet, és itt megjelenik az oldal szerkezete, stílusai, hálózati forgalma és tárhelye.' : 'Nyiss meg egy HTML, CSS vagy JS fájlt, és indítsd el az előnézetet.' }));
    if (web) box.append(h('button', { class: 'btn accent', onclick: () => start() }, '▶ Előnézet indítása'));
    return box;
  }
  async function start() {
    const a = F.active();
    if (!a) return;
    const facet = F.facets[a.facet];
    if (facet && facet.run) await facet.run(a);
    setTimeout(render, 600);
  }

  // ───────────── kiemelés az oldalon (doboz-modell színekkel) ─────────────
  function overlay(t, el) {
    if (!t) return;
    const doc = t.doc;
    let ov = doc.getElementById('__facet_dt');
    if (!el || !el.getBoundingClientRect) { if (ov) ov.remove(); return; }
    if (!ov) {
      ov = doc.createElement('div');
      ov.id = '__facet_dt';
      ov.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483646';
      ov.innerHTML = '<div data-k="m" style="position:fixed;box-sizing:border-box;border-style:solid;border-color:rgba(246,178,107,.55)"></div><div data-k="b" style="position:fixed;box-sizing:border-box;border-style:solid;border-color:rgba(255,229,153,.6)"></div><div data-k="p" style="position:fixed;box-sizing:border-box;border-style:solid;border-color:rgba(147,196,125,.55);background:rgba(111,168,220,.55)"></div><div data-k="t" style="position:fixed;padding:4px 8px;border-radius:4px;background:#1B2230;color:#EEF3FA;font:600 11px ui-monospace,Menlo,monospace;white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,.35)"></div>';
      doc.documentElement.appendChild(ov);
    }
    const cs = t.win.getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const px = (v) => parseFloat(v) || 0;
    const mt = px(cs.marginTop), mr = px(cs.marginRight), mb = px(cs.marginBottom), ml = px(cs.marginLeft);
    const bt = px(cs.borderTopWidth), br = px(cs.borderRightWidth), bb = px(cs.borderBottomWidth), bl = px(cs.borderLeftWidth);
    const set = (k, x, y, w, hh, b) => { const d = ov.querySelector(`[data-k="${k}"]`); Object.assign(d.style, { left: x + 'px', top: y + 'px', width: Math.max(0, w) + 'px', height: Math.max(0, hh) + 'px', borderWidth: b }); };
    set('m', r.left - ml, r.top - mt, r.width + ml + mr, r.height + mt + mb, `${mt}px ${mr}px ${mb}px ${ml}px`);
    set('b', r.left, r.top, r.width, r.height, `${bt}px ${br}px ${bb}px ${bl}px`);
    set('p', r.left + bl, r.top + bt, r.width - bl - br, r.height - bt - bb, `${cs.paddingTop} ${cs.paddingRight} ${cs.paddingBottom} ${cs.paddingLeft}`);
    const tip = ov.querySelector('[data-k="t"]');
    tip.innerHTML = '<span style="color:#FF8FA3">' + esc(el.tagName.toLowerCase()) + '</span>' + (el.id ? '<span style="color:#F5C451">#' + esc(el.id) + '</span>' : '') + (typeof el.className === 'string' && el.className.trim() ? '<span style="color:#7FB4FF">.' + esc(el.className.trim().split(/\s+/).join('.')) + '</span>' : '') + '<span style="color:#7C889C"> · ' + Math.round(r.width * 100) / 100 + ' × ' + Math.round(r.height * 100) / 100 + '</span>';
    const vh = t.win.innerHeight;
    let ty = r.top - mt - 28;
    if (ty < 2) ty = Math.min(vh - 26, r.bottom + mb + 6);
    tip.style.left = Math.max(2, r.left) + 'px';
    tip.style.top = ty + 'px';
  }

  // ───────────── kijelölés az oldalon ─────────────
  let pickT = null;
  const pickH = {
    move(e) { if (!D.picking) return; const el = e.target; if (el && el.nodeType === 1 && !isHidden(el)) overlay(pickT, el); },
    click(e) { if (!D.picking) return; e.preventDefault(); e.stopPropagation(); const el = e.target; setPick(false); if (el && el.nodeType === 1) { if (D.tab !== 'elements') show('elements'); select(el, true); } },
    key(e) { if (e.key === 'Escape') setPick(false); }
  };
  function setPick(on) {
    if (on) {
      openPane();
      const t = target();
      if (!t) { F.toast('Előbb indítsd el az előnézetet.'); return; }
      pickT = t;
      t.doc.addEventListener('mousemove', pickH.move, true);
      t.doc.addEventListener('click', pickH.click, true);
      t.doc.addEventListener('keydown', pickH.key, true);
      t.doc.documentElement.style.cursor = 'crosshair';
      if (!F.panelOpen('stage')) F.setPanel('stage', true);
    } else if (pickT) {
      try {
        pickT.doc.removeEventListener('mousemove', pickH.move, true);
        pickT.doc.removeEventListener('click', pickH.click, true);
        pickT.doc.removeEventListener('keydown', pickH.key, true);
        pickT.doc.documentElement.style.cursor = '';
        overlay(pickT, null);
      } catch (e) { /* már újratöltődött */ }
      pickT = null;
    }
    D.picking = on;
    if (pickBtn) pickBtn.classList.toggle('on', on);
  }

  // ═════════════════════════════ ELEMEK ═════════════════════════════
  const E = { expanded: new Set(['0', '0.1']), selPath: null, sel: null, doc: null, rows: new Map() };

  function pathOf(el) {
    const parts = [];
    let n = el;
    while (n && n.parentElement) {
      const sibs = Array.from(n.parentElement.children).filter((c) => !isHidden(c));
      parts.unshift(sibs.indexOf(n));
      n = n.parentElement;
    }
    if (n && n.ownerDocument && n === n.ownerDocument.documentElement) parts.unshift(0);
    return parts.join('.');
  }
  function byPath(doc, p) {
    if (!p) return null;
    const parts = p.split('.').map(Number);
    let n = doc.documentElement;
    for (let i = 1; i < parts.length && n; i++) n = Array.from(n.children).filter((c) => !isHidden(c))[parts[i]];
    return n || null;
  }

  function renderElements(t) {
    const tree = h('div', { class: 'dt-tree', tabindex: '0' });
    const crumbs = h('div', { class: 'dt-crumbs' });
    const side = h('div', { class: 'dt-side' });
    const split = h('div', { class: 'dt-split' }, h('div', { class: 'dt-main' }, tree, crumbs), h('div', { class: 'dt-gut' }), side);
    body.append(split);
    E.tree = tree; E.crumbs = crumbs; E.side = side; E.t = t;
    if (E.doc !== t.doc) {
      E.doc = t.doc;
      const s = byPath(t.doc, E.selPath);
      E.sel = s || t.doc.body || t.doc.documentElement;
    }
    drawTree();
    drawSide();
    tree.addEventListener('keydown', treeKeys);
    tree.addEventListener('mouseleave', () => overlay(E.t, null));
    const gut = split.querySelector('.dt-gut');
    gut.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const r = split.getBoundingClientRect();
      const mv = (ev) => { const w = Math.max(220, Math.min(r.width - 260, r.right - ev.clientX)); side.style.width = w + 'px'; F.store.set('dtSideW', w); };
      const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); };
      addEventListener('mousemove', mv); addEventListener('mouseup', up);
    });
    side.style.width = F.store.get('dtSideW', 360) + 'px';
  }

  function attrHtml(el) {
    let s = '';
    for (const a of Array.from(el.attributes)) {
      if (INTERNAL_ATTR.has(a.name) || (a.name === 'style' && !a.value.trim()) || a.name.startsWith('data-facet-force')) continue;
      s += ` <span class="an" data-attr="${esc(a.name)}">${esc(a.name)}</span>` + (a.value !== '' ? `=<span class="av" data-attr="${esc(a.name)}">"${esc(a.value.length > 120 ? a.value.slice(0, 120) + '…' : a.value)}"</span>` : '');
    }
    return s;
  }
  function inlineText(el) {
    const kids = Array.from(el.childNodes).filter((n) => !(n.nodeType === 1 && isHidden(n)));
    if (kids.length === 0) return '';
    if (kids.length === 1 && kids[0].nodeType === 3 && kids[0].textContent.length <= 80 && !/\n/.test(kids[0].textContent.trim())) return kids[0].textContent;
    return null;
  }
  const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

  function drawTree() {
    const t = E.t;
    const sc = E.tree.scrollTop;
    E.tree.innerHTML = '';
    E.rows = new Map();
    const frag = document.createDocumentFragment();
    frag.append(h('div', { class: 'dt-row dt-doctype', style: { paddingLeft: '22px' }, html: '<span class="cm">&lt;!DOCTYPE html&gt;</span>' }));
    walk(t.doc.documentElement, 0, frag);
    E.tree.append(frag);
    E.tree.scrollTop = sc;
    markSel(false);
  }

  function walk(node, depth, out) {
    const pad = 8 + depth * 14;
    if (node.nodeType === 3) {
      const tx = node.textContent;
      if (!tx.trim()) return;
      const row = h('div', { class: 'dt-row', style: { paddingLeft: pad + 14 + 'px' } }, h('span', { class: 'tx', text: '"' + (tx.length > 200 ? tx.slice(0, 200) + '…' : tx.trim()) + '"' }));
      row.addEventListener('dblclick', () => editText(row.firstChild, node));
      out.append(row);
      return;
    }
    if (node.nodeType === 8) { out.append(h('div', { class: 'dt-row', style: { paddingLeft: pad + 14 + 'px' } }, h('span', { class: 'cm', text: '<!--' + node.textContent + '-->' }))); return; }
    if (node.nodeType !== 1 || isHidden(node)) return;
    const tag = node.tagName.toLowerCase();
    const p = pathOf(node);
    const inl = inlineText(node);
    const isScriptLike = tag === 'script' || tag === 'style';
    const kids = Array.from(node.childNodes).filter((n) => !(n.nodeType === 1 && isHidden(n)) && !(n.nodeType === 3 && !n.textContent.trim()));
    const expandable = !VOID.has(tag) && inl === null && kids.length > 0;
    const open = expandable && E.expanded.has(p);
    const row = h('div', { class: 'dt-row el', style: { paddingLeft: pad + 'px' } });
    row._node = node; row._path = p;
    const tw = h('span', { class: 'tw' + (expandable ? '' : ' none') + (open ? ' open' : '') });
    tw.addEventListener('click', (e) => { e.stopPropagation(); toggle(node, p); });
    row.append(tw);
    let html = `<span class="tg">&lt;<span class="tn">${tag}</span>${attrHtml(node)}&gt;</span>`;
    if (VOID.has(tag)) { /* üres elem */ }
    else if (inl !== null) html += (isScriptLike && inl.length > 40 ? '<span class="tx">…</span>' : `<span class="tx it">${esc(inl)}</span>`) + `<span class="tg">&lt;/<span class="tn">${tag}</span>&gt;</span>`;
    else if (!open) html += `<span class="dots">…</span><span class="tg">&lt;/<span class="tn">${tag}</span>&gt;</span>`;
    const body_ = h('span', { class: 'dt-rb', html });
    row.append(body_);
    row.addEventListener('mouseenter', () => overlay(E.t, node));
    row.addEventListener('click', () => select(node));
    row.addEventListener('dblclick', (e) => onRowDbl(e, node, row));
    row.addEventListener('contextmenu', (e) => { e.preventDefault(); select(node); nodeMenu(e, node); });
    E.rows.set(node, row);
    out.append(row);
    if (open) {
      kids.forEach((k) => walk(k, depth + 1, out));
      const close = h('div', { class: 'dt-row el close', style: { paddingLeft: pad + 14 + 'px' }, html: `<span class="tg">&lt;/<span class="tn">${tag}</span>&gt;</span>` });
      close.addEventListener('mouseenter', () => overlay(E.t, node));
      close.addEventListener('click', () => select(node));
      out.append(close);
    }
  }

  function toggle(node, p, force) {
    const on = force === undefined ? !E.expanded.has(p) : force;
    if (on) E.expanded.add(p); else E.expanded.delete(p);
    drawTree();
  }

  function markSel(scroll) {
    $$('.dt-row.sel', E.tree).forEach((r) => r.classList.remove('sel'));
    $$('.dt-eq', E.tree).forEach((r) => r.remove());
    const row = E.rows.get(E.sel);
    if (row) {
      row.classList.add('sel');
      row.append(h('span', { class: 'dt-eq', text: ' == $0' }));
      if (scroll) row.scrollIntoView({ block: 'nearest' });
    }
    drawCrumbs();
  }

  function select(el, reveal) {
    if (!el || el.nodeType !== 1) return;
    E.sel = el;
    E.selPath = pathOf(el);
    try { E.t.win.$0 = el; } catch (e) { /* üres */ }
    if (reveal) {
      let n = el.parentElement;
      while (n) { E.expanded.add(pathOf(n)); n = n.parentElement; }
    }
    if (reveal || !E.rows.get(el)) drawTree();
    markSel(true);
    drawSide();
    const line = el.getAttribute('data-nxl');
    if (reveal && line && W.htmlPath && F.state.active === W.htmlPath) F.goto(+line);
  }
  D.select = select;

  function drawCrumbs() {
    if (!E.crumbs) return;
    E.crumbs.innerHTML = '';
    const chain = [];
    let n = E.sel;
    while (n && n.nodeType === 1) { chain.unshift(n); n = n.parentElement; }
    chain.forEach((el, i) => {
      if (i) E.crumbs.append(h('span', { class: 'sep', text: '›' }));
      const c = h('button', { class: 'cr' + (el === E.sel ? ' on' : ''), html: selHtml(el) });
      c.onclick = () => select(el, true);
      c.onmouseenter = () => overlay(E.t, el);
      c.onmouseleave = () => overlay(E.t, null);
      E.crumbs.append(c);
    });
  }
  function selHtml(el) {
    return `<span class="tn">${esc(el.tagName.toLowerCase())}</span>` + (el.id ? `<span class="id">#${esc(el.id)}</span>` : '') + (typeof el.className === 'string' && el.className.trim() ? `<span class="cl">.${esc(el.className.trim().split(/\s+/).join('.'))}</span>` : '');
  }

  function visibleRows() { return $$('.dt-row.el:not(.close)', E.tree); }
  function treeKeys(e) {
    if (e.target.isContentEditable || e.target.tagName === 'TEXTAREA') return;
    const rows = visibleRows();
    const i = rows.findIndex((r) => r._node === E.sel);
    const cur = rows[i];
    if (e.key === 'ArrowDown') { e.preventDefault(); if (rows[i + 1]) select(rows[i + 1]._node); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (rows[i - 1]) select(rows[i - 1]._node); }
    else if (e.key === 'ArrowRight' && cur) { e.preventDefault(); if (!E.expanded.has(cur._path)) toggle(cur._node, cur._path, true); else if (rows[i + 1]) select(rows[i + 1]._node); }
    else if (e.key === 'ArrowLeft' && cur) { e.preventDefault(); if (E.expanded.has(cur._path)) toggle(cur._node, cur._path, false); else if (E.sel.parentElement) select(E.sel.parentElement); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && E.sel && E.sel !== E.t.doc.documentElement) { e.preventDefault(); removeNode(E.sel); }
    else if (e.key === 'h' && E.sel) { e.preventDefault(); hideNode(E.sel); }
    else if (e.key === 'Enter' && E.sel) { e.preventDefault(); editHtml(E.sel); }
  }

  function removeNode(el) {
    const next = el.nextElementSibling || el.previousElementSibling || el.parentElement;
    el.remove();
    E.sel = next;
    E.selPath = next ? pathOf(next) : null;
    drawTree(); drawSide();
  }
  function hideNode(el) {
    if (el.style.visibility === 'hidden') el.style.removeProperty('visibility'); else el.style.setProperty('visibility', 'hidden', 'important');
  }

  function nodeMenu(e, el) {
    const line = el.getAttribute('data-nxl');
    const items = [
      { label: 'Szerkesztés HTML-ként', kbd: 'Enter', run: () => editHtml(el) },
      { label: 'Attribútum hozzáadása', run: () => addAttr(el) },
      '-',
      { label: 'outerHTML másolása', run: () => copy(el.outerHTML.replace(/\sdata-nxl="\d+"/g, '')) },
      { label: 'CSS-szelektor másolása', run: () => copy(cssPath(el)) },
      { label: 'JS-útvonal másolása', run: () => copy(`document.querySelector(${JSON.stringify(cssPath(el))})`) },
      '-',
      { label: 'Elrejtés / megjelenítés', kbd: 'H', run: () => hideNode(el) },
      { label: 'Görgetés ide', run: () => el.scrollIntoView({ block: 'center', behavior: 'smooth' }) },
      { label: 'Tárolás globális változóként ($0)', run: () => { E.t.win.$0 = el; F.toast('<code>$0</code> = ' + selHtml(el)); } }
    ];
    if (line && W.htmlPath) items.push('-', { label: `Ugrás a kódhoz (${line}. sor)`, run: () => F.openAt(W.htmlPath, +line) });
    if (el !== E.t.doc.documentElement && el !== E.t.doc.body) items.push('-', { label: 'Elem törlése', kbd: 'Del', run: () => removeNode(el) });
    F.menu(e.clientX, e.clientY, items);
  }
  function copy(text) { try { navigator.clipboard.writeText(text); F.toast('Vágólapra másolva.', 'ok'); } catch (e) { F.toast('Nem sikerült másolni.', 'err'); } }
  function cssPath(el) {
    const parts = [];
    let n = el;
    while (n && n.nodeType === 1 && parts.length < 6) {
      if (n.id) { parts.unshift('#' + CSS.escape(n.id)); break; }
      let s = n.tagName.toLowerCase();
      const cls = typeof n.className === 'string' ? n.className.trim().split(/\s+/).filter(Boolean) : [];
      if (cls.length) s += '.' + cls.map((c) => CSS.escape(c)).join('.');
      const p = n.parentElement;
      if (p) {
        const same = Array.from(p.children).filter((c) => c.tagName === n.tagName);
        if (same.length > 1) s += `:nth-of-type(${same.indexOf(n) + 1})`;
      }
      parts.unshift(s);
      if (n.tagName === 'BODY') break;
      n = p;
    }
    return parts.join(' > ');
  }

  function inlineEdit(span, initial, commit, opts) {
    opts = opts || {};
    const old = span.textContent;
    span.textContent = initial;
    span.contentEditable = 'plaintext-only';
    if (span.contentEditable !== 'plaintext-only') span.contentEditable = 'true';
    span.classList.add('editing');
    span.focus();
    const rng = document.createRange();
    rng.selectNodeContents(span);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(rng);
    let done = false;
    const finish = (ok, how) => {
      if (done) return; done = true;
      span.contentEditable = 'false';
      span.classList.remove('editing');
      span.removeEventListener('keydown', kd);
      const v = span.textContent;
      if (ok) commit(v, how); else { span.textContent = old; if (opts.cancel) opts.cancel(); }
    };
    const kd = (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true, 'enter'); }
      else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      else if (e.key === 'Tab') { e.preventDefault(); finish(true, e.shiftKey ? 'back' : 'tab'); }
      else if (opts.colon && e.key === ':') { e.preventDefault(); finish(true, 'tab'); }
    };
    span.addEventListener('keydown', kd);
    span.addEventListener('blur', () => finish(true, 'blur'), { once: true });
  }

  function onRowDbl(e, el, row) {
    e.stopPropagation();
    const at = e.target.closest('[data-attr]');
    if (at) {
      const name = at.dataset.attr;
      if (at.classList.contains('av')) return inlineEdit(at, el.getAttribute(name) || '', (v) => { el.setAttribute(name, v); refresh(); });
      return inlineEdit(at, `${name}="${el.getAttribute(name) || ''}"`, (v) => { setAttrsFrom(el, name, v); refresh(); });
    }
    const it = e.target.closest('.it');
    if (it) return editText(it, Array.from(el.childNodes).find((n) => n.nodeType === 3));
    if (e.target.closest('.tn')) return inlineEdit(e.target.closest('.tn'), el.tagName.toLowerCase(), (v) => { renameTag(el, v.trim()); });
    toggle(el, row._path);
  }
  function setAttrsFrom(el, oldName, text) {
    el.removeAttribute(oldName);
    const re = /([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+)))?/g;
    let m;
    while ((m = re.exec(text))) { try { el.setAttribute(m[1], m[2] ?? m[3] ?? m[4] ?? ''); } catch (e) { /* érvénytelen név */ } }
  }
  function renameTag(el, tag) {
    if (!/^[a-zA-Z][\w-]*$/.test(tag) || tag.toLowerCase() === el.tagName.toLowerCase()) return refresh();
    const n = el.ownerDocument.createElement(tag);
    for (const a of Array.from(el.attributes)) n.setAttribute(a.name, a.value);
    while (el.firstChild) n.appendChild(el.firstChild);
    el.replaceWith(n);
    E.sel = n; refresh();
  }
  function editText(span, node) {
    if (!node) return;
    inlineEdit(span, node.textContent, (v) => { node.textContent = v; refresh(); });
  }
  function addAttr(el) {
    const row = E.rows.get(el);
    if (!row) return;
    const tg = row.querySelector('.tg');
    const sp = h('span', { class: 'an' });
    tg.insertBefore(document.createTextNode(' '), tg.lastChild);
    tg.insertBefore(sp, tg.lastChild);
    inlineEdit(sp, '', (v) => { if (v.trim()) setAttrsFrom(el, '\u0000', v); refresh(); }, { cancel: refresh });
  }
  function editHtml(el) {
    const row = E.rows.get(el);
    if (!row) return;
    const ta = h('textarea', { class: 'dt-htmled', spellcheck: 'false' });
    ta.value = el.outerHTML.replace(/\sdata-nxl="\d+"/g, '');
    const wrap = h('div', { class: 'dt-htmlwrap', style: { marginLeft: row.style.paddingLeft } }, ta, h('div', { class: 'dt-hint', text: '⌘/Ctrl + Enter: alkalmaz · Esc: mégse' }));
    row.after(wrap);
    row.hidden = true;
    ta.style.height = Math.min(320, Math.max(60, ta.scrollHeight + 4)) + 'px';
    ta.focus();
    let done = false;
    const finish = (ok) => {
      if (done) return; done = true;
      if (ok && ta.value !== el.outerHTML) {
        const tpl = el.ownerDocument.createElement('template');
        tpl.innerHTML = ta.value;
        const first = tpl.content.firstElementChild;
        el.replaceWith(tpl.content);
        if (first) E.sel = first;
      }
      refresh();
    };
    ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); finish(true); } if (e.key === 'Escape') finish(false); });
    ta.addEventListener('blur', () => finish(true));
  }
  function refresh() {
    if (!E.tree || !E.t) return;
    if (E.sel && !E.sel.isConnected) E.sel = byPath(E.t.doc, E.selPath) || E.t.doc.body;
    E.selPath = E.sel ? pathOf(E.sel) : null;
    drawTree(); drawSide();
  }

  // ───────────── oldalsáv: Stílusok / Számított / Eseménykezelők ─────────────
  function drawSide() {
    if (!E.side) return;
    E.side.innerHTML = '';
    const tabs = h('div', { class: 'dt-subtabs' }, [['styles', 'Stílusok'], ['computed', 'Számított'], ['layout', 'Elrendezés'], ['props', 'Tulajdonságok']].map(([k, l]) => h('button', { class: 'dt-sub' + (D.side === k ? ' on' : ''), onclick: () => { D.side = k; F.store.set('dtSide', k); drawSide(); } }, l)));
    const box = h('div', { class: 'dt-sidebody' });
    E.side.append(tabs, box);
    if (!E.sel) return;
    if (D.side === 'styles') stylesPane(box, E.sel);
    else if (D.side === 'computed') computedPane(box, E.sel);
    else if (D.side === 'layout') layoutPane(box, E.sel);
    else propsPane(box, E.sel);
  }

  // ── CSS-szabályok gyűjtése ──
  function specificity(sel) {
    const s = sel.replace(/\([^)]*\)/g, (m) => m.replace(/[#.:[]/g, ' '));
    const a = (s.match(/#[\w-]+/g) || []).length;
    const b = (s.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g) || []).length;
    const c = (s.replace(/::?[\w-]+/g, ' ').match(/(^|[\s>+~])[a-zA-Z][\w-]*/g) || []).length + (s.match(/::[\w-]+/g) || []).length;
    return a * 10000 + b * 100 + c;
  }
  function splitSel(sel) {
    const out = []; let depth = 0, cur = '';
    for (const ch of sel) { if (ch === '(' || ch === '[') depth++; if (ch === ')' || ch === ']') depth--; if (ch === ',' && !depth) { out.push(cur.trim()); cur = ''; } else cur += ch; }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  function allRules(t) {
    const list = [];
    let order = 0;
    const visit = (rules, sheet, media) => {
      for (const r of Array.from(rules || [])) {
        if (r.type === 1) list.push({ rule: r, sheet, media, order: order++ });
        else if (r.type === 4) { if (t.win.matchMedia(r.media.mediaText).matches) visit(r.cssRules, sheet, r.media.mediaText); }
        else if (r.type === 12) { if (t.win.CSS.supports(r.conditionText)) visit(r.cssRules, sheet, '@supports ' + r.conditionText); }
        else if (r.cssRules) visit(r.cssRules, sheet, media);
      }
    };
    for (const sh of Array.from(t.doc.styleSheets)) {
      if (sh.ownerNode && isHidden(sh.ownerNode)) continue;
      let rules;
      try { rules = sh.cssRules; } catch (e) { continue; }
      visit(rules, sh, null);
    }
    return list;
  }
  function matched(t, el) {
    const out = [];
    allRules(t).forEach((x) => {
      let best = -1, bestSel = '';
      for (const s of splitSel(x.rule.selectorText)) {
        let ok = false;
        try { ok = el.matches(s); } catch (e) { ok = false; }
        if (ok) { const sp = specificity(s); if (sp > best) { best = sp; bestSel = s; } }
      }
      if (best >= 0) out.push(Object.assign({ spec: best, hit: bestSel }, x));
    });
    out.sort((a, b) => b.spec - a.spec || b.order - a.order);
    return out;
  }
  function sourceOf(sheet) {
    const n = sheet && sheet.ownerNode;
    if (!n) return { label: 'ismeretlen' };
    const src = n.getAttribute && n.getAttribute('data-facet-src');
    if (src) return { label: src.split('/').pop(), path: src };
    if (n.tagName === 'STYLE') return { label: (W.htmlPath || '').split('/').pop() + ' <style>', path: W.htmlPath };
    if (n.tagName === 'LINK') { const href = n.getAttribute('href') || ''; return { label: href.split('/').pop() || href, ext: true }; }
    return { label: 'stíluslap' };
  }
  function decls(style) {
    const out = [];
    const txt = style.cssText;
    let depth = 0, q = null, cur = '';
    for (const ch of txt) {
      if (q) { if (ch === q) q = null; cur += ch; continue; }
      if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ';' && !depth) { push(cur); cur = ''; } else cur += ch;
    }
    push(cur);
    function push(s) {
      s = s.trim();
      if (!s) return;
      const i = s.indexOf(':');
      if (i < 0) return;
      let v = s.slice(i + 1).trim();
      const imp = /!\s*important$/i.test(v);
      if (imp) v = v.replace(/!\s*important$/i, '').trim();
      out.push({ name: s.slice(0, i).trim(), value: v, important: imp });
    }
    return out;
  }
  const INHERITED = new Set(['color', 'font', 'font-family', 'font-size', 'font-style', 'font-variant', 'font-weight', 'font-stretch', 'letter-spacing', 'line-height', 'list-style', 'list-style-type', 'list-style-position', 'list-style-image', 'text-align', 'text-indent', 'text-transform', 'text-shadow', 'visibility', 'white-space', 'word-spacing', 'word-break', 'cursor', 'direction', 'quotes', 'border-collapse', 'border-spacing', 'caption-side', 'empty-cells', 'tab-size', 'hyphens', 'overflow-wrap', 'text-rendering', '-webkit-font-smoothing', 'accent-color', 'caret-color', 'color-scheme']);
  const disabled = new WeakMap();
  const inlineDisabled = new WeakMap();

  function stylesPane(box, el) {
    const t = E.t;
    const filter = h('input', { class: 'dt-filter', placeholder: 'Szűrés', spellcheck: 'false' });
    const wb = h('label', { class: 'dt-chk', title: 'A stílusok módosítása a CSS-fájlba is bekerül' }, h('input', { type: 'checkbox' }), 'Kódba írás');
    wb.firstChild.checked = F.store.get('dtWriteBack', true);
    wb.firstChild.onchange = () => F.store.set('dtWriteBack', wb.firstChild.checked);
    const hov = h('button', { class: 'dt-mini', title: 'Állapot kényszerítése (:hover, :focus…)', text: ':hov' });
    const states = h('div', { class: 'dt-states', hidden: true });
    hov.onclick = () => { states.hidden = !states.hidden; };
    ['hover', 'active', 'focus', 'focus-within', 'visited'].forEach((st) => {
      const c = h('label', { class: 'dt-chk' }, h('input', { type: 'checkbox' }), ':' + st);
      c.firstChild.checked = !!(forced.get(el) || new Set()).has(st);
      c.firstChild.onchange = () => { forceState(t, el, st, c.firstChild.checked); drawSide(); };
      states.append(c);
    });
    box.append(h('div', { class: 'dt-stbar' }, filter, hov, wb), states);
    const list = h('div', { class: 'dt-rules' });
    box.append(list);

    const sections = [];
    sections.push({ kind: 'inline', title: 'element.style', style: el.style, el });
    matched(t, el).forEach((m) => sections.push({ kind: 'rule', m, style: m.rule.style }));
    const inh = [];
    let p = el.parentElement;
    while (p) {
      const rs = matched(t, p).filter((m) => decls(m.rule.style).some((d) => INHERITED.has(d.name)));
      const inlineHas = decls(p.style).some((d) => INHERITED.has(d.name));
      if (rs.length || inlineHas) inh.push({ el: p, rules: rs, inline: inlineHas });
      p = p.parentElement;
    }

    const seen = new Set(), seenImp = new Set();
    const mark = (d, inherited) => {
      if (inherited && !INHERITED.has(d.name)) return 'na';
      const k = d.name;
      if (d.important) { if (seenImp.has(k)) return 'over'; seenImp.add(k); seen.add(k); return ''; }
      if (seen.has(k) || seenImp.has(k)) return 'over';
      seen.add(k);
      return '';
    };
    const draw = () => {
      list.innerHTML = '';
      seen.clear(); seenImp.clear();
      const q = filter.value.trim().toLowerCase();
      sections.forEach((s) => list.append(ruleBox(s, false, mark, q)));
      inh.forEach((x) => {
        list.append(h('div', { class: 'dt-inh', html: 'Örökölve innen: ' + selHtml(x.el) }));
        if (x.inline) list.append(ruleBox({ kind: 'inline', title: 'style attribútum', style: x.el.style, el: x.el }, true, mark, q));
        x.rules.forEach((m) => list.append(ruleBox({ kind: 'rule', m, style: m.rule.style }, true, mark, q)));
      });
      const pseudo = pseudoBoxes(t, el);
      pseudo.forEach((pb) => list.append(pb));
    };
    D.redrawStyles = draw;
    filter.oninput = draw;
    draw();
  }

  function pseudoBoxes(t, el) {
    const out = [];
    ['::before', '::after'].forEach((ps) => {
      const cs = t.win.getComputedStyle(el, ps);
      if (!cs || cs.content === 'none' || cs.content === 'normal') return;
      const rules = allRules(t).filter((x) => splitSel(x.rule.selectorText).some((s) => { const i = s.indexOf(ps) >= 0 ? s.indexOf(ps) : s.indexOf(ps.slice(1)); if (i < 0) return false; try { return el.matches(s.slice(0, i) || '*'); } catch (e) { return false; } }));
      if (!rules.length) return;
      out.push(h('div', { class: 'dt-inh', text: 'Álelem: ' + ps }));
      rules.forEach((x) => out.push(ruleBox({ kind: 'rule', m: Object.assign({ hit: x.rule.selectorText }, x), style: x.rule.style }, false, () => '', '')));
    });
    return out;
  }

  function ruleBox(s, inherited, mark, q) {
    const box = h('div', { class: 'dt-rule' + (inherited ? ' inh' : '') });
    const head = h('div', { class: 'dt-rhead' });
    if (s.kind === 'inline') head.append(h('span', { class: 'sel', text: s.title }), ' {');
    else {
      const r = s.m.rule;
      const src = sourceOf(s.m.sheet);
      const sl = h('span', { class: 'sel' });
      splitSel(r.selectorText).forEach((part, i) => { if (i) sl.append(', '); sl.append(h('span', { class: part === s.m.hit ? 'hit' : 'miss', text: part })); });
      head.append(sl, ' {');
      const srcEl = h('span', { class: 'src', text: src.label, title: src.path ? 'Ugrás a forráshoz' : '' });
      if (src.path) srcEl.onclick = () => jumpToRule(src.path, r.selectorText, r);
      head.prepend(srcEl);
      if (s.m.media) box.append(h('div', { class: 'dt-media', text: s.m.media.startsWith('@') ? s.m.media : '@media ' + s.m.media }));
    }
    box.append(head);
    const owner = s.kind === 'inline' ? s.el : s.m.rule;
    const offMap = s.kind === 'inline' ? inlineDisabled : disabled;
    const off = offMap.get(owner) || [];
    const ds = decls(s.style).map((d) => Object.assign({ on: true }, d)).concat(off.map((d) => Object.assign({ on: false }, d)));
    ds.forEach((d) => {
      const st = d.on ? mark(d, inherited) : 'off';
      if (inherited && st === 'na') return;
      if (q && !(d.name + ':' + d.value).toLowerCase().includes(q)) return;
      box.append(declRow(s, d, st, inherited, offMap, owner));
    });
    if (!inherited) {
      const tail = h('div', { class: 'dt-rtail', text: '}' });
      tail.title = 'Kattints új tulajdonsághoz';
      tail.onclick = () => addDecl(s, box, tail);
      box.append(tail);
    } else box.append(h('div', { class: 'dt-rtail', text: '}' }));
    return box;
  }

  const COLOR_RE = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)|\b(?:red|blue|green|white|black|gray|grey|orange|purple|pink|yellow|lime|navy|teal|silver|maroon|olive|aqua|fuchsia|gold|tomato|crimson|coral|salmon|indigo|violet|transparent|currentcolor)\b/gi;
  function valueHtml(v) {
    return esc(v).replace(COLOR_RE, (m) => `<span class="sw" data-c="${m}" style="--c:${m}"></span>${m}`);
  }
  function declRow(s, d, st, inherited, offMap, owner) {
    const row = h('div', { class: 'dt-decl ' + st });
    const cb = h('input', { type: 'checkbox', class: 'dt-cb' });
    cb.checked = d.on;
    cb.onchange = () => toggleDecl(s, d, cb.checked, offMap, owner);
    const nm = h('span', { class: 'pn', text: d.name });
    const vl = h('span', { class: 'pv', html: valueHtml(d.value) + (d.important ? ' <span class="imp">!important</span>' : '') });
    row.append(cb, nm, h('span', { class: 'col', text: ': ' }), vl, ';');
    if (!inherited && d.on) {
      nm.onclick = () => inlineEdit(nm, d.name, (v, how) => { commitDecl(s, d, v.trim(), d.value + (d.important ? ' !important' : '')); if (how === 'tab') setTimeout(() => focusValue(s, v.trim()), 30); }, { colon: true });
      vl.onclick = (e) => {
        const sw = e.target.closest('.sw');
        if (sw) return pickColor(sw, s, d);
        inlineEdit(vl, d.value + (d.important ? ' !important' : ''), (v) => commitDecl(s, d, d.name, v.trim()));
      };
      vl.addEventListener('keydown', (e) => nudge(e, vl));
    }
    if (st === 'over') row.title = 'Felülírva egy erősebb szabállyal';
    return row;
  }
  function focusValue(s, name) {
    const rows = $$('.dt-decl', E.side);
    const r = rows.find((x) => x.querySelector('.pn').textContent === name);
    if (r) r.querySelector('.pv').click();
  }
  function nudge(e, vl) {
    if (vl.contentEditable !== 'true' && vl.contentEditable !== 'plaintext-only') return;
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    const txt = vl.textContent;
    const m = /(-?\d*\.?\d+)([a-z%]*)/i.exec(txt);
    if (!m) return;
    e.preventDefault();
    const step = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
    const n = Math.round((parseFloat(m[1]) + (e.key === 'ArrowUp' ? step : -step)) * 100) / 100;
    vl.textContent = txt.slice(0, m.index) + n + m[2] + txt.slice(m.index + m[0].length);
    const r = document.createRange(); r.selectNodeContents(vl); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  }
  function pickColor(sw, s, d) {
    const inp = document.createElement('input');
    inp.type = 'color';
    const c = getComputedStyle(sw).backgroundColor;
    const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c);
    if (m) inp.value = '#' + [m[1], m[2], m[3]].map((x) => (+x).toString(16).padStart(2, '0')).join('');
    inp.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
    const r = sw.getBoundingClientRect();
    inp.style.left = r.left + 'px'; inp.style.top = r.bottom + 'px';
    document.body.append(inp);
    const orig = sw.dataset.c;
    inp.oninput = () => { s.style.setProperty(d.name, d.value.replace(orig, inp.value), d.important ? 'important' : ''); };
    inp.onchange = () => { commitDecl(s, d, d.name, d.value.replace(orig, inp.value) + (d.important ? ' !important' : '')); inp.remove(); };
    inp.click();
  }
  function commitDecl(s, d, name, valueRaw) {
    const imp = /!\s*important\s*$/i.test(valueRaw);
    const value = valueRaw.replace(/!\s*important\s*$/i, '').trim();
    const st = s.style;
    if (!name || !value) { st.removeProperty(d.name); writeBack(s, d.name, null); afterEdit(); return; }
    if (name !== d.name && d.name) st.removeProperty(d.name);
    st.setProperty(name, value, imp ? 'important' : '');
    if (name !== d.name && d.name) writeBack(s, d.name, null);
    writeBack(s, name, value + (imp ? ' !important' : ''));
    afterEdit();
  }
  function toggleDecl(s, d, on, offMap, owner) {
    const off = offMap.get(owner) || [];
    if (!on) {
      s.style.removeProperty(d.name);
      off.push({ name: d.name, value: d.value, important: d.important });
      writeBack(s, d.name, null, true);
    } else {
      const i = off.findIndex((x) => x.name === d.name && x.value === d.value);
      if (i >= 0) off.splice(i, 1);
      s.style.setProperty(d.name, d.value, d.important ? 'important' : '');
      writeBack(s, d.name, d.value + (d.important ? ' !important' : ''));
    }
    offMap.set(owner, off);
    afterEdit();
  }
  function addDecl(s, box, tail) {
    const row = h('div', { class: 'dt-decl' });
    const nm = h('span', { class: 'pn' });
    row.append(h('input', { type: 'checkbox', class: 'dt-cb', checked: true }), nm);
    box.insertBefore(row, tail);
    inlineEdit(nm, '', (name, how) => {
      name = name.trim();
      if (!name) { row.remove(); return; }
      const vl = h('span', { class: 'pv' });
      row.append(h('span', { class: 'col', text: ': ' }), vl, ';');
      inlineEdit(vl, '', (v) => { if (v.trim()) commitDecl(s, { name: '' }, name, v.trim()); else row.remove(); });
    }, { colon: true, cancel: () => row.remove() });
  }
  function afterEdit() {
    if (D.redrawStyles) D.redrawStyles();
    if (E.sel) overlay(E.t, E.sel);
    clearTimeout(afterEdit.t);
    afterEdit.t = setTimeout(() => overlay(E.t, null), 900);
  }

  // ── :hover és társai kényszerítése: a szabály másolata az állapot nélkül ──
  const forced = new WeakMap();
  function forceState(t, el, st, on) {
    const set = forced.get(el) || new Set();
    if (on) set.add(st); else set.delete(st);
    forced.set(el, set);
    const mark = 'facet-force-' + st;
    if (on) el.setAttribute('data-' + mark, ''); else el.removeAttribute('data-' + mark);
    let tag = t.doc.getElementById('__facet_force');
    if (!tag) { tag = t.doc.createElement('style'); tag.id = '__facet_force'; t.doc.head.appendChild(tag); }
    const css = [];
    ['hover', 'active', 'focus', 'focus-within', 'visited'].forEach((s) => {
      if (!t.doc.querySelector('[data-facet-force-' + s + ']')) return;
      allRules(t).forEach((x) => {
        const sel = x.rule.selectorText;
        if (!sel.includes(':' + s)) return;
        const re = new RegExp(':' + s.replace('-', '\\-') + '(?![\\w-])', 'g');
        css.push(splitSel(sel).filter((p) => re.test(p)).map((p) => p.replace(re, '[data-facet-force-' + s + ']')).join(', ') + '{' + x.rule.style.cssText + '}');
      });
    });
    tag.textContent = css.join('\n');
  }

  // ── a módosítás visszaírása a forrásfájlba ──
  const normSel = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*([,>+~])\s*/g, '$1').replace(/\s+/g, ' ').trim();
  function findRuleBlock(text, rule) {
    const chain = [];
    let p = rule.parentRule;
    while (p) { chain.unshift(p); p = p.parentRule; }
    let off = 0, sub = text;
    for (const pr of chain) {
      const head = pr.type === 4 ? '@media ' + pr.media.mediaText : pr.type === 12 ? '@supports ' + pr.conditionText : null;
      if (!head) continue;
      const b = findBlock(sub, head, true);
      if (!b) return null;
      off += b.start; sub = sub.slice(b.start, b.end);
    }
    const b = findBlock(sub, rule.selectorText, false, chain.length === 0);
    return b ? { start: b.start + off, end: b.end + off } : null;
  }
  function findBlock(text, selector, isAt, topOnly) {
    const want = isAt ? selector.replace(/\s+/g, ' ').replace(/\(\s*/g, '(').replace(/\s*\)/g, ')').replace(/\s*:\s*/g, ':').trim().toLowerCase() : normSel(selector);
    let i = 0;
    while ((i = text.indexOf('{', i)) >= 0) {
      let j = i - 1;
      while (j >= 0 && !'{};'.includes(text[j])) j--;
      let sel = text.slice(j + 1, i);
      const comment = sel.lastIndexOf('*/');
      if (comment >= 0) sel = sel.slice(comment + 2);
      const got = isAt ? sel.replace(/\s+/g, ' ').replace(/\(\s*/g, '(').replace(/\s*\)/g, ')').replace(/\s*:\s*/g, ':').trim().toLowerCase() : normSel(sel);
      let depthHere = 0;
      if (topOnly) for (let z = 0; z < i; z++) { if (text[z] === '{') depthHere++; else if (text[z] === '}') depthHere--; }
      if (got === want && !depthHere) {
        let depth = 1, k = i + 1;
        while (k < text.length && depth) { if (text[k] === '{') depth++; else if (text[k] === '}') depth--; k++; }
        return { start: i + 1, end: k - 1 };
      }
      i++;
    }
    return null;
  }
  async function writeBack(s, name, value) {
    if (!F.store.get('dtWriteBack', true) || s.kind !== 'rule') return;
    const src = sourceOf(s.m.sheet);
    if (!src.path) return;
    const doc = F.state.docs.get(src.path);
    let text;
    try { text = doc ? doc.model.getValue() : await F.textOf(src.path); } catch (e) { return; }
    const blk = findRuleBlock(text, s.m.rule);
    if (!blk) { F.toast('A szabályt nem találtam a fájlban, csak az előnézetben változott.', 'warn'); return; }
    let inner = text.slice(blk.start, blk.end);
    const re = new RegExp('(^|[;{\\s])(' + name.replace(/[-]/g, '\\-') + '\\s*:\\s*)([^;}]*)(;?)', 'i');
    const m = re.exec(inner);
    if (value == null) {
      if (!m) return;
      const st = m.index + m[1].length;
      let en = st + m[2].length + m[3].length + m[4].length;
      let s0 = st;
      while (s0 > 0 && /[ \t]/.test(inner[s0 - 1])) s0--;
      if (inner[s0 - 1] === '\n' && inner[en] === '\n') { s0--; }
      inner = inner.slice(0, s0) + inner.slice(en);
    } else if (m) {
      const st = m.index + m[1].length + m[2].length;
      inner = inner.slice(0, st) + value + inner.slice(st + m[3].length);
    } else {
      const ind = (/\n([ \t]+)\S/.exec(inner) || [, '\t'])[1];
      const multi = inner.includes('\n');
      const trimmed = inner.replace(/\s*$/, '');
      const needSemi = trimmed.trim() && !trimmed.endsWith(';') ? ';' : '';
      inner = multi ? trimmed + needSemi + '\n' + ind + name + ': ' + value + ';\n' : trimmed + needSemi + (trimmed.trim() ? ' ' : '') + name + ': ' + value + '; ';
    }
    const next = text.slice(0, blk.start) + inner + text.slice(blk.end);
    D.selfEdit = Date.now();
    if (doc) {
      const model = doc.model;
      model.pushEditOperations([], [{ range: model.getFullModelRange(), text: next }], () => null);
    } else {
      try { await F.fs.write(src.path, next); if (Date.now() - (D.wbToast || 0) > 6000) { D.wbToast = Date.now(); F.toast('Kódba írva: <b>' + esc(src.path.split('/').pop()) + '</b> (a „Kódba írás” kapcsolóval kikapcsolható)', 'ok'); } } catch (e) { F.toast('Nem sikerült a fájlba írni: ' + esc(e.message || e), 'err'); }
    }
  }
  async function jumpToRule(path, selector, rule) {
    let text;
    try { text = await F.textOf(path); } catch (e) { return F.openAt(path, 1); }
    const blk = rule ? findRuleBlock(text, rule) : findBlock(text, selector);
    const line = blk ? text.slice(0, blk.start).split('\n').length : 1;
    F.openAt(path, line);
  }

  // ── Számított ──
  function boxModel(t, el) {
    const cs = t.win.getComputedStyle(el);
    const v = (p) => { const n = parseFloat(cs[p]); return n ? Math.round(n * 100) / 100 : '–'; };
    const r = el.getBoundingClientRect();
    const cw = Math.round((r.width - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0) - (parseFloat(cs.borderLeftWidth) || 0) - (parseFloat(cs.borderRightWidth) || 0)) * 100) / 100;
    const ch = Math.round((r.height - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0) - (parseFloat(cs.borderTopWidth) || 0) - (parseFloat(cs.borderBottomWidth) || 0)) * 100) / 100;
    const ring = (cls, label, top, right, bottom, left, inner) => h('div', { class: 'bm ' + cls }, h('span', { class: 'bl', text: label }), h('span', { class: 'bt', text: top }), h('span', { class: 'br', text: right }), h('span', { class: 'bb', text: bottom }), h('span', { class: 'blf', text: left }), inner);
    const content = h('div', { class: 'bm content', text: `${cw} × ${ch}` });
    const pad = ring('padding', 'padding', v('paddingTop'), v('paddingRight'), v('paddingBottom'), v('paddingLeft'), content);
    const bor = ring('border', 'border', v('borderTopWidth'), v('borderRightWidth'), v('borderBottomWidth'), v('borderLeftWidth'), pad);
    const mar = ring('margin', 'margin', v('marginTop'), v('marginRight'), v('marginBottom'), v('marginLeft'), bor);
    const pos = cs.position !== 'static' ? ring('position', cs.position, v('top'), v('right'), v('bottom'), v('left'), mar) : mar;
    const wrap = h('div', { class: 'dt-boxmodel' }, pos);
    [['margin', mar], ['border', bor], ['padding', pad], ['content', content]].forEach(([k, n]) => {
      n.addEventListener('mouseenter', (e) => { e.stopPropagation(); overlay(t, el); });
    });
    wrap.addEventListener('mouseleave', () => overlay(t, null));
    return wrap;
  }
  function computedPane(box, el) {
    const t = E.t;
    box.append(boxModel(t, el));
    const filter = h('input', { class: 'dt-filter', placeholder: 'Szűrés', spellcheck: 'false' });
    const all = h('label', { class: 'dt-chk' }, h('input', { type: 'checkbox' }), 'Mind');
    all.firstChild.checked = F.store.get('dtCompAll', false);
    box.append(h('div', { class: 'dt-stbar' }, filter, all));
    const list = h('div', { class: 'dt-comp' });
    box.append(list);
    const cs = t.win.getComputedStyle(el);
    const setProps = new Set();
    const addFrom = (style) => { for (let i = 0; i < style.length; i++) setProps.add(style[i]); };
    addFrom(el.style);
    const rules = matched(t, el);
    rules.forEach((m) => addFrom(m.rule.style));
    let p = el.parentElement;
    while (p) { matched(t, p).forEach((m) => { for (let i = 0; i < m.rule.style.length; i++) { const k = m.rule.style[i]; if (INHERITED.has(k) || k.startsWith('font-')) setProps.add(k); } }); p = p.parentElement; }
    const names = Array.from(cs).filter((n) => !n.startsWith('--')).sort();
    const draw = () => {
      list.innerHTML = '';
      const q = filter.value.trim().toLowerCase();
      const showAll = all.firstChild.checked;
      const pick = names.filter((n) => (showAll || setProps.has(n)) && (!q || n.includes(q) || cs.getPropertyValue(n).toLowerCase().includes(q)));
      pick.sort((a, b) => (setProps.has(b) - setProps.has(a)) || a.localeCompare(b));
      pick.forEach((n) => {
        const val = cs.getPropertyValue(n);
        const row = h('details', { class: 'dt-crow' + (setProps.has(n) ? ' set' : '') });
        row.append(h('summary', {}, h('span', { class: 'pn', text: n }), h('span', { class: 'pv', html: valueHtml(val) })));
        row.addEventListener('toggle', () => {
          if (!row.open || row._f) return;
          row._f = true;
          const from = [];
          if (el.style.getPropertyValue(n)) from.push(['element.style', el.style.getPropertyValue(n), null]);
          rules.forEach((m) => { const pv = m.rule.style.getPropertyValue(n); if (pv) from.push([m.rule.selectorText, pv, sourceOf(m.sheet)]); });
          if (!from.length) row.append(h('div', { class: 'dt-cfrom u', text: setProps.has(n) ? 'Örökölt érték' : 'Alapértelmezett érték' }));
          from.forEach(([sel, pv, src], i) => {
            const r = h('div', { class: 'dt-cfrom' + (i ? ' over' : '') }, h('span', { class: 'pv', text: pv }), h('span', { class: 'sel', text: sel }));
            if (src && src.path) { const a = h('span', { class: 'src', text: src.label }); a.onclick = () => jumpToRule(src.path, sel); r.append(a); }
            row.append(r);
          });
        });
        list.append(row);
      });
      if (!pick.length) list.append(h('div', { class: 'dt-none', text: showAll ? 'Nincs találat.' : 'Ehhez az elemhez nincs beállított stílus. Kapcsold be a „Mind” jelölőt.' }));
    };
    filter.oninput = draw;
    all.firstChild.onchange = () => { F.store.set('dtCompAll', all.firstChild.checked); draw(); };
    draw();
  }

  // ── Elrendezés: flex / grid segéd ──
  function layoutPane(box, el) {
    const t = E.t;
    const cs = t.win.getComputedStyle(el);
    box.append(boxModel(t, el));
    const disp = cs.display;
    const kv = (k, v) => h('div', { class: 'dt-kv' }, h('span', { class: 'k', text: k }), h('span', { class: 'v', html: valueHtml(v) }));
    const sec = h('div', { class: 'dt-layout' });
    sec.append(kv('display', disp), kv('position', cs.position), kv('box-sizing', cs.boxSizing), kv('z-index', cs.zIndex), kv('overflow', cs.overflow));
    if (/flex/.test(disp)) {
      sec.append(h('div', { class: 'dt-inh', text: 'Flexbox' }));
      ['flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'align-content', 'gap'].forEach((k) => sec.append(kv(k, cs.getPropertyValue(k))));
      sec.append(flexEditor(el));
    } else if (/grid/.test(disp)) {
      sec.append(h('div', { class: 'dt-inh', text: 'Grid' }));
      ['grid-template-columns', 'grid-template-rows', 'grid-auto-flow', 'gap', 'justify-items', 'align-items'].forEach((k) => sec.append(kv(k, cs.getPropertyValue(k))));
      const ov = h('label', { class: 'dt-chk' }, h('input', { type: 'checkbox' }), 'Rácsvonalak mutatása az oldalon');
      ov.firstChild.onchange = () => gridOverlay(t, el, ov.firstChild.checked);
      sec.append(ov);
    } else if (el.parentElement) {
      const pcs = t.win.getComputedStyle(el.parentElement);
      if (/flex|grid/.test(pcs.display)) {
        sec.append(h('div', { class: 'dt-inh', text: (/flex/.test(pcs.display) ? 'Flex' : 'Grid') + '-elem a szülőben' }));
        ['flex', 'flex-grow', 'flex-shrink', 'flex-basis', 'align-self', 'order', 'grid-column', 'grid-row'].forEach((k) => { const v = cs.getPropertyValue(k); if (v) sec.append(kv(k, v)); });
      }
    }
    box.append(sec);
    const rect = el.getBoundingClientRect();
    box.append(h('div', { class: 'dt-layout' }, h('div', { class: 'dt-inh', text: 'Pozíció a nézetablakban' }), kv('x, y', `${Math.round(rect.left)}, ${Math.round(rect.top)}`), kv('szélesség × magasság', `${Math.round(rect.width * 100) / 100} × ${Math.round(rect.height * 100) / 100}`)));
  }
  function flexEditor(el) {
    const wrap = h('div', { class: 'dt-flexed' });
    const opts = { 'justify-content': ['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly'], 'align-items': ['stretch', 'flex-start', 'center', 'flex-end', 'baseline'], 'flex-direction': ['row', 'column', 'row-reverse', 'column-reverse'] };
    Object.entries(opts).forEach(([k, vals]) => {
      const row = h('div', { class: 'dt-fx' }, h('span', { class: 'k', text: k }));
      vals.forEach((v) => row.append(h('button', { class: 'dt-mini', text: v.replace('flex-', '').replace('space-', '↔'), title: v, onclick: () => { el.style.setProperty(k, v); refresh(); } })));
      wrap.append(row);
    });
    return wrap;
  }
  function gridOverlay(t, el, on) {
    let g = t.doc.getElementById('__facet_grid');
    if (g) g.remove();
    if (!on) return;
    const cs = t.win.getComputedStyle(el);
    const r = el.getBoundingClientRect();
    g = t.doc.createElement('div');
    g.id = '__facet_grid';
    g.style.cssText = `position:fixed;pointer-events:none;z-index:2147483645;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;display:grid;grid-template-columns:${cs.gridTemplateColumns};grid-template-rows:${cs.gridTemplateRows};gap:${cs.gap};padding:${cs.padding};box-sizing:border-box;outline:1px dashed #B48CFF`;
    const n = cs.gridTemplateColumns.split(' ').length * Math.max(1, cs.gridTemplateRows.split(' ').length);
    for (let i = 0; i < n; i++) { const c = t.doc.createElement('div'); c.style.cssText = 'outline:1px dashed rgba(180,140,255,.8);background:rgba(180,140,255,.08)'; g.appendChild(c); }
    t.doc.documentElement.appendChild(g);
  }

  // ── Tulajdonságok és eseménykezelők ──
  function propsPane(box, el) {
    const t = E.t;
    const kv = (k, v) => h('div', { class: 'dt-kv' }, h('span', { class: 'k', text: k }), h('span', { class: 'v', text: v }));
    const sec = h('div', { class: 'dt-layout' });
    sec.append(kv('tagName', el.tagName), kv('id', JSON.stringify(el.id)), kv('className', JSON.stringify(typeof el.className === 'string' ? el.className : '')), kv('childElementCount', el.childElementCount));
    if ('value' in el) sec.append(kv('value', JSON.stringify(el.value)));
    if ('checked' in el) sec.append(kv('checked', String(el.checked)));
    if ('href' in el && el.href) sec.append(kv('href', el.href));
    if ('src' in el && el.src) sec.append(kv('src', el.src.slice(0, 200)));
    sec.append(kv('textContent', JSON.stringify((el.textContent || '').trim().slice(0, 120))));
    box.append(sec);
    const ev = [];
    for (const k in el) if (k.startsWith('on') && typeof el[k] === 'function') ev.push([k.slice(2), el[k]]);
    const reg = (t.win.__facetEvents && t.win.__facetEvents.get(el)) || [];
    reg.forEach((x) => ev.push([x.type, x.fn]));
    box.append(h('div', { class: 'dt-inh', text: 'Eseménykezelők (' + ev.length + ')' }));
    if (!ev.length) box.append(h('div', { class: 'dt-none', text: 'Ezen az elemen nincs eseménykezelő.' }));
    ev.forEach(([type, fn]) => {
      const d = h('details', { class: 'dt-crow set' }, h('summary', {}, h('span', { class: 'pn', text: type }), h('span', { class: 'pv f', text: 'ƒ ' + (fn.name || 'névtelen') + '()' })));
      d.append(h('pre', { class: 'dt-code', text: String(fn).slice(0, 2000) }));
      box.append(d);
    });
    box.append(h('div', { class: 'dt-hint', html: 'Konzolban: <code>$0</code> a kijelölt elem.' }));
  }

  // ───────────── élő DOM-figyelés ─────────────
  let mo = null, moDoc = null;
  const redrawSoon = F.debounce(() => { if (D.tab === 'elements' && E.tree && E.t && E.t.doc === moDoc && !document.activeElement.isContentEditable && !(document.activeElement && document.activeElement.classList.contains('dt-htmled'))) drawTree(); }, 120);
  function watch(t) {
    if (mo && moDoc === (t && t.doc)) return;
    if (mo) mo.disconnect();
    mo = null; moDoc = null;
    if (!t) return;
    moDoc = t.doc;
    try { t.win.__facetEvents = t.win.__facetEvents || hookEvents(t.win); } catch (e) { /* üres */ }
    mo = new t.win.MutationObserver((recs) => {
      const real = recs.some((r) => {
        const tg = r.target;
        if (tg.nodeType === 1 && (isHidden(tg) || (tg.closest && tg.closest('[id^="__facet"]')))) return false;
        if (r.type === 'childList') return Array.from(r.addedNodes).concat(Array.from(r.removedNodes)).some((n) => !(n.nodeType === 1 && isHidden(n)));
        if (r.type === 'attributes' && r.attributeName === 'style' && tg === moDoc.documentElement) return false;
        if (r.type === 'attributes' && /^data-facet-force/.test(r.attributeName)) return false;
        return true;
      });
      if (real) redrawSoon();
    });
    mo.observe(t.doc, { childList: true, subtree: true, attributes: true, characterData: true });
  }
  function hookEvents(win) {
    const map = new win.WeakMap();
    const proto = win.EventTarget.prototype;
    const add = proto.addEventListener, rem = proto.removeEventListener;
    proto.addEventListener = function (type, fn, o) { if (fn && this.nodeType === 1) { const l = map.get(this) || []; l.push({ type, fn }); map.set(this, l); } return add.call(this, type, fn, o); };
    proto.removeEventListener = function (type, fn, o) { const l = map.get(this); if (l) { const i = l.findIndex((x) => x.type === type && x.fn === fn); if (i >= 0) l.splice(i, 1); } return rem.call(this, type, fn, o); };
    return map;
  }

  // ═════════════════════════════ KONZOL ═════════════════════════════
  function renderConsole() {
    const out = $('#consoleOut'), inp = $('#consoleIn');
    const wrap = inp && inp.closest('.term-in');
    if (!out || !wrap) return;
    const bar = h('div', { class: 'dt-cbar' });
    const filter = h('input', { class: 'dt-filter', placeholder: 'Szűrés', spellcheck: 'false' });
    const levels = [['all', 'Mind'], ['error', 'Hibák'], ['warn', 'Figyelmeztetések'], ['info', 'Info'], ['log', 'Napló']];
    let lvl = 'all';
    const apply = () => {
      const q = filter.value.toLowerCase();
      $$('.c-row', out).forEach((r) => {
        const okL = lvl === 'all' || r.classList.contains(lvl) || r.classList.contains('input') || r.classList.contains('result');
        const okQ = !q || r.textContent.toLowerCase().includes(q);
        r.style.display = okL && okQ ? '' : 'none';
      });
    };
    bar.append(h('button', { class: 'dt-ic', title: 'Konzol törlése (⌘L)', onclick: () => F.console.clear(), html: '<svg width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="5.2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M3.4 10.6 L10.6 3.4" stroke="currentColor" stroke-width="1.3"/></svg>' }), filter);
    levels.forEach(([k, l]) => bar.append(h('button', { class: 'dt-lvl' + (k === lvl ? ' on' : ''), 'data-l': k, onclick: (e) => { lvl = k; $$('.dt-lvl', bar).forEach((b) => b.classList.toggle('on', b.dataset.l === k)); apply(); } }, l)));
    filter.oninput = apply;
    body.append(bar, out, wrap);
    D.consoleHere = true;
    out.scrollTop = out.scrollHeight;
    setTimeout(() => inp.focus(), 20);
  }
  function giveConsoleBack() {
    if (!D.consoleHere) return;
    const out = $('#consoleOut'), inp = $('#consoleIn');
    const pane = $('#pane-console');
    if (out && pane) { out.style.display = ''; $$('.c-row', out).forEach((r) => { r.style.display = ''; }); pane.append(out); }
    if (inp && pane) pane.append(inp.closest('.term-in'));
    D.consoleHere = false;
  }

  // ═════════════════════════════ HÁLÓZAT ═════════════════════════════
  const N = { list: [], byId: new Map(), filter: 'all', q: '', preserve: F.store.get('dtNetKeep', false), sel: null, doc: null, seenRes: new Set() };
  function netAdd(e) {
    N.list.push(e);
    N.byId.set(e.id, e);
    if (N.list.length > 800) { const x = N.list.shift(); N.byId.delete(x.id); }
    netBadge();
    if (D.tab === 'network' && paneVisible()) netDrawSoon();
  }
  function netBadge() { const b = $('#dtNetN'); if (b) b.textContent = N.list.length ? String(N.list.length) : ''; }
  const netDrawSoon = F.debounce(() => { if (D.tab === 'network' && N.tbody) netDrawRows(); }, 60);
  function typeOf(e) {
    if (e.kind === 'fetch' || e.kind === 'xhr') return 'fetch';
    const m = (e.mime || '').toLowerCase(), u = (e.url || '').split(/[?#]/)[0].toLowerCase();
    if (e.kind === 'doc') return 'doc';
    if (/css/.test(m) || /\.css$/.test(u) || e.initiator === 'css' && /\.(woff2?|ttf|otf)$/.test(u) === false && /\.css$/.test(u)) return 'css';
    if (/javascript|ecmascript/.test(m) || /\.m?js$/.test(u)) return 'js';
    if (/^image\//.test(m) || /\.(png|jpe?g|gif|svg|webp|avif|ico|bmp)$/.test(u) || e.initiator === 'img') return 'img';
    if (/font/.test(m) || /\.(woff2?|ttf|otf|eot)$/.test(u)) return 'font';
    if (/^(audio|video)\//.test(m) || /\.(mp4|webm|mp3|wav|ogg|m4a)$/.test(u)) return 'media';
    return 'other';
  }
  const TYPE_L = { all: 'Mind', fetch: 'Fetch/XHR', doc: 'Dok', css: 'CSS', js: 'JS', font: 'Betűtípus', img: 'Kép', media: 'Média', other: 'Egyéb' };
  window.addEventListener('message', (ev) => {
    const d = ev.data;
    if (!d || !d.__facet || d.t !== 'net') return;
    const ok = (W.frames || []).some((f) => f.contentWindow === ev.source) || (W.runner && W.runner.contentWindow === ev.source);
    if (!ok || (d.id && +d.id > 0)) return;
    pollResources();
    if (d.ev === 'start') {
      netAdd({ id: d.nid + ':' + (N.gen || 0), raw: d.nid, kind: d.kind, url: d.url, method: d.method, reqHeaders: d.reqHeaders, reqBody: d.reqBody, start: d.t0, status: null, pending: true, initiator: 'script' });
    } else {
      const e = N.byId.get(d.nid + ':' + (N.gen || 0));
      if (!e) return;
      e.pending = false;
      if (d.ev === 'fail') { e.status = 0; e.error = d.error; e.end = d.t1; }
      else Object.assign(e, { status: d.status, statusText: d.statusText, mime: d.mime, resHeaders: d.resHeaders, size: d.size, body: d.body, ttfb: d.t1, end: d.t2 || d.t1 });
      netDrawSoon();
    }
  });
  function pollResources() {
    const t = target();
    if (!t) return;
    if (N.doc !== t.doc) {
      N.doc = t.doc;
      N.gen = (N.gen || 0) + 1;
      N.seenRes = new Set();
      if (!N.preserve) { N.list = []; N.byId.clear(); N.sel = null; }
      else netAdd({ id: 'nav' + N.gen, kind: 'sep', url: '' });
      const html = W.htmlPath || (F.active() && F.active().path) || 'dokumentum';
      netAdd({ id: 'doc' + N.gen, kind: 'doc', url: location.origin + (F.fs.url ? F.fs.url(html) : '/' + html), name: html.split('/').pop(), method: 'GET', status: 200, mime: 'text/html', start: 0, end: 0, size: (t.doc.documentElement.outerHTML || '').length, initiator: 'Előnézet', inline: true });
      (W.used ? Array.from(W.used) : []).filter((p) => p !== W.htmlPath).forEach((p) => netAdd({ id: 'inl' + N.gen + p, kind: 'res', url: location.origin + (F.fs.url ? F.fs.url(p) : '/' + p), name: p.split('/').pop(), method: 'GET', status: 200, mime: /\.css$/.test(p) ? 'text/css' : /\.js$/.test(p) ? 'text/javascript' : '', start: 0, end: 0, size: null, initiator: 'beágyazva', inline: true }));
    }
    let entries = [];
    try { entries = t.win.performance.getEntriesByType('resource'); } catch (e) { return; }
    entries.forEach((r) => {
      if (r.initiatorType === 'fetch' || r.initiatorType === 'xmlhttprequest') {
        const f = N.list.find((x) => (x.kind === 'fetch' || x.kind === 'xhr') && x.url === r.name && !x.timing);
        if (f) f.timing = r;
        return;
      }
      const key = r.name + '@' + Math.round(r.startTime);
      if (N.seenRes.has(key)) return;
      N.seenRes.add(key);
      if (/\/facet-live\//.test(r.name)) return;
      netAdd({ id: 'r' + N.gen + key, kind: 'res', url: r.name, method: 'GET', status: r.responseStatus || (r.transferSize || r.decodedBodySize ? 200 : r.duration ? 200 : 0), mime: '', initiator: r.initiatorType, start: r.startTime, end: r.responseEnd, ttfb: r.responseStart, size: r.decodedBodySize || r.encodedBodySize || r.transferSize || null, timing: r });
    });
  }
  const fmtSize = (n) => n == null ? '–' : n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' kB' : (n / 1048576).toFixed(2) + ' MB';
  const fmtMs = (n) => n == null || isNaN(n) ? '–' : n < 1000 ? Math.round(n) + ' ms' : (n / 1000).toFixed(2) + ' s';
  const nameOf = (e) => e.name || (() => { try { const u = new URL(e.url); return (u.pathname.split('/').pop() || u.host) + u.search; } catch (x) { return e.url; } })();

  function renderNetwork() {
    const bar = h('div', { class: 'dt-nbar' });
    const rec = h('button', { class: 'dt-ic on', title: 'Rögzítés', html: '<svg width="12" height="12" viewBox="0 0 12 12"><circle cx="6" cy="6" r="4.5" fill="#FF6B6B"/></svg>' });
    const clr = h('button', { class: 'dt-ic', title: 'Törlés', onclick: () => { N.list = []; N.byId.clear(); N.sel = null; netBadge(); netDrawRows(); drawDetail(); }, html: '<svg width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="5.2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M3.4 10.6 L10.6 3.4" stroke="currentColor" stroke-width="1.3"/></svg>' });
    const q = h('input', { class: 'dt-filter', placeholder: 'Szűrés', spellcheck: 'false', value: N.q });
    q.oninput = () => { N.q = q.value; netDrawRows(); };
    const keep = h('label', { class: 'dt-chk' }, h('input', { type: 'checkbox' }), 'Napló megőrzése');
    keep.firstChild.checked = N.preserve;
    keep.firstChild.onchange = () => { N.preserve = keep.firstChild.checked; F.store.set('dtNetKeep', N.preserve); };
    const reload = h('button', { class: 'dt-mini', title: 'Oldal újratöltése', text: '↻ Újratöltés', onclick: () => { if (W.render) W.render(true); } });
    bar.append(rec, clr, q, keep, reload);
    const types = h('div', { class: 'dt-ntypes' });
    Object.entries(TYPE_L).forEach(([k, l]) => types.append(h('button', { class: 'dt-lvl' + (N.filter === k ? ' on' : ''), 'data-k': k, onclick: () => { N.filter = k; $$('.dt-lvl', types).forEach((b) => b.classList.toggle('on', b.dataset.k === k)); netDrawRows(); } }, l)));
    const table = h('table', { class: 'dt-ntable' });
    table.innerHTML = '<thead><tr><th class="n">Név</th><th>Állapot</th><th>Típus</th><th>Kezdeményező</th><th class="r">Méret</th><th class="r">Idő</th><th class="wf">Vízesés</th></tr></thead>';
    N.tbody = h('tbody');
    table.append(N.tbody);
    const scroller = h('div', { class: 'dt-nscroll' }, table);
    N.detail = h('div', { class: 'dt-ndetail', hidden: true });
    N.foot = h('div', { class: 'dt-nfoot' });
    const main = h('div', { class: 'dt-nmain' }, scroller, N.detail);
    body.append(bar, types, main, N.foot);
    pollResources();
    netDrawRows();
    drawDetail();
  }
  function netRows() {
    const q = N.q.toLowerCase();
    return N.list.filter((e) => e.kind === 'sep' || ((N.filter === 'all' || typeOf(e) === N.filter) && (!q || e.url.toLowerCase().includes(q))));
  }
  function netDrawRows() {
    if (!N.tbody) return;
    const rows = netRows();
    const real = rows.filter((e) => e.kind !== 'sep');
    const maxEnd = Math.max(1, ...real.map((e) => e.end || e.start || 0));
    N.tbody.innerHTML = '';
    rows.forEach((e) => {
      if (e.kind === 'sep') { N.tbody.append(h('tr', { class: 'sep' }, h('td', { colspan: '7', text: 'Újratöltés' }))); return; }
      const st = e.pending ? '(függőben)' : e.status === 0 ? '(sikertelen)' : String(e.status) + (e.inline ? '' : '');
      const bad = e.status === 0 || e.status >= 400;
      const dur = e.end != null && e.start != null ? e.end - e.start : null;
      const tr = h('tr', { class: (bad ? 'bad ' : '') + (N.sel === e ? 'sel' : '') });
      const ty = typeOf(e);
      tr.append(
        h('td', { class: 'n', title: e.url }, h('span', { class: 'ti ' + ty }), nameOf(e)),
        h('td', { text: e.inline ? '200' : st }),
        h('td', { text: ty === 'fetch' ? e.kind : ty === 'doc' ? 'document' : ty === 'img' ? 'kép' : ty === 'font' ? 'betűtípus' : ty }),
        h('td', { class: 'u', text: e.initiator || '' }),
        h('td', { class: 'r', text: e.inline && e.size == null ? '(beágyazva)' : fmtSize(e.size) }),
        h('td', { class: 'r', text: e.pending ? '…' : e.inline ? '0 ms' : fmtMs(dur) }),
        h('td', { class: 'wf' }, wf(e, maxEnd)));
      tr.onclick = () => { N.sel = e; netDrawRows(); drawDetail(); };
      N.tbody.append(tr);
    });
    const total = real.reduce((s, e) => s + (e.size || 0), 0);
    const finish = Math.max(0, ...real.map((e) => e.end || 0));
    let load = '';
    const t = target();
    try { const nav = t && t.win.performance.getEntriesByType('navigation')[0]; if (nav && nav.loadEventEnd) load = ` · DOMContentLoaded: ${fmtMs(nav.domContentLoadedEventEnd)} · Betöltés: ${fmtMs(nav.loadEventEnd)}`; } catch (e) { /* üres */ }
    if (N.foot) N.foot.textContent = `${real.length} / ${N.list.filter((e) => e.kind !== 'sep').length} kérés · ${fmtSize(total)} · Befejezés: ${fmtMs(finish)}${load}`;
  }
  function wf(e, maxEnd) {
    const bar = h('div', { class: 'wfb' });
    if (e.inline) return bar;
    const s = (e.start || 0) / maxEnd * 100, en = ((e.end != null ? e.end : e.start) || 0) / maxEnd * 100;
    const tt = e.ttfb != null ? (e.ttfb / maxEnd * 100) : en;
    bar.append(h('span', { class: 'wait', style: { left: s + '%', width: Math.max(0.6, tt - s) + '%' } }), h('span', { class: 'dl', style: { left: tt + '%', width: Math.max(0.6, en - tt) + '%' } }));
    return bar;
  }
  function drawDetail() {
    if (!N.detail) return;
    const e = N.sel;
    N.detail.hidden = !e;
    N.detail.innerHTML = '';
    if (!e) return;
    const tabs = h('div', { class: 'dt-subtabs' });
    const box = h('div', { class: 'dt-sidebody' });
    const close = h('button', { class: 'dt-ic', title: 'Bezárás', text: '✕', onclick: () => { N.sel = null; netDrawRows(); drawDetail(); } });
    const show = (k) => { N.dtab = k; $$('.dt-sub', tabs).forEach((b) => b.classList.toggle('on', b.dataset.k === k)); box.innerHTML = ''; detailBody(box, e, k); };
    tabs.append(close);
    [['headers', 'Fejlécek'], ['payload', 'Kérés törzse'], ['preview', 'Előnézet'], ['response', 'Válasz'], ['timing', 'Időzítés']].forEach(([k, l]) => {
      if (k === 'payload' && !e.reqBody) return;
      tabs.append(h('button', { class: 'dt-sub', 'data-k': k, onclick: () => show(k) }, l));
    });
    N.detail.append(tabs, box);
    show(N.dtab && (N.dtab !== 'payload' || e.reqBody) ? N.dtab : 'headers');
  }
  function detailBody(box, e, k) {
    const kv = (a, b) => h('div', { class: 'dt-kv' }, h('span', { class: 'k', text: a }), h('span', { class: 'v', text: b }));
    if (k === 'headers') {
      box.append(h('div', { class: 'dt-inh', text: 'Általános' }), kv('Kérés URL', e.url), kv('Metódus', e.method || 'GET'), kv('Állapotkód', e.pending ? 'függőben' : e.status === 0 ? 'sikertelen' + (e.error ? ' · ' + e.error : '') : e.status + ' ' + (e.statusText || 'OK')), kv('Típus', typeOf(e)));
      if (e.inline) box.append(h('div', { class: 'dt-hint', text: 'A FACET előnézete ezt a fájlt közvetlenül beágyazza az oldalba, ezért nem ment ki valódi kérés. Mentés után a ↗ gombbal böngészőben is megnézheted.' }));
      if (e.resHeaders && e.resHeaders.length) { box.append(h('div', { class: 'dt-inh', text: 'Válaszfejlécek' })); e.resHeaders.forEach(([a, b]) => box.append(kv(a, b))); }
      if (e.reqHeaders && e.reqHeaders.length) { box.append(h('div', { class: 'dt-inh', text: 'Kérésfejlécek' })); e.reqHeaders.forEach(([a, b]) => box.append(kv(a, b))); }
    } else if (k === 'payload') {
      box.append(jsonOrText(e.reqBody));
    } else if (k === 'preview') {
      if (typeOf(e) === 'img') box.append(h('div', { class: 'dt-imgpv' }, h('img', { src: e.url, alt: '' })));
      else if (e.body != null) box.append(jsonOrText(e.body, true));
      else box.append(previewFile(e));
    } else if (k === 'response') {
      if (e.body != null) box.append(h('pre', { class: 'dt-code', text: e.body }));
      else box.append(previewFile(e, true));
    } else if (k === 'timing') {
      const r = e.timing;
      if (!r) { box.append(h('div', { class: 'dt-none', text: e.inline ? 'Beágyazott fájl: nem volt hálózati kérés.' : 'Nincs részletes időzítés ehhez a kéréshez.' })); if (e.end != null) box.append(kv('Teljes idő', fmtMs(e.end - e.start))); return; }
      const rows = [['Várakozás (sorban)', r.startTime, r.domainLookupStart || r.fetchStart], ['DNS', r.domainLookupStart, r.domainLookupEnd], ['Kapcsolódás', r.connectStart, r.connectEnd], ['Kérés elküldve / várakozás (TTFB)', r.requestStart || r.fetchStart, r.responseStart], ['Tartalom letöltése', r.responseStart, r.responseEnd]];
      const total = r.responseEnd - r.startTime || 1;
      rows.forEach(([l, a, b]) => {
        const d = Math.max(0, (b || 0) - (a || 0));
        box.append(h('div', { class: 'dt-tm' }, h('span', { class: 'k', text: l }), h('span', { class: 'tb' }, h('i', { style: { left: ((a - r.startTime) / total * 100) + '%', width: Math.max(0.8, d / total * 100) + '%' } })), h('span', { class: 'v', text: fmtMs(d) })));
      });
      box.append(kv('Összesen', fmtMs(total)));
    }
  }
  function previewFile(e, raw) {
    const box = h('div');
    const path = (() => { try { const u = new URL(e.url); const m = /\/ws\/(.+)$/.exec(u.pathname); return m ? decodeURIComponent(m[1]) : null; } catch (x) { return null; } })();
    if (!path) { box.append(h('div', { class: 'dt-none', text: 'A válasz tartalma nem érhető el.' })); return box; }
    F.textOf(path).then((tx) => { box.append(raw ? h('pre', { class: 'dt-code', text: tx }) : jsonOrText(tx, true)); }, () => box.append(h('div', { class: 'dt-none', text: 'A válasz tartalma nem érhető el.' })));
    return box;
  }
  function jsonOrText(tx, tree) {
    try {
      const v = JSON.parse(tx);
      if (tree && v && typeof v === 'object') return h('div', { class: 'ov' }, jsonTree(v, 0));
      return h('pre', { class: 'dt-code', text: JSON.stringify(v, null, 2) });
    } catch (e) { return h('pre', { class: 'dt-code', text: tx }); }
  }
  function jsonTree(v, depth) {
    if (v === null || typeof v !== 'object') return h('span', { class: v === null ? 'u' : typeof v === 'string' ? 's' : typeof v === 'number' ? 'n' : 'b', text: JSON.stringify(v) });
    const d = h('details', depth < 1 ? { open: true } : {});
    const keys = Object.keys(v);
    d.append(h('summary', { text: Array.isArray(v) ? `Array(${v.length})` : `{${keys.slice(0, 4).join(', ')}${keys.length > 4 ? ', …' : ''}}` }));
    const kids = h('div', { class: 'ov-kids' });
    keys.slice(0, 500).forEach((k) => kids.append(h('div', {}, h('span', { class: 'k', text: k }), ': ', jsonTree(v[k], depth + 1))));
    d.append(kids);
    return d;
  }

  // ═════════════════════════════ TÁRHELY ═════════════════════════════
  const ST = { kind: 'local', sel: null };
  function renderStorage(t) {
    const nav = h('div', { class: 'dt-snav' });
    const main = h('div', { class: 'dt-smain' });
    body.append(h('div', { class: 'dt-split' }, nav, main));
    const items = [['local', 'Helyi tárhely', 'localStorage'], ['session', 'Munkamenet-tárhely', 'sessionStorage'], ['cookies', 'Sütik', 'document.cookie'], ['idb', 'IndexedDB', ''], ['cache', 'Gyorsítótár', 'Cache Storage']];
    items.forEach(([k, l, sub]) => nav.append(h('button', { class: 'dt-sitem' + (ST.kind === k ? ' on' : ''), onclick: () => { ST.kind = k; ST.sel = null; render(); } }, h('span', { text: l }), sub ? h('small', { text: sub }) : null)));
    if (ST.kind === 'local' || ST.kind === 'session') kvStore(main, t, ST.kind === 'local' ? t.win.localStorage : t.win.sessionStorage, ST.kind === 'local');
    else if (ST.kind === 'cookies') cookieStore(main, t);
    else if (ST.kind === 'idb') idbStore(main, t);
    else cacheStore(main, t);
  }
  function kvTable(main, rows, opts) {
    const bar = h('div', { class: 'dt-nbar' });
    const q = h('input', { class: 'dt-filter', placeholder: 'Szűrés', spellcheck: 'false' });
    bar.append(h('button', { class: 'dt-ic', title: 'Frissítés', text: '↻', onclick: () => render() }), q);
    if (opts.add) bar.append(h('button', { class: 'dt-mini', text: '+ Új', onclick: () => { const k = prompt('Kulcs:'); if (k == null || !k.trim()) return; opts.set(k.trim(), ''); ST.sel = k.trim(); render(); } }));
    if (opts.clear) bar.append(h('button', { class: 'dt-mini', text: 'Mind törlése', onclick: () => { opts.clear(); ST.sel = null; render(); } }));
    if (opts.note) bar.append(h('span', { class: 'dt-hint', text: opts.note }));
    const table = h('table', { class: 'dt-ntable kv' });
    table.innerHTML = '<thead><tr><th class="n">Kulcs</th><th>Érték</th></tr></thead>';
    const tb = h('tbody');
    table.append(tb);
    const pv = h('div', { class: 'dt-kvpv' });
    const draw = () => {
      tb.innerHTML = '';
      const f = q.value.toLowerCase();
      rows.filter(([k, v]) => !f || (k + v).toLowerCase().includes(f)).forEach(([k, v]) => {
        const kc = h('td', { class: 'n', text: k }), vc = h('td', { text: v.length > 300 ? v.slice(0, 300) + '…' : v });
        const tr = h('tr', { class: ST.sel === k ? 'sel' : '' }, kc, vc);
        tr.onclick = () => { ST.sel = k; draw(); };
        if (opts.set) {
          kc.ondblclick = () => inlineEdit(kc, k, (nk) => { nk = nk.trim(); if (nk && nk !== k) { opts.remove(k); opts.set(nk, v); ST.sel = nk; } render(); });
          vc.ondblclick = () => inlineEdit(vc, v, (nv) => { opts.set(k, nv); render(); });
        }
        tr.oncontextmenu = (e) => { e.preventDefault(); F.menu(e.clientX, e.clientY, [{ label: 'Érték szerkesztése', run: () => vc.ondblclick && vc.ondblclick() }, { label: 'Másolás', run: () => copy(v) }, '-', { label: 'Törlés', run: () => { opts.remove(k); render(); } }]); };
        tb.append(tr);
      });
      if (!tb.children.length) tb.append(h('tr', {}, h('td', { colspan: '2', class: 'u', text: 'Üres.' })));
      pv.innerHTML = '';
      const row = rows.find(([k]) => k === ST.sel);
      if (row) pv.append(h('div', { class: 'dt-inh', text: row[0] }), jsonOrText(row[1], true));
    };
    q.oninput = draw;
    tb.addEventListener('keydown', () => {});
    document.addEventListener('keydown', function del(e) {
      if (!main.isConnected) { document.removeEventListener('keydown', del); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && ST.sel && opts.remove && document.activeElement === document.body) { opts.remove(ST.sel); ST.sel = null; render(); }
    });
    main.append(bar, h('div', { class: 'dt-kvwrap' }, h('div', { class: 'dt-nscroll' }, table), pv));
    draw();
  }
  function kvStore(main, t, store, isLocal) {
    const rows = [];
    let hidden = 0;
    try {
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i);
        if (isLocal && k.startsWith('facet.')) { hidden++; continue; }
        rows.push([k, store.getItem(k)]);
      }
    } catch (e) { main.append(h('div', { class: 'dt-none', text: 'A tárhely nem érhető el.' })); return; }
    rows.sort((a, b) => a[0].localeCompare(b[0]));
    kvTable(main, rows, {
      add: true,
      set: (k, v) => store.setItem(k, v),
      remove: (k) => store.removeItem(k),
      clear: () => rows.forEach(([k]) => store.removeItem(k)),
      note: hidden ? `${location.origin} · a FACET saját beállításai (${hidden}) rejtve` : location.origin
    });
  }
  function cookieStore(main, t) {
    let raw = '';
    try { raw = t.doc.cookie; } catch (e) { /* tiltott */ }
    const rows = raw ? raw.split(/;\s*/).map((c) => { const i = c.indexOf('='); return i < 0 ? [c, ''] : [decodeURIComponent(c.slice(0, i)), decodeURIComponent(c.slice(i + 1))]; }).filter(([k]) => k && !/^facet_/.test(k)) : [];
    kvTable(main, rows, {
      add: true,
      set: (k, v) => { t.doc.cookie = encodeURIComponent(k) + '=' + encodeURIComponent(v) + '; path=/'; },
      remove: (k) => { t.doc.cookie = encodeURIComponent(k) + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'; },
      clear: () => rows.forEach(([k]) => { t.doc.cookie = encodeURIComponent(k) + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'; }),
      note: 'A HttpOnly sütik nem láthatók JavaScriptből.'
    });
  }
  async function idbStore(main, t) {
    const idb = t.win.indexedDB;
    if (!idb || !idb.databases) { main.append(h('div', { class: 'dt-none', text: 'Az IndexedDB nem érhető el ebben a nézetben.' })); return; }
    const list = h('div', { class: 'dt-layout' });
    main.append(h('div', { class: 'dt-nbar' }, h('button', { class: 'dt-ic', text: '↻', title: 'Frissítés', onclick: () => render() })), list);
    let dbs = [];
    try { dbs = await idb.databases(); } catch (e) { /* üres */ }
    if (!dbs.length) { list.append(h('div', { class: 'dt-none', text: 'Nincs IndexedDB adatbázis.' })); return; }
    for (const info of dbs) {
      const d = h('details', { class: 'dt-crow set' }, h('summary', {}, h('span', { class: 'pn', text: info.name }), h('span', { class: 'pv u', text: 'v' + info.version })));
      d.addEventListener('toggle', () => {
        if (!d.open || d._f) return;
        d._f = true;
        const req = idb.open(info.name);
        req.onsuccess = () => {
          const db = req.result;
          Array.from(db.objectStoreNames).forEach((sn) => {
            const sd = h('details', { class: 'dt-crow' }, h('summary', {}, h('span', { class: 'pn', text: sn })));
            sd.addEventListener('toggle', () => {
              if (!sd.open || sd._f) return;
              sd._f = true;
              const tx = db.transaction(sn, 'readonly').objectStore(sn);
              const all = tx.getAll(null, 200), keys = tx.getAllKeys(null, 200);
              keys.onsuccess = () => all.onsuccess = () => { keys.result.forEach((k, i) => sd.append(h('div', { class: 'dt-kv' }, h('span', { class: 'k', text: JSON.stringify(k) }), h('span', { class: 'v ov' }, jsonTree(all.result[i], 1))))); };
            });
            d.append(sd);
          });
        };
      });
      list.append(d);
    }
  }
  async function cacheStore(main, t) {
    const list = h('div', { class: 'dt-layout' });
    main.append(list);
    try {
      const names = await t.win.caches.keys();
      if (!names.length) list.append(h('div', { class: 'dt-none', text: 'Nincs gyorsítótár.' }));
      for (const n of names) {
        const c = await t.win.caches.open(n);
        const reqs = await c.keys();
        list.append(h('div', { class: 'dt-inh', text: n + ' (' + reqs.length + ')' }));
        reqs.slice(0, 200).forEach((r) => list.append(h('div', { class: 'dt-kv' }, h('span', { class: 'v', text: r.url }))));
      }
    } catch (e) { list.append(h('div', { class: 'dt-none', text: 'A Cache Storage nem érhető el ebben a nézetben (csak biztonságos környezetben).' })); }
  }

  // ═════════════════════════════ TELJESÍTMÉNY ═════════════════════════════
  const P = { fps: [], raf: 0 };
  function renderPerf(t) {
    const grid = h('div', { class: 'dt-perf' });
    body.append(grid);
    const card = (label, id, sub) => h('div', { class: 'dt-pcard' }, h('span', { class: 'l', text: label }), h('b', { id }), sub ? h('small', { text: sub }) : null);
    let nav = null;
    try { nav = t.win.performance.getEntriesByType('navigation')[0]; } catch (e) { /* üres */ }
    const paints = {};
    try { t.win.performance.getEntriesByType('paint').forEach((p) => { paints[p.name] = p.startTime; }); } catch (e) { /* üres */ }
    grid.append(
      card('FPS', 'dtFps', 'képkocka / másodperc'),
      card('DOM-elemek', 'dtNodes', 'elem az oldalon'),
      card('JS-memória', 'dtMem', 'használt heap'),
      card('Első festés', 'dtFcp', 'first-contentful-paint'),
      card('DOMContentLoaded', 'dtDcl', ''),
      card('Betöltés', 'dtLoad', 'load esemény'));
    const canvas = h('canvas', { class: 'dt-fpsc', width: 600, height: 90 });
    grid.append(h('div', { class: 'dt-pwide' }, h('span', { class: 'l', text: 'FPS az elmúlt 20 másodpercben' }), canvas));
    const longT = h('div', { class: 'dt-pwide' }, h('span', { class: 'l', text: 'Hosszú feladatok (> 50 ms, blokkolják a felületet)' }));
    const longList = h('div', { class: 'dt-longs' });
    longT.append(longList);
    grid.append(longT);
    $('#dtFcp').textContent = fmtMs(paints['first-contentful-paint']);
    $('#dtDcl').textContent = nav ? fmtMs(nav.domContentLoadedEventEnd) : '–';
    $('#dtLoad').textContent = nav && nav.loadEventEnd ? fmtMs(nav.loadEventEnd) : '–';
    try {
      if (!t.win.__facetLongs) {
        t.win.__facetLongs = [];
        new t.win.PerformanceObserver((l) => l.getEntries().forEach((e) => t.win.__facetLongs.push(e))).observe({ type: 'longtask', buffered: true });
      }
    } catch (e) { /* nem támogatott */ }
    cancelAnimationFrame(P.raf);
    let last = performance.now(), frames = 0, acc = 0;
    const win = t.win;
    const loop = () => {
      if (!body.isConnected || D.tab !== 'perf' || !paneVisible()) return;
      frames++;
      const now = performance.now();
      acc += now - last; last = now;
      if (acc >= 500) {
        const fps = Math.round(frames * 1000 / acc);
        frames = 0; acc = 0;
        P.fps.push(fps); if (P.fps.length > 40) P.fps.shift();
        const fe = $('#dtFps'); if (fe) { fe.textContent = fps; fe.className = fps < 30 ? 'bad' : fps < 50 ? 'mid' : 'ok'; }
        try { $('#dtNodes').textContent = win.document.getElementsByTagName('*').length; } catch (e) { /* újratöltve */ }
        try { const m = win.performance.memory; $('#dtMem').textContent = m ? fmtSize(m.usedJSHeapSize) : 'n/a'; } catch (e) { /* üres */ }
        drawFps(canvas);
        const ls = (win.__facetLongs || []).slice(-8).reverse();
        longList.innerHTML = '';
        if (!ls.length) longList.append(h('span', { class: 'u', text: 'Nincs — az oldal gördülékeny.' }));
        ls.forEach((e) => longList.append(h('div', { class: 'dt-kv' }, h('span', { class: 'k', text: fmtMs(e.startTime) }), h('span', { class: 'v', text: Math.round(e.duration) + ' ms' }))));
      }
      P.raf = (win.requestAnimationFrame ? win : window).requestAnimationFrame(loop);
    };
    P.raf = (win.requestAnimationFrame ? win : window).requestAnimationFrame(loop);
  }
  function drawFps(c) {
    const g = c.getContext('2d');
    const w = c.width = c.clientWidth * devicePixelRatio, hh = c.height = c.clientHeight * devicePixelRatio;
    g.clearRect(0, 0, w, hh);
    g.strokeStyle = 'rgba(255,255,255,.06)';
    [30, 60].forEach((v) => { const y = hh - v / 70 * hh; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); });
    if (P.fps.length < 2) return;
    const acc = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#4ADE80';
    g.beginPath();
    P.fps.forEach((v, i) => { const x = i / 39 * w, y = hh - Math.min(70, v) / 70 * hh; if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.strokeStyle = acc; g.lineWidth = 2 * devicePixelRatio; g.stroke();
    g.lineTo((P.fps.length - 1) / 39 * w, hh); g.lineTo(0, hh); g.closePath();
    g.fillStyle = acc + '22'; g.fill();
  }

  // ═════════════════════════════ megjelenítés ═════════════════════════════
  const paneVisible = () => root && !root.hidden && !$('#bottom').classList.contains('collapsed');
  function openPane(tab) {
    if (!root) build();
    if (tab && tab !== D.tab) { if (D.tab === 'console') giveConsoleBack(); D.tab = tab; F.store.set('dtTab', tab); $$('.dt-tab', root).forEach((b) => b.classList.toggle('on', b.dataset.k === tab)); }
    const cur = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bottom-h')) || 230;
    if (cur < 320) document.documentElement.style.setProperty('--bottom-h', Math.min(Math.round(innerHeight * 0.46), 440) + 'px');
    F.bottom.show('devtools');
  }
  D.open = openPane;
  D.toggle = () => {
    if (paneVisible() && F.state.bottomPane === 'devtools') { $('#bottom').classList.add('collapsed'); return; }
    openPane();
  };

  const origShow = F.bottom.show;
  F.bottom.show = function (pane) {
    if (pane !== 'devtools' && D.consoleHere) giveConsoleBack();
    origShow.call(F.bottom, pane);
    if (pane === 'devtools') { if (!root) build(); render(); }
  };

  // időnként: új dokumentum az előnézetben? (gépelés közben az előnézet újraépül)
  let lastDoc = null;
  setInterval(() => {
    const t = target();
    const doc = t && t.doc;
    if (t) { pollResources(); watch(t); }
    if (doc !== lastDoc) {
      lastDoc = doc;
      if (D.picking) setPick(false);
      if (paneVisible() && F.state.bottomPane === 'devtools' && D.tab !== 'console' && D.tab !== 'network') {
        if (document.activeElement && (document.activeElement.isContentEditable || document.activeElement.closest('.dt-body input, .dt-body textarea'))) return;
        render();
      }
    } else if (D.tab === 'network' && paneVisible() && N.tbody) netDrawSoon();
    if (statusEl && paneVisible()) updateStatus(t);
  }, 400);

  F.on('facet', () => { if (paneVisible() && F.state.bottomPane === 'devtools') setTimeout(render, 50); });
  const origClear = F.console.clear.bind(F.console);
  F.console.clear = () => { origClear(); const b = $('#dtErrN'); if (b) b.textContent = ''; };
  F.on('consoleError', () => { const b = $('#dtErrN'); if (b) b.textContent = String((+b.textContent || 0) + 1); });

  document.addEventListener('keydown', (e) => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.shiftKey && (e.key === 'C' || e.key === 'c') && ['html', 'css', 'js'].includes(F.state.facet)) { e.preventDefault(); setPick(!D.picking); }
  }, true);
})();
