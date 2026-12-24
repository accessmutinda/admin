import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../../../core/auth/auth.service';
import { CompanyAccessService, routeAccess } from '../../../../core/access/company-access.service';
import { Payroll } from '../payroll';

export function response() {
  return {
    count: 1,
    previous: null,
    next: null,
    meta: {
      company_id: 'north',
      columns: ['Invoice', 'Balance'],
      filters: {},
      options: {},
      facets: { status: [['Paid', 'Paid']] },
      charts: {},
      metrics: { Outstanding: '£230.00' },
      can_create: true,
      can_export: true,
      start: '2026-01-01',
      end: '2026-01-31',
      today: '2026-01-31',
    },
    results: [
      {
        id: 'rec',
        version: 3,
        values: { Invoice: 'INV-42', Balance: '£230.00' },
        actions: ['pay'],
      },
    ],
  };
}
export function setup() {
  const companyId = signal('north'),
    context = signal({ company_id: 'north' });
  const api = vi
    .fn<
      (
        url: string,
        body?: unknown,
        method?: string,
        headers?: Record<string, string>,
      ) => Promise<unknown>
    >()
    .mockResolvedValue(response());
  const can = vi.fn((_m: string, _s: string, _a?: string) => true);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'manage/finance/:area', component: Payroll }]),
      { provide: AuthService, useValue: { api, profile: signal({ id: 'actor' }) } },
      {
        provide: CompanyAccessService,
        useValue: {
          companyId,
          context,
          can,
          canPath: (path: string) => routeAccess(path).every(([m, s]) => can(m, s)),
        },
      },
    ],
  });
  return { companyId, context, api, can };
}
