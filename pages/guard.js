// Kiểm tra phiên đăng nhập cho trang của từng usercode (pages/<usercode>.html).
// - Chưa đăng nhập -> quay về trang đăng nhập.
// - Kiểm tra lại tài khoản trên Firestore (còn tồn tại, chưa bị khóa).
// - Chỉ cho vào khi tài khoản có usercode của trang trong danh sách usercode (Admin được xem mọi trang).
//   Usercode của trang lấy từ <body data-usercode="..."> hoặc từ tên file.
// - Gói & thời hạn tính theo cặp user + usercode của trang này.
// - Phần tử có data-feature="mã" là một chức năng: Free luôn dùng được; Premium chỉ dùng khi
//   gói Premium của usercode này còn hạn VÀ chức năng được bật, nếu không sẽ bị khóa.
//   Trang có thể kiểm tra bằng window.userAccess.can('mã').
// - Thanh trên cùng có menu "Home" (về trang quản lý Admin / trang chọn ứng dụng) và "Ứng dụng" (chuyển nhanh).
// - Điền thông tin người dùng vào các phần tử có thuộc tính data-user-*.
// - Bấm vào tên user trên header (hoặc phần tử data-account-settings) để mở cài đặt tài khoản (account.js).
import {
  getSession, setSession, logout, isAdmin, getMemberships, planInfo, fmtDay,
  loadUser, loadFeatureCatalog, fetchPageTitle, loadAppCatalog, pageUrl, siteUrl
} from './membership.js';
import { initAccountPanel } from './account.js';

const PAGE_USERCODE = (document.body.dataset.usercode ||
  decodeURIComponent(window.location.pathname.split('/').pop() || '').replace(/\.html?$/i, '')).trim().toLowerCase();

function buildAccess(membership, catalog, admin) {
  const info = planInfo(membership);
  const enabled = new Set(membership ? membership.premiumFeatures : []);
  const tierOf = Object.fromEntries(catalog.map(f => [f.key, f.tier]));
  const can = key => {
    if (admin) return true;
    const tier = tierOf[key] || 'premium'; // mã lạ coi như cao cấp
    if (tier === 'free') return true;
    return info.state === 'active' && enabled.has(key);
  };
  return {
    usercode: PAGE_USERCODE,
    plan: membership ? membership.plan : 'free',
    expiresAt: membership ? membership.planExpiresAt : '',
    expired: info.state === 'expired',
    premiumActive: info.state === 'active',
    daysLeft: info.daysLeft,
    planText: info.text,
    catalog,
    can
  };
}

function injectStyles() {
  const style = document.createElement('style');
  style.textContent = `
    .feature-locked { position: relative; pointer-events: none; user-select: none; }
    .feature-locked > * { filter: blur(2px) grayscale(1); opacity: .45; }
    .feature-locked::after { content: "🔒 " attr(data-lock-text); position: absolute; inset: 0; display: flex;
      align-items: center; justify-content: center; text-align: center; padding: 8px; font-size: 13px; font-weight: 700;
      color: #b45309; background: rgba(255,251,235,.75); border-radius: inherit; }
    .plan-banner { margin: 0 auto 18px; padding: 10px 14px; border-radius: 12px; font-size: 14px; }
    .plan-banner.warn { background: #fef3c7; color: #92400e; }
    .plan-banner.bad { background: #ffe4e6; color: #9f1239; }
    .app-nav { display: inline-flex; align-items: center; gap: 6px; font: 600 13px "Segoe UI", system-ui, sans-serif; position: relative; z-index: 1000; }
    .app-nav.floating { position: fixed; top: 10px; right: 10px; }
    .app-nav > a, .app-nav-menu > button { display: inline-flex; align-items: center; gap: 5px; height: 34px; padding: 0 11px; border-radius: 10px;
      border: 1px solid #c7d2fe; background: #eef2ff; color: #4338ca; text-decoration: none; cursor: pointer; font: inherit; white-space: nowrap; }
    .app-nav > a:hover, .app-nav-menu > button:hover { background: #e0e7ff; }
    .app-nav-menu { position: relative; }
    .app-nav-panel { display: none; position: absolute; right: 0; top: 40px; width: 290px; max-width: calc(100vw - 20px); max-height: 70vh; overflow: auto;
      background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; box-shadow: 0 12px 32px rgba(15,23,42,.18); padding: 6px; text-align: left; }
    .app-nav-menu.open .app-nav-panel { display: block; }
    .app-nav-head { padding: 6px 10px; font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: #94a3b8; }
    .app-nav-item { display: block; padding: 8px 10px; border-radius: 10px; color: #0f172a; text-decoration: none; }
    .app-nav-item:hover { background: #f1f5f9; }
    .app-nav-item.current { background: #eef2ff; }
    .app-nav-item.missing { opacity: .5; cursor: not-allowed; }
    .app-nav-item b { display: block; font-size: 13px; }
    .app-nav-item small { display: block; font-size: 11px; font-weight: 400; color: #64748b; margin-top: 2px; }
    .app-nav-foot { display: block; margin-top: 4px; padding: 8px 10px; border-top: 1px solid #f1f5f9; color: #4f46e5; text-decoration: none; font-size: 12px; }
    @media (max-width: 640px) { .app-nav .lbl { display: none; } }`;
  document.head.appendChild(style);
}

function applyFeatureLocks(access) {
  document.querySelectorAll('[data-feature]').forEach(el => {
    if (!access.can(el.dataset.feature)) {
      el.classList.add('feature-locked');
      el.dataset.lockText = access.expired ? 'Hết hạn – liên hệ Admin để gia hạn' : 'Chức năng cao cấp';
      el.setAttribute('aria-disabled', 'true');
    }
  });
  document.querySelectorAll('[data-user-plan]').forEach(el => { el.textContent = access.planText; });
  const main = document.querySelector('main');
  let msg = '', cls = '';
  if (access.expired) { msg = `Gói Premium của web này đã hết hạn ngày ${fmtDay(access.expiresAt)}. Bạn vẫn dùng được các chức năng miễn phí. Liên hệ Admin để gia hạn.`; cls = 'bad'; }
  else if (access.daysLeft !== null && access.daysLeft <= 7) { msg = `Gói Premium của web này còn ${access.daysLeft} ngày (đến ${fmtDay(access.expiresAt)}).`; cls = 'warn'; }
  if (msg && main) {
    const b = document.createElement('div');
    b.className = 'plan-banner ' + cls;
    b.textContent = msg;
    main.prepend(b);
  }
}

// Menu nhanh trên mỗi ứng dụng: "Home" (Admin -> trang quản lý admin, user -> trang chọn ứng dụng)
// và "Ứng dụng" (danh sách để chuyển nhanh sang ứng dụng khác).
// Admin thấy mọi ứng dụng trong danh mục; user thấy các ứng dụng (usercode) của mình.
async function injectAppNav(memberships, admin) {
  const host = document.querySelector('[data-web-switcher]') || document.querySelector('header .who') || document.querySelector('header');
  const apps = await loadAppCatalog();
  const codes = admin
    ? [...new Set([...Object.keys(apps), ...memberships.map(m => m.code), PAGE_USERCODE])].sort()
    : memberships.map(m => m.code);
  const titles = await Promise.all(codes.map(c => c === PAGE_USERCODE ? Promise.resolve(document.title || c) : fetchPageTitle(c)));

  const nav = document.createElement('div');
  nav.className = 'app-nav' + (host ? '' : ' floating');
  const home = document.createElement('a');
  home.href = siteUrl(admin ? 'admin-page.html' : 'chon-trang.html');
  home.title = admin ? 'Về trang quản lý Admin' : 'Về trang chọn ứng dụng';
  home.innerHTML = '<span>🏠</span><span class="lbl">Home</span>';

  const menu = document.createElement('div');
  menu.className = 'app-nav-menu';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.title = 'Chuyển nhanh sang ứng dụng khác';
  btn.innerHTML = '<span>▦</span><span class="lbl">Ứng dụng</span><span>▾</span>';
  const panel = document.createElement('div');
  panel.className = 'app-nav-panel';
  const head = document.createElement('div');
  head.className = 'app-nav-head';
  head.textContent = 'Chuyển nhanh ứng dụng';
  panel.appendChild(head);
  codes.forEach((code, i) => {
    const info = apps[code] || {};
    const missing = !titles[i];
    const item = document.createElement(missing ? 'div' : 'a');
    item.className = 'app-nav-item' + (code === PAGE_USERCODE ? ' current' : '') + (missing ? ' missing' : '');
    if (!missing) item.href = pageUrl(code);
    const name = document.createElement('b');
    name.textContent = (info.name || titles[i] || code) + (code === PAGE_USERCODE ? ' (đang mở)' : '');
    const desc = document.createElement('small');
    desc.textContent = missing ? 'Chưa có trang' : (info.description || code);
    item.append(name, desc);
    if (!missing && code !== PAGE_USERCODE) item.addEventListener('click', () => setSession({ usercode: code }));
    panel.appendChild(item);
  });
  if (!codes.length) panel.insertAdjacentHTML('beforeend', '<div class="app-nav-item missing"><small>Chưa có ứng dụng</small></div>');
  const all = document.createElement('a');
  all.className = 'app-nav-foot';
  all.href = siteUrl(admin ? 'admin-page.html#apps' : 'chon-trang.html');
  all.textContent = admin ? '⚙ Quản lý danh mục ứng dụng' : 'Tất cả ứng dụng của tôi';
  panel.appendChild(all);
  btn.addEventListener('click', e => { e.stopPropagation(); menu.classList.toggle('open'); });
  document.addEventListener('click', e => { if (!menu.contains(e.target)) menu.classList.remove('open'); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') menu.classList.remove('open'); });
  menu.append(btn, panel);
  nav.append(home, menu);
  if (host) host.prepend(nav); else document.body.appendChild(nav);
}

injectStyles();
document.querySelectorAll('[data-logout]').forEach(btn => btn.addEventListener('click', logout));

const session = getSession();
if (!session || !session.username) {
  logout();
} else {
  try {
    const u = await loadUser(session.username);
    const admin = isAdmin(u);
    const memberships = getMemberships(u);
    const membership = memberships.find(m => m.code === PAGE_USERCODE) || null;
    if (!u || u.status === 'locked') {
      alert('Tài khoản không còn hiệu lực. Vui lòng đăng nhập lại.');
      logout();
    } else if (!admin && !membership) {
      alert('Tài khoản của bạn không được đăng ký web này.');
      if (memberships.length) window.location.replace(siteUrl('chon-trang.html'));
      else logout();
    } else if (!admin && planInfo(membership).state === 'locked') {
      alert(`Web này đã hết hạn sử dụng (${fmtDay(membership.freeExpiresAt)}). Vui lòng liên hệ Admin để gia hạn.`);
      if (memberships.some(m => planInfo(m).state !== 'locked')) window.location.replace(siteUrl('chon-trang.html'));
      else logout();
    } else {
      setSession({ usercode: PAGE_USERCODE, usercodes: memberships.map(m => m.code) });
      const name = u.displayName || u.username;
      document.querySelectorAll('[data-user-name]').forEach(el => { el.textContent = name; });
      document.querySelectorAll('[data-user-username]').forEach(el => { el.textContent = '@' + (u.username || session.username); });
      document.querySelectorAll('[data-user-role]').forEach(el => { el.textContent = u.role || 'User'; });
      document.querySelectorAll('[data-user-usercode]').forEach(el => { el.textContent = PAGE_USERCODE; });
      document.querySelectorAll('[data-user-phone], [data-user-department]').forEach(el => { el.textContent = u.phone || '-'; });
      const catalog = await loadFeatureCatalog();
      window.userAccess = buildAccess(membership, catalog, admin);
      applyFeatureLocks(window.userAccess);
      initAccountPanel(u, { currentCode: PAGE_USERCODE });   // bấm vào tên user để mở cài đặt tài khoản
      document.dispatchEvent(new CustomEvent('user-access-ready', { detail: window.userAccess }));
      document.body.classList.add('ready');
      injectAppNav(memberships, admin);
    }
  } catch (err) {
    console.error(err);
    alert('Không kết nối được Firestore: ' + (err.message || err));
  }
}
