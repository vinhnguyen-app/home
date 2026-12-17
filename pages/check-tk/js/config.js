/*
 * Cấu hình đối chiếu TKX-N.
 * Chuyển từ sheet "Setting" (A2:F34) và các quy tắc tô màu của sheet "Check TKX-N".
 * Sửa file này khi mẫu tờ khai thay đổi vị trí ô hoặc khi đổi giá trị chuẩn.
 *
 * tkx / tkn: ô nguồn trên sheet đầu tiên của file tờ khai (để trống = không lấy).
 * tkxFn / tknFn: tên phép biến đổi (xem TRANSFORMS trong core.js).
 */
(function (root) {
  const CONFIG = {
    // ---- Phần đầu tờ khai: thứ tự giống cột B..AG của sheet Check TKX-N ----
    header: [
      { key: 'loaiHinh',  label: 'Loại hình',         tkx: 'L6',  tkn: 'P6',  tkxFn: 'left3',  tknFn: 'left3' },
      { key: 'ptvc',      label: 'Mã PTVC',           tkx: 'L6',  tkn: 'P6',  tkxFn: 'right1', tknFn: 'ptvcTKN' },
      { key: 'soHD',      label: 'Số HĐ',             tkx: 'R49', tkn: 'J41', tkxFn: 'text',   tknFn: 'soHDTKN' },
      { key: 'ngayHD',    label: 'Ngày HĐ',           tkx: 'S51', tkn: 'J43', tkxFn: 'left10', tknFn: 'left10' },
      { key: 'stk',       label: 'Số TK',             tkx: 'E4',  tkn: 'E4',  tkxFn: 'text',   tknFn: 'text' },
      { key: 'ngayTK',    label: 'Ngày TK',           tkx: 'F8',  tkn: 'G8' },
      { key: 'maNXK',     label: 'Mã NXK / Mã NNK',   tkx: 'F13', tkn: 'H10' },
      { key: 'tenNXK',    label: 'Tên NXK / Tên NNK', tkx: 'F14', tkn: 'H11' },
      { key: 'tenNNK',    label: 'Tên NNK / Tên NXK', tkx: 'F30', tkn: 'H23' },
      { key: 'diaChi',    label: 'Địa chỉ',           tkx: 'F33', tkn: 'H14', tkxFn: 'diaChiTKX' },
      { key: 'maNuoc',    label: 'Mã nước',           tkx: 'F35', tkn: 'H27' },
      { key: 'vanDon',    label: 'Số vận đơn (2 số đầu)', tkx: 'H39', tkn: 'D31', tkxFn: 'left2', tknFn: 'left2' },
      { key: 'kien',      label: 'Số kiện',           tkx: 'H40', tkn: 'K36', tkxFn: 'num',    tknFn: 'num' },
      { key: 'dvtKien',   label: 'ĐVT kiện',          tkx: 'M40', tkn: 'P36' },
      { key: 'trongLuong',label: 'Trọng lượng',       tkx: 'H41', tkn: 'K37', tkxFn: 'num',    tknFn: 'num' },
      { key: 'dvtTL',     label: 'ĐVT trọng lượng',   tkx: 'M41', tkn: 'P37' },
      { key: 'ddLK',      label: 'ĐĐ lưu kho',        tkx: '',    tkn: 'U30' },
      { key: 'tenDDLK',   label: 'Tên ĐĐ lưu kho',    tkx: '',    tkn: 'Z30' },
      { key: 'ddNhan',    label: 'ĐĐ nhận / dỡ hàng', tkx: 'I43', tkn: 'U31' },
      { key: 'tenDDNhan', label: 'Tên ĐĐ nhận / dỡ hàng', tkx: 'M43', tkn: 'Z31' },
      { key: 'ddXep',     label: 'ĐĐ xếp hàng',       tkx: 'I44', tkn: 'U32' },
      { key: 'tenDDXep',  label: 'Tên ĐĐ xếp hàng',   tkx: 'M44', tkn: 'Z32' },
      { key: 'phuongTien',label: 'Phương tiện VC',    tkx: 'M45', tkn: 'Z34' },
      { key: 'khsh',      label: 'Ký hiệu số hiệu',   tkx: 'H47', tkn: 'U36' },
      { key: 'plHD',      label: 'PL hóa đơn',        tkx: 'P49', tkn: 'J41', tknFn: 'left1' },
      { key: 'pttt',      label: 'PTTT',              tkx: 'S52', tkn: 'J44' },
      { key: 'term',      label: 'Điều kiện giá - Mã tiền', tkx: 'Q53', tkn: 'J45', tknFn: 'termTKN' },
      { key: 'plGia',     label: 'PL giá HĐ',         tkx: 'AA53', tkn: 'J45', tknFn: 'left1' },
      { key: 'tongTriGia',label: 'Tổng trị giá',      tkx: 'U54', tkn: 'P45', tkxFn: 'num',    tknFn: 'num' },
      { key: 'ghiChu',    label: 'Ghi chú',           tkx: 'F64', tkn: 'G85' },
      { key: 'qlnb',      label: 'Số QLNB',           tkx: 'I66', tkn: 'K87' },
      // TKX: tìm nhãn ở cột D rồi lấy cột K cùng dòng (giống VBA)
      // ---- Chỉ dùng ở tab Import - Oversea (only: 'oversea') ----
      { key: 'vanDonFull', label: 'Số vận đơn',         tkx: '',    tkn: 'D31', only: 'oversea' },
      { key: 'ngayDen',    label: 'Ngày hàng đến',      tkx: '',    tkn: 'U35', only: 'oversea' },
      { key: 'incoterm',   label: 'Điều kiện giá',      tkx: '',    tkn: 'J45', tknFn: 'incotermTKN', only: 'oversea' },
      { key: 'currency',   label: 'Mã tiền hóa đơn',    tkx: '',    tkn: 'J45', tknFn: 'currencyTKN', only: 'oversea' },
      { key: 'freight',    label: 'Phí vận chuyển',     tkx: '',    tkn: 'L55', tknFn: 'num', only: 'oversea' },
      { key: 'freightCur', label: 'Mã tiền phí VC',     tkx: '',    tkn: 'I55', tknFn: 'currencyTKN', only: 'oversea' },
      { key: 'insurance',  label: 'Phí bảo hiểm',       tkx: '',    tkn: 'V56', tknFn: 'num', only: 'oversea' },
      { key: 'tyGia',      label: 'Tỷ giá tính thuế',   tkx: '',    tkn: 'AB70', tknFn: 'num', only: 'oversea' },
      { key: 'dichBT',    label: 'Đích bảo thuế',     tkx: { findLabel: 'Địa điểm đích cho vận chuyển bảo thuế', inCol: 'D', takeCol: 'K' }, tkn: 'L132' },
    ],

    // Ô chứa tổng số dòng hàng
    lineCount: { tkx: 'Z61', tkn: 'AF75' },

    // ---- Thông tin mặc định của Doanh nghiệp ----
    // Giá trị dưới đây chỉ là dự phòng. Bản chính lưu trên Firestore: settings/check-tk { company: {...} },
    // Admin sửa ở trang Admin > Cài đặt hệ thống. Khi tải xong, giá trị Firestore ghi đè lên đây (xem applyCompany).
    // Để trống một trường = không kiểm tra trường đó.
    companyFields: [
      { key: 'mst',         label: 'Mã số thuế' },
      { key: 'tenDN',       label: 'Tên DN nhập khẩu' },
      { key: 'diaChiDN',    label: 'Địa chỉ DN nhập khẩu' },
      { key: 'maNuoc',      label: 'Mã nước nhập khẩu' },
      { key: 'maDDLuuKho',  label: 'Mã địa điểm lưu kho' },
      { key: 'tenDDLuuKho', label: 'Tên địa điểm lưu kho' },
      { key: 'maDDDoHang',  label: 'Mã địa điểm dỡ hàng' },
      { key: 'tenDDDoHang', label: 'Tên địa điểm dỡ hàng' },
      { key: 'dichBT',      label: 'Đích bảo thuế' },
    ],
    company: {
      mst: '2300864773',
      tenDN: 'CÔNG TY TNHH SEOJIN VINA',
      diaChiDN: 'Đường TS3, KCN Tiên Sơn (TĐ: Cty Viglacera), xã Đại Đồng, Thành phố Bắc Ninh, Việt Nam',
      maNuoc: 'VN',
      maDDLuuKho: '',
      tenDDLuuKho: '',
      maDDDoHang: 'VNZZZ',
      tenDDDoHang: 'CONG TY TNHH SEOJIN VINA',
      dichBT: '18A3CA3',
    },

    // ---- Giá trị chuẩn (định dạng có điều kiện trên Check TKX-N) ----
    // Các trường lấy từ company được applyCompany() điền vào: maNuoc, ddNhan, dichBT, maNNK_TKN,
    // tenNNK_TKN, diaChi_TKN, tenDDNhan_TKN, ddLK_TKN, tenDDLK_TKN.
    expected: {
      ptvc: '9',
      plHD: 'B',
      plGia: 'A',
      ddXep: 'VNZZZ',
      vanDonTKX: ['12', '13'],
      vanDonTKN: ['11', '13'],
      qlnbTKX_PTVC9: '#&XKPTQ',
      qlnbTKN_prefix: '#&NKPTQ#&',
      // Danh sách địa chỉ Seojin hợp lệ trên TKX (Setting H3:H14), so không dấu, không phân biệt hoa thường
      diaChiTKX: [
        'DUONG TS3 KCN TIEN SON (TD: CTY VIGLACERA) XA DAI DONG BAC NINH',
        'DUONG TS3 KCN TIEN SON (TD: CTY VIGLACERA) XA DAI DONG, THANH PHO BAC NINH, VIET NAM',
        'DUONG TS3, KCN TIEN SON (TD: CTY VIGLACERA) XA DAI DONG THANH PHO BAC NINH, VIET NAM',
        'DUONG TS3, KCN TIEN SON (TD: CTY VIGLACERA) XA DAI DONG TP BAC NINH, VIET NAM',
        'DUONG TS3, KCN TIEN SON (TD: CTY VIGLACERA), XA DAI DONG THANH PHO BAC NINH VIET NAM',
        'DUONG TS3, KCN TIEN SON (TD: CTY VIGLACERA),XA DAI DONG, TP BAC NINH VIET NAM',
        'DUONG TS3, KHU CONG NGHIEP TIEN SON (TD: CTY VIGLACERA), XA DAI DONG TINH BAC NINH VIET NAM',
        'DUONG TS3,, KCN TIEN SON (TD: CTY VIGLACERA), XA DAI DONG THANH PHO BAC NINH, VIET NAM',
        'DUONG TS3, KCN TIEN SON (TD: CTY VIGLACERA), XA DAI DONG, THANH PHO BAC NINH, VIET NAM',
        'DUONG TS3, KCN TIEN SON (TD: CTY VIGLACERA) XA DAI DONG, TP BAC NINH VIET NAM',
        'DUONG TS3, KCN TIEN SON (TD: CTY VIGLACERA), XA DAI DONG TP BAC NINH VIET NAM',
        'DUONG TS3, KCN TIEN SON (TD: CTY VIGLACERA) XA DAI DONG TP BAC NINH VIET NAM',
      ],
    },

    // Mẫu email (ô N1, O1 cũ)
    emails: [
      { label: 'Gửi Dasuka', text: 'Dear Dasuka team,\nTK nháp OK\n' },
      { label: 'Gửi Hoài', text: 'Dear Hoài,\nTK nháp OK' },
    ],

    // ---- Google Sheet (đồng bộ danh mục) ----
    // Link 3 sheet lưu trên Firestore settings/check-tk { sheets: { plan, mes, npl } } (Admin sửa ở trang Admin),
    // không ghi trong mã nguồn. Sheet phải chia sẻ "Bất kỳ ai có đường liên kết đều xem được".
    // Cột tìm theo tên tiêu đề; cột kiểu ngày/số Google không trả tiêu đề nên có thêm cột dự phòng (col).
    sheets: {
      plan: { label: 'Kế hoạch', cols: {
        mst: { name: 'MST', col: 'B' }, tenNXK: { name: 'Tên NXK', col: 'C' }, stk: { name: 'CD export No.', col: 'D' },
        lhX: { name: 'LH', col: 'E' }, ngayTKX: { name: 'CD date', col: 'F' }, vatNo: { name: 'VAT No.', col: 'G' },
        vatDate: { name: 'VAT date', col: 'H' }, reqType: { name: 'Request CD type', col: 'J' }, note: { name: 'Note', col: 'K' },
        impNo: { name: 'Imp CD No.', col: 'N' },
      } },
      mes: { label: 'Quy đổi Code MES', cols: {
        mes: { name: 'CODEMES', col: 'B' }, npl: { name: 'MãNPL', col: 'C' }, type: { name: 'Loại hình', col: 'D' }, name: { name: 'Tên tiếng việt', col: 'E' },
      } },
      planImp: { label: 'Kế hoạch nhập (Oversea)', cols: {
        transport: { name: 'Vận chuyển', col: 'B' }, eta: { name: 'ETA', col: 'C' }, tenNXK: { name: 'Tên NXK', col: 'D' },
        bill: { name: 'Bill No', col: 'E' }, billDate: { name: 'Bill date', col: 'F' }, invoice: { name: 'Invoice No.', col: 'G' },
        invDate: { name: 'Invoice date', col: 'H' }, term: { name: 'Term', col: 'I' }, carrier: { name: 'Đối tác vận tải', col: 'J' },
        reqType: { name: 'Loại hình yêu cầu', col: 'K' }, note: { name: 'Note', col: 'N' },
      } },
      npl: { label: 'Danh mục NVL', cols: {
        code: { name: 'Mã', col: 'B' }, name: { name: 'Tên', col: 'C' }, unit: { name: 'Đơn vị tính', col: 'D' }, hs: { name: 'Mã HS', col: 'E' },
      } },
    },

    // ---- File tham chiếu (tùy chọn): chính file "Vina - Check TK XNK.xlsb" ----
    reference: {
      npl: { sheet: 'NPL', headerRow: 2, code: 'B', name: 'C', unit: 'D', hs: 'E' },
      tracking: { sheet: 'NK TaiCho', stk: 'B', expectedType: 'H', impNo: 'L' },
    },
  };

  /** Chép thông tin DN (từ Firestore hoặc mặc định) vào các giá trị chuẩn dùng để đối chiếu. */
  CONFIG.applyCompany = function (company) {
    const c = Object.assign({}, CONFIG.company);
    if (company) for (const f of CONFIG.companyFields) if (company[f.key] !== undefined && company[f.key] !== null) c[f.key] = String(company[f.key]).trim();
    CONFIG.company = c;
    Object.assign(CONFIG.expected, {
      maNNK_TKN: c.mst,
      tenNNK_TKN: c.tenDN,
      diaChi_TKN: c.diaChiDN,
      maNuoc: c.maNuoc,
      ddLK_TKN: c.maDDLuuKho,
      tenDDLK_TKN: c.tenDDLuuKho,
      ddNhan: c.maDDDoHang,
      tenDDNhan_TKN: c.tenDDDoHang,
      dichBT: c.dichBT,
    });
    return c;
  };
  CONFIG.applyCompany();

  root.CHECKTK_CONFIG = CONFIG;
  if (typeof module !== 'undefined') module.exports = CONFIG;
})(typeof window !== 'undefined' ? window : globalThis);
