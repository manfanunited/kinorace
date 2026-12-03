import { useState } from 'react';
import type { MouseEvent } from 'react';

type MapDragState = {
  isDragging: boolean;
  startX: number;
  scrollLeft: number;
};

export function useMapDrag() {
  const [drag, setDrag] = useState<MapDragState>({
    isDragging: false,
    startX: 0,
    scrollLeft: 0,
  });

  const handleMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    const container = event.currentTarget;

    setDrag({
      isDragging: true,
      startX: event.clientX,
      scrollLeft: container.scrollLeft,
    });
  };

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    if (!drag.isDragging) return;

    const container = event.currentTarget;
    const delta = event.clientX - drag.startX;

    container.scrollLeft = drag.scrollLeft - delta;
  };

  const handleMouseUp = () => {
    setDrag((current) => ({ ...current, isDragging: false }));
  };

  return {
    isDragging: drag.isDragging,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
  };
}
