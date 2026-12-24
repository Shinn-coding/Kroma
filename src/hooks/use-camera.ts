"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import {
  describeCameraError,
  requestCameraStream,
  stopStream,
  type CameraErrorInfo,
  type FacingMode,
} from "@/lib/camera";

export type CameraStatus = "idle" | "requesting" | "ready" | "error";

export function useCamera(videoRef: RefObject<HTMLVideoElement | null>) {
  const [status, setStatus] = useState<CameraStatus>("idle");
  const [error, setError] = useState<CameraErrorInfo | null>(null);
  const [facingMode, setFacingMode] = useState<FacingMode>("user");
  const streamRef = useRef<MediaStream | null>(null);
  const tokenRef = useRef(0);

  const start = useCallback(
    async (mode?: FacingMode) => {
      const nextMode = mode ?? facingMode;
      const token = ++tokenRef.current;
      stopStream(streamRef.current);
      streamRef.current = null;

      setStatus("requesting");
      setError(null);

      try {
        const stream = await requestCameraStream(nextMode);
        if (token !== tokenRef.current) {
          stopStream(stream);
          return;
        }
        streamRef.current = stream;
        setFacingMode(nextMode);
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          video.play().catch(() => {
            // Autoplay bisa ditolak sebelum gestur; tombol jepret tetap memicu play.
          });
        }
        setStatus("ready");
      } catch (caught) {
        if (token !== tokenRef.current) return;
        streamRef.current = null;
        setStatus("error");
        setError(describeCameraError(caught));
      }
    },
    [facingMode, videoRef],
  );

  useEffect(() => {
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;
    if (video.srcObject !== stream) {
      video.srcObject = stream;
      video.play().catch(() => undefined);
    }
  }, [status, videoRef]);

  useEffect(() => {
    return () => {
      tokenRef.current += 1;
      stopStream(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  const toggleFacing = useCallback(() => {
    if (status === "requesting") return;
    const nextMode: FacingMode = facingMode === "user" ? "environment" : "user";
    void start(nextMode);
  }, [facingMode, start, status]);

  return { status, error, facingMode, start, toggleFacing };
}
