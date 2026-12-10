import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { EcmWallboard } from './ecm-wallboard';
import { EcmService } from './ecm.service';
import { emptyEcm } from './ecm.models';
import { RotaVisit, londonInstant } from '../rota/rota.models';
import { ManagementStore } from '../shared/management.store';
import type { MonitoredVisit, WorkerMonitoring } from './ecm-attendance-monitoring';

const visit = (id: string, changes: Partial<RotaVisit> = {}): RotaVisit => ({
  id,
  callId: 'call',
  clientId: id,
  clientName: `Client ${id}`,
  address: 'Private address',
  callName: 'Morning call',
  date: '2026-10-07',
  start: '08:00',
  end: '08:45',
  carers: 1,
  skills: [],
  tasks: 'Private care task',
  staffIds: ['carer'],
  allocation: 'Regular',
  state: 'Published',
  priority: 'Standard',
  attendance: [],
  exception: '',
  ...changes,
});

describe('ECM TV wallboard', () => {
  const data = signal({ visits: [] as RotaVisit[], clients: [] });
  const canView = signal(true);
  const ecm = signal(emptyEcm());
  const setup = () => {
    const fixture = TestBed.createComponent(EcmWallboard);
    fixture.detectChanges();
    return { fixture, board: fixture.componentInstance as any };
  };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-07T07:20:00Z'));
    canView.set(true);
    ecm.set(emptyEcm());
    data.set({
      visits: Array.from({ length: 48 }, (_, i) =>
        visit(String(i), i % 3 === 0 ? { carers: 2, staffIds: ['carer', 'second'] } : {}),
      ),
      clients: [],
    });
    TestBed.configureTestingModule({
      imports: [EcmWallboard],
      providers: [
        provideRouter([]),
        { provide: EcmService, useValue: { data: ecm, rota: { data, can: () => canView() } } },
        {
          provide: ManagementStore,
          useValue: {
            data: signal({ people: [{ id: 'carer', name: 'Care worker' }] }),
            company: signal({ name: 'Test office', code: 'TV' }),
          },
        },
      ],
    });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('makes one fullscreen request from the click and keeps the selected layout on denial', async () => {
    const { fixture, board } = setup();
    board.changeLayout('map');
    fixture.detectChanges();
    const root = document.documentElement;
    const previous = Object.getOwnPropertyDescriptor(root, 'requestFullscreen');
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let deny!: (error: Error) => void;
    const pending = new Promise<void>((_, reject) => (deny = reject));
    const request = vi.fn(() => pending);
    Object.defineProperty(root, 'requestFullscreen', { configurable: true, value: request });
    try {
      const button: HTMLButtonElement = fixture.nativeElement.querySelector(
        '[aria-label="Enter browser full screen"]',
      );
      button.click();
      expect(request).toHaveBeenCalledExactlyOnceWith({ navigationUI: 'hide' });
      fixture.detectChanges();
      expect(button.disabled).toBe(true);
      await board.fullscreen();
      expect(request).toHaveBeenCalledOnce();

      deny(new TypeError('Disallowed by permissions policy'));
      await pending.catch(() => undefined);
      fixture.detectChanges();
      expect(button.disabled).toBe(false);
      expect(fixture.nativeElement.querySelector('h1').textContent).toContain('Map & Attendance');
      expect(fixture.nativeElement.querySelector('.tv-fullscreen-message').textContent).toContain(
        'Browser full screen is unavailable. TV mode is still active.',
      );
    } finally {
      warning.mockRestore();
      if (previous) Object.defineProperty(root, 'requestFullscreen', previous);
      else Reflect.deleteProperty(root, 'requestFullscreen');
    }
  });

  it('rotates through every visit, pauses, and resumes without scrolling', () => {
    const { fixture, board } = setup();
    const shown = new Set<string>();
    for (let i = 0; i < board.pages(); i++) {
      const visible = board.visible() as { v: RotaVisit; live: { workers: WorkerMonitoring[] } }[];
      expect(
        visible.reduce((count, row) => count + row.live.workers.length, 0),
      ).toBeLessThanOrEqual(11);
      visible.forEach((r) => shown.add(r.v.id));
      board.next();
    }
    expect(shown.size).toBe(48);
    board.page.set(0);
    vi.advanceTimersByTime(15000);
    expect(board.currentPage()).toBe(1);
    board.paused.set(true);
    vi.advanceTimersByTime(30000);
    expect(board.currentPage()).toBe(1);
    board.paused.set(false);
    vi.advanceTimersByTime(15000);
    expect(board.currentPage()).toBe(2 % board.pages());
    fixture.destroy();
  });
  it('filters counts and visits together and resets to the complete published list', () => {
    data.set({
      clients: [],
      visits: [
        visit('high', { priority: 'High', carers: 2, riskFlags: ['Dementia'] }),
        visit('standard'),
        visit('draft', { state: 'Draft' }),
        visit('yesterday', { date: '2026-10-06' }),
      ],
    });
    const { fixture, board } = setup();
    expect(board.all().length).toBe(2);
    board.highOnly.set(true);
    board.double.set(true);
    board.risk.set('Dementia');
    expect(board.rows().map((r: any) => r.v.id)).toEqual(['high']);
    expect(board.totals()[0].value).toBe(1);
    board.risk.set('Living alone');
    expect(board.rows()).toEqual([]);
    expect(board.currentPage()).toBe(0);
    board.reset();
    expect(board.rows().length).toBe(2);
    expect(board.filterCount()).toBe(0);
    fixture.destroy();
  });
  it('includes missing second carers and overstays in manager attention', () => {
    const start = londonInstant('2026-10-07', '08:00')!;
    data.set({
      clients: [],
      visits: [
        visit('double', {
          carers: 2,
          staffIds: ['carer', 'second'],
          attendance: [{ personId: 'carer', start, end: '' }],
        }),
        visit('over', { end: '08:10', attendance: [{ personId: 'carer', start, end: '' }] }),
        visit('done', {
          attendance: [{ personId: 'carer', start, end: londonInstant('2026-10-07', '08:10')! }],
        }),
      ],
    });
    const { fixture, board } = setup();
    expect(board.attention().length).toBe(2);
    expect(board.attentionMessage(board.all().find((r: any) => r.v.id === 'double'))).toBe(
      'Waiting for another required carer to check in.',
    );
    expect(board.attentionMessage(board.all().find((r: any) => r.v.id === 'over'))).toBe(
      'Check-out overdue',
    );
    board.selectView('Still on duty');
    expect(board.rows().length).toBe(2);
    expect(fixture.nativeElement.textContent).not.toContain('Private address');
    expect(fixture.nativeElement.textContent).not.toContain('Private care task');
    fixture.destroy();
  });
  it('rolls over at UK midnight and retains overnight carryover', () => {
    vi.setSystemTime(new Date('2026-10-07T22:59:59Z'));
    data.set({
      clients: [],
      visits: [
        visit('day'),
        visit('overnight', { start: '23:30', end: '00:15' }),
        visit('tomorrow', { date: '2026-10-08' }),
      ],
    });
    const { fixture, board } = setup();
    expect(board.all().map((r: any) => r.v.id)).toEqual(['day', 'overnight']);
    vi.advanceTimersByTime(1000);
    expect(board.all().map((r: any) => r.v.id)).toEqual(['overnight', 'tomorrow']);
    fixture.destroy();
  });
  it('shows both workers, actual times, and GPS verification without displaying exact coordinates', () => {
    const first: WorkerMonitoring = {
      personId: 'carer',
      name: 'First worker',
      checkInAt: '2026-10-07T06:52:00Z',
      checkOutAt: '2026-10-07T07:18:00Z',
      arrivalOffsetMinutes: -8,
      actualMinutes: 26,
      arrival: 'early',
      state: 'completed',
      checkInLocation: {
        latitude: 51.51111,
        longitude: -0.11111,
        accuracyMetres: 6,
        state: 'verified',
        distanceMetres: 12,
        permittedMetres: 100,
      },
      checkOutLocation: {
        latitude: null,
        longitude: null,
        accuracyMetres: null,
        state: 'missing',
        distanceMetres: null,
        permittedMetres: null,
      },
    };
    const monitored: MonitoredVisit = {
      ...visit('pair', { carers: 2, staffIds: ['carer', 'second'] }),
      monitoring: {
        state: 'critically-late',
        plannedMinutes: 45,
        concerns: [],
        workers: [
          first,
          {
            ...first,
            personId: 'second',
            name: 'Second worker',
            checkInAt: null,
            checkOutAt: null,
            arrivalOffsetMinutes: null,
            actualMinutes: null,
            arrival: null,
            state: 'critically-late',
            checkInLocation: null,
            checkOutLocation: null,
          },
        ],
      },
    };
    data.set({ visits: [monitored], clients: [] });
    const { fixture, board } = setup();
    const card = fixture.nativeElement.querySelector('.tv-visit-card') as HTMLElement;
    expect(card.dataset['tone']).toBe('red');
    expect(card.querySelector('.tv-overall-status')?.textContent).toContain('Critically late');
    expect(card.querySelector('.tv-overall-status')?.textContent).toContain('1 of 2 arrived');
    expect(card.querySelector('.tv-planned-time')?.textContent).toContain('45 min');
    expect(card.querySelector('.tv-delivered-time')?.textContent).toContain('26 min');
    expect(card.textContent).toContain('Arrived early');
    expect(board.attention()).toHaveLength(1);
    board.selectView('Completed');
    expect(board.rows()).toHaveLength(0);
    expect(board.attention()).toHaveLength(1);
    expect(card.textContent).toContain('07:52');
    expect(card.textContent).toContain('08:18');
    expect(card.textContent).toContain('Within permitted distance · 12 m');
    expect(card.textContent).toContain('GPS missing');
    expect(card.textContent).toContain('Second worker');
    expect(card.textContent).not.toContain('51.51111');
    board.selectView('Confirmed missed');
    expect(board.rows()).toEqual([]);
    fixture.destroy();
  });
  it('shows manual verification independently of GPS and keeps awaiting check-in distinct', () => {
    const verifiedLocation = {
      latitude: null,
      longitude: null,
      accuracyMetres: 6,
      state: 'verified' as const,
      distanceMetres: 12,
      permittedMetres: 100,
    };
    const recorded: WorkerMonitoring = {
      personId: 'carer',
      name: 'Care worker',
      checkInAt: '2026-10-07T07:08:00Z',
      checkOutAt: '2026-10-07T07:19:00Z',
      arrivalOffsetMinutes: 8,
      actualMinutes: 11,
      arrival: 'slightly-late',
      state: 'completed',
      checkInLocation: verifiedLocation,
      checkOutLocation: verifiedLocation,
    };
    const monitored = (id: string, worker: WorkerMonitoring): MonitoredVisit => ({
      ...visit(id),
      monitoring: { state: worker.state, plannedMinutes: 45, concerns: [], workers: [worker] },
    });
    data.set({
      visits: [
        monitored('manual', {
          ...recorded,
          manualCorrection: true,
          checkInLocation: null,
          checkOutLocation: null,
        }),
        monitored('gps', recorded),
        monitored('awaiting', {
          ...recorded,
          state: 'missing-check-in',
          arrival: null,
          arrivalOffsetMinutes: null,
          actualMinutes: null,
          checkInAt: null,
          checkOutAt: null,
          checkInLocation: null,
          checkOutLocation: null,
        }),
      ],
      clients: [],
    });

    const { fixture } = setup();
    const rows = Array.from(
      fixture.nativeElement.querySelectorAll('tbody.tv-visit-card tr'),
    ) as HTMLElement[];
    const row = (id: string) =>
      rows.find((element) => element.textContent?.includes(`Client ${id}`))!;

    expect(row('manual').textContent).toContain('Manually verified');
    expect(row('manual').querySelectorAll('.tv-actual .tv-gps-warning')).toHaveLength(2);
    expect(row('manual').textContent).toContain('GPS missing');
    expect(row('gps').textContent).toContain('Within permitted distance · 12 m');
    expect(row('gps').textContent).not.toContain('Manually verified');
    expect(row('awaiting').textContent).toContain('No check-in recorded');
    expect(row('awaiting').textContent).not.toMatch(/Manually verified|GPS missing/);
  });
  it('keeps attendance visible when the map is unavailable to the viewer', () => {
    const { fixture, board } = setup();
    board.changeLayout('map');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Map & Attendance');
    expect(fixture.nativeElement.textContent).toContain(
      'Visit locations require coordinator access',
    );
    expect(fixture.nativeElement.querySelectorAll('.tv-visit-card').length).toBeGreaterThan(0);
    expect(fixture.nativeElement.querySelector('cv-location-map')).toBeNull();
  });
  it('does not expose visits when rota access is denied', () => {
    canView.set(false);
    const { fixture, board } = setup();
    expect(board.all()).toEqual([]);
    expect(fixture.nativeElement.textContent).not.toContain('Client 0');
    fixture.destroy();
  });
});
