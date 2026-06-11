import { useEffect, useRef, useState, useCallback } from 'react';
import * as tf from '@tensorflow/tfjs';
import * as cocoSsd from '@tensorflow-models/coco-ssd';
import { DetectedObject, AppConfig, SystemLog, ScreenPosition, Proximity } from '../types';
import { getArabicName } from '../utils/translations';
import { feedbackService } from '../utils/feedback';
import { Loader2, Camera, CameraOff, AlertCircle, RefreshCw, Zap, SwitchCamera, Sparkles } from 'lucide-react';

interface CameraStreamProps {
  config: AppConfig;
  onDetections: (objects: DetectedObject[]) => void;
  onAddLog: (log: Omit<SystemLog, 'id' | 'timestamp'>) => void;
  isModelReady: boolean;
  setIsModelReady: (loaded: boolean) => void;
  showVisuals: boolean; // Controls whether boxes draw on canvas
}

const areDetectionsEqual = (arr1: DetectedObject[], arr2: DetectedObject[]): boolean => {
  if (arr1.length !== arr2.length) return false;
  for (let i = 0; i < arr1.length; i++) {
    const a = arr1[i];
    const b = arr2[i];
    if (a.class !== b.class) return false;
    if (a.proximity !== b.proximity) return false;
    if (a.position !== b.position) return false;
    if (Math.abs(a.distanceEst - b.distanceEst) > 0.3) return false;
  }
  return true;
};

export default function CameraStream({
  config,
  onDetections,
  onAddLog,
  isModelReady,
  setIsModelReady,
  showVisuals
}: CameraStreamProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modelRef = useRef<cocoSsd.ObjectDetection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animationFrameId = useRef<number | null>(null);

  const configRef = useRef<AppConfig>(config);
  const lastDetectionsRef = useRef<DetectedObject[]>([]);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  const [isSimulation, setIsSimulation] = useState<boolean>(false);
  const simObjectRef = useRef({
    class: 'person',
    arabicLabel: 'شخص معبر',
    x: 270,
    y: 180,
    width: 100,
    height: 180,
    distanceEst: 4.5,
    approachDir: -1, // -1: closer, 1: further
    frameCount: 0
  });

  const startSimulationMode = useCallback(() => {
    setIsSimulation(true);
    setCameraState('active');
    setCameraError(null);
    onAddLog({
      message: 'تم تفعيل وضع الكاميرا الذكية التفاعلية الافتراضية بنجاح.',
      type: 'success'
    });
    if (configRef.current.speechEnabled) {
      feedbackService.speak(
        'تم تشغيل الكاميرا الافتراضية بنجاح. سنقوم بمحاكاة السير في طريق ورصد عوائق عشوائية كشخص أو سيارة أو كرسي أو مجسم لتجربة نظام الملاحة التفاعلي.',
        configRef.current.speechRate,
        true
      );
    }
  }, [onAddLog]);

  const [isLoadingModel, setIsLoadingModel] = useState<boolean>(false);
  const [cameraState, setCameraState] = useState<'idle' | 'loading' | 'active' | 'error'>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [fps, setFps] = useState<number>(0);
  const lastFrameTime = useRef<number>(Date.now());
  const processingRef = useRef<boolean>(false);

  const [facingMode, setFacingMode] = useState<'user' | 'environment'>(() => {
    const saved = localStorage.getItem('basira_camera_facing_mode');
    return (saved === 'user' || saved === 'environment') ? saved : 'environment';
  });

  const facingModeRef = useRef<'user' | 'environment'>(facingMode);

  useEffect(() => {
    facingModeRef.current = facingMode;
  }, [facingMode]);

  const [availableCameras, setAvailableCameras] = useState<MediaDeviceInfo[]>([]);
  const [activeCameraId, setActiveCameraIdState] = useState<string>(() => {
    return localStorage.getItem('basira_active_camera_id') || '';
  });
  const activeCameraIdRef = useRef<string>(activeCameraId);

  const setActiveCameraId = useCallback((id: string) => {
    setActiveCameraIdState(id);
    activeCameraIdRef.current = id;
    localStorage.setItem('basira_active_camera_id', id);
  }, []);

  const updateAvailableCameras = useCallback(async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoDevices = devices.filter(d => d.kind === 'videoinput');
      setAvailableCameras(videoDevices);
      console.log('Successfully enumerated video devices:', videoDevices);
    } catch (e) {
      console.error('Error enumerating cameras:', e);
    }
  }, []);

  useEffect(() => {
    updateAvailableCameras();
  }, [updateAvailableCameras]);

  const getStreamByFacingMode = async (mode: 'user' | 'environment'): Promise<MediaStream> => {
    try {
      const constraints: MediaStreamConstraints = {
        video: {
          facingMode: { exact: mode },
          width: { ideal: 640 },
          height: { ideal: 480 }
        },
        audio: false
      };
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      console.warn(`getUserMedia facingMode exact:${mode} failed, trying ideal constraint:`, err);
      try {
        const constraints: MediaStreamConstraints = {
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 640 },
            height: { ideal: 480 }
          },
          audio: false
        };
        return await navigator.mediaDevices.getUserMedia(constraints);
      } catch (err2) {
        console.warn('Ideal constraints failed, fallback to standard video capture:', err2);
        const ultimateConstraints: MediaStreamConstraints = {
          video: true,
          audio: false
        };
        return await navigator.mediaDevices.getUserMedia(ultimateConstraints);
      }
    }
  };

  // Request & start rear/front smartphone camera
  const startCamera = useCallback(async (cameraIdToUse?: string, modeToUse?: 'user' | 'environment') => {
    const activeMode = modeToUse || facingModeRef.current;
    const targetCameraId = cameraIdToUse || activeCameraIdRef.current;
    
    setCameraState('loading');
    setCameraError(null);
    onAddLog({ 
      message: `جاري محاولة تشغيل الكاميرا (${activeMode === 'environment' ? 'الخلفية' : 'الأمامية'})...`, 
      type: 'info' 
    });

    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    try {
      let stream: MediaStream;
      
      if (targetCameraId) {
        try {
          const constraints: MediaStreamConstraints = {
            video: {
              deviceId: { exact: targetCameraId },
              width: { ideal: 640 },
              height: { ideal: 480 }
            },
            audio: false
          };
          stream = await navigator.mediaDevices.getUserMedia(constraints);
        } catch (err) {
          console.warn('Failed to open exact camera by deviceId, falling back to facingMode:', err);
          stream = await getStreamByFacingMode(activeMode);
        }
      } else {
        stream = await getStreamByFacingMode(activeMode);
      }

      streamRef.current = stream;

      // Update available cameras now that permission has been granted
      await updateAvailableCameras();

      // Read real track properties to align state
      const tracks = stream.getVideoTracks();
      if (tracks.length > 0) {
        const track = tracks[0];
        const settings = track.getSettings();
        const currentId = settings.deviceId || '';
        
        if (currentId) {
          setActiveCameraId(currentId);
        }

        const label = (track.label || '').toLowerCase();
        let detectedMode: 'user' | 'environment' = activeMode;
        if (settings.facingMode) {
          detectedMode = settings.facingMode as any;
        } else if (label.includes('front') || label.includes('user') || label.includes('facing') || label.includes('أمامية') || label.includes('أمامي')) {
          detectedMode = 'user';
        } else if (label.includes('back') || label.includes('rear') || label.includes('خلفية') || label.includes('خلفي')) {
          detectedMode = 'environment';
        }

        setFacingMode(detectedMode);
        localStorage.setItem('basira_camera_facing_mode', detectedMode);
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () => {
          videoRef.current?.play();
          setCameraState('active');
          const isRear = facingModeRef.current === 'environment';
          onAddLog({ 
            message: `تم تفعيل كاميرا البث الحي ${isRear ? 'الخلفية' : 'الأمامية'} بنجاح.`, 
            type: 'success' 
          });
          if (configRef.current.speechEnabled) {
            feedbackService.speak(
              isRear 
                ? 'تم تشغيل كاميرا التوجيه الخلفية، اضغط مرتين للاستماع لتعليمات الطريق.' 
                : 'تم تشغيل الكاميرا الأمامية لتجربة الرصد الذاتي.', 
              configRef.current.speechRate
            );
          }
        };
      }
    } catch (err: any) {
      const errStr = String(err.message || err).toLowerCase();
      const isPermissionError = 
        err.name === 'NotAllowedError' || 
        err.name === 'PermissionDeniedError' || 
        errStr.includes('permission') || 
        errStr.includes('denied') ||
        errStr.includes('notallowed') ||
        errStr.includes('dismissed');

      if (isPermissionError) {
        console.warn('Camera perm restricted in iframe preview frame. Gracefully falling back to interactive simulation mode: ', err);
      } else {
        console.error('Error opening camera:', err);
      }

      let localizedError = 'تعذر الوصول إلى الكاميرا. يرجى التأكد من تفعيل الصلاحية من إعدادات المتصفح.';
      if (isPermissionError) {
        localizedError = 'البث المباشر محجوب بواسطة المتصفح داخل نافذة المعاينة المدمجة. للتشغيل الفعلي الكامل للكاميرا، يرجى الضغط على زر "فتح في علامة تبويب جديدة" باللون الأخضر المضيء بالأسفل. أو يمكنك تفعيل وضع محاكاة عوائق الطريق يدوياً بالضغط على الزر البنفسجي بالأسفل لتجربة النظام التفاعلي وصوت التوجيه.';
      }
      setCameraError(localizedError);
      setCameraState('error');
      onAddLog({ message: `فشل تشغيل الكاميرا: ${err.message || err} (الكاميرا محجوبة داخل الإطار المدمج)`, type: 'danger' });
      
      if (isPermissionError) {
        onAddLog({ message: 'تلميح: انقر على زر "فتح في علامة تبويب جديدة" للتشغيل الفعلي بالكاميرا، أو زر "تشغيل المحاكاة" لتجربة التوجيه بصوت افتراضي.', type: 'info' });
        
        if (configRef.current.speechEnabled) {
          feedbackService.speak(
            'تنبيه! يمنع المتصفح تشغيل الكاميرا داخل هذه النافذة المدمجة. للتشغيل الحقيقي والكامل، يرجى الضغط على زر فتح في علامة تبويب جديدة باللون الأخضر لتمنح الكاميرا إذناً كاملاً، أو انقر على الزر البنفسجي بالأسفل لتشغيل محاكاة الطريق وتجربة المساعد الصوتي يدوياً.',
            configRef.current.speechRate,
            true
          );
        }
      } else {
        if (configRef.current.speechEnabled) {
          feedbackService.speak(
            'تعذر الوصول إلى الكاميرا. يرجى التحقق من توصيل الكاميرا ومنح الصلاحية ثم إعادة المحاولة.',
            configRef.current.speechRate,
            true
          );
        }
      }
    }
  }, [onAddLog, updateAvailableCameras, setActiveCameraId, startSimulationMode]);

  const toggleFacingMode = useCallback(() => {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextMode);
    localStorage.setItem('basira_camera_facing_mode', nextMode);
    
    // Attempt to find matching device from the enumerated list
    let matchedDeviceId = '';
    if (availableCameras.length > 0) {
      const match = availableCameras.find(device => {
        const lbl = device.label.toLowerCase();
        if (nextMode === 'environment') {
          return lbl.includes('back') || lbl.includes('rear') || lbl.includes('environment') || lbl.includes('خلفية') || lbl.includes('خلفي');
        } else {
          return lbl.includes('front') || lbl.includes('user') || lbl.includes('facing') || lbl.includes('أمامية') || lbl.includes('أمامي');
        }
      });
      if (match) {
        matchedDeviceId = match.deviceId;
      }
    }

    onAddLog({ 
      message: `تم تحويل الاتجاه المطلوب إلى: ${nextMode === 'environment' ? 'الكاميرا الخلفية' : 'الكاميرا الأمامية'}. جارٍ التفعيل...`, 
      type: 'info' 
    });
    
    if (configRef.current.speechEnabled) {
      feedbackService.speak(
        nextMode === 'environment' ? 'تم تحويل الكاميرا للخلفية' : 'تم تحويل الكاميرا للأمامية', 
        configRef.current.speechRate, 
        true
      );
    }
    
    startCamera(matchedDeviceId, nextMode);
  }, [facingMode, availableCameras, onAddLog, startCamera]);

  const getCameraDisplayName = (device: MediaDeviceInfo, index: number): string => {
    const label = device.label ? device.label.toLowerCase() : '';
    if (label.includes('front') || label.includes('user') || label.includes('facing') || label.includes('أمامية') || label.includes('أمامي')) {
      return `الكاميرا الأمامية (${device.label || `منفذ ${index + 1}`})`;
    }
    if (label.includes('back') || label.includes('rear') || label.includes('environment') || label.includes('خلفية') || label.includes('خلفي')) {
      return `الكاميرا الخلفية (${device.label || `منفذ ${index + 1}`})`;
    }
    return device.label || `كاميرا اختيارية ${index + 1}`;
  };

  const handleCameraChange = useCallback((deviceId: string) => {
    setActiveCameraId(deviceId);
    
    // Try to guess facingMode based on label for standard configuration sync
    const device = availableCameras.find(d => d.deviceId === deviceId);
    const label = (device?.label || '').toLowerCase();
    let mode: 'user' | 'environment' = 'environment';
    
    if (label.includes('front') || label.includes('user') || label.includes('facing') || label.includes('أمامية') || label.includes('أمامي')) {
      mode = 'user';
    }
    
    setFacingMode(mode);
    localStorage.setItem('basira_camera_facing_mode', mode);

    onAddLog({ 
      message: `تم تحويل الكاميرا يدوياً إلى: ${device?.label || 'جاري التشغيل...'}`, 
      type: 'info' 
    });

    if (configRef.current.speechEnabled) {
      feedbackService.speak(
        mode === 'environment' ? 'تم تشغيل الكاميرا الخلفية' : 'تم تشغيل الكاميرا الأمامية', 
        configRef.current.speechRate,
        true
      );
    }

    startCamera(deviceId, mode);
  }, [availableCameras, startCamera, onAddLog, setActiveCameraId]);

  // Initialize TFJS and Coco-SSD
  useEffect(() => {
    async function initModel() {
      if (modelRef.current) return;
      
      setIsLoadingModel(true);
      onAddLog({ message: 'بدء تهيئة محرك الذكاء الاصطناعي TensorFlow.js...', type: 'info' });
      
      try {
        // Wait for tf ready
        await tf.ready();
        
        // Let user know by voice that loading is happening
        if (configRef.current.speechEnabled) {
          feedbackService.speak('جاري تحميل الذكاء الاصطناعي لرصد الأجسام، يرجى الانتظار ثوانٍ معدودة.', configRef.current.speechRate);
        }

        // Load model
        const loadedModel = await cocoSsd.load({
          base: 'lite_mobilenet_v2' // Extremely fast for browsers and mobile viewport rendering
        });
        
        modelRef.current = loadedModel;
        setIsModelReady(true);
        setIsLoadingModel(false);
        onAddLog({ message: 'تم تحميل نموذج COCO-SSD (Lite MobileNet V2) بنجاح.', type: 'success' });
        
        if (configRef.current.speechEnabled) {
          feedbackService.speak('اكتمل تحميل الذكاء الاصطناعي بنجاح، النظام جاهز لتأمين طريقك الآن.', configRef.current.speechRate);
        }
      } catch (err: any) {
        console.error('Failed to load TensorFlow model:', err);
        setIsLoadingModel(false);
        onAddLog({ message: `فشل تحميل الذكاء الاصطناعي: ${err.message || err}`, type: 'danger' });
        if (configRef.current.speechEnabled) {
          feedbackService.speak('حدث خطأ أثناء تحميل محرك الذكاء الاصطناعي. يرجى تجربة إعادة تحميل الصفحة.', configRef.current.speechRate);
        }
      }
    }

    initModel();
    return () => {
      // Cleanup TF model reference if needed
    };
  }, [setIsModelReady, onAddLog]);

  // Stop camera stream
  const stopCamera = useCallback(() => {
    setIsSimulation(false);
    const globalSimId = (window as any).simTimeoutId;
    if (globalSimId) {
      clearTimeout(globalSimId);
      (window as any).simTimeoutId = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (animationFrameId.current) {
      cancelAnimationFrame(animationFrameId.current);
      animationFrameId.current = null;
    }
    setCameraState('idle');
    lastDetectionsRef.current = [];
    onDetections([]);
    onAddLog({ message: 'تم إيقاف كاميرا البث الحي والمحاكاة الافتراضية.', type: 'info' });
  }, [onAddLog, onDetections]);

  // Start/Stop camera based on model loading and component mount
  useEffect(() => {
    if (isModelReady) {
      startCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isModelReady, startCamera, stopCamera]);

  // Helper calculation metrics: distance & screen coordinates position
  const calculateMetrics = (
    bbox: [number, number, number, number],
    vidWidth: number,
    vidHeight: number
  ): { position: ScreenPosition; proximity: Proximity; distanceEst: number; arabic: string } => {
    const [x, y, width, height] = bbox;
    
    // Relative sizes
    const relWidth = width / vidWidth;
    const relHeight = height / vidHeight;
    const maxDimension = Math.max(relWidth, relHeight);

    // Center point of detection box
    const centerX = x + width / 2;

    // Direct center-of-screen bounds
    let position: ScreenPosition = 'center';
    if (centerX < vidWidth * 0.33) {
      position = 'left';
    } else if (centerX > vidWidth * 0.67) {
      position = 'right';
    }

    // Proximity logic map
    let proximity: Proximity = 'safe';
    let distanceEst = 3.0; // dummy base line (meters)

    if (maxDimension > 0.55) {
      proximity = 'danger';
      distanceEst = parseFloat((1 / (maxDimension * 10)).toFixed(1)); // below 0.5m
    } else if (maxDimension > 0.28) {
      proximity = 'warning';
      distanceEst = parseFloat((1 / (maxDimension * 2.5)).toFixed(1)); // around 1m to 1.8m
    } else {
      proximity = 'safe';
      distanceEst = parseFloat((2 / (maxDimension + 0.1)).toFixed(1)); // 2m to 4m
    }

    // Keep estimated distance clean/realistic
    if (distanceEst < 0.3) distanceEst = 0.3;
    if (distanceEst > 5.0) distanceEst = 5.0;

    return { position, proximity, distanceEst, arabic: '' };
  };

  // Inference core execution loop
  const runDetection = useCallback(async () => {
    if (isSimulation) {
      processingRef.current = true;
      try {
        const clientWidth = 640;
        const clientHeight = 480;

        const now = Date.now();
        const difference = now - lastFrameTime.current;
        lastFrameTime.current = now;
        setFps(Math.round(1000 / (difference || 33)));

        const sim = simObjectRef.current;
        sim.frameCount++;

        // Update approximate distance
        if (sim.approachDir === -1) {
          // Getting closer!
          sim.distanceEst = parseFloat((sim.distanceEst - 0.08).toFixed(2));
          if (sim.distanceEst <= 0.4) {
            sim.distanceEst = 0.4;
            // Stay close for multiple frames, then start going back
            if (sim.frameCount % 45 === 0) {
              sim.approachDir = 1;
            }
          }
        } else {
          // Moving away!
          sim.distanceEst = parseFloat((sim.distanceEst + 0.12).toFixed(2));
          if (sim.distanceEst >= 4.5) {
            sim.distanceEst = 4.5;
            // Rotate object classes for amazing realistic road walking experience
            const classes = [
              { name: 'person', arabic: 'شخص معبر' },
              { name: 'chair', arabic: 'كرسي عائق' },
              { name: 'car', arabic: 'سيارة مقتربة' },
              { name: 'backpack', arabic: 'حقيبة أرضية' },
              { name: 'bicycle', arabic: 'دراجة هوائية' }
            ];
            const chosen = classes[Math.floor(Math.random() * classes.length)];
            sim.class = chosen.name;
            sim.arabicLabel = chosen.arabic;
            sim.approachDir = -1; // approach again
          }
        }

        // Map simulation properties to bounding box
        const scale = 4.5 / sim.distanceEst;
        sim.width = Math.min(450, Math.max(90, 80 * scale));
        sim.height = Math.min(450, Math.max(120, 110 * scale));
        
        const jitterX = Math.sin(sim.frameCount / 6) * 12;
        sim.x = (clientWidth - sim.width) / 2 + jitterX;
        sim.y = (clientHeight - sim.height) / 2 + (Math.cos(sim.frameCount / 8) * 10);

        let proximity: Proximity = 'safe';
        if (sim.distanceEst <= 1.0) {
          proximity = 'danger';
        } else if (sim.distanceEst <= 2.2) {
          proximity = 'warning';
        }

        const simulatedObject: DetectedObject = {
          class: sim.class,
          arabicLabel: sim.arabicLabel,
          bbox: [sim.x, sim.y, sim.width, sim.height],
          score: 0.94,
          position: 'center',
          proximity: proximity,
          distanceEst: sim.distanceEst
        };

        const mappedObjects = [simulatedObject];

        if (!areDetectionsEqual(mappedObjects, lastDetectionsRef.current)) {
          lastDetectionsRef.current = mappedObjects;
          onDetections(mappedObjects);
        }

        const canvas = canvasRef.current;
        if (canvas) {
          canvas.width = clientWidth;
          canvas.height = clientHeight;

          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, clientWidth, clientHeight);

            // Draw Virtual cyber grid street road perspective background 
            ctx.fillStyle = '#09090b';
            ctx.fillRect(0, 0, clientWidth, clientHeight);

            // cyber grids
            ctx.strokeStyle = 'rgba(16, 185, 129, 0.12)';
            ctx.lineWidth = 1;
            for (let i = 0; i <= clientWidth; i += 40) {
              ctx.beginPath();
              ctx.moveTo(i, 0);
              ctx.lineTo(clientWidth / 2, clientHeight / 2);
              ctx.lineTo(i, clientHeight);
              ctx.stroke();
            }

            // Lane highlights
            ctx.strokeStyle = 'rgba(16, 185, 129, 0.35)';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(clientWidth / 2, clientHeight * 0.4);
            ctx.lineTo(50, clientHeight);
            ctx.moveTo(clientWidth / 2, clientHeight * 0.4);
            ctx.lineTo(clientWidth - 50, clientHeight);
            ctx.stroke();

            // Dash central line
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
            ctx.lineWidth = 4;
            ctx.setLineDash([15, 20]);
            ctx.beginPath();
            ctx.moveTo(clientWidth / 2, clientHeight * 0.4);
            ctx.lineTo(clientWidth / 2, clientHeight);
            ctx.stroke();
            ctx.setLineDash([]);

            // Overlay labels
            ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
            ctx.font = '900 24px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('محاكاة طريق بصيرة الافتراضية', clientWidth / 2, 70);
            ctx.font = '500 12px system-ui, sans-serif';
            ctx.fillText('تنبيه: تعمل الكاميرا الافتراضية محلياً لتجربة محرك التوجيه الصوتي والاهتزاز.', clientWidth / 2, 100);
            ctx.textAlign = 'left';

            if (showVisuals) {
              let color = '#10b981';
              if (simulatedObject.proximity === 'warning') color = '#fbbf24';
              if (simulatedObject.proximity === 'danger') color = '#ef4444';

              // target reticle
              ctx.strokeStyle = `${color}44`;
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(clientWidth / 2, clientHeight / 2, 90 + Math.sin(sim.frameCount / 5) * 8, 0, Math.PI * 2);
              ctx.stroke();

              // draw bbox
              ctx.strokeStyle = color;
              ctx.lineWidth = 4.5;
              ctx.strokeRect(sim.x, sim.y, sim.width, sim.height);

              // corner brackets
              ctx.fillStyle = color;
              const bLen = Math.min(22, sim.width * 0.3);
              const x = sim.x;
              const y = sim.y;
              const w = sim.width;
              const h = sim.height;
              
              ctx.fillRect(x, y, bLen, 5); ctx.fillRect(x, y, 5, bLen);
              ctx.fillRect(x + w - bLen, y, bLen, 5); ctx.fillRect(x + w - 5, y, 5, bLen);
              ctx.fillRect(x, y + h - 5, bLen, 5);  ctx.fillRect(x, y + h - bLen, 5, bLen);
              ctx.fillRect(x + w - bLen, y + h - 5, bLen, 5); ctx.fillRect(x + w - 5, y + h - bLen, 5, bLen);

              // label banner
              ctx.fillStyle = `${color}f2`;
              ctx.font = 'bold 16px system-ui, -apple-system, sans-serif';
              const labelText = `⚠️ عائق افتراضي: ${simulatedObject.arabicLabel} | النطاق: ${simulatedObject.distanceEst} متر`;
              const textWidth = ctx.measureText(labelText).width;
              ctx.fillRect(x, y - 32 >= 0 ? y - 32 : y, textWidth + 18, 32);

              ctx.fillStyle = '#ffffff';
              ctx.fillText(labelText, x + 9, y - 32 >= 0 ? y - 11 : y + 21);
            }
          }
        }
      } catch (err) {
        console.error('Sim inference loop err: ', err);
      } finally {
        processingRef.current = false;
        (window as any).simTimeoutId = setTimeout(() => {
          runDetection();
        }, 60);
      }
      return;
    }

    if (!videoRef.current || !modelRef.current || processingRef.current || cameraState !== 'active') {
      animationFrameId.current = requestAnimationFrame(runDetection);
      return;
    }

    const video = videoRef.current;
    if (video.readyState < 2) { // HAVE_CURRENT_DATA
      animationFrameId.current = requestAnimationFrame(runDetection);
      return;
    }

    processingRef.current = true;

    try {
      // Calculate inference performance fps
      const now = Date.now();
      const difference = now - lastFrameTime.current;
      lastFrameTime.current = now;
      setFps(Math.round(1000 / difference));

      // Execute detection on current frame
      const predictions = await modelRef.current.detect(video);

      // Process raw predictions to domain format
      const clientWidth = video.videoWidth || 640;
      const clientHeight = video.videoHeight || 480;

      const mappedObjects: DetectedObject[] = predictions
        .filter(p => p.score >= configRef.current.minConfidence)
        .map(p => {
          const metrics = calculateMetrics(p.bbox, clientWidth, clientHeight);
          return {
            class: p.class,
            arabicLabel: getArabicName(p.class),
            bbox: p.bbox,
            score: p.score,
            position: metrics.position,
            proximity: metrics.proximity,
            distanceEst: metrics.distanceEst
          };
        });

      // Notify parent controller if they are different from last frame
      if (!areDetectionsEqual(mappedObjects, lastDetectionsRef.current)) {
        lastDetectionsRef.current = mappedObjects;
        onDetections(mappedObjects);
      }

      // Draw client dashboard visual feedback (Phase 4)
      const canvas = canvasRef.current;
      if (canvas) {
        // Adjust client rect
        canvas.width = clientWidth;
        canvas.height = clientHeight;

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, clientWidth, clientHeight);

          if (showVisuals) {
            mappedObjects.forEach(obj => {
              const [x, y, width, height] = obj.bbox;
              
              // Frame colors matching proximity state
              let color = '#10b981'; // safe -> green
              if (obj.proximity === 'warning') color = '#f59e0b'; // warning -> orange
              if (obj.proximity === 'danger') color = '#ef4444'; // danger -> red

              // Draw bounding rectangle
              ctx.strokeStyle = color;
              ctx.lineWidth = 4;
              ctx.strokeRect(x, y, width, height);

              // Draw decorative corner brackets
              ctx.fillStyle = color;
              const bLen = Math.min(20, width * 0.3);
              // Top-left
              ctx.fillRect(x, y, bLen, 5);
              ctx.fillRect(x, y, 5, bLen);
              // Top-right
              ctx.fillRect(x + width - bLen, y, bLen, 5);
              ctx.fillRect(x + width - 5, y, 5, bLen);
              // Bottom-left
              ctx.fillRect(x, y + height - 5, bLen, 5);
              ctx.fillRect(x, y + height - bLen, 5, bLen);
              // Bottom-right
              ctx.fillRect(x + width - bLen, y + height - 5, bLen, 5);
              ctx.fillRect(x + width - 5, y + height - bLen, 5, bLen);

              // Background label tag
              ctx.fillStyle = `${color}cc`; // transparency
              ctx.font = 'bold 15px system-ui, -apple-system, sans-serif';
              const labelText = `${obj.arabicLabel} (${Math.round(obj.score * 105)}%) - ${obj.distanceEst}m`;
              const textWidth = ctx.measureText(labelText).width;
              
              ctx.fillRect(x, y - 28 >= 0 ? y - 28 : y, textWidth + 16, 28);
              
              // Text label
              ctx.fillStyle = '#ffffff';
              ctx.fillText(labelText, x + 8, y - 28 >= 0 ? y - 10 : y + 18);
            });
          }
        }
      }
    } catch (err) {
      console.error('Inference error inside loops:', err);
    } finally {
      processingRef.current = false;
      animationFrameId.current = requestAnimationFrame(runDetection);
    }
  }, [showVisuals, onDetections, cameraState, isSimulation]);

  // Hook run loop when camera is active
  useEffect(() => {
    if (cameraState === 'active') {
      if (isSimulation) {
        runDetection();
      } else {
        animationFrameId.current = requestAnimationFrame(runDetection);
      }
    }
    return () => {
      if (animationFrameId.current) {
        cancelAnimationFrame(animationFrameId.current);
      }
      const globalSimId = (window as any).simTimeoutId;
      if (globalSimId) {
        clearTimeout(globalSimId);
      }
    };
  }, [cameraState, runDetection, isSimulation]);

  return (
    <div className={`relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border transition-all ${
      config.highContrast 
        ? 'bg-black border-yellow-400' 
        : 'bg-zinc-950 border-zinc-800'
    } aspect-video max-w-full h-auto`}>
      
      {/* Absolute Header Overlay */}
      <div className="absolute top-4 left-4 right-4 flex items-center justify-between z-10 pointer-events-none">
        {/* Model State Indicator or Simulation Banner */}
        {isSimulation ? (
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold backdrop-blur-md shadow-md bg-yellow-500/20 text-yellow-400 border border-yellow-500/40 pointer-events-auto animate-pulse">
            <Sparkles className="w-3.5 h-3.5 text-yellow-300 animate-bounce" />
            <span>عرض توضيحي: عوائق افتراضية نشطة ⚠️</span>
          </div>
        ) : (
          <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold backdrop-blur-md shadow-md ${
            isModelReady 
              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' 
              : 'bg-zinc-800/80 text-zinc-400 border border-zinc-700/50'
          }`}>
            <span className={`w-2.5 h-2.5 rounded-full ${isModelReady ? 'bg-emerald-500 animate-pulse' : 'bg-zinc-500'}`} />
            <span>{isModelReady ? 'الذكاء الاصطناعي نشط' : 'الذكاء الاصطناعي معطل'}</span>
          </div>
        )}

        {/* FPS Counter or Stop Simulation */}
        {isSimulation ? (
          <button
            onClick={stopCamera}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-zinc-900 border border-red-500/50 hover:bg-zinc-850 text-red-400 shadow-md pointer-events-auto transition-transform hover:scale-105 cursor-pointer"
          >
            <CameraOff className="w-3.5 h-3.5 text-red-500" />
            <span>إيقاف العرض والمحاكاة</span>
          </button>
        ) : (
          isModelReady && cameraState === 'active' && (
            <div className="flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-mono bg-zinc-900/90 border border-zinc-800 text-purple-400 pointer-events-auto">
              <Zap className="w-3.5 h-3.5" />
              <span>FPS: {fps}</span>
            </div>
          )
        )}
      </div>

      {/* Main Stream Window Container */}
      <div className="relative w-full h-full flex items-center justify-center min-h-[300px]">
        
        {/* HTML5 Live Video Feed */}
        <video
          id="camera-video"
          ref={videoRef}
          playsInline
          muted
          className={`w-full h-full object-cover select-none pointer-events-none rounded-2xl ${
            cameraState === 'active' ? 'opacity-100' : 'opacity-0'
          }`}
          aria-hidden="true"
        />

        {/* Overlaid drawing bounds canvas */}
        <canvas
          id="detection-canvas"
          ref={canvasRef}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none z-10"
        />

        {/* LOADING MODEL DIALOG */}
        {isLoadingModel && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950/90 z-20 p-6 text-center">
            <Loader2 className="w-12 h-12 text-emerald-400 animate-spin mb-4" />
            <span className="text-lg font-bold text-zinc-100 mb-2">جارٍ تهيئة الأنظمة الرقمية</span>
            <p className="text-sm text-zinc-400 max-w-sm">يقوم بصيرة بتحميل وتجهيز النماذج محلياً في هاتفك من غير استهلاك بيانات الويب...</p>
          </div>
        )}

        {/* CAMERA STATE OVERLAYS */}
        {!isLoadingModel && cameraState === 'idle' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-900/80 z-20 text-center p-6">
            <Camera className="w-14 h-14 text-zinc-600 mb-4 animate-bounce" />
            <h3 className="text-lg font-bold text-zinc-200 mb-2">النظام في وضع الاستعداد</h3>
            <p className="text-xs text-zinc-400 max-w-xs mb-4">انقر على الزر بالأسفل لتشغيل الكاميرا الفورية وبث الموجه الصوتي المساعد.</p>
            <button
              id="activate-camera-btn"
              onClick={startCamera}
              className="py-2.5 px-6 font-bold text-sm bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white rounded-xl shadow-lg transition-transform hover:scale-105 flex items-center gap-2 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              تفعيل الكاميرا فوراً
            </button>
          </div>
        )}

        {!isLoadingModel && cameraState === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950/90 z-20 text-center">
            <Loader2 className="w-10 h-10 text-emerald-500 animate-spin mb-4" />
            <span className="text-sm font-semibold text-zinc-400">يرجى تسجيل وصية الموافقة لكاميرا الهاتف الذكي</span>
          </div>
        )}

        {cameraState === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-900 z-20 text-center p-6 border-2 border-red-500 rounded-2xl overflow-y-auto">
            <AlertCircle className="w-12 h-12 text-red-500 mb-2 flex-shrink-0" />
            <h3 className="text-base font-bold text-red-400 mb-1">تعذر تشغيل الكاميرا (تم رفض الإذن)</h3>
            <p className="text-xs text-zinc-350 max-w-sm mb-4 leading-relaxed bg-red-500/10 p-3 text-center rounded-lg border border-red-500/20">
              {cameraError}
              <br />
              <span className="text-yellow-400 mt-2 block font-medium">
                💡 تلميح: يمنع المتصفح الوصول للكاميرا داخل نافذة المعاينة المدمجة. يرجى فتح التطبيق في علامة تبويب كاملة جديدة لتفعيلها فوراً.
              </span>
            </p>
            <div className="flex flex-col gap-2.5 w-full max-w-sm justify-center">
              <div className="flex flex-col sm:flex-row gap-2 w-full justify-center">
                <a
                  id="open-new-tab-btn"
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2.5 px-4 font-bold text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg flex items-center justify-center flex-1 gap-1.5 transition-all outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer shadow-md"
                >
                  <Zap className="w-3.5 h-3.5" />
                  فتح في علامة تبويب جديدة
                </a>
                <button
                  id="retry-camera-btn"
                  onClick={startCamera}
                  className="py-2.5 px-4 font-bold text-xs bg-zinc-800 hover:bg-zinc-750 text-zinc-200 rounded-lg flex items-center justify-center flex-1 gap-1.5 transition-all outline-none focus:ring-2 focus:ring-zinc-600 cursor-pointer border border-zinc-700"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  إعادة المحاولة
                </button>
              </div>
              <button
                id="activate-simulation-btn"
                onClick={startSimulationMode}
                className="py-2.5 px-4 font-bold text-xs bg-purple-700 hover:bg-purple-600 text-white rounded-lg flex items-center justify-center gap-1.5 transition-all outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer shadow-md border border-purple-600 text-center"
              >
                <Sparkles className="w-3.5 h-3.5 text-yellow-300 animate-pulse" />
                تشغيل الوضع الافتراضي (المحاكاة)
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Accessible Camera Controls bar */}
      <div className={`w-full p-4 border-t flex flex-wrap gap-3 justify-between items-center ${
        config.highContrast ? 'bg-black border-yellow-400 text-white' : 'bg-zinc-900 border-zinc-800 text-zinc-300'
      }`}>
        <div className="flex flex-col gap-1 pr-2">
          <p className="text-xs font-semibold text-zinc-400">
            {cameraState === 'active' 
              ? `● البث نشط حالياً` 
              : 'الكاميرا مغلقة'}
          </p>
          {cameraState === 'active' && (
            <span className="text-[10px] text-zinc-500 font-mono">
              {facingMode === 'environment' ? 'الكاميرا الخلفية نشطة' : 'الكاميرا الأمامية نشطة'}
            </span>
          )}
        </div>
        
        <div className="flex flex-wrap items-center gap-2">
          {cameraState === 'active' && availableCameras.length > 1 && (
            <div className="flex items-center gap-1.5 pointer-events-auto">
              <label 
                htmlFor="camera-select" 
                className="text-xs font-medium text-zinc-400"
              >
                اختر:
              </label>
              <select
                id="camera-select"
                value={activeCameraId}
                onChange={(e) => handleCameraChange(e.target.value)}
                className={`text-xs font-bold rounded-xl py-2 px-3 border outline-none cursor-pointer focus:ring-2 transition-all ${
                  config.highContrast 
                    ? 'bg-black border-yellow-400 text-yellow-400 focus:ring-yellow-400/50' 
                    : 'bg-zinc-800 hover:bg-zinc-750 border-zinc-700 text-emerald-400 focus:ring-emerald-500/20'
                }`}
              >
                {availableCameras.map((device, idx) => (
                  <option key={device.deviceId} value={device.deviceId} className="bg-zinc-900 text-zinc-200">
                    {getCameraDisplayName(device, idx)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {cameraState === 'active' && (
            <button
              id="toggle-camera-side-btn"
              onClick={toggleFacingMode}
              className={`py-2 px-4 rounded-xl text-sm font-bold border flex items-center gap-1.5 transition-all outline-none focus:ring-2 cursor-pointer ${
                config.highContrast 
                  ? 'bg-yellow-400 text-black border-yellow-500 hover:bg-yellow-350' 
                  : 'bg-zinc-800 hover:bg-zinc-750 border-zinc-700 text-emerald-400'
              }`}
              aria-label={`تغيير الكاميرا إلى الكاميرا ${facingMode === 'environment' ? 'الأمامية' : 'الخلفية'}`}
            >
              <SwitchCamera className="w-4 h-4" />
              {facingMode === 'environment' ? 'الكاميرا الأمامية' : 'الكاميرا الخلفية'}
            </button>
          )}

          {cameraState === 'active' ? (
            <button
              id="stop-camera-btn"
              onClick={stopCamera}
              className={`py-2 px-4 rounded-xl text-sm font-bold border flex items-center gap-1.5 transition-all outline-none focus:ring-2 cursor-pointer ${
                config.highContrast 
                  ? 'bg-yellow-400 text-black border-yellow-500 hover:bg-yellow-350' 
                  : 'bg-zinc-850 hover:bg-zinc-800 border-zinc-750 text-red-500'
              }`}
              aria-label="إيقاف الكاميرا"
            >
              <CameraOff className="w-4 h-4" />
              إيقاف الكاميرا
            </button>
          ) : (
            isModelReady && (
              <button
                id="start-camera-btn"
                onClick={startCamera}
                className="py-2.5 px-5 rounded-xl text-sm font-bold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5 transition-all outline-none focus:ring-4 focus:ring-emerald-500/30 cursor-pointer"
                aria-label="تشغيل الكاميرا"
              >
                <Camera className="w-4 h-4" />
                تشغيل الكاميرا
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}
