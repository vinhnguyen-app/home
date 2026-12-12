/* Lưới dữ liệu kiểu Excel: chọn ô, sửa ô, Ctrl+C / Ctrl+V (dữ liệu tab từ Excel), Delete, phím mũi tên. */
(function (root) {
  'use strict';
  const C = root.CDCore;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const show = v => (typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(12)))) : String(v == null ? '' : v));

  class Grid {
    /**
     * opts: getSheet() -> Sheet, beforeChange(label) (lưu hoàn tác), afterChange(), minRows, headerRows
     */
    constructor(host, opts) {
      this.host = host; this.opts = opts;
      this.sel = { r1: 1, c1: 1, r2: 1, c2: 1 }; this.anchor = { r: 1, c: 1 };
      this.editing = null; this.dragging = false;
      host.classList.add('grid-host');
      host.innerHTML = '<div class="grid-scroll"><table class="grid"></table></div><textarea class="grid-sink" aria-label="Bàn phím lưới" spellcheck="false"></textarea><input class="grid-editor" style="display:none">';
      this.scroll = host.querySelector('.grid-scroll');
      this.table = host.querySelector('table');
      this.sink = host.querySelector('.grid-sink');
      this.editor = host.querySelector('.grid-editor');
      this.bind();
    }
    get sheet() { return this.opts.getSheet(); }
    dims() {
      const sh = this.sheet;
      const rows = Math.max(sh.usedRows() + 20, this.opts.minRows || 50);
      const cols = Math.max(sh.maxCol() + 1, sh.minCols || 1, 6);
      return { rows, cols };
    }
    render() {
      const sh = this.sheet; const { rows, cols } = this.dims();
      this.nRows = rows; this.nCols = cols;
      const hr = this.opts.headerRows || 1;
      const parts = ['<thead><tr><th class="corner"></th>'];
      for (let c = 1; c <= cols; c++) parts.push('<th data-c="' + c + '">' + C.colName(c) + '</th>');
      parts.push('</tr></thead><tbody>');
      for (let r = 1; r <= rows; r++) {
        const f = sh.getFmt(r);
        parts.push('<tr class="' + (r <= hr ? 'hdr ' : '') + (f ? 'f-' + f : '') + '"><th data-r="' + r + '">' + r + '</th>');
        const row = sh.rows[r - 1] || [];
        for (let c = 1; c <= cols; c++) {
          const v = row[c - 1];
          const t = v == null || v === '' ? '' : show(v);
          parts.push('<td data-r="' + r + '" data-c="' + c + '"' + (typeof v === 'number' ? ' class="n"' : '') + '>' + esc(t) + '</td>');
        }
        parts.push('</tr>');
      }
      parts.push('</tbody>');
      this.table.innerHTML = parts.join('');
      this.paintSel();
    }
    cell(r, c) { return this.table.querySelector('td[data-r="' + r + '"][data-c="' + c + '"]'); }
    norm() { const s = this.sel; return { r1: Math.min(s.r1, s.r2), r2: Math.max(s.r1, s.r2), c1: Math.min(s.c1, s.c2), c2: Math.max(s.c1, s.c2) }; }
    paintSel() {
      this.table.querySelectorAll('td.sel, td.cur').forEach(td => td.classList.remove('sel', 'cur'));
      const s = this.norm();
      const area = (s.r2 - s.r1 + 1) * (s.c2 - s.c1 + 1);
      if (area <= 5000) for (let r = s.r1; r <= s.r2; r++) for (let c = s.c1; c <= s.c2; c++) { const td = this.cell(r, c); if (td) td.classList.add('sel'); }
      const cur = this.cell(this.anchor.r, this.anchor.c); if (cur) cur.classList.add('cur');
      if (this.opts.onSelect) this.opts.onSelect(s, this.anchor);
    }
    select(r, c, extend) {
      r = Math.max(1, Math.min(r, this.nRows)); c = Math.max(1, Math.min(c, this.nCols));
      if (extend) { this.sel.r2 = r; this.sel.c2 = c; }
      else { this.sel = { r1: r, c1: c, r2: r, c2: c }; this.anchor = { r, c }; }
      this.paintSel();
      const td = this.cell(extend ? r : this.anchor.r, extend ? c : this.anchor.c);
      if (td) td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    focus() { this.sink.focus({ preventScroll: true }); }
    bind() {
      this.table.addEventListener('mousedown', e => {
        if (this.editing) this.commitEdit();
        const td = e.target.closest('td'); const th = e.target.closest('th');
        if (td) { this.select(+td.dataset.r, +td.dataset.c, e.shiftKey); this.dragging = true; e.preventDefault(); this.focus(); }
        else if (th && th.dataset.r) { const r = +th.dataset.r; this.sel = { r1: r, c1: 1, r2: r, c2: this.nCols }; if (e.shiftKey) { this.sel.r1 = this.anchor.r; } else this.anchor = { r, c: 1 }; this.paintSel(); e.preventDefault(); this.focus(); }
        else if (th && th.dataset.c) { const c = +th.dataset.c; this.sel = { r1: 1, c1: c, r2: this.nRows, c2: c }; this.anchor = { r: 1, c }; this.paintSel(); e.preventDefault(); this.focus(); }
      });
      this.table.addEventListener('mouseover', e => {
        if (!this.dragging) return; const td = e.target.closest('td');
        if (td) { this.sel.r2 = +td.dataset.r; this.sel.c2 = +td.dataset.c; this.paintSel(); }
      });
      document.addEventListener('mouseup', () => { this.dragging = false; });
      this.table.addEventListener('dblclick', e => { const td = e.target.closest('td'); if (td) this.startEdit(false); });
      this.sink.addEventListener('keydown', e => this.onKey(e));
      this.sink.addEventListener('copy', e => { e.preventDefault(); e.clipboardData.setData('text/plain', this.selectionTSV()); });
      this.sink.addEventListener('cut', e => { e.preventDefault(); e.clipboardData.setData('text/plain', this.selectionTSV()); this.clearSelection(); });
      this.sink.addEventListener('paste', e => { e.preventDefault(); this.pasteText(e.clipboardData.getData('text/plain'), this.anchor.r, this.anchor.c); });
      this.editor.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); this.commitEdit(); this.select(this.anchor.r + 1, this.anchor.c); this.focus(); }
        else if (e.key === 'Tab') { e.preventDefault(); this.commitEdit(); this.select(this.anchor.r, this.anchor.c + 1); this.focus(); }
        else if (e.key === 'Escape') { e.preventDefault(); this.cancelEdit(); this.focus(); }
      });
      this.editor.addEventListener('blur', () => { if (this.editing) this.commitEdit(); });
    }
    onKey(e) {
      const a = this.anchor; const k = e.key; const ctrl = e.ctrlKey || e.metaKey;
      const ext = e.shiftKey;
      const cur = ext ? { r: this.sel.r2, c: this.sel.c2 } : a;
      const mv = (dr, dc) => { e.preventDefault(); this.select(cur.r + dr, cur.c + dc, ext); };
      if (k === 'ArrowDown') return mv(1, 0);
      if (k === 'ArrowUp') return mv(-1, 0);
      if (k === 'ArrowLeft') return mv(0, -1);
      if (k === 'ArrowRight') return mv(0, 1);
      if (k === 'Enter') return mv(1, 0);
      if (k === 'Tab') return mv(0, ext ? -1 : 1);
      if (k === 'PageDown') return mv(20, 0);
      if (k === 'PageUp') return mv(-20, 0);
      if (k === 'Home' && ctrl) { e.preventDefault(); return this.select(1, 1); }
      if (k === 'F2') { e.preventDefault(); return this.startEdit(false); }
      if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); return this.clearSelection(); }
      if (ctrl && (k === 'a' || k === 'A')) { e.preventDefault(); this.sel = { r1: 1, c1: 1, r2: Math.max(1, this.sheet.usedRows()), c2: Math.max(1, this.sheet.maxCol()) }; return this.paintSel(); }
      if (ctrl && (k === 'z' || k === 'Z')) { e.preventDefault(); if (this.opts.onUndo) this.opts.onUndo(); return; }
      if (ctrl) return; // copy/paste do sự kiện copy/paste xử lý
      if (k.length === 1 && !e.altKey) { e.preventDefault(); this.startEdit(true, k); }
    }
    startEdit(replace, ch) {
      const { r, c } = this.anchor; const td = this.cell(r, c); if (!td) return;
      const v = this.sheet.get(r, c);
      this.editing = { r, c };
      const box = td.getBoundingClientRect(); const hb = this.host.getBoundingClientRect();
      Object.assign(this.editor.style, { display: 'block', left: (box.left - hb.left) + 'px', top: (box.top - hb.top) + 'px', width: Math.max(box.width, 80) + 'px', height: box.height + 'px' });
      this.editor.value = replace ? (ch || '') : (v === '' ? '' : show(v));
      this.editor.focus();
      if (!replace) this.editor.select();
    }
    commitEdit() {
      if (!this.editing) return;
      const { r, c } = this.editing; this.editing = null; this.editor.style.display = 'none';
      const nv = C.fromPaste(this.editor.value); const old = this.sheet.get(r, c);
      if (String(nv) === String(old) && typeof nv === typeof old) return;
      this.opts.beforeChange('Sửa ô ' + C.colName(c) + r);
      this.sheet.set(r, c, nv); this.sheet.compact();
      this.after(true);
    }
    cancelEdit() { this.editing = null; this.editor.style.display = 'none'; }
    selectionTSV() {
      const s = this.norm(); const sh = this.sheet; const g = [];
      const r2 = Math.min(s.r2, Math.max(sh.usedRows(), s.r1)); const c2 = Math.min(s.c2, Math.max(sh.maxCol(), s.c1));
      for (let r = s.r1; r <= r2; r++) { const row = []; for (let c = s.c1; c <= c2; c++) row.push(sh.get(r, c)); g.push(row); }
      return C.toTSV(g);
    }
    clearSelection() {
      const s = this.norm(); const sh = this.sheet;
      this.opts.beforeChange('Xóa vùng chọn');
      const r2 = Math.min(s.r2, sh.rows.length);
      for (let r = s.r1; r <= r2; r++) for (let c = s.c1; c <= s.c2; c++) if (!sh.isBlank(r, c)) sh.set(r, c, '');
      sh.compact(); this.after(true);
    }
    pasteText(text, r, c, label) {
      const g = C.parseTSV(text);
      if (!g.length) return 0;
      this.opts.beforeChange(label || 'Dán dữ liệu');
      this.sheet.paste(r, c, g); this.sheet.compact();
      this.sel = { r1: r, c1: c, r2: r + g.length - 1, c2: c + Math.max(...g.map(x => x.length)) - 1 };
      this.anchor = { r, c };
      this.after(false);
      return g.length;
    }
    after(light) {
      if (light) { this.render(); } else this.render();
      if (this.opts.afterChange) this.opts.afterChange();
    }
  }
  root.CDGrid = Grid;
})(typeof self !== 'undefined' ? self : this);
