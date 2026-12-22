import { Module } from '@nestjs/common';
import { LlmGatewayService } from './llm-gateway.service';

/** Shared LLM gateway so both AI chat and AI holiday planning can inject it. */
@Module({
  providers: [LlmGatewayService],
  exports: [LlmGatewayService],
})
export class LlmModule {}
