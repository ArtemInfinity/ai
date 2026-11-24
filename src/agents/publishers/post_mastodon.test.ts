import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  publishPostToMastodon,
  mastodonAgentTool,
} from './post_mastodon';

describe('publishPostToMastodon & mastodonAgentTool', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env = {
      ...originalEnv,
      MASTODON_INSTANCE_URL: 'https://mastodon.social',
      MASTODON_ACCESS_TOKEN: 'test-token-12345',
    };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  /**
   * Verifies that empty strings, missing fields, and >500-character posts
   * fail Zod validation before making any network request.
   */
  it('rejects empty or over-limit posts via Zod validation', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const emptyResult = await publishPostToMastodon({ status: '   ' });
    expect(emptyResult.success).toBe(false);
    expect(emptyResult.error).toContain('Post content cannot be empty.');

    const longPost = 'a'.repeat(501);
    const longResult = await publishPostToMastodon({ status: longPost });
    expect(longResult.success).toBe(false);
    expect(longResult.error).toContain('cannot exceed 500 characters');

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  /**
   * Verifies that missing environment credentials return a clear configuration error.
   */
  it('returns an error when MASTODON_ACCESS_TOKEN is missing', async () => {
    delete process.env.MASTODON_ACCESS_TOKEN;

    const result = await publishPostToMastodon({
      status: 'Launching our new handmade candle collection today!',
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('Missing MASTODON_INSTANCE_URL or MASTODON_ACCESS_TOKEN');
  });

  /**
   * Verifies the strict security rule: fenced code blocks, inline ticks,
   * and HTML tags are stripped before sending the status to Mastodon.
   */
  it('strips HTML tags and programming code blocks before publishing', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: '1122334455',
          url: 'https://mastodon.social',
          created_at: '2026-11-24T10:56:00.000Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const dirtyInput =
      '<b>Big Sale!</b> Check out `promo20` ```js\nconsole.log("hack");\n``` #SmallBusiness';

    const result = await publishPostToMastodon({ status: dirtyInput });

    expect(result.success).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [calledUrl, requestInit] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe('https://mastodon.social/api/v1/statuses');

    const sentPayload = JSON.parse(requestInit?.body as string);
    expect(sentPayload.status).toBe('Big Sale! Check out promo20  #SmallBusiness');
    expect(sentPayload.visibility).toBe('private');
  });

  /**
   * Verifies that if stripping code/HTML leaves an empty string,
   * the request is blocked rather than posting blank text.
   */
  it('blocks publishing if content becomes empty after sanitization', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const result = await publishPostToMastodon({
      status: '<script>alert(1)</script>```ts\nconst x = 1;\n```',
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('empty after stripping disallowed code or HTML');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  /**
   * Verifies graceful error handling when Mastodon returns a 401 Unauthorized or 422 error.
   */
  it('handles Mastodon API HTTP errors cleanly', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'The access token is invalid' }), {
        status: 401,
      })
    );

    const result = await publishPostToMastodon({
      status: 'Fresh morning coffee specials available now!',
      visibility: 'unlisted',
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('Mastodon API error (401)');
  });

  /**
   * Verifies that the Vercel AI SDK tool wrapper executes and returns structured output.
   */
  it('executes cleanly via mastodonAgentTool', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: '99887766',
          url: 'https://mastodon.social',
          created_at: '2026-11-24T11:00:00.000Z',
        }),
        { status: 200 }
      )
    );

    const toolResult = await mastodonAgentTool.execute!(
      {
        status: '5 tips for freelance designers working remotely #FreelanceLife',
        visibility: 'private',
      },
      { toolCallId: 'call_test_1', messages: [] }
    );

    expect(toolResult).toEqual({
      success: true,
      postId: '99887766',
      url: 'https://mastodon.social',
      publishedAt: '2026-11-24T11:00:00.000Z',
    });
  });
});
