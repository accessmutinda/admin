import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  Assignment,
  Audience,
  AUDIENCES,
  DELIVERY,
  demoDate,
  emptyAssignment,
  SCHEDULES,
  Survey,
  SurveyDemo,
} from './survey-demo';

@Component({
  selector: 'cv-survey-assignments',
  imports: [DatePipe, FormsModule, RouterLink],
  templateUrl: './survey-assignments.html',
})
export class SurveyAssignments {
  protected readonly demo = inject(SurveyDemo);
  protected readonly audiences = AUDIENCES;
  protected readonly scheduleTypes = SCHEDULES;
  protected readonly delivery = DELIVERY;
  private readonly route = inject(ActivatedRoute);
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  protected readonly audience = signal<Audience>('Staff');
  protected readonly search = signal('');
  protected readonly status = signal('');
  protected readonly draft = signal<Assignment | null>(null);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly today = demoDate();
  protected readonly surveyLocked = signal(false);
  protected readonly allRows = computed(() =>
    this.demo.assignments().filter((item) => item.audience === this.audience()),
  );
  protected readonly rows = computed(() =>
    this.allRows().filter(
      (item) =>
        this.title(item.surveyId).toLowerCase().includes(this.search().trim().toLowerCase()) &&
        (!this.status() || this.demo.assignmentStatus(item) === this.status()),
    ),
  );
  protected readonly surveys = computed(() =>
    this.demo.surveys().filter((item) => item.audience === this.audience()),
  );
  protected readonly scheduled = computed(
    () =>
      this.demo.assignments().filter((item) => this.demo.assignmentStatus(item) === 'Scheduled')
        .length,
  );
  protected readonly active = computed(
    () =>
      this.demo.assignments().filter((item) => this.demo.assignmentStatus(item) === 'Active')
        .length,
  );
  protected readonly target = computed(() => {
    const rows = this.demo.assignments().filter((item) => item.status !== 'Draft');
    return rows.length
      ? Math.round(rows.reduce((sum, item) => sum + item.target, 0) / rows.length)
      : 0;
  });
  protected readonly escalated = computed(
    () =>
      this.demo
        .responses()
        .filter(
          (item) =>
            item.status === 'Needs Action' &&
            item.score !== null &&
            this.demo
              .assignments()
              .some(
                (assignment) =>
                  assignment.id === item.assignmentId &&
                  assignment.escalation &&
                  item.score! <= assignment.threshold,
              ),
        ).length,
  );
  protected readonly audienceResponses = computed(
    () => this.demo.responses().filter((item) => item.audience === this.audience()).length,
  );
  protected readonly dueThisMonth = computed(
    () =>
      this.allRows().filter(
        (item) => item.status !== 'Draft' && item.due.startsWith(this.today.slice(0, 7)),
      ).length,
  );
  protected readonly activeForAudience = computed(
    () => this.allRows().filter((item) => this.demo.assignmentStatus(item) === 'Active').length,
  );
  protected readonly selectedSurvey = computed(() =>
    this.demo.surveys().find((item) => item.id === this.draft()?.surveyId),
  );

  constructor() {
    effect(() => {
      const id = this.query().get('survey');
      const assignment = this.query().get('assignment');
      const survey = untracked(() => this.demo.surveys().find((item) => item.id === id));
      const existing = untracked(() =>
        this.demo.assignments().find((item) => item.id === assignment),
      );
      untracked(() => {
        if (existing) {
          this.audience.set(existing.audience);
          this.edit(existing);
        } else if (survey) {
          this.audience.set(survey.audience);
          this.create(survey);
        }
      });
    });
  }

  protected title(id: string): string {
    return this.demo.surveys().find((item) => item.id === id)?.title ?? 'Untitled survey';
  }

  protected selectAudience(audience: Audience): void {
    this.audience.set(audience);
    this.status.set('');
    this.search.set('');
    this.cancel();
  }

  protected create(survey = this.surveys().find((item) => item.status === 'Published')): void {
    this.edit({ ...emptyAssignment(survey), audience: this.audience() });
  }

  protected edit(item: Assignment, copy = false): void {
    const existing = this.demo.responses().some((response) => response.assignmentId === item.id);
    this.draft.set(
      copy
        ? {
            ...structuredClone(item),
            id: crypto.randomUUID(),
            start: this.today,
            due: demoDate(14),
            status: 'Draft',
          }
        : structuredClone(item),
    );
    this.surveyLocked.set(existing && !copy);
    this.error.set('');
    this.notice.set('');
  }

  protected cancel(): void {
    this.draft.set(null);
    this.error.set('');
  }

  protected set<K extends keyof Assignment>(key: K, value: Assignment[K]): void {
    this.draft.update((item) => (item ? { ...item, [key]: value } : null));
    this.error.set('');
  }

  protected chooseSurvey(id: string): void {
    const survey = this.surveys().find((item) => item.id === id);
    this.set('surveyId', id);
    this.set('anonymous', !!survey?.settings.anonymous);
  }

  protected toggleMethod(label: string, value: boolean): void {
    const methods = this.draft()?.methods ?? [];
    this.set('methods', value ? [...methods, label] : methods.filter((method) => method !== label));
  }

  protected save(publish: boolean): void {
    const value = this.draft();
    const survey = this.selectedSurvey();
    if (!value) return;
    const needsValidation = publish || value.status !== 'Draft';
    if (!survey) this.error.set('Choose a survey for this assignment.');
    else if (needsValidation && survey.status !== 'Published')
      this.error.set('Publish the survey in the builder before scheduling it.');
    else if (
      needsValidation &&
      (!value.start || !value.due || value.start > value.due || (publish && value.due < this.today))
    )
      this.error.set('Enter a valid start date and a due date on or after it.');
    else if (needsValidation && !value.methods.length)
      this.error.set('Choose at least one delivery method.');
    else if (
      needsValidation &&
      (!Number.isFinite(value.target) || value.target < 1 || value.target > 100)
    )
      this.error.set('Enter a response target between 1 and 100.');
    else if (needsValidation && value.consent && !value.consentText.trim())
      this.error.set('Enter a consent message.');
    else if (
      needsValidation &&
      (!Number.isInteger(value.reminders) || value.reminders < 0 || value.reminders > 5)
    )
      this.error.set('Choose between zero and five reminders.');
    if (this.error()) return;
    const status = needsValidation ? (value.start > this.today ? 'Scheduled' : 'Active') : 'Draft';
    if (!this.demo.saveAssignment({ ...value, status })) {
      this.error.set('The browser could not save this assignment.');
      return;
    }
    this.cancel();
    this.notice.set(
      status === 'Draft'
        ? 'Assignment draft saved in this browser.'
        : 'Demo assignment saved. Delivery settings were recorded for this preview.',
    );
  }
}
