import { RouterTestingHarness } from '@angular/router/testing';
import { By } from '@angular/platform-browser';
import { setup, response } from '../finance.test-support';
import { ElectronicAttendance } from './electronic-attendance';

async function open(restricted = false, query = '') {
  const { api, context, can } = setup();
  can.mockImplementation((_module, _area, action) => !restricted || action !== 'approve');
  const data = response();
  const rows = ['Missing end', 'Validated', 'Missing start'].map((state, i) => ({
    id: 'log' + i,
    version: 1,
    actions: i === 1 ? ['claim', 'correct'] : ['correct'],
    values: {
      'Booking reference': 'visit' + i,
      'ECM worker': 'worker' + i,
      'Actual minutes': i === 1 ? '30' : null,
      'Service user': 'Person ' + i,
      Worker: 'Worker ' + i,
      'Logged start': i === 2 ? null : '23:42:01',
      'Logged end': i === 1 ? '00:12:01' : null,
      'Validation status': state,
      Date: '2026-01-14',
      'Review note': i === 0 ? 'Verify check-out' : null,
    },
  }));
  const result = {
    ...data,
    meta: { ...data.meta, columns: Object.keys(rows[0].values), can_export: !restricted },
    count: 3,
    results: rows,
  };
  api.mockResolvedValue(result);
  const h = await RouterTestingHarness.create('/manage/finance/electronic-attendance' + query);
  const settle = async () => {
    await h.fixture.whenStable();
    h.detectChanges();
  };
  await settle();
  const view = h.fixture.debugElement.query(By.directive(ElectronicAttendance))
    .componentInstance as ElectronicAttendance;
  return { view, api, context, h, settle, element: h.routeNativeElement!, result };
}
describe('Actual Electronic Attendance', () => {
  it('keeps the selected worker log and filter focus through two equivalent access updates and a reordered report', async () => {
    const { element, view, context, settle, api, result } = await open();
    expect(element.querySelector('.review')!.textContent).toContain('Verify check-out');
    expect(element.querySelector('tbody tr:first-child input[type=checkbox]')).toBeNull();
    expect(element.querySelector('.review a')?.getAttribute('href')).toContain(
      '/manage/ecm?date=2026-01-14&booking=visit0&worker=worker0',
    );
    element.querySelectorAll<HTMLInputElement>('input[type=radio]')[1].click();
    await settle();
    expect(view.current.id).toBe('log1');
    const search = element.querySelector<HTMLInputElement>('input[type=search]')!;
    search.focus();
    for (let i = 0; i < 2; i++) {
      context.set({ ...context() });
      await settle();
      expect(document.activeElement).toBe(search);
      expect(view.current.id).toBe('log1');
    }
    expect(api).toHaveBeenCalledTimes(1);
    api.mockResolvedValueOnce({
      ...result,
      results: [result.results[1], result.results[2], result.results[0]],
    });
    await view.report.load();
    await settle();
    expect(view.index).toBe(0);
    await view.move(1);
    await settle();
    expect(view.current.id).toBe('log2');
    expect(element.querySelector('.review')!.textContent).toContain('Missing start');
  });
  it('opens Create Claim on validated logs and keeps the entire selection at the limit', async () => {
    const { view, element, api } = await open(false, '?view=Create%20Claim');
    expect(element.querySelector('h1')?.textContent).toContain('Create Claim');
    expect(api.mock.calls[0][0]).toContain('status=Validated');
    const report = view.report;
    const row = { ...view.data.results[1], definition: { contract: 'contract-7' } };
    report.claims = Array.from({ length: report.claimLimit }, (_, i) => ({ ...row, id: String(i) }));
    report.selectClaim(row);
    expect(report.claims).toHaveLength(500);
    expect(report.error).toContain('clear the selection');
    expect(api.mock.calls.length).toBe(1);
  });

  it('retains 101 unique logs across pages and sends one complete draft', async () => {
    const { view, api } = await open();
    const report = view.report;
    const logs = Array.from({ length: 101 }, (_, i) => ({
      ...view.data.results[1],
      id: 'log-' + i,
      definition: { contract: 'contract-7' },
    }));
    for (const row of logs.slice(0, 100)) report.selectClaim(row);
    await report.load(2);
    expect(report.claimSelected({ ...logs[0] })).toBe(true);
    report.selectClaim(logs[100]);
    report.selectClaim({ ...logs[0], id: 'other', definition: { contract: 'other' } });
    expect(report.claims.length).toBe(101);
    report.open('claim', report.claims[0]);
    api.mockResolvedValueOnce({ id: 'draft', version: 1 });
    await report.submit();
    expect(api.mock.calls.find(([url]) => url.endsWith('/billing'))?.[1]).toEqual({
      contract: 'contract-7',
      attendance: logs.map(row => row.id),
    });
    expect(report.claims).toHaveLength(0);
  });

  it('blocks held or incomplete evidence even with a stale claim action', async () => {
    const { view } = await open();
    const record = {
      ...view.current,
      definition: { contract: 'contract-7' },
      actions: ['claim'],
    };
    const report = view.report;
    report.open('claim', record);
    expect(report.panel).toBe('');
    const valid = {
      ...record,
      values: {
        ...record.values,
        'Validation status': 'Validated',
        'Logged end': '00:12:01',
        'Actual minutes': '30',
      },
    };
    expect(report.canClaim(valid)).toBe(true);
    for (const patch of [
      { 'Logged start': null },
      { 'Logged end': null },
      { 'Actual minutes': '-1' },
    ] as Record<string, string | null>[]) {
      expect(report.canClaim({ ...valid, values: { ...valid.values, ...patch } })).toBe(false);
    }
  });
  it('respects correction and export permissions', async () => {
    const { element } = await open(true);
    expect(element.querySelector('.review a')).toBeNull();
    expect(element.querySelector('[aria-label="Export Excel"]')).toBeNull();
  });
});
