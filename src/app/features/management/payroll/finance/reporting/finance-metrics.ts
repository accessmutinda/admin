// The API keys are historical. Resolve their meaning with the source, never by case alone.
const approved =
  'Approved Billing Value includes approved, submitted and paid client invoice lines by issue date. Approved Invoice Hours sums their worker durations using the corrections saved with each line. Draft and cancelled invoices contribute no approved hours. Each booking counts once for visits, even with several workers.';
const estimate =
  'Estimated Revenue adds Draft Claims Value to Approved Billing Value. It excludes unbilled visits. This provisional total measures billing activity and does not predict receipts.';
const unbilled =
  'Unbilled Visits counts each booking once by booked start. At least one assigned worker needs valid completed or corrected attendance on a published visit, an effective contract rate and no existing claim for that log. Held and unrated logs are excluded.';
const cohort =
  'The period selects invoice issue dates. Payments include all entries recorded against those invoices, even after the period. The invoice balance is the face value less payments. Only approved or submitted amounts still owed enter outstanding balances. Overdue means an eligible balance remains after the due date.';
const payroll =
  'Payday selects runs. Gross Pay Estimate uses attached work before tax, pension or other deductions. Annual salary is divided by 52 and weekly hours. Overtime uses the saved multiplier and allowances use their recorded amounts. Export does not confirm payment.';
export const approvedWork =
  'Approved Timesheet Hours counts completed worker logs only when the approved work matches the latest attendance correction. The period follows the booked start, regardless of approval date. Manual entries and incomplete logs are excluded. Invoice approval and payroll settlement are separate steps.';

export const guidance: Record<string, string[]> = {
  overview: [
    approved,
    estimate,
    unbilled,
    'Funder and service filters select client activity. Charts group the same approved lines by named funder or service. Supplier Outstanding Balance includes only unpaid approved amounts by issue date. Supplier and pay run figures use dates alone.',
  ],
  'funding-contracts': [
    approved,
    estimate,
    unbilled,
    'Category totals already include their named funders. Weekly usage follows booked start, Monday to Monday in company time. Partial weeks use selected days against each effective contract’s full limit. An unset limit has no comparison. Excess is advisory and never reduces charges.',
  ],
  'attendance-reports': [
    approvedWork,
    'Actual time uses recorded intervals. Charges use effective rates. Only eligible unclaimed logs enter Estimated Claim Value.',
  ],
  'electronic-attendance': [
    approvedWork,
    'A check-in counts a logged visit even without a check-out. Missing start or end takes precedence over Needs Review. Cancelled, missed, unassigned and invalid logs are held. Planned time never replaces missing evidence.',
    'Ready for Billing requires every matching log on a booking to pass validation, have an effective contract and remain unclaimed. Attendance counts a billable visit with at least one eligible log. Restricted rows cannot confirm billing eligibility.',
  ],
  billing: [
    cohort,
    'Approved Invoice Value counts approved invoices awaiting submission or settlement. Submitted Claims Value counts submitted invoices awaiting settlement. Partial payments reduce the outstanding balance only. Paid Invoice Value counts fully settled documents. Drafts await approval.',
    'Overview combines the approved, submitted and paid stages. Billing keeps whole invoices matching the service filter. Overview and Funding use matching lines only. Invoiced Hours includes each worker line in the displayed invoice, including drafts.',
  ],
  'supplier-invoices': [
    cohort,
    'Recorded Invoice Value includes VAT and all stages except rejected and cancelled invoices. Recorded, work-confirmed and returned invoices still require approval. Their invoice balance can be positive while their approved payable balance is zero.',
  ],
  reconciliation: [
    cohort,
    'Outstanding Client Balance is owed to you. Supplier Outstanding Balance is owed by you. Compare whole invoices with identical filters in each register. Client, contract, service or funder filters exclude supplier invoices here. Overview keeps all suppliers in the date range.',
  ],
  'pay-runs': [payroll],
  'staff-pay': [
    'Effective dates determine the pay profile. Rate is annual for salary and per hour for hourly work. Weekly hours are contracted hours, independent of actual attendance.',
  ],
  timesheets: [
    'Timesheet Hours includes all matching non-overtime work by work date, including manual entries and unapproved states. Filter by approval status to isolate approved work. Allowance amounts are separate from hours.',
  ],
  overtime: [
    'Overtime Hours includes all matching overtime by work date. Requested, authorised and confirmed work still needs approval before payroll. Filter by status to separate rejected and returned entries.',
  ],
  settings: [
    'Effective payroll settings determine the multiplier and approval threshold. Existing work keeps its saved policy.',
  ],
  contractors: [
    'Supplier rates are per recorded unit. Invoices use the quantity, price and VAT saved on each line.',
  ],
  'service-types': [
    'Visits are distinct bookings by booked start. Worker rows can span several roles on one booking. Logged Hours adds completed worker intervals using corrections. The sample charge is a rated amount, independent of invoice approval.',
  ],
};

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
