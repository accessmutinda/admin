import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MatSelectModule } from '@angular/material/select';
import { CvSelect } from '../../../../../shared/ui/select';
import { CardTonePipe } from '../../../../../shared/ui/card-tone.pipe';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import type { FinanceReporting } from './finance-reporting';
import type { FinanceMeta } from './finance.generated';
import { displayCell } from './report-builder';

@Component({
  selector: 'cv-service-catalogue',
  changeDetection: ChangeDetectionStrategy.Default,
  imports: [NgTemplateOutlet, RouterLink, FormsModule, MatSelectModule, CvSelect, CardTonePipe],
  templateUrl: './service-catalogue.html',
  styleUrls: ['./attendance-report.css', './service-catalogue.css'],
})
export class ServiceCatalogue {
  @Input({ required: true }) report!: FinanceReporting;
  @Input({ required: true }) meta!: FinanceMeta;
  readonly groups = [
    {
      key: 'service',
      title: 'Service Types',
      icon: 'category',
      help: 'Choose the care delivered on a booking. Rota task types and funding services can appear before their first visit.',
    },
    {
      key: 'role',
      title: 'Worker Roles',
      icon: 'groups',
      help: 'Filter assignments by role. A renamed role retains its original label on earlier bookings.',
    },
  ] as const;
  readonly formats = ['Excel', 'PDF', 'Word', 'CSV'] as const;
  readonly metrics = [
    ['Records', 'Service and role groups', 'category', '#087cf0'],
    ['Visits', 'Distinct bookings', 'event_available', '#00a67d'],
    ['Assignments', 'Matching activity rows', 'groups', '#9c45df'],
    ['Logged hours', 'Completed worker logs', 'schedule', '#0099ab'],
  ];
  readonly tones = ['#087cf0', '#00a67d', '#f28c00', '#eb4076', '#9c45df', '#0099ab'];
  get filtered() {
    const { search, service, role } = this.meta.filters;
    return !!(search || service?.length || role?.length);
  }
  export(format: (typeof this.formats)[number]) {
    this.report.format = format;
    return this.report.exportReport();
  }
  time(row: Record<string, string | null>, planned: boolean) {
    const start = row[planned ? 'Planned start' : 'Logged start'];
    const end = row[planned ? 'Planned end' : 'Logged end'];
    const minutes = row[planned ? 'Planned minutes' : 'Actual minutes'];
    if (!start && !end) return '—';
    return (
      (start || '—') + ' – ' + (end || '—') + (minutes != null ? ' (' + minutes + ' min)' : '')
    );
  }
  icon(key: string, label: string) {
    return this.icons[label] || (key === 'role' ? 'badge' : 'category');
  }
  readonly display = displayCell;
  readonly icons: Record<string, string> = {
    'Personal Care': 'personal_injury',
    Outreach: 'location_on',
    'Sitting Call': 'chair',
    'Shopping Call': 'shopping_cart',
    'Cleaning Service': 'cleaning_services',
    'Home Help': 'home',
    Companionship: 'diversity_1',
    'HCA Care Worker': 'person',
    'Additional Care Worker': 'group_add',
    'Outreach Care Worker': 'medical_services',
    'Additional Outreach Care Worker': 'person_add',
  };
  jump(panel: HTMLElement) {
    panel.focus();
  }
  builderInfo(key?: 'service' | 'role', id?: string) {
    const { service, role } = this.meta.filters;
    const filters = { start: this.meta.start, end: this.meta.end, service, role };
    if (key && id) filters[key] = [id];
    return this.report.reportTransfer(
      {
        report: 'attendance-reports',
        name: 'Attendance by service and role',
        format: this.report.format,
        filters,
        columns: [
          'Date',
          'Service user',
          'Reference',
          'SS Ref',
          'Funder',
          'Service',
          'Worker',
          'Role',
          'Planned start',
          'Planned end',
          'Logged start',
          'Logged end',
          'Charge',
        ],
      },
      'report-builder',
    );
  }
}
