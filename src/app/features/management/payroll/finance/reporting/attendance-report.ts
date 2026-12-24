import { metricLabel, approvedWork } from './finance-metrics';
import { numberText, quantity } from './finance-wording';
import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatSelectModule } from '@angular/material/select';
import { CvSelect } from '../../../../../shared/ui/select';
import { CardTonePipe } from '../../../../../shared/ui/card-tone.pipe';
import type { FinanceReporting } from './finance-reporting';
import type { FinanceResult, FinanceReportDefinition } from './finance.generated';
import { displayCell } from './report-builder';

export const attendanceColumns = [
  'Service user',
  'Reference',
  'SS Ref',
  'Address',
  'Worker',
  'Worker reference',
  'Date',
  'Planned start',
  'Planned end',
  'Planned minutes',
  'Logged start',
  'Logged end',
  'Actual minutes',
  'Start variance',
  'Duration variance',
  'Service level',
  'Funder',
  'Contract',
  'Service',
  'Role',
  'Status',
  'Charge',
];
const titles: Record<string, string> = {
  'Service user': 'Service user full name',
  Reference: 'SU reference',
  Address: 'Service user address',
  Worker: 'Care worker full name',
  'Worker reference': 'Worker reference',
  Date: 'Visit date',
  'Planned minutes': 'Planned duration (min)',
  'Actual minutes': 'Actual duration (min)',
  'Start variance': 'Start variance (min)',
  'Duration variance': 'Duration variance (min)',
  Service: 'Service type',
  Charge: 'Charge (£)',
};
export const attendanceTitle = (key: string) => titles[key] || key;
const signed = (n: number) =>
  (n > 0 ? '+' : '') + n.toLocaleString('en-GB', { maximumFractionDigits: 2 });
export function attendanceValue(row: FinanceResult, key: string) {
  const raw = row.values[key];
  if (!raw) return '';
  if (key.endsWith('variance') && Number.isFinite(Number(raw)))
    return signed(Number(raw));
  return displayCell(raw);
}
export function attendanceMetrics(m: Record<string, string | null>) {
  const visits = Number(m['Visits']),
    planned = Number(m['Planned minutes']),
    delta = m['Duration variance'] == null ? NaN : Number(m['Duration variance']);
  const share = (key: string) =>
    m[key] == null || m['Visits'] == null
      ? 'Unavailable'
      : visits
        ? ((100 * Number(m[key])) / visits).toFixed(1) + '% of visits'
        : 'No visits';
  return [
    [
      'Total Visits',
      numberText(m['Visits']),
      quantity(m['Assignments'], 'worker assignment'),
      'event_available',
      '#087cf0',
    ],
    [metricLabel('attendance-reports', 'Approved hours'), m['Approved hours'], 'Approved work linked to attendance', 'schedule', '#00a67d'],
    [
      'Billable Visits',
      numberText(m['Billable visits']),
      share('Billable visits'),
      'assignment_turned_in',
      '#9c45df',
    ],
    ['Late Starts', numberText(m['Late starts']), share('Late starts'), 'warning', '#f28c00'],
    [
      'Duration Variance',
      Number.isFinite(delta) ? signed(delta) + ' min' : null,
      !Number.isFinite(delta) ? 'No completed logs' : planned ? signed((100 * delta) / planned) + '% vs planned' : 'No planned minutes',
      'compare_arrows',
      '#eb4076',
    ],
    [
      'Estimated Claim Value',
      m['Estimated claim value'],
      m['Unrated logs'] == null
        ? 'Billing access required'
        : Number(m['Unrated logs'])
          ? quantity(m['Unrated logs'], 'unrated log') + ' excluded'
          : 'Unclaimed eligible logs',
      'payments',
      '#0099ab',
    ],
  ];
}
@Component({
  selector: 'cv-attendance-report',
  changeDetection: ChangeDetectionStrategy.Default,
  imports: [FormsModule, MatSelectModule, CvSelect, CardTonePipe],
  templateUrl: './attendance-report.html',
  styleUrl: './attendance-report.css',
})
export class AttendanceReport {
  readonly approvedWork = approvedWork;
  @Input({ required: true }) report!: FinanceReporting;
  readonly metrics = attendanceMetrics;
  readonly title = attendanceTitle;
  readonly cell = attendanceValue;
  readonly date = displayCell;
  readonly filters = [
    ['funder', 'Funder', 'groups'],
    ['service', 'Service type', 'layers'],
    ['worker', 'Care worker', 'badge'],
    ['client', 'Service user', 'person'],
    ['contract', 'Contract', 'description'],
  ];
  readonly formats = ['Excel', 'PDF', 'Word', 'CSV'] as const;
  get data() {
    return this.report.result!;
  }
  get hasFilters() {
    return Object.entries(this.data.meta.filters).some(([k, v]) => k !== 'order' && !!v?.length);
  }
  period() {
    const r = this.report;
    if (r.range === 'custom') return;
    const today = this.data.meta.today;
    const start = new Date(today + 'T00:00:00Z');
    start.setUTCDate(start.getUTCDate() - Number(r.range) + 1);
    Object.assign(r.filters, { start: start.toISOString().slice(0, 10), end: today });
  }
  reset() {
    this.report.range = '30';
    void this.report.load(1, true);
  }
  export(format: FinanceReportDefinition['format']) {
    const r = this.report;
    return r.exportReport({ ...r.definition('Attendance Report'), format });
  }
}
