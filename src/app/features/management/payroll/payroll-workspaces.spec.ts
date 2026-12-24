import { RouterTestingHarness } from '@angular/router/testing';
import { By } from '@angular/platform-browser';
import { setup, response } from './finance/finance.test-support';
import { FinanceReporting } from './finance/reporting/finance-reporting';
import { ApiError } from '../../../core/auth/auth-api';
async function open() {
  const harness = await RouterTestingHarness.create('/manage/finance/billing');
  await harness.fixture.whenStable();
  harness.detectChanges();
  return harness.fixture.debugElement.query(By.directive(FinanceReporting))
    .componentInstance as FinanceReporting;
}
describe('Finance registers', () => {
  it('sends versioned payment commands, reuses a key on retry and reloads', async () => {
    const { api } = setup();
    const view = await open();
    view.open('pay', view.result!.results[0]);
    view.fields = { reference: 'Wire', paid_on: '2026-01-31', amount: '230' };
    api.mockRejectedValueOnce(new Error('offline'));
    await view.submit();
    expect(view.error).toContain('unavailable');
    api.mockResolvedValueOnce({ id: 'rec', version: 4 });
    await view.submit();
    expect(api.mock.calls[1]).toEqual([
      '/companies/north/finance/billing/rec/pay',
      view.fields,
      'POST',
      { 'If-Match': '"v3"', 'Idempotency-Key': expect.any(String) },
    ]);
    expect(api.mock.calls[1][3]).toEqual(api.mock.calls[2][3]);
    expect(api.mock.calls[3][0]).toContain('billing?page=1');
  });
  it('applies server search and repeated filters with pagination', async () => {
    const { api } = setup();
    const view = await open();
    view.filters = { service: ['Home', 'Nursing'], search: 'Ref 1' };
    await view.load(2);
    expect(api.mock.lastCall![0]).toContain(
      'page=2&size=8&service=Home&service=Nursing&search=Ref+1',
    );
  });
  it('clears company records on denial and never falls back to stored data', async () => {
    const { api } = setup();
    const view = await open();
    expect(view.result?.results[0].values['Invoice']).toBe('INV-42');
    api.mockRejectedValueOnce(new ApiError('Denied', 403, 'permission_denied'));
    await view.load();
    expect(view.result).toBeUndefined();
    expect(view.error).toBe('Denied');
  });
  it('ignores a late response from another company', async () => {
    const { api } = setup();
    const view = await open();
    const data = response();
    data.meta.company_id = 'south';
    api.mockResolvedValueOnce(data);
    await view.load();
    expect(view.result).toBeUndefined();
  });
});

describe('Finance source links', () => {
  it('opens roster dates and creates one invoice from selected attendance', async () => {
    const { api } = setup();
    const input = response(),
      first = {
        ...input.results[0],
        actions: ['claim'],
        definition: { contract: 'rate-1' },
        values: {
          'Validation status': 'Validated',
          'Logged start': '23:30:00',
          'Logged end': '00:15:00',
          'Actual minutes': '45',
        },
      };
    api.mockResolvedValueOnce({ ...input, results: [first, { ...first, id: 'second' }] });
    const h = await RouterTestingHarness.create(
      '/manage/finance/electronic-attendance?start=2026-01-12&end=2026-01-13',
    );
    await h.fixture.whenStable();
    h.detectChanges();
    expect(api.mock.calls[0][0]).toContain('start=2026-01-12&end=2026-01-13');
    const view = h.fixture.debugElement.query(By.directive(FinanceReporting))
      .componentInstance as FinanceReporting;
    for (const checkbox of h.routeNativeElement!.querySelectorAll<HTMLInputElement>(
      'tbody input[type=checkbox]',
    ))
      checkbox.click();
    h.detectChanges();
    h.routeNativeElement!.querySelector<HTMLButtonElement>('.builder .actions .primary')!.click();
    h.detectChanges();
    expect(h.routeNativeElement!.querySelector('[role=dialog]')?.textContent).toContain(
      '2 attendance records',
    );
    api.mockResolvedValueOnce({ id: 'new', version: 1 });
    await view.submit();
    expect(api.mock.calls[1].slice(0, 3)).toEqual([
      '/companies/north/finance/billing',
      { attendance: ['rec', 'second'], contract: 'rate-1' },
      'POST',
    ]);
  });
  it('uses employee options from the current company in the rate editor', async () => {
    const { api } = setup(),
      input = response();
    input.meta.options = { employment: [['employee-1', 'Recorded employee']] };
    api.mockResolvedValue(input);
    const h = await RouterTestingHarness.create('/manage/finance/payroll');
    await h.fixture.whenStable();
    h.detectChanges();
    const view = h.fixture.debugElement.query(By.directive(FinanceReporting))
      .componentInstance as FinanceReporting;
    h.routeNativeElement!.querySelector<HTMLButtonElement>('.builder .primary')!.click();
    h.detectChanges();
    expect(
      h.routeNativeElement!.querySelectorAll('[role=dialog] mat-select[cvSelect]'),
    ).toHaveLength(3);
    expect(view.options('employment')).toEqual([['employee-1', 'Recorded employee']]);
  });
});

it('retains the selected report columns and format in the preview without leaking filters into the URL', async () => {
  const { api } = setup();
  const h = await RouterTestingHarness.create('/manage/finance/report-builder');
  await h.fixture.whenStable();
  h.detectChanges();
  const view = h.fixture.debugElement.query(By.directive(FinanceReporting))
    .componentInstance as FinanceReporting;
  view.columns = ['Balance'];
  view.format = 'PDF';
  view.result!.meta.filters = { search: 'Private text' };
  await view.preview();
  await h.fixture.whenStable();
  h.detectChanges();
  expect(view.area).toBe('report-preview');
  expect(view.columns).toEqual(['Balance']);
  expect(view.format).toBe('PDF');
  expect(api.mock.lastCall![0]).not.toContain('Private');
  expect(api.mock.lastCall![1]).toMatchObject({ query: { search: 'Private text' } });
  expect(location.href).not.toContain('Private');
});
