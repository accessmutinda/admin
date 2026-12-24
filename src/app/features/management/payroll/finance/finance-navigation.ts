export type FinanceArea = 'overview' | 'payroll' | 'billing';

// Each reporting screen has a stable ID independent of its position in the sidebar.
export const FINANCE_AREAS = [
  { screen: 0, key: 'overview', label: 'Financial overview', icon: 'monitoring' },
  { screen: 1, key: 'report-builder', label: 'Report builder', icon: 'insert_chart' },
  { screen: 2, key: 'attendance-reports', label: 'Attendance reports', icon: 'calendar_month' },
  { screen: 3, key: 'funding-contracts', label: 'Funding & contracts', icon: 'layers' },
  { screen: 4, key: 'billing', label: 'Billing & invoices', icon: 'receipt_long' },
  { screen: 5, key: 'pay-runs', label: 'Pay runs', icon: 'payments' },
  { screen: 6, key: 'supplier-invoices', label: 'Supplier invoices', icon: 'local_shipping' },
  { screen: 7, key: 'reconciliation', label: 'Reconciliation', icon: 'sync' },
  { screen: 8, key: 'exports-downloads', label: 'Exports & downloads', icon: 'download' },
  { screen: 9, key: 'saved-reports', label: 'Saved reports', icon: 'star' },
  {
    screen: 10,
    key: 'electronic-attendance',
    label: 'Electronic attendance',
    icon: 'event_available',
  },
  { screen: 11, key: 'service-types', label: 'Service types & worker roles', icon: 'group' },
  { screen: 12, key: 'report-preview', label: 'Report preview', icon: 'table_chart' },
  { screen: -1, key: 'payroll', label: 'Payroll', icon: 'account_balance_wallet' },
] as const;

export const REPORT_SCREENS = FINANCE_AREAS.filter((item) => item.screen >= 0).sort(
  (a, b) => a.screen - b.screen,
);

export const AREA_VIEWS = {
  overview: ['Overview'],
  payroll: ['Payroll', 'Overtime', 'Settings'],
  billing: ['Invoices', 'Contractors'],
} as const;

export function financeArea(value: string | null): FinanceArea {
  if (value === 'pay-runs') return 'payroll';
  if (value === 'supplier-invoices') return 'billing';
  return value === 'payroll' || value === 'billing' ? value : 'overview';
}

export function viewArea(view: string): FinanceArea {
  return view === 'Overview'
    ? 'overview'
    : ['Payroll', 'Overtime', 'Settings'].includes(view)
      ? 'payroll'
      : 'billing';
}

export function financeView(area: FinanceArea, value: string | null): string {
  if ((!value || value === 'Home') && area !== 'overview') return 'Home';
  return AREA_VIEWS[area].find((view) => view === value) ?? AREA_VIEWS[area][0];
}
