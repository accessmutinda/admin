import { ChangeDetectionStrategy, Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatSelectModule } from '@angular/material/select';
import { CvSelect } from '../../../../../shared/ui/select';
import { CardTonePipe } from '../../../../../shared/ui/card-tone.pipe';
import type {
  FinanceResult,
  FinanceReportDefinition,
  FinanceFundingGroup as Group,
} from './finance.generated';
import { AttendanceReport } from './attendance-report';

@Component({
  selector: 'cv-funding-contracts',
  changeDetection: ChangeDetectionStrategy.Default,
  imports: [FormsModule, RouterLink, MatSelectModule, CvSelect, CardTonePipe],
  templateUrl: './funding-contracts.html',
  styleUrls: ['./attendance-report.css', './funding-contracts.css'],
})
export class FundingContracts extends AttendanceReport {
  override readonly filters = [
    ['funder', 'Funder', 'groups'],
    ['funding_group', 'Funder group', 'account_balance'],
    ['status', 'Funding source status', 'filter_alt'],
    ['contract', 'Contract', 'description'],
    ['service', 'Service', 'layers'],
    ['client', 'Service user', 'person'],
  ];
  readonly periods = ['7', '28', '30', '90'];
  get hasCategories() {
    return !!this.report.filters['funding_group'] || this.groups.some((g) => g.category);
  }
  readonly cards = [
    ['Approved Billing', 'Claim value', 'Approved, submitted or paid', 'receipt_long', '#087cf0'],
    ['Draft Claims', 'Draft claims', 'Awaiting approval', 'description', '#f28c00'],
    ['Unbilled Visits', 'Unbilled visits', 'Rated visits without a claim', 'group', '#9c45df'],
    ['Approved Hours', 'Approved hours', 'Hours on approved claims', 'schedule', '#00a67d'],
    [
      'Estimated Revenue',
      'Estimated Revenue',
      'Provisional · approved plus draft',
      'payments',
      '#0099ab',
    ],
  ];
  readonly figures = [
    'Approved visits',
    'Approved hours',
    'Claim value',
    'Unbilled visits',
    'Draft claims',
  ];
  readonly headers = ['Funder', 'Contract', 'Service', ...this.figures, 'Status'];
  readonly sources = [
    'Source name',
    'Funder',
    'Contract name',
    'Service',
    'Maximum weekly hours',
    'Peak weekly hours',
    'Weeks over maximum',
    'Status',
  ];
  readonly openGroups = new Map<string, boolean>();
  showAll = false;
  get groups() {
    return this.data.meta.funding ?? [];
  }
  expanded(g: Group) {
    return this.openGroups.get(g.name) ?? g === this.groups[0];
  }
  category(g: Group) {
    return {
      ...this.data.meta.filters,
      start: this.data.meta.start,
      end: this.data.meta.end,
      ...(g.category ? { funding_group: g.name } : { funder: [g.name] }),
    };
  }
  override export(format: FinanceReportDefinition['format']) {
    const r = this.report;
    return r.exportReport({
      ...r.definition('Funding & Contract Reports'),
      columns: this.data.meta.columns,
      format,
    });
  }
  edit(row: FinanceResult) {
    const r = this.report,
      v = row.values;
    r.open('edit-source', row);
    r.fields = {
      source_name: v['Source name'] ?? '',
      funder_category: v['Funder category'] ?? '',
      contract_name: v['Contract name'] ?? '',
      weekly_limit: v['Maximum weekly hours'] ?? '',
      ends: v['Ends'] ?? '',
    };
  }
}
