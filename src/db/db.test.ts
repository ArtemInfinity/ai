import { expect, test, beforeAll, afterAll } from 'vitest';
import { db } from './index';
import { usersTable } from './schema';
import { eq } from 'drizzle-orm';

test('Should insert and fetch a user from ai_db', async () => {
  const testName = 'Test Agent ' + Date.now();

  // 1. Тестируем запись в PostgreSQL через Drizzle
  const inserted = await db.insert(usersTable).values({
    name: testName,
  }).returning();

  expect(inserted[0].name).toBe(testName);

  // 2. Тестируем чтение из базы
  const result = await db.select().from(usersTable).where(eq(usersTable.id, inserted[0].id));
  expect(result.length).toBe(1);
  expect(result[0].name).toBe(testName);
});
