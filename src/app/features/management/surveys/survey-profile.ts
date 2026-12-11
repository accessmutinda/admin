import { SurveyDesign } from './survey-design';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { CareHeader } from '../care/care-header';
import { ServiceUsersApi } from '../clients/service-users-api.service';
import { ServiceUserState } from '../shared/service-user-state';
import { ModuleDesign } from '../shared/module-design';
import { Response } from './survey-models';
import { SurveyApi, surveyError } from './survey-api';
import { CompanyAccessService } from '../../../core/access/company-access.service';
import { SurveyRespondent } from './survey-respondent';
import { SurveyTrend } from './survey-charts';
import { SurveyAnswers } from './survey-answers';

@Component({
  selector: 'cv-survey-profile',
  imports: [
    SurveyDesign,
    RouterLink,
    DatePipe,
    DecimalPipe,
    CareHeader,
    ServiceUserState,
    ModuleDesign,
    SurveyRespondent,
    SurveyTrend,
    SurveyAnswers,
  ],
  providers: [ServiceUsersApi, SurveyApi],
  templateUrl: './survey-profile.html',
  styleUrls: ['../care/service-user-spacing.css', '../care/care-shared.css'],
  host: { class: 'module-page operations-page' },
})
export class SurveyProfile {
  private readonly route = inject(ActivatedRoute);
  protected readonly api = inject(ServiceUsersApi);
  protected readonly access = inject(CompanyAccessService);
  private readonly surveys = inject(SurveyApi);
  protected readonly history = signal<Response[]>([]);
  protected readonly historyPending = signal(false);
  protected readonly historyError = signal('');
  private sequence = 0;
  private readonly params = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  protected readonly id = computed(() => this.params().get('id') ?? '');
  protected readonly home = computed(() => ['/manage/clients', this.id(), 'surveys']);
  protected readonly form = computed(() => this.query().has('assignment'));
  protected readonly realClient = computed(() =>
    this.api.selected()?.id === this.id() ? this.api.selected() : null,
  );
  protected readonly service = computed(() =>
    this.history().filter((item) => item.audience === 'Service Users'),
  );
  protected readonly family = computed(() =>
    this.history().filter((item) => item.audience === 'Family / Advocates'),
  );
  protected readonly actions = computed(() => this.history().filter((item) => item.action));
  protected readonly latest = computed(() => this.service()[0]);
  protected readonly series = computed(() =>
    this.service()
      .filter((row) => row.score !== null)
      .slice(0, 6)
      .reverse()
      .map((row) => ({
        label: new Date(row.date + 'T12:00:00').toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
        }),
        value: Math.round((row.score ?? 0) * 20),
      })),
  );

  constructor() {
    effect(() => {
      const id = this.id();
      if (id) {
        this.api.scope();
        untracked(() => {
          this.history.set([]);
          void this.api.detail(id);
          void this.loadHistory();
        });
      }
    });
  }
  protected async loadHistory(): Promise<void> {
    const sequence = ++this.sequence;
    this.historyError.set('');
    this.historyPending.set(true);
    try {
      const result = await this.surveys.history(this.id());
      if (sequence === this.sequence) this.history.set(result.responses);
    } catch (error) {
      if (sequence === this.sequence)
        this.historyError.set(surveyError(error, 'Could not load survey history.'));
    } finally {
      if (sequence === this.sequence) this.historyPending.set(false);
    }
  }
}
