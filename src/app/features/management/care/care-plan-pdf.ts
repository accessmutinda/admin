import { jsPDF } from 'jspdf';
import {
  ABOUT_ME_FIELDS,
  PLAN_FIELDS,
  PlanSection,
  PlanVersion,
  inReviewScope,
  DEMO_APPROVAL_LABEL,
  DEFERRED_CARE_AREAS,
} from './care-plan.models';
import { ASSESSMENT_FIELDS } from './care-plan-assessment.models';

export interface CarePlanPdfBrand {
  name: string;
  logo?: string;
}

const AREA_ORDER = [
  'Mobility',
  'Communication',
  'Personal Care',
  'Dressing & Grooming',
  'Continence',
  'Nutrition & Hydration',
  'Mental Health / Behaviour',
  'Social & Community Support',
  'Medication Support',
  'Environment & Home Safety',
  'Managing Money',
  'Daily Routine',
  'Cultural / Religious Needs',
  'End of Life',
  'Home Access & Security',
  'Call Package',
];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function createCarePlanPdf(
  p: PlanVersion,
  brand: CarePlanPdfBrand = { name: 'Care provider' },
) {
  return new CarePlanDocument(p, brand).build();
}

class CarePlanDocument {
  private readonly doc = new jsPDF({ unit: 'mm', format: 'a4' });
  private y = 16;
  private readonly margin = 14;
  private readonly width = 182;
  /** Body text stops here so the footer band stays clear. */
  private readonly contentBottom = 270;

  constructor(
    private readonly plan: PlanVersion,
    private readonly brand: CarePlanPdfBrand,
  ) {}

  build() {
    this.cover();
    this.identityPage();
    this.backgroundPage();
    this.areaPages();
    this.schedulePage();
    this.agreementPage();
    this.taskPage();
    this.riskPage();
    this.finish();
    return this.doc;
  }

  private cover() {
    const company = this.brand.name || 'Care provider';
    const logo = this.brand.logo;
    let top = 12;
    if (logo?.startsWith('data:image/')) {
      try {
        const props = this.doc.getImageProperties(logo);
        const maxW = 92;
        const maxH = 28;
        const scale = Math.min(maxW / props.width, maxH / props.height);
        const format = logo.startsWith('data:image/png') ? 'PNG' : 'JPEG';
        this.doc.addImage(logo, format, this.margin, 10, props.width * scale, props.height * scale);
        top = 10 + props.height * scale + 6;
      } catch {
        top = 16;
      }
    }
    this.y = top;
    const left = 88;
    const right = this.width - left;
    const note = this.plan.demoScope ? 16 : 0;
    const panelH = 52 + note;
    this.doc.setFillColor(228, 228, 228);
    this.doc.rect(this.margin, this.y, left, panelH, 'F');
    this.doc.setDrawColor(40);
    this.doc.rect(this.margin + left, this.y, right, panelH);
    this.doc.setTextColor(30);
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(9);
    const panelTop = this.y;
    this.doc.text(company.toUpperCase(), this.margin + 4, panelTop + 8, { maxWidth: left - 8 });
    this.doc.text('PERSON-CENTRED', this.margin + 4, panelTop + 18);
    this.doc.text('CARE RECORD', this.margin + 4, panelTop + 26);
    this.doc.setFont('helvetica', 'normal');
    this.doc.text(this.year(), this.margin + 4, panelTop + 36);
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(16);
    this.doc.text('CARE PLAN', this.margin + left + 4, panelTop + 9);
    this.doc.setFontSize(11);
    this.doc.text(this.value(this.plan.details['name']), this.margin + left + 4, panelTop + 16, {
      maxWidth: right - 8,
    });
    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(8.5);
    const prepared = this.longDate(this.plan.createdAt);
    const lines = [
      `Date of birth: ${this.longDate(this.plan.details['dob'])}`,
      `Care plan reference: ${this.value(this.plan.details['clientId'], 'To be allocated')}`,
      `Date prepared: ${prepared}`,
      this.plan.status === 'Approved'
        ? `Approved ${this.shortDate(this.plan.approvedAt)} by ${this.value(this.plan.approver)}.`
        : 'This plan is subject to discussion with the individual, completion of outstanding assessments and formal authorisation.',
    ];
    if (this.plan.demoScope) {
      lines.push('PARTIAL DEMO - three available care areas only.');
      lines.push(DEMO_APPROVAL_LABEL.replace('—', '-'));
    }
    let lineY = panelTop + 22;
    for (const line of lines) {
      const wrapped = this.wrap(line, right - 8);
      this.doc.text(wrapped, this.margin + left + 4, lineY);
      lineY += wrapped.length * 3.4;
    }
    this.y = panelTop + panelH + 6;
    this.doc.setFillColor(43, 43, 43);
    const approach = `${company} aims to improve the lives of the people it supports through respect, dignity, compassion and safe, individualised care. Our approach is to help people exercise choice, maintain independence and live safely and well.`;
    const approachLines = this.wrap(approach, this.width - 8);
    const bannerH = 10 + approachLines.length * 3.6;
    this.doc.rect(this.margin, this.y, this.width, bannerH, 'F');
    this.doc.setTextColor(255);
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(8);
    this.doc.text(`${company.toUpperCase()} - OUR APPROACH`, this.margin + 4, this.y + 5);
    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(8);
    this.doc.text(approachLines, this.margin + 4, this.y + 10);
    this.y += bannerH + 6;
    this.doc.setTextColor(30);
    this.rows(
      [
        ['Name of author / assessor', this.value(this.plan.author, 'To be completed')],
        [
          'Registered manager approval',
          this.plan.status === 'Approved'
            ? `${this.value(this.plan.approver)} · ${this.shortDate(this.plan.approvedAt)}`
            : 'Pending - signature on agreement page',
        ],
        [
          'Service user agreement',
          this.plan.participation['involvement']
            ? `${this.plan.participation['source'] || 'Service user'} · ${this.plan.participation['involvement']}`
            : 'To be sought in an accessible way',
        ],
      ],
      [62, this.width - 62],
    );
    if (this.plan.demoScope) {
      this.paragraph(
        `Deferred areas are not part of this partial demonstration: ${DEFERRED_CARE_AREAS.join('; ')}.`,
      );
    }
    this.doc.setFontSize(8);
    this.doc.setFont('helvetica', 'bold');
    this.doc.text(
      'CONFIDENTIAL CARE DOCUMENT - share only with authorised people on a need-to-know basis.',
      105,
      Math.min(this.y + 6, 280),
      { align: 'center' },
    );
  }

  private identityPage() {
    this.contentPage();
    this.heading('INDIVIDUAL NEEDS ASSESSMENT');
    this.heading('CARE PLAN');
    const d = this.plan.details;
    this.rows(
      [
        ['Name', this.value(d['name'])],
        ['Name I would want carers to use', this.value(d['preferred'])],
        ['Date of Birth', this.longDate(d['dob'])],
        ['Home telephone', this.value(d['phone'] || d['mobile'])],
        ['Address', this.value(d['address'])],
        ['Post code', this.value(d['postcode'])],
        ['NHS number', this.value(d['nhs'])],
        ['Gender', this.value(d['gender'])],
        ['Primary language', this.value(d['language'])],
        ['Religion / culture', this.value(d['religion'])],
      ],
      [68, this.width - 68],
    );
    this.gap();
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(10);
    this.doc.text('Issues relating to Capacity:', this.margin, this.y);
    this.y += 4;
    const capacity = this.plan.capacity;
    this.rows(
      [
        [
          'Are there known issues relating to capacity?',
          this.value(capacity['concerns'] || capacity['decision']),
        ],
        ['Is there a power of attorney acting for welfare?', this.value(capacity['welfare'])],
        ['LPA · Property and financial affairs', this.value(capacity['finance'])],
        ["Is someone acting in the adult's best interests?", this.value(capacity['bestInterests'])],
        ['Deputy / advocate and authority', this.value(capacity['deputy'])],
        ['Areas requiring assessment', this.value(capacity['assessment'])],
      ],
      [78, this.width - 78],
    );
    this.gap();
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(10);
    this.doc.text('Contact Information:', this.margin, this.y);
    this.y += 4;
    this.rows(
      [
        ['Next of Kin / contacts', this.value(d['contacts'])],
        ['Email', this.value(d['email'])],
      ],
      [68, this.width - 68],
    );
    const decision = [
      capacity['decision'],
      this.plan.participation['source']
        ? `Participation: ${this.plan.participation['source']} · ${this.plan.participation['involvement'] || 'Not recorded'}`
        : '',
      this.plan.participation['name']
        ? `Representative: ${this.plan.participation['name']} (${this.plan.participation['relationship'] || 'relationship not recorded'})`
        : '',
    ]
      .filter(Boolean)
      .join(' ');
    this.callout(
      'DECISION MAKING',
      decision ||
        "Address the person directly, make reasonable communication adjustments and obtain consent for each activity. Do not treat a relative's view as the person's own decision.",
    );
  }

  private backgroundPage() {
    this.contentPage();
    const about = this.section('About Me');
    this.bar('Background Information / Personal History / Interests');
    this.paragraph(
      [
        about?.fields['background'],
        about?.fields['family'],
        about?.fields['lifestyle'],
        about?.fields['matters'],
        about?.fields['culture'],
      ]
        .filter((part) => part?.trim())
        .join('\n\n'),
    );
    this.bar('Brief Medical History including any known allergies');
    this.paragraph(
      [
        this.plan.details['allergies'] ? `Known allergies: ${this.plan.details['allergies']}` : '',
        this.section('Medication Support')?.fields['situation'],
      ]
        .filter((part) => part?.trim())
        .join('\n\n'),
    );
    this.bar('ABOUT MY NEEDS:');
    this.paragraph(
      [
        about?.fields['situation'],
        about?.fields['strengths'] ? `Strengths: ${about.fields['strengths']}` : '',
        about?.fields['preferences'] ? `Preferences: ${about.fields['preferences']}` : '',
        about?.fields['goal'] ? `Goal: ${about.fields['goal']}` : '',
        about?.fields['actions'],
      ]
        .filter((part) => part?.trim())
        .join('\n\n'),
    );
    const home = this.section('Environment & Home Safety');
    this.callout(
      'HOME ENVIRONMENT',
      [home?.fields['situation'], home?.fields['risks'], this.plan.details['access']]
        .filter((part) => part?.trim())
        .join(' ') || 'Not recorded',
    );
  }

  private areaPages() {
    const sections = AREA_ORDER.map((name) => this.section(name)).filter(
      (section): section is PlanSection => !!section,
    );
    if (!sections.length) return;
    this.contentPage();
    this.heading('Personal Aspects');
    for (const section of sections) this.area(section);
  }

  private area(section: PlanSection) {
    this.ensure(28);
    this.bar(`${section.name}:`);
    const required = section.required ? 'Yes' : 'No';
    this.rows(
      [
        [
          'Current situation with regard to my needs in this area',
          'What assistance is required',
          'Equipment or aids required',
          'Care plan required?',
        ],
        [
          this.value(section.fields['situation']),
          this.value(section.fields['assistance']),
          this.value(section.fields['equipment']),
          section.review ? `${required} · review ${this.shortDate(section.review)}` : required,
        ],
      ],
      [62, 58, 36, 26],
      true,
    );
    this.paragraph(
      `My specific preferences, wishes and choices: ${this.value(section.fields['preferences'])}`,
    );
    for (const [key, label] of [...PLAN_FIELDS, ...ABOUT_ME_FIELDS]) {
      if (['situation', 'assistance', 'equipment', 'preferences'].includes(key)) continue;
      const value = section.fields[key]?.trim();
      if (value) this.paragraph(`${label}: ${value}`);
    }
    if (section.fields['risks']?.trim()) this.callout('RISK', section.fields['risks']);
  }

  private schedulePage() {
    this.contentPage();
    this.heading('When I Would Like My Care and Support');
    const calls = this.plan.packageSnapshot || [];
    const rows: string[][] = [
      ['Day', 'No. of calls', 'Type of call', 'Window', 'Care and support required'],
    ];
    for (let day = 0; day < 7; day++) {
      const matched = calls.filter((call) => (call.weekdays || []).includes(day));
      rows.push([
        DAYS[day],
        matched.length ? String(matched.length) : '-',
        matched.map((call) => call.name || 'Care call').join('; ') || 'Not listed',
        matched.map((call) => `${call.start || ''}-${call.end || ''}`).join('; ') || '-',
        matched
          .map((call) => call.tasks || call.name || '')
          .filter(Boolean)
          .join('; ') || 'No commissioned call recorded',
      ]);
    }
    this.rows(rows, [28, 22, 40, 32, 60], true);
    this.gap();
    this.paragraph(`Care package decision: ${this.value(this.plan.packageDecision)}`);
    this.paragraph(
      `Proposed package: ${this.value(this.plan.packageProposal)} · ${this.value(this.plan.packageStatus)}`,
    );
    const access = this.section('Home Access & Security');
    this.bar('Access to My Home');
    this.paragraph(access?.fields['situation'] || this.plan.details['access']);
    if (access?.fields['assistance']) this.paragraph(access.fields['assistance']);
  }

  private agreementPage() {
    this.contentPage();
    this.heading('My Agreement');
    this.paragraph(
      'I have had an opportunity to discuss this plan, my care and support, my choices and how information will be handled. Agreeing to this document does not replace the right to accept or refuse an individual support task.',
    );
    this.paragraph("Individual's signature: ________________________________  Date: __________");
    this.paragraph(
      `Representative (only if relevant): ${this.value(this.plan.participation['name'])} · ${this.value(this.plan.participation['relationship'])}`,
    );
    this.paragraph('Representative signature: ________________________________  Date: __________');
    this.paragraph(`Assessor / care coordinator: ${this.value(this.plan.author)}`);
    this.paragraph(
      `Registered manager authorisation: ${this.plan.status === 'Approved' ? this.value(this.plan.approver) : '________________________'}  Date: ${this.plan.approvedAt ? this.shortDate(this.plan.approvedAt) : '__________'}`,
    );
    this.paragraph(`Next agreed review date: ${this.longDate(this.plan.review)}`);
    if (this.plan.status !== 'Approved') {
      this.callout(
        'SIGNATURE STATUS',
        'This document is prepared for review and is not evidence of a signed care agreement.',
      );
    }
    if (this.plan.demoSignature) {
      this.ensure(42);
      this.doc.setFillColor(242, 249, 247);
      this.doc.setDrawColor(208, 228, 222);
      this.doc.roundedRect(this.margin, this.y, this.width, 36, 2, 2, 'FD');
      this.doc.setFont('helvetica', 'bold');
      this.doc.setFontSize(10);
      this.doc.setTextColor(30);
      this.doc.text('Demonstration signature', this.margin + 4, this.y + 7);
      this.doc.setFont('times', 'italic');
      this.doc.setFontSize(18);
      this.doc.text(this.plan.demoSignature.name, this.margin + 4, this.y + 16);
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(8);
      this.doc.text(
        'Signed by the authenticated demo approver. Frontend demonstration only - not a verified electronic signature.',
        this.margin + 4,
        this.y + 23,
        { maxWidth: this.width - 8 },
      );
      this.doc.text(
        'Three available sections reviewed; 14 care areas deferred.',
        this.margin + 4,
        this.y + 30,
      );
      this.y += 42;
    }
  }

  private taskPage() {
    const tasks = this.scoped().flatMap((section) =>
      section.fields['actions']?.trim() ? [[section.name, section.fields['actions']]] : [],
    );
    if (!tasks.length) return;
    this.contentPage();
    this.heading('INDIVIDUALISED CARE TASK INSTRUCTIONS');
    this.rows(
      [
        ['Task', 'What the care worker should do'],
        ...tasks.map(([name, action], index) => [`${index + 1}. ${name}`, action]),
      ],
      [52, this.width - 52],
      true,
    );
  }

  private riskPage() {
    this.contentPage();
    this.heading('RISK, SAFEGUARDING AND REVIEW');
    const risks = this.scoped()
      .filter((section) => section.fields['risks']?.trim())
      .map((section) => [
        section.name,
        section.fields['risks'],
        section.fields['actions'] || 'Follow the recorded care plan and escalate concerns.',
      ]);
    if (this.plan.details['risks']?.trim())
      risks.unshift([
        'Key risks',
        this.plan.details['risks'],
        'Follow the recorded escalation instructions.',
      ]);
    this.bar('Priority Risk Controls');
    this.rows(
      [
        ['Risk', 'What is known', 'Safe action / escalation'],
        ...(risks.length ? risks : [['None recorded', 'Not recorded', 'Not recorded']]),
      ],
      [40, 76, 66],
      true,
    );
    this.callout(
      'SAFEGUARDING',
      `Call 999 for immediate danger, fire, severe injury or a life-threatening emergency. For other safeguarding or unmet-care concerns, inform the registered manager at ${this.brand.name || 'the care provider'} and use the local authority adult safeguarding arrangements.`,
    );
    if (this.plan.body.length) {
      this.bar('Body chart');
      for (const mark of this.plan.body) {
        this.paragraph(
          `${mark.view} · ${mark.location}: ${mark.type} · ${mark.description} · Size ${mark.size} · Pain ${mark.pain} · ${this.shortDate(mark.date)} · ${mark.status}`,
        );
      }
    }
    for (const assessment of this.plan.assessments) {
      this.paragraph(
        `${assessment.name}: ${assessment.status} · ${assessment.findings} · ${assessment.action} · Review ${this.shortDate(assessment.review)}`,
      );
      for (const [key, label] of ASSESSMENT_FIELDS[assessment.name] || [])
        if (assessment.fields?.[key]) this.paragraph(`${label}: ${assessment.fields[key]}`);
    }
    this.bar('Review');
    this.paragraph(`Next review: ${this.longDate(this.plan.review)}`);
    this.paragraph(`Quality review: ${this.value(this.plan.qualityReview)}`);
    this.paragraph(
      `Author / reviewer / approval: ${this.value(this.plan.author)} / ${this.value(this.plan.reviewer)} / ${this.value(this.plan.approver)} · ${this.shortDate(this.plan.approvedAt)}`,
    );
    if (this.plan.documentSnapshot?.length)
      this.paragraph(
        `Linked documents: ${this.plan.documentSnapshot.map((d) => `${d.name} v${d.version}`).join('; ')}`,
      );
    for (const review of this.plan.visitEvidenceReviews || []) {
      this.paragraph(`Visit evidence reviewed: ${review.evidenceId} · ${review.by} · ${review.at}`);
      this.paragraph(review.reflection);
    }
  }

  private finish() {
    const pages = this.doc.getNumberOfPages();
    const company = this.brand.name || 'Care provider';
    const footer = `${company} / ${this.initials()} / Care Plan    Ref: ${this.value(this.plan.details['clientId'], 'to be allocated')}    Prepared ${this.shortDate(this.plan.createdAt)} - ${this.plan.status === 'Approved' ? 'approved ' + this.shortDate(this.plan.approvedAt) : 'review/signature pending'}${this.plan.demoScope ? ' | PARTIAL DEMO' : ''}`;
    for (let page = 2; page <= pages; page++) {
      this.doc.setPage(page);
      this.doc.setFillColor(255, 255, 255);
      this.doc.rect(0, this.contentBottom, 210, 297 - this.contentBottom, 'F');
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(8);
      this.doc.setTextColor(90);
      this.doc.text(`Page | ${page - 1}`, 196, 10, { align: 'right' });
      this.doc.text(footer, 105, 282, { align: 'center', maxWidth: 182 });
    }
  }

  private section(name: string) {
    return this.plan.sections.find(
      (section) => section.name === name && inReviewScope(this.plan, section),
    );
  }

  private scoped() {
    return this.plan.sections.filter((section) => inReviewScope(this.plan, section));
  }

  private contentPage() {
    this.doc.addPage();
    this.y = 16;
    this.doc.setTextColor(30);
  }

  private heading(text: string) {
    this.ensure(10);
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(13);
    this.doc.setTextColor(20);
    this.doc.text(text, 105, this.y, { align: 'center' });
    this.y += 8;
  }

  private bar(title: string) {
    this.ensure(9);
    this.doc.setFillColor(230, 230, 230);
    this.doc.rect(this.margin, this.y, this.width, 6.5, 'F');
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(8.5);
    this.doc.setTextColor(20);
    this.doc.text(title, this.margin + 2, this.y + 4.4);
    this.y += 8.5;
  }

  private paragraph(text: string) {
    const lines = this.wrap(this.value(text), this.width);
    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(8.5);
    this.doc.setTextColor(30);
    for (const line of lines) {
      this.ensure(4.2);
      this.doc.text(line, this.margin, this.y);
      this.y += 3.7;
    }
    this.y += 1.5;
  }

  private callout(label: string, body: string) {
    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(8);
    let rest = this.wrap(body, this.width - 6);
    let first = true;
    while (rest.length) {
      const slots = Math.floor((this.contentBottom - this.y - (first ? 8 : 5)) / 3.6);
      if (slots < 1) {
        this.contentPage();
        continue;
      }
      const slice = rest.slice(0, slots);
      rest = rest.slice(slots);
      const height = (first ? 8 : 5) + slice.length * 3.6;
      this.doc.setDrawColor(140);
      this.doc.rect(this.margin, this.y, this.width, height);
      this.doc.setFontSize(8);
      this.doc.setTextColor(20);
      this.doc.setFont('helvetica', 'bold');
      this.doc.text(first ? label : `${label} (continued)`, this.margin + 2, this.y + 4.2);
      this.doc.setFont('helvetica', 'normal');
      this.doc.text(slice, this.margin + 2, this.y + (first ? 8.2 : 8));
      this.y += height + 3;
      first = false;
    }
  }

  private rows(rows: string[][], widths: number[], header = false) {
    const linePitch = 3.5;
    const pad = 3;
    this.doc.setFontSize(7.5);
    const wrapRow = (row: string[], bold: boolean) => {
      this.doc.setFont('helvetica', bold ? 'bold' : 'normal');
      return row.map((cell, cellIndex) => this.wrap(cell || ' ', widths[cellIndex] - 3));
    };
    const headerLines = header ? wrapRow(rows[0], true) : null;
    const draw = (lines: string[][], take: number, bold: boolean, labelColumn: boolean) => {
      const height = take * linePitch + pad;
      let x = this.margin;
      lines.forEach((cellLines, cellIndex) => {
        this.doc.setDrawColor(80);
        if (bold) this.doc.setFillColor(236, 236, 236);
        this.doc.rect(x, this.y, widths[cellIndex], height, bold ? 'FD' : 'S');
        this.doc.setFont('helvetica', bold || (labelColumn && cellIndex === 0) ? 'bold' : 'normal');
        this.doc.setFontSize(7.5);
        this.doc.setTextColor(30);
        this.doc.text(cellLines.slice(0, take), x + 1.4, this.y + 3.4);
        x += widths[cellIndex];
      });
      this.y += height;
    };
    const slots = () => Math.floor((this.contentBottom - this.y - pad) / linePitch);
    rows.forEach((row, index) => {
      const bold = header && index === 0;
      const labelColumn = !header && widths.length === 2;
      let pending = wrapRow(row, bold || labelColumn);
      while (pending.some((lines) => lines.length)) {
        if (slots() < 1) this.contentPage();
        if (header && index > 0 && this.y <= 20 && headerLines) {
          draw(headerLines, Math.max(...headerLines.map((lines) => lines.length)), true, false);
        }
        const room = Math.max(1, slots());
        const take = Math.min(room, Math.max(...pending.map((lines) => lines.length)));
        draw(pending, take, bold, labelColumn);
        pending = pending.map((lines) => lines.slice(take));
        if (pending.some((lines) => lines.length)) this.contentPage();
      }
    });
    this.y += 4;
  }

  private ensure(height: number) {
    if (this.y + height <= this.contentBottom) return;
    this.contentPage();
  }

  private gap() {
    this.y += 3;
  }

  private wrap(text: string, width: number) {
    const lines = this.doc.splitTextToSize(text || ' ', width);
    return (Array.isArray(lines) ? lines : [String(lines)]) as string[];
  }

  private value(text?: string, empty = 'Not recorded') {
    const clean = (text || '').replace(/\s+/g, ' ').trim();
    return clean || empty;
  }

  private year() {
    const match = /^(\d{4})/.exec(this.plan.createdAt || '');
    return match?.[1] || String(new Date().getFullYear());
  }

  private longDate(value?: string) {
    const parsed = this.parseDate(value);
    return parsed
      ? parsed.toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        })
      : this.value(value);
  }

  private shortDate(value?: string) {
    const parsed = this.parseDate(value);
    return parsed
      ? parsed.toLocaleDateString('en-GB', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          timeZone: 'UTC',
        })
      : value?.trim() || 'Not recorded';
  }

  private parseDate(value?: string) {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '');
    if (!match) return null;
    return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  }

  private initials() {
    const titles = new Set(['mr', 'mrs', 'ms', 'miss', 'dr', 'mx']);
    const parts = (this.plan.details['name'] || '')
      .split(/\s+/)
      .filter((part) => part && !titles.has(part.toLowerCase().replace(/\./g, '')));
    return (
      parts
        .slice(0, 3)
        .map((part) => part[0]?.toUpperCase() || '')
        .join('') || 'SU'
    );
  }
}
