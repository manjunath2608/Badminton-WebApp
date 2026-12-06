import { useToastStore } from '../../stores/toastStore';
import { CheckCircle, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';

const icons = {
  success: CheckCircle,
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info,
};

const styles = {
  success: 'bg-green-50 border-green-200 text-green-800 dark:bg-green-900/40 dark:border-green-700 dark:text-green-300',
  error: 'bg-red-50 border-red-200 text-red-800 dark:bg-red-900/40 dark:border-red-700 dark:text-red-300',
  warning: 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-900/40 dark:border-amber-700 dark:text-amber-300',
  info: 'bg-blue-50 border-blue-200 text-blue-800 dark:bg-blue-900/40 dark:border-blue-700 dark:text-blue-300',
};

const iconColors = {
  success: 'text-green-500',
  error: 'text-red-500',
  warning: 'text-amber-500',
  info: 'text-blue-500',
};

/** At most this many toasts are on screen; extra ones are summarised so a burst never covers the page. */
export const MAX_VISIBLE_TOASTS = 3;

export function ToastContainer() {
  const { toasts, removeToast } = useToastStore();

  if (toasts.length === 0) return null;
  const hidden = Math.max(0, toasts.length - MAX_VISIBLE_TOASTS);
  const visible = toasts.slice(-MAX_VISIBLE_TOASTS);

  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] z-[110] flex flex-col gap-2 sm:left-auto sm:max-w-sm lg:bottom-4 lg:right-4 max-sm:[body:has([aria-modal=true])_&]:bottom-auto max-sm:[body:has([aria-modal=true])_&]:top-[max(0.75rem,env(safe-area-inset-top))]">
      {visible.map((toast) => {
        const Icon = icons[toast.type];
        return (
          <div
            key={toast.id}
            role={toast.type === 'error' ? 'alert' : 'status'}
            className={`flex items-center gap-2 rounded-lg border py-1 pl-3 pr-1 shadow-lg shadow-slate-950/10 dark:shadow-black/30 animate-slideIn ${styles[toast.type]}`}
          >
            <Icon size={18} className={`shrink-0 ${iconColors[toast.type]}`} aria-hidden="true" />
            <span className="min-w-0 flex-1 break-words py-2 text-sm font-semibold">{toast.message}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => removeToast(toast.id)}
              className="pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current dark:hover:bg-white/10"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        );
      })}
      {hidden > 0 && (
        <p className="self-center rounded-full bg-slate-900/80 px-3 py-1 text-xs font-semibold text-white" role="status">
          +{hidden} more
        </p>
      )}
    </div>
  );
}
