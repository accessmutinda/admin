import { Workbook } from 'exceljs';
import { attendanceWorkbook, intervalIssue, workbookKeys } from './attendance-workbook';

const row = (minutes: string | null, rounded: string | null) => ({
  id: 'one',
  version: 1,
  actions: [],
  values: {
    Reference: '00017',
    'SS Ref': '00021',
    'First name': '=1+2',
    'Booking code': '000091',
    'Worker reference': '000456',
    Worker: 'Test worker',
    'Service user': 'Test record',
    'Care category': 'Outreach',
    'Full address': 'Test street',
    Date: '2026-11-30',
    'Actual date': '2026-12-01',
    'Planned start': '23:30',
    'Planned end': '00:00',
    'Logged start': '00:01:26',
    'Planned minutes': '30',
    'Actual minutes': minutes,
    'Truncated duration': rounded,
    'Start variance': '31.433333333333334',
    'Duration variance': minutes ? String(Number(minutes) - 30) : null,
  },
});
describe('Client attendance worksheets', () => {
  it('retains repeated assignments, typed values, evidence and masks across the full export', async () => {
    const record = row('31.933333333333334', '32');
    const records = [
      row(null, null),
      row('-1.5', '-2'),
      ...Array.from({ length: 2448 }, () => record),
    ];
    const book = new Workbook();
    await book.xlsx.load(await attendanceWorkbook(records, { layout: 'both', rule: 'positive' }));
    expect(book.worksheets.map((s) => s.name)).toEqual(['sheet1', 'Sheet2']);
    const [a, b] = book.worksheets;
    expect([a.rowCount, a.columnCount, b.rowCount, b.columnCount]).toEqual([2451, 29, 2449, 16]);
    expect(a.getRow(1).values).toEqual([
      undefined,
      ...[
        'SU Code',
        'SU First Name',
        'SU Last Name',
        'SU 1st Line of Address',
        'SS Ref',
        'SU Team',
        'Date',
        'Date (Scheduled)',
        'Booking Code',
        'Interaction Type',
        'Planned Start',
        'Planned End',
        'Planned Duration (m)',
        'Actual Logged Start',
        'Actual Logged End',
        'Actual Duration (m)',
        'Truncated duration',
        'Start Variance (m)',
        'Duration Variance (m)',
        'Visit Overrun / Underrun Reason',
        'Cancellation Requested by',
        'Monitoring Failure Reason',
        'Monitoring Failure Note',
        'Pay Carer for Cancelled Visit',
        'Type of Care',
        'CW',
        'CW Team',
        'CW Code',
        'Contract Name',
      ],
    ]);
    expect(b.getRow(1).values).toEqual([
      undefined,
      ...[
        'SS Ref',
        'SU Name',
        'SU Address',
        'Date',
        'Planned Start',
        'Planned End',
        'Planned Duration (m)',
        'Actual Logged Start',
        'Actual Logged End',
        'Actual Duration (m)',
        'Truncated duration',
        'Start Variance (m)',
        'Duration Variance (m)',
        'Service Level',
        'CARE WORKER',
        'CARE WORKER Reference',
      ],
    ]);
    let total = 0;
    for (let i = 2; i <= b.rowCount; i++) {
      expect(b.getCell(i, 1).value).toBe('00021');
      expect(b.getCell(i, 2).value).toBeNull();
      expect(b.getCell(i, 16).value).toBeNull();
      total += Number(b.getCell(i, 10).value);
    }
    expect(total).toBeCloseTo((2448 * 1916) / 60, 6);
    expect(a.getCell('A2').value).toBe('00017');
    expect(a.getCell('B2').value).toBe('=1+2');
    expect(a.getCell('B2').formula).toBeUndefined();
    expect(a.getCell('G2').value).toEqual(new Date('2026-12-01T00:00:00Z'));
    expect(a.getCell('H2').value).toEqual(new Date('2026-11-30T00:00:00Z'));
    expect(a.getCell('N2').value).toEqual(new Date('1899-12-30T00:01:26Z'));
    expect(a.getCell('P2').value).toBeNull();
    expect(a.getCell('P3').value).toBe(-1.5);
    expect(a.getCell('Q3').value).toBe(-2);
    expect(a.getCell('Q2451').value).toBe(32);
    expect(b.getCell('J2449').value).toBeCloseTo(31.933333333333334, 10);
    expect(b.getCell('N2449').value).toBe('Outreach');
    expect(b.getCell('B2').value).toBeNull();
    expect(b.getCell('P2').value).toBeNull();
    expect(intervalIssue(records[0].values)).toBe('Missing interval');
    expect(intervalIssue(records[1].values)).toBe('Invalid interval');
  }, 30000);
  it('requires an explicit rule for two sheets and requests no masked fields for Sheet2', async () => {
    await expect(attendanceWorkbook([], { layout: 'both' })).rejects.toThrow('inclusion rule');
    expect(workbookKeys('Sheet2')).not.toContain('Worker reference');
    expect(workbookKeys('Sheet2')).not.toContain('Service user');
    for (const layout of ['Sheet2', 'sheet1'] as const) {
      const book = new Workbook();
      await book.xlsx.load(
        await attendanceWorkbook([row(null, null), row('-1.5', '-2')], { layout }),
      );
      expect(book.worksheets.map((s) => s.name)).toEqual([layout]);
      expect(book.worksheets[0].rowCount).toBe(3);
    }
  });
});
