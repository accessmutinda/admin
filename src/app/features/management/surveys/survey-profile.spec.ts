import { Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { CompanyAccessService } from '../../../core/access/company-access.service';
import { CareHeader } from '../care/care-header';
import { ServiceUsersApi } from '../clients/service-users-api.service';
import { SurveyApi } from './survey-api';
import { Response } from './survey-models';
import { SurveyProfile } from './survey-profile';
import { SurveyRespondent } from './survey-respondent';

@Component({ selector: 'cv-care-header', template: '' })
class ProfileHeaderStub {
  readonly client = input.required<unknown>();
  readonly active = input.required<string>();
}

describe('Service user survey results', () => {
  it('shows the newest unscored submission and its choices after refreshing history', async () => {
    const older: Response = {
      id: 'older',
      assignmentId: 'first',
      surveyId: 'satisfaction',
      audience: 'Service Users',
      title: 'Satisfaction survey',
      date: '2026-12-10',
      location: 'Care service',
      score: 4,
      sentiment: 'Positive',
      theme: 'Care & Kindness',
      status: 'New',
      message: 'Survey answers submitted.',
      mode: 'Easy Read',
    };
    const latest: Response = {
      ...older,
      id: 'latest',
      assignmentId: 'second',
      title: 'Activity preferences',
      score: null,
      sentiment: 'Unrated',
      date: '2026-12-11',
      answers: [{ prompt: 'Which activity would you prefer?', value: 'Gardening' }],
    };
    const paramMap = convertToParamMap({ id: 'client' });
    const queryParamMap = convertToParamMap({});
    const history = vi
      .fn()
      .mockResolvedValueOnce({ responses: [older] })
      .mockResolvedValueOnce({ responses: [latest, older] });
    TestBed.configureTestingModule({
      imports: [SurveyProfile],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(paramMap),
            queryParamMap: of(queryParamMap),
            snapshot: { paramMap, queryParamMap },
          },
        },
        { provide: CompanyAccessService, useValue: { canPath: () => false } },
      ],
    });
    TestBed.overrideComponent(SurveyProfile, {
      remove: { imports: [CareHeader] },
      add: { imports: [ProfileHeaderStub] },
    });
    TestBed.overrideProvider(SurveyApi, {
      useValue: { history, company: signal('company'), portal: async () => ({ entries: [] }) },
    });
    TestBed.overrideProvider(ServiceUsersApi, {
      useValue: {
        selected: signal({ id: 'client' }),
        scope: signal('company'),
        detail: vi.fn(),
        detailPending: () => false,
      },
    });
    const fixture = TestBed.createComponent(SurveyProfile);
    await fixture.whenStable();
    const results = fixture.nativeElement.querySelector(
      '.survey-overview-grid .panel',
    ) as HTMLElement;
    expect(results.textContent).toContain('Satisfaction survey');

    const respondent = fixture.debugElement.query(By.directive(SurveyRespondent));
    respondent.componentInstance.submitted.emit();
    await fixture.whenStable();
    expect(results.textContent).toContain('Activity preferences');
    expect(results.querySelector('.profile-score')).toBeNull();
    expect(results.querySelector('dd')?.textContent).toBe('Gardening');
  });
});
