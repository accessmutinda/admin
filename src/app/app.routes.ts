import { FINANCE_AREAS } from './features/management/payroll/finance/finance-navigation';
import { InspectorDashboardService } from './features/inspector/inspector-dashboard.service';
import { InspectorNotesService } from './features/inspector/inspector-notes.service';
import { InspectorReportsService } from './features/inspector/inspector-reports.service';
import { InspectorVisitsService } from './features/inspector/inspector-visits.service';
import { InspectorDocumentsService } from './features/inspector/inspector-documents.service';
import { InspectorQualityService } from './features/inspector/inspector-quality.service';
import { InspectorIncidentsService } from './features/inspector/inspector-incidents.service';
import { InspectorMedicationService } from './features/inspector/inspector-medication.service';
import { isConnectedInspectorPage } from './core/access/inspector-routes';
import {
  inspectorEntryGuard,
  inspectorWorkspaceGuard,
} from './features/inspector/inspector-entry.guard';
import { InspectorStaffService } from './features/inspector/inspector-staff.service';
import { InspectorClientsService } from './features/inspector/inspector-clients.service';
import { isConnectedStaffPortalRoute } from './core/access/staff-portal-routes';
import { InspectorService } from './features/inspector/inspector.service';
import { InspectorProviderService } from './features/inspector/inspector-provider.service';
import { AuthService } from './core/auth/auth.service';
import { Router, Routes } from '@angular/router';
import { EnvironmentInjector, inject, runInInjectionContext } from '@angular/core';
import { QUALITY_PROVIDERS } from './features/management/quality/quality.providers';
import { ECM_PROVIDERS } from './features/management/ecm/ecm.providers';
import { CARE_PLAN_PROVIDERS } from './features/management/care/care-plan.providers';
import {
  authGuard,
  managementAccessGuard,
  passwordChangeGuard,
  guestGuard,
  workspaceGuard,
  workspaceSelectionGuard,
} from './core/auth/auth.guard';

function workspaceCompanyId(): string {
  const auth = inject(AuthService);
  if (auth.isSuperAdmin()) return auth.session()?.workspaceId ?? '';
  const profile = auth.profile();
  return profile?.company_entry_state === 'ready' ? (profile.company_id ?? '') : '';
}

const companyDataGuard = (
  route: import('@angular/router').ActivatedRouteSnapshot,
  state: import('@angular/router').RouterStateSnapshot,
) => {
  if (!state.url.startsWith('/manage/companies') && !state.url.startsWith('/manage/locations'))
    return true;
  const context = inject(EnvironmentInjector);
  return import('./features/management/companies/companies-api.service').then((m) =>
    runInInjectionContext(context, () => {
      const api = inject(m.CompaniesApiService);
      const loaded = api.ensureLoaded();
      const path = route.routeConfig?.path ?? '';
      const id = route.paramMap.get('id');
      if (id && [
        'companies/:id',
        'companies/:id/compliance',
        'companies/:id/contacts',
        'companies/:id/locations',
        'companies/:id/access',
      ].includes(path))
        void loaded.then(() => api.loadDetail(id));
      const logoCompany =
        id && path.includes(':id') && path !== 'companies/:id/branding'
          ? id
          : [
                'companies',
                'companies/directory',
                'companies/integrations',
                'companies/access',
                'locations',
              ].includes(path)
            ? workspaceCompanyId()
            : '';
      if (logoCompany) void loaded.then(() => api.ensureBrandLogo(logoCompany));
      return true;
    }),
  );
};

const portalAccessGuard = async (
  _route: unknown,
  state: import('@angular/router').RouterStateSnapshot,
) => {
  const context = inject(EnvironmentInjector);
  return import('./core/access/company-access.service').then((m) =>
    runInInjectionContext(context, async () => {
      const access = inject(m.CompanyAccessService);
      const router = inject(Router);
      await access.refreshForNavigation();
      const failure = access.failureRoute(state.url);
      if (failure) return failure;
      if (isConnectedStaffPortalRoute(state.url)) return true;
      return access.canPath(state.url) || router.createUrlTree(['/access-denied']);
    }),
  );
};

const peopleGuard = (
  route: import('@angular/router').ActivatedRouteSnapshot,
  state: import('@angular/router').RouterStateSnapshot,
) => {
  const context = inject(EnvironmentInjector);
  return import('./features/management/people/hr.service').then((m) =>
    runInInjectionContext(context, () => m.hrGuard(route, state)),
  );
};

const legacyPersonGuard = async (
  _route: import('@angular/router').ActivatedRouteSnapshot,
  state: import('@angular/router').RouterStateSnapshot,
) => {
  const context = inject(EnvironmentInjector);
  return import('./core/access/company-access.service').then((m) =>
    runInInjectionContext(context, async () => {
      const access = inject(m.CompanyAccessService);
      const router = inject(Router);
      await access.refreshForNavigation();
      const failure = access.failureRoute(state.url);
      if (failure) return failure;
      return (
        access.can('people', 'recruitment', 'read') || router.createUrlTree(['/access-denied'])
      );
    }),
  );
};

export const routes: Routes = [
  {
    path: 'wallboard',
    data: { unattendedWallboard: true },
    title: 'Live ECM wallboard · CareVerity',
    loadComponent: () =>
      import('./features/management/ecm/ecm-wallboard').then((m) => m.EcmWallboard),
  },
  ...['family-portal', 'family-portal/:page', 'family/:clientId/:accessId/:page'].map((path) => ({
    path,
    canActivate: [authGuard, workspaceGuard, portalAccessGuard],
    title: 'Family Portal · CareVerity',
    loadComponent: () =>
      import('./features/management/care/family-portal').then((m) => m.FamilyPortal),
  })),
  {
    path: 'staff-portal',
    canActivate: [authGuard, workspaceGuard, portalAccessGuard],
    canActivateChild: [portalAccessGuard],
    loadComponent: () =>
      import('./features/management/staff-portal/portal-shell').then((m) => m.PortalShell),
    loadChildren: () =>
      import('./features/management/staff-portal/portal.routes').then((m) => m.PORTAL_ROUTES),
  },
  {
    path: 'inspector',
    canActivate: [inspectorWorkspaceGuard, portalAccessGuard],
    canActivateChild: [inspectorWorkspaceGuard, portalAccessGuard],
    loadComponent: () =>
      import('./features/inspector/inspector-layout').then((m) => m.InspectorLayout),
    children: [
      ...[
        'dashboard',
        'provider',
        'service-users',
        'staffing',
        'medication',
        'incidents',
        'quality',
        'documents',
        'visits',
        'reports',
        'notes',
      ].map((page) => ({
        path: page,
        data: { page },
        providers:
          page === 'dashboard'
            ? [{ provide: InspectorService, useClass: InspectorDashboardService }]
            : page === 'provider'
              ? [{ provide: InspectorService, useClass: InspectorProviderService }]
              : page === 'service-users'
                ? [{ provide: InspectorService, useClass: InspectorClientsService }]
                : page === 'staffing'
                  ? [{ provide: InspectorService, useClass: InspectorStaffService }]
                  : page === 'medication'
                    ? [{ provide: InspectorService, useClass: InspectorMedicationService }]
                    : page === 'incidents'
                      ? [{ provide: InspectorService, useClass: InspectorIncidentsService }]
                      : page === 'quality'
                        ? [{ provide: InspectorService, useClass: InspectorQualityService }]
                        : page === 'documents'
                          ? [{ provide: InspectorService, useClass: InspectorDocumentsService }]
                          : page === 'reports'
                            ? [{ provide: InspectorService, useClass: InspectorReportsService }]
                            : page === 'notes'
                              ? [{ provide: InspectorService, useClass: InspectorNotesService }]
                              : page === 'visits'
                                ? [{ provide: InspectorService, useClass: InspectorVisitsService }]
                                : [],
        title: `${page.replaceAll('-', ' ')} · Inspector Portal · CareVerity`,
        loadComponent: () =>
          isConnectedInspectorPage(page)
            ? import('./features/inspector/inspector-page').then((m) => m.InspectorPage)
            : import('./features/inspector/inspector-unavailable').then(
                (m) => m.InspectorUnavailable,
              ),
        canDeactivate: [(component: { canLeave: () => boolean }) => component.canLeave()],
      })),
      { path: '', pathMatch: 'full', canActivate: [inspectorEntryGuard], children: [] },
    ],
  },
  {
    path: 'apply/:companyId/:vacancyId',
    title: 'Apply for a vacancy · CareVerity',
    loadComponent: () =>
      import('./features/management/recruitment/public-application').then(
        (m) => m.PublicApplication,
      ),
  },
  {
    path: 'auth/reset-password',
    title: 'Choose a new password · CareVerity',
    loadComponent: () =>
      import('./features/auth/password-reset/password-reset').then((m) => m.PasswordReset),
  },
  {
    path: 'auth/invite/:token',
    title: 'Accept invitation · CareVerity',
    loadComponent: () =>
      import('./features/auth/invite-accept/invite-accept').then((m) => m.InviteAccept),
  },
  {
    path: 'auth',
    canActivate: [guestGuard],
    children: [
      { path: '', redirectTo: 'sign-in', pathMatch: 'full' },
      {
        path: 'sign-in',
        title: 'Sign in · CareVerity',
        loadComponent: () => import('./features/auth/sign-in/sign-in').then((m) => m.SignIn),
      },
      {
        path: 'mfa',
        title: 'Verify your identity · CareVerity',
        loadComponent: () =>
          import('./features/auth/mfa-verify/mfa-verify').then((m) => m.MfaVerify),
      },
      {
        path: 'change-password',
        canActivate: [passwordChangeGuard],
        title: 'Change password · CareVerity',
        loadComponent: () =>
          import('./features/auth/reset-password/reset-password').then((m) => m.ResetPassword),
      },
      {
        path: 'forgot-password',
        title: 'Reset your password · CareVerity',
        loadComponent: () =>
          import('./features/auth/forgot-password/forgot-password').then((m) => m.ForgotPassword),
      },
      { path: 'sso/microsoft', redirectTo: 'sso/google', pathMatch: 'full' },
      {
        path: 'sso/google',
        title: 'Sign in with Google · CareVerity',
        loadComponent: () =>
          import('./features/auth/sso-google/sso-google').then((m) => m.SsoGoogle),
      },
    ],
  },
  {
    path: 'select-workspace',
    title: 'Select your workspace · CareVerity',
    canActivate: [workspaceSelectionGuard],
    loadComponent: () =>
      import('./features/auth/workspace-select/workspace-select').then((m) => m.WorkspaceSelect),
  },
  {
    // Not under /auth: changing your password needs your *current* password,
    // so unlike the rest of the auth/* flow this is only usable signed in
    // (reached from Security settings → Change).
    path: 'account/change-password',
    title: 'Change your password · CareVerity',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/management/layout/management-layout').then((m) => m.ManagementLayout),
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./features/auth/reset-password/reset-password').then((m) => m.ResetPassword),
      },
    ],
  },
  {
    path: 'service-unavailable',
    title: 'Service temporarily unavailable · CareVerity',
    loadComponent: () =>
      import('./features/auth/service-unavailable/service-unavailable').then((m) => m.ServiceUnavailable),
  },
  {
    path: 'access-denied',
    title: 'Access restricted · CareVerity',
    loadComponent: () =>
      import('./features/auth/access-denied/access-denied').then((m) => m.AccessDenied),
  },
  {
    path: 'account',
    canActivate: [workspaceGuard, portalAccessGuard],
    children: [
      {
        path: 'security',
        loadComponent: () =>
          import('./features/management/layout/management-layout').then((m) => m.ManagementLayout),
        children: [
          {
            path: '',
            title: 'Security settings · CareVerity',
            loadComponent: () =>
              import('./features/account/security/security-settings').then(
                (m) => m.SecuritySettings,
              ),
          },
          {
            path: 'login-history',
            title: 'Login activity · CareVerity',
            loadComponent: () =>
              import('./features/account/security/login-history').then((m) => m.LoginHistory),
          },
        ],
      },
      { path: '', redirectTo: 'security', pathMatch: 'full' },
    ],
  },
  {
    path: 'family/:clientId/:accessId',
    canActivate: [workspaceGuard, portalAccessGuard],
    title: 'Family Portal · CareVerity',
    loadComponent: () =>
      import('./features/management/care/family-portal').then((m) => m.FamilyPortal),
  },
  {
    path: 'manage',
    canActivate: [workspaceGuard, portalAccessGuard],
    canActivateChild: [
      managementAccessGuard,
      companyDataGuard,
      (route, state) => {
        const injector = inject(EnvironmentInjector);
        return import('./features/management/shared/module.guard').then((m) =>
          runInInjectionContext(injector, () => m.moduleGuard(route, state)),
        );
      },
    ],
    loadComponent: () =>
      import('./features/management/layout/management-layout').then((m) => m.ManagementLayout),
    children: [
      {
        path: 'companies',
        title: 'Companies · CareVerity',
        loadComponent: () =>
          import('./features/management/companies/companies').then((m) => m.Companies),
      },
      {
        path: 'companies/directory',
        title: 'Company directory · CareVerity',
        loadComponent: () =>
          import('./features/management/companies/company-directory').then(
            (m) => m.CompanyDirectory,
          ),
      },
      {
        path: 'companies/integrations',
        title: 'Company integrations & data · CareVerity',
        canDeactivate: [(component: { canLeave: () => boolean }) => component.canLeave()],
        loadComponent: () =>
          import('./features/management/company-admin/settings/integrations-settings').then(
            (m) => m.IntegrationsSettings,
          ),
      },
      {
        path: 'companies/access',
        title: 'Users & role permissions · CareVerity',
        canDeactivate: [(component: { canLeave: () => boolean }) => component.canLeave()],
        loadComponent: () =>
          import('./features/management/company-admin/access/users-access').then(
            (m) => m.UsersAccess,
          ),
      },
      {
        path: 'companies/new',
        title: 'Create company · CareVerity',
        canDeactivate: [(component: { canLeave: () => boolean }) => component.canLeave()],
        loadComponent: () =>
          import('./features/management/companies/company-create').then((m) => m.CompanyCreatePage),
      },
      {
        path: 'companies/:id/compliance',
        title: 'Registration & compliance · CareVerity',
        canDeactivate: [(component: { canLeave: () => boolean }) => component.canLeave()],
        loadComponent: () =>
          import('./features/management/companies/company-compliance').then(
            (m) => m.CompanyCompliancePage,
          ),
      },
      {
        path: 'companies/:id/contacts',
        title: 'Company contacts · CareVerity',
        canDeactivate: [(component: { canLeave: () => boolean }) => component.canLeave()],
        loadComponent: () =>
          import('./features/management/companies/company-contacts').then(
            (m) => m.CompanyContactsPage,
          ),
      },
      {
        path: 'companies/:id/locations',
        title: 'Branches & service locations · CareVerity',
        loadComponent: () =>
          import('./features/management/locations/locations').then((m) => m.LocationsPage),
      },
      {
        path: 'companies/:id/access',
        title: 'Users & role permissions · CareVerity',
        canDeactivate: [(component: { canLeave: () => boolean }) => component.canLeave()],
        loadComponent: () =>
          import('./features/management/company-admin/access/users-access').then(
            (m) => m.UsersAccess,
          ),
      },
      {
        path: 'companies/:id/branding',
        title: 'Company branding · CareVerity',
        canDeactivate: [(component: { canLeave: () => boolean }) => component.canLeave()],
        loadComponent: () =>
          import('./features/management/companies/company-branding').then(
            (m) => m.CompanyBrandingPage,
          ),
      },
      {
        path: 'companies/:id/modules',
        pathMatch: 'full',
        redirectTo: 'companies/:id/modules/overview',
      },
      {
        path: 'companies/:id/modules/:section',
        title: 'Modules & Feature Access · CareVerity',
        canDeactivate: [
          (component: { canLeave: (url?: string) => boolean }, _route, _state, next) =>
            component.canLeave(next.url),
        ],
        loadComponent: () =>
          import('./features/management/companies/company-modules').then(
            (m) => m.CompanyModulesPage,
          ),
      },
      {
        path: 'companies/:id/settings',
        pathMatch: 'full',
        redirectTo: ({ params }) =>
          inject(Router).createUrlTree(['/manage/companies', params['id']], {
            queryParams: { edit: true },
          }),
      },
      {
        path: 'companies/:id',
        title: 'Company profile · CareVerity',
        canDeactivate: [(component: { canLeave: () => boolean }) => component.canLeave()],
        loadComponent: () =>
          import('./features/management/companies/company-profile').then((m) => m.CompanyProfile),
      },
      {
        path: 'locations',
        title: 'Branches & service locations · CareVerity',
        loadComponent: () =>
          import('./features/management/locations/locations').then((m) => m.LocationsPage),
      },
      {
        path: 'access',
        pathMatch: 'full',
        redirectTo: 'companies/access',
      },
      {
        path: 'workflows',
        title: 'Approval workflows · CareVerity',
        loadComponent: () =>
          import('./features/management/company-admin/workflows/approval-workflows').then(
            (m) => m.ApprovalWorkflows,
          ),
      },
      {
        path: 'settings',
        pathMatch: 'full',
        redirectTo: 'companies/integrations',
      },
      {
        path: 'care-plans/:id',
        providers: CARE_PLAN_PROVIDERS,
        data: { module: 'Care delivery', carePlanWorkspace: true },
        title: 'Care plan workspace · CareVerity',
        canDeactivate: [(component: { canLeave: () => boolean }) => component.canLeave()],
        loadComponent: () => import('./features/management/care/care-plan').then((m) => m.CarePlan),
      },
      {
        path: 'care-plans',
        providers: CARE_PLAN_PROVIDERS,
        data: { module: 'Care delivery' },
        title: 'Care plan management · CareVerity',
        loadComponent: () =>
          import('./features/management/care/care-plan-register').then((m) => m.CarePlanRegister),
      },
      {
        path: 'surveys',
        loadComponent: () =>
          import('./features/management/surveys/survey-workspace').then((m) => m.SurveyWorkspace),
        loadChildren: () =>
          import('./features/management/surveys/survey.routes').then((m) => m.SURVEY_ROUTES),
      },
      {
        path: 'clients',
        canDeactivate: [(component: { canLeave: () => boolean }) => component.canLeave()],
        data: { module: 'Care delivery' },
        title: 'Service users · CareVerity',
        loadComponent: () =>
          import('./features/management/clients/client-files').then((m) => m.ClientFiles),
      },
      {
        path: 'clients/:id',
        data: { module: 'Care delivery' },
        loadChildren: () =>
          import('./features/management/care/care.routes').then((m) => m.CARE_ROUTES),
      },
      {
        path: 'ecm/visit-evidence/:id',
        data: { module: 'Care delivery' },
        title: 'Attendance evidence · CareVerity',
        loadComponent: () =>
          import('./features/management/ecm/ecm-visit-attendance-evidence').then(
            (m) => m.EcmVisitAttendanceEvidence,
          ),
      },
      {
        path: 'ecm/attendance-history',
        data: { module: 'Care delivery' },
        title: 'Attendance review & export · CareVerity',
        loadComponent: () =>
          import('./features/management/ecm/ecm-attendance-history').then((m) => m.EcmAttendanceHistory),
      },
      {
        path: 'ecm/operations',
        data: { module: 'Care delivery' },
        title: 'Operational Monitoring · CareVerity',
        loadComponent: () => import('./features/management/ecm/operational-monitoring').then((m) => m.OperationalMonitoring),
      },
      {
        path: 'ecm/on-duty',
        data: { module: 'Care delivery' },
        title: 'On Duty · CareVerity',
        loadComponent: () => import('./features/management/ecm/on-duty').then((m) => m.OnDuty),
      },
      {
        path: 'ecm/staff-shift',
        data: { module: 'Care delivery' },
        title: 'Staff Live Shift View · CareVerity',
        loadComponent: () =>
          import('./features/management/ecm/ecm-staff-shift').then((m) => m.EcmStaffShift),
      },
      {
        path: 'ecm/on-the-road',
        data: { module: 'Care delivery' },
        title: 'On the Road · CareVerity',
        loadComponent: () => import('./features/management/ecm/on-the-road').then((m) => m.OnTheRoad),
      },
      {
        path: 'ecm/geomap',
        data: { module: 'Care delivery' },
        title: 'Live GeoMap · CareVerity',
        loadComponent: () => import('./features/management/ecm/live-geomap').then((m) => m.LiveGeoMap),
      },
      {
        path: 'ecm/workflows',
        providers: ECM_PROVIDERS,
        data: { module: 'Care delivery' },
        title: 'ECM workflows · CareVerity',
        loadComponent: () =>
          import('./features/management/ecm/ecm-workflows').then((m) => m.EcmWorkflows),
      },
      {
        path: 'ecm/wallboard',
        providers: ECM_PROVIDERS,
        data: { module: 'Care delivery', wallboard: true },
        title: 'Live ECM wallboard · CareVerity',
        loadComponent: () =>
          import('./features/management/ecm/ecm-wallboard').then((m) => m.EcmWallboard),
      },
      {
        path: 'ecm/late-early-missed',
        providers: ECM_PROVIDERS,
        data: { module: 'Care delivery', ecmView: 'exceptions' },
        title: 'Late, Early & Missed Visits · CareVerity',
        loadComponent: () => import('./features/management/ecm/ecm').then((m) => m.Ecm),
      },
      {
        path: 'ecm/double-up-high-risk',
        providers: ECM_PROVIDERS,
        data: { module: 'Care delivery', ecmView: 'double-up' },
        title: 'Double-up & High-Risk Visits · CareVerity',
        loadComponent: () => import('./features/management/ecm/ecm').then((m) => m.Ecm),
      },
      {
        path: 'ecm/all-day-live-board',
        providers: ECM_PROVIDERS,
        data: { module: 'Care delivery', ecmView: 'timeline' },
        title: 'All-Day Live Board · CareVerity',
        loadComponent: () => import('./features/management/ecm/ecm').then((m) => m.Ecm),
      },
      {
        path: 'ecm',
        providers: ECM_PROVIDERS,
        data: { module: 'Care delivery' },
        title: 'Live ECM board · CareVerity',
        loadComponent: () => import('./features/management/ecm/ecm').then((m) => m.Ecm),
      },
      {
        path: 'rota',
        data: { module: 'Care delivery' },
        loadComponent: () =>
          import('./features/management/rota/visits-workspace').then((m) => m.VisitsWorkspace),
        loadChildren: () =>
          import('./features/management/rota/visits.routes').then((m) => m.VISITS_ROUTES),
      },
      {
        path: 'staff-journal',
        pathMatch: 'full',
        redirectTo: '/staff-portal/journal',
      },
      {
        path: 'staff-portal',
        children: [
          {
            path: '**',
            redirectTo: ({ url, queryParams, fragment }) =>
              inject(Router).createUrlTree(
                ['/staff-portal', ...url.map((segment) => segment.path)],
                { queryParams, fragment: fragment ?? undefined },
              ),
          },
        ],
      },
      {
        path: 'supervisor',
        providers: QUALITY_PROVIDERS,
        data: { module: 'Quality & compliance', supervisor: true },
        title: 'Supervisor dashboard · CareVerity',
        loadComponent: () => import('./features/management/quality/quality').then((m) => m.Quality),
      },
      {
        path: 'quality',
        data: { module: 'Quality & compliance' },
        pathMatch: 'full',
        canActivate: [
          (route) =>
            route.queryParamMap.has('tab')
              ? inject(Router).createUrlTree(['/manage/quality/workspace'], {
                  queryParams: route.queryParams,
                })
              : true,
        ],
        title: 'Quality & Compliance · CareVerity',
        loadComponent: () =>
          import('./features/management/quality/quality-dashboard').then(
            (m) => m.QualityDashboardPage,
          ),
      },
      {
        path: 'quality/workspace',
        providers: QUALITY_PROVIDERS,
        data: { module: 'Quality & compliance' },
        title: 'Quality assessment workspace · CareVerity',
        loadComponent: () => import('./features/management/quality/quality').then((m) => m.Quality),
      },
      ...['new/:type', 'assessments/:id'].map((path) => ({
        path: 'quality/' + path,
        providers: QUALITY_PROVIDERS,
        data: { module: 'Quality & compliance' },
        title: 'Quality assessment · CareVerity',
        loadComponent: () =>
          import('./features/management/quality/assessment-editor').then((m) => m.AssessmentEditor),
        canDeactivate: [
          (component: import('./features/management/quality/assessment-editor').AssessmentEditor) =>
            !component.isDirty() ||
            window.confirm('Leave this assessment and discard unsaved changes?'),
        ],
      })),
      {
        path: 'quality/:dashboard',
        data: { module: 'Quality & compliance' },
        title: 'Quality & Compliance · CareVerity',
        loadComponent: () =>
          import('./features/management/quality/quality-dashboard').then(
            (m) => m.QualityDashboardPage,
          ),
      },
      {
        path: 'payroll',
        pathMatch: 'full',
        redirectTo: 'finance/payroll',
      },
      {
        path: 'finance',
        pathMatch: 'full',
        redirectTo: 'finance/overview',
      },
      {
        path: 'finance/:area',
        data: { module: 'Finance' },
        title: (route) =>
          `${FINANCE_AREAS.find(item => item.key === route.paramMap.get('area'))?.label ?? 'Finance'} · CareVerity`,
        loadComponent: () => import('./features/management/payroll/payroll').then((m) => m.Payroll),
      },
      {
        path: 'people',
        pathMatch: 'full',
        canActivate: [peopleGuard],
        data: { module: 'People & HR', hrMode: 'overview' },
        title: 'People & HR · CareVerity',

        loadComponent: () =>
          import('./features/management/people/hr-workspace').then((m) => m.HrWorkspace),
      },
      {
        path: 'people/staff',
        pathMatch: 'full',
        canActivate: [peopleGuard],
        data: { module: 'People & HR', hrMode: 'directory' },
        title: 'Staff Directory · CareVerity',
        loadComponent: () =>
          import('./features/management/people/hr-workspace').then((m) => m.HrWorkspace),
      },
      {
        path: 'people/users',
        canActivate: [peopleGuard],
        data: { module: 'People & HR' },
        title: 'User Management · CareVerity',
        loadComponent: () =>
          import('./features/management/people/staff-accounts').then((m) => m.StaffAccounts),
      },
      {
        path: 'people/onboarding',
        canActivate: [peopleGuard],
        data: { module: 'People & HR' },
        title: 'Onboarding · CareVerity',
        loadComponent: () =>
          import('./features/management/people/hr-onboarding').then((m) => m.HrOnboarding),
      },
      {
        path: 'people/compliance',
        canActivate: [peopleGuard],
        data: { module: 'People & HR' },
        title: 'Workforce Compliance · CareVerity',
        loadComponent: () =>
          import('./features/management/people/hr-compliance').then((m) => m.HrCompliance),
      },
      {
        path: 'people/staff/new',
        canActivate: [peopleGuard],
        data: { module: 'People & HR' },
        title: 'Create staff · CareVerity',
        canDeactivate: [(component: { canLeave: () => boolean }) => component.canLeave()],
        loadComponent: () =>
          import('./features/management/people/staff-create').then((m) => m.StaffCreate),
      },
      ...[
        'overview',
        'personal',
        'employment',
        'compliance',
        'availability',
        'tasks',
        'induction',
        'training',
        'documents',
        'reviews',
        'performance',
        'notes',
        'audit',
      ].map((staffSection) => ({
        path: 'people/staff/:id/' + staffSection,
        canActivate: [peopleGuard],
        data: { module: 'People & HR', staffSection },
        title: 'Staff profile · CareVerity',
        canDeactivate: [(component: { canLeave: () => boolean }) => component.canLeave()],
        loadComponent: () =>
          import('./features/management/people/staff-profile').then((m) => m.StaffProfile),
      })),
      { path: 'people/staff/:id', pathMatch: 'full', redirectTo: 'people/staff/:id/overview' },
      ...['staff', 'onboarding', 'compliance'].map((area) => ({
        path: area,
        pathMatch: 'full' as const,
        redirectTo: 'people/' + area,
      })),
      {
        path: 'recruitment',
        data: { module: 'People & HR' },
        title: 'Recruitment · CareVerity',
        loadComponent: () =>
          import('./features/management/recruitment/recruitment').then((m) => m.Recruitment),
      },
      ...['leave', 'reviews'].map((section) => ({
        path: section,
        data: { section, module: 'People & HR' },
        title: 'People & development · CareVerity',
        canActivate: [peopleGuard],
        loadComponent: () => import('./features/management/people/hr-team').then((m) => m.HrTeam),
      })),
      {
        path: 'people/:id',
        canActivate: [legacyPersonGuard],
        data: { module: 'People & HR' },
        title: 'Person profile · CareVerity',
        loadComponent: () =>
          import('./features/management/people/person-detail').then((m) => m.PersonDetail),
      },
      {
        path: 'learning',
        data: { module: 'Training academy' },
        title: 'CareVerity Academy · CareVerity',
        loadChildren: () =>
          import('./features/management/learning/academy/academy.routes').then(
            (m) => m.ACADEMY_ADMIN_ROUTES,
          ),
      },
      {
        path: '',
        pathMatch: 'full',
        redirectTo: () =>
          inject(AuthService).hasRole('CA') ? '/manage/rota/overview' : '/manage/companies',
      },
    ],
  },
  { path: '', pathMatch: 'full', redirectTo: 'auth/sign-in' },
  {
    path: '**',
    title: 'Page not found · CareVerity',
    loadComponent: () => import('./features/not-found/not-found').then((m) => m.NotFound),
  },
];

function refreshAccessOnNavigation(entries: Routes): void {
  for (const entry of entries) {
    if (entry.canActivate || entry.canActivateChild) entry.runGuardsAndResolvers = 'always';
    if (entry.children) refreshAccessOnNavigation(entry.children);
  }
}
refreshAccessOnNavigation(routes);
