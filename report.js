(function (root) {
  'use strict';
  const DAY = 86400000, MAX_ISSUES = 1000;
  function fail(message) { throw Error(message); }
  function day(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    const [y, m, d] = s.split('-').map(Number);
    if (y < 1 || m < 1 || m > 12 || d < 1 || d > 31) return null;
    const date = new Date(0); date.setUTCHours(0, 0, 0, 0); date.setUTCFullYear(y, m - 1, d);
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.getTime() / DAY : null;
  }
  const iso = n => new Date(n * DAY).toISOString().slice(0, 10);
  function money(raw) {
    const s = String(raw).trim();
    if (!/^[+-]?(?:\d{1,15}|\d{1,3}(?:,\d{3}){1,4})(?:\.\d{1,2})?$/.test(s)) return null;
    const unsigned = s.replace(/^[+-]/, '').replace(/,/g, ''), [whole, fraction = ''] = unsigned.split('.');
    return (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))) * (s.startsWith('-') ? -1n : 1n);
  }
  function amount(n) { const a = n < 0n ? -n : n; return (n < 0n ? '-' : '') + (a / 100n) + '.' + String(a % 100n).padStart(2, '0'); }
  function percent(current, previous) {
    if (previous <= 0n) return null;
    const delta = current - previous, absolute = delta < 0n ? -delta : delta;
    const rounded = (absolute * 10000n + previous / 2n) / previous;
    return amount(delta < 0n ? -rounded : rounded);
  }
  function settings(input, headers) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) fail('집계 설정이 필요합니다.');
    for (const key of ['dateColumn', 'salesColumn', 'costColumn']) if (typeof input[key] !== 'string' || !headers.includes(input[key])) fail('날짜·매출·비용 열을 각각 선택해 주세요.');
    const chosen = [input.dateColumn, input.salesColumn, input.costColumn];
    if (new Set(chosen).size !== 3) fail('날짜·매출·비용은 서로 다른 열이어야 합니다.');
    const idColumn = input.idColumn || '';
    if (idColumn && (!headers.includes(idColumn) || chosen.includes(idColumn))) fail('고유 ID는 별도의 열에서 선택해 주세요.');
    const start = day(input.weekStart);
    if (start === null || new Date(start * DAY).getUTCDay() !== 1) fail('보고 시작일은 실제 날짜인 월요일로 지정해 주세요.');
    if (start - 7 < day('0001-01-01') || start + 6 > day('9999-12-31')) fail('전주와 이번 주가 0001~9999년 범위 안에 있어야 합니다.');
    if (typeof input.unit !== 'string' || !input.unit.trim() || input.unit.length > 20 || /[\r\n\t]/.test(input.unit)) fail('금액 단위는 줄바꿈 없는 1~20자로 입력해 주세요.');
    if (input.missingDays !== 'unknown' && input.missingDays !== 'zero') fail('누락 날짜 처리 방식을 확인해 주세요.');
    const note = input.note ?? '';
    if (typeof note !== 'string' || note.length > 300 || /[\r\n\t]/.test(note)) fail('집계 메모는 줄바꿈 없는 300자 이내로 입력해 주세요.');
    return {dateColumn: input.dateColumn, salesColumn: input.salesColumn, costColumn: input.costColumn, idColumn, weekStart: input.weekStart, unit: input.unit.trim(), missingDays: input.missingDays, note};
  }
  function build(table, input) {
    const config = settings(input, table.headers), start = day(config.weekStart);
    const positions = [config.dateColumn, config.salesColumn, config.costColumn].map(x => table.headers.indexOf(x)), idIndex = table.headers.indexOf(config.idColumn);
    const issues = [], rows = [], ids = new Map(), signatures = new Map(); let negativeRows = 0;
    function issue(row, column, code, value, message) { if (issues.length >= MAX_ISSUES) fail('오류가 1,000개를 넘습니다. 파일을 나눠 확인해 주세요.'); issues.push({line: row.line, column, code, value, message}); }
    for (const row of table.rows) {
      const rawDate = row.values[positions[0]], rawSales = row.values[positions[1]], rawCost = row.values[positions[2]];
      const date = day(rawDate.trim()), sales = money(rawSales), cost = money(rawCost);
      if (date === null) issue(row, config.dateColumn, 'date', rawDate, '실제 날짜를 YYYY-MM-DD로 입력해 주세요.');
      if (sales === null) issue(row, config.salesColumn, 'money', rawSales, '매출은 빈칸 없이 숫자로 입력해 주세요. 소수는 둘째 자리까지 가능합니다.');
      if (cost === null) issue(row, config.costColumn, 'money', rawCost, '비용은 빈칸 없이 숫자로 입력해 주세요. 비용이 없으면 0을 입력하세요.');
      if (config.idColumn) {
        const id = row.values[idIndex].trim();
        if (!id) issue(row, config.idColumn, 'required_id', row.values[idIndex], '고유 ID가 비어 있습니다.');
        else { if (!ids.has(id)) ids.set(id, []); ids.get(id).push(row); }
      }
      if (date !== null && sales !== null && cost !== null) {
        const key = JSON.stringify([date, amount(sales), amount(cost)]);
        signatures.set(key, (signatures.get(key) || 0) + 1);
        rows.push({date, sales, cost, line: row.line});
      }
    }
    for (const repeated of ids.values()) if (repeated.length > 1) for (const row of repeated) issue(row, config.idColumn, 'duplicate_id', row.values[idIndex], `고유 ID가 ${repeated.length}행에 반복됩니다. 첫 시작 줄: ${repeated[0].line}`);
    if (issues.length) return {version: 1, state: 'invalid', settings: config, sourceRows: table.rows.length, issues: issues.sort((a, b) => a.line - b.line)};
    if (!rows.length) fail('데이터 행이 없습니다. 보고할 자료를 선택해 주세요.');
    function week(first) {
      const daily = Array.from({length: 7}, (_, i) => ({date: iso(first + i), rows: 0, sales: 0n, cost: 0n}));
      for (const row of rows) if (row.date >= first && row.date < first + 7) { const d = daily[row.date - first]; d.rows++; d.sales += row.sales; d.cost += row.cost; if (row.sales < 0n || row.cost < 0n) negativeRows++; }
      const sales = daily.reduce((a, d) => a + d.sales, 0n), cost = daily.reduce((a, d) => a + d.cost, 0n), missingDates = daily.filter(d => !d.rows).map(d => d.date);
      return {start: iso(first), end: iso(first + 6), rowCount: daily.reduce((a, d) => a + d.rows, 0), daysWithRows: 7 - missingDates.length, complete: !missingDates.length || config.missingDays === 'zero', missingDates, totals: {sales: amount(sales), cost: amount(cost), balance: amount(sales - cost)}, daily: daily.map(d => ({date: d.date, rows: d.rows, status: d.rows ? 'recorded' : config.missingDays === 'zero' ? 'assumed_zero' : 'unknown', sales: d.rows || config.missingDays === 'zero' ? amount(d.sales) : null, cost: d.rows || config.missingDays === 'zero' ? amount(d.cost) : null, balance: d.rows || config.missingDays === 'zero' ? amount(d.sales - d.cost) : null}))};
    }
    const previous = week(start - 7), current = week(start), selectedRows = previous.rowCount + current.rowCount;
    if (!selectedRows) fail('선택한 이번 주와 전주에 해당하는 행이 없습니다. 시작일을 확인해 주세요.');
    const repeatedRows = Array.from(signatures.values()).filter(n => n > 1).reduce((a, n) => a + n, 0), warnings = [];
    if (!previous.complete || !current.complete) warnings.push('행이 없는 날짜가 있어 입력분 합계만 표시합니다. 전주 대비 변화는 계산하지 않았습니다.');
    if (config.missingDays === 'zero' && previous.missingDates.length + current.missingDates.length) warnings.push('행이 없는 날짜를 사용자 설정에 따라 0으로 처리했습니다. 실제 무실적 여부를 도구가 확인한 것은 아닙니다.');
    if (negativeRows) warnings.push(`집계 기간의 ${negativeRows}행에 음수 매출 또는 비용이 있습니다. 조정값을 포함해 합산했습니다.`);
    if (repeatedRows) warnings.push(`파일 전체에서 날짜·매출·비용 조합이 반복되는 행 ${repeatedRows}개를 발견했습니다. 자동으로 제거하지 않았습니다. 고유 ID와 원본을 확인하세요.`);
    if (!config.note.trim()) warnings.push('집계 기준 메모가 없습니다. 환불·세금과 포함 비용의 범위를 확인해 주세요.');
    const changes = previous.complete && current.complete ? Object.fromEntries(['sales', 'cost', 'balance'].map(key => {
      const now = money(current.totals[key]), last = money(previous.totals[key]);
      // Totals may exceed an individual cell's 15-digit bound.
      const cents = text => BigInt(text.replace('.', ''));
      const a = now ?? cents(current.totals[key]), b = last ?? cents(previous.totals[key]);
      return [key, {amount: amount(a - b), percent: key === 'balance' ? null : percent(a, b), reason: key === 'balance' ? 'balance_amount_only' : b <= 0n ? 'nonpositive_previous' : null}];
    })) : null;
    return {version: 1, state: 'ready', settings: config, source: {rows: table.rows.length, selectedRows, outsideRows: table.rows.length - selectedRows, negativeRows, repeatedRows}, previous, current, changes, warnings};
  }
  function narrative(report) {
    if (report.state !== 'ready') fail('오류가 있는 자료로 보고 문장을 만들 수 없습니다.');
    const {current: c, previous: p, settings: s, changes} = report;
    const lines = [`주간 보고 | ${c.start} ~ ${c.end}`, `단위: ${s.unit}`, `입력분 매출: ${c.totals.sales}`, `입력분 비용: ${c.totals.cost}`, `매출 - 입력 비용 차액: ${c.totals.balance}`, `입력된 날짜: 이번 주 ${c.daysWithRows}/7일 · 전주 ${p.daysWithRows}/7일`, `집계 행: ${report.source.selectedRows}행 · 기간 밖 제외: ${report.source.outsideRows}행`];
    lines.push(changes ? `전주 대비 매출 증감액: ${changes.sales.amount} · 증감률: ${changes.sales.percent === null ? '계산 안 함 (전주 금액 0 이하)' : changes.sales.percent + '%'}` : '전주 대비 변화: 누락 날짜 확인 전 계산하지 않음');
    lines.push(`집계 기준: ${s.note || '미입력'}`, '차액은 선택한 비용만 차감한 값이며 순이익·영업이익이 아닙니다.', '입력된 날짜 수는 거래·비용의 누락 여부까지 확인한 결과가 아닙니다.');
    if (report.warnings.length) lines.push('', ...report.warnings);
    return lines.join('\n') + '\n';
  }
  const api = {day, money, amount, percent, settings, build, narrative, MAX_ISSUES};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WeeklyReport = api;
})(typeof window !== 'undefined' ? window : globalThis);
