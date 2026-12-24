type Value = number | string | null | undefined;
const uk = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 20 });
const plurals = {
  row: 'rows',
  record: 'records',
  preset: 'presets',
  report: 'reports',
  invoice: 'invoices',
  claim: 'claims',
  visit: 'visits',
  contract: 'contracts',
  supplier: 'suppliers',
  employee: 'employees',
  'care worker': 'care workers',
  'service user': 'service users',
  assignment: 'assignments',
  timesheet: 'timesheets',
  'pay run': 'pay runs',
  payment: 'payments',
  file: 'files',
  download: 'downloads',
  export: 'exports',
  schedule: 'schedules',
  recipient: 'recipients',
  column: 'columns',
  filter: 'filters',
  exception: 'exceptions',
  hour: 'hours',
  minute: 'minutes',
  day: 'days',
  week: 'weeks',
  month: 'months',
  person: 'people',
  category: 'categories',
  request: 'requests',
  byte: 'bytes',
  'matching record': 'matching records',
  'attendance record': 'attendance records',
  'worker assignment': 'worker assignments',
  'unrated log': 'unrated logs',
  'raw row': 'raw rows',
  'missing duration': 'missing durations',
  'non-positive duration': 'non-positive durations',
};
type Unit = keyof typeof plurals;

function numeric(value: Value) {
  if (typeof value === 'number') return value;
  const text = value?.trim();
  return text && /^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text)
    ? Number(text.replaceAll(',', ''))
    : NaN;
}

export function numberText(value: Value) {
  const n = numeric(value);
  return Number.isFinite(n) ? uk.format(n) : '—';
}

export function quantity(value: Value, unit: Unit) {
  const n = numeric(value);
  return Number.isFinite(n) ? uk.format(n) + ' ' + (n === 1 ? unit : plurals[unit]) : '—';
}

export function pageText(page: number, size: number, total: number) {
  return 'Page ' + numberText(page) + ' of ' + numberText(Math.max(1, Math.ceil(total / size)));
}

export function rangeText(
  page: number,
  size: number,
  visible: number,
  total: number,
  unit: Unit = 'record',
) {
  const start = (page - 1) * size + 1;
  const end = Math.min(total, start + visible - 1);
  const range =
    end < start
      ? '0'
      : start === end
        ? numberText(start)
        : numberText(start) + '–' + numberText(end);
  return 'Showing ' + range + ' of ' + quantity(total, unit);
}
