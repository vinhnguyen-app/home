// Kiểm tra phiên đăng nhập cho trang của từng usercode (pages/<usercode>.html).
// - Chưa đăng nhập -> quay về trang đăng nhập.
// - Kiểm tra lại tài khoản trên Firestore (còn tồn tại, chưa bị khóa).
// - Chỉ cho vào khi tài khoản có usercode của trang trong danh sách usercode (Admin được xem mọi trang).
//   Usercode của trang lấy từ <body data-usercode="..."> hoặc từ tên file.
// - Gói & thời hạn tính theo cặp user + usercode của trang này.
// - Phần tử có data-feature="mã" là một chức năng: Free luôn dùng được; Premium chỉ dùng khi
//   gói Premium của usercode này còn hạn VÀ chức năng được bật, nếu không sẽ bị khóa.
//   Trang có thể kiểm tra bằng window.userAccess.can('mã').
// - Nếu user có nhiều usercode, thanh trên cùng có ô chuyển qua lại giữa các web.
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
    .web-switcher { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
    .web-switcher select { padding: 7px 10px; border-radius: 10px; border: 1px solid #cbd5e1; background: #fff; font-size: 13px; max-width: 220px; }
    .web-switcher a { color: #4f46e5; text-decoration: none; font-weight: 600; white-space: nowrap; }`;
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

// Ô chọn chuyển qua lại giữa các web (usercode) của user
async function injectSwitcher(memberships) {
  if (memberships.length < 2) return;
  const host = document.querySelector('[data-web-switcher]') || document.querySelector('header .who') || document.querySelector('header');
  if (!host) return;
  const [titles, apps] = await Promise.all([Promise.all(memberships.map(m => fetchPageTitle(m.code))), loadAppCatalog()]);
  const wrap = document.createElement('div');
  wrap.className = 'web-switcher';
  const sel = document.createElement('select');
  sel.title = 'Chuyển sang ứng dụng khác';
  memberships.forEach((m, i) => {
    const opt = document.createElement('option');
    opt.value = m.code;
    opt.textContent = ((apps[m.code] && apps[m.code].name) || titles[i] || m.code) + (titles[i] ? '' : ' (chưa có trang)');
    if (apps[m.code] && apps[m.code].description) opt.title = apps[m.code].description;
    opt.disabled = !titles[i] && m.code !== PAGE_USERCODE;
    opt.selected = m.code === PAGE_USERCODE;
    sel.appendChild(opt);
  });
  sel.addEventListener('change', () => {
    setSession({ usercode: sel.value });
    window.location.href = pageUrl(sel.value);
  });
  const all = document.createElement('a');
  all.href = siteUrl('chon-trang.html');
  all.textContent = 'Tất cả ứng dụng';
  wrap.append('🔀', sel, all);
  host.prepend(wrap);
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
      injectSwitcher(memberships);
    }
  } catch (err) {
    console.error(err);
    alert('Không kết nối được Firestore: ' + (err.message || err));
  }
}
