export type Proximity = 'danger' | 'warning' | 'safe';
export type ScreenPosition = 'left' | 'center' | 'right';

export interface DetectedObject {
  class: string;
  arabicLabel: string;
  bbox: [number, number, number, number]; // [x, y, width, height]
  score: number;
  position: ScreenPosition;
  proximity: Proximity;
  distanceEst: number; // Estimated distance in meters (approximate)
}

export type AppMode = 'blind' | 'developer';

export interface AppConfig {
  speechEnabled: boolean;
  vibrationEnabled: boolean;
  minConfidence: number;
  speechRate: number;
  vibrationIntensity: 'soft' | 'normal' | 'strong';
  detectionInterval: number; // in ms
  highContrast: boolean;
  speakPosition: boolean;
  speakDistance: boolean;
}

export interface SystemLog {
  id: string;
  timestamp: string;
  message: string;
  type: 'info' | 'warn' | 'success' | 'danger';
}
