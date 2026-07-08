# EchoRAG Frontend

This is the Next.js frontend for **EchoRAG**, a voice and text-enabled RAG (Retrieval-Augmented Generation) Bot.

## Technology Stack

- **Next.js 15 (App Router)**: Modern React meta-framework.
- **TypeScript**: Typed JavaScript development.
- **Tailwind CSS**: Utility-first CSS styling for modern, premium glassmorphism visuals.
- **Lucide React**: Clean, modern UI icon pack.
- **Web Audio API**: Browser-native `MediaRecorder` API for recording audio.

## Getting Started

1. **Navigate to the frontend folder**:
   ```bash
   cd frontend
   ```

2. **Install node dependencies**:
   ```bash
   npm install
   ```

3. **Configure Environment Variables**:
   Create a `.env.local` file in the `frontend/` directory (or copy the existing template):
   ```env
   NEXT_PUBLIC_API_URL=http://localhost:8000
   ```

4. **Start the Next.js Dev Server**:
   ```bash
   npm run dev
   ```

The application will be running at `http://localhost:3000`. Open this address in your browser to start chatting with your documents using text or voice!
