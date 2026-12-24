import { RouterTestingHarness } from '@angular/router/testing';
import { By } from '@angular/platform-browser';
import { setup, response } from '../finance.test-support';
import { ServiceCatalogue } from './service-catalogue';

async function open(permitted = true) {
  const state = setup();
  const sample = response();
  state.api.mockResolvedValue({
    ...sample,
    meta: {
      ...sample.meta,
      columns: ['Service', 'Role', 'Visits', 'Logged hours'],
      filters: { role: ['role-id'] },
      facets: { service: [['Outreach', 'Outreach']], role: [['role-id', 'Renamed role']] },
      samples: permitted
        ? [{ 'Service user': 'Test record', Role: 'Earlier role', Charge: '£15.00' }]
        : undefined,
    },
  });
  const h = await RouterTestingHarness.create('/manage/finance/service-types');
  await h.fixture.whenStable();
  h.detectChanges();
  const catalogue = h.fixture.debugElement.query(By.directive(ServiceCatalogue))
    .componentInstance as ServiceCatalogue;
  return { ...state, h, catalogue };
}
describe('Service types and worker roles', () => {
  it('keeps configured options separate from historical sample lines across access refresh', async () => {
    const { context, h, catalogue } = await open();
    const el = h.routeNativeElement!;
    const role = el.querySelector<HTMLElement>('mat-select[aria-label="Worker Roles"]')!;
    role.focus();
    for (let n = 0; n < 2; n++) {
      context.set({ ...context() });
      h.detectChanges();
      await h.fixture.whenStable();
      expect(document.activeElement).toBe(role);
      expect(role.textContent).toContain('Renamed role');
    }
    expect(el.querySelector('section[aria-label="Service Types"]')?.textContent).toContain(
      'Outreach',
    );
    expect(el.querySelector('section[aria-label="Worker Roles"]')?.textContent).toContain(
      'Renamed role',
    );
    expect(el.querySelector('cv-service-catalogue tbody')?.textContent).toContain('Earlier role');
    expect(catalogue.report.columnTitle('Reference')).toBe('Reference');
  });
  it('uses the saved role identity when opening the builder after a rename', async () => {
    const { h, api } = await open();
    h.routeNativeElement!.querySelector<HTMLAnchorElement>(
      'section[aria-label="Worker Roles"] a',
    )!.click();
    await h.fixture.whenStable();
    expect(api.mock.lastCall![0]).toBe('/companies/north/finance/report-query');
    expect(api.mock.lastCall![1]).toMatchObject({
      report: 'attendance-reports',
      query: { role: ['role-id'] },
    });
  });
  it('focuses the selected list without discarding filters', async () => {
    const { h } = await open();
    const el = h.routeNativeElement!;
    el.querySelectorAll<HTMLButtonElement>('nav[aria-label="Reference lists"] button')[1].click();
    expect(document.activeElement).toBe(el.querySelector('section[aria-label="Worker Roles"]'));
  });
  it('re-enables quick exports when the request fails without replacing the metadata', async () => {
    const { h, api } = await open();
    const buttons = Array.from(
      h.routeNativeElement!.querySelectorAll<HTMLButtonElement>('.formats button'),
    );
    expect(buttons).toHaveLength(4);
    api.mockRejectedValueOnce(new Error('Offline'));
    buttons[1].click();
    h.detectChanges();
    expect(buttons.every((b) => b.disabled)).toBe(true);
    await h.fixture.whenStable();
    h.detectChanges();
    expect(api.mock.lastCall![1]).toMatchObject({ report: 'service-types', format: 'PDF' });
    expect(buttons.every((b) => !b.disabled)).toBe(true);
  });
  it('omits sample lines when attendance is not permitted', async () => {
    const { h } = await open(false);
    expect(h.routeNativeElement!.querySelector('cv-service-catalogue table')).toBeNull();
  });
  it('opens attendance with the unused service, stable role ID and applied dates', async () => {
    const { api, catalogue, h } = await open();
    const sample = response();
    api.mockResolvedValue({
      ...sample,
      count: 0,
      results: [],
      meta: {
        ...sample.meta,
        columns: [
          'Date',
          'Service user',
          'Reference',
          'SS Ref',
          'Funder',
          'Service',
          'Worker',
          'Role',
          'Planned start',
          'Planned end',
          'Logged start',
          'Logged end',
          'Charge',
        ],
        filters: { role: ['role-id'], service: ['Outreach'] },
      },
    });
    h.routeNativeElement!.querySelector<HTMLAnchorElement>(
      'section[aria-label="Service Types"] a',
    )!.click();
    await h.fixture.whenStable();
    expect(api.mock.lastCall![0]).toBe('/companies/north/finance/report-query');
    expect(api.mock.lastCall![1]).toMatchObject({
      report: 'attendance-reports',
      query: { service: ['Outreach'], start: sample.meta.start, role: ['role-id'] },
    });
    expect(catalogue.report.columnTitle('Reference')).toBe('SU reference');
    expect(catalogue.report.columnTitle('SS Ref')).toBe('SS reference');
    expect(catalogue.report.result?.count).toBe(0);
  });
});
