import React, { useState } from 'react';
import { FileText, Trash2, Loader2, Upload, FileUp, ShieldAlert } from 'lucide-react';

interface DocumentSidebarProps {
  documents: string[];
  isListLoading: boolean;
  onUploadSuccess: () => void;
  onDeleteSuccess: () => void;
  apiBaseUrl: string;
}

export const DocumentSidebar: React.FC<DocumentSidebarProps> = ({
  documents,
  isListLoading,
  onUploadSuccess,
  onDeleteSuccess,
  apiBaseUrl,
}) => {
  const [isUploading, setIsUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const uploadFile = async (file: File) => {
    setIsUploading(true);
    setErrorMessage(null);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await fetch(`${apiBaseUrl}/api/upload`, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || 'Failed to upload document.');
      }

      onUploadSuccess();
    } catch (error: any) {
      console.warn('Upload error:', error);
      setErrorMessage(error.message || 'Error uploading file.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      uploadFile(file);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      uploadFile(file);
    }
  };

  const handleDelete = async (filename: string) => {
    try {
      const response = await fetch(`${apiBaseUrl}/api/documents/${encodeURIComponent(filename)}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        throw new Error('Failed to delete document');
      }

      onDeleteSuccess();
    } catch (error: any) {
      console.warn('Delete error:', error);
      alert(error.message || 'Error deleting file.');
    }
  };

  return (
    <aside className="w-full md:w-80 bg-slate-900/60 border-b md:border-b-0 md:border-r border-white/10 p-6 flex flex-col gap-6 backdrop-blur-xl shrink-0">
      <div className="flex items-center gap-3">
        <div className="p-2.5 bg-violet-600/30 border border-violet-500/30 rounded-xl text-violet-400">
          <FileUp size={20} />
        </div>
        <div>
          <h2 className="font-semibold text-lg text-white">Document Manager</h2>
          <p className="text-xs text-slate-400">Index PDF/TXT files for RAG</p>
        </div>
      </div>

      {/* Upload Drop Zone */}
      <div
        onDragEnter={handleDrag}
        onDragOver={handleDrag}
        onDragLeave={handleDrag}
        onDrop={handleDrop}
        className={`relative border-2 border-dashed rounded-2xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition-all duration-300 ${
          dragActive
            ? 'border-violet-500 bg-violet-950/20 scale-[0.98]'
            : 'border-white/10 hover:border-white/20 bg-white/5'
        }`}
      >
        <input
          type="file"
          id="file-upload"
          className="hidden"
          accept=".pdf,.txt,.md"
          onChange={handleFileChange}
          disabled={isUploading}
        />
        <label
          htmlFor="file-upload"
          className="flex flex-col items-center justify-center cursor-pointer w-full h-full"
        >
          {isUploading ? (
            <div className="flex flex-col items-center gap-2">
              <Loader2 className="animate-spin text-violet-400" size={32} />
              <span className="text-sm font-medium text-slate-300">Processing document...</span>
              <span className="text-xs text-slate-500">Generating embeddings</span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <div className="p-3 bg-white/5 border border-white/10 rounded-full text-slate-400 hover:text-white transition-colors">
                <Upload size={24} />
              </div>
              <span className="text-sm font-medium text-slate-200">
                Drag & drop or <span className="text-violet-400 underline">browse</span>
              </span>
              <span className="text-xs text-slate-500">Supports PDF, TXT, MD up to 10MB</span>
            </div>
          )}
        </label>
      </div>

      {/* Error Message */}
      {errorMessage && (
        <div className="flex items-center gap-2 p-3 bg-red-950/20 border border-red-500/30 rounded-xl text-red-300 text-xs">
          <ShieldAlert size={16} className="shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Ingested Documents List */}
      <div className="flex-1 flex flex-col gap-3 min-h-[200px]">
        <div className="flex justify-between items-center px-1">
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Active Documents ({documents.length})
          </span>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 pr-1 max-h-[350px] md:max-h-none scrollbar-thin scrollbar-thumb-white/10">
          {isListLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="animate-spin text-slate-600" size={24} />
            </div>
          ) : documents.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 px-4 border border-dashed border-white/5 rounded-2xl bg-white/2">
              <FileText className="text-slate-600 mb-2" size={28} />
              <span className="text-xs text-slate-500 text-center">No documents uploaded. Bot will reply from global memory.</span>
            </div>
          ) : (
            documents.map((doc) => (
              <div
                key={doc}
                className="group flex items-center justify-between gap-3 p-3 bg-white/5 border border-white/5 rounded-xl hover:border-white/10 hover:bg-white/8 transition-all duration-200"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className="text-violet-400 shrink-0" size={16} />
                  <span className="text-xs font-medium text-slate-300 truncate" title={doc}>
                    {doc}
                  </span>
                </div>
                <button
                  onClick={() => handleDelete(doc)}
                  className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-white/5 rounded-lg transition-all"
                  title="Delete document"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </aside>
  );
};
