import { useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import type { Point, Stroke } from "../types/board";

type CanvasStageProps = {
  strokes: Stroke[];
  disabled: boolean;
  color: string;
  width: number;
  onStrokeStart: (stroke: Stroke) => void;
  onStrokePoints: (strokeId: string, points: Point[]) => void;
  onStrokeEnd: (strokeId: string) => void;
};

export default function CanvasStage({
  strokes,
  disabled,
  color,
  width,
  onStrokeStart,
  onStrokePoints,
  onStrokeEnd,
}: CanvasStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeStrokeRef = useRef<string | null>(null);
  const queuedPointsRef = useRef<Point[]>([]);
  const animationFrameRef = useRef<number | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resizeObserver = new ResizeObserver(([entry]) => {
      setCanvasSize({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      });
    });
    resizeObserver.observe(canvas);
    return () => resizeObserver.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || canvasSize.width === 0 || canvasSize.height === 0) return;

    const pixelRatio = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvasSize.width * pixelRatio);
    canvas.height = Math.round(canvasSize.height * pixelRatio);
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, canvasSize.width, canvasSize.height);

    for (const stroke of strokes) {
      if (stroke.points.length === 0) continue;
      context.beginPath();
      context.lineCap = "round";
      context.lineJoin = "round";
      context.strokeStyle = stroke.color;
      context.fillStyle = stroke.color;
      context.lineWidth = stroke.width;
      context.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (const point of stroke.points.slice(1)) {
        context.lineTo(point.x, point.y);
      }
      context.stroke();
      if (stroke.points.length === 1) {
        context.beginPath();
        context.arc(
          stroke.points[0].x,
          stroke.points[0].y,
          stroke.width / 2,
          0,
          Math.PI * 2,
        );
        context.fill();
      }
    }
  }, [canvasSize, strokes]);

  useEffect(
    () => () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    },
    [],
  );

  const flushQueuedPoints = () => {
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    const strokeId = activeStrokeRef.current;
    const points = queuedPointsRef.current.splice(0);
    if (strokeId && points.length > 0) onStrokePoints(strokeId, points);
  };

  const pointFromEvent = (event: PointerEvent<HTMLCanvasElement>): Point => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  };

  const handlePointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (disabled || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const strokeId = crypto.randomUUID();
    activeStrokeRef.current = strokeId;
    onStrokeStart({
      id: strokeId,
      color,
      width,
      points: [pointFromEvent(event)],
    });
  };

  const handlePointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const strokeId = activeStrokeRef.current;
    if (disabled || !strokeId || event.buttons === 0) return;
    queuedPointsRef.current.push(pointFromEvent(event));
    if (animationFrameRef.current === null) {
      animationFrameRef.current = requestAnimationFrame(() => {
        animationFrameRef.current = null;
        const points = queuedPointsRef.current.splice(0);
        if (points.length > 0) onStrokePoints(strokeId, points);
      });
    }
  };

  const handlePointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    const strokeId = activeStrokeRef.current;
    if (!strokeId) return;
    flushQueuedPoints();
    activeStrokeRef.current = null;
    onStrokeEnd(strokeId);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <canvas
      ref={canvasRef}
      className={`board-canvas${disabled ? " board-canvas-disabled" : ""}`}
      aria-label="Shared whiteboard drawing area"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    />
  );
}
