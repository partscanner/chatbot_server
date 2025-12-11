import ExcelJS from 'exceljs';

/**
 * Formatting utilities
 */
function formatRange(from, to) {
  if (!from && !to) return 'All time';
  if (!from) return `Until ${to}`;
  if (!to) return `From ${from}`;
  return `${from} → ${to}`;
}

// Style constants
const COLORS = {
  brandAccent: 'FF0EA5E9',
  headerBg: 'FF111827',
  headerFont: 'FFFFFFFF',
  zebraLight: 'FFF3F4F6',
  notesGray: 'FF6B7280',
};

const FONTS = {
  base: { name: 'Calibri', size: 11 },
  title: { name: 'Calibri', size: 16, bold: true },
  sectionHeader: { name: 'Calibri', size: 12, bold: true },
  header: { name: 'Calibri', size: 11, bold: true, color: { argb: COLORS.headerFont } },
  italic: { name: 'Calibri', size: 11, italic: true },
  notes: { name: 'Calibri', size: 10, color: { argb: COLORS.notesGray } },
};

// Date/time format for Excel
const DATE_FORMAT = 'yyyy-mm-dd hh:mm';

// Percentage format for derived rates
const PERCENT_FORMAT = '0.0%';

function autoFitColumns(worksheet, minWidth = 10, maxWidth = 42) {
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
          length = 16;
        } else {
          length = String(cellValue).length;
        }
      }
      if (length > maxLength) maxLength = length;
    });
    column.width = Math.min(maxLength + 2, maxWidth);
  });
}

function applyThinBorder(cell) {
  cell.border = {
    top: { style: 'thin', color: { argb: 'FFE5E7EB' } },
    left: { style: 'thin', color: { argb: 'FFE5E7EB' } },
    bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } },
    right: { style: 'thin', color: { argb: 'FFE5E7EB' } },
  };
}

function styleHeaderRow(row) {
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

function applyZebraStriping(worksheet, startRow, endRow) {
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
 * KPI Cell Addresses (for formula references)
 * Row 6: Distinct users who wrote (B6)
 * Row 7: Reached human handoff (B7)
 * Row 8: Users who wrote > 1 time (B8)
 * Row 9: Users in "Won" (B9)
 */
const KPI_CELLS = {
  distinctUsers: 'B6',
  reachedHandoff: 'B7',
  repeatWriters: 'B8',
  usersWon: 'B9',
};

function createSummarySheet(workbook, input) {
  const sheet = workbook.addWorksheet('Summary');
  const { range, metrics, meta } = input;
  const generatedAt = meta?.generatedAt ?? new Date();

  // Brand accent bar
  sheet.mergeCells('A1:Z1');
  sheet.getRow(1).height = 6;
  sheet.getCell('A1').fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: COLORS.brandAccent },
  };

  // Title
  sheet.mergeCells('A2:F2');
  const titleCell = sheet.getCell('A2');
  titleCell.value = 'WhatsApp Parts Bot – Operational Report';
  titleCell.font = FONTS.title;
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(2).height = 28;

  // Date range and timestamp
  const rangeStr = formatRange(range.from, range.to);
  const genStr = generatedAt.toISOString().replace('T', ' ').slice(0, 19);

  sheet.getCell('A3').value = 'Date range:';
  sheet.getCell('A3').font = { ...FONTS.base, bold: true };
  sheet.getCell('B3').value = rangeStr;
  sheet.getCell('D3').value = 'Generated at:';
  sheet.getCell('D3').font = { ...FONTS.base, bold: true };
  sheet.getCell('E3').value = genStr;
  sheet.getRow(3).height = 18;
  sheet.getRow(4).height = 12;

  // KPI Section
  sheet.getCell('A5').value = 'Key Performance Indicators';
  sheet.getCell('A5').font = FONTS.sectionHeader;
  sheet.getRow(5).height = 20;

  // KPI data with numeric values (not strings)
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
    labelCell.value = label;
    labelCell.font = FONTS.base;
    labelCell.alignment = { horizontal: 'left' };
    applyThinBorder(labelCell);
    // Ensure value is numeric (convert to number if needed)
    valueCell.value = typeof value === 'number' ? value : Number(value) || 0;
    valueCell.font = { ...FONTS.base, bold: true };
    valueCell.alignment = { horizontal: 'right' };
    applyThinBorder(valueCell);
    currentRow++;
  });

  sheet.getRow(10).height = 12;

  // Derived rates section
  sheet.getCell('A11').value = 'Derived Rates';
  sheet.getCell('A11').font = FONTS.sectionHeader;
  sheet.getRow(11).height = 20;

  // Derived rates with Excel formulas (not precomputed strings)
  // Each formula is wrapped with IFERROR to avoid #DIV/0!
  const rateFormulas = [
    {
      label: 'Handoff rate',
      // = ReachedHandoff / DistinctUsers
      formula: `IFERROR(${KPI_CELLS.reachedHandoff}/${KPI_CELLS.distinctUsers},0)`,
    },
    {
      label: 'Repeat writers rate',
      // = UsersWithMoreThanOneInbound / DistinctUsers
      formula: `IFERROR(${KPI_CELLS.repeatWriters}/${KPI_CELLS.distinctUsers},0)`,
    },
    {
      label: 'Win rate (of handoffs)',
      // = UsersWon / ReachedHandoff
      formula: `IFERROR(${KPI_CELLS.usersWon}/${KPI_CELLS.reachedHandoff},0)`,
    },
  ];

  currentRow = 12;
  rateFormulas.forEach(({ label, formula }) => {
    const labelCell = sheet.getCell(`A${currentRow}`);
    const valueCell = sheet.getCell(`B${currentRow}`);

    labelCell.value = label;
    labelCell.font = FONTS.italic;
    labelCell.alignment = { horizontal: 'left' };
    applyThinBorder(labelCell);

    // Set formula (not a precomputed value)
    valueCell.value = { formula };
    valueCell.font = { ...FONTS.base, bold: true };
    valueCell.alignment = { horizontal: 'right' };
    // Apply percentage number format
    valueCell.numFmt = PERCENT_FORMAT;
    applyThinBorder(valueCell);

    currentRow++;
  });

  sheet.getRow(15).height = 12;

  // Notes
  sheet.getCell('A16').value = 'Notes';
  sheet.getCell('A16').font = FONTS.sectionHeader;
  sheet.getRow(16).height = 18;

  const notes = [
    '• Inbound users counted from ConversationMessage collection; legacy Message used as fallback.',
    '• Human handoff inferred from Conversation creation.',
    '• "Won" status measured from Conversation workflowStatus field.',
    '• Derived rates use Excel formulas; 0% shown if denominator is zero.',
  ];

  currentRow = 17;
  notes.forEach((note) => {
    sheet.getCell(`A${currentRow}`).value = note;
    sheet.getCell(`A${currentRow}`).font = FONTS.notes;
    sheet.mergeCells(`A${currentRow}:F${currentRow}`);
    currentRow++;
  });

  sheet.getColumn('A').width = 28;
  sheet.getColumn('B').width = 18;
  sheet.getColumn('C').width = 4;
  sheet.getColumn('D').width = 14;
  sheet.getColumn('E').width = 22;
}

function createVehiclePartPairsSheet(workbook, pairs, options = {}) {
  const { includeTestingCol = true } = options;
  const sheet = workbook.addWorksheet('Vehicle-Part Pairs');

  // Build headers based on options
  const headers = ['CreatedAt', 'Plate', 'Make', 'Model', 'Year', 'PartDescription'];
  if (includeTestingCol) {
    headers.push('Testing');
  }

  const headerRow = sheet.addRow(headers);
  styleHeaderRow(headerRow);

  sheet.views = [{ state: 'frozen', ySplit: 1 }];

  // Enable autofilter for all columns (including Testing if present)
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: headers.length },
  };

  const sortedPairs = [...pairs].sort((a, b) => {
    const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return dateB - dateA;
  });

  sortedPairs.forEach((pair) => {
    // CreatedAt: store as Date object for Excel date type
    let createdAtValue = null;
    if (pair.createdAt) {
      const d = new Date(pair.createdAt);
      if (!isNaN(d.getTime())) createdAtValue = d;
    }

    // Year: convert to number where possible
    let yearValue = pair.year;
    if (yearValue !== null && yearValue !== undefined && yearValue !== '') {
      const numYear = Number(yearValue);
      if (!isNaN(numYear)) {
        yearValue = numYear;
      }
    } else {
      yearValue = '';
    }

    const rowData = [
      createdAtValue ?? '',
      pair.plate ?? '',
      pair.vehicleMake ?? '',
      pair.vehicleModel ?? '',
      yearValue,
      pair.partDescription ?? '',
    ];

    if (includeTestingCol) {
      rowData.push(pair.testing ?? '');
    }

    const row = sheet.addRow(rowData);

    row.eachCell((cell) => {
      cell.font = FONTS.base;
      applyThinBorder(cell);
    });

    // CreatedAt cell: apply date format if it's a Date
    const createdAtCell = row.getCell(1);
    if (createdAtValue instanceof Date) {
      createdAtCell.numFmt = DATE_FORMAT;
    }
    createdAtCell.alignment = { horizontal: 'left' };

    // Year cell: right-align for numbers
    const yearCell = row.getCell(5);
    yearCell.alignment = { horizontal: 'right' };

    // Testing column: enable text wrap
    if (includeTestingCol) {
      const testingCell = row.getCell(7);
      testingCell.alignment = { wrapText: true, vertical: 'top' };
    }
  });

  if (sortedPairs.length > 0) {
    applyZebraStriping(sheet, 2, sortedPairs.length + 1);
  }

  // Auto-fit columns with special handling for Testing
  autoFitColumns(sheet, 10, 42);

  // Set Testing column to fixed width (~50 chars)
  if (includeTestingCol) {
    sheet.getColumn(7).width = 50;
  }
}

/**
 * Write the Excel report to a file.
 * @param {Object} input - Report input data
 * @param {Object} [input.options] - Optional settings
 * @param {boolean} [input.options.includeTestingCol=true] - Include Testing column
 * @param {string} filePath - Output file path
 * @returns {Promise<void>}
 */
export async function writeExcelReport(input, filePath) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'WhatsApp Parts Bot';
  workbook.created = new Date();

  const options = input.options ?? {};

  createSummarySheet(workbook, input);
  createVehiclePartPairsSheet(workbook, input.metrics.vehiclePartPairs, options);

  await workbook.xlsx.writeFile(filePath);
}
