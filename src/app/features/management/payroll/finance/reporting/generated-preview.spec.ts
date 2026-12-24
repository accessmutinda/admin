import { RouterTestingHarness } from '@angular/router/testing';
import { By } from '@angular/platform-browser';
import { setup, response } from '../finance.test-support';
import { FinanceReporting } from './finance-reporting';
import { GeneratedPreview } from './generated-preview';
import { workbookKeys, referenceColumns } from './attendance-workbook';

describe('Full report preview', () => {
  it('does not show a stale description for a delayed or unauthorised preview', async () => {
    const { api, can, context } = setup();
    const h = await RouterTestingHarness.create('/manage/finance/report-builder?source=billing');
    await h.fixture.whenStable();
    const v = h.fixture.debugElement.query(By.directive(FinanceReporting))
      .componentInstance as FinanceReporting;
    let finish!: (data: unknown) => void;
    api.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await v.preview({
      report: 'billing',
      name: 'Supplier Invoices',
      format: 'CSV',
      columns: ['Invoice'],
      filters: {},
    });
    h.detectChanges();
    expect(h.routeNativeElement!.querySelector('.subtitle')?.textContent?.trim()).toBe('');
    can.mockReturnValue(false);
    context.set({ company_id: 'restricted' });
    h.detectChanges();
    finish(response());
    await h.fixture.whenStable();
    expect(h.routeNativeElement!.textContent).not.toContain('Review client invoices');
    expect(h.routeNativeElement!.textContent).not.toContain('Review supplier invoices');
    expect(h.routeNativeElement!.querySelector('#generated-name')).toBeNull();
  });

  it('keeps custom names independent of the source, with London times and accessible counts', async () => {
    const { api, context } = setup();
    const data = response();
    const meta = { ...data.meta, as_of: '2026-06-24T09:49:00Z' };
    api.mockResolvedValue({ ...data, meta });
    const h = await RouterTestingHarness.create(
      '/manage/finance/report-builder?source=supplier-invoices',
    );
    await h.fixture.whenStable();
    const current = () =>
      h.fixture.debugElement.query(By.directive(FinanceReporting))
        .componentInstance as FinanceReporting;
    const def = {
      report: 'supplier-invoices',
      name: 'December Review',
      format: 'CSV',
      columns: ['Invoice'],
      filters: {},
    } as const;
    await current().preview({ ...def, columns: ['Invoice'] });
    await h.fixture.whenStable();
    const screen = () => h.routeNativeElement!;
    expect(screen().querySelector('.subtitle')?.textContent).toContain('Review supplier invoices');
    expect(screen().textContent).toContain('December Review');
    expect(screen().textContent).toContain('Full report · 1 row');
    expect(screen().textContent).toContain('24 Jun 2026, 10:49 (London)');
    expect(screen().querySelector('.pages [aria-live]')?.textContent).toContain('1 record');
    context.set({ ...context() });
    await h.fixture.whenStable();
    expect(current().description).toContain('supplier invoices');
    await current().preview({ ...def, columns: ['Invoice'] }, 'report-builder');
    await h.fixture.whenStable();
    expect(current().format).toBe('CSV');
    expect(current().columns).toEqual(['Invoice']);
    expect(current().reportName).toBe('December Review');
    api.mockResolvedValue({ ...data, meta, count: 0, results: [] });
    await current().preview({ ...def, columns: ['Invoice'] });
    await h.fixture.whenStable();
    expect(screen().textContent).toContain('No supplier invoices match');
    expect(screen().textContent).not.toContain('1–0');
  });

  it('keeps the period, focus, selected columns and profile through paging and two access checks', async () => {
    const { api, context } = setup();
    const columns = ['Worker reference', 'SS Ref', 'Actual minutes'];
    const filters = { last_days: '30' as const, funder: ['Test'], service: ['Example'] };
    const data = response();
    const meta = {
      ...data.meta,
      columns: [...new Set([...referenceColumns, ...workbookKeys('both')])],
      filters,
      start: '2026-11-01',
      end: '2026-11-30',
      as_of: '2026-12-01T10:20:00Z',
    };
    api.mockResolvedValue({ ...data, meta, count: 2450, next: 2 });
    const h = await RouterTestingHarness.create(
      '/manage/finance/report-builder?source=attendance-reports',
    );
    await h.fixture.whenStable();
    const view = () =>
      h.fixture.debugElement.query(By.directive(FinanceReporting))
        .componentInstance as FinanceReporting;
    await view().preview({
      report: 'attendance-reports',
      name: 'Rolling attendance',
      format: 'Excel',
      columns,
      filters,
    });
    await h.fixture.whenStable();
    const child = h.fixture.debugElement.query(By.directive(GeneratedPreview))
      .componentInstance as GeneratedPreview;
    expect(child.compatible).toBe(true);
    expect(child.period).toBe('01/11/2026 – 30/11/2026');
    const grid = h.routeNativeElement!.querySelector<HTMLElement>('.grid')!;
    grid.focus();
    child.layout = 'both';
    child.rule = 'all';
    for (let i = 0; i < 2; i++) {
      context.set({ ...context() });
      await h.fixture.whenStable();
      expect(document.activeElement).toBe(grid);
      expect(child.layout).toBe('both');
      expect(child.rule).toBe('all');
    }
    h.routeNativeElement!.querySelector<HTMLButtonElement>('.controls button')!.click();
    await h.fixture.whenStable();
    expect(view().columns).toEqual(referenceColumns);
    await view().pageTo(2);
    await h.fixture.whenStable();
    expect(api.mock.lastCall?.[1]).toMatchObject({
      query: { page: 2, start: meta.start, end: meta.end },
    });
    h.routeNativeElement!.querySelector<HTMLButtonElement>('.controls button')!.click();
    await h.fixture.whenStable();
    expect(view().columns).toEqual(columns);
    await child.download('CSV');
    expect(api.mock.lastCall?.[1]).toMatchObject({
      columns,
      filters: { start: meta.start, end: meta.end },
    });
    expect(view().error).toContain('report changed');
    expect(view().definition('Rolling attendance').filters.last_days).toBe('30');
    const edit = h.routeNativeElement!.querySelector<HTMLAnchorElement>('a.edit')!;
    edit.click();
    await h.fixture.whenStable();
    expect(view().area).toBe('report-builder');
    expect(view().columns).toEqual(columns);
  });
});
