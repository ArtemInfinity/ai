sudo systemctl start postgresql && sudo systemctl start ollama.service

npm run test:run && npx tsc --noEmit

git add -A && \
git commit -m "feat(agents): add Mastodon publisher agent, migrate chat to /chat and /api/chat_llm, and update schema to posted_at" && \
git push origin main
