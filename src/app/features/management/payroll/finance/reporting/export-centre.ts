import { NgTemplateOutlet } from '@angular/common';
import { reportColumnTitle } from './report-builder';
import { ViewChild } from '@angular/core';
import { MatSelect } from '@angular/material/select';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  Input,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatSelectModule } from '@angular/material/select';
import { CvSelect } from '../../../../../shared/ui/select';
import { CardTonePipe } from '../../../../../shared/ui/card-tone.pipe';
import type { FinanceReporting } from './finance-reporting';
import type {
  FinanceReportDefinition as Definition,
  FinanceResult as Row,
} from './finance.generated';
import { download, saveFile } from './export-report';

type Format = Definition['format'];
type LocalFile = { name: string; blob: Blob; time: string; source: string };
@Component({
  selector: 'cv-export-centre',
  imports: [NgTemplateOutlet, FormsModule, MatSelectModule, CvSelect, CardTonePipe],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: './export-centre.html',
  styleUrls: ['./attendance-report.css', './export-centre.css'],
})
export class ExportCentre {
  @Input({ required: true }) report!: FinanceReporting;
  private life = inject(DestroyRef);
  readonly formats: Format[] = ['Excel', 'PDF', 'Word', 'CSV'];
  readonly examples = [
    ['Attendance', 'event_available', '#087cf0', 'Visit date', 'Minutes', '01/01/2026', '45'],
    ['Funding', 'account_balance', '#00a67d', 'Source', 'Hours', 'Example source', '2'],
    ['Billing', 'receipt_long', '#9c45df', 'Service', 'Value', 'Example service', '£20.00'],
    ['Invoices', 'description', '#f28c00', 'Reference', 'Status', 'SAMPLE', 'Draft'],
  ];
  readonly history = ['Request ID', 'Report', 'Requester', 'Format', 'London time', 'Status'];
  readonly schedules = ['Preset', 'Cadence', 'Delivery', 'Next run', 'State'];
  get data() {
    return this.report.result!;
  }
  get sources() {
    return this.data.meta.reports ?? [];
  }
  readonly columnTitle = reportColumnTitle;
  get columnSummary() {
    return this.columns.map(key => reportColumnTitle(this.source, key)).join(', ');
  }
  get fields() {
    return (this.data.meta.options[this.source] ?? []).map((a) => a[0]);
  }
  source = '';
  format: Format = 'Excel';
  name = '';
  start = '';
  end = '';
  columns: string[] = [];
  get storage() { return this.data.meta.metrics?.['Storage'] === 'Enabled'; }
  get email() { return this.data.meta.metrics?.['Email'] === 'Enabled'; }
  notify = false;
  scheduleNotify = false;
  protect = false;
  password = '';
  status(row: Row) {
    const v = row.values;
    return [v['Status'] || 'Requested', v['Protection'], v['Delivery']].filter(Boolean).join(' · ');
  }
  fileLabel = '';
  recentOriginal = false;
  exampleError = signal('');
  private refreshId = 0;
  private exampleId = 0;
  get progress() {
    switch (this.report.centreTask) {
      case 'preset': return 'Saving preset…';
      case 'schedule': return 'Saving schedule…';
      case 'email': return 'Retrying email notification…';
      case 'original': return 'Requesting original file…';
      default: return 'Preparing your report…';
    }
  }
  changed() {
    this.report.clearCentreFeedback();
  }
  formatChanged() {
    this.changed();
    ++this.exampleId;
    this.exampleError.set('');
  }
  retryEmail(row: Row) {
    this.fileLabel = row.values['Name'] || row.id;
    return this.report.fileAction('exports-downloads/' + row.id + '/retry-email');
  }
  original(row: Row, recent = false) {
    this.recentOriginal = recent;
    this.message.set('');
    this.fileLabel = row.values['Filename'] || row.id;
    return this.report.fileAction('exports-downloads/' + row.id + '/original', undefined, row.values['Filename']!);
  }
  headers = true;
  summary = false;
  showHistory = false;
  showSchedules = false;
  editing = false;
  files = signal<LocalFile[]>([]);
  message = signal('');
  checking = signal(false);
  presets = signal<Row[]>([]);
  loading = signal(false);
  failed = signal(false);
  canCreate = signal(false);
  selected?: Row;
  cadence = 'Weekly';
  get dated() {
    return !['staff-pay', 'contractors'].includes(this.source);
  }
  get passwordMissing() {
    return this.protect && (!this.storage || this.password.trim().length < 12);
  }
  get dateError() {
    if (!this.dated) return '';
    if (!this.start || !this.end) return 'Select both a start date and an end date.';
    return this.start > this.end ? 'The end date must be on or after the start date.' : '';
  }
  get reason() {
    if (!this.sources.length) return 'You do not have permission to export reports in this workspace.';
    if (!this.source) return 'Select a report type to continue.';
    if (!this.sources.includes(this.source)) return 'You do not have permission to export this report.';
    if (this.dateError) return this.dateError;
    if (!this.columns.length) return 'Select at least one column to include in the report.';
    return '';
  }
  funders: string[] = [];
  services: string[] = [];
  get clientFilters() {
    return ['attendance-reports', 'electronic-attendance', 'billing', 'funding-contracts', 'reconciliation'].includes(this.source);
  }
  ngOnInit() {
    const context = this.report.exportContext;
    if (context?.start && context.end) {
      this.start = context.start;
      this.end = context.end;
      this.funders = context.funder;
      this.services = context.service;
    }
    this.choose(this.sources[0] || '');
    void this.refresh();
  }
  choose(code: string) {
    this.changed();
    this.source = code;
    this.columns = this.fields;
    this.name = code ? this.report.heading(code)[2] : '';
    if (!this.end) {
      this.end = this.data.meta.today;
      if (this.end) {
        const d = new Date(this.end);
        d.setUTCDate(d.getUTCDate() - 29);
        this.start = d.toISOString().slice(0, 10);
      }
    }
  }
  uk(date: string) {
    return date?.split('-').reverse().join('/') || '—';
  }
  definition(format = this.format): Definition {
    return {
      report: this.source as Definition['report'],
      filters: this.dated ? {
        start: this.start, end: this.end,
        ...(this.clientFilters && this.funders.length ? { funder: this.funders } : {}),
        ...(this.clientFilters && this.services.length ? { service: this.services } : {}),
      } : {},
      format,
      name: this.name.trim() || this.report.heading(this.source)[2],
      columns: [...this.columns],
    };
  }
  async run(def = this.definition(), rerun = false) {
    if (this.report.busy || this.passwordMissing || (!rerun && this.reason)) return;
    if (rerun) this.fileLabel = def.name;
    if (this.storage) {
      const password = this.protect ? this.password : '';
      this.password = '';
      this.message.set('');
      return this.report.fileAction('file-export', {
        ...def, headers: rerun || this.headers, summary: !rerun && this.summary,
        notify: !rerun && this.notify, ...(password ? { password } : {}),
      }, undefined, rerun);
    }
    if (this.protect || this.notify) {
      this.message.set('Protected exports or email unavailable. Refresh and try again.');
      return;
    }
    const summary =
      !rerun && this.summary
        ? [
            this.report.heading(def.report)[2],
            this.dated ? this.uk(this.start) + ' – ' + this.uk(this.end) : 'All dates',
          ].join(' · ')
        : '';
    this.message.set('');
    await this.report.exportReport(def, {
      summary, rerun,
      headers: rerun || this.headers,
      remember: (blob, name) => {
        if (this.life.destroyed) return;
        const time = new Date().toLocaleString('en-GB', { timeZone: 'Europe/London' });
        this.files.update((list) =>
          [{ name, blob, time, source: def.report }, ...list].slice(0, 5),
        );
      },
    });
  }
  async again(file: LocalFile) {
    if (this.checking() || this.report.busy) return;
    this.checking.set(true);
    this.message.set('');
    const result = await this.report.exportPage('exports-downloads');
    this.checking.set(false);
    if (this.life.destroyed) return;
    if (!result) {
      this.message.set(file.name + ' · Access check failed. Retry Download.');
      return;
    }
    if (!result.meta.reports?.includes(file.source) || !this.files().includes(file)) {
      if (!result.meta.reports?.includes(file.source))
        this.files.update((list) => list.filter((item) => item.source !== file.source));
      this.message.set(file.name + ' · File expired or access removed.');
      return;
    }
    saveFile(file.blob, file.name);
    this.message.set(file.name + ' · Download started.');
  }
  async sample([name, , , a, b, x, y]: string[]) {
    const id = ++this.exampleId;
    this.exampleError.set('');
    try {
      await download(name + ' example', this.format, [a, b], [[x, y]],
        () => !this.life.destroyed && id === this.exampleId);
    } catch {
      if (id === this.exampleId) this.exampleError.set('Example unavailable. Please retry.');
    }
  }
  async refresh() {
    if (!this.report.allowed('saved-reports')) return;
    const id = ++this.refreshId;
    this.loading.set(true);
    this.failed.set(false);
    let page: number | null = 1;
    const list: Row[] = [];
    while (page && !this.life.destroyed) {
      const data = await this.report.exportPage('saved-reports', page);
      if (this.life.destroyed || id !== this.refreshId) return;
      if (!data) {
        this.failed.set(true);
        break;
      }
      this.canCreate.set(data.meta.can_create);
      list.push(...data.results);
      page = data.next;
    }
    this.presets.set(list);
    this.loading.set(false);
  }
  get editable() {
    return this.presets().filter((r) => r.actions.includes('schedule'));
  }
  private trigger?: HTMLElement;
  @ViewChild('preset') set preset(control: MatSelect | undefined) {
    if (control) queueMicrotask(() => control.focus());
  }
  begin(
    event: Event,
    row = this.editable.find((r) => r.values['Schedule'] === 'Off') ?? this.editable[0],
  ) {
    this.trigger = event.currentTarget as HTMLElement;
    this.edit(row);
  }
  close() {
    this.editing = false;
    this.trigger?.focus();
  }
  edit(row: Row) {
    this.report.clearCentreFeedback(true);
    this.scheduleNotify = row?.values['Delivery'] === 'Email notification';
    this.selected = row;
    this.cadence = row?.values['Schedule'] === 'Monthly' ? 'Monthly' : 'Weekly';
    this.editing = true;
  }
  async schedule() {
    if (!this.selected) return;
    await this.report.scheduleExport(this.selected, this.cadence, this.email ? this.scheduleNotify : undefined);
    if (!this.life.destroyed && this.report.centreTask === 'schedule' && !this.report.error) {
      this.close();
      await this.refresh();
    }
  }
  async save() {
    await this.report.saveExport(this.definition());
    if (!this.life.destroyed && !this.report.error) await this.refresh();
  }
}
