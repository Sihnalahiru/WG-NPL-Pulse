import * as XLSX from 'xlsx';
import type {
  FbIncentiveColumnMapping,
  FbIncentiveReportDataset,
  FbIncentiveSheetData,
} from '../types/recovery';

function cleanHeaderText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\s\u00A0\r\n]+/g, ' ')
    .trim();
}

function parseNumericValue(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  const str = String(raw ?? '')
    .replace(/\u00A0/g, ' ')
    .trim();
  if (!str || str === '-' || str === '--' || /^(n\/a|nil|null)$/i.test(str)) {
    return null;
  }
  const isParenNeg = /^\(.*\)$/.test(str);
  const stripped = str
    .replace(/[(),%\s]/g, '')
    .replace(/^(rs\.?|lkr)/i, '')
    .replace(/,/g, '');
  if (!stripped || !/^-?\d+(\.\d+)?$/.test(stripped)) {
    return null;
  }
  const n = Number(stripped);
  if (!Number.isFinite(n)) return null;
  return isParenNeg ? -Math.abs(n) : n;
}

function formatCellValue(raw: unknown, isDateHint: boolean): string | number {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return '';
    if (isDateHint && raw > 25000 && raw < 75000) {
      const parsed = XLSX.SSF.parse_date_code(raw);
      if (parsed?.y && parsed?.m && parsed?.d) {
        return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
      }
    }
    return raw;
  }
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const str = String(raw).replace(/\u00A0/g, ' ').trim();
  if (!str) return '';
  const num = parseNumericValue(str);
  if (num !== null && !/^[A-Z]{2,}/i.test(str)) {
    return num;
  }
  return str;
}

function detectHeaderRow(rows: unknown[][]): number {
  const keywordRegex =
    /(officer|name|staff|employee|emp|me\b|mo\b|ro\b|contract|incentive|payout|bonus|commission|target|achiev|disburse|finance|collection|ratio|product|fb\b|net|gross|total)/i;
  let bestIdx = 0;
  let bestScore = -1;

  const limit = Math.min(18, rows.length - 1);
  for (let r = 0; r < limit; r++) {
    const row = rows[r] || [];
    const nonEmpty = row.filter((c) => cleanHeaderText(c) !== '');
    if (nonEmpty.length < 2) continue;

    let textCount = 0;
    let kwHits = 0;
    for (const c of nonEmpty) {
      const txt = cleanHeaderText(c);
      if (parseNumericValue(txt) === null) textCount += 1;
      if (keywordRegex.test(txt)) kwHits += 1;
    }

    const nextRow = rows[r + 1] || [];
    const nextNonEmpty = nextRow.filter((c) => cleanHeaderText(c) !== '').length;
    if (nextNonEmpty < 2) continue;

    const score = kwHits * 5 + textCount * 1.5 - r * 0.25;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = r;
    }
  }
  return bestIdx;
}

function detectColumnMapping(
  headers: string[],
  numericColumns: string[],
): FbIncentiveColumnMapping {
  const findCol = (patterns: RegExp[], numericOnly = false): string | undefined => {
    const pool = numericOnly ? numericColumns : headers;
    for (const re of patterns) {
      const hit = pool.find((h) => re.test(h));
      if (hit) return hit;
    }
    return undefined;
  };

  const contractNoCol = findCol([
    /\bcontract\s*(no|number|link)?\b/i,
    /\bloan\s*(no|id)\b/i,
    /\bfacility\s*(no|id)\b/i,
  ]);
  const customerNameCol = findCol([
    /\b(customer|client|cus)\s*name\b/i,
    /\bborrower\b/i,
  ]);
  const officerCol = findCol([
    /\b(officer|marketing\s*officer|recovery\s*officer|sales\s*officer|executive|staff|employee|emp\s*name|me\s*name|mo\s*name|ro\s*name|user)\b/i,
    /^(mo|ro|me|officer|name|staff)$/i,
  ]);
  const productCol = findCol([
    /\b(product|vehicle\s*type|category|segment|scheme|branch|dept|department)\b/i,
  ]);

  const netIncentiveCol = findCol(
    [
      /\bnet\s*(fb\s*)?(incentive|payout|payable|commission|bonus|amount)\b/i,
      /\b(total|final)\s*(fb\s*)?(incentive|payout|payable|commission|bonus)\b/i,
      /\b(fb\s*)?(incentive|payout|payable|commission|bonus)\s*(rs|lkr|amt|amount)?\b/i,
    ],
    true,
  );
  const grossIncentiveCol = findCol(
    [/\bgross\s*(incentive|commission|bonus|payout)\b/i, /\bearned\b/i],
    true,
  );
  const deductionCol = findCol(
    [/\b(deduction|penalty|clawback|hold|tax|less)\b/i],
    true,
  );
  const achievementPctCol = findCol(
    [
      /\b(ach|achievement|target|coll|collection|90)\s*%|\b(%|pct|ratio|rate)\b/i,
      /%/,
    ],
    true,
  );
  const targetCol = findCol(
    [/\b(target|budget|quota|slab|goal|norm)\b/i],
    true,
  );
  const achievedCol = findCol(
    [
      /\b(achiev(ed|ement)?|actual|finance\s*amount|disburs(ed|ement)?|collection|volume|sales)\b/i,
    ],
    true,
  );
  const paidCountCol = findCol(
    [/\bpaid\s*(count|cases|contracts|no)?\b/i, /\bcollected\s*count\b/i],
    true,
  );
  const casesCountCol = findCol(
    [
      /\b(total\s*)?(cases|contracts|units|count|deals|nos?|facilities|fb\s*count)\b/i,
    ],
    true,
  );

  return {
    officerCol,
    contractNoCol,
    customerNameCol,
    productCol,
    casesCountCol,
    paidCountCol,
    targetCol,
    achievedCol,
    achievementPctCol,
    grossIncentiveCol,
    deductionCol,
    netIncentiveCol: netIncentiveCol ?? grossIncentiveCol,
  };
}

function extractPeriodHint(rows: unknown[][], fileName: string): string | undefined {
  const monthRe =
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*[-/]?\s*(20\d{2}|\d{2})\b/i;
  for (let r = 0; r < Math.min(6, rows.length); r++) {
    const joined = (rows[r] || []).map((c) => cleanHeaderText(c)).join(' ');
    const m = joined.match(monthRe);
    if (m) return `${m[1]} ${m[2].length === 2 ? `20${m[2]}` : m[2]}`;
  }
  const fm = fileName.match(monthRe);
  if (fm) return `${fm[1]} ${fm[2].length === 2 ? `20${fm[2]}` : fm[2]}`;
  return undefined;
}

export function parseFbIncentiveWorkbook(
  buffer: ArrayBuffer,
  fileName: string,
  fileSizeBytes?: number,
): FbIncentiveReportDataset {
  const wb = XLSX.read(buffer, { type: 'array', raw: true });
  if (!wb.SheetNames.length) {
    throw new Error('The uploaded FB Incentive file contains no worksheets.');
  }

  const sheets: FbIncentiveSheetData[] = [];
  let globalPeriod: string | undefined;

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    if (rawRows.length < 2) continue;

    const headerIdx = detectHeaderRow(rawRows);
    const rawHeaderRow = rawRows[headerIdx] || [];
    const seenHeaders = new Map<string, number>();
    const colIndexPairs: { idx: number; header: string; isDateHint: boolean }[] = [];

    rawHeaderRow.forEach((cell, idx) => {
      const base = cleanHeaderText(cell);
      if (!base) return;
      const count = (seenHeaders.get(base.toLowerCase()) || 0) + 1;
      seenHeaders.set(base.toLowerCase(), count);
      const uniqueHeader = count === 1 ? base : `${base} (${count})`;
      colIndexPairs.push({
        idx,
        header: uniqueHeader,
        isDateHint: /\b(date|month|period|printed)\b/i.test(uniqueHeader),
      });
    });

    if (colIndexPairs.length < 2) continue;

    const titleLines: string[] = [];
    for (let r = 0; r < headerIdx; r++) {
      const txt = (rawRows[r] || [])
        .map((c) => cleanHeaderText(c))
        .filter(Boolean)
        .join(' · ');
      if (txt) titleLines.push(txt);
    }
    const periodLabel = extractPeriodHint(rawRows, fileName);
    if (!globalPeriod && periodLabel) globalPeriod = periodLabel;

    const parsedRows: Record<string, string | number>[] = [];
    for (let r = headerIdx + 1; r < rawRows.length; r++) {
      const row = rawRows[r] || [];
      const rowObj: Record<string, string | number> = {};
      let nonEmptyCount = 0;
      let firstText = '';

      for (const col of colIndexPairs) {
        const rawCell = col.idx < row.length ? row[col.idx] : '';
        const val = formatCellValue(rawCell, col.isDateHint);
        rowObj[col.header] = val;
        if (val !== '') {
          nonEmptyCount += 1;
          if (!firstText && typeof val === 'string') firstText = val;
        }
      }

      if (nonEmptyCount === 0) continue;
      if (
        /^(grand\s*total|sub\s*total|subtotal|branch\s*total|total|summary)$/i.test(
          firstText.trim(),
        )
      ) {
        continue;
      }
      // Also skip rows where every leading text label is a "Total" row
      const labelConcat = colIndexPairs
        .slice(0, 3)
        .map((c) => String(rowObj[c.header] ?? '').trim())
        .join(' ')
        .trim();
      if (/^(grand\s*total|sub\s*total|branch\s*total|total)\b/i.test(labelConcat)) {
        continue;
      }

      parsedRows.push(rowObj);
    }

    if (parsedRows.length === 0) continue;

    const headers = colIndexPairs.map((c) => c.header);
    const numericColumns: string[] = [];
    const pctColumns: string[] = [];
    const currencyColumns: string[] = [];
    const columnTotals: Record<string, number> = {};

    for (const h of headers) {
      let numHits = 0;
      let strHits = 0;
      let sum = 0;
      for (const row of parsedRows) {
        const v = row[h];
        if (v === '' || v === undefined) continue;
        if (typeof v === 'number') {
          numHits += 1;
          sum += v;
        } else {
          strHits += 1;
        }
      }
      if (numHits > 0 && numHits >= strHits) {
        numericColumns.push(h);
        columnTotals[h] = Math.round(sum * 100) / 100;
        if (/(%|pct|ratio|rate|achiev.*%)/i.test(h)) {
          pctColumns.push(h);
        } else if (
          /(incentive|payout|bonus|commission|allowance|deduction|amount|amt|rs|lkr|target|budget|finance|disburs|collection|due|debtor|npl|value)/i.test(
            h,
          )
        ) {
          currencyColumns.push(h);
        }
      }
    }

    const detectedMapping = detectColumnMapping(headers, numericColumns);
    sheets.push({
      sheetName,
      title: titleLines[0],
      periodLabel,
      headers,
      rows: parsedRows,
      numericColumns,
      pctColumns,
      currencyColumns,
      columnTotals,
      detectedMapping,
    });
  }

  if (sheets.length === 0) {
    throw new Error(
      'No readable table rows were found in the uploaded FB Incentive workbook.',
    );
  }

  return {
    fileName,
    uploadedAt: new Date().toISOString(),
    uploadedBy: 'Admin',
    periodLabel: globalPeriod,
    fileSizeBytes,
    sheets,
  };
}

export function exportFbIncentiveReportWorkbook(
  report: FbIncentiveReportDataset,
  activeSheetName?: string,
): void {
  const wb = XLSX.utils.book_new();
  const sheetsToExport = activeSheetName
    ? report.sheets.filter((s) => s.sheetName === activeSheetName)
    : report.sheets;

  for (const sheet of sheetsToExport.length ? sheetsToExport : report.sheets) {
    const ws = XLSX.utils.json_to_sheet(sheet.rows, { header: sheet.headers });
    const safeName = sheet.sheetName.slice(0, 31) || 'FB_Incentive';
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  }

  const base = report.fileName.replace(/\.(xlsx|xls|csv)$/i, '');
  XLSX.writeFile(wb, `${base}_Summary.xlsx`);
}
