import type { DirectoryUser } from '../clients/service-users-api.service';
import type { MedicationMarReport, MedicationRead } from './medication.generated';
import { CompanyDatePipe } from '../../../shared/pipes/company-date.pipe';
import { witnessLabel } from './medication-witness-label';

export const marColors: Record<string, string> = {
  G: 'E2F5E8',
  R: 'FEE8E7',
  O: 'FFEAD5',
  N: 'FFEAD5',
  A: 'DDF0FE',
  NR: 'F2E9FB',
  '?': 'FFF2C2',
  '–': 'EFF4F7',
  P: 'FFFFFF',
};

export function monthLabel(month: string) {
  return new Intl.DateTimeFormat('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(month + '-01'));
}

export function marFilename(name: string, period?: Pick<MedicationMarReport, 'month' | 'sheet'>) {
  const client =
    name
      .normalize('NFC')
      .replace(/[^\p{L}\p{N}\p{M}-]+/gu, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 80) || 'Client';
  return period
    ? ['MAR', client, monthLabel(period.month).replace(' ', '_'), period.sheet].join('_')
    : 'MAR_' + client + '_Full_history';
}

export function marExport(
  report: MedicationMarReport,
  person: DirectoryUser,
  prescriptions: ReadonlyArray<Pick<MedicationRead, 'id' | 'support'>>,
) {
  const format = new CompanyDatePipe();
  const day = (date: string) => format.transform(date, report.timezone, 'date');
  const stamp = (date?: string | null) => (date ? format.transform(date, report.timezone) : '');
  const support = new Map(prescriptions.map((m) => [m.id, m.support]));
  const info = [
    ['Service user', person.name],
    ['Date of birth', day(person.file?.details?.['dob'] ?? '')],
    [
      'GP practice',
      person.overview?.mar_header?.gp_practice ||
        person.overview?.primary_gp?.name ||
        person.file?.details?.['gp'] ||
        'Not recorded',
    ],
    [
      'Medicines allergy status',
      person.file?.sections?.['allergies']?.['allergy_status'] || 'Not recorded',
    ],
  ];
  const legend = [
    ...report.codes.filter((c) => c.outcome).map((c) => [c.code, c.label]),
    ['?', 'Due, outcome unrecorded'],
    ['P', 'Scheduled, not yet due'],
    ['–', 'No dose scheduled'],
  ];
  const staff = report.staff.map((s, i) => {
    const key = s.initials || 'ID-' + s.id;
    return { key, short: key.length > 4 ? '#' + (i + 1) : key, name: s.name, role: s.role || '' };
  });
  const keys = new Map(staff.map((s) => [s.key, s.short]));
  const symbols = { not_applicable: '–', pending: 'P', unrecorded: '?', recorded: '?' };
  const recorded = new Set<number>();
  const calendar: { medicine: string; support: string; time: string; cells: string[] }[] = [];
  const entries: string[][] = [];
  for (const m of report.prescriptions) {
    const name = [m.name, m.strength].filter(Boolean).join(' ');
    const end = m.discontinuedAt
      ? 'Stopped ' + day(m.discontinuedAt)
      : m.end
        ? day(m.end)
        : 'Ongoing';
    const details = {
      medicine: [name, m.dose + ', ' + m.route, 'Starts ' + day(m.start) + ' | ' + end].join('\n'),
      support: support.get(m.id) || 'Not recorded',
    };
    function add(
      date: string,
      time: string,
      e: NonNullable<(typeof m.slots)[number]['cells'][number]['administration']>,
    ) {
      const authority = e.covertAuthorityRecord;
      entries.push([
        date,
        time,
        name,
        e.outcome,
        e.doseUnits ?? '',
        stamp(e.actualAt),
        e.staffInitials || 'ID-' + e.staffId,
        e.staffName,
        e.reason,
        e.response,
        authority
          ? authority.decisionReference + ' · v' + authority.revision
          : e.covert
            ? 'Covert · authority not linked'
            : '',
        witnessLabel(e.witnessEvidence),
        stamp(e.witnessEvidence?.attestedAt),
      ]);
    }
    for (const slot of m.slots) {
      const cells = slot.cells.map((cell, i) => {
        const entry = cell.administration;
        if (!entry) return symbols[cell.state];
        recorded.add(i);
        add(cell.date, slot.scheduledTime, entry);
        const key = entry.staffInitials || 'ID-' + entry.staffId;
        return entry.code + '\n' + (keys.get(key) || key);
      });
      calendar.push({ ...details, time: slot.scheduledTime, cells });
    }
    if (!m.slots.length)
      calendar.push({
        ...details,
        cells: [],
        time:
          m.frequency === 'PRN'
            ? [
                'As required (PRN)',
                m.prnIndication,
                m.prnMax && 'Max ' + m.prnMax + ' units in 24 hours',
                m.prnInterval && 'Minimum interval ' + m.prnInterval + ' hours',
              ]
                .filter(Boolean)
                .join(' · ')
            : 'No schedule recorded',
      });
    for (const e of m.prnAdministrations) add(e.date, 'PRN ' + e.time, e);
  }
  entries.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
  const notes = entries
    .filter((e) => e[3] !== 'Given' || e[8] || e[9])
    .map((e) =>
      [day(e[0]) + ', ' + e[1], e[2], [e[3], e[8], e[9]].filter(Boolean).join(' · '), e[6]].join(
        ' | ',
      ),
    );
  return {
    info,
    calendar,
    legend,
    staff,
    recorded,
    entries,
    notes,
    report,
    provider: person.overview?.mar_header?.provider || '',
    month: monthLabel(report.month),
    snapshot: stamp(report.as_of),
    category: {
      standard: 'Standard medications',
      controlled: 'Controlled drugs',
      all: 'All medications',
    }[report.sheet],
    headings: [
      'Medicine / dose / route',
      'Support level',
      'Call / time',
      ...report.dates.map((d) => String(Number(d.slice(-2)))),
    ],
    columns: [
      'MAR date',
      'Slot',
      'Medicine',
      'Outcome',
      'Units',
      'Actual time',
      'Initials / ID',
      'Staff',
      'Reason',
      'Response',
      'Covert authority',
      'Witness',
      'Attested',
    ],
  };
}
export type MarExport = ReturnType<typeof marExport>;
