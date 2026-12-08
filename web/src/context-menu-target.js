// Native context menus may report the focused control as the event target.
// Pointer and keyboard activation each use their own location.
export function contextMenuTarget(container, event) {
  const keyboard = event.button !== 2 && !event.ctrlKey && !event.clientX && !event.clientY;
  const hit = keyboard ? null : container.ownerDocument.elementFromPoint(event.clientX, event.clientY);
  return {node: hit && container.contains(hit) ? hit : event.target, keyboard};
}
