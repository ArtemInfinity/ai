import { pgTable, serial, text, timestamp, integer } from 'drizzle-orm/pg-core';

// 1. Существующая таблица пользователей
export const usersTable = pgTable('users', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. Таблица чат-сессий (Группирует сообщения)
export const chatsTable = pgTable('chats', {
  id: serial('id').primaryKey(),
  title: text('title').default('New Chat Session').notNull(),
  userId: integer('user_id').references(() => usersTable.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. Таблица сообщений (Хранит историю переписки)
export const messagesTable = pgTable('messages', {
  id: serial('id').primaryKey(),
  chatId: integer('chat_id').references(() => chatsTable.id, { onDelete: 'cascade' }).notNull(),
  role: text('role').$type<'system' | 'user' | 'assistant' | 'data'>().notNull(),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
