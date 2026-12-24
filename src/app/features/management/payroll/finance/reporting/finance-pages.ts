export const pages = [
  [
    'Overview',
    'home',
    'Finance Overview',
    'Manage billing, funding, attendance and finance reporting to get paid accurately and on time.',
  ],
  [
    'Report Builder',
    'monitoring',
    'Finance Report Builder',
    'Create, preview and generate finance reports using flexible filters, columns and output formats.',
  ],
  [
    'Attendance Reports',
    'calendar_month',
    'Attendance Report',
    'Attendance, visit and hours data for billing, claims and payment verification.',
  ],
  [
    'Funding & Contracts',
    'layers',
    'Funding & Contract Reports',
    'Generate and analyse funding and contract reports by funder, contract, service type and service user.',
  ],
  [
    'Billing & Invoices',
    'receipt_long',
    'Billing & Invoices',
    'Create claims and manage invoices from draft to payment.',
  ],
  ['Pay Runs', 'payments', 'Pay Runs', 'Review care worker hours and pay by period.'],
  [
    'Supplier Invoices',
    'local_shipping',
    'Supplier Invoices',
    'Review supplier costs and payment status.',
  ],
  ['Reconciliation', 'sync', 'Reconciliation', 'Match billing, payments and supplier costs.'],
  [
    'Exports & Downloads',
    'download',
    'Exports & Downloads',
    'Export finance reports, re-run recent downloads, view export history and scheduled exports.',
  ],
  [
    'Saved Reports',
    'star',
    'Saved Report Presets',
    'Run, schedule and manage report presets for billing, claims, funding and utilisation.',
  ],
  [
    'Actual Electronic Attendance',
    'event_available',
    'Actual Electronic Attendance',
    'Validate logged visit times from electronic attendance records before billing.',
  ],
  [
    'Service Types & Worker Roles',
    'group',
    'Service Types & Worker Roles',
    'Service categories and worker role labels used in finance reports.',
  ],
  [
    'Report Preview',
    'table_chart',
    'Finance Report Preview',
    'Review the selected report, its filters and the matching records before downloading.',
  ],
];
export const hub = [
  [1, 'Create Report', 'Build a custom finance report with specific data, filters and columns.'],
  [2, 'Attendance Report', 'Visit and attendance reporting for planned vs actual visits.'],
  [10, 'Actual Electronic Attendance', 'Actual logged visit times and durations.'],
  [3, 'Funding Reports', 'Funding, contract and utilisation reports by funder and service.'],
  [4, 'Billing & Invoices', 'Approved billing, claims and invoice reporting.'],
  [7, 'Reconciliation', 'Match billing, payments and supplier costs.'],
  [
    8,
    'Export Centre',
    'Export reports and data in Excel, PDF, Word and CSV for sharing, audit or external submission.',
  ],
] as const;

export const sections: Record<string, string[]> = {
  'staff-pay': [
    'Staff pay',
    'badge',
    'Staff pay',
    'Set effective pay rates for current employees. Salary rates are annual amounts.',
  ],
  timesheets: [
    'Timesheets',
    'schedule',
    'Timesheets',
    'Review work and allowances or import completed electronic attendance.',
  ],
  overtime: [
    'Overtime',
    'more_time',
    'Overtime',
    'Request, authorise and confirm additional hours.',
  ],
  settings: [
    'Settings',
    'settings',
    'Pay settings',
    'Configure frequency, overtime and supplier approval thresholds. Changes apply to new work.',
  ],
  contractors: [
    'Contractors',
    'business',
    'Suppliers & contractors',
    'Manage supplier details, rates and payment terms.',
  ],
};
export const forms: Record<string, string[]> = {
  'edit-source': ['source_name', 'funder_category', 'contract_name', 'weekly_limit', 'ends'],
  'funding-contracts': [
    'client',
    'source_name',
    'funder_category',
    'contract_name',
    'weekly_limit',
    'reference',
    'service',
    'funder',
    'starts',
    'ends',
    'hourly_rate',
    'terms',
  ],
  contractors: ['name', 'reference', 'category', 'unit', 'rate', 'terms', 'email'],
  'supplier-invoices': ['supplier', 'number', 'issued', 'due'],
  'staff-pay': ['employment', 'effective', 'basis', 'frequency', 'weekly_hours', 'rate'],
  settings: ['frequency', 'overtime_multiplier', 'approval_threshold'],
  timesheets: ['employment', 'day', 'kind', 'hours', 'reason'],
  overtime: ['employment', 'day', 'hours', 'reason'],
  'pay-runs': ['name', 'frequency', 'starts', 'ends', 'cutoff', 'payday'],
  pay: ['reference', 'paid_on', 'amount'],
  schedule: ['cadence'],
  save: ['name'],
  import: ['reason'],
  claim: [],
};
export const labels: Record<string, string> = {
  client: 'Service user',
  employment: 'Employee',
  weekly_limit: 'Maximum weekly hours (optional)',
  funder_category: 'Funder category (optional)',
  source_name: 'Funding source name (optional)',
  contract_name: 'Contract name (optional)',
  terms: 'Payment terms (days)',
  email: 'Email (optional)',
  service: 'Service type (blank for all)',
  rate: 'Rate (£)',
  amount: 'Amount (£)',
  allowance: 'Allowance (£)',
  vat: 'VAT (%)',
  hourly_rate: 'Hourly rate (£)',
  approval_threshold: 'Supplier approval threshold (£)',
  worker: 'Care worker',
  role: 'Worker role',
  number: 'Invoice number',
  issued: 'Invoice issue date',
  due: 'Payment due',
  contract: 'Contract',
};
export const choices: Record<string, string[]> = {
  category: ['Agency', 'Contractor'],
  unit: ['Hour', 'Day', 'Fixed'],
  basis: ['Hourly', 'Salary'],
  frequency: ['Weekly', 'Fortnightly', 'Monthly'],
  kind: ['Regular', 'Allowance'],
  cadence: ['Weekly', 'Monthly', 'Off'],
};
export const actions: Record<string, string> = {
  claim: 'Create draft invoice',
  import: 'Import to timesheets',
  save: 'Save report',
  pay: 'Record payment',
  'mark-exported': 'Mark exported',
  'edit-source': 'Edit contract',
  'funding-contracts': 'Add contract',
  contractors: 'Add supplier',
  'staff-pay': 'Add pay rate',
  'pay-runs': 'Create pay run',
  timesheets: 'Add work',
  overtime: 'Request overtime',
  'supplier-invoices': 'Record invoice',
  settings: 'Configure pay',
};

// Keys follow the existing report selector order. Titles and short descriptions
// stay in pages/sections so navigation and saved definitions share one source.
export const reportInfo = {
  'attendance-reports': {
    preview: 'Review planned and actual visit times, care worker attendance, durations and variances for the selected period.',
    empty: 'No attendance records were found for the selected period.',
  },
  'electronic-attendance': {
    preview: 'Review electronically recorded check-in and check-out times, validated attendance and visits requiring attention.',
    empty: 'No electronic attendance records were found for the selected period.',
  },
  'funding-contracts': {
    preview: 'Review funding sources, contract details, approved invoice hours, claim values and funding utilisation.',
    empty: 'No funding contracts match the selected filters.',
  },
  billing: {
    preview: 'Review client invoices, claim values, billing periods, payment statuses and outstanding balances.',
    empty: 'No client invoices match the selected filters.',
  },
  'supplier-invoices': {
    preview: 'Review supplier invoices, invoice dates, amounts, payment statuses and outstanding balances.',
    empty: 'No supplier invoices match the selected filters.',
  },
  reconciliation: {
    preview: 'Compare client billing, supplier invoices, recorded payments and outstanding balances.',
    empty: 'No reconciliation records match the selected filters.',
  },
  contractors: {
    preview: 'Review supplier and contractor details, agreed rates, service categories and payment terms.',
    empty: 'No suppliers or contractors match the selected filters.',
  },
  'staff-pay': {
    preview: 'Review employee pay arrangements, effective rates, payment frequencies and contracted hours.',
    empty: 'No staff pay records match the selected filters.',
  },
  timesheets: {
    preview: 'Review recorded working hours, timesheet approvals and work allocated to pay runs.',
    empty: 'No timesheets match the selected filters.',
  },
  'pay-runs': {
    preview: 'Review pay periods, approved work, gross pay estimates and recorded pay run statuses.',
    empty: 'No pay runs were found for the selected period.',
  },
  overtime: {
    preview: 'Review overtime requests, authorised hours, approval statuses and associated pay run information.',
    empty: 'No overtime records match the selected filters.',
  },
  'service-types': {
    preview: 'Review service categories, worker roles, visit activity and logged hours.',
    empty: 'No service activity matches the selected period and filters.',
  },
} satisfies Record<import('./finance.generated').FinanceReportDefinition['report'], {
  preview: string;
  empty: string;
}>;

export function reportWording(source: string) {
  return Object.hasOwn(reportInfo, source) ? reportInfo[source as keyof typeof reportInfo] : undefined;
}
