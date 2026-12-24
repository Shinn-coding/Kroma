export type FacingMode = "user" | "environment";

export interface CameraErrorInfo {
  code: string;
  title: string;
  message: string;
  tips: string[];
}

export function describeCameraError(error: unknown): CameraErrorInfo {
  const name = typeof error === "object" && error && "name" in error ? String((error as { name: unknown }).name) : "";
  const baseTips = [
    "Klik ikon gembok atau kamera di address bar, lalu izinkan akses kamera untuk situs ini.",
    "Muat ulang halaman setelah mengubah izin kamera.",
    "Di ponsel, buka Setelan browser lalu aktifkan izin kamera untuk situs ini.",
  ];

  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
    return {
      code: "denied",
      title: "Kamera tidak tersedia",
      message: "Izin kamera ditolak atau diblokir oleh browser.",
      tips: baseTips,
    };
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return {
      code: "not-found",
      title: "Kamera tidak tersedia",
      message: "Perangkat kamera tidak ditemukan di perangkat ini.",
      tips: [
        "Pastikan perangkat punya kamera yang berfungsi.",
        "Coba buka dari ponsel atau colokkan webcam eksternal.",
        ...baseTips.slice(0, 2),
      ],
    };
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return {
      code: "in-use",
      title: "Kamera tidak tersedia",
      message: "Kamera sedang dipakai aplikasi lain atau tidak bisa diakses.",
      tips: [
        "Tutup aplikasi lain yang memakai kamera (video call, kamera bawaan, atau tab lain).",
        "Coba muat ulang halaman ini.",
        ...baseTips.slice(0, 2),
      ],
    };
  }
  if (name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError") {
    return {
      code: "unsupported",
      title: "Kamera tidak tersedia",
      message: "Kamera tidak mendukung mode yang diminta.",
      tips: ["Coba ganti kamera depan/belakang.", "Muat ulang halaman lalu izinkan kamera."],
    };
  }
  if (name === "UnsupportedError") {
    return {
      code: "unsupported",
      title: "Kamera tidak tersedia",
      message: "Browser ini belum mendukung akses kamera. Buka lewat Chrome, Safari, atau Edge terbaru.",
      tips: ["Buka halaman lewat HTTPS atau localhost.", ...baseTips.slice(0, 2)],
    };
  }
  return {
    code: "unknown",
    title: "Kamera tidak tersedia",
    message: "Kamera tidak dapat diakses saat ini.",
    tips: baseTips,
  };
}

export async function requestCameraStream(facingMode: FacingMode): Promise<MediaStream> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    const error = new Error("Browser tidak mendukung getUserMedia");
    error.name = "UnsupportedError";
    throw error;
  }

  const videoConstraints: MediaTrackConstraints = {
    facingMode: { ideal: facingMode },
    width: { ideal: 1280 },
    height: { ideal: 1280 },
  };

  try {
    return await navigator.mediaDevices.getUserMedia({ audio: false, video: videoConstraints });
  } catch (error) {
    const name = typeof error === "object" && error && "name" in error ? String((error as { name: unknown }).name) : "";
    if (facingMode === "environment" && (name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError")) {
      return navigator.mediaDevices.getUserMedia({ audio: false, video: true });
    }
    throw error;
  }
}

export function stopStream(stream: MediaStream | null) {
  if (!stream) return;
  stream.getTracks().forEach((track) => track.stop());
}
