/** One action, however it is reached: a key, the right-click menu, a button. */
export interface Command { label: string; keys?: string; disabled?: boolean; danger?: boolean; run: () => void }
export const COMMAND_KEYS = [
  'undo', 'redo', 'cut', 'copy', 'paste', 'pasteInPlace', 'duplicate', 'delete', 'selectAll', 'group', 'ungroup', 'enterGroup',
  'forward', 'backward', 'toFront', 'toBack', 'flipX', 'flipY', 'toggleLock', 'toggleHide', 'copyStyle', 'pasteStyle', 'rename', 'breakApart', 'savePiece',
] as const;
export type CommandKey = (typeof COMMAND_KEYS)[number];
export type Commands = Record<CommandKey, Command>;
