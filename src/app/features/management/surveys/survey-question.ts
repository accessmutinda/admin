import { Component, input, output } from '@angular/core';
import { Answer, FACES, Question } from './survey-models';

@Component({
  selector: 'cv-survey-question',
  templateUrl: './survey-question.html',
})
export class SurveyQuestion {
  readonly question = input.required<Question>();
  readonly value = input<Answer>();
  readonly faces = input(true);
  readonly large = input(false);
  readonly answered = output<Answer>();
  protected readonly moods = FACES;

  protected tone(index: number): string | null {
    const item = this.question();
    if (item.type === 'rating') return String(index);
    if (item.type !== 'emoji') return null;
    if (item.options[index] === 'I want help') return 'help';
    const count = item.options.filter((option) => option !== 'I want help').length;
    return String(Math.round(4 - (4 * index) / Math.max(1, count - 1)));
  }

  protected selected(label: string): boolean {
    const value = this.value();
    return Array.isArray(value) ? value.includes(label) : value === label;
  }

  protected choose(label: string): void {
    const item = this.question();
    const value = this.value();
    if (!item.multiple || item.type !== 'choice') {
      this.answered.emit(label);
      return;
    }
    const answers = Array.isArray(value) ? value : [];
    this.answered.emit(
      answers.includes(label) ? answers.filter((answer) => answer !== label) : [...answers, label],
    );
  }

  protected face(count: number, index: number): string {
    return this.moods[Math.round((index * (this.moods.length - 1)) / Math.max(1, count - 1))] ?? '';
  }

  protected matrix(row: number, value: string): void {
    const answers = Array.from(this.question().options, (_, index) => this.value()?.[index] ?? '');
    answers[row] = value;
    this.answered.emit(answers);
  }
}
