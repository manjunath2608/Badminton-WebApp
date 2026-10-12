import { useToastStore } from '../stores/toastStore';

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function useCopy() {
  const addToast = useToastStore((s) => s.addToast);
  return async (text: string, what: string) => {
    const ok = await copyToClipboard(text);
    addToast(ok
      ? { type: 'success', message: `${what} copied` }
      : { type: 'error', message: `Could not copy ${what.toLowerCase()}` });
  };
}
