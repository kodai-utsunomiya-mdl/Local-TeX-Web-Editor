import { NodeSelection, Selection } from 'prosemirror-state';

export function selectRichContextPosition(view, hit) {
  const node = hit.inside >= 0 ? view.state.doc.nodeAt(hit.inside) : null;
  const selection = node?.isAtom && NodeSelection.isSelectable(node)
    ? NodeSelection.create(view.state.doc, hit.inside) : Selection.near(view.state.doc.resolve(hit.pos));
  view.dispatch(view.state.tr.setSelection(selection).setMeta('addToHistory', false));
}
