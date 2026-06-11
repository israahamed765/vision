import { DetectedObject, AppConfig } from '../types';

class FeedbackService {
  private lastSpokenTime: Record<string, number> = {};
  private speechQueue: string[] = [];
  private isSpeaking = false;
  private vibrationInterval: number | null = null;

  // Track the most critical active vibration state
  private activeVibrationState: 'danger' | 'warning' | 'none' = 'none';

  /**
   * Speaks a phrase in Arabic using Web Speech API, with throttling to prevent spamming
   */
  public speak(text: string, rate = 1.0, force = false) {
    if (!('speechSynthesis' in window)) {
      console.warn('Speech synthesis is not supported on this browser.');
      return;
    }

    const now = Date.now();
    // Throttle the exact same text or high frequency speaking
    const lastSpoken = this.lastSpokenTime[text] || 0;
    if (!force && now - lastSpoken < 4000) {
      return; // Skip speaking the duplicate phrase within 4 seconds
    }

    this.lastSpokenTime[text] = now;

    // Speak
    try {
      // Cancel current speaking if forced
      if (force) {
        window.speechSynthesis.cancel();
      }

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'ar-SA';
      utterance.rate = rate;
      
      // Try to find an Arabic voice
      const voices = window.speechSynthesis.getVoices();
      const arabicVoice = voices.find(v => v.lang.startsWith('ar'));
      if (arabicVoice) {
        utterance.voice = arabicVoice;
      }
      
      window.speechSynthesis.speak(utterance);
    } catch (err) {
      console.error('Error in speech synthesis:', err);
    }
  }

  /**
   * Translates active detections into smart Arabic navigation commands
   */
  public triggerNavGuidance(detections: DetectedObject[], config: AppConfig) {
    if (!config.speechEnabled || detections.length === 0) {
      if (config.vibrationEnabled) {
        this.updateVibrationFeedback([], config);
      }
      return;
    }

    // Sort detections by severity (depth/proximity and centered placement)
    // 'danger' first, then 'warning', then 'safe'.
    // Also prioritize center-located objects.
    const prioritized = [...detections].sort((a, b) => {
      const severityMap = { danger: 3, warning: 2, safe: 1 };
      const sevA = severityMap[a.proximity];
      const sevB = severityMap[b.proximity];
      
      if (sevA !== sevB) {
        return sevB - sevA; // higher severity first
      }
      
      // If same severity, prioritize center
      if (a.position === 'center' && b.position !== 'center') return -1;
      if (b.position === 'center' && a.position !== 'center') return 1;
      
      // Otherwise high confidence first
      return b.score - a.score;
    });

    const primary = prioritized[0];
    if (!primary) return;

    // Manage vibration
    if (config.vibrationEnabled) {
      this.updateVibrationFeedback(prioritized, config);
    }

    // Build smart vocal phrases
    let directionStr = '';
    if (primary.position === 'center') {
      directionStr = 'أمامك تماماً';
    } else if (primary.position === 'left') {
      directionStr = 'على يسارك';
    } else if (primary.position === 'right') {
      directionStr = 'على يمينك';
    }

    let proximityStr = '';
    let alertPrefix = 'تنبيه: ';
    if (primary.proximity === 'danger') {
      alertPrefix = 'احذر! خطير جداً، ';
      proximityStr = 'قريب جداً، يرجى التوقف أو الالتفاف فوراً';
    } else if (primary.proximity === 'warning') {
      alertPrefix = 'انتبه، ';
      proximityStr = 'يقترب منك';
    } else {
      alertPrefix = 'هنالك ';
      proximityStr = 'على مسافة آمنة';
    }

    // e.g. "احذر! خطير جداً، طاولة أمامك تماماً قريب جداً، يرجى التوقف أو الالتفاف فوراً"
    // or "انتبه، شخص على يمينك يقترب منك"
    let fullPhrase = '';
    
    if (primary.proximity === 'danger') {
      fullPhrase = `${alertPrefix} ${primary.arabicLabel} ${directionStr}، ${proximityStr}.`;
      // For danger, speak with force (cancel ongoing sounds)
      this.speak(fullPhrase, config.speechRate, true);
    } else {
      fullPhrase = `${alertPrefix} ${primary.arabicLabel} ${directionStr}.`;
      this.speak(fullPhrase, config.speechRate, false);
    }
  }

  /**
   * Manages haptic vibration sequences
   */
  private updateVibrationFeedback(detections: DetectedObject[], config: AppConfig) {
    if (!('vibrate' in navigator)) {
      return;
    }

    const dangerous = detections.filter(d => d.proximity === 'danger');
    const warning = detections.filter(d => d.proximity === 'warning');

    let targetState: 'danger' | 'warning' | 'none' = 'none';
    if (dangerous.length > 0) {
      targetState = 'danger';
    } else if (warning.length > 0) {
      targetState = 'warning';
    }

    if (this.activeVibrationState === targetState) {
      return; // Already in this feedback rhythm
    }

    this.activeVibrationState = targetState;

    // Clear previous interval if any
    if (this.vibrationInterval) {
      window.clearInterval(this.vibrationInterval);
      this.vibrationInterval = null;
    }

    // Stop vibration
    try {
      navigator.vibrate(0);
    } catch (e) {}

    // Set vibration pulse configuration based on intensity setting
    let durationMultiplier = 1;
    if (config.vibrationIntensity === 'soft') durationMultiplier = 0.5;
    if (config.vibrationIntensity === 'strong') durationMultiplier = 1.5;

    if (targetState === 'danger') {
      // Urgent fast vibration pulses
      const pulseTime = Math.round(150 * durationMultiplier);
      const gapTime = 100;
      
      this.vibrationInterval = window.setInterval(() => {
        try {
          navigator.vibrate([pulseTime, gapTime, pulseTime]);
        } catch (e) {}
      }, 500);
    } else if (targetState === 'warning') {
      // Moderate intermittent buzz
      const pulseTime = Math.round(350 * durationMultiplier);
      const gapTime = 300;

      this.vibrationInterval = window.setInterval(() => {
        try {
          navigator.vibrate(pulseTime);
        } catch (e) {}
      }, 1200);
    }
  }

  /**
   * Clears feedback outputs
   */
  public stopAll() {
    if (this.vibrationInterval) {
      window.clearInterval(this.vibrationInterval);
      this.vibrationInterval = null;
    }
    this.activeVibrationState = 'none';
    try {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if ('vibrate' in navigator) {
        navigator.vibrate(0);
      }
    } catch (e) {}
  }
}

export const feedbackService = new FeedbackService();
export default feedbackService;
