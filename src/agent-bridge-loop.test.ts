import { afterAll, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';

const browser = new Window({ url: 'http://localhost/' });
Object.assign(globalThis, {
  window: browser,
  document: browser.document,
  navigator: browser.navigator,
  localStorage: browser.localStorage,
  HTMLElement: browser.HTMLElement,
  HTMLCanvasElement: browser.HTMLCanvasElement,
  HTMLAnchorElement: browser.HTMLAnchorElement,
  Element: browser.Element,
  Node: browser.Node,
  MouseEvent: browser.MouseEvent,
  MutationObserver: browser.MutationObserver,
  ResizeObserver: browser.ResizeObserver,
  IntersectionObserver: browser.IntersectionObserver,
  requestAnimationFrame: (callback: FrameRequestCallback) => setTimeout(() => callback(Date.now()), 0),
  cancelAnimationFrame: (id: number) => clearTimeout(id),
  devicePixelRatio: 1,
});
// happy-dom has no canvas implementation and Excalidraw reads a 2D context while
// loading; a stub with the properties it probes is enough, because nothing in
// this test draws.
Object.defineProperty(browser.HTMLCanvasElement.prototype, 'getContext', {
  configurable: true,
  value: () => ({ filter: 'none', measureText: () => ({ width: 0 }), getImageData: () => ({ data: [] }) }),
});
afterAll(() => {
  browser.close();
});

const { connectHost } = await import('@openchamber/sdk');
const { applyBridgeCall } = await import('./AgentBridgeBlock');
const { openExcalidrawDocument, serializeExcalidrawDocument } = await import('./document');
const { excalidrawFormatForPath, isExcalidrawMountable } = await import('./scene');

type HostClient = Awaited<ReturnType<typeof connectHost>>;

const CHANNEL = 'openchamber.sdk';
const TOKEN_FIELDS = [
  'background', 'elevated', 'foreground', 'muted', 'subtle', 'border', 'hover', 'selection', 'focus',
  'primary', 'mutedSurface', 'elevatedForeground', 'active', 'selectionForeground', 'primaryForeground',
  'primaryText', 'successText', 'warningText', 'errorText', 'infoText', 'success', 'warning', 'error', 'info',
];

const scene = '{"type":"excalidraw","elements":[{"id":"a","type":"rectangle","x":0,"y":0,"width":10,"height":10}]}';

type PostedMessage = { type: string; id?: string; payload?: Record<string, unknown> };

type FakeHost = {
  client: HostClient;
  posted: PostedMessage[];
  fromHost: (message: Record<string, unknown>) => void;
  dispose: () => void;
};

const fakeHost = (): FakeHost => {
  const posted: PostedMessage[] = [];
  const listeners = new Map<string, Set<(event: MessageEvent) => void>>();
  const parent = {
    postMessage: (message: PostedMessage) => {
      posted.push({ type: message.type, id: message.id, payload: message.payload });
      if (message.type === 'resize' && message.id) {
        setTimeout(() => fromHost(resultMessage(message.id ?? '', {})), 0);
      }
    },
  };
  const target = {
    addEventListener: (type: string, listener: (event: MessageEvent) => void) => {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener: (type: string, listener: (event: MessageEvent) => void) => {
      listeners.get(type)?.delete(listener);
    },
    parent,
  };
  const fromHost = (message: Record<string, unknown>) => {
    for (const listener of listeners.get('message') ?? []) {
      listener(new MessageEvent('message', { data: message }));
    }
  };
  const client = connectHost({ target: target as never, acceptSource: () => true });
  return { client, posted, fromHost, dispose: () => client.dispose() };
};

const themeTokens = (): Record<string, string> =>
  Object.fromEntries(TOKEN_FIELDS.map((field) => [field, '#000000']));

const readyMessage = (block: Record<string, unknown>) => ({
  channel: CHANNEL,
  v: 1,
  type: 'ready',
  payload: {
    theme: { mode: 'light', tokens: themeTokens() },
    locale: 'en',
    directory: '/project',
    session: null,
    surface: 'block',
    connection: { connected: true, account: 'local' },
    settings: {},
    item: null,
    block,
  },
});

const resultMessage = (id: string, payload: Record<string, unknown>) => ({
  channel: CHANNEL,
  v: 1,
  type: 'result',
  id,
  ok: true,
  payload,
});

const waitForPosted = async (host: FakeHost, type: string): Promise<PostedMessage> => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const message = host.posted.find((posted) => posted.type === type);
    if (message) return message;
    await Bun.sleep(10);
  }
  throw new Error(`No ${type} message was posted.`);
};

describe('agent write reaching the editor', () => {
  test('a block call becomes a host file-write, and the written scene mounts as a new document', async () => {
    const host = fakeHost();
    host.fromHost(readyMessage({ name: 'ExcalidrawDraw', args: { path: 'docs/board.excalidraw', content: scene }, answered: null }));

    const written = applyBridgeCall(host.client, { path: 'docs/board.excalidraw', content: scene });
    const write = host.posted.find((message) => message.type === 'file-write');
    expect(write?.payload).toEqual({ path: 'docs/board.excalidraw', content: scene });
    host.fromHost(resultMessage(write?.id ?? '', { written: true }));
    expect(await written).toEqual({
      ok: true,
      message: 'Written to docs/board.excalidraw. An open editor reloads with the new drawing.',
    });

    const opened: { value: { path: string; content: string } | null } = { value: null };
    host.client.onFileOpen((file) => {
      if (file.encoding === 'text') opened.value = { path: file.path, content: file.content };
    });
    host.fromHost({
      channel: CHANNEL,
      v: 1,
      type: 'file-open',
      payload: { path: 'docs/board.excalidraw', name: 'board.excalidraw', readOnly: false, encoding: 'text', content: scene },
    });
    expect(opened.value).toEqual({ path: 'docs/board.excalidraw', content: scene });

    const parsed = openExcalidrawDocument(scene, excalidrawFormatForPath('board.excalidraw'));
    expect(parsed).not.toBeNull();
    host.dispose();
  });

  test('a call the validator refuses never reaches the host', async () => {
    const host = fakeHost();
    host.fromHost(readyMessage({ name: 'ExcalidrawDraw', args: { path: '/etc/board.excalidraw', content: scene }, answered: null }));
    const outcome = await applyBridgeCall(host.client, { path: '/etc/board.excalidraw', content: scene });
    expect(outcome.ok).toBe(false);
    expect(outcome.message).toContain('Refused');
    expect(host.posted.some((posted) => posted.type === 'file-write')).toBe(false);
    host.dispose();
  });

  test('surrounding whitespace on the path does not block the write', async () => {
    const host = fakeHost();
    host.fromHost(readyMessage({ name: 'ExcalidrawDraw', args: { path: '  board.excalidraw  ', content: scene }, answered: null }));
    const outcome = applyBridgeCall(host.client, { path: '  board.excalidraw  ', content: scene });
    const write = await waitForPosted(host, 'file-write');
    expect(write.payload).toEqual({ path: 'board.excalidraw', content: scene });
    host.fromHost(resultMessage(write.id ?? '', { written: true }));
    expect(await outcome).toEqual({ ok: true, message: 'Written to board.excalidraw. An open editor reloads with the new drawing.' });
    host.dispose();
  });

  test('a click answers the agent with the write result', async () => {
    const host = fakeHost();
    host.fromHost(readyMessage({ name: 'ExcalidrawDraw', args: { path: 'board.excalidraw', content: '' }, answered: null }));

    const answer = host.client.answerBlock('Written to board.excalidraw.');
    const answerMessage = host.posted.find((message) => message.type === 'block-answer');
    expect(answerMessage?.payload).toEqual({ text: 'Written to board.excalidraw.' });
    host.fromHost(resultMessage(answerMessage?.id ?? '', {}));
    await answer;
    host.dispose();
  });
});

describe('agent bridge block component', () => {
  test('a rendered button writes on click and answers the agent with the result', async () => {
    const host = fakeHost();
    host.fromHost(readyMessage({ name: 'ExcalidrawDraw', args: { path: 'board.excalidraw', content: scene }, answered: null }));

    const React = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { AgentBridgeBlock } = await import('./AgentBridgeBlock');
    const mounted = document.createElement('div');
    document.body.appendChild(mounted);
    const root = createRoot(mounted);
    root.render(React.createElement(AgentBridgeBlock, { host: host.client }));

    let button: HTMLButtonElement | null = null;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const title = document.querySelector('.oc-bridge-title')?.textContent ?? '';
      button = document.querySelector('.oc-bridge-apply');
      if (button && title.includes('board.excalidraw')) break;
      await Bun.sleep(10);
    }
    expect(button).not.toBeNull();
    expect(button?.disabled).toBe(false);
    expect(host.posted.some((posted) => posted.type === 'file-write')).toBe(false);

    button?.click();
    const write = await waitForPosted(host, 'file-write');
    expect(write.payload).toEqual({ path: 'board.excalidraw', content: scene });
    host.fromHost(resultMessage(write.id ?? '', { written: true }));

    const answer = await waitForPosted(host, 'block-answer');
    expect(answer.payload).toEqual({
      text: 'Written to board.excalidraw. An open editor reloads with the new drawing.',
    });
    host.fromHost(resultMessage(answer.id ?? '', {}));
    root.unmount();
    mounted.remove();
    host.dispose();
  });
});

describe('editor save reaching agent-readable state', () => {
  test('a snapshot the host saves is mountable scene text an agent can read back', () => {
    const initial = openExcalidrawDocument(scene, excalidrawFormatForPath('board.excalidraw'));
    expect(initial).not.toBeNull();
    if (!initial) return;

    const elements = initial.scene.elements.map((element) => ({ ...element, version: element.version + 7 }));
    const saved = serializeExcalidrawDocument(initial.container, { ...initial.scene, elements });
    expect(isExcalidrawMountable(saved)).toBe(true);
    expect(saved).not.toBe(scene);

    const reopened = openExcalidrawDocument(saved, excalidrawFormatForPath('board.excalidraw'));
    expect(reopened).not.toBeNull();
    expect(reopened?.scene.elements.length).toBe(1);
    expect(reopened?.scene.elements[0]?.version).toBe(elements[0]?.version);
  });

  test('an Obsidian drawing keeps its markdown wrapper across a save', () => {
    const obsidian = ['---', 'frontmatter: kept', '---', '', '## Drawing', '```json', scene, '```', '%%'].join('\n');
    const parsed = openExcalidrawDocument(obsidian, 'obsidian');
    expect(parsed).not.toBeNull();
    if (!parsed) return;
    const saved = serializeExcalidrawDocument(parsed.container, parsed.scene);
    expect(saved.startsWith('---\nfrontmatter: kept')).toBe(true);
    expect(saved.endsWith('```\n%%')).toBe(true);
  });
});
