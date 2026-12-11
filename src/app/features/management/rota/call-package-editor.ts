import { Directive, inject, signal, computed } from '@angular/core';
import { ApiError } from '../../../core/auth/auth-api';
import { CareRichTextValue } from '../care/care-plan-rich-text';
import { validVacancyDate } from '../recruitment/vacancy-deadline';
import { CALL_ICONS, callIconFile, callIconSrc } from './call-icons';
import { RosterApi } from './roster-api.service';
import { RotaCall, londonDate, minutes, validTime } from './rota.models';

@Directive()
export abstract class CallPackageEditor {
  protected readonly service = inject(RosterApi);
  protected readonly store = this.service.store;
  protected readonly today = londonDate();
  protected abstract get usePackageDefaults(): boolean;
  callWasActive = false;
  callHadRecurrence = false;
  readonly weekdays = [
    { id: 1, name: 'Mon' },
    { id: 2, name: 'Tue' },
    { id: 3, name: 'Wed' },
    { id: 4, name: 'Thu' },
    { id: 5, name: 'Fri' },
    { id: 6, name: 'Sat' },
    { id: 0, name: 'Sun' },
  ];
  call: RotaCall = this.blankCall('');
  readonly callTypeAdd = '__add_call_type__';
  readonly callIcons = CALL_ICONS;
  readonly callIconSrc = callIconSrc;
  callTypeChoice = '';
  callTypeName = '';
  readonly callTypeError = signal('');
  readonly callTypeSaving = signal(false);
  private readonly apiCallStyles = signal<Record<
    string,
    {
      duration?: number;
      priority?: 'Standard' | 'High';
      skills?: string[];
      active?: boolean;
    }
  > | null>(null);
  private readonly callStyles = computed(() => {
    const recorded = this.apiCallStyles() ?? this.service.data().ecm?.styles ?? {};
    if (this.usePackageDefaults) {
      const defaults: Record<
        string,
        {
          duration?: number;
          priority?: 'Standard' | 'High';
          skills?: string[];
          active?: boolean;
        }
      > = { ...recorded };
      for (const call of this.service.data().calls)
        if (call.scheduleRecorded && call.active && !defaults[call.name])
          defaults[call.name] = {
            duration: (minutes(call.end) - minutes(call.start) + 1440) % 1440,
            priority: call.priority,
            skills: call.skills,
            active: call.active,
          };
      return defaults;
    }
    return recorded;
  });
  readonly callTypes = computed(() => Object.keys(this.callStyles()));
  protected blankCall(clientId = ''): RotaCall {
    return {
      id: crypto.randomUUID(),
      clientId,
      beginsOn: this.today,
      endsOn: null,
      timeSensitive: false,
      toleranceMinutes: 30,
      flexible: false,
      location: 'Home',
      taskType: '',
      driverRequired: false,
      backupStaffId: '',
      name: 'Morning call',
      icon: 'morning.jpeg',
      start: '08:00',
      end: '08:45',
      weekdays: [1, 2, 3, 4, 5, 6, 0],
      carers: 1,
      skills: [],
      regularStaffIds: [],
      tasks: '',
      active: true,
      priority: 'Standard',
    };
  }

  protected prepareCall(call: RotaCall, editing = false): void {
    this.call = call;
    this.call.icon = callIconFile(call.icon, call.name);
    this.callWasActive = editing && call.active;
    this.callHadRecurrence = editing && !!call.beginsOn;
    this.callTypeChoice = call.name;
    this.callTypeName = '';
    this.callTypeError.set('');
  }

  protected async loadCallDefaults(): Promise<void> {
    const styles = await this.service.loadCallTypes();
    if (styles) this.apiCallStyles.set(styles);
  }

  protected savePackage(): Promise<string | null> {
    if (!this.call.clientId) return Promise.resolve('Choose a service user.');
    if ((!this.call.etag || this.call.beginsOn) && !validVacancyDate(this.call.beginsOn ?? '')) {
      return Promise.resolve('Enter the package start date.');
    }
    this.applyOptionalEnd();
    return this.service.saveCall(this.call);
  }

  canAddCallType(): boolean {
    return this.service.access.can('care', 'ecm', 'edit');
  }
  get selectedCallIcon() {
    return this.callIcons.find((icon) => icon.file === this.call.icon);
  }
  setCallType(value: string): void {
    this.callTypeChoice = value;
    this.callTypeError.set('');
    if (value === this.callTypeAdd) return;
    this.call.name = value;
    this.call.icon = callIconFile('', value);
    this.callDefaults();
  }
  setCallTypeName(value: string): void {
    this.callTypeName = value;
    this.callTypeError.set('');
  }
  async addCallType(): Promise<void> {
    const name = this.callTypeName.trim();
    if (!name || name.length > 150) {
      this.callTypeError.set(
        name ? 'Call type must be 150 characters or fewer.' : 'Enter a call type.',
      );
      return;
    }
    if (this.callTypeSaving()) return;
    this.callTypeSaving.set(true);
    this.callTypeError.set('');
    try {
      const created = await this.service.addCallType(name);
      this.apiCallStyles.update((current) => ({
        ...(current ?? this.service.data().ecm?.styles ?? {}),
        [created.name]: created.style,
      }));
      this.callTypeName = '';
      this.setCallType(created.name);
    } catch (error) {
      const conflict =
        error instanceof ApiError && error.code === 'call_type_conflict'
          ? await this.service.loadCallTypes()
          : null;
      const match = conflict
        ? Object.entries(conflict).find(([label]) => label.toLowerCase() === name.toLowerCase())
        : undefined;
      if (match) {
        this.apiCallStyles.set(conflict);
        this.callTypeName = '';
        this.setCallType(match[0]);
        return;
      }
      this.callTypeError.set(
        error instanceof ApiError && error.fieldErrors['name']
          ? error.fieldErrors['name'].join(' ')
          : error instanceof Error
            ? error.message
            : 'The call type could not be added.',
      );
    } finally {
      this.callTypeSaving.set(false);
    }
  }
  private applyOptionalEnd(): void {
    if (this.call.end || !validTime(this.call.start)) return;
    const duration = this.callStyles()[this.call.name]?.duration ?? 45;
    const end = (minutes(this.call.start) + duration) % 1440;
    this.call.end = `${Math.floor(end / 60)
      .toString()
      .padStart(2, '0')}:${(end % 60).toString().padStart(2, '0')}`;
  }
  callDefaults(): void {
    const defaults = this.callStyles()[this.call.name];
    if (!defaults) return;
    const end = (minutes(this.call.start) + (defaults.duration ?? 45)) % 1440;
    this.call.end = `${Math.floor(end / 60)
      .toString()
      .padStart(2, '0')}:${(end % 60).toString().padStart(2, '0')}`;
    this.call.priority = defaults.priority ?? 'Standard';
    this.call.skills = [...(defaults.skills ?? [])];
    this.call.active = defaults.active !== false;
  }
  updateCallInstructions(value: CareRichTextValue): void {
    this.call.tasks = value.text;
    this.call.tasksHtml = value.text.trim() ? value.html : '';
  }
  toggleDay(id: number): void {
    this.call.weekdays = this.call.weekdays.includes(id)
      ? this.call.weekdays.filter((d) => d !== id)
      : [...this.call.weekdays, id];
  }
}
