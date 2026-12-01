import {
  Component,
  ViewEncapsulation,
  DestroyRef,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { BreakpointObserver } from '@angular/cdk/layout';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatSelectModule } from '@angular/material/select';
import { CvSelect } from '../../../shared/ui/select';
import { Router } from '@angular/router';
import { A11yModule } from '@angular/cdk/a11y';
import { EcmApi } from './ecm-api.service';
import { EcmService } from './ecm.service';
import { onBoardDate } from './ecm.models';
import {
  AttendanceLocation,
  MonitoredVisit,
  VisitMonitoring,
  locationStates,
  monitoringHasOpenAttendance,
  monitoringInProgress,
  monitoringNeedsAttention,
  monitoringStates,
  visitMonitoring,
} from './ecm-attendance-monitoring';

type WallboardRow = { v: MonitoredVisit; live: VisitMonitoring };
import { RISK_FLAGS, RiskFlag, RotaVisit, addDays, londonDate, londonInstant } from '../rota/rota.models';
import { ManagementStore } from '../shared/management.store';
import { AccessRequired } from '../shared/access-required';
import { Logo } from '../../../shared/ui/logo';

@Component({
  selector: 'cv-ecm-wallboard',
  imports: [FormsModule, MatSelectModule, CvSelect, A11yModule, AccessRequired, Logo],
  templateUrl: './ecm-wallboard.html',
  encapsulation: ViewEncapsulation.None,
  styleUrls: ['./ecm-wallboard.css', './ecm-wallboard-layout.css'],
})
export class EcmWallboard {
  protected readonly service = inject(EcmService);
  protected readonly api = this.service.connected ? (this.service as unknown as EcmApi) : null;
  protected readonly store = inject(ManagementStore);
  private readonly router = inject(Router);
  protected readonly now = signal(Date.now());
  protected readonly refreshed = signal(Date.now());
  protected readonly filtersOpen = signal(false);
  protected readonly call = signal('');
  protected readonly status = signal('');
  protected readonly risk = signal('');
  protected readonly double = signal(false);
  protected readonly highOnly = signal(false);
  protected readonly view = signal('All visits');
  protected readonly page = signal(0);
  protected readonly paused = signal(false);
  protected readonly fullscreenActive = signal(!!document.fullscreenElement);
  protected readonly fullscreenError = signal('');
  protected readonly riskFlags = RISK_FLAGS;
  protected readonly views = [
    'All visits',
    'Early arrivals',
    'Late visits',
    'Confirmed missed',
    'Not checked in',
    'Still on duty',
    'In progress',
    'Completed',
    'Manager action',
  ];
  protected readonly monitoringStates = monitoringStates;
  protected readonly statuses = Object.entries(monitoringStates);
  protected readonly all = computed<WallboardRow[]>(() =>
    this.service.rota.can('view')
      ? this.service.rota.data().visits
          .filter((v) => v.state === 'Published' && onBoardDate(v, londonDate(new Date(this.now()))))
          .map((v) => ({
            v,
            live: visitMonitoring(v, this.now(), this.service.data(), (id) => this.personName(id)),
          }))
          .sort((a, b) => this.rank(a) - this.rank(b) || a.v.start.localeCompare(b.v.start))
      : [],
  );
  protected readonly calls = computed(() =>
    [...new Set(this.all().map((r) => r.v.callName))].sort(),
  );
  protected readonly filtered = computed(() =>
    this.all().filter(
      ({ v, live }) =>
        (!this.call() || v.callName === this.call()) &&
        (!this.status() || live.state === this.status()) &&
        (!this.risk() || this.flags(v).includes(this.risk() as RiskFlag)) &&
        (!this.double() || v.carers === 2) &&
        (!this.highOnly() || this.isHigh(v)),
    ),
  );
  protected readonly rows = computed(() =>
    this.filtered().filter((r) => this.matches(r, this.view())),
  );
  protected readonly attention = computed(() =>
    this.rows().filter((r) => this.matches(r, 'Manager action')),
  );
  protected readonly totals = computed(() => {
    const rows = this.filtered();
    return [
      {
        label: 'Visits today',
        value: rows.length,
        tone: 'blue',
        icon: 'event_note',
        view: 'All visits',
      },
      {
        label: 'Early arrivals',
        value: rows.filter((r) => this.matches(r, 'Early arrivals')).length,
        tone: 'pink',
        icon: 'timer',
        view: 'Early arrivals',
      },
      {
        label: 'Slightly late',
        value: rows.filter((r) => this.matches(r, 'Late visits')).length,
        tone: 'amber',
        icon: 'schedule',
        view: 'Late visits',
      },
      {
        label: 'Needs attention',
        value: rows.filter((r) => this.matches(r, 'Manager action')).length,
        tone: 'red',
        icon: 'warning',
        view: 'Manager action',
      },
      {
        label: 'In progress',
        value: rows.filter((r) => this.matches(r, 'In progress')).length,
        tone: 'green',
        icon: 'monitor_heart',
        view: 'In progress',
      },
      {
        label: 'Completed',
        value: rows.filter((r) => this.matches(r, 'Completed')).length,
        tone: 'teal',
        icon: 'task_alt',
        view: 'Completed',
      },
    ];
  });
  protected readonly compact = toSignal(inject(BreakpointObserver).observe('(max-height: 850px)'));
  protected readonly pageSize = computed(() => (this.compact()?.matches ? 2 : 4));
  protected readonly attentionSize = computed(() => (this.compact()?.matches ? 1 : 2));
  protected readonly pages = computed(() =>
    Math.max(
      1,
      Math.ceil(this.rows().length / this.pageSize()),
      Math.ceil(this.attention().length / this.attentionSize()),
    ),
  );
  protected readonly currentPage = computed(() => this.page() % this.pages());
  protected readonly visible = computed(() => {
    const rows = this.rows();
    const page = this.currentPage() % Math.max(1, Math.ceil(rows.length / this.pageSize()));
    return rows.slice(page * this.pageSize(), (page + 1) * this.pageSize());
  });
  protected readonly visibleAttention = computed(() => {
    const rows = this.attention();
    const start =
      (this.currentPage() % Math.max(1, Math.ceil(rows.length / this.attentionSize()))) *
      this.attentionSize();
    return rows.slice(start, start + this.attentionSize());
  });
  protected readonly highCount = computed(() => this.rows().filter((r) => this.isHigh(r.v)).length);
  protected readonly filterCount = computed(
    () =>
      [this.call(), this.status(), this.risk(), this.double(), this.highOnly()].filter(Boolean)
        .length,
  );

  protected refresh(): void {
    if (this.api) void this.api.load();
    else this.refreshed.set(this.now());
  }

  constructor() {
    this.api?.connect();
    afterNextRender(() => document.getElementById('tv-wallboard-title')?.focus());
    effect(() => {
      this.service.data();
      this.service.rota.data();
      this.refreshed.set(this.api ? Date.parse(this.api.loadedAt()) || 0 : Date.now());
    });
    let rotation = 0;
    const timer = setInterval(() => {
      this.now.set(Date.now());
      if (!this.api && this.now() - this.refreshed() >= 180000) this.refreshed.set(this.now());
      if (!this.paused() && !this.filtersOpen() && ++rotation >= 15) {
        this.next();
        rotation = 0;
      }
    }, 1000);
    const onFullscreen = () => this.fullscreenActive.set(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFullscreen);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('fullscreenchange', onFullscreen);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    });
  }
  private rank(row: WallboardRow): number {
    return monitoringNeedsAttention(row.live) || this.overdue(row)
      ? Math.min(2, monitoringStates[row.live.state].rank)
      : monitoringStates[row.live.state].rank;
  }

  protected matches(row: WallboardRow, view: string): boolean {
    const { live } = row;
    switch (view) {
      case 'Early arrivals':
        return live.workers.some((worker) => worker.arrival === 'early');
      case 'Late visits':
        return live.state === 'slightly-late' || live.workers.some((worker) => worker.arrival === 'slightly-late');
      case 'Confirmed missed':
        return live.state === 'confirmed-missed';
      case 'Not checked in':
        return live.workers.some((worker) => !!worker.personId && !worker.checkInAt);
      case 'Still on duty':
        return monitoringHasOpenAttendance(live);
      case 'In progress':
        return monitoringInProgress(live);
      case 'Completed':
        return live.state === 'completed';
      case 'Manager action':
        return monitoringNeedsAttention(live) || this.overdue(row);
      default:
        return true;
    }
  }
  protected flags(v: RotaVisit): RiskFlag[] {
    return (
      this.service.rota.data().clients.find((c) => c.id === v.clientId)?.riskFlags ??
      v.riskFlags ??
      []
    );
  }
  protected isHigh(v: RotaVisit): boolean {
    return v.priority === 'High' || this.flags(v).includes('Critical / welfare-sensitive');
  }
  private personName(id: string): string {
    return this.store.data().people.find((p) => p.id === id)?.name ?? 'Staff details unavailable';
  }

  protected names({ live }: WallboardRow): string {
    return live.workers.map((worker) => worker.name ?? 'Unallocated').join(' + ');
  }

  protected displayStatus({ live }: WallboardRow): string {
    return monitoringStates[live.state].label;
  }

  protected arrivals({ live }: WallboardRow): number {
    return live.workers.filter((worker) => worker.checkInAt).length;
  }

  protected attentionMessage(row: WallboardRow): string | undefined {
    return row.live.concerns[0] ?? (this.overdue(row) ? 'Check-out overdue' : undefined);
  }

  private overdue({ v, live }: WallboardRow): boolean {
    const finish = v.endsAt || londonInstant(v.end <= v.start ? addDays(v.date, 1) : v.date, v.end);
    return !!finish && Date.parse(finish) < this.now() && monitoringHasOpenAttendance(live);
  }

  protected gps(location: AttendanceLocation | null): string {
    if (!location) return 'GPS missing';
    const distance = location.distanceMetres;
    return locationStates[location.state] + (distance === null ? '' : ' · ' + distance + ' m');
  }

  protected attendanceTime(value: string | null): string {
    const instant = value ? Date.parse(value) : NaN;
    return Number.isFinite(instant) ? this.time(instant) : '—';
  }
  protected time(value: number, seconds = false): string {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      hour: '2-digit',
      minute: '2-digit',
      second: seconds ? '2-digit' : undefined,
      hourCycle: 'h23',
    }).format(value);
  }
  protected dateLabel(): string {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(this.now());
  }
  protected selectView(view: string): void {
    this.view.set(view);
    this.page.set(0);
  }
  protected next(direction = 1): void {
    this.page.set((this.currentPage() + direction + this.pages()) % this.pages());
  }
  protected reset(): void {
    this.call.set('');
    this.status.set('');
    this.risk.set('');
    this.double.set(false);
    this.highOnly.set(false);
    this.selectView('All visits');
  }
  protected async fullscreen(): Promise<void> {
    try {
      await document.documentElement.requestFullscreen();
      this.fullscreenError.set('');
    } catch {
      this.fullscreenError.set('Browser full screen is unavailable. TV mode is still active.');
    }
  }
  protected exit(): void {
    void this.router.navigateByUrl('/manage/ecm');
  }
}
