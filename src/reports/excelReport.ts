import ExcelJS from 'exceljs';
import { safePercent, formatRange } from './format.js';

export interface VehiclePartPair {
  createdAt?: string | Date | null;
  plate?: string | null;
  vehicleMake?: string | null;
  vehicleModel?: string | null;
  year?: string | number | null;
  partDescription?: string | null;
}

export interface ReportInput {
  range: { from?: string; to?: string };
  metrics: {
    distinctUsersWhoWrote: number;
    reachedHumanHandoff: number;
    usersWithMoreThanOneInbound: number;
    vehiclePartPairs: VehiclePartPair[];
    usersWon: number;
  };
  meta?: { generatedAt?: Date };
}

// Style constants
const COLORS = {
  brandAccent: 'FF0EA5E9', // Cyan accent
  headerBg: 'FF111827', // Near-black
  headerFont: 'FFFFFFFF', // White
  zebraLight: 'FFF3F4F6', // Very light gray
  notesGray: 'FF6B7280', // Medium gray for notes
};

const FONTS = {
  base: { name: 'Calibri', size: 11 },
  title: { name: 'Calibri', size: 16, bold: true },
  sectionHeader: { name: 'Calibri', size: 12, bold: true },
  header: { name: 'Calibri', size: 11, bold: true, color: { argb: COLORS.headerFont } },
  italic: { name: 'Calibri', size: 11, italic: true },
  notes: { name: 'Calibri', size: 10, color: { argb: COLORS.notesGray } },
};

/**
 * Auto-fit column widths based on content.
 */
function autoFitColumns(
  worksheet: ExcelJS.Worksheet,
  minWidth = 10,
  maxWidth = 42
): void {
  worksheet.columns.forEach((column) => {
    let maxLength = minWidth;

    column.eachCell?.({ includeEmpty: false }, (cell) => {
      const cellValue = cell.value;
      let length = minWidth;

      if (cellValue !== null && cellValue !== undefined) {
        if (typeof cellValue === 'string') {
          length = cellValue.length;
        } else if (typeof cellValue === 'number') {
          length = cellValue.toString().length;
        } else if (cellValue instanceof Date) {
          length = 16; // "yyyy-mm-dd hh:mm"
        } else if (typeof cellValue === 'object' && 'richText' in cellValue) {
          length = (cellValue as ExcelJS.CellRichTextValue).richText
            .map((rt) => rt.text.length)
            .reduce((a, b) => a + b, 0);
        } else {
          length = String(cellValue).length;
        }
      }

      if (length > maxLength) {
        maxLength = length;
      }
    });

    column.width = Math.min(maxLength + 2, maxWidth);
  });
}

/**
 * Apply thin border to a cell.
 */
function applyThinBorder(cell: ExcelJS.Cell): void {
  cell.border = {
    top: { style: 'thin', color: { argb: 'FFE5E7EB' } },
    left: { style: 'thin', color: { argb: 'FFE5E7EB' } },
    bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } },
    right: { style: 'thin', color: { argb: 'FFE5E7EB' } },
  };
}

/**
 * Apply header row styling.
 */
function styleHeaderRow(row: ExcelJS.Row): void {
  row.eachCell((cell) => {
    cell.font = FONTS.header;
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: COLORS.headerBg },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    applyThinBorder(cell);
  });
  row.height = 22;
}

/**
 * Apply zebra striping to data rows.
 */
function applyZebraStriping(
  worksheet: ExcelJS.Worksheet,
  startRow: number,
  endRow: number
): void {
  for (let i = startRow; i <= endRow; i++) {
    const row = worksheet.getRow(i);
    if ((i - startRow) % 2 === 1) {
      row.eachCell((cell) => {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: COLORS.zebraLight },
        };
      });
    }
  }
}

/**
 * Create the Summary sheet.
 */
function createSummarySheet(
  workbook: ExcelJS.Workbook,
  input: ReportInput
): void {
  const sheet = workbook.addWorksheet('Summary');
  const { range, metrics, meta } = input;
  const generatedAt = meta?.generatedAt ?? new Date();

  // Brand accent bar (row 1)
  sheet.mergeCells('A1:Z1');
  const accentRow = sheet.getRow(1);
  accentRow.height = 6;
  sheet.getCell('A1').fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: COLORS.brandAccent },
  };

  // Title row (row 2)
  sheet.mergeCells('A2:F2');
  const titleCell = sheet.getCell('A2');
  titleCell.value = 'WhatsApp Parts Bot – Operational Report';
  titleCell.font = FONTS.title;
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(2).height = 28;

  // Date range and generated timestamp (row 3)
  const rangeStr = formatRange(range.from, range.to);
  const genStr = generatedAt.toISOString().replace('T', ' ').slice(0, 19);

  sheet.getCell('A3').value = 'Date range:';
  sheet.getCell('A3').font = { ...FONTS.base, bold: true };
  sheet.getCell('B3').value = rangeStr;
  sheet.getCell('B3').font = FONTS.base;

  sheet.getCell('D3').value = 'Generated at:';
  sheet.getCell('D3').font = { ...FONTS.base, bold: true };
  sheet.getCell('E3').value = genStr;
  sheet.getCell('E3').font = FONTS.base;

  sheet.getRow(3).height = 18;

  // Empty row
  sheet.getRow(4).height = 12;

  // KPI Section header
  sheet.getCell('A5').value = 'Key Performance Indicators';
  sheet.getCell('A5').font = FONTS.sectionHeader;
  sheet.getRow(5).height = 20;

  // KPI grid (rows 6-9)
  const kpis = [
    ['Distinct users who wrote', metrics.distinctUsersWhoWrote],
    ['Reached human handoff', metrics.reachedHumanHandoff],
    ['Users who wrote > 1 time', metrics.usersWithMoreThanOneInbound],
    ['Users in "Won"', metrics.usersWon],
  ];

  let currentRow = 6;
  kpis.forEach(([label, value]) => {
    const labelCell = sheet.getCell(`A${currentRow}`);
    const valueCell = sheet.getCell(`B${currentRow}`);

    labelCell.value = label as string;
    labelCell.font = FONTS.base;
    labelCell.alignment = { horizontal: 'left' };
    applyThinBorder(labelCell);

    valueCell.value = value as number;
    valueCell.font = { ...FONTS.base, bold: true };
    valueCell.alignment = { horizontal: 'right' };
    applyThinBorder(valueCell);

    currentRow++;
  });

  // Empty row
  sheet.getRow(10).height = 12;

  // Derived rates section
  sheet.getCell('A11').value = 'Derived Rates';
  sheet.getCell('A11').font = FONTS.sectionHeader;
  sheet.getRow(11).height = 20;

  const { distinctUsersWhoWrote, reachedHumanHandoff, usersWithMoreThanOneInbound, usersWon } = metrics;

  const rates = [
    ['Handoff rate', safePercent(reachedHumanHandoff, distinctUsersWhoWrote)],
    ['Repeat writers rate', safePercent(usersWithMoreThanOneInbound, distinctUsersWhoWrote)],
    ['Win rate (of handoffs)', safePercent(usersWon, reachedHumanHandoff)],
  ];

  currentRow = 12;
  rates.forEach(([label, value]) => {
    const labelCell = sheet.getCell(`A${currentRow}`);
    const valueCell = sheet.getCell(`B${currentRow}`);

    labelCell.value = label;
    labelCell.font = FONTS.italic;
    labelCell.alignment = { horizontal: 'left' };
    applyThinBorder(labelCell);

    valueCell.value = value;
    valueCell.font = { ...FONTS.base, bold: true };
    valueCell.alignment = { horizontal: 'right' };
    applyThinBorder(valueCell);

    currentRow++;
  });

  // Empty row
  sheet.getRow(15).height = 12;

  // Notes section
  sheet.getCell('A16').value = 'Notes';
  sheet.getCell('A16').font = FONTS.sectionHeader;
  sheet.getRow(16).height = 18;

  const notes = [
    '• Inbound users counted from ConversationMessage collection; legacy Message used as fallback.',
    '• Human handoff inferred from Conversation creation.',
    '• "Won" status measured from Conversation workflowStatus field.',
  ];

  currentRow = 17;
  notes.forEach((note) => {
    sheet.getCell(`A${currentRow}`).value = note;
    sheet.getCell(`A${currentRow}`).font = FONTS.notes;
    sheet.mergeCells(`A${currentRow}:F${currentRow}`);
    currentRow++;
  });

  // Set column widths
  sheet.getColumn('A').width = 28;
  sheet.getColumn('B').width = 18;
  sheet.getColumn('C').width = 4;
  sheet.getColumn('D').width = 14;
  sheet.getColumn('E').width = 22;
}

/**
 * Create the Vehicle-Part Pairs sheet.
 */
function createVehiclePartPairsSheet(
  workbook: ExcelJS.Workbook,
  pairs: VehiclePartPair[]
): void {
  const sheet = workbook.addWorksheet('Vehicle-Part Pairs');

  // Headers
  const headers = ['CreatedAt', 'Plate', 'Make', 'Model', 'Year', 'PartDescription'];
  const headerRow = sheet.addRow(headers);
  styleHeaderRow(headerRow);

  // Freeze header row
  sheet.views = [{ state: 'frozen', ySplit: 1 }];

  // Sort pairs by createdAt descending
  const sortedPairs = [...pairs].sort((a, b) => {
    const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return dateB - dateA;
  });

  // Add data rows
  sortedPairs.forEach((pair) => {
    let createdAtValue: Date | string = '';
    if (pair.createdAt) {
      const d = new Date(pair.createdAt);
      if (!isNaN(d.getTime())) {
        createdAtValue = d;
      }
    }

    const row = sheet.addRow([
      createdAtValue,
      pair.plate ?? '',
      pair.vehicleMake ?? '',
      pair.vehicleModel ?? '',
      pair.year ?? '',
      pair.partDescription ?? '',
    ]);

    // Apply font
    row.eachCell((cell) => {
      cell.font = FONTS.base;
      applyThinBorder(cell);
    });

    // CreatedAt formatting
    const createdAtCell = row.getCell(1);
    if (createdAtValue instanceof Date) {
      createdAtCell.numFmt = 'yyyy-mm-dd hh:mm';
    }
    createdAtCell.alignment = { horizontal: 'left' };

    // Year right-aligned
    row.getCell(5).alignment = { horizontal: 'right' };
  });

  // Apply zebra striping
  if (sortedPairs.length > 0) {
    applyZebraStriping(sheet, 2, sortedPairs.length + 1);
  }

  // Auto-fit columns
  autoFitColumns(sheet, 10, 42);
}

/**
 * Write the Excel report to a file.
 */
export async function writeExcelReport(
  input: ReportInput,
  filePath: string
): Promise<void> {
  const workbook = new ExcelJS.Workbook();

  workbook.creator = 'WhatsApp Parts Bot';
  workbook.created = new Date();

  // Create sheets
  createSummarySheet(workbook, input);
  createVehiclePartPairsSheet(workbook, input.metrics.vehiclePartPairs);

  // Write to file
  await workbook.xlsx.writeFile(filePath);
}

