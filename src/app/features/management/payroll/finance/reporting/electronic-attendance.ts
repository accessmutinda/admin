import { ChangeDetectionStrategy, Component, signal, ElementRef, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatSelectModule } from '@angular/material/select';
import { CvSelect } from '../../../../../shared/ui/select';
import { CardTonePipe } from '../../../../../shared/ui/card-tone.pipe';
import { AttendanceReport, attendanceTitle } from './attendance-report';
import type { FinanceResult as Row, FinanceReportDefinition } from './finance.generated';

export const bookingTitle = (c: string) =>
  c === 'Status' ? 'Log state' : c === 'Reference' ? 'SU reference' : attendanceTitle(c);
@Component({
  selector: 'cv-electronic-attendance',
  imports: [FormsModule, RouterLink, MatSelectModule, CvSelect, CardTonePipe],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: './electronic-attendance.html',
  styleUrls: ['./attendance-report.css', './electronic-attendance.css'],
})
export class ElectronicAttendance extends AttendanceReport {
  override readonly filters = [
    ['funder', 'Funder', 'groups'],
    ['service', 'Service type', 'layers'],
    ['client', 'Service user', 'person'],
    ['worker', 'Care worker', 'badge'],
    ['status', 'Review status', 'fact_check'],
  ];
  readonly tiles = [
    ['Total Logged Visits', 'Visits with a check-in', 'calendar_month', '#087cf0'],
    ['Ready for Billing', 'All matching logs validated', 'check_circle', '#009966'],
    ['Needs Review', 'Held visits without missing times', 'schedule', '#f28c00'],
    ['Missing Check-in/Out', 'Start or end missing', 'warning', '#e73a65'],
    ['Actual Approved Hours', 'Approved work linked to attendance', 'layers', '#9c45df'],
  ];
  readonly summary = [
    'Service user',
    'SS Ref',
    'Worker',
    'Role',
    'Date',
    'Logged start',
    'Logged end',
    'Actual minutes',
    'Service',
    'Funder',
    'Validation status',
    'Status',
    'Worker reference',
    'Reference',
    'Contract',
    'Charge',
    'Planned start',
    'Planned end',
  ];
  readonly heading = bookingTitle;
  private readonly selectedId = signal('');
  readonly review = viewChild<ElementRef<HTMLElement>>('review');
  showDetails(row: Row) {
    this.select(row);
    this.review()?.nativeElement.focus();
  }
  get current() {
    return this.data.results.find((row) => row.id === this.selectedId()) ?? this.data.results[0];
  }
  get index() {
    return this.data.results.indexOf(this.current);
  }
  select(row: Row) {
    this.selectedId.set(row.id);
  }
  async move(step: number) {
    const neighbor = this.data.results[this.index + step];
    if (neighbor) {
      this.select(neighbor);
      return;
    }
    const page = this.report.page + step;
    await this.report.pageTo(page);
    if (this.report.page !== page || !this.report.result) return;
    const rows = this.data.results;
    if (rows.length) this.select(step > 0 ? rows[0] : rows[rows.length - 1]);
  }
  get canCorrect() {
    const a = this.report.access;
    return (
      a.canPath('/manage/ecm') &&
      a.can('care', 'ecm', 'edit') &&
      a.can('care', 'ecm', 'approve') &&
      !!this.current.values['Booking reference'] &&
      !!this.current.values['ECM worker'] &&
      this.current.actions.includes('correct')
    );
  }
  icon(status: string | null) {
    return status === 'Validated'
      ? 'check_circle'
      : status === 'Invoiced'
        ? 'receipt_long'
        : status === 'Restricted'
          ? 'lock'
          : 'warning';
  }
  override export(format: FinanceReportDefinition['format']) {
    return this.report.exportReport({
      ...this.report.definition('Actual Electronic Attendance'),
      format,
    });
  }
}
