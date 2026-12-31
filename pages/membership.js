// Dùng chung cho chon-trang.html và pages/guard.js:
// kết nối Firestore, đọc phiên đăng nhập, đọc danh sách usercode và gói theo từng usercode.
import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyBbcGleQ0z1thJ8Ya0nlr-F2zOeW8IWAuo",
  authDomain: "doanvinh-ap.firebaseapp.com",
  projectId: "doanvinh-ap",
  storageBucket: "doanvinh-ap.firebasestorage.app",
  messagingSenderId: "278293855243",
  appId: "1:278293855243:web:0cfad5d9a197ee5ca1db0e",
  measurementId: "G-NWQF9PHF3B"
};

export const db = getFirestore(getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG));

// Đường dẫn tuyệt đối tính từ thư mục gốc của site (nơi có index.html)
const SITE_ROOT = new URL('../', import.meta.url);
export const siteUrl = path => new URL(path, SITE_ROOT).href;
export const pageUrl = code => siteUrl(`pages/${code}.html`);

export const DEFAULT_FEATURES = [
  { key: 'thong-bao', name: 'Xem thông báo', tier: 'free' },
  { key: 'ho-so', name: 'Hồ sơ cá nhân', tier: 'free' },
  { key: 'bao-cao', name: 'Báo cáo nâng cao', tier: 'premium' },
  { key: 'xuat-file', name: 'Xuất Excel / PDF', tier: 'premium' },
  { key: 'ho-tro-uu-tien', name: 'Hỗ trợ ưu tiên', tier: 'premium' }
];

// Phiên đăng nhập lưu theo tab (sessionStorage) + 1 bản dùng chung giữa các tab (localStorage, hết hạn sau 12 giờ),
// để mở ứng dụng ở tab mới (Ctrl+click, link target=_blank) không bị quay về trang đăng nhập.
const SHARED_KEY = 'aurora_session_shared';
const SHARED_MAX_AGE = 12 * 60 * 60 * 1000;
function readShared() {
  try {
    const s = JSON.parse(localStorage.getItem(SHARED_KEY) || 'null');
    if (s && s.username && Date.now() - (s.loginAt || 0) < SHARED_MAX_AGE) return s;
    localStorage.removeItem(SHARED_KEY);
  } catch (e) {}
  return null;
}
export function getSession() {
  let s = null;
  try { s = JSON.parse(sessionStorage.getItem('aurora_session') || 'null'); } catch (e) {}
  if (!s || !s.username) {
    s = readShared();
    if (s) try { sessionStorage.setItem('aurora_session', JSON.stringify(s)); } catch (e) {}
  }
  return s;
}
export function setSession(patch) {
  const s = { ...(getSession() || {}), ...patch };
  sessionStorage.setItem('aurora_session', JSON.stringify(s));
  try { localStorage.setItem(SHARED_KEY, JSON.stringify(s)); } catch (e) {}
  return s;
}
export function logout() {
  try { sessionStorage.removeItem('aurora_session'); localStorage.removeItem(SHARED_KEY); } catch (e) {}
  window.location.replace(siteUrl('index.html'));
}

export const isAdmin = u => !!u && (u.isadmin === true || String(u.isadmin).toLowerCase() === 'true');

// Danh sách đăng ký theo usercode: [{ code, plan, planStartAt, planExpiresAt, premiumFeatures }]
// Hỗ trợ dữ liệu cũ chỉ có 1 trường usercode + plan ở cấp user.
export function getMemberships(u) {
  const norm = (code, m) => ({
    code: String(code).toLowerCase(),
    plan: m && m.plan === 'premium' ? 'premium' : 'free',
    planStartAt: (m && m.planStartAt) || '',
    planExpiresAt: (m && m.planExpiresAt) || '',
    premiumFeatures: m && Array.isArray(m.premiumFeatures) ? m.premiumFeatures : [],
    freeExpiresAt: (m && m.freeExpiresAt) || ''   // hạn dùng gói Free; trống = không giới hạn
  });
  let list = [];
  if (u && u.memberships && typeof u.memberships === 'object') list = Object.entries(u.memberships).map(([c, m]) => norm(c, m));
  else if (u && (u.usercode || u.userCode)) list = [norm(u.usercode || u.userCode, u)];
  return list.sort((a, b) => a.code.localeCompare(b.code));
}

export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const fmtDay = s => s ? s.split('-').reverse().join('/') : '';

const daysTo = d => Math.ceil((new Date(d + 'T23:59:59') - new Date()) / 86400000);

// Trạng thái gói của 1 đăng ký, kèm số ngày còn lại:
//   'active'  Premium còn hạn
//   'free'    đang dùng Free (chưa từng/không phải Premium)
//   'expired' hết Premium, vẫn dùng Free
//   'locked'  hết hạn Free và không còn Premium -> không được vào web này
export function planInfo(m) {
  const today = todayStr();
  if (m && m.plan === 'premium' && (!m.planExpiresAt || m.planExpiresAt >= today)) {
    const daysLeft = m.planExpiresAt ? daysTo(m.planExpiresAt) : null;
    return { state: 'active', daysLeft, text: m.planExpiresAt ? `Premium đến ${fmtDay(m.planExpiresAt)}` : 'Premium (không giới hạn)' };
  }
  if (m && m.freeExpiresAt && m.freeExpiresAt < today) return { state: 'locked', daysLeft: 0, text: `Hết hạn sử dụng ${fmtDay(m.freeExpiresAt)}` };
  const freeLeft = m && m.freeExpiresAt ? daysTo(m.freeExpiresAt) : null;
  const freeText = m && m.freeExpiresAt ? `Free đến ${fmtDay(m.freeExpiresAt)}` : 'Free';
  if (m && m.plan === 'premium') return { state: 'expired', daysLeft: freeLeft, text: `Premium hết hạn ${fmtDay(m.planExpiresAt)} · ${freeText}` };
  return { state: 'free', daysLeft: freeLeft, text: freeText };
}

// Mọi usercode đều đã hết hạn Free -> tài khoản phải bị khóa
export const allLocked = list => list.length > 0 && list.every(m => planInfo(m).state === 'locked');

export async function loadUser(username) {
  const snap = await getDoc(doc(db, 'users', String(username).toLowerCase()));
  return snap.exists() ? snap.data() : null;
}
export async function loadFeatureCatalog() {
  try {
    const snap = await getDoc(doc(db, 'settings', 'features'));
    if (snap.exists() && Array.isArray(snap.data().features)) return snap.data().features;
  } catch (e) { console.warn('Không đọc được danh mục chức năng', e); }
  return DEFAULT_FEATURES;
}

// Danh mục ứng dụng (settings/apps): mỗi usercode là 1 ứng dụng web có tên và mô tả.
// Trả về map { code: { name, description } }
// Ứng dụng có sẵn trong repo, luôn có trong danh mục (settings/apps có thể ghi đè tên, mô tả)
const BUILTIN_APPS = {
  'cham-cong': { name: 'Chấm công', description: 'Bảng chấm công cá nhân theo tháng: giờ công, OT, ca đêm, ngày lễ, hệ số' },
  'tach-phieu-nhap-kho': { name: 'Tách phiếu nhập kho', description: 'Đọc PDF scan phiếu nhập kho (Gemini / Claude / nhập tay) và tách thành từng file theo Số Invoice - Ngày nhập' },
  'check-tk': { name: 'Check TK', description: 'Đối chiếu tờ khai xuất (TKX) với tờ khai nhập đối ứng (TKN): phần đầu, dòng hàng, thông tin DN mặc định' },
  'fullbom-giao-dich-noi-bo': { name: 'BOM → Giao dịch nội bộ', description: 'Đọc FULL BOM (Excel) và xác định giao dịch mua bán nội bộ giữa các pháp nhân SEOJIN-TEXON: ai bán cho ai, mã hàng, số lượng, thứ tự' },
  'xnk-email-dashboard': { name: 'Quản lý Email XNK', description: 'Dashboard quản lý Email XNK (4 nghiệp vụ, 5 thẻ quản lý, ghi nhớ quy tắc) kết nối thicckhq@gmail.com & Google Sheet' },
  'quan-ly-hoc-sinh': { name: 'Sổ Học Tập Gia Đình', description: 'Thời khóa biểu, bảng điểm, thành tích, kỷ niệm, kế hoạch và danh sách môn học theo từng học sinh' },
  'ei-convertdim': { name: 'ConvertDIM Web', description: 'Chuyển đổi kích thước và quy cách từ bản vẽ / bảng tính (chuyển từ ConvertDim_v1.6.3)' }
};
let appsPromise = null;
export function loadAppCatalog() {
  if (!appsPromise) {
    appsPromise = getDoc(doc(db, 'settings', 'apps'))
      .then(snap => Object.fromEntries((snap.exists() && Array.isArray(snap.data().apps) ? snap.data().apps : [])
        .map(a => [a.code, { name: a.name || a.code, description: a.description || '' }])))
      .then(map => ({ ...BUILTIN_APPS, ...map }))
      .catch(e => { console.warn('Không đọc được danh mục ứng dụng', e); return {}; });
  }
  return appsPromise;
}

// Lấy tiêu đề <title> của trang usercode để hiển thị tên web (null nếu chưa có trang)
export async function fetchPageTitle(code) {
  try {
    const res = await fetch(pageUrl(code), { cache: 'no-store' });
    if (!res.ok) return null;
    const m = (await res.text()).match(/<title>([^<]*)<\/title>/i);
    return m ? m[1].trim() : code;
  } catch (e) {
    return null;
  }
}
