import { useState, useEffect, useRef, useCallback } from "react";
import { AppConfig, SystemLog } from "../types";
import { 
  Mic, 
  MicOff, 
  Volume2, 
  VolumeX, 
  HelpCircle, 
  Loader2, 
  AlertTriangle,
  Sparkles,
  RefreshCw,
  Sparkle
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

interface VoiceAssistantProps {
  config: AppConfig;
  onAddLog: (log: Omit<SystemLog, 'id' | 'timestamp'>) => void;
}

interface ChatMessage {
  role: "user" | "model";
  text: string;
}

export default function VoiceAssistant({ config, onAddLog }: VoiceAssistantProps) {
  const [isListening, setIsListening] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  
  const [recognitionError, setRecognitionError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState("");
  const [assistantReply, setAssistantReply] = useState("");
  const [handsFree, setHandsFree] = useState(() => {
    return localStorage.getItem("basira_handsfree_enabled") === "true";
  });

  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);

  // Refs to avoid stale closures inside event listeners
  const configRef = useRef(config);
  const isListeningRef = useRef(isListening);
  const isThinkingRef = useRef(isThinking);
  const handsFreeRef = useRef(handsFree);
  const chatHistoryRef = useRef(chatHistory);
  const isSpeakingRef = useRef(isSpeaking);
  const recognitionRef = useRef<any>(null);

  useEffect(() => { configRef.current = config; }, [config]);
  useEffect(() => { isListeningRef.current = isListening; }, [isListening]);
  useEffect(() => { isThinkingRef.current = isThinking; }, [isThinking]);
  useEffect(() => { handsFreeRef.current = handsFree; }, [handsFree]);
  useEffect(() => { chatHistoryRef.current = chatHistory; }, [chatHistory]);
  useEffect(() => { isSpeakingRef.current = isSpeaking; }, [isSpeaking]);

  // Dynamic Audio Synthesizer for blind audio directions/chimes
  const playChime = useCallback((type: "start" | "success" | "alarm" | "error") => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();
      
      osc.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      
      if (type === "start") {
        // High ascending warm ping
        osc.type = "sine";
        osc.frequency.setValueAtTime(440, audioCtx.currentTime); // A4
        osc.frequency.exponentialRampToValueAtTime(780, audioCtx.currentTime + 0.15); // G5
        gainNode.gain.setValueAtTime(0.15, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.3);
        osc.start(audioCtx.currentTime);
        osc.stop(audioCtx.currentTime + 0.3);
      } else if (type === "success") {
        // Double sweet synth notifications
        osc.type = "sine";
        osc.frequency.setValueAtTime(600, audioCtx.currentTime);
        gainNode.gain.setValueAtTime(0.12, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.1);
        osc.start(audioCtx.currentTime);
        osc.stop(audioCtx.currentTime + 0.1);

        const osc2 = audioCtx.createOscillator();
        const gain2 = audioCtx.createGain();
        osc2.connect(gain2);
        gain2.connect(audioCtx.destination);
        osc2.type = "sine";
        osc2.frequency.setValueAtTime(800, audioCtx.currentTime + 0.12);
        gain2.gain.setValueAtTime(0.12, audioCtx.currentTime + 0.12);
        gain2.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.25);
        osc2.start(audioCtx.currentTime + 0.12);
        osc2.stop(audioCtx.currentTime + 0.25);
      } else if (type === "alarm") {
        // Urgent high contrast dual alert squeal
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(950, audioCtx.currentTime);
        osc.frequency.linearRampToValueAtTime(550, audioCtx.currentTime + 0.2);
        gainNode.gain.setValueAtTime(0.25, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.35);
        osc.start(audioCtx.currentTime);
        osc.stop(audioCtx.currentTime + 0.35);

        const osc2 = audioCtx.createOscillator();
        const gain2 = audioCtx.createGain();
        osc2.connect(gain2);
        gain2.connect(audioCtx.destination);
        osc2.type = "sawtooth";
        osc2.frequency.setValueAtTime(950, audioCtx.currentTime + 0.35);
        osc2.frequency.linearRampToValueAtTime(550, audioCtx.currentTime + 0.55);
        gain2.gain.setValueAtTime(0.25, audioCtx.currentTime + 0.35);
        gain2.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.65);
        osc2.start(audioCtx.currentTime + 0.35);
        osc2.stop(audioCtx.currentTime + 0.65);
      } else if (type === "error") {
        // Monotonous buzz
        osc.type = "square";
        osc.frequency.setValueAtTime(140, audioCtx.currentTime);
        gainNode.gain.setValueAtTime(0.2, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.45);
        osc.start(audioCtx.currentTime);
        osc.stop(audioCtx.currentTime + 0.45);
      }
    } catch (e) {
      console.warn("AudioContext chime failure:", e);
    }
  }, []);

  // HTML5 Video snapshot utility to convey sight context to Gemini on demand
  const captureFrameJpeg = useCallback((): string | null => {
    const video = document.getElementById("camera-video") as HTMLVideoElement | null;
    const isMock = !video || video.paused || video.ended || video.readyState < 2;

    try {
      if (isMock) {
        // Fallback or Simulation mode: Capture the active virtual drawing canvas!
        const detectionCanvas = document.getElementById("detection-canvas") as HTMLCanvasElement | null;
        if (detectionCanvas) {
          return detectionCanvas.toDataURL("image/jpeg", 0.82);
        }
        return null;
      }

      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        // Overlay annotations so Gemini has exact context matching sound alerts
        const overlayCanvas = document.getElementById("detection-canvas") as HTMLCanvasElement | null;
        if (overlayCanvas) {
          ctx.drawImage(overlayCanvas, 0, 0, canvas.width, canvas.height);
        }
        return canvas.toDataURL("image/jpeg", 0.82);
      }
    } catch (err) {
      console.error("Failed to capture video snapshot for Gemini API: ", err);
    }
    return null;
  }, []);

  // Speaks out loud response text, then triggers loop callbacks
  const speakVoiceOutput = useCallback((text: string) => {
    if (!("speechSynthesis" in window)) {
      onAddLog({ message: "ميزة تحويل النص لصوت متوقفة بسبب قيود المتصفح.", type: "warn" });
      return;
    }

    try {
      setIsSpeaking(true);
      window.speechSynthesis.cancel(); // Stop anything ongoing

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "ar-SA";
      utterance.rate = configRef.current.speechRate || 1.0;

      // Ensure stable Arabic voice match
      const voices = window.speechSynthesis.getVoices();
      const arabicVoice = voices.find(v => v.lang.startsWith("ar"));
      if (arabicVoice) {
        utterance.voice = arabicVoice;
      }

      utterance.onend = () => {
        setIsSpeaking(false);
        // If continuous hands-free is checked, restart the microphone after 800ms
        if (handsFreeRef.current) {
          setTimeout(() => {
            if (!isListeningRef.current && !isThinkingRef.current && !isSpeakingRef.current) {
              startListening();
            }
          }, 850);
        }
      };

      utterance.onerror = (e) => {
        console.error("SpeechSynthesis error:", e);
        setIsSpeaking(false);
        if (handsFreeRef.current) {
          setTimeout(() => {
            if (!isListeningRef.current && !isThinkingRef.current) startListening();
          }, 1200);
        }
      };

      // Check if response contains alarms, warnings, or danger words to play a rapid ping beforehand
      const hasAlarm = /احذر|انتبه|خطر|عائق|عقبة|توقف|تجنب|اصطدام/.test(text);
      if (hasAlarm) {
        playChime("alarm");
        if ("vibrate" in navigator) {
          try { navigator.vibrate([150, 80, 150, 80, 250]); } catch (vErr) {}
        }
        // Small margin delay to let alarm sound finish playing before speaking
        setTimeout(() => {
          window.speechSynthesis.speak(utterance);
        }, 700);
      } else {
        window.speechSynthesis.speak(utterance);
      }

    } catch (err: any) {
      console.error("Error in synthesis playback:", err);
      setIsSpeaking(false);
    }
  }, [onAddLog, playChime]);

  // Main HTTP interaction payload logic querying server-side Gemini
  const queryGeminiModel = useCallback(async (userPromptText: string) => {
    setIsThinking(true);
    setRecognitionError(null);
    onAddLog({ message: `صوت: جاري تحليل السؤال "${userPromptText}" واستشارة المساعد...`, type: "info" });

    // Capture visual snapshot if road cam is active
    const streamActive = document.getElementById("camera-video") !== null;
    const jpegBase64 = streamActive ? captureFrameJpeg() : null;

    if (jpegBase64) {
      onAddLog({ message: "تم إلغاط لقطة فورية من كاميرا الطريق لتمكين الرؤية عند الموديل.", type: "success" });
    }

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: userPromptText,
          image: jpegBase64,
          // Sync existing context
          history: chatHistoryRef.current
        }),
      });

      const data = await response.json();
      setIsThinking(false);

      if (!response.ok || data.error) {
        throw new Error(data.fallback || data.error || "خطأ غير معروف في الاتصال بالشبكة.");
      }

      const rawReply = data.text;
      setAssistantReply(rawReply);
      playChime("success");

      // Log to screen console
      onAddLog({ message: `صوت بصيرة: ${rawReply}`, type: "success" });

      // Append exchange to history
      const freshHistory: ChatMessage[] = [
        ...chatHistoryRef.current,
        { role: "user", text: userPromptText },
        { role: "model", text: rawReply }
      ];
      setChatHistory(freshHistory.slice(-20)); // Keep last 20 frames

      // Speak answer out loud
      speakVoiceOutput(rawReply);

    } catch (err: any) {
      console.error("Gemini Endpoint Call Failed:", err);
      setIsThinking(false);
      const errLabel = err.message || "عذراً، تعذر الوصول لمساعد بصيرة بالذكاء الاصطناعي الآن. يرجى تكرار المحاولة.";
      setRecognitionError(errLabel);
      playChime("error");
      onAddLog({ message: `فشل مساعد الصوت: ${errLabel}`, type: "danger" });
      speakVoiceOutput(errLabel);
    }
  }, [captureFrameJpeg, playChime, onAddLog, speakVoiceOutput]);

  // Initializes SpeechRecognition engine
  const startListening = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setRecognitionError("متصفحك لا يدعم ميزة التعرف على الصوت. يرجى استخدام متصفح Chrome أو Safari.");
      playChime("error");
      return;
    }

    // Cancel any current speaking so recognition is clean
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);

    try {
      // Clean previous recognition instance
      if (recognitionRef.current) {
        try { recognitionRef.current.abort(); } catch(e) {}
      }

      const recNode = new SpeechRecognition();
      recNode.lang = "ar-SA"; // Arabic Speech Translation input
      recNode.continuous = false;
      recNode.interimResults = false;
      recNode.maxAlternatives = 1;

      recNode.onstart = () => {
        setIsListening(true);
        setTranscript("");
        setRecognitionError(null);
        playChime("start");
        onAddLog({ message: "صوت: جاري الاستماع لنطاق صوتك بالكامل...", type: "info" });
      };

      recNode.onresult = (e: any) => {
        const resultString = e.results[0][0].transcript;
        if (resultString) {
          const cleanTxt = resultString.trim();
          setTranscript(cleanTxt);
          queryGeminiModel(cleanTxt);
        }
      };

      recNode.onerror = (e: any) => {
        console.warn("SpeechRec error event:", e.error);
        setIsListening(false);
        if (e.error !== "no-speech") {
          setRecognitionError(`ارتباك في التقاط الصوت: ${e.error}`);
          onAddLog({ message: `فشل التقاط الصوت: ${e.error}`, type: "warn" });
          playChime("error");
        } else {
          // If simply No Speech was spoken, and Hands-free mode is checked, restart automatically
          if (handsFreeRef.current) {
            setTimeout(() => {
              if (!isSpeakingRef.current && !isListeningRef.current && !isThinkingRef.current) {
                startListening();
              }
            }, 600);
          }
        }
      };

      recNode.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recNode;
      recNode.start();

    } catch (err: any) {
      console.error("Failed starting speech recognition engine:", err);
      setIsListening(false);
      setRecognitionError("تعذر تفعيل الميكروفون حالياً.");
    }
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {}
    }
    setIsListening(false);
  };

  const toggleHandsFree = () => {
    const nextVal = !handsFree;
    setHandsFree(nextVal);
    localStorage.setItem("basira_handsfree_enabled", String(nextVal));
    
    // Vocalize status
    const statusMsg = nextVal 
      ? "تم تفعيل المحادثة المستمرة التلقائية. سأستمع إليك تلقائياً بعد كل إجابة دون الحاجة لضغط الزر."
      : "تم إيقاف المحادثة المستمرة. يمكنك التحدث بالنقر على الزر يدوياً.";
    
    onAddLog({ message: `ميزة المحادثة المفتوحة: ${nextVal ? 'مفعلة' : 'معطلة'}`, type: "info" });
    speakVoiceOutput(statusMsg);
  };

  // Safe release on component unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try { recognitionRef.current.abort(); } catch(e) {}
      }
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  return (
    <div className={`p-6 rounded-3xl border transition-all shadow-xl flex flex-col items-center justify-between text-center relative overflow-hidden ${
      config.highContrast 
        ? "bg-black border-yellow-400 text-white" 
        : "bg-zinc-900/90 border-zinc-800 text-zinc-200"
    }`}>
      
      {/* Visual background ambient aura reflecting vocal states */}
      <div className={`absolute -right-36 -top-36 w-72 h-72 rounded-full blur-3xl opacity-10 transition-all pointer-events-none ${
        isListening 
          ? "bg-red-500 animate-pulse" 
          : isThinking 
          ? "bg-amber-400" 
          : isSpeaking 
          ? "bg-emerald-500 animate-pulse" 
          : "bg-purple-600"
      }`} />

      {/* Decorative Brand Top */}
      <div className="w-full flex items-center justify-between border-b border-zinc-800 pb-4 mb-5">
        <div className="flex items-center gap-2">
          <div className={`p-1.5 rounded-lg ${config.highContrast ? 'bg-yellow-400 text-black' : 'bg-emerald-500/10 text-emerald-400'}`}>
            <Sparkles className="w-4 h-4" />
          </div>
          <span className="text-xs font-bold tracking-wide">الرفيق الصوتي الذكي (ChatGPT Voice)</span>
        </div>
        <button
          onClick={() => {
            setChatHistory([]);
            setTranscript("");
            setAssistantReply("");
            onAddLog({ message: "تمت إعادة تعيين محادثة بصيرة الصوتية بالكامل.", type: "info" });
            speakVoiceOutput("تم تصفير المحادثة وجاهز لتبادل أطراف الحديث معك.");
          }}
          className={`px-2.5 py-1 rounded-lg text-[10px] font-black tracking-tight cursor-pointer hover:scale-105 transition-all outline-none border ${
            config.highContrast 
              ? "bg-black border-yellow-400 text-yellow-400 hover:bg-yellow-400 hover:text-black" 
              : "bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:text-zinc-200"
          }`}
          title="مسح ذاكرة المحادثة"
        >
          <div className="flex items-center gap-1">
            <RefreshCw className="w-2.5 h-2.5" />
            تصفير المحادثة
          </div>
        </button>
      </div>

      {/* Central Visual soundwave anim with custom indicators */}
      <div className="w-full py-4 flex flex-col items-center justify-center space-y-4">
        
        {/* Visual Wave bars when capturing or speaking */}
        <div className="h-16 flex items-center justify-center gap-1.5 min-w-[120px]">
          {isListening ? (
            // Red listening micro bars
            [1, 2, 3, 4, 3, 2, 1, 2, 3, 4, 2].map((val, idx) => (
              <motion.div
                key={`lis-${idx}`}
                className="w-1 rounded-sm bg-red-500"
                animate={{ height: [12, val * 10, 12] }}
                transition={{ repeat: Infinity, duration: 0.6 + idx * 0.05, ease: "easeInOut" }}
              />
            ))
          ) : isThinking ? (
            // Spinner indicator
            <Loader2 className="w-10 h-10 text-amber-400 animate-spin" />
          ) : isSpeaking ? (
            // Active smooth speech voice waves
            [2, 4, 6, 8, 10, 8, 6, 4, 2].map((val, idx) => (
              <motion.div
                key={`spk-${idx}`}
                className="w-1.5 rounded-sm bg-emerald-400"
                animate={{ height: [10, val * 4, 10] }}
                transition={{ repeat: Infinity, duration: 0.5 + idx * 0.04, ease: "easeInOut" }}
              />
            ))
          ) : (
            // Centered glowing idle pulse dot
            <motion.div 
              animate={{ scale: [1, 1.2, 1] }}
              transition={{ repeat: Infinity, duration: 2 }}
              className={`w-6 h-6 rounded-full flex items-center justify-center ${
                config.highContrast ? 'bg-yellow-400/20 text-yellow-500' : 'bg-emerald-500/10 text-emerald-400'
              }`}
            >
              <Sparkle className="w-3 h-3 animate-spin duration-3000" />
            </motion.div>
          )}
        </div>

        {/* Informational Human-friendly vocal status label */}
        <div className="space-y-1">
          <p className="text-sm font-bold">
            {isListening ? (
              <span className="text-red-400 animate-pulse">تحدث الآن... أنا أستمع إليك</span>
            ) : isThinking ? (
              <span className="text-amber-400">يرى ويفكر... جاري معالجة الكاميرا والصوت</span>
            ) : isSpeaking ? (
              <span className="text-emerald-400 flex items-center gap-1 justify-center">
                <Volume2 className="w-4 h-4 animate-bounce" />
                يتحدث حالياً...
              </span>
            ) : (
              <span className="text-zinc-400">بصيرة في وضع الاستعداد الصوتي</span>
            )}
          </p>

          <p className="text-[10px] text-zinc-500 font-mono px-4 h-5 truncate">
            {transcript ? `التقطت: "${transcript}"` : "اضغط للبدء، جرب التحدث بـ: 'ماذا يوجد قدامي؟'"}
          </p>
        </div>
      </div>

      {/* GIANT ROUND VOICE CHAT ACTION BUTTON */}
      <div className="my-5 relative flex items-center justify-center">
        
        {/* Double animated halo rings behind active mic */}
        {isListening && (
          <>
            <div className="absolute inset-x-0 w-28 h-28 rounded-full bg-red-500/10 animate-ping" />
            <div className="absolute inset-x-0 w-24 h-24 rounded-full bg-red-500/20 animate-pulse" />
          </>
        )}
        {isSpeaking && (
          <div className="absolute inset-x-0 w-24 h-24 rounded-full bg-emerald-500/10 animate-ping" />
        )}

        <button
          id="giant-voice-gpt-btn"
          onClick={isListening ? stopListening : startListening}
          className={`w-20 h-20 rounded-full flex items-center justify-center cursor-pointer outline-none focus:ring-8 active:scale-95 transition-all outline-none z-10 p-2 shadow-2xl border-4 ${
            isListening
              ? "bg-red-600 border-red-500 focus:ring-red-500/40 text-white"
              : isThinking
              ? "bg-amber-600 border-amber-500 focus:ring-amber-500/40 text-black animate-pulse"
              : isSpeaking
              ? "bg-emerald-600 border-emerald-500 focus:ring-emerald-500/40 text-white"
              : config.highContrast
              ? "bg-yellow-400 border-yellow-500 text-black font-black focus:ring-yellow-300"
              : "bg-zinc-850 hover:bg-zinc-800 text-emerald-400 hover:text-emerald-350 border-zinc-750 hover:border-emerald-500/30 focus:ring-emerald-500/20"
          }`}
          aria-label={isListening ? "إيقاف الاستماع لصوتك" : "البدء بالتحدث مع مساعد بصيرة الذكي بالصوت"}
          aria-pressed={isListening}
        >
          {isListening ? (
            <MicOff className="w-9 h-9 animate-pulse" />
          ) : (
            <Mic className="w-9 h-9" />
          )}
        </button>
      </div>

      {/* REVELATION SUBELEMENT BOX (Output text for screen readers or standard inspection) */}
      <AnimatePresence>
        {(assistantReply || recognitionError) && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="w-full mt-4"
          >
            <div className={`p-4 rounded-2xl text-xs text-right leading-relaxed border ${
              recognitionError
                ? "bg-red-950/30 border-red-800 text-red-200"
                : config.highContrast
                ? "bg-black border-yellow-400 text-white"
                : "bg-zinc-950/60 border-zinc-900 text-zinc-300"
            }`}>
              {recognitionError ? (
                <p className="flex items-start gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                  <span>{recognitionError}</span>
                </p>
              ) : (
                <div className="space-y-1">
                  <div className="text-[10px] text-zinc-500 font-bold mb-1 flex items-center justify-between">
                    <span>بصيرة:</span>
                    {isSpeaking && <span className="text-emerald-500 animate-pulse">● جاري النطق صوتياً...</span>}
                  </div>
                  <p className="text-zinc-200 font-medium md:text-sm">{assistantReply}</p>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* TACTILE HANDS-FREE AUTOMATED SPEECH TOGGLE SWITCH (Extremely crucial for blind UX) */}
      <div className={`w-full mt-5 pt-4 border-t border-zinc-800/60 flex items-center justify-between`}>
        <div className="text-right">
          <label 
            htmlFor="hands-free-toggle" 
            className="text-xs font-bold text-zinc-300 block cursor-pointer select-none"
          >
            محادثة فورية مفتوحة ومستمرة
          </label>
          <span className="text-[10px] text-zinc-500 block">يرصد ويتكلم ويسمعك تلقائياً (كراديو مباشر)</span>
        </div>
        
        <button
          id="hands-free-toggle"
          onClick={toggleHandsFree}
          className={`w-14 h-8 rounded-full p-1 transition-colors duration-350 cursor-pointer outline-none ${
            handsFree 
              ? config.highContrast ? "bg-yellow-400" : "bg-emerald-600"
              : "bg-zinc-800"
          }`}
          role="switch"
          aria-checked={handsFree}
          aria-label="تفعيل أو إلغاء المحادثة الفورية المفتوحة المستمرة"
        >
          <div className={`w-6 h-6 rounded-full bg-white shadow-md transform transition-transform duration-350 ${
            handsFree ? "translate-x-0" : "-translate-x-6"
          }`} />
        </button>
      </div>

    </div>
  );
}
