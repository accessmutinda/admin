import { jsPDF } from 'jspdf';
import { autoTable, type UserOptions, type CellInput } from 'jspdf-autotable';
import { marColors, type MarExport } from './mar-export';

export function marPdf(data: MarExport) {
  const doc = new jsPDF({ orientation: 'landscape', format: 'a4', unit: 'pt' });
  const width = doc.internal.pageSize.width,
    height = doc.internal.pageSize.height;
  const navy = '#102C47',
    teal = '#007C78',
    muted = '#405E78',
    pale = '#EFF6F8';
  const left = 28,
    right = width - left,
    usable = right - left;
  const margin = { left, right: left, top: 38, bottom: 50 };
  doc.setProperties({
    title: 'Monthly Medication Administration Record · ' + data.month,
    author: 'CareVerity',
  });
  function text(
    value: string,
    x: number,
    y: number,
    size = 8,
    color = navy,
    align: 'left' | 'right' = 'left',
  ) {
    doc
      .setFont('helvetica', 'normal')
      .setFontSize(size)
      .setTextColor(color)
      .text(value, x, y, { align });
  }
  let y = 96;
  function table(options: UserOptions) {
    autoTable(doc, {
      startY: y,
      margin,
      theme: 'plain',
      rowPageBreak: 'avoid',
      styles: {
        fontSize: 8,
        textColor: navy,
        cellPadding: 5,
        overflow: 'linebreak',
        valign: 'middle',
      },
      headStyles: { fillColor: navy, textColor: '#FFFFFF', fontStyle: 'normal' },
      ...options,
    });
    y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  }
  function heading(label: string, min = 50) {
    if (y + min > height - margin.bottom) {
      doc.addPage();
      y = margin.top;
    }
    text(label, left, y + 19, 12);
    y += 29;
  }
  doc.setFillColor(teal).rect(0, 0, width, 8, 'F');
  text('CareVerity', left, 34, 13, teal);
  text(doc.splitTextToSize(data.provider, 430)[0] || '', right, 34, 9, muted, 'right');
  text('Monthly Medication Administration Record', left, 62, 23);
  text(data.month + '  |  ' + data.category, left, 82, 11, muted);
  text('Snapshot ' + data.snapshot, right, 82, 9, muted, 'right');
  table({
    body: [data.info.map(([label]) => label.toUpperCase()), data.info.map(([, value]) => value)],
    styles: {
      fillColor: pale,
      textColor: navy,
      fontSize: 9,
      cellPadding: { top: 4, left: 10, bottom: 9, right: 8 },
    },
    didParseCell: ({ cell, row }) => {
      if (row.index === 0)
        Object.assign(cell.styles, {
          fontSize: 7.5,
          textColor: muted,
          cellPadding: { top: 10, left: 10, bottom: 2, right: 8 },
        });
    },
  });
  heading('Scheduled medicines', 98);
  text(
    'Cells show outcome code and staff initials where recorded',
    right,
    y - 10,
    8,
    muted,
    'right',
  );
  const dayWidth = (usable - 245) / data.report.dates.length;
  const rows: CellInput[][] = data.calendar.map((item) => [
    item.medicine,
    item.support,
    ...(item.cells.length
      ? [item.time, ...item.cells]
      : [{ content: item.time, colSpan: data.report.dates.length + 1 }]),
  ]);
  table({
    head: [data.headings],
    body: rows.length
      ? rows
      : [[{ content: 'No prescriptions for this period.', colSpan: data.headings.length }]],
    styles: {
      textColor: navy,
      fontSize: 7.6,
      cellPadding: 5,
      valign: 'middle',
      lineWidth: 0.45,
      lineColor: '#BED3E3',
      minCellHeight: 42,
    },
    headStyles: {
      fillColor: navy,
      textColor: '#FFFFFF',
      fontStyle: 'normal',
      lineWidth: 0,
      minCellHeight: 24,
    },
    columnStyles: {
      0: { cellWidth: 124 },
      1: { cellWidth: 65, textColor: teal },
      2: { cellWidth: 56 },
    },
    didParseCell: ({ section, column, cell, row }) => {
      if (column.index >= 3) {
        Object.assign(cell.styles, {
          cellWidth: dayWidth,
          halign: 'center',
          cellPadding: 0.6,
          fontSize: 7.1,
        });
        if (section === 'head') {
          if (data.recorded.has(column.index - 3)) cell.styles.fillColor = teal;
        } else {
          cell.styles.fillColor = '#' + (marColors[cell.text[0]] || 'FFFFFF');
          if (cell.text.some((v) => v.length > 3)) cell.styles.fontSize = 5.7;
        }
      } else if (section === 'body' && row.index % 2) cell.styles.fillColor = '#F7FAFC';
    },
  });
  heading('Outcome key', 92);
  const key: CellInput[][] = [];
  data.legend.forEach(([code, label], i) => {
    if (i % 4 === 0) key.push([]);
    key[key.length - 1].push(
      {
        content: code,
        styles: {
          fillColor: '#' + (marColors[code] || 'FFFFFF'),
          halign: 'center',
          cellWidth: 23,
          lineColor: '#BED3E3',
          lineWidth: 0.5,
        },
      },
      label,
    );
  });
  table({ body: key, styles: { fontSize: 7.8, cellPadding: 3.6, textColor: navy } });
  y += 12;
  if (y + 52 > height - 50) {
    doc.addPage();
    y = 38;
  }
  const signatures = data.staff.map((s) =>
    [s.short, s.name, s.short === s.key ? '' : s.key].filter(Boolean).join('  |  '),
  );
  if (data.report.summary.unrecorded)
    signatures.push('Unrecorded outcomes: ' + data.report.summary.unrecorded);
  const notes = data.notes.length ? data.notes : ['No exceptions recorded.'];
  table({
    head: [['Outcome notes', 'Staff signature key']],
    body: Array.from({ length: Math.max(notes.length, signatures.length) }, (_, i) => [
      notes[i] || '',
      signatures[i] || '',
    ]),
    columnStyles: { 0: { cellWidth: usable * 0.7 } },
    styles: {
      fontSize: 8,
      fillColor: pale,
      textColor: navy,
      cellPadding: { top: 3, left: 10, right: 10, bottom: 4 },
    },
    headStyles: {
      fontStyle: 'normal',
      fillColor: pale,
      textColor: navy,
      fontSize: 10,
      cellPadding: 8,
    },
  });
  if (data.entries.length) {
    heading('Administration details', 80);
    table({
      head: [
        [
          'MAR date / slot',
          'Medicine',
          'Outcome / units',
          'Actual time',
          'Staff',
          'Authority / witness',
        ],
      ],
      body: data.entries.map(
        ([
          date,
          slot,
          name,
          outcome,
          units,
          actual,
          key,
          staff,
          ,
          ,
          authority,
          witness,
          attested,
        ]) => [
          date + ' · ' + slot,
          name,
          [outcome, units && units + ' units'].filter(Boolean).join(' · '),
          actual,
          staff + ' · ' + key,
          [
            authority && 'Covert authority ' + authority,
            witness && 'Witness ' + witness,
            attested && 'Attested ' + attested,
          ]
            .filter(Boolean)
            .join('\n'),
        ],
      ),
      alternateRowStyles: { fillColor: pale },
    });
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    if (i > 1)
      text('CareVerity   /   ' + data.info[0][1] + '   /   ' + data.month, left, 24, 9, teal);
    doc.setDrawColor('#BED3E3').line(left, height - 40, right, height - 40);
    text('CareVerity   /   Monthly MAR   /   ' + data.month, left, height - 24, 8, muted);
    text('Page ' + i + ' of ' + pages, right, height - 24, 8, muted, 'right');
  }
  return doc.output('blob');
}
