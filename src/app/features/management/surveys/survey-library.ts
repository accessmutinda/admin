import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { SurveyApi } from './survey-api';
import { SurveyLibraryTable } from './survey-library-table';
import { AUDIENCES } from './survey-models';

const PAGE_SIZE = 8;
const DEFAULT_FILTERS = { search: '', audience: '', status: '', category: '', sort: 'recent' };

@Component({
  selector: 'cv-survey-library',
  imports: [FormsModule, RouterLink, SurveyLibraryTable],
  templateUrl: './survey-library.html',
})
export class SurveyLibrary {
  protected readonly api = inject(SurveyApi);
  protected readonly audiences = AUDIENCES;
  protected readonly filters = signal(DEFAULT_FILTERS);
  protected readonly categories = computed(() =>
    [
      ...new Set(
        this.api
          .surveys()
          .map((survey) => survey.category)
          .filter(Boolean),
      ),
    ].sort((a, b) => a.localeCompare(b)),
  );
  protected readonly metrics = computed(() => {
    const surveys = this.api.surveys();
    return [
      { label: 'Total Surveys', value: surveys.length, icon: 'library_books', tone: 'blue' },
      {
        label: 'Published',
        value: surveys.filter((survey) => survey.status === 'Published').length,
        icon: 'task_alt',
        tone: 'green',
      },
      {
        label: 'Drafts',
        value: surveys.filter((survey) => survey.status === 'Draft').length,
        icon: 'edit_note',
        tone: 'amber',
      },
      { label: 'Responses', value: this.api.responses().length, icon: 'forum', tone: 'purple' },
    ];
  });
  protected readonly filtered = computed(() => {
    const { search, audience, status, category, sort } = this.filters();
    const term = search.trim().toLowerCase();
    const matches = this.api
      .recentSurveys()
      .filter(
        (survey) =>
          (!term ||
            [survey.title, survey.category, survey.description]
              .join(' ')
              .toLowerCase()
              .includes(term)) &&
          (!audience || survey.audience === audience) &&
          (!status || survey.status === status) &&
          (!category || survey.category === category),
      );
    return sort === 'name' ? matches.sort((a, b) => a.title.localeCompare(b.title)) : matches;
  });
  protected readonly page = signal(1);
  protected readonly pageCount = computed(() =>
    Math.max(1, Math.ceil(this.filtered().length / PAGE_SIZE)),
  );
  protected readonly currentPage = computed(() => Math.min(this.page(), this.pageCount()));
  protected readonly offset = computed(() => (this.currentPage() - 1) * PAGE_SIZE);
  protected readonly rows = computed(() =>
    this.filtered().slice(this.offset(), this.offset() + PAGE_SIZE),
  );

  protected changeFilter(key: keyof typeof DEFAULT_FILTERS, value: string): void {
    this.filters.update((filters) => ({ ...filters, [key]: value }));
    this.page.set(1);
  }

  protected clearFilters(): void {
    this.filters.set(DEFAULT_FILTERS);
    this.page.set(1);
  }
}
