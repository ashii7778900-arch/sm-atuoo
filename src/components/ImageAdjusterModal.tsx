import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, RotateCw, X, ZoomIn, ZoomOut, Move } from "lucide-react";

interface ImageAdjusterModalProps {
  file: File;
  mode: "dp" | "banner";
  title?: string;
  onConfirm: (dataUrl: string, fileName: string) => void;
  onCancel: () => void;
}

export const ImageAdjusterModal: React.FC<ImageAdjusterModalProps> = ({
  file,
  mode,
  title,
  onConfirm,
  onCancel,
}) => {
  const [imgSrc, setImgSrc] = useState<string>("");
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [zoom, setZoom] = useState<number>(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [rotation, setRotation] = useState<number>(0);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const frameWidth = mode === "dp" ? 280 : 380;
  const frameHeight = mode === "dp" ? 280 : 120;

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setImgSrc(objectUrl);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setRotation(0);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  const computeBaseScale = useCallback(
    (nw: number, nh: number, rot: number) => {
      if (!nw || !nh) return 1;
      const rotated = rot % 180 !== 0;
      const effW = rotated ? nh : nw;
      const effH = rotated ? nw : nh;
      return Math.max(frameWidth / effW, frameHeight / effH);
    },
    [frameHeight, frameWidth]
  );

  const clampOffset = useCallback(
    (nextX: number, nextY: number, z: number, rot: number) => {
      if (!naturalSize.w || !naturalSize.h) return { x: nextX, y: nextY };
      const rotated = rot % 180 !== 0;
      const effW = rotated ? naturalSize.h : naturalSize.w;
      const effH = rotated ? naturalSize.w : naturalSize.h;
      const scale = computeBaseScale(naturalSize.w, naturalSize.h, rot) * z;
      const maxX = Math.max(0, (effW * scale - frameWidth) / 2);
      const maxY = Math.max(0, (effH * scale - frameHeight) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, nextX)),
        y: Math.max(-maxY, Math.min(maxY, nextY)),
      };
    },
    [computeBaseScale, frameHeight, frameWidth, naturalSize.h, naturalSize.w]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffset(clampOffset(dragStartRef.current.origX + dx, dragStartRef.current.origY + dy, zoom, rotation));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
    dragStartRef.current = null;
  };

  const handleZoomChange = (nextZoom: number) => {
    const clampedZ = Math.max(1, Math.min(3, nextZoom));
    setZoom(clampedZ);
    setOffset((prev) => clampOffset(prev.x, prev.y, clampedZ, rotation));
  };

  const handleRotate = () => {
    const nextRot = (rotation + 90) % 360;
    setRotation(nextRot);
    setOffset((prev) => clampOffset(prev.x, prev.y, zoom, nextRot));
  };

  const handleApply = () => {
    const img = imgRef.current;
    if (!img || !naturalSize.w || !naturalSize.h) return;

    const outW = mode === "dp" ? 512 : 1280;
    const outH = mode === "dp" ? 512 : 400;
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#0F172A";
    ctx.fillRect(0, 0, outW, outH);

    const previewScale = computeBaseScale(naturalSize.w, naturalSize.h, rotation) * zoom;
    const ratioX = outW / frameWidth;
    const ratioY = outH / frameHeight;

    ctx.save();
    ctx.translate(outW / 2 + offset.x * ratioX, outH / 2 + offset.y * ratioY);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(previewScale * ratioX, previewScale * ratioY);
    ctx.drawImage(img, -naturalSize.w / 2, -naturalSize.h / 2, naturalSize.w, naturalSize.h);
    ctx.restore();

    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    const cleanName = file.name.replace(/\.[^.]+$/, "") || (mode === "dp" ? "profile-dp" : "banner");
    onConfirm(dataUrl, `${cleanName}.jpg`);
  };

  const baseScale = computeBaseScale(naturalSize.w, naturalSize.h, rotation);
  const currentScale = baseScale * zoom;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              {title || (mode === "dp" ? "Adjust Profile Photo (DP)" : "Adjust Banner Framing")}
            </h3>
            <p className="text-xs text-slate-500">
              Drag photo to position & use zoom slider before saving
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
            aria-label="Close adjuster"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-4 bg-slate-900 px-4 py-6">
          <div
            ref={containerRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ width: frameWidth, height: frameHeight }}
            className={`relative cursor-grab select-none overflow-hidden bg-slate-800 ring-2 ring-teal-400/80 active:cursor-grabbing ${
              mode === "dp" ? "rounded-full" : "rounded-xl"
            }`}
          >
            {imgSrc && (
              <img
                ref={imgRef}
                src={imgSrc}
                alt="Adjust preview"
                draggable={false}
                onLoad={(e) => {
                  const el = e.currentTarget;
                  setNaturalSize({ w: el.naturalWidth, h: el.naturalHeight });
                }}
                style={{
                  transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg) scale(${currentScale})`,
                  transformOrigin: "center center",
                }}
                className="pointer-events-none absolute left-1/2 top-1/2 max-w-none select-none"
              />
            )}
            <div className="pointer-events-none absolute inset-0 border border-white/25" />
          </div>

          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
            <Move className="h-3.5 w-3.5 text-teal-400" />
            <span>Drag image to center the part you want</span>
          </div>
        </div>

        <div className="space-y-4 bg-white px-5 py-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => handleZoomChange(zoom - 0.15)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
              aria-label="Zoom out"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <input
              type="range"
              min={1}
              max={3}
              step={0.02}
              value={zoom}
              onChange={(e) => handleZoomChange(Number.parseFloat(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer accent-teal-700"
            />
            <button
              type="button"
              onClick={() => handleZoomChange(zoom + 0.15)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
              aria-label="Zoom in"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <span className="w-12 text-right font-mono text-xs text-slate-600 tabular-nums">
              {zoom.toFixed(1)}x
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRotate}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setOffset({ x: 0, y: 0 });
                  setRotation(0);
                }}
                className="rounded-lg px-2.5 py-2 text-xs font-medium text-slate-500 hover:bg-slate-100"
              >
                Reset
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApply}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-800"
              >
                <Check className="h-4 w-4" />
                Apply & Save
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
