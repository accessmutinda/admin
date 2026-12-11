import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { ServiceUsersApi } from '../clients/service-users-api.service';
import { VisitPlanner } from './visit-planner';
import { rosterVisit, rosterWorkspace } from '../rota/roster.spec-fixtures';

describe('Visits overview source integration', () => {
  let request: ReturnType<typeof vi.fn>, workspace: any, actions: Set<string>;
  let accessRevision: ReturnType<typeof signal<number>>;
  beforeEach(() => {
    actions = new Set(['read', 'create', 'edit', 'publish', 'archive', 'export']);
    accessRevision = signal(0);
    workspace = {
      ...rosterWorkspace(),
      matching_visit_ids: ['visit'],
      visit_statuses: { visit: 'Needs staff' },
      visits: [rosterVisit()],
      training_options: [{ id: 'recorded-skill', name: 'Recorded training' }],
      metrics: [
        { key: 'total', value: 12, percentage: null },
        { key: 'allocated', value: 9, percentage: 75 },
        { key: 'unallocated', value: 3, percentage: 25 },
        { key: 'double_up', value: 2, percentage: 17 },
        { key: 'staff', value: 4, percentage: null },
        { key: 'late', value: null, percentage: null },
      ],
      alerts: [{ kind: 'conflicts', count: 1, visit_id: 'visit' }],
      previous_count: 10,
      change_percentage: 20,
      staff_on_leave: null,
      as_of: '2026-11-11T12:00:00Z',
    };
    request = vi.fn(async (path: string) =>
      path.endsWith('/visits/visit/candidates')
        ? { company_id: 'north', visit_id: 'visit', candidates: [] }
        : path.endsWith('/visits/visit')
          ? rosterVisit()
          : structuredClone(workspace),
    );
    const params = new BehaviorSubject(convertToParamMap({}));
    const query = new BehaviorSubject(convertToParamMap({ from: '2026-11-11' }));
    TestBed.configureTestingModule({
      imports: [VisitPlanner],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: params,
            queryParamMap: query,
            snapshot: {
              data: { visitsWorkspace: true, visitsOverview: true },
              paramMap: params.value,
              queryParamMap: query.value,
            },
          },
        },
        { provide: AuthService, useValue: { api: request } },
        {
          provide: ServiceUsersApi,
          useValue: {
            scope: signal('north:actor'),
            companyId: signal('north'),
            allowed: () => true,
            selected: signal(null),
            access: {
              can: (_module: string, _submodule: string, action: string) => (
                accessRevision(),
                actions.has(action)
              ),
            },
          },
        },
      ],
    });
  });
  it('renders backend summaries and reloads filters without changing the screen structure', async () => {
    const fixture = TestBed.createComponent(VisitPlanner);
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
    const component = fixture.componentInstance as any;
    expect(request.mock.calls.at(-1)![0]).toContain('/roster/overview?');
    expect(fixture.nativeElement.querySelectorAll('.care-stats > *').length).toBe(6);
    expect(component.rosterStats()[0].value).toBe(12);
    expect(component.rosterStats()[1].detail).toBe('75% of total');
    expect(component.rosterStats()[5].value).toBe('—');
    expect(component.courses).toEqual([{ id: 'recorded-skill', title: 'Recorded training' }]);
    fixture.nativeElement.querySelector('.planner-issue').click();
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
    expect(fixture.nativeElement.querySelector('[role="dialog"]').textContent).toContain(
      'Visit details & allocation',
    );
    expect(request.mock.calls.some((call) => call[0].endsWith('/visits/visit'))).toBe(true);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fixture.nativeElement.querySelector('[aria-label="Close planner"]').click();
    fixture.detectChanges();
    component.allocationFilter.set('Unallocated');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(request.mock.calls.at(-1)![0]).toContain('allocation=Unallocated');
    request.mockRejectedValue(new Error('Overview unavailable'));
    component.query.set('Search');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
    expect(fixture.nativeElement.textContent).toContain('Overview unavailable');
    expect(fixture.nativeElement.textContent).not.toContain(
      'All matching visits have staff allocated.',
    );
    expect(component.rosterStats()[0].value).toBe('—');
  });
  async function openOverview() {
    const fixture = TestBed.createComponent(VisitPlanner);
    await settle(fixture);
    return fixture;
  }
  async function settle(fixture: any) {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  }
  it('applies staffing and unallocated filters together', async () => {
    const fixture = await openOverview(),
      component = fixture.componentInstance as any;
    component.filterDraft.carers = 2;
    component.filterDraft.postcodes = ['UB3', 'UB10'];
    component.allocationFilter.set('Needs cover');
    component.applyFilters();
    await settle(fixture);
    const query = new URLSearchParams(request.mock.calls.at(-1)![0].split('?')[1]);
    expect(query.get('carers')).toBe('2');
    expect(query.get('postcodes')).toBe('UB3,UB10');
    expect(query.get('allocation')).toBe('Needs cover');
  });
  it('compares routes and adds the eligible recommendation only to the draft', async () => {
    const fixture = await openOverview(),
      component = fixture.componentInstance as any;
    await component.edit(rosterVisit());
    await component.service.loadCandidates(component.draft);
    await settle(fixture);
    const routeReview = {
      previous: 'Previous client',
      next: null,
      origin: 'scheduled',
      mode: 'driving',
      districtMatches: 1,
      straightLineMeters: 800,
      travelSeconds: 600,
      addedSeconds: null,
      travelRisk: false,
      legs: [
        {
          direction: 'incoming',
          state: 'estimated',
          availableSeconds: 1800,
          durationSeconds: 600,
          distanceMeters: 1100,
        },
      ],
    };
    request.mockResolvedValueOnce({
      company_id: 'north',
      visit_id: 'visit',
      routingAvailable: true,
      candidates: [
        { id: 'near', name: 'Nearby carer', hours: 1, available: true, issues: [], routeReview },
        {
          id: 'far',
          name: 'Other carer',
          hours: 1,
          available: true,
          issues: [],
          routeReview: { ...routeReview, travelRisk: true },
        },
      ],
    });
    component.routeMode.set('driving');
    await component.reviewRoutes();
    await settle(fixture);
    const preview = request.mock.calls.find(([path]) => path.includes('/candidates?'))!;
    const query = new URLSearchParams(preview[0].split('?')[1]);
    expect(query.get('routing')).toBe('true');
    expect(query.get('mode')).toBe('driving');
    const cover = fixture.nativeElement.querySelector('[aria-label="Cover candidates"]');
    expect(cover.textContent).toContain('10 min · 1.1 km · 30 min between visits');
    expect(cover.textContent).toContain(
      'The route could not be confirmed within the scheduled gaps.',
    );
    const buttons = Array.from(cover.querySelectorAll('button')) as HTMLButtonElement[];
    expect(buttons.some((button) => button.textContent?.includes('Add Other carer'))).toBe(false);
    buttons.find((button) => button.textContent?.includes('Add Nearby carer'))!.click();
    expect(component.draft.staffIds).toEqual(['near']);
    expect(component.draft.start).toBe(rosterVisit().start);
    expect(request.mock.calls.some((call) => call[2] === 'PATCH')).toBe(false);
  });
  it('shows each double-up carer with their own check-in status', async () => {
    workspace.attendance_available = true;
    workspace.staff = ['First carer', 'Second carer'].map((name) => ({
      id: name.split(' ')[0],
      name,
      gender: null,
      driver: null,
      hours: null,
      training: [],
      availabilityRecorded: null,
      availableDays: null,
    }));
    const visit = {
      ...rosterVisit(),
      state: 'Published',
      carers: 2,
      staffIds: ['First', 'Second'],
      attendance: [{ personId: 'Second', start: '2026-11-11T08:03:00Z', end: null }],
    };
    const fixture = await openOverview(),
      component = fixture.componentInstance as any;
    request.mockResolvedValueOnce(visit);
    await component.edit(visit);
    await settle(fixture);
    const attendance = fixture.nativeElement.querySelector(
      '[aria-label="Assigned carers and attendance"]',
    );
    expect(attendance.querySelector('h3').textContent).toContain('Double-up (2:1)');
    const [first, second] = Array.from(attendance.querySelectorAll('p')) as HTMLElement[];
    expect(first.textContent).toMatch(/First carer.*No check-in recorded/s);
    expect(second.textContent).toMatch(/Second carer.*08:03.*Awaiting check-out/s);
  });
  it('filters cover candidates by availability and suitability independently', async () => {
    const fixture = await openOverview(),
      component = fixture.componentInstance as any;
    await component.edit(rosterVisit());
    request.mockResolvedValueOnce({
      company_id: 'north',
      visit_id: 'visit',
      candidates: [
        { id: 'first', name: 'First carer', hours: 0, available: true, issues: [] },
        {
          id: 'second',
          name: 'Second carer',
          hours: 0,
          available: true,
          issues: ['Training required'],
        },
      ],
    });
    await component.service.loadCandidates(component.draft);
    component.candidateFilter.set('Available');
    await settle(fixture);
    const cover = fixture.nativeElement.querySelector('[aria-label="Cover candidates"]');
    expect(cover.textContent).toContain('Second carer');
    component.candidateFilter.set('Suitable');
    await settle(fixture);
    expect(cover.textContent).toContain('First carer');
    expect(cover.textContent).not.toContain('Second carer');
  });
  it('prunes hidden selections when filters reload the source', async () => {
    const fixture = await openOverview(),
      component = fixture.componentInstance as any;
    component.selected.set(['visit']);
    workspace.matching_visit_ids = [];
    component.query.set('No matching visit');
    await settle(fixture);
    expect(component.selected()).toEqual([]);
    expect(component.visits()).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('No visits match the current filters.');
    component.prepareBulk();
    expect(component.modal()).toBe('');
  });
  it('keeps monthly availability consistent with the selected period', async () => {
    workspace.staff = [
      {
        id: 'worker',
        name: 'Recorded carer',
        gender: null,
        driver: null,
        hours: '35',
        training: [],
        availabilityRecorded: true,
        availableDays: ['2026-11-23'],
      },
    ];
    const fixture = await openOverview(),
      component = fixture.componentInstance as any;
    component.availabilityFilter.set('Available');
    await settle(fixture);
    expect(component.staff()).toHaveLength(0);
    component.view.set('Month');
    await settle(fixture);
    expect(component.staff()).toHaveLength(1);
  });
  it('uses backend row statuses and disables unavailable alert actions', async () => {
    workspace.visit_statuses.visit = 'Timing unavailable';
    const fixture = await openOverview(),
      component = fixture.componentInstance as any;
    expect(component.status(component.visits()[0])).toBe('Timing unavailable');
    const alerts = fixture.nativeElement.querySelectorAll('.planner-issue');
    expect(alerts[0].disabled).toBe(false);
    expect(alerts[1].disabled).toBe(true);
  });
  it('matches create and edit action controls to their own permissions', async () => {
    actions.delete('edit');
    const fixture = await openOverview(),
      component = fixture.componentInstance as any;
    expect(fixture.nativeElement.textContent).toContain('Create call');
    expect(fixture.nativeElement.textContent).not.toContain('Plan visits');
    expect(fixture.nativeElement.textContent).not.toContain('Suggest allocations');
    await component.prepareAuto();
    expect(component.modal()).toBe('');
    actions.delete('create');
    accessRevision.update((v) => v + 1);
    await settle(fixture);
    expect(fixture.nativeElement.textContent).not.toContain('Create call');
    expect(fixture.nativeElement.textContent).not.toContain('Plan visits');
    component.create();
    expect(component.modal()).toBe('');
  });
  it('blocks saving while suggestions load and discards suggestions after closing', async () => {
    const fixture = await openOverview(),
      component = fixture.componentInstance as any;
    component.selected.set(['visit']);
    let resolve!: (value: any) => void;
    request.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    const pending = component.prepareAuto();
    fixture.detectChanges();
    expect(component.preparing()).toBe(true);
    expect(fixture.nativeElement.querySelector('button[type="submit"]').disabled).toBe(true);
    await component.save();
    expect(request.mock.calls.some((call) => call[0].endsWith('/allocations'))).toBe(false);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    component.close();
    component.create();
    resolve({
      company_id: 'north',
      plans: [{ id: 'visit', etag: '"v1"', staffIds: ['worker'] }],
      unfilled: [],
    });
    await pending;
    expect(component.modal()).toBe('plan');
    expect(component.plans).toEqual([]);
    expect(component.preparing()).toBe(false);
  });
  it('previews and approves exactly the selected visit when other visits need cover', async () => {
    workspace.visits = [
      { ...rosterVisit(), id: 'lunch', callName: 'Lunch' },
      { ...rosterVisit(), id: 'tea', callName: 'Tea' },
      { ...rosterVisit(), id: 'bed', callName: 'Bed', start: '19:00', end: '19:30' },
    ];
    workspace.matching_visit_ids = ['lunch', 'tea', 'bed'];
    const fixture = await openOverview();
    const host: HTMLElement = fixture.nativeElement;
    const bed = Array.from(host.querySelectorAll('tbody tr')).find((row) =>
      row.textContent?.includes('Bed'),
    )!;
    bed.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
    const plan = { id: 'bed', etag: '"v1"', staffIds: ['worker'] };
    request.mockResolvedValueOnce({ company_id: 'north', plans: [plan], unfilled: [] });
    Array.from(host.querySelectorAll('button'))
      .find((button) => button.textContent?.trim() === 'Suggest allocations')!
      .click();
    await settle(fixture);
    expect(request.mock.calls.find(([path]) => path.endsWith('/suggestions'))?.[1]).toEqual({
      visits: [{ id: 'bed', etag: '"v1"' }],
      staffIds: null,
    });
    const dialog = host.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.textContent).toContain('19:00 · Recorded person · Bed');
    expect(dialog.textContent).not.toMatch(/Lunch|Tea/);
    request.mockResolvedValueOnce({ company_id: 'north', ids: ['bed'] });
    dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await settle(fixture);
    const approval = request.mock.calls.find(([path]) => path.endsWith('/allocations'))?.[1];
    expect(approval.plans).toEqual([plan]);
  });
  it('shows the filtered scope and count before requesting suggestions with no selection', async () => {
    const fixture = await openOverview();
    const component = fixture.componentInstance as any;
    await component.prepareAuto();
    await settle(fixture);
    const dialog = fixture.nativeElement.querySelector('[role="dialog"]');
    expect(dialog.textContent).toContain('Confirm suggestion scope');
    expect(dialog.textContent).toContain('1 visit');
    expect(dialog.textContent).toContain('current roster filters');
    expect(request.mock.calls.some(([path]) => path.endsWith('/suggestions'))).toBe(false);
    request.mockResolvedValueOnce({ company_id: 'north', plans: [], unfilled: ['visit'] });
    Array.from(dialog.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
      .find((button) => button.textContent?.trim() === 'Generate suggestions')!
      .click();
    await settle(fixture);
    expect(request.mock.calls.find(([path]) => path.endsWith('/suggestions'))?.[1].visits).toEqual([
      { id: 'visit', etag: '"v1"' },
    ]);
    expect(dialog.textContent).toContain('Needs Cover ·');
  });
  it('rejects a suggestion response containing a visit outside the selected scope', async () => {
    const fixture = await openOverview();
    const component = fixture.componentInstance as any;
    component.selected.set(['visit']);
    request.mockResolvedValueOnce({
      company_id: 'north',
      plans: [{ id: 'unselected', etag: '"v1"', staffIds: ['worker'] }],
      unfilled: [],
    });
    await component.prepareAuto();
    expect(component.error()).toContain('did not match the requested visits');
    await component.save();
    expect(request.mock.calls.some(([path]) => path.endsWith('/allocations'))).toBe(false);
  });
  it('clears the rejected plan alert after retrying successfully in the same modal', async () => {
    const rejected = 'One carer is unavailable and another has no recorded availability.';
    const saved = 'Visit allocations saved. Drafts require publishing before delivery.';
    const newDrafts = ['2026-11-11', '2026-11-12'].map((date, index) => ({
      ...rosterVisit(),
      id: 'lunch-' + index,
      date,
      start: '12:40',
      end: '13:10',
      callName: 'Lunch care',
      carers: 2,
      staffIds: ['first', 'second'],
    }));
    workspace.calls = [{ ...workspace.calls[0], name: 'Lunch care', carers: 2 }];
    let attempts = 0;
    request.mockImplementation(async (path: string, _body?: unknown, method?: string) => {
      if (path.endsWith('/generate') && method === 'POST') {
        if (++attempts === 1) throw new Error(rejected);
        workspace.visits.push(...newDrafts);
        workspace.matching_visit_ids.push(...newDrafts.map((draft) => draft.id));
        return { company_id: 'north', ids: newDrafts.map((draft) => draft.id) };
      }
      return structuredClone(workspace);
    });
    const fixture = await openOverview();
    const element = fixture.nativeElement as HTMLElement;
    const component = fixture.componentInstance as any;
    component.create();
    const plan = {
      clientId: 'client',
      callIds: ['call'],
      from: '2026-11-11',
      to: '2026-11-12',
      staffIds: ['first', 'second'],
      allocation: 'Regular',
    };
    component.plan = structuredClone(plan);
    await settle(fixture);
    const modal = element.querySelector('[role="dialog"]')!;
    const modalChanges = vi.spyOn(component.modal, 'set');
    await component.save();
    await settle(fixture);

    expect(element.querySelector('[role="dialog"]')).toBe(modal);
    expect(modal.querySelector('[role="alert"]')?.textContent).toContain(rejected);
    expect(component.plan).toEqual(plan);
    expect(modal.querySelector<HTMLInputElement>('input[name="to"]')?.value).toBe(plan.to);
    expect(component.visits().map((visit: { id: string }) => visit.id)).toEqual(['visit']);
    expect(modalChanges).not.toHaveBeenCalled();

    await component.save();
    await settle(fixture);
    expect(element.querySelector('[role="dialog"]')).toBeNull();
    expect(modalChanges).toHaveBeenCalledExactlyOnceWith('');
    expect(element.textContent).not.toContain(rejected);
    expect(
      [...element.querySelectorAll('[role="status"]')].filter(
        (item) => item.textContent?.trim() === saved,
      ),
    ).toHaveLength(1);
    expect(component.visits().map((visit: { id: string }) => visit.id)).toEqual([
      'visit',
      'lunch-0',
      'lunch-1',
    ]);
    const writes = request.mock.calls.filter(
      ([path, , method]) => path.endsWith('/generate') && method === 'POST',
    );
    expect(writes).toHaveLength(2);
    expect(writes[1]).toEqual(writes[0]);
    expect(writes[1][3]['Idempotency-Key']).toEqual(expect.any(String));
  });

  it('keeps the newest visit editor when detail responses arrive out of order', async () => {
    const fixture = await openOverview(),
      component = fixture.componentInstance as any;
    let first!: (value: any) => void, second!: (value: any) => void;
    request.mockImplementationOnce(() => new Promise((r) => (first = r)));
    request.mockImplementationOnce(() => new Promise((r) => (second = r)));
    const a = component.edit(rosterVisit());
    const b = component.edit({ ...rosterVisit(), id: 'visit2' });
    second({ ...rosterVisit(), id: 'visit2' });
    await b;
    first(rosterVisit());
    await a;
    expect(component.draft.id).toBe('visit2');
  });
  it('preserves the current selection when unchanged access information refreshes', async () => {
    const fixture = await openOverview(),
      component = fixture.componentInstance as any;
    component.selected.set(['visit']);
    const count = request.mock.calls.length;
    accessRevision.update((v) => v + 1);
    await settle(fixture);
    expect(request).toHaveBeenCalledTimes(count);
    expect(component.selected()).toEqual(['visit']);
  });
  it('closes the editor and clears its draft when backend access is revoked', async () => {
    const fixture = await openOverview(),
      component = fixture.componentInstance as any;
    await component.edit(rosterVisit());
    await settle(fixture);
    expect(component.draft).not.toBeNull();
    request.mockRejectedValue(Object.assign(new Error('Access revoked'), { status: 403 }));
    component.query.set('Refresh after revocation');
    await settle(fixture);
    expect(component.modal()).toBe('');
    expect(component.draft).toBeNull();
    expect(component.selected()).toEqual([]);
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
  });
  it('opens the package planning handoff after sources load and retains the selected client', async () => {
    const route = TestBed.inject(ActivatedRoute) as any;
    route.snapshot.data = { visitsWorkspace: true };
    route.queryParamMap.next(
      convertToParamMap({ plan: 'true', client: 'client', from: '2026-11-11' }),
    );
    const fixture = await openOverview(),
      component = fixture.componentInstance as any;
    expect(component.modal()).toBe('plan');
    expect(component.plan.clientId).toBe('client');
    expect(fixture.nativeElement.querySelector('[role="dialog"]').textContent).toContain(
      'Plan recurring visits',
    );
  });
});
