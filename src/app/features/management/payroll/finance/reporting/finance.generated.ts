// Generated from backend OpenAPI.

export type FinanceAccessResult = {
  company_id: string;
};

export type FinanceClaimInput = {
  contract: string;
  attendance: string[];
};

export type FinanceContractInput = {
  funder_category?: string;
  source_name?: string;
  weekly_limit?: string | null;
  ends?: string | null;
  contract_name?: string;
  client: string;
  reference: string;
  service?: string;
  funder: string;
  starts: string;
  hourly_rate: string;
  terms: number;
};

export type FinanceDecision = {
  reason?: string;
};

export type FinanceFileAction = {};

export type FinanceFileRequest = {
  report:
    | 'attendance-reports'
    | 'electronic-attendance'
    | 'funding-contracts'
    | 'billing'
    | 'reconciliation'
    | 'supplier-invoices'
    | 'contractors'
    | 'pay-runs'
    | 'timesheets'
    | 'overtime'
    | 'staff-pay'
    | 'service-types';
  name: string;
  filters: {
    funding_group?: string;
    last_days?: '7' | '30' | '90';
    invoice?: string;
    start?: string;
    end?: string;
    search?: string;
    status?: string;
    client?: string;
    worker?: string;
    contract?: string;
    funder?: string[];
    service?: string[];
    role?: string[];
    order?: string;
  };
  columns?: string[];
  format: 'Excel' | 'PDF' | 'Word' | 'CSV';
  headers?: boolean;
  summary?: boolean;
  notify?: boolean;
  password?: string;
};

export type FinanceFileStatus = {
  empty: boolean;
  id: string;
  status: string;
  delivery: string;
  filename: string;
};

export type FinanceFilter = {
  funding_group?: string;
  last_days?: '7' | '30' | '90';
  invoice?: string;
  start?: string;
  end?: string;
  search?: string;
  status?: string;
  client?: string;
  worker?: string;
  contract?: string;
  funder?: string[];
  service?: string[];
  role?: string[];
  order?: string;
};

export type FinanceFundingGroup = {
  category?: boolean;
  name: string;
  share: string | null;
  status: string;
  totals: Record<string, string | null>;
  children: {
    id: string;
    values: Record<string, string | null>;
  }[];
};

export type FinanceFundingLeaf = {
  id: string;
  values: Record<string, string | null>;
};

export type FinanceInvoiceInput = {
  supplier: string;
  number: string;
  issued: string;
  due: string;
  items: {
    description: string;
    quantity: string;
    rate: string;
    vat: string;
  }[];
};

export type FinanceItem = {
  description: string;
  quantity: string;
  rate: string;
  vat: string;
};

export type FinanceMeta = {
  recent?: {
    id: string;
    version: number;
    values: Record<string, string | null>;
    actions: string[];
    lines?: Record<string, string | null>[];
    definition?:
      | FinanceReportDefinition
      | {
          contract: string;
        };
  }[];
  funding?: {
    category?: boolean;
    name: string;
    share: string | null;
    status: string;
    totals: Record<string, string | null>;
    children: {
      id: string;
      values: Record<string, string | null>;
    }[];
  }[];
  samples?: Record<string, string | null>[];
  company_id: string;
  filters: {
    funding_group?: string;
    last_days?: '7' | '30' | '90';
    invoice?: string;
    start?: string;
    end?: string;
    search?: string;
    status?: string;
    client?: string;
    worker?: string;
    contract?: string;
    funder?: string[];
    service?: string[];
    role?: string[];
    order?: string;
  };
  start: string;
  end: string;
  today: string;
  as_of: string;
  request_id: string;
  columns: string[];
  charts: Record<string, string[][]>;
  facets: Record<string, string[][]>;
  options: Record<string, string[][]>;
  metrics: Record<string, string | null>;
  can_create: boolean;
  can_export: boolean;
  version?: number | null;
  reports?: string[];
  saved_reports?: {
    id: string;
    version: number;
    values: Record<string, string | null>;
    actions: string[];
    lines?: Record<string, string | null>[];
    definition?:
      | FinanceReportDefinition
      | {
          contract: string;
        };
  }[];
  exports_downloads?: {
    id: string;
    version: number;
    values: Record<string, string | null>;
    actions: string[];
    lines?: Record<string, string | null>[];
    definition?:
      | FinanceReportDefinition
      | {
          contract: string;
        };
  }[];
};

export type FinancePayInput = {
  employment: string;
  effective: string;
  basis: 'Hourly' | 'Salary';
  frequency: 'Weekly' | 'Fortnightly' | 'Monthly';
  weekly_hours: string;
  rate: string;
};

export type FinancePaymentInput = {
  reference: string;
  paid_on: string;
  amount: string;
};

export type FinancePresetExport = {
  report:
    | 'attendance-reports'
    | 'electronic-attendance'
    | 'funding-contracts'
    | 'billing'
    | 'reconciliation'
    | 'supplier-invoices'
    | 'contractors'
    | 'pay-runs'
    | 'timesheets'
    | 'overtime'
    | 'staff-pay'
    | 'service-types';
  name: string;
  filters: {
    funding_group?: string;
    last_days?: '7' | '30' | '90';
    invoice?: string;
    start?: string;
    end?: string;
    search?: string;
    status?: string;
    client?: string;
    worker?: string;
    contract?: string;
    funder?: string[];
    service?: string[];
    role?: string[];
    order?: string;
  };
  columns?: string[];
  format: 'Excel' | 'PDF' | 'Word' | 'CSV';
  preset_id?: string;
};

export type FinancePresetInput = {
  report:
    | 'attendance-reports'
    | 'electronic-attendance'
    | 'funding-contracts'
    | 'billing'
    | 'reconciliation'
    | 'supplier-invoices'
    | 'contractors'
    | 'pay-runs'
    | 'timesheets'
    | 'overtime'
    | 'staff-pay'
    | 'service-types';
  name: string;
  filters: {
    funding_group?: string;
    last_days?: '7' | '30' | '90';
    invoice?: string;
    start?: string;
    end?: string;
    search?: string;
    status?: string;
    client?: string;
    worker?: string;
    contract?: string;
    funder?: string[];
    service?: string[];
    role?: string[];
    order?: string;
  };
  columns?: string[];
  format: 'Excel' | 'PDF' | 'Word' | 'CSV';
  formats?: ('Excel' | 'PDF' | 'Word' | 'CSV')[];
  description?: string;
};

export type FinanceQuery = {
  funding_group?: string;
  last_days?: '7' | '30' | '90';
  invoice?: string;
  start?: string;
  end?: string;
  search?: string;
  status?: string;
  client?: string;
  worker?: string;
  contract?: string;
  funder?: string[];
  service?: string[];
  role?: string[];
  order?: string;
  billing_detail?: boolean;
  funding_summary?: boolean;
  builder?: boolean;
  page?: number;
  size?: number;
};

export type FinanceReceipt = {
  id: string;
  version: number;
  etag: string;
  request_id: string;
};

export type FinanceRegister = {
  count: number;
  next: number | null;
  previous: number | null;
  meta: FinanceMeta;
  results: FinanceResult[];
};

export type FinanceReportAccess = {
  report:
    | 'attendance-reports'
    | 'electronic-attendance'
    | 'funding-contracts'
    | 'billing'
    | 'reconciliation'
    | 'supplier-invoices'
    | 'contractors'
    | 'pay-runs'
    | 'timesheets'
    | 'overtime'
    | 'staff-pay'
    | 'service-types';
};

export type FinanceReportDefinition = {
  report:
    | 'attendance-reports'
    | 'electronic-attendance'
    | 'funding-contracts'
    | 'billing'
    | 'reconciliation'
    | 'supplier-invoices'
    | 'contractors'
    | 'pay-runs'
    | 'timesheets'
    | 'overtime'
    | 'staff-pay'
    | 'service-types';
  name: string;
  filters: {
    funding_group?: string;
    last_days?: '7' | '30' | '90';
    invoice?: string;
    start?: string;
    end?: string;
    search?: string;
    status?: string;
    client?: string;
    worker?: string;
    contract?: string;
    funder?: string[];
    service?: string[];
    role?: string[];
    order?: string;
  };
  columns?: string[];
  format: 'Excel' | 'PDF' | 'Word' | 'CSV';
};

export type FinanceReportQuery = {
  report:
    | 'attendance-reports'
    | 'electronic-attendance'
    | 'funding-contracts'
    | 'billing'
    | 'reconciliation'
    | 'supplier-invoices'
    | 'contractors'
    | 'pay-runs'
    | 'timesheets'
    | 'overtime'
    | 'staff-pay'
    | 'service-types';
  query: {
    funding_group?: string;
    last_days?: '7' | '30' | '90';
    invoice?: string;
    start?: string;
    end?: string;
    search?: string;
    status?: string;
    client?: string;
    worker?: string;
    contract?: string;
    funder?: string[];
    service?: string[];
    role?: string[];
    order?: string;
    billing_detail?: boolean;
    funding_summary?: boolean;
    builder?: boolean;
    page?: number;
    size?: number;
  };
  nhs?: string;
};

export type FinanceResult = {
  id: string;
  version: number;
  values: Record<string, string | null>;
  actions: string[];
  lines?: Record<string, string | null>[];
  definition?:
    | FinanceReportDefinition
    | {
        contract: string;
      };
};

export type FinanceRunInput = {
  name: string;
  frequency: 'Weekly' | 'Fortnightly' | 'Monthly';
  starts: string;
  ends: string;
  cutoff: string;
  payday: string;
};

export type FinanceRunPayment = {
  paid_on: string;
  reference: string;
};

export type FinanceSchedule = {
  formats?: ('Excel' | 'PDF' | 'Word' | 'CSV')[];
  description?: string;
  notify?: boolean;
  month_day?: number;
  weekday?: number;
  month_end?: boolean;
  at?: string;
  paused?: boolean;
  cadence: 'Weekly' | 'Monthly' | 'Off';
};

export type FinanceSchedulePreview = {
  date: string | null;
  zone: string;
  time: string | null;
};

export type FinanceSettingsInput = {
  frequency: 'Weekly' | 'Fortnightly' | 'Monthly';
  overtime_multiplier: string;
  approval_threshold: string;
};

export type FinanceSourceEdit = {
  funder_category?: string;
  source_name?: string;
  weekly_limit?: string | null;
  ends?: string | null;
  contract_name?: string;
};

export type FinanceSupplierInput = {
  name: string;
  reference: string;
  category: 'Agency' | 'Contractor';
  unit: 'Hour' | 'Day' | 'Fixed';
  rate: string;
  terms: number;
  email?: string;
};

export type FinanceWorkInput = {
  employment?: string;
  attendance?: string;
  day?: string;
  hours?: string;
  kind: 'Regular' | 'Overtime' | 'Allowance';
  allowance?: string;
  reason: string;
};
