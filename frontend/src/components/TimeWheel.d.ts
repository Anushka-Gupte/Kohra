import type { FC } from 'react';

export interface TimeWheelProps {
  value?: string;
  defaultValue?: string;
  onChange?: (time: string) => void;
  format?: '12h' | '24h';
  minuteStep?: number;
  rowHeight?: number;
  visibleRows?: number;
  fontSize?: number;
  inertia?: number;
  settle?: number;
  surfaceColor?: string;
  selectionColor?: string;
  inkColor?: string;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

declare const TimeWheel: FC<TimeWheelProps>;
export default TimeWheel;
