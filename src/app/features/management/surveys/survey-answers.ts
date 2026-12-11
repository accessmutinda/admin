import { Component, input } from '@angular/core';
import { Response } from './survey-models';

@Component({
  selector: 'cv-survey-answers',
  template: `
    @if (answers()?.length) {
      <dl class="details">
        @for (answer of answers(); track $index) {
          <div>
            <dt>{{ answer.prompt }}</dt>
            <dd>{{ answer.value }}</dd>
          </div>
        }
      </dl>
    } @else {
      <p>No answers were recorded.</p>
    }
  `,
})
export class SurveyAnswers {
  readonly answers = input<Response['answers']>();
}
