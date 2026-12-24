import { TestBed } from '@angular/core/testing';
import { NavigationStart, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { By } from '@angular/platform-browser';
import { filter, take } from 'rxjs';
import { setup, response } from './finance/finance.test-support';
import { FinanceReporting } from './finance/reporting/finance-reporting';

const builder = '/manage/finance/report-builder?source=supplier-invoices';
const preview = builder.replace('builder', 'preview');
const preset = {
  name: 'Test subset',
  report: 'supplier-invoices' as const,
  format: 'CSV' as const,
  filters: { search: 'QA-1' },
  columns: ['Invoice'],
};

async function open(url = builder) {
  const state = setup();
  state.api.mockImplementation(async (path, body) => {
    const sample = response();
    if (path.endsWith('/export'))
      return {
        ...sample,
        meta: { ...sample.meta, columns: preset.columns },
        results: [{ ...sample.results[0], values: { Invoice: 'QA-10' } }],
      };
    const search = (body as { query?: { search?: string } })?.query?.search;
    return {
      ...sample,
      meta: { ...sample.meta, columns: ['Invoice', 'Contract'], filters: search ? { search } : {} },
      results: [
        {
          ...sample.results[0],
          definition: preset,
          values: { Invoice: 'QA-10', Contract: 'QA-FIN-2312' },
        },
      ],
    };
  });
  const harness = await RouterTestingHarness.create(url);
  const router = TestBed.inject(Router);
  async function screen() {
    await harness.fixture.whenStable();
    harness.detectChanges();
    return harness.fixture.debugElement.query(By.directive(FinanceReporting))
      .componentInstance as FinanceReporting;
  }
  function duringNavigation(change: () => void) {
    router.events
      .pipe(
        filter((e) => e instanceof NavigationStart),
        take(1),
      )
      .subscribe(change);
  }
  return { ...state, router, harness, screen, duringNavigation, view: await screen() };
}

describe('Finance report navigation', () => {
  it('removes the generated grid and downloads when source access is revoked', async () => {
    const { view, screen, harness, context, can } = await open();
    await view.preview(preset);
    await screen();
    const page = harness.routeNativeElement!;
    expect(page.querySelector('cv-generated-preview')).toBeTruthy();
    can.mockImplementation((_module, section) => section !== 'suppliers');
    context.set({ ...context(), ...{ permissions: [] } });
    await harness.fixture.whenStable();
    expect(page.querySelector('cv-generated-preview')).toBeNull();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('do not have access');
  });

  it('preserves the definition through a guard refresh, preview and edit', async () => {
    const { view, screen, harness, router, context, duringNavigation } = await open();
    view.filters = { ...preset.filters };
    await view.load();
    view.columns = [...preset.columns];
    view.format = preset.format;
    view.reportName = preset.name;
    duringNavigation(() => context.set({ ...context() }));
    await view.preview();
    const shown = await screen();
    expect(router.url).toBe(preview);
    const panel = harness.routeNativeElement!.querySelector('cv-generated-preview')!;
    expect(panel.textContent).toContain(preset.name);
    expect(panel.querySelectorAll('[aria-label="Export full report"] button')).toHaveLength(4);
    expect(panel.querySelector('mat-select[cvSelect][aria-label="Rows per page"]')).toBeTruthy();
    expect(router.lastSuccessfulNavigation()?.extras.state).toBeUndefined();
    expect(shown.definition(shown.reportName)).toEqual(preset);
    expect(harness.routeNativeElement!.querySelector('table')!.textContent).not.toContain(
      'Contract',
    );
    expect(harness.routeNativeElement!.textContent).not.toContain('QA-FIN-2312');
    await shown.preview(undefined, 'report-builder');
    const editor = await screen();
    expect(router.url).toBe(builder);
    expect(editor.definition(editor.reportName)).toEqual(preset);
  });

  it('uses the stored preset for download and preview', async () => {
    const { view, api, screen } = await open('/manage/finance/saved-reports');
    const saved = view.report(view.result!.results[0])!;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const create = vi.fn(() => 'blob:synthetic');
    const original = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    URL.createObjectURL = create;
    try {
      await view.exportReport(saved);
      expect(click).toHaveBeenCalledOnce();
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'text/csv;charset=utf-8' }),
      );
    } finally {
      click.mockRestore();
      if (original) Object.defineProperty(URL, 'createObjectURL', original);
      else Reflect.deleteProperty(URL, 'createObjectURL');
    }
    expect(api.mock.lastCall?.[1]).toEqual(preset);
    await view.preview(saved);
    const shown = await screen();
    expect(shown.definition(shown.reportName)).toEqual(preset);
    expect(api.mock.lastCall?.[0]).not.toContain('QA-1');
    expect(api.mock.lastCall?.[1]).toMatchObject({ query: { search: 'QA-1' } });
  });

  it('never fetches a default report for a direct preview link', async () => {
    const { view, api } = await open(preview);
    expect(api).not.toHaveBeenCalled();
    expect(view.error).toContain('unavailable');
    expect(view.result).toBeUndefined();
  });

  it('does not fall back to all columns when a preset column is unavailable', async () => {
    const { view, screen } = await open('/manage/finance/saved-reports');
    await view.preview({ ...preset, columns: ['Removed'] });
    const shown = await screen();
    expect(shown.error).toContain('unavailable');
    expect(shown.result).toBeUndefined();
  });

  it('refuses a transfer after a workspace change', async () => {
    const { view, api, context, companyId, duringNavigation, screen } = await open();
    duringNavigation(() => {
      companyId.set('south');
      context.set({ company_id: 'south' });
    });
    await view.preview(preset);
    const denied = await screen();
    expect(denied.result).toBeUndefined();
    expect(denied.columns).toEqual([]);
    expect(denied.error).toBeTruthy();
    expect(JSON.stringify(api.mock.calls)).not.toContain('QA-1');
  });

  it('rechecks source access when a grant is revoked during navigation', async () => {
    const { view, can, duringNavigation, screen } = await open();
    duringNavigation(() => can.mockImplementation((_, sub) => sub !== 'suppliers'));
    await view.preview(preset);
    const denied = await screen();
    expect(denied.error).toContain('access');
    expect(denied.result).toBeUndefined();
  });
});

describe('Invoice reference headings', () => {
  it.each([
    ['supplier-invoices', 'Supplier reference', 'QA-FIN-2312'],
    ['billing', 'Contract', 'QA-CLIENT-44'],
    ['reconciliation', 'Contract or supplier reference', 'QA-FIN-2312'],
  ] as const)(
    'keeps the Contract key for %s across sorting, preview and saved downloads',
    async (report, title, reference) => {
      const { view, api, harness, screen } = await open('/manage/finance/' + report);
      const sample = response();
      const columns = report === 'reconciliation' ? ['Type', 'Contract'] : ['Contract'];
      const values =
        report === 'reconciliation'
          ? [
              { Type: 'Supplier', Contract: reference },
              { Type: 'Client', Contract: 'QA-CLIENT-44' },
            ]
          : [{ Contract: reference }];
      api.mockResolvedValue({
        ...sample,
        meta: { ...sample.meta, columns },
        results: values.map((row, i) => ({ ...sample.results[0], id: String(i), values: row })),
      });
      await view.sort('Contract');
      expect(api.mock.lastCall?.[0]).toContain('order=Contract');
      const table = () => harness.routeNativeElement!.querySelector('table')!;
      await screen();
      expect(table().querySelector('thead')!.textContent).toContain(title);
      expect(table().querySelector('tbody')!.textContent).toContain(reference);
      const legacy = { ...preset, report, columns, filters: {} };
      await view.preview(legacy);
      const shown = await screen();
      expect(shown.columns).toEqual(columns);
      expect(table().querySelector('thead')!.textContent).toContain(title);
      for (const row of values) expect(table().textContent).toContain(row.Contract);

      await harness.navigateByUrl('/manage/finance/saved-reports');
      const saved = await screen();
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      const original = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
      let blob!: Blob;
      URL.createObjectURL = (data) => {
        blob = data as Blob;
        return 'blob:synthetic';
      };
      try {
        await saved.exportReport(legacy);
        expect(api.mock.lastCall?.[1]).toEqual(legacy);
        const reader = new FileReader();
        const csv = await new Promise<string>((resolve, reject) => {
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsText(blob);
        });
        expect(csv.split('\r\n')).toEqual(
          report === 'reconciliation'
            ? [
                '"Type","Contract or supplier reference"',
                '"Supplier","QA-FIN-2312"',
                '"Client","QA-CLIENT-44"',
              ]
            : ['"' + title + '"', '"' + reference + '"'],
        );
      } finally {
        click.mockRestore();
        if (original) Object.defineProperty(URL, 'createObjectURL', original);
        else Reflect.deleteProperty(URL, 'createObjectURL');
      }
    },
  );
});
