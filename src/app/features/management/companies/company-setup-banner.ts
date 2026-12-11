import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Company } from '../shared/management.store';
import { companySetupCompletion } from './company-profile.models';
import { completeCompanyProfileAction } from './company-profile-actions';
import type { SetupAreaKey } from './companies-api.models';

const setupActions: Partial<Record<SetupAreaKey, string>> = {
  general: 'Complete General Information',
  registration: 'Complete Registration & Compliance',
  contacts: 'Complete Contact Information',
  locations: 'Add an active location',
  branding: 'Publish branding',
  modules: 'Enable company modules',
  access: 'Activate a Company Admin',
};

@Component({
  selector: 'cv-company-setup-banner',
  imports: [RouterLink],
  template: `
    @if (setupPending() || profileAction()) {
      <section class="setup-banner" [class.setup-compact]="compact()" aria-label="Complete company setup">
        <div class="setup-copy">
          @if (setupPending()) {
            <strong>{{ company().name }} · Setup Completion {{ completion() }}%</strong>
            <progress [value]="completion()" max="100" aria-label="Company setup completion"></progress>
            @if (!compact() && remaining().length) {
              <small>Remaining setup · {{ remaining().join(' · ') }}</small>
            }
          } @else {
            <strong>{{ company().name }} · Profile Completion{{ company().profileCompletion == null ? '' : ' ' + company().profileCompletion + '%' }}</strong>
          }
          @if (compact()) {
            @if (remaining().length || profileAction()) {
              <details class="setup-details">
                <summary>Setup details</summary>
                @if (remaining().length) {
                  <small>Remaining setup · {{ remaining().join(' · ') }}</small>
                }
                @if (profileAction(); as action) {
                  <small>{{ action.guidance }}</small>
                }
              </details>
            }
          } @else if (profileAction(); as action) {
            <small>{{ action.guidance }}</small>
          }
        </div>
        @if (profileAction(); as action) {
          <a [routerLink]="action.link" [queryParams]="action.queryParams" [fragment]="action.fragment">
            Complete profile<span class="material-symbols-outlined" aria-hidden="true">arrow_forward</span>
          </a>
        } @else if (company().setupProgress?.branding?.complete === false) {
          <a [routerLink]="['/manage/companies', company().id, 'branding']">Review branding</a>
        }
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .setup-banner {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 8px 12px;
      margin-bottom: 12px;
      border: 1px solid #fecaca;
      border-radius: 8px;
      background: #fff1f2;
      color: #881337;
    }
    .setup-copy {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px 12px;
      flex: 1;
      min-width: 0;
    }
    strong {
      font-size: 13px;
      line-height: 1.4;
      overflow-wrap: anywhere;
    }
    progress {
      display: block;
      width: 80px;
      height: 5px;
      flex-shrink: 0;
      accent-color: #be123c;
    }
    small {
      flex-basis: 100%;
    }
    .setup-compact {
      align-items: flex-start;
      gap: 6px 12px;
      padding: 4px 8px;
      margin-bottom: 8px;
    }
    .setup-compact .setup-copy {
      gap: 4px 8px;
      min-height: 30px;
    }
    .setup-details summary {
      cursor: pointer;
      font-size: 12px;
    }
    .setup-details[open] {
      flex-basis: 100%;
    }
    .setup-details small {
      display: block;
      margin-top: 4px;
    }
    a {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      padding: 6px 10px;
      border-radius: 6px;
      background: #be123c;
      color: white;
      font-size: 12px;
      font-weight: 700;
      text-decoration: none;
      flex-shrink: 0;
    }
    a .material-symbols-outlined {
      font-size: 16px;
    }
    a:hover {
      background: #9f1239;
    }
    a:focus-visible {
      outline: 3px solid #881337;
      outline-offset: 3px;
    }
    @media (max-width: 640px) {
      .setup-banner {
        flex-wrap: wrap;
        gap: 8px;
      }
      progress {
        width: 56px;
      }
    }
  `,
})
export class CompanySetupBanner {
  readonly company = input.required<Company>();
  readonly compact = input(false);
  protected readonly completion = computed(() => companySetupCompletion(this.company()));
  protected readonly setupPending = computed(() => this.completion() != null && this.completion()! < 100);
  protected readonly profileAction = computed(() => completeCompanyProfileAction(this.company()));
  protected readonly remaining = computed(() =>
    Object.entries(setupActions)
      .filter(([key]) => this.company().setupProgress?.[key as SetupAreaKey]?.complete === false)
      .map(([, action]) => action),
  );
}
