'use client';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { tradeActionClass, tradeUpFillClass } from '@/lib/trade-shell-styles';
import { ArrowRight, Inbox } from 'lucide-react';

export function TradeActivityEmptyState({
  className,
  message,
  showGetStarted,
  onGetStarted,
}: {
  className?: string;
  message: string;
  /** When true, show primary “Get started” (e.g. sign-in / onboarding). */
  showGetStarted?: boolean;
  onGetStarted?: () => void;
}) {
  return (
    <div
      className={cn(
        'flex h-full min-h-fit flex-1 flex-col items-center justify-center gap-2 px-4 py-2',
        className
      )}
      role="status"
    >
      <Inbox className="h-6 w-6 shrink-0 text-muted-foreground" strokeWidth={1.25} aria-hidden />
      <p className="text-sm text-muted-foreground">{showGetStarted ? 'Sign in to view your activity' : message}</p>
      {showGetStarted && onGetStarted ? (
        <Button type="button" size="sm" className={cn(tradeActionClass, tradeUpFillClass)} onClick={onGetStarted}>
          Get started <ArrowRight size={16} aria-hidden />
        </Button>
      ) : null}
    </div>
  );
}
