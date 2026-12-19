'use strict';

const view = Object.fromEntries(
  ['sign-in', 'wechat-login', 'status', 'workspace', 'workspace-actions', 'workspace-status', 'calculator', 'logout']
    .map(id => [id, document.getElementById(id)])
);
const guestHeader = document.querySelector('header.topbar');
let calculatorPort;
const endpoint = document.body.dataset.api.replace(/\/$/, '');
const storage = sessionStorage;
const tokenKey = 'yorlyn-experience-session';
const challengeKey = 'yorlyn-experience-verifier';
const adminReturnKey = 'yorlyn-experience-admin-return';

function b64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

async function request(path, options = {}) {
  const headers = {};
  const token = storage.getItem(tokenKey);
  if (token) headers.Authorization = 'Bearer ' + token;
  if (options.body) headers['Content-Type'] = 'application/json';
  if (options.bytes) headers['Content-Type'] = 'application/octet-stream';
  const limit = AbortSignal.timeout(path === '/imposition/jobs' ? 60000 : 22000);
  const response = await fetch(endpoint + path, {
    method: options.method || 'GET',
    headers,
    body: options.bytes || (options.body ? JSON.stringify(options.body) : undefined),
    cache: 'no-store',
    credentials: 'omit',
    signal: options.signal ? AbortSignal.any([options.signal, limit]) : limit
  });
  if (!response.ok) {
    const info = await response.json().catch(() => ({}));
    const error = new Error(info.message || '体验服务请求失败');
    error.status = response.status;
    throw error;
  }
  return response.json();
}

function showLogin(message, available = true) {
  window.experienceImposition?.disable();
  calculatorPort?.close();
  calculatorPort = null;
  view.workspace.hidden = true;
  guestHeader.hidden = false;
  view.calculator.removeAttribute('src');
  view['sign-in'].hidden = false;
  view['wechat-login'].disabled = !available;
  view.status.textContent = message;
}

// Only fixed UI actions are accepted on the channel of the verified calculator.
function onCalculatorAction(event) {
  if (view.workspace.hidden || view.calculator.hidden || view.logout.disabled) return;
  switch (event.data) {
    case 'open-excel': window.experienceImposition?.open(); break;
    case 'home': location.assign('/'); break;
    case 'logout': view.logout.click(); break;
  }
}

async function showCalculator(path, imposition) {
  // Fetch as data through the authenticated API. Navigation stays on the official site.
  const {gzip} = await request('/view', {method:'POST',body:{ticket:path.slice('/view/'.length)}});
  const packed = Uint8Array.from(atob(gzip), c => c.charCodeAt(0));
  const decoded = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  const bytes = await new Response(decoded).arrayBuffer();
  const frame = view.calculator;
  return new Promise((resolve,reject) => {
    let channel;
    function finish(ok) {
      clearTimeout(timer);
      window.removeEventListener('message',receive);
      if (ok) {
        calculatorPort = channel;
        channel.onmessage = onCalculatorAction;
        resolve();
      } else {
        channel?.close();
        reject(new Error('报价加载未完成'));
      }
    }
    function receive(event) {
      if (event.source !== frame.contentWindow || event.origin !== 'null' ||
          event.data !== 'yorlyn-quote-frame' || !event.ports[0]) return;
      window.removeEventListener('message', receive);
      channel = event.ports[0];
      channel.onmessage = response => finish(response.data === 'ready');
      channel.postMessage({bytes, imposition: Boolean(imposition)}, [bytes]);
    }
    const timer = setTimeout(() => finish(false),20000);
    window.addEventListener('message',receive);
    frame.src = './quote-frame.html?v=20261220-layout1';
  });
}

async function showWorkspace() {
  const session = await request('/session');
  const returnToAdmin = storage.getItem(adminReturnKey) === '1';
  storage.removeItem(adminReturnKey);
  if (returnToAdmin) {
    location.replace('./admin/');
    return;
  }
  guestHeader.hidden = true;
  view['sign-in'].hidden = true;
  view.workspace.hidden = false;
  if (session.imposition) window.experienceImposition?.enable();
  view['workspace-status'].textContent = '正在打开报价体验…';
  const {path} = await request('/quote', {method: 'POST'});
  if (!/^\/view\/[A-Za-z0-9_-]{43}$/.test(path)) throw new Error('报价入口无效');
  try {
    await showCalculator(path, session.imposition);
    view['workspace-status'].textContent = '';
  } catch (_) {
    view.calculator.hidden = true;
    view['workspace-actions'].hidden = false;
    view['workspace-status'].textContent = '报价加载未完成，请在原标签页刷新后重试。';
  }
}

view['wechat-login'].addEventListener('click', async () => {
  view['wechat-login'].disabled = true;
  try {
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    const {url} = await request('/start', {method: 'POST', body: {challenge}});
    const target = new URL(url);
    if (target.origin !== 'https://open.weixin.qq.com' || target.pathname !== '/connect/qrconnect' ||
        target.searchParams.get('redirect_uri') !== new URL('/experience/', location.origin).href ||
        target.searchParams.get('scope') !== 'snsapi_login' ||
        (location.origin === 'https://yorlyn.com' && target.searchParams.get('appid') !== 'wx8bae35e859d94f83')) throw new Error('登录地址无效');
    storage.setItem(challengeKey, verifier);
    location.assign(target.href);
  } catch (_) {
    showLogin('暂时无法打开微信扫码。请稍后重试。');
  }
});

view.logout.addEventListener('click', async () => {
  view.logout.disabled = true;
  try {
    await request('/logout', {method: 'POST'});
    storage.removeItem(tokenKey);
    showLogin('已退出登录。');
  } catch (_) {
    view['workspace-status'].textContent = '暂未完成退出，请重试。';
  } finally {
    view.logout.disabled = false;
  }
});

async function initialize() {
  const params = new URLSearchParams(location.search);
  if (params.get('next') === 'admin') storage.setItem(adminReturnKey, '1');
  const callback = params.has('code') || params.has('state') || params.has('error');
  const verifier = storage.getItem(challengeKey);
  if (callback) {
    history.replaceState(null, '', location.pathname);
    storage.removeItem(challengeKey);
  }
  if (!endpoint) return;
  view.status.textContent = '正在连接微信登录服务…';
  try {
    const {ready} = await request('/status');
    if (!ready) return showLogin('微信扫码登录暂未开放。', false);
    if (callback) {
      if (!verifier) return showLogin('请从当前页面重新发起微信扫码。');
      const {token} = await request('/finish', {method: 'POST', body: {code: params.get('code'), state: params.get('state'), verifier}});
      storage.setItem(tokenKey, token);
    }
    if (storage.getItem(tokenKey)) {
      try { return await showWorkspace(); }
      catch (error) {
        if (error.status !== 401) throw error;
        storage.removeItem(tokenKey);
      }
    }
    showLogin('');
  } catch (_) {
    showLogin(callback ? '微信授权未完成，请重新扫码。' : '体验服务暂时不可用，请稍后重试。', callback);
  }
}
void initialize();
