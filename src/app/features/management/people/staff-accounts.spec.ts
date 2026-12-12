import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { StaffAccounts } from './staff-accounts';
import { StaffAccountsApi } from './staff-accounts-api.service';
import { describe, it, expect, vi } from 'vitest';

describe('Staff account management page', () => {
  function setupAccount(status = 'active', accountActive = true) {
    const api = {
      canRead: signal(true),
      canManage: signal(true),
      scope: signal('north'),
      access: { can: () => true },
      page: signal({
        count: 1,
        results: [
          {
            id: 'one',
            name: 'John Smith',
            email: 'jsmith@careverity.com',
            user_id: 42,
            employee_id: 'john',
            company_id: 'north',
            status,
            mfa_override: 'not-required',
            mfa_required: false,
            mfa_enrolled: false,
            active_sessions: 0,
            must_change_password: true,
            account_active: accountActive,
          },
        ],
      }),
      loading: signal(false),
      saving: signal(false),
      notice: signal(''),
      error: signal(''),
      load: vi.fn(),
      isSelf: () => false,
      save: vi.fn().mockResolvedValue(true),
    };
    TestBed.configureTestingModule({ imports: [StaffAccounts], providers: [provideRouter([])] });
    TestBed.overrideComponent(StaffAccounts, {
      set: { providers: [{ provide: StaffAccountsApi, useValue: api }] },
    });
    const fixture = TestBed.createComponent(StaffAccounts);
    fixture.detectChanges();
    return { fixture, api };
  }

  it('shows a real security confirmation form and requires a reason', async () => {
    const { fixture, api } = setupAccount();
    const reset = fixture.nativeElement.querySelector(
      '[aria-label="Reset password for John Smith"]',
    ) as HTMLButtonElement;
    expect(reset).not.toBeNull();
    reset.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const dialog = document.querySelector('mat-dialog-container')!;
    expect(dialog.textContent).toContain('They must choose a new password');
    const submit = dialog.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    const reason = dialog.querySelector('textarea') as HTMLTextAreaElement;
    reason.value = 'Verified support request';
    reason.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    fixture.detectChanges();
    await TestBed.tick();
    expect(submit.disabled).toBe(false);
    submit.click();
    await fixture.whenStable();
    expect(api.save).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'one' }),
      'reset-password',
      'Verified support request',
      'not-required',
      '',
    );
  });

  it.each([
    ['suspended', true, 'suspended', 'Reactivate sign-in'],
    ['invited', true, 'invited', 'View staff profile'],
    ['active', false, 'disabled', 'View staff profile'],
  ] as const)(
    'shows the selected account’s sign-in status and next step',
    async (status, active, stage, action) => {
      const { fixture } = setupAccount(status, active);
      const page: HTMLElement = fixture.nativeElement;
      expect(page.querySelector('cv-staff-status-banner')).toBeNull();
      page
        .querySelector<HTMLButtonElement>('[aria-label="Review sign-in status for John Smith"]')!
        .click();
      fixture.detectChanges();
      const banner = page.querySelector('cv-staff-status-banner')!;
      expect(banner.textContent).toContain('John Smith · Sign-in ' + stage);
      expect(banner.querySelector('button, a')?.textContent).toContain(action);
      if (stage === 'suspended') {
        banner.querySelector('button')!.click();
        await fixture.whenStable();
        expect(document.querySelector('mat-dialog-container h2')?.textContent).toContain(
          'Reactivate account',
        );
      }
    },
  );
});
