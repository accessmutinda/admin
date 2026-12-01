import { Router } from '@angular/router';
import { ApiError } from './auth-api';

export const TEMPORARY_SERVICE_MESSAGE = 'Service temporarily unavailable';
export type AccessFailure = 'signed-out' | 'denied' | 'unavailable';

export function accessFailure(error: unknown): AccessFailure {
  if (error instanceof ApiError && error.status === 401) return 'signed-out';
  if (error instanceof ApiError && error.status === 403) return 'denied';
  return 'unavailable';
}

export function isTemporaryFailure(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 0 || error.status >= 500);
}

export function internalDestination(url: string | null): string | null {
  if (!url || !/^\/(?![\/\\])/.test(url) || /[\\\s\u0000-\u001f]/.test(url)) return null;
  return url;
}

export function accessFailureRoute(router: Router, failure: AccessFailure, destination: string) {
  if (failure === 'denied') return router.parseUrl('/access-denied');
  return router.createUrlTree(
    [failure === 'signed-out' ? '/auth/sign-in' : '/service-unavailable'],
    { queryParams: { redirectTo: destination } },
  );
}
