import { useState, useEffect, useCallback } from 'react';
import { AppConfig, DetectedObject, SystemLog, AppMode } from './types';
import CameraStream from './components/CameraStream';
import VoiceAssistant from './components/VoiceAssistant';
import A11ySettings from './components/A11ySettings';
import DevDashboard from './components/DevDashboard';
import { feedbackService } from './utils/feedback';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Eye, 
  Terminal, 
  Smartphone, 
  HelpCircle, 
  Sliders, 
  ShieldCheck, 
  Volume2, 
  VolumeX, 
  Flame, 
  Info,
  Mic,
  Activity,
  HeartHandshake
} from 'lucide-react';

export default function App() {
  // App primary configuration
  const [config, setConfig] = useState<AppConfig>({
    speechEnabled: true,
    vibrationEnabled: true,
    minConfidence: 0.5,
    speechRate: 1.0,
    vibrationIntensity: 'normal',
    detectionInterval: 300,
    highContrast: false,
    speakPosition: true,
    speakDistance: true
  });

  const [detections, setDetections] = useState<DetectedObject[]>([]);
  const [logs, setLogs] = useState<SystemLog[]>([]);
  const [isModelReady, setIsModelReady] = useState<boolean>(false);
  const [appMode, setAppMode] = useState<AppMode>('blind');
  const [showVisuals, setShowVisuals] = useState<boolean>(true);
  const [showHelp, setShowHelp] = useState<boolean>(false);

  // Helper function to append developer telemetry logs
  const addLog = useCallback((log: Omit<SystemLog, 'id' | 'timestamp'>) => {
    const freshLog: SystemLog = {
      ...log,
      id: Math.random().toString(36).substring(2, 9),
      timestamp: new Date().toLocaleTimeString('ar-EG', { hour12: false })
    };
    setLogs(prev => [...prev.slice(-90), freshLog]); // Keep last 90 logs
  }, []);

  // Set up model-ready and welcome speech
  useEffect(() => {
    addLog({ message: 'تطبيق بصيرة - تم تحميل نموذج الرؤية بنجاح في متصفحك.', type: 'success' });
    
    // Welcome vocal speech greeting
    const welcomeTimeout = setTimeout(() => {
      feedbackService.speak(
        'مرحباً بك في تطبيق بصيرة الموجه الفوري الذكي. النظام مجهز لتأمين حركتك بالصوت والاهتزاز الذكي.',
        1.0
      );
    }, 1500);

    return () => {
      clearTimeout(welcomeTimeout);
      feedbackService.stopAll();
    };
  }, [addLog]);

  // Clean trigger voice response loop when configuration updates
  useEffect(() => {
    if (!config.speechEnabled || !config.vibrationEnabled) {
      if (!config.speechEnabled && !config.vibrationEnabled) {
        feedbackService.stopAll();
      }
    }
  }, [config.speechEnabled, config.vibrationEnabled]);

  // Dynamic navigational commands loop
  useEffect(() => {
    if (isModelReady) {
      feedbackService.triggerNavGuidance(detections, config);
    }
  }, [detections, config, isModelReady]);

  // Primary manual sweep of camera focus - Speaks current scene overview.
  const handleAnnounceScene = useCallback(() => {
    if (!isModelReady) {
      feedbackService.speak('برجاء الانتظار حتى يكتمل تحميل نظام الذكاء الاصطناعي.', config.speechRate, true);
      return;
    }
    
    if (detections.length === 0) {
      feedbackService.speak('الطريق خالٍ أمامك تماماً في حدود الكاميرا الرصدية.', config.speechRate, true);
      addLog({ message: 'استعلام يدوي: لم يتم تحديد أي عوائق في الطريق.', type: 'info' });
      return;
    }

    // Build collective sentence of obstacles
    const dangerItems = detections.filter(d => d.proximity === 'danger');
    const warningItems = detections.filter(d => d.proximity === 'warning');
    const safeItems = detections.filter(d => d.proximity === 'safe');

    let responseStr = '';

    if (dangerItems.length > 0) {
      const names = dangerItems.map(d => d.arabicLabel).join(' و ');
      responseStr += `احذر! هنالك ${names} في حالة اقتراب شديدة جداً. `;
    }

    if (warningItems.length > 0) {
      const names = warningItems.map(d => d.arabicLabel).join(' و ');
      responseStr += `هنالك ${names} يقترب أمامك. `;
    }

    if (safeItems.length > 0 && responseStr === '') {
      const names = safeItems.map(d => d.arabicLabel).join(' و ');
      responseStr += `يوجد ${names} على بعد مسافة آمنة. `;
    }

    feedbackService.speak(responseStr, config.speechRate, true);
    addLog({ message: `موجز صوتي مكثف: ${responseStr}`, type: 'success' });
  }, [detections, isModelReady, config.speechRate, addLog]);

  // Toggle app operational mode
  const handleSetMode = (mode: AppMode) => {
    setAppMode(mode);
    const audioLabel = mode === 'blind' 
      ? 'تم الانتقال لوضع الكفيف البسيط، بأزرار لمس وتنبيهات ضخمة.' 
      : 'تم الانتقال للوحة المطور والتحليل البصري.';
    feedbackService.speak(audioLabel, config.speechRate, true);
    addLog({ message: `تم تفعيل واجهة: ${mode === 'blind' ? 'المستخدم الكفيف' : 'تحليل المطور'}`, type: 'info' });
  };

  return (
    <div className={`min-h-screen flex flex-col font-sans transition-colors duration-200 ${
      config.highContrast ? 'bg-black text-white' : 'bg-zinc-950 text-zinc-100'
    }`} dir="rtl">
      
      {/* Top Main Navigation Header */}
      <header className={`border-b ${
        config.highContrast ? 'border-yellow-400 bg-black' : 'bg-zinc-900/80 border-zinc-800 backdrop-blur-md'
      } py-4 px-6 sticky top-0 z-50`}>
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          
          {/* Logo and App Title */}
          <div className="flex items-center gap-3">
            <div className={`p-2.5 rounded-xl ${
              config.highContrast 
                ? 'bg-yellow-400 text-black border-2 border-yellow-500' 
                : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
            }`}>
              <Eye className="w-7 h-7 animate-pulse" />
            </div>
            <div className="text-right">
              <h1 id="app-title" className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
                بصيرة <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-400 border border-zinc-700">العين الرقمية</span>
              </h1>
              <p className="text-xs text-zinc-400 mt-1">الموجه الفوري الذكي للمكفوفين وضعاف البصر بـ AI</p>
            </div>
          </div>

          {/* Interactive Mode selectors */}
          <div className="flex bg-zinc-950/80 p-1.5 rounded-xl border border-zinc-800 shrink-0 select-none">
            
            <button
              id="mode-developer-tab"
              onClick={() => handleSetMode('developer')}
              className={`py-2 px-4 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                appMode === 'developer'
                  ? config.highContrast
                    ? 'bg-yellow-400 text-black font-extrabold'
                    : 'bg-zinc-800 text-zinc-100 border border-zinc-700'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              لوحة المطور والتحليل
            </button>

            <button
              id="mode-blind-tab"
              onClick={() => handleSetMode('blind')}
              className={`py-2 px-4 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                appMode === 'blind'
                  ? config.highContrast
                    ? 'bg-yellow-400 text-black font-extrabold'
                    : 'bg-emerald-600 text-white'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              تجربة الكفيف والأزرار الضخمة
            </button>

          </div>

          {/* Help Info Button */}
          <button
            id="help-toggle-btn"
            onClick={() => setShowHelp(!showHelp)}
            className="p-2 rounded-xl text-zinc-400 hover:text-zinc-200 bg-zinc-900 border border-zinc-800 cursor-pointer outline-none hover:bg-zinc-800 transition-colors"
            title="تعليمات الاستخدام وإمكانية الوصول"
            aria-label="تعليمات الاستخدام وإمكانية الوصول"
          >
            <HelpCircle className="w-5 h-5" />
          </button>

        </div>
      </header>

      {/* Main Container Wrapper */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 space-y-8">
        
        {/* Help Panel Details */}
        <AnimatePresence>
          {showHelp && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className={`p-5 rounded-2xl border mb-6 ${
                config.highContrast 
                  ? 'border-yellow-400 bg-black text-white' 
                  : 'bg-zinc-900/55 border-zinc-800 text-zinc-300 leading-relaxed'
              }`}>
                <h3 className="text-base font-bold text-zinc-200 mb-3 flex items-center gap-1.5 justify-start">
                  <Info className="w-4 h-4 text-emerald-400" />
                  دليل الاستخدام السريع وتسهيل حركتك مع بصيرة:
                </h3>
                <ul className="text-xs space-y-2 list-disc list-inside text-right pr-2">
                  <li><strong>التصميم متوافق بالكامل</strong> مع قارئات الشاشة مثل Talkback و VoiceOver لتوجيه المكفوفين بشكل مثالي.</li>
                  <li><strong>كبسة المسح المكثف الكبيرة</strong> بقالب الكفيف تتيح لك نطق جميع الأجسام المتواجدة في بيئتك دفعة واحدة.</li>
                  <li><strong>اهتزازات الهاتف التنبيهية المتسارعة</strong> تشتد بزيادة قرب الأجسام للتوضيح الحسي والحركي من غير تشتيت.</li>
                  <li><strong>البث محلي بالكامل</strong>، لا يحتاج لبيانات الإنترنت بعد تشغيله لأول مرة تفادياً لانقطاع الشبكات وضمان الخصوصية.</li>
                </ul>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Dynamic Mode Layout Loader */}
        <AnimatePresence mode="wait">
          
          {appMode === 'blind' ? (
            
            // BLIND VIEW (Highly accessible, large panels, self-voicing, ultra-tactile)
            <motion.div
              key="blind-view"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className="space-y-6"
            >
              {/* Dynamic Status Display Box */}
              <div className={`p-6 rounded-2xl border text-center relative overflow-hidden transition-all ${
                detections.some(d => d.proximity === 'danger')
                  ? 'bg-red-950/40 border-red-500/70 text-red-200'
                  : detections.some(d => d.proximity === 'warning')
                  ? 'bg-amber-950/40 border-amber-600 text-amber-200'
                  : config.highContrast
                  ? 'bg-black border-yellow-400 text-white'
                  : 'bg-zinc-900 border-zinc-800'
              }`}>
                
                {/* Accent Background light reflecting current severity status */}
                <div className={`absolute inset-0 opacity-20 transition-all pointer-events-none ${
                  detections.some(d => d.proximity === 'danger')
                    ? 'bg-red-600 pulse-indicator'
                    : detections.some(d => d.proximity === 'warning')
                    ? 'bg-amber-600'
                    : 'bg-emerald-600'
                }`} />

                <div className="relative z-10 flex flex-col items-center space-y-3">
                  <span className="text-xs font-bold text-zinc-400 uppercase tracking-widest">مؤشر أمان الطريق الحالي</span>
                  <p id="tactile-status" className="text-xl md:text-3xl font-extrabold flex items-center gap-3">
                    {detections.some(d => d.proximity === 'danger') ? (
                      <span className="text-red-400">انتبه! عوائق خطيرة ومقربة جداً أمامك!</span>
                    ) : detections.some(d => d.proximity === 'warning') ? (
                      <span className="text-amber-400">تحذير! عقبات بدأت تقترب من مسارك</span>
                    ) : (
                      <span className="text-emerald-400">الطريق سالك وآمن بأمان الله</span>
                    )}
                  </p>
                  <p className="text-xs text-zinc-400 mt-2">
                    {detections.length > 0 
                      ? `تم تحديد ${detections.length} أجسام تحيط بك في مجال الكاميرا` 
                      : 'لا توجد أجسام مقربة حالياً - تحرك بحذر'}
                  </p>
                </div>
              </div>

              {/* غرفة المحادثة الصوتية الذكية المفتوحة للرفيق الذكي بصيرة */}
              <div className="w-full">
                <VoiceAssistant config={config} onAddLog={addLog} />
              </div>

              {/* TWO GIANT TACTILE BUTTONS for blind users */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 select-none">
                
                {/* 1. Giant Speak Status Button */}
                <button
                  id="giant-speak-status-btn"
                  onClick={handleAnnounceScene}
                  className={`py-12 px-6 rounded-3xl border text-center flex flex-col items-center justify-center space-y-4 cursor-pointer outline-none focus:ring-8 active:scale-95 transition-all select-none ${
                    config.highContrast
                      ? 'bg-yellow-400 text-black border-yellow-500 font-black text-2xl focus:ring-yellow-300'
                      : 'bg-gradient-to-br from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 text-white border-emerald-500 focus:ring-emerald-500/50 shadow-2xl'
                  }`}
                  aria-label="مسح الأجسام المحيطة ونطق الحالة صوتياً"
                >
                  <Mic className="w-14 h-14 animate-bounce" />
                  <div className="space-y-1">
                    <span className="text-2xl font-black block">قراءة حالة الطريق الآن</span>
                    <span className={`text-xs block ${config.highContrast ? 'text-black' : 'text-emerald-250'}`}>انقر هنا لقراءة قائمة الأجسام المحيطة بك</span>
                  </div>
                </button>

                {/* 2. Giant Live Camera Feed Box */}
                <div className="flex flex-col space-y-2">
                  <CameraStream
                    config={config}
                    onDetections={setDetections}
                    onAddLog={addLog}
                    isModelReady={isModelReady}
                    setIsModelReady={setIsModelReady}
                    showVisuals={showVisuals}
                  />
                </div>

              </div>

            </motion.div>

          ) : (
            
            // DEVELOPER VIEW (Telemetry, code charts, console records, live canvas thresholds)
            <motion.div
              key="developer-view"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className="space-y-8"
            >
              {/* Layout split: Stream section + Dashboard metrics */}
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-stretch">
                
                {/* Left side: Main Camera frame container */}
                <div className="xl:col-span-2 flex flex-col space-y-4">
                  <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 flex flex-col space-y-3">
                    <h2 className="text-lg font-bold text-zinc-100 flex items-center justify-between">
                      <span className="text-xs px-2.5 py-1 rounded bg-zinc-800 text-zinc-400 border border-zinc-700 font-mono">
                        TensorFlow Browser Model
                      </span>
                      بث الكاميرا والذكاء الاصطناعي
                    </h2>
                    <CameraStream
                      config={config}
                      onDetections={setDetections}
                      onAddLog={addLog}
                      isModelReady={isModelReady}
                      setIsModelReady={setIsModelReady}
                      showVisuals={showVisuals}
                    />
                  </div>
                </div>

                {/* Right side: Developer diagnostics Quick Status card */}
                <div className="bg-zinc-900/40 border border-zinc-850 p-6 rounded-3xl flex flex-col justify-between space-y-4">
                  <div className="space-y-4">
                    <h3 className="text-base font-bold text-zinc-200 border-b border-zinc-800 pb-3 flex items-center justify-between">
                      <Activity className="w-5 h-5 text-emerald-400" />
                      إحصاءات النظام البرمجي
                    </h3>

                    <div className="space-y-3 text-sm">
                      <div className="flex justify-between p-2 bg-zinc-950/30 rounded-lg">
                        <span className="font-mono text-emerald-400 font-bold">{isModelReady ? 'جاهز (Ready)' : 'معلق (Pending)'}</span>
                        <span className="text-zinc-400">حالة محرك COCO-SSD:</span>
                      </div>

                      <div className="flex justify-between p-2 bg-zinc-950/30 rounded-lg">
                        <span className="font-mono text-emerald-400 font-bold">{detections.length}</span>
                        <span className="text-zinc-400">إجمالي الأجسام المرصودة:</span>
                      </div>

                      <div className="flex justify-between p-2 bg-zinc-950/30 rounded-lg">
                        <span className="font-mono text-amber-500 font-bold">
                          {detections.some(d => d.proximity === 'danger') ? 'حرج (Danger)' : detections.some(d => d.proximity === 'warning') ? 'تحذيري (Warning)' : 'آمن (Safe)'}
                        </span>
                        <span className="text-zinc-400">مستوى الخطورة الحالي:</span>
                      </div>
                    </div>
                  </div>

                  {/* Manual testing action */}
                  <button
                    id="manual-test-speech-btn"
                    onClick={handleAnnounceScene}
                    className="w-full py-3 bg-zinc-800 hover:bg-zinc-750 text-emerald-400 border border-zinc-700 hover:border-emerald-500/30 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-md flex items-center justify-center gap-2"
                  >
                    <Volume2 className="w-4 h-4 animate-bounce" />
                    اختبار توليد التنبيه الصوتي يدوياً
                  </button>
                </div>

              </div>

              {/* غرفة المحادثة الصوتية الذكية المفتوحة للرفيق الذكي بصيرة */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2">
                  <VoiceAssistant config={config} onAddLog={addLog} />
                </div>
                <div className="bg-zinc-900 border border-zinc-805 p-6 rounded-3xl flex flex-col justify-center text-center space-y-4 text-zinc-400">
                  <h3 className="text-zinc-200 mt-2 font-bold text-sm">مستشار الرؤية والحديث</h3>
                  <p className="text-xs leading-relaxed">يرتبط نظام الصوت المباشر في بصيرة بكاميرا الملاحة، حيث يمرر اللقطات دورياً لنموذج الذكاء الاصطناعي لتحليل أي عوائق في مسار حركتك أو وصف المحيط والاستجابة لأسئلتك بكل يسر ومحبة.</p>
                </div>
              </div>

              {/* Developer Real-Time Interactive logs / terminal controls */}
              <DevDashboard
                config={config}
                detections={detections}
                logs={logs}
                onClearLogs={() => setLogs([])}
                configChange={setConfig}
                showVisuals={showVisuals}
                setShowVisuals={setShowVisuals}
              />

            </motion.div>

          )}

        </AnimatePresence>

        {/* Global Accessibility Settings Section */}
        <A11ySettings
          config={config}
          onChange={setConfig}
          logsCount={logs.length}
        />

      </main>

      {/* Elegant Aesthetic Page Footer with Human Creator details */}
      <footer className={`mt-auto border-t py-6 text-center text-xs ${
        config.highContrast ? 'border-yellow-400 bg-black text-white' : 'bg-transparent border-zinc-900 text-zinc-500'
      }`}>
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="flex items-center gap-1 justify-center">
            تطبيق بصيرة متوفر كـ PWA مع تشفير آمن لخصوصية الكاميرا والموقع
          </p>
          <p className="font-semibold flex items-center gap-1">
            صنع لدعم ذوي الهمم وضعاف البصر 
            <HeartHandshake className="w-4 h-4 text-emerald-500 inline" />
          </p>
        </div>
      </footer>

    </div>
  );
}
