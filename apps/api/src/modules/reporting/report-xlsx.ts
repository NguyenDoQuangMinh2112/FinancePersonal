import { Workbook, type Cell, type Row, type Worksheet } from 'exceljs';
import type { AnnualReportDto, MonthlyReportDto } from '@finmate/contracts';
import { centsToMoney, toCents } from '../../common/money';
import { formatVndDisplay } from './reporting.helpers';

/** XLSX builders consuming only ReportsService results (docs/API_SPECIFICATION.md §13.3). */

const BRAND_NAVY = 'FF172541';
const BRAND_BLUE = 'FF4F7DF3';
const HEADER_TEXT = 'FFFFFFFF';
const BORDER_COLOR = 'FFD9DEEA';
const MONEY_FORMAT = '#,##0';

function setMoney(cell: Cell, value: string | null | undefined): void {
  if (value === null || value === undefined) {
    cell.value = '—';
    cell.alignment = { horizontal: 'right' };
    return;
  }
  const negative = value.startsWith('-');
  const unsigned = negative ? value.slice(1) : value;
  const whole = unsigned.split('.')[0] ?? '0';
  if (whole.length <= 15 && Number.isFinite(Number(value))) {
    cell.value = Number(value);
    cell.numFmt = MONEY_FORMAT;
  } else {
    cell.value = value;
  }
  cell.alignment = { horizontal: 'right' };
}

function setText(cell: Cell, value: string | null | undefined): void {
  cell.value = value ?? '—';
}

function setPercent(cell: Cell, value: string | null | undefined): void {
  cell.value = value === null || value === undefined ? '—' : `${value}%`;
  cell.alignment = { horizontal: 'right' };
}

function setNumber(cell: Cell, value: number): void {
  cell.value = value;
  cell.alignment = { horizontal: 'right' };
}

function styleHeaderRow(row: Row, columnCount: number): void {
  row.height = 20;
  for (let index = 1; index <= columnCount; index += 1) {
    const cell = row.getCell(index);
    cell.font = { bold: true, color: { argb: HEADER_TEXT } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_BLUE } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: { style: 'thin', color: { argb: BORDER_COLOR } },
      left: { style: 'thin', color: { argb: BORDER_COLOR } },
      bottom: { style: 'thin', color: { argb: BORDER_COLOR } },
      right: { style: 'thin', color: { argb: BORDER_COLOR } },
    };
  }
}

function styleSectionTitle(sheet: Worksheet, rowNumber: number, text: string, span: number): void {
  const row = sheet.getRow(rowNumber);
  row.getCell(1).value = text;
  row.getCell(1).font = { bold: true, size: 13, color: { argb: BRAND_NAVY } };
  sheet.mergeCells(rowNumber, 1, rowNumber, Math.max(1, span));
  row.height = 22;
}

function applyBodyBorders(row: Row, columnCount: number): void {
  for (let index = 1; index <= columnCount; index += 1) {
    const cell = row.getCell(index);
    if (!cell.border) {
      cell.border = {
        bottom: { style: 'hair', color: { argb: BORDER_COLOR } },
      };
    }
  }
}

function setWidths(sheet: Worksheet, widths: number[]): void {
  widths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
}

function addHeaderRow(sheet: Worksheet, headers: string[]): Row {
  const row = sheet.addRow(headers);
  styleHeaderRow(row, headers.length);
  return row;
}

function formatPeriod(from: string, to: string): string {
  return from === to ? from : `${from} to ${to}`;
}

function writeSummarySheet(
  workbook: Workbook,
  report: MonthlyReportDto | AnnualReportDto,
  kind: 'monthly' | 'annual',
  generatedAt: Date,
): void {
  const sheet = workbook.addWorksheet('Summary');
  setWidths(sheet, [42, 30]);

  const title = kind === 'monthly' ? 'FinMate Monthly Report' : 'FinMate Annual Report';
  const titleRow = sheet.addRow([title]);
  titleRow.getCell(1).font = { bold: true, size: 16, color: { argb: BRAND_NAVY } };
  titleRow.height = 24;

  const metaRows: Array<[string, string]> = [
    ['Period', formatPeriod(report.period.from, report.period.to)],
    ['Currency', report.currency],
    ['Generated at', generatedAt.toISOString()],
  ];
  for (const [label, value] of metaRows) {
    const row = sheet.addRow([label, value]);
    row.getCell(1).font = { bold: true, color: { argb: BRAND_NAVY } };
  }

  sheet.addRow([]);
  styleSectionTitle(sheet, sheet.rowCount, 'Summary', 2);
  addHeaderRow(sheet, ['Metric', 'Value']);

  const addTextMetric = (label: string, value: string | null): void => {
    const row = sheet.addRow([label]);
    setText(row.getCell(2), value);
  };
  const addMoneyMetric = (label: string, value: string | null): void => {
    const row = sheet.addRow([label]);
    setMoney(row.getCell(2), value);
  };
  const addNumberMetric = (label: string, value: number): void => {
    const row = sheet.addRow([label]);
    setNumber(row.getCell(2), value);
  };
  const addPercentMetric = (label: string, value: string | null): void => {
    const row = sheet.addRow([label]);
    setPercent(row.getCell(2), value);
  };

  const summary = report.summary;
  addMoneyMetric('Income', summary.income);
  addMoneyMetric('Gross expenses', summary.grossExpenses);
  addMoneyMetric('Refunds', summary.refunds);
  addMoneyMetric('Net expenses', summary.netExpenses);
  addMoneyMetric('Net cash flow', summary.netCashFlow);
  addMoneyMetric('Actual savings', summary.actualSavings);
  addMoneyMetric('Planned savings', summary.plannedSavings);
  addMoneyMetric('Savings variance', summary.savingsVariance);
  addMoneyMetric('Unbudgeted net expenses', report.unbudgetedNetExpenses);
  addNumberMetric('Transaction count', summary.transactionCount);

  if (kind === 'monthly') {
    const monthly = report as MonthlyReportDto;
    addMoneyMetric('Budget planned', monthly.budgetTotals?.planned ?? null);
    addMoneyMetric('Budget actual', monthly.budgetTotals?.actual ?? null);
    addMoneyMetric('Budget remaining', monthly.budgetTotals?.remaining ?? null);
    addPercentMetric('Budget utilization', monthly.budgetTotals?.utilizationPercent ?? null);
    addTextMetric('Budget status', monthly.budgetTotals?.status ?? null);
  } else {
    const annual = report as AnnualReportDto;
    const annualSummary = annual.summary;
    addMoneyMetric('Annual savings target', annualSummary.annualSavingsTarget);
    addPercentMetric(
      'Annual savings progress',
      annualSummary.annualSavingsProgressPercent,
    );
    addMoneyMetric('Target variance', annualSummary.targetVariance);
    addTextMetric(
      'Best month',
      annual.bestMonth
        ? `Month ${annual.bestMonth.month.toString().padStart(2, '0')} (${formatVndDisplay(
            toCents(annual.bestMonth.netCashFlow),
          )})`
        : null,
    );
    addTextMetric(
      'Worst month',
      annual.worstMonth
        ? `Month ${annual.worstMonth.month.toString().padStart(2, '0')} (${formatVndDisplay(
            toCents(annual.worstMonth.netCashFlow),
          )})`
        : null,
    );
    const budgetPlanned = annual.monthly.reduce((sum, row) => sum + toCents(row.budgetPlanned), 0n);
    const budgetActual = annual.monthly.reduce((sum, row) => sum + toCents(row.budgetActual), 0n);
    if (budgetPlanned !== 0n || budgetActual !== 0n) {
      addMoneyMetric('Budget planned', centsToMoney(budgetPlanned));
      addMoneyMetric('Budget actual', centsToMoney(budgetActual));
      addMoneyMetric('Budget remaining', centsToMoney(budgetPlanned - budgetActual));
    }
  }
  sheet.views = [{ state: 'frozen', ySplit: 6 }];
}

function writeMonthlyPerformanceSheet(
  workbook: Workbook,
  report: MonthlyReportDto | AnnualReportDto,
  kind: 'monthly' | 'annual',
): void {
  const sheet = workbook.addWorksheet('Monthly Performance');
  const headers = [
    'Month',
    'Income',
    'Gross Expenses',
    'Refunds',
    'Net Expenses',
    'Net Cash Flow',
    'Actual Savings',
    'Planned Savings',
    'Budget Planned',
    'Budget Actual',
  ];
  setWidths(sheet, [12, 18, 18, 16, 18, 18, 18, 18, 18, 18]);
  addHeaderRow(sheet, headers);

  if (kind === 'monthly') {
    const monthly = report as MonthlyReportDto;
    const row = sheet.addRow([]);
    setNumber(row.getCell(1), monthly.period.month);
    setMoney(row.getCell(2), monthly.summary.income);
    setMoney(row.getCell(3), monthly.summary.grossExpenses);
    setMoney(row.getCell(4), monthly.summary.refunds);
    setMoney(row.getCell(5), monthly.summary.netExpenses);
    setMoney(row.getCell(6), monthly.summary.netCashFlow);
    setMoney(row.getCell(7), monthly.summary.actualSavings);
    setMoney(row.getCell(8), monthly.summary.plannedSavings);
    setMoney(row.getCell(9), monthly.budgetTotals?.planned ?? '0.00');
    setMoney(row.getCell(10), monthly.budgetTotals?.actual ?? '0.00');
    applyBodyBorders(row, headers.length);
  } else {
    const annual = report as AnnualReportDto;
    for (const entry of annual.monthly) {
      const row = sheet.addRow([]);
      setNumber(row.getCell(1), entry.month);
      setMoney(row.getCell(2), entry.income);
      setMoney(row.getCell(3), entry.grossExpenses);
      setMoney(row.getCell(4), entry.refunds);
      setMoney(row.getCell(5), entry.netExpenses);
      setMoney(row.getCell(6), entry.netCashFlow);
      setMoney(row.getCell(7), entry.actualSavings);
      setMoney(row.getCell(8), entry.plannedSavings);
      setMoney(row.getCell(9), entry.budgetPlanned);
      setMoney(row.getCell(10), entry.budgetActual);
      applyBodyBorders(row, headers.length);
    }
  }
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
}

function writeBudgetComparisonSheet(
  workbook: Workbook,
  report: MonthlyReportDto | AnnualReportDto,
  kind: 'monthly' | 'annual',
): void {
  const sheet = workbook.addWorksheet('Budget Comparison');
  if (kind === 'monthly') {
    const monthly = report as MonthlyReportDto;
    const headers = ['Budget', 'Planned', 'Actual', 'Remaining', 'Utilization %', 'Status'];
    setWidths(sheet, [38, 18, 18, 18, 16, 14]);
    addHeaderRow(sheet, headers);
    for (const budget of monthly.budgets) {
      const row = sheet.addRow([]);
      setText(row.getCell(1), budget.id);
      setMoney(row.getCell(2), budget.planned);
      setMoney(row.getCell(3), budget.actual);
      setMoney(row.getCell(4), budget.remaining);
      setPercent(row.getCell(5), budget.utilizationPercent);
      setText(row.getCell(6), budget.status);
      applyBodyBorders(row, headers.length);
    }
  } else {
    const annual = report as AnnualReportDto;
    const headers = ['Month', 'Budget Planned', 'Budget Actual', 'Remaining'];
    setWidths(sheet, [14, 20, 20, 20]);
    addHeaderRow(sheet, headers);
    let totalPlanned = 0n;
    let totalActual = 0n;
    for (const entry of annual.monthly) {
      const row = sheet.addRow([]);
      setNumber(row.getCell(1), entry.month);
      setMoney(row.getCell(2), entry.budgetPlanned);
      setMoney(row.getCell(3), entry.budgetActual);
      setMoney(
        row.getCell(4),
        centsToMoney(toCents(entry.budgetPlanned) - toCents(entry.budgetActual)),
      );
      applyBodyBorders(row, headers.length);
      totalPlanned += toCents(entry.budgetPlanned);
      totalActual += toCents(entry.budgetActual);
    }
    const totalRow = sheet.addRow([]);
    totalRow.getCell(1).value = 'Total';
    totalRow.getCell(1).font = { bold: true };
    setMoney(totalRow.getCell(2), centsToMoney(totalPlanned));
    setMoney(totalRow.getCell(3), centsToMoney(totalActual));
    setMoney(totalRow.getCell(4), centsToMoney(totalPlanned - totalActual));
    totalRow.font = { bold: true };
  }
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
}

function writeCategoriesSheet(
  workbook: Workbook,
  report: MonthlyReportDto | AnnualReportDto,
): void {
  const sheet = workbook.addWorksheet('Categories');
  const headers = ['Category', 'Gross Expenses', 'Refunds', 'Net Expenses', 'Share %'];
  setWidths(sheet, [34, 20, 18, 20, 14]);
  addHeaderRow(sheet, headers);
  for (const entry of report.categories) {
    const row = sheet.addRow([]);
    setText(row.getCell(1), entry.category.name);
    setMoney(row.getCell(2), entry.grossExpenses);
    setMoney(row.getCell(3), entry.refunds);
    setMoney(row.getCell(4), entry.netExpenses);
    setPercent(row.getCell(5), entry.sharePercent);
    applyBodyBorders(row, headers.length);
  }
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
}

function writeGoalsSheet(
  workbook: Workbook,
  report: MonthlyReportDto | AnnualReportDto,
  kind: 'monthly' | 'annual',
): void {
  const sheet = workbook.addWorksheet('Goals');
  setWidths(sheet, [32, 16, 12, 12, 18, 18, 14, 14, 14, 14]);

  if (kind === 'monthly') {
    styleSectionTitle(sheet, 1, 'Goals', 6);
    const row = sheet.addRow(['Goal details are included in the annual report export.']);
    sheet.mergeCells(row.number, 1, row.number, 6);
    return;
  }

  const annual = report as AnnualReportDto;
  styleSectionTitle(sheet, 1, 'Annual Goals', 10);
  const annualHeaders = [
    'Title',
    'Category',
    'Metric',
    'Plan Year',
    'Target',
    'Current',
    'Progress %',
    'Status',
    'Start Date',
    'Deadline',
  ];
  addHeaderRow(sheet, annualHeaders);
  if (annual.annualGoals.length === 0) {
    const row = sheet.addRow(['No annual goals for this year.']);
    sheet.mergeCells(row.number, 1, row.number, annualHeaders.length);
  } else {
    for (const goal of annual.annualGoals) {
      const row = sheet.addRow([]);
      setText(row.getCell(1), goal.title);
      setText(row.getCell(2), goal.category);
      setText(row.getCell(3), goal.metric);
      setNumber(row.getCell(4), goal.planYear);
      if (goal.metric === 'COUNT') {
        if (goal.targetCount === null) setText(row.getCell(5), '—');
        else setNumber(row.getCell(5), goal.targetCount);
        setNumber(row.getCell(6), goal.currentCount);
      } else {
        setMoney(row.getCell(5), goal.targetAmount);
        setMoney(row.getCell(6), goal.currentAmount ?? '0.00');
      }
      setPercent(row.getCell(7), goal.progressPercent);
      setText(row.getCell(8), goal.status);
      setText(row.getCell(9), goal.startDate);
      setText(row.getCell(10), goal.deadline);
      applyBodyBorders(row, annualHeaders.length);
    }
  }

  sheet.addRow([]);
  const savingsTitleRow = sheet.rowCount + 1;
  styleSectionTitle(sheet, savingsTitleRow, 'Savings Goals', 8);
  const savingsHeaders = [
    'Name',
    'Type',
    'Target Amount',
    'Current Balance',
    'Remaining',
    'Progress %',
    'Status',
    'Deadline',
  ];
  addHeaderRow(sheet, savingsHeaders);
  if (annual.savingsGoals.length === 0) {
    const row = sheet.addRow(['No savings goals found.']);
    sheet.mergeCells(row.number, 1, row.number, savingsHeaders.length);
  } else {
    for (const goal of annual.savingsGoals) {
      const row = sheet.addRow([]);
      setText(row.getCell(1), goal.name);
      setText(row.getCell(2), goal.type);
      setMoney(row.getCell(3), goal.targetAmount);
      setMoney(row.getCell(4), goal.currentBalance);
      setMoney(row.getCell(5), goal.remainingAmount);
      setPercent(row.getCell(6), goal.progressPercent);
      setText(row.getCell(7), goal.status);
      setText(row.getCell(8), goal.deadline);
      applyBodyBorders(row, savingsHeaders.length);
    }
  }
  sheet.views = [{ state: 'frozen', ySplit: 2 }];
}

async function workbookToBuffer(workbook: Workbook): Promise<Buffer> {
  const data = await workbook.xlsx.writeBuffer();
  return Buffer.from(data as unknown as ArrayBuffer);
}

export async function buildMonthlyXlsx(
  report: MonthlyReportDto,
  generatedAt: Date,
): Promise<Buffer> {
  const workbook = new Workbook();
  workbook.creator = 'FinMate';
  workbook.created = generatedAt;
  writeSummarySheet(workbook, report, 'monthly', generatedAt);
  writeMonthlyPerformanceSheet(workbook, report, 'monthly');
  writeBudgetComparisonSheet(workbook, report, 'monthly');
  writeCategoriesSheet(workbook, report);
  writeGoalsSheet(workbook, report, 'monthly');
  return workbookToBuffer(workbook);
}

export async function buildAnnualXlsx(
  report: AnnualReportDto,
  generatedAt: Date,
): Promise<Buffer> {
  const workbook = new Workbook();
  workbook.creator = 'FinMate';
  workbook.created = generatedAt;
  writeSummarySheet(workbook, report, 'annual', generatedAt);
  writeMonthlyPerformanceSheet(workbook, report, 'annual');
  writeBudgetComparisonSheet(workbook, report, 'annual');
  writeCategoriesSheet(workbook, report);
  writeGoalsSheet(workbook, report, 'annual');
  return workbookToBuffer(workbook);
}
