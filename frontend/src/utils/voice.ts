import type { SupportedLang } from '../types/profile';

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: { transcript: string };
    };
  };
}

export interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceOptions {
  lang?: SupportedLang;
  onInterim?: (text: string) => void;
  onFinal?: (text: string) => void;
  onEnd?: () => void;
  onError?: (msg: string) => void;
}

function toBrowserSpeechLang(lang: SupportedLang): string {
  return lang === 'en-IN' ? 'en-IN' : 'hi-IN';
}

export function startVoiceRecognition({
  lang = 'hi-IN',
  onInterim,
  onFinal,
  onEnd,
  onError
}: VoiceOptions): SpeechRecognitionInstance | null {
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  const SpeechRecognitionCtor = win.SpeechRecognition || win.webkitSpeechRecognition;

  if (!SpeechRecognitionCtor) {
    onError?.('Voice works best in Google Chrome or Edge. You can type, use the Guided Builder, or tap a demo persona below.');
    return null;
  }

  const recognition = new SpeechRecognitionCtor();
  recognition.lang = toBrowserSpeechLang(lang);
  recognition.interimResults = true;
  recognition.continuous = false;

  recognition.onresult = (event) => {
    let interimTranscript = '';
    let finalTranscript = '';

    for (let i = event.resultIndex; i < event.results.length; i++) {
      const piece = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        finalTranscript += piece;
      } else {
        interimTranscript += piece;
      }
    }

    if (interimTranscript) onInterim?.(interimTranscript);
    if (finalTranscript) onFinal?.(finalTranscript.trim());
  };

  recognition.onerror = (event) => {
    onError?.(
      event.error === 'not-allowed'
        ? 'Microphone permission blocked. Use text input, Guided Builder, or demo personas.'
        : `Mic notice: ${event.error}`
    );
  };

  recognition.onend = () => onEnd?.();
  recognition.start();
  return recognition;
}

export function speakVernacular(
  text: string,
  lang: SupportedLang = 'hi-IN',
  callbacks?: { onStart?: () => void; onEnd?: () => void }
): void {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = toBrowserSpeechLang(lang);
  utterance.rate = 0.96;
  utterance.onstart = () => callbacks?.onStart?.();
  utterance.onend = () => callbacks?.onEnd?.();
  utterance.onerror = () => callbacks?.onEnd?.();
  window.speechSynthesis.speak(utterance);
}

export function stopSpeaking(): void {
  if (window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
}
