import { RouterTestingHarness } from '@angular/router/testing';
import { By } from '@angular/platform-browser';
import { setup, response } from '../finance.test-support';
import { PresetLibrary } from './preset-library';
async function openLibrary(columns = ['Invoice', 'Total']) {
  const { context, api, can } = setup();
  const data = response();
  const definition = {
    name: 'Costs',
    report: 'supplier-invoices',
    format: 'CSV',
    filters: { last_days: '30', status: 'Draft' },
    columns,
  };
  const row = {
    id: 'rec',
    version: 4,
    values: {
      Name: 'Costs',
      Report: definition.report,
      Format: 'CSV',
      Owner: 'You',
      Schedule: 'Weekly',
      Weekday: '2',
      Time: '10:00',
    },
    actions: ['archive', 'schedule'],
    definition,
  };
  const saved = { ...data, results: [row] };
  api.mockImplementation(async (url, body) =>
    url.endsWith('report-query')
      ? {
          ...data,
          meta: { ...data.meta, columns: definition.columns, filters: definition.filters },
        }
      : body
        ? { id: 'rec' }
        : saved,
  );
  const h = await RouterTestingHarness.create('/manage/finance/saved-reports');
  await h.fixture.whenStable();
  const library = h.fixture.debugElement.query(By.directive(PresetLibrary))
    .componentInstance as PresetLibrary;
  return { api, context, h, library, definition, can };
}
describe('Saved report presets', () => {
  it('describes a saved supplier report by source and counts filtered presets', async () => {
    const {h, library} = await openLibrary();
    const row = library.selected!;
    expect(h.routeNativeElement!.textContent).toContain('1 preset · Page 1 of 1');
    expect(library.summary(row)).toContain('Status · Draft');
    await library.report.preview(library.report.report(row)!);
    await h.fixture.whenStable();
    expect(h.routeNativeElement!.querySelector('.subtitle')?.textContent).toContain('Review supplier invoices');
    expect(h.routeNativeElement!.textContent).toContain('Costs');
  });

  it('displays a legacy supplier preset without rewriting its ordered keys', async () => {
    const {h, library, definition} = await openLibrary(['Total', 'Contract', 'Invoice']);
    expect(h.routeNativeElement!.textContent).toContain('Total, Supplier reference, Invoice');
    expect(library.selected?.definition).toEqual(definition);
    expect(definition.columns).toEqual(['Total', 'Contract', 'Invoice']);
  });
  it('retains search, selection, keyboard focus and schedule choices during two access refreshes', async () => {
    const { context, h, library } = await openLibrary();
    const search = h.routeNativeElement!.querySelector<HTMLInputElement>('input[type=search]')!;
    search.focus();
    search.value = 'cost';
    search.dispatchEvent(new Event('input'));
    library.changeTab('Schedule');
    library.at = '14:15';
    for (let i = 0; i < 2; i++) {
      context.set({ ...context() });
      await h.fixture.whenStable();
      expect(document.activeElement).toBe(search);
      expect(library.selected?.id).toBe('rec');
      expect(library.search).toBe('cost');
      expect(library.at).toBe('14:15');
    }
  });
  it('removes a selected preset and ignores a delayed preview after access is revoked', async () => {
    const { api, context, h, library, can } = await openLibrary();
    const row = library.selected!;
    let resolve!: (value: unknown) => void;
    api.mockReturnValueOnce(new Promise((done) => (resolve = done)));
    const preview = library.preview(row);
    can.mockReturnValue(false);
    context.set({ ...context(), ...{ permissions: [] } });
    h.detectChanges();
    resolve({ date: '2026-01-31', time: '10:00', zone: 'Europe/London' });
    await preview;
    await h.fixture.whenStable();
    expect(library.previewText(row)).toBe('');
    expect(h.routeNativeElement!.querySelector('aside')).toBeNull();
    expect(h.routeNativeElement!.textContent).toContain('do not have access');
  });

  it('copies filters and columns without scheduling, then applies a versioned month-end schedule', async () => {
    const { api, library, definition } = await openLibrary();
    library.begin(library.selected!, 'Duplicate');
    await library.save(library.selected!);
    expect(api.mock.calls.find((c) => c[2] === 'POST')?.[1]).toEqual({
      ...definition,
      name: 'Copy of Costs',
    });
    library.cadence = 'Monthly';
    library.monthEnd = true;
    library.at = '09:45';
    await library.schedule(library.selected!);
    const call = api.mock.calls.find((c) => c[0].endsWith('/schedule'))!;
    expect(call[1]).toEqual({ cadence: 'Monthly', at: '09:45', month_end: true });
    expect(call[3]?.['If-Match']).toBe('"v4"');
  });
  it('previews a local monthly date without applying edits or keeping a stale result', async () => {
    const { api, library, h } = await openLibrary();
    const row = library.selected!;
    library.changeTab('Schedule');
    library.cadence = 'Monthly';
    library.monthDay = 31;
    library.outputs = ['CSV', 'PDF'];
    library.description = 'Review costs';
    api.mockResolvedValueOnce({ date: '2028-02-29', time: '10:00', zone: 'Europe/London' });
    await library.preview(row);
    h.detectChanges();
    expect(library.previewText(row)).toContain('29/02/2028 · 10:00 · Europe/London');
    const call = api.mock.calls.find((c) => c[0].endsWith('/schedule-preview'))!;
    expect(call[1]).toEqual({
      cadence: 'Monthly',
      month_day: 31,
      at: '10:00',
      formats: ['CSV', 'PDF'],
      description: 'Review costs',
    });
    expect(call[3]?.['If-Match']).toBe('"v4"');
    expect(api.mock.calls.some((c) => c[0].endsWith('/schedule'))).toBe(false);
    library.monthDay = 12;
    expect(library.previewText(row)).toBe('');
  });

  it('saves a multi-format relative copy with a valid default and no delivery settings', async () => {
    const { api, library } = await openLibrary();
    library.begin(library.selected!, 'Save Current Filters');
    library.outputs = ['PDF', 'Excel'];
    library.description = 'Period totals';
    library.period = '7';
    await library.save(library.selected!);
    expect(api.mock.calls.find((c) => c[2] === 'POST')?.[1]).toEqual({
      name: 'Copy of Costs',
      report: 'supplier-invoices',
      filters: { last_days: '7', status: 'Draft' },
      columns: ['Invoice', 'Total'],
      format: 'PDF',
      formats: ['PDF', 'Excel'],
      description: 'Period totals',
    });
  });

  it('previews the selected rolling definition without putting filters in the URL', async () => {
    const { api, h, definition } = await openLibrary();
    const link = h.routeNativeElement!.querySelector<HTMLAnchorElement>(
      'a[href*="report-preview"]',
    )!;
    expect(link.href).not.toContain('Draft');
    link.click();
    await h.fixture.whenStable();
    expect(api.mock.calls.find((c) => c[0].endsWith('report-query'))?.[1]).toMatchObject({
      report: definition.report,
      query: definition.filters,
    });
    expect(h.routeNativeElement!.textContent).toContain('Costs');
  });
});
