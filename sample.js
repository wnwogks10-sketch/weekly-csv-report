(function (root) {
  'use strict';
  const csv = 'id,date,sales,cost\nP01,2026-11-23,100000,60000\nP02,2026-11-24,120000,70000\nP03,2026-11-25,80000,50000\nP04,2026-11-26,150000,90000\nP05,2026-11-27,200000,120000\nP06,2026-11-28,300000,180000\nP07,2026-11-29,250000,150000\nC01,2026-11-30,140000,80000\nC02,2026-12-01,160000,90000\nC03,2026-12-02,90000,60000\nC04,2026-12-03,170000,100000\nC05,2026-12-04,220000,130000\nC06,2026-12-05,330000,190000\nC07,2026-12-06,290000,170000\nA01,2026-12-02,-20000,-5000\nOUT,2026-11-22,999000,555000\n';
  const settings = {dateColumn: 'date', salesColumn: 'sales', costColumn: 'cost', idColumn: 'id', weekStart: '2026-11-30', unit: '원', missingDays: 'unknown', note: '가상 자료. 매출은 조정액 반영, 비용은 예제에 입력된 운영비만 포함.'};
  const api = {csv, settings};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WeeklySample = api;
})(typeof window !== 'undefined' ? window : globalThis);
