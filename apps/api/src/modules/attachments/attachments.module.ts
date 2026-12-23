import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import type { AppEnv } from '../../config/env';
import { StorageModule } from '../../infrastructure/storage/storage.module';
import { AttachmentsController, UploadErrorsInterceptor } from './attachments.controller';
import { AttachmentsService, attachmentByteLimit } from './attachments.service';

@Module({
  imports: [
    StorageModule,
    MulterModule.registerAsync({
      inject: [ConfigService],
      // Memory storage: bytes are sniffed and hashed before anything touches disk.
      useFactory: (config: ConfigService<AppEnv, true>) => ({
        limits: { fileSize: attachmentByteLimit(config), files: 1, fields: 10 },
        defParamCharset: 'utf8',
      }),
    }),
  ],
  controllers: [AttachmentsController],
  providers: [AttachmentsService, UploadErrorsInterceptor],
})
export class AttachmentsModule {}
