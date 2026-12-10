import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { londonDate, minutes } from '../rota/rota.models';
import {
  EcmBoardRow,
  EcmBoardVisit,
  recordedWorkerLocations,
  visitRowTone,
} from './ecm-board-views';
import {
  arrivalOffsetLabel,
  monitoringStates,
  WorkerMonitoring,
} from './ecm-attendance-monitoring';

const windows: Record<string, [number, number]> = {
  all: [0, 24],
  morning: [0, 12],
  afternoon: [12, 18],
  evening: [18, 24],
};

const ukTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

@Component({
  selector: 'cv-ecm-live-timeline',
  templateUrl: './ecm-live-timeline.html',
  styleUrls: ['./ecm-attendance-colours.css', './ecm-live-timeline.css'],
})
export class EcmLiveTimeline {
  readonly rows = input.required<EcmBoardRow[]>();
  readonly date = input.required<string>();
  readonly now = input.required<number>();
  readonly timeframe = input('all');
  readonly open = output<EcmBoardVisit>();
  protected readonly zoom = signal(128);
  private readonly timeline = viewChild<ElementRef<HTMLDivElement>>('timeline');
  private scrolledRange = '';
  protected readonly narrower = (value: number) => Math.max(96, value - 32);
  protected readonly wider = (value: number) => Math.min(192, value + 32);
  protected readonly monitoringStates = monitoringStates;
  protected readonly arrivalLabel = arrivalOffsetLabel;
  protected readonly visitRowTone = visitRowTone;
  protected readonly hourWindow = computed(() => windows[this.timeframe()] ?? windows['all']);
  protected readonly hours = computed(() => {
    const [start, end] = this.hourWindow();
    return Array.from(
      { length: end - start },
      (_, offset) => String(start + offset).padStart(2, '0') + ':00',
    );
  });
  protected readonly clockPosition = computed(() => {
    if (londonDate(new Date(this.now())) !== this.date()) return null;
    const [from, to] = this.hourWindow();
    const at = minutes(ukTime.format(this.now()));
    return at >= from * 60 && at < to * 60 ? (100 * (at - from * 60)) / ((to - from) * 60) : null;
  });
  protected readonly groups = computed(() => {
    const [first, last] = this.hourWindow().map((hour) => hour * 60);
    const visibleMinutes = last - first;
    const minimumCardMinutes = Math.ceil((140 / this.zoom()) * 60);
    const groups = new Map<
      string,
      {
        id: string;
        name: string;
        lanes: number;
        laneHeight: number;
        visits: { row: EcmBoardRow; left: number; width: number; lane: number }[];
      }
    >();
    const days = this.date();
    const ordered = [...this.rows()].sort(
      (a, b) =>
        a.v.clientName.localeCompare(b.v.clientName) ||
        a.v.date.localeCompare(b.v.date) ||
        a.v.start.localeCompare(b.v.start),
    );
    const laneEnds = new Map<string, number[]>();
    for (const row of ordered) {
      const begin = row.v.date === days ? minutes(row.v.start) : 0;
      const finish =
        minutes(row.v.end) + (row.v.date === days && row.v.end <= row.v.start ? 1440 : 0);
      if (finish <= first || begin >= last) continue;
      const actualStart = Math.max(begin, first);
      const actualEnd = Math.min(finish, last);
      const graphicEnd = Math.min(last, Math.max(actualStart + minimumCardMinutes, actualEnd));
      const id = row.v.clientId;
      const group = groups.get(id) ?? {
        id,
        name: row.v.clientName,
        lanes: 0,
        laneHeight: 116,
        visits: [],
      };
      const occupied = laneEnds.get(id) ?? [];
      let lane = occupied.findIndex((endsAt) => endsAt <= actualStart);
      if (lane === -1) lane = occupied.length;
      occupied[lane] = graphicEnd;
      group.lanes = occupied.length;
      group.laneHeight = Math.max(group.laneHeight, 48 + row.monitoring.workers.length * 64);
      group.visits.push({
        row,
        left: (100 * (actualStart - first)) / visibleMinutes,
        width: (100 * (graphicEnd - actualStart)) / visibleMinutes,
        lane,
      });
      laneEnds.set(id, occupied);
      groups.set(id, group);
    }
    return [...groups.values()];
  });

  constructor() {
    afterRenderEffect(() => {
      const track = this.timeline()?.nativeElement;
      const range = this.date() + ':' + this.timeframe();
      const firstCard = this.groups().reduce(
        (minimum, group) =>
          group.visits.reduce((value, card) => Math.min(value, card.left), minimum),
        100,
      );
      if (!track) {
        this.scrolledRange = '';
        return;
      }
      if (firstCard === 100 || this.scrolledRange === range) return;
      this.scrolledRange = range;
      track.scrollLeft = Math.max(0, this.zoom() * ((this.hours().length * firstCard) / 100 - 1));
    });
  }

  protected actual(value: string | null): string {
    return value ? ukTime.format(new Date(value)) : '—';
  }

  protected workerName(worker: WorkerMonitoring): string {
    return worker.name || (worker.personId ? 'Care worker' : 'Unallocated');
  }

  protected cardLabel(row: EcmBoardRow): string {
    const { v, monitoring } = row;
    return [
      v.clientName,
      v.callName,
      `planned ${v.start} to ${v.end}`,
      monitoringStates[monitoring.state].label,
      ...monitoring.workers.map((worker) => {
        const arrival = this.arrivalLabel(worker.arrivalOffsetMinutes);
        return [
          this.workerName(worker),
          `in ${this.actual(worker.checkInAt)}, out ${this.actual(worker.checkOutAt)}`,
          ...(arrival && worker.arrival ? [`arrival ${arrival}`] : []),
          this.attendanceSourceLabel(worker),
        ].join(', ');
      }),
    ].join('. ');
  }

  protected attendanceSourceLabel(worker: WorkerMonitoring): string {
    if (worker.manualCorrection && (worker.checkInAt || worker.checkOutAt))
      return 'Manually verified';
    const locations = recordedWorkerLocations(worker);
    if (!locations.length) return 'GPS awaiting attendance';
    if (locations.some((value) => value?.state === 'outside-permitted-distance'))
      return 'GPS outside permitted distance';
    if (locations.some((value) => !value || value.state !== 'verified')) return 'GPS needs review';
    return 'GPS verified';
  }
}
