import { Component, computed, input } from '@angular/core';
import { LocationMap, type MapLocation } from '../locations/location-map';
import {
  AttendanceLocation,
  hasAttendanceCoordinates,
  locationStates,
} from './ecm-attendance-monitoring';

@Component({
  selector: 'cv-ecm-attendance-map',
  imports: [LocationMap],
  template: `
    <h3>{{ kind() }} GPS · {{ worker() }}</h3>
    <p>{{ locationLabel() }}</p>
    @if (location().distanceMetres !== null && location().permittedMetres !== null) {
      <p>
        {{ location().distanceMetres }} m from the recorded address ·
        {{ location().permittedMetres }} m permitted
      </p>
    }
    @if (location().accuracyMetres !== null) {
      <p>Device-reported accuracy · {{ location().accuracyMetres }} m</p>
    }
    @if (location().reason) {
      <p>{{ location().reason }}</p>
    }
    @defer {
      <cv-location-map
        [locations]="markers()"
        [mapLabel]="kind() + ' evidence map'"
        selectedId="attendance"
      />
    } @placeholder {
      <p role="status">Loading attendance map…</p>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 4px;
      min-width: 0;
    }
    h3,
    p {
      margin: 0;
    }
  `,
})
export class EcmAttendanceMap {
  readonly location = input.required<AttendanceLocation>();
  readonly kind = input.required<string>();
  readonly worker = input.required<string>();
  protected readonly locationLabel = computed(() => locationStates[this.location().state]);
  protected readonly markers = computed(() => {
    const location = this.location();
    if (!hasAttendanceCoordinates(location)) return [];
    const markers: MapLocation[] = [
      {
        id: 'attendance',
        name: `${this.worker()} · ${this.kind()}`,
        latitude: location.latitude,
        longitude: location.longitude,
        kind: 'care-worker',
      },
    ];
    if (
      typeof location.referenceLatitude === 'number' &&
      Number.isFinite(location.referenceLatitude) &&
      Math.abs(location.referenceLatitude) <= 90 &&
      typeof location.referenceLongitude === 'number' &&
      Number.isFinite(location.referenceLongitude) &&
      Math.abs(location.referenceLongitude) <= 180
    ) {
      markers.push({
        id: 'planned',
        name: 'Recorded service-user location',
        latitude: location.referenceLatitude,
        longitude: location.referenceLongitude,
        kind: 'service-user',
      });
    }
    return markers;
  });
}
