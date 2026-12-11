import React, { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from "react";

const WIDTH = 1000;
const HEIGHT = 300;

function clear(canvas) {
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, WIDTH, HEIGHT);
}

const SignaturePad = forwardRef(function SignaturePad({ onOK, onEmpty, onClear }, ref) {
  const canvasRef = useRef(null);
  const activePointer = useRef(null);
  const previousPoint = useRef(null);
  const hasInk = useRef(false);

  useLayoutEffect(() => {
    clear(canvasRef.current);
  }, []);

  useImperativeHandle(ref, () => ({
    clearSignature() {
      clear(canvasRef.current);
      hasInk.current = false;
      onClear?.();
    },
    readSignature() {
      if (hasInk.current) onOK(canvasRef.current.toDataURL("image/png"));
      else onEmpty?.();
    },
  }), [onClear, onEmpty, onOK]);

  const getPoint = (event) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) / bounds.width) * WIDTH,
      y: ((event.clientY - bounds.top) / bounds.height) * HEIGHT,
    };
  };

  const startStroke = (event) => {
    if (activePointer.current !== null || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    activePointer.current = event.pointerId;
    previousPoint.current = getPoint(event);
  };

  const drawStroke = (event) => {
    if (activePointer.current !== event.pointerId) return;
    const point = getPoint(event);
    const last = previousPoint.current;
    if (point.x === last.x && point.y === last.y) return;

    const context = canvasRef.current.getContext("2d");
    context.strokeStyle = "#17212b";
    context.lineWidth = 4;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(last.x, last.y);
    context.lineTo(point.x, point.y);
    context.stroke();
    previousPoint.current = point;
    hasInk.current = true;
  };

  const endStroke = (event) => {
    if (activePointer.current === event.pointerId) {
      activePointer.current = null;
      previousPoint.current = null;
    }
  };

  return (
    <canvas
      ref={canvasRef}
      aria-label="Signature drawing area"
      width={WIDTH}
      height={HEIGHT}
      onPointerDown={startStroke}
      onPointerMove={drawStroke}
      onPointerUp={endStroke}
      onPointerCancel={endStroke}
      onLostPointerCapture={endStroke}
      style={{ display: "block", flex: 1, width: "100%", minHeight: 0, touchAction: "none", cursor: "crosshair" }}
    />
  );
});

export default SignaturePad;
