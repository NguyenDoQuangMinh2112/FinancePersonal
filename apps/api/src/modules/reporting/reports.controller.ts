import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import {
  aiInsightsRequestSchema,
  annualExportQuerySchema,
  annualPeriodQuerySchema,
  monthlyExportQuerySchema,
  periodQuerySchema,
  type AiInsightsResponse,
  type AnnualReportDto,
  type MonthlyReportDto,
} from '@finmate/contracts';
import type { AppEnv } from '../../config/env';
import { requestIdFor } from '../../common/error.filter';
import { parseInput } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { aiRateLimitRules } from '../auth/ai-rate-limit';
import { RateLimitService } from '../auth/rate-limit.service';
import { AiInsightsService } from './ai-insights.service';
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
    private readonly aiInsights: AiInsightsService,
    private readonly rateLimits: RateLimitService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  /** Milo's monthly narrative: deterministic numbers, LLM only writes the copy, cached by dataHash. */
  @Post('ai-insights')
  @HttpCode(HttpStatus.OK)
  async aiMonthlyInsights(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
    @Req() req: Request,
  ): Promise<AiInsightsResponse> {
    this.rateLimits.consumeRules(user.userId, aiRateLimitRules(this.config, 'ai:report-insights'));
    return this.aiInsights.monthly(
      user.userId,
      parseInput(aiInsightsRequestSchema, body ?? {}),
      requestIdFor(req),
    );
  }

  @Get('monthly')
  monthly(@CurrentUser() user: AuthUser, @Query() query: unknown): Promise<MonthlyReportDto> {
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
  annual(@CurrentUser() user: AuthUser, @Query() query: unknown): Promise<AnnualReportDto> {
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
