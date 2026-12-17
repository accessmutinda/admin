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
  const assignments = signal<{ id: string; personId: string; courseId: string; due: string }[]>([]);

  beforeEach(() => {
    staff.set(workers);
    assignments.set([]);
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
            assignments,
            status: () => 'Not started',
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

  it('puts active staff on the first page while keeping directory order within each group', async () => {
    const unavailable = Array.from({ length: 8 }, (_, index) => ({
      ...workers[1],
      id: `waiting-${index}`,
      name: `Waiting ${index}`,
    }));
    staff.set([...unavailable, workers[0], { ...workers[0], id: 'zoe', name: 'Zoe King' }]);
    const harness = await RouterTestingHarness.create('/manage');
    const page = harness.routeNativeElement!;
    const names = () =>
      Array.from(page.querySelectorAll('tbody strong'), (cell) => cell.textContent);
    expect(names()).toEqual([
      'Jane Smith',
      'Zoe King',
      ...unavailable.slice(0, 6).map((person) => person.name),
    ]);

    Array.from(page.querySelectorAll('button'))
      .find((button) => button.textContent?.trim() === 'Next')!
      .click();
    harness.detectChanges();
    expect(names()).toEqual(['Waiting 6', 'Waiting 7']);
  });

  it('keeps active assignees above other workers when reversing a column sort', async () => {
    const people = [
      { ...workers[1], name: 'Ari Brown' },
      workers[0],
      workers[2],
      { ...workers[0], id: 'zoe', name: 'Zoe King' },
    ];
    staff.set(people);
    assignments.set(
      people.map(({ id }) => ({ id, personId: id, courseId: course.id, due: '2027-01-01' })),
    );
    const harness = await RouterTestingHarness.create('/rules/course');
    const table = harness.routeNativeElement!.querySelector('.assigned-table')!;
    const names = () =>
      Array.from(table.querySelectorAll('tbody strong'), (cell) => cell.textContent);
    expect(names()).toEqual(['Jane Smith', 'Zoe King', 'Ari Brown', 'Morgan Green']);

    table.querySelector<HTMLButtonElement>('th button')!.click();
    harness.detectChanges();
    expect(names()).toEqual(['Zoe King', 'Jane Smith', 'Morgan Green', 'Ari Brown']);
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
