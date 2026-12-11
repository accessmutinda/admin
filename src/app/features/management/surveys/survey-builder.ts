import { SurveyApi, surveyError } from './survey-api';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  Audience,
  AUDIENCES,
  emptySurvey,
  isQuestion,
  question,
  QUESTION_TYPES,
  Question,
  QuestionType,
  SETTINGS,
  staffTemplate,
  Survey,
} from './survey-models';
import { SurveyQuestion } from './survey-question';
import { SurveyRespondent } from './survey-respondent';

@Component({
  selector: 'cv-survey-builder',
  imports: [FormsModule, SurveyQuestion, SurveyRespondent],
  templateUrl: './survey-builder.html',
})
export class SurveyBuilder {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly api = inject(SurveyApi);
  protected readonly audiences = AUDIENCES;
  protected readonly types = QUESTION_TYPES;
  protected readonly settings = SETTINGS;
  protected readonly isQuestion = isQuestion;
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  protected readonly draft = signal(this.initial());
  protected readonly expanded = signal<string[]>([]);
  protected readonly preview = signal(false);
  protected readonly busy = signal(false);
  protected readonly writable = computed(
    () => !this.busy() && (this.draft().etag ? this.api.canEdit() : this.api.canCreate()),
  );
  protected readonly message = signal('');
  protected readonly error = signal('');
  protected readonly count = computed(() => this.draft().questions.filter(isQuestion).length);
  protected readonly categories = computed(
    () =>
      ({
        Staff: ['Staff Experience & Wellbeing', 'Training & Support', 'Team Communication'],
        'Service Users': ['Care Experience', 'Wellbeing', 'Service Improvement'],
        'Family / Advocates': ['Care Experience', 'Family Communication', 'Service Improvement'],
      })[this.draft().audience],
  );
  protected readonly missing = computed(() => {
    const id = this.query().get('survey');
    return !!id && !this.api.surveys().some((item) => item.id === id);
  });
  private draggedType?: QuestionType;
  private draggedItem?: string;
  private anonymousSettingChosen = this.query().has('survey');

  constructor() {
    let loaded = this.query();
    effect(() => {
      const query = this.query();
      if (query === loaded) return;
      loaded = query;
      untracked(() => {
        if (!query.has('copy') && query.get('survey') === this.draft().id) return;
        this.draft.set(this.initial());
        this.anonymousSettingChosen = query.has('survey');
        this.expanded.set([]);
        this.clear();
      });
    });
  }

  private initial(): Survey {
    if (this.query().get('template') === 'staff') return staffTemplate();
    const id = this.query().get('survey');
    const source = this.api.surveys().find((item) => item.id === id);
    if (!source) return emptySurvey();
    const copy = structuredClone(source);
    if (this.query().has('copy')) {
      return {
        ...copy,
        etag: undefined,
        id: crypto.randomUUID(),
        title: copy.title + ' (copy)',
        status: 'Draft',
        questions: copy.questions.map((item) => ({ ...item, id: crypto.randomUUID() })),
      };
    }
    return copy;
  }

  protected set<K extends keyof Survey>(name: K, value: Survey[K]): void {
    this.draft.update((draft) => ({ ...draft, [name]: value }));
    this.clear();
  }

  protected changeAudience(audience: Audience): void {
    if (audience === this.draft().audience) return;
    const defaults = emptySurvey(audience);
    this.draft.update((draft) => ({
      ...draft,
      audience,
      category: defaults.category,
      settings: {
        ...draft.settings,
        anonymous: this.anonymousSettingChosen
          ? draft.settings.anonymous
          : defaults.settings.anonymous,
      },
    }));
    this.clear();
  }

  protected toggleSetting(key: keyof Survey['settings'], value: boolean): void {
    if (key === 'anonymous') this.anonymousSettingChosen = true;
    this.set('settings', { ...this.draft().settings, [key]: value });
  }

  protected readonly questionId = (item: Question) => item.id;

  protected questionNumber(index: number): number {
    return this.draft()
      .questions.slice(0, index + 1)
      .filter(isQuestion).length;
  }

  protected setOptions(item: Question, value: string): void {
    this.change(item.id, {
      options: value
        .split('\n')
        .map((option) => option.trim())
        .filter(Boolean),
    });
  }

  protected loadTemplate(): void {
    this.set('questions', staffTemplate().questions);
  }

  protected kind(type: QuestionType) {
    return this.types.find((item) => item.id === type)!;
  }

  protected toggle(id: string): void {
    this.expanded.update((items) =>
      items.includes(id) ? items.filter((item) => item !== id) : [...items, id],
    );
  }

  protected addFromSelect(picker: HTMLSelectElement): void {
    const type = this.types.find((item) => item.id === picker.value);
    if (type) this.add(type.id);
    picker.value = '';
  }

  protected add(type: QuestionType): void {
    const item = question(
      type,
      type === 'section' ? 'New section' : type === 'page' ? 'Page break' : '',
    );
    this.set('questions', [...this.draft().questions, item]);
    this.toggle(item.id);
  }

  protected change(id: string, changes: Partial<Question>): void {
    this.set(
      'questions',
      this.draft().questions.map((item) => (item.id === id ? { ...item, ...changes } : item)),
    );
  }

  protected duplicate(item: Question, index: number): void {
    const copy = { ...structuredClone(item), id: crypto.randomUUID() };
    const questions = [...this.draft().questions];
    questions.splice(index + 1, 0, copy);
    this.set('questions', questions);
    this.toggle(copy.id);
  }

  protected move(id: string, to: number): void {
    const questions = [...this.draft().questions];
    const from = questions.findIndex((item) => item.id === id);
    if (from < 0 || to < 0 || to >= questions.length || from === to) return;
    const [item] = questions.splice(from, 1);
    questions.splice(to, 0, item);
    this.set('questions', questions);
  }

  protected remove(id: string): void {
    this.set(
      'questions',
      this.draft().questions.filter((item) => item.id !== id),
    );
    this.expanded.update((items) => items.filter((item) => item !== id));
  }

  protected drag(event: DragEvent, kind: 'type' | 'question', value: string): void {
    this.draggedType = kind === 'type' ? (value as QuestionType) : undefined;
    this.draggedItem = kind === 'question' ? value : undefined;
    event.dataTransfer?.setData('text/plain', value);
  }

  protected drop(event: DragEvent, index?: number): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.draggedType) {
      this.add(this.draggedType);
      const added = this.draft().questions.at(-1);
      if (added && index !== undefined) this.move(added.id, index);
    } else if (this.draggedItem) {
      this.move(this.draggedItem, index ?? this.draft().questions.length - 1);
    }
    this.endDrag();
  }

  protected endDrag(): void {
    this.draggedType = undefined;
    this.draggedItem = undefined;
  }

  protected openPreview(dialog: HTMLDialogElement): void {
    if (!this.validate(true)) return;
    this.preview.set(true);
    dialog.showModal();
  }

  protected async save(intent: 'draft' | 'publish' | 'schedule'): Promise<void> {
    if (!this.writable()) return;
    const current = this.draft();
    const status = intent === 'publish' ? 'Published' : current.status;
    if (!this.validate(intent !== 'draft' || status === 'Published')) return;
    const original = this.api.surveys().find((item) => item.id === current.id);
    if (
      original &&
      original.audience !== current.audience &&
      this.api.assignments().some((item) => item.surveyId === current.id)
    ) {
      this.error.set(
        'This survey has assignments. Copy it to create a version for a different audience.',
      );
      return;
    }
    const updated: Survey = { ...current, title: current.title.trim(), status };
    this.busy.set(true);
    try {
      this.draft.set(await this.api.saveSurvey(updated));
    } catch (error) {
      this.error.set(surveyError(error, 'Could not save the survey.'));
      return;
    } finally {
      this.busy.set(false);
    }
    if (intent === 'schedule') {
      void this.router.navigate(['/manage/surveys/assignments'], {
        queryParams: { survey: current.id },
      });
      return;
    }
    if (
      this.query().get('survey') !== current.id ||
      this.query().has('copy') ||
      this.query().has('template')
    )
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { survey: current.id },
        replaceUrl: true,
      });
    this.message.set(
      status === 'Published'
        ? 'Survey saved as published. Set up a schedule to make it available.'
        : 'Survey draft saved.',
    );
  }

  private validate(full: boolean): boolean {
    this.clear();
    const draft = this.draft();
    if (!draft.title.trim()) this.error.set('Enter a survey title.');
    else if (full && !this.count()) this.error.set('Add at least one question.');
    else if (full && draft.questions.some((item) => !item.prompt.trim()))
      this.error.set('Enter a title for each question and section.');
    else if (
      full &&
      draft.questions.some(
        (item) =>
          ['choice', 'emoji', 'dropdown', 'matrix', 'rating', 'yes-no'].includes(item.type) &&
          (item.options.length < (item.type === 'matrix' ? 1 : 2) ||
            (item.type === 'rating' && item.options.length !== 5) ||
            (item.type === 'yes-no' && item.options.length !== 2) ||
            item.options.some((value) => !value.trim()) ||
            new Set(item.options).size < item.options.length),
      )
    )
      this.error.set('Use distinct choices. Rating needs five choices and Yes / No needs two.');
    return !this.error();
  }

  private clear(): void {
    this.message.set('');
    this.error.set('');
  }
}
