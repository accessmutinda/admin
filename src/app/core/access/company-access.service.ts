import { INSPECTOR_SUBMODULES, inspectorEntryPath } from './inspector-routes';
import { isConnectedStaffPortalRoute } from './staff-portal-routes';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../auth/auth.service';
import { AccessFailure, accessFailure, accessFailureRoute } from '../auth/access-navigation';

import type {
  CompanyAccessContext,
  ModuleConfiguration as ConfigurationDto,
  CompanyRole as RoleDto,
} from './company-access.generated';
export type AccessContext = CompanyAccessContext;
export type ModuleConfiguration = ConfigurationDto;
export type CompanyRole = RoleDto;
export type ProductModule = ModuleConfiguration['modules'][number];
export type ProductSubmodule = ProductModule['submodules'][number];
export type ProductPermission = ProductSubmodule['permissions'][number];

export const MODULE_CODES: Record<string, string> = {
  'Care delivery': 'care',
  'People & HR': 'people',
  'Training academy': 'academy',
  'Quality & compliance': 'quality',
  Finance: 'finance',
  'Reports & insights': 'reports',
  'Staff Portal': 'staff_portal',
  'Family Portal': 'family_portal',
  'Inspector Portal': 'inspector_portal',
};
const ACTION_CODES: Record<string, string> = {
  view: 'read',
  manage: 'edit',
  delete: 'archive',
  author: 'edit',
  assign: 'edit',
  review: 'approve',
  correct: 'edit',
  configure: 'edit',
  evidence: 'read',
  diagnostics: 'read',
};

export function routeAccess(url: string): [string, string][] {
  const parsed = new URL(url, 'https://local.invalid');
  const path = parsed.pathname;
  if (path.startsWith('/manage/care-plans')) return [['care', 'planning']];
  if (path === '/manage/surveys' || path.startsWith('/manage/surveys/'))
    return [['quality', 'dashboards']];
  if (path.startsWith('/manage/clients')) {
    if (parsed.searchParams.get('section') === 'plan') return [['care', 'planning']];
    const area = path.split('/')[4] ?? '';
    const map: Record<string, string> = {
      risks: 'risks',
      medication: 'medication',
      visits: 'rostering',
      'visit-notes': 'recording',
      journal: 'recording',
      communications: 'communications',
      documents: 'documents',
      family: 'family',
      incidents: 'incidents',
      feedback: 'incidents',
    };
    return [['care', map[area] ?? 'records']];
  }
  if (path.startsWith('/manage/ecm')) return [['care', 'ecm']];
  if (path.startsWith('/manage/rota')) return [['care', 'rostering']];
  if (
    /^\/manage\/people\/[^/]+$/.test(path) &&
    !['staff', 'onboarding', 'compliance', 'users'].includes(path.split('/').at(-1)!)
  )
    return [['people', 'recruitment']];
  if (path === '/manage/people/users') return [['people', 'users']];
  if (path.startsWith('/manage/recruitment')) return [['people', 'recruitment']];
  if (path.startsWith('/manage/leave')) return [['people', 'leave']];
  if (path.startsWith('/manage/reviews')) return [['people', 'performance']];
  if (/^\/manage\/people\/staff\/[^/]+\/reviews$/.test(path))
    return [
      ['people', 'performance'],
      ['people', 'records'],
    ];
  if (/^\/manage\/people\/staff\/[^/]+\/notes$/.test(path)) return [['people', 'records']];
  if (/^\/manage\/people\/staff\/[^/]+\/availability$/.test(path))
    return [
      ['people', 'leave'],
      ['people', 'records'],
    ];
  if (/^\/manage\/people\/staff\/[^/]+\/(compliance|documents|employment|audit)$/.test(path))
    return [['people', 'records']];
  if (/^\/manage\/people\/staff\/[^/]+\//.test(path))
    return [
      ['people', 'onboarding'],
      ['people', 'records'],
    ];
  if (path.startsWith('/manage/people')) {
    const area = path.split('/').at(-1) ?? '';
    const map: Record<string, string> = {
      onboarding: 'onboarding',
      compliance: 'compliance',
      availability: 'leave',
      documents: 'documents',
      reviews: 'performance',
      performance: 'performance',
      training: 'academy',
    };
    if (map[area] === 'academy') return [['academy', 'assignments']];
    return [['people', map[area] ?? 'records']];
  }
  if (path.startsWith('/manage/learning')) {
    const area = path.split('/')[3] ?? '';
    if (!area)
      return ['reports', 'courses', 'assignments', 'results', 'certificates', 'governance'].map(
        (feature): [string, string] => ['academy', feature],
      );
    const map: Record<string, string> = {
      courses: 'courses',
      content: 'courses',
      structure: 'courses',
      preview: 'courses',
      questions: 'assessments',
      rules: 'assignments',
      manage: 'assignments',
      results: 'results',
      certificates: 'certificates',
      governance: 'governance',
      settings: 'governance',
      publish: 'governance',
      diagnostics: 'governance',
      reports: 'reports',
    };
    return [['academy', map[area] ?? '*']];
  }
  if (path.startsWith('/manage/supervisor')) return [['quality', 'supervision']];
  if (path.startsWith('/manage/quality')) {
    const area = path.split('/')[3] ?? '';
    const map: Record<string, string> = {
      'cqc-scorecard': 'scorecards',
      'inspection-readiness': 'inspection',
      'workforce-quality': 'workforce',
      'predictive-insights': 'reports',
      workspace:
        parsed.searchParams.get('tab') === 'Corrective actions'
          ? 'actions'
          : parsed.searchParams.get('tab') === 'Reports'
            ? 'reports'
            : 'assessments',
      new: 'assessments',
      assessments: 'assessments',
    };
    return [['quality', map[area] ?? (area ? 'dashboards' : '*')]];
  }
  if (path.startsWith('/manage/finance') || path.startsWith('/manage/payroll')) {
    const area = path.split('/')[3] ?? 'payroll';
    const view = parsed.searchParams.get('view');
    const people: [string,string] = ['people','records'];
    const care: [string,string][] = [['care','records'],['care','ecm'],['care','rostering']];
    if (['attendance-reports','electronic-attendance','service-types'].includes(area))
      return [['finance',area==='service-types'?'overview':'timesheets'],...care,people];
    if (area==='supplier-invoices' || (area==='billing' && (view==='Contractors'||parsed.searchParams.get('invoiceView')==='Suppliers'))) return [['finance','suppliers']];
    if (area==='billing'||area==='reconciliation') return [['finance','clients'],...care,...(area==='reconciliation'?[['finance','suppliers'] as [string,string]]:[])];
    if (area==='funding-contracts') return [['finance','clients'],['care','records']];
    if(area==='pay-runs'||(area==='payroll' && parsed.searchParams.get('payrollView')==='Pay runs')) return [['finance','payroll'],['finance','timesheets'],people];
    if(area==='payroll'){
      if(view==='Settings') return [['finance','settings']];
      return [['finance',view==='Overtime'||parsed.searchParams.get('payrollView')==='Timesheets'?'timesheets':'payroll'],people];
    }
    return [['finance','overview']];
  }
  if (
    path.startsWith('/staff-portal') ||
    path.startsWith('/manage/staff-portal') ||
    path === '/manage/staff-journal'
  ) {
    if (path.includes('/training'))
      return [
        ['staff_portal', '*'],
        ['academy', 'learner'],
      ];
    const area = path.split('/')[2] ?? 'dashboard';
    return [
      [
        'staff_portal',
        (
          {
            journal: 'journal',
            tasks: 'tasks',
            work: 'work',
            concerns: 'concerns',
            'service-users': 'clients',
            oversight: 'oversight',
          } as Record<string, string>
        )[area] ?? 'dashboard',
      ],
    ];
  }
  if (path.startsWith('/family')) {
    if (parsed.searchParams.get('preview') === '1') return [['care', 'family']];
    const area = path.startsWith('/family-portal') ? path.split('/')[2] : path.split('/')[4];
    const map: Record<string, string> = {
      visits: 'visits',
      medication: 'medication',
      documents: 'documents',
      messages: 'messages',
      photos: 'messages',
      invoices: 'invoices',
    };
    return [['family_portal', map[area ?? ''] ?? 'care']];
  }
  if (path === '/inspector' || path.startsWith('/inspector/')) {
    const area = path.split('/')[2] ?? 'provider';
    return [['inspector_portal', INSPECTOR_SUBMODULES[area] ?? 'unmapped']];
  }
  return [];
}

@Injectable({ providedIn: 'root' })
export class CompanyAccessService {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  readonly context = signal<AccessContext | null>(null);
  readonly error = signal('');
  private readonly failure = signal<AccessFailure | null>(null);
  readonly companyId = computed(() =>
    this.auth.isAuthenticated()
      ? ((this.auth.isSuperAdmin()
          ? this.auth.session()?.workspaceId
          : this.auth.profile()?.company_id) ?? '')
      : '',
  );
  private inFlight?: { id: string; generation: number; promise: Promise<void> };
  private generation = 0;
  private navigationRefresh?: {
    navigationId: number;
    id: string;
    generation: number;
    promise: Promise<void>;
  };
  constructor() {
    effect(() => {
      const id = this.companyId();
      this.auth.profile()?.id;
      untracked(() => {
        this.generation++;
        this.context.set(null);
        this.error.set('');
        this.failure.set(null);
        if (id) void this.refresh();
      });
    });
    const focus = () => {
      if (this.companyId() && !this.router.url.startsWith('/service-unavailable')) void this.refresh();
    };
    window.addEventListener('focus', focus);
    const timer = setInterval(() => {
      if (!document.hidden) focus();
    }, 10000);
    this.destroy.onDestroy(() => {
      clearInterval(timer);
      window.removeEventListener('focus', focus);
    });
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe((event) => {
        if (
          this.companyId() && !this.router.url.startsWith('/service-unavailable') &&
          (this.navigationRefresh?.navigationId !== event.id ||
            this.navigationRefresh.id !== this.companyId() ||
            this.navigationRefresh.generation !== this.generation)
        )
          void this.refresh();
      });
  }
  refreshForNavigation(): Promise<void> {
    const navigation = this.router.currentNavigation();
    if (!navigation) return this.refresh();
    const id = this.companyId();
    const current = this.navigationRefresh;
    if (
      current?.navigationId === navigation.id &&
      current.id === id &&
      current.generation === this.generation
    )
      return current.promise;
    const promise = this.refresh();
    this.navigationRefresh = {
      navigationId: navigation.id,
      id,
      generation: this.generation,
      promise,
    };
    return promise;
  }
  invalidate(): Promise<void> {
    this.context.set(null);
    return this.refresh();
  }

  failureRoute(destination: string) {
    const failure = !this.auth.isAuthenticated() ? 'signed-out' : this.failure();
    return failure ? accessFailureRoute(this.router, failure, destination) : null;
  }

  refresh(): Promise<void> {
    const id = this.companyId();
    if (!id) {
      this.context.set(null);
      this.failure.set(null);
      return Promise.resolve();
    }
    if (this.inFlight?.id === id && this.inFlight.generation === this.generation)
      return this.inFlight.promise;
    const generation = this.generation;
    const promise = this.auth
      .api<AccessContext>(`/companies/${id}/access-context`)
      .then((value) => {
        if (id !== this.companyId()) return;
        if (generation !== this.generation) return this.refresh();
        const { request_id, ...context } = value as AccessContext & { request_id?: string };
        this.context.set(context);
        this.error.set('');
        this.failure.set(null);
        if (!this.router.currentNavigation() && !this.canPath(this.router.url) && !isConnectedStaffPortalRoute(this.router.url))
          void this.router.navigateByUrl('/access-denied');
        return;
      })
      .catch((error) => {
        if (id === this.companyId() && generation !== this.generation) return this.refresh();
        if (id === this.companyId() && generation === this.generation) {
          this.context.set(null);
          this.failure.set(accessFailure(error));
          const url = this.router.url;
          if (!this.router.currentNavigation() && (
            routeAccess(url).length || /^\/(manage|account)(\/|$)/.test(url)
          )) {
            const destination = this.failureRoute(url);
            if (destination) void this.router.navigateByUrl(destination, { replaceUrl: true });
          }
          this.error.set(
            error instanceof Error ? error.message : 'Access information unavailable.',
          );
        }
        return;
      })
      .finally(() => {
        if (this.inFlight?.promise === promise) this.inFlight = undefined;
      });
    this.inFlight = { id, generation, promise };
    return promise;
  }
  submoduleEnabled(module: string, submodule: string): boolean | undefined {
    const context = this.context();
    if (!context || context.company_id !== this.companyId()) return undefined;
    const code = MODULE_CODES[module] ?? module;
    return context.enabled_modules.includes(code) &&
      context.enabled_submodules?.includes(`${code}.${submodule}`);
  }

  can(module: string, submodule = '*', action = 'read'): boolean {
    if (this.auth.isSuperAdmin()) return true;
    const context = this.context();
    if (!context || context.company_id !== this.companyId()) return false;
    if (context.platform) return true;
    if (!context.company_active) return false;
    const code = MODULE_CODES[module] ?? module;
    const act = ACTION_CODES[action] ?? action;
    return submodule === '*'
      ? context.permissions.some((p) => p.startsWith(code + '.') && p.endsWith('.' + act))
      : context.permissions.includes(`${code}.${submodule}.${act}`);
  }
  canPath(url: string, action = 'read'): boolean {
    const path = url.split(/[?#]/)[0];
    if (path.replace(/\/$/, '') === '/inspector')
      return !!inspectorEntryPath((route) => this.canPath(route, action));
    if (path === '/manage/reviews' || /^\/manage\/people\/staff\/[^/]+\/reviews$/.test(path))
      return this.can('people', 'records', 'read') && this.can('people', 'performance', action);
    if (/^\/manage\/people\/staff\/[^/]+\/tasks$/.test(path))
      return (
        this.can('people', 'records', 'read') &&
        this.can('people', 'onboarding', 'read') &&
        this.can('care', 'recording', action) &&
        (action === 'read' || this.can('people', 'records', 'edit'))
      );
    if (/^\/manage\/people\/staff\/[^/]+\/(notes|audit)$/.test(path))
      return (
        this.can('people', 'records', 'read') &&
        (this.can('people', 'onboarding', action) ||
          this.can('people', 'performance', action) ||
          (path.endsWith('/audit') && this.can('people', 'compliance', action)))
      );
    if (/^\/manage\/people\/staff\/[^/]+\/(compliance|documents|employment|audit)$/.test(path))
      return (
        this.can('people', 'records', 'read') &&
        (this.can('people', 'compliance', action) || this.can('people', 'onboarding', action)) &&
        (!(path.endsWith('/employment') && action === 'edit') ||
          this.can('people', 'records', 'edit'))
      );
    if (path === '/manage/leave' || /^\/manage\/people\/staff\/[^/]+\/availability$/.test(path))
      return this.can('people', 'records', 'read') && this.can('people', 'leave', action);
    if (path === '/manage/people/compliance')
      return this.can('people', 'records', 'read') && this.can('people', 'compliance', action);

    if (path.startsWith('/manage/companies') || path.startsWith('/manage/locations')) {
      if (this.auth.isSuperAdmin()) return true;
      const permission = path.includes('/access')
        ? 'company.roles.read'
        : path.includes('/modules')
          ? 'company.modules.read'
          : path.includes('/branding')
            ? 'company.branding.read'
            : path.includes('/contacts')
              ? 'company.contacts.read'
              : path.includes('/compliance')
                ? 'company.compliance.read'
                : path.includes('/settings') || path.includes('/integrations')
                  ? 'company.settings.read'
                  : path.startsWith('/manage/locations') || path.endsWith('/locations')
                    ? 'company.locations.read'
                    : 'company.profile.read';
      return this.core(permission);
    }
    if (path.startsWith('/manage/workflows'))
      return this.auth.isSuperAdmin() || this.core('company.workflows.read');
    return routeAccess(url).every(([module, submodule]) => this.can(module, submodule, action));
  }
  core(permission: string): boolean {
    return (
      !!this.context() &&
      this.context()!.company_id === this.companyId() &&
      (this.context()!.platform || this.context()!.core_permissions.includes(permission))
    );
  }
  configuration(id: string): Promise<ModuleConfiguration> {
    return this.auth.api(`/companies/${id}/module-configuration`);
  }
  change(
    id: string,
    etag: string,
    module: string,
    enabled: boolean,
    submodule?: string,
  ): Promise<ModuleConfiguration> {
    return this.auth.api(
      `/companies/${id}/module-configuration`,
      { module, enabled, ...(submodule ? { submodule } : {}) },
      'PATCH',
      { 'If-Match': etag },
    );
  }
  roles(id: string): Promise<{ results: CompanyRole[] }> {
    return this.auth.api(`/companies/${id}/roles`);
  }
  createRole(
    id: string,
    value: { code: string; name: string; description: string },
    key: string,
  ): Promise<CompanyRole> {
    return this.auth.api(`/companies/${id}/roles`, value, 'POST', { 'Idempotency-Key': key });
  }
  saveRole(
    id: string,
    role: CompanyRole,
    permissions: string[],
    core_permissions: string[],
    mfa_required: boolean,
  ): Promise<CompanyRole> {
    return this.auth.api(
      `/companies/${id}/roles/${role.id}/permissions`,
      { permissions, core_permissions, mfa_required },
      'PATCH',
      { 'If-Match': role.etag },
    );
  }
}
