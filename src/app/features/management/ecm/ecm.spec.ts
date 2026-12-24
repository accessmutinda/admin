import { CompanyAccessService } from '../../../core/access/company-access.service';
import { RotaService } from '../rota/rota.service';
import { PayrollService } from '../payroll/payroll.service';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { WorkspaceService } from '../../../core/auth/workspace.service';
import { DEMO_USER } from '../../../demo/business-fixtures';
import { rosterVisit } from '../rota/roster.spec-fixtures';
import { Ecm } from './ecm';
import { EcmService } from './ecm.service';
import { EcmLiveTimeline } from './ecm-live-timeline';
import { EcmBoardRow, recordedLocations } from './ecm-board-views';
import {
  AttendanceLocation,
  MonitoredVisit,
  WorkerMonitoring,
  monitoringInProgress,
  monitoringNeedsAttention,
  visitMonitoring,
} from './ecm-attendance-monitoring';

describe('ECM timeline attendance provenance', () => {
  const verified: AttendanceLocation = {
    state: 'verified',
    latitude: null,
    longitude: null,
    accuracyMetres: null,
    distanceMetres: 5,
    permittedMetres: 100,
  };
  const completed: WorkerMonitoring = {
    personId: 'worker',
    name: 'Care worker',
    state: 'completed',
    checkInAt: '2026-12-10T08:00:00Z',
    checkOutAt: '2026-12-10T08:30:00Z',
    arrival: 'on-time',
    arrivalOffsetMinutes: 0,
    actualMinutes: 30,
    checkInLocation: verified,
    checkOutLocation: verified,
  };

  it('renders and announces independent completion, arrival and source from each attendance record', () => {
    const corrected: WorkerMonitoring = {
      ...completed,
      manualCorrection: true,
      checkInAt: '2026-12-10T08:08:00Z',
      arrival: 'slightly-late',
      arrivalOffsetMinutes: 8,
      checkInLocation: null,
      checkOutLocation: null,
      originalAttendance: {
        checkInAt: completed.checkInAt!,
        checkOutAt: completed.checkOutAt,
        checkInLocation: null,
        checkOutLocation: verified,
      },
    };
    const row = (id: string, worker: WorkerMonitoring): EcmBoardRow => ({
      v: { ...rosterVisit(), id, clientId: id, date: '2026-12-10' },
      monitoring: { state: worker.state, plannedMinutes: 30, concerns: [], workers: [worker] },
    });
    const rows = [
      row('corrected', corrected),
      row('gps', completed),
      row('gps-review', { ...completed, checkInLocation: null }),
      row('missing', {
        ...completed,
        state: 'missing-check-in',
        checkInAt: null,
        checkOutAt: null,
        arrival: null,
        arrivalOffsetMinutes: null,
        actualMinutes: null,
        checkInLocation: null,
        checkOutLocation: null,
      }),
    ];
    const fixture = TestBed.createComponent(EcmLiveTimeline);
    fixture.componentRef.setInput('rows', rows);
    fixture.componentRef.setInput('date', '2026-12-10');
    fixture.componentRef.setInput('now', Date.parse('2026-12-10T10:00:00Z'));
    fixture.detectChanges();
    const cards = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.timeline-card'),
    );
    const expected = [
      ['Completed', '8 min late', 'Manually verified'],
      ['Completed', 'On schedule', 'GPS verified'],
      ['Completed', 'On schedule', 'GPS needs review'],
      ['Missing check-in', 'GPS awaiting attendance'],
    ];
    expect(cards).toHaveLength(expected.length);
    cards.forEach((card, index) => {
      for (const label of expected[index]) {
        expect(card.textContent).toContain(label);
        expect(card.getAttribute('aria-label')).toContain(label);
      }
    });
    expect(cards[0].textContent).not.toContain('GPS needs review');
    expect(cards[0].getAttribute('aria-label')).not.toContain('GPS verified');
    expect(cards[3].textContent).not.toMatch(/GPS needs review|On schedule|Confirmed missed/);
    expect(recordedLocations(rows[0])).toEqual([]);
    expect(recordedLocations(rows[1])).toEqual([verified, verified]);
    expect(recordedLocations(rows[2])).toEqual([null, verified]);
    expect(recordedLocations(rows[3])).toEqual([]);
  });
});

describe('ECM date rollover', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-07T22:59:59Z'));
    TestBed.configureTestingModule({ imports: [Ecm], providers: [provideRouter([])] });
    const auth = TestBed.inject(AuthService);
    const company = signal('lqcs');
    (auth as any).accessExpiresAt = Date.now() + 3_600_000;
    vi.spyOn(auth, 'isAuthenticated').mockReturnValue(true);
    vi.spyOn(auth, 'profile').mockImplementation(
      () => ({ company_id: company(), company_entry_state: 'ready' }) as any,
    );
    vi.spyOn(auth, 'canAccessCompany').mockReturnValue(true);
    vi.spyOn(auth, 'api').mockResolvedValue({} as never);
    vi.spyOn(auth, 'selectWorkspace').mockImplementation(async (id) => {
      company.set(id);
    });
    vi.spyOn(TestBed.inject(CompanyAccessService), 'refresh').mockResolvedValue();
    const rota = TestBed.inject(RotaService),
      payroll = TestBed.inject(PayrollService);
    vi.spyOn(rota, 'can').mockImplementation((action) => rota.permissions().includes(action));
    vi.spyOn(payroll, 'can').mockImplementation((action) => payroll.permissions().includes(action));
    TestBed.inject(WorkspaceService).switchWorkspace('lqcs');
    vi.spyOn(auth, 'currentUser').mockReturnValue({ ...DEMO_USER, roleCode: 'CA' });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });
  it('opens the linked booking once and selects its second worker for correction', () => {
    const visit = {
      ...rosterVisit(),
      state: 'Published' as const,
      date: '2026-10-06',
      staffIds: ['worker-a', 'worker-b'],
      carers: 2,
    };
    vi.spyOn(TestBed.inject(ActivatedRoute).snapshot, 'queryParamMap', 'get').mockReturnValue(
      convertToParamMap({ date: visit.date, booking: visit.id, worker: 'worker-b' }),
    );
    const rota = TestBed.inject(RotaService);
    vi.spyOn(rota, 'data').mockReturnValue({ ...rota.data(), visits: [visit] });
    vi.mocked(rota.can).mockReturnValue(true);
    const loadedAt = signal('');
    Object.assign(TestBed.inject(EcmService), {
      connected: true,
      loadedAt,
      records: { allowed: () => false, access: { can: () => false } },
      trainingOptions: () => [],
      loading: () => false,
      error: () => '',
      canCaptureEvidence: () => false,
      connect: vi.fn(),
      selectDate: vi.fn(),
      scope: () => 'qa',
      can: () => true,
      beginEdit: vi.fn(),
      endEdit: vi.fn(),
    });
    const fixture = TestBed.createComponent(Ecm);
    const board = fixture.componentInstance as unknown as {
      modal(): string;
      selected(): string;
      close(): void;
      open(kind: string): void;
      correction: { personId: string };
    };
    loadedAt.set('2026-10-06T15:00:00Z');
    fixture.detectChanges();
    expect(board.selected()).toBe(visit.id);
    expect(board.modal()).toBe('Visit details');
    board.open('Correct attendance');
    expect(board.correction.personId).toBe('worker-b');
    board.close();
    loadedAt.set('2026-10-06T15:01:00Z');
    fixture.detectChanges();
    expect(board.modal()).toBe('');
    fixture.destroy();
  });

  it('ticks the clock in seconds and keeps the update time until a manual or automatic refresh', () => {
    const fixture = TestBed.createComponent(Ecm);
    const board = fixture.componentInstance as unknown as {
      now(): number;
      refreshed(): number;
      time(value: string, seconds?: boolean): string;
      refresh(): void;
    };
    expect(board.time(board.now().toString(), true)).toBe('23:59:59');
    expect(board.time(board.now().toString())).toBe('23:59');
    vi.advanceTimersByTime(1000);
    expect(board.time(board.now().toString(), true)).toBe('00:00:00');
    expect(board.time(board.refreshed().toString(), true)).toBe('23:59:59');
    board.refresh();
    expect(board.time(board.refreshed().toString(), true)).toBe('00:00:00');
    vi.advanceTimersByTime(180000);
    expect(board.time(board.refreshed().toString(), true)).toBe('00:03:00');
    fixture.destroy();
  });
  it('rolls the current board forward at UK midnight while retaining a historical selection', () => {
    const fixture = TestBed.createComponent(Ecm);
    const board = fixture.componentInstance as unknown as {
      date: { (): string; set(value: string): void };
    };
    expect(board.date()).toBe('2026-10-07');
    vi.advanceTimersByTime(2000);
    expect(board.date()).toBe('2026-10-08');
    board.date.set('2026-10-06');
    vi.setSystemTime(new Date('2026-10-09T00:00:00Z'));
    vi.advanceTimersByTime(1000);
    expect(board.date()).toBe('2026-10-06');
    fixture.destroy();
  });

  it('shows completed calls by default and keeps double-up GPS and absent attendance separate', () => {
    const draft: MonitoredVisit = {
      ...rosterVisit(),
      date: '2026-10-07',
      state: 'Published',
      clientName: 'Double-up service user',
      staffIds: ['carer-a', 'carer-b'],
      carers: 2,
      attendance: [{ personId: 'carer-a', start: '2026-10-07T07:01:00Z', end: '' }],
    };
    const fallback = visitMonitoring(
      draft,
      Date.parse('2026-10-07T07:18:00Z'),
      { lateMinutes: 5, riskMinutes: 15, missedMinutes: 30 },
      (id) => (id === 'carer-a' ? 'First worker' : 'Second worker'),
    );
    draft.monitoring = {
      ...fallback,
      workers: [
        {
          ...fallback.workers[0],
          state: 'completed',
          checkOutAt: '2026-10-07T07:15:00Z',
          checkInLocation: {
            latitude: 51.5,
            longitude: -0.1,
            accuracyMetres: 8,
            distanceMetres: 212,
            permittedMetres: 100,
            state: 'outside-permitted-distance',
          },
        },
        fallback.workers[1],
      ],
    };
    const completed: MonitoredVisit = {
      ...draft,
      id: 'completed',
      clientName: 'Completed service user',
      carers: 1,
      staffIds: ['carer-a'],
      monitoring: {
        state: 'completed',
        plannedMinutes: 30,
        concerns: [],
        workers: [
          {
            ...fallback.workers[0],
            state: 'completed',
            checkOutAt: '2026-10-07T07:31:00Z',
            actualMinutes: 30,
          },
        ],
      },
    };
    const rota = TestBed.inject(RotaService);
    vi.spyOn(rota, 'data').mockReturnValue({ ...rota.data(), visits: [draft, completed] });
    vi.mocked(rota.can).mockReturnValue(true);
    const fixture = TestBed.createComponent(Ecm);
    fixture.detectChanges();
    const register = fixture.nativeElement.querySelector(
      'table[aria-label="Live visit register"]',
    ) as HTMLElement;
    expect(register.querySelectorAll('tbody')).toHaveLength(2);
    expect(register.textContent).toContain('Completed service user');
    expect(register.textContent).toContain('First worker');
    expect(register.textContent).toContain('Second worker');
    expect(register.textContent).toContain('Waiting for another required carer');
    const completedCard = fixture.nativeElement.querySelector(
      '.ecm-board-stat[data-status="teal"] strong',
    ) as HTMLElement;
    expect(completedCard.textContent).toBe('1');

    const map = register.querySelector<HTMLButtonElement>('.ecm-location-link');
    expect(map?.textContent).toContain('Outside permitted distance');
    map?.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="dialog"]').textContent).toContain('212 m');
    fixture.destroy();
  });

  it.each([
    { view: 'exceptions', element: 'table[aria-label="Attendance exceptions"]' },
    { view: 'double-up', element: 'table[aria-label="Double-up and high-risk visits"]' },
    { view: 'timeline', element: '[aria-label="Planned and actual visits timeline"]' },
  ])('shows independent double-up attendance in the $view view', ({ view, element }) => {
    const route = TestBed.inject(ActivatedRoute);
    route.snapshot.data = { ecmView: view };
    vi.spyOn(route.snapshot, 'queryParamMap', 'get').mockReturnValue(
      convertToParamMap({ date: '2026-10-06' }),
    );
    const visit: MonitoredVisit = {
      ...rosterVisit(),
      date: '2026-10-06',
      state: 'Published',
      start: '08:00',
      end: '08:30',
      clientName: 'Two-worker service user',
      staffIds: ['carer-a', 'carer-b'],
      carers: 2,
      attendance: [
        { personId: 'carer-a', start: '2026-10-06T06:52:00Z', end: '2026-10-06T07:28:00Z' },
      ],
    };
    visit.monitoring = visitMonitoring(
      visit,
      Date.parse('2026-10-06T07:32:00Z'),
      { earlyMinutes: 5, lateMinutes: 5, riskMinutes: 15, missedMinutes: 30 },
      (id) => (id === 'carer-a' ? 'First worker' : 'Second worker'),
    );
    const rota = TestBed.inject(RotaService);
    vi.spyOn(rota, 'data').mockReturnValue({ ...rota.data(), visits: [visit] });
    vi.mocked(rota.can).mockReturnValue(true);
    const fixture = TestBed.createComponent(Ecm);
    fixture.detectChanges();
    const register = (fixture.nativeElement as HTMLElement).querySelector(element);
    expect(register?.textContent).toContain('Two-worker service user');
    expect(register?.textContent).toContain('First worker');
    expect(register?.textContent).toContain('Second worker');
    expect(register?.textContent).toContain('07:52');
    expect(register?.textContent).toContain('08:28');
    if (view === 'exceptions') expect(register?.textContent).toContain('-8 min');
    if (view === 'timeline') {
      register?.querySelector<HTMLButtonElement>('.timeline-card')?.click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeTruthy();
    }
    fixture.destroy();
  });
});

describe('ECM attendance presentation', () => {
  const rules = { earlyMinutes: 5, lateMinutes: 5, riskMinutes: 15, missedMinutes: 30 };
  const visit: MonitoredVisit = {
    ...rosterVisit(),
    date: '2026-10-07',
    state: 'Published',
    start: '08:00',
    end: '08:30',
    staffIds: ['carer-a', 'carer-b'],
    carers: 2,
  };
  const name = (id: string) => id;

  it('keeps an investigated missed visit separate from a missing check-in', () => {
    const missing = visitMonitoring(visit, Date.parse('2026-10-07T07:35:00Z'), rules, name);
    expect(missing.state).toBe('missing-check-in');
    const confirmation = { ...missing, state: 'confirmed-missed' } as const;
    expect(visitMonitoring({ ...visit, monitoring: confirmation }, 0, rules, name)).toBe(
      confirmation,
    );
  });

  it('retains an independently actionable missing check-out', () => {
    const monitoring = visitMonitoring(
      {
        ...visit,
        attendance: [
          { personId: 'carer-a', start: '2026-10-07T06:49:00Z', end: '' },
          { personId: 'carer-b', start: '2026-10-07T07:06:00Z', end: '2026-10-07T07:29:00Z' },
        ],
      },
      Date.parse('2026-10-07T08:05:00Z'),
      rules,
      name,
    );
    expect(monitoring.state).toBe('missing-check-out');
    expect(monitoring.workers[0].arrival).toBe('early');
    expect(monitoring.workers[1].arrival).toBe('slightly-late');
    expect(monitoring.workers[1].actualMinutes).toBe(23);
    expect(monitoringNeedsAttention(monitoring)).toBe(true);
    expect(monitoringInProgress(monitoring)).toBe(false);
  });
});
