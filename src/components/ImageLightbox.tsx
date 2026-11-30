import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

export interface LightboxImage {
  src: string;
  label: string;
}

interface ImageLightboxProps {
  images: LightboxImage[];
  initialIndex?: number;
  onClose: () => void;
}

export const ImageLightbox: React.FC<ImageLightboxProps> = ({
  images,
  initialIndex = 0,
  onClose,
}) => {
  const [index, setIndex] = useState(initialIndex);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    setIndex(initialIndex);
    setZoom(1);
  }, [initialIndex, images]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && images.length > 1) {
        setIndex((i) => (i + 1) % images.length);
        setZoom(1);
      }
      if (e.key === 'ArrowLeft' && images.length > 1) {
        setIndex((i) => (i - 1 + images.length) % images.length);
        setZoom(1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [images.length, onClose]);

  const current = images[index];
  if (!current) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/92 backdrop-blur-sm flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={current.label}
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-800 bg-[#090D16]/85">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-100 truncate">{current.label}</p>
          {images.length > 1 && (
            <p className="font-mono-num text-[11px] text-slate-400">
              {index + 1} / {images.length}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(2))))}
            aria-label="Zoom out"
            className="min-w-[40px] min-h-[40px] rounded-lg bg-[#111827] border border-[#1E293B] text-slate-200 flex items-center justify-center hover:bg-slate-800 cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="font-mono-num text-xs text-slate-300 w-11 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(2))))}
            aria-label="Zoom in"
            className="min-w-[40px] min-h-[40px] rounded-lg bg-[#111827] border border-[#1E293B] text-slate-200 flex items-center justify-center hover:bg-slate-800 cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            aria-label="Reset zoom"
            className="min-w-[40px] min-h-[40px] rounded-lg bg-[#111827] border border-[#1E293B] text-slate-200 flex items-center justify-center hover:bg-slate-800 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close lightbox"
            className="min-w-[40px] min-h-[40px] rounded-lg bg-slate-800 text-slate-100 flex items-center justify-center hover:bg-slate-700 cursor-pointer ml-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        className="relative flex-1 overflow-auto flex items-center justify-center p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {images.length > 1 && (
          <button
            type="button"
            onClick={() => {
              setIndex((i) => (i - 1 + images.length) % images.length);
              setZoom(1);
            }}
            aria-label="Previous screenshot"
            className="fixed left-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-black/70 border border-slate-700 text-slate-100 flex items-center justify-center hover:bg-slate-800 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <img
          src={current.src}
          alt={current.label}
          referrerPolicy="no-referrer"
          onClick={() => setZoom((z) => (z === 1 ? 1.85 : 1))}
          style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
          className="max-w-full max-h-full object-contain rounded-xl transition-transform duration-150 cursor-zoom-in select-none"
        />

        {images.length > 1 && (
          <button
            type="button"
            onClick={() => {
              setIndex((i) => (i + 1) % images.length);
              setZoom(1);
            }}
            aria-label="Next screenshot"
            className="fixed right-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-black/70 border border-slate-700 text-slate-100 flex items-center justify-center hover:bg-slate-800 cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>
    </div>
  );
};
