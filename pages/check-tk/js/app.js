/* Giao diện Check TKX-N: bố cục gọn, sửa giá trị trực tiếp, tự đối chiếu lại */
(function () {
  const CFG = window.CHECKTK_CONFIG;
  const C = window.CheckTK;
  const $ = (id) => document.getElementById(id);
  const REF_KEY = 'checktk.reference.v1';
  const HEADER_NUM = new Set(['kien', 'trongLuong', 'tongTriGia']);
  const LINE_NUM = new Set(['qty1', 'qty2', 'price', 'value']);

  const state = { TKX: null, TKN: null, orig: { TKX: null, TKN: null }, ref: loadRef(), result: null };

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

  // ---------- tham chiếu ----------
  function loadRef() { try { return JSON.parse(localStorage.getItem(REF_KEY)) || null; } catch (e) { return null; } }
  function renderRefSlot() {
    const slot = $('slotRef'), r = state.ref;
    slot.classList.toggle('filled', !!r);
    slot.querySelector('.fname').textContent = r ? `${r.nplCount} NPL · ${r.trackingCount} TK` : 'chưa nạp';
    slot.title = r ? `${r.fileName}: ${r.nplCount} mã NPL, ${r.trackingCount} tờ khai theo dõi` : 'File tham chiếu Vina - Check TK XNK.xlsb (NPL, NK TaiCho)';
    $('btnClearRef').hidden = !r;
  }

  // ---------- đọc file ----------
  const readBuf = (file) => new Promise((ok, fail) => {
    const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => fail(fr.error); fr.readAsArrayBuffer(file);
  });
  async function addFiles(files) {
    setError('');
    for (const f of files) {
      if (/\.xlsb$/i.test(f.name)) { await loadReference(f); continue; }
      try {
        const d = C.parseDeclaration(await readBuf(f), f.name, CFG);
        state[d.type] = d;
        state.orig[d.type] = clone(d);
        const slot = $('slot' + d.type);
        slot.classList.add('filled');
        slot.querySelector('.fname').textContent = f.name;
        slot.title = `${f.name} · ${d.lines.length} dòng hàng`;
      } catch (e) { setError(e.message || String(e)); }
    }
    run();
  }
  async function loadReference(file) {
    setError('');
    try {
      const ref = C.parseReference(await readBuf(file), CFG);
      if (!ref.nplCount && !ref.trackingCount) throw new Error('File tham chiếu không có sheet NPL hoặc NK TaiCho.');
      ref.fileName = file.name;
      state.ref = ref;
      try { localStorage.setItem(REF_KEY, JSON.stringify(ref)); } catch (e) { /* vẫn dùng trong phiên */ }
      renderRefSlot();
      run();
    } catch (e) { setError(e.message || String(e)); }
  }

  // ---------- đối chiếu ----------
  function run() {
    const ready = state.TKX && state.TKN;
    $('empty').hidden = !!ready;
    $('result').hidden = !ready;
    $('btnExport').disabled = !ready;
    if (!ready) { $('summary').innerHTML = ''; return; }
    state.result = C.compare(state.TKX, state.TKN, CFG, state.ref);
    render();
  }

  function render() {
    const r = state.result, s = r.summary, only = $('onlyIssues').checked;
    $('summary').innerHTML = (s.errors ? `<span class="pill err">${s.errors} lỗi</span>` : `<span class="pill ok">Không lỗi</span>`)
      + (s.warnings ? `<span class="pill warn">${s.warnings} cảnh báo</span>` : '');
    $('general').innerHTML = r.general.map((g) => `<li class="${g.status}">${esc(g.msg)}</li>`).join('')
      + (r.track ? `<li class="warn" style="background:#eef0f3;color:#3b4252">NK TaiCho: loại hình TKN yêu cầu ${esc(r.track.expectedType)}</li>` : '');
    const n = editCount();
    $('btnUndo').hidden = !n; $('editCount').textContent = n;

    // ----- phần đầu: chia 2 bảng -----
    const rows = r.header.filter((h) => !only || h.status === 'error' || h.status === 'warn');
    const half = Math.ceil(rows.length / 2);
    const table = (list) => `<table class="htab"><colgroup><col class="c-st"><col class="c-lb"><col><col></colgroup>
      <thead><tr><th></th><th>Trường</th><th>TKX</th><th>TKN</th></tr></thead><tbody>${list.map((h) => `
      <tr class="${h.status}">
        <td>${icon(h.status)}</td>
        <td class="lb">${esc(h.label)}</td>
        <td class="${HEADER_NUM.has(h.key) ? 'num' : ''}">${h.tkx === null && state.TKX.header[h.key] === null ? '<span class="ed" style="pointer-events:none"></span>' : ed('TKX', 'h', h.key, undefined, h.tkx)}</td>
        <td class="${HEADER_NUM.has(h.key) ? 'num' : ''}">${ed('TKN', 'h', h.key, undefined, h.tkn)}${h.msgs.length ? `<div class="msg">${h.msgs.map(esc).join('<br>')}</div>` : ''}</td>
      </tr>`).join('')}</tbody></table>`;
    $('hgrid').innerHTML = rows.length ? table(rows.slice(0, half)) + (rows.length > half ? table(rows.slice(half)) : '<div></div>') : '<p>Phần đầu không có lỗi.</p>';

    // ----- dòng hàng -----
    const fields = r.lineFields;
    $('tblLines').querySelector('thead').innerHTML = `<tr><th></th><th>STT</th><th></th>${fields.map((f) => `<th>${esc(f.label)}</th>`).join('')}<th>Kết quả</th></tr>`;
    $('tblLines').querySelector('tbody').innerHTML = r.lines
      .filter((l) => !only || !l.ok || l.warn)
      .map((l) => {
        const i = l.stt - 1;
        const st = !l.ok ? 'error' : l.warn ? 'warn' : 'ok';
        const cells = fields.map((f) => {
          const c = l.cells[f.k];
          let res;
          if (f.k === 'code') {
            const p = l.npl;
            res = p && p.ref ? `<span class="r-ok" title="${esc(p.ref.name)} · HS ${esc(p.ref.hs)} · ${esc(p.ref.unit)}">NPL ✓</span>`
              : p && p.code && state.ref && state.ref.nplCount ? '<span class="r-bad">không có NPL</span>'
              : '<span class="r-ok">·</span>';
          } else if (c.ok) res = '<span class="r-ok">✓</span>';
          else if (c.soft) {
            const miss = c.tkx && c.tkn ? C.missingWords(c.tkx, c.tkn) : [];
            res = `<span class="r-soft">${miss.length ? 'TKN thiếu: ' + esc(miss.join(', ')) : 'khác'}</span>`;
          } else res = `<span class="r-bad">${c.diff !== undefined ? 'Δ ' + esc(C.fmtNum(c.diff)) : '≠'}</span>`;
          const cls = [c.ok || f.info ? '' : c.soft ? 'soft' : 'bad', f.num ? 'num' : '', f.k === 'name' ? 'name' : '', f.k === 'code' ? 'code' : ''].join(' ');
          return `<td class="${cls}"><div class="sx">${ed('TKX', 'l', f.k, i, c.tkx)}</div><div class="sn">${ed('TKN', 'l', f.k, i, c.tkn)}</div><div class="sr">${res}</div></td>`;
        }).join('');
        const calc = Object.entries(l.calc).map(([sd, c]) => `${sd.toUpperCase()} L×G ${c.ok ? '✓' : '≠'}`).join(' · ');
        const issues = l.issues.length ? l.issues.map((x) => `<div class="${x.status}">${esc(x.msg)}</div>`).join('') : '<div class="r-ok">Khớp</div>';
        return `<tr class="row-${st}"><td>${icon(st)}</td><td class="num">${l.stt}</td>
          <td><span class="lab" style="color:var(--x)">X</span><span class="lab" style="color:var(--n)">N</span><span class="lab">KQ</span></td>
          ${cells}<td class="issues">${issues}<div style="color:#98a1b0;margin-top:2px">${calc}</div></td></tr>`;
      }).join('') || `<tr><td colspan="${fields.length + 4}">Không có dòng hàng lỗi.</td></tr>`;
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
      state.result = C.compare(state.TKX, state.TKN, CFG, state.ref);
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
  function exportXlsx() {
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
    XLSX.writeFile(wb, `Check_TKX-N_${state.TKX.header.stk || 'TKX'}.xlsx`);
  }

  // ---------- sự kiện ----------
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; $('dropHint').hidden = false; });
  window.addEventListener('dragleave', (e) => { e.preventDefault(); if (--dragDepth <= 0) { dragDepth = 0; $('dropHint').hidden = true; } });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => { e.preventDefault(); dragDepth = 0; $('dropHint').hidden = true; addFiles([...e.dataTransfer.files]); });
  $('drop').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', (e) => { addFiles([...e.target.files]); e.target.value = ''; });
  $('refInput').addEventListener('change', (e) => { if (e.target.files[0]) loadReference(e.target.files[0]); e.target.value = ''; });
  $('btnClearRef').addEventListener('click', () => { state.ref = null; localStorage.removeItem(REF_KEY); renderRefSlot(); run(); });
  $('onlyIssues').addEventListener('change', () => state.result && render());
  $('btnExport').addEventListener('click', exportXlsx);
  $('btnReset').addEventListener('click', () => {
    state.TKX = state.TKN = state.result = null; state.orig = { TKX: null, TKN: null };
    ['TKX', 'TKN'].forEach((t) => { const s = $('slot' + t); s.classList.remove('filled'); s.querySelector('.fname').textContent = 'chưa có'; });
    setError(''); run();
  });
  $('emails').innerHTML = CFG.emails.map((m, i) => `<button class="btn ghost small" data-i="${i}" title="${esc(m.text)}">Copy: ${esc(m.label)}</button>`).join('');
  $('emails').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const m = CFG.emails[+b.dataset.i];
    try { await navigator.clipboard.writeText(m.text); b.textContent = 'Đã copy'; setTimeout(() => { b.textContent = 'Copy: ' + m.label; }, 1200); }
    catch (err) { setError('Trình duyệt chặn copy: ' + err.message); }
  });

  // ---------- thông tin DN mặc định (Firestore settings/check-tk, nạp ở pages/check-tk.html) ----------
  function renderCompany(src) {
    const slot = $('slotDN'); if (!slot) return;
    const c = CFG.company || {};
    slot.querySelector('.fname').textContent = c.tenDN || c.mst || 'chưa có';
    slot.classList.toggle('filled', !!(c.tenDN || c.mst));
    slot.title = 'Thông tin DN dùng để kiểm tra' + (src ? ` (${src})` : '') + ':\n'
      + CFG.companyFields.map((f) => `${f.label}: ${c[f.key] || '(trống, không kiểm tra)'}`).join('\n')
      + '\nAdmin sửa ở trang Admin > Cài đặt hệ thống.';
  }
  document.addEventListener('checktk-company', (e) => {
    CFG.applyCompany(e.detail && e.detail.company);
    renderCompany(e.detail && e.detail.source);
    run();
  });

  renderRefSlot();
  renderCompany('mặc định trong mã nguồn');
  run();
})();
