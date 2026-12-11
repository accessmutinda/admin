import { Component, DestroyRef, ViewContainerRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatSelectModule } from '@angular/material/select';
import { CvSelect } from '../../../shared/ui/select';
import { ToastService } from '../../../shared/ui/toast.service';
import { validVacancyDate } from '../recruitment/vacancy-deadline';
import { RosterApi } from './roster-api.service';
import { RotaCall, londonDate } from './rota.models';

export function canStopRecurringPackage(
  service: RosterApi,
  call: RotaCall,
  today: string,
): boolean {
  return (
    service.can('edit') &&
    service.can('archive') &&
    !!call.etag &&
    call.active &&
    !!call.beginsOn &&
    (!call.endsOn || call.endsOn >= today)
  );
}

interface PackageLifecycleData {
  call: RotaCall;
  clientName: string;
  hasUnsavedVisitChanges?: boolean;
}

export function openPackageLifecycle(
  dialogs: MatDialog,
  viewContainerRef: ViewContainerRef,
  data: PackageLifecycleData,
): MatDialogRef<PackageLifecycleDialog, boolean> {
  return dialogs.open<PackageLifecycleDialog, PackageLifecycleData, boolean>(
    PackageLifecycleDialog,
    {
      data,
      viewContainerRef,
      width: '440px',
      maxWidth: 'calc(100vw - 24px)',
      maxHeight: '90dvh',
      panelClass: 'service-user-dialog',
      backdropClass: 'service-user-dialog-backdrop',
    },
  );
}

@Component({
  selector: 'cv-package-lifecycle-dialog',
  imports: [FormsModule, MatDialogModule, MatSelectModule, CvSelect],
  templateUrl: './package-lifecycle-dialog.html',
  styleUrl: './package-lifecycle-dialog.css',
})
export class PackageLifecycleDialog {
  protected readonly data = inject<PackageLifecycleData>(MAT_DIALOG_DATA);
  protected readonly package = this.data.call;
  protected readonly service = inject(RosterApi);
  private readonly dialog = inject<MatDialogRef<PackageLifecycleDialog, boolean>>(MatDialogRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(ToastService);
  protected readonly packageReasons = [
    'Hospitalised',
    'Moved away',
    'Moved into a care home',
    'Deceased',
    'Moved to live with family',
    'Transferred to another care provider',
    'Service user request',
    'Safeguarding-related closure',
    'Funding ended',
    'Other',
  ];
  protected readonly lifecycleError = signal('');
  protected readonly lifecycle = {
    action: 'stop' as 'stop' | 'close' | 'suspend',
    startsOn: '',
    endsOn: '',
    category: '',
    detail: '',
  };

  protected async save(): Promise<void> {
    if (this.service.saving() || !canStopRecurringPackage(this.service, this.package, londonDate()))
      return;
    const scope = this.service.scope();
    const { action, startsOn, endsOn, category, detail } = this.lifecycle;
    if (
      (action !== 'stop' && !validVacancyDate(endsOn)) ||
      (action === 'suspend' && !validVacancyDate(startsOn)) ||
      !category ||
      (category === 'Other' && !detail.trim())
    ) {
      this.lifecycleError.set(
        action === 'stop'
          ? 'Enter a reason for stopping this call.'
          : 'Complete the dates and reason.',
      );
      return;
    }
    this.lifecycleError.set('');
    this.dialog.disableClose = true;
    const error = await this.service.transitionPackage(
      this.package,
      action === 'stop' ? 'close' : action,
      {
        immediate: action === 'stop' ? true : undefined,
        startsOn: action === 'suspend' ? startsOn : undefined,
        endsOn: action === 'stop' ? undefined : endsOn,
        category,
        detail,
      },
    );
    this.dialog.disableClose = false;
    if (this.destroyRef.destroyed || scope !== this.service.scope()) return;
    this.lifecycleError.set(error ?? '');
    if (!error) {
      this.dialog.close(true);
      this.toast.success(
        action === 'stop'
          ? 'Recurring call stopped.'
          : action === 'close'
            ? 'Package closure recorded.'
            : 'Package suspension recorded.',
      );
    }
  }
}
