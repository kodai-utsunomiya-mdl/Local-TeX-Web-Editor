export function dismissOnBackdropClick(dialog,dismiss) {
  function outside(event) {
    if (event.target !== dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  }
  let backdropPress = false;
  dialog.addEventListener('pointerdown', event => { backdropPress = event.button === 0 && outside(event); });
  dialog.addEventListener('pointercancel', () => { backdropPress = false; });
  dialog.addEventListener('click', event => {
    if (backdropPress && outside(event)) dismiss();
    backdropPress = false;
  });
}
