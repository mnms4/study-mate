import { useContext } from 'react';
import { ToastContext, type ToastContextValue } from '@/providers/toast-context';

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside <ToastProvider>');
  return context;
}
