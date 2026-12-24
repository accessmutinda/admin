import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { CompanyAccessService } from '../../../core/access/company-access.service';
import { Payroll } from './payroll';
import { RouterTestingHarness } from '@angular/router/testing';
import { By } from '@angular/platform-browser';
import { setup, response } from './finance/finance.test-support';
import { FinanceReporting } from './finance/reporting/finance-reporting';

async function editor() {
  const state = setup();
  const h = await RouterTestingHarness.create('/manage/finance/billing?view=Contractors');
  await h.fixture.whenStable();
  const component = h.fixture.debugElement.query(By.directive(FinanceReporting));
  const view = component.componentInstance as FinanceReporting;
  function refresh(changes = {}) {
    state.context.set({ ...state.context(), ...changes });
    h.detectChanges();
  }
  refresh({ permissions: ['finance.suppliers.create', 'finance.suppliers.read'] });
  await h.fixture.whenStable();
  const row = view.result!.results[0];
  return { ...state, h, view, refresh, row };
}

describe('Finance draft isolation', () => {
  it('keeps the same editor and focus through two equivalent access responses', async () => {
    const { h, view, api, refresh } = await editor();
    const calls = api.mock.calls.length;
    h.routeNativeElement!.querySelector<HTMLButtonElement>('.builder .primary')!.click();
    h.detectChanges();
    const field = h.routeNativeElement!.querySelector<HTMLInputElement>('[role=dialog] input')!;
    field.focus();
    field.value = 'Synthetic supplier';
    field.dispatchEvent(new Event('input'));
    for (let i = 0; i < 2; i++) {
      refresh({ permissions: ['finance.suppliers.read', 'finance.suppliers.create'] });
      expect(view.panel).toBe('contractors');
      expect(view.fields['name']).toBe('Synthetic supplier');
      expect(document.activeElement).toBe(field);
    }
    expect(api).toHaveBeenCalledTimes(calls);
  });

  it('keeps selections, invoice lines, report names and decision reasons', async () => {
    const { view, row, refresh } = await editor();
    for (const panel of ['supplier-invoices', 'save', 'cancel']) {
      view.open(panel, panel === 'cancel' ? row : undefined);
      const fields = (view.fields = { supplier: 'one', reason: 'Review', name: 'Audit' });
      const items = (view.items = [{ description: 'First' }, { description: 'Second' }]);
      refresh();
      refresh();
      expect(view.panel).toBe(panel);
      expect(view.selected).toBe(panel === 'cancel' ? row : undefined);
      expect(view.fields).toBe(fields);
      expect(view.items).toBe(items);
    }
  });

  it('keeps a slow save in flight and accepts only one submission', async () => {
    const { view, api, refresh } = await editor();
    let finish!: (x: unknown) => void;
    api.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    view.open('contractors');
    view.fields = { name: 'Synthetic supplier' };
    const save = view.submit();
    refresh();
    refresh();
    expect(view.busy).toBe(true);
    await view.submit();
    expect(api.mock.calls.filter((c) => c[2] === 'POST')).toHaveLength(1);
    finish({ id: 'one', version: 1 });
    await save;
    expect(view.panel).toBe('');
    expect(view.notice).toContain('saved');
  });

  it.each(['switch', 'revoke'])(
    'discards drafts and blocks stale submissions on %s',
    async (change) => {
      const { view, api, companyId, context, h, row } = await editor();
      view.open('cancel', row);
      view.fields = { reason: 'Private' };
      view.items = [{ description: 'Private' }];
      if (change === 'switch') companyId.set('south');
      else context.set({ ...context(), ...{ permissions: ['finance.suppliers.read'] } });
      await view.submit();
      h.detectChanges();
      expect(api.mock.calls.some((c) => c[2] === 'POST')).toBe(false);
      expect(view.panel).toBe('');
      expect(view.fields).toEqual({});
      expect(view.items).toEqual([]);
      expect(view.selected).toBeUndefined();
    },
  );

  it('ignores completion of an earlier workspace save', async () => {
    const { view, api, companyId, h } = await editor();
    let finish!: (x: unknown) => void;
    api.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    view.open('contractors');
    const save = view.submit();
    companyId.set('south');
    h.detectChanges();
    const count = api.mock.calls.length;
    finish(response());
    await save;
    expect(api).toHaveBeenCalledTimes(count);
    expect(view.result).toBeUndefined();
    expect(view.notice).toBe('');
  });
});

it('keeps focus while the real company access service polls and handles refocus', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const visible = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  try {
    const permissions = ['finance.suppliers.read', 'finance.suppliers.create'];
    const api = vi.fn(async (path: string) =>
      path.endsWith('/access-context')
        ? { company_id: 'north', company_active: true, permissions: [...permissions] }
        : response(),
    );
    const auth = {
      api,
      profile: signal({ id: 'actor', company_id: 'north' }),
      isAuthenticated: () => true,
      isSuperAdmin: () => false,
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'manage/finance/:area', component: Payroll }]),
        { provide: AuthService, useValue: auth },
      ],
    });
    const h = await RouterTestingHarness.create('/manage/finance/billing?view=Contractors');
    await h.fixture.whenStable();
    h.routeNativeElement!.querySelector<HTMLButtonElement>('.builder .primary')!.click();
    await h.fixture.whenStable();
    const input = h.routeNativeElement!.querySelector<HTMLInputElement>('[role=dialog] input')!;
    input.focus();
    input.value = 'Draft';
    input.dispatchEvent(new Event('input'));
    api.mockClear();
    for (let i = 0; i < 2; i++) await vi.advanceTimersByTimeAsync(10000);
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    await TestBed.inject(CompanyAccessService).refresh();
    await h.fixture.whenStable();
    expect(api.mock.calls.map(([url]) => url)).toEqual(
      Array(3).fill('/companies/north/access-context'),
    );
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('Draft');
  } finally {
    TestBed.resetTestingModule();
    visible.mockRestore();
    vi.useRealTimers();
  }
});
