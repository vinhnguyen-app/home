/* Lưu trữ: dữ liệu + cài đặt trong trình duyệt, file CSV đã liên kết (IndexedDB), đồng bộ Google Sheet. */
(function (root) {
  'use strict';
  const LS_DATA = 'convertdim.workbook.v1';
  const LS_SYNC = 'convertdim.sync.v1';

  // ---------------- localStorage
  function loadWorkbookJSON() { try { return JSON.parse(localStorage.getItem(LS_DATA) || 'null'); } catch (e) { return null; } }
  function saveWorkbookJSON(o) { try { localStorage.setItem(LS_DATA, JSON.stringify(o)); return true; } catch (e) { return false; } }
  function loadSync() { try { return Object.assign({ url: '', token: '', profile: 'default', autoLoad: true, autoSave: true }, JSON.parse(localStorage.getItem(LS_SYNC) || '{}')); } catch (e) { return { url: '', token: '', profile: 'default', autoLoad: true, autoSave: true }; } }
  function saveSync(o) { localStorage.setItem(LS_SYNC, JSON.stringify(o)); }

  // ---------------- IndexedDB (lưu "handle" file CSV đã chọn)
  // Mở DB; nếu DB đã có sẵn (bản cũ / trang khác cùng tên miền) mà thiếu kho 'handles' thì nâng version để tạo
  const DB_NAME = 'convertdim-files';
  function idb(version) {
    return new Promise((res, rej) => {
      const rq = version ? indexedDB.open(DB_NAME, version) : indexedDB.open(DB_NAME);
      rq.onupgradeneeded = () => { if (!rq.result.objectStoreNames.contains('handles')) rq.result.createObjectStore('handles'); };
      rq.onsuccess = () => {
        const db = rq.result;
        if (db.objectStoreNames.contains('handles')) return res(db);
        const v = db.version + 1; db.close();
        idb(v).then(res, rej);
      };
      rq.onerror = () => rej(rq.error);
      rq.onblocked = () => rej(new Error('Hãy đóng các tab ConvertDIM khác rồi thử lại.'));
    });
  }
  async function getHandle(key) {
    try { const db = await idb(); return await new Promise((res, rej) => { const t = db.transaction('handles').objectStore('handles').get(key); t.onsuccess = () => res(t.result || null); t.onerror = () => rej(t.error); }); }
    catch (e) { return null; }
  }
  async function setHandle(key, h) {
    const db = await idb();
    return new Promise((res, rej) => { const tx = db.transaction('handles', 'readwrite'); h ? tx.objectStore('handles').put(h, key) : tx.objectStore('handles').delete(key); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
  }
  const fsSupported = () => typeof root.showSaveFilePicker === 'function';
  const baseName = p => String(p || '').split(/[\\/]/).pop() || 'DIMS.csv';

  async function pickFile(key, suggested) {
    const h = await root.showSaveFilePicker({
      suggestedName: baseName(suggested), id: 'convertdim-' + key, startIn: 'documents',
      types: [{ description: 'CSV', accept: { 'text/csv': ['.csv'] } }]
    });
    await setHandle(key, h);
    return h;
  }
  async function ensurePermission(h) {
    const o = { mode: 'readwrite' };
    if ((await h.queryPermission(o)) === 'granted') return true;
    return (await h.requestPermission(o)) === 'granted';
  }
  // ghi CSV: file đã liên kết -> ghi thẳng; chưa có -> hỏi chọn file (Chrome/Edge); trình duyệt khác -> tải xuống
  async function writeCsv(key, suggested, text) {
    if (fsSupported()) {
      let h = await getHandle(key);
      if (!h) h = await pickFile(key, suggested);
      if (!(await ensurePermission(h))) throw new Error('Chưa được cấp quyền ghi file ' + h.name);
      const w = await h.createWritable();
      await w.write(new Blob([text], { type: 'text/csv' }));
      await w.close();
      return { mode: 'file', name: h.name };
    }
    download(baseName(suggested), text, 'text/csv');
    return { mode: 'download', name: baseName(suggested) };
  }
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // ---------------- Google Sheet (Apps Script Web App)
  async function gsCall(sync, payload) {
    if (!sync.url) throw new Error('Chưa nhập URL Web App của Google Apps Script');
    const body = JSON.stringify(Object.assign({ token: sync.token || '', profile: sync.profile || 'default' }, payload));
    const r = await fetch(sync.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body, redirect: 'follow' });
    const t = await r.text();
    let j; try { j = JSON.parse(t); } catch (e) { throw new Error('Google Sheet trả về dữ liệu không hợp lệ. Kiểm tra lại URL và quyền truy cập "Bất kỳ ai".'); }
    if (!j.ok) throw new Error(j.error || 'Lỗi Google Sheet');
    return j;
  }
  // chuyển cài đặt <-> danh sách Key/Value (dễ đọc, sửa trực tiếp trên Google Sheet)
  const KEYMAP = [
    ['fileDIM', 'FileName DIM'], ['fileDIM2', 'FileName DIM 2'], ['reportNote', 'FileName Report Note'],
    ['folderManifest', 'Folder Menifest'], ['LN', 'L/N'], ['dropTotalRows', 'Drop Total rows (Data ALSE)'], ['compat', 'Compat mode v1.6.3']
  ];
  const HCOLS = 'ABCDEFGHI';
  function settingsToPairs(s) {
    const out = KEYMAP.map(([k, label]) => [label, typeof s[k] === 'boolean' ? (s[k] ? 'TRUE' : 'FALSE') : String(s[k] == null ? '' : s[k])]);
    for (let i = 0; i < 9; i++) out.push(['Header ' + HCOLS[i], String((s.header || [])[i] || '')]);
    return out;
  }
  function pairsToSettings(pairs, base) {
    const s = Object.assign({}, base); s.header = (base.header || []).slice();
    const m = new Map(pairs.map(p => [String(p[0]).trim(), p[1]]));
    for (const [k, label] of KEYMAP) if (m.has(label)) {
      const v = m.get(label);
      s[k] = typeof base[k] === 'boolean' ? (v === true || String(v).toUpperCase() === 'TRUE') : String(v);
    }
    for (let i = 0; i < 9; i++) if (m.has('Header ' + HCOLS[i])) s.header[i] = String(m.get('Header ' + HCOLS[i]));
    return s;
  }
  async function gsLoad(sync, base) {
    const j = await gsCall(sync, { action: 'get' });
    if (!j.pairs || !j.pairs.length) return { settings: null, updatedAt: null };
    return { settings: pairsToSettings(j.pairs, base), updatedAt: j.updatedAt };
  }
  async function gsSave(sync, settings) {
    return gsCall(sync, { action: 'save', pairs: settingsToPairs(settings), client: navigator.userAgent.slice(0, 80) });
  }

  root.CDStore = {
    loadWorkbookJSON, saveWorkbookJSON, loadSync, saveSync,
    getHandle, setHandle, pickFile, writeCsv, download, fsSupported, baseName,
    gsLoad, gsSave, settingsToPairs, pairsToSettings
  };
})(typeof self !== 'undefined' ? self : this);
