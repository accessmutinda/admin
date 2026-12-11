import { Component, inject, input } from '@angular/core';
import { ControlContainer, FormsModule } from '@angular/forms';
import { MatSelectModule } from '@angular/material/select';
import { CvSelect } from '../../../shared/ui/select';
import { CarePlanRichText } from '../care/care-plan-rich-text';
import { CallPackageEditor } from './call-package-editor';
import { RosterApi } from './roster-api.service';

@Component({
  selector: 'cv-call-package-fields',
  imports: [FormsModule, MatSelectModule, CvSelect, CarePlanRichText],
  viewProviders: [
    { provide: ControlContainer, useFactory: () => inject(ControlContainer, { skipSelf: true }) },
  ],
  host: { style: 'display: contents' },
  templateUrl: './call-package-fields.html',
  styleUrl: './call-package-fields.css',
})
export class CallPackageFields {
  readonly editor = input.required<CallPackageEditor>();
  readonly courses = input.required<{ id: string; title: string }[]>();
  readonly clientName = input('');
  protected readonly service = inject(RosterApi);
  protected readonly store = this.service.store;
}
