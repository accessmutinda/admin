import { Component } from '@angular/core';

@Component({
  selector: 'cv-page-transition',
  template: `
    <div class="cv-page-loader" role="status" aria-label="Loading CareVerity">
      <div class="cv-page-loader-mark" aria-hidden="true">
        <img src="brand/logo-icon.png" alt="" width="70" height="70" />
      </div>
    </div>
  `,
})
export class PageTransition {}
