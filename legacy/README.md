# SI — Super Intelligent

A polished, multilingual AI chat assistant powered by DeepSeek.

## Features
- Streaming replies with Markdown, tables and syntax-highlighted code (with copy buttons)
- **Fast** (`deepseek-chat`) and **Deep Think** (`deepseek-reasoner`) modes, with a viewable thought process
- Chat history with search, grouped by date (stored in the browser)
- 10 interface languages with RTL support; SI answers in whatever language you write in
- Dark and light themes, mobile layout, voice input, keyboard shortcuts, accessibility
- Stop and regenerate buttons, plus per-IP rate limiting on the server
- Zero dependencies: just Node.js 18+

## Run locally
1. Get an API key: https://platform.deepseek.com/api_keys
2. Copy `.env.example` to `.env` and paste the key into `DEEPSEEK_API_KEY=`
3. `npm start` → open http://localhost:3000

## Deploy worldwide
Any Node host works (Render, Railway, Fly.io, a VPS). Set `DEEPSEEK_API_KEY` as an environment variable and use `npm start` as the start command. The key stays on the server and is never sent to users.

Shortcuts: `Enter` send · `Shift+Enter` new line · `Ctrl+Shift+O` new chat · `Esc` stop
