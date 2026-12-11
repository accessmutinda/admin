import { SurveyApi } from './survey-api';
import { SurveyDesign } from './survey-design';
import { Component, effect, inject, untracked } from '@angular/core';
import { ActivatedRoute, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ModuleDesign } from '../shared/module-design';
import { SurveyInsights } from './survey-insights';
import { SurveyRespondent } from './survey-respondent';

@Component({
  selector: 'cv-survey-workspace',
  providers: [SurveyApi],
  imports: [SurveyDesign, RouterOutlet, RouterLink, RouterLinkActive, ModuleDesign],
  template: `
    <cv-module-design />
    <cv-survey-design />
    <div class="survey-ui workspace-nav">
      <nav class="tabs" aria-label="Survey workspace">
        @for (item of sections; track item.path) {
          <a
            class="button"
            [routerLink]="['/manage/surveys', item.path]"
            routerLinkActive="current"
            ariaCurrentWhenActive="page"
            [routerLinkActiveOptions]="{ exact: !item.path }"
          >
            <span class="material-symbols-outlined" aria-hidden="true">{{ item.icon }}</span>
            {{ item.label }}
          </a>
        }
      </nav>
    </div>
    @if (api.ready()) {
      <router-outlet />
    } @else {
      <div class="survey-ui">
        @if (api.error()) {
          <p class="feedback error" role="alert">{{ api.error() }}</p>
          <button class="button" (click)="api.load()">Retry</button>
        } @else {
          <p class="feedback" role="status">Loading surveys…</p>
        }
      </div>
    }
  `,
})
export class SurveyWorkspace {
  protected readonly api = inject(SurveyApi);

  constructor() {
    effect(() => {
      this.api.company();
      untracked(() => void this.api.load());
    });
  }

  protected readonly sections = [
    { path: '', label: 'Overview', icon: 'dashboard' },
    { path: 'library', label: 'Survey Library', icon: 'library_books' },
    { path: 'builder', label: 'Survey Builder', icon: 'edit_note' },
    { path: 'assignments', label: 'Assignment & Delivery', icon: 'calendar_month' },
    { path: 'responses', label: 'Response Review', icon: 'forum' },
    { path: 'analytics', label: 'Analytics & Insights', icon: 'monitoring' },
  ];
}

@Component({
  imports: [SurveyInsights],
  template: '<cv-survey-insights [analytics]="analytics" />',
})
export class SurveyInsightsPage {
  protected readonly analytics = !!inject(ActivatedRoute).snapshot.data['analytics'];
}

@Component({
  imports: [SurveyRespondent],
  template: '<cv-survey-respondent audience="Staff" />',
})
export class StaffSurveys {}
