'use client';

import { useState, useEffect, useCallback } from 'react';
import { DocumentSidebar } from '@/components/DocumentSidebar';
import { ChatInterface } from '@/components/ChatInterface';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';

export default function Home() {
  const [documents, setDocuments] = useState<string[]>([]);
  const [isListLoading, setIsListLoading] = useState(false);

  const fetchDocuments = useCallback(async () => {
    setIsListLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/documents`);
      if (response.ok) {
        const data = await response.json();
        setDocuments(data.documents || []);
      } else {
        console.warn('Failed to fetch documents');
      }
    } catch (error) {
      console.warn('Error fetching documents:', error);
    } finally {
      setIsListLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  return (
    <main className="flex flex-col md:flex-row h-screen w-screen overflow-hidden bg-slate-950 text-slate-100 font-sans antialiased">
      {/* Background radial glow */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(99,102,241,0.08),rgba(0,0,0,0))] pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_70%,rgba(168,85,247,0.08),rgba(0,0,0,0))] pointer-events-none" />
      
      {/* Document Manager Sidebar */}
      <DocumentSidebar
        documents={documents}
        isListLoading={isListLoading}
        onUploadSuccess={fetchDocuments}
        onDeleteSuccess={fetchDocuments}
        apiBaseUrl={API_BASE_URL}
      />

      {/* Main Chat Area */}
      <ChatInterface apiBaseUrl={API_BASE_URL} onUploadSuccess={fetchDocuments} />
    </main>
  );
}
