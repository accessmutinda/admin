import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { CompanyAccessService } from '../../../core/access/company-access.service';

export const AUDIENCES = ['Staff', 'Service Users', 'Family / Advocates'] as const;
export type Audience = (typeof AUDIENCES)[number];
export const QUESTION_TYPES = [
  {
    id: 'choice',
    label: 'Multiple Choice',
    icon: 'list_alt',
    hint: 'Choose from a list of answers.',
  },
  {
    id: 'rating',
    label: 'Rating (1–5)',
    icon: 'star',
    hint: 'Rate a statement on a five-point scale.',
  },
  {
    id: 'emoji',
    label: 'Emoji Scale',
    icon: 'sentiment_satisfied',
    hint: 'Choose a face that shows how you feel.',
  },
  {
    id: 'text',
    label: 'Free Text',
    icon: 'text_fields',
    hint: 'Write an answer in your own words.',
  },
  { id: 'yes-no', label: 'Yes / No', icon: 'check_circle', hint: 'Answer with yes or no.' },
  {
    id: 'dropdown',
    label: 'Dropdown',
    icon: 'arrow_drop_down_circle',
    hint: 'Select one option from a menu.',
  },
  { id: 'matrix', label: 'Matrix / Grid', icon: 'grid_on', hint: 'Rate several related items.' },
  {
    id: 'section',
    label: 'Section',
    icon: 'segment',
    hint: 'Group related questions under a heading.',
  },
  { id: 'page', label: 'Page Break', icon: 'splitscreen', hint: 'Start a new page in the form.' },
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number]['id'];
export interface Question {
  id: string;
  type: QuestionType;
  prompt: string;
  plain?: string;
  options: string[];
  required: boolean;
  multiple?: boolean;
}
export type SurveyMode = 'easy' | 'visual' | 'voice';
export type Answer = string | string[];
export type Answers = Record<string, Answer>;
export interface Survey {
  id: string;
  title: string;
  audience: Audience;
  category: string;
  description: string;
  status: 'Draft' | 'Published';
  settings: Record<'plain' | 'voice' | 'large' | 'emoji' | 'anonymous' | 'once', boolean>;
  questions: Question[];
}
export const DELIVERY = [
  { label: 'SMS Link', icon: 'sms', hint: 'Secure link by text message' },
  { label: 'Email', icon: 'mail', hint: 'Personalised survey link' },
  { label: 'Kiosk / Tablet', icon: 'tablet', hint: 'Shared device mode' },
  { label: 'Worker App Prompt', icon: 'smartphone', hint: 'In-app survey invitation' },
  { label: 'Assisted Completion', icon: 'groups', hint: 'Support to complete a survey' },
];
export const SCHEDULES = [
  'One-off',
  'Recurring Monthly',
  'Annual',
  'Post-Service-Start',
  'Event-Triggered',
];
export interface Assignment {
  id: string;
  surveyId: string;
  audience: Audience;
  schedule: string;
  start: string;
  due: string;
  methods: string[];
  reminders: number;
  timing: string;
  finalReminder: boolean;
  target: number;
  consent: boolean;
  consentText: string;
  anonymous: boolean;
  escalation: boolean;
  threshold: number;
  escalateTo: string;
  language: string;
  autoAssign: boolean;
  reassign: boolean;
  status: 'Active' | 'Scheduled' | 'Draft';
}
export const THEMES = [
  'Care & Kindness',
  'Staffing & Continuity',
  'Communication & Updates',
  'Activities & Engagement',
  'Training & Support',
  'Waiting Times',
];
export const LOCATIONS = ['Acorn House', 'Lakeside Care Home', 'Community Care'];
export const ACTION_TYPES = [
  'Complaint',
  'Compliment',
  'Safeguarding Concern',
  'Service Improvement',
];
export interface ActionPlan {
  category: string;
  owner: string;
  due: string;
  priority: string;
  theme: string;
  type: string;
  notes: string;
  qip: boolean;
}
export interface Response {
  id: string;
  assignmentId: string;
  surveyId: string;
  title: string;
  audience: Audience;
  date: string;
  location: string;
  score: number | null;
  sentiment: 'Positive' | 'Neutral' | 'Negative' | 'Unrated';
  theme: string;
  status: 'New' | 'Needs Action' | 'In Progress' | 'Resolved';
  message: string;
  answers?: { prompt: string; value: string }[];
  mode: string;
  preferences?: string[];
  sampleProfile?: boolean;
  action?: ActionPlan;
  history?: string[];
}
export interface FamilyDraft {
  relationship: string;
  anonymous: boolean;
  followup: boolean;
  contact: string;
  time: string;
  answers: Answers;
  consent: boolean;
}

export const SETTINGS = [
  {
    key: 'plain',
    label: 'Simple Language',
    icon: 'menu_book',
    hint: 'Offer clear, easy-to-understand wording.',
  },
  {
    key: 'voice',
    label: 'Allow Voice Playback',
    icon: 'mic',
    hint: 'Read questions and answer choices aloud.',
  },
  {
    key: 'large',
    label: 'Large Text Support',
    icon: 'format_size',
    hint: 'Offer a larger, easier-to-read text size.',
  },
  {
    key: 'emoji',
    label: 'Emoji Answer Scale',
    icon: 'sentiment_satisfied',
    hint: 'Show faces alongside response choices.',
  },
  {
    key: 'anonymous',
    label: 'Anonymous Responses',
    icon: 'shield',
    hint: 'Omit respondent details from review.',
  },
  {
    key: 'once',
    label: 'One Response Per Person',
    icon: 'person_check',
    hint: 'Limit repeat responses in this browser.',
  },
] as const;
export const FAMILY_SURVEY = 'family-experience';
export const STAFF_SURVEY = 'staff-experience';
export const SERVICE_SURVEY = 'service-experience';
export const SAMPLE_PROFILE = 'survey-demo-margaret';
export const FACES = ['😄', '🙂', '😐', '🙁', '😞'];
export const AGREEMENT = [
  'Strongly agree',
  'Agree',
  'Neither agree nor disagree',
  'Disagree',
  'Strongly disagree',
];

export function demoDate(offset = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}-${String(date.getDate()).padStart(2, '0')}`;
}

export function question(
  type: QuestionType,
  prompt = '',
  options?: string[],
  plain?: string,
): Question {
  const defaults = {
    choice: ['Option 1', 'Option 2'],
    dropdown: ['Option 1', 'Option 2'],
    matrix: ['Item 1', 'Item 2'],
    rating: ['1', '2', '3', '4', '5'],
    emoji: ['Very good', 'Good', 'Okay', 'Not great', 'Very poor'],
    'yes-no': ['Yes', 'No'],
    text: [],
    section: [],
    page: [],
  };
  return {
    id: crypto.randomUUID(),
    type,
    prompt,
    options: options ?? defaults[type],
    required: true,
    plain,
  };
}

export function isQuestion(q: Question): boolean {
  return q.type !== 'section' && q.type !== 'page';
}

export function emptySurvey(audience: Audience = 'Staff'): Survey {
  return {
    id: crypto.randomUUID(),
    title: '',
    audience,
    category: audience === 'Staff' ? 'Staff Experience & Wellbeing' : 'Care Experience',
    description: '',
    status: 'Draft',
    questions: [],
    settings: { plain: true, voice: true, large: true, emoji: true, anonymous: true, once: true },
  };
}

function fixtureSurvey(
  id: string,
  title: string,
  audience: Audience,
  description: string,
  questions: Question[],
): Survey {
  return {
    ...emptySurvey(audience),
    id,
    title,
    description,
    status: 'Published',
    questions: questions.map((q, index) => ({ ...q, id: id + '-' + index })),
  };
}

const STAFF = fixtureSurvey(
  STAFF_SURVEY,
  'Staff Experience & Wellbeing Survey',
  'Staff',
  'A short, confidential survey about your work, wellbeing and the support you receive.',
  [
    question('rating', 'I feel I have the right support to manage my workload.'),
    question('choice', 'Communication within my team is clear and effective.', AGREEMENT),
    question('emoji', 'I have regular and useful supervision.'),
    question('yes-no', 'I have the training I need to do my job well.'),
    {
      ...question('text', 'How are you feeling about your wellbeing at work at the moment?'),
      required: false,
    },
  ],
);
const SERVICE = {
  ...fixtureSurvey(
    SERVICE_SURVEY,
    'Care & Support Survey',
    'Service Users',
    'We would like to know how you feel about the care and support you get from us.',
    [
      question(
        'emoji',
        'Do you feel happy with the care and support you are getting from us?',
        ['Happy', 'Okay', 'Not happy'],
        'Are you happy with the care you get?',
      ),
      question(
        'emoji',
        'Do our care workers listen to what you want?',
        ['Happy', 'Okay', 'Not happy'],
        'Do we listen to you?',
      ),
      question(
        'emoji',
        'Do you feel safe when we support you?',
        ['Happy', 'Okay', 'Not happy'],
        'Do you feel safe?',
      ),
      question(
        'emoji',
        'Can you choose what you do during the day?',
        ['Happy', 'Okay', 'Not happy'],
        'Can you choose what to do?',
      ),
      question(
        'emoji',
        'How do you feel about the activities you can take part in?',
        ['Happy', 'Okay', 'Not happy'],
        'Do you like the things you do?',
      ),
    ],
  ),
  settings: { ...emptySurvey().settings, anonymous: false },
};
const FAMILY = {
  ...fixtureSurvey(
    FAMILY_SURVEY,
    'Family & Advocate Survey',
    'Family / Advocates',
    'Help us understand how we are doing and how we can improve care and support.',
    [
      question(
        'rating',
        'Satisfaction with Communication',
        [
          'Very dissatisfied',
          'Dissatisfied',
          'Neither satisfied nor dissatisfied',
          'Satisfied',
          'Very satisfied',
        ],
        'How satisfied are you with the way we keep you informed?',
      ),
      question(
        'rating',
        'Confidence in Care',
        [
          'Not at all confident',
          'Slightly confident',
          'Moderately confident',
          'Confident',
          'Very confident',
        ],
        'How confident are you in the care and support provided?',
      ),
      question(
        'rating',
        'Responsiveness',
        ['Very slow', 'Slow', 'About right', 'Quick', 'Very quick'],
        'How quickly do we respond to questions or concerns?',
      ),
      question(
        'emoji',
        'Overall Experience',
        ['Very happy', 'Happy', 'Okay', 'Not happy', 'Very unhappy'],
        'How would you rate your overall experience?',
      ),
      { ...question('text', 'Additional Comments'), required: false },
    ],
  ),
  settings: { ...emptySurvey().settings, anonymous: false },
};
const EXTRA = [
  fixtureSurvey(
    'staff-training',
    'Training & Support Feedback',
    'Staff',
    'Tell us about your training and support.',
    [
      question('rating', 'How useful was your recent training?'),
      question('text', 'What could we improve?'),
    ],
  ),
  fixtureSurvey(
    'service-wellbeing',
    'Service User Wellbeing Pulse',
    'Service Users',
    SERVICE.description,
    SERVICE.questions,
  ),
  fixtureSurvey(
    'family-communication',
    'Family Communication Check-in',
    'Family / Advocates',
    FAMILY.description,
    FAMILY.questions,
  ),
];

export function emptyAssignment(survey?: Survey): Assignment {
  return {
    id: crypto.randomUUID(),
    surveyId: survey?.id ?? '',
    audience: survey?.audience ?? 'Staff',
    schedule: 'One-off',
    start: demoDate(),
    due: demoDate(14),
    methods: ['Email'],
    reminders: 2,
    timing: '3 and 1 days before due',
    finalReminder: false,
    target: 85,
    consent: true,
    consentText:
      'Taking part is your choice. Your answers help us improve care and support. Do you agree to take part?',
    anonymous: survey?.settings.anonymous ?? true,
    escalation: true,
    threshold: 2,
    escalateTo: 'Care Home Manager',
    language: 'English (UK)',
    autoAssign: false,
    reassign: false,
    status: 'Draft',
  };
}

function fixtures() {
  const surveys = [STAFF, SERVICE, FAMILY, ...EXTRA].map((survey) => structuredClone(survey));
  const assignments: Assignment[] = surveys.map((survey, index) => ({
    ...emptyAssignment(survey),
    id: 'assignment-' + survey.id,
    start: demoDate(index < 3 ? -20 : 7 + index),
    due: demoDate(16 + index),
    schedule: SCHEDULES[index % SCHEDULES.length],
    methods: index === 1 ? ['Kiosk / Tablet', 'Assisted Completion'] : ['Email', 'SMS Link'],
    status: index < 3 ? 'Active' : 'Scheduled',
  }));
  const copy = [
    'The care team is kind and always explains what is happening.',
    'It would help to have a regular care worker on weekends.',
    'I would like to get updates sooner after a visit.',
    'I enjoy time in the garden and would like more activities outdoors.',
    'My recent training helped me feel more confident at work.',
    'It sometimes takes a while to get a reply.',
  ];
  const scores = [5, 2, 3, 4, 5, 3, 4, 5, 4, 4, 5, 3, 4, 5, 4, 5];
  const responses: Response[] = Array.from({ length: 72 }, (_, index) => {
    const survey = surveys[[1, 2, 0][index % 3]];
    const theme = index % THEMES.length;
    const score = scores[index % scores.length];
    const sample = [0, 1, 3, 4, 6, 7, 9, 12].includes(index);
    return {
      id: 'RSP-' + (25418 - index),
      assignmentId: 'assignment-' + survey.id,
      surveyId: survey.id,
      title: survey.title,
      audience: survey.audience,
      date: demoDate(-Math.round(index * 1.6)),
      location: sample ? LOCATIONS[0] : LOCATIONS[Math.floor(index / 3) % LOCATIONS.length],
      score,
      sentiment: sentiment(score),
      theme: THEMES[theme],
      status:
        index > 12
          ? 'Resolved'
          : score <= 3
            ? 'Needs Action'
            : index % 4 === 0
              ? 'New'
              : 'In Progress',
      message: copy[theme],
      mode:
        survey.audience === 'Service Users'
          ? ['Easy Read', 'Visual Choice', 'Voice Assisted'][Math.floor(index / 3) % 3]
          : 'Standard',
      preferences:
        survey.audience === 'Service Users'
          ? [['Large Text', 'Easy Read'], ['Picture Choices'], ['Voice Playback']][
              Math.floor(index / 3) % 3
            ]
          : [],
      sampleProfile: sample,
      ...(index === 6 || index === 9 || index === 12
        ? {
            action: {
              ...emptyAction(THEMES[theme]),
              notes: [
                'Started weekly gardening sessions.',
                'Shared feedback at the team handover.',
                'Added easy-read service information.',
              ][index / 3 - 2],
            },
            status: 'Resolved' as const,
          }
        : {}),
    };
  });
  const incomplete = responses
    .filter((_, index) => index % 7 === 2)
    .map(({ date, audience, location, mode }) => ({ date, audience, location, mode }));
  return { surveys, assignments, responses, incomplete };
}

export function sentiment(score: number | null): Response['sentiment'] {
  return score === null
    ? 'Unrated'
    : score >= 3.75
      ? 'Positive'
      : score >= 2.75
        ? 'Neutral'
        : 'Negative';
}

export function emptyAction(theme: string): ActionPlan {
  return {
    category: 'Care & Support',
    owner: 'Care Home Manager',
    due: demoDate(7),
    priority: 'Medium',
    theme,
    type: 'Service Improvement',
    notes: '',
    qip: false,
  };
}

type State = ReturnType<typeof fixtures>;
const EMPTY: State = { surveys: [], assignments: [], responses: [], incomplete: [] };

@Injectable({ providedIn: 'root' })
export class SurveyDemo {
  private readonly company = inject(CompanyAccessService).companyId;
  private readonly auth = inject(AuthService);
  private readonly cache = signal<Record<string, State>>({});
  private readonly seeds = new Map<string, State>();
  private readonly key = computed(() =>
    this.company() ? 'cv_survey_demo_v1:' + this.company() : '',
  );
  private readonly state = computed(() => {
    const key = this.key();
    if (!key) return EMPTY;
    const cached = this.cache()[key];
    if (cached) return cached;
    if (!this.seeds.has(key)) {
      this.seeds.set(key, this.read<State>(key) ?? fixtures());
    }
    return this.seeds.get(key)!;
  });
  readonly surveys = computed(() => this.state().surveys);
  readonly assignments = computed(() => this.state().assignments);
  readonly responses = computed(() => this.state().responses);
  readonly incomplete = computed(() => this.state().incomplete ?? []);

  constructor() {
    const sync = (event: StorageEvent) => {
      const key = this.key();
      if (event.key !== key || !key) return;
      const state = this.read<State>(key) ?? fixtures();
      this.cache.update((cache) => ({ ...cache, [key]: state }));
    };
    window.addEventListener('storage', sync);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('storage', sync));
  }

  assignmentStatus(item: Assignment): 'Active' | 'Scheduled' | 'Draft' | 'Closed' {
    if (item.status === 'Draft') return 'Draft';
    if (item.start > demoDate()) return 'Scheduled';
    return item.due < demoDate() ? 'Closed' : 'Active';
  }

  saveSurvey(survey: Survey): boolean {
    const copy = structuredClone(survey);
    const rows = this.surveys();
    return this.save({
      ...this.state(),
      surveys: rows.some((item) => item.id === copy.id)
        ? rows.map((item) => (item.id === copy.id ? copy : item))
        : [...rows, copy],
    });
  }

  saveAssignment(value: Assignment): boolean {
    const copy = structuredClone(value);
    const rows = this.assignments();
    return this.save({
      ...this.state(),
      assignments: rows.some((item) => item.id === copy.id)
        ? rows.map((item) => (item.id === copy.id ? copy : item))
        : [...rows, copy],
    });
  }

  addResponse(response: Response, once: boolean): boolean {
    const key = this.personKey(response.assignmentId);
    if (!key || (once && this.completed(response.assignmentId))) return false;
    if (!this.write(key + ':receipt', response.id)) return false;
    if (!this.save({ ...this.state(), responses: [response, ...this.responses()] })) {
      this.remove(key + ':receipt');
      return false;
    }
    this.remove(key + ':draft');
    return true;
  }

  completed(assignmentId: string): boolean {
    const key = this.personKey(assignmentId);
    const id = key && this.read<string>(key + ':receipt');
    return !!id && this.responses().some((row) => row.id === id);
  }

  draft<T>(assignmentId: string): T | undefined {
    const key = this.personKey(assignmentId);
    return key ? this.read<T>(key + ':draft') : undefined;
  }

  saveDraft(assignmentId: string, value: unknown): boolean {
    const key = this.personKey(assignmentId);
    return !!key && this.write(key + ':draft', value);
  }

  plan(id: string, action: ActionPlan, status: Response['status'], event: string): boolean {
    return this.save({
      ...this.state(),
      responses: this.responses().map((row) =>
        row.id === id
          ? {
              ...row,
              action: structuredClone(action),
              status,
              history: [demoDate() + ' · ' + event, ...(row.history ?? [])],
            }
          : row,
      ),
    });
  }

  private personKey(assignmentId: string): string {
    const user = this.auth.currentUser()?.id;
    return user && this.key() ? this.key() + ':' + JSON.stringify([user, assignmentId]) : '';
  }

  private save(state: State): boolean {
    const key = this.key();
    if (!key || !this.write(key, state)) return false;
    this.cache.update((cache) => ({ ...cache, [key]: state }));
    return true;
  }

  private read<T>(key: string): T | undefined {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null') ?? undefined;
    } catch {
      return undefined;
    }
  }

  private write(key: string, data: unknown): boolean {
    try {
      localStorage.setItem(key, JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }

  private remove(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      return;
    }
  }
}
