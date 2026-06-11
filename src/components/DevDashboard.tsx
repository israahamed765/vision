import { DetectedObject, SystemLog, AppConfig } from '../types';
import { Terminal, Shield, List, Trash2, Cpu, Settings, Eye, Sliders, AlertTriangle } from 'lucide-react';
import { useEffect, useRef } from 'react';

interface DevDashboardProps {
  config: AppConfig;
  detections: DetectedObject[];
  logs: SystemLog[];
  onClearLogs: () => void;
  configChange: (updated: AppConfig) => void;
  showVisuals: boolean;
  setShowVisuals: (val: boolean) => void;
}

export default function DevDashboard({
  config,
  detections,
  logs,
  onClearLogs,
  configChange,
  showVisuals,
  setShowVisuals,
}: DevDashboardProps) {
  const terminalRef = useRef<HTMLDivElement | null>(null);

  // Auto scroll console logs container to bottom on update
  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [logs]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      
      {/* 1. Real-Time Detections List & Confidence Threshold */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 flex flex-col space-y-4">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
            <List className="w-4 h-4 text-purple-400" />
            الأجسام المُرصدة حالياً
          </h3>
          <span className="text-xs px-2.5 py-0.5 rounded-full bg-purple-500/10 text-purple-400 border border-purple-500/20 font-mono">
            {detections.length} Active
          </span>
        </div>

        {/* Confidence Setting Slider */}
        <div className="p-3 bg-zinc-950/70 border border-zinc-850 rounded-xl space-y-2">
          <div className="flex justify-between items-center text-xs">
            <span className="font-mono text-purple-400">{Math.round(config.minConfidence * 100)}%</span>
            <span className="text-zinc-400 flex items-center gap-1">
              عتبة ثقة النموذج
              <Sliders className="w-3.5 h-3.5" />
            </span>
          </div>
          <input
            id="confidence-range-input"
            type="range"
            min="0.3"
            max="0.85"
            step="0.05"
            value={config.minConfidence}
            onChange={(e) => configChange({ ...config, minConfidence: parseFloat(e.target.value) })}
            className="w-full accent-purple-500 cursor-pointer h-1.5 bg-zinc-800 rounded-lg outline-none"
          />
          <span className="text-[10px] text-zinc-500 block text-right">
            تقليل النسبة يزيد الأجسام المرصودة لكن بفرص أخطاء أعلى
          </span>
        </div>

        {/* List of active objects */}
        <div className="flex-1 overflow-y-auto max-h-[220px] space-y-2 pr-1 custom-scrollbar">
          {detections.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center py-8 text-center bg-zinc-950/30 rounded-xl border border-dashed border-zinc-850">
              <Eye className="w-8 h-8 text-zinc-700 mb-2" />
              <p className="text-xs text-zinc-500">لا توجد أجسام في مجال الكاميرا</p>
            </div>
          ) : (
            detections.map((obj, idx) => {
              const borderColors = {
                danger: 'border-red-500 bg-red-500/5',
                warning: 'border-amber-500 bg-amber-500/5',
                safe: 'border-emerald-500 bg-emerald-500/5'
              };

              const textColors = {
                danger: 'text-red-400',
                warning: 'text-amber-400',
                safe: 'text-emerald-400'
              };

              return (
                <div
                  id={`detected-obj-${idx}`}
                  key={idx}
                  className={`p-3 rounded-xl border flex items-center justify-between text-xs transition-colors ${borderColors[obj.proximity]}`}
                >
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-medium ${
                      obj.proximity === 'danger' 
                        ? 'bg-red-500/10 text-red-400' 
                        : obj.proximity === 'warning' 
                        ? 'bg-amber-500/10 text-amber-400' 
                        : 'bg-emerald-500/10 text-emerald-400'
                    }`}>
                      {obj.proximity === 'danger' ? 'عالي الخطورة' : obj.proximity === 'warning' ? 'تحذير' : 'آمن'}
                    </span>
                    <span className="text-zinc-500 font-mono">({Math.round(obj.score * 100)}%)</span>
                  </div>

                  <div className="text-right">
                    <span className="font-bold text-zinc-200 block text-sm">{obj.arabicLabel}</span>
                    <span className="text-[11px] text-zinc-400 mt-0.5 block">
                      {obj.position === 'center' ? 'المنتصف' : obj.position === 'left' ? 'اليسار' : 'اليمين'} • على بعد ~{obj.distanceEst}م
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 2. System Logs Console (Terminal Vibes) */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 flex flex-col space-y-3 lg:col-span-2">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <button
            id="clear-logs-btn"
            onClick={onClearLogs}
            className="flex items-center gap-1 text-xs text-zinc-500 hover:text-red-400 bg-zinc-950 border border-zinc-850 hover:border-red-500/20 py-1.5 px-3 rounded-lg transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            مسح السجل
          </button>

          <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
            <Terminal className="w-4 h-4 text-emerald-400" />
            سجل المطور الفوري (Console Logs)
          </h3>
        </div>

        {/* Simulated developer monitor terminal console */}
        <div
          id="developer-terminal"
          ref={terminalRef}
          className="flex-1 min-h-[220px] max-h-[280px] bg-black rounded-xl p-4 font-mono text-xs overflow-y-auto space-y-1.5 border border-zinc-950 custom-scrollbar text-left select-text"
        >
          {logs.length === 0 ? (
            <span className="text-zinc-600 block text-right">No logs captured. Server and browser are ready.</span>
          ) : (
            logs.map((log) => {
              const colors = {
                info: 'text-zinc-400',
                success: 'text-emerald-400',
                warn: 'text-amber-400',
                danger: 'text-red-400'
              };

              const prefix = {
                info: 'ℹ',
                success: '✔',
                warn: '⚠',
                danger: '☣'
              };

              return (
                <div key={log.id} className="flex items-start gap-1 justify-end text-right">
                  <span className={`${colors[log.type]} flex-1`}>
                    {log.message}
                  </span>
                  <span className="text-zinc-600 shrink-0 select-none font-sans ml-2 text-[10px]">
                    [{log.timestamp}]
                  </span>
                  <span className={`${colors[log.type]} shrink-0 font-bold select-none ml-1`}>
                    {prefix[log.type]}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 3. Metrics Diagnostics & Quick Visual Switch */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 lg:col-span-3 grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* Device Information widget */}
        <div className="flex items-center gap-4 bg-zinc-950/40 p-4 rounded-xl border border-zinc-850">
          <div className="p-3 rounded-lg bg-orange-500/10 text-orange-400 border border-orange-500/20">
            <Cpu className="w-6 h-6" />
          </div>
          <div className="text-right flex-1">
            <span className="text-xs text-zinc-500 block">محاسبة التشغيل المحلي</span>
            <span className="text-sm font-bold text-zinc-200 mt-1 block">TensorFlow WebGL GPU</span>
            <span className="text-[10px] text-zinc-500 block leading-tight">خوارزميات ذكاء اصطناعي مشفرة محلياً 100% لحماية بياناتك</span>
          </div>
        </div>

        {/* Screen overlay visual toggle widget */}
        <div className="flex items-center gap-4 bg-zinc-950/40 p-4 rounded-xl border border-zinc-850">
          <div className="p-3 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20">
            <Eye className="w-6 h-6" />
          </div>
          <div className="text-right flex-1 flex flex-col justify-between h-full">
            <div>
              <span className="text-xs text-zinc-500 block">عرض محاكاة الرؤية للذكاء الاصطناعي</span>
              <span className="text-sm font-bold text-zinc-200 mt-0.5 block">مربعات الرصد على الفيديو</span>
            </div>
            {/* Visual control button toggler */}
            <button
              id="toggle-draw-overlays"
              onClick={() => setShowVisuals(!showVisuals)}
              className={`w-full mt-2 py-1 px-3 border rounded text-xs transition-all tracking-tight font-bold cursor-pointer ${
                showVisuals
                  ? 'bg-blue-500/25 border-blue-500 text-blue-300'
                  : 'bg-zinc-800 hover:bg-zinc-750 border-zinc-700 text-zinc-400'
              }`}
            >
              {showVisuals ? 'مشاهدة المربعات مفعلة' : 'مشاهدة المربعات معطلة'}
            </button>
          </div>
        </div>

        {/* Security / A11y summary widget */}
        <div className="flex items-center gap-4 bg-zinc-950/40 p-4 rounded-xl border border-zinc-850">
          <div className="p-3 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <Shield className="w-6 h-6" />
          </div>
          <div className="text-right flex-1">
            <span className="text-xs text-zinc-500 block">مستوى حماية الخصوصية</span>
            <span className="text-sm font-bold text-zinc-200 mt-1 block flex items-center justify-end gap-1">
              مؤمن بالكامل
              <span className="inline-block w-2.5 h-2.5 bg-emerald-500 rounded-full animate-ping" />
            </span>
            <span className="text-[10px] text-zinc-500 block leading-tight">لا يتم إرسال أي فيديو أو صورة لخوادم خارجية</span>
          </div>
        </div>

      </div>

    </div>
  );
}
