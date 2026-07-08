import React, { useState, useRef, useEffect } from 'react';
import { Send, Mic, MicOff, Volume2, VolumeX, Sparkles, Loader2, RefreshCw, Paperclip } from 'lucide-react';
import { useAudioRecorder } from '../hooks/useAudioRecorder';
import { AudioVisualizer } from './AudioVisualizer';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isVoice?: boolean;
  audio?: string;
}

interface ChatInterfaceProps {
  apiBaseUrl: string;
  onUploadSuccess?: () => void;
}

// Simple custom markdown renderer to format bot responses nicely without heavy dependencies
const formatMessageContent = (content: string) => {
  if (!content) return null;
  
  const lines = content.split('\n');
  return lines.map((line, lineIdx) => {
    // Check for headers
    if (line.startsWith('### ')) {
      return <h4 key={lineIdx} className="font-bold text-sm text-slate-100 mt-2 mb-1">{line.slice(4)}</h4>;
    }
    if (line.startsWith('## ')) {
      return <h3 key={lineIdx} className="font-bold text-base text-violet-300 mt-3 mb-1.5">{line.slice(3)}</h3>;
    }
    if (line.startsWith('# ')) {
      return <h2 key={lineIdx} className="font-extrabold text-lg text-white mt-4 mb-2">{line.slice(2)}</h2>;
    }

    // Check for lists
    if (line.trim().startsWith('- ') || line.trim().startsWith('* ')) {
      const formattedText = parseInlineMarkdown(line.trim().slice(2));
      return (
        <ul key={lineIdx} className="list-disc pl-5 my-1 text-slate-300">
          <li>{formattedText}</li>
        </ul>
      );
    }
    
    // Numbered lists
    const numListMatch = line.trim().match(/^(\d+)\.\s(.*)/);
    if (numListMatch) {
      const formattedText = parseInlineMarkdown(numListMatch[2]);
      return (
        <ol key={lineIdx} className="list-decimal pl-5 my-1 text-slate-300">
          <li>{formattedText}</li>
        </ol>
      );
    }

    // Standard paragraph
    if (line.trim() === '') {
      return <div key={lineIdx} className="h-2" />;
    }
    
    return (
      <p key={lineIdx} className="text-slate-300 leading-relaxed my-1">
        {parseInlineMarkdown(line)}
      </p>
    );
  });
};

// Inline helper for bold and code tags
const parseInlineMarkdown = (text: string) => {
  // Simple regex parser for bold text (**bold**) and inline code (`code`)
  const parts = text.split(/(\*\*.*?\*\*|`.*?`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={idx} className="font-semibold text-white">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={idx} className="bg-slate-800 text-violet-300 px-1.5 py-0.5 rounded font-mono text-xs">{part.slice(1, -1)}</code>;
    }
    return part;
  });
};

export const ChatInterface: React.FC<ChatInterfaceProps> = ({ apiBaseUrl, onUploadSuccess }) => {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: 'Hi there! I am EchoRAG. You can upload documents in the sidebar and chat with them using either text or voice. Try typing a question, or click the mic to speak!',
    },
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [playingMessageId, setPlayingMessageId] = useState<string | null>(null);
  
  const { isRecording, startRecording, stopRecording } = useAudioRecorder();
  
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

  // Auto-scroll to bottom of chat
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading, isRecording, isAudioPlaying]);

  const stopActiveAudio = () => {
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    setIsAudioPlaying(false);
    setPlayingMessageId(null);
  };

  const playAudioUri = (audioUri: string, messageId: string) => {
    const audio = new Audio(audioUri);
    activeAudioRef.current = audio;
    setPlayingMessageId(messageId);
    setIsAudioPlaying(true);
    
    audio.onplay = () => {
      setIsAudioPlaying(true);
    };
    audio.onended = () => {
      setIsAudioPlaying(false);
      setPlayingMessageId(null);
    };
    audio.onerror = () => {
      setIsAudioPlaying(false);
      setPlayingMessageId(null);
    };
    audio.play().catch((err) => {
      console.warn('Playback blocked or failed:', err);
      setIsAudioPlaying(false);
      setPlayingMessageId(null);
    });
  };

  const handlePlayAudio = async (message: Message) => {
    stopActiveAudio();
    
    if (message.audio) {
      playAudioUri(message.audio, message.id);
      return;
    }
    
    try {
      setPlayingMessageId(message.id);
      const response = await fetch(`${apiBaseUrl}/api/tts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: message.content }),
      });
      
      if (!response.ok) {
        throw new Error('Failed to synthesize speech');
      }
      
      const data = await response.json();
      if (data.audio) {
        // Cache it in the message
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === message.id ? { ...msg, audio: data.audio } : msg
          )
        );
        playAudioUri(data.audio, message.id);
      }
    } catch (error) {
      console.warn('TTS error:', error);
      setPlayingMessageId(null);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setIsUploading(true);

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

        const filename = file.name;
        setMessages((prev) => [
          ...prev,
          {
            id: Math.random().toString(36).substr(2, 9),
            role: 'assistant',
            content: `📄 **Successfully uploaded and indexed "${filename}"**! You can now ask questions about this document.`,
          },
        ]);

        if (onUploadSuccess) {
          onUploadSuccess();
        }
      } catch (error: any) {
        console.warn('Chat upload error:', error);
        alert(error.message || 'Error uploading file.');
      } finally {
        setIsUploading(false);
        e.target.value = '';
      }
    }
  };

  const handleSendText = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputValue.trim() || isLoading) return;

    stopActiveAudio();
    const query = inputValue.trim();
    setInputValue('');
    setIsLoading(true);

    const userMsgId = Math.random().toString(36).substr(2, 9);
    const assistantMsgId = Math.random().toString(36).substr(2, 9);

    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: 'user', content: query },
    ]);

    try {
      const response = await fetch(`${apiBaseUrl}/api/query/text`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      });

      if (!response.ok) {
        let errorMessage = 'Failed to get response from server.';
        try {
          const errorData = await response.json();
          if (errorData && errorData.detail) {
            errorMessage = errorData.detail;
          }
        } catch (_) {}
        throw new Error(errorMessage);
      }

      if (!response.body) {
        throw new Error('No readable response body.');
      }

      setIsLoading(false);
      
      // Setup stream reader
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let done = false;

      // Add a placeholder message for the assistant
      setMessages((prev) => [
        ...prev,
        { id: assistantMsgId, role: 'assistant', content: '' },
      ]);

      while (!done) {
        const { value, done: readerDone } = await reader.read();
        done = readerDone;
        const chunk = decoder.decode(value, { stream: true });
        
        setMessages((prev) => {
          return prev.map((msg) => {
            if (msg.id === assistantMsgId) {
              return { ...msg, content: msg.content + chunk };
            }
            return msg;
          });
        });
      }

    } catch (error: any) {
      console.warn('Query error:', error);
      setMessages((prev) => [
        ...prev,
        {
          id: Math.random().toString(36).substr(2, 9),
          role: 'assistant',
          content: `Error generating response: ${error.message || 'Server error'}. Please verify the backend is running.`,
        },
      ]);
      setIsLoading(false);
    }
  };

  const handleVoiceToggle = async () => {
    stopActiveAudio();
    if (isRecording) {
      setIsLoading(true);
      try {
        const audioBlob = await stopRecording();
        
        // Determine correct file extension based on MIME type to support various browsers/devices (e.g. Safari uses mp4)
        let extension = 'webm';
        if (audioBlob.type) {
          if (audioBlob.type.includes('mp4')) {
            extension = 'mp4';
          } else if (audioBlob.type.includes('ogg')) {
            extension = 'ogg';
          } else if (audioBlob.type.includes('wav')) {
            extension = 'wav';
          } else if (audioBlob.type.includes('mpeg')) {
            extension = 'mp3';
          }
        }
        const filename = `speech.${extension}`;

        // Prepare FormData
        const formData = new FormData();
        formData.append('file', audioBlob, filename);

        const response = await fetch(`${apiBaseUrl}/api/query/voice`, {
          method: 'POST',
          body: formData,
        });

        if (!response.ok) {
          let errorMessage = 'Failed to process voice query.';
          try {
            const errorData = await response.json();
            if (errorData && errorData.detail) {
              errorMessage = errorData.detail;
            }
          } catch (_) {}
          throw new Error(errorMessage);
        }

        const data = await response.json();
        
        // Append user transcript and system response
        if (data.transcript) {
          const assistantMessageId = Math.random().toString(36).substr(2, 9);
          setMessages((prev) => [
            ...prev,
            { id: Math.random().toString(36).substr(2, 9), role: 'user', content: data.transcript, isVoice: true },
            { id: assistantMessageId, role: 'assistant', content: data.answer, isVoice: true, audio: data.audio },
          ]);

          // Auto-play the returned audio
          if (data.audio) {
            playAudioUri(data.audio, assistantMessageId);
          }
        } else {
          setMessages((prev) => [
            ...prev,
            { id: Math.random().toString(36).substr(2, 9), role: 'assistant', content: data.answer },
          ]);
        }

      } catch (error: any) {
        console.warn('Voice processing error:', error);
        alert(error.message || 'Error processing speech input.');
      } finally {
        setIsLoading(false);
      }
    } else {
      await startRecording();
    }
  };

  const clearChat = () => {
    stopActiveAudio();
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content: 'Hi there! Chat history has been cleared. How can I help you with your documents today?',
      },
    ]);
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-950/20 backdrop-blur-sm">
      {/* Top Header */}
      <div className="h-16 border-b border-white/10 px-6 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="text-violet-400 animate-pulse" size={18} />
          <h1 className="font-semibold text-white">EchoRAG Bot</h1>
        </div>
        
        <button
          onClick={clearChat}
          className="flex items-center gap-1.5 px-3 py-1.5 border border-white/10 rounded-xl text-xs text-slate-400 hover:text-white hover:bg-white/5 transition-all"
        >
          <RefreshCw size={12} />
          <span>Clear Chat</span>
        </button>
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-6 space-y-4 scrollbar-thin scrollbar-thumb-white/10">
        {messages.map((message) => (
          <div
            key={message.id}
            className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[80%] rounded-2xl p-4 transition-all duration-300 ${
                message.role === 'user'
                  ? 'bg-gradient-to-tr from-violet-600 to-indigo-600 text-white rounded-tr-none border border-violet-500/20 shadow-lg shadow-violet-500/5'
                  : 'bg-slate-900/80 border border-white/10 text-slate-200 rounded-tl-none backdrop-blur-md'
              }`}
            >
              {message.role === 'assistant' && (
                <div className="flex items-center justify-between gap-4 mb-2 pb-1 border-b border-white/5">
                  <span className="text-[10px] uppercase font-bold tracking-widest text-violet-400 flex items-center gap-1">
                    <Sparkles size={10} />
                    EchoRAG
                  </span>
                  <button
                    type="button"
                    onClick={() => playingMessageId === message.id ? stopActiveAudio() : handlePlayAudio(message)}
                    className="p-1 hover:bg-white/10 rounded transition-colors text-slate-400 hover:text-white flex items-center justify-center"
                    title={playingMessageId === message.id ? "Stop voice" : "Read aloud"}
                  >
                    {playingMessageId === message.id ? (
                      <VolumeX size={12} className="text-violet-400 animate-pulse" />
                    ) : (
                      <Volume2 size={12} />
                    )}
                  </button>
                </div>
              )}
              <div className="text-sm">
                {message.role === 'user' 
                  ? <p className="leading-relaxed">{message.content}</p>
                  : formatMessageContent(message.content)}
              </div>
            </div>
          </div>
        ))}

        {/* Loading / Typing indicator */}
        {isLoading && (
          <div className="flex justify-start">
            <div className="bg-slate-900/80 border border-white/10 rounded-2xl rounded-tl-none p-4 flex items-center gap-3 backdrop-blur-md">
              <Loader2 className="animate-spin text-violet-400" size={16} />
              <span className="text-xs text-slate-400">Bot is thinking...</span>
            </div>
          </div>
        )}

        {/* Visualizers / State Indicators */}
        <div className="flex justify-center gap-4">
          {isRecording && (
            <div className="flex items-center gap-3 bg-red-950/30 border border-red-500/20 rounded-2xl px-4 py-2 text-red-300 text-xs animate-pulse">
              <div className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
              <span>Recording microphone...</span>
              <AudioVisualizer isActive={true} color="bg-red-500" count={8} />
            </div>
          )}
          {isAudioPlaying && (
            <div className="flex items-center gap-3 bg-violet-950/30 border border-violet-500/20 rounded-2xl px-4 py-2 text-violet-300 text-xs">
              <Volume2 size={14} className="animate-bounce" />
              <span>Synthesizing voice response...</span>
              <AudioVisualizer isActive={true} color="bg-violet-400" count={8} />
            </div>
          )}
        </div>

        <div ref={messagesEndRef} />
      </div>

      {/* Input Bar */}
      <div className="p-6 border-t border-white/10 bg-slate-950/40">
        <form onSubmit={handleSendText} className="flex gap-3 max-w-4xl mx-auto items-center">
          <div className="flex-1 relative flex items-center">
            <input
              type="file"
              id="chat-file-upload"
              className="hidden"
              accept=".pdf,.txt,.md"
              onChange={handleFileChange}
              disabled={isLoading || isRecording || isUploading}
            />
            <label
              htmlFor="chat-file-upload"
              className={`absolute left-3.5 p-1 text-slate-400 hover:text-white cursor-pointer transition-colors flex items-center justify-center ${
                isUploading || isLoading || isRecording ? 'pointer-events-none opacity-30' : ''
              }`}
              title="Upload document"
            >
              {isUploading ? (
                <Loader2 className="animate-spin text-violet-400" size={18} />
              ) : (
                <Paperclip size={18} />
              )}
            </label>
            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Ask a question about your documents..."
              disabled={isLoading || isRecording || isUploading}
              className="w-full bg-slate-900/80 border border-white/10 rounded-2xl py-3.5 pl-12 pr-12 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-500 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
            />
            <button
              type="submit"
              disabled={!inputValue.trim() || isLoading || isRecording || isUploading}
              className="absolute right-2 p-2 text-slate-400 hover:text-white disabled:text-slate-600 disabled:hover:text-slate-600 transition-colors"
            >
              <Send size={18} />
            </button>
          </div>

          {/* Voice Mode Toggle */}
          <button
            type="button"
            onClick={handleVoiceToggle}
            disabled={isLoading}
            className={`p-3.5 rounded-2xl border transition-all duration-300 flex items-center justify-center shrink-0 ${
              isRecording
                ? 'bg-red-600 border-red-500 text-white animate-pulse shadow-lg shadow-red-600/25'
                : 'bg-white/5 border-white/10 text-slate-300 hover:text-white hover:bg-white/10 hover:border-white/20'
            } disabled:opacity-50 disabled:cursor-not-allowed`}
            title={isRecording ? 'Stop recording and send' : 'Record voice query'}
          >
            {isRecording ? <MicOff size={20} /> : <Mic size={20} />}
          </button>
        </form>
        <p className="text-center text-[10px] text-slate-500 mt-3">
          Voice response generates TTS speech dynamically. Make sure your speakers are on!
        </p>
      </div>
    </div>
  );
};
