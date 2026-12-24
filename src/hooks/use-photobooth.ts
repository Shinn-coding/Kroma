"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { captureVideoFrame } from "@/lib/compose";

export interface Shot {
  blob: Blob;
  url: string;
}

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function usePhotobooth(
  videoRef: RefObject<HTMLVideoElement | null>,
  count: number,
  mirror: boolean,
) {
  const [shots, setShots] = useState<Array<Shot | null>>(() => Array.from({ length: count }, () => null));
  const [reviewing, setReviewing] = useState(false);
  const [retakeIndex, setRetakeIndex] = useState<number | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [flashKey, setFlashKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const shotsRef = useRef(shots);
  const busyRef = useRef(false);
  const tokenRef = useRef(0);
  const previousCountRef = useRef(count);

  useEffect(() => {
    shotsRef.current = shots;
  }, [shots]);

  // Jumlah jepretan berubah (mis. ganti mode Solo/Duo): mulai sesi baru.
  useEffect(() => {
    if (previousCountRef.current === count) return;
    previousCountRef.current = count;
    tokenRef.current += 1;
    busyRef.current = false;
    setBusy(false);
    setCountdown(null);
    shotsRef.current.forEach((shot) => {
      if (shot) URL.revokeObjectURL(shot.url);
    });
    const empty = Array.from({ length: count }, () => null);
    shotsRef.current = empty;
    setShots(empty);
    setRetakeIndex(null);
    setReviewing(false);
    setError(null);
  }, [count]);

  useEffect(() => {
    return () => {
      tokenRef.current += 1;
      shotsRef.current.forEach((shot) => {
        if (shot) URL.revokeObjectURL(shot.url);
      });
    };
  }, []);

  const nextIndex = reviewing ? -1 : (retakeIndex ?? shots.findIndex((shot) => !shot));
  const completedCount = shots.filter(Boolean).length;
  const allFilled = completedCount === count && count > 0;

  const startCapture = useCallback(async () => {
    if (busyRef.current) return;
    const index = retakeIndex ?? shotsRef.current.findIndex((shot) => !shot);
    if (index < 0 || index >= count) return;

    const wasRetake = retakeIndex !== null;
    const token = ++tokenRef.current;
    busyRef.current = true;
    setBusy(true);
    setError(null);

    try {
      for (let number = 3; number >= 1; number -= 1) {
        setCountdown(number);
        await wait(760);
        if (token !== tokenRef.current) return;
      }
      setCountdown(null);

      const video = videoRef.current;
      if (!video) throw new Error("Preview kamera belum siap. Tunggu sebentar lalu coba lagi.");
      const blob = await captureVideoFrame(video, mirror);
      if (token !== tokenRef.current) return;

      const url = URL.createObjectURL(blob);
      const next = shotsRef.current.slice();
      const previous = next[index];
      next[index] = { blob, url };
      shotsRef.current = next;
      setShots(next);
      if (previous) URL.revokeObjectURL(previous.url);
      setFlashKey((key) => key + 1);

      if (wasRetake) {
        setRetakeIndex(null);
        setReviewing(true);
      } else if (next.every(Boolean)) {
        setReviewing(true);
      }
    } catch (caught) {
      if (token === tokenRef.current) {
        setError(caught instanceof Error ? caught.message : "Gagal mengambil foto. Coba lagi.");
      }
    } finally {
      if (token === tokenRef.current) {
        setCountdown(null);
        busyRef.current = false;
        setBusy(false);
      }
    }
  }, [count, mirror, retakeIndex, videoRef]);

  const cancelCapture = useCallback(() => {
    tokenRef.current += 1;
    setCountdown(null);
    busyRef.current = false;
    setBusy(false);
    if (retakeIndex !== null) {
      setRetakeIndex(null);
      setReviewing(true);
    }
  }, [retakeIndex]);

  const retake = useCallback((index: number) => {
    if (busyRef.current) return;
    tokenRef.current += 1;
    setCountdown(null);
    setRetakeIndex(index);
    setReviewing(false);
    setError(null);
  }, []);

  const resetAll = useCallback(() => {
    tokenRef.current += 1;
    busyRef.current = false;
    setBusy(false);
    setCountdown(null);
    shotsRef.current.forEach((shot) => {
      if (shot) URL.revokeObjectURL(shot.url);
    });
    const empty = Array.from({ length: count }, () => null);
    shotsRef.current = empty;
    setShots(empty);
    setRetakeIndex(null);
    setReviewing(false);
    setError(null);
  }, [count]);

  return {
    shots,
    reviewing,
    retakeIndex,
    nextIndex,
    countdown,
    flashKey,
    error,
    busy,
    completedCount,
    allFilled,
    startCapture,
    cancelCapture,
    retake,
    resetAll,
    setError,
  };
}
