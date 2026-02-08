import { Modal } from './Modal';
import { Button } from './Button';
import { AlertTriangle, Trash2 } from 'lucide-react';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  variant?: 'danger' | 'warning';
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ isOpen, title, message, confirmLabel = 'Confirm', variant = 'danger', onConfirm, onCancel }: ConfirmDialogProps) {
  const Icon = variant === 'danger' ? Trash2 : AlertTriangle;
  const iconBg = variant === 'danger' ? 'bg-red-100 dark:bg-red-900/30' : 'bg-amber-100 dark:bg-amber-900/30';
  const iconColor = variant === 'danger' ? 'text-red-600' : 'text-amber-600';

  return (
    <Modal isOpen={isOpen} onClose={onCancel} title="" size="sm">
      <div className="text-center">
        <div className={`mx-auto w-12 h-12 rounded-2xl ${iconBg} flex items-center justify-center mb-4`}>
          <Icon size={24} className={iconColor} />
        </div>
        <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mb-2">{title}</h3>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">{message}</p>
        <div className="flex gap-3 justify-center">
          <Button variant="ghost" onClick={onCancel}>Cancel</Button>
          <Button variant={variant === 'danger' ? 'danger' : 'primary'} onClick={onConfirm}>{confirmLabel}</Button>
        </div>
      </div>
    </Modal>
  );
}
