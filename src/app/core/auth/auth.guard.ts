import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { accessFailure, accessFailureRoute } from './access-navigation';

export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.sessionUnavailable()) return accessFailureRoute(router, 'unavailable', state.url);
  if (!auth.isAuthenticated() && auth.state() !== 'signed_out')
    return router.parseUrl(auth.nextRoute());
  return (
    auth.isAuthenticated() ||
    router.createUrlTree(['/auth/sign-in'], { queryParams: { redirectTo: state.url } })
  );
};

export const guestGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.sessionUnavailable()) return accessFailureRoute(router, 'unavailable', state.url);
  return !auth.isAuthenticated() || router.parseUrl(auth.nextRoute());
};

export const passwordChangeGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.sessionUnavailable()) return accessFailureRoute(router, 'unavailable', state.url);
  return auth.state() === 'password_change_required' || router.parseUrl(auth.nextRoute());
};

export const workspaceSelectionGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.sessionUnavailable()) return accessFailureRoute(router, 'unavailable', state.url);
  return auth.canSwitchWorkspace() || router.parseUrl(auth.nextRoute());
};

export const workspaceGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isAuthenticated() || auth.sessionUnavailable()) return authGuard(_route, state);
  const me = auth.profile();
  if (auth.isSuperAdmin()) return true;
  if (me?.company_entry_state === 'ready' && me.company_id) return true;
  return router.parseUrl('/access-denied');
};

export const managementAccessGuard: CanActivateFn = (route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isAuthenticated() || auth.sessionUnavailable()) return authGuard(route, state);
  const path = state.url.split(/[?#]/)[0].replace(/\/$/, '');
  if (auth.isSuperAdmin()) {
    const requestedCompany = route.routeConfig?.path?.startsWith('companies/:id')
      ? route.paramMap.get('id')
      : null;
    if (requestedCompany && requestedCompany !== auth.session()?.workspaceId) {
      return auth
        .selectWorkspace(requestedCompany)
        .then(() => true)
        .catch((error) => accessFailureRoute(router, accessFailure(error), state.url));
    }
    if (!auth.session()?.workspaceId && !path.startsWith('/manage/companies'))
      return router.parseUrl('/select-workspace');
    return true;
  }
  const companyId = auth.profile()?.company_id;
  if (!companyId || auth.profile()?.company_entry_state !== 'ready')
    return router.parseUrl('/access-denied');

  if (path === '/manage/companies/new' || path === '/manage/companies/directory')
    return router.parseUrl('/access-denied');
  if (
    route.routeConfig?.path?.startsWith('companies/:id') &&
    !auth.canAccessCompany(route.paramMap.get('id') ?? '')
  )
    return router.parseUrl('/access-denied');
  return true;
};
