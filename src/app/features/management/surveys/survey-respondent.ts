import { PortalEntry, ResponseData, SurveyApi, surveyError } from './survey-api';
import { SurveyDesign } from './survey-design';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  Injector,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  Answer,
  Answers,
  Assignment,
  Audience,
  FamilyDraft,
  isQuestion,
  Question,
  Response,
  Survey,
  SurveyMode,
} from './survey-models';
import { SurveyQuestion } from './survey-question';
import { SurveyAnswers } from './survey-answers';

const TITLES: Record<SurveyMode, string> = {
  easy: 'How are we doing today?',
  visual: 'Autism-Friendly Visual Choice Survey',
  voice: 'Dementia-Friendly Voice-Assisted Survey',
};
const FAMILY_DRAFT: FamilyDraft = {
  relationship: '',
  anonymous: false,
  followup: false,
  contact: '',
  time: '',
  answers: {},
  consent: false,
};

@Component({
  selector: 'cv-survey-respondent',
  providers: [SurveyApi],
  imports: [SurveyDesign, FormsModule, RouterLink, SurveyQuestion, SurveyAnswers],
  templateUrl: './survey-respondent.html',
})
export class SurveyRespondent {
  readonly audience = input<Audience>('Staff');
  readonly previewSurvey = input<Survey>();
  readonly clientId = input('');
  readonly responseHistory = input<readonly Response[]>([]);
  readonly historyPending = input(false);
  readonly submitted = output<void>();
  readonly linkParams = input<{ preview?: string }>({});
  readonly homeLink = input<string | string[]>('/staff-portal/surveys');
  private readonly api = inject(SurveyApi);
  protected readonly entries = signal<PortalEntry[]>([]);
  protected readonly loading = signal(false);
  protected readonly loadError = signal('');
  protected readonly busy = signal(false);
  protected readonly readOnly = computed(
    () => !!this.previewSurvey() || this.linkParams().preview === '1',
  );
  private loadSequence = 0;
  private attemptKey = crypto.randomUUID();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly route = inject(ActivatedRoute);
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  protected readonly mode = computed<SurveyMode>(() => {
    const mode = this.query().get('mode');
    return mode === 'visual' || mode === 'voice' ? mode : 'easy';
  });
  protected readonly title = computed(() => TITLES[this.mode()]);
  protected readonly assignmentId = computed(() => this.query().get('assignment') ?? '');
  private readonly viewCompletion = computed(() => this.query().get('completion') === '1');
  private readonly entry = computed(() =>
    this.entries().find((item) => item.assignment.id === this.assignmentId()),
  );
  protected readonly assignment = computed(() =>
    this.previewSurvey() ? undefined : this.entry()?.assignment,
  );
  protected readonly survey = computed(() => this.previewSurvey() ?? this.entry()?.survey);
  protected readonly family = computed(() => this.survey()?.audience === 'Family / Advocates');
  protected readonly assisted = computed(() => this.survey()?.audience === 'Service Users');
  protected readonly large = signal(true);
  protected readonly largeAvailable = computed(() => !!this.survey()?.settings.large);
  protected readonly voiceAvailable = computed(() => !!this.survey()?.settings.voice);
  protected readonly contrast = signal(false);
  protected readonly plain = signal(true);
  protected readonly pictures = signal(true);
  protected readonly lowSensory = signal(false);
  protected readonly helped = signal(false);
  protected readonly usedVoice = signal(false);
  protected readonly speed = signal(1);
  protected readonly volume = signal(0.8);
  protected readonly playback = signal<{
    questionId: string;
    status: 'playing' | 'paused' | 'error';
  } | null>(null);
  protected readonly current = signal(0);
  protected readonly answers = signal<Answers>({});
  protected readonly familyDraft = signal<FamilyDraft>(structuredClone(FAMILY_DRAFT));
  protected readonly consent = signal(false);
  protected readonly done = signal(false);
  protected readonly notice = signal('');
  protected readonly error = signal('');
  protected readonly questionPages = computed(() => {
    const survey = this.survey();
    if (!survey) return [];
    const questions = survey.questions;
    if (this.assisted()) return questions.filter(isQuestion).map((question) => [question]);
    const pages: Question[][] = [[]];
    for (const question of questions) {
      if (question.type === 'page') {
        if (pages.at(-1)!.length) pages.push([]);
      } else {
        pages.at(-1)!.push(question);
      }
    }
    return pages.filter((page) => page.some(isQuestion));
  });
  protected readonly pageQuestions = computed(() => this.questionPages()[this.current()] ?? []);
  protected readonly previousSubmission = computed(() => {
    const entry = this.entry();
    return (
      this.isComplete(entry) ||
      (!this.readOnly() && this.assisted() && this.viewCompletion() && !!entry?.completed)
    );
  });
  protected readonly anonymousCompletion = computed(() => this.isAnonymousCompletion(this.entry()));
  protected readonly completedResponse = computed(() => {
    const entry = this.entry();
    if (this.readOnly() || !this.assisted() || !entry || this.anonymousCompletion())
      return undefined;
    return this.responseHistory().find(
      (row) =>
        row.audience === 'Service Users' &&
        row.assignmentId === entry.assignment.id &&
        (!entry.responseId || row.id === entry.responseId),
    );
  });
  protected readonly speechAvailable =
    typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';

  constructor() {
    effect(() => {
      if (this.previewSurvey()) return;
      this.audience();
      this.clientId();
      this.readOnly();
      this.api.company();
      untracked(() => void this.load());
    });
    effect(() => {
      const assignment = this.assignment()?.id;
      this.survey()?.id;
      this.mode();
      this.viewCompletion();
      untracked(() => {
        const settings = this.survey()?.settings;
        this.stopSpeech();
        this.current.set(0);
        this.done.set(false);
        this.notice.set('');
        this.error.set('');
        this.helped.set(false);
        this.attemptKey = crypto.randomUUID();
        this.large.set(!!settings?.large);
        this.plain.set(!!settings?.plain);
        this.pictures.set(true);
        const draft = this.entry()?.draft;
        this.usedVoice.set(draft?.preferences?.includes('Voice Playback') ?? false);
        this.familyDraft.set(
          draft ?? { ...structuredClone(FAMILY_DRAFT), anonymous: !!settings?.anonymous },
        );
        this.answers.set(draft?.answers ?? {});
        this.consent.set(draft?.consent ?? false);
        if (assignment) this.focusHeading('[data-survey-title]');
      });
    });
    inject(DestroyRef).onDestroy(() => this.stopSpeech());
  }

  protected async load(): Promise<void> {
    const sequence = ++this.loadSequence;
    this.entries.set([]);
    this.loadError.set('');
    this.loading.set(true);
    try {
      const result = await this.api.portal(this.audience(), this.clientId(), this.readOnly());
      if (sequence === this.loadSequence) this.entries.set(result.entries);
    } catch (error) {
      if (sequence === this.loadSequence)
        this.loadError.set(surveyError(error, 'Could not load assigned surveys.'));
    } finally {
      if (sequence === this.loadSequence) this.loading.set(false);
    }
  }

  protected confirmConsent(value: boolean): void {
    this.consent.set(value);
    this.error.set('');
  }

  protected isComplete(entry: PortalEntry | undefined): boolean {
    return !this.readOnly() && !!entry?.survey.settings.once && entry.completed;
  }

  protected isAnonymousCompletion(entry: PortalEntry | undefined): boolean {
    return (
      !!entry?.completed &&
      (!!entry.completedAnonymously ||
        (!entry.responseId && (entry.assignment.anonymous || entry.survey.settings.anonymous)))
    );
  }

  protected labelFor(item: Question): string {
    return this.assisted() && this.plain() ? item.plain || item.prompt : item.prompt;
  }

  protected displayed(item: Question): Question {
    return this.assisted() && this.mode() === 'visual' && item.type === 'emoji'
      ? { ...item, options: [...item.options, 'I want help'] }
      : item;
  }

  protected answer(id: string, value: Answer): void {
    this.answers.update((answers) => ({ ...answers, [id]: value }));
    this.error.set('');
  }

  protected familyField<K extends keyof FamilyDraft>(key: K, value: FamilyDraft[K]): void {
    this.familyDraft.update((draft) => ({
      ...draft,
      [key]: value,
      ...(key === 'anonymous' && value ? { followup: false, contact: '', time: '' } : {}),
    }));
    this.error.set('');
  }

  protected async saveForLater(): Promise<void> {
    const item = this.assignment();
    if (!item || this.readOnly() || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const data = this.responseData();
      await this.api.respond(this.audience(), this.clientId(), item.id, data);
      this.entries.update((entries) =>
        entries.map((entry) =>
          entry.assignment.id === item.id ? { ...entry, draft: data } : entry,
        ),
      );
      if (this.assignment()?.id === item.id)
        this.notice.set('Draft saved. Open this survey again to finish it.');
    } catch (error) {
      this.error.set(surveyError(error, 'Could not save the draft.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected next(skip = false): void {
    const survey = this.survey();
    if (!survey || this.busy()) return;
    const item = this.assignment();
    if (item?.consent && !this.consent()) {
      this.error.set('Please confirm that you agree to take part.');
      return;
    }
    if (this.family() && !this.familyDraft().relationship) {
      this.error.set('Choose your relationship to the service user.');
      return;
    }
    const missing = this.pageQuestions().find((q) => {
      if (!isQuestion(q) || !q.required) return false;
      const value = this.answers()[q.id];
      return typeof value === 'string'
        ? !value.trim()
        : !value?.length || value.some((entry) => !entry);
    });
    if (missing && !skip) {
      this.error.set(
        'Please answer ' + (this.assisted() ? 'this question.' : '“' + missing.prompt + '”.'),
      );
      return;
    }
    if (this.current() + 1 < this.questionPages().length) {
      this.goTo(this.current() + 1);
      return;
    }
    if (this.readOnly()) {
      this.finish();
      return;
    }
    const family = this.familyDraft();
    if (this.family() && !family.anonymous && family.followup && !family.contact) {
      this.error.set('Choose a preferred contact method.');
      return;
    }
    if (!item || this.previousSubmission()) return;
    void this.submit(item);
  }

  protected goTo(page: number): void {
    this.stopSpeech();
    this.error.set('');
    this.current.set(page);
    this.focusHeading();
  }

  private finish(): void {
    this.stopSpeech();
    this.done.set(true);
    this.focusHeading();
  }

  private focusHeading(selector = '[data-survey-focus]'): void {
    afterNextRender(
      {
        write: () => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(),
      },
      { injector: this.injector },
    );
  }

  private responseData(): ResponseData {
    const preferences = [
      ...(this.largeAvailable() && this.large() ? ['Large Text'] : []),
      ...(this.assisted() && this.contrast() ? ['High Contrast'] : []),
      ...(this.assisted() && this.plain() ? ['Easy Read'] : []),
      ...(this.assisted() && this.pictures() && this.mode() !== 'voice' ? ['Picture Choices'] : []),
      ...(this.usedVoice() ? ['Voice Playback'] : []),
      ...(this.assisted() && this.lowSensory() ? ['Low Sensory Mode'] : []),
    ];
    return {
      ...this.familyDraft(),
      answers: this.answers(),
      consent: this.consent(),
      preferences,
      mode: this.assisted()
        ? { easy: 'Easy Read', voice: 'Voice Assisted', visual: 'Visual Choice' }[this.mode()]
        : 'Standard',
      assisted: this.helped(),
    };
  }

  private async submit(item: Assignment): Promise<void> {
    const company = this.api.company();
    const clientId = this.clientId();
    const audience = this.audience();
    this.busy.set(true);
    this.error.set('');
    try {
      const receipt = await this.api.respond(
        audience,
        clientId,
        item.id,
        this.responseData(),
        this.attemptKey,
      );
      if (
        company !== this.api.company() ||
        clientId !== this.clientId() ||
        audience !== this.audience()
      )
        return;
      const completion = 'completed' in receipt ? receipt : undefined;
      this.entries.update((entries) =>
        entries.map((entry) =>
          entry.assignment.id === item.id
            ? {
                ...entry,
                completed: true,
                draft: null,
                responseId: completion?.responseId,
                completedAnonymously: completion?.completedAnonymously,
              }
            : entry,
        ),
      );
      this.submitted.emit();
      if (this.assignment()?.id === item.id) this.finish();
    } catch (error) {
      this.error.set(surveyError(error, 'Could not submit the response.'));
    } finally {
      this.busy.set(false);
    }
  }

  private utterance?: SpeechSynthesisUtterance;

  protected speak(item: Question, replay = false): void {
    if (!this.speechAvailable) return;
    const playback = this.playback();
    if (playback?.questionId === item.id && playback.status === 'paused' && !replay) {
      speechSynthesis.resume();
      this.playback.set({ ...playback, status: 'playing' });
      return;
    }
    this.stopSpeech();
    const utterance = new SpeechSynthesisUtterance(
      [this.labelFor(item), ...this.displayed(item).options].join('. '),
    );
    utterance.lang = 'en-GB';
    utterance.rate = this.speed();
    utterance.volume = this.volume();
    const finish = (failed: boolean) => {
      if (this.utterance === utterance) {
        this.utterance = undefined;
        this.playback.set(failed ? { questionId: item.id, status: 'error' } : null);
      }
    };
    this.utterance = utterance;
    utterance.onend = () => finish(false);
    utterance.onerror = () => finish(true);
    this.playback.set({ questionId: item.id, status: 'playing' });
    this.usedVoice.set(true);
    speechSynthesis.speak(utterance);
  }

  protected pause(): void {
    const playback = this.playback();
    if (!this.speechAvailable || playback?.status !== 'playing') return;
    speechSynthesis.pause();
    this.playback.set({ ...playback, status: 'paused' });
  }

  protected stopSpeech(): void {
    const active = this.utterance;
    this.utterance = undefined;
    if (active) {
      speechSynthesis.cancel();
      if (speechSynthesis.paused) speechSynthesis.resume();
    }
    this.playback.set(null);
  }
}
