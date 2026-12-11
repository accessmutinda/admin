import { computed, inject, Injectable, signal } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { CompanyAccessService } from '../../../core/access/company-access.service';
import { ActionPlan, Assignment, Audience, FamilyDraft, Response, Survey } from './survey-models';

interface SurveyCompletion {
  completed: boolean;
  responseId?: string;
  completedAnonymously?: boolean;
}

export interface PortalEntry extends SurveyCompletion {
  survey: Survey;
  assignment: Assignment;
  draft: ResponseData | null;
  recipient: string;
}
export type ResponseData = FamilyDraft & { mode: string; preferences: string[]; assisted: boolean };
type Option = { id: string; label: string };
type Attempt = { date: string; audience: Audience; location: string; mode: string };
interface Workspace {
  surveys: Survey[];
  assignments: Assignment[];
  responses: Response[];
  incomplete: Attempt[];
  clients: Option[];
  staff: Option[];
  owners: Option[];
  canEdit: boolean;
  canCreate: boolean;
  canPlan: boolean;
  canExport: boolean;
  companyName: string;
  localDate: string;
}

export function surveyError(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

@Injectable()
export class SurveyApi {
  private readonly auth = inject(AuthService);
  readonly company = inject(CompanyAccessService).companyId;
  private readonly state = signal<Workspace | null>(null);
  readonly ready = computed(() => !!this.state());
  readonly surveys = computed(() => this.state()?.surveys ?? []);
  readonly recentSurveys = computed(() =>
    [...this.surveys()]
      .reverse()
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')),
  );
  readonly assignments = computed(() => this.state()?.assignments ?? []);
  readonly responses = computed(() => this.state()?.responses ?? []);
  readonly incomplete = computed(() => this.state()?.incomplete ?? []);
  readonly clients = computed(() => this.state()?.clients ?? []);
  readonly staff = computed(() => this.state()?.staff ?? []);
  readonly owners = computed(() => this.state()?.owners ?? []);
  readonly canEdit = computed(() => !!this.state()?.canEdit);
  readonly canCreate = computed(() => !!this.state()?.canCreate);
  readonly canPlan = computed(() => !!this.state()?.canPlan);
  readonly canExport = computed(() => !!this.state()?.canExport);
  readonly locations = computed(() => [...new Set(this.responses().map((item) => item.location))]);
  readonly localDate = computed(() => this.state()?.localDate);
  readonly loading = signal(false);
  readonly error = signal('');
  private sequence = 0;

  async load(): Promise<void> {
    const company = this.company();
    const call = ++this.sequence;
    this.state.set(null);
    this.loading.set(true);
    this.error.set('');
    try {
      const workspace = await this.auth.api<Workspace>(this.path(company, 'surveys'));
      if (company === this.company() && call === this.sequence) this.state.set(workspace);
    } catch (error) {
      if (company === this.company() && call === this.sequence)
        this.error.set(surveyError(error, 'Could not load surveys.'));
    } finally {
      if (call === this.sequence) this.loading.set(false);
    }
  }

  assignmentStatus(item: Assignment): Assignment['status'] {
    return item.status;
  }

  async saveSurvey(item: Survey): Promise<Survey> {
    const company = this.company();
    const { id, etag, updatedAt, ...body } = item;
    const { request_id, ...saved } = await this.auth.api<Survey & { request_id?: string }>(
      this.path(company, 'surveys/' + id),
      body,
      'PUT',
      this.version(etag),
    );
    this.update(company, 'surveys', saved);
    return saved;
  }

  async saveAssignment(item: Assignment, allServiceUsers: boolean): Promise<Assignment[]> {
    const company = this.company();
    const { id, etag, ...body } = item;
    const data = {
      ...body,
      serviceUserId: body.serviceUserId || null,
      staffUserId: body.staffUserId || null,
      escalateTo: body.escalateTo || null,
      status:
        body.status === 'Closed' || body.status === 'Waiting for trigger' ? 'Active' : body.status,
    };
    const path = 'survey-assignments/' + id;
    if (allServiceUsers) {
      const { assignments } = await this.auth.api<{ assignments: Assignment[] }>(
        this.path(company, path + '/all-service-users'),
        data,
        'PUT',
        this.version(etag),
      );
      this.updateAssignments(company, assignments);
      return assignments;
    }
    const { request_id, ...saved } = await this.auth.api<Assignment & { request_id?: string }>(
      this.path(company, path),
      data,
      'PUT',
      this.version(etag),
    );
    this.updateAssignments(company, [saved]);
    return [saved];
  }

  private updateAssignments(company: string, assignments: Assignment[]): void {
    if (company !== this.company()) return;
    this.state.update((current) => {
      if (!current) return null;
      const byId = new Map(current.assignments.map((entry) => [entry.id, entry]));
      for (const entry of assignments) byId.set(entry.id, entry);
      return { ...current, assignments: [...byId.values()] };
    });
  }

  async plan(
    row: Response,
    plan: ActionPlan,
    intent: 'assign' | 'resolve' | 'qip',
  ): Promise<Response> {
    const company = this.company();
    const saved = await this.auth.api<Response>(
      this.path(company, 'survey-responses/' + row.id + '/action'),
      {
        ...plan,
        owner: plan.owner || null,
        due: plan.due || null,
        intent,
      },
      'PATCH',
      this.version(row.etag),
    );
    this.update(company, 'responses', saved);
    return saved;
  }

  portal(
    audience: Audience,
    clientId: string,
    preview: boolean,
  ): Promise<{ entries: PortalEntry[]; preview: boolean }> {
    return this.auth.api(
      this.path(
        this.company(),
        this.portalPath(audience, clientId) + (preview ? '?preview=1' : ''),
      ),
    );
  }

  respond(
    audience: Audience,
    clientId: string,
    id: string,
    body: ResponseData,
    key?: string,
  ): Promise<SurveyCompletion | { saved: boolean }> {
    return this.auth.api(
      this.path(this.company(), this.portalPath(audience, clientId) + '/' + id + '/response'),
      body,
      key ? 'POST' : 'PUT',
      key ? { 'Idempotency-Key': key } : undefined,
    );
  }

  history(clientId: string): Promise<{ responses: Response[] }> {
    return this.auth.api(
      this.path(this.company(), 'service-users/' + clientId + '/surveys/history'),
    );
  }

  private path(company: string, resource: string): string {
    if (!company) throw new Error('Select a company workspace first.');
    return '/companies/' + encodeURIComponent(company) + '/' + resource;
  }

  private portalPath(audience: Audience, clientId: string): string {
    if (audience === 'Staff') return 'staff-portal/surveys';
    if (audience === 'Family / Advocates') return 'family-portal/surveys';
    return 'service-users/' + encodeURIComponent(clientId) + '/surveys';
  }

  private version(etag?: string): Record<string, string> | undefined {
    return etag ? { 'If-Match': etag } : undefined;
  }

  private update<K extends 'surveys' | 'assignments' | 'responses'>(
    company: string,
    key: K,
    saved: Workspace[K][number],
  ): void {
    if (company !== this.company()) return;
    this.state.update((current) => {
      if (!current) return null;
      const list = current[key];
      return {
        ...current,
        [key]: list.some((item) => item.id === saved.id)
          ? list.map((item) => (item.id === saved.id ? saved : item))
          : [...list, saved],
      };
    });
  }
}
