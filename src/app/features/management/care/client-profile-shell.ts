import {
  Component,
  DestroyRef,
  Injector,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { DirectoryUser, ServiceUsersApi } from '../clients/service-users-api.service';
import { ServiceUserState } from '../shared/service-user-state';
import { ModuleDesign } from '../shared/module-design';
import { CareHeader } from './care-header';
import { CLIENT_PROFILE_SHELL } from './client-profile-shell.token';

@Component({
  selector: 'cv-client-profile-shell',
  imports: [CareHeader, RouterOutlet, ServiceUserState, ModuleDesign],
  providers: [{ provide: CLIENT_PROFILE_SHELL, useExisting: ClientProfileShell }],
  host: { class: 'module-page operations-page' },
  template: `
    <cv-module-design />
    @if (shown(); as client) {
      <cv-care-header
        [client]="client"
        [active]="active()"
        [shellOwned]="true"
        [printManaged]="printManaged()"
        [printBusy]="printBusy()"
        (printRequested)="runPrint()"
      />
    } @else if (records.detailPending(id())) {
      <cv-service-user-state [loading]="true" />
    } @else if (records.error()) {
      <cv-service-user-state [message]="records.error()" (retry)="load()" />
    } @else {
      <cv-service-user-state (retry)="load()" />
    }
    <router-outlet (activate)="onPage($event)" (deactivate)="onPage(null)" />
  `,
  styleUrls: ['./service-user-spacing.css', './care-shared.css'],
})
export class ClientProfileShell {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  protected readonly records = inject(ServiceUsersApi);
  private readonly params = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  protected readonly id = computed(() => this.params().get('id') ?? '');
  protected readonly shown = signal<DirectoryUser | null>(null);
  protected readonly active = computed(() => {
    this.url();
    const path = this.route.firstChild?.snapshot.url.map((part) => part.path).join('/') ?? '';
    if (!path || path === 'journal/tasks') return path === 'journal/tasks' ? 'journal' : 'overview';
    return path;
  });
  protected readonly printManaged = signal(false);
  protected readonly printBusy = signal(false);
  private printAction: (() => unknown) | null = null;
  private stopPrintWatch: (() => void) | null = null;
  constructor() {
    effect(() => {
      const id = this.id();
      const selected = this.records.selected();
      const loading = this.records.detailLoading();
      untracked(() => {
        const current = this.shown();
        if (current?.id !== id) this.shown.set(selected?.id === id ? selected : null);
        else if (selected?.id === id && !loading) this.shown.set(selected);
      });
    });
    effect(() => {
      const id = this.id();
      this.records.scope();
      untracked(() => {
        if (id) void this.records.detail(id);
      });
    });
    inject(DestroyRef).onDestroy(() => this.stopPrintWatch?.());
  }
  protected load(): void {
    const id = this.id();
    if (id) void this.records.detail(id, true);
  }
  protected onPage(page: object | null): void {
    this.stopPrintWatch?.();
    this.stopPrintWatch = null;
    const printable = page as {
      print?: () => unknown;
      printJournal?: () => unknown;
      printBusy?: () => boolean;
      printing?: () => boolean;
      exportBusy?: () => boolean;
    } | null;
    const run = printable?.printJournal ?? printable?.print;
    const busy = printable?.exportBusy ?? printable?.printBusy ?? printable?.printing;
    if (!printable || !run) {
      this.printAction = null;
      this.printManaged.set(false);
      this.printBusy.set(false);
      return;
    }
    this.printAction = () => run.call(printable);
    this.printManaged.set(true);
    if (!busy) {
      this.printBusy.set(false);
      return;
    }
    const watch = effect(() => this.printBusy.set(!!busy()), { injector: this.injector });
    this.stopPrintWatch = () => watch.destroy();
  }
  protected runPrint(): void {
    void this.printAction?.();
  }
}
