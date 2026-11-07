import { NextResponse } from 'next/server';
import { db } from '@/db';
import { usersTable } from '@/db/schema';

export async function GET() {
  try {
    // 1. Insert a test user into the local database
    const newUser = await db.insert(usersTable).values({
      name: `Agent Test ${Date.now()}`,
    }).returning();

    // 2. Fetch all users to verify read/write works
    const allUsers = await db.select().from(usersTable);

    return NextResponse.json({ success: true, created: newUser, all: allUsers });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
