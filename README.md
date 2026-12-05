
# ZL AI

**ZL AI** is an AI-powered assistant platform designed to help users with chatting, coding, website building, graphic design, video editing, writing, Telegram guidance, task planning, and file assistance.

## Features

- AI Chat
- Coding Assistant
- Website Builder
- Graphic Design Assistant
- Video Editing Assistant
- Writing Assistant
- Telegram Assistant
- Task Planner
- File Helper

## Requirements

- Node.js
- Bun
- Gemini API key

## Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/zedabur1/zl-ai.git
   cd zl-ai
   ```

2. Install dependencies:

   ```bash
   bun install
   ```

3. Create a `.env.local` file in the project root and add:

   ```env
   GEMINI_API_KEY=your_api_key_here
   ```

   Keep your API key private. Never commit it to GitHub.

4. Start the development server:

   ```bash
   bun run dev
   ```

## Build

```bash
bun run build
```

## Important

- Keep your API key private.
- Do not upload `.env.local` to GitHub.
- AI responses depend on the configured Gemini API and its usage limits.

## Repository

https://github.com/zedabur1/zl-ai
