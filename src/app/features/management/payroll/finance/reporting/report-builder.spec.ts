import { RouterTestingHarness } from '@angular/router/testing';
import { By } from '@angular/platform-browser';
import { setup, response } from '../finance.test-support';
import { FinanceReporting } from './finance-reporting';

describe('Finance Report Builder', () => {
  it('preserves the supplier CSV definition through preview, edit, access refresh, save and generation', async () => {
    const { api, context } = setup();
    const data = response();
    data.meta.columns = ['Invoice', 'Contract', 'Balance'];
    api.mockResolvedValue(data);
    const h = await RouterTestingHarness.create('/manage/finance/report-builder');
    const settle = async () => {
      await h.fixture.whenStable();
      h.detectChanges();
    };
    await settle();
    const v = h.fixture.debugElement.query(By.directive(FinanceReporting))
      .componentInstance as FinanceReporting;
    v.source = 'supplier-invoices';
    v.switchSource();
    await settle();
    expect(api.mock.lastCall![0]).toBe('/companies/north/finance/report-query');
    expect(api.mock.lastCall![1]).toEqual({
      report: 'supplier-invoices',
      query: { page: 1, size: 10 },
    });
    v.toggle('Contract');
    v.format = 'CSV';
    v.reportName = 'Costs';
    h.detectChanges();
    expect(
      h.routeNativeElement!.querySelector<HTMLInputElement>('.column-heading input')!.indeterminate,
    ).toBe(true);
    const name = h.routeNativeElement!.querySelector<HTMLInputElement>('input[maxlength]')!;
    name.focus();
    for (let i = 0; i < 2; i++) {
      context.set({ ...context() });
      h.detectChanges();
      await settle();
      expect(document.activeElement).toBe(name);
    }
    await v.preview();
    await settle();
    expect(v.area).toBe('report-preview');
    await v.preview(undefined, 'report-builder');
    await settle();
    const def = {
      name: 'Costs',
      report: 'supplier-invoices',
      filters: {},
      columns: ['Invoice', 'Balance'],
      format: 'CSV',
    };
    expect(v.definition(v.reportName)).toEqual(def);
    api.mockResolvedValueOnce({ id: 'preset' });
    await v.savePreset();
    expect(api.mock.lastCall![1]).toEqual(def);
    expect(v.notice).toBe('Preset saved.');
    api.mockResolvedValueOnce({ ...data, meta: { ...data.meta, columns: def.columns } });
    await v.generate();
    expect(v.readyFile).toBe(true);
    expect(api.mock.lastCall![1]).toEqual(def);
    v.columns = [];
    h.detectChanges();
    expect(v.outputReason).toContain('column');
    expect(v.readyFile).toBe(false);
  });
  it.each([0, 1, 10, 11, 23])('samples %i matches without limiting generation', async (count) => {
    const { api } = setup();
    const base = response();
    const rows = Array.from({ length: count }, (_, i) => ({ ...base.results[0], id: String(i) }));
    api.mockImplementation(async (url, body) => {
      if (url.endsWith('/export')) return { ...base, count, results: rows };
      const { query } = body as { query: { page: number } };
      const start = (query.page - 1) * 10;
      return { ...base, count, results: rows.slice(start, start + 10) };
    });
    const h = await RouterTestingHarness.create(
      '/manage/finance/report-builder?source=supplier-invoices',
    );
    await h.fixture.whenStable();
    const v = h.fixture.debugElement.query(By.directive(FinanceReporting))
      .componentInstance as FinanceReporting;
    expect(v.result?.results.length).toBe(Math.min(count, 10));
    if (count > 10) {
      await v.pageTo(2);
      expect(v.result?.results.length).toBe(Math.min(count - 10, 10));
    }
    v.format = 'CSV';
    await v.generate();
    if (count) {
      expect(v.generatedCount).toBe(count);
      expect(api.mock.lastCall![1]).toMatchObject({ filters: {}, columns: ['Invoice', 'Balance'] });
      expect(api.mock.lastCall![1]).not.toHaveProperty('page');
      api.mockRejectedValueOnce(new Error('Access check failed'));
      await v.generate(true);
      expect(api.mock.lastCall![0]).toContain('/report-access');
      expect(v.error).toBeTruthy();
    } else expect(api).toHaveBeenCalledTimes(1);
  });
  it('keeps rolling periods, private lookup and user-defined column order separate', async () => {
    const { api } = setup();
    const data = response();
    data.meta.columns = ['Worker', 'Role', 'Service user'];
    data.meta.filters = { last_days: '7' };
    data.meta.facets = {
      ...data.meta.facets,
      client: [
        ['a', 'Test · SU-08'],
        ['b', 'Other'],
      ],
    } as typeof data.meta.facets;
    api.mockResolvedValue(data);
    const h = await RouterTestingHarness.create(
      '/manage/finance/report-builder?source=attendance-reports',
    );
    await h.fixture.whenStable();
    const v = h.fixture.debugElement.query(By.directive(FinanceReporting))
      .componentInstance as FinanceReporting;
    v.range = '7';
    v.changePeriod();
    await h.fixture.whenStable();
    expect(api.mock.lastCall![1]).toMatchObject({ query: { last_days: '7' } });
    await v.pageTo(2);
    expect(api.mock.lastCall![1]).toMatchObject({
      query: { page: 2, start: data.meta.start, end: data.meta.end },
    });
    expect(api.mock.lastCall![1]).not.toHaveProperty('query.last_days');
    v.columns = ['Service user', 'Worker'];
    v.toggle('Role');
    v.searches['client'] = '0000000000';
    api.mockResolvedValueOnce({
      ...data,
      meta: { ...data.meta, facets: { client: [['a', 'Test']] } },
    });
    await v.lookupClient();
    expect(v.optionsFor('client')).toEqual([['a', 'Test · SU-08']]);
    expect(api.mock.lastCall![0]).not.toContain('0000000000');
    const def = v.definition('Weekly');
    expect(def.columns).toEqual(['Service user', 'Worker', 'Role']);
    expect(def.filters).toEqual({ last_days: '7' });
    expect(JSON.stringify(def)).not.toContain('0000000000');
  });
  it('requires a name and export rights', async () => {
    const { api } = setup();
    const data = response();
    data.meta.can_export = false;
    api.mockResolvedValue(data);
    const h = await RouterTestingHarness.create('/manage/finance/report-builder');
    await h.fixture.whenStable();
    h.detectChanges();
    const v = h.fixture.debugElement.query(By.directive(FinanceReporting))
      .componentInstance as FinanceReporting;
    v.reportName = ' ';
    expect(v.missing).toContain('name');
    expect(v.outputReason).toContain('permission');
    await v.generate();
    expect(api).toHaveBeenCalledTimes(1);
  });
});
