'use strict';

const endpoint = document.body.dataset.api.replace(/\/$/, '');
const status = document.getElementById('admin-status');
const signIn = document.getElementById('sign-in');
const records = document.getElementById('records');
const body = document.getElementById('records-body');
const timeFormat = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'medium'
});
const eventName = {
  sign_in: '扫码登录成功',
  sign_in_failed: '扫码登录未完成',
  open_quote: '进入报价体验',
  start_imposition: '提交 Excel 多款拼版',
  sign_out: '退出登录'
};

async function showRecords() {
  if (!endpoint) {
    status.textContent = '体验后台暂未开通。';
    return;
  }
  const token = sessionStorage.getItem('yorlyn-experience-session');
  if (!token) {
    status.textContent = '请先登录管理员账号。';
    signIn.hidden = false;
    return;
  }
  try {
    const response = await fetch(endpoint + '/admin/events', {
      headers: {Authorization: 'Bearer ' + token},
      cache: 'no-store',
      credentials: 'omit',
      signal: AbortSignal.timeout(15000)
    });
    if (response.status === 401) {
      sessionStorage.removeItem('yorlyn-experience-session');
      status.textContent = '登录已过期，请重新扫码。';
      signIn.hidden = false;
      return;
    }
    if (response.status === 403) {
      status.textContent = '当前账号没有查看记录的权限。';
      // Only the current user's reference is shown, and only on the admin page.
      const profile = await fetch(endpoint + '/session', {
        headers:{Authorization:'Bearer ' + token}, credentials:'omit', cache:'no-store',
        signal:AbortSignal.timeout(10000)
      });
      if (profile.ok) {
        const {userId} = await profile.json();
        if (/^YQ-[A-F0-9]{20}$/.test(userId)) {
          const ownId = document.createElement('p');
          ownId.textContent = '当前体验编号 ' + userId;
          status.after(ownId);
        }
      }
      return;
    }
    if (!response.ok) throw new Error('无法读取记录');
    const {events} = await response.json();
    for (const event of events) {
      const row = body.insertRow();
      const at = timeFormat.format(new Date(event.at));
      for (const value of [at, event.userId || '—', eventName[event.action] || event.action]) row.insertCell().textContent = value;
    }
    records.hidden = events.length === 0;
    status.textContent = events.length === 0 ? '暂无体验记录。' : '';
  } catch (_) {
    status.textContent = '暂时无法读取使用记录。';
  }
}

void showRecords();
