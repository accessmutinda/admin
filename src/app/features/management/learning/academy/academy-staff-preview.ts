import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AcademyAssignmentsApi } from './academy-assignments-api.service';
import { AcademyDate } from './academy-date';
import { assignmentStatus, type AcademyAssignment } from './academy.models';

@Component({
  selector: 'cv-academy-staff-preview',
  imports: [AcademyDate, RouterLink],
  host: { class: 'module-page academy-page' },
  templateUrl: './academy-staff-preview.html',
  styleUrl: './academy.css',
})
export class AcademyStaffPreview {
  private readonly api = inject(AcademyAssignmentsApi);
  private readonly params = toSignal(inject(ActivatedRoute).paramMap, { requireSync: true });
  protected readonly error = this.api.error;
  protected readonly staff = computed(() =>
    this.api.staff().find((person) => person.id === this.params().get('personId')),
  );
  protected readonly assignments = computed(() => {
    const person = this.staff();
    return person
      ? this.api.assignments().filter((item) => item.personId === person.id && !item.archived)
      : [];
  });

  protected status(item: AcademyAssignment): string {
    return assignmentStatus(item, this.api.dueSoonDays() ?? 0);
  }
}
