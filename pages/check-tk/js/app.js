/* Giao diện Check TKX-N: bố cục gọn, sửa giá trị trực tiếp, tự đối chiếu lại */
(function () {
  const CFG = window.CHECKTK_CONFIG;
  const C = window.CheckTK;
  const $ = (id) => document.getElementById(id);
  const XLSX_SRC = new URL('vendor/xlsx.full.min.js', document.currentScript.src).href;
  const HEADER_NUM = new Set(['kien', 'trongLuong', 'tongTriGia']);
  const LINE_NUM = new Set(['qty1', 'qty2', 'price', 'value']);

  const SHEET_KEY = 'checktk.sheet.v1';
  // sheet: dữ liệu Google Sheet (nạp từ bộ nhớ máy sau khi trang hiện, rồi đồng bộ nền)
  const MODE_KEY = 'checktk.mode';
  const state = { TKX: null, TKN: null, orig: { TKX: null, TKN: null }, sheet: null, sheetLinks: null, result: null,
    mode: localStorage.getItem(MODE_KEY) === 'oversea' ? 'oversea' : 'domestic', saved: {}, docs: [] };
  const D = window.CheckTKDocs;
  const isOversea = () => state.mode === 'oversea';
  try { localStorage.removeItem('checktk.reference.v1'); } catch (e) { /* bỏ file tham chiếu .xlsb cũ */ }
  /** Tham chiếu dùng để kiểm tra: dữ liệu Google Sheet */
  const activeRef = () => state.sheet;

  /** Nạp SheetJS (880 KB) khi cần: đọc file tờ khai hoặc xuất Excel. */
  let xlsxPromise = null;
  function ensureXLSX() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!xlsxPromise) {
      xlsxPromise = new Promise((ok, fail) => {
        const sc = document.createElement('script');
        sc.src = XLSX_SRC; sc.async = true;
        sc.onload = () => ok(window.XLSX);
        sc.onerror = () => { xlsxPromise = null; fail(new Error('Không tải được thư viện đọc Excel, kiểm tra mạng rồi thử lại.')); };
        document.head.appendChild(sc);
      });
    }
    return xlsxPromise;
  }
  const idle = (fn, ms) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: ms || 2000 }) : setTimeout(fn, 300));

  // ---------- tiện ích ----------
  const esc = (s) => String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const fmt = (v) => (v === null || v === undefined ? '' : typeof v === 'number' ? C.fmtNum(v) : String(v));
  const icon = (st) => `<span class="st ${st}">${{ ok: '✓', error: '!', warn: '?', info: '·' }[st] || ''}</span>`;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const setError = (msg) => { const el = $('error'); el.hidden = !msg; el.textContent = msg || ''; };

  /** Đọc số người dùng gõ: "1.234,5" (kiểu VN), "1234.5" hoặc "1,234.5". */
  function parseInput(s) {
    s = String(s).trim().replace(/\s/g, '');
    if (!s) return null;
    let n;
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || s.includes(',') && !/\.\d+$/.test(s)) n = C.parseVNNumber(s);
    else n = Number(s.replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  }

  function isEdited(side, scope, key, idx) {
    const o = state.orig[side], c = state[side];
    if (!o || !c) return false;
    if (scope === 'h') return JSON.stringify(o.header[key]) !== JSON.stringify(c.header[key]);
    return o.lines[idx] && c.lines[idx] && JSON.stringify(o.lines[idx][key]) !== JSON.stringify(c.lines[idx][key]);
  }
  function editCount() {
    let n = 0;
    for (const side of ['TKX', 'TKN']) {
      const o = state.orig[side], c = state[side];
      if (!o || !c) continue;
      for (const k in c.header) if (JSON.stringify(o.header[k]) !== JSON.stringify(c.header[k])) n++;
      c.lines.forEach((l, i) => { for (const k in l) if (JSON.stringify(o.lines[i][k]) !== JSON.stringify(l[k])) n++; });
    }
    return n;
  }
  /** Ô sửa được */
  function ed(side, scope, key, idx, value) {
    const has = scope === 'h' ? !!state[side] : !!(state[side] && state[side].lines[idx]);
    if (!has) return '<span class="ed" style="pointer-events:none"></span>';
    const edited = isEdited(side, scope, key, idx) ? ' edited' : '';
    const full = fmt(value);
    const title = edited ? ` title="Gốc: ${esc(fmt(scope === 'h' ? state.orig[side].header[key] : state.orig[side].lines[idx][key]))}"`
      : full.length > 30 ? ` title="${esc(full)}"` : '';
    return `<span class="ed${edited}" contenteditable="plaintext-only" spellcheck="false" data-side="${side}" data-scope="${scope}" data-key="${key}" data-idx="${idx === undefined ? '' : idx}"${title}>${esc(fmt(value))}</span>`;
  }

  // ---------- đọc file ----------
  const readBuf = (file) => new Promise((ok, fail) => {
    const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => fail(fr.error); fr.readAsArrayBuffer(file);
  });
  // ---------- PDF (pdf.js nạp trễ, chỉ ở tab Oversea) ----------
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/';
  let pdfPromise = null;
  function ensurePdf() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (!pdfPromise) {
      pdfPromise = new Promise((ok, fail) => {
        const sc = document.createElement('script');
        sc.src = PDFJS + 'pdf.min.js'; sc.async = true;
        sc.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; ok(window.pdfjsLib); };
        sc.onerror = () => { pdfPromise = null; fail(new Error('Không tải được thư viện đọc PDF, kiểm tra mạng rồi thử lại.')); };
        document.head.appendChild(sc);
      });
    }
    return pdfPromise;
  }
  async function pdfText(buf) {
    const lib = await ensurePdf();
    const pdf = await lib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise; // bản sao: pdf.js chuyển buffer sang worker
    let text = '';
    for (let i = 1; i <= Math.min(pdf.numPages, 10); i++) {
      const tc = await (await pdf.getPage(i)).getTextContent();
      text += tc.items.map((it) => it.str + (it.hasEOL ? '\n' : ' ')).join('') + '\n';
    }
    return text;
  }
  /** Đọc 1 file chứng từ (tab Oversea): Excel invoice/packing hoặc PDF. */
  const IMG_RE = /\.(png|jpe?g|webp)$/i;
  async function readDoc(f, buf) {
    if (/\.pdf$/i.test(f.name) || IMG_RE.test(f.name)) {
      let text = '';
      if (/\.pdf$/i.test(f.name)) {
        text = await pdfText(buf);
        if (text.replace(/\s/g, '').length >= 40) {
          const d = D.parsePdfText(text, f.name);
          // invoice / packing list PDF có chữ: cách đọc chữ chỉ lấy được ít thông tin, ưu tiên Gemini nếu có key
          // tab Domestics: PDF là hóa đơn GTGT, có key thì luôn đọc bằng Gemini để lấy dòng hàng
          if (!cfgState.geminiKey || (isOversea() && !['unknown', 'invoice', 'packing'].includes(d.kind))) return [d];
        }
      }
      // bản scan / ảnh: đọc bằng Gemini ở chế độ nền, hiện dòng "đang đọc" trước
      const mime = /\.pdf$/i.test(f.name) ? 'application/pdf' : 'image/' + f.name.split('.').pop().toLowerCase().replace('jpg', 'jpeg');
      const ph = { kind: 'scan', label: text.replace(/\s/g, '').length >= 200 ? 'PDF' : 'Bản scan', fileName: f.name, note: cfgState.geminiKey ? 'Đang đọc bằng Gemini…' : 'Chưa có key Gemini để đọc bản scan (Admin cài ở trang Admin).' };
      if (cfgState.geminiKey) {
        // PDF có chữ: gửi phần chữ (nhanh); bản scan / ảnh: gửi nguyên file
        window.CheckTKGemini.readDoc(buf, mime, cfgState.geminiKey, isOversea() ? '' : 'vat', text.replace(/\s/g, '').length >= 200 ? text : '')
          .then((j) => D.fromAI(j, f.name))
          .catch((e) => ({ kind: 'scan', label: 'Bản scan', fileName: f.name, note: e.message || String(e) }))
          .then((d) => { if (state.docs.includes(ph)) { state.docs[state.docs.indexOf(ph)] = d; renderDocs(); run(); } });
      }
      return [ph];
    }
    const docs = D.parseDocWorkbook(XLSX.read(buf, { type: 'array' }), XLSX, f.name);
    if (!docs.length) throw new Error(`"${f.name}" không nhận ra là tờ khai, invoice hay packing list.`);
    return docs;
  }

  async function addFiles(files) {
    setError('');
    if (!files.length) return;
    try { await ensureXLSX(); } catch (e) { setError(e.message); return; }
    const errs = [];
    for (const f of files) {
      try {
        const buf = await readBuf(f);
        if (/\.pdf$/i.test(f.name) || IMG_RE.test(f.name)) { addDocs(await readDoc(f, buf)); continue; }
        let d;
        try { d = C.parseDeclaration(buf, f.name, CFG); }
        catch (e) {
          if (isOversea() && /không nhận ra là tờ khai/.test(e.message)) { addDocs(await readDoc(f, buf)); continue; }
          throw e;
        }
        if (isOversea() && d.type === 'TKX') throw new Error(`"${f.name}" là tờ khai xuất. Tab Import - Oversea chỉ kiểm tra tờ khai nhập; tờ khai xuất mở ở tab Import - Domestics.`);
        state[d.type] = d;
        state.orig[d.type] = clone(d);
        const slot = $('slot' + d.type);
        slot.classList.add('filled');
        slot.querySelector('.fname').textContent = f.name;
        slot.title = `${f.name} · ${d.lines.length} dòng hàng`;
      } catch (e) { errs.push(e.message || String(e)); }
    }
    setError(errs.join(' · '));
    renderDocs();
    run();
  }
  /** Thêm chứng từ; cùng file (cùng tên) thì thay bản cũ. */
  function addDocs(list) {
    for (const d of list) {
      state.docs = state.docs.filter((x) => x.fileName !== d.fileName);
      state.docs.push(d);
    }
  }
  const fmtVal = (v) => (typeof v === 'number' ? C.fmtNum(v) : v === null || v === undefined || v === '' ? '—' : String(v));
  function renderDocs() {
    const box = $('docsBox'); if (!box) return;
    const show = isOversea() || state.docs.length > 0;
    box.hidden = !show;
    const slot = $('slotDocs');
    slot.hidden = !show;
    if (!show) return;
    slot.classList.toggle('filled', !!state.docs.length);
    slot.querySelector('.fname').textContent = state.docs.length ? `${state.docs.length} chứng từ` : 'chưa có';
    $('docsList').innerHTML = state.docs.length ? state.docs.map((d, i) => `<tr class="${d.kind === 'scan' || d.kind === 'unknown' ? 'warn' : ''}">
        <td><b>${esc(d.label)}</b></td><td class="dfile" title="${esc(d.fileName)}">${esc(d.fileName)}</td>
        <td>${(D.FIELDS[d.kind] || []).map(([lb, k]) => `<span class="dfield">${esc(lb)}: <b class="ded" contenteditable="plaintext-only" spellcheck="false" data-di="${i}" data-dk="${k}" title="Bấm để sửa nếu đọc sai">${esc(fmtVal(d[k]))}</b></span>`).join('')}${d.lines && d.lines.length ? `<span class="dfield">Số dòng hàng: <b>${d.lines.length}</b></span>` : ''}${d.note ? `<span class="dfield">${esc(d.note)}</span>` : ''}</td>
        <td><button class="x-btn" data-doc="${i}" title="Bỏ chứng từ này">×</button></td></tr>`).join('')
      : '<tr><td colspan="4" class="muted">Kéo thả invoice, packing list (Excel), vận đơn, thông báo cước, debit (PDF) cùng với tờ khai nhập.</td></tr>';
  }
  // sửa số liệu chứng từ (khi đọc sai) → đối chiếu lại
  document.addEventListener('focusout', (e) => {
    const el = e.target;
    if (!el.dataset || el.dataset.di === undefined) return;
    const d = state.docs[+el.dataset.di]; if (!d) return;
    const k = el.dataset.dk, f = (D.FIELDS[d.kind] || []).find((x) => x[1] === k);
    let v = el.textContent.trim(); if (v === '—') v = '';
    if (f && f[2]) v = v ? (parseInput(v) ?? D.toNum(v)) : null;
    else if (k === 'date' || k === 'eta') v = D.toDate(v) || v;
    if (JSON.stringify(v) === JSON.stringify(d[k] ?? (f && f[2] ? null : ''))) return;
    d[k] = v; d.edited = true;
    renderDocs(); run();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.di !== undefined) { e.preventDefault(); e.target.blur(); } });
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-doc]');
    if (!b) return;
    state.docs.splice(+b.dataset.doc, 1);
    renderDocs(); run();
  });
  // ---------- Google Sheet ----------
  function loadSheet() { try { return JSON.parse(localStorage.getItem(SHEET_KEY)) || null; } catch (e) { return null; } }
  /** Link Google Sheet → URL gviz JSON (đọc được từ trình duyệt khi sheet chia sẻ công khai). */
  function gvizUrl(link) {
    const id = (/\/d\/([a-zA-Z0-9_-]{20,})/.exec(link) || [])[1];
    if (!id) return null;
    const gid = (/[#?&]gid=(\d+)/.exec(link) || [])[1] || '0';
    return `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:json&headers=0&gid=${gid}`;
  }
  function renderSheetSlot(msg) {
    const slot = $('slotSheet'); if (!slot) return;
    const sh = state.sheet, links = state.sheetLinks || {};
    const has = Object.values(links).some(Boolean);
    slot.classList.toggle('filled', !!sh);
    slot.querySelector('.fname').textContent = msg || (sh ? `${sh.nplCount} NVL · ${sh.mesCount} MES · ${sh.trackingCount} KH` : has ? 'chưa đồng bộ' : 'chưa cài link');
    slot.title = (sh ? `Đồng bộ lúc ${new Date(sh.syncedAt).toLocaleString('vi-VN')}\n${sh.nplCount} mã NVL (Danhmuc-NVL)\n${sh.mesCount} code MES (quy đổi)\n${sh.trackingCount} TK xuất (kế hoạch)` : 'Chưa đồng bộ Google Sheet')
      + (sh && sh.errors && sh.errors.length ? '\nLỗi: ' + sh.errors.join('; ') : '')
      + (has ? '' : '\nBấm ⚙ Cài đặt để thêm link Google Sheet.');
    $('btnSync').disabled = !has;
  }
  async function syncSheets(silent) {
    const links = state.sheetLinks || {};
    const keys = Object.keys(CFG.sheets).filter((k) => links[k]);
    if (!keys.length) { if (!silent) setError('Chưa có link Google Sheet. Bấm ⚙ Cài đặt để thêm.'); renderSheetSlot(); return; }
    renderSheetSlot('đang đồng bộ…');
    const data = {}, errors = [];
    await Promise.all(keys.map(async (k) => {
      try {
        const url = gvizUrl(links[k]);
        if (!url) throw new Error('link không hợp lệ');
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const text = await res.text();
        if (!text.includes('google.visualization')) throw new Error('sheet chưa chia sẻ công khai (bất kỳ ai có link đều xem được)');
        data[k] = C.parseGviz(text);
      } catch (e) { errors.push(`${CFG.sheets[k].label}: ${e.message || e}`); }
    }));
    let sh = null;
    try { sh = C.buildSheetRef(data, CFG); } catch (e) { errors.push(e.message || String(e)); }
    // sheet nào lỗi thì giữ dữ liệu cũ của sheet đó (nếu cùng link)
    const old = state.sheet;
    if (sh && old && errors.length && JSON.stringify(old.links || {}) === JSON.stringify(links)) {
      if (!data.npl && old.nplCount) { sh.npl = old.npl; sh.nplCount = old.nplCount; }
      if (!data.mes && old.mesCount) { sh.mes = old.mes; sh.mesCount = old.mesCount; }
      if (!data.plan && old.trackingCount) { sh.tracking = old.tracking; sh.trackingCount = old.trackingCount; sh.byInvoice = old.byInvoice; }
    }
    if (sh) {
      sh.syncedAt = Date.now(); sh.errors = errors; sh.links = Object.assign({}, links);
      state.sheet = sh;
      try { localStorage.setItem(SHEET_KEY, JSON.stringify(sh)); } catch (e) { /* vẫn dùng trong phiên */ }
    }
    if (errors.length && !silent) setError('Đồng bộ Google Sheet: ' + errors.join('; '));
    renderSheetSlot();
    run();
  }

  // ---------- đối chiếu ----------
  function run() {
    const ready = state.TKX || state.TKN;
    if ($('docsBox')) $('docsBox').hidden = !(isOversea() || state.docs.length) || (!ready && !state.docs.length);
    $('empty').hidden = !!ready;
    $('result').hidden = !ready;
    $('btnExport').disabled = !ready;
    if (!ready) { $('summary').innerHTML = ''; return; }
    state.result = C.compare(state.TKX, state.TKN, CFG, activeRef(), { mode: state.mode, docs: state.docs });
    render();
  }

  /** Ô giá trị bị đánh dấu (khác sheet kế hoạch, sai giá trị chuẩn): tô màu + thông báo ngay dưới giá trị */
  const cellCls = (h, side) => [HEADER_NUM.has(h.key) ? 'num' : '', h.cell[side].length ? (h.cell[side].some((c) => c.level === 'error') ? 'c-err' : 'c-warn') : ''].join(' ');
  const cellNotes = (list) => list.map((c) => `<div class="cmsg ${c.level}">${c.level === 'error' ? '✗' : '?'} ${esc(c.msg)}</div>`).join('');

  function render() {
    const r = state.result, s = r.summary, only = $('onlyIssues').checked;
    $('summary').innerHTML = (s.errors ? `<span class="pill err">${s.errors} lỗi</span>` : `<span class="pill ok">Không lỗi</span>`)
      + (s.warnings ? `<span class="pill warn">${s.warnings} cảnh báo</span>` : '');
    const ip = r.impPlan;
    $('general').innerHTML = (r.mode === 'oversea' ? (ip
        ? `<li class="warn" style="background:#eef0f3;color:#3b4252">Kế hoạch nhập: ${esc(ip.transport)} · ${esc(ip.tenNXK)} · Bill ${esc(ip.bill)} · INV ${esc(ip.invoice)} ${esc(ip.invDate)} · ${esc(ip.term)} · ${esc(ip.carrier)} · loại hình yêu cầu ${esc(ip.reqType)}${ip.eta ? ' · ETA ' + esc(ip.eta) : ''}${ip.note ? ' · ' + esc(ip.note) : ''}</li>`
        : `<li class="warn" style="background:#eef3ff;color:#2557d6">Import - Oversea: TKN được so với ${state.docs.length ? state.docs.length + ' chứng từ, ' : ''}thông tin DN, danh mục NVL và quy đổi code MES</li>`) : '')
      + r.general.map((g) => `<li class="${g.status}">${esc(g.msg)}</li>`).join('')
      + (r.single ? `<li class="warn" style="background:#eef3ff;color:#2557d6">Mới mở ${r.hasX ? 'TKX' : 'TKN'}: chỉ kiểm tra tờ khai này${r.track ? ' với kế hoạch' : ''}. Mở thêm ${r.hasX ? 'TKN' : 'TKX'} để đối chiếu hai bên.</li>` : '')
      + (r.track ? `<li class="warn" style="background:#eef0f3;color:#3b4252">${r.track.mst !== undefined && activeRef() && activeRef().source === 'sheet'
        ? `Kế hoạch: TKX ${esc(r.track.stk)}${r.track.lhX ? ' (' + esc(r.track.lhX) + ')' : ''} · ${esc(r.track.tenNXK)}${r.track.mst ? ' MST ' + esc(r.track.mst) : ''} · HĐ ${esc(r.track.vatNo)} ngày ${esc(r.track.vatDate)} · loại hình TKN yêu cầu ${esc(r.track.expectedType)}${r.track.impNo ? ' · TKN ' + esc(r.track.impNo) : ''}${r.track.note ? ' · ' + esc(r.track.note) : ''}`
        : `NK TaiCho: loại hình TKN yêu cầu ${esc(r.track.expectedType)}`}</li>` : '');
    const n = editCount();
    $('btnUndo').hidden = !n; $('editCount').textContent = n;

    // ----- Oversea: bảng đối chiếu theo cột chứng từ -----
    const ovsKeys = new Set(r.ovs ? r.ovs.rows.map((x) => x.key) : []);
    if (r.ovs) {
      const hmap = Object.fromEntries(r.header.map((h) => [h.key, h]));
      const list = r.ovs.rows.filter((x) => !only || ['error', 'warn', 'empty'].includes(x.status));
      const ST = { ok: '<span class="ok-tick">✓</span>', error: '<span class="bad-x">✗</span>', warn: '<span class="warn-q">?</span>' };
      $('ovsGrid').innerHTML = `<table class="ovs"><thead><tr><th></th><th>Trường</th><th>TKN</th>${r.ovs.cols.map(([, lb]) => `<th>${esc(lb)}</th>`).join('')}</tr></thead><tbody>${list.map((x) => {
        const h = hmap[x.key] || { cell: { tkn: [] }, msgs: [] };
        const tcls = x.status === 'empty' ? 'empty' : x.status === 'error' ? 'c-err' : x.status === 'warn' ? 'c-warn' : x.status === 'ok' ? 'c-ok' : '';
        return `<tr class="${x.status}"><td>${x.status === 'ok' ? icon('ok') : x.status === 'error' ? icon('error') : x.status === 'warn' || x.status === 'empty' ? icon('warn') : ''}</td>
          <td class="lb">${esc(x.label)}</td>
          <td class="${tcls}">${ed('TKN', 'h', x.key, undefined, x.tkn)}${x.status === 'ok' ? ' ' + ST.ok : ''}${h.msgs.length ? `<div class="msg">${h.msgs.map(esc).join('<br>')}</div>` : ''}</td>
          ${r.ovs.cols.map(([c]) => { const v = x.cells[c]; return `<td class="${v.st === 'empty' ? 'empty' : v.st === 'error' ? 'c-err' : v.st === 'warn' ? 'c-warn' : v.st === 'ok' ? 'c-ok' : ''}">${v.st === 'empty' ? '' : esc(v.v)}${ST[v.st] ? ' ' + ST[v.st] : ''}</td>`; }).join('')}</tr>`;
      }).join('')}</tbody></table>`;
    }
    $('ovsGrid').hidden = !r.ovs;
    $('ovsTitle').hidden = !r.ovs;

    // ----- phần đầu: chia 2 bảng (tab Oversea: các trường còn lại) -----
    const rows = r.header.filter((h) => !ovsKeys.has(h.key) && (!only || h.status === 'error' || h.status === 'warn'));
    const half = Math.ceil(rows.length / 2);
    // cột HĐ (tab Domestics, khi đã mở hóa đơn): giá trị trên hóa đơn; HĐ không có giá trị → tô vàng
    const hasHD = !!r.vat;
    const HDST = { ok: ' <span class="ok-tick">✓</span>', error: ' <span class="bad-x">✗</span>', warn: ' <span class="warn-q">?</span>' };
    const hdCls = (st) => (st === 'error' ? 'c-err' : st === 'warn' ? 'c-warn' : st === 'ok' ? 'c-ok' : '');
    const hdCell = (h) => {
      if (!hasHD) return '';
      if (!h.hd && !h.hdSub) return '<td class="hd-empty"></td>';
      const main = h.hd ? `<span>${esc(h.hd.v)}</span>${HDST[h.hd.st] || ''}` : '';
      const subl = h.hdSub ? `<div class="hd-sub ${h.hdSub.st}">${esc(h.hdSub.v)}${HDST[h.hdSub.st] || ''}</div>` : '';
      return `<td class="hd ${hdCls(h.hd ? h.hd.st : '')} ${HEADER_NUM.has(h.key) ? 'num' : ''}">${main}${subl}</td>`;
    };
    const table = (list) => `<table class="htab${hasHD ? ' with-hd' : ''}"><colgroup><col class="c-st"><col class="c-lb"><col><col>${hasHD ? '<col>' : ''}</colgroup>
      <thead><tr><th></th><th>Trường</th><th>TKX${state.TKX ? '' : ' <small>(chưa mở)</small>'}</th><th>TKN${state.TKN ? '' : ' <small>(chưa mở)</small>'}</th>${hasHD ? `<th title="${esc(r.vat.fileName || '')}">HĐ <small>${esc(r.vat.no || '')}</small></th>` : ''}</tr></thead><tbody>${list.map((h) => `
      <tr class="${h.status}">
        <td>${icon(h.status)}</td>
        <td class="lb">${esc(h.label)}</td>
        <td class="${cellCls(h, 'tkx')}">${h.tkx === null && (!state.TKX || state.TKX.header[h.key] === null) ? '<span class="ed" style="pointer-events:none"></span>' : ed('TKX', 'h', h.key, undefined, h.tkx)}${cellNotes(h.cell.tkx)}</td>
        <td class="${cellCls(h, 'tkn')}">${ed('TKN', 'h', h.key, undefined, h.tkn)}${cellNotes(h.cell.tkn)}${h.msgs.length ? `<div class="msg">${h.msgs.map(esc).join('<br>')}</div>` : ''}</td>
        ${hdCell(h)}
      </tr>`).join('')}</tbody></table>`;
    $('hgrid').innerHTML = rows.length ? table(rows.slice(0, half)) + (rows.length > half ? table(rows.slice(half)) : '<div></div>') : '<p>Phần đầu không có lỗi.</p>';

    // ----- dòng hàng -----
    const fields = r.lineFields;
    // bỏ cột Kết quả: thông báo của dòng hiện khi rê chuột vào biểu tượng trạng thái; hàng HĐ khi đã mở hóa đơn
    $('tblLines').querySelector('thead').innerHTML = `<tr><th></th><th>STT</th><th></th>${fields.map((f) => `<th>${esc(f.label)}</th>`).join('')}</tr>`;
    $('tblLines').querySelector('tbody').innerHTML = r.lines
      .filter((l) => !only || !l.ok || l.warn)
      .map((l) => {
        const i = l.stt - 1;
        const st = !l.ok ? 'error' : l.warn ? 'warn' : 'ok';
        const cells = fields.map((f) => {
          const c = l.cells[f.k];
          let res;
          if (f.k === 'code') {
            const p = l.npl, rf = activeRef();
            res = (l.mes ? `<span class="r-ok" title="Code MES ${esc(l.mes.mes)} → ${esc(l.mes.npl)} · loại hình ${esc(l.mes.type)}">MES→${esc(l.mes.npl)}</span> ` : '')
              + (p && p.ref ? `<span class="r-ok" title="${esc(p.ref.name)} · HS ${esc(p.ref.hs)} · ${esc(p.ref.unit)}">NPL ✓</span>`
              : p && p.code && rf && rf.nplCount ? '<span class="r-bad">không có NPL</span>'
              : l.mes ? '' : '<span class="r-ok">·</span>');
          } else if (l.npl && l.npl.bad && l.npl.bad[f.k]) {
            const nb = l.npl.bad[f.k];
            res = `<span class="${nb.status === 'error' ? 'r-bad' : 'r-soft'}" title="Theo danh mục NVL">NVL: ${esc(nb.v)}</span>`;
          } else if (c.ok) res = '<span class="r-ok">✓</span>' + (l.npl && l.npl.ref && ['hs', 'name', 'dvt1'].includes(f.k) ? ' <span class="r-ok" title="Khớp danh mục NVL">NVL ✓</span>' : '');
          else if (c.soft) {
            const miss = c.tkx && c.tkn ? C.missingWords(c.tkx, c.tkn) : [];
            res = `<span class="r-soft">${miss.length ? 'TKN thiếu: ' + esc(miss.join(', ')) : 'khác'}</span>`;
          } else res = `<span class="r-bad">${c.diff !== undefined ? 'Δ ' + esc(C.fmtNum(c.diff)) : '≠'}</span>`;
          const nb = (l.npl && l.npl.bad && l.npl.bad[f.k]) || (l.hd && l.hd[f.k] && l.hd[f.k].st !== 'ok' && { status: l.hd[f.k].st });
          const cls = [nb ? (nb.status === 'error' ? 'bad' : 'soft') : c.ok || f.info ? '' : c.soft ? 'soft' : 'bad', f.num ? 'num' : '', f.k === 'name' ? 'name' : '', f.k === 'code' ? 'code' : ''].join(' ');
          let hdRow = '';
          if (hasHD) {
            const hv = l.hd && l.hd[f.k];
            hdRow = hv ? `<div class="sh ${hdCls(hv.st)}">${esc(typeof hv.v === 'number' ? C.fmtNum(hv.v) : hv.v)}${HDST[hv.st] || ''}</div>` : '<div class="sh hd-empty"></div>';
          }
          return `<td class="${cls}"><div class="sx">${ed('TKX', 'l', f.k, i, c.tkx)}</div><div class="sn">${ed('TKN', 'l', f.k, i, c.tkn)}</div>${hdRow}<div class="sr">${res}</div></td>`;
        }).join('');
        const calc = Object.entries(l.calc).map(([sd, c]) => `${sd.toUpperCase()} L×G ${c.ok ? '✓' : '≠'}`).join(' · ');
        const tip = (l.issues.length ? l.issues.map((x) => x.msg).join('\n') : 'Khớp') + (calc ? '\n' + calc : '');
        return `<tr class="row-${st}"><td title="${esc(tip)}">${icon(st)}</td><td class="num">${l.stt}</td>
          <td><span class="lab" style="color:var(--x)">X</span><span class="lab" style="color:var(--n)">N</span>${hasHD ? '<span class="lab" style="color:#8a5a00">HĐ</span>' : ''}<span class="lab">KQ</span></td>
          ${cells}</tr>`;
      }).join('') || `<tr><td colspan="${fields.length + 3}">Không có dòng hàng lỗi.</td></tr>`;
  }

  // ---------- sửa giá trị ----------
  function commitEdit(el) {
    const { side, scope, key } = el.dataset;
    const idx = el.dataset.idx === '' ? undefined : +el.dataset.idx;
    const text = el.textContent.replace(/ /g, ' ').trim();
    const target = scope === 'h' ? state[side].header : state[side].lines[idx];
    if (!target) return false;
    const isNum = scope === 'h' ? HEADER_NUM.has(key) : LINE_NUM.has(key);
    let v = isNum ? parseInput(text) : text;
    if (isNum && text && v === null) { setError(`"${text}" không phải số hợp lệ`); return true; }
    if (JSON.stringify(v) === JSON.stringify(target[key])) return false;
    target[key] = v;
    if (scope === 'l' && key === 'name') target.rawName = (target.code ? target.code + '#&' : '') + v;
    if (scope === 'l' && key === 'code') target.rawName = (v ? v + '#&' : '') + target.name;
    setError('');
    return true;
  }
  const keyOf = (el) => el && el.dataset ? [el.dataset.side, el.dataset.scope, el.dataset.key, el.dataset.idx].join('|') : null;
  function refocus(k) {
    if (!k) return;
    const [side, scope, key, idx] = k.split('|');
    const el = document.querySelector(`.ed[data-side="${side}"][data-scope="${scope}"][data-key="${key}"][data-idx="${idx}"]`);
    if (el) { el.focus(); const rg = document.createRange(); rg.selectNodeContents(el); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(rg); }
  }
  document.addEventListener('focusout', (e) => {
    const el = e.target;
    if (!el.classList || !el.classList.contains('ed')) return;
    if (commitEdit(el)) {
      const next = e.relatedTarget && e.relatedTarget.classList && e.relatedTarget.classList.contains('ed') ? keyOf(e.relatedTarget) : null;
      state.result = C.compare(state.TKX, state.TKN, CFG, activeRef(), { mode: state.mode, docs: state.docs });
      render();
      refocus(next);
    }
  });
  document.addEventListener('keydown', (e) => {
    const el = e.target;
    if (!el.classList || !el.classList.contains('ed')) return;
    if (e.key === 'Enter') { e.preventDefault(); el.blur(); }
    if (e.key === 'Escape') { el.textContent = fmt(el.dataset.scope === 'h' ? state[el.dataset.side].header[el.dataset.key] : state[el.dataset.side].lines[+el.dataset.idx][el.dataset.key]); el.blur(); }
  });
  $('btnUndo').addEventListener('click', () => {
    for (const s of ['TKX', 'TKN']) if (state.orig[s]) state[s] = clone(state.orig[s]);
    run();
  });

  // ---------- xuất Excel ----------
  async function exportXlsx() {
    try { await ensureXLSX(); } catch (e) { setError(e.message); return; }
    const r = state.result, wb = XLSX.utils.book_new();
    const stName = { ok: 'OK', error: 'LỖI', warn: 'Cảnh báo', info: '' };
    const head = [['Trường', 'TKX', 'TKN', 'Kết quả', 'Ghi chú']]
      .concat(r.header.map((h) => [h.label, h.tkx, h.tkn, stName[h.status], h.msgs.join('; ')]))
      .concat([[]], r.general.map((g) => ['', '', '', stName[g.status], g.msg]));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(head), 'Phan dau');
    const lf = r.lineFields;
    const lines = [['STT', 'Kết quả', 'Chi tiết'].concat(lf.flatMap((f) => [f.label + ' TKX', f.label + ' TKN', f.label + ' KQ']))]
      .concat(r.lines.map((l) => [l.stt, !l.ok ? 'LỖI' : l.warn ? 'Cảnh báo' : 'OK', l.issues.map((x) => x.msg).join('; ')]
        .concat(lf.flatMap((f) => { const c = l.cells[f.k]; return [c.tkx, c.tkn, f.info ? '' : c.ok ? 'OK' : c.diff !== undefined ? c.diff : 'Khác']; }))));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(lines), 'Dong hang');
    const npl = [['STT', 'Mã NPL', 'Tên NPL chuẩn', 'HS chuẩn', 'ĐVT chuẩn', 'Kết quả']]
      .concat(r.npl.map((p) => [p.stt, p.code, p.ref && p.ref.name, p.ref && p.ref.hs, p.ref && p.ref.unit, p.checks.map((c) => c.msg).join('; ')]));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(npl), 'NPL');
    const name = (state.TKX && state.TKX.header.stk) || (state.TKN && (state.TKN.header.stk || state.TKN.header.soHD)) || 'TK';
    XLSX.writeFile(wb, `Check_TKX-N_${name}.xlsx`);
  }

  // ---------- sự kiện ----------
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; $('dropHint').hidden = false; });
  window.addEventListener('dragleave', (e) => { e.preventDefault(); if (--dragDepth <= 0) { dragDepth = 0; $('dropHint').hidden = true; } });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => { e.preventDefault(); dragDepth = 0; $('dropHint').hidden = true; addFiles([...e.dataTransfer.files]); });
  $('drop').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', (e) => { addFiles([...e.target.files]); e.target.value = ''; });
  $('onlyIssues').addEventListener('change', () => state.result && render());
  $('btnExport').addEventListener('click', exportXlsx);
  $('btnReset').addEventListener('click', () => {
    state.TKX = state.TKN = state.result = null; state.orig = { TKX: null, TKN: null }; state.docs = [];
    renderDocs();
    ['TKX', 'TKN'].forEach((t) => { const s = $('slot' + t); s.classList.remove('filled'); s.querySelector('.fname').textContent = 'chưa có'; });
    setError(''); run();
  });

  // ---------- thông tin DN và link sheet: hệ thống (settings/check-tk) + riêng user (userSettings/<user>.checkTk) ----------
  // Nạp ở pages/check-tk.html, gửi sang qua sự kiện 'checktk-company'. Trường user để trống = dùng giá trị hệ thống.
  const BASE_COMPANY = Object.assign({}, CFG.company);
  const cfgState = { sys: null, user: null, username: '', source: 'mặc định trong mã nguồn' };
  const filled = (v) => v !== undefined && v !== null && String(v).trim() !== '';
  function effective() {
    const sysC = Object.assign({}, BASE_COMPANY, (cfgState.sys && cfgState.sys.company) || {});
    const usrC = (cfgState.user && cfgState.user.company) || {};
    const company = {};
    for (const f of CFG.companyFields) company[f.key] = filled(usrC[f.key]) ? String(usrC[f.key]).trim() : (sysC[f.key] || '');
    const sysS = (cfgState.sys && cfgState.sys.sheets) || {}, usrS = (cfgState.user && cfgState.user.sheets) || {};
    const sheets = {};
    for (const k of Object.keys(CFG.sheets)) sheets[k] = filled(usrS[k]) ? String(usrS[k]).trim() : (sysS[k] || '');
    return { company, sheets, sysC, sysS, usrC, usrS };
  }
  const hasUserValues = () => { const e = effective(); return Object.values(e.usrC).some(filled) || Object.values(e.usrS).some(filled); };

  function renderCompany() {
    const slot = $('slotDN'); if (!slot) return;
    const c = CFG.company || {};
    const own = hasUserValues();
    slot.querySelector('.fname').textContent = (c.tenDN || c.mst || 'chưa có') + (own ? ' · riêng' : '');
    slot.classList.toggle('filled', !!(c.tenDN || c.mst));
    slot.title = 'Thông tin DN dùng để kiểm tra' + (own ? ' (có cài đặt riêng của bạn)' : ` (${cfgState.source})`) + ':\n'
      + CFG.companyFields.map((f) => `${f.label}: ${c[f.key] || '(trống, không kiểm tra)'}`).join('\n')
      + '\nBấm ⚙ Cài đặt để sửa thông tin riêng của bạn.';
  }
  function renderSheetMenu() {
    const links = state.sheetLinks || {};
    const items = Object.keys(CFG.sheets).filter((k) => links[k]);
    $('sheetMenuList').innerHTML = items.length
      ? items.map((k) => `<a href="${esc(links[k])}" target="_blank" rel="noopener">${esc(CFG.sheets[k].label)}</a>`).join('')
      : '<span class="menu-empty">Chưa có link. Bấm ⚙ Cài đặt để thêm.</span>';
  }
  function applyConfig() {
    const e = effective();
    CFG.applyCompany(e.company);
    const before = JSON.stringify(state.sheetLinks || {});
    state.sheetLinks = e.sheets;
    renderCompany(); renderSheetSlot(); renderSheetMenu();
    run();
    return before !== JSON.stringify(e.sheets);
  }
  /** Dữ liệu sheet đã lưu trên máy còn dùng được không (cùng link, chưa quá 30 phút) */
  const sheetFresh = () => state.sheet && JSON.stringify(state.sheet.links || {}) === JSON.stringify(state.sheetLinks || {})
    && Date.now() - (state.sheet.syncedAt || 0) < 30 * 60 * 1000;

  document.addEventListener('checktk-company', (e) => {
    const d = e.detail || {};
    cfgState.sys = d.system || null; cfgState.user = d.user || null; cfgState.username = d.username || '';
    cfgState.geminiKey = d.geminiKey || '';
    if (d.source) cfgState.source = d.source;
    applyConfig();
    // Google Sheet đồng bộ nền, không chặn việc mở trang
    idle(() => { if (!sheetFresh()) syncSheets(true); }, 1500);
  });
  $('btnSync').addEventListener('click', () => syncSheets(false));
  document.addEventListener('click', (e) => { const m = $('sheetMenu'); if (m.open && !m.contains(e.target)) m.open = false; });

  // ---------- Cài đặt riêng của user ----------
  function openSettings() {
    const e = effective(), dlg = $('dlgSettings');
    $('setUser').textContent = cfgState.username || '(chưa đăng nhập)';
    const field = (id, label, val, ph, wide) => `<label class="${wide ? 'wide' : ''}"><span>${esc(label)}</span>
      <input id="${id}" value="${esc(val || '')}" placeholder="${esc(ph || 'trống: không kiểm tra')}" spellcheck="false"></label>`;
    $('setCompany').innerHTML = CFG.companyFields.map((f) => field('setC_' + f.key, f.label, e.usrC[f.key], e.sysC[f.key] ? 'Hệ thống: ' + e.sysC[f.key] : '', f.key === 'diaChiDN' || f.key === 'tenDN')).join('');
    $('setSheets').innerHTML = Object.keys(CFG.sheets).map((k) => field('setS_' + k, CFG.sheets[k].label, e.usrS[k], e.sysS[k] ? 'Hệ thống: ' + e.sysS[k] : 'https://docs.google.com/spreadsheets/d/…#gid=…', true)).join('');
    $('setMsg').textContent = '';
    $('btnSetReset').disabled = !hasUserValues();
    dlg.showModal();
  }
  async function saveSettings(reset) {
    const cloud = window.checkTkCloud;
    if (!cloud || !cfgState.username) { $('setMsg').textContent = 'Chưa kết nối được máy chủ, thử lại sau.'; return; }
    let data = null;
    if (!reset) {
      data = { company: {}, sheets: {} };
      for (const f of CFG.companyFields) data.company[f.key] = $('setC_' + f.key).value.trim();
      for (const k of Object.keys(CFG.sheets)) data.sheets[k] = $('setS_' + k).value.trim();
    }
    $('setMsg').textContent = 'Đang lưu…';
    try {
      await cloud.saveUser(data);
      cfgState.user = data;
      $('dlgSettings').close();
      if (applyConfig()) syncSheets(false);
    } catch (err) { $('setMsg').textContent = 'Lỗi khi lưu: ' + (err.message || err); }
  }
  $('btnSettings').addEventListener('click', openSettings);
  $('btnSetSave').addEventListener('click', (e) => { e.preventDefault(); saveSettings(false); });
  $('btnSetReset').addEventListener('click', (e) => { e.preventDefault(); if (confirm('Xóa cài đặt riêng và dùng lại thông tin mặc định của hệ thống?')) saveSettings(true); });
  $('btnSetCancel').addEventListener('click', (e) => { e.preventDefault(); $('dlgSettings').close(); });

  // ---------- Tab: Import - Domestics / Import - Oversea (dùng chung Cài đặt, sheet quy đổi code MES, danh mục NVL) ----------
  function setSlot(t) {
    const s = $('slot' + t), d = state[t];
    s.classList.toggle('filled', !!d);
    s.querySelector('.fname').textContent = d ? d.fileName : 'chưa có';
    s.title = d ? `${d.fileName} · ${d.lines.length} dòng hàng` : (t === 'TKX' ? 'Tờ khai xuất' : 'Tờ khai nhập');
  }
  function setMode(mode) {
    if (mode === state.mode && document.body.dataset.mode === mode) return;
    state.saved[state.mode] = { TKX: state.TKX, TKN: state.TKN, orig: state.orig, docs: state.docs };
    state.mode = mode;
    try { localStorage.setItem(MODE_KEY, mode); } catch (e) { /* bỏ qua */ }
    const sv = state.saved[mode] || { TKX: null, TKN: null, orig: { TKX: null, TKN: null }, docs: [] };
    state.TKX = sv.TKX; state.TKN = sv.TKN; state.orig = sv.orig; state.docs = sv.docs || []; state.result = null;
    document.body.dataset.mode = mode;
    document.querySelectorAll('.tabs [data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    setSlot('TKX'); setSlot('TKN'); setError('');
    renderDocs();
    run();
  }
  document.querySelectorAll('.tabs [data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

  // ---------- khởi động: hiện trang trước, dữ liệu nặng nạp sau ----------
  setMode(state.mode);
  applyConfig();
  idle(() => {
    const cached = loadSheet();
    if (cached && !state.sheet) { state.sheet = cached; renderSheetSlot(); run(); }
  }, 500);
  // tải sẵn thư viện đọc Excel khi rảnh, để lúc kéo file vào không phải chờ
  idle(() => ensureXLSX().catch(() => {}), 4000);
})();
