import { RotaVisit, addDays, londonInstant, visitAttendance } from '../rota/rota.models';

export type MonitoringState =
  | 'upcoming'
  | 'early'
  | 'on-time'
  | 'in-progress'
  | 'slightly-late'
  | 'critically-late'
  | 'missing-check-in'
  | 'missing-check-out'
  | 'unallocated'
  | 'completed'
  | 'confirmed-missed'
  | 'timing-unavailable';

export type ArrivalState = 'early' | 'on-time' | 'slightly-late' | 'critically-late';

export interface AttendanceLocation {
  latitude: number | null;
  longitude: number | null;
  accuracyMetres: number | null;
  state: 'verified' | 'outside-permitted-distance' | 'missing' | 'unverified';
  distanceMetres: number | null;
  permittedMetres: number | null;
  referenceLatitude?: number | null;
  referenceLongitude?: number | null;
  reason?: string | null;
}

export interface WorkerMonitoring {
  manualCorrection?: boolean;
  originalAttendance?: {
    checkInAt: string;
    checkOutAt: string | null;
    checkInLocation: AttendanceLocation | null;
    checkOutLocation: AttendanceLocation | null;
  };
  personId: string | null;
  name: string | null;
  checkInAt: string | null;
  checkOutAt: string | null;
  arrivalOffsetMinutes: number | null;
  actualMinutes: number | null;
  arrival: ArrivalState | null;
  state: MonitoringState;
  checkInLocation: AttendanceLocation | null;
  checkOutLocation: AttendanceLocation | null;
}

export interface VisitMonitoring {
  state: MonitoringState;
  plannedMinutes: number | null;
  concerns: string[];
  workers: WorkerMonitoring[];
}

export type MonitoredVisit = RotaVisit & {
  startsAt?: string;
  endsAt?: string;
  monitoring?: VisitMonitoring;
};

type TimingRules = {
  earlyMinutes?: number;
  lateMinutes: number;
  riskMinutes: number;
  missedMinutes: number;
};

export const monitoringStates = {
  upcoming: { label: 'Upcoming', tone: 'blue', rank: 4 },
  early: { label: 'Early', tone: 'pink', rank: 3 },
  'on-time': { label: 'On time', tone: 'green', rank: 3 },
  'in-progress': { label: 'Care in progress', tone: 'green', rank: 3 },
  'slightly-late': { label: 'Slightly late', tone: 'amber', rank: 2 },
  'critically-late': { label: 'Critically late', tone: 'red', rank: 1 },
  'missing-check-in': { label: 'Missing check-in', tone: 'red', rank: 0 },
  'missing-check-out': { label: 'Missing check-out', tone: 'red', rank: 0 },
  unallocated: { label: 'Unallocated', tone: 'red', rank: 1 },
  completed: { label: 'Completed', tone: 'teal', rank: 5 },
  'confirmed-missed': { label: 'Confirmed missed', tone: 'red', rank: 0 },
  'timing-unavailable': { label: 'Timing unavailable', tone: 'red', rank: 0 },
} as const satisfies Record<MonitoringState, { label: string; tone: string; rank: number }>;

export function arrivalOffsetLabel(offset: number | null): string {
  if (offset === null) return '';
  if (offset === 0) return 'On schedule';
  return `${Math.abs(offset)} min ${offset < 0 ? 'early' : 'late'}`;
}

export function monitoringNeedsAttention(monitoring: VisitMonitoring): boolean {
  return monitoring.concerns.length > 0 || monitoringStates[monitoring.state].rank <= 2;
}

export function monitoringInProgress(monitoring: VisitMonitoring): boolean {
  return monitoring.workers.some(
    (worker) => !!worker.checkInAt && !worker.checkOutAt && worker.state !== 'missing-check-out',
  );
}

export function monitoringHasOpenAttendance(monitoring: VisitMonitoring): boolean {
  return monitoring.workers.some((worker) => !!worker.checkInAt && !worker.checkOutAt);
}

export const locationStates: Record<AttendanceLocation['state'], string> = {
  verified: 'Within permitted distance',
  'outside-permitted-distance': 'Outside permitted distance',
  missing: 'GPS missing',
  unverified: 'GPS unverified',
};

export function hasAttendanceCoordinates(
  location: AttendanceLocation | null,
): location is AttendanceLocation & { latitude: number; longitude: number } {
  return (
    location !== null &&
    typeof location.latitude === 'number' &&
    Number.isFinite(location.latitude) &&
    Math.abs(location.latitude) <= 90 &&
    typeof location.longitude === 'number' &&
    Number.isFinite(location.longitude) &&
    Math.abs(location.longitude) <= 180
  );
}

function offsetMinutes(delta: number): number {
  return Math.trunc(delta / 60000);
}

export function visitMonitoring(
  visit: MonitoredVisit,
  now: number,
  rules: TimingRules,
  name: (personId: string) => string,
): VisitMonitoring {
  if (visit.monitoring?.workers.length) return visit.monitoring;

  const startsAt = visit.startsAt || londonInstant(visit.date, visit.start);
  const endsAt =
    visit.endsAt ||
    londonInstant(visit.end > visit.start ? visit.date : addDays(visit.date, 1), visit.end);
  const start = startsAt ? Date.parse(startsAt) : NaN;
  const finish = endsAt ? Date.parse(endsAt) : NaN;
  const plannedMinutes =
    Number.isFinite(start) && Number.isFinite(finish) && finish >= start
      ? offsetMinutes(finish - start)
      : null;
  const tolerance = visit.timeSensitive ? (visit.toleranceMinutes ?? 0) : null;
  const early = tolerance ?? rules.earlyMinutes ?? 5;
  const critical = (tolerance ?? 0) + rules.riskMinutes;
  const missing = (tolerance ?? 0) + rules.missedMinutes;
  const arrivalState = (delta: number): ArrivalState => {
    if (delta < -early * 60000) return 'early';
    if (delta >= critical * 60000) return 'critically-late';
    const late =
      tolerance === null ? delta >= rules.lateMinutes * 60000 : delta > tolerance * 60000;
    return late ? 'slightly-late' : 'on-time';
  };
  const elapsed = Number.isFinite(start) ? now - start : null;
  const elapsedState = elapsed === null ? null : arrivalState(elapsed);
  const waitingState =
    elapsed === null
      ? 'timing-unavailable'
      : elapsed >= missing * 60000
        ? 'missing-check-in'
        : elapsedState === 'early' || elapsedState === 'on-time'
          ? 'upcoming'
          : (elapsedState ?? 'upcoming');
  const assigned = [...new Set(visit.staffIds)];
  const slots = Math.max(1, visit.carers || 0, assigned.length);
  const workers = Array.from({ length: slots }, (_, index): WorkerMonitoring => {
    const personId = assigned[index] ?? null;
    const attendance = personId ? visitAttendance(visit, personId) : undefined;
    const checkInAt =
      attendance?.start && Date.parse(attendance.start) <= now ? attendance.start : null;
    const checkOutAt =
      checkInAt && attendance?.end && Date.parse(attendance.end) <= now ? attendance.end : null;
    const delta = checkInAt && Number.isFinite(start) ? Date.parse(checkInAt) - start : null;
    const arrivalOffsetMinutes = delta === null ? null : offsetMinutes(delta);
    const arrival = delta === null ? null : arrivalState(delta);
    const actualMinutes =
      checkInAt && checkOutAt
        ? Math.max(0, offsetMinutes(Date.parse(checkOutAt) - Date.parse(checkInAt)))
        : null;
    const state = checkOutAt
      ? 'completed'
      : checkInAt
        ? Number.isFinite(finish) && now >= finish
          ? 'missing-check-out'
          : now >= start
            ? 'in-progress'
            : (arrival ?? 'timing-unavailable')
        : personId
          ? waitingState
          : 'unallocated';
    return {
      personId,
      name: personId ? name(personId) : null,
      checkInAt,
      checkOutAt,
      arrivalOffsetMinutes,
      actualMinutes,
      arrival,
      state,
      checkInLocation: null,
      checkOutLocation: null,
    };
  });
  const partial =
    workers.some((worker) => worker.checkInAt) && workers.some((worker) => !worker.checkInAt);
  const concerns = visit.monitoring?.concerns ?? [
    ...(partial ? ['Waiting for another required carer to check in.'] : []),
    ...(workers.some((worker) => worker.state === 'missing-check-out')
      ? ['Check-out overdue']
      : []),
  ];
  const state = workers.reduce<MonitoringState>(
    (worst, worker) =>
      monitoringStates[worker.state].rank < monitoringStates[worst].rank ? worker.state : worst,
    'completed',
  );
  return { state: visit.monitoring?.state ?? state, plannedMinutes, concerns, workers };
}
