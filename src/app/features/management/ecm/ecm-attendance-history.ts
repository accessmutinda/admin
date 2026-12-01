import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  DestroyRef,
  TemplateRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { ApiError } from '../../../core/auth/auth-api';
import { AuthService } from '../../../core/auth/auth.service';
import { ServiceUsersApi } from '../clients/service-users-api.service';
import { validVacancyDate } from '../recruitment/vacancy-deadline';
import { ModuleDesign } from '../shared/module-design';
import {
  AttendanceLocation,
  MonitoringState,
  VisitMonitoring,
  hasAttendanceCoordinates,
  locationStates,
  monitoringStates,
} from './ecm-attendance-monitoring';
import { EcmAttendanceMap } from './ecm-attendance-map';
import { EcmNavigation } from './ecm-navigation';

import {
  AttendanceReport,
  FollowUpStatus,
  type HistoryVisit,
  attendanceDifference,
  followUpLabels,
  saveAttendanceFile,
} from './ecm-attendance-report';

const summaryKinds = [
  { state: 'completed', label: 'Completed', icon: 'task_alt' },
  { state: 'early', label: 'Early arrivals', icon: 'schedule' },
  { state: 'slightly-late', label: 'Slight delays', icon: 'more_time' },
  { state: 'critically-late', label: 'Serious delays', icon: 'priority_high' },
  { state: 'missing-check-out', label: 'Missing check-outs', icon: 'logout' },
] as const;

type AttendanceFilters = {
  call: string;
  worker: string;
  client: string;
  outcome: MonitoringState | '';
  followUp: FollowUpStatus | '';
};

const blankFilters: AttendanceFilters = {
  call: '',
  worker: '',
  client: '',
  outcome: '',
  followUp: '',
};

function includesOutcome(visit: HistoryVisit, outcome: MonitoringState): boolean {
  return (
    visit.monitoring.state === outcome ||
    (outcome !== 'completed' &&
      visit.monitoring.workers.some(
        (worker) => worker.state === outcome || worker.arrival === outcome,
      ))
  );
}

@Component({
  selector: 'cv-ecm-attendance-history',
  imports: [
    FormsModule,
    RouterLink,
    NgTemplateOutlet,
    MatDialogModule,
    MatMenuModule,
    EcmAttendanceMap,
    ModuleDesign,
    EcmNavigation,
  ],
  host: { class: 'module-page operations-page' },
  templateUrl: './ecm-attendance-history.html',
  styleUrl: './ecm-attendance-history.css',
})
export class EcmAttendanceHistory {
  private readonly auth = inject(AuthService);
  private readonly records = inject(ServiceUsersApi);
  private readonly dialogs = inject(MatDialog);
  private readonly route = inject(ActivatedRoute);
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  private mapRef?: MatDialogRef<unknown>;
  private generation = 0;
  protected readonly report = signal<AttendanceReport | null>(null);
  protected readonly loading = signal(false);
  protected readonly exporting = signal(false);
  protected readonly error = signal('');
  protected readonly exportError = signal('');
  protected readonly page = signal(1);
  protected readonly view = signal<'attendance' | 'follow-ups'>('attendance');
  protected readonly filters = signal<AttendanceFilters>(blankFilters);
  protected readonly outcomes = Object.entries(monitoringStates).filter(
    ([state]) => state !== 'timing-unavailable',
  );
  protected readonly followUpLabels = followUpLabels;
  protected readonly summary = computed(() =>
    summaryKinds.map((kind) => ({
      ...kind,
      tone: monitoringStates[kind.state].tone,
      count: (this.report()?.visits ?? []).filter((visit) => includesOutcome(visit, kind.state))
        .length,
    })),
  );
  protected readonly filterOptions = computed(() => {
    const calls = new Set<string>();
    const staff = new Map<string, string>();
    const people = new Map<string, string>();
    for (const visit of this.report()?.visits ?? []) {
      calls.add(visit.callName);
      people.set(visit.clientId, visit.clientName);
      for (const worker of visit.monitoring.workers)
        if (worker.personId && worker.name) staff.set(worker.personId, worker.name);
    }
    const byName = (a: [string, string], b: [string, string]) => a[1].localeCompare(b[1]);
    return {
      calls: [...calls].sort(),
      staff: [...staff].sort(byName),
      people: [...people].sort(byName),
    };
  });
  private readonly matching = computed(() => {
    const { call, worker, client, outcome, followUp } = this.filters();
    return (this.report()?.visits ?? []).filter(
      (visit) =>
        (!call || visit.callName === call) &&
        (!worker || visit.monitoring.workers.some((member) => member.personId === worker)) &&
        (!client || visit.clientId === client) &&
        (!outcome || includesOutcome(visit, outcome)) &&
        (!followUp || visit.followUp === followUp) &&
        (this.view() === 'attendance' || visit.followUp !== 'none'),
    );
  });
  protected readonly total = computed(() => this.matching().length);
  protected start = '';
  protected end = '';
  protected readonly allowed = computed(
    () =>
      this.records.allowed() &&
      this.records.access.can('care', 'ecm', 'read') &&
      this.records.access.can('care', 'ecm', 'edit') &&
      this.records.access.can('care', 'rostering', 'read'),
  );
  protected readonly canExport = computed(
    () =>
      this.allowed() &&
      this.records.access.can('care', 'ecm', 'export') &&
      this.records.access.can('care', 'rostering', 'export') &&
      this.records.access.can('care', 'records', 'export'),
  );
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / 25)));
  protected readonly visits = computed(() => {
    const start = (this.page() - 1) * 25;
    return this.matching().slice(start, start + 25);
  });
  private readonly timeFormat = computed(
    () =>
      new Intl.DateTimeFormat('en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: this.report()?.timezone ?? 'Europe/London',
      }),
  );
  private readonly clockFormat = computed(
    () =>
      new Intl.DateTimeFormat('en-GB', {
        timeStyle: 'short',
        timeZone: this.report()?.timezone ?? 'Europe/London',
      }),
  );
  private readonly dayFormat = computed(
    () =>
      new Intl.DateTimeFormat('en-GB', {
        dateStyle: 'medium',
        timeZone: this.report()?.timezone ?? 'Europe/London',
      }),
  );
  protected readonly states = monitoringStates;
  protected readonly hasCoordinates = hasAttendanceCoordinates;

  constructor() {
    effect(() => {
      this.records.scope();
      const allowed = this.allowed();
      const initialDate = this.query().get('date') || '';
      untracked(() => {
        this.generation++;
        this.mapRef?.close();
        this.report.set(null);
        this.loading.set(false);
        this.exporting.set(false);
        this.error.set('');
        this.exportError.set('');
        this.filters.set(blankFilters);
        this.view.set('attendance');
        this.start = this.end = validVacancyDate(initialDate) ? initialDate : '';
        if (allowed) void this.load();
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.generation++;
      this.mapRef?.close();
    });
  }

  protected async load(): Promise<void> {
    if (!this.allowed() || this.loading() || this.exporting() || !this.records.companyId()) return;
    const company = this.records.companyId();
    const scope = this.records.scope();
    const generation = ++this.generation;
    const query = new URLSearchParams();
    if (this.start) query.set('start', this.start);
    if (this.end) query.set('end', this.end);
    this.loading.set(true);
    this.error.set('');
    this.exportError.set('');
    try {
      const result = await this.auth.api<AttendanceReport>(
        `/companies/${company}/ecm/attendance-history?${query}`,
      );
      if (!this.current(scope, generation)) return;
      if (result.company_id !== company) {
        this.report.set(null);
        throw Error('The report belongs to a different workspace.');
      }
      this.start = result.start;
      this.end = result.end;
      this.report.set(result);
      this.page.set(1);
    } catch (error) {
      if (!this.current(scope, generation)) return;
      if (error instanceof ApiError && [401, 403, 404].includes(error.status))
        this.report.set(null);
      this.error.set(error instanceof Error ? error.message : 'Attendance history is unavailable.');
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }

  protected async download(file: 'pdf' | 'xlsx'): Promise<void> {
    const report = this.report();
    if (!this.canExport() || !report || this.loading() || this.exporting()) return;
    const scope = this.records.scope();
    const generation = this.generation;
    const query = new URLSearchParams({ start: report.start, end: report.end, file });
    for (const [key, value] of Object.entries(this.filters())) if (value) query.set(key, value);
    if (this.view() === 'follow-ups' && !query.has('followUp')) query.set('followUp', 'any');
    this.exporting.set(true);
    this.exportError.set('');
    try {
      const blob = await this.auth.api<Blob>(
        `/companies/${report.company_id}/ecm/attendance-history?${query}`,
        undefined,
        undefined,
        undefined,
        'blob',
      );
      if (!this.current(scope, generation) || !this.canExport()) return;
      saveAttendanceFile(blob, `attendance-${report.start}-to-${report.end}.${file}`);
    } catch (error) {
      if (this.current(scope, generation))
        this.exportError.set(error instanceof Error ? error.message : 'The export is unavailable.');
    } finally {
      if (generation === this.generation) this.exporting.set(false);
    }
  }

  private current(scope: string, generation: number): boolean {
    return this.allowed() && scope === this.records.scope() && generation === this.generation;
  }

  protected time(value: string | null): string {
    return value ? this.timeFormat().format(new Date(value)) : '—';
  }

  protected clockTime(value: string | null): string {
    return value ? this.clockFormat().format(new Date(value)) : '—';
  }

  protected day(value: string): string {
    return this.dayFormat().format(new Date(value));
  }

  protected readonly offset = attendanceDifference;

  protected filter<K extends keyof AttendanceFilters>(key: K, value: AttendanceFilters[K]): void {
    this.filters.update((current) => ({ ...current, [key]: value }));
    this.page.set(1);
  }

  protected clearFilters(): void {
    this.filters.set(blankFilters);
    this.page.set(1);
  }

  protected selectView(view: 'attendance' | 'follow-ups'): void {
    this.view.set(view);
    if (view === 'follow-ups' && this.filters().followUp === 'none') this.filter('followUp', '');
    this.page.set(1);
  }

  protected label(state: MonitoringState) {
    return this.states[state].label;
  }

  protected locationLabel(evidence: AttendanceLocation | null): string {
    return evidence ? locationStates[evidence.state] : 'GPS missing';
  }

  protected openMap(
    template: TemplateRef<unknown>,
    kind: string,
    worker: string,
    evidence: AttendanceLocation,
  ): void {
    if (!this.allowed() || !hasAttendanceCoordinates(evidence)) return;
    this.mapRef = this.dialogs.open(template, {
      data: { kind, worker, evidence },
      width: '620px',
      maxWidth: 'calc(100vw - 24px)',
      panelClass: 'service-user-dialog',
    });
  }
}
