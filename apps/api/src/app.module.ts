import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { CommonModule } from './common/common.module';
import { ApiExceptionFilter } from './common/error.filter';
import { validateEnv } from './config/env';
import { PrismaModule } from './infrastructure/prisma/prisma.module';
import { AccountsModule } from './modules/accounts/accounts.module';
import { ActivityModule } from './modules/activity/activity.module';
import { AiModule } from './modules/ai/ai.module';
import { AnnualGoalsModule } from './modules/annual-goals/annual-goals.module';
import { AttachmentsModule } from './modules/attachments/attachments.module';
import { AuthGuard } from './modules/auth/auth.guard';
import { AuthModule } from './modules/auth/auth.module';
import { BudgetsModule } from './modules/budgets/budgets.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { DailyBudgetModule } from './modules/daily-budget/daily-budget.module';
import { EmailDigestModule } from './modules/email-digest/email-digest.module';
import { EventDraftsModule } from './modules/event-drafts/event-drafts.module';
import { EventsModule } from './modules/events/events.module';
import { HealthModule } from './modules/health/health.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { RecurringTransactionsModule } from './modules/recurring-transactions/recurring-transactions.module';
import { ReportingModule } from './modules/reporting/reporting.module';
import { SavingsGoalsModule } from './modules/savings-goals/savings-goals.module';
import { ShoppingModule } from './modules/shopping/shopping.module';
import { TransactionsModule } from './modules/transactions/transactions.module';
import { TransfersModule } from './modules/transfers/transfers.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: ['.env', '../../.env'],
      validate: validateEnv,
    }),
    PrismaModule,
    CommonModule,
    AiModule,
    AuthModule,
    CategoriesModule,
    AccountsModule,
    TransactionsModule,
    TransfersModule,
    AttachmentsModule,
    BudgetsModule,
    DailyBudgetModule,
    EventsModule,
    EventDraftsModule,
    ShoppingModule,
    AnnualGoalsModule,
    SavingsGoalsModule,
    RecurringTransactionsModule,
    NotificationsModule,
    EmailDigestModule,
    ActivityModule,
    ReportingModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
