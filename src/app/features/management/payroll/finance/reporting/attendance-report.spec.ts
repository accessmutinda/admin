import { RouterTestingHarness } from '@angular/router/testing';
import { By } from '@angular/platform-browser';
import { setup, response } from '../finance.test-support';
import { AttendanceReport, attendanceMetrics } from './attendance-report';

describe('Attendance Report', () => {
  it('uses distinct visit shares and signed completed duration totals', () => {
    const metrics = attendanceMetrics({
      Visits: '4',
      Assignments: '6',
      'Late starts': '1',
      'Billable visits': '3',
      'Planned minutes': '240',
      'Duration variance': '-12.00',
    });
    expect(metrics[0][2]).toBe('6 worker assignments');
    expect(metrics[2][2]).toBe('75.0% of visits');
    expect(metrics[3][2]).toBe('25.0% of visits');
    expect(metrics[4].slice(1, 3)).toEqual(['-12 min', '-5% vs planned']);
  });
  it('keeps the filter draft and focus across refreshes and exports the applied selection', async () => {
    const { api, context } = setup();
    const register = response();
    register.meta.columns = [
      'Date',
      'Worker',
      'Service user',
      'Logged end',
      'Start variance',
      'Contract',
    ];
    register.meta.filters = { funder: ['Public'] };
    const record = {
      id: 'log-1',
      version: 1,
      actions: [],
      values: {
        Date: '2026-01-15',
        'Service user': 'Person 01',
        Worker: 'Worker 01',
        'Start variance': '5',
        'Logged end': null,
      },
    };
    api.mockResolvedValue({ ...register, count: 18, next: 2, results: [record] });
    const h = await RouterTestingHarness.create('/manage/finance/attendance-reports');
    await h.fixture.whenStable();
    h.detectChanges();
    const element = h.routeNativeElement!;
    const page = h.fixture.debugElement.query(By.directive(AttendanceReport))
      .componentInstance as AttendanceReport;
    const input = element.querySelector<HTMLInputElement>('input[type=search]')!;
    input.focus();
    input.value = 'Draft';
    input.dispatchEvent(new Event('input'));
    for (let i = 0; i < 2; i++) {
      context.set({ ...context() });
      h.detectChanges();
      await h.fixture.whenStable();
      expect(document.activeElement).toBe(input);
      expect(input.value).toBe('Draft');
    }
    expect(api).toHaveBeenCalledTimes(1);
    expect(element.querySelector('tbody')!.textContent).toContain('+5');
    expect(element.querySelector('tbody')!.textContent).toContain('15/01/2026');
    const spy = vi.spyOn(page.report, 'exportReport').mockResolvedValue();
    await page.export('CSV');
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        format: 'CSV',
        columns: ['Service user', 'Worker', 'Date', 'Logged end', 'Start variance', 'Contract'],
        filters: { start: '2026-01-01', end: '2026-01-31', funder: ['Public'] },
      }),
    );
    await page.report.pageTo(2);
    expect(api.mock.lastCall![0]).toContain('page=2');
    expect(api.mock.lastCall![0]).not.toContain('Draft');
  });
  it('withholds export actions without permission', async () => {
    const { api } = setup();
    const data = response();
    data.meta.can_export = false;
    api.mockResolvedValue(data);
    const h = await RouterTestingHarness.create('/manage/finance/attendance-reports');
    await h.fixture.whenStable();
    h.detectChanges();
    expect(h.routeNativeElement!.textContent).toContain('Export permission required');
    expect(h.routeNativeElement!.querySelector('[aria-label="Export CSV"]')).toBeNull();
  });
});
