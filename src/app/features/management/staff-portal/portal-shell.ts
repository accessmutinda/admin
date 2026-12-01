import { isConnectedStaffPortalRoute } from '../../../core/access/staff-portal-routes';
import { PageNavigation } from '../../../core/navigation/page-navigation.service';
import { PageLoading } from '../../../shared/layouts/page-loading';
import { CompanyAccessService } from '../../../core/access/company-access.service';
import { Component, Injector, computed, effect, inject, signal } from '@angular/core';
import { StaffDashboardApi } from './staff-dashboard-api.service';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { A11yModule } from '@angular/cdk/a11y';
import { BreakpointObserver } from '@angular/cdk/layout';
import { toSignal } from '@angular/core/rxjs-interop';
import { MAT_SELECT_CONFIG } from '@angular/material/select';
import { AuthService } from '../../../core/auth/auth.service';
import { companyInitials } from '../../../core/auth/models/workspace';
import { CompaniesApiService } from '../companies/companies-api.service';
import { ROLES } from '../../../core/auth/models/role';
import { Logo } from '../../../shared/ui/logo';
import { ManagementStore } from '../shared/management.store';
import { ModuleDesign } from '../shared/module-design';
@Component({
  selector: 'cv-staff-portal',
  host: { '(document:keydown.escape)': 'menuOpen.set(false)' },
  imports: [
    PageLoading,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    ModuleDesign,
    A11yModule,
    Logo,
  ],
  providers: [{ provide: MAT_SELECT_CONFIG, useValue: { overlayPanelClass: 'cv-select-overlay' } }],
  styleUrls: ['./portal-shell.css', '../layout/quality-submenu.css'],
  template: `<cv-module-design />
    <div class="cv-management staff-portal-shell">
      <a class="skip-link" href="#staff-content">Skip to content</a>
      @if (menuOpen()) {
        <button
          class="nav-scrim"
          aria-label="Close staff navigation"
          (click)="menuOpen.set(false)"
        ></button>
      }
      <aside
        class="app-sidebar"
        [class.is-open]="menuOpen()"
        [attr.inert]="mobile()?.matches && !menuOpen() ? '' : null"
        [cdkTrapFocus]="!!mobile()?.matches && menuOpen()"
        [cdkTrapFocusAutoCapture]="!!mobile()?.matches && menuOpen()"
        (keydown.escape)="menuOpen.set(false)"
      >
        <a
          routerLink="/staff-portal/dashboard"
          class="sidebar-logo"
          aria-label="CareVerity staff portal home"
          ><cv-logo tone="light"
        /></a>
        <p class="nav-label">STAFF PORTAL</p>
        <nav
          id="staff-navigation-menu"
          class="staff-navigation"
          aria-label="Staff portal navigation"
        >
          @for (item of visibleLinks(); track item.path) {
            @if (item.path === 'training') {
              <button
                type="button"
                class="academy-submenu-toggle"
                #academyMenu
                [class.active]="router.url.startsWith('/staff-portal/training')"
                [attr.aria-expanded]="trainingExpanded()"
                aria-controls="staff-academy-menu"
                (click)="trainingExpanded.set(!trainingExpanded())"
              >
                <span class="material-symbols-outlined" aria-hidden="true">school</span
                ><span class="academy-menu-label">CareVerity Academy</span
                ><span class="material-symbols-outlined" aria-hidden="true">{{
                  trainingExpanded() ? 'expand_less' : 'expand_more'
                }}</span>
              </button>
              @if (trainingExpanded()) {
                <nav
                  class="academy-submenu"
                  id="staff-academy-menu"
                  aria-label="My training pages"
                  (keydown.escape)="
                    trainingExpanded.set(false); academyMenu.focus(); $event.stopPropagation()
                  "
                >
                  @for (link of trainingLinks; track link.path) {
                    <a
                      [routerLink]="portalLink(link.path)"
                      routerLinkActive="selected"
                      ariaCurrentWhenActive="page"
                      (click)="menuOpen.set(false)"
                      ><span class="material-symbols-outlined" aria-hidden="true">{{
                        link.icon
                      }}</span
                      ><span>{{ link.label }}</span></a
                    >
                  }
                </nav>
              }
            } @else {
              <a
                [routerLink]="portalLink(item.path)"
                routerLinkActive="active"
                ariaCurrentWhenActive="page"
                (click)="menuOpen.set(false)"
              >
                <span class="material-symbols-outlined" aria-hidden="true">{{ item.icon }}</span
                >{{ item.label }}
              </a>
            }
          }
        </nav>
        <div class="sidebar-bottom">
          @if (access.canPath('/manage/companies')) {
            <a routerLink="/manage/companies" (click)="menuOpen.set(false)"
              ><span class="material-symbols-outlined" aria-hidden="true">admin_panel_settings</span
              >Admin Console</a>
          }
          <a
            [hidden]="!access.canPath('/inspector/provider')"
            routerLink="/inspector/provider"
            (click)="menuOpen.set(false)"
            ><span class="material-symbols-outlined" aria-hidden="true">policy</span>Inspector
            portal</a
          >
          @if (auth.canSwitchWorkspace()) {
            <button (click)="switchWorkspace()">
              <span class="material-symbols-outlined" aria-hidden="true">swap_horiz</span>Switch
              workspace
            </button>
          }
          <a routerLink="/account/security" (click)="menuOpen.set(false)"
            ><span class="material-symbols-outlined" aria-hidden="true">help_outline</span>Account &
            support</a
          >
          <button (click)="signOut()">
            <span class="material-symbols-outlined" aria-hidden="true">logout</span>Sign out
          </button>
        </div>
      </aside>
      <div class="app-body">
        <header class="app-header staff-header">
          <div class="staff-header-leading">
            <button
              type="button"
              class="icon-button mobile-menu"
              aria-label="Open staff navigation"
              aria-controls="staff-navigation-menu"
              [attr.aria-expanded]="menuOpen()"
              (click)="menuOpen.set(true)"
            >
              <span class="material-symbols-outlined" aria-hidden="true">menu</span>
            </button>
            <div class="staff-console">
              <strong>Staff Portal</strong><span>Team, care and communications</span>
            </div>
          </div>
          <button
            type="button"
            class="workspace-control"
            [disabled]="!auth.canSwitchWorkspace()"
            (click)="switchWorkspace()"
            [attr.aria-label]="
              'Switch workspace. Current workspace: ' + (store.company()?.name ?? '')
            "
          >
            <span class="workspace-mark">
              @if (workspaceLogo()) {
                <img [src]="workspaceLogo()" [alt]="(store.company()?.name ?? 'Company') + ' logo'" />
              } @else {
                {{ companyInitials(store.company()?.name) }}
              }
            </span>
            <span class="workspace-text"
              ><strong>{{ store.company()?.name }}</strong
              ><small>Switch workspace</small></span
            >
            <span class="material-symbols-outlined" aria-hidden="true">unfold_more</span>
          </button>
          <form class="staff-search" role="search" (submit)="search($event, searchBox.value)">
            <span class="material-symbols-outlined" aria-hidden="true">search</span>
            <input
              #searchBox
              (keydown.escape)="searchBox.blur()"
              type="search"
              aria-label="Search service users"
              [disabled]="!access.canPath('/staff-portal/service-users')"
              placeholder="Search service users…"
            />
          </form>
          <a class="user-control" routerLink="/account/security" aria-label="Account settings">
            <span class="avatar small">{{ auth.currentUser()?.initials }}</span>
            <span
              >{{ auth.currentUser()?.name }}<small>{{ userRole() }}</small></span
            >
          </a>
        </header>
        <main id="staff-content" class="page-content" tabindex="-1">
          @if (navigationState.localDestination('staff'); as destination) {
            <cv-page-loading [url]="destination" />
          }
          <section
            class="module-page operations-page portal-content"
            [hidden]="!!navigationState.localDestination('staff')"
            [attr.inert]="navigationState.localDestination('staff') ? '' : null"
          >
            <router-outlet />
          </section>
        </main>
        <footer class="app-footer">
          <span>CareVerity · {{ store.company()?.name }}</span
          ><span role="status">{{
            dashboardView()
              ? dashboard.company()
                ? 'Company records connected'
                : 'Staff account verification'
              : store.storageAvailable()
                ? 'Changes saved on this device'
                : 'Storage unavailable'
          }}</span>
        </footer>
      </div>
    </div>`,
})
export class PortalShell {
  protected readonly access = inject(CompanyAccessService);
  private readonly companiesApi = inject(CompaniesApiService);
  protected readonly companyInitials = companyInitials;
  protected readonly navigationState = inject(PageNavigation);
  protected readonly auth = inject(AuthService);
  private readonly injector = inject(Injector);
  protected readonly dashboard = inject(StaffDashboardApi);
  protected readonly store = {
    company: computed(() =>
      this.dashboardView()
        ? this.dashboard.company()
        : this.injector.get(ManagementStore).company(),
    ),
    storageAvailable: () =>
      this.dashboardView()
        ? !this.dashboard.error()
        : this.injector.get(ManagementStore).storageAvailable(),
  };
  protected readonly router = inject(Router);
  protected readonly trainingExpanded = signal(false);
  private readonly navigation = toSignal(this.router.events);
  protected readonly dashboardView = computed(() => {
    this.navigation();
    const target = this.router.currentNavigation()?.extractedUrl.toString() || this.router.url;
    return isConnectedStaffPortalRoute(target);
  });
  protected readonly workspaceLogo = computed(() => {
    const id = this.store.company()?.id;
    return id ? this.companiesApi.brandLogo(id) : '';
  });
  constructor() {
    effect(() => {
      const id = this.store.company()?.id;
      if (id) void this.companiesApi.ensureBrandLogo(id);
    });
    effect(() => {
      if (
        this.navigation() instanceof NavigationEnd &&
        this.router.url.startsWith('/staff-portal/training')
      )
        this.trainingExpanded.set(true);
    });
  }
  protected readonly menuOpen = signal(false);
  protected readonly mobile = toSignal(inject(BreakpointObserver).observe('(max-width: 1023px)'));
  protected readonly userRole = computed(
    () =>
      this.access
        .context()
        ?.roles.map((role) => role.name)
        .join(', ') || ROLES[this.auth.currentUser()?.roleCode ?? 'CW'].label,
  );
  protected readonly links = [
    { path: 'dashboard', label: 'My dashboard', icon: 'space_dashboard' },
    { path: 'work', label: 'My visits and activity', icon: 'calendar_month' },
    { path: 'training', label: 'CareVerity Academy', icon: 'school' },
    { path: 'surveys', label: 'Surveys & Feedback', icon: 'rate_review' },
    { path: 'journal', label: 'Journal & messages', icon: 'forum' },
    { path: 'tasks', label: 'Staff & tasks', icon: 'assignment' },
    { path: 'concerns', label: 'Concerns', icon: 'health_and_safety' },
    { path: 'service-users', label: 'Service users', icon: 'groups' },
    { path: 'oversight', label: 'Manager oversight', icon: 'monitoring' },
  ];
  protected readonly trainingLinks = [
    { path: 'training/dashboard', label: 'My learning', icon: 'school' },
    { path: 'training/courses', label: 'My courses', icon: 'menu_book' },
    { path: 'training/assessments', label: 'Assessments', icon: 'quiz' },
    { path: 'training/history', label: 'Training record', icon: 'history' },
    { path: 'training/refreshers', label: 'Required refreshers', icon: 'update' },
    { path: 'training/messages', label: 'Training messages', icon: 'notifications' },
  ];
  protected portalLink(path: string): string[] {
    return ['/staff-portal', ...path.split('/')];
  }
  protected visibleLinks() {
    return this.links.filter((item) => this.access.canPath('/staff-portal/' + item.path));
  }
  protected search(event: Event, term: string): void {
    event.preventDefault();
    if (!this.access.canPath('/staff-portal/service-users')) return;
    void this.router.navigate(['/staff-portal/service-users'], {
      queryParams: { q: term.trim() || null },
    });
  }
  protected switchWorkspace(): void {
    if (!this.auth.canSwitchWorkspace()) return;
    this.menuOpen.set(false);
    void this.router.navigateByUrl('/select-workspace');
  }
  protected signOut(): void {
    this.menuOpen.set(false);
    this.auth.signOut();
    void this.router.navigateByUrl('/auth/sign-in');
  }
}
