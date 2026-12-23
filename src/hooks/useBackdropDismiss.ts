import { useRef, type MouseEvent, type PointerEvent, type RefObject } from 'react';

function isPointInside(rect: DOMRect, x: number, y: number) {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

/**
 * 바깥 클릭으로 팝업을 닫되, 드래그가 팝업 안에서 시작됐으면 닫지 않는다.
 * click 좌표는 손을 뗀 위치라서, 누른 위치가 팝업 안이었는지를 따로 기억한다.
 */
export function useBackdropDismiss(
  contentRef: RefObject<HTMLElement | null>,
  onClose: () => void,
) {
  const startedInsideRef = useRef(true);

  const isInsideContent = (x: number, y: number) => {
    const content = contentRef.current;
    if (!content) return false;
    return isPointInside(content.getBoundingClientRect(), x, y);
  };

  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      startedInsideRef.current = isInsideContent(event.clientX, event.clientY);
    },
    onClick: (event: MouseEvent<HTMLElement>) => {
      const startedInside = startedInsideRef.current;
      startedInsideRef.current = true;
      if (startedInside) return;
      if (!isInsideContent(event.clientX, event.clientY)) {
        onClose();
      }
    },
  };
}
