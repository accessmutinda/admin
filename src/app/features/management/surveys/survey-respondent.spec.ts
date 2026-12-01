import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { SurveyApi } from './survey-api';
import { emptyAssignment, question, staffTemplate } from './survey-models';
import { SurveyRespondent } from './survey-respondent';

describe('Staff survey accessibility', () => {
  async function openAssignedSurvey(enabled: boolean) {
    const survey = staffTemplate();
    survey.settings = { ...survey.settings, large: enabled, voice: enabled };
    survey.questions = [question('yes-no', 'Do you have the support you need?')];
    const assignment = emptyAssignment(survey);
    const queryParamMap = convertToParamMap({ assignment: assignment.id });
    TestBed.configureTestingModule({
      imports: [SurveyRespondent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { queryParamMap: of(queryParamMap), snapshot: { queryParamMap } },
        },
      ],
    });
    TestBed.overrideComponent(SurveyRespondent, {
      set: {
        providers: [
          {
            provide: SurveyApi,
            useValue: {
              company: signal('company'),
              portal: async () => ({
                entries: [{ survey, assignment, draft: null, completed: false, recipient: '' }],
              }),
            },
          },
        ],
      },
    });
    const fixture = TestBed.createComponent(SurveyRespondent);
    await fixture.whenStable();
    return fixture;
  }

  it('shows the enabled options and lets staff toggle large text on their assignment', async () => {
    const fixture = await openAssignedSurvey(true);
    const host: HTMLElement = fixture.nativeElement;
    const toggle = host.querySelector<HTMLButtonElement>('.preferences button')!;
    expect(toggle.textContent?.trim()).toBe('Large Text');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector('.large-text')).toBeTruthy();
    expect(
      host.querySelector('[aria-label="Voice playback for Do you have the support you need?"]'),
    ).toBeTruthy();

    toggle.click();
    await fixture.whenStable();
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(host.querySelector('.large-text')).toBeNull();
  });

  it('hides the controls when the published survey disables them', async () => {
    const fixture = await openAssignedSurvey(false);
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('.question-panel')).toBeTruthy();
    expect(host.querySelector('.preferences, .large-text, .playback')).toBeNull();
  });
});
