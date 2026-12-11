import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { CallPackageEditor } from './call-package-editor';
import { CallPackageFields } from './call-package-fields';
import { RotaClient } from './rota.models';

@Component({
  selector: 'cv-new-call-package-dialog',
  imports: [FormsModule, MatDialogModule, CallPackageFields],
  templateUrl: './new-call-package-dialog.html',
  styleUrl: './new-call-package-dialog.css',
})
export class NewCallPackageDialog extends CallPackageEditor {
  protected readonly client = inject<Pick<RotaClient, 'id' | 'name'>>(MAT_DIALOG_DATA);
  private readonly dialog = inject<MatDialogRef<NewCallPackageDialog, boolean>>(MatDialogRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly scope = this.service.scope();
  protected readonly error = signal('');
  protected readonly courses = computed(() =>
    (this.service.raw()?.training_options ?? []).map((option) => ({
      id: option.id,
      title: option.name,
    })),
  );

  protected get usePackageDefaults(): boolean {
    return true;
  }

  constructor() {
    super();
    this.prepareCall(this.blankCall(this.client.id));
    void this.loadCallDefaults();
  }

  protected async save(): Promise<void> {
    if (
      this.service.saving() ||
      this.callTypeSaving() ||
      !this.service.can('create') ||
      this.scope !== this.service.scope()
    )
      return;
    this.error.set('');
    this.dialog.disableClose = true;
    const error = await this.savePackage();
    this.dialog.disableClose = false;
    if (this.destroyRef.destroyed || this.scope !== this.service.scope()) return;
    if (error) this.error.set(error);
    else this.dialog.close(true);
  }
}
