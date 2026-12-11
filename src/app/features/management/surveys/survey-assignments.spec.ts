import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { provideRouter } from '@angular/router';
import { SurveyApi } from './survey-api';
import { SurveyAssignments } from './survey-assignments';
import { AUDIENCES, Audience, emptySurvey } from './survey-models';

describe('Survey assignment recipients', () => {
  async function editor(audience: Audience) {
    const surveys = AUDIENCES.map((item) => ({
      ...emptySurvey(item),
      title: item + ' feedback',
      status: 'Published',
    }));
    const saveAssignment = vi.fn().mockResolvedValue([]);
    TestBed.configureTestingModule({
      imports: [SurveyAssignments],
      providers: [
        provideRouter([]),
        {
          provide: SurveyApi,
          useValue: {
            surveys: signal(surveys),
            assignments: signal([]),
            responses: signal([]),
            clients: signal([{ id: 'client', label: 'Amina Otieno' }]),
            staff: signal([{ id: 'staff', label: 'Taylor Reid' }]),
            owners: signal([]),
            localDate: signal(undefined),
            canEdit: signal(true),
            canCreate: signal(true),
            saveAssignment,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(SurveyAssignments);
    await fixture.whenStable();
    const button = (label: string) =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).find((node) =>
        node.textContent?.includes(label),
      )!;
    button(audience).click();
    await fixture.whenStable();
    button('Create Assignment').click();
    await fixture.whenStable();
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const picker = await loader.getHarness(MatAutocompleteHarness);
    return { picker, saveAssignment, fixture, button };
  }

  it('offers all staff and searches for an individual staff member', async () => {
    const { picker, fixture, button, saveAssignment } = await editor('Staff');
    await picker.focus();
    expect(await picker.getOptions({ text: 'All staff' })).toHaveLength(1);
    await picker.clear();
    await picker.enterText('reid');
    expect(await picker.getOptions({ text: 'All staff' })).toHaveLength(0);
    await picker.selectOption({ text: 'Taylor Reid' });
    expect(await picker.getValue()).toBe('Taylor Reid');
    button('Save Draft').click();
    await fixture.whenStable();
    expect(saveAssignment).toHaveBeenCalledWith(
      expect.objectContaining({ staffUserId: 'staff' }),
      false,
    );
  });

  it('saves All service users as a bulk assignment', async () => {
    const { picker, fixture, button, saveAssignment } = await editor('Service Users');
    await picker.focus();
    await picker.selectOption({ text: 'All service users' });
    expect(await picker.getValue()).toBe('All service users');
    button('Save Draft').click();
    await fixture.whenStable();
    expect(saveAssignment).toHaveBeenCalledWith(
      expect.objectContaining({ serviceUserId: '' }),
      true,
    );
  });

  it('searches for the family’s service user without an All option', async () => {
    const { picker } = await editor('Family / Advocates');
    await picker.focus();
    expect(await picker.getOptions({ text: 'All service users' })).toHaveLength(0);
    await picker.enterText('otieno');
    await picker.selectOption({ text: 'Amina Otieno' });
    expect(await picker.getValue()).toBe('Amina Otieno');
  });
});
