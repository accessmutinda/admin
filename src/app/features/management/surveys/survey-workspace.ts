import { SurveyDesign } from './survey-design';
import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ModuleDesign } from '../shared/module-design';
import { SurveyInsights } from './survey-insights';
import { SurveyRespondent } from './survey-respondent';

@Component({
  selector: 'cv-survey-workspace',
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
      <span class="badge demo-badge">Demo data</span>
    </div>
    <router-outlet />
  `,
})
export class SurveyWorkspace {
  protected readonly sections = [
    { path: '', label: 'Overview', icon: 'dashboard' },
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
