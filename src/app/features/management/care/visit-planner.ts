import { ServiceUserState } from '../shared/service-user-state';
import { ProfileVisits } from './profile-visits';
import { ViewChild } from '@angular/core';
import { downloadWorkbook } from './workbook';
import {
  HostListener,
  Component,
  DestroyRef,
  ViewContainerRef,
  computed,
  effect,
  untracked,
  inject,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { A11yModule } from '@angular/cdk/a11y';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { CvSelect } from '../../../shared/ui/select';
import { ModuleDesign } from '../shared/module-design';
import { RosterApi } from '../rota/roster-api.service';
import {
  canStopRecurringPackage,
  openPackageLifecycle,
  PackageLifecycleDialog,
} from '../rota/package-lifecycle-dialog';
import type { RosterCandidate, RosterOneOffWrite, RosterRouteLeg } from '../rota/roster.generated';
import { postcodeDistrict, postcodeDistrictOptions } from '../rota/postcode-districts';
import {
  RotaVisit,
  addDays,
  londonDate,
  minutes,
  validTime,
  visitWindow,
  completedVisit,
  visitAttendance,
} from '../rota/rota.models';
import { callIconSrc } from '../rota/call-icons';
import { liveVisit, emptyEcm } from '../ecm/ecm.models';
import { csv, validDate, weekDates } from './care.models';
@Component({
  selector: 'cv-visit-planner',
  providers: [RosterApi],
  imports: [
    ServiceUserState,
    ModuleDesign,
    ProfileVisits,
    DatePipe,
    FormsModule,
    RouterLink,
    A11yModule,
    MatSelectModule,
    MatMenuModule,
    MatDialogModule,
    CvSelect,
  ],
  host: { class: 'module-page operations-page' },
  templateUrl: './visit-planner.html',
  styleUrls: [
    './care-shared.css',
    './care-controls.css',
    './visit-planner.css',
    './visit-allocation.css',
    './roster-reference.css',
    './roster-calendar.css',
    './roster-register.css',
    './visit-details-drawer.css',
    '../rota/package-stop-button.css',
  ],
})
export class VisitPlanner {
  @ViewChild(ProfileVisits) private profileVisits?: ProfileVisits;
  protected readonly now = signal(Date.now());
  protected readonly preparing = signal(false);
  protected readonly bulkPreview = signal(false);
  protected readonly confirmingSuggestions = signal(false);
  protected suggestionScope: {
    ids: string[];
    from: string;
    to: string;
    staffIds: string[] | null;
    workspace: string;
  } | null = null;
  private suggestionGeneration = 0;
  private editorGeneration = 0;
  private pendingPlan: { scope: string; client: string; createCall: boolean } | null = null;
  constructor() {
    effect(() => {
      const scope = this.service.scope();
      const id = this.clientId();
      const readable = this.service.readable();
      untracked(() => {
        if (this.pendingPlan && (this.pendingPlan.scope !== scope || !readable))
          this.pendingPlan = null;
        this.suggestionGeneration++;
        this.editorGeneration++;
        this.preparing.set(false);
        this.suggestionScope = null;
        this.confirmingSuggestions.set(false);
        this.plans = [];
        this.unfilled = [];
        this.explanations = {};
        this.lifecycleDialog?.close();
        this.modal.set('');
        this.draft = null;
        this.selected.set([]);
        if (id && readable) void this.service.records.detail(id);
      });
    });
    effect(() => {
      this.service.scope();
      const id = this.clientId();
      const start = this.start();
      const end =
        this.monthCalendar() && !this.overviewView ? this.monthDays().at(-1)! : this.end();
      const filters = this.overviewView
        ? {
            client: this.clientFilter(),
            staff: this.staffFilter(),
            carers: this.carersFilter().toString(),
            location: this.locationFilter(),
            postcodes: this.postcodeFilter().join(','),
            skill: this.skillFilter(),
            gender: this.genderFilter(),
            driver: this.driverFilter(),
            availability: String(!!this.availabilityFilter()),
            show_unallocated: String(this.showUnallocated()),
            allocation: this.allocationFilter(),
            call: this.callFilter(),
            search: this.query().trim(),
            ...this.trainingFilters(),
          }
        : undefined;
      const schedulePostcodes = this.overviewView ? '' : this.postcodeFilter().join(',');
      if (this.overviewView) this.now();
      if (!id)
        untracked(() => {
          if (this.service.can('view'))
            void this.loadPeriod(start, end, filters, schedulePostcodes);
        });
    });
    const timer = setInterval(() => this.now.set(Date.now()), 60000);
    this.destroyRef.onDestroy(() => {
      clearInterval(timer);
      this.lifecycleDialog?.close();
    });
  }
  private async openLinkedVisit(id: string): Promise<void> {
    const scope = this.service.scope();
    const generation = ++this.editorGeneration;
    try {
      const row = await this.service.detailVisit(id);
      if (scope !== this.service.scope() || generation !== this.editorGeneration) return;
      if (this.clientId() && row.clientId !== this.clientId())
        throw Error('This visit belongs to another service user.');
      this.anchor.set(row.date);
      await this.edit(row);
      await this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { visit: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'This visit is unavailable.');
    }
  }
  private async loadPeriod(
    start: string,
    end: string,
    filters?: Record<string, string>,
    postcodes = '',
  ): Promise<void> {
    if (filters) for (const key of Object.keys(filters)) if (!filters[key]) delete filters[key];
    if (
      !(await this.service.load(
        start,
        end,
        '',
        false,
        filters,
        false,
        postcodes,
        !this.overviewView,
      ))
    )
      return;
    const visible = this.bulkEligibleIds();
    this.selected.update((ids) => ids.filter((id) => visible.has(id)));
    const id = this.route.snapshot.queryParamMap.get('visit');
    if (id && !this.modal()) {
      const row = this.service.data().visits.find((v) => v.id === id);
      if (row) await this.edit(row);
    }
    this.openPendingPlan();
  }
  private openPendingPlan(): void {
    const pending = this.pendingPlan;
    if (!pending) return;
    if (
      pending.scope !== this.service.scope() ||
      !this.service.can('create') ||
      pending.client !== (this.clientId() || this.clientFilter())
    ) {
      this.pendingPlan = null;
      return;
    }
    if (!this.service.raw() || this.service.loading() || this.modal()) return;
    this.pendingPlan = null;
    if (pending.createCall) {
      this.createCall();
      return;
    }
    this.create();
    this.plan.clientId = pending.client;
  }
  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      if (this.modal()) return;
      if (params.get('client')) {
        this.clientFilter.set(params.get('client')!);
        this.filterDraft.client = params.get('client')!;
      }
      if (params.get('staff')) {
        this.staffFilter.set(params.get('staff')!);
        this.filterDraft.staff = params.get('staff')!;
        if (!this.overviewView) this.view.set('Staff');
      }
      if (params.get('allocation') === 'Unallocated') {
        this.allocationFilter.set('Needs cover');
        this.view.set('List');
      }
      if (validDate(params.get('from') ?? '')) this.anchor.set(params.get('from')!);
      const createCall = params.get('addVisit') === 'true';
      const plan = params.get('plan') === 'true';
      if ((plan || createCall) && this.service.can('create')) {
        this.pendingPlan = {
          scope: this.service.scope(),
          client: this.clientId() || params.get('client') || '',
          createCall,
        };
        queueMicrotask(() => this.openPendingPlan());
      }
      if (params.get('visit')) {
        void this.openLinkedVisit(params.get('visit')!);
        const visit = this.service.data().visits.find((v) => v.id === params.get('visit'));
        if (visit) {
          this.anchor.set(visit.date);
          this.edit(visit);
        }
      }
      if (plan || createCall) {
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { plan: null, addVisit: null, visit: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      }
    });
  }
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogs = inject(MatDialog);
  private readonly viewContainer = inject(ViewContainerRef);
  private lifecycleDialog?: MatDialogRef<PackageLifecycleDialog, boolean>;
  protected readonly lifecycleOpen = signal(false);
  protected readonly service = inject(RosterApi);
  protected readonly store = this.service.store;
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  protected readonly overviewView = this.route.snapshot.data['visitsOverview'] === true;
  protected readonly workspaceView = this.route.snapshot.data['visitsWorkspace'] === true;
  protected readonly clientId = computed(() => this.params().get('id') ?? '');
  protected readonly client = computed(() =>
    this.service.records.selected()?.id === this.clientId()
      ? this.service.records.selected()!
      : this.service.data().clients.find((c) => c.id === this.clientId()),
  );
  protected readonly today = londonDate();
  protected readonly anchor = signal(this.today);
  protected visitById(id: string): RotaVisit | undefined {
    return this.service.data().visits.find((visit) => visit.id === id);
  }
  protected readonly view = signal('List');
  protected readonly scheduleLength = signal<'Day' | 'Week' | 'Month'>('Week');
  protected readonly monthPeriod = computed(() =>
    this.overviewView ? this.view() === 'Month' : this.scheduleLength() === 'Month',
  );
  protected readonly monthCalendar = computed(
    () => this.monthPeriod() && (this.overviewView || this.view() === 'Calendar'),
  );
  protected readonly timelineView = computed(
    () =>
      this.view() === 'Timeline' || (this.view() === 'Calendar' && this.scheduleLength() === 'Day'),
  );
  protected readonly clientCalendar = computed(
    () => this.view() === 'Service user' || this.view() === 'Calendar',
  );
  protected readonly registerViews = [
    { value: 'Calendar', label: 'Calendar View', icon: 'calendar_month' },
    { value: 'List', label: 'List View', icon: 'format_list_bulleted' },
    { value: 'Staff', label: 'Staff View', icon: 'groups' },
  ];
  protected readonly registerCoverOptions = [
    { value: 'All', label: 'All visits', icon: '', tone: 'blue' },
    { value: 'Allocated', label: 'Allocated', icon: 'check_circle', tone: 'green' },
    { value: 'Needs cover', label: 'Unallocated', icon: 'warning', tone: 'red' },
  ];
  protected readonly registerStatuses = [
    'Allocated',
    'Unallocated',
    'Partially allocated',
    'Upcoming',
    'Late / at risk',
    'Completed',
    'Cancelled',
  ];
  protected readonly registerLegend = [
    { tone: 'green', label: 'Allocated (on time)' },
    { tone: 'amber', label: 'Late / at risk' },
    { tone: 'red', label: 'Unallocated (needs allocation)' },
    { tone: 'blue', label: 'Upcoming' },
    { tone: 'purple', label: 'Completed' },
  ];
  protected readonly registerStatus = signal('All');
  protected readonly onlyDoubleUps = signal(false);
  protected readonly ascendingDates = signal(true);
  protected readonly singleDay = computed(
    () => this.view() === 'Timeline' || this.scheduleLength() === 'Day',
  );
  protected readonly query = signal('');
  protected readonly clientFilter = signal('');
  protected readonly staffFilter = signal('');
  protected readonly carersFilter = signal<number | ''>('');
  protected readonly locationFilter = signal('');
  protected readonly skillFilter = signal('');
  protected readonly genderFilter = signal('');
  protected readonly driverFilter = signal('');
  protected readonly allocationFilter = signal('All');
  protected readonly showUnallocated = signal(true);
  protected readonly callFilter = signal('');
  protected readonly allocationOptions = [
    { value: 'All', label: 'All Calls' },
    { value: 'Unstaffed', label: 'Unallocated' },
    { value: 'Partial', label: 'Partially Allocated' },
    { value: 'Allocated', label: 'Fully Allocated' },
    { value: 'Needs cover', label: 'Needs Cover' },
  ];
  protected readonly callNames = computed(() =>
    [...new Set(this.service.data().visits.map((visit) => visit.callName))].sort(),
  );
  protected coverLabel(visit: RotaVisit): string {
    if (visit.state === 'Cancelled') return '—';
    if (!visit.staffIds.length) return 'Unallocated';
    if (!visit.requirementsRecorded) return 'Requirements not recorded';
    return visit.staffIds.length < visit.carers ? 'Partially allocated' : 'Fully allocated';
  }
  protected staffingCount(visit: RotaVisit): string {
    return visit.requirementsRecorded ? `${visit.staffIds.length}/${visit.carers}` : '—';
  }
  private readonly clientReferences = computed(
    () => new Map(this.service.data().clients.map((client) => [client.id, client.reference])),
  );
  protected clientReference(id: string): string {
    return this.clientReferences().get(id) ?? '';
  }
  private readonly timelineAppointments = computed(() => {
    const day = this.anchor();
    const previous = addDays(day, -1);
    return this.visits().flatMap((visit) => {
      if (visit.date === day) {
        const start = minutes(visit.start);
        return [{ visit, start, finish: Math.min(1440, start + this.duration(visit)) }];
      }
      if (visit.date === previous && visit.end < visit.start && visit.end !== '00:00') {
        return [{ visit, start: 0, finish: minutes(visit.end) }];
      }
      return [];
    });
  });
  private readonly timelineBounds = computed(() => {
    const visits = this.timelineAppointments();
    if (!visits.length) return [0, 1440];
    const first = Math.floor(Math.min(...visits.map((visit) => visit.start)) / 180) * 180;
    const last = Math.ceil(Math.max(...visits.map((visit) => visit.finish)) / 180) * 180;
    return [first, last];
  });
  protected readonly timelineHours = computed(() => {
    const [first, last] = this.timelineBounds();
    return Array.from(
      { length: (last - first) / 180 },
      (_, index) => String(first / 60 + index * 3).padStart(2, '0') + ':00',
    );
  });
  protected readonly timelineGroups = computed(() => {
    const groups = new Map<
      string,
      {
        id: string;
        name: string;
        lanes: number[];
        cards: { visit: RotaVisit; start: number; length: number; left: number; lane: number }[];
      }
    >();
    const [first, last] = this.timelineBounds();
    const percent = (last - first) / 100;
    const cardMinutes = (last - first) / 6;
    for (const { visit, start, finish } of this.timelineAppointments()) {
      const left = Math.min(start, last - cardMinutes);
      const right = Math.max(finish, left + cardMinutes);
      const group = groups.get(visit.clientId) ?? {
        id: visit.clientId,
        name: visit.clientName,
        lanes: [],
        cards: [],
      };
      let lane = group.lanes.findIndex((end) => end <= left);
      if (lane === -1) lane = group.lanes.length;
      group.lanes[lane] = right;
      group.cards.push({
        visit,
        start: (start - first) / percent,
        length: (finish - start) / percent,
        left: (left - first) / percent,
        lane,
      });
      groups.set(visit.clientId, group);
    }
    return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
  });
  protected allocationAction(visit: RotaVisit): string {
    if (!this.service.can('edit') || !this.canReviewCover(visit)) return 'View';
    if (!visit.staffIds.length) return 'Allocate';
    return visit.staffIds.length < visit.carers ? 'Add carer' : 'Change carer';
  }

  protected readonly referenceCareTypes = [
    { name: 'Personal care', background: '#cce8fc', color: '#208ed1' },
    { name: 'Medication', background: '#d1f2df', color: '#21a876' },
    { name: 'Domestic', background: '#fff0c8', color: '#e4a724' },
    { name: 'Social', background: '#e7d8fa', color: '#8e68d1' },
    { name: 'Other', background: '#e6edf2', color: '#8c9daa' },
  ];
  protected readonly locations = computed(() =>
    [
      ...new Set(
        this.service
          .data()
          .visits.flatMap((visit) => [visit.location ?? '', visit.address])
          .filter(Boolean),
      ),
    ].sort(),
  );
  protected careColour(visit: RotaVisit): string {
    return (
      this.referenceCareTypes.find((type) =>
        visit.callName.toLowerCase().includes(type.name.toLowerCase()),
      )?.color ?? '#208ed1'
    );
  }
  protected readonly moreFilters = signal(false);
  protected readonly trainingFilters = signal<Record<string, string>>({});
  protected readonly availabilityFilter = signal('');
  protected readonly postcodeFilter = signal<string[]>([]);
  protected readonly districts = computed(() =>
    postcodeDistrictOptions(this.service.data().clients.map((client) => client.postcode)),
  );
  private readonly clientDistricts = computed(
    () =>
      new Map(
        this.service.data().clients.map((client) => [client.id, postcodeDistrict(client.postcode)]),
      ),
  );
  protected filterDraft = {
    staff: '',
    carers: '' as number | '',
    client: '',
    location: '',
    postcodes: [] as string[],
    skill: '',
    gender: '',
    driver: '',
    medication: '',
    handling: '',
    dementia: '',
    challenging: '',
    availability: '',
  };
  protected readonly specialistFilters = [
    { key: 'handling', label: 'Moving & Handling' },
    { key: 'dementia', label: 'Dementia Experience' },
    { key: 'challenging', label: 'Challenging Behaviour' },
  ] as const;
  protected applyFilters(): void {
    const filter = this.filterDraft;
    this.staffFilter.set(filter.staff);
    this.carersFilter.set(filter.carers);
    this.clientFilter.set(filter.client);
    this.locationFilter.set(filter.location);
    this.postcodeFilter.set(filter.postcodes);
    this.skillFilter.set(filter.skill);
    this.genderFilter.set(filter.gender);
    this.driverFilter.set(filter.driver);
    this.availabilityFilter.set(filter.availability);
    this.trainingFilters.set({
      medication: filter.medication,
      handling: filter.handling,
      dementia: filter.dementia,
      challenging: filter.challenging,
    });
    if (!this.overviewView) {
      const visible = new Set(this.visits().map((visit) => visit.id));
      this.selected.update((ids) => ids.filter((id) => visible.has(id)));
    }
    this.staffPage.set(1);
  }
  private trained(person: ReturnType<RosterApi['staff']>[number], course: string): boolean {
    return person.hr
      ? person.hr.training.some(
          (training) =>
            training.courseId === course &&
            !!training.completed &&
            (!training.expiry || training.expiry >= this.end()),
        )
      : (person.progress[course] ?? 0) >= 100;
  }
  protected percentage(value: number): number {
    const total = this.matchingVisits().filter((visit) => visit.state !== 'Cancelled').length;
    return total ? Math.round((value / total) * 100) : 0;
  }
  protected readonly staffOnLeave = computed(
    () =>
      new Set(
        this.store
          .data()
          .leaves.filter(
            (leave) =>
              leave.start <= this.end() &&
              leave.end >= this.start() &&
              (!leave.status || leave.status === 'Approved') &&
              /annual/i.test(leave.type),
          )
          .map((leave) => leave.personId ?? leave.person),
      ).size,
  );
  protected get courses() {
    return this.overviewView
      ? (this.service.overview()?.training_options ?? []).map((course) => ({
          id: course.id,
          title: course.name,
        }))
      : (this.service.raw()?.training_options ?? []).map((course) => ({
          id: course.id,
          title: course.name,
        }));
  }
  protected readonly start = computed(() => {
    const date = this.anchor();
    if (!this.monthPeriod() && this.singleDay()) return date;
    return this.monthPeriod()
      ? date.slice(0, 7) + '-01'
      : addDays(date, -((new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7));
  });
  protected readonly end = computed(() =>
    this.monthPeriod()
      ? addDays(this.nextMonth(this.start()), -1)
      : this.singleDay()
        ? this.anchor()
        : addDays(this.start(), 6),
  );
  protected readonly days = computed(() =>
    this.singleDay() ? [this.anchor()] : weekDates(this.start()),
  );
  protected readonly monthDays = computed(() => {
    const start = addDays(
      this.start(),
      -((new Date(this.start() + 'T12:00:00Z').getUTCDay() + 6) % 7),
    );
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
  });
  protected readonly staff = computed(() =>
    this.store
      .staff()
      .filter(
        (p) =>
          (!this.staffFilter() || p.id === this.staffFilter()) &&
          (!(this.overviewView && !this.service.access.can('people', 'records', 'read')) ||
            !Object.values(this.trainingFilters()).some(Boolean)) &&
          Object.entries(this.trainingFilters()).every(
            ([course, required]) => !required || this.trained(p, course) === (required === 'Yes'),
          ) &&
          (!this.availabilityFilter() ||
            p.hr.availableDays?.some((date) => date >= this.start() && date <= this.end()) ===
              true) &&
          (!this.genderFilter() || p.hr?.personal.gender === this.genderFilter()) &&
          (!this.driverFilter() || p.hr?.personal.driver === (this.driverFilter() === 'Yes')) &&
          (!this.skillFilter() ||
            (p.hr?.training.some(
              (t) =>
                t.courseId === this.skillFilter() &&
                !!t.completed &&
                (!t.expiry || t.expiry >= this.end()),
            ) ??
              (p.progress[this.skillFilter()] ?? 0) >= 100)),
      ),
  );
  private readonly matchingVisits = computed(() => {
    if (this.overviewView) {
      const ids = new Set(this.service.overview()?.matching_visit_ids ?? []);
      return this.service.can('view')
        ? this.service
            .data()
            .visits.filter((v) => ids.has(v.id))
            .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
        : [];
    }
    return this.service.can('view')
      ? this.service
          .data()
          .visits.filter(
            (v) =>
              (v.state !== 'Cancelled' ||
                this.showCancelled() ||
                this.registerStatus() === 'Cancelled') &&
              (v.date >= this.start() ||
                (this.timelineView() && v.date === addDays(this.anchor(), -1))) &&
              v.date <= this.end() &&
              (!this.timelineView() ||
                v.date === this.anchor() ||
                (v.date === addDays(this.anchor(), -1) && v.end !== '00:00' && v.end < v.start)) &&
              (!this.clientId() || v.clientId === this.clientId()) &&
              (!this.clientFilter() || v.clientId === this.clientFilter()) &&
              (!this.staffFilter() || v.staffIds.includes(this.staffFilter())) &&
              (!this.carersFilter() || v.carers === this.carersFilter()) &&
              (!this.locationFilter() || [v.location, v.address].includes(this.locationFilter())) &&
              (!this.postcodeFilter().length ||
                this.postcodeFilter().includes(this.clientDistricts().get(v.clientId) ?? '')) &&
              (this.showUnallocated() ||
                (v.requirementsRecorded !== false &&
                  v.carers > 0 &&
                  v.staffIds.length === v.carers)) &&
              (!this.callFilter() || v.callName === this.callFilter()) &&
              (!this.skillFilter() || v.skills.includes(this.skillFilter())) &&
              (!(
                this.genderFilter() ||
                this.driverFilter() ||
                Object.values(this.trainingFilters()).some(Boolean) ||
                this.availabilityFilter()
              ) ||
                v.staffIds.some((id) => this.staff().some((p) => p.id === id))) &&
              `${v.clientName} ${this.clientReference(v.clientId)} ${v.callName} ${v.location} ${v.address} ${v.staffIds.map((id) => this.name(id)).join(' ')}`
                .toLowerCase()
                .includes(this.query().trim().toLowerCase()),
          )
          .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
      : [];
  });
  protected readonly showCancelled = signal(false);
  protected readonly visits = computed(() => {
    const matching = this.matchingVisits();
    if (this.overviewView) return matching;
    const cover = this.allocationFilter();
    const status = this.registerStatus();
    return matching.filter(
      (visit) =>
        this.matchesCover(visit, cover) &&
        (!this.onlyDoubleUps() || (visit.state !== 'Cancelled' && visit.carers === 2)) &&
        this.matchesRegisterStatus(visit, status),
    );
  });
  protected readonly listVisits = computed(() =>
    this.ascendingDates() ? this.visits() : [...this.visits()].reverse(),
  );
  protected matchesCover(visit: RotaVisit, filter: string): boolean {
    if (filter === 'All') return true;
    if (visit.state === 'Cancelled') return false;
    switch (filter) {
      case 'Unstaffed':
        return !visit.staffIds.length;
      case 'Partial':
        return this.coverLabel(visit) === 'Partially allocated';
      case 'Allocated':
        return this.coverLabel(visit) === 'Fully allocated';
      default:
        return !visit.requirementsRecorded || visit.staffIds.length < visit.carers;
    }
  }
  protected readonly coverCounts = computed(() =>
    Object.fromEntries(
      this.allocationOptions.map(({ value }) => [
        value,
        this.matchingVisits().filter((visit) => this.matchesCover(visit, value)).length,
      ]),
    ),
  );
  protected readonly unallocated = computed(() =>
    this.matchingVisits().filter((v) => this.matchesCover(v, 'Needs cover')),
  );
  protected readonly allocated = computed(() =>
    this.matchingVisits().filter((v) => this.matchesCover(v, 'Allocated')),
  );
  protected readonly doubleUps = computed(() =>
    this.matchingVisits().filter((v) => v.state !== 'Cancelled' && v.carers === 2),
  );
  private readonly liveByVisit = computed(
    () => new Map(this.service.raw()?.visits.map((visit) => [visit.id, visit.liveAttendance])),
  );
  private readonly registerLate = computed(() =>
    this.matchingVisits().filter((visit) => this.isRegisterLate(visit)),
  );
  protected readonly timingAvailable = computed(
    () =>
      this.service.raw()?.attendance_available === true &&
      this.matchingVisits().every(
        (visit) =>
          visit.state !== 'Published' ||
          (this.liveByVisit().has(visit.id) && !!this.liveByVisit().get(visit.id)),
      ),
  );
  protected readonly registerAlerts = computed(() => {
    const cover = this.unallocated().length;
    const late = this.registerLate().length;
    const double = this.doubleUps().length;
    return [
      {
        kind: 'cover',
        count: cover,
        label: `${cover} unallocated ${cover === 1 ? 'visit' : 'visits'}`,
        detail: 'Require allocation',
        icon: 'warning',
        tone: 'red',
      },
      {
        kind: 'late',
        count: late,
        label: `${late} late / at-risk ${late === 1 ? 'visit' : 'visits'}`,
        detail: 'Check and confirm',
        icon: 'schedule',
        tone: 'amber',
      },
      {
        kind: 'double',
        count: double,
        label: `${double} double-up ${double === 1 ? 'visit' : 'visits'}`,
        detail: 'Review staff schedule',
        icon: 'groups',
        tone: 'purple',
      },
    ].filter((alert) => alert.count > 0);
  });
  protected readonly rosterStats = computed(() => {
    if (this.overviewView) return this.overviewStats();
    return [
      {
        label: 'Total visits',
        value: this.matchingVisits().filter((visit) => visit.state !== 'Cancelled').length,
        icon: 'calendar_month',
        tone: 'blue',
      },
      { label: 'Allocated', value: this.allocated().length, icon: 'check_circle', tone: 'green' },
      { label: 'Unallocated', value: this.unallocated().length, icon: 'warning', tone: 'red' },
      { label: 'Double-up', value: this.doubleUps().length, icon: 'groups', tone: 'purple' },
      { label: 'Staff on rota', value: this.staffOnRota(), icon: 'calendar_clock', tone: 'blue' },
      {
        label: 'Late / at risk',
        value: this.timingAvailable() ? this.registerLate().length : '—',
        icon: 'schedule',
        tone: 'amber',
      },
    ].map((entry) => ({
      ...entry,
      detail: '',
      ring: -1,
      value: this.service.raw() ? entry.value : '—',
    }));
  });

  private isRegisterLate(visit: RotaVisit): boolean {
    const monitoring = this.liveByVisit().get(visit.id);
    return (
      !!monitoring &&
      ([
        'slightly-late',
        'critically-late',
        'missing-check-in',
        'missing-check-out',
        'confirmed-missed',
      ].includes(monitoring.state) ||
        (monitoring.state !== 'completed' &&
          monitoring.workers.some(
            ({ arrival }) => arrival === 'slightly-late' || arrival === 'critically-late',
          )))
    );
  }

  protected visitBadge(visit: RotaVisit): { label: string; tone: string; icon: string } {
    const cover = this.coverLabel(visit);
    if (visit.state === 'Cancelled') return { label: 'Cancelled', tone: 'slate', icon: 'cancel' };
    if (cover !== 'Fully allocated') return { label: cover, tone: 'red', icon: 'warning' };
    const monitoring = this.liveByVisit().get(visit.id);
    if (monitoring?.state === 'completed')
      return { label: 'Completed', tone: 'purple', icon: 'task_alt' };
    if (this.isRegisterLate(visit))
      return { label: 'Late / at risk', tone: 'amber', icon: 'schedule' };
    if (monitoring?.state === 'upcoming')
      return { label: 'Upcoming', tone: 'blue', icon: 'calendar_month' };
    return { label: 'Allocated', tone: 'green', icon: 'check_circle' };
  }

  private matchesRegisterStatus(visit: RotaVisit, status: string): boolean {
    if (status === 'All') return true;
    if (status === 'Allocated') return this.matchesCover(visit, status);
    if (status === 'Unallocated') return this.matchesCover(visit, 'Needs cover');
    if (status === 'Late / at risk') return this.isRegisterLate(visit);
    return this.visitBadge(visit).label === status;
  }

  protected chooseCover(value: string): void {
    this.allocationFilter.set(value);
    this.registerStatus.set('All');
    this.onlyDoubleUps.set(false);
    this.selected.set([]);
  }

  protected chooseRegisterStatus(status: string): void {
    this.chooseCover('All');
    this.registerStatus.set(status);
  }

  protected openRegisterAlert(kind: string): void {
    this.showRegisterView('List');
    this.chooseCover(kind === 'cover' ? 'Needs cover' : 'All');
    if (kind === 'late') this.registerStatus.set('Late / at risk');
    if (kind === 'double') this.onlyDoubleUps.set(true);
  }

  protected openStaffRota(id?: string, date?: string): void {
    if (id) {
      this.filterDraft.staff = id;
      this.applyFilters();
    }
    if (date) this.changeDate(date);
    this.showRegisterView('Staff');
  }

  protected openClientSchedule(id: string): void {
    this.filterDraft.client = id;
    this.applyFilters();
    if (this.overviewView) this.view.set('Week');
    else this.showRegisterView('List');
  }

  private overviewStats() {
    const data = this.service.overview();
    const definitions = [
      ['total', 'Total Weekly Visits', 'calendar_month', 'blue'],
      ['allocated', 'Allocated Visits', 'group', 'green'],
      ['unallocated', 'Unallocated Visits', 'warning', 'red'],
      ['double_up', 'Double-up Visits', 'groups', 'purple'],
      ['staff', 'Staff on Rota', 'person', 'blue'],
      ['late', 'Late / At Risk Visits', 'warning', 'red'],
    ];
    return definitions.map(([key, label, icon, tone]) => {
      const metric = data?.metrics.find((m) => m.key === key);
      let detail =
        metric?.percentage == null
          ? 'Unavailable'
          : metric.percentage + (key === 'double_up' ? '% of visits' : '% of total');
      if (key === 'total')
        detail = data
          ? data.change_percentage == null
            ? 'No visits in previous period'
            : data.change_percentage + '% vs previous period'
          : 'Unavailable';
      if (key === 'staff')
        detail =
          data?.staff_on_leave == null
            ? 'Annual leave unavailable'
            : data.staff_on_leave + ' on annual leave';
      return {
        label,
        icon,
        tone,
        value: metric?.value ?? '—',
        detail,
        ring: metric?.percentage ?? -1,
      };
    });
  }
  protected readonly totalHours = computed(() =>
    this.visits().reduce((sum, v) => sum + this.duration(v) / 60, 0),
  );
  protected readonly staffOnRota = computed(
    () =>
      new Set(
        this.matchingVisits()
          .filter((v) => v.state !== 'Cancelled')
          .flatMap((v) => v.staffIds),
      ).size,
  );
  protected readonly late = computed(() =>
    this.matchingVisits().filter(
      (v) =>
        v.state === 'Published' &&
        ['Running late', 'Missed visit risk', 'Missed visit'].includes(
          liveVisit(v, this.now(), this.service.data().ecm ?? emptyEcm()).status,
        ),
    ),
  );
  protected readonly conflicts = computed(() =>
    this.visits().flatMap((v) => this.service.conflicts(v).map((issue) => ({ visit: v, issue }))),
  );
  protected readonly overtime = computed(() =>
    this.staff().filter(
      (p) =>
        p.hr?.employment.hours !== null &&
        p.hr?.employment.hours !== undefined &&
        this.hours(p.id) > p.hr.employment.hours,
    ),
  );
  protected readonly travelGaps = computed(() =>
    this.staff().filter((p) => {
      const visits = this.matchingVisits().filter(
        (v) => v.state !== 'Cancelled' && v.staffIds.includes(p.id),
      );
      return visits.some((visit, index) => {
        const previous = visits[index - 1];
        if (!previous || visit.date !== previous.date) return false;
        if (previous.clientId === visit.clientId && previous.location === visit.location)
          return false;
        const recorded = [previous.travelMinutes, visit.travelMinutes].filter(
          (value) => value != null,
        );
        const gap = visitWindow(visit)[0] - visitWindow(previous)[1];
        return !recorded.length || gap < Math.max(...recorded);
      });
    }),
  );
  protected readonly careTypes = computed(() => {
    const names = [...new Set(this.visits().map((visit) => visit.callName))];
    return (
      names.length ? names : Object.keys(this.service.data().ecm?.styles ?? emptyEcm().styles)
    ).map((name) => ({ name, background: this.callBackground(name) }));
  });
  protected readonly alerts = computed(() => {
    const rows = [
      {
        kind: 'conflicts',
        label: 'Rota conflicts',
        count: this.overviewView ? 0 : this.conflicts().length,
        description: 'Assignments requiring review',
        icon: 'event_busy',
        tone: 'red',
      },
      {
        kind: 'late',
        label: 'Late / at risk visits',
        count: this.late().length,
        description: 'Published visits at risk of delay',
        icon: 'warning',
        tone: 'red',
      },
      {
        kind: 'skills',
        label: 'Missing required skills',
        count: this.overviewView
          ? 0
          : this.conflicts().filter((row) => row.issue.includes('has not completed')).length,
        description: 'Assigned carers requiring training',
        icon: 'health_and_safety',
        tone: 'red',
      },
      {
        kind: 'travel',
        label: 'Travel to review',
        count: this.overviewView ? 0 : this.travelGaps().length,
        description: 'Carers with missing or insufficient travel buffers',
        icon: 'commute',
        tone: 'amber',
      },
      {
        kind: 'overtime',
        label: 'Overtime risk',
        count: this.overviewView ? 0 : this.overtime().length,
        description: 'Staff exceeding contracted hours',
        icon: 'schedule',
        tone: 'amber',
      },
    ];
    return this.overviewView
      ? rows.map((row) => ({
          ...row,
          count: this.service.overview()?.alerts.find((a) => a.kind === row.kind)?.count ?? '—',
        }))
      : rows;
  });
  protected viewLabel(view: string): string {
    return (
      (
        {
          Week: 'Calendar View',
          Timeline: 'Timeline',
          Month: 'Month View',
          List: 'List View',
          Staff: 'Staff View',
          'Service user': 'Service User View',
        } as Record<string, string>
      )[view] ?? view
    );
  }
  protected initials(name: string): string {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join('');
  }
  protected avatarColour(index: number): string {
    return ['#5badd7', '#6392d8', '#aa79dc', '#4bbd91', '#e9b54e', '#db84b3'][index % 6];
  }
  protected reviewAlert(kind: string): void {
    if (this.overviewView) {
      const id = this.service.overview()?.alerts.find((a) => a.kind === kind)?.visit_id;
      const visit = this.visits().find((v) => v.id === id);
      if (visit) this.edit(visit);
      return;
    }
    const visit =
      kind === 'skills'
        ? this.conflicts().find((row) => row.issue.includes('has not completed'))?.visit
        : kind === 'conflicts'
          ? this.conflicts()[0]?.visit
          : kind === 'late'
            ? this.late()[0]
            : this.visits().find((v) =>
                v.staffIds.includes(
                  (kind === 'travel' ? this.travelGaps() : this.overtime())[0]?.id ?? '',
                ),
              );
    if (visit) this.edit(visit);
  }
  protected readonly clientRows = computed(() =>
    this.service.data().clients.filter((c) => this.visits().some((v) => v.clientId === c.id)),
  );
  protected readonly calls = computed(() =>
    this.service
      .data()
      .calls.filter((c) => c.clientId === (this.clientId() || this.plan.clientId) && c.active),
  );
  protected readonly selected = signal<string[]>([]);
  protected readonly modal = signal('');
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly staffPage = signal(1);
  protected readonly pageStaff = computed(() =>
    this.staff().slice((this.staffPage() - 1) * 8, this.staffPage() * 8),
  );
  protected draft: RotaVisit | null = null;
  protected reason = '';
  protected newCall = this.blankCall();
  protected readonly callDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  protected plan = {
    clientId: '',
    callIds: [] as string[],
    from: this.today,
    to: addDays(this.today, 6),
    staffIds: [] as string[],
    allocation: 'Regular' as 'Regular' | 'Temporary',
  };
  protected plans: { id: string; staffIds: string[]; original: string }[] = [];
  protected unfilled: string[] = [];
  protected explanations: Record<string, string[]> = {};
  private workspace = '';
  private sourceId = '';
  private original = '';
  private originalCall = '';
  protected showRegisterView(view: string): void {
    this.view.set(view);
    if (view === 'Staff' && this.monthPeriod()) this.scheduleLength.set('Week');
    this.selected.set([]);
    this.staffPage.set(1);
  }

  protected changePeriod(period: string): void {
    if (!this.overviewView && (period === 'Day' || period === 'Week' || period === 'Month')) {
      this.scheduleLength.set(period);
      if (period === 'Month' && this.view() === 'Staff') this.view.set('Calendar');
      this.selected.set([]);
      return;
    }
    if (period === 'Month') {
      this.view.set('Month');
    } else if (period === 'Day' || period === 'Week') {
      this.scheduleLength.set(period);
      if (this.view() === 'Month' || (this.view() === 'Timeline' && period === 'Week'))
        this.view.set('List');
    }
    this.selected.set([]);
  }
  protected nextMonth(date: string): string {
    const d = new Date(date + 'T12:00:00Z');
    d.setUTCMonth(d.getUTCMonth() + 1);
    return d.toISOString().slice(0, 10);
  }
  protected move(direction: number): void {
    if (this.monthPeriod()) {
      const d = new Date(this.start() + 'T12:00:00Z');
      d.setUTCMonth(d.getUTCMonth() + direction);
      this.anchor.set(d.toISOString().slice(0, 10));
    } else this.anchor.set(addDays(this.anchor(), direction * (this.singleDay() ? 1 : 7)));
    this.selected.set([]);
  }
  protected changeDate(date: string): void {
    if (validDate(date)) {
      this.anchor.set(date);
      this.selected.set([]);
    }
  }
  protected readonly previousPage = (page: number) => Math.max(1, page - 1);
  protected readonly nextPage = (page: number) => page + 1;
  protected leaveFor(id: string, date: string) {
    return (leave: {
      personId?: string;
      person: string;
      start: string;
      end: string;
      status?: string;
    }) =>
      (leave.personId ? leave.personId === id : leave.person === this.name(id)) &&
      (!leave.status || leave.status === 'Approved') &&
      leave.start <= date &&
      leave.end >= date;
  }
  protected preferredNames(ids: string): string {
    return (
      ids
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean)
        .map((id) => this.name(id))
        .join(', ') || 'Not recorded'
    );
  }
  protected name(id: string): string {
    return this.store.staff().find((p) => p.id === id)?.name ?? 'Unavailable carer';
  }
  protected duration(v: RotaVisit): number {
    return (minutes(v.end) - minutes(v.start) + 1440) % 1440;
  }
  protected hours(id: string): number {
    return this.service
      .data()
      .visits.filter(
        (v) =>
          v.state !== 'Cancelled' &&
          v.date >= this.start() &&
          v.date <= this.end() &&
          v.staffIds.includes(id),
      )
      .reduce((sum, v) => sum + this.duration(v) / 60, 0);
  }
  protected staffVisitGap(previous: RotaVisit, next: RotaVisit): string {
    const gap = visitWindow(next)[0] - visitWindow(previous)[1];
    if (gap < 0) return `Rota overlap · ${-gap} min`;
    const changesLocation =
      previous.clientId !== next.clientId || previous.location !== next.location;
    const buffers = [previous.travelMinutes, next.travelMinutes].filter((value) => value != null);
    const buffer = buffers.length ? Math.max(...buffers) : null;
    if (!changesLocation) return `${gap} min gap`;
    if (buffer === null) return `${gap} min gap · travel to review`;
    return gap < buffer
      ? `${gap} min gap · ${buffer} min travel buffer needed`
      : `${gap} min gap · ${buffer} min travel buffer`;
  }
  protected dayVisits(date: string, staffId = '', clientId = ''): RotaVisit[] {
    return this.visits().filter(
      (v) =>
        v.date === date &&
        (!staffId || (v.state !== 'Cancelled' && v.staffIds.includes(staffId))) &&
        (!clientId || v.clientId === clientId),
    );
  }
  protected status(v: RotaVisit): string {
    if (this.overviewView)
      return this.service.overview()?.visit_statuses?.[v.id] ?? 'Status unavailable';
    if (this.workspaceView && v.state === 'Published' && this.liveByVisit().get(v.id))
      return this.visitBadge(v).label;
    if (v.state === 'Cancelled') return 'Cancelled';
    if (v.requirementsRecorded === false) return 'Requirements not recorded';
    if (v.state === 'Published' && this.service.raw()?.attendance_available === false)
      return 'Attendance unavailable';
    return v.staffIds.length < v.carers
      ? 'Needs staff'
      : completedVisit(v)
        ? 'Completed'
        : v.state === 'Draft'
          ? 'Allocated · Draft'
          : liveVisit(v, this.now(), this.service.data().ecm ?? emptyEcm()).status;
  }
  protected packageIcon(visit: { icon?: string; callName: string }): string {
    return callIconSrc(visit.icon, visit.callName);
  }
  protected background(v: RotaVisit): string {
    return this.callBackground(v.callName);
  }
  private callBackground(name: string): string {
    const configured = (this.service.data().ecm?.styles ?? emptyEcm().styles)[name]?.background;
    if (configured) return configured;
    const category = name.toLowerCase();
    if (category.includes('medication')) return '#d7f4e3';
    if (category.includes('domestic')) return '#fff0c7';
    if (category.includes('social')) return '#eadcfb';
    return '#dcefff';
  }
  protected toggle(id: string): void {
    this.selected.update((ids) => (ids.includes(id) ? ids.filter((v) => v !== id) : [...ids, id]));
  }
  protected readonly bulkEligible = computed(() =>
    this.visits().filter(
      (visit) => this.matchesCover(visit, 'Needs cover') && !visit.attendance.length,
    ),
  );
  protected readonly bulkEligibleIds = computed(
    () => new Set(this.bulkEligible().map((visit) => visit.id)),
  );
  protected selectAll(): void {
    const eligible = this.bulkEligible();
    this.selected.set(this.selected().length === eligible.length ? [] : eligible.map((v) => v.id));
  }
  protected clear(): void {
    this.filterDraft = {
      staff: '',
      carers: '',
      client: '',
      location: '',
      postcodes: [],
      skill: '',
      gender: '',
      driver: '',
      medication: '',
      handling: '',
      dementia: '',
      challenging: '',
      availability: '',
    };
    this.trainingFilters.set({});
    this.availabilityFilter.set('');
    this.query.set('');
    this.selected.set([]);
    this.clientFilter.set('');
    this.staffFilter.set('');
    this.carersFilter.set('');
    this.locationFilter.set('');
    this.postcodeFilter.set([]);
    this.skillFilter.set('');
    this.genderFilter.set('');
    this.driverFilter.set('');
    this.chooseCover('All');
    this.callFilter.set('');
    this.showUnallocated.set(true);
    this.showCancelled.set(false);
    this.staffPage.set(1);
  }
  @HostListener('window:beforeunload', ['$event'])
  protected beforeUnload(event: BeforeUnloadEvent): void {
    const modal = this.modal();
    if (modal && modal !== 'view' && (modal !== 'create-call' || this.newCallChanged())) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
  private newCallChanged(): boolean {
    return JSON.stringify(this.newCall) !== this.originalCall;
  }
  canLeave(): boolean {
    if (this.service.saving() || this.profileVisits?.canLeave() === false) return false;
    const modal = this.modal();
    if (modal === 'create-call')
      return !this.newCallChanged() || window.confirm('Discard the unsaved call?');
    return (
      !modal ||
      modal === 'view' ||
      modal === 'auto' ||
      window.confirm('Discard the unsaved allocation?')
    );
  }
  protected close(): void {
    if (this.service.saving()) return;
    if (this.canLeave()) {
      this.suggestionGeneration++;
      this.editorGeneration++;
      this.preparing.set(false);
      this.suggestionScope = null;
      this.confirmingSuggestions.set(false);
      this.modal.set('');
      this.error.set('');
    }
  }
  private begin(kind: string): void {
    this.editorGeneration++;
    this.suggestionGeneration++;
    this.preparing.set(false);
    this.suggestionScope = null;
    this.confirmingSuggestions.set(false);
    this.plans = [];
    this.unfilled = [];
    this.explanations = {};
    this.workspace = this.store.companyId();
    this.sourceId = this.clientId();
    this.reason = '';
    this.candidateFilter.set('All');
    this.routeMode.set('');
    this.routeRequested.set(false);
    this.error.set('');
    this.modal.set(kind);
  }
  protected async edit(v: RotaVisit): Promise<void> {
    if (!this.service.can('view') || this.service.saving()) return;
    const scope = this.service.scope();
    const generation = ++this.editorGeneration;
    try {
      const fresh = await this.service.detailVisit(v.id);
      if (scope !== this.service.scope() || generation !== this.editorGeneration) return;
      this.begin(this.service.can('edit') && this.canReviewCover(fresh) ? 'visit' : 'view');
      this.draft = fresh;
      this.original = JSON.stringify(fresh);
      if (this.canReviewCover(fresh)) void this.service.loadCandidates(fresh);
    } catch (e) {
      if (scope === this.service.scope() && generation === this.editorGeneration)
        this.error.set(e instanceof Error ? e.message : 'This visit is unavailable.');
    }
  }
  protected findAvailable(): void {
    const visit =
      this.visits().find((v) => this.selected().includes(v.id)) ??
      this.unallocated()[0] ??
      this.visits()[0];
    if (visit) this.edit(visit);
    else
      this.notice.set(
        'Plan a visit first to check staff against its date, times and requirements.',
      );
  }
  protected candidateList() {
    return this.draft ? this.service.candidates(this.draft) : [];
  }
  protected readonly candidateFilter = signal('All');
  protected readonly routeMode = signal('');
  protected readonly routeRequested = signal(false);
  protected async reviewRoutes(): Promise<void> {
    if (!this.draft || this.service.candidateLoading()) return;
    this.routeRequested.set(true);
    await this.service.loadCandidates(this.draft, true, this.routeMode());
  }
  protected refreshCandidates(): void {
    if (!this.draft) return;
    this.routeRequested.set(false);
    void this.service.loadCandidates(this.draft);
  }
  protected suggestedCarer(): string | undefined {
    const selected = this.draft?.staffIds ?? [];
    return this.candidateList().find((row) => this.suitable(row) && !selected.includes(row.id))?.id;
  }
  protected suitable(candidate: RosterCandidate): boolean {
    return !candidate.issues.length && !candidate.routeReview?.travelRisk;
  }
  protected addCandidate(candidate: RosterCandidate): void {
    if (
      this.modal() !== 'visit' ||
      this.service.candidateLoading() ||
      !this.suitable(candidate) ||
      !this.draft ||
      this.draft.staffIds.length >= this.draft.carers ||
      this.draft.staffIds.includes(candidate.id)
    )
      return;
    this.draft.staffIds = [...this.draft.staffIds, candidate.id];
  }
  protected routeLegLabel(leg: RosterRouteLeg): string {
    if (leg.state === 'no-route') return 'No route found for this mode';
    if (leg.state === 'unavailable') return 'Travel estimate unavailable';
    const minutes = Math.ceil((leg.durationSeconds ?? 0) / 60);
    const gap = Math.floor(leg.availableSeconds / 60);
    const distance = ((leg.distanceMeters ?? 0) / 1000).toFixed(1);
    return `${minutes} min · ${distance} km · ${gap} min between visits`;
  }
  protected routeDifference(seconds: number): string {
    const minutes = Math.round(Math.abs(seconds) / 60);
    if (!minutes) return 'Under 1 min difference';
    return seconds > 0 ? `${minutes} min added travel` : `${minutes} min less travelling`;
  }
  protected canReviewCover(visit: RotaVisit): boolean {
    return !!visit.requirementsRecorded && !visit.attendance.length && visit.state !== 'Cancelled';
  }
  protected filteredCandidates() {
    const filter = this.candidateFilter();
    return this.candidateList().filter((candidate) => {
      switch (filter) {
        case 'Available':
          return candidate.available === true;
        case 'Assigned':
          return candidate.assigned;
        case 'Busy':
          return candidate.busy;
        case 'Suitable':
          return this.suitable(candidate);
        default:
          return true;
      }
    });
  }
  protected staffingLabel(v: RotaVisit): string {
    if (v.carers === 2) return 'Double-up (2:1)';
    if (v.carers === 1) return 'Single carer (1:1)';
    return 'Requirements not recorded';
  }
  protected readonly visitAttendance = visitAttendance;
  private readonly attendanceTime = new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/London',
  });
  protected attendanceStamp(instant: string): string {
    return this.attendanceTime.format(new Date(instant));
  }
  protected create(): void {
    if (!this.service.can('create') || this.service.saving()) return;
    this.pendingPlan = null;
    this.begin('plan');
    this.plan = {
      clientId: this.clientId() || this.clientFilter() || '',
      callIds: [],
      from: this.start(),
      to: '',
      staffIds: [],
      allocation: 'Regular',
    };
  }
  private blankCall(): RosterOneOffWrite & { repeat: boolean; through: string; weekdays: number[] } {
    return {
      clientId: this.clientId() || this.clientFilter(),
      name: '',
      date: this.anchor(),
      start: '',
      end: '',
      carers: 1,
      repeat: true,
      through: '',
      weekdays: [0, 1, 2, 3, 4, 5, 6],
    };
  }
  protected toggleCallDay(day: number, selected: boolean): void {
    this.newCall.weekdays = selected
      ? [...this.newCall.weekdays, day].sort()
      : this.newCall.weekdays.filter((weekday) => weekday !== day);
  }
  protected createCall(trigger?: HTMLButtonElement): void {
    if (!this.service.can('create') || this.service.saving()) return;
    this.pendingPlan = null;
    this.newCall = this.blankCall();
    this.originalCall = JSON.stringify(this.newCall);
    // The dialog's focus trap restores the element focused before it opens.
    trigger?.focus();
    this.begin('create-call');
  }
  protected planCalls() {
    return this.service
      .data()
      .calls.filter((c) => c.clientId === this.plan.clientId && c.active && c.scheduleRecorded);
  }
  protected recurringPackage(visit: RotaVisit) {
    return this.service.data().calls.find(
      (call) =>
        call.id === visit.callId &&
        call.clientId === visit.clientId &&
        canStopRecurringPackage(this.service, call, this.today),
    );
  }
  protected stopRecurringVisit(visit: RotaVisit): void {
    const call = this.recurringPackage(visit);
    if (!call || this.service.saving() || this.lifecycleDialog) return;
    const dialog = openPackageLifecycle(this.dialogs, this.viewContainer, {
      call,
      clientName: visit.clientName,
      hasUnsavedVisitChanges: this.modal() === 'visit' && JSON.stringify(visit) !== this.original,
    });
    this.lifecycleDialog = dialog;
    this.lifecycleOpen.set(true);
    dialog.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((saved) => {
      this.lifecycleDialog = undefined;
      this.lifecycleOpen.set(false);
      if (saved && this.draft === visit) {
        this.editorGeneration++;
        this.modal.set('');
        this.draft = null;
        this.error.set('');
      }
    });
  }
  protected async prepareAuto(bulk = false): Promise<void> {
    if (
      !this.service.can('edit') ||
      this.service.saving() ||
      this.service.loading() ||
      this.preparing()
    )
      return;
    const selected = this.selected();
    if (selected.some((id) => !this.bulkEligibleIds().has(id))) {
      this.error.set(
        'Some selected visits are no longer eligible. Review the selection and try again.',
      );
      return;
    }
    const ids = selected.length ? [...selected] : this.bulkEligible().map((visit) => visit.id);
    if (!ids.length) return;
    if (ids.length > 200) {
      this.error.set('Select up to 200 visits for an allocation preview.');
      return;
    }
    this.begin('auto');
    this.bulkPreview.set(bulk);
    const restrictStaff =
      this.staffFilter() ||
      this.genderFilter() ||
      this.driverFilter() ||
      this.availabilityFilter() ||
      this.skillFilter() ||
      Object.values(this.trainingFilters()).some(Boolean);
    this.suggestionScope = {
      ids,
      from: this.start(),
      to: this.end(),
      staffIds: restrictStaff ? this.staff().map((person) => person.id) : null,
      workspace: this.service.scope(),
    };
    if (!selected.length) {
      this.confirmingSuggestions.set(true);
      return;
    }
    await this.generateSuggestions();
  }
  protected async generateSuggestions(): Promise<void> {
    const preview = this.suggestionScope;
    if (
      !preview ||
      this.modal() !== 'auto' ||
      !this.service.can('edit') ||
      this.service.loading() ||
      this.service.saving() ||
      this.preparing() ||
      preview.workspace !== this.service.scope()
    )
      return;
    if (preview.ids.some((id) => !this.bulkEligibleIds().has(id))) {
      this.error.set('The roster changed. Reopen suggestions and review the visit scope.');
      return;
    }
    this.confirmingSuggestions.set(false);
    const generation = this.suggestionGeneration;
    this.preparing.set(true);
    try {
      const result = await this.service.suggest(preview.ids, preview.staffIds);
      if (
        generation !== this.suggestionGeneration ||
        preview.workspace !== this.service.scope() ||
        this.modal() !== 'auto'
      )
        return;
      const returnedIds = [...result.plans.map((plan) => plan.id), ...result.unfilled];
      const requestedIds = new Set(preview.ids);
      if (
        returnedIds.length !== requestedIds.size ||
        new Set(returnedIds).size !== returnedIds.length ||
        returnedIds.some((id) => !requestedIds.has(id))
      )
        throw new Error(
          'The suggestions did not match the requested visits. Reopen the preview and try again.',
        );
      this.plans = result.plans;
      this.unfilled = result.unfilled;
      this.explanations = Object.fromEntries(
        (result.explanations ?? []).map(({ id, messages }) => [id, messages]),
      );
      this.reason =
        'Review allocation by staff suitability, nearby visits and existing commitments.';
    } catch (e) {
      if (generation === this.suggestionGeneration && preview.workspace === this.service.scope())
        this.error.set(e instanceof Error ? e.message : 'Suggestions are unavailable.');
    } finally {
      if (generation === this.suggestionGeneration) this.preparing.set(false);
    }
  }
  protected openRegisterBulk(): void {
    void this.prepareAuto(true);
  }
  protected prepareBulk(): void {
    if (this.selected().length) void this.prepareAuto(true);
  }
  protected previewName(id: string): string {
    const v = this.service.data().visits.find((v) => v.id === id);
    return v ? `${v.date} ${v.start} · ${v.clientName} · ${v.callName}` : id;
  }
  protected async save(): Promise<void> {
    if (this.service.saving() || this.preparing() || this.service.candidateLoading()) return;
    const action = this.modal();
    if (
      !this.service.can(action === 'plan' || action === 'create-call' ? 'create' : 'edit') ||
      !['plan', 'create-call', 'visit', 'auto'].includes(action)
    )
      return;
    if (action === 'auto') {
      if (this.confirmingSuggestions() || !this.plans.length) return;
      const preview = this.suggestionScope;
      if (
        !preview ||
        preview.workspace !== this.service.scope() ||
        this.plans.some((plan) => !preview.ids.includes(plan.id))
      ) {
        this.error.set('The allocation plans do not match this preview. Reopen suggestions.');
        return;
      }
    }
    const scope = this.service.scope();
    const generation = this.editorGeneration;
    this.error.set('');
    this.notice.set('');
    if (this.sourceId !== this.clientId()) {
      this.error.set('Selected service user changed. Reopen the planner.');
      return;
    }
    let error: string | null = null;
    if (action === 'visit')
      error = await this.service.updateVisit(
        this.draft!,
        this.workspace,
        this.original,
        this.reason,
      );
    else if (action === 'create-call') {
      if (this.workspace !== this.store.companyId()) {
        this.error.set('Workspace changed. Reopen the call form.');
        return;
      }
      const { clientId, date, start, end, name, carers, repeat, through, weekdays } = this.newCall;
      if (!clientId || !validDate(date) || !validTime(start) || !validTime(end)) {
        this.error.set('Choose a service user, visit date, start and finish time.');
        return;
      }
      if (repeat) {
        if (!name?.trim() || !weekdays.length) {
          this.error.set('Enter a call name and choose at least one weekday.');
          return;
        }
        if (through && (!validDate(through) || through < date)) {
          this.error.set('Choose an end date on or after the start date.');
          return;
        }
        error = await this.service.saveCall({
          id: '',
          clientId,
          name,
          start,
          end,
          carers,
          weekdays,
          beginsOn: date,
          endsOn: through || null,
          active: true,
          skills: [],
          regularStaffIds: [],
          tasks: '',
          toleranceMinutes: 15,
        });
      } else {
        error = await this.service.createOneOff(
          { clientId, date, start, end, name, carers },
          this.workspace,
        );
      }
    } else if (action === 'plan') {
      if (this.workspace !== this.store.companyId()) {
        this.error.set('Workspace changed. Reopen the planner.');
        return;
      }
      if (!this.plan.clientId || !this.plan.callIds.length) {
        this.error.set('Choose a service user and at least one call package.');
        return;
      }
      if (
        !validDate(this.plan.from) ||
        (!!this.plan.to &&
          (!validDate(this.plan.to) ||
            this.plan.to < this.plan.from ||
            Date.parse(this.plan.to) - Date.parse(this.plan.from) > 30 * 86400000))
      ) {
        this.error.set('Choose a date range of up to 31 days.');
        return;
      }
      error = await this.service.generate(
        this.plan.clientId,
        this.plan.callIds,
        this.plan.from,
        this.plan.to || null,
        this.plan.staffIds,
        this.plan.allocation,
      );
    } else {
      error = await this.service.bulkAllocate(this.plans, this.workspace, this.reason);
    }
    if (scope !== this.service.scope() || generation !== this.editorGeneration) return;
    if (error) {
      this.error.set(error);
      return;
    }
    this.error.set('');
    this.modal.set('');
    this.selected.set([]);
    if (action === 'create-call') {
      this.anchor.set(this.newCall.date);
      this.view.set('List');
      if (
        !this.overviewView ||
        this.allocationFilter() === 'Allocated' ||
        this.allocationFilter() === 'Partial'
      )
        this.chooseCover('All');
      this.notice.set(
        this.newCall.repeat
          ? 'Recurring call saved. Visits are created as unallocated drafts.'
          : 'One-off call saved as an unallocated draft.',
      );
    } else this.notice.set('Visit allocations saved. Drafts require publishing before delivery.');
  }
  protected exportRows(): unknown[][] {
    return [
      [
        'Date',
        'Start',
        'End',
        'Service user',
        'Call',
        'Carers',
        'Staffing requirement',
        'Status',
        'Task',
        'Mileage',
        'Time sensitive',
      ],
      ...this.visits().map((v) => [
        v.date,
        v.start,
        v.end,
        v.clientName,
        v.callName,
        v.staffIds.map((id) => this.name(id)).join('; '),
        this.staffingLabel(v),
        this.status(v),
        v.taskType,
        v.mileage,
        v.timeSensitive ? 'Yes' : 'No',
      ]),
    ];
  }
  private async authoriseExport(): Promise<boolean> {
    const hr = !!(
      this.genderFilter() ||
      this.driverFilter() ||
      this.skillFilter() ||
      Object.values(this.trainingFilters()).some(Boolean)
    );
    if (hr && !this.service.access.can('people', 'records', 'export')) {
      this.error.set(
        'Staff Records export access is required to export results filtered by staff attributes or training.',
      );
      return false;
    }
    if (
      this.availabilityFilter() &&
      (!this.service.access.can('people', 'records', 'export') ||
        !this.service.access.can('people', 'leave', 'export'))
    ) {
      this.error.set(
        'Staff Records and Availability and Leave export access is required for this availability filter.',
      );
      return false;
    }
    return this.service.can('export') && (await this.service.refresh(true));
  }
  protected async export(): Promise<void> {
    if (await this.authoriseExport())
      this.store.download('visit-planner.csv', csv(this.exportRows()), 'text/csv');
  }
  protected async exportExcel(): Promise<void> {
    if (await this.authoriseExport())
      downloadWorkbook('visit-planner.xlsx', this.exportRows(), 'Visit schedule');
  }
  protected async print(): Promise<void> {
    if (await this.authoriseExport()) window.print();
  }
}
