import type { FinanceResult } from './finance.generated';

export type Layout = 'sheet1' | 'Sheet2' | 'both';
export type Rule = 'all' | 'positive';
export type WorkbookChoice = { layout: Layout; rule?: Rule };
type Values = FinanceResult['values'];
type Field = readonly [title: string, key: string | null, kind?: 'date' | 'time' | 'minutes'];

// NULL denotes a deliberately blank template field. Never synthesize a reason,
// a payroll decision, or an identifier from free text.
const times: Field[] = [
  ['Planned Start', 'Planned start', 'time'],
  ['Planned End', 'Planned end', 'time'],
  ['Planned Duration (m)', 'Planned minutes', 'minutes'],
  ['Actual Logged Start', 'Logged start', 'time'],
  ['Actual Logged End', 'Logged end', 'time'],
  ['Actual Duration (m)', 'Actual minutes', 'minutes'],
  ['Truncated duration', 'Truncated duration', 'minutes'],
  ['Start Variance (m)', 'Start variance', 'minutes'],
  ['Duration Variance (m)', 'Duration variance', 'minutes'],
];
const raw: Field[] = [
  ['SU Code', 'Reference'],
  ['SU First Name', 'First name'],
  ['SU Last Name', 'Last name'],
  ['SU 1st Line of Address', 'Address line 1'],
  ['SS Ref', 'SS Ref'],
  ['SU Team', 'Team'],
  ['Date', 'Actual date', 'date'],
  ['Date (Scheduled)', 'Date', 'date'],
  ['Booking Code', 'Booking code'],
  ['Interaction Type', 'Interaction'],
  ...times,
  ['Visit Overrun / Underrun Reason', null],
  ['Cancellation Requested by', null],
  ['Monitoring Failure Reason', null],
  ['Monitoring Failure Note', null],
  ['Pay Carer for Cancelled Visit', null],
  ['Type of Care', 'Care category'],
  ['CW', 'Worker'],
  ['CW Team', 'Worker team'],
  ['CW Code', 'Worker reference'],
  ['Contract Name', 'Contract name'],
];
const presentation: Field[] = [
  ['SS Ref', 'SS Ref'],
  ['SU Name', null],
  ['SU Address', 'Full address'],
  ['Date', 'Actual date', 'date'],
  ...times,
  ['Service Level', 'Care category'],
  ['CARE WORKER', 'Worker'],
  ['CARE WORKER Reference', null],
];
export const referenceColumns = [
  'SS Ref',
  'Service user',
  'Full address',
  'Date',
  'Planned start',
  'Planned end',
  'Planned minutes',
  'Logged start',
  'Logged end',
  'Actual minutes',
  'Truncated duration',
  'Start variance',
  'Duration variance',
  'Service level',
  'Worker',
  'Worker reference',
  'Funder',
  'Contract',
];
export function workbookKeys(layout: Layout) {
  const fields =
    layout === 'both' ? [...raw, ...presentation] : layout === 'sheet1' ? raw : presentation;
  return [...new Set([...fields.flatMap(([, key]) => (key ? [key] : [])), 'Date'])];
}
export function intervalIssue(v: Values) {
  const n = v['Actual minutes'];
  if (n == null || !n.trim()) return 'Missing interval';
  return !Number.isFinite(Number(n)) || Number(n) <= 0 ? 'Invalid interval' : '';
}
function cell(v: Values, [, key, kind]: Field) {
  if (!key) return null;
  const text = v[key] || (key === 'Actual date' ? v['Date'] : null);
  if (!text) return null;
  if (!kind) return String(text);
  if (kind === 'date') {
    const date = new Date(text + 'T00:00:00Z');
    if (!Number.isFinite(date.getTime())) throw new Error('Invalid report date');
    return date;
  }
  if (kind === 'time') {
    const [h, m, s = 0] = text.split(':').map(Number);
    const serial = (h * 3600 + m * 60 + s) / 86400;
    if (!Number.isFinite(serial) || serial < 0 || serial >= 1)
      throw new Error('Invalid report time');
    return serial;
  }
  const number = Number(text);
  if (!Number.isFinite(number)) throw new Error('Invalid minute value');
  return number;
}
export async function attendanceWorkbook(rows: FinanceResult[], choice: WorkbookChoice) {
  if (choice.layout === 'both' && !choice.rule) throw new Error('Choose a Sheet2 inclusion rule');
  const { Workbook } = await import('exceljs');
  const book = new Workbook();
  function add(name: string, fields: Field[], filter = false) {
    const sheet = book.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1, xSplit: 1 }] });
    sheet.columns = fields.map(([header, key, kind]) => ({
      header,
      width: Math.max(header.length + 4, kind ? 16 : 30),
      style: {
        numFmt:
          kind === 'date'
            ? 'dd/mm/yyyy'
            : kind === 'time'
              ? 'hh:mm:ss'
              : kind === 'minutes'
                ? key === 'Truncated duration'
                  ? '0'
                  : '0.00####'
                : '@',
      },
    }));
    sheet.getRow(1).font = { bold: true };
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: fields.length } };
    for (const { values } of rows) {
      const issue = intervalIssue(values);
      if (filter && issue) continue;
      const row = sheet.addRow(fields.map((field) => cell(values, field)));
      if (issue) {
        const evidence = row.getCell(fields.findIndex(([, key]) => key === 'Actual minutes') + 1);
        evidence.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE4C2' } };
      }
    }
  }
  if (choice.layout !== 'Sheet2') add('sheet1', raw);
  if (choice.layout !== 'sheet1') add('Sheet2', presentation, choice.rule === 'positive');
  return book.xlsx.writeBuffer();
}
