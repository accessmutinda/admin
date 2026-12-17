import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { A11yModule } from '@angular/cdk/a11y';
import { MatSelectModule } from '@angular/material/select';
import { CvSelect } from '../../../../shared/ui/select';
import { AssignmentStaff } from './academy-assignments-api.service';
import { londonDate, addDays } from '../../rota/rota.models';
import { AcademyAdminNav, AcademyMessage } from './academy-shared';
import { AcademyDate } from './academy-date';
import { AcademyService } from './academy.service';
@Component({
  host: {
    class: 'module-page academy-page',
    '[attr.inert]': 'academy.assignmentApi.saving() ? "" : null',
    '[attr.aria-busy]': 'academy.assignmentApi.saving()',
  },
  selector: 'cv-academy-manage',
  imports: [
    FormsModule,
    RouterLink,
    A11yModule,
    MatSelectModule,
    CvSelect,
    AcademyAdminNav,
    AcademyDate,
    AcademyMessage,
  ],
  templateUrl: './academy-manage.html',
  styleUrls: [
    './academy-forms.css',
    './academy.css',
    './academy-workflows.css',
    './academy-manage.css',
  ],
})
export class AcademyManage {
  protected readonly academy = inject(AcademyService);
  private workspace = this.academy.store.companyId();
  private readonly route = inject(ActivatedRoute);
  private readonly staffContext = this.academy.assignmentApi
    .staff()
    .find((p) => p.id === this.route.snapshot.queryParamMap.get('person'));
  protected search = '';
  protected branch = 'All';
  protected role = 'All';
  protected group = 'All';
  protected type = 'All';
  protected status = 'All';
  protected recurrence = 'All';
  protected page = 1;
  protected selected = new Set<string>(
    this.staffContext?.status === 'Active' ? [this.staffContext.id] : [],
  );
  protected readonly assignableCourses = computed(() =>
    this.academy.assignmentApi
      .courses()
      .filter((course) => course.status === 'Published' && course.active !== false),
  );
  protected courseIds = new Set<string>(
    this.assignableCourses()
      .filter((c) => c.id === this.route.snapshot.queryParamMap.get('course'))
      .map((c) => c.id),
  );
  protected courseSearch = '';
  protected due = addDays(londonDate(), 14);
  protected recurrenceMonths = 0;
  protected message = '';
  protected notify = true;
  protected renew = this.route.snapshot.queryParamMap.get('action') === 'refresher';
  protected readonly drawer = signal(this.selected.size ? 'assign' : '');
  protected readonly error = signal('');
  protected readonly notice = signal(
    this.staffContext && this.staffContext.status !== 'Active'
      ? `${this.staffContext.name} · ${this.staffContext.status}. Only Active staff can be selected for training.`
      : '',
  );
  protected assignments(personId: string) {
    return this.academy.assignments().filter((a) => a.personId === personId && !a.archived);
  }
  protected personStatus(personId: string) {
    const a = this.assignments(personId);
    if (!a.length) return 'No assignments';
    const statuses = a.map((v) => this.academy.status(v));
    return (
      [
        'Evidence review',
        'Passed · evidence pending',
        'Overdue',
        'Expired',
        'Due soon',
        'Expiring soon',
        'In progress',
        'Not started',
      ].find((s) => statuses.includes(s)) ?? 'Completed'
    );
  }
  protected readonly branches = () =>
    [...new Set(this.academy.assignmentApi.staff().map((p) => p.location))].sort();
  protected readonly roles = () =>
    [...new Set(this.academy.assignmentApi.staff().map((p) => p.role))].sort();
  protected readonly groups = () =>
    [...new Set(this.academy.assignmentApi.staff().map((p) => p.department))].sort();
  protected filtered() {
    return this.academy.assignmentApi
      .staff()
      .filter(
        (p) =>
          `${p.name} ${p.email} ${p.role}`
            .toLowerCase()
            .includes(this.search.trim().toLowerCase()) &&
          (this.branch === 'All' || p.location === this.branch) &&
          (this.role === 'All' || p.role === this.role) &&
          (this.group === 'All' || p.department === this.group) &&
          (this.status === 'All' || this.personStatus(p.id) === this.status) &&
          (this.type === 'All' ||
            this.assignments(p.id).some(
              (a) => a.courseSnapshot?.mandatory === (this.type === 'Mandatory'),
            )) &&
          (this.recurrence === 'All' ||
            this.assignments(p.id).some(
              (a) => a.recurrenceMonths > 0 === (this.recurrence === 'Recurring'),
            )),
      )
      .sort((a, b) => Number(b.status === 'Active') - Number(a.status === 'Active'));
  }
  protected rows() {
    const list = this.filtered();
    this.page = Math.min(this.page, Math.max(1, Math.ceil(list.length / 8)));
    return list.slice((this.page - 1) * 8, this.page * 8);
  }
  protected pages() {
    return Math.max(1, Math.ceil(this.filtered().length / 8));
  }
  protected toggle(person: AssignmentStaff) {
    if (person.status !== 'Active') return;
    this.selected.has(person.id) ? this.selected.delete(person.id) : this.selected.add(person.id);
  }
  protected selectableRows() {
    return this.rows().filter((p) => p.status === 'Active');
  }
  protected selectPage(checked: boolean) {
    this.selectableRows().forEach((p) =>
      checked ? this.selected.add(p.id) : this.selected.delete(p.id),
    );
  }
  protected allSelected() {
    const selectable = this.selectableRows();
    return selectable.length > 0 && selectable.every((p) => this.selected.has(p.id));
  }
  protected selectedStaff(): AssignmentStaff[] {
    return this.academy.assignmentApi
      .staff()
      .filter((p) => p.status === 'Active' && this.selected.has(p.id));
  }
  protected stats() {
    const staff = this.academy.assignmentApi.staff();
    return [
      {
        label: 'Overdue / expired',
        value: staff.filter((p) => ['Overdue', 'Expired'].includes(this.personStatus(p.id))).length,
        icon: 'error',
      },
      {
        label: 'Due / expiring soon',
        value: staff.filter((p) => ['Due soon', 'Expiring soon'].includes(this.personStatus(p.id)))
          .length,
        icon: 'schedule',
      },
      {
        label: 'Completed staff',
        value: staff.filter((p) => this.personStatus(p.id) === 'Completed').length,
        icon: 'check_circle',
      },
      { label: 'Total staff', value: staff.length, icon: 'groups' },
    ];
  }
  protected nextDue(id: string) {
    return (
      this.assignments(id)
        .filter((a) => !a.completedAt && a.due)
        .map((a) => a.due)
        .sort()[0] ?? ''
    );
  }
  protected clear() {
    this.search = '';
    this.branch = this.role = this.group = this.type = this.status = this.recurrence = 'All';
    this.page = 1;
  }
  protected open(mode: string) {
    if (!this.selectedStaff().length) {
      this.error.set('Select at least one current staff member.');
      return;
    }
    this.workspace = this.academy.store.companyId();
    this.error.set('');
    this.drawer.set(mode);
    if (mode === 'mandatory')
      this.courseIds = new Set(
        this.assignableCourses()
          .filter((c) => c.mandatory)
          .map((c) => c.id),
      );
  }
  protected courses() {
    const query = this.courseSearch.trim().toLowerCase();
    return this.assignableCourses().filter((c) => c.title.toLowerCase().includes(query));
  }
  protected selectedCourseIds() {
    return this.assignableCourses()
      .filter((c) => this.courseIds.has(c.id))
      .map((c) => c.id);
  }
  protected toggleCourse(id: string) {
    this.courseIds.has(id) ? this.courseIds.delete(id) : this.courseIds.add(id);
  }
  protected closeCoursePickerOnBlur(picker: HTMLDetailsElement, event: FocusEvent) {
    if (event.relatedTarget instanceof Node && !picker.contains(event.relatedTarget))
      picker.open = false;
  }
  protected closeCoursePickerOnEscape(
    picker: HTMLDetailsElement,
    trigger: HTMLElement,
    event: Event,
  ) {
    if (!picker.open) return;
    event.preventDefault();
    event.stopPropagation();
    picker.open = false;
    trigger.focus();
  }
  protected async submit() {
    const ids = this.selectedStaff().map((p) => p.id);
    const extend = this.drawer() === 'extend';
    const courseIds = this.selectedCourseIds();
    if (!ids.length || this.academy.assignmentApi.saving() || (!extend && !courseIds.length))
      return;
    const error =
      extend
        ? await this.academy.assignmentApi.bulk(ids, 'extend', this.due, this.workspace)
        : await this.academy.assignmentApi.assign(
            ids,
            courseIds,
            this.due,
            this.recurrenceMonths,
            this.message,
            this.notify,
            this.renew,
            this.workspace,
          );
    this.error.set(error ?? '');
    if (!error) {
      this.drawer.set('');
      this.selected.clear();
      this.notice.set(
        'Training assignments saved. Requested notifications are queued for delivery.',
      );
    }
  }
  protected async remind() {
    const error = await this.academy.assignmentApi.bulk(
      this.selectedStaff().map((p) => p.id),
      'remind',
      '',
      this.academy.store.companyId(),
    );
    this.error.set(error ?? '');
    if (!error) this.notice.set('Reminder requests saved for the selected assignments.');
  }
  protected close() {
    if (this.canLeave()) this.drawer.set('');
  }
  canLeave(): boolean {
    if (this.academy.assignmentApi.saving()) return false;
    return !this.drawer() || window.confirm('Discard the unsaved training assignment?');
  }
  @HostListener('window:beforeunload', ['$event']) protected unload(event: BeforeUnloadEvent) {
    if (this.drawer()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
}
