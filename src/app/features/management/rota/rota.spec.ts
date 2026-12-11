import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSelectHarness } from '@angular/material/select/testing';
import { AuthService } from '../../../core/auth/auth.service';
import { ServiceUsersApi } from '../clients/service-users-api.service';
import { Rota } from './rota';
import { addDays, londonDate } from './rota.models';
import { rosterVisit, rosterWorkspace } from './roster.spec-fixtures';

async function settle(fixture: any) {
  for (let round = 0; round < 4; round++) {
    fixture.detectChanges();
    await fixture.whenStable();
    await Promise.resolve();
  }
  fixture.detectChanges();
}
describe('Connected rota screens', () => {
  let request: ReturnType<typeof vi.fn>, workspace: any;
  beforeEach(() => {
    workspace = rosterWorkspace();
    const selected = signal<any>(null);
    request = vi.fn(async (path: string, body?: any, method?: string) =>
      path.includes('/history')
        ? {
            company_id: 'north',
            count: path.includes('/history/audit')
              ? (workspace.audit || []).length
              : workspace.visits.length,
            next: null,
            previous: null,
            results: structuredClone(
              path.includes('/history/audit') ? workspace.audit || [] : workspace.visits,
            ),
            context: structuredClone({ ...workspace, visits: [], audit: [] }),
            meta: {
              revision: 'history-1',
              as_of: '2026-11-12T12:00:00Z',
              metrics: { visits: 27, completed: null, cancelled: 3, audit: 204 },
              training_options: [],
            },
          }
        : path.includes('/publishing?') || path.includes('/publishing/export?')
          ? {
              ...structuredClone(workspace),
              metrics: workspace.metrics ?? {
                drafts: workspace.visits.length,
                unallocated: 0,
                conflicts: 0,
                published: 0,
              },
              reviews: structuredClone(
                workspace.reviews ??
                  Object.fromEntries(
                    workspace.visits.map((v: any) => [
                      v.id,
                      { etag: v.etag, ready: v.state === 'Draft', issues: [] },
                    ]),
                  ),
              ),
              training_options: [],
            }
          : path.includes('/call-packages/workspace?')
            ? {
                company_id: 'north',
                count: workspace.calls.length,
                next: null,
                previous: null,
                results: structuredClone(workspace.calls),
                context: structuredClone(workspace),
                meta: {
                  revision: 'packages-v1',
                  metrics: {
                    active_clients: 1,
                    active_packages: workspace.calls.length,
                    regular_carers: 0,
                    priority_packages: 0,
                  },
                  training_options: [{ id: 'recorded-skill', name: 'Recorded training' }],
                },
              }
            : path.endsWith('/call-packages/call')
              ? { ...workspace.calls[0], tasks: 'Latest recorded instructions' }
              : method
                ? { company_id: 'north', ids: ['call'] }
                : structuredClone(workspace),
    );
    TestBed.configureTestingModule({
      imports: [Rota],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            api: request,
            currentUser: () => null,
            isAuthenticated: () => false,
            isSuperAdmin: () => false,
            profile: () => null,
          },
        },
        {
          provide: ServiceUsersApi,
          useValue: {
            scope: signal('north:actor'),
            companyId: signal('north'),
            allowed: () => true,
            access: { can: () => true },
            selected,
            error: signal(''),
            detail: vi.fn(async (id: string) =>
              selected.set({
                ...workspace.clients.find((c: any) => c.id === id),
                representative: { name: 'Recorded representative' },
              }),
            ),
          },
        },
      ],
    });
  });
  it('limits formatted call instructions to 50 words and opens the selected package', async () => {
    TestBed.inject(ActivatedRoute).snapshot.data = { rotaSection: 'call-packages' };
    const words = Array.from({ length: 52 }, (_, index) => `word${index + 1}`);
    workspace.calls[0].tasks = words.join(' ');
    workspace.calls[0].tasksHtml =
      `<p><strong>${words[0]}</strong> ${words.slice(1, 48).join(' ')}</p>` +
      `<ul><li><em>${words.slice(48).join(' ')}</em></li></ul>`;
    workspace.calls.push({
      ...workspace.calls[0],
      id: 'second-call',
      name: 'Lunch care',
      tasks: 'Legacy <instructions>',
      tasksHtml: '',
    });
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    (fixture.componentInstance as any).packageClient.set('client');
    await settle(fixture);
    const [morning, lunch] = fixture.nativeElement.querySelectorAll('.rota-call');
    const preview = morning.querySelector('cv-call-instructions');
    expect(preview.querySelector('strong').textContent).toBe('word1');
    expect(preview.querySelector('em').textContent).toBe('word49 word50…');
    expect(preview.textContent).not.toContain('word51');
    expect(lunch.querySelector('cv-call-instructions').textContent).toBe('Legacy <instructions>');

    morning.querySelector('.call-package-more').click();
    await settle(fixture);
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.querySelector('h2')?.textContent).toBe('Morning care');
    expect(dialog.textContent).toContain('Recorded person');
    expect(dialog.querySelector('cv-call-instructions em')?.textContent).toBe(
      'word49 word50 word51 word52',
    );
    expect(dialog.textContent).not.toContain('Lunch care');
    TestBed.inject(MatDialog).closeAll();
  });

  it('shows the same saved lifecycle status on call package cards and in their details', async () => {
    TestBed.inject(ActivatedRoute).snapshot.data = { rotaSection: 'call-packages' };
    const today = londonDate();
    const yesterday = addDays(today, -1);
    const tomorrow = addDays(today, 1);
    const cases = [
      { name: 'Ongoing care', beginsOn: tomorrow, endsOn: null, label: 'Active – Ongoing' },
      {
        name: 'Date-limited care',
        beginsOn: yesterday,
        endsOn: today,
        label: 'Active · Ends ' + today,
      },
      {
        name: 'Suspended care',
        beginsOn: yesterday,
        endsOn: null,
        suspendedFrom: today,
        suspendedThrough: today,
        label: 'Suspended',
      },
      { name: 'Ended care', beginsOn: addDays(today, -2), endsOn: yesterday, label: 'Ended' },
      { name: 'Inactive care', beginsOn: yesterday, endsOn: null, active: false, label: 'Inactive' },
    ];
    const source = workspace.calls[0];
    workspace.calls = [cases[4], cases[3], ...cases.slice(0, 3)].map(
      ({ label, ...schedule }, index) => ({ ...source, ...schedule, id: 'lifecycle-' + index }),
    );
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    (fixture.componentInstance as any).packageClient.set('client');
    await settle(fixture);

    const cards = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.rota-call'),
    );
    expect(cards.map((card) => card.querySelector('h4')?.textContent?.trim())).toEqual(
      cases.map(({ name }) => name),
    );
    for (const { name, label } of cases) {
      const card = cards.find((item) => item.querySelector('h4')?.textContent?.trim() === name)!;
      expect(card.querySelector('.package-tag')?.textContent?.trim()).toBe(label);
      expect(!!card.querySelector('.package-call-actions button[aria-label^="Edit"]')).toBe(
        label !== 'Inactive',
      );
      expect(!!card.querySelector('.package-call-actions .package-stop-button')).toBe(
        label !== 'Ended' && label !== 'Inactive',
      );
      card.querySelector<HTMLButtonElement>('.call-package-more')!.click();
      await settle(fixture);
      const dialog = TestBed.inject(MatDialog).openDialogs.at(-1)!;
      expect(
        document
          .getElementById(dialog.id)
          ?.querySelector('.package-details-grid dd')
          ?.textContent?.trim(),
      ).toBe(label);
      dialog.close();
      await settle(fixture);
    }
  });

  it.each([
    { action: 'Stop now', endpoint: 'close', immediate: true },
    { action: 'Schedule an end date', endpoint: 'close', immediate: undefined },
    { action: 'Suspend temporarily', endpoint: 'suspend', immediate: undefined },
  ])('opens a separate call package dialog for $action', async ({ action, endpoint, immediate }) => {
    TestBed.inject(ActivatedRoute).snapshot.data = { rotaSection: 'call-packages' };
    workspace.calls[0].beginsOn = londonDate();
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    (fixture.componentInstance as any).packageClient.set('client');
    await settle(fixture);
    const button = fixture.nativeElement.querySelector(
      '.package-call-actions .package-stop-button',
    ) as HTMLButtonElement;

    button.click();
    await settle(fixture);
    const dialog = document.querySelector<HTMLFormElement>('.package-lifecycle')!;
    expect(dialog.querySelector('h2')?.textContent).toBe('Stop recurring visits');
    expect(dialog.textContent).toContain('Morning care · Recorded person');
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    const loader = TestbedHarnessEnvironment.documentRootLoader(fixture);
    const timing = await loader.getHarness(MatSelectHarness.with({ selector: '[name="lifecycleAction"]' }));
    await timing.clickOptions({ text: action });
    const reason = await loader.getHarness(MatSelectHarness.with({ selector: '[name="lifecycleReason"]' }));
    await reason.clickOptions({ text: 'Service user request' });

    const endDate = addDays(londonDate(), 3);
    const date = dialog.querySelector<HTMLInputElement>('input[name="lifecycleEnd"]');
    expect(!!date).toBe(!immediate);
    if (date) {
      date.value = endDate;
      date.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const start = dialog.querySelector<HTMLInputElement>('input[name="lifecycleStart"]');
    expect(!!start).toBe(endpoint === 'suspend');
    if (start) {
      start.value = londonDate();
      start.dispatchEvent(new Event('input', { bubbles: true }));
    }
    dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await settle(fixture);

    expect(request).toHaveBeenCalledWith(
      expect.stringContaining('/call-packages/call/' + endpoint),
      {
        immediate,
        startsOn: start ? start.value : undefined,
        endsOn: date ? endDate : undefined,
        category: 'Service user request',
        detail: '',
      },
      'POST',
      expect.objectContaining({ 'If-Match': '"v1"' }),
    );
    const dialogs = TestBed.inject(MatDialog);
    await vi.waitFor(() => {
      expect(dialog.querySelector('[role="alert"]')?.textContent).toBeUndefined();
      expect(dialogs.openDialogs).toHaveLength(0);
    });
  });

  it('opens the same stop dialog from the recurring visit link', async () => {
    const route = TestBed.inject(ActivatedRoute);
    route.snapshot.data = { rotaSection: 'call-packages' };
    route.snapshot.queryParams = { client: 'client', callPackage: 'call' };
    workspace.calls[0].beginsOn = londonDate();
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);

    const dialog = document.querySelector<HTMLFormElement>('.package-lifecycle')!;
    expect(dialog.querySelector('h2')?.textContent).toBe('Stop recurring visits');
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    dialog.querySelector<HTMLButtonElement>('button[mat-dialog-close]')!.click();
    await settle(fixture);

    const dialogs = TestBed.inject(MatDialog);
    await vi.waitFor(() => expect(dialogs.openDialogs).toHaveLength(0));
    expect(request.mock.calls.some(([, , method]) => method === 'POST')).toBe(false);
  });

  it('sends rich and plain instructions when saving a new call package', async () => {
    TestBed.inject(ActivatedRoute).snapshot.data = { rotaSection: 'call-packages' };
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    const editor = fixture.componentInstance as any;
    editor.packageClient.set('client');
    await settle(fixture);
    await editor.open('call');
    fixture.detectChanges();
    const field = fixture.nativeElement.querySelector(
      '[role="textbox"][aria-label="Care tasks / instructions"]',
    ) as HTMLElement;
    expect(field).toBeTruthy();
    field.innerHTML = '<p><strong>Offer a drink</strong></p>';
    field.dispatchEvent(new Event('input'));
    await editor.save();
    const post = request.mock.calls.find(
      ([path, , method]) => path.endsWith('/call-packages') && method === 'POST',
    );
    expect(post?.[1]).toMatchObject({
      clientId: 'client',
      tasks: 'Offer a drink',
      tasksHtml: '<p><strong>Offer a drink</strong></p>',
    });
  });

  it('uses saved monitoring defaults for a new package without changing existing calls', async () => {
    TestBed.inject(ActivatedRoute).snapshot.data = { rotaSection: 'call-packages' };
    workspace.ecm = {
      lateMinutes: 6,
      riskMinutes: 15,
      missedMinutes: 30,
      styles: {
        'Morning care': {
          background: '#ffffff',
          color: '#000000',
          label: 'Morning',
          duration: 55,
          priority: 'High',
          skills: [],
          active: true,
        },
      },
    };
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    const editor = fixture.componentInstance as any;
    editor.packageClient.set('client');
    await settle(fixture);
    editor.call = { ...editor.call, name: 'Morning care', start: '08:00' };
    editor.callDefaults();
    expect(editor.call.end).toBe('08:55');
    expect(editor.call.priority).toBe('High');
    expect(editor.service.data().calls[0].end).toBe('08:30');
    fixture.destroy();
  });
  it('loads call-type defaults from the API and adds a new type', async () => {
    TestBed.inject(ActivatedRoute).snapshot.data = { rotaSection: 'call-packages' };
    const previous = request.getMockImplementation()! as (...args: any[]) => any;
    request.mockImplementation(async (path: string, body?: any, method?: string, headers?: any) => {
      if (path.endsWith('/ecm/call-types') && method !== 'POST')
        return {
          company_id: 'north',
          options: [
            {
              name: 'Morning call',
              background: '#eff6ff',
              color: '#1e40af',
              label: 'Morning',
              duration: 45,
              priority: 'High',
              skills: [],
              active: true,
            },
            {
              name: 'Night call',
              background: '#eff6ff',
              color: '#1e40af',
              label: 'Night',
              duration: 20,
              priority: 'Standard',
              skills: [],
              active: true,
            },
          ],
        };
      if (path.endsWith('/ecm/call-types'))
        return {
          company_id: 'north',
          name: body.name,
          style: {
            background: '#eff6ff',
            color: '#1e40af',
            label: body.name,
            duration: 30,
            priority: 'High',
            skills: [],
            active: true,
          },
        };
      return previous(path, body, method, headers);
    });
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    const editor = fixture.componentInstance as any;
    editor.packageClient.set('client');
    await settle(fixture);
    await editor.open('call');
    await settle(fixture);
    expect(editor.callTypes()).toContain('Night call');
    expect(editor.call.icon).toBe('morning.jpeg');
    editor.call.end = '';
    editor['applyOptionalEnd']();
    expect(editor.call.end).toBe('08:45');
    editor.setCallType('Night call');
    expect(editor.call.name).toBe('Night call');
    expect(editor.call.icon).toBe('');
    expect(editor.call.end).toBe('08:20');
    editor.setCallType(editor.callTypeAdd);
    expect(editor.call.name).toBe('Night call');
    editor.callTypeName = '   ';
    await editor.addCallType();
    expect(editor.callTypeError()).toBe('Enter a call type.');
    editor.setCallTypeName('Evening call');
    await editor.addCallType();
    await settle(fixture);
    expect(editor.call.name).toBe('Evening call');
    expect(editor.call.priority).toBe('High');
    expect(editor.call.end).toBe('08:30');
    expect(editor.callTypes()).toContain('Evening call');
    expect(request).toHaveBeenCalledWith(
      '/companies/north/ecm/call-types',
      { name: 'Evening call' },
      'POST',
      expect.objectContaining({ 'Idempotency-Key': expect.any(String) }),
    );
    fixture.destroy();
  });
  it('finds a service user by reference and adds calls from the selected package panel', async () => {
    TestBed.inject(ActivatedRoute).snapshot.data = { rotaSection: 'call-packages' };
    workspace.clients.push({
      ...workspace.clients[0],
      id: 'other-client',
      name: 'Another person',
      reference: 'SU-2',
    });
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.package-add-call')).toBeNull();
    const search = root.querySelector<HTMLInputElement>(
      'input[aria-label="Search service users"]',
    )!;
    search.value = ' SU-1 ';
    search.dispatchEvent(new Event('input'));
    await settle(fixture);
    const [person] = Array.from(root.querySelectorAll<HTMLButtonElement>('.package-person-select'));
    expect(root.querySelectorAll('.package-person-select')).toHaveLength(1);
    person.click();
    await settle(fixture);
    expect(person.getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelector('#selected-call-packages-title')?.textContent?.trim()).toBe(
      'Recorded person',
    );
    expect(root.querySelector('.rota-call-list')?.textContent).toContain('Recorded instructions');
    expect(root.querySelector('.rota-workflows')).toBeNull();
    root.querySelector<HTMLButtonElement>('.package-add-call')!.click();
    await settle(fixture);
    expect((fixture.componentInstance as any).call.clientId).toBe('client');
    expect(root.querySelector('[role="dialog"] #rota-modal-title')?.textContent?.trim()).toBe(
      'Call package',
    );
  });
  it('shows an open check-in independently of the second carer in visit history', async () => {
    TestBed.inject(ActivatedRoute).snapshot.data = { rotaSection: 'history' };
    workspace.visits = [
      {
        ...rosterVisit(),
        date: '2025-01-01',
        state: 'Published',
        carers: 2,
        staffIds: ['worker', 'other-worker'],
        attendance: [{ personId: 'worker', start: '2025-01-01T08:00:00Z', end: null }],
      },
    ];
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    const editor = fixture.componentInstance as any;
    editor.selected.set('visit');
    await settle(fixture);
    const details = fixture.nativeElement.querySelector('.rota-detail-body');
    expect(details.textContent).toContain('Awaiting check-out');
    expect(details.textContent).toContain('No check-in recorded');
  });
  it('uses historical sources with an open start date and server counts, and retains dates when opening audit', async () => {
    TestBed.inject(ActivatedRoute).snapshot.data = { rotaSection: 'history' };
    workspace.visits = [{ ...rosterVisit(), date: '2025-01-01', staffIds: ['worker'] }];
    workspace.audit = [
      {
        id: 'new',
        clientId: 'client',
        userId: 'actor',
        at: '2026-11-12T12:00:00Z',
        user: 'Recorded actor',
        action: 'Visit published',
        detail: 'Reviewed',
      },
      {
        id: 'old',
        clientId: 'client',
        userId: 'actor',
        at: '2026-11-11T12:00:00Z',
        user: 'Recorded actor',
        action: 'Visits planned',
        detail: 'Planned',
      },
    ];
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    const editor = fixture.componentInstance as any;
    expect(editor.from()).toBe('');
    expect(editor.filtered()).toHaveLength(1);
    editor.toggleVisit('visit');
    expect(editor.selectedIds()).toEqual([]);
    expect(fixture.nativeElement.querySelector('.rota-register input[type="checkbox"]')).toBeNull();
    expect(editor.sectionStats().map((s: any) => s.value)).toEqual([27, '—', 3, 204]);
    expect(request.mock.calls.every((call) => !call[0].includes('/roster?'))).toBe(true);
    editor.from.set('2025-01-01');
    await settle(fixture);
    editor.choose('Audit');
    await settle(fixture);
    expect(editor.from()).toBe('2025-01-01');
    expect(request.mock.calls.at(-1)![0]).toContain('/history/audit?');
    expect(request.mock.calls.at(-1)![0]).toContain('start=2025-01-01');
    expect(editor.audit().map((event: any) => event.id)).toEqual(['new', 'old']);
    expect(fixture.nativeElement.textContent).toContain('Recorded actor');
  });
  it('fetches the latest call and opens a prefilled branded popup', async () => {
    TestBed.inject(ActivatedRoute).snapshot.data = { rotaSection: 'call-packages' };
    workspace.calls[0].icon = 'personal-care.jpeg';
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    const editor = fixture.componentInstance as any;
    await editor.open('call', 'call');
    fixture.detectChanges();
    expect(editor.call.tasks).toBe('Latest recorded instructions');
    const icon = await TestbedHarnessEnvironment.loader(fixture).getHarness(
      MatSelectHarness.with({ selector: '[name="callIcon"]' }),
    );
    expect(await icon.getValueText()).toBe('Personal Care');
    expect(await icon.isOpen()).toBe(false);
    await icon.open();
    expect(await icon.getOptions()).toHaveLength(30);
    await icon.clickOptions({ text: 'Tea Call' });
    expect(editor.call.icon).toBe('tea.jpeg');
    expect(await icon.getValueText()).toBe('Tea Call');
    expect(await (await icon.host()).getAttribute('aria-expanded')).toBe('false');
    expect(
      fixture.nativeElement.querySelector('[role="dialog"].service-user-popup'),
    ).not.toBeNull();
    expect(request.mock.calls.some((c) => c[0].endsWith('/call-packages/call'))).toBe(true);
    await editor.save();
    const saved = request.mock.calls.find(
      ([path, , method]) => path.endsWith('/call-packages/call') && method === 'PATCH',
    );
    expect(saved?.[1]).toMatchObject({ icon: 'tea.jpeg' });
  });
  it('uses the existing planner when starting allocations from publishing', async () => {
    TestBed.inject(ActivatedRoute).snapshot.data = { rotaSection: 'publishing' };
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    await (fixture.componentInstance as any).open('allocation');
    expect(navigate).toHaveBeenCalledWith(['/manage/rota/planner'], {
      queryParams: { plan: 'true', client: null },
    });
  });
  it('shows backend errors without retaining a successful-looking register', async () => {
    request.mockRejectedValue(new Error('Roster unavailable'));
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    expect(fixture.nativeElement.textContent).toContain('Roster unavailable');
    expect(fixture.nativeElement.textContent).not.toContain('Recorded person');
  });
  it('uses database training options and source packages for call defaults', async () => {
    TestBed.inject(ActivatedRoute).snapshot.data = { rotaSection: 'call-packages' };
    workspace.calls[0].skills = ['retained-requirement'];
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    const editor = fixture.componentInstance as any;
    editor.packageClient.set('client');
    await settle(fixture);
    expect(editor.courses).toContainEqual({ id: 'recorded-skill', title: 'Recorded training' });
    expect(editor.courses).toContainEqual({
      id: 'retained-requirement',
      title: 'retained-requirement',
    });
    expect(editor.callTypes()).toEqual(['Morning care']);
    expect(editor.sectionStats()[1].value).toBe(1);
    expect(request.mock.calls.every((call) => !/roster\?start=/.test(call[0]))).toBe(true);
  });
  it('clears stale package forms when the selected service user changes', async () => {
    TestBed.inject(ActivatedRoute).snapshot.data = { rotaSection: 'call-packages' };
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    const editor = fixture.componentInstance as any;
    editor.packageClient.set('client');
    await settle(fixture);
    await editor.open('call', 'call');
    expect(editor.modal()).toBe('call');
    editor.packageClient.set('');
    await settle(fixture);
    expect(editor.modal()).toBe('');
    expect(editor.call.tasks).toBe('');
  });
  function publishingVisits() {
    const ready = { ...rosterVisit(), id: 'ready', date: londonDate(), staffIds: ['worker'] };
    const blocked = { ...rosterVisit(), id: 'blocked', date: londonDate() };
    workspace.visits = [ready, blocked];
    workspace.reviews = {
      ready: { etag: '"v1"', ready: true, issues: [] },
      blocked: {
        etag: '"v1"',
        ready: false,
        issues: ['Current accepted medication training evidence is required.'],
      },
    };
    TestBed.inject(ActivatedRoute).snapshot.data = { rotaSection: 'publishing' };
    return { ready, blocked };
  }
  it('renders server publishing counts and evidence issues and selects only ready drafts', async () => {
    const { blocked } = publishingVisits();
    workspace.metrics = { drafts: 12, unallocated: 3, conflicts: 2, published: 9 };
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    const editor = fixture.componentInstance as any;
    expect(editor.sectionStats()[0].value).toBe(12);
    const boxes = fixture.nativeElement.querySelectorAll('tbody input[type="checkbox"]');
    expect(boxes[0].disabled).toBe(false);
    expect(boxes[1].disabled).toBe(true);
    editor.toggleAll();
    expect(editor.selectedIds()).toEqual(['ready']);
    editor.view(blocked);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'Current accepted medication training evidence is required.',
    );
  });
  it('retries the default publishing range and distinguishes load failure from an empty result', async () => {
    publishingVisits();
    request.mockRejectedValueOnce(new Error('Connection temporarily unavailable'));
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    const host: HTMLElement = fixture.nativeElement;
    const editor = fixture.componentInstance as any;
    const originalRequest = request.mock.calls[0][0];
    const range = new URLSearchParams(originalRequest.split('?')[1]);
    expect(range.get('start')).toBe(londonDate());
    expect(range.get('end')).toBe(addDays(londonDate(), 30));
    expect(host.querySelector('.rota-register .count')).toBeNull();
    expect(host.textContent).not.toContain('No visits in this view');
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      'Could not load Publishing',
    );
    editor.query.set('Morning');
    editor.clientFilter.set('client');
    editor.staffFilter.set('worker');
    const retry = Array.from(host.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Retry loading visits'),
    )!;
    retry.click();
    await settle(fixture);
    expect(request.mock.calls.at(-1)?.[0]).toBe(originalRequest);
    expect(editor.query()).toBe('Morning');
    expect(editor.clientFilter()).toBe('client');
    expect(editor.staffFilter()).toBe('worker');
    expect(host.textContent).not.toContain('Could not load Publishing');
    expect(host.querySelector('.rota-register .count')?.textContent?.trim()).toBe('1');
    editor.query.set('No matching visit');
    await settle(fixture);
    expect(host.textContent).toContain('No visits in this view');
  });
  it('only reloads visits when publication succeeded but the following read failed', async () => {
    publishingVisits();
    const normal = request.getMockImplementation()! as (
      path: string,
      body?: unknown,
      method?: string,
    ) => Promise<unknown>;
    let failRead = false;
    request.mockImplementation(async (path: string, body?: unknown, method?: string) => {
      if (path.endsWith('/publish') && method === 'POST') {
        workspace.visits[0] = { ...workspace.visits[0], state: 'Published', etag: '"v2"' };
        workspace.reviews.ready = { etag: '"v2"', ready: false, issues: [] };
        failRead = true;
        return { company_id: 'north', ids: ['ready'] };
      }
      if (failRead && path.includes('/publishing?')) {
        failRead = false;
        throw new Error('Temporary refresh failure');
      }
      return normal(path, body, method);
    });
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    const editor = fixture.componentInstance as any;
    editor.toggleVisit('ready');
    await editor.publish();
    await settle(fixture);
    expect(fixture.nativeElement.textContent).toContain('The change was saved');
    expect(fixture.nativeElement.textContent).not.toContain('No visits in this view');
    editor.retryPublishing();
    await settle(fixture);
    await editor.publish();
    expect(request.mock.calls.filter(([path]) => path.endsWith('/publish'))).toHaveLength(1);
    expect(editor.selectedIds()).toEqual([]);
    expect(editor.filtered().some((visit: any) => visit.id === 'ready')).toBe(false);
  });
  it('keeps reviewed ETags on publication and reloads stale drafts for a new review', async () => {
    publishingVisits();
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    const editor = fixture.componentInstance as any;
    editor.toggleVisit('ready');
    workspace.visits[0].etag = '"v2"';
    workspace.visits[0].version = 2;
    workspace.reviews.ready.etag = '"v2"';
    const original = request.getMockImplementation()! as (
      path: string,
      body?: any,
      method?: string,
    ) => Promise<any>;
    request.mockImplementation(async (path: string, body?: any, method?: string) => {
      if (path.endsWith('/publish') && method === 'POST')
        throw Object.assign(new Error('This draft changed. Review it again.'), { status: 412 });
      return original(path, body, method);
    });
    await editor.publish();
    await settle(fixture);
    const publication = request.mock.calls.find((call) => call[0].endsWith('/publish'))!;
    expect(publication[1].visits).toEqual([{ id: 'ready', etag: '"v1"' }]);
    expect(editor.selectedIds()).toEqual([]);
    expect(editor.error()).toContain('Review it again');
    expect(request.mock.calls.at(-1)![0]).toContain('/publishing?');
  });
  it('drops hidden selections and keeps the published tab free of draft filters', async () => {
    publishingVisits();
    workspace.visits[1].state = 'Published';
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    const editor = fixture.componentInstance as any;
    editor.toggleVisit('ready');
    editor.query.set('No matching visits');
    await settle(fixture);
    expect(editor.selectedIds()).toEqual([]);
    editor.choose('Published');
    await settle(fixture);
    expect(editor.filtered().map((v: any) => v.id)).toEqual(['blocked']);
  });
  it('requires an entered travel buffer and does not turn an unknown rule into zero', async () => {
    publishingVisits();
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    const editor = fixture.componentInstance as any;
    expect(editor.travel).toBeNull();
    await editor.saveTravel();
    expect(editor.error()).toContain('Enter a travel buffer');
    expect(request.mock.calls.some((call) => call[2] === 'PATCH')).toBe(false);
  });
  it('blocks publishing when source readiness is unavailable and labels attendance honestly', async () => {
    publishingVisits();
    workspace.attendance_available = false;
    workspace.metrics = { drafts: 1, unallocated: 0, conflicts: null, published: 1 };
    workspace.reviews.ready = {
      etag: '"v1"',
      ready: null,
      issues: ['Attendance sources are unavailable.'],
    };
    workspace.visits[1].state = 'Published';
    workspace.visits[1].staffIds = ['worker'];
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    const editor = fixture.componentInstance as any;
    editor.toggleAll();
    await editor.publish();
    expect(editor.selectedIds()).toEqual([]);
    expect(editor.sectionStats()[2].value).toBe('—');
    expect(request.mock.calls.some((call) => call[0].endsWith('/publish'))).toBe(false);
    editor.choose('Published');
    await settle(fixture);
    expect(fixture.nativeElement.textContent).toContain('Attendance unavailable');
  });
  it('reloads a stale travel rule for review before another save', async () => {
    publishingVisits();
    workspace.travelMinutes = 20;
    workspace.settings_etag = '"v1"';
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    const editor = fixture.componentInstance as any;
    editor.travel = 25;
    workspace.travelMinutes = 30;
    workspace.settings_etag = '"v2"';
    const original = request.getMockImplementation()! as (
      path: string,
      body?: any,
      method?: string,
    ) => Promise<any>;
    request.mockImplementation(async (path: string, body?: any, method?: string) => {
      if (path.endsWith('/settings') && method === 'PATCH')
        throw Object.assign(new Error('This rule changed. Review it again.'), { status: 412 });
      return original(path, body, method);
    });
    await editor.saveTravel();
    await settle(fixture);
    expect(editor.error()).toContain('Review it again');
    expect(editor.travel).toBe(30);
    expect(request.mock.calls.at(-1)![0]).toContain('/publishing?');
    request.mockImplementation(original);
    editor.travel = 15;
    await editor.saveTravel();
    const edits = request.mock.calls.filter((call) => call[2] === 'PATCH');
    expect((edits[1] as any)[3]['If-Match']).toBe('"v2"');
  });
  it('does not publish a hidden draft while a filter update is waiting to render', async () => {
    publishingVisits();
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    const editor = fixture.componentInstance as any;
    editor.toggleVisit('ready');
    editor.query.set('No matching visit');
    await editor.publish();
    expect(request.mock.calls.some((call) => call[0].endsWith('/publish'))).toBe(false);
  });
  it('clears the previous workspace travel rule when the next workspace cannot load', async () => {
    publishingVisits();
    workspace.travelMinutes = 20;
    const fixture = TestBed.createComponent(Rota);
    await settle(fixture);
    const editor = fixture.componentInstance as any;
    expect(editor.travel).toBe(20);
    request.mockRejectedValue(new Error('Next workspace unavailable'));
    const records = TestBed.inject(ServiceUsersApi) as any;
    records.companyId.set('south');
    records.scope.set('south:actor');
    await settle(fixture);
    expect(editor.travel).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('20 min travel buffer');
  });
});
