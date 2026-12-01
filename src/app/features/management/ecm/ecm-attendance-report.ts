import type { VisitMonitoring } from './ecm-attendance-monitoring';

export interface AttendanceAction {
  id: string;
  at: string;
  actor: string;
  action: string;
  note: string;
  outcome: string;
}

export type FollowUpStatus = 'open' | 'recorded' | 'none';

export interface HistoryVisit {
  id: string;
  clientName: string;
  clientId: string;
  callName: string;
  startsAt: string;
  endsAt: string;
  monitoring: VisitMonitoring;
  actions: AttendanceAction[];
  followUp: FollowUpStatus;
  address?: string;
  priority?: string;
  staffContacts?: Record<string, string>;
  evidence?: AttendanceAction[];
}

export interface AttendanceReport {
  company_id: string;
  timezone: string;
  start: string;
  end: string;
  asOf: string;
  visits: HistoryVisit[];
}

export const followUpLabels: Record<FollowUpStatus, string> = {
  open: 'Open case',
  recorded: 'Recorded',
  none: 'None',
};

export function saveAttendanceFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function attendanceDifference(minutes: number): string {
  if (!minutes) return 'At planned time';
  return `${Math.abs(minutes)} min ${minutes < 0 ? 'early' : 'late'}`;
}
