import { isExcalidrawMountable } from './scene';

const BRIDGE_FILE = /(?:^|\/)[^/]+\.(?:excalidraw|excalidraw\.md)$/i;
const WINDOWS_PATH = /[\\:]|^~/;
const PARENT_SEGMENT = /(?:^|\/)\.\.(?:\/|$)/;

export type BridgeCall =
  | { kind: 'ok'; path: string; content: string }
  | { kind: 'error'; error: string };

export const bridgePathError = (path: unknown): string | null => {
  if (typeof path !== 'string' || path.trim() === '') return 'path must be a non-empty project-relative file path.';
  if (path.startsWith('/') || path.startsWith('\\') || WINDOWS_PATH.test(path)) {
    return 'path must stay inside the open project: no leading /, ~, drive letters, colons or backslashes.';
  }
  if (PARENT_SEGMENT.test(path)) return 'path must not contain a ".." segment.';
  if (!BRIDGE_FILE.test(path)) return 'path must end in .excalidraw or .excalidraw.md.';
  return null;
};

export const bridgeContentError = (content: unknown): string | null => {
  if (typeof content !== 'string') return 'content must be the file text as a string.';
  if (!isExcalidrawMountable(content)) {
    return 'content must be an Excalidraw scene, an Obsidian drawing block, or empty for a new drawing.';
  }
  return null;
};

export const evaluateBridgeCall = (args: Record<string, unknown>): BridgeCall => {
  const pathError = bridgePathError(args.path);
  if (pathError) return { kind: 'error', error: pathError };
  const contentError = bridgeContentError(args.content);
  if (contentError) return { kind: 'error', error: contentError };
  return { kind: 'ok', path: args.path as string, content: args.content as string };
};
