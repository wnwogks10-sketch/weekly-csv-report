'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const {parseCSV} = require('../vendor/csv-review.js');
const {day, money, amount, percent, build, narrative, settings} = require('../report.js');
const sample = require('../sample.js');
const run = (csv = sample.csv, options = {}) => build(parseCSV(csv), {...sample.settings, ...options});
const small = (rows, options = {}) => run('id,date,sales,cost\n' + rows, {missingDays: 'zero', ...options});
test('sample reconciles source rows, week sums and changes', () => {
  const r = run(); assert.equal(r.state, 'ready');
  assert.deepEqual(r.previous.totals, {sales: '1200000.00', cost: '720000.00', balance: '480000.00'});
  assert.deepEqual(r.current.totals, {sales: '1380000.00', cost: '815000.00', balance: '565000.00'});
  assert.deepEqual(r.source, {rows: 16, selectedRows: 15, outsideRows: 1, negativeRows: 1, repeatedRows: 0});
  assert.equal(r.changes.sales.percent, '15.00'); assert.equal(r.changes.cost.percent, '13.19'); assert.equal(r.changes.balance.amount, '85000.00');
  assert.equal(r.current.daily.reduce((a, d) => a + money(d.sales), 0n), money(r.current.totals.sales));
});
test('missing dates remain unknown and withhold comparison by default', () => {
  const r = small('a,2026-11-30,100,30\n', {missingDays: 'unknown'});
  assert.equal(r.current.daysWithRows, 1); assert.equal(r.current.daily[1].sales, null); assert.equal(r.current.complete, false); assert.equal(r.changes, null);
});
test('explicit zero assumption fills missing dates with visible status', () => {
  const r = small('a,2026-11-30,100,30\n'); assert.equal(r.current.complete, true); assert.equal(r.current.daily[1].status, 'assumed_zero'); assert.equal(r.current.daily[1].sales, '0.00'); assert.equal(r.changes.sales.percent, null);
});
test('an explicitly recorded zero day is distinct from a missing day', () => {
  const r = small('a,2026-11-30,0,0\n', {missingDays: 'unknown'}); assert.equal(r.current.daily[0].status, 'recorded'); assert.equal(r.current.daysWithRows, 1);
});
test('week boundaries are inclusive Monday through Sunday', () => {
  const r = small('a,2026-11-22,999,0\nb,2026-11-23,10,0\nc,2026-11-29,20,0\nd,2026-11-30,30,0\ne,2026-12-06,40,0\nf,2026-12-07,888,0\n');
  assert.equal(r.previous.totals.sales, '30.00'); assert.equal(r.current.totals.sales, '70.00'); assert.equal(r.source.outsideRows, 2);
});
test('year rollover uses calendar dates without local timezone shifts', () => {
  const r = small('a,2025-12-28,10,1\nb,2025-12-29,20,2\nc,2026-01-04,30,3\n', {weekStart: '2025-12-29'});
  assert.equal(r.current.end, '2026-01-04'); assert.equal(r.current.totals.sales, '50.00'); assert.equal(r.previous.end, '2025-12-28');
});
test('dates validate leap years and reject rollover and timestamp strings', () => {
  for (const s of ['2000-02-29', '2024-02-29', '0001-01-01']) assert.notEqual(day(s), null);
  for (const s of ['1900-02-29', '2026-02-30', '0000-01-01', '2026-1-01', '2026-12-01T00:00:00']) assert.equal(day(s), null);
});
test('money parsing accepts exact decimals and correctly grouped commas', () => {
  assert.equal(money('  +1,234.50 '), 123450n); assert.equal(money('-0.01'), -1n); assert.equal(money('001'), 100n);
  for (const s of ['', ' ', '1,00', '12,345,67', '1.001', '1e3', '₩100', 'NaN', '.5', '1000000000000000']) assert.equal(money(s), null, s);
});
test('decimal sums do not use floating point arithmetic', () => {
  const r = small('a,2026-11-30,0.10,0.01\nb,2026-11-30,0.20,0.02\n'); assert.equal(r.current.totals.sales, '0.30'); assert.equal(r.current.totals.cost, '0.03'); assert.equal(r.current.totals.balance, '0.27');
});
test('large totals remain exact beyond the input cell magnitude', () => {
  const r = small('a,2026-11-23,999999999999999.99,0\nb,2026-11-30,999999999999999.99,0\nc,2026-11-30,999999999999999.99,0\n');
  assert.equal(r.current.totals.sales, '1999999999999999.98'); assert.equal(r.changes.sales.percent, '100.00');
});
test('percentage rounding handles positive and negative half values', () => { assert.equal(percent(100005n, 100000n), '0.01'); assert.equal(percent(99995n, 100000n), '-0.01'); });
test('zero and negative previous values never produce infinite growth', () => {
  for (const previous of ['0', '-10']) { const r = small(`a,2026-11-23,${previous},0\nb,2026-11-30,20,0\n`); assert.equal(r.changes.sales.percent, null); assert.equal(r.changes.sales.reason, 'nonpositive_previous'); }
});
test('negative adjustments are included and counted only inside the window', () => {
  const r = small('a,2026-11-30,100,50\nb,2026-11-30,-20,-10\nc,2026-11-01,-999,0\n'); assert.equal(r.current.totals.sales, '80.00'); assert.equal(r.current.totals.cost, '40.00'); assert.equal(r.source.negativeRows, 1);
});
test('blank money and invalid dates block the whole report', () => {
  for (const row of ['a,2026-11-30,100,\n', 'a,2026-02-30,100,30\n', 'a,2026-11-01,bad,20\n']) { const r = small(row); assert.equal(r.state, 'invalid'); assert.equal(r.current, undefined); }
});
test('duplicate IDs flag every repeated row without deduplication', () => {
  const r = small('a,2026-11-23,10,1\na,2026-11-30,20,2\n'); assert.equal(r.state, 'invalid'); assert.equal(r.issues.filter(x => x.code === 'duplicate_id').length, 2);
});
test('selected ID column requires values and trims whitespace', () => {
  assert.equal(small(',2026-11-30,1,1\n').issues[0].code, 'required_id'); assert.equal(small('a,2026-11-30,1,1\n a ,2026-12-01,2,1\n').state, 'invalid');
});
test('without ID checks, repeated values are summed and warned about', () => {
  const r = small('a,2026-11-30,10,1\na,2026-11-30,10,1\n', {idColumn: ''}); assert.equal(r.current.totals.sales, '20.00'); assert.equal(r.source.repeatedRows, 2);
});
test('different columns, a Monday and a unit are required', () => {
  for (const options of [{salesColumn: 'cost'}, {dateColumn: 'missing'}, {idColumn: 'sales'}, {weekStart: '2026-12-01'}, {weekStart: '0001-01-01'}, {unit: ''}, {unit: 'KRW\nUSD'}, {missingDays: 'guess'}]) assert.throws(() => run(sample.csv, options));
});
test('empty and entirely out-of-window input produce no report', () => { assert.throws(() => small(''), /데이터 행/); assert.throws(() => small('a,2026-01-01,1,1\n'), /해당하는 행/); });
test('header mapping and prototype-like names are ordinary strings', () => {
  const r = build(parseCSV('__proto__,constructor,value\n2026-11-30,10,3'), {...sample.settings,dateColumn:'__proto__',salesColumn:'constructor',costColumn:'value',idColumn:'',missingDays:'zero'}); assert.equal(r.current.totals.balance, '7.00');
});
test('reports serialize without BigInt and do not mutate the inputs', () => {
  const table = parseCSV(sample.csv), before = JSON.stringify([table,sample.settings]); const r = build(table,sample.settings); assert.deepEqual(JSON.parse(JSON.stringify(r)),r); assert.equal(JSON.stringify([table,sample.settings]),before);
});
test('narrative retains scope, missing days, units and adjustment warnings', () => {
  const text = narrative(run()); assert.match(text,/1380000.00/); assert.match(text,/순이익·영업이익이 아닙니다/); assert.match(text,/음수/); assert.match(narrative(small('a,2026-11-30,1,1\n',{missingDays:'unknown'})),/누락 날짜 확인 전/);
});
test('issue cap stops rather than returning a partial report', () => { assert.throws(() => small(Array.from({length: 1001},(_,i)=>`a${i},2026-11-30,,1`).join('\n')), /1,000/); });
