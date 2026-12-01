import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ApiError } from '../../../core/auth/auth-api';
import { AuthService } from '../../../core/auth/auth.service';
import { ServiceUsersApi } from '../clients/service-users-api.service';
import { EcmAttendanceHistory } from './ecm-attendance-history';

const worker = {
  personId: 'carer-a',
  name: 'First carer',
  checkInAt: '2026-11-30T08:00:00Z',
  checkOutAt: null,
  arrivalOffsetMinutes: 0,
  actualMinutes: 30,
  arrival: 'on-time',
  state: 'missing-check-out',
  checkInLocation: { latitude: 51.5, longitude: -0.12, state: 'verified', distanceMetres: 12 },
  checkOutLocation: null,
};

const report = {
  company_id: 'north',
  timezone: 'Europe/London',
  start: '2026-11-30',
  end: '2026-11-30',
  visits: [
    {
      id: 'visit-a',
      clientName: 'Recorded resident',
      callName: 'Morning care',
      startsAt: '2026-11-30T08:00:00Z',
      endsAt: '2026-11-30T08:30:00Z',
      monitoring: {
        state: 'missing-check-in',
        plannedMinutes: 30,
        concerns: ['One of two carers checked in'],
        workers: [
          worker,
          {
            ...worker,
            personId: 'carer-b',
            name: 'Second carer',
            checkInAt: null,
            arrivalOffsetMinutes: null,
            actualMinutes: null,
            arrival: null,
            state: 'missing-check-in',
          },
        ],
      },
      actions: [
        {
          id: 'follow-up',
          at: '2026-11-30T08:45:00Z',
          actor: 'Office coordinator',
          action: 'Contact carer',
          note: 'Awaiting a response',
          outcome: '',
        },
      ],
    },
  ],
};

async function settle(fixture: ComponentFixture<EcmAttendanceHistory>) {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('ECM attendance history', () => {
  const query = convertToParamMap({ date: report.start });
  let api: ReturnType<typeof vi.fn>;
  let permitted: ReturnType<typeof signal<boolean>>;
  let scope: ReturnType<typeof signal<string>>;
  let company: ReturnType<typeof signal<string>>;

  beforeEach(() => {
    api = vi.fn().mockResolvedValue(report);
    permitted = signal(true);
    company = signal('north');
    scope = signal('north:actor');
    TestBed.configureTestingModule({
      imports: [EcmAttendanceHistory],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { api } },
        {
          provide: ActivatedRoute,
          useValue: { queryParamMap: of(query), snapshot: { queryParamMap: query } },
        },
        {
          provide: ServiceUsersApi,
          useValue: {
            companyId: company,
            scope,
            allowed: () => true,
            access: {
              can: (_module: string, _submodule: string, action: string) =>
                action !== 'export' || permitted(),
            },
          },
        },
      ],
    });
  });

  it('uses the linked day and shows both carer attendance records and recorded actions', async () => {
    const fixture = TestBed.createComponent(EcmAttendanceHistory);
    await settle(fixture);
    expect(api).toHaveBeenCalledWith(
      '/companies/north/ecm/attendance-history?start=2026-11-30&end=2026-11-30',
    );
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Recorded resident');
    expect(element.textContent).toContain('First carer');
    expect(element.textContent).toContain('Second carer');
    expect(element.textContent).toContain('Missing check-in');
    expect(element.textContent).toContain('Missing check-out');
    expect(element.textContent).toContain('Within permitted distance');
    expect(element.textContent).toContain('Contact carer');
    expect(element.textContent).not.toContain('Confirmed missed');
  });

  it('requests a fresh authorised export and hides the buttons when export access is revoked', async () => {
    const fixture = TestBed.createComponent(EcmAttendanceHistory);
    await settle(fixture);
    api.mockRejectedValueOnce(new ApiError('Export access was revoked.', 403, 'permission_denied'));
    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('.attendance-exports button:last-child')!.click();
    await settle(fixture);
    expect(api).toHaveBeenLastCalledWith(
      '/companies/north/ecm/attendance-history?start=2026-11-30&end=2026-11-30&file=xlsx',
      undefined,
      undefined,
      undefined,
      'blob',
    );
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Export access was revoked',
    );
    permitted.set(false);
    await settle(fixture);
    expect(element.querySelector('.attendance-exports')).toBeNull();
  });

  it('clears the previous company’s attendance after a workspace change', async () => {
    const fixture = TestBed.createComponent(EcmAttendanceHistory);
    await settle(fixture);
    const element = fixture.nativeElement as HTMLElement;
    api.mockResolvedValueOnce({ ...report, company_id: 'south', visits: [] });
    company.set('south');
    scope.set('south:actor');
    await settle(fixture);
    expect(element.textContent).not.toContain('Recorded resident');
    expect(element.textContent).toContain('No published visits');
  });
});
