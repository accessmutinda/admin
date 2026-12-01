import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { internalDestination } from '../../../core/auth/access-navigation';
import { AuthService } from '../../../core/auth/auth.service';
import { AuthCenteredLayout } from '../../../shared/layouts/auth-centered-layout';

@Component({
  imports: [MatButtonModule, AuthCenteredLayout],
  template: `
    <cv-auth-centered-layout>
      <h1 class="cv-auth-heading">Service temporarily unavailable</h1>
      <p class="cv-auth-subtitle">We couldn’t verify access to this page. Try again in a moment.</p>
      <button mat-flat-button type="button" class="cv-auth-primary" [disabled]="busy()" (click)="retry()">
        {{ busy() ? 'Trying again…' : 'Try again' }}
      </button>
    </cv-auth-centered-layout>
  `,
})
export class ServiceUnavailable {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  protected readonly busy = signal(false);

  protected async retry(): Promise<void> {
    this.busy.set(true);
    try {
      await this.auth.retrySession();
      if (this.auth.sessionUnavailable()) return;
      const destination = internalDestination(this.route.snapshot.queryParamMap.get('redirectTo'));
      await this.router.navigateByUrl(
        destination && !destination.startsWith('/service-unavailable')
          ? destination
          : this.auth.nextRoute(),
        { replaceUrl: true },
      );
    } finally {
      this.busy.set(false);
    }
  }
}
