'use client';

import { animate, cubicBezier, useInView } from 'motion/react';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';

type Trigger = 'view' | 'load';

interface CountUpProps {
  to: number;
  from?: number;
  direction?: 'up' | 'down';
  delay?: number;
  duration?: number;
  className?: string;
  style?: CSSProperties;
  startWhen?: boolean;
  separator?: string;
  decimalSeparator?: string;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  compact?: boolean;
  formatValue?: (value: number) => string;
  onStart?: () => void;
  onEnd?: () => void;
  trigger?: Trigger;
}

interface Animation {
  from: number;
  to: number;
  id: number;
}

const UNITS: [number, string][] = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'K']
];

const EASE_SMOOTH = cubicBezier(0.22, 1, 0.36, 1);

const getDecimalPlaces = (value: number): number => {
  const [decimals = ''] = value.toString().split('.').slice(1);
  return decimals && parseInt(decimals) !== 0 ? decimals.length : 0;
};

const unitFor = (value: number): [number, string] =>
  UNITS.find(([size]) => Math.abs(value) >= size * 0.9995) || [1, ''];

const group = (integer: string, separator: string) =>
  separator ? integer.replace(/\B(?=(\d{3})+(?!\d))/g, separator) : integer;

export default function CountUp({
  to,
  from = 0,
  direction = 'up',
  delay = 0,
  duration = 2,
  className,
  style,
  startWhen = true,
  separator = ',',
  decimalSeparator = '.',
  prefix = '',
  suffix = '',
  decimals,
  compact = false,
  formatValue,
  onStart,
  onEnd,
  trigger = 'view'
}: CountUpProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const startValue = direction === 'down' ? to : from;
  const endValue = direction === 'down' ? from : to;
  const isInView = useInView(ref, { once: true, margin: '0px' });
  const active = trigger === 'load' || isInView;
  const valueRef = useRef(startValue);
  const previousTargetRef = useRef(endValue);
  const initializedRef = useRef(false);
  const runningRef = useRef(false);
  const animationIdRef = useRef(0);
  const [play, setPlay] = useState<Animation | null>(null);

  const format = useCallback(
    (value: number) => {
      if (formatValue) return formatValue(value);

      const places = decimals ?? getDecimalPlaces(value);
      const [size, unit] = compact ? unitFor(value) : [1, ''];
      const digits = decimals ?? (unit ? (Math.abs(value) / size < 100 ? 1 : 0) : places);
      const fixed = (Math.abs(value) / size).toFixed(digits);
      const [integer = '0', fraction = ''] = fixed.split('.');
      const negative = value < 0 && Number(fixed) !== 0 ? '-' : '';
      const grouped = group(integer, separator);
      const decimal = fraction ? `${decimalSeparator}${fraction}` : '';

      return `${prefix}${negative}${grouped}${decimal}${unit}${suffix}`;
    },
    [compact, decimalSeparator, decimals, formatValue, prefix, separator, suffix]
  );

  const [initialText] = useState(() => format(startValue));
  const latestRef = useRef({ format, onStart, onEnd });
  latestRef.current = { format, onStart, onEnd };

  useEffect(() => {
    if (!active || !startWhen) return;

    if (!initializedRef.current) {
      initializedRef.current = true;
      previousTargetRef.current = endValue;
      if (valueRef.current !== endValue) {
        setPlay({ from: valueRef.current, to: endValue, id: ++animationIdRef.current });
      }
      return;
    }

    if (previousTargetRef.current === endValue) return;
    previousTargetRef.current = endValue;
    setPlay({ from: valueRef.current, to: endValue, id: ++animationIdRef.current });
  }, [active, endValue, startWhen]);

  useEffect(() => {
    if (!textRef.current || runningRef.current) return;
    textRef.current.textContent = format(valueRef.current);
  }, [format]);

  useEffect(() => {
    if (!play) return;

    const finish = () => {
      valueRef.current = play.to;
      if (textRef.current) textRef.current.textContent = latestRef.current.format(play.to);
      runningRef.current = false;
      latestRef.current.onEnd?.();
    };

    runningRef.current = true;
    latestRef.current.onStart?.();

    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }

    const controls = animate(play.from, play.to, {
      duration: Math.max(0, duration),
      delay: Math.max(0, delay),
      ease: EASE_SMOOTH,
      onUpdate: (value) => {
        valueRef.current = value;
        if (textRef.current) textRef.current.textContent = latestRef.current.format(value);
      },
      onComplete: finish
    });

    return () => {
      controls.stop();
      runningRef.current = false;
    };
  }, [delay, duration, play]);

  return (
    <span ref={ref} className={`tabular-nums ${className ?? ''}`} style={style}>
      <span ref={textRef}>{initialText}</span>
    </span>
  );
}
