import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatSelectModule } from '@angular/material/select';
import { CvSelect } from '../../../../shared/ui/select';
import { ManagementRole } from '../../shared/role-pill';
import { CHECKS, ONBOARDING_STEPS, ManagementStore, Person } from '../../shared/management.store';
@Component({
  selector: 'cv-workforce-directory',
  imports: [FormsModule, RouterLink, MatSelectModule, CvSelect, ManagementRole],
  templateUrl: './workforce-directory.html',
  styleUrl: './workforce-directory.css',
})
export class WorkforceDirectory {
  readonly mode = input.required<string>();
  protected readonly store = inject(ManagementStore);
  protected readonly search = signal('');
  protected readonly filter = signal('All staff');
  protected readonly checks = CHECKS;
  protected readonly checklist = ONBOARDING_STEPS;
  protected readonly filtered = computed(() =>
    this.store
      .staff()
      .filter(
        (p) =>
          `${p.name} ${p.role} ${p.location}`.toLowerCase().includes(this.search().toLowerCase()) &&
          (this.filter() !== 'Needs attention' || p.checks.some((c) => !c)),
      ),
  );
  protected completed(p: Person): number {
    return this.checklist.filter(({ index }) => p.onboarding[index]).length;
  }
  protected percent(p: Person): number {
    return Math.round((this.completed(p) / this.checklist.length) * 100);
  }
  protected nextStep(p: Person): string | undefined {
    return this.checklist.find(({ index }) => !p.onboarding[index])?.title;
  }
  protected readonly expiryAlerts = computed(() =>
    this.store.staff().flatMap((p) => {
      const entries = Object.entries(p.checkExpiry ?? {}).filter(
        ([check]) => p.checks[CHECKS.indexOf(check)],
      );
      if (p.visaExpiry) entries.push(['Visa', p.visaExpiry]);
      return entries
        .filter(([, date]) => date && new Date(date).getTime() < Date.now() + 60 * 86400000)
        .map(([check, date]) => ({
          person: p,
          check,
          date,
          overdue: new Date(date).getTime() < Date.now(),
        }));
    }),
  );
  protected readonly expiryGroups = computed(() => {
    const groups = new Map<
      string,
      {
        person: Person;
        alerts: { check: string; date: string; overdue: boolean }[];
      }
    >();
    for (const alert of this.expiryAlerts()) {
      let group = groups.get(alert.person.id);
      if (!group) {
        group = { person: alert.person, alerts: [] };
        groups.set(alert.person.id, group);
      }
      group.alerts.push({ check: alert.check, date: alert.date, overdue: alert.overdue });
    }
    return [...groups.values()];
  });
  protected ready(p: Person): number {
    return p.checks.filter(Boolean).length;
  }
}
