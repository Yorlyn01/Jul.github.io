'use strict';

window.experienceImposition = (() => {
  const fields = Object.fromEntries(['toggle','panel','example','template','file','form','capacity','run',
    'status','input-table','rows','empty','result','plan','download','metrics','plates']
    .map(name => [name, document.getElementById('imposition-' + name)]));
  const integer = new Intl.NumberFormat('zh-CN');
  const colNames = ['货号','条码','需求','本版枚数','产量','超印'];
  let session, rows = [], plans = [], jobId, downloads, expireDownloads;

  function appendRow(target, values, tag = 'td') {
    const row = target.insertRow();
    for (const value of values) {
      const cell = document.createElement(tag);
      if (tag === 'th') cell.scope = 'col';
      cell.textContent = value;
      row.append(cell);
    }
  }
  function setRows(data) {
    rows = data;
    fields.rows.replaceChildren();
    for (const row of rows) appendRow(fields.rows, [
      row.sku || '—', row.barcode || '—', integer.format(row.quantity), row.fixedCopies ?? '自动'
    ]);
    fields['input-table'].hidden = !rows.length;
    setPlans([]);
  }
  function setPlans(data) {
    if (!data.length) {
      clearTimeout(expireDownloads);
      downloads = null;
    }
    plans = data;
    fields.plan.replaceChildren(...plans.map(plan => new Option(plan.name, plan.id)));
    fields.result.hidden = !plans.length;
    fields.empty.hidden = Boolean(plans.length);
    renderPlan();
  }
  function renderPlan() {
    fields.plates.replaceChildren();
    fields.metrics.textContent = '';
    const plan = plans.find(item => item.id === fields.plan.value);
    if (!plan) return;
    const sheets = plan.plateRuns.reduce((sum, count) => sum + count, 0);
    fields.metrics.textContent = `${plan.plateCount} 版 · 净印 ${integer.format(sheets)} 张 · 实际产量 ${integer.format(plan.totalOutput)} · 超印 ${integer.format(plan.totalOverprint)}`;
    plan.plates.forEach((rows, index) => {
      const heading = document.createElement('h3');
      heading.textContent = `第 ${index + 1} 版 · 净印 ${integer.format(plan.plateRuns[index])} 张`;
      const wrapper = document.createElement('div');
      wrapper.className = 'imposition-table';
      const table = document.createElement('table');
      table.setAttribute('aria-label', heading.textContent);
      appendRow(table.createTHead(), colNames, 'th');
      const body = table.createTBody();
      for (const row of rows) appendRow(body, [row.sku || '—', row.barcode || '—',
        integer.format(row.assignedQuantity), row.copies, integer.format(row.actualOutput), integer.format(row.rowOverprint)]);
      wrapper.append(table);
      fields.plates.append(heading, wrapper);
    });
  }
  function setBusy(busy) {
    for (const key of ['example','file','capacity','plan','template','download']) fields[key].disabled = busy;
    fields.run.disabled = busy || !rows.length;
  }
  function showPanel(open) {
    fields.panel.hidden = !open;
    view.calculator.hidden = open;
    view['workspace-status'].hidden = open;
    fields.toggle.setAttribute('aria-expanded', String(open));
    fields.toggle.textContent = open ? '返回报价' : 'Excel 多款拼版';
  }
  async function perform(fn) {
    if (!session) return;
    const signal = session.signal;
    setBusy(true);
    const fetchData = async (path, options = {}) => {
      const data = await request('/imposition/' + path, {...options, signal});
      signal.throwIfAborted();
      return data;
    };
    try { await fn(fetchData, signal); }
    catch (error) {
      if (!signal.aborted) fields.status.textContent = error.status === 401 ? '登录已失效，请重新扫码。' : error.message;
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  function download(file, name) {
    const bytes = Uint8Array.from(atob(file), value => value.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  fields.toggle.addEventListener('click', () => showPanel(fields.panel.hidden));
  fields.example.addEventListener('click', () => void perform(async fetchData => {
    fields.status.textContent = '正在载入样例…';
    setRows((await fetchData('sample')).rows);
    fields.file.value = '';
    fields.status.textContent = `已载入 ${rows.length} 款样例。`;
  }));
  fields.template.addEventListener('click', () => void perform(async fetchData => {
    download((await fetchData('sample')).file, '约印助手-多款拼版样例.xlsx');
  }));
  fields.file.addEventListener('change', () => {
    const file = fields.file.files[0];
    if (!file) return;
    setRows([]);
    setBusy(false);
    fields.file.value = '';
    if (!file.name.toLowerCase().endsWith('.xlsx') || file.size > 512 * 1024) {
      fields.status.textContent = '请选择 512 KB 以内的 .xlsx 文件。';
      return;
    }
    void perform(async fetchData => {
      fields.status.textContent = '正在读取 Excel…';
      const data = await fetchData('import', {method:'POST', bytes:file});
      setRows(data.rows);
      const notes = [...(data.warnings || [])];
      if (data.mergedRows) notes.unshift(`已合并 ${data.mergedRows} 条同款数据。`);
      fields.status.textContent = [`已导入 ${rows.length} 款。`, ...notes].join(' ');
    });
  });
  fields.capacity.addEventListener('input', () => {
    setPlans([]);
    fields.status.textContent = rows.length ? '每版枚数已修改，请重新生成方案。' : '';
  });
  fields.form.addEventListener('submit', event => {
    event.preventDefault();
    if (!rows.length || fields.run.disabled) return;
    void perform(async (fetchData, signal) => {
      setPlans([]);
      fields.status.textContent = '正在生成拼版方案…';
      const begin = Date.now();
      const data = await fetchData('jobs', {method:'POST', body:{rows,capacity:fields.capacity.valueAsNumber}});
      jobId = data.id;
      if (data.status === 'completed') {
        setPlans(data.plans);
        downloads = {files:data.files, until:Date.now() + data.ttl};
        expireDownloads = setTimeout(() => { downloads = null; }, data.ttl);
        fields.status.textContent = `已生成 ${plans.length} 个方案。`;
        return;
      }
      while (Date.now() - begin < 65000) {
        const result = await fetchData('jobs/' + jobId);
        if (result.status === 'failed') throw new Error(result.message);
        if (result.status === 'completed') {
          setPlans(result.plans);
          fields.status.textContent = `已生成 ${plans.length} 个方案。`;
          return;
        }
        fields.status.textContent = `正在生成拼版方案，已等待 ${Math.floor((Date.now() - begin) / 1000)} 秒…`;
        await new Promise(resolve => setTimeout(resolve, 900));
        signal.throwIfAborted();
      }
      throw new Error('计算尚未完成，请稍后重试。');
    });
  });
  fields.plan.addEventListener('change', renderPlan);
  fields.download.addEventListener('click', () => void perform(async fetchData => {
    const plan = fields.plan.value;
    if (downloads) {
      const current = downloads;
      await request('/session', {signal:session.signal});
      if (current !== downloads || Date.now() >= current.until || !current.files[plan]) {
        throw new Error('拼版任务已失效，请重新计算。');
      }
      download(current.files[plan], '约印助手-拼版方案-' + plan + '.xlsx');
      return;
    }
    const data = await fetchData('jobs/' + jobId + '/excel/' + plan);
    download(data.file, '约印助手-拼版方案-' + plan + '.xlsx');
  }));
  return {
    enable() {
      session ||= new AbortController();
      fields.toggle.hidden = false;
    },
    disable() {
      session?.abort();
      session = null;
      jobId = null;
      setRows([]);
      setBusy(false);
      fields.capacity.value = '12';
      fields.file.value = '';
      fields.status.textContent = '';
      fields.toggle.hidden = true;
      showPanel(false);
    }
  };
})();
