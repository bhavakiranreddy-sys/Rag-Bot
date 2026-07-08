# EchoRAG Backend

This is the FastAPI backend for **EchoRAG**, a voice and text-enabled RAG (Retrieval-Augmented Generation) Bot.

## Technology Stack

- **FastAPI**: Lightweight, asynchronous web framework.
- **Groq API**: High-speed inference using `llama3-8b-8192` for chat and `whisper-large-v3` for speech-to-text transcription.
- **SentenceTransformers**: Local text embeddings using `all-MiniLM-L6-v2`.
- **NumPy**: Lightweight, custom vector database and cosine similarity calculation.
- **edge-tts**: High-quality, natural-sounding, free text-to-speech engine.

## Prerequisites

- Python 3.8 to 3.11 (Python 3.12+ can also work but ensure dependencies match).
- A valid **Groq API Key**. Get one from [Groq Console](https://console.groq.com/).

## Getting Started

1. **Navigate to the backend folder**:
   ```bash
   cd backend
   ```

2. **Create and activate a virtual environment**:
   - Windows:
     ```bash
     python -m venv .venv
     .venv\Scripts\activate
     ```
   - macOS/Linux:
     ```bash
     python3 -m venv .venv
     source .venv/bin/activate
     ```

3. **Install dependencies**:
   ```bash
   pip install -r requirements.txt
   ```

4. **Configure Environment Variables**:
   Create a `.env` file in the `backend/` directory (or copy the existing template):
   ```env
   GROQ_API_KEY=your_groq_api_key_here
   PORT=8000
   ```

5. **Run the FastAPI server**:
   ```bash
   .venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
   ```

The API will be available at `http://localhost:8000`. You can view the swagger documentation at `http://localhost:8000/docs`.
