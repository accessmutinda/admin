import { RouterTestingHarness } from '@angular/router/testing';
import { By } from '@angular/platform-browser';
import { setup, response } from './finance/finance.test-support';
import { FinanceReporting } from './finance/reporting/finance-reporting';

async function workspace(area = 'supplier-invoices') {
  const state = setup();
  const invoices = Array.from({ length: 17 }, (_, i) => ({
    ...response().results[0],
    id: String(i),
    values: {
      Invoice: 'QA-' + String(i + 1).padStart(2, '0'),
      Status: i < 12 ? 'Recorded' : 'Cancelled',
    },
  }));
  state.api.mockImplementation(async (url, body) => {
    if (body && url.endsWith('/export')) return response();
    if (body && !url.endsWith('/report-query')) return { id: 'saved', version: 1 };
    const query = body
      ? new URLSearchParams((body as { query: Record<string, string> }).query)
      : new URL(url, 'https://example.invalid').searchParams;
    const page = Number(query.get('page')),
      size = Number(query.get('size'));
    query.delete('page');
    query.delete('size');
    query.delete('builder');
    const filters = Object.fromEntries(query);
    const rows = invoices.filter(
      (r) =>
        (!filters['search'] || r.values.Invoice.includes(filters['search'])) &&
        (!filters['status'] || filters['status'] === r.values.Status),
    );
    if (filters['order'] === '-Invoice') rows.reverse();
    return {
      ...response(),
      count: rows.length,
      results: rows.slice((page - 1) * size, page * size),
      meta: { ...response().meta, columns: ['Invoice', 'Status'], filters },
    };
  });
  const harness = await RouterTestingHarness.create('/manage/finance/' + area);
  await harness.fixture.whenStable();
  const view = harness.fixture.debugElement.query(By.directive(FinanceReporting))
    .componentInstance as FinanceReporting;
  function refresh() {
    for (let i = 0; i < 2; i++) {
      state.context.set({ ...state.context() });
      harness.detectChanges();
    }
  }
  return { ...state, view, harness, refresh };
}

describe('Finance report scope', () => {
  it('leaves a zero-result search applied across two access refreshes', async () => {
    const { view, api, refresh } = await workspace();
    view.filters = { search: 'ZZZ-NOMATCH-2312' };
    await view.load();
    const calls = api.mock.calls.length;
    refresh();
    expect(api).toHaveBeenCalledTimes(calls);
    expect(view.result?.count).toBe(0);
    expect(view.filters['search']).toBe('ZZZ-NOMATCH-2312');
  });

  it('sorts the displayed page and keeps draft edits out of paging, exports and saves', async () => {
    const { view, api, refresh } = await workspace();
    const applied = { status: 'Recorded', start: '2026-12-01', end: '2026-12-23' };
    view.filters = { ...applied };
    await view.load();
    view.format = 'CSV';
    view.columns = ['Invoice'];
    view.filters['search'] = 'pending';
    view.filters['status'] = 'Cancelled';
    await view.pageTo(2);
    await view.sort('Invoice');
    refresh();
    expect(view.page).toBe(2);
    expect(view.result?.results.map((r) => r.values['Invoice'])).toEqual([
      'QA-09',
      'QA-10',
      'QA-11',
      'QA-12',
    ]);
    expect(view.filters['search']).toBe('pending');
    expect(view.filters['status']).toBe('Cancelled');
    const def = {
      name: 'Subset',
      report: 'supplier-invoices',
      format: 'CSV',
      columns: ['Invoice'],
      filters: { ...applied, order: 'Invoice' },
    };
    expect(view.definition('Subset')).toEqual(def);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      await view.exportReport(view.definition('Subset'));
    } finally {
      click.mockRestore();
    }
    expect(api.mock.lastCall?.[1]).toEqual(def);
    view.open('save');
    view.fields['name'] = 'Subset';
    await view.submit();
    expect(api.mock.lastCall?.[1]).toEqual(def);
    expect(view.page).toBe(2);
    view.filters['search'] = '';
    await view.load();
    expect(view.page).toBe(1);
    expect(view.result?.count).toBe(5);
    view.size = 25;
    await view.load(1, true);
    expect(view.size).toBe(8);
    expect(view.filters).toEqual({});
    expect(view.result?.count).toBe(17);
    expect(view.format).toBe('Excel');
    expect(view.columns).toEqual(['Invoice', 'Status']);
  });

  it('retains the chosen source and output options until access changes', async () => {
    const { view, harness, refresh, can, context } = await workspace('report-builder');
    view.source = 'supplier-invoices';
    view.switchSource();
    await harness.fixture.whenStable();
    view.format = 'CSV';
    view.columns = ['Invoice'];
    view.filters['search'] = 'unapplied';
    refresh();
    expect(view.source).toBe('supplier-invoices');
    expect(view.format).toBe('CSV');
    expect(view.columns).toEqual(['Invoice']);
    expect(view.filters['search']).toBe('unapplied');
    can.mockImplementation((_, s) => s !== 'suppliers');
    context.set({ ...context(), ...{ permissions: ['finance.overview.read'] } });
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(view.source).not.toBe('supplier-invoices');
    expect(view.available).not.toContain('supplier-invoices');
    expect(view.filters['search']).toBeUndefined();
  });

  it('discards a slow response and keeps edits made during the newer request', async () => {
    const { view, api } = await workspace();
    let finish!: (value: unknown) => void;
    api.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const old = view.load();
    view.filters = { search: 'QA-17' };
    const recent = view.load();
    view.filters['search'] = 'unapplied';
    await recent;
    finish(response());
    await old;
    expect(view.result?.results[0].values['Invoice']).toBe('QA-17');
    expect(view.definition('Current').filters.search).toBe('QA-17');
    expect(view.filters['search']).toBe('unapplied');
  });
});
