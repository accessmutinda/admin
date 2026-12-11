import { jsPDF } from 'jspdf';
import {
  PlanSection,
  PlanVersion,
  inReviewScope,
  DEMO_APPROVAL_LABEL,
} from './care-plan.models';

export interface CarePlanPdfBrand {
  name: string;
  logo?: string;
}

/** Care areas that use the four-column needs table, in the assessment order. */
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
];
const WEEK = [
  ['Monday', 1],
  ['Tuesday', 2],
  ['Wednesday', 3],
  ['Thursday', 4],
  ['Friday', 5],
  ['Saturday', 6],
  ['Sunday', 0],
] as const;

export function createCarePlanPdf(
  p: PlanVersion,
  brand: CarePlanPdfBrand = { name: 'Care provider' },
) {
  return new CarePlanDocument(p, brand).build();
}

class CarePlanDocument {
  private readonly doc = new jsPDF({ unit: 'mm', format: 'a4' });
  private y = 18;
  private readonly margin = 14;
  private readonly width = 182;
  /** Body text stops here so the footer band stays clear. */
  private readonly contentBottom = 272;

  constructor(
    private readonly plan: PlanVersion,
    private readonly brand: CarePlanPdfBrand,
  ) {}

  build() {
    this.cover();
    this.contentPage();
    this.heading('INDIVIDUAL NEEDS ASSESSMENT CARE PLAN');
    this.identity();
    this.capacity();
    this.contacts();
    this.background();
    this.medical();
    this.heading('Personal Aspects');
    for (const name of AREA_ORDER) {
      const section = this.section(name);
      if (section) this.area(section);
    }
    this.routine();
    this.culture();
    this.endOfLife();
    this.schedule();
    this.access();
    this.funding();
    this.agreement();
    this.finish();
    return this.doc;
  }

  private cover() {
    const company = this.brand.name || 'Care provider';
    this.doc.setFillColor(176, 206, 230);
    this.doc.rect(0, 0, 210, 297, 'F');
    const cardX = 28;
    const cardY = 86;
    const cardW = 154;
    const cardH = 118;
    this.doc.setFillColor(255, 255, 255);
    this.doc.rect(cardX, cardY, cardW, cardH, 'F');
    this.placeLogo(company, cardX + 8, cardY + 28, 62, 52);
    const boxX = cardX + 74;
    const boxY = cardY + 22;
    const boxW = 72;
    const boxH = 74;
    this.doc.setFillColor(15, 49, 107);
    this.doc.rect(boxX, boxY, boxW, boxH, 'F');
    const message = `${company} aims to deliver care which improves the lives of its service users by treating them, and their families, with respect, dignity and compassion. We believe that our service should not only be in line with the Care Act, but should deliver excellence and enable people to live their lives safely and well`;
    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(8);
    this.doc.setTextColor(255);
    const lines = this.wrap(message, boxW - 8).slice(0, 16);
    this.doc.text(lines, boxX + 4, boxY + 7);
    this.doc.setFillColor(36, 104, 184);
    this.doc.rect(cardX, cardY + cardH - 3.5, cardW, 3.5, 'F');
    this.doc.setTextColor(30);
  }

  private placeLogo(company: string, x: number, y: number, maxW: number, maxH: number) {
    const logo = this.brand.logo;
    if (logo?.startsWith('data:image/')) {
      try {
        const props = this.doc.getImageProperties(logo);
        const scale = Math.min(maxW / props.width, maxH / props.height);
        const format = logo.startsWith('data:image/png') ? 'PNG' : 'JPEG';
        this.doc.addImage(logo, format, x, y, props.width * scale, props.height * scale);
        return;
      } catch {
        // A missing or unreadable logo still leaves the provider name on the cover.
      }
    }
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(16);
    this.doc.setTextColor(15, 49, 107);
    const lines = this.wrap(company, maxW);
    this.doc.text(lines.slice(0, 4), x, y + 16);
  }

  private identity() {
    const d = this.plan.details;
    this.rows(
      [
        ['Name', this.plain(d['name'])],
        ['Name I would want carers to use', this.plain(d['preferred'])],
        ['Date of Birth', this.mediumDate(d['dob'])],
        ['Tel No', this.plain(d['phone'] || d['mobile'])],
        ['Address', this.plain(d['address'])],
        ['Post code', this.plain(d['postcode'])],
      ],
      [78, this.width - 78],
    );
  }

  private capacity() {
    this.title('Issues relating to Capacity:');
    const capacity = this.plan.capacity;
    const concerns = this.yesNo(capacity['concerns']);
    const welfare = this.plain(capacity['welfare'], '');
    const welfareYes = this.looksYes(welfare);
    const acting = [
      capacity['bestInterests'],
      capacity['deputy'],
      this.plan.participation['name']
        ? `${this.plan.participation['name']} (${this.plan.participation['relationship'] || 'representative'})`
        : '',
    ]
      .map((part) => this.plain(part, ''))
      .filter(Boolean)
      .join('. ');
    this.rows(
      [
        ['Are there known issues relating to Capacity?', concerns],
        [
          'If Yes, please give details',
          concerns === 'YES'
            ? this.plain(capacity['decision'] || capacity['assessment'])
            : ' ',
        ],
        [
          "Is there a power of attorney acting for the service user's welfare?",
          welfare ? (welfareYes ? 'YES' : 'No') : 'Not recorded',
        ],
        ['If yes, please give details', welfareYes ? welfare : ' '],
        [
          "Is there someone acting in the service user's best interests?",
          acting ? 'YES' : this.yesNo(capacity['bestInterests']),
        ],
        ['If yes, please give details', acting || ' '],
      ],
      [112, this.width - 112],
    );
  }

  private contacts() {
    this.title('Contact Information:');
    const lines = (this.plan.details['contacts'] || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const rows = lines.map((line) => {
      const split = line.indexOf(':');
      return split > 0 && split < 42
        ? [line.slice(0, split), line.slice(split + 1).trim()]
        : ['Contact', line];
    });
    if (this.plan.details['email']) rows.push(['Email', this.plan.details['email']]);
    if (this.plan.details['nhs']) rows.push(['NHS number', this.plan.details['nhs']]);
    this.rows(rows.length ? rows : [['Contacts', 'Not recorded']], [52, this.width - 52]);
  }

  private background() {
    this.title('Background information / personal history interests');
    const about = this.section('About Me');
    const history = [
      about?.fields['background'],
      about?.fields['family'],
      about?.fields['lifestyle'],
      about?.fields['matters'],
      about?.fields['culture'],
      about?.fields['situation'],
      about?.fields['changes']
        ? `Review ${this.reviewDate(about.review)}:\n${about.fields['changes']}`
        : '',
    ]
      .map((part) => (part || '').trim())
      .filter(Boolean)
      .join('\n\n');
    this.paragraph(history);
    for (const review of this.plan.visitEvidenceReviews || []) {
      this.paragraph(`Review ${this.reviewDate(review.at)}:\n${review.reflection}`);
    }
  }

  private medical() {
    this.title('Brief Medical History including any known allergies');
    const items = [
      ...this.splitList(this.plan.details['allergies']).map((item) => `Known allergy: ${item}`),
      ...this.splitList(this.plan.details['risks']),
      this.section('Medication Support')?.fields['situation'],
    ].filter((item): item is string => !!item?.trim());
    this.paragraph(items.length ? items.map((item) => `- ${this.plain(item, '')}`).join('\n') : '');
    if (this.plan.body.length) {
      this.paragraph(
        this.plan.body
          .map(
            (mark) =>
              `- ${mark.view} ${mark.location}: ${mark.type}. ${mark.description}. Size ${mark.size}. Pain ${mark.pain}. ${this.shortDate(mark.date)}. ${mark.status}`,
          )
          .join('\n'),
      );
    }
    for (const assessment of this.plan.assessments) {
      this.paragraph(
        `${assessment.name}: ${assessment.status}. ${assessment.findings} ${assessment.action} Review ${this.shortDate(assessment.review)}`,
      );
    }
  }

  private area(section: PlanSection) {
    const situation = [
      section.fields['situation'],
      section.fields['strengths'] ? `Strengths: ${section.fields['strengths']}` : '',
      section.fields['goal'] ? `Goal: ${section.fields['goal']}` : '',
      section.fields['risks'] ? `Risk: ${section.fields['risks']}` : '',
      section.fields['changes']
        ? `Review ${this.reviewDate(section.review)}:\n${section.fields['changes']}`
        : '',
    ]
      .map((part) => (part || '').trim())
      .filter(Boolean)
      .join('\n\n');
    const assistance = [section.fields['assistance'], section.fields['actions']]
      .map((part) => (part || '').trim())
      .filter(Boolean)
      .join('\n');
    this.rows(
      [
        [
          'Current situation with regard to my needs in this area.',
          'What assistance is required',
          'Equipment or aids required',
          'Care plan required?',
        ],
        [
          this.plain(situation),
          this.bullets(assistance),
          this.plain(section.fields['equipment'], 'No equipment or aid is required.'),
          section.required ? 'YES' : 'No',
        ],
      ],
      [70, 56, 34, 22],
      true,
    );
    this.paragraph(
      `My specific preferences, wishes, and choices about how I would like to be supported in this care are: ${this.plain(section.fields['preferences'])}`,
    );
  }

  private routine() {
    const section = this.section('Daily Routine');
    if (!section) return;
    this.title('The following daily routine is important to me:');
    this.paragraph(`MORNING\n\nUsual waking-up time:\n${this.plain(section.fields['goal'], 'Not recorded')}`);
    this.paragraph(
      `I like to spend the morning doing the following things:\n${this.plain(section.fields['situation'])}`,
    );
    this.paragraph(
      `AFTERNOON\n\nI like to spend the afternoon doing the following things:\n${this.plain(section.fields['preferences'])}`,
    );
    this.paragraph(
      `EVENING:\n\nI like to spend the evening doing the following things:\n${this.plain(section.fields['actions'])}`,
    );
    this.paragraph(`NIGHT:\n\nUsual Bedtime:\n${this.plain(section.fields['changes'])}`);
    this.paragraph(
      `Other important things that are part of my daily routine include:\n${this.plain(section.fields['risks'] || section.fields['assistance'])}`,
    );
  }

  private culture() {
    const section = this.section('Cultural / Religious Needs');
    const company = this.brand.name || 'the care provider';
    const needs = [
      section?.fields['situation'],
      section?.fields['preferences'],
      this.plan.details['religion'] ? `Religion / culture: ${this.plan.details['religion']}` : '',
      this.plan.details['language'] ? `Language: ${this.plan.details['language']}` : '',
      section?.fields['culture'],
    ]
      .map((part) => (part || '').trim())
      .filter(Boolean)
      .join('\n\n');
    if (!needs && !section) return;
    this.title(
      `Do you have any specific needs which ${company} needs to meet in relation to your sexuality, Culture or Religion?`,
    );
    this.paragraph(needs);
    this.title('Other information I would like you to consider');
    this.paragraph(
      [section?.fields['actions'], section?.fields['risks'], this.section('About Me')?.fields['culture']]
        .map((part) => (part || '').trim())
        .filter(Boolean)
        .join('\n\n'),
    );
  }

  private endOfLife() {
    const section = this.section('End of Life');
    if (!section) return;
    this.title('My wishes in relation to End of Life Care:');
    this.rows(
      [
        [
          '',
          'My views on issues in relation to my care at the End of Life.',
          'What assistance is required',
          'Care plan required?',
        ],
        [
          'End of life wishes',
          this.plain(section.fields['situation'] || section.fields['preferences']),
          this.plain(section.fields['assistance'], 'No assistance is required.'),
          section.required ? 'YES' : 'No',
        ],
      ],
      [36, 70, 52, 24],
      true,
    );
    this.paragraph('I have an advanced directive in place: Not recorded');
    this.paragraph('People who are aware of the advanced directive: Not recorded');
  }

  private schedule() {
    this.title('When I would like my care and support');
    const calls = this.plan.packageSnapshot || [];
    const rows: string[][] = [
      [
        'When I would like my care and support',
        'No of calls',
        'Type of call',
        'Length of visit',
        'Care and support required.',
      ],
    ];
    for (const [label, day] of WEEK) {
      const matched = calls.filter((call) => (call.weekdays || []).includes(day));
      rows.push([
        label,
        matched.length ? String(matched.length) : '-',
        matched
          .map((call) =>
            [call.name || 'Care call', call.start && call.end ? `${call.start} to ${call.end}` : '']
              .filter(Boolean)
              .join(' '),
          )
          .join('\n') || '-',
        matched.map((call) => this.duration(call.start, call.end)).join('\n') || '-',
        matched.length
          ? matched
              .map((call) => call.tasks)
              .filter((task) => task?.trim())
              .join('\n') || 'YES'
          : 'No',
      ]);
    }
    this.rows(rows, [42, 22, 48, 32, 38], true);
  }

  private access() {
    const section = this.section('Home Access & Security');
    this.title('Access to my home:');
    this.rows(
      [
        [
          'I am able to let care workers into my home',
          this.plain(
            [section?.fields['situation'], section?.fields['equipment'], this.plan.details['access']]
              .filter((part) => part?.trim())
              .join('\n'),
          ),
        ],
        ['Is a key safe in place', 'Not recorded'],
        ['Key safe number', 'Not recorded'],
        [
          'Other key holders (in case of emergency)',
          this.plain(section?.fields['assistance'], 'Not recorded'),
        ],
      ],
      [78, this.width - 78],
    );
  }

  private funding() {
    this.title('How my care/support is paid for:');
    this.paragraph(
      `Funding details:\n${this.plain(
        [this.plan.packageDecision, this.plan.packageProposal, this.plan.packageStatus]
          .filter((part) => part?.trim())
          .join('. '),
      )}`,
    );
  }

  private agreement() {
    const company = this.brand.name || 'the care provider';
    this.title('My Agreement:');
    this.paragraph(
      `I understand that ${company} has put together my care and support plan which explains how I want to be supported and that all information given will only be shared on a needs to know basis.`,
    );
    if (this.plan.demoScope) {
      this.paragraph(`PARTIAL DEMO - three available care areas only. ${DEMO_APPROVAL_LABEL.replace('—', '-')}`);
    }
    const signed = this.plan.status === 'Approved' ? this.shortDate(this.plan.approvedAt) : '__________';
    this.paragraph(`Individual's signature: ________________________________  Date: ${signed}`);
    this.paragraph('(Next Kin)');
    this.paragraph('Other people involved in my assessment:');
    this.paragraph(
      `Representatives Name: ${this.plain(this.plan.participation['name'], '')}`,
    );
    this.paragraph('Representatives signature: ________________________________');
    this.paragraph(
      `Relationship to individual: ${this.plain(this.plan.participation['relationship'], '')}  Date: ${signed}`,
    );
    this.paragraph(`${company} staff name: ${this.plain(this.plan.author)}`);
    this.paragraph(
      `${company} staff signature: ________________________________  Date: ${signed}`,
    );
    this.paragraph(
      `Registered manager: ${
        this.plan.status === 'Approved' ? this.plain(this.plan.approver) : '________________________'
      }  Next review: ${this.mediumDate(this.plan.review)}`,
    );
    if (this.plan.status !== 'Approved') {
      this.paragraph(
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

  private finish() {
    const pages = this.doc.getNumberOfPages();
    const footer = this.footer();
    for (let page = 2; page <= pages; page++) {
      this.doc.setPage(page);
      this.doc.setFillColor(255, 255, 255);
      this.doc.rect(0, this.contentBottom, 210, 297 - this.contentBottom, 'F');
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(9);
      this.doc.setTextColor(40);
      this.doc.text(`Page | ${page - 1}`, 196, 12, { align: 'right' });
      this.doc.setFontSize(8);
      this.doc.text(footer, 105, 284, { align: 'center', maxWidth: 182 });
    }
  }

  private footer() {
    const code = this.companyCode();
    const postcode = this.postcodeParts();
    const dob = this.slashDate(this.plan.details['dob']);
    const prepared = this.slashDate(this.plan.approvedAt || this.plan.createdAt);
    const reviewed = this.slashDate(this.plan.review || this.plan.approvedAt || this.plan.createdAt);
    const identity = [code, postcode, dob].filter(Boolean).join('/');
    return `${identity}    Care Plan:${prepared}    Ref:${this.plain(this.plan.details['clientId'], 'to be allocated')}   Doc Reviewed ${reviewed}.${this.plan.demoScope ? ' PARTIAL DEMO' : ''}`;
  }

  private companyCode() {
    const skip = new Set(['of', 'and', 'the', 'for', 'a']);
    const letters = (this.brand.name || 'Care')
      .split(/\s+/)
      .filter((word) => word && !skip.has(word.toLowerCase()))
      .map((word) => word[0]?.toUpperCase() || '')
      .join('');
    return letters.slice(0, 6) || 'CARE';
  }

  private postcodeParts() {
    const clean = (this.plan.details['postcode'] || '').toUpperCase().replace(/\s+/g, '');
    const match = /^([A-Z]{1,2}\d[A-Z\d]?)(\d[A-Z]{2})$/.exec(clean);
    return match ? `${match[1]}/${match[2]}` : clean;
  }

  private section(name: string) {
    return this.plan.sections.find(
      (section) => section.name === name && inReviewScope(this.plan, section),
    );
  }

  private contentPage() {
    this.doc.addPage();
    this.y = 18;
    this.doc.setTextColor(30);
  }

  private heading(text: string) {
    this.ensure(12);
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(13);
    this.doc.setTextColor(20);
    const lines = this.wrap(text, this.width - 24);
    this.doc.text(lines, 105, this.y, { align: 'center' });
    this.y += lines.length * 6 + 4;
  }

  private title(text: string) {
    const lines = this.wrap(text, this.width);
    this.ensure(6 + lines.length * 5);
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(11);
    this.doc.setTextColor(20);
    this.doc.text(lines, this.margin, this.y);
    this.y += lines.length * 5 + 2;
  }

  private paragraph(text: string) {
    const lines = this.wrap(this.plain(text), this.width);
    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(9);
    this.doc.setTextColor(30);
    for (const line of lines) {
      this.ensure(4.4);
      this.doc.text(line, this.margin, this.y);
      this.y += 4;
    }
    this.y += 2;
  }

  private rows(rows: string[][], widths: number[], header = false) {
    const linePitch = 3.6;
    const pad = 3.2;
    this.doc.setFontSize(8);
    const wrapRow = (row: string[], bold: boolean) => {
      this.doc.setFont('helvetica', bold ? 'bold' : 'normal');
      return row.map((cell, cellIndex) => this.wrap(cell || ' ', widths[cellIndex] - 3));
    };
    const headerLines = header ? wrapRow(rows[0], true) : null;
    const draw = (lines: string[][], take: number, bold: boolean, labelColumn: boolean) => {
      const height = take * linePitch + pad;
      let x = this.margin;
      lines.forEach((cellLines, cellIndex) => {
        this.doc.setDrawColor(60);
        if (bold) this.doc.setFillColor(236, 236, 236);
        this.doc.rect(x, this.y, widths[cellIndex], height, bold ? 'FD' : 'S');
        this.doc.setFont('helvetica', bold || (labelColumn && cellIndex === 0) ? 'bold' : 'normal');
        this.doc.setFontSize(8);
        this.doc.setTextColor(30);
        this.doc.text(cellLines.slice(0, take), x + 1.4, this.y + 3.6);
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
        if (header && index > 0 && this.y <= 22 && headerLines) {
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

  private wrap(text: string, width: number) {
    const lines = this.doc.splitTextToSize(text || ' ', width);
    return (Array.isArray(lines) ? lines : [String(lines)]) as string[];
  }

  private bullets(text: string) {
    const parts = text
      .split(/\n+/)
      .map((part) => part.replace(/^[-*•]\s*/, '').trim())
      .filter(Boolean);
    if (!parts.length) return 'Not recorded';
    return parts.map((part) => `- ${part}`).join('\n');
  }

  private splitList(value?: string) {
    return (value || '')
      .split(/[;\n]+/)
      .map((part) => part.trim())
      .filter(Boolean);
  }

  private plain(text?: string, empty = 'Not recorded') {
    const clean = (text || '')
      .replace(/\r/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return clean || empty;
  }

  private yesNo(value?: string) {
    const text = (value || '').trim().toLowerCase();
    if (!text || text === 'not recorded') return 'Not recorded';
    if (text === 'yes' || text.startsWith('yes')) return 'YES';
    if (text === 'no' || text.startsWith('no')) return 'No';
    return 'Not recorded';
  }

  private looksYes(value: string) {
    const text = value.trim().toLowerCase();
    return !!text && text !== 'no' && text !== 'not recorded' && !text.startsWith('no ');
  }

  private duration(start?: string, end?: string) {
    const from = this.minutes(start);
    const to = this.minutes(end);
    if (from == null || to == null || from === to) return '-';
    const minutes = (to - from + 1440) % 1440;
    if (minutes % 60 === 0) return `${minutes / 60} Hours`;
    const hours = Math.floor(minutes / 60);
    return hours ? `${hours}h ${minutes % 60}m` : `${minutes} mins`;
  }

  private minutes(value?: string) {
    const match = /^(\d{1,2}):(\d{2})/.exec(value || '');
    if (!match) return null;
    return Number(match[1]) * 60 + Number(match[2]);
  }

  private mediumDate(value?: string) {
    const parsed = this.parseDate(value);
    if (!parsed) return this.plain(value);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${parsed.getUTCDate()}-${months[parsed.getUTCMonth()]}-${parsed.getUTCFullYear()}`;
  }

  private shortDate(value?: string) {
    return this.slashDate(value) || this.plain(value);
  }

  private reviewDate(value?: string) {
    return this.slashDate(value) || 'date not recorded';
  }

  private slashDate(value?: string) {
    const parsed = this.parseDate(value);
    if (!parsed) return '';
    const day = String(parsed.getUTCDate()).padStart(2, '0');
    const month = String(parsed.getUTCMonth() + 1).padStart(2, '0');
    return `${day}/${month}/${parsed.getUTCFullYear()}`;
  }

  private parseDate(value?: string) {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '');
    if (!match) return null;
    return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  }
}
