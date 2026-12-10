import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { ServiceUsersApi } from '../clients/service-users-api.service';
import { CarePlanPackageHandoffs } from './care-plan-package-handoffs';
import { CarePlanApi } from './care-plan-api.service';
import { CarePlanService } from './care-plan.service';

describe('Connected care-package handoff refresh', () => {
  it('reloads recommendations when the parent care-plan revision changes', () => {
    const api = { connect: vi.fn(), handoffLoadError: signal(''), handoffsLoaded: () => false };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: CarePlanService, useValue: {} }],
    });
    TestBed.overrideComponent(CarePlanPackageHandoffs, {
      set: { providers: [{ provide: CarePlanApi, useValue: api }] },
    });
    const fixture = TestBed.createComponent(CarePlanPackageHandoffs);
    fixture.componentRef.setInput('connected', true);
    fixture.componentRef.setInput('clientId', 'patient');
    fixture.componentRef.setInput('revision', 1);
    fixture.detectChanges();
    expect(api.connect).toHaveBeenCalledWith('patient');
    api.connect.mockClear();
    fixture.componentRef.setInput('revision', 2);
    fixture.detectChanges();
    expect(api.connect).toHaveBeenCalledOnce();
    expect(api.connect).toHaveBeenCalledWith('patient');
  });

  it('requires a successful queue load before showing recommendations or the empty message', async () => {
    const scope = signal('disabled');
    const request = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CarePlanService, useValue: {} },
        { provide: AuthService, useValue: { api: request } },
        {
          provide: ServiceUsersApi,
          useValue: {
            scope,
            companyId: () => 'north',
            allowed: () => true,
            access: {
              can: (_module: string, submodule: string) =>
                submodule === 'planning' && !['disabled', 'missing grant'].includes(scope()),
              submoduleEnabled: () => scope() !== 'disabled',
            },
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(CarePlanPackageHandoffs);
    fixture.componentRef.setInput('connected', true);
    fixture.componentRef.setInput('rotaMode', true);
    const panel = () => fixture.nativeElement.textContent;
    const retry = () => fixture.nativeElement.querySelector('button');
    const waitForText = (message: string) =>
      vi.waitFor(() => {
        fixture.detectChanges();
        expect(panel()).toContain(message);
      });
    const empty = 'No authorised care-plan recommendations are awaiting a rota update.';
    const register = (results: unknown[]) => ({
      company_id: 'north',
      count: results.length,
      next: null,
      results,
      meta: { revision: 'register-1', metrics: {} },
    });

    fixture.detectChanges();
    expect(panel()).toContain('Care Planning submodule is disabled');
    expect(panel()).not.toContain('read permissions');
    expect(panel()).not.toContain(empty);
    expect(retry()).toBeNull();

    scope.set('missing grant');
    fixture.detectChanges();
    expect(panel()).toContain('read permissions are required');
    expect(panel()).not.toContain('submodule is disabled');
    expect(panel()).not.toContain(empty);
    expect(request).not.toHaveBeenCalled();
    expect(retry()).toBeNull();

    request.mockRejectedValueOnce(new Error('Connection failed.'));
    scope.set('failed');
    fixture.detectChanges();
    expect(panel()).toContain('Loading care-package handoffs');
    expect(panel()).not.toContain(empty);
    await waitForText('Connection failed.');
    expect(panel()).not.toContain(empty);

    request.mockResolvedValueOnce(register([]));
    expect(retry().textContent).toContain('Retry loading handoffs');
    retry().click();
    fixture.detectChanges();
    await waitForText(empty);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1][0]).toBe(request.mock.calls[0][0]);
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();

    request.mockResolvedValueOnce(
      register([
        {
          client: { id: 'patient', name: 'QA Service User' },
          revision: 1,
          handoffs: [
            {
              id: 'handoff',
              status: 'Authorised',
              version: 1,
              proposal: 'Add a Bed call',
              events: [],
            },
          ],
        },
      ]),
    );
    scope.set('populated');
    fixture.detectChanges();
    expect(panel()).not.toContain(empty);
    await waitForText('Add a Bed call');
    expect(panel()).toContain('Authorised');
    expect(panel()).not.toContain(empty);
  });
});
