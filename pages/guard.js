// Kiểm tra phiên đăng nhập cho trang của từng usercode (pages/<usercode>.html).
// - Chưa đăng nhập -> quay về trang đăng nhập.
// - Kiểm tra lại tài khoản trên Firestore (còn tồn tại, chưa bị khóa).
// - Chỉ cho vào khi usercode của tài khoản trùng usercode của trang (Admin được xem mọi trang).
//   Usercode của trang lấy từ <body data-usercode="..."> hoặc từ tên file.
// - Điền thông tin người dùng vào các phần tử có thuộc tính data-user-*.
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
      document.body.classList.add('ready');
    }
  } catch (err) {
    console.error(err);
    alert('Không kết nối được Firestore: ' + (err.message || err));
  }
}

document.querySelectorAll('[data-logout]').forEach(btn => btn.addEventListener('click', goLogin));
