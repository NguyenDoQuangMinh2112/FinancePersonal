import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  Param,
  PayloadTooLargeException,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { catchError, type Observable } from 'rxjs';
import {
  attachmentOwnerSchema,
  type AttachmentDto,
  type AttachmentListResponse,
} from '@finmate/contracts';
import { validationError } from '../../common/api-error';
import { parseInput, parseUuid } from '../../common/zod';
import type { AppEnv } from '../../config/env';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import {
  AttachmentsService,
  attachmentByteLimit,
  attachmentTooLarge,
  type UploadedAttachmentFile,
} from './attachments.service';

/** Maps multer's HTTP errors onto the documented envelope codes (413 / 422, never a raw 400). */
@Injectable()
export class UploadErrorsInterceptor implements NestInterceptor {
  constructor(private readonly config: ConfigService<AppEnv, true>) {}

  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((error: unknown) => {
        if (error instanceof PayloadTooLargeException) {
          throw attachmentTooLarge(attachmentByteLimit(this.config));
        }
        if (error instanceof BadRequestException) {
          throw validationError('file', 'Send one file in the "file" field.');
        }
        throw error;
      }),
    );
  }
}

@Controller('attachments')
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query() query: unknown,
  ): Promise<AttachmentListResponse> {
    return {
      data: await this.attachments.list(user.userId, parseInput(attachmentOwnerSchema, query)),
    };
  }

  @Post()
  @UseInterceptors(UploadErrorsInterceptor, FileInterceptor('file'))
  async upload(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
    @UploadedFile() file: UploadedAttachmentFile | undefined,
  ): Promise<AttachmentDto> {
    return this.attachments.upload(user.userId, parseInput(attachmentOwnerSchema, body), file);
  }

  @Get(':id')
  async download(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.attachments.download(user.userId, parseUuid(id));
    // `attachment()` encodes non-ASCII names (filename*); the type is the validated one.
    res.attachment(file.fileName);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(file.data);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.attachments.remove(user.userId, parseUuid(id));
  }
}
