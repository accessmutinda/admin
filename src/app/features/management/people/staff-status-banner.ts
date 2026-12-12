import { Component, input } from '@angular/core';

@Component({
  selector: 'cv-staff-status-banner',
  template: `
    <section class="status-banner" [attr.aria-label]="label()">
      <div class="status-copy">
        <strong>{{ title() }}</strong>
        @if (progress(); as checklist) {
          <div class="status-progress">
            <progress
              [value]="checklist.completed"
              [max]="checklist.total"
              aria-label="Onboarding checklist progress"
            ></progress>
            <small>{{ checklist.completed }} of {{ checklist.total }} tasks complete</small>
          </div>
        }
        <small>{{ guidance() }}</small>
      </div>
      <ng-content />
    </section>
  `,
  styles: `
    .status-banner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      margin-bottom: 12px;
      padding: 8px 12px;
      border: 1px solid #fecaca;
      border-radius: 8px;
      background: #fff1f2;
      color: #881337;
    }
    .status-copy {
      display: flex;
      flex: 1 1 250px;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 12px;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    strong {
      font-size: 13px;
      line-height: 1.4;
    }
    .status-copy > small {
      flex-basis: 100%;
    }
    .status-progress {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    progress {
      width: 80px;
      height: 5px;
      accent-color: #be123c;
    }
  `,
})
export class StaffStatusBanner {
  readonly label = input.required<string>();
  readonly title = input.required<string>();
  readonly guidance = input.required<string>();
  readonly progress = input<{ completed: number; total: number }>();
}
