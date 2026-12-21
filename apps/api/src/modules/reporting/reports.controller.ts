import {
  Controller,
  Get,
  HttpStatus,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  annualExportQuerySchema,
  annualPeriodQuerySchema,
  monthlyExportQuerySchema,
  periodQuerySchema,
  type AnnualReportDto,
  type MonthlyReportDto,
} from '@finmate/contracts';
import { parseInput } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { ReportExportService, type ExportFile } from './report-export.service';
import { ReportsService } from './reports.service';

function sendExport(res: Response, file: ExportFile): void {
  res.status(HttpStatus.OK);
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Length', file.buffer.length.toString());
  res.end(file.buffer);
}

@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly reportExports: ReportExportService,
  ) {}

  @Get('monthly')
  monthly(
    @CurrentUser() user: AuthUser,
    @Query() query: unknown,
  ): Promise<MonthlyReportDto> {
    return this.reports.monthly(user.userId, parseInput(periodQuerySchema, query));
  }

  @Get('monthly/export')
  async monthlyExport(
    @CurrentUser() user: AuthUser,
    @Query() query: unknown,
    @Res() res: Response,
  ): Promise<void> {
    const parsed = parseInput(monthlyExportQuerySchema, query);
    const file = await this.reportExports.monthly(user.userId, parsed);
    sendExport(res, file);
  }

  @Get('annual')
  annual(
    @CurrentUser() user: AuthUser,
    @Query() query: unknown,
  ): Promise<AnnualReportDto> {
    return this.reports.annual(user.userId, parseInput(annualPeriodQuerySchema, query));
  }

  @Get('annual/export')
  async annualExport(
    @CurrentUser() user: AuthUser,
    @Query() query: unknown,
    @Res() res: Response,
  ): Promise<void> {
    const parsed = parseInput(annualExportQuerySchema, query);
    const file = await this.reportExports.annual(user.userId, parsed);
    sendExport(res, file);
  }
}
