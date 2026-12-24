import { Component } from '@angular/core';
import { ModuleDesign } from '../shared/module-design';
import { FinanceReporting } from './finance/reporting/finance-reporting';

@Component({
  selector: 'cv-payroll',
  host: { class: 'module-page operations-page finance-page' },
  imports: [ModuleDesign, FinanceReporting],
  templateUrl: './payroll.html',
})
export class Payroll {}
