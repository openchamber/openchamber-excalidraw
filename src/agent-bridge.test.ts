import { describe, expect, test } from 'bun:test';

import { bridgeContentError, bridgePathError, evaluateBridgeCall } from './agent-bridge';

const scene = '{"type":"excalidraw","elements":[]}';

describe('bridgePathError', () => {
  test('accepts project-relative drawing paths, including folders', () => {
    expect(bridgePathError('board.excalidraw')).toBeNull();
    expect(bridgePathError('docs/flows/Board.Excalidraw.MD')).toBeNull();
  });

  test('refuses empty, absolute and outside-project paths', () => {
    expect(bridgePathError('')).toContain('non-empty');
    expect(bridgePathError(42)).toContain('non-empty');
    expect(bridgePathError('/etc/passwd.excalidraw')).toContain('inside the open project');
    expect(bridgePathError('~/board.excalidraw')).toContain('inside the open project');
    expect(bridgePathError('C:\\tmp\\board.excalidraw')).toContain('inside the open project');
    expect(bridgePathError('a/../board.excalidraw')).toContain('..');
  });

  test('refuses paths that are not drawings', () => {
    expect(bridgePathError('notes.md')).toContain('.excalidraw');
    expect(bridgePathError('drawing.excalidraw.txt')).toContain('.excalidraw');
  });
});

describe('bridgeContentError', () => {
  test('accepts a scene, an Obsidian drawing block, and blank content', () => {
    expect(bridgeContentError(scene)).toBeNull();
    expect(bridgeContentError('')).toBeNull();
    const obsidian = ['---', 'excalidraw-plugin: parsed', '---', '', '## Drawing', '```json', scene, '```', '%%'].join('\n');
    expect(bridgeContentError(obsidian)).toBeNull();
  });

  test('refuses non-strings and text that would not mount', () => {
    expect(bridgeContentError(undefined)).toContain('string');
    expect(bridgeContentError({ elements: [] })).toContain('string');
    expect(bridgeContentError('# just a note')).toContain('Excalidraw');
    expect(bridgeContentError('{"elements":"nope"}')).toContain('Excalidraw');
  });
});

describe('evaluateBridgeCall', () => {
  test('passes a valid call through', () => {
    const call = evaluateBridgeCall({ path: 'board.excalidraw', content: scene });
    expect(call).toEqual({ kind: 'ok', path: 'board.excalidraw', content: scene });
  });

  test('names the first problem found', () => {
    expect(evaluateBridgeCall({ path: '/abs.excalidraw', content: 'nope' }).kind).toBe('error');
    expect(evaluateBridgeCall({ path: 'board.excalidraw', content: 'nope' })).toEqual({
      kind: 'error',
      error: 'content must be an Excalidraw scene, an Obsidian drawing block, or empty for a new drawing.',
    });
  });
});
