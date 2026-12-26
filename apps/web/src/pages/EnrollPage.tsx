import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Lock,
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

export function EnrollPage({ deviceId, deviceTag, onNavigate }: EnrollPageProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [profile, setProfile] = useState<BiodataProfile | null>(null);
  const [fullName, setFullName] = useState("");
  const [dob, setDob] = useState("");
  const [idNumber, setIdNumber] = useState("");
  const [email, setEmail] = useState("");
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOpen(false);
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  const loadProfile = useCallback(async () => {
    try {
      const res = await fetch("/api/profile", {
        headers: { "x-device-id": deviceId },
      });
      if (res.ok) {
        const d = (await res.json()) as { profile: BiodataProfile | null };
        setProfile(d.profile);
      }
    } catch {
      // ignore
    }
  }, [deviceId]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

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
    if (!fullName.trim() || !idNumber.trim() || !photoDataUrl) {
      setStatusMsg("Please enter Full Name, ID Number, and provide a reference photo.");
      return;
    }
    setSaving(true);
    setStatusMsg(null);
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
          idNumber: idNumber.trim(),
          email: email.trim(),
          photoDataUrl,
          descriptor,
        }),
      });
      if (!res.ok) throw new Error("Failed to save profile on server.");
      const data = (await res.json()) as { profile: BiodataProfile };
      setProfile(data.profile);
      setStatusMsg("Biodata enrolled on server. Live Studio will now compare you side-by-side!");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  const removeProfile = async () => {
    const res = await fetch("/api/profile", {
      method: "DELETE",
      headers: { "x-device-id": deviceId },
    });
    if (res.ok) {
      setProfile(null);
      setPhotoDataUrl(null);
      setStatusMsg("Enrolled profile removed from this device.");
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
            Biodata &amp; Reference Photo
          </h1>
          <p className="mt-1 text-xs text-neutral-400">
            Register your biodata and reference photo on the server. After completing{" "}
            <strong className="text-[#f4f2ed]">Live Studio</strong>, Sentinex compares your live capture side-by-side against this enrolled record.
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

      <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        {/* Enrollment Form */}
        <form onSubmit={saveProfile} className="surface-3d space-y-4 rounded-2xl p-6">
          <div className="flex items-center gap-2 border-b border-white/[0.07] pb-3">
            <UserCheck className="h-4 w-4 text-sky-400" />
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#f4f2ed]">
              Register Identity Record
            </h2>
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
              <span className="font-mono text-[10px] uppercase text-neutral-400">ID / Passport # *</span>
              <input
                value={idNumber}
                onChange={(e) => setIdNumber(e.target.value)}
                placeholder="e.g., STX-2026-0042"
                required
                className="w-full rounded-xl border border-white/[0.1] bg-[#06070a] px-3 py-2 text-xs text-[#f4f2ed] placeholder-neutral-600 focus:border-sky-400/60 focus:outline-none"
              />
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

        {/* Currently Enrolled Profile Card */}
        <aside className="surface-3d flex flex-col justify-between rounded-2xl p-6">
          <div>
            <div className="mb-4 flex items-center justify-between border-b border-white/[0.07] pb-3">
              <span className="font-mono text-[10px] uppercase tracking-wider text-neutral-400">
                Active Server Record
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[9px] text-emerald-300">
                <Lock className="h-2.5 w-2.5" />
                {profile ? "ENROLLED" : "EMPTY"}
              </span>
            </div>

            {!profile ? (
              <div className="rounded-xl border border-dashed border-white/[0.1] bg-[#06070a] py-12 text-center">
                <UserCheck className="mx-auto h-8 w-8 text-neutral-600" />
                <p className="mt-2 font-mono text-[11px] text-neutral-500">
                  No biodata enrolled on {deviceTag} yet.
                </p>
                <p className="mt-1 text-[11px] text-neutral-600">
                  Save your profile to enable side-by-side comparison after Live Studio.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="overflow-hidden rounded-xl border border-white/[0.1] bg-[#06070a]">
                  <img
                    src={profile.photoDataUrl}
                    alt={profile.fullName}
                    className="aspect-[4/3] w-full object-cover"
                  />
                </div>
                <div className="space-y-1.5 font-mono text-[11px]">
                  <div className="flex justify-between"><span className="text-neutral-500">Name</span><span className="font-semibold text-[#f4f2ed]">{profile.fullName}</span></div>
                  <div className="flex justify-between"><span className="text-neutral-500">ID #</span><span className="text-sky-400">{profile.idNumber}</span></div>
                  {profile.dob && <div className="flex justify-between"><span className="text-neutral-500">DOB</span><span className="text-neutral-300">{profile.dob}</span></div>}
                  {profile.email && <div className="flex justify-between"><span className="text-neutral-500">Email</span><span className="text-neutral-300">{profile.email}</span></div>}
                  <div className="flex justify-between"><span className="text-neutral-500">Vector</span><span className="text-emerald-400">{profile.descriptor.length}-d normalized</span></div>
                </div>
              </div>
            )}
          </div>

          {profile && (
            <div className="mt-5 flex items-center gap-2">
              <button
                onClick={removeProfile}
                className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 font-mono text-[10px] text-rose-300 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3 w-3" />
                Remove
              </button>
              <button
                onClick={() => onNavigate("/verify")}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#f4f2ed] px-4 py-2 text-xs font-semibold text-[#07080b] hover:bg-white"
              >
                Verify &amp; Compare
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
