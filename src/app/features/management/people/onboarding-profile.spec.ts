import { TestBed } from '@angular/core/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatSelectHarness } from '@angular/material/select/testing';
import { MatTooltipHarness } from '@angular/material/tooltip/testing';
import { signal } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { StaffProfile } from './staff-profile';
import { HrService } from './hr.service';
import { PayrollService } from '../payroll/payroll.service';
import { AuthService } from '../../../core/auth/auth.service';
import { CompanyAccessService } from '../../../core/access/company-access.service';
import { AcademyService } from '../learning/academy/academy.service';
import { newStaff } from './hr.models';
import type { StaffOnboarding } from './onboarding.generated';

function profile(): StaffOnboarding {
  const person = newStaff();
  Object.assign(person, {
    id: 'staff-1',
    name: 'Alex Starter',
    email: 'alex@example.org',
    stage: 'Hired',
    role: 'Care Worker',
    location: 'North',
    start: '2026-11-10',
  });
  Object.assign(person.hr!.personal, { firstName: 'Alex', surname: 'Starter' });
  return {
    company_id: 'north',
    version: 1,
    etag: '"v1"',
    person,
    readiness: {
      ready: false,
      missing: ['DBS check'],
      completed: 2,
      total: 3,
      next_task: 'DBS check',
      next_section: 'compliance',
      tasks: [],
    },
    courses: [],
    local_date: '2026-11-10',
    capabilities: { edit: true, approve: true, personal: true },
  };
}
function setupProfile(response = profile()) {
  const company = signal('north'),
    request = vi.fn(),
    localSave = vi.fn();
  request.mockResolvedValue(response);
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        ['overview', 'personal', 'employment', 'training', 'compliance', 'documents', 'induction', 'tasks'].map((section) => ({
          path: `manage/people/staff/:id/${section}`,
          component: StaffProfile,
          data: { staffSection: section },
          canDeactivate: [(component: StaffProfile) => component.canLeave()],
        })),
      ),
      {
        provide: AuthService,
        useValue: {
          profile: () => ({ id: 'user-1' }),
          currentUser: () => ({ name: 'Reviewer' }),
          api: request,
        },
      },
      {
        provide: CompanyAccessService,
        useValue: {
          companyId: company,
          context: () => ({ revision: 1 }),
          can: () => true,
          canPath: () => true,
        },
      },
      { provide: PayrollService, useValue: { can: () => false } },
      {
        provide: AcademyService,
        useValue: { store: { companyId: company }, assignmentApi: { available: () => false } },
      },
      {
        provide: HrService,
        useValue: {
          can: () => true,
          canPay: () => false,
          store: { companyId: company, company: () => ({ name: 'North' }) },
          savePerson: localSave,
        },
      },
    ],
  });
  return { request, localSave };
}

describe('Existing onboarding profile editor', () => {
  it('shows the current References status separately from the recorded approval', async () => {
    const saved = profile();
    const person = saved.person as ReturnType<typeof newStaff>;
    const references = person.hr!.checks.find((check) => check.title === 'References')!;
    Object.assign(references, { status: 'Verified', effectiveState: 'Needs evidence' });
    setupProfile(saved);
    const harness = await RouterTestingHarness.create(
      `/manage/people/staff/staff-1/compliance?editCheck=${references.id}`,
    );
    await harness.fixture.whenStable();
    harness.detectChanges();
    const editor = harness.routeNativeElement!.querySelector('[role="dialog"]')!;
    expect(editor.querySelector('.hr-badge')?.textContent).toContain('Current status · Needs evidence');
    expect(editor.querySelector('[aria-label="Recorded status"]')?.textContent).toContain('Verified');
    expect(editor.textContent).toContain('This check needs current evidence');
  });

  it('previews the latest linked PDF only on checks with uploaded evidence', async () => {
    const saved = profile();
    const person = saved.person as ReturnType<typeof newStaff>;
    const check = person.hr!.checks.find((row) => row.title === 'Right to work')!;
    check.documentId = 'older-proof';
    check.previewPdf = { id: 'replacement-proof', name: 'Current proof.pdf' };
    const { request } = setupProfile(saved);
    request.mockImplementation(async (path) =>
      path.endsWith('/download')
        ? new Blob(['%PDF-1.4'], { type: 'application/pdf' })
        : structuredClone(saved),
    );
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:current-proof');
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    try {
      const harness = await RouterTestingHarness.create('/manage/people/staff/staff-1/compliance');
      await harness.fixture.whenStable();
      harness.detectChanges();
      const buttons = harness.routeNativeElement!.querySelectorAll<HTMLButtonElement>(
        'button[aria-label^="Preview PDF"]',
      );
      expect(buttons).toHaveLength(1);
      expect(buttons[0].getAttribute('aria-label')).toBe('Preview PDF for Right to work');
      buttons[0].click();
      await vi.waitFor(() => {
        harness.detectChanges();
        const dialog = document.querySelector('mat-dialog-container');
        expect(dialog?.querySelector('iframe')?.title).toBe('Current proof.pdf');
      });
      expect(request).toHaveBeenCalledWith(
        '/companies/north/staff/staff-1/workforce-compliance/files/replacement-proof/download',
        undefined,
        undefined,
        undefined,
        'blob',
      );
      document.querySelector<HTMLButtonElement>('mat-dialog-container [mat-dialog-close]')!.click();
      await vi.waitFor(() => expect(revokeUrl).toHaveBeenCalledWith('blob:current-proof'));
    } finally {
      createUrl.mockRestore();
      revokeUrl.mockRestore();
    }
  });

  it('opens only the selected compliance check and saves only changes to that row', async () => {
    const saved = profile();
    const person = saved.person as ReturnType<typeof newStaff>;
    const target = person.hr!.checks.find((check) => check.title === 'Right to work')!;
    const { request } = setupProfile(saved);
    const harness = await RouterTestingHarness.create('/manage/people/staff/staff-1/compliance');
    await harness.fixture.whenStable();
    harness.detectChanges();
    const page = harness.routeNativeElement!;
    page.querySelector<HTMLButtonElement>('[aria-label="Edit Right to work"]')!.click();
    harness.detectChanges();
    const popup = page.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(popup.querySelector('#hr-check-edit-title')?.textContent).toContain('Edit Right to work');
    expect(popup.querySelectorAll('.hr-check-editor .hr-panel')).toHaveLength(1);
    expect(popup.textContent).not.toContain('DBS check');
    const notes = Array.from(popup.querySelectorAll('label'))
      .find((label) => label.textContent?.includes('Review notes'))!
      .querySelector('input')!;
    await harness.fixture.whenStable();
    notes.value = 'Reviewed the evidence details';
    notes.dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
    Array.from(popup.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.trim() === 'Save check')!
      .click();
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(page.querySelector('[role="dialog"]')).toBeNull();
    });
    expect(request).toHaveBeenCalledWith(
      '/companies/north/staff/staff-1/workforce-compliance/checks',
      { checks: [expect.objectContaining({ id: target.id, note: 'Reviewed the evidence details' })] },
      'PATCH',
      { 'If-Match': '"v1"' },
    );
    await harness.navigateByUrl('/manage/people/staff/staff-1/overview');
    const dbs = person.hr!.checks.find((check) => check.title === 'DBS check')!;
    await harness.navigateByUrl(`/manage/people/staff/staff-1/compliance?editCheck=${dbs.id}`);
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(harness.routeNativeElement!.querySelector('[role="dialog"]')?.textContent).toContain(
        'Edit DBS check',
      );
    });
  });

  it('opens Right to Work evidence and saves the linked check after upload and review', async () => {
    const saved = profile();
    const person = saved.person as ReturnType<typeof newStaff>;
    const check = person.hr!.checks.find((row) => row.title === 'Right to work')!;
    const document = {
      id: 'proof-1',
      name: 'Proof.pdf',
      type: 'application/pdf',
      category: 'Right to work evidence',
      content: '',
      scanState: 'clean',
      status: 'Verified' as const,
    };
    const { request } = setupProfile(saved);
    request.mockImplementation(async (path, body, method) => {
      if (method === 'PATCH' && path.endsWith('/checks')) {
        const [update] = body.checks;
        Object.assign(check, update, { effectiveState: update.status });
        saved.etag = update.status === 'Verified' ? '"v4"' : '"v3"';
      }
      return structuredClone(saved);
    });
    const harness = await RouterTestingHarness.create('/manage/people/staff/staff-1/compliance');
    await harness.fixture.whenStable();
    harness.detectChanges();
    const page = harness.routeNativeElement!;
    const row = page.querySelector(`[id="check-${check.id}"]`)!;
    row.querySelector('a')!.click();
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(page.querySelector('#staff-check-evidence-title')?.textContent).toContain(
        'Right to work evidence',
      );
    });
    const api = (harness.routeDebugElement!.componentInstance as StaffProfile)['staffApi'];
    const upload = vi.spyOn(api, 'upload').mockImplementation(async () => {
      person.documents = [document];
      saved.etag = '"v2"';
      api.value.set(structuredClone(saved));
      return document;
    });
    const uploadInput = page.querySelector<HTMLInputElement>('input[type="file"]')!;
    const pdf = new File(['%PDF-1.4'], 'Proof.pdf', { type: 'application/pdf' });
    Object.defineProperty(uploadInput, 'files', { value: [pdf] });
    uploadInput.dispatchEvent(new Event('change'));
    const endpoint = '/companies/north/staff/staff-1/workforce-compliance/checks';
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(row.querySelector('.hr-badge')?.textContent?.trim()).toBe('Recorded');
    });
    expect(upload).toHaveBeenCalledWith(pdf, 'Right to work evidence');
    expect(request).toHaveBeenCalledWith(
      endpoint,
      { checks: [expect.objectContaining({ id: check.id, documentId: 'proof-1', status: 'Recorded' })] },
      'PATCH',
      { 'If-Match': '"v2"' },
    );
    Array.from(page.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.trim() === 'Verify check')!
      .click();
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(row.querySelector('.hr-badge')?.textContent?.trim()).toBe('Verified');
    });
    expect(request).toHaveBeenCalledWith(
      endpoint,
      { checks: [expect.objectContaining({ id: check.id, documentId: 'proof-1', status: 'Verified', completed: saved.local_date })] },
      'PATCH',
      { 'If-Match': '"v3"' },
    );
  });

  it('opens, saves and switches the selected employee’s tasks within the HR profile', async () => {
    const { request } = setupProfile();
    request.mockImplementation(async (path: string, body?: { title: string }) => {
      const id = path.includes('/staff-2/') ? 'staff-2' : 'staff-1';
      const task = {
        id: 'task-' + id,
        title: id === 'staff-1' ? 'Alex follow-up' : 'Riley follow-up',
        due: '2026-12-20',
        status: 'Open',
        priority: 'High',
        assignedBy: 'HR reviewer',
        etag: '"v1"',
      };
      if (body) return { ...task, title: body.title };
      if (path.includes('/tasks?'))
        return {
          company_id: 'north',
          staff_id: id,
          next: null,
          linked: true,
          can_create: true,
          can_edit: true,
          results: [task],
        };
      const saved = profile();
      Object.assign(saved.person, { id, name: id === 'staff-1' ? 'Alex Starter' : 'Riley Brown' });
      return saved;
    });
    const harness = await RouterTestingHarness.create('/manage/people/staff/staff-1/overview');
    await harness.fixture.whenStable();
    harness.detectChanges();
    const page = () => harness.routeNativeElement!;
    const taskLink = Array.from(page().querySelectorAll<HTMLAnchorElement>('.hr-tabs a')).find(
      (link) => link.textContent?.trim() === 'Tasks & Actions',
    )!;
    expect(taskLink.getAttribute('href')).toBe('/manage/people/staff/staff-1/tasks');
    taskLink.click();
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(page().textContent).toContain('Tasks assigned to Alex Starter');
    });
    page().querySelector<HTMLButtonElement>('[aria-label="Open task Alex follow-up"]')!.click();
    harness.detectChanges();
    await harness.fixture.whenStable();
    const title = page().querySelector<HTMLInputElement>('input[name="title"]')!;
    title.value = 'Updated follow-up';
    title.dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
    page().querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await vi.waitFor(() => {
      expect(request).toHaveBeenCalledWith(
        '/companies/north/staff/staff-1/tasks/task-staff-1',
        expect.objectContaining({ title: 'Updated follow-up' }),
        'PATCH',
        { 'If-Match': '"v1"' },
      );
      harness.detectChanges();
      expect(page().textContent).toContain('Task updated.');
    });
    await harness.navigateByUrl('/manage/people/staff/staff-2/tasks?staff=ignored@example.test');
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(page().textContent).toContain('Tasks assigned to Riley Brown');
      expect(page().textContent).toContain('Riley follow-up');
      expect(page().textContent).not.toContain('Alex follow-up');
    });
    expect(request.mock.calls.some(([path]) => path.includes('/staff-portal/tasks'))).toBe(false);
  });

  it('renders the staff photo using the Compliance tab’s attachment endpoint', async () => {
    const saved = profile();
    (saved.person as ReturnType<typeof newStaff>).hr!.personal.photoFileId = 'portrait';
    const { request } = setupProfile(saved);
    request.mockImplementation(async (path) =>
      path.endsWith('/download')
        ? new Blob(['portrait'], { type: 'image/png' })
        : structuredClone(saved),
    );
    const photoUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:staff-portrait');

    try {
      const harness = await RouterTestingHarness.create('/manage/people/staff/staff-1/compliance');
      await harness.fixture.whenStable();
      harness.detectChanges();
      expect(request).toHaveBeenCalledWith(
        '/companies/north/staff/staff-1/workforce-compliance/files/portrait/download',
        undefined,
        undefined,
        undefined,
        'blob',
      );
      const photo = harness.routeNativeElement!.querySelector('.hr-profile-photo img');
      expect(photo?.getAttribute('src')).toBe('blob:staff-portrait');
      expect(photo?.getAttribute('alt')).toBe('Alex Starter');
    } finally {
      photoUrl.mockRestore();
    }
  });

  it('keeps the skeleton visible without flashing an unavailable staff record', async () => {
    const { request } = setupProfile();
    let finish!: (value: StaffOnboarding) => void;
    request.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const harness = await RouterTestingHarness.create('/manage/people/staff/staff-1/overview');
    const page = harness.routeNativeElement!;
    expect(page.querySelector('cv-page-loading')).not.toBeNull();
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(page.textContent).not.toContain('Staff record unavailable');
    finish(profile());
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(page.querySelector('cv-page-loading')).toBeNull();
    expect(page.querySelector('h1')?.textContent?.trim()).toBe('Staff Profile');
  });

  it('shows the onboarding stage, progress and the saved next task at the top', async () => {
    setupProfile();
    const harness = await RouterTestingHarness.create('/manage/people/staff/staff-1/overview');
    await harness.fixture.whenStable();
    harness.detectChanges();
    const banner = harness.routeNativeElement!.querySelector('cv-staff-status-banner')!;
    expect(banner.textContent).toContain('Alex Starter · Onboarding');
    expect(banner.textContent).toContain('2 of 3 tasks complete');
    expect(banner.textContent).toContain('DBS check');
    expect(banner.querySelector('a')?.getAttribute('href')).toBe(
      '/manage/people/staff/staff-1/compliance?evidenceFor=dbs-check',
    );
  });

  it('routes a legacy right-to-work next step to its compliance evidence', async () => {
    const saved = profile();
    saved.readiness.next_task = 'Right-to-work check';
    saved.readiness.next_section = 'training';
    saved.readiness.tasks = [{ title: 'Right-to-work check', section: 'training', done: false }];
    setupProfile(saved);
    const harness = await RouterTestingHarness.create('/manage/people/staff/staff-1/overview');
    await harness.fixture.whenStable();
    harness.detectChanges();
    const links = harness.routeNativeElement!.querySelectorAll(
      'cv-staff-status-banner a, [aria-labelledby="staff-onboarding-checklist"] a',
    );
    expect(links).toHaveLength(2);
    for (const link of links)
      expect(link.getAttribute('href')).toBe('/manage/people/staff/staff-1/compliance?evidenceFor=right-to-work');
  });

  it('places the checklist under Quick Actions and unlocks a dependent task when its prerequisite is complete', async () => {
    const saved = profile();
    const person = saved.person as ReturnType<typeof newStaff>;
    person.hr!.induction = [
      { id: 'scheduled', title: 'Induction scheduled', complete: false },
      { id: 'first-day', title: 'First-day checklist', complete: false },
    ];
    saved.readiness.tasks = [
      { title: 'Personal details', section: 'personal', done: true },
      { id: 'first-day', title: 'First-day checklist', section: 'induction', done: false, depends_on: 'scheduled' },
      { id: 'scheduled', title: 'Induction scheduled', section: 'induction', done: false },
    ];
    const { request } = setupProfile(saved);
    const overview = '/manage/people/staff/staff-1/overview';
    const harness = await RouterTestingHarness.create(overview);
    await harness.fixture.whenStable();
    harness.detectChanges();

    const checklist = harness.routeNativeElement!.querySelector('[aria-labelledby="staff-onboarding-checklist"]')!;
    expect(checklist.previousElementSibling?.textContent).toContain('Quick Actions');
    expect(checklist.nextElementSibling).toBeNull();
    expect(checklist.querySelector('.hr-checklist-completed')?.textContent).toContain('check_circle');
    const blocked = checklist.querySelector<HTMLButtonElement>('.hr-checklist-dependents button')!;
    expect(blocked.closest('ul')?.previousElementSibling?.textContent).toContain('Induction scheduled');
    expect(blocked.getAttribute('aria-disabled')).toBe('true');
    blocked.click();
    const loader = TestbedHarnessEnvironment.loader(harness.fixture);
    const tooltip = await loader.getHarness(MatTooltipHarness);
    expect(await tooltip.getTooltipText()).toContain('Induction scheduled');
    expect(TestBed.inject(Router).url).toBe(overview);

    const updated = structuredClone(saved);
    updated.readiness.tasks.find((task) => task.id === 'scheduled')!.done = true;
    (updated.person as typeof person).hr!.induction[0].complete = true;
    request.mockResolvedValue(updated);
    await (harness.routeDebugElement!.componentInstance as StaffProfile)['staffApi'].load('staff-1', true);
    harness.detectChanges();
    const unlocked = checklist.querySelector('.hr-checklist-dependents a')!;
    expect(unlocked.getAttribute('href')).toBe('/manage/people/staff/staff-1/induction#induction-first-day');
  });

  it('opens the matching check with the uploaded document selected', async () => {
    const saved = profile();
    const person = saved.person as ReturnType<typeof newStaff>;
    person.hr!.induction = [
      { id: 'eligibility', title: 'Right-to-work check', checkId: 'right-to-work', complete: false },
    ];
    saved.readiness.tasks = [{ title: 'Right to work', section: 'compliance', done: false }];
    person.documents = [{
      id: 'proof', name: 'Proof.pdf', type: 'application/pdf', content: '',
      category: 'Right to work evidence', scanState: 'clean',
    }];
    setupProfile(saved);
    const harness = await RouterTestingHarness.create('/manage/people/staff/staff-1/overview');
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(harness.routeNativeElement!.querySelector('[aria-labelledby="staff-onboarding-checklist"]')?.textContent)
      .toContain('Evidence available · Review required');
    await harness.navigateByUrl('/manage/people/staff/staff-1/induction');
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(harness.routeNativeElement!.querySelector('#induction-eligibility')?.textContent)
      .toContain('Evidence available · Review required');
    await harness.navigateByUrl('/manage/people/staff/staff-1/documents');
    await harness.fixture.whenStable();
    harness.detectChanges();
    const link = harness.routeNativeElement!.querySelector<HTMLAnchorElement>('a[href*="evidenceId=proof"]')!;
    expect(link.textContent).toContain('Open Right to work check');
    await harness.navigateByUrl(link.getAttribute('href')!);
    await harness.fixture.whenStable();
    const loader = TestbedHarnessEnvironment.loader(harness.fixture);
    const evidence = await loader.getHarness(MatSelectHarness.with({ selector: '[aria-label="Existing evidence"]' }));
    expect(await evidence.getValueText()).toBe('Proof.pdf');
  });

  it('opens an outstanding induction task and saves it without a training payload', async () => {
    const saved = profile();
    const person = saved.person as ReturnType<typeof newStaff>;
    person.hr!.induction = [{ id: 'welcome', title: 'Manager welcome', complete: false }];
    saved.readiness.next_task = 'Manager welcome';
    saved.readiness.next_section = 'induction';
    const { request } = setupProfile(saved);
    const harness = await RouterTestingHarness.create('/manage/people/staff/staff-1/overview');
    await harness.fixture.whenStable();
    harness.detectChanges();
    const link = harness.routeNativeElement!.querySelector('cv-staff-status-banner a')!;
    expect(link.getAttribute('href')).toBe('/manage/people/staff/staff-1/induction#induction-welcome');
    await harness.navigateByUrl(link.getAttribute('href')!);
    await harness.fixture.whenStable();
    const updated = structuredClone(saved);
    (updated.person as typeof person).hr!.induction[0].complete = true;
    request.mockResolvedValueOnce(updated);
    harness.detectChanges();
    const row = harness.routeNativeElement!.querySelector('#induction-welcome')!;
    row.querySelector('button')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(request).toHaveBeenCalledWith(
      '/companies/north/staff/staff-1/induction',
      { induction: [{ id: 'welcome', complete: true }] },
      'PATCH',
      { 'If-Match': '"v1"' },
    );
    expect(row.textContent).toContain('Completed');
  });

  it('links a ready starter to their activation checklist', async () => {
    const saved = profile();
    saved.readiness = {
      ...saved.readiness,
      ready: true,
      missing: [],
      completed: 3,
      next_task: null,
    };
    setupProfile(saved);
    const harness = await RouterTestingHarness.create('/manage/people/staff/staff-1/overview');
    await harness.fixture.whenStable();
    harness.detectChanges();
    const banner = harness.routeNativeElement!.querySelector('cv-staff-status-banner')!;
    expect(banner.textContent).toContain('All onboarding requirements are complete');
    expect(banner.querySelector('a')?.getAttribute('href')).toContain(
      '/manage/people/onboarding?lane=ready',
    );
  });

  it.each(['Inactive', 'Left', 'Active'] as const)(
    'uses the saved %s employment status',
    async (status) => {
      const saved = profile();
      (saved.person as ReturnType<typeof newStaff>).hr!.status = status;
      setupProfile(saved);
      const harness = await RouterTestingHarness.create('/manage/people/staff/staff-1/overview');
      await harness.fixture.whenStable();
      harness.detectChanges();
      const banner = harness.routeNativeElement!.querySelector('cv-staff-status-banner');
      if (status === 'Active') {
        expect(banner).toBeNull();
      } else {
        expect(banner?.textContent).toContain('Alex Starter · ' + status);
        expect(banner?.querySelector('a')?.getAttribute('href')).toBe(
          '/manage/people/staff/staff-1/employment#staff-employment-summary',
        );
      }
    },
  );

  it('loads staff from the backend and saves the existing personal form without a browser workspace save', async () => {
    const { request, localSave } = setupProfile();
    const harness = await RouterTestingHarness.create(
      '/manage/people/staff/staff-1/personal?edit=true',
    );
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(harness.routeNativeElement!.textContent).toContain('Alex Starter');
    const firstName = [...harness.routeNativeElement!.querySelectorAll('label')]
      .find((label) => label.textContent?.includes('First name'))!
      .querySelector('input')!;
    firstName.value = 'Updated';
    firstName.dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
    const button = [...harness.routeNativeElement!.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Save Changes',
    )!;
    button.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    const save = request.mock.calls.find((call) => call[0].endsWith('/personal'))!;
    expect(save[2]).toBe('PATCH');
    expect(save[3]).toEqual({ 'If-Match': '"v1"' });
    expect(save[1].firstName).toBe('Updated');
    expect(save[1]).not.toHaveProperty('reviewer');
    expect(localSave).not.toHaveBeenCalled();
    expect(harness.routeNativeElement!.textContent).toContain('Staff details saved securely.');
  });

  it('shows the same saved employment terms in Overview, Employment Summary and the edit form', async () => {
    let saved = profile();
    const savedTerms = () => (saved.person as ReturnType<typeof newStaff>).hr!.employment;
    Object.assign(savedTerms(), {
      type: 'Full-time',
      workingPattern: 'Full time',
      contractType: '',
    });
    const { request } = setupProfile(saved);
    const staffPath = '/manage/people/staff/staff-1';
    const apiPath = '/companies/north/staff/staff-1';
    request.mockImplementation(async (path, body, method) => {
      if (path === apiPath + '/workforce-compliance/employment' && method === 'PATCH') {
        Object.assign(savedTerms(), {
          workingPattern: body.workingPattern,
          contractType: body.contractType,
        });
        saved = { ...saved, version: 2, etag: '"v2"' };
      }
      return structuredClone(saved);
    });
    const harness = await RouterTestingHarness.create(staffPath + '/overview');
    const settle = async () => {
      await harness.fixture.whenStable();
      harness.detectChanges();
    };
    const reopen = async (section: string) => {
      await harness.navigateByUrl(`${staffPath}/${section}`);
      await settle();
    };
    const display = (heading: string) => {
      const panel = [...harness.routeNativeElement!.querySelectorAll('section.hr-panel')].find(
        (section) =>
          section.querySelector('h2')?.textContent?.replace(/\s+/g, ' ').includes(heading),
      )!;
      return ['Working pattern', 'Contract type'].map((term) =>
        [...panel.querySelectorAll('dt')]
          .find((label) => label.textContent?.trim() === term)
          ?.nextElementSibling?.textContent?.trim(),
      );
    };
    const loader = TestbedHarnessEnvironment.loader(harness.fixture);
    const select = (label: string) =>
      loader.getHarness(MatSelectHarness.with({ selector: `[aria-label="${label}"]` }));

    await settle();
    expect(display('Employment Details')).toEqual(['Full time', 'Not specified']);
    await reopen('employment?edit=true');
    let pattern = await select('Working pattern');
    let contract = await select('Contract type');
    expect(await pattern.getValueText()).toBe('Full time');
    await pattern.clickOptions({ text: 'Part time' });
    await contract.clickOptions({ text: 'Fixed term' });
    const save = [...harness.routeNativeElement!.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Save Changes',
    )!;
    save.click();
    await settle();
    expect(request).toHaveBeenCalledWith(
      apiPath + '/workforce-compliance/employment',
      expect.objectContaining({ workingPattern: 'Part time', contractType: 'Fixed term' }),
      'PATCH',
      { 'If-Match': '"v1"' },
    );

    await reopen('overview');
    const savedDisplay = display('Employment Details');
    expect(savedDisplay).toEqual(['Part time', 'Fixed term']);
    await reopen('employment');
    expect(display('Employment Summary')).toEqual(savedDisplay);
    await reopen('overview');
    await reopen('employment?edit=true');
    pattern = await select('Working pattern');
    contract = await select('Contract type');
    expect([await pattern.getValueText(), await contract.getValueText()]).toEqual(savedDisplay);
  });

  it('renders the saved recruitment history when opening Employment & Recruitment', async () => {
    const saved = profile();
    (saved.person as ReturnType<typeof newStaff>).location = 'Aderwich Test Branch';
    const notes = 'Passed after a practical assessment.';
    Object.assign((saved.person as ReturnType<typeof newStaff>).hr!.employment, {
      recruitment: {
        applicationDate: '2026-11-01',
        interviewDate: '2026-11-04',
        offerDate: '2026-11-06',
        interviewNotes: notes,
      },
    });
    const { request } = setupProfile(saved);
    const harness = await RouterTestingHarness.create('/manage/people/staff/staff-1/employment');
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(request).toHaveBeenCalledWith(
      '/companies/north/staff/staff-1/workforce-compliance/profile',
    );
    const root = harness.routeNativeElement!;
    const milestones = [...root.querySelectorAll('dt')]
      .filter((label) =>
        ['Application date', 'Interview date', 'Offer date'].includes(label.textContent!.trim()),
      )
      .map((label) => label.nextElementSibling?.textContent?.trim());
    expect(milestones).toEqual(['2026-11-01', '2026-11-04', '2026-11-06']);
    const branch = [...root.querySelectorAll('dt')].find(
      (label) => label.textContent?.trim() === 'Base branch',
    );
    expect(branch?.nextElementSibling?.textContent?.trim()).toBe('Aderwich Test Branch');
    expect(root.textContent).toContain(notes);
  });

  it.each([
    { complete: false, status: 'In progress', taskStatus: 'Outstanding' },
    { complete: true, status: 'Completed', taskStatus: 'Completed' },
  ])('shows $status in Employment when the saved induction tasks agree', async (state) => {
    const saved = profile();
    (saved.person as ReturnType<typeof newStaff>).hr!.induction = [
      { id: 'offer', title: 'Offer accepted', complete: true, completedByOffer: true },
      { id: 'scheduled', title: 'Induction scheduled', complete: state.complete },
      { id: 'welcome', title: 'Manager welcome', complete: state.complete },
      { id: 'first-day', title: 'First-day checklist', complete: state.complete },
    ];
    const { request } = setupProfile(saved);
    const harness = await RouterTestingHarness.create('/manage/people/staff/staff-1/employment');
    await harness.fixture.whenStable();
    harness.detectChanges();
    const label = [...harness.routeNativeElement!.querySelectorAll('dt')].find(
      (term) => term.textContent?.trim() === 'Induction status',
    );
    expect(label?.nextElementSibling?.textContent?.trim()).toBe(state.status);

    await harness.navigateByUrl('/manage/people/staff/staff-1/induction');
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(request).toHaveBeenCalledWith(
      '/companies/north/staff/staff-1/workforce-compliance/profile',
    );
    expect(request).toHaveBeenCalledWith('/companies/north/staff/staff-1/profile');
    const rows = [...harness.routeNativeElement!.querySelectorAll('.hr-row')];
    const badge = (title: string) =>
      rows
        .find((row) => row.firstElementChild?.textContent?.trim() === title)
        ?.querySelector('.hr-badge')
        ?.textContent?.trim();
    expect(badge('Offer accepted')).toBe('Recorded in Recruitment');
    for (const title of ['Induction scheduled', 'Manager welcome', 'First-day checklist'])
      expect(badge(title)).toBe(state.taskStatus);
  });

  it('shows an empty checklist as not recorded', async () => {
    const saved = profile();
    (saved.person as ReturnType<typeof newStaff>).hr!.induction = [];
    setupProfile(saved);
    const harness = await RouterTestingHarness.create('/manage/people/staff/staff-1/employment');
    await harness.fixture.whenStable();
    harness.detectChanges();
    const label = [...harness.routeNativeElement!.querySelectorAll('dt')].find(
      (term) => term.textContent?.trim() === 'Induction status',
    );
    expect(label?.nextElementSibling?.textContent?.trim()).toBe('Not recorded');
    expect(harness.routeNativeElement!.textContent).toContain('No induction tasks recorded.');
  });
});
