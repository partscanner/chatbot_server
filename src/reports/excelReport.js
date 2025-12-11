import ExcelJS from 'exceljs';

/**
 * Formatting utilities
 */
function safePercent(numer, denom, decimals = 1) {
  if (denom === 0) return '—';
  return ((numer / denom) * 100).toFixed(decimals) + '%';
}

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
    valueCell.value = value;
    valueCell.font = { ...FONTS.base, bold: true };
    valueCell.alignment = { horizontal: 'right' };
    applyThinBorder(valueCell);
    currentRow++;
  });

  sheet.getRow(10).height = 12;

  // Derived rates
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

  sheet.getRow(15).height = 12;

  // Notes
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

  // Enable autofilter for all columns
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
    let createdAtValue = '';
    if (pair.createdAt) {
      const d = new Date(pair.createdAt);
      if (!isNaN(d.getTime())) createdAtValue = d;
    }

    const rowData = [
      createdAtValue,
      pair.plate ?? '',
      pair.vehicleMake ?? '',
      pair.vehicleModel ?? '',
      pair.year ?? '',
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

    const createdAtCell = row.getCell(1);
    if (createdAtValue instanceof Date) {
      createdAtCell.numFmt = 'yyyy-mm-dd hh:mm';
    }
    createdAtCell.alignment = { horizontal: 'left' };
    row.getCell(5).alignment = { horizontal: 'right' };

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

