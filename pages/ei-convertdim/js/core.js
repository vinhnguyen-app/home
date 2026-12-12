/*
 * ConvertDIM Web - lõi xử lý (port từ ConvertDim_v1.6.3 20261212.xlsb)
 * Mỗi hàm tương ứng 1 macro VBA, tên macro gốc ghi trong chú thích.
 * Dùng được trong trình duyệt (window.CDCore) và Node (require).
 *
 * settings.compat = true  -> giữ nguyên hành vi (kể cả lỗi) của bản Excel, dùng để đối chiếu.
 * settings.compat = false -> mặc định, đã sửa các lỗi đã biết (xem README).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CDCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VERSION = 'ConvertDIM Web 1.0 (từ v1.6.3)';

  // ------------------------------------------------------------------ cột
  function colIdx(c) {
    if (typeof c === 'number') return c;
    c = String(c).toUpperCase();
    let n = 0;
    for (const ch of c) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n;
  }
  function colName(n) {
    let s = '';
    while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
    return s;
  }

  // ------------------------------------------------------------------ Sheet
  // Lưu ô theo chỉ số Excel (dòng/cột bắt đầu từ 1). fmt[r] = kiểu tô màu của dòng.
  class Sheet {
    constructor(name, minCols) {
      this.name = name; this.minCols = minCols || 1;
      this.rows = []; this.fmt = [];
    }
    static fromJSON(o) {
      const s = new Sheet(o.name, o.minCols);
      s.rows = (o.rows || []).map(r => (r || []).map(v => (v == null ? '' : v)));
      s.fmt = (o.fmt || []).slice();
      return s;
    }
    toJSON() { this.compact(); return { name: this.name, minCols: this.minCols, rows: this.rows, fmt: this.fmt }; }
    clone() { return Sheet.fromJSON(JSON.parse(JSON.stringify(this.toJSON()))); }
    get(r, c) {
      const row = this.rows[r - 1]; if (!row) return '';
      const v = row[colIdx(c) - 1]; return v == null ? '' : v;
    }
    set(r, c, v) {
      c = colIdx(c);
      while (this.rows.length < r) this.rows.push([]);
      const row = this.rows[r - 1];
      while (row.length < c) row.push('');
      row[c - 1] = v == null ? '' : v;
    }
    isBlank(r, c) { const v = this.get(r, c); return v === '' || v == null; }
    // Range("X" & Rows.Count).End(xlUp).Row  -> 1 nếu cột trống
    lastRow(c) {
      c = colIdx(c);
      for (let r = this.rows.length; r >= 1; r--) {
        const row = this.rows[r - 1];
        if (row && row[c - 1] !== '' && row[c - 1] != null) return r;
      }
      return 1;
    }
    usedRows() { this.compact(); return this.rows.length; }
    maxCol() { let m = 0; for (const r of this.rows) if (r) { for (let i = r.length - 1; i >= 0; i--) if (r[i] !== '' && r[i] != null) { m = Math.max(m, i + 1); break; } } return m; }
    compact() {
      for (const r of this.rows) { while (r.length && (r[r.length - 1] === '' || r[r.length - 1] == null)) r.pop(); }
      while (this.rows.length && this.rows[this.rows.length - 1].length === 0 && !this.fmt[this.rows.length - 1]) this.rows.pop();
      if (this.fmt.length > this.rows.length) this.fmt.length = this.rows.length;
    }
    // Rows(from & ":" & to).Clear  (xóa cả nội dung lẫn định dạng)
    clearRows(from, to) {
      to = to == null ? Infinity : to;
      for (let r = from; r <= Math.min(to, this.rows.length); r++) { this.rows[r - 1] = []; this.fmt[r - 1] = ''; }
      this.compact();
    }
    // Columns(c1:c2).Clear   từ dòng fromRow
    clearCols(c1, c2, fromRow, toRow) {
      c1 = colIdx(c1); c2 = colIdx(c2 == null ? c1 : c2);
      fromRow = fromRow || 1; toRow = toRow == null ? this.rows.length : toRow;
      for (let r = fromRow; r <= Math.min(toRow, this.rows.length); r++) {
        const row = this.rows[r - 1]; if (!row) continue;
        for (let c = c1; c <= Math.min(c2, row.length); c++) row[c - 1] = '';
      }
      this.compact();
    }
    clearAll() { this.rows = []; this.fmt = []; }
    clearFmt(from, to) { to = to == null ? this.fmt.length : to; for (let r = from; r <= to; r++) this.fmt[r - 1] = ''; }
    setFmt(r, f) { while (this.fmt.length < r) this.fmt.push(''); this.fmt[r - 1] = f; }
    getFmt(r) { return this.fmt[r - 1] || ''; }
    insertRows(at, n) {
      while (this.rows.length < at - 1) this.rows.push([]);
      const empty = []; for (let i = 0; i < n; i++) empty.push([]);
      this.rows.splice(at - 1, 0, ...empty);
      while (this.fmt.length < at - 1) this.fmt.push('');
      this.fmt.splice(at - 1, 0, ...new Array(n).fill(''));
    }
    deleteRow(r) { if (r <= this.rows.length) { this.rows.splice(r - 1, 1); this.fmt.splice(r - 1, 1); } }
    insertCols(at, n) {
      for (const row of this.rows) {
        if (!row || row.length < at) continue;
        row.splice(at - 1, 0, ...new Array(n).fill(''));
      }
    }
    rowValues(r, c1, c2) { const out = []; for (let c = colIdx(c1); c <= colIdx(c2); c++) out.push(this.get(r, c)); return out; }
    setRowValues(r, c1, vals) { const s = colIdx(c1); vals.forEach((v, i) => this.set(r, s + i, v)); }
    // dán bảng 2 chiều vào từ ô (r, c)
    paste(r, c, grid) { c = colIdx(c); grid.forEach((row, i) => row.forEach((v, j) => this.set(r + i, c + j, v))); }
  }

  // ------------------------------------------------------------------ tiện ích giá trị
  const NUM_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  // giá trị khi gán vào ô Excel bằng VBA: chuỗi số -> số
  function toCell(v) {
    if (v == null) return '';
    if (typeof v === 'number' || typeof v === 'boolean') return v;
    const s = String(v); const t = s.trim();
    if (t === '') return '';
    if (NUM_RE.test(t)) return Number(t);
    return s;
  }
  // giá trị dán từ clipboard (giống Excel khi dán chữ)
  function fromPaste(s) {
    if (s == null) return '';
    s = String(s);
    if (s === '') return '';
    if (/^-?\d+(\.\d+)?$/.test(s)) {
      // giữ số 0 đứng đầu (vd mã 0123) dưới dạng chữ
      if (/^-?0\d/.test(s)) return s;
      return Number(s);
    }
    return s;
  }
  function num(v) {
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? -1 : 0;
    const t = String(v == null ? '' : v).trim();
    if (t === '') return 0;
    const n = Number(t.replace(/,/g, ''));
    return isNaN(n) ? 0 : n;
  }
  function isNumLike(v) { return typeof v === 'number' || (typeof v === 'string' && NUM_RE.test(v.trim())); }
  function clean(x) { return Math.round(x * 1e6) / 1e6; }
  function str(v) { return v == null ? '' : String(v); }
  function same(a, b, compat) {
    if (typeof a === 'number' && typeof b === 'number') return a === b;
    if (compat) return str(a) === str(b);
    return str(a).trim() === str(b).trim();
  }
  // WorksheetFunction.Ceiling(x, sig)
  function ceilingSig(x, sig) {
    const q = x / sig; const r = Math.round(q);
    const k = Math.abs(q - r) < 1e-9 ? r : Math.ceil(q);
    return k * sig + 0; // +0: bỏ -0
  }
  // VBA Round (làm tròn kiểu ngân hàng)
  function vbaRound(x, d) {
    const m = Math.pow(10, d || 0); const y = x * m;
    const f = Math.floor(y); const diff = y - f;
    let r;
    if (Math.abs(diff - 0.5) < 1e-9) r = (f % 2 === 0) ? f : f + 1;
    else r = Math.round(y);
    return r / m;
  }
  // VBA IsNumeric (gần đúng)
  function vbaIsNumeric(s) {
    if (typeof s === 'number') return true;
    s = String(s);
    return /^\s*[+-]?\s*(\d[\d,]*(\.\d*)?|\.\d+)([eEdD][+-]?\d+)?\s*$/.test(s) && /\d/.test(s);
  }
  function vbaLeft(v, n) { return str(v).substring(0, n); }
  function vbaMid(v, start, len) { return str(v).substr(start - 1, len); }

  // ------------------------------------------------------------------ sắp xếp kiểu Excel
  function typeRank(v) { return typeof v === 'number' ? 0 : typeof v === 'boolean' ? 2 : 1; }
  function excelCmp(a, b) {
    const ta = typeRank(a), tb = typeRank(b);
    if (ta !== tb) return ta - tb;
    if (ta === 0) return a - b;
    if (ta === 2) return (a ? 1 : 0) - (b ? 1 : 0);
    const x = a.toLowerCase(), y = b.toLowerCase();
    return x < y ? -1 : x > y ? 1 : 0;
  }
  // sắp xếp dòng r1..r2 (ổn định), ô trống luôn xuống cuối
  function sortRows(sh, r1, r2, keys) {
    if (r2 < r1) { const t = r1; r1 = r2; r2 = t; }
    while (sh.rows.length < r2) sh.rows.push([]);
    while (sh.fmt.length < r2) sh.fmt.push('');
    const items = [];
    for (let r = r1; r <= r2; r++) items.push({ row: sh.rows[r - 1] || [], fmt: sh.fmt[r - 1] || '' });
    const ks = keys.map(k => ({ c: colIdx(k.c) - 1, desc: !!k.desc }));
    items.sort((p, q) => {
      for (const k of ks) {
        const a = p.row[k.c], b = q.row[k.c];
        const ba = a === '' || a == null, bb = b === '' || b == null;
        if (ba && bb) continue;
        if (ba) return 1;
        if (bb) return -1;
        let c = excelCmp(a, b);
        if (k.desc) c = -c;
        if (c) return c;
      }
      return 0;
    });
    items.forEach((it, i) => { sh.rows[r1 - 1 + i] = it.row; sh.fmt[r1 - 1 + i] = it.fmt; });
    sh.compact();
  }

  // ------------------------------------------------------------------ workbook
  const SHEETS = [
    { key: 'edit', name: 'Edit DIM', minCols: 9 },
    { key: 'alse', name: 'Data ALSE', minCols: 15 },
    { key: 'juniper', name: 'Juniper project', minCols: 14 },
    { key: 'oracle', name: 'Oracle ALSE', minCols: 17 },
    { key: 'truyvan', name: 'Truy vấn DIM', minCols: 15 },
    { key: 'dimhawb', name: 'Dim Hawb', minCols: 8 },
    { key: 'onhand', name: 'Convert Onhand', minCols: 11 }
  ];
  const HEADERS = {
    edit: ['Hawb/Onh', 'PKG Count', 'Pkg Type', 'DG', 'Length', 'Width', 'Height', 'weight', 'SLAC'],
    alse: ['Mawb', 'Flt No', 'Flt Date', 'Flt Time', 'Dest', 'Type', 'Hawb', 'Pcs', 'Gw', 'Length', 'Width', 'Height', 'Dim Pcs', 'Vw', 'Cw'],
    juniper: ['W/H', 'W/H', 'HAWB', 'STT', 'Juniper project', 'DN', 'PCS', 'GW', 'PK', 'Type', 'Onhand', 'DIMS', 'Length', 'Mawb'],
    oracle: ['MAWB', 'W/H', 'HAWB', 'SHIPPER', 'CONSIGNEE', 'DN', 'ONHAND', 'PO', "Q'TY", 'GW', 'CBM', 'FLIGHT', 'TIME', 'DEST HAWB', 'PROTECT', 'ETA REQ', 'DES OF GOODS'],
    truyvan: ['No', 'DNN No.', 'PCS No.', 'PCS', 'GW', 'L', 'W', 'H', 'POSITION', 'RCD - Truck arrival ALSE', '', 'FWD', '', '', 'Cw'],
    dimhawb: ['HAWB', 'PCS', 'GW', 'Length', 'Width', 'Height', 'Dim PCS', 'Vw'],
    onhand: ['HAWB', 'ONHAND#', '', '', '', '', '', '', '', 'HAWB', 'ONHAND#']
  };
  const DEFAULT_SETTINGS = {
    header: HEADERS.edit.slice(),          // Setting!A1:I1
    fileDIM: 'C:\\AE\\DIMS.csv',           // Setting!B2  (FilenameDIM)
    reportNote: 'Report Note.xlsb',        // Setting!B3  (rFileReport - không macro nào dùng)
    folderManifest: '\\Manifest',          // Setting!B4  (FMenifest - chỉ dùng trong WR_Collection cũ)
    LN: 'N',                               // Setting!B5
    fileDIM2: 'C:\\AE\\DIMS2.csv',         // Setting!B6  (FilenameDIM2)
    dropTotalRows: true,                   // mới: bỏ dòng "Total" khi Convert Data ALSE
    compat: false                          // mới: giữ nguyên lỗi bản Excel
  };

  function newWorkbook(settings) {
    const wb = { sheets: {}, settings: Object.assign({}, DEFAULT_SETTINGS, settings || {}) };
    for (const s of SHEETS) {
      const sh = new Sheet(s.name, s.minCols);
      const h = HEADERS[s.key];
      h.forEach((v, i) => { if (v !== '') sh.set(1, i + 1, v); });
      if (s.key === 'truyvan') { sh.set(2, 'J', 'Date'); sh.set(2, 'K', 'Time'); }
      wb.sheets[s.key] = sh;
    }
    wb.sheets.edit.clearAll();
    setHeader(wb);
    return wb;
  }
  function wbToJSON(wb) { const o = { sheets: {}, settings: wb.settings }; for (const k in wb.sheets) o.sheets[k] = wb.sheets[k].toJSON(); return o; }
  function wbFromJSON(o) {
    const wb = newWorkbook(o && o.settings);
    if (o && o.sheets) for (const k in o.sheets) if (wb.sheets[k]) wb.sheets[k] = Sheet.fromJSON(o.sheets[k]);
    return wb;
  }

  // kết quả trả về cho giao diện (thay cho MsgBox)
  function res() { return { messages: [] }; }
  function msg(r, level, text) { r.messages.push({ level, text }); return r; }

  // ================================================================== Edit DIM (Sheet1)
  function setHeader(wb) { const e = wb.sheets.edit; for (let c = 1; c <= 9; c++) e.set(1, c, toCell(wb.settings.header[c - 1] || '')); }
  // Clear_Hawb_Data
  function clearHawbData(wb) { wb.sheets.edit.clearCols('A', 'Q'); wb.sheets.edit.fmt = []; }
  // refreshLN
  function refreshLN(wb) {
    const e = wb.sheets.edit; const lr = e.lastRow('A');
    if (lr < 2) { if (wb.settings.compat) { e.set(1, 'D', wb.settings.LN); e.set(2, 'D', wb.settings.LN); } return; }
    for (let r = 2; r <= lr; r++) e.set(r, 'D', wb.settings.LN);
  }
  // changeLN  (nút "Refresh L/N")
  function changeLN(wb) {
    wb.settings.LN = wb.settings.LN === 'L' ? 'N' : 'L';
    refreshLN(wb);
    return msg(res(), 'info', 'L/N = ' + wb.settings.LN);
  }
  // ResetFormat
  function resetFormat(wb) { const e = wb.sheets.edit; e.clearFmt(1, e.lastRow('A')); }
  // Calculate_Sum_GW + Calculate_CW  -> tính tổng (hiển thị trực tiếp trên giao diện)
  function totals(wb) {
    const e = wb.sheets.edit; let gw = 0, wg = 0;
    const strict = wb.settings.compat;
    for (let r = 1; r <= e.rows.length; r++) {
      const h = e.get(r, 'H');
      if (typeof h === 'number') gw += h; else if (!strict && r > 1 && isNumLike(h)) gw += num(h);
    }
    const lr = e.lastRow('A');
    for (let r = 2; r <= lr; r++) {
      if (!e.isBlank(r, 'E')) wg += num(e.get(r, 'E')) * num(e.get(r, 'F')) * num(e.get(r, 'G')) * num(e.get(r, 'B')) / 6000;
    }
    return { totalGW: clean(gw), wg: clean(wg) };
  }

  // EditData  (nút "Edit data")
  function editData(wb) {
    const r = res(); const e = wb.sheets.edit;
    const lrOnH = e.lastRow('A'), lrPKG = e.lastRow('B');
    if (lrOnH > lrPKG) {
      const d = e.get(lrPKG, 'D');
      for (let i = lrPKG + 1; i <= lrOnH; i++) { e.set(i, 'B', 1); e.set(i, 'C', 'INCL'); e.set(i, 'D', d); e.set(i, 'H', 1); }
      const sumGW = lrOnH - lrPKG;
      e.set(lrPKG, 'H', clean(num(e.get(lrPKG, 'H')) - sumGW));
    } else if (lrOnH < lrPKG) {
      msg(r, 'error', 'Chưa hỗ trợ số dòng cột A < cột B');
      if (!wb.settings.compat) { resetFormat(wb); return r; }
    }
    resetFormat(wb);
    return msg(r, 'info', 'Success!');
  }

  // Insert_Column  (nút "Insert Column")
  function insertColumn(wb) {
    wb.sheets.edit.insertCols(8, 2);
    return msg(res(), 'info', 'Success!');
  }

  // Merge_DIM  (nút "Merge DIM")
  function mergeDim(wb) {
    const e = wb.sheets.edit; const compat = wb.settings.compat;
    const norm = v => (isNumLike(v) ? String(num(v)) : str(v).trim());
    const key = i => compat
      ? str(e.get(i, 'E')) + str(e.get(i, 'F')) + str(e.get(i, 'G')) + str(e.get(i, 'A'))
      : [norm(e.get(i, 'E')), norm(e.get(i, 'F')), norm(e.get(i, 'G')), str(e.get(i, 'A')).trim()].join('|');
    const lr = e.lastRow('A');
    let merged = 0;
    for (let i = 2; i <= lr; i++) {
      if (e.isBlank(i, 'E')) continue;
      const ki = key(i);
      for (let j = i + 1; j <= lr; j++) {
        if (e.isBlank(j, 'A')) break;
        if (key(j) === ki) {
          e.set(i, 'B', clean(num(e.get(i, 'B')) + num(e.get(j, 'B'))));
          e.set(i, 'H', clean(num(e.get(i, 'H')) + num(e.get(j, 'H'))));
          e.deleteRow(j); j--; merged++;
        }
      }
    }
    resetFormat(wb);
    const r = msg(res(), 'info', 'Success!');
    r.merged = merged;
    return r;
  }

  // Sendto_csv / Sendto_csv2 : tạo nội dung CSV từ Edit DIM A1:I(lr)
  function fmtNum(n) {
    if (!isFinite(n)) return '';
    const s = String(Number(n.toPrecision(15)));
    return s;
  }
  function csvField(v, compat) {
    let s;
    if (typeof v === 'number') s = fmtNum(v);
    else if (typeof v === 'boolean') s = v ? 'TRUE' : 'FALSE';
    else {
      s = str(v);
      if (!compat) { s = s.trim(); if (NUM_RE.test(s)) s = fmtNum(Number(s)); }
    }
    if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function buildCsv(wb) {
    const e = wb.sheets.edit; const lr = e.lastRow('A'); const lines = [];
    for (let r = 1; r <= lr; r++) {
      const vals = []; for (let c = 1; c <= 9; c++) vals.push(csvField(e.get(r, c), wb.settings.compat));
      lines.push(vals.join(','));
    }
    return { text: lines.join('\r\n') + '\r\n', rows: lr };
  }

  // Sheet1.Tach_Dong_Dim_1_PCS  (tách mỗi kiện 1 dòng)
  function tachDongDim(wb) {
    const e = wb.sheets.edit; const compat = wb.settings.compat; const r = res();
    const arr = []; let i = 2; let buGW = 0; const buBy = new Map();
    while (!e.isBlank(i, 'B')) {
      const PCS = num(e.get(i, 'B'));
      if (!e.isBlank(i, 'E')) {
        e.set(i, 'C', num(e.get(i, 'E')) >= 90 ? 'PL' : 'CT');
        let sumGW = 0; const H = num(e.get(i, 'H'));
        for (let x = 1; x <= PCS; x++) {
          const row = [e.get(i, 'A'), 1, e.get(i, 'C'), e.get(i, 'D'), e.get(i, 'E'), e.get(i, 'F'), e.get(i, 'G'), 0, e.get(i, 'I')];
          if (x === PCS) {
            let h = H - sumGW; if (!compat) h = clean(h);
            if (h <= 0) {
              buGW += 0.5 - h;
              const k = str(e.get(i, 'A')).trim(); buBy.set(k, (buBy.get(k) || 0) + 0.5 - h);
              h = 0.5;
            }
            row[7] = h;
          } else {
            const h = ceilingSig(H / PCS - 0.25, 0.5);
            row[7] = h; sumGW += h;
          }
          arr.push(row);
        }
      }
      i++;
    }
    const inputEnd = i;
    e.clearRows(2);
    arr.forEach((row, k) => e.setRowValues(k + 2, 'A', row));
    const a = arr.length + 1; // dòng dữ liệu cuối
    const keys = [{ c: 'A' }, { c: 'C', desc: true }, { c: 'H', desc: true }];
    if (a >= 2) sortRows(e, 2, a, keys);
    let start;
    if (compat) {
      if (buGW > 0) {
        for (let k = 2; k <= a; k++) if (e.get(k, 'C') === 'CT') { e.set(k, 'H', num(e.get(k, 'H')) - buGW); break; }
        sortRows(e, 2, a, keys);
        start = a + 1;
        for (let k = 2; k <= a; k++) if (e.get(k, 'C') === 'CT') { start = k; break; }
      } else start = inputEnd;
    } else {
      // sửa: bù GW trong chính HAWB đó (không trừ vào HAWB khác), không để GW âm
      if (buGW > 0) {
        for (const [hawb, bu] of buBy) {
          let target = 0, best = 0;
          for (let k = 2; k <= a; k++) {
            if (str(e.get(k, 'A')).trim() !== hawb) continue;
            const h = num(e.get(k, 'H'));
            if (!target && e.get(k, 'C') === 'CT' && h - bu >= 0.5) target = k;
            if (!best || h > num(e.get(best, 'H'))) best = k;
          }
          const t = target || best;
          if (t) {
            const nh = clean(num(e.get(t, 'H')) - bu);
            e.set(t, 'H', nh);
            if (nh <= 0) msg(r, 'warn', 'HAWB ' + hawb + ': GW không đủ chia, dòng ' + t + ' có GW = ' + nh + '. Kiểm tra lại GW/PCS.');
          }
        }
        sortRows(e, 2, a, keys);
      }
      // sửa: luôn tìm dòng CT đầu tiên (giống phía Juniper)
      start = a + 1;
      for (let k = 2; k <= a; k++) if (e.get(k, 'C') === 'CT') { start = k; break; }
    }
    if (a >= 2) sortRows(e, Math.min(start, a), Math.max(start, a), [{ c: 'E', desc: true }]);
    for (let k = 2; k <= a; k++) e.set(k, 'C', 'PKG');
    r.rows = arr.length;
    return r;
  }
  // Sheet1.Tach_Dong_DIM  (macro chạy bằng Alt+F8)
  function tachDongDimCmd(wb) { const r = tachDongDim(wb); return msg(r, 'info', 'Success!'); }

  // ================================================================== Data ALSE (Sheet2)
  // Cleardata
  function clearAlse(wb) { wb.sheets.alse.clearCols('A', 'O'); wb.sheets.alse.fmt = []; wb.sheets.edit.clearAll(); return res(); }
  // convertdata
  function convertAlse(wb) {
    const r = res(); const s = wb.sheets.alse; const e = wb.sheets.edit; const compat = wb.settings.compat;
    const lr = s.lastRow('G');
    if (lr < 2 && !compat) return msg(r, 'error', 'Sheet Data ALSE chưa có dữ liệu (cột G - Hawb).');
    clearHawbData(wb); setHeader(wb);
    let out = 2, dropped = 0;
    for (let i = 2; i <= lr; i++) {
      if (!compat && wb.settings.dropTotalRows && str(s.get(i, 'G')).trim().toLowerCase() === 'total') { dropped++; continue; }
      e.set(out, 'A', s.get(i, 'G')); e.set(out, 'B', s.get(i, 'H')); e.set(out, 'C', 'PKG');
      e.set(out, 'E', s.get(i, 'J')); e.set(out, 'F', s.get(i, 'K')); e.set(out, 'G', s.get(i, 'L'));
      e.set(out, 'H', s.get(i, 'I'));
      out++;
    }
    if (!compat) {
      // dòng trống ở cuối (không có Hawb) thì bỏ
      for (let k = out - 1; k >= 2 && e.isBlank(k, 'A'); k--) e.rows[k - 1] = [];
      e.compact();
    }
    refreshLN(wb); resetFormat(wb);
    if (dropped) msg(r, 'info', 'Đã bỏ ' + dropped + ' dòng "Total".');
    return msg(r, 'info', 'Success!');
  }

  // ================================================================== Truy vấn DIM (Sheet10)
  function clearTruyVan(wb) { wb.sheets.truyvan.clearCols('A', 'N'); wb.sheets.truyvan.fmt = []; return res(); }
  // TruyVan_DIM_Convertdata
  function convertTruyVan(wb) {
    const r = res(); const s = wb.sheets.truyvan; const e = wb.sheets.edit;
    const lr = s.lastRow('B');
    if (lr < 3 && !wb.settings.compat) return msg(r, 'error', 'Sheet Truy vấn DIM chưa có dữ liệu (từ dòng 3, cột B).');
    clearHawbData(wb); setHeader(wb);
    for (let i = 3; i <= lr; i++) {
      const o = i - 1;
      e.set(o, 'A', s.get(i, 'B')); e.set(o, 'B', s.get(i, 'D')); e.set(o, 'C', 'PKG');
      e.set(o, 'E', s.get(i, 'F')); e.set(o, 'F', s.get(i, 'G')); e.set(o, 'G', s.get(i, 'H'));
      e.set(o, 'H', s.get(i, 'E'));
    }
    refreshLN(wb); resetFormat(wb);
    return msg(r, 'info', 'Success!');
  }

  // ================================================================== Dim Hawb (Sheet4)
  function clearDimHawb(wb) { wb.sheets.dimhawb.clearAll(); return res(); }
  // Convert_DimHawb
  function convertDimHawb(wb) {
    const r = res(); const s = wb.sheets.dimhawb; const e = wb.sheets.edit;
    const lr = s.lastRow('A');
    if (lr < 2 && !wb.settings.compat) return msg(r, 'error', 'Sheet Dim Hawb chưa có dữ liệu.');
    clearHawbData(wb); setHeader(wb);
    for (let i = 2; i <= lr; i++) {
      e.set(i, 'A', s.get(i, 'A')); e.set(i, 'B', s.get(i, 'B')); e.set(i, 'C', 'PKG');
      e.set(i, 'E', s.get(i, 'D')); e.set(i, 'F', s.get(i, 'E')); e.set(i, 'G', s.get(i, 'F'));
      e.set(i, 'H', s.get(i, 'C'));
    }
    refreshLN(wb); resetFormat(wb);
    return msg(r, 'info', 'Success!');
  }

  // ================================================================== Juniper project (Sheet11)
  function clearJuniper(wb) { wb.sheets.juniper.clearRows(2); return res(); }
  function tachSoPLT(v) {
    for (const n of [4, 3, 2, 1]) { const l = vbaLeft(v, n); if (vbaIsNumeric(l)) return l; }
    return '';
  }
  function tachPLT(v) {
    for (const n of [4, 3, 2, 1]) { if (vbaIsNumeric(vbaLeft(v, n))) return vbaMid(v, n + 1, 2); }
    return '';
  }
  function tachChieuDai(v) { const s = str(v); const p = s.indexOf('*'); return p > 0 ? s.substring(0, p) : (p === 0 ? '' : ''); }

  // File_Oracle_Convertdata
  function convertJuniper(wb) {
    const r = res(); const s = wb.sheets.juniper; const compat = wb.settings.compat;
    const lr = s.lastRow('L');
    if (lr < 2 && !compat) return msg(r, 'error', 'Sheet Juniper project chưa có dữ liệu (cột L - DIMS).');
    let checkDH = true;
    s.clearFmt(2, lr);
    for (let i = 2; i <= lr; i++) {
      if (compat) s.set(i, 'D', i);
      if (s.isBlank(i, 'A')) {
        for (let c = 1; c <= 6; c++) s.set(i, c, s.get(i - 1, c));
        s.set(i, 'K', s.get(i - 1, 'K'));
        s.set(i, 'N', s.get(i - 1, 'N'));
      }
      if (!compat) s.set(i, 'D', i);
      if (s.isBlank(i, 'G')) { s.setFmt(i, 'yellow'); checkDH = false; }
      if (s.isBlank(i, 'L')) s.set(i, 'L', s.get(i - 1, 'L'));
      s.set(i, 'I', toCell(tachSoPLT(s.get(i, 'G'))));
      s.set(i, 'J', toCell(tachPLT(s.get(i, 'G'))));
      s.set(i, 'M', toCell(tachChieuDai(s.get(i, 'L'))));
    }
    if (!checkDH) return msg(r, 'error', 'Data is empty, please split PCS, GW and check DIMS again');
    return msg(r, 'info', 'Success!');
  }

  // Sheet11.Tach_Dong_1_PCS
  function tachDong1PCS(wb) {
    const s = wb.sheets.juniper;
    const arr = []; let i = 2;
    while (!s.isBlank(i, 'K')) {
      const PCS = num(s.get(i, 'I')); const H = num(s.get(i, 'H'));
      for (let x = 1; x <= PCS; x++) {
        arr.push([
          s.get(i, 'A'), s.get(i, 'B'), s.get(i, 'C'), s.get(i, 'D'), s.get(i, 'E'), s.get(i, 'F'),
          toCell('1' + str(s.get(i, 'J'))), vbaRound(H / PCS, 2), 1,
          s.get(i, 'J'), s.get(i, 'K'), s.get(i, 'L'), s.get(i, 'M'), s.get(i, 'N')
        ]);
      }
      i++;
    }
    s.clearRows(2);
    arr.forEach((row, k) => s.setRowValues(k + 2, 'A', row));
    const a = arr.length + 1;
    if (a >= 2) {
      sortRows(s, 2, a, [{ c: 'C' }, { c: 'J', desc: true }, { c: 'H', desc: true }]);
      let k = 2; for (; k <= a - 1; k++) if (s.get(k, 'J') === 'CT') break;
      sortRows(s, k, a, [{ c: 'M', desc: true }]);
    }
    return arr.length;
  }

  // Sheet11.Tranfer_data  (nút "Transfer data")
  function transferJuniper(wb) {
    const r = res(); const compat = wb.settings.compat; const s = wb.sheets.juniper; const e = wb.sheets.edit;
    const n11 = tachDong1PCS(wb);
    if (!compat && n11 === 0) return msg(r, 'error', 'Sheet Juniper project không có dòng nào (cột K - Onhand trống hoặc PK = 0).');
    const t = tachDongDim(wb); r.messages.push(...t.messages);
    const lr11 = s.lastRow('K'); const lr1 = e.lastRow('A');
    const bad = [];
    for (let i = 2; i <= lr1; i++) if (num(e.get(i, 'H')) <= 0) bad.push(i);
    if (bad.length) {
      if (compat) bad.forEach(() => msg(r, 'error', 'GW =0 / GW <0, please check again'));
      else msg(r, 'error', 'GW =0 / GW <0, please check again (dòng ' + bad.join(', ') + ')');
    }
    if (lr11 !== lr1) return msg(r, 'error', "Count Hawb in 'Edit Dim' and 'File Oracle' not same (" + (lr1 - 1) + ' / ' + (lr11 - 1) + ')');
    if (!same(s.get(2, 'C'), e.get(2, 'A'), compat)) return msg(r, 'error', "Hawb in 'Edit Dim' and 'File Oracle' not same");
    if (!same(s.get(lr11, 'C'), e.get(lr1, 'A'), compat)) return msg(r, 'error', "Hawb in 'Edit Dim' and 'File Oracle' not same");
    for (let i = 2; i <= lr1; i++) { e.set(i, 'A', s.get(i, 'K')); e.set(i, 'J', s.get(i, 'D')); }
    sortRows(e, 2, lr1, [{ c: 'J' }]);
    e.clearCols('J');
    return msg(r, 'info', 'Success!');
  }

  // ================================================================== Oracle ALSE (Sheet12)
  function clearOracle(wb) { wb.sheets.oracle.clearRows(2); return res(); }
  // Oracle_Convertdata
  function convertOracle(wb) {
    const s = wb.sheets.oracle; const lr = s.lastRow('H');
    wb.sheets.edit.clearCols('J');
    for (let j = 2; j <= lr; j++) if (s.isBlank(j, 'C')) s.set(j, 'C', s.get(j - 1, 'C'));
    return res();
  }
  // Oracle_Tranferdata  (thay PO ở Edit DIM cột A bằng ONHAND)
  function transferOracle(wb) {
    const r = res(); const compat = wb.settings.compat; const s = wb.sheets.oracle; const e = wb.sheets.edit;
    convertOracle(wb);
    const lr1 = e.lastRow('A'); e.clearFmt(2, lr1);
    const lr12 = s.lastRow('H');
    let notFound = 0;
    for (let i = 2; i <= lr1; i++) {
      const po = e.get(i, 'A');
      if (!compat && str(po).trim() === '') continue;
      let found = false;
      for (let j = 2; j <= lr12; j++) {
        if (same(po, s.get(j, 'H'), compat)) { e.set(i, 'A', s.get(j, 'G')); found = true; break; }
      }
      if (!found) { e.setFmt(i, 'notfound'); e.set(i, 'J', 'Onhand not found'); notFound++; }
    }
    for (let i = 2; i <= lr1; i++) if (!e.isBlank(i, 'J')) { r.notFound = notFound; return msg(r, 'error', 'Error. Please check!' + (compat ? '' : ' (' + notFound + ' dòng không tìm thấy Onhand)')); }
    return msg(r, 'info', 'OK');
  }

  // ================================================================== Convert Onhand (Sheet5)
  function clearOnhand(wb) { wb.sheets.onhand.clearCols('A', 'B', 2); return res(); }
  function afterPasteOnhand(wb) { wb.sheets.onhand.clearCols('J', 'K', 2); return res(); }
  // convertonhand
  function convertOnhand(wb) {
    const s = wb.sheets.onhand; const compat = wb.settings.compat;
    s.clearCols('J', 'K', 2);
    const lr = s.lastRow('A'); let a = 2;
    for (let i = 2; i <= lr; i++) {
      const hawb = s.get(i, 'A'); const onh = str(s.get(i, 'B'));
      if (onh === '') continue;
      let parts = onh.split(',');
      if (!compat) parts = parts.map(p => p.trim()).filter(p => p !== '');
      for (const p of parts) { s.set(a, 'J', hawb); s.set(a, 'K', toCell(p)); a++; }
    }
    const r = msg(res(), 'info', 'Successfull');
    r.rows = a - 2;
    return r;
  }
  // FillOnhandToEditDIM  /  USA_FillOnhandToEditDIM
  function fillOnhand(wb, usa) {
    const e = wb.sheets.edit; const c = wb.sheets.onhand; const r = res();
    const dict = new Map();
    const lastC = c.lastRow('J');
    for (let i = 2; i <= lastC; i++) {
      const h = str(c.get(i, 'J')).trim();
      if (h.length > 0) { if (!dict.has(h)) dict.set(h, []); dict.get(h).push(c.get(i, 'K')); }
    }
    const lastE = e.lastRow('A'); const groups = [];
    let curKey = '', startR = 0;
    for (let i = 2; i <= lastE; i++) {
      const v = str(e.get(i, 'A')).trim();
      if (v === '') { if (startR > 0) { groups.push([startR, i - 1, curKey]); startR = 0; curKey = ''; } }
      else if (v !== curKey) { if (startR > 0) groups.push([startR, i - 1, curKey]); curKey = v; startR = i; }
    }
    if (startR > 0) groups.push([startR, lastE, curKey]);
    let changed = 0, insertedTotal = 0;
    for (let g = groups.length - 1; g >= 0; g--) {
      const [gs, ge, key] = groups[g];
      if (!dict.has(key)) continue;
      const onh = dict.get(key); const o = onh.length; const n = ge - gs + 1;
      changed++;
      const insertAfter = (from) => {
        const inserted = o - from;
        e.insertRows(ge + 1, inserted);
        for (let k = 1; k <= inserted; k++) {
          const t = ge + k;
          e.set(t, 'A', onh[from + k - 1]); e.set(t, 'B', 1); e.set(t, 'C', 'INCL');
          e.set(t, 'D', e.get(t - 1, 'D')); e.set(t, 'E', ''); e.set(t, 'F', ''); e.set(t, 'G', ''); e.set(t, 'H', 1);
        }
        e.set(ge, 'H', clean(num(e.get(ge, 'H')) - inserted));
        insertedTotal += inserted;
      };
      if (!usa) {
        if (o <= n) {
          for (let k = 1; k <= o; k++) e.set(gs + k - 1, 'A', onh[k - 1]);
          for (let k = o + 1; k <= n; k++) e.set(gs + k - 1, 'A', e.get(gs + k - 2, 'A'));
        } else {
          for (let k = 1; k <= n; k++) e.set(gs + k - 1, 'A', onh[k - 1]);
          insertAfter(n);
        }
      } else if (o >= 1) {
        for (let k = 1; k <= n; k++) e.set(gs + k - 1, 'A', onh[0]);
        if (o - 1 > 0) insertAfter(1);
      }
    }
    e.compact();
    r.groups = changed; r.inserted = insertedTotal;
    return msg(r, 'info', 'Hoàn tất. Đã thay ' + changed + ' HAWB, chèn thêm ' + insertedTotal + ' dòng.');
  }

  // ================================================================== Clipboard TSV
  function parseTSV(text) {
    if (text == null) return [];
    text = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const rows = []; let row = []; let field = ''; let i = 0; let inQ = false; let atStart = true;
    while (i < text.length) {
      const ch = text[i];
      if (inQ) {
        if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i += 2; continue; } inQ = false; i++; continue; }
        field += ch; i++; continue;
      }
      if (ch === '"' && atStart) { inQ = true; atStart = false; i++; continue; }
      if (ch === '\t') { row.push(field); field = ''; atStart = true; i++; continue; }
      if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; atStart = true; i++; continue; }
      field += ch; atStart = false; i++;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.map(r => r.map(fromPaste));
  }
  function toTSV(grid) {
    return grid.map(r => r.map(v => {
      const s = typeof v === 'number' ? fmtNum(v) : str(v);
      return /[\t\n"]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join('\t')).join('\r\n');
  }

  return {
    VERSION, Sheet, SHEETS, HEADERS, DEFAULT_SETTINGS, colIdx, colName,
    newWorkbook, wbToJSON, wbFromJSON, toCell, fromPaste, num, sortRows, ceilingSig, vbaRound, vbaIsNumeric,
    setHeader, clearHawbData, refreshLN, changeLN, resetFormat, totals,
    editData, insertColumn, mergeDim, buildCsv, tachDongDim, tachDongDimCmd,
    clearAlse, convertAlse, clearTruyVan, convertTruyVan, clearDimHawb, convertDimHawb,
    clearJuniper, convertJuniper, tachDong1PCS, transferJuniper, tachSoPLT, tachPLT, tachChieuDai,
    clearOracle, convertOracle, transferOracle,
    clearOnhand, afterPasteOnhand, convertOnhand, fillOnhand,
    parseTSV, toTSV
  };
});
