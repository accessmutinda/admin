import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ResponseData, SurveyApi } from './survey-api';
import { Audience, emptyAssignment, emptySurvey, question } from './survey-models';
import { SurveyRespondent } from './survey-respondent';

describe('Survey respondent', () => {
  async function openAssignedSurvey({
    enabled = true,
    audience = 'Staff',
    list = false,
    completed = false,
    once = true,
    draft = null,
  }: {
    enabled?: boolean;
    audience?: Audience;
    list?: boolean;
    completed?: boolean;
    once?: boolean;
    draft?: ResponseData | null;
  }) {
    const survey = emptySurvey(audience);
    survey.settings = { ...survey.settings, large: enabled, voice: enabled, once };
    survey.questions = [question('yes-no', 'Do you have the support you need?')];
    const assignment = emptyAssignment(survey);
    const queryParamMap = convertToParamMap(list ? {} : { assignment: assignment.id });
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
                entries: [{ survey, assignment, draft, completed, recipient: '' }],
              }),
              respond: vi.fn().mockResolvedValue({}),
            },
          },
        ],
      },
    });
    const fixture = TestBed.createComponent(SurveyRespondent);
    fixture.componentRef.setInput('audience', audience);
    await fixture.whenStable();
    return fixture;
  }

  const standardAudiences: Audience[] = ['Staff', 'Family / Advocates'];

  it.each(standardAudiences)('shows and toggles the enabled options for %s', async (audience) => {
    const fixture = await openAssignedSurvey({ audience });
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

  it.each(standardAudiences)('hides the disabled options for %s', async (audience) => {
    const fixture = await openAssignedSurvey({ audience, enabled: false });
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('.question-panel')).toBeTruthy();
    expect(host.querySelector('.preferences, .large-text, .playback')).toBeNull();
  });

  it('carries saved Voice Playback usage through another draft save and submission', async () => {
    const fixture = await openAssignedSurvey({
      draft: {
        answers: {},
        consent: true,
        relationship: '',
        anonymous: true,
        followup: false,
        contact: '',
        time: '',
        mode: 'Standard',
        preferences: ['Voice Playback'],
        assisted: false,
      },
    });
    const host: HTMLElement = fixture.nativeElement;
    const buttons = [...host.querySelectorAll('button')];
    buttons.find((button) => button.textContent?.trim() === 'Yes')!.click();
    buttons.find((button) => button.textContent?.includes('Save and Finish'))!.click();
    await fixture.whenStable();
    buttons.find((button) => button.textContent?.includes('Submit Feedback'))!.click();
    await fixture.whenStable();

    const respond = fixture.debugElement.injector.get(SurveyApi).respond;
    const withPlayback = expect.objectContaining({
      preferences: expect.arrayContaining(['Voice Playback']),
    });
    expect(respond).toHaveBeenNthCalledWith(1, 'Staff', '', expect.any(String), withPlayback);
    expect(respond).toHaveBeenNthCalledWith(
      2,
      'Staff',
      '',
      expect.any(String),
      withPlayback,
      expect.any(String),
    );
  });

  it('shows only View completion for a completed one-response service-user survey', async () => {
    const fixture = await openAssignedSurvey({
      audience: 'Service Users',
      list: true,
      completed: true,
    });
    const host: HTMLElement = fixture.nativeElement;
    const card = host.querySelector('article')!;
    expect(card.querySelector('[data-status="Completed"]')?.textContent).toBe('Completed');
    expect(card.querySelectorAll('a')).toHaveLength(1);
    expect(card.querySelector('a')?.textContent).toContain('View completion');
  });

  it.each([
    { once: true, completed: false },
    { once: false, completed: true },
  ])('offers all assisted modes while the service-user survey can be answered', async (state) => {
    const fixture = await openAssignedSurvey({ audience: 'Service Users', list: true, ...state });
    const host: HTMLElement = fixture.nativeElement;
    const card = host.querySelector('article')!;
    expect(card.querySelector('[data-status="Completed"]')).toBeNull();
    expect(Array.from(card.querySelectorAll('a'), (link) => link.textContent?.trim())).toEqual([
      'Easy Read',
      'Visual Choice',
      'Voice Assisted',
    ]);
  });
});
