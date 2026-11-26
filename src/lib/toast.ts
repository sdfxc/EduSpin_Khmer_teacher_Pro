export type AppToastVariant = 'info' | 'success' | 'warning' | 'error';

export function appToast(message: string, variant: AppToastVariant = 'info'): void {
  if (typeof window === 'undefined' || !message) return;
  window.dispatchEvent(
    new CustomEvent('app-toast', {
      detail: { message, variant }
    })
  );
}
