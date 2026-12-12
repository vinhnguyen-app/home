// Kiểm tra phiên đăng nhập cho trang của từng usercode (pages/<usercode>.html).
// - Chưa đăng nhập -> quay về trang đăng nhập.
// - Kiểm tra lại tài khoản trên Firestore (còn tồn tại, chưa bị khóa).
// - Chỉ cho vào khi usercode của tài khoản trùng usercode của trang (Admin được xem mọi trang).
//   Usercode của trang lấy từ <body data-usercode="..."> hoặc từ tên file.
// - Điền thông tin người dùng vào các phần tử có thuộc tính data-user-*.
// - Gói sử dụng: phần tử có data-feature="mã" là một chức năng. Chức năng Free luôn dùng được;
//   chức năng Premium chỉ dùng khi gói Premium còn hạn VÀ được bật cho tài khoản, nếu không sẽ bị khóa.
//   Trang có thể kiểm tra bằng window.userAccess.can('mã').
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

const LOGIN_PAGE = new URL('../index.html', import.meta.url).href;
const PAGE_USERCODE = (document.body.dataset.usercode ||
  decodeURIComponent(window.location.pathname.split('/').pop() || '').replace(/\.html?$/i, '')).trim().toLowerCase();

const DEFAULT_FEATURES = [
  { key: 'thong-bao', name: 'Xem thông báo', tier: 'free' },
  { key: 'ho-so', name: 'Hồ sơ cá nhân', tier: 'free' },
  { key: 'bao-cao', name: 'Báo cáo nâng cao', tier: 'premium' },
  { key: 'xuat-file', name: 'Xuất Excel / PDF', tier: 'premium' },
  { key: 'ho-tro-uu-tien', name: 'Hỗ trợ ưu tiên', tier: 'premium' }
];

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const fmtDay = s => s ? s.split('-').reverse().join('/') : '';

function buildAccess(u, catalog, isAdmin) {
  const plan = u.plan === 'premium' ? 'premium' : 'free';
  const expiresAt = u.planExpiresAt || '';
  const expired = plan === 'premium' && !!expiresAt && expiresAt < todayStr();
  const premiumActive = plan === 'premium' && !expired;
  const enabled = new Set(Array.isArray(u.premiumFeatures) ? u.premiumFeatures : []);
  const tierOf = Object.fromEntries(catalog.map(f => [f.key, f.tier]));
  const can = key => {
    if (isAdmin) return true;
    const tier = tierOf[key] || 'premium'; // mã lạ coi như cao cấp
    if (tier === 'free') return true;
    return premiumActive && enabled.has(key);
  };
  const daysLeft = premiumActive && expiresAt
    ? Math.ceil((new Date(expiresAt + 'T23:59:59') - new Date()) / 86400000) : null;
  return { plan, expiresAt, expired, premiumActive, daysLeft, catalog, can };
}

function applyFeatureLocks(access) {
  const style = document.createElement('style');
  style.textContent = `
    .feature-locked { position: relative; pointer-events: none; user-select: none; }
    .feature-locked > * { filter: blur(2px) grayscale(1); opacity: .45; }
    .feature-locked::after { content: "🔒 " attr(data-lock-text); position: absolute; inset: 0; display: flex;
      align-items: center; justify-content: center; text-align: center; padding: 8px; font-size: 13px; font-weight: 700;
      color: #b45309; background: rgba(255,251,235,.75); border-radius: inherit; }
    .plan-banner { margin: 0 auto 18px; padding: 10px 14px; border-radius: 12px; font-size: 14px; }
    .plan-banner.warn { background: #fef3c7; color: #92400e; }
    .plan-banner.bad { background: #ffe4e6; color: #9f1239; }`;
  document.head.appendChild(style);
  document.querySelectorAll('[data-feature]').forEach(el => {
    if (!access.can(el.dataset.feature)) {
      el.classList.add('feature-locked');
      el.dataset.lockText = access.expired ? 'Hết hạn – liên hệ Admin để gia hạn' : 'Chức năng cao cấp';
      el.setAttribute('aria-disabled', 'true');
    }
  });
  const planText = access.plan !== 'premium' ? 'Free'
    : access.expired ? `Premium (hết hạn ${fmtDay(access.expiresAt)})`
    : `Premium${access.expiresAt ? ' đến ' + fmtDay(access.expiresAt) : ' (không giới hạn)'}`;
  document.querySelectorAll('[data-user-plan]').forEach(el => { el.textContent = planText; });
  const main = document.querySelector('main');
  let msg = '', cls = '';
  if (access.expired) { msg = `Gói Premium đã hết hạn ngày ${fmtDay(access.expiresAt)}. Bạn vẫn dùng được các chức năng miễn phí. Liên hệ Admin để gia hạn.`; cls = 'bad'; }
  else if (access.daysLeft !== null && access.daysLeft <= 7) { msg = `Gói Premium còn ${access.daysLeft} ngày (đến ${fmtDay(access.expiresAt)}).`; cls = 'warn'; }
  if (msg && main) {
    const b = document.createElement('div');
    b.className = 'plan-banner ' + cls;
    b.textContent = msg;
    main.prepend(b);
  }
}

function goLogin() {
  try { sessionStorage.removeItem('aurora_session'); } catch (e) {}
  window.location.replace(LOGIN_PAGE);
}

let session = null;
try { session = JSON.parse(sessionStorage.getItem('aurora_session') || 'null'); } catch (e) {}

if (!session || !session.username) {
  goLogin();
} else {
  const app = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
  const db = getFirestore(app);
  try {
    const snap = await getDoc(doc(db, 'users', String(session.username).toLowerCase()));
    const u = snap.exists() ? snap.data() : null;
    const isAdmin = u && (u.isadmin === true || String(u.isadmin).toLowerCase() === 'true');
    const userCode = u ? String(u.usercode || u.userCode || '').toLowerCase() : '';
    if (!u || u.status === 'locked') {
      alert('Tài khoản không còn hiệu lực. Vui lòng đăng nhập lại.');
      goLogin();
    } else if (!isAdmin && userCode !== PAGE_USERCODE) {
      alert('Tài khoản của bạn không thuộc trang này.');
      goLogin();
    } else {
      const name = u.displayName || u.username;
      document.querySelectorAll('[data-user-name]').forEach(el => { el.textContent = name; });
      document.querySelectorAll('[data-user-username]').forEach(el => { el.textContent = '@' + (u.username || session.username); });
      document.querySelectorAll('[data-user-role]').forEach(el => { el.textContent = u.role || 'User'; });
      document.querySelectorAll('[data-user-usercode]').forEach(el => { el.textContent = userCode || PAGE_USERCODE; });
      document.querySelectorAll('[data-user-department]').forEach(el => { el.textContent = u.department || '-'; });
      let catalog = DEFAULT_FEATURES;
      try {
        const fsnap = await getDoc(doc(db, 'settings', 'features'));
        if (fsnap.exists() && Array.isArray(fsnap.data().features)) catalog = fsnap.data().features;
      } catch (e) { console.warn('Không đọc được danh mục chức năng', e); }
      window.userAccess = buildAccess(u, catalog, isAdmin);
      applyFeatureLocks(window.userAccess);
      document.dispatchEvent(new CustomEvent('user-access-ready', { detail: window.userAccess }));
      document.body.classList.add('ready');
    }
  } catch (err) {
    console.error(err);
    alert('Không kết nối được Firestore: ' + (err.message || err));
  }
}

document.querySelectorAll('[data-logout]').forEach(btn => btn.addEventListener('click', goLogin));
