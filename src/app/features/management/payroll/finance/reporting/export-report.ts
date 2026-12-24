export interface ExportOutput {
  rerun?: boolean;
  headers: boolean;
  summary: string;
  remember: (blob: Blob, name: string) => void;
}
type Row = string[];
export async function download(
  name: string,
  format: string | readonly string[],
  headers: Row,
  rows: Row[],
  current = () => true,
  prepareOnly = false,
  output?: ExportOutput,
  previewMinutes: readonly number[] = [],
) {
  let blob: Blob, ext: string;
  if (typeof format === 'string') {
    ({ blob, ext } = await renderFile(name, format, headers, rows, output, previewMinutes));
  } else {
    // One authorised response feeds every file in the same download.
    const { default: Zip } = await import('jszip');
    const zip = new Zip();
    for (const kind of format) {
      if (!current()) return;
      const file = await renderFile(name, kind, headers, rows, output, previewMinutes);
      zip.file('Report.' + file.ext, await file.blob.arrayBuffer());
    }
    blob = await zip.generateAsync({ type: 'blob' });
    ext = 'zip';
  }
  if (!current()) return;
  const save = () => {
    const filename = name + '.' + ext;
    saveFile(blob, filename);
    output?.remember(blob, filename);
  };
  if (prepareOnly) return save;
  save();
  return undefined;
}

async function renderFile(
  name: string,
  format: string,
  headers: Row,
  rows: Row[],
  output: ExportOutput | undefined,
  previewMinutes: readonly number[],
) {
  let blob: Blob, ext: string;
  if (output?.summary) {
    const width = format === 'CSV' ? headers.length || rows[0]?.length || 1 : 1;
    rows = [[output.summary, ...Array<string>(width - 1).fill('')], ...rows];
  }
  const data = headers.length ? [headers, ...rows] : rows;
  if (format === 'Excel') {
    const { Workbook } = await import('exceljs');
    const book = new Workbook(),
      sheet = book.addWorksheet('Report');
    sheet.addRows(data);
    if (headers.length) sheet.getRow(1).font = { bold: true };
    sheet.columns.forEach((c) => (c.width = 24));
    if (headers.length) sheet.views = [{ state: 'frozen', ySplit: 1 }];
    blob = new Blob([await book.xlsx.writeBuffer()]);
    ext = 'xlsx';
  } else if (format === 'PDF') {
    const { jsPDF } = await import('jspdf'),
      { autoTable } = await import('jspdf-autotable');
    const doc = new jsPDF('l', 'pt', headers.length > 12 ? 'a2' : 'a4');
    doc.text(name, 26, 28);
    autoTable(doc, {
      head: headers.length ? [headers] : [],
      body: rows,
      styles: { fontSize: 8 },
      margin: 26,
      startY: 44,
    });
    blob = doc.output('blob');
    ext = 'pdf';
  } else if (format === 'Word') {
    const { default: Zip } = await import('jszip');
    const zip = new Zip();
    zip.file(
      '[Content_Types].xml',
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    );
    zip.file(
      '_rels/.rels',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    );
    const escape = (x: string) =>
      x.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    zip.file(
      'word/document.xml',
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        rows
          .map(
            (r, index) =>
              '<w:p><w:r><w:t>' +
              r
                .map((x, i) =>
                  escape(
                    headers[i] && !(output?.summary && index === 0) ? headers[i] + ' — ' + x : x,
                  ),
                )
                .join(' | ') +
              '</w:t></w:r></w:p>',
          )
          .join('') +
        '</w:body></w:document>',
    );
    blob = await zip.generateAsync({ type: 'blob' });
    ext = 'docx';
  } else {
    blob = new Blob(
      [
        '\uFEFF' +
          data
            .map((r) =>
              r
                .map((x, index) => {
                  // Permit signed decimals only on known minute fields.
                  const numericMinutes =
                    (previewMinutes.includes(index) ||
                      ['Start variance (min)', 'Duration variance (min)'].includes(
                        headers[index],
                      )) &&
                    /^[+-]?[0-9]+(?:[.][0-9]+)?$/.test(x);
                  const safe = !numericMinutes && /^\s*[=+@-]/.test(x) ? "'" + x : x;
                  return '"' + safe.replaceAll('"', '""') + '"';
                })
                .join(','),
            )
            .join('\r\n'),
      ],
      { type: 'text/csv;charset=utf-8' },
    );
    ext = 'csv';
  }
  return { blob, ext };
}

export function saveFile(blob: Blob, filename: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
