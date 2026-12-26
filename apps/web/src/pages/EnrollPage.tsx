import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  KeyRound,
  Lock,
  LogIn,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import type { BiodataProfile } from "@kyc/shared";
import { computeImageDescriptorFromDataUrl } from "../core/descriptor";
import type { RoutePath } from "../core/router";

interface EnrollPageProps {
  deviceId: string;
  deviceTag: string;
  onNavigate: (to: RoutePath) => void;
}

function generateAutoId(): string {
  const year = new Date().getFullYear();
  const bytes = new Uint8Array(3);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  return `STX-${year}-${hex}`;
}

export function EnrollPage({ deviceId, deviceTag, onNavigate }: EnrollPageProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [profiles, setProfiles] = useState<BiodataProfile[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [fullName, setFullName] = useState("");
  const [dob, setDob] = useState("");
  const [idNumber, setIdNumber] = useState(() => generateAutoId());
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginIdentifier, setLoginIdentifier] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [loginMsg, setLoginMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [fraudAlert, setFraudAlert] = useState<{
    kind: "FACE" | "EMAIL";
    message: string;
    existingName: string;
    existingId: string;
    similarityScore: number;
  } | null>(null);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOpen(false);
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  const loadProfiles = useCallback(async () => {
    try {
      const res = await fetch("/api/profiles", {
        headers: { "x-device-id": deviceId },
      });
      if (res.ok) {
        const d = (await res.json()) as { items: BiodataProfile[] };
        setProfiles(d.items ?? []);
      }
    } catch {
      // ignore
    }
  }, [deviceId]);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.idNumber.toLowerCase().includes(q) ||
        (p.email ?? "").toLowerCase().includes(q)
    );
  }, [profiles, searchQuery]);

  const openCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);
    } catch {
      setStatusMsg("Could not access webcam. Please allow camera permission or upload an image.");
    }
  };

  const snapPhoto = () => {
    const v = videoRef.current;
    if (!v) return;
    const c = document.createElement("canvas");
    c.width = 480;
    c.height = 360;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, c.width, c.height);
    setPhotoDataUrl(c.toDataURL("image/jpeg", 0.86));
    stopCamera();
  };

  const handleFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => setPhotoDataUrl(String(reader.result));
    reader.readAsDataURL(file);
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !photoDataUrl) {
      setStatusMsg("Please enter Full Name and provide a reference photo.");
      return;
    }
    setSaving(true);
    setStatusMsg(null);
    setFraudAlert(null);
    try {
      const descriptor = await computeImageDescriptorFromDataUrl(photoDataUrl);
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-device-id": deviceId,
        },
        body: JSON.stringify({
          fullName: fullName.trim(),
          dob: dob.trim(),
          idNumber: idNumber.trim() || generateAutoId(),
          email: email.trim(),
          password: password.trim(),
          photoDataUrl,
          descriptor,
        }),
      });
      if (res.status === 409) {
        const err = (await res.json()) as {
          kind: "FACE" | "EMAIL";
          message: string;
          existingName: string;
          existingId: string;
          similarityScore: number;
        };
        setFraudAlert(err);
        return;
      }
      if (!res.ok) throw new Error("Failed to save profile on server.");
      const data = (await res.json()) as { profile: BiodataProfile };
      setProfiles((prev) => [
        data.profile,
        ...prev.filter((p) => p.idNumber !== data.profile.idNumber),
      ]);
      // Pre-select this newly created profile for Live Studio
      try {
        sessionStorage.setItem("sentinex_selected_profile", data.profile.idNumber);
      } catch {
        // ignore
      }
      setStatusMsg(
        `Enrolled ${data.profile.fullName} with ID ${data.profile.idNumber}. Ready for Live Studio!`
      );
      setFullName("");
      setDob("");
      setEmail("");
      setPassword("");
      setPhotoDataUrl(null);
      setIdNumber(generateAutoId());
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  const removeProfile = async (id: string) => {
    const res = await fetch(`/api/profile/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { "x-device-id": deviceId },
    });
    if (res.ok) {
      setProfiles((prev) => prev.filter((p) => p.idNumber !== id));
    }
  };

  const verifyProfile = (id: string) => {
    try {
      sessionStorage.setItem("sentinex_selected_profile", id);
    } catch {
      // ignore
    }
    onNavigate("/verify");
  };

  const handleCrossDeviceLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginIdentifier.trim() || loginPassword.trim().length < 4) {
      setLoginMsg({
        ok: false,
        text: "Enter your Email or STX ID and password (min 4 characters).",
      });
      return;
    }
    setLoggingIn(true);
    setLoginMsg(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-device-id": deviceId,
        },
        body: JSON.stringify({
          identifier: loginIdentifier.trim(),
          password: loginPassword.trim(),
        }),
      });
      const data = (await res.json()) as { profile?: BiodataProfile; error?: string };
      if (!res.ok || !data.profile) {
        setLoginMsg({
          ok: false,
          text: data.error || "Invalid ID/Email or password.",
        });
        return;
      }
      const unlocked = data.profile;
      setProfiles((prev) => [
        unlocked,
        ...prev.filter((p) => p.idNumber !== unlocked.idNumber),
      ]);
      try {
        sessionStorage.setItem("sentinex_selected_profile", unlocked.idNumber);
      } catch {
        // ignore
      }
      setLoginIdentifier("");
      setLoginPassword("");
      setLoginMsg({
        ok: true,
        text: `Unlocked ${unlocked.fullName} (${unlocked.idNumber}) on this device.`,
      });
    } catch {
      setLoginMsg({ ok: false, text: "Network error while signing in." });
    } finally {
      setLoggingIn(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="font-mono text-[10px] uppercase tracking-widest text-sky-400">
            Identity Enrollment · Device-Isolated ({deviceTag})
          </span>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#f4f2ed]">
            Biodata &amp; Identity Registry
          </h1>
          <p className="mt-1 text-xs text-neutral-400">
            Unique <code className="font-mono text-sky-400">STX-YYYY-XXXXXX</code> IDs are generated automatically. Search any enrolled record below or launch Live Studio for side-by-side comparison.
          </p>
        </div>

        <button
          onClick={() => onNavigate("/verify")}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#f4f2ed] px-5 py-2 text-xs font-semibold text-[#07080b] transition hover:bg-white"
        >
          Go to Live Studio
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
        {/* Enrollment Form */}
        <form onSubmit={saveProfile} className="surface-3d space-y-4 rounded-2xl p-6">
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-sky-400" />
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#f4f2ed]">
                Enroll New Person
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[9px] text-emerald-300">
              <ShieldCheck className="h-3 w-3" />
              Anti-Duplicate Guard ON
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs">
              <span className="font-mono text-[10px] uppercase text-neutral-400">Full Name *</span>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Paras Kharbanda"
                required
                className="w-full rounded-xl border border-white/[0.1] bg-[#06070a] px-3 py-2 text-xs text-[#f4f2ed] placeholder-neutral-600 focus:border-sky-400/60 focus:outline-none"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-mono text-[10px] uppercase text-neutral-400">
                Auto ID / Passport #
              </span>
              <div className="flex gap-1.5">
                <input
                  value={idNumber}
                  onChange={(e) => setIdNumber(e.target.value)}
                  className="w-full rounded-xl border border-sky-500/30 bg-[#06070a] px-3 py-2 font-mono text-xs text-sky-300 focus:border-sky-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setIdNumber(generateAutoId())}
                  title="Generate new ID"
                  className="inline-flex shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] px-2.5 text-neutral-300 hover:bg-white/[0.09]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </div>
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-mono text-[10px] uppercase text-neutral-400">Date of Birth</span>
              <input
                type="date"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="w-full rounded-xl border border-white/[0.1] bg-[#06070a] px-3 py-2 text-xs text-[#f4f2ed] focus:border-sky-400/60 focus:outline-none"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-mono text-[10px] uppercase text-neutral-400">Email</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full rounded-xl border border-white/[0.1] bg-[#06070a] px-3 py-2 text-xs text-[#f4f2ed] placeholder-neutral-600 focus:border-sky-400/60 focus:outline-none"
              />
            </label>

            <label className="space-y-1 text-xs sm:col-span-2">
              <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-neutral-400">
                <KeyRound className="h-3 w-3 text-sky-400" />
                Account Password (for Cross-Device Access)
              </span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 4 characters — lets you unlock this ID on another device"
                minLength={4}
                className="w-full rounded-xl border border-white/[0.1] bg-[#06070a] px-3 py-2 text-xs text-[#f4f2ed] placeholder-neutral-600 focus:border-sky-400/60 focus:outline-none"
              />
              <span className="block font-mono text-[9px] text-neutral-500">
                Hashed with scrypt + random salt on server. Other devices stay locked without it.
              </span>
            </label>
          </div>

          {/* Photo Input */}
          <div className="space-y-2 pt-1">
            <span className="font-mono text-[10px] uppercase text-neutral-400">Reference Photo *</span>
            {cameraOpen ? (
              <div className="overflow-hidden rounded-xl border border-white/[0.1] bg-[#06070a]">
                <video ref={videoRef} playsInline muted className="aspect-[4/3] w-full -scale-x-100 object-cover" />
                <div className="flex items-center justify-between border-t border-white/[0.07] p-2.5">
                  <button type="button" onClick={stopCamera} className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] px-3 py-1.5 text-[11px] text-neutral-300 hover:bg-white/[0.05]">
                    <X className="h-3 w-3" /> Cancel
                  </button>
                  <button type="button" onClick={snapPhoto} className="inline-flex items-center gap-1.5 rounded-full bg-[#f4f2ed] px-4 py-1.5 text-[11px] font-semibold text-[#07080b] hover:bg-white">
                    <Camera className="h-3.5 w-3.5" /> Capture Photo
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                {photoDataUrl && (
                  <img
                    src={photoDataUrl}
                    alt="Reference preview"
                    className="h-20 w-24 rounded-xl border border-white/[0.12] object-cover"
                  />
                )}
                <button
                  type="button"
                  onClick={openCamera}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.04] px-4 py-2 text-xs text-[#f4f2ed] transition hover:bg-white/[0.09]"
                >
                  <Camera className="h-3.5 w-3.5 text-sky-400" />
                  Capture from Webcam
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.04] px-4 py-2 text-xs text-[#f4f2ed] transition hover:bg-white/[0.09]"
                >
                  <Upload className="h-3.5 w-3.5 text-emerald-400" />
                  Upload Image
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFile(f);
                  }}
                />
              </div>
            )}
          </div>

          {fraudAlert && (
            <div className="rounded-xl border border-rose-500/45 bg-rose-500/10 p-3.5">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
                <div className="space-y-1 text-xs">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-rose-300">
                    {fraudAlert.kind === "FACE"
                      ? `Duplicate Face Blocked (${fraudAlert.similarityScore}% Match)`
                      : "Duplicate Email Blocked"}
                  </div>
                  <p className="text-[11px] leading-relaxed text-neutral-200">
                    {fraudAlert.message}
                  </p>
                  <p className="font-mono text-[10px] text-sky-300">
                    Existing Record: {fraudAlert.existingName} · {fraudAlert.existingId}
                  </p>
                </div>
              </div>
            </div>
          )}

          {statusMsg && (
            <p className="rounded-lg border border-white/[0.08] bg-[#06070a] px-3 py-2 font-mono text-[11px] text-sky-300">
              {statusMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#f4f2ed] py-2.5 text-xs font-semibold text-[#07080b] transition hover:bg-white disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            {saving ? "Extracting Descriptor & Saving…" : "Save Biodata to Server"}
          </button>
        </form>

        {/* Searchable Enrolled Identity Registry */}
        <aside className="surface-3d flex flex-col rounded-2xl p-6">
          <div className="mb-3 flex items-center justify-between border-b border-white/[0.07] pb-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-neutral-400">
              Enrolled Identities ({profiles.length})
            </span>
            <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[9px] text-emerald-300">
              <Lock className="h-2.5 w-2.5" />
              {deviceTag}
            </span>
          </div>

          {/* Search Bar */}
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-neutral-500" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by Name, ID #, or Email…"
              className="w-full rounded-full border border-white/[0.1] bg-[#06070a] py-2 pl-9 pr-3 font-mono text-[11px] text-[#f4f2ed] placeholder-neutral-500 focus:border-sky-400/60 focus:outline-none"
            />
          </div>

          <div className="max-h-[420px] flex-1 space-y-2.5 overflow-y-auto pr-1">
            {filtered.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/[0.1] bg-[#06070a] py-12 text-center">
                <UserCheck className="mx-auto h-7 w-7 text-neutral-600" />
                <p className="mt-2 font-mono text-[11px] text-neutral-500">
                  {profiles.length === 0
                    ? `No biodata enrolled on ${deviceTag} yet.`
                    : "No matching biodata records found."}
                </p>
              </div>
            ) : (
              filtered.map((p) => (
                <div
                  key={p.idNumber}
                  className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-[#06070a] p-2.5 transition hover:border-white/[0.16]"
                >
                  <img
                    src={p.photoDataUrl}
                    alt={p.fullName}
                    className="h-14 w-16 shrink-0 rounded-lg border border-white/[0.1] object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-[#f4f2ed]">
                      {p.fullName}
                    </div>
                    <div className="truncate font-mono text-[10px] text-sky-400">
                      {p.idNumber}
                    </div>
                    {p.email && (
                      <div className="truncate font-mono text-[9px] text-neutral-500">
                        {p.email}
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      onClick={() => verifyProfile(p.idNumber)}
                      className="rounded-full bg-[#f4f2ed] px-3 py-1 text-[10px] font-semibold text-[#07080b] hover:bg-white"
                    >
                      Verify
                    </button>
                    <button
                      onClick={() => removeProfile(p.idNumber)}
                      title="Delete profile"
                      className="rounded-full border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </aside>
        {/* Cross-Device Account Login */}
        <form
          onSubmit={handleCrossDeviceLogin}
          className="surface-3d space-y-3 rounded-2xl p-5 lg:col-span-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-2.5">
            <div className="flex items-center gap-2">
              <LogIn className="h-4 w-4 text-sky-400" />
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#f4f2ed]">
                Access From Another Device (Sign In)
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.03] px-2.5 py-0.5 font-mono text-[9px] text-neutral-400">
              <Lock className="h-2.5 w-2.5 text-emerald-400" />
              Private to Your Password
            </span>
          </div>

          <p className="text-[11px] text-neutral-400">
            Already registered on another device? Enter your Email or{" "}
            <code className="font-mono text-sky-400">STX-YYYY-XXXXXX</code> ID and password to
            unlock your biodata on <span className="font-mono text-neutral-300">{deviceTag}</span>.
          </p>

          <div className="grid gap-3 md:grid-cols-[1.2fr_1fr_auto]">
            <input
              value={loginIdentifier}
              onChange={(e) => setLoginIdentifier(e.target.value)}
              placeholder="Email or STX-2026-XXXXXX"
              className="w-full rounded-xl border border-white/[0.1] bg-[#06070a] px-3 py-2 text-xs text-[#f4f2ed] placeholder-neutral-600 focus:border-sky-400/60 focus:outline-none"
            />
            <input
              type="password"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              placeholder="Password"
              className="w-full rounded-xl border border-white/[0.1] bg-[#06070a] px-3 py-2 text-xs text-[#f4f2ed] placeholder-neutral-600 focus:border-sky-400/60 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loggingIn}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#f4f2ed] px-5 py-2 text-xs font-semibold text-[#07080b] transition hover:bg-white disabled:opacity-50"
            >
              <LogIn className="h-3.5 w-3.5" />
              {loggingIn ? "Signing In…" : "Unlock ID"}
            </button>
          </div>

          {loginMsg && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 font-mono text-[11px] ${
                loginMsg.ok
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                  : "border-rose-500/35 bg-rose-500/10 text-rose-300"
              }`}
            >
              <span>{loginMsg.text}</span>
              {loginMsg.ok && (
                <button
                  type="button"
                  onClick={() => onNavigate("/verify")}
                  className="inline-flex items-center gap-1 rounded-full bg-[#f4f2ed] px-3 py-1 text-[10px] font-semibold text-[#07080b] hover:bg-white"
                >
                  Open Live Studio
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
