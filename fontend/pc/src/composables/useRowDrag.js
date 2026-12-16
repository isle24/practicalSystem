import { onBeforeUnmount, shallowRef, triggerRef } from 'vue';

export function useRowDrag(move, click) {
  const drag = shallowRef(null);
  let frame;

  function startDrag(event, from, item, row = event.currentTarget.parentElement, scroller = row.parentElement) {
    if (event.button !== 0 || event.ctrlKey) return;
    event.preventDefault();
    const rect = row.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.value = {
      item, from, to: from, pointer: event.pointerId, scroller, list: row.parentElement,
      x: event.clientX, y: event.clientY, offset: event.clientY - rect.top,
    };
    window.addEventListener('blur', cancelDrag);
    window.addEventListener('keydown', escape);
  }

  function dragMove(event) {
    const d = drag.value;
    if (!d || d.pointer !== event.pointerId) return;
    if (!d.started && Math.hypot(event.clientX - d.x, event.clientY - d.y) < 5) return;
    d.started = true;
    d.x = event.clientX;
    d.y = event.clientY;
    position();
  }

  function position() {
    cancelAnimationFrame(frame);
    const d = drag.value;
    const box = d.scroller.getBoundingClientRect();
    const rects = [...d.list.children].map(el => el.getBoundingClientRect());
    const outside = d.x < box.left - 15 || d.x > box.right + 55 || d.y < box.top - 36 || d.y > box.bottom + 36;
    const point = rects.filter(rect => d.y >= rect.top + rect.height / 2).length;
    const boundary = rects[point] ? rects[point].top - 2 : rects.at(-1).bottom + 1;
    const line = Math.max(box.top, Math.min(boundary, box.bottom - 2));
    if (d.list === d.scroller) {
      const top = Math.max(box.top, Math.min(d.y - d.offset, box.bottom - 34));
      d.style = { top: top + 'px', left: Math.min(box.right + 12, window.innerWidth - 166) + 'px' };
    } else {
      const top = line - box.top >= 42 ? line - 40 : line + 6;
      d.style = { top: top + 'px', left: Math.min(d.x + 20, box.right - 260) + 'px' };
    }
    d.marker = {
      left: box.left + 3 + 'px', width: box.width - 6 + 'px',
      top: line + 'px',
    };
    d.to = outside ? d.from : point - Number(point > d.from);
    triggerRef(drag);
    const delta = d.y < box.top + 24 ? -6 : d.y > box.bottom - 24 ? 6 : 0;
    if (delta && !outside) {
      frame = requestAnimationFrame(() => {
        const before = d.scroller.scrollTop;
        d.scroller.scrollTop += delta;
        if (before !== d.scroller.scrollTop) position();
      });
    }
  }

  function escape(event) {
    if (event.key === 'Escape') cancelDrag();
  }

  function cancelDrag() {
    cancelAnimationFrame(frame);
    window.removeEventListener('blur', cancelDrag);
    window.removeEventListener('keydown', escape);
    drag.value = null;
  }

  function drop(event) {
    const d = drag.value;
    if (!d || event.pointerId !== d.pointer) return;
    cancelDrag();
    if (d.started) move(event, d.from, d.to);
    else click?.(event, d.item);
  }

  onBeforeUnmount(cancelDrag);
  return { drag, startDrag, dragMove, drop, cancelDrag };
}
