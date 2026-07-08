import os
import pickle
import numpy as np
from pypdf import PdfReader
from sentence_transformers import SentenceTransformer
from app.config import settings
import logging

logger = logging.getLogger(__name__)

# Initialize model lazily
_model = None

def get_embedding_model():
    global _model
    if _model is None:
        logger.info("Loading SentenceTransformer model 'all-MiniLM-L6-v2'...")
        # Force cache folder inside our backend directory to avoid writing to user profile
        cache_folder = os.path.join(settings.data_dir, "models")
        os.makedirs(cache_folder, exist_ok=True)
        _model = SentenceTransformer('all-MiniLM-L6-v2', cache_folder=cache_folder)
        logger.info("Model loaded successfully.")
    return _model

class SimpleVectorStore:
    def __init__(self, filepath=None):
        if filepath is None:
            filepath = os.path.join(settings.data_dir, "vector_store.pkl")
        self.filepath = filepath
        self.data = self._load()

    def _load(self):
        if os.path.exists(self.filepath):
            try:
                with open(self.filepath, "rb") as f:
                    return pickle.load(f)
            except Exception as e:
                logger.error(f"Error loading vector store: {e}")
        return {"documents": {}}

    def _save(self):
        try:
            with open(self.filepath, "wb") as f:
                pickle.dump(self.data, f)
        except Exception as e:
            logger.error(f"Error saving vector store: {e}")

    def add_document(self, doc_name: str, chunks: list[str], embeddings: np.ndarray):
        self.data["documents"][doc_name] = {
            "chunks": chunks,
            "embeddings": embeddings
        }
        self._save()

    def delete_document(self, doc_name: str):
        if doc_name in self.data["documents"]:
            del self.data["documents"][doc_name]
            self._save()
            return True
        return False

    def list_documents(self):
        return list(self.data["documents"].keys())

    def search(self, query_vector: np.ndarray, top_k: int = 4):
        results = []
        
        # Normalize query vector
        query_norm = np.linalg.norm(query_vector)
        if query_norm == 0:
            return []
        query_vector = query_vector / query_norm

        for doc_name, doc_data in self.data["documents"].items():
            chunks = doc_data["chunks"]
            embeddings = doc_data["embeddings"] # (num_chunks, dim)
            
            if len(chunks) == 0:
                continue

            # Normalize document embeddings
            norms = np.linalg.norm(embeddings, axis=1, keepdims=True)
            # Avoid division by zero
            norms[norms == 0] = 1.0
            norm_embeddings = embeddings / norms

            # Cosine similarity
            similarities = np.dot(norm_embeddings, query_vector) # (num_chunks,)

            for idx, score in enumerate(similarities):
                results.append({
                    "doc_name": doc_name,
                    "text": chunks[idx],
                    "score": float(score)
                })

        # Sort by similarity score descending
        results.sort(key=lambda x: x["score"], reverse=True)
        return results[:top_k]

# Custom recursive character text splitter
def split_text(text: str, chunk_size: int = 600, chunk_overlap: int = 100) -> list[str]:
    chunks = []
    start = 0
    while start < len(text):
        end = min(start + chunk_size, len(text))
        
        # Try to break on a sentence or paragraph boundary in the overlap/boundary region
        if end < len(text):
            # Look for last newline or period in the last 100 characters of this chunk
            lookback_range = text[max(start, end - chunk_overlap):end]
            best_break = -1
            for separator in ["\n\n", "\n", ". "]:
                pos = lookback_range.rfind(separator)
                if pos != -1:
                    best_break = max(start, end - chunk_overlap) + pos + len(separator)
                    break
            if best_break != -1:
                end = best_break
                
        chunks.append(text[start:end].strip())
        # Advancing start
        next_start = end - chunk_overlap
        if next_start <= start:
            # Prevent infinite loops in case overlap is configured incorrectly or too small
            start = end
        else:
            start = next_start
            
    # Filter empty chunks
    return [c for c in chunks if c.strip()]

def extract_text_from_pdf(filepath: str) -> str:
    reader = PdfReader(filepath)
    text = ""
    for page in reader.pages:
        extracted = page.extract_text()
        if extracted:
            text += extracted + "\n"
    return text

def ingest_document(filepath: str, doc_name: str):
    ext = os.path.splitext(filepath)[1].lower()
    if ext == ".pdf":
        text = extract_text_from_pdf(filepath)
    elif ext in [".txt", ".md"]:
        with open(filepath, "r", encoding="utf-8", errors="ignore") as f:
            text = f.read()
    else:
        raise ValueError("Unsupported file format. Only PDF and TXT are supported.")

    if not text.strip():
        raise ValueError("Document appears to be empty or contains no extractable text.")

    chunks = split_text(text)
    if not chunks:
        raise ValueError("Document was too short or split into 0 chunks.")

    model = get_embedding_model()
    # sentence-transformers encode returns numpy array
    embeddings = model.encode(chunks, convert_to_numpy=True)

    store = SimpleVectorStore()
    store.add_document(doc_name, chunks, embeddings)
    return len(chunks)
