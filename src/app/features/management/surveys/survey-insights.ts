import { Component, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  AUDIENCES,
  demoDate,
  LOCATIONS,
  Response,
  SAMPLE_PROFILE,
  STAFF_SURVEY,
  SurveyDemo,
  THEMES,
} from './survey-demo';
import { PALETTE, SurveyTrend } from './survey-charts';

const FEATURES = [
  { label: 'Easy Read', icon: 'menu_book', detail: 'Short questions with simpler wording.' },
  { label: 'Voice Playback', icon: 'volume_up', detail: 'Listen to spoken questions and answers.' },
  {
    label: 'Emoji Responses',
    icon: 'sentiment_satisfied',
    detail: 'Choose a face to show how you feel.',
  },
  {
    label: 'Picture Choices',
    icon: 'imagesmode',
    detail: 'Use faces and symbols to choose an answer.',
  },
  {
    label: 'Large Text',
    icon: 'format_size',
    detail: 'Read questions and choices in larger text.',
  },
  {
    label: 'High Contrast',
    icon: 'contrast',
    detail: 'Use stronger contrast for text and controls.',
  },
  {
    label: 'Low Sensory Mode',
    icon: 'headphones',
    detail: 'Use calmer colours and fewer visual details.',
  },
];

@Component({
  selector: 'cv-survey-insights',
  imports: [DatePipe, FormsModule, RouterLink, SurveyTrend],
  templateUrl: './survey-insights.html',
})
export class SurveyInsights {
  readonly analytics = input(false);
  protected readonly demo = inject(SurveyDemo);
  protected readonly audiences = AUDIENCES;
  protected readonly locations = LOCATIONS;
  protected readonly profile = SAMPLE_PROFILE;
  protected readonly staff = STAFF_SURVEY;
  protected readonly features = FEATURES;
  protected readonly palette = PALETTE;
  protected readonly period = signal(90);
  protected readonly trendPeriod = signal(30);
  protected readonly audience = signal('');
  protected readonly location = signal('');
  protected readonly filter = signal('');
  protected readonly analyticsRows = computed(() =>
    this.demo
      .responses()
      .filter(
        (item) =>
          item.date >= demoDate(-this.period()) &&
          (!this.audience() || item.audience === this.audience()) &&
          (!this.location() || item.location === this.location()) &&
          (!this.filter() || item.mode === this.filter()),
      ),
  );
  protected readonly overviewRows = computed(() => this.demo.responses().slice(0, 4));
  protected readonly scheduled = computed(() =>
    this.demo
      .assignments()
      .filter((item) => this.demo.assignmentStatus(item) === 'Scheduled')
      .slice(0, 4),
  );
  protected readonly surveyCounts = computed(() =>
    this.audiences.map(
      (audience) => this.demo.surveys().filter((item) => item.audience === audience).length,
    ),
  );
  protected readonly open = computed(
    () => this.demo.responses().filter((item) => item.status !== 'Resolved').length,
  );
  protected readonly needsAction = computed(
    () => this.demo.responses().filter((item) => item.status === 'Needs Action').length,
  );
  protected readonly overdue = computed(
    () =>
      this.demo
        .responses()
        .filter(
          (item) => item.status === 'In Progress' && item.action && item.action.due < demoDate(),
        ).length,
  );
  protected readonly total = computed(() => this.analyticsRows().length);
  protected readonly average = computed(() => this.avg(this.analyticsRows()));
  protected readonly positive = computed(() =>
    this.percent(
      this.analyticsRows().filter((item) => item.sentiment === 'Positive').length,
      this.total(),
    ),
  );
  protected readonly accessibility = computed(() =>
    this.percent(
      this.analyticsRows().filter((item) => item.preferences?.length).length,
      this.total(),
    ),
  );
  protected readonly themeRows = computed(() =>
    THEMES.map((label) => {
      const rows = this.analyticsRows().filter((item) => item.theme === label);
      return { label, count: rows.length, average: this.avg(rows) };
    })
      .filter((item) => item.count)
      .sort((a, b) => a.average - b.average),
  );
  protected readonly audienceRows = computed(() =>
    this.audiences.map((label) => {
      const rows = this.analyticsRows().filter((item) => item.audience === label);
      return {
        label,
        count: rows.length,
        average: this.avg(rows),
        positive: this.percent(
          rows.filter((item) => item.sentiment === 'Positive').length,
          rows.length,
        ),
      };
    }),
  );
  protected readonly sentiments = computed(() =>
    ['Positive', 'Neutral', 'Negative', 'Unrated'].map((label) => ({
      label,
      count: this.analyticsRows().filter((item) => item.sentiment === label).length,
    })),
  );
  protected readonly completionRows = computed(() => {
    const filter = (item: { date: string; audience: string; location: string; mode: string }) =>
      !this.analytics() ||
      (item.date >= demoDate(-this.period()) &&
        (!this.audience() || item.audience === this.audience()) &&
        (!this.location() || item.location === this.location()) &&
        (!this.filter() || item.mode === this.filter()));
    const complete = this.demo.responses().filter(filter);
    const incomplete = this.demo.incomplete().filter(filter);
    return [...this.audiences, 'Overall'].map((label) => {
      const completed = complete.filter(
        (item) => label === 'Overall' || item.audience === label,
      ).length;
      const pending = incomplete.filter(
        (item) => label === 'Overall' || item.audience === label,
      ).length;
      return { label, rate: this.percent(completed, completed + pending) };
    });
  });
  protected readonly featureStats = computed(() =>
    this.features.map((feature) => {
      const rows = this.analytics() ? this.analyticsRows() : this.demo.responses();
      const count = rows.filter((item) => item.preferences?.includes(feature.label)).length;
      return { ...feature, count, percent: this.percent(count, rows.length) };
    }),
  );
  protected readonly trend = computed(() => {
    const rows = this.analytics() ? this.analyticsRows() : this.demo.responses();
    const window = (this.analytics() ? this.period() : this.trendPeriod()) / 6;
    return Array.from({ length: 6 }, (_, index) => {
      const first = demoDate(-Math.round(window * (6 - index)));
      const last = demoDate(-Math.round(window * (5 - index)));
      const selected = rows.filter((item) => item.date > first && item.date <= last);
      return {
        label: new Date(last + 'T12:00:00').toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
        }),
        value: this.analytics() ? this.avg(selected) || null : selected.length,
      };
    });
  });
  protected readonly maxVolume = computed(() =>
    Math.max(10, ...this.trend().map((item) => item.value ?? 0)),
  );
  protected readonly dashboardMetrics = computed(() => [
    ...this.audiences.map((audience, index) => ({
      label: audience === 'Staff' ? 'Staff Surveys' : audience + ' Surveys',
      value: this.surveyCounts()[index],
      icon: ['groups', 'person', 'diversity_3'][index],
      tone: ['blue', 'blue', 'purple'][index],
      note: 'In the survey library',
    })),
    {
      label: 'Open Responses',
      value: this.open(),
      icon: 'chat',
      tone: 'blue',
      note: 'Available for review',
    },
    {
      label: 'Completion Rate',
      value: this.completionRows().at(-1)!.rate + '%',
      icon: 'task_alt',
      tone: 'green',
      note: 'Of started demo surveys',
    },
    {
      label: 'Actions Required',
      value: this.needsAction(),
      icon: 'warning',
      tone: 'red',
      note: this.overdue() + ' overdue actions',
    },
  ]);
  protected readonly analyticMetrics = computed(() => [
    {
      label: 'Total Responses',
      value: this.total(),
      icon: 'groups',
      tone: 'blue',
      note: 'During the selected period',
    },
    {
      label: 'Completion Rate',
      value: this.completionRows().at(-1)!.rate + '%',
      icon: 'task_alt',
      tone: 'green',
      note: 'Of started demo surveys',
    },
    {
      label: 'Overall Satisfaction',
      value: this.total() && this.average() ? this.average().toFixed(2) + ' / 5' : '—',
      icon: 'star',
      tone: 'blue',
      note: 'Scored responses',
    },
    {
      label: 'Positive Sentiment',
      value: this.positive() + '%',
      icon: 'sentiment_satisfied',
      tone: 'green',
      note: 'Based on response scores',
    },
    {
      label: 'Accessibility Usage',
      value: this.accessibility() + '%',
      icon: 'accessibility_new',
      tone: 'purple',
      note: 'Used an accessibility option',
    },
    {
      label: 'Low-Scoring Themes',
      value: this.themeRows().filter((item) => item.average > 0 && item.average < 3.5).length,
      icon: 'warning',
      tone: 'red',
      note: 'Below 3.5 out of 5',
    },
  ]);

  protected name(id: string): string {
    return this.demo.surveys().find((item) => item.id === id)?.title ?? 'Survey';
  }

  protected avg(rows: Response[]): number {
    const scores = rows.flatMap((item) => (item.score === null ? [] : [item.score]));
    return scores.length
      ? Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 100) / 100
      : 0;
  }

  protected percent(numerator: number, total: number): number {
    return total ? Math.round((numerator / total) * 1000) / 10 : 0;
  }

  protected ring(rows: { count: number }[], colors = PALETTE): string {
    const total = rows.reduce((sum, item) => sum + item.count, 0);
    let position = 0;
    return total
      ? 'conic-gradient(' +
          rows
            .map((item, index) => {
              const start = position;
              position += (item.count / total) * 100;
              return colors[index] + ' ' + start + '% ' + position + '%';
            })
            .join(',') +
          ')'
      : '#e4edf3';
  }

  protected exportCsv(): void {
    const rows = [
      ['Survey', 'Audience', 'Location', 'Date', 'Score', 'Sentiment', 'Theme', 'Status'],
      ...this.analyticsRows().map((item) => [
        item.title,
        item.audience,
        item.location,
        item.date,
        item.score ?? '',
        item.sentiment,
        item.theme,
        item.status,
      ]),
    ];
    const csv = rows
      .map((row) =>
        row
          .map(
            (value) =>
              '"' +
              String(value)
                .replace(/^[=+@\-\t\r]/, "'$&")
                .replace(/"/g, '""') +
              '"',
          )
          .join(','),
      )
      .join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'careverity-demo-survey-responses.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  protected print(): void {
    window.print();
  }
}
