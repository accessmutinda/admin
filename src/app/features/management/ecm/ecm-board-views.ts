import {
  MonitoredVisit,
  VisitMonitoring,
  MonitoringState,
  WorkerMonitoring,
  monitoringStates,
} from './ecm-attendance-monitoring';

export type EcmBoardView = 'live' | 'exceptions' | 'double-up' | 'timeline';
export type EcmBand =
  | 'all'
  | 'progress'
  | 'early'
  | 'slightly-late'
  | 'late'
  | 'completed'
  | 'critical'
  | 'incomplete'
  | 'late-high-risk'
  | 'confirmed-missed'
  | 'escalated';
export type EscalationStatus = 'Not raised' | 'Raised' | 'Resolved';

export type EcmBoardVisit = MonitoredVisit & {
  exceptionSummary?: { escalationStatus: EscalationStatus | null; noteCount: number };
};

export interface EcmBoardRow {
  v: EcmBoardVisit;
  monitoring: VisitMonitoring;
}

export const boardViews: Record<
  EcmBoardView,
  { title: string; description: string; register: string }
> = {
  live: {
    title: 'Live Visits / ECM',
    description: 'Monitor scheduled visits, worker attendance and location verification.',
    register: 'Live visit register',
  },
  exceptions: {
    title: 'Late, Early & Missed Visits',
    description: 'Review arrival exceptions and follow up missed attendance.',
    register: 'Attendance exceptions',
  },
  'double-up': {
    title: 'Double-up & High-Risk Visits',
    description: 'Monitor both care workers and prioritise visits with higher care needs.',
    register: 'Double-up and high-risk visits',
  },
  timeline: {
    title: 'All-Day Live Board',
    description: 'See the day’s planned and actual visits by service user.',
    register: 'Service-user timeline',
  },
};

export const lateVisitStates: readonly MonitoringState[] = [
  'critically-late',
  'missing-check-in',
  'missing-check-out',
  'confirmed-missed',
];

export function visitHasState({ monitoring }: EcmBoardRow, state: MonitoringState): boolean {
  return (
    monitoring.state === state ||
    (state !== 'completed' &&
      monitoring.workers.some((worker) => worker.state === state || worker.arrival === state))
  );
}

export function visitRowTone(row: EcmBoardRow) {
  const state = row.monitoring.state;
  if (state === 'in-progress' || state === 'on-time' || state === 'completed') {
    if (visitHasState(row, 'critically-late')) return 'red';
    if (visitHasState(row, 'slightly-late')) return 'amber';
    if (visitHasState(row, 'early')) return 'pink';
  }
  return monitoringStates[state].tone;
}

export function recordedLocations({ monitoring }: EcmBoardRow) {
  return monitoring.workers.flatMap(recordedWorkerLocations);
}

export function recordedWorkerLocations(worker: WorkerMonitoring) {
  if (worker.manualCorrection) return [];
  return [
    ...(worker.checkInAt ? [worker.checkInLocation] : []),
    ...(worker.checkOutAt ? [worker.checkOutLocation] : []),
  ];
}
