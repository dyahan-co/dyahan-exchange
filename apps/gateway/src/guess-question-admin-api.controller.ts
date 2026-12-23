import {
  BadRequestException,
  Body,
  Controller,
  HttpException,
  Post,
  ServiceUnavailableException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';

type UploadedImage = {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
};

@Controller('api/v1/admin/guess-questions')
export class GuessQuestionAdminApiController {
  private readonly baseUrl = process.env.CORE_BASE_URL ?? 'http://localhost:8080';

  @Post()
  @UseInterceptors(FileInterceptor('image'))
  async add(
    @UploadedFile() image: UploadedImage | undefined,
    @Body() body: { answer?: string; hint?: string },
  ) {
    if (!image) {
      throw new BadRequestException({
        code: 'IMAGE_REQUIRED',
        message: 'Изображение обязательно',
      });
    }

    const form = new FormData();
    form.append(
      'image',
      new Blob([new Uint8Array(image.buffer)], {
        type: image.mimetype || 'application/octet-stream',
      }),
      image.originalname || 'image',
    );
    form.append('answer', body?.answer ?? '');
    form.append('hint', body?.hint ?? '');

    let response: Response;
    let text: string;
    try {
      response = await fetch(new URL('/api/v1/admin/guess-questions', this.baseUrl), {
        method: 'POST',
        body: form,
      });
      text = await response.text();
    } catch {
      throw new ServiceUnavailableException({
        code: 'CORE_UNAVAILABLE',
        message: 'Core API временно недоступен',
      });
    }

    let responseBody: unknown = null;
    if (text) {
      try {
        responseBody = JSON.parse(text);
      } catch {
        responseBody = text;
      }
    }

    if (response.status >= 400) {
      throw new HttpException(responseBody ?? 'Core API request failed', response.status);
    }

    return responseBody;
  }
}
