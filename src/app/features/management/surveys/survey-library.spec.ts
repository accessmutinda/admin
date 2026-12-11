import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { CompanyAccessService } from '../../../core/access/company-access.service';
import { AuthService } from '../../../core/auth/auth.service';
import { SurveyApi } from './survey-api';
import { SurveyInsights } from './survey-insights';
import { SurveyLibrary } from './survey-library';
import { emptySurvey, Survey } from './survey-models';

describe('Survey library', () => {
  it('takes the five most recently updated surveys to a searchable, paginated library', async () => {
    const surveys: Survey[] = Array.from({ length: 10 }, (_, index) => ({
      ...emptySurvey(index === 0 ? 'Service Users' : 'Staff'),
      title: 'Survey ' + index,
      status: index === 0 ? 'Draft' : 'Published',
      updatedAt: new Date(Date.UTC(2026, 11, index === 0 ? 11 : index)).toISOString(),
    }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'manage/surveys', component: SurveyInsights, pathMatch: 'full' },
          { path: 'manage/surveys/library', component: SurveyLibrary },
        ]),
        SurveyApi,
        { provide: CompanyAccessService, useValue: { companyId: signal('company') } },
        {
          provide: AuthService,
          useValue: {
            api: async () => ({
              surveys,
              responses: [],
              assignments: [],
              incomplete: [],
              canCreate: true,
            }),
          },
        },
      ],
    });
    await TestBed.inject(SurveyApi).load();
    const harness = await RouterTestingHarness.create('/manage/surveys');
    const titles = () =>
      Array.from(
        harness.routeNativeElement!.querySelectorAll('.survey-register tbody tr td:first-child a'),
        (link) => link.textContent?.trim(),
      );

    expect(titles()).toEqual(['Survey 0', 'Survey 9', 'Survey 8', 'Survey 7', 'Survey 6']);
    expect(harness.routeNativeElement!.textContent).not.toContain('Open a Respondent Portal');
    harness
      .routeNativeElement!.querySelector<HTMLAnchorElement>('[aria-label="View all surveys"]')!
      .click();
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement!.querySelector('h1')?.textContent).toBe('Survey Library');
    expect(titles()).toHaveLength(8);
    const button = (label: string) =>
      Array.from(harness.routeNativeElement!.querySelectorAll('button')).find(
        (item) => item.textContent?.trim() === label,
      )!;
    button('Next').click();
    await harness.fixture.whenStable();
    expect(titles()).toEqual(['Survey 2', 'Survey 1']);

    const search =
      harness.routeNativeElement!.querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = '  survey 0 ';
    search.dispatchEvent(new Event('input'));
    await harness.fixture.whenStable();
    expect(titles()).toEqual(['Survey 0']);
    const status = Array.from(harness.routeNativeElement!.querySelectorAll('select')).find(
      (select) => select.parentElement?.textContent?.trim().startsWith('Status'),
    )!;
    status.value = 'Published';
    status.dispatchEvent(new Event('change'));
    await harness.fixture.whenStable();
    expect(titles()).toEqual([]);
    button('Clear filters').click();
    await harness.fixture.whenStable();
    expect(titles()).toHaveLength(8);
  });
});
