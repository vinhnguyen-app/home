// Cửa sổ "Cài đặt tài khoản" cho người dùng: bấm vào tên user (trong header) để mở.
// - Thông tin cá nhân: họ tên, email, số điện thoại
// - Đổi mật khẩu (phải nhập đúng mật khẩu hiện tại)
// - Web của tôi: xem gói & hạn dùng từng usercode, chuyển web, gửi yêu cầu gia hạn cho Admin duyệt
// Dùng: import { initAccountPanel } from './account.js'; initAccountPanel(userData, { currentCode })
import {
  doc, getDoc, updateDoc, addDoc, collection, getDocs, query, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import { db, setSession, getMemberships, planInfo, fmtDay, fetchPageTitle, loadAppCatalog, pageUrl, siteUrl, logout } from './membership.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

const CSS = `
.acp-name { cursor: pointer; text-decoration: underline dotted; text-underline-offset: 3px; }
.acp-name:hover { color: #4f46e5; }
.acp-back { position: fixed; inset: 0; z-index: 9999; background: rgba(15,23,42,.55); display: flex; align-items: center; justify-content: center; padding: 16px;
  font: 14px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #0f172a; }
.acp-box { background: #fff; width: min(760px, 100%); max-height: 92vh; display: flex; flex-direction: column; border-radius: 18px; box-shadow: 0 25px 60px rgba(0,0,0,.3); overflow: hidden; }
.acp-head { display: flex; align-items: center; gap: 12px; padding: 16px 20px; border-bottom: 1px solid #e2e8f0; }
.acp-av { width: 42px; height: 42px; border-radius: 12px; background: linear-gradient(135deg,#6366f1,#8b5cf6); color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 700; }
.acp-head h2 { margin: 0; font-size: 17px; } .acp-head small { color: #64748b; }
.acp-x { margin-left: auto; border: 0; background: #f1f5f9; width: 34px; height: 34px; border-radius: 10px; font-size: 18px; cursor: pointer; }
.acp-tabs { display: flex; gap: 4px; padding: 10px 20px 0; border-bottom: 1px solid #e2e8f0; overflow-x: auto; }
.acp-tab { border: 0; background: none; padding: 9px 14px; font: inherit; font-weight: 600; color: #64748b; cursor: pointer; border-bottom: 2px solid transparent; white-space: nowrap; }
.acp-tab.on { color: #4f46e5; border-color: #4f46e5; }
.acp-body { padding: 18px 20px; overflow-y: auto; }
.acp-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
.acp-f label { display: block; font-size: 12px; font-weight: 600; color: #475569; margin-bottom: 4px; text-transform: uppercase; }
.acp-f input, .acp-f select, .acp-f textarea { width: 100%; box-sizing: border-box; padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 10px; font: inherit; background: #f8fafc; }
.acp-f input:focus, .acp-f select:focus, .acp-f textarea:focus { outline: none; border-color: #6366f1; background: #fff; }
.acp-f input[readonly] { color: #64748b; }
.acp-btn { border: 0; border-radius: 10px; padding: 9px 16px; font: inherit; font-weight: 600; cursor: pointer; background: #4f46e5; color: #fff; }
.acp-btn.ghost { background: #f1f5f9; color: #334155; } .acp-btn.sm { padding: 6px 11px; font-size: 13px; }
.acp-btn:disabled { opacity: .5; cursor: not-allowed; }
.acp-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
.acp-msg { margin-top: 10px; font-size: 13px; } .acp-msg.ok { color: #047857; } .acp-msg.err { color: #be123c; }
.acp-site { border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px; margin-bottom: 12px; }
.acp-site.cur { border-color: #6366f1; background: #eef2ff55; } .acp-site.lock { border-color: #fda4af; background: #fff1f2; }
.acp-site-top { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.acp-site-top h3 { margin: 0; font-size: 15px; } .acp-site-top code { font-size: 12px; color: #64748b; }
.acp-site-top .sp { flex: 1; }
.acp-badge { display: inline-block; padding: 2px 9px; border-radius: 999px; font-size: 12px; font-weight: 700; }
.acp-badge.active { background: #fef3c7; color: #92400e; } .acp-badge.free { background: #e2e8f0; color: #334155; }
.acp-badge.expired { background: #ffedd5; color: #9a3412; } .acp-badge.locked { background: #e11d48; color: #fff; }
.acp-badge.pending { background: #e0e7ff; color: #3730a3; }
.acp-desc { margin: 6px 0 0; font-size: 13px; color: #475569; }
.acp-rows { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 6px 14px; margin-top: 10px; font-size: 13px; color: #475569; }
.acp-rows b { color: #0f172a; }
.acp-bar { height: 6px; background: #e2e8f0; border-radius: 6px; margin-top: 10px; overflow: hidden; } .acp-bar > i { display: block; height: 100%; background: #f59e0b; }
.acp-renew { margin-top: 12px; padding: 12px; border-radius: 12px; background: #f8fafc; display: none; }
.acp-renew.open { display: block; }
.acp-hint { font-size: 12px; color: #64748b; margin: 0 0 12px; }
@media (prefers-color-scheme: dark) {
  .acp-box { background: #1e293b; color: #e2e8f0; } .acp-head, .acp-tabs { border-color: #334155; }
  .acp-x, .acp-btn.ghost { background: #334155; color: #e2e8f0; }
  .acp-f input, .acp-f select, .acp-f textarea { background: #0f172a; border-color: #475569; color: #e2e8f0; }
  .acp-site { border-color: #334155; } .acp-site.lock { background: #4c051933; } .acp-renew { background: #0f172a; }
  .acp-rows, .acp-f label { color: #94a3b8; } .acp-rows b { color: #f1f5f9; }
}`;

let user = null, opts = {}, back = null, titles = {};

export function initAccountPanel(u, options = {}) {
  user = u; opts = options;
  if (!document.getElementById('acp-style')) {
    const st = document.createElement('style'); st.id = 'acp-style'; st.textContent = CSS; document.head.appendChild(st);
  }
  const targets = new Set([...document.querySelectorAll('header [data-user-name], [data-account-settings]')]);
  targets.forEach(el => {
    el.classList.add('acp-name');
    el.title = 'Cài đặt tài khoản';
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
    el.addEventListener('click', () => openPanel());
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPanel(); } });
  });
}

export async function openPanel(tab = 'info') {
  // Đọc lại dữ liệu mới nhất
  const snap = await getDoc(doc(db, 'users', String(user.username).toLowerCase()));
  if (snap.exists()) user = snap.data();
  if (back) back.remove();
  back = document.createElement('div');
  back.className = 'acp-back';
  const name = user.displayName || user.username;
  back.innerHTML = `
    <div class="acp-box" role="dialog" aria-modal="true" aria-label="Cài đặt tài khoản">
      <div class="acp-head">
        <div class="acp-av">${esc(name.trim().split(/\s+/).map(w => w[0]).slice(-2).join('').toUpperCase())}</div>
        <div><h2>${esc(name)}</h2><small>@${esc(user.username)} · ${esc(user.role || 'User')}</small></div>
        <button type="button" class="acp-x" data-close aria-label="Đóng">×</button>
      </div>
      <div class="acp-tabs">
        <button type="button" class="acp-tab" data-tab="info">👤 Thông tin cá nhân</button>
        <button type="button" class="acp-tab" data-tab="pass">🔑 Mật khẩu</button>
        <button type="button" class="acp-tab" data-tab="sites">🧩 Ứng dụng &amp; hạn sử dụng</button>
      </div>
      <div class="acp-body"></div>
    </div>`;
  document.body.appendChild(back);
  back.addEventListener('click', e => { if (e.target === back || e.target.closest('[data-close]')) closePanel(); });
  back.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
  document.addEventListener('keydown', escClose);
  showTab(tab);
}

function escClose(e) { if (e.key === 'Escape') closePanel(); }
function closePanel() { if (back) back.remove(); back = null; document.removeEventListener('keydown', escClose); }

function showTab(tab) {
  back.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  const body = back.querySelector('.acp-body');
  if (tab === 'info') renderInfo(body);
  else if (tab === 'pass') renderPass(body);
  else renderSites(body);
}

function msg(body, text, ok) {
  const el = body.querySelector('.acp-msg');
  el.className = 'acp-msg ' + (ok ? 'ok' : 'err');
  el.textContent = text;
}

// ---------- Thông tin cá nhân ----------
function renderInfo(body) {
  body.innerHTML = `
    <div class="acp-grid">
      <div class="acp-f"><label>Họ và tên</label><input id="acp-name" value="${esc(user.displayName || '')}" maxlength="80"></div>
      <div class="acp-f"><label>Tên đăng nhập</label><input value="${esc(user.username)}" readonly></div>
      <div class="acp-f"><label>Email</label><input id="acp-email" type="email" value="${esc(user.email || '')}" maxlength="120"></div>
      <div class="acp-f"><label>Số điện thoại</label><input id="acp-phone" type="tel" value="${esc(user.phone || '')}" maxlength="20" placeholder="VD: 0912 345 678"></div>
    </div>
    <div class="acp-msg"></div>
    <div class="acp-actions"><button type="button" class="acp-btn" id="acp-save-info">Lưu thông tin</button></div>`;
  body.querySelector('#acp-save-info').addEventListener('click', async e => {
    const displayName = body.querySelector('#acp-name').value.trim();
    const email = body.querySelector('#acp-email').value.trim();
    const phone = body.querySelector('#acp-phone').value.trim();
    if (!displayName) return msg(body, 'Vui lòng nhập họ tên.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return msg(body, 'Email không hợp lệ.');
    if (phone && !/^[0-9+().\s-]{8,20}$/.test(phone)) return msg(body, 'Số điện thoại không hợp lệ.');
    e.target.disabled = true;
    try {
      await updateDoc(doc(db, 'users', user.username), { displayName, email, phone, updatedAt: serverTimestamp() });
      Object.assign(user, { displayName, email, phone });
      setSession({ displayName });
      document.querySelectorAll('[data-user-name]').forEach(el => { el.textContent = displayName; });
      document.querySelectorAll('[data-user-phone]').forEach(el => { el.textContent = phone || '-'; });
      back.querySelector('.acp-head h2').textContent = displayName;
      msg(body, 'Đã lưu thông tin cá nhân.', true);
    } catch (err) {
      msg(body, 'Không lưu được: ' + (err.message || err));
    }
    e.target.disabled = false;
  });
}

// ---------- Đổi mật khẩu ----------
function renderPass(body) {
  body.innerHTML = `
    <p class="acp-hint">Mật khẩu mới tối thiểu 6 ký tự.</p>
    <div class="acp-grid">
      <div class="acp-f"><label>Mật khẩu hiện tại</label><input id="acp-old" type="password" autocomplete="current-password"></div>
      <div class="acp-f"><label>Mật khẩu mới</label><input id="acp-new" type="password" autocomplete="new-password"></div>
      <div class="acp-f"><label>Nhập lại mật khẩu mới</label><input id="acp-new2" type="password" autocomplete="new-password"></div>
    </div>
    <div class="acp-msg"></div>
    <div class="acp-actions"><button type="button" class="acp-btn" id="acp-save-pass">Đổi mật khẩu</button></div>`;
  body.querySelector('#acp-save-pass').addEventListener('click', async e => {
    const oldP = body.querySelector('#acp-old').value;
    const newP = body.querySelector('#acp-new').value;
    const newP2 = body.querySelector('#acp-new2').value;
    if (newP.length < 6) return msg(body, 'Mật khẩu mới phải có ít nhất 6 ký tự.');
    if (newP !== newP2) return msg(body, 'Hai lần nhập mật khẩu mới không khớp.');
    if (newP === oldP) return msg(body, 'Mật khẩu mới phải khác mật khẩu hiện tại.');
    e.target.disabled = true;
    try {
      const id = String(user.username).toLowerCase();
      const fresh = (await getDoc(doc(db, 'users', id))).data();
      if (!fresh || fresh.passwordHash !== await sha256(`${id}:${oldP}`)) {
        msg(body, 'Mật khẩu hiện tại không đúng.');
      } else {
        // Lưu cả bản chữ thường để Admin xem được (theo cách đang dùng của hệ thống)
        await updateDoc(doc(db, 'users', id), { passwordHash: await sha256(`${id}:${newP}`), password: newP, updatedAt: serverTimestamp() });
        body.querySelectorAll('input').forEach(i => { i.value = ''; });
        msg(body, 'Đã đổi mật khẩu. Lần đăng nhập sau dùng mật khẩu mới.', true);
      }
    } catch (err) {
      msg(body, 'Không đổi được: ' + (err.message || err));
    }
    e.target.disabled = false;
  });
}

// ---------- Web & hạn sử dụng ----------
async function renderSites(body) {
  body.innerHTML = '<p class="acp-hint">Đang tải...</p>';
  const memberships = getMemberships(user);
  if (!memberships.length) {
    body.innerHTML = '<p class="acp-hint">Tài khoản chưa được đăng ký ứng dụng nào. Vui lòng liên hệ Admin.</p>';
    return;
  }
  const apps = await loadAppCatalog();
  await Promise.all(memberships.filter(m => !(m.code in titles)).map(async m => { titles[m.code] = await fetchPageTitle(m.code); }));
  let requests = [];
  try {
    const snap = await getDocs(query(collection(db, 'renewalRequests'), where('username', '==', user.username)));
    requests = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (err) { console.warn('Không đọc được yêu cầu gia hạn', err); }
  const pending = code => requests.find(r => r.usercode === code && r.status === 'pending');
  const lastDone = code => requests.filter(r => r.usercode === code && r.status !== 'pending')
    .sort((a, b) => (b.handledAt?.seconds || 0) - (a.handledAt?.seconds || 0))[0];

  body.innerHTML = `<p class="acp-hint">Gói và hạn dùng tính riêng cho từng ứng dụng. Muốn gia hạn, bấm "Yêu cầu gia hạn" để gửi cho Admin duyệt.</p>` +
    memberships.map(m => {
      const info = planInfo(m);
      const title = titles[m.code];
      const app = apps[m.code];
      const cur = m.code === opts.currentCode;
      const p = pending(m.code);
      const done = lastDone(m.code);
      const badgeTxt = { active: '★ Premium', free: 'Free', expired: 'Hết Premium', locked: 'Đã hết hạn – bị khóa' }[info.state];
      let bar = '';
      if (info.state === 'active' && m.planExpiresAt && m.planStartAt) {
        const total = (new Date(m.planExpiresAt) - new Date(m.planStartAt)) / 86400000 || 1;
        bar = `<div class="acp-bar"><i style="width:${Math.max(3, Math.min(100, (info.daysLeft / total) * 100))}%"></i></div>`;
      }
      const left = info.daysLeft === null ? 'Không giới hạn' : info.state === 'locked' ? 'Đã hết hạn' : `${info.daysLeft} ngày`;
      return `
      <div class="acp-site ${cur ? 'cur' : ''} ${info.state === 'locked' ? 'lock' : ''}" data-code="${esc(m.code)}">
        <div class="acp-site-top">
          <h3>🧩 ${esc((app && app.name) || title || m.code)}</h3><code title="Usercode (tên file html)">${esc(m.code)}</code>
          <span class="acp-badge ${info.state}">${badgeTxt}</span>
          ${p ? '<span class="acp-badge pending">Đang chờ duyệt gia hạn</span>' : ''}
          <span class="sp"></span>
          ${cur ? '<span class="acp-hint" style="margin:0">Đang mở</span>'
            : `<button type="button" class="acp-btn sm ghost" data-go ${!title || info.state === 'locked' ? 'disabled' : ''}>Mở ứng dụng này</button>`}
          <button type="button" class="acp-btn sm" data-renew ${p ? 'disabled' : ''}>Yêu cầu gia hạn</button>
        </div>
        ${app && app.description ? `<p class="acp-desc">${esc(app.description)}</p>` : ''}
        <div class="acp-rows">
          <span>Gói hiện tại: <b>${m.plan === 'premium' ? 'Premium' : 'Free'}</b></span>
          ${m.plan === 'premium' ? `<span>Premium: <b>${m.planStartAt ? fmtDay(m.planStartAt) : '?'} → ${m.planExpiresAt ? fmtDay(m.planExpiresAt) : 'không giới hạn'}</b></span>` : ''}
          <span>Hạn dùng Free: <b>${m.freeExpiresAt ? fmtDay(m.freeExpiresAt) : 'Không giới hạn'}</b></span>
          <span>Còn lại: <b>${left}</b></span>
        </div>
        ${bar}
        ${p ? `<p class="acp-hint" style="margin:8px 0 0">Đã gửi yêu cầu ${p.type === 'premium' ? 'Premium' : 'Free'} ${p.months} tháng${p.note ? ` – "${esc(p.note)}"` : ''}.</p>` : ''}
        ${!p && done ? `<p class="acp-hint" style="margin:8px 0 0">Yêu cầu gần nhất (${done.type === 'premium' ? 'Premium' : 'Free'} ${done.months} tháng): <b>${done.status === 'approved' ? 'đã được duyệt' : 'bị từ chối'}</b>${done.adminNote ? ` – ${esc(done.adminNote)}` : ''}.</p>` : ''}
        <div class="acp-renew">
          <div class="acp-grid">
            <div class="acp-f"><label>Gói muốn gia hạn</label>
              <select data-type><option value="premium" ${m.plan === 'premium' ? 'selected' : ''}>★ Premium</option><option value="free" ${m.plan !== 'premium' ? 'selected' : ''}>Free</option></select></div>
            <div class="acp-f"><label>Thời gian</label>
              <select data-months><option value="1">1 tháng</option><option value="3">3 tháng</option><option value="6">6 tháng</option><option value="12" selected>1 năm</option></select></div>
            <div class="acp-f" style="grid-column:1/-1"><label>Ghi chú cho Admin (không bắt buộc)</label><textarea data-note rows="2" maxlength="300"></textarea></div>
          </div>
          <div class="acp-msg"></div>
          <div class="acp-actions"><button type="button" class="acp-btn ghost sm" data-cancel>Hủy</button><button type="button" class="acp-btn sm" data-send>Gửi yêu cầu</button></div>
        </div>
      </div>`;
    }).join('') +
    `<div class="acp-actions"><a class="acp-btn ghost" style="text-decoration:none" href="${siteUrl('chon-trang.html')}">Xem tất cả ứng dụng</a><button type="button" class="acp-btn ghost" data-logout-btn>Đăng xuất</button></div>`;

  body.querySelector('[data-logout-btn]').addEventListener('click', logout);
  body.querySelectorAll('.acp-site').forEach(card => {
    const code = card.dataset.code;
    const go = card.querySelector('[data-go]');
    if (go) go.addEventListener('click', () => { setSession({ usercode: code }); window.location.href = pageUrl(code); });
    const box = card.querySelector('.acp-renew');
    card.querySelector('[data-renew]').addEventListener('click', () => box.classList.toggle('open'));
    card.querySelector('[data-cancel]').addEventListener('click', () => box.classList.remove('open'));
    card.querySelector('[data-send]').addEventListener('click', async e => {
      e.target.disabled = true;
      try {
        await addDoc(collection(db, 'renewalRequests'), {
          username: user.username,
          displayName: user.displayName || user.username,
          usercode: code,
          type: box.querySelector('[data-type]').value,
          months: Number(box.querySelector('[data-months]').value),
          note: box.querySelector('[data-note]').value.trim(),
          status: 'pending',
          createdAt: serverTimestamp()
        });
        renderSites(body);
      } catch (err) {
        box.querySelector('.acp-msg').className = 'acp-msg err';
        box.querySelector('.acp-msg').textContent = 'Không gửi được: ' + (err.message || err);
        e.target.disabled = false;
      }
    });
  });
}
