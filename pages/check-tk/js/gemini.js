/*
 * Đọc chứng từ scan (PDF ảnh / ảnh) bằng Gemini cho tab Import - Oversea.
 * Key Gemini dùng chung lấy từ Firestore settings/tach-pnk { geminiKey } (Admin sửa ở trang Admin), không ghi trong mã nguồn.
 * Gửi thẳng file PDF/ảnh cho Gemini, nhận JSON số liệu (docs.js fromAI chuẩn hóa).
 */
(function (root) {
  const BASE = 'https://generativelanguage.googleapis.com/v1beta';
  const PREFERRED = ['gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'];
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

  const PROMPT_VAT = `Bạn đọc hóa đơn giá trị gia tăng (hóa đơn GTGT / hóa đơn điện tử Việt Nam). Trả về DUY NHẤT một JSON:
{
 "kind": "vat" (nếu không phải hóa đơn GTGT thì "other"),
 "invoiceNo": "số hóa đơn", "invoiceSerial": "ký hiệu", "invoiceDate": "dd/mm/yyyy", "currency": "VND/USD...",
 "sellerName": "", "sellerTaxCode": "", "buyerName": "tên đơn vị mua hàng", "buyerTaxCode": "", "buyerAddress": "",
 "vatRate": "thuế suất GTGT ghi trên hóa đơn, vd 0%, 8%, 10%, KCT", "vatAmount": số tiền thuế GTGT,
 "totalBeforeVat": số cộng tiền hàng chưa thuế, "total": số tổng tiền thanh toán,
 "lines": [{"desc": "tên hàng hóa, dịch vụ", "unit": "đơn vị tính", "qty": số, "price": số, "amount": số thành tiền, "vatRate": "thuế suất của dòng nếu có"}]
}
Số viết dạng số JSON (không dấu ngăn cách nghìn; chú ý hóa đơn VN dùng dấu chấm ngăn cách nghìn và dấu phẩy thập phân). Trường không có thì để "" hoặc null. Không thêm chữ ngoài JSON.`;

  async function call(method, path, key, body) {
    const res = await fetch(`${BASE}/${path}`, {
      method, headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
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
    const rest = names.filter((m) => !first.includes(m) && !/preview|exp/.test(m)).sort().reverse();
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
  async function readDoc(buf, mime, key, kind) {
    const prompt = kind === 'vat' ? PROMPT_VAT : PROMPT;
    if (!key) throw new Error('Chưa có key Gemini (Admin cài ở trang Admin > Cài đặt hệ thống > Key Gemini).');
    const list = await pickModels(key);
    const body = {
      contents: [{ role: 'user', parts: [{ inline_data: { mime_type: mime, data: b64(buf) } }, { text: prompt }] }],
      generationConfig: { response_mime_type: 'application/json', temperature: 0 },
    };
    let last = '';
    for (const m of list) {
      const [st, data] = await call('POST', `models/${m}:generateContent`, key, body);
      if (st === 200) {
        const text = ((((data.candidates || [])[0] || {}).content || {}).parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('');
        try { return JSON.parse(text.replace(/^```(json)?|```$/g, '').trim()); } catch (e) { last = 'Gemini trả về không phải JSON'; continue; }
      }
      last = errMsg(data) || 'HTTP ' + st;
      if (st === 400 && /api key/i.test(last)) throw new Error('Google từ chối key Gemini: ' + last.slice(0, 200));
      // 404 (model không có), 429 (hết hạn mức), 5xx: thử model kế tiếp
    }
    throw new Error('Gemini không đọc được: ' + last.slice(0, 200));
  }

  root.CheckTKGemini = { readDoc };
})(typeof window !== 'undefined' ? window : globalThis);
