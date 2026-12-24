import { ApiError } from '../../../../../core/auth/auth-api';
import { RouterTestingHarness } from '@angular/router/testing';
import { By } from '@angular/platform-browser';
import { setup, response } from '../finance.test-support';
import { ExportCentre } from './export-centre';

async function openCentre(query = '', report = 'billing', second = 'Balance') {
  const { api, context, companyId } = setup();
  const data = response();
  const history = {
    ...data,
    count: 0,
    results: [],
    meta: {
      ...data.meta,
      reports: [report],
      options: {
        [report]: [
          ['Invoice', 'Invoice'],
          [second, second],
        ],
      },
    },
  };
  api.mockResolvedValue(history);
  const h = await RouterTestingHarness.create('/manage/finance/exports-downloads' + query);
  await h.fixture.whenStable();
  const view = h.fixture.debugElement.query(By.directive(ExportCentre))
    .componentInstance as ExportCentre;
  return { h, view, api, context, companyId, history };
}
describe('Exports and downloads', () => {
  it('clears empty feedback, success and errors on relevant configuration edits', async () => {
    const {view, api, h} = await openCentre();
    await view.run();
    await h.fixture.whenStable();
    expect(h.routeNativeElement!.querySelector('[aria-live="polite"]')?.textContent).toContain('No records');
    view.choose('supplier-invoices');
    expect(view.report.notice).toBe('');
    view.choose('billing');
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      api.mockResolvedValueOnce(response());
      await view.run(view.definition('CSV'));
      expect(view.report.notice).toBe('Download started.');
      expect(view.files()).toHaveLength(1);
      const name = h.routeNativeElement!.querySelector<HTMLInputElement>('input[maxlength]')!;
      name.value = 'Changed';
      name.dispatchEvent(new Event('input'));
      expect(view.report.notice).toBe('');
      api.mockRejectedValueOnce(new ApiError('internal details', 0, 'network'));
      await view.run();
      expect(view.report.error).toContain('connection');
      expect(view.report.notice).toBe('');
      view.formatChanged();
      expect(view.report.error).toBe('');
      expect(view.name).toBe('Changed');
    } finally { click.mockRestore(); }
  });

  it('rejects duplicate clicks and ignores errors from a superseded request', async () => {
    const {view, api, history} = await openCentre();
    api.mockClear();
    let reject!: (reason: Error) => void;
    api.mockReturnValueOnce(new Promise((_, fail) => reject = fail));
    const first = view.run();
    await view.run();
    expect(api).toHaveBeenCalledTimes(1);
    expect(view.report.busy).toBe(true);
    for (const code of ['attendance-reports','funding-contracts','reconciliation','pay-runs','billing'])
      view.choose(code);
    api.mockResolvedValueOnce(history);
    await view.run();
    reject(new Error('stale'));
    await first;
    expect(view.report.notice).toContain('No records');
    expect(view.report.error).toBe('');
    expect(view.report.busy).toBe(false);
  });

  it('retains accessible date validation through access polling and clears it on correction', async () => {
    const {view, h, context} = await openCentre();
    const end = h.routeNativeElement!.querySelectorAll<HTMLInputElement>('input[type=date]')[1];
    end.value = '2026-01-01';
    end.dispatchEvent(new Event('input'));
    context.set({...context()});
    await h.fixture.whenStable();
    expect(end.getAttribute('aria-invalid')).toBe('true');
    expect(end.getAttribute('aria-describedby')).toBe('export-validation');
    expect(view.reason).toContain('on or after');
    end.value = '2026-01-31';
    end.dispatchEvent(new Event('input'));
    await h.fixture.whenStable();
    expect(end.getAttribute('aria-invalid')).toBe('false');
    view.columns = [];
    expect(view.reason).toContain('at least one column');
    view.columns = ['Invoice'];
    expect(view.reason).toBe('');
    view.data.meta.reports = [];
    view.changed();
    expect(view.reason).toContain('permission');
  });

  it('isolates an expired original and allows generation to proceed', async () => {
    const {view, api, h} = await openCentre();
    api.mockRejectedValueOnce(new ApiError('raw exception',410,'expired'));
    await view.original({id:'old', version:1, actions:[], values:{Filename:'archive.csv'}});
    await h.fixture.whenStable();
    expect(h.routeNativeElement!.querySelector('[role=alert]')?.textContent).toContain('archive.csv');
    expect(view.report.error).toContain('no longer available');
    await view.run();
    expect(view.report.error).toBe('');
    expect(view.report.notice).toContain('No records');
  });

  it('ignores a pending response after changing workspace', async () => {
    const {view, api, companyId, context, h, history} = await openCentre();
    let finish!: (value: unknown) => void;
    api.mockReturnValueOnce(new Promise(resolve => finish = resolve));
    const pending = view.run();
    api.mockResolvedValue({...history,meta:{...history.meta,company_id:'south'}});
    companyId.set('south');
    context.set({company_id:'south'});
    await h.fixture.whenStable();
    finish(response());
    await pending;
    expect(view.files()).toHaveLength(0);
    expect(view.report.notice).toBe('');
    expect(view.report.result?.meta.company_id).toBe('south');
  });

  it('keeps the generation error through a history refresh and skips empty file downloads', async () => {
    const {view, api, history, h} = await openCentre();
    Object.assign(history.meta.metrics, {Storage:'Enabled'});
    api.mockClear();
    api.mockResolvedValueOnce({status:'Failed',filename:'',id:'failed'});
    await view.run();
    await h.fixture.whenStable();
    expect(h.routeNativeElement!.querySelector('[role=alert]')?.textContent).toContain('Generation failed');
    api.mockResolvedValueOnce({status:'Completed',id:'empty',filename:'empty.csv',empty:true});
    await view.run();
    expect(view.report.notice).toContain('No records');
    expect(view.report.error).toBe('');
    expect(api.mock.calls.some(call => call[0].endsWith('/original'))).toBe(false);
  });

  it('announces progress and discards late success after a format edit', async () => {
    const {view, api, h} = await openCentre();
    let finish!: (value: unknown) => void;
    api.mockReturnValueOnce(new Promise(resolve => finish = resolve));
    const pending = view.run();
    await h.fixture.whenStable();
    expect(h.routeNativeElement!.querySelector('[aria-busy=true]')).toBeTruthy();
    expect(h.routeNativeElement!.querySelector('.feedback')?.textContent).toContain('Preparing');
    view.format = 'PDF';
    view.formatChanged();
    finish(response());
    await pending;
    expect(view.files()).toEqual([]);
    expect(view.report.busy).toBe(false);
    expect(view.report.notice).toBe('');
  });

  it.each([
    ['supplier-invoices', 'Supplier reference'],
    ['billing', 'Contract'],
    ['reconciliation', 'Contract or supplier reference'],
    ['attendance-reports', 'Contract reference'],
    ['electronic-attendance', 'Contract reference'],
  ])('labels %s selections without changing the ordered keys', async (source, label) => {
    const { view, h } = await openCentre('', source, 'Contract');
    const picker = h.routeNativeElement!.querySelector('mat-select[aria-label="Selected columns"]')!;
    expect(picker.textContent).toContain(label);
    expect(view.columnSummary).toBe('Invoice, ' + label);
    expect(view.definition().columns).toEqual(['Invoice', 'Contract']);
    view.columns = ['Invoice'];
    expect(view.columnSummary).toBe('Invoice');
  });

  it('requests a protected snapshot once and retrieves originals without rerunning', async () => {
    const {view, api, history} = await openCentre();
    Object.assign(history.meta.metrics, {Storage: 'Enabled'});
    view.protect = true;
    api.mockClear();
    await view.run();
    expect(api).not.toHaveBeenCalled();
    view.password = crypto.randomUUID();
    api.mockResolvedValueOnce({id:'job',status:'Failed',filename:''});
    await view.run();
    expect(view.password).toBe('');
    expect(api.mock.calls[0][0]).toContain('/file-export');
    expect(api.mock.calls[0][1]).toHaveProperty('password');
    api.mockRejectedValueOnce(new Error('expired'));
    await view.original({id:'job',version:1,actions:[],values:{Filename:'file.zip'}});
    expect(api.mock.calls.at(-1)?.[0]).toContain('/exports-downloads/job/original');
    expect(view.report.error).toContain('Original unavailable');
  });

  it('carries overview filters only to compatible export sources', async () => {
    const { view } = await openCentre(
      '?start=2026-01-01&end=2026-01-07&funder=A&funder=B&service=Care',
    );
    const dates = { start: '2026-01-01', end: '2026-01-07' };
    expect(view.definition().filters).toEqual({ ...dates, funder: ['A', 'B'], service: ['Care'] });
    view.choose('supplier-invoices');
    expect(view.definition().filters).toEqual(dates);
  });

  it('retains focus and selected fields across equivalent access refreshes and saves only supported fields', async () => {
    const { view, h, api, context } = await openCentre();
    const input = h.routeNativeElement!.querySelector<HTMLInputElement>('input[maxlength]')!;
    input.focus();
    input.value = 'Expenses';
    input.dispatchEvent(new Event('input'));
    view.columns = ['Balance'];
    view.format = 'CSV';
    view.summary = true;
    for (let i = 0; i < 2; i++) {
      context.set({ ...context() });
      await h.fixture.whenStable();
      expect(document.activeElement).toBe(input);
    }
    await view.save();
    expect(api.mock.calls.find((c) => c[2] === 'POST')?.[1]).toEqual({
      name: 'Expenses',
      report: 'billing',
      format: 'CSV',
      filters: { start: '2026-01-02', end: '2026-01-31' },
      columns: ['Balance'],
    });
  });
  it('fails closed on retryable checks, revoked grants and expired files', async () => {
    const { view, api, history } = await openCentre();
    const file = { blob: new Blob(['x']), name: 'Example.csv', source: 'billing', time: '10:00' };
    view.files.set([file]);
    api.mockRejectedValueOnce(new Error('offline'));
    await view.again(file);
    expect(view.message()).toContain('Retry');
    api.mockResolvedValueOnce({ ...history, meta: { ...history.meta, reports: [] } });
    await view.again(file);
    expect(view.files()).toEqual([]);
    await view.again(file);
    expect(view.message()).toContain('expired');
  });
  it('retries a failed request with the same key and distinguishes no matches', async () => {
    const { view, api } = await openCentre();
    api.mockRejectedValueOnce(new Error('offline'));
    await view.run();
    expect(view.report.error).toContain('retry');
    await view.run();
    const calls = api.mock.calls.filter((c) => c[2] === 'POST');
    expect(calls).toHaveLength(2);
    expect(calls[1][3]).toEqual(calls[0][3]);
    expect(view.report.notice).toContain('No records match');
    expect(view.files()).toHaveLength(0);
  });
});
