import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { CardTonePipe } from '../../../../../shared/ui/card-tone.pipe';
import { CvSelect } from '../../../../../shared/ui/select';
import { displayCell } from './report-builder';
import {
  referenceColumns,
  intervalIssue,
  workbookKeys,
  type Layout,
  type Rule,
} from './attendance-workbook';
import type { FinanceRegister, FinanceReportDefinition } from './finance.generated';
import type { FinanceReporting } from './finance-reporting';

@Component({
  selector: 'cv-generated-preview',
  imports: [FormsModule, MatSelectModule, CvSelect, RouterLink, CardTonePipe],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: './generated-preview.html',
  styleUrl: './generated-preview.css',
})
export class GeneratedPreview {
  @Input({ required: true }) report!: FinanceReporting;
  @Input({ required: true }) data!: FinanceRegister;
  readonly display = displayCell;
  readonly tones = ['#00a67d', '#eb4076', '#087cf0', '#9c45df'];
  readonly icons = ['table_chart', 'picture_as_pdf', 'description', 'csv'];
  get period() {
    const m = this.data.meta;
    if (!this.report.periodRequired && !m.filters.start && !m.filters.last_days) return 'All dates';
    return displayCell(m.start) + ' – ' + displayCell(m.end);
  }
  get inclusionRequired() {
    return this.layout === 'both' && !this.rule;
  }
  get sortKey() {
    return this.data.meta.filters.order?.replace(/^-/, '') || '';
  }
  get sortedDesc() {
    return !!this.data.meta.filters.order?.startsWith('-');
  }
  sort(key: string) {
    this.report.pageTo(1, key);
  }

  readonly issue = intervalIssue;
  layout: Layout | 'selected' = 'selected';
  rule?: Rule;
  original?: string[];
  private readonly time = new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/London',
  });
  get generated() {
    const stamp = Date.parse(this.data.meta.as_of);
    return Number.isFinite(stamp) ? this.time.format(stamp) : '';
  }
  get compatible() {
    return (
      this.report.visits &&
      [...workbookKeys('both'), ...referenceColumns].every((k) =>
        this.data.meta.columns.includes(k),
      )
    );
  }
  get missing() {
    return Number(this.data.meta.metrics['Missing intervals'] ?? 0);
  }
  get invalid() {
    return Number(this.data.meta.metrics['Invalid intervals'] ?? 0);
  }
  get excluded() {
    return this.rule === 'positive' ? this.missing + this.invalid : 0;
  }
  toggleProfile() {
    if (this.original) {
      this.report.columns = this.original;
      this.original = undefined;
    } else {
      this.original = this.report.columns;
      this.report.columns = [...referenceColumns];
    }
  }
  download(format: FinanceReportDefinition['format']) {
    return this.report.downloadPreview(
      format,
      format === 'Excel' && this.layout !== 'selected'
        ? { layout: this.layout, rule: this.layout === 'sheet1' ? 'all' : this.rule }
        : undefined,
    );
  }
  cell(key: string, value: string | null) {
    if (!value) return '—';
    if (
      this.report.visits &&
      ['Actual minutes', 'Planned minutes', 'Start variance', 'Duration variance'].includes(key)
    )
      return (
        (key.endsWith('variance') && Number(value) > 0 ? '+' : '') +
        Number(value).toLocaleString('en-GB', { maximumFractionDigits: 6 })
      );
    return displayCell(value);
  }
}
