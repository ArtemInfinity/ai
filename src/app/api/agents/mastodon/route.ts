import { NextResponse } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { messagesTable } from '@/db/schema';
import { publishPostToMastodon } from '@/agents/publishers/post_mastodon';

/**
 * Validates the incoming request payload from the chat interface.
 * Supports integer serial message IDs from PostgreSQL and direct text fallback.
 */
const RequestBodySchema = z.object({
  messageId: z.number().int().positive().optional(),
  content: z.string().min(1).optional(),
  visibility: z.enum(['public', 'unlisted', 'private', 'direct']).default('private'),
});

/**
 * Formats an ISO timestamp into a clean, human-readable string
 * stored in PostgreSQL and rendered beneath published chat messages.
 */
function formatReadableTimestamp(isoDate?: string): string {
  const date = isoDate ? new Date(isoDate) : new Date();
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

/**
 * POST /api/agents/mastodon
 * Human-in-the-Loop endpoint triggered when the user clicks "post on Mastodon".
 */
export async function POST(request: Request) {
  try {
    const json = await request.json();
    const parsedBody = RequestBodySchema.safeParse(json);

    if (!parsedBody.success) {
      return NextResponse.json(
        { error: 'Invalid request payload', details: parsedBody.error.flatten() },
        { status: 400 }
      );
    }

    const { messageId, content, visibility } = parsedBody.data;
    let textToPublish = content;

    // Fetch authoritative text from PostgreSQL if a persisted messageId is provided
    if (messageId) {
      const [existingMessage] = await db
        .select()
        .from(messagesTable)
        .where(eq(messagesTable.id, messageId))
        .limit(1);

      if (!existingMessage) {
        return NextResponse.json({ error: 'Message not found.' }, { status: 404 });
      }

      if (existingMessage.role !== 'assistant') {
        return NextResponse.json(
          { error: 'Only assistant messages can be published.' },
          { status: 400 }
        );
      }

      textToPublish = existingMessage.content;
    }

    if (!textToPublish) {
      return NextResponse.json(
        { error: 'No post content provided or found for messageId.' },
        { status: 400 }
      );
    }

    const publishResult = await publishPostToMastodon({
      status: textToPublish,
      visibility,
    });

    if (!publishResult.success) {
      return NextResponse.json(
        { error: publishResult.error || 'Failed to publish to Mastodon.' },
        { status: 502 }
      );
    }

    const readablePostedAt = formatReadableTimestamp(publishResult.publishedAt);

    // Update the human-readable publication date in PostgreSQL
    if (messageId) {
      await db
        .update(messagesTable)
        .set({ postedAt: readablePostedAt })
        .where(eq(messagesTable.id, messageId));
    }

    return NextResponse.json({
      success: true,
      postId: publishResult.postId,
      url: publishResult.url,
      postedAt: readablePostedAt,
    });
  } catch (error) {
    console.error('[POST /api/agents/mastodon] Error:', error);
    return NextResponse.json(
      { error: 'Internal server error while publishing post.' },
      { status: 500 }
    );
  }
}
