import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { CompanyAccessService } from '../../../../core/access/company-access.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { ManagementStore } from '../../shared/management.store';
import { ACADEMY_ADMIN_ROUTES } from './academy.routes';

@Component({ template: 'Access denied' })
class AccessDenied {}

const previewRoute = '/manage/learning/manage/avery/preview';
const assignmentRoot = '/companies/north/academy/assignments';

function setup(canReadAssignments: boolean) {
  const request = vi.fn(async (path: string, _body?: unknown, method = 'GET') => {
    if (method !== 'GET') throw new Error('Staff preview may only read assignments.');
    const projection = (results: unknown[]) => ({
      results,
      next: null,
      meta: { company_id: 'north', dueSoonDays: 14 },
    });
    if (path.startsWith(assignmentRoot + '/staff?'))
      return projection([
        { id: 'avery', name: 'Avery Academy-QA' },
        { id: 'other', name: 'Other Staff' },
      ]);
    if (path.startsWith(assignmentRoot + '/courses?')) return projection([]);
    if (path.startsWith(assignmentRoot + '?'))
      return projection([
        {
          id: 'current',
          company_id: 'north',
          personId: 'avery',
          due: '2026-12-21',
          courseSnapshot: { title: 'Current training', lessons: [{ id: 'lesson' }] },
          completedLessonIds: [],
        },
        {
          id: 'unrelated',
          company_id: 'north',
          personId: 'other',
          courseSnapshot: { title: 'Other employee training' },
        },
        {
          id: 'archived',
          company_id: 'north',
          personId: 'avery',
          archived: true,
          courseSnapshot: { title: 'Archived training' },
        },
      ]);
    throw new Error('Unexpected preview request ' + path);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'manage/learning', children: ACADEMY_ADMIN_ROUTES },
        { path: 'access-denied', component: AccessDenied },
      ]),
      { provide: AuthService, useValue: { currentUser: () => ({ id: 'viewer' }), api: request } },
      { provide: ManagementStore, useValue: { companyId: () => 'north' } },
      {
        provide: CompanyAccessService,
        useValue: {
          context: () => null,
          can: (_module: string, feature: string, action: string) =>
            action === 'read' && (feature === 'courses' || canReadAssignments),
        },
      },
    ],
  });
  return request;
}

describe('Staff learning preview', () => {
  it('reads the selected staff member’s current assignments without learner controls', async () => {
    const request = setup(true);
    const harness = await RouterTestingHarness.create(previewRoute);
    const page = harness.routeNativeElement!;
    expect(page.textContent).toContain('Read-only preview for Avery Academy-QA');
    expect(page.textContent).toContain('Current training');
    expect(page.textContent).toContain('21 Dec 2026');
    expect(page.textContent).toContain('0 of 1');
    expect(page.textContent).not.toContain('Other employee training');
    expect(page.textContent).not.toContain('Archived training');
    expect(page.querySelector('button, input, form')).toBeNull();
    expect(request.mock.calls.map(([path]) => path.split('?')[0]).sort()).toEqual([
      assignmentRoot,
      assignmentRoot + '/courses',
      assignmentRoot + '/staff',
    ]);
  });

  it('denies a direct visit without assignment read permission before loading data', async () => {
    const request = setup(false);
    await RouterTestingHarness.create(previewRoute);
    expect(TestBed.inject(Router).url).toBe('/access-denied');
    expect(request).not.toHaveBeenCalled();
  });
});
