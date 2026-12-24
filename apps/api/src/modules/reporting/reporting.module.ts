import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity/activity.module';
import { AnnualGoalsModule } from '../annual-goals/annual-goals.module';
import { AuthModule } from '../auth/auth.module';
import { BudgetsModule } from '../budgets/budgets.module';
import { LlmModule } from '../ai/llm/llm.module';
import { SavingsGoalsModule } from '../savings-goals/savings-goals.module';
import { AiInsightsService } from './ai-insights.service';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { ForecastController } from './forecast.controller';
import { ForecastService } from './forecast.service';
import { ReportExportService } from './report-export.service';
import { ReportingMetricsService } from './reporting-metrics.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [
    BudgetsModule,
    ActivityModule,
    AnnualGoalsModule,
    SavingsGoalsModule,
    AuthModule,
    LlmModule,
  ],
  controllers: [DashboardController, ReportsController, ForecastController],
  providers: [
    ReportingMetricsService,
    ForecastService,
    DashboardService,
    ReportsService,
    ReportExportService,
    AiInsightsService,
  ],
  exports: [ForecastService, ReportsService],
})
export class ReportingModule {}
