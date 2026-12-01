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
  demoDate,
  FamilyDraft,
  isQuestion,
  LOCATIONS,
  Question,
  sentiment,
  Survey,
  SurveyDemo,
  SurveyMode,
  THEMES,
} from './survey-demo';
import { SurveyQuestion } from './survey-question';

const TITLES: Record<SurveyMode, string> = {
  easy: 'How are we doing today?',
  visual: 'Autism-Friendly Visual Choice Survey',
  voice: 'Dementia-Friendly Voice-Assisted Survey',
};
const VISUAL = [
  'What did you think about today’s visit?',
  'Did the care worker listen?',
  'Did you feel safe?',
  'Could you choose what to do?',
  'What did you think about the activities?',
];
const VOICE = [
  'Did our care worker help you kindly today?',
  'Did we listen to you?',
  'Did you feel safe with us?',
  'Could you choose what to do?',
  'Did you enjoy your activities?',
];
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
  imports: [SurveyDesign, FormsModule, RouterLink, SurveyQuestion],
  templateUrl: './survey-respondent.html',
})
export class SurveyRespondent {
  readonly audience = input<Audience>('Staff');
  readonly previewSurvey = input<Survey>();
  readonly sampleProfile = input(false);
  readonly linkParams = input<{ preview?: string }>({});
  readonly homeLink = input<string | string[]>('/staff-portal/surveys');
  protected readonly demo = inject(SurveyDemo);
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
  protected readonly available = computed(() =>
    this.demo
      .assignments()
      .filter(
        (item) =>
          item.audience === this.audience() &&
          this.demo.assignmentStatus(item) === 'Active' &&
          this.demo
            .surveys()
            .some(
              (survey) =>
                survey.id === item.surveyId &&
                survey.status === 'Published' &&
                survey.audience === item.audience,
            ),
      ),
  );
  protected readonly assignmentId = computed(() => this.query().get('assignment') ?? '');
  protected readonly assignment = computed(() =>
    this.previewSurvey()
      ? undefined
      : this.available().find((item) => item.id === this.assignmentId()),
  );
  protected readonly survey = computed(
    () =>
      this.previewSurvey() ??
      this.demo.surveys().find((item) => item.id === this.assignment()?.surveyId),
  );
  protected readonly family = computed(() => this.survey()?.audience === 'Family / Advocates');
  protected readonly assisted = computed(() => this.survey()?.audience === 'Service Users');
  protected readonly large = signal(true);
  protected readonly contrast = signal(false);
  protected readonly plain = signal(true);
  protected readonly pictures = signal(true);
  protected readonly lowSensory = signal(false);
  protected readonly helped = signal(false);
  protected readonly usedVoice = signal(false);
  protected readonly speed = signal(1);
  protected readonly volume = signal(0.8);
  protected readonly playback = signal<'idle' | 'playing' | 'paused'>('idle');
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
    const survey = this.survey();
    const item = this.assignment();
    return (
      !this.previewSurvey() && !!survey?.settings.once && !!item && this.demo.completed(item.id)
    );
  });
  protected readonly speechAvailable =
    typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';

  constructor() {
    effect(() => {
      const assignment = this.assignment()?.id;
      this.survey()?.id;
      this.mode();
      untracked(() => {
        const settings = this.survey()?.settings;
        this.stopSpeech();
        this.current.set(0);
        this.done.set(false);
        this.notice.set('');
        this.error.set('');
        this.helped.set(false);
        this.usedVoice.set(false);
        this.large.set(!!settings?.large);
        this.plain.set(!!settings?.plain);
        this.pictures.set(true);
        const draft =
          assignment && !this.previewSurvey()
            ? this.demo.draft<FamilyDraft>(assignment)
            : undefined;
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

  protected surveyFor(id: string): Survey | undefined {
    return this.demo.surveys().find((item) => item.id === id);
  }

  protected confirmConsent(value: boolean): void {
    this.consent.set(value);
    this.error.set('');
  }

  protected labelFor(item: Question): string {
    const index = this.survey()?.questions.indexOf(item) ?? -1;
    if (item.id.startsWith('service-experience-') && this.plain()) {
      if (this.mode() === 'voice') return VOICE[index] ?? item.prompt;
      if (this.mode() === 'visual') return VISUAL[index] ?? item.prompt;
    }
    return this.assisted() && this.plain() ? item.plain || item.prompt : item.prompt;
  }

  protected displayed(item: Question): Question {
    if (!this.assisted() || !item.id.startsWith('service-experience-') || item.type !== 'emoji')
      return item;
    if (this.mode() === 'voice') return { ...item, options: ['Yes', 'A little', 'No'] };
    if (this.mode() === 'visual')
      return { ...item, options: ['Very good', 'Okay', 'Not good', 'I want help'] };
    return item;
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

  protected saveForLater(): void {
    const item = this.assignment();
    if (!item || this.previewSurvey()) return;
    const saved = this.demo.saveDraft(item.id, {
      ...this.familyDraft(),
      answers: this.answers(),
      consent: this.consent(),
    });
    this.notice.set(
      saved ? 'Draft saved in this browser. Open this survey again to finish it.' : '',
    );
    this.error.set(saved ? '' : 'The browser could not save your draft.');
  }

  protected next(skip = false): void {
    const survey = this.survey();
    if (!survey) return;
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
    if (this.previewSurvey()) {
      this.finish();
      return;
    }
    const family = this.familyDraft();
    if (this.family() && !family.anonymous && family.followup && !family.contact) {
      this.error.set('Choose a preferred contact method.');
      return;
    }
    if (!item || this.previousSubmission()) return;
    this.submit(survey, item, family);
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

  private submit(survey: Survey, item: Assignment, family: FamilyDraft): void {
    const questions = survey.questions.filter(isQuestion);
    const scores: number[] = [];
    const details = questions.flatMap((q) => {
      const value = this.answers()[q.id];
      if (!value || (Array.isArray(value) && !value.some(Boolean))) return [];
      const shown = this.displayed(q);
      const index = typeof value === 'string' ? shown.options.indexOf(value) : -1;
      if (q.type === 'matrix' && Array.isArray(value))
        scores.push(...value.filter(Boolean).map(Number));
      if (index >= 0 && q.type === 'rating') scores.push(index + 1);
      if (index >= 0 && q.type === 'emoji' && value !== 'I want help')
        scores.push(
          5 -
            (index * 4) /
              Math.max(1, shown.options.filter((option) => option !== 'I want help').length - 1),
        );
      if (q.type === 'yes-no' && index >= 0) scores.push(index === 0 ? 5 : 1);
      return [
        {
          prompt: this.labelFor(q),
          value: Array.isArray(value)
            ? (q.type === 'matrix'
                ? value.map((v, i) => (v ? shown.options[i] + ' ' + v + '/5' : '')).filter(Boolean)
                : value
              ).join(', ')
            : value.trim(),
        },
      ];
    });
    const anonymous =
      item.anonymous || survey.settings.anonymous || (this.family() && family.anonymous);
    const followup = this.family() && family.followup && !anonymous;
    if (this.family() && !anonymous)
      details.unshift({ prompt: 'Relationship', value: family.relationship });
    if (followup)
      details.push({
        prompt: 'Follow-up requested',
        value: [family.contact, family.time].filter(Boolean).join(' · '),
      });
    if (this.helped()) details.push({ prompt: 'Completion', value: 'Caregiver assisted' });
    const score = scores.length
      ? Math.round((scores.reduce((sum, n) => sum + n, 0) / scores.length) * 100) / 100
      : null;
    const help = Object.values(this.answers()).includes('I want help');
    const preferences = [
      ...(this.assisted() && this.large() ? ['Large Text'] : []),
      ...(this.assisted() && this.contrast() ? ['High Contrast'] : []),
      ...(this.assisted() && this.plain() ? ['Easy Read'] : []),
      ...(this.assisted() && this.pictures() && this.mode() !== 'voice' ? ['Picture Choices'] : []),
      ...(this.usedVoice() ? ['Voice Playback'] : []),
      ...(this.assisted() && this.lowSensory() ? ['Low Sensory Mode'] : []),
    ];
    const comment = questions
      .filter((q) => q.type === 'text')
      .map((q) => this.answers()[q.id])
      .find((answer) => typeof answer === 'string' && answer.trim());
    const saved = this.demo.addResponse(
      {
        id: 'RSP-' + crypto.randomUUID().slice(0, 8).toUpperCase(),
        assignmentId: item.id,
        surveyId: survey.id,
        title: survey.title,
        audience: survey.audience,
        date: demoDate(),
        location: LOCATIONS[0],
        score,
        sentiment: sentiment(score),
        theme: survey.audience === 'Staff' ? THEMES[4] : THEMES[0],
        status:
          followup || help || (item.escalation && score !== null && score <= item.threshold)
            ? 'Needs Action'
            : 'New',
        message:
          typeof comment === 'string'
            ? comment.trim()
            : help
              ? 'The respondent asked for help.'
              : 'Survey answers submitted.',
        answers: details,
        mode: this.assisted()
          ? { easy: 'Easy Read', voice: 'Voice Assisted', visual: 'Visual Choice' }[this.mode()]
          : 'Standard',
        preferences,
        sampleProfile: this.sampleProfile() && !anonymous,
      },
      survey.settings.once,
    );
    if (!saved) {
      this.error.set('This response could not be saved in this browser.');
      return;
    }
    this.finish();
  }

  private utterance?: SpeechSynthesisUtterance;

  protected speak(item: Question, replay = false): void {
    if (!this.speechAvailable) return;
    if (this.playback() === 'paused' && !replay) {
      speechSynthesis.resume();
      this.playback.set('playing');
      return;
    }
    this.stopSpeech();
    const utterance = new SpeechSynthesisUtterance(
      [this.labelFor(item), ...this.displayed(item).options].join('. '),
    );
    utterance.lang = 'en-GB';
    utterance.rate = this.speed();
    utterance.volume = this.volume();
    const finish = () => {
      if (this.utterance === utterance) {
        this.utterance = undefined;
        this.playback.set('idle');
      }
    };
    this.utterance = utterance;
    utterance.onend = finish;
    utterance.onerror = finish;
    this.playback.set('playing');
    this.usedVoice.set(true);
    speechSynthesis.speak(utterance);
  }

  protected pause(): void {
    if (!this.speechAvailable || this.playback() !== 'playing') return;
    speechSynthesis.pause();
    this.playback.set('paused');
  }

  protected stopSpeech(): void {
    const active = this.utterance;
    this.utterance = undefined;
    if (active) speechSynthesis.cancel();
    this.playback.set('idle');
  }
}
