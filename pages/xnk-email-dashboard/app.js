(function () {
  'use strict';

  const STORAGE_KEY = 'xnk_dashboard_state_v1';
  const SYNC_URL_KEY = 'xnk_gas_webapp_url_v1';
  const SHEET_ID = '1go8P1giWqr2b3cMDOg9Wo3Yji5X7YTmggWH_3Tbfvfs';
  const GMAIL_ACCOUNT = 'thicckhq@gmail.com';

  const BIZ_TABS = ['1_Export', '2_Import', '3_Domestic Export', '4_Domestic Import'];
  const TAG_TABS = [
    'Quản lý giao việc',
    'Cần kiểm tra dữ liệu',
    'Quan trọng - Cần xử lý',
    'Khác',
    'Chưa phân loại'
  ];
  const ALL_SHEETS = [...BIZ_TABS, ...TAG_TABS, 'Quy tắc ghi nhớ'];

  const VIEW_META = {
    'overview': {
      title: 'Bảng điều hành tổng hợp',
      subtitle: 'Tổng hợp toàn bộ luồng email XNK từ thicckhq@gmail.com và Google Sheet ...3Tbfvfs'
    },
    '1_Export': {
      title: '1_Export — Xuất khẩu Quốc tế',
      subtitle: 'Booking tàu/bay, Invoice, Packing List, tờ khai xuất khẩu quốc tế'
    },
    '2_Import': {
      title: '2_Import — Nhập khẩu Quốc tế',
      subtitle: 'Pre-Alert, AWB/B/L, DHL/FedEx/Sea Import, chuyển đổi mục đích A21'
    },
    '3_Domestic Export': {
      title: '3_Domestic Export — Xuất khẩu tại chỗ',
      subtitle: 'XKTC nội bộ (Seojin Vina ↔ Texon / Seojin Auto), PXK & đối chiếu TKN đối ứng'
    },
    '4_Domestic Import': {
      title: '4_Domestic Import — Nhập khẩu tại chỗ',
      subtitle: 'Tờ khai nháp E13/E15, hóa đơn VAT, phối hợp FWD Dasuka / Smallpin'
    },
    'Quản lý giao việc': {
      title: 'Thẻ: Quản lý giao việc',
      subtitle: 'Theo dõi phân công xử lý giữa Xuân Thái, Ngọc Trâm, Dasuka, Smallpin & Team XNK'
    },
    'Cần kiểm tra dữ liệu': {
      title: 'Thẻ: Cần kiểm tra dữ liệu',
      subtitle: 'Đối chiếu HS code, tên hàng, số liệu TK nháp E13/E15/A21 trước khi truyền chính thức'
    },
    'Quan trọng - Cần xử lý': {
      title: 'Thẻ: Quan trọng - Cần xử lý',
      subtitle: 'Các lô hàng gấp trong ngày (ETA hôm nay), cảnh báo bảo mật & chứng từ ưu tiên'
    },
    'Khác': {
      title: 'Thẻ: Khác',
      subtitle: 'Thông báo dịch vụ, thanh toán, biên nhận không thuộc luồng chứng từ XNK'
    },
    'Chưa phân loại': {
      title: 'Thẻ: Chưa phân loại',
      subtitle: 'Email mới từ thicckhq@gmail.com chờ gán nghiệp vụ XNK, thẻ quản lý & ghi nhớ quy tắc'
    },
    'Quy tắc ghi nhớ': {
      title: 'Quy tắc ghi nhớ (Auto-Classification)',
      subtitle: 'Từ khóa & địa chỉ email đã học để tự động phân loại vào 4 nghiệp vụ & 5 thẻ quản lý'
    },
    'sync': {
      title: 'Kết nối Google Sheet & Gmail',
      subtitle: 'Đồng bộ trực tiếp với Google Sheet 1go8P1giWqr2b3cMDOg9Wo3Yji5X7YTmggWH_3Tbfvfs và thicckhq@gmail.com'
    }
  };

  let state = loadState();
  let currentView = 'overview';
  let drawerCtx = null; // { mode: 'edit'|'add', sheetName, index, record }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.sheets) return parsed;
      }
    } catch (e) {
      console.warn('Could not read localStorage:', e);
    }
    return deepClone(window.XNK_INITIAL_DATA);
  }

  function saveState() {
    try {
      state.meta.lastSyncedAt = new Date().toISOString();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Could not save localStorage:', e);
    }
    updateSidebarCounts();
    updateLastSyncLabel();
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getTodayStr() {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  function updateLastSyncLabel() {
    const el = document.getElementById('last-sync-label');
    if (!el || !state.meta || !state.meta.lastSyncedAt) return;
    try {
      const d = new Date(state.meta.lastSyncedAt);
      if (!isNaN(d.getTime())) {
        el.textContent = d.toLocaleString('vi-VN', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        });
      }
    } catch {
      el.textContent = state.meta.lastSyncedAt;
    }
  }

  function getRows(sheetName) {
    return (state.sheets[sheetName] && state.sheets[sheetName].rows) || [];
  }

  // Normalize any row into a unified summary object for overview & search
  function normalizeRow(sheetName, row, index) {
    const partner =
      row['Đối tác / Khách hàng'] ||
      row['Đối tác / NXK'] ||
      row['Khách hàng / Pháp nhân nhận'] ||
      row['Đối tác / NXK (hoặc Pháp nhân)'] ||
      row['Đối tác / Nguồn Email'] ||
      row['Người gửi'] ||
      '—';

    const docRef =
      row['Số Bill / Booking'] ||
      row['Số Bill / AWB'] ||
      row['Số TK Xuất'] ||
      row['Số TK Nhập'] ||
      row['Nội dung / Chứng từ chính'] ||
      row['Dữ liệu cần kiểm tra'] ||
      row['Nội dung chính'] ||
      row['Nội dung tóm tắt'] ||
      row['Tên file đính kèm'] ||
      '—';

    const subDoc =
      row['Số Invoice / PXK'] ||
      row['Số Invoice / Ghi chú'] ||
      row['Số PXK / Hóa đơn VAT'] ||
      row['Loại hình'] ||
      row['Vận chuyển / Loại hình'] ||
      row['Loại thông báo'] ||
      '';

    const owner =
      row['FWD / Phụ trách'] ||
      row['Phụ trách'] ||
      row['Người phụ trách / Giao cho'] ||
      '—';

    const status =
      row['Hiện trạng xử lý'] ||
      row['Trạng thái'] ||
      row['Mức độ'] ||
      (sheetName === 'Chưa phân loại' ? 'Chờ phân loại' : 'Đang theo dõi');

    const nextAction =
      row['Việc cần làm tiếp'] ||
      row['Hành động cần làm'] ||
      row['Ghi chú'] ||
      (row['Phân loại gợi ý'] ? `Gợi ý: ${row['Phân loại gợi ý']}` : '—');

    const bizGroup = BIZ_TABS.includes(sheetName)
      ? sheetName
      : row['Nhóm liên quan'] || row['Chọn phân loại XNK'] || row['Phân loại gợi ý'] || '';

    const rawTags = TAG_TABS.includes(sheetName)
      ? sheetName
      : row['Thẻ đính kèm'] || row['Chọn Thẻ quản lý'] || '';

    const tags = rawTags
      ? rawTags.split(',').map(s => s.trim()).filter(Boolean)
      : [];

    return {
      sheetName,
      index,
      date: row['Ngày cập nhật'] || '—',
      partner,
      docRef,
      subDoc,
      owner,
      status,
      nextAction,
      bizGroup,
      tags,
      subject: row['Tiêu đề Email gốc'] || '—',
      threadId: row['Email Thread ID'] || '',
      source: row._source || 'sheet',
      raw: row
    };
  }

  function getAllNormalizedItems() {
    const items = [];
    for (const s of [...BIZ_TABS, ...TAG_TABS]) {
      const rows = getRows(s);
      rows.forEach((r, idx) => {
        items.push(normalizeRow(s, r, idx));
      });
    }
    return items;
  }

  function getBadgeClass(label) {
    if (label === '1_Export') return 'badge-export';
    if (label === '2_Import') return 'badge-import';
    if (label === '3_Domestic Export') return 'badge-dom-export';
    if (label === '4_Domestic Import') return 'badge-dom-import';
    if (label === 'Quan trọng - Cần xử lý') return 'badge-urgent';
    if (label === 'Cần kiểm tra dữ liệu') return 'badge-check';
    if (label === 'Quản lý giao việc') return 'badge-assign';
    if (label === 'Chưa phân loại') return 'badge-unclass';
    return 'badge-other';
  }

  function getSourceLabel(src) {
    if (src === 'gmail') return 'Gmail';
    if (src === 'local') return 'Cục bộ';
    return 'Sheet';
  }

  function updateSidebarCounts() {
    const allItems = getAllNormalizedItems();
    const uniqueThreads = new Set(allItems.map(i => i.threadId || `${i.sheetName}:${i.index}`));
    document.getElementById('count-overview').textContent = uniqueThreads.size;

    for (const name of ALL_SHEETS) {
      const el = document.getElementById(`count-${name}`);
      if (el) el.textContent = getRows(name).length;
    }
  }

  function renderKPIStrip() {
    const strip = document.getElementById('kpi-strip');
    if (currentView === 'sync') {
      strip.style.display = 'none';
      return;
    }
    strip.style.display = 'grid';

    const urgentCount = getRows('Quan trọng - Cần xử lý').length;
    const checkCount = getRows('Cần kiểm tra dữ liệu').length;
    const assignCount = getRows('Quản lý giao việc').length;
    const unclassCount = getRows('Chưa phân loại').length;
    const bizTotal = BIZ_TABS.reduce((acc, t) => acc + getRows(t).length, 0);
    const rulesCount = getRows('Quy tắc ghi nhớ').length;

    const cards = [
      { label: 'Tổng hồ sơ 4 nghiệp vụ', value: bizTotal, sub: 'Export • Import • Domestic', view: 'overview' },
      { label: 'Quan trọng - Cần xử lý', value: urgentCount, sub: 'Ưu tiên xử lý trong ngày', view: 'Quan trọng - Cần xử lý' },
      { label: 'Cần kiểm tra dữ liệu', value: checkCount, sub: 'Đối chiếu TK nháp / HS code', view: 'Cần kiểm tra dữ liệu' },
      { label: 'Quản lý giao việc', value: assignCount, sub: 'Đang phân công FWD / Team', view: 'Quản lý giao việc' },
      { label: 'Chưa phân loại', value: unclassCount, sub: 'Chờ gán nghiệp vụ & quy tắc', view: 'Chưa phân loại' },
      { label: 'Quy tắc ghi nhớ', value: rulesCount, sub: 'Từ khóa tự động phân loại', view: 'Quy tắc ghi nhớ' }
    ];

    strip.innerHTML = cards
      .map(
        c => `
      <div class="kpi-card" data-jump="${escapeHtml(c.view)}">
        <div class="kpi-label"><span>${escapeHtml(c.label)}</span></div>
        <div class="kpi-value">${c.value}</div>
        <div class="kpi-sub">${escapeHtml(c.sub)}</div>
      </div>`
      )
      .join('');

    strip.querySelectorAll('.kpi-card').forEach(card => {
      card.addEventListener('click', () => switchView(card.dataset.jump));
    });
  }

  function getFilterValues() {
    return {
      q: (document.getElementById('search-input').value || '').trim().toLowerCase(),
      biz: document.getElementById('filter-biz').value,
      tag: document.getElementById('filter-tag').value,
      source: document.getElementById('filter-source').value
    };
  }

  function filterItems(items) {
    const { q, biz, tag, source } = getFilterValues();
    return items.filter(item => {
      if (biz && item.bizGroup !== biz) return false;
      if (tag && !item.tags.includes(tag) && item.sheetName !== tag) return false;
      if (source && item.source !== source) return false;
      if (q) {
        const hay = [
          item.partner,
          item.docRef,
          item.subDoc,
          item.owner,
          item.status,
          item.nextAction,
          item.subject,
          item.threadId,
          item.bizGroup,
          item.tags.join(' ')
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderMainTable(items, titleLabel) {
    if (!items.length) {
      return `
        <div class="table-card">
          <div class="table-header-bar">
            <div class="table-title">${escapeHtml(titleLabel)} (0)</div>
          </div>
          <div class="empty-state">
            Không có hồ sơ nào khớp bộ lọc hiện tại. Bạn có thể bấm <strong>Đặt lại</strong> bộ lọc hoặc <strong>+ Thêm hồ sơ / Email</strong>.
          </div>
        </div>
      `;
    }

    const rowsHtml = items
      .map(item => {
        const gmailUrl = item.threadId
          ? `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(item.threadId)}`
          : '#';
        const tagBadges = item.tags
          .map(t => `<span class="badge ${getBadgeClass(t)}">${escapeHtml(t)}</span>`)
          .join('');
        const bizBadge = item.bizGroup
          ? `<span class="badge ${getBadgeClass(item.bizGroup)}">${escapeHtml(item.bizGroup)}</span>`
          : '';

        return `
          <tr data-sheet="${escapeHtml(item.sheetName)}" data-index="${item.index}">
            <td>
              <div class="mono">${escapeHtml(item.date)}</div>
              <div style="margin-top:4px;"><span class="badge-source">${getSourceLabel(item.source)}</span></div>
            </td>
            <td>
              <div style="display:flex;flex-direction:column;gap:4px;align-items:flex-start;">
                ${bizBadge}
                <div class="badge-list">${tagBadges}</div>
              </div>
            </td>
            <td>
              <div class="cell-main">${escapeHtml(item.partner)}</div>
              <div class="cell-sub">${escapeHtml(item.subDoc)}</div>
            </td>
            <td>
              <div class="mono cell-main">${escapeHtml(item.docRef)}</div>
              <div class="cell-sub">${escapeHtml(item.owner)}</div>
            </td>
            <td>
              <div class="cell-main">${escapeHtml(item.status)}</div>
              <div class="cell-sub subject-clamp">${escapeHtml(item.nextAction)}</div>
            </td>
            <td>
              <div class="subject-clamp" title="${escapeHtml(item.subject)}">${escapeHtml(item.subject)}</div>
              ${
                item.threadId
                  ? `<div class="cell-sub mono"><a href="${gmailUrl}" target="_blank" rel="noopener" onclick="event.stopPropagation()" style="color:var(--accent);text-decoration:none;">ID: ${escapeHtml(item.threadId)} ↗</a></div>`
                  : ''
              }
            </td>
          </tr>
        `;
      })
      .join('');

    return `
      <div class="table-card">
        <div class="table-header-bar">
          <div class="table-title">${escapeHtml(titleLabel)} (${items.length})</div>
          <div style="font-size:12px;color:var(--text-muted);">Bấm vào bất kỳ dòng nào để chỉnh sửa, gán thẻ hoặc mở Gmail</div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Ngày / Nguồn</th>
                <th>Nghiệp vụ &amp; Thẻ</th>
                <th>Đối tác / Loại hình</th>
                <th>Chứng từ / Phụ trách</th>
                <th>Hiện trạng &amp; Việc cần làm</th>
                <th>Email gốc (thicckhq)</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderRulesView() {
    const rules = getRows('Quy tắc ghi nhớ');
    const unclassCount = getRows('Chưa phân loại').length;

    const rulesRows = rules
      .map(
        (r, idx) => `
      <tr>
        <td class="mono cell-main">${escapeHtml(r['Từ khóa / Email ghi nhớ'])}</td>
        <td><span class="badge ${getBadgeClass(r['Phân loại XNK'])}">${escapeHtml(r['Phân loại XNK'] || '—')}</span></td>
        <td><span class="badge ${getBadgeClass(r['Thẻ quản lý'])}">${escapeHtml(r['Thẻ quản lý'] || '—')}</span></td>
        <td class="mono">${escapeHtml(r['Ngày học'] || '—')}</td>
        <td>${escapeHtml(r['Ghi chú'] || '')}</td>
        <td>
          <button class="btn btn-ghost btn-sm" data-del-rule="${idx}" style="color:#be123c;">Xóa</button>
        </td>
      </tr>
    `
      )
      .join('');

    return `
      <div class="panel-grid">
        <div class="card-box">
          <h3>Thêm quy tắc ghi nhớ mới</h3>
          <div class="field-group">
            <label class="field-label" for="rule-keyword">Từ khóa tiêu đề hoặc Email người gửi</label>
            <input id="rule-keyword" class="field-input" placeholder="VD: BOOK LCL, nvbn_14@dasuka.com.vn, E13, FEDEX..." />
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <div class="field-group">
              <label class="field-label" for="rule-biz">Phân loại Nghiệp vụ XNK</label>
              <select id="rule-biz" class="field-select">
                <option value="">-- Không bắt buộc --</option>
                ${BIZ_TABS.map(b => `<option value="${b}">${b}</option>`).join('')}
              </select>
            </div>
            <div class="field-group">
              <label class="field-label" for="rule-tag">Gán Thẻ quản lý</label>
              <select id="rule-tag" class="field-select">
                <option value="">-- Không bắt buộc --</option>
                ${TAG_TABS.filter(t => t !== 'Chưa phân loại').map(t => `<option value="${t}">${t}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="field-group">
            <label class="field-label" for="rule-note">Ghi chú quy tắc</label>
            <input id="rule-note" class="field-input" placeholder="Mô tả ngắn gọn quy tắc..." />
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-primary btn-sm" id="btn-add-rule">+ Lưu quy tắc</button>
            <button class="btn btn-secondary btn-sm" id="btn-run-rules">⚡ Chạy quy tắc trên Chưa phân loại (${unclassCount})</button>
          </div>
        </div>

        <div class="card-box">
          <h3>Cách hoạt động của Bộ nhớ quy tắc</h3>
          <p style="margin:0;color:var(--text-secondary);font-size:13px;">
            Mỗi khi có email mới từ <strong>thicckhq@gmail.com</strong> rơi vào tab <strong>Chưa phân loại</strong>, hệ thống sẽ đối chiếu <em>Từ khóa / Email ghi nhớ</em> (không phân biệt hoa thường) với Tiêu đề Email, Người gửi và Nội dung tóm tắt.
          </p>
          <p style="margin:0;color:var(--text-secondary);font-size:13px;">
            Khi khớp, email sẽ tự động được chuyển sang đúng tab trong <strong>4 nghiệp vụ XNK</strong> và gắn vào <strong>Thẻ quản lý</strong> tương ứng.
          </p>
        </div>
      </div>

      <div class="table-card" style="margin-top:4px;">
        <div class="table-header-bar">
          <div class="table-title">Danh sách Quy tắc ghi nhớ (${rules.length})</div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Từ khóa / Email ghi nhớ</th>
                <th>Phân loại XNK</th>
                <th>Thẻ quản lý</th>
                <th>Ngày học</th>
                <th>Ghi chú</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              ${
                rules.length
                  ? rulesRows
                  : '<tr><td colspan="6" class="empty-state">Chưa có quy tắc nào.</td></tr>'
              }
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderSyncView() {
    const gasUrl = localStorage.getItem(SYNC_URL_KEY) || '';
    const gasCode = `// Google Apps Script — Dán vào Extensions > Apps Script trong Sheet ${SHEET_ID}
const SHEET_ID = '${SHEET_ID}';

function doGet(e) {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const result = {};
  ss.getSheets().forEach(sh => {
    const values = sh.getDataRange().getValues();
    if (values.length > 0) {
      const headers = values[0];
      const rows = values.slice(1).map(r => {
        const obj = {};
        headers.forEach((h, i) => obj[h] = r[i]);
        return obj;
      });
      result[sh.getName()] = { headers, rows };
    }
  });
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, sheets: result }))
    .setMimeType(ContentService.MimeType.JSON);
}

function syncGmailXNK() {
  const threads = GmailApp.search('newer_than:2d', 0, 30);
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const unclass = ss.getSheetByName('Chưa phân loại');
  const existingIds = new Set(unclass.getDataRange().getValues().map(r => r[9]));
  threads.forEach(t => {
    if (existingIds.has(t.getId())) return;
    const msg = t.getMessages()[0];
    unclass.appendRow([
      new Date(), msg.getFrom(), '', msg.getPlainBody().slice(0, 140),
      '', '', '', '', t.getFirstMessageSubject(), t.getId()
    ]);
  });
}`;

    return `
      <div class="panel-grid">
        <div class="card-box">
          <h3>1. Đồng bộ trực tiếp từ Google Sheet</h3>
          <div class="info-box">
            <div><strong>Spreadsheet ID:</strong> <span class="mono">${SHEET_ID}</span></div>
            <div><strong>Tài khoản Gmail:</strong> ${GMAIL_ACCOUNT}</div>
            <div><strong>Trạng thái:</strong> Đã nạp dữ liệu snapshot từ 10 tab &amp; Gmail mới nhất</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-primary btn-sm" id="btn-sync-gviz">🔄 Kéo dữ liệu mới từ Google Sheet (GViz)</button>
            <button class="btn btn-secondary btn-sm" id="btn-reset-snapshot">↺ Khôi phục dữ liệu gốc</button>
          </div>
          <p style="margin:0;font-size:12px;color:var(--text-muted);">
            Lưu ý: Chế độ GViz hoạt động trực tiếp trên trình duyệt khi Google Sheet được mở quyền xem hoặc bạn đang đăng nhập đúng tài khoản Google trên trình duyệt.
          </p>
        </div>

        <div class="card-box">
          <h3>2. Kết nối Google Apps Script (2 chiều)</h3>
          <div class="field-group">
            <label class="field-label" for="gas-url-input">Web App URL (Apps Script)</label>
            <input id="gas-url-input" class="field-input mono" value="${escapeHtml(gasUrl)}" placeholder="https://script.google.com/macros/s/.../exec" />
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-primary btn-sm" id="btn-save-gas">Lưu URL &amp; Đồng bộ</button>
            <button class="btn btn-secondary btn-sm" id="btn-copy-gas">📋 Copy mã Apps Script</button>
          </div>
          <div class="code-block" id="gas-code-block">${escapeHtml(gasCode)}</div>
        </div>
      </div>
    `;
  }

  function renderView() {
    const meta = VIEW_META[currentView] || VIEW_META.overview;
    document.getElementById('view-title').textContent = meta.title;
    document.getElementById('view-subtitle').textContent = meta.subtitle;

    const toolbar = document.getElementById('filter-toolbar');
    toolbar.style.display = currentView === 'Quy tắc ghi nhớ' || currentView === 'sync' ? 'none' : 'flex';

    renderKPIStrip();

    const container = document.getElementById('view-container');
    if (currentView === 'Quy tắc ghi nhớ') {
      container.innerHTML = renderRulesView();
      bindRulesEvents();
      return;
    }

    if (currentView === 'sync') {
      container.innerHTML = renderSyncView();
      bindSyncEvents();
      return;
    }

    let items = [];
    if (currentView === 'overview') {
      // Deduplicate across tabs by threadId + sheet priority (prefer Biz tab)
      const all = getAllNormalizedItems();
      const map = new Map();
      for (const item of all) {
        const key = item.threadId || `${item.sheetName}:${item.index}`;
        if (!map.has(key)) {
          map.set(key, item);
        } else {
          const existing = map.get(key);
          // Merge tags and prefer business tab as primary
          const mergedTags = Array.from(new Set([...existing.tags, ...item.tags]));
          if (BIZ_TABS.includes(item.sheetName) && !BIZ_TABS.includes(existing.sheetName)) {
            item.tags = mergedTags;
            map.set(key, item);
          } else {
            existing.tags = mergedTags;
            if (!existing.bizGroup && item.bizGroup) existing.bizGroup = item.bizGroup;
          }
        }
      }
      items = Array.from(map.values());
    } else {
      items = getRows(currentView).map((r, idx) => normalizeRow(currentView, r, idx));
    }

    const filtered = filterItems(items);
    container.innerHTML = renderMainTable(filtered, meta.title);

    container.querySelectorAll('tbody tr[data-sheet]').forEach(tr => {
      tr.addEventListener('click', () => {
        openEditDrawer(tr.dataset.sheet, Number(tr.dataset.index));
      });
    });
  }

  function bindRulesEvents() {
    const addBtn = document.getElementById('btn-add-rule');
    if (addBtn) {
      addBtn.addEventListener('click', () => {
        const kw = document.getElementById('rule-keyword').value.trim();
        const biz = document.getElementById('rule-biz').value;
        const tag = document.getElementById('rule-tag').value;
        const note = document.getElementById('rule-note').value.trim();
        if (!kw) {
          showToast('Vui lòng nhập từ khóa hoặc email ghi nhớ.');
          return;
        }
        state.sheets['Quy tắc ghi nhớ'].rows.unshift({
          'Từ khóa / Email ghi nhớ': kw,
          'Phân loại XNK': biz,
          'Thẻ quản lý': tag,
          'Ngày học': getTodayStr(),
          'Ghi chú': note,
          '_source': 'local'
        });
        saveState();
        showToast(`Đã lưu quy tắc "${kw}"`);
        renderView();
      });
    }

    const runBtn = document.getElementById('btn-run-rules');
    if (runBtn) {
      runBtn.addEventListener('click', runAutoClassification);
    }

    document.querySelectorAll('[data-del-rule]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.delRule);
        state.sheets['Quy tắc ghi nhớ'].rows.splice(idx, 1);
        saveState();
        showToast('Đã xóa quy tắc.');
        renderView();
      });
    });
  }

  function runAutoClassification() {
    const rules = getRows('Quy tắc ghi nhớ');
    const unclass = getRows('Chưa phân loại');
    if (!rules.length || !unclass.length) {
      showToast('Không có email chưa phân loại hoặc chưa có quy tắc.');
      return;
    }
    let moved = 0;
    const remaining = [];

    for (const row of unclass) {
      const text = [
        row['Người gửi'],
        row['Nội dung tóm tắt'],
        row['Tiêu đề Email gốc'],
        row['Tên file đính kèm']
      ]
        .join(' ')
        .toLowerCase();

      const matched = rules.find(r => {
        const kw = (r['Từ khóa / Email ghi nhớ'] || '').trim().toLowerCase();
        return kw && text.includes(kw);
      });

      if (matched && (matched['Phân loại XNK'] || matched['Thẻ quản lý'])) {
        moved++;
        const biz = matched['Phân loại XNK'];
        const tag = matched['Thẻ quản lý'];
        if (biz && BIZ_TABS.includes(biz)) {
          state.sheets[biz].rows.unshift(buildBizRowFromUnclass(row, biz, tag));
        }
        if (tag && TAG_TABS.includes(tag) && tag !== 'Chưa phân loại') {
          state.sheets[tag].rows.unshift(buildTagRowFromUnclass(row, biz, tag));
        }
      } else {
        remaining.push(row);
      }
    }

    state.sheets['Chưa phân loại'].rows = remaining;
    saveState();
    showToast(`Đã tự động phân loại ${moved} email theo quy tắc ghi nhớ.`);
    renderView();
  }

  function buildBizRowFromUnclass(row, biz, tag) {
    const base = {
      'Ngày cập nhật': getTodayStr(),
      'Hiện trạng xử lý': 'Mới phân loại từ Gmail',
      'Việc cần làm tiếp': row['Nội dung tóm tắt'] || '',
      'Thẻ đính kèm': tag || '',
      'Tiêu đề Email gốc': row['Tiêu đề Email gốc'] || '',
      'Email Thread ID': row['Email Thread ID'] || '',
      '_source': 'local'
    };
    if (biz === '1_Export') {
      return {
        ...base,
        'Đối tác / Khách hàng': row['Người gửi'] || '',
        'Vận chuyển / Loại hình': 'Export',
        'Số Bill / Booking': row['Tên file đính kèm'] || '—',
        'Số Invoice / PXK': '—',
        'ETD / Ngày CT': row['Ngày cập nhật'] || getTodayStr(),
        'FWD / Phụ trách': 'Team XNK'
      };
    }
    if (biz === '2_Import') {
      return {
        ...base,
        'Đối tác / NXK': row['Người gửi'] || '',
        'Vận chuyển / Loại hình': 'Import',
        'Số Bill / AWB': row['Tên file đính kèm'] || '—',
        'Số Invoice / Ghi chú': '—',
        'ETA / Ngày CT': row['Ngày cập nhật'] || getTodayStr(),
        'FWD / Phụ trách': 'Team XNK'
      };
    }
    if (biz === '3_Domestic Export') {
      return {
        ...base,
        'Khách hàng / Pháp nhân nhận': row['Người gửi'] || '',
        'Loại hình': 'XKTC Nội bộ',
        'Số TK Xuất': 'Chờ đối chiếu',
        'Số PXK / Hóa đơn VAT': row['Tên file đính kèm'] || '—',
        'Ngày CT': row['Ngày cập nhật'] || getTodayStr(),
        'Phụ trách': 'Team XNK'
      };
    }
    return {
      ...base,
      'Đối tác / NXK (hoặc Pháp nhân)': row['Người gửi'] || '',
      'Loại hình': 'Nhập tại chỗ',
      'Số TK Nhập': 'Chờ kiểm tra',
      'Số PXK / Hóa đơn VAT': row['Tên file đính kèm'] || '—',
      'Ngày CT': row['Ngày cập nhật'] || getTodayStr(),
      'FWD / Phụ trách': 'Team XNK'
    };
  }

  function buildTagRowFromUnclass(row, biz, tag) {
    if (tag === 'Khác') {
      return {
        'Ngày cập nhật': getTodayStr(),
        'Loại thông báo': 'Email khác',
        'Người gửi': row['Người gửi'] || '',
        'Nội dung tóm tắt': row['Nội dung tóm tắt'] || '',
        'Trạng thái': 'Mới nhận',
        'Ghi chú': 'Phân loại từ quy tắc',
        'Tiêu đề Email gốc': row['Tiêu đề Email gốc'] || '',
        'Email Thread ID': row['Email Thread ID'] || '',
        '_source': 'local'
      };
    }
    return {
      'Ngày cập nhật': getTodayStr(),
      'Nhóm liên quan': biz || 'Chưa xác định',
      'Đối tác / Nguồn Email': row['Người gửi'] || '',
      'Nội dung chính': row['Tên file đính kèm'] || row['Nội dung tóm tắt'] || '',
      'Nội dung / Chứng từ chính': row['Tên file đính kèm'] || '',
      'Dữ liệu cần kiểm tra': row['Tên file đính kèm'] || '',
      'Phụ trách': 'Team XNK',
      'Người phụ trách / Giao cho': 'Team XNK',
      'Trạng thái': 'Mới phân loại',
      'Mức độ': 'Cần xử lý',
      'Hành động cần làm': row['Nội dung tóm tắt'] || '',
      'Tiêu đề Email gốc': row['Tiêu đề Email gốc'] || '',
      'Email Thread ID': row['Email Thread ID'] || '',
      '_source': 'local'
    };
  }

  function bindSyncEvents() {
    document.getElementById('btn-sync-gviz').addEventListener('click', syncFromGoogleSheet);
    document.getElementById('btn-reset-snapshot').addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEY);
      state = deepClone(window.XNK_INITIAL_DATA);
      saveState();
      showToast('Đã khôi phục dữ liệu snapshot gốc.');
      renderView();
    });
    document.getElementById('btn-save-gas').addEventListener('click', async () => {
      const url = document.getElementById('gas-url-input').value.trim();
      localStorage.setItem(SYNC_URL_KEY, url);
      if (!url) {
        showToast('Đã xóa Web App URL.');
        return;
      }
      try {
        showToast('Đang kết nối Apps Script...');
        const res = await fetch(url);
        const data = await res.json();
        if (data && data.ok && data.sheets) {
          for (const [k, v] of Object.entries(data.sheets)) {
            if (state.sheets[k]) {
              state.sheets[k].rows = (v.rows || []).map(r => ({ ...r, _source: 'sheet' }));
            }
          }
          saveState();
          showToast('Đồng bộ 2 chiều từ Apps Script thành công!');
          renderView();
        } else {
          showToast('Phản hồi Apps Script không hợp lệ.');
        }
      } catch (err) {
        showToast('Không thể kết nối Apps Script (kiểm tra quyền Anyone/CORS).');
      }
    });
    document.getElementById('btn-copy-gas').addEventListener('click', () => {
      const code = document.getElementById('gas-code-block').textContent;
      navigator.clipboard.writeText(code).then(() => showToast('Đã copy mã Apps Script!'));
    });
  }

  async function syncFromGoogleSheet() {
    showToast('Đang đồng bộ từ Google Sheet...');
    let updatedTabs = 0;
    for (const tab of ALL_SHEETS) {
      try {
        const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(tab)}`;
        const res = await fetch(url);
        if (!res.ok) continue;
        const text = await res.text();
        const match = text.match(/google\.visualization\.Query\.setResponse\(([\s\S]*)\);?/);
        if (!match) continue;
        const json = JSON.parse(match[1]);
        const cols = (json.table.cols || []).map(c => c.label || c.id);
        const rows = (json.table.rows || []).map(r => {
          const obj = { _source: 'sheet' };
          (r.c || []).forEach((cell, i) => {
            if (cols[i]) {
              obj[cols[i]] = cell ? (cell.f || cell.v || '') : '';
            }
          });
          return obj;
        });
        if (cols.length) {
          state.sheets[tab] = { headers: cols, rows };
          updatedTabs++;
        }
      } catch {
        // Ignore CORS/auth errors per tab
      }
    }
    if (updatedTabs > 0) {
      saveState();
      showToast(`Đã đồng bộ trực tiếp ${updatedTabs} tab từ Google Sheet!`);
      renderView();
    } else {
      showToast('Sheet đang ở chế độ riêng tư — đang dùng snapshot đồng bộ sẵn (hoặc dùng Apps Script).');
    }
  }

  // Drawer: Edit / Classify / Add
  function openEditDrawer(sheetName, index) {
    const row = getRows(sheetName)[index];
    if (!row) return;
    const norm = normalizeRow(sheetName, row, index);
    drawerCtx = { mode: 'edit', sheetName, index, row: deepClone(row), norm };

    document.getElementById('drawer-title').textContent = norm.partner;
    document.getElementById('drawer-subtitle').textContent = `${sheetName} • Thread: ${norm.threadId || 'N/A'}`;

    const gmailBtn = document.getElementById('drawer-gmail-link');
    if (norm.threadId) {
      gmailBtn.style.display = 'inline-flex';
      gmailBtn.href = `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(norm.threadId)}`;
    } else {
      gmailBtn.style.display = 'none';
    }
    document.getElementById('drawer-delete-btn').style.display = 'inline-flex';

    const body = document.getElementById('drawer-body');
    body.innerHTML = `
      <div class="info-box">
        <div><strong>Tiêu đề Email gốc:</strong> ${escapeHtml(norm.subject)}</div>
        <div><strong>Chứng từ:</strong> <span class="mono">${escapeHtml(norm.docRef)}</span> ${norm.subDoc ? `(${escapeHtml(norm.subDoc)})` : ''}</div>
        <div><strong>Ngày cập nhật:</strong> ${escapeHtml(norm.date)}</div>
      </div>

      <div class="field-group">
        <label class="field-label" for="ed-biz">Nghiệp vụ XNK</label>
        <select id="ed-biz" class="field-select">
          <option value="">-- Chưa chọn --</option>
          ${BIZ_TABS.map(b => `<option value="${b}" ${norm.bizGroup === b ? 'selected' : ''}>${b}</option>`).join('')}
        </select>
      </div>

      <div class="field-group">
        <span class="field-label">Thẻ quản lý</span>
        <div class="checkbox-pills">
          ${TAG_TABS.filter(t => t !== 'Chưa phân loại')
            .map(
              t => `
            <label class="pill-check">
              <input type="checkbox" name="ed-tags" value="${escapeHtml(t)}" ${norm.tags.includes(t) ? 'checked' : ''} />
              <span>${escapeHtml(t)}</span>
            </label>`
            )
            .join('')}
        </div>
      </div>

      <div class="field-group">
        <label class="field-label" for="ed-owner">FWD / Người phụ trách</label>
        <input id="ed-owner" class="field-input" value="${escapeHtml(norm.owner === '—' ? '' : norm.owner)}" />
      </div>

      <div class="field-group">
        <label class="field-label" for="ed-status">Hiện trạng xử lý</label>
        <input id="ed-status" class="field-input" value="${escapeHtml(norm.status)}" />
      </div>

      <div class="field-group">
        <label class="field-label" for="ed-next">Việc cần làm tiếp / Hành động</label>
        <textarea id="ed-next" class="field-textarea">${escapeHtml(norm.nextAction === '—' ? '' : norm.nextAction)}</textarea>
      </div>

      <div class="info-box" style="background:#f0f9ff;border-color:#bae6fd;">
        <label class="field-label" for="ed-rule-kw" style="color:#0369a1;">🧠 Ghi nhớ quy tắc tự động (tùy chọn)</label>
        <input id="ed-rule-kw" class="field-input" value="${escapeHtml(row['Từ khóa ghi nhớ'] || '')}" placeholder="Nhập từ khóa/email để ghi nhớ cho lần sau..." />
      </div>
    `;

    openDrawerElement();
  }

  function openAddDrawer() {
    drawerCtx = { mode: 'add' };
    document.getElementById('drawer-title').textContent = 'Thêm hồ sơ / Email XNK mới';
    document.getElementById('drawer-subtitle').textContent = `Đồng bộ cục bộ • ${GMAIL_ACCOUNT}`;
    document.getElementById('drawer-gmail-link').style.display = 'none';
    document.getElementById('drawer-delete-btn').style.display = 'none';

    const defaultBiz = BIZ_TABS.includes(currentView) ? currentView : '1_Export';
    document.getElementById('drawer-body').innerHTML = `
      <div class="field-group">
        <label class="field-label" for="add-biz">Nghiệp vụ XNK</label>
        <select id="add-biz" class="field-select">
          ${BIZ_TABS.map(b => `<option value="${b}" ${b === defaultBiz ? 'selected' : ''}>${b}</option>`).join('')}
        </select>
      </div>
      <div class="field-group">
        <label class="field-label" for="add-partner">Đối tác / Khách hàng / NXK</label>
        <input id="add-partner" class="field-input" placeholder="VD: SEOJIN VINA / SHANGHAI ALLIED..." />
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <div class="field-group">
          <label class="field-label" for="add-doc">Số Bill / AWB / TK</label>
          <input id="add-doc" class="field-input" placeholder="VD: AWB 8035269701" />
        </div>
        <div class="field-group">
          <label class="field-label" for="add-inv">Invoice / PXK / VAT</label>
          <input id="add-inv" class="field-input" placeholder="VD: PXK 00000446" />
        </div>
      </div>
      <div class="field-group">
        <label class="field-label" for="add-owner">FWD / Phụ trách</label>
        <input id="add-owner" class="field-input" placeholder="VD: Ngọc Trâm / Dasuka" />
      </div>
      <div class="field-group">
        <label class="field-label" for="add-status">Hiện trạng xử lý</label>
        <input id="add-status" class="field-input" value="Mới tiếp nhận" />
      </div>
      <div class="field-group">
        <label class="field-label" for="add-next">Việc cần làm tiếp</label>
        <textarea id="add-next" class="field-textarea" placeholder="Mô tả bước xử lý tiếp theo..."></textarea>
      </div>
      <div class="field-group">
        <label class="field-label" for="add-subject">Tiêu đề Email gốc</label>
        <input id="add-subject" class="field-input" placeholder="Tiêu đề email..." />
      </div>
      <div class="field-group">
        <label class="field-label" for="add-thread">Email Thread ID (nếu có)</label>
        <input id="add-thread" class="field-input mono" placeholder="VD: 1a2c567da3852965" />
      </div>
    `;
    openDrawerElement();
  }

  function openDrawerElement() {
    const el = document.getElementById('detail-drawer');
    el.classList.add('open');
    el.setAttribute('aria-hidden', 'false');
  }

  function closeDrawer() {
    const el = document.getElementById('detail-drawer');
    el.classList.remove('open');
    el.setAttribute('aria-hidden', 'true');
    drawerCtx = null;
  }

  function saveDrawer() {
    if (!drawerCtx) return;

    if (drawerCtx.mode === 'add') {
      const biz = document.getElementById('add-biz').value;
      const partner = document.getElementById('add-partner').value.trim() || 'Chưa rõ đối tác';
      const doc = document.getElementById('add-doc').value.trim() || '—';
      const inv = document.getElementById('add-inv').value.trim() || '—';
      const owner = document.getElementById('add-owner').value.trim() || 'Team XNK';
      const status = document.getElementById('add-status').value.trim();
      const next = document.getElementById('add-next').value.trim();
      const subject = document.getElementById('add-subject').value.trim() || partner;
      const threadId = document.getElementById('add-thread').value.trim();

      const newRow = buildBizRowFromUnclass(
        {
          'Người gửi': partner,
          'Tên file đính kèm': doc,
          'Nội dung tóm tắt': next,
          'Tiêu đề Email gốc': subject,
          'Email Thread ID': threadId
        },
        biz,
        'Quản lý giao việc'
      );
      if (newRow['Số Invoice / PXK'] !== undefined) newRow['Số Invoice / PXK'] = inv;
      if (newRow['Số Invoice / Ghi chú'] !== undefined) newRow['Số Invoice / Ghi chú'] = inv;
      if (newRow['Số PXK / Hóa đơn VAT'] !== undefined) newRow['Số PXK / Hóa đơn VAT'] = inv;
      if (newRow['FWD / Phụ trách'] !== undefined) newRow['FWD / Phụ trách'] = owner;
      if (newRow['Phụ trách'] !== undefined) newRow['Phụ trách'] = owner;
      newRow['Hiện trạng xử lý'] = status;

      state.sheets[biz].rows.unshift(newRow);
      saveState();
      closeDrawer();
      showToast(`Đã thêm hồ sơ mới vào ${biz}`);
      renderView();
      return;
    }

    const { sheetName, index, row } = drawerCtx;
    const biz = document.getElementById('ed-biz').value;
    const selectedTags = Array.from(document.querySelectorAll('input[name="ed-tags"]:checked')).map(i => i.value);
    const owner = document.getElementById('ed-owner').value.trim();
    const status = document.getElementById('ed-status').value.trim();
    const next = document.getElementById('ed-next').value.trim();
    const ruleKw = document.getElementById('ed-rule-kw').value.trim();

    // Update fields on existing row
    if ('FWD / Phụ trách' in row) row['FWD / Phụ trách'] = owner;
    else if ('Phụ trách' in row) row['Phụ trách'] = owner;
    else if ('Người phụ trách / Giao cho' in row) row['Người phụ trách / Giao cho'] = owner;

    if ('Hiện trạng xử lý' in row) row['Hiện trạng xử lý'] = status;
    else if ('Trạng thái' in row) row['Trạng thái'] = status;
    else if ('Mức độ' in row) row['Mức độ'] = status;

    if ('Việc cần làm tiếp' in row) row['Việc cần làm tiếp'] = next;
    else if ('Hành động cần làm' in row) row['Hành động cần làm'] = next;
    else if ('Ghi chú' in row) row['Ghi chú'] = next;

    row['Thẻ đính kèm'] = selectedTags.join(', ');
    row['Ngày cập nhật'] = getTodayStr();
    row._source = 'local';

    if (sheetName === 'Chưa phân loại' && (biz || selectedTags.length)) {
      // Move out of Chưa phân loại
      state.sheets['Chưa phân loại'].rows.splice(index, 1);
      if (biz && BIZ_TABS.includes(biz)) {
        const bRow = buildBizRowFromUnclass(row, biz, selectedTags.join(', '));
        bRow['Hiện trạng xử lý'] = status;
        bRow['Việc cần làm tiếp'] = next;
        state.sheets[biz].rows.unshift(bRow);
      }
      for (const tg of selectedTags) {
        if (TAG_TABS.includes(tg)) {
          const tRow = buildTagRowFromUnclass(row, biz, tg);
          tRow['Trạng thái'] = status;
          tRow['Hành động cần làm'] = next;
          state.sheets[tg].rows.unshift(tRow);
        }
      }
    } else {
      state.sheets[sheetName].rows[index] = row;
    }

    if (ruleKw) {
      state.sheets['Quy tắc ghi nhớ'].rows.unshift({
        'Từ khóa / Email ghi nhớ': ruleKw,
        'Phân loại XNK': biz,
        'Thẻ quản lý': selectedTags[0] || '',
        'Ngày học': getTodayStr(),
        'Ghi chú': `Học từ: ${row['Tiêu đề Email gốc'] || ''}`.slice(0, 80),
        '_source': 'local'
      });
    }

    saveState();
    closeDrawer();
    showToast(ruleKw ? 'Đã lưu thay đổi & ghi nhớ quy tắc mới!' : 'Đã lưu thay đổi!');
    renderView();
  }

  function deleteDrawerRow() {
    if (!drawerCtx || drawerCtx.mode !== 'edit') return;
    state.sheets[drawerCtx.sheetName].rows.splice(drawerCtx.index, 1);
    saveState();
    closeDrawer();
    showToast('Đã xóa dòng khỏi danh sách.');
    renderView();
  }

  function switchView(viewName) {
    currentView = viewName;
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    document.getElementById('sidebar').classList.remove('open');
    renderView();
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `xnk-email-dashboard-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    showToast('Đã xuất file JSON dữ liệu.');
  }

  function init() {
    updateSidebarCounts();
    updateLastSyncLabel();

    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    document.getElementById('btn-menu-toggle').addEventListener('click', () => {
      document.getElementById('sidebar').classList.toggle('open');
    });

    ['search-input', 'filter-biz', 'filter-tag', 'filter-source'].forEach(id => {
      const el = document.getElementById(id);
      el.addEventListener('input', renderView);
      el.addEventListener('change', renderView);
    });

    document.getElementById('btn-reset-filters').addEventListener('click', () => {
      document.getElementById('search-input').value = '';
      document.getElementById('filter-biz').value = '';
      document.getElementById('filter-tag').value = '';
      document.getElementById('filter-source').value = '';
      renderView();
    });

    document.getElementById('btn-sync-sheet').addEventListener('click', syncFromGoogleSheet);
    document.getElementById('btn-export-json').addEventListener('click', exportJson);
    document.getElementById('btn-add-record').addEventListener('click', openAddDrawer);
    document.getElementById('btn-close-drawer').addEventListener('click', closeDrawer);
    document.getElementById('btn-cancel-drawer').addEventListener('click', closeDrawer);
    document.getElementById('btn-save-drawer').addEventListener('click', saveDrawer);
    document.getElementById('drawer-delete-btn').addEventListener('click', deleteDrawerRow);
    document.getElementById('detail-drawer').addEventListener('click', e => {
      if (e.target.id === 'detail-drawer') closeDrawer();
    });

    renderView();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
