import { RouterTestingHarness } from '@angular/router/testing';
import { response, setup } from '../finance.test-support';
import { attendanceMetrics } from './attendance-report';
import { metricLabel } from './finance-metrics';
import { reportColumnTitle } from './report-builder';

describe('Finance measurement scopes', () => {
  it('keeps invoice, timesheet and billing stage populations separate', () => {
    expect(metricLabel('overview', 'Approved Hours')).toBe('Approved Invoice Hours');
    expect(metricLabel('funding-contracts', 'Approved Hours')).toBe('Approved Invoice Hours');
    expect(metricLabel('electronic-attendance', 'Actual Approved Hours')).toBe(
      'Approved Timesheet Hours',
    );
    expect(metricLabel('overview', 'Approved Billing')).toBe('Approved Billing Value');
    expect(metricLabel('billing', 'Approved Billing')).toBe('Approved Invoice Value');
    expect(metricLabel('overview', 'Draft Claims')).toBe('Draft Claims Value');
    expect(metricLabel('overview', 'Unpaid Supplier Invoices')).toBe(
      metricLabel('reconciliation', 'Supplier outstanding'),
    );
    expect(metricLabel('reconciliation', 'Client outstanding')).toBe('Outstanding Client Balance');
    expect(metricLabel('pay-runs', 'Gross estimate')).toBe('Gross Pay Estimate');
  });

  it('labels legacy fields without changing keys or workbook columns', () => {
    expect(reportColumnTitle('funding-contracts', 'Approved hours')).toBe('Approved Invoice Hours');
    expect(reportColumnTitle('pay-runs', 'Gross')).toBe('Gross Pay Estimate');
    expect(reportColumnTitle('billing', 'Hours')).toBe('Invoiced Hours');
    expect(reportColumnTitle('supplier-invoices', 'Contract')).toBe('Supplier reference');
    expect(reportColumnTitle('reconciliation', 'Balance')).toBe('Invoice Balance');
    expect(reportColumnTitle('attendance-reports', 'Actual minutes')).toBe('Logged duration (min)');
  });

  it('distinguishes zero variance from missing evidence and avoids undefined percentages', () => {
    const cards = attendanceMetrics({
      Visits: '0',
      'Billable visits': '0',
      'Duration variance': null,
      'Approved hours': '0.00',
    });
    expect(cards[1].slice(0, 3)).toEqual([
      'Approved Timesheet Hours',
      '0.00',
      'Approved work linked to attendance',
    ]);
    expect(cards[2][2]).toBe('No visits');
    expect(cards[4][1]).toBeNull();
    expect(attendanceMetrics({ 'Duration variance': '0', 'Planned minutes': '60' })[4][1]).toBe(
      '0 min',
    );
  });

  it('keeps Overview metrics and accessible chart titles without calculation notes', async () => {
    const { api } = setup();
    const data = response();
    Object.assign(data.meta.metrics, {
      'Approved Hours': '1.25',
      'Estimated Revenue': '£1,250.00',
    });
    Object.assign(data.meta.charts, { 'Service-Type Mix (Approved Hours)': [['Care', '1.25']] });
    api.mockResolvedValue(data);
    const h = await RouterTestingHarness.create('/manage/finance/overview');
    await h.fixture.whenStable();
    h.detectChanges();
    const root = h.routeNativeElement!;
    expect(root.querySelector('.numbers')!.textContent).toContain('Approved Invoice Hours');
    expect(root.querySelector('.numbers')!.textContent).toContain('£1,250.00');
    expect(root.querySelector('.graphs table')!.getAttribute('aria-label')).toBe(
      'Service-Type Mix (Approved Invoice Hours)',
    );
    expect(root.querySelector('.metric-notes')).toBeNull();
    expect(root.textContent).not.toContain('How these figures are calculated');
  });

  for (const area of ['funding-contracts', 'attendance-reports', 'billing', 'pay-runs']) {
    it('omits calculation dropdowns on ' + area, async () => {
      setup();
      const h = await RouterTestingHarness.create('/manage/finance/' + area);
      await h.fixture.whenStable();
      h.detectChanges();
      const root = h.routeNativeElement!;
      expect(root.querySelector('mat-select')).not.toBeNull();
      expect(root.textContent).not.toMatch(/How these figures are calculated|Calculation and field notes/);
    });
  }
});
