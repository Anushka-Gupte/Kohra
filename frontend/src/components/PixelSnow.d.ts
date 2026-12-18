import type { HTMLAttributes } from 'react';

export interface PixelSnowProps extends HTMLAttributes<HTMLDivElement> {
  color?: string;
  variant?: 'snowflake' | 'square' | 'round';
  density?: number;
  speed?: number;
  wind?: number;
  sway?: number;
  flakeSize?: number;
  pixelSize?: number;
  depth?: number;
  brightness?: number;
  glow?: number;
  twinkle?: number;
  accumulate?: boolean;
  mouseInteraction?: boolean;
  intro?: boolean;
  fade?: number;
  opacity?: number;
  lightMode?: boolean;
  paused?: boolean;
  dpr?: number;
  className?: string;
}

export default function PixelSnow(props: PixelSnowProps): JSX.Element;
