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
import { ActivatedRoute, Router } from '@angular/router';
import { UNATTENDED_WALLBOARD_PATH } from '../../../core/auth/unattended-wallboard';
import { WallboardCredential, WallboardDisplay } from './wallboard-display.service';
import { AuthService } from '../../../core/auth/auth.service';
import { LocationMap, type MapLocation } from '../locations/location-map';
import { postcodeDistrict } from '../rota/postcode-districts';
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

type WallboardGeoSubject = {
  id: string;
  kind: string;
  savedPosition: { latitude: number; longitude: number } | null;
};
type WallboardVisit = Pick<
  MonitoredVisit,
  | 'id'
  | 'clientId'
  | 'clientName'
  | 'callName'
  | 'staffIds'
  | 'date'
  | 'start'
  | 'end'
  | 'startsAt'
  | 'endsAt'
  | 'carers'
  | 'priority'
  | 'location'
  | 'riskFlags'
> & { district?: string };
type WallboardRow = { v: WallboardVisit; live: VisitMonitoring };
import { RISK_FLAGS, RiskFlag, addDays, londonDate, londonInstant } from '../rota/rota.models';
import { ManagementStore } from '../shared/management.store';
import { AccessRequired } from '../shared/access-required';
import { Logo } from '../../../shared/ui/logo';

@Component({
  selector: 'cv-ecm-wallboard',
  imports: [FormsModule, MatSelectModule, CvSelect, A11yModule, AccessRequired, Logo, LocationMap],
  templateUrl: './ecm-wallboard.html',
  encapsulation: ViewEncapsulation.None,
  styleUrls: ['./ecm-wallboard.css', './ecm-wallboard-layout.css', './ecm-wallboard-register.css'],
})
export class EcmWallboard {
  private readonly destroyRef = inject(DestroyRef);
  private readonly service = inject(EcmService, { optional: true });
  protected readonly api = this.service?.connected ? (this.service as unknown as EcmApi) : null;
  private readonly store = inject(ManagementStore, { optional: true });
  private readonly displayService = inject(WallboardDisplay);
  protected readonly display = inject(ActivatedRoute, { optional: true })?.snapshot.data[
    'unattendedWallboard'
  ]
    ? this.displayService
    : null;
  protected readonly viewAllowed = computed(() =>
    this.display ? !!this.display.authorised() : !!this.service?.rota.can('view'),
  );
  protected readonly company = computed(() =>
    this.display ? this.display.data()?.company : this.store?.company(),
  );
  protected readonly connected = !!(this.api || this.display);
  protected readonly loadedAt = computed(() =>
    this.display ? this.display.data()?.asOf : this.api?.loadedAt(),
  );
  protected readonly loading = computed(
    () => this.display?.loading() ?? this.api?.loading() ?? false,
  );
  protected readonly error = computed(() => this.display?.error() ?? this.api?.error() ?? '');
  protected readonly startingDisplay = signal(false);
  protected readonly startError = signal('');
  private transferringFullscreen = false;
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService, { optional: true });
  protected readonly layout = signal<'operations' | 'map'>('operations');
  protected readonly day = signal('');
  protected readonly area = signal('');
  protected readonly staffFilter = signal('');
  protected readonly selectedPin = signal<string | undefined>(undefined);
  private readonly geo = signal<{ scope: string; subjects: WallboardGeoSubject[] } | null>(null);
  protected readonly geoError = signal('');
  private geoGeneration = 0;
  protected readonly now = signal(Date.now());
  protected readonly boardDay = computed(() => this.day() || londonDate(new Date(this.now())));
  protected readonly refreshed = signal(Date.now());
  protected readonly filtersOpen = signal(false);
  protected readonly call = signal('');
  protected readonly status = signal('');
  protected readonly risk = signal('');
  protected readonly double = signal(false);
  protected readonly highOnly = signal(false);
  protected readonly view = signal('All visits');
  protected readonly page = signal(0);
  protected readonly urgentPage = signal(0);
  protected readonly paused = signal(false);
  protected readonly fullscreenActive = signal(!!document.fullscreenElement);
  protected readonly fullscreenPending = signal(false);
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
    'Late / missed',
    'On time',
  ];
  protected readonly monitoringStates = monitoringStates;
  protected readonly legend = [
    'on-time',
    'early',
    'slightly-late',
    'critically-late',
    'upcoming',
    'completed',
  ] as const;
  protected readonly arrivalLabels = {
    early: 'Arrived early',
    'on-time': 'Arrived on time',
    'slightly-late': 'Arrived slightly late',
    'critically-late': 'Arrived critically late',
  };
  protected readonly statuses = Object.entries(monitoringStates);
  protected readonly all = computed<WallboardRow[]>(() => {
    const service = this.service;
    const rows = this.display
      ? (this.display.data()?.visits ?? []).map((v) => ({ v, live: v.monitoring }))
      : service?.rota.can('view')
        ? service.rota
            .data()
            .visits.filter((v) => v.state === 'Published' && onBoardDate(v, this.boardDay()))
            .map((v) => ({
              v,
              live: visitMonitoring(v, this.now(), service.data(), (id) => this.personName(id)),
            }))
        : [];
    return rows.sort((a, b) => this.rank(a) - this.rank(b) || a.v.start.localeCompare(b.v.start));
  });
  protected readonly calls = computed(() =>
    [...new Set(this.all().map((r) => r.v.callName))].sort(),
  );
  protected readonly filtered = computed(() =>
    this.all().filter(
      ({ v, live }) =>
        (!this.area() || this.district(v) === this.area()) &&
        (!this.staffFilter() || v.staffIds.includes(this.staffFilter())) &&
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
    this.filtered().filter((r) => this.matches(r, 'Manager action')),
  );
  protected readonly totals = computed(() => {
    const rows = this.filtered();
    return [
      {
        label: 'Expected visits',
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
        label: 'Late / missed',
        value: rows.filter((r) => this.matches(r, 'Late / missed')).length,
        tone: 'red',
        icon: 'warning',
        view: 'Late / missed',
      },
      {
        label: this.layout() === 'map' ? 'On time' : 'In progress',
        value: rows.filter((r) =>
          this.matches(r, this.layout() === 'map' ? 'On time' : 'In progress'),
        ).length,
        tone: 'green',
        icon: 'monitor_heart',
        view: this.layout() === 'map' ? 'On time' : 'In progress',
      },
      {
        label: 'Completed',
        value: rows.filter((r) => this.matches(r, 'Completed')).length,
        tone: 'teal',
        icon: 'task_alt',
        view: 'Completed',
      },
    ].sort((a, b) => {
      const order = [
        'All visits',
        'In progress',
        'On time',
        'Early arrivals',
        'Late visits',
        'Late / missed',
        'Completed',
      ];
      return order.indexOf(a.view) - order.indexOf(b.view);
    });
  });
  protected readonly districts = computed(() => {
    const counts = new Map<string, number>();
    for (const { v } of this.all()) {
      const name = this.district(v);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts].sort(([a], [b]) => a.localeCompare(b));
  });
  protected readonly staffOptions = computed(() =>
    [
      ...new Map(
        this.all().flatMap(({ live }) =>
          live.workers
            .filter((w) => w.personId && w.name)
            .map((w) => [w.personId!, w.name!] as const),
        ),
      ).entries(),
    ].sort((a, b) => a[1].localeCompare(b[1])),
  );
  protected readonly mapAllowed = computed(() => {
    if (this.display) return !!this.display.authorised();
    const access = this.api?.records.access;
    return !!access?.can('care', 'ecm', 'edit') && access.can('care', 'records', 'read');
  });
  protected readonly markers = computed<MapLocation[]>(() => {
    if (!this.mapAllowed()) return [];
    const byClient = this.display
      ? new Map(
          this.display.data()?.plannedLocations.map(({ clientId, ...point }) => [clientId, point]),
        )
      : this.geo()?.scope === this.api?.scope()
        ? new Map(this.geo()?.subjects.map((s) => [s.id, s.savedPosition]))
        : new Map();
    const distinct = new Map<string, WallboardRow>();
    for (const row of this.rows())
      if (!distinct.has(row.v.clientId)) distinct.set(row.v.clientId, row);
    return [...distinct.values()].flatMap((row) => {
      const point = byClient.get(row.v.clientId);
      if (!point || row.v.location === 'Community') return [];
      return [
        {
          id: row.v.clientId,
          name: row.v.clientName,
          ...point,
          kind: 'service-user',
          tone: monitoringStates[row.live.state].tone,
        },
      ];
    });
  });
  protected readonly selectedVisits = computed(() =>
    this.markers().some((marker) => marker.id === this.selectedPin())
      ? this.rows().filter(({ v }) => v.clientId === this.selectedPin())
      : [],
  );
  protected readonly compact = toSignal(inject(BreakpointObserver).observe('(max-height: 850px)'));
  protected readonly pageSize = computed(() => (this.compact()?.matches ? 7 : 10));
  protected readonly attentionSize = computed(() => (this.compact()?.matches ? 2 : 3));
  private readonly visitPages = computed(() => {
    const pages: WallboardRow[][] = [[]];
    // Count worker rows so full-screen pages leave room for the header and pager.
    const rowBudget = this.compact()?.matches ? 7 : 11;
    let used = 0;
    for (const visit of this.rows()) {
      const slots = visit.live.workers.length;
      let page = pages[pages.length - 1];
      if (page.length && (page.length >= this.pageSize() || used + slots > rowBudget)) {
        page = [];
        pages.push(page);
        used = 0;
      }
      page.push(visit);
      used += slots;
    }
    return pages;
  });
  protected readonly pages = computed(() => this.visitPages().length);
  protected readonly currentPage = computed(() => this.page() % this.pages());
  protected readonly visible = computed(() => this.visitPages()[this.currentPage()]);
  protected readonly visibleAttention = computed(() => {
    const rows = this.attention();
    const start = (this.urgentPage() % this.urgentPages()) * this.attentionSize();
    return rows.slice(start, start + this.attentionSize());
  });
  protected readonly urgentPages = computed(() =>
    Math.max(1, Math.ceil(this.attention().length / this.attentionSize())),
  );
  protected readonly filterCount = computed(
    () =>
      [
        this.call(),
        this.status(),
        this.risk(),
        this.double(),
        this.highOnly(),
        this.area(),
        this.staffFilter(),
      ].filter(Boolean).length,
  );

  protected refresh(): void {
    if (this.api) void this.api.load();
    if (this.layout() === 'map') void this.loadMap();
    if (this.display) void this.display.load();
    if (!this.connected) this.refreshed.set(this.now());
  }

  constructor() {
    this.api?.connect();
    if (this.display) void this.display.load();
    effect(() => {
      this.api?.scope();
      if (this.layout() === 'map' && this.mapAllowed()) void this.loadMap();
      else {
        this.geoGeneration++;
        this.geo.set(null);
        this.selectedPin.set(undefined);
      }
    });
    afterNextRender(() => document.getElementById('tv-wallboard-title')?.focus());
    effect(() => {
      this.service?.data();
      this.service?.rota.data();
      this.refreshed.set(this.connected ? Date.parse(this.loadedAt() ?? '') || 0 : Date.now());
      if (!this.viewAllowed()) {
        this.filtersOpen.set(false);
        this.selectedPin.set(undefined);
      }
    });
    let rotation = 0;
    let displayRefresh = 0;
    const timer = setInterval(() => {
      this.now.set(Date.now());
      if (this.display) {
        this.display.expire(this.now());
        if (++displayRefresh >= 15) {
          displayRefresh = 0;
          void this.display.load();
        }
      }
      if (
        !this.display &&
        this.layout() === 'map' &&
        this.mapAllowed() &&
        this.now() % 60000 < 1000
      )
        void this.loadMap();
      if (!this.connected && this.now() - this.refreshed() >= 180000)
        this.refreshed.set(this.now());
      if (!this.paused() && !this.filtersOpen() && ++rotation >= 15) {
        this.next();
        this.nextUrgent();
        rotation = 0;
      }
    }, 1000);
    const onFullscreen = () => {
      this.fullscreenActive.set(!!document.fullscreenElement);
      if (this.fullscreenActive()) this.fullscreenError.set('');
    };
    document.addEventListener('fullscreenchange', onFullscreen);
    this.destroyRef.onDestroy(() => {
      clearInterval(timer);
      this.geoGeneration++;
      document.removeEventListener('fullscreenchange', onFullscreen);
      if (!this.transferringFullscreen) void this.leaveFullscreen();
    });
  }
  private rank(row: WallboardRow): number {
    return this.needsAttention(row)
      ? Math.min(2, monitoringStates[row.live.state].rank)
      : monitoringStates[row.live.state].rank;
  }

  protected matches(row: WallboardRow, view: string): boolean {
    const { live } = row;
    switch (view) {
      case 'Early arrivals':
        return live.workers.some((worker) => worker.arrival === 'early');
      case 'Late visits':
        return (
          live.state === 'slightly-late' ||
          live.workers.some((worker) => worker.arrival === 'slightly-late')
        );
      case 'On time':
        return live.workers.some((worker) => worker.arrival === 'on-time');
      case 'Late / missed':
        return (
          ['critically-late', 'missing-check-in', 'missing-check-out', 'confirmed-missed'].includes(
            live.state,
          ) || live.workers.some((worker) => worker.arrival === 'critically-late')
        );
      case 'Confirmed missed':
        return live.state === 'confirmed-missed';
      case 'Not checked in':
        return live.workers.some((worker) => !!worker.personId && !worker.checkInAt);
      case 'Still on duty':
        return monitoringHasOpenAttendance(live);
      case 'In progress':
        return monitoringInProgress(live);
      case 'Completed':
        return (
          live.state === 'completed' &&
          live.workers.filter((worker) => worker.checkOutAt).length >= row.v.carers
        );
      case 'Manager action':
        return this.needsAttention(row);
      default:
        return true;
    }
  }
  protected flags(v: WallboardVisit): RiskFlag[] {
    return (
      this.service?.rota.data().clients.find((c) => c.id === v.clientId)?.riskFlags ??
      v.riskFlags ??
      []
    );
  }
  protected isHigh(v: WallboardVisit): boolean {
    return v.priority === 'High' || this.flags(v).includes('Critical / welfare-sensitive');
  }
  private personName(id: string): string {
    return this.store?.data().people.find((p) => p.id === id)?.name ?? 'Staff details unavailable';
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

  protected incompleteCoverage(row: WallboardRow): boolean {
    const arrived = this.arrivals(row);
    return row.v.carers > 1 && arrived > 0 && arrived < row.v.carers;
  }

  private needsAttention(row: WallboardRow): boolean {
    return this.incompleteCoverage(row) || monitoringNeedsAttention(row.live) || this.overdue(row);
  }

  protected attentionMessage(row: WallboardRow): string | undefined {
    return (
      row.live.concerns[0] ??
      (this.incompleteCoverage(row)
        ? 'Waiting for another required carer to check in.'
        : this.overdue(row)
          ? 'Check-out overdue'
          : undefined)
    );
  }

  protected duration(minutes: number | null): string {
    return minutes === null ? '—' : minutes + ' min';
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
  protected changeLayout(layout: 'operations' | 'map'): void {
    this.layout.set(layout);
    if (layout === 'operations' && this.day()) this.changeDate('');
    this.selectView('All visits');
  }
  protected changeDate(day: string): void {
    this.day.set(day);
    this.page.set(0);
    this.urgentPage.set(0);
    this.api?.selectDate(day);
  }
  protected district(visit: WallboardVisit): string {
    return (
      (visit.district ??
        postcodeDistrict(
          this.service?.rota.data().clients.find((client) => client.id === visit.clientId)
            ?.postcode ?? '',
        )) ||
      'Area not recorded'
    );
  }
  private async loadMap(): Promise<void> {
    const api = this.api;
    if (!api || !this.auth || !this.mapAllowed()) return;
    const company = api.records.companyId();
    const scope = api.scope();
    const generation = ++this.geoGeneration;
    this.geoError.set('');
    const current = () =>
      this.geoGeneration === generation &&
      api.scope() === scope &&
      this.mapAllowed() &&
      this.layout() === 'map';
    try {
      const result = await this.auth.api<{ company_id: string; subjects: WallboardGeoSubject[] }>(
        `/companies/${company}/ecm/geomap?kind=service-user`,
      );
      if (current() && result.company_id === company)
        this.geo.set({
          scope,
          subjects: result.subjects.filter((subject) => subject.kind === 'service-user'),
        });
    } catch {
      if (current()) {
        this.geo.set(null);
        this.geoError.set('Visit map could not be loaded.');
      }
    }
  }
  protected selectView(view: string): void {
    this.view.set(view);
    this.page.set(0);
    this.urgentPage.set(0);
  }
  protected nextUrgent(): void {
    this.urgentPage.update((page) => (page + 1) % this.urgentPages());
  }
  protected next(direction = 1): void {
    this.page.set((this.currentPage() + direction + this.pages()) % this.pages());
  }
  protected reset(): void {
    this.area.set('');
    this.staffFilter.set('');
    this.call.set('');
    this.status.set('');
    this.risk.set('');
    this.double.set(false);
    this.highOnly.set(false);
    this.selectView('All visits');
  }
  protected async fullscreen(): Promise<void> {
    if (this.fullscreenPending() || document.fullscreenElement) return;
    // Request synchronously from the click while Chrome's user activation is available.
    const target = document.documentElement;
    this.fullscreenPending.set(true);
    this.fullscreenError.set('');
    try {
      await target.requestFullscreen({ navigationUI: 'hide' });
      if (this.destroyRef.destroyed && !this.transferringFullscreen) await this.leaveFullscreen();
      else this.fullscreenActive.set(!!document.fullscreenElement);
    } catch (error) {
      console.warn('ECM wallboard fullscreen request was rejected.', error);
      this.fullscreenError.set('Browser full screen is unavailable. TV mode is still active.');
    } finally {
      this.fullscreenPending.set(false);
    }
  }

  private async leaveFullscreen(): Promise<void> {
    if (!document.fullscreenElement) return;
    try {
      await document.exitFullscreen();
    } catch (error) {
      console.warn('ECM wallboard could not exit fullscreen.', error);
    }
  }
  protected async startUnattended(): Promise<void> {
    const api = this.api;
    if (!api || !this.auth || this.startingDisplay()) return;
    const company = api.records.companyId();
    const scope = api.scope();
    this.startingDisplay.set(true);
    this.startError.set('');
    try {
      const credential = await this.auth.api<WallboardCredential>(
        `/companies/${company}/ecm/wallboard-session`,
        {},
      );
      if (credential.company_id !== company || api.scope() !== scope) return;
      this.displayService.start(credential);
      this.transferringFullscreen = true;
      if (!(await this.router.navigateByUrl(UNATTENDED_WALLBOARD_PATH))) {
        this.transferringFullscreen = false;
        this.displayService.end();
      }
    } catch {
      this.transferringFullscreen = false;
      this.startError.set('Could not start the unattended wallboard.');
    } finally {
      this.startingDisplay.set(false);
    }
  }

  protected async exit(): Promise<void> {
    await this.leaveFullscreen();
    if (this.display) {
      this.display.end();
      await this.auth?.initialize();
    }
    await this.router.navigateByUrl('/manage/ecm');
  }
}
