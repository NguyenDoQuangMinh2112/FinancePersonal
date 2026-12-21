import { Injectable } from '@nestjs/common';
import { ReportsService } from './reports.service';
import { buildAnnualPdf, buildMonthlyPdf } from './report-pdf';
import { buildAnnualXlsx, buildMonthlyXlsx } from './report-xlsx';
import { pad2 } from './reporting.helpers';

export interface ReportExportRequest {
  format: 'xlsx' | 'pdf';
}

export interface MonthlyReportExportRequest extends ReportExportRequest {
  year: number;
  month: number;
}

export interface AnnualReportExportRequest extends ReportExportRequest {
  year: number;
}

export interface ExportFile {
  filename: string;
  contentType: string;
  buffer: Buffer;
}

const XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const PDF_CONTENT_TYPE = 'application/pdf';

@Injectable()
export class ReportExportService {
  constructor(private readonly reports: ReportsService) {}

  async monthly(
    userId: string,
    query: MonthlyReportExportRequest,
    now = new Date(),
  ): Promise<ExportFile> {
    const report = await this.reports.monthly(userId, {
      year: query.year,
      month: query.month,
    });
    const year = query.year.toString().padStart(4, '0');
    const filename = `finmate-monthly-${year}-${pad2(query.month)}.${query.format}`;
    const buffer =
      query.format === 'xlsx'
        ? await buildMonthlyXlsx(report, now)
        : await buildMonthlyPdf(report, now);
    return {
      filename,
      contentType: query.format === 'xlsx' ? XLSX_CONTENT_TYPE : PDF_CONTENT_TYPE,
      buffer,
    };
  }

  async annual(
    userId: string,
    query: AnnualReportExportRequest,
    now = new Date(),
  ): Promise<ExportFile> {
    const report = await this.reports.annual(userId, { year: query.year }, now);
    const year = query.year.toString().padStart(4, '0');
    const filename = `finmate-annual-${year}.${query.format}`;
    const buffer =
      query.format === 'xlsx'
        ? await buildAnnualXlsx(report, now)
        : await buildAnnualPdf(report, now);
    return {
      filename,
      contentType: query.format === 'xlsx' ? XLSX_CONTENT_TYPE : PDF_CONTENT_TYPE,
      buffer,
    };
  }
}
