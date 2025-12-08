import ExcelJS from 'exceljs';
import { formatRange, asPercentFormula, fmtDateRange, parseDate } from './format.js';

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

// ============================================================================
// STYLE DEFINITIONS
// ============================================================================

const COLORS = {
  brandAccent: 'FF0EA5E9', // Cyan accent
  headerBg: 'FF111827', // Near-black
  headerFont: 'FFFFFFFF', // White
  zebraLight: 'FFF3F4F6', // Very light gray
  notesGray: 'FF6B7280', // Medium gray for notes
  kpiValueBg: 'FFDBEAFE', // Light blue for KPI values
  rateValueBg: 'FFECFDF5', // Light green for rates
};

/**
 * Build shared cell styles.
 */
function buildStyles() {
  return {
    title: {
      font: { name: 'Calibri', size: 18, bold: true, color: { argb: 'FF1F2937' } },
      alignment: { vertical: 'middle' as const, horizontal: 'left' as const },
    },
    subheader: {
      font: { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF374151' } },
      alignment: { vertical: 'middle' as const, horizontal: 'left' as const },
    },
    kpiLabel: {
      font: { name: 'Calibri', size: 11 },
      alignment: { vertical: 'middle' as const, horizontal: 'left' as const },
    },
    kpiValue: {
      font: { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF1E40AF' } },
      alignment: { vertical: 'middle' as const, horizontal: 'right' as const },
      fill: {
        type: 'pattern' as const,
        pattern: 'solid' as const,
        fgColor: { argb: COLORS.kpiValueBg },
      },
    },
    rateLabel: {
      font: { name: 'Calibri', size: 11, italic: true },
      alignment: { vertical: 'middle' as const, horizontal: 'left' as const },
    },
    rateValue: {
      font: { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF047857' } },
      alignment: { vertical: 'middle' as const, horizontal: 'right' as const },
      fill: {
        type: 'pattern' as const,
        pattern: 'solid' as const,
        fgColor: { argb: COLORS.rateValueBg },
      },
    },
    header: {
      font: { name: 'Calibri', size: 11, bold: true, color: { argb: COLORS.headerFont } },
      fill: {
        type: 'pattern' as const,
        pattern: 'solid' as const,
        fgColor: { argb: COLORS.headerBg },
      },
      alignment: { vertical: 'middle' as const, horizontal: 'center' as const },
    },
    notes: {
      font: { name: 'Calibri', size: 10, color: { argb: COLORS.notesGray } },
    },
    base: {
      font: { name: 'Calibri', size: 11 },
    },
  };
}

const STYLES = buildStyles();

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
 * Auto-fit column widths based on content.
 */
function autoFitColumns(
  worksheet: ExcelJS.Worksheet,
  minWidth = 10,
  maxWidth = 50
): void {
  worksheet.columns.forEach((column) => {
    let maxLength = minWidth;

    column.eachCell?.({ includeEmpty: false }, (cell) => {
      const cellValue = cell.value;
      let length = minWidth;

      if (cellValue !== null && cellValue !== undefined) {
        if (typeof cellValue === 'string') {
          length = Math.min(cellValue.length, 60);
        } else if (typeof cellValue === 'number') {
          length = cellValue.toString().length + 2;
        } else if (cellValue instanceof Date) {
          length = 16;
        } else if (typeof cellValue === 'object' && 'formula' in cellValue) {
          length = 10; // formulas display shorter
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
 * Apply header row styling.
 */
function styleHeaderRow(row: ExcelJS.Row): void {
  row.eachCell((cell) => {
    Object.assign(cell, { font: STYLES.header.font, fill: STYLES.header.fill });
    cell.alignment = STYLES.header.alignment;
    applyThinBorder(cell);
  });
  row.height = 24;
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
        if (!cell.fill || (cell.fill as ExcelJS.FillPattern).pattern !== 'solid') {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: COLORS.zebraLight },
          };
        }
      });
    }
  }
}

// ============================================================================
// SUMMARY SHEET
// ============================================================================

/**
 * Create the Summary sheet with KPIs and derived rates (as Excel formulas).
 */
function createSummarySheet(workbook: ExcelJS.Workbook, input: ReportInput): void {
  const sheet = workbook.addWorksheet('Summary');
  const { range, metrics, meta } = input;
  const generatedAt = meta?.generatedAt ?? new Date();

  // Brand accent bar (row 1)
  sheet.mergeCells('A1:G1');
  sheet.getRow(1).height = 6;
  sheet.getCell('A1').fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: COLORS.brandAccent },
  };

  // Title row (row 2)
  sheet.mergeCells('A2:G2');
  const titleCell = sheet.getCell('A2');
  titleCell.value = 'WhatsApp Parts Bot – Operational Report';
  titleCell.font = STYLES.title.font;
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  sheet.getRow(2).height = 36;

  // Date range and generated timestamp (row 3)
  const startDate = parseDate(range.from);
  const endDate = parseDate(range.to);
  const rangeStr = fmtDateRange(startDate, endDate);
  const genStr = generatedAt.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

  sheet.mergeCells('A3:G3');
  const subTitleCell = sheet.getCell('A3');
  subTitleCell.value = `Period: ${rangeStr}  |  Generated: ${genStr}`;
  subTitleCell.font = { name: 'Calibri', size: 11, color: { argb: 'FF6B7280' } };
  subTitleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  sheet.getRow(3).height = 22;

  // Empty row
  sheet.getRow(4).height = 14;

  // KPI Section header (row 5)
  sheet.getCell('A5').value = 'Key Performance Indicators';
  sheet.getCell('A5').font = STYLES.subheader.font;
  sheet.mergeCells('A5:C5');
  sheet.getRow(5).height = 24;

  // KPI grid with cell references for formulas
  const kpiRows = {
    distinct: 6,
    handoff: 7,
    repeat: 8,
    won: 9,
  };

  // Row 6: Distinct users who wrote
  sheet.getCell(`A${kpiRows.distinct}`).value = 'Distinct users who wrote';
  sheet.getCell(`A${kpiRows.distinct}`).font = STYLES.kpiLabel.font;
  sheet.getCell(`B${kpiRows.distinct}`).value = metrics.distinctUsersWhoWrote;
  sheet.getCell(`B${kpiRows.distinct}`).font = STYLES.kpiValue.font;
  sheet.getCell(`B${kpiRows.distinct}`).fill = STYLES.kpiValue.fill;
  sheet.getCell(`B${kpiRows.distinct}`).numFmt = '#,##0';
  sheet.getCell(`B${kpiRows.distinct}`).alignment = STYLES.kpiValue.alignment;
  applyThinBorder(sheet.getCell(`A${kpiRows.distinct}`));
  applyThinBorder(sheet.getCell(`B${kpiRows.distinct}`));

  // Row 7: Reached human handoff
  sheet.getCell(`A${kpiRows.handoff}`).value = 'Reached human handoff';
  sheet.getCell(`A${kpiRows.handoff}`).font = STYLES.kpiLabel.font;
  sheet.getCell(`B${kpiRows.handoff}`).value = metrics.reachedHumanHandoff;
  sheet.getCell(`B${kpiRows.handoff}`).font = STYLES.kpiValue.font;
  sheet.getCell(`B${kpiRows.handoff}`).fill = STYLES.kpiValue.fill;
  sheet.getCell(`B${kpiRows.handoff}`).numFmt = '#,##0';
  sheet.getCell(`B${kpiRows.handoff}`).alignment = STYLES.kpiValue.alignment;
  applyThinBorder(sheet.getCell(`A${kpiRows.handoff}`));
  applyThinBorder(sheet.getCell(`B${kpiRows.handoff}`));

  // Row 8: Users who wrote > 1 time
  sheet.getCell(`A${kpiRows.repeat}`).value = 'Users who wrote > 1 time';
  sheet.getCell(`A${kpiRows.repeat}`).font = STYLES.kpiLabel.font;
  sheet.getCell(`B${kpiRows.repeat}`).value = metrics.usersWithMoreThanOneInbound;
  sheet.getCell(`B${kpiRows.repeat}`).font = STYLES.kpiValue.font;
  sheet.getCell(`B${kpiRows.repeat}`).fill = STYLES.kpiValue.fill;
  sheet.getCell(`B${kpiRows.repeat}`).numFmt = '#,##0';
  sheet.getCell(`B${kpiRows.repeat}`).alignment = STYLES.kpiValue.alignment;
  applyThinBorder(sheet.getCell(`A${kpiRows.repeat}`));
  applyThinBorder(sheet.getCell(`B${kpiRows.repeat}`));

  // Row 9: Users in "Won"
  sheet.getCell(`A${kpiRows.won}`).value = 'Users in "Won"';
  sheet.getCell(`A${kpiRows.won}`).font = STYLES.kpiLabel.font;
  sheet.getCell(`B${kpiRows.won}`).value = metrics.usersWon;
  sheet.getCell(`B${kpiRows.won}`).font = STYLES.kpiValue.font;
  sheet.getCell(`B${kpiRows.won}`).fill = STYLES.kpiValue.fill;
  sheet.getCell(`B${kpiRows.won}`).numFmt = '#,##0';
  sheet.getCell(`B${kpiRows.won}`).alignment = STYLES.kpiValue.alignment;
  applyThinBorder(sheet.getCell(`A${kpiRows.won}`));
  applyThinBorder(sheet.getCell(`B${kpiRows.won}`));

  // Empty row
  sheet.getRow(10).height = 14;

  // Derived Rates section (row 11)
  sheet.getCell('A11').value = 'Derived Rates';
  sheet.getCell('A11').font = STYLES.subheader.font;
  sheet.mergeCells('A11:C11');
  sheet.getRow(11).height = 24;

  // Rate rows using Excel formulas
  const rateRows = {
    handoffRate: 12,
    repeatRate: 13,
    winRate: 14,
  };

  // Handoff % = handoff / distinct (row 12)
  sheet.getCell(`A${rateRows.handoffRate}`).value = 'Handoff %';
  sheet.getCell(`A${rateRows.handoffRate}`).font = STYLES.rateLabel.font;
  sheet.getCell(`B${rateRows.handoffRate}`).value = {
    formula: asPercentFormula(`B${kpiRows.handoff}`, `B${kpiRows.distinct}`),
  };
  sheet.getCell(`B${rateRows.handoffRate}`).font = STYLES.rateValue.font;
  sheet.getCell(`B${rateRows.handoffRate}`).fill = STYLES.rateValue.fill;
  sheet.getCell(`B${rateRows.handoffRate}`).numFmt = '0.0%';
  sheet.getCell(`B${rateRows.handoffRate}`).alignment = STYLES.rateValue.alignment;
  applyThinBorder(sheet.getCell(`A${rateRows.handoffRate}`));
  applyThinBorder(sheet.getCell(`B${rateRows.handoffRate}`));

  // Repeat % = users>1 / distinct (row 13)
  sheet.getCell(`A${rateRows.repeatRate}`).value = 'Repeat %';
  sheet.getCell(`A${rateRows.repeatRate}`).font = STYLES.rateLabel.font;
  sheet.getCell(`B${rateRows.repeatRate}`).value = {
    formula: asPercentFormula(`B${kpiRows.repeat}`, `B${kpiRows.distinct}`),
  };
  sheet.getCell(`B${rateRows.repeatRate}`).font = STYLES.rateValue.font;
  sheet.getCell(`B${rateRows.repeatRate}`).fill = STYLES.rateValue.fill;
  sheet.getCell(`B${rateRows.repeatRate}`).numFmt = '0.0%';
  sheet.getCell(`B${rateRows.repeatRate}`).alignment = STYLES.rateValue.alignment;
  applyThinBorder(sheet.getCell(`A${rateRows.repeatRate}`));
  applyThinBorder(sheet.getCell(`B${rateRows.repeatRate}`));

  // Win % = won / distinct (row 14)
  sheet.getCell(`A${rateRows.winRate}`).value = 'Win %';
  sheet.getCell(`A${rateRows.winRate}`).font = STYLES.rateLabel.font;
  sheet.getCell(`B${rateRows.winRate}`).value = {
    formula: asPercentFormula(`B${kpiRows.won}`, `B${kpiRows.distinct}`),
  };
  sheet.getCell(`B${rateRows.winRate}`).font = STYLES.rateValue.font;
  sheet.getCell(`B${rateRows.winRate}`).fill = STYLES.rateValue.fill;
  sheet.getCell(`B${rateRows.winRate}`).numFmt = '0.0%';
  sheet.getCell(`B${rateRows.winRate}`).alignment = STYLES.rateValue.alignment;
  applyThinBorder(sheet.getCell(`A${rateRows.winRate}`));
  applyThinBorder(sheet.getCell(`B${rateRows.winRate}`));

  // Empty row
  sheet.getRow(15).height = 14;

  // Notes section (row 16+)
  sheet.getCell('A16').value = 'Data Sources & Notes';
  sheet.getCell('A16').font = STYLES.subheader.font;
  sheet.mergeCells('A16:G16');
  sheet.getRow(16).height = 20;

  const notes = [
    '• Inbound users counted from ConversationMessage collection; legacy Message used as fallback.',
    '• Human handoff inferred from Conversation creation.',
    '• "Won" status measured from Conversation workflowStatus field.',
    '• Derived rates are computed using Excel formulas for transparency and auditability.',
  ];

  let currentRow = 17;
  notes.forEach((note) => {
    sheet.getCell(`A${currentRow}`).value = note;
    sheet.getCell(`A${currentRow}`).font = STYLES.notes.font;
    sheet.mergeCells(`A${currentRow}:G${currentRow}`);
    currentRow++;
  });

  // Set column widths
  sheet.getColumn('A').width = 30;
  sheet.getColumn('B').width = 16;
  sheet.getColumn('C').width = 4;
  sheet.getColumn('D').width = 4;
  sheet.getColumn('E').width = 4;
  sheet.getColumn('F').width = 4;
  sheet.getColumn('G').width = 4;

  // Freeze header area
  sheet.views = [{ state: 'frozen', ySplit: 3 }];
}

// ============================================================================
// VEHICLE-PART PAIRS SHEET
// ============================================================================

/**
 * Create the Vehicle-Part Pairs sheet with table styling.
 */
function createVehiclePartPairsSheet(
  workbook: ExcelJS.Workbook,
  pairs: VehiclePartPair[]
): void {
  const sheet = workbook.addWorksheet('Vehicle-Part Pairs');

  // Headers
  const headers = ['CreatedAt', 'Plate', 'Make', 'Model', 'Year', 'Part Description'];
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

    // Convert year to number if possible
    let yearValue: number | string = '';
    if (pair.year !== null && pair.year !== undefined) {
      const numYear = typeof pair.year === 'string' ? parseInt(pair.year, 10) : pair.year;
      yearValue = isNaN(numYear) ? pair.year : numYear;
    }

    const row = sheet.addRow([
      createdAtValue,
      pair.plate ?? '',
      pair.vehicleMake ?? '',
      pair.vehicleModel ?? '',
      yearValue,
      pair.partDescription ?? '',
    ]);

    // Apply base font
    row.eachCell((cell) => {
      cell.font = STYLES.base.font;
      applyThinBorder(cell);
    });

    // CreatedAt formatting
    const createdAtCell = row.getCell(1);
    if (createdAtValue instanceof Date) {
      createdAtCell.numFmt = 'yyyy-mm-dd hh:mm';
    }
    createdAtCell.alignment = { horizontal: 'left' };

    // Plate as text
    row.getCell(2).alignment = { horizontal: 'left' };

    // Year right-aligned, number format
    const yearCell = row.getCell(5);
    yearCell.alignment = { horizontal: 'right' };
    if (typeof yearValue === 'number') {
      yearCell.numFmt = '0';
    }

    // Part description with wrapped text
    const descCell = row.getCell(6);
    descCell.alignment = { wrapText: true, vertical: 'top' };
  });

  // Apply zebra striping
  if (sortedPairs.length > 0) {
    applyZebraStriping(sheet, 2, sortedPairs.length + 1);
  }

  // Enable autofilter on header row
  if (sortedPairs.length > 0) {
    sheet.autoFilter = {
      from: 'A1',
      to: `F${sortedPairs.length + 1}`,
    };
  }

  // Set column widths
  sheet.getColumn(1).width = 18; // CreatedAt
  sheet.getColumn(2).width = 14; // Plate
  sheet.getColumn(3).width = 20; // Make
  sheet.getColumn(4).width = 20; // Model
  sheet.getColumn(5).width = 8; // Year
  sheet.getColumn(6).width = 40; // Part Description
}

// ============================================================================
// MAIN EXPORT
// ============================================================================

/**
 * Write the Excel report to a file.
 */
export async function writeExcelReport(
  input: ReportInput,
  filePath: string
): Promise<void> {
  const workbook = new ExcelJS.Workbook();

  // Set workbook metadata
  workbook.creator = 'WhatsApp Parts Bot';
  workbook.title = 'Operational Report';
  workbook.subject = 'WhatsApp Parts Bot KPIs and Vehicle-Part Requests';
  workbook.company = 'Parts Scanner';
  workbook.keywords = 'whatsapp,parts,report,kpi,metrics';
  workbook.category = 'Reports';
  workbook.created = input.meta?.generatedAt ?? new Date();
  workbook.modified = new Date();

  // Create sheets
  createSummarySheet(workbook, input);
  createVehiclePartPairsSheet(workbook, input.metrics.vehiclePartPairs);

  // Write to file
  await workbook.xlsx.writeFile(filePath);
}
