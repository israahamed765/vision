import { AppConfig } from '../types';
import { Volume2, VolumeX, Eye, Flame, ShieldAlert, Speech, Gauge, Sparkles } from 'lucide-react';
import { feedbackService } from '../utils/feedback';

interface A11ySettingsProps {
  config: AppConfig;
  onChange: (updated: AppConfig) => void;
  logsCount: number;
}

export default function A11ySettings({ config, onChange, logsCount }: A11ySettingsProps) {
  
  const handleToggleSpeech = () => {
    const nextValue = !config.speechEnabled;
    onChange({ ...config, speechEnabled: nextValue });
    if (nextValue) {
      feedbackService.speak('تم تفعيل التوجيه الصوتي الذكي.', config.speechRate, true);
    } else {
      feedbackService.speak('تم إيقاف الصوت.', config.speechRate, true);
    }
  };

  const handleToggleVibration = () => {
    const nextValue = !config.vibrationEnabled;
    onChange({ ...config, vibrationEnabled: nextValue });
    if (config.speechEnabled) {
      feedbackService.speak(
        nextValue ? 'تم تشغيل الاهتزازات التنبيهية.' : 'تم إيقاف الاهتزاز.',
        config.speechRate,
        true
      );
    }
    // Buzz briefly to confirm
    if (nextValue && 'vibrate' in navigator) {
      try { navigator.vibrate(200); } catch(e) {}
    }
  };

  const handleChangeRate = (rate: number) => {
    onChange({ ...config, speechRate: rate });
    if (config.speechEnabled) {
      feedbackService.speak(`تم ضبط سرعة الصوت على ${rate === 1 ? 'العادية' : rate > 1 ? 'سريعة' : 'بطيئة'}.`, rate, true);
    }
  };

  const handleChangeIntensity = (intensity: 'soft' | 'normal' | 'strong') => {
    onChange({ ...config, vibrationIntensity: intensity });
    
    // Vocal feedback
    if (config.speechEnabled) {
      const texts = { soft: 'ضعيف', normal: 'متوسط', strong: 'قوي' };
      feedbackService.speak(`تم ضبط قوة الاهتزاز على ميزة ${texts[intensity]}.`, config.speechRate, true);
    }

    // Vibration confirmation
    if ('vibrate' in navigator) {
      const durations = { soft: 80, normal: 200, strong: 400 };
      try { navigator.vibrate(durations[intensity]); } catch(e) {}
    }
  };

  const handleToggleContrast = () => {
    const nextValue = !config.highContrast;
    onChange({ ...config, highContrast: nextValue });
    if (config.speechEnabled) {
      feedbackService.speak(
        nextValue ? 'تم تفعيل التباين العالي للألوان.' : 'تم العودة للألوان العادية.',
        config.speechRate,
        true
      );
    }
  };

  const handleToggleSpeakPosition = () => {
    const nextValue = !config.speakPosition;
    onChange({ ...config, speakPosition: nextValue });
    if (config.speechEnabled) {
      feedbackService.speak(
        nextValue ? 'سيتم نطق اتجاه العوائق.' : 'تم إيقاف نطق الاتجاهات.',
        config.speechRate,
        true
      );
    }
  };

  return (
    <div id="settings-panel" className={`p-6 rounded-2xl border transition-all ${
      config.highContrast 
        ? 'bg-black text-white border-yellow-400' 
        : 'bg-zinc-900/90 text-zinc-100 border-zinc-800 backdrop-blur-md'
    }`}>
      <div className="flex items-center justify-between mb-6 border-b pb-4 border-zinc-800">
        <div>
          <h2 id="settings-title" className="text-xl md:text-2xl font-bold tracking-tight text-right flex items-center gap-2 justify-end">
            <span className={config.highContrast ? 'text-yellow-400' : 'text-emerald-400'}>خيارات وإعدادات الوصول</span>
            <Eye className="w-6 h-6" />
          </h2>
          <p className="text-xs text-zinc-400 text-right mt-1">تخصيص مساعد بصيرة الصوتي والحسي ليناسب احتياجاتك</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Voice and Auditory Preferences */}
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-zinc-400 text-right border-r-2 border-zinc-700 pr-2">التوجيه الصوتي الذكي</h3>
          
          {/* Voice Switch Button */}
          <button
            id="toggle-speech-btn"
            onClick={handleToggleSpeech}
            className={`w-full py-4 px-4 rounded-xl flex items-center justify-between font-bold text-lg transition-all border outline-none cursor-pointer focus:ring-4 ${
              config.speechEnabled
                ? config.highContrast
                  ? 'bg-yellow-400 text-black border-yellow-400 focus:ring-yellow-300'
                  : 'bg-emerald-600 text-white border-emerald-500 focus:ring-emerald-500/50 hover:bg-emerald-500'
                : 'bg-zinc-800 text-zinc-400 border-zinc-700 hover:bg-zinc-700 focus:ring-zinc-600'
            }`}
            aria-label={config.speechEnabled ? "إيقاف التوجيه الصوتي" : "تشغيل التوجيه الصوتي"}
          >
            <div className="flex items-center gap-2">
              {config.speechEnabled ? <Volume2 className="w-5 h-5 animate-pulse" /> : <VolumeX className="w-5 h-5" />}
              <span>{config.speechEnabled ? 'مُفعّل' : 'مُعطّل'}</span>
            </div>
            <span className="text-right">التوجيه الصوتي</span>
          </button>

          {/* Speed settings - voice speak rate */}
          {config.speechEnabled && (
            <div className={`p-3 rounded-xl border ${config.highContrast ? 'border-yellow-400 bg-black' : 'border-zinc-800 bg-zinc-955'}`}>
              <span className="block text-right text-xs font-semibold mb-2 text-zinc-400 flex items-center justify-end gap-1">
                سرعة النطق الصوتي <Speech className="w-4 h-4" />
              </span>
              <div className="grid grid-cols-3 gap-2">
                {[0.8, 1.0, 1.3].map((rate) => (
                  <button
                    id={`btn-speech-rate-${rate.toString().replace('.', '-')}`}
                    key={rate}
                    onClick={() => handleChangeRate(rate)}
                    className={`py-2 rounded-lg text-sm font-bold border transition-all cursor-pointer ${
                      config.speechRate === rate
                        ? config.highContrast
                          ? 'bg-yellow-400 text-black border-yellow-450'
                          : 'bg-emerald-500/20 text-emerald-400 border-emerald-500'
                        : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-350'
                    }`}
                  >
                    {rate === 0.8 ? 'بطيء' : rate === 1.0 ? 'طبيعي' : 'سريع'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Speak Position Check Toggle */}
          <button
            id="toggle-speak-pos-btn"
            onClick={handleToggleSpeakPosition}
            className={`w-full py-3 px-4 rounded-xl flex items-center justify-between text-sm transition-all border cursor-pointer outline-none focus:ring-2 ${
              config.speakPosition
                ? config.highContrast
                  ? 'border-yellow-400 bg-black text-yellow-400 font-bold'
                  : 'border-zinc-700 bg-zinc-800 text-zinc-100 font-medium'
                : 'border-zinc-800 text-zinc-500 bg-transparent'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block animate-ping" style={{ opacity: config.speakPosition ? 1 : 0 }} />
            <span className="text-right">نطق الاتجاهات (مثل يمين/يسار)</span>
          </button>
        </div>

        {/* Haptic / Vibration Preferences */}
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-zinc-400 text-right border-r-2 border-zinc-700 pr-2">الاستجابة الحسية والاهتزاز</h3>
          
          {/* Vibration On/Off Button */}
          <button
            id="toggle-vibrate-btn"
            onClick={handleToggleVibration}
            className={`w-full py-4 px-4 rounded-xl flex items-center justify-between font-bold text-lg transition-all border outline-none cursor-pointer focus:ring-4 ${
              config.vibrationEnabled
                ? config.highContrast
                  ? 'bg-yellow-400 text-black border-yellow-400 focus:ring-yellow-300'
                  : 'bg-emerald-600 text-white border-emerald-500 focus:ring-emerald-500/50 hover:bg-emerald-500'
                : 'bg-zinc-800 text-zinc-400 border-zinc-700 hover:bg-zinc-700 focus:ring-zinc-600'
            }`}
            aria-label={config.vibrationEnabled ? "إيقاف الاهتزاز التنبيهي" : "تشغيل الاهتزاز التنبيهي"}
          >
            <div className="flex items-center gap-2">
              {config.vibrationEnabled ? <Flame className="w-5 h-5 animate-bounce text-yellow-200" /> : <ShieldAlert className="w-5 h-5 text-zinc-500" />}
              <span>{config.vibrationEnabled ? 'مُفعّل' : 'مُعطّل'}</span>
            </div>
            <span className="text-right">التنبيه بالاهتزازات المتسارعة</span>
          </button>

          {/* Vibration intensity */}
          {config.vibrationEnabled && (
            <div className={`p-3 rounded-xl border ${config.highContrast ? 'border-yellow-400 bg-black' : 'border-zinc-800 bg-zinc-955'}`}>
              <span className="block text-right text-xs font-semibold mb-2 text-zinc-400 flex items-center justify-end gap-1">
                كثافة وقوة الاهتزاز <Gauge className="w-4 h-4" />
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(['soft', 'normal', 'strong'] as const).map((intensity) => (
                  <button
                    id={`btn-vibrate-intensity-${intensity}`}
                    key={intensity}
                    onClick={() => handleChangeIntensity(intensity)}
                    className={`py-2 rounded-lg text-sm font-bold border transition-all cursor-pointer ${
                      config.vibrationIntensity === intensity
                        ? config.highContrast
                          ? 'bg-yellow-400 text-black border-yellow-450'
                          : 'bg-emerald-500/20 text-emerald-400 border-emerald-500'
                        : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-350'
                    }`}
                  >
                    {intensity === 'soft' ? 'خفيف' : intensity === 'normal' ? 'متوسط' : 'قوي'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Theme High Contrast Switch */}
          <button
            id="toggle-contrast-btn"
            onClick={handleToggleContrast}
            className={`w-full py-3 px-4 rounded-xl flex items-center justify-between text-sm transition-all border cursor-pointer outline-none focus:ring-2 ${
              config.highContrast
                ? 'border-yellow-400 bg-yellow-400 text-black font-extrabold shadow-lg'
                : 'border-zinc-800 text-zinc-100 bg-zinc-800 hover:bg-zinc-750'
            }`}
          >
            <div className="flex items-center gap-2">
              <Sparkles className={`w-4 h-4 ${config.highContrast ? 'text-black' : 'text-yellow-400'}`} />
              <span>{config.highContrast ? 'تعطيل الوضع الداكن المتباين' : 'تفعيل التباين للرؤية الضعيفة'}</span>
            </div>
            <span className="text-right">تباين الشاشة الفائق</span>
          </button>
        </div>
      </div>
    </div>
  );
}
