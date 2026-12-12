import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatSelectHarness } from '@angular/material/select/testing';
import { AcademyManage } from './academy-manage';
import { AcademyRulesAssignments } from './academy-rules-assignments';
import { AcademyService } from './academy.service';

describe('Academy assignment eligibility', () => {
  const course = { id: 'course', title: 'Safeguarding', lessons: [], passMark: 80 };
  const workers = [
    { id: 'one', name: 'Jane Smith', status: 'Active' },
    { id: 'two', name: 'Riley Brown', status: 'Onboarding' },
    { id: 'three', name: 'Morgan Green', status: 'Inactive' },
    { id: 'four', name: 'Sam Jones', status: 'Left' },
  ].map((person) => ({ ...person, role: 'Care Worker', department: 'Care', location: 'North' }));
  const staff = signal(workers);

  beforeEach(() => {
    staff.set(workers);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'manage', component: AcademyManage },
          { path: 'rules/:courseId', component: AcademyRulesAssignments },
        ]),
        {
          provide: AcademyService,
          useValue: {
            store: { companyId: () => 'north' },
            api: { available: () => true, error: () => '', saving: () => false },
            assignmentApi: {
              staff,
              courses: () => [],
              canCreate: () => true,
              canEdit: () => true,
              error: () => '',
              saving: () => false,
            },
            course: () => course,
            editableCourses: () => [course],
            policyFor: () => ({ timeLimitMinutes: 0 }),
            assignmentTargets: () => [],
            state: () => ({ questions: [] }),
            assignments: () => [],
          },
        },
      ],
    });
  });

  it('shows each status in the register and selects only Active staff in bulk', async () => {
    const harness = await RouterTestingHarness.create('/manage');
    const page = harness.routeNativeElement!;
    const rows = Array.from(page.querySelectorAll('tbody tr'));
    const checkboxes = rows.map((row) => row.querySelector<HTMLInputElement>('input')!);
    workers.forEach((person, index) => {
      expect(rows[index].textContent).toContain(person.status);
      expect(checkboxes[index].disabled).toBe(person.status !== 'Active');
    });

    page.querySelector<HTMLInputElement>('thead input')!.click();
    harness.detectChanges();
    expect(checkboxes.map((checkbox) => checkbox.checked)).toEqual([true, false, false, false]);
    expect(page.textContent).toContain('1 staff selected');
  });

  it('leaves an onboarding worker unselected when opened from their staff profile', async () => {
    const harness = await RouterTestingHarness.create('/manage?person=two');
    const page = harness.routeNativeElement!;
    expect(page.querySelector('[role="dialog"]')).toBeNull();
    expect(page.textContent).toContain('Riley Brown · Onboarding');
    expect(page.textContent).toContain('0 staff selected');
  });

  it.each([
    ['Individual Worker', 'Assignment workers'],
    ['From HR Staff Profile', 'HR assignment worker'],
  ])(
    'shows disabled workers and enables them when they become Active in %s',
    async (method, label) => {
      const harness = await RouterTestingHarness.create('/rules/course');
      const page = harness.routeNativeElement!;
      page.querySelector<HTMLInputElement>(`input[aria-label="${method}"]`)!.click();
      harness.detectChanges();
      const loader = TestbedHarnessEnvironment.loader(harness.fixture);
      const select = await loader.getHarness(
        MatSelectHarness.with({ selector: `[aria-label="${label}"]` }),
      );
      await select.open();
      const options = await select.getOptions();
      for (const [index, option] of options.entries()) {
        expect(await option.getText()).toContain(workers[index].status);
        expect(await option.isDisabled()).toBe(workers[index].status !== 'Active');
      }
      expect(options).toHaveLength(workers.length);

      staff.update((people) =>
        people.map((person) => (person.id === 'two' ? { ...person, status: 'Active' } : person)),
      );
      const [updated] = await select.getOptions({ text: /Riley Brown.*Active/ });
      expect(await updated.isDisabled()).toBe(false);
      await updated.click();
      expect(await select.getValueText()).toContain('Riley Brown');
    },
  );
});
