import { tool } from 'ai';
import { z } from 'zod';

/**
 * Zod schema validating the payload for a Mastodon status update.
 * Enforces Mastodon's 500-character limit and defaults visibility to 'private'
 * for safe sandbox testing.
 */
export const MastodonPostInputSchema = z.object({
  status: z
    .string()
    .trim()
    .min(1, 'Post content cannot be empty.')
    .max(500, 'Mastodon posts cannot exceed 500 characters.'),
  visibility: z
    .enum(['public', 'unlisted', 'private', 'direct'])
    .default('private'),
  spoilerText: z.string().max(100).optional(),
});

export type MastodonPostInput = z.infer<typeof MastodonPostInputSchema>;

export interface MastodonPublishResult {
  success: boolean;
  postId?: string;
  url?: string;
  publishedAt?: string;
  error?: string;
}

/**
 * Sanitizes outgoing text to enforce the strict security rule:
 * strips script/style contents, fenced code blocks, inline code ticks, and HTML tags.
 */
function sanitizePlainText(rawText: string): string {
  return rawText
    .replace(/```[\s\(\S\)]*?```/g, '') // Remove multi-line fenced code blocks
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '') // Remove script tags and their contents
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '') // Remove style tags and their contents
    .replace(/`([^`]+)`/g, '$1') // Unwrap inline code ticks
    .replace(/<[^>]*>?/gm, '') // Strip any remaining HTML tags
    .trim();
}

/**
 * Core publishing function that validates input with Zod, strips disallowed code/HTML,
 * and sends an authenticated POST request to the Mastodon REST API (/api/v1/statuses).
 */
export async function publishPostToMastodon(
  rawInput: unknown
): Promise<MastodonPublishResult> {
  const parsed = MastodonPostInputSchema.safeParse(rawInput);

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues.map((i) => i.message).join(', '),
    };
  }

  const instanceUrl = process.env.MASTODON_INSTANCE_URL?.replace(/\/$/, '');
  const accessToken = process.env.MASTODON_ACCESS_TOKEN;

  if (!instanceUrl || !accessToken) {
    return {
      success: false,
      error: 'Missing MASTODON_INSTANCE_URL or MASTODON_ACCESS_TOKEN in environment.',
    };
  }

  const cleanStatus = sanitizePlainText(parsed.data.status);

  if (!cleanStatus) {
    return {
      success: false,
      error: 'Post content became empty after stripping disallowed code or HTML.',
    };
  }

  try {
    const response = await fetch(`${instanceUrl}/api/v1/statuses`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify({
        status: cleanStatus,
        visibility: parsed.data.visibility,
        spoiler_text: parsed.data.spoilerText,
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      return {
        success: false,
        error: `Mastodon API error (${response.status}): ${errorBody}`,
      };
    }

    const data = (await response.json()) as {
      id: string;
      url?: string;
      created_at: string;
    };

    return {
      success: true,
      postId: data.id,
      url: data.url,
      publishedAt: data.created_at,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unexpected network error.',
    };
  }
}

/**
 * Vercel AI SDK Tool wrapper allowing future multi-agent graphs to invoke
 * Mastodon publishing through a strictly typed interface.
 */
export const mastodonAgentTool = tool({
  description:
    'Publishes a plain-text social media post to Mastodon. Never include HTML or programming code.',
  inputSchema: MastodonPostInputSchema,
  execute: async (params) => {
    return await publishPostToMastodon(params);
  },
});
