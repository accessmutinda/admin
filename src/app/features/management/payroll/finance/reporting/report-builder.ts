import { financialField } from './finance-metrics';
export const presentationColumns = [
  'Service user',
  'Reference',
  'SS Ref',
  'Full address',
  'Worker',
  'Worker reference',
  'Planned start',
  'Planned end',
  'Planned minutes',
  'Logged start',
  'Logged end',
  'Actual minutes',
  'Start variance',
  'Duration variance',
  'Service level',
  'Funder',
  'Contract name',
  'Role',
];

export const visitLabels: Record<string, string> = {
  'Service user': 'Service user full name',
  Reference: 'SU reference',
  'SS Ref': 'SS reference',
  Date: 'Scheduled date',
  Contract: 'Contract reference',
  Address: 'Service user address',
  Worker: 'Care worker full name',
  'Worker reference': 'Worker reference',
  Role: 'Worker role',
  'Planned minutes': 'Planned duration (min)',
  'Truncated duration': 'Truncated duration (min)',
  'Actual minutes': 'Logged duration (min)',
  'Start variance': 'Start variance (min)',
  'Duration variance': 'Duration variance (min)',
  Service: 'Service type',
};
// Contract is the stored column and sort key for both kinds of invoice.
export function reportColumnTitle(report: string, key: string) {
  if (report === 'attendance-reports' || report === 'electronic-attendance')
    return visitLabels[key] || key;
  if (key !== 'Contract') return financialField(report, key) ?? key;
  if (report === 'supplier-invoices') return 'Supplier reference';
  if (report === 'reconciliation') return 'Contract or supplier reference';
  return key;
}

export const builderFields: Record<string, string> = {
  funder: 'Funder',
  service: 'Service type',
  role: 'Worker role',
  client: 'Service user',
  worker: 'Care worker',
  contract: 'Contract',
  status: 'Status',
};
const identity = [
  'Service user',
  'Reference',
  'SS Ref',
  'First name',
  'Last name',
  'Address line 1',
  'Full address',
  'Team',
  'Booking code',
  'Worker first name',
  'Worker last name',
  'Worker team',
  'Address',
  'Worker',
  'Worker reference',
  'Party',
  'Invoice',
  'Name',
  'Employee',
];
const timing = [
  'Date',
  'Scheduled end date',
  'Actual date',
  'Actual end date',
  'Planned start',
  'Planned end',
  'Planned minutes',
  'Logged start',
  'Logged end',
  'Actual minutes',
  'Truncated duration',
  'Start variance',
  'Duration variance',
  'Issued',
  'Due',
  'Starts',
  'Ends',
  'Effective',
  'Payday',
  'Hours',
];
export function columnGroups(columns: string[]) {
  const groups = [
    { name: 'Identity', items: identity.filter((c) => columns.includes(c)) },
    { name: 'Timing', items: timing.filter((c) => columns.includes(c)) },
    {
      name: 'Funding and details',
      items: columns.filter((c) => !identity.includes(c) && !timing.includes(c)),
    },
  ];
  return groups.filter((group) => group.items.length);
}
export function displayCell(value: string | null | undefined) {
  return value?.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1') ?? '';
}
