import { Injectable, ServiceUnavailableException } from '@nestjs/common';

export interface CoreApiResult {
  status: number;
  body: unknown;
}

@Injectable()
export class CoreApiService {
  private readonly baseUrl = process.env.CORE_BASE_URL ?? 'http://localhost:8080';

  async forward(
    path: string,
    method: 'GET' | 'POST',
    authorization?: string,
    body?: unknown,
  ): Promise<CoreApiResult> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (authorization) headers.Authorization = authorization;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    let response: Response;
    let text: string;

    try {
      response = await fetch(new URL(path, this.baseUrl), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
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

    return { status: response.status, body: responseBody };
  }
}
