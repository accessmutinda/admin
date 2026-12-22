import { Component, input } from '@angular/core';

const tones = {
  'Confirmed allergies': 'red',
  'No known allergies': 'green',
  'Awaiting confirmation': 'amber',
  'Not recorded': 'neutral',
};

export const allergyField = {
  key: 'allergy_status',
  label: 'Allergy status',
  required: true,
  options: Object.keys(tones),
};

export function allergyTone(status?: string) {
  return status && Object.hasOwn(tones, status) ? tones[status as keyof typeof tones] : 'neutral';
}

@Component({
  selector: 'cv-allergy-status',
  template: `<span [class]="tone(status())">{{ status() || 'Not recorded' }}</span>`,
  styles: `
    span {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      font-weight: 600;
    }
    span::before {
      content: '';
      width: 0.75rem;
      height: 0.75rem;
      border-radius: 50%;
      background: #71717a;
    }
    .red::before {
      background: #dc2626;
    }
    .green::before {
      background: #15803d;
    }
    .amber::before {
      background: #d97706;
    }
  `,
})
export class AllergyStatus {
  readonly status = input<string>();
  protected readonly tone = allergyTone;
}
