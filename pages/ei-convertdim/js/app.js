/* ConvertDIM Web - giao diện */
(function () {
  'use strict';
  const C = window.CDCore, S = window.CDStore;
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // ------------------------------------------------------------- trạng thái
  let wb = C.wbFromJSON(S.loadWorkbookJSON());
  let sync = S.loadSync();
  const undo = [];
  let current = 'edit';
  let grid;

  function persist() { if (!S.saveWorkbookJSON(C.wbToJSON(wb))) toast('Bộ nhớ trình duyệt đầy, dữ liệu chưa được lưu lại.', 'warn'); }
  let persistTimer; function persistSoon() { clearTimeout(persistTimer); persistTimer = setTimeout(persist, 400); }
  function snapshot(label) {
    undo.push({ label, tab: current, json: JSON.stringify(C.wbToJSON(wb)) });
    if (undo.length > 30) undo.shift();
    updateUndo();
  }
  function doUndo() {
    const u = undo.pop(); if (!u) return;
    const keepSettings = wb.settings;
    wb = C.wbFromJSON(JSON.parse(u.json));
    wb.settings = Object.assign({}, keepSettings, { LN: wb.settings.LN });
    persist(); updateUndo(); showTab(u.tab);
    toast('Đã hoàn tác: ' + u.label, 'ok');
  }
  function updateUndo() { const b = $('#btnUndo'); b.disabled = !undo.length; b.title = undo.length ? 'Hoàn tác: ' + undo[undo.length - 1].label + ' (Ctrl+Z)' : 'Không có gì để hoàn tác'; }

  // ------------------------------------------------------------- thông báo
  function toast(text, kind) {
    const d = document.createElement('div'); d.className = 'toast ' + (kind || ''); d.textContent = text;
    $('#toasts').appendChild(d); setTimeout(() => d.remove(), kind === 'err' ? 7000 : 3500);
  }
  function dialog(title, bodyHtml, buttons) {
    return new Promise(res => {
      const dlg = $('#dlg');
      $('#dlgTitle').textContent = title; $('#dlgBody').innerHTML = bodyHtml;
      const act = $('#dlgActions'); act.innerHTML = '';
      buttons.forEach(b => {
        const el = document.createElement('button'); el.className = 'btn' + (b.primary ? ' primary' : ''); el.textContent = b.label; el.value = b.value;
        act.appendChild(el);
      });
      dlg.onclose = () => res(dlg.returnValue);
      dlg.returnValue = '';
      dlg.showModal();
      const p = act.querySelector('.primary'); if (p) p.focus();
    });
  }
  const alertBox = (title, html) => dialog(title, html, [{ label: 'OK', value: 'ok', primary: true }]);
  const confirmBox = (title, html, yes) => dialog(title, html, [{ label: 'Không', value: 'no' }, { label: yes || 'Có', value: 'yes', primary: true }]).then(v => v === 'yes');

  // hiển thị kết quả của 1 macro (thay cho MsgBox)
  async function report(r, okText) {
    const msgs = (r && r.messages) || [];
    const errs = msgs.filter(m => m.level !== 'info');
    if (errs.length) {
      await alertBox('Thông báo', msgs.map(m => '<div class="lvl-' + m.level + '">' + esc(m.text) + '</div>').join(''));
    } else {
      const t = msgs.map(m => m.text).join(' · ') || okText;
      if (t) toast(t, 'ok');
    }
  }

  // ------------------------------------------------------------- tab + nút
  const TAB_ORDER = ['edit', 'alse', 'juniper', 'oracle', 'truyvan', 'dimhawb', 'onhand', 'setting'];
  const TAB_NAME = { setting: 'Setting' }; C.SHEETS.forEach(s => { TAB_NAME[s.key] = s.name; });

  // run(label, fn, opts): chụp hoàn tác, chạy, lưu, vẽ lại, báo kết quả
  async function run(label, fn, opts) {
    opts = opts || {};
    snapshot(label);
    let r;
    try { r = fn(wb); }
    catch (e) { console.error(e); undo.pop(); updateUndo(); return alertBox('Lỗi', esc(e.message || e)); }
    persist();
    if (opts.goto) showTab(opts.goto); else refresh();
    await report(r, opts.okText);
    return r;
  }

  async function readClipboard() {
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        const t = await navigator.clipboard.readText();
        if (t) return t;
      }
    } catch (e) { /* bị chặn -> hỏi dán tay */ }
    const v = await dialog('Dán dữ liệu',
      'Trình duyệt chưa cho đọc clipboard. Bấm vào ô bên dưới rồi nhấn <b>Ctrl+V</b>, sau đó bấm <b>Dán</b>.<textarea id="pasteBox" placeholder="Ctrl+V vào đây"></textarea>',
      [{ label: 'Hủy', value: 'no' }, { label: 'Dán', value: 'yes', primary: true }]);
    const box = document.getElementById('pasteBox');
    return v === 'yes' && box ? box.value : '';
  }
  // Paste data: dán tại ô cố định như macro gốc (ActiveSheet.Paste Destination:=Range(...))
  async function pasteAt(row, label, after, opts) {
    const text = await readClipboard();
    if (!text) return toast('Clipboard trống - hãy copy dữ liệu trong Excel trước.', 'warn');
    const g = C.parseTSV(text);
    if (!g.length) return toast('Không đọc được dữ liệu dán.', 'warn');
    return run(label, w => {
      w.sheets[current].paste(row, 1, g); w.sheets[current].compact();
      return after ? after(w) : { messages: [{ level: 'info', text: 'Đã dán ' + g.length + ' dòng' }] };
    }, opts);
  }

  const B = (label, title, onClick, cls) => ({ label, title, onClick, cls });
  const SEP = { sep: true };
  const TOOLBARS = {
    edit: () => [
      B('Edit data', 'EditData: thêm dòng INCL cho các Hawb/Onhand chưa có PKG, trừ GW ở dòng cuối', () => run('Edit data', C.editData)),
      B('Merge DIM', 'Merge_DIM: gộp các dòng cùng Hawb và cùng kích thước', () => run('Merge DIM', C.mergeDim)),
      B('Insert Column', 'Insert_Column: chèn 2 cột trống trước cột H', () => run('Insert Column', C.insertColumn)),
      B('Refresh L/N', 'changeLN: đổi L ↔ N (Setting!B5) và điền lại cột D', () => run('Refresh L/N', C.changeLN).then(() => { settingsChanged(); })),
      SEP,
      B('Send to DIM.csv', 'Sendto_csv: ghi A:I vào file DIM (Setting: FileName DIM)', () => sendCsv('dim'), 'primary'),
      B('Send to DIM_2', 'Sendto_csv2: ghi A:I vào file DIM 2 (Setting: FileName DIM 2)', () => sendCsv('dim2'), 'primary'),
      SEP,
      B('Tách dòng 1 PCS', 'Sheet1.Tach_Dong_DIM (macro Alt+F8): tách mỗi kiện thành 1 dòng, chia GW', () => run('Tách dòng 1 PCS', C.tachDongDimCmd)),
      B('Copy bảng', 'Copy toàn bộ Edit DIM (A:I) để dán vào Excel', () => copySheet('edit', 9)),
      B('Chèn dòng', 'Chèn 1 dòng trống trên ô đang chọn', () => rowOp('insert')),
      B('Xóa dòng', 'Xóa các dòng đang chọn', () => rowOp('delete'))
    ],
    alse: () => [
      B('Clear data', 'Cleardata: xóa sheet Data ALSE (A:O) và toàn bộ Edit DIM', () => run('Clear data', C.clearAlse)),
      B('Paste data', 'pastevalue: dán clipboard vào A1 rồi Convert data', () => pasteAt(1, 'Paste data (Data ALSE)', C.convertAlse, { goto: 'edit' }), 'primary'),
      B('Convert data', 'convertdata: chuyển Hawb/PCS/GW/DIM sang Edit DIM', () => run('Convert data (Data ALSE)', C.convertAlse, { goto: 'edit' }))
    ],
    juniper: () => [
      B('Clear data', 'File_Oracle_Cleardata: xóa từ dòng 2', () => run('Clear data (Juniper)', C.clearJuniper)),
      B('Paste data', 'File_Oracle_Pastevalue: dán vào A2, bỏ gộp ô rồi Convert data', () => pasteAt(2, 'Paste data (Juniper)', C.convertJuniper), 'primary'),
      B('Convert data', 'File_Oracle_Convertdata: điền ô trống, tách PK/Type từ PCS, chiều dài từ DIMS', () => run('Convert data (Juniper)', C.convertJuniper)),
      B('Transfer data', 'Tranfer_data: tách 1 PCS/dòng ở cả 2 sheet rồi chuyển Onhand sang Edit DIM', () => run('Transfer data (Juniper)', C.transferJuniper, { goto: 'edit' }))
    ],
    oracle: () => [
      B('Clear data', 'Oracle_Clear_data: xóa từ dòng 2', () => run('Clear data (Oracle)', C.clearOracle)),
      B('Paste data', 'Oracle_Pastevalue: dán vào A2 rồi điền HAWB trống', () => pasteAt(2, 'Paste data (Oracle)', C.convertOracle), 'primary'),
      B('Transfer data', 'Oracle_Tranferdata: thay PO ở Edit DIM cột A bằng ONHAND', () => run('Transfer data (Oracle)', C.transferOracle, { goto: 'edit' }))
    ],
    truyvan: () => [
      B('Clear data', 'TruyVan_DIM_Cleardata: xóa cột A:N', () => run('Clear data (Truy vấn DIM)', C.clearTruyVan)),
      B('Paste data', 'TruyVan_DIM_Pastevalue: dán vào A1 rồi Convert data', () => pasteAt(1, 'Paste data (Truy vấn DIM)', C.convertTruyVan, { goto: 'edit' }), 'primary'),
      B('Convert data', 'TruyVan_DIM_Convertdata: chuyển sang Edit DIM (dữ liệu từ dòng 3)', () => run('Convert data (Truy vấn DIM)', C.convertTruyVan, { goto: 'edit' }))
    ],
    dimhawb: () => [
      B('Clear data', 'Clear_DimHawb: xóa toàn bộ sheet', () => run('Clear data (Dim Hawb)', C.clearDimHawb)),
      B('Paste data', 'paste_DimHawb: dán vào A1 rồi Convert data', () => pasteAt(1, 'Paste data (Dim Hawb)', C.convertDimHawb, { goto: 'edit' }), 'primary'),
      B('Convert data', 'Convert_DimHawb: chuyển sang Edit DIM', () => run('Convert data (Dim Hawb)', C.convertDimHawb, { goto: 'edit' }))
    ],
    onhand: () => [
      B('Clear data', 'clear_onhand: xóa A2:B', () => run('Clear data (Onhand)', C.clearOnhand)),
      B('Paste data', 'pasteOnhand: dán vào A2 (HAWB, ONHAND#) và xóa kết quả J:K cũ', () => pasteAt(2, 'Paste data (Onhand)', C.afterPasteOnhand), 'primary'),
      B('Convert', 'convertonhand: tách danh sách ONHAND# (cách nhau dấu phẩy) thành từng dòng ở J:K', () => run('Convert Onhand', C.convertOnhand)),
      SEP,
      B('Fill Onhand#', 'FillOnhandToEditDIM: thay Hawb ở Edit DIM bằng ONHAND# (theo thứ tự), chèn dòng INCL nếu thiếu', () => fillOnhand(false)),
      B('USA Fill Onhand', 'USA_FillOnhandToEditDIM: mọi dòng của Hawb = ONHAND# đầu tiên, các ONHAND# còn lại chèn dòng INCL', () => fillOnhand(true))
    ]
  };
  const INFO = {
    alse: 'Dán dữ liệu ALSE có tiêu đề ở dòng 1. Cột dùng: G=Hawb, H=Pcs, I=Gw, J:L=Length/Width/Height.',
    juniper: 'Dán dữ liệu (không kèm tiêu đề) vào A2. Ô gộp sẽ được điền theo dòng trên. Cột G (PCS) dạng "1PL", "2CT".',
    oracle: 'Dán dữ liệu (không kèm tiêu đề) vào A2. Transfer data: tìm PO (Edit DIM cột A) ở cột H, thay bằng ONHAND ở cột G.',
    truyvan: 'Dán cả 2 dòng tiêu đề vào A1. Dữ liệu từ dòng 3: B=DNN No., D=PCS, E=GW, F:H=L/W/H.',
    dimhawb: 'Dán dữ liệu có tiêu đề ở dòng 1: A=HAWB, B=PCS, C=GW, D:F=Length/Width/Height.',
    onhand: 'Dán HAWB | ONHAND# (nhiều onhand cách nhau dấu phẩy) vào A2. Convert ra J:K, rồi Fill Onhand# vào Edit DIM.'
  };

  async function fillOnhand(usa) {
    const ok = await confirmBox(usa ? 'USA Fill Onhand' : 'Fill Onhand#', "Macro sẽ sửa sheet 'Edit DIM'. Có thể bấm <b>Hoàn tác</b> nếu cần.<br>Tiếp tục?", 'Tiếp tục');
    if (!ok) return;
    run(usa ? 'USA Fill Onhand' : 'Fill Onhand#', w => C.fillOnhand(w, usa), { goto: usa ? null : 'edit' });
  }
  function rowOp(kind) {
    const s = grid.norm(); const sh = wb.sheets[current];
    snapshot(kind === 'insert' ? 'Chèn dòng' : 'Xóa dòng');
    if (kind === 'insert') sh.insertRows(s.r1, 1); else for (let r = s.r2; r >= s.r1; r--) sh.deleteRow(r);
    sh.compact(); persist(); refresh();
  }
  async function copySheet(key, cols) {
    const sh = wb.sheets[key]; const g = [];
    const lr = sh.lastRow('A');
    for (let r = 1; r <= lr; r++) { const row = []; for (let c = 1; c <= cols; c++) row.push(sh.get(r, c)); g.push(row); }
    try { await navigator.clipboard.writeText(C.toTSV(g)); toast('Đã copy ' + lr + ' dòng - dán được vào Excel.', 'ok'); }
    catch (e) { alertBox('Copy', 'Trình duyệt chặn ghi clipboard. Chọn vùng trên lưới rồi nhấn Ctrl+C.'); }
  }

  // Send to DIM.csv / DIM_2
  async function sendCsv(which) {
    const path = which === 'dim' ? wb.settings.fileDIM : wb.settings.fileDIM2;
    const { text, rows } = C.buildCsv(wb);
    if (rows < 2) return alertBox('Send to ' + (which === 'dim' ? 'DIM.csv' : 'DIM_2'), 'Edit DIM chưa có dữ liệu.');
    try {
      const r = await S.writeCsv(which, path, text);
      if (r.mode === 'file') toast('Đã ghi ' + (rows - 1) + ' dòng vào ' + r.name, 'ok');
      else toast('Đã tải xuống ' + r.name + ' (' + (rows - 1) + ' dòng). Trình duyệt này không ghi thẳng vào ' + path + ' được.', 'warn');
      if (current === 'setting') renderSettings();
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      alertBox('Không ghi được file', esc(e.message || e) + '<br><br>Có thể file đang mở trong Excel. Đóng file rồi thử lại, hoặc vào Setting chọn lại file.');
    }
  }

  // Xuất Excel: mỗi tab 1 sheet (không xuất Setting)
  function exportExcel() {
    const sheets = TAB_ORDER.filter(k => k !== 'setting').map(k => { const sh = wb.sheets[k]; sh.compact(); return { name: TAB_NAME[k], rows: sh.rows }; });
    const d = new Date(); const p = n => String(n).padStart(2, '0');
    const name = 'ConvertDIM_' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + '.xlsx';
    const a = document.createElement('a'); a.href = URL.createObjectURL(window.CDXlsx.build(sheets)); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast('Đã xuất ' + name + ' (' + sheets.length + ' sheet)', 'ok');
  }

  // ------------------------------------------------------------- vẽ giao diện
  function renderTabs() {
    $('#tabs').innerHTML = TAB_ORDER.map(k => '<button role="tab" data-tab="' + k + '" aria-selected="' + (k === current) + '">' + esc(TAB_NAME[k]) + '</button>').join('');
  }
  function renderToolbar() {
    const tb = $('#toolbar'); tb.innerHTML = '';
    const items = TOOLBARS[current] ? TOOLBARS[current]() : [];
    for (const it of items) {
      if (it.sep) { const s = document.createElement('span'); s.className = 'sep'; tb.appendChild(s); continue; }
      const b = document.createElement('button'); b.className = 'btn ' + (it.cls || ''); b.textContent = it.label; b.title = it.title;
      b.addEventListener('click', () => { it.onClick(); });
      tb.appendChild(b);
    }
  }
  function renderInfo() {
    const el = $('#infoRow');
    if (current === 'edit') {
      const t = C.totals(wb); const lr = wb.sheets.edit.lastRow('A');
      el.innerHTML = '<span class="stat">Số dòng<b>' + Math.max(0, lr - 1) + '</b></span>' +
        '<span class="stat">Total GW<b>' + fmt(t.totalGW, 2) + '</b></span>' +
        '<span class="stat" title="Calculate_CW: tổng L×W×H×PKG/6000">WG<b>' + fmt(t.wg, 3) + '</b></span>' +
        '<span class="stat">L/N<b>' + esc(wb.settings.LN) + '</b></span>' +
        (wb.settings.compat ? '<span class="stat lvl-warn">Chế độ tương thích v1.6.3</span>' : '');
    } else if (INFO[current]) el.innerHTML = '<span class="hint">' + esc(INFO[current]) + '</span>';
    else el.innerHTML = '';
  }
  const fmt = (n, d) => Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  function refresh() {
    renderInfo();
    if (current !== 'setting') grid.render();
  }
  function showTab(k) {
    current = k; renderTabs(); renderToolbar();
    const isSet = k === 'setting';
    $('#work').hidden = isSet; $('#settingsView').hidden = !isSet;
    if (isSet) renderSettings();
    else { grid.render(); grid.focus(); }
    renderInfo();
    history.replaceState(null, '', '#' + k);
  }

  // ------------------------------------------------------------- Setting
  async function linkState(key) {
    if (!S.fsSupported()) return 'Trình duyệt này không hỗ trợ ghi file trực tiếp → file sẽ được <b>tải xuống</b> (dùng Chrome hoặc Edge để ghi thẳng).';
    const h = await S.getHandle(key);
    return h ? 'Đã liên kết: <b>' + esc(h.name) + '</b> - bấm Send sẽ ghi đè trực tiếp.' : 'Chưa liên kết - lần đầu bấm Send sẽ hỏi chọn file (chọn đúng file ở đường dẫn trên).';
  }
  async function renderSettings() {
    const s = wb.settings; const v = $('#settingsView');
    v.innerHTML = `
    <div class="card">
      <h2>Cài đặt (sheet Setting)</h2>
      <p class="desc">Lưu tự động trong trình duyệt này.</p>
      <div class="field file"><label>FileName DIM</label><input type="text" id="sFileDIM" value="${esc(s.fileDIM)}"><button class="btn small" id="pickDIM">Chọn file DIM…</button></div>
      <div class="linkstate" id="lsDIM"></div>
      <div class="field file"><label>FileName DIM 2</label><input type="text" id="sFileDIM2" value="${esc(s.fileDIM2)}"><button class="btn small" id="pickDIM2">Chọn file DIM 2…</button></div>
      <div class="linkstate" id="lsDIM2"></div>
    </div>
`;
    $('#lsDIM').innerHTML = await linkState('dim');
    $('#lsDIM2').innerHTML = await linkState('dim2');
    const bindText = (id, key) => $(id).addEventListener('change', e => { wb.settings[key] = e.target.value; settingsChanged(); });
    bindText('#sFileDIM', 'fileDIM'); bindText('#sFileDIM2', 'fileDIM2');
    const pick = async key => {
      if (!S.fsSupported()) return alertBox('Chọn file', 'Trình duyệt này không hỗ trợ. Hãy dùng Chrome hoặc Edge.');
      try { await S.pickFile(key, key === 'dim' ? wb.settings.fileDIM : wb.settings.fileDIM2); renderSettings(); toast('Đã liên kết file', 'ok'); }
      catch (e) { if (e.name !== 'AbortError') alertBox('Chọn file', esc(e.message)); }
    };
    $('#pickDIM').onclick = () => pick('dim'); $('#pickDIM2').onclick = () => pick('dim2');
  }
  let gsTimer;
  function settingsChanged() {
    persist(); renderInfo();
  }

  // ------------------------------------------------------------- Google Sheet
  function updateBadge(state, text) {
    const b = $('#syncBadge');
    if (!sync.url) { b.className = 'badge'; b.textContent = 'Lưu trong trình duyệt'; b.title = 'Chưa cài đồng bộ Google Sheet (xem tab Setting)'; return; }
    b.className = 'badge ' + (state || ''); b.textContent = text || 'Google Sheet: ' + sync.profile;
  }
  async function gsSave(manual) {
    try { updateBadge('', 'Đang lưu…'); await S.gsSave(sync, wb.settings); updateBadge('ok', 'Đã lưu Google Sheet'); if (manual) toast('Đã lưu cài đặt lên Google Sheet (' + sync.profile + ')', 'ok'); }
    catch (e) { updateBadge('err', 'Lỗi đồng bộ'); if (manual) alertBox('Google Sheet', esc(e.message)); else toast('Không lưu được lên Google Sheet: ' + e.message, 'err'); }
  }
  async function gsLoad(manual) {
    try {
      updateBadge('', 'Đang tải…');
      const r = await S.gsLoad(sync, wb.settings);
      if (!r.settings) { updateBadge('ok', 'Google Sheet trống'); if (manual) toast('Google Sheet chưa có cài đặt cho hồ sơ "' + sync.profile + '" - bấm Lưu để tạo.', 'warn'); return; }
      wb.settings = Object.assign({}, wb.settings, r.settings);
      persist(); updateBadge('ok', 'Đã tải Google Sheet');
      if (current === 'setting') renderSettings(); else renderInfo();
      if (manual) toast('Đã tải cài đặt từ Google Sheet', 'ok');
    } catch (e) { updateBadge('err', 'Lỗi đồng bộ'); if (manual) alertBox('Google Sheet', esc(e.message)); else toast('Không tải được cài đặt từ Google Sheet: ' + e.message, 'err'); }
  }

  // ------------------------------------------------------------- khởi động
  function init() {
    grid = new window.CDGrid($('#gridHost'), {
      getSheet: () => wb.sheets[current],
      beforeChange: label => snapshot(label),
      afterChange: () => { persistSoon(); renderInfo(); },
      onUndo: doUndo,
      headerRows: 1
    });
    $('#tabs').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) showTab(b.dataset.tab); });
    $('#btnUndo').addEventListener('click', doUndo);
    $('#btnExport').addEventListener('click', exportExcel);
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); doUndo(); }
    });
    const h = location.hash.slice(1);
    showTab(TAB_ORDER.includes(h) ? h : 'edit');
    updateUndo();
  }
  init();
})();
