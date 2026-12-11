import { isUnattendedWallboard } from './unattended-wallboard';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, defer, from, throwError } from 'rxjs';
import { AppUser } from './models/user';
import { AuthSession } from './models/session';
import { RoleCode, ROLES } from './models/role';
import { accessFailure, accessFailureRoute, isTemporaryFailure } from './access-navigation';
import {
  API_BASE,
  API_BASE_PATH,
  apiFieldErrors,
  ApiError,
  ApiWorkspace,
  AuthResponse,
  AuthState,
  MeProfile,
  MfaEnrolment,
} from './auth-api';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly _session = signal<AuthSession | null>(null);
  readonly state = signal<AuthState>('signed_out');
  readonly profile = signal<MeProfile | null>(null);
  readonly enrolment = signal<MfaEnrolment | null>(null);
  readonly workspaces = signal<ApiWorkspace[]>([]);
  readonly passwordReason = signal('');
  readonly minPasswordLength = signal(8);
  readonly sessionError = signal('');
  readonly sessionUnavailable = signal(false);
  readonly sessionContinuationError = signal('');
  readonly continuingSession = signal(false);
  private readonly sessionDeadline = signal(0);
  private readonly absoluteDeadline = signal(0);
  private readonly clock = signal(Date.now());
  readonly sessionSecondsRemaining = computed(() =>
    Math.max(0, Math.ceil((this.sessionDeadline() - this.clock()) / 1000)),
  );
  readonly sessionWarning = computed(
    () =>
      this.isAuthenticated() && this.sessionDeadline() > 0 && this.sessionSecondsRemaining() <= 120,
  );
  readonly canContinueSession = computed(
    () => !this.absoluteDeadline() || this.absoluteDeadline() - this.clock() > 120000,
  );
  private access: string | null = null;
  private accessExpiresAt = 0;
  private idleExpiresAt = 0;
  private refreshInFlight?: Promise<void>;
  private initialization?: Promise<void>;
  private sessionRetry?: Promise<void>;
  private logoutInFlight?: Promise<void>;
  private logoutPending = false;
  private readonly logoutKey = 'cv_signout_pending';
  private lastActivity = 0;
  private generation = 0;
  private pendingLoginEmail?: string;
  private serverOffset = 0;
  readonly session = this._session.asReadonly();
  readonly currentUser = computed(() => this._session()?.user ?? null);
  readonly isAuthenticated = computed(
    () => this.state() === 'authenticated' && !!this.access && !!this._session(),
  );
  readonly isSuperAdmin = computed(() => this.isAuthenticated() && this.hasRole('PO'));
  readonly canSwitchWorkspace = computed(
    () => this.isSuperAdmin() && !!this.profile()?.can_select_workspace,
  );
  readonly needsWorkspace = computed(
    () => this.isAuthenticated() && this.canSwitchWorkspace() && !this.session()?.workspaceId,
  );

  constructor() {
    // Discard sessions saved by the previous local sign-in implementation.
    try {
      localStorage.removeItem('cv_session');
    } catch {
      /* Storage is optional for API authentication. */
    }
    const activity = () => void this.recordActivity();
    for (const event of ['pointerdown', 'keydown'])
      document.addEventListener(event, activity, { passive: true });
    const checkSession = () => {
      this.clock.set(Date.now());
      if (!this.isAuthenticated()) return;
      if (this.idleExpiresAt && Date.now() >= this.idleExpiresAt) {
        this.expire();
      } else if (!this.sessionUnavailable() && !this.sessionWarning() && Date.now() >= this.accessExpiresAt - 30000) {
        void this.refresh().catch((error) => this.handleRefreshFailure(error, true));
      }
    };
    const timer = setInterval(checkSession, 1000);
    document.addEventListener('visibilitychange', checkSession);
    window.addEventListener('focus', checkSession);
    this.destroyRef.onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', checkSession);
      window.removeEventListener('focus', checkSession);
      for (const event of ['pointerdown', 'keydown']) document.removeEventListener(event, activity);
    });
  }

  initialize(): Promise<void> {
    return (this.initialization ??= this.restore());
  }

  retrySession(): Promise<void> {
    if (!this.sessionUnavailable()) return Promise.resolve();
    return (this.sessionRetry ??= this.restore().finally(() => {
      this.sessionRetry = undefined;
    }));
  }

  private async restore(): Promise<void> {
    if (this.pendingSignOut()) {
      this.clear();
      try {
        await this.finishSignOut();
      } catch {
        this.signOutFailed();
      }
      return;
    }
    try {
      if (this.access) {
        await this.refresh();
        if (!this._session()) await this.loadProfile();
      } else {
        const response = await this.request<AuthResponse>('/auth/state');
        if (response.state !== 'signed_out') await this.apply(response);
        else {
          await this.refresh();
          await this.loadProfile();
        }
      }
      this.sessionUnavailable.set(false);
    } catch (error) {
      if (isTemporaryFailure(error)) {
        this.sessionUnavailable.set(true);
        return;
      }
      this.clear();
      if (!(error instanceof ApiError && error.status === 401)) {
        this.sessionError.set(
          error instanceof Error ? error.message : 'Unable to restore your session.',
        );
      }
    }
  }

  signIn(
    email: string,
    password: string,
  ): Observable<{ requiresMfa: boolean; user: AppUser | null }> {
    return defer(() =>
      from(
        (async () => {
          if (this.pendingSignOut()) await this.finishSignOut();
          const normalizedEmail = email.trim();
          if (this.access && this.sessionUnavailable() && this.pendingLoginEmail === normalizedEmail) {
            await this.retrySession();
            if (this.sessionUnavailable())
              throw new ApiError('Service temporarily unavailable', 503, 'service_unavailable');
            if (this.isAuthenticated()) return { requiresMfa: false, user: this.currentUser() };
          }
          this.clear();
          this.sessionError.set('');
          const response = await this.request<AuthResponse>('/auth/login', { email: normalizedEmail, password });
          this.pendingLoginEmail = normalizedEmail;
          await this.apply(response);
          this.pendingLoginEmail = undefined;
          return { requiresMfa: this.state().startsWith('mfa_'), user: this.currentUser() };
        })(),
      ),
    );
  }

  verifyMfa(code: string, _trustDevice = false): Observable<AuthSession | null> {
    return defer(() =>
      from(
        (async () => {
          const device = this.enrolment();
          const path =
            this.state() === 'mfa_enrolment_required' ? '/auth/mfa/confirm' : '/auth/mfa/verify';
          if (path.endsWith('confirm') && !device)
            throw new Error('Set up your authenticator before continuing.');
          await this.apply(
            await this.request<AuthResponse>(
              path,
              device ? { device_id: device.device_id, code } : { code },
            ),
          );
          return this.session();
        })(),
      ),
    );
  }

  enrolMfa(): Observable<MfaEnrolment> {
    return defer(() =>
      from(
        (async () => {
          const result = await this.request<MfaEnrolment>('/auth/mfa/enrol', {});
          this.enrolment.set(result);
          return result;
        })(),
      ),
    );
  }

  resetPassword(
    currentPassword: string,
    newPassword: string,
    confirmation = newPassword,
  ): Observable<void> {
    return defer(() =>
      from(
        (async () => {
          if (this.access && Date.now() >= this.accessExpiresAt - 10000) {
            try {
              await this.refresh();
            } catch (error) {
              this.expire();
              throw error;
            }
          }
          await this.request('/auth/password/change', {
            current_password: currentPassword,
            new_password: newPassword,
            confirmation,
          });
          this.clear();
        })(),
      ),
    );
  }

  requestPasswordReset(email: string): Observable<string> {
    return defer(() =>
      from(
        (async () => {
          const result = await this.request<{ detail?: string }>('/auth/password/forgot', {
            email: email.trim(),
          });
          return (
            result.detail ||
            'If an account exists for that email, you will receive password reset instructions.'
          );
        })(),
      ),
    );
  }

  confirmPasswordReset(uid: string, token: string, newPassword: string, confirmation: string): Observable<string> {
    return defer(() =>
      from(
        (async () => {
          const result = await this.request<{ detail?: string }>('/auth/password/reset', {
            uid,
            token,
            new_password: newPassword,
            confirmation,
          });
          return result.detail || 'Password has been reset. You can sign in now.';
        })(),
      ),
    );
  }

  async loadWorkspaces(): Promise<void> {
    if (!this.profile()?.platform_roles.includes('PO'))
      throw new Error('Workspace selection is limited to Super Admin.');
    const results: ApiWorkspace[] = [];
    let path: string | null = '/me/workspaces';
    while (path) {
      const page: { results: ApiWorkspace[]; next: string | null } = await this.api(path);
      results.push(...page.results);
      if (page.next) {
        const url = new URL(page.next, `${API_BASE}/me/workspaces`);
        if (url.pathname.replace(/\/$/, '') !== `${API_BASE_PATH}/me/workspaces`)
          throw new Error('Invalid workspace page.');
        path = url.pathname.slice(API_BASE_PATH.length) + url.search;
      } else path = null;
    }
    this.workspaces.set(results);
  }

  async selectWorkspace(id: string): Promise<void> {
    if (!this.canSwitchWorkspace())
      throw new Error('Workspace selection is limited to Super Admin.');
    const selected = await this.api<{ company_id: string }>('/me/workspaces/select', {
      company_id: id,
    });
    if (selected.company_id !== id)
      throw new Error('The server returned a different company. Please reload your workspaces.');
    this.setWorkspace(selected.company_id);
    this.profile.update((profile) =>
      profile ? { ...profile, company_id: selected.company_id } : profile,
    );
  }

  private setWorkspace(workspaceId: string): void {
    const session = this.session();
    if (session && (this.canSwitchWorkspace() || this.profile()?.company_id === workspaceId)) {
      this._session.set({ ...session, workspaceId });
    }
  }

  hasRole(...codes: RoleCode[]): boolean {
    return !!this.currentUser() && codes.includes(this.currentUser()!.roleCode);
  }
  canAccessCompany(companyId: string): boolean {
    return (
      this.isAuthenticated() &&
      !!companyId &&
      (this.isSuperAdmin() ||
        (this.profile()?.company_entry_state === 'ready' &&
          this.profile()?.company_id === companyId))
    );
  }

  nextRoute(redirectTo?: string | null): string {
    if (this.state().startsWith('mfa_')) return '/auth/mfa';
    if (this.state() === 'password_change_required') return '/auth/change-password';
    if (!this.isAuthenticated()) return '/auth/sign-in';
    if (redirectTo && /^\/auth\/invite\/[^/?#]+$/.test(redirectTo)) return redirectTo;
    if (this.isSuperAdmin()) return '/manage/companies';
    if (this.profile()?.company_entry_state === 'ready') {
      const home = this.profile()?.home_path;
      const homes = [
        '/family-portal',
        '/inspector/dashboard',
        '/inspector/provider',
        '/inspector/service-users',
        '/inspector/staffing',
        '/inspector/medication',
        '/inspector/incidents',
        '/inspector/quality',
        '/inspector/documents',
        '/inspector/visits',
        '/inspector/reports',
        '/inspector/notes',
        '/manage/rota/overview',
        '/manage/people',
        '/manage/people/users',
        '/staff-portal/dashboard',
        '/staff-portal/clients',
        '/manage/learning/courses',
        '/manage/finance/payroll',
        '/manage/supervisor',
        '/access-denied',
        '/account/security',
      ];
      return home && homes.includes(home) ? home : '/manage/rota/overview';
    }
    return '/access-denied';
  }

  signOut(): void {
    this.sessionError.set('');
    this.rememberSignOut(true);
    const logout = this.finishSignOut();
    this.clear();
    void logout.catch(() => this.signOutFailed());
  }

  private pendingSignOut(): boolean {
    try {
      return this.logoutPending || localStorage.getItem(this.logoutKey) === '1';
    } catch {
      return this.logoutPending;
    }
  }

  private rememberSignOut(pending: boolean): void {
    this.logoutPending = pending;
    try {
      if (pending) localStorage.setItem(this.logoutKey, '1');
      else localStorage.removeItem(this.logoutKey);
    } catch {
      /* Keep the current page signed out when browser storage is unavailable. */
    }
  }

  private finishSignOut(): Promise<void> {
    return (this.logoutInFlight ??= this.request<void>('/auth/logout', {})
      .then(() => this.rememberSignOut(false))
      .finally(() => {
        this.logoutInFlight = undefined;
      }));
  }

  private signOutFailed(): void {
    this.sessionError.set(
      'Sign-out could not reach the server. Please retry before leaving this device.',
    );
  }

  private async apply(response: AuthResponse): Promise<void> {
    this.state.set(response.state);
    this.passwordReason.set(response.reason ?? '');
    this.minPasswordLength.set(response.password_policy?.min_length ?? 8);
    if (response.state === 'authenticated') {
      try {
        this.acceptToken(response);
        await this.loadProfile();
      } catch (error) {
        if (isTemporaryFailure(error)) this.sessionUnavailable.set(true);
        else this.clear();
        throw error;
      }
    } else {
      this.access = null;
      this._session.set(null);
      this.profile.set(null);
      this.enrolment.set(null);
    }
  }

  private acceptToken(response: AuthResponse): void {
    if (!response.access) throw new Error('The server did not return an access token.');
    this.access = response.access;
    this.accessExpiresAt = Date.now() + (response.expires_in ?? 300) * 1000;
    this.state.set('authenticated');
    this.deadlines(response);
  }

  private deadlines(response: AuthResponse): void {
    if (response.server_time) this.serverOffset = Date.parse(response.server_time) - Date.now();
    if (response.idle_expires_at) {
      this.idleExpiresAt =
        Math.min(
          Date.parse(response.idle_expires_at),
          response.absolute_expires_at ? Date.parse(response.absolute_expires_at) : Infinity,
        ) - this.serverOffset;
      this.absoluteDeadline.set(
        response.absolute_expires_at
          ? Date.parse(response.absolute_expires_at) - this.serverOffset
          : 0,
      );
      this.sessionDeadline.set(this.idleExpiresAt);
      this.clock.set(Date.now());
    }
  }

  private async loadProfile(): Promise<void> {
    const me = await this.api<MeProfile>('/me');
    this.profile.set(me);
    const provided = me.display_name?.trim() ?? '';
    const name = provided.includes('@') ? '' : provided;
    const mfaVerified =
      me.authentication?.mfa_required === false
        ? false
        : me.authentication && Object.hasOwn(me.authentication, 'mfa_verified_at')
          ? !!me.authentication.mfa_verified_at
          : null;
    const user: AppUser = {
      id: me.id,
      name,
      email: me.email,
      initials: name
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0])
        .join('')
        .toUpperCase(),
      roleCode: me.platform_roles.includes('PO')
        ? 'PO'
        : me.platform_roles.includes('CA')
          ? 'CA'
          : ((me.platform_roles.find((role) => Object.hasOwn(ROLES, role) && role !== 'UN') as
              RoleCode | undefined) ?? 'UN'),
      mfaEnabled: mfaVerified,
      mfaMethod: null,
      workspaceIds: me.company_entry_state === 'ready' && me.company_id ? [me.company_id] : [],
    };
    if (me.platform_roles.includes('PO')) {
      await this.loadWorkspaces();
    } else if (me.company_entry_state === 'ready') {
      const company = await this.api<{
        company_id: string;
        name: string;
        company_entry_state: string;
      }>('/me/company');
      if (company.company_id !== me.company_id || company.company_entry_state !== 'ready') {
        throw new Error('Your company assignment changed. Please sign in again.');
      }
      this.workspaces.set([
        {
          id: company.company_id,
          name: company.name,
          entryState: company.company_entry_state as MeProfile['company_entry_state'],
        },
      ]);
    }
    this._session.set({
      user,
      workspaceId: me.platform_roles.includes('PO')
        ? this.workspaces().some((workspace) => workspace.id === me.company_id)
          ? me.company_id
          : null
        : me.company_entry_state === 'ready'
          ? me.company_id
          : null,
      mfaVerified,
      signedInAt: null,
    });
  }

  async continueSession(): Promise<void> {
    if (this.continuingSession()) return;
    if (!this.isAuthenticated() || Date.now() >= this.idleExpiresAt) {
      this.expire();
      return;
    }
    const generation = this.generation;
    this.continuingSession.set(true);
    this.sessionContinuationError.set('');
    try {
      if (this.refreshInFlight) await this.refreshInFlight;
      if (generation !== this.generation) return;
      await this.refresh(true);
      if (generation === this.generation) this.lastActivity = Date.now();
    } catch (error) {
      if (generation !== this.generation) return;
      if (error instanceof ApiError && (error.status === 401 || error.status === 403))
        this.expire();
      else
        this.sessionContinuationError.set(
          'We could not extend your session. Check your connection and select Stay signed in to try again before the timer ends.',
        );
    } finally {
      if (generation === this.generation) this.continuingSession.set(false);
    }
  }

  private refresh(continueSession = false): Promise<void> {
    if (!this.refreshInFlight) {
      const generation = this.generation;
      this.refreshInFlight = this.request<AuthResponse>('/auth/refresh', {
        continue_session: continueSession,
      })
        .then((response) => {
          if (generation === this.generation) this.acceptToken(response);
        })
        .finally(() => {
          this.refreshInFlight = undefined;
        });
    }
    return this.refreshInFlight;
  }

  private handleRefreshFailure(error: unknown, redirect = false): void {
    if (accessFailure(error) !== 'unavailable') {
      this.expire();
      return;
    }
    if (!this.sessionUnavailable()) {
      this.sessionUnavailable.set(true);
      if (redirect && !isUnattendedWallboard(this.router.url) && !this.router.currentNavigation())
        void this.router.navigateByUrl(
          accessFailureRoute(this.router, 'unavailable', this.router.url),
          { replaceUrl: true },
        );
    }
  }

  async api<T>(
    path: string,
    body?: unknown,
    method?: 'POST' | 'PATCH' | 'DELETE' | 'PUT',
    extraHeaders?: Record<string, string>,
    responseType: 'json' | 'blob' = 'json',
    timeoutMs?: number,
  ): Promise<T> {
    if (this.access && Date.now() >= this.accessExpiresAt - 10000) {
      try {
        await this.refresh();
      } catch (error) {
        this.handleRefreshFailure(error);
        throw error;
      }
    }
    try {
      return await this.request<T>(path, body, method, extraHeaders, responseType, timeoutMs);
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.status === 403 &&
        error.code === 'password_change_required'
      ) {
        this.state.set('password_change_required');
        this.passwordReason.set(error.response?.reason ?? '');
        this.minPasswordLength.set(error.response?.password_policy?.min_length ?? 8);
        void this.router.navigateByUrl('/auth/change-password');
      } else if (error instanceof ApiError && error.status === 401 && this.access) {
        try {
          await this.refresh();
        } catch (refreshError) {
          this.handleRefreshFailure(refreshError);
          throw refreshError;
        }
        try {
          return await this.request<T>(path, body, method, extraHeaders, responseType, timeoutMs);
        } catch (retryError) {
          if (retryError instanceof ApiError && retryError.status === 401) this.expire();
          throw retryError;
        }
      }
      throw error;
    }
  }

  private async recordActivity(): Promise<void> {
    if (isUnattendedWallboard(this.router.url)) return;
    this.clock.set(Date.now());
    if (!this.isAuthenticated()) return;
    if (this.idleExpiresAt && Date.now() >= this.idleExpiresAt) {
      this.expire();
      return;
    }
    if (this.sessionWarning() || Date.now() - this.lastActivity < 60000) return;
    const generation = this.generation;
    this.lastActivity = Date.now();
    try {
      const response = await this.api<AuthResponse>('/auth/activity', undefined, 'POST');
      if (generation === this.generation) this.deadlines(response);
    } catch {
      /* Authentication failures are handled by the request path. */
    }
  }

  private async request<T>(
    path: string,
    body?: unknown,
    method?: 'POST' | 'PATCH' | 'DELETE' | 'PUT',
    extraHeaders?: Record<string, string>,
    responseType: 'json' | 'blob' = 'json',
    timeoutMs?: number,
  ): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...extraHeaders,
    };
    if (this.access) headers['Authorization'] = `Bearer ${this.access}`;
    const requestMethod = method ?? (body === undefined ? 'GET' : 'POST');
    const multipart = body instanceof FormData;
    const binary = body instanceof Blob;
    if (requestMethod !== 'GET') {
      const csrf = await this.request<{ csrf_token?: string }>('/auth/csrf');
      const cookie = document.cookie.split('; ').find((value) => value.startsWith('csrftoken='));
      const token =
        typeof csrf.csrf_token === 'string' && csrf.csrf_token.trim()
          ? csrf.csrf_token
          : new URL(API_BASE, window.location.origin).origin === window.location.origin && cookie
            ? decodeURIComponent(cookie.slice('csrftoken='.length))
            : null;
      if (!token)
        throw new Error('The API must return csrf_token from /auth/csrf for cross-origin sign-in.');
      headers['X-CSRFToken'] = token;
      if (binary) headers['Content-Type'] = body.type || 'application/octet-stream';
      else if (body !== undefined && !multipart) headers['Content-Type'] = 'application/json';
    }
    let response: Response;
    try {
      response = await fetch(`${API_BASE}${path}`, {
        method: requestMethod,
        credentials: 'include',
        ...(path === '/auth/logout' ? { keepalive: true } : {}),
        signal: AbortSignal.timeout(
          timeoutMs ??
            (multipart || binary ? 15 * 60_000 : responseType === 'blob' ? 5 * 60_000 : 15_000),
        ),
        headers,
        cache: 'no-store',
        body: multipart || binary ? body : body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError('Unable to reach CareVerity. Check your connection and try again.', 0, 'network_unavailable');
    }
    if (response.status === 204) return undefined as T;
    if (response.ok && responseType === 'blob') return (await response.blob()) as T;
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const fields = apiFieldErrors(data?.field_errors);
      const details = Object.values(fields).flat().join(' ');
      throw new ApiError(
        details || data?.detail || 'CareVerity is temporarily unavailable. Please try again.',
        response.status,
        data?.code ?? 'request_failed',
        fields,
        data,
      );
    }
    if (!data) throw new Error('The API returned an invalid response. Check the API proxy.');
    return data as T;
  }

  private expire(): void {
    this.clear();
    this.sessionError.set('Your session has ended. Please sign in again to continue.');
    if (!isUnattendedWallboard(this.router.url) && !this.router.currentNavigation())
      void this.router.navigateByUrl('/auth/sign-in');
  }
  private clear(): void {
    this.generation++;
    this.access = null;
    this.pendingLoginEmail = undefined;
    this.accessExpiresAt = 0;
    this.idleExpiresAt = 0;
    this.sessionDeadline.set(0);
    this.absoluteDeadline.set(0);
    this.sessionContinuationError.set('');
    this.sessionUnavailable.set(false);
    this.continuingSession.set(false);
    this.lastActivity = 0;
    this._session.set(null);
    this.profile.set(null);
    this.enrolment.set(null);
    this.workspaces.set([]);
    this.state.set('signed_out');
  }

  acceptInvite(token: string): Observable<void> {
    return defer(() =>
      from(
        (async () => {
          const result = await this.api<{ reauthentication_required?: boolean }>(
            `/auth/invitations/${encodeURIComponent(token)}/accept`,
            {},
          );
          if (result.reauthentication_required) {
            this.clear();
            return;
          }
          await this.loadProfile();
        })(),
      ),
    );
  }

  signInDemoSession(): Observable<AuthSession> {
    return throwError(() => new Error('Local sign-in is disabled. Sign in through the API.'));
  }
}
