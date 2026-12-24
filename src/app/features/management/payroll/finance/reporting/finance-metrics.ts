// The API keys are historical. Resolve their meaning with the source, never by case alone.
const cumulative: Record<string, string> = {
  'Approved Billing': 'Approved Billing Value',
  'Draft Claims': 'Draft Claims Value',
  'Approved Hours': 'Approved Invoice Hours',
  'Unpaid Supplier Invoices': 'Supplier Outstanding Balance',
};
const stage: Record<string, string> = {
  'Approved Billing': 'Approved Invoice Value',
  'Draft Invoices': 'Draft Invoice Value',
  'Submitted Claims': 'Submitted Claims Value',
  'Paid Invoices': 'Paid Invoice Value',
  'Outstanding Balance': 'Outstanding Client Balance',
};
const registers: Record<string, [string, string]> = {
  'Invoice value': ['Recorded Invoice Value', 'Includes VAT and invoices awaiting approval'],
  Outstanding: ['Supplier Outstanding Balance', 'Approved amounts still unpaid'],
  Overdue: ['Overdue Invoices', 'Unsettled after the due date'],
  'Client outstanding': ['Outstanding Client Balance', 'Approved amounts owed by clients'],
  'Supplier outstanding': ['Supplier Outstanding Balance', 'Approved amounts owed to suppliers'],
  'Gross estimate': ['Gross Pay Estimate', 'Before deductions · by payday'],
  Records: ['Matching Records', 'Across all matching pages'],
};
export function metricLabel(source: string, key: string): string {
  if (source === 'funding-contracts' && key === 'Approved hours') return 'Approved Invoice Hours';
  if (source === 'overview' || source === 'funding-contracts') return cumulative[key] ?? key;
  if (source === 'billing') return stage[key] ?? key;
  if (key === 'Actual Approved Hours' || key === 'Approved hours')
    return 'Approved Timesheet Hours';
  if (key === 'Hours') return source === 'overtime' ? 'Overtime Hours' : 'Timesheet Hours';
  return registers[key]?.[0] ?? key;
}
export function metricNote(key: string) {
  return key === 'Hours' ? 'All matching work states' : registers[key]?.[1];
}
export const fundingFields: Record<string, string> = {
  'Approved hours': 'Approved Invoice Hours',
  'Claim value': 'Approved Claim Value',
  'Draft claims': 'Draft Claims Value',
  'Peak weekly hours': 'Peak Weekly Invoice Hours',
  'Maximum weekly hours': 'Maximum Hours per Week',
  Service: 'Service Type',
  Status: 'Funding Status',
};
export function financialField(source: string, key: string) {
  if (source === 'funding-contracts') return fundingFields[key];
  if (source === 'pay-runs' && key === 'Gross') return 'Gross Pay Estimate';
  if (source === 'billing' && key === 'Hours') return 'Invoiced Hours';
  if (['billing', 'supplier-invoices', 'reconciliation'].includes(source)) {
    if (key === 'Balance') return 'Invoice Balance';
    if (key === 'Paid') return 'Recorded Payments';
  }
  return undefined;
}
