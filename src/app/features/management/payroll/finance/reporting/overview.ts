export const metrics = [
  ['Approved Billing', 'Includes submitted and paid client invoices', 'description', '#087cf0'],
  ['Draft Claims', 'Awaiting approval', 'draft', '#e69000'],
  ['Approved Hours', 'Worker hours on approved client invoices', 'schedule', '#0097ac'],
  ['Unbilled Visits', 'Rated visits without a claim', 'group', '#8942de'],
  ['Unpaid Supplier Invoices', 'Approved amounts still unpaid · all suppliers', 'credit_card', '#e83d73'],
  ['Estimated Revenue', 'Provisional · approved plus draft', 'account_balance_wallet', '#009966'],
];

export function charts(groups: Record<string, string[][]>) {
  return Object.entries(groups).map(([title, rows]) => {
    const billing = title.startsWith('Billing');
    const format = new Intl.NumberFormat('en-GB', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      ...(billing ? ({ style: 'currency', currency: 'GBP' } as const) : {}),
    });
    const total = rows.reduce((a, r) => a + Math.round(Number(r[1]) * 100), 0);
    let start = 0;
    const parts = rows.map(([label, value], i) => {
      const share = total ? (Math.round(Number(value) * 100) * 100) / total : 0;
      const color =
        ['#0054aa', '#60baff', '#16ae98', '#8459ea', '#ee6793'][i] ??
        'hsl(' + i * 137 + ' 60% 44%)';
      const stop = color + ' ' + start + '% ' + (start + share) + '%';
      start += share;
      return {
        label,
        color,
        stop,
        value: format.format(Number(value)) + (billing ? '' : ' h'),
        percent: share.toFixed(1) + '%',
      };
    });
    return {
      title: billing ? 'Approved Billing Value by Funder' : 'Service-Type Mix (Approved Invoice Hours)',
      billing,
      parts,
      total: format.format(total / 100),
      background: total ? 'conic-gradient(' + parts.map((p) => p.stop).join(',') + ')' : '',
    };
  });
}
