import { Component, computed, input } from '@angular/core';

export interface ChartPoint {
  label: string;
  value: number | null;
}
export const PALETTE = ['#087fce', '#8259d9', '#209566', '#e39d24', '#d54257', '#677b91'];

@Component({
  selector: 'cv-survey-trend',
  template: `
    <div class="trend" role="img" [attr.aria-label]="description()">
      <svg viewBox="0 0 440 145" preserveAspectRatio="none" aria-hidden="true">
        @for (y of [20, 45, 70, 95, 120]; track y) {
          <line x1="5" [attr.y1]="y" x2="435" [attr.y2]="y" stroke="#dce9f2" />
        }
        @if (area()) {
          <polygon [attr.points]="area()" fill="#dcedfc" />
        }
        <path
          [attr.d]="line()"
          fill="none"
          stroke="#0074ce"
          stroke-width="3"
          vector-effect="non-scaling-stroke"
        />
        @for (point of coordinates(); track $index) {
          @if (point.y !== null) {
            <circle
              [attr.cx]="point.x"
              [attr.cy]="point.y"
              r="4"
              fill="white"
              stroke="#0074ce"
              stroke-width="2"
              vector-effect="non-scaling-stroke"
            >
              <title>{{ point.label }} · {{ point.value }}{{ unit() }}</title>
            </circle>
          }
        }
      </svg>
      <div class="trend-labels" aria-hidden="true">
        @for (point of points(); track $index) {
          <span>{{ point.label }}</span>
        }
      </div>
    </div>
  `,
})
export class SurveyTrend {
  readonly points = input.required<ChartPoint[]>();
  readonly max = input(5);
  readonly unit = input('');
  protected readonly coordinates = computed(() =>
    this.points().map((point, index, list) => ({
      ...point,
      x: list.length <= 1 ? 220 : 12 + (416 * index) / (list.length - 1),
      y:
        point.value === null
          ? null
          : 120 - 100 * Math.max(0, Math.min(1, point.value / this.max())),
    })),
  );
  protected readonly line = computed(() =>
    this.coordinates()
      .map((point, index, points) =>
        point.y === null
          ? ''
          : (index && points[index - 1].y !== null ? 'L' : 'M') + point.x + ',' + point.y,
      )
      .join(' '),
  );
  protected readonly area = computed(() => {
    const points = this.coordinates();
    if (points.length < 2 || points.some((point) => point.y === null)) return '';
    return (
      points[0].x +
      ',120 ' +
      points.map((point) => point.x + ',' + point.y).join(' ') +
      ' ' +
      points.at(-1)!.x +
      ',120'
    );
  });
  protected readonly description = computed(() =>
    this.points().some((point) => point.value !== null)
      ? this.points()
          .map(
            (point) =>
              point.label +
              ' ' +
              (point.value === null ? 'no scored responses' : point.value + this.unit()),
          )
          .join(', ')
      : 'No responses for this period',
  );
}
