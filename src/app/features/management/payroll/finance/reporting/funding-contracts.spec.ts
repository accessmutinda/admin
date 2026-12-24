import { RouterTestingHarness } from '@angular/router/testing';
import { setup, response } from '../finance.test-support';

async function open(restricted = false, category = false) {
  const { api, context } = setup();
  const values = {
    Contract: 'C1',
    Funder: category ? 'Test council' : 'Group',
    'Funder category': category ? 'Group' : null,
    'Peak weekly hours': '0.75',
    'Peak week starting': '2026-11-02',
    'Weeks over maximum': '1',
    'Claim value': '£10.00',
    'Maximum weekly hours': '0.00',
    Status: 'Active',
  };
  const row = { id: 'one', actions: restricted ? [] : ['edit-source'], values, version: 2 };
  const data = response();
  api.mockResolvedValue({
    ...data,
    results: [row],
    meta: {
      ...data.meta,
      facets: { status: [['Active', 'Active']] },
      filters: { status: 'Active' },
      can_create: !restricted,
      can_export: !restricted,
      metrics: values,
      columns: Object.keys(values),
      funding: [
        {
          name: 'Group',
          category,
          children: [row],
          share: '100.0%',
          totals: values,
          status: 'Active',
        },
      ],
    },
  });
  const h = await RouterTestingHarness.create('/manage/finance/funding-contracts?status=Active');
  const settle = async () => {
    await h.fixture.whenStable();
    h.detectChanges();
  };
  await settle();
  return { api, context, settle, el: h.routeNativeElement! };
}
describe('Funding reports', () => {
  it('keeps disclosure, totals and focus through two equivalent refreshes', async () => {
    const { api, context, settle, el } = await open();
    const toggle = el.querySelector<HTMLButtonElement>('.parent button')!;
    toggle.focus();
    toggle.click();
    for (let i = 0; i < 2; i++) {
      context.set({ ...context() });
      await settle();
      expect(document.activeElement).toBe(toggle);
      expect(el.querySelector('[aria-label="Funding source status"]')?.textContent).toContain(
        'Active',
      );
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(el.querySelector('.total')!.textContent).toContain('£10.00');
    }
    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0][0]).toContain('status=Active');
    expect(api.mock.calls[0][0]).toContain('funding_summary=true');
    expect(el.querySelector('.categories a')?.getAttribute('href')).toContain('funder=Group');
  });
  it('submits source edits with a version and preserves a zero cap', async () => {
    const { api, settle, el } = await open();
    el.querySelector<HTMLButtonElement>('[aria-label="Edit contract C1"]')!.click();
    await settle();
    el.querySelector<HTMLButtonElement>('[role=dialog] .primary')!.click();
    await settle();
    expect(api.mock.calls[1][0]).toContain('funding-contracts/one/edit-source');
    expect(Number((api.mock.calls[1][1] as { weekly_limit: string }).weekly_limit)).toBe(0);
    expect(api.mock.calls[1][3]?.['If-Match']).toBe('"v2"');
  });
  it('keeps a named funder under its assigned group and flags excess without capping the claim', async () => {
    const { el, settle, api } = await open(false, true);
    const link = el.querySelector<HTMLAnchorElement>('.categories a')!;
    expect(link.search).toContain('funding_group=Group');
    expect(link.search).toContain('status=Active');
    expect(el.querySelector('[aria-label="Funding summary"]')!.textContent).toContain(
      'Test council',
    );
    expect(el.querySelector('.total')!.textContent).toContain('£10.00');
    expect(el.querySelector('.excess')!.textContent).toContain('Review excess');
    expect(el.textContent).toContain('02/11/2026');
    link.click();
    await settle();
    expect(api.mock.lastCall![0]).toContain('funding_group=Group');
  });
  it('hides restricted actions', async () => {
    const { el } = await open(true);
    expect(el.querySelector('[aria-label^="Export "]')).toBeNull();
    expect(el.querySelector('[aria-label^="Edit contract"]')).toBeNull();
    expect(el.textContent).toContain('Export permission required');
  });
});
