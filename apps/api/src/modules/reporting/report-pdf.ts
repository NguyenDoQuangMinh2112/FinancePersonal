import PDFDocument from 'pdfkit';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { AnnualReportDto, MonthlyReportDto } from '@finmate/contracts';
import { centsToMoney, toCents } from '../../common/money';
import { formatVndDisplay, pad2 } from './reporting.helpers';

/** PDFKit report builder with bundled Noto Sans fonts (docs/API_SPECIFICATION.md §13.3). */

const PAGE_MARGIN_LEFT = 40;
const PAGE_MARGIN_RIGHT = 40;
const PAGE_MARGIN_TOP = 46;
const PAGE_MARGIN_BOTTOM = 58;
const ROW_HEIGHT = 18;
const HEADER_HEIGHT = 20;

const NAVY = '#172541';
const BLUE = '#4F7DF3';
const MUTED = '#6B7A99';
const LIGHT_BG = '#F5F6FC';
const ROW_ALT = '#F8FAFD';
const BORDER = '#D9DEEA';
const WHITE = '#FFFFFF';

interface PdfFonts {
  regular: string;
  bold: string;
}

function resolveFonts(): PdfFonts {
  const candidates = [
    ...(typeof __dirname !== 'undefined'
      ? [path.resolve(__dirname, '../../assets/fonts')]
      : []),
    path.resolve(process.cwd(), 'src/assets/fonts'),
    path.resolve(process.cwd(), 'dist/assets/fonts'),
    path.resolve(process.cwd(), 'apps/api/src/assets/fonts'),
    path.resolve(process.cwd(), 'apps/api/dist/assets/fonts'),
  ];
  for (const dir of candidates) {
    const regular = path.join(dir, 'NotoSans-Regular.ttf');
    const bold = path.join(dir, 'NotoSans-Bold.ttf');
    if (existsSync(regular) && existsSync(bold)) return { regular, bold };
  }
  throw new Error('Bundled Noto Sans fonts could not be found.');
}

interface ColumnSpec {
  header: string;
  weight: number;
  align?: 'left' | 'right' | 'center';
}

interface Column extends ColumnSpec {
  width: number;
}

interface KpiTile {
  label: string;
  value: string;
}

function formatMoney(value: string | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return formatVndDisplay(toCents(value));
}

function formatPercent(value: string | null | undefined): string {
  return value === null || value === undefined ? '—' : `${value}%`;
}

function buildColumns(specs: ColumnSpec[], totalWidth: number): Column[] {
  const totalWeight = specs.reduce((sum, spec) => sum + spec.weight, 0);
  let used = 0;
  return specs.map((spec, index) => {
    const width =
      index === specs.length - 1
        ? totalWidth - used
        : Math.floor((totalWidth * spec.weight) / totalWeight);
    used += width;
    return { ...spec, width };
  });
}

class ReportPdfBuilder {
  private readonly doc: PDFKit.PDFDocument;
  private readonly contentWidth: number;
  private readonly contentBottom: number;
  private y: number;

  constructor(
    fonts: PdfFonts,
    options: PDFKit.PDFDocumentOptions,
  ) {
    this.doc = new PDFDocument({
      ...options,
      size: 'A4',
      margins: {
        top: PAGE_MARGIN_TOP,
        bottom: PAGE_MARGIN_BOTTOM,
        left: PAGE_MARGIN_LEFT,
        right: PAGE_MARGIN_RIGHT,
      },
      bufferPages: true,
      info: { Title: options.info?.Title ?? 'FinMate Report', Author: 'FinMate' },
    });
    this.doc.registerFont('NotoSans', fonts.regular);
    this.doc.registerFont('NotoSans-Bold', fonts.bold);
    this.contentWidth = this.doc.page.width - PAGE_MARGIN_LEFT - PAGE_MARGIN_RIGHT;
    this.contentBottom = this.doc.page.height - PAGE_MARGIN_BOTTOM;
    this.y = PAGE_MARGIN_TOP;
  }

  private addPage(): void {
    this.doc.addPage();
    this.y = PAGE_MARGIN_TOP;
  }

  private ensureSpace(height: number): void {
    if (this.y + height > this.contentBottom) this.addPage();
  }

  writeHeader(title: string, from: string, to: string, generatedAt: Date): void {
    this.doc
      .font('NotoSans-Bold')
      .fontSize(9)
      .fillColor(BLUE)
      .text('FINMATE', PAGE_MARGIN_LEFT, this.y, { lineBreak: false, characterSpacing: 1.2 });
    this.y += 15;
    this.doc
      .font('NotoSans-Bold')
      .fontSize(20)
      .fillColor(NAVY)
      .text(title, PAGE_MARGIN_LEFT, this.y, { width: this.contentWidth });
    this.y += 27;
    this.doc
      .font('NotoSans-Regular')
      .fontSize(9.5)
      .fillColor(MUTED)
      .text(`Period: ${from} to ${to}   ·   Currency: VND`, PAGE_MARGIN_LEFT, this.y, {
        width: this.contentWidth,
      });
    this.y += 14;
    this.doc
      .font('NotoSans-Regular')
      .fontSize(9)
      .fillColor(MUTED)
      .text(`Generated at: ${generatedAt.toISOString()}`, PAGE_MARGIN_LEFT, this.y, {
        width: this.contentWidth,
      });
    this.y += 16;
    this.doc
      .moveTo(PAGE_MARGIN_LEFT, this.y)
      .lineTo(PAGE_MARGIN_LEFT + this.contentWidth, this.y)
      .lineWidth(1)
      .strokeColor(BORDER)
      .stroke();
    this.y += 14;
  }

  sectionTitle(title: string): void {
    this.ensureSpace(46);
    this.doc.rect(PAGE_MARGIN_LEFT, this.y + 1, 3, 13).fill(BLUE);
    this.doc
      .font('NotoSans-Bold')
      .fontSize(12.5)
      .fillColor(NAVY)
      .text(title, PAGE_MARGIN_LEFT + 8, this.y, { lineBreak: false });
    this.y += 22;
  }

  emptyNote(text: string): void {
    this.ensureSpace(26);
    this.doc
      .font('NotoSans-Regular')
      .fontSize(9)
      .fillColor(MUTED)
      .text(text, PAGE_MARGIN_LEFT, this.y, { width: this.contentWidth });
    this.y += 20;
  }

  kpiGrid(tiles: KpiTile[]): void {
    const gap = 8;
    const tileHeight = 40;
    const tileWidth = (this.contentWidth - gap) / 2;
    const pairCount = Math.ceil(tiles.length / 2);
    this.ensureSpace(pairCount * (tileHeight + gap));
    for (let index = 0; index < tiles.length; index += 2) {
      const rowTiles = tiles.slice(index, index + 2);
      rowTiles.forEach((tile, columnIndex) => {
        const x = PAGE_MARGIN_LEFT + columnIndex * (tileWidth + gap);
        const y = this.y;
        this.doc
          .roundedRect(x, y, tileWidth, tileHeight, 5)
          .fillAndStroke(LIGHT_BG, BORDER);
        this.doc
          .font('NotoSans-Regular')
          .fontSize(8)
          .fillColor(MUTED)
          .text(tile.label, x + 9, y + 7, {
            width: tileWidth - 18,
            height: 11,
            ellipsis: true,
          });
        this.doc
          .font('NotoSans-Bold')
          .fontSize(11)
          .fillColor(NAVY)
          .text(tile.value, x + 9, y + 20, {
            width: tileWidth - 18,
            height: 15,
            ellipsis: true,
          });
      });
      this.y += tileHeight + gap;
    }
    this.y += 8;
  }

  private drawTableHeader(columns: Column[]): void {
    this.doc
      .rect(PAGE_MARGIN_LEFT, this.y, this.contentWidth, HEADER_HEIGHT)
      .fill(BLUE);
    let x = PAGE_MARGIN_LEFT;
    for (const column of columns) {
      this.doc
        .font('NotoSans-Bold')
        .fontSize(8.5)
        .fillColor(WHITE)
        .text(column.header, x + 4, this.y + 5, {
          width: column.width - 8,
          height: 12,
          align: column.align ?? 'left',
          ellipsis: true,
        });
      x += column.width;
    }
    this.y += HEADER_HEIGHT;
  }

  table(specs: ColumnSpec[], rows: string[][]): void {
    const columns = buildColumns(specs, this.contentWidth);
    this.ensureSpace(HEADER_HEIGHT + ROW_HEIGHT);
    this.drawTableHeader(columns);
    rows.forEach((row, rowIndex) => {
      if (this.y + ROW_HEIGHT > this.contentBottom) {
        this.addPage();
        this.drawTableHeader(columns);
      }
      const y = this.y;
      if (rowIndex % 2 === 1) {
        this.doc
          .rect(PAGE_MARGIN_LEFT, y, this.contentWidth, ROW_HEIGHT)
          .fill(ROW_ALT);
      }
      let x = PAGE_MARGIN_LEFT;
      columns.forEach((column, columnIndex) => {
        const text = row[columnIndex] ?? '';
        this.doc
          .font('NotoSans-Regular')
          .fontSize(8.5)
          .fillColor(NAVY)
          .text(text, x + 4, y + 4, {
            width: column.width - 8,
            height: 12,
            align: column.align ?? 'left',
            ellipsis: true,
          });
        x += column.width;
      });
      this.doc
        .moveTo(PAGE_MARGIN_LEFT, y + ROW_HEIGHT)
        .lineTo(PAGE_MARGIN_LEFT + this.contentWidth, y + ROW_HEIGHT)
        .lineWidth(0.5)
        .strokeColor(BORDER)
        .stroke();
      this.y += ROW_HEIGHT;
    });
    this.y += 10;
  }

  finish(generatedAt: Date): Promise<Buffer> {
    const range = this.doc.bufferedPageRange();
    const total = range.count;
    for (let pageIndex = 0; pageIndex < total; pageIndex += 1) {
      this.doc.switchToPage(range.start + pageIndex);
      const page = this.doc.page;
      const footerY = page.height - 32;
      const previousBottom = page.margins.bottom;
      page.margins.bottom = 0;
      this.doc
        .moveTo(PAGE_MARGIN_LEFT, footerY - 8)
        .lineTo(page.width - PAGE_MARGIN_RIGHT, footerY - 8)
        .lineWidth(0.5)
        .strokeColor(BORDER)
        .stroke();
      this.doc
        .font('NotoSans-Regular')
        .fontSize(8)
        .fillColor(MUTED)
        .text(`Generated by FinMate on ${generatedAt.toISOString()}`, PAGE_MARGIN_LEFT, footerY, {
          lineBreak: false,
        });
      this.doc
        .font('NotoSans-Regular')
        .fontSize(8)
        .fillColor(MUTED)
        .text(`Page ${pageIndex + 1} of ${total}`, PAGE_MARGIN_LEFT, footerY, {
          width: this.contentWidth,
          align: 'right',
          lineBreak: false,
        });
      page.margins.bottom = previousBottom;
    }

    return new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      this.doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      this.doc.on('end', () => resolve(Buffer.concat(chunks)));
      this.doc.on('error', (error: Error) => reject(error));
      this.doc.end();
    });
  }
}

function baseKpiTiles(report: MonthlyReportDto | AnnualReportDto): KpiTile[] {
  const summary = report.summary;
  return [
    { label: 'Income', value: formatMoney(summary.income) },
    { label: 'Gross expenses', value: formatMoney(summary.grossExpenses) },
    { label: 'Refunds', value: formatMoney(summary.refunds) },
    { label: 'Net expenses', value: formatMoney(summary.netExpenses) },
    { label: 'Net cash flow', value: formatMoney(summary.netCashFlow) },
    { label: 'Actual savings', value: formatMoney(summary.actualSavings) },
    { label: 'Planned savings', value: formatMoney(summary.plannedSavings) },
    { label: 'Savings variance', value: formatMoney(summary.savingsVariance) },
    { label: 'Unbudgeted net expenses', value: formatMoney(report.unbudgetedNetExpenses) },
    { label: 'Transaction count', value: summary.transactionCount.toString() },
  ];
}

function monthlyPerformanceSpecs(): ColumnSpec[] {
  return [
    { header: 'Month', weight: 1.1 },
    { header: 'Income', weight: 1.5, align: 'right' },
    { header: 'Gross Exp.', weight: 1.5, align: 'right' },
    { header: 'Refunds', weight: 1.3, align: 'right' },
    { header: 'Net Exp.', weight: 1.5, align: 'right' },
    { header: 'Net Cash Flow', weight: 1.5, align: 'right' },
    { header: 'Actual Savings', weight: 1.5, align: 'right' },
    { header: 'Planned Savings', weight: 1.6, align: 'right' },
  ];
}

function categorySpecs(): ColumnSpec[] {
  return [
    { header: 'Category', weight: 2.6 },
    { header: 'Gross Expenses', weight: 1.7, align: 'right' },
    { header: 'Refunds', weight: 1.5, align: 'right' },
    { header: 'Net Expenses', weight: 1.7, align: 'right' },
    { header: 'Share %', weight: 1.1, align: 'right' },
  ];
}

function categoryRows(report: MonthlyReportDto | AnnualReportDto): string[][] {
  return report.categories.map((entry) => [
    entry.category.name,
    formatMoney(entry.grossExpenses),
    formatMoney(entry.refunds),
    formatMoney(entry.netExpenses),
    formatPercent(entry.sharePercent),
  ]);
}

function addMonthlySections(
  builder: ReportPdfBuilder,
  report: MonthlyReportDto,
  generatedAt: Date,
): void {
  builder.writeHeader(
    'Monthly Report',
    report.period.from,
    report.period.to,
    generatedAt,
  );
  builder.sectionTitle('Summary');
  const tiles = baseKpiTiles(report);
  if (report.budgetTotals) {
    tiles.push(
      { label: 'Budget planned', value: formatMoney(report.budgetTotals.planned) },
      { label: 'Budget actual', value: formatMoney(report.budgetTotals.actual) },
      { label: 'Budget remaining', value: formatMoney(report.budgetTotals.remaining) },
      {
        label: `Budget utilization (${report.budgetTotals.status})`,
        value: formatPercent(report.budgetTotals.utilizationPercent),
      },
    );
  }
  builder.kpiGrid(tiles);

  builder.sectionTitle('Monthly Performance');
  builder.table(monthlyPerformanceSpecs(), [
    [
      `${report.period.year.toString().padStart(4, '0')}-${pad2(report.period.month)}`,
      formatMoney(report.summary.income),
      formatMoney(report.summary.grossExpenses),
      formatMoney(report.summary.refunds),
      formatMoney(report.summary.netExpenses),
      formatMoney(report.summary.netCashFlow),
      formatMoney(report.summary.actualSavings),
      formatMoney(report.summary.plannedSavings),
    ],
  ]);

  builder.sectionTitle('Budget Comparison');
  if (report.budgets.length === 0) {
    builder.emptyNote('No budget exists for this month.');
  } else {
    builder.table(
      [
        { header: 'Budget', weight: 2 },
        { header: 'Planned', weight: 1.5, align: 'right' },
        { header: 'Actual', weight: 1.5, align: 'right' },
        { header: 'Remaining', weight: 1.5, align: 'right' },
        { header: 'Utilization', weight: 1.2, align: 'right' },
        { header: 'Status', weight: 1, align: 'center' },
      ],
      report.budgets.map((budget, index) => [
        `Budget ${index + 1}`,
        formatMoney(budget.planned),
        formatMoney(budget.actual),
        formatMoney(budget.remaining),
        formatPercent(budget.utilizationPercent),
        budget.status,
      ]),
    );
  }

  builder.sectionTitle('Categories');
  if (report.categories.length === 0) {
    builder.emptyNote('No expense categories for this month.');
  } else {
    builder.table(categorySpecs(), categoryRows(report));
  }

  builder.sectionTitle('Goals');
  builder.emptyNote('Goal details are included in the annual report.');
}

function addAnnualSections(
  builder: ReportPdfBuilder,
  report: AnnualReportDto,
  generatedAt: Date,
): void {
  builder.writeHeader('Annual Report', report.period.from, report.period.to, generatedAt);
  builder.sectionTitle('Summary');
  const summary = report.summary;
  const tiles = baseKpiTiles(report);
  tiles.push(
    { label: 'Annual savings target', value: formatMoney(summary.annualSavingsTarget) },
    {
      label: 'Annual savings progress',
      value: formatPercent(summary.annualSavingsProgressPercent),
    },
    { label: 'Target variance', value: formatMoney(summary.targetVariance) },
    {
      label: 'Best month',
      value: report.bestMonth
        ? `Month ${pad2(report.bestMonth.month)} (${formatMoney(report.bestMonth.netCashFlow)})`
        : '—',
    },
    {
      label: 'Worst month',
      value: report.worstMonth
        ? `Month ${pad2(report.worstMonth.month)} (${formatMoney(report.worstMonth.netCashFlow)})`
        : '—',
    },
  );
  builder.kpiGrid(tiles);

  builder.sectionTitle('Monthly Performance');
  builder.table(
    monthlyPerformanceSpecs(),
    report.monthly.map((entry) => [
      `${report.period.year.toString().padStart(4, '0')}-${pad2(entry.month)}`,
      formatMoney(entry.income),
      formatMoney(entry.grossExpenses),
      formatMoney(entry.refunds),
      formatMoney(entry.netExpenses),
      formatMoney(entry.netCashFlow),
      formatMoney(entry.actualSavings),
      formatMoney(entry.plannedSavings),
    ]),
  );

  builder.sectionTitle('Budget Comparison');
  let totalPlanned = 0n;
  let totalActual = 0n;
  const budgetRows = report.monthly.map((entry) => {
    const planned = toCents(entry.budgetPlanned);
    const actual = toCents(entry.budgetActual);
    totalPlanned += planned;
    totalActual += actual;
    return [
      `${report.period.year.toString().padStart(4, '0')}-${pad2(entry.month)}`,
      formatMoney(entry.budgetPlanned),
      formatMoney(entry.budgetActual),
      formatMoney(centsToMoney(planned - actual)),
    ];
  });
  budgetRows.push([
    'Total',
    formatMoney(centsToMoney(totalPlanned)),
    formatMoney(centsToMoney(totalActual)),
    formatMoney(centsToMoney(totalPlanned - totalActual)),
  ]);
  builder.table(
    [
      { header: 'Month', weight: 1.2 },
      { header: 'Budget Planned', weight: 2, align: 'right' },
      { header: 'Budget Actual', weight: 2, align: 'right' },
      { header: 'Remaining', weight: 2, align: 'right' },
    ],
    budgetRows,
  );

  builder.sectionTitle('Categories');
  if (report.categories.length === 0) {
    builder.emptyNote('No expense categories for this year.');
  } else {
    builder.table(categorySpecs(), categoryRows(report));
  }

  builder.sectionTitle('Annual Goals');
  if (report.annualGoals.length === 0) {
    builder.emptyNote('No annual goals for this year.');
  } else {
    builder.table(
      [
        { header: 'Title', weight: 2.4 },
        { header: 'Category', weight: 1.2 },
        { header: 'Metric', weight: 1 },
        { header: 'Target', weight: 1.5, align: 'right' },
        { header: 'Current', weight: 1.5, align: 'right' },
        { header: 'Progress', weight: 1.1, align: 'right' },
        { header: 'Status', weight: 1 },
        { header: 'Deadline', weight: 1.3 },
      ],
      report.annualGoals.map((goal) => [
        goal.title,
        goal.category,
        goal.metric,
        goal.metric === 'COUNT'
          ? (goal.targetCount?.toString() ?? '—')
          : formatMoney(goal.targetAmount),
        goal.metric === 'COUNT'
          ? goal.currentCount.toString()
          : formatMoney(goal.currentAmount ?? '0.00'),
        formatPercent(goal.progressPercent),
        goal.status,
        goal.deadline,
      ]),
    );
  }

  builder.sectionTitle('Savings Goals');
  if (report.savingsGoals.length === 0) {
    builder.emptyNote('No savings goals found.');
  } else {
    builder.table(
      [
        { header: 'Name', weight: 2.4 },
        { header: 'Type', weight: 1.3 },
        { header: 'Target', weight: 1.6, align: 'right' },
        { header: 'Current', weight: 1.6, align: 'right' },
        { header: 'Remaining', weight: 1.6, align: 'right' },
        { header: 'Progress', weight: 1.1, align: 'right' },
        { header: 'Status', weight: 1 },
        { header: 'Deadline', weight: 1.3 },
      ],
      report.savingsGoals.map((goal) => [
        goal.name,
        goal.type,
        formatMoney(goal.targetAmount),
        formatMoney(goal.currentBalance),
        formatMoney(goal.remainingAmount),
        formatPercent(goal.progressPercent),
        goal.status,
        goal.deadline ?? '—',
      ]),
    );
  }
}

export async function buildMonthlyPdf(
  report: MonthlyReportDto,
  generatedAt: Date,
): Promise<Buffer> {
  const fonts = resolveFonts();
  const builder = new ReportPdfBuilder(fonts, {
    info: { Title: 'FinMate Monthly Report' },
  });
  addMonthlySections(builder, report, generatedAt);
  return builder.finish(generatedAt);
}

export async function buildAnnualPdf(
  report: AnnualReportDto,
  generatedAt: Date,
): Promise<Buffer> {
  const fonts = resolveFonts();
  const builder = new ReportPdfBuilder(fonts, {
    info: { Title: 'FinMate Annual Report' },
  });
  addAnnualSections(builder, report, generatedAt);
  return builder.finish(generatedAt);
}
