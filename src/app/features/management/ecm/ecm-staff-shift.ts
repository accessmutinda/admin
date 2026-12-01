import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiError } from '../../../core/auth/auth-api';
import { AuthService } from '../../../core/auth/auth.service';
import { ServiceUsersApi } from '../clients/service-users-api.service';
import { LocationMap, type MapLocation, type MapPoint } from '../locations/location-map';
import { addDays, londonDate } from '../rota/rota.models';
import { ModuleDesign } from '../shared/module-design';
import { EcmNavigation } from './ecm-navigation';
import {
  type ArrivalState,
  type AttendanceLocation,
  type MonitoringState,
  hasAttendanceCoordinates,
  locationStates,
  monitoringStates,
} from './ecm-attendance-monitoring';

type Worker = { id: string; name: string };
type Point = { latitude: number; longitude: number };
type Shift = { id: string; startsAt: string; endsAt: string };
type Visit = {
  id: string;
  clientId: string;
  clientName: string;
  callName: string;
  startsAt: string;
  endsAt: string;
  plannedMinutes: number | null;
  checkInAt: string | null;
  checkOutAt: string | null;
  checkInLocation: AttendanceLocation | null;
  checkOutLocation: AttendanceLocation | null;
  plannedLocation: Point | null;
  arrival: ArrivalState | null;
  state: MonitoringState;
  workedMinutes: number | null;
  previousGapMinutes: number | null;
};
type ShiftSnapshot = {
  company_id: string;
  date: string;
  timezone: string;
  asOf: string;
  workers: Worker[];
  worker: Worker | null;
  shifts: Shift[];
  contractedWeeklyMinutes: number | null;
  plannedShiftMinutes: number | null;
  bookedVisitMinutes: number;
  workedVisitMinutes: number | null;
  observedGapMinutes: number | null;
  overtimeRiskMinutes: number | null;
  visits: Visit[];
};

@Component({
  selector: 'cv-ecm-staff-shift',
  imports: [FormsModule, RouterLink, ModuleDesign, EcmNavigation, LocationMap],
  host: { class: 'module-page shift-page' },
  templateUrl: './ecm-staff-shift.html',
  styleUrl: './ecm-staff-shift.css',
})
export class EcmStaffShift {
  private readonly records = inject(ServiceUsersApi);
  private readonly auth = inject(AuthService);
  protected readonly allowed = computed(
    () =>
      this.records.allowed() &&
      this.records.access.can('care', 'rostering', 'read') &&
      this.records.access.can('care', 'ecm', 'read') &&
      this.records.access.can('care', 'ecm', 'edit'),
  );
  protected readonly day = signal(londonDate());
  protected readonly worker = signal('');
  protected readonly view = signal<'list' | 'timeline'>('list');
  protected readonly mapMode = signal<'route' | 'stops'>('route');
  protected readonly selected = signal<string | undefined>(undefined);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  private readonly snapshot = signal<ShiftSnapshot | null>(null);
  private readonly snapshotScope = signal('');
  private generation = 0;
  protected readonly data = computed(() =>
    this.allowed() && this.snapshotScope() === this.records.scope() ? this.snapshot() : null,
  );
  protected readonly workers = computed(() => this.data()?.workers ?? []);
  protected readonly visits = computed(() => this.data()?.visits ?? []);
  protected readonly complete = computed(() => this.visits().filter((v) => !!v.checkOutAt).length);
  protected readonly missingCheckout = computed(
    () => this.visits().filter((visit) => visit.state === 'missing-check-out').length,
  );
  protected readonly progress = computed(() =>
    this.visits().length ? Math.round((100 * this.complete()) / this.visits().length) : 0,
  );
  protected readonly lateCounts = computed(() =>
    this.arrivalStates.map((state) => ({
      state,
      count: this.visits().filter((visit) => visit.arrival === state).length,
    })),
  );
  protected readonly states = monitoringStates;
  private readonly arrivalStates = [
    'on-time',
    'early',
    'slightly-late',
    'critically-late',
  ] as const;
  protected readonly markers = computed<MapLocation[]>(() =>
    this.visits().flatMap((visit, index) => {
      const state = visit.state === 'completed' ? (visit.arrival ?? visit.state) : visit.state;
      const captured = hasAttendanceCoordinates(visit.checkInLocation)
        ? visit.checkInLocation
        : null;
      const position = visit.plannedLocation ?? captured;
      if (!position) return [];
      return [
        {
          id: visit.id,
          name: visit.clientName,
          label: index + 1 + ' · ' + visit.clientName,
          latitude: position.latitude,
          longitude: position.longitude,
          kind: 'service-user',
          tone: monitoringStates[state].tone,
        },
      ];
    }),
  );
  protected readonly plannedRoute = computed<MapPoint[]>(() =>
    this.visits().flatMap((visit) =>
      visit.plannedLocation
        ? [[visit.plannedLocation.latitude, visit.plannedLocation.longitude] as const]
        : [],
    ),
  );
  protected readonly observedRoute = computed<MapPoint[]>(() =>
    this.visits()
      .flatMap((visit) => {
        const events = [
          [visit.checkInAt, visit.checkInLocation],
          [visit.checkOutAt, visit.checkOutLocation],
        ] as const;
        return events.flatMap(([time, point]) =>
          time && hasAttendanceCoordinates(point)
            ? [{ time, point: [point.latitude, point.longitude] as const }]
            : [],
        );
      })
      .sort((a, b) => Date.parse(a.time) - Date.parse(b.time))
      .map(({ point }) => point),
  );
  protected readonly selectedVisit = computed(() =>
    this.visits().find((v) => v.id === this.selected()),
  );

  constructor() {
    effect(() => {
      const scope = this.records.scope();
      const day = this.day();
      const worker = this.worker();
      if (this.allowed()) untracked(() => void this.load(scope, day, worker));
      else {
        this.generation++;
        this.snapshot.set(null);
      }
    });
    const timer = setInterval(() => this.refresh(), 15000);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      this.generation++;
    });
  }
  protected refresh(): void {
    if (this.allowed() && !this.loading())
      void this.load(this.records.scope(), this.day(), this.worker());
  }
  protected chooseDay(day: string): void {
    if (!day) return;
    this.day.set(day);
    this.selected.set(undefined);
  }
  protected move(direction: number): void {
    this.chooseDay(addDays(this.day(), direction));
  }
  protected chooseWorker(worker: string): void {
    this.worker.set(worker);
    this.selected.set(undefined);
  }
  protected time(value: string | null): string {
    return value
      ? new Intl.DateTimeFormat('en-GB', {
          timeZone: this.data()?.timezone ?? 'Europe/London',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }).format(new Date(value))
      : '—';
  }
  protected duration(value: number | null | undefined): string {
    if (value == null) return '—';
    const hours = Math.floor(value / 60);
    return hours ? hours + 'h ' + String(value % 60).padStart(2, '0') + 'm' : value + 'm';
  }
  protected geo(time: string | null, point: AttendanceLocation | null): string {
    if (!time) return '—';
    if (!point) return 'GPS missing';
    return (
      locationStates[point.state] +
      (point.distanceMetres == null ? '' : ' · ' + point.distanceMetres + ' m')
    );
  }
  private async load(scope: string, day: string, worker: string): Promise<void> {
    const generation = ++this.generation;
    const company = this.records.companyId();
    const params = new URLSearchParams({ date: day });
    if (worker) params.set('worker', worker);
    const current = () =>
      generation === this.generation && scope === this.records.scope() && this.allowed();
    this.loading.set(true);
    this.error.set('');
    // Keep the current view during a poll, but never present it under another date or worker.
    if (
      this.snapshotScope() !== scope ||
      this.snapshot()?.date !== day ||
      (this.snapshot()?.worker?.id ?? '') !== worker
    ) {
      const previous = this.snapshot();
      this.snapshot.set(
        previous && this.snapshotScope() === scope
          ? { ...previous, worker: null, visits: [] }
          : null,
      );
    }
    try {
      const data = await this.auth.api<ShiftSnapshot>(
        `/companies/${company}/ecm/staff-shift?${params}`,
      );
      if (
        current() &&
        data.company_id === company &&
        data.date === day &&
        (data.worker?.id ?? '') === worker
      ) {
        this.snapshotScope.set(scope);
        this.snapshot.set(data);
      }
    } catch (error) {
      if (current()) {
        if (error instanceof ApiError && error.status === 404 && worker) this.chooseWorker('');
        else {
          if (error instanceof ApiError && [401, 403].includes(error.status))
            this.snapshot.set(null);
          this.error.set('Staff shift information could not be loaded.');
        }
      }
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }
}
