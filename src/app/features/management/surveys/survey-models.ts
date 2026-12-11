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
  updatedAt?: string;
  etag?: string;
  settings: Record<'plain' | 'voice' | 'large' | 'emoji' | 'anonymous' | 'once', boolean>;
  questions: Question[];
}
export const DELIVERY = [
  { label: 'Email', icon: 'mail', hint: 'Send a sign-in link to eligible recipients' },
  { label: 'Kiosk / Tablet', icon: 'tablet', hint: 'Shared device mode' },
  {
    label: 'Worker App Prompt',
    icon: 'smartphone',
    hint: 'Available under Surveys in the Staff Portal',
  },
  {
    label: 'Family Portal',
    icon: 'diversity_3',
    hint: 'Available to eligible family members and advocates',
  },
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
  status: 'Active' | 'Scheduled' | 'Draft' | 'Closed' | 'Waiting for trigger';
  triggerDays?: number;
  triggerEvent?: '' | 'incidents' | 'complaints';
  etag?: string;
  serviceUserId?: string;
  staffUserId?: string;
}
export const THEMES = [
  'Care & Kindness',
  'Staffing & Continuity',
  'Communication & Updates',
  'Activities & Engagement',
  'Training & Support',
  'Waiting Times',
];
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
  serviceUserId?: string;
  serviceUserName?: string;
  qualityActionId?: string;
  suggestedOwner?: string;
  respondentName?: string;
  followUpRequested?: boolean;
  escalated?: boolean;
  etag?: string;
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
    hint: 'Keep responses anonymous in review and out of individual service user records.',
  },
  {
    key: 'once',
    label: 'One Response Per Person',
    icon: 'person_check',
    hint: 'Limit responses to one per assignment recipient.',
  },
] as const;
export const FACES = ['😄', '🙂', '😐', '🙁', '😞'];
export const AGREEMENT = [
  'Strongly agree',
  'Agree',
  'Neither agree nor disagree',
  'Disagree',
  'Strongly disagree',
];

export function surveyDate(offset = 0): string {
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
    settings: {
      plain: true,
      voice: true,
      large: true,
      emoji: true,
      anonymous: audience !== 'Service Users',
      once: true,
    },
  };
}

export function staffTemplate(): Survey {
  return {
    ...emptySurvey(),
    title: 'Staff Experience & Wellbeing Survey',
    description: 'A short survey about your work, wellbeing and the support you receive.',
    questions: [
      question('rating', 'I feel I have the right support to manage my workload.'),
      question('choice', 'Communication within my team is clear and effective.', AGREEMENT),
      question('emoji', 'I have regular and useful supervision.'),
      question('yes-no', 'I have the training I need to do my job well.'),
      { ...question('text', 'How could we improve staff wellbeing?'), required: false },
    ],
  };
}

export function emptyAssignment(survey?: Survey): Assignment {
  return {
    id: crypto.randomUUID(),
    surveyId: survey?.id ?? '',
    audience: survey?.audience ?? 'Staff',
    schedule: 'One-off',
    start: surveyDate(),
    due: surveyDate(14),
    methods: [defaultMethod(survey?.audience ?? 'Staff')],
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
    escalateTo: '',
    language: 'English (UK)',
    autoAssign: false,
    reassign: false,
    status: 'Draft',
  };
}

export function emptyAction(theme: string): ActionPlan {
  return {
    category: 'Care & Support',
    owner: '',
    due: surveyDate(7),
    priority: 'Medium',
    theme,
    type: 'Service Improvement',
    notes: '',
    qip: false,
  };
}

export function defaultMethod(audience: Audience): string {
  return {
    Staff: 'Worker App Prompt',
    'Family / Advocates': 'Family Portal',
    'Service Users': 'Assisted Completion',
  }[audience];
}
