'use strict';
const $ = id => document.getElementById(id);
let table = null, report = null, inputIssues = null, fileToken = 0, settingsToken = 0;
const columnControls = {'date-column': 'dateColumn', 'sales-column': 'salesColumn', 'cost-column': 'costColumn', 'id-column': 'idColumn'};
const exports = ['save-csv', 'save-json', 'save-text'];
function invalidate(message = '파일이나 집계 조건이 바뀌었습니다. 다시 보고를 만들어 주세요.') {
  report = null; inputIssues = null; $('save-issues').disabled = true; $('results').hidden = $('issues').hidden = true;
  for (const id of exports) $(id).disabled = true;
  $('error').textContent = ''; $('status').textContent = message;
}
function readSettings() {
  return {dateColumn: $('date-column').value, salesColumn: $('sales-column').value, costColumn: $('cost-column').value, idColumn: $('id-column').value, weekStart: $('week-start').value, unit: $('unit').value, missingDays: $('zero-days').checked ? 'zero' : 'unknown', note: $('note').value};
}
function columns(config = {}) {
  for (const [id, key] of Object.entries(columnControls)) {
    const select = $(id), desired = Object.hasOwn(config, key) ? config[key] : select.value; select.replaceChildren();
    const empty = new Option(id === 'id-column' ? '사용 안 함' : '열을 선택하세요', ''); select.add(empty);
    for (const header of table?.headers || []) select.add(new Option(header, header));
    if (desired && !table?.headers.includes(desired)) select.add(new Option(desired + ' (현재 파일에 없음)', desired));
    select.value = desired; select.disabled = !table;
  }
}
function applySettings(config) {
  columns(config); $('week-start').value = config.weekStart; $('unit').value = config.unit; $('zero-days').checked = config.missingDays === 'zero'; $('note').value = config.note || '';
}
async function loadFile() {
  const token = ++fileToken, prior = readSettings(); invalidate('CSV를 읽고 있습니다.'); table = null; $('build').disabled = $('save-settings').disabled = true;
  const file = $('data-file').files[0]; $('file-meta').textContent = file?.name || '선택한 파일 없음';
  if (!file) { columns(prior); $('status').textContent = 'CSV를 선택해 주세요.'; return; }
  try {
    if (file.size > CSVReview.LIMITS.bytes) throw Error('파일당 5 MB 이하로 나눠 주세요.');
    const text = new TextDecoder($('encoding').value, {fatal: true}).decode(await file.arrayBuffer());
    if (token !== fileToken) return;
    table = CSVReview.parseCSV(text, $('delimiter').value === 'tab' ? '\t' : $('delimiter').value);
    columns(readSettings());
    $('file-meta').textContent = `${file.name} · ${table.rows.length.toLocaleString('ko-KR')}행 · ${table.headers.length}열`;
    $('build').disabled = $('save-settings').disabled = false; $('status').textContent = '날짜·매출·비용 열과 이번 주 시작일을 확인해 주세요.';
  } catch (error) { if (token === fileToken) { table = null; columns(prior); $('error').textContent = error.message; $('status').textContent = '파일 또는 문자 인코딩을 확인해 주세요.'; } }
}
function formatted(value) {
  if (value === null) return '미확인';
  const [whole, fraction = '00'] = value.split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (fraction === '00' ? '' : '.' + fraction);
}
function appendRow(body, values, numbers = [], className = '') {
  const tr = document.createElement('tr'); tr.className = className;
  values.forEach((value, i) => { const td = document.createElement('td'); td.textContent = String(value); if (numbers.includes(i)) td.className = 'num'; tr.append(td); }); $(body).append(tr);
}
function showIssues(result) {
  inputIssues = result.issues; $('save-issues').disabled = false;
  $('issue-body').replaceChildren();
  for (const issue of result.issues.slice(0, 100)) appendRow('issue-body', [issue.line, issue.column, issue.value, issue.message]);
  $('issue-info').textContent = `오류 ${result.issues.length.toLocaleString('ko-KR')}개를 확인해 주세요. 일부 행을 빼고 집계하지 않았습니다.`;
  $('issues').hidden = false; $('status').textContent = '입력 오류로 보고를 만들지 않았습니다.';
}
function show() {
  const {current: c, previous: p, settings: s, source} = report;
  $('period').textContent = `이번 주 ${c.start} ~ ${c.end} · 전주 ${p.start} ~ ${p.end} · 단위 ${s.unit}`;
  $('coverage').replaceChildren();
  for (const text of [`이번 주 입력 ${c.daysWithRows}/7일`, `전주 입력 ${p.daysWithRows}/7일`, `집계 ${source.selectedRows}행 · 기간 밖 ${source.outsideRows}행`, '날짜 유무 기준 · 거래 누락 여부는 별도 확인']) { const span = document.createElement('span'); span.textContent = text; $('coverage').append(span); }
  $('stats').replaceChildren(); $('compare-body').replaceChildren();
  for (const [key, label] of [['sales', '입력분 매출'], ['cost', '입력분 비용'], ['balance', '매출 - 입력 비용 차액']]) {
    const div = document.createElement('div'); div.className = 'stat ' + key;
    const small = document.createElement('small'); small.textContent = label;
    const strong = document.createElement('strong'); strong.textContent = formatted(c.totals[key]);
    const detail = document.createElement('p'); detail.textContent = `${s.unit} · ${c.complete ? '설정한 기간 합계' : '자료가 있는 날짜의 소계'}`;
    div.append(small, strong, detail); $('stats').append(div);
    const change = report.changes?.[key];
    appendRow('compare-body', [label, formatted(p.totals[key]), formatted(c.totals[key]), change ? formatted(change.amount) : '누락 날짜 확인 필요', change?.percent !== null && change?.percent !== undefined ? change.percent + '%' : change?.reason === 'nonpositive_previous' ? '전주 금액 0 이하' : key === 'balance' && change ? '증감액만 표시' : '계산 안 함'], [1, 2, 3, 4]);
  }
  $('warnings').replaceChildren();
  for (const message of report.warnings) { const p = document.createElement('p'); p.className = 'warning'; p.textContent = message; $('warnings').append(p); }
  $('daily-body').replaceChildren();
  for (const [label, week] of [['이번 주', c], ['전주', p]]) for (const d of week.daily) appendRow('daily-body', [label, d.date, d.rows, formatted(d.sales), formatted(d.cost), formatted(d.balance), {recorded: '입력 있음', unknown: '미확인', assumed_zero: '사용자 설정 0'}[d.status]], [2, 3, 4, 5], d.status === 'unknown' ? 'unknown' : '');
  $('report-text').value = WeeklyReport.narrative(report); $('results').hidden = false;
  for (const id of exports) $(id).disabled = false;
  $('status').textContent = report.changes ? '보고를 만들었습니다. 집계 기준과 알림을 확인해 주세요.' : '입력분 소계를 만들었습니다. 누락 날짜 확인 전에는 전주 대비를 계산하지 않습니다.';
}
function build() {
  invalidate(); if (!table) return;
  try { const result = WeeklyReport.build(table, readSettings()); if (result.state === 'invalid') { showIssues(result); return; } report = result; show(); }
  catch (error) { $('error').textContent = error.message; $('status').textContent = '집계 기준과 입력 자료를 확인해 주세요.'; }
}
function download(name, text, type) { const url = URL.createObjectURL(new Blob([text], {type})); const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
for (const id of ['data-file', 'encoding', 'delimiter']) $(id).addEventListener('change', loadFile);
for (const id of [...Object.keys(columnControls), 'week-start', 'unit', 'zero-days', 'note']) { $(id).addEventListener('input', () => { settingsToken++; invalidate(); }); $(id).addEventListener('change', () => { settingsToken++; invalidate(); }); }
$('build').addEventListener('click', build);
$('sample').addEventListener('click', () => { fileToken++; settingsToken++; invalidate(); $('data-file').value = ''; $('encoding').value = 'utf-8'; $('delimiter').value = ','; table = CSVReview.parseCSV(WeeklySample.csv); applySettings(WeeklySample.settings); $('file-meta').textContent = '가상 예제 · 16행 · 4열'; $('build').disabled = $('save-settings').disabled = false; build(); });
$('clear').addEventListener('click', () => { fileToken++; settingsToken++; table = report = null; for (const id of Object.keys(columnControls)) $(id).value = ''; columns(); $('data-file').value = $('settings-file').value = $('week-start').value = $('note').value = ''; $('unit').value = '원'; $('zero-days').checked = false; $('encoding').value = 'utf-8'; $('delimiter').value = ','; $('build').disabled = $('save-settings').disabled = true; $('file-meta').textContent = '파일당 5 MB 이하 · 첫 행은 열 이름'; invalidate('CSV를 선택하거나 가상 예제로 시작하세요.'); });
$('save-settings').addEventListener('click', () => { try { const config = WeeklyReport.settings(readSettings(), table.headers); download('weekly-settings.json', JSON.stringify({version: 1, ...config}, null, 2) + '\n', 'application/json'); } catch (error) { $('error').textContent = error.message; } });
$('import-settings').addEventListener('click', () => { $('settings-file').value = ''; $('settings-file').click(); });
$('settings-file').addEventListener('change', async () => {
  const file = $('settings-file').files[0]; if (!file) return; const token = ++settingsToken; invalidate('설정을 읽고 있습니다.'); $('build').disabled = true;
  try {
    if (file.size > 20000) throw Error('설정 파일은 20 KB 이하로 나눠 주세요.');
    const input = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(await file.arrayBuffer()));
    if (token !== settingsToken) return;
    if (input.version !== 1 || Object.keys(input).some(k => !['version', 'dateColumn', 'salesColumn', 'costColumn', 'idColumn', 'weekStart', 'unit', 'missingDays', 'note'].includes(k))) throw Error('지원하지 않는 설정 파일입니다.');
    const config = WeeklyReport.settings(input, [input.dateColumn, input.salesColumn, input.costColumn, input.idColumn].filter(Boolean));
    invalidate('설정을 불러왔습니다. 파일과 보고 시작일을 확인해 주세요.'); applySettings(config);
  } catch (error) { if (token === settingsToken) $('error').textContent = '설정을 읽지 못했습니다. 기존 설정을 유지했습니다. ' + error.message; }
  finally { $('build').disabled = !table; }
});
$('save-issues').addEventListener('click', () => {
  if (!inputIssues) return;
  const rows = [['line', 'column', 'code', 'value', 'message'], ...inputIssues.map(issue => [issue.line, issue.column, issue.code, issue.value, issue.message])];
  download('weekly-input-issues.csv', CSVReview.csv(rows), 'text/csv;charset=utf-8');
});
$('save-csv').addEventListener('click', () => { if (!report) return; const rows = [['period', 'date', 'source_rows', 'sales', 'cost', 'sales_minus_input_cost', 'status', 'unit']]; for (const [label, week] of [['current', report.current], ['previous', report.previous]]) for (const d of week.daily) rows.push([label, d.date, d.rows, d.sales ?? '', d.cost ?? '', d.balance ?? '', d.status, report.settings.unit]); download('weekly-daily.csv', CSVReview.csv(rows), 'text/csv;charset=utf-8'); });
$('save-json').addEventListener('click', () => { if (report) download('weekly-report.json', JSON.stringify(report, null, 2) + '\n', 'application/json'); });
$('save-text').addEventListener('click', () => { if (report) download('weekly-report.txt', WeeklyReport.narrative(report), 'text/plain;charset=utf-8'); });
columns();
