import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  PendingTasks,
  signal,
  untracked,
} from '@angular/core';
import { MedicationApi } from './medication-api.service';
import { isMarMonth } from './medication-time';
import { witnessLabel } from './medication-witness-label';
import { CompanyDatePipe } from '../../../shared/pipes/company-date.pipe';
import type { DirectoryUser } from '../clients/service-users-api.service';
import type { MedicationRead, MedicationMarReport } from './medication.generated';

@Component({
  selector: 'cv-mar-report',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, DecimalPipe, NgTemplateOutlet, CompanyDatePipe],
  templateUrl: './mar-report.html',
  styleUrl: './mar-report.css',
  host: { '[class.mar-print-authorized]': 'printReport() !== null' },
})
export class MarReport {
  protected readonly witnessLabel = witnessLabel;
  private readonly api = inject(MedicationApi);
  private readonly pending = inject(PendingTasks);
  readonly clientId = input.required<string>();
  readonly reportMonth = input.required<string>();
  readonly reportSheet = input.required<MedicationMarReport['sheet']>();
  readonly printReport = input<MedicationMarReport | null>(null);
  readonly printClient = input.required<DirectoryUser>();
  readonly printPrescriptions =
    input.required<ReadonlyArray<Pick<MedicationRead, 'id' | 'support'>>>();
  protected readonly printSignature = (initials: string | null, id: string) => {
    const code = this.signatureCode(initials, id);
    if (code.length <= 4) return code;
    const index =
      this.printReport()?.staff.findIndex(
        (staff) => staff.id === id && this.signatureCode(staff.initials, staff.id) === code,
      ) ?? -1;
    return index >= 0 ? '#' + (index + 1) : code;
  };
  protected readonly support = computed(
    () => new Map(this.printPrescriptions().map((m) => [m.id, m.support])),
  );
  protected readonly printKey = computed(() => [
    ...(this.printReport()?.codes ?? []).filter((item) => item.outcome),
    { code: '?', label: 'Due, outcome unrecorded' },
    { code: 'P', label: 'Scheduled, not yet due' },
    { code: '–', label: 'No dose scheduled' },
  ]);
  protected readonly printSymbols = {
    not_applicable: '–',
    pending: 'P',
    unrecorded: '?',
    recorded: '?',
  };
  protected readonly recordedDays = computed(() => {
    const dates = new Set<string>();
    for (const medicine of this.printReport()?.prescriptions ?? [])
      for (const slot of medicine.slots)
        for (const cell of slot.cells) if (cell.administration) dates.add(cell.date);
    return dates;
  });
  protected readonly printEntries = computed(() =>
    (this.printReport()?.prescriptions ?? [])
      .flatMap((medicine) => [
        ...medicine.slots.flatMap((slot) =>
          slot.cells.flatMap((cell) =>
            cell.administration
              ? [
                  {
                    medicine,
                    date: cell.date,
                    time: slot.scheduledTime,
                    entry: cell.administration,
                  },
                ]
              : [],
          ),
        ),
        ...medicine.prnAdministrations.map((entry) => ({
          medicine,
          date: entry.date,
          time: 'PRN',
          entry,
        })),
      ])
      .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)),
  );
  protected readonly exceptions = computed(() =>
    this.printEntries().filter(
      ({ entry }) => entry.reason || entry.response || entry.outcome !== 'Given',
    ),
  );
  readonly revision = input(0);
  readonly reportMonthChange = output<string>();
  private readonly query = computed(() => {
    const id = this.clientId();
    const month = this.reportMonth();
    const sheet = this.reportSheet();
    const scope = this.api.scope();
    const key = JSON.stringify({ id, month, sheet, scope });
    return { id, month, sheet, key, available: !!id && !!month && this.api.readable() };
  });
  private readonly result = signal<{
    key: string;
    report: MedicationMarReport | null;
    error: string;
  } | null>(null);
  protected readonly retry = signal(0);
  private readonly current = computed(() => {
    const query = this.query();
    const result = this.result();
    return query.available && result?.key === query.key ? result : null;
  });
  protected readonly report = computed(() => this.current()?.report);
  protected readonly reportError = computed(() => this.current()?.error);
  protected readonly noteLabels = {
    prescription: 'Prescription notes',
    reason: 'Administration reason',
    response: 'Recorded response',
  };
  protected readonly cellStates = {
    not_applicable: { symbol: '—', label: 'No scheduled dose' },
    pending: { symbol: '…', label: 'Pending' },
    unrecorded: { symbol: '?', label: 'Unrecorded' },
    recorded: { symbol: '?', label: 'Administration details unavailable' },
  };
  protected readonly expanded = signal(false);
  protected readonly columns = computed(() => {
    const dates = this.report()?.dates.map((date, index) => ({ date, index })) ?? [];
    return this.expanded() || dates.length <= 12
      ? dates
      : [...dates.slice(0, 5), null, ...dates.slice(-6)];
  });
  private readonly companyDate = computed(
    () =>
      new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: this.report()?.timezone ?? 'UTC',
      }),
  );

  constructor() {
    effect((onCleanup) => {
      this.retry();
      this.revision();
      const { available, id, month, sheet, key } = this.query();
      this.result.set(null);
      if (!available) return;
      let active = true;
      onCleanup(() => {
        active = false;
      });
      untracked(() =>
        this.pending.run(async () => {
          try {
            const report = await this.api.marReport(id, month, sheet);
            if (active) this.result.set({ key, report, error: '' });
          } catch {
            if (active)
              this.result.set({
                key,
                report: null,
                error: 'Saved MAR information could not be loaded for this period.',
              });
          }
        }),
      );
    });
  }

  protected updateReportMonth(month: string): void {
    if (isMarMonth(month)) this.reportMonthChange.emit(month);
  }

  protected tone(code: string): string | null {
    return (
      (
        { G: 'given', R: 'refused', O: 'omitted', N: 'unavailable', NR: 'notRequired' } as Record<
          string,
          string
        >
      )[code] ?? null
    );
  }

  protected toneForOutcome(outcome: string): string | null {
    return this.tone(this.report()?.codes.find((item) => item.outcome === outcome)?.code ?? '');
  }

  protected signatureCode(initials: string | null, staffId: string): string {
    return initials || `ID-${staffId}`;
  }

  protected localDate(timestamp: string): string {
    return this.companyDate().format(new Date(timestamp));
  }
}
