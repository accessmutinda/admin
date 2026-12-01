import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import {
  NavigationEnd,
  NavigationError,
  NavigationStart,
  NavigationCancel,
  NavigationCancellationCode,
  Event,
  Router,
  provideRouter,
} from '@angular/router';
import { Subject } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from './core/auth/auth.service';
import { App } from './app';
describe('Application loading screen', () => {
  it('keeps the logo loader visible through session restoration and the first navigation', async () => {
    let restore!: () => void;
    const initialize = vi.fn(() => new Promise<void>((resolve) => (restore = resolve)));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            initialize,
            sessionWarning: signal(false),
            sessionSecondsRemaining: signal(0),
            canContinueSession: signal(true),
            sessionContinuationError: signal(''),
            continuingSession: signal(false),
          },
        },
      ],
    });
    const router = TestBed.inject(Router);
    const events = new Subject<NavigationEnd | NavigationError>();
    vi.spyOn(router, 'events', 'get').mockReturnValue(events);
    const navigate = vi.spyOn(router, 'initialNavigation').mockImplementation(() => {});
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const loader = fixture.nativeElement.querySelector('cv-page-transition');
    const content = fixture.nativeElement.querySelector('.app-route-content');
    expect(loader.querySelector('img').getAttribute('src')).toBe('brand/logo-icon.png');
    expect(loader.querySelector('cv-skeleton, form')).toBeNull();
    expect(content.hidden).toBe(true);
    expect(content.hasAttribute('inert')).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
    restore();
    await Promise.resolve();
    expect(navigate).toHaveBeenCalledOnce();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('cv-page-transition')).toBe(loader);
    expect(content.hidden).toBe(true);
    events.next(new NavigationEnd(1, '/auth/sign-in', '/auth/sign-in'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('cv-page-transition')).toBeNull();
    expect(content.hidden).toBe(false);
    expect(content.hasAttribute('inert')).toBe(false);
  });
  it('shows the logo for portal and authentication transitions and restores content on cancellation', () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            initialize: () => new Promise<void>(() => {}),
            sessionWarning: signal(false),
            sessionSecondsRemaining: signal(0),
            canContinueSession: signal(true),
            sessionContinuationError: signal(''),
            continuingSession: signal(false),
          },
        },
      ],
    });
    const router = TestBed.inject(Router);
    const events = new Subject<Event>();
    vi.spyOn(router, 'events', 'get').mockReturnValue(events);
    const fixture = TestBed.createComponent(App);
    events.next(new NavigationEnd(1, '/auth/sign-in', '/auth/sign-in'));
    fixture.detectChanges();
    events.next(new NavigationStart(2, '/staff-portal/tasks'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('cv-page-transition img')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.app-route-content').hidden).toBe(true);
    events.next(
      new NavigationCancel(
        2,
        '/staff-portal/tasks',
        'Rejected',
        NavigationCancellationCode.GuardRejected,
      ),
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('cv-page-transition')).toBeNull();
    expect(fixture.nativeElement.querySelector('.app-route-content').hidden).toBe(false);
    events.next(new NavigationStart(3, '/auth/forgot-password'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('cv-page-transition img')).toBeTruthy();
  });
});
