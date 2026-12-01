import React, { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { AlertCircle, Loader2, Mic, Square, VolumeX } from 'lucide-react';
import { aiService } from '../../services/marketplaceService';
import { useLanguage } from '../../context/LanguageContext';

export default function VoiceAssistantPanel({
  conversationId,
  languageHint = 'auto',
  disabled = false,
  onVoiceTurn,
  children,
}) {
  const { t } = useLanguage();
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);

  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const audioRef = useRef(null);
  const streamRef = useRef(null);
  const audioContextRef = useRef(null);
  const monitorFrameRef = useRef(null);
  const recordingStartedAtRef = useRef(0);

  useEffect(() => {
    if (!recording) return undefined;
    const timer = window.setInterval(() => {
      setRecordingSeconds(Math.floor((Date.now() - recordingStartedAtRef.current) / 1000));
    }, 250);
    return () => window.clearInterval(timer);
  }, [recording]);

  useEffect(() => () => {
    if (monitorFrameRef.current != null) cancelAnimationFrame(monitorFrameRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close();
    }
    if (audioRef.current) audioRef.current.pause();
  }, []);

  const stopPlayback = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setSpeaking(false);
  };

  const playBase64Audio = (audioBase64, mimeType = 'audio/mpeg') => {
    if (!audioBase64) return;
    stopPlayback();
    const audio = new Audio(`data:${mimeType};base64,${audioBase64}`);
    audioRef.current = audio;
    audio.onplay = () => setSpeaking(true);
    audio.onended = () => setSpeaking(false);
    audio.onerror = () => setSpeaking(false);
    audio.play().catch(() => setSpeaking(false));
  };

  const stopMicrophoneMonitor = () => {
    if (monitorFrameRef.current != null) cancelAnimationFrame(monitorFrameRef.current);
    monitorFrameRef.current = null;
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close();
    }
    audioContextRef.current = null;
    setMicLevel(0);
  };

  const monitorMicrophone = (stream) => {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    try {
      const context = new AudioContextClass();
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.resume().catch(() => {});
      context.createMediaStreamSource(stream).connect(analyser);
      audioContextRef.current = context;
      const samples = new Uint8Array(analyser.fftSize);
      let lastUpdate = 0;
      const sampleLevel = (timestamp) => {
        if (timestamp - lastUpdate >= 100) {
          analyser.getByteTimeDomainData(samples);
          let sumSquares = 0;
          for (const sample of samples) {
            const normalized = (sample - 128) / 128;
            sumSquares += normalized * normalized;
          }
          const rms = Math.sqrt(sumSquares / samples.length);
          setMicLevel(Math.min(100, Math.round(rms * 600)));
          lastUpdate = timestamp;
        }
        monitorFrameRef.current = requestAnimationFrame(sampleLevel);
      };
      monitorFrameRef.current = requestAnimationFrame(sampleLevel);
    } catch {
      // Recording continues if this browser cannot provide the audio meter.
    }
  };

  const sendVoiceTurn = async (audioBlob) => {
    setProcessing(true);
    setErrorMsg('');
    try {
      const response = await aiService.deepgramVoiceChat(
        audioBlob,
        conversationId,
        languageHint || 'auto'
      );
      onVoiceTurn?.(response);

      if (response.audio_base64) {
        playBase64Audio(response.audio_base64, response.audio_mime_type || 'audio/mpeg');
      } else if (response.tts_error) {
        toast.error(`Reply received, but speech playback failed: ${response.tts_error}`);
      }
    } catch (error) {
      const message = error.response?.data?.detail || 'Voice conversation request failed.';
      setErrorMsg(message);
      toast.error(message);
    } finally {
      setProcessing(false);
    }
  };

  const startRecording = async () => {
    setErrorMsg('');
    stopPlayback();
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setErrorMsg('Audio recording is not supported in this browser. Try a current version of Chrome or Edge.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          autoGainControl: true,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      streamRef.current = stream;
      const mimeType = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ].find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      setRecordingSeconds(0);
      recordingStartedAtRef.current = Date.now();
      monitorMicrophone(stream);

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setRecording(false);
        setRecordingSeconds(Math.ceil((Date.now() - recordingStartedAtRef.current) / 1000));
        stopMicrophoneMonitor();
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || chunksRef.current[0]?.type || 'audio/webm',
        });
        if (blob.size < 1000) {
          setErrorMsg(`Only ${blob.size} bytes were captured. Record a clear sentence for a few seconds and try again.`);
          return;
        }
        await sendVoiceTurn(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(500);
      setRecording(true);
    } catch {
      setErrorMsg('Microphone permission was denied or no microphone was detected.');
      toast.error('Please allow microphone access.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  };

  return (
    <div className="space-y-2">
      {errorMsg && (
        <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 text-red-700 dark:text-red-300 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {(recording || processing || speaking) && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-agri-50 dark:bg-slate-800 border border-agri-200 dark:border-slate-700 text-xs">
          {recording ? (
            <div className="flex items-center gap-3 flex-1 min-w-[200px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-red-600 dark:text-red-400">
                <span className="w-2 h-2 rounded-full bg-red-600 animate-ping" />
                {t('ai.stop_recording')} ({recordingSeconds}s)
              </span>
              <div
                role="meter"
                aria-label="Microphone input level"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={micLevel}
                className="flex-1 max-w-xs h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden"
              >
                <div
                  className={`h-full transition-[width] duration-100 ${micLevel < 3 ? 'bg-amber-500' : 'bg-green-500'}`}
                  style={{ width: `${micLevel}%` }}
                />
              </div>
              <span className="text-slate-500 hidden sm:inline">
                {micLevel < 3 ? 'No mic signal' : 'Listening...'}
              </span>
            </div>
          ) : processing ? (
            <div className="flex items-center gap-2 font-semibold text-agri-700 dark:text-agri-300">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Transcribing speech, checking live database, and generating voice reply...</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 font-semibold text-agri-700 dark:text-agri-300">
              <span>Playing voice reply...</span>
            </div>
          )}

          {speaking && (
            <button
              type="button"
              onClick={stopPlayback}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 font-semibold hover:bg-amber-200"
            >
              <VolumeX className="w-3.5 h-3.5" /> Stop Audio
            </button>
          )}
        </div>
      )}

      <div className="flex items-center gap-2">
        {children}
        <button
          type="button"
          disabled={processing || (disabled && !recording)}
          onClick={recording ? stopRecording : startRecording}
          className={`px-3.5 py-2.5 rounded-xl text-white font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-50 ${
            recording ? 'bg-red-600 animate-pulse' : 'bg-agri-600 hover:bg-agri-700'
          }`}
          title={recording ? 'Stop recording & send' : 'Speak in any language'}
          aria-label={recording ? 'Stop recording' : 'Start voice recording'}
        >
          {processing ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : recording ? (
            <Square className="w-4 h-4" />
          ) : (
            <Mic className="w-4 h-4" />
          )}
          <span className="text-xs hidden sm:inline">
            {processing ? 'Processing...' : recording ? 'Stop' : 'Speak'}
          </span>
        </button>
      </div>
    </div>
  );
}
