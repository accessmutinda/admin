import { DatePipe } from '@angular/common';
import { booleanAttribute, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SurveyApi } from './survey-api';
import { Survey } from './survey-models';

@Component({
  selector: 'cv-survey-library-table',
  imports: [DatePipe, RouterLink],
  templateUrl: './survey-library-table.html',
})
export class SurveyLibraryTable {
  readonly surveys = input.required<Survey[]>();
  readonly preview = input(false, { transform: booleanAttribute });
  protected readonly api = inject(SurveyApi);
  protected readonly responseCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const response of this.api.responses()) {
      counts.set(response.surveyId, (counts.get(response.surveyId) ?? 0) + 1);
    }
    return counts;
  });
}
