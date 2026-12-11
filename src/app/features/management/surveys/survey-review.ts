import { CompanyAccessService } from '../../../core/access/company-access.service';
import { SurveyApi, surveyError } from './survey-api';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { SurveyAnswers } from './survey-answers';
import {
  ACTION_TYPES,
  ActionPlan,
  surveyDate,
  emptyAction,
  Response,
  THEMES,
} from './survey-models';

const TABS = [
  'All Responses',
  'Needs Action',
  'In Progress',
  'Resolved',
  'Compliments',
  'Safeguarding',
  'Service Improvement',
];
const PAGE_SIZE = 7;

@Component({
  selector: 'cv-survey-review',
  imports: [DatePipe, FormsModule, RouterLink, SurveyAnswers],
  templateUrl: './survey-review.html',
})
export class SurveyReview {
  protected readonly api = inject(SurveyApi);
  protected readonly access = inject(CompanyAccessService);
  protected readonly tabs = TABS;
  protected readonly locations = this.api.locations;
  protected readonly themes = THEMES;
  protected readonly types = ACTION_TYPES;
  protected readonly busy = signal(false);
  private readonly route = inject(ActivatedRoute);
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  protected readonly tab = signal('All Responses');
  protected readonly period = signal('');
  protected readonly location = signal('');
  protected readonly survey = signal('');
  protected readonly sentiment = signal('');
  protected readonly theme = signal('');
  protected readonly search = signal('');
  protected readonly oldestFirst = signal(false);
  protected readonly page = signal(1);
  protected readonly selectedId = signal('');
  protected readonly history = signal(false);
  protected readonly showTheme = signal(false);
  protected readonly action = signal<ActionPlan>(emptyAction(THEMES[0]));
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly baseRows = computed(() =>
    this.api
      .responses()
      .filter(
        (item) =>
          (!this.period() || item.date >= surveyDate(-Number(this.period()))) &&
          (!this.location() || this.location() === item.location) &&
          (!this.survey() || this.survey() === item.surveyId) &&
          (!this.sentiment() || this.sentiment() === item.sentiment) &&
          (!this.theme() || this.theme() === item.theme) &&
          (!this.search() ||
            [item.title, item.message, item.id, item.audience]
              .join(' ')
              .toLowerCase()
              .includes(this.search().trim().toLowerCase())),
      ),
  );
  protected readonly filtered = computed(() => {
    const rows = this.group(this.baseRows(), this.tab());
    return this.oldestFirst() ? [...rows].reverse() : rows;
  });
  protected readonly count = computed(() => this.filtered().length);
  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.count() / PAGE_SIZE)));
  protected readonly first = computed(
    () => (Math.min(this.page(), this.pageCount()) - 1) * PAGE_SIZE,
  );
  protected readonly visible = computed(() =>
    this.filtered().slice(this.first(), this.first() + PAGE_SIZE),
  );
  protected readonly selected = computed(
    () => this.filtered().find((item) => item.id === this.selectedId()) ?? this.visible()[0],
  );
  protected readonly metrics = computed(() => {
    const rows = this.api.responses();
    return [
      { label: 'Total Responses', value: rows.length, icon: 'forum', tone: 'blue' },
      {
        label: 'Positive',
        value: rows.filter((item) => item.sentiment === 'Positive').length,
        icon: 'thumb_up',
        tone: 'green',
      },
      {
        label: 'Neutral',
        value: rows.filter((item) => item.sentiment === 'Neutral').length,
        icon: 'sentiment_neutral',
        tone: 'purple',
      },
      {
        label: 'Negative',
        value: rows.filter((item) => item.sentiment === 'Negative').length,
        icon: 'sentiment_dissatisfied',
        tone: 'red',
      },
      {
        label: 'Needs Action',
        value: this.group(rows, 'Needs Action').length,
        icon: 'warning',
        tone: 'amber',
      },
      {
        label: 'In Progress',
        value: this.group(rows, 'In Progress').length,
        icon: 'schedule',
        tone: 'blue',
      },
      {
        label: 'Overdue Actions',
        value: rows.filter(
          (item) => item.status === 'In Progress' && item.action && item.action.due < surveyDate(),
        ).length,
        icon: 'flag',
        tone: 'red',
      },
    ];
  });

  constructor() {
    effect(() => {
      const query = this.query();
      const theme = query.get('theme') ?? '';
      const response = query.get('response') ?? '';
      untracked(() => {
        this.theme.set(theme);
        this.showTheme.set(!!theme);
        this.tab.set('All Responses');
        this.select(response);
        const index = this.filtered().findIndex((item) => item.id === response);
        this.page.set(index < 0 ? 1 : Math.floor(index / PAGE_SIZE) + 1);
      });
    });
    effect(() => {
      const row = this.selected();
      untracked(() => {
        const plan = emptyAction(row?.theme ?? THEMES[0]);
        if (row?.escalated) {
          plan.owner = row.suggestedOwner ?? '';
          plan.priority = 'High';
        }
        this.action.set(row?.action ? structuredClone(row.action) : plan);
        this.error.set('');
        this.history.set(false);
      });
    });
  }

  protected group(rows: Response[], tab: string): Response[] {
    if (tab === 'All Responses') return rows;
    if (tab === 'Compliments') return rows.filter((item) => item.action?.type === 'Compliment');
    if (tab === 'Safeguarding')
      return rows.filter((item) => item.action?.type === 'Safeguarding Concern');
    if (tab === 'Service Improvement') return rows.filter((item) => item.action?.type === tab);
    return rows.filter((item) => item.status === tab);
  }

  protected displayEnd(): number {
    return this.first() + this.visible().length;
  }

  protected reset(): void {
    this.page.set(1);
    this.select('');
  }

  protected pageTo(page: number): void {
    this.page.set(page);
    this.select('');
  }

  protected select(id: string): void {
    this.selectedId.set(id);
    this.notice.set('');
  }

  protected change<K extends keyof ActionPlan>(key: K, value: ActionPlan[K]): void {
    this.action.update((action) => ({ ...action, [key]: value }));
    this.error.set('');
    this.notice.set('');
  }

  protected async commit(intent: 'assign' | 'resolve' | 'qip'): Promise<void> {
    const row = this.selected();
    if (!row || !this.api.canPlan() || this.busy()) return;
    const goal = this.action();
    if (intent !== 'resolve' && (!goal.notes.trim() || !goal.due)) {
      this.error.set('Enter an action description and due date before saving.');
      return;
    }
    const action = { ...goal, qip: intent === 'qip' || goal.qip };
    const event =
      intent === 'resolve'
        ? 'Marked resolved'
        : intent === 'qip'
          ? 'Linked to the Quality Improvement Plan'
          : 'Action assigned';
    this.busy.set(true);
    try {
      await this.api.plan(row, action, intent);
    } catch (error) {
      this.error.set(surveyError(error, 'Could not save the action.'));
      return;
    } finally {
      this.busy.set(false);
    }
    this.notice.set(event + '.');
  }

  protected face(sentiment: Response['sentiment']): string {
    return { Positive: '🙂', Neutral: '😐', Negative: '🙁', Unrated: '💬' }[sentiment];
  }
}
