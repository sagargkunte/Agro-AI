import React, { useState, useEffect, useCallback, useRef } from 'react';
import toast from 'react-hot-toast';
import { Bot, Send, Trash2, PlusCircle, Volume2 } from 'lucide-react';
import SidebarLayout from '../components/common/SidebarLayout';
import VoiceAssistantPanel from '../components/voice/VoiceAssistantPanel';
import FormattedChatMessage from '../components/chat/FormattedChatMessage';
import { aiService } from '../services/marketplaceService';
import { useLanguage } from '../context/LanguageContext';

const VOICE_LANGUAGES = [
  { code: 'auto', label: 'Auto-detect (Same Language)' },
  { code: 'en', label: 'English' },
  { code: 'kn', label: 'Kannada (ಕನ್ನಡ)' },
  { code: 'hi', label: 'Hindi (हिन्दी)' },
  { code: 'ta', label: 'Tamil (தமிழ்)' },
  { code: 'te', label: 'Telugu (తెలుగు)' },
  { code: 'mr', label: 'Marathi (मराठी)' },
  { code: 'bn', label: 'Bengali (বাংলা)' },
  { code: 'gu', label: 'Gujarati (ગુજરાતી)' },
  { code: 'ml', label: 'Malayalam (മലയാളം)' },
  { code: 'pa', label: 'Punjabi (ਪੰਜਾਬੀ)' },
  { code: 'or', label: 'Odia (ଓଡ଼ିଆ)' },
  { code: 'ur', label: 'Urdu (اردو)' },
];

export default function AIAssistantPage() {
  const { t } = useLanguage();
  const [selectedLang, setSelectedLang] = useState('auto');
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [audioByIndex, setAudioByIndex] = useState({});
  const messagesEndRef = useRef(null);
  const replayAudioRef = useRef(null);

  const loadConversations = useCallback(async () => {
    try {
      const list = await aiService.listConversations();
      setConversations(list);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  useEffect(() => () => {
    if (replayAudioRef.current) replayAudioRef.current.pause();
  }, []);

  const openConversation = async (id) => {
    try {
      const data = await aiService.getConversation(id);
      setActiveId(data.id);
      setMessages(data.messages || []);
      setAudioByIndex({});
    } catch {
      toast.error('Could not load conversation.');
    }
  };

  const handleNewChat = () => {
    setActiveId(null);
    setMessages([]);
    setAudioByIndex({});
  };

  const handleDelete = async (id) => {
    try {
      await aiService.deleteConversation(id);
      if (activeId === id) handleNewChat();
      loadConversations();
    } catch {
      toast.error('Failed to delete conversation.');
    }
  };

  const handleSendText = async (e) => {
    e.preventDefault();
    if (!input.trim() || sending) return;
    const text = input.trim();
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: text }]);
    setSending(true);
    try {
      const res = await aiService.chat({
        message: text,
        language: selectedLang,
        conversation_id: activeId,
      });
      setActiveId(res.conversation_id);
      setMessages(res.messages || []);
      loadConversations();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'AI request failed.');
    } finally {
      setSending(false);
    }
  };

  const handleVoiceTurn = (res) => {
    setActiveId(res.conversation_id);
    const updatedMessages = res.messages && res.messages.length > 0
      ? res.messages
      : [
          ...messages,
          { role: 'user', content: res.user_text },
          { role: 'assistant', content: res.assistant_text },
        ];
    setMessages(updatedMessages);
    if (res.audio_base64) {
      const lastIndex = updatedMessages.length - 1;
      setAudioByIndex((prev) => ({
        ...prev,
        [lastIndex]: {
          base64: res.audio_base64,
          mimeType: res.audio_mime_type || 'audio/mpeg',
        },
      }));
    }
    loadConversations();
  };

  const replayAudio = (audioInfo) => {
    if (!audioInfo?.base64) return;
    if (replayAudioRef.current) {
      replayAudioRef.current.pause();
    }
    const audio = new Audio(`data:${audioInfo.mimeType};base64,${audioInfo.base64}`);
    replayAudioRef.current = audio;
    audio.play().catch(() => {});
  };

  return (
    <SidebarLayout>
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl agri-gradient text-white flex items-center justify-center">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                {t('ai.title')}
              </h1>
              <p className="text-xs text-slate-500">
                Type or speak in any language — replies and spoken audio match your language using live MongoDB tools.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedLang}
              onChange={(e) => setSelectedLang(e.target.value)}
              aria-label="Assistant language"
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
            >
              {VOICE_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
          {/* History Sidebar */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-agri-100 dark:border-slate-800 p-4 shadow-sm space-y-3">
            <button
              onClick={handleNewChat}
              className="w-full py-2 px-3 rounded-xl border border-agri-300 text-agri-700 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-agri-50"
            >
              <PlusCircle className="w-4 h-4" /> New Conversation
            </button>
            <div className="space-y-1 max-h-96 overflow-y-auto">
              {conversations.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-4">
                  No past conversations
                </p>
              ) : (
                conversations.map((c) => (
                  <div
                    key={c.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs cursor-pointer ${
                      activeId === c.id
                        ? 'bg-agri-100 text-agri-900 font-semibold'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span
                      onClick={() => openConversation(c.id)}
                      className="truncate flex-1"
                    >
                      {c.is_voice ? '🎙️ ' : ''}
                      {c.title}
                    </span>
                    <button
                      onClick={() => handleDelete(c.id)}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Unified Text + Voice Chat Panel */}
          <div className="lg:col-span-3 bg-white dark:bg-slate-900 rounded-2xl border border-agri-100 dark:border-slate-800 p-5 shadow-sm">
            <div className="flex flex-col h-[540px]">
              <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                {messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 px-4">
                    <Bot className="w-12 h-12 text-agri-500 mb-3" />
                    <p className="font-semibold text-slate-700 dark:text-slate-200">
                      Ask anything about cultivation, pests, live listings, or market prices
                    </p>
                    <p className="text-xs mt-1 max-w-md">
                      Type below or click Speak — I detect your language, check live MongoDB data, and reply in the same language (with voice playback when speaking).
                    </p>
                  </div>
                ) : (
                  messages.map((m, idx) => (
                    <div
                      key={idx}
                      className={`p-3.5 rounded-2xl text-sm max-w-[85%] ${
                        m.role === 'user'
                          ? 'ml-auto agri-gradient text-white whitespace-pre-wrap'
                          : 'mr-auto bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {m.role === 'user' ? (
                        <div>{m.content}</div>
                      ) : (
                        <FormattedChatMessage content={m.content} />
                      )}
                      {m.role === 'assistant' && audioByIndex[idx] && (
                        <button
                          type="button"
                          onClick={() => replayAudio(audioByIndex[idx])}
                          className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-agri-700 dark:text-agri-300 hover:underline"
                        >
                          <Volume2 className="w-3.5 h-3.5" /> Replay Voice
                        </button>
                      )}
                    </div>
                  ))
                )}
                {sending && (
                  <div className="mr-auto p-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-500">
                    Thinking & checking live database...
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              <div className="mt-4">
                <form onSubmit={handleSendText}>
                  <VoiceAssistantPanel
                    conversationId={activeId}
                    languageHint={selectedLang}
                    disabled={sending}
                    onVoiceTurn={handleVoiceTurn}
                  >
                    <input
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      placeholder={t('ai.ask_placeholder')}
                      className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm outline-none focus:ring-2 focus:ring-agri-500"
                    />
                    <button
                      type="submit"
                      disabled={sending || !input.trim()}
                      className="px-4 py-2.5 rounded-xl text-white font-semibold agri-gradient inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </VoiceAssistantPanel>
                </form>
              </div>
            </div>
          </div>
        </div>
      </div>
    </SidebarLayout>
  );
}
