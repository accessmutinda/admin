import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageLoading } from '../../../shared/layouts/page-loading';
import { StaffClientsApi } from './staff-clients-api.service';
@Component({
  selector: 'cv-staff-client-state',
  styleUrls: ['./portal-ui.css', './portal-forms.css'],
  imports: [PageLoading, RouterLink],
  template: `
    @if (api().loading() || !api().error()) {
      <cv-page-loading url="/staff-portal/service-users" />
    } @else {
      <section class="portal-panel">
        <div class="portal-panel-body">
          <h1>
            <span class="material-symbols-outlined" aria-hidden="true">lock_person</span>
            {{
              api().code() === 'staff_inactive'
                ? 'Your staff record is inactive'
                : api().code() === 'staff_not_linked'
                  ? 'Link your staff account to continue'
                  : 'Your service users are unavailable'
            }}
          </h1>
          <p role="alert">{{ api().error() }}</p>
          <div class="portal-form-actions">
            <button class="button primary" type="button" (click)="api().load()">Try again</button>
            <a class="button" routerLink="/account/security">Account &amp; support</a>
            <a class="button" routerLink="/staff-portal/dashboard">Back to staff dashboard</a>
          </div>
        </div>
      </section>
    }
  `,
})
export class StaffClientState {
  readonly api = input.required<StaffClientsApi>();
}
