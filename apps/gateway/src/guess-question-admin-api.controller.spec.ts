import { BadRequestException, HttpException, ServiceUnavailableException } from '@nestjs/common';
import { GuessQuestionAdminApiController } from './guess-question-admin-api.controller';

describe('GuessQuestionAdminApiController', () => {
  const controller = new GuessQuestionAdminApiController();
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function image(
    overrides: Partial<{
      buffer: Buffer;
      originalname: string;
      mimetype: string;
      size: number;
    }> = {},
  ) {
    const buffer = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    return {
      buffer,
      originalname: 'cat.png',
      mimetype: 'image/png',
      size: buffer.length,
      ...overrides,
    };
  }

  it('rejects requests without an uploaded image', async () => {
    await expect(
      controller.add('Bearer valid-session', undefined, { answer: 'кот', hint: 'животное' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('forwards multipart fields to core and returns the created question', async () => {
    const added = {
      id: 'q-1',
      imageObjectKey: 'q-1.png',
      imageUrl: 'http://localhost:9000/guess-images/q-1.png',
      answerNormalized: 'кот',
      hint: 'животное',
    };
    const fetchMock = jest.fn().mockResolvedValueOnce({
      status: 200,
      text: async () => JSON.stringify(added),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      controller.add('Bearer valid-session', image(), { answer: 'кот', hint: 'животное' }),
    ).resolves.toEqual(added);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.toString()).toContain('/api/v1/admin/guess-questions');
    expect(options.method).toBe('POST');
    expect(new Headers(options.headers).get('authorization')).toBe('Bearer valid-session');
    const form = options.body as FormData;
    expect(form.get('answer')).toBe('кот');
    expect(form.get('hint')).toBe('животное');
    const file = form.get('image') as File;
    expect(file.name).toBe('cat.png');
    expect(file.type).toBe('image/png');
  });

  it('defaults missing fields and falls back to plain-text core responses', async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce({
      status: 200,
      text: async () => 'ok',
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      controller.add('Bearer valid-session', image({ originalname: '', mimetype: '' }), {}),
    ).resolves.toBe('ok');
    const form = (fetchMock.mock.calls[0] as [URL, RequestInit])[1].body as FormData;
    expect(form.get('answer')).toBe('');
    expect(form.get('hint')).toBe('');
    const file = form.get('image') as File;
    expect(file.name).toBe('image');
    expect(file.type).toBe('application/octet-stream');
  });

  it('preserves core error status and body for JSON and plain-text errors', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        status: 400,
        text: async () => JSON.stringify({ message: 'bad image' }),
      })
      .mockResolvedValueOnce({ status: 502, text: async () => 'bad gateway' })
      .mockResolvedValueOnce({ status: 500, text: async () => '' }) as unknown as typeof fetch;

    await expect(
      controller.add('Bearer valid-session', image(), { answer: 'кот', hint: 'животное' }),
    ).rejects.toMatchObject({
      status: 400,
      response: { message: 'bad image' },
    });
    await expect(
      controller.add('Bearer valid-session', image(), { answer: 'кот', hint: 'животное' }),
    ).rejects.toMatchObject({
      status: 502,
      message: 'bad gateway',
    });
    await expect(
      controller.add('Bearer valid-session', image(), { answer: 'кот', hint: 'животное' }),
    ).rejects.toBeInstanceOf(HttpException);
  });

  it('returns 503 when core is unavailable', async () => {
    global.fetch = jest.fn().mockRejectedValueOnce(new Error('offline')) as unknown as typeof fetch;

    await expect(
      controller.add('Bearer valid-session', image(), { answer: 'кот', hint: 'животное' }),
    ).rejects.toThrow(ServiceUnavailableException);
  });
});
