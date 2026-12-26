/**
 * Design Studio keyboard shortcuts: one table, read by the editor's key
 * handler AND by the shortcuts sheet, so the help can never list a key that
 * does nothing (or miss one that does something).
 *
 * Ctrl on Windows/Linux and Cmd on a Mac are the same "mod" key here.
 */

export type ShortcutAction =
  | 'undo' | 'redo'
  | 'copy' | 'cut' | 'paste' | 'duplicate' | 'delete'
  | 'selectAll' | 'deselect'
  | 'group' | 'ungroup'
  | 'forward' | 'backward' | 'toFront' | 'toBack'
  | 'copyStyle' | 'pasteStyle'
  | 'toggleLock' | 'toggleHide'
  | 'pasteInPlace' | 'enterGroup' | 'rename' | 'save' | 'preview' | 'focus' | 'zoomIn' | 'zoomOut' | 'zoomFit'
  | 'help';

export interface KeyLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}

interface Binding {
  action: ShortcutAction;
  key: string;
  mod?: boolean;
  shift?: boolean;
  alt?: boolean;
  label: string;
}

/** Order is the order the help sheet shows. */
export const SHORTCUTS: Binding[] = [
  { action: 'undo', key: 'z', mod: true, label: 'Undo' },
  { action: 'redo', key: 'z', mod: true, shift: true, label: 'Redo' },
  { action: 'redo', key: 'y', mod: true, label: 'Redo' },
  { action: 'copy', key: 'c', mod: true, label: 'Copy' },
  { action: 'cut', key: 'x', mod: true, label: 'Cut' },
  { action: 'paste', key: 'v', mod: true, label: 'Paste' },
  { action: 'pasteInPlace', key: 'v', mod: true, shift: true, label: 'Paste in the same place' },
  { action: 'duplicate', key: 'd', mod: true, label: 'Duplicate' },
  { action: 'delete', key: 'Delete', label: 'Delete' },
  { action: 'delete', key: 'Backspace', label: 'Delete' },
  { action: 'selectAll', key: 'a', mod: true, label: 'Select everything on the page' },
  { action: 'deselect', key: 'Escape', label: 'Select nothing' },
  { action: 'group', key: 'g', mod: true, label: 'Group' },
  { action: 'ungroup', key: 'g', mod: true, shift: true, label: 'Ungroup' },
  { action: 'enterGroup', key: 'Enter', label: 'Go inside a group, or edit words' },
  { action: 'rename', key: 'F2', label: 'Rename the layer' },
  { action: 'forward', key: ']', mod: true, label: 'Bring forward' },
  { action: 'backward', key: '[', mod: true, label: 'Send backward' },
  { action: 'toFront', key: ']', mod: true, shift: true, label: 'Bring to front' },
  { action: 'toBack', key: '[', mod: true, shift: true, label: 'Send to back' },
  { action: 'copyStyle', key: 'c', mod: true, alt: true, label: 'Copy style' },
  { action: 'pasteStyle', key: 'v', mod: true, alt: true, label: 'Paste style' },
  { action: 'toggleLock', key: 'l', mod: true, shift: true, label: 'Lock or unlock' },
  { action: 'toggleHide', key: 'h', mod: true, shift: true, label: 'Hide or show' },
  { action: 'save', key: 's', mod: true, label: 'Save' },
  { action: 'zoomIn', key: '=', mod: true, label: 'Zoom in' },
  { action: 'zoomOut', key: '-', mod: true, label: 'Zoom out' },
  { action: 'zoomFit', key: '0', mod: true, label: 'Fit the page on screen' },
  { action: 'preview', key: 'p', mod: true, alt: true, label: 'Preview' },
  { action: 'focus', key: '\\', mod: true, label: 'Hide or show the panels' },
  { action: 'help', key: '?', label: 'Show these shortcuts' },
];

/*
 * Shift changes what `key` reports on most layouts: Shift+] is "}", Shift+/
 * is "?". Compare against both spellings so the table can be written the way
 * people read the keycap.
 */
const SHIFTED: Record<string, string> = { '}': ']', '{': '[', '?': '?' };

const norm = (k: string) => (k.length === 1 ? (SHIFTED[k] ?? k).toLowerCase() : k);

/**
 * The action for a key press, or null. Most specific binding wins: Ctrl+Shift+G
 * is ungroup, never group.
 */
export function actionFor(e: KeyLike): ShortcutAction | null {
  const mod = !!(e.ctrlKey || e.metaKey);
  /* Some layouts and automation report Shift+/ as '/' with Shift held. */
  const key = e.key === '/' && e.shiftKey ? '?' : norm(e.key);
  for (const b of SHORTCUTS) {
    if (norm(b.key) !== key) continue;
    if (!!b.mod !== mod) continue;
    if (!!b.alt !== !!e.altKey) continue;
    /* "?" is itself a shifted key, so Shift does not count against it. */
    if (b.key !== '?' && !!b.shift !== !!e.shiftKey) continue;
    return b.action;
  }
  return null;
}

/** "Ctrl+Shift+G" or "⌘⇧G", for the help sheet and tooltips. */
export function keyLabel(b: Pick<Binding, 'key' | 'mod' | 'shift' | 'alt'>, mac: boolean): string {
  const k = b.key.length === 1 ? b.key.toUpperCase() : b.key === 'Escape' ? 'Esc' : b.key;
  if (mac) return `${b.mod ? '⌘' : ''}${b.alt ? '⌥' : ''}${b.shift ? '⇧' : ''}${k}`;
  return [b.mod && 'Ctrl', b.alt && 'Alt', b.shift && 'Shift', k].filter(Boolean).join('+');
}

/** A typing target swallows shortcuts, except Escape, which always lets go. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  const type = (el as HTMLInputElement).type;
  /* A slider or a checkbox has focus after a click, but nobody is typing in it. */
  return !['range', 'checkbox', 'radio', 'color', 'button', 'submit'].includes(type);
}
