import { Workbook, type Worksheet, type Row } from 'exceljs';
import { marColors, type MarExport } from './mar-export';

export async function marExcel(data: MarExport) {
  const book = new Workbook();
  book.creator = 'CareVerity';
  const fill = (argb: string) => ({
    type: 'pattern' as const,
    pattern: 'solid' as const,
    fgColor: { argb: 'FF' + argb },
  });
  function band(row: Row, color = '102C47', size = 10) {
    row.height = size === 14 ? 29 : 23;
    row.eachCell((cell) => {
      cell.font = { name: 'Calibri', size, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = fill(color);
      cell.alignment = { vertical: 'middle', indent: 1 };
    });
  }
  function sheet(name: string, widths: number[], freeze: number) {
    const ws = book.addWorksheet(name, {
      views: [{ state: 'frozen', xSplit: freeze, ySplit: 4, showGridLines: false }],
      pageSetup: {
        orientation: 'landscape',
        paperSize: 9,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        printTitlesRow: '1:4',
      },
    });
    ws.columns = widths.map((width) => ({ width }));
    ws.headerFooter.oddFooter = '&LCareVerity   /   Monthly MAR&RPage &P of &N';
    for (const [i, text] of [
      name + '   /   ' + data.month,
      data.info[0][1] + '   |   ' + data.category + '   |   ' + data.snapshot,
    ].entries()) {
      ws.mergeCells(i + 2, 1, i + 2, widths.length);
      ws.getCell(i + 2, 1).value = text;
      band(ws.getRow(i + 2), i ? '007C78' : '102C47', i ? 10 : 14);
    }
    return ws;
  }
  function line(ws: Worksheet, values: (string | number)[]) {
    const row = ws.addRow(values);
    let lines = 1;
    row.eachCell((c, i) => {
      c.font = { name: 'Calibri', size: 10, color: { argb: 'FF102C47' } };
      c.fill = fill(row.number % 2 ? 'EFF6F8' : 'F8FBFC');
      c.alignment = { vertical: 'middle', wrapText: true };
      const width = ws.getColumn(i).width || 12;
      lines = Math.max(
        lines,
        c.text
          .split('\n')
          .reduce((n, s) => n + Math.max(1, Math.ceil(s.length / (width * 0.85))), 0),
      );
    });
    row.height = Math.min(405, lines * 15 + 7);
    return row;
  }
  const cal = sheet('Monthly MAR', [38, 18, 14, ...data.report.dates.map(() => 7)], 3);
  const head = cal.addRow(data.headings);
  band(head);
  data.recorded.forEach((i) => (head.getCell(i + 4).fill = fill('007C78')));
  for (const item of data.calendar) {
    const row = line(cal, [item.medicine, item.support, item.time, ...item.cells]);
    if (!item.cells.length) {
      cal.mergeCells(row.number, 3, row.number, data.headings.length);
      row.height = Math.max(58, item.medicine.split('\n').length * 18);
    }
    item.cells.forEach((value, i) => {
      const cell = row.getCell(i + 4);
      cell.fill = fill(marColors[value.split('\n')[0]] || 'FFFFFF');
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    });
  }
  if (!data.calendar.length) line(cal, ['No prescriptions for this period.']);
  cal.addRow([]);
  band(cal.addRow(['Outcome key', 'Code']));
  for (const [code, label] of data.legend)
    line(cal, [label, code]).getCell(2).fill = fill(marColors[code] || 'FFFFFF');
  const records = sheet(
    'Administration records',
    [15, 14, 34, 19, 12, 24, 16, 25, 38, 38, 28, 28, 24],
    2,
  );
  band(records.addRow(data.columns));
  for (const entry of data.entries) {
    const values: (string | number)[] = [...entry];
    if (entry[4] && Number.isFinite(Number(entry[4]))) values[4] = Number(entry[4]);
    line(records, values);
  }
  records.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: Math.max(4, records.rowCount), column: data.columns.length },
  };
  const summary = sheet('Summary', [34, 44, 28], 0);
  band(summary.addRow(['Service user details', 'Recorded value', '']));
  for (const pair of data.info) line(summary, pair);
  const s = data.report.summary;
  band(summary.addRow(['Monthly summary', 'Value', '']));
  line(summary, ['Scheduled doses', s.scheduled]);
  line(summary, ['Doses due', s.due]);
  line(summary, ['Required doses due', s.requiredDue]);
  for (const item of s.outcomes) line(summary, [item.outcome, item.count]);
  line(summary, ['Pending', s.pending]);
  line(summary, ['Unrecorded', s.unrecorded]);
  const rate = line(summary, [
    'Compliance rate',
    s.complianceRate === null ? 'No required doses due' : Number(s.complianceRate) / 100,
  ]);
  rate.getCell(2).numFmt = '0.##%';
  band(summary.addRow(['Staff signature key', 'Name', 'Role']));
  for (const s of data.staff)
    line(summary, [s.short === s.key ? s.key : s.short + ' · ' + s.key, s.name, s.role]);
  return new Blob([await book.xlsx.writeBuffer()], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
