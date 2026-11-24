import { pgTable, serial, text, timestamp, integer } from 'drizzle-orm/pg-core';

// 1. Users table
export const usersTable = pgTable('users', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. Chat sessions table (groups messages per conversation)
export const chatsTable = pgTable('chats', {
  id: serial('id').primaryKey(),
  title: text('title').default('New Chat Session').notNull(),
  userId: integer('user_id').references(() => usersTable.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. Messages table (stores conversation history and social publishing status)
export const messagesTable = pgTable('messages', {
  id: serial('id').primaryKey(),
  chatId: integer('chat_id').references(() => chatsTable.id, { onDelete: 'cascade' }).notNull(),
  role: text('role').$type<'system' | 'user' | 'assistant' | 'data'>().notNull(),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  postedAt: text('posted_at'),
});
