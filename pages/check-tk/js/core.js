/*
 * Lõi đối chiếu TKX-N: đọc tờ khai, trích xuất, chạy quy tắc.
 * Chạy được cả trong trình duyệt (window.CheckTK) và Node (require) để kiểm thử.
 * Logic chuyển từ VBA Module1 (LayDuLieu_TKX/TKN, LayDongHang_TKX/TKN),
 * Module2 (ConvertToUnsign, ConvertDot_Decema), Module7 (replacecode)
 * và công thức / định dạng có điều kiện của sheet "Check TKX-N".
 */
(function (root) {
  // SheetJS nạp trễ (chỉ cần khi đọc file tờ khai) để trang mở nhanh: lấy lúc gọi, không lấy lúc nạp file này
  const XL = () => root.XLSX || (typeof require !== 'undefined' ? require('xlsx') : null);
  /** "A" → 0, "AB" → 27 (không cần SheetJS) */
  const decodeCol = (c) => [...String(c).toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

  // ================= Tiện ích chuỗi / số =================
  const str = (v) => (v === undefined || v === null ? '' : String(v));
  const left = (s, n) => str(s).slice(0, n);
  const right = (s, n) => { s = str(s); return n >= s.length ? s : s.slice(s.length - n); };
  const mid = (s, start, n) => str(s).substr(start - 1, n); // 1-based như VBA
  const noSpace = (s) => str(s).replace(/\s+/g, '');

  /** Bỏ dấu tiếng Việt (thay ConvertToUnsign + sheet Source). */
  function unsign(s) {
    return str(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  }
  /** Chuẩn hóa để so sánh giống phép "=" của Excel: không phân biệt hoa thường, gộp khoảng trắng. */
  const norm = (s) => str(s).replace(/\s+/g, ' ').trim().toUpperCase();
  const normUnsign = (s) => norm(unsign(s));

  /** "1.234,56" -> 1234.56 (ConvertDot_Decema). Trả về null nếu rỗng / không phải số. */
  function parseVNNumber(v) {
    if (typeof v === 'number') return v;
    const s = str(v).trim();
    if (!s) return null;
    const n = Number(s.replace(/\./g, '').replace(',', '.').replace(/\s/g, ''));
    return Number.isFinite(n) ? n : null;
  }

  /** Làm sạch tên hàng (macro replacecode): bỏ phần "mã#&" ở đầu, bỏ "#", trim. */
  function cleanName(s) {
    s = str(s);
    const i = s.indexOf('#&');
    if (i >= 0) s = s.slice(i + 2);
    return s.replace(/#/g, '').replace(/^&+/, '').trim();
  }
  /** Chỉ giữ chữ và số (không dấu, viết hoa) để so địa chỉ không phụ thuộc dấu câu, khoảng trắng. */
  const alnum = (s) => unsign(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
  /** Tách từ: bỏ dấu, viết hoa, chỉ giữ chữ-số. */
  const words = (s) => unsign(cleanName(s)).toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
  /** Các từ trong tên TKX không xuất hiện trong tên TKN. */
  function missingWords(tkxName, tknName) {
    const have = new Set(words(tknName));
    return [...new Set(words(tkxName))].filter((w) => !have.has(w));
  }
  /** Tên hàng khớp khi mọi từ của mô tả TKX đều có trong tên TKN (TKN thường thêm tên NPL, mã hàng). */
  function nameMatch(tkxName, tknName) {
    return words(tkxName).length > 0 && missingWords(tkxName, tknName).length === 0;
  }
  /** Mã NPL = phần tên hàng trước "#&" (công thức cột AD). */
  function nplCode(s) {
    s = str(s);
    const i = s.indexOf('#&');
    const code = i >= 0 ? s.slice(0, i).trim() : '';
    return /[A-Za-z0-9]/.test(code) ? code : ''; // "." = không phải NPL
  }

  /** Tách "MÃ#&mô tả" thành { code, desc }. Mã "." hoặc rỗng = không có mã. */
  function splitCode(raw) {
    raw = str(raw);
    const i = raw.indexOf('#&');
    if (i < 0) return { code: '', desc: raw.trim() };
    const code = raw.slice(0, i).trim();
    if (code.length > 40) return { code: '', desc: raw.trim() }; // "#&" nằm giữa mô tả, không phải mã
    const desc = raw.slice(i + 2).replace(/^&+/, '').trim();
    return { code: /[A-Za-z0-9]/.test(code) ? code : '', desc };
  }

  // ================= Đọc ô =================
  function cellText(ws, addr) {
    if (!addr) return '';
    const c = ws[addr.toUpperCase()];
    if (!c || c.v === undefined || c.v === null) return '';
    if (c.t === 'n' && Number.isInteger(c.v) && Math.abs(c.v) >= 1e10) return String(c.v); // số TK dài
    return c.w !== undefined ? String(c.w) : String(c.v);
  }
  const colIdx = (col) => XL().utils.decode_col(col.toUpperCase());

  /** Tìm dòng đầu tiên (theo thứ tự dòng) có ô trong các cột chứa text. Trả về số dòng 0-based hoặc -1. */
  function findRow(ws, text, cols, fromRow) {
    const range = XL().utils.decode_range(ws['!ref'] || 'A1');
    const cs = cols.map(colIdx);
    const needle = norm(text);
    for (let r = fromRow || range.s.r; r <= range.e.r; r++) {
      for (const c of cs) {
        const cell = ws[XL().utils.encode_cell({ r, c })];
        if (cell && norm(cell.w !== undefined ? cell.w : cell.v).includes(needle)) return r;
      }
    }
    return -1;
  }
  const at = (ws, col, r0) => cellText(ws, col + (r0 + 1)); // r0: dòng 0-based

  // ================= Biến đổi trường (Select Case trong VBA) =================
  const TRANSFORMS = {
    text: (v) => str(v).trim(),
    left1: (v) => left(v, 1),
    left2: (v) => left(str(v).trim(), 2),
    left3: (v) => left(v, 3),
    left10: (v) => left(str(v).trim(), 10),
    right1: (v) => right(str(v).trim(), 1),
    num: (v) => parseVNNumber(v),
    ptvcTKN: (v) => mid(noSpace(v), 4, 1),
    soHDTKN: (v) => { const s = noSpace(v); return s.slice(2); },
    termTKN: (v) => mid(v, 5, 9).trim(),
    // "A - EXW - USD - " → EXW / USD ; "A - VND - " → VND
    incotermTKN: (v) => (str(v).split('-').map((x) => x.trim()).find((x) => /^[A-Z]{3}$/.test(x) && !/^(USD|EUR|JPY|CNY|KRW|VND|GBP|HKD|SGD|TWD|THB|AUD|CHF)$/.test(x)) || ''),
    currencyTKN: (v) => (str(v).split('-').map((x) => x.trim()).find((x) => /^(USD|EUR|JPY|CNY|KRW|VND|GBP|HKD|SGD|TWD|THB|AUD|CHF|CAD|MYR|INR|IDR|PHP)$/.test(x)) || ''),
    diaChiTKX: (v, ws) => [v, cellText(ws, 'R33'), cellText(ws, 'F34'), cellText(ws, 'R34')]
      .map((x) => str(x).trim()).filter(Boolean).join(' '),
  };

  // ================= Nhận diện loại tờ khai =================
  function detectType(ws) {
    // Nhận diện chặt: mã <IMP>/<EXP> ở C1, hoặc tiêu đề E2/F2 có cả "TỜ KHAI" và "NHẬP/XUẤT KHẨU"
    // (tránh nhầm invoice / packing list Excel có chữ "nhập khẩu" là tờ khai)
    const c1 = norm(cellText(ws, 'C1'));
    if (c1.includes('<EXP>')) return 'TKX';
    if (c1.includes('<IMP>')) return 'TKN';
    const title = norm(cellText(ws, 'E2')) + ' ' + norm(cellText(ws, 'F2'));
    if (!title.includes('TỜ KHAI')) return null;
    if (title.includes('XUẤT KHẨU')) return 'TKX';
    if (title.includes('NHẬP KHẨU')) return 'TKN';
    return null;
  }

  // ================= Trích xuất =================
  function extractHeader(ws, type, cfg) {
    const side = type === 'TKX' ? 'tkx' : 'tkn';
    const out = {};
    for (const f of cfg.header) {
      const src = f[side];
      let raw = '';
      if (src && typeof src === 'object' && src.findLabel) {
        const r = findRow(ws, src.findLabel, [src.inCol]);
        raw = r >= 0 ? at(ws, src.takeCol, r) : '';
      } else if (src) {
        raw = cellText(ws, src);
      } else {
        out[f.key] = null; // trường không có trên loại TK này
        continue;
      }
      const fn = TRANSFORMS[f[side + 'Fn'] || 'text'];
      out[f.key] = fn(raw, ws);
    }
    return out;
  }

  /** Dòng hàng TKX (LayDongHang_TKX) */
  function extractLinesTKX(ws, declared) {
    const lines = [];
    let from = 0;
    for (let j = 1; j <= 999; j++) {
      const tag = '<' + String(j).padStart(2, '0') + '>';
      const hit = findRow(ws, tag, ['C', 'D'], from);
      if (hit < 0) break;
      from = hit + 1;
      const r = hit + 2;
      const rawName = at(ws, 'F', r + 1);
      // TKX: tên hàng kết thúc bằng "#&<mã nước xuất xứ>" (có khi lặp 2 lần) → bỏ phần đuôi này
      const sp = splitCode(rawName.trim().replace(/(\s*#&\s*[A-Z]{2})+\s*$/, ''));
      lines.push({
        stt: j,
        hs: at(ws, 'F', r).trim(),
        rawName,
        code: sp.code,
        name: sp.desc,
        qty1: parseVNNumber(at(ws, 'Q', r + 4)),
        dvt1: noSpace(at(ws, 'Y', r + 4)),
        qty2: parseVNNumber(at(ws, 'Q', r + 5)),
        dvt2: noSpace(at(ws, 'Y', r + 5)),
        price: parseVNNumber(at(ws, 'R', r + 6)),
        value: parseVNNumber(at(ws, 'F', r + 6)),
        origin: right(rawName.trim(), 2),
        currency: noSpace(at(ws, 'W', r + 6)),
      });
      if (declared && j >= declared && j >= 999) break;
    }
    return lines;
  }

  /** Dòng hàng TKN (LayDongHang_TKN) */
  function extractLinesTKN(ws) {
    const lines = [];
    let from = 0;
    for (let j = 1; j <= 999; j++) {
      const tag = '<' + String(j).padStart(2, '0') + '>';
      const hit = findRow(ws, tag, ['C'], from);
      if (hit < 0) break;
      from = hit + 1;
      const r = hit + 1;
      const rawName = at(ws, 'G', r + 1);
      const sp = splitCode(rawName);
      lines.push({
        stt: j,
        hs: at(ws, 'G', r).trim(),
        rawName,
        code: sp.code,
        name: sp.desc,
        qty1: parseVNNumber(at(ws, 'V', r + 4)),
        dvt1: noSpace(at(ws, 'AE', r + 4)),
        qty2: parseVNNumber(at(ws, 'V', r + 5)),
        dvt2: noSpace(at(ws, 'AE', r + 5)),
        price: parseVNNumber(at(ws, 'V', r + 6)),
        value: parseVNNumber(at(ws, 'I', r + 6)),
        origin: at(ws, 'X', r + 11).trim(),
        currency: noSpace(at(ws, 'AC', r + 6)),
      });
    }
    return lines;
  }

  /** Đọc một workbook tờ khai (ArrayBuffer / Uint8Array) */
  function parseDeclaration(data, fileName, cfg) {
    cfg = cfg || root.CHECKTK_CONFIG;
    const wb = XL().read(data, { type: data instanceof ArrayBuffer ? 'array' : 'buffer', cellDates: false });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const type = detectType(ws);
    if (!type) throw new Error(`File "${fileName}" không nhận ra là tờ khai xuất hay nhập (ô C1 không có <EXP>/<IMP>).`);
    const header = extractHeader(ws, type, cfg);
    const declared = parseVNNumber(cellText(ws, cfg.lineCount[type === 'TKX' ? 'tkx' : 'tkn']));
    const lines = type === 'TKX' ? extractLinesTKX(ws, declared) : extractLinesTKN(ws);
    return { type, fileName, header, declared, lines };
  }

  // ================= Dữ liệu tham chiếu =================
  function parseReference(data, cfg) {
    cfg = cfg || root.CHECKTK_CONFIG;
    const wb = XL().read(data, { type: data instanceof ArrayBuffer ? 'array' : 'buffer' });
    const ref = { npl: {}, tracking: {}, nplCount: 0, trackingCount: 0 };
    const n = cfg.reference.npl;
    const wsN = wb.Sheets[n.sheet];
    if (wsN) {
      const range = XL().utils.decode_range(wsN['!ref']);
      for (let r = n.headerRow; r <= range.e.r; r++) {
        const code = at(wsN, n.code, r).trim();
        if (!code) continue;
        ref.npl[code.toUpperCase()] = { code, name: at(wsN, n.name, r).trim(), unit: at(wsN, n.unit, r).trim(), hs: at(wsN, n.hs, r).trim() };
        ref.nplCount++;
      }
    }
    const t = cfg.reference.tracking;
    const wsT = wb.Sheets[t.sheet];
    if (wsT) {
      const range = XL().utils.decode_range(wsT['!ref']);
      for (let r = 1; r <= range.e.r; r++) {
        const stk = at(wsT, t.stk, r).trim();
        if (!/^\d{11,12}$/.test(stk)) continue;
        ref.tracking[stk] = { expectedType: at(wsT, t.expectedType, r).trim(), impNo: at(wsT, t.impNo, r).trim() };
        ref.trackingCount++;
      }
    }
    return ref;
  }

  // ================= Google Sheet (gviz JSON) =================
  /** Đọc kết quả gviz (tqx=out:json, headers=0) thành mảng dòng, mỗi dòng là mảng chuỗi. Ngày → dd/mm/yyyy. */
  function parseGviz(text) {
    const j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    if (j.status === 'error') throw new Error((j.errors || []).map((e) => e.detailed_message || e.message).join('; ') || 'Google Sheet báo lỗi');
    const pad = (n) => String(n).padStart(2, '0');
    return (j.table.rows || []).map((row) => (row.c || []).map((c) => {
      if (!c || c.v === null || c.v === undefined) return '';
      const v = c.v;
      if (typeof v === 'string') {
        const m = /^Date\((\d+),(\d+),(\d+)/.exec(v);
        return m ? `${pad(m[3])}/${pad(+m[2] + 1)}/${m[1]}` : v.trim();
      }
      if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v);
      return String(v);
    }));
  }
  const headKey = (s) => unsign(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
  /** Tìm dòng tiêu đề và vị trí cột theo tên (cột kiểu ngày/số Google trả tiêu đề rỗng → dùng cột dự phòng). */
  function locateCols(rows, spec) {
    const need = Object.entries(spec.cols);
    let best = -1, bestHit = 0;
    for (let r = 0; r < Math.min(rows.length, 15); r++) {
      const keys = rows[r].map(headKey);
      const hit = need.filter(([, c]) => keys.includes(headKey(c.name))).length;
      if (hit > bestHit) { best = r; bestHit = hit; }
    }
    if (best < 0) throw new Error(`Không tìm thấy dòng tiêu đề (${need.map(([, c]) => c.name).join(', ')})`);
    const keys = rows[best].map(headKey), idx = {};
    for (const [k, c] of need) {
      const i = keys.indexOf(headKey(c.name));
      idx[k] = i >= 0 ? i : c.col ? decodeCol(c.col) : -1;
    }
    return { headerRow: best, idx };
  }
  const invKey = (s) => str(s).replace(/\s+/g, '').replace(/^0+/, '').toUpperCase();
  /** Dựng dữ liệu tham chiếu từ 3 sheet: { plan, mes, npl } (mảng dòng từ parseGviz). */
  function buildSheetRef(data, cfg) {
    cfg = cfg || root.CHECKTK_CONFIG;
    const S = cfg.sheets;
    const ref = { source: 'sheet', npl: {}, nplCount: 0, tracking: {}, trackingCount: 0, byInvoice: {}, mes: {}, mesCount: 0,
      imp: { byBill: {}, byInvoice: {}, count: 0 } };
    const val = (row, i) => (i >= 0 && row[i] !== undefined ? str(row[i]).trim() : '');
    if (data.npl) {
      const { headerRow, idx } = locateCols(data.npl, S.npl);
      for (const row of data.npl.slice(headerRow + 1)) {
        const code = val(row, idx.code);
        if (!code) continue;
        ref.npl[code.toUpperCase()] = { code, name: val(row, idx.name), unit: val(row, idx.unit), hs: val(row, idx.hs) };
        ref.nplCount++;
      }
    }
    if (data.mes) {
      const { headerRow, idx } = locateCols(data.mes, S.mes);
      for (const row of data.mes.slice(headerRow + 1)) {
        const mes = val(row, idx.mes);
        if (!mes) continue;
        ref.mes[mes.toUpperCase()] = { mes, npl: val(row, idx.npl), type: val(row, idx.type), name: val(row, idx.name) };
        ref.mesCount++;
      }
    }
    if (data.plan) {
      const { headerRow, idx } = locateCols(data.plan, S.plan);
      for (const row of data.plan.slice(headerRow + 1)) {
        const stk = val(row, idx.stk).replace(/\s+/g, '');
        const t = {
          stk, mst: val(row, idx.mst), tenNXK: val(row, idx.tenNXK), lhX: val(row, idx.lhX), ngayTKX: val(row, idx.ngayTKX),
          vatNo: val(row, idx.vatNo), vatDate: val(row, idx.vatDate), expectedType: val(row, idx.reqType),
          impNo: val(row, idx.impNo), note: val(row, idx.note),
        };
        if (!stk && !t.vatNo) continue;
        if (/^\d{11,12}$/.test(stk)) { ref.tracking[stk] = t; ref.trackingCount++; }
        if (t.vatNo) (ref.byInvoice[invKey(t.vatNo)] = ref.byInvoice[invKey(t.vatNo)] || []).push(t);
      }
    }
    if (data.planImp) {
      const { headerRow, idx } = locateCols(data.planImp, S.planImp);
      for (const row of data.planImp.slice(headerRow + 1)) {
        const t = {};
        for (const k of Object.keys(S.planImp.cols)) t[k] = val(row, idx[k]);
        if (!t.bill && !t.invoice) continue;
        if (t.bill) ref.imp.byBill[billKey(t.bill)] = t;
        if (t.invoice) ref.imp.byInvoice[invKey(t.invoice)] = t;
        ref.imp.count++;
      }
    }
    return ref;
  }
  const billKey = (s) => str(s).toUpperCase().replace(/[^A-Z0-9]/g, '');

  /** Tìm dòng kế hoạch nhập (Oversea): theo số vận đơn, rồi theo số hóa đơn. */
  function findImpPlan(ref, hn) {
    const imp = ref && ref.imp;
    if (!imp || !imp.count) return null;
    return imp.byBill[billKey(hn.vanDonFull)] || imp.byInvoice[invKey(hn.soHD)] || null;
  }

  /** Tìm dòng kế hoạch: theo số TKX, nếu chỉ có TKN thì theo số + ngày hóa đơn. */
  function findTrack(ref, hx, hn, hasX, hasN) {
    if (!ref || !ref.tracking) return null;
    if (hasX) { const t = ref.tracking[str(hx.stk).trim()]; if (t) return t; }
    if (hasN && ref.byInvoice) {
      const list = ref.byInvoice[invKey(hn.soHD)] || [];
      if (list.length === 1) return list[0];
      const d = str(hn.ngayHD).trim();
      return list.find((t) => t.vatDate === d) || list[0] || null;
    }
    return null;
  }

  /** Tìm code MES trong tên hàng (so với danh mục quy đổi). */
  function findMes(ref, ...texts) {
    if (!ref || !ref.mesCount) return null;
    for (const t of texts) {
      for (const tok of unsign(str(t)).toUpperCase().split(/[^A-Z0-9-]+/)) {
        const k = tok.replace(/^-+|-+$/g, '');
        if (k.length >= 5 && ref.mes[k]) return ref.mes[k];
      }
    }
    return null;
  }

  /** Tờ khai rỗng thay cho bên chưa mở (chế độ 1 file). */
  function emptyDecl(type, cfg) {
    const header = {};
    for (const f of cfg.header) header[f.key] = null;
    return { type, fileName: '', header, declared: null, lines: [], missing: true };
  }

  // ĐVT trên hóa đơn GTGT (tiếng Việt) → mã ĐVT trên tờ khai
  const UNIT = { CAI: 'PCE', CHIEC: 'PCE', PCS: 'PCE', PC: 'PCE', PCE: 'PCE', EA: 'PCE', UNIT: 'PCE', KG: 'KGM', KGS: 'KGM', KGM: 'KGM', KILOGAM: 'KGM',
    MET: 'MTR', M: 'MTR', MTR: 'MTR', CUON: 'ROL', ROLL: 'ROL', ROL: 'ROL', BO: 'SET', SET: 'SET', TAM: 'SHT', SHT: 'SHT', SHEET: 'SHT',
    HOP: 'BOX', BOX: 'BOX', THUNG: 'CT', CARTON: 'CT', CTN: 'CT', DOI: 'PR', PAIR: 'PR', LIT: 'LTR', LTR: 'LTR', GRAM: 'GRM', G: 'GRM', GRM: 'GRM' };
  const unitKey = (s) => { const k = unsign(str(s)).toUpperCase().replace(/[^A-Z]/g, ''); return UNIT[k] || k; };
  /** Tên hàng: các từ của bên ngắn nằm phần lớn (≥ 70%) trong bên dài (bỏ dấu, bỏ mã #&). */
  function nameLoose(a, b) {
    const w = (s) => words(str(s).replace(/^[^#]*#&/, '')).filter((x) => x.length > 1);
    const [p, q] = [w(a), w(b)];
    if (!p.length || !q.length) return true;
    const [s1, s2] = p.length <= q.length ? [p, new Set(q)] : [q, new Set(p)];
    return s1.filter((x) => s2.has(x)).length / s1.length >= 0.7;
  }
  const looseAddr = (a, b) => nameLoose(a, b);

  // ================= Quy tắc đối chiếu =================
  const eq = (a, b) => norm(a) === norm(b);
  const numEq = (a, b) => a !== null && b !== null && Math.abs(a - b) < 1e-6;
  const fmtNum = (n) => (n === null || n === undefined ? '' : n.toLocaleString('vi-VN', { maximumFractionDigits: 6 }));

  /**
   * Kết quả: { header: [{key,label,tkx,tkn,status,msgs[]}], lines: [...], npl: [...], general: [...], summary }
   * status: 'ok' | 'error' | 'warn' | 'info'
   */
  /**
   * opts.mode: 'domestic' (mặc định, TKX ↔ TKN đối ứng + sheet kế hoạch) | 'oversea' (chỉ TKN nhập từ nước ngoài:
   * thông tin DN, danh mục NVL, quy đổi code MES).
   */
  function compare(X, N, cfg, ref, opts) {
    cfg = cfg || root.CHECKTK_CONFIG;
    const E = cfg.expected;
    const oversea = !!(opts && opts.mode === 'oversea');
    if (oversea) X = null;
    const hasX = !!(X && !X.missing), hasN = !!(N && !N.missing);
    if (!hasX) X = emptyDecl('TKX', cfg);
    if (!hasN) N = emptyDecl('TKN', cfg);
    const both = hasX && hasN;
    const hx = X.header, hn = N.header;
    const rows = {};
    // msgs: thông báo chung của dòng; cell.tkx / cell.tkn: thông báo gắn ngay vào giá trị (ô tô đỏ/vàng)
    for (const f of cfg.header) rows[f.key] = { key: f.key, label: f.label, tkx: hx[f.key], tkn: hn[f.key], status: 'info', msgs: [], cell: { tkx: [], tkn: [] } };
    const err = (k, m) => { rows[k].status = 'error'; rows[k].msgs.push(m); };
    /** Đánh dấu một ô (side 'tkx' | 'tkn') kèm thông báo ngay tại giá trị. */
    const mark = (k, side, m, level) => {
      const r = rows[k];
      if (level === 'warn') { if (r.status !== 'error') r.status = 'warn'; } else r.status = 'error';
      r.cell[side].push({ level: level || 'error', msg: m });
    };
    const warn = (k, m) => { if (rows[k].status !== 'error') rows[k].status = 'warn'; rows[k].msgs.push(m); };
    const ok = (k) => { if (rows[k].status === 'info') rows[k].status = 'ok'; };
    const same = (k, numeric) => {
      const a = hx[k], b = hn[k];
      if (numeric ? numEq(a, b) : eq(a, b)) ok(k); else err(k, 'TKX và TKN khác nhau');
    };

    // 1. So TKX = TKN (công thức dòng 6) — chỉ khi có đủ 2 tờ khai
    if (both && !oversea) {
    ['ptvc', 'dvtKien', 'dvtTL', 'tenDDNhan', 'ddXep', 'tenDDXep', 'plHD', 'pttt', 'term', 'plGia'].forEach((k) => same(k));
    ['kien', 'trongLuong', 'tongTriGia'].forEach((k) => same(k, true));

    // 2. Tên NXK / NNK: so chéo, không dấu
    if (normUnsign(hn.tenNXK) === normUnsign(hx.tenNNK)) ok('tenNXK'); else err('tenNXK', 'Tên NNK trên TKN khác tên NNK trên TKX (đã bỏ dấu)');
    if (normUnsign(hn.tenNNK) === normUnsign(hx.tenNXK)) ok('tenNNK'); else err('tenNNK', 'Tên NXK trên TKN khác tên NXK trên TKX (đã bỏ dấu)');
    }

    // 3. Sheet kế hoạch: khác với tờ khai → đánh dấu đỏ ngay tại giá trị
    const track = oversea ? null : findTrack(ref, hx, hn, hasX, hasN);
    const planMissing = [];
    const KH = 'theo kế hoạch';
    const nameIn = (short, full) => { const w = words(short); const have = new Set(words(full)); return !w.length || w.every((x) => have.has(x)); };
    if (!oversea && ref && ref.trackingCount && !track && (hasX || hasN)) {
      warn('stk', hasX ? `Không tìm thấy số TKX ${str(hx.stk)} trong sheet kế hoạch` : `Không tìm thấy hóa đơn ${str(hn.soHD)} trong sheet kế hoạch`);
    }
    if (track) {
      // Sheet kế hoạch thiếu dữ liệu → báo không khớp tại ô + cảnh báo chưa nhập
      const missPlan = [];
      const need = (v, k, side, what) => { if (str(v).trim()) return; missPlan.push(what); mark(k, side, `Không khớp: sheet kế hoạch chưa nhập ${what}`); };
      if (hasN) { need(track.expectedType, 'loaiHinh', 'tkn', 'loại hình request'); need(track.vatNo, 'soHD', 'tkn', 'số HĐ'); need(track.vatDate, 'ngayHD', 'tkn', 'ngày HĐ'); }
      need(track.ngayTKX, 'ngayTK', hasX ? 'tkx' : 'tkn', 'ngày TK');
      if (missPlan.length) planMissing.push(`Chưa nhập dữ liệu trên sheet kế hoạch (dòng TKX ${track.stk || '?'}): ${missPlan.join(', ')}`);
      if (hasN) {
        if (track.expectedType) { if (eq(hn.loaiHinh, track.expectedType)) ok('loaiHinh'); else mark('loaiHinh', 'tkn', `Loại hình yêu cầu ${KH}: ${track.expectedType}`); }
        if (track.vatNo) { if (invKey(hn.soHD) === invKey(track.vatNo)) ok('soHD'); else mark('soHD', 'tkn', `Số HĐ ${KH}: ${track.vatNo}`); }
        if (track.vatDate) { if (str(hn.ngayHD).trim() === track.vatDate) ok('ngayHD'); else mark('ngayHD', 'tkn', `Ngày HĐ ${KH}: ${track.vatDate}`); }
        if (track.impNo && str(hn.stk).trim() && invKey(hn.stk) !== invKey(track.impNo)) mark('stk', 'tkn', `Số TKN ${KH}: ${track.impNo}`);
        if (track.tenNXK && !nameIn(track.tenNXK, hn.tenNNK)) mark('tenNNK', 'tkn', `Tên NXK ${KH}: ${track.tenNXK}`, 'warn');
      }
      if (hasX) {
        if (track.stk && str(hx.stk).trim() !== track.stk) mark('stk', 'tkx', `Số TKX ${KH}: ${track.stk}`);
        if (track.lhX && !eq(hx.loaiHinh, track.lhX)) mark('loaiHinh', 'tkx', `Loại hình TKX ${KH}: ${track.lhX}`);
        if (track.mst && str(hx.maNXK).trim() !== track.mst) mark('maNXK', 'tkx', `MST NXK ${KH}: ${track.mst}`);
        if (track.ngayTKX && left(str(hx.ngayTK).trim(), 10) !== track.ngayTKX) mark('ngayTK', 'tkx', `Ngày TKX ${KH}: ${track.ngayTKX}`);
        if (track.tenNXK && !nameIn(track.tenNXK, hx.tenNXK)) mark('tenNXK', 'tkx', `Tên NXK ${KH}: ${track.tenNXK}`, 'warn');
      }
    }

    // Giá trị bên TKX (lấy từ kế hoạch khi chưa mở TKX)
    const xStk = hasX ? str(hx.stk).trim() : track ? track.stk : '';
    const xLH = hasX ? hx.loaiHinh : track ? track.lhX : '';
    // số HĐ / ngày HĐ trên TKX phải được ghi vào ghi chú TKN (số/ngày HĐ của TKN theo sheet kế hoạch)
    const xNgayHD = hasX ? hx.ngayHD : '';
    const xSoHD = hasX ? str(hx.soHD).trim() : '';

    // 4. Ghi chú TKN chứa loại hình TKX, số TKX và ngày HĐ
    if (!oversea && hasN && (hasX || track)) {
      const note = norm(hn.ghiChu);
      const miss = [];
      if (xLH && !note.includes(norm(xLH))) miss.push('loại hình ' + xLH);
      if (xSoHD && !note.includes(norm(xSoHD)) && !norm(note).replace(/\s/g, '').includes(invKey(xSoHD))) miss.push('số HĐ ' + xSoHD);
      if (xNgayHD) {
        const d = str(xNgayHD).trim();
        const variants = [d, d.replace(/\//g, '-'), d.replace(/\//g, '.')];
        if (!variants.some((v) => note.includes(norm(v)))) miss.push('ngày HĐ ' + d);
      }
      if (miss.length) err('ghiChu', 'Ghi chú TKN thiếu ' + miss.join(', '));
      if (xStk && !note.includes(norm(xStk))) warn('ghiChu', 'Ghi chú TKN không có số TKX ' + xStk);
      if (!miss.length) ok('ghiChu');
    }

    // 5. QLNB
    if (!oversea && hasN && xStk) {
      const expN = E.qlnbTKN_prefix + left(xStk, 11);
      if (eq(hn.qlnb, expN)) ok('qlnb'); else err('qlnb', `QLNB TKN phải là ${expN}`);
    }
    if (hasX) {
      if (hx.ptvc === E.ptvc && !eq(hx.qlnb, E.qlnbTKX_PTVC9)) err('qlnb', `QLNB TKX phải là ${E.qlnbTKX_PTVC9} khi PTVC = ${E.ptvc}`);
      else if (!hasN) ok('qlnb');
    }

    // 6. Đích bảo thuế (để trống trong thông tin DN = chỉ so TKX với TKN)
    if (!both) {
      const [sd, h] = hasX ? ['TKX', hx] : ['TKN', hn];
      if (hasN && str(hn.dichBT).trim() === '') warn('dichBT', 'TKN chưa có đích bảo thuế (bản nháp)');
      else if (str(E.dichBT).trim() && !eq(h.dichBT, E.dichBT)) err('dichBT', `Đích bảo thuế ${sd} phải là ${E.dichBT}`);
      else ok('dichBT');
    } else if (!str(E.dichBT).trim()) {
      if (str(hn.dichBT).trim() === '') warn('dichBT', 'TKN chưa có đích bảo thuế (bản nháp)');
      else if (eq(hn.dichBT, hx.dichBT)) ok('dichBT'); else err('dichBT', 'TKX và TKN khác nhau');
    } else if (str(hn.dichBT).trim() === '') {
      if (!eq(hx.dichBT, E.dichBT)) err('dichBT', `Đích bảo thuế TKX phải là ${E.dichBT}`);
      else warn('dichBT', 'TKN chưa có đích bảo thuế (bản nháp)');
    } else if (eq(hn.dichBT, hx.dichBT) && eq(hn.dichBT, E.dichBT)) ok('dichBT');
    else err('dichBT', `Hai bên phải cùng là ${E.dichBT}`);

    // 7. Giá trị chuẩn cố định
    const fixed = (k, val, side) => {
      if (val === undefined || val === null || !str(val).trim()) return; // trường trống = không kiểm tra
      const v = side === 'tkx' ? hx[k] : hn[k];
      if (!eq(v, val)) mark(k, side, `Phải là "${val}"`);
    };
    [hasX && 'tkx', !oversea && hasN && 'tkn'].filter(Boolean).forEach((s) => {
      fixed('ptvc', E.ptvc, s); fixed('plHD', E.plHD, s); fixed('plGia', E.plGia, s);
      fixed('ddNhan', E.ddNhan, s); fixed('ddXep', E.ddXep, s); fixed('maNuoc', E.maNuoc, s);
    });
    if (hasX && !E.vanDonTKX.includes(str(hx.vanDon))) err('vanDon', `Vận đơn TKX phải bắt đầu bằng ${E.vanDonTKX.join(' hoặc ')}`);
    if (!oversea && hasN && !E.vanDonTKN.includes(str(hn.vanDon))) err('vanDon', `Vận đơn TKN phải bắt đầu bằng ${E.vanDonTKN.join(' hoặc ')}`);
    if (!oversea) ok('vanDon');
    if (hasN) {
    fixed('maNXK', E.maNNK_TKN, 'tkn');
    if (str(E.tenNNK_TKN).trim() && !eq(hn.tenNXK, E.tenNNK_TKN)) mark('tenNXK', 'tkn', `Phải là "${E.tenNNK_TKN}"`);
    if (!oversea) fixed('tenDDNhan', E.tenDDNhan_TKN, 'tkn');
    if (!oversea) { fixed('ddLK', E.ddLK_TKN, 'tkn'); fixed('tenDDLK', E.tenDDLK_TKN, 'tkn'); } // Oversea: lấy theo AN
    if (str(E.diaChi_TKN).trim() && alnum(hn.diaChi) !== alnum(E.diaChi_TKN)) mark('diaChi', 'tkn', 'Không đúng địa chỉ DN nhập khẩu');
    }
    if (hasX && ![E.diaChi_TKN, ...E.diaChiTKX].some((a) => a && alnum(a) === alnum(hx.diaChi))) warn('diaChi', 'Địa chỉ trên TKX không khớp danh sách địa chỉ Seojin (so bỏ dấu câu)');
    (oversea ? ['maNXK', 'diaChi'] : ['ddNhan', 'ddXep', 'maNuoc', 'maNXK', 'diaChi', 'ptvc', 'plHD', 'plGia']).forEach(ok);
    if (oversea && str(E.tenNNK_TKN).trim()) ok('tenNXK');

    // 8. Oversea: sheet kế hoạch nhập + chứng từ (invoice, packing, vận đơn, thông báo cước / debit)
    const docs = (opts && opts.docs) || [];
    const impPlan = oversea && hasN ? findImpPlan(ref, hn) : null;
    let ovs = null; // bảng đối chiếu theo cột chứng từ (tab Oversea)
    if (oversea && hasN) {
      const nameIn2 = (short, full) => { const w = words(short).filter((x) => !/^(CO|LTD|LIMITED|COMPANY|CORP|INC|THE)$/.test(x)); const have = new Set(words(full)); return !w.length || w.every((x) => have.has(x)); };
      const same = (a, b) => str(a).trim().toUpperCase() === str(b).trim().toUpperCase();
      const near = (a, b, tol) => a !== null && b !== null && a !== undefined && b !== undefined && Math.abs(a - b) <= tol;
      // check: so 1 trường TKN với giá trị chứng từ; lệch → tô đỏ (hoặc vàng) kèm tên chứng từ
      const checkVal = (k, val, src, eqFn, level) => {
        if (val === undefined || val === null || str(val).trim() === '') return;
        if (eqFn(hn[k], val)) ok(k);
        else mark(k, 'tkn', `${src}: ${typeof val === 'number' ? fmtNum(val) : val}`, level);
      };
      if (ref && ref.imp && ref.imp.count && !impPlan) warn('vanDonFull', `Không tìm thấy vận đơn ${str(hn.vanDonFull)} / hóa đơn ${str(hn.soHD)} trong sheet kế hoạch nhập`);
      // Bảng đối chiếu theo cột chứng từ: mỗi trường lấy giá trị từ từng loại chứng từ (không có thì để trống)
      const colOf = (d) => (d.kind === 'invoice' || d.kind === 'packing' ? 'invoice' : d.kind === 'bill' ? 'bill' : d.kind === 'freight' ? 'debit' : d.kind === 'an' ? 'an' : null);
      const num = (v) => (typeof v === 'number' ? v : null);
      const gw = (d) => (d.kind === 'bill' ? 0.001 : null); // vận đơn: trọng lượng phải đúng; chứng từ khác: lệch nhỏ chỉ cảnh báo
      const an2 = (s) => unsign(str(s)).toUpperCase().replace(/[^A-Z0-9]/g, '');
      const sameCode = (a, b) => an2(a) === an2(b);
      const isLocode = (s) => /^[A-Z]{2}[A-Z0-9]{3}$/.test(str(s).trim().toUpperCase());
      // tên địa điểm: các từ của bên ngắn hơn nằm trong bên dài hơn (bỏ dấu, bỏ CHINA/VIETNAM...)
      const looseName = (a, b) => {
        const w = (s) => words(unsign(str(s))).filter((x) => !/^(CHINA|CN|VIETNAM|VIET|NAM|VN|KOREA|PORT|AIRPORT|CITY|THE|OF)$/.test(x));
        const [p, q] = [w(a), w(b)]; if (!p.length || !q.length) return true;
        const [s1, s2] = p.length <= q.length ? [p, new Set(q)] : [q, new Set(p)];
        return s1.every((x) => s2.has(x)) || an2(a).includes(an2(b)) || an2(b).includes(an2(a));
      };
      // phương tiện: số chuyến bay / tên tàu nằm trong ô TKN (TKN thường thêm "/ngày")
      const vesselEq = (a, b) => { const [x, y] = [an2(a), an2(b)]; return !!x && !!y && (x.includes(y) || y.includes(x)); };
      // PTTT: điều kiện thanh toán trên invoice → mã trên TKN. T/T, TTR (kể cả trả chậm TT60...) đều khai KC
      const ptttCodes = (inv) => {
        const s = an2(inv);
        if (/^(TT|TTR|TELEGRAPHIC)/.test(s)) return ['KC'];
        if (/^(LC|LETTEROFCREDIT)/.test(s)) return ['LC'];
        if (/^DA/.test(s)) return ['DA']; if (/^DP/.test(s)) return ['DP']; if (/^CAD/.test(s)) return ['CAD'];
        if (/^(FOC|FREE|NOCOMMERCIAL|NCV)/.test(s)) return ['KHONGTT'];
        return [s];
      };
      const ptttEq = (a, b) => ptttCodes(b).includes(an2(a));
      // Mã PTVC theo cột Vận chuyển của kế hoạch nhập: 1 air/express, 2 FCL, 3 LCL, 4 truck, còn lại 5–8 (không được 9)
      const ptvcOf = (t) => {
        const s = str(t).trim().toUpperCase(); if (!s) return '';
        const c = /AIR|EXPRESS|COURIER/.test(s) ? '1' : /FCL/.test(s) ? '2' : /LCL/.test(s) ? '3' : /TRUCK|ROAD/.test(s) ? '4' : '5-8';
        return `${c} (${s})`;
      };
      const ptvcEq = (a, b) => { const c = str(b).split(' ')[0]; const v = str(a).trim(); return c === '5-8' ? /^[5-8]$/.test(v) : v === c; };
      const F = [
        { k: 'vanDonFull', label: 'Số vận đơn', eq: (a, b) => billKey(a) === billKey(b),
          doc: (d) => (['bill', 'freight', 'an'].includes(d.kind) ? d.bill : ''), plan: (p) => p.bill },
        { k: 'soHD', label: 'Số hóa đơn', eq: (a, b) => invKey(a) === invKey(b), doc: (d) => (d.kind === 'invoice' ? d.no : ''), plan: (p) => p.invoice },
        { k: 'ngayHD', label: 'Ngày hóa đơn', eq: same, doc: (d) => (d.kind === 'invoice' ? d.date : ''), plan: (p) => p.invDate },
        { k: 'incoterm', label: 'Điều kiện giá', eq: same, doc: (d) => (d.kind === 'invoice' ? d.term : ''), plan: (p) => p.term },
        { k: 'currency', label: 'Mã tiền hóa đơn', eq: same, doc: (d) => (d.kind === 'invoice' ? d.currency : '') },
        { k: 'tongTriGia', label: 'Tổng trị giá hóa đơn', eq: (a, b) => near(a, b, 0.011), doc: (d) => (d.kind === 'invoice' ? num(d.total) : null) },
        { k: 'kien', label: 'Số kiện', eq: (a, b) => near(a, b, 0), doc: (d) => num(d.kind === 'packing' ? d.cartons : ['bill', 'freight', 'an'].includes(d.kind) ? d.pieces : null) },
        { k: 'trongLuong', label: 'Trọng lượng gross (kg)', eq: (a, b, d) => near(a, b, gw(d) ?? Math.max(0.1, b * 0.02)),
          level: (d) => (d.kind === 'bill' ? 'error' : 'warn'), doc: (d) => num(['packing', 'bill', 'freight', 'an'].includes(d.kind) ? d.gross : null) },
        { k: 'ngayDen', label: 'Ngày hàng đến', eq: same, doc: (d) => (d.kind === 'an' ? d.eta : ''), plan: (p) => p.eta, planLevel: 'warn' },
        { k: 'freight', label: 'Phí vận chuyển', eq: (a, b) => near(a, b, 1), doc: (d) => (d.kind === 'freight' ? num(d.freight) : null) },
        { k: 'freightCur', label: 'Mã tiền phí vận chuyển', eq: same, doc: (d) => (d.kind === 'freight' ? d.currency : '') },
        { k: 'ptvc', label: 'Mã phương thức vận chuyển', eq: ptvcEq, plan: (p) => ptvcOf(p.transport),
          extra: (tv) => (str(tv).trim() === '9' ? 'Không được khai mã PTVC 9' : '') },
        { k: 'ddLK', label: 'Mã địa điểm lưu kho', eq: sameCode, doc: (d) => (d.kind === 'an' ? d.whCode : '') },
        { k: 'tenDDLK', label: 'Tên địa điểm lưu kho', eq: looseName, level: () => 'warn', doc: (d) => (d.kind === 'an' ? d.whName : '') },
        { k: 'ddXep', label: 'Mã địa điểm xếp hàng', eq: sameCode, doc: (d) => (['invoice', 'an'].includes(d.kind) && isLocode(d.pol) ? d.pol : '') },
        { k: 'tenDDXep', label: 'Tên địa điểm xếp hàng', eq: looseName, level: () => 'warn', doc: (d) => (['invoice', 'an'].includes(d.kind) && !isLocode(d.pol) ? d.pol : '') },
        { k: 'phuongTien', label: 'Phương tiện vận chuyển', eq: vesselEq, level: () => 'warn', doc: (d) => (['bill', 'an'].includes(d.kind) ? d.vessel : '') },
        { k: 'pttt', label: 'Phương thức thanh toán', eq: ptttEq, level: () => 'warn', doc: (d) => (d.kind === 'invoice' ? d.payment : '') },
        { k: 'loaiHinh', label: 'Loại hình', eq: same, plan: (p) => p.reqType },
        { k: 'tenNNK', label: 'Tên người xuất khẩu', eq: (a, b) => nameIn2(b, a), plan: (p) => p.tenNXK, planLevel: 'warn' },
      ];
      const COLS = [['invoice', 'Invoice / Packing'], ['bill', 'Bill'], ['debit', 'Debit / Cước'], ['an', 'AN'], ['plan', 'Kế hoạch nhập']];
      const filled = (v) => v !== undefined && v !== null && str(v).trim() !== '';
      ovs = { cols: COLS, rows: [] };
      for (const f of F) {
        const tv = hn[f.k];
        const row = { key: f.k, label: f.label, tkn: tv, cells: {}, compared: 0, status: 'none' };
        for (const [col, colLabel] of COLS) {
          const srcs = col === 'plan'
            ? (impPlan && f.plan ? [{ v: f.plan(impPlan), d: { kind: 'plan' }, level: f.planLevel }] : [])
            : docs.filter((d) => colOf(d) === col && f.doc).map((d) => ({ v: f.doc(d), d, level: f.level ? f.level(d) : 'error' }));
          const vals = srcs.filter((x) => filled(x.v));
          if (!vals.length) { row.cells[col] = { v: null, st: 'empty' }; continue; }
          let st = 'ok';
          if (filled(tv)) {
            for (const x of vals) {
              if (f.eq(tv, x.v, x.d)) continue;
              st = x.level === 'warn' && st !== 'error' ? 'warn' : 'error';
              mark(f.k, 'tkn', `${colLabel}: ${typeof x.v === 'number' ? fmtNum(x.v) : x.v}`, x.level === 'warn' ? 'warn' : 'error');
            }
            row.compared++;
          } else st = 'none';
          const shown = [...new Set(vals.map((x) => (typeof x.v === 'number' ? fmtNum(x.v) : str(x.v))))];
          row.cells[col] = { v: shown.join(' / '), raw: vals[0].v, st };
        }
        const sts = Object.values(row.cells).map((c) => c.st);
        const extra = f.extra && filled(tv) ? f.extra(tv) : '';
        if (extra) { mark(f.k, 'tkn', extra, 'error'); sts.push('error'); }
        row.status = !filled(tv) ? 'empty' : sts.includes('error') ? 'error' : sts.includes('warn') ? 'warn' : row.compared ? 'ok' : 'none';
        if (row.status === 'ok') ok(f.k);
        if (row.status === 'empty' && row.compared === 0 && sts.some((x) => x !== 'empty')) warn(f.k, 'TKN chưa có giá trị');
        ovs.rows.push(row);
      }
    }

    // ================= Dòng hàng =================
    const general = [];
    if (X.declared !== null && X.declared !== X.lines.length) general.push({ status: 'warn', msg: `TKX khai ${X.declared} dòng hàng nhưng file có ${X.lines.length} dòng chi tiết` });
    if (N.declared !== null && N.declared !== N.lines.length) general.push({ status: 'warn', msg: `TKN khai ${N.declared} dòng hàng nhưng file có ${N.lines.length} dòng chi tiết (bản nháp thường gặp, kiểm tra lại)` });
    if (both && X.lines.length !== N.lines.length) general.push({ status: 'error', msg: `Số dòng hàng khác nhau: TKX ${X.lines.length}, TKN ${N.lines.length}` });
    if (both && X.declared !== N.declared) general.push({ status: 'warn', msg: `Tổng số dòng hàng khai báo khác nhau: TKX ${X.declared}, TKN ${N.declared}` });

    const lineFields = [
      { k: 'code', label: 'Mã KB', info: true },
      { k: 'hs', label: 'HS code' },
      { k: 'name', label: 'Tên hàng', cmp: nameMatch, soft: true },
      { k: 'qty1', label: 'Lượng 1', num: true },
      { k: 'dvt1', label: 'ĐVT 1' },
      { k: 'qty2', label: 'Lượng 2', num: true },
      { k: 'dvt2', label: 'ĐVT 2' },
      { k: 'price', label: 'Đơn giá', num: true },
      { k: 'value', label: 'Trị giá', num: true },
      { k: 'origin', label: 'Xuất xứ' },
      { k: 'currency', label: 'Mã tiền' },
    ];
    const n = Math.max(X.lines.length, N.lines.length);
    const lines = [];
    let sumX = 0, sumN = 0;
    for (let i = 0; i < n; i++) {
      const a = X.lines[i] || null, b = N.lines[i] || null;
      const cells = {};
      for (const f of lineFields) {
        const va = a ? a[f.k] : undefined, vb = b ? b[f.k] : undefined;
        let good;
        if (f.info) good = true;
        else if (!both) good = true; // chỉ có 1 tờ khai: hiển thị giá trị, không so
        else if (!a || !b) good = false;
        else if (f.cmp) good = f.cmp(va, vb);
        else if (f.num) good = numEq(va, vb);
        else good = eq(va, vb);
        cells[f.k] = { tkx: va, tkn: vb, ok: good, soft: !!f.soft, info: !!f.info };
        if (f.num && va !== null && vb !== null && va !== undefined && vb !== undefined && !good) cells[f.k].diff = vb - va;
      }
      // Kiểm tra tính toán: Lượng 1 × Đơn giá ≈ Trị giá (sai số làm tròn 0,5% hoặc 1 đơn vị)
      const calc = {};
      for (const [side, l] of [['tkx', a], ['tkn', b]]) {
        if (!l || l.qty1 === null || l.price === null || l.value === null) continue;
        const v = l.qty1 * l.price;
        calc[side] = { value: v, ok: Math.abs(v - l.value) <= Math.max(1, Math.abs(l.value) * 0.005) };
      }
      const issues = [];
      for (const f of lineFields) {
        const c = cells[f.k];
        if (c.ok || f.info) continue;
        issues.push({ status: f.soft ? 'warn' : 'error', msg: f.label + (c.diff !== undefined ? ` lệch ${fmtNum(c.diff)}` : ' khác') });
      }
      for (const [side, c] of Object.entries(calc)) if (!c.ok) issues.push({ status: 'warn', msg: `${side.toUpperCase()}: Lượng 1 × Đơn giá = ${fmtNum(Math.round(c.value * 1e4) / 1e4)} ≠ Trị giá` });
      if (a && a.value !== null) sumX += a.value;
      if (b && b.value !== null) sumN += b.value;
      const vals = Object.values(cells);
      lines.push({ stt: i + 1, cells, calc, issues, ok: vals.every((c) => c.ok || c.soft), warn: issues.some((x) => x.status === 'warn') });
    }
    if (X.lines.length && hx.tongTriGia !== null && !numEq(Math.round(sumX * 1e4) / 1e4, hx.tongTriGia)) {
      general.push({ status: 'warn', msg: `Tổng trị giá các dòng TKX (${fmtNum(sumX)}) khác tổng trị giá phần đầu (${fmtNum(hx.tongTriGia)})` });
    }
    if (N.lines.length && hn.tongTriGia !== null && !numEq(Math.round(sumN * 1e4) / 1e4, hn.tongTriGia)) {
      general.push({ status: 'warn', msg: `Tổng trị giá các dòng TKN (${fmtNum(sumN)}) khác tổng trị giá phần đầu (${fmtNum(hn.tongTriGia)})` });
    }

    // ================= NPL (cột AD:AK) =================
    const npl = [];
    for (const b of N.lines) {
      const code = b.code;
      const item = { stt: b.stt, code, name: b.rawName, ref: null, checks: [], bad: {} };
      if (!code) { item.checks.push({ status: 'info', msg: 'Không có mã NPL (hàng không phải NPL)' }); npl.push(item); continue; }
      if (!ref || !ref.nplCount) { npl.push(item); continue; }
      const r = ref.npl[code.toUpperCase()];
      item.ref = r || null;
      if (!r) { item.checks.push({ status: 'error', msg: `Mã ${code} không có trong danh mục NPL` }); npl.push(item); continue; }
      if (!norm(b.name).includes(norm(r.name))) { item.checks.push({ status: 'warn', msg: `Tên hàng không chứa tên NPL chuẩn "${r.name}"` }); item.bad.name = { status: 'warn', v: r.name }; }
      if (str(r.hs).replace(/\D/g, '') !== str(b.hs).replace(/\D/g, '')) { item.checks.push({ status: 'error', msg: `HS theo NPL là ${r.hs}, TKN khai ${b.hs}` }); item.bad.hs = { status: 'error', v: r.hs }; }
      if (!eq(r.unit, b.dvt1)) { item.checks.push({ status: 'error', msg: `ĐVT theo NPL là ${r.unit}, TKN khai ${b.dvt1}` }); item.bad.dvt1 = { status: 'error', v: r.unit }; }
      npl.push(item);
    }

    for (const p of npl) {
      const l = lines[p.stt - 1];
      if (!l) continue;
      l.npl = p;
      for (const c of p.checks) if (c.status !== 'info') l.issues.push({ status: c.status, msg: 'NPL: ' + c.msg });
      if (p.checks.some((c) => c.status === 'error')) l.ok = false;
      if (p.checks.some((c) => c.status === 'warn')) l.warn = true;
    }
    // ================= Code MES → mã NPL, loại hình (sheet quy đổi) =================
    if (ref && ref.mesCount) {
      const lhN = hasN ? str(hn.loaiHinh).trim().toUpperCase() : '';
      lines.forEach((l, i) => {
        const a = X.lines[i], b = N.lines[i];
        const m = findMes(ref, b && b.rawName, a && a.rawName);
        l.mes = m;
        if (!m) return;
        const add = (st, msg) => { l.issues.push({ status: st, msg }); if (st === 'error') l.ok = false; else if (st === 'warn') l.warn = true; };
        if (b && m.npl && str(b.code).toUpperCase() !== m.npl.toUpperCase()) add('warn', `Kiểm tra lại: code MES ${m.mes} theo sheet quy đổi là mã NPL ${m.npl}, TKN khai ${b.code || '(trống)'}`);
        if (!b && m.npl && hasX) add('info', `Code MES ${m.mes} → mã NPL ${m.npl}`);
        const types = str(m.type).toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
        if (lhN && types.length && !types.includes(lhN)) add('warn', `Kiểm tra lại: code MES ${m.mes} theo sheet quy đổi dùng loại hình ${m.type}, TKN là ${lhN}`);
      });
    }

    // ================= Oversea: so từng dòng TKN với dòng invoice =================
    const inv = docs.find((d) => d.kind === 'invoice' && d.lines && d.lines.length);
    if (oversea && inv) {
      const usedInv = new Set();
      lines.forEach((l, i) => {
        const b = N.lines[i];
        if (!b) return;
        const nameU = unsign(str(b.rawName)).toUpperCase();
        let k = inv.lines.findIndex((x, j) => !usedInv.has(j) && x.pn && nameU.includes(unsign(x.pn).toUpperCase()));
        if (k < 0 && inv.lines[i] && !usedInv.has(i)) k = i;
        if (k < 0) { l.issues.push({ status: 'warn', msg: 'Không tìm thấy dòng tương ứng trên invoice' }); l.warn = true; return; }
        usedInv.add(k);
        const v = inv.lines[k];
        l.inv = v;
        const add = (st, msg) => { l.issues.push({ status: st, msg: 'Invoice: ' + msg }); if (st === 'error') l.ok = false; else l.warn = true; };
        const close = (a, x, tol) => a !== null && a !== undefined && Math.abs(a - x) <= tol;
        if (!close(b.qty1, v.qty, 1e-6) && !close(b.qty2, v.qty, 1e-6)) add('error', `số lượng ${fmtNum(v.qty)}, TKN ${fmtNum(b.qty1)}`);
        if (!close(b.price, v.price, Math.max(1e-6, v.price * 1e-4))) add('error', `đơn giá ${fmtNum(v.price)}, TKN ${fmtNum(b.price)}`);
        if (!close(b.value, v.amount, 0.011)) add('error', `trị giá ${fmtNum(v.amount)}, TKN ${fmtNum(b.value)}`);
        if (v.npl && str(b.code).toUpperCase() !== v.npl.toUpperCase()) add('warn', `mã NVL ${v.npl}, TKN khai ${b.code || '(trống)'}`);
        if (!l.mes && ref && ref.mesCount && v.pn) {
          const m = findMes(ref, v.pn);
          if (m) { l.mes = m; if (m.npl && str(b.code).toUpperCase() !== m.npl.toUpperCase()) { l.issues.push({ status: 'warn', msg: `Kiểm tra lại: code MES ${m.mes} theo sheet quy đổi là mã NPL ${m.npl}, TKN khai ${b.code || '(trống)'}` }); l.warn = true; } }
        }
      });
      if (inv.lines.length !== N.lines.length) general.push({ status: 'error', msg: `Invoice có ${inv.lines.length} dòng hàng, TKN có ${N.lines.length} dòng` });
    }

    // ================= Domestics: hóa đơn GTGT (PDF) =================
    for (const m of planMissing) general.push({ status: 'warn', msg: m });
    // nhiều hóa đơn: lấy hóa đơn trùng số HĐ trên TKN, không có thì hóa đơn đầu tiên
    const vats = !oversea ? docs.filter((d) => d.kind === 'vat') : [];
    const sameNo = (d) => d.no && hasN && str(hn.soHD).trim() && (invKey(d.no) === invKey(hn.soHD) || invKey(hn.soHD).endsWith(invKey(d.no)));
    const vat = vats.find(sameNo) || vats[0] || null;
    if (vats.length > 1) general.push({ status: vats.some(sameNo) ? 'info' : 'warn', msg: `Đã mở ${vats.length} hóa đơn, đối chiếu TKN với hóa đơn số ${vat.no || '?'}${vats.some(sameNo) ? ' (trùng số HĐ trên TKN)' : ' (không có hóa đơn nào trùng số HĐ trên TKN)'}` });
    if (vat) {
      const g = (st, msg) => general.push({ status: st, msg: 'Hóa đơn GTGT: ' + msg });
      const digitsOf = (s) => str(s).replace(/\D/g, '');
      const alnumU = (s) => unsign(str(s)).toUpperCase().replace(/[^A-Z0-9]/g, '');
      // người mua so với thông tin DN trong cài đặt
      if (str(E.maNNK_TKN).trim() && vat.buyerTax) { if (digitsOf(vat.buyerTax) !== digitsOf(E.maNNK_TKN)) g('error', `MST người mua ${vat.buyerTax}, cài đặt ${E.maNNK_TKN}`); }
      else if (!vat.buyerTax) g('warn', 'không đọc được MST người mua');
      if (str(E.tenNNK_TKN).trim() && vat.buyerName && alnumU(vat.buyerName).replace(/CONGTY|TNHH|COLTD|CO|LTD/g, '') !== alnumU(E.tenNNK_TKN).replace(/CONGTY|TNHH|COLTD|CO|LTD/g, '')) g('error', `tên người mua "${vat.buyerName}", cài đặt "${E.tenNNK_TKN}"`);
      if (str(E.diaChi_TKN).trim() && vat.buyerAddress && !looseAddr(vat.buyerAddress, E.diaChi_TKN)) g('warn', `địa chỉ người mua "${vat.buyerAddress}" khác cài đặt`);
      // thuế GTGT luôn 0%
      const rates = [vat.vatRate, ...(vat.lines || []).map((l) => l.vatRate)].filter((x) => x !== null && x !== undefined && str(x).trim() !== '');
      const badRate = rates.find((x) => !/^(0|0\s*%|0%|KCT|KKKNT|KHONG CHIU THUE)$/i.test(unsign(str(x)).trim()) && Number(str(x).replace(/[^\d.]/g, '')) !== 0);
      if (badRate !== undefined || (vat.vatAmount && vat.vatAmount > 0)) g('error', `có thuế GTGT (${badRate !== undefined ? 'thuế suất ' + badRate : ''}${vat.vatAmount ? ' tiền thuế ' + fmtNum(vat.vatAmount) : ''}); hóa đơn phải là VAT 0%`);
      // Cột HĐ của phần đầu: giá trị trên hóa đơn so với TKN (TKX khi trường đó thuộc người bán)
      const filled = (v) => v !== undefined && v !== null && str(v).trim() !== '';
      const bare = (s) => str(s).replace(/CÔNG TY|CONG TY|TNHH|CỔ PHẦN|CO\.?,?\s*LTD\.?/gi, '');
      const sellerEq = (a, b) => nameIn(bare(a), b) || nameIn(bare(b), a);
      const HD = [
        // [trường, giá trị HĐ, so với bên, hàm so, mức lệch, ghi chú phụ]
        ['soHD', vat.no, 'tkn', (a, b) => invKey(a) === invKey(b) || invKey(a).endsWith(invKey(b)), 'error'],
        ['ngayHD', vat.date, 'tkn', (a, b) => str(a).trim() === b, 'error'],
        ['maNXK', vat.buyerTax, 'tkn', (a, b) => digitsOf(a) === digitsOf(b), 'error'],
        ['tenNXK', vat.buyerName, 'tkn', (a, b) => alnumU(bare(a)) === alnumU(bare(b)) || sellerEq(a, b), 'error'],
        ['diaChi', vat.buyerAddress, 'tkn', (a, b) => looseAddr(a, b), 'warn'],
        ['tenNNK', vat.sellerName, 'tkn', sellerEq, 'warn'],
        ['tongTriGia', vat.total, 'tkn', (a, b) => a !== null && a !== undefined && Math.abs(a - b) <= 0.011, 'error'],
        ['term', vat.currency, 'tkn', (a, b) => unsign(str(a)).toUpperCase().includes(str(b).toUpperCase()), 'warn'],
      ];
      for (const [k, v, side, eqFn, level] of HD) {
        if (!rows[k] || !filled(v)) continue;
        const tv = side === 'tkn' ? hn[k] : hx[k];
        const has = side === 'tkn' ? hasN : hasX;
        const shown = typeof v === 'number' ? fmtNum(v) : str(v);
        if (!has || !filled(tv)) { rows[k].hd = { v: shown, st: 'none' }; continue; }
        const good = eqFn(tv, v);
        rows[k].hd = { v: shown, st: good ? 'ok' : level };
        if (!good) mark(k, side, `Hóa đơn: ${shown}`, level);
      }
      // người bán (MST, tên) so với TKX: ghi kèm dưới ô HĐ
      if (hasX && rows.maNXK && filled(vat.sellerTax)) {
        const good = digitsOf(hx.maNXK) === digitsOf(vat.sellerTax);
        rows.maNXK.hdSub = { v: 'Người bán: ' + vat.sellerTax, st: good ? 'ok' : 'error' };
        if (!good) mark('maNXK', 'tkx', `MST người bán trên hóa đơn: ${vat.sellerTax}`);
      }
      if (hasX && rows.tenNXK && filled(vat.sellerName)) {
        const good = sellerEq(hx.tenNXK, vat.sellerName);
        rows.tenNXK.hdSub = { v: 'Người bán: ' + vat.sellerName, st: good ? 'ok' : 'warn' };
        if (!good) mark('tenNXK', 'tkx', `Người bán trên hóa đơn: ${vat.sellerName}`, 'warn');
      }
      // dòng hàng: tên, số lượng, ĐVT, đơn giá, trị giá
      const vl = vat.lines || [];
      if (hasN && vl.length) {
        if (vl.length !== N.lines.length) g('error', `có ${vl.length} dòng hàng, TKN có ${N.lines.length} dòng`);
        lines.forEach((l, i) => {
          const b = N.lines[i], v = vl[i];
          if (!b || !v) return;
          l.vat = v;
          l.hd = {};
          const add = (st, msg) => { l.issues.push({ status: st, msg: 'HĐ: ' + msg }); if (st === 'error') l.ok = false; else l.warn = true; };
          const close = (a, x, tol) => a !== null && a !== undefined && x !== null && x !== undefined && Math.abs(a - x) <= tol;
          // [trường dòng TKN, giá trị HĐ, đúng?, mức lệch, thông báo]
          const LF = [
            ['name', v.desc, () => nameLoose(v.desc, b.name), 'warn', () => `tên hàng "${v.desc}"`],
            ['qty1', v.qty, () => close(b.qty1, v.qty, 1e-6), 'error', () => `số lượng ${fmtNum(v.qty)}, TKN ${fmtNum(b.qty1)}`],
            ['dvt1', v.unit, () => !b.dvt1 || unitKey(v.unit) === unitKey(b.dvt1), 'warn', () => `ĐVT ${v.unit}, TKN ${b.dvt1}`],
            ['price', v.price, () => close(b.price, v.price, Math.max(1e-6, v.price * 1e-4)), 'error', () => `đơn giá ${fmtNum(v.price)}, TKN ${fmtNum(b.price)}`],
            ['value', v.amount, () => close(b.value, v.amount, 0.011), 'error', () => `trị giá ${fmtNum(v.amount)}, TKN ${fmtNum(b.value)}`],
            ['currency', vat.currency, () => !b.currency || str(b.currency).trim().toUpperCase() === str(vat.currency).trim().toUpperCase(), 'warn', () => `mã tiền ${vat.currency}, TKN ${b.currency}`],
          ];
          for (const [k, hv, okFn, level, msg] of LF) {
            if (hv === null || hv === undefined || str(hv).trim() === '') continue;
            const good = okFn();
            l.hd[k] = { v: hv, st: good ? 'ok' : level };
            if (!good) add(level, msg());
          }
        });
      } else if (hasN && !vl.length) g('warn', 'không đọc được dòng hàng để đối chiếu');
    }

    const header = cfg.header.filter((f) => !f.only || f.only === (oversea ? 'oversea' : 'domestic')).map((f) => rows[f.key]);
    const count = (s) => header.filter((r) => r.status === s).length
      + general.filter((g) => g.status === s).length
      + (s === 'error' ? lines.filter((l) => !l.ok).length : 0);
    const vatInfo = vat ? { no: vat.no, date: vat.date, fileName: vat.fileName, label: vat.label } : null;
    return {
      vat: vatInfo,
      header, lines, lineFields, npl, general,
      summary: {
        errors: count('error'),
        warnings: count('warn') + lines.filter((l) => l.ok && l.warn).length,
        lineErrors: lines.filter((l) => !l.ok).length,
      },
      track, impPlan, docs, ovs, hasX, hasN, single: !both && !oversea, mode: oversea ? 'oversea' : 'domestic',
    };
  }

  const api = { unitKey, nameLoose, parseGviz, buildSheetRef, findMes, splitCode, missingWords, parseDeclaration, parseReference, compare, unsign, parseVNNumber, cleanName, nplCode, fmtNum, norm };
  root.CheckTK = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
