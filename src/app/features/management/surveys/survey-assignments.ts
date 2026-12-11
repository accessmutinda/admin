import { SurveyApi, surveyError } from './survey-api';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { CvSelect } from '../../../shared/ui/select';
import {
  Assignment,
  Audience,
  AUDIENCES,
  DELIVERY,
  defaultMethod,
  surveyDate,
  emptyAssignment,
  SCHEDULES,
  Survey,
} from './survey-models';

const ALL_RECIPIENTS = 'all';

@Component({
  selector: 'cv-survey-assignments',
  imports: [DatePipe, FormsModule, MatAutocompleteModule, MatSelectModule, CvSelect, RouterLink],
  templateUrl: './survey-assignments.html',
})
export class SurveyAssignments {
  protected readonly api = inject(SurveyApi);
  protected readonly audiences = AUDIENCES;
  protected readonly scheduleTypes = computed(() =>
    this.audience() === 'Staff' ? SCHEDULES.slice(0, 3) : SCHEDULES,
  );
  protected triggerSchedule(item: Assignment): boolean {
    return item.schedule === 'Post-Service-Start' || item.schedule === 'Event-Triggered';
  }
  protected readonly delivery = DELIVERY;
  protected readonly methods = computed(() =>
    DELIVERY.filter(
      (method) =>
        method.label === defaultMethod(this.audience()) ||
        (this.audience() === 'Service Users'
          ? method.label === 'Kiosk / Tablet'
          : method.label === 'Email'),
    ),
  );
  protected readonly busy = signal(false);
  private readonly route = inject(ActivatedRoute);
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  protected readonly audience = signal<Audience>('Staff');
  protected readonly search = signal('');
  protected readonly recipientSearch = signal('');
  protected readonly allServiceUsers = signal(false);
  protected readonly status = signal('');
  protected readonly draft = signal<Assignment | null>(null);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected get today(): string {
    return this.api.localDate() ?? surveyDate();
  }
  protected readonly surveyLocked = signal(false);
  protected readonly allRows = computed(() =>
    this.api.assignments().filter((item) => item.audience === this.audience()),
  );
  protected readonly rows = computed(() =>
    this.allRows().filter(
      (item) =>
        [this.title(item.surveyId), this.recipientName(item)].some((text) =>
          text.toLocaleLowerCase().includes(this.search().trim().toLocaleLowerCase()),
        ) &&
        (!this.status() || this.api.assignmentStatus(item) === this.status()),
    ),
  );
  protected readonly surveys = computed(() =>
    this.api.surveys().filter((item) => item.audience === this.audience()),
  );
  protected readonly scheduled = computed(
    () =>
      this.api.assignments().filter((item) => this.api.assignmentStatus(item) === 'Scheduled')
        .length,
  );
  protected readonly active = computed(
    () =>
      this.api.assignments().filter((item) => this.api.assignmentStatus(item) === 'Active').length,
  );
  protected readonly target = computed(() => {
    const rows = this.api.assignments().filter((item) => item.status !== 'Draft');
    return rows.length
      ? Math.round(rows.reduce((sum, item) => sum + item.target, 0) / rows.length)
      : 0;
  });
  protected readonly escalated = computed(
    () =>
      this.api
        .responses()
        .filter(
          (item) =>
            item.status === 'Needs Action' &&
            (item.escalated ||
              (item.score !== null &&
                this.api
                  .assignments()
                  .some(
                    (assignment) =>
                      assignment.id === item.assignmentId &&
                      assignment.escalation &&
                      item.score! <= assignment.threshold,
                  ))),
        ).length,
  );
  protected readonly audienceResponses = computed(
    () => this.api.responses().filter((item) => item.audience === this.audience()).length,
  );
  protected readonly dueThisMonth = computed(
    () =>
      this.allRows().filter(
        (item) => item.status !== 'Draft' && item.due.startsWith(this.today.slice(0, 7)),
      ).length,
  );
  protected readonly activeForAudience = computed(
    () => this.allRows().filter((item) => this.api.assignmentStatus(item) === 'Active').length,
  );
  protected readonly selectedSurvey = computed(() =>
    this.api.surveys().find((item) => item.id === this.draft()?.surveyId),
  );
  protected readonly selectedRecipient = computed(() => {
    const item = this.draft();
    if (item?.audience === 'Staff') return item.staffUserId || ALL_RECIPIENTS;
    if (this.allServiceUsers()) return ALL_RECIPIENTS;
    return item?.serviceUserId ?? '';
  });
  protected readonly recipients = computed(() => {
    const audience = this.audience();
    const people = audience === 'Staff' ? this.api.staff() : this.api.clients();
    const all =
      audience === 'Staff' ||
      (audience === 'Service Users' && !!people.length && this.api.canCreate());
    const options = all
      ? [{ id: ALL_RECIPIENTS, label: this.allRecipientLabel(audience) }, ...people]
      : people;
    const term = this.recipientSearch().trim().toLocaleLowerCase();
    return options.filter((item) => item.label.toLocaleLowerCase().includes(term));
  });
  protected readonly displayRecipient = (id: string | null): string => {
    if (!id) return '';
    if (id === ALL_RECIPIENTS) return this.allRecipientLabel(this.audience());
    const options = this.audience() === 'Staff' ? this.api.staff() : this.api.clients();
    return options.find((entry) => entry.id === id)?.label ?? 'Recipient unavailable';
  };

  constructor() {
    effect(() => {
      const id = this.query().get('survey');
      const assignment = this.query().get('assignment');
      const survey = untracked(() => this.api.surveys().find((item) => item.id === id));
      const existing = untracked(() =>
        this.api.assignments().find((item) => item.id === assignment),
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
    return this.api.surveys().find((item) => item.id === id)?.title ?? 'Untitled survey';
  }

  private allRecipientLabel(audience: Audience): string {
    return audience === 'Staff' ? 'All staff' : 'All service users';
  }

  protected recipientName(item: Assignment): string {
    const id = item.audience === 'Staff' ? item.staffUserId || ALL_RECIPIENTS : item.serviceUserId;
    return this.displayRecipient(id ?? '') || '—';
  }

  protected chooseRecipient(id: string): void {
    if (this.audience() === 'Staff') {
      this.set('staffUserId', id === ALL_RECIPIENTS ? '' : id);
      if (id !== ALL_RECIPIENTS) this.set('autoAssign', false);
    } else {
      this.allServiceUsers.set(id === ALL_RECIPIENTS);
      this.set('serviceUserId', id === ALL_RECIPIENTS ? '' : id);
      if (id === ALL_RECIPIENTS) this.set('autoAssign', false);
    }
  }

  protected closeRecipientPicker(input: HTMLInputElement): void {
    this.recipientSearch.set('');
    input.value = this.displayRecipient(this.selectedRecipient());
  }

  protected selectAudience(audience: Audience): void {
    this.audience.set(audience);
    this.status.set('');
    this.search.set('');
    this.cancel();
  }

  protected create(survey = this.surveys().find((item) => item.status === 'Published')): void {
    this.edit({
      ...emptyAssignment(survey),
      audience: this.audience(),
      methods: [defaultMethod(this.audience())],
    });
  }

  protected edit(item: Assignment, copy = false): void {
    const existing = !!item.etag && item.status !== 'Draft';
    this.draft.set(
      copy
        ? {
            ...structuredClone(item),
            id: crypto.randomUUID(),
            etag: undefined,
            start: this.today,
            due: surveyDate(14),
            status: 'Draft',
          }
        : structuredClone(item),
    );
    this.surveyLocked.set(existing && !copy);
    this.allServiceUsers.set(false);
    this.recipientSearch.set('');
    this.error.set('');
    this.notice.set('');
  }

  protected cancel(): void {
    this.draft.set(null);
    this.error.set('');
  }

  protected set<K extends keyof Assignment>(key: K, value: Assignment[K]): void {
    this.draft.update((item) =>
      item
        ? {
            ...item,
            [key]: value,
            ...((key === 'schedule' && value !== 'Recurring Monthly' && value !== 'Annual') ||
            (key === 'autoAssign' && value === true)
              ? { reassign: false }
              : {}),
          }
        : null,
    );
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

  protected async save(publish: boolean): Promise<void> {
    const value = this.draft();
    const survey = this.selectedSurvey();
    if (!value || this.busy() || !(value.etag ? this.api.canEdit() : this.api.canCreate())) return;
    const needsValidation = publish || value.status !== 'Draft';
    const allServiceUsers = this.allServiceUsers();
    if (!survey) this.error.set('Choose a survey for this assignment.');
    else if (allServiceUsers && !this.api.canCreate())
      this.error.set('You need permission to create assignments for all service users.');
    else if (
      needsValidation &&
      value.audience !== 'Staff' &&
      !allServiceUsers &&
      !value.serviceUserId
    )
      this.error.set('Choose a service user for this assignment.');
    else if (needsValidation && survey.status !== 'Published')
      this.error.set('Publish the survey in the builder before scheduling it.');
    else if (
      needsValidation &&
      (!value.start ||
        !value.due ||
        value.start > value.due ||
        (publish && !this.triggerSchedule(value) && value.due < this.today))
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
    this.busy.set(true);
    try {
      const saved = await this.api.saveAssignment({ ...value, status }, allServiceUsers);
      this.cancel();
      this.notice.set(
        allServiceUsers
          ? `${saved.length} service user ${status === 'Draft' ? 'assignment drafts' : 'assignments'} saved.`
          : status === 'Draft'
            ? 'Assignment draft saved.'
            : 'Survey assignment saved.',
      );
    } catch (error) {
      this.error.set(surveyError(error, 'Could not save the assignment.'));
      return;
    } finally {
      this.busy.set(false);
    }
  }
}
