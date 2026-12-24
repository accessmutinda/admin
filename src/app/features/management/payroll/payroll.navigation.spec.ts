import { RouterTestingHarness } from '@angular/router/testing';
import { setup } from './finance/finance.test-support';
import { FINANCE_AREAS } from './finance/finance-navigation';
describe('Finance navigation', () => {
  it('renders all sidebar pages through the tenant API with branded selects', async () => {
    const { api } = setup();
    const harness = await RouterTestingHarness.create();
    for (const area of FINANCE_AREAS) {
      const calls = api.mock.calls.length;
      await harness.navigateByUrl('/manage/finance/' + area.key);
      await harness.fixture.whenStable();
      harness.detectChanges();
      const page = harness.routeNativeElement!;
      expect(page.querySelectorAll('cv-finance-reporting')).toHaveLength(1);
      expect(page.textContent).not.toContain('Sample data');
      expect(page.querySelector('select')).toBeNull();
      if (area.key === 'report-preview') {
        expect(page.querySelector('[role="alert"]')?.textContent).toContain(
          'Report definition unavailable',
        );
        expect(page.querySelector('a[href="/manage/finance/report-builder"]')).toBeTruthy();
        expect(api.mock.calls.length).toBe(calls);
        continue;
      }
      expect(page.querySelectorAll('mat-select[cvSelect]').length, area.key).toBeGreaterThan(0);
      expect(api.mock.lastCall![0]).toContain('/companies/north/finance/');
    }
  });
  it('resolves legacy payroll and supplier links to one register', async () => {
    const { api } = setup();
    const h = await RouterTestingHarness.create();
    for (const [url, target] of [
      ['payroll?view=Payroll&payrollView=Timesheets', 'timesheets'],
      ['payroll?view=Settings', 'settings'],
      ['payroll?view=Overtime', 'overtime'],
      ['billing?view=Contractors', 'contractors'],
      ['billing?invoiceView=Suppliers', 'supplier-invoices'],
    ]) {
      await h.navigateByUrl('/manage/finance/' + url);
      expect(api.mock.lastCall![0]).toContain('/finance/' + target + '?');
    }
  });
  it('hides forbidden care data from the reporting hub', async () => {
    const { can } = setup();
    can.mockImplementation((m) => m === 'finance');
    const h = await RouterTestingHarness.create('/manage/finance/overview');
    await h.fixture.whenStable();
    h.detectChanges();
    expect(h.routeNativeElement!.querySelector('.hub a[href*="attendance-reports"]')).toBeNull();
    expect(h.routeNativeElement!.querySelector('.hub a[href*="report-builder"]')).toBeTruthy();
  });
});
