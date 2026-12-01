import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { ServiceUsersApi } from '../clients/service-users-api.service';
import { ModuleDesign } from '../shared/module-design';
import { EcmAttendanceMap } from './ecm-attendance-map';
import {
  AttendanceLocation,
  ArrivalState,
  MonitoringState,
  WorkerMonitoring,
  hasAttendanceCoordinates,
  locationStates,
  monitoringStates,
} from './ecm-attendance-monitoring';
import {
  AttendanceReport,
  attendanceDifference,
  followUpLabels,
  saveAttendanceFile,
} from './ecm-attendance-report';

@Component({
  selector: 'cv-ecm-visit-attendance-evidence',
  imports: [RouterLink, ModuleDesign, EcmAttendanceMap],
  host: { class: 'module-page operations-page' },
  templateUrl: './ecm-visit-attendance-evidence.html',
  styleUrl: './ecm-visit-attendance-evidence.css',
})
export class EcmVisitAttendanceEvidence {
  private readonly auth = inject(AuthService);
  private readonly records = inject(ServiceUsersApi);
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  private generation = 0;
  protected readonly loading = signal(false);
  protected readonly exporting = signal(false);
  protected readonly error = signal('');
  protected readonly exportError = signal('');
  protected readonly report = signal<AttendanceReport | null>(null);
  protected readonly visit = computed(() => this.report()?.visits[0] ?? null);
  protected readonly selectedWorker = signal(0);
  protected readonly worker = computed(
    () => this.visit()?.monitoring.workers[this.selectedWorker()] ?? null,
  );
  protected readonly locationKind = signal<'Check-in' | 'Check-out'>('Check-in');
  protected readonly location = computed(() =>
    this.locationKind() === 'Check-in'
      ? this.worker()?.checkInLocation
      : this.worker()?.checkOutLocation,
  );
  protected readonly hasCoordinates = hasAttendanceCoordinates;
  protected readonly offset = attendanceDifference;
  protected readonly states = monitoringStates;
  protected readonly followUpLabels = followUpLabels;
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
  protected readonly phone = computed(() => {
    const person = this.worker()?.personId;
    const contact = person ? this.visit()?.staffContacts?.[person] : null;
    if (!contact || !/^\+?[\d ()-]+$/.test(contact) || !/\d/.test(contact)) return '';
    return 'tel:' + contact.replace(/[^+\d]/g, '');
  });
  protected readonly careNotes = computed(() =>
    (this.visit()?.evidence ?? []).filter((item) => item.action === 'Care note'),
  );
  protected readonly locationCount = computed(() =>
    (this.visit()?.monitoring.workers ?? []).reduce(
      (count, worker) =>
        count +
        Number(hasAttendanceCoordinates(worker.checkInLocation)) +
        Number(hasAttendanceCoordinates(worker.checkOutLocation)),
      0,
    ),
  );
  protected readonly timeline = computed(() => {
    const visit = this.visit();
    if (!visit) return [];
    const events = visit.actions
      .filter((item) => item.action !== 'Evidence recorded')
      .map((item) => ({
        ...item,
        icon: 'assignment',
      }));
    for (const item of visit.evidence ?? []) events.push({ ...item, icon: 'description' });
    visit.monitoring.workers.forEach((worker, index) => {
      const name = this.workerLabel(worker);
      for (const [key, kind, instant, state, icon] of [
        ['in', 'Check-in', worker.checkInAt, worker.checkInLocation, 'login'],
        ['out', 'Check-out', worker.checkOutAt, worker.checkOutLocation, 'logout'],
      ] as const) {
        if (instant) {
          events.push({
            id: `${index}-${key}`,
            at: instant,
            actor: name,
            action: kind,
            note: this.locationName(state),
            outcome: '',
            icon,
          });
        }
      }
    });
    return events.sort((first, next) => Date.parse(first.at) - Date.parse(next.at));
  });
  private readonly timeFormat = computed(
    () =>
      new Intl.DateTimeFormat('en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: this.report()?.timezone ?? 'Europe/London',
      }),
  );

  constructor() {
    effect(() => {
      const scope = this.records.scope();
      const allowed = this.allowed();
      const id = this.params().get('id');
      untracked(() => {
        this.generation++;
        this.report.set(null);
        this.loading.set(false);
        this.exporting.set(false);
        this.error.set('');
        this.exportError.set('');
        this.selectedWorker.set(0);
        this.locationKind.set('Check-in');
        if (allowed && id) void this.load(id, scope);
      });
    });
    inject(DestroyRef).onDestroy(() => this.generation++);
  }

  private async load(id: string, scope: string): Promise<void> {
    const company = this.records.companyId();
    if (!company) return;
    const generation = this.generation;
    const query = new URLSearchParams({ visit: id });
    this.loading.set(true);
    try {
      const report = await this.auth.api<AttendanceReport>(
        `/companies/${company}/ecm/attendance-history?${query}`,
      );
      if (!this.current(scope, generation)) return;
      if (report.company_id !== company || report.visits.length !== 1 || report.visits[0].id !== id)
        throw Error('This attendance record is unavailable.');
      this.report.set(report);
      this.chooseWorker(0);
    } catch (error) {
      if (this.current(scope, generation))
        this.error.set(
          error instanceof Error ? error.message : 'Attendance evidence is unavailable.',
        );
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }

  protected async exportEvidence(): Promise<void> {
    const visit = this.visit();
    const report = this.report();
    if (!this.canExport() || !visit || !report || this.exporting()) return;
    const scope = this.records.scope();
    const generation = this.generation;
    this.exporting.set(true);
    this.exportError.set('');
    try {
      const query = new URLSearchParams({ visit: visit.id, file: 'pdf' });
      const blob = await this.auth.api<Blob>(
        `/companies/${report.company_id}/ecm/attendance-history?${query}`,
        undefined,
        undefined,
        undefined,
        'blob',
      );
      if (this.current(scope, generation) && this.canExport())
        saveAttendanceFile(blob, `visit-evidence-${visit.id}.pdf`);
    } catch (error) {
      if (this.current(scope, generation))
        this.exportError.set(
          error instanceof Error ? error.message : 'Evidence export is unavailable.',
        );
    } finally {
      if (generation === this.generation) this.exporting.set(false);
    }
  }

  private current(scope: string, generation: number): boolean {
    return this.allowed() && scope === this.records.scope() && generation === this.generation;
  }

  protected chooseWorker(index: number): void {
    this.selectedWorker.set(index);
    this.locationKind.set(
      this.worker()?.checkInLocation
        ? 'Check-in'
        : this.worker()?.checkOutLocation
          ? 'Check-out'
          : 'Check-in',
    );
  }

  protected workerLabel(worker: WorkerMonitoring): string {
    return worker.name || (worker.personId ? 'Name unavailable' : 'Unallocated');
  }

  protected label(state: MonitoringState | ArrivalState): string {
    return this.states[state].label;
  }

  protected locationName(location: AttendanceLocation | null | undefined): string {
    return location ? locationStates[location.state] : 'GPS missing';
  }

  protected time(value: string | null): string {
    return value ? this.timeFormat().format(new Date(value)) : '—';
  }
}
