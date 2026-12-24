import { ApprovedCareInstructions } from '../care/approved-care-instructions';
import { ModuleDesign } from '../shared/module-design';
import { EcmNavigation } from './ecm-navigation';
import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { A11yModule } from '@angular/cdk/a11y';
import { CvSelect } from '../../../shared/ui/select';
import { ToastService } from '../../../shared/ui/toast.service';
import { AuthService } from '../../../core/auth/auth.service';
import { WallboardLauncher } from './wallboard-launcher';
import { EcmOperations } from './ecm.operations';
import { VisitEvidence } from './visit-evidence';
import { RISK_FLAGS, RiskFlag } from '../rota/rota.models';
import { COURSES } from '../shared/management.store';
import { ManagementStore } from '../shared/management.store';
import { EcmAttendanceMap } from './ecm-attendance-map';
import { EcmLiveTimeline } from './ecm-live-timeline';
import { AccessRequired } from '../shared/access-required';
import { RotaVisit, londonDate, londonInstant, visitAttendance } from '../rota/rota.models';
import { EcmApi } from './ecm-api.service';
import type { AttendanceReport } from './ecm-attendance-report';
import {
  boardViews,
  EcmBand,
  EcmBoardRow,
  EcmBoardView,
  EscalationStatus,
  lateVisitStates,
  recordedLocations,
  visitHasState,
  visitRowTone,
} from './ecm-board-views';
import { EcmService } from './ecm.service';
import { ECM_ACTIONS, EcmAction, EcmEvidence, emptyEcm, onBoardDate } from './ecm.models';
import {
  AttendanceLocation,
  MonitoredVisit,
  MonitoringState,
  arrivalOffsetLabel,
  hasAttendanceCoordinates,
  locationStates,
  monitoringInProgress,
  monitoringNeedsAttention,
  monitoringStates,
  visitMonitoring,
} from './ecm-attendance-monitoring';

type AttendanceEvent = 'Check-in' | 'Check-out';

@Component({
  selector: 'cv-ecm',
  imports: [
    ApprovedCareInstructions,
    ModuleDesign,
    EcmNavigation,
    FormsModule,
    MatSelectModule,
    RouterLink,
    A11yModule,
    CvSelect,
    AccessRequired,
    VisitEvidence,
    EcmAttendanceMap,
    EcmLiveTimeline,
    NgTemplateOutlet,
  ],
  host: { class: 'module-page operations-page ecm-page' },
  templateUrl: './ecm.html',
  styleUrls: ['./ecm.css', './ecm-attendance-colours.css', './ecm-board-views.css'],
})
export class Ecm {
  protected readonly tv = inject(WallboardLauncher);
  protected readonly ops = inject(EcmOperations);
  protected get courses() {
    return this.api ? this.api.trainingOptions() : COURSES;
  }
  protected readonly riskFlags = RISK_FLAGS;
  protected readonly risk = signal('');
  protected readonly audio = signal('');
  protected change = { date: londonDate(), start: '', reason: '', accepted: false };
  protected override = { staffIds: [] as string[], reason: '', accepted: false };
  protected readonly service = inject(EcmService);
  protected readonly api = this.service.connected ? (this.service as unknown as EcmApi) : null;
  protected readonly store = inject(ManagementStore);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  protected readonly view = signal<EcmBoardView>(this.route.snapshot.data['ecmView'] ?? 'live');
  protected readonly viewText = computed(() => boardViews[this.view()]);
  protected readonly dashboardViews: { mode: EcmBoardView; label: string }[] = [
    { mode: 'live', label: 'All visits' },
    { mode: 'exceptions', label: 'Attendance exceptions' },
    { mode: 'double-up', label: 'Double-up & high risk' },
  ];
  protected readonly timelineMode = signal(this.view() === 'timeline');
  protected setDashboardView(mode: EcmBoardView): void {
    this.view.set(mode);
  }
  protected readonly now = signal(Date.now());
  protected readonly refreshed = signal(Date.now());
  protected readonly date = signal(this.initialDate());
  protected readonly exception = signal('');
  protected readonly escalation = signal('');
  protected readonly visitKind = signal('');
  protected readonly geo = signal('');
  protected readonly timeframe = signal('all');
  protected readonly band = signal<EcmBand>('all');
  protected readonly pageSize = 20;
  protected readonly page = linkedSignal(() => {
    this.date();
    this.search();
    this.client();
    this.staff();
    this.call();
    this.status();
    this.risk();
    this.exception();
    this.escalation();
    this.visitKind();
    this.geo();
    this.high();
    this.double();
    this.band();
    return 1;
  });
  protected readonly search = signal('');
  protected readonly client = signal('');
  protected readonly staff = signal('');
  protected readonly call = signal('');
  protected readonly status = signal('');
  protected readonly high = signal(false);
  protected readonly double = signal(false);
  protected readonly selected = signal('');
  protected readonly modal = signal('');
  protected readonly followUpTitle = signal('');
  private readonly loadedWorkPhone = signal('');
  protected readonly workPhone = computed(() =>
    this.api?.records.access.can('people', 'records', 'read') ? this.loadedWorkPhone() : '',
  );
  private contactRequest = 0;
  protected readonly error = signal('');
  protected readonly photo = signal('');
  protected readonly actions = ECM_ACTIONS;
  protected readonly monitoringStates = monitoringStates;
  protected readonly visitRowTone = visitRowTone;
  protected readonly locationStates = locationStates;
  protected readonly hasAttendanceCoordinates = hasAttendanceCoordinates;
  private readonly selectedLocation = signal<{ kind: AttendanceEvent; personId: string } | null>(
    null,
  );
  protected readonly statuses = Object.keys(monitoringStates) as MonitoringState[];
  protected readonly legend = [
    'early',
    'on-time',
    'slightly-late',
    'critically-late',
    'upcoming',
    'completed',
  ] as const satisfies readonly MonitoringState[];
  protected action = this.blankAction();
  protected attendance = {
    personId: '',
    at: '',
    kind: 'Check in' as 'Check in' | 'Check out',
    note: '',
  };
  protected readonly correctionReasons = [
    'Carer forgot to check in',
    'Carer forgot to check out',
    'No internet',
    'Poor mobile signal or network failure',
    'Phone battery died',
    'Laptop or computer battery died',
    'Device malfunction',
    'Application not responding',
    'GPS unavailable',
    'Emergency situation',
    'System outage',
    'Attendance verified by coordinator',
    'Other',
  ];
  protected correction = {
    personId: '',
    checkIn: '',
    checkOut: '',
    category: '',
    note: '',
    confirmed: false,
  };
  protected setCorrectionWorker(personId: string): void {
    const worker = this.visit()
      ? this.live(this.visit()!).workers.find((item) => item.personId === personId)
      : undefined;
    const ukTime = (value: string | null | undefined) =>
      value ? `${londonDate(new Date(value))}T${this.time(value)}` : '';
    this.correction = {
      personId,
      checkIn: ukTime(worker?.checkInAt),
      checkOut: ukTime(worker?.checkOutAt),
      category: '',
      note: '',
      confirmed: false,
    };
  }
  protected cover = { staffIds: [] as string[], reason: '' };
  protected settings = structuredClone(this.service.data());
  protected styleCall = '';
  protected newCall = '';
  protected addCall(): void {
    const name = this.newCall.trim();
    if (!name || this.settings.styles[name]) {
      this.error.set('Enter a new, unique call type name.');
      return;
    }
    this.settings.styles[name] = {
      background: '#eff6ff',
      color: '#1e40af',
      label: name,
      duration: 45,
      priority: 'Standard',
      skills: [],
      active: true,
    };
    this.styleCall = name;
    this.newCall = '';
    this.error.set('');
  }
  protected overrideConflicts(): string[] {
    const v = this.visit();
    return v ? this.service.rota.conflicts({ ...v, staffIds: this.override.staffIds }) : [];
  }
  protected styleNames(): string[] {
    return Object.keys(this.settings.styles).sort();
  }
  protected readonly all = computed(() =>
    this.service.rota.can('view')
      ? this.service.rota
          .data()
          .visits.filter(
            (v) => this.date() && onBoardDate(v, this.date()) && v.state === 'Published',
          )
          .map((v) => ({ v, monitoring: this.live(v) }))
      : [],
  );
  protected readonly calls = computed(() =>
    [
      ...new Set([
        ...Object.keys(this.service.data().styles),
        ...this.all().map((r) => r.v.callName),
      ]),
    ].sort(),
  );
  protected readonly staffOptions = computed(() => {
    const people = new Map<string, string>();
    for (const row of this.all())
      for (const worker of row.monitoring.workers)
        if (worker.personId) people.set(worker.personId, worker.name || this.name(worker.personId));
    return [...people]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  });
  private readonly escalationsByVisit = computed(() => {
    const result = new Map<string, EscalationStatus>();
    for (const entry of this.service.data().escalations) {
      const current = result.get(entry.visitId);
      if (current !== 'Raised')
        result.set(entry.visitId, entry.state === 'Resolved' ? 'Resolved' : 'Raised');
    }
    return result;
  });
  private readonly notesByVisit = computed(() => {
    const result = new Map<string, number>();
    for (const entry of this.service.data().records)
      result.set(entry.visitId, (result.get(entry.visitId) ?? 0) + 1);
    return result;
  });
  protected readonly relevant = computed(() =>
    this.all().filter((row) =>
      this.view() === 'exceptions'
        ? lateVisitStates.some((state) => visitHasState(row, state)) ||
          visitHasState(row, 'early') ||
          visitHasState(row, 'slightly-late') ||
          this.hasEscalation(row)
        : this.view() === 'double-up'
          ? row.v.carers > 1 || this.isHighRisk(row)
          : true,
    ),
  );
  protected readonly metrics = computed(() => {
    const rows = this.relevant();
    const metric = (key: EcmBand, title: string, icon: string, tone: string) => ({
      key,
      title,
      icon,
      tone,
      count: rows.filter((row) => this.matchesBand(row, key)).length,
    });
    if (this.view() === 'exceptions')
      return [
        metric('early', 'Early', 'schedule', 'pink'),
        metric('slightly-late', 'Slightly late', 'schedule', 'amber'),
        metric('late', 'Late or missing attendance', 'error', 'red'),
        metric('confirmed-missed', 'Confirmed missed', 'event_busy', 'red'),
        metric('escalated', 'Escalations raised', 'notification_important', 'purple'),
      ];
    if (this.view() === 'double-up')
      return [
        metric('critical', 'Critical', 'warning', 'red'),
        metric('incomplete', 'Incomplete double-up', 'group_off', 'amber'),
        metric('late-high-risk', 'Late high-risk', 'priority_high', 'red'),
        metric('early', 'Early', 'schedule', 'pink'),
      ];
    const cards = [
      metric('all', 'Expected visits', 'event_note', 'blue'),
      metric('progress', 'In progress', 'monitor_heart', 'green'),
      metric('early', 'Early', 'schedule', 'pink'),
      metric('slightly-late', 'Slightly late', 'schedule', 'amber'),
      metric('late', 'Late / missed', 'warning', 'red'),
      metric('completed', 'Completed', 'task_alt', 'teal'),
    ];
    if (this.view() === 'timeline') cards.splice(1, 0, cards.pop()!);
    return cards;
  });
  protected readonly rows = computed(() =>
    this.relevant()
      .filter((row) => {
        const { v, monitoring } = row;
        const search = this.search().trim().toLowerCase();
        return (
          this.matchesBand(row, this.band()) &&
          (!this.client() || v.clientId === this.client()) &&
          (!this.staff() || v.staffIds.includes(this.staff())) &&
          (!this.call() || v.callName === this.call()) &&
          (!this.status() || visitHasState(row, this.status() as MonitoringState)) &&
          (!this.high() || this.isHighRisk(row)) &&
          (!this.risk() || this.flags(v).includes(this.risk() as RiskFlag)) &&
          (!this.double() || v.carers > 1) &&
          (!this.exception() || this.matchesBand(row, this.exception() as EcmBand)) &&
          (!this.escalation() || this.escalationFor(row) === this.escalation()) &&
          (!this.visitKind() ||
            (this.visitKind() === 'double-up' ? v.carers > 1 : this.isHighRisk(row))) &&
          this.matchesLocation(row) &&
          (!search ||
            `${v.clientName} ${v.callName} ${v.address} ${monitoring.workers.map((worker) => worker.name).join(' ')}`
              .toLowerCase()
              .includes(search))
        );
      })
      .sort(
        (a, b) =>
          Number(monitoringNeedsAttention(b.monitoring)) -
            Number(monitoringNeedsAttention(a.monitoring)) ||
          monitoringStates[a.monitoring.state].rank - monitoringStates[b.monitoring.state].rank ||
          a.v.date.localeCompare(b.v.date) ||
          a.v.start.localeCompare(b.v.start) ||
          a.v.clientName.localeCompare(b.v.clientName),
      ),
  );
  protected readonly pageCount = computed(() =>
    Math.max(1, Math.ceil(this.rows().length / this.pageSize)),
  );
  protected readonly currentPage = computed(() => Math.min(this.page(), this.pageCount()));
  protected readonly pageRows = computed(() => {
    const offset = (this.currentPage() - 1) * this.pageSize;
    return this.rows().slice(offset, offset + this.pageSize);
  });
  private initialDate(): string {
    const date = this.route.snapshot.queryParamMap?.get('date');
    const timestamp = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(date) : NaN;
    return date &&
      Number.isFinite(timestamp) &&
      new Date(timestamp).toISOString().slice(0, 10) === date
      ? date
      : londonDate();
  }
  protected escalationFor(row: EcmBoardRow): EscalationStatus | null {
    if (row.v.exceptionSummary) return row.v.exceptionSummary.escalationStatus;
    return this.service.rota.can('manage')
      ? (this.escalationsByVisit().get(row.v.id) ?? 'Not raised')
      : null;
  }
  private hasEscalation(row: EcmBoardRow): boolean {
    const status = this.escalationFor(row);
    return status === 'Raised' || status === 'Resolved';
  }
  protected noteCount(row: EcmBoardRow): number {
    return row.v.exceptionSummary?.noteCount ?? this.notesByVisit().get(row.v.id) ?? 0;
  }
  protected isHighRisk({ v }: EcmBoardRow): boolean {
    return v.priority === 'High' || this.flags(v).includes('Critical / welfare-sensitive');
  }
  private matchesBand(row: EcmBoardRow, band: EcmBand): boolean {
    const isLate = () => lateVisitStates.some((state) => visitHasState(row, state));
    switch (band) {
      case 'all':
        return true;
      case 'progress':
        return monitoringInProgress(row.monitoring);
      case 'late':
        return (
          isLate() && (this.view() !== 'exceptions' || !visitHasState(row, 'confirmed-missed'))
        );
      case 'critical':
        return (
          isLate() ||
          row.monitoring.state === 'unallocated' ||
          (this.isHighRisk(row) && row.monitoring.concerns.length > 0)
        );
      case 'incomplete':
        return (
          row.v.carers > 1 &&
          row.monitoring.workers.some((worker) => !worker.checkInAt) &&
          (row.monitoring.state !== 'upcoming' ||
            row.monitoring.workers.some((worker) => !!worker.checkInAt))
        );
      case 'late-high-risk':
        return this.isHighRisk(row) && (isLate() || visitHasState(row, 'slightly-late'));
      case 'escalated':
        return this.hasEscalation(row);
      default:
        return visitHasState(row, band);
    }
  }
  private matchesLocation(row: EcmBoardRow): boolean {
    if (!this.geo()) return true;
    const evidence = recordedLocations(row);
    switch (this.geo()) {
      case 'verified':
        return evidence.length > 0 && evidence.every((entry) => entry?.state === 'verified');
      case 'outside':
        return evidence.some((entry) => entry?.state === 'outside-permitted-distance');
      case 'missing':
        return evidence.some(
          (entry) => !entry || entry.state === 'missing' || entry.state === 'unverified',
        );
      default:
        return true;
    }
  }
  protected arrivalDifference(row: EcmBoardRow): string {
    if (row.v.carers < 2) return 'Not required';
    const times = row.monitoring.workers.slice(0, 2).map((worker) => worker.checkInAt);
    if (times.length < 2 || !times.every(Boolean))
      return times.some(Boolean) ? 'Waiting for second check-in' : 'Awaiting check-ins';
    const difference = Math.floor(Math.abs(Date.parse(times[0]!) - Date.parse(times[1]!)) / 60000);
    return difference === 0 ? 'Same minute' : `${difference} min apart`;
  }
  protected readonly visit = computed(() =>
    this.service.rota.can('view')
      ? this.service.rota
          .data()
          .visits.find((v) => v.id === this.selected() && v.state === 'Published')
      : undefined,
  );
  protected readonly locationEvidence = computed(() => {
    const selection = this.selectedLocation();
    const visit = this.visit();
    if (!selection || !visit) return null;
    const worker = this.live(visit).workers.find(({ personId }) => personId === selection.personId);
    const location =
      (selection.kind === 'Check-in' ? worker?.checkInLocation : worker?.checkOutLocation) ?? null;
    return this.hasAttendanceCoordinates(location)
      ? { location, kind: selection.kind, worker: worker?.name || this.name(selection.personId) }
      : null;
  });
  protected readonly records = computed(() =>
    this.service
      .data()
      .records.filter((r) => r.visitId === this.selected())
      .slice()
      .reverse(),
  );
  protected readonly evidenceRows = computed(() =>
    this.service
      .data()
      .evidence.filter((r) => r.visitId === this.selected())
      .slice()
      .reverse(),
  );
  constructor() {
    this.api?.connect(this.date());
    const authorization = computed(() =>
      this.api ? `${this.api.scope()}:${this.api.can('view')}` : null,
    );
    effect(() => {
      if (!authorization()) return;
      untracked(() => {
        this.close();
        this.selected.set('');
        this.action = this.blankAction();
        this.change = { date: this.date(), start: '', reason: '', accepted: false };
        this.override = { staffIds: [], reason: '', accepted: false };
        this.cover = { staffIds: [], reason: '' };
        this.settings = structuredClone(this.service.data());
        this.clear();
      });
    });
    effect(() => {
      if (this.api) this.api.selectDate(this.date());
    });
    effect(() => {
      this.service.data();
      this.service.rota.data();
      this.refreshed.set(this.api ? Date.parse(this.api.loadedAt()) || 0 : Date.now());
    });
    const booking = this.route.snapshot.queryParamMap?.get('booking');
    const worker = this.route.snapshot.queryParamMap?.get('worker');
    if (this.api && booking && worker) {
      // Resolve once against the authorised board. Polls must never reopen an editor.
      let pending = true;
      effect(() => {
        if (!pending || !this.api?.loadedAt()) return;
        pending = false;
        if (!this.api.can('manage') || !this.api.can('approve') || this.modal()) return;
        const visit = this.service.rota
          .data()
          .visits.find(
            (v) =>
              v.id === booking &&
              v.date === this.date() &&
              v.state === 'Published' &&
              v.staffIds.includes(worker),
          );
        if (visit) untracked(() => this.openVisit(visit));
      });
    }
    const timer = setInterval(() => {
      const previousDay = londonDate(new Date(this.now()));
      const day = londonDate();
      if (day !== previousDay && this.date() === previousDay) this.date.set(day);
      this.now.set(Date.now());
      if (!this.api && Date.now() - this.refreshed() >= 180000) this.refresh();
    }, 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
  protected refresh(): void {
    if (this.api) {
      void this.api.load(this.date());
      return;
    }
    this.now.set(Date.now());
    this.refreshed.set(Date.now());
  }
  protected dateLabel(value: string): string {
    return value
      ? new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Europe/London',
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }).format(new Date(value + 'T12:00:00Z'))
      : 'Choose a date';
  }
  protected metricView(band: EcmBand): void {
    this.band.set(this.band() === band ? 'all' : band);
  }
  protected name(id: string): string {
    return (
      this.store.data().people.find((p) => p.id === id)?.name ??
      (this.api ? 'Staff details unavailable' : 'Former staff member')
    );
  }
  protected live(v: MonitoredVisit) {
    return v.monitoring?.workers.length
      ? v.monitoring
      : visitMonitoring(v, this.now(), this.service.data(), (id) => this.name(id));
  }
  protected readonly arrivalLabel = arrivalOffsetLabel;
  protected signedArrival(offset: number | null): string {
    return offset === null ? '—' : `${offset > 0 ? '+' : ''}${offset} min`;
  }
  protected canFollowUp(): boolean {
    return this.service.rota.can('manage') && (!this.api || this.api.can('attendance'));
  }
  protected readonly canOpenEvidence = computed(() => {
    const records = this.api?.records;
    return (
      !!records?.allowed() &&
      records.access.can('care', 'ecm', 'read') &&
      records.access.can('care', 'ecm', 'edit') &&
      records.access.can('care', 'rostering', 'read')
    );
  });
  protected openRowFollowUp(
    v: RotaVisit,
    intent: 'call' | 'notify' | 'follow-up',
    worker = '',
    personId = '',
  ) {
    if (!this.canFollowUp()) return;
    this.selected.set(v.id);
    this.open('Record follow-up');
    if (intent === 'call') {
      this.followUpTitle.set('Call staff');
      this.action.action = 'Contact carer';
      this.action.contact = worker;
      this.action.contactAt = `${londonDate()}T${this.time(String(Date.now()))}`;
      if (personId) void this.loadWorkContact(v.id, personId);
    } else if (intent === 'notify') {
      this.followUpTitle.set('Notify office');
      this.action.action = 'Record delay notification';
      this.action.queueMessage = true;
      this.action.recipient = '';
    } else {
      this.followUpTitle.set('Create follow-up');
    }
  }
  private async loadWorkContact(visit: string, personId: string): Promise<void> {
    const api = this.api;
    if (!api?.records.access.can('people', 'records', 'read') || !this.canOpenEvidence()) return;
    const company = api.records.companyId();
    if (!company) return;
    const scope = api.scope();
    const request = ++this.contactRequest;
    const params = new URLSearchParams({ visit });
    try {
      const report = await this.auth.api<AttendanceReport>(
        `/companies/${company}/ecm/attendance-history?${params}`,
      );
      if (
        request !== this.contactRequest ||
        scope !== api.scope() ||
        company !== report.company_id ||
        !this.canOpenEvidence() ||
        !api.records.access.can('people', 'records', 'read')
      )
        return;
      const contact = report.visits.find((row) => row.id === visit)?.staffContacts?.[personId];
      if (contact && /^\+?[\d ()-]+$/.test(contact) && /\d/.test(contact)) {
        this.loadedWorkPhone.set('tel:' + contact.replace(/[^+\d]/g, ''));
      }
    } catch {
      // A worker can still be contacted through a verified company directory.
    }
  }
  protected locationLabel(location: AttendanceLocation | null): string {
    return location ? this.locationStates[location.state] : 'GPS unavailable';
  }
  protected showLocation(v: RotaVisit, personId: string | null, kind: AttendanceEvent): void {
    if (!personId) return;
    this.selected.set(v.id);
    this.selectedLocation.set({ kind, personId });
    this.open('Attendance location');
  }
  protected followUpActions(v: MonitoredVisit | undefined) {
    const actions = this.actions.filter(
      (action) => !['Confirm missed visit', 'Reopen missed visit'].includes(action),
    );
    if (!this.api?.can('attendance') || !this.api.can('manage') || !v?.monitoring) return actions;
    if (v.monitoring.state === 'confirmed-missed') {
      return this.actions.filter(
        (action) => actions.includes(action) || action === 'Reopen missed visit',
      );
    }
    return Date.parse(v.endsAt ?? '') <= this.now() && !v.attendance.length
      ? this.actions.filter(
          (action) => actions.includes(action) || action === 'Confirm missed visit',
        )
      : actions;
  }
  protected readonly visitAttendance = visitAttendance;
  protected time(value: string, seconds = false): string {
    return value
      ? new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Europe/London',
          hour: '2-digit',
          minute: '2-digit',
          second: seconds ? '2-digit' : undefined,
          hourCycle: 'h23',
        }).format(new Date(/^\d+$/.test(value) ? Number(value) : value))
      : '—';
  }
  protected stamp(value: string): string {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value));
  }
  protected style(name: string) {
    return (
      this.service.data().styles[name] ?? { background: '#eff6ff', color: '#1e40af', label: name }
    );
  }
  protected clear(): void {
    this.search.set('');
    this.client.set('');
    this.staff.set('');
    this.call.set('');
    this.status.set('');
    this.high.set(false);
    this.risk.set('');
    this.double.set(false);
    this.exception.set('');
    this.escalation.set('');
    this.visitKind.set('');
    this.geo.set('');
    this.timeframe.set('all');
    this.band.set('all');
  }
  private blankAction() {
    return {
      action: 'Manager note' as EcmAction,
      note: '',
      contact: '',
      contactAt: '',
      outcome: '',
      eta: '',
      accepted: false,
      concern: false,
      followUp: '',
      queueMessage: false,
      channel: 'In-app' as 'In-app' | 'SMS' | 'Email',
      recipient: '',
      ownerId: '',
    };
  }
  protected openVisit(v: RotaVisit): void {
    this.selected.set(v.id);
    this.open('Visit details');
  }
  protected open(kind: string): void {
    this.api?.beginEdit(kind, this.selected());
    this.contactRequest++;
    this.loadedWorkPhone.set('');
    this.error.set('');
    this.photo.set('');
    this.audio.set('');
    if (kind === 'Reschedule visit')
      this.change = {
        date: this.visit()?.date ?? londonDate(),
        start: this.visit()?.start ?? '',
        reason: '',
        accepted: false,
      };
    if (kind === 'Manual override')
      this.override = {
        staffIds: [...(this.visit()?.staffIds ?? [])],
        reason: '',
        accepted: false,
      };
    if (kind === 'Record follow-up') {
      this.action = this.blankAction();
      this.action.ownerId = this.store.data().members.find((m) => m.status === 'Active')?.id ?? '';
    }
    if (kind === 'Reallocate visit')
      this.cover = { staffIds: [...(this.visit()?.staffIds ?? [])], reason: '' };
    if (kind === 'Correct attendance') {
      const visit = this.visit();
      const query = this.route.snapshot.queryParamMap;
      const worker = query?.get('worker');
      this.setCorrectionWorker(
        visit && visit.id === query?.get('booking') && worker && visit.staffIds.includes(worker)
          ? worker
          : (visit?.staffIds[0] ?? ''),
      );
    }
    if (kind === 'Record attendance')
      this.attendance = {
        personId: this.visit()?.staffIds[0] ?? '',
        at: `${londonDate()}T${this.time(new Date().toISOString())}`,
        kind: 'Check in',
        note: '',
      };
    if (kind === 'Board settings') {
      this.settings = structuredClone(this.service.data());
      this.settings.earlyMinutes ??= 5;
      this.settings.permittedDistanceMetres ??= 100;
      this.settings.styles = { ...emptyEcm().styles, ...this.settings.styles };
      for (const s of Object.values(this.settings.styles)) {
        s.duration ??= 45;
        s.priority ??= 'Standard';
        s.skills ??= [];
        s.active ??= true;
      }
      this.styleCall = this.calls()[0] ?? '';
      this.selectStyle();
    }
    this.followUpTitle.set('');
    this.modal.set(kind);
    setTimeout(() => document.getElementById('ecm-dialog-title')?.focus(), 0);
  }
  protected close(): void {
    this.api?.endEdit();
    this.contactRequest++;
    this.loadedWorkPhone.set('');
    this.modal.set('');
    this.followUpTitle.set('');
    this.audio.set('');
    this.photo.set('');
    this.error.set('');
    this.selectedLocation.set(null);
  }
  protected resetColours(): void {
    const s = this.settings.styles[this.styleCall];
    const defaults = emptyEcm().styles[this.styleCall] ?? {
      background: '#eff6ff',
      color: '#1e40af',
    };
    if (s) {
      s.background = defaults.background;
      s.color = defaults.color;
    }
  }
  protected selectStyle(): void {
    if (this.styleCall && !this.settings.styles[this.styleCall])
      this.settings.styles[this.styleCall] = { ...this.style(this.styleCall) };
  }
  protected save(): void {
    let result: string | null | Promise<string | null> = 'Choose a valid action.';
    if (this.modal() === 'Reschedule visit')
      result = this.ops.reschedule(
        this.selected(),
        this.change.date,
        this.change.start,
        this.change.reason,
        this.change.accepted,
      );
    if (this.modal() === 'Manual override')
      result = this.ops.override(
        this.selected(),
        this.override.staffIds,
        this.override.reason,
        this.override.accepted,
      );
    if (this.modal() === 'Record follow-up')
      result = this.service.record(this.selected(), this.action);
    if (this.modal() === 'Board settings') result = this.service.settings(this.settings);
    if (this.modal() === 'Reallocate visit')
      result = this.service.rota.allocate(
        this.selected(),
        this.cover.staffIds,
        'Temporary',
        this.cover.reason,
      );
    if (this.modal() === 'Correct attendance' && this.api) {
      const { checkIn, checkOut, ...details } = this.correction;
      const [inDate, inTime] = checkIn.split('T');
      const [outDate, outTime] = checkOut.split('T');
      const start = londonInstant(inDate, inTime ?? '');
      const end = londonInstant(outDate, outTime ?? '');
      result =
        start &&
        end &&
        details.personId &&
        details.category &&
        details.note.trim() &&
        details.confirmed
          ? this.api.correctAttendance(this.selected(), {
              ...details,
              checkIn: start,
              checkOut: end,
            })
          : 'Enter both UK times, a reason and verification note, then confirm the correction.';
    }
    if (this.modal() === 'Record attendance') {
      const [date, time] = this.attendance.at.split('T');
      const at = londonInstant(date, time ?? '');
      result = at
        ? this.service.attendance(
            this.selected(),
            this.attendance.personId,
            at,
            this.attendance.kind,
            this.attendance.note,
          )
        : 'Enter an unambiguous actual UK time.';
    }
    this.finish(result, () => {
      this.close();
      if (!this.api) this.refresh();
      this.toast.success('ECM record saved.');
    });
  }
  private finish(result: string | null | Promise<string | null>, success: () => void) {
    const apply = (error: string | null) => {
      this.error.set(error || '');
      if (!error) success();
    };
    if (result instanceof Promise)
      void result
        .then(apply)
        .catch((error) =>
          this.error.set(error instanceof Error ? error.message : 'The monitoring request failed.'),
        );
    else apply(result);
  }
  protected flags(v: RotaVisit): RiskFlag[] {
    return (
      this.service.rota.data().clients.find((c) => c.id === v.clientId)?.riskFlags ??
      v.riskFlags ??
      []
    );
  }
  protected viewAudio(e: EcmEvidence): void {
    const error = this.service.viewAudio(e.id);
    this.finish(error, () => this.audio.set(e.audio ?? ''));
  }
  protected savedEvidence(): void {
    this.close();
    this.refresh();
    this.toast.success('Care evidence saved.');
  }
  protected recipient(): void {
    if (this.followUpTitle() === 'Notify office') {
      this.action.recipient = '';
      return;
    }
    const v = this.visit();
    const c = this.service.rota.data().clients.find((c) => c.id === v?.clientId);
    this.action.recipient =
      this.action.channel === 'Email'
        ? (c?.representative?.email ?? '')
        : this.action.channel === 'SMS'
          ? (c?.representative?.phone ?? '')
          : this.api
            ? this.api.members().find((m) => m.personId === v?.staffIds[0])?.id || ''
            : this.name(v?.staffIds[0] ?? '');
  }
  protected review(id: string): void {
    const result = this.service.reviewEvidence(id);
    this.finish(result, () => this.toast.success('Evidence reviewed.'));
  }
  protected viewPhoto(e: EcmEvidence): void {
    const result = this.service.viewPhoto(e.id);
    this.finish(result, () => this.photo.set(e.photo));
  }
  protected exportReport(): void {
    if (this.api || !this.service.rota.can('export')) return;
    const escape = (s: string) =>
      '"' + (/^[=+\-@\t\r]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"';
    const rows = [
      [
        'Date (UK)',
        'Service user',
        'Call',
        'Scheduled start',
        'Status',
        'Delay (minutes)',
        'Carers',
        'Priority',
        'Latest follow-up',
      ],
      ...this.rows()
        .filter((r) => monitoringNeedsAttention(r.monitoring))
        .map(({ v, monitoring }) => [
          v.date,
          v.clientName,
          v.callName,
          v.start,
          monitoringStates[monitoring.state].label,
          String(
            Math.max(0, ...monitoring.workers.map((worker) => worker.arrivalOffsetMinutes ?? 0)),
          ),
          v.staffIds.map((id) => this.name(id)).join('; '),
          v.priority,
          this.service
            .data()
            .records.filter((r) => r.visitId === v.id)
            .at(-1)?.note ?? '',
        ]),
    ];
    this.store.download(
      `ecm-exceptions-${this.date()}.csv`,
      rows.map((r) => r.map(escape).join(',')).join('\r\n'),
      'text/csv',
    );
  }
}
