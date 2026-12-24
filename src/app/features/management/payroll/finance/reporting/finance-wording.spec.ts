import { reportInfo, reportWording, pages } from './finance-pages';
import { quantity, rangeText, pageText } from './finance-wording';

describe('Finance report wording', () => {
  it('uses distinct descriptions and empty states for all supported sources', () => {
    const examples = {
      'attendance-reports': 'planned and actual visit times',
      'electronic-attendance': 'check-in and check-out',
      'funding-contracts': 'funding utilisation',
      billing: 'client invoices',
      'supplier-invoices': 'supplier invoices',
      reconciliation: 'Compare client billing',
      contractors: 'contractor details',
      'staff-pay': 'employee pay',
      timesheets: 'timesheet approvals',
      overtime: 'overtime requests',
      'pay-runs': 'gross pay estimates',
      'service-types': 'worker roles',
    };
    expect(Object.keys(reportInfo).sort()).toEqual(Object.keys(examples).sort());
    for (const [source, phrase] of Object.entries(examples)) {
      expect(reportWording(source)?.preview).toContain(phrase);
      expect(reportWording(source)?.empty).toMatch(/^No /);
    }
    expect(reportWording('unknown')).toBeUndefined();
    expect(reportWording('constructor')).toBeUndefined();
    expect(pages[12][3]).toContain('Review the selected report');
  });

  it('formats UK quantities without losing precision or implying missing values are zero', () => {
    for (const input of [undefined, null, '', 'Unavailable', NaN, Infinity])
      expect(quantity(input, 'hour')).toBe('—');
    expect([0, 1, 2, 10, 11, 100, 1000, 2447].map((n) => quantity(n, 'row'))).toEqual([
      '0 rows',
      '1 row',
      '2 rows',
      '10 rows',
      '11 rows',
      '100 rows',
      '1,000 rows',
      '2,447 rows',
    ]);
    expect([0.5, 1, 1.5, 2.25].map((n) => quantity(n, 'hour'))).toEqual([
      '0.5 hours',
      '1 hour',
      '1.5 hours',
      '2.25 hours',
    ]);
    expect(quantity('1.00', 'minute')).toBe('1 minute');
    expect(quantity('1,000', 'person')).toBe('1,000 people');
    expect(quantity(2, 'category')).toBe('2 categories');
    expect(quantity(1, 'column')).toBe('1 column');
    expect(quantity(1, 'preset')).toBe('1 preset');
    expect(quantity(2, 'preset')).toBe('2 presets');
  });

  it('uses the actual visible range and filtered total, including a partial last page', () => {
    expect(rangeText(1, 10, 0, 0)).toBe('Showing 0 of 0 records');
    expect(rangeText(1, 10, 1, 1)).toBe('Showing 1 of 1 record');
    expect(rangeText(1, 10, 1, 1, 'invoice')).toBe('Showing 1 of 1 invoice');
    expect(rangeText(1, 10, 10, 125)).toBe('Showing 1–10 of 125 records');
    expect(rangeText(2, 10, 1, 11)).toBe('Showing 11 of 11 records');
    expect(rangeText(13, 10, 5, 125)).toBe('Showing 121–125 of 125 records');
    expect(rangeText(3, 10, 0, 0)).toBe('Showing 0 of 0 records');
    expect(pageText(1, 10, 1)).toBe('Page 1 of 1');
    expect(pageText(1, 10, 125)).toBe('Page 1 of 13');
    expect(pageText(1, 25, 125)).toBe('Page 1 of 5');
  });
});
