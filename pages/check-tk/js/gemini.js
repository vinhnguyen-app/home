/*
 * Đọc chứng từ scan (PDF ảnh / ảnh) bằng Gemini cho tab Import - Oversea.
 * Key Gemini dùng chung lấy từ Firestore settings/tach-pnk { geminiKey } (Admin sửa ở trang Admin), không ghi trong mã nguồn.
 * Gửi thẳng file PDF/ảnh cho Gemini, nhận JSON số liệu (docs.js fromAI chuẩn hóa).
 */
(function (root) {
  const BASE = 'https://generativelanguage.googleapis.com/v1beta';
  // Ưu tiên model nhanh, ổn định; model lỗi (503 quá tải, 429 hết hạn mức, 404) hoặc chậm quá TIMEOUT thì thử model kế tiếp
  const PREFERRED = ['gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'];
  const TIMEOUT = 60000;
  const SKIP = ['image', 'tts', 'live', 'audio', 'embedding', 'robotics', 'computer-use', 'veo', 'imagen', 'gemma', 'aqa', 'learnlm'];

  const PROMPT = `Bạn đọc chứng từ xuất nhập khẩu (scan). Xác định loại và bóc số liệu, trả về DUY NHẤT một JSON:
{
 "kind": "invoice" | "packing" | "bill" | "an" | "freight" | "other",
 "invoiceNo": "", "invoiceDate": "dd/mm/yyyy", "term": "EXW/FOB/CIF...", "currency": "USD...", "total": số,
 "bill": "số vận đơn / AWB / B/L", "pieces": số kiện, "grossWeight": số kg, "netWeight": số kg, "eta": "dd/mm/yyyy",
 "freight": số tiền cước chưa VAT,
 "portOfLoading": "cảng/sân bay xếp hàng: mã UN/LOCODE 5 ký tự (vd CNSZX) nếu chứng từ ghi, không thì tên (vd SHENZHEN)",
 "vessel": "số chuyến bay hoặc tên tàu/số chuyến (vd 8K0525)", "warehouseCode": "mã địa điểm lưu kho hải quan (vd 01DDEC1)",
 "warehouseName": "tên kho lưu hàng", "paymentTerm": "điều kiện thanh toán ghi trên invoice (vd T/T, TT60, L/C)",
 "lines": [{"pn": "mã hàng/part no", "hs": "", "npl": "", "desc": "", "qty": số, "price": số, "amount": số}]
}
Quy ước: invoice = commercial invoice; packing = packing list; bill = vận đơn (air waybill, B/L); an = arrival notice / giấy báo hàng đến;
freight = thông báo cước, debit note, hóa đơn cước. Một trang vừa là vận đơn vừa kèm invoice thì chọn loại chiếm phần chính.
Số viết dạng số JSON (không dấu phẩy ngăn cách nghìn). Trường không có thì để "" hoặc null. Không thêm chữ ngoài JSON.`;

  const PROMPT_VAT = `Bạn đọc hóa đơn điện tử Việt Nam (hóa đơn GTGT hoặc hóa đơn bán hàng). Trả về DUY NHẤT một JSON:
{
 "kind": "vat" (hóa đơn GTGT hoặc hóa đơn bán hàng / sales invoice; nếu không phải hóa đơn thì "other"),
 "invoiceType": "GTGT" | "BAN_HANG",
 "invoiceNo": "số hóa đơn", "invoiceSerial": "ký hiệu", "invoiceDate": "dd/mm/yyyy", "currency": "VND/USD...",
 "sellerName": "", "sellerTaxCode": "", "buyerName": "tên đơn vị mua hàng", "buyerTaxCode": "", "buyerAddress": "",
 "vatRate": "thuế suất GTGT ghi trên hóa đơn, vd 0%, 8%, 10%, KCT", "vatAmount": số tiền thuế GTGT,
 "totalBeforeVat": số cộng tiền hàng chưa thuế, "total": số tổng tiền thanh toán,
 "lines": [{"desc": "tên hàng hóa, dịch vụ", "unit": "đơn vị tính", "qty": số, "price": số, "amount": số thành tiền, "vatRate": "thuế suất của dòng nếu có"}]
}
Số viết dạng số JSON (không dấu ngăn cách nghìn; chú ý hóa đơn VN dùng dấu chấm ngăn cách nghìn và dấu phẩy thập phân). Trường không có thì để "" hoặc null. Không thêm chữ ngoài JSON.`;

  async function call(method, path, key, body) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl && setTimeout(() => ctl.abort(), TIMEOUT);
    let res;
    try {
      res = await fetch(`${BASE}/${path}`, {
        method, headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined, signal: ctl ? ctl.signal : undefined,
      });
    } catch (e) { return [e.name === 'AbortError' ? 408 : 0, { error: { message: e.name === 'AbortError' ? 'quá thời gian chờ' : String(e.message || e) } }]; }
    finally { if (timer) clearTimeout(timer); }
    let data = {};
    try { data = await res.json(); } catch (e) { /* trống */ }
    return [res.status, data];
  }
  const errMsg = (d) => String((d && d.error && d.error.message) || '');

  let models = null;
  async function pickModels(key) {
    if (models) return models;
    const [st, data] = await call('GET', 'models?pageSize=1000', key);
    if (st === 400 || st === 401 || st === 403) throw new Error('Google từ chối key Gemini: ' + errMsg(data).slice(0, 200));
    const names = (data.models || []).filter((m) => !(m.supportedGenerationMethods || []).length || m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => String(m.name || '').replace('models/', ''))
      .filter((m) => m.startsWith('gemini-') && m.includes('flash') && !SKIP.some((w) => m.includes(w)));
    const first = PREFERRED.filter((m) => names.includes(m));
    const rest = names.filter((m) => !first.includes(m) && !/preview|exp|omni/.test(m)).sort().reverse();
    models = first.concat(rest);
    if (!models.length) models = PREFERRED.slice();
    return models;
  }

  const b64 = (buf) => {
    const bytes = new Uint8Array(buf); let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };

  /** Đọc 1 file (ArrayBuffer) → JSON thô từ Gemini. */
  /** Dòng hàng hợp lý: số lượng × đơn giá ≈ thành tiền (phát hiện đọc nhầm dấu ngăn cách nghìn kiểu VN). */
  function linesOk(j) {
    const ls = Array.isArray(j && j.lines) ? j.lines : [];
    return ls.every((l) => {
      const q = Number(l.qty), p = Number(l.price), a = Number(l.amount);
      if (!Number.isFinite(q) || !Number.isFinite(p) || !Number.isFinite(a) || !a) return true;
      return Math.abs(q * p - a) <= Math.max(1, Math.abs(a) * 0.01);
    });
  }
  /**
   * Đọc 1 file → JSON thô từ Gemini. kind 'vat' = hóa đơn GTGT. text: chữ đã trích từ PDF có chữ
   * (gửi chữ thay cho file: nhanh hơn nhiều); không có thì gửi nguyên file (bản scan / ảnh).
   */
  async function readDoc(buf, mime, key, kind, text) {
    const prompt = kind === 'vat' ? PROMPT_VAT : PROMPT;
    if (!key) throw new Error('Chưa có key Gemini (Admin cài ở trang Admin > Cài đặt hệ thống > Key Gemini).');
    let list = await pickModels(key);
    // gửi chữ (PDF có chữ): model nhẹ đọc đủ chính xác và nhanh hơn nhiều; số liệu sai thì linesOk() chuyển model khác
    if (text && list.includes('gemini-3.1-flash-lite')) list = ['gemini-3.1-flash-lite'].concat(list.filter((m) => m !== 'gemini-3.1-flash-lite'));
    const body = {
      contents: [{ role: 'user', parts: [text ? { text: 'Nội dung chữ trích từ file PDF chứng từ:\n' + text } : { inline_data: { mime_type: mime, data: b64(buf) } }, { text: prompt }] }],
      generationConfig: { response_mime_type: 'application/json', temperature: 0 },
    };
    let last = '', fallback = null;
    for (const m of list.slice(0, 6)) {
      const [st, data] = await call('POST', `models/${m}:generateContent`, key, body);
      if (st === 200) {
        const out = ((((data.candidates || [])[0] || {}).content || {}).parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('');
        let j;
        try { j = JSON.parse(out.replace(/^```(json)?|```$/g, '').trim()); } catch (e) { last = 'Gemini trả về không phải JSON'; continue; }
        if (linesOk(j)) return j;
        if (!fallback) fallback = j; // số liệu dòng hàng không khớp (lượng × giá ≠ tiền): thử model khác
        last = 'dòng hàng đọc chưa khớp';
        continue;
      }
      last = errMsg(data) || 'HTTP ' + st;
      if (st === 400 && /api key/i.test(last)) throw new Error('Google từ chối key Gemini: ' + last.slice(0, 200));
      // 404 (model không có), 429 (hết hạn mức), 5xx: thử model kế tiếp
    }
    if (fallback) return fallback;
    throw new Error('Gemini không đọc được: ' + last.slice(0, 200));
  }

  root.CheckTKGemini = { readDoc };
})(typeof window !== 'undefined' ? window : globalThis);
