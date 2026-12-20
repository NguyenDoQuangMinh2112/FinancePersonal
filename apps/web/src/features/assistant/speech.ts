import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Minimal local typings for the browser Web Speech API so the preview can use
 * SpeechRecognition/webkitSpeechRecognition without uploading audio anywhere.
 */
export interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  0: SpeechRecognitionAlternativeLike;
  [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

interface SpeechWindow {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

export function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const speechWindow = window as unknown as SpeechWindow;
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition ?? null;
}

export function isVoiceInputSupported(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

export const VOICE_UNSUPPORTED_MESSAGE =
  'Trình duyệt của bạn không hỗ trợ nhập giọng nói. Bạn vẫn có thể nhập bằng bàn phím.';

const VOICE_ERROR_MESSAGES: Record<string, string> = {
  'not-allowed':
    'Trình duyệt chưa được cấp quyền micro. Bạn vẫn có thể nhập bằng bàn phím hoặc bật quyền micro và thử lại.',
  'service-not-allowed':
    'Trình duyệt chưa được cấp quyền micro. Bạn vẫn có thể nhập bằng bàn phím hoặc bật quyền micro và thử lại.',
  'no-speech': 'Mình chưa nghe được gì. Bạn thử nói lại hoặc nhập bằng bàn phím nhé.',
  'audio-capture': 'Không tìm thấy micro. Bạn kiểm tra thiết bị hoặc nhập bằng bàn phím nhé.',
  network: 'Nhận dạng giọng nói cần kết nối mạng. Bạn thử lại hoặc nhập bằng bàn phím nhé.',
};

function joinTranscripts(base: string, addition: string): string {
  const left = base.trimEnd();
  const right = addition.trim();
  if (!left) return right;
  if (!right) return left;
  return `${left} ${right}`;
}

interface UseVoiceInputOptions {
  onTranscript: (text: string) => void;
}

/**
 * Browser-side voice capture with Web Speech API (`vi-VN`): interim results
 * fill the editable composer, and the transcript is never auto-submitted.
 * No audio leaves the browser. Unsupported browsers expose `supported=false`.
 */
export function useVoiceInput({ onTranscript }: UseVoiceInputOptions) {
  const [supported] = useState(() => isVoiceInputSupported());
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const accumulatedRef = useRef('');
  const onTranscriptRef = useRef(onTranscript);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  const detachRecognition = useCallback((recognition: SpeechRecognitionLike) => {
    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
    recognition.onstart = null;
  }, []);

  useEffect(() => {
    return () => {
      const recognition = recognitionRef.current;
      if (!recognition) return;
      detachRecognition(recognition);
      try {
        recognition.abort();
      } catch {
        // Recognition may already be stopped.
      }
      recognitionRef.current = null;
    };
  }, [detachRecognition]);

  const stop = useCallback(() => {
    const recognition = recognitionRef.current;
    if (!recognition) {
      setListening(false);
      return;
    }
    try {
      recognition.stop();
      setListening(false);
    } catch {
      setListening(false);
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const start = useCallback(
    (existingText: string): boolean => {
      setError(null);
      if (recognitionRef.current) return true;

      const RecognitionCtor = getSpeechRecognitionConstructor();
      if (!RecognitionCtor) {
        setError(VOICE_UNSUPPORTED_MESSAGE);
        return false;
      }

      const recognition = new RecognitionCtor();
      recognition.lang = 'vi-VN';
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      accumulatedRef.current = existingText.trimEnd();

      recognition.onstart = () => {
        setListening(true);
      };

      recognition.onresult = (event) => {
        let finalText = '';
        let interimText = '';
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          const result = event.results[index];
          if (!result) continue;
          const transcript = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalText = joinTranscripts(finalText, transcript);
          } else {
            interimText = joinTranscripts(interimText, transcript);
          }
        }
        if (finalText) {
          accumulatedRef.current = joinTranscripts(accumulatedRef.current, finalText);
        }
        setInterim(interimText);
        const combined = joinTranscripts(accumulatedRef.current, interimText);
        if (combined) onTranscriptRef.current(combined);
      };

      recognition.onerror = (event) => {
        if (event.error === 'aborted') return;
        setError(
          VOICE_ERROR_MESSAGES[event.error] ??
            'Không thể nhận dạng giọng nói. Bạn thử lại hoặc nhập bằng bàn phím nhé.',
        );
        setListening(false);
        setInterim('');
      };

      recognition.onend = () => {
        setListening(false);
        setInterim('');
        if (recognitionRef.current === recognition) {
          recognitionRef.current = null;
        }
        if (accumulatedRef.current) {
          onTranscriptRef.current(accumulatedRef.current);
        }
      };

      recognitionRef.current = recognition;
      try {
        recognition.start();
        setListening(true);
        return true;
      } catch {
        detachRecognition(recognition);
        recognitionRef.current = null;
        setListening(false);
        setError('Không thể bắt đầu nhập giọng nói. Bạn thử lại hoặc nhập bằng bàn phím nhé.');
        return false;
      }
    },
    [detachRecognition],
  );

  return { supported, listening, interim, error, start, stop, clearError };
}
