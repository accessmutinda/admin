import { RouterTestingHarness } from '@angular/router/testing';
import { setup, response } from './finance.test-support';
describe('Finance overview', () => {
  it('uses only the metrics in the authorised response and clears them on a workspace change', async () => {
    const { context, companyId, api } = setup();
    const first = response();
    Object.assign(first.meta.metrics, { 'Approved Billing': '£230.00' });
    api.mockResolvedValue(first);
    const h = await RouterTestingHarness.create('/manage/finance/overview');
    await h.fixture.whenStable();
    h.detectChanges();
    expect(h.routeNativeElement!.textContent).toContain('£230.00');
    const next = response();
    next.meta.company_id = 'south';
    Object.assign(next.meta.metrics, { 'Approved Billing': '£0.00' });
    api.mockResolvedValue(next);
    context.set({ company_id: 'south' });
    companyId.set('south');
    h.detectChanges();
    await h.fixture.whenStable();
    h.detectChanges();
    expect(h.routeNativeElement!.textContent).not.toContain('£230.00');
    expect(h.routeNativeElement!.textContent).toContain('£0.00');
  });

  it('keeps focus and search through equivalent access refreshes and exposes all destinations', async () => {
    const { context, api } = setup();
    const h = await RouterTestingHarness.create('/manage/finance/overview');
    await h.fixture.whenStable();
    h.detectChanges();
    const root = h.routeNativeElement!;
    const field = root.querySelector<HTMLInputElement>('input[type=search]')!;
    root.querySelector<HTMLButtonElement>('.facet button')!.click();
    field.focus();
    field.value = 'Direct';
    field.dispatchEvent(new Event('input'));
    for (let i = 0; i < 2; i++) {
      context.set({ ...context() });
      h.detectChanges();
      await h.fixture.whenStable();
      expect(document.activeElement).toBe(field);
      expect(field.value).toBe('Direct');
    }
    expect(api).toHaveBeenCalledTimes(1);
    expect(
      Array.from(root.querySelectorAll<HTMLAnchorElement>('.hub a'), (a) =>
        a.pathname.split('/').pop(),
      ),
    ).toEqual([
      'report-builder',
      'attendance-reports',
      'electronic-attendance',
      'funding-contracts',
      'billing',
      'reconciliation',
      'exports-downloads',
    ]);
  });
  it('carries the applied dates and multiple selections through all seven shortcuts', async () => {
    const { api } = setup();
    const data = response();
    Object.assign(data.meta.filters, { funder: ['Council A', 'Council B'], service: ['Support'] });
    Object.assign(data.meta.charts, {
      'Billing by Funder': [
        ['Council A', '15.00'],
        ['Council B', '30.00'],
      ],
      'Service-Type Mix (Approved Hours)': [['Support', '1.50']],
    });
    api.mockResolvedValue(data);
    const h = await RouterTestingHarness.create('/manage/finance/overview');
    await h.fixture.whenStable();
    h.detectChanges();
    const root = h.routeNativeElement!;
    const shortcuts = root.querySelectorAll<HTMLAnchorElement>('.hub a');
    expect(shortcuts.length).toBe(7);
    shortcuts.forEach((link) => {
      const params = new URL(link.href).searchParams;
      expect(params.get('start')).toBe(data.meta.start);
      expect(params.get('end')).toBe(data.meta.end);
      expect(params.getAll('funder')).toEqual(['Council A', 'Council B']);
      expect(params.getAll('service')).toEqual(['Support']);
    });
    const tables = root.querySelectorAll('.graphs table');
    expect(tables.length).toBe(2);
    expect(tables[0].textContent).toContain('£45.00');
    expect(tables[0].textContent).toContain('33.3%');
    expect(tables[1].textContent).toContain('1.50 h');
  });

  it('distinguishes zero activity from unavailable figures', async () => {
    const { api } = setup();
    const data = response();
    Object.assign(data.meta.charts, { 'Billing by Funder': [] });
    Object.assign(data.meta.metrics, { 'Approved Billing': '£0.00' });
    api.mockResolvedValue(data);
    const h = await RouterTestingHarness.create('/manage/finance/overview');
    await h.fixture.whenStable();
    h.detectChanges();
    const root = h.routeNativeElement!;
    expect(root.textContent).toContain('No approved billing');
    expect(root.textContent).toContain('Supplier access required');
    expect(root.querySelector('.ring')).toBeNull();
  });

  for (const destination of [
    'report-builder',
    'attendance-reports',
    'electronic-attendance',
    'funding-contracts',
    'billing',
    'reconciliation',
  ]) {
    it('applies the Overview period and client filters in ' + destination, async () => {
      const { api } = setup();
      const data = response();
      Object.assign(data.meta.filters, { funder: ['Council A'], service: ['Support'] });
      api.mockResolvedValue(data);
      const h = await RouterTestingHarness.create('/manage/finance/overview');
      await h.fixture.whenStable();
      h.detectChanges();
      const link = h.routeNativeElement!.querySelector<HTMLAnchorElement>(
        '.hub a[href*="/' + destination + '?"]',
      )!;
      await h.navigateByUrl(link.pathname + link.search);
      await h.fixture.whenStable();
      const [url, body] = api.mock.calls[1];
      const expected = {
        start: data.meta.start,
        end: data.meta.end,
        funder: ['Council A'],
        service: ['Support'],
      };
      if (destination === 'report-builder') {
        expect(body).toMatchObject({ report: 'attendance-reports', query: expected });
      } else {
        const params = new URL(url, 'https://example.test').searchParams;
        expect(params.get('start')).toBe(expected.start);
        expect(params.get('end')).toBe(expected.end);
        expect(params.getAll('funder')).toEqual(expected.funder);
        expect(params.getAll('service')).toEqual(expected.service);
      }
    });
  }

  it('hides inaccessible shortcuts', async () => {
    const { can } = setup();
    can.mockImplementation((_m, s) => s === 'overview');
    const h = await RouterTestingHarness.create('/manage/finance/overview');
    await h.fixture.whenStable();
    h.detectChanges();
    expect(h.routeNativeElement!.querySelector('.hub a[href*="/billing"]')).toBeNull();
  });
});
