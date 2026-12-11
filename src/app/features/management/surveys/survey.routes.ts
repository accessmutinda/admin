import { Routes } from '@angular/router';

export const SURVEY_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Surveys & Feedback · CareVerity',
    loadComponent: () => import('./survey-workspace').then((m) => m.SurveyInsightsPage),
  },
  {
    path: 'library',
    title: 'Survey Library · CareVerity',
    loadComponent: () => import('./survey-library').then((m) => m.SurveyLibrary),
  },
  {
    path: 'builder',
    title: 'Survey Builder · CareVerity',
    loadComponent: () => import('./survey-builder').then((m) => m.SurveyBuilder),
  },
  {
    path: 'assignments',
    title: 'Survey Assignment & Delivery · CareVerity',
    loadComponent: () => import('./survey-assignments').then((m) => m.SurveyAssignments),
  },
  {
    path: 'responses',
    title: 'Response Review & Action Planning · CareVerity',
    loadComponent: () => import('./survey-review').then((m) => m.SurveyReview),
  },
  {
    path: 'analytics',
    data: { analytics: true },
    title: 'Survey Analytics & Insights · CareVerity',
    loadComponent: () => import('./survey-workspace').then((m) => m.SurveyInsightsPage),
  },
];
