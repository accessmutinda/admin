import { Injectable, signal } from '@angular/core';
import { API_BASE } from '../../../core/auth/auth-api';
import { MonitoredVisit, VisitMonitoring } from './ecm-attendance-monitoring';

type DisplayVisit = Pick<
  MonitoredVisit,
  | 'id'
  | 'clientId'
  | 'clientName'
  | 'callName'
  | 'staffIds'
  | 'date'
  | 'start'
  | 'end'
  | 'startsAt'
  | 'endsAt'
  | 'carers'
  | 'priority'
  | 'location'
> & { district: string; monitoring: VisitMonitoring };

interface DisplaySnapshot {
  company_id: string;
  company: { name: string; code: string };
  asOf: string;
  visits: DisplayVisit[];
  plannedLocations: { clientId: string; latitude: number; longitude: number }[];
}

export interface WallboardCredential {
  company_id: string;
  expiresAt: string;
  token: string;
}

const STORAGE_KEY = 'cv_wallboard_display';

@Injectable({ providedIn: 'root' })
export class WallboardDisplay {
  private readonly credential = signal(this.restore());
  readonly authorised = this.credential.asReadonly();
  readonly data = signal<DisplaySnapshot | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');

  start(credential: WallboardCredential): void {
    this.data.set(null);
    this.loading.set(false);
    this.error.set('');
    this.credential.set(credential);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(credential));
    } catch {
      // The current tab can keep displaying in memory when storage is unavailable.
    }
  }

  expire(now: number): void {
    const credential = this.credential();
    if (credential && now >= Date.parse(credential.expiresAt)) this.clear();
  }

  async load(): Promise<void> {
    this.expire(Date.now());
    const credential = this.credential();
    if (!credential || this.loading()) return;
    this.loading.set(true);
    try {
      const response = await this.request(credential, 'GET');
      if (credential !== this.credential()) return;
      if ([401, 403, 404].includes(response.status)) {
        this.clear();
      } else {
        if (!response.ok) throw Error();
        const data: DisplaySnapshot = await response.json();
        if (credential !== this.credential()) return;
        if (data.company_id !== credential.company_id) {
          this.clear();
          return;
        }
        this.data.set(data);
        this.error.set('');
      }
    } catch {
      if (credential === this.credential()) this.error.set('Could not refresh the wallboard.');
    } finally {
      if (credential === this.credential()) this.loading.set(false);
    }
  }

  end(): void {
    const credential = this.credential();
    this.clear();
    if (credential) void this.request(credential, 'DELETE').catch(() => undefined);
  }

  private clear(): void {
    this.credential.set(null);
    this.data.set(null);
    this.loading.set(false);
    this.error.set('');
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // The in-memory credential is already cleared.
    }
  }

  private request(credential: WallboardCredential, method: 'GET' | 'DELETE') {
    return fetch(
      `${API_BASE}/companies/${encodeURIComponent(credential.company_id)}/ecm/wallboard-display`,
      {
        method,
        credentials: 'omit',
        cache: 'no-store',
        headers: { Authorization: `Wallboard ${credential.token}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(10000),
      },
    );
  }

  private restore(): WallboardCredential | null {
    try {
      const stored: WallboardCredential | null = JSON.parse(
        sessionStorage.getItem(STORAGE_KEY) ?? 'null',
      );
      if (
        stored &&
        typeof stored.company_id === 'string' &&
        typeof stored.token === 'string' &&
        typeof stored.expiresAt === 'string' &&
        Date.parse(stored.expiresAt) > Date.now()
      )
        return stored;
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Start with an empty display when storage is unavailable or invalid.
    }
    return null;
  }
}
