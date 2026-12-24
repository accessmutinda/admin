import { guidance, metricLabel, metricNote } from './finance-metrics';
import { PresetLibrary } from './preset-library';
import type { ExportOutput } from './export-report';
import { ExportCentre } from './export-centre';
import { BillingRegister, invoicePdf } from './billing-register';
import { FundingContracts } from './funding-contracts';
import { ServiceCatalogue } from './service-catalogue';
import { ElectronicAttendance, bookingTitle } from './electronic-attendance';
import {
  AttendanceReport,
  attendanceColumns,
  attendanceTitle,
  attendanceValue,
} from './attendance-report';
import {
  displayCell,
  builderFields,
  columnGroups,
  reportColumnTitle,
  presentationColumns,
} from './report-builder';
import { CardTonePipe } from '../../../../../shared/ui/card-tone.pipe';
import { metrics, charts } from './overview';
import { MatSelectModule } from '@angular/material/select';
import { CvSelect } from '../../../../../shared/ui/select';
import { filter } from 'rxjs';
import {
  ActivatedRoute,
  NavigationEnd,
  NavigationStart,
  Router,
  RouterLink,
} from '@angular/router';
import { REPORT_SCREENS } from '../finance-navigation';
import { CompanyAccessService } from '../../../../../core/access/company-access.service';
import { AuthService } from '../../../../../core/auth/auth.service';
import { ApiError } from '../../../../../core/auth/auth-api';
import {
  Component,
  ChangeDetectorRef,
  computed,
  inject,
  effect,
  untracked,
  DestroyRef,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { A11yModule } from '@angular/cdk/a11y';
import { KeyValuePipe, TitleCasePipe, NgTemplateOutlet } from '@angular/common';
import { quantity, rangeText, pageText, numberText } from './finance-wording';
import { reportInfo, reportWording, hub, pages, sections, forms, choices, actions, labels } from './finance-pages';
import { download, saveFile } from './export-report';
import { GeneratedPreview } from './generated-preview';
import {
  attendanceWorkbook,
  workbookKeys,
  intervalIssue,
  type WorkbookChoice,
} from './attendance-workbook';
import type {
  FinanceRegister,
  FinanceReportDefinition as Definition,
  FinancePresetInput,
  FinanceSchedulePreview,
  FinanceSchedule, FinanceFileRequest, FinanceFileStatus,
  FinanceReceipt,
  FinanceResult,
} from './finance.generated';

// NavigationExtras.info is transient. Angular never serialises it to history.state.
class ReportTransfer {
  constructor(
    readonly scope: string,
    readonly target: string,
    readonly origin: string,
    readonly originId: number | undefined,
    public definition?: Definition,
  ) {}
}

type Fields = Record<string, string>;
type Filters = Record<string, string | string[]>;
type Row = FinanceResult;
type Register = FinanceRegister;
const base = '/manage/finance/';
const payroll = base + 'payroll?view=Payroll&payrollView=';
const links: Fields = {
  'staff-pay': payroll + 'Staff%20pay',
  timesheets: payroll + 'Timesheets',
  overtime: base + 'payroll?view=Overtime',
  settings: base + 'payroll?view=Settings',
  contractors: base + 'billing?view=Contractors',
};
const reports = Object.keys(reportInfo);
@Component({
  selector: 'cv-finance-reporting',
  imports: [
    PresetLibrary,
    ExportCentre,
    GeneratedPreview,
    ServiceCatalogue,
    AttendanceReport,
    ElectronicAttendance,
    BillingRegister,
    FundingContracts,
    MatSelectModule,
    CvSelect,
    CardTonePipe,
    FormsModule,
    RouterLink,
    KeyValuePipe,
    TitleCasePipe,
    A11yModule,
    NgTemplateOutlet,
  ],
  templateUrl: './finance-reporting.html',
  styleUrls: ['./finance-reporting.css', './overview.css', './report-builder.css'],
})
export class FinanceReporting {
  readonly displayCell = displayCell;
  readonly builderFields = builderFields;
  readonly columnGroups = columnGroups;
  readonly periods = ['7', '30', '90'];
  private prepared?: { signature: string; count: number; save: () => void };
  get generatedCount() {
    return this.readyFile ? this.prepared?.count : undefined;
  }
  private initialColumns = true;
  sampleFailed = false;
  get building() {
    return this.area === 'report-builder';
  }
  get visits() {
    return ['attendance-reports', 'electronic-attendance'].includes(this.source);
  }
  columnTitle(c: string) {
    return reportColumnTitle(this.source, c);
  }
  get filterKeys() {
    const facets = this.result?.meta.facets ?? {};
    return Object.keys(builderFields).filter((k) => {
      if (this.visits) return true;
      if (this.source === 'service-types') return ['service', 'role'].includes(k);
      return !!facets[k] || !!this.filters[k];
    });
  }
  get periodRequired() {
    return this.visits || this.source === 'service-types';
  }
  get invalidDates() {
    if (!this.dated || this.range === 'all' || (this.builder && this.range !== 'custom'))
      return false;
    const span =
      Date.parse(String(this.filters['end'])) - Date.parse(String(this.filters['start']));
    return !(span >= 0 && span <= 365 * 86400000);
  }
  get missing() {
    if (!this.reportName.trim()) return 'Enter a report name.';
    if (this.reportName.trim().length > 140)
      return 'Use at most 140 characters for the report name.';
    if ((this.filters['search'] || '') !== (this.result?.meta.filters.search || ''))
      return 'Apply your search with Enter.';
    if (this.invalidDates) return 'Choose a valid date range of up to 366 days.';
    if (!this.available.includes(this.source)) return 'Choose an available source.';
    if (!this.columns.length) return 'Select at least one report column.';
    if (this.sampleFailed) return 'Retry the preview before continuing.';
    return '';
  }
  get outputReason() {
    if (!this.result?.meta.can_export) return 'You do not have permission to export this source.';
    return this.missing || (!this.result.count ? 'No matching records to generate.' : '');
  }
  get readyFile() {
    return this.prepared?.signature === JSON.stringify(this.definition(this.reportName.trim()));
  }
  switchSource() {
    if (reports.some((r) => this.heading(r)[2] === this.reportName))
      this.reportName = this.heading(this.source)[2];
    this.columns = [];
    this.initialColumns = true;
    this.searches = {};
    this.clearLookup();
    this.filters = {};
    this.range = this.periodRequired ? '30' : 'all';
    this.result = undefined;
    this.prepared = undefined;
    this.notice = '';
    void this.load();
  }
  changePeriod() {
    delete this.filters['last_days'];
    if (this.range === 'custom') {
      Object.assign(this.filters, { start: this.result!.meta.start, end: this.result!.meta.end });
    } else {
      delete this.filters['start'];
      delete this.filters['end'];
      if (this.range !== 'all') this.filters['last_days'] = this.range;
    }
    this.refreshSample();
  }
  refreshSample() {
    this.prepared = undefined;
    this.notice = '';
    if (!this.invalidDates) void this.load();
  }
  savePreset() {
    if (this.busy || this.missing || !this.access.can('finance', 'overview', 'create')) return;
    return this.send('saved-reports', this.definition(this.reportName.trim()));
  }
  async generate(save = false) {
    if (this.outputReason || this.busy || this.activeScope !== this.scope()) return;
    if (save && this.readyFile) {
      const file = this.prepared!;
      const token = ++this.ticket;
      this.busy = true;
      this.error = '';
      try {
        const check = await this.auth.api<{ company_id: string }>(
          this.url + 'report-access',
          { report: this.source },
          'POST',
        );
        if (
          this.current(token) &&
          this.readyFile &&
          file === this.prepared &&
          check.company_id === this.access.companyId()
        ) {
          file.save();
          this.notice = 'Downloaded the generated report.';
        }
      } catch (error) {
        if (this.current(token)) this.error = this.failure(error);
      } finally {
        if (this.current(token)) {
          this.busy = false;
          this.cd.markForCheck();
        }
      }
      return;
    }
    this.prepared = undefined;
    return this.send('export', this.definition(this.reportName.trim()), undefined, !save);
  }
  readonly metrics = metrics;
  readonly metricLabel = metricLabel;
  readonly metricNote = metricNote;
  get calculationNotes() {
    if (this.area === 'attendance-reports') return [];
    return guidance[this.source] ?? [];
  }
  graphs: ReturnType<typeof charts> = [];
  range = '30';
  searches: Fields = {};
  readonly facets = [
    ['funder', 'Funder'],
    ['service', 'Service type'],
  ];
  get canLookupNhs() {
    return this.building && this.visits && this.access.can('care', 'records', 'read');
  }
  private nhsMatches?: string[];
  get nhsSearch() {
    return (this.searches['client'] || '').replace(/[ -]/g, '');
  }
  get validNhsSearch() {
    return /^[0-9]{10}$/.test(this.nhsSearch);
  }
  async lookupClient() {
    if (!this.canLookupNhs || this.busy || !this.validNhsSearch) return;
    const token = ++this.ticket;
    this.busy = true;
    this.error = '';
    const term = this.nhsSearch;
    try {
      const data = await this.auth.api<Register>(
        this.url + 'report-query',
        {
          report: this.source,
          nhs: term,
          query: { ...this.appliedFilters(this.result!), builder: true, page: 1, size: 1 },
        },
        'POST',
      );
      if (
        this.current(token) &&
        term === this.nhsSearch &&
        data.meta.company_id === this.access.companyId()
      ) {
        this.nhsMatches = (data.meta.facets['client'] ?? []).map(([id]) => id);
        this.notice = this.nhsMatches.length
          ? 'Match found. Select the service user.'
          : 'No matching service user in this period.';
      }
    } catch (error) {
      if (this.current(token)) this.error = this.failure(error);
    } finally {
      if (this.current(token)) {
        this.busy = false;
        this.cd.markForCheck();
      }
    }
  }
  clearLookup() {
    this.nhsMatches = undefined;
  }
  optionsFor(key: string) {
    const query = this.searches[key]?.toLowerCase() || '';
    return (
      this.result?.meta.facets[key]?.filter(
        ([id, label]) =>
          this.filters[key]?.includes(id) ||
          (key === 'client' && this.nhsMatches
            ? this.nhsMatches.includes(id)
            : label.toLowerCase().includes(query)),
      ) ?? []
    );
  }
  applyRange() {
    if (this.busy || (this.range === 'custom' && this.invalidDates)) return;
    if (this.range !== 'custom') {
      const date = new Date(this.result!.meta.today + 'T00:00:00Z');
      this.filters['end'] = this.result!.meta.today;
      date.setUTCDate(date.getUTCDate() - Number(this.range) + 1);
      this.filters['start'] = date.toISOString().slice(0, 10);
    }
    void this.load();
  }
  carry(target: string) {
    const { start, end, funder, service } = this.result!.meta.filters;
    const dates = { start: start || this.result!.meta.start, end: end || this.result!.meta.end };
    if (target === 'pay-runs') return dates;
    const source = target === 'report-builder' ? this.available.find((name) =>
      ['attendance-reports', 'electronic-attendance', 'billing', 'funding-contracts', 'reconciliation'].includes(name)
    ) : undefined;
    return { ...dates, funder, service, source };
  }
  get exportContext() {
    const q = this.route.snapshot.queryParamMap;
    return { start: q.get('start'), end: q.get('end'), funder: q.getAll('funder'), service: q.getAll('service') };
  }
  private activeScope = '';
  private activeRoute = '';
  private readonly router = inject(Router);
  private readonly navigationStart = toSignal(
    this.router.events.pipe(filter((event) => event instanceof NavigationStart)),
  );
  private back?: ReportTransfer;
  reportName = '';
  async preview(
    definition = this.definition(this.reportName || this.heading(this.source)[2]),
    target = 'report-preview',
  ) {
    if (
      this.busy ||
      this.activeScope !== this.scope() ||
      !this.allowed(target) ||
      !this.available.includes(definition.report) ||
      !this.allowed(definition.report)
    ) {
      this.error = 'You do not have access to this report.';
      return;
    }
    const info = this.reportTransfer(definition, target);
    await this.router.navigate([base + target], {
      queryParams: { source: definition.report },
      info,
    });
  }

  reportTransfer(definition: Definition, target: string) {
    return new ReportTransfer(
      this.activeScope,
      target,
      this.area,
      this.router.lastSuccessfulNavigation()?.id,
      structuredClone(definition),
    );
  }

  private takeReport(scope: string) {
    const navigation = this.router.currentNavigation() ?? this.router.lastSuccessfulNavigation();
    const info = navigation?.extras.info;
    const start = this.navigationStart();
    const back = this.back;
    this.back = undefined;
    if (info instanceof ReportTransfer) {
      const definition = info.definition;
      info.definition = undefined;
      if (!definition || info.scope !== scope || info.target !== this.area) return null;
      if (info.origin === 'report-builder' || info.origin === 'report-preview') {
        // Only the immediately preceding editor or preview may restore this snapshot.
        this.back = new ReportTransfer(
          scope,
          info.origin,
          this.area,
          info.originId,
          structuredClone(definition),
        );
      }
      return definition;
    }
    if (
      back &&
      start?.id === navigation?.id &&
      start?.restoredState?.navigationId === back.originId &&
      back.originId !== undefined &&
      back.target === this.area &&
      back.scope === scope
    )
      return back.definition;
    return undefined;
  }

  private unavailable() {
    this.source = '';
    this.back = undefined;
    this.result = undefined;
    this.error =
      'Report definition unavailable. Open Report Builder or a saved preset to continue.';
  }

  private readonly auth = inject(AuthService);
  readonly access = inject(CompanyAccessService);
  // Focus and polling return new objects. Only effective access and identity
  // determine whether the existing Finance workspace may remain mounted.
  private readonly scope = computed(() => {
    const context = this.access.context();
    const sorted = (values?: string[] | null) => (values ? [...values].sort() : null);
    return JSON.stringify([
      this.auth.profile()?.id,
      this.access.companyId(),
      context && [
        context.company_id,
        context.company_active,
        context.platform,
        sorted(context.branch_ids),
        sorted(context.permissions),
        sorted(context.enabled_modules),
        sorted(context.enabled_submodules),
      ],
    ]);
  });

  private current(token: number) {
    return this.ticket === token && this.activeScope === this.scope();
  }

  private readonly cd = inject(ChangeDetectorRef);
  private readonly route = inject(ActivatedRoute);
  private readonly navigation = toSignal(
    this.router.events.pipe(filter((event) => event instanceof NavigationEnd)),
  );
  private ticket = 0;
  centreTask: 'export' | 'preset' | 'schedule' | 'original' | 'email' | 'rerun' | '' = '';
  private centreTicket = 0;
  private readonly emptyExport = 'No records match the selected report and date range. Try changing your filters.';
  historyError = '';

  private beginCentre(task: FinanceReporting['centreTask']) {
    this.centreTask = task;
    this.centreTicket = this.ticket;
    this.cd.markForCheck();
  }

  clearCentreFeedback(schedule = false) {
    if (schedule ? this.centreTask !== 'schedule' : !['export', 'preset'].includes(this.centreTask)) return;
    // Invalidate only the operation, never an independent history refresh.
    if (this.busy && this.ticket === this.centreTicket) {
      ++this.ticket;
      this.busy = false;
    }
    this.centreTask = '';
    this.notice = this.error = '';
    this.cd.markForCheck();
  }

  private centreFailure(e: unknown) {
    if (e instanceof ApiError) {
      if (e.status === 401 || e.status === 403) {
        this.failure(e); // Retain the existing access reset.
        this.centreTask = '';
        return 'You do not have permission to perform this Finance action.';
      }
      if (!e.status) return 'Could not connect to the server. Check your connection and retry.';
      if (this.centreTask === 'original' && [404, 410].includes(e.status))
        return 'This file is no longer available. Run the report again to generate a new file.';
      if (e.status === 400) return 'Check the selected settings and retry.';
    }
    switch (this.centreTask) {
      case 'original': return 'Original unavailable. Check file access and retry.';
      case 'email': return 'Email notification unavailable. Check the delivery settings and retry.';
      case 'preset': return 'Could not save the preset. Please retry.';
      case 'schedule': return 'Could not save the schedule. Please retry.';
      case 'export':
      case 'rerun': return 'Could not generate the report. Please retry.';
      default: return 'Could not load export history. Please retry.';
    }
  }
  private url = '';
  private key = '';
  private lastPayload = '';
  readonly hub = hub;
  readonly screens = REPORT_SCREENS;
  readonly formats: Definition['format'][] = ['Excel', 'PDF', 'Word', 'CSV'];
  readonly itemsFields = ['description', 'quantity', 'rate', 'vat'];
  readonly actions = actions;
  readonly labels = labels;
  readonly forms = forms;
  area = '';
  source = '';
  panel = '';
  error = '';
  notice = '';
  busy = false;
  result?: Register;
  selected?: Row;
  claims: Row[] = [];
  readonly claimLimit = 500;
  get creatingClaim() {
    return this.area === 'electronic-attendance' &&
      this.route.snapshot.queryParamMap.get('view') === 'Create Claim' &&
      this.allowed('billing') && this.access.can('finance', 'clients', 'create');
  }
  claimSelected(row: Row) {
    return this.claims.some((item) => item.id === row.id);
  }
  contract(row: Row) {
    return row.definition && 'contract' in row.definition ? row.definition.contract : null;
  }
  canClaim(row: Row) {
    const v = row.values;
    return (
      this.visits &&
      row.actions.includes('claim') &&
      !!this.contract(row) &&
      !!v['Logged start'] &&
      !!v['Logged end'] &&
      Number(v['Actual minutes']) > 0 &&
      (this.area === 'electronic-attendance'
        ? v['Validation status'] === 'Validated'
        : ['Complete', 'Corrected'].includes(v['Status'] ?? ''))
    );
  }
  selectClaim(row: Row) {
    if (!this.canClaim(row)) return;
    if (this.claims.length && this.contract(row) !== this.contract(this.claims[0])) return;
    if (!this.claimSelected(row) && this.claims.length >= this.claimLimit) {
      this.error = 'Create this draft or clear the selection before adding more records.';
      return;
    }
    this.claims = this.claimSelected(row)
      ? this.claims.filter((r) => r.id !== row.id)
      : [...this.claims, row];
  }
  get hasClaims() {
    return !this.builder && this.result?.results.some((r) => this.canClaim(r));
  }
  get missingSource() {
    const opts = this.result?.meta.options;
    if (!opts) return null;
    if (opts['employment']?.length === 0)
      return ['/manage/people/staff', 'Staff records', 'There are no eligible employees.'];
    if (opts['client']?.length === 0)
      return [
        '/manage/clients',
        'Service users',
        'Add a service user before recording a funding contract.',
      ];
    if (opts['supplier']?.length === 0)
      return [
        '/manage/finance/billing',
        'Suppliers',
        'Add a supplier before recording an invoice.',
      ];
    return null;
  }
  filters: Filters = {};
  columns: string[] = [];
  fields: Fields = {};
  items: Fields[] = [];
  format: Definition['format'] = 'Excel';
  private retryQuery?: { page: number; filters: Filters; keepDraft: boolean };
  page = 1;
  size = 8;
  available: string[] = [];
  constructor() {
    inject(DestroyRef).onDestroy(() => this.ticket++);
    effect(() => {
      this.navigation();
      const p = this.route.snapshot.paramMap,
        q = this.route.snapshot.queryParamMap,
        cid = this.access.companyId(),
        scope = this.scope();
      untracked(() => {
        if (scope === this.activeScope && this.router.url === this.activeRoute) return;
        const context = this.access.context();
        this.activeScope = scope;
        this.activeRoute = this.router.url;
        // Permission changes can end here without a request to refresh the view.
        if (this.builder || this.visits || ['overview', 'funding-contracts', 'billing', 'saved-reports', 'exports-downloads'].includes(this.area))
          this.cd.markForCheck();
        this.prepared = undefined;
        this.initialColumns = true;
        this.sampleFailed = false;
        this.graphs = [];
        this.range = '30';
        this.searches = {};
        this.clearLookup();
        ++this.ticket;
        this.url = this.source = '';
        this.available = [];
        this.claims = [];
        this.result = undefined;
        this.busy = false;
        this.centreTask = '';
        this.historyError = '';
        this.panel = this.error = this.notice = '';
        this.selected = undefined;
        this.fields = {};
        this.items = [];
        this.lastPayload = this.key = '';
        this.filters = {};
        this.columns = [];
        this.format = 'Excel';
        this.reportName = '';

        this.retryQuery = undefined;
        this.size = 8;
        this.page = 1;
        this.area = p?.get('area') || 'overview';
        if (this.area === 'electronic-attendance') this.size = 10;
        const report = this.takeReport(scope);
        const view = q?.get('view'),
          sub = q?.get('payrollView');
        if (this.area === 'payroll')
          this.area =
            view === 'Settings'
              ? 'settings'
              : view === 'Overtime'
                ? 'overtime'
                : sub === 'Timesheets'
                  ? 'timesheets'
                  : sub === 'Pay runs'
                    ? 'pay-runs'
                    : 'staff-pay';
        if (this.area === 'billing')
          this.area =
            view === 'Contractors'
              ? 'contractors'
              : q?.get('invoiceView') === 'Suppliers'
                ? 'supplier-invoices'
                : 'billing';
        if (!context || !cid || cid !== context.company_id) {
          this.back = undefined;
          this.error = 'Select an authorised company to open Finance.';
          return;
        }
        this.url = '/companies/' + cid + '/finance/';
        this.available = reports.filter((r) => this.allowed(r));
        const requested = report?.report ?? q?.get('source') ?? this.available[0];
        this.source = this.builder ? this.available.find((r) => r === requested) || '' : this.area;
        if (
          !this.source ||
          !this.allowed(this.area) ||
          (!this.builder &&
            !this.screens.some((s) => s.key === this.area) &&
            !Object.hasOwn(sections, this.area))
        ) {
          this.back = undefined;
          this.error = 'You do not have access to this finance workspace.';
          this.source = '';
          return;
        }
        if (
          report === null ||
          (this.area === 'report-preview' && !report) ||
          (report && !report.columns?.length)
        ) {
          this.unavailable();
          return;
        }
        if (report) {
          this.filters = report.filters;
          this.format = report.format;
          this.columns = report.columns!;
          this.reportName = report.name;
          this.initialColumns = false;
        }
        if (!report && this.dated && q?.get('start') && q.get('end'))
          this.filters = { start: q.get('start')!, end: q.get('end')! };
        if (
          this.filters['start'] &&
          ['overview', 'attendance-reports', 'electronic-attendance', 'funding-contracts'].includes(
            this.area,
          )
        )
          this.range = 'custom';
        if (
          !report &&
          [
            'overview',
            'attendance-reports',
            'electronic-attendance',
            'billing',
            'reconciliation',
            'funding-contracts',
          ].includes(this.source)
        )
          for (const key of ['service', 'funder'])
            if (q?.has(key)) this.filters[key] = q.getAll(key);
        if (this.creatingClaim) this.filters['status'] = 'Validated';
        if (this.area === 'billing') this.range = this.filters['start'] ? 'custom' : 'all';
        if (this.area === 'funding-contracts') {
          for (const k of ['client', 'contract', 'status', 'funding_group'])
            if (q?.get(k)) this.filters[k] = q.get(k)!;
        }
        if (this.building) {
          this.range = String(
            this.filters['last_days'] ||
              (this.filters['start'] ? 'custom' : this.periodRequired ? '30' : 'all'),
          );
          if (!this.reportName) this.reportName = this.heading(this.source)[2];
        }
        void this.load();
      });
    });
  }
  get builder() {
    return ['report-preview', 'report-builder'].includes(this.area);
  }
  readonly qty = quantity;
  readonly num = numberText;
  readonly rangeText = rangeText;
  readonly pageText = pageText;
  get description() {
    if (this.creatingClaim) return 'Create a draft invoice from validated electronic attendance.';
    if (this.area !== 'report-preview') return this.title[3];
    if (!this.result || !this.available.includes(this.source)) return '';
    return reportWording(this.source)?.preview || this.title[3];
  }
  get emptyText() {
    if (this.busy || this.error || !this.result) return '';
    return reportWording(this.source)?.empty ?? 'No records match the selected filters.';
  }
  get title() {
    return this.heading(this.area);
  }
  heading(area: string) {
    return sections[area] ?? pages[this.screens.find((s) => s.key === area)?.screen ?? 0];
  }
  allowed(area: string) {
    return this.access.canPath(links[area] ?? base + area);
  }
  get tabs() {
    return (
      ['timesheets', 'staff-pay', 'pay-runs', 'overtime', 'settings'].includes(this.source)
        ? ['staff-pay', 'timesheets', 'overtime', 'pay-runs', 'settings', 'electronic-attendance']
        : [
              'billing',
              'contractors',
              'supplier-invoices',
              'funding-contracts',
              'reconciliation',
            ].includes(this.source)
          ? [
              'billing',
              'electronic-attendance',
              'funding-contracts',
              'supplier-invoices',
              'contractors',
              'reconciliation',
            ]
          : []
    ).filter((a) => this.allowed(a));
  }
  routeFor(a: string) {
    return (links[a] ?? base + a).split('?')[0];
  }
  paramsFor(a: string) {
    return Object.fromEntries(new URLSearchParams(links[a]?.split('?')[1] || ''));
  }
  get dated() {
    if (this.area === 'funding-contracts') return true;
    return [
      'overview',
      'attendance-reports',
      'electronic-attendance',
      'service-types',
      'billing',
      'supplier-invoices',
      'reconciliation',
      'timesheets',
      'overtime',
      'pay-runs',
    ].includes(this.source);
  }
  multi(key: string) {
    return ['funder', 'role', 'service'].includes(key);
  }
  private failure(e: unknown) {
    if (e instanceof ApiError) {
      if ([401, 403].includes(e.status)) {
        this.result = this.selected = undefined;
        this.panel = this.reportName = this.key = this.lastPayload = '';
        this.fields = {};
        this.items = [];
        this.claims = [];
        this.filters = {};
        this.columns = [];
        this.searches = {};
        this.clearLookup();
        this.prepared = undefined;
        this.initialColumns = true;
        this.sampleFailed = false;
        this.graphs = [];
        this.back = undefined;
        this.retryQuery = undefined;
      }
      return [
        e.message,
        ...Object.entries(e.fieldErrors ?? {}).map(([k, v]) => k + ' – ' + v.join(' ')),
      ].join(' ');
    }
    return 'Finance is unavailable. Please retry.';
  }
  // Paging, sorting and output use the last successful query. The controls
  // may already contain edits that have not been applied to the register.
  private appliedFilters(data: Register): Filters {
    const filters: Filters = structuredClone(data.meta.filters);
    if (filters['last_days']) return filters;
    if (
      this.visits ||
      this.source === 'service-types' ||
      this.area === 'overview' ||
      this.area === 'funding-contracts'
    )
      Object.assign(filters, { start: data.meta.start, end: data.meta.end });
    return filters;
  }

  pageTo(page: number, order?: string) {
    if (!this.result || this.busy) return;
    const applied = this.appliedFilters(this.result);
    if (order) applied['order'] = order;
    return this.load(page, false, applied);
  }

  retry() {
    const query = this.retryQuery;
    if (!query) return this.load();
    return this.load(query.page, false, query.filters, query.keepDraft);
  }

  async load(page = 1, reset = false, query?: Filters, keepDraft = !!query, refreshCentre = false) {
    if (!this.source || !this.url || this.activeScope !== this.scope()) return;
    const token = ++this.ticket;
    this.busy = true;
    if (this.area === 'exports-downloads') {
      this.historyError = '';
      if (!refreshCentre) {
        this.centreTask = '';
        this.notice = '';
      }
    }
    if (!refreshCentre) this.error = '';
    if (
      !this.building &&
      !(this.area === 'report-preview' && query) &&
      ![
        'overview',
        'attendance-reports',
        'electronic-attendance',
        'funding-contracts',
        'billing',
        'exports-downloads',
        'saved-reports',
        'service-types',
      ].includes(this.area)
    )
      this.result = undefined;
    this.panel = '';
    this.selected = undefined;
    // Page and filter requests replace row objects. Keep the explicit IDs until
    // cleared, submitted, or access/workspace changes.
    if (!this.visits || this.builder) this.claims = [];
    if (reset) {
      this.size = this.area === 'electronic-attendance' ? 10 : 8;
      this.format = 'Excel';
      this.notice = '';
      this.reportName = '';
      this.filters = {};
      this.columns = [];
    }
    const draft = structuredClone(this.filters);
    const requested = query ?? draft;
    this.retryQuery = undefined;
    const params = new URLSearchParams({
      page: String(page),
      size: String(this.area === 'saved-reports' ? 100 : this.building ? 10 : this.size),
    });
    if (
      (this.builder && this.visits && !this.columns.includes('Booking reference')) ||
      this.area === 'attendance-reports'
    )
      params.set('builder', 'true');
    if (this.area === 'funding-contracts') params.set('funding_summary', 'true');
    const filters = Object.fromEntries(Object.entries(requested).filter(([, v]) => v?.length));
    if (this.building && this.periodRequired && !filters['start'] && !filters['last_days'])
      filters['last_days'] = this.range;
    // Page through the same company dates even across midnight. A new run
    // resolves the rolling period again, and saved presets retain the rule.
    const rolling =
      this.builder && query && this.result ? this.result.meta.filters.last_days : undefined;
    if (rolling && this.result) {
      delete filters['last_days'];
      Object.assign(filters, { start: this.result.meta.start, end: this.result.meta.end });
    }
    if (!this.builder) {
      for (const [k, v] of Object.entries(filters))
        for (const item of Array.isArray(v) ? v : [v]) if (item) params.append(k, item);
      if (this.area === 'billing') params.set('billing_detail', 'true');
    }
    try {
      const data = this.builder
        ? await this.auth.api<Register>(
            this.url + 'report-query',
            {
              report: this.source,
              query: {
                ...filters,
                page,
                size: this.building ? 10 : this.size,
                ...(params.has('builder') ? { builder: true } : {}),
              },
            },
            'POST',
          )
        : await this.auth.api<Register>(this.url + this.source + '?' + params);
      if (!this.current(token)) return;
      if (data.meta.company_id !== this.access.companyId()) {
        this.result = undefined;
        throw new Error('Company changed');
      }
      if (this.area === 'saved-reports') {
        // Library filters operate across every authorised page.
        while (data.next) {
          params.set('page', String(data.next));
          const more = await this.auth.api<Register>(this.url + this.source + '?' + params);
          if (!this.current(token)) return;
          if (more.meta.company_id !== data.meta.company_id || more.next === data.next)
            throw new Error('Preset list changed');
          data.results.push(...more.results);
          data.next = more.next;
        }
      }
      if (rolling) {
        delete data.meta.filters.start;
        delete data.meta.filters.end;
        data.meta.filters.last_days = rolling;
      }
      if (this.area === 'overview') this.graphs = charts(data.meta.charts);
      if (this.building) {
        this.sampleFailed = false;
        const previous = this.result?.meta.facets;
        for (const key of Object.keys(this.filters)) {
          if (!previous?.[key]) continue;
          const values = new Map<string, string>();
          for (const [id, label] of [...previous[key], ...(data.meta.facets[key] ?? [])])
            values.set(id, label);
          data.meta.facets[key] = Array.from(values);
        }
      }
      if (this.area === 'attendance-reports') {
        this.columns = attendanceColumns.filter((key) => data.meta.columns.includes(key));
        if (!this.columns.length) this.columns = [...data.meta.columns];
      }
      if (this.builder && this.columns.some((column) => !data.meta.columns.includes(column))) {
        this.unavailable();
        return;
      }
      this.result = data;
      this.page = page;
      if (!keepDraft && JSON.stringify(draft) === JSON.stringify(this.filters))
        this.filters = this.appliedFilters(data);
      else if (data.meta.filters.order) this.filters['order'] = data.meta.filters.order;
      if (this.area === 'billing') {
        // Keep saved register presets compatible with the shared report builder.
        this.columns = data.meta.columns.filter((key) =>
          [
            'Invoice',
            'Party',
            'Contract',
            'Issued',
            'Due',
            'Lines',
            'Total',
            'Paid',
            'Balance',
            'Status',
          ].includes(key),
        );
      }
      if (!this.columns.length && (!this.building || this.initialColumns))
        this.columns =
          this.building &&
          this.visits &&
          presentationColumns.every((c) => data.meta.columns.includes(c))
            ? [...presentationColumns]
            : [...data.meta.columns];
      this.initialColumns = false;
    } catch (e) {
      if (this.current(token)) {
        this.retryQuery = { page, filters: requested, keepDraft };
        this.sampleFailed = true;
        if (this.area !== 'exports-downloads') this.error = this.failure(e);
        else if (this.result && !(e instanceof ApiError && [401, 403].includes(e.status)))
          this.historyError = 'Could not refresh export history. Please retry.';
        else {
          this.notice = '';
          this.error = this.centreFailure(e);
        }
      }
    } finally {
      if (this.current(token)) {
        this.busy = false;
        this.cd.markForCheck();
      }
    }
  }
  sort(c: string) {
    return this.pageTo(this.page, this.result?.meta.filters.order === c ? '-' + c : c);
  }
  toggle(c: string) {
    this.columns = this.columns.includes(c)
      ? this.columns.filter((k) => k !== c)
      : [...this.columns, c];
  }
  width(v: string, list: string[][]) {
    return (100 * Number(v)) / Number(list[0][1]);
  }
  open(command: string, row?: Row) {
    if (command === 'claim' && (!row || !this.canClaim(row) ||
      (this.claims.length && !this.claimSelected(row)))) return;
    this.panel = command;
    this.selected = row;
    this.error = this.notice = this.lastPayload = '';
    this.fields = {};
    this.items = [{}];
    if (command === 'claim' && row && !this.claims.length) this.claims = [row];
    if (command === 'save') this.fields['name'] = this.reportName || this.heading(this.source)[2];
    if (command === 'pay') this.fields['paid_on'] = this.result!.meta.today;
  }
  get editor() {
    let list = forms[this.panel] ?? ['reason'];
    if (this.panel === 'pay' && this.source === 'pay-runs') return list.slice(0, 2);
    return list.map((k) =>
      k === 'hours' && this.fields['kind'] === 'Allowance' ? 'allowance' : k,
    );
  }
  options(key: string) {
    return this.result?.meta.options[key] ?? choices[key]?.map((v) => [v, v]);
  }
  input(key: string) {
    if (
      [
        'paid_on',
        'starts',
        'ends',
        'issued',
        'due',
        'effective',
        'day',
        'cutoff',
        'payday',
      ].includes(key)
    )
      return 'date';
    if (
      [
        'rate',
        'vat',
        'quantity',
        'terms',
        'amount',
        'weekly_limit',
        'weekly_hours',
        'hours',
        'hourly_rate',
        'allowance',
        'overtime_multiplier',
        'approval_threshold',
      ].includes(key)
    )
      return 'number';
    return key === 'email' ? 'email' : 'text';
  }
  definition(name: string): Definition {
    return {
      report: this.source as Definition['report'],
      name,
      format: this.format,
      columns: [...this.columns],
      filters: this.appliedFilters(this.result!),
    };
  }
  report(row: Row) {
    return row.definition && 'report' in row.definition ? row.definition : undefined;
  }
  async submit() {
    if (!this.panel || !this.result || this.busy || this.activeScope !== this.scope()) return;
    let path = this.source,
      body: unknown = this.fields,
      version: number | undefined;
    const row = this.selected;
    if (row) {
      if (this.panel === 'claim') {
        if (!this.canClaim(row) || !this.claimSelected(row) || this.claims.length > this.claimLimit ||
          this.claims.some((r) => !this.canClaim(r) || this.contract(r) !== this.contract(row))) return;
        path = 'billing';
        body = {
          contract: row.definition && 'contract' in row.definition ? row.definition.contract : null,
          attendance: this.claims.map((r) => r.id),
        };
      } else if (this.panel === 'import') {
        path = 'timesheets';
        body = { kind: 'Regular', attendance: row.id, reason: this.fields['reason'] };
      } else {
        path += '/' + row.id + '/' + this.panel;
        version = row.version;
      }
    } else if (this.panel === 'save') {
      path = 'saved-reports';
      body = this.definition(this.fields['name']);
    } else if (path === 'supplier-invoices') body = { ...this.fields, items: this.items };
    else if (path === 'overtime') body = { ...this.fields, kind: 'Overtime' };
    else if (path === 'settings') version = this.result!.meta.version ?? undefined;
    else if (path === 'timesheets') {
      const { allowance, hours, ...rest } = this.fields;
      body = { ...rest, ...(rest['kind'] === 'Allowance' ? { allowance } : { hours }) };
    }
    if (
      this.source === 'funding-contracts' &&
      ['edit-source', 'funding-contracts'].includes(this.panel)
    ) {
      body = {
        ...this.fields,
        ends: this.fields['ends'] || null,
        weekly_limit: this.fields['weekly_limit'] === '' ? null : this.fields['weekly_limit'],
      };
    }
    await this.send(path, body, version);
  }
  async exportReport(
    def = this.definition(this.reportName || this.heading(this.source)[2]),
    output?: ExportOutput,
  ) {
    await this.send('export', def, undefined, false, undefined, output);
  }
  async downloadPreview(format: Definition['format'], choice?: WorkbookChoice) {
    if (this.area !== 'report-preview' || !this.result?.meta.can_export || !this.result.count)
      return;
    const def = this.definition(this.reportName || this.heading(this.source)[2]);
    def.format = format;
    // Downloads use the dates already resolved for this preview, even after midnight.
    if (def.filters.last_days) {
      delete def.filters.last_days;
      Object.assign(def.filters, { start: this.result.meta.start, end: this.result.meta.end });
    }
    if (choice) {
      if (!this.visits || format !== 'Excel' || (choice.layout === 'both' && !choice.rule)) return;
      def.columns = workbookKeys(choice.layout);
      if (!def.columns.every((key) => this.result?.meta.columns.includes(key))) return;
    }
    await this.send('export', def, undefined, false, choice);
  }
  async fileAction(path: string, request?: FinanceFileRequest, filename = '', rerun = false) {
    if (this.busy || this.activeScope !== this.scope()) return;
    const token = ++this.ticket;
    this.busy = true;
    this.error = this.notice = '';
    this.beginCentre(request ? (rerun ? 'rerun' : 'export') : filename ? 'original' : 'email');
    let generated = false;
    try {
      if (!filename) {
        const payload = JSON.stringify([path, request && {...request, password: !!request.password}]);
        if (payload !== this.lastPayload) {
          this.key = crypto.randomUUID();
          this.lastPayload = payload;
        }
        const job = await this.auth.api<FinanceFileStatus>(this.url + path, request ?? {}, 'POST',
          {'Idempotency-Key': this.key});
        if (!this.current(token)) return;
        this.lastPayload = '';
        generated = !!request;
        if (!request) {
          if (job.delivery === 'Email submitted') this.notice = 'Email notification submitted.';
          else this.error = 'Email notification was not submitted. Check delivery settings and retry.';
        } else if (job.status !== 'Completed') {
          this.error = 'Generation failed. Run the report again to retry.';
        } else if (job.empty) {
          this.notice = this.emptyExport;
        } else if (!job.filename) {
          this.error = 'No file is available. Run the report again.';
        } else {
          filename = job.filename;
          path = 'exports-downloads/' + job.id + '/original';
        }
      }
      if (filename) {
        const blob = await this.auth.api<Blob>(this.url + path, {}, 'POST', {}, 'blob');
        if (!this.current(token)) return;
        saveFile(blob, filename);
        this.notice = 'Download started.';
      }
      if (this.current(token)) await this.load(request ? 1 : this.page, false, undefined, false, true);
    } catch (error) {
      if (!this.current(token)) return;
      this.notice = '';
      this.error = this.centreFailure(error);
      if (generated && this.result) {
        this.error = 'Report generated, but the download could not start. Retry from Export History.';
        await this.load(1, false, undefined, false, true);
      }
    } finally {
      if (this.current(token)) {
        this.busy = false;
        this.cd.markForCheck();
      }
    }
  }

  async exportPage(path: 'exports-downloads' | 'saved-reports', page = 1) {
    const scope = this.activeScope;
    const token = this.ticket;
    if (!scope || scope !== this.scope()) return;
    try {
      const data = await this.auth.api<Register>(this.url + path + '?size=100&page=' + page);
      if (scope === this.scope() && data.meta.company_id === this.access.companyId()) return data;
    } catch (error) {
      if (this.current(token) && this.area === 'exports-downloads' &&
          error instanceof ApiError && error.status === 401) {
        this.notice = '';
        this.error = this.centreFailure(error);
        this.cd.markForCheck();
      }
    }
    return;
  }

  async previewSchedule(row: Row, settings: FinanceSchedule) {
    if (this.busy || this.activeScope !== this.scope()) return;
    const token = ++this.ticket;
    this.busy = true;
    this.error = '';
    try {
      const result = await this.auth.api<FinanceSchedulePreview>(
        this.url + 'saved-reports/' + row.id + '/schedule-preview', settings, 'POST',
        { 'If-Match': '"v' + row.version + '"' },
      );
      if (this.current(token)) return result;
    } catch (error) {
      if (this.current(token)) this.error = this.failure(error);
    } finally {
      if (this.current(token)) {
        this.busy = false;
        this.cd.markForCheck();
      }
    }
    return undefined;
  }
  schedulePreset(row: Row, settings: FinanceSchedule) {
    return this.send('saved-reports/' + row.id + '/schedule', settings, row.version);
  }
  runPreset(row: Row) {
    const def = this.report(row);
    if (def) {
      const formats = row.values['Formats']?.split(', ');
      return this.send('export', { ...def, preset_id: row.id }, row.version, false, undefined,
        undefined, formats && formats.length > 1 ? formats : undefined);
    }
    return;
  }
  saveExport(def: FinancePresetInput) {
    return this.send('saved-reports', def);
  }
  scheduleExport(row: Row, cadence: string, notify?: boolean) {
    const v = row.values;
    const plan = {
      cadence, ...(notify !== undefined ? {notify} : {}),
      ...(cadence !== 'Off' && v['Time'] ? {at:v['Time']} : {}),
      ...(cadence === 'Weekly' && v['Weekday'] ? {weekday:Number(v['Weekday'])} : {}),
      ...(cadence === 'Monthly' && v['Month end'] === 'Yes' ? {month_end:true} : {}),
      ...(cadence === 'Monthly' && v['Month day'] ? {month_day:Number(v['Month day'])} : {}),
    };
    return this.send('saved-reports/' + row.id + '/schedule', plan, row.version);
  }

  private async send(
    path: string,
    body: unknown,
    version?: number,
    prepareOnly = false,
    choice?: WorkbookChoice,
    output?: ExportOutput,
    presetFormats?: string[],
  ) {
    if (this.busy || !this.result || this.activeScope !== this.scope()) return;
    const token = ++this.ticket,
      payload = JSON.stringify([path, version, body]);
    if (payload !== this.lastPayload) {
      this.key = crypto.randomUUID();
      this.lastPayload = payload;
    }
    const headers: Fields = { 'Idempotency-Key': this.key };
    if (version) headers['If-Match'] = '"v' + version + '"';
    this.busy = true;
    this.error = this.notice = '';
    if (this.area === 'exports-downloads')
      this.beginCentre(path === 'export' ? (output?.rerun ? 'rerun' : 'export') :
        path === 'saved-reports' ? 'preset' : 'schedule');
    try {
      const data = await this.auth.api<Register | FinanceReceipt>(
        this.url + path,
        body,
        'POST',
        headers,
      );
      if (!this.current(token)) return;
      this.lastPayload = '';
      if ('results' in data) {
        if (data.meta.company_id !== this.access.companyId()) return;
        const def = body as Definition,
          cols = data.meta.columns;
        if (
          this.building &&
          (data.results.length !== data.count ||
            JSON.stringify(cols) !== JSON.stringify(def.columns))
        ) {
          this.error = 'The generated report is incomplete. Run the report again.';
          return;
        }
        if (
          this.area === 'report-preview' &&
          (data.results.length !== data.count ||
            data.count !== this.result.count ||
            JSON.stringify(cols) !== JSON.stringify(def.columns) ||
            (def.filters.start &&
              (data.meta.start !== def.filters.start || data.meta.end !== def.filters.end)))
        ) {
          this.error = 'The report changed. Refresh the preview before downloading.';
          return;
        }
        if (choice) {
          if (choice.layout !== 'sheet1' && choice.rule === 'positive') {
            const metrics = this.result.meta.metrics;
            const issues = data.results.map((row) => intervalIssue(row.values));
            if (
              issues.filter((issue) => issue === 'Missing interval').length !==
                Number(metrics['Missing intervals']) ||
              issues.filter((issue) => issue === 'Invalid interval').length !==
                Number(metrics['Invalid intervals'])
            ) {
              this.error = 'The interval counts changed. Refresh the preview before downloading.';
              return;
            }
          }
          const bytes = await attendanceWorkbook(data.results, choice);
          if (!this.current(token)) return;
          saveFile(
            new Blob([bytes], {
              type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            }),
            def.name + '.xlsx',
          );
          const excluded =
            choice.rule === 'positive'
              ? data.results.filter((row) => intervalIssue(row.values)).length
              : 0;
          this.notice =
            choice.layout === 'sheet1'
              ? 'Download started for ' + quantity(data.count, 'raw row') + '.'
              : 'Sheet2 included ' +
                quantity(data.count - excluded, 'row') +
                ' and excluded ' +
                numberText(excluded) +
                '.';
          return;
        }
        if (this.area === 'billing' && def.format === 'PDF' && def.filters.invoice) {
          if (
            !data.count ||
            data.count !== data.results.length ||
            data.results.some((line) => line.id !== def.filters.invoice)
          ) {
            this.error = 'The selected invoice is unavailable. Reload the register.';
            return;
          }
          const pdf = await invoicePdf(data.results);
          if (!this.current(token)) return;
          saveFile(pdf, def.name + '.pdf');
          this.notice = 'Invoice download prepared.';
          return;
        }
        if ((output || this.area === 'saved-reports') && !data.count) {
          this.notice = output ? this.emptyExport
            : 'No matches for this report and period.';
          await this.load(1, false, undefined, false, !!output);
          return;
        }
        const save = await download(
          def.name,
          presetFormats ?? def.format,
          output && !output.headers
            ? []
            : this.area === 'electronic-attendance'
              ? cols.map(bookingTitle)
              : this.area === 'attendance-reports'
                ? cols.map(attendanceTitle)
                : cols.map((key) => reportColumnTitle(def.report, key)),
          data.results.map((r) =>
            cols.map((c) =>
              ['attendance-reports', 'electronic-attendance'].includes(this.area)
                ? attendanceValue(r, c)
                : this.area === 'report-preview' ||
                    this.area === 'saved-reports' ||
                    output ||
                    this.building ||
                    this.area === 'funding-contracts' ||
                    this.area === 'billing'
                  ? displayCell(r.values[c])
                  : (r.values[c] ?? ''),
            ),
          ),
          () => this.current(token),
          prepareOnly,
          output,
          this.area === 'report-preview' && this.visits
            ? cols.flatMap((key, i) =>
                [
                  'Planned minutes',
                  'Actual minutes',
                  'Truncated duration',
                  'Start variance',
                  'Duration variance',
                ].includes(key)
                  ? [i]
                  : [],
              )
            : [],
        );
        if (!this.current(token)) return;
        if (save) {
          this.prepared = { signature: JSON.stringify(def), count: data.count, save };
          this.notice = 'Report generated. Choose Download to save the file.';
          return;
        }
        this.notice = output ? 'Download started.' : 'Download prepared.';
        if (this.area !== 'exports-downloads' && !(this.area === 'saved-reports' && version))
          return;
      } else if (path === 'saved-reports') {
        this.panel = '';
        this.notice = 'Preset saved.';
        if (this.area !== 'saved-reports') return;
      } else
        this.notice =
          this.panel === 'claim'
            ? 'Draft invoice created in Billing & Invoices.'
            : this.panel === 'import'
              ? 'Work imported into Timesheets.'
              : 'Changes saved.';
      if (this.panel === 'claim') this.claims = [];
      await this.load(1, false, this.appliedFilters(this.result), true, this.area === 'exports-downloads');
    } catch (e) {
      if (this.current(token)) this.error = this.area === 'exports-downloads' ? this.centreFailure(e) : this.failure(e);
    } finally {
      if (this.current(token)) {
        this.busy = false;
        this.cd.markForCheck();
      }
    }
  }
}
