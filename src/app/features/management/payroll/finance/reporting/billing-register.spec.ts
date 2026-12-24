import { RouterTestingHarness } from '@angular/router/testing';
import { By } from '@angular/platform-browser';
import { setup, response } from '../finance.test-support';
import { BillingRegister } from './billing-register';

async function open(restricted = false) {
  const { api, context } = setup();
  const data = response();
  const rows = ['Overdue', 'Draft'].map((status, i) => ({
    id: 'id-' + i,
    version: 2,
    actions: restricted ? [] : i ? ['cancel'] : ['pay'],
    values: {
      Invoice: 'INV-' + i,
      Party: 'Person ' + i,
      Status: status,
      Workflow: i ? 'Draft' : 'Submitted',
      Lines: '1',
      Paid: i ? '£0.00' : '£3.00',
      Balance: i ? '£15.00' : '£12.00',
      Total: '£15.00',
      'Service period': '14/11/2026',
      Issued: '2026-12-01',
    },
    lines: [
      {
        'Service user': 'Person ' + i,
        'SS Ref': 'SS-' + i,
        'Line value': '£15.00',
        'Planned minutes': '60',
        'Actual minutes': '45',
      },
    ],
  }));
  const result = {
    ...data,
    count: 2,
    results: rows,
    meta: {
      ...data.meta,
      facets: { funder: [['Group', 'Group']] },
      filters: { funder: ['Group'] },
      columns: Object.keys(rows[0].values),
      can_export: !restricted,
      can_create: !restricted,
    },
  };
  api.mockResolvedValue(result);
  const h = await RouterTestingHarness.create('/manage/finance/billing');
  const settle = async () => {
    await h.fixture.whenStable();
    h.detectChanges();
  };
  await settle();
  const view = h.fixture.debugElement.query(By.directive(BillingRegister))
    .componentInstance as BillingRegister;
  return { h, api, context, result, view, settle, el: h.routeNativeElement! };
}
describe('Billing and invoices', () => {
  it('preserves filter focus and invoice identity through two equivalent access updates and reordered results', async () => {
    const { api, context, result, el, view, settle } = await open();
    expect(api.mock.calls[0][0]).toContain('billing_detail=true');
    const approved = el.querySelector('.totals article')!;
    expect(approved.querySelector('h2')!.textContent).toBe('Approved Invoice Value');
    expect(approved.querySelector('small')!.textContent).toContain('awaiting submission or settlement');
    expect(approved.textContent).not.toContain('ready to invoice');
    expect(el.querySelector('.controls a[href*="electronic-attendance"]')?.getAttribute('href')).toContain('view=Create');
    expect(el.textContent).toContain('Overdue · Part paid · Submitted');
    const details = el.querySelector('#claimDetails')!;
    expect(details.textContent).toContain('14/11/2026');
    expect(details.textContent).toContain('01/12/2026');
    expect(details.textContent).toContain('00:45 h');
    el.querySelectorAll<HTMLButtonElement>('.number')[1].click();
    const field = el.querySelector<HTMLInputElement>('#invoiceSearch')!;
    field.focus();
    field.value = 'INV';
    field.dispatchEvent(new Event('input'));
    for (let i = 0; i < 2; i++) {
      context.set({ ...context() });
      await settle();
      expect(document.activeElement).toBe(field);
      expect(view.report.filters['search']).toBe('INV');
      expect(view.report.filters['funder']).toEqual(['Group']);
      expect(details.textContent).toContain('SS-1');
    }
    expect(api).toHaveBeenCalledTimes(1);
    api.mockResolvedValue({ ...result, results: result.results.slice().reverse() });
    await view.report.load();
    await settle();
    expect(view.invoice.id).toBe('id-1');
    expect(el.querySelector('.number')?.getAttribute('aria-pressed')).toBe('true');
  });
  it('uses the clicked invoice ID for a single PDF and the applied filters for a register export', async () => {
    const { view, el } = await open();
    const send = vi.spyOn(view.report, 'exportReport').mockResolvedValue();
    el.querySelectorAll<HTMLButtonElement>('.download')[1].click();
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        format: 'PDF',
        filters: { invoice: 'id-1' },
        columns: expect.arrayContaining(['Line value', 'SS Ref']),
      }),
    );
    await view.export('CSV');
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({ format: 'CSV', filters: { funder: ['Group'] } }),
    );
    expect(el.querySelector('a[href*="electronic-attendance"]')).toBeTruthy();
  });
  it('hides restricted exports and claim actions', async () => {
    const { el } = await open(true);
    expect(el.querySelector('.download')).toBeNull();
    expect(el.querySelector('#claimDetails button')).toBeNull();
    expect(el.textContent).toContain('Export permission required');
  });
  it('restores keyboard focus after cancelling the payment dialog without posting', async () => {
    const { el, settle, api } = await open();
    const button = el.querySelector<HTMLButtonElement>('#claimDetails button')!;
    button.focus();
    button.click();
    await settle();
    const dialog = el.querySelector('[role=dialog]')!;
    expect(dialog.textContent).toContain('does not move money');
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(document.activeElement).toBe(button);
    expect(api).toHaveBeenCalledTimes(1);
  });
});
