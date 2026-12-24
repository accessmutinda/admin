import { builderFields, reportColumnTitle } from './report-builder';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Input,
  ViewChild,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatSelectModule } from '@angular/material/select';
import { CvSelect } from '../../../../../shared/ui/select';
import { CardTonePipe } from '../../../../../shared/ui/card-tone.pipe';
import type { FinanceReporting } from './finance-reporting';
import type {
  FinanceReportDefinition as Def,
  FinanceRegister,
  FinanceSchedule,
  FinancePresetInput,
  FinanceResult as Row,
} from './finance.generated';

@Component({
  selector: 'cv-preset-library',
  imports: [NgTemplateOutlet, FormsModule, RouterLink, MatSelectModule, CvSelect, CardTonePipe],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: './preset-library.html',
  styleUrls: ['./attendance-report.css', './preset-library.css'],
})
export class PresetLibrary {
  columnSummary(def: Def) {
    return def.columns?.map(key => reportColumnTitle(def.report, key)).join(', ') || 'Default columns';
  }

  @Input({ required: true }) report!: FinanceReporting;
  @Input({ required: true }) data!: FinanceRegister;
  @ViewChild('detail') detail?: ElementRef<HTMLElement>;
  @ViewChild('list') list?: ElementRef<HTMLElement>;
  readonly days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  readonly headings = [
    'Report name',
    'Report type',
    'Filters',
    'Formats',
    'Last run',
    'Next schedule',
    'Owner',
    'Actions',
  ];
  readonly tabs = ['Details', 'Schedule', 'Recipients'];
  readonly calendars = ['Weekly', 'Monthly', 'Off'];
  readonly pageSize = 6;
  search = '';
  type = '';
  frequency = '';
  owner = '';
  page = 1;
  id = '';
  tab = 'Details';
  expanded = true;
  opened = false;
  private selectedVersion?: number;
  copy = '';
  name = '';
  period: '' | '7' | '30' | '90' = '';
  cadence: FinanceSchedule['cadence'] = 'Off';
  at = '';
  weekday = -1;
  monthEnd = false;
  monthDay = 0;
  readonly monthDays = Array.from({ length: 31 }, (_, i) => i + 1);
  outputs: Def['format'][] = [];
  description = '';
  private readonly previewResult = signal({ key: '', text: '' });
  formats(row: Row) {
    return this.report.formats.filter((f) =>
      (row.values['Formats'] || row.values['Format'])?.split(', ').includes(f),
    );
  }
  get types() {
    return [
      ...new Set(this.data.results.map((r) => r.values['Report']).filter((x): x is string => !!x)),
    ];
  }
  get rows() {
    const term = this.search.trim().toLowerCase();
    return this.data.results.filter((r) => {
      const v = r.values;
      return (
        (!this.type || this.type === v['Report']) &&
        (!this.frequency || this.frequency === this.state(r)) &&
        (!this.owner || v['Owner'] === this.owner) &&
        [v['Name'], this.title(r), v['Formats'] || v['Format'], v['Description'], this.summary(r)]
          .join(' ')
          .toLowerCase()
          .includes(term)
      );
    });
  }
  get visible() {
    return this.rows.slice((this.page - 1) * this.pageSize, this.page * this.pageSize);
  }
  get selected() {
    return this.visible.find((r) => r.id === this.id);
  }
  state(r: Row) {
    return r.values['Paused'] ? 'Paused' : r.values['Schedule'] || 'Off';
  }
  title(r: Row) {
    return this.report.heading(r.values['Report'] || '')[0];
  }
  date(d: string | null | undefined) {
    return d?.split('-').reverse().join('/') || '';
  }
  next(r: Row) {
    const v = r.values;
    return [this.state(r), this.date(v['Next run']), v['Next run'] && (v['Next time'] || v['Time'])]
      .filter(Boolean)
      .join(' · ');
  }
  summary(r: Row) {
    const def = this.report.report(r);
    if (!def) return 'Access restricted';
    const { last_days, start, end, ...others } = def.filters;
    const parts = last_days
      ? ['Last ' + this.report.qty(last_days, 'day')]
      : start || end
        ? [[this.date(start), this.date(end)].filter(Boolean).join(' – ')]
        : [];
    for (const [key, value] of Object.entries(others)) {
      if (!value?.length) continue;
      if (key === 'order' && typeof value === 'string') {
        const sort = reportColumnTitle(def.report, value.replace(/^-/, ''));
        parts.push('Sort by ' + sort + (value.startsWith('-') ? ' descending' : ' ascending'));
        continue;
      }
      const label = builderFields[key] || this.report.labels[key] ||
        (key === 'funding_group' ? 'Funding group' : key === 'search' ? 'Search' : 'Invoice');
      const list = Array.isArray(value) ? value : [value];
      const identifiers = list.some(item => /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(item));
      parts.push(label + ' · ' + (identifiers ? this.report.num(list.length) + ' selected' : list.join(', ')));
    }
    return parts.join(' · ') || 'Default report filters';
  }
  ngOnChanges() {
    if (!this.report || !this.data) return;
    if (this.page > 1 && !this.visible.length) this.page = 1;
    const row = this.selected || this.visible[0];
    if (
      row &&
      row.id === this.id &&
      row.version === this.selectedVersion &&
      this.report.report(row)
    )
      return;
    if (row) this.select(row, this.id === row.id ? this.tab : 'Details', false);
    else this.id = '';
  }
  clear() {
    this.search = this.type = this.frequency = this.owner = '';
    this.filter();
  }
  filter(page = 1) {
    this.opened = false;
    this.page = page;
    this.id = '';
    this.ngOnChanges();
  }
  select(row: Row, tab = 'Details', focus = true) {
    const v = row.values;
    this.selectedVersion = row.version;
    this.id = row.id;
    this.tab = tab;
    this.copy = '';
    this.cadence = (v['Paused'] || v['Schedule'] || 'Off') as FinanceSchedule['cadence'];
    this.monthDay = Number(v['Month day'] || 0);
    this.description = v['Description'] || '';
    this.outputs = this.formats(row);
    this.previewResult.set({ key: '', text: '' });
    this.at = v['Time'] || '';
    this.weekday = Number(v['Weekday'] ?? -1);
    this.monthEnd = v['Month end'] === 'Yes';
    if (focus) {
      this.opened = true;
      this.expanded = true;
      setTimeout(() => this.detail?.nativeElement.focus());
    }
  }
  back() {
    this.opened = false;
    this.expanded = false;
    setTimeout(() =>
      this.list?.nativeElement.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus(),
    );
  }
  changeTab(tab: string) {
    this.copy = '';
    this.tab = tab;
  }
  begin(row: Row, mode: string) {
    this.select(row);
    this.copy = mode;
    this.name = ('Copy of ' + row.values['Name']).slice(0, 140);
    this.period = '';
  }
  async save(row: Row) {
    const original = this.report.report(row);
    if (!original || !this.name.trim()) return;
    if (!this.outputs.length) return;
    const def: FinancePresetInput = structuredClone(original);
    if (!this.outputs.includes(def.format)) def.format = this.outputs[0];
    if (this.outputs.length > 1) def.formats = this.outputs;
    if (this.description.trim()) def.description = this.description.trim();
    def.name = this.name.trim();
    if (this.period) {
      delete def.filters.start;
      delete def.filters.end;
      def.filters.last_days = this.period;
    }
    await this.report.saveExport(def);
    if (!this.report.error) {
      this.clear();
      this.copy = '';
    }
  }
  private settings(row: Row, paused = false) {
    const settings: FinanceSchedule = { cadence: this.cadence };
    if (this.outputs.join() !== this.formats(row).join()) settings.formats = [...this.outputs];
    if (this.description.trim() !== (row.values['Description'] || ''))
      settings.description = this.description.trim();
    if (this.cadence !== 'Off') {
      if (this.at) settings.at = this.at;
      if (paused) settings.paused = true;
      if (this.cadence === 'Weekly' && this.weekday >= 0) settings.weekday = this.weekday;
      if (this.cadence === 'Monthly') {
        if (this.monthDay && !this.monthEnd) settings.month_day = this.monthDay;
        else settings.month_end = this.monthEnd;
      }
    }
    return settings;
  }
  private key(row: Row) {
    return JSON.stringify([row.id, row.version, this.settings(row)]);
  }
  previewText(row: Row) {
    const result = this.previewResult();
    return this.key(row) === result.key ? result.text : '';
  }
  async preview(row: Row) {
    const key = this.key(row);
    this.previewResult.set({ key: '', text: '' });
    const result = await this.report.previewSchedule(row, this.settings(row));
    if (result && result.date)
      this.previewResult.set({
        key,
        text: [this.date(result.date), result.time || 'first processing cycle', result.zone].join(
          ' · ',
        ),
      });
  }
  async schedule(row: Row, paused = false) {
    if (this.outputs.length) await this.report.schedulePreset(row, this.settings(row, paused));
  }
}
