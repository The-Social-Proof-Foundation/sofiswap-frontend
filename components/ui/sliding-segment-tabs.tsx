'use client';

import { motion } from 'framer-motion';
import * as React from 'react';

import { TabsList, TabsRoot, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

/** Text + interaction only; the pill background is the sliding thumb. */
export const slidingSegmentTriggerClass = cn(
  'relative z-[1] flex h-full min-h-0 w-full min-w-0 items-center justify-center rounded-lg font-medium shadow-none',
  'bg-transparent text-muted-foreground transition-colors duration-200',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
  'data-[state=inactive]:hover:text-foreground/90',
  'data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none',
  'dark:data-[state=active]:bg-transparent dark:data-[state=active]:text-white dark:data-[state=active]:shadow-none'
);

const thumbClass = cn(
  'pointer-events-none z-0 rounded-lg will-change-[left,width,top,height]',
  'bg-background shadow-[0_0_3px_rgba(0,0,0,0.12),0_0_1px_rgba(0,0,0,0.04)]',
  'dark:bg-zinc-800/95 dark:shadow-[0_0_10px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.06)]'
);

export type SlidingSegmentItem = {
  value: string;
  label: React.ReactNode;
  triggerClassName?: string;
};

export type SlidingSegmentTabsProps = {
  value: string;
  onValueChange: (value: string) => void;
  items: ReadonlyArray<SlidingSegmentItem>;
  className?: string;
  listClassName?: string;
  /** Let the thumb be dragged along the row; the nearest segment is picked on release. */
  draggable?: boolean;
  'aria-label'?: string;
};

export function SlidingSegmentTabs({
  value,
  onValueChange,
  items,
  className,
  listClassName,
  draggable = false,
  'aria-label': ariaLabel,
}: SlidingSegmentTabsProps) {
  const listRef = React.useRef<HTMLDivElement>(null);
  const triggerRefs = React.useRef<(HTMLButtonElement | null)[]>([]);

  const [thumb, setThumb] = React.useState({ left: 0, width: 0, top: 0, height: 0 });
  /** After first layout, thumb snaps in place; spring only runs when the user changes segment. */
  const [thumbMotion, setThumbMotion] = React.useState<'snap' | 'spring'>('snap');

  const updateThumb = React.useCallback(() => {
    const list = listRef.current;
    const idx = items.findIndex((x) => x.value === value);
    if (!list || idx < 0) return;
    const el = triggerRefs.current[idx];
    if (!el) return;
    const lr = list.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    const b = getComputedStyle(list);
    const borderLeft = parseFloat(b.borderLeftWidth) || 0;
    const borderTop = parseFloat(b.borderTopWidth) || 0;
    // Absolute thumb is laid out vs padding box; rect delta uses border box — compensate border or pill sits low.
    setThumb({
      left: er.left - lr.left - borderLeft,
      width: er.width,
      top: er.top - lr.top - borderTop,
      height: er.height,
    });
  }, [value, items]);

  React.useLayoutEffect(() => {
    updateThumb();
  }, [updateThumb]);

  React.useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const ro = new ResizeObserver(() => updateThumb());
    ro.observe(list);
    window.addEventListener('resize', updateThumb);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateThumb);
    };
  }, [updateThumb]);

  React.useEffect(() => {
    if (thumbMotion !== 'snap' || thumb.width <= 0) return;
    const id = requestAnimationFrame(() => setThumbMotion('spring'));
    return () => cancelAnimationFrame(id);
  }, [thumb.width, thumb.left, thumb.top, thumbMotion]);

  const press = React.useRef<{ id: number; startX: number; left: number } | null>(null);
  const [dragLeft, setDragLeft] = React.useState<number | null>(null);

  const triggerLeft = (el: HTMLElement) => {
    const list = listRef.current;
    if (!list) return 0;
    return el.getBoundingClientRect().left - list.getBoundingClientRect().left - list.clientLeft;
  };

  const dragHandlers: React.HTMLAttributes<HTMLDivElement> = draggable
    ? {
        onPointerDown: (e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          // Pressing another segment selects it, so the drag carries on from there.
          const pressed = triggerRefs.current.find((el) => el?.contains(e.target as Node));
          press.current = { id: e.pointerId, startX: e.clientX, left: pressed ? triggerLeft(pressed) : thumb.left };
        },
        onPointerMove: (e) => {
          const from = press.current;
          const lefts = triggerRefs.current.flatMap((el) => (el ? [triggerLeft(el)] : []));
          if (!from || from.id !== e.pointerId || lefts.length === 0) return;
          // Released outside the row before the drag began.
          if (e.buttons === 0) {
            press.current = null;
            return;
          }
          const dx = e.clientX - from.startX;
          if (dragLeft === null) {
            if (Math.abs(dx) < 4) return;
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          setDragLeft(Math.min(Math.max(from.left + dx, Math.min(...lefts)), Math.max(...lefts)));
        },
        onPointerUp: () => {
          press.current = null;
          if (dragLeft === null) return;
          const distance = (i: number) => {
            const el = triggerRefs.current[i];
            return el ? Math.abs(triggerLeft(el) - dragLeft) : Infinity;
          };
          const nearest = items.reduce((best, _, i) => (distance(i) < distance(best) ? i : best), 0);
          setDragLeft(null);
          if (items[nearest].value !== value) onValueChange(items[nearest].value);
        },
        onPointerCancel: () => {
          press.current = null;
          setDragLeft(null);
        },
      }
    : {};

  const spring = {
    type: 'spring' as const,
    stiffness: 520,
    damping: 38,
    mass: 0.45,
  };

  return (
    <TabsRoot value={value} onValueChange={onValueChange} className={className}>
      <TabsList
        ref={listRef}
        aria-label={ariaLabel}
        className={cn('relative', draggable && 'touch-pan-y select-none', listClassName)}
        {...dragHandlers}
      >
        <motion.div
          aria-hidden
          className={thumbClass}
          initial={false}
          animate={{
            left: dragLeft ?? (thumb.width > 0 ? thumb.left : 0),
            width: thumb.width,
            top: thumb.height > 0 ? thumb.top : 0,
            height: thumb.height,
            opacity: thumb.width > 0 ? 1 : 0,
          }}
          transition={thumbMotion === 'snap' || dragLeft !== null ? { duration: 0 } : spring}
          style={{ position: 'absolute' }}
        />
        {items.map((item, i) => (
          <TabsTrigger
            key={item.value}
            ref={(el) => {
              triggerRefs.current[i] = el;
            }}
            value={item.value}
            className={cn(
              slidingSegmentTriggerClass,
              draggable && (dragLeft === null ? 'data-[state=active]:cursor-grab' : 'cursor-grabbing'),
              item.triggerClassName
            )}
          >
            {item.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </TabsRoot>
  );
}
