import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, input, SecurityContext } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';

const blockTags = new Set(['BR', 'P', 'DIV', 'H3', 'LI', 'UL', 'OL', 'BLOCKQUOTE']);

@Component({
  selector: 'cv-call-instructions',
  template: `<div class="instructions" [innerHTML]="content()"></div>`,
  styles: `
    :host {
      display: block;
      min-width: 0;
      color: #183b56;
      font-size: 12px;
      line-height: 1.6;
    }
    .instructions {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    :host ::ng-deep .instructions h3 {
      font-size: 14px;
      font-weight: 700;
    }
    :host ::ng-deep .instructions :is(ul, ol) {
      padding-inline-start: 20px;
    }
    :host ::ng-deep .instructions ul {
      list-style: disc;
    }
    :host ::ng-deep .instructions ol {
      list-style: decimal;
    }
    :host ::ng-deep .instructions blockquote {
      border-inline-start: 2px solid #bcddea;
      padding-inline-start: 8px;
    }
    :host ::ng-deep .instructions :is(p, h3, ul, ol, blockquote):not(:last-child) {
      margin-bottom: 4px;
    }
  `,
})
export class CallInstructions {
  readonly text = input.required<string>();
  readonly html = input('');
  readonly wordLimit = input<number>();

  private readonly document = inject(DOCUMENT);
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly content = computed(() => {
    const template = this.document.createElement('template');
    const rich = this.sanitizer.sanitize(SecurityContext.HTML, this.html());
    if (rich) template.innerHTML = rich;
    if (!template.content.textContent?.trim()) template.content.textContent = this.text();

    const limit = this.wordLimit();
    if (limit === undefined) return template.innerHTML;

    const textNodes: { node: Text; start: number }[] = [];
    let text = '';
    const read = (node: Node): void => {
      if (node.nodeType === Node.TEXT_NODE) {
        textNodes.push({ node: node as Text, start: text.length });
        text += node.textContent;
        return;
      }
      const block = blockTags.has(node.nodeName);
      if (block) text += ' ';
      node.childNodes.forEach(read);
      if (block) text += ' ';
    };
    read(template.content);

    const words = text.matchAll(/\S+/gu);
    let lastWord: RegExpMatchArray | undefined;
    for (let index = 0; index < limit; index++) lastWord = words.next().value;
    if (!lastWord || words.next().done) return template.innerHTML;

    const end = lastWord.index! + lastWord[0].length;
    const boundary = textNodes.find(
      ({ node, start }) => start < end && start + node.length >= end,
    )!;
    const range = this.document.createRange();
    range.selectNodeContents(template.content);
    range.setEnd(boundary.node, end - boundary.start);
    const preview = this.document.createElement('template');
    preview.content.append(range.cloneContents());
    const tail = this.document.createTreeWalker(preview.content, NodeFilter.SHOW_TEXT);
    let lastText: Text | null = null;
    while (tail.nextNode()) lastText = tail.currentNode as Text;
    lastText?.appendData('…');
    return preview.innerHTML;
  });
}
