import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';
import { useOptionalPassengerI18n } from '../config/passengerI18n';

interface SpeechRecognitionResultLike {
    0: { transcript: string };
    isFinal: boolean;
}

interface SpeechRecognitionEventLike {
    results: ArrayLike<SpeechRecognitionResultLike>;
}

interface BrowserSpeechRecognition {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    onresult: ((event: SpeechRecognitionEventLike) => void) | null;
    onerror: ((event: { error: string }) => void) | null;
    onend: (() => void) | null;
    start: () => void;
    stop: () => void;
}

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;
type SpeechRecognitionWindow = Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

interface PassengerVoiceButtonProps {
    label: string;
    onTranscript: (transcript: string) => void;
}

export const PassengerVoiceButton: React.FC<PassengerVoiceButtonProps> = ({ label, onTranscript }) => {
    const passengerI18n = useOptionalPassengerI18n();
    const t = passengerI18n?.t ?? ((source: string) => source);
    const [isListening, setIsListening] = useState(false);
    const [message, setMessage] = useState('');
    const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
    const SpeechRecognition = typeof window === 'undefined'
        ? undefined
        : (window as SpeechRecognitionWindow).SpeechRecognition || (window as SpeechRecognitionWindow).webkitSpeechRecognition;

    useEffect(() => () => {
        const recognition = recognitionRef.current;
        recognitionRef.current = null;
        if (recognition) {
            try {
                recognition.stop();
            } catch (error) {
                console.warn('[PassengerVoiceButton] Could not stop speech recognition:', error);
            }
        }
    }, []);

    const startListening = () => {
        if (!SpeechRecognition) {
            setMessage(t('זיהוי דיבור אינו זמין בדפדפן זה. נסו Chrome או Edge מעודכנים.'));
            return;
        }

        const recognition = new SpeechRecognition();
        recognition.lang = 'he-IL';
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.onresult = event => {
            const result = event.results[event.results.length - 1];
            const transcript = result?.[0]?.transcript?.trim();
            if (result?.isFinal && transcript) {
                setMessage('');
                onTranscript(transcript);
            } else {
                setMessage('לא זוהו מילים. לחצו על המיקרופון ונסו שוב.');
            }
        };
        recognition.onerror = event => {
            setIsListening(false);
            if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
                setMessage(t('הגישה למיקרופון נדחתה. לחצו על סמל המנעול בשורת הכתובת ואפשרו שימוש במיקרופון.'));
            } else if (event.error === 'audio-capture') {
                setMessage(t('לא נמצא מיקרופון זמין. בדקו את החיבור והרשאות הדפדפן.'));
            } else if (event.error === 'no-speech') {
                setMessage(t('לא זוהו מילים. לחצו על המיקרופון ונסו שוב.'));
            } else if (event.error !== 'aborted') {
                setMessage(t('זיהוי הדיבור נכשל. בדקו את החיבור ונסו שוב.'));
            }
        };
        recognition.onend = () => {
            setIsListening(false);
            if (recognitionRef.current === recognition) recognitionRef.current = null;
        };

        recognitionRef.current = recognition;
        setMessage('');
        setIsListening(true);
        try {
            recognition.start();
        } catch (error) {
            recognitionRef.current = null;
            setIsListening(false);
            setMessage(t('לא ניתן להפעיל את המיקרופון. בדקו את הרשאות הדפדפן ונסו שוב.'));
            console.warn('[PassengerVoiceButton] Speech recognition start failed:', error);
        }
    };

    return (
        <div className="mt-2">
            <button
                type="button"
                onClick={startListening}
                disabled={!SpeechRecognition || isListening}
                aria-label={isListening ? 'מאזינים לדיבור' : label}
                aria-live="polite"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-bold text-blue-900 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
                {isListening ? <Mic size={18} aria-hidden="true" /> : <MicOff size={18} aria-hidden="true" />}
                {isListening ? t('מאזינים...') : label}
            </button>
            {!SpeechRecognition && !message && (
                <p className="mt-2 text-xs font-medium text-slate-600" role="status">
                    {t('זיהוי דיבור זמין בגרסאות עדכניות של Chrome ו-Edge.')}
                </p>
            )}
            {message && <p className="mt-2 text-xs font-bold text-red-700" role="alert">{message}</p>}
        </div>
    );
};
