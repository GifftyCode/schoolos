import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useT } from "@/lib/i18n";

export interface PadHandle { toDataUrl: () => string | null; clear: () => void; hasInk: () => boolean }

const W = 600, H = 200;

/** A box to sign in with a finger, stylus or mouse. The result is a transparent PNG with dark ink. */
export const SignaturePad = forwardRef<PadHandle, { onChange?: (hasInk: boolean) => void }>(function SignaturePad({ onChange }, ref) {
  const t = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [ink, setInk] = useState(false);

  const point = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const ctx = () => { const c = canvas.current!.getContext("2d")!; c.lineWidth = 3.2; c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = "#0f1a2b"; return c; };

  const start = (e: React.PointerEvent) => { canvas.current!.setPointerCapture(e.pointerId); drawing.current = true; last.current = point(e); const p = last.current; const c = ctx(); c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x + 0.1, p.y + 0.1); c.stroke(); };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current || !last.current) return;
    const p = point(e); const c = ctx(); c.beginPath(); c.moveTo(last.current.x, last.current.y); c.lineTo(p.x, p.y); c.stroke(); last.current = p;
    if (!ink) { setInk(true); onChange?.(true); }
  };
  const end = () => { drawing.current = false; last.current = null; };
  const clear = useCallback(() => { canvas.current?.getContext("2d")?.clearRect(0, 0, W, H); setInk(false); onChange?.(false); }, [onChange]);

  useImperativeHandle(ref, () => ({ toDataUrl: () => (ink ? canvas.current!.toDataURL("image/png") : null), clear, hasInk: () => ink }), [ink, clear]);
  useEffect(() => { /* start blank */ }, []);

  return (
    <div className="space-y-2">
      <canvas ref={canvas} width={W} height={H} role="img" aria-label={t("Signature box. Draw your signature here, or upload an image instead.")}
        onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onPointerLeave={end}
        className="h-40 w-full touch-none rounded-control border border-dashed border-line-strong bg-white" />
      <div className="flex items-center justify-between text-xs text-fg-subtle">
        <span>{t("Sign above, on the line, with your finger, a stylus or the mouse.")}</span>
        <Button type="button" size="sm" variant="ghost" onClick={clear} disabled={!ink}>{t("Clear")}</Button>
      </div>
    </div>
  );
});
