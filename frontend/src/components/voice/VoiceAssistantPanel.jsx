import React, { useState, useRef, useEffect } from 'react';
import toast from 'react-hot-toast';
import { Mic, Square, Volume2, VolumeX, AlertCircle, Loader2 } from 'lucide-react';
import { aiService } from '../../services/marketplaceService';
import { useLanguage } from '../../context/LanguageContext';

const getSpeechRecognition = () =>
  window.SpeechRecognition || window.webkitSpeechRecognition || null;

export default function VoiceAssistantPanel({ conversationId, onConversationUpdate }) {
  const { language, t } = useLanguage();
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [turns, setTurns] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const recognitionRef = useRef(null);
  const recordingStartedAtRef = useRef(0);

  useEffect(() => {
    if (!recording) return undefined;
    const timer = window.setInterval(() => {
      setRecordingSeconds(Math.floor((Date.now() - recordingStartedAtRef.current) / 1000));
    }, 250);
    return () => window.clearInterval(timer);
  }, [recording]);

  useEffect(() => () => {
    recognitionRef.current?.abort();
    window.speechSynthesis?.cancel();
  }, []);

  const stopPlayback = () => {
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  };

  const speakReply = (text, replyLanguage) => {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      toast.error('Speech playback is not supported in this browser.');
      return;
    }
    const utterance = new window.SpeechSynthesisUtterance(text);
    const lang = String(replyLanguage || language || 'en').toLowerCase();
    utterance.lang = lang.startsWith('kn') ? 'kn-IN' : lang.startsWith('en') ? 'en-IN' : language === 'kn' ? 'kn-IN' : 'en-IN';
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  };

  const sendVoiceTurn = async (recognizedText) => {
    setProcessing(true);
    setErrorMsg('');
    try {
      const res = await aiService.browserVoiceChat(recognizedText, conversationId);
      setTurns((prev) => [
        ...prev,
        { role: 'user', text: res.user_text },
        { role: 'assistant', text: res.assistant_text },
      ]);
      onConversationUpdate?.(res.conversation_id);
      speakReply(res.assistant_text, res.reply_language);
    } catch (err) {
      const msg = err.response?.data?.detail || 'Voice conversation request failed.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setProcessing(false);
    }
  };

  const startRecording = () => {
    setErrorMsg('');
    stopPlayback();
    const Recognition = getSpeechRecognition();
    if (!Recognition) {
      setErrorMsg('Speech recognition is not available in this browser. Try Chrome or Edge.');
      return;
    }

    const recognition = new Recognition();
    let transcript = '';
    let recognitionFailed = false;
    recognition.lang = language === 'kn' ? 'kn-IN' : 'en-IN';
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      transcript = Array.from(event.results)
        .filter((result) => result.isFinal)
        .map((result) => result[0].transcript)
        .join(' ')
        .trim();
    };
    recognition.onerror = (event) => {
      recognitionFailed = true;
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setErrorMsg('Microphone access is blocked. Allow microphone access for this site in your browser settings.');
      } else if (event.error === 'audio-capture') {
        setErrorMsg('The browser could not start audio capture. Select AirPods as the Windows input device (Settings → System → Sound → Input), close other apps using the microphone, then reload this page and try again.');
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setErrorMsg(`Speech recognition failed (${event.error}). Check your microphone and try again.`);
      }
    };
    recognition.onend = () => {
      setRecording(false);
      recognitionRef.current = null;
      setRecordingSeconds(Math.ceil((Date.now() - recordingStartedAtRef.current) / 1000));
      if (transcript) sendVoiceTurn(transcript);
      else if (!recognitionFailed) setErrorMsg('No speech was recognized. Check your selected microphone and try again.');
    };
    recognitionRef.current = recognition;
    recordingStartedAtRef.current = Date.now();
    setRecordingSeconds(0);
    setRecording(true);
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setRecording(false);
      setErrorMsg('Could not start speech recognition. Please try again.');
    }
  };

  const stopRecording = () => recognitionRef.current?.stop();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-agri-50 dark:bg-slate-800 border border-agri-200 dark:border-slate-700">
        <div className="text-xs space-y-0.5">
          <div className="font-bold text-slate-900 dark:text-white">Voice Chat (Browser Speech to Chat API to Browser Speech)</div>
          <div className="text-slate-500">Speech recognition and playback use your browser and available device voices.</div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 text-red-700 dark:text-red-300 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      <p className="text-xs text-slate-500">Speech language follows your selected app language. Connect your AirPods and choose them as the microphone in your system or browser settings.</p>

      <div className="flex flex-col items-center justify-center py-6 gap-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          disabled={processing}
          onClick={recording ? stopRecording : startRecording}
          aria-label={recording ? 'Stop listening' : 'Start listening'}
          className={`w-20 h-20 rounded-full flex items-center justify-center text-white shadow-xl transition transform hover:scale-105 ${recording ? 'bg-red-600 animate-pulse' : 'agri-gradient'} disabled:opacity-50`}
        >
          {processing ? <Loader2 className="w-8 h-8 animate-spin" /> : recording ? <Square className="w-8 h-8" /> : <Mic className="w-8 h-8" />}
        </button>

        <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">
          {processing ? 'Sending recognized speech to the chat service...' : recording ? `${t('ai.stop_recording')} (Listening...)` : t('ai.start_recording')}
        </div>
        {recording && <div className="text-xs text-slate-500">Listening: {recordingSeconds}s</div>}

        {speaking && (
          <button type="button" onClick={stopPlayback} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-amber-100 text-amber-900 text-xs font-semibold hover:bg-amber-200">
            <VolumeX className="w-4 h-4" /> Stop / Interrupt Audio
          </button>
        )}
      </div>

      {turns.length > 0 && (
        <div className="space-y-3 max-h-72 overflow-y-auto">
          {turns.map((turn, idx) => (
            <div key={idx} className={`p-3.5 rounded-xl text-sm ${turn.role === 'user' ? 'bg-agri-600 text-white ml-8' : 'bg-slate-100 dark:bg-slate-800 mr-8'}`}>
              <div className="text-[10px] uppercase opacity-75 mb-1 flex items-center gap-1">
                {turn.role === 'user' ? 'You (Recognized Speech)' : 'AgriConnect Voice AI'}
                {turn.role === 'assistant' && <Volume2 className="w-3 h-3" />}
              </div>
              <p className="whitespace-pre-wrap">{turn.text}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
