/* Standalone CSV parsing and comparison. No network or storage. */
(function (root) {
  'use strict';
  const LIMITS = Object.freeze({bytes: 5000000, rows: 20000, columns: 200, cell: 100000, fields: 500000, changes: 100000});
  function fail(message) { throw new Error(message); }
  function parseCSV(input, delimiter = ',') {
    if (typeof input !== 'string') fail('CSV 텍스트가 필요합니다.');
    if (![',', ';', '\t'].includes(delimiter)) fail('지원하지 않는 구분자입니다.');
    if (input.length > LIMITS.bytes) fail('파일이 너무 큽니다. 파일당 5 MB 이하로 나눠 주세요.');
    const text = input.replace(/^\uFEFF/, '');
    const records = [];
    let cells = [], field = '', quoted = false, closed = false, touched = false, line = 1, startLine = 1, fieldCount = 0;
    function pushField() {
      if (field.length > LIMITS.cell) fail('셀 내용이 100,000자를 넘습니다.');
      cells.push(field); field = ''; closed = false;
      if (++fieldCount > LIMITS.fields) fail('전체 셀이 500,000개를 넘습니다. 파일을 나눠 주세요.');
      if (cells.length > LIMITS.columns) fail('열이 200개를 넘습니다.');
    }
    function pushRow() {
      if (touched || cells.length || field.length) {
        pushField(); records.push({values: cells, line: startLine});
        if (records.length > LIMITS.rows + 1) fail('데이터가 20,000행을 넘습니다.');
      }
      cells = []; field = ''; touched = false; closed = false;
    }
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else { quoted = false; closed = true; }
        } else {
          field += ch;
          if (ch === '\r') { if (text[i + 1] === '\n') field += text[++i]; line++; }
          else if (ch === '\n') line++;
        }
      } else if (ch === delimiter) {
        pushField(); touched = true;
      } else if (ch === '\r' || ch === '\n') {
        pushRow(); if (ch === '\r' && text[i + 1] === '\n') i++;
        line++; startLine = line;
      } else if (closed) {
        fail(`${line}줄: 닫는 따옴표 뒤에 구분자나 줄바꿈이 필요합니다.`);
      } else if (ch === '"') {
        if (field.length) fail(`${line}줄: 따옴표는 셀의 첫 문자에만 쓸 수 있습니다.`);
        quoted = true; touched = true;
      } else { field += ch; touched = true; }
      if (field.length > LIMITS.cell) fail('셀 내용이 100,000자를 넘습니다.');
    }
    if (quoted) fail(`${startLine}줄에서 시작한 따옴표가 닫히지 않았습니다.`);
    pushRow();
    if (!records.length) fail('파일이 비어 있습니다. 첫 행에 열 이름이 필요합니다.');
    const headers = records.shift().values;
    if (headers.some(h => !h.trim())) fail('이름이 비어 있는 열이 있습니다.');
    if (new Set(headers).size !== headers.length) fail('중복된 열 이름이 있습니다. 이름을 다르게 지정해 주세요.');
    const rows = records.map(record => {
      if (record.values.length !== headers.length) fail(`${record.line}줄: 열 ${headers.length}개가 필요하지만 ${record.values.length}개입니다.`);
      return record;
    });
    return {headers, rows};
  }

  function compare(before, after, options = {}) {
    const keys = options.keys || [];
    const shared = before.headers.filter(h => after.headers.includes(h));
    if (!Array.isArray(keys) || !keys.length || new Set(keys).size !== keys.length || keys.some(k => !shared.includes(k))) fail('두 파일에 공통으로 있는 기준 열을 한 개 이상 선택해 주세요.');
    const columns = options.columns === undefined ? shared.filter(h => !keys.includes(h)) : options.columns;
    if (!Array.isArray(columns) || new Set(columns).size !== columns.length || columns.some(c => !shared.includes(c) || keys.includes(c))) fail('비교 열은 공통 열 중 기준 열을 제외하고 선택해 주세요.');
    const trim = options.trim === true;
    const norm = value => trim ? value.trim() : value;
    const issues = [];
    function index(table, side) {
      const map = new Map();
      const positions = keys.map(k => table.headers.indexOf(k));
      for (const row of table.rows) {
        const keyValues = positions.map(i => norm(row.values[i]));
        if (keyValues.some(v => !v.trim())) {
          issues.push({side, line: row.line, reason: 'empty_key', key: keyValues, values: row.values.slice()}); continue;
        }
        const key = JSON.stringify(keyValues);
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(row);
      }
      return map;
    }
    const left = index(before, 'before'), right = index(after, 'after');
    const ambiguous = new Set([...left, ...right].filter(([, rows]) => rows.length > 1).map(([key]) => key));
    for (const key of ambiguous) {
      for (const [side, map] of [['before', left], ['after', right]]) {
        const rows = map.get(key) || [];
        for (const row of rows) issues.push({side, line: row.line, reason: rows.length > 1 ? 'duplicate_key' : 'ambiguous_match', key: JSON.parse(key), values: row.values.slice()});
        map.delete(key);
      }
    }
    const added = [], removed = [], changed = [];
    let unchanged = 0, changeCount = 0;
    const positions = columns.map(column => [column, before.headers.indexOf(column), after.headers.indexOf(column)]);
    for (const [key, [oldRow]] of left) {
      const found = right.get(key);
      if (!found) { removed.push({key: JSON.parse(key), line: oldRow.line, values: oldRow.values.slice()}); continue; }
      const newRow = found[0];
      const changes = positions.flatMap(([column, oldIndex, newIndex]) => {
        const oldValue = oldRow.values[oldIndex], newValue = newRow.values[newIndex];
        if (norm(oldValue) === norm(newValue)) return [];
        if (++changeCount > LIMITS.changes) fail('변경 셀이 100,000개를 넘습니다. 파일이나 비교 열을 나눠 주세요.');
        return [{column, before: oldValue, after: newValue}];
      });
      if (changes.length) changed.push({key: JSON.parse(key), beforeLine: oldRow.line, afterLine: newRow.line, changes});
      else unchanged++;
    }
    for (const [key, [row]] of right) if (!left.has(key)) added.push({key: JSON.parse(key), line: row.line, values: row.values.slice()});
    const excludedBefore = issues.filter(x => x.side === 'before').length, excludedAfter = issues.length - excludedBefore;
    return {
      settings: {keys: keys.slice(), columns: columns.slice(), trim},
      schema: {before: before.headers.slice(), after: after.headers.slice(), added: after.headers.filter(h => !before.headers.includes(h)), removed: before.headers.filter(h => !after.headers.includes(h))},
      summary: {beforeRows: before.rows.length, afterRows: after.rows.length, added: added.length, removed: removed.length, changed: changed.length, changedCells: changed.reduce((n, r) => n + r.changes.length, 0), unchanged, excludedBefore, excludedAfter, duplicateGroups: ambiguous.size},
      added, removed, changed, issues
    };
  }

  function safeCell(value) {
    let text = String(value ?? '');
    // Spreadsheet-safe CSV is a display export. JSON preserves exact values.
    if (/^\s*[=+\-@]/u.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }
  function csv(rows) { return '\uFEFF' + rows.map(row => row.map(safeCell).join(',')).join('\r\n') + '\r\n'; }
  function reportCSV(result) {
    const rows = [['type', 'key_json', 'before_line', 'after_line', 'column', 'before', 'after', 'reason']];
    for (const r of result.changed) for (const c of r.changes) rows.push(['changed', JSON.stringify(r.key), r.beforeLine, r.afterLine, c.column, c.before, c.after, '']);
    const rowJSON = (side, values) => JSON.stringify(Object.fromEntries(result.schema[side].map((h, i) => [h, values[i]])));
    for (const r of result.added) rows.push(['added', JSON.stringify(r.key), '', r.line, '', '', rowJSON('after', r.values), '']);
    for (const r of result.removed) rows.push(['removed', JSON.stringify(r.key), r.line, '', '', rowJSON('before', r.values), '', '']);
    for (const r of result.issues) {
      rows.push(['excluded', JSON.stringify(r.key), r.side === 'before' ? r.line : '', r.side === 'after' ? r.line : '', '', r.side === 'before' ? rowJSON(r.side, r.values) : '', r.side === 'after' ? rowJSON(r.side, r.values) : '', r.reason]);
    }
    for (const column of result.schema.added) rows.push(['column_added', '', '', '', column, '', '', '']);
    for (const column of result.schema.removed) rows.push(['column_removed', '', '', '', column, '', '', '']);
    return csv(rows);
  }
  const api = {LIMITS, parseCSV, compare, csv, reportCSV};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CSVReview = api;
})(typeof window !== 'undefined' ? window : globalThis);
