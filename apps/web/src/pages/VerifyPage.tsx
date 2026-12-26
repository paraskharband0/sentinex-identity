import { useCallback, useEffect, useRef, useState } from "react";
import { FaceLandmarker, FilesetResolver, ObjectDetector } from "@mediapipe/tasks-vision";
import {
  CheckCircle2,
  Camera,
  Shield,
  Loader2,
  AlertCircle,
  Lock,
  Grid,
  Search,
  UserCheck,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  BiodataProfile,
  ChallengeStep,
  ChallengeType,
  CreateSessionResponse,
  KeyframeSubmission,
  TelemetryFrame,
  VerificationResult,
  WsServerMessage,
} from "@kyc/shared";
import { analyzeImageForensics, type ForensicsMetrics } from "../core/fftForensics";
import type { ForensicsWorkerResponse } from "../workers/forensics.worker";
import { PosRppgEstimator } from "../core/posRppg";
import { extractHeadPoseFromMatrix } from "../core/headPose";
import { ActiveChallengeEngine } from "../core/challengeEngine";
import { PassiveAntiSpoofEngine } from "../core/antiSpoof";
import { sha256Hex } from "../core/crypto";
import { computeImageDescriptorFromDataUrl } from "../core/descriptor";
import { playChime } from "../core/device";
import type { RoutePath } from "../core/router";
import { FaceOvalOverlay } from "../components/FaceOvalOverlay";
import {
  DebugTelemetryHUD,
  type LiveMetrics,
} from "../components/DebugTelemetryHUD";
import { VerdictCard } from "../components/VerdictCard";
import { AuditPanel } from "../components/AuditPanel";
import {
  EventFeed,
  type EventLevel,
  type VerificationEvent,
} from "../components/EventFeed";
import { OrbCanvas3D } from "../components/OrbCanvas3D";

type Phase =
  | "idle"
  | "recognizing"
  | "recognized"
  | "unrecognized"
  | "initializing"
  | "verifying"
  | "submitting"
  | "done"
  | "error";

const INITIAL_METRICS: LiveMetrics = {
  fps: 0,
  faceCount: 0,
  yaw: 0,
  pitch: 0,
  roll: 0,
  blink: 0,
  smile: 0,
  blurScore: 0,
  brightness: 0,
  glareRatio: 0,
  moireScore: 0,
  passiveRealProb: 0.85,
  passiveMode: "dsp-heuristic",
  rppgBpm: 0,
  rppgSnr: 0,
  rppgConfidence: 0,
  rppgWaveform: [],
  serverRiskEstimate: null,
  serverFlags: [],
  wsConnected: false,
};

function getBlendshape(
  categories: { categoryName: string; score: number }[] | undefined,
  name: string
): number {
  if (!categories) return 0;
  return categories.find((c) => c.categoryName === name)?.score ?? 0;
}

interface VerifyPageProps {
  deviceId: string;
  deviceTag: string;
  onNavigate: (to: RoutePath) => void;
}

export function VerifyPage({ deviceId, deviceTag, onNavigate }: VerifyPageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const meshCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const deviceIdRef = useRef<string>(deviceId);
  const wsRef = useRef<WebSocket | null>(null);
  const rafRef = useRef<number | null>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const objectDetectorRef = useRef<ObjectDetector | null>(null);
  const [objGuardStatus, setObjGuardStatus] = useState<"loading" | "gpu" | "cpu" | "error">("loading");
  const lastObjTsRef = useRef(0);
  const deviceStreakRef = useRef(0);
  const lastObjectCheckRef = useRef(0);
  const sessionRef = useRef<CreateSessionResponse | null>(null);

  const challengeEngineRef = useRef(new ActiveChallengeEngine());
  const rppgRef = useRef(new PosRppgEstimator());
  const antiSpoofRef = useRef(new PassiveAntiSpoofEngine());
  const forensicsWorkerRef = useRef<Worker | null>(null);
  const workerBusyRef = useRef(false);
  const latestForensicsRef = useRef<ForensicsMetrics>({
    blurScore: 35,
    brightness: 120,
    glareRatio: 0.02,
    moireScore: 0.12,
    bezelScore: 0.05,
    colorCastScore: 0.08,
    textureEntropy: 0.55,
    frameHash: "0000000000000000",
  });

  const statsRef = useRef({
    seq: 0,
    startedAt: 0,
    lastWsSend: 0,
    lastFrameTs: 0,
    fpsSamples: [] as number[],
    yawHistory: [] as number[],
    sumPassive: 0,
    sumMoire: 0,
    sumGlare: 0,
    sumBlur: 0,
    count: 0,
    lastRppgBpm: 0,
    lastRppgSnr: 0,
    lastRppgConfidence: 0,
    completedSteps: [] as ChallengeType[],
    keyframes: [] as KeyframeSubmission[],
    submitted: false,
  });

  const [phase, setPhase] = useState<Phase>("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [challenges, setChallenges] = useState<ChallengeStep[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [stepProgress, setStepProgress] = useState(0);
  const [hint, setHint] = useState("Click Start Verification to begin");
  const [metrics, setMetrics] = useState<LiveMetrics>(INITIAL_METRICS);
  const [moireHistory, setMoireHistory] = useState<number[]>([]);
  const [spoofHistory, setSpoofHistory] = useState<number[]>([]);
  const [verdict, setVerdict] = useState<VerificationResult | null>(null);
  const [capturedKeyframes, setCapturedKeyframes] = useState<KeyframeSubmission[]>([]);
  const [auditRefreshKey, setAuditRefreshKey] = useState(0);
  const [screenWarning, setScreenWarning] = useState<{
    reason: string;
    detectedDevice?: string;
    detectedConfidence?: number;
    moireScore: number;
    realProb: number;
    bezelScore: number;
    colorCastScore: number;
  } | null>(null);
  const screenStreakRef = useRef(0);
  const [events, setEvents] = useState<VerificationEvent[]>([]);
  const [counters, setCounters] = useState({
    blinks: 0,
    maxYawAbs: 0,
    maxSmile: 0,
    maxJaw: 0,
    frames: 0,
    keyframes: 0,
  });
  const eventSeqRef = useRef(0);
  const momentRef = useRef({
    eyeClosed: false,
    lastFaceCount: -1,
    lastPoseEventTs: 0,
    lastSmileEventTs: 0,
    lastJawEventTs: 0,
    blinks: 0,
    maxYawAbs: 0,
    maxSmile: 0,
    maxJaw: 0,
  });

  const pushEvent = useCallback((level: EventLevel, tag: string, message: string) => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const ss = String(now.getSeconds()).padStart(2, "0");
    const ms = String(Math.floor(now.getMilliseconds() / 10)).padStart(2, "0");
    const entry: VerificationEvent = {
      id: ++eventSeqRef.current,
      time: `${hh}:${mm}:${ss}.${ms}`,
      level,
      tag,
      message,
    };
    setEvents((prev) => [entry, ...prev.slice(0, 39)]);
  }, []);
  const [showMesh, setShowMesh] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [enrolledProfiles, setEnrolledProfiles] = useState<BiodataProfile[]>([]);
  const [recognizedMatch, setRecognizedMatch] = useState<{
    profile: BiodataProfile;
    score: number;
  } | null>(null);
  const enrolledProfilesRef = useRef<BiodataProfile[]>([]);
  useEffect(() => {
    enrolledProfilesRef.current = enrolledProfiles;
  }, [enrolledProfiles]);
  const [profileSearch, setProfileSearch] = useState("");
  const [selectedProfileId, setSelectedProfileId] = useState<string>(() => {
    try {
      return sessionStorage.getItem("sentinex_selected_profile") ?? "";
    } catch {
      return "";
    }
  });
  const selectedProfileIdRef = useRef(selectedProfileId);

  useEffect(() => {
    selectedProfileIdRef.current = selectedProfileId;
    try {
      if (selectedProfileId) {
        sessionStorage.setItem("sentinex_selected_profile", selectedProfileId);
      }
    } catch {
      // ignore
    }
  }, [selectedProfileId]);

  useEffect(() => {
    fetch("/api/profiles", { headers: { "x-device-id": deviceIdRef.current } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items?: BiodataProfile[] } | null) => {
        if (d?.items) {
          setEnrolledProfiles(d.items);
          if (!selectedProfileIdRef.current && d.items[0]) {
            setSelectedProfileId(d.items[0].idNumber);
          }
        }
      })
      .catch(() => undefined);
  }, []);
  const [apiHealth, setApiHealth] = useState<{
    online: boolean;
    storage: string;
    isolation: string;
  }>({ online: false, storage: "checking", isolation: "per-device" });
  const showMeshRef = useRef(true);
  const soundEnabledRef = useRef(true);

  useEffect(() => {
    showMeshRef.current = showMesh;
  }, [showMesh]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Live backend health check
  useEffect(() => {
    let active = true;
    const checkHealth = async () => {
      try {
        const res = await fetch("/api/health");
        if (res.ok && active) {
          const d = (await res.json()) as {
            storage?: string;
            isolation?: string;
          };
          setApiHealth({
            online: true,
            storage: d.storage ?? "in-memory",
            isolation: d.isolation ?? "per-device",
          });
        } else if (active) {
          setApiHealth((h) => ({ ...h, online: false }));
        }
      } catch {
        if (active) setApiHealth((h) => ({ ...h, online: false }));
      }
    };
    void checkHealth();
    const timer = setInterval(checkHealth, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  // Keyboard shortcuts: M = toggle mesh, S = toggle sound
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === "m" || e.key === "M") {
        setShowMesh((v) => !v);
      } else if (e.key === "s" || e.key === "S") {
        setSoundEnabled((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    try {
      const worker = new Worker(
        new URL("../workers/forensics.worker.ts", import.meta.url),
        { type: "module" }
      );
      worker.onmessage = (evt: MessageEvent<ForensicsWorkerResponse>) => {
        latestForensicsRef.current = evt.data.metrics;
        workerBusyRef.current = false;
      };
      worker.onerror = () => {
        forensicsWorkerRef.current = null;
        workerBusyRef.current = false;
      };
      forensicsWorkerRef.current = worker;
    } catch {
      forensicsWorkerRef.current = null;
    }
    return () => {
      forensicsWorkerRef.current?.terminate();
      forensicsWorkerRef.current = null;
    };
  }, []);

  const cleanup = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const captureKeyframe = useCallback(async (stepType: string) => {
    const video = videoRef.current;
    if (!video) return;
    const c = document.createElement("canvas");
    c.width = 480;
    c.height = 360;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, c.width, c.height);
    const dataUrl = c.toDataURL("image/jpeg", 0.82);
    const base64 = dataUrl.split(",")[1] ?? "";
    const sha256 = await sha256Hex(base64);
    statsRef.current.keyframes.push({
      stepType,
      ts: Date.now(),
      dataUrl,
      sha256,
    });
  }, []);

  const submitSession = useCallback(async () => {
    const session = sessionRef.current;
    if (!session || statsRef.current.submitted) return;
    statsRef.current.submitted = true;
    setPhase("submitting");
    setHint("Evaluating multi-layer biometric signals on server...");

    const st = statsRef.current;
    const denom = Math.max(1, st.count);

    // Ensure at least one keyframe exists
    if (st.keyframes.length === 0) {
      await captureKeyframe("FALLBACK");
    }

    const digestPayload = [
      session.sessionId,
      session.nonce,
      st.completedSteps.join(","),
      st.count,
      (st.sumPassive / denom).toFixed(4),
    ].join("|");
    const clientDigest = await sha256Hex(digestPayload);
    // Extract descriptors across all captured keyframes and pick the cleanest frontal match
    let liveDescriptor: number[] | undefined;
    try {
      const enrolled = enrolledProfilesRef.current.find(
        (p) => p.idNumber === selectedProfileIdRef.current
      );
      if (st.keyframes.length > 0) {
        const descriptors = await Promise.all(
          st.keyframes.map((k) => computeImageDescriptorFromDataUrl(k.dataUrl))
        );
        if (enrolled?.descriptor?.length) {
          let bestIdx = 0;
          let bestDot = -Infinity;
          descriptors.forEach((d, idx) => {
            let dot = 0;
            const len = Math.min(d.length, enrolled.descriptor.length);
            for (let i = 0; i < len; i++) dot += d[i] * enrolled.descriptor[i];
            if (dot > bestDot) {
              bestDot = dot;
              bestIdx = idx;
            }
          });
          liveDescriptor = descriptors[bestIdx];
        } else {
          liveDescriptor = descriptors[0];
        }
      }
    } catch {
      liveDescriptor = undefined;
    }

    try {
      const res = await fetch(`/api/sessions/${session.sessionId}/submit`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-device-id": deviceIdRef.current,
        },
        body: JSON.stringify({
          sessionId: session.sessionId,
          nonce: session.nonce,
          completedSteps:
            st.completedSteps.length > 0
              ? st.completedSteps
              : [session.challenges[0].type],
          durationMs: Math.max(100, Date.now() - st.startedAt),
          summary: {
            avgPassiveRealProb: Number((st.sumPassive / denom).toFixed(3)),
            avgMoireScore: Number((st.sumMoire / denom).toFixed(3)),
            avgGlareRatio: Number((st.sumGlare / denom).toFixed(4)),
            avgBlurScore: Number((st.sumBlur / denom).toFixed(1)),
            rppgBpm: st.lastRppgBpm,
            rppgSnr: st.lastRppgSnr,
            rppgConfidence: st.lastRppgConfidence,
            frameCount: Math.max(1, st.count),
            passiveMode: antiSpoofRef.current.getMode(),
          },
          keyframes: st.keyframes.slice(0, 6),
          liveDescriptor,
          selectedProfileId: selectedProfileIdRef.current || undefined,
          clientDigest,
        }),
      });

      if (!res.ok) {
        throw new Error(`Verification API failed (${res.status})`);
      }

      const data = (await res.json()) as VerificationResult;
      setCapturedKeyframes([...st.keyframes]);
      setVerdict(data);
      setAuditRefreshKey((k) => k + 1);
      if (soundEnabledRef.current) {
        playChime(data.verdict === "PASS" ? "pass" : "alert");
      }
      setPhase("done");
      cleanup();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Submission failed");
      setPhase("error");
      cleanup();
    }
  }, [captureKeyframe, cleanup]);

  const startVerification = useCallback(async () => {
    cleanup();
    setErrorMsg(null);
    setVerdict(null);
    setCapturedKeyframes([]);
    setScreenWarning(null);
    screenStreakRef.current = 0;
    deviceStreakRef.current = 0;
    lastObjectCheckRef.current = 0;
    lastObjTsRef.current = 0;
    setEvents([]);
    setCounters({ blinks: 0, maxYawAbs: 0, maxSmile: 0, maxJaw: 0, frames: 0, keyframes: 0 });
    momentRef.current = {
      eyeClosed: false,
      lastFaceCount: -1,
      lastPoseEventTs: 0,
      lastSmileEventTs: 0,
      lastJawEventTs: 0,
      blinks: 0,
      maxYawAbs: 0,
      maxSmile: 0,
      maxJaw: 0,
    };
    setMoireHistory([]);
    pushEvent("info", "INIT", "Camera requested — starting biometric pipeline");
    setSpoofHistory([]);
    setMetrics(INITIAL_METRICS);
    setPhase("initializing");
    setHint("Requesting secure challenge session & loading vision models...");

    statsRef.current = {
      seq: 0,
      startedAt: Date.now(),
      lastWsSend: 0,
      lastFrameTs: performance.now(),
      fpsSamples: [],
      yawHistory: [],
      sumPassive: 0,
      sumMoire: 0,
      sumGlare: 0,
      sumBlur: 0,
      count: 0,
      lastRppgBpm: 0,
      lastRppgSnr: 0,
      lastRppgConfidence: 0,
      completedSteps: [],
      keyframes: [],
      submitted: false,
    };
    rppgRef.current.reset();

    try {
      // 1. Request camera
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: "user",
        },
        audio: false,
      });
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      // 2. Create session on Fastify backend (bound to this device only)
      const sessRes = await fetch("/api/sessions", {
        method: "POST",
        headers: { "x-device-id": deviceIdRef.current },
      });
      if (!sessRes.ok) {
        throw new Error("Could not connect to Fastify API on port 4000");
      }
      const session = (await sessRes.json()) as CreateSessionResponse;
      sessionRef.current = session;
      setChallenges(session.challenges);
      challengeEngineRef.current.load(session.challenges);
      setActiveIndex(0);
      setStepProgress(0);
      pushEvent(
        "ok",
        "SESSION",
        `Nonce issued (${session.nonce.slice(0, 8)}…) · ${session.challenges.length} challenges queued`
      );

      // 3. Connect WebSocket via Vite proxy (device-scoped)
      const wsProto = window.location.protocol === "https:" ? "wss" : "ws";
      const wsUrl = `${wsProto}://${window.location.host}/ws/sessions/${session.sessionId}/stream?nonce=${session.nonce}&deviceId=${encodeURIComponent(deviceIdRef.current)}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setMetrics((m) => ({ ...m, wsConnected: true }));
        pushEvent("ok", "WS", "Real-time telemetry stream connected");
      };
      ws.onclose = () => {
        setMetrics((m) => ({ ...m, wsConnected: false }));
      };
      ws.onmessage = (evt) => {
        const msg = JSON.parse(evt.data) as WsServerMessage;
        if (msg.type === "telemetry_ack") {
          setMetrics((m) => ({
            ...m,
            serverRiskEstimate: msg.serverRiskEstimate,
            serverFlags: msg.flags,
          }));
        }
      };

      // 4. Initialize optional ONNX anti-spoof engine
      await antiSpoofRef.current.init();

      // 5. Initialize MediaPipe FaceLandmarker + ObjectDetector (cell phone / screen guard)
      if (!landmarkerRef.current || !objectDetectorRef.current) {
        const vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm"
        );
        if (!landmarkerRef.current) {
          landmarkerRef.current = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath:
                "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
              delegate: "GPU",
            },
            runningMode: "VIDEO",
            numFaces: 2,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: true,
          });
        }
        if (!objectDetectorRef.current) {
          const objOptions = (delegate: "GPU" | "CPU") => ({
            baseOptions: {
              modelAssetPath:
                "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite",
              delegate,
            },
            runningMode: "VIDEO" as const,
            scoreThreshold: 0.50,
            maxResults: 4,
            categoryAllowlist: ["cell phone", "laptop", "tv", "book"],
          });
          try {
            objectDetectorRef.current = await ObjectDetector.createFromOptions(
              vision,
              objOptions("GPU")
            );
            setObjGuardStatus("gpu");
            pushEvent("ok", "OBJ", "ObjectDetector loaded (GPU delegate · phone/screen/book guard)");
          } catch (gpuErr) {
            try {
              objectDetectorRef.current = await ObjectDetector.createFromOptions(
                vision,
                objOptions("CPU")
              );
              setObjGuardStatus("cpu");
              pushEvent("ok", "OBJ", "ObjectDetector loaded (CPU fallback · phone/screen/book guard)");
            } catch (cpuErr) {
              objectDetectorRef.current = null;
              setObjGuardStatus("error");
              pushEvent(
                "alert",
                "OBJ",
                `ObjectDetector failed to load: ${cpuErr instanceof Error ? cpuErr.message : String(gpuErr)}`
              );
            }
          }
        }
      }

      setPhase("verifying");
      pushEvent("ok", "MODELS", "MediaPipe 3D FaceLandmarker active");

      const workCanvas =
        workCanvasRef.current ?? document.createElement("canvas");
      workCanvas.width = 160;
      workCanvas.height = 120;
      workCanvasRef.current = workCanvas;
      const workCtx = workCanvas.getContext("2d", { willReadFrequently: true });

      const loop = () => {
        const video = videoRef.current;
        const landmarker = landmarkerRef.current;
        if (!video || !landmarker || !workCtx || statsRef.current.submitted) {
          return;
        }

        const now = performance.now();
        if (video.readyState >= 2) {
          const dt = Math.max(1, now - statsRef.current.lastFrameTs);
          statsRef.current.lastFrameTs = now;
          const instantFps = 1000 / dt;
          statsRef.current.fpsSamples.push(instantFps);
          if (statsRef.current.fpsSamples.length > 15) {
            statsRef.current.fpsSamples.shift();
          }
          const fps = Math.round(
            statsRef.current.fpsSamples.reduce((a, b) => a + b, 0) /
              statsRef.current.fpsSamples.length
          );

          // Run MediaPipe FaceLandmarker
          const mpResult = landmarker.detectForVideo(video, now);
          const faceCount = mpResult.faceLandmarks.length;
          const facePresent = faceCount === 1;

          // Run MediaPipe ObjectDetector (~6 Hz) to catch physical cell phone / tablet / laptop / printed photo
          if (
            objectDetectorRef.current &&
            now - lastObjectCheckRef.current > 160
          ) {
            lastObjectCheckRef.current = now;
            const objTs = Math.max(lastObjTsRef.current + 1, Math.floor(now));
            lastObjTsRef.current = objTs;
            try {
              const objResult = objectDetectorRef.current.detectForVideo(video, objTs);
              const hit = objResult.detections.find((d) =>
                d.categories.some(
                  (c) =>
                    c.score >= 0.50 &&
                    ["cell phone", "laptop", "tv", "book"].includes(
                      c.categoryName.toLowerCase()
                    )
                )
              );
              if (hit) {
                const bestCat = hit.categories[0];
                const label = bestCat.categoryName.toUpperCase();
                const conf = Math.round(bestCat.score * 100);
                deviceStreakRef.current += 1;
                pushEvent(
                  "alert",
                  "DEVICE",
                  `Detected ${label} (${conf}%) — strike ${deviceStreakRef.current}/3`
                );
                // Trigger hard-abort warning popup after 3 consecutive high-confidence hits (~0.5s)
                if (deviceStreakRef.current >= 3) {
                  statsRef.current.submitted = true;
                  statsRef.current.keyframes = [];
                  statsRef.current.completedSteps = [];
                  setCapturedKeyframes([]);
                  setChallenges([]);
                  setPhase("idle");
                  setHint(`Verification blocked — ${bestCat.categoryName} detected`);
                  setScreenWarning({
                    reason: `Detected a "${bestCat.categoryName}" (${conf}% confidence) in front of the camera.`,
                    detectedDevice: label,
                    detectedConfidence: conf,
                    moireScore: latestForensicsRef.current.moireScore,
                    realProb: 0,
                    bezelScore: latestForensicsRef.current.bezelScore,
                    colorCastScore: latestForensicsRef.current.colorCastScore,
                  });
                  if (soundEnabledRef.current) {
                    playChime("alert");
                  }
                  cleanup();
                  return;
                }
              } else {
                deviceStreakRef.current = Math.max(0, deviceStreakRef.current - 1);
              }
            } catch {
              // Keep frame loop alive if a single detector call fails
            }
          }

          // Pose & Blendshapes
          let headPose = { yaw: 0, pitch: 0, roll: 0 };
          let blinkLeft = 0;
          let blinkRight = 0;
          let smile = 0;
          let jawOpen = 0;

          if (faceCount >= 1) {
            const mat = mpResult.facialTransformationMatrixes?.[0]?.data;
            if (mat) {
              headPose = extractHeadPoseFromMatrix(mat);
            }
            const cats = mpResult.faceBlendshapes?.[0]?.categories;
            blinkLeft = getBlendshape(cats, "eyeBlinkLeft");
            blinkRight = getBlendshape(cats, "eyeBlinkRight");
            smile =
              (getBlendshape(cats, "mouthSmileLeft") +
                getBlendshape(cats, "mouthSmileRight")) /
              2;
            jawOpen = getBlendshape(cats, "jawOpen");
          }

          // Moment-by-moment biometric event logging
          const mom = momentRef.current;
          if (faceCount !== mom.lastFaceCount) {
            mom.lastFaceCount = faceCount;
            if (faceCount === 1) {
              pushEvent("ok", "FACE", "Single face locked — tracking 478 3D landmarks");
            } else if (faceCount === 0) {
              pushEvent("warn", "FACE", "Face lost — please center inside the oval");
            } else {
              pushEvent("alert", "FACE", `Multiple faces detected (${faceCount}) — only 1 allowed`);
            }
          }

          if (facePresent) {
            const absYaw = Math.abs(headPose.yaw);
            if (absYaw > mom.maxYawAbs) mom.maxYawAbs = absYaw;
            if (smile > mom.maxSmile) mom.maxSmile = smile;
            if (jawOpen > mom.maxJaw) mom.maxJaw = jawOpen;

            const avgBlink = (blinkLeft + blinkRight) / 2;
            if (avgBlink > 0.48 && !mom.eyeClosed) {
              mom.eyeClosed = true;
            } else if (avgBlink < 0.22 && mom.eyeClosed) {
              mom.eyeClosed = false;
              mom.blinks += 1;
              pushEvent("info", "BLINK", `Natural blink #${mom.blinks} detected`);
            }

            const nowMs = Date.now();
            if (absYaw >= 14 && nowMs - mom.lastPoseEventTs > 1100) {
              mom.lastPoseEventTs = nowMs;
              pushEvent(
                "info",
                "POSE",
                `Head turned ${headPose.yaw < 0 ? "LEFT" : "RIGHT"} (yaw ${headPose.yaw.toFixed(0)}°, pitch ${headPose.pitch.toFixed(0)}°)`
              );
            }
            if (smile >= 0.45 && nowMs - mom.lastSmileEventTs > 1400) {
              mom.lastSmileEventTs = nowMs;
              pushEvent("info", "EXPR", `Smile expression detected (${Math.round(smile * 100)}%)`);
            }
            if (jawOpen >= 0.38 && nowMs - mom.lastJawEventTs > 1400) {
              mom.lastJawEventTs = nowMs;
              pushEvent("info", "EXPR", `Mouth opening detected (${Math.round(jawOpen * 100)}%)`);
            }
          }

          // Optional live face landmark mesh & head-pose vector overlay
          const meshCanvas = meshCanvasRef.current;
          if (meshCanvas) {
            const mctx = meshCanvas.getContext("2d");
            if (mctx) {
              mctx.clearRect(0, 0, meshCanvas.width, meshCanvas.height);
              if (showMeshRef.current && faceCount >= 1) {
                const lms = mpResult.faceLandmarks[0];
                const ptXY = (idx: number): [number, number] | null => {
                  const p = lms[idx];
                  return p ? [(1 - p.x) * meshCanvas.width, p.y * meshCanvas.height] : null;
                };

                const drawPath = (indices: number[], stroke: string, width = 1.0, closed = true) => {
                  mctx.strokeStyle = stroke;
                  mctx.lineWidth = width;
                  mctx.beginPath();
                  indices.forEach((idx, k) => {
                    const xy = ptXY(idx);
                    if (!xy) return;
                    if (k === 0) mctx.moveTo(xy[0], xy[1]);
                    else mctx.lineTo(xy[0], xy[1]);
                  });
                  if (closed) mctx.closePath();
                  mctx.stroke();
                };

                const drawStruts = (pairs: [number, number][], stroke: string, width = 0.7) => {
                  mctx.strokeStyle = stroke;
                  mctx.lineWidth = width;
                  mctx.beginPath();
                  for (const [a, b] of pairs) {
                    const pa = ptXY(a);
                    const pb = ptXY(b);
                    if (!pa || !pb) continue;
                    mctx.moveTo(pa[0], pa[1]);
                    mctx.lineTo(pb[0], pb[1]);
                  }
                  mctx.stroke();
                };

                // 3D holographic cross-surface depth triangulation (platinum-ice palette)
                drawStruts(
                  [
                    [10, 168], [10, 109], [10, 338], [168, 6], [6, 197], [197, 195], [195, 5], [5, 4], [4, 1],
                    [168, 55], [168, 285], [168, 133], [168, 362],
                    [33, 234], [263, 454], [1, 61], [1, 291], [1, 152], [1, 50], [1, 280],
                    [50, 234], [50, 61], [50, 127], [280, 454], [280, 291], [280, 356],
                    [61, 172], [291, 397], [17, 152], [152, 148], [152, 377],
                    [105, 159], [334, 386], [70, 127], [300, 356],
                  ],
                  "rgba(186, 230, 253, 0.24)",
                  0.75
                );

                // Face oval outer shell
                drawPath(
                  [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109],
                  "rgba(226, 232, 240, 0.42)",
                  1.15
                );

                // Eyebrows
                drawPath([70, 63, 105, 66, 107], "rgba(186, 230, 253, 0.62)", 1.0, false);
                drawPath([300, 293, 334, 296, 336], "rgba(186, 230, 253, 0.62)", 1.0, false);

                // Eyes (high-precision contours)
                drawPath([33, 160, 158, 133, 153, 144], "rgba(125, 211, 252, 0.9)", 1.25);
                drawPath([362, 385, 387, 263, 373, 380], "rgba(125, 211, 252, 0.9)", 1.25);

                // Nose bridge & nostrils
                drawPath([168, 6, 197, 195, 5, 4, 1], "rgba(241, 245, 249, 0.72)", 1.15, false);
                drawPath([98, 97, 2, 326, 327], "rgba(148, 163, 184, 0.6)", 1.0, false);

                // Outer & inner lips
                drawPath(
                  [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185],
                  "rgba(125, 211, 252, 0.72)",
                  1.05
                );
                drawPath(
                  [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191],
                  "rgba(94, 234, 212, 0.55)",
                  0.85
                );

                // Full 478-point depth-tinted holographic vertex cloud
                for (let i = 0; i < lms.length; i++) {
                  const pt = lms[i];
                  const x = (1 - pt.x) * meshCanvas.width;
                  const y = pt.y * meshCanvas.height;
                  // Closer z values glow brighter ice-white
                  const alpha = Math.max(0.22, Math.min(0.95, 0.65 - pt.z * 3.5));
                  mctx.fillStyle = `rgba(224, 242, 254, ${alpha.toFixed(2)})`;
                  mctx.fillRect(x - 0.85, y - 0.85, 1.7, 1.7);
                }

                // Nose tip 3D pose vector + precision target reticle (teal/ice-white)
                const nose = lms[1];
                if (nose) {
                  const nx = (1 - nose.x) * meshCanvas.width;
                  const ny = nose.y * meshCanvas.height;
                  const vx = nx + headPose.yaw * 1.9;
                  const vy = ny + headPose.pitch * 1.9;
                  mctx.strokeStyle = "rgba(94, 234, 212, 0.92)";
                  mctx.lineWidth = 2.0;
                  mctx.beginPath();
                  mctx.moveTo(nx, ny);
                  mctx.lineTo(vx, vy);
                  mctx.stroke();

                  mctx.strokeStyle = "rgba(224, 242, 254, 0.7)";
                  mctx.lineWidth = 1.2;
                  mctx.beginPath();
                  mctx.arc(vx, vy, 6, 0, Math.PI * 2);
                  mctx.stroke();

                  mctx.fillStyle = "#5eead4";
                  mctx.beginPath();
                  mctx.arc(vx, vy, 2.6, 0, Math.PI * 2);
                  mctx.fill();
                }
              }
            }
          }

          // Offload 2D FFT + texture forensics to Web Worker (with sync fallback)
          workCtx.drawImage(video, 0, 0, workCanvas.width, workCanvas.height);
          const imgData = workCtx.getImageData(
            0,
            0,
            workCanvas.width,
            workCanvas.height
          );
          if (forensicsWorkerRef.current && !workerBusyRef.current) {
            workerBusyRef.current = true;
            const copy = new Uint8ClampedArray(imgData.data).buffer;
            forensicsWorkerRef.current.postMessage(
              {
                id: statsRef.current.seq,
                width: workCanvas.width,
                height: workCanvas.height,
                buffer: copy,
              },
              [copy]
            );
          } else if (!forensicsWorkerRef.current) {
            latestForensicsRef.current = analyzeImageForensics(imgData);
          }
          const forensics = latestForensicsRef.current;

          // Forehead/cheek skin ROI average RGB for rPPG (POS)
          if (facePresent) {
            const roiX = Math.floor(workCanvas.width * 0.38);
            const roiY = Math.floor(workCanvas.height * 0.28);
            const roiW = Math.floor(workCanvas.width * 0.24);
            const roiH = Math.floor(workCanvas.height * 0.20);
            let rSum = 0;
            let gSum = 0;
            let bSum = 0;
            let px = 0;
            for (let y = roiY; y < roiY + roiH; y++) {
              for (let x = roiX; x < roiX + roiW; x++) {
                const idx = (y * workCanvas.width + x) * 4;
                rSum += imgData.data[idx];
                gSum += imgData.data[idx + 1];
                bSum += imgData.data[idx + 2];
                px++;
              }
            }
            if (px > 0) {
              rppgRef.current.push({
                ts: Date.now(),
                r: rSum / px,
                g: gSum / px,
                b: bSum / px,
              });
            }
          }

          const rppg = rppgRef.current.estimate();

          // Movement variance proxy for parallax liveliness
          statsRef.current.yawHistory.push(headPose.yaw);
          if (statsRef.current.yawHistory.length > 30) {
            statsRef.current.yawHistory.shift();
          }
          const yMean =
            statsRef.current.yawHistory.reduce((a, b) => a + b, 0) /
            Math.max(1, statsRef.current.yawHistory.length);
          const yawVar = Math.sqrt(
            statsRef.current.yawHistory.reduce(
              (a, b) => a + (b - yMean) * (b - yMean),
              0
            ) / Math.max(1, statsRef.current.yawHistory.length)
          );

          const passive = antiSpoofRef.current.score(forensics, yawVar);
          // When minifasnet_v2.onnx is deployed, run real WebGPU/WASM neural inference every ~8 frames
          if (
            antiSpoofRef.current.isNeuralLoaded() &&
            statsRef.current.count % 8 === 0
          ) {
            void antiSpoofRef.current.runOnnx(imgData);
          }

          // Secondary spectral guard (single unified mode, calibrated from real replay captures):
          // Hard-aborts with zero data saved when screen/bezel/moiré + anti-spoof drop appear together.
          const isExtremeReplay =
            statsRef.current.count > 12 &&
            ((forensics.moireScore >= 0.45 && passive.realProb < 0.72) ||
              forensics.moireScore >= 0.58);

          if (isExtremeReplay) {
            screenStreakRef.current += 1;
          } else {
            screenStreakRef.current = Math.max(0, screenStreakRef.current - 1);
          }

          if (screenStreakRef.current >= 10) {
            statsRef.current.submitted = true;
            statsRef.current.keyframes = [];
            statsRef.current.completedSteps = [];
            setCapturedKeyframes([]);
            setChallenges([]);
            setPhase("idle");
            setHint("Verification aborted — screen replay detected");
            setScreenWarning({
              reason:
                "A mobile screen, monitor, or recorded video replay was detected via spectral/bezel forensics.",
              moireScore: forensics.moireScore,
              realProb: passive.realProb,
              bezelScore: forensics.bezelScore,
              colorCastScore: forensics.colorCastScore,
            });
            if (soundEnabledRef.current) {
              playChime("alert");
            }
            cleanup();
            return;
          }

          // Update running summary stats
          statsRef.current.sumPassive += passive.realProb;
          statsRef.current.sumMoire += forensics.moireScore;
          statsRef.current.sumGlare += forensics.glareRatio;
          statsRef.current.sumBlur += forensics.blurScore;
          statsRef.current.count++;
          statsRef.current.lastRppgBpm = rppg.bpm;
          statsRef.current.lastRppgSnr = rppg.snr;
          statsRef.current.lastRppgConfidence = rppg.confidence;

          // Active liveness state machine
          const challengeUpdate = challengeEngineRef.current.update({
            ts: Date.now(),
            headPose,
            blinkLeft,
            blinkRight,
            smile,
            jawOpen,
            facePresent,
          });

          setActiveIndex(challengeUpdate.activeIndex);
          setStepProgress(challengeUpdate.stepProgress);
          setHint(challengeUpdate.hint);

          if (challengeUpdate.completedStep) {
            const step = challengeUpdate.completedStep;
            statsRef.current.completedSteps.push(step.type);
            pushEvent(
              "ok",
              "PASS",
              `Challenge "${step.label}" verified — keyframe sealed with SHA-256`
            );
            if (soundEnabledRef.current) {
              playChime("step");
            }
            void captureKeyframe(step.type);
            if (wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(
                JSON.stringify({
                  type: "step_completed",
                  stepIndex: step.index,
                  stepType: step.type,
                  ts: Date.now(),
                })
              );
            }
          }

          // Stream throttled telemetry over WebSocket (~6 Hz)
          if (
            wsRef.current?.readyState === WebSocket.OPEN &&
            now - statsRef.current.lastWsSend > 160
          ) {
            statsRef.current.lastWsSend = now;
            const telemetry: TelemetryFrame = {
              seq: statsRef.current.seq++,
              ts: Date.now(),
              faceCount,
              qualityOk: facePresent && forensics.blurScore > 16,
              blurScore: forensics.blurScore,
              brightness: forensics.brightness,
              headPose,
              blinkLeft,
              blinkRight,
              smile,
              jawOpen,
              passiveRealProb: passive.realProb,
              passiveMode: passive.mode,
              moireScore: forensics.moireScore,
              glareRatio: forensics.glareRatio,
              rppgBpm: rppg.bpm,
              rppgSnr: rppg.snr,
              rppgConfidence: rppg.confidence,
              activeStepIndex: challengeUpdate.activeIndex,
              stepProgress: challengeUpdate.stepProgress,
              frameHash: forensics.frameHash,
            };
            wsRef.current.send(
              JSON.stringify({ type: "telemetry", payload: telemetry })
            );

            setMoireHistory((prev) => [...prev.slice(-49), forensics.moireScore]);
            setSpoofHistory((prev) => [...prev.slice(-49), passive.realProb]);
            setCounters({
              blinks: momentRef.current.blinks,
              maxYawAbs: momentRef.current.maxYawAbs,
              maxSmile: momentRef.current.maxSmile,
              maxJaw: momentRef.current.maxJaw,
              frames: statsRef.current.count,
              keyframes: statsRef.current.keyframes.length,
            });
          }

          setMetrics((m) => ({
            ...m,
            fps,
            faceCount,
            yaw: headPose.yaw,
            pitch: headPose.pitch,
            roll: headPose.roll,
            blink: (blinkLeft + blinkRight) / 2,
            smile,
            blurScore: forensics.blurScore,
            brightness: forensics.brightness,
            glareRatio: forensics.glareRatio,
            moireScore: forensics.moireScore,
            passiveRealProb: passive.realProb,
            passiveMode: passive.mode,
            rppgBpm: rppg.bpm,
            rppgSnr: rppg.snr,
            rppgConfidence: rppg.confidence,
            rppgWaveform: rppg.waveform,
          }));

          if (challengeUpdate.allCompleted) {
            void submitSession();
            return;
          }
        }

        rafRef.current = requestAnimationFrame(loop);
      };

      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Failed to initialize camera or MediaPipe."
      );
      setPhase("error");
      cleanup();
    }
  }, [captureKeyframe, cleanup, submitSession]);

  const scanAndRecognize = useCallback(async () => {
    const profiles = enrolledProfilesRef.current;
    if (profiles.length === 0) {
      void startVerification();
      return;
    }

    cleanup();
    setVerdict(null);
    setRecognizedMatch(null);
    setErrorMsg(null);
    setPhase("recognizing");
    setHint("Scanning face against enrolled biodata registry…");
    pushEvent("info", "SCAN", "Face lookup initiated against biodata registry");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      // Brief pause for webcam auto-exposure & centering
      await new Promise((r) => setTimeout(r, 900));

      const video = videoRef.current;
      if (!video) throw new Error("Camera unavailable");
      const c = document.createElement("canvas");
      c.width = 480;
      c.height = 360;
      const ctx = c.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable");
      ctx.drawImage(video, 0, 0, c.width, c.height);
      const snapUrl = c.toDataURL("image/jpeg", 0.85);
      const liveDesc = await computeImageDescriptorFromDataUrl(snapUrl);

      // Find best cosine similarity match across all enrolled profiles
      let best: { profile: BiodataProfile; score: number } | null = null;
      for (const p of profiles) {
        if (!p.descriptor?.length) continue;
        let dot = 0;
        let nA = 0;
        let nB = 0;
        const len = Math.min(liveDesc.length, p.descriptor.length);
        for (let i = 0; i < len; i++) {
          dot += liveDesc[i] * p.descriptor[i];
          nA += liveDesc[i] * liveDesc[i];
          nB += p.descriptor[i] * p.descriptor[i];
        }
        const cos = dot / (Math.sqrt(nA) * Math.sqrt(nB) || 1);
        const pct = Math.round(Math.max(0, Math.min(100, cos * 100)));
        if (!best || pct > best.score) {
          best = { profile: p, score: pct };
        }
      }

      cleanup();

      if (best && best.score >= 52) {
        setSelectedProfileId(best.profile.idNumber);
        setRecognizedMatch(best);
        setPhase("recognized");
        if (soundEnabledRef.current) playChime("step");
        pushEvent(
          "ok",
          "MATCH",
          `Recognized "${best.profile.fullName}" (${best.profile.idNumber}) — ${best.score}% match`
        );
      } else {
        setPhase("unrecognized");
        pushEvent("warn", "MATCH", "No enrolled biodata matched this face");
      }
    } catch (err) {
      cleanup();
      setErrorMsg(err instanceof Error ? err.message : "Face recognition scan failed.");
      setPhase("error");
    }
  }, [cleanup, pushEvent, startVerification]);

  return (
    <div className="space-y-5">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Executive Studio Header */}
        <div className="surface-3d flex flex-wrap items-center justify-between gap-4 rounded-2xl px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.12] bg-white/[0.04] text-sky-400">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-[#f4f2ed]">
                  Live Verification Studio
                </h1>
                <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-emerald-300">
                  {phase === "verifying" ? "LIVE SCAN" : phase === "done" ? "COMPLETE" : "READY"}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Real-time 478-point 3D mesh, neural device guard &amp; spectral anti-spoofing
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 font-mono text-[11px]">
            <button
              onClick={() => setShowMesh((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-medium transition ${
                showMesh
                  ? "border-[#f4f2ed] bg-[#f4f2ed] text-[#07080b]"
                  : "border-white/[0.12] bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]"
              }`}
              title={showMesh ? "Click to disable face mesh (M)" : "Click to enable face mesh (M)"}
            >
              <Grid className="h-3.5 w-3.5" />
              {showMesh ? "Mesh: ON" : "Mesh: OFF"}
            </button>
            <button
              onClick={() => setSoundEnabled((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-medium transition ${
                soundEnabled
                  ? "border-sky-500/40 bg-sky-500/10 text-sky-300"
                  : "border-white/[0.12] bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]"
              }`}
              title="Toggle chime feedback (S)"
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              Sound
            </button>
            <span className="hidden items-center gap-1.5 rounded-full border border-white/[0.1] bg-[#06070a] px-3 py-1.5 text-[10px] text-slate-300 sm:inline-flex">
              <Lock className="h-3 w-3 text-emerald-400" />
              {deviceTag}
            </span>
          </div>
        </div>

        {/* Search & Select Enrolled Identity for Side-by-Side Comparison */}
        {enrolledProfiles.length > 0 && (
          <div className="surface-3d flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-neutral-400">
              <UserCheck className="h-3.5 w-3.5 text-sky-400" />
              <span>Compare Against:</span>
            </div>

            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-neutral-500" />
                <input
                  value={profileSearch}
                  onChange={(e) => setProfileSearch(e.target.value)}
                  placeholder="Search Name or STX ID…"
                  className="w-full rounded-full border border-white/[0.1] bg-[#06070a] py-1.5 pl-8 pr-3 font-mono text-[11px] text-[#f4f2ed] placeholder-neutral-500 focus:border-sky-400/60 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {enrolledProfiles
                  .filter((p) => {
                    const q = profileSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      p.fullName.toLowerCase().includes(q) ||
                      p.idNumber.toLowerCase().includes(q)
                    );
                  })
                  .slice(0, 4)
                  .map((p) => {
                    const active = selectedProfileId === p.idNumber;
                    return (
                      <button
                        key={p.idNumber}
                        onClick={() => setSelectedProfileId(p.idNumber)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition ${
                          active
                            ? "border-[#f4f2ed] bg-[#f4f2ed] font-semibold text-[#07080b]"
                            : "border-white/[0.1] bg-[#06070a] text-neutral-300 hover:border-white/[0.2]"
                        }`}
                      >
                        <img
                          src={p.photoDataUrl}
                          alt={p.fullName}
                          className="h-4 w-4 rounded-full object-cover"
                        />
                        <span className="max-w-[110px] truncate">{p.fullName}</span>
                        <span className={`font-mono text-[9px] ${active ? "text-neutral-600" : "text-sky-400"}`}>
                          {p.idNumber.split("-").pop()}
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>
        )}

        {/* Main Workspace */}
        <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
          <div className="space-y-4">
            {verdict ? (
              <div className="space-y-3">
                <VerdictCard
                  result={verdict}
                  keyframes={capturedKeyframes}
                  deviceTag={deviceTag}
                  onRestart={startVerification}
                />
                <div className="flex justify-end">
                  <button
                    onClick={() => onNavigate("/history")}
                    className="rounded-full border border-white/[0.12] bg-white/[0.03] px-4 py-2 font-mono text-xs font-medium text-[#f4f2ed] transition hover:bg-white/[0.08]"
                  >
                    View Full Audit &amp; Analytics →
                  </button>
                </div>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0c0e13]">
                {/* Autonomous 4-Stage Live Pipeline Strip */}
                <div className="grid grid-cols-4 divide-x divide-white/[0.06] border-b border-white/[0.07] bg-[#090a0e] font-mono text-[9px] uppercase tracking-wider">
                  {[
                    {
                      num: "01",
                      label: "Face Lock",
                      active: phase === "verifying" && metrics.faceCount === 1,
                      done: phase === "submitting" || (phase === "verifying" && activeIndex >= 1),
                    },
                    {
                      num: "02",
                      label: "Device Guard",
                      active: phase === "verifying" && objGuardStatus !== "error",
                      done: phase === "submitting" || (phase === "verifying" && activeIndex >= 2),
                    },
                    {
                      num: "03",
                      label: "Active Liveness",
                      active: phase === "verifying",
                      done: phase === "submitting" || (challenges.length > 0 && activeIndex >= challenges.length),
                    },
                    {
                      num: "04",
                      label: "Risk Verdict",
                      active: phase === "submitting",
                      done: phase === "done",
                    },
                  ].map((st) => (
                    <div
                      key={st.num}
                      className={`flex items-center justify-center gap-1.5 px-2 py-2.5 transition ${
                        st.done
                          ? "text-emerald-400"
                          : st.active
                          ? "bg-white/[0.03] text-[#f4f2ed]"
                          : "text-neutral-500"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          st.done
                            ? "bg-emerald-400"
                            : st.active
                            ? "animate-pulse bg-sky-400"
                            : "bg-neutral-700"
                        }`}
                      />
                      <span className="hidden sm:inline">{st.num} ·</span>
                      <span className="truncate">{st.label}</span>
                    </div>
                  ))}
                </div>

                <div className="relative aspect-[4/3] w-full bg-[#06070a]">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="h-full w-full -scale-x-100 object-cover"
                  />

                  <canvas
                    ref={meshCanvasRef}
                    width={640}
                    height={480}
                    className="pointer-events-none absolute inset-0 h-full w-full"
                  />

                  {phase === "verifying" && (
                    <>
                      <FaceOvalOverlay
                        progress={stepProgress}
                        facePresent={metrics.faceCount === 1}
                        qualityOk={metrics.blurScore > 16}
                      />
                      {/* Animated biometric scan sweep line */}
                      <div className="scan-line pointer-events-none absolute left-[24%] right-[24%] h-[1.5px] bg-gradient-to-r from-transparent via-[#f4f2ed]/85 to-transparent" />
                      {/* Bottom-left live micro-telemetry readout */}
                      <div className="pointer-events-none absolute bottom-3 left-3 hidden flex-col gap-0.5 rounded-lg border border-white/[0.1] bg-[#07080b]/85 px-2.5 py-1.5 font-mono text-[9px] text-neutral-300 backdrop-blur sm:flex">
                        <span className="text-sky-400">MESH: 478 PTS · {metrics.fps} FPS</span>
                        <span>POSE: Y {metrics.yaw.toFixed(0)}° · P {metrics.pitch.toFixed(0)}°</span>
                        <span className={objGuardStatus === "error" ? "text-rose-400" : "text-emerald-400"}>
                          OBJ GUARD: {objGuardStatus === "gpu" ? "ACTIVE (GPU)" : objGuardStatus === "cpu" ? "ACTIVE (CPU)" : objGuardStatus === "error" ? "OFFLINE" : "LOADING"}
                        </span>
                      </div>
                      {/* Bottom-right live blendshape bar */}
                      <div className="pointer-events-none absolute bottom-3 right-3 hidden flex-col gap-0.5 rounded-lg border border-white/[0.1] bg-[#07080b]/85 px-2.5 py-1.5 text-right font-mono text-[9px] text-neutral-300 backdrop-blur sm:flex">
                        <span>BLINK: {Math.round(metrics.blink * 100)}%</span>
                        <span>SMILE: {Math.round(metrics.smile * 100)}%</span>
                        <span>PULSE: {metrics.rppgBpm > 0 ? `${metrics.rppgBpm.toFixed(0)} BPM` : "…"}</span>
                      </div>
                    </>
                  )}

                  {phase === "idle" && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#06070a] p-6 text-center">
                      {/* Live 3D Wireframe Sphere Backdrop */}
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-55">
                        <div className="w-full max-w-md">
                          <OrbCanvas3D height={300} />
                        </div>
                      </div>

                      <div className="relative z-10 flex max-w-md flex-col items-center gap-4">
                        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/[0.14] bg-[#0c0e13]/90 text-[#f4f2ed] backdrop-blur">
                          <Camera className="h-5 w-5" />
                        </div>
                        <div className="space-y-1.5">
                          <h2 className="text-xl font-bold tracking-tight text-[#f4f2ed]">
                            Autonomous Liveness Studio
                          </h2>
                          <p className="text-xs leading-relaxed text-neutral-400">
                            Initializes 478-point 3D mesh, neural phone/device
                            blocker, 2D FFT spectral worker, and POS rPPG pulse
                            analysis in one click.
                          </p>
                        </div>

                        <div className="flex flex-wrap justify-center gap-1.5 font-mono text-[9px] uppercase tracking-wider text-neutral-300">
                          <span className="rounded-full border border-white/[0.1] bg-[#0c0e13]/90 px-2.5 py-1">478 PTS Mesh</span>
                          <span className="rounded-full border border-white/[0.1] bg-[#0c0e13]/90 px-2.5 py-1">Object Guard</span>
                          <span className="rounded-full border border-white/[0.1] bg-[#0c0e13]/90 px-2.5 py-1">2D FFT Worker</span>
                          <span className="rounded-full border border-white/[0.1] bg-[#0c0e13]/90 px-2.5 py-1">rPPG POS</span>
                        </div>

                        <button
                          onClick={enrolledProfiles.length > 0 ? scanAndRecognize : startVerification}
                          className="mt-1 inline-flex items-center gap-2 rounded-full bg-[#f4f2ed] px-7 py-2.5 text-xs font-semibold text-[#07080b] transition hover:bg-white"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          {enrolledProfiles.length > 0
                            ? "Scan Face & Recognize Identity"
                            : "Start Autonomous Verification"}
                        </button>
                      </div>
                    </div>
                  )}

                  {phase === "recognizing" && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#06070a]/55 backdrop-blur-[2px]">
                      <div className="scan-line pointer-events-none absolute left-[20%] right-[20%] h-[2px] bg-gradient-to-r from-transparent via-sky-400 to-transparent" />
                      <div className="flex items-center gap-2 rounded-full border border-sky-400/40 bg-[#07080b]/90 px-5 py-2.5 font-mono text-xs text-[#f4f2ed]">
                        <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
                        Scanning face against enrolled biodata…
                      </div>
                    </div>
                  )}

                  {phase === "recognized" && recognizedMatch && (
                    <div className="absolute inset-0 flex items-center justify-center bg-[#06070a]/92 p-6 backdrop-blur-sm">
                      <div className="w-full max-w-md rounded-2xl border border-emerald-500/40 bg-[#0c0e13] p-6 shadow-2xl">
                        <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-widest text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Identity Recognized
                          </span>
                          <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                            {recognizedMatch.score}% MATCH
                          </span>
                        </div>

                        <div className="mt-4 flex items-center gap-4">
                          <img
                            src={recognizedMatch.profile.photoDataUrl}
                            alt={recognizedMatch.profile.fullName}
                            className="h-20 w-20 shrink-0 rounded-xl border border-emerald-500/30 object-cover"
                          />
                          <div className="min-w-0 space-y-1">
                            <div className="truncate text-lg font-bold text-[#f4f2ed]">
                              {recognizedMatch.profile.fullName}
                            </div>
                            <div className="font-mono text-xs text-sky-400">
                              {recognizedMatch.profile.idNumber}
                            </div>
                            {recognizedMatch.profile.email && (
                              <div className="truncate font-mono text-[10px] text-neutral-400">
                                {recognizedMatch.profile.email}
                              </div>
                            )}
                            {recognizedMatch.profile.dob && (
                              <div className="font-mono text-[10px] text-neutral-500">
                                DOB: {recognizedMatch.profile.dob}
                              </div>
                            )}
                          </div>
                        </div>

                        <p className="mt-4 text-[11px] text-neutral-400">
                          Profile matched from the server registry. Confirm below
                          to begin the 4-step live biometric verification test.
                        </p>

                        <div className="mt-5 flex items-center gap-2">
                          <button
                            onClick={scanAndRecognize}
                            className="rounded-full border border-white/[0.14] bg-white/[0.04] px-4 py-2 text-xs font-medium text-neutral-200 hover:bg-white/[0.09]"
                          >
                            Not You? Rescan
                          </button>
                          <button
                            onClick={startVerification}
                            className="flex-1 rounded-full bg-[#f4f2ed] px-5 py-2 text-xs font-semibold text-[#07080b] transition hover:bg-white"
                          >
                            Start Liveness Test →
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {phase === "unrecognized" && (
                    <div className="absolute inset-0 flex items-center justify-center bg-[#06070a]/92 p-6 backdrop-blur-sm">
                      <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-[#0c0e13] p-6 text-center shadow-2xl">
                        <AlertCircle className="mx-auto h-9 w-9 text-amber-400" />
                        <h3 className="mt-3 text-lg font-bold text-[#f4f2ed]">
                          No Matching Biodata Found
                        </h3>
                        <p className="mt-1.5 text-xs text-neutral-400">
                          We couldn&apos;t match your face to an enrolled profile on
                          this device. Register your biodata first or continue as
                          a guest.
                        </p>
                        <div className="mt-5 flex flex-wrap justify-center gap-2">
                          <button
                            onClick={scanAndRecognize}
                            className="rounded-full border border-white/[0.14] bg-white/[0.04] px-4 py-2 text-xs text-neutral-200 hover:bg-white/[0.09]"
                          >
                            Rescan
                          </button>
                          <button
                            onClick={() => onNavigate("/enroll")}
                            className="rounded-full border border-sky-500/35 bg-sky-500/10 px-4 py-2 text-xs font-medium text-sky-300 hover:bg-sky-500/20"
                          >
                            Enroll Biodata
                          </button>
                          <button
                            onClick={startVerification}
                            className="rounded-full bg-[#f4f2ed] px-4 py-2 text-xs font-semibold text-[#07080b] hover:bg-white"
                          >
                            Continue Test
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {(phase === "initializing" || phase === "submitting") && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#06070a]/85 backdrop-blur-sm">
                      <Loader2 className="h-9 w-9 animate-spin text-sky-400" />
                      <p className="text-sm font-medium text-[#f4f2ed]">{hint}</p>
                    </div>
                  )}

                  {phase === "error" && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#06070a]/92 p-6 text-center">
                      <AlertCircle className="h-10 w-10 text-rose-400" />
                      <p className="max-w-md text-sm text-rose-300">{errorMsg}</p>
                      <button
                        onClick={startVerification}
                        className="rounded-full border border-white/[0.14] bg-white/[0.06] px-5 py-2 text-xs font-semibold text-[#f4f2ed] hover:bg-white/[0.12]"
                      >
                        Retry
                      </button>
                    </div>
                  )}

                  {/* Live Pre-Flight Quality Gate Pill */}
                  {phase === "verifying" && (() => {
                    const status =
                      metrics.faceCount === 0
                        ? { label: "NO FACE DETECTED", cls: "border-rose-500/40 bg-rose-500/15 text-rose-200" }
                        : metrics.faceCount > 1
                        ? { label: "MULTIPLE FACES — 1 ALLOWED", cls: "border-rose-500/40 bg-rose-500/15 text-rose-200" }
                        : metrics.brightness < 45
                        ? { label: "LOW LIGHTING", cls: "border-amber-500/40 bg-amber-500/15 text-amber-200" }
                        : metrics.blurScore < 16
                        ? { label: "HOLD STEADY — BLURRY", cls: "border-amber-500/40 bg-amber-500/15 text-amber-200" }
                        : { label: "QUALITY OK", cls: "border-emerald-500/40 bg-emerald-500/15 text-emerald-200" };
                    return (
                      <div
                        className={`absolute left-3 top-3 rounded-full border px-3 py-1 font-mono text-[10px] font-semibold backdrop-blur ${status.cls}`}
                      >
                        {status.label}
                      </div>
                    );
                  })()}

                  {/* Live Screen / Phone Replay Alert Pill */}
                  {phase === "verifying" && metrics.moireScore >= 0.62 && (
                    <div className="absolute right-3 top-3 animate-pulse rounded-full border border-rose-500/70 bg-rose-600/25 px-3 py-1 font-mono text-[10px] font-bold text-rose-200 shadow-lg backdrop-blur">
                      ⚠ SCREEN REPLAY ({Math.round(metrics.moireScore * 100)}%)
                    </div>
                  )}

                  {/* Live Active Challenge Overlay (Top Cue + Directional Arrows) */}
                  {phase === "verifying" && challenges[activeIndex] && (() => {
                    const active = challenges[activeIndex];
                    const isLeft = active.type === "TURN_LEFT";
                    const isRight = active.type === "TURN_RIGHT";
                    const isUp = active.type === "LOOK_UP";
                    const arrowMap: Record<string, string> = {
                      TURN_LEFT: "←",
                      TURN_RIGHT: "→",
                      LOOK_UP: "↑",
                      BLINK_TWICE: "◉",
                      SMILE: "◡",
                      OPEN_MOUTH: "○",
                    };
                    const pct = Math.round(stepProgress * 100);
                    return (
                      <>
                        {/* Floating top-center action banner */}
                        <div className="pointer-events-none absolute left-1/2 top-3 z-10 flex w-max max-w-[90%] -translate-x-1/2 flex-col items-center gap-1 rounded-2xl border border-white/[0.14] bg-[#07080b]/88 px-5 py-2.5 backdrop-blur-md">
                          <div className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-widest text-neutral-400">
                            <span>Step {activeIndex + 1} / {challenges.length}</span>
                            <span className="text-neutral-600">·</span>
                            <span className="text-emerald-400">{pct}%</span>
                          </div>
                          <div className="flex items-center gap-2 text-base font-bold tracking-tight text-[#f4f2ed]">
                            <span className="text-sky-400">{arrowMap[active.type]}</span>
                            <span>{active.label.toUpperCase()}</span>
                          </div>
                          <div className="mt-0.5 h-1 w-36 overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full bg-emerald-400 transition-all duration-150"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>

                        {/* Directional Arrow Indicators Flanking the Face Oval */}
                        {isLeft && (
                          <div className="pointer-events-none absolute left-[10%] top-1/2 -translate-y-1/2 animate-pulse font-mono text-5xl font-bold text-sky-400 drop-shadow-[0_0_16px_rgba(56,189,248,0.6)]">
                            ←
                          </div>
                        )}
                        {isRight && (
                          <div className="pointer-events-none absolute right-[10%] top-1/2 -translate-y-1/2 animate-pulse font-mono text-5xl font-bold text-sky-400 drop-shadow-[0_0_16px_rgba(56,189,248,0.6)]">
                            →
                          </div>
                        )}
                        {isUp && (
                          <div className="pointer-events-none absolute left-1/2 top-[22%] -translate-x-1/2 animate-pulse font-mono text-5xl font-bold text-sky-400 drop-shadow-[0_0_16px_rgba(56,189,248,0.6)]">
                            ↑
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {/* Active instruction banner */}
                  {phase === "verifying" && (
                    <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-white/[0.14] bg-[#07080b]/90 px-5 py-2 text-center backdrop-blur-md">
                      <p className="font-mono text-xs font-medium text-[#f4f2ed]">
                        {hint}
                      </p>
                    </div>
                  )}
                </div>

                {/* Enhanced 4-Step Challenge Stepper */}
                {challenges.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 border-t border-white/[0.07] bg-[#090a0e] p-3 sm:grid-cols-4">
                    {challenges.map((step, i) => {
                      const done = i < activeIndex;
                      const current = i === activeIndex && phase === "verifying";
                      const pct = done ? 100 : current ? Math.round(stepProgress * 100) : 0;
                      return (
                        <div
                          key={step.type}
                          className={`relative overflow-hidden rounded-xl border px-3 py-2 text-xs transition ${
                            done
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                              : current
                              ? "border-sky-400/50 bg-white/[0.04] text-[#f4f2ed]"
                              : "border-white/[0.06] bg-[#06070a] text-neutral-500"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              {done ? (
                                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                              ) : (
                                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-current font-mono text-[10px]">
                                  {i + 1}
                                </span>
                              )}
                              <span className="truncate font-medium">
                                {step.label}
                              </span>
                            </div>
                            <span className="font-mono text-[9px] opacity-80">
                              {pct}%
                            </span>
                          </div>
                          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-slate-800/80">
                            <div
                              className={`h-full rounded-full transition-all duration-150 ${
                                done ? "bg-emerald-400" : "bg-cyan-400"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Sidebar: Matched Biodata Details + Live Telemetry HUD */}
          <div className="flex flex-col gap-4">
            {(() => {
              const activeProfile =
                recognizedMatch?.profile ??
                enrolledProfiles.find((p) => p.idNumber === selectedProfileId) ??
                null;
              if (!activeProfile) return null;
              const matchScore =
                recognizedMatch?.profile.idNumber === activeProfile.idNumber
                  ? recognizedMatch.score
                  : verdict?.profileMatch?.similarityScore ?? null;
              return (
                <section className="overflow-hidden rounded-2xl border border-emerald-500/35 bg-[#0c0e13]">
                  <div className="flex items-center justify-between border-b border-white/[0.07] bg-[#090a0e] px-4 py-2.5">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-widest text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {matchScore !== null ? "Biodata Matched" : "Active Identity"}
                    </span>
                    {matchScore !== null && (
                      <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[9px] font-bold text-emerald-300">
                        {matchScore}%
                      </span>
                    )}
                  </div>
                  <div className="p-4">
                    <div className="flex items-center gap-3">
                      <img
                        src={activeProfile.photoDataUrl}
                        alt={activeProfile.fullName}
                        className="h-14 w-14 shrink-0 rounded-xl border border-white/[0.12] object-cover"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-[#f4f2ed]">
                          {activeProfile.fullName}
                        </div>
                        <div className="truncate font-mono text-[11px] text-sky-400">
                          {activeProfile.idNumber}
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 space-y-1.5 border-t border-white/[0.07] pt-3 font-mono text-[10px]">
                      {activeProfile.dob && (
                        <div className="flex justify-between">
                          <span className="text-neutral-500">DOB</span>
                          <span className="text-neutral-200">{activeProfile.dob}</span>
                        </div>
                      )}
                      {activeProfile.email && (
                        <div className="flex justify-between gap-2">
                          <span className="shrink-0 text-neutral-500">Email</span>
                          <span className="truncate text-neutral-200">{activeProfile.email}</span>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span className="text-neutral-500">Enrolled</span>
                        <span className="text-neutral-300">
                          {new Date(activeProfile.enrolledAt).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  </div>
                </section>
              );
            })()}

            <DebugTelemetryHUD
              metrics={metrics}
              moireHistory={moireHistory}
              spoofHistory={spoofHistory}
            />
          </div>
        </div>

        {/* Live Moment-by-Moment Forensic Activity Feed */}
        <EventFeed events={events} counters={counters} />

        {/* Device-Isolated Session Audit Log */}
        <AuditPanel
          deviceId={deviceIdRef.current}
          refreshKey={auditRefreshKey}
        />

        {/* System Health & Shortcut Footer */}
        <footer className="surface-3d flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 font-mono text-[10px] text-slate-400">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5 text-[#f4f2ed]">
              <span
                className={`inline-block h-2 w-2 rounded-full ${
                  apiHealth.online ? "bg-emerald-400" : "bg-slate-500"
                }`}
              />
              API: {apiHealth.online ? "ONLINE" : "OFFLINE"}
            </span>
            <span>STORE: {apiHealth.storage.toUpperCase()}</span>
            <span>SCOPE: {apiHealth.isolation.toUpperCase()}</span>
            <span>
              FFT: {forensicsWorkerRef.current ? "WEB WORKER" : "MAIN THREAD"}
            </span>
          </div>
          <div className="text-slate-500">
            Shortcuts: <span className="text-[#f4f2ed]">M</span> Mesh ·{" "}
            <span className="text-[#f4f2ed]">S</span> Sound
          </div>
        </footer>
        {/* Screen / Phone Replay Warning Popup (Zero Data Collected) */}
        {screenWarning && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/80 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-rose-500/50 bg-panel p-6 shadow-2xl shadow-rose-950/50">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-rose-500/40 bg-rose-500/15 text-rose-400">
                  <AlertCircle className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-rose-300">
                    {screenWarning.detectedDevice
                      ? `${screenWarning.detectedDevice} Detected (${screenWarning.detectedConfidence}%)`
                      : "Screen / Phone Replay Detected"}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    {screenWarning.reason}{" "}
                    <strong className="text-white">
                      Verification has been stopped and NO data or images were
                      saved.
                    </strong>
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3 font-mono text-[11px]">
                <div>
                  <div className="text-[9px] uppercase text-slate-500">
                    Replay / Moiré
                  </div>
                  <div className="font-bold text-rose-400">
                    {(screenWarning.moireScore * 100).toFixed(0)}%
                  </div>
                </div>
                <div>
                  <div className="text-[9px] uppercase text-slate-500">
                    Real Confidence
                  </div>
                  <div className="font-bold text-amber-300">
                    {(screenWarning.realProb * 100).toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="text-[9px] uppercase text-slate-500">
                    Bezel Edge Score
                  </div>
                  <div className="text-slate-200">
                    {(screenWarning.bezelScore * 100).toFixed(0)}%
                  </div>
                </div>
                <div>
                  <div className="text-[9px] uppercase text-slate-500">
                    Screen Color Cast
                  </div>
                  <div className="text-slate-200">
                    {(screenWarning.colorCastScore * 100).toFixed(0)}%
                  </div>
                </div>
              </div>

              <p className="mt-3 text-[11px] text-slate-400">
                Please remove any phone or secondary screen and look directly
                into your camera under normal lighting.
              </p>

              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  onClick={() => {
                    setScreenWarning(null);
                    onNavigate("/");
                  }}
                  className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
                >
                  Go Home
                </button>
                <button
                  onClick={startVerification}
                  className="rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-400"
                >
                  Try Again
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
