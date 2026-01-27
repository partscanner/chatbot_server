import ExcelJS from 'exceljs';
import { generateAllCharts } from './chartGenerator.js';

// Color palette
const GROUP_COLORS = ['FFE3F2FD', 'FFE8F5E9', 'FFFFF9C4']; // Light blue, green, yellow
const MISSING_COLOR = 'FFFFF9C4'; // Light yellow
const ERROR_COLOR = 'FFEBEE'; // Light red
const HEADER_BG = 'FF111827'; // Dark gray
const HEADER_FONT = 'FFFFFFFF'; // White

const FONTS = {
  base: { name: 'Calibri', size: 11 },
  title: { name: 'Calibri', size: 16, bold: true },
  sectionHeader: { name: 'Calibri', size: 12, bold: true },
  header: { name: 'Calibri', size: 11, bold: true, color: { argb: HEADER_FONT } }
};

function applyThinBorder(cell) {
  cell.border = {
    top: { style: 'thin', color: { argb: 'FFE0E0E0' } },
    left: { style: 'thin', color: { argb: 'FFE0E0E0' } },
    bottom: { style: 'thin', color: { argb: 'FFE0E0E0' } },
    right: { style: 'thin', color: { argb: 'FFE0E0E0' } }
  };
}

function styleHeaderRow(row) {
  row.eachCell((cell) => {
    cell.font = FONTS.header;
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: HEADER_BG }
    };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    applyThinBorder(cell);
  });
  row.height = 22;
}

/**
 * Create Records sheet with phone grouping
 */
function createRecordsSheet(workbook, records) {
  const sheet = workbook.addWorksheet('Records');
  
  // Header row
  const headers = [
    'Phone',
    'Plate',
    'Make',
    'Model',
    'Year',
    'Part Description',
    'Link 1',
    'Link 2',
    'Link 3',
    'Amazon',
    'eBay',
    'AliExpress',
    'Reached Panel',
    'Assigned Agent',
    'Workflow Status',
    'Status',
    'Date/Time'
  ];
  
  const headerRow = sheet.addRow(headers);
  styleHeaderRow(headerRow);
  
  // Freeze header
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  
  // Enable autofilter
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: headers.length }
  };
  
  // Detect phone groups and assign colors
  let currentPhone = null;
  let groupColorIndex = -1;
  
  const recordsWithGrouping = records.map(record => {
    if (record.userPhone !== currentPhone) {
      currentPhone = record.userPhone;
      groupColorIndex = (groupColorIndex + 1) % GROUP_COLORS.length;
    }
    return {
      ...record,
      _groupColor: GROUP_COLORS[groupColorIndex]
    };
  });
  
  // Add data rows
  recordsWithGrouping.forEach(record => {
    const rowData = [
      record.userPhone || '',
      record.plate || '',
      record.vehicle?.manufacturer || '',
      record.vehicle?.model || '',
      record.vehicle?.year || '',
      record.partDescription || '',
      record.link1 || '',
      record.link2 || '',
      record.link3 || '',
      record.amazonCount || 0,
      record.ebayCount || 0,
      record.aliexpressCount || 0,
      record.reachedPanel ? 'Yes' : 'No',
      record.assignedAgentName || '',
      record.workflowStatus || '',
      record.status || '',
      record.enqueuedAt || ''
    ];
    
    const row = sheet.addRow(rowData);
    
    // Apply phone group background color
    row.eachCell((cell) => {
      cell.font = FONTS.base;
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: record._groupColor }
      };
      applyThinBorder(cell);
    });
    
    // Override with error color if error status
    if (record.hasError) {
      row.eachCell((cell) => {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: ERROR_COLOR }
        };
      });
    }
    
    // Override specific cells with missing data flag
    if (record.hasMissingVehicle) {
      // Model cell (column 4)
      const modelCell = row.getCell(4);
      modelCell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: MISSING_COLOR }
      };
    }
    
    // Format date/time
    const dateCell = row.getCell(17);
    if (record.enqueuedAt) {
      dateCell.value = new Date(record.enqueuedAt);
      dateCell.numFmt = 'yyyy-mm-dd hh:mm';
    }
    
    // Format links as hyperlinks
    [7, 8, 9].forEach(colIndex => {
      const cell = row.getCell(colIndex);
      if (cell.value && cell.value.startsWith('http')) {
        cell.value = {
          text: cell.value.substring(0, 40) + (cell.value.length > 40 ? '...' : ''),
          hyperlink: cell.value
        };
        cell.font = { ...FONTS.base, color: { argb: 'FF0000EE' }, underline: true };
      }
    });
    
    // Number alignment
    [10, 11, 12].forEach(colIndex => {
      row.getCell(colIndex).alignment = { horizontal: 'right' };
    });
  });
  
  // Set column widths
  sheet.getColumn(1).width = 15;  // Phone
  sheet.getColumn(2).width = 10;  // Plate
  sheet.getColumn(3).width = 12;  // Make
  sheet.getColumn(4).width = 15;  // Model
  sheet.getColumn(5).width = 8;   // Year
  sheet.getColumn(6).width = 25;  // Part
  sheet.getColumn(7).width = 40;  // Link 1
  sheet.getColumn(8).width = 40;  // Link 2
  sheet.getColumn(9).width = 40;  // Link 3
  sheet.getColumn(10).width = 10; // Amazon
  sheet.getColumn(11).width = 10; // eBay
  sheet.getColumn(12).width = 12; // AliExpress
  sheet.getColumn(13).width = 12; // Reached Panel
  sheet.getColumn(14).width = 15; // Assigned Agent
  sheet.getColumn(15).width = 14; // Workflow Status
  sheet.getColumn(16).width = 12; // Status
  sheet.getColumn(17).width = 18; // Date/Time
}

/**
 * Create KPI card with color accent
 */
function createKPICard(sheet, startRow, startCol, title, value, color) {
  const titleCell = sheet.getCell(startRow, startCol);
  const valueCell = sheet.getCell(startRow + 1, startCol);
  
  // Merge cells for card
  sheet.mergeCells(startRow, startCol, startRow, startCol + 1);
  sheet.mergeCells(startRow + 1, startCol, startRow + 1, startCol + 1);
  
  // Title styling
  titleCell.value = title;
  titleCell.font = { name: 'Calibri', size: 10, color: { argb: 'FF6B7280' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  titleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF9FAFB' }
  };
  
  // Value styling
  valueCell.value = value;
  valueCell.font = { name: 'Calibri', size: 24, bold: true, color: { argb: color } };
  valueCell.alignment = { horizontal: 'center', vertical: 'middle' };
  valueCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFFFFFFF' }
  };
  
  // Border around card
  [titleCell, valueCell].forEach(cell => {
    cell.border = {
      top: { style: 'medium', color: { argb: color } },
      left: { style: 'thin', color: { argb: 'FFE5E7EB' } },
      bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } },
      right: { style: 'thin', color: { argb: 'FFE5E7EB' } }
    };
  });
  
  sheet.getRow(startRow).height = 18;
  sheet.getRow(startRow + 1).height = 35;
}

/**
 * Create data table section
 */
function createDataTable(sheet, startRow, startCol, title, data, colorAccent) {
  const titleRow = startRow;
  
  // Section title with color accent
  sheet.mergeCells(titleRow, startCol, titleRow, startCol + 1);
  const titleCell = sheet.getCell(titleRow, startCol);
  titleCell.value = title;
  titleCell.font = { name: 'Calibri', size: 12, bold: true };
  titleCell.alignment = { horizontal: 'left', vertical: 'middle' };
  titleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF9FAFB' }
  };
  titleCell.border = {
    left: { style: 'medium', color: { argb: colorAccent } },
    top: { style: 'thin', color: { argb: 'FFE5E7EB' } },
    bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } },
    right: { style: 'thin', color: { argb: 'FFE5E7EB' } }
  };
  
  sheet.getRow(titleRow).height = 22;
  
  // Data rows
  let currentRow = titleRow + 1;
  data.forEach(([label, value], index) => {
    const labelCell = sheet.getCell(currentRow, startCol);
    const valueCell = sheet.getCell(currentRow, startCol + 1);
    
    labelCell.value = label;
    labelCell.font = FONTS.base;
    labelCell.alignment = { horizontal: 'left' };
    
    valueCell.value = value;
    valueCell.font = { ...FONTS.base, bold: true };
    valueCell.alignment = { horizontal: 'right' };
    
    // Zebra striping
    const bgColor = index % 2 === 0 ? 'FFFFFFFF' : 'FFF9FAFB';
    [labelCell, valueCell].forEach(cell => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: bgColor }
      };
      applyThinBorder(cell);
    });
    
    currentRow++;
  });
  
  return currentRow;
}

/**
 * Create Stats sheet (dashboard-style)
 */
async function createStatsSheet(workbook, stats, range) {
  const sheet = workbook.addWorksheet('Stats');
  
  // Brand accent bar at top
  sheet.mergeCells('A1:J1');
  sheet.getRow(1).height = 6;
  sheet.getCell('A1').fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0EA5E9' } // Brand blue
  };
  
  // Title and subtitle
  sheet.mergeCells('A2:J2');
  const titleCell = sheet.getCell('A2');
  titleCell.value = '📊 Activity Report Dashboard';
  titleCell.font = { name: 'Calibri', size: 20, bold: true };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  sheet.getRow(2).height = 32;
  
  sheet.mergeCells('A3:J3');
  const subtitleCell = sheet.getCell('A3');
  const periodText = range.from && range.to
    ? `${range.from} → ${range.to}`
    : 'Last 48 hours';
  subtitleCell.value = `Studio Flow Only  •  ${periodText}`;
  subtitleCell.font = { name: 'Calibri', size: 11, color: { argb: 'FF6B7280' } };
  subtitleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  sheet.getRow(3).height = 20;
  
  sheet.getRow(4).height = 10; // Spacer
  
  // ========== KPI CARDS ROW ==========
  const kpiRow = 5;
  
  // Card 1: Total Requests
  createKPICard(sheet, kpiRow, 1, 'TOTAL REQUESTS', stats.totalRequests, 'FF0EA5E9');
  
  // Card 2: Total Phones
  createKPICard(sheet, kpiRow, 3, 'UNIQUE PHONES', stats.totalPhones, 'FF8B5CF6');
  
  // Card 3: Reached Panel
  const reachedPct = stats.totalRequests > 0 
    ? Math.round((stats.reachedPanel / stats.totalRequests) * 100) 
    : 0;
  createKPICard(sheet, kpiRow, 5, 'REACHED PANEL', `${stats.reachedPanel} (${reachedPct}%)`, 'FF10B981');
  
  // Card 4: Links Success
  createKPICard(sheet, kpiRow, 7, 'LINKS FOUND', stats.autoLinks.linksFound, 'FF3B82F6');
  
  // Card 5: Errors
  createKPICard(sheet, kpiRow, 9, 'ERRORS', stats.autoLinks.errors, 'FFEF4444');
  
  sheet.getRow(kpiRow + 2).height = 12; // Spacer
  
  // ========== MAIN CONTENT GRID ==========
  let nextRow = kpiRow + 3;
  
  // Left column: Workflow Status
  const workflowData = [
    ['Won', stats.workflowStatus.won],
    ['Lost', stats.workflowStatus.lost],
    ['In Progress', stats.workflowStatus.in_progress],
    ['New (Open)', stats.workflowStatus.new],
    ['No Answer', stats.workflowStatus.no_answer]
  ];
  nextRow = createDataTable(sheet, nextRow, 1, '🎯 Conversation Outcomes', workflowData, 'FF10B981');
  
  // Right column (start at column 5): Auto-Links Breakdown
  const autoLinksData = [
    ['Links Found', stats.autoLinks.linksFound],
    ['No Links', stats.autoLinks.noLinks],
    ['Errors', stats.autoLinks.errors],
    ['Success Rate', `${stats.autoLinks.successRate}%`]
  ];
  createDataTable(sheet, kpiRow + 3, 5, '🔗 Auto-Links Results', autoLinksData, 'FF3B82F6');
  
  // Right column: Marketplace Links (below auto-links)
  const marketplaceData = [
    ['Amazon', stats.marketplace.amazon],
    ['eBay', stats.marketplace.ebay],
    ['AliExpress', stats.marketplace.aliexpress],
    ['Other', stats.marketplace.other]
  ];
  createDataTable(sheet, kpiRow + 3 + autoLinksData.length + 2, 5, '🛒 Marketplace Distribution', marketplaceData, 'FFFF6B35');
  
  nextRow += 2;
  
  // Agent Assignments
  const agentData = [
    ['Ron Aris', stats.agents.ron],
    ['Daniel Gold', stats.agents.daniel]
  ];
  nextRow = createDataTable(sheet, nextRow, 1, '👤 Agent Assignments', agentData, 'FF8B5CF6');
  
  // Note about other agents
  sheet.getCell(nextRow, 1).value = '(Other agents excluded from report)';
  sheet.getCell(nextRow, 1).font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF9CA3AF' } };
  sheet.mergeCells(nextRow, 1, nextRow, 2);
  nextRow += 2;
  
  // Data Quality Box
  sheet.mergeCells(nextRow, 1, nextRow, 2);
  const qualityTitleCell = sheet.getCell(nextRow, 1);
  qualityTitleCell.value = '⚠️  Data Quality';
  qualityTitleCell.font = { name: 'Calibri', size: 11, bold: true };
  qualityTitleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFFFFBEB' } // Light yellow
  };
  qualityTitleCell.alignment = { horizontal: 'left', vertical: 'middle' };
  qualityTitleCell.border = {
    left: { style: 'medium', color: { argb: 'FFF59E0B' } },
    top: { style: 'thin', color: { argb: 'FFE5E7EB' } },
    bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } },
    right: { style: 'thin', color: { argb: 'FFE5E7EB' } }
  };
  nextRow++;
  
  const qualityData = [
    ['Missing vehicle data', stats.dataQuality.missingVehicle],
    ['Missing part description', stats.dataQuality.missingPart],
    ['Requests with 0 links', stats.autoLinks.noLinks + stats.autoLinks.errors]
  ];
  
  qualityData.forEach(([label, value]) => {
    const labelCell = sheet.getCell(nextRow, 1);
    const valueCell = sheet.getCell(nextRow, 2);
    
    labelCell.value = label;
    labelCell.font = { name: 'Calibri', size: 10 };
    valueCell.value = value;
    valueCell.font = { name: 'Calibri', size: 10, bold: true };
    valueCell.alignment = { horizontal: 'right' };
    
    [labelCell, valueCell].forEach(cell => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFFFFBEB' }
      };
      applyThinBorder(cell);
    });
    
    nextRow++;
  });
  
  // ========== EMBEDDED CHART IMAGES ==========
  // Generate all charts as PNG buffers
  console.log('[REPORT] Generating chart images...');
  const charts = await generateAllCharts(stats);
  
  // Add spacer before charts section
  nextRow += 2;
  
  // Section header for charts
  sheet.mergeCells(nextRow, 1, nextRow, 6);
  const chartsSectionHeader = sheet.getCell(nextRow, 1);
  chartsSectionHeader.value = '📊 Visual Analytics';
  chartsSectionHeader.font = { name: 'Calibri', size: 14, bold: true };
  chartsSectionHeader.alignment = { horizontal: 'center', vertical: 'middle' };
  chartsSectionHeader.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF9FAFB' }
  };
  applyThinBorder(chartsSectionHeader);
  sheet.getRow(nextRow).height = 25;
  nextRow += 2;
  
  // Chart positioning constants (in pixels)
  const CHART_START_ROW = nextRow;
  const PIXELS_PER_ROW = 20;
  const PIXELS_PER_COL = 64;
  
  // Add chart images to workbook
  const conversationOutcomesImageId = workbook.addImage({
    buffer: charts.conversationOutcomes,
    extension: 'png',
  });
  
  const autoLinksImageId = workbook.addImage({
    buffer: charts.autoLinks,
    extension: 'png',
  });
  
  const marketplaceImageId = workbook.addImage({
    buffer: charts.marketplace,
    extension: 'png',
  });
  
  const agentAssignmentsImageId = workbook.addImage({
    buffer: charts.agentAssignments,
    extension: 'png',
  });
  
  // Position charts in a 2x2 grid
  // Top-left: Conversation Outcomes (doughnut) - rows nextRow to nextRow+19, cols 1-3
  sheet.addImage(conversationOutcomesImageId, {
    tl: { col: 0, row: nextRow - 1 },
    ext: { width: 600, height: 400 }
  });
  
  // Top-right: Auto-Links Results - rows nextRow to nextRow+14, cols 5-7
  sheet.addImage(autoLinksImageId, {
    tl: { col: 4, row: nextRow - 1 },
    ext: { width: 500, height: 300 }
  });
  
  // Bottom-left: Marketplace Distribution - rows nextRow+22 to nextRow+36, cols 1-3
  sheet.addImage(marketplaceImageId, {
    tl: { col: 0, row: nextRow + 21 },
    ext: { width: 500, height: 300 }
  });
  
  // Bottom-right: Agent Assignments - rows nextRow+22 to nextRow+34, cols 5-7
  sheet.addImage(agentAssignmentsImageId, {
    tl: { col: 4, row: nextRow + 21 },
    ext: { width: 400, height: 250 }
  });
  
  // Add sufficient row height for charts
  for (let i = 0; i < 45; i++) {
    sheet.getRow(nextRow + i).height = 20;
  }
  
  // Move nextRow past all charts
  nextRow += 45;
  
  // Set column widths (optimized for dashboard layout with charts)
  sheet.getColumn(1).width = 18;
  sheet.getColumn(2).width = 14;
  sheet.getColumn(3).width = 18;
  sheet.getColumn(4).width = 5;  // Spacer
  sheet.getColumn(5).width = 18;
  sheet.getColumn(6).width = 14;
  sheet.getColumn(7).width = 18;
  sheet.getColumn(8).width = 18;
  sheet.getColumn(9).width = 18;
  sheet.getColumn(10).width = 18;
  
  // Freeze top rows (title, subtitle, spacer)
  sheet.views = [
    { state: 'frozen', xSplit: 0, ySplit: 4 }
  ];
  
  console.log('[REPORT] Stats sheet complete with embedded charts');
}

/**
 * Write the activity report Excel file
 * @param {Object} data - Report data
 * @param {string} filePath - Output file path
 * @returns {Promise<void>}
 */
export async function writeActivityReport(data, filePath) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'PartScanner Activity Report';
  workbook.created = new Date();
  
  console.log('[REPORT] Creating Records sheet...');
  createRecordsSheet(workbook, data.records);
  
  console.log('[REPORT] Creating Stats sheet with embedded charts...');
  await createStatsSheet(workbook, data.stats, data.range);
  
  console.log('[REPORT] Writing Excel file...');
  await workbook.xlsx.writeFile(filePath);
  console.log('[REPORT] ✅ Excel file created successfully');
}
