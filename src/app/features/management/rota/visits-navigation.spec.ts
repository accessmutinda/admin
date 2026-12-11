import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../../app.routes';
import { AuthService } from '../../../core/auth/auth.service';
import { WorkspaceService } from '../../../core/auth/workspace.service';
import { ManagementLayout } from '../layout/management-layout';
import { By } from '@angular/platform-browser';
import { ServiceUsersApi } from '../clients/service-users-api.service';
import { CompanyAccessService } from '../../../core/access/company-access.service';
import { CompaniesApiService } from '../companies/companies-api.service';
import { RosterApi } from './roster-api.service';
import { Rota } from './rota';
import { rosterVisit, rosterWorkspace } from './roster.spec-fixtures';

@Component({ template: '' })
class Destination {}

const children = routes.find((route) => route.path === 'manage')!.children!;

describe('Visits & Rota navigation', () => {
  let workspace: any;
  async function settle(harness: RouterTestingHarness) {
    for (let i = 0; i < 4; i++) {
      harness.detectChanges();
      await harness.fixture.whenStable();
    }
    harness.detectChanges();
  }
  beforeEach(() => {
    localStorage.clear();
    workspace = rosterWorkspace();
    const selected = signal(null);
    const api = vi.fn(async (path: string, body?: unknown) => {
      const base = structuredClone(workspace);
      if (path.includes('/candidates?')) {
        const visitId = path.split('/').at(-2);
        return {
          company_id: 'north',
          visit_id: visitId,
          routingAvailable: false,
          clientWeekVisits: 3,
          candidates: [
            {
              id: 'existing',
              name: 'Existing carer',
              assigned: true,
              available: true,
              busy: false,
              issues: [],
              hours: 2,
            },
            {
              id: 'eligible',
              name: 'Eligible carer',
              preferred: true,
              available: true,
              busy: false,
              issues: [],
              hours: 4,
              match: {
                score: 96,
                requiredSkills: 2,
                matchedSkills: 2,
                medicationTraining: true,
                doubleUp: true,
                withinContract: true,
                remainingContractHours: 4,
                addedHours: 1.5,
                travelDistanceMeters: null,
              },
            },
            {
              id: 'unavailable',
              name: 'Unavailable carer',
              available: false,
              busy: true,
              issues: ['Overlapping visit'],
              hours: 0,
            },
          ],
        };
      }
      if (path.endsWith('/allocations')) {
        const { plans } = body as { plans: { id: string; staffIds: string[] }[] };
        for (const plan of plans) {
          const visit = workspace.visits.find((row: { id: string }) => row.id === plan.id);
          visit.staffIds = plan.staffIds;
        }
        return { company_id: 'north', ids: plans.map(({ id }) => id) };
      }
      if (path.includes('/call-packages/workspace?'))
        return {
          company_id: 'north',
          count: base.calls.length,
          next: null,
          previous: null,
          results: base.calls,
          context: base,
          meta: {
            revision: 'v1',
            metrics: {
              active_clients: 1,
              active_packages: base.calls.length,
              regular_carers: 0,
              priority_packages: 0,
            },
            training_options: [],
          },
        };
      if (path.includes('/history'))
        return {
          company_id: 'north',
          count: 0,
          next: null,
          previous: null,
          results: [],
          context: base,
          meta: {
            revision: 'v1',
            as_of: '2026-11-15T10:00:00Z',
            metrics: { visits: 0, completed: 0, cancelled: 0, audit: 0 },
            training_options: [],
          },
        };
      if (path.includes('/publishing?'))
        return {
          ...base,
          metrics: { drafts: 0, unallocated: 0, conflicts: 0, published: 0 },
          reviews: {},
          training_options: [],
        };
      if (path.includes('/overview?'))
        return {
          ...base,
          matching_visit_ids: [],
          visit_statuses: {},
          metrics: ['total', 'allocated', 'unallocated', 'double_up', 'staff', 'late'].map(
            (key) => ({ key, value: 0, percentage: 0, previous: 0 }),
          ),
          alerts: [],
          training_options: [],
        };
      if (path.includes('package-handoffs'))
        return { company_id: 'north', count: 0, results: [], next: null };
      return base;
    });
    const access = { can: () => true, canPath: () => true, context: signal(null) };
    const auth = {
      api,
      isAuthenticated: () => true,
      isSuperAdmin: () => false,
      hasRole: () => true,
      canSwitchWorkspace: () => false,
      canAccessCompany: () => true,
      profile: signal({ id: 'actor', company_id: 'north', company_entry_state: 'ready' }),
      currentUser: () => ({ id: 'actor', roleCode: 'CA', name: 'Rota Reviewer', initials: 'RR' }),
      workspaces: signal([]),
      session: signal({ workspaceId: 'north' }),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: CompanyAccessService, useValue: access },
        {
          provide: ServiceUsersApi,
          useValue: {
            scope: signal('north:actor'),
            companyId: signal('north'),
            allowed: () => true,
            access,
            selected,
            error: signal(''),
            detail: vi.fn(async () => {}),
            detailPending: () => false,
          },
        },
        {
          provide: CompaniesApiService,
          useValue: { scope: () => null, companies: () => [], details: () => ({}) },
        },
        provideRouter([
          {
            path: 'manage',
            children: children
              .filter((route) => route.path === 'rota' || route.path === 'ecm')
              .map((route) =>
                route.path === 'ecm' ? { path: route.path, component: Destination } : route,
              ),
          },
        ]),
      ],
    });
  });

  it('opens the weekly allocation workspace with its supporting panels', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/manage/rota');
    expect(TestBed.inject(Router).url).toBe('/manage/rota/overview');
    await settle(harness);
    const element = harness.routeNativeElement!;
    expect(element.querySelector('.planner-list')).not.toBeNull();
    expect(element.querySelector('.planner-filter-panel')).not.toBeNull();
    expect(element.querySelector('.planner-cover-panel')).not.toBeNull();
    expect(element.querySelector('.planner-issues-panel')).not.toBeNull();
    expect(element.querySelector('.roster-calendar-toolbar')?.textContent).toContain(
      'Suggest allocations',
    );
    expect(element.querySelectorAll('.roster-stat')).toHaveLength(6);
    expect(element.querySelectorAll('h1')).toHaveLength(1);
    expect(
      Array.from(element.querySelectorAll('button')).some(
        (button) => button.textContent?.trim() === 'Create call',
      ),
    ).toBe(true);
  }, 20000);

  it.each(['Escape', 'Cancel'])(
    'closes pristine calls and confirms edits before closing with %s',
    async (action) => {
      const harness = await RouterTestingHarness.create('/manage/rota/planner');
      await settle(harness);
      const page = harness.routeNativeElement!;
      const create = Array.from(page.querySelectorAll('button')).find((button) =>
        /create call/i.test(button.textContent ?? ''),
      )!;
      const dialog = () => page.querySelector<HTMLElement>('[role="dialog"]');
      const close = () => {
        const form = dialog()!;
        if (action === 'Escape') {
          form.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        } else {
          Array.from(form.querySelectorAll('button'))
            .find((button) => button.textContent?.trim() === 'Cancel')!
            .click();
        }
        harness.detectChanges();
      };
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
      try {
        create.click();
        await settle(harness);
        close();
        expect(dialog()).toBeNull();
        expect(confirm).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(create);

        create.click();
        await settle(harness);
        const name = dialog()!.querySelector<HTMLInputElement>('input[name="oneOffName"]')!;
        name.value = 'Edited one-off call';
        name.dispatchEvent(new Event('input', { bubbles: true }));
        close();
        expect(confirm).toHaveBeenCalledExactlyOnceWith('Discard the unsaved call?');
        expect(dialog()).not.toBeNull();

        confirm.mockReturnValue(true);
        close();
        expect(dialog()).toBeNull();
        expect(document.activeElement).toBe(create);
        expect(TestBed.inject(AuthService).api).not.toHaveBeenCalledWith(
          expect.stringMatching(/\/roster\/visits$/),
          expect.anything(),
          'POST',
          expect.anything(),
        );
      } finally {
        confirm.mockRestore();
      }
    },
    20000,
  );

  it('preserves client context when an existing call-package link is opened', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/manage/rota?client=client-1');
    expect(TestBed.inject(Router).url).toBe('/manage/rota/call-packages?client=client-1');
  });

  it('retains staff and dates when opening an existing staff schedule link', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/manage/rota?staff=staff-1&from=2026-10-18');
    expect(TestBed.inject(Router).url).toBe('/manage/rota/planner?staff=staff-1&from=2026-10-18');
  });

  it('redirects the former live tab to the dedicated ECM destination with its parameters', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/manage/rota/live?date=2026-10-18');
    expect(TestBed.inject(Router).url).toBe('/manage/ecm?date=2026-10-18');
  });

  it('opens standalone pages with one heading and page-specific statistics', async () => {
    const harness = await RouterTestingHarness.create();
    for (const view of ['overview', 'planner', 'call-packages', 'publishing', 'history']) {
      await harness.navigateByUrl('/manage/rota/' + view);
      await settle(harness);
      const element = harness.routeNativeElement!;
      expect(element.querySelectorAll('h1')).toHaveLength(1);
      expect(element.querySelector('.visits-section-links')).toBeNull();
      expect(element.querySelector('.rota-navigation')).toBeNull();
      expect(
        element.querySelectorAll('.roster-stat, .register-stat, .metrics .metric'),
      ).toHaveLength(['overview', 'planner'].includes(view) ? 6 : 4);
      expect(!!element.querySelector('.planner-list')).toBe(['overview', 'planner'].includes(view));
    }
  });

  it('filters roster rows using recorded monitoring and staffing', async () => {
    workspace.visits = [
      { ...rosterVisit(), id: 'cover' },
      {
        ...rosterVisit(),
        id: 'late',
        callName: 'Lunch call',
        state: 'Published',
        staffIds: ['carer'],
        liveAttendance: { state: 'missing-check-in', workers: [] },
      },
      {
        ...rosterVisit(),
        id: 'double',
        callName: 'Evening call',
        carers: 2,
        staffIds: ['carer', 'second'],
      },
    ];
    workspace.attendance_available = true;
    const harness = await RouterTestingHarness.create('/manage/rota/planner?from=2026-11-11');
    await settle(harness);
    const element = harness.routeNativeElement!;
    const selectAlert = (label: string) =>
      [...element.querySelectorAll<HTMLButtonElement>('.register-alert')]
        .find((alert) => alert.textContent?.includes(label))!
        .click();
    expect(TestBed.inject(AuthService).api).toHaveBeenCalledWith(
      expect.stringContaining('allocation_review=true'),
      undefined,
      undefined,
      undefined,
    );
    expect(element.querySelectorAll('.register-table tbody tr')).toHaveLength(3);
    selectAlert('1 late / at-risk visit');
    harness.detectChanges();
    expect(element.querySelectorAll('.register-table tbody tr')).toHaveLength(1);
    expect(element.querySelector('.register-table tbody')?.textContent).toContain('Lunch call');
    selectAlert('1 double-up visit');
    harness.detectChanges();
    expect(element.querySelectorAll('.register-table tbody tr')).toHaveLength(1);
    expect(element.querySelector('.register-table tbody')?.textContent).toContain('Evening call');
    selectAlert('1 unallocated visit');
    harness.detectChanges();
    expect(element.querySelectorAll('.register-table tbody tr')).toHaveLength(1);
    expect(element.querySelector('.register-table tbody')?.textContent).toContain('Morning care');
  });

  it('opens Add Visit for the selected date and service user', async () => {
    workspace.visits = [rosterVisit()];
    const harness = await RouterTestingHarness.create(
      '/manage/rota/smart-allocation?date=2026-11-11&visit=visit',
    );
    await settle(harness);
    const add =
      harness.routeNativeElement!.querySelector<HTMLAnchorElement>('a[href*="addVisit"]')!;
    expect(add.getAttribute('href')).toContain('client=client');
    add.click();
    await vi.waitFor(async () => {
      await settle(harness);
      const dialog = harness.routeNativeElement!.querySelector('[role="dialog"]');
      expect(dialog?.querySelector('h2')?.textContent).toContain('Create call');
      const endDate = dialog?.querySelector<HTMLInputElement>('input[name="callThrough"]');
      expect(endDate?.value).toBe('');
      expect(endDate?.required).toBe(false);
      expect(dialog?.querySelector('mat-select[aria-label="Service user"]')?.textContent).toContain(
        'Recorded person',
      );
      expect(dialog?.querySelector<HTMLInputElement>('input[type="date"]')?.value).toBe(
        '2026-11-11',
      );
    });
  });

  it.each([
    { repeat: true, end: '', path: '/call-packages' },
    { repeat: true, end: '2026-12-21', path: '/call-packages' },
    { repeat: false, end: '', path: '/visits' },
  ])('saves a call with repeat=$repeat and end date "$end"', async ({ repeat, end, path }) => {
    const harness = await RouterTestingHarness.create(
      '/manage/rota/planner?client=client&from=2026-12-11',
    );
    await settle(harness);
    const page = harness.routeNativeElement!;
    const create = Array.from(page.querySelectorAll('button')).find((button) =>
      /create call/i.test(button.textContent ?? ''),
    )!;
    create.click();
    await settle(harness);
    const dialog = page.querySelector('[role="dialog"]')!;
    const enter = (name: string, value: string) => {
      const input = dialog.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    if (!repeat) dialog.querySelector<HTMLInputElement>('input[name="repeatCall"]')!.click();
    else enter('callThrough', end);
    enter('oneOffName', 'Daily care');
    enter('oneOffStart', '08:00');
    enter('oneOffEnd', '08:30');
    dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await settle(harness);

    const api = vi.mocked(TestBed.inject(AuthService).api);
    const request = api.mock.calls.find(([url, , method]) => url.endsWith(path) && method === 'POST');
    expect(request?.[1]).toMatchObject(
      repeat
        ? { name: 'Daily care', beginsOn: '2026-12-11', endsOn: end || null, regularStaffIds: [] }
        : { name: 'Daily care', date: '2026-12-11' },
    );
  });

  it('reviews and assigns only the linked visit while preserving its existing carer', async () => {
    workspace.visits = [
      { ...rosterVisit(), id: 'other-visit' },
      { ...rosterVisit(), id: 'target-visit', carers: 2, staffIds: ['existing'] },
    ];
    const harness = await RouterTestingHarness.create(
      '/manage/rota/smart-allocation?date=2026-11-11&visit=target-visit',
    );
    await vi.waitFor(async () => {
      await settle(harness);
      expect(harness.routeNativeElement?.textContent).toContain(
        'Top recommendation: Eligible carer',
      );
    });
    const element = harness.routeNativeElement!;
    expect(element.querySelectorAll('h1')).toHaveLength(1);
    expect(element.textContent).toContain('3 visits this week');
    expect(element.querySelector('.score')?.textContent).toContain('96%');
    expect(element.querySelector('[aria-label="Assign Unavailable carer"]')).toBeNull();
    expect(element.querySelector('[aria-label="Assign Existing carer"]')).toBeNull();
    element.querySelector<HTMLInputElement>('[aria-label="Compare Eligible carer"]')!.click();
    element.querySelector<HTMLInputElement>('[aria-label="Compare Unavailable carer"]')!.click();
    harness.detectChanges();
    const button = (label: string) =>
      Array.from(element.querySelectorAll('button')).find((item) => {
        const copy = item.cloneNode(true) as HTMLButtonElement;
        copy.querySelectorAll('[aria-hidden="true"]').forEach((icon) => icon.remove());
        return copy.textContent?.trim() === label;
      })!;
    button('Compare (2)').click();
    harness.detectChanges();
    expect(element.querySelectorAll('tbody tr')).toHaveLength(2);
    const roster = harness.fixture.debugElement
      .query(By.css('cv-smart-allocation'))
      .injector.get(RosterApi);
    roster.raw.update((data) => structuredClone(data));
    harness.detectChanges();
    expect(button('Show all carers')).toBeDefined();
    element.querySelector<HTMLButtonElement>('[aria-label="Assign Eligible carer"]')!.click();
    harness.detectChanges();
    await settle(harness);
    const api = vi.mocked(TestBed.inject(AuthService).api);
    expect(api.mock.calls.some(([path]) => path.endsWith('/allocations'))).toBe(false);
    const reason = element.querySelector<HTMLTextAreaElement>('textarea')!;
    reason.value = 'Cover verified';
    reason.dispatchEvent(new Event('input'));
    harness.detectChanges();
    button('Confirm assignment').click();
    await settle(harness);
    expect(api).toHaveBeenCalledWith(
      '/companies/north/roster/allocations',
      {
        plans: [{ id: 'target-visit', etag: '"v1"', staffIds: ['existing', 'eligible'] }],
        reason: 'Cover verified',
      },
      'POST',
      expect.objectContaining({ 'Idempotency-Key': expect.any(String) }),
    );
    expect(workspace.visits[0].staffIds).toEqual([]);
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(element.textContent).toContain('2/2 carers assigned');
    });
  });

  it('expands the sidebar menu in the requested order and closes it with Escape', () => {
    TestBed.inject(Router).navigateByUrl('/');
    const fixture = TestBed.createComponent(ManagementLayout);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const toggle = element.querySelector<HTMLButtonElement>('.visits-submenu-toggle')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    fixture.detectChanges();
    const menu = element.querySelector('.visits-submenu')!;
    const links = Array.from(menu.querySelectorAll('a'));
    expect(links.map((link) => link.querySelector('span:last-child')?.textContent?.trim())).toEqual(
      [
        'Overview',
        'Roster & Allocations',
        'Smart Allocation',
        'Call packages',
        'Publishing',
        'History & audit',
      ],
    );
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/manage/rota/overview',
      '/manage/rota/planner',
      '/manage/rota/smart-allocation',
      '/manage/rota/call-packages',
      '/manage/rota/publishing',
      '/manage/rota/history',
    ]);
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(element.querySelector('.visits-submenu')).toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  it('updates call-package statistics from the refreshed server register', async () => {
    const harness = await RouterTestingHarness.create('/manage/rota/call-packages');
    await settle(harness);
    const service = harness.routeDebugElement!.query(By.directive(Rota)).injector.get(RosterApi);
    const count = workspace.calls.length;
    workspace.calls.push({ ...workspace.calls[0], id: 'second-call', name: 'Lunch care' });
    await service.refresh();
    await settle(harness);
    const metric = Array.from(harness.routeNativeElement!.querySelectorAll('.metric')).find(
      (item) => item.querySelector('h2')?.textContent === 'Active call packages',
    )!;
    expect(metric.querySelector('strong')?.textContent).toBe(String(count + 1));
  });
});
