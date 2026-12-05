# Weekly CSV Report

Turn one local CSV into a weekly sales and cost report. Select the date, sales, and cost columns, choose a Monday, and review that week alongside the previous seven days. Missing dates stay unknown unless you explicitly choose to treat them as zero.

![Weekly CSV Report with synthetic data](docs/preview.png)

## Run

Download the complete folder, extract it, and open `index.html` in a recent desktop Chrome or Edge. Keep all files together. No account, installation, server, or build step is needed. The interface is Korean.

Click **가상 예제로 체험** to try the fictional example. For your own CSV:

1. Select the file, encoding, and delimiter.
2. Choose separate columns for date, sales, and cost. Optionally choose a unique row ID.
3. Enter the Monday that starts the reporting week, the monetary unit, and a short note describing refunds, taxes, and included costs.
4. Click **주간 보고 만들기**. Review the dates, input warnings, daily records, and previous-week comparison.
5. Save the daily CSV, complete JSON, or plain-text report. Save the settings as JSON to reuse the column mapping next time; check the week start when loading it again.

The file must contain both sales and costs in the same unit and on a consistent basis. The app does not join separate files or convert currencies. One day can have several rows. Rows are not treated as order counts.

## Calculation rules

The selected period runs Monday through Sunday, inclusive, with the preceding seven days as the comparison period. Dates are literal calendar dates; there is no local-timezone conversion. Data outside both weeks is counted separately and excluded from totals.

Sales and costs are added exactly in hundredths using integer arithmetic. The balance is sales minus **only the costs provided in the selected column**. It is not net profit or operating profit. No margin, tax, or omitted expense is inferred.

All input rows are validated before filtering by period, including rows outside the reporting window. Blank or invalid dates, sales, and costs stop the whole report. A blank cost is not assumed to be zero. Negative amounts are accepted as adjustments and flagged when they fall inside either week.

If a unique ID column is selected, blank IDs and all rows sharing a duplicate ID are errors. IDs are trimmed and compared case-sensitively as text. Without an ID check, repeated date/sales/cost combinations are summed and reported as a warning, not automatically removed. These warnings cover the entire file, including out-of-window rows.

Dates without a row are unknown by default. The app shows recorded subtotals and withholds week-over-week changes if either week has missing dates. If you have confirmed the complete records, you can explicitly select **행이 없는 날짜를 0으로 처리**. Such days are labeled `assumed_zero`, and the report states this assumption.

Seven dates with records do not prove that every transaction or cost was supplied. The `complete` field in the JSON means date coverage is sufficient under the selected missing-day policy, not that the dataset has been independently audited.

When both weeks have sufficient date coverage, the app shows absolute changes. A percentage is calculated for sales and costs only when the previous total is positive: `(current - previous) / previous × 100`, rounded to two decimal places, with halfway cases rounded away from zero. Zero or negative previous totals produce no percentage. The balance uses an absolute change only.

## Input format

Dates must be real `YYYY-MM-DD` dates. The selected Monday and both weeks must lie within years 0001–9999. The parser preserves exact column names; choose the matching name rather than relying on automatic inference.

Money cells accept signed whole numbers or decimals with one or two fractional digits, up to 15 whole-number digits. Properly grouped thousands separators are accepted, for example `"1,234.50"` in a comma-separated CSV. `0.50` is accepted; `.50`, `1.`, `1e3`, currency symbols, malformed separators, empty cells, and more than two decimal places are rejected. Surrounding value whitespace is ignored. Aggregate totals can exceed an individual cell's limit without losing precision.

Supported encodings are UTF-8 and EUC-KR/CP949. Supported delimiters are comma, tab, and semicolon. Files are limited to 5 MB, 20,000 data rows, 200 columns, 500,000 fields including the header, and 100,000 characters per cell. Malformed quoting, repeated or blank headers, and inconsistent row widths are rejected. Settings imports are UTF-8 JSON, version 1, up to 20 KB.

## Examples

`examples/sample.csv` and `examples/settings.json` contain fictional data. There are 16 source rows, 15 rows inside the two weeks, one row outside, and one negative adjustment inside the current week.

| Metric | Previous week | Current week | Change |
| --- | ---: | ---: | ---: |
| Sales | 1,200,000 | 1,380,000 | +15.00% |
| Input costs | 720,000 | 815,000 | +13.19% |
| Sales minus input costs | 480,000 | 565,000 | +85,000 |

The dates are November 23–29 and November 30–December 6, 2026. The example's chosen unit is KRW, displayed as `원`.

`examples/missing-days.csv` omits December 5 and 6. Its current-week recorded subtotals are sales 760,000, costs 455,000, and balance 305,000. Changes remain unavailable under the default policy. `examples/invalid.csv` demonstrates a missing cost, an impossible date, and a repeated ID; it must not produce a report with the sample settings.

## Outputs and privacy

Daily CSV includes both weeks, original row counts, monetary strings, the unit, and each day's `recorded`, `unknown`, or `assumed_zero` status. Unknown amounts are blank, not zero. CSV output prefixes an apostrophe to values that might become spreadsheet formulas; JSON preserves exact monetary strings. Plain text includes scope, units, assumptions, and input warnings. None of these files is a corrected source ledger.

Changing a file or setting hides the old result and disables its downloads until you regenerate it. The page stores nothing in browser storage and sends nothing to a server. All scripts are local, with no network dependencies or analytics. Downloaded files include monetary data and your note; review them before sharing.

The screen shows up to 100 input errors. More than 1,000 errors abort checking instead of reporting partial success. There is no Excel workbook support, automatic accounting classification, currency conversion, bank reconciliation, or proof of source completeness. Large tables scroll horizontally on small screens; desktop use is recommended.

## Error export

When input validation fails, the error panel offers a CSV containing every reported error, including those beyond the first 100 displayed. Each row includes the source line, column, error code, original value, and explanation. Formula-like values receive an apostrophe prefix. Changing the input or settings clears this download until the next check.

The existing 1,000-error limit still applies. Exceeding it stops validation with a request to split the file; no partial error export or report is produced.

## Development

No npm dependencies. Run:

```sh
node --test tests/report.test.js
```

Tests cover sample reconciliation, exact decimals, large totals, calendar boundaries, missing dates, explicit zeros, negative adjustments, duplicate IDs, invalid rows, percentage rounding, and issue limits. Developed with AI assistance and synthetic data. No external adoption or business outcome is claimed.

## License and related tools

MIT; see [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).

[CSV Input Checker](https://github.com/wnwogks10-sketch/csv-input-checker) checks reusable field rules before reporting. [CSV Change Reviewer](https://github.com/wnwogks10-sketch/csv-change-reviewer) compares two versions of a CSV by key columns.
