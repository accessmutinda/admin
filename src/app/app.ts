import { PageNavigation } from './core/navigation/page-navigation.service';
import { BrandLoader } from './shared/layouts/brand-loader';
import { PageTransition } from './shared/layouts/page-transition';
import { Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, NavigationError, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from './core/auth/auth.service';
import { SessionTimeout } from './core/auth/session-timeout';
import { isUnattendedWallboard } from './core/auth/unattended-wallboard';
@Component({
  imports: [RouterOutlet, BrandLoader, PageTransition, SessionTimeout],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly navigation = inject(PageNavigation);
  private readonly ready = signal(false);
  protected readonly unattended = signal(isUnattendedWallboard(window.location.pathname));
  protected readonly destination = computed(() => this.navigation.rootDestination());
  protected readonly loading = computed(() => !this.ready() || !!this.destination());
  protected readonly showBrandLoader = computed(
    () => !this.ready() || /^\/auth(?:\/sign-in)?\/?(?:[?#]|$)/.test(this.destination()),
  );
  protected readonly failed = signal(false);
  constructor() {
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd || event instanceof NavigationError),
        takeUntilDestroyed(),
      )
      .subscribe((event) => {
        if (event instanceof NavigationEnd) this.unattended.set(isUnattendedWallboard(event.urlAfterRedirects));
        this.failed.set(event instanceof NavigationError);
        this.ready.set(true);
      });
    // Render the shell immediately, but establish session authority before routing.
    const navigate = () => this.router.initialNavigation();
    if (this.unattended()) navigate();
    else void this.auth.initialize().then(navigate, navigate);
  }
  protected retry(): void {
    window.location.reload();
  }
}
