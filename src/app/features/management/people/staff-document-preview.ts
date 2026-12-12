import { Component, DestroyRef, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';

export interface StaffDocumentPreviewData {
  name: string;
  type: string;
  load: () => Promise<Blob>;
}

@Component({
  selector: 'cv-staff-document-preview',
  imports: [MatDialogModule],
  styleUrl: './hr.css',
  template: `
    <h2 mat-dialog-title>{{ data.name }}</h2>
    <mat-dialog-content>
      @if (error()) {
        <p class="hr-error" role="alert">{{ error() }}</p>
      } @else if (resource(); as source) {
        @if (data.type.startsWith('image/')) {
          <img [src]="url" [alt]="data.name" style="max-width: 100%; max-height: 66vh" />
        } @else {
          <iframe
            [src]="source"
            [title]="data.name"
            referrerpolicy="no-referrer"
            style="width: 100%; height: 66vh; border: 0"
          ></iframe>
        }
      } @else {
        <p role="status">Loading document preview…</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button class="hr-button" type="button" mat-dialog-close>Close preview</button>
    </mat-dialog-actions>
  `,
})
export class StaffDocumentPreview {
  protected readonly data = inject<StaffDocumentPreviewData>(MAT_DIALOG_DATA);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroy = inject(DestroyRef);
  protected readonly resource = signal<SafeResourceUrl | null>(null);
  protected readonly error = signal('');
  protected url = '';

  constructor() {
    this.destroy.onDestroy(() => {
      if (this.url) URL.revokeObjectURL(this.url);
    });
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const blob = await this.data.load();
      if (this.destroy.destroyed) return;
      if (blob.type !== this.data.type || !blob.size) throw Error('This document cannot be previewed.');
      this.url = URL.createObjectURL(blob);
      this.resource.set(this.sanitizer.bypassSecurityTrustResourceUrl(this.url));
    } catch (error) {
      if (!this.destroy.destroyed)
        this.error.set(error instanceof Error ? error.message : 'The preview could not be loaded.');
    }
  }
}
