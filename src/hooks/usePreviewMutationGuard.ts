import { useCallback } from 'react';
import { createPreviewWriteGuard } from '@/domain/viewAs';
import { useEventAccessPolicy } from '@/hooks/useEventAccessPolicy';
import { useUIStore } from '@/stores/uiStore';

export function usePreviewMutationGuard() {
  const policy = useEventAccessPolicy();
  const addToast = useUIStore((s) => s.addToast);
  const isPreviewReadOnly = policy.preview.isReadOnly;

  const blockIfPreview = useCallback(
    () =>
      createPreviewWriteGuard({
        isReadOnly: isPreviewReadOnly,
        onBlocked: addToast,
      })(),
    [isPreviewReadOnly, addToast]
  );

  return {
    isPreviewReadOnly,
    blockIfPreview,
  };
}
