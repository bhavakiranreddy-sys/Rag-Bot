import os
from groq import AsyncGroq
import edge_tts
from app.config import settings
import logging

logger = logging.getLogger(__name__)

def get_async_groq_client():
    if not settings.groq_api_key or settings.groq_api_key == "your_groq_api_key_here":
        raise ValueError("GROQ_API_KEY environment variable is not configured. Please set a valid key in backend/.env")
    return AsyncGroq(api_key=settings.groq_api_key)

async def transcribe_audio_async(audio_bytes: bytes, filename: str, content_type: str = None) -> str:
    """
    Transcribes audio bytes using Groq's Whisper API (whisper-large-v3) asynchronously.
    """
    try:
        client = get_async_groq_client()
        if not content_type:
            content_type = "audio/webm"
        transcription = await client.audio.transcriptions.create(
            file=(filename, audio_bytes, content_type),
            model="whisper-large-v3",
            response_format="json"
        )
        return transcription.text
    except Exception as e:
        logger.error(f"Error during Whisper transcription: {e}")
        raise

async def text_to_speech(text: str, output_filepath: str, voice: str = "en-US-AvaNeural"):
    """
    Generates an MP3 file from text using edge-tts.
    """
    try:
        communicate = edge_tts.Communicate(text, voice)
        await communicate.save(output_filepath)
    except Exception as e:
        logger.error(f"Error during TTS synthesis: {e}")
        raise
