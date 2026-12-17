// Service Worker của "Mình Thương": giúp app cài được lên màn hình chính, mở nhanh và vẫn mở được khi mất mạng.
// Mỗi lần sửa danh sách SHELL hoặc cách cache, hãy tăng VERSION để điện thoại xoá cache cũ.
const VERSION = 'v1';
const SHELL_CACHE = 'shell-' + VERSION;   // khung app: html, css, js, icon
const FONT_CACHE = 'fonts-' + VERSION;    // Google Fonts
const IMG_CACHE = 'photos-' + VERSION;    // ảnh thu nhỏ từ Google Drive
const IMG_MAX = 300;                      // giữ tối đa bấy nhiêu ảnh, cũ nhất bị xoá trước

const SHELL = [
  './', './index.html', './manifest.json', './css/style.css',
  './js/env.js', './js/config.js', './js/utils.js', './js/drive.js', './js/milestones.js', './js/views.js',
  './js/lightbox.js', './js/splash.js', './js/music.js', './js/wish.js', './js/edit.js', './js/plans.js', './js/main.js',
  './assets/favicon.svg', './assets/icons/icon-192.png', './assets/icons/icon-512.png', './assets/icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  // Tải từng file riêng: thiếu một file (vd env.js khi chạy ở máy) cũng không làm hỏng việc cài
  e.waitUntil(caches.open(SHELL_CACHE).then(c => Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {}))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  const keep = [SHELL_CACHE, FONT_CACHE, IMG_CACHE];
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => !keep.includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Khung app: ưu tiên mạng (luôn lấy bản mới nhất vừa push), mất mạng mới dùng bản đã lưu
async function networkFirst(req) {
  const c = await caches.open(SHELL_CACHE);
  try {
    const r = await fetch(req);
    if (r.ok) c.put(req, r.clone()).catch(() => {});
    return r;
  } catch (err) {
    return (await c.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? c.match('./') : Response.error());
  }
}

// Font và ảnh: dùng bản đã lưu cho nhanh, đồng thời tải lại ngầm (font) hoặc chỉ tải khi chưa có (ảnh)
async function staleWhileRevalidate(req, name) {
  const c = await caches.open(name), hit = await c.match(req);
  const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()).catch(() => {}); return r; }).catch(() => hit);
  return hit || net;
}
async function cacheFirst(req, name, max) {
  const c = await caches.open(name), hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok || r.type === 'opaque') { try { await c.put(req, r.clone()); trim(c, max); } catch (err) { /* hết dung lượng: bỏ qua, ảnh vẫn hiện */ } }
  return r;
}
async function trim(c, max) { const ks = await c.keys(); for (let i = 0; i < ks.length - max; i++) await c.delete(ks[i]); }

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || req.headers.has('range')) return;          // không đụng tới tải lên, xoá, phát nhạc/clip
  if (url.origin === location.origin) {
    if (/\.(mp3|m4a|mp4|mov|webm)$/i.test(url.pathname)) return;           // nhạc nền: để trình duyệt tự xử lý
    return e.respondWith(networkFirst(req));
  }
  if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) return e.respondWith(staleWhileRevalidate(req, FONT_CACHE));
  // Ảnh Drive (lh3 / thumbnail): id ảnh không đổi nên lưu lâu dài, mở lại app là hiện ngay
  if (req.destination === 'image' && (url.hostname.endsWith('googleusercontent.com') || url.pathname === '/thumbnail'))
    return e.respondWith(cacheFirst(req, IMG_CACHE, IMG_MAX));
  // Còn lại (Drive API, đăng nhập Google, clip): luôn đi thẳng mạng
});
