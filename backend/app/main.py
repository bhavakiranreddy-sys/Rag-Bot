import os
import base64
import logging
from fastapi import FastAPI, UploadFile, File, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from groq import AsyncGroq

from app.config import settings
from app.rag_engine import (
    ingest_document,
    SimpleVectorStore,
    get_embedding_model
)
from app.voice_service import transcribe_audio_async, text_to_speech

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="EchoRAG Backend API")

# Enable CORS for frontend requests
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class QueryRequest(BaseModel):
    query: str

@app.get("/api/health")
async def health_check():
    return {"status": "ok", "groq_configured": settings.groq_api_key != "your_groq_api_key_here"}

@app.post("/api/upload")
async def upload_document(file: UploadFile = File(...)):
    """
    Accepts PDF or TXT files, chunks and embeds them, and saves to the vector store.
    """
    filename = file.filename
    ext = os.path.splitext(filename)[1].lower()
    if ext not in [".pdf", ".txt", ".md"]:
        raise HTTPException(status_code=400, detail="Unsupported file format. Only PDF, TXT, and MD are supported.")

    upload_path = os.path.join(settings.data_dir, "uploads", filename)
    
    # Save the file locally
    try:
        with open(upload_path, "wb") as f:
            content = await file.read()
            f.write(content)
    except Exception as e:
        logger.error(f"Failed to write file {filename}: {e}")
        raise HTTPException(status_code=500, detail="Failed to save uploaded file.")

    # Process and index the document
    try:
        num_chunks = ingest_document(upload_path, filename)
        return {
            "message": f"Successfully ingested '{filename}'",
            "filename": filename,
            "chunks": num_chunks
        }
    except Exception as e:
        logger.error(f"Failed to ingest document {filename}: {e}")
        # Clean up saved file if ingestion failed
        if os.path.exists(upload_path):
            os.remove(upload_path)
        raise HTTPException(status_code=500, detail=f"Ingestion failed: {str(e)}")

@app.get("/api/documents")
async def list_documents():
    """
    Lists all active/processed documents.
    """
    store = SimpleVectorStore()
    return {"documents": store.list_documents()}

@app.delete("/api/documents/{filename}")
async def delete_document(filename: str):
    """
    Deletes an active document and its embeddings from the vector store.
    """
    store = SimpleVectorStore()
    deleted = store.delete_document(filename)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Document '{filename}' not found.")
    
    # Also clean up the uploaded file if it exists
    upload_path = os.path.join(settings.data_dir, "uploads", filename)
    if os.path.exists(upload_path):
        try:
            os.remove(upload_path)
        except Exception as e:
            logger.error(f"Failed to delete local file {upload_path}: {e}")
            
    return {"message": f"Successfully deleted document '{filename}'"}

@app.post("/api/query/text")
async def query_text(payload: QueryRequest):
    """
    Queries the RAG bot with text, returning a stream of the generated LLM response.
    """
    query = payload.query
    if not query.strip():
        raise HTTPException(status_code=400, detail="Query cannot be empty.")

    store = SimpleVectorStore()
    documents = store.list_documents()
    
    context = ""
    if documents:
        try:
            model = get_embedding_model()
            query_vector = model.encode(query, convert_to_numpy=True)
            results = store.search(query_vector, top_k=4)
            if results:
                context = "\n\n".join([f"Source: {r['doc_name']}\nContent: {r['text']}" for r in results])
        except Exception as e:
            logger.error(f"Vector search failed: {e}")
            # Continue without context if vector search fails
    
    # Formulate system instruction
    if context:
        system_prompt = (
            "You are EchoRAG, a helpful AI assistant. Answer the user's question using the retrieved "
            "document context below. Cite the source document name when possible. If you don't know the "
            "answer, or if it isn't in the context, say that you don't know but try to help as best as you can.\n\n"
            f"Context:\n{context}"
        )
    else:
        system_prompt = (
            "You are EchoRAG, a helpful AI assistant. No documents have been uploaded yet. "
            "Inform the user about this, and answer their query generally."
        )

    # Check if Groq API key is set
    demo_mode = not settings.groq_api_key or settings.groq_api_key == "your_groq_api_key_here"
    
    if demo_mode:
        async def response_streamer():
            import asyncio
            demo_intro = "⚠️ **[Demo Mode - GROQ_API_KEY not configured]**\n\n"
            for char in demo_intro:
                yield char
                await asyncio.sleep(0.01)
                
            if context:
                response = f"I found the following matching information in your documents:\n\n{context}\n\n*To enable real AI answering, please set your `GROQ_API_KEY` in `backend/.env`.*"
            else:
                response = "Welcome to EchoRAG! I'm running in demo mode. Please upload a PDF, TXT, or MD document in the sidebar to search it, or configure a valid `GROQ_API_KEY` in the `backend/.env` file to chat with full LLM features."
                
            for word in response.split(" "):
                yield word + " "
                await asyncio.sleep(0.04)
                
        return StreamingResponse(response_streamer(), media_type="text/plain")
        
    groq_client = AsyncGroq(api_key=settings.groq_api_key)

    async def response_streamer():
        try:
            chat_completion = await groq_client.chat.completions.create(
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": query}
                ],
                model="llama-3.1-8b-instant",
                stream=True,
                temperature=0.7
            )
            async for chunk in chat_completion:
                content = chunk.choices[0].delta.content
                if content:
                    yield content
        except Exception as e:
            logger.error(f"Error in Groq chat completion stream: {e}")
            yield f"\n[Error streaming response: {str(e)}]"

    return StreamingResponse(response_streamer(), media_type="text/plain")

@app.post("/api/query/voice")
async def query_voice(file: UploadFile = File(...)):
    """
    Accepts an audio recording, transcribes it, runs the RAG query,
    synthesizes a voice response, and returns both the text and audio.
    """
    audio_bytes = await file.read()
    
    # Check if Groq API key is set
    demo_mode = not settings.groq_api_key or settings.groq_api_key == "your_groq_api_key_here"
    
    if demo_mode:
        transcript = "[Demo Mode] User spoke a question (simulated)"
        
        # Retrieve context if any document is ingested
        store = SimpleVectorStore()
        documents = store.list_documents()
        context = ""
        if documents:
            try:
                model = get_embedding_model()
                query_vector = model.encode("Demo Mode", convert_to_numpy=True)
                results = store.search(query_vector, top_k=4)
                if results:
                    context = "\n".join([r['text'] for r in results[:2]])
            except Exception as e:
                logger.error(f"Demo search failed: {e}")
                
        if context:
            answer = f"I am running in demo mode. Here is matching text from your documents: {context[:150]}..."
        else:
            answer = "Welcome to Echo RAG. I am running in demo mode. Please upload a PDF or TXT document, or add your Groq API key to your backend configuration."
            
        # Synthesize audio using edge-tts (which works offline/without key)
        temp_audio_filename = f"temp_voice_{os.urandom(4).hex()}.mp3"
        temp_audio_path = os.path.join(settings.data_dir, temp_audio_filename)
        audio_uri = None
        try:
            await text_to_speech(answer, temp_audio_path)
            with open(temp_audio_path, "rb") as audio_file:
                audio_data = audio_file.read()
            audio_base64 = base64.b64encode(audio_data).decode("utf-8")
            audio_uri = f"data:audio/mp3;base64,{audio_base64}"
        except Exception as e:
            logger.error(f"Demo TTS failed: {e}")
        finally:
            if os.path.exists(temp_audio_path):
                try:
                    os.remove(temp_audio_path)
                except Exception:
                    pass
                    
        return {
            "transcript": transcript,
            "answer": answer,
            "audio": audio_uri
        }

    # 1. Transcribe the audio via Groq Whisper
    try:
        # Determine format/extension and content type
        filename = file.filename or "recording.webm"
        content_type = file.content_type or "audio/webm"
        transcript = await transcribe_audio_async(audio_bytes, filename, content_type)
    except Exception as e:
        logger.error(f"STT failed: {e}")
        raise HTTPException(status_code=500, detail=f"Speech transcription failed: {str(e)}")

    if not transcript.strip():
        return {
            "transcript": "",
            "answer": "I couldn't catch that. Could you please try speaking again?",
            "audio": None
        }

    # 2. Retrieve relevant context from vector store
    store = SimpleVectorStore()
    documents = store.list_documents()
    
    context = ""
    if documents:
        try:
            model = get_embedding_model()
            query_vector = model.encode(transcript, convert_to_numpy=True)
            results = store.search(query_vector, top_k=4)
            if results:
                context = "\n\n".join([f"Source: {r['doc_name']}\nContent: {r['text']}" for r in results])
        except Exception as e:
            logger.error(f"Vector search failed in voice query: {e}")

    # 3. Call Groq LLM (non-streaming for voice so we can synthesize TTS on full answer)
    groq_client = AsyncGroq(api_key=settings.groq_api_key)
    
    if context:
        system_prompt = (
            "You are EchoRAG, a friendly conversational voice assistant. Answer the user's question "
            "concisely based on the document context below. Since your response will be read aloud to "
            "the user, keep it natural, brief (2-3 sentences), and avoid reading complex lists or markdown formatting.\n\n"
            f"Context:\n{context}"
        )
    else:
        system_prompt = (
            "You are EchoRAG, a friendly conversational voice assistant. No documents have been uploaded yet. "
            "Politely inform the user and answer their question generally in 2-3 sentences."
        )

    try:
        completion = await groq_client.chat.completions.create(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": transcript}
            ],
            model="llama-3.1-8b-instant",
            temperature=0.5
        )
        answer = completion.choices[0].message.content
    except Exception as e:
        logger.error(f"Groq LLM failed: {e}")
        raise HTTPException(status_code=500, detail=f"LLM processing failed: {str(e)}")

    # 4. Generate audio response via edge-tts
    temp_audio_filename = f"temp_voice_{os.urandom(4).hex()}.mp3"
    temp_audio_path = os.path.join(settings.data_dir, temp_audio_filename)
    
    audio_uri = None
    try:
        await text_to_speech(answer, temp_audio_path)
        with open(temp_audio_path, "rb") as audio_file:
            audio_data = audio_file.read()
        audio_base64 = base64.b64encode(audio_data).decode("utf-8")
        audio_uri = f"data:audio/mp3;base64,{audio_base64}"
    except Exception as e:
        logger.error(f"TTS generation failed: {e}")
    finally:
        # Clean up temporary mp3 file
        if os.path.exists(temp_audio_path):
            try:
                os.remove(temp_audio_path)
            except Exception:
                pass

    return {
        "transcript": transcript,
        "answer": answer,
        "audio": audio_uri
    }

class TTSRequest(BaseModel):
    text: str

@app.post("/api/tts")
async def generate_tts(payload: TTSRequest):
    """
    Generates speech from text using edge-tts and returns a base64 encoded audio URI.
    """
    temp_audio_filename = f"temp_voice_{os.urandom(4).hex()}.mp3"
    temp_audio_path = os.path.join(settings.data_dir, temp_audio_filename)
    
    try:
        await text_to_speech(payload.text, temp_audio_path)
        with open(temp_audio_path, "rb") as audio_file:
            audio_data = audio_file.read()
        audio_base64 = base64.b64encode(audio_data).decode("utf-8")
        audio_uri = f"data:audio/mp3;base64,{audio_base64}"
        return {"audio": audio_uri}
    except Exception as e:
        logger.error(f"TTS generation failed in endpoint: {e}")
        raise HTTPException(status_code=500, detail=f"TTS synthesis failed: {str(e)}")
    finally:
        if os.path.exists(temp_audio_path):
            try:
                os.remove(temp_audio_path)
            except Exception:
                pass
