import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { validDate } from '../care/care.models';
import { ModuleDesign } from '../shared/module-design';
import { RosterApi } from './roster-api.service';
import type { RosterCandidate } from './roster.generated';
import { londonDate, RotaVisit, visitWindow } from './rota.models';

@Component({
  selector: 'cv-smart-allocation',
  imports: [DatePipe, DecimalPipe, FormsModule, RouterLink, ModuleDesign],
  providers: [RosterApi],
  templateUrl: './smart-allocation.html',
  styleUrls: ['../care/care-shared.css', './smart-allocation.css'],
})
export class SmartAllocation {
  protected readonly roster = inject(RosterApi);
  private readonly params = inject(ActivatedRoute).snapshot.queryParamMap;
  protected readonly date = signal(
    validDate(this.params.get('date') ?? '') ? this.params.get('date')! : londonDate(),
  );
  protected readonly visitId = signal(this.params.get('visit') ?? '');
  protected readonly search = signal('');
  protected readonly choosing = signal(!this.visitId());
  protected readonly reviewingSuggestions = signal(false);
  protected readonly expandedIssues = signal('');
  protected readonly dismissedRecommendation = signal(false);
  protected readonly picks = signal<string[]>([]);
  protected readonly comparison = signal<string[]>([]);
  protected readonly comparing = signal(false);
  protected readonly reviewing = signal(false);
  protected readonly reason = signal('');
  protected readonly saveError = signal('');
  protected readonly notice = signal('');

  protected readonly visits = computed(() =>
    this.roster
      .data()
      .visits.filter(
        (visit) =>
          visit.date === this.date() &&
          (visit.state === 'Draft' || visit.state === 'Published') &&
          !!visit.requirementsRecorded &&
          !!visit.etag &&
          visit.staffIds.length < visit.carers &&
          !visit.attendance.length,
      ),
  );
  protected readonly visit = computed(
    () => this.visits().find((visit) => visit.id === this.visitId()),
    {
      equal: (previous, current) =>
        previous?.id === current?.id && previous?.etag === current?.etag,
    },
  );
  protected readonly visitOptions = computed(() => {
    const search = this.search().trim().toLowerCase();
    return this.visits().filter(
      (visit) =>
        visit.id === this.visitId() || this.visitLabel(visit).toLowerCase().includes(search),
    );
  });
  protected readonly rows = computed(() => {
    const visit = this.visit();
    if (!visit) return [];
    let rank = 0;
    return [...this.roster.candidates(visit)]
      .sort(
        (a, b) =>
          Number(this.suitable(b)) - Number(this.suitable(a)) ||
          (b.match?.score ?? -1) - (a.match?.score ?? -1),
      )
      .map((candidate) => ({ candidate, rank: this.suitable(candidate) ? ++rank : null }));
  });
  protected readonly recommendation = computed(
    () => this.rows().find((row) => row.rank === 1)?.candidate,
  );
  protected readonly shownRows = computed(() => {
    const comparison = this.comparison();
    return this.comparing()
      ? this.rows().filter(({ candidate }) => comparison.includes(candidate.id))
      : this.rows();
  });
  protected readonly pickedCarers = computed(() =>
    this.rows()
      .map(({ candidate }) => candidate)
      .filter((candidate) => this.picks().includes(candidate.id)),
  );
  protected readonly pickedNames = computed(() =>
    this.pickedCarers()
      .map((carer) => carer.name)
      .join(', '),
  );
  protected readonly readyToReview = computed(() => {
    const visit = this.visit();
    return (
      this.roster.can('edit') &&
      !!visit &&
      !this.roster.loading() &&
      !this.roster.candidateLoading() &&
      !this.roster.saving() &&
      !this.roster.error() &&
      this.pickedCarers().length === visit.carers - visit.staffIds.length &&
      this.pickedCarers().every((candidate) => this.suitable(candidate))
    );
  });

  constructor() {
    effect(() => {
      this.roster.scope();
      const date = this.date();
      if (this.roster.readable()) untracked(() => void this.roster.load(date, date));
    });
    effect(() => {
      const visit = this.visit();
      untracked(() => {
        this.picks.set([]);
        this.comparison.set([]);
        this.comparing.set(false);
        this.reviewing.set(false);
        this.reviewingSuggestions.set(false);
        this.reason.set('');
        this.dismissedRecommendation.set(false);
        this.expandedIssues.set('');
        if (visit) this.loadCandidates(visit);
      });
    });
  }

  canLeave(): boolean {
    return !this.roster.saving();
  }

  protected visitLabel(visit: RotaVisit): string {
    const ref = this.roster
      .data()
      .clients.find((client) => client.id === visit.clientId)?.reference;
    return `${visit.start} · ${visit.clientName}${ref ? ` (${ref})` : ''} · ${visit.callName} · ${visit.staffIds.length}/${visit.carers}`;
  }

  protected changeDate(date: string): void {
    if (validDate(date) && date !== this.date()) {
      this.selectVisit('');
      this.date.set(date);
    }
  }

  protected selectVisit(id: string): void {
    this.notice.set('');
    this.saveError.set('');
    this.visitId.set(id);
    this.choosing.set(!id);
  }

  protected reloadVisits(): void {
    void this.roster.load(this.date(), this.date());
  }

  protected loadCandidates(visit: RotaVisit): void {
    this.roster.error.set('');
    void this.roster.loadCandidates(visit, true, '', true);
  }

  protected suitable(candidate: RosterCandidate): boolean {
    return (
      !candidate.assigned &&
      !candidate.busy &&
      candidate.available !== false &&
      !candidate.issues.length &&
      !candidate.routeReview?.travelRisk
    );
  }

  protected duration(visit: RotaVisit): number {
    const [start, end] = visitWindow(visit);
    return end - start;
  }

  protected carerName(id: string): string {
    return this.roster.staff().find((carer) => carer.id === id)?.name ?? 'Assigned carer';
  }

  protected skillName(code: string): string {
    return this.roster.raw()?.training_options?.find((option) => option.id === code)?.name ?? code;
  }

  protected availabilityLabel(candidate: RosterCandidate): string {
    if (candidate.busy) return 'Busy';
    if (candidate.available === true) return 'Available';
    return candidate.available === false ? 'Unavailable' : 'Unconfirmed';
  }

  protected recommendationText(candidate: RosterCandidate): string {
    const match = candidate.match;
    const facts = [];
    if (match?.score != null) facts.push(`Highest eligible match (${match.score}%)`);
    if (match?.requiredSkills && match.matchedSkills === match.requiredSkills)
      facts.push('all required skills verified');
    if (candidate.available === true) facts.push('available at the scheduled time');
    const seconds = candidate.routeReview?.travelSeconds;
    if (seconds != null) {
      const distance = match?.travelDistanceMeters;
      const miles = distance == null ? '' : ` (${(distance / 1609.344).toFixed(1)} mi)`;
      facts.push(`${this.travelMinutes(seconds)} min${miles} estimated road travel`);
    }
    if (match?.withinContract) facts.push('within contracted hours');
    if (match?.doubleUp) facts.push('can cover a double-up place');
    if (!facts.length) return 'Passed the recorded assignment checks.';
    return (
      facts
        .map((fact, index) => (index === 0 ? fact[0].toUpperCase() + fact.slice(1) : fact))
        .join(' · ') + '.'
    );
  }

  protected travelMinutes(seconds: number): number {
    return Math.ceil(seconds / 60);
  }

  protected contractLabel(candidate: RosterCandidate): string {
    if (candidate.match?.withinContract === false) return 'Over contract';
    const remaining = candidate.match?.remainingContractHours;
    if (remaining == null) return 'Limit unrecorded';
    return remaining <= 1 ? 'Near weekly limit' : 'Within contract';
  }

  protected showSuggestions(): void {
    this.choosing.set(false);
    this.reviewingSuggestions.set(true);
    this.reviewing.set(false);
  }

  protected reviewAssignment(): void {
    if (!this.readyToReview()) return;
    this.choosing.set(false);
    this.reviewingSuggestions.set(true);
    this.reviewing.set(true);
  }

  protected assign(candidate: RosterCandidate): void {
    this.reviewingSuggestions.set(true);
    this.togglePick(candidate);
    this.reviewAssignment();
  }

  private togglePick(candidate: RosterCandidate): void {
    const visit = this.visit();
    if (!visit || !this.suitable(candidate) || !this.roster.can('edit')) return;
    if (this.picks().includes(candidate.id)) {
      this.picks.update((ids) => ids.filter((id) => id !== candidate.id));
    } else {
      const places = visit.carers - visit.staffIds.length;
      this.picks.update((ids) => [
        ...ids.slice(Math.max(0, ids.length - places + 1)),
        candidate.id,
      ]);
    }
    this.reviewing.set(false);
    this.saveError.set('');
  }

  protected toggleIssues(id: string): void {
    this.expandedIssues.update((current) => (current === id ? '' : id));
  }

  protected toggleComparison(id: string): void {
    this.reviewingSuggestions.set(true);
    this.comparison.update((ids) =>
      ids.includes(id) ? ids.filter((entry) => entry !== id) : [...ids, id],
    );
    if (this.comparison().length < 2) this.comparing.set(false);
  }

  protected async confirm(): Promise<void> {
    const visit = this.visit();
    const reason = this.reason().trim();
    if (!visit || !reason || !this.reviewing() || !this.readyToReview()) return;
    const scope = this.roster.scope();
    const staffIds = [...visit.staffIds, ...this.picks()];
    this.saveError.set('');
    const error = await this.roster.approveSuggestedVisit(visit, staffIds, reason);
    if (scope !== this.roster.scope()) return;
    if (error) {
      this.saveError.set(error);
    } else {
      this.selectVisit('');
      this.notice.set(
        `Allocated ${visit.callName} for ${visit.clientName}. ${staffIds.length}/${visit.carers} carers assigned.`,
      );
    }
  }
}
