import { displayCell } from './report-builder';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatSelectModule } from '@angular/material/select';
import { CvSelect } from '../../../../../shared/ui/select';
import { CardTonePipe } from '../../../../../shared/ui/card-tone.pipe';
import { AttendanceReport } from './attendance-report';
import type { FinanceResult as Row, FinanceReportDefinition } from './finance.generated';

@Component({
  selector: 'cv-billing-register',
  imports: [FormsModule, RouterLink, MatSelectModule, CvSelect, CardTonePipe],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: './billing-register.html',
  styleUrls: ['./attendance-report.css', './billing-register.css'],
})
export class BillingRegister extends AttendanceReport {
  override readonly filters = [
    ['funder', 'Funder', 'groups'],
    ['status', 'Invoice status', 'fact_check'],
    ['service', 'Service type', 'layers'],
    ['contract', 'Contract', 'description'],
  ];
  readonly tiles = [
    ['Approved Billing', 'awaiting submission or settlement', 'assignment_turned_in', '#087cf0'],
    ['Draft Invoices', 'in draft', 'description', '#f28c00'],
    ['Submitted Claims', 'awaiting settlement', 'upload', '#00a67d'],
    ['Paid Invoices', 'paid in full', 'paid', '#9c45df'],
    ['Outstanding Balance', 'unsettled', 'account_balance_wallet', '#eb4076'],
  ];
  readonly register = [
    'Invoice',
    'Funder',
    'Contract',
    'Service period',
    'Service',
    'Visits',
    'Hours',
    'Total',
    'Submitted',
    'Due',
    'Status',
  ];
  readonly detail = [
    'Service user',
    'SS Ref',
    'Worker',
    'Planned minutes',
    'Actual minutes',
    'Line value',
  ];
  readonly labels: Record<string, string> = {
    Invoice: 'Invoice no.',
    Service: 'Service type',
    Total: 'Invoice value',
    Hours: 'Invoiced Hours',
    Paid: 'Recorded Payments',
    Balance: 'Invoice Balance',
    Submitted: 'Submitted date',
    Due: 'Payment due',
    Worker: 'Care worker',
    'Planned minutes': 'Planned duration',
    'Actual minutes': 'Actual duration',
  };
  readonly commands: Record<string, string> = {
    approve: 'Approve invoice',
    cancel: 'Cancel draft',
    submit: 'Record submission',
    pay: 'Record payment',
  };
  readonly selected = signal('');
  get invoice() {
    return this.data.results.find((r) => r.id === this.selected()) ?? this.data.results[0];
  }
  get lines() {
    return this.invoice?.lines?.filter((line) => line['Line value'] != null) ?? [];
  }
  get payments() {
    return this.invoice?.lines?.filter((line) => line['Paid'] != null) ?? [];
  }
  override period() {
    const r = this.report;
    if (r.range === 'all') {
      delete r.filters['start'];
      delete r.filters['end'];
      return;
    }
    if (r.range === 'custom') {
      r.filters['start'] ??= this.data.meta.start;
      r.filters['end'] ??= this.data.meta.end;
      return;
    }
    super.period();
  }
  override reset() {
    this.report.range = 'all';
    void this.report.load(1, true);
  }
  value(key: string, raw: string | null) {
    if (!raw) return '—';
    if (key.endsWith(' minutes')) {
      const seconds = Math.round(Number(raw) * 60);
      const pad = (n: number) => String(n).padStart(2, '0');
      return (
        pad(Math.floor(seconds / 3600)) +
        ':' +
        pad(Math.floor(seconds / 60) % 60) +
        (seconds % 60 ? ':' + pad(seconds % 60) : '') +
        ' h'
      );
    }
    return this.date(raw);
  }
  status(v: Row['values']) {
    const text = [v['Status']];
    if (v['Status'] === 'Overdue' && v['Paid'] && v['Paid'] !== '£0.00') text.push('Part paid');
    if (['Overdue', 'Part paid'].includes(v['Status'] ?? '') && v['Workflow'])
      text.push(v['Workflow']);
    return text.join(' · ');
  }
  override export(format: FinanceReportDefinition['format']) {
    return this.report.exportReport({
      ...this.report.definition('Billing and invoices'),
      columns: this.data.meta.columns,
      format,
    });
  }
  download(row: Row) {
    const v = row.values;
    return this.report.exportReport({
      name: 'Invoice ' + v['Invoice'],
      report: 'billing',
      format: 'PDF',
      filters: { invoice: row.id },
      columns: [
        'Invoice',
        'Funder',
        'Contract',
        'Service period',
        'Service',
        'Submitted',
        'Issued',
        'Due',
        'Status',
        'Total',
        'Paid',
        'Balance',
        'Date',
        ...this.detail,
        'Rate',
      ],
    });
  }
}

// The export API has rechecked access and returned one row per billed worker log.
export async function invoicePdf(rows: Row[]) {
  const { jsPDF } = await import('jspdf');
  const { autoTable } = await import('jspdf-autotable');
  const doc = new jsPDF('l', 'pt', 'a4');
  const v = rows[0].values;
  doc.setTextColor(18, 60, 84);
  doc.setFontSize(18);
  doc.text('Invoice ' + v['Invoice'], 28, 34);
  const common = {
    margin: 28,
    styles: { fontSize: 9, cellPadding: 6 },
    headStyles: { fillColor: '#00528c' },
  };
  autoTable(doc, {
    ...common,
    startY: 50,
    head: [['Funder', 'Contract', 'Service period', 'Issued', 'Submitted', 'Due', 'Status']],
    body: [
      [
        v['Funder'],
        v['Contract'],
        v['Service period'],
        displayCell(v['Issued']),
        displayCell(v['Submitted']),
        displayCell(v['Due']),
        v['Status'],
      ].map((c) => c || '—'),
    ],
  });
  autoTable(doc, {
    ...common,
    head: [['Service', 'Invoice value', 'Recorded payments', 'Invoice balance']],
    body: [[v['Service'] || '—', v['Total'] || '—', v['Paid'] || '—', v['Balance'] || '—']],
  });
  const keys = [
    'Date',
    'Service user',
    'SS Ref',
    'Worker',
    'Planned minutes',
    'Actual minutes',
    'Rate',
    'Line value',
  ];
  autoTable(doc, {
    ...common,
    head: [keys],
    body: rows.map((row) => keys.map((k) => displayCell(row.values[k]) || '—')),
  });
  return doc.output('blob');
}
