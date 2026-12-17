/*
 * Đọc chứng từ cho tab Import - Oversea: invoice / packing list (Excel), thông báo cước, debit note,
 * vận đơn (PDF có chữ). Hàm thuần: nhận lưới ô (mảng dòng) hoặc chữ trong PDF, trả về số liệu đã bóc.
 * Mỗi chứng từ: { kind, label, fileName, no, date, ... }; FIELDS[kind] = các trường hiển thị / sửa được.
 */
(function (root) {
  const str = (v) => (v === undefined || v === null ? '' : String(v));
  const up = (s) => str(s).toUpperCase();
  const pad = (n) => String(n).padStart(2, '0');
  const MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, SEPT: 9, OCT: 10, NOV: 11, DEC: 12 };
  const INCOTERMS = ['EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP', 'DAT', 'C&F', 'CNF'];
  const CURRENCIES = ['USD', 'EUR', 'JPY', 'CNY', 'RMB', 'KRW', 'VND', 'GBP', 'HKD', 'SGD', 'TWD', 'THB', 'AUD', 'CHF'];

  /** Ngày ở nhiều dạng → dd/mm/yyyy ('' nếu không nhận ra). */
  function toDate(v) {
    if (v instanceof Date && !isNaN(v)) return `${pad(v.getDate())}/${pad(v.getMonth() + 1)}/${v.getFullYear()}`;
    const s = str(v).trim().toUpperCase().replace(/\./g, '-').replace(/,/g, ' ');
    let m;
    const yy = (y) => (y.length === 2 ? 2000 + +y : +y);
    if ((m = /^(\d{1,2})[-/ ]([A-Z]{3,4})[-/ ](\d{2,4})$/.exec(s)) && MONTHS[m[2]]) return `${pad(m[1])}/${pad(MONTHS[m[2]])}/${yy(m[3])}`;
    if ((m = /^([A-Z]{3,4})[-/ ]+(\d{1,2})[-/ ]+(\d{2,4})$/.exec(s)) && MONTHS[m[1]]) return `${pad(m[2])}/${pad(MONTHS[m[1]])}/${yy(m[3])}`;
    if ((m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s))) return `${pad(m[3])}/${pad(m[2])}/${m[1]}`;
    if ((m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/.exec(s))) return `${pad(m[1])}/${pad(m[2])}/${yy(m[3])}`;
    if ((m = /^(\d{2})(\d{2})(\d{4})$/.exec(s))) return `${m[1]}/${m[2]}/${m[3]}`;
    return '';
  }
  /** Số kiểu quốc tế trên chứng từ ("1,183.950", " 1,500 ") hoặc số thật. */
  function toNum(v) {
    if (typeof v === 'number') return v;
    let s = str(v).trim().replace(/\s/g, '');
    if (!s || !/\d/.test(s)) return null;
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // kiểu VN
    else s = s.replace(/,/g, '');
    const n = Number(s.replace(/[^0-9.-]/g, ''));
    return Number.isFinite(n) && /^-?[\d.]+$/.test(s.replace(/[A-Za-z$]/g, '')) ? n : null;
  }

  // ================= Excel: invoice / packing list =================
  /** grid: mảng dòng, mỗi dòng mảng giá trị đã định dạng (sheet_to_json header:1, raw:false). */
  function findCell(grid, re, from) {
    for (let r = from || 0; r < grid.length; r++) for (let c = 0; c < (grid[r] || []).length; c++) if (re.test(str(grid[r][c]))) return { r, c };
    return null;
  }
  /** Số và ngày chứng từ: ô có nhãn "No & date of invoice/packing", giá trị ở 1–3 dòng dưới. */
  function noAndDate(grid, labelRe) {
    const at = findCell(grid, labelRe);
    if (!at) return { no: '', date: '' };
    for (let r = at.r; r <= at.r + 3 && r < grid.length; r++) {
      const cells = (grid[r] || []).map(str).map((x) => x.trim()).filter((x, i) => x && i >= at.c && !labelRe.test(x));
      if (!cells.length) continue;
      const date = cells.map(toDate).find(Boolean) || '';
      const no = cells.find((x) => !toDate(x) && /[A-Z0-9]/i.test(x) && !/^(NO|DATE)\b/i.test(x)) || '';
      if (no) return { no, date };
    }
    return { no: '', date: '' };
  }
  const isHS = (s) => /^\d{8,10}$/.test(str(s).replace(/\./g, '').trim());
  const nplLike = (s) => /^[A-Z]{2,4}\d{1,5}$/.test(up(s).trim());

  function parseInvoiceGrid(grid) {
    const doc = { kind: 'invoice', label: 'Commercial invoice', lines: [] };
    Object.assign(doc, noAndDate(grid, /NO\.?\s*&\s*DATE\s*OF\s*INVOICE|INVOICE\s*NO/i));
    for (const row of grid) for (const c of row || []) {
      const t = up(c).trim();
      if (!doc.term && INCOTERMS.includes(t)) doc.term = t;
      const m = /\((USD|EUR|JPY|CNY|RMB|KRW|VND|GBP|HKD|SGD)\)/.exec(t);
      if (!doc.currency && m) doc.currency = m[1] === 'RMB' ? 'CNY' : m[1];
    }
    // Cảng xếp hàng: ô ngay dưới nhãn "Port of loading"; PTTT: ô dưới/bên phải nhãn "Payment", hoặc ô dạng T/T, TT60, L/C...
    const below = (re) => { const at = findCell(grid, re); if (!at) return ''; for (let r = at.r + 1; r <= at.r + 2 && r < grid.length; r++) { const v = str((grid[r] || [])[at.c]).trim(); if (v) return v; } const right = str((grid[at.r] || [])[at.c + 1]).trim(); return right; };
    doc.pol = below(/PORT\s*OF\s*LOADING|LOADING\s*PORT|^\s*\d*[,.]?\s*FROM\s*$/i);
    doc.payment = below(/TERMS?\s*OF\s*PAYMENT|PAYMENT\s*TERMS?|^\s*PAYMENT\s*:?\s*$/i);
    if (!doc.payment) for (const row of grid) for (const c of row || []) { const t = str(c).trim(); if (!doc.payment && /^(T\/?T|TTR|L\/?C|D\/?A|D\/?P|CAD|FOC)\s*\d{0,3}(\s*DAYS?)?$/i.test(t)) doc.payment = t; }
    const head = findCell(grid, /^\s*Q'?\s*TY\s*$|QUANTITY/i, 0);
    const pnHead = findCell(grid, /^\s*(P\/N|PART\s*NO|ITEM\s*CODE|MODEL)\s*$/i, head ? Math.max(0, head.r - 5) : 0);
    let r = head ? head.r + 1 : 0;
    for (; r < grid.length; r++) {
      const row = (grid[r] || []).map(str).map((x) => x.trim());
      if (row.some((x) => /^TOTAL\b/i.test(x))) {
        const nums = row.map(toNum).filter((n) => n !== null);
        if (nums.length) { doc.totalQty = nums[0]; doc.total = nums[nums.length - 1]; }
        break;
      }
      const cells = row.map((x, c) => ({ x, c })).filter((o) => o.x);
      if (cells.length < 3) continue;
      const nums = cells.filter((o) => toNum(o.x) !== null && !isHS(o.x)).map((o) => ({ ...o, n: toNum(o.x) }));
      // bộ ba lượng × đơn giá ≈ trị giá
      let trip = null;
      for (let i = 0; i < nums.length && !trip; i++) for (let j = i + 1; j < nums.length && !trip; j++) for (let k = j + 1; k < nums.length && !trip; k++) {
        const [a, b, c] = [nums[i].n, nums[j].n, nums[k].n];
        if (c > 0 && Math.abs(a * b - c) <= Math.max(0.011, c * 0.002)) trip = [nums[i], nums[j], nums[k]];
      }
      if (!trip) continue;
      const used = new Set(trip.map((o) => o.c));
      const text = cells.filter((o) => !used.has(o.c) && toNum(o.x) === null);
      const pn = pnHead ? str(row[pnHead.c]).trim() : (text.find((o) => /^[A-Z0-9][A-Z0-9_./-]{5,}$/i.test(o.x) && !nplLike(o.x)) || {}).x || '';
      doc.lines.push({
        stt: doc.lines.length + 1,
        hs: (cells.find((o) => isHS(o.x)) || {}).x || '',
        pn,
        npl: (cells.find((o) => nplLike(o.x)) || {}).x || '',
        desc: text.filter((o) => o.x !== pn && !nplLike(o.x)).sort((a, b) => b.x.length - a.x.length).map((o) => o.x)[0] || '',
        qty: trip[0].n, price: trip[1].n, amount: trip[2].n,
      });
    }
    if (doc.total === undefined && doc.lines.length) doc.total = Math.round(doc.lines.reduce((t, l) => t + l.amount, 0) * 1e4) / 1e4;
    return doc;
  }

  function parsePackingGrid(grid) {
    const doc = { kind: 'packing', label: 'Packing list' };
    Object.assign(doc, noAndDate(grid, /NO\.?\s*&\s*DATE\s*OF\s*PACKING|PACKING\s*(LIST)?\s*NO/i));
    const g = findCell(grid, /GROSS\s*W/i), n = findCell(grid, /NET\s*W/i), ctn = findCell(grid, /Q'?TY\s*\/?\s*CARTON|CARTON\s*Q'?TY|QUANTITY\s*\/\s*CARTON|NO\.?\s*OF\s*(CTNS|CARTONS|PKGS)/i);
    const tot = findCell(grid, /^\s*TOTAL\b/i, g ? g.r + 1 : 0);
    if (tot) {
      const pick = (col) => { for (let r = tot.r; r <= tot.r + 2 && r < grid.length; r++) { const v = toNum((grid[r] || [])[col]); if (v !== null) return v; } return null; };
      if (g) doc.gross = pick(g.c);
      if (n) doc.net = pick(n.c);
      if (ctn) {
        // có thể có nhiều cột nhắc tới carton (số thùng, số lượng/thùng): lấy cột đầu tiên có số ở dòng tổng
        const re = /CARTON|CTNS|PKGS/i;
        for (let c = 0; c < (grid[ctn.r] || []).length && doc.cartons == null; c++) if (re.test(str(grid[ctn.r][c]))) doc.cartons = pick(c);
      }
    }
    return doc;
  }

  /** Nhận diện & đọc 1 workbook chứng từ (không phải tờ khai). Trả về mảng chứng từ (invoice, packing...). */
  function parseDocWorkbook(wb, XLSX, fileName) {
    const out = [];
    for (const name of wb.SheetNames) {
      const grid = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: '', blankrows: true });
      const all = up(grid.slice(0, 15).map((r) => r.join(' ')).join(' '));
      let doc = null;
      // tiêu đề nào xuất hiện trước thì là loại đó (invoice có thể nhắc "packing", packing có thể nhắc "invoice no")
      const sn = up(name);
      const pi = all.search(/PACKING\s*LIST|\bP\/L\b/), ii = all.search(/COMMERCIAL\s+INVOICE|PROFORMA\s+INVOICE|\bINVOICE\b/);
      const isPack = /PACK|^PL\b/.test(sn) || (pi >= 0 && (ii < 0 || pi < ii || !/COMMERCIAL\s+INVOICE|PROFORMA\s+INVOICE/.test(all)));
      const isInv = !isPack && (/INV/.test(sn) || ii >= 0);
      if (isInv) doc = parseInvoiceGrid(grid);
      else if (isPack) doc = parsePackingGrid(grid);
      if (doc) { doc.fileName = fileName + (wb.SheetNames.length > 1 ? ` › ${name}` : ''); out.push(doc); }
    }
    return out;
  }

  // ================= PDF có chữ =================
  const digits = (s) => str(s).replace(/\D/g, '');
  /** text: chữ trong PDF (các dòng nối bằng \n). */
  function parsePdfText(text, fileName) {
    const t = str(text);
    const T = up(t);
    const get = (re) => { const m = re.exec(t); return m ? m[1].trim() : ''; };
    let doc;
    if (/HÓA ĐƠN GIÁ TRỊ GIA TĂNG|HOÁ ĐƠN GIÁ TRỊ GIA TĂNG|VAT INVOICE|HÓA ĐƠN GTGT|HÓA ĐƠN ĐIỆN TỬ|HÓA ĐƠN BÁN HÀNG|HOÁ ĐƠN BÁN HÀNG/.test(T)) {
      // hóa đơn GTGT có chữ: chỉ đọc phần đầu (dòng hàng cần Gemini)
      doc = { kind: 'vat', label: 'Hóa đơn GTGT', lines: [], note: 'Đọc chữ trong PDF: chỉ lấy phần đầu, chưa có dòng hàng (cần key Gemini)' };
      doc.no = get(/Số\s*(?:\(No\.?\))?\s*[:]\s*(\d{1,8})/i);
      const dm = /Ngày\s*(?:\(Date\))?\s*(\d{1,2})\s*tháng\s*(?:\(month\))?\s*(\d{1,2})\s*năm\s*(?:\(year\))?\s*(\d{4})/i.exec(t);
      if (dm) doc.date = `${pad(dm[1])}/${pad(dm[2])}/${dm[3]}`;
      const taxes = [...t.matchAll(/Mã\s*số\s*thuế[^:\n]*[:]\s*([\d -]{10,16})/gi)].map((m) => m[1].replace(/\D/g, ''));
      doc.sellerTax = taxes[0] || ''; doc.buyerTax = taxes[1] || '';
      doc.buyerName = get(/(?:Tên\s*đơn\s*vị|Đơn\s*vị\s*mua\s*hàng|Tên\s*người\s*mua)[^:\n]*[:]\s*([^\n]+)/i);
      doc.buyerAddress = (/Địa\s*chỉ[^:\n]*[:]\s*([^\n]+)[\s\S]*?Địa\s*chỉ[^:\n]*[:]\s*([^\n]+)/i.exec(t) || [])[2] || '';
      const vr = /Thuế\s*suất\s*(?:GTGT)?[^:\n]*[:]\s*([^\n]{1,12})/i.exec(t); doc.vatRate = vr ? vr[1].trim() : '';
      doc.vatAmount = toNum(get(/Tiền\s*thuế\s*GTGT[^:\n]*[:]\s*([\d.,]+)/i));
    } else if (/CHARGES NOTIFICATION|DEBIT NOTE|WEIGHT CHARGE|FREIGHT CHARGE|THÔNG BÁO CƯỚC/.test(T)) {
      doc = { kind: 'freight', label: /CHARGES NOTIFICATION|THÔNG BÁO CƯỚC/.test(T) ? 'Thông báo cước' : /DEBIT NOTE/.test(T) ? 'Debit note' : 'Thông báo cước' };
      doc.bill = digits(get(/(?:AWB|Waybill|B\/L|Bill)\s*(?:No\.?)?\s*[:#]?\s*([\d -]{8,16})/i));
      doc.pieces = toNum(get(/(?:No\.?\s*of\s*pieces|Pieces|Packages?)\s*[:]?\s*([\d.,]+)/i));
      doc.gross = toNum(get(/Gross\s*Weight\s*[:]?\s*([\d.,]+)/i));
      const sub = /Sub\s*Total\s*[:]?\s*([A-Z]{3})?\s*([\d.,]+)/i.exec(t);
      const total = /\bTotal\s*(?:Amount)?\s*[:]?\s*([A-Z]{3})?\s*([\d.,]+)/i.exec(t.replace(/Sub\s*Total/ig, ''));
      const vat = /\bVAT\s+([A-Z]{3})?\s*([\d.,]+)/i.exec(t);
      if (sub) { doc.freight = toNum(sub[2]); doc.currency = (sub[1] || '').toUpperCase(); }
      else if (total) { doc.freight = toNum(total[2]); doc.currency = (total[1] || '').toUpperCase(); }
      if (vat) doc.vat = toNum(vat[2]);
      if (!doc.currency) doc.currency = (CURRENCIES.find((c) => new RegExp('\\b' + c + '\\b').test(T)) || '');
      doc.shipper = get(/Shipper\s*[:]?\s*([^\n]+)/i);
    } else if (/ARRIVAL NOTICE|GIẤY BÁO HÀNG ĐẾN|NOTICE OF ARRIVAL/.test(T)) {
      doc = { kind: 'an', label: 'Arrival notice' };
      doc.bill = get(/(?:B\/L|HBL|MBL|AWB|Bill)\s*(?:No\.?)?\s*[:#]?\s*([A-Z0-9-]{6,})/i);
      doc.pieces = toNum(get(/(?:No\.?\s*of\s*(?:pieces|packages|pkgs)|Packages?|Pieces|Quantity)\s*[:]?\s*([\d.,]+)/i));
      doc.gross = toNum(get(/Gross\s*Weight\s*[:]?\s*([\d.,]+)/i));
      doc.eta = toDate(get(/(?:ETA|Arrival\s*date|Ngày\s*đến)\s*[:]?\s*([0-9A-Za-z/ -]{6,12})/i));
      doc.whCode = get(/(?:Mã\s*kho|Warehouse\s*code|Mã\s*địa\s*điểm\s*lưu\s*kho)\s*[:]?\s*([A-Z0-9]{5,10})/i);
      doc.whName = get(/(?:Kho\s*hàng|Warehouse|Địa\s*điểm\s*lưu\s*kho|Place\s*of\s*delivery)\s*[:]?\s*([^\n]{3,60})/i);
      doc.pol = get(/(?:Port\s*of\s*loading|POL|Cảng\s*xếp\s*hàng|Airport\s*of\s*departure)\s*[:]?\s*([^\n]{3,40})/i);
      doc.vessel = get(/(?:Vessel|Flight|Voyage|Tên\s*tàu|Chuyến\s*bay)[^:\n]{0,15}[:]\s*([^\n]{2,40})/i);
    } else if (/WAYBILL|AIR WAYBILL|BILL OF LADING/.test(T)) {
      doc = { kind: 'bill', label: 'Vận đơn' };
      doc.bill = digits(get(/WAYBILL\s*(?:No\.?)?\s*([\d ]{10,14})/i)) || get(/B\/L\s*No\.?\s*[:]?\s*([A-Z0-9-]{6,})/i);
      doc.pieces = toNum(get(/Pieces\s*[:]?\s*(\d+)/i));
      doc.gross = toNum(get(/([\d.,]+)\s*kg/i));
      doc.pol = get(/(?:Port\s*of\s*loading|Airport\s*of\s*departure)\s*[:]?\s*([^\n]{3,40})/i);
      doc.vessel = get(/(?:Vessel|Flight)[^:\n]{0,15}[:]\s*([^\n]{2,40})/i);
    } else if (/COMMERCIAL INVOICE|PROFORMA INVOICE|\bINVOICE\b/.test(T)) {
      doc = { kind: 'invoice', label: 'Commercial invoice (PDF)', lines: [], note: 'Chỉ đọc được số HĐ và điều kiện giá' };
      doc.no = get(/INVOICE\s*(?:No\.?)?\s*[:#]?\s*([A-Z0-9][A-Z0-9-/]{4,})/i);
      doc.term = INCOTERMS.find((c) => new RegExp('\\b' + c.replace('&', '\\&') + '\\b').test(T)) || '';
    } else {
      doc = { kind: 'unknown', label: 'Không nhận ra', note: 'PDF có chữ nhưng không nhận ra loại chứng từ' };
    }
    doc.fileName = fileName;
    return doc;
  }

  /** Trường hiển thị và sửa được theo loại chứng từ: [nhãn, khóa, là số?] */
  const FIELDS = {
    invoice: [['Số', 'no'], ['Ngày', 'date'], ['Điều kiện giá', 'term'], ['Mã tiền', 'currency'], ['Tổng trị giá', 'total', 1], ['Cảng xếp hàng', 'pol'], ['Thanh toán', 'payment']],
    packing: [['Số', 'no'], ['Ngày', 'date'], ['Số kiện', 'cartons', 1], ['Net (kg)', 'net', 1], ['Gross (kg)', 'gross', 1]],
    freight: [['Số vận đơn', 'bill'], ['Số kiện', 'pieces', 1], ['Gross (kg)', 'gross', 1], ['Cước chưa VAT', 'freight', 1], ['Mã tiền', 'currency']],
    an: [['Số vận đơn', 'bill'], ['Số kiện', 'pieces', 1], ['Gross (kg)', 'gross', 1], ['Ngày đến', 'eta'], ['Mã kho', 'whCode'], ['Tên kho', 'whName'], ['Cảng xếp hàng', 'pol'], ['Phương tiện', 'vessel']],
    vat: [['Số', 'no'], ['Ngày', 'date'], ['MST người mua', 'buyerTax'], ['Tên người mua', 'buyerName'], ['Người bán', 'sellerName'],
      ['Thuế suất', 'vatRate'], ['Tiền thuế', 'vatAmount', 1], ['Cộng tiền hàng', 'total', 1], ['Mã tiền', 'currency']],
    bill: [['Số vận đơn', 'bill'], ['Số kiện', 'pieces', 1], ['Gross (kg)', 'gross', 1], ['Cảng xếp hàng', 'pol'], ['Phương tiện', 'vessel']],
  };

  /** Chuẩn hóa kết quả Gemini (JSON) thành chứng từ. */
  function fromAI(j, fileName) {
    const kind = ['invoice', 'packing', 'freight', 'an', 'bill', 'vat'].includes(j.kind) ? j.kind : 'unknown';
    const L = { vat: 'Hóa đơn GTGT', invoice: 'Commercial invoice', packing: 'Packing list', freight: 'Thông báo cước / Debit', an: 'Arrival notice', bill: 'Vận đơn', unknown: 'Không nhận ra' };
    const n = (v) => (v === undefined || v === null || v === '' ? null : toNum(v));
    const doc = {
      kind, label: L[kind] + ' (Gemini)', fileName, ai: true,
      no: str(j.invoiceNo || j.no || '').trim(), date: toDate(j.invoiceDate || j.date || ''),
      term: str(j.term || '').trim().toUpperCase(), currency: str(j.currency || '').trim().toUpperCase(),
      total: n(j.total), bill: str(j.bill || '').replace(/\s/g, ''), pieces: n(j.pieces), gross: n(j.grossWeight),
      net: n(j.netWeight), cartons: n(j.pieces), eta: toDate(j.eta || ''), freight: n(j.freight),
      pol: str(j.portOfLoading || '').trim().toUpperCase(), vessel: str(j.vessel || '').trim().toUpperCase(),
      whCode: str(j.warehouseCode || '').trim().toUpperCase(), whName: str(j.warehouseName || '').trim().toUpperCase(),
      payment: str(j.paymentTerm || '').trim().toUpperCase(),
      lines: (Array.isArray(j.lines) ? j.lines : []).map((l, i) => ({
        stt: i + 1, pn: str(l.pn).trim(), hs: str(l.hs).trim(), npl: str(l.npl || '').trim(), desc: str(l.desc).trim(),
        qty: n(l.qty), price: n(l.price), amount: n(l.amount),
      })).filter((l) => l.qty !== null || l.amount !== null),
    };
    if (kind === 'vat' && /BAN/i.test(str(j.invoiceType))) doc.label = 'Hóa đơn bán hàng (Gemini)';
    if (kind === 'vat') Object.assign(doc, {
      sellerName: str(j.sellerName || '').trim(), sellerTax: str(j.sellerTaxCode || '').replace(/\D/g, ''),
      buyerName: str(j.buyerName || '').trim(), buyerTax: str(j.buyerTaxCode || '').replace(/\D/g, ''), buyerAddress: str(j.buyerAddress || '').trim(),
      vatRate: str(j.vatRate === undefined || j.vatRate === null ? '' : j.vatRate).trim(), vatAmount: n(j.vatAmount),
      total: n(j.totalBeforeVat) ?? n(j.total),
      lines: (Array.isArray(j.lines) ? j.lines : []).map((l, i) => ({ stt: i + 1, desc: str(l.desc).trim(), unit: str(l.unit || '').trim(),
        qty: n(l.qty), price: n(l.price), amount: n(l.amount), vatRate: str(l.vatRate === undefined || l.vatRate === null ? '' : l.vatRate).trim() }))
        .filter((l) => l.qty !== null || l.amount !== null),
    });
    if (kind === 'unknown') doc.note = 'Gemini không nhận ra loại chứng từ';
    if (/^\d[\d ]{8,}$/.test(doc.bill)) doc.bill = digits(doc.bill);
    return doc;
  }

  const api = { FIELDS, fromAI, toDate, toNum, parseInvoiceGrid, parsePackingGrid, parseDocWorkbook, parsePdfText, digits };
  root.CheckTKDocs = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
