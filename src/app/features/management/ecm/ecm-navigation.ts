import { Component, computed, inject, input } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';

@Component({
  selector: 'cv-ecm-navigation',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav class="tabs" aria-label="Live ECM sections">
      @for (group of visibleGroups(); track group.path) {
        <a
          [routerLink]="group.path"
          [queryParams]="date() ? { date: date() } : undefined"
          [class.active]="activeGroup() === group"
          [attr.aria-current]="activeGroup() === group ? 'true' : null"
        >
          <span class="material-symbols-outlined" aria-hidden="true">{{ group.icon }}</span
          >{{ group.label }}
        </a>
      }
    </nav>
    @if (activeGroup()?.views; as views) {
      <nav class="tabs subviews" aria-label="Views in this section">
        @for (view of views; track view.path) {
          <a
            [routerLink]="view.path"
            [queryParams]="date() ? { date: date() } : undefined"
            routerLinkActive="active"
            [routerLinkActiveOptions]="{
              paths: 'exact',
              queryParams: 'ignored',
              matrixParams: 'ignored',
              fragment: 'ignored',
            }"
            ariaCurrentWhenActive="page"
            >{{ view.label }}</a
          >
        }
      </nav>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .tabs {
      display: flex;
      gap: 4px 8px;
      flex-wrap: wrap;
      border-bottom: 1px solid var(--border);
    }
    a {
      display: inline-flex;
      min-height: 40px;
      align-items: center;
      gap: 6px;
      border-bottom: 2px solid transparent;
      padding: 6px 8px;
      font-weight: 700;
      text-decoration: none;
    }
    a.active {
      color: var(--co-navy);
      border-color: var(--accent);
    }
    a:hover {
      background: var(--color-teal-50);
    }

    @media (max-width: 520px) {
      :host-context(.operations-page) .tabs {
        gap: 0 4px;
      }
      a {
        padding-inline: 6px;
      }
      a .material-symbols-outlined {
        display: none;
      }
    }
  `,
})
export class EcmNavigation {
  readonly date = input<string>();
  readonly coordinator = input(true);
  private readonly router = inject(Router);
  private readonly currentPath = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects.split(/[?#]/)[0]),
    ),
    { initialValue: this.router.url.split(/[?#]/)[0] },
  );
  private readonly groups = [
    {
      path: '/manage/ecm',
      label: 'Live Dashboard',
      icon: 'event_note',
      aliases: [
        '/manage/ecm/late-early-missed',
        '/manage/ecm/double-up-high-risk',
        '/manage/ecm/all-day-live-board',
      ],
    },
    {
      path: '/manage/ecm/geomap',
      label: 'Staff & GeoMap',
      icon: 'map',
      views: [
        { path: '/manage/ecm/geomap', label: 'GeoMap' },
        { path: '/manage/ecm/on-duty', label: 'On Duty' },
        { path: '/manage/ecm/staff-shift', label: 'Staff shifts' },
        { path: '/manage/ecm/on-the-road', label: 'Journeys' },
      ],
    },
    {
      path: '/manage/ecm/workflows',
      label: 'Attendance & Follow-up',
      icon: 'fact_check',
      views: [
        { path: '/manage/ecm/workflows', label: 'Corrections & follow-up' },
        { path: '/manage/ecm/operations', label: 'Operational monitoring' },
        { path: '/manage/ecm/attendance-history', label: 'Attendance history' },
      ],
    },
  ];
  protected readonly visibleGroups = computed(() =>
    this.coordinator() ? this.groups : this.groups.slice(0, 1),
  );
  protected readonly activeGroup = computed(() => {
    const path = this.currentPath();
    return this.visibleGroups().find(
      (group) =>
        group.path === path ||
        group.aliases?.includes(path) ||
        group.views?.some((view) => view.path === path),
    );
  });
}
