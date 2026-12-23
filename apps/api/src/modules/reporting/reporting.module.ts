import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity/activity.module';
import { AnnualGoalsModule } from '../annual-goals/annual-goals.module';
import { BudgetsModule } from '../budgets/budgets.module';
import { SavingsGoalsModule } from '../savings-goals/savings-goals.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { ForecastController } from './forecast.controller';
import { ForecastService } from './forecast.service';
import { ReportExportService } from './report-export.service';
import { ReportingMetricsService } from './reporting-metrics.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [BudgetsModule, ActivityModule, AnnualGoalsModule, SavingsGoalsModule],
  controllers: [DashboardController, ReportsController, ForecastController],
  providers: [
    ReportingMetricsService,
    ForecastService,
    DashboardService,
    ReportsService,
    ReportExportService,
  ],
  exports: [ForecastService, ReportsService],
})
export class ReportingModule {}
