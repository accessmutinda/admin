import { DatePipe } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatSelectModule } from '@angular/material/select';
import { CompanyAccessService } from '../../../core/access/company-access.service';
import { AuthService } from '../../../core/auth/auth.service';
import { PageLoading } from '../../../shared/layouts/page-loading';
import { CvSelect } from '../../../shared/ui/select';
import type { JournalTask } from '../journal/journal.models';

type TaskFields = {
  title: string;
  due: string;
  dueTime: string;
  followUp: string | null;
  followUpTime: string;
  status: JournalTask['status'];
  priority: string;
  notes: string;
  actions: string;
};
type Task = TaskFields & { id: string; etag: string; assignedBy: string };
type TaskPage = {
  company_id: string;
  staff_id: string;
  next: number | null;
  linked: boolean;
  can_create: boolean;
  can_edit: boolean;
  results: Task[];
};

@Component({
  selector: 'cv-hr-staff-tasks',
  imports: [DatePipe, FormsModule, MatSelectModule, CvSelect, PageLoading],
  templateUrl: './staff-tasks.html',
  styleUrls: ['./hr.css', './hr-tables.css', './hr-forms.css', './staff-tasks.css'],
})
export class StaffTasks {
  readonly staffId = input.required<string>();
  readonly staffName = input.required<string>();
  private readonly auth = inject(AuthService);
  private readonly access = inject(CompanyAccessService);
  private readonly path = computed(() => '/manage/people/staff/' + this.staffId() + '/tasks');
  private readonly scope = computed(() =>
    JSON.stringify([
      this.auth.profile()?.id,
      this.access.companyId(),
      this.access.context()?.revision,
      this.staffId(),
      this.access.canPath(this.path()),
      this.access.canPath(this.path(), 'edit'),
      this.access.canPath(this.path(), 'create'),
    ]),
  );
  private readonly data = signal<{ scope: string; value: TaskPage } | null>(null);
  protected readonly record = computed(() =>
    this.data()?.scope === this.scope() ? this.data()!.value : null,
  );
  protected readonly statuses: JournalTask['status'][] = [
    'Open',
    'In progress',
    'Awaiting response',
    'Escalated',
    'Resolved',
  ];
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly query = signal('');
  protected readonly filter = signal('');
  protected readonly tasks = computed(() => {
    const query = this.query().trim().toLowerCase();
    const status = this.filter();
    return (this.record()?.results ?? []).filter(
      (task) => (!status || task.status === status) && task.title.toLowerCase().includes(query),
    );
  });
  protected readonly selected = signal<Task | null>(null);
  protected readonly draft = signal<TaskFields | null>(null);
  private readonly editorHeading = viewChild<ElementRef<HTMLElement>>('editorHeading');
  protected readonly canEdit = computed(() =>
    this.selected() ? !!this.record()?.can_edit : !!this.record()?.can_create,
  );
  private baseline = '';
  private key = '';
  private generation = 0;
  constructor() {
    effect(() => {
      this.scope();
      untracked(() => {
        this.saving.set(false);
        this.query.set('');
        this.filter.set('');
        this.notice.set('');
        this.draft.set(null);
        this.selected.set(null);
        void this.load();
      });
    });
    effect(() => this.editorHeading()?.nativeElement.focus());
    inject(DestroyRef).onDestroy(() => this.generation++);
  }
  protected async load(): Promise<void> {
    const scope = this.scope();
    const generation = ++this.generation;
    const company = this.access.companyId();
    const staff = this.staffId();
    const endpoint = this.endpoint(company, staff);
    this.loading.set(true);
    this.error.set('');
    try {
      const first = await this.auth.api<TaskPage>(endpoint + '?page=1');
      this.validate(first, company, staff);
      const results = [...first.results];
      let next = first.next;
      while (next !== null && this.current(scope, generation)) {
        const page = await this.auth.api<TaskPage>(endpoint + '?page=' + next);
        this.validate(page, company, staff);
        if (page.next !== null && page.next !== next + 1)
          throw Error('The task list could not be loaded.');
        results.push(...page.results);
        next = page.next;
      }
      if (this.current(scope, generation)) this.data.set({ scope, value: { ...first, results } });
    } catch (error) {
      if (this.current(scope, generation)) {
        this.data.set(null);
        this.error.set(error instanceof Error ? error.message : 'Staff tasks are unavailable.');
      }
    } finally {
      if (this.current(scope, generation)) this.loading.set(false);
    }
  }
  private validate(page: TaskPage, company: string, staff: string) {
    if (page.company_id !== company || page.staff_id !== staff)
      throw Error('The tasks do not match this staff profile.');
  }
  private current(scope: string, generation: number) {
    return this.scope() === scope && this.generation === generation;
  }
  private endpoint(company: string, staff: string) {
    return `/companies/${company}/staff/${staff}/tasks`;
  }
  protected open(task: Task | null = null): void {
    if (!this.canLeave()) return;
    const draft: TaskFields = {
      title: task?.title ?? '',
      due: task?.due ?? '',
      dueTime: task?.dueTime ?? '',
      followUp: task?.followUp ?? null,
      followUpTime: task?.followUpTime ?? '',
      status: task?.status ?? 'Open',
      priority: task?.priority ?? 'Normal',
      notes: task?.notes ?? '',
      actions: task?.actions ?? '',
    };
    this.error.set('');
    this.notice.set('');
    this.selected.set(task);
    this.draft.set(draft);
    this.baseline = JSON.stringify(draft);
    this.key = crypto.randomUUID();
  }
  protected close(): void {
    if (!this.canLeave()) return;
    this.draft.set(null);
    this.selected.set(null);
    this.error.set('');
  }
  hasChanges(): boolean {
    return !!this.draft() && JSON.stringify(this.draft()) !== this.baseline;
  }
  canLeave(): boolean {
    return (
      !this.saving() && (!this.hasChanges() || window.confirm('Discard unsaved task changes?'))
    );
  }
  protected async save(): Promise<void> {
    const draft = this.draft();
    if (!draft || !this.canEdit() || this.saving()) return;
    const scope = this.scope();
    const generation = this.generation;
    const record = this.selected();
    const root = this.endpoint(this.access.companyId(), this.staffId());
    this.saving.set(true);
    this.error.set('');
    try {
      await this.auth.api<Task>(
        record ? root + '/' + record.id : root,
        {
          ...draft,
          dueTime: draft.dueTime || null,
          followUp: draft.followUp || null,
          followUpTime: draft.followUpTime || null,
        },
        record ? 'PATCH' : 'POST',
        record ? { 'If-Match': record.etag } : { 'Idempotency-Key': this.key },
      );
      if (!this.current(scope, generation)) return;
      this.draft.set(null);
      this.selected.set(null);
      this.notice.set(record ? 'Task updated.' : 'Task assigned.');
      await this.load();
    } catch (error) {
      if (this.current(scope, generation)) {
        const failure = error as Error & { fieldErrors?: Record<string, string[]> };
        this.error.set(
          Object.values(failure.fieldErrors ?? {})
            .flat()
            .join(' ') ||
            failure.message ||
            'The task could not be saved.',
        );
      }
    } finally {
      if (scope === this.scope()) this.saving.set(false);
    }
  }
}
