import { Module } from '@nestjs/common';
import { AnnualGoalsController } from './annual-goals.controller';
import { AnnualGoalsService } from './annual-goals.service';

@Module({
  controllers: [AnnualGoalsController],
  providers: [AnnualGoalsService],
  exports: [AnnualGoalsService],
})
export class AnnualGoalsModule {}
