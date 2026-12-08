'use strict';

const view = Object.fromEntries(
  ['sign-in', 'wechat-login', 'status', 'workspace', 'experience-id', 'workspace-status', 'calculator', 'logout', 'admin', 'records', 'records-body']
    .map(id => [id, document.getElementById(id)])
);
const endpoint = document.body.dataset.api.replace(/\/$/, '');
const storage = sessionStorage;
const tokenKey = 'yorlyn-experience-session';
const challengeKey = 'yorlyn-experience-verifier';
const timeFormat = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'medium'
});
const eventName = {
  sign_in: '扫码登录成功',
  sign_in_failed: '扫码登录未完成',
  open_quote: '进入报价体验',
  sign_out: '退出登录'
};

function b64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

async function request(path, options = {}) {
  const headers = {};
  const token = storage.getItem(tokenKey);
  if (token) headers.Authorization = 'Bearer ' + token;
  if (options.body) headers['Content-Type'] = 'application/json';
  const response = await fetch(endpoint + path, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
    credentials: 'omit',
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) {
    const error = new Error('体验服务请求失败');
    error.status = response.status;
    throw error;
  }
  return options.html ? response.text() : response.json();
}

function showLogin(message, available = true) {
  view.workspace.hidden = true;
  view.calculator.removeAttribute('src');
  view.records.hidden = true;
  view['sign-in'].hidden = false;
  view['wechat-login'].disabled = !available;
  view.status.textContent = message;
}

async function showWorkspace() {
  const session = await request('/session');
  view.admin.hidden = !session.admin;
  view['experience-id'].textContent = '体验编号 ' + session.userId;
  view['sign-in'].hidden = true;
  view.workspace.hidden = false;
  view['workspace-status'].textContent = '正在打开报价体验…';
  const {path} = await request('/quote', {method: 'POST'});
  if (!/^\/view\/[A-Za-z0-9_-]{43}$/.test(path)) throw new Error('报价入口无效');
  view.calculator.src = new URL(path, new URL(endpoint, location.origin)).href;
  view['workspace-status'].textContent = '使用示例价格试算';
}

view['wechat-login'].addEventListener('click', async () => {
  view['wechat-login'].disabled = true;
  try {
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    const {url} = await request('/start', {method: 'POST', body: {challenge}});
    const target = new URL(url);
    if (target.origin !== 'https://open.weixin.qq.com' || target.pathname !== '/connect/qrconnect') throw new Error('登录地址无效');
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

view.admin.addEventListener('click', async () => {
  view.admin.disabled = true;
  try {
    const {events} = await request('/admin/events');
    view['records-body'].replaceChildren();
    for (const event of events) {
      const row = view['records-body'].insertRow();
      for (const value of [timeFormat.format(new Date(event.at)), event.userId || '—', eventName[event.action] || event.action]) {
        row.insertCell().textContent = value;
      }
    }
    view.records.hidden = false;
  } catch (_) {
    view['workspace-status'].textContent = '暂时无法读取使用记录。';
  } finally {
    view.admin.disabled = false;
  }
});

async function initialize() {
  const params = new URLSearchParams(location.search);
  const callback = params.has('code') || params.has('state') || params.has('error');
  const verifier = storage.getItem(challengeKey);
  if (callback) {
    history.replaceState(null, '', location.pathname);
    storage.removeItem(challengeKey);
  }
  if (!endpoint) return;
  try {
    const {ready} = await request('/status');
    if (!ready) return;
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
