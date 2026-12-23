import { useEffect, useState } from "react";

// Cold rows stay navigable. A cached or fast range response should never
// flash a spinner between two drawings.
export function DeferredLoadingState({ width, height }: { width: number; height: number }) {
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaiting(true), 180);
    return () => clearTimeout(timer);
  }, []);
  return waiting ? <LoadingState x={0} y={0} width={width} height={height} /> : null;
}

export function LoadingState({
  x,
  y,
  width,
  height,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
}) {
  const size = Math.max(18, Math.min(height / 3, 40));
  return (
    <g transform={`translate(${x + (width - size) / 2},${y + (height - size) / 2})`}>
      <LoadingSpinner width={size} height={size} color="#000000" />
    </g>
  );
}

function LoadingSpinner({
  width,
  height,
  color,
}: {
  width: number;
  height: number;
  color: string;
}) {
  return (
    <svg width={width} height={height} viewBox="0 0 40 40">
      <path
        opacity="0.2"
        fill={color}
        d="M20.201,5.169c-8.254,0-14.946,6.692-14.946,14.946c0,8.255,6.692,14.946,14.946,14.946s14.946-6.691,14.946-14.946C35.146,11.861,28.455,5.169,20.201,5.169z M20.201,31.749c-6.425,0-11.634-5.208-11.634-11.634c0-6.425,5.209-11.634,11.634-11.634c6.425,0,11.633,5.209,11.633,11.634C31.834,26.541,26.626,31.749,20.201,31.749z"
      />
      <path
        fill={color}
        d="M26.013,10.047l1.654-2.866c-2.198-1.272-4.743-2.012-7.466-2.012h0v3.312h0C22.32,8.481,24.301,9.057,26.013,10.047z"
      >
        <animateTransform
          attributeType="xml"
          attributeName="transform"
          type="rotate"
          from="0 20 20"
          to="360 20 20"
          dur="0.5s"
          repeatCount="indefinite"
        />
      </path>
    </svg>
  );
}
