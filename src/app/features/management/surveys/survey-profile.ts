import { SurveyDesign } from './survey-design';
import { Component, computed, effect, inject, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { CareHeader } from '../care/care-header';
import { ServiceUsersApi } from '../clients/service-users-api.service';
import { ServiceUserState } from '../shared/service-user-state';
import { ModuleDesign } from '../shared/module-design';
import { SAMPLE_PROFILE, SurveyDemo } from './survey-demo';
import { SurveyRespondent } from './survey-respondent';
import { SurveyTrend } from './survey-charts';

@Component({
  selector: 'cv-survey-profile',
  imports: [
    SurveyDesign,
    RouterLink,
    DatePipe,
    CareHeader,
    ServiceUserState,
    ModuleDesign,
    SurveyRespondent,
    SurveyTrend,
  ],
  providers: [ServiceUsersApi],
  templateUrl: './survey-profile.html',
  styleUrls: ['../care/service-user-spacing.css', '../care/care-shared.css'],
  host: { class: 'module-page', '[class.operations-page]': '!sample()' },
})
export class SurveyProfile {
  private readonly route = inject(ActivatedRoute);
  protected readonly api = inject(ServiceUsersApi);
  protected readonly demo = inject(SurveyDemo);
  private readonly params = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  protected readonly id = computed(() => this.params().get('id') ?? '');
  protected readonly home = ['/manage/clients', SAMPLE_PROFILE, 'surveys'];
  protected readonly sample = computed(() => this.id() === SAMPLE_PROFILE);
  protected readonly form = computed(() => this.query().has('assignment'));
  protected readonly realClient = computed(() =>
    this.api.selected()?.id === this.id() ? this.api.selected() : null,
  );
  protected readonly history = computed(() =>
    this.demo.responses().filter((item) => item.sampleProfile && item.audience !== 'Staff'),
  );
  protected readonly service = computed(() =>
    this.history().filter((item) => item.audience === 'Service Users' && item.score !== null),
  );
  protected readonly family = computed(() =>
    this.history().filter((item) => item.audience === 'Family / Advocates'),
  );
  protected readonly actions = computed(() => this.history().filter((item) => item.action));
  protected readonly latest = computed(() => this.service()[0]);
  protected readonly series = computed(() =>
    this.service()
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
      if (id && !this.sample()) {
        this.api.scope();
        untracked(() => void this.api.detail(id));
      }
    });
  }
}
